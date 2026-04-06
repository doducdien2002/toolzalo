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

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const USER_CONFIGS_DIR = path.resolve(__dirname, "../../user_configs");
if (!fs.existsSync(USER_CONFIGS_DIR)) fs.mkdirSync(USER_CONFIGS_DIR, { recursive: true });

const app = express();
const httpServer = createServer(app);

const ALLOWED_ORIGINS = process.env.ALLOWED_ORIGINS
  ? process.env.ALLOWED_ORIGINS.split(",").map((o) => o.trim())
  : true;

const io = new Server(httpServer, {
  cors: { origin: ALLOWED_ORIGINS, methods: ["GET", "POST"] },
});

app.use(cors({ origin: ALLOWED_ORIGINS }));
app.use(express.json({ limit: "10mb" }));
app.use("/uploads", express.static("uploads"));

app.set("io", io);

const zaloManager = new ZaloManager(io);
app.set("zaloManager", zaloManager);

const qrLoginService = new QrLoginService(io, zaloManager);
app.set("qrLoginService", qrLoginService);

const schedulerService = new SchedulerService(io, zaloManager);
app.set("schedulerService", schedulerService);

app.get("/health", (req, res) => res.json({ status: "ok" }));

app.use("/api/accounts", accountRoutes);
app.use("/api/groups", groupRoutes);
app.use("/api/messages", messageRoutes);
app.use("/api/qr", qrRoutes);
app.use("/api/scheduler", schedulerRoutes);

