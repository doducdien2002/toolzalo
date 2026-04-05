import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const JOBS_FILE = path.resolve(__dirname, "../../scheduler_jobs.json");

// ── Helpers ──────────────────────────────────────────────────────────────────
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function loadJobs() {
  try {
    if (fs.existsSync(JOBS_FILE)) {
      return JSON.parse(fs.readFileSync(JOBS_FILE, "utf-8"));
    }
  } catch {}
  return [];
}

function saveJobs(jobs) {
  fs.writeFileSync(JOBS_FILE, JSON.stringify(jobs, null, 2), "utf-8");
}

// Tính thời điểm chạy tiếp theo (ms)
function nextRunTime(job) {
  const now = Date.now();

  if (job.scheduleType === "once") {
    // Chạy 1 lần vào đúng thời điểm đã set
    const t = new Date(job.runAt).getTime();
    return t > now ? t : null; // null = đã qua, không chạy lại
  }

  if (job.scheduleType === "interval") {
    // Lặp lại sau mỗi X phút/giờ/ngày
    const intervalMs = job.intervalValue * unitToMs(job.intervalUnit);
    const lastRun = job.lastRunAt ? new Date(job.lastRunAt).getTime() : 0;
    const next = lastRun + intervalMs;
    return next > now ? next : now + 1000; // nếu đã trễ, chạy ngay
  }

  if (job.scheduleType === "daily") {
    // Chạy mỗi ngày vào giờ cố định (HH:mm)
    const [h, m] = job.dailyTime.split(":").map(Number);
    const today = new Date();
    today.setHours(h, m, 0, 0);
    if (today.getTime() > now) return today.getTime();
    today.setDate(today.getDate() + 1);
    return today.getTime();
  }

  return null;
}

function unitToMs(unit) {
  switch (unit) {
    case "minutes": return 60 * 1000;
    case "hours":   return 60 * 60 * 1000;
    case "days":    return 24 * 60 * 60 * 1000;
    default:        return 60 * 1000;
  }
}

// ── SchedulerService ─────────────────────────────────────────────────────────
export class SchedulerService {
  constructor(io, zaloManager) {
    this.io          = io;
    this.zaloManager = zaloManager;
    this.timers      = new Map(); // jobId -> timeoutId
    this.jobs        = loadJobs();
    this._rescheduleAll();
  }

  // ── PUBLIC API ──────────────────────────────────────────────────────────────

  getJobs(uid) {
    return this.jobs.filter((j) => j.uid === uid);
  }

  createJob(uid, jobData) {
    const job = {
      id:           crypto.randomUUID(),
      uid,
      name:         jobData.name || "Lịch không tên",
      scheduleType: jobData.scheduleType, // "once" | "interval" | "daily"
      runAt:        jobData.runAt     || null, // ISO string — dùng cho "once"
      intervalValue:jobData.intervalValue || 24,
      intervalUnit: jobData.intervalUnit  || "hours",
      dailyTime:    jobData.dailyTime     || "08:00",
      // payload chạy
      accountIds:   jobData.accountIds,
      members:      jobData.members,
      batchConfig:  jobData.batchConfig,
      // trạng thái
      status:       "active", // "active" | "paused" | "done"
      createdAt:    new Date().toISOString(),
      lastRunAt:    null,
      nextRunAt:    null,
      runCount:     0,
    };

    job.nextRunAt = new Date(nextRunTime(job) || Date.now()).toISOString();
    this.jobs.push(job);
    saveJobs(this.jobs);
    this._schedule(job);
    return job;
  }

  deleteJob(uid, jobId) {
    const job = this.jobs.find((j) => j.id === jobId && j.uid === uid);
    if (!job) return false;
    this._clearTimer(jobId);
    this.jobs = this.jobs.filter((j) => j.id !== jobId);
    saveJobs(this.jobs);
    return true;
  }

  pauseJob(uid, jobId) {
    const job = this.jobs.find((j) => j.id === jobId && j.uid === uid);
    if (!job) return false;
    job.status = "paused";
    this._clearTimer(jobId);
    saveJobs(this.jobs);
    return true;
  }

  resumeJob(uid, jobId) {
    const job = this.jobs.find((j) => j.id === jobId && j.uid === uid);
    if (!job) return false;
    job.status = "active";
    job.nextRunAt = new Date(nextRunTime(job) || Date.now()).toISOString();
    saveJobs(this.jobs);
    this._schedule(job);
    return true;
  }

  // ── INTERNAL ────────────────────────────────────────────────────────────────

  _rescheduleAll() {
    for (const job of this.jobs) {
      if (job.status === "active") this._schedule(job);
    }
  }

  _clearTimer(jobId) {
    if (this.timers.has(jobId)) {
      clearTimeout(this.timers.get(jobId));
      this.timers.delete(jobId);
    }
  }

  _schedule(job) {
    this._clearTimer(job.id);
    const next = nextRunTime(job);
    if (!next) {
      job.status = "done";
      saveJobs(this.jobs);
      return;
    }

    const delay = Math.max(next - Date.now(), 0);
    console.log(`[Scheduler] Job "${job.name}" sẽ chạy sau ${Math.round(delay / 1000)}s`);

    const timer = setTimeout(() => this._runJob(job), delay);
    this.timers.set(job.id, timer);
  }

  async _runJob(job) {
    console.log(`[Scheduler] ▶ Chạy job "${job.name}" (${job.id})`);

    // Cập nhật trạng thái
    job.lastRunAt = new Date().toISOString();
    job.runCount  = (job.runCount || 0) + 1;
    job.status    = "running";
    saveJobs(this.jobs);

    // Emit cho client đang online biết
    this.io.emit(`scheduler:started`, { jobId: job.id, name: job.name });

    try {
      const { accountIds, members, batchConfig } = job;
      await this.zaloManager.runBatchAction({
        accountIds,
        members,
        ...batchConfig,
      });

      job.status = job.scheduleType === "once" ? "done" : "active";
      this.io.emit(`scheduler:done`, { jobId: job.id, name: job.name, runCount: job.runCount });
    } catch (err) {
      console.error(`[Scheduler] Lỗi job "${job.name}":`, err.message);
      job.status = "active"; // thử lại lần sau
      this.io.emit(`scheduler:error`, { jobId: job.id, name: job.name, error: err.message });
    }

    // Lên lịch lần tiếp theo
    if (job.status === "active") {
      job.nextRunAt = new Date(nextRunTime(job) || Date.now()).toISOString();
      this._schedule(job);
    }

    saveJobs(this.jobs);
  }
}
