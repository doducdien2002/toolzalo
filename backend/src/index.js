import express from "express";
import { createServer } from "http";
import { Server } from "socket.io";
import cors from "cors";
import "express-async-errors";
import dotenv from "dotenv";
import fs from "fs";
import path from "path";
import {
  getChatMessages,
  getChatMessagesFromFirestore,
  getLastChatMessage,
  getStoredConversations,
  saveChatMessage,
} from "./services/ChatMemoryStore.js";
import { fileURLToPath } from "url";
import { ThreadType } from "zca-js";
import { accountRoutes } from "./routes/accountRoutes.js";
import { groupRoutes } from "./routes/groupRoutes.js";
import { messageRoutes } from "./routes/messageRoutes.js";
import { qrRoutes } from "./routes/qrRoutes.js";
import { schedulerRoutes } from "./routes/schedulerRoutes.js";
import { adminRoutes } from "./routes/adminRoutes.js";
import { zaloSearchRoutes } from "./routes/zaloSearchRoutes.js";
import { ZaloManager } from "./services/ZaloManager.js";
import { QrLoginService } from "./services/QrLoginService.js";
import { SchedulerService } from "./services/SchedulerService.js";
import healthRouter from "./routes/health.js";

dotenv.config();
process.env.TZ = "Asia/Ho_Chi_Minh";

const __dirname        = path.dirname(fileURLToPath(import.meta.url));
const USER_CONFIGS_DIR = path.resolve(__dirname, "../../user_configs");
if (!fs.existsSync(USER_CONFIGS_DIR)) fs.mkdirSync(USER_CONFIGS_DIR, { recursive: true });

const app        = express();
const httpServer = createServer(app);

const ALLOWED_ORIGINS = process.env.ALLOWED_ORIGINS
  ? process.env.ALLOWED_ORIGINS.split(",").map((o) => o.trim())
  : ["https://toolzalo.vercel.app", "http://localhost:5173"];

const io = new Server(httpServer, {
  cors: { origin: ALLOWED_ORIGINS, methods: ["GET", "POST"], credentials: true },
});
app.use(cors({ origin: ALLOWED_ORIGINS, credentials: true }));
app.use(express.json({ limit: "10mb" }));
app.use("/uploads", express.static("uploads"));

app.set("io", io);

const zaloManager      = new ZaloManager(io);
const qrLoginService   = new QrLoginService(io, zaloManager);
const schedulerService = new SchedulerService(io, zaloManager);

app.set("zaloManager",      zaloManager);
app.set("qrLoginService",   qrLoginService);
app.set("schedulerService", schedulerService);

app.get("/health", (req, res) => res.json({ status: "ok" }));
app.get("/api/health", (req, res) => {
  res.json({
    ok:       true,
    ready:    zaloManager._restoreDone,
    accounts: zaloManager.accounts.size,
  });
});
app.use("/api/accounts",  accountRoutes);
app.use("/api/groups",    groupRoutes);
app.use("/api/messages",  messageRoutes);
app.use("/api/qr",        qrRoutes);
app.use("/api/scheduler", schedulerRoutes);
app.use("/api/admin",     adminRoutes);
app.use("/api/zalo-search", zaloSearchRoutes);
app.use("/api", healthRouter);

