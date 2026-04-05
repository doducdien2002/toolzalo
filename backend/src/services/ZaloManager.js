import { Zalo } from "zca-js";
import { v4 as uuidv4 } from "uuid";
import sharp from "sharp";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { ThreadType } from "zca-js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "../../");

export class ZaloManager {
  constructor(io) {
    this.io = io;
    this.accounts = new Map();
    this._batchRunning = false;   // ✅ Flag đang chạy
    this._batchAbort = false;     // ✅ Flag dừng
  }

  emit(event, data) {
    this.io.emit(event, data);
  }

  // ✅ Gọi từ ngoài để dừng batch
  stopBatch() {
    if (this._batchRunning) {
      this._batchAbort = true;
      console.log("[stopBatch] 🛑 Đã yêu cầu dừng batch...");
    }
  }

  getAccountById(accountId) {
    const acc = this.accounts.get(accountId);
    if (!acc) return null;
    return { accountId, cookie: acc.cookie, imei: acc.imei, userAgent: acc.userAgent, ...acc.info };
  }

  async upgradeAccount(accountId, { cookie, imei, userAgent }) {
    try {
      const result = await this.addAccount({ cookie, imei, userAgent });
      if (result.success) {
        const newId = result.accountId;
        const newAcc = this.accounts.get(newId);
        if (newAcc) {
          this.accounts.set(accountId, newAcc);
          this.accounts.delete(newId);
          newAcc.info.id = accountId;
          this.emit("account:upgraded", { accountId, info: newAcc.info });
        }
      }
      return result;
    } catch (err) {
      console.error("[upgradeAccount]", accountId, err.message);
      return { success: false, error: err.message };
    }
  }

  async addAccount({ cookie, imei, userAgent }) {
    const accountId = uuidv4();
    try {
      let parsedCookie = cookie;
      if (typeof cookie === "string") {
        try {
          parsedCookie = JSON.parse(cookie);
        } catch {
          parsedCookie = cookie
            .split(";")
            .map((c) => {
              const idx = c.indexOf("=");
              const name = c.slice(0, idx).trim();
              const value = c.slice(idx + 1).trim();
              return { name, value, domain: "chat.zalo.me", path: "/", secure: true };
            })
            .filter((c) => c.name);
        }
      }
      if (!Array.isArray(parsedCookie) && typeof parsedCookie === "object") {
        parsedCookie = Object.entries(parsedCookie).map(([name, value]) => ({
          name, value: String(value), domain: "chat.zalo.me", path: "/", secure: true,
        }));
      }

      const ua = userAgent || "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

      const zalo = new Zalo({
        imageMetadataGetter: async (filePath) => {
          try {
            const data = await fs.promises.readFile(filePath);
            const meta = await sharp(data).metadata();
            return {
              width: meta.width || 800,
              height: meta.height || 800,
              totalSize: data.length,
              fileName: path.basename(filePath),
            };
          } catch (err) {
            console.error("[imageMetadataGetter] Error:", err.message);
            const stat = await fs.promises.stat(filePath);
            return { width: 800, height: 800, totalSize: stat.size, fileName: path.basename(filePath) };
          }
        },
      });

      const api = await zalo.login({ cookie: parsedCookie, imei: imei || uuidv4(), userAgent: ua });

      api.listener.start();
      console.log(`[addAccount] ✅ Listener started for ${accountId}`);
      await new Promise(r => setTimeout(r, 3000));
      console.log(`[addAccount] ✅ Listener ổn định, sẵn sàng hoạt động`);

      const profile = await api.fetchAccountInfo();

      const info = {
        id: profile?.profile?.userId || accountId,
        name: profile?.profile?.displayName || "Unknown",
        phone: profile?.profile?.phoneNumber || "",
        avatar: profile?.profile?.avatar || "",
        status: "Live",
      };

      this.accounts.set(accountId, { api, info, status: "Live", cookie, imei, userAgent });
      this.emit("account:added", { accountId, info });
      console.log(`[addAccount] ✅ Account added: ${info.name} (${info.id})`);
      return { success: true, accountId, info };
    } catch (err) {
      console.error("[addAccount] ❌ Error:", err);
      return { success: false, error: err.message };
    }
  }

