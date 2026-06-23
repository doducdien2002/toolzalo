// useStore.js
import { create } from "zustand";
import axios from "axios";
import { io } from "socket.io-client";
import {
  collection, getDocs, doc,
  setDoc, deleteDoc, getDoc,
  onSnapshot,
} from "firebase/firestore";
import { db } from "../firebase";
import { API_URL, BACKEND_URL } from "../config/backend";
import { getAuthHeaders } from "../utils/authHeaders";

const API         = API_URL;
const socket      = io(BACKEND_URL);
const INTERACTION_CACHE_KEY = "interactionConversations:v1";
axios.defaults.withCredentials = true;

setInterval(() => {
  if (socket.connected) socket.emit("ping");
}, 20000);

const AUTH_KEYWORDS = [
  "session", "expired", "unauthorized", "cookie",
  "login", "token", "authenticate", "forbidden", "401", "403",
  "invalid", "hết hạn", "đăng nhập",
];

const ACTION_LABEL = {
  addFriend:   "➕ Kết bạn",
  sendMessage: "💬 Nhắn tin",
  sendImage:   "📩 Gửi ảnh",
};

// ── Helper: groupLink → Firestore-safe key ──────────────────────────────────
function groupLinkToKey(link) {
  return (link || "unknown").replace(/https?:\/\//g, "").replace(/[^a-zA-Z0-9]/g, "_");
}

function isZaloGroupLink(value = "") {
  return /^(https?:\/\/)?zalo\.me\/g\//i.test(String(value).trim());
}

function isLikelyZaloGroupInviteCode(value = "") {
  const s = String(value || "").trim();
  if (!s || s.includes("/") || s.includes(".")) return false;
  if (/^g\d+$/i.test(s)) return false;
  return /^[A-Za-z0-9_-]{6,32}$/.test(s) && /[A-Za-z]/.test(s);
}

function normalizeZaloGroupLink(value = "") {
  const s = String(value || "").trim();
  if (!s) return "";
  if (s.startsWith("https://zalo.me/g/")) return s;
  if (s.startsWith("http://zalo.me/g/")) return s.replace("http://", "https://");
  if (/^zalo\.me\/g\//i.test(s)) return `https://${s}`;
  if (isLikelyZaloGroupInviteCode(s)) return `https://zalo.me/g/${s}`;
  return "";
}

function toUserKey(userId) {
  return `u_${String(userId)}`;
}
function fromUserKey(key) {
  return key.startsWith("u_") ? key.slice(2) : String(key);
}

function getSentIdsFromSnapshotData(data = {}) {
  const ids = new Set();

  Object.entries(data.users || {}).forEach(([key, detail]) => {
    const userId = String(detail?.userId || "").trim();
    if (userId) ids.add(userId);
    else ids.add(fromUserKey(key));
  });

  if (!ids.size) {
    (data.userIds || []).forEach((id) => {
      const s = String(id).trim();
      if (s) ids.add(s.startsWith("z_") ? s.slice(2) : s);
    });
  }

  return ids;
}

function safeFirestoreId(...parts) {
  return parts
    .map((part) => String(part || "").trim().replace(/[^a-zA-Z0-9_-]/g, "_"))
    .filter(Boolean)
    .join("__");
}

function getMsgAttachments(msg = {}) {
  return Array.isArray(msg.attachments) ? msg.attachments.filter(Boolean) : [];
}

function isRealInteractionMessage(msg) {
  return !!msg && (!!msg.content || getMsgAttachments(msg).length > 0);
}

function messageFingerprint(msg = {}) {
  const attachments = getMsgAttachments(msg)
    .map((att) => att.url || att.previewUrl || att.hdUrl || att.name || "")
    .filter(Boolean)
    .sort()
    .join("|");
  const timeBucket = Math.floor(Number(msg.timestamp || 0) / 10000);
  return [
    msg.accountId || "",
    msg.threadId || "",
    msg.type || "user",
    String(msg.content || "").trim(),
    attachments,
    timeBucket,
  ].join("::");
}

function uniqueMessages(messages = []) {
  const map = new Map();
  messages.filter(isRealInteractionMessage).forEach((msg) => {
    const key = messageFingerprint(msg) || String(msg.msgId || `${msg.threadId || ""}_${msg.timestamp || ""}_${msg.content || ""}`);
    if (!map.has(key)) map.set(key, msg);
  });
  return [...map.values()].sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
}

function buildInteractionLastMessage(messages = [], fallback = null) {
  const sentMessages = uniqueMessages(messages);
  if (!sentMessages.length) return isRealInteractionMessage(fallback) ? fallback : null;

  const latest = sentMessages.at(-1);
  const textMessage = [...sentMessages].reverse().find((msg) => msg.content);
  const attachmentMap = new Map();

  sentMessages.forEach((msg) => {
    getMsgAttachments(msg).forEach((att, idx) => {
      const key = att.url || att.previewUrl || att.hdUrl || `${msg.msgId || "att"}_${idx}`;
      if (!attachmentMap.has(key)) attachmentMap.set(key, att);
    });
  });

  return {
    ...latest,
    content: textMessage?.content || latest.content || "",
    attachments: [...attachmentMap.values()],
    timestamp: Math.max(...sentMessages.map((msg) => Number(msg.timestamp || 0)).filter(Boolean)),
    isMe: latest.isMe ?? true,
  };
}

function normalizeInteractionDetail(detail = {}) {
  const sentMessages = uniqueMessages([
    ...(Array.isArray(detail.sentMessages) ? detail.sentMessages : []),
    ...(detail.lastSentMessage ? [detail.lastSentMessage] : []),
  ]);
  const lastMessage = buildInteractionLastMessage(sentMessages, detail.lastSentMessage);
  if (!lastMessage) return null;

  const threadId = String(lastMessage.threadId || detail.threadId || detail.userId || detail.globalId || "");
  const accountId = String(detail.accountId || lastMessage.accountId || "");
  if (!accountId || !threadId) return null;

  return {
    id: safeFirestoreId(accountId, threadId),
    accountId,
    accountName: detail.accountName || "",
    threadId,
    type: "user",
    name: detail.memberName || lastMessage.receiverName || lastMessage.memberName || detail.name || threadId,
    memberName: detail.memberName || lastMessage.receiverName || lastMessage.memberName || "",
    phone: detail.phone || "",
    userId: String(detail.userId || lastMessage.userId || threadId),
    globalId: String(detail.globalId || lastMessage.globalId || detail.userId || threadId),
    avatar: detail.avatar || "",
    lastMessage,
    sentMessages,
    source: "group-interaction",
    updatedAt: lastMessage.timestamp || detail.timestamp || Date.now(),
  };
}

function mergeInteractionChats(chats = []) {
  const map = new Map();
  chats.filter((chat) => chat?.accountId && chat?.threadId && chat?.lastMessage).forEach((chat) => {
    const key = `${chat.accountId}_${chat.threadId}`;
    const old = map.get(key);
    const oldMessages = Array.isArray(old?.sentMessages) ? old.sentMessages : [];
    const nextMessages = uniqueMessages([
      ...oldMessages,
      ...(Array.isArray(chat.sentMessages) ? chat.sentMessages : []),
      chat.lastMessage,
    ]).slice(-200);
    const lastMessage = buildInteractionLastMessage(nextMessages, chat.lastMessage);

    map.set(key, {
      ...old,
      ...chat,
      sentMessages: nextMessages,
      lastMessage,
      updatedAt: lastMessage?.timestamp || chat.updatedAt || Date.now(),
    });
  });

  return [...map.values()].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}

function loadInteractionCache() {
  try {
    const raw = localStorage.getItem(INTERACTION_CACHE_KEY);
    return raw ? mergeInteractionChats(JSON.parse(raw)) : [];
  } catch {
    return [];
  }
}

function saveInteractionCache(chats) {
  try {
    localStorage.setItem(INTERACTION_CACHE_KEY, JSON.stringify(mergeInteractionChats(chats).slice(0, 500)));
  } catch {}
}

async function saveInteractionConversation(uid, detail) {
  const chat = normalizeInteractionDetail(detail);
  if (!uid || !chat) return null;

  const ref = doc(db, "users", uid, "interactionConversations", chat.id);
  const snap = await getDoc(ref);
  const old = snap.exists() ? snap.data() : {};
  const mergedMessages = uniqueMessages([
    ...(Array.isArray(old.sentMessages) ? old.sentMessages : []),
    ...chat.sentMessages,
  ]).slice(-200);
  const lastMessage = buildInteractionLastMessage(mergedMessages, chat.lastMessage);

  const saved = {
    ...old,
    ...chat,
    sentMessages: mergedMessages,
    lastMessage,
    updatedAt: lastMessage?.timestamp || chat.updatedAt || Date.now(),
  };

  await setDoc(ref, saved, { merge: true });
  return saved;
}

// ── Load sentLog từ groupSentLog (CHUNG) ────────────────────────────────────
async function loadSentFromFirestore(groupLink) {
  if (!groupLink) return { ids: new Set(), phones: new Set(), details: {} };
  try {
    const key  = groupLinkToKey(groupLink);
    const ref  = doc(db, "groupSentLog", key);
    const snap = await getDoc(ref);

    if (snap.exists()) {
      const data = snap.data();

      const ids = getSentIdsFromSnapshotData(data);

      const phones = new Set((data.phones || []).map(String).filter(Boolean));

      const details = {};
      Object.entries(data.users || {}).forEach(([key, val]) => {
        const uid = fromUserKey(key);
        details[uid] = val;
      });

      return { ids, phones, details };
    }
  } catch (err) {
    console.error("[loadSentFromFirestore] lỗi:", err.message);
  }
  return { ids: new Set(), phones: new Set(), details: {} };
}

// ── Load sentLog cho nhiều links ────────────────────────────────────────────
async function loadSentForLinks(links) {
  if (!links?.length) return { ids: new Set(), phones: new Set(), details: {} };
  let mergedIds     = new Set();
  let mergedPhones  = new Set();
  let mergedDetails = {};
  for (const link of links) {
    const { ids, phones, details } = await loadSentFromFirestore(link);
    ids.forEach(id => mergedIds.add(String(id)));
    phones.forEach(p => mergedPhones.add(String(p)));
    mergedDetails = { ...mergedDetails, ...details };
  }
  return { ids: mergedIds, phones: mergedPhones, details: mergedDetails };
}

// ── Realtime onSnapshot ──────────────────────────────────────────────────────
let _sentUnsubscribers = [];
let _interactionUnsubscriber = null;

function subscribeGroupSentLog(links, onUpdate) {
  _sentUnsubscribers.forEach(unsub => unsub());
  _sentUnsubscribers = [];

  if (!links?.length) return;

  links.forEach(link => {
    const key = groupLinkToKey(link);
    const ref = doc(db, "groupSentLog", key);

    const unsub = onSnapshot(ref, (snap) => {
      if (!snap.exists()) return;
      const data = snap.data();

      const ids = getSentIdsFromSnapshotData(data);
      const phones = new Set(
        (data.phones || []).map(String).filter(Boolean)
      );
      const details = {};
      Object.entries(data.users || {}).forEach(([k, v]) => {
        details[fromUserKey(k)] = v;
      });

      console.log(`[onSnapshot] groupSentLog/${key} → ${ids.size} đã nhắn`);
      onUpdate({ ids, phones, details });
    }, (err) => {
      console.error("[onSnapshot] lỗi:", err.message);
    });

    _sentUnsubscribers.push(unsub);
  });
}

function subscribeInteractionChats(uid, onUpdate) {
  if (_interactionUnsubscriber) {
    _interactionUnsubscriber();
    _interactionUnsubscriber = null;
  }

  if (!uid) return;

  _interactionUnsubscriber = onSnapshot(
    collection(db, "users", uid, "interactionConversations"),
    (snap) => {
      const chats = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .filter((chat) => chat.accountId && chat.threadId && chat.lastMessage);
      onUpdate(mergeInteractionChats(chats));
    },
    (err) => {
      console.error("[interactionConversations:onSnapshot] lá»—i:", err.message);
    }
  );
}

// ── Ghi sentLog lên groupSentLog (CHUNG) ────────────────────────────────────
async function saveSentToFirestore(groupLink, globalId, userId, phone, detail, sentByUid) {
  if (!groupLink || !globalId) {
    console.warn("[saveSent] SKIP - thiếu groupLink hoặc globalId:", { groupLink, globalId });
    return;
  }
  try {
    const globalStr = String(globalId).trim();
    const userStr   = String(userId || globalId).trim();
    const key       = groupLinkToKey(groupLink);
    const ref       = doc(db, "groupSentLog", key);
    const snap      = await getDoc(ref);

    const existing     = snap.exists() ? snap.data() : { userIds: [], phones: [], users: {} };

    const existingIds = (existing.userIds || []).map(String);
    const idsToAdd    = [...new Set([
      ...existingIds,
      `z_${globalStr}`,
      ...(userStr !== globalStr ? [`z_${userStr}`] : []),
    ])];

    const phones = [...new Set([
      ...(existing.phones || []).map(String),
      String(phone || ""),
    ])].filter(Boolean);

    const existingUsers = existing.users || {};
    const migratedUsers = {};
    Object.entries(existingUsers).forEach(([k, v]) => {
      migratedUsers[toUserKey(fromUserKey(k))] = v;
    });

    const userDetail = {
      ...detail,
      userId:    userStr,
      globalId:  globalStr,
      threadId:  detail.threadId || userStr,
      phone:     phone || "",
      sentByUid: sentByUid || "unknown",
      sentAt:    new Date().toISOString(),
    };

    const users = {
      ...migratedUsers,
      [toUserKey(globalStr)]: userDetail,
      ...(userStr !== globalStr ? { [toUserKey(userStr)]: { ...userDetail, userId: userStr } } : {}),
    };

    await setDoc(ref, {
      userIds:   idsToAdd,
      phones,
      users,
      updatedAt: new Date().toISOString(),
    }, { merge: true });

    console.log(`[saveSent] ✅ groupSentLog/${key} globalId=${globalStr} userId=${userStr} phone=${phone}`);
  } catch (err) {
    console.error("[saveSentToFirestore] lỗi:", err.message);
  }
}

// ── Xử lý 1 event action:result ─────────────────────────────────────────────
function handleActionResult(result, store) {
  const { accountName, status, actions = [], memberPhone } = result;

  const userId   = String(result.userId || "");
  const globalId = String(result.globalId || result.userId || "");

  if (!userId || userId === "undefined") return;

  actions.forEach(a => {
    if (!a.success) {
      const msg = (a.message || "").toLowerCase();
      const isAuthError = AUTH_KEYWORDS.some(k => msg.includes(k));
      if (isAuthError) {
        store.addToast({
          type:     "error",
          message:  `🔑 Tài khoản "${accountName}" hết phiên — vui lòng đăng nhập lại!`,
          duration: 8000,
        });
      }
    }
  });

  const badges = actions.map(a => ({
    action:  a.action,
    label:   ACTION_LABEL[a.action] || a.action,
    success: a.success,
    message: a.message || (a.success ? "Thành công" : "Thất bại"),
    icon:    a.success ? "✓" : "✗",
  }));

  store.updateMemberStatus(userId, { status, badges, accountName });
  store.deselectMember(userId);
  store.incrementProcessed();

  const hasSuccess = actions.some(a => a.success);
  if (hasSuccess) {
    const successBadges = badges.filter(b => b.success);
    const persistedMessages = [
      ...(Array.isArray(result.sentMessages) ? result.sentMessages : []),
      ...actions.flatMap(a => Array.isArray(a.sentMessages) ? a.sentMessages : (a.chatMessage ? [a.chatMessage] : [])),
    ].filter(Boolean);
    const hasPersistedText = persistedMessages.some((msg) => String(msg.content || "").trim());
    const hasPersistedImage = persistedMessages.some((msg) => getMsgAttachments(msg).some((att) => att.type === "image"));
    const sentMessages = [
      ...persistedMessages,
      ...actions.flatMap((a) => {
        if (!a.success) return [];
        if (a.action === "sendMessage" && a.content && !hasPersistedText) {
          return [{
            msgId: `interaction_text_${result.accountId}_${result.threadId || userId}_${result.timestamp || Date.now()}`,
            accountId: result.accountId || "",
            threadId: result.threadId || userId,
            userId,
            globalId,
            type: "user",
            content: a.content,
            senderId: result.accountId || "",
            senderName: accountName,
            receiverName: result.memberName || "",
            memberName: result.memberName || "",
            isMe: true,
            timestamp: result.timestamp ? new Date(result.timestamp).getTime() : Date.now(),
          }];
        }
        if (a.action === "sendImage" && Array.isArray(a.images) && a.images.length && !hasPersistedImage) {
          return [{
            msgId: `interaction_image_${result.accountId}_${result.threadId || userId}_${result.timestamp || Date.now()}`,
            accountId: result.accountId || "",
            threadId: result.threadId || userId,
            userId,
            globalId,
            type: "user",
            content: "",
            senderId: result.accountId || "",
            senderName: accountName,
            receiverName: result.memberName || "",
            memberName: result.memberName || "",
            isMe: true,
            timestamp: result.timestamp ? new Date(result.timestamp).getTime() : Date.now(),
            attachments: a.images,
          }];
        }
        return [];
      }),
    ].filter(Boolean);
    const lastSentMessage = result.lastSentMessage || sentMessages.at(-1) || null;
    const detail        = {
      badges: successBadges,
      accountId: result.accountId || "",
      accountName,
      memberName: result.memberName || "",
      phone: memberPhone || "",
      userId,
      globalId,
      threadId: result.threadId || lastSentMessage?.threadId || userId,
      sentMessages,
      lastSentMessage,
      timestamp: result.timestamp ? new Date(result.timestamp).getTime() : Date.now(),
    };

    const interactionChat = normalizeInteractionDetail(detail);
    if (interactionChat) {
      store.upsertInteractionChat(interactionChat);
      if (store._currentUid) {
        saveInteractionConversation(store._currentUid, detail)
          .then((saved) => { if (saved) store.upsertInteractionChat(saved); })
          .catch((err) => console.error("[saveInteractionConversation] lá»—i:", err.message));
      }
    }

    store.addSentUserIds([globalId]);
    if (globalId !== userId) store.addSentUserIds([userId]);
    if (memberPhone) store.addSentPhones([memberPhone]);

    store.setSentDetails(globalId, detail);
    if (globalId !== userId) store.setSentDetails(userId, detail);

    const link = store.groupLinks?.[0] || store.groupLink || "";
    if (link) {
      saveSentToFirestore(link, globalId, userId, memberPhone || "", detail, store._currentUid);
    } else {
      console.warn("[handleActionResult] ⚠️ Không có groupLink, bỏ qua saveSent!");
    }
  }
}

function isEventForCurrentUser(event, store) {
  const eventUid = String(event?.uid || event?.ownerUid || event?.sentByUid || "");
  const currentUid = String(store?._currentUid || "");
  return !eventUid || !currentUid || eventUid === currentUid;
}

function withCurrentLogOwner(log, state) {
  const ownerUid = String(log?.ownerUid || log?.uid || state?._currentUid || "");
  return {
    ...log,
    ownerUid,
    uid: log?.uid || ownerUid,
  };
}

// ── localStorage helpers ─────────────────────────────────────────────────────
function loadGroupLinks() {
  try {
    const saved = localStorage.getItem("groupLinks");
    if (!saved) return [];
    const parsed = JSON.parse(saved);
    return [...new Set(parsed.map(l => (l || "").trim()).filter(Boolean))];
  } catch {
    return [];
  }
}

function saveGroupLinks(links) {
  try {
    localStorage.setItem("groupLinks", JSON.stringify(links));
  } catch {}
}

// ── Members cache helpers ────────────────────────────────────────────────────
function saveMembersCache(members) {
  try {
    localStorage.setItem("cachedMembers", JSON.stringify(members));
  } catch (e) {
    console.warn("[saveMembersCache] Không thể lưu cache:", e.message);
  }
}

function loadMembersCache() {
  try {
    const saved = localStorage.getItem("cachedMembers");
    return saved ? JSON.parse(saved) : [];
  } catch {
    return [];
  }
}

function clearMembersCache() {
  try {
    localStorage.removeItem("cachedMembers");
  } catch {}
}

//─────────────────────────────────────────────────────────────────────────────

export const useStore = create((set, get) => {

  // ✅ FIX: dùng .off().on() để tránh listener bị đăng ký nhiều lần
  socket.off("account:added").on("account:added",   () => get().fetchAccounts());
  socket.off("account:removed").on("account:removed", () => get().fetchAccounts());

  socket.off("account:upgraded").on("account:upgraded", ({ accountId, info }) => {
    get().updateAccount(accountId, { ...info, status: "Live" });
  });

  socket.off("action:result").on("action:result", (result) => {
    const store = get();
    if (!isEventForCurrentUser(result, store)) return;

    if (result.actions && Array.isArray(result.actions)) {
      handleActionResult(result, store);
    } else if (result.userId) {
      handleActionResult({
        ...result,
        status:  result.status || (result.success ? "success" : "error"),
        actions: [{
          action:  result.action,
          success: result.success ?? result.status === "success",
          message: result.message,
        }],
      }, store);
    }
    store.addLog(result);
  });

  socket.off("scheduler:done").on("scheduler:done", (data) => {
    if (data.sentUserIds?.length) {
      set(s => ({
        sentUserIds: new Set([...s.sentUserIds, ...data.sentUserIds.map(String)]),
        sentVersion: s.sentVersion + 1,
      }));
    }
    get().addToast({
      type:    "success",
      message: `✅ Lịch "${data.name}" chạy xong: ${data.successCount || 0} thành công`,
      duration: 5000,
    });
  });

  socket.off("scheduler:error").on("scheduler:error", (data) => {
    get().addToast({
      type:    "error",
      message: `❌ Lịch "${data.name}" lỗi: ${data.error}`,
      duration: 6000,
    });
  });

  socket.off("batch:done").on("batch:done", ({ batchId, totalMembers, uid }) => {
    if (!isEventForCurrentUser({ uid }, get())) return;

    const currentBatchId = get()._currentBatchId;
    if (batchId && currentBatchId && batchId !== currentBatchId) return;

    const keepAlive = get()._keepAlive;
    if (keepAlive) { clearInterval(keepAlive); set({ _keepAlive: null }); }

    const processed = get()._processedCount;

    setTimeout(() => {
      set({
        running: false,
        _startingBatch: false,
        _currentBatchId: null,
        _processedCount: 0,
      });

      const isIncomplete = totalMembers > 0 && processed < totalMembers;

      get().addToast({
        type:    isIncomplete ? "warning" : "success",
        message: isIncomplete
          ? `⚠️ Chỉ xử lý được ${processed}/${totalMembers} thành viên — server có thể bị gián đoạn, hãy chạy lại!`
          : `✅ Hoàn thành! Đã xử lý ${processed} thành viên.`,
        duration: isIncomplete ? 8000 : 5000,
      });

      get().addLog({
        uid,
        action:    "system",
        status:    isIncomplete ? "partial" : "success",
        message:   isIncomplete
          ? `⚠️ Hoàn thành một phần: ${processed}/${totalMembers} thành viên.`
          : `✅ Hoàn thành! Đã xử lý ${processed} thành viên.`,
        timestamp: new Date().toISOString(),
      });
    }, 500);
  });

  const _initLinks   = loadGroupLinks();
  const _initMembers = loadMembersCache();
  const _initInteractionChats = loadInteractionCache();

  return {

    // ── Toast ────────────────────────────────────────────────────────────────
    toasts: [],

    addToast: ({ type = "info", message, duration = 4000 }) => {
      const now = Date.now();

      set((s) => {
        const duplicated = s.toasts.some(t =>
          t.type === type &&
          t.message === message &&
          now - (t.createdAt || 0) < 2500
        );

        if (duplicated) return s;

        return {
          toasts: [
            ...s.toasts,
            { id: `${now}_${Math.random()}`, type, message, duration, createdAt: now },
          ].slice(-5),
        };
      });
    },

    removeToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
    clearAllToasts: () => set({ toasts: [] }),

    // ── Sent tracking ────────────────────────────────────────────────────────
    sentUserIds: new Set(),
    sentPhones:  new Set(),
    sentDetails: {},
    sentVersion: 0,
    interactionChats: _initInteractionChats,
    interactionVersion: 0,

    addSentUserIds: (ids) => {
      set(s => ({
        sentUserIds: new Set([...s.sentUserIds, ...ids.map(String)]),
        sentVersion: s.sentVersion + 1,
      }));
    },

    addSentPhones: (phones) => {
      set(s => ({
        sentPhones: new Set([...s.sentPhones, ...phones.map(String).filter(Boolean)]),
        sentVersion: s.sentVersion + 1,
      }));
    },

    setSentDetails: (id, detail) => {
      set(s => ({
        sentDetails: { ...s.sentDetails, [String(id)]: detail },
      }));
    },

    upsertInteractionChat: (chat) => {
      if (!chat?.accountId || !chat?.threadId || !chat?.lastMessage) return;
      set((s) => {
        const interactionChats = mergeInteractionChats([...s.interactionChats, chat]);
        saveInteractionCache(interactionChats);

        return {
          interactionChats,
          interactionVersion: s.interactionVersion + 1,
        };
      });
    },

    fetchInteractionChats: async (uid) => {
      const resolvedUid = uid ?? get()._currentUid;
      if (!resolvedUid) return;
      try {
        const snap = await getDocs(collection(db, "users", resolvedUid, "interactionConversations"));
        const remoteChats = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .filter((chat) => chat.accountId && chat.threadId && chat.lastMessage);
        set((s) => ({
          interactionChats: (() => {
            const merged = mergeInteractionChats([...s.interactionChats, ...remoteChats]);
            saveInteractionCache(merged);
            return merged;
          })(),
          interactionVersion: s.interactionVersion + 1,
        }));
      } catch (err) {
        console.error("[fetchInteractionChats] lá»—i:", err.message);
      }
    },

    // ── Accounts ─────────────────────────────────────────────────────────────
    accounts:           [],
    selectedAccountIds: [],
    _currentUid:        null,
    _keepAlive:         null,
    _processedCount:    0,

    fetchAccounts: async (uid) => {
      const resolvedUid = uid ?? get()._currentUid;
      if (!resolvedUid) return;
      if (uid) set({ _currentUid: uid });
      try {
        const snap = await getDocs(
          collection(db, "users", resolvedUid, "accounts")
        );
      const accounts = snap.docs.map(d => ({ accountId: d.id, ...d.data() }));

const selectedAccountIds = get().selectedAccountIds;
const validIds = new Set(accounts.map((a) => a.accountId));
const nextSelected = selectedAccountIds.filter((id) => validIds.has(id));

if (!nextSelected.length && accounts.length === 1) {
  nextSelected.push(accounts[0].accountId);
}

set({ accounts, selectedAccountIds: nextSelected });
      } catch (err) {
        get().addToast({ type: "error", message: `❌ Lấy tài khoản thất bại: ${err.message}` });
      }
    },

    setCurrentUid: async (uid) => {
      if (!uid) return;

      if (get()._currentUid === uid) {
        get().fetchInteractionChats(uid);
        subscribeInteractionChats(uid, (remoteChats) => {
          set((s) => {
            const merged = mergeInteractionChats([...s.interactionChats, ...remoteChats]);
            saveInteractionCache(merged);
            return {
              interactionChats: merged,
              interactionVersion: s.interactionVersion + 1,
            };
          });
        });
        return;
      }

      set({ _currentUid: uid, logs: [] });
      get().fetchInteractionChats(uid);
      subscribeInteractionChats(uid, (remoteChats) => {
        set((s) => {
          const merged = mergeInteractionChats([...s.interactionChats, ...remoteChats]);
          saveInteractionCache(merged);
          return {
            interactionChats: merged,
            interactionVersion: s.interactionVersion + 1,
          };
        });
      });

      const savedLinks = loadGroupLinks();
      const linksToUse = savedLinks.length ? savedLinks : get().groupLinks;

      if (linksToUse?.length) {
        const { ids, phones, details } = await loadSentForLinks(linksToUse);
        if (ids.size > 0 || phones.size > 0) {
          set(s => ({
            sentUserIds: new Set([...s.sentUserIds, ...ids]),
            sentPhones:  new Set([...s.sentPhones,  ...phones]),
            sentDetails: { ...s.sentDetails, ...details },
            sentVersion: s.sentVersion + 1,
          }));
          console.log(`[setCurrentUid] ✅ Loaded ${ids.size} sent users, ${phones.size} phones từ groupSentLog`);
        }

        subscribeGroupSentLog(linksToUse, ({ ids, phones, details }) => {
          set(s => ({
            sentUserIds: new Set([...s.sentUserIds, ...ids]),
            sentPhones:  new Set([...s.sentPhones,  ...phones]),
            sentDetails: { ...s.sentDetails, ...details },
            sentVersion: s.sentVersion + 1,
          }));
        });
      }
    },

    addAccount: async (uid, payload) => {
      if (!uid) {
        get().addToast({ type: "error", message: "❌ Chưa đăng nhập!" });
        return { success: false };
      }
      try {
        const headers = await getAuthHeaders();
        const { data } = await axios.post(`${API}/accounts/add`, payload, { headers });
        if (!data.success) {
          get().addToast({ type: "error", message: `❌ ${data.error || "Thêm tài khoản thất bại"}` });
          return data;
        }
        const account = data.account ?? { accountId: data.accountId, ...(data.info || {}) };
        await setDoc(
          doc(db, "users", uid, "accounts", account.accountId),
          {
            name:   account.name   ?? "",
            phone:  account.phone  ?? "",
            avatar: account.avatar ?? "",
            status: account.status ?? "Live",
          }
        );
        await get().fetchAccounts(uid);
        get().addToast({ type: "success", message: "✅ Thêm tài khoản thành công!" });
        return data;
      } catch (err) {
        get().addToast({ type: "error", message: `❌ Lỗi kết nối: ${err.message}` });
        return { success: false, error: err.message };
      }
    },

    removeAccount: async (accountId) => {
      const uid = get()._currentUid;
      const selectedIds = get().selectedAccountIds || [];
      const ids = Array.isArray(accountId)
        ? accountId
        : (selectedIds.includes(accountId) ? selectedIds : [accountId]);
      const accountIds = [...new Set(ids.map(String).filter(Boolean))];

      if (!accountIds.length) return;

      try {
        const headers = await getAuthHeaders();
        await Promise.all(accountIds.map(async (id) => {
          try {
            await axios.delete(`${API}/accounts/${id}`, { headers });
          } catch (err) {
            if (err?.response?.status !== 404) throw err;
          }
        }));
        if (uid) {
          await Promise.all(accountIds.map((id) => deleteDoc(doc(db, "users", uid, "accounts", id))));
        }
        const removed = new Set(accountIds);
        set((s) => ({
          accounts:           s.accounts.filter(a => !removed.has(String(a.accountId))),
          selectedAccountIds: s.selectedAccountIds.filter(id => !removed.has(String(id))),
        }));
        get().addToast({
          type: "success",
          message: accountIds.length > 1
            ? `✅ Đã xóa ${accountIds.length} tài khoản`
            : "✅ Đã xóa tài khoản",
        });
      } catch (err) {
        get().addToast({ type: "error", message: `❌ Xóa tài khoản thất bại: ${err.message}` });
      }
    },

    updateAccount: (accountId, patch) => {
      set((s) => ({
        accounts: s.accounts.map(a =>
          a.accountId === accountId ? { ...a, ...patch } : a
        ),
      }));
      const uid = get()._currentUid;
      if (uid) {
        setDoc(
          doc(db, "users", uid, "accounts", accountId),
          patch,
          { merge: true }
        ).catch(console.error);
      }
    },

    setAccounts:           (accounts)           => set({ accounts }),
   setSelectedAccountIds: (selectedAccountIds) => {
  const ids = [...new Set((selectedAccountIds || []).map(String).filter(Boolean))];
  set({ selectedAccountIds: ids });
},

    toggleSelectAccount: (accountId) => {
      set((s) => ({
        selectedAccountIds: s.selectedAccountIds.includes(accountId)
          ? s.selectedAccountIds.filter(id => id !== accountId)
          : [...s.selectedAccountIds, accountId],
      }));
    },

    // ── Group links ──────────────────────────────────────────────────────────
    groupLink:  _initLinks[0] || "",
    groupLinks: _initLinks,

    setGroupLink: (v) => set({ groupLink: v }),

    setGroupLinks: (links) => {
      const deduped = [...new Set(links.map(l => (l || "").trim()).filter(Boolean))];
      saveGroupLinks(deduped);
      set({ groupLinks: deduped, groupLink: deduped[0] || "" });

      if (deduped.length) {
        loadSentForLinks(deduped).then(({ ids, phones, details }) => {
          if (ids.size > 0 || phones.size > 0) {
            set(s => ({
              sentUserIds: new Set([...s.sentUserIds, ...ids]),
              sentPhones:  new Set([...s.sentPhones,  ...phones]),
              sentDetails: { ...s.sentDetails, ...details },
              sentVersion: s.sentVersion + 1,
            }));
            console.log(`[setGroupLinks] ✅ Loaded ${ids.size} sent users, ${phones.size} phones từ groupSentLog`);
          }
        });
      }
    },

    // ── Members ──────────────────────────────────────────────────────────────
    members:         _initMembers,
    selectedMembers: [],
    loadingMembers:  false,

    fetchMembers: async (links) => {
      const { selectedAccountIds } = get();

      const allLinks = links && links.length > 0
        ? [...new Set(links.map(l => (l || "").trim()).filter(Boolean))]
        : [];

      if (!selectedAccountIds.length) {
        get().addToast({ type: "warning", message: "⚠️ Vui lòng chọn tài khoản trước!" });
        return;
      }
      if (!allLinks.length) {
        get().addToast({ type: "warning", message: "Vui long chon nhom da tham gia!" });
        return;
      }

      subscribeGroupSentLog([], () => {});

      set({
        loadingMembers:  true,
        selectedMembers: [],
        sentUserIds:     new Set(),
        sentPhones:      new Set(),
        sentDetails:     {},
        sentVersion:     0,
      });

      get().clearAllToasts();

      try {
        let allMembers  = [];
        const errors    = [];
        const successes = [];

        for (const link of allLinks) {
          try {
            const normalizedGroupLink = normalizeZaloGroupLink(link);
            const useLink = Boolean(normalizedGroupLink || isZaloGroupLink(link));
            const { data } = await axios.post(`${API}/groups/members`, {
              accountId: selectedAccountIds[0],
              ...(useLink ? { groupLink: normalizedGroupLink || link } : { groupId: link }),
            });
            if (data.success) {
              const membersWithSource = data.members.map(m => ({
                ...m,
                _groupLink: data.groupLink || (useLink ? (normalizedGroupLink || link) : ""),
                _groupId: data.groupId || (!useLink ? link : ""),
              }));
              allMembers = [...allMembers, ...membersWithSource];
              successes.push({ link, count: data.members.length });
            } else {
              errors.push(`${link.split("/").pop()}: ${data.error || "Quét thất bại"}`);
            }
          } catch (err) {
            errors.push(`${link.split("/").pop()}: ${err.message}`);
          }
        }

        if (errors.length) {
          get().addToast({
            type:    "error",
            message: `❌ ${errors.length} nhóm lỗi:\n${errors.slice(0, 3).join("\n")}${errors.length > 3 ? `\n...+${errors.length - 3} nữa` : ""}`,
            duration: 6000,
          });
        }

        if (!allMembers.length) {
          get().addToast({ type: "warning", message: "⚠️ Không quét được thành viên nào!" });
          set({ loadingMembers: false });
          return;
        }

        const deduped   = [...new Map(allMembers.map(m => [String(m.userId), m])).values()];
        const reindexed = deduped.map((m, i) => ({
          ...m,
          stt:      i + 1,
          userId:   String(m.userId).trim(),
          globalId: String(m.globalId || m.userId).trim(),
        }));

        const { ids: firestoreIds, phones: firestorePhones, details: firestoreDetails } = await loadSentForLinks(allLinks);
        saveMembersCache(reindexed);

        set(s => ({
          members:        reindexed,
          sentUserIds:    firestoreIds,
          sentPhones:     firestorePhones,
          sentDetails:    firestoreDetails,
          sentVersion:    s.sentVersion + 1,
          loadingMembers: false,
        }));

        subscribeGroupSentLog(allLinks, ({ ids, phones, details }) => {
          set(s => ({
            sentUserIds: new Set([...s.sentUserIds, ...ids]),
            sentPhones:  new Set([...s.sentPhones,  ...phones]),
            sentDetails: { ...s.sentDetails, ...details },
            sentVersion: s.sentVersion + 1,
          }));
        });

        get().addToast({
          type:    "success",
          message: allLinks.length > 1
            ? `✅ Tổng: ${reindexed.length} thành viên từ ${successes.length}/${allLinks.length} nhóm`
            : `✅ Quét xong: ${reindexed.length} thành viên`,
          duration: 4000,
        });

        const totalSent = firestoreIds.size;
        if (totalSent > 0) {
          get().addToast({
            type:    "info",
            message: `📬 ${totalSent} thành viên đã được nhắn tin trước đó`,
            duration: 4000,
          });
        }

      } catch (err) {
        get().addToast({ type: "error", message: `❌ Lỗi quét nhóm: ${err.message}` });
        set({ loadingMembers: false });
      }
    },

    clearMembersCache: () => {
      clearMembersCache();
      set({ members: [], selectedMembers: [] });
      get().addToast({ type: "info", message: "🗑 Đã xóa danh sách thành viên" });
    },

    toggleSelectMember: (userId) => {
      set((s) => ({
        selectedMembers: s.selectedMembers.includes(userId)
          ? s.selectedMembers.filter(id => id !== userId)
          : [...s.selectedMembers, userId],
      }));
    },

    deselectMember: (userId) => {
      set((s) => ({
        selectedMembers: s.selectedMembers.filter(id => id !== userId),
      }));
    },

    incrementProcessed: () => {
      set((s) => ({ _processedCount: s._processedCount + 1 }));
    },

    toggleSelectAllMembers: () => {
      const { members, selectedMembers } = get();
      const allIds = members.map(m => m.userId);
      set({
        selectedMembers: selectedMembers.length === allIds.length ? [] : allIds,
      });
    },

    selectMemberRange: (userIds) => {
      set((s) => ({
        selectedMembers: [...new Set([...s.selectedMembers, ...userIds])],
      }));
    },

    clearMemberRange: (userIds) => {
      set((s) => ({
        selectedMembers: s.selectedMembers.filter(id => !userIds.includes(id)),
      }));
    },

    updateMemberStatus: (userId, statusObj) => {
      const uid = String(userId);
      set((s) => ({
        members: s.members.map(m =>
          (m.userId === uid || m.globalId === uid)
            ? { ...m, statusObj }
            : m
        ),
      }));
    },

    // ── Batch config ─────────────────────────────────────────────────────────
    batchConfig: {
      doAddFriend:   true,
      doSendMessage: false,
      doSendImage:   false,
      skipLeaders:   true,
      friendMsg:     "Xin chào {name}, mình muốn kết bạn!",
      messageText:   "Xin chào {name}, mình muốn kết nối với bạn!",
      imageSources:  [],
      delayMin:      3,
      delayMax:      8,
      interval2Loop: 5,
      maxLoops:      1,
    },

    setBatchConfig: (patch) =>
      set((s) => ({ batchConfig: { ...s.batchConfig, ...patch } })),

    saveBatchConfig: async (uid, config) => {
      if (!uid) {
        get().addToast({ type: "error", message: "❌ Chưa đăng nhập!" });
        throw new Error("Chưa đăng nhập");
      }
      try {
        const { data } = await axios.post(`${API}/users/${uid}/batch-config`, config);
        if (!data.success) throw new Error(data.error || "Lưu thất bại");
        get().addToast({ type: "success", message: "✅ Đã lưu cấu hình!" });
      } catch (err) {
        get().addToast({ type: "error", message: `❌ Lưu cấu hình thất bại: ${err.message}` });
        throw err;
      }
    },

    loadBatchConfig: async (uid) => {
      if (!uid) return;
      try {
        const { data } = await axios.get(`${API}/users/${uid}/batch-config`);
        if (data.success && data.config) {
          set((s) => ({ batchConfig: { ...s.batchConfig, ...data.config } }));
        }
      } catch (err) {
        console.error("[loadBatchConfig] Lỗi:", err.message);
      }
    },

    // ── Run batch ────────────────────────────────────────────────────────────
    running: false,
    _startingBatch: false,
    _currentBatchId: null,

    runBatch: async () => {
      const {
        selectedAccountIds,
        members,
        selectedMembers,
        batchConfig,
        _currentUid,
        groupLinks,
        groupLink,
      } = get();

      if (get().running || get()._startingBatch) {
        get().addToast({ type: "warning", message: "⚠️ Batch đang chạy hoặc đang khởi động, vui lòng chờ." });
        return { success: false, error: "Batch đang chạy hoặc đang khởi động, vui lòng chờ." };
      }

      if (!selectedAccountIds.length) {
        get().addToast({ type: "warning", message: "⚠️ Vui lòng đăng nhập lại hoặc chọn tài khoản gửi." });
        return { success: false, authError: true, error: "Vui lòng đăng nhập lại hoặc chọn tài khoản gửi." };
      }

      if (!selectedMembers.length) {
        get().addToast({ type: "warning", message: "⚠️ Vui lòng chọn ít nhất một thành viên." });
        return { success: false, error: "Vui lòng chọn ít nhất một thành viên." };
      }

      if (!batchConfig.doAddFriend && !batchConfig.doSendMessage && !batchConfig.doSendImage) {
        get().addToast({ type: "warning", message: "⚠️ Vui lòng chọn ít nhất một hành động." });
        return { success: false, error: "Vui lòng chọn ít nhất một hành động." };
      }

      if (batchConfig.doSendImage && !batchConfig.imageSources?.length) {
        get().addToast({ type: "warning", message: "⚠️ Vui lòng upload ảnh trước khi gửi." });
        return { success: false, error: "Vui lòng upload ảnh trước khi gửi." };
      }

      let targets = members.filter((m) => selectedMembers.includes(m.userId));

      if (batchConfig.skipLeaders) {
        targets = targets.filter(
          (m) => m.role !== "Trưởng nhóm" && m.role !== "Phó nhóm"
        );
      }

      if (!targets.length) {
        get().addToast({ type: "warning", message: "⚠️ Không có thành viên nào để xử lý." });
        return { success: false, error: "Không có thành viên nào để xử lý." };
      }

      set({ _startingBatch: true });

      try {
        let serverReady = false;
        let healthData  = null;

        for (let i = 0; i < 40; i++) {
          try {
            const { data } = await axios.get(`${API}/health`, { timeout: 5000 });
            healthData = data;

            if (data.ready && data.accounts > 0) {
              serverReady = true;
              break;
            }
          } catch (err) {
            console.warn(`[runBatch] Poll ${i + 1}/40 lỗi:`, err.message);
          }

          await new Promise((r) => setTimeout(r, 2000));
        }

        if (!serverReady) {
          const error = healthData?.accounts === 0
            ? "Server chưa có tài khoản khả dụng. Vui lòng đăng nhập lại."
            : "Server chưa sẵn sàng sau 80s. Vui lòng kiểm tra lại tài khoản.";

          get().addToast({ type: "error", message: `❌ ${error}`, duration: 8000 });
          set({ running: false, _startingBatch: false, _currentBatchId: null });
          return { success: false, authError: true, error };
        }

        const primaryGroupLink = groupLinks[0] || groupLink || "";
        const delayMin         = Math.max(1, Number(batchConfig.delayMin) || 1);
        const delayMax         = Math.max(delayMin, Number(batchConfig.delayMax) || delayMin);
        const interval2Loop    = Math.max(1, Number(batchConfig.interval2Loop) || 1);
        const maxLoops         = Math.max(1, Number(batchConfig.maxLoops) || 1);

        const { data } = await axios.post(`${API}/messages/batch`, {
          accountIds: selectedAccountIds,
          members:    targets,
          uid:        _currentUid,
          groupLink:  primaryGroupLink,
          ...batchConfig,
          delayMin,
          delayMax,
          interval2Loop,
          maxLoops,
        });

        if (data?.success === false) {
          set({
            running: false, _startingBatch: false, _currentBatchId: null,
            _keepAlive: null, _processedCount: 0,
          });
          get().addToast({
            type:    data.authError ? "error" : "warning",
            message: `❌ ${data.error || "Không thể chạy batch."}`,
            duration: 8000,
          });
          get().addLog({
            action: "system", status: "error",
            message: data.error || "Không thể chạy batch.",
            timestamp: new Date().toISOString(),
          });
          return data;
        }

        const batchId = data?.batchId;
        if (!batchId) throw new Error("Server không trả batchId.");

        set({
          running: true, _startingBatch: false,
          _currentBatchId: batchId, _processedCount: 0,
        });

        get().addToast({
          type: "info",
          message: `Đã bắt đầu tương tác nhóm\n${targets.length} thành viên, ${selectedAccountIds.length} tài khoản gửi.`,
          duration: 6000,
        });

        const keepAlive = setInterval(async () => {
          if (!get().running || get()._currentBatchId !== batchId) {
            clearInterval(keepAlive);
            return;
          }
          try { await axios.get(`${API}/health`, { timeout: 5000 }); } catch (_) {}
        }, 25000);

        set({ _keepAlive: keepAlive });

        return data || { success: true };

      } catch (err) {
        const keepAlive = get()._keepAlive;
        if (keepAlive) clearInterval(keepAlive);

        const message = err?.response?.data?.error || err?.response?.data?.message || err.message || "Không thể chạy batch.";
        const authError = AUTH_KEYWORDS.some((k) => String(message).toLowerCase().includes(k));

        set({
          running: false, _startingBatch: false, _currentBatchId: null,
          _keepAlive: null, _processedCount: 0,
        });

        get().addToast({ type: "error", message: `❌ ${message}`, duration: 8000 });
        get().addLog({
          action: "system", status: "error",
          message: `Lỗi: ${message}`,
          timestamp: new Date().toISOString(),
        });

        return { success: false, authError, error: message };
      } finally {
        if (!get().running) {
          set({ _startingBatch: false });
        }
      }
    },

    stopBatch: async () => {
      const keepAlive = get()._keepAlive;
      const batchId   = get()._currentBatchId;

      try {
        if (batchId) {
          const { data } = await axios.post(`${API}/messages/batch/stop`, { batchId });
          if (!data?.success) {
            throw new Error(data?.error || "Backend không xác nhận dừng batch.");
          }

          get().addToast({ type: "warning", message: "🛑 Đã gửi yêu cầu dừng, đang chờ backend xác nhận..." });
          get().addLog({
            action: "system", status: "warning",
            message: "🛑 Người dùng yêu cầu dừng batch.",
            timestamp: new Date().toISOString(),
          });
          return;
        }
      } catch (err) {
        console.warn("[stopBatch] backend stop lỗi:", err.message);
        get().addToast({ type: "error", message: `❌ Không thể dừng backend: ${err.message}`, duration: 8000 });
        return;
      }

      if (keepAlive) clearInterval(keepAlive);

      set({
        running: false, _startingBatch: false, _currentBatchId: null,
        _keepAlive: null, _processedCount: 0,
      });

      get().addToast({ type: "warning", message: "🛑 Đã dừng tiến trình!" });
      get().addLog({
        action: "system", status: "error",
        message: "🛑 Người dùng đã dừng.",
        timestamp: new Date().toISOString(),
      });
    },

    // ── Socket emit helpers ──────────────────────────────────────────────────
    emitSendByPhone: (payload) => {
      const { _currentUid, groupLinks, groupLink } = get();
      socket.emit("msg:send-by-phone", { ...payload, uid: _currentUid, groupLink: groupLinks[0] || groupLink });
    },

    emitSendByFriends: (payload) => {
      const { _currentUid, groupLinks, groupLink } = get();
      socket.emit("msg:send-by-friends", { ...payload, uid: _currentUid, groupLink: groupLinks[0] || groupLink });
    },

    emitSendByGroup: (payload) => {
      const { _currentUid, groupLinks, groupLink } = get();
      socket.emit("msg:send-by-group", { ...payload, uid: _currentUid, groupLink: groupLinks[0] || groupLink });
    },

    emitInviteSend: (payload) => {
      const { _currentUid, groupLinks, groupLink } = get();
      socket.emit("invite:send", { ...payload, uid: _currentUid, groupLink: groupLinks[0] || groupLink });
    },

    emitAddStranger: (payload) => {
      const { _currentUid, groupLinks, groupLink } = get();
      socket.emit("invite:add-stranger", { ...payload, uid: _currentUid, groupLink: groupLinks[0] || groupLink });
    },

    // ── Logs ─────────────────────────────────────────────────────────────────
    logs: [],

    addLog: (log) =>
      set((s) => {
        const ownedLog = withCurrentLogOwner(log, s);
        return {
          logs: [ownedLog, ...s.logs.filter((item) => {
            if (!ownedLog.ownerUid || !item.ownerUid) return true;
            return item.ownerUid === ownedLog.ownerUid;
          })].slice(0, 500),
        };
      }),
  };
});
