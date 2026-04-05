import { Router } from "express";

export const groupRoutes = Router();

// GET group members from link
groupRoutes.post("/members", async (req, res) => {
  const zaloManager = req.app.get("zaloManager");
  const { accountId, groupLink } = req.body;

  console.log("fetchMembers called:", { accountId, groupLink });

  if (!accountId || !groupLink) {
    return res.status(400).json({ success: false, error: "accountId and groupLink are required" });
  }

  const result = await zaloManager.getGroupMembers(accountId, groupLink);
  console.log("fetchMembers result:", JSON.stringify(result).substring(0, 200));
  res.json(result);
});