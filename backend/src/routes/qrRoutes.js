import { Router } from "express";
import { adminAuth } from "../firebaseAdmin.js";

export const qrRoutes = Router();

async function requireFirebaseUser(req, res, next) {
  try {
    if (!adminAuth) {
      return res.status(503).json({ success: false, error: "Firebase Admin chua duoc cau hinh." });
    }

    const token = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
    if (!token) {
      return res.status(401).json({ success: false, error: "Thieu token dang nhap." });
    }

    req.user = await adminAuth.verifyIdToken(token);
    next();
  } catch (err) {
    return res.status(401).json({ success: false, error: err.message || "Token khong hop le." });
  }
}

// POST /api/qr/start
// Body: { socketId }
qrRoutes.post("/start", requireFirebaseUser, async (req, res) => {
  const qrLoginService = req.app.get("qrLoginService");
  const { socketId } = req.body;

  if (!socketId) {
    return res.status(400).json({ success: false, error: "socketId is required" });
  }

  const result = await qrLoginService.startQrSession(socketId, req.user.uid);
  res.json(result);
});

// POST /api/qr/cancel
qrRoutes.post("/cancel", requireFirebaseUser, (req, res) => {
  const qrLoginService = req.app.get("qrLoginService");
  const { sessionId } = req.body;
  qrLoginService.cancelSession(sessionId);
  res.json({ success: true });
});
