process.env.TZ = "Asia/Ho_Chi_Minh";

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const JOBS_FILE = path.resolve(__dirname, "../../scheduler_jobs.json");

const sleep  = (ms) => new Promise((r) => setTimeout(r, ms));
const random = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;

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

function nextRunTime(job) {
  const now = Date.now();

  if (job.scheduleType === "once") {
    const t = new Date(job.runAt).getTime();
    return t > now ? t : null;
  }

  if (job.scheduleType === "interval") {
    const intervalMs = job.intervalValue * unitToMs(job.intervalUnit);
    const lastRun = job.lastRunAt ? new Date(job.lastRunAt).getTime() : 0;
    const next = lastRun + intervalMs;
    return next > now ? next : now + 1000;
  }

  if (job.scheduleType === "daily") {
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

export class SchedulerService {
  constructor(io, zaloManager) {
    this.io          = io;
    this.zaloManager = zaloManager;
    this.timers      = new Map();
    this.jobs        = loadJobs();

    console.log(`[Scheduler] 🕐 Server time: ${new Date().toLocaleString("vi-VN")}`);

    (async () => {
      if (!this.zaloManager._restoreDone && this.zaloManager._restorePromise) {
        console.log("[Scheduler] ⏳ Chờ ZaloManager restore...");
        await this.zaloManager._restorePromise;
        console.log(`[Scheduler] ✅ Restore xong, bắt đầu schedule ${this.jobs.length} jobs`);
      }
      this._rescheduleAll();
    })();
  }

  getJobs(uid) {
    return this.jobs.filter((j) => j.uid === uid);
  }

  createJob(uid, jobData) {
    const job = {
      id:                crypto.randomUUID(),
      uid,
      name:              jobData.name || "Lịch không tên",
      scheduleType:      jobData.scheduleType,
      runAt:             jobData.runAt         || null,
      intervalValue:     jobData.intervalValue || 24,
      intervalUnit:      jobData.intervalUnit  || "hours",
      dailyTime:         jobData.dailyTime     || "08:00",
      accountIds:        jobData.accountIds,
      members:           jobData.members,
      batchConfig:       jobData.batchConfig,
      perAccountPerDay:  jobData.perAccountPerDay || 40, // ✅ số tin mỗi acc mỗi ngày
      memberOffset:      0,                              // ✅ đã gửi tới đâu
      status:            "active",
      createdAt:         new Date().toISOString(),
      lastRunAt:         null,
      nextRunAt:         null,
      runCount:          0,
      lastResult:        null,
      history:           [],
    };

    const next = nextRunTime(job);
    if (job.scheduleType === "once" && !next) {
      throw new Error("Thời gian lên lịch đã qua, vui lòng chọn thời gian trong tương lai.");
    }

    job.nextRunAt = new Date(next || Date.now()).toISOString();
    this.jobs.push(job);
    saveJobs(this.jobs);
    this._schedule(job);

    console.log(`[Scheduler] ✅ Tạo job "${job.name}" — chạy lúc ${new Date(job.nextRunAt).toLocaleString("vi-VN")}`);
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
    const nextStr = new Date(next).toLocaleString("vi-VN");
    console.log(`[Scheduler] Job "${job.name}" sẽ chạy lúc ${nextStr} (sau ${Math.round(delay / 1000)}s)`);

    const timer = setTimeout(() => this._runJob(job), delay);
    this.timers.set(job.id, timer);
  }

  async _runJob(job) {
    if (!this.zaloManager._restoreDone && this.zaloManager._restorePromise) {
      console.log(`[Scheduler] ⏳ Job "${job.name}" chờ restore...`);
      await this.zaloManager._restorePromise;
    }

    if (this.zaloManager.accounts.size === 0) {
      console.error(`[Scheduler] ❌ Job "${job.name}" bị bỏ qua — không có tài khoản nào khả dụng`);
      const historyEntry = { error: "Không có tài khoản nào khả dụng", runAt: new Date().toISOString() };
      job.lastResult = historyEntry;
      job.history    = [...(job.history || []), historyEntry].slice(-20);
      job.status     = job.scheduleType === "once" ? "done" : "active";
      if (job.status === "active") {
        job.nextRunAt = new Date(nextRunTime(job) || Date.now()).toISOString();
        this._schedule(job);
      }
      saveJobs(this.jobs);
      this.io.emit("scheduler:error", { jobId: job.id, name: job.name, error: historyEntry.error });
      return;
    }

    console.log(`[Scheduler] ▶ Chạy job "${job.name}" (${job.id}) lúc ${new Date().toLocaleString("vi-VN")}`);

    job.lastRunAt = new Date().toISOString();
    job.runCount  = (job.runCount || 0) + 1;
    job.status    = "running";
    saveJobs(this.jobs);

    this.io.emit("scheduler:started", { jobId: job.id, name: job.name });

    let successCount = 0;
    let failCount    = 0;
    const errors     = [];

    try {
      const { accountIds, members, batchConfig = {} } = job;

      const validAccountIds = accountIds.filter(id => this.zaloManager.getApi(id) !== null);
      if (validAccountIds.length === 0) {
        throw new Error("Tất cả tài khoản trong lịch đã hết phiên đăng nhập. Vui lòng đăng nhập lại.");
      }
      if (validAccountIds.length < accountIds.length) {
        console.warn(`[Scheduler] ⚠️ ${accountIds.length - validAccountIds.length} tài khoản không hợp lệ, bỏ qua`);
      }

      const {
        doAddFriend   = false,
        doSendMessage = false,
        doSendImage   = false,
        friendMsg     = "Xin chào {name}, mình muốn kết bạn!",
        messageText   = "",
        imageSources  = [],
        delayMin      = 3,
        delayMax      = 8,
        skipLeaders   = true,
      } = batchConfig;

      // ✅ Lọc leaders nếu cần (áp dụng 1 lần, giữ index ổn định)
      let allTargets = members;
      if (skipLeaders) {
        allTargets = members.filter(m => m.role !== "Trưởng nhóm" && m.role !== "Phó nhóm");
      }

      const perAcc     = job.perAccountPerDay || 40;
      const perDay     = perAcc * validAccountIds.length; // VD: 40 * 3 = 120
      const offset     = job.memberOffset || 0;

      // ✅ Lấy slice hôm nay từ offset
      const todayTargets = allTargets.slice(offset, offset + perDay);

      if (todayTargets.length === 0) {
        console.log(`[Scheduler] ✅ Job "${job.name}" đã gửi hết danh sách (${allTargets.length} người)`);
        job.status = "done";
        saveJobs(this.jobs);
        this.io.emit("scheduler:done", {
          jobId:   job.id,
          name:    job.name,
          message: "Đã gửi hết toàn bộ danh sách",
        });
        return;
      }

      console.log(`[Scheduler] 📨 Gửi người thứ ${offset + 1} → ${offset + todayTargets.length} (${todayTargets.length} người, ${validAccountIds.length} acc)`);

      // ✅ Phân phối: mỗi acc gửi đúng perAcc người liên tiếp
      for (let i = 0; i < todayTargets.length; i++) {
        const member = todayTargets[i];
        const accIdx = Math.floor(i / perAcc) % validAccountIds.length;
        const accId  = validAccountIds[accIdx];

        try {
          if (doAddFriend) {
            await this.zaloManager.addFriend(accId, member.userId, member.name, friendMsg);
            await sleep(random(delayMin, delayMax) * 1000);
          }
          if (doSendMessage && messageText) {
            await this.zaloManager.sendMessage(accId, member.userId, member.name, messageText);
            await sleep(random(delayMin, delayMax) * 1000);
          }
          if (doSendImage && imageSources.length > 0) {
            await this.zaloManager.sendImages(accId, member.userId, member.name, imageSources);
            await sleep(random(delayMin, delayMax) * 1000);
          }
          successCount++;
          console.log(`[Scheduler] ✅ [acc${accIdx + 1}] ${member.name || member.userId}`);
        } catch (err) {
          failCount++;
          errors.push({ name: member.name || member.userId, error: err.message });
          console.warn(`[Scheduler] ❌ ${member.name || member.userId}: ${err.message}`);
        }
      }

      // ✅ Cập nhật offset cho ngày hôm sau
      const newOffset = offset + todayTargets.length;
      job.memberOffset = newOffset;

      // ✅ Danh sách userId gửi thành công để emit về frontend lưu Firestore
      const sentUserIds = todayTargets
        .filter(m => !errors.find(e => e.name === (m.name || m.userId)))
        .map(m => m.userId);

      const historyEntry = {
        runAt:        job.lastRunAt,
        successCount,
        failCount,
        total:        todayTargets.length,
        offset:       `${offset} → ${newOffset}`,
        errors:       errors.slice(0, 10),
      };
      job.lastResult = historyEntry;
      job.history    = [...(job.history || []), historyEntry].slice(-20);

      // ✅ Đánh done nếu đã gửi hết
      if (newOffset >= allTargets.length) {
        job.status = "done";
        console.log(`[Scheduler] 🎉 Job "${job.name}" đã hoàn tất toàn bộ ${allTargets.length} người`);
        this.io.emit("scheduler:done", {
          jobId:        job.id,
          name:         job.name,
          runCount:     job.runCount,
          successCount,
          failCount,
          sentUserIds,
          message:      `Đã gửi hết ${allTargets.length} người`,
        });
      } else {
        job.status = "active";
        this.io.emit("scheduler:done", {
          jobId:        job.id,
          name:         job.name,
          runCount:     job.runCount,
          successCount,
          failCount,
          sentUserIds,
          memberOffset: newOffset,
          totalMembers: allTargets.length,
        });
      }

    } catch (err) {
      console.error(`[Scheduler] Lỗi job "${job.name}":`, err.message);
      const historyEntry = { runAt: job.lastRunAt, error: err.message };
      job.lastResult = historyEntry;
      job.history    = [...(job.history || []), historyEntry].slice(-20);
      job.status     = "active";
      this.io.emit("scheduler:error", { jobId: job.id, name: job.name, error: err.message });
    }

    if (job.status === "active") {
      job.nextRunAt = new Date(nextRunTime(job) || Date.now()).toISOString();
      this._schedule(job);
    }

    saveJobs(this.jobs);
  }
}