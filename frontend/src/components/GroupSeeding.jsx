import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import axios from "axios";
import { API_URL } from "../config/backend";
import { getAuthHeaders } from "../utils/authHeaders";
import { useStore } from "../store/useStore";

const DEFAULT_FORM = {
  sourceGroup: "",
  targetGroup: "",
  includeText: true,
  includeImages: true,
  messageLimit: 10,
  accountLimit: 1,
  delayMin: 3,
  delayMax: 8,
};

function LogLine({ row }) {
  const color = row.type === "error" ? "#b91c1c" : row.type === "success" ? "#047857" : "#334155";
  return (
    <div style={{ padding: "8px 10px", borderBottom: "1px solid #eef2f7", color, fontSize: 12 }}>
      <b style={{ color: "#64748b", marginRight: 8 }}>{row.time}</b>
      {row.message}
    </div>
  );
}

export function GroupSeeding({ socket }) {
  const accounts = useStore((s) => s.accounts);
  const [form, setForm] = useState(DEFAULT_FORM);
  const [selAccIds, setSelAccIds] = useState([]);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(null);
  const [logs, setLogs] = useState([]);
  const logEndRef = useRef(null);

  const liveAccounts = useMemo(
    () => accounts.filter((a) => a.status === "Live" || a.status === "live" || a.api || a.accountId),
    [accounts]
  );

  const addLog = useCallback((message, type = "info") => {
    setLogs((prev) => [...prev, { time: new Date().toLocaleTimeString("vi-VN"), message, type }]);
  }, []);

  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [logs]);

  useEffect(() => {
    const validIds = accounts.map((a) => a.accountId);
    setSelAccIds((prev) => prev.filter((id) => validIds.includes(id)));
  }, [accounts]);

  useEffect(() => {
    if (!socket) return;

    const onProgress = ({ done, total, accountName, sourceSenderName, success, error, imageCount, textLength }) => {
      setProgress({ done, total });
      if (success) {
        const source = sourceSenderName ? `tu ${sourceSenderName} -> ` : "";
        addLog(`[${done}/${total}] ${source}${accountName || "Tai khoan"} da seed ${textLength ? "text" : ""}${imageCount ? ` + ${imageCount} anh` : ""}`, "success");
      } else {
        addLog(`[${done}/${total}] Loi ${accountName || "tai khoan"}: ${error}`, "error");
      }
    };
    const onDone = ({ total, successCount, failCount }) => {
      setRunning(false);
      setProgress(null);
      addLog(`Hoan tat: ${successCount}/${total} thanh cong, ${failCount} loi`, failCount ? "info" : "success");
    };
    const onError = ({ message }) => {
      setRunning(false);
      setProgress(null);
      addLog(message || "Seed group that bai", "error");
    };

    socket.on("seed:progress", onProgress);
    socket.on("seed:done", onDone);
    socket.on("seed:error", onError);
    return () => {
      socket.off("seed:progress", onProgress);
      socket.off("seed:done", onDone);
      socket.off("seed:error", onError);
    };
  }, [socket, addLog]);

  const updateForm = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const toggleAcc = (accountId) => {
    setSelAccIds((prev) => (
      prev.includes(accountId) ? prev.filter((id) => id !== accountId) : [...prev, accountId]
    ));
  };

  const toggleAllAcc = () => {
    setSelAccIds((prev) => (
      prev.length === liveAccounts.length ? [] : liveAccounts.map((a) => a.accountId)
    ));
  };

  const handleStart = async () => {
    if (!selAccIds.length) return addLog("Chua chon tai khoan seeding.", "error");
    if (!form.sourceGroup.trim()) return addLog("Chua nhap group nguon.", "error");
    if (!form.targetGroup.trim()) return addLog("Chua nhap group dich.", "error");
    if (!form.includeText && !form.includeImages) return addLog("Hay bat chuyen tiep tin nhan hoac anh.", "error");

    setRunning(true);
    setProgress(null);
    setLogs([]);
    addLog(`Bat dau seed toi da ${form.messageLimit} tin bang ${Math.min(form.accountLimit, selAccIds.length)} nick...`);

    try {
      const headers = await getAuthHeaders();
      const { data } = await axios.post(`${API_URL}/messages/seed-groups`, {
        ...form,
        accountIds: selAccIds,
        messageLimit: Number(form.messageLimit),
        accountLimit: Number(form.accountLimit),
        delayMin: Number(form.delayMin),
        delayMax: Number(form.delayMax),
      }, { headers });

      setRunning(false);
      setProgress(null);
      if (data?.success) {
        addLog(`Server tra ve: ${data.successCount}/${data.total} thanh cong`, data.failCount ? "info" : "success");
      }
    } catch (err) {
      setRunning(false);
      setProgress(null);
      addLog(err?.response?.data?.error || err.message || "Seed group that bai", "error");
    }
  };

  const pct = progress ? Math.round((progress.done / progress.total) * 100) : 0;

  return (
    <div style={S.page}>
      <div style={S.header}>
        <div>
          <div style={S.title}>Seeding nhom</div>
          <div style={S.sub}>Copy tin nhan tu group nguon sang group dich cua ban</div>
        </div>
        <button style={{ ...S.primaryBtn, opacity: running ? 0.55 : 1 }} disabled={running} onClick={handleStart}>
          {running ? "Dang chay..." : "Bat dau seeding"}
        </button>
      </div>

      <div style={S.grid}>
        <section style={S.panel}>
          <div style={S.sectionTitle}>Tai khoan seeding</div>
          <button style={S.lightBtn} onClick={toggleAllAcc}>
            {selAccIds.length === liveAccounts.length ? "Bo chon tat ca" : "Chon tat ca"}
          </button>
          <div style={S.accountList}>
            {liveAccounts.map((acc) => (
              <label key={acc.accountId} style={S.accountRow}>
                <input type="checkbox" checked={selAccIds.includes(acc.accountId)} onChange={() => toggleAcc(acc.accountId)} />
                <span style={S.accountName}>{acc.name || acc.phone || acc.accountId}</span>
                <span style={S.accountId}>{acc.phone || acc.accountId}</span>
              </label>
            ))}
            {!liveAccounts.length && <div style={S.empty}>Chua co tai khoan.</div>}
          </div>
        </section>

        <section style={S.panel}>
          <div style={S.sectionTitle}>Group nguon va dich</div>
          <label style={S.label}>Link hoac ID group nguon</label>
          <input style={S.input} value={form.sourceGroup} onChange={(e) => updateForm("sourceGroup", e.target.value)} placeholder="https://zalo.me/g/... hoac ID nhom" />
          <label style={S.label}>Link hoac ID group dich</label>
          <input style={S.input} value={form.targetGroup} onChange={(e) => updateForm("targetGroup", e.target.value)} placeholder="https://zalo.me/g/... hoac ID nhom" />

          <div style={S.checks}>
            <label style={S.check}><input type="checkbox" checked={form.includeText} onChange={(e) => updateForm("includeText", e.target.checked)} /> Chuyen tiep tin nhan</label>
            <label style={S.check}><input type="checkbox" checked={form.includeImages} onChange={(e) => updateForm("includeImages", e.target.checked)} /> Chuyen tiep anh</label>
          </div>
        </section>

        <section style={S.panel}>
          <div style={S.sectionTitle}>Cau hinh toc do</div>
          <div style={S.formGrid}>
            <label style={S.label}>So tin can seed<input style={S.input} type="number" min="1" max="200" value={form.messageLimit} onChange={(e) => updateForm("messageLimit", e.target.value)} /></label>
            <label style={S.label}>So nick su dung<input style={S.input} type="number" min="1" max={Math.max(selAccIds.length, 1)} value={form.accountLimit} onChange={(e) => updateForm("accountLimit", e.target.value)} /></label>
            <label style={S.label}>Delay nho nhat (giay)<input style={S.input} type="number" min="0" value={form.delayMin} onChange={(e) => updateForm("delayMin", e.target.value)} /></label>
            <label style={S.label}>Delay lon nhat (giay)<input style={S.input} type="number" min="0" value={form.delayMax} onChange={(e) => updateForm("delayMax", e.target.value)} /></label>
          </div>
          {progress && (
            <div style={S.progressWrap}>
              <div style={{ ...S.progressBar, width: `${pct}%` }} />
              <span style={S.progressText}>{progress.done}/{progress.total}</span>
            </div>
          )}
        </section>

        <section style={S.logPanel}>
          <div style={S.sectionTitle}>Nhat ky</div>
          <div style={S.logs}>
            {logs.length ? logs.map((row, index) => <LogLine key={index} row={row} />) : <div style={S.empty}>Chua co log.</div>}
            <div ref={logEndRef} />
          </div>
        </section>
      </div>
    </div>
  );
}

