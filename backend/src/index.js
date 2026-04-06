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

// ✅ Health check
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

// ── Lấy batch config theo Firebase UID ──────────────────────────────────────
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
socket.on("get:friends", async ({ accountIds }) => {
  try {
    const allFriends = [];
    for (const accountId of accountIds) {
      const api = zaloManager.getApi(accountId);
      const acc = zaloManager.accounts.get(accountId);
      if (!api) continue;
      try {
        // zca-js: api.getFriendList() hoặc api.getAllFriends()
        const result = await api.getAllFriends();
        const friends = result?.friends || result || [];
        friends.forEach(f => {
          allFriends.push({
            userId:    String(f.userId || f.uid || f.id || ""),
            name:      f.displayName || f.zaloName || f.name || "Unknown",
            phone:     f.phoneNumber || f.phone || "",
            avatar:    f.avatar ? (f.avatar.startsWith("//") ? `https:${f.avatar}` : f.avatar) : "",
            ownerName: acc?.info?.name || "",
            ownerId:   accountId,
          });
        });
      } catch (err) {
        console.error(`[get:friends] Account ${accountId}:`, err.message);
      }
    }
    // Lọc trùng userId
    const unique = [...new Map(allFriends.map(f => [f.userId, f])).values()];
    socket.emit("friends:list", unique);
  } catch (err) {
    socket.emit("friends:error", { message: err.message });
  }
});
 socket.on("msg:send-by-phone", async (payload) => {
  const {
    accountIds, phones,
    doAddFriend, doSendMessage, doSendImage,
    friendMsg, messageText, imageSources,
    delayMin, delayMax, maxLoops, interval2Loop, chiaDeu,
  } = payload;
 
  // Chuyển danh sách SĐT thành members format
  const members = phones.map((phone, i) => ({
    userId: phone,        // Zalo lookup bằng phone
    name:   phone,
    phone:  phone,
    stt:    i + 1,
  }));
 
  await zaloManager.runBatchAction({
    accountIds, members,
    doAddFriend:   !!doAddFriend,
    doSendMessage: !!doSendMessage,
    doSendImage:   !!doSendImage,
    friendMsg, messageText,
    imageSources:  imageSources || [],
    delayMin:      delayMin || 3,
    delayMax:      delayMax || 8,
    interval2Loop: interval2Loop || 5,
    maxLoops:      maxLoops || 1,
  });
});
 
// ── MSG: SEND BY FRIENDS ──────────────────────────────────────────────────────
socket.on("msg:send-by-friends", async (payload) => {
  const {
    accountIds, members,
    doAddFriend, doSendMessage, doSendImage,
    friendMsg, messageText, imageSources,
    delayMin, delayMax, maxLoops, interval2Loop,
  } = payload;
 
  await zaloManager.runBatchAction({
    accountIds, members,
    doAddFriend:   !!doAddFriend,
    doSendMessage: !!doSendMessage,
    doSendImage:   !!doSendImage,
    friendMsg, messageText,
    imageSources:  imageSources || [],
    delayMin:      delayMin || 3,
    delayMax:      delayMax || 8,
    interval2Loop: interval2Loop || 5,
    maxLoops:      maxLoops || 1,
  });
});
 
