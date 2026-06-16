import { Zalo } from "zca-js";
import { v4 as uuidv4 } from "uuid";
import sharp from "sharp";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { ThreadType } from "zca-js";
import { saveChatMessage } from "./ChatMemoryStore.js";
// Thêm vào đầu file, sau các import khác
import { adminDb } from "../firebaseAdmin.js";
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir   = path.resolve(__dirname, "../../");

const ACCOUNTS_FILE = path.resolve(__dirname, "../../accounts_saved.json");

function imageSourceToAttachment(src, meta = {}, size = 0, index = 0) {
  const value = String(src?.value || "");
  const previewUrl = src?.previewUrl || (src?.type === "url" ? value : `/uploads/${path.basename(value)}`);

  return {
    type: "image",
    url: previewUrl,
    previewUrl,
    name: src?.originalName || path.basename(value) || `image_${index + 1}.jpg`,
    width: meta.width || 800,
    height: meta.height || 800,
    size,
    index: index + 1,
  };
}

function getRecipientKeys(member = {}) {
  return [
    member.globalId,
    member.userId,
    member.uid,
    member.phone,
  ]
    .map((value) => String(value || "").trim())
    .filter(Boolean);
}

function dedupeRecipients(members = []) {
  const seen = new Set();

  return members.filter((member) => {
    const keys = getRecipientKeys(member);
    if (!keys.length || keys.some((key) => seen.has(key))) return false;
    keys.forEach((key) => seen.add(key));
    return true;
  });
}

function normalizeAvatar(av = "") {
  if (!av) return "";
  return String(av).startsWith("//") ? `https:${av}` : String(av);
}

function parseGender(gender) {
  if (gender === 0 || gender === "0") return "Nam";
  if (gender === 1 || gender === "1") return "Nu";
  if (gender === 2 || gender === "2") return "Nu";
  return "";
}

function parseDob(sdob, dob) {
  if (sdob && typeof sdob === "string" && sdob.trim()) return sdob.trim();
  if (dob && Number(dob) > 0) {
    const value = Number(dob);
    const d = new Date(value < 1e12 ? value * 1000 : value);
    return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
  }
  return "";
}

function normalizeGroupMemberId(value) {
  if (value && typeof value === "object") {
    value = value.id || value.userId || value.uid || value.memberId || value.globalId || "";
  }
  return String(value || "").split(/[_:]/)[0].trim();
}

function toList(value) {
  if (!value) return [];
  if (Array.isArray(value)) return value;
  if (typeof value === "object") return Object.entries(value).map(([key, item]) => {
    if (item && typeof item === "object") return { id: key, ...item };
    return key;
  });
  return [value];
}

function collectGroupMemberIds(group = {}) {
  const ids = [];
  [
    group.memberIds,
    group.memVerList,
    group.currentMems,
    group.members,
  ].forEach((source) => {
    toList(source).forEach((item) => {
      const id = normalizeGroupMemberId(item);
      if (id) ids.push(id);
    });
  });
  return [...new Set(ids)];
}

function getGroupJoinLink(group = {}) {
  return normalizeGroupLinkCandidate(
    group.linkJoin ||
    group.groupLink ||
    group.link ||
    group.joinLink ||
    group.url ||
    ""
  );
}

function getProfileMap(result = {}) {
  return result?.profiles || result?.data?.profiles || result?.changed_profiles || result?.data?.changed_profiles || {};
}

function getProfileByMemberId(profiles = {}, memberId = "") {
  const id = String(memberId || "");
  return profiles[id] || profiles[`${id}_0`] || profiles[id.split("_")[0]] || null;
}

function isZaloGroupLink(value = "") {
  return /^(https?:\/\/)?zalo\.me\/g\//i.test(String(value).trim());
}

function normalizeGroupLinkInput(value = "") {
  const s = String(value || "").trim();
  if (!s) return "";
  if (s.startsWith("https://zalo.me/g/")) return s;
  if (s.startsWith("http://zalo.me/g/")) return s.replace("http://", "https://");
  if (s.startsWith("zalo.me/g/")) return `https://${s}`;
  return "";
}

function normalizeGroupLinkCandidate(value = "") {
  const s = String(value || "").trim();
  if (!s) return "";
  const full = normalizeGroupLinkInput(s);
  if (full) return full;
  if (/^[A-Za-z0-9_-]+$/.test(s)) return `https://zalo.me/g/${s}`;
  return "";
}

function getGroupLinkCode(value = "") {
  const link = normalizeGroupLinkCandidate(value);
  return link ? link.split("/").filter(Boolean).pop() : "";
}

function getExpectedGroupMemberCount(group = {}) {
  return Number(
    group.totalMember ||
    group.totalMem ||
    group.memberCount ||
    group.memberIds?.length ||
    group.memVerList?.length ||
    0
  );
}

function isPartialLinkMemberResult(result = {}, expectedFallback = 0) {
  const members = result.members || [];
  const expected = Number(result.totalMember || expectedFallback || 0);
  return expected > 0 && members.length < expected;
}

