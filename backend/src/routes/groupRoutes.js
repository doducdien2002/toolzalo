import { Router } from "express";

export const groupRoutes = Router();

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
// GET /api/groups — lấy danh sách nhóm
// ─────────────────────────────────────────────
groupRoutes.get("/", async (req, res) => {
  const zaloManager = req.app.get("zaloManager");
  const { accountId } = req.query;

  if (!accountId) {
    return res.status(400).json({ success: false, error: "Thiếu accountId." });
  }

  try {
    const api = zaloManager.getApi(accountId);
    if (!api) return res.status(404).json({ success: false, error: "Account not found" });

    const raw        = await api.getAllGroups();
    const gridVerMap = raw?.gridVerMap || raw?.data?.gridVerMap || {};
    const groupIds   = Object.keys(gridVerMap);

    if (!groupIds.length) return res.json({ success: true, groups: [] });

    const result = [];
    for (let i = 0; i < groupIds.length; i += 50) {
      const infoResult  = await api.getGroupInfo(groupIds.slice(i, i + 50));
      const gridInfoMap = infoResult?.gridInfoMap || {};
      Object.values(gridInfoMap).forEach((g) => {
        result.push({
          accountId,
          groupId:     g.groupId,
          groupLink:   g.linkJoin || "",
          name:        g.name || "Không tên",
          avatar:      g.avt || "",
          totalMember: g.totalMem || g.memVerList?.length || g.memberIds?.length || 0,
        });
      });
    }

    res.json({ success: true, groups: result });
  } catch (err) {
    console.error(`[GET /groups] ${accountId}:`, err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─────────────────────────────────────────────
// POST /api/groups/invite — mời 1 user vào 1 hoặc nhiều nhóm
// Body: { accountId, userId, groupIds: string[] }
// Dùng api.inviteUserToGroups(userId, groupId) theo zca-js docs
// ─────────────────────────────────────────────
groupRoutes.post("/invite", async (req, res) => {
  const zaloManager = req.app.get("zaloManager");
  const { accountId, userId, groupIds } = req.body;

  if (!accountId) return res.status(400).json({ success: false, error: "Thiếu accountId." });
  if (!userId)    return res.status(400).json({ success: false, error: "Thiếu userId." });
  if (!groupIds?.length) return res.status(400).json({ success: false, error: "Thiếu groupIds." });

  const api = zaloManager.getApi(accountId);
  if (!api) return res.status(401).json({ success: false, authError: true, error: "Tài khoản chưa đăng nhập." });

  const accInfo = zaloManager.getAccounts().find(a => a.accountId === accountId);
  const accName = accInfo?.name || accountId;

  try {
    console.log(`[POST /groups/invite] accId=${accountId} userId=${userId} groupIds=${groupIds.join(",")}`);

    // inviteUserToGroups nhận userId và groupId (string hoặc string[])
    const result = await api.inviteUserToGroups(userId, groupIds);

    // Phân tích kết quả từng nhóm
    const gridMap = result?.grid_message_map || {};
    const details = Object.entries(gridMap).map(([gid, v]) => ({
      groupId:  gid,
      success:  v.error_code === 0,
      errorCode: v.error_code,
      message:  v.error_message || (v.error_code === 0 ? "Mời thành công" : "Thất bại"),
    }));

    const successCount = details.filter(d => d.success).length;
    const failCount    = details.filter(d => !d.success).length;

    console.log(`[POST /groups/invite] ✅ ${successCount}/${groupIds.length} nhóm thành công`);
    return res.json({ success: true, details, successCount, failCount, total: groupIds.length });

  } catch (err) {
    const errInfo = classifyError(err, accountId, accName);
    console.error(`[POST /groups/invite] ❌ ${errInfo.message}`);

    if (errInfo.type === "auth") {
      return res.status(401).json({ success: false, authError: true, error: errInfo.message });
    }
    return res.status(500).json({ success: false, error: errInfo.message });
  }
});

// ─────────────────────────────────────────────
// POST /api/groups/invite/batch — mời nhiều user vào nhiều nhóm (tuần tự, có delay)
// Body: { tasks: [{ accountId, userId, groupIds }], delayMin, delayMax }
// ─────────────────────────────────────────────
groupRoutes.post("/invite/batch", async (req, res) => {
  const zaloManager = req.app.get("zaloManager");
  const { tasks = [], delayMin = 3, delayMax = 8 } = req.body;

  if (!tasks.length) return res.status(400).json({ success: false, error: "Không có task nào." });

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
      const result   = await api.inviteUserToGroups(userId, groupIds);
      const gridMap  = result?.grid_message_map || {};
      const details  = Object.entries(gridMap).map(([gid, v]) => ({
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

    if (i < tasks.length - 1) {
      await sleep(random(delayMin, delayMax) * 1000);
    }
  }

  const successCount = results.filter(r => r.success).length;
  const failCount    = results.filter(r => !r.success).length;
  return res.json({ success: true, results, successCount, failCount, total: tasks.length });
});

// ─────────────────────────────────────────────
// POST /api/groups/join — tham gia nhóm qua link
// ─────────────────────────────────────────────
groupRoutes.post("/join", async (req, res) => {
  const zaloManager = req.app.get("zaloManager");
  const { accountId, link } = req.body;

  if (!accountId) return res.status(400).json({ success: false, error: "Thiếu accountId." });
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
    if (errInfo.type === "auth") return res.status(401).json({ success: false, authError: true, error: errInfo.message });
    if (errInfo.type === "ratelimit") return res.status(429).json({ success: false, error: errInfo.message });
    return res.status(500).json({ success: false, error: errInfo.message });
  }
});

// ─────────────────────────────────────────────
// POST /api/groups/join/batch
// ─────────────────────────────────────────────
groupRoutes.post("/join/batch", async (req, res) => {
  const zaloManager = req.app.get("zaloManager");
  const { tasks = [], delayMin = 3, delayMax = 8 } = req.body;

  if (!tasks.length) return res.status(400).json({ success: false, error: "Không có task nào." });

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

// ─────────────────────────────────────────────
// GET /api/groups/:groupId/members
// ─────────────────────────────────────────────
groupRoutes.get("/:groupId/members", async (req, res) => {
  const zaloManager   = req.app.get("zaloManager");
  const { groupId }   = req.params;
  const { accountId } = req.query;

  if (!accountId) return res.status(400).json({ success: false, error: "Thiếu accountId." });

  const groupLink = normalizeGroupLink(groupId);
  if (!groupLink) return res.status(400).json({ success: false, error: "groupId/link nhóm không hợp lệ." });

  try {
    const result = await zaloManager.getGroupMembers(accountId, groupLink);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─────────────────────────────────────────────
// POST /api/groups/members
// ─────────────────────────────────────────────
groupRoutes.post("/members", async (req, res) => {
  const zaloManager = req.app.get("zaloManager");
  const { accountId, groupLink: rawLink } = req.body;

  if (!accountId) return res.status(400).json({ success: false, error: "Thiếu accountId." });
  if (!rawLink)   return res.status(400).json({ success: false, error: "Thiếu groupLink." });

  const groupLink = normalizeGroupLink(rawLink);
  if (!groupLink) return res.status(400).json({ success: false, error: "groupLink không hợp lệ." });

  try {
    const result = await zaloManager.getGroupMembers(accountId, groupLink);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});