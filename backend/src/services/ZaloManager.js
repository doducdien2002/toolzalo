import { Zalo } from "zca-js";
import { v4 as uuidv4 } from "uuid";
import sharp from "sharp";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { ThreadType } from "zca-js";
import { adminDb } from "../firebaseAdmin.js";
// eslint-disable-next-line no-unused-vars
// ✅ PATCH JSON.parse để giữ số nguyên lớn (int64) thành string
const _origParse = JSON.parse;
JSON.parse = (text, reviver) => {
  if (typeof text !== "string") return _origParse(text, reviver);
  const safe = text.replace(/:\s*(\d{16,})/g, ':"$1"');
  return _origParse(safe, reviver);
};

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir   = path.resolve(__dirname, "../../");

// ─────────────────────────────────────────────
// Firestore persistence (thay thế accounts_saved.json)
// ─────────────────────────────────────────────
async function loadSavedAccounts() {
  try {
    if (!adminDb) {
      console.warn("[loadSavedAccounts] ⚠️ Firestore chưa sẵn sàng, bỏ qua restore.");
      return [];
    }
    const snap = await adminDb.collection("saved_accounts").get();
    const docs = snap.docs.map(doc => ({ accountId: doc.id, ...doc.data() }));
    console.log(`[loadSavedAccounts] ✅ Đọc được ${docs.length} tài khoản từ Firestore`);
    return docs;
  } catch (err) {
    console.error("[loadSavedAccounts] ❌ Lỗi đọc Firestore:", err.message);
    return [];
  }
}

async function persistAccount(accountId, acc) {
  try {
    if (!adminDb) return;
    if (!acc.cookie) return;
    await adminDb.collection("saved_accounts").doc(accountId).set({
      cookie:    acc.cookie,
      imei:      acc.imei      || "",
      userAgent: acc.userAgent || "",
      info:      acc.info      || {},
    }, { merge: true });
    console.log(`[persistAccount] ✅ Đã lưu Firestore: ${accountId}`);
  } catch (err) {
    console.error("[persistAccount] ❌ Lỗi ghi Firestore:", err.message);
  }
}

async function removeAccountFromFirestore(accountId) {
  try {
    if (!adminDb) return;
    await adminDb.collection("saved_accounts").doc(accountId).delete();
    console.log(`[removeAccount] ✅ Đã xóa Firestore: ${accountId}`);
  } catch (err) {
    console.error("[removeAccount] ❌ Lỗi xóa Firestore:", err.message);
  }
}

// ── Helpers ────────────────────────────────────────────────────────────────
function parseGender(g) {
  if (g === 0 || g === "0") return "Nam";
  if (g === 1 || g === "1") return "Nữ";
  return "";
}

function parseDob(sdob, dob) {
  if (sdob && typeof sdob === "string" && sdob.trim()) return sdob.trim();
  const dobNum = typeof dob === "number" ? dob : Number(dob);
  if (!isNaN(dobNum) && dobNum > 0) {
    const d = new Date(dobNum);
    return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
  }
  return "";
}

