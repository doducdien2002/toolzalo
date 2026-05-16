import React, { useState, useRef, useEffect, useCallback } from "react";
import styles from "./MessageByPhone.module.css";
import { ConfigModal } from "./ConfigModal";
import { useStore } from "../store/useStore";

const DEFAULT_FORM = {
  doAddFriend:   false,
  doSendMessage: true,
  doSendImage:   false,
  skipLeaders:   true,
  friendMsg:     "Xin chào {name}, mình muốn kết bạn!",
  messageText:   "",
  imageSources:  [],
  delayMin:      3,
  delayMax:      8,
  maxLoops:      1,
  interval2Loop: 5,
};

// ── Copy to clipboard với feedback ──
function CopyBtn({ text }) {
  const [copied, setCopied] = useState(false);
  if (!text) return <span style={{ color: "var(--text3)", fontSize: 11 }}>—</span>;
  const handle = (e) => {
    e.stopPropagation();
    navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  };
  return (
    <button
      onClick={handle}
      title={text}
      style={{
        background:   copied ? "rgba(34,197,94,0.15)" : "var(--bg2)",
        border:       `1px solid ${copied ? "#22c55e44" : "var(--border)"}`,
        borderRadius: 5,
        color:        copied ? "#4ade80" : "var(--text2)",
        cursor:       "pointer",
        fontSize:     10,
        fontFamily:   "monospace",
        padding:      "2px 6px",
        maxWidth:     130,
        overflow:     "hidden",
        textOverflow: "ellipsis",
        whiteSpace:   "nowrap",
        display:      "inline-flex",
        alignItems:   "center",
        gap:          4,
        transition:   "all 0.15s",
      }}
    >
      {copied ? "✓ Đã copy" : `📋 ${text.length > 16 ? text.slice(0, 14) + "…" : text}`}
    </button>
  );
}

// ── Filter tabs ──
const FILTER_OPTIONS = [
  { value: "all",      label: "Tất cả" },
  { value: "hasLink",  label: "🔗 Có link" },
  { value: "noLink",   label: "❌ Không link" },
];