// ── Lưu batch config theo Firebase UID ──────────────────────────────────────
app.post("/api/users/:uid/batch-config", (req, res) => {
  const { uid } = req.params;
  const config  = req.body;
  try {
    const filePath = path.join(USER_CONFIGS_DIR, `${uid}.json`);
    fs.writeFileSync(filePath, JSON.stringify(config, null, 2), "utf-8");
    console.log(`[batch-config] ✅ Lưu config cho uid=${uid}`);
    res.json({ success: true });
  } catch (err) {
    console.error(`[batch-config] ❌ Lỗi lưu uid=${uid}:`, err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get("/api/users/:uid/batch-config", (req, res) => {
  const { uid } = req.params;
  try {
    const filePath = path.join(USER_CONFIGS_DIR, `${uid}.json`);
    if (!fs.existsSync(filePath)) return res.json({ success: true, config: null });
    const config = JSON.parse(fs.readFileSync(filePath, "utf-8"));
    console.log(`[batch-config] ✅ Load config cho uid=${uid}`);
    res.json({ success: true, config });
  } catch (err) {
    console.error(`[batch-config] ❌ Lỗi load uid=${uid}:`, err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

// ── Helpers ──────────────────────────────────────────────────────────────────
const sleep  = (ms) => new Promise(r => setTimeout(r, ms));
const random = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;

const checkIsFriend = async (api, userId) => {
  try {
    const info = await api.getUserInfo(userId);
    return info?.isFr === 1;
  } catch { return false; }
};

/**
 * Hàm gửi chung cho cả 3 mode.
 * skipFriendError: true  → lỗi kết bạn chỉ warn, không fail target (dùng cho send-by-friends)
 * skipFriendError: false → lỗi kết bạn throw bình thường (send-by-phone, send-by-group)
 */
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

  console.log(`[${label}] ▶ Bắt đầu ${total} targets | doAddFriend=${doAddFriend} doSendMessage=${doSendMessage} doSendImage=${doSendImage} skipFriendError=${skipFriendError}`);
  console.log(`[${label}] delay=${delay_min}-${delay_max}s | accountIds=`, accountIds);

  for (const target of targets) {
    if (socket._stopMsg) {
      console.log(`[${label}] ⏹ Dừng tại ${done}/${total}`);
      break;
    }

    const userId      = typeof target === "string" ? target : (target.userId || target.uid || target.phone || "");
    const displayName = typeof target === "object"  ? (target.name || userId) : userId;
    const accId       = accountIds[done % accountIds.length];
    const api         = zaloManager.getApi(accId);

    if (!api) {
      console.error(`[${label}] ❌ Không có api accId=${accId}`);
      socket.emit("msg:progress", { done: ++done, total, phone: displayName, success: false, error: "Không tìm thấy tài khoản" });
      continue;
    }

    try {
      let finalUid = userId;

      // send-by-phone: lookup uid từ SĐT
      if (label === "send-by-phone") {
        console.log(`[${label}] 🔍 findUser phone=${userId}`);
        const user = await api.findUser(userId);
        if (!user?.uid) throw new Error(`Không tìm thấy UID cho SĐT ${userId}`);
        finalUid = user.uid;
        console.log(`[${label}] phone=${userId} => uid=${finalUid}`);
      }

      // 1. Kết bạn
      if (doAddFriend) {
        const isFriend = await checkIsFriend(api, finalUid);
        console.log(`[${label}] 👥 uid=${finalUid} isFriend=${isFriend}`);
        if (!isFriend) {
          const msg = (friendMsg || "Xin chào, mình muốn kết bạn!").replace("{name}", displayName);
          if (skipFriendError) {
            // send-by-friends: đã là bạn hoặc lỗi khác → chỉ warn, vẫn tiếp tục gửi tin
            try {
              await api.sendFriendRequest(msg, finalUid);
              console.log(`[${label}] ✅ Đã gửi kết bạn uid=${finalUid}`);
            } catch (err) {
              console.warn(`[${label}] ⚠️ Bỏ qua lỗi kết bạn uid=${finalUid}: ${err.message}`);
            }
          } else {
            // send-by-phone / send-by-group: throw bình thường
            await api.sendFriendRequest(msg, finalUid);
            console.log(`[${label}] ✅ Đã gửi kết bạn uid=${finalUid}`);
          }
        } else {
          console.log(`[${label}] ℹ️ uid=${finalUid} đã là bạn, bỏ qua kết bạn`);
        }
      }

      // 2. Gửi tin nhắn
      if (doSendMessage && messageText) {
        const text = messageText.replace("{name}", displayName);
        await api.sendMessage(text, finalUid, ThreadType.User);
        console.log(`[${label}] ✅ Đã gửi tin uid=${finalUid}`);
      }

      // 3. Gửi ảnh
      if (doSendImage && imageSources?.length) {
        for (const src of imageSources) {
          if (src?.startsWith?.("data:")) {
            const base64 = src.split(",")[1];
            const buffer = Buffer.from(base64, "base64");
            await api.sendImage(buffer, finalUid, ThreadType.User);
          } else if (src) {
            await api.sendImage(src, finalUid, ThreadType.User);
          }
        }
        console.log(`[${label}] ✅ Đã gửi ${imageSources.length} ảnh uid=${finalUid}`);
      }

      successCount++;
      socket.emit("msg:progress", { done: ++done, total, phone: displayName, success: true });

    } catch (err) {
      failCount++;
      console.error(`[${label}] ❌ Lỗi uid=${userId}:`, err.message);
      socket.emit("msg:progress", { done: ++done, total, phone: displayName, success: false, error: err.message });
    }

    const ms = random(delay_min, delay_max) * 1000;
    console.log(`[${label}] ⏳ Delay ${ms}ms...`);
    await sleep(ms);
  }

  console.log(`[${label}] 🏁 Xong: success=${successCount} fail=${failCount} total=${total}`);
  socket.emit("msg:done", { total, successCount, failCount });
};

// ── Socket.io ────────────────────────────────────────────────────────────────
io.on("connection", (socket) => {
  console.log("Client connected:", socket.id);

  // 1. GET ACCOUNTS
  socket.on("get:accounts", () => {
    socket.emit("accounts", zaloManager.getAccounts());
  });

  // 2. GET FRIENDS
  socket.on("get:friends", async ({ accountIds }) => {
    if (!accountIds?.length) return socket.emit("friends:list", []);
    const result = [];
    for (const accId of accountIds) {
      const api = zaloManager.getApi(accId);
      if (!api) continue;
      try {
        const raw = await api.getAllFriends();
        console.log(`[get:friends] accId=${accId} raw type:`, typeof raw, Array.isArray(raw) ? "array" : Object.keys(raw || {}));
        const list = Array.isArray(raw)
          ? raw
          : (raw?.friends || raw?.data || raw?.items || []);
        const accInfo = zaloManager.getAccounts().find(a => a.accountId === accId);
        list.forEach(f => result.push({
          userId:         f.userId  || f.uid  || f.id,
          name:           f.displayName || f.zaloName || f.name || "Unknown",
          phone:          f.phoneNumber || f.phone || "",
          avatar:         f.avatar || "",
          ownerName:      accInfo?.name || "",
          ownerAccountId: accId,
        }));
      } catch (err) {
        console.error(`[get:friends] lỗi accId=${accId}:`, err.message);
      }
    }
    console.log(`[get:friends] Trả về ${result.length} bạn bè`);
    socket.emit("friends:list", result);
  });

  // 3. GET GROUPS
  socket.on("get:groups", async ({ accountIds }) => {
    if (!accountIds?.length) return socket.emit("groups:list", []);
    const result = [];
    for (const accId of accountIds) {
      const api = zaloManager.getApi(accId);
      if (!api) continue;
      try {
        const raw = await api.getAllGroups();
        console.log(`[get:groups] accId=${accId} raw keys:`, Object.keys(raw || {}));
        const accInfo = zaloManager.getAccounts().find(a => a.accountId === accId);
        const gridVerMap = raw?.gridVerMap || raw?.data?.gridVerMap || {};
        const groupIds = Object.keys(gridVerMap);
        if (!groupIds.length) {
          console.warn(`[get:groups] Không có groupIds cho accId=${accId}`);
          continue;
        }
        const chunkSize = 50;
        for (let i = 0; i < groupIds.length; i += chunkSize) {
          const chunk = groupIds.slice(i, i + chunkSize);
          try {
            const infoResult = await api.getGroupInfo(chunk);
            const gridInfoMap = infoResult?.gridInfoMap || {};
            Object.values(gridInfoMap).forEach(g => {
              result.push({
                accountId:   accId,
                ownerName:   accInfo?.name || "",
                groupId:     g.groupId,
                groupLink:   g.linkJoin || "",
                name:        g.name || "Không tên",
                avatar:      g.avt || "",
                totalMember: g.totalMem || g.memVerList?.length || g.memberIds?.length || 0,
              });
            });
          } catch (err) {
            console.error(`[get:groups] getGroupInfo chunk lỗi:`, err.message);
          }
        }
      } catch (err) {
        console.error(`[get:groups] lỗi accId=${accId}:`, err.message);
      }
    }
    console.log(`[get:groups] Trả về ${result.length} nhóm`);
    socket.emit("groups:list", result);
  });

  // 3b. GET GROUP MEMBERS
  socket.on("get:group-members", async ({ accountId, groupId, skipLeader }) => {
    try {
      const api = zaloManager.getApi(accountId);
      if (!api) return socket.emit("group-members:list", []);
      const res = await api.getGroupInfo(groupId);
      const group = res?.gridInfoMap?.[groupId];
      if (!group) return socket.emit("group-members:list", []);
      const creatorId = String(group.creatorId || "");
      const adminIds  = new Set((group.adminIds || []).map(String));
      let members = group.memVerList.map((item, index) => {
        const userId = item.split("_")[0];
        let role = "Thành viên";
        if (userId === creatorId) role = "Trưởng nhóm";
        else if (adminIds.has(userId)) role = "Phó nhóm";
        return { stt: index + 1, userId, name: "Loading...", avatar: "", role };
      });
      const chunkSize = 50;
      for (let i = 0; i < members.length; i += chunkSize) {
        const chunk = members.slice(i, i + chunkSize);
        const ids   = chunk.map(m => m.userId);
        try {
          const resInfo  = await api.getUserInfo(ids);
          const profiles = resInfo.changed_profiles || {};
          chunk.forEach(m => {
            const info = profiles[m.userId];
            if (info) { m.name = info.displayName || m.userId; m.avatar = info.avatar || ""; }
            else m.name = m.userId;
          });
        } catch (err) {
          console.log("Lỗi getUserInfo:", err.message);
        }
      }
      if (skipLeader) members = members.filter(m => m.role === "Thành viên");
      socket.emit("group-members:list", members);
    } catch (err) {
      console.error("Lỗi get:group-members:", err.message);
      socket.emit("group-members:list", []);
    }
  });

  // 4. SEND BY PHONE
  socket.on("msg:send-by-phone", async (payload) => {
    console.log("[msg:send-by-phone] payload keys:", Object.keys(payload || {}));
    const {
      accountIds, phones,
      doAddFriend, doSendMessage, doSendImage,
      friendMsg, messageText, imageSources,
      delayMin, delayMax,
    } = payload;
    if (!phones?.length) {
      console.error("[msg:send-by-phone] Không có phones");
      return socket.emit("msg:done", { total: 0, successCount: 0, failCount: 0 });
    }
    await runSendLoop(socket, {
      label: "send-by-phone",
      accountIds,
      targets:         phones,
      doAddFriend:     !!doAddFriend,
      doSendMessage:   !!doSendMessage,
      doSendImage:     !!doSendImage,
      friendMsg, messageText, imageSources,
      delayMin, delayMax,
      skipFriendError: false, // throw bình thường
    });
  });

  // 5. SEND BY FRIENDS — không cần kết bạn, chỉ gửi tin/ảnh
  socket.on("msg:send-by-friends", async (payload) => {
    console.log("[msg:send-by-friends] payload keys:", Object.keys(payload || {}));
    const {
      accountIds, members, friendIds,
      doSendMessage, doSendImage,
      friendMsg, messageText, imageSources,
      delayMin, delayMax,
    } = payload;
    const targets = members?.length ? members : (friendIds || []);
    if (!targets.length) {
      console.error("[msg:send-by-friends] Không có targets");
      return socket.emit("msg:done", { total: 0, successCount: 0, failCount: 0 });
    }
    await runSendLoop(socket, {
      label: "send-by-friends",
      accountIds,
      targets,
      doAddFriend:     false,           // ← luôn false, đã là bạn rồi
      doSendMessage:   !!doSendMessage,
      doSendImage:     !!doSendImage,
      friendMsg, messageText, imageSources,
      delayMin, delayMax,
      skipFriendError: false,           // không dùng đến vì doAddFriend=false
    });
  });

  // 6. SEND BY GROUP MEMBERS
  socket.on("msg:send-by-group", async (payload) => {
    console.log("[msg:send-by-group] payload keys:", Object.keys(payload || {}));
    const {
      accountIds, members, memberIds,
      doAddFriend, doSendMessage, doSendImage,
      friendMsg, messageText, imageSources,
      delayMin, delayMax,
    } = payload;
    const targets = members?.length ? members : (memberIds || []);
    if (!targets.length) {
      console.error("[msg:send-by-group] Không có targets");
      return socket.emit("msg:done", { total: 0, successCount: 0, failCount: 0 });
    }
    await runSendLoop(socket, {
      label: "send-by-group",
      accountIds,
      targets,
      doAddFriend:     !!doAddFriend,
      doSendMessage:   !!doSendMessage,
      doSendImage:     !!doSendImage,
      friendMsg, messageText, imageSources,
      delayMin, delayMax,
      skipFriendError: false, // throw bình thường
    });
  });

  // 7. STOP
  socket.on("msg:stop", () => {
    console.log("[msg:stop] ⏹ Dừng");
    socket._stopMsg = true;
  });

  // 8. BATCH STOP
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