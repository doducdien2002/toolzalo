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

/**
 * Cấu trúc job MỚI — mỗi acc có danh sách riêng:
 *
 * job.accounts = [
 *   {
 *     accountId: "acc1",
 *     members: [...],        // danh sách riêng của acc này
 *     memberOffset: 0,       // đã gửi tới đâu
 *     successCount: 0,
 *     failCount: 0,
 *   },
 *   {
 *     accountId: "acc2",
 *     members: [...],
 *     memberOffset: 0,
 *     successCount: 0,
 *     failCount: 0,
 *   }
 * ]
 *
 * Tương thích ngược: nếu job vẫn dùng cấu trúc cũ (accountIds + members),
 * hàm _normalizeJob() sẽ tự chuyển đổi sang cấu trúc mới.
 */

export class SchedulerService {
  constructor(io, zaloManager) {
    this.io          = io;
    this.zaloManager = zaloManager;
    this.timers      = new Map();
    this.jobs        = loadJobs().map(_normalizeJob); // migrate cấu trúc cũ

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
    // jobData.accounts = [{ accountId, members }, ...]
    // HOẶC jobData.accountIds + jobData.members (cấu trúc cũ → tự normalize)
    const raw = {
      id:            crypto.randomUUID(),
      uid,
      name:          jobData.name || "Lịch không tên",
      scheduleType:  jobData.scheduleType,
      runAt:         jobData.runAt         || null,
      intervalValue: jobData.intervalValue || 24,
      intervalUnit:  jobData.intervalUnit  || "hours",
      dailyTime:     jobData.dailyTime     || "08:00",
      // Cấu trúc mới — mảng acc với danh sách riêng
      accounts:      jobData.accounts      || null,
      // Cấu trúc cũ (fallback)
      accountIds:    jobData.accountIds    || null,
      members:       jobData.members       || null,
      batchConfig:   jobData.batchConfig,
      perAccountPerDay: jobData.perAccountPerDay || 40,
      status:        "active",
      createdAt:     new Date().toISOString(),
      lastRunAt:     null,
      nextRunAt:     null,
      runCount:      0,
      lastResult:    null,
      history:       [],
    };

    const job = _normalizeJob(raw);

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
    } = job.batchConfig || {};

    let totalSuccess = 0;
    let totalFail    = 0;
    const allErrors  = [];
    const sentUserIds = [];

    // ✅ Chạy từng acc độc lập
    for (const accEntry of job.accounts) {
      const { accountId } = accEntry;

      // Kiểm tra acc còn valid không
      if (this.zaloManager.getApi(accountId) === null) {
        console.warn(`[Scheduler] ⚠️ Acc ${accountId} không hợp lệ, bỏ qua`);
        accEntry.lastError = "Tài khoản hết phiên đăng nhập";
        continue;
      }

      // Lọc leaders nếu cần (chỉ lọc 1 lần, cache vào allTargets)
      if (!accEntry._filteredTargets) {
        accEntry._filteredTargets = skipLeaders
          ? accEntry.members.filter(m => m.role !== "Trưởng nhóm" && m.role !== "Phó nhóm")
          : accEntry.members;
      }
      const allTargets = accEntry._filteredTargets;

      const perAcc   = job.perAccountPerDay || 40;
      const offset   = accEntry.memberOffset || 0;
      const todayTargets = allTargets.slice(offset, offset + perAcc);

      if (todayTargets.length === 0) {
        console.log(`[Scheduler] ✅ Acc ${accountId} đã gửi hết danh sách (${allTargets.length} người)`);
        accEntry.done = true;
        continue;
      }

      console.log(`[Scheduler] 📨 [${accountId}] Gửi người thứ ${offset + 1} → ${offset + todayTargets.length} / ${allTargets.length}`);

      let accSuccess = 0;
      let accFail    = 0;

      for (const member of todayTargets) {
        try {
          if (doAddFriend) {
            await this.zaloManager.addFriend(accountId, member.userId, member.name, friendMsg);
            await sleep(random(delayMin, delayMax) * 1000);
          }
          if (doSendMessage && messageText) {
            await this.zaloManager.sendMessage(accountId, member.userId, member.name, messageText);
            await sleep(random(delayMin, delayMax) * 1000);
          }
          if (doSendImage && imageSources.length > 0) {
            await this.zaloManager.sendImages(accountId, member.userId, member.name, imageSources);
            await sleep(random(delayMin, delayMax) * 1000);
          }
          accSuccess++;
          sentUserIds.push(member.userId);
          console.log(`[Scheduler] ✅ [${accountId}] ${member.name || member.userId}`);
        } catch (err) {
          accFail++;
          allErrors.push({ name: member.name || member.userId, error: err.message });
          console.warn(`[Scheduler] ❌ [${accountId}] ${member.name || member.userId}: ${err.message}`);
        }
      }

      // ✅ Cập nhật tiến độ từng acc
      const newOffset = offset + todayTargets.length;
      accEntry.memberOffset = newOffset;
      accEntry.successCount = (accEntry.successCount || 0) + accSuccess;
      accEntry.failCount    = (accEntry.failCount    || 0) + accFail;
      accEntry.done         = newOffset >= allTargets.length;
      accEntry.progress     = `${newOffset}/${allTargets.length}`;

      totalSuccess += accSuccess;
      totalFail    += accFail;

      console.log(`[Scheduler] 📊 [${accountId}] Tiến độ: ${accEntry.progress} | ✅${accEntry.successCount} ❌${accEntry.failCount}`);

      // ✅ Emit tiến độ từng acc realtime về frontend
      this.io.emit("scheduler:accProgress", {
        jobId:        job.id,
        name:         job.name,
        accountId,
        progress:     accEntry.progress,
        successCount: accEntry.successCount,
        failCount:    accEntry.failCount,
        done:         accEntry.done,
      });
    }

