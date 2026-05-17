import { useState, useEffect, useRef, useCallback } from "react";
import { useStore } from "../store/useStore";

// const sleep  = (ms) => new Promise(r => setTimeout(r, ms));
// const random = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;

const COLORS = ["#e74c3c","#e67e22","#f1c40f","#2ecc71","#1abc9c","#3498db","#9b59b6","#e91e63"];
const getColor = (i) => COLORS[i % COLORS.length];

function Avatar({ name, avatar, index, size = 28 }) {
  const [err, setErr] = useState(false);
  const letter = (name || "?")[0].toUpperCase();
  const color  = getColor(index);
  return (
    <div style={{
      width: size, height: size, borderRadius: "50%", overflow: "hidden",
      flexShrink: 0, border: `2px solid ${color}30`,
    }}>
      {avatar && !err ? (
        <img src={avatar} alt="" onError={() => setErr(true)}
          style={{ width: "100%", height: "100%", objectFit: "cover" }} />
      ) : (
        <div style={{
          width: "100%", height: "100%", background: `${color}18`,
          display: "flex", alignItems: "center", justifyContent: "center",
          fontSize: size * 0.38, fontWeight: 700, color,
        }}>{letter}</div>
      )}
    </div>
  );
}

function Badge({ children, color = "blue" }) {
  const map = {
    blue:   { bg: "#eff6ff", text: "#1d4ed8", border: "#bfdbfe" },
    green:  { bg: "#f0fdf4", text: "#15803d", border: "#bbf7d0" },
    yellow: { bg: "#fefce8", text: "#a16207", border: "#fde68a" },
    red:    { bg: "#fef2f2", text: "#b91c1c", border: "#fecaca" },
    gray:   { bg: "#f9fafb", text: "#6b7280", border: "#e5e7eb" },
  };
  const c = map[color] || map.blue;
  return (
    <span style={{
      background: c.bg, color: c.text, border: `1px solid ${c.border}`,
      borderRadius: 99, padding: "2px 8px", fontSize: 11, fontWeight: 600,
      whiteSpace: "nowrap",
    }}>{children}</span>
  );
}

function StatusDot({ connected }) {
  return (
    <span style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 12 }}>
      <span style={{
        width: 7, height: 7, borderRadius: "50%",
        background: connected ? "#22c55e" : "#ef4444",
        boxShadow: connected ? "0 0 0 2px #bbf7d0" : "0 0 0 2px #fecaca",
        display: "inline-block",
      }} />
      <span style={{ color: connected ? "#15803d" : "#b91c1c", fontWeight: 600 }}>
        {connected ? "Online" : "Offline"}
      </span>
    </span>
  );
}

