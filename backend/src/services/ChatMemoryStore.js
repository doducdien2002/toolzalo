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

function resolveThreadId(accountId, raw = {}) {
  const type = normalizeType(raw.type);

  if (type === "group") {
    return String(raw.threadId || raw.grid || raw.idTo || raw.toId || "");
  }

  const rawUidFrom = String(raw.uidFrom ?? "");
  const isMe = !!raw.isSelf || !!raw.isMe || rawUidFrom === "0";
  const fromId = String(raw.uidFrom || raw.senderId || raw.fromUid || "");
  const toId = String(raw.idTo || raw.toId || raw.uidTo || "");
  const explicitThreadId = String(raw.threadId || "");

  if (explicitThreadId && explicitThreadId !== "0" && explicitThreadId !== String(accountId)) {
    return explicitThreadId;
  }

  if (isMe) {
    return String(raw.userId || raw.globalId || toId || explicitThreadId || "");
  }

  if (fromId && fromId !== "0" && fromId !== String(accountId)) {
    return fromId;
  }

  return String(raw.userId || raw.globalId || explicitThreadId || toId || fromId || "");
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
    msg.senderId,
  ]
    .map((value) => String(value || "").trim())
    .filter(Boolean);
}

function parseContent(content) {
  if (typeof content !== "string") return content || {};

  const trimmed = content.trim();
  if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) return content;

  try {
    return JSON.parse(trimmed);
  } catch {
    return content;
  }
}

function firstText(...values) {
  return values.find((value) => typeof value === "string" && value.trim()) || "";
}

function normalizeAttachment(item = {}) {
  if (!item || typeof item !== "object") return null;

  const type = item.type || item.fileType || "file";
  const url = firstText(item.url, item.normalUrl, item.rawUrl, item.oriUrl, item.href, item.fileUrl);
  const previewUrl = firstText(item.previewUrl, item.thumbUrl, item.previewThumb, item.thumb, item.thumbnail);
  const hdUrl = firstText(item.hdUrl, item.hd);

  if (!url && !previewUrl && !hdUrl) return null;

  return cleanObject({
    ...item,
    type,
    url,
    previewUrl,
    hdUrl,
    name: item.name || item.fileName || item.title || "",
  });
}

function dedupeAttachments(items) {
  const map = new Map();
  items
    .map(normalizeAttachment)
    .filter(Boolean)
    .forEach((item) => {
      const key = [item.type, item.url, item.previewUrl, item.hdUrl, item.name].join("|");
      if (!map.has(key)) map.set(key, item);
    });
  return [...map.values()];
}

function readTextContent(raw = {}) {
  const content = parseContent(raw.data?.content ?? raw.content ?? "");
  if (typeof content === "string") return content;

  return firstText(
    content?.msg,
    content?.title,
    content?.description,
    raw.msg,
    raw.message
  );
}

function extractAttachments(raw = {}) {
  const content = parseContent(raw.data?.content ?? raw.content ?? {});
  const contentObj = content && typeof content === "object" ? content : {};
  const msgType = String(raw.msgType || raw.data?.msgType || raw.type || "").toLowerCase();
  const attachments = Array.isArray(raw.attachments) ? raw.attachments : [];
  const extracted = [...attachments];

  const imageUrl = firstText(
    contentObj.normalUrl,
    contentObj.rawUrl,
    contentObj.oriUrl,
    contentObj.hdUrl,
    contentObj.photoUrl
  );
  const imagePreview = firstText(
    contentObj.thumbUrl,
    contentObj.previewThumb,
    contentObj.thumb,
    contentObj.thumbnail
  );
  if (imageUrl || imagePreview || msgType.includes("photo") || msgType.includes("image")) {
    extracted.push({
      type: "image",
      url: imageUrl || imagePreview,
      previewUrl: imagePreview,
      hdUrl: firstText(contentObj.hdUrl, imageUrl),
      width: contentObj.width,
      height: contentObj.height,
      name: contentObj.fileName || contentObj.title || "",
    });
  }

  const stickerUrl = firstText(contentObj.stickerWebpUrl, contentObj.stickerUrl, contentObj.stickerSpriteUrl);
  if (stickerUrl || msgType.includes("sticker") || contentObj.stickerId || contentObj.sticker_id) {
    extracted.push({
      type: "sticker",
      url: stickerUrl,
      previewUrl: firstText(contentObj.stickerUrl, stickerUrl),
      name: contentObj.text || contentObj.title || "Sticker",
      width: contentObj.width,
      height: contentObj.height,
    });
  }

  if (contentObj.fileUrl) {
    extracted.push({ type: "file", url: contentObj.fileUrl, name: contentObj.fileName || "" });
  }

  if (contentObj.href && !imageUrl && !imagePreview) {
    extracted.push({ type: "link", url: contentObj.href, name: contentObj.title || "" });
  }

  return dedupeAttachments(extracted);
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
  const threadId = resolveThreadId(accountId, raw);
  if (!accountId || !threadId) return null;

  const msg = {
    msgId: String(raw.msgId || raw.cliMsgId || raw.clientId || `${Date.now()}_${Math.random()}`),
    accountId,
    threadId,
    userId: String(raw.userId || raw.uidFrom || raw.threadId || threadId),
    globalId: String(raw.globalId || raw.uid || raw.threadId || threadId),
    type: normalizeType(raw.type),
    content: readTextContent(raw),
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
  const requestedThreadId = String(threadId || "");
  const exact = chatStore.get(chatKey(accountId, requestedThreadId)) || [];
  const merged = [...exact];
  const seen = new Set(exact.map((msg) => msg.msgId));
  const prefix = `${accountId}:`;

  for (const [key, messages] of chatStore.entries()) {
    if (!key.startsWith(prefix) || key === chatKey(accountId, requestedThreadId)) continue;

    messages.forEach((msg) => {
      if (seen.has(msg.msgId)) return;
      if (!getThreadAliases(msg).includes(requestedThreadId)) return;
      seen.add(msg.msgId);
      merged.push(msg);
    });
  }

  return merged
    .sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0))
    .slice(-Number(limit));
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
  const list = getChatMessages(accountId, threadId, 500);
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
