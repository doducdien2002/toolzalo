import React, { useState, useRef } from "react";
import { useStore } from "../store/useStore";

const API = `${import.meta.env?.VITE_BACKEND_URL || "https://toolzalo.onrender.com"}/api`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const random = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;

function normalizeLink(raw) {
  const s = raw.trim();
  if (!s) return null;
  if (s.startsWith("https://zalo.me/g/")) return s;
  if (s.startsWith("http://zalo.me/g/")) return s.replace("http://", "https://");
  if (s.startsWith("zalo.me/g/")) return `https://${s}`;
  if (/^[a-zA-Z0-9]+$/.test(s)) return `https://zalo.me/g/${s}`;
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

const statusMap = {
  pending: { bg: "#f1f5f9", color: "#64748b", border: "#e2e8f0", label: "Chờ" },
  loading: { bg: "#eff6ff", color: "#1d4ed8", border: "#bfdbfe", label: "Đang vào..." },
  success: { bg: "#ecfdf5", color: "#047857", border: "#a7f3d0", label: "Thành công" },
  exists: { bg: "#ecfdf5", color: "#047857", border: "#a7f3d0", label: "Đã trong nhóm" },
  error: { bg: "#fef2f2", color: "#dc2626", border: "#fecaca", label: "Thất bại" },
  auth: { bg: "#fffbeb", color: "#92400e", border: "#fde68a", label: "Cần đăng nhập" },
  rate: { bg: "#fdf2f8", color: "#9d174d", border: "#fbcfe8", label: "Bị giới hạn" },
  pending_approval: { bg: "#fefce8", color: "#854d0e", border: "#fde68a", label: "Chờ duyệt" },
};

function StatusBadge({ status }) {
  const s = statusMap[status] || statusMap.pending;
  return (
    <span style={{
      display: "inline-flex",
      alignItems: "center",
      justifyContent: "center",
      minHeight: 24,
      padding: "0 10px",
      borderRadius: 999,
      border: `1px solid ${s.border}`,
      background: s.bg,
      color: s.color,
      fontSize: 11,
      fontWeight: 700,
      whiteSpace: "nowrap",
    }}>
      {s.label}
    </span>
  );
}

const S = {
  page: {
    minHeight: "100%",
    padding: 14,
    background: "#e6f7ff",
    color: "var(--text,#0f172a)",
  },
  header: {
    position: "sticky",
    top: 0,
    zIndex: 20,
    marginBottom: 12,
    padding: 12,
    border: "1px solid #e5e7eb",
    borderRadius: 10,
    background: "rgba(255,255,255,0.92)",
    boxShadow: "0 8px 24px rgba(15,23,42,0.06)",
    backdropFilter: "blur(10px)",
  },
  headerBtns: {
    display: "flex",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 8,
    flexWrap: "wrap",
  },
  btnBase: {
    height: 34,
    padding: "0 14px",
    borderRadius: 8,
    fontSize: 13,
    fontWeight: 800,
    cursor: "pointer",
    border: "1px solid transparent",
  },
  btnConfig: {
    background: "#fff",
    color: "#334155",
    border: "1px solid #dbe3ef",
  },
  btnStart: {
    background: "#2563eb",
    color: "#fff",
    boxShadow: "0 8px 18px rgba(37,99,235,0.22)",
  },
  btnStop: {
    background: "#dc2626",
    color: "#fff",
    boxShadow: "0 8px 18px rgba(220,38,38,0.2)",
  },
  btnGhost: {
    background: "#fff",
    color: "#475569",
    border: "1px solid #dbe3ef",
  },
  panelGrid: {
    display: "grid",
    gridTemplateColumns: "minmax(360px, 0.9fr) minmax(520px, 1.3fr)",
    gap: 12,
    alignItems: "start",
  },
  section: {
    overflow: "hidden",
    background: "#fff",
    border: "1px solid #e5e7eb",
    borderRadius: 10,
    boxShadow: "0 10px 28px rgba(15,23,42,0.06)",
  },
  sectionTitle: {
    minHeight: 42,
    padding: "0 14px",
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    fontSize: 13,
    fontWeight: 800,
    color: "#0f172a",
    background: "linear-gradient(180deg,#fff,#f8fafc)",
    borderBottom: "1px solid #e5e7eb",
  },
  countPill: {
    display: "inline-flex",
    alignItems: "center",
    height: 22,
    padding: "0 9px",
    borderRadius: 999,
    background: "#eff6ff",
    color: "#2563eb",
    fontSize: 11,
    fontWeight: 800,
    whiteSpace: "nowrap",
  },
  tableWrap: {
    overflowX: "auto",
    overflowY: "auto",
  },
  linkTableWrap: {
    maxHeight: "calc(100vh - 260px)",
    overflow: "auto",
  },
  table: {
    width: "100%",
    borderCollapse: "separate",
    borderSpacing: 0,
  },
  th: {
    position: "sticky",
    top: 0,
    zIndex: 1,
    padding: "10px 12px",
    textAlign: "left",
    fontWeight: 800,
    color: "#64748b",
    fontSize: 11,
    textTransform: "uppercase",
    letterSpacing: "0.04em",
    borderBottom: "1px solid #e5e7eb",
    background: "#f8fafc",
    whiteSpace: "nowrap",
  },
  td: {
    padding: "9px 12px",
    fontSize: 13,
    color: "#0f172a",
    verticalAlign: "middle",
    borderBottom: "1px solid #f1f5f9",
  },
  emptyCell: {
    padding: "38px 12px",
    textAlign: "center",
    color: "#94a3b8",
    fontSize: 13,
  },
  emptyIcon: {
    width: 42,
    height: 42,
    margin: "0 auto 8px",
    display: "grid",
    placeItems: "center",
    borderRadius: 10,
    background: "#f1f5f9",
    fontSize: 20,
  },
  footerStats: {
    background: "#f8fafc",
    borderTop: "1px solid #eef2f7",
    padding: "7px 12px",
    fontSize: 11,
    color: "#94a3b8",
    display: "flex",
    gap: 16,
  },
  warning: {
    margin: "8px 14px 4px",
    padding: "8px 12px",
    borderRadius: 8,
    background: "#fffbeb",
    border: "1px solid #fcd34d",
    fontSize: 12,
    color: "#92400e",
    fontWeight: 600,
  },
  progressBox: {
    padding: "10px 14px",
    borderBottom: "1px solid #e5e7eb",
    background: "#fff",
  },
  progressMeta: {
    display: "grid",
    gridTemplateColumns: "1fr auto auto auto",
    gap: 12,
    alignItems: "center",
    fontSize: 11,
    color: "#64748b",
    marginBottom: 7,
  },
  progressTrack: {
    height: 6,
    background: "#e5e7eb",
    borderRadius: 999,
    overflow: "hidden",
  },
  modalOverlay: {
    position: "fixed",
    inset: 0,
    zIndex: 1000,
    background: "rgba(15,23,42,0.46)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    padding: 16,
  },
  modal: {
    width: 560,
    maxWidth: "100%",
    background: "#fff",
    border: "1px solid #e5e7eb",
    borderRadius: 12,
    boxShadow: "0 24px 70px rgba(15,23,42,0.28)",
    overflow: "hidden",
  },
  modalHead: {
    padding: "14px 18px",
    borderBottom: "1px solid #e5e7eb",
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    background: "#f8fafc",
  },
  modalTitle: {
    fontWeight: 900,
    fontSize: 14,
    color: "#0f172a",
  },
  modalClose: {
    width: 30,
    height: 30,
    border: "1px solid #e5e7eb",
    borderRadius: 8,
    background: "#fff",
    cursor: "pointer",
    fontSize: 18,
    color: "#64748b",
  },
  modalBody: {
    padding: 18,
    display: "flex",
    flexDirection: "column",
    gap: 16,
  },
  label: {
    fontSize: 12,
    fontWeight: 800,
    color: "#475569",
    marginBottom: 7,
  },
  hint: {
    fontSize: 11,
    color: "#94a3b8",
    marginBottom: 7,
  },
  textarea: {
    width: "100%",
    padding: "10px 11px",
    borderRadius: 8,
    border: "1px solid #dbe3ef",
    background: "#f8fafc",
    color: "#0f172a",
    fontSize: 12,
    fontFamily: "monospace",
    resize: "vertical",
    outline: "none",
    boxSizing: "border-box",
  },
  numInput: {
    width: 70,
    padding: "7px 8px",
    borderRadius: 8,
    border: "1px solid #dbe3ef",
    background: "#f8fafc",
    color: "#0f172a",
    fontSize: 12,
    outline: "none",
    boxSizing: "border-box",
    textAlign: "center",
  },
  modalFooter: {
    padding: "13px 18px",
    borderTop: "1px solid #e5e7eb",
    display: "flex",
    justifyContent: "flex-end",
    gap: 8,
    background: "#f8fafc",
  },
};

function ConfigModal({
  open,
  onClose,
  onSave,
  delayMin,
  delayMax,
  setDelayMin,
  setDelayMax,
  mode,
  setMode,
  disabled,
}) {
  const [raw, setRaw] = useState("");
  if (!open) return null;

  const links = parseLinks(raw);
  const count = links.length;

  const handleSave = () => {
    onSave(raw);
    setRaw("");
    onClose();
  };

  return (
    <div style={S.modalOverlay} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div style={S.modal}>
        <div style={S.modalHead}>
          <div>
            <div style={S.modalTitle}>Cấu hình tham gia nhóm</div>
            <div style={{ fontSize: 11, color: "#64748b", marginTop: 2 }}>
              Chọn chế độ, nhập link nhóm và delay giữa mỗi lượt.
            </div>
          </div>
          <button onClick={onClose} style={S.modalClose}>×</button>
        </div>

        <div style={S.modalBody}>
          <div>
            <div style={S.label}>Chế độ tham gia</div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              {[
                { val: "all-to-one", label: "Tất cả acc → nhiều link" },
                { val: "one-to-one", label: "Mỗi acc → 1 link" },
              ].map((m) => {
                const active = mode === m.val;
                return (
                  <button
                    key={m.val}
                    onClick={() => !disabled && setMode(m.val)}
                    disabled={disabled}
                    style={{
                      padding: "10px 12px",
                      borderRadius: 8,
                      cursor: disabled ? "not-allowed" : "pointer",
                      border: `1.5px solid ${active ? "#2563eb" : "#dbe3ef"}`,
                      background: active ? "#eff6ff" : "#fff",
                      color: active ? "#1d4ed8" : "#475569",
                      fontSize: 12,
                      fontWeight: 800,
                    }}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div style={S.label}>
              Link nhóm{" "}
              {count > 0 && <span style={{ color: "#2563eb", fontWeight: 800 }}>({count} link hợp lệ)</span>}
            </div>
            <div style={S.hint}>Mỗi dòng một link. Có thể nhập full link hoặc chỉ mã nhóm.</div>
            <textarea
              rows={8}
              value={raw}
              onChange={(e) => setRaw(e.target.value)}
              placeholder={"https://zalo.me/g/abcxxx\nhttps://zalo.me/g/defyyy\nabcxxx"}
              style={S.textarea}
            />
          </div>

          <div>
            <div style={S.label}>Delay ngẫu nhiên</div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <input
                type="number"
                min={1}
                value={delayMin}
                disabled={disabled}
                onChange={(e) => setDelayMin(+e.target.value)}
                style={S.numInput}
              />
              <span style={{ color: "#94a3b8" }}>→</span>
              <input
                type="number"
                min={1}
                value={delayMax}
                disabled={disabled}
                onChange={(e) => setDelayMax(+e.target.value)}
                style={S.numInput}
              />
              <span style={{ fontSize: 11, color: "#94a3b8" }}>giây, random để tránh bị giới hạn</span>
            </div>
          </div>
        </div>

        <div style={S.modalFooter}>
          <button onClick={onClose} style={{ ...S.btnBase, ...S.btnGhost }}>Hủy</button>
          <button
            onClick={handleSave}
            disabled={count === 0}
            style={{
              ...S.btnBase,
              background: count > 0 ? "#2563eb" : "#e2e8f0",
              color: count > 0 ? "#fff" : "#94a3b8",
              cursor: count > 0 ? "pointer" : "not-allowed",
            }}
          >
            Lưu {count > 0 ? `(${count} link)` : ""}
          </button>
        </div>
      </div>
    </div>
  );
}

function buildDetailText(rows, link) {
  const rel = rows.filter((r) => r.link === link);
  if (rel.length === 0) return "";

  const loading = rel.filter((r) => r.status === "loading");
  const success = rel.filter((r) => r.status === "success");
  const exists = rel.filter((r) => r.status === "exists");
  const pendingApproval = rel.filter((r) => r.status === "pending_approval");
  const authFail = rel.filter((r) => r.status === "auth");
  const rateFail = rel.filter((r) => r.status === "rate");
  const errFail = rel.filter((r) => r.status === "error");

  if (loading.length > 0) return "Đang xử lý...";

  const parts = [];

  if (success.length + exists.length > 0) {
    const names = [...success, ...exists].map((r) => r.accName).join(", ");
    parts.push({ text: `Tham gia thành công: ${names}`, color: "#047857" });
  }

  if (pendingApproval.length > 0) {
    const names = pendingApproval.map((r) => r.accName).join(", ");
    parts.push({ text: `Chờ duyệt: ${names}`, color: "#854d0e" });
  }

  if (authFail.length > 0) {
    const names = authFail.map((r) => r.accName).join(", ");
    parts.push({ text: `Cần đăng nhập lại: ${names}`, color: "#92400e" });
  }

  if (rateFail.length > 0) {
    const names = rateFail.map((r) => r.accName).join(", ");
    parts.push({ text: `Bị giới hạn tốc độ: ${names}`, color: "#9d174d" });
  }

  if (errFail.length > 0) {
    const invalidLink = errFail.filter((r) =>
      /invalid|not found|không tồn tại|hết hạn|expired|không hợp lệ/i.test(r.message)
    );
    const otherErr = errFail.filter((r) =>
      !/invalid|not found|không tồn tại|hết hạn|expired|không hợp lệ/i.test(r.message)
    );

    if (invalidLink.length > 0) {
      parts.push({ text: "Link hỏng / hết hạn", color: "#dc2626" });
    }

    if (otherErr.length > 0) {
      const names = otherErr.map((r) => r.accName).join(", ");
      parts.push({ text: `Lỗi: ${names}`, color: "#dc2626" });
    }
  }

  return parts;
}

export function JoinGroup() {
  const accounts = useStore((s) => s.accounts);

  const [selAccIds, setSelAccIds] = useState([]);
  const [mode, setMode] = useState("all-to-one");
  const [linksRaw, setLinksRaw] = useState("");
  const [delayMin, setDelayMin] = useState(3);
  const [delayMax, setDelayMax] = useState(8);
  const [running, setRunning] = useState(false);
  const [rows, setRows] = useState([]);
  const [modalOpen, setModalOpen] = useState(false);

  const stopRef = useRef(false);

  const links = parseLinks(linksRaw);
  const accList = accounts.filter((a) => selAccIds.includes(a.accountId));
  const allAccSel = accounts.length > 0 && selAccIds.length === accounts.length;

  const toggleAcc = (id) => {
    setSelAccIds((p) => p.includes(id) ? p.filter((x) => x !== id) : [...p, id]);
  };

  const toggleAllAcc = () => {
    setSelAccIds(allAccSel ? [] : accounts.map((a) => a.accountId));
  };

  const modeError =
    mode === "one-to-one" && accList.length > 0 && links.length > 0 && links.length !== accList.length
      ? `Chế độ 1-1 cần số link (${links.length}) = số tài khoản (${accList.length})`
      : null;

  const totalTasks = mode === "all-to-one"
    ? accList.length * links.length
    : Math.min(accList.length, links.length);

  const canRun = !running && accList.length > 0 && links.length > 0 && !modeError;

  function buildTasks() {
    if (mode === "all-to-one") {
      return accList.flatMap((acc) =>
        links.map((link) => ({
          accId: acc.accountId,
          accName: acc.name || acc.accountId,
          link,
          status: "pending",
          message: "",
        }))
      );
    }

    return accList.slice(0, links.length).map((acc, i) => ({
      accId: acc.accountId,
      accName: acc.name || acc.accountId,
      link: links[i],
      status: "pending",
      message: "",
    }));
  }

  async function handleRun() {
    if (!canRun) return;

    stopRef.current = false;
    const tasks = buildTasks();

    setRows(tasks.map((t) => ({ ...t })));
    setRunning(true);

    for (let i = 0; i < tasks.length; i++) {
      if (stopRef.current) {
        setRows((prev) => prev.map((r, idx) => idx >= i ? { ...r, status: "pending", message: "Đã dừng" } : r));
        break;
      }

      setRows((prev) => prev.map((r, idx) => idx === i ? { ...r, status: "loading", message: "Đang xử lý..." } : r));

      const task = tasks[i];

      try {
        const controller = new AbortController();
        const fetchTimeout = setTimeout(() => controller.abort(), 60000);

        const res = await fetch(`${API}/groups/join`, {
          signal: controller.signal,
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ accountId: task.accId, link: task.link }),
        });

        clearTimeout(fetchTimeout);

        const data = await res.json();
        let status = "error";
        let message = data.error || data.message || "Thất bại";

        const isInvalidLink = /invalid|not found|không tồn tại|hết hạn|expired|không hợp lệ|link.*hỏng|group.*not/i.test(message);

        if (data.success && data.alreadyMember) {
          status = "exists";
          message = "Đã là thành viên";
        } else if (data.success && (data.pendingApproval || data.waitingApproval || /chờ duyệt|pending|duyệt|approval/i.test(data.message || ""))) {
          status = "pending_approval";
          message = data.message || "Đã gửi yêu cầu, chờ admin duyệt";
        } else if (data.success) {
          status = "success";
          message = data.message || "Đã tham gia thành công";
        } else if (data.authError) {
          status = "auth";
          message = data.error || "Cần đăng nhập lại";
        } else if (res.status === 429) {
          status = "rate";
          message = data.error || "Bị giới hạn tốc độ";
        } else if (!isInvalidLink) {
          status = "pending_approval";
          message = "Chờ duyệt";
        }

        setRows((prev) => prev.map((r, idx) => idx === i ? { ...r, status, message } : r));

        if (status === "rate") {
          stopRef.current = true;
          break;
        }
      } catch (err) {
        setRows((prev) => prev.map((r, idx) => idx === i
          ? { ...r, status: "error", message: err.name === "AbortError" ? "Timeout (>60s)" : err.message || "Lỗi kết nối" }
          : r
        ));
      }

      if (!stopRef.current && i < tasks.length - 1) {
        await sleep(random(delayMin, delayMax) * 1000);
      }
    }

    setRunning(false);
  }

  const handleStop = () => {
    stopRef.current = true;
  };

  const handleClear = () => {
    setRows([]);
    setLinksRaw("");
  };

  const doneCount = rows.filter((r) => r.status !== "pending" && r.status !== "loading").length;
  const successCount = rows.filter((r) => r.status === "success" || r.status === "exists").length;
  const failCount = rows.filter((r) => r.status === "error" || r.status === "auth" || r.status === "rate").length;
  const progressPct = rows.length ? Math.round((doneCount / rows.length) * 100) : 0;

  const linkSummary = links.map((link) => {
    const rel = rows.filter((r) => r.link === link);
    const loadingCount = rel.filter((r) => r.status === "loading").length;
    const okCount = rel.filter((r) => r.status === "success" || r.status === "exists").length;
    const errorCount = rel.filter((r) => r.status === "error").length;
    const failCnt = rel.filter((r) => r.status === "auth" || r.status === "rate").length;
    const pendingCount = rel.filter((r) => r.status === "pending").length;
    const approvalCount = rel.filter((r) => r.status === "pending_approval").length;

    let aggStatus = "pending";
    if (rel.length === 0 || pendingCount === rel.length) aggStatus = "pending";
    else if (loadingCount > 0) aggStatus = "loading";
    else if (errorCount > 0 && okCount === 0 && approvalCount === 0) aggStatus = "error";
    else if (failCnt > 0 && okCount === 0) aggStatus = "error";
    else if (approvalCount > 0 && okCount === 0) aggStatus = "pending_approval";
    else if (okCount > 0) aggStatus = "success";
    else aggStatus = "pending_approval";

    return { link, aggStatus, detail: buildDetailText(rows, link) };
  });

  return (
    <div style={S.page}>
      <div style={S.header}>
        <div style={S.headerBtns}>
          <button
            style={{ ...S.btnBase, ...S.btnConfig, opacity: running ? 0.55 : 1 }}
            onClick={() => setModalOpen(true)}
            disabled={running}
          >
            Cấu hình tham gia nhóm
          </button>

          {running ? (
            <button style={{ ...S.btnBase, ...S.btnStop }} onClick={handleStop}>
              Dừng
            </button>
          ) : (
            <button
              style={{
                ...S.btnBase,
                ...S.btnStart,
                opacity: canRun ? 1 : 0.55,
                cursor: canRun ? "pointer" : "not-allowed",
              }}
              onClick={handleRun}
              disabled={!canRun}
            >
              Chạy ({canRun ? totalTasks : 0} lượt)
            </button>
          )}

          {!running && rows.length > 0 && (
            <button style={{ ...S.btnBase, ...S.btnGhost }} onClick={handleClear}>
              Xóa kết quả
            </button>
          )}
        </div>
      </div>

      <ConfigModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onSave={(raw) => {
          setLinksRaw(raw);
          setRows([]);
        }}
        delayMin={delayMin}
        delayMax={delayMax}
        setDelayMin={setDelayMin}
        setDelayMax={setDelayMax}
        mode={mode}
        setMode={setMode}
        disabled={running}
      />

      <div style={S.panelGrid}>
        <div style={S.section}>
          <div style={S.sectionTitle}>
            <span>Danh sách tài khoản</span>
            <span style={S.countPill}>{selAccIds.length}/{accounts.length} đã chọn</span>
          </div>

          <div style={{ ...S.tableWrap, maxHeight: 260 }}>
            <table style={S.table}>
              <thead>
                <tr>
                  <th style={{ ...S.th, width: 36 }}>
                    <input
                      type="checkbox"
                      checked={allAccSel && accounts.length > 0}
                      onChange={toggleAllAcc}
                      disabled={running || accounts.length === 0}
                      style={{ accentColor: "#2563eb" }}
                    />
                  </th>
                  <th style={{ ...S.th, width: 44 }}>STT</th>
                  <th style={{ ...S.th, width: 52 }}>Avatar</th>
                  <th style={S.th}>Tên</th>
                  <th style={S.th}>Số điện thoại</th>
                  <th style={S.th}>Tình trạng</th>
                </tr>
              </thead>
              <tbody>
                {accounts.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={S.emptyCell}>
                      <div style={S.emptyIcon}>👤</div>
                      <div>Chưa có tài khoản</div>
                    </td>
                  </tr>
                ) : accounts.map((a, i) => {
                  const isSel = selAccIds.includes(a.accountId);
                  return (
                    <tr
                      key={a.accountId}
                      onClick={() => !running && toggleAcc(a.accountId)}
                      style={{
                        cursor: running ? "default" : "pointer",
                        background: isSel ? "#eff6ff" : "#fff",
                      }}
                    >
                      <td style={{ ...S.td, width: 36 }} onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={isSel}
                          onChange={() => toggleAcc(a.accountId)}
                          disabled={running}
                          style={{ accentColor: "#2563eb" }}
                        />
                      </td>
                      <td style={{ ...S.td, color: "#94a3b8", fontSize: 12 }}>{i + 1}</td>
                      <td style={S.td}>
                        {a.avatar ? (
                          <img
                            src={a.avatar}
                            alt=""
                            style={{ width: 30, height: 30, borderRadius: "50%", objectFit: "cover" }}
                          />
                        ) : (
                          <div style={{
                            width: 30,
                            height: 30,
                            borderRadius: "50%",
                            background: "#dbeafe",
                            border: "1px solid #bfdbfe",
                            display: "grid",
                            placeItems: "center",
                            fontSize: 11,
                            fontWeight: 900,
                            color: "#2563eb",
                          }}>
                            {a.name?.[0] || "?"}
                          </div>
                        )}
                      </td>
                      <td style={{ ...S.td, fontWeight: 700 }}>{a.name || "—"}</td>
                      <td style={{ ...S.td, fontFamily: "monospace", fontSize: 12 }}>{a.phone || "—"}</td>
                      <td style={S.td}>
                        <span style={{
                          display: "inline-flex",
                          alignItems: "center",
                          height: 22,
                          padding: "0 9px",
                          background: "#ecfdf5",
                          color: "#047857",
                          border: "1px solid #a7f3d0",
                          borderRadius: 999,
                          fontSize: 11,
                          fontWeight: 800,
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

          <div style={S.footerStats}>
            <span>Đã chọn: <b style={{ color: "#2563eb" }}>{selAccIds.length}</b></span>
            <span>Tất cả: <b style={{ color: "#2563eb" }}>{accounts.length}</b></span>
          </div>
        </div>

        <div style={S.section}>
          <div style={S.sectionTitle}>
            <span>Danh sách link nhóm</span>
            <span style={S.countPill}>{links.length} link</span>
          </div>

          {modeError && <div style={S.warning}>{modeError}</div>}
          {accList.length === 0 && links.length > 0 && <div style={S.warning}>Chưa chọn tài khoản nào</div>}
          {links.length === 0 && (
            <div style={{ fontSize: 12, color: "#94a3b8", padding: "12px 14px" }}>
              Nhấn <b>Cấu hình tham gia nhóm</b> để thêm link nhóm.
            </div>
          )}

          {rows.length > 0 && (
            <div style={S.progressBox}>
              <div style={S.progressMeta}>
                <span>{running ? "Đang chạy" : "Hoàn tất"} - {doneCount}/{rows.length} lượt</span>
                <span style={{ color: "#047857", fontWeight: 800 }}>OK {successCount}</span>
                <span style={{ color: "#dc2626", fontWeight: 800 }}>Lỗi {failCount}</span>
                <span style={{ fontWeight: 800 }}>{progressPct}%</span>
              </div>
              <div style={S.progressTrack}>
                <div style={{
                  height: "100%",
                  width: `${progressPct}%`,
                  background: failCount > 0 ? "#f59e0b" : "#2563eb",
                  borderRadius: 999,
                  transition: "width 0.25s ease",
                }} />
              </div>
            </div>
          )}

          <div style={S.linkTableWrap}>
            <table style={S.table}>
              <thead>
                <tr>
                  <th style={{ ...S.th, width: 44 }}>#</th>
                  <th style={S.th}>Link nhóm</th>
                  <th style={{ ...S.th, width: 140 }}>Trạng thái</th>
                  <th style={S.th}>Chi tiết</th>
                </tr>
              </thead>
              <tbody>
                {links.length === 0 ? (
                  <tr>
                    <td colSpan={4} style={S.emptyCell}>
                      <div style={S.emptyIcon}>🚪</div>
                      <div>Trống</div>
                    </td>
                  </tr>
                ) : linkSummary.map((item, i) => {
                  const detailParts = Array.isArray(item.detail) ? item.detail : [];
                  const detailStr = typeof item.detail === "string" ? item.detail : "";

                  return (
                    <tr key={item.link}>
                      <td style={{ ...S.td, color: "#94a3b8", fontSize: 12, fontFamily: "monospace" }}>{i + 1}</td>
                      <td style={{ ...S.td, fontFamily: "monospace", fontSize: 12, maxWidth: 320 }}>
                        <a
                          href={item.link}
                          target="_blank"
                          rel="noreferrer"
                          style={{
                            display: "block",
                            color: "#2563eb",
                            textDecoration: "none",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {item.link}
                        </a>
                      </td>
                      <td style={{ ...S.td, width: 140 }}>
                        <StatusBadge status={item.aggStatus} />
                      </td>
                      <td style={{ ...S.td, fontSize: 12 }}>
                        {detailStr && <span style={{ color: "#64748b" }}>{detailStr}</span>}
                        {detailParts.map((p, j) => (
                          <div key={j} style={{ color: p.color, lineHeight: 1.65, fontWeight: 600 }}>
                            {p.text}
                          </div>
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
  );
}
