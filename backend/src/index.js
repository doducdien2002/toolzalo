import express from "express";
import { createServer } from "http";
import { Server } from "socket.io";
import cors from "cors";
import "express-async-errors";
import dotenv from "dotenv";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { ThreadType } from "zca-js";
import { accountRoutes } from "./routes/accountRoutes.js";
import { groupRoutes } from "./routes/groupRoutes.js";
import { messageRoutes } from "./routes/messageRoutes.js";
import { qrRoutes } from "./routes/qrRoutes.js";
import { schedulerRoutes } from "./routes/schedulerRoutes.js";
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

// ── Helpers ───────────────────────────────────────────────────────────────────
const sleep  = (ms) => new Promise(r => setTimeout(r, ms));
const random = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;

/**
 * Phân loại lỗi từ Zalo API → trả về message thân thiện + loại lỗi
 */
function classifyError(err, accountId, accName) {
  const msg = err?.message || String(err) || "";
  const low = msg.toLowerCase();

  // Lỗi session / cần đăng nhập lại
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
      type: "auth",
      accountId,
      accountName: accName,
      message: `Tài khoản "${accName}" đã hết phiên đăng nhập. Vui lòng đăng nhập lại.`,
      raw: msg,
    };
  }

  // Bị chặn / spam / rate limit
  if (
    low.includes("spam") || low.includes("block") || low.includes("banned") ||
    low.includes("rate") || low.includes("limit") || low.includes("too many") ||
    low.includes("flood") || low.includes("429") || low.includes("bị chặn") ||
    low.includes("tạm khóa") || low.includes("restricted")
  ) {
    return {
      type: "ratelimit",
      accountId,
      accountName: accName,
      message: `Tài khoản "${accName}" đang bị giới hạn hoặc tạm khóa bởi Zalo. Hãy thử lại sau.`,
      raw: msg,
    };
  }

  // Không tìm thấy user / nhóm
  if (
    low.includes("not found") || low.includes("user not") ||
    low.includes("no user") || low.includes("không tìm thấy") ||
    low.includes("does not exist") || low.includes("404")
  ) {
    return {
      type: "notfound",
      accountId,
      accountName: accName,
      message: `Không tìm thấy người dùng hoặc nhóm. Kiểm tra lại thông tin.`,
      raw: msg,
    };
  }

  // Mất kết nối / timeout
  if (
    low.includes("timeout") || low.includes("econnrefused") ||
    low.includes("network") || low.includes("socket") ||
    low.includes("enotfound") || low.includes("fetch") ||
    low.includes("connection") || low.includes("etimedout")
  ) {
    return {
      type: "network",
      accountId,
      accountName: accName,
      message: `Mất kết nối khi xử lý tài khoản "${accName}". Kiểm tra mạng và thử lại.`,
      raw: msg,
    };
  }

  // Đã là bạn / đã gửi lời mời
  if (
    low.includes("already friend") || low.includes("đã là bạn") ||
    low.includes("already sent") || low.includes("pending")
  ) {
    return {
      type: "already_friend",
      accountId,
      accountName: accName,
      message: `Đã là bạn bè hoặc đã gửi lời mời kết bạn rồi.`,
      raw: msg,
    };
  }

  // Lỗi chung
  return {
    type: "unknown",
    accountId,
    accountName: accName,
    message: `Lỗi: ${msg || "Không xác định"}`,
    raw: msg,
  };
}

const checkIsFriend = async (api, userId) => {
  try {
    const info = await api.getUserInfo(userId);
    return info?.isFr === 1;
  } catch { return false; }
};

