import { Zalo } from "zca-js";
import { v4 as uuidv4 } from "uuid";
import sharp from "sharp";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { ThreadType } from "zca-js";
// Thêm vào đầu file, sau các import khác
import { adminDb } from "../firebaseAdmin.js";
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir   = path.resolve(__dirname, "../../");

const ACCOUNTS_FILE = path.resolve(__dirname, "../../accounts_saved.json");

function loadSavedAccounts() {
  try {
    if (fs.existsSync(ACCOUNTS_FILE)) {
      return JSON.parse(fs.readFileSync(ACCOUNTS_FILE, "utf-8"));
    }
  } catch (err) {
    console.error("[loadSavedAccounts] Lỗi đọc file:", err.message);
  }
  return [];
}

function persistAccounts(accounts) {
  try {
    const data = [...accounts.entries()].map(([accountId, acc]) => ({
      accountId,
      cookie:    acc.cookie,
      imei:      acc.imei,
      userAgent: acc.userAgent,
      info:      acc.info,
    }));
    fs.writeFileSync(ACCOUNTS_FILE, JSON.stringify(data, null, 2), "utf-8");
  } catch (err) {
    console.error("[persistAccounts] Lỗi ghi file:", err.message);
  }
}

export class ZaloManager {
  constructor(io) {
    this.io              = io;
    this.accounts        = new Map();
    this._batchRunning   = false;
    this._batchAbort     = false;

    // ✅ FIX 1: Đánh dấu restore status để /health trả đúng trạng thái
    this._restoreDone    = false;
    this._restorePromise = this._restoreAccounts().then(() => {
      this._restoreDone = true;
      console.log(`[ZaloManager] ✅ Restore hoàn tất, accounts: ${this.accounts.size}`);
    });
  }

  async _restoreAccounts() {
    const saved = loadSavedAccounts();
    if (!saved.length) return;
    console.log(`[restore] 🔄 Đang restore ${saved.length} tài khoản...`);
    for (const item of saved) {
      try {
        await this.addAccount({
          cookie:    item.cookie,
          imei:      item.imei,
          userAgent: item.userAgent,
          _forceId:  item.accountId,
        });
        console.log(`[restore] ✅ Restored: ${item.info?.name || item.accountId}`);
      } catch (err) {
        console.error(`[restore] ❌ Lỗi restore ${item.accountId}:`, err.message);
      }
    }
  }

  emit(event, data) {
    this.io.emit(event, data);
  }

