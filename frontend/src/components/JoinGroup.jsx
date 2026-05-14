import React, { useState, useRef } from "react";
import styles from "./MessageByPhone.module.css";
import { useStore } from "../store/useStore";

const API = `${import.meta.env?.VITE_BACKEND_URL || "https://toolzalo.onrender.com"}/api`;

const sleep  = (ms)       => new Promise((r) => setTimeout(r, ms));
const random = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;

function parseLinks(raw) {
  return raw
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && (l.startsWith("http") || l.startsWith("zalo")));
}

function StatusBadge({ status }) {
  const map = {
    pending: { bg: "#e2e8f0", color: "#64748b", label: "Chờ" },
    loading: { bg: "#dbeafe", color: "#1d4ed8", label: "⏳ Đang vào..." },
    success: { bg: "#dcfce7", color: "#15803d", label: "✓ Thành công" },
    exists:  { bg: "#d1fae5", color: "#047857", label: "✓ Đã trong nhóm" },
    error:   { bg: "#fee2e2", color: "#dc2626", label: "✗ Thất bại" },
  };
  const s = map[status];
  if (!s) return null;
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
  const count = parseLinks(raw).length;

  const handleSave = () => { onSave(raw); setRaw(""); onClose(); };

  return (
    <div style={{
      position: "fixed", inset: 0, zIndex: 1000,
      background: "rgba(0,0,0,0.4)", display: "flex", alignItems: "center", justifyContent: "center",
    }}>
      <div style={{
        background: "var(--bg)", border: "1px solid var(--border)", borderRadius: 12,
        width: 520, maxWidth: "95vw", boxShadow: "0 20px 60px rgba(0,0,0,0.25)",
      }}>
        <div style={{
          padding: "13px 18px", borderBottom: "1px solid var(--border)",
          display: "flex", alignItems: "center", justifyContent: "space-between",
        }}>
          <span style={{ fontWeight: 600, fontSize: 14, color: "var(--text)" }}>⚙ Cấu hình tham gia nhóm</span>
          <button onClick={onClose} style={{ background: "none", border: "none", cursor: "pointer", fontSize: 20, color: "var(--text3)", lineHeight: 1 }}>×</button>
        </div>

        <div style={{ padding: 18, display: "flex", flexDirection: "column", gap: 16 }}>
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

          <div>
            <div style={{ fontSize: 12, fontWeight: 500, color: "var(--text2)", marginBottom: 4 }}>
              Link nhóm {count > 0 && <span style={{ color: "#2563eb", fontWeight: 400 }}>({count} link)</span>}
            </div>
            <div style={{ fontSize: 11, color: "var(--text3)", marginBottom: 6 }}>Mỗi dòng một link. VD: https://zalo.me/g/abcxxx</div>
            <textarea
              rows={8} value={raw} onChange={(e) => setRaw(e.target.value)}
              placeholder={"https://zalo.me/g/abcxxx\nhttps://zalo.me/g/defyyy"}
              style={{
                width: "100%", padding: "8px 10px", borderRadius: 7,
                border: "1px solid var(--border)", background: "var(--bg2)",
                color: "var(--text)", fontSize: 12, fontFamily: "monospace",
                resize: "vertical", outline: "none", boxSizing: "border-box",
              }}
            />
          </div>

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
            background: count > 0 ? "#2563eb" : "var(--bg2)",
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
  padding: "9px 12px", textAlign: "left", fontWeight: 500,
  color: "var(--text2)", fontSize: 12,
  borderBottom: "1px solid var(--border)", background: "var(--bg2)", whiteSpace: "nowrap",
};
const TD = { padding: "8px 12px", fontSize: 13, color: "var(--text)", verticalAlign: "middle" };

/* ════════════════════════════════════════════════════
   MAIN COMPONENT
════════════════════════════════════════════════════ */
export function JoinGroup({ socket }) {
  const accounts = useStore((s) => s.accounts);

  /* ── Local account selection ── */
  const [selAccIds, setSelAccIds] = useState([]);
  const allAccSel    = accounts.length > 0 && selAccIds.length === accounts.length;
  const toggleAcc    = (id) => setSelAccIds((p) => p.includes(id) ? p.filter((x) => x !== id) : [...p, id]);
  const toggleAllAcc = ()   => setSelAccIds(allAccSel ? [] : accounts.map((a) => a.accountId));

  const [mode,      setMode]      = useState("all-to-one");
  const [linksRaw,  setLinksRaw]  = useState("");
  const [delayMin,  setDelayMin]  = useState(3);
  const [delayMax,  setDelayMax]  = useState(8);
  const [running,   setRunning]   = useState(false);
  const [taskRows,  setTaskRows]  = useState([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [selIdx,    setSelIdx]    = useState([]);

  const stopRef = useRef(false);

  const links   = parseLinks(linksRaw);
  const accList = accounts.filter((a) => selAccIds.includes(a.accountId));

  const modeError =
    mode === "one-to-one" && accList.length > 0 && links.length > 0 && links.length !== accList.length
      ? `Chế độ 1-1 cần số link (${links.length}) = số tài khoản (${accList.length})`
      : null;

  const canRun = !running && accList.length > 0 && links.length > 0 && !modeError;

  const handleSaveLinks = (raw) => { setLinksRaw(raw); setTaskRows([]); setSelIdx([]); };

  /* ── Link checkbox helpers ── */
  const allSel     = links.length > 0 && selIdx.length === links.length;
  const toggleLink = (i) => setSelIdx((p) => p.includes(i) ? p.filter((x) => x !== i) : [...p, i]);
  const toggleAll  = ()  => setSelIdx(allSel ? [] : links.map((_, i) => i));

  /* ── Build tasks ── */
  function buildTasks() {
    if (mode === "all-to-one") {
      return accList.flatMap((acc) =>
        links.map((link) => ({ accId: acc.accountId, accName: acc.name || acc.accountId, link, status: "pending", message: "" }))
      );
    }
    return accList.map((acc, i) => ({
      accId: acc.accountId, accName: acc.name || acc.accountId,
      link: links[i], status: "pending", message: "",
    }));
  }

  /* ── Run ── */
  async function handleRun() {
    if (!canRun) return;
    stopRef.current = false;
    const tasks = buildTasks();
    setTaskRows(tasks.map((t) => ({ ...t })));
    setRunning(true);

    for (let i = 0; i < tasks.length; i++) {
      if (stopRef.current) break;
      setTaskRows((prev) => prev.map((r, idx) => idx === i ? { ...r, status: "loading" } : r));
      const task = tasks[i];
      try {
        const res  = await fetch(`${API}/groups/join`, {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ accountId: task.accId, link: task.link }),
        });
        const data = await res.json();
        let status = "error", message = data.error || "Thất bại";
        if (data.success)           { status = "success"; message = data.message || "Đã tham gia nhóm"; }
        else if (data.alreadyMember){ status = "exists";  message = "Đã là thành viên"; }
        setTaskRows((prev) => prev.map((r, idx) => idx === i ? { ...r, status, message } : r));
      } catch (err) {
        setTaskRows((prev) => prev.map((r, idx) => idx === i
          ? { ...r, status: "error", message: err.message || "Lỗi kết nối" } : r));
      }
      if (!stopRef.current && i < tasks.length - 1) await sleep(random(delayMin, delayMax) * 1000);
    }
    setRunning(false);
  }

  const handleStop  = () => { stopRef.current = true; };
  const handleClear = () => { setTaskRows([]); setLinksRaw(""); setSelIdx([]); };

  /* ── Aggregate per-link status ── */
  function getLinkStatus(link) {
    const rel = taskRows.filter((r) => r.link === link);
    if (!rel.length) return "pending";
    if (rel.some((r)  => r.status === "loading"))                           return "loading";
    if (rel.every((r) => r.status === "success" || r.status === "exists"))  return "success";
    if (rel.some((r)  => r.status === "error"))                             return "error";
    return "pending";
  }

  function getLinkMessage(link) {
    const rel     = taskRows.filter((r) => r.link === link);
    if (!rel.length) return "";
    if (rel.some((r) => r.status === "loading")) return "Đang xử lý...";
    const ok   = rel.filter((r) => r.status === "success" || r.status === "exists").length;
    const fail = rel.filter((r) => r.status === "error").length;
    const parts = [];
    if (ok)   parts.push(`✓ ${ok} tài khoản`);
    if (fail) parts.push(`✗ ${fail} thất bại`);
    return parts.join("  ");
  }

  const doneCount    = taskRows.filter((r) => ["success", "exists", "error"].includes(r.status)).length;
  const successCount = taskRows.filter((r) => r.status === "success" || r.status === "exists").length;
  const failCount    = taskRows.filter((r) => r.status === "error").length;
  const progressPct  = taskRows.length ? Math.round((doneCount / taskRows.length) * 100) : 0;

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
              ▶ Chạy ({canRun ? (mode === "all-to-one" ? accList.length * links.length : links.length) : 0})
            </button>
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
            <table className={styles.table}>
              <thead>
                <tr>
                  <th style={{ ...TH, width: 36 }}>
                    <input
                      type="checkbox"
                      checked={allAccSel && accounts.length > 0}
                      onChange={toggleAllAcc}
                      disabled={running || accounts.length === 0}
                    />
                  </th>
                  <th style={TH}>Tên</th>
                  <th style={TH}>Số điện thoại</th>
                </tr>
              </thead>
              <tbody>
                {accounts.length === 0 ? (
                  <tr><td colSpan={3} className={styles.emptyCell}>
                    <div className={styles.emptyIcon}>👤</div>
                    <div>Chưa có tài khoản</div>
                  </td></tr>
                ) : accounts.map((a) => (
                  <tr
                    key={a.accountId}
                    className={selAccIds.includes(a.accountId) ? styles.rowSel : ""}
                    onClick={() => !running && toggleAcc(a.accountId)}
                    style={{ cursor: running ? "default" : "pointer", borderBottom: "1px solid var(--border)" }}
                  >
                    <td style={{ ...TD, width: 36 }} onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        checked={selAccIds.includes(a.accountId)}
                        onChange={() => toggleAcc(a.accountId)}
                        disabled={running}
                      />
                    </td>
                    <td style={TD}>
                      <div className={styles.accCell}>
                        {a.avatar
                          ? <img src={a.avatar} alt="" className={styles.avatarSmall} />
                          : <div className={styles.avatarPH}>{a.name?.[0] || "?"}</div>}
                        <span className={styles.accName}>{a.name}</span>
                      </div>
                    </td>
                    <td style={TD}>{a.phone || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* ─── Danh sách link nhóm ─── */}
          <div className={styles.rightSection}>
            <div className={styles.rightSectionTitle}>
              Danh sách link nhóm
              <span className={styles.selCount}>{selIdx.length}/{links.length} đã chọn</span>
              {links.length > 0 && !running && (
                <button onClick={handleClear} style={{
                  marginLeft: 8, padding: "2px 10px", borderRadius: 6, fontSize: 11,
                  border: "1px solid var(--border)", background: "var(--bg)", color: "var(--text3)", cursor: "pointer",
                }}>🗑 Xóa</button>
              )}
            </div>

            {/* Warnings */}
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

            {/* Progress bar */}
            {running && taskRows.length > 0 && (
              <div style={{ padding: "8px 14px", borderBottom: "1px solid var(--border)" }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "var(--text2)", marginBottom: 5 }}>
                  <span>Đang chạy... {doneCount}/{taskRows.length} lượt</span>
                  <span>✓ {successCount} &nbsp; ✗ {failCount}</span>
                </div>
                <div style={{ height: 4, background: "var(--border)", borderRadius: 2, overflow: "hidden" }}>
                  <div style={{ height: "100%", width: `${progressPct}%`, background: "#2563eb", borderRadius: 2, transition: "width 0.4s" }} />
                </div>
              </div>
            )}

            {links.length === 0 && (
              <div style={{ fontSize: 11, color: "var(--text3)", padding: "6px 14px 4px" }}>
                Nhấn "⚙ Cấu hình tham gia nhóm" để thêm link nhóm.
              </div>
            )}

            <div className={styles.friendsTableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th style={{ ...TH, width: 36 }}>
                      <input type="checkbox"
                        checked={allSel && links.length > 0}
                        onChange={toggleAll}
                        disabled={links.length === 0 || running}
                      />
                    </th>
                    <th style={{ ...TH, width: 40 }}>#</th>
                    <th style={TH}>Link nhóm</th>
                    <th style={{ ...TH, width: 150 }}>Trạng thái</th>
                    <th style={TH}>Chi tiết</th>
                  </tr>
                </thead>
                <tbody>
                  {links.length === 0 ? (
                    <tr><td colSpan={5} className={styles.emptyCell}>
                      <div className={styles.emptyIcon}>🚪</div>
                      <div>Trống</div>
                    </td></tr>
                  ) : links.map((link, i) => {
                    const st  = taskRows.length ? getLinkStatus(link)  : "pending";
                    const msg = taskRows.length ? getLinkMessage(link) : "";
                    return (
                      <tr key={i}
                        className={selIdx.includes(i) ? styles.rowSel : ""}
                        style={{
                          borderBottom: "1px solid var(--border)",
                          background: st === "loading" ? "rgba(37,99,235,0.04)" : "transparent",
                          cursor: running ? "default" : "pointer",
                          transition: "background 0.2s",
                        }}
                        onClick={() => !running && toggleLink(i)}
                      >
                        <td style={{ ...TD, width: 36 }} onClick={(e) => e.stopPropagation()}>
                          <input type="checkbox" checked={selIdx.includes(i)}
                            onChange={() => toggleLink(i)} disabled={running} />
                        </td>
                        <td style={{ ...TD, color: "var(--text3)", fontFamily: "monospace", fontSize: 12 }}>{i + 1}</td>
                        <td style={{ ...TD, fontFamily: "monospace", fontSize: 12, maxWidth: 360, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          <a href={link} target="_blank" rel="noreferrer"
                            style={{ color: "#2563eb", textDecoration: "none" }}
                            onClick={(e) => e.stopPropagation()}>
                            {link}
                          </a>
                        </td>
                        <td style={{ ...TD, width: 150 }}><StatusBadge status={st} /></td>
                        <td style={{ ...TD, fontSize: 11, color: "var(--text3)" }}>{msg}</td>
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