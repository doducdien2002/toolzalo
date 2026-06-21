import { Router } from "express";

export const groupRoutes = Router();
export const chatRoutes  = Router();

// ─────────────────────────────────────────────
// Helper: chuẩn hóa input → full link Zalo
// ─────────────────────────────────────────────
function normalizeGroupLink(input = "") {
  const s = input.trim();
  if (!s) return null;
  if (s.startsWith("https://zalo.me/g/")) return s;
  if (s.startsWith("http://zalo.me/g/"))  return s.replace("http://", "https://");
  if (s.startsWith("zalo.me/g/"))         return `https://${s}`;
  return `https://zalo.me/g/${s}`;
}

function classifyError(err, accountId, accName) {
  const msg = err?.message || String(err) || "";
  const low = msg.toLowerCase();
  if (low.includes("login") || low.includes("session") || low.includes("token") ||
      low.includes("unauthorized") || low.includes("403") || low.includes("cookie") ||
      low.includes("not logged")) {
    return { type: "auth", message: `Tài khoản "${accName}" hết phiên đăng nhập. Vui lòng đăng nhập lại.`, raw: msg };
  }
  if (low.includes("spam") || low.includes("block") || low.includes("banned") ||
      low.includes("rate") || low.includes("limit") || low.includes("429")) {
    return { type: "ratelimit", message: `Tài khoản "${accName}" đang bị giới hạn bởi Zalo. Hãy thử lại sau.`, raw: msg };
  }
  if (low.includes("not found") || low.includes("no user") || low.includes("404")) {
    return { type: "notfound", message: "Không tìm thấy người dùng hoặc nhóm.", raw: msg };
  }
  if (low.includes("already") || low.includes("member") || low.includes("joined")) {
    return { type: "already_member", message: "Người dùng đã là thành viên của nhóm.", raw: msg };
  }
  return { type: "unknown", message: msg || "Lỗi không xác định.", raw: msg };
}

// ─────────────────────────────────────────────
// Helper: chuẩn hóa member — đảm bảo userId và
// globalId luôn là string (tránh mất precision int64).
// ─────────────────────────────────────────────
function normalizeMember(m) {
  const userId   = String(m.userId);
  const globalId = m.globalId != null ? String(m.globalId) : userId;
  return { ...m, userId, globalId };
}

function formatTime(ts) {
  if (!ts || ts <= 0) return "";
  const ms  = ts < 1e12 ? ts * 1000 : ts;
  const d   = new Date(ms);
  const now = new Date();
  const isToday =
    d.getDate() === now.getDate() &&
    d.getMonth() === now.getMonth() &&
    d.getFullYear() === now.getFullYear();

  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  if (isToday) return `${hh}:${mm}`;

  const dd = String(d.getDate()).padStart(2, "0");
  const mo = String(d.getMonth() + 1).padStart(2, "0");
  return `${dd}/${mo} ${hh}:${mm}`;
}

function normalizeConversation(c, accId, accName) {
  const isGroup = c.type === 1 || c.isGroup === true || !!c.groupId;

  const threadId = String(
    c.threadId || c.userId || c.uid || c.groupId || c.grid || c.id || ""
  );

  const name = c.name || c.displayName || c.zaloName || c.groupName || threadId;

  let avatar = c.avatar || c.avt || c.thumbnail || "";
  if (avatar && avatar.startsWith("//")) avatar = `https:${avatar}`;

  const lastMsg    = c.lastMsg || c.lastMessage || {};
  const lastContent =
    typeof lastMsg === "string"
      ? lastMsg
      : lastMsg.content || lastMsg.msg || lastMsg.message || "";
  const lastSender = lastMsg.uidFrom || lastMsg.sender || "";
  const lastTime   = lastMsg.ts || lastMsg.timestamp || lastMsg.time || c.lastMsgTime || 0;

  return {
    threadId,
    type: isGroup ? "group" : "user",
    name,
    avatar,
    ownerAccountId: accId,
    ownerName: accName,
    unreadCount: c.unreadCount || c.unread || 0,
    isMuted:  c.isMuted  || false,
    isPinned: c.isPinned || false,
    lastMessage: {
      content:       lastContent,
      senderId:      String(lastSender),
      timestamp:     Number(lastTime),
      formattedTime: lastTime ? formatTime(Number(lastTime)) : "",
    },
  };
}

