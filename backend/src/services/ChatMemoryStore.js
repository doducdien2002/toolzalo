const chatStore = new Map();

function chatKey(accountId, threadId) {
  return `${accountId}:${threadId}`;
}

export function saveChatMessage(accountId, raw = {}) {
  const threadId = String(raw.threadId || raw.toId || raw.grid || raw.uidFrom || "");
  if (!accountId || !threadId) return null;

  const msg = {
    msgId: String(raw.msgId || raw.cliMsgId || raw.clientId || `${Date.now()}_${Math.random()}`),
    accountId,
    threadId,
    type: raw.type === 1 || raw.type === "group" ? "group" : "user",
    content:
      typeof raw.data?.content === "string"
        ? raw.data.content
        : typeof raw.content === "string"
          ? raw.content
          : raw.data?.content?.title || raw.data?.content?.msg || raw.msg || raw.message || "",
    senderId: String(raw.uidFrom || raw.senderId || ""),
    senderName: raw.dName || raw.senderName || raw.displayName || "",
    isMe: !!raw.isSelf || !!raw.isMe,
    timestamp: Number(raw.ts || raw.timestamp || Date.now()),
    attachments: raw.attachments || [],
    isRecalled: raw.status === "recall" || raw.isRecall || false,
  };

  const key = chatKey(accountId, threadId);
  const list = chatStore.get(key) || [];

  if (list.some((m) => m.msgId && m.msgId === msg.msgId)) {
    return msg;
  }

  chatStore.set(key, [...list, msg].slice(-500));
  return msg;
}

export function getChatMessages(accountId, threadId, limit = 100) {
  const list = chatStore.get(chatKey(accountId, threadId)) || [];
  return list.slice(-Number(limit));
}

export function getLastChatMessage(accountId, threadId) {
  const list = chatStore.get(chatKey(accountId, threadId)) || [];
  return list.at(-1) || null;
}

export function clearChatMessages(accountId, threadId) {
  chatStore.delete(chatKey(accountId, threadId));
}
