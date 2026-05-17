import { useState, useEffect, useRef, useCallback } from "react";
import { io } from "socket.io-client";

// ── Đổi URL này nếu cần ──────────────────────────────────────────────────────
const SOCKET_URL = import.meta.env.VITE_API_URL || "http://localhost:5000";

const BG  = ["#dbeafe","#fce7f3","#d1fae5","#fef3c7","#ede9fe","#fee2e2","#e0f2fe"];
const CLR = ["#2563eb","#db2777","#059669","#d97706","#7c3aed","#dc2626","#0284c7"];

const av = (letter, i) => (
  <div style={{ width:28, height:28, borderRadius:"50%", background:`linear-gradient(135deg,${BG[i%7]},${BG[(i+2)%7]})`, border:`1px solid ${CLR[i%7]}55`, display:"flex", alignItems:"center", justifyContent:"center", fontSize:10, fontWeight:700, color:CLR[i%7], flexShrink:0 }}>
    {(letter||"?")[0].toUpperCase()}
  </div>
);

export default function InviteToGroup() {
  const [tab,          setTab]          = useState("groups");
  const [accounts,     setAccounts]     = useState([]);
  const [groups,       setGroups]       = useState([]);
  const [friends,      setFriends]      = useState([]);
  const [selAccIds,    setSelAccIds]    = useState([]);
  const [selGroupIds,  setSelGroupIds]  = useState([]);
  const [selFriendIds, setSelFriendIds] = useState([]);
  const [groupSearch,  setGroupSearch]  = useState("");
  const [friendSearch, setFriendSearch] = useState("");
  const [filterStatus, setFilterStatus] = useState("Tất cả tình trạng");
  const [running,      setRunning]      = useState(false);
  const [logs,         setLogs]         = useState([]);
  const [progress,     setProgress]     = useState(null);
  const [delayMin,     setDelayMin]     = useState(3);
  const [delayMax,     setDelayMax]     = useState(8);
  const [loadingAccs,  setLoadingAccs]  = useState(false);
  const [loadingGroups,setLoadingGroups]= useState(false);
  const [loadingFriends,setLoadingFriends]= useState(false);
  const [inviteResults, setInviteResults] = useState({}); // { userId: "success"|"fail"|"partial" }

  const socketRef = useRef(null);
  const logsEndRef = useRef(null);

  // ── Socket setup ──────────────────────────────────────────────────────────
  useEffect(() => {
    const socket = io(SOCKET_URL, { transports: ["websocket"] });
    socketRef.current = socket;

    socket.on("connect", () => {
      console.log("[Socket] Connected:", socket.id);
      setLoadingAccs(true);
      socket.emit("get:accounts");
    });

    socket.on("accounts", (data) => {
      setLoadingAccs(false);
      setAccounts(data || []);
    });

    socket.on("friends:list", (data) => {
      setLoadingFriends(false);
      setFriends(data || []);
    });

    socket.on("friends:error", (err) => {
      setLoadingFriends(false);
      addLog(`⚠️ [Bạn bè] ${err.accountName || err.accountId}: ${err.message}`, "warn");
    });

    socket.on("groups:list", (data) => {
      setLoadingGroups(false);
      setGroups(data || []);
    });

    socket.on("groups:error", (err) => {
      setLoadingGroups(false);
      addLog(`⚠️ [Nhóm] ${err.accountName || err.accountId}: ${err.message}`, "warn");
    });

    // ── Invite progress events ──
    socket.on("invite:progress", (data) => {
      const { done, total, name, userId, success, partial, error, groupResults = [] } = data;
      setProgress({ done, total });
      const statusIcon = success ? "✅" : partial ? "⚠️" : "❌";
      const detail = groupResults.length
        ? ` (${groupResults.filter(r=>r.success).length}/${groupResults.length} nhóm)`
        : error ? ` — ${error}` : "";
      const type = success ? "success" : partial ? "warn" : "error";
      addLog(`${statusIcon} [${done}/${total}] ${name}${detail}`, type);
      setInviteResults(prev => ({ ...prev, [userId]: success ? "success" : partial ? "partial" : "fail" }));
    });

    socket.on("invite:done", ({ total, successCount, failCount }) => {
      setRunning(false);
      setProgress(null);
      addLog(`🏁 Hoàn tất! Thành công: ${successCount}/${total} | Thất bại: ${failCount}`, "done");
    });

    socket.on("invite:error", (err) => {
      setRunning(false);
      setProgress(null);
      addLog(`❌ Lỗi: ${err.message}`, "error");
    });

    socket.on("account:needLogin", (data) => {
      addLog(`🔐 Tài khoản "${data.accountName}" cần đăng nhập lại!`, "error");
    });

    socket.on("disconnect", () => console.log("[Socket] Disconnected"));

    return () => socket.disconnect();
  }, [addLog]);

  // Auto-scroll logs
  useEffect(() => {
    logsEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [logs]);

  const addLog = useCallback((msg, type = "info") => {
    setLogs(p => [...p, { time: new Date().toLocaleTimeString("vi-VN"), msg, type }]);
  }, []);

  // ── Load data ─────────────────────────────────────────────────────────────
  const loadGroups = () => {
    if (!selAccIds.length) { addLog("⚠️ Chưa chọn tài khoản để tải nhóm", "warn"); return; }
    setLoadingGroups(true);
    setGroups([]);
    socketRef.current?.emit("get:groups", { accountIds: selAccIds });
    addLog(`📥 Đang tải nhóm cho ${selAccIds.length} tài khoản...`);
  };

  const loadFriends = () => {
    if (!selAccIds.length) { addLog("⚠️ Chưa chọn tài khoản để tải bạn bè", "warn"); return; }
    setLoadingFriends(true);
    setFriends([]);
    setInviteResults({});
    socketRef.current?.emit("get:friends", { accountIds: selAccIds });
    addLog(`📥 Đang tải bạn bè cho ${selAccIds.length} tài khoản...`);
  };

  // ── Toggle helpers ────────────────────────────────────────────────────────
  const filteredGroups  = groups.filter(g  => g.name?.toLowerCase().includes(groupSearch.toLowerCase()));
  const filteredFriends = (() => {
    let list = friends;
    if (filterStatus !== "Tất cả tình trạng") list = list.filter(f => f.status === filterStatus);
    if (friendSearch) list = list.filter(f => f.name?.toLowerCase().includes(friendSearch.toLowerCase()) || f.phone?.includes(friendSearch));
    return list;
  })();

  const toggleAcc    = id => setSelAccIds(p    => p.includes(id) ? p.filter(x=>x!==id) : [...p, id]);
  const toggleAllAcc = ()  => setSelAccIds(selAccIds.length === accounts.length ? [] : accounts.map(a => a.accountId));
  const toggleGroup  = id => setSelGroupIds(p  => p.includes(id) ? p.filter(x=>x!==id) : [...p, id]);
  const toggleAllGroups = () => setSelGroupIds(selGroupIds.length === filteredGroups.length ? [] : filteredGroups.map(g => g.groupId));
  const toggleFriend = id => setSelFriendIds(p => p.includes(id) ? p.filter(x=>x!==id) : [...p, id]);
  const toggleAllFriends = () => setSelFriendIds(selFriendIds.length === filteredFriends.length ? [] : filteredFriends.map(f => f.userId));

  // ── Run / Stop ────────────────────────────────────────────────────────────
  const handleRun = () => {
    if (!selAccIds.length)    { addLog("⚠️ Chưa chọn tài khoản", "warn"); return; }
    if (!selGroupIds.length)  { addLog("⚠️ Chưa chọn nhóm đích", "warn"); return; }
    if (!selFriendIds.length) { addLog("⚠️ Chưa chọn bạn bè cần mời", "warn"); return; }

    const selectedFriends = friends.filter(f => selFriendIds.includes(f.userId));
    setRunning(true);
    setLogs([]);
    setInviteResults({});
    setProgress({ done: 0, total: selFriendIds.length });
    addLog(`🚀 Bắt đầu mời ${selFriendIds.length} bạn vào ${selGroupIds.length} nhóm...`, "info");

    socketRef.current?.emit("invite:send", {
      accountIds: selAccIds,
      friends:    selectedFriends.map(f => ({ userId: f.userId, name: f.name })),
      groupIds:   selGroupIds,
      delayMin:   Number(delayMin),
      delayMax:   Number(delayMax),
    });
  };

  const handleStop = () => {
    socketRef.current?.emit("invite:stop");
    setRunning(false);
    setProgress(null);
    addLog("⏹️ Đã gửi lệnh dừng", "warn");
  };

  const pct = progress && progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0;

  /* ── Shared styles ── */
  const section   = { background:"#fff", border:"1px solid #e5e7eb", borderRadius:10, overflow:"hidden", boxShadow:"0 1px 3px rgba(0,0,0,0.04)" };
  const sHead     = { padding:"9px 12px", borderBottom:"1px solid #f3f4f6", fontWeight:600, fontSize:12, color:"#374151", background:"#fafafa", display:"flex", alignItems:"center", gap:8 };
  const sBadge    = { background:"#eff6ff", color:"#2563eb", borderRadius:10, padding:"1px 7px", fontSize:11, fontWeight:500 };
  const th        = { background:"#f9fafb", color:"#6b7280", fontWeight:600, fontSize:11, textTransform:"uppercase", letterSpacing:"0.07em", padding:"8px 10px", textAlign:"left", borderBottom:"1px solid #e5e7eb", position:"sticky", top:0, whiteSpace:"nowrap" };
  const td        = { padding:"7px 10px", borderBottom:"1px solid #f3f4f6", fontSize:12, verticalAlign:"middle" };
  const footerBar = { background:"#f9fafb", borderTop:"1px solid #f3f4f6", padding:"6px 12px", fontSize:11, color:"#9ca3af", display:"flex", gap:16, alignItems:"center", flexWrap:"wrap" };
  const fVal      = { color:"#2563eb", fontWeight:600 };
  const inp       = { padding:"6px 9px", borderRadius:7, border:"1px solid #d1d5db", background:"#fff", fontSize:12, fontFamily:"inherit", outline:"none" };
  const btnSec    = { background:"#fff", color:"#374151", border:"1px solid #d1d5db", borderRadius:7, padding:"5px 12px", fontSize:12, fontWeight:500, cursor:"pointer", fontFamily:"inherit" };
  const btnLoad   = { background:"#f0fdf4", color:"#16a34a", border:"1px solid #bbf7d0", borderRadius:7, padding:"5px 12px", fontSize:12, fontWeight:500, cursor:"pointer", fontFamily:"inherit" };

  const inviteStatusBadge = (userId) => {
    const s = inviteResults[userId];
    if (!s) return null;
    const cfg = {
      success: { bg:"#f0fdf4", color:"#16a34a", border:"#bbf7d0", label:"✅ Đã mời" },
      partial:  { bg:"#fefce8", color:"#d97706", border:"#fde68a", label:"⚠️ Một phần" },
      fail:     { bg:"#fef2f2", color:"#dc2626", border:"#fecaca", label:"❌ Thất bại" },
    }[s];
    return <span style={{ background:cfg.bg, color:cfg.color, border:`1px solid ${cfg.border}`, borderRadius:10, padding:"1px 7px", fontSize:10, fontWeight:500 }}>{cfg.label}</span>;
  };

  return (
    <div style={{ fontFamily:"'Inter','Segoe UI',sans-serif", background:"#f0f2f5", minHeight:"100vh", fontSize:13, color:"#111827" }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap');
        *{box-sizing:border-box;margin:0;padding:0}
        ::-webkit-scrollbar{width:5px;height:5px}
        ::-webkit-scrollbar-track{background:#f3f4f6}
        ::-webkit-scrollbar-thumb{background:#d1d5db;border-radius:4px}
        ::-webkit-scrollbar-thumb:hover{background:#3b82f6}
        .ir:hover{background:#f9fafb!important}
        .is{background:#eff6ff!important}
        .is:hover{background:#dbeafe!important}
        .ii:focus{border-color:#3b82f6!important;box-shadow:0 0 0 3px rgba(59,130,246,.1)!important;outline:none}
        .ibs:hover{background:#f3f4f6!important}
        .itab{padding:7px 16px;font-size:12px;font-weight:500;border:none;border-bottom:2px solid transparent;background:none;cursor:pointer;color:#6b7280;font-family:inherit;transition:all .15s}
        .itab.active{color:#2563eb;border-bottom-color:#2563eb;font-weight:600}
        .itab:hover{color:#374151}
        @keyframes spin{to{transform:rotate(360deg)}}
      `}</style>

      {/* ── Header ── */}
      <div style={{ background:"#fff", borderBottom:"1px solid #e5e7eb", padding:"9px 16px", display:"flex", alignItems:"center", gap:10 }}>
        <div style={{ width:8, height:8, borderRadius:"50%", background:"#3b82f6", boxShadow:"0 0 8px #3b82f688" }} />
        <span style={{ fontWeight:700, fontSize:14, color:"#1f2937" }}>MỜI BẠN BÈ VÀO NHÓM</span>
        {socketRef.current?.connected
          ? <span style={{ fontSize:10, background:"#f0fdf4", color:"#16a34a", border:"1px solid #bbf7d0", borderRadius:8, padding:"1px 7px" }}>● Đã kết nối</span>
          : <span style={{ fontSize:10, background:"#fef2f2", color:"#dc2626", border:"1px solid #fecaca", borderRadius:8, padding:"1px 7px" }}>● Chưa kết nối</span>
        }
        <div style={{ marginLeft:"auto", display:"flex", gap:8 }}>
          {running
            ? <button onClick={handleStop} style={{ background:"#fef2f2", color:"#dc2626", border:"1px solid #fecaca", borderRadius:7, padding:"6px 16px", fontWeight:600, fontSize:12, cursor:"pointer", fontFamily:"inherit" }}>⏹ Dừng</button>
            : <button onClick={handleRun}  style={{ background:"linear-gradient(135deg,#3b82f6,#2563eb)", color:"#fff", border:"none", borderRadius:7, padding:"6px 18px", fontWeight:600, fontSize:12, cursor:"pointer", fontFamily:"inherit" }}>
                ▶ Chạy ({selFriendIds.length} bạn × {selGroupIds.length} nhóm)
              </button>
          }
        </div>
      </div>

      <div style={{ padding:12, display:"flex", flexDirection:"column", gap:12 }}>

        {/* ── Cấu hình ── */}
        <div style={section}>
          <div style={sHead}>⚙ Cấu hình</div>
          <div style={{ display:"flex", gap:14, padding:"10px 14px", flexWrap:"wrap", alignItems:"flex-end" }}>
            <div>
              <div style={{ fontSize:11, color:"#6b7280", fontWeight:500, marginBottom:4 }}>Lọc tình trạng</div>
              <select className="ii" value={filterStatus} onChange={e=>setFilterStatus(e.target.value)} style={{ ...inp, minWidth:170 }}>
                <option>Tất cả tình trạng</option><option>Live</option><option>Die</option>
              </select>
            </div>
            <div>
              <div style={{ fontSize:11, color:"#6b7280", fontWeight:500, marginBottom:4 }}>Delay (giây)</div>
              <div style={{ display:"flex", alignItems:"center", gap:6 }}>
                <input type="number" className="ii" value={delayMin} onChange={e=>setDelayMin(e.target.value)} style={{ ...inp, width:60 }} />
                <span style={{ color:"#9ca3af" }}>–</span>
                <input type="number" className="ii" value={delayMax} onChange={e=>setDelayMax(e.target.value)} style={{ ...inp, width:60 }} />
              </div>
            </div>
          </div>
        </div>

        {/* ── Quản lý tài khoản ── */}
        <div style={section}>
          <div style={sHead}>
            👤 Quản lý tài khoản
            {loadingAccs && <span style={{ fontSize:11, color:"#9ca3af" }}>⏳ Đang tải...</span>}
            <span style={sBadge}>{selAccIds.length}/{accounts.length} đã chọn</span>
          </div>
          <div style={{ overflowX:"auto", maxHeight:240, overflowY:"auto" }}>
            <table style={{ width:"100%", borderCollapse:"collapse" }}>
              <thead><tr>
                <th style={{ ...th, width:36 }}><input type="checkbox" style={{ accentColor:"#3b82f6" }} checked={selAccIds.length>0 && selAccIds.length===accounts.length} onChange={toggleAllAcc} /></th>
                <th style={th}>STT</th>
                <th style={th}>Avatar</th>
                <th style={th}>Tên</th>
                <th style={th}>SĐT</th>
                <th style={th}>Ngày sinh</th>
                <th style={th}>Giới tính</th>
                <th style={th}>Lần tương tác</th>
                <th style={th}>Tình Trạng</th>
              </tr></thead>
              <tbody>
                {accounts.length === 0 && (
                  <tr><td colSpan={9} style={{ ...td, textAlign:"center", color:"#9ca3af", padding:20 }}>
                    {loadingAccs ? "Đang tải tài khoản..." : "Chưa có tài khoản nào"}
                  </td></tr>
                )}
                {accounts.map((a, i) => {
                  const sel = selAccIds.includes(a.accountId);
                  return (
                    <tr key={a.accountId} className={sel?"is":"ir"} onClick={()=>toggleAcc(a.accountId)} style={{ cursor:"pointer" }}>
                      <td style={td} onClick={e=>e.stopPropagation()}><input type="checkbox" style={{ accentColor:"#3b82f6" }} checked={sel} onChange={()=>toggleAcc(a.accountId)} /></td>
                      <td style={{ ...td, color:"#9ca3af" }}>{i+1}</td>
                      <td style={td}>{av(a.name||"?", i)}</td>
                      <td style={{ ...td, fontWeight:500 }}>{a.name || "—"}</td>
                      <td style={{ ...td, fontFamily:"monospace", fontSize:11 }}>{a.phone || "—"}</td>
                      <td style={{ ...td, fontSize:11, color:"#6b7280" }}>{a.dob || "—"}</td>
                      <td style={{ ...td, fontSize:11 }}>{a.gender || "—"}</td>
                      <td style={{ ...td, fontSize:11, color:"#6b7280" }}>{a.lastInteract || "—"}</td>
                      <td style={td}>
                        <span style={{ background: a.status==="Live"?"#f0fdf4":"#fef2f2", color: a.status==="Live"?"#16a34a":"#dc2626", border:`1px solid ${a.status==="Live"?"#bbf7d0":"#fecaca"}`, borderRadius:10, padding:"1px 8px", fontSize:10, fontWeight:500 }}>
                          {a.status || "—"}
                        </span>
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
            <div style={{ marginLeft:"auto", display:"flex", gap:6 }}>
              <button className="ibs" style={btnLoad} onClick={loadGroups} disabled={loadingGroups}>
                {loadingGroups ? "⏳ Đang tải..." : "📋 Tải nhóm"}
              </button>
              <button className="ibs" style={btnLoad} onClick={loadFriends} disabled={loadingFriends}>
                {loadingFriends ? "⏳ Đang tải..." : "👥 Tải bạn bè"}
              </button>
            </div>
          </div>
        </div>

        {/* ── Tabs nhóm / bạn bè ── */}
        <div style={section}>
          <div style={{ borderBottom:"1px solid #e5e7eb", display:"flex", alignItems:"center", paddingLeft:4 }}>
            <button className={`itab${tab==="groups" ? " active" : ""}`} onClick={()=>setTab("groups")}>
              📋 Nhóm đích {selGroupIds.length>0 && <span style={{ ...sBadge, marginLeft:4 }}>{selGroupIds.length}</span>}
            </button>
            <button className={`itab${tab==="friends" ? " active" : ""}`} onClick={()=>setTab("friends")}>
              👥 Bạn bè cần mời {selFriendIds.length>0 && <span style={{ ...sBadge, marginLeft:4 }}>{selFriendIds.length}</span>}
            </button>
            <div style={{ marginLeft:"auto", padding:"6px 10px" }}>
              <input className="ii" placeholder="🔍 Tìm kiếm..."
                value={tab==="groups" ? groupSearch : friendSearch}
                onChange={e => tab==="groups" ? setGroupSearch(e.target.value) : setFriendSearch(e.target.value)}
                style={{ ...inp, width:200 }} />
            </div>
          </div>

          {/* ── Tab nhóm ── */}
          {tab==="groups" && (
            <>
              <div style={{ overflowX:"auto", maxHeight:300, overflowY:"auto" }}>
                <table style={{ width:"100%", borderCollapse:"collapse" }}>
                  <thead><tr>
                    <th style={{ ...th, width:36 }}><input type="checkbox" style={{ accentColor:"#3b82f6" }} checked={selGroupIds.length>0 && selGroupIds.length===filteredGroups.length} onChange={toggleAllGroups} /></th>
                    <th style={th}>STT</th>
                    <th style={th}>Avatar</th>
                    <th style={th}>Tên nhóm</th>
                    <th style={th}>Thành viên</th>
                    <th style={th}>Tài khoản</th>
                    <th style={th}>Group ID</th>
                  </tr></thead>
                  <tbody>
                    {filteredGroups.length === 0 && (
                      <tr><td colSpan={7} style={{ ...td, textAlign:"center", color:"#9ca3af", padding:20 }}>
                        {loadingGroups ? "Đang tải nhóm..." : "Chưa có nhóm. Chọn tài khoản và nhấn \"Tải nhóm\""}
                      </td></tr>
                    )}
                    {filteredGroups.map((g, i) => {
                      const sel = selGroupIds.includes(g.groupId);
                      return (
                        <tr key={g.groupId} className={sel?"is":"ir"} onClick={()=>toggleGroup(g.groupId)} style={{ cursor:"pointer" }}>
                          <td style={td} onClick={e=>e.stopPropagation()}><input type="checkbox" style={{ accentColor:"#3b82f6" }} checked={sel} onChange={()=>toggleGroup(g.groupId)} /></td>
                          <td style={{ ...td, color:"#9ca3af" }}>{i+1}</td>
                          <td style={td}>{av(g.name||"G", i)}</td>
                          <td style={{ ...td, fontWeight:500, maxWidth:220, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{g.name}</td>
                          <td style={{ ...td, fontFamily:"monospace", color:"#d97706", fontWeight:600 }}>{g.totalMember}</td>
                          <td style={{ ...td, fontSize:11, color:"#6b7280" }}>{g.ownerName || g.accountId}</td>
                          <td style={{ ...td, fontFamily:"monospace", fontSize:10, color:"#9ca3af" }}>{g.groupId}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div style={footerBar}>
                <span>Đã chọn: <b style={fVal}>{selGroupIds.length}</b></span>
                <span>Tất cả: <b style={fVal}>{groups.length}</b></span>
                {selGroupIds.length > 0 && <span style={{ color:"#2563eb", fontSize:11 }}>Sẽ mời vào {selGroupIds.length} nhóm cùng lúc</span>}
              </div>
            </>
          )}

          {/* ── Tab bạn bè ── */}
          {tab==="friends" && (
            <>
              <div style={{ overflowX:"auto", maxHeight:300, overflowY:"auto" }}>
                <table style={{ width:"100%", borderCollapse:"collapse" }}>
                  <thead><tr>
                    <th style={{ ...th, width:36 }}><input type="checkbox" style={{ accentColor:"#3b82f6" }} checked={selFriendIds.length>0 && selFriendIds.length===filteredFriends.length} onChange={toggleAllFriends} /></th>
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
                      <tr><td colSpan={10} style={{ ...td, textAlign:"center", color:"#9ca3af", padding:20 }}>
                        {loadingFriends ? "Đang tải bạn bè..." : "Chưa có bạn bè. Chọn tài khoản và nhấn \"Tải bạn bè\""}
                      </td></tr>
                    )}
                    {filteredFriends.map((f, i) => {
                      const sel = selFriendIds.includes(f.userId);
                      return (
                        <tr key={f.userId} className={sel?"is":"ir"} onClick={()=>toggleFriend(f.userId)} style={{ cursor:"pointer" }}>
                          <td style={td} onClick={e=>e.stopPropagation()}><input type="checkbox" style={{ accentColor:"#3b82f6" }} checked={sel} onChange={()=>toggleFriend(f.userId)} /></td>
                          <td style={{ ...td, color:"#9ca3af" }}>{i+1}</td>
                          <td style={td}>{av(f.name||"?", i)}</td>
                          <td style={{ ...td, fontWeight:500 }}>{f.name || "—"}</td>
                          <td style={{ ...td, fontFamily:"monospace", fontSize:11 }}>{f.phone || "—"}</td>
                          <td style={{ ...td, fontSize:11 }}>{f.gender || "—"}</td>
                          <td style={{ ...td, fontSize:11, color:"#6b7280" }}>{f.dob || "—"}</td>
                          <td style={{ ...td, fontSize:11, color:"#6b7280" }}>{f.lastInteract || "—"}</td>
                          <td style={td}>
                            <span style={{ background: f.status==="Live"?"#f0fdf4":"#fef2f2", color: f.status==="Live"?"#16a34a":"#dc2626", border:`1px solid ${f.status==="Live"?"#bbf7d0":"#fecaca"}`, borderRadius:10, padding:"1px 8px", fontSize:10, fontWeight:500 }}>
                              {f.status || "—"}
                            </span>
                          </td>
                          <td style={td}>{inviteStatusBadge(f.userId) || <span style={{ color:"#9ca3af", fontSize:10 }}>Chưa mời</span>}</td>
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
                  <>
                    <span style={{ color:"#16a34a" }}>✅ {Object.values(inviteResults).filter(v=>v==="success").length} thành công</span>
                    <span style={{ color:"#d97706" }}>⚠️ {Object.values(inviteResults).filter(v=>v==="partial").length} một phần</span>
                    <span style={{ color:"#dc2626" }}>❌ {Object.values(inviteResults).filter(v=>v==="fail").length} thất bại</span>
                  </>
                )}
              </div>
            </>
          )}
        </div>

        {/* ── Log ── */}
        {logs.length > 0 && (
          <div style={section}>
            <div style={{ ...sHead, justifyContent:"space-between" }}>
              <span>📊 Nhật ký</span>
              <button onClick={()=>setLogs([])} style={{ ...btnSec, fontSize:11, padding:"2px 8px" }}>Xóa</button>
            </div>
            <div style={{ padding:"8px 12px" }}>
              {progress && (
                <div style={{ marginBottom:8 }}>
                  <div style={{ display:"flex", justifyContent:"space-between", fontSize:11, color:"#6b7280", marginBottom:4 }}>
                    <span>Tiến trình</span>
                    <span>{progress.done}/{progress.total} ({pct}%)</span>
                  </div>
                  <div style={{ background:"#e5e7eb", borderRadius:6, height:7, overflow:"hidden" }}>
                    <div style={{ width:`${pct}%`, height:"100%", background:"linear-gradient(90deg,#3b82f6,#2563eb)", borderRadius:6, transition:"width .4s" }} />
                  </div>
                </div>
              )}
              <div style={{ maxHeight:200, overflowY:"auto", display:"flex", flexDirection:"column", gap:2 }}>
                {logs.map((l, i) => (
                  <div key={i} style={{ fontSize:11, fontFamily:"monospace", padding:"3px 6px", borderRadius:5,
                    color:  l.type==="success"?"#16a34a":l.type==="error"?"#dc2626":l.type==="warn"?"#d97706":l.type==="done"?"#2563eb":"#374151",
                    background: l.type==="success"?"#f0fdf4":l.type==="error"?"#fef2f2":l.type==="warn"?"#fefce8":l.type==="done"?"#eff6ff":"#f9fafb",
                  }}>
                    <span style={{ color:"#9ca3af", marginRight:8 }}>{l.time}</span>{l.msg}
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