function normalizeMessage(m, myAccId) {
  const msgType = m.msgType || m.type || "chat.text";
  const isMe    = String(m.uidFrom || m.senderId || "") === String(myAccId);

  let content = "";
  if (typeof m.content === "string") {
    content = m.content;
  } else if (typeof m.content === "object" && m.content !== null) {
    content = m.content.title || m.content.msg || JSON.stringify(m.content);
  }
  content = content || m.msg || m.message || "";

  const attachments = [];
  if (m.content?.href)      attachments.push({ type: "link",  url: m.content.href });
  if (m.content?.thumb)     attachments.push({ type: "image", url: m.content.thumb });
  if (m.content?.fileUrl)   attachments.push({ type: "file",  url: m.content.fileUrl, name: m.content.fileName });
  if (m.content?.normalUrl) attachments.push({ type: "image", url: m.content.normalUrl, hdUrl: m.content.hdUrl });

  return {
    msgId:         m.msgId || m.cliMsgId || m.clientId || "",
    threadId:      String(m.toId || m.grid || m.toid || ""),
    senderId:      String(m.uidFrom || m.senderId || ""),
    senderName:    m.dName || m.senderName || m.displayName || "",
    content,
    msgType,
    isMe,
    timestamp:     Number(m.ts || m.timestamp || 0),
    formattedTime: m.ts ? formatTime(Number(m.ts)) : "",
    attachments,
    isRecalled:    m.status === "recall" || m.isRecall || false,
    reactions:     m.reacts || m.reactions || [],
  };
}

// ══════════════════════════════════════════════════════════════════════════════
// GROUP ROUTES
// ══════════════════════════════════════════════════════════════════════════════