const runSendLoop = async (socket, {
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

  console.log(`[${label}] ▶ START ${total} targets`);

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
      const errInfo = {
        type: "auth",
        accountId: accId,
        accountName: accName,
        message: `Tài khoản "${accName}" chưa đăng nhập hoặc không hợp lệ.`,
        raw: "api not found",
      };
      console.error(`[${label}] ❌ Không có api accId=${accId}`);
      socket.emit("msg:progress", {
        done: ++done, total,
        phone: displayName,
        success: false,
        error: errInfo.message,
        errorType: errInfo.type,
        accountId: accId,
        accountName: accName,
      });
      continue;
    }

    try {
      let finalUid = userId;

      // ── send-by-phone: lookup uid từ SĐT ──
      if (label === "send-by-phone") {
        let user;
        try {
          user = await api.findUser(userId);
        } catch (err) {
          const errInfo = classifyError(err, accId, accName);
          throw Object.assign(new Error(errInfo.message), { classified: errInfo });
        }
        if (!user?.uid) throw Object.assign(
          new Error(`Số điện thoại ${userId} không tồn tại trên Zalo hoặc không tìm thấy.`),
          { classified: { type: "notfound", accountId: accId, accountName: accName } }
        );
        finalUid = user.uid;
      }

      // ── 1. Kết bạn ──
      if (doAddFriend) {
        let isFriend = false;
        try {
          isFriend = await checkIsFriend(api, finalUid);
        } catch (err) {
          const errInfo = classifyError(err, accId, accName);
          if (errInfo.type === "auth") throw Object.assign(new Error(errInfo.message), { classified: errInfo });
          // Lỗi khác khi check → bỏ qua, cứ thử kết bạn
        }

        if (!isFriend) {
          const msg = (friendMsg || "Xin chào, mình muốn kết bạn!").replace("{name}", displayName);
          try {
            await api.sendFriendRequest(msg, finalUid);
          } catch (err) {
            const errInfo = classifyError(err, accId, accName);
            if (errInfo.type === "auth") throw Object.assign(new Error(errInfo.message), { classified: errInfo });
            if (errInfo.type === "ratelimit") throw Object.assign(new Error(errInfo.message), { classified: errInfo });
            if (errInfo.type === "already_friend") {
              console.log(`[${label}] ℹ️ uid=${finalUid} đã là bạn hoặc đã gửi lời mời`);
              // Không throw, tiếp tục
            } else if (!skipFriendError) {
              throw Object.assign(new Error(errInfo.message), { classified: errInfo });
            } else {
              console.warn(`[${label}] ⚠️ Bỏ qua lỗi kết bạn: ${errInfo.message}`);
            }
          }
        }
      }

      // ── 2. Gửi tin nhắn ──
      if (doSendMessage && messageText) {
        const text = messageText.replace("{name}", displayName);
        try {
          await api.sendMessage({ msg: text }, finalUid, ThreadType.User);
        } catch (err) {
          const errInfo = classifyError(err, accId, accName);
          throw Object.assign(new Error(errInfo.message), { classified: errInfo });
        }
      }

      // ── 3. Gửi ảnh ──
      if (doSendImage && imageSources?.length) {
        const result = await zaloManager.sendImages(accId, finalUid, displayName, imageSources);
        if (!result.success && !result.skipped) {
          throw Object.assign(
            new Error(result.result?.message || result.error || "Gửi ảnh thất bại"),
            { classified: { type: "unknown", accountId: accId, accountName: accName } }
          );
        }
      }

      successCount++;
      socket.emit("msg:progress", {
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
        done: ++done, total,
        phone: displayName,
        success: false,
        error: classified.message,
        errorType: classified.type,
        accountId: accId,
        accountName: accName,
      });

      // Nếu lỗi auth → dừng hẳn tài khoản này (không xử lý tiếp với acc đó)
      if (classified.type === "auth") {
        socket.emit("account:needLogin", {
          accountId: accId,
          accountName: accName,
          message: classified.message,
        });
      }

      // Nếu bị rate limit → dừng toàn bộ
      if (classified.type === "ratelimit") {
        socket.emit("msg:error", {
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

  console.log(`[${label}] 🏁 success=${successCount} fail=${failCount} total=${total}`);
  socket.emit("msg:done", { total, successCount, failCount });
};

// ── Socket.io ──────────────────────────────────────────────────────────────────
io.on("connection", (socket) => {
  console.log("Client connected:", socket.id);

  socket.on("get:accounts", () => {
    try {
      socket.emit("accounts", zaloManager.getAccounts());
    } catch (err) {
      console.error("[get:accounts]", err.message);
      socket.emit("app:error", { message: "Không thể tải danh sách tài khoản." });
    }
  });

  socket.on("get:friends", async ({ accountIds }) => {
    if (!accountIds?.length) return socket.emit("friends:list", []);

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
        const raw  = await api.getAllFriends();
        const list = Array.isArray(raw) ? raw : (raw?.friends || raw?.data || raw?.items || []);
        if (!list.length) {
          console.warn(`[get:friends] accId=${accId} trả về danh sách rỗng`);
        }
        list.forEach(f => result.push({
          userId:         f.userId  || f.uid  || f.id,
          name:           f.displayName || f.zaloName || f.name || "Unknown",
          phone:          f.phoneNumber || f.phone || "",
          avatar:         f.avatar || "",
          ownerName:      accName,
          ownerAccountId: accId,
        }));
      } catch (err) {
        const errInfo = classifyError(err, accId, accName);
        console.error(`[get:friends] lỗi accId=${accId}:`, errInfo.message);
        errors.push(errInfo);
      }
    }

    // Emit lỗi từng tài khoản về client
    for (const e of errors) {
      socket.emit("friends:error", {
        accountId:   e.accountId,
        accountName: e.accountName,
        errorType:   e.type,
        message:     e.message,
      });
    }

    // Nếu tất cả đều lỗi → không emit friends:list
    if (errors.length > 0 && result.length === 0) {
      console.log(`[get:friends] Tất cả tài khoản đều lỗi`);
      return;
    }

    console.log(`[get:friends] Trả về ${result.length} bạn bè, ${errors.length} tài khoản lỗi`);
    socket.emit("friends:list", result);
  });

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

            // ── FIX: lấy link nhóm qua getGroupLinkDetail (chỉ đọc, không tạo mới) ──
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
        accountId:   e.accountId,
        accountName: e.accountName,
        errorType:   e.type,
        message:     e.message,
      });
    }

    if (errors.length > 0 && result.length === 0) {
      console.log(`[get:groups] Tất cả tài khoản đều lỗi`);
      return;
    }

    console.log(`[get:groups] Trả về ${result.length} nhóm, ${errors.length} tài khoản lỗi`);
    socket.emit("groups:list", result);
  });

  socket.on("get:group-members", async ({ accountId, groupId, skipLeader }) => {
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

      let res;
      try {
        res = await api.getGroupInfo(groupId);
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
          message: `Không tìm thấy thông tin nhóm. Nhóm có thể đã bị xóa hoặc bạn không còn trong nhóm.`,
        });
      }

      const creatorId = String(group.creatorId || "");
      const adminIds  = new Set((group.adminIds || []).map(String));
      let members = (group.memVerList || []).map((item, index) => {
        const userId = item.split("_")[0];
        let role = "Thành viên";
        if (userId === creatorId)      role = "Trưởng nhóm";
        else if (adminIds.has(userId)) role = "Phó nhóm";
        return { stt: index + 1, userId, name: "Loading...", avatar: "", role };
      });

      // Lấy thông tin chi tiết từng member theo batch 50
      for (let i = 0; i < members.length; i += 50) {
        const chunk = members.slice(i, i + 50);
        try {
          const resInfo  = await api.getUserInfo(chunk.map(m => m.userId));
          const profiles = resInfo?.changed_profiles || {};
          chunk.forEach(m => {
            const info = profiles[m.userId];
            if (info) {
              m.name   = info.displayName || m.userId;
              m.avatar = info.avatar || "";
            } else {
              m.name = m.userId;
            }
          });
        } catch (err) {
          const errInfo = classifyError(err, accountId, accName);
          console.warn(`[get:group-members] getUserInfo lỗi batch ${i}:`, errInfo.message);
          // Không dừng — tiếp tục với tên mặc định
          chunk.forEach(m => { if (m.name === "Loading...") m.name = m.userId; });
        }
      }

      if (skipLeader) members = members.filter(m => m.role === "Thành viên");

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

  socket.on("msg:send-by-phone", async (payload) => {
    const { accountIds, phones, doAddFriend, doSendMessage, doSendImage,
            friendMsg, messageText, imageSources, delayMin, delayMax } = payload;
    if (!phones?.length)
      return socket.emit("msg:done", { total: 0, successCount: 0, failCount: 0 });
    if (!accountIds?.length)
      return socket.emit("msg:error", { message: "Chưa chọn tài khoản.", errorType: "validation" });

    await runSendLoop(socket, {
      label: "send-by-phone", accountIds, targets: phones,
      doAddFriend: !!doAddFriend, doSendMessage: !!doSendMessage, doSendImage: !!doSendImage,
      friendMsg, messageText, imageSources, delayMin, delayMax,
      skipFriendError: false,
    });
  });

  socket.on("msg:send-by-friends", async (payload) => {
    const { accountIds, members, friendIds, doSendMessage, doSendImage,
            friendMsg, messageText, imageSources, delayMin, delayMax } = payload;
    const targets = members?.length ? members : (friendIds || []);
    if (!targets.length)
      return socket.emit("msg:done", { total: 0, successCount: 0, failCount: 0 });
    if (!accountIds?.length)
      return socket.emit("msg:error", { message: "Chưa chọn tài khoản.", errorType: "validation" });

    await runSendLoop(socket, {
      label: "send-by-friends", accountIds, targets,
      doAddFriend: false, doSendMessage: !!doSendMessage, doSendImage: !!doSendImage,
      friendMsg, messageText, imageSources, delayMin, delayMax,
      skipFriendError: false,
    });
  });

  socket.on("msg:send-by-group", async (payload) => {
    const { accountIds, members, memberIds, doAddFriend, doSendMessage, doSendImage,
            friendMsg, messageText, imageSources, delayMin, delayMax } = payload;
    const targets = members?.length ? members : (memberIds || []);
    if (!targets.length)
      return socket.emit("msg:done", { total: 0, successCount: 0, failCount: 0 });
    if (!accountIds?.length)
      return socket.emit("msg:error", { message: "Chưa chọn tài khoản.", errorType: "validation" });

    await runSendLoop(socket, {
      label: "send-by-group", accountIds, targets,
      doAddFriend: !!doAddFriend, doSendMessage: !!doSendMessage, doSendImage: !!doSendImage,
      friendMsg, messageText, imageSources, delayMin, delayMax,
      skipFriendError: true,
    });
  });

  socket.on("msg:stop", () => {
    socket._stopMsg = true;
    console.log("[msg:stop] ⏹ Dừng");
  });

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