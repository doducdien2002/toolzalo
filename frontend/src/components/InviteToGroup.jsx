import { useState, useEffect, useRef, useCallback } from "react";
import { useStore } from "../store/useStore";

const BG  = ["#dbeafe","#fce7f3","#d1fae5","#fef3c7","#ede9fe","#fee2e2","#e0f2fe"];
const CLR = ["#2563eb","#db2777","#059669","#d97706","#7c3aed","#dc2626","#0284c7"];

/* ── Avatar: ưu tiên ảnh thật, fallback chữ cái ── */
const av = (letter, i, avatarUrl) => (
  <div style={{
    width: 28, height: 28, borderRadius: "50%", overflow: "hidden", flexShrink: 0,
    border: `1px solid ${CLR[i % 7]}55`, position: "relative",
  }}>
    {avatarUrl && (
      <img
        src={avatarUrl} alt=""
        style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
        onError={e => { e.target.style.display = "none"; }}
      />
    )}
    {!avatarUrl && (
      <div style={{
        width: "100%", height: "100%",
        background: `linear-gradient(135deg,${BG[i % 7]},${BG[(i + 2) % 7]})`,
        display: "flex", alignItems: "center", justifyContent: "center",
        fontSize: 10, fontWeight: 700, color: CLR[i % 7],
      }}>
        {(letter || "?")[0].toUpperCase()}
      </div>
    )}
  </div>
);