// GET /api/groups
groupRoutes.get("/", async (req, res) => {
  const zaloManager = req.app.get("zaloManager");
  const { accountId } = req.query;

  if (!accountId)
    return res.status(400).json({ success: false, error: "Thiếu accountId." });

  try {
    const api = zaloManager.getApi(accountId);
    if (!api) return res.status(404).json({ success: false, error: "Account not found" });

    let raw = null;
    if (typeof api.getAllGroups === "function") raw = await api.getAllGroups();
    else if (typeof api.getGroupList === "function") raw = await api.getGroupList();

    const directGroups = raw?.data || raw?.groups || raw?.list || (Array.isArray(raw) ? raw : []);
    const gridVerMap   = raw?.gridVerMap || raw?.data?.gridVerMap || {};
    let groupIds       = Object.keys(gridVerMap);
    const result       = [];

    if (Array.isArray(directGroups) && directGroups.length) {
      directGroups.forEach((g) => {
        const groupId = String(g.groupId || g.grid || g.id || g.threadId || "");
        if (!groupId) return;
        groupIds.push(groupId);
        result.push({
          accountId,
          groupId,
          groupLink:   g.linkJoin || g.groupLink || "",
          name:        g.name || g.groupName || g.displayName || "Khong ten",
          avatar:      g.avt || g.avatar || "",
          totalMember: g.totalMem || g.totalMember || g.memberCount || g.memberIds?.length || g.memVerList?.length || 0,
        });
      });
    }

    groupIds = [...new Set(groupIds.filter(Boolean))];
    const loadedIds = new Set(result.map((g) => String(g.groupId)));

    for (let i = 0; i < groupIds.length; i += 50) {
      const ids = groupIds.slice(i, i + 50).filter((id) => !loadedIds.has(String(id)));
      if (!ids.length) continue;
      const infoResult  = await api.getGroupInfo(ids);
      const gridInfoMap = infoResult?.gridInfoMap || infoResult?.data?.gridInfoMap || {};
      Object.values(gridInfoMap).forEach((g) => {
        result.push({
          accountId,
          groupId:     String(g.groupId || g.grid || g.id || ""),
          groupLink:   g.linkJoin || g.groupLink || "",
          name:        g.name || g.groupName || "Khong ten",
          avatar:      g.avt || g.avatar || "",
          totalMember: g.totalMem || g.totalMember || g.memberIds?.length || g.memVerList?.length || 0,
        });
      });
    }

    res.json({ success: true, groups: result });
  } catch (err) {
    console.error(`[GET /groups] ${accountId}:`, err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/groups/invite
groupRoutes.post("/invite", async (req, res) => {
  const zaloManager = req.app.get("zaloManager");
  const { accountId, userId, groupIds } = req.body;

  if (!accountId)       return res.status(400).json({ success: false, error: "Thiếu accountId." });
  if (!userId)          return res.status(400).json({ success: false, error: "Thiếu userId." });
  if (!groupIds?.length) return res.status(400).json({ success: false, error: "Thiếu groupIds." });

  const api = zaloManager.getApi(accountId);
  if (!api) return res.status(401).json({ success: false, authError: true, error: "Tài khoản chưa đăng nhập." });

  const accInfo = zaloManager.getAccounts().find(a => a.accountId === accountId);
  const accName = accInfo?.name || accountId;

  try {
    console.log(`[POST /groups/invite] accId=${accountId} userId=${userId} groupIds=${groupIds.join(",")}`);
    const result  = await api.inviteUserToGroups(userId, groupIds);
    const gridMap = result?.grid_message_map || {};
    const details = Object.entries(gridMap).map(([gid, v]) => ({
      groupId:   gid,
      success:   v.error_code === 0,
      errorCode: v.error_code,
      message:   v.error_message || (v.error_code === 0 ? "Mời thành công" : "Thất bại"),
    }));

    const successCount = details.filter(d => d.success).length;
    const failCount    = details.filter(d => !d.success).length;
    console.log(`[POST /groups/invite] ✅ ${successCount}/${groupIds.length} nhóm thành công`);
    return res.json({ success: true, details, successCount, failCount, total: groupIds.length });
  } catch (err) {
    const errInfo = classifyError(err, accountId, accName);
    console.error(`[POST /groups/invite] ❌ ${errInfo.message}`);
    if (errInfo.type === "auth")
      return res.status(401).json({ success: false, authError: true, error: errInfo.message });
    return res.status(500).json({ success: false, error: errInfo.message });
  }
});

// POST /api/groups/invite/batch
groupRoutes.post("/invite/batch", async (req, res) => {
  const zaloManager = req.app.get("zaloManager");
  const { tasks = [], delayMin = 3, delayMax = 8 } = req.body;

  if (!tasks.length)
    return res.status(400).json({ success: false, error: "Không có task nào." });

  const sleep  = (ms) => new Promise(r => setTimeout(r, ms));
  const random = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
  const results = [];

  for (let i = 0; i < tasks.length; i++) {
    const { accountId, userId, groupIds = [] } = tasks[i];
    const api = zaloManager.getApi(accountId);

    if (!api) {
      results.push({ accountId, userId, success: false, authError: true, error: "Tài khoản chưa đăng nhập." });
      continue;
    }

    try {
      const result  = await api.inviteUserToGroups(userId, groupIds);
      const gridMap = result?.grid_message_map || {};
      const details = Object.entries(gridMap).map(([gid, v]) => ({
        groupId: gid, success: v.error_code === 0,
        errorCode: v.error_code, message: v.error_message || (v.error_code === 0 ? "Mời thành công" : "Thất bại"),
      }));
      results.push({ accountId, userId, success: true, details });
    } catch (err) {
      const accInfo = zaloManager.getAccounts().find(a => a.accountId === accountId);
      const accName = accInfo?.name || accountId;
      const errInfo = classifyError(err, accountId, accName);
      results.push({ accountId, userId, success: false, error: errInfo.message, errorType: errInfo.type });
    }

    if (i < tasks.length - 1) await sleep(random(delayMin, delayMax) * 1000);
  }

  const successCount = results.filter(r => r.success).length;
  const failCount    = results.filter(r => !r.success).length;
  return res.json({ success: true, results, successCount, failCount, total: tasks.length });
});

// POST /api/groups/join
groupRoutes.post("/join", async (req, res) => {
  const zaloManager = req.app.get("zaloManager");
  const { accountId, link } = req.body;

  if (!accountId)    return res.status(400).json({ success: false, error: "Thiếu accountId." });
  if (!link?.trim()) return res.status(400).json({ success: false, error: "Thiếu link nhóm." });

  const groupLink = normalizeGroupLink(link);
  if (!groupLink) return res.status(400).json({ success: false, error: "Link nhóm không hợp lệ." });

  const api = zaloManager.getApi(accountId);
  if (!api) return res.status(401).json({ success: false, authError: true, error: "Tài khoản chưa đăng nhập." });

  const accInfo = zaloManager.getAccounts().find(a => a.accountId === accountId);
  const accName = accInfo?.name || accountId;

  try {
    console.log(`[POST /groups/join] accId=${accountId} accName=${accName} link=${groupLink}`);
    await api.joinGroupLink(groupLink);
    return res.json({ success: true, alreadyMember: false, message: "Đã tham gia nhóm thành công." });
  } catch (err) {
    const errInfo = classifyError(err, accountId, accName);
    console.error(`[POST /groups/join] ❌ accId=${accountId} link=${groupLink}:`, errInfo.message);
    if (errInfo.type === "already_member") return res.json({ success: true, alreadyMember: true, message: "Tài khoản đã là thành viên." });
    if (errInfo.type === "auth")      return res.status(401).json({ success: false, authError: true, error: errInfo.message });
    if (errInfo.type === "ratelimit") return res.status(429).json({ success: false, error: errInfo.message });
    return res.status(500).json({ success: false, error: errInfo.message });
  }
});

// POST /api/groups/join/batch
groupRoutes.post("/join/batch", async (req, res) => {
  const zaloManager = req.app.get("zaloManager");
  const { tasks = [], delayMin = 3, delayMax = 8 } = req.body;

  if (!tasks.length)
    return res.status(400).json({ success: false, error: "Không có task nào." });

  const sleep  = (ms) => new Promise(r => setTimeout(r, ms));
  const random = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
  const results = [];

  for (let i = 0; i < tasks.length; i++) {
    const { accountId, link } = tasks[i];
    const groupLink = normalizeGroupLink(link);
    if (!groupLink) { results.push({ accountId, link, success: false, error: "Link không hợp lệ." }); continue; }

    const api = zaloManager.getApi(accountId);
    if (!api) { results.push({ accountId, link: groupLink, success: false, authError: true, error: "Tài khoản chưa đăng nhập." }); continue; }

    try {
      await api.joinGroupLink(groupLink);
      results.push({ accountId, link: groupLink, success: true, alreadyMember: false, message: "Đã tham gia thành công." });
    } catch (err) {
      const msg = err?.message || String(err) || "";
      const low = msg.toLowerCase();
      if (low.includes("already") || low.includes("member") || low.includes("joined")) {
        results.push({ accountId, link: groupLink, success: true, alreadyMember: true, message: "Đã là thành viên." });
      } else {
        results.push({ accountId, link: groupLink, success: false, error: msg });
      }
    }

    if (i < tasks.length - 1) await sleep(random(delayMin, delayMax) * 1000);
  }

  const successCount = results.filter(r => r.success).length;
  const failCount    = results.filter(r => !r.success).length;
  return res.json({ success: true, results, successCount, failCount, total: tasks.length });
});

// GET /api/groups/:groupId/members
groupRoutes.get("/:groupId/members", async (req, res) => {
  const zaloManager   = req.app.get("zaloManager");
  const { groupId }   = req.params;
  const { accountId } = req.query;

  if (!accountId)
    return res.status(400).json({ success: false, error: "Thiếu accountId." });

  try {
    const result = await zaloManager.getGroupMembers(accountId, { groupId });
    if (result.success && result.members) {
      result.members = result.members.map(normalizeMember);
    }
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/groups/members
groupRoutes.post("/members", async (req, res) => {
  const zaloManager = req.app.get("zaloManager");
  const { accountId, groupLink: rawLink, groupId } = req.body;

  if (!accountId) return res.status(400).json({ success: false, error: "Thiếu accountId." });
  if (!rawLink && !groupId) return res.status(400).json({ success: false, error: "Thiếu groupLink hoặc groupId." });

  try {
    const result = await zaloManager.getGroupMembers(accountId, { groupLink: rawLink, groupId });
    if (result.success && result.members) {
      result.members = result.members.map(normalizeMember);
    }
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});
// POST /api/groups/debug
groupRoutes.post("/debug", async (req, res) => {
  const zaloManager = req.app.get("zaloManager");
  const { accountId, groupId } = req.body;

  if (!accountId || !groupId)
    return res.status(400).json({ success: false, error: "Thiếu accountId hoặc groupId." });

  try {
    const api = zaloManager.getApi(accountId);
    if (!api) return res.status(401).json({ success: false, error: "Account not found" });

    const res2 = await api.getGroupInfo([groupId]);
    const group = res2?.gridInfoMap?.[groupId];

    const result = {
      totalMember:       group?.totalMember,
      memberIds_length:  group?.memberIds?.length,
      memVerList_length: group?.memVerList?.length,
      currentMems_length: group?.currentMems?.length,
      hasMoreMember:     group?.hasMoreMember,
      version:           group?.version,
      // Xem 5 phần tử đầu của mỗi field để biết format
      memberIds_sample:  group?.memberIds?.slice(0, 5),
      memVerList_sample: group?.memVerList?.slice(0, 5),
      currentMems_sample: group?.currentMems?.slice(0, 3),
    };

    console.log("[debug-group]", JSON.stringify(result, null, 2));
    return res.json({ success: true, ...result });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});
// ══════════════════════════════════════════════════════════════════════════════
// CHAT ROUTES
// ══════════════════════════════════════════════════════════════════════════════

// GET /api/chat/conversations
// Query: accountIds (csv), type = "all"|"user"|"group", limit = 50, lastThreadId (pagination)
chatRoutes.get("/conversations", async (req, res) => {
  const zaloManager = req.app.get("zaloManager");
  const {
    accountIds: rawIds,
    type        = "all",
    limit       = 50,
    lastThreadId,
  } = req.query;

  const accountIds = rawIds
    ? String(rawIds).split(",").map(s => s.trim()).filter(Boolean)
    : [];

  if (!accountIds.length)
    return res.status(400).json({ success: false, error: "Thiếu accountIds" });

  const results = [];
  const errors  = [];

  for (const accId of accountIds) {
    const api     = zaloManager.getApi(accId);
    const accInfo = zaloManager.getAccounts().find(a => a.accountId === accId);
    const accName = accInfo?.name || accId;

    if (!api) {
      errors.push({ accountId: accId, accountName: accName, error: "Chưa đăng nhập" });
      continue;
    }

    try {
      // zca-js: getThreadList({ count, lastThreadId })
      const params = { count: Number(limit) };
      if (lastThreadId) params.lastThreadId = lastThreadId;

      const convData = await api.getThreadList(params);

      // getThreadList trả về { data: [...] } hoặc array trực tiếp
      const raw = convData?.data || (Array.isArray(convData) ? convData : []);

      const conversations = raw
        .filter(c => {
          if (type === "user")  return c.type === 0 || (!c.type && !c.isGroup && !c.groupId);
          if (type === "group") return c.type === 1 || c.isGroup || !!c.groupId;
          return true; // "all"
        })
        .map(c => normalizeConversation(c, accId, accName));

      results.push(...conversations);
    } catch (err) {
      console.error(`[chat/conversations] ${accId}:`, err.message);
      errors.push({ accountId: accId, accountName: accName, error: err.message });
    }
  }

  return res.json({ success: true, total: results.length, conversations: results, errors });
});

// GET /api/chat/messages
// Query: accountId, threadId, type = "user"|"group", limit = 50, lastMsgId
chatRoutes.get("/messages", async (req, res) => {
  const zaloManager = req.app.get("zaloManager");
  const {
    accountId,
    threadId,
    type      = "user",
    limit     = 50,
    lastMsgId,
  } = req.query;

  if (!accountId || !threadId)
    return res.status(400).json({ success: false, error: "Thiếu accountId hoặc threadId" });

  const api     = zaloManager.getApi(accountId);
  const accInfo = zaloManager.getAccounts().find(a => a.accountId === accountId);
  const accName = accInfo?.name || accountId;

  if (!api)
    return res.status(401).json({ success: false, error: `Tài khoản "${accName}" chưa đăng nhập` });

  try {
    const isGroup = type === "group";
    let msgData = null;

    if (typeof api.getMessageHistory === "function") {
      msgData = await api.getMessageHistory(threadId, isGroup ? 1 : 0, {
        count: Number(limit),
        lastMsgId: lastMsgId || undefined,
      });
    } else if (typeof api.getMsgList === "function") {
      msgData = await api.getMsgList({
        threadId,
        type:      isGroup ? 1 : 0,
        count:     Number(limit),
        lastMsgId: lastMsgId || undefined,
      });
    } else if (typeof api.getMessages === "function") {
      msgData = await api.getMessages(threadId, isGroup ? 1 : 0, Number(limit));
    }

    const raw =
      msgData?.data?.msgs ||
      msgData?.msgs ||
      msgData?.messages ||
      (Array.isArray(msgData) ? msgData : []);

    const messages = raw.map(m => normalizeMessage(m, accountId));

    return res.json({ success: true, total: messages.length, threadId, type, messages });
  } catch (err) {
    console.error("[chat/messages]", err.message);
    return res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/chat/send
// Body: { accountId, threadId, type, message, attachments? }
chatRoutes.post("/send", async (req, res) => {
  const zaloManager = req.app.get("zaloManager");
  const { accountId, threadId, type = "user", message, attachments } = req.body;

  if (!accountId || !threadId)
    return res.status(400).json({ success: false, error: "Thiếu accountId hoặc threadId" });
  if (!message && (!attachments || !attachments.length))
    return res.status(400).json({ success: false, error: "Thiếu nội dung tin nhắn" });

  const api     = zaloManager.getApi(accountId);
  const accInfo = zaloManager.getAccounts().find(a => a.accountId === accountId);
  const accName = accInfo?.name || accountId;

  if (!api)
    return res.status(401).json({ success: false, error: `Tài khoản "${accName}" chưa đăng nhập` });

  try {
    const { ThreadType } = await import("zca-js");
    const threadType = type === "group" ? ThreadType.Group : ThreadType.User;

    const payload = { msg: message || "" };
    if (attachments?.length) payload.attachments = attachments;

    const result = await api.sendMessage(payload, threadId, threadType);
    return res.json({ success: true, result });
  } catch (err) {
    console.error("[chat/send]", err.message);
    return res.status(500).json({ success: false, error: err.message });
  }
});