function formatGroupMember(rawMember, idx, creatorId = "", adminIds = new Set()) {
  const memberId = normalizeGroupMemberId(
    rawMember?.id ||
    rawMember?.userId ||
    rawMember?.uid ||
    rawMember?.memberId ||
    rawMember?.globalId ||
    rawMember
  );

  if (!memberId) return null;

  let role = "Thành viên";
  if (memberId === String(creatorId || "")) role = "Trưởng nhóm";
  else if (adminIds.has(memberId) || adminIds.has(`${memberId}_0`)) role = "Phó nhóm";

  const m = rawMember && typeof rawMember === "object" ? rawMember : {};

  return {
    stt: idx + 1,
    userId: memberId,
    globalId: String(m.globalId || m.uid || m.id || m.userId || memberId),
    name: m.dName || m.displayName || m.zaloName || m.username || memberId,
    gender: parseGender(m.gender),
    dob: parseDob(m.sdob, m.dob),
    phone: m.phoneNumber || m.phone || "",
    role,
    avatar: normalizeAvatar(m.avatar || m.avt || m.fullAvt),
    status: "",
    selected: false,
  };
}

function parseMessageContent(content) {
  if (typeof content !== "string") return content || {};
  const trimmed = content.trim();
  if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) return {};
  try {
    return JSON.parse(trimmed);
  } catch {
    return {};
  }
}

function getPeerThreadId(event = {}, raw = {}) {
  if (event.threadId) return String(event.threadId);
  const type = event.type === ThreadType.Group || event.type === "group" ? "group" : "user";

  if (type === "group") {
    return String(raw.grid || raw.idTo || raw.toId || "");
  }

  const isSelf = !!event.isSelf || raw.uidFrom === "0";
  if (isSelf) return String(raw.idTo || raw.toId || raw.userId || raw.globalId || "");
  return String(raw.uidFrom || raw.senderId || raw.userId || raw.globalId || "");
}

async function enrichStickerAttachment(api, raw = {}) {
  const content = parseMessageContent(raw.content || raw.data?.content);
  const stickerId = content.id || content.stickerId || content.sticker_id;
  const hasStickerUrl = content.stickerUrl || content.stickerWebpUrl || content.stickerSpriteUrl;

  if (!stickerId || hasStickerUrl || typeof api?.getStickersDetail !== "function") return raw;

  try {
    const details = await api.getStickersDetail(Number(stickerId));
    const sticker = Array.isArray(details) ? details[0] : details;
    if (!sticker) return raw;

    return {
      ...raw,
      attachments: [
        ...(Array.isArray(raw.attachments) ? raw.attachments : []),
        {
          type: "sticker",
          url: sticker.stickerWebpUrl || sticker.stickerUrl || sticker.stickerSpriteUrl || "",
          previewUrl: sticker.stickerUrl || sticker.stickerWebpUrl || "",
          name: sticker.text || "Sticker",
          stickerId: sticker.id || stickerId,
        },
      ],
    };
  } catch (err) {
    console.warn("[sticker-detail] Cannot load sticker detail:", err.message);
    return raw;
  }
}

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
    this._chatListeners = new Map();
this.io = io;
this.accounts = new Map();

// Quản lý nhiều batch song song.
// Mỗi batch có batchId riêng, abort riêng.
this._batches = new Map();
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

