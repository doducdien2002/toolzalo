process.env.TZ = "Asia/Ho_Chi_Minh";

import fs from "fs";
import path from "path";
import crypto from "crypto";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const JOBS_FILE = path.resolve(__dirname, "../../scheduler_jobs.json");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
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

function unitToMs(unit) {
  switch (unit) {
    case "minutes": return 60 * 1000;
    case "hours": return 60 * 60 * 1000;
    case "days": return 24 * 60 * 60 * 1000;
    default: return 60 * 1000;
  }
}

function nextRunTime(job) {
  const now = Date.now();

  if (job.scheduleType === "once") {
    const t = new Date(job.runAt).getTime();
    return t > now ? t : null;
  }

  if (job.scheduleType === "interval") {
    const intervalMs = job.intervalValue * unitToMs(job.intervalUnit);
    const lastRun = job.lastRunAt
      ? new Date(job.lastRunAt).getTime()
      : new Date(job.createdAt || now).getTime();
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

function getEffectiveId(member) {
  return member.globalId || member.userId;
}

function getRecipientKeys(member) {
  return [
    member.globalId,
    member.userId,
    member.phone,
  ]
    .map((value) => String(value || "").trim())
    .filter(Boolean);
}

function hasSeenRecipient(seen, member) {
  const keys = getRecipientKeys(member);
  return keys.length > 0 && keys.some((key) => seen.has(key));
}

function markSeenRecipient(seen, member) {
  for (const key of getRecipientKeys(member)) seen.add(key);
}

function dedupeTargets(members = []) {
  const seen = new Set();
  return members.filter((member) => {
    const keys = getRecipientKeys(member);
    if (!keys.length || keys.some((key) => seen.has(key))) return false;
    keys.forEach((key) => seen.add(key));
    return true;
  });
}

function getFilteredTargets(members = [], skipLeaders = true) {
  const filtered = skipLeaders
    ? members.filter((m) => m.role !== "Trưởng nhóm" && m.role !== "Phó nhóm")
    : members;

  return dedupeTargets(filtered);
}

function getJobTotalMembers(job, skipLeaders = true) {
  return (job.accounts || []).reduce((sum, acc) => {
    return sum + getFilteredTargets(acc.members || [], skipLeaders).length;
  }, 0);
}

function getAccountProgressTotal(acc, skipLeaders = true) {
  return getFilteredTargets(acc.members || [], skipLeaders).length;
}

export class SchedulerService {
  constructor(io, zaloManager) {
    this.io = io;
    this.zaloManager = zaloManager;
    this.timers = new Map();
    this.jobs = loadJobs().map(_normalizeJob);
    this._runningJobs = new Map();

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
    const raw = {
      id: crypto.randomUUID(),
      uid,
      name: jobData.name || "Lịch không tên",
      scheduleType: jobData.scheduleType,
      runAt: jobData.runAt || null,
      intervalValue: jobData.intervalValue || 24,
      intervalUnit: jobData.intervalUnit || "hours",
      dailyTime: jobData.dailyTime || "08:00",
      accounts: jobData.accounts || null,
      accountIds: jobData.accountIds || null,
      members: jobData.members || null,
      batchConfig: jobData.batchConfig,
      perAccountPerDay: jobData.perAccountPerDay || 40,
      status: "active",
      createdAt: new Date().toISOString(),
      lastRunAt: null,
      nextRunAt: null,
      runCount: 0,
      lastResult: null,
      history: [],
    };

    const job = _normalizeJob(raw);

    const { doAddFriend, doSendMessage, doSendImage } = job.batchConfig || {};
    if (!doAddFriend && !doSendMessage && !doSendImage) {
      throw new Error("Chưa bật hành động nào (Kết bạn / Nhắn tin / Gửi ảnh). Vui lòng cấu hình ở màn hình chính.");
    }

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

    if (this._runningJobs.has(jobId)) {
      this._runningJobs.get(jobId).cancelled = true;
      console.log(`[Scheduler] 🛑 Đánh dấu cancel job đang chạy: "${job.name}"`);
    }

    this._clearTimer(jobId);
    this.jobs = this.jobs.filter((j) => j.id !== jobId);
    saveJobs(this.jobs);

    console.log(`[Scheduler] 🗑 Đã xóa job "${job.name}"`);
    return true;
  }

  pauseJob(uid, jobId) {
    const job = this.jobs.find((j) => j.id === jobId && j.uid === uid);
    if (!job) return false;

    if (this._runningJobs.has(jobId)) {
      this._runningJobs.get(jobId).cancelled = true;
      console.log(`[Scheduler] ⏸ Đánh dấu cancel job đang chạy để pause: "${job.name}"`);
    }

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

    job.nextRunAt = new Date(next).toISOString();

    const delay = Math.max(next - Date.now(), 0);
    console.log(`[Scheduler] Job "${job.name}" sẽ chạy lúc ${new Date(next).toLocaleString("vi-VN")} (sau ${Math.round(delay / 1000)}s)`);

    const timer = setTimeout(() => this._runJob(job), delay);
    this.timers.set(job.id, timer);
  }

  async _runJob(job) {
    const existingRun = this._runningJobs.get(job.id);
    if (existingRun && !existingRun.cancelled) {
      console.log(`[Scheduler] Job "${job.name}" (${job.id}) is already running, skip duplicate trigger.`);
      return;
    }

    const stillExists = this.jobs.find((j) => j.id === job.id);
    if (!stillExists) {
      console.log(`[Scheduler] ⚠️ Job "${job.name}" (${job.id}) đã bị xóa trước khi chạy — bỏ qua.`);
      return;
    }

    if (job.status === "paused" || job.status === "done") {
      console.log(`[Scheduler] ⚠️ Job "${job.name}" status="${job.status}" — bỏ qua.`);
      return;
    }

    const token = { cancelled: false };
    this._runningJobs.set(job.id, token);

    if (!this.zaloManager._restoreDone && this.zaloManager._restorePromise) {
      console.log(`[Scheduler] ⏳ Job "${job.name}" chờ restore...`);
      await this.zaloManager._restorePromise;
    }

    if (token.cancelled) {
      console.log(`[Scheduler] 🛑 Job "${job.name}" bị cancel sau restore — dừng.`);
      this._runningJobs.delete(job.id);
      return;
    }

    console.log(`[Scheduler] ▶ Chạy job "${job.name}" (${job.id}) lúc ${new Date().toLocaleString("vi-VN")}`);

    job.lastRunAt = new Date().toISOString();
    job.runCount = (job.runCount || 0) + 1;
    job.status = "running";
    saveJobs(this.jobs);

    this.io.emit("scheduler:started", { jobId: job.id, name: job.name });

    const {
      doAddFriend = false,
      doSendMessage = false,
      doSendImage = false,
      friendMsg = "Xin chào {name}, mình muốn kết bạn!",
      messageText = "",
      imageSources = [],
      delayMin = 3,
      delayMax = 8,
      skipLeaders = true,
    } = job.batchConfig || {};

    if (!doAddFriend && !doSendMessage && !doSendImage) {
      const historyEntry = {
        error: "Không có hành động nào được bật (Kết bạn / Nhắn tin / Gửi ảnh). Xóa lịch này và tạo lại sau khi cấu hình.",
        runAt: new Date().toISOString(),
      };

      job.lastResult = historyEntry;
      job.history = [...(job.history || []), historyEntry].slice(-20);
      job.status = job.scheduleType === "once" ? "done" : "active";

      if (job.status === "active") {
        job.nextRunAt = new Date(nextRunTime(job) || Date.now()).toISOString();
        this._schedule(job);
      }

      saveJobs(this.jobs);
      this.io.emit("scheduler:error", { jobId: job.id, name: job.name, error: historyEntry.error });
      this._runningJobs.delete(job.id);
      return;
    }

    if (this.zaloManager.accounts.size === 0) {
      const historyEntry = {
        error: "Không có tài khoản nào khả dụng",
        runAt: new Date().toISOString(),
      };

      job.lastResult = historyEntry;
      job.history = [...(job.history || []), historyEntry].slice(-20);
      job.status = job.scheduleType === "once" ? "done" : "active";

      if (job.status === "active") {
        job.nextRunAt = new Date(nextRunTime(job) || Date.now()).toISOString();
        this._schedule(job);
      }

      saveJobs(this.jobs);
      this.io.emit("scheduler:error", { jobId: job.id, name: job.name, error: historyEntry.error });
      this._runningJobs.delete(job.id);
      return;
    }

    let totalSuccess = 0;
    let totalFail = 0;
    const allErrors = [];
    const sentUserIds = [];
    const processedRecipients = new Set();

    for (const accEntry of job.accounts) {
      if (token.cancelled) {
        console.log(`[Scheduler] 🛑 Job "${job.name}" bị cancel — dừng vòng lặp accounts.`);
        break;
      }

      const { accountId } = accEntry;

      if (this.zaloManager.getApi(accountId) === null) {
        const msg = "Tài khoản hết phiên đăng nhập";
        console.warn(`[Scheduler] ⚠️ Acc ${accountId} không hợp lệ, bỏ qua`);

        accEntry.lastError = msg;
        accEntry.failCount = (accEntry.failCount || 0) + 1;

        totalFail++;
        allErrors.push({ accountId, name: accountId, error: msg });

        this.io.emit("scheduler:accProgress", {
          jobId: job.id,
          name: job.name,
          accountId,
          progress: accEntry.progress || "0/0",
          successCount: accEntry.successCount || 0,
          failCount: accEntry.failCount || 0,
          done: accEntry.done || false,
          error: msg,
        });

        continue;
      }

      const baseTargets = Array.isArray(accEntry.members) ? accEntry.members : [];
      const allTargets = getFilteredTargets(baseTargets, skipLeaders);

      const perAcc = job.perAccountPerDay || 40;
      const offset = accEntry.memberOffset || 0;
      const todayTargets = allTargets.slice(offset, offset + perAcc);

      console.log(`[Scheduler][_runJob] Acc ${accountId}: ${baseTargets.length} members gốc, ${allTargets.length} sau lọc, offset=${offset}`);

      if (todayTargets.length === 0) {
        console.log(`[Scheduler] ✅ Acc ${accountId} đã gửi hết danh sách (${allTargets.length} người)`);
        accEntry.done = true;
        accEntry.progress = `${Math.min(offset, allTargets.length)}/${allTargets.length}`;
        continue;
      }

      console.log(`[Scheduler] 📨 [${accountId}] Gửi người thứ ${offset + 1} → ${offset + todayTargets.length} / ${allTargets.length}`);

      let accSuccess = 0;
      let accFail = 0;
      let processedCount = 0;

      for (const member of todayTargets) {
        if (token.cancelled) {
          console.log(`[Scheduler] 🛑 Job "${job.name}" bị cancel — dừng vòng lặp members (${accountId}).`);
          break;
        }

        const effectiveId = getEffectiveId(member);

        if (hasSeenRecipient(processedRecipients, member)) {
          processedCount++;
          console.log(`[Scheduler] Skip duplicate recipient ${member.name || effectiveId} (id=${effectiveId})`);
          continue;
        }

        markSeenRecipient(processedRecipients, member);

        try {
          if (doAddFriend) {
            await this.zaloManager.addFriend(accountId, effectiveId, member.name, friendMsg);
          }

          if (doSendMessage && messageText) {
            await this.zaloManager.sendMessage(accountId, effectiveId, member.name, messageText, member);
          }

          if (doSendImage && imageSources.length > 0) {
            await this.zaloManager.sendImages(accountId, effectiveId, member.name, imageSources, member);
          }

          accSuccess++;
          sentUserIds.push(effectiveId);
          console.log(`[Scheduler] ✅ [${accountId}] ${member.name || effectiveId} (id=${effectiveId})`);
        } catch (err) {
          accFail++;
          allErrors.push({
            accountId,
            name: member.name || effectiveId,
            userId: member.userId,
            globalId: member.globalId,
            error: err.message,
          });
          console.warn(`[Scheduler] ❌ [${accountId}] ${member.name || effectiveId} (id=${effectiveId}): ${err.message}`);
        } finally {
          processedCount++;
        }

        if (!token.cancelled) {
          await sleep(random(delayMin, delayMax) * 1000);
        }
      }

      const newOffset = offset + processedCount;

      accEntry.memberOffset = newOffset;
      accEntry.successCount = (accEntry.successCount || 0) + accSuccess;
      accEntry.failCount = (accEntry.failCount || 0) + accFail;
      accEntry.done = newOffset >= allTargets.length;
      accEntry.progress = `${newOffset}/${allTargets.length}`;

      totalSuccess += accSuccess;
      totalFail += accFail;

      console.log(`[Scheduler] 📊 [${accountId}] Tiến độ: ${accEntry.progress} | ✅${accEntry.successCount} ❌${accEntry.failCount}`);

      this.io.emit("scheduler:accProgress", {
        jobId: job.id,
        name: job.name,
        accountId,
        progress: accEntry.progress,
        successCount: accEntry.successCount,
        failCount: accEntry.failCount,
        done: accEntry.done,
      });

      if (token.cancelled) break;
    }

    this._runningJobs.delete(job.id);

    if (token.cancelled) {
      console.log(`[Scheduler] 🛑 Job "${job.name}" đã bị cancel — lưu tiến độ hiện tại, không reschedule.`);

      const jobStillExists = this.jobs.find((j) => j.id === job.id);
      if (jobStillExists) saveJobs(this.jobs);

      return;
    }

    const allDone = job.accounts.every((a) => a.done);
    const totalMembers = getJobTotalMembers(job, skipLeaders);

    const historyEntry = {
      runAt: job.lastRunAt,
      successCount: totalSuccess,
      failCount: totalFail,
      total: totalMembers,
      perAccProgress: job.accounts.map((a) => {
        const total = getAccountProgressTotal(a, skipLeaders);
        return {
          accountId: a.accountId,
          progress: a.progress || `${a.memberOffset || 0}/${total}`,
          successCount: a.successCount || 0,
          failCount: a.failCount || 0,
          done: a.done || false,
          lastError: a.lastError || null,
        };
      }),
      errors: allErrors.slice(0, 50),
    };

    job.lastResult = historyEntry;
    job.history = [...(job.history || []), historyEntry].slice(-20);

    if (allDone) {
      job.status = "done";
      job.nextRunAt = null;

      console.log(`[Scheduler] 🎉 Job "${job.name}" hoàn tất toàn bộ ${totalMembers} người`);

      this.io.emit("scheduler:done", {
        jobId: job.id,
        name: job.name,
        runCount: job.runCount,
        successCount: totalSuccess,
        failCount: totalFail,
        sentUserIds,
        message: `Đã gửi hết ${totalMembers} người`,
        perAccProgress: historyEntry.perAccProgress,
      });
    } else {
      job.status = "active";
      job.nextRunAt = new Date(nextRunTime(job) || Date.now()).toISOString();

      this._schedule(job);

      this.io.emit("scheduler:done", {
        jobId: job.id,
        name: job.name,
        runCount: job.runCount,
        successCount: totalSuccess,
        failCount: totalFail,
        sentUserIds,
        perAccProgress: historyEntry.perAccProgress,
      });
    }

    saveJobs(this.jobs);
  }
}

function _normalizeJob(job) {
  if (Array.isArray(job.accounts) && job.accounts.length > 0 && Array.isArray(job.accounts[0].members)) {
    for (const acc of job.accounts) {
      delete acc._filteredTargets;

      acc.memberOffset = acc.memberOffset || 0;
      acc.successCount = acc.successCount || 0;
      acc.failCount = acc.failCount || 0;
      acc.done = acc.done || false;
      acc.progress = acc.progress || null;
      acc.lastError = acc.lastError || null;
    }

    job.history = Array.isArray(job.history) ? job.history : [];
    return job;
  }

  if (Array.isArray(job.accountIds) && Array.isArray(job.members)) {
    const perAcc = Math.ceil(job.members.length / job.accountIds.length);

    job.accounts = job.accountIds.map((accountId, idx) => ({
      accountId,
      members: job.members.slice(idx * perAcc, (idx + 1) * perAcc),
      memberOffset: 0,
      successCount: 0,
      failCount: 0,
      done: false,
      progress: null,
      lastError: null,
    }));

    job.history = Array.isArray(job.history) ? job.history : [];
    console.log(`[Scheduler] 🔄 Migrate job "${job.name}" sang cấu trúc accounts riêng`);
  }

  return job;
}
