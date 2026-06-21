import { Zalo } from "zca-js";
import { LoginQRCallbackEventType } from "zca-js";
import { v4 as uuidv4 } from "uuid";
import sharp from "sharp";
import fs from "fs";

const QR_USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0";

export class QrLoginService {
  constructor(io, zaloManager) {
    this.io = io;
    this.zaloManager = zaloManager;
    this.sessions = new Map();
  }

  async startQrSession(socketId, ownerUid = "") {
    const sessionId = uuidv4();
    this.sessions.set(sessionId, { status: "loading", socketId, ownerUid });
    this.io.to(socketId).emit("qr:status", {
      sessionId, status: "loading", message: "?ang t?o m? QR...",
    });
    this._runQrFlow(sessionId, socketId, ownerUid).catch((err) => {
      console.error("QR flow error:", err);
      this.io.to(socketId).emit("qr:status", {
        sessionId, status: "error", message: err.message || "L?i kh?ng x?c ??nh",
      });
      this.sessions.delete(sessionId);
    });
    return { success: true, sessionId };
  }

  async _runQrFlow(sessionId, socketId, ownerUid = "") {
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
          userAgent: QR_USER_AGENT,
          language: "vi",
        },
        (event) => {
          if (!this.sessions.has(sessionId)) return;
          switch (event.type) {
            case LoginQRCallbackEventType.QRCodeGenerated: {
              const qrData = `data:image/png;base64,${event.data.image}`;
              this.io.to(socketId).emit("qr:image", { sessionId, qrData, type: "base64" });
              this.io.to(socketId).emit("qr:status", {
                sessionId, status: "waiting", message: "Qu?t m? QR b?ng Zalo tr?n ?i?n tho?i",
              });
              this.sessions.set(sessionId, { ...this.sessions.get(sessionId), status: "waiting" });
              break;
            }
            case LoginQRCallbackEventType.QRCodeExpired: {
              this.io.to(socketId).emit("qr:status", {
                sessionId, status: "loading", message: "QR h?t h?n, ?ang t?o m? m?i...",
              });
              event.actions?.retry();
              break;
            }
            case LoginQRCallbackEventType.QRCodeScanned: {
              this.io.to(socketId).emit("qr:status", {
                sessionId, status: "scanned", message: "?? qu?t QR! ?ang x?c nh?n ??ng nh?p...",
              });
              break;
            }
            case LoginQRCallbackEventType.QRCodeDeclined: {
              this.io.to(socketId).emit("qr:status", {
                sessionId, status: "error", message: "??ng nh?p b? t? ch?i tr?n ?i?n tho?i",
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

      let info = { id: sessionId, name: "T?i kho?n Zalo", phone: "", avatar: "", status: "Live" };

      try {
        const accInfo = await api.fetchAccountInfo();
        console.log("fetchAccountInfo:", JSON.stringify(accInfo, null, 2));
        const p = accInfo?.profile ?? accInfo?.data ?? accInfo ?? {};
        if (p.displayName || p.zaloName || p.name) {
          const rawAvatar = p.avatar || p.avatarUrl || p.avt || "";
          info = {
            id:     p.userId || p.uid || p.id || sessionId,
            name:   p.displayName || p.zaloName || p.name || "T?i kho?n Zalo",
            phone:  p.phoneNumber || p.phone || p.msisdn || "",
            avatar: rawAvatar.startsWith?.("//") ? `https:${rawAvatar}` : rawAvatar,
            status: "Live",
          };
        }
      } catch (e) {
        console.log("fetchAccountInfo failed:", e.message);
      }

      if (info.name === "T?i kho?n Zalo") {
        try {
          const ctx = await api.getContext();
          console.log("getContext:", JSON.stringify(ctx, null, 2));
          const p = ctx?.profile ?? ctx?.data ?? ctx ?? {};
          if (p.displayName || p.zaloName || p.name) {
            const rawAvatar = p.avatar || p.avatarUrl || p.avt || "";
            info = {
              id:     p.userId || p.uid || p.id || sessionId,
              name:   p.displayName || p.zaloName || p.name || "T?i kho?n Zalo",
              phone:  p.phoneNumber || p.phone || p.msisdn || "",
              avatar: rawAvatar.startsWith?.("//") ? `https:${rawAvatar}` : rawAvatar,
              status: "Live",
            };
          }
        } catch (e) {
          console.log("getContext failed:", e.message);
        }
      }

      if (info.name === "T?i kho?n Zalo") {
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
              name:   p.displayName || p.zaloName || p.name || "T?i kho?n Zalo",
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

      const loginInfo = this.sessions.get(sessionId)?.loginInfo || {};
      const result = await this.zaloManager.addLiveAccount({
        api,
        info,
        cookie: loginInfo.cookie || [],
        imei: loginInfo.imei || "",
        userAgent: QR_USER_AGENT,
        ownerUid,
      });

      this.io.to(socketId).emit("qr:status", {
        sessionId,
        status: "success",
        message: `??ng nh?p th?nh c?ng: ${info.name}`,
        accountId: result.accountId,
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