  async loginWithPassword({ phone, password, imei, userAgent }) {
    const accountId = uuidv4();
    try {
      const ua = userAgent || "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36";
      const info = { id: accountId, name: phone, phone, avatar: "", status: "Pending" };
      this.accounts.set(accountId, { api: null, info, status: "Pending", cookie: "", password, imei: imei || "", userAgent: ua });
      this.emit("account:added", { accountId, info });
      return { success: true, accountId, info };
    } catch (err) {
      return { success: false, error: err.message };
    }
  }

  removeAccount(accountId) {
    this.accounts.delete(accountId);
    this.emit("account:removed", { accountId });
  }

  getAccounts() {
    return [...this.accounts.entries()].map(([accountId, acc]) => ({
      accountId, ...acc.info, status: acc.status,
    }));
  }

  getApi(accountId) {
    return this.accounts.get(accountId)?.api || null;
  }

  getZaloApi(accountId) {
    return this.getApi(accountId);
  }

  async getGroupMembers(accountId, groupLink) {
    const api = this.getApi(accountId);
    if (!api) return { success: false, error: "Account not found" };
    try {
      const firstPage = await api.getGroupLinkInfo({ link: groupLink, memberPage: 1 });
      let allMembers = firstPage?.currentMems || [];
      const totalMember = firstPage?.totalMember || 0;
      const creatorId = String(firstPage?.creatorId || "");
      const adminIds = new Set((firstPage?.adminIds || []).map(String));
      let memberPage = 2;
      while (allMembers.length < totalMember) {
        const nextPage = await api.getGroupLinkInfo({ link: groupLink, memberPage });
        const pageMembers = nextPage?.currentMems || [];
        if (!pageMembers.length) break;
        allMembers = allMembers.concat(pageMembers);
        memberPage++;
        if (memberPage > 100) break;
      }
      const formatted = allMembers.map((m, idx) => {
        const memberId = String(m.id || m.userId || m.uid || "");
        let role = "Thành viên";
        if (memberId === creatorId) role = "Trưởng nhóm";
        else if (adminIds.has(memberId)) role = "Phó nhóm";
        return {
          stt: idx + 1, userId: memberId,
          name: m.dName || m.displayName || m.zaloName || "Unknown",
          gender: m.gender === 1 ? "Nam" : m.gender === 2 ? "Nữ" : "",
          dob: m.dob || "", phone: m.phoneNumber || "", role,
          avatar: m.avatar ? (m.avatar.startsWith("//") ? `https:${m.avatar}` : m.avatar) : "",
          status: "", selected: false,
        };
      });
      return { success: true, members: formatted, groupLink, total: allMembers.length };
    } catch (err) {
      console.error("[getGroupMembers] ❌", err.message);
      return { success: false, error: err.message };
    }
  }

  async addFriend(accountId, userId, memberName, friendMsg) {
    const api = this.getApi(accountId);
    if (!api) return { success: false, error: "Account not found" };
    const acc = this.accounts.get(accountId);
    const msg = (friendMsg || "Xin chào {name}, mình muốn kết bạn!").replace(/\{name\}/g, memberName);
    try {
      await api.sendFriendRequest(msg, userId);
      const result = { accountId, accountName: acc.info.name, userId, memberName, action: "addFriend", status: "success", message: "Gửi kết bạn thành công", timestamp: new Date().toISOString() };
      this.emit("action:result", result);
      console.log(`[addFriend] ✅ ${memberName} (${userId})`);
      return { success: true, result };
    } catch (err) {
      const result = { accountId, accountName: acc.info.name, userId, memberName, action: "addFriend", status: "error", message: err.message, timestamp: new Date().toISOString() };
      this.emit("action:result", result);
      console.error(`[addFriend] ❌ ${memberName} (${userId}):`, err.message);
      return { success: false, error: err.message };
    }
  }

