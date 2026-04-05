import { Zalo } from "zca-js";
import { v4 as uuidv4 } from "uuid";
import sharp from "sharp";
import fs from "fs";

export class ZaloManager {
  constructor(io) {
    this.io = io;
    this.accounts = new Map();
  }

  emit(event, data) {
    this.io.emit(event, data);
  }

  // ── Lấy account object theo id (dùng cho open-browser) ──────────────────
  getAccountById(accountId) {
    const acc = this.accounts.get(accountId);
    if (!acc) return null;
    return {
      accountId,
      cookie:    acc.cookie,
      imei:      acc.imei,
      userAgent: acc.userAgent,
      ...acc.info,
    };
  }

  // Upgrade account Pending -> Live sau khi user quet QR tren browser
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
          console.log("[upgradeAccount] emit account:upgraded", accountId, newAcc.info);
        }
      }
      return result;
    } catch (err) {
      console.error("[upgradeAccount] " + accountId + ":", err.message);
      return { success: false, error: err.message };
    }
  }

  async addAccount({ cookie, imei, userAgent }) {
    const accountId = uuidv4();
    try {
      // Parse cookie string -> array of objects nếu cần
      let parsedCookie = cookie;
      if (typeof cookie === "string") {
        try {
          parsedCookie = JSON.parse(cookie);
        } catch {
          // cookie dạng "key=value; key2=value2" -> array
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

      // Nếu là object (không phải array) thì convert sang array
      if (!Array.isArray(parsedCookie) && typeof parsedCookie === "object") {
        parsedCookie = Object.entries(parsedCookie).map(([name, value]) => ({
          name,
          value: String(value),
          domain: "chat.zalo.me",
          path: "/",
          secure: true,
        }));
      }

      const ua = userAgent ||
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

      console.log("[addAccount] parsedCookie isArray:", Array.isArray(parsedCookie), "length:", parsedCookie?.length);
      console.log("[addAccount] imei:", imei || "(empty)");
      console.log("[addAccount] cookie sample:", JSON.stringify(parsedCookie)?.slice(0, 200));

      const zalo = new Zalo({
        imageMetadataGetter: async (filePath) => {
          const data = await fs.promises.readFile(filePath);
          const meta = await sharp(data).metadata();
          return { width: meta.width, height: meta.height };
        },
      });

      // Dùng zalo.login() thay vì loginCookie() trực tiếp
      const api = await zalo.login({
        cookie: parsedCookie,
        imei: imei || uuidv4(),
        userAgent: ua,
      });

      const profile = await api.fetchAccountInfo();
      console.log("PROFILE RAW:", JSON.stringify(profile, null, 2));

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

  // ── Lưu tài khoản phone/password vào store (chờ quét QR để lấy cookie) ──
  async loginWithPassword({ phone, password, imei, userAgent }) {
    const accountId = uuidv4();
    try {
      const ua = userAgent ||
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

      const info = {
        id:     accountId,
        name:   phone,
        phone,
        avatar: "",
        status: "Pending",
      };

      this.accounts.set(accountId, {
        api:      null,
        info,
        status:   "Pending",
        cookie:   "",
        password,
        imei:     imei || "",
        userAgent: ua,
      });

      this.emit("account:added", { accountId, info });

      return {
        success:   true,
        accountId,
        info,
        cookie:    "",
        imei:      imei || "",
        userAgent: ua,
      };
    } catch (err) {
      console.error(`[loginWithPassword] ${phone}:`, err.message);
      return { success: false, error: err.message };
    }
  }

  removeAccount(accountId) {
    this.accounts.delete(accountId);
    this.emit("account:removed", { accountId });
  }

  getAccounts() {
    const list = [];
    for (const [accountId, acc] of this.accounts.entries()) {
      list.push({ accountId, ...acc.info, status: acc.status });
    }
    return list;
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
        if (pageMembers.length === 0) break;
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
          stt: idx + 1,
          userId: memberId,
          name: m.dName || m.displayName || m.zaloName || "Unknown",
          gender: m.gender === 1 ? "Nam" : m.gender === 2 ? "Nữ" : "",
          dob: m.dob || "",
          phone: m.phoneNumber || "",
          role,
          avatar: m.avatar ? (m.avatar.startsWith("//") ? `https:${m.avatar}` : m.avatar) : "",
          status: "",
          selected: false,
        };
      });
      return { success: true, members: formatted, groupLink, total: allMembers.length };
    } catch (err) {
      console.error("Get group members error:", err);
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
      return { success: true, result };
    } catch (err) {
      const result = { accountId, accountName: acc.info.name, userId, memberName, action: "addFriend", status: "error", message: err.message, timestamp: new Date().toISOString() };
      this.emit("action:result", result);
      return { success: false, error: err.message };
    }
  }

  async sendMessage(accountId, userId, memberName, messageText) {
    const api = this.getApi(accountId);
    if (!api) return { success: false, error: "Account not found" };
    const acc = this.accounts.get(accountId);
    const finalText = (messageText || "Xin chào {name}!").replace(/\{name\}/g, memberName);
    try {
      await api.sendMessage({ msg: finalText }, userId, 0);
      const result = { accountId, accountName: acc.info.name, userId, memberName, action: "sendMessage", status: "success", message: "Nhắn tin thành công", timestamp: new Date().toISOString() };
      this.emit("action:result", result);
      return { success: true, result };
    } catch (err) {
      const result = { accountId, accountName: acc.info.name, userId, memberName, action: "sendMessage", status: "error", message: err.message, timestamp: new Date().toISOString() };
      this.emit("action:result", result);
      return { success: false, error: err.message };
    }
  }

  async sendSingleImage(api, userId, imageSource) {
    const fs = await import("fs");
    const path = await import("path");
    const { fileURLToPath } = await import("url");
    const __dirname = path.default.dirname(fileURLToPath(import.meta.url));
    const rootDir = path.default.resolve(__dirname, "../../");
    let filePath;
    if (imageSource.type === "url") {
      const res = await fetch(imageSource.value);
      const arrayBuffer = await res.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);
      const tmpName = path.default.join(rootDir, `uploads/tmp_${Date.now()}.jpg`);
      fs.default.writeFileSync(tmpName, buffer);
      filePath = tmpName;
    } else {
      filePath = path.default.resolve(rootDir, imageSource.value);
    }
    if (!fs.default.existsSync(filePath)) throw new Error(`File không tồn tại: ${filePath}`);
    try {
      const result = await api.uploadAttachment([filePath], userId, 0);
      console.log("📤 uploadAttachment result:", JSON.stringify(result));
    } finally {
      if (imageSource.type === "url" && filePath.includes("tmp_")) fs.default.unlinkSync(filePath);
    }
  }

  async sendImages(accountId, userId, memberName, imageSources = []) {
    const api = this.getApi(accountId);
    if (!api) return { success: false, error: "Account not found" };
    if (!imageSources.length) return { success: true, skipped: true };
    const acc = this.accounts.get(accountId);
    const delay = (ms) => new Promise((r) => setTimeout(r, ms));
    const errors = [];
    for (let i = 0; i < imageSources.length; i++) {
      try {
        await this.sendSingleImage(api, userId, imageSources[i]);
        if (i < imageSources.length - 1) await delay(1200);
      } catch (err) {
        errors.push({ index: i + 1, error: err.message });
      }
    }
    const success = errors.length === 0;
    const result = { accountId, accountName: acc.info.name, userId, memberName, action: "sendImages", status: success ? "success" : errors.length === imageSources.length ? "error" : "partial", message: success ? `Gửi ${imageSources.length} ảnh thành công` : `Gửi ${imageSources.length - errors.length}/${imageSources.length} ảnh thành công`, errors, timestamp: new Date().toISOString() };
    this.emit("action:result", result);
    return { success, result };
  }

  async runBatchAction({ accountIds, members, doAddFriend = false, doSendMessage = false, doSendImage = false, friendMsg, messageText, imageSources = [], delayMin = 3, delayMax = 8, interval2Loop = 5, maxLoops = 1 }) {
    const delay = (ms) => new Promise((r) => setTimeout(r, ms));
    const randomDelay = () => delay((delayMin + Math.random() * (delayMax - delayMin)) * 1000);
    let accIdx = 0;
    for (let loop = 0; loop < maxLoops; loop++) {
      for (const member of members) {
        const accountId = accountIds[accIdx % accountIds.length];
        accIdx++;
        if (doAddFriend) { await this.addFriend(accountId, member.userId, member.name, friendMsg); await randomDelay(); }
        if (doSendMessage) { await this.sendMessage(accountId, member.userId, member.name, messageText); await randomDelay(); }
        if (doSendImage && imageSources.length > 0) { await this.sendImages(accountId, member.userId, member.name, imageSources); await randomDelay(); }
      }
      if (loop < maxLoops - 1) await delay(interval2Loop * 60 * 1000);
    }
    this.emit("batch:done", { totalMembers: members.length });
    return { success: true };
  }
}