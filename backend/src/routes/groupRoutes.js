import { Router } from "express";

export const groupRoutes = Router();

// ─────────────────────────────────────────────
// GET /api/groups — lấy danh sách nhóm của account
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
// POST /api/groups/join — tham gia nhóm qua link
// ─────────────────────────────────────────────
groupRoutes.post("/join", async (req, res) => {
  const zaloManager = req.app.get("zaloManager");
  const { accountId, link } = req.body;

  if (!accountId) {
    return res.status(400).json({ success: false, error: "Thiếu accountId." });
  }
  if (!link || typeof link !== "string" || !link.trim().startsWith("http")) {
    return res.status(400).json({ success: false, error: "Link nhóm không hợp lệ." });
  }

  try {
    const result = await zaloManager.joinGroup(accountId, link.trim());

    if (result.authError) {
      return res.status(401).json(result);
    }

    return res.json(result);
  } catch (err) {
    console.error("[POST /groups/join]", err.message);
    return res.status(500).json({ success: false, error: err.message });
  }
});

// ─────────────────────────────────────────────
// GET /api/groups/:groupId/members
// ─────────────────────────────────────────────
groupRoutes.get("/:groupId/members", async (req, res) => {
  const zaloManager = req.app.get("zaloManager");
  const { groupId }  = req.params;
  const { accountId } = req.query;

  if (!accountId) {
    return res.status(400).json({ success: false, error: "Thiếu accountId." });
  }

  try {
    const result = await zaloManager.getGroupMembers(accountId, groupId);
    res.json(result);
  } catch (err) {
    console.error(`[GET /groups/:groupId/members]`, err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});