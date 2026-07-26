import { Router } from "express";
import multer from "multer";
import path from "path";
import fs from "fs";
import { ThreadType } from "zca-js";

export const messageRoutes = Router();

// ─── CẤU HÌNH MULTER LƯU ẢNH ─────────────────────────────────────────────────
const uploadDir = "uploads";
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir); // tự tạo thư mục nếu chưa có

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => {
    const unique = `${Date.now()}_${Math.random().toString(36).slice(2)}`;
    const ext = path.extname(file.originalname);
    cb(null, `${unique}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 }, // tối đa 10MB mỗi ảnh
  fileFilter: (req, file, cb) => {
    const allowed = /jpeg|jpg|png|gif|webp/;
    const ok = allowed.test(path.extname(file.originalname).toLowerCase())
             && allowed.test(file.mimetype);
    ok ? cb(null, true) : cb(new Error("Chỉ chấp nhận file ảnh (jpg, png, gif, webp)"));
  },
});

// ─── UPLOAD ẢNH ──────────────────────────────────────────────────────────────
// Nhận tối đa 10 ảnh cùng lúc, field name = "images"
messageRoutes.post("/upload-images", upload.array("images", 10), (req, res) => {
  if (!req.files?.length) {
    return res.status(400).json({ success: false, error: "Không có file nào được upload" });
  }

  const files = req.files.map((f) => ({
    type: "file",
    value: f.path,                // ZaloManager dùng để gửi
    originalName: f.originalname,
    previewUrl: `/uploads/${f.filename}`, // frontend dùng để preview
  }));

  res.json({ success: true, files });
});

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const randomInt = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
const clampNumber = (value, fallback, min, max) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
};

function normalizeGroupInput(input = "") {
  const s = String(input || "").trim();
  if (!s) return "";
  if (/^https?:\/\/zalo\.me\/g\//i.test(s)) return s.replace(/^http:\/\//i, "https://");
  if (/^zalo\.me\/g\//i.test(s)) return `https://${s}`;
  if (s.includes("/")) return s;
  return s;
}

function extractGroupIdFromLinkInfo(data) {
  const candidates = [
    data?.groupId,
    data?.grid,
    data?.id,
    data?.data?.groupId,
    data?.data?.grid,
    data?.data?.id,
    data?.groupInfo?.groupId,
    data?.groupInfo?.grid,
    data?.groupInfo?.id,
    data?.data?.groupInfo?.groupId,
    data?.data?.groupInfo?.grid,
    data?.data?.groupInfo?.id,
  ];
  return String(candidates.find(Boolean) || "");
}

async function resolveGroupThreadId(api, input) {
  const value = normalizeGroupInput(input);
  if (!value) return "";
  if (!/^https?:\/\/zalo\.me\/g\//i.test(value)) return value;

  if (typeof api.getGroupLinkInfo === "function") {
    const info = await api.getGroupLinkInfo({ link: value, memberPage: 1 });
    const groupId = extractGroupIdFromLinkInfo(info);
    if (groupId) return groupId;
  }

  if (typeof api.getGroupLinkDetail === "function") {
    const detail = await api.getGroupLinkDetail(value);
    const groupId = extractGroupIdFromLinkInfo(detail);
    if (groupId) return groupId;
  }

  throw new Error("Không resolve được link nhóm. Hãy nhập ID nhóm nếu tài khoản đã ở trong nhóm đó.");
}

function normalizeSeedMessage(m, fallbackThreadId = "") {
  let content = "";
  if (typeof m.content === "string") {
    content = m.content;
  } else if (m.content && typeof m.content === "object") {
    content = m.content.title || m.content.msg || "";
  }
  content = content || m.msg || m.message || "";

  const attachments = [];
  const addImage = (url, extra = {}) => {
    if (!url) return;
    attachments.push({
      type: "image",
      url,
      hdUrl: extra.hdUrl || "",
      previewUrl: extra.previewUrl || url,
      name: extra.name || "seed_image.jpg",
    });
  };

  addImage(m.content?.normalUrl, { hdUrl: m.content?.hdUrl, previewUrl: m.content?.thumb });
  addImage(m.content?.thumb);

  (m.attachments || m.attachment || []).forEach((att, index) => {
    if (!att) return;
    if (att.type && att.type !== "image" && !att.url && !att.normalUrl && !att.hdUrl) return;
    addImage(att.hdUrl || att.normalUrl || att.url || att.previewUrl || att.thumb, {
      hdUrl: att.hdUrl,
      previewUrl: att.previewUrl || att.thumb,
      name: att.name || `seed_image_${index + 1}.jpg`,
    });
  });

  return {
    msgId: m.msgId || m.cliMsgId || m.clientId || "",
    threadId: String(m.toId || m.grid || m.toid || fallbackThreadId || ""),
    senderId: String(m.uidFrom || m.senderId || m.userId || m.globalId || ""),
    senderName: m.dName || m.senderName || m.displayName || "",
    content: String(content || "").trim(),
    timestamp: Number(m.ts || m.timestamp || Date.now()),
    attachments,
  };
}

function buildSenderMatchedSeedPlan(messages = [], accountIds = []) {
  let accountIndex = -1;
  let lastSenderKey = null;

  return messages.map((message) => {
    const senderKey =
      message.senderId ||
      message.senderName ||
      `${message.threadId || "group"}:${message.timestamp || ""}`;

    if (senderKey !== lastSenderKey) {
      accountIndex = (accountIndex + 1) % accountIds.length;
      lastSenderKey = senderKey;
    }

    return {
      message,
      accountId: accountIds[accountIndex],
      sourceSenderKey: senderKey,
      sourceSenderName: message.senderName || message.senderId || "Nguoi gui",
    };
  });
}

async function loadGroupMessages(api, threadId, limit) {
  let msgData = null;

  if (typeof api.getMessageHistory === "function") {
    msgData = await api.getMessageHistory(threadId, 1, { count: limit });
  } else if (typeof api.getMsgList === "function") {
    msgData = await api.getMsgList({ threadId, type: 1, count: limit });
  } else if (typeof api.getMessages === "function") {
    msgData = await api.getMessages(threadId, 1, limit);
  } else {
    throw new Error("API tài khoản này không hỗ trợ đọc lịch sử tin nhắn nhóm.");
  }

  const raw =
    msgData?.data?.msgs ||
    msgData?.groupMsgs ||
    msgData?.msgs ||
    msgData?.messages ||
    (Array.isArray(msgData) ? msgData : []);

  return raw.map((m) => normalizeSeedMessage(m, threadId));
}

// Copy tin nhắn/ảnh từ nhóm nguồn sang nhóm đích.
messageRoutes.post("/seed-groups", async (req, res) => {
  const zaloManager = req.app.get("zaloManager");
  const {
    accountIds = [],
    sourceGroup = "",
    targetGroup = "",
    includeText = true,
    includeImages = true,
    messageLimit = 10,
    accountLimit = 1,
    delayMin = 3,
    delayMax = 8,
  } = req.body;

  const selectedAccountIds = Array.isArray(accountIds) ? accountIds.filter(Boolean) : [];
  if (!selectedAccountIds.length) return res.status(400).json({ success: false, error: "Chưa chọn tài khoản seeding." });
  if (!String(sourceGroup).trim()) return res.status(400).json({ success: false, error: "Chưa nhập group nguồn." });
  if (!String(targetGroup).trim()) return res.status(400).json({ success: false, error: "Chưa nhập group đích." });
  if (!includeText && !includeImages) return res.status(400).json({ success: false, error: "Hãy bật chuyển tiếp tin nhắn hoặc ảnh." });

  const maxMessages = clampNumber(messageLimit, 10, 1, 200);
  const maxAccounts = clampNumber(accountLimit, selectedAccountIds.length, 1, selectedAccountIds.length);
  const minDelay = clampNumber(delayMin, 3, 0, 3600);
  const maxDelay = clampNumber(delayMax, Math.max(minDelay, 8), minDelay, 3600);
  const usableAccountIds = selectedAccountIds.slice(0, maxAccounts);
  const io = req.app.get("io");

  try {
    const sourceApi = zaloManager.getApi(usableAccountIds[0]);
    if (!sourceApi) return res.status(401).json({ success: false, error: "Tài khoản đọc group nguồn chưa đăng nhập." });

    const sourceThreadId = await resolveGroupThreadId(sourceApi, sourceGroup);
    const sourceMessages = await loadGroupMessages(sourceApi, sourceThreadId, Math.max(maxMessages * 3, maxMessages));
    const seedMessages = sourceMessages
      .filter((m) => !m.isRecalled)
      .filter((m) => (includeText && m.content) || (includeImages && m.attachments.length))
      .sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0))
      .slice(-maxMessages);

    if (!seedMessages.length) {
      return res.status(404).json({ success: false, error: "Không tìm thấy tin nhắn phù hợp trong group nguồn." });
    }

    const results = [];
    const seedPlan = buildSenderMatchedSeedPlan(seedMessages, usableAccountIds);

    for (let i = 0; i < seedPlan.length; i++) {
      const { message: msg, accountId, sourceSenderName } = seedPlan[i];
      const api = zaloManager.getApi(accountId);
      const accInfo = zaloManager.getAccounts().find((a) => a.accountId === accountId);
      const accName = accInfo?.name || accountId;

      if (!api) {
        results.push({ index: i + 1, accountId, accountName: accName, success: false, error: "Tài khoản chưa đăng nhập." });
        continue;
      }

      try {
        const targetThreadId = await resolveGroupThreadId(api, targetGroup);
        const text = includeText ? msg.content : "";
        const imageSources = includeImages
          ? msg.attachments.map((att) => ({
              type: "url",
              value: att.hdUrl || att.url || att.previewUrl,
              previewUrl: att.previewUrl || att.url || att.hdUrl,
              originalName: att.name || "seed_image.jpg",
            })).filter((src) => src.value)
          : [];

        let sendResult;
        if (imageSources.length) {
          sendResult = await zaloManager.sendChatImages({
            accountId,
            threadId: targetThreadId,
            type: "group",
            peerName: "Group seeding",
            messageText: text,
            imageSources,
          });
          if (!sendResult.success) throw new Error(sendResult.error || sendResult.message || "Gửi ảnh thất bại.");
        } else {
          sendResult = await api.sendMessage({ msg: text }, targetThreadId, ThreadType.Group);
        }

        const row = {
          index: i + 1,
          accountId,
          accountName: accName,
          sourceSenderName,
          targetThreadId,
          success: true,
          textLength: text.length,
          imageCount: imageSources.length,
        };
        results.push(row);
        io?.emit("seed:progress", { done: i + 1, total: seedMessages.length, ...row });
      } catch (err) {
        const row = {
          index: i + 1,
          accountId,
          accountName: accName,
          sourceSenderName,
          success: false,
          error: err?.message || String(err),
        };
        results.push(row);
        io?.emit("seed:progress", { done: i + 1, total: seedMessages.length, ...row });
      }

      if (i < seedMessages.length - 1) {
        await sleep(randomInt(minDelay, maxDelay) * 1000);
      }
    }

    const successCount = results.filter((r) => r.success).length;
    const failCount = results.length - successCount;
    io?.emit("seed:done", { total: results.length, successCount, failCount });

    return res.json({
      success: true,
      sourceThreadId,
      total: results.length,
      successCount,
      failCount,
      results,
    });
  } catch (err) {
    io?.emit("seed:error", { message: err?.message || String(err) });
    return res.status(500).json({ success: false, error: err?.message || String(err) });
  }
});