app.post("/api/users/:uid/batch-config", (req, res) => {
  const { uid } = req.params;
  try {
    fs.writeFileSync(path.join(USER_CONFIGS_DIR, `${uid}.json`), JSON.stringify(req.body, null, 2), "utf-8");
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get("/api/users/:uid/batch-config", (req, res) => {
  const { uid } = req.params;
  try {
    const filePath = path.join(USER_CONFIGS_DIR, `${uid}.json`);
    if (!fs.existsSync(filePath)) return res.json({ success: true, config: null });
    res.json({ success: true, config: JSON.parse(fs.readFileSync(filePath, "utf-8")) });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

const conversationCache = new Map();

function conversationCacheKey(accountIds, type, limit) {
  return `${accountIds}|${type}|${limit}`;
}

function withStoredLastMessage(conversation) {
  const lastMessage = getLastChatMessage(conversation.ownerAccountId, conversation.threadId);
  return lastMessage ? { ...conversation, lastMessage } : conversation;
}

function hasUsefulConversationName(name, threadId) {
  return !!name && name !== threadId && name !== "Không tên";
}

function mergeConversations(conversations) {
  const map = new Map();

  for (const conversation of conversations) {
    const key = `${conversation.ownerAccountId}:${conversation.type}:${conversation.threadId}`;
    const existing = map.get(key);
    if (!existing) {
      map.set(key, conversation);
      continue;
    }

    const existingLast = existing.lastMessage;
    const nextLast = conversation.lastMessage;
    const lastMessage = (nextLast?.timestamp || 0) > (existingLast?.timestamp || 0)
      ? nextLast
      : existingLast;

    map.set(key, {
      ...existing,
      ...conversation,
      name: hasUsefulConversationName(existing.name, existing.threadId)
        ? existing.name
        : conversation.name,
      avatar: existing.avatar || conversation.avatar || "",
      ownerName: existing.ownerName || conversation.ownerName || "",
      unreadCount: Math.max(existing.unreadCount || 0, conversation.unreadCount || 0),
      lastMessage,
    });
  }

  return [...map.values()];
}

function mergeChatMessages(messages = []) {
  const map = new Map();

  for (const message of messages) {
    if (!message) continue;
    const key = String(
      message.msgId ||
      `${message.accountId || ""}:${message.threadId || ""}:${message.timestamp || ""}:${message.content || ""}`
    );
    if (!map.has(key)) map.set(key, message);
  }

  return [...map.values()].sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
}

app.get("/api/chat/conversations", async (req, res) => {
  try {
    const { accountIds = "", type = "user", limit = 50 } = req.query;
    const bypassCache = !!req.query._t || req.query.cache === "0";
    const cacheKey = conversationCacheKey(accountIds, type, limit);
    const cached = conversationCache.get(cacheKey);

    if (!bypassCache && cached && Date.now() - cached.createdAt < 60000) {
      const hydratedConversations = cached.conversations
        .map(withStoredLastMessage)
        .sort((a, b) => (b.lastMessage?.timestamp || 0) - (a.lastMessage?.timestamp || 0));

      return res.json({
        success: true,
        conversations: hydratedConversations,
        cached: true,
      });
    }

    const ids = String(accountIds).split(",").map(s => s.trim()).filter(Boolean);
    const conversations = [];

    for (const accId of ids) {
      const api = zaloManager.getApi(accId);
      const accInfo = zaloManager.getAccounts().find(a => a.accountId === accId);
      const accName = accInfo?.name || accId;

      if (!api) {
        const storedConversations = await getStoredConversations(accId, type, Number(limit));
        storedConversations.forEach((conversation) => {
          conversations.push({
            ...conversation,
            ownerName: conversation.ownerName || accName,
          });
        });
        continue;
      }

      if (type === "group") {
        const raw = await api.getAllGroups();
        const gridVerMap = raw?.gridVerMap || raw?.data?.gridVerMap || {};
        const groupIds = Object.keys(gridVerMap).slice(0, Number(limit));

        if (groupIds.length) {
          const info = await api.getGroupInfo(groupIds);
          const groups = Object.values(info?.gridInfoMap || {});

          groups.forEach(g => {
            conversations.push({
              threadId: g.groupId,
              type: "group",
              name: g.name || "Không tên",
              avatar: normalizeAvatar(g.avt || g.fullAvt || ""),
              ownerAccountId: accId,
              ownerName: accName,
              unreadCount: 0,
              lastMessage: null,
            });
          });
        }
      }

      const storedConversations = await getStoredConversations(accId, type, Number(limit));
      storedConversations.forEach((conversation) => {
        conversations.push({
          ...conversation,
          ownerName: conversation.ownerName || accName,
        });
      });
    }

    const hydratedConversations = mergeConversations(conversations)
      .map(withStoredLastMessage)
      .filter((conversation) => type !== "user" || !!conversation.lastMessage)
      .sort((a, b) => (b.lastMessage?.timestamp || 0) - (a.lastMessage?.timestamp || 0));

    conversationCache.set(cacheKey, {
      createdAt: Date.now(),
      conversations: hydratedConversations,
    });

    res.json({ success: true, conversations: hydratedConversations, cached: false });
  } catch (err) {
    console.error("[chat/conversations]", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get("/api/chat/messages", async (req, res) => {
  const { accountId, threadId, type = "user", limit = 100 } = req.query;

  if (!accountId || !threadId) {
    return res.status(400).json({ success: false, error: "Thiếu accountId hoặc threadId." });
  }

  let cachedMessages = getChatMessages(accountId, threadId, limit);
  if (!cachedMessages.length) {
    cachedMessages = await getChatMessagesFromFirestore(accountId, threadId, limit);
  }
  const api = zaloManager.getApi(accountId);
  if (!api) {
    if (cachedMessages.length) {
      return res.json({ success: true, cached: true, messages: cachedMessages });
    }
    return res.status(401).json({ success: false, error: "Tài khoản chưa đăng nhập." });
  }

  try {
    const isGroup = type === "group";
    let msgData = null;

    if (isGroup && typeof api.getGroupChatHistory === "function") {
      msgData = await api.getGroupChatHistory(threadId, Number(limit));
    } else if (typeof api.getMessageHistory === "function") {
      msgData = await api.getMessageHistory(threadId, isGroup ? 1 : 0, {
        count: Number(limit),
      });
    } else if (typeof api.getMsgList === "function") {
      msgData = await api.getMsgList({
        threadId,
        type: isGroup ? 1 : 0,
        count: Number(limit),
      });
    }

    const raw =
      msgData?.data?.msgs ||
      msgData?.groupMsgs ||
      msgData?.msgs ||
      msgData?.messages ||
      (Array.isArray(msgData) ? msgData : []);

    const messages = (await Promise.all(raw.map(async (m) => {
      const normalized = await zaloManager.normalizeChatPayload(api, m);
      return saveChatMessage(accountId, {
        ...normalized,
        threadId,
        type,
      });
    }))).filter(Boolean);

    const mergedMessages = mergeChatMessages([...cachedMessages, ...messages]);

    return res.json({
      success: true,
      cached: raw.length === 0,
      messages: mergedMessages,
    });
  } catch (err) {
    if (cachedMessages.length) {
      return res.json({ success: true, cached: true, messages: cachedMessages, warning: err.message });
    }
    return res.status(500).json({ success: false, error: err.message });
  }
});

app.post("/api/chat/send", async (req, res) => {
  try {
    const { accountId, threadId, type = "user", message, peerName, imageSources = [] } = req.body;
    const hasImages = Array.isArray(imageSources) && imageSources.length > 0;

    if (!accountId) {
      return res.status(400).json({
        success: false,
        error: "Thiếu tài khoản gửi. Hãy chọn lại tài khoản Zalo.",
      });
    }

    if (!threadId) {
      return res.status(400).json({
        success: false,
        error: "Thiếu hội thoại nhận. Hãy chọn lại cuộc trò chuyện.",
      });
    }

    if (!message && !hasImages) {
      return res.status(400).json({
        success: false,
        error: "Bạn chưa nhập tin nhắn hoặc chọn ảnh để gửi.",
      });
    }

    const api = zaloManager.getApi(accountId);
    const accInfo = zaloManager.getAccounts().find((a) => a.accountId === accountId);
    const accName = accInfo?.name || accountId;

    if (!api) {
      return res.status(401).json({
        success: false,
        error: `Tài khoản "${accName}" chưa đăng nhập hoặc không hợp lệ.`,
      });
    }

    if (hasImages) {
      const result = await zaloManager.sendChatImages({
        accountId,
        threadId,
        type,
        peerName,
        messageText: message || "",
        imageSources,
      });

      if (!result.success) {
        return res.status(500).json({
          success: false,
          error: result.error || result.message || "Gửi ảnh thất bại.",
        });
      }

      conversationCache.clear();

      return res.json({
        success: true,
        result: result.result,
        message: result.sentMessages?.at(-1) || null,
        messages: result.sentMessages || [],
      });
    }

    const threadType = type === "group" ? ThreadType.Group : ThreadType.User;
    const result = await api.sendMessage({ msg: message }, threadId, threadType);

    const saved = saveChatMessage(accountId, {
      msgId: result?.message?.msgId || result?.msgId,
      threadId,
      type,
      content: message,
      senderId: accountId,
      senderName: accName,
      receiverName: peerName || "",
      memberName: peerName || "",
      isMe: true,
      timestamp: Date.now(),
    });

    io.emit("chat:message", {
      accountId,
      threadId,
      type,
      message: saved,
    });

    io.emit("conversation:update", {
      accountId,
      threadId,
      type,
      message: saved,
    });

    conversationCache.clear();

    res.json({ success: true, result, message: saved });
  } catch (err) {
    console.error("[chat/send]", err);
    res.status(500).json({ success: false, error: err.message });
  }
});
// ── Helpers ───────────────────────────────────────────────────────────────────
const sleep  = (ms) => new Promise(r => setTimeout(r, ms));
const random = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;

function makeBatchId() {
  return `batch_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

function parseGender(g) {
  if (g === 0 || g === "0") return "Nam";
  if (g === 1 || g === "1") return "Nữ";
  return "";
}

function parseDob(sdob, dob) {
  if (sdob && typeof sdob === "string" && sdob.trim()) return sdob.trim();
  if (dob && typeof dob === "number" && dob > 0) {
    const d = new Date(dob);
    return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
  }
  return "";
}

function parseLastAction(lastActionTime) {
  if (!lastActionTime || lastActionTime <= 0) return "";
  const d = new Date(lastActionTime);
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function parseStatus(isActive) {
  return isActive === 1 ? "Live" : "Die";
}

function normalizeAvatar(av) {
  if (!av) return "";
  if (av.startsWith("//")) return `https:${av}`;
  return av;
}

function mapUser(u, accId, accName) {
  return {
    userId:         u.userId  || "",
    globalId:       u.globalId || u.uid || u.id || u.userId || "",
    name:           u.displayName || u.zaloName || u.username || "",
    phone:          u.phoneNumber || "",
    avatar:         normalizeAvatar(u.avatar),
    dob:            parseDob(u.sdob, u.dob),
    gender:         parseGender(u.gender),
    lastInteract:   parseLastAction(u.lastActionTime),
    status:         parseStatus(u.isActive),
    note:           "",
    ownerName:      accName,
    ownerAccountId: accId,
  };
}

function classifyError(err, accountId, accName) {
  const msg = err?.message || String(err) || "";
  const low = msg.toLowerCase();

  if (
    low.includes("login") || low.includes("logged") ||
    low.includes("session") || low.includes("token") ||
    low.includes("unauthorized") || low.includes("unauthenticated") ||
    low.includes("auth") || low.includes("cookie") ||
    low.includes("đăng nhập") || low.includes("hết hạn") ||
    low.includes("invalid credentials") || low.includes("403") ||
    low.includes("not logged")
  ) {
    return {
      type: "auth", accountId, accountName: accName,
      message: `Tài khoản "${accName}" đã hết phiên đăng nhập. Vui lòng đăng nhập lại.`,
      raw: msg,
    };
  }

  if (
    low.includes("spam") || low.includes("block") || low.includes("banned") ||
    low.includes("rate") || low.includes("limit") || low.includes("too many") ||
    low.includes("flood") || low.includes("429") || low.includes("bị chặn") ||
    low.includes("tạm khóa") || low.includes("restricted")
  ) {
    return {
      type: "ratelimit", accountId, accountName: accName,
      message: `Tài khoản "${accName}" đang bị giới hạn hoặc tạm khóa bởi Zalo. Hãy thử lại sau.`,
      raw: msg,
    };
  }

  if (
    low.includes("not found") || low.includes("user not") ||
    low.includes("no user") || low.includes("không tìm thấy") ||
    low.includes("does not exist") || low.includes("404")
  ) {
    return {
      type: "notfound", accountId, accountName: accName,
      message: `Không tìm thấy người dùng hoặc nhóm. Kiểm tra lại thông tin.`,
      raw: msg,
    };
  }

  if (
    low.includes("timeout") || low.includes("econnrefused") ||
    low.includes("network") || low.includes("socket") ||
    low.includes("enotfound") || low.includes("fetch") ||
    low.includes("connection") || low.includes("etimedout")
  ) {
    return {
      type: "network", accountId, accountName: accName,
      message: `Mất kết nối khi xử lý tài khoản "${accName}". Kiểm tra mạng và thử lại.`,
      raw: msg,
    };
  }

  if (
    low.includes("already friend") || low.includes("đã là bạn") ||
    low.includes("already sent") || low.includes("pending")
  ) {
    return {
      type: "already_friend", accountId, accountName: accName,
      message: `Đã là bạn bè hoặc đã gửi lời mời kết bạn rồi.`,
      raw: msg,
    };
  }

  return {
    type: "unknown", accountId, accountName: accName,
    message: `Lỗi: ${msg || "Không xác định"}`,
    raw: msg,
  };
}

const checkIsFriend = async (api, userId) => {
  try {
    const res      = await api.getUserInfo(userId);
    const profiles = res?.changed_profiles || {};
    const info     = profiles[userId] || profiles[String(userId)];
    return info?.isFr === 1;
  } catch { return false; }
};

const runSendLoop = async (socket, {
  batchId,
  label,
  accountIds,
  targets,
  doAddFriend,
  doSendMessage,
  doSendImage,
  friendMsg,
  messageText,
  imageSources,
  delayMin,
  delayMax,
  skipFriendError = false,
}) => {
  const total     = targets.length;
  const delay_min = delayMin ?? 3;
  const delay_max = delayMax ?? 8;
  let done = 0, successCount = 0, failCount = 0;
  socket._stopMsg = false;

  console.log(`[${label}] ▶ START batchId=${batchId} total=${total}`);

  for (const target of targets) {
    if (socket._stopMsg) {
      console.log(`[${label}] ⏹ Dừng tại ${done}/${total}`);
      break;
    }

    const userId      = typeof target === "string" ? target : (target.userId || target.uid || target.phone || "");
    const displayName = typeof target === "object"  ? (target.name || userId) : userId;
    const accId       = accountIds[done % accountIds.length];
    const api         = zaloManager.getApi(accId);
    const accInfo     = zaloManager.getAccounts().find(a => a.accountId === accId);
    const accName     = accInfo?.name || accId;

    if (!api) {
      failCount++;
      console.error(`[${label}] ❌ Không có api accId=${accId}`);
      socket.emit("msg:progress", {
        batchId,
        done: ++done, total,
        phone: displayName,
        success: false,
        error: `Tài khoản "${accName}" chưa đăng nhập hoặc không hợp lệ.`,
        errorType: "auth",
        accountId: accId,
        accountName: accName,
      });
      continue;
    }

    try {
      let finalUid = userId;

      if (label === "send-by-phone") {
        let user;
        try {
          user = await api.findUser(userId);
        } catch (err) {
          const errInfo = classifyError(err, accId, accName);
          throw Object.assign(new Error(errInfo.message), { classified: errInfo });
        }
        if (!user?.userId) throw Object.assign(
          new Error(`Số điện thoại ${userId} không tồn tại trên Zalo hoặc không tìm thấy.`),
          { classified: { type: "notfound", accountId: accId, accountName: accName } }
        );
        finalUid = user.userId;
      }

      if (doAddFriend) {
        let isFriend = false;
        try {
          isFriend = await checkIsFriend(api, finalUid);
        } catch (err) {
          const errInfo = classifyError(err, accId, accName);
          if (errInfo.type === "auth") throw Object.assign(new Error(errInfo.message), { classified: errInfo });
        }

        if (!isFriend) {
          const msg = (friendMsg || "Xin chào, mình muốn kết bạn!").replace("{name}", displayName);
          try {
            await api.sendFriendRequest(msg, finalUid);
          } catch (err) {
            const errInfo = classifyError(err, accId, accName);
            if (errInfo.type === "auth")           throw Object.assign(new Error(errInfo.message), { classified: errInfo });
            if (errInfo.type === "ratelimit")      throw Object.assign(new Error(errInfo.message), { classified: errInfo });
            if (errInfo.type === "already_friend") {
              console.log(`[${label}] ℹ️ uid=${finalUid} đã là bạn hoặc đã gửi lời mời`);
            } else if (!skipFriendError) {
              throw Object.assign(new Error(errInfo.message), { classified: errInfo });
            } else {
              console.warn(`[${label}] ⚠️ Bỏ qua lỗi kết bạn: ${errInfo.message}`);
            }
          }
        }
      }

      if (doSendMessage && messageText) {
        const text = messageText.replace("{name}", displayName);
        try {
          const result = await api.sendMessage({ msg: text }, finalUid, ThreadType.User);

          const saved = saveChatMessage(accId, {
            msgId: result?.message?.msgId,
            threadId: finalUid,
            userId: typeof target === "object" ? (target.userId || target.uid || finalUid) : finalUid,
            globalId: typeof target === "object" ? (target.globalId || finalUid) : finalUid,
            type: ThreadType.User,
            content: text,
            senderId: accId,
            senderName: accName,
            receiverName: displayName,
            memberName: displayName,
            isMe: true,
            timestamp: Date.now(),
          });

          conversationCache.clear();

          io.emit("chat:message", {
            accountId: accId,
            threadId: finalUid,
            message: {
              ...saved,
              receiverName: displayName,
              memberName: displayName,
            },
          });

          io.emit("conversation:update", {
            accountId: accId,
            threadId: finalUid,
            type: "user",
            message: saved,
          });
        } catch (err) {
          const errInfo = classifyError(err, accId, accName);
          throw Object.assign(new Error(errInfo.message), { classified: errInfo });
        }
      }

      if (doSendImage && imageSources?.length) {
        const memberData = typeof target === "object" ? target : { userId: finalUid, globalId: finalUid };
        const result = await zaloManager.sendImages(accId, finalUid, displayName, imageSources, memberData);
        if (!result.success && !result.skipped) {
          throw Object.assign(
            new Error(result.result?.message || result.error || "Gửi ảnh thất bại"),
            { classified: { type: "unknown", accountId: accId, accountName: accName } }
          );
        }
      }

      successCount++;
      socket.emit("msg:progress", {
        batchId,
        done: ++done, total,
        phone: displayName,
        success: true,
        accountId: accId,
        accountName: accName,
      });

    } catch (err) {
      failCount++;
      const classified = err.classified || classifyError(err, accId, accName);
      console.error(`[${label}] ❌ ${displayName}: ${classified.message}`);
      socket.emit("msg:progress", {
        batchId,
        done: ++done, total,
        phone: displayName,
        success: false,
        error: classified.message,
        errorType: classified.type,
        accountId: accId,
        accountName: accName,
      });

      if (classified.type === "auth") {
        socket.emit("account:needLogin", {
          accountId: accId,
          accountName: accName,
          message: classified.message,
        });
      }

      if (classified.type === "ratelimit") {
        socket.emit("msg:error", {
          batchId,
          message: classified.message,
          errorType: "ratelimit",
          accountId: accId,
          accountName: accName,
        });
        socket._stopMsg = true;
        break;
      }
    }

    if (!socket._stopMsg) {
      const ms = random(delay_min, delay_max) * 1000;
      await sleep(ms);
    }
  }

  console.log(`[${label}] 🏁 batchId=${batchId} success=${successCount} fail=${failCount} total=${total}`);
  socket.emit("msg:done", { batchId, total, successCount, failCount });
};

// ── Socket.io ──────────────────────────────────────────────────────────────────
io.on("connection", (socket) => {
  console.log("Client connected:", socket.id);

  // ── get:accounts ─────────────────────────────────────────────────────────────
  socket.on("get:accounts", () => {
    try {
      socket.emit("accounts", zaloManager.getAccounts());
    } catch (err) {
      console.error("[get:accounts]", err.message);
      socket.emit("app:error", { message: "Không thể tải danh sách tài khoản." });
    }
  });

  // ── get:friends ──────────────────────────────────────────────────────────────
  socket.on("get:friends", async ({ accountIds }) => {
    if (!accountIds?.length) return socket.emit("friends:list", []);

    const result = [];
    const errors = [];

    for (const accId of accountIds) {
      const api     = zaloManager.getApi(accId);
      const accInfo = zaloManager.getAccounts().find(a => a.accountId === accId);
      const accName = accInfo?.name || accId;

      if (!api) {
        errors.push({
          accountId: accId, accountName: accName, type: "auth",
          message: `Tài khoản "${accName}" chưa đăng nhập hoặc không hợp lệ.`,
        });
        continue;
      }

      try {
        const list = await api.getAllFriends();

        if (!Array.isArray(list) || !list.length) {
          console.warn(`[get:friends] accId=${accId} trả về danh sách rỗng`);
          continue;
        }

        console.log(`[get:friends] accId=${accId} total=${list.length} sample keys:`, Object.keys(list[0]));

        const friendItems = list.map(f => mapUser(f, accId, accName));

        for (let i = 0; i < friendItems.length; i += 50) {
          const chunk   = friendItems.slice(i, i + 50);
          const userIds = chunk.map(f => f.userId).filter(Boolean);
          if (!userIds.length) continue;

          try {
            const resInfo  = await api.getUserInfo(userIds);
            const profiles = resInfo?.changed_profiles || {};

            if (i === 0) {
              const sampleKey = Object.keys(profiles)[0];
              if (sampleKey) {
                console.log(`[get:friends] getUserInfo changed_profiles sample keys:`, Object.keys(profiles[sampleKey] || {}));
              } else {
                console.log(`[get:friends] getUserInfo: changed_profiles rỗng (tất cả unchanged)`);
              }
            }

            chunk.forEach(item => {
              const info = profiles[item.userId] || profiles[String(item.userId)];
              if (!info) return;
              item.name         = info.displayName || info.zaloName || info.username || item.name;
              item.avatar       = normalizeAvatar(info.avatar) || item.avatar;
              item.phone        = info.phoneNumber || item.phone;
              item.gender       = parseGender(info.gender);
              item.dob          = parseDob(info.sdob, info.dob);
              item.lastInteract = parseLastAction(info.lastActionTime);
              item.status       = parseStatus(info.isActive);
            });

          } catch (err) {
            console.warn(`[get:friends] getUserInfo batch ${i}-${i + 50} lỗi:`, err.message);
          }
        }

        result.push(...friendItems);

      } catch (err) {
        const errInfo = classifyError(err, accId, accName);
        console.error(`[get:friends] lỗi accId=${accId}:`, errInfo.message);
        errors.push(errInfo);
      }
    }

    for (const e of errors) {
      socket.emit("friends:error", {
        accountId: e.accountId, accountName: e.accountName,
        errorType: e.type, message: e.message,
      });
    }

    if (errors.length > 0 && result.length === 0) {
      console.log(`[get:friends] Tất cả tài khoản đều lỗi`);
      return;
    }

    console.log(`[get:friends] ✅ Trả về ${result.length} bạn bè, ${errors.length} tài khoản lỗi`);
    socket.emit("friends:list", result);
  });

  // ── get:groups ───────────────────────────────────────────────────────────────
  socket.on("get:groups", async ({ accountIds }) => {
    if (!accountIds?.length) return socket.emit("groups:list", []);

    const result = [];
    const errors = [];

    for (const accId of accountIds) {
      const api     = zaloManager.getApi(accId);
      const accInfo = zaloManager.getAccounts().find(a => a.accountId === accId);
      const accName = accInfo?.name || accId;

      if (!api) {
        errors.push({ accountId: accId, accountName: accName, type: "auth",
          message: `Tài khoản "${accName}" chưa đăng nhập hoặc không hợp lệ.` });
        continue;
      }

      try {
        const raw        = await api.getAllGroups();
        const gridVerMap = raw?.gridVerMap || raw?.data?.gridVerMap || {};
        const groupIds   = Object.keys(gridVerMap);

        if (!groupIds.length) {
          console.warn(`[get:groups] accId=${accId} không có nhóm nào`);
          continue;
        }

        for (let i = 0; i < groupIds.length; i += 50) {
          try {
            const infoResult  = await api.getGroupInfo(groupIds.slice(i, i + 50));
            const gridInfoMap = infoResult?.gridInfoMap || {};

            const groupEntries = Object.values(gridInfoMap);
            const linkResults  = await Promise.allSettled(
              groupEntries.map(g => api.getGroupLinkDetail(g.groupId))
            );

            linkResults.forEach((r, idx) => {
              const gid = groupEntries[idx]?.groupId;
              if (r.status === "fulfilled") {
                console.log(`[link] groupId=${gid}`, JSON.stringify(r.value));
              } else {
                console.log(`[link] groupId=${gid} ERROR:`, r.reason?.message);
              }
            });

            groupEntries.forEach((g, idx) => {
              const linkData  = linkResults[idx].status === "fulfilled" ? linkResults[idx].value : null;
              const groupLink = (linkData?.enabled === 1 && linkData?.link) ? linkData.link : "";

              result.push({
                accountId:   accId,
                ownerName:   accName,
                groupId:     g.groupId,
                groupLink,
                name:        g.name || "Không tên",
                avatar:      g.avt || "",
                totalMember: g.totalMem || g.memVerList?.length || g.memberIds?.length || 0,
              });
            });
          } catch (err) {
            const errInfo = classifyError(err, accId, accName);
            console.error(`[get:groups] chunk lỗi accId=${accId}:`, errInfo.message);
            errors.push(errInfo);
          }
        }
      } catch (err) {
        const errInfo = classifyError(err, accId, accName);
        console.error(`[get:groups] lỗi accId=${accId}:`, errInfo.message);
        errors.push(errInfo);
      }
    }

    for (const e of errors) {
      socket.emit("groups:error", {
        accountId: e.accountId, accountName: e.accountName,
        errorType: e.type, message: e.message,
      });
    }

    if (errors.length > 0 && result.length === 0) {
      console.log(`[get:groups] Tất cả tài khoản đều lỗi`);
      return;
    }

    console.log(`[get:groups] Trả về ${result.length} nhóm, ${errors.length} tài khoản lỗi`);
    socket.emit("groups:list", result);
  });

  // ── get:group-members ─────────────────────────────────────────────────────────
  socket.on("get:group-members", async ({ accountId, groupLink, groupId, skipLeader }) => {
    const accInfo = zaloManager.getAccounts().find(a => a.accountId === accountId);
    const accName = accInfo?.name || accountId;

    try {
      const api = zaloManager.getApi(accountId);
      if (!api) {
        return socket.emit("group-members:error", {
          accountId, accountName: accName,
          errorType: "auth",
          message: `Tài khoản "${accName}" chưa đăng nhập hoặc không hợp lệ.`,
        });
      }

      let members = [];

      if (groupId) {
        const result = await zaloManager.getGroupMembers(accountId, { groupId });
        if (!result.success) {
          return socket.emit("group-members:error", {
            accountId,
            accountName: accName,
            errorType: "notfound",
            message: result.error || "Không lấy được thành viên nhóm.",
          });
        }

        members = result.members || [];
        if (skipLeader) {
          members = members.filter(m => m.role === "Thành viên");
        }

        console.log(`[get:group-members] getGroupInfo service → ${members.length} thành viên`);
        return socket.emit("group-members:list", members);
      }

      if (groupLink) {
        console.log(`[get:group-members] Dùng getGroupLinkInfo, link=${groupLink}`);
        try {
          const firstPage = await api.getGroupLinkInfo({ link: groupLink, memberPage: 1 });
          let allMems     = firstPage?.currentMems || [];
          const total     = firstPage?.totalMember || 0;
          const creatorId = String(firstPage?.creatorId || "");
          const adminIds  = new Set((firstPage?.adminIds || []).map(String));

          let page = 2;
          while (allMems.length < total) {
            const next = await api.getGroupLinkInfo({ link: groupLink, memberPage: page });
            const more = next?.currentMems || [];
            if (!more.length) break;
            allMems = allMems.concat(more);
            page++;
            if (page > 100) break;
          }

          members = allMems.map((m, idx) => {
            const memberId = String(m.id || m.userId || m.uid || "");
            let role = "Thành viên";
            if (memberId === creatorId)      role = "Trưởng nhóm";
            else if (adminIds.has(memberId)) role = "Phó nhóm";
            return {
              stt:    idx + 1,
              userId: memberId,
              globalId: String(m.globalId || m.uid || m.id || m.userId || memberId),
              name:   m.dName || m.displayName || m.zaloName || memberId,
              avatar: normalizeAvatar(m.avatar),
              gender: parseGender(m.gender),
              dob:    parseDob(m.sdob, m.dob),
              phone:  m.phoneNumber || m.phone || "",
              role,
            };
          });

          console.log(`[get:group-members] getGroupLinkInfo → ${members.length}/${total} thành viên`);

        } catch (err) {
          const errInfo = classifyError(err, accountId, accName);
          console.error("[get:group-members] getGroupLinkInfo lỗi:", errInfo.message);
          return socket.emit("group-members:error", {
            accountId, accountName: accName,
            errorType: errInfo.type,
            message: errInfo.message,
          });
        }

      } else if (groupId) {
        console.log(`[get:group-members] Dùng getGroupInfo, groupId=${groupId}`);
        let res;
        try {
          res = await api.getGroupInfo([groupId]);
        } catch (err) {
          const errInfo = classifyError(err, accountId, accName);
          return socket.emit("group-members:error", {
            accountId, accountName: accName,
            errorType: errInfo.type,
            message: errInfo.message,
          });
        }

        const group = res?.gridInfoMap?.[groupId];
        if (!group) {
          return socket.emit("group-members:error", {
            accountId, accountName: accName,
            errorType: "notfound",
            message: "Không tìm thấy nhóm. Tài khoản có thể không trong nhóm này.",
          });
        }

        const creatorId = String(group.creatorId || "");
        const adminIds  = new Set((group.adminIds || []).map(String));

        members = (group.memVerList || []).map((item, idx) => {
          const userId = item.split("_")[0];
          let role = "Thành viên";
          if (userId === creatorId)      role = "Trưởng nhóm";
          else if (adminIds.has(userId)) role = "Phó nhóm";
          return {
            stt: idx + 1, userId,
            globalId: userId,
            name: userId, avatar: "",
            gender: "", dob: "", phone: "", role,
          };
        });

        for (let i = 0; i < members.length; i += 50) {
          const chunk = members.slice(i, i + 50);
          try {
            const resInfo  = await api.getUserInfo(chunk.map(m => m.userId));
            const profiles = resInfo?.changed_profiles || {};

            if (i === 0) {
              console.log("[get:group-members] getUserInfo keys sample:", Object.keys(profiles).slice(0, 2));
            }

            chunk.forEach(m => {
              const info = profiles[m.userId] || profiles[String(m.userId)];
              if (info) {
                m.name   = info.displayName || info.zaloName || info.username || m.userId;
                m.avatar = normalizeAvatar(info.avatar);
                m.phone  = info.phoneNumber || "";
                m.gender = parseGender(info.gender);
                m.dob    = parseDob(info.sdob, info.dob);
              }
            });
          } catch (err) {
            console.warn(`[get:group-members] getUserInfo lỗi batch ${i}:`, err.message);
            chunk.forEach(m => { if (!m.name || m.name === m.userId) m.name = m.userId; });
          }
        }

        console.log(`[get:group-members] getGroupInfo → ${members.length} thành viên`);

      } else {
        return socket.emit("group-members:error", {
          accountId, accountName: accName,
          errorType: "validation",
          message: "Thiếu groupLink hoặc groupId.",
        });
      }

      if (skipLeader) {
        members = members.filter(m => m.role === "Thành viên");
      }

      console.log(`[get:group-members] ✅ Emit ${members.length} thành viên`);
      socket.emit("group-members:list", members);

    } catch (err) {
      const errInfo = classifyError(err, accountId, accName);
      console.error("[get:group-members] ❌", errInfo.message);
      socket.emit("group-members:error", {
        accountId, accountName: accName,
        errorType: errInfo.type,
        message: errInfo.message,
      });
    }
  });

  // ── msg:send-by-phone ─────────────────────────────────────────────────────────
  socket.on("msg:send-by-phone", async (payload) => {
    const { accountIds, phones, doAddFriend, doSendMessage, doSendImage,
            friendMsg, messageText, imageSources, delayMin, delayMax } = payload;

    if (!phones?.length)
      return socket.emit("msg:done", { total: 0, successCount: 0, failCount: 0 });
    if (!accountIds?.length)
      return socket.emit("msg:error", { message: "Chưa chọn tài khoản.", errorType: "validation" });

    const batchId = makeBatchId();
    socket.emit("msg:started", { batchId });

    await runSendLoop(socket, {
      batchId,
      label: "send-by-phone", accountIds, targets: phones,
      doAddFriend: !!doAddFriend, doSendMessage: !!doSendMessage, doSendImage: !!doSendImage,
      friendMsg, messageText, imageSources, delayMin, delayMax,
      skipFriendError: false,
    });
  });

  // ── msg:send-by-friends ───────────────────────────────────────────────────────
  socket.on("msg:send-by-friends", async (payload) => {
    const { accountIds, members, friendIds, doSendMessage, doSendImage,
            friendMsg, messageText, imageSources, delayMin, delayMax } = payload;
    const targets = members?.length ? members : (friendIds || []);

    if (!targets.length)
      return socket.emit("msg:done", { total: 0, successCount: 0, failCount: 0 });
    if (!accountIds?.length)
      return socket.emit("msg:error", { message: "Chưa chọn tài khoản.", errorType: "validation" });

    const batchId = makeBatchId();
    socket.emit("msg:started", { batchId });

    await runSendLoop(socket, {
      batchId,
      label: "send-by-friends", accountIds, targets,
      doAddFriend: false, doSendMessage: !!doSendMessage, doSendImage: !!doSendImage,
      friendMsg, messageText, imageSources, delayMin, delayMax,
      skipFriendError: false,
    });
  });

  // ── msg:send-by-group ─────────────────────────────────────────────────────────
  socket.on("msg:send-by-group", async (payload) => {
    const { accountIds, members, memberIds, doAddFriend, doSendMessage, doSendImage,
            friendMsg, messageText, imageSources, delayMin, delayMax } = payload;
    const targets = members?.length ? members : (memberIds || []);

    if (!targets.length)
      return socket.emit("msg:done", { total: 0, successCount: 0, failCount: 0 });
    if (!accountIds?.length)
      return socket.emit("msg:error", { message: "Chưa chọn tài khoản.", errorType: "validation" });

    const batchId = makeBatchId();
    socket.emit("msg:started", { batchId });

    await runSendLoop(socket, {
      batchId,
      label: "send-by-group", accountIds, targets,
      doAddFriend: !!doAddFriend, doSendMessage: !!doSendMessage, doSendImage: !!doSendImage,
      friendMsg, messageText, imageSources, delayMin, delayMax,
      skipFriendError: true,
    });
  });

  // ── invite:send — Mời bạn bè vào nhóm ────────────────────────────────────────
  socket.on("invite:send", async (payload) => {
    const {
      accountIds = [],
      friends    = [],
      groupIds   = [],
      delayMin   = 3,
      delayMax   = 8,
    } = payload;

    if (!friends.length)
      return socket.emit("invite:done", { total: 0, successCount: 0, failCount: 0 });
    if (!groupIds.length)
      return socket.emit("invite:error", { message: "Chưa chọn nhóm đích.", errorType: "validation" });
    if (!accountIds.length)
      return socket.emit("invite:error", { message: "Chưa chọn tài khoản.", errorType: "validation" });

    const batchId   = makeBatchId();
    socket.emit("invite:started", { batchId });

    const total     = friends.length;
    const delay_min = delayMin ?? 3;
    const delay_max = delayMax ?? 8;
    let done = 0, successCount = 0, failCount = 0;
    socket._stopInvite = false;

    console.log(`[invite:send] ▶ START batchId=${batchId} total=${total} → ${groupIds.length} groups`);

    for (const friend of friends) {
      if (socket._stopInvite) {
        console.log(`[invite:send] ⏹ Dừng tại ${done}/${total}`);
        break;
      }

      const userId   = friend.userId || friend.uid || "";
      const userName = friend.name   || userId;
      const accId    = accountIds[done % accountIds.length];
      const api      = zaloManager.getApi(accId);
      const accInfo  = zaloManager.getAccounts().find(a => a.accountId === accId);
      const accName  = accInfo?.name || accId;

      if (!api) {
        failCount++;
        socket.emit("invite:progress", {
          batchId,
          done: ++done, total,
          userId, name: userName,
          success: false,
          error: `Tài khoản "${accName}" chưa đăng nhập hoặc không hợp lệ.`,
          errorType: "auth",
          accountId: accId, accountName: accName,
          groupResults: [],
        });
        continue;
      }

      try {
        const result  = await api.inviteUserToGroups(userId, groupIds);
        const gridMap = result?.grid_message_map || {};

        const groupResults = groupIds.map(gid => {
          const v = gridMap[gid] || {};
          return {
            groupId:   gid,
            success:   v.error_code === 0,
            errorCode: v.error_code,
            message:   v.error_message || (v.error_code === 0 ? "Mời thành công" : "Thất bại"),
          };
        });

        const anySuccess = groupResults.some(r => r.success);
        const allSuccess = groupResults.every(r => r.success);

        if (anySuccess) successCount++;
        else failCount++;

        console.log(
          `[invite:send] ${allSuccess ? "✅" : anySuccess ? "⚠️" : "❌"} ${userName}: ` +
          groupResults.map(r => `${r.groupId}=${r.success ? "OK" : r.message}`).join(", ")
        );

        socket.emit("invite:progress", {
          batchId,
          done: ++done, total,
          userId, name: userName,
          success: allSuccess,
          partial: anySuccess && !allSuccess,
          accountId: accId, accountName: accName,
          groupResults,
        });

      } catch (err) {
        failCount++;
        const errInfo = classifyError(err, accId, accName);
        console.error(`[invite:send] ❌ ${userName}: ${errInfo.message}`);

        socket.emit("invite:progress", {
          batchId,
          done: ++done, total,
          userId, name: userName,
          success: false, partial: false,
          error: errInfo.message, errorType: errInfo.type,
          accountId: accId, accountName: accName,
          groupResults: [],
        });

        if (errInfo.type === "auth") {
          socket.emit("account:needLogin", {
            accountId: accId, accountName: accName, message: errInfo.message,
          });
        }

        if (errInfo.type === "ratelimit") {
          socket.emit("invite:error", {
            batchId,
            message: errInfo.message, errorType: "ratelimit",
            accountId: accId, accountName: accName,
          });
          socket._stopInvite = true;
          break;
        }
      }

      if (!socket._stopInvite) {
        const ms = random(delay_min, delay_max) * 1000;
        await sleep(ms);
      }
    }

    console.log(`[invite:send] 🏁 batchId=${batchId} success=${successCount} fail=${failCount} total=${total}`);
    socket.emit("invite:done", { batchId, total, successCount, failCount });
  });

  // ── invite:stop ───────────────────────────────────────────────────────────────
  socket.on("invite:stop", () => {
    socket._stopInvite = true;
    console.log("[invite:stop] ⏹ Dừng mời");
  });

  // ── msg:stop ──────────────────────────────────────────────────────────────────
  socket.on("msg:stop", () => {
    socket._stopMsg = true;
    console.log("[msg:stop] ⏹ Dừng");
  });

  // ── batch:stop ────────────────────────────────────────────────────────────────
  socket.on("batch:stop", () => { zaloManager.stopBatch(); });

  socket.on("disconnect", () => console.log("Client disconnected:", socket.id));
});

app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ success: false, error: err.message });
});

const PORT = process.env.PORT || 5000;
httpServer.listen(PORT, () => console.log(`🚀 Server running on http://localhost:${PORT}`));

export { io, zaloManager };
