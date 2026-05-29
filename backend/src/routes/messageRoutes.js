import { Router } from "express";
import multer from "multer";
import path from "path";
import fs from "fs";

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