const S = {
  page: { padding: 14, minHeight: "100%", background: "#f4f8fb", overflowY: "auto" },
  header: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, background: "#fff", border: "1px solid #e2e8f0", borderRadius: 8, padding: 14, marginBottom: 12 },
  title: { fontSize: 18, fontWeight: 900, color: "#0f172a" },
  sub: { fontSize: 12, color: "#64748b", marginTop: 3 },
  grid: { display: "grid", gridTemplateColumns: "minmax(260px, 0.9fr) minmax(320px, 1.2fr)", gap: 12 },
  panel: { background: "#fff", border: "1px solid #e2e8f0", borderRadius: 8, padding: 14 },
  logPanel: { background: "#fff", border: "1px solid #e2e8f0", borderRadius: 8, padding: 14, gridColumn: "1 / -1" },
  sectionTitle: { fontSize: 14, fontWeight: 900, color: "#0f172a", marginBottom: 10 },
  lightBtn: { height: 32, padding: "0 12px", borderRadius: 7, border: "1px solid #cbd5e1", background: "#fff", color: "#334155", fontWeight: 800, cursor: "pointer", marginBottom: 10 },
  primaryBtn: { height: 36, padding: "0 16px", borderRadius: 7, border: 0, background: "#2563eb", color: "#fff", fontWeight: 900, cursor: "pointer" },
  accountList: { display: "flex", flexDirection: "column", gap: 6, maxHeight: 280, overflowY: "auto" },
  accountRow: { display: "grid", gridTemplateColumns: "18px 1fr auto", alignItems: "center", gap: 8, padding: "8px 10px", border: "1px solid #e2e8f0", borderRadius: 7 },
  accountName: { fontSize: 13, fontWeight: 800, color: "#0f172a", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  accountId: { fontSize: 11, color: "#64748b", fontFamily: "monospace" },
  label: { display: "flex", flexDirection: "column", gap: 6, fontSize: 12, fontWeight: 800, color: "#475569", marginTop: 10 },
  input: { height: 36, border: "1px solid #cbd5e1", borderRadius: 7, padding: "0 10px", fontSize: 13, outline: "none" },
  checks: { display: "flex", flexWrap: "wrap", gap: 12, marginTop: 14 },
  check: { display: "inline-flex", alignItems: "center", gap: 7, fontSize: 13, fontWeight: 800, color: "#334155" },
  formGrid: { display: "grid", gridTemplateColumns: "repeat(2, minmax(140px, 1fr))", gap: 10 },
  progressWrap: { position: "relative", height: 24, background: "#e2e8f0", borderRadius: 7, overflow: "hidden", marginTop: 14 },
  progressBar: { height: "100%", background: "#22c55e", transition: "width 0.2s ease" },
  progressText: { position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, fontWeight: 900, color: "#0f172a" },
  logs: { border: "1px solid #e2e8f0", borderRadius: 7, minHeight: 160, maxHeight: 260, overflowY: "auto" },
  empty: { color: "#94a3b8", fontSize: 13, padding: 10 },
};