// ─── ADD FRIEND (đơn lẻ) ─────────────────────────────────────────────────────
messageRoutes.post("/add-friend", async (req, res) => {
  const zaloManager = req.app.get("zaloManager");
  const { accountId, userId, memberName, friendMsg } = req.body;
  const result = await zaloManager.addFriend(accountId, userId, memberName, friendMsg);
  res.json(result);
});

// ─── SEND MESSAGE (đơn lẻ) ───────────────────────────────────────────────────
messageRoutes.post("/send", async (req, res) => {
  const zaloManager = req.app.get("zaloManager");
  const { accountId, userId, memberName, messageText, globalId } = req.body;
  const result = await zaloManager.sendMessage(accountId, userId, memberName, messageText, { userId, globalId });
  res.json(result);
});

// ─── BATCH ACTION ─────────────────────────────────────────────────────────────
messageRoutes.post("/batch", async (req, res) => {
  const zaloManager = req.app.get("zaloManager");

  const {
    accountIds,
    members,
    doAddFriend,
    doSendMessage,
    doSendImage,
    friendMsg,
    messageText,
    imageSources,
    delayMin,
    delayMax,
    interval2Loop,
    maxLoops,
    uid,
    groupLink,
  } = req.body;

  if (!accountIds?.length) {
    return res.status(400).json({
      success: false,
      authError: true,
      error: "Vui lòng đăng nhập lại hoặc chọn tài khoản gửi.",
    });
  }

  if (!members?.length) {
    return res.status(400).json({
      success: false,
      error: "Vui lòng chọn thành viên trước khi chạy.",
    });
  }

  if (!doAddFriend && !doSendMessage && !doSendImage) {
    return res.status(400).json({
      success: false,
      error: "Hãy chọn ít nhất một hành động.",
    });
  }

  if (doSendImage && (!imageSources || imageSources.length === 0)) {
    return res.status(400).json({
      success: false,
      error: "Vui lòng upload ít nhất 1 ảnh trước khi gửi.",
    });
  }

  const validAccountIds = accountIds.filter((id) => {
    const acc = zaloManager.accounts.get(id);
    return acc?.api && acc?.status === "Live";
  });

  if (!validAccountIds.length) {
    return res.status(401).json({
      success: false,
      authError: true,
      error: "Tất cả tài khoản đã hết phiên. Vui lòng đăng nhập lại.",
    });
  }

  const batchId = `${Date.now()}_${Math.random().toString(36).slice(2)}`;

  res.json({
    success: true,
    message: "Batch đã bắt đầu",
    batchId,
  });

  zaloManager.runBatchAction({
    batchId,
    uid,
    groupLink,
    accountIds: validAccountIds,
    members,
    doAddFriend: !!doAddFriend,
    doSendMessage: !!doSendMessage,
    doSendImage: !!doSendImage,
    friendMsg,
    messageText,
    imageSources: imageSources || [],
    delayMin,
    delayMax,
    interval2Loop,
    maxLoops,
  }).catch((err) => {
    console.error("[messages/batch async]", err);
  });
});

// ─── STOP BATCH ───────────────────────────────────────────────────────────────
messageRoutes.post("/batch/stop", (req, res) => {
  const zaloManager = req.app.get("zaloManager");
  const { batchId } = req.body;

  const result = zaloManager.stopBatch(batchId);
  res.json(result);
});