  stopBatch() {
    if (this._batchRunning) {
      this._batchAbort = true;
      console.log("[stopBatch] ⏹ Đã yêu cầu dừng batch.");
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
        const newId  = result.accountId;
        const newAcc = this.accounts.get(newId);
        if (newAcc) {
          this.accounts.set(accountId, newAcc);
          this.accounts.delete(newId);
          newAcc.info.id = accountId;
          persistAccounts(this.accounts);
          this.emit("account:upgraded", { accountId, info: newAcc.info });
        }
      }
      return result;
    } catch (err) {
      console.error("[upgradeAccount]", accountId, err.message);
      return { success: false, error: err.message };
    }
  }

  async addAccount({ cookie, imei, userAgent, _forceId }) {
    const accountId = _forceId || uuidv4();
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

      const ua = userAgent || "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

      const zalo = new Zalo({
        imageMetadataGetter: async (filePath) => {
          try {
            const data = await fs.promises.readFile(filePath);
            const meta = await sharp(data).metadata();
            return { width: meta.width || 800, height: meta.height || 800, totalSize: data.length, fileName: path.basename(filePath) };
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

      const profile = await api.fetchAccountInfo();
      const info = {
        id:     profile?.profile?.userId      || accountId,
        name:   profile?.profile?.displayName || "Unknown",
        phone:  profile?.profile?.phoneNumber || "",
        avatar: profile?.profile?.avatar      || "",
        status: "Live",
      };

      this.accounts.set(accountId, { api, info, status: "Live", cookie, imei, userAgent });
      persistAccounts(this.accounts);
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
      const ua   = userAgent || "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36";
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
    persistAccounts(this.accounts);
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
    if (!api) return { success: false, error: "Vui Lòng Đăng Nhập Lại" };
    try {
      const firstPage   = await api.getGroupLinkInfo({ link: groupLink, memberPage: 1 });
      let allMembers    = firstPage?.currentMems || [];
      const totalMember = firstPage?.totalMember || 0;
      const creatorId   = String(firstPage?.creatorId || "");
      const adminIds    = new Set((firstPage?.adminIds || []).map(String));
      let memberPage    = 2;
      while (allMembers.length < totalMember) {
        const nextPage    = await api.getGroupLinkInfo({ link: groupLink, memberPage });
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
          name:   m.dName || m.displayName || m.zaloName || "Unknown",
          gender: m.gender === 1 ? "Nam" : m.gender === 2 ? "Nữ" : "",
          dob: m.dob || "", phone: m.phoneNumber || "", role,
          avatar: m.avatar ? (m.avatar.startsWith("//") ? `https:${m.avatar}` : m.avatar) : "",
          status: "", selected: false,
        };
      });

      for (let i = 0; i < formatted.length; i += 50) {
        const chunk = formatted.slice(i, i + 50);
        try {
          const resInfo  = await api.getUserInfo(chunk.map(m => m.userId));
          const profiles = resInfo?.changed_profiles || {};
          chunk.forEach(m => {
            const info = profiles[m.userId];
            if (info) {
              m.avatar = info.avatar || m.avatar || "";
              if (!m.name || m.name === "Unknown") m.name = info.displayName || m.userId;
            }
          });
        } catch (err) {
          console.error("[getGroupMembers] getUserInfo lỗi:", err.message);
        }
      }

      return { success: true, members: formatted, groupLink, total: allMembers.length };
    } catch (err) {
      console.error("[getGroupMembers] ❌", err.message);
      return { success: false, error: err.message };
    }
  }

  async addFriend(accountId, userId, memberName, friendMsg) {
    const api = this.getApi(accountId);
    if (!api) return { success: false, action: "addFriend", error: "Account not found" };
    const msg = (friendMsg || "Xin chào {name}, mình muốn kết bạn!").replace(/\{name\}/g, memberName);
    try {
      await api.sendFriendRequest(msg, userId);
      return { success: true, action: "addFriend", message: "Kết bạn thành công" };
    } catch (err) {
      return { success: false, action: "addFriend", message: this._friendlyError("addFriend", err.message), rawError: err.message };
    }
  }

  async sendMessage(accountId, userId, memberName, messageText) {
    const api = this.getApi(accountId);
    if (!api) return { success: false, action: "sendMessage", error: "Account not found" };
    const finalText = (messageText || "Xin chào {name}!").replace(/\{name\}/g, memberName);
    try {
      console.log(`[sendMessage] 📤 uid=${userId} text="${finalText}"`);
      await api.sendMessage({ msg: finalText }, userId, ThreadType.User);
      return { success: true, action: "sendMessage", message: "Nhắn tin thành công" };
    } catch (err) {
      console.error(`[sendMessage] ❌ uid=${userId} error:`, err.message);
      return { success: false, action: "sendMessage", message: this._friendlyError("sendMessage", err.message), rawError: err.message };
    }
  }

  async _resolveImagePath(imageSource) {
    if (imageSource.type === "url") {
      const res     = await fetch(imageSource.value);
      const buffer  = Buffer.from(await res.arrayBuffer());
      const tmpPath = path.join(rootDir, `uploads/tmp_${Date.now()}_${Math.random().toString(36).slice(2)}.jpg`);
      fs.writeFileSync(tmpPath, buffer);
      return { filePath: tmpPath, isTemp: true };
    }
    const filePath = path.resolve(rootDir, imageSource.value);
    return { filePath, isTemp: false };
  }

async sendImages(accountId, userId, memberName, imageSources = []) {
  console.log(`[sendImages] 📤 START — accountId=${accountId} userId=${userId} sources=${JSON.stringify(imageSources)}`);

  const api = this.getApi(accountId);
  if (!api) {
    console.error(`[sendImages] ❌ Không tìm thấy API cho accountId=${accountId}`);
    return { success: false, action: "sendImage", error: "Vui Lòng Đăng Nhập Lại" };
  }
  if (!imageSources.length) {
    return { success: true, action: "sendImage", skipped: true };
  }

  const delay = (ms) => new Promise(r => setTimeout(r, ms));
  const resolved = [];
  const tempFiles = [];

  for (const src of imageSources) {
    console.log(`[sendImages] 🔍 Resolving:`, src);
    const r = await this._resolveImagePath(src);
    console.log(`[sendImages] ✅ Resolved → filePath=${r.filePath} exists=${fs.existsSync(r.filePath)}`);
    resolved.push(r);
  }

  let successCount = 0;
  const errors = [];

  for (let i = 0; i < resolved.length; i++) {
    let { filePath, isTemp } = resolved[i];

    if (!fs.existsSync(filePath)) {
      console.error(`[sendImages] ❌ File không tồn tại: ${filePath}`);
      errors.push({ index: i + 1, filename: path.basename(filePath), error: "File không tồn tại" });
      continue;
    }

    // Convert sang jpg nếu không phải jpg
    const ext = path.extname(filePath).toLowerCase();
    if (ext !== ".jpg" && ext !== ".jpeg") {
      const convertedPath = path.join(rootDir, `uploads/tmp_converted_${Date.now()}.jpg`);
      try {
        await sharp(filePath).jpeg({ quality: 90 }).toFile(convertedPath);
        console.log(`[sendImages] 🔄 Converted ${ext} → .jpg`);
        if (isTemp) tempFiles.push(filePath);
        filePath = convertedPath;
        isTemp = true;
        tempFiles.push(convertedPath);
      } catch (err) {
        console.error(`[sendImages] ❌ Convert thất bại:`, err.message);
        errors.push({ index: i + 1, filename: path.basename(filePath), error: "Convert thất bại: " + err.message });
        continue;
      }
    }

    if (isTemp) tempFiles.push(filePath);

    console.log(`[sendImages] 📁 File size: ${fs.statSync(filePath).size} bytes`);

    try {
      // ✅ Bước 1: Upload attachment trước
      console.log(`[sendImages] 📤 uploadAttachment: ${filePath}`);
      const uploaded = await api.uploadAttachment([filePath], userId, ThreadType.User);
      console.log(`[sendImages] 📦 uploadAttachment result:`, JSON.stringify(uploaded, null, 2));

      if (!uploaded?.length) {
        console.error(`[sendImages] ❌ uploadAttachment trả về rỗng`);
        errors.push({ index: i + 1, filename: path.basename(filePath), error: "Upload thất bại" });
        continue;
      }

      // ✅ Bước 2: Gửi message kèm attachment đã upload
      console.log(`[sendImages] 🚀 Gửi message với attachment đã upload`);
      const result = await api.sendMessage(
        { msg: "", attachments: uploaded },
        userId,
        ThreadType.User
      );
      console.log(`[sendImages] ✅ RAW RESULT:`, JSON.stringify(result, null, 2));

      if (!result?.attachment?.length && result?.message === null) {
        console.error(`[sendImages] ⚠️ Zalo trả về rỗng`);
        errors.push({ index: i + 1, filename: path.basename(filePath), error: "Zalo không nhận ảnh" });
      } else {
        successCount++;
      }

      if (i < resolved.length - 1) await delay(1500);
    } catch (err) {
      console.error(`[sendImages] ❌ [${i+1}] error:`, err.message, err.stack);
      errors.push({ index: i + 1, filename: path.basename(filePath), error: err.message });
    }
  }

  // Xóa file tạm
  for (const tmp of tempFiles) {
    try { fs.unlinkSync(tmp); } catch (_) {}
  }

  const finalResult = {
    success: errors.length === 0,
    action: "sendImage",
    message: `Gửi ${successCount}/${resolved.length} ảnh thành công`,
    ...(errors.length > 0 && { errors }),
  };
  console.log(`[sendImages] 🏁 DONE — result:`, JSON.stringify(finalResult));
  return finalResult;
}

  _friendlyError(action, rawError = "") {
    const msg = rawError.toLowerCase();

    if (action === "addFriend") {
      if (msg.includes("already") || msg.includes("friend"))   return "Đã là bạn bè hoặc đã gửi lời mời";
      if (msg.includes("block") || msg.includes("chặn"))       return "Người dùng đã chặn kết bạn";
      if (msg.includes("limit") || msg.includes("quota"))      return "Đã đạt giới hạn gửi lời mời";
      if (msg.includes("privacy") || msg.includes("private"))  return "Tài khoản không cho phép kết bạn";
      return `Kết bạn thất bại: ${rawError}`;
    }

    if (action === "sendMessage") {
      if (msg.includes("block") || msg.includes("chặn"))       return "Người dùng đã chặn nhắn tin";
      if (msg.includes("friend") || msg.includes("stranger"))  return "Chỉ bạn bè mới có thể nhắn tin";
      if (msg.includes("limit") || msg.includes("quota"))      return "Đã đạt giới hạn gửi tin nhắn";
      if (msg.includes("privacy") || msg.includes("private"))  return "Tài khoản không cho phép nhận tin nhắn";
      return `Nhắn tin thất bại: ${rawError}`;
    }

    if (action === "sendImage") {
      if (msg.includes("block") || msg.includes("chặn"))       return "Người dùng đã chặn gửi ảnh";
      if (msg.includes("size") || msg.includes("large"))       return "File ảnh quá lớn";
      return `Gửi ảnh thất bại: ${rawError}`;
    }

    return rawError;
  }

  // ─────────────────────────────────────────────
  // joinGroup — Tham gia nhóm qua link
  // ─────────────────────────────────────────────
  async joinGroup(accountId, link) {
    const api = this.getApi(accountId);
    const accInfo = this.getAccounts().find((a) => a.accountId === accountId);
    const accName = accInfo?.name || accountId;

    if (!api) {
      return {
        success:   false,
        authError: true,
        error:     `Tài khoản "${accName}" chưa đăng nhập hoặc không hợp lệ.`,
      };
    }

    try {
      // Thử lấy thông tin nhóm trước để check đã là member chưa
      let groupInfo = null;
      try {
        groupInfo = await api.getGroupLinkInfo({ link, memberPage: 1 });
      } catch (_) {
        // Bỏ qua — cứ thử join
      }

      // Nếu đã là thành viên
      if (groupInfo?.isMember === true || groupInfo?.joined === true) {
        console.log(`[joinGroup] ℹ️ accId=${accountId} đã là member của: ${link}`);
        return {
          success:       true,
          alreadyMember: true,
          message:       "Tài khoản đã là thành viên của nhóm này.",
          groupName:     groupInfo?.name || "",
          groupId:       groupInfo?.groupId || "",
        };
      }

      console.log(`[joinGroup] 🔗 accId=${accountId} đang join: ${link}`);
      const result = await api.joinGroupLink(link);
      console.log(`[joinGroup] ✅ accId=${accountId} join thành công: ${link}`);

      return {
        success:       true,
        alreadyMember: false,
        message:       "Đã tham gia nhóm thành công.",
        raw:           result,
      };
    } catch (err) {
      const msg = err?.message || String(err) || "";
      const low = msg.toLowerCase();

      console.error(`[joinGroup] ❌ accId=${accountId} link=${link} error:`, msg);

      // Đã là thành viên (Zalo trả lỗi)
      if (
        low.includes("already") || low.includes("member") ||
        low.includes("đã là") || low.includes("joined") ||
        low.includes("tham gia")
      ) {
        return {
          success:       true,
          alreadyMember: true,
          message:       "Tài khoản đã là thành viên của nhóm này.",
        };
      }

      // Link hết hạn / không tồn tại
      if (
        low.includes("not found") || low.includes("invalid") ||
        low.includes("expired") || low.includes("404") ||
        low.includes("không tồn tại") || low.includes("hết hạn") ||
        low.includes("invalid link")
      ) {
        return {
          success: false,
          error:   "Link nhóm không hợp lệ hoặc đã hết hạn.",
        };
      }

      // Nhóm đầy / bị hạn chế / bị chặn
      if (
        low.includes("full") || low.includes("limit") ||
        low.includes("restricted") || low.includes("block") ||
        low.includes("banned") || low.includes("spam") ||
        low.includes("429")
      ) {
        return {
          success: false,
          error:   "Nhóm đã đầy hoặc tài khoản bị hạn chế tham gia nhóm.",
        };
      }

      // Lỗi auth / session
      if (
        low.includes("login") || low.includes("session") ||
        low.includes("token") || low.includes("unauthorized") ||
        low.includes("unauthenticated") || low.includes("403") ||
        low.includes("cookie") || low.includes("hết phiên")
      ) {
        return {
          success:   false,
          authError: true,
          error:     `Tài khoản "${accName}" hết phiên đăng nhập. Vui lòng đăng nhập lại.`,
        };
      }

      return {
        success: false,
        error:   msg || "Lỗi không xác định khi tham gia nhóm.",
      };
    }
  }

  async runBatchAction({
    accountIds, members,
    doAddFriend = false, doSendMessage = false, doSendImage = false,
    friendMsg, messageText, imageSources = [],
    delayMin = 3, delayMax = 8, interval2Loop = 5, maxLoops = 1,
  }) {
    console.log(`[runBatchAction] 🚀 Nhận batch: ${members?.length} members, ${accountIds?.length} accounts`);
    console.log(`[runBatchAction] Hành động: addFriend=${doAddFriend}, sendMsg=${doSendMessage}, sendImg=${doSendImage}`);
    console.log(`[runBatchAction] Members:`, members?.map(m => `${m.name}(${m.userId})`));

    if (!members?.length) {
      console.error("[runBatchAction] ❌ Không có members nào được truyền vào!");
      this.emit("batch:done", { totalMembers: 0, processed: 0 });
      return { success: false, error: "Không có members" };
    }

    // ✅ FIX 2: Chờ _restoreAccounts() xong — _restoreDone đảm bảo accounts Map đã đầy
    if (!this._restoreDone && this._restorePromise) {
      console.log("[runBatchAction] ⏳ Đang chờ restore accounts...");
      await this._restorePromise;
      console.log(`[runBatchAction] ✅ Restore xong, accounts: ${this.accounts.size}`);
    }

    if (this.accounts.size === 0) {
      console.error("[runBatchAction] ❌ Không có tài khoản nào — cookie có thể hết hạn!");
      this.emit("batch:done", { totalMembers: 0, processed: 0 });
      return { success: false, error: "Không có tài khoản nào khả dụng" };
    }

    // ✅ Force reset — không chờ batch cũ, kill ngay
    if (this._batchRunning) {
      console.log("[runBatchAction] ⚠️ Batch cũ chưa dừng — force reset!");
    }
    this._batchRunning = true;
    this._batchAbort   = false;

    const totalMembers = members.length * maxLoops;
    const delay = (ms) => new Promise(r => setTimeout(r, ms));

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
      await abortableDelay(ms);
    };

    let accIdx    = 0;
    let processed = 0;

    try {
      for (let loop = 0; loop < maxLoops; loop++) {
        if (this._batchAbort) break;

        for (const member of members) {
          if (this._batchAbort) break;

          const accountId  = accountIds[accIdx % accountIds.length];
          const acc        = this.accounts.get(accountId);
          const accName    = acc?.info?.name || accountId;
          accIdx++;

          console.log(`[runBatchAction] 🔄 Xử lý (${processed + 1}/${members.length}) - ${member.name} [${member.userId}] via acc: ${accName}`);

          const actionPromises = [];
          if (doAddFriend)                        actionPromises.push(this.addFriend(accountId, member.userId, member.name, friendMsg));
          if (doSendMessage)                      actionPromises.push(this.sendMessage(accountId, member.userId, member.name, messageText));
          if (doSendImage && imageSources.length) actionPromises.push(this.sendImages(accountId, member.userId, member.name, imageSources));

          const results = await Promise.allSettled(actionPromises);

          const actionResults = results.map((r) => {
            if (r.status === "fulfilled") return r.value;
            return { success: false, action: "unknown", message: r.reason?.message || "Lỗi không xác định" };
          });

          const anySuccess = actionResults.some(r => r.success);
          const allSuccess = actionResults.every(r => r.success);
          const overallStatus = allSuccess ? "success" : anySuccess ? "partial" : "error";

          const summaryParts = actionResults.map(r => {
            const icon  = r.success ? "✅" : "❌";
            const label = { addFriend: "Kết bạn", sendMessage: "Nhắn tin", sendImage: "Gửi ảnh" }[r.action] || r.action;
            return `${icon} ${label}: ${r.message || (r.success ? "Thành công" : "Thất bại")}`;
          });

          this.emit("action:result", {
            accountId,
            accountName: accName,
            userId:      member.userId,
            memberName:  member.name,
            status:      overallStatus,
            actions:     actionResults,
            summary:     summaryParts.join(" | "),
            timestamp:   new Date().toISOString(),
          });

          processed++;
          console.log(`[runBatchAction] ✅ ${processed}/${members.length} - ${member.name} | ${summaryParts.join(" | ")}`);

          const isLastOverall = (loop === maxLoops - 1) && (processed >= members.length);
          if (!isLastOverall && !this._batchAbort) {
            await randomDelay();
          }
        }

        if (loop < maxLoops - 1 && !this._batchAbort) {
          console.log(`[runBatchAction] 💤 Nghỉ ${interval2Loop} phút...`);
          await abortableDelay(interval2Loop * 60 * 1000);
        }
      }
    } catch (err) {
      if (err.message !== "ABORTED") {
        console.error("[runBatchAction] ❌ Lỗi:", err.message);
      }
    } finally {
      this._batchRunning = false;
      this._batchAbort   = false;
    }

    this.emit("batch:done", { totalMembers: members.length * maxLoops, processed });
    console.log(`[runBatchAction] 🏁 Xong! Đã xử lý ${processed}/${members.length * maxLoops}`);
    return { success: true };
  }
}