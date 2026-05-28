import { adminDb } from "../firebaseAdmin.js";

const chatStore = new Map();
const CONVERSATIONS_COLLECTION = "chatConversations";

function chatKey(accountId, threadId) {
  return `${accountId}:${threadId}`;
}

function safeDocId(...parts) {
  return parts
    .map((part) => String(part || "").trim().replace(/[^a-zA-Z0-9_-]/g, "_"))
    .filter(Boolean)
    .join("__");
}

function cleanObject(obj) {
  return Object.fromEntries(
    Object.entries(obj).filter(([, value]) => value !== undefined)
  );
}

function normalizeType(type) {
  return type === 1 || type === "group" ? "group" : "user";
}

function getPeerName(msg) {
  if (msg.isMe) return msg.receiverName || msg.memberName || msg.toName || msg.threadId;
  return msg.senderName || msg.receiverName || msg.memberName || msg.threadId;
}

function getThreadAliases(msg) {
  return [
    msg.threadId,
    msg.userId,
    msg.globalId,
    msg.uid,
  ]
    .map((value) => String(value || "").trim())
    .filter(Boolean);
}

function extractAttachments(raw = {}) {
  const content = raw.data?.content || raw.content || {};
  const attachments = Array.isArray(raw.attachments) ? raw.attachments : [];
  const extracted = [...attachments];

  if (content?.href) extracted.push({ type: "link", url: content.href });
  if (content?.thumb) extracted.push({ type: "image", url: content.thumb });
  if (content?.normalUrl) extracted.push({ type: "image", url: content.normalUrl, hdUrl: content.hdUrl || "" });
  if (content?.fileUrl) extracted.push({ type: "file", url: content.fileUrl, name: content.fileName || "" });

  return extracted.filter((item) => item && (item.url || item.previewUrl || item.hdUrl));
}

async function persistChatMessage(accountId, msg) {
  if (!adminDb) return;

  const conversationId = safeDocId(accountId, msg.type, msg.threadId);
  const messageId = safeDocId(msg.msgId || `${msg.timestamp}_${Math.random()}`);
  const conversationRef = adminDb.collection(CONVERSATIONS_COLLECTION).doc(conversationId);
  const messageRef = conversationRef.collection("messages").doc(messageId);
  const peerName = getPeerName(msg);

  await conversationRef.set(cleanObject({
    conversationId,
    accountId,
    threadId: msg.threadId,
    type: msg.type,
    name: peerName,
    peerName,
    aliases: getThreadAliases(msg),
    lastMessage: msg,
    updatedAt: msg.timestamp || Date.now(),
  }), { merge: true });

  await messageRef.set(cleanObject({
    ...msg,
    savedAt: Date.now(),
  }), { merge: true });
}

export function saveChatMessage(accountId, raw = {}) {
  const threadId = String(raw.threadId || raw.toId || raw.grid || raw.uidFrom || "");
  if (!accountId || !threadId) return null;

  const msg = {
    msgId: String(raw.msgId || raw.cliMsgId || raw.clientId || `${Date.now()}_${Math.random()}`),
    accountId,
    threadId,
    userId: String(raw.userId || raw.threadId || threadId),
    globalId: String(raw.globalId || raw.threadId || threadId),
    type: normalizeType(raw.type),
    content:
      typeof raw.data?.content === "string"
        ? raw.data.content
        : typeof raw.content === "string"
          ? raw.content
          : raw.data?.content?.title || raw.data?.content?.msg || raw.msg || raw.message || "",
    senderId: String(raw.uidFrom || raw.senderId || ""),
    senderName: raw.dName || raw.senderName || raw.displayName || "",
    receiverName: raw.receiverName || raw.memberName || raw.toName || "",
    memberName: raw.memberName || raw.receiverName || "",
    isMe: !!raw.isSelf || !!raw.isMe,
    timestamp: Number(raw.ts || raw.timestamp || Date.now()),
    attachments: extractAttachments(raw),
    isRecalled: raw.status === "recall" || raw.isRecall || false,
  };

  const key = chatKey(accountId, threadId);
  const list = chatStore.get(key) || [];

  if (list.some((m) => m.msgId && m.msgId === msg.msgId)) {
    return msg;
  }

  chatStore.set(key, [...list, msg].slice(-500));
  persistChatMessage(accountId, msg).catch((err) => {
    console.error("[ChatMemoryStore] Firestore save failed:", err.message);
  });

  return msg;
}

export function getChatMessages(accountId, threadId, limit = 100) {
  const list = chatStore.get(chatKey(accountId, threadId)) || [];
  return list.slice(-Number(limit));
}

export async function getChatMessagesFromFirestore(accountId, threadId, limit = 100) {
  if (!adminDb) return [];

  let docs = await adminDb
    .collection(CONVERSATIONS_COLLECTION)
    .where("accountId", "==", accountId)
    .where("threadId", "==", String(threadId))
    .limit(1)
    .get();

  if (docs.empty) {
    docs = await adminDb
      .collection(CONVERSATIONS_COLLECTION)
      .where("accountId", "==", accountId)
      .where("aliases", "array-contains", String(threadId))
      .limit(1)
      .get();
  }

  if (docs.empty) return [];

  const snap = await docs.docs[0].ref
    .collection("messages")
    .orderBy("timestamp", "desc")
    .limit(Number(limit))
    .get();

  const messages = snap.docs.map((doc) => doc.data()).reverse();
  if (messages.length) {
    chatStore.set(chatKey(accountId, threadId), messages.slice(-500));
  }

  return messages;
}

export function getLastChatMessage(accountId, threadId) {
  const list = chatStore.get(chatKey(accountId, threadId)) || [];
  return list.at(-1) || null;
}

export async function getStoredConversations(accountId, type = "user", limit = 100) {
  const fromMemory = [];
  const prefix = `${accountId}:`;

  for (const [key, messages] of chatStore.entries()) {
    if (!key.startsWith(prefix) || !messages.length) continue;

    const lastMessage = messages.at(-1);
    if (!lastMessage || lastMessage.type !== type) continue;

    fromMemory.push({
      threadId: lastMessage.threadId,
      type: lastMessage.type,
      name: getPeerName(lastMessage),
      avatar: "",
      ownerAccountId: accountId,
      ownerName: "",
      unreadCount: 0,
      lastMessage,
    });
  }

  if (!adminDb) return fromMemory.slice(0, Number(limit));

  const snap = await adminDb
    .collection(CONVERSATIONS_COLLECTION)
    .where("accountId", "==", accountId)
    .limit(Math.max(Number(limit) * 3, Number(limit)))
    .get();

  const fromFirestore = snap.docs.map((doc) => {
    const data = doc.data();
    return {
      threadId: String(data.threadId || ""),
      type: data.type || type,
      name: data.name || data.peerName || String(data.threadId || ""),
      avatar: data.avatar || "",
      ownerAccountId: accountId,
      ownerName: data.ownerName || "",
      unreadCount: data.unreadCount || 0,
      lastMessage: data.lastMessage || null,
    };
  })
    .filter((conv) => conv.threadId && conv.type === type)
    .sort((a, b) => (b.lastMessage?.timestamp || 0) - (a.lastMessage?.timestamp || 0));

  return [...fromFirestore, ...fromMemory].slice(0, Number(limit));
}

export function clearChatMessages(accountId, threadId) {
  chatStore.delete(chatKey(accountId, threadId));
}