function parseLastAction(lastActionTime) {
  const t = typeof lastActionTime === "number" ? lastActionTime : Number(lastActionTime);
  if (!t || t <= 0) return "";
  const d = new Date(t);
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function parseStatus(isActive) {
  return isActive === 1 || isActive === "1" ? "Live" : "Die";
}

function normalizeAvatar(av) {
  if (!av) return "";
  if (av.startsWith("//")) return `https:${av}`;
  return av;
}

function cleanUserId(userId) {
  if (userId === null || userId === undefined) return "";
  if (typeof userId === "object") {
    const inner = userId.userId || userId.id || userId.uid || "";
    return String(inner).trim();
  }
  return String(userId).trim();
}

// ✅ resolveTargetId — ưu tiên globalId để dùng cross-account
function resolveTargetId(memberOrId) {
  if (typeof memberOrId === "object") {
    const userId = String(
      memberOrId.userId ||
      memberOrId.id     ||
      memberOrId.uid    ||
      ""
    ).trim();

    if (userId) {
      console.log(`[resolveTargetId] ✅ Dùng userId: ${userId}`);
      return userId;
    }

    const globalId = String(memberOrId.globalId || "").trim();
    console.warn(`[resolveTargetId] ⚠️ Không có userId, fallback globalId: ${globalId}`);
    return globalId;
  }

  return String(memberOrId).trim();
}

export class ZaloManager {
  constructor(io) {
    this.io              = io;
    this.accounts        = new Map();
    this._batchRunning   = false;
    this._batchAbort     = false;
    this._batchStopping  = false;
    this._restoreDone    = false;
    this._restorePromise = this._restoreAccounts().then(() => {
      this._restoreDone = true;
      console.log(`[ZaloManager] ✅ Restore hoàn tất, accounts: ${this.accounts.size}`);
    });
  }

  async _restoreAccounts() {
    const saved = await loadSavedAccounts();
    if (!saved.length) return;
    console.log(`[restore] 🔄 Đang restore ${saved.length} tài khoản...`);
    for (const item of saved) {
      if (!item.cookie) {
        console.warn(`[restore] ⚠️ Bỏ qua ${item.accountId} - không có cookie`);
        continue;
      }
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
      this._batchAbort    = true;
      this._batchStopping = true;
      console.log("[stopBatch] ⏹ Đã yêu cầu dừng batch.");
    }
  }

  async waitBatchStopped(timeoutMs = 10000) {
    const start = Date.now();
    while (this._batchRunning || this._batchStopping) {
      if (Date.now() - start > timeoutMs) {
        this._batchRunning  = false;
        this._batchStopping = false;
        this._batchAbort    = false;
        console.warn("[waitBatchStopped] ⚠️ Timeout — force reset batch flags.");
        break;
      }
      await new Promise(r => setTimeout(r, 100));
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
          await removeAccountFromFirestore(newId);
          await persistAccount(accountId, newAcc);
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
            return {
              width:  meta.width  || 800,
              height: meta.height || 800,
              size:   data.length,
            };
          } catch (err) {
            console.error("[imageMetadataGetter] Error:", err.message);
            const stat = await fs.promises.stat(filePath);
            return { width: 800, height: 800, size: stat.size };
          }
        },
      });

      const api = await zalo.login({ cookie: parsedCookie, imei: imei || uuidv4(), userAgent: ua });

      api.listener.start();
      console.log(`[addAccount] ✅ Listener started for ${accountId}`);
      await new Promise(r => setTimeout(r, 3000));

      const profile = await api.fetchAccountInfo();
      console.log(`[addAccount] fetchAccountInfo keys:`, Object.keys(profile || {}));

      const info = {
        id:           profile?.userId      || accountId,
        name:         profile?.displayName || profile?.zaloName || profile?.username || "Unknown",
        phone:        profile?.phoneNumber || "",
        avatar:       normalizeAvatar(profile?.avatar || ""),
        dob:          parseDob(profile?.sdob, profile?.dob),
        gender:       parseGender(profile?.gender),
        lastInteract: parseLastAction(profile?.lastActionTime),
        status:       parseStatus(profile?.isActive),
      };

      const accData = { api, info, status: info.status, cookie, imei, userAgent };
      this.accounts.set(accountId, accData);
      await persistAccount(accountId, accData);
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
      const info = { id: accountId, name: phone, phone, avatar: "", dob: "", gender: "", lastInteract: "", status: "Pending" };
      this.accounts.set(accountId, { api: null, info, status: "Pending", cookie: null, password, imei: imei || "", userAgent: ua });
      this.emit("account:added", { accountId, info });
      return { success: true, accountId, info };
    } catch (err) {
      return { success: false, error: err.message };
    }
  }

  async removeAccount(accountId) {
    this.accounts.delete(accountId);
    await removeAccountFromFirestore(accountId);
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
          stt:      idx + 1,
          userId:   memberId,
          globalId: memberId,
          name:     m.dName || m.displayName || m.zaloName || "Unknown",
          gender:   parseGender(m.gender),
          dob:      parseDob(m.sdob, m.dob),
          phone:    m.phoneNumber || m.phone || "",
          role,
          avatar:   normalizeAvatar(m.avatar),
          status:   "",
          selected: false,
        };
      });

      // ✅ Bước 1: getGroupMembersInfo để lấy globalId chính xác per member
      for (let i = 0; i < formatted.length; i += 50) {
        const chunk = formatted.slice(i, i + 50);
        try {
          const memInfo  = await api.getGroupMembersInfo(chunk.map(m => m.userId));
          const memProfs = memInfo?.profiles || {};
          chunk.forEach(m => {
            const mp = memProfs[m.userId] || memProfs[String(m.userId)];
            if (mp?.globalId) {
              m.globalId = String(mp.globalId).trim();
              m.name     = (!m.name || m.name === "Unknown")
                           ? (mp.displayName || mp.zaloName || m.userId)
                           : m.name;
              m.avatar   = normalizeAvatar(mp.avatar) || m.avatar;
            }
          });
        } catch (_) {}
      }

      // ✅ Bước 2: getUserInfo để lấy phone, gender, dob + fallback globalId
      for (let i = 0; i < formatted.length; i += 50) {
        const chunk = formatted.slice(i, i + 50);
        try {
          const resInfo   = await api.getUserInfo(chunk.map(m => m.userId));
          const changed   = resInfo?.changed_profiles   || {};
          const unchanged = resInfo?.unchanged_profiles || {};
          const profiles  = { ...unchanged, ...changed };
          chunk.forEach(m => {
            const info = profiles[m.userId] || profiles[String(m.userId)];
            if (info) {
              m.avatar  = normalizeAvatar(info.avatar) || m.avatar;
              m.name    = (!m.name || m.name === "Unknown")
                          ? (info.displayName || info.zaloName || m.userId)
                          : m.name;
              m.gender  = parseGender(info.gender);
              m.dob     = parseDob(info.sdob, info.dob);
              m.phone   = info.phoneNumber || m.phone;
              if (!m.globalId || m.globalId === m.userId) {
                m.globalId = String(info.globalId || "").trim() || m.userId;
              }
            }
          });
        } catch (err) {
          console.error("[getGroupMembers] getUserInfo lỗi:", err.message);
        }
      }

      const withGlobal    = formatted.filter(m => m.globalId && m.globalId !== m.userId).length;
      const withoutGlobal = formatted.filter(m => !m.globalId || m.globalId === m.userId).length;
      console.log(`[getGroupMembers] ✅ Total: ${formatted.length}, globalId khác userId: ${withGlobal}, fallback userId: ${withoutGlobal}`);

      return { success: true, members: formatted, groupLink, total: allMembers.length };
    } catch (err) {
      console.error("[getGroupMembers] ❌", err.message);
      return { success: false, error: err.message };
    }
  }

  async addFriend(accountId, memberOrId, memberName, friendMsg) {
    const api = this.getApi(accountId);
    if (!api) return { success: false, action: "addFriend", error: "Account not found" };

    const cleanId = resolveTargetId(memberOrId);
    const rawId   = typeof memberOrId === "object" ? (memberOrId.userId || memberOrId.id || "") : memberOrId;
    console.log(`[addFriend] userId raw="${rawId}" globalId resolved="${cleanId}" acc=${accountId}`);

    if (!cleanId) {
      return { success: false, action: "addFriend", message: "userId không hợp lệ" };
    }

    const msg = (friendMsg || "Xin chào {name}, mình muốn kết bạn!").replace(/\{name\}/g, memberName);
    try {
      await api.sendFriendRequest(msg, cleanId);
      return { success: true, action: "addFriend", message: "Kết bạn thành công" };
    } catch (err) {
      return { success: false, action: "addFriend", message: this._friendlyError("addFriend", err.message), rawError: err.message };
    }
  }

  async sendMessage(accountId, memberOrId, memberName, messageText) {
    const api = this.getApi(accountId);
    if (!api) return { success: false, action: "sendMessage", error: "Account not found" };

    const cleanId = resolveTargetId(memberOrId);
    const rawId   = typeof memberOrId === "object" ? (memberOrId.userId || memberOrId.id || "") : memberOrId;
    console.log(`[sendMessage] userId raw="${rawId}" globalId resolved="${cleanId}" acc=${accountId}`);

    if (!cleanId) {
      return { success: false, action: "sendMessage", message: "userId không hợp lệ" };
    }

    const finalText = (messageText || "Xin chào {name}!").replace(/\{name\}/g, memberName);
    try {
      await api.sendMessage({ msg: finalText }, cleanId, ThreadType.User);
      return { success: true, action: "sendMessage", message: "Nhắn tin thành công" };
    } catch (err) {
      console.error(`[sendMessage] ❌ id=${cleanId} error:`, err.message);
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

  async sendImages(accountId, memberOrId, memberName, imageSources = []) {
    const api = this.getApi(accountId);
    if (!api) return { success: false, action: "sendImage", error: "Vui Lòng Đăng Nhập Lại" };
    if (!imageSources.length) return { success: true, action: "sendImage", skipped: true };

    const cleanId = resolveTargetId(memberOrId);
    const rawId   = typeof memberOrId === "object" ? (memberOrId.userId || memberOrId.id || "") : memberOrId;
    console.log(`[sendImages] userId raw="${rawId}" globalId resolved="${cleanId}" acc=${accountId}`);

    if (!cleanId) {
      return { success: false, action: "sendImage", message: "userId không hợp lệ" };
    }

    const delay    = (ms) => new Promise(r => setTimeout(r, ms));
    const resolved = [];

    for (const src of imageSources) {
      resolved.push(await this._resolveImagePath(src));
    }

    let successCount = 0;
    const errors = [];

    for (let i = 0; i < resolved.length; i++) {
      const { filePath, isTemp } = resolved[i];
      const filename = path.basename(filePath);
      try {
        await api.sendMessage(
          { msg: "", attachments: [filePath] },
          cleanId,
          ThreadType.User
        );
        successCount++;
        if (i < resolved.length - 1) await delay(1500);
      } catch (err) {
        errors.push({ index: i + 1, filename, error: err.message });
      } finally {
        if (isTemp) try { fs.unlinkSync(filePath); } catch (_) {}
      }
    }

    const success = errors.length === 0;
    return {
      success,
      action:  "sendImage",
      message: `Gửi ${successCount}/${resolved.length} ảnh thành công`,
      ...(errors.length > 0 && { errors }),
    };
  }

  _friendlyError(action, rawError = "") {
    const msg = rawError.toLowerCase();

    if (action === "addFriend") {
      if (msg.includes("already") || msg.includes("friend"))   return "Đã là bạn bè hoặc đã gửi lời mời";
      if (msg.includes("block") || msg.includes("chặn"))       return "Người dùng đã chặn kết bạn";
      if (msg.includes("limit") || msg.includes("quota"))      return "Đã đạt giới hạn gửi lời mời";
      if (msg.includes("privacy") || msg.includes("private"))  return "Tài khoản không cho phép kết bạn";
      if (msg.includes("tham số") || msg.includes("invalid param")) return "userId không hợp lệ hoặc tài khoản bị hạn chế";
      return `Kết bạn thất bại: ${rawError}`;
    }

    if (action === "sendMessage") {
      if (msg.includes("block") || msg.includes("chặn"))       return "Người dùng đã chặn nhắn tin";
      if (msg.includes("friend") || msg.includes("stranger"))  return "Chỉ bạn bè mới có thể nhắn tin";
      if (msg.includes("limit") || msg.includes("quota"))      return "Đã đạt giới hạn gửi tin nhắn";
      if (msg.includes("privacy") || msg.includes("private"))  return "Tài khoản không cho phép nhận tin nhắn";
      if (msg.includes("tham số") || msg.includes("invalid param")) return "userId không hợp lệ";
      return `Nhắn tin thất bại: ${rawError}`;
    }

    if (action === "sendImage") {
      if (msg.includes("block") || msg.includes("chặn"))       return "Người dùng đã chặn gửi ảnh";
      if (msg.includes("size") || msg.includes("large"))       return "File ảnh quá lớn";
      return `Gửi ảnh thất bại: ${rawError}`;
    }

    return rawError;
  }

  async joinGroup(accountId, link) {
    const api     = this.getApi(accountId);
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
      let groupInfo = null;
      try {
        groupInfo = await api.getGroupLinkInfo({ link, memberPage: 1 });
      } catch (_) {}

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

      if (
        low.includes("already") || low.includes("member") ||
        low.includes("đã là")   || low.includes("joined") ||
        low.includes("tham gia")
      ) {
        return { success: true, alreadyMember: true, message: "Tài khoản đã là thành viên của nhóm này." };
      }

      if (
        low.includes("not found") || low.includes("invalid") ||
        low.includes("expired")   || low.includes("404") ||
        low.includes("không tồn tại") || low.includes("hết hạn") ||
        low.includes("invalid link")
      ) {
        return { success: false, error: "Link nhóm không hợp lệ hoặc đã hết hạn." };
      }

      if (
        low.includes("full")     || low.includes("limit") ||
        low.includes("restricted") || low.includes("block") ||
        low.includes("banned")   || low.includes("spam") ||
        low.includes("429")
      ) {
        return { success: false, error: "Nhóm đã đầy hoặc tài khoản bị hạn chế tham gia nhóm." };
      }

      if (
        low.includes("login")   || low.includes("session") ||
        low.includes("token")   || low.includes("unauthorized") ||
        low.includes("unauthenticated") || low.includes("403") ||
        low.includes("cookie")  || low.includes("hết phiên")
      ) {
        return {
          success:   false,
          authError: true,
          error:     `Tài khoản "${accName}" hết phiên đăng nhập. Vui lòng đăng nhập lại.`,
        };
      }

      return { success: false, error: msg || "Lỗi không xác định khi tham gia nhóm." };
    }
  }

  async runBatchAction({
    accountIds, members,
    doAddFriend = false, doSendMessage = false, doSendImage = false,
    friendMsg, messageText, imageSources = [],
    delayMin = 3, delayMax = 8, interval2Loop = 5, maxLoops = 1,
  }) {
    if (this._batchStopping || this._batchRunning) {
      if (this._batchStopping) {
        console.log("[runBatchAction] ⏳ Đang dừng batch cũ, chờ xong...");
        await this.waitBatchStopped();
        console.log("[runBatchAction] ✅ Batch cũ đã dừng, tiếp tục chạy mới.");
      } else {
        console.warn("[runBatchAction] ⚠️ Batch đang chạy, bỏ qua request mới!");
        return { success: false, error: "Batch đang chạy, vui lòng chờ hoặc dừng batch hiện tại." };
      }
    }

    // ✅ Dedupe + normalize, giữ nguyên cả globalId
    const seenIds = new Set();
    members = (members || [])
      .filter(m => {
        const uid = cleanUserId(m.userId);
        if (!uid || seenIds.has(uid)) return false;
        seenIds.add(uid);
        return true;
      })
      .map(m => ({
        userId:    cleanUserId(m.userId),
        globalId:  String(m.globalId || m.globalID || "").trim(),
        name:      m.name      || "",
        phone:     m.phone     || "",
        avatar:    m.avatar    || "",
        role:      m.role      || "",
        groupLink: m.groupLink || m._groupLink || "",
      }));

    const withGlobal    = members.filter(m => m.globalId).length;
    const withoutGlobal = members.filter(m => !m.globalId).length;
    console.log(`[runBatchAction] 🚀 ${members?.length} members (dedupe+clean)`);
    console.log(`[runBatchAction] globalId: ${withGlobal} có, ${withoutGlobal} không có`);
    console.log(`[runBatchAction] Hành động: addFriend=${doAddFriend}, sendMsg=${doSendMessage}, sendImg=${doSendImage}`);
    console.log(`[runBatchAction] Sample:`, members?.slice(0, 3).map(m => `${m.name}(uid:${m.userId} gid:${m.globalId})`));

    if (!members?.length) {
      console.error("[runBatchAction] ❌ Không có members nào hợp lệ!");
      this.emit("batch:done", { totalMembers: 0, processed: 0 });
      return { success: false, error: "Không có members hợp lệ" };
    }

    if (!this._restoreDone && this._restorePromise) {
      console.log("[runBatchAction] ⏳ Đang chờ restore accounts...");
      await this._restorePromise;
      console.log(`[runBatchAction] ✅ Restore xong, accounts: ${this.accounts.size}`);
    }

    if (this.accounts.size === 0) {
      console.error("[runBatchAction] ❌ Không có tài khoản nào!");
      this.emit("batch:done", { totalMembers: 0, processed: 0 });
      return { success: false, error: "Không có tài khoản nào khả dụng" };
    }

    this._batchRunning = true;
    this._batchAbort   = false;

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

          const accountId = accountIds[accIdx % accountIds.length];
          const acc       = this.accounts.get(accountId);
          const accName   = acc?.info?.name || accountId;
          accIdx++;

          // ✅ FIX: try/catch từng member riêng — lỗi 1 người KHÔNG dừng cả batch
          try {
            const effectiveId = member.globalId || member.userId;
            const idType      = member.globalId ? "globalId" : "userId(fallback)";
            console.log(`[runBatchAction] 🔄 (${processed + 1}/${members.length}) ${member.name} [${idType}: ${effectiveId}] via ${accName}`);

            const actionPromises = [];
            if (doAddFriend)
              actionPromises.push(this.addFriend(accountId, member, member.name, friendMsg));
            if (doSendMessage)
              actionPromises.push(this.sendMessage(accountId, member, member.name, messageText));
            if (doSendImage && imageSources.length)
              actionPromises.push(this.sendImages(accountId, member, member.name, imageSources));

            const results = await Promise.allSettled(actionPromises);

            const actionResults = results.map((r) => {
              if (r.status === "fulfilled") return r.value;
              return { success: false, action: "unknown", message: r.reason?.message || "Lỗi không xác định" };
            });

            const anySuccess    = actionResults.some(r => r.success);
            const allSuccess    = actionResults.every(r => r.success);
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
              globalId:    effectiveId,
              memberName:  member.name,
              memberPhone: member.phone || "",
              groupLink:   member.groupLink || "",
              status:      overallStatus,
              actions:     actionResults,
              summary:     summaryParts.join(" | "),
              timestamp:   new Date().toISOString(),
            });

            processed++;
            console.log(`[runBatchAction] ✅ ${processed}/${members.length} - ${member.name} | ${summaryParts.join(" | ")}`);

          } catch (memberErr) {
            // ✅ FIX: Lỗi 1 member → log + emit error → tiếp tục, KHÔNG dừng toàn bộ batch
            console.error(`[runBatchAction] ❌ Lỗi member ${member.name}:`, memberErr.message);
            processed++;
            try {
              this.emit("action:result", {
                accountId,
                accountName: accName,
                userId:      member.userId,
                globalId:    member.globalId || member.userId,
                memberName:  member.name,
                memberPhone: member.phone || "",
                groupLink:   member.groupLink || "",
                status:      "error",
                actions:     [],
                summary:     `❌ Lỗi xử lý: ${memberErr.message}`,
                timestamp:   new Date().toISOString(),
              });
            } catch (_) {}
          }

          // ✅ FIX: Delay nằm ngoài try member — ABORTED thì break, lỗi khác bỏ qua
          const isLastOverall = (loop === maxLoops - 1) && (processed >= members.length);
          if (!isLastOverall && !this._batchAbort) {
            try {
              await randomDelay();
            } catch (delayErr) {
              if (delayErr.message === "ABORTED") {
                console.log("[runBatchAction] ⏹ Dừng trong delay.");
              } else {
                console.warn("[runBatchAction] ⚠️ Delay lỗi (bỏ qua):", delayErr.message);
              }
              break;
            }
          }
        } // end for members

        if (loop < maxLoops - 1 && !this._batchAbort) {
          console.log(`[runBatchAction] 💤 Nghỉ ${interval2Loop} phút...`);
          try {
            await abortableDelay(interval2Loop * 60 * 1000);
          } catch (_) {
            console.log("[runBatchAction] ⏹ Dừng trong interval.");
            break;
          }
        }
      } // end for loop
    } catch (err) {
      console.error("[runBatchAction] ❌ Lỗi ngoài vòng lặp:", err.message);
    } finally {
      this._batchRunning  = false;
      this._batchAbort    = false;
      this._batchStopping = false;
    }

    this.emit("batch:done", { totalMembers: members.length * maxLoops, processed });
    console.log(`[runBatchAction] 🏁 Xong! Đã xử lý ${processed}/${members.length * maxLoops}`);
    return { success: true };
  }
}