function ConfigModal({ open, onClose, delayMin, setDelayMin, delayMax, setDelayMax, skipLeader, setSkipLeader, disabled }) {
  if (!open) return null;
  return (
    <div style={{
      position: "fixed", inset: 0, zIndex: 9999,
      background: "rgba(0,0,0,0.5)", display: "flex",
      alignItems: "center", justifyContent: "center",
    }} onClick={onClose}>
      <div style={{
        background: "#fff", borderRadius: 16, width: 440, maxWidth: "94vw",
        boxShadow: "0 24px 64px rgba(0,0,0,0.18)", overflow: "hidden",
        fontFamily: "'Inter', sans-serif",
      }} onClick={e => e.stopPropagation()}>
        <div style={{
          padding: "16px 20px", borderBottom: "1px solid #f1f5f9",
          display: "flex", alignItems: "center", gap: 10,
        }}>
          <span style={{
            width: 32, height: 32, borderRadius: 8, background: "#f1f5f9",
            display: "flex", alignItems: "center", justifyContent: "center", fontSize: 16,
          }}>⚙️</span>
          <span style={{ fontWeight: 700, fontSize: 15, color: "#0f172a" }}>Cấu hình</span>
          <button onClick={onClose} style={{
            marginLeft: "auto", background: "none", border: "none",
            cursor: "pointer", fontSize: 20, color: "#94a3b8", lineHeight: 1,
          }}>×</button>
        </div>
        <div style={{ padding: "20px" }}>
          <div style={{ marginBottom: 20 }}>
            <div style={{ fontSize: 12, fontWeight: 600, color: "#64748b", marginBottom: 10, textTransform: "uppercase", letterSpacing: "0.06em" }}>
              Delay ngẫu nhiên (giây)
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              {[["Tối thiểu", delayMin, setDelayMin], ["Tối đa", delayMax, setDelayMax]].map(([label, val, set]) => (
                <div key={label} style={{ flex: 1 }}>
                  <div style={{ fontSize: 11, color: "#94a3b8", marginBottom: 4 }}>{label}</div>
                  <input type="number" min={1} value={val} disabled={disabled}
                    onChange={e => set(+e.target.value)}
                    style={{
                      width: "100%", padding: "8px 12px", borderRadius: 8,
                      border: "1.5px solid #e2e8f0", background: "#f8fafc",
                      fontSize: 14, fontWeight: 600, color: "#0f172a",
                      textAlign: "center", outline: "none",
                    }} />
                </div>
              ))}
              <div style={{ fontSize: 12, color: "#94a3b8", paddingTop: 18 }}>giây</div>
            </div>
          </div>
          <div>
            <div style={{ fontSize: 12, fontWeight: 600, color: "#64748b", marginBottom: 10, textTransform: "uppercase", letterSpacing: "0.06em" }}>
              Lọc thành viên
            </div>
            <label style={{
              display: "flex", alignItems: "center", gap: 10,
              cursor: "pointer", padding: "10px 14px",
              background: skipLeader ? "#eff6ff" : "#f8fafc",
              border: `1.5px solid ${skipLeader ? "#bfdbfe" : "#e2e8f0"}`,
              borderRadius: 8, transition: "all .15s",
            }}>
              <input type="checkbox" checked={skipLeader} disabled={disabled}
                onChange={e => setSkipLeader(e.target.checked)}
                style={{ accentColor: "#3b82f6", width: 15, height: 15 }} />
              <div>
                <div style={{ fontSize: 13, fontWeight: 500, color: "#0f172a" }}>Bỏ qua Admin nhóm</div>
                <div style={{ fontSize: 11, color: "#94a3b8", marginTop: 1 }}>Trưởng nhóm & Phó nhóm sẽ bị lọc</div>
              </div>
            </label>
          </div>
        </div>
        <div style={{ padding: "14px 20px", borderTop: "1px solid #f1f5f9", display: "flex", justifyContent: "flex-end" }}>
          <button onClick={onClose} style={{
            padding: "9px 24px", borderRadius: 8, border: "none",
            background: "linear-gradient(135deg, #3b82f6, #2563eb)",
            color: "#fff", fontSize: 13, fontWeight: 600, cursor: "pointer",
          }}>Lưu</button>
        </div>
      </div>
    </div>
  );
}

function SectionHeader({ icon, title, badge }) {
  return (
    <div style={{
      padding: "12px 16px", borderBottom: "1px solid #f1f5f9",
      display: "flex", alignItems: "center", gap: 8,
      background: "#fafafa",
    }}>
      <span style={{ fontSize: 16 }}>{icon}</span>
      <span style={{ fontWeight: 700, fontSize: 13, color: "#0f172a" }}>{title}</span>
      {badge != null && (
        <Badge color="blue">{badge}</Badge>
      )}
    </div>
  );
}

const TH_STYLE = {
  padding: "8px 12px", fontSize: 11, fontWeight: 700,
  color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.07em",
  textAlign: "left", borderBottom: "1px solid #f1f5f9",
  background: "#fafafa", position: "sticky", top: 0, whiteSpace: "nowrap",
};
const TD_STYLE = {
  padding: "8px 12px", fontSize: 13, color: "#1e293b",
  borderBottom: "1px solid #f8fafc", verticalAlign: "middle",
};

function RoleBadge({ role }) {
  if (role === "Trưởng nhóm") return <Badge color="blue">👑 Trưởng</Badge>;
  if (role === "Phó nhóm")    return <Badge color="green">⭐ Phó</Badge>;
  return <Badge color="gray">Thành viên</Badge>;
}

function ResultBadge({ status }) {
  if (!status)            return <span style={{ color: "#cbd5e1", fontSize: 11 }}>—</span>;
  if (status === "all")   return <Badge color="green">✓ OK</Badge>;
  if (status === "partial") return <Badge color="yellow">⚠ Một phần</Badge>;
  return <Badge color="red">✗ Lỗi</Badge>;
}

