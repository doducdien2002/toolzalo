import { Zalo } from "zca-js";
import { v4 as uuidv4 } from "uuid";
import sharp from "sharp";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { ThreadType } from "zca-js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir   = path.resolve(__dirname, "../../");

export class ZaloManager {
  constructor(io) {
    this.io = io;
    this.accounts = new Map();
  }

  emit(event, data) {
    this.io.emit(event, data);
  }

  // ── Lấy account object theo id ───────────────────────────────────────────
  getAccountById(accountId) {
    const acc = this.accounts.get(accountId);
    if (!acc) return null;
    return { accountId, cookie: acc.cookie, imei: acc.imei, userAgent: acc.userAgent, ...acc.info };
  }

  // Upgrade Pending -> Live sau khi quét QR
  async upgradeAccount(accountId, { cookie, imei, userAgent }) {
    try {
      const result = await this.addAccount({ cookie, imei, userAgent });
      if (result.success) {
        const newId  = result.accountId;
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
              const idx   = c.indexOf("=");
              const name  = c.slice(0, idx).trim();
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

      const ua = userAgent ||
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

      const zalo = new Zalo({
        imageMetadataGetter: async (filePath) => {
          const data = await fs.promises.readFile(filePath);
          const meta = await sharp(data).metadata();
          return { width: meta.width, height: meta.height };
        },
      });

      const api     = await zalo.login({ cookie: parsedCookie, imei: imei || uuidv4(), userAgent: ua });
      const profile = await api.fetchAccountInfo();

      const info = {
        id:     profile?.profile?.userId      || accountId,
        name:   profile?.profile?.displayName || "Unknown",
        phone:  profile?.profile?.phoneNumber || "",
        avatar: profile?.profile?.avatar      || "",
        status: "Live",
      };

      this.accounts.set(accountId, { api, info, status: "Live", cookie, imei, userAgent });
      this.emit("account:added", { accountId, info });
      return { success: true, accountId, info };
    } catch (err) {
      console.error("Add account error:", err);
      return { success: false, error: err.message };
    }
  }

  async loginWithPassword({ phone, password, imei, userAgent }) {
    const accountId = uuidv4();
    try {
      const ua   = userAgent || "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36";
      const info = { id: accountId, name: phone, phone, avatar: "", status: "Pending" };
      this.accounts.set(accountId, { api: null, info, status: "Pending", cookie: "", password, imei: imei || "", userAgent: ua });
      this.emit("account:added", { accountId, info });
      return { success: true, accountId, info, cookie: "", imei: imei || "", userAgent: ua };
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

  getApi(accountId)     { return this.accounts.get(accountId)?.api || null; }
  getZaloApi(accountId) { return this.getApi(accountId); }

  async getGroupMembers(accountId, groupLink) {
    const api = this.getApi(accountId);
    if (!api) return { success: false, error: "Account not found" };
    try {
      const firstPage  = await api.getGroupLinkInfo({ link: groupLink, memberPage: 1 });
      let allMembers   = firstPage?.currentMems || [];
      const totalMember = firstPage?.totalMember || 0;
      const creatorId   = String(firstPage?.creatorId || "");
      const adminIds    = new Set((firstPage?.adminIds || []).map(String));
      let memberPage    = 2;
      while (allMembers.length < totalMember) {
        const nextPage   = await api.getGroupLinkInfo({ link: groupLink, memberPage });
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
      const result = {
        accountId, accountName: acc.info.name, userId, memberName,
        action: "addFriend", status: "success",
        message: "Gửi kết bạn thành công", timestamp: new Date().toISOString(),
      };
      this.emit("action:result", result);
      return { success: true, result };
    } catch (err) {
      const result = {
        accountId, accountName: acc.info.name, userId, memberName,
        action: "addFriend", status: "error",
        message: err.message, timestamp: new Date().toISOString(),
      };
      this.emit("action:result", result);
      return { success: false, error: err.message };
    }
  }

  async sendMessage(accountId, userId, memberName, messageText) {
    const api = this.getApi(accountId);
    if (!api) return { success: false, error: "Account not found" };
    const acc       = this.accounts.get(accountId);
    const finalText = (messageText || "Xin chào {name}!").replace(/\{name\}/g, memberName);
    try {
      await api.sendMessage({ msg: finalText }, userId, ThreadType.User);
      const result = {
        accountId, accountName: acc.info.name, userId, memberName,
        action: "sendMessage", status: "success",
        message: "Nhắn tin thành công", timestamp: new Date().toISOString(),
      };
      this.emit("action:result", result);
      return { success: true, result };
    } catch (err) {
      const result = {
        accountId, accountName: acc.info.name, userId, memberName,
        action: "sendMessage", status: "error",
        message: err.message, timestamp: new Date().toISOString(),
      };
      this.emit("action:result", result);
      return { success: false, error: err.message };
    }
  }

  // ── Resolve imageSource -> đường dẫn file tuyệt đối ────────────────────
  async _resolveImagePath(imageSource) {
    if (imageSource.type === "url") {
      const res     = await fetch(imageSource.value);
      const buffer  = Buffer.from(await res.arrayBuffer());
      const tmpPath = path.join(rootDir, `uploads/tmp_${Date.now()}_${Math.random().toString(36).slice(2)}.jpg`);
      fs.writeFileSync(tmpPath, buffer);
      console.log(`[_resolveImagePath] Downloaded URL -> ${tmpPath}`);
      return { filePath: tmpPath, isTemp: true };
    }
    // type === "file": value là relative path (vd: "uploads/abc.jpg")
    const filePath = path.resolve(rootDir, imageSource.value);
    console.log(`[_resolveImagePath] File path resolved -> ${filePath}`);
    return { filePath, isTemp: false };
  }

  // ── Gửi 1 ảnh cho 1 user ────────────────────────────────────────────────
  async sendSingleImage(api, userId, imageSource) {
    console.log(`[sendSingleImage] START userId=${userId} source=`, JSON.stringify(imageSource));

    const { filePath, isTemp } = await this._resolveImagePath(imageSource);

    if (!fs.existsSync(filePath)) {
      throw new Error(`File không tồn tại: ${filePath}`);
    }

    const stat = fs.statSync(filePath);
    console.log(`[sendSingleImage] File exists size=${stat.size} path=${filePath}`);

    try {
      // uploadAttachment tự gửi ảnh đến người dùng trong zca-js
      console.log(`[sendSingleImage] Calling uploadAttachment...`);
      const uploaded = await api.uploadAttachment([filePath], userId, ThreadType.User);
      console.log(`[sendSingleImage] uploadAttachment result=`, JSON.stringify(uploaded));

      if (!uploaded || uploaded.length === 0) {
        throw new Error("uploadAttachment trả về rỗng");
      }
    } catch (err) {
      console.error(`[sendSingleImage] ERROR:`, err.message);
      throw err;
    } finally {
      if (isTemp) {
        try { fs.unlinkSync(filePath); } catch (_) {}
      }
    }
  }

  // ── Gửi nhiều ảnh cho 1 user ─────────────────────────────────────────────
  async sendImages(accountId, userId, memberName, imageSources = []) {
    console.log(`[sendImages] accountId=${accountId} userId=${userId} count=${imageSources.length}`);

    const api = this.getApi(accountId);
    if (!api) {
      console.error(`[sendImages] API not found for accountId=${accountId}`);
      return { success: false, error: "Account not found" };
    }
    if (!imageSources.length) return { success: true, skipped: true };

    const acc   = this.accounts.get(accountId);
    const delay = (ms) => new Promise((r) => setTimeout(r, ms));
    const errors = [];

    for (let i = 0; i < imageSources.length; i++) {
      console.log(`[sendImages] Sending image ${i + 1}/${imageSources.length}`);
      try {
        await this.sendSingleImage(api, userId, imageSources[i]);
        console.log(`[sendImages] Image ${i + 1} sent OK`);
        if (i < imageSources.length - 1) await delay(1200);
      } catch (err) {
        console.error(`[sendImages] Image ${i + 1} FAILED:`, err.message);
        errors.push({ index: i + 1, error: err.message });
      }
    }

    const success = errors.length === 0;
    const result  = {
      accountId, accountName: acc.info.name, userId, memberName,
      action: "sendImage",
      status: success
        ? "success"
        : errors.length === imageSources.length
          ? "error"
          : "partial",
      message: success
        ? `Gửi ${imageSources.length} ảnh thành công`
        : `Gửi ${imageSources.length - errors.length}/${imageSources.length} ảnh thành công`,
      errors,
      timestamp: new Date().toISOString(),
    };

    console.log(`[sendImages] DONE status=${result.status} errors=`, errors);
    this.emit("action:result", result);
    return { success, result };
  }

  async runBatchAction({
    accountIds, members,
    doAddFriend = false, doSendMessage = false, doSendImage = false,
    friendMsg, messageText, imageSources = [],
    delayMin = 3, delayMax = 8, interval2Loop = 5, maxLoops = 1,
  }) {
    console.log(`[runBatchAction] START doAddFriend=${doAddFriend} doSendMessage=${doSendMessage} doSendImage=${doSendImage} imageSources=${imageSources.length} members=${members.length}`);

    const delay       = (ms) => new Promise((r) => setTimeout(r, ms));
    const randomDelay = () => delay((delayMin + Math.random() * (delayMax - delayMin)) * 1000);
    let accIdx = 0;

    for (let loop = 0; loop < maxLoops; loop++) {
      for (const member of members) {
        const accountId = accountIds[accIdx % accountIds.length];
        accIdx++;

        if (doAddFriend) {
          await this.addFriend(accountId, member.userId, member.name, friendMsg);
          await randomDelay();
        }
        if (doSendMessage) {
          await this.sendMessage(accountId, member.userId, member.name, messageText);
          await randomDelay();
        }
        if (doSendImage && imageSources.length > 0) {
          await this.sendImages(accountId, member.userId, member.name, imageSources);
          await randomDelay();
        }
      }
      if (loop < maxLoops - 1) await delay(interval2Loop * 60 * 1000);
    }

    this.emit("batch:done", { totalMembers: members.length });
    return { success: true };
  }
}