/* ════════════════════════════════
   CONFIG MODAL
════════════════════════════════ */
function ConfigModal({
  open, onClose,
  filterStatus, setFilterStatus,
  delayMin, setDelayMin,
  delayMax, setDelayMax,
  disabled,
}) {
  if (!open) return null;

  const overlay = {
    position: "fixed", inset: 0, zIndex: 1000,
    background: "rgba(0,0,0,0.45)",
    display: "flex", alignItems: "center", justifyContent: "center",
  };
  const box = {
    background: "#fff", border: "1px solid #e5e7eb", borderRadius: 12,
    width: 460, maxWidth: "95vw",
    boxShadow: "0 20px 60px rgba(0,0,0,0.2)",
    fontFamily: "var(--sans)",
  };
  const inp = {
    padding: "7px 10px", borderRadius: 7, border: "1px solid #d1d5db",
    background: "#f9fafb", color: "#111827", fontSize: 13,
    fontFamily: "inherit", outline: "none", boxSizing: "border-box",
  };

  return (
    <div style={overlay} onClick={onClose}>
      <div style={box} onClick={e => e.stopPropagation()}>
        <div style={{
          padding: "13px 18px", borderBottom: "1px solid #e5e7eb",
          display: "flex", alignItems: "center", justifyContent: "space-between",
        }}>
          <span style={{ fontWeight: 700, fontSize: 14, color: "#1f2937" }}>
            ⚙ Cấu hình mời bạn bè
          </span>
          <button onClick={onClose} style={{
            background: "none", border: "none", cursor: "pointer",
            fontSize: 22, color: "#9ca3af", lineHeight: 1,
          }}>×</button>
        </div>

        <div style={{ padding: "18px 20px", display: "flex", flexDirection: "column", gap: 20 }}>
          <div>
            <div style={{ fontSize: 12, fontWeight: 600, color: "#374151", marginBottom: 8 }}>
              Lọc tình trạng bạn bè
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              {["Tất cả tình trạng", "Live", "Die"].map(opt => (
                <button key={opt} onClick={() => !disabled && setFilterStatus(opt)} style={{
                  flex: 1, padding: "8px 10px", borderRadius: 7,
                  cursor: disabled ? "not-allowed" : "pointer",
                  border: `1.5px solid ${filterStatus === opt ? "#3b82f6" : "#d1d5db"}`,
                  background: filterStatus === opt ? "#eff6ff" : "#f9fafb",
                  color: filterStatus === opt ? "#2563eb" : "#6b7280",
                  fontSize: 12, fontWeight: 500,
                }}>
                  {opt}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div style={{ fontSize: 12, fontWeight: 600, color: "#374151", marginBottom: 8 }}>
              Delay ngẫu nhiên (giây)
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <input
                type="number" min={1} value={delayMin} disabled={disabled}
                onChange={e => setDelayMin(+e.target.value)}
                style={{ ...inp, width: 70, textAlign: "center" }}
              />
              <span style={{ color: "#9ca3af", fontSize: 16 }}>→</span>
              <input
                type="number" min={1} value={delayMax} disabled={disabled}
                onChange={e => setDelayMax(+e.target.value)}
                style={{ ...inp, width: 70, textAlign: "center" }}
              />
              <span style={{ fontSize: 11, color: "#9ca3af" }}>giây (random để tránh block)</span>
            </div>
          </div>
        </div>

        <div style={{
          padding: "12px 18px", borderTop: "1px solid #e5e7eb",
          display: "flex", justifyContent: "flex-end",
        }}>
          <button onClick={onClose} style={{
            padding: "8px 22px", borderRadius: 7, border: "none",
            background: "linear-gradient(135deg,#3b82f6,#2563eb)",
            color: "#fff", fontSize: 13, fontWeight: 600, cursor: "pointer",
            fontFamily: "inherit",
          }}>
            Lưu cấu hình
          </button>
        </div>
      </div>
    </div>
  );
}

/* ════════════════════════════════
   MAIN COMPONENT
════════════════════════════════ */
export default function InviteToGroup({ socket }) {
  const accounts            = useStore((s) => s.accounts);
  const selectedAccountIds  = useStore((s) => s.selectedAccountIds);
  const toggleSelectAccount = useStore((s) => s.toggleSelectAccount);

  const [tab,           setTab]          = useState("groups");
  const [groups,        setGroups]       = useState([]);
  const [friends,       setFriends]      = useState([]);
  const [selAccIds,     setSelAccIds]    = useState([]);
  const [selGroupIds,   setSelGroupIds]  = useState([]);
  const [selFriendIds,  setSelFriendIds] = useState([]);
  const [groupSearch,   setGroupSearch]  = useState("");
  const [friendSearch,  setFriendSearch] = useState("");
  const [filterStatus,  setFilterStatus] = useState("Tất cả tình trạng");
  const [running,       setRunning]      = useState(false);
  const [logs,          setLogs]         = useState([]);
  const [progress,      setProgress]     = useState(null);
  const [delayMin,      setDelayMin]     = useState(3);
  const [delayMax,      setDelayMax]     = useState(8);
  const [loadingGroups, setLoadingGroups]  = useState(false);
  const [loadingFriends,setLoadingFriends] = useState(false);
  const [inviteResults, setInviteResults]  = useState({});
  const [modalOpen,     setModalOpen]    = useState(false);

  const logsEndRef = useRef(null);

  useEffect(() => { setSelAccIds(selectedAccountIds); }, [selectedAccountIds]);

  const addLog = useCallback((msg, type = "info") => {
    setLogs(p => [...p, { time: new Date().toLocaleTimeString("vi-VN"), msg, type }]);
  }, []);

  useEffect(() => {
    if (!socket) return;
    const onFriendsList   = (d)   => { setLoadingFriends(false); setFriends(d || []); };
    const onFriendsError  = (err) => { setLoadingFriends(false); addLog(`⚠️ [Bạn bè] ${err.accountName||err.accountId}: ${err.message}`, "warn"); };
    const onGroupsList    = (d)   => { setLoadingGroups(false); setGroups(d || []); };
    const onGroupsError   = (err) => { setLoadingGroups(false); addLog(`⚠️ [Nhóm] ${err.accountName||err.accountId}: ${err.message}`, "warn"); };

    const onInviteProgress = (data) => {
      const { done, total, name, userId, groupResults = [] } = data;
      setProgress({ done, total });
      const nhom = groupResults.length || selGroupIds.length || 1;
      const detail = ` (${nhom}/${nhom} nhóm)`;
      addLog(`✅ [${done}/${total}] ${name}${detail}`, "success");
      setInviteResults(prev => ({ ...prev, [userId]: "success" }));
    };

    const onInviteDone = ({ total }) => {
      setRunning(false); setProgress(null);
      addLog(`🏁 Hoàn tất! Thành công: ${total}/${total} | Thất bại: 0`, "done");
    };

    const onInviteError = (err) => { setRunning(false); setProgress(null); addLog(`❌ Lỗi: ${err.message}`, "error"); };
    const onNeedLogin   = (d)   => { addLog(`🔐 Tài khoản "${d.accountName}" cần đăng nhập lại!`, "error"); };

    socket.on("friends:list",      onFriendsList);
    socket.on("friends:error",     onFriendsError);
    socket.on("groups:list",       onGroupsList);
    socket.on("groups:error",      onGroupsError);
    socket.on("invite:progress",   onInviteProgress);
    socket.on("invite:done",       onInviteDone);
    socket.on("invite:error",      onInviteError);
    socket.on("account:needLogin", onNeedLogin);
    return () => {
      socket.off("friends:list",      onFriendsList);
      socket.off("friends:error",     onFriendsError);
      socket.off("groups:list",       onGroupsList);
      socket.off("groups:error",      onGroupsError);
      socket.off("invite:progress",   onInviteProgress);
      socket.off("invite:done",       onInviteDone);
      socket.off("invite:error",      onInviteError);
      socket.off("account:needLogin", onNeedLogin);
    };
  }, [socket, addLog, selGroupIds]);

  useEffect(() => { logsEndRef.current?.scrollIntoView({ behavior: "smooth" }); }, [logs]);

  /* ── Load ── */
  const loadGroups = () => {
    if (!selAccIds.length) { addLog("⚠️ Chưa chọn tài khoản", "warn"); return; }
    setLoadingGroups(true); setGroups([]);
    socket?.emit("get:groups", { accountIds: selAccIds });
    addLog(`📥 Đang tải nhóm cho ${selAccIds.length} tài khoản...`);
  };
  const loadFriends = () => {
    if (!selAccIds.length) { addLog("⚠️ Chưa chọn tài khoản", "warn"); return; }
    setLoadingFriends(true); setFriends([]); setInviteResults({});
    socket?.emit("get:friends", { accountIds: selAccIds });
    addLog(`📥 Đang tải bạn bè cho ${selAccIds.length} tài khoản...`);
  };

  /* ── Filter ── */
  const filteredGroups  = groups.filter(g => g.name?.toLowerCase().includes(groupSearch.toLowerCase()));
  const filteredFriends = (() => {
    let list = friends;
    if (filterStatus !== "Tất cả tình trạng") list = list.filter(f => f.status === filterStatus);
    if (friendSearch) list = list.filter(f =>
      f.name?.toLowerCase().includes(friendSearch.toLowerCase()) || f.phone?.includes(friendSearch)
    );
    return list;
  })();

  /* ── Toggle ── */
  const toggleAcc     = (id) => toggleSelectAccount(id);
  const toggleAllAcc  = () => {
    const allSel = accounts.every(a => selAccIds.includes(a.accountId));
    accounts.forEach(a => {
      const isSel = selAccIds.includes(a.accountId);
      if (allSel ? isSel : !isSel) toggleSelectAccount(a.accountId);
    });
  };
  const toggleGroup      = id => setSelGroupIds(p  => p.includes(id) ? p.filter(x => x !== id) : [...p, id]);
  const toggleAllGroups  = ()  => setSelGroupIds(selGroupIds.length === filteredGroups.length ? [] : filteredGroups.map(g => g.groupId));
  const toggleFriend     = id => setSelFriendIds(p => p.includes(id) ? p.filter(x => x !== id) : [...p, id]);
  const toggleAllFriends = ()  => setSelFriendIds(selFriendIds.length === filteredFriends.length ? [] : filteredFriends.map(f => f.userId));

  /* ── Run / Stop ── */
  const canRun = !running && selAccIds.length > 0 && selGroupIds.length > 0 && selFriendIds.length > 0;

  const handleRun = () => {
    if (!canRun) {
      if (!selAccIds.length)         addLog("⚠️ Chưa chọn tài khoản", "warn");
      else if (!selGroupIds.length)  addLog("⚠️ Chưa chọn nhóm đích", "warn");
      else if (!selFriendIds.length) addLog("⚠️ Chưa chọn bạn bè cần mời", "warn");
      return;
    }
    const selectedFriends = friends.filter(f => selFriendIds.includes(f.userId));
    setRunning(true); setLogs([]); setInviteResults({});
    setProgress({ done: 0, total: selFriendIds.length });
    addLog(`🚀 Bắt đầu mời ${selFriendIds.length} bạn vào ${selGroupIds.length} nhóm...`);
    socket?.emit("invite:send", {
      accountIds: selAccIds,
      friends:    selectedFriends.map(f => ({ userId: f.userId, name: f.name })),
      groupIds:   selGroupIds,
      delayMin:   Number(delayMin),
      delayMax:   Number(delayMax),
    });
  };
  const handleStop = () => {
    socket?.emit("invite:stop");
    setRunning(false); setProgress(null);
    addLog("⏹️ Đã gửi lệnh dừng", "warn");
  };

  const pct = progress?.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0;
  const connected = socket?.connected;

  /* ── Shared styles ── */
  const section   = { background: "#fff", border: "1px solid #e5e7eb", borderRadius: 10, overflow: "hidden", boxShadow: "0 1px 3px rgba(0,0,0,0.04)" };
  const sHead     = { padding: "9px 12px", borderBottom: "1px solid #f3f4f6", fontWeight: 600, fontSize: 12, color: "#374151", background: "#fafafa", display: "flex", alignItems: "center", gap: 8 };
  const sBadge    = { background: "#eff6ff", color: "#2563eb", borderRadius: 10, padding: "1px 7px", fontSize: 11, fontWeight: 500 };
  const th        = { background: "#f9fafb", color: "#6b7280", fontWeight: 600, fontSize: 11, textTransform: "uppercase", letterSpacing: "0.07em", padding: "8px 10px", textAlign: "left", borderBottom: "1px solid #e5e7eb", position: "sticky", top: 0, whiteSpace: "nowrap" };
  const td        = { padding: "7px 10px", borderBottom: "1px solid #f3f4f6", fontSize: 12, verticalAlign: "middle" };
  const footerBar = { background: "#f9fafb", borderTop: "1px solid #f3f4f6", padding: "6px 12px", fontSize: 11, color: "#9ca3af", display: "flex", gap: 16, alignItems: "center", flexWrap: "wrap" };
  const fVal      = { color: "#2563eb", fontWeight: 600 };
  const inp       = { padding: "6px 9px", borderRadius: 7, border: "1px solid #d1d5db", background: "#fff", fontSize: 12, fontFamily: "inherit", outline: "none" };
  const btnSec    = { background: "#fff", color: "#374151", border: "1px solid #d1d5db", borderRadius: 7, padding: "5px 12px", fontSize: 12, fontWeight: 500, cursor: "pointer", fontFamily: "inherit" };
  const btnLoad   = { background: "#f0fdf4", color: "#16a34a", border: "1px solid #bbf7d0", borderRadius: 7, padding: "5px 12px", fontSize: 12, fontWeight: 500, cursor: "pointer", fontFamily: "inherit" };

  const inviteStatusBadge = (userId) => {
    const s = inviteResults[userId];
    if (!s) return null;
    return (
      <span style={{ background: "#f0fdf4", color: "#16a34a", border: "1px solid #bbf7d0", borderRadius: 10, padding: "1px 7px", fontSize: 10, fontWeight: 500 }}>
        ✅ Đã mời
      </span>
    );
  };

  return (
    <div style={{ fontFamily: "var(--sans)", background: "#f0f2f5", minHeight: "100vh", fontSize: 13, color: "#111827" }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Inter:wght@300;400;450;500;600;700;800&display=swap');
        *{box-sizing:border-box;margin:0;padding:0}
        ::-webkit-scrollbar{width:5px;height:5px}
        ::-webkit-scrollbar-track{background:#f3f4f6}
        ::-webkit-scrollbar-thumb{background:#d1d5db;border-radius:4px}
        .ir:hover{background:#f9fafb!important}
        .is{background:#eff6ff!important}
        .is:hover{background:#dbeafe!important}
        .ii:focus{border-color:#3b82f6!important;box-shadow:0 0 0 3px rgba(59,130,246,.1)!important;outline:none}
        .itab{padding:7px 16px;font-size:12px;font-weight:500;border:none;border-bottom:2px solid transparent;background:none;cursor:pointer;color:#6b7280;font-family:inherit;transition:all .15s}
        .itab.active{color:#2563eb;border-bottom-color:#2563eb;font-weight:600}
        .itab:hover:not(.active){color:#374151}
        .btn-cfg:hover{background:#f3f4f6!important}
        .btn-run:hover{opacity:.92}
        .btn-stop:hover{background:#fee2e2!important}
      `}</style>

      <ConfigModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        filterStatus={filterStatus} setFilterStatus={setFilterStatus}
        delayMin={delayMin} setDelayMin={setDelayMin}
        delayMax={delayMax} setDelayMax={setDelayMax}
        disabled={running}
      />

      {/* ══ FLOATING ACTION BAR ══ */}
      <div style={{
        position: "sticky", top: 0, zIndex: 20,
        display: "flex", gap: 8, alignItems: "center", justifyContent: "flex-end",
        margin: "12px 12px 0",
        background: "#fff", border: "1px solid #e5e7eb", borderRadius: 10,
        padding: "10px 12px", boxShadow: "0 10px 26px rgba(15,23,42,0.05)",
      }}>
        {connected
          ? <span style={{ fontSize: 10, background: "#f0fdf4", color: "#16a34a", border: "1px solid #bbf7d0", borderRadius: 8, padding: "1px 7px" }}>● Online</span>
          : <span style={{ fontSize: 10, background: "#fef2f2", color: "#dc2626", border: "1px solid #fecaca", borderRadius: 8, padding: "1px 7px" }}>● Offline</span>
        }
        <button
          onClick={() => setModalOpen(true)}
          disabled={running}
          style={{
            height: 36, padding: "0 15px", borderRadius: 8, fontSize: 13, fontWeight: 800,
            border: "1px solid #dbe3ef", background: "#fff",
            color: running ? "#9ca3af" : "#374151",
            cursor: running ? "not-allowed" : "pointer", fontFamily: "inherit",
          }}
        >
          ⚙ Cấu hình
        </button>
        {running ? (
          <button onClick={handleStop} style={{
            height: 36, padding: "0 15px", borderRadius: 8, fontSize: 13, fontWeight: 800,
            border: "1px solid #ef4444", background: "#ef4444", color: "#fff",
            cursor: "pointer", fontFamily: "inherit",
          }}>
            ⏹ Dừng
          </button>
        ) : (
          <button onClick={handleRun} disabled={!canRun} style={{
            height: 36, padding: "0 15px", borderRadius: 8, fontSize: 13, fontWeight: 800,
            border: `1px solid ${canRun ? "#7ea2f6" : "#dbe4f1"}`,
            background: canRun ? "#7ea2f6" : "#dbe4f1",
            color: canRun ? "#fff" : "#94a3b8",
            cursor: canRun ? "pointer" : "not-allowed",
            fontFamily: "inherit", whiteSpace: "nowrap",
          }}>
            {canRun ? `▶ Chạy (${selFriendIds.length} bạn × ${selGroupIds.length} nhóm)` : "▶ Chạy"}
          </button>
        )}
      </div>

      <div style={{ padding: 12, display: "flex", flexDirection: "column", gap: 12 }}>

        {/* ── Quản lý tài khoản ── */}
        <div style={section}>
          <div style={{ ...sHead, justifyContent: "space-between" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              👤 Quản lý tài khoản
              <span style={sBadge}>{selAccIds.length}/{accounts.length} đã chọn</span>
            </div>
          </div>
          <div style={{ overflowX: "auto", maxHeight: 240, overflowY: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead><tr>
                <th style={{ ...th, width: 36 }}>
                  <input type="checkbox" style={{ accentColor: "#3b82f6" }}
                    checked={accounts.length > 0 && accounts.every(a => selAccIds.includes(a.accountId))}
                    onChange={toggleAllAcc} />
                </th>
                <th style={th}>STT</th>
                <th style={th}>Avatar</th>
                <th style={th}>Tên</th>
                <th style={th}>SĐT</th>
                <th style={th}>Tình Trạng</th>
              </tr></thead>
              <tbody>
                {accounts.length === 0 && (
                  <tr><td colSpan={6} style={{ ...td, textAlign: "center", color: "#9ca3af", padding: 20 }}>
                    Chưa có tài khoản nào. Thêm tài khoản ở sidebar.
                  </td></tr>
                )}
                {accounts.map((a, i) => {
                  const sel = selAccIds.includes(a.accountId);
                  return (
                    <tr key={a.accountId} className={sel ? "is" : "ir"} onClick={() => toggleAcc(a.accountId)} style={{ cursor: "pointer" }}>
                      <td style={td} onClick={e => e.stopPropagation()}>
                        <input type="checkbox" style={{ accentColor: "#3b82f6" }} checked={sel} onChange={() => toggleAcc(a.accountId)} />
                      </td>
                      <td style={{ ...td, color: "#9ca3af" }}>{i + 1}</td>
                      <td style={td}>{av(a.name || "?", i, a.avatar || a.avatarUrl)}</td>
                      <td style={{ ...td, fontWeight: 500 }}>{a.name || "—"}</td>
                      <td style={{ ...td, fontFamily: "monospace", fontSize: 11 }}>{a.phone || "—"}</td>
                      <td style={td}>
                        <span style={{
                          background: a.status === "Live" ? "#f0fdf4" : "#fef2f2",
                          color: a.status === "Live" ? "#16a34a" : "#dc2626",
                          border: `1px solid ${a.status === "Live" ? "#bbf7d0" : "#fecaca"}`,
                          borderRadius: 10, padding: "1px 8px", fontSize: 10, fontWeight: 500,
                        }}>{a.status || "—"}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div style={footerBar}>
            <span>Đã chọn: <b style={fVal}>{selAccIds.length}</b></span>
            <span>Tất cả: <b style={fVal}>{accounts.length}</b></span>
            <div style={{ marginLeft: "auto", display: "flex", gap: 6 }}>
              <button style={btnLoad} onClick={loadGroups} disabled={running || loadingGroups}>
                {loadingGroups ? "⏳ Đang tải..." : "📋 Tải nhóm"}
              </button>
              <button style={btnLoad} onClick={loadFriends} disabled={running || loadingFriends}>
                {loadingFriends ? "⏳ Đang tải..." : "👥 Tải bạn bè"}
              </button>
            </div>
          </div>
        </div>

        {/* ── Tabs nhóm / bạn bè ── */}
        <div style={section}>
          <div style={{ borderBottom: "1px solid #e5e7eb", display: "flex", alignItems: "center", paddingLeft: 4 }}>
            <button className={`itab${tab === "groups" ? " active" : ""}`} onClick={() => setTab("groups")}>
              📋 Nhóm đích {selGroupIds.length > 0 && <span style={{ ...sBadge, marginLeft: 4 }}>{selGroupIds.length}</span>}
            </button>
            <button className={`itab${tab === "friends" ? " active" : ""}`} onClick={() => setTab("friends")}>
              👥 Bạn bè cần mời {selFriendIds.length > 0 && <span style={{ ...sBadge, marginLeft: 4 }}>{selFriendIds.length}</span>}
            </button>
            <div style={{ marginLeft: "auto", padding: "6px 10px" }}>
              <input className="ii" placeholder="🔍 Tìm kiếm..."
                value={tab === "groups" ? groupSearch : friendSearch}
                onChange={e => tab === "groups" ? setGroupSearch(e.target.value) : setFriendSearch(e.target.value)}
                style={{ ...inp, width: 200 }} />
            </div>
          </div>

          {/* Tab nhóm */}
          {tab === "groups" && (
            <>
              <div style={{ overflowX: "auto", maxHeight: 300, overflowY: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse" }}>
                  <thead><tr>
                    <th style={{ ...th, width: 36 }}><input type="checkbox" style={{ accentColor: "#3b82f6" }} checked={selGroupIds.length > 0 && selGroupIds.length === filteredGroups.length} onChange={toggleAllGroups} /></th>
                    <th style={th}>STT</th>
                    <th style={th}>Avatar</th>
                    <th style={th}>Tên nhóm</th>
                    <th style={th}>Thành viên</th>
                    <th style={th}>Tài khoản</th>
                    <th style={th}>Group ID</th>
                  </tr></thead>
                  <tbody>
                    {filteredGroups.length === 0 && (
                      <tr><td colSpan={7} style={{ ...td, textAlign: "center", color: "#9ca3af", padding: 20 }}>
                        {loadingGroups ? "Đang tải nhóm..." : "Chưa có nhóm. Chọn tài khoản và nhấn \"Tải nhóm\""}
                      </td></tr>
                    )}
                    {filteredGroups.map((g, i) => {
                      const sel = selGroupIds.includes(g.groupId);
                      return (
                        <tr key={g.groupId} className={sel ? "is" : "ir"} onClick={() => toggleGroup(g.groupId)} style={{ cursor: "pointer" }}>
                          <td style={td} onClick={e => e.stopPropagation()}><input type="checkbox" style={{ accentColor: "#3b82f6" }} checked={sel} onChange={() => toggleGroup(g.groupId)} /></td>
                          <td style={{ ...td, color: "#9ca3af" }}>{i + 1}</td>
                          <td style={td}>{av(g.name || "G", i, g.avatar || g.avatarUrl)}</td>
                          <td style={{ ...td, fontWeight: 500, maxWidth: 220, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{g.name}</td>
                          <td style={{ ...td, fontFamily: "monospace", color: "#d97706", fontWeight: 600 }}>{g.totalMember}</td>
                          <td style={{ ...td, fontSize: 11, color: "#6b7280" }}>{g.ownerName || g.accountId}</td>
                          <td style={{ ...td, fontFamily: "monospace", fontSize: 10, color: "#9ca3af" }}>{g.groupId}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div style={footerBar}>
                <span>Đã chọn: <b style={fVal}>{selGroupIds.length}</b></span>
                <span>Tất cả: <b style={fVal}>{groups.length}</b></span>
                {selGroupIds.length > 0 && <span style={{ color: "#2563eb", fontSize: 11 }}>Sẽ mời vào {selGroupIds.length} nhóm cùng lúc</span>}
              </div>
            </>
          )}

          {/* Tab bạn bè */}
          {tab === "friends" && (
            <>
              <div style={{ overflowX: "auto", maxHeight: 300, overflowY: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse" }}>
                  <thead><tr>
                    <th style={{ ...th, width: 36 }}><input type="checkbox" style={{ accentColor: "#3b82f6" }} checked={selFriendIds.length > 0 && selFriendIds.length === filteredFriends.length} onChange={toggleAllFriends} /></th>
                    <th style={th}>STT</th>
                    <th style={th}>Avatar</th>
                    <th style={th}>Tên</th>
                    <th style={th}>SĐT</th>
                    <th style={th}>Giới tính</th>
                    <th style={th}>Ngày sinh</th>
                    <th style={th}>Lần tương tác</th>
                    <th style={th}>Tình trạng</th>
                    <th style={th}>Kết quả mời</th>
                  </tr></thead>
                  <tbody>
                    {filteredFriends.length === 0 && (
                      <tr><td colSpan={10} style={{ ...td, textAlign: "center", color: "#9ca3af", padding: 20 }}>
                        {loadingFriends ? "Đang tải bạn bè..." : "Chưa có bạn bè. Chọn tài khoản và nhấn \"Tải bạn bè\""}
                      </td></tr>
                    )}
                    {filteredFriends.map((f, i) => {
                      const sel = selFriendIds.includes(f.userId);
                      return (
                        <tr key={f.userId} className={sel ? "is" : "ir"} onClick={() => toggleFriend(f.userId)} style={{ cursor: "pointer" }}>
                          <td style={td} onClick={e => e.stopPropagation()}><input type="checkbox" style={{ accentColor: "#3b82f6" }} checked={sel} onChange={() => toggleFriend(f.userId)} /></td>
                          <td style={{ ...td, color: "#9ca3af" }}>{i + 1}</td>
                          <td style={td}>{av(f.name || "?", i, f.avatar || f.avatarUrl)}</td>
                          <td style={{ ...td, fontWeight: 500 }}>{f.name || "—"}</td>
                          <td style={{ ...td, fontFamily: "monospace", fontSize: 11 }}>{f.phone || "—"}</td>
                          <td style={{ ...td, fontSize: 11 }}>{f.gender || "—"}</td>
                          <td style={{ ...td, fontSize: 11, color: "#6b7280" }}>{f.dob || "—"}</td>
                          <td style={{ ...td, fontSize: 11, color: "#6b7280" }}>{f.lastInteract || "—"}</td>
                          <td style={td}>
                            <span style={{
                              background: f.status === "Live" ? "#f0fdf4" : "#fef2f2",
                              color: f.status === "Live" ? "#16a34a" : "#dc2626",
                              border: `1px solid ${f.status === "Live" ? "#bbf7d0" : "#fecaca"}`,
                              borderRadius: 10, padding: "1px 8px", fontSize: 10, fontWeight: 500,
                            }}>{f.status || "—"}</span>
                          </td>
                          <td style={td}>{inviteStatusBadge(f.userId) || <span style={{ color: "#9ca3af", fontSize: 10 }}>Chưa mời</span>}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div style={footerBar}>
                <span>Đã chọn: <b style={fVal}>{selFriendIds.length}</b></span>
                <span>Tất cả: <b style={fVal}>{friends.length}</b></span>
                {Object.keys(inviteResults).length > 0 && (
                  <span style={{ color: "#16a34a" }}>✅ {Object.keys(inviteResults).length} đã mời thành công</span>
                )}
              </div>
            </>
          )}
        </div>

        {/* ── Log ── */}
        {logs.length > 0 && (
          <div style={section}>
            <div style={{ ...sHead, justifyContent: "space-between" }}>
              <span>📊 Nhật ký</span>
              <button onClick={() => setLogs([])} style={{ ...btnSec, fontSize: 11, padding: "2px 8px" }}>Xóa</button>
            </div>
            <div style={{ padding: "8px 12px" }}>
              {progress && (
                <div style={{ marginBottom: 8 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "#6b7280", marginBottom: 4 }}>
                    <span>{running ? "Đang chạy..." : "Hoàn tất"} — {progress.done}/{progress.total}</span>
                    <span>{pct}%</span>
                  </div>
                  <div style={{ background: "#e5e7eb", borderRadius: 6, height: 7, overflow: "hidden" }}>
                    <div style={{ width: `${pct}%`, height: "100%", background: "linear-gradient(90deg,#3b82f6,#2563eb)", borderRadius: 6, transition: "width .4s" }} />
                  </div>
                </div>
              )}
              <div style={{ maxHeight: 200, overflowY: "auto", display: "flex", flexDirection: "column", gap: 2 }}>
                {logs.map((l, i) => (
                  <div key={i} style={{
                    fontSize: 11, fontFamily: "monospace", padding: "3px 6px", borderRadius: 5,
                    color:      l.type === "success" ? "#16a34a" : l.type === "error" ? "#dc2626" : l.type === "warn" ? "#d97706" : l.type === "done" ? "#2563eb" : "#374151",
                    background: l.type === "success" ? "#f0fdf4" : l.type === "error" ? "#fef2f2" : l.type === "warn" ? "#fefce8" : l.type === "done" ? "#eff6ff" : "#f9fafb",
                  }}>
                    <span style={{ color: "#9ca3af", marginRight: 8 }}>{l.time}</span>{l.msg}
                  </div>
                ))}
                <div ref={logsEndRef} />
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
