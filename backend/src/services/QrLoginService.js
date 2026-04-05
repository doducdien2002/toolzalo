import { Zalo } from "zca-js";
import { LoginQRCallbackEventType } from "zca-js";
import { v4 as uuidv4 } from "uuid";
import sharp from "sharp";
import fs from "fs"; 
export class QrLoginService {
  constructor(io, zaloManager) {
    this.io = io;
    this.zaloManager = zaloManager;
    this.sessions = new Map();
  }

  async startQrSession(socketId) {
    const sessionId = uuidv4();
    this.sessions.set(sessionId, { status: "loading", socketId });
    this.io.to(socketId).emit("qr:status", {
      sessionId, status: "loading", message: "Đang tạo mã QR...",
    });
    this._runQrFlow(sessionId, socketId).catch((err) => {
      console.error("QR flow error:", err);
      this.io.to(socketId).emit("qr:status", {
        sessionId, status: "error", message: err.message || "Lỗi không xác định",
      });
      this.sessions.delete(sessionId);
    });
    return { success: true, sessionId };
  }

  async _runQrFlow(sessionId, socketId) {
    if (!this.sessions.has(sessionId)) return;
const zalo = new Zalo({
  imageMetadataGetter: async (filePath) => {
    const data = await fs.promises.readFile(filePath);
    const meta = await sharp(data).metadata();
    return {
      width: meta.width,
      height: meta.height,
    };
  },
});
    try {
      const api = await zalo.loginQR(
        {
          userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0",
          language: "vi",
        },
        (event) => {
          if (!this.sessions.has(sessionId)) return;
          switch (event.type) {
            case LoginQRCallbackEventType.QRCodeGenerated: {
              const qrData = `data:image/png;base64,${event.data.image}`;
              this.io.to(socketId).emit("qr:image", { sessionId, qrData, type: "base64" });
              this.io.to(socketId).emit("qr:status", {
                sessionId, status: "waiting", message: "Quét mã QR bằng Zalo trên điện thoại",
              });
              this.sessions.set(sessionId, { ...this.sessions.get(sessionId), status: "waiting" });
              break;
            }
            case LoginQRCallbackEventType.QRCodeExpired: {
              this.io.to(socketId).emit("qr:status", {
                sessionId, status: "loading", message: "QR hết hạn, đang tạo mã mới...",
              });
              event.actions?.retry();
              break;
            }
            case LoginQRCallbackEventType.QRCodeScanned: {
              this.io.to(socketId).emit("qr:status", {
                sessionId, status: "scanned", message: "Đã quét QR! Đang xác nhận đăng nhập...",
              });
              break;
            }
            case LoginQRCallbackEventType.QRCodeDeclined: {
              this.io.to(socketId).emit("qr:status", {
                sessionId, status: "error", message: "Đăng nhập bị từ chối trên điện thoại",
              });
              this.sessions.delete(sessionId);
              break;
            }
            case LoginQRCallbackEventType.GotLoginInfo: {
              this.sessions.set(sessionId, {
                ...this.sessions.get(sessionId),
                loginInfo: event.data,
              });
              break;
            }
          }
        }
      );

      if (!this.sessions.has(sessionId)) return;

      // ── Lấy thông tin tài khoản qua các method của api ──
      let info = { id: sessionId, name: "Tài khoản Zalo", phone: "", avatar: "", status: "Live" };

      // 1. Thử fetchAccountInfo
      try {
        const accInfo = await api.fetchAccountInfo();
        console.log("fetchAccountInfo:", JSON.stringify(accInfo, null, 2));
        const p = accInfo?.profile ?? accInfo?.data ?? accInfo ?? {};
        if (p.displayName || p.zaloName || p.name) {
          const rawAvatar = p.avatar || p.avatarUrl || p.avt || "";
          info = {
            id:     p.userId || p.uid || p.id || sessionId,
            name:   p.displayName || p.zaloName || p.name || "Tài khoản Zalo",
            phone:  p.phoneNumber || p.phone || p.msisdn || "",
            avatar: rawAvatar.startsWith?.("//") ? `https:${rawAvatar}` : rawAvatar,
            status: "Live",
          };
        }
      } catch (e) {
        console.log("fetchAccountInfo failed:", e.message);
      }

      // 2. Nếu vẫn chưa có tên, thử getContext
      if (info.name === "Tài khoản Zalo") {
        try {
          const ctx = await api.getContext();
          console.log("getContext:", JSON.stringify(ctx, null, 2));
          const p = ctx?.profile ?? ctx?.data ?? ctx ?? {};
          if (p.displayName || p.zaloName || p.name) {
            const rawAvatar = p.avatar || p.avatarUrl || p.avt || "";
            info = {
              id:     p.userId || p.uid || p.id || sessionId,
              name:   p.displayName || p.zaloName || p.name || "Tài khoản Zalo",
              phone:  p.phoneNumber || p.phone || p.msisdn || "",
              avatar: rawAvatar.startsWith?.("//") ? `https:${rawAvatar}` : rawAvatar,
              status: "Live",
            };
          }
        } catch (e) {
          console.log("getContext failed:", e.message);
        }
      }

      // 3. Nếu vẫn chưa có, thử getOwnId rồi getUserInfo
      if (info.name === "Tài khoản Zalo") {
        try {
          const ownId = await api.getOwnId();
          console.log("getOwnId:", ownId);
          if (ownId) {
            const userInfo = await api.getUserInfo({ userId: String(ownId) });
            console.log("getUserInfo:", JSON.stringify(userInfo, null, 2));
            const p = userInfo?.profile ?? userInfo?.data ?? userInfo ?? {};
            const rawAvatar = p.avatar || p.avatarUrl || p.avt || "";
            info = {
              id:     String(ownId),
              name:   p.displayName || p.zaloName || p.name || "Tài khoản Zalo",
              phone:  p.phoneNumber || p.phone || p.msisdn || "",
              avatar: rawAvatar.startsWith?.("//") ? `https:${rawAvatar}` : rawAvatar,
              status: "Live",
            };
          }
        } catch (e) {
          console.log("getOwnId/getUserInfo failed:", e.message);
        }
      }

      console.log("INFO FINAL:", info);

      const accountId = uuidv4();
      this.zaloManager.accounts.set(accountId, { api, info, status: "Live" });
      this.zaloManager.emit("account:added", { accountId, info });

      this.io.to(socketId).emit("qr:status", {
        sessionId,
        status: "success",
        message: `Đăng nhập thành công: ${info.name}`,
        accountId,
        info,
      });

      this.sessions.delete(sessionId);
    } catch (err) {
      throw err;
    }
  }

  cancelSession(sessionId) {
    this.sessions.delete(sessionId);
  }
}