  async sendMessage(accountId, userId, memberName, messageText) {
    const api = this.getApi(accountId);
    if (!api) return { success: false, error: "Account not found" };
    const acc = this.accounts.get(accountId);
    const finalText = (messageText || "Xin chào {name}!").replace(/\{name\}/g, memberName);
    try {
      const result = await api.sendMessage({ msg: finalText }, userId, ThreadType.User);
      console.log(`[sendMessage] ✅ ${memberName} (${userId}):`, JSON.stringify(result));
      const res = { accountId, accountName: acc.info.name, userId, memberName, action: "sendMessage", status: "success", message: "Nhắn tin thành công", timestamp: new Date().toISOString() };
      this.emit("action:result", res);
      return { success: true, result: res };
    } catch (err) {
      console.error(`[sendMessage] ❌ ${memberName} (${userId}):`, err.message);
      const res = { accountId, accountName: acc.info.name, userId, memberName, action: "sendMessage", status: "error", message: err.message, timestamp: new Date().toISOString() };
      this.emit("action:result", res);
      return { success: false, error: err.message };
    }
  }

  async _resolveImagePath(imageSource) {
    if (imageSource.type === "url") {
      const res = await fetch(imageSource.value);
      const buffer = Buffer.from(await res.arrayBuffer());
      const tmpPath = path.join(rootDir, `uploads/tmp_${Date.now()}_${Math.random().toString(36).slice(2)}.jpg`);
      fs.writeFileSync(tmpPath, buffer);
      console.log(`[_resolveImagePath] 🌐 URL -> tmp: ${path.basename(tmpPath)}`);
      return { filePath: tmpPath, isTemp: true };
    }
    const filePath = path.resolve(rootDir, imageSource.value);
    console.log(`[_resolveImagePath] 📁 Local -> ${filePath}`);
    return { filePath, isTemp: false };
  }

  async sendImages(accountId, userId, memberName, imageSources = []) {
    const api = this.getApi(accountId);
    if (!api) return { success: false, error: "Account not found" };
    if (!imageSources.length) return { success: true, skipped: true };

    const acc = this.accounts.get(accountId);
    const delay = (ms) => new Promise(r => setTimeout(r, ms));
    const resolved = [];

    for (const src of imageSources) {
      const r = await this._resolveImagePath(src);
      resolved.push(r);
    }

    let successCount = 0;
    const errors = [];

    for (let i = 0; i < resolved.length; i++) {
      const { filePath, isTemp } = resolved[i];
      const filename = path.basename(filePath);

      try {
        const buffer = fs.readFileSync(filePath);
        console.log(`[sendImages] 📸 Ảnh ${i + 1}/${resolved.length}: ${filename} | Size: ${(buffer.length / 1024).toFixed(2)} KB`);

        let width = 800, height = 800;
        try {
          const meta = await sharp(buffer).metadata();
          width = meta.width || 800;
          height = meta.height || 800;
          console.log(`[sendImages] 📐 Kích thước: ${width}x${height}`);
        } catch (e) {
          console.warn(`[sendImages] ⚠️ Không đọc được kích thước, dùng mặc định 800x800`);
        }

        const attachment = {
          data: buffer,
          filename,
          metadata: { totalSize: buffer.length, width, height },
        };

        console.log(`[sendImages] 🚀 Đang gửi ảnh ${i + 1} tới userId=${userId}...`);
        const result = await api.sendMessage(
          { msg: "", attachments: [attachment] },
          userId,
          ThreadType.User
        );
        console.log(`[sendImages] ✅ Ảnh ${i + 1} thành công:`, JSON.stringify(result));
        successCount++;

        if (i < resolved.length - 1) await delay(1500);
      } catch (err) {
        console.error(`[sendImages] ❌ Ảnh ${i + 1} (${filename}):`, err.message);
        errors.push({ index: i + 1, filename, error: err.message });
      } finally {
        if (isTemp) try { fs.unlinkSync(filePath); } catch (_) {}
      }
    }

    const success = errors.length === 0;
    const result = {
      accountId, accountName: acc.info.name, userId, memberName,
      action: "sendImage",
      status: success ? "success" : successCount > 0 ? "partial" : "error",
      message: `Gửi ${successCount}/${resolved.length} ảnh thành công`,
      errors,
      timestamp: new Date().toISOString(),
    };
    this.emit("action:result", result);
    console.log(`[sendImages] 📊 Tổng kết: ${successCount}/${resolved.length} thành công`);
    return { success, result };
  }