    // ✅ Tính tổng tiến độ tất cả acc
    const allDone = job.accounts.every(a => a.done);

    const historyEntry = {
      runAt:        job.lastRunAt,
      successCount: totalSuccess,
      failCount:    totalFail,
      total:        job.accounts.reduce((s, a) => s + (a._filteredTargets?.length || a.members.length), 0),
      perAccProgress: job.accounts.map(a => ({
        accountId:    a.accountId,
        progress:     a.progress || "0/0",
        successCount: a.successCount || 0,
        failCount:    a.failCount    || 0,
        done:         a.done         || false,
      })),
      errors: allErrors.slice(0, 10),
    };
    job.lastResult = historyEntry;
    job.history    = [...(job.history || []), historyEntry].slice(-20);

    if (allDone) {
      job.status = "done";
      const totalMembers = job.accounts.reduce((s, a) => s + (a._filteredTargets?.length || a.members.length), 0);
      console.log(`[Scheduler] 🎉 Job "${job.name}" hoàn tất toàn bộ ${totalMembers} người trên tất cả acc`);
      this.io.emit("scheduler:done", {
        jobId:        job.id,
        name:         job.name,
        runCount:     job.runCount,
        successCount: totalSuccess,
        failCount:    totalFail,
        sentUserIds,
        message:      `Đã gửi hết ${totalMembers} người`,
        perAccProgress: historyEntry.perAccProgress,
      });
    } else {
      job.status = "active";
      job.nextRunAt = new Date(nextRunTime(job) || Date.now()).toISOString();
      this._schedule(job);
      this.io.emit("scheduler:done", {
        jobId:        job.id,
        name:         job.name,
        runCount:     job.runCount,
        successCount: totalSuccess,
        failCount:    totalFail,
        sentUserIds,
        perAccProgress: historyEntry.perAccProgress,
      });
    }

    saveJobs(this.jobs);
  }
}

// ─────────────────────────────────────────────
// Normalize: chuyển cấu trúc cũ → cấu trúc mới
// ─────────────────────────────────────────────
function _normalizeJob(job) {
  // Đã có cấu trúc mới
  if (Array.isArray(job.accounts) && job.accounts.length > 0 && job.accounts[0].members) {
    // Đảm bảo mỗi acc có đủ field
    for (const acc of job.accounts) {
      acc.memberOffset = acc.memberOffset || 0;
      acc.successCount = acc.successCount || 0;
      acc.failCount    = acc.failCount    || 0;
      acc.done         = acc.done         || false;
    }
    return job;
  }

  // Cấu trúc cũ: accountIds + members chung → chia đều danh sách cho từng acc
  if (Array.isArray(job.accountIds) && Array.isArray(job.members)) {
    const perAcc = Math.ceil(job.members.length / job.accountIds.length);
    job.accounts = job.accountIds.map((accountId, idx) => ({
      accountId,
      members:      job.members.slice(idx * perAcc, (idx + 1) * perAcc),
      memberOffset: 0,
      successCount: 0,
      failCount:    0,
      done:         false,
    }));
    // Giữ lại field cũ để tham khảo nhưng không dùng nữa
    console.log(`[Scheduler] 🔄 Migrate job "${job.name}" sang cấu trúc accounts riêng`);
  }

  return job;
}