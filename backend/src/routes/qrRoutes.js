import { Router } from "express";

export const qrRoutes = Router();

// POST /api/qr/start
// Body: { socketId }
qrRoutes.post("/start", async (req, res) => {
  const qrLoginService = req.app.get("qrLoginService");
  const { socketId } = req.body;

  if (!socketId) {
    return res.status(400).json({ success: false, error: "socketId is required" });
  }

  const result = await qrLoginService.startQrSession(socketId);
  res.json(result);
});

// POST /api/qr/cancel
qrRoutes.post("/cancel", (req, res) => {
  const qrLoginService = req.app.get("qrLoginService");
  const { sessionId } = req.body;
  qrLoginService.cancelSession(sessionId);
  res.json({ success: true });
});
