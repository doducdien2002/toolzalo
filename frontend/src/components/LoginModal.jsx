import React, { useState, useEffect } from "react";
import axios from "axios";
import { doc, setDoc } from "firebase/firestore";
import { db } from "../firebase";
import styles from "./LoginModal.module.css";

const API = `${import.meta.env.VITE_BACKEND_URL || "https://toolzalo.onrender.com"}/api`;

// Định dạng cột hỗ trợ
const COLUMN_OPTIONS = ["Phone", "Password", "Imei", "UserAgent", "Proxy", "(bỏ qua)"];
const DEFAULT_COLUMNS = ["Phone", "Password", "(bỏ qua)", "(bỏ qua)", "(bỏ qua)", "(bỏ qua)"];
const SEPARATOR = "|";

function parseLines(raw, columns) {
  return raw
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const parts = line.split(SEPARATOR).map((p) => p.trim());
      const obj = {};
      columns.forEach((col, i) => {
        if (col !== "(bỏ qua)") obj[col.toLowerCase()] = parts[i] ?? "";
      });
      return obj;
    });
}

export function LoginModal({
  onClose,
  onSuccess,
  socket,
  initialStep = "choose",
  targetAccount = null,
  uid,
}) {
  const [step, setStep] = useState(initialStep);
  const [form, setForm] = useState({ cookie: "", imei: "", userAgent: "" });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const [qrData, setQrData] = useState(null);
  const [qrStatus, setQrStatus] = useState("");
  const [qrPhase, setQrPhase] = useState("idle");
  const [sessionId, setSessionId] = useState(null);

  // ── Phone/Password bulk state ──
  const [bulkRaw, setBulkRaw] = useState("");
  const [bulkColumns, setBulkColumns] = useState(DEFAULT_COLUMNS);
  const [bulkResults, setBulkResults] = useState([]); // [{ phone, status, message }]
  const [bulkRunning, setBulkRunning] = useState(false);
  const [bulkDone, setBulkDone] = useState(false);

  const parsedAccounts = parseLines(bulkRaw, bulkColumns);
  const bulkCount = parsedAccounts.length;

  useEffect(() => {
    if (initialStep === "qr" && qrPhase === "idle") handleStartQr();
    // eslint-disable-next-line
  }, []);

  useEffect(() => {
    if (!socket || step !== "qr") return;
    const onQrImage = ({ qrData: data, type }) => {
      setQrData(
        type === "url"
          ? data
          : data.startsWith("data:")
          ? data
          : `data:image/png;base64,${data}`
      );
    };
    const onQrStatus = async ({
      status, message, accountId, info, cookie, imei, userAgent,
    }) => {
      setQrPhase(status);
      setQrStatus(message);
      if (status === "success") {
        if (uid && accountId) {
          try {
            await setDoc(doc(db, "users", uid, "zaloAccounts", accountId), {
              cookie: cookie || "",
              imei: imei || "",
              userAgent: userAgent || "",
              name: info?.name || "",
              phone: info?.phone || "",
              addedAt: new Date().toISOString(),
            });
          } catch (err) {
            console.error("Lưu Firestore lỗi:", err.message);
          }
        }
        setTimeout(() => {
          onSuccess && onSuccess({ accountId, info });
          onClose();
        }, 1200);
      }
    };
    socket.on("qr:image", onQrImage);
    socket.on("qr:status", onQrStatus);
    return () => {
      socket.off("qr:image", onQrImage);
      socket.off("qr:status", onQrStatus);
    };
  },  [socket, step, uid, onClose, onSuccess]);

  // ── Cookie login ──
  const handleCookieLogin = async () => {
    if (!form.cookie.trim()) return setError("Vui lòng nhập cookie");
    setLoading(true);
    setError("");
    try {
      const { data } = await axios.post(`${API}/accounts/add`, form);
      if (data.success) {
        if (uid && data.accountId) {
          try {
            await setDoc(doc(db, "users", uid, "zaloAccounts", data.accountId), {
              cookie: form.cookie || "",
              imei: form.imei || "",
              userAgent: form.userAgent || "",
              name: data.info?.name || "",
              phone: data.info?.phone || "",
              addedAt: new Date().toISOString(),
            });
          } catch (err) {
            console.error("Lưu Firestore lỗi:", err.message);
          }
        }
        onSuccess && onSuccess(data);
        onClose();
      } else {
        setError(data.error || "Đăng nhập thất bại");
      }
    } catch (e) {
      setError(e.message);
    }
    setLoading(false);
  };

  // ── QR login ──
  const handleStartQr = async () => {
    if (!socket?.id) return setError("Chưa kết nối socket");
    setQrPhase("loading");
    setQrStatus("Đang khởi tạo...");
    setQrData(null);
    try {
      const { data } = await axios.post(`${API}/qr/start`, { socketId: socket.id });
      if (data.success) {
        setSessionId(data.sessionId);
      } else {
        setQrPhase("error");
        setQrStatus(data.error || "Lỗi tạo QR");
      }
    } catch (e) {
      setQrPhase("error");
      setQrStatus(e.message);
    }
  };

  const handleCancelQr = async () => {
    if (sessionId) await axios.post(`${API}/qr/cancel`, { sessionId }).catch(() => {});
    setQrPhase("idle");
    setQrData(null);
    setQrStatus("");
    setSessionId(null);
  };

  // ── Phone/Password bulk login ──
  const handleBulkLogin = async () => {
    if (!parsedAccounts.length) return;
    setBulkRunning(true);
    setBulkDone(false);
    setBulkResults([]);

    const results = [];

    for (const acc of parsedAccounts) {
      const { phone, password, imei, useragent, proxy } = acc;
      // Thêm placeholder ngay để UI cập nhật
      setBulkResults((prev) => [
        ...prev,
        { phone, status: "loading", message: "Đang đăng nhập..." },
      ]);

      try {
        const { data } = await axios.post(`${API}/accounts/login-password`, {
          phone,
          password,
          imei: imei || undefined,
          userAgent: useragent || undefined,
          proxy: proxy || undefined,
        });

        const ok = data.success;
        const result = {
          phone,
          status: ok ? "success" : "error",
          message: ok ? `✔ ${data.info?.name || "Thành công"}` : `✖ ${data.error || "Thất bại"}`,
          accountId: data.accountId,
          info: data.info,
          cookie: data.cookie,
          imei: data.imei,
          userAgent: data.userAgent,
        };

        if (ok && uid && data.accountId) {
          try {
            await setDoc(doc(db, "users", uid, "zaloAccounts", data.accountId), {
              cookie: data.cookie || "",
              imei: data.imei || "",
              userAgent: data.userAgent || "",
              name: data.info?.name || "",
              phone: data.info?.phone || phone,
              addedAt: new Date().toISOString(),
            });
          } catch (err) {
            console.error("Lưu Firestore lỗi:", err.message);
          }
        }

        results.push(result);
        setBulkResults((prev) =>
          prev.map((r) => (r.phone === phone && r.status === "loading" ? result : r))
        );
      } catch (e) {
        const result = { phone, status: "error", message: `✖ ${e.message}` };
        results.push(result);
        setBulkResults((prev) =>
          prev.map((r) => (r.phone === phone && r.status === "loading" ? result : r))
        );
      }
    }

    setBulkRunning(false);
    setBulkDone(true);

    const successCount = results.filter((r) => r.status === "success").length;
    if (successCount > 0) onSuccess && onSuccess({ count: successCount });
  };

  // const handleBulkClose = () => {
  //   if (bulkDone) onClose();
  //   else onClose();
  // };

  const resetBulk = () => {
    setBulkResults([]);
    setBulkDone(false);
    setBulkRunning(false);
  };

  // ── Render ──
  return (
    <div
      className={styles.overlay}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className={styles.modal}>
        <div className={styles.header}>
          <div className={styles.headerTitle}>
            <span>⚡</span>
            Thêm tài khoản Zalo
          </div>
          <button className={styles.closeBtn} onClick={onClose}>
            ✕
          </button>
        </div>

        {/* ── CHOOSE ── */}
        {step === "choose" && (
          <div className={styles.chooseWrap}>
            <p className={styles.chooseHint}>Chọn phương thức đăng nhập:</p>
            <div className={styles.methodCards}>
              <button
                className={styles.methodCard}
                onClick={() => setStep("cookie")}
              >
                <span className={styles.methodIcon}>🍪</span>
                <div className={styles.methodInfo}>
                  <div className={styles.methodName}>Cookie / IMEI</div>
                  <div className={styles.methodDesc}>
                    Dán cookie từ trình duyệt. Nhanh và ổn định.
                  </div>
                </div>
                <span className={styles.methodArrow}>›</span>
              </button>

              <button
                className={styles.methodCard}
                onClick={() => {
                  setStep("qr");
                  handleStartQr();
                }}
              >
                <span className={styles.methodIcon}>📱</span>
                <div className={styles.methodInfo}>
                  <div className={styles.methodName}>Quét mã QR</div>
                  <div className={styles.methodDesc}>
                    Mở Zalo trên điện thoại và quét mã QR.
                  </div>
                </div>
                <span className={styles.methodArrow}>›</span>
              </button>

              {/* NEW: Phone + Password */}
              <button
                className={styles.methodCard}
                onClick={() => {
                  resetBulk();
                  setStep("phone");
                }}
              >
                <span className={styles.methodIcon}>🔑</span>
                <div className={styles.methodInfo}>
                  <div className={styles.methodName}>Số điện thoại + Mật khẩu</div>
                  <div className={styles.methodDesc}>
                    Nhập danh sách tài khoản hàng loạt theo định dạng.
                  </div>
                </div>
                <span className={styles.methodArrow}>›</span>
              </button>
            </div>
          </div>
        )}

        {/* ── COOKIE ── */}
        {step === "cookie" && (
          <div className={styles.formWrap}>
            <button
              className={styles.backBtn}
              onClick={() => {
                setStep("choose");
                setError("");
              }}
            >
              ← Quay lại
            </button>
            <div className={styles.formField}>
              <label>
                Cookie Zalo <span className={styles.required}>*</span>
              </label>
              <textarea
                rows={4}
                placeholder={`Dán cookie vào đây...\nLấy từ: Zalo.me → F12 → Application → Cookies → Copy All`}
                value={form.cookie}
                onChange={(e) => setForm({ ...form, cookie: e.target.value })}
              />
            </div>
            <div className={styles.formRow2}>
              <div className={styles.formField}>
                <label>
                  IMEI <span className={styles.optional}>(tùy chọn)</span>
                </label>
                <input
                  placeholder="Device IMEI"
                  value={form.imei}
                  onChange={(e) => setForm({ ...form, imei: e.target.value })}
                />
              </div>
              <div className={styles.formField}>
                <label>
                  User Agent <span className={styles.optional}>(tùy chọn)</span>
                </label>
                <input
                  placeholder="Mozilla/5.0..."
                  value={form.userAgent}
                  onChange={(e) =>
                    setForm({ ...form, userAgent: e.target.value })
                  }
                />
              </div>
            </div>
            {error && <div className={styles.errMsg}>⚠ {error}</div>}
            <div className={styles.formActions}>
              <button className="btn btn-ghost" onClick={onClose}>
                Hủy
              </button>
              <button
                className="btn btn-primary"
                onClick={handleCookieLogin}
                disabled={loading}
              >
                {loading ? "⏳ Đang đăng nhập..." : "🔐 Đăng nhập"}
              </button>
            </div>
          </div>
        )}

        {/* ── QR ── */}
        {step === "qr" && (
          <div className={styles.qrWrap}>
            <button
              className={styles.backBtn}
              onClick={() => {
                handleCancelQr();
                setStep("choose");
              }}
            >
              ← Quay lại
            </button>
            <div className={styles.qrBox}>
              {qrPhase === "loading" && (
                <div className={styles.qrPlaceholder}>
                  <div className={styles.qrSpinner} />
                  <span>Đang tạo mã QR...</span>
                </div>
              )}
              {qrData && qrPhase === "waiting" && (
                <div className={styles.qrImgWrap}>
                  <img src={qrData} alt="QR Code" className={styles.qrImg} />
                  <div className={styles.qrCorner} data-pos="tl" />
                  <div className={styles.qrCorner} data-pos="tr" />
                  <div className={styles.qrCorner} data-pos="bl" />
                  <div className={styles.qrCorner} data-pos="br" />
                </div>
              )}
              {qrPhase === "scanned" && (
                <div className={styles.qrScanned}>
                  <div className={styles.qrCheckmark}>✓</div>
                </div>
              )}
              {qrPhase === "success" && (
                <div className={styles.qrSuccess}>
                  <div className={styles.qrSuccessIcon}>🎉</div>
                </div>
              )}
              {qrPhase === "error" && (
                <div className={styles.qrError}>
                  <div>❌</div>
                  <span>{qrStatus}</span>
                  <button className="btn btn-primary btn-sm" onClick={handleStartQr}>
                    Thử lại
                  </button>
                </div>
              )}
              {qrPhase === "idle" && (
                <div className={styles.qrPlaceholder}>
                  <button className="btn btn-primary" onClick={handleStartQr}>
                    📱 Tạo mã QR
                  </button>
                </div>
              )}
            </div>
            <div
              className={`${styles.qrStatusText} ${styles[`qrPhase_${qrPhase}`]}`}
            >
              {qrPhase === "waiting" && <span className={styles.qrPulse} />}
              {qrStatus || "Mở Zalo trên điện thoại để quét mã QR"}
            </div>
            <div className={styles.qrSteps}>
              <div className={styles.qrStep}>
                <span className={styles.qrStepNum}>1</span>Mở Zalo trên điện thoại
              </div>
              <div className={styles.qrStep}>
                <span className={styles.qrStepNum}>2</span>Nhấn biểu tượng QR Scanner
              </div>
              <div className={styles.qrStep}>
                <span className={styles.qrStepNum}>3</span>Quét mã QR ở trên
              </div>
            </div>
            {qrPhase === "waiting" && (
              <div className={styles.qrRefresh}>
                <button
                  className="btn btn-ghost btn-sm"
                  onClick={() => {
                    handleCancelQr();
                    setTimeout(handleStartQr, 300);
                  }}
                >
                  🔄 Làm mới QR
                </button>
              </div>
            )}
          </div>
        )}

        {/* ── PHONE + PASSWORD (BULK) ── */}
        {step === "phone" && (
          <div className={styles.formWrap}>
            <button
              className={styles.backBtn}
              onClick={() => {
                setStep("choose");
                setError("");
                resetBulk();
              }}
            >
              ← Quay lại
            </button>

            <div className={styles.formField}>
              <label>
                Nhập danh sách tài khoản{" "}
                <span className={styles.countBadgeLabel}>({bulkCount})</span>
              </label>
              <textarea
                rows={8}
                className={styles.bulkTextarea}
                placeholder={
                  "Mỗi dòng một tài khoản, phân cách bằng  |  theo định dạng đã chọn\n" +
                  "Ví dụ:\n" +
                  "0901234567 | MatKhau123\n" +
                  "0912345678 | Password456"
                }
                value={bulkRaw}
                onChange={(e) => {
                  setBulkRaw(e.target.value);
                  resetBulk();
                }}
                disabled={bulkRunning}
                spellCheck={false}
              />
            </div>

            {/* Column mapper */}
            <div className={styles.colMapWrap}>
              <span className={styles.colMapLabel}>Định dạng nhập:</span>
              {bulkColumns.map((col, idx) => (
                <React.Fragment key={idx}>
                  <select
                    className={styles.colSelect}
                    value={col}
                    onChange={(e) => {
                      const next = [...bulkColumns];
                      next[idx] = e.target.value;
                      setBulkColumns(next);
                      resetBulk();
                    }}
                    disabled={bulkRunning}
                  >
                    {COLUMN_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                  {idx < bulkColumns.length - 1 && (
                    <span className={styles.colSep}>|</span>
                  )}
                </React.Fragment>
              ))}
            </div>

            {/* Kết quả bulk */}
            {bulkResults.length > 0 && (
              <div className={styles.bulkResultWrap}>
                {bulkResults.map((r, i) => (
                  <div
                    key={i}
                    className={`${styles.bulkResultRow} ${
                      r.status === "success"
                        ? styles.bulkSuccess
                        : r.status === "error"
                        ? styles.bulkError
                        : styles.bulkLoading
                    }`}
                  >
                    <span className={styles.bulkPhone}>{r.phone}</span>
                    <span className={styles.bulkMsg}>{r.message}</span>
                  </div>
                ))}
              </div>
            )}

            {bulkDone && (
              <div className={styles.bulkSummary}>
                ✅ Hoàn tất:{" "}
                <b>{bulkResults.filter((r) => r.status === "success").length}</b> thành công,{" "}
                <b>{bulkResults.filter((r) => r.status === "error").length}</b> thất bại
              </div>
            )}

            {error && <div className={styles.errMsg}>⚠ {error}</div>}

            <div className={styles.formActions}>
              <button className="btn btn-ghost" onClick={onClose}>
                {bulkDone ? "Đóng" : "Hủy"}
              </button>
              {!bulkDone ? (
                <button
                  className="btn btn-primary"
                  onClick={handleBulkLogin}
                  disabled={bulkRunning || bulkCount === 0}
                >
                  {bulkRunning
                    ? `⏳ Đang xử lý... (${bulkResults.filter(r=>r.status!=="loading").length}/${bulkCount})`
                    : `🔐 Đăng nhập ${bulkCount > 0 ? `(${bulkCount})` : ""}`}
                </button>
              ) : (
                <button
                  className="btn btn-ghost"
                  onClick={resetBulk}
                >
                  🔄 Nhập lại
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}