export function MessageByGroup({ socket }) {
  const accounts = useStore((s) => s.accounts);

  const [form, setForm]                     = useState(DEFAULT_FORM);
  const [selAccIds, setSelAccIds]           = useState([]);
  const [groups, setGroups]                 = useState([]);
  const [groupFilter, setGroupFilter]       = useState("all");
  const [groupSearch, setGroupSearch]       = useState("");
  const [selectedGroup, setSelectedGroup]   = useState(null);
  const [loadingGroups, setLoadingGroups]   = useState(false);
  const [members, setMembers]               = useState([]);
  const [selMemberIds, setSelMemberIds]     = useState([]);
  const [loadingMembers, setLoadingMembers] = useState(false);
  const [running, setRunning]               = useState(false);
  const [logs, setLogs]                     = useState([]);
  const [progress, setProgress]             = useState(null);
  const [configOpen, setConfigOpen]         = useState(false);
  const [searchText, setSearchText]         = useState("");

  const logEndRef = useRef(null);

  const addLog = useCallback((msg, type = "info") => {
    setLogs(prev => [...prev, { time: new Date().toLocaleTimeString("vi-VN"), msg, type }]);
  }, []);

  useEffect(() => { logEndRef.current?.scrollIntoView({ behavior: "smooth" }); }, [logs]);

  useEffect(() => {
    const validIds = accounts.map(a => a.accountId);
    setSelAccIds(prev => prev.filter(id => validIds.includes(id)));
  }, [accounts]);

  useEffect(() => {
    if (!socket) return;

    const onGroupsList = data => {
      setGroups(data || []);
      setLoadingGroups(false);
      if (!data?.length) addLog("⚠️ Không tìm thấy nhóm nào", "warn");
      else {
        const hasLink = (data || []).filter(g => g.groupLink).length;
        addLog(`📋 Đã tải ${data.length} nhóm (${hasLink} có link, ${data.length - hasLink} chỉ có ID)`, "info");
      }
    };

    const onGroupMembers = data => {
      const list = data || [];
      setMembers(list);
      setSelMemberIds(list.map(m => m.userId));
      setLoadingMembers(false);
      if (!list.length) addLog("⚠️ Nhóm không có thành viên", "warn");
      else addLog(`✅ Đã tải ${list.length} thành viên`, "info");
    };

    const onProgress = ({ done, total, phone, name, success, error }) => {
      setProgress({ done, total });
      const target = name || phone;
      if (success) addLog(`✅ [${done}/${total}] ${target} — thành công`, "success");
      else         addLog(`❌ [${done}/${total}] ${target} — thất bại: ${error}`, "error");
    };

    const onDone = ({ total, successCount, failCount }) => {
      setRunning(false);
      setProgress(null);
      addLog(`🏁 Hoàn tất: ${successCount}/${total} thành công, ${failCount} thất bại`, "done");
    };

    const onError = ({ message }) => {
      setRunning(false);
      addLog(`⛔ ${message}`, "error");
    };

    socket.on("groups:list",         onGroupsList);
    socket.on("group-members:list",  onGroupMembers);
    socket.on("msg:progress",        onProgress);
    socket.on("msg:done",            onDone);
    socket.on("msg:error",           onError);

    return () => {
      socket.off("groups:list",        onGroupsList);
      socket.off("group-members:list", onGroupMembers);
      socket.off("msg:progress",       onProgress);
      socket.off("msg:done",           onDone);
      socket.off("msg:error",          onError);
    };
  }, [socket, addLog]);

  const handleLoadGroups = () => {
    if (!socket)           { addLog("⛔ Chưa kết nối server", "error"); return; }
    if (!selAccIds.length) { addLog("⚠️ Chọn tài khoản trước", "warn"); return; }
    setLoadingGroups(true);
    setGroups([]);
    setSelectedGroup(null);
    setMembers([]);
    setSelMemberIds([]);
    setGroupSearch("");
    setGroupFilter("all");
    addLog("🔄 Đang tải danh sách nhóm...", "info");
    socket.emit("get:groups", { accountIds: selAccIds });
  };

const handleGetMembers = () => {
  if (!socket || !selectedGroup) return;
  setMembers([]);
  setSelMemberIds([]);
  setLoadingMembers(true);
  addLog(`🔄 Đang tải thành viên nhóm "${selectedGroup.name}"...`, "info");
  socket.emit("get:group-members", {
    accountId:  selectedGroup.accountId,
    groupLink:  selectedGroup.groupLink || null,  // ← đổi "" thành null
    groupId:    selectedGroup.groupId,
    skipLeader: form.skipLeaders,
  });
};
  const toggleAcc    = id => setSelAccIds(p => p.includes(id) ? p.filter(x => x !== id) : [...p, id]);
  const toggleAllAcc = ()  => setSelAccIds(selAccIds.length === accounts.length ? [] : accounts.map(a => a.accountId));
  const toggleMember = id => setSelMemberIds(p => p.includes(id) ? p.filter(x => x !== id) : [...p, id]);

  const filteredMembers = members.filter(m => {
    const q = searchText.toLowerCase();
    return !q || m.name?.toLowerCase().includes(q) || m.phone?.includes(q);
  });

  // ── Lọc + tìm kiếm nhóm ──
  const filteredGroups = groups.filter(g => {
    const matchFilter =
      groupFilter === "all"     ? true :
      groupFilter === "hasLink" ? !!g.groupLink :
      groupFilter === "noLink"  ? !g.groupLink  : true;

    const q = groupSearch.toLowerCase();
    const matchSearch = !q ||
      g.name?.toLowerCase().includes(q) ||
      g.groupId?.toLowerCase().includes(q) ||
      g.groupLink?.toLowerCase().includes(q);

    return matchFilter && matchSearch;
  });

  const hasLinkCount = groups.filter(g => g.groupLink).length;
  const noLinkCount  = groups.filter(g => !g.groupLink).length;

  const allFiltered = filteredMembers.length > 0 && filteredMembers.every(m => selMemberIds.includes(m.userId));

  const toggleAllMembers = () => {
    if (allFiltered) setSelMemberIds(p => p.filter(id => !filteredMembers.find(m => m.userId === id)));
    else setSelMemberIds(p => [...new Set([...p, ...filteredMembers.map(m => m.userId)])]);
  };

  const handleStart = () => {
    if (!socket)              { addLog("⛔ Chưa kết nối server", "error"); return; }
    if (!selAccIds.length)    { addLog("⚠️ Chưa chọn tài khoản", "warn"); return; }
    if (!selMemberIds.length) { addLog("⚠️ Chưa chọn thành viên nào", "warn"); return; }
    if (!form.doAddFriend && !form.doSendMessage && !form.doSendImage) {
      addLog("⚠️ Chưa chọn hành động trong cấu hình", "warn"); return;
    }

    let targets = members.filter(m => selMemberIds.includes(m.userId));
    if (form.skipLeaders) {
      targets = targets.filter(m => m.role !== "Trưởng nhóm" && m.role !== "Phó nhóm");
    }
    if (!targets.length) { addLog("⚠️ Không còn thành viên nào sau khi lọc", "warn"); return; }

    setRunning(true); setLogs([]); setProgress(null);
    addLog(`🚀 Bắt đầu xử lý ${targets.length} thành viên...`, "info");

    socket.emit("msg:send-by-group", {
      accountIds:    selAccIds,
      members:       targets,
      doAddFriend:   form.doAddFriend,
      doSendMessage: form.doSendMessage,
      doSendImage:   form.doSendImage,
      friendMsg:     form.friendMsg,
      messageText:   form.messageText,
      imageSources:  form.imageSources,
      delayMin:      form.delayMin,
      delayMax:      form.delayMax,
      maxLoops:      form.maxLoops,
      interval2Loop: form.interval2Loop,
    });
  };

  const handleStop = () => {
    socket?.emit("msg:stop");
    setRunning(false);
    addLog("⏹️ Đã yêu cầu dừng", "warn");
  };

  const progressPct = progress ? Math.round((progress.done / progress.total) * 100) : 0;

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <div className={styles.headerBtns}>
          <button className={styles.btnConfig} onClick={() => setConfigOpen(true)}>⚙ Cấu hình tương tác</button>
          {running
            ? <button className={styles.btnStop} onClick={handleStop}>⏹ Dừng</button>
            : <button className={styles.btnStart} onClick={handleStart}
                disabled={!socket || !selMemberIds.length || !selAccIds.length}>
                ▶ Chạy ({selMemberIds.length})
              </button>}
        </div>
      </div>

      <ConfigModal
        open={configOpen}
        onClose={() => setConfigOpen(false)}
        onSave={f => setForm(f)}
        form={form}
        setForm={setForm}
      />

      <div className={styles.body}>
        <div className={styles.rightPanel}>

          {/* ── Tài khoản ── */}
          <div className={styles.rightSection}>
            <div className={styles.rightSectionTitle}>
              Danh sách tài khoản
              <span className={styles.selCount}>{selAccIds.length}/{accounts.length} đã chọn</span>
            </div>
            <table className={styles.table}>
              <thead><tr>
                <th><input type="checkbox"
                  checked={accounts.length > 0 && selAccIds.length === accounts.length}
                  onChange={toggleAllAcc} /></th>
                <th>Tên</th>
                <th>Số điện thoại</th>
              </tr></thead>
              <tbody>
                {accounts.length === 0
                  ? <tr><td colSpan={3} className={styles.emptyCell}>
                      <div className={styles.emptyIcon}>👤</div><div>Chưa có tài khoản</div>
                    </td></tr>
                  : accounts.map(a => (
                    <tr key={a.accountId}
                      className={selAccIds.includes(a.accountId) ? styles.rowSel : ""}
                      onClick={() => toggleAcc(a.accountId)}>
                      <td onClick={e => e.stopPropagation()}>
                        <input type="checkbox" checked={selAccIds.includes(a.accountId)}
                          onChange={() => toggleAcc(a.accountId)} />
                      </td>
                      <td>
                        <div className={styles.accCell}>
                          {a.avatar
                            ? <img src={a.avatar} alt="" className={styles.avatarSmall} />
                            : <div className={styles.avatarPH}>{a.name?.[0] || "?"}</div>}
                          <span className={styles.accName}>{a.name}</span>
                        </div>
                      </td>
                      <td>{a.phone || "—"}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>

          {/* ── Bước 1: Chọn nhóm ── */}
          <div className={styles.rightSection}>
            <div className={styles.rightSectionTitle}>
              Bước 1 — Chọn nhóm
              {groups.length > 0 && (
                <span className={styles.selCount}>
                  {filteredGroups.length}/{groups.length} nhóm
                </span>
              )}
              <button className={styles.btnAction} onClick={handleLoadGroups}
                disabled={loadingGroups || !socket || !selAccIds.length}>
                {loadingGroups ? "⏳ Đang tải..." : "📋 Tải nhóm"}
              </button>
            </div>

            {/* Thống kê nhanh */}
            {groups.length > 0 && (
              <div style={{
                display: "flex", gap: 8, padding: "6px 0 4px",
                flexWrap: "wrap", alignItems: "center",
              }}>
                {/* Filter tabs */}
                {FILTER_OPTIONS.map(f => {
                  const count = f.value === "all" ? groups.length
                    : f.value === "hasLink" ? hasLinkCount : noLinkCount;
                  const active = groupFilter === f.value;
                  return (
                    <button key={f.value} onClick={() => setGroupFilter(f.value)} style={{
                      padding: "3px 10px", borderRadius: 14, fontSize: 11, fontWeight: 500,
                      cursor: "pointer", border: "1px solid",
                      background: active ? "var(--primary,#3b82f6)" : "var(--bg2)",
                      borderColor: active ? "var(--primary,#3b82f6)" : "var(--border)",
                      color: active ? "#fff" : "var(--text2)",
                      display: "flex", alignItems: "center", gap: 4,
                    }}>
                      {f.label}
                      <span style={{
                        background: active ? "rgba(255,255,255,0.2)" : "var(--bg)",
                        borderRadius: 8, padding: "0 5px", fontSize: 10, fontWeight: 700,
                        color: active ? "#fff" : "var(--text3)",
                      }}>{count}</span>
                    </button>
                  );
                })}

                {/* Search box */}
                <input
                  type="text"
                  placeholder="🔍 Tìm tên / ID / link..."
                  value={groupSearch}
                  onChange={e => setGroupSearch(e.target.value)}
                  style={{
                    flex: 1, minWidth: 160,
                    padding: "4px 9px", borderRadius: 6, fontSize: 12,
                    border: "1px solid var(--border)", background: "var(--bg2)",
                    color: "var(--text)", outline: "none",
                  }}
                />
              </div>
            )}

            <div className={styles.friendsTableWrap}>
              <table className={styles.table}>
                <thead><tr>
                  <th style={{ width: 32 }}></th>
                  <th>Tên nhóm</th>
                  <th style={{ width: 150 }}>Group ID</th>
                  <th style={{ width: 150 }}>Link nhóm</th>
                  <th style={{ width: 52 }}>SL</th>
                </tr></thead>
                <tbody>
                  {groups.length === 0
                    ? <tr><td colSpan={5} className={styles.emptyCell}>
                        <div className={styles.emptyIcon}>📋</div>
                        <div>Chọn tài khoản rồi nhấn "Tải nhóm"</div>
                      </td></tr>
                    : filteredGroups.length === 0
                      ? <tr><td colSpan={5} className={styles.emptyCell}>
                          <div style={{ fontSize: 13, color: "var(--text3)" }}>Không tìm thấy nhóm khớp</div>
                        </td></tr>
                      : filteredGroups.map(g => (
                        <tr key={g.groupId}
                          className={selectedGroup?.groupId === g.groupId ? styles.rowSel : ""}
                          onClick={() => setSelectedGroup(g)} style={{ cursor: "pointer" }}>
                          <td><input type="radio" readOnly checked={selectedGroup?.groupId === g.groupId} /></td>
                          <td>
                            <div className={styles.accCell}>
                              {g.avatar
                                ? <img src={g.avatar} alt="" className={styles.avatarSmall} />
                                : <div className={styles.avatarPH}>{g.name?.[0] || "?"}</div>}
                              <span className={styles.accName}>{g.name}</span>
                            </div>
                          </td>
                          {/* Group ID + copy */}
                          <td onClick={e => e.stopPropagation()}>
                            <CopyBtn text={g.groupId} />
                          </td>
                          {/* Link + copy */}
                          <td onClick={e => e.stopPropagation()}>
                            {g.groupLink
                              ? <CopyBtn text={g.groupLink} />
                              : <span style={{
                                  fontSize: 10, color: "var(--text3)",
                                  background: "var(--bg2)",
                                  border: "1px solid var(--border)",
                                  borderRadius: 4, padding: "2px 6px",
                                }}>Không có link</span>
                            }
                          </td>
                          <td style={{ fontFamily: "monospace", fontSize: 11, textAlign: "center" }}>
                            {g.totalMember || "—"}
                          </td>
                        </tr>
                      ))
                  }
                </tbody>
              </table>
            </div>

            {selectedGroup && (
              <div style={{
                display: "flex", alignItems: "center", gap: 10,
                marginTop: 6, padding: "8px 10px",
                background: "var(--bg2)", borderRadius: 8,
                border: "1px solid var(--border)",
              }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 600 }}>
                    ✅ {selectedGroup.name}
                  </div>
                  <div style={{ fontSize: 11, color: "var(--text3)", marginTop: 2, display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <span>ID: <b style={{ fontFamily: "monospace", color: "var(--text2)" }}>{selectedGroup.groupId}</b></span>
                    {selectedGroup.groupLink && (
                      <span>Link: <b style={{ fontFamily: "monospace", color: "var(--text2)" }}>
                        {selectedGroup.groupLink.replace("https://zalo.me/g/", "")}
                      </b></span>
                    )}
                    {!selectedGroup.groupLink && (
                      <span style={{ color: "#f59e0b" }}>⚠ Nhóm không có link — sẽ quét bằng ID</span>
                    )}
                  </div>
                </div>
                <button className={styles.btnAction} onClick={handleGetMembers}
                  disabled={loadingMembers || !socket} style={{ flexShrink: 0 }}>
                  {loadingMembers ? "⏳ Đang tải..." : "👥 Lấy thành viên"}
                </button>
              </div>
            )}
          </div>

          {/* ── Bước 2: Thành viên ── */}
          <div className={styles.rightSection}>
            <div className={styles.rightSectionTitle}>
              Bước 2 — Thành viên nhóm
              {members.length > 0 && (
                <span className={styles.selCount}>{selMemberIds.length}/{members.length} đã chọn</span>
              )}
            </div>

            {members.length > 0 && (
              <div style={{ padding: "6px 0" }}>
                <input type="text" placeholder="🔍 Tìm kiếm theo tên hoặc SĐT..."
                  value={searchText} onChange={e => setSearchText(e.target.value)}
                  style={{
                    width: "100%", padding: "6px 10px", borderRadius: 6,
                    border: "1px solid var(--border)", background: "var(--bg2)",
                    color: "var(--text1)", fontSize: 13, outline: "none", boxSizing: "border-box",
                  }}
                />
              </div>
            )}

            <div className={styles.friendsTableWrap}>
              <table className={styles.table}>
                <thead><tr>
                  <th><input type="checkbox" checked={allFiltered && filteredMembers.length > 0}
                    onChange={toggleAllMembers} disabled={filteredMembers.length === 0} /></th>
                  <th>Tên</th>
                  <th style={{ width: 100 }}>Vai trò</th>
                  <th style={{ width: 120 }}>SĐT</th>
                </tr></thead>
                <tbody>
                  {filteredMembers.length === 0
                    ? <tr><td colSpan={4} className={styles.emptyCell}>
                        <div className={styles.emptyIcon}>🏘</div>
                        <div>{loadingMembers ? "⏳ Đang tải..." : "Chọn nhóm rồi nhấn \"👥 Lấy thành viên\""}</div>
                      </td></tr>
                    : filteredMembers.map(m => (
                      <tr key={m.userId}
                        className={selMemberIds.includes(m.userId) ? styles.rowSel : ""}
                        onClick={() => toggleMember(m.userId)}>
                        <td onClick={e => e.stopPropagation()}>
                          <input type="checkbox" checked={selMemberIds.includes(m.userId)}
                            onChange={() => toggleMember(m.userId)} />
                        </td>
                        <td>
                          <div className={styles.accCell}>
                            {m.avatar
                              ? <img src={m.avatar} alt="" className={styles.avatarSmall} />
                              : <div className={styles.avatarPH}>{m.name?.[0] || "?"}</div>}
                            <span className={styles.accName}>{m.name}</span>
                          </div>
                        </td>
                        <td style={{ fontSize: 11, color: "var(--text3)" }}>
                          {m.role === "Trưởng nhóm" ? "👑 Trưởng nhóm"
                            : m.role === "Phó nhóm" ? "⭐ Phó nhóm"
                            : "Thành viên"}
                        </td>
                        <td style={{ fontFamily: "monospace", fontSize: 11 }}>{m.phone || "—"}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* ── Log ── */}
          {logs.length > 0 && (
            <div className={styles.rightSection}>
              <div className={styles.rightSectionTitle}>📊 Nhật ký</div>
              <div className={styles.logBox}>
                {progress && (
                  <div className={styles.progressWrap}>
                    <div className={styles.progressBar} style={{ width: `${progressPct}%` }} />
                    <span className={styles.progressLabel}>{progress.done}/{progress.total} ({progressPct}%)</span>
                  </div>
                )}
                {logs.map((l, i) => (
                  <div key={i} className={`${styles.logLine} ${styles["log_" + l.type]}`}>
                    <span className={styles.logTime}>{l.time}</span> {l.msg}
                  </div>
                ))}
                <div ref={logEndRef} />
              </div>
            </div>
          )}

        </div>
      </div>
    </div>
  );
}