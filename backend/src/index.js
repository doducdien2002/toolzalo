import express from "express";
import { createServer } from "http";
import { Server } from "socket.io";
import cors from "cors";
import "express-async-errors";
import dotenv from "dotenv";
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

// ✅ Health check — UptimeRobot ping vào đây để giữ server không ngủ
app.get("/health", (req, res) => res.json({ status: "ok" }));

app.use("/api/accounts", accountRoutes);
app.use("/api/groups", groupRoutes);
app.use("/api/messages", messageRoutes);
app.use("/api/qr", qrRoutes);
app.use("/api/scheduler", schedulerRoutes);

io.on("connection", (socket) => {
  console.log("Client connected:", socket.id);

  // 1. GET ACCOUNTS
  socket.on("get:accounts", () => {
    socket.emit("accounts", zaloManager.getAccounts());
  });

  // 2. GET FRIENDS
  socket.on("get:friends", async ({ accountIds }) => {
    const result = [];
    for (const accId of accountIds) {
      const api = zaloManager.getApi(accId);
      if (!api) continue;
      const friends = await api.getAllFriends();
      const accInfo = zaloManager.getAccounts().find(a => a.accountId === accId);
      friends.forEach(f => result.push({
        userId:    f.userId,
        name:      f.displayName,
        phone:     f.phoneNumber,
        avatar:    f.avatar,
        ownerName: accInfo?.name,
      }));
    }
    socket.emit("friends:list", result);
  });

  // 3. GET GROUPS
  socket.on("get:groups", async ({ accountIds }) => {
    const result = [];
    for (const accId of accountIds) {
      const api = zaloManager.getApi(accId);
      if (!api) continue;
      try {
        const raw = await api.getAllGroups();
        const accInfo = zaloManager.getAccounts().find(a => a.accountId === accId);
        const groupIds = Object.keys(raw?.gridVerMap || {});
        const infoResult = await api.getGroupInfo(groupIds);
        const gridInfoMap = infoResult?.gridInfoMap || {};
        Object.values(gridInfoMap).forEach(g => {
          result.push({
            accountId:   accId,
            ownerName:   accInfo?.name || "",
            groupId:     g.groupId,
            groupLink:   g.linkJoin   || "",
            name:        g.name       || "Không tên",
            avatar:      g.avt        || "",
            totalMember: g.totalMem   || g.memVerList?.length || g.memberIds?.length || 0,
          });
        });
      } catch (err) {
        console.error("Lỗi get groups:", err.message);
      }
    }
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
      const adminIds = new Set((group.adminIds || []).map(String));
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
        const ids = chunk.map(m => m.userId);
        try {
          const resInfo = await api.getUserInfo(ids);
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

  // 7. STOP
  socket.on("msg:stop", () => { socket._stopMsg = true; });

  socket.on("disconnect", () => console.log("Client disconnected:", socket.id));
});

// ── Helpers ──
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