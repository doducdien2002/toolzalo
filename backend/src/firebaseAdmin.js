// firebaseAdmin.js
import { createRequire } from "module";
const require = createRequire(import.meta.url);
const admin = require("firebase-admin");

let adminDb = null;

try {
  if (!admin.apps.length) {
    const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
    admin.initializeApp({
      credential: admin.credential.cert(serviceAccount),
      databaseURL: "https://toolzalo2026-default-rtdb.firebaseio.com",
    });
  }
  adminDb = admin.firestore();
  console.log("[firebaseAdmin] ✅ Firebase Admin khởi tạo thành công");
} catch (err) {
  console.error("[firebaseAdmin] ❌ Lỗi:", err.message);
  console.warn("[firebaseAdmin] ⚠️  Accounts sẽ KHÔNG được lưu khi restart!");
}

export { adminDb };