stopBatch(batchId) {
  if (!batchId) {
    return { success: false, error: "Thiếu batchId." };
  }

  const batch = this._batches.get(batchId);

  if (!batch) {
    return { success: false, error: "Không tìm thấy batch đang chạy." };
  }

  batch.abort = true;

  console.log(`[stopBatch] ⏹ Đã yêu cầu dừng batch=${batchId}`);
  return { success: true, batchId };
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
            return { width: meta.width || 800, height: meta.height || 800, size: data.length };
          } catch (err) {
            console.error("[imageMetadataGetter] Error:", err.message);
            const stat = await fs.promises.stat(filePath);
            return { width: 800, height: 800, totalSize: stat.size, fileName: path.basename(filePath) };
          }
        },
      });

      const api = await zalo.login({ cookie: parsedCookie, imei: imei || uuidv4(), userAgent: ua });

      const profile = await api.fetchAccountInfo();
      const info = {
        id:     profile?.profile?.userId      || accountId,
        name:   profile?.profile?.displayName || "Unknown",
        phone:  profile?.profile?.phoneNumber || "",
        avatar: profile?.profile?.avatar      || "",
        status: "Live",
      };

      this.accounts.set(accountId, { api, info, status: "Live", cookie, imei, userAgent });
      this._attachChatListener(accountId, api);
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
_attachChatListener(accountId, api) {
  if (!api?.listener || this._chatListeners.has(accountId)) return;

  const onMessage = async (event) => {
    try {
      const raw = await enrichStickerAttachment(api, event?.data || event);
      const threadId = getPeerThreadId(event, raw);

      const saved = saveChatMessage(accountId, {
        ...raw,
        threadId,
        type: event?.type,
        isSelf: event?.isSelf,
      });

      if (!saved) return;

      this.io.emit("chat:message", {
        accountId,
        threadId,
        type: saved.type,
        message: saved,
      });

      this.io.emit("conversation:update", {
        accountId,
        threadId,
        type: saved.type,
        message: saved,
      });
    } catch (err) {
      console.error(`[chat-listener:${accountId}] message error:`, err.message);
    }
  };

  const onUndo = (data) => {
    this.io.emit("chat:undo", { accountId, data });
  };

  const onReaction = (data) => {
    this.io.emit("chat:reaction", { accountId, data });
  };

  api.listener.on("message", onMessage);
  api.listener.on("undo", onUndo);
  api.listener.on("reaction", onReaction);

  try {
    api.listener.start();
    console.log(`[chat-listener] started for ${accountId}`);
  } catch (err) {
    console.error(`[chat-listener] start failed for ${accountId}:`, err.message);
  }

  this._chatListeners.set(accountId, {
    stop: () => {
      api.listener.off?.("message", onMessage);
      api.listener.off?.("undo", onUndo);
      api.listener.off?.("reaction", onReaction);
      api.listener.stop?.();
    },
  });
}
removeAccount(accountId) {
  const listener = this._chatListeners.get(accountId);
  listener?.stop?.();
  this._chatListeners.delete(accountId);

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

  async normalizeChatPayload(api, raw = {}) {
    return enrichStickerAttachment(api, raw);
  }

  async _enrichGroupMembers(api, members) {
    for (let i = 0; i < members.length; i += 50) {
      const chunk = members.slice(i, i + 50);
      const ids = chunk.map((m) => m.userId).filter(Boolean);
      if (!ids.length) continue;

      try {
        const resInfo = typeof api.getGroupMembersInfo === "function"
          ? await api.getGroupMembersInfo(ids)
          : null;
        const profiles = getProfileMap(resInfo);
        chunk.forEach((m) => {
          const info = getProfileByMemberId(profiles, m.userId);
          if (!info) return;
          m.globalId = String(info.globalId || info.uid || info.id || m.globalId || m.userId);
          m.name = info.displayName || info.zaloName || info.username || m.name || m.userId;
          m.avatar = normalizeAvatar(info.avatar || info.avt) || m.avatar;
          m.phone = info.phoneNumber || info.phone || m.phone || "";
          m.gender = parseGender(info.gender) || m.gender;
          m.dob = parseDob(info.sdob, info.dob) || m.dob;
        });
      } catch (err) {
        console.warn("[getGroupMembers] getGroupMembersInfo loi:", err.message);
      }

      try {
        const resInfo = await api.getUserInfo(ids);
        const profiles = getProfileMap(resInfo);
        chunk.forEach((m) => {
          const info = getProfileByMemberId(profiles, m.userId);
          if (!info) return;
          m.globalId = String(info.globalId || info.uid || info.id || m.globalId || m.userId);
          m.name = info.displayName || info.zaloName || info.username || m.name || m.userId;
          m.avatar = normalizeAvatar(info.avatar || info.avt) || m.avatar;
          m.phone = info.phoneNumber || info.phone || m.phone || "";
          m.gender = parseGender(info.gender) || m.gender;
          m.dob = parseDob(info.sdob, info.dob) || m.dob;
        });
      } catch (err) {
        console.warn("[getGroupMembers] getUserInfo loi:", err.message);
      }
    }

    return members;
  }

  async _findJoinedGroupIdByLink(api, groupLink) {
    const linkCode = getGroupLinkCode(groupLink);
    if (!linkCode) return "";

    const matchesLink = (candidate) => {
      const candidateCode = getGroupLinkCode(candidate);
      return candidateCode && candidateCode === linkCode;
    };

    try {
      let raw = null;
      if (typeof api.getAllGroups === "function") raw = await api.getAllGroups();
      else if (typeof api.getGroupList === "function") raw = await api.getGroupList();

      const directGroups = raw?.data || raw?.groups || raw?.list || (Array.isArray(raw) ? raw : []);
      const gridVerMap = raw?.gridVerMap || raw?.data?.gridVerMap || {};

      if (Array.isArray(directGroups)) {
        for (const group of directGroups) {
          if (!matchesLink(getGroupJoinLink(group))) continue;
          return String(group.groupId || group.grid || group.id || group.threadId || "");
        }
      }

      const directIds = Array.isArray(directGroups)
        ? directGroups.map((group) => String(group.groupId || group.grid || group.id || group.threadId || ""))
        : [];
      const groupIds = [...new Set([...Object.keys(gridVerMap), ...directIds].filter(Boolean))];

      for (let i = 0; i < groupIds.length; i += 50) {
        const ids = groupIds.slice(i, i + 50);
        const infoResult = await api.getGroupInfo(ids);
        const gridInfoMap = infoResult?.gridInfoMap || infoResult?.data?.gridInfoMap || {};

        for (const group of Object.values(gridInfoMap)) {
          if (!matchesLink(getGroupJoinLink(group))) continue;
          return String(group.groupId || group.grid || group.id || "");
        }
      }
    } catch (err) {
      console.warn("[getGroupMembers] tim groupId tu link nhom da tham gia loi:", err.message);
    }

    return "";
  }

  async _getGroupMembersFromLink(api, groupLink, source = "groupLinkInfo") {
    const link = normalizeGroupLinkCandidate(groupLink);
    if (!link) return null;

    const pages = [];
    let page = 1;
    let lastPage = null;
    let creatorId = "";
    let adminIds = new Set();
    const allMembers = [];

    while (page <= 100) {
      const pageData = await api.getGroupLinkInfo({ link, memberPage: page });
      lastPage = pageData;
      pages.push(pageData);

      if (page === 1) {
        creatorId = String(pageData?.creatorId || "");
        adminIds = new Set((pageData?.adminIds || []).map((id) => normalizeGroupMemberId(id)));
      }

      const pageMembers = toList(pageData?.currentMems);
      pageMembers.forEach((member) => allMembers.push(member));

      const totalMember = Number(pageData?.totalMember || lastPage?.totalMember || 0);
      const hasMore = String(pageData?.hasMoreMember || "") === "1";
      if (!hasMore && (!totalMember || allMembers.length >= totalMember)) break;
      if (!pageMembers.length && page > 1) break;
      page += 1;
    }

    const seen = new Set();
    const formatted = allMembers
      .map((member) => {
        const formattedMember = formatGroupMember(member, seen.size, creatorId, adminIds);
        if (!formattedMember || seen.has(formattedMember.userId)) return null;
        seen.add(formattedMember.userId);
        formattedMember.stt = seen.size;
        return formattedMember;
      })
      .filter(Boolean);

    await this._enrichGroupMembers(api, formatted);

    return {
      success: true,
      members: formatted,
      groupLink: link,
      groupId: lastPage?.groupId || "",
      total: formatted.length,
      totalMember: Number(lastPage?.totalMember || formatted.length),
      pages: pages.length,
      source,
    };
  }

  async getGroupMembers(accountId, groupTarget) {
    const api = this.getApi(accountId);
    if (!api) return { success: false, error: "Vui Lòng Đăng Nhập Lại" };
    try {
      const target = typeof groupTarget === "object" && groupTarget !== null
        ? groupTarget
        : { groupLink: groupTarget };

      const rawGroupLink = target.groupLink || target.link || "";
      const rawGroupId = target.groupId || target.id || "";
      const groupLink = isZaloGroupLink(rawGroupLink) ? normalizeGroupLinkInput(rawGroupLink) : "";
      const groupId = String(rawGroupId || (!groupLink ? rawGroupLink : "")).trim();

      if (groupId) {
        let res = await api.getGroupInfo([groupId]);
        let group =
          res?.gridInfoMap?.[groupId] ||
          res?.data?.gridInfoMap?.[groupId] ||
          res?.[groupId] ||
          null;

        if (!group && typeof api.getGroupInfo2 === "function") {
          res = await api.getGroupInfo2(groupId);
          group = res?.data || res?.groupInfo || res;
        }

        if (!group) {
          return {
            success: false,
            error: "Khong tim thay nhom. Hay chon dung nick dang nam trong nhom nay.",
          };
        }

        const expectedMemberCount = getExpectedGroupMemberCount(group);

        let joinedGroupLink = getGroupJoinLink(group);
        if (!joinedGroupLink && typeof api.getGroupLinkDetail === "function") {
          try {
            const linkDetail = await api.getGroupLinkDetail(groupId);
            joinedGroupLink = normalizeGroupLinkCandidate(linkDetail?.link);
          } catch (err) {
            console.warn("[getGroupMembers] getGroupLinkDetail loi:", err.message);
          }
        }

        if (joinedGroupLink) {
          try {
            const linkedResult = await this._getGroupMembersFromLink(api, joinedGroupLink, "joinedGroupLinkInfo");
            if (linkedResult?.success && linkedResult.members?.length) {
              const linkedExpected = Number(linkedResult.totalMember || expectedMemberCount || 0);
              if (!isPartialLinkMemberResult(linkedResult, expectedMemberCount)) {
                return {
                  ...linkedResult,
                  groupId: linkedResult.groupId || groupId,
                  groupName: group.name || "",
                };
              }
              console.warn(
                `[getGroupMembers] link-info chi tra ${linkedResult.members.length}/${linkedExpected}, fallback sang getGroupInfo memVerList`
              );
            }
          } catch (err) {
            console.warn("[getGroupMembers] quet member bang link nhom da tham gia loi:", err.message);
          }
        }

        const creatorId = String(group.creatorId || "");
        const adminIds = new Set((group.adminIds || []).map((id) => normalizeGroupMemberId(id)));
        const currentMems = toList(group.currentMems);
        const currentMemMap = new Map(
          currentMems
            .map((m) => [normalizeGroupMemberId(m.id || m.userId || m.uid), m])
            .filter(([id]) => id)
        );

        const memberIds = collectGroupMemberIds(group);

        const formatted = memberIds.map((memberId, idx) => {
          const current = currentMemMap.get(memberId) || {};
          let role = "Thành viên";
          if (memberId === creatorId) role = "Trưởng nhóm";
          else if (adminIds.has(memberId)) role = "Phó nhóm";

          return {
            stt: idx + 1,
            userId: memberId,
            globalId: String(current.globalId || current.uid || current.id || memberId),
            name: current.dName || current.displayName || current.zaloName || memberId,
            gender: parseGender(current.gender),
            dob: parseDob(current.sdob, current.dob),
            phone: current.phoneNumber || current.phone || "",
            role,
            avatar: normalizeAvatar(current.avatar),
            status: "",
            selected: false,
          };
        });

        for (let i = 0; i < formatted.length; i += 50) {
          const chunk = formatted.slice(i, i + 50);
          const ids = chunk.map((m) => m.userId);

          try {
            const resInfo = typeof api.getGroupMembersInfo === "function"
              ? await api.getGroupMembersInfo(ids)
              : null;
            const profiles = getProfileMap(resInfo);
            chunk.forEach((m) => {
              const info = getProfileByMemberId(profiles, m.userId);
              if (!info) return;
              m.globalId = String(info.globalId || info.id || m.globalId || m.userId);
              m.name = info.displayName || info.zaloName || m.name || m.userId;
              m.avatar = normalizeAvatar(info.avatar) || m.avatar;
            });
          } catch (err) {
            console.warn("[getGroupMembers] getGroupMembersInfo loi:", err.message);
          }

          try {
            const resInfo = await api.getUserInfo(ids);
            const profiles = getProfileMap(resInfo);
            chunk.forEach((m) => {
              const info = getProfileByMemberId(profiles, m.userId);
              if (!info) return;
              m.globalId = String(info.globalId || info.uid || info.id || m.globalId || m.userId);
              m.name = info.displayName || info.zaloName || info.username || m.name || m.userId;
              m.avatar = normalizeAvatar(info.avatar) || m.avatar;
              m.phone = info.phoneNumber || m.phone || "";
              m.gender = parseGender(info.gender) || m.gender;
              m.dob = parseDob(info.sdob, info.dob) || m.dob;
            });
          } catch (err) {
            console.warn("[getGroupMembers] getUserInfo loi:", err.message);
          }
        }

        return {
          success: true,
          members: formatted,
          groupId,
          groupLink: joinedGroupLink || getGroupJoinLink(group) || groupLink || "",
          total: formatted.length,
          source: joinedGroupLink ? "groupInfoFallbackAfterLink" : "groupInfoFallback",
        };
      }

      if (!groupLink) {
        return { success: false, error: "Thieu link nhom hoac ID nhom." };
      }

      const linkedResult = await this._getGroupMembersFromLink(api, groupLink, "groupLinkInfo");
      if (linkedResult?.success && isPartialLinkMemberResult(linkedResult)) {
        console.warn(
          `[getGroupMembers] link-info chi tra ${linkedResult.members.length}/${linkedResult.totalMember}, tim groupId de fallback getGroupInfo memVerList`
        );

        const fallbackGroupId = linkedResult.groupId || await this._findJoinedGroupIdByLink(api, groupLink);
        if (fallbackGroupId) {
          return this.getGroupMembers(accountId, { groupId: fallbackGroupId, groupLink });
        }

        return {
          success: false,
          error: `Link-info chi tra preview ${linkedResult.members.length}/${linkedResult.totalMember}. Hay chon dung nick da tham gia nhom nay de fallback memVerList.`,
          groupLink,
          total: 0,
          totalMember: linkedResult.totalMember,
          source: "groupLinkInfoPreviewRejected",
        };
      }
      if (linkedResult) return linkedResult;
      return { success: false, error: "Khong quet duoc thanh vien tu link/nhom nay." };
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

 async sendMessage(accountId, userId, memberName, messageText, member = {}) {
  const api = this.getApi(accountId);
  if (!api) return { success: false, action: "sendMessage", error: "Account not found" };

  const acc = this.accounts.get(accountId);
  const accName = acc?.info?.name || accountId;

  const finalText = (messageText || "Xin chào {name}!").replace(/\{name\}/g, memberName);

  try {
    console.log(`[sendMessage] 📤 uid=${userId} text="${finalText}"`);

    const result = await api.sendMessage({ msg: finalText }, userId, ThreadType.User);

    const saved = saveChatMessage(accountId, {
      msgId: result?.message?.msgId || result?.msgId,
      threadId: userId,
      userId: member.userId || userId,
      globalId: member.globalId || userId,
      type: ThreadType.User,
      content: finalText,
      senderId: accountId,
      senderName: accName,
      isMe: true,
      timestamp: Date.now(),
      receiverName: memberName,
      memberName,
    });

    this.emit("chat:message", {
      accountId,
      threadId: userId,
      message: {
        ...saved,
        receiverName: memberName,
        memberName,
      },
    });

    this.emit("conversation:update", {
      accountId,
      threadId: userId,
      type: "user",
      message: saved,
    });

    return {
      success: true,
      action: "sendMessage",
      message: "Nhắn tin thành công",
      content: finalText,
      threadId: userId,
      chatMessage: saved,
      sentMessages: saved ? [saved] : [],
    };
  } catch (err) {
    console.error(`[sendMessage] ❌ uid=${userId} error:`, err.message);
    return {
      success: false,
      action: "sendMessage",
      message: this._friendlyError("sendMessage", err.message),
      rawError: err.message,
    };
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

async sendChatImages({
  accountId,
  threadId,
  type = "user",
  peerName = "",
  messageText = "",
  imageSources = [],
  userId = "",
  globalId = "",
}) {
  const api = this.getApi(accountId);
  if (!api) {
    return { success: false, action: "sendImage", error: "Account not found" };
  }

  if (!threadId || !imageSources.length) {
    return { success: false, action: "sendImage", error: "Thiếu hội thoại hoặc ảnh." };
  }

  const acc = this.accounts.get(accountId);
  const accName = acc?.info?.name || accountId;
  const threadType = type === "group" ? ThreadType.Group : ThreadType.User;
  const attachments = [];
  const localAttachments = [];

  for (let i = 0; i < imageSources.length; i++) {
    const src = imageSources[i];
    let buffer;

    if (src.type === "url") {
      const res = await fetch(src.value);
      buffer = Buffer.from(await res.arrayBuffer());
    } else {
      const filePath = path.resolve(rootDir, src.value);
      if (!fs.existsSync(filePath)) {
        return { success: false, action: "sendImage", error: `File không tồn tại: ${filePath}` };
      }
      buffer = await fs.promises.readFile(filePath);
    }

    const sharpImg = sharp(buffer);
    const meta = await sharpImg.metadata();
    const finalBuffer = meta.format === "jpeg" || meta.format === "jpg"
      ? buffer
      : await sharpImg.jpeg({ quality: 90 }).toBuffer();

    attachments.push({
      data: finalBuffer,
      filename: `chat_${Date.now()}_${i + 1}.jpg`,
      metadata: {
        totalSize: finalBuffer.length,
        width: meta.width || 800,
        height: meta.height || 800,
      },
    });

    localAttachments.push(imageSourceToAttachment(src, meta, finalBuffer.length, i));
  }

  const result = await api.sendMessage(
    { msg: messageText || "", attachments },
    threadId,
    threadType
  );

  const attachmentMsgIds = Array.isArray(result?.attachment)
    ? result.attachment.map((item) => item?.msgId).filter(Boolean)
    : [];

  const sentMessages = [];
  const textMsgId = result?.message?.msgId || result?.msgId || null;

  if (messageText || !localAttachments.length) {
    const saved = saveChatMessage(accountId, {
      msgId: textMsgId,
      threadId,
      userId: userId || threadId,
      globalId: globalId || userId || threadId,
      type,
      content: messageText || "",
      senderId: accountId,
      senderName: accName,
      receiverName: peerName,
      memberName: peerName,
      isMe: true,
      timestamp: Date.now(),
    });
    if (saved) sentMessages.push(saved);
  }

  localAttachments.forEach((attachment, index) => {
    const saved = saveChatMessage(accountId, {
      msgId: attachmentMsgIds[index] || `${Date.now()}_${index}`,
      threadId,
      userId: userId || threadId,
      globalId: globalId || userId || threadId,
      type,
      content: "",
      senderId: accountId,
      senderName: accName,
      receiverName: peerName,
      memberName: peerName,
      isMe: true,
      timestamp: Date.now() + index,
      attachments: [attachment],
    });
    if (saved) sentMessages.push(saved);
  });

  sentMessages.forEach((message) => {
    this.emit("chat:message", { accountId, threadId, type, message });
    this.emit("conversation:update", { accountId, threadId, type, message });
  });

  return { success: true, action: "sendImage", result, sentMessages };
}

async sendMessageWithImages(accountId, userId, memberName, messageText, imageSources = [], member = {}) {
  const finalText = (messageText || "").replace(/\{name\}/g, memberName);

  if (!imageSources.length) {
    return this.sendMessage(accountId, userId, memberName, finalText, member);
  }

  const result = await this.sendChatImages({
    accountId,
    threadId: userId,
    type: "user",
    peerName: memberName,
    messageText: finalText,
    imageSources,
    userId: member.userId || userId,
    globalId: member.globalId || userId,
  });

  if (!result.success) {
    return {
      success: false,
      action: "sendMessageImage",
      message: result.error || result.message || "Gui tin nhan kem anh that bai",
      rawError: result.error,
    };
  }

  return {
    success: true,
    action: "sendMessageImage",
    message: "Nhan tin kem anh thanh cong",
    content: finalText,
    result: result.result,
    sentMessages: result.sentMessages || [],
    chatMessage: result.sentMessages?.at(-1) || null,
  };
}

async sendImages(accountId, userId, memberName, imageSources = [], member = {}) {
  console.log(`[sendImages] 🚀 START accountId=${accountId} userId=${userId} sources=${JSON.stringify(imageSources)}`);
  
  const api = this.getApi(accountId);
  if (!api) {
    console.error(`[sendImages] ❌ Không có API`);
    return { success: false, action: "sendImage", error: "Vui Lòng Đăng Nhập Lại" };
  }
  if (!imageSources.length) {
    console.warn(`[sendImages] ⚠️ Không có ảnh`);
    return { success: true, action: "sendImage", skipped: true };
  }

  const delay = (ms) => new Promise(r => setTimeout(r, ms));
  let successCount = 0;
  const errors = [];
  const sentMessages = [];
  const acc = this.accounts.get(accountId);
  const accName = acc?.info?.name || accountId;

  for (let i = 0; i < imageSources.length; i++) {
    const src = imageSources[i];
    console.log(`[sendImages] 🔍 [${i+1}] src=`, JSON.stringify(src));

    try {
      // ── Đọc Buffer ──
      let buffer;
      if (src.type === "url") {
        console.log(`[sendImages] 🌐 Fetch URL: ${src.value}`);
        const res = await fetch(src.value);
        buffer = Buffer.from(await res.arrayBuffer());
      } else {
        const filePath = path.resolve(rootDir, src.value);
        console.log(`[sendImages] 📁 filePath=${filePath} exists=${fs.existsSync(filePath)}`);
        if (!fs.existsSync(filePath)) {
          errors.push({ index: i + 1, error: "File không tồn tại: " + filePath });
          continue;
        }
        buffer = await fs.promises.readFile(filePath);
        console.log(`[sendImages] 📦 buffer size=${buffer.length}`);
      }

      // ── Sharp metadata ──
      const sharpImg = sharp(buffer);
      const meta = await sharpImg.metadata();
      console.log(`[sendImages] 🖼️ meta: format=${meta.format} w=${meta.width} h=${meta.height}`);

      let finalBuffer;
      if (meta.format !== "jpeg" && meta.format !== "jpg") {
        finalBuffer = await sharpImg.jpeg({ quality: 90 }).toBuffer();
        console.log(`[sendImages] 🔄 Converted to JPEG size=${finalBuffer.length}`);
      } else {
        finalBuffer = buffer;
      }

      const attachmentSource = {
        data: finalBuffer,
        filename: `image_${Date.now()}.jpg`,
        metadata: {
          totalSize: finalBuffer.length,
          width: meta.width || 800,
          height: meta.height || 800,
        },
      };

      console.log(`[sendImages] 📤 Gọi sendMessage với attachment...`);
      const result = await api.sendMessage(
        { msg: "", attachments: [attachmentSource] },
        userId,
        ThreadType.User
      );
      console.log(`[sendImages] ✅ Result:`, JSON.stringify(result));
      successCount++;

      const attachment = imageSourceToAttachment(src, meta, finalBuffer.length, i);
      const saved = saveChatMessage(accountId, {
        msgId: result?.message?.msgId || result?.msgId || result?.data?.msgId,
        threadId: userId,
        userId: member.userId || userId,
        globalId: member.globalId || userId,
        type: ThreadType.User,
        content: "",
        senderId: accountId,
        senderName: accName,
        receiverName: memberName,
        memberName,
        isMe: true,
        timestamp: Date.now(),
        attachments: [attachment],
      });

      if (saved) {
        sentMessages.push(saved);

        this.emit("chat:message", {
          accountId,
          threadId: userId,
          type: "user",
          message: saved,
        });

        this.emit("conversation:update", {
          accountId,
          threadId: userId,
          type: "user",
          message: saved,
        });
      }

      if (i < imageSources.length - 1) await delay(1500);

    } catch (err) {
      console.error(`[sendImages] ❌ [${i+1}] CATCH:`, err.message);
      console.error(`[sendImages] ❌ Stack:`, err.stack);
      errors.push({ index: i + 1, error: err.message });
    }
  }

  const finalResult = {
    success: errors.length === 0,
    action: "sendImage",
    message: `Gửi ${successCount}/${imageSources.length} ảnh thành công`,
    sentMessages,
    images: sentMessages.flatMap((msg) => msg.attachments || []),
    ...(errors.length > 0 && { errors }),
  };
  console.log(`[sendImages] 🏁 DONE`, JSON.stringify(finalResult));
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
  batchId = `${Date.now()}_${Math.random().toString(36).slice(2)}`,
  uid = "",
  groupLink = "",
  accountIds,
  members,
  doAddFriend = false,
  doSendMessage = false,
  doSendImage = false,
  friendMsg,
  messageText,
  imageSources = [],
  delayMin = 3,
  delayMax = 8,
  interval2Loop = 5,
  maxLoops = 1,
}) {
  console.log(`[runBatchAction:${batchId}] 🚀 Nhận batch: ${members?.length || 0} members, ${accountIds?.length || 0} accounts`);

  if (this._batches.has(batchId)) {
    return {
      success: false,
      batchId,
      error: "Batch này đang chạy.",
    };
  }

  if (!members?.length) {
    this.emit("batch:done", { batchId, uid, groupLink, totalMembers: 0, processed: 0 });
    return { success: false, batchId, error: "Không có members" };
  }

  if (!accountIds?.length) {
    this.emit("batch:done", { batchId, uid, groupLink, totalMembers: 0, processed: 0 });
    return {
      success: false,
      batchId,
      authError: true,
      error: "Vui lòng đăng nhập lại hoặc chọn tài khoản gửi.",
    };
  }

  if (!this._restoreDone && this._restorePromise) {
    await this._restorePromise;
  }

  maxLoops = Math.max(1, Number(maxLoops) || 1);
  delayMin = Math.max(1, Number(delayMin) || 1);
  delayMax = Math.max(delayMin, Number(delayMax) || delayMin);
  interval2Loop = Math.max(1, Number(interval2Loop) || 1);

  const validAccountIds = accountIds.filter((id) => {
    const acc = this.accounts.get(id);
    return acc?.api && acc?.status === "Live";
  });

  if (!validAccountIds.length) {
    this.emit("batch:done", { batchId, uid, groupLink, totalMembers: 0, processed: 0 });
    return {
      success: false,
      batchId,
      authError: true,
      error: "Tất cả tài khoản đã hết phiên. Vui lòng đăng nhập lại.",
    };
  }

  this._batches.set(batchId, {
    abort: false,
    accountIds: validAccountIds,
    startedAt: Date.now(),
  });

  const uniqueMembers = dedupeRecipients(members);
  const skippedDuplicates = members.length - uniqueMembers.length;
  if (skippedDuplicates > 0) {
    console.log(`[runBatchAction:${batchId}] Skip ${skippedDuplicates} duplicate recipients`);
  }

  const totalMembers = uniqueMembers.length * maxLoops;
  const delay = (ms) => new Promise((r) => setTimeout(r, ms));

  const isAborted = () => this._batches.get(batchId)?.abort === true;

  const abortableDelay = async (ms) => {
    const step = 200;
    let elapsed = 0;

    while (elapsed < ms) {
      if (isAborted()) throw new Error("ABORTED");
      await delay(Math.min(step, ms - elapsed));
      elapsed += step;
    }
  };

  const randomDelay = async () => {
    const ms = (delayMin + Math.random() * (delayMax - delayMin)) * 1000;
    await abortableDelay(ms);
  };

  let accIdx = 0;
  let processed = 0;

  try {
    for (let loop = 0; loop < maxLoops; loop++) {
      if (isAborted()) break;

      for (const member of uniqueMembers) {
        if (isAborted()) break;

        const accountId = validAccountIds[accIdx % validAccountIds.length];
        const acc = this.accounts.get(accountId);
        const accName = acc?.info?.name || accountId;
        accIdx++;

        const actionPromises = [];

        if (doAddFriend) {
          actionPromises.push(this.addFriend(accountId, member.userId, member.name, friendMsg));
        }

        if (doSendMessage && doSendImage && imageSources.length) {
          actionPromises.push(this.sendMessageWithImages(accountId, member.userId, member.name, messageText, imageSources, member));
        } else if (doSendMessage) {
          actionPromises.push(this.sendMessage(accountId, member.userId, member.name, messageText, member));
        } else if (doSendImage && imageSources.length) {
          actionPromises.push(this.sendImages(accountId, member.userId, member.name, imageSources, member));
        }

        const results = await Promise.allSettled(actionPromises);

        const actionResults = results.map((r) => {
          if (r.status === "fulfilled") return r.value;
          return {
            success: false,
            action: "unknown",
            message: r.reason?.message || "Lỗi không xác định",
          };
        });

        const anySuccess = actionResults.some((r) => r.success);
        const allSuccess = actionResults.length > 0 && actionResults.every((r) => r.success);
        const overallStatus = allSuccess ? "success" : anySuccess ? "partial" : "error";

        const summaryParts = actionResults.map((r) => {
          const icon = r.success ? "✅" : "❌";
          const label = {
            addFriend: "Kết bạn",
            sendMessage: "Nhắn tin",
            sendImage: "Gửi ảnh",
          }[r.action] || r.action;

          return `${icon} ${label}: ${r.message || (r.success ? "Thành công" : "Thất bại")}`;
        });

        const sentMessages = actionResults.flatMap((r) => r.sentMessages || (r.chatMessage ? [r.chatMessage] : []));
        const lastSentMessage = sentMessages.at(-1) || null;

        this.emit("action:result", {
          batchId,
          uid,
          groupLink,
          accountId,
          accountName: accName,
          userId: member.userId,
          globalId: member.globalId || member.userId,
          memberName: member.name,
          memberPhone: member.phone || "",
          threadId: lastSentMessage?.threadId || member.userId,
          sentMessages,
          lastSentMessage,
          status: overallStatus,
          actions: actionResults,
          summary: summaryParts.join(" | "),
          timestamp: new Date().toISOString(),
        });

        processed++;

        const isLastOverall = loop === maxLoops - 1 && processed >= totalMembers;

        if (!isLastOverall && !isAborted()) {
          await randomDelay();
        }
      }

      if (loop < maxLoops - 1 && !isAborted()) {
        await abortableDelay(interval2Loop * 60 * 1000);
      }
    }
  } catch (err) {
    if (err.message !== "ABORTED") {
      console.error(`[runBatchAction:${batchId}] ❌ Lỗi:`, err.message);
    }
  } finally {
    this._batches.delete(batchId);
  }

  this.emit("batch:done", {
    batchId,
    uid,
    groupLink,
    totalMembers,
    processed,
  });

  return {
    success: true,
    batchId,
    totalMembers,
    processed,
  };
}
}
