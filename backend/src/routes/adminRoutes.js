import { Router } from "express";
import { adminAuth, adminDb, adminFieldValue } from "../firebaseAdmin.js";

export const adminRoutes = Router();

async function requireAdmin(req, res, next) {
  try {
    if (!adminAuth || !adminDb) {
      return res.status(503).json({
        success: false,
        error: "Firebase Admin chưa được cấu hình trên backend.",
      });
    }

    const token = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
    if (!token) {
      return res.status(401).json({ success: false, error: "Thiếu token admin." });
    }

    const decoded = await adminAuth.verifyIdToken(token);
    const snap = await adminDb.collection("users").doc(decoded.uid).get();
    const info = snap.exists ? snap.data() : {};
    const isAdmin = !!(
      info?.isAdmin ||
      info?.admin ||
      info?.role === "admin" ||
      info?.roles?.includes?.("admin") ||
      decoded.email === "admin@maofast.vn"
    );

    if (!isAdmin) {
      return res.status(403).json({ success: false, error: "Tài khoản không có quyền admin." });
    }

    req.adminUser = decoded;
    next();
  } catch (err) {
    return res.status(401).json({ success: false, error: err.message || "Token admin không hợp lệ." });
  }
}

function normalizeEmail(email) {
  return String(email || "").trim().toLowerCase();
}

adminRoutes.post("/users/ensure", requireAdmin, async (req, res) => {
  try {
    const email = normalizeEmail(req.body.email);
    const password = String(req.body.password || "");
    const displayName = String(req.body.displayName || email.split("@")[0] || "User").trim();

    if (!email) {
      return res.status(400).json({ success: false, error: "Thiếu email khách." });
    }

    let userRecord = null;
    let created = false;

    try {
      userRecord = await adminAuth.getUserByEmail(email);
    } catch (err) {
      if (err?.code !== "auth/user-not-found") throw err;
      if (password.length < 6) {
        return res.status(400).json({
          success: false,
          error: "Tài khoản chưa tồn tại. Nhập mật khẩu tối thiểu 6 ký tự để tạo tài khoản.",
        });
      }

      userRecord = await adminAuth.createUser({
        email,
        password,
        displayName,
        emailVerified: true,
        disabled: false,
      });
      created = true;
    }

    await adminDb.collection("users").doc(userRecord.uid).set({
      email,
      displayName: userRecord.displayName || displayName,
      createdByAdmin: true,
      updatedAt: adminFieldValue?.serverTimestamp?.() || new Date(),
      ...(created ? { createdAt: adminFieldValue?.serverTimestamp?.() || new Date() } : {}),
    }, { merge: true });

    return res.json({
      success: true,
      created,
      uid: userRecord.uid,
      email: userRecord.email,
      displayName: userRecord.displayName || displayName,
    });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message || "Không tạo/lấy được tài khoản." });
  }
});

adminRoutes.post("/users/uid-by-email", requireAdmin, async (req, res) => {
  try {
    const email = normalizeEmail(req.body.email);
    if (!email) return res.status(400).json({ success: false, error: "Thiếu email khách." });

    const userRecord = await adminAuth.getUserByEmail(email);
    return res.json({ success: true, uid: userRecord.uid, email: userRecord.email });
  } catch (err) {
    if (err?.code === "auth/user-not-found") {
      return res.status(404).json({ success: false, error: "Email này chưa có tài khoản đăng nhập." });
    }
    return res.status(500).json({ success: false, error: err.message || "Không tìm được UID." });
  }
});
