import React, { useState, useRef } from "react";
import styles from "./MessageByPhone.module.css";
import { useStore } from "../store/useStore";

const API = `${import.meta.env?.VITE_BACKEND_URL || "https://toolzalo.onrender.com"}/api`;

const sleep  = (ms)       => new Promise((r) => setTimeout(r, ms));
const random = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;

function normalizeLink(raw) {
  const s = raw.trim();
  if (!s) return null;
  if (s.startsWith("https://zalo.me/g/")) return s;
  if (s.startsWith("http://zalo.me/g/"))  return s.replace("http://", "https://");
  if (s.startsWith("zalo.me/g/"))         return `https://${s}`;
  if (/^[a-zA-Z0-9]+$/.test(s))           return `https://zalo.me/g/${s}`;
  return null;
}

function parseLinks(raw) {
  return raw
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map(normalizeLink)
    .filter(Boolean);
}

function StatusBadge({ status }) {
  const map = {
    pending: { bg: "#f1f5f9", color: "#64748b",  label: "Chờ" },
    loading: { bg: "#dbeafe", color: "#1d4ed8",  label: "⏳ Đang vào..." },
    success: { bg: "#dcfce7", color: "#15803d",  label: "✓ Thành công" },
    exists:  { bg: "#d1fae5", color: "#047857",  label: "✓ Đã trong nhóm" },
    error:   { bg: "#fee2e2", color: "#dc2626",  label: "✗ Thất bại" },
    auth:    { bg: "#fef3c7", color: "#92400e",  label: "🔐 Cần đăng nhập" },
    rate:    { bg: "#fce7f3", color: "#9d174d",  label: "🚫 Bị giới hạn" },
    pending_approval: { bg: "#fef9c3", color: "#854d0e",  label: "⏳ Chờ duyệt" },
  };
  const s = map[status] || map.pending;
  return (
    <span style={{
      display: "inline-block", padding: "2px 10px", borderRadius: 12,
      fontSize: 11, fontWeight: 500, background: s.bg, color: s.color, whiteSpace: "nowrap",
    }}>
      {s.label}
    </span>
  );
}

