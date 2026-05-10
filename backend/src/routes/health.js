// routes/health.js
import express from "express";

const router = express.Router();

router.get("/health", (req, res) => {
  const zaloManager = req.app.get("zaloManager");
  res.json({
    ok:       true,
    ready:    zaloManager?._restoreDone ?? false,
    accounts: zaloManager?.accounts?.size ?? 0,
  });
});

export default router;