  async runBatchAction({
    accountIds, members,
    doAddFriend = false, doSendMessage = false, doSendImage = false,
    friendMsg, messageText, imageSources = [],
    delayMin = 3, delayMax = 8, interval2Loop = 5, maxLoops = 1,
  }) {
    // ✅ Nếu đang chạy thì dừng cái cũ trước
    if (this._batchRunning) {
      console.warn("[runBatchAction] ⚠️ Đang có batch chạy, dừng cái cũ trước...");
      this._batchAbort = true;
      await new Promise(r => setTimeout(r, 500));
    }

    this._batchRunning = true;
    this._batchAbort = false;

    console.log(`[runBatchAction] 🚀 START`);
    console.log(`[runBatchAction] doAddFriend=${doAddFriend} | doSendMessage=${doSendMessage} | doSendImage=${doSendImage}`);
    console.log(`[runBatchAction] imageSources=${imageSources.length} | members=${members.length} | accounts=${accountIds.length}`);

    const delay = (ms) => new Promise(r => setTimeout(r, ms));

    // ✅ Delay có thể bị abort
    const abortableDelay = async (ms) => {
      const step = 200;
      let elapsed = 0;
      while (elapsed < ms) {
        if (this._batchAbort) throw new Error("ABORTED");
        await delay(Math.min(step, ms - elapsed));
        elapsed += step;
      }
    };

    const randomDelay = async () => {
      const ms = (delayMin + Math.random() * (delayMax - delayMin)) * 1000;
      console.log(`[runBatchAction] ⏳ Delay ${(ms / 1000).toFixed(1)}s...`);
      await abortableDelay(ms);
    };

    let accIdx = 0;

    try {
      for (let loop = 0; loop < maxLoops; loop++) {
        if (this._batchAbort) break;
        console.log(`[runBatchAction] 🔄 Loop ${loop + 1}/${maxLoops}`);

        for (const member of members) {
          if (this._batchAbort) {
            console.log("[runBatchAction] 🛑 Đã dừng giữa chừng");
            break;
          }

          const accountId = accountIds[accIdx % accountIds.length];
          accIdx++;
          console.log(`[runBatchAction] 👤 ${member.name} (${member.userId}) | Account: ${accountId}`);

          if (doAddFriend) {
            await this.addFriend(accountId, member.userId, member.name, friendMsg);
            await randomDelay();
          }

          if (this._batchAbort) break;

          if (doSendMessage) {
            await this.sendMessage(accountId, member.userId, member.name, messageText);
            await randomDelay();
          }

          if (this._batchAbort) break;

          if (doSendImage && imageSources.length > 0) {
            await this.sendImages(accountId, member.userId, member.name, imageSources);
            await randomDelay();
          }
        }

        if (loop < maxLoops - 1 && !this._batchAbort) {
          console.log(`[runBatchAction] ⏸️ Nghỉ ${interval2Loop} phút...`);
          await abortableDelay(interval2Loop * 60 * 1000);
        }
      }
    } catch (err) {
      if (err.message === "ABORTED") {
        console.log("[runBatchAction] 🛑 Batch đã bị dừng");
      } else {
        console.error("[runBatchAction] ❌ Lỗi:", err.message);
      }
    } finally {
      this._batchRunning = false;
      this._batchAbort = false;
    }

    console.log(`[runBatchAction] ✅ DONE`);
    this.emit("batch:done", { totalMembers: members.length });
    return { success: true };
  }
}