export default function InviteToGroup({ socket }) {
  const accounts            = useStore(s => s.accounts);
  const selectedAccountIds  = useStore(s => s.selectedAccountIds);
  const toggleSelectAccount = useStore(s => s.toggleSelectAccount);

  const [tab,            setTab]           = useState("groups");
  const [groups,         setGroups]        = useState([]);
  const [members,        setMembers]       = useState([]);
  const [selAccIds,      setSelAccIds]     = useState([]);
  const [selGroupIds,    setSelGroupIds]   = useState([]);
  const [selMemberIds,   setSelMemberIds]  = useState([]);
  const [groupSearch,    setGroupSearch]   = useState("");
  const [memberSearch,   setMemberSearch]  = useState("");
  const [sourceInput,    setSourceInput]   = useState("");
  const [sourceAccId,    setSourceAccId]   = useState("");
  const [loadingMembers, setLoadingMembers] = useState(false);
  const [running,        setRunning]       = useState(false);
  const [logs,           setLogs]          = useState([]);
  const [progress,       setProgress]      = useState(null);
  const [delayMin,       setDelayMin]      = useState(3);
  const [delayMax,       setDelayMax]      = useState(8);
  const [skipLeader,     setSkipLeader]    = useState(true);
  const [loadingGroups,  setLoadingGroups] = useState(false);
  const [inviteResults,  setInviteResults] = useState({});
  const [modalOpen,      setModalOpen]     = useState(false);

  const logsEndRef = useRef(null);

  useEffect(() => { setSelAccIds(selectedAccountIds); }, [selectedAccountIds]);
  useEffect(() => {
    if (selectedAccountIds.length && !sourceAccId) setSourceAccId(selectedAccountIds[0]);
  }, [selectedAccountIds,sourceAccId]);

  const addLog = useCallback((msg, type = "info") => {
    setLogs(p => [...p, { time: new Date().toLocaleTimeString("vi-VN"), msg, type }]);
  }, []);

  useEffect(() => {
    if (!socket) return;
    const onGroupsList   = d   => { setLoadingGroups(false); setGroups(d || []); };
    const onGroupsError  = err => { setLoadingGroups(false); addLog(`⚠ ${err.accountName}: ${err.message}`, "warn"); };
    const onMembersList  = d   => {
      setLoadingMembers(false);
      setMembers(d || []);
      setSelMemberIds((d || []).map(m => m.userId));
      addLog(`✓ Lấy được ${(d || []).length} thành viên`, "success");
      setTab("members");
    };
    const onMembersError = err => { setLoadingMembers(false); addLog(`✗ ${err.message}`, "error"); };
    const onInviteProgress = data => {
      const { done, total, name, userId, success, groupResults = [] } = data;
      setProgress({ done, total });
      const ok = groupResults.filter(r => r.success).length;
      const all = groupResults.length || selGroupIds.length || 1;
      if (success || ok > 0) {
        addLog(`✓ [${done}/${total}] ${name} → ${ok}/${all} nhóm`, "success");
        setInviteResults(prev => ({ ...prev, [userId]: ok === all ? "all" : "partial" }));
      } else {
        addLog(`✗ [${done}/${total}] ${name} — ${groupResults[0]?.message || data.error || "Lỗi"}`, "error");
        setInviteResults(prev => ({ ...prev, [userId]: "fail" }));
      }
    };
    const onInviteDone  = ({ total, successCount, failCount }) => {
      setRunning(false); setProgress(null);
      addLog(`🏁 Hoàn tất — ✓${successCount}  ✗${failCount}  tổng ${total}`, "done");
    };
    const onInviteError = err => { setRunning(false); setProgress(null); addLog(`✗ ${err.message}`, "error"); };
    const onNeedLogin   = d   => addLog(`🔐 "${d.accountName}" cần đăng nhập lại`, "error");

    socket.on("groups:list",         onGroupsList);
    socket.on("groups:error",        onGroupsError);
    socket.on("group-members:list",  onMembersList);
    socket.on("group-members:error", onMembersError);
    socket.on("invite:progress",     onInviteProgress);
    socket.on("invite:done",         onInviteDone);
    socket.on("invite:error",        onInviteError);
    socket.on("account:needLogin",   onNeedLogin);
    return () => {
      socket.off("groups:list",         onGroupsList);
      socket.off("groups:error",        onGroupsError);
      socket.off("group-members:list",  onMembersList);
      socket.off("group-members:error", onMembersError);
      socket.off("invite:progress",     onInviteProgress);
      socket.off("invite:done",         onInviteDone);
      socket.off("invite:error",        onInviteError);
      socket.off("account:needLogin",   onNeedLogin);
    };
  }, [socket, addLog, selGroupIds]);

  useEffect(() => { logsEndRef.current?.scrollIntoView({ behavior: "smooth" }); }, [logs]);

  const loadGroups = () => {
    if (!selAccIds.length) { addLog("⚠ Chưa chọn tài khoản", "warn"); return; }
    setLoadingGroups(true); setGroups([]);
    socket?.emit("get:groups", { accountIds: selAccIds });
    addLog(`↓ Đang tải nhóm cho ${selAccIds.length} tài khoản...`);
  };

  const loadSourceMembers = () => {
    const input = sourceInput.trim();
    if (!input) { addLog("⚠ Nhập link hoặc Group ID", "warn"); return; }
    const accId = sourceAccId || selAccIds[0];
    if (!accId) { addLog("⚠ Chưa chọn tài khoản", "warn"); return; }
    setLoadingMembers(true); setMembers([]); setSelMemberIds([]); setInviteResults({});
    const isLink = input.startsWith("http") || input.includes("zalo.me");
    socket?.emit("get:group-members", {
      accountId: accId, skipLeader,
      ...(isLink ? { groupLink: input } : { groupId: input }),
    });
    addLog(`↓ Đang lấy thành viên: ${input.slice(0, 50)}...`);
  };

  const filteredGroups  = groups.filter(g => g.name?.toLowerCase().includes(groupSearch.toLowerCase()));
  const filteredMembers = members.filter(m =>
    m.name?.toLowerCase().includes(memberSearch.toLowerCase()) ||
    m.userId?.includes(memberSearch) || m.phone?.includes(memberSearch)
  );

  const toggleAllAcc    = () => {
    const allSel = accounts.every(a => selAccIds.includes(a.accountId));
    accounts.forEach(a => { if (allSel ? selAccIds.includes(a.accountId) : !selAccIds.includes(a.accountId)) toggleSelectAccount(a.accountId); });
  };
  const toggleGroup     = id => setSelGroupIds(p => p.includes(id) ? p.filter(x => x !== id) : [...p, id]);
  const toggleAllGroups = ()  => setSelGroupIds(selGroupIds.length === filteredGroups.length ? [] : filteredGroups.map(g => g.groupId));
  const toggleMember    = id => setSelMemberIds(p => p.includes(id) ? p.filter(x => x !== id) : [...p, id]);
  const toggleAllMembers = () => setSelMemberIds(selMemberIds.length === filteredMembers.length ? [] : filteredMembers.map(m => m.userId));

  const canRun = !running && selAccIds.length > 0 && selGroupIds.length > 0 && selMemberIds.length > 0;

  const handleRun = () => {
    if (!canRun) {
      if (!selAccIds.length)         addLog("⚠ Chưa chọn tài khoản", "warn");
      else if (!selGroupIds.length)  addLog("⚠ Chưa chọn nhóm đích", "warn");
      else if (!selMemberIds.length) addLog("⚠ Chưa chọn thành viên", "warn");
      return;
    }
    const selectedMembers = members.filter(m => selMemberIds.includes(m.userId));
    setRunning(true); setLogs([]); setInviteResults({});
    setProgress({ done: 0, total: selMemberIds.length });
    addLog(`🚀 Bắt đầu thêm ${selMemberIds.length} người vào ${selGroupIds.length} nhóm...`);
    socket?.emit("invite:add-stranger", {
      accountIds: selAccIds,
      users:      selectedMembers.map(m => ({ userId: m.userId, name: m.name || m.userId })),
      groupIds:   selGroupIds,
      delayMin:   Number(delayMin),
      delayMax:   Number(delayMax),
    });
  };

  const handleStop = () => {
    socket?.emit("invite:add-stranger:stop");
    setRunning(false); setProgress(null);
    addLog("⏹ Đã gửi lệnh dừng", "warn");
  };

  const pct       = progress?.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0;
  const connected = socket?.connected;

  const logColors = {
    success: { bg: "#f0fdf4", text: "#15803d" },
    error:   { bg: "#fef2f2", text: "#b91c1c" },
    warn:    { bg: "#fefce8", text: "#a16207" },
    done:    { bg: "#eff6ff", text: "#1d4ed8" },
    info:    { bg: "#f8fafc", text: "#475569" },
  };

  return (
    <div style={{
      fontFamily: "'Inter', 'Segoe UI', sans-serif",
      background: "#f1f5f9", minHeight: "100vh",
      fontSize: 13, color: "#0f172a",
    }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap');
        *{box-sizing:border-box;margin:0;padding:0}
        ::-webkit-scrollbar{width:4px;height:4px}
        ::-webkit-scrollbar-track{background:transparent}
        ::-webkit-scrollbar-thumb{background:#cbd5e1;border-radius:99px}
        .row-sel{background:#eff6ff!important}
        .row-sel:hover{background:#dbeafe!important}
        .row-norm:hover{background:#f8fafc!important}
        .tab-btn{padding:9px 18px;font-size:12px;font-weight:600;border:none;border-bottom:2px solid transparent;background:none;cursor:pointer;color:#94a3b8;font-family:inherit;transition:all .15s;letter-spacing:0.01em}
        .tab-btn.on{color:#2563eb;border-bottom-color:#2563eb}
        .tab-btn:hover:not(.on){color:#475569}
        .inp{padding:7px 10px;border-radius:8px;border:1.5px solid #e2e8f0;background:#fff;color:#0f172a;font-size:12px;font-family:inherit;outline:none;transition:border .15s}
        .inp:focus{border-color:#3b82f6;box-shadow:0 0 0 3px rgba(59,130,246,.1)}
        .inp:disabled{background:#f8fafc;color:#94a3b8}
      `}</style>

      <ConfigModal open={modalOpen} onClose={() => setModalOpen(false)}
        delayMin={delayMin} setDelayMin={setDelayMin}
        delayMax={delayMax} setDelayMax={setDelayMax}
        skipLeader={skipLeader} setSkipLeader={setSkipLeader}
        disabled={running} />

      {/* ── FLOATING BAR ── */}
      <div style={{
        position: "fixed", bottom: 20, right: 20, zIndex: 9999,
        display: "flex", alignItems: "center", gap: 8,
        background: "#fff", border: "1px solid #e2e8f0",
        borderRadius: 14, padding: "10px 14px",
        boxShadow: "0 8px 32px rgba(0,0,0,0.12)",
      }}>
        <StatusDot connected={connected} />
        <div style={{ width: 1, height: 20, background: "#e2e8f0" }} />
        <button onClick={() => setModalOpen(true)} disabled={running} style={{
          padding: "7px 14px", borderRadius: 8, fontSize: 12, fontWeight: 600,
          border: "1.5px solid #e2e8f0", background: "#f8fafc",
          color: running ? "#cbd5e1" : "#475569",
          cursor: running ? "not-allowed" : "pointer",
        }}>⚙ Cấu hình</button>
        {running ? (
          <button onClick={handleStop} style={{
            padding: "7px 16px", borderRadius: 8, fontSize: 12, fontWeight: 700,
            border: "1.5px solid #fecaca", background: "#fef2f2",
            color: "#b91c1c", cursor: "pointer",
          }}>⏹ Dừng</button>
        ) : (
          <button onClick={handleRun} disabled={!canRun} style={{
            padding: "7px 18px", borderRadius: 8, fontSize: 12, fontWeight: 700,
            border: "none",
            background: canRun ? "linear-gradient(135deg,#3b82f6,#2563eb)" : "#e2e8f0",
            color: canRun ? "#fff" : "#94a3b8",
            cursor: canRun ? "pointer" : "not-allowed", whiteSpace: "nowrap",
          }}>
            {canRun ? `▶ Chạy · ${selMemberIds.length} người × ${selGroupIds.length} nhóm` : "▶ Chạy"}
          </button>
        )}
      </div>

      <div style={{ padding: "14px 14px 80px", display: "flex", flexDirection: "column", gap: 12, maxWidth: 1200, margin: "0 auto" }}>

        {/* ── ACCOUNTS ── */}
        <div style={{ background: "#fff", borderRadius: 14, border: "1px solid #e2e8f0", overflow: "hidden", boxShadow: "0 1px 4px rgba(0,0,0,0.04)" }}>
          <div style={{ padding: "12px 16px", borderBottom: "1px solid #f1f5f9", background: "#fafafa", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ fontWeight: 700, fontSize: 13, color: "#0f172a" }}>👤 Tài khoản</span>
              <Badge color="blue">{selAccIds.length}/{accounts.length}</Badge>
            </div>
            <button onClick={loadGroups} disabled={running || loadingGroups} style={{
              padding: "6px 14px", borderRadius: 8, fontSize: 12, fontWeight: 600,
              border: "1.5px solid #bbf7d0", background: "#f0fdf4", color: "#15803d",
              cursor: (running || loadingGroups) ? "not-allowed" : "pointer",
            }}>
              {loadingGroups ? "⏳ Đang tải..." : "📋 Tải nhóm đích"}
            </button>
          </div>
          <div style={{ overflowX: "auto", maxHeight: 190, overflowY: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead><tr>
                {["", "#", "Avatar", "Tên", "SĐT", "Trạng thái"].map((h, i) => (
                  <th key={i} style={TH_STYLE}>
                    {i === 0 ? <input type="checkbox" style={{ accentColor: "#3b82f6" }}
                      checked={accounts.length > 0 && accounts.every(a => selAccIds.includes(a.accountId))}
                      onChange={toggleAllAcc} /> : h}
                  </th>
                ))}
              </tr></thead>
              <tbody>
                {accounts.length === 0 && (
                  <tr><td colSpan={6} style={{ ...TD_STYLE, textAlign: "center", color: "#94a3b8", padding: 24 }}>
                    Chưa có tài khoản. Thêm ở sidebar.
                  </td></tr>
                )}
                {accounts.map((a, i) => {
                  const sel = selAccIds.includes(a.accountId);
                  return (
                    <tr key={a.accountId} className={sel ? "row-sel" : "row-norm"}
                      onClick={() => toggleSelectAccount(a.accountId)} style={{ cursor: "pointer" }}>
                      <td style={TD_STYLE} onClick={e => e.stopPropagation()}>
                        <input type="checkbox" style={{ accentColor: "#3b82f6" }} checked={sel} onChange={() => toggleSelectAccount(a.accountId)} />
                      </td>
                      <td style={{ ...TD_STYLE, color: "#94a3b8", fontSize: 11 }}>{i + 1}</td>
                      <td style={TD_STYLE}><Avatar name={a.name} avatar={a.avatar || a.avatarUrl} index={i} /></td>
                      <td style={{ ...TD_STYLE, fontWeight: 600 }}>{a.name || "—"}</td>
                      <td style={{ ...TD_STYLE, fontFamily: "monospace", fontSize: 11, color: "#64748b" }}>{a.phone || "—"}</td>
                      <td style={TD_STYLE}>
                        <Badge color={a.status === "Live" ? "green" : "red"}>{a.status || "—"}</Badge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* ── SOURCE GROUP ── */}
        <div style={{ background: "#fff", borderRadius: 14, border: "1px solid #e2e8f0", overflow: "hidden", boxShadow: "0 1px 4px rgba(0,0,0,0.04)" }}>
          <SectionHeader icon="🎯" title="Nhóm nguồn" />
          <div style={{ padding: "14px 16px", display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-end" }}>
              <div style={{ flex: 1, minWidth: 240 }}>
                <div style={{ fontSize: 11, color: "#94a3b8", marginBottom: 4 }}>Link nhóm hoặc Group ID</div>
                <input className="inp"
                  placeholder="https://zalo.me/g/... hoặc Group ID"
                  value={sourceInput} onChange={e => setSourceInput(e.target.value)}
                  disabled={running || loadingMembers} style={{ width: "100%", padding: "9px 12px" }}
                  onKeyDown={e => e.key === "Enter" && loadSourceMembers()} />
              </div>
              <div style={{ minWidth: 160 }}>
                <div style={{ fontSize: 11, color: "#94a3b8", marginBottom: 4 }}>Tài khoản</div>
                <select className="inp" value={sourceAccId} onChange={e => setSourceAccId(e.target.value)}
                  disabled={running || loadingMembers} style={{ width: "100%", padding: "9px 12px" }}>
                  {accounts.filter(a => selAccIds.includes(a.accountId)).map(a => (
                    <option key={a.accountId} value={a.accountId}>{a.name || a.accountId}</option>
                  ))}
                  {selAccIds.length === 0 && <option value="">— Chọn tài khoản trước —</option>}
                </select>
              </div>
              <button onClick={loadSourceMembers}
                disabled={running || loadingMembers || !sourceInput.trim()} style={{
                  padding: "9px 18px", borderRadius: 8, border: "none", fontSize: 12, fontWeight: 700,
                  background: (!sourceInput.trim() || loadingMembers || running) ? "#e2e8f0" : "linear-gradient(135deg,#f59e0b,#d97706)",
                  color: (!sourceInput.trim() || loadingMembers || running) ? "#94a3b8" : "#fff",
                  cursor: (!sourceInput.trim() || loadingMembers || running) ? "not-allowed" : "pointer",
                }}>
                {loadingMembers ? "⏳ Đang lấy..." : "🔍 Lấy thành viên"}
              </button>
            </div>
            {members.length > 0 && (
              <div style={{ display: "flex", gap: 16, fontSize: 11, color: "#64748b", flexWrap: "wrap" }}>
                <span>Tổng: <b style={{ color: "#0f172a" }}>{members.length}</b></span>
                <span>Đã chọn: <b style={{ color: "#2563eb" }}>{selMemberIds.length}</b></span>
                <span style={{ color: "#d97706" }}>
                  {members.filter(m => m.role !== "Thành viên").length} admin ({skipLeader ? "đã lọc" : "chưa lọc"})
                </span>
              </div>
            )}
          </div>
        </div>

        {/* ── TABS ── */}
        <div style={{ background: "#fff", borderRadius: 14, border: "1px solid #e2e8f0", overflow: "hidden", boxShadow: "0 1px 4px rgba(0,0,0,0.04)" }}>
          <div style={{ borderBottom: "1px solid #f1f5f9", display: "flex", alignItems: "center", paddingLeft: 6, background: "#fafafa" }}>
            <button className={`tab-btn${tab === "groups" ? " on" : ""}`} onClick={() => setTab("groups")}>
              📋 Nhóm đích {selGroupIds.length > 0 && <Badge color="blue">{selGroupIds.length}</Badge>}
            </button>
            <button className={`tab-btn${tab === "members" ? " on" : ""}`} onClick={() => setTab("members")}>
              👥 Thành viên {selMemberIds.length > 0 && <Badge color="blue">{selMemberIds.length}</Badge>}
            </button>
            <div style={{ marginLeft: "auto", padding: "8px 12px" }}>
              <input className="inp"
                placeholder="🔍 Tìm kiếm..."
                value={tab === "groups" ? groupSearch : memberSearch}
                onChange={e => tab === "groups" ? setGroupSearch(e.target.value) : setMemberSearch(e.target.value)}
                style={{ width: 180 }} />
            </div>
          </div>

          {tab === "groups" && (
            <>
              <div style={{ overflowX: "auto", maxHeight: 320, overflowY: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse" }}>
                  <thead><tr>
                    <th style={TH_STYLE}><input type="checkbox" style={{ accentColor: "#3b82f6" }}
                      checked={selGroupIds.length > 0 && selGroupIds.length === filteredGroups.length}
                      onChange={toggleAllGroups} /></th>
                    {["#", "Avatar", "Tên nhóm", "Thành viên", "Tài khoản", "Group ID"].map(h => <th key={h} style={TH_STYLE}>{h}</th>)}
                  </tr></thead>
                  <tbody>
                    {filteredGroups.length === 0 && (
                      <tr><td colSpan={7} style={{ ...TD_STYLE, textAlign: "center", color: "#94a3b8", padding: 28 }}>
                        {loadingGroups ? "Đang tải nhóm..." : 'Chọn tài khoản rồi nhấn "Tải nhóm đích"'}
                      </td></tr>
                    )}
                    {filteredGroups.map((g, i) => {
                      const sel = selGroupIds.includes(g.groupId);
                      return (
                        <tr key={g.groupId} className={sel ? "row-sel" : "row-norm"}
                          onClick={() => toggleGroup(g.groupId)} style={{ cursor: "pointer" }}>
                          <td style={TD_STYLE} onClick={e => e.stopPropagation()}>
                            <input type="checkbox" style={{ accentColor: "#3b82f6" }} checked={sel} onChange={() => toggleGroup(g.groupId)} />
                          </td>
                          <td style={{ ...TD_STYLE, color: "#94a3b8", fontSize: 11 }}>{i + 1}</td>
                          <td style={TD_STYLE}><Avatar name={g.name || "G"} avatar={g.avatar || g.avatarUrl} index={i} /></td>
                          <td style={{ ...TD_STYLE, fontWeight: 600, maxWidth: 220, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{g.name}</td>
                          <td style={{ ...TD_STYLE, fontWeight: 700, color: "#d97706" }}>{g.totalMember}</td>
                          <td style={{ ...TD_STYLE, fontSize: 11, color: "#64748b" }}>{g.ownerName || g.accountId}</td>
                          <td style={{ ...TD_STYLE, fontFamily: "monospace", fontSize: 10, color: "#94a3b8" }}>{g.groupId}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div style={{ padding: "8px 16px", borderTop: "1px solid #f1f5f9", background: "#fafafa", display: "flex", gap: 16, fontSize: 11, color: "#64748b", alignItems: "center" }}>
                <span>Đã chọn: <b style={{ color: "#2563eb" }}>{selGroupIds.length}</b></span>
                <span>Tổng: <b style={{ color: "#0f172a" }}>{groups.length}</b></span>
                {selGroupIds.length > 0 && <span style={{ color: "#7c3aed" }}>→ Sẽ thêm vào {selGroupIds.length} nhóm</span>}
              </div>
            </>
          )}

          {tab === "members" && (
            <>
              <div style={{ overflowX: "auto", maxHeight: 320, overflowY: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse" }}>
                  <thead><tr>
                    <th style={TH_STYLE}><input type="checkbox" style={{ accentColor: "#3b82f6" }}
                      checked={selMemberIds.length > 0 && selMemberIds.length === filteredMembers.length}
                      onChange={toggleAllMembers} /></th>
                    {["#", "Avatar", "Tên", "User ID", "SĐT", "Vai trò", "Kết quả"].map(h => <th key={h} style={TH_STYLE}>{h}</th>)}
                  </tr></thead>
                  <tbody>
                    {filteredMembers.length === 0 && (
                      <tr><td colSpan={8} style={{ ...TD_STYLE, textAlign: "center", color: "#94a3b8", padding: 28 }}>
                        {loadingMembers ? "Đang lấy thành viên..." : 'Nhập link/ID nhóm nguồn rồi nhấn "Lấy thành viên"'}
                      </td></tr>
                    )}
                    {filteredMembers.map((m, i) => {
                      const sel = selMemberIds.includes(m.userId);
                      return (
                        <tr key={m.userId} className={sel ? "row-sel" : "row-norm"}
                          onClick={() => toggleMember(m.userId)} style={{ cursor: "pointer" }}>
                          <td style={TD_STYLE} onClick={e => e.stopPropagation()}>
                            <input type="checkbox" style={{ accentColor: "#3b82f6" }} checked={sel} onChange={() => toggleMember(m.userId)} />
                          </td>
                          <td style={{ ...TD_STYLE, color: "#94a3b8", fontSize: 11 }}>{i + 1}</td>
                          <td style={TD_STYLE}><Avatar name={m.name} avatar={m.avatar} index={i} /></td>
                          <td style={{ ...TD_STYLE, fontWeight: 600 }}>{m.name || "—"}</td>
                          <td style={{ ...TD_STYLE, fontFamily: "monospace", fontSize: 10, color: "#94a3b8" }}>{m.userId}</td>
                          <td style={{ ...TD_STYLE, fontFamily: "monospace", fontSize: 11 }}>{m.phone || "—"}</td>
                          <td style={TD_STYLE}><RoleBadge role={m.role} /></td>
                          <td style={TD_STYLE}><ResultBadge status={inviteResults[m.userId]} /></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div style={{ padding: "8px 16px", borderTop: "1px solid #f1f5f9", background: "#fafafa", display: "flex", gap: 16, fontSize: 11, color: "#64748b", alignItems: "center", flexWrap: "wrap" }}>
                <span>Đã chọn: <b style={{ color: "#2563eb" }}>{selMemberIds.length}</b></span>
                <span>Tổng: <b style={{ color: "#0f172a" }}>{members.length}</b></span>
                {Object.keys(inviteResults).length > 0 && (
                  <>
                    <span style={{ color: "#15803d" }}>✓ {Object.values(inviteResults).filter(v => v === "all").length}</span>
                    <span style={{ color: "#a16207" }}>⚠ {Object.values(inviteResults).filter(v => v === "partial").length}</span>
                    <span style={{ color: "#b91c1c" }}>✗ {Object.values(inviteResults).filter(v => v === "fail").length}</span>
                  </>
                )}
                {members.length > 0 && (
                  <button onClick={() => { setMembers([]); setSelMemberIds([]); setInviteResults({}); setSourceInput(""); }}
                    style={{ marginLeft: "auto", padding: "4px 10px", borderRadius: 6, border: "1.5px solid #e2e8f0", background: "#fff", color: "#64748b", fontSize: 11, fontWeight: 600, cursor: "pointer" }}>
                    🗑 Xóa danh sách
                  </button>
                )}
              </div>
            </>
          )}
        </div>

        {/* ── LOGS ── */}
        {logs.length > 0 && (
          <div style={{ background: "#fff", borderRadius: 14, border: "1px solid #e2e8f0", overflow: "hidden", boxShadow: "0 1px 4px rgba(0,0,0,0.04)" }}>
            <div style={{ padding: "10px 16px", borderBottom: "1px solid #f1f5f9", background: "#fafafa", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <span style={{ fontWeight: 700, fontSize: 13, color: "#0f172a" }}>📊 Nhật ký</span>
              <button onClick={() => setLogs([])} style={{ padding: "3px 10px", borderRadius: 6, border: "1.5px solid #e2e8f0", background: "#fff", color: "#94a3b8", fontSize: 11, cursor: "pointer" }}>Xóa</button>
            </div>
            <div style={{ padding: "12px 16px" }}>
              {progress && (
                <div style={{ marginBottom: 12 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "#64748b", marginBottom: 5 }}>
                    <span style={{ fontWeight: 600 }}>{running ? "Đang chạy..." : "Hoàn tất"} — {progress.done}/{progress.total}</span>
                    <span style={{ fontWeight: 700, color: "#2563eb" }}>{pct}%</span>
                  </div>
                  <div style={{ background: "#f1f5f9", borderRadius: 99, height: 6, overflow: "hidden" }}>
                    <div style={{
                      width: `${pct}%`, height: "100%",
                      background: running ? "linear-gradient(90deg,#3b82f6,#2563eb)" : "#22c55e",
                      borderRadius: 99, transition: "width .4s",
                    }} />
                  </div>
                </div>
              )}
              <div style={{ maxHeight: 220, overflowY: "auto", display: "flex", flexDirection: "column", gap: 2 }}>
                {logs.map((l, i) => {
                  const c = logColors[l.type] || logColors.info;
                  return (
                    <div key={i} style={{
                      fontSize: 11, fontFamily: "monospace", padding: "4px 8px",
                      borderRadius: 6, background: c.bg, color: c.text,
                      display: "flex", gap: 8,
                    }}>
                      <span style={{ color: "#94a3b8", flexShrink: 0 }}>{l.time}</span>
                      <span>{l.msg}</span>
                    </div>
                  );
                })}
                <div ref={logsEndRef} />
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}