// ── MSG: SEND BY GROUP ────────────────────────────────────────────────────────
socket.on("msg:send-by-group", async (payload) => {
  const {
    accountIds, members,
    doAddFriend, doSendMessage, doSendImage,
    friendMsg, messageText, imageSources,
    delayMin, delayMax, maxLoops, interval2Loop,
  } = payload;
 
  await zaloManager.runBatchAction({
    accountIds, members,
    doAddFriend:   !!doAddFriend,
    doSendMessage: !!doSendMessage,
    doSendImage:   !!doSendImage,
    friendMsg, messageText,
    imageSources:  imageSources || [],
    delayMin:      delayMin || 3,
    delayMax:      delayMax || 8,
    interval2Loop: interval2Loop || 5,
    maxLoops:      maxLoops || 1,
  });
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
      console.error("Lỗi:", err.message);
      socket.emit("group-members:list", []);
    }
  });

  // 4. SEND BY PHONE
  socket.on("msg:send-by-phone", async (payload) => {
    const { accountIds, phones, message, imageBase64, config } = payload;
    let done = 0, successCount = 0, failCount = 0;
    const total = phones.length;
    socket._stopMsg = false;
    for (const phone of phones) {
      if (socket._stopMsg) break;
      const accId = accountIds[done % accountIds.length];
      const api   = zaloManager.getApi(accId);
      try {
        const user = await api.findUser(phone);
        if (!user?.uid) throw new Error("Không tìm thấy người dùng");
        if (config.tuDongKetBan) {
          const isFriend = await checkIsFriend(api, user.uid);
          if (!isFriend) await api.sendFriendRequest("", user.uid);
        }
        await api.sendMessage(message, user.uid, ThreadType.User);
        successCount++;
        socket.emit("msg:progress", { done: ++done, total, phone, success: true });
      } catch (err) {
        failCount++;
        socket.emit("msg:progress", { done: ++done, total, phone, success: false, error: err.message });
      }
      await sleep(random(config.tgTamDungTu, config.tgTamDungDen) * 1000);
    }
    socket.emit("msg:done", { total, successCount, failCount });
  });

  // 5. SEND BY FRIENDS
  socket.on("msg:send-by-friends", async (payload) => {
    const { accountIds, friendIds, message, imageBase64, config } = payload;
    let done = 0, successCount = 0, failCount = 0;
    const total = friendIds.length;
    socket._stopMsg = false;
    for (const userId of friendIds) {
      if (socket._stopMsg) break;
      const accId = accountIds[done % accountIds.length];
      const api   = zaloManager.getApi(accId);
      try {
        await api.sendMessage(message, userId, ThreadType.User);
        successCount++;
        socket.emit("msg:progress", { done: ++done, total, phone: userId, success: true });
      } catch (err) {
        failCount++;
        socket.emit("msg:progress", { done: ++done, total, phone: userId, success: false, error: err.message });
      }
      await sleep(random(config.tgTamDungTu, config.tgTamDungDen) * 1000);
    }
    socket.emit("msg:done", { total, successCount, failCount });
  });

  // 6. SEND BY GROUP MEMBERS
  socket.on("msg:send-by-group", async (payload) => {
    const { accountIds, memberIds, message, imageBase64, config } = payload;
    let done = 0, successCount = 0, failCount = 0;
    const total = memberIds.length;
    socket._stopMsg = false;
    for (const userId of memberIds) {
      if (socket._stopMsg) break;
      const accId = accountIds[done % accountIds.length];
      const api   = zaloManager.getApi(accId);
      try {
        if (config.tuDongKetBan) {
          const isFriend = await checkIsFriend(api, userId);
          if (!isFriend) await api.sendFriendRequest("", userId);
        }
        await api.sendMessage(message, userId, ThreadType.User);
        successCount++;
        socket.emit("msg:progress", { done: ++done, total, phone: userId, success: true });
      } catch (err) {
        failCount++;
        socket.emit("msg:progress", { done: ++done, total, phone: userId, success: false, error: err.message });
      }
      await sleep(random(config.tgTamDungTu, config.tgTamDungDen) * 1000);
    }
    socket.emit("msg:done", { total, successCount, failCount });
  });

  // 7. STOP MSG
  socket.on("msg:stop", () => { socket._stopMsg = true; });

  // 8. BATCH STOP
  socket.on("batch:stop", () => { zaloManager.stopBatch(); });

  socket.on("disconnect", () => console.log("Client disconnected:", socket.id));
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

app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ success: false, error: err.message });
});

const PORT = process.env.PORT || 5000;
httpServer.listen(PORT, () => console.log(`🚀 Server running on http://localhost:${PORT}`));

export { io, zaloManager };