/* ── Config Modal ── */
function ConfigModal({ open, onClose, onSave, delayMin, delayMax, setDelayMin, setDelayMax, mode, setMode, disabled }) {
  const [raw, setRaw] = useState("");
  if (!open) return null;
  const links = parseLinks(raw);
  const count = links.length;

  const handleSave = () => { onSave(raw); setRaw(""); onClose(); };

  return (
    <div style={{
      position: "fixed", inset: 0, zIndex: 1000,
      background: "rgba(0,0,0,0.4)", display: "flex", alignItems: "center", justifyContent: "center",
    }}>
      <div style={{
        background: "var(--bg)", border: "1px solid var(--border)", borderRadius: 12,
        width: 540, maxWidth: "95vw", boxShadow: "0 20px 60px rgba(0,0,0,0.25)",
      }}>
        {/* Header */}
        <div style={{
          padding: "13px 18px", borderBottom: "1px solid var(--border)",
          display: "flex", alignItems: "center", justifyContent: "space-between",
        }}>
          <span style={{ fontWeight: 600, fontSize: 14, color: "var(--text)" }}>⚙ Cấu hình tham gia nhóm</span>
          <button onClick={onClose} style={{ background: "none", border: "none", cursor: "pointer", fontSize: 20, color: "var(--text3)", lineHeight: 1 }}>×</button>
        </div>

        <div style={{ padding: 18, display: "flex", flexDirection: "column", gap: 16 }}>
          {/* Mode */}
          <div>
            <div style={{ fontSize: 12, fontWeight: 500, color: "var(--text2)", marginBottom: 8 }}>Chế độ tham gia</div>
            <div style={{ display: "flex", gap: 8 }}>
              {[
                { val: "all-to-one", label: "🔀 Tất cả acc → nhiều link" },
                { val: "one-to-one", label: "1️⃣  Mỗi acc → 1 link" },
              ].map((m) => (
                <button key={m.val} onClick={() => !disabled && setMode(m.val)} style={{
                  flex: 1, padding: "8px 10px", borderRadius: 7,
                  cursor: disabled ? "not-allowed" : "pointer",
                  border: `1.5px solid ${mode === m.val ? "#3b82f6" : "var(--border)"}`,
                  background: mode === m.val ? "#eff6ff" : "var(--bg2)",
                  color: mode === m.val ? "#2563eb" : "var(--text2)",
                  fontSize: 12, fontWeight: 500, transition: "all 0.15s",
                }}>
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {/* Links */}
          <div>
            <div style={{ fontSize: 12, fontWeight: 500, color: "var(--text2)", marginBottom: 4 }}>
              Link nhóm {count > 0 && <span style={{ color: "#2563eb", fontWeight: 400 }}>({count} link hợp lệ)</span>}
            </div>
            <div style={{ fontSize: 11, color: "var(--text3)", marginBottom: 6 }}>
              Mỗi dòng một link. VD: https://zalo.me/g/abcxxx hoặc chỉ code: abcxxx
            </div>
            <textarea
              rows={8} value={raw} onChange={(e) => setRaw(e.target.value)}
              placeholder={"https://zalo.me/g/abcxxx\nhttps://zalo.me/g/defyyy\nabcxxx"}
              style={{
                width: "100%", padding: "8px 10px", borderRadius: 7,
                border: "1px solid var(--border)", background: "var(--bg2)",
                color: "var(--text)", fontSize: 12, fontFamily: "monospace",
                resize: "vertical", outline: "none", boxSizing: "border-box",
              }}
            />
          </div>

          {/* Delay */}
          <div>
            <div style={{ fontSize: 12, fontWeight: 500, color: "var(--text2)", marginBottom: 8 }}>Delay ngẫu nhiên (giây)</div>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <input type="number" min={1} value={delayMin} disabled={disabled}
                onChange={(e) => setDelayMin(+e.target.value)} style={numInputStyle} />
              <span style={{ color: "var(--text3)" }}>→</span>
              <input type="number" min={1} value={delayMax} disabled={disabled}
                onChange={(e) => setDelayMax(+e.target.value)} style={numInputStyle} />
              <span style={{ fontSize: 11, color: "var(--text3)" }}>giây (random để tránh block)</span>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div style={{
          padding: "12px 18px", borderTop: "1px solid var(--border)",
          display: "flex", justifyContent: "flex-end", gap: 8,
        }}>
          <button onClick={onClose} style={{
            padding: "7px 16px", borderRadius: 7, border: "1px solid var(--border)",
            background: "var(--bg2)", color: "var(--text2)", fontSize: 13, cursor: "pointer",
          }}>Hủy</button>
          <button onClick={handleSave} disabled={count === 0} style={{
            padding: "7px 16px", borderRadius: 7, border: "none",
            background: count > 0 ? "#2563eb" : "#e2e8f0",
            color: count > 0 ? "#fff" : "var(--text3)",
            fontSize: 13, fontWeight: 600, cursor: count > 0 ? "pointer" : "not-allowed",
          }}>
            Lưu {count > 0 ? `(${count} link)` : ""}
          </button>
        </div>
      </div>
    </div>
  );
}

const numInputStyle = {
  width: 64, padding: "6px 8px", borderRadius: 6,
  border: "1px solid var(--border)", background: "var(--bg2)",
  color: "var(--text)", fontSize: 12, outline: "none",
  boxSizing: "border-box", textAlign: "center",
};

const TH = {
  padding: "9px 12px", textAlign: "left", fontWeight: 600,
  color: "#6b7280", fontSize: 11, textTransform: "uppercase",
  letterSpacing: "0.06em",
  borderBottom: "1px solid var(--border)", background: "var(--bg2)",
  whiteSpace: "nowrap", position: "sticky", top: 0,
};
const TD = { padding: "8px 12px", fontSize: 13, color: "var(--text)", verticalAlign: "middle" };

/* ── Hàm tạo nội dung chi tiết cho từng link ── */
function buildDetailText(rows, link) {
  const rel = rows.filter(r => r.link === link);
  if (rel.length === 0) return "";

  const loading   = rel.filter(r => r.status === "loading");
  const success   = rel.filter(r => r.status === "success");
  const exists    = rel.filter(r => r.status === "exists");
  const pendingApproval = rel.filter(r => r.status === "pending_approval");
  const authFail  = rel.filter(r => r.status === "auth");
  const rateFail  = rel.filter(r => r.status === "rate");
  const errFail   = rel.filter(r => r.status === "error");

  if (loading.length > 0) return "Đang xử lý...";

  const parts = [];

  const okTotal = success.length + exists.length;
  if (okTotal > 0) {
    const names = [...success, ...exists].map(r => r.accName).join(", ");
    parts.push({ text: `✓ Tham gia thành công: ${names}`, color: "#15803d" });
  }

  if (pendingApproval.length > 0) {
    const names = pendingApproval.map(r => r.accName).join(", ");
    parts.push({ text: `⏳ Chờ duyệt (nhóm bật duyệt thành viên): ${names}`, color: "#854d0e" });
  }

  if (authFail.length > 0) {
    const names = authFail.map(r => r.accName).join(", ");
    parts.push({ text: `🔐 Cần đăng nhập lại: ${names}`, color: "#92400e" });
  }
  if (rateFail.length > 0) {
    const names = rateFail.map(r => r.accName).join(", ");
    parts.push({ text: `🚫 Bị giới hạn tốc độ: ${names}`, color: "#9d174d" });
  }
  if (errFail.length > 0) {
    // Phân loại lỗi link hỏng vs lỗi khác
    const invalidLink = errFail.filter(r =>
      /invalid|not found|không tồn tại|hết hạn|expired|không hợp lệ/i.test(r.message)
    );
    const otherErr = errFail.filter(r =>
      !/invalid|not found|không tồn tại|hết hạn|expired|không hợp lệ/i.test(r.message)
    );
    if (invalidLink.length > 0) {
      parts.push({ text: `🔗 Link hỏng / hết hạn`, color: "#dc2626" });
    }
    if (otherErr.length > 0) {
      const names = otherErr.map(r => r.accName).join(", ");
      parts.push({ text: `✗ Lỗi: ${names}`, color: "#dc2626" });
    }
  }

  return parts;
}

/* ════════════════════════════════════════════════════
   MAIN COMPONENT
════════════════════════════════════════════════════ */
export function JoinGroup({ socket }) {
  const accounts = useStore((s) => s.accounts);

  const [selAccIds, setSelAccIds] = useState([]);
  const allAccSel    = accounts.length > 0 && selAccIds.length === accounts.length;
  const toggleAcc    = (id) => setSelAccIds((p) => p.includes(id) ? p.filter((x) => x !== id) : [...p, id]);
  const toggleAllAcc = ()   => setSelAccIds(allAccSel ? [] : accounts.map((a) => a.accountId));

  const [mode,      setMode]      = useState("all-to-one");
  const [linksRaw,  setLinksRaw]  = useState("");
  const [delayMin,  setDelayMin]  = useState(3);
  const [delayMax,  setDelayMax]  = useState(8);
  const [running,   setRunning]   = useState(false);
  const [rows,      setRows]      = useState([]); // { accId, accName, link, status, message }
  const [modalOpen, setModalOpen] = useState(false);

  const stopRef = useRef(false);

  const links   = parseLinks(linksRaw);
  const accList = accounts.filter((a) => selAccIds.includes(a.accountId));

  const modeError =
    mode === "one-to-one" && accList.length > 0 && links.length > 0 && links.length !== accList.length
      ? `Chế độ 1-1 cần số link (${links.length}) = số tài khoản (${accList.length})`
      : null;

  const totalTasks = mode === "all-to-one"
    ? accList.length * links.length
    : Math.min(accList.length, links.length);

  const canRun = !running && accList.length > 0 && links.length > 0 && !modeError;

  const handleSaveLinks = (raw) => { setLinksRaw(raw); setRows([]); };

  /* ── Build task list ── */
  function buildTasks() {
    if (mode === "all-to-one") {
      return accList.flatMap((acc) =>
        links.map((link) => ({
          accId:   acc.accountId,
          accName: acc.name || acc.accountId,
          link,
          status:  "pending",
          message: "",
        }))
      );
    }
    return accList.slice(0, links.length).map((acc, i) => ({
      accId:   acc.accountId,
      accName: acc.name || acc.accountId,
      link:    links[i],
      status:  "pending",
      message: "",
    }));
  }

  /* ── Chạy tuần tự từng task ── */
  async function handleRun() {
    if (!canRun) return;
    stopRef.current = false;

    const tasks = buildTasks();
    setRows(tasks.map(t => ({ ...t })));
    setRunning(true);

    for (let i = 0; i < tasks.length; i++) {
      if (stopRef.current) {
        setRows(prev => prev.map((r, idx) => idx >= i ? { ...r, status: "pending", message: "Đã dừng" } : r));
        break;
      }

      setRows(prev => prev.map((r, idx) => idx === i ? { ...r, status: "loading", message: "Đang xử lý..." } : r));

      const task = tasks[i];
      try {
        const controller = new AbortController();
        const fetchTimeout = setTimeout(() => controller.abort(), 60000); // 60s timeout
        const res  = await fetch(`${API}/groups/join`, {
          signal: controller.signal,
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ accountId: task.accId, link: task.link }),
        });
        clearTimeout(fetchTimeout);
        const data = await res.json();

        let status = "error";
        console.log("[JoinGroup] response:", JSON.stringify(data), "httpStatus:", res.status);
        let message = data.error || data.message || "Thất bại";

        const isInvalidLink = /invalid|not found|không tồn tại|hết hạn|expired|không hợp lệ|link.*hỏng|group.*not/i.test(message);

        if (data.success && data.alreadyMember) {
          status  = "exists";
          message = "Đã là thành viên";
        } else if (data.success && (data.pendingApproval || data.waitingApproval || /chờ duyệt|pending|duyệt|approval/i.test(data.message || ""))) {
          status  = "pending_approval";
          message = data.message || "Đã gửi yêu cầu, chờ admin duyệt";
        } else if (data.success) {
          status  = "success";
          message = data.message || "Đã tham gia thành công";
        } else if (data.authError) {
          status  = "auth";
          message = data.error || "Cần đăng nhập lại";
        } else if (res.status === 429) {
          status  = "rate";
          message = data.error || "Bị giới hạn tốc độ";
        } else if (!isInvalidLink) {
          // Không phải link hỏng → khả năng cao là nhóm bật duyệt thành viên
          status  = "pending_approval";
          message = "Chờ duyệt";
        }

        setRows(prev => prev.map((r, idx) => idx === i ? { ...r, status, message } : r));

        if (status === "rate") {
          stopRef.current = true;
          break;
        }

      } catch (err) {
        setRows(prev => prev.map((r, idx) => idx === i
          ? { ...r, status: "error", message: err.name === "AbortError" ? "Timeout (>60s)" : err.message || "Lỗi kết nối" } : r));
      }

      if (!stopRef.current && i < tasks.length - 1) {
        await sleep(random(delayMin, delayMax) * 1000);
      }
    }

    setRunning(false);
  }

  const handleStop  = () => { stopRef.current = true; };
  const handleClear = () => { setRows([]); setLinksRaw(""); };

  // Thống kê
  const doneCount    = rows.filter(r => r.status !== "pending" && r.status !== "loading").length;
  const successCount = rows.filter(r => r.status === "success" || r.status === "exists").length;
  const failCount    = rows.filter(r => r.status === "error" || r.status === "auth" || r.status === "rate").length;
  const progressPct  = rows.length ? Math.round((doneCount / rows.length) * 100) : 0;

  // Group rows theo link
  const linkSummary = links.map(link => {
    const rel = rows.filter(r => r.link === link);
    const loadingCount   = rel.filter(r => r.status === "loading").length;
    const okCount        = rel.filter(r => r.status === "success" || r.status === "exists").length;
    const errorCount     = rel.filter(r => r.status === "error").length;
    const failCnt        = rel.filter(r => r.status === "auth" || r.status === "rate").length;
    const pendingCount   = rel.filter(r => r.status === "pending").length;
    const approvalCount  = rel.filter(r => r.status === "pending_approval").length;

    let aggStatus = "pending";
    if (rel.length === 0 || pendingCount === rel.length) aggStatus = "pending";
    else if (loadingCount > 0) aggStatus = "loading";
    else if (errorCount > 0 && okCount === 0 && approvalCount === 0) aggStatus = "error";
    else if (failCnt > 0 && okCount === 0) aggStatus = "error";
    else if (approvalCount > 0 && okCount === 0) aggStatus = "pending_approval";
    else if (okCount > 0) aggStatus = "success";
    else aggStatus = "pending_approval";

    const detail = buildDetailText(rows, link);

    return { link, aggStatus, detail };
  });

  return (
    <div className={styles.page}>

      {/* ══ Top bar ══ */}
      <div className={styles.header}>
        <div className={styles.headerBtns}>
          <button className={styles.btnConfig} onClick={() => setModalOpen(true)} disabled={running}>
            ⚙ Cấu hình tham gia nhóm
          </button>
          {running ? (
            <button className={styles.btnStop} onClick={handleStop}>⏹ Dừng</button>
          ) : (
            <button className={styles.btnStart} onClick={handleRun} disabled={!canRun}>
              ▶ Chạy ({canRun ? totalTasks : 0} lượt)
            </button>
          )}
          {!running && rows.length > 0 && (
            <button onClick={handleClear} style={{
              padding: "7px 14px", borderRadius: 7, fontSize: 13,
              border: "1px solid var(--border)", background: "var(--bg2)",
              color: "var(--text2)", cursor: "pointer",
            }}>🗑 Xóa kết quả</button>
          )}
        </div>
      </div>

      <ConfigModal
        open={modalOpen} onClose={() => setModalOpen(false)} onSave={handleSaveLinks}
        delayMin={delayMin} delayMax={delayMax} setDelayMin={setDelayMin} setDelayMax={setDelayMax}
        mode={mode} setMode={setMode} disabled={running}
      />

      <div className={styles.body}>
        <div className={styles.rightPanel}>

          {/* ─── Danh sách tài khoản ─── */}
          <div className={styles.rightSection}>
            <div className={styles.rightSectionTitle}>
              Danh sách tài khoản
              <span className={styles.selCount}>{selAccIds.length}/{accounts.length} đã chọn</span>
            </div>

            <div style={{ overflowX: "auto", maxHeight: 220, overflowY: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead>
                  <tr>
                    <th style={{ ...TH, width: 36 }}>
                      <input type="checkbox"
                        checked={allAccSel && accounts.length > 0}
                        onChange={toggleAllAcc}
                        disabled={running || accounts.length === 0}
                        style={{ accentColor: "#3b82f6" }}
                      />
                    </th>
                    <th style={{ ...TH, width: 40 }}>STT</th>
                    <th style={{ ...TH, width: 44 }}>Avatar</th>
                    <th style={TH}>Tên</th>
                    <th style={TH}>Số điện thoại</th>
                    <th style={TH}>Tình trạng</th>
                  </tr>
                </thead>
                <tbody>
                  {accounts.length === 0 ? (
                    <tr><td colSpan={6} className={styles.emptyCell}>
                      <div className={styles.emptyIcon}>👤</div>
                      <div>Chưa có tài khoản</div>
                    </td></tr>
                  ) : accounts.map((a, i) => {
                    const isSel = selAccIds.includes(a.accountId);
                    return (
                      <tr key={a.accountId}
                        onClick={() => !running && toggleAcc(a.accountId)}
                        style={{
                          cursor: running ? "default" : "pointer",
                          background: isSel ? "#eff6ff" : undefined,
                          borderBottom: "1px solid #f3f4f6",
                        }}
                      >
                        <td style={{ ...TD, width: 36 }} onClick={e => e.stopPropagation()}>
                          <input type="checkbox" checked={isSel}
                            onChange={() => toggleAcc(a.accountId)} disabled={running}
                            style={{ accentColor: "#3b82f6" }} />
                        </td>
                        <td style={{ ...TD, color: "#9ca3af", fontSize: 12 }}>{i + 1}</td>
                        <td style={TD}>
                          {a.avatar
                            ? <img src={a.avatar} alt="" style={{ width: 28, height: 28, borderRadius: "50%", objectFit: "cover" }} />
                            : <div style={{
                                width: 28, height: 28, borderRadius: "50%",
                                background: "#dbeafe", border: "1px solid #2563eb55",
                                display: "flex", alignItems: "center", justifyContent: "center",
                                fontSize: 10, fontWeight: 700, color: "#2563eb",
                              }}>{a.name?.[0] || "?"}</div>
                          }
                        </td>
                        <td style={{ ...TD, fontWeight: 500 }}>{a.name || "—"}</td>
                        <td style={{ ...TD, fontFamily: "monospace", fontSize: 11 }}>{a.phone || "—"}</td>
                        <td style={TD}>
                          <span style={{
                            background: "#f0fdf4", color: "#16a34a",
                            border: "1px solid #bbf7d0", borderRadius: 10,
                            padding: "1px 8px", fontSize: 10, fontWeight: 500,
                          }}>
                            {a.status || "Live"}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div style={{
              background: "#f9fafb", borderTop: "1px solid #f3f4f6",
              padding: "6px 12px", fontSize: 11, color: "#9ca3af", display: "flex", gap: 16,
            }}>
              <span>Đã chọn: <b style={{ color: "#2563eb" }}>{selAccIds.length}</b></span>
              <span>Tất cả: <b style={{ color: "#2563eb" }}>{accounts.length}</b></span>
            </div>
          </div>

          {/* ─── Danh sách link nhóm ─── */}
          <div className={styles.rightSection}>
            <div className={styles.rightSectionTitle}>
              Danh sách link nhóm
              <span className={styles.selCount}>{links.length} link</span>
            </div>

            {/* Cảnh báo */}
            {modeError && (
              <div style={{
                margin: "8px 14px 4px", padding: "7px 12px", borderRadius: 7,
                background: "#fffbeb", border: "1px solid #fcd34d", fontSize: 12, color: "#92400e",
              }}>⚠️ {modeError}</div>
            )}
            {accList.length === 0 && links.length > 0 && (
              <div style={{
                margin: "8px 14px 4px", padding: "7px 12px", borderRadius: 7,
                background: "#fffbeb", border: "1px solid #fcd34d", fontSize: 12, color: "#92400e",
              }}>⚠️ Chưa chọn tài khoản nào</div>
            )}
            {links.length === 0 && (
              <div style={{ fontSize: 12, color: "var(--text3)", padding: "8px 14px" }}>
                Nhấn <b>⚙ Cấu hình tham gia nhóm</b> để thêm link nhóm.
              </div>
            )}

            {/* Progress bar */}
            {rows.length > 0 && (
              <div style={{ padding: "8px 14px", borderBottom: "1px solid var(--border)" }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "var(--text2)", marginBottom: 5 }}>
                  <span>{running ? "Đang chạy..." : "Hoàn tất"} — {doneCount}/{rows.length} lượt</span>
                  <span style={{ color: "#16a34a" }}>✓ {successCount}</span>
                  <span style={{ color: "#dc2626" }}>✗ {failCount}</span>
                  <span>{progressPct}%</span>
                </div>
                <div style={{ height: 5, background: "#e5e7eb", borderRadius: 3, overflow: "hidden" }}>
                  <div style={{
                    height: "100%", width: `${progressPct}%`,
                    background: failCount > 0 ? "#f59e0b" : "#2563eb",
                    borderRadius: 3, transition: "width 0.3s",
                  }} />
                </div>
              </div>
            )}

            {/* Bảng link */}
            <div className={styles.friendsTableWrap}>
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead>
                  <tr>
                    <th style={{ ...TH, width: 40 }}>#</th>
                    <th style={TH}>Link nhóm</th>
                    <th style={{ ...TH, width: 140 }}>Trạng thái</th>
                    <th style={TH}>Chi tiết</th>
                  </tr>
                </thead>
                <tbody>
                  {links.length === 0 ? (
                    <tr><td colSpan={4} className={styles.emptyCell}>
                      <div className={styles.emptyIcon}>🚪</div>
                      <div>Trống</div>
                    </td></tr>
                  ) : linkSummary.map((item, i) => {
                    const detailParts = Array.isArray(item.detail) ? item.detail : [];
                    const detailStr   = typeof item.detail === "string" ? item.detail : "";
                    return (
                      <tr key={i} style={{ borderBottom: "1px solid #f3f4f6" }}>
                        <td style={{ ...TD, color: "#9ca3af", fontSize: 12, fontFamily: "monospace" }}>{i + 1}</td>
                        <td style={{ ...TD, fontFamily: "monospace", fontSize: 12, maxWidth: 280, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          <a href={item.link} target="_blank" rel="noreferrer"
                            style={{ color: "#2563eb", textDecoration: "none" }}>
                            {item.link}
                          </a>
                        </td>
                        <td style={{ ...TD, width: 140 }}>
                          <StatusBadge status={item.aggStatus} />
                        </td>
                        <td style={{ ...TD, fontSize: 11 }}>
                          {detailStr && (
                            <span style={{ color: "#6b7280" }}>{detailStr}</span>
                          )}
                          {detailParts.map((p, j) => (
                            <div key={j} style={{ color: p.color, lineHeight: 1.6 }}>{p.text}</div>
                          ))}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

        </div>
      </div>
    </div>
  );
}