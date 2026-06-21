import React, { useState, useRef, useEffect, useCallback } from "react";
import styles from "./MessageByPhone.module.css";
import { ConfigModal } from "./ConfigModal";
import { useStore } from "../store/useStore";

const DEFAULT_FORM = {
  doAddFriend: false,
  doSendMessage: true,
  doSendImage: false,
  skipLeaders: true,
  friendMsg: "Xin chào {name}, mình muốn kết bạn!",
  messageText: "",
  imageSources: [],
  delayMin: 3,
  delayMax: 8,
  maxLoops: 1,
  interval2Loop: 5,
};

const FILTER_OPTIONS = [
  { value: "all", label: "Tất cả" },
  { value: "hasLink", label: "Có link" },
  { value: "noLink", label: "Không link" },
];

function CopyBtn({ text }) {
  const [copied, setCopied] = useState(false);

  if (!text) return <span style={{ color: "#94a3b8", fontSize: 11 }}>—</span>;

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
        maxWidth: 150,
        height: 26,
        padding: "0 8px",
        display: "inline-flex",
        alignItems: "center",
        gap: 5,
        borderRadius: 7,
        border: `1px solid ${copied ? "#86efac" : "#dbe3ef"}`,
        background: copied ? "#ecfdf5" : "#fff",
        color: copied ? "#047857" : "#334155",
        cursor: "pointer",
        fontSize: 11,
        fontWeight: 800,
        fontFamily: "monospace",
        overflow: "hidden",
        textOverflow: "ellipsis",
        whiteSpace: "nowrap",
      }}
    >
      {copied ? "Đã copy" : text.length > 18 ? `${text.slice(0, 16)}...` : text}
    </button>
  );
}

export function MessageByGroup({ socket }) {
  const accounts = useStore((s) => s.accounts);

  const [form, setForm] = useState(DEFAULT_FORM);
  const [selAccIds, setSelAccIds] = useState([]);
  const [groups, setGroups] = useState([]);
  const [groupFilter, setGroupFilter] = useState("all");
  const [groupSearch, setGroupSearch] = useState("");
  const [selectedGroup, setSelectedGroup] = useState(null);
  const [loadingGroups, setLoadingGroups] = useState(false);
  const [members, setMembers] = useState([]);
  const [selMemberIds, setSelMemberIds] = useState([]);
  const [loadingMembers, setLoadingMembers] = useState(false);
  const [running, setRunning] = useState(false);
  const [logs, setLogs] = useState([]);
  const [progress, setProgress] = useState(null);
  const [configOpen, setConfigOpen] = useState(false);
  const [searchText, setSearchText] = useState("");

  const logEndRef = useRef(null);

  const addLog = useCallback((msg, type = "info") => {
    setLogs((prev) => [...prev, { time: new Date().toLocaleTimeString("vi-VN"), msg, type }]);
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

    const onGroupsList = (data) => {
      setGroups(data || []);
      setLoadingGroups(false);
      if (!data?.length) {
        addLog("⚠️ Không tìm thấy nhóm nào", "warn");
      } else {
        const hasLink = (data || []).filter((g) => g.groupLink).length;
        addLog(`📋 Đã tải ${data.length} nhóm (${hasLink} có link, ${data.length - hasLink} chỉ có ID)`, "info");
      }
    };

    const onGroupMembers = (data) => {
      const list = data || [];
      setMembers(list);
      setSelMemberIds(list.map((m) => m.userId));
      setLoadingMembers(false);
      if (!list.length) addLog("⚠️ Nhóm không có thành viên", "warn");
      else addLog(`✅ Đã tải ${list.length} thành viên`, "info");
    };

    const onProgress = ({ done, total, phone, name, success, error }) => {
      setProgress({ done, total });
      const target = name || phone;
      if (success) addLog(`✅ [${done}/${total}] ${target} — thành công`, "success");
      else addLog(`❌ [${done}/${total}] ${target} — thất bại: ${error}`, "error");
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

    socket.on("groups:list", onGroupsList);
    socket.on("group-members:list", onGroupMembers);
    socket.on("msg:progress", onProgress);
    socket.on("msg:done", onDone);
    socket.on("msg:error", onError);

    return () => {
      socket.off("groups:list", onGroupsList);
      socket.off("group-members:list", onGroupMembers);
      socket.off("msg:progress", onProgress);
      socket.off("msg:done", onDone);
      socket.off("msg:error", onError);
    };
  }, [socket, addLog]);

  const handleLoadGroups = () => {
    if (!socket) {
      addLog("⛔ Chưa kết nối server", "error");
      return;
    }
    if (!selAccIds.length) {
      addLog("⚠️ Chọn tài khoản trước", "warn");
      return;
    }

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
      accountId: selectedGroup.accountId,
      groupLink: selectedGroup.groupLink || null,
      groupId: selectedGroup.groupId,
      skipLeader: form.skipLeaders,
    });
  };

  const toggleAcc = (id) => {
    setSelAccIds((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  };

  const toggleAllAcc = () => {
    setSelAccIds(selAccIds.length === accounts.length ? [] : accounts.map((a) => a.accountId));
  };

  const toggleMember = (id) => {
    setSelMemberIds((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  };

  const filteredMembers = members.filter((m) => {
    const q = searchText.toLowerCase();
    return !q || m.name?.toLowerCase().includes(q) || m.phone?.includes(q);
  });

  const filteredGroups = groups.filter((g) => {
    const matchFilter =
      groupFilter === "all" ? true :
      groupFilter === "hasLink" ? !!g.groupLink :
      groupFilter === "noLink" ? !g.groupLink : true;

    const q = groupSearch.toLowerCase();
    const matchSearch = !q ||
      g.name?.toLowerCase().includes(q) ||
      g.groupId?.toLowerCase().includes(q) ||
      g.groupLink?.toLowerCase().includes(q);

    return matchFilter && matchSearch;
  });

  const hasLinkCount = groups.filter((g) => g.groupLink).length;
  const noLinkCount = groups.filter((g) => !g.groupLink).length;

  const allFiltered = filteredMembers.length > 0 && filteredMembers.every((m) => selMemberIds.includes(m.userId));

  const toggleAllMembers = () => {
    if (allFiltered) {
      setSelMemberIds((p) => p.filter((id) => !filteredMembers.find((m) => m.userId === id)));
    } else {
      setSelMemberIds((p) => [...new Set([...p, ...filteredMembers.map((m) => m.userId)])]);
    }
  };

  const handleStart = () => {
    if (!socket) {
      addLog("⛔ Chưa kết nối server", "error");
      return;
    }
    if (!selAccIds.length) {
      addLog("⚠️ Chưa chọn tài khoản", "warn");
      return;
    }
    if (!selMemberIds.length) {
      addLog("⚠️ Chưa chọn thành viên nào", "warn");
      return;
    }
    if (!form.doAddFriend && !form.doSendMessage && !form.doSendImage) {
      addLog("⚠️ Chưa chọn hành động trong cấu hình", "warn");
      return;
    }

    let targets = members.filter((m) => selMemberIds.includes(m.userId));

    if (form.skipLeaders) {
      targets = targets.filter((m) => m.role !== "Trưởng nhóm" && m.role !== "Phó nhóm");
    }

    if (!targets.length) {
      addLog("⚠️ Không còn thành viên nào sau khi lọc", "warn");
      return;
    }

    setRunning(true);
    setLogs([]);
    setProgress(null);
    addLog(`🚀 Bắt đầu xử lý ${targets.length} thành viên...`, "info");

    socket.emit("msg:send-by-group", {
      accountIds: selAccIds,
      members: targets,
      doAddFriend: form.doAddFriend,
      doSendMessage: form.doSendMessage,
      doSendImage: form.doSendImage,
      friendMsg: form.friendMsg,
      messageText: form.messageText,
      imageSources: form.imageSources,
      delayMin: form.delayMin,
      delayMax: form.delayMax,
      maxLoops: form.maxLoops,
      interval2Loop: form.interval2Loop,
    });
  };

  const handleStop = () => {
    socket?.emit("msg:stop");
    setRunning(false);
    addLog("⏹️ Đã yêu cầu dừng", "warn");
  };

  const progressPct = progress ? Math.round((progress.done / progress.total) * 100) : 0;

  const ui = {
    shell: {
  padding: 14,
  display: "flex",
  flexDirection: "column",
  gap: 12,
  background: "#e6f7ff",
  minHeight: "100%",
  height: "100%",
  overflowY: "auto",
},
    top: {
      display: "flex",
      justifyContent: "space-between",
      alignItems: "center",
      gap: 12,
      padding: "12px 14px",
      background: "#fff",
      border: "1px solid #e5e7eb",
      borderRadius: 10,
      boxShadow: "0 10px 28px rgba(15,23,42,0.06)",
    },
    title: {
      fontSize: 15,
      fontWeight: 900,
      color: "#0f172a",
    },
    subtitle: {
      marginTop: 2,
      color: "#94a3b8",
      fontSize: 11,
    },
    actions: {
      display: "flex",
      alignItems: "center",
      gap: 8,
      flexWrap: "wrap",
    },
    btnBase: {
      height: 34,
      padding: "0 14px",
      borderRadius: 8,
      border: "1px solid transparent",
      fontSize: 13,
      fontWeight: 800,
      cursor: "pointer",
      whiteSpace: "nowrap",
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
      boxShadow: "0 8px 18px rgba(220,38,38,0.18)",
    },
    stats: {
      display: "grid",
      gridTemplateColumns: "repeat(4, minmax(120px, 1fr))",
      gap: 10,
    },
    stat: {
      background: "#fff",
      border: "1px solid #e5e7eb",
      borderRadius: 10,
      padding: "10px 12px",
      boxShadow: "0 8px 22px rgba(15,23,42,0.04)",
    },
    statLabel: {
      color: "#94a3b8",
      fontSize: 11,
      fontWeight: 800,
      textTransform: "uppercase",
      letterSpacing: "0.04em",
    },
    statValue: {
      marginTop: 4,
      color: "#0f172a",
      fontSize: 20,
      fontWeight: 900,
      lineHeight: 1,
    },
    grid: {
      display: "grid",
      gridTemplateColumns: "minmax(360px, 0.78fr) minmax(520px, 1.22fr)",
      gap: 12,
      alignItems: "start",
    },
   stack: {
  display: "flex",
  flexDirection: "column",
  gap: 12,
  minHeight: 0,
},
    card: {
      background: "#fff",
      border: "1px solid #e5e7eb",
      borderRadius: 10,
      overflow: "hidden",
      boxShadow: "0 10px 28px rgba(15,23,42,0.06)",
    },
    cardHead: {
      minHeight: 42,
      padding: "0 14px",
      display: "flex",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 10,
      background: "linear-gradient(180deg,#fff,#f8fafc)",
      borderBottom: "1px solid #e5e7eb",
      color: "#0f172a",
      fontSize: 13,
      fontWeight: 900,
    },
    pill: {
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
      overflow: "auto",
      maxHeight: 330,
    },
    table: {
      width: "100%",
      borderCollapse: "separate",
      borderSpacing: 0,
    },
    th: {
      position: "sticky",
      top: 0,
      zIndex: 2,
      padding: "10px 12px",
      background: "#f8fafc",
      borderBottom: "1px solid #e5e7eb",
      color: "#64748b",
      fontSize: 11,
      fontWeight: 900,
      textTransform: "uppercase",
      letterSpacing: "0.04em",
      textAlign: "left",
      whiteSpace: "nowrap",
    },
    td: {
      padding: "9px 12px",
      borderBottom: "1px solid #f1f5f9",
      color: "#0f172a",
      fontSize: 12,
      verticalAlign: "middle",
    },
    footer: {
      padding: "8px 12px",
      display: "flex",
      alignItems: "center",
      gap: 16,
      flexWrap: "wrap",
      background: "#f8fafc",
      borderTop: "1px solid #eef2f7",
      color: "#94a3b8",
      fontSize: 11,
    },
    searchBox: {
      padding: 12,
      borderBottom: "1px solid #eef2f7",
      background: "#fff",
    },
    input: {
      width: "100%",
      padding: "8px 10px",
      borderRadius: 8,
      border: "1px solid #dbe3ef",
      background: "#f8fafc",
      color: "#0f172a",
      fontSize: 13,
      outline: "none",
      boxSizing: "border-box",
    },
    avatar: {
      width: 30,
      height: 30,
      borderRadius: "50%",
      objectFit: "cover",
      flexShrink: 0,
    },
    avatarPH: {
      width: 30,
      height: 30,
      borderRadius: "50%",
      background: "#eff6ff",
      border: "1px solid #bfdbfe",
      display: "grid",
      placeItems: "center",
      color: "#2563eb",
      fontSize: 11,
      fontWeight: 900,
      flexShrink: 0,
    },
    progressBox: {
      padding: 12,
      borderBottom: "1px solid #eef2f7",
      background: "#fff",
    },
    progressTrack: {
      height: 7,
      background: "#e5e7eb",
      borderRadius: 999,
      overflow: "hidden",
    },
    selectedGroup: {
      margin: 12,
      padding: 12,
      display: "flex",
      alignItems: "center",
      gap: 10,
      background: "#f8fafc",
      border: "1px solid #e5e7eb",
      borderRadius: 9,
    },
  };

  return (
    <div className={styles.page}>
      <div style={ui.shell}>
        <div style={ui.top}>
          <div>
            <div style={ui.title}>🏘 Nhắn tin thành viên nhóm</div>
            <div style={ui.subtitle}>Tải nhóm từ tài khoản, lấy thành viên và chạy tương tác</div>
          </div>

          <div style={ui.actions}>
            <button style={{ ...ui.btnBase, ...ui.btnConfig }} onClick={() => setConfigOpen(true)}>
              ⚙ Cấu hình
            </button>

            {running ? (
              <button style={{ ...ui.btnBase, ...ui.btnStop }} onClick={handleStop}>
                ⏹ Dừng
              </button>
            ) : (
              <button
                style={{
                  ...ui.btnBase,
                  ...ui.btnStart,
                  opacity: !socket || !selMemberIds.length || !selAccIds.length ? 0.55 : 1,
                  cursor: !socket || !selMemberIds.length || !selAccIds.length ? "not-allowed" : "pointer",
                }}
                onClick={handleStart}
                disabled={!socket || !selMemberIds.length || !selAccIds.length}
              >
                ▶ Chạy ({selMemberIds.length})
              </button>
            )}
          </div>
        </div>

        <div style={ui.stats}>
          <div style={ui.stat}>
            <div style={ui.statLabel}>Tài khoản</div>
            <div style={ui.statValue}>{selAccIds.length}/{accounts.length}</div>
          </div>
          <div style={ui.stat}>
            <div style={ui.statLabel}>Nhóm</div>
            <div style={ui.statValue}>{groups.length}</div>
          </div>
          <div style={ui.stat}>
            <div style={ui.statLabel}>Thành viên</div>
            <div style={ui.statValue}>{members.length}</div>
          </div>
          <div style={ui.stat}>
            <div style={ui.statLabel}>Đã chọn</div>
            <div style={ui.statValue}>{selMemberIds.length}</div>
          </div>
        </div>

        <ConfigModal
          open={configOpen}
          onClose={() => setConfigOpen(false)}
          onSave={(f) => setForm(f)}
          form={form}
          setForm={setForm}
        />

        <div style={ui.grid}>
          <div style={ui.stack}>
            <div style={ui.card}>
              <div style={ui.cardHead}>
                <span>Danh sách tài khoản</span>
                <span style={ui.pill}>{selAccIds.length}/{accounts.length} đã chọn</span>
              </div>

              <div style={{ ...ui.tableWrap, maxHeight: 260 }}>
                <table style={ui.table}>
                  <thead>
                    <tr>
                      <th style={{ ...ui.th, width: 40 }}>
                        <input
                          type="checkbox"
                          checked={accounts.length > 0 && selAccIds.length === accounts.length}
                          onChange={toggleAllAcc}
                          style={{ accentColor: "#2563eb" }}
                        />
                      </th>
                      <th style={ui.th}>Tên</th>
                      <th style={ui.th}>Số điện thoại</th>
                    </tr>
                  </thead>

                  <tbody>
                    {accounts.length === 0 ? (
                      <tr>
                        <td colSpan={3} className={styles.emptyCell}>
                          <div className={styles.emptyIcon}>👤</div>
                          <div>Chưa có tài khoản</div>
                        </td>
                      </tr>
                    ) : accounts.map((a) => {
                      const selected = selAccIds.includes(a.accountId);

                      return (
                        <tr
                          key={a.accountId}
                          onClick={() => toggleAcc(a.accountId)}
                          style={{
                            cursor: "pointer",
                            background: selected ? "#eff6ff" : "#fff",
                          }}
                        >
                          <td style={ui.td} onClick={(e) => e.stopPropagation()}>
                            <input
                              type="checkbox"
                              checked={selected}
                              onChange={() => toggleAcc(a.accountId)}
                              style={{ accentColor: "#2563eb" }}
                            />
                          </td>
                          <td style={ui.td}>
                            <div className={styles.accCell}>
                              {a.avatar ? (
                                <img src={a.avatar} alt="" style={ui.avatar} />
                              ) : (
                                <div style={ui.avatarPH}>{a.name?.[0] || "?"}</div>
                              )}
                              <span style={{ fontWeight: 800 }}>{a.name}</span>
                            </div>
                          </td>
                          <td style={{ ...ui.td, fontFamily: "monospace", fontSize: 11 }}>
                            {a.phone || "—"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div style={ui.footer}>
                <span>Đã chọn: <b style={{ color: "#2563eb" }}>{selAccIds.length}</b></span>
                <span>Tất cả: <b style={{ color: "#2563eb" }}>{accounts.length}</b></span>
              </div>
            </div>

            <div style={ui.card}>
              <div style={ui.cardHead}>
                <span>Bước 1 — Chọn nhóm</span>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  {groups.length > 0 && (
                    <span style={ui.pill}>{filteredGroups.length}/{groups.length} nhóm</span>
                  )}
                  <button
                    style={{
                      ...ui.btnBase,
                      height: 30,
                      padding: "0 10px",
                      fontSize: 12,
                      background: "#2563eb",
                      color: "#fff",
                      opacity: loadingGroups || !socket || !selAccIds.length ? 0.55 : 1,
                      cursor: loadingGroups || !socket || !selAccIds.length ? "not-allowed" : "pointer",
                    }}
                    onClick={handleLoadGroups}
                    disabled={loadingGroups || !socket || !selAccIds.length}
                  >
                    {loadingGroups ? "⏳ Đang tải..." : "📋 Tải nhóm"}
                  </button>
                </div>
              </div>

              {groups.length > 0 && (
                <div style={ui.searchBox}>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
                    {FILTER_OPTIONS.map((f) => {
                      const count = f.value === "all" ? groups.length : f.value === "hasLink" ? hasLinkCount : noLinkCount;
                      const active = groupFilter === f.value;

                      return (
                        <button
                          key={f.value}
                          onClick={() => setGroupFilter(f.value)}
                          style={{
                            height: 28,
                            padding: "0 10px",
                            borderRadius: 999,
                            border: `1px solid ${active ? "#2563eb" : "#dbe3ef"}`,
                            background: active ? "#2563eb" : "#fff",
                            color: active ? "#fff" : "#475569",
                            fontSize: 12,
                            fontWeight: 800,
                            cursor: "pointer",
                          }}
                        >
                          {f.label} ({count})
                        </button>
                      );
                    })}
                  </div>

                  <input
                    type="text"
                    placeholder="🔍 Tìm tên / ID / link..."
                    value={groupSearch}
                    onChange={(e) => setGroupSearch(e.target.value)}
                    style={ui.input}
                  />
                </div>
              )}

              <div style={{ ...ui.tableWrap, maxHeight: 260, overflowY: "auto" }}>
                <table style={ui.table}>
                  <thead>
                    <tr>
                      <th style={{ ...ui.th, width: 42 }}></th>
                      <th style={ui.th}>Tên nhóm</th>
                      <th style={{ ...ui.th, width: 150 }}>Group ID</th>
                      <th style={{ ...ui.th, width: 150 }}>Link nhóm</th>
                      <th style={{ ...ui.th, width: 58 }}>SL</th>
                    </tr>
                  </thead>

                  <tbody>
                    {groups.length === 0 ? (
                      <tr>
                        <td colSpan={5} className={styles.emptyCell}>
                          <div className={styles.emptyIcon}>📋</div>
                          <div>Chọn tài khoản rồi nhấn "Tải nhóm"</div>
                        </td>
                      </tr>
                    ) : filteredGroups.length === 0 ? (
                      <tr>
                        <td colSpan={5} className={styles.emptyCell}>
                          <div style={{ fontSize: 13, color: "#94a3b8" }}>Không tìm thấy nhóm khớp</div>
                        </td>
                      </tr>
                    ) : filteredGroups.map((g) => (
                      <tr
                        key={g.groupId}
                        onClick={() => setSelectedGroup(g)}
                        style={{
                          cursor: "pointer",
                          background: selectedGroup?.groupId === g.groupId ? "#eff6ff" : "#fff",
                        }}
                      >
                        <td style={ui.td}>
                          <input
                            type="radio"
                            readOnly
                            checked={selectedGroup?.groupId === g.groupId}
                            style={{ accentColor: "#2563eb" }}
                          />
                        </td>
                        <td style={ui.td}>
                          <div className={styles.accCell}>
                            {g.avatar ? (
                              <img src={g.avatar} alt="" style={ui.avatar} />
                            ) : (
                              <div style={ui.avatarPH}>{g.name?.[0] || "?"}</div>
                            )}
                            <span style={{ fontWeight: 800 }}>{g.name}</span>
                          </div>
                        </td>
                        <td style={ui.td} onClick={(e) => e.stopPropagation()}>
                          <CopyBtn text={g.groupId} />
                        </td>
                        <td style={ui.td} onClick={(e) => e.stopPropagation()}>
                          {g.groupLink ? (
                            <CopyBtn text={g.groupLink} />
                          ) : (
                            <span style={{
                              display: "inline-flex",
                              alignItems: "center",
                              height: 24,
                              padding: "0 8px",
                              borderRadius: 7,
                              background: "#f8fafc",
                              border: "1px solid #e5e7eb",
                              color: "#94a3b8",
                              fontSize: 11,
                              fontWeight: 700,
                            }}>
                              Không có link
                            </span>
                          )}
                        </td>
                        <td style={{ ...ui.td, textAlign: "center", fontFamily: "monospace", fontSize: 11 }}>
                          {g.totalMember || "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {selectedGroup && (
                <div style={ui.selectedGroup}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 900, color: "#0f172a" }}>
                      ✅ {selectedGroup.name}
                    </div>
                    <div style={{ fontSize: 11, color: "#64748b", marginTop: 3, display: "flex", gap: 8, flexWrap: "wrap" }}>
                      <span>ID: <b style={{ fontFamily: "monospace" }}>{selectedGroup.groupId}</b></span>
                      {selectedGroup.groupLink ? (
                        <span>Link: <b style={{ fontFamily: "monospace" }}>
                          {selectedGroup.groupLink.replace("https://zalo.me/g/", "")}
                        </b></span>
                      ) : (
                        <span style={{ color: "#d97706", fontWeight: 800 }}>Nhóm không có link, quét bằng ID</span>
                      )}
                    </div>
                  </div>

                  <button
                    style={{
                      ...ui.btnBase,
                      height: 32,
                      padding: "0 12px",
                      background: "#2563eb",
                      color: "#fff",
                      opacity: loadingMembers || !socket ? 0.55 : 1,
                      cursor: loadingMembers || !socket ? "not-allowed" : "pointer",
                    }}
                    onClick={handleGetMembers}
                    disabled={loadingMembers || !socket}
                  >
                    {loadingMembers ? "⏳ Đang tải..." : "👥 Lấy thành viên"}
                  </button>
                </div>
              )}
            </div>
          </div>

          <div style={ui.stack}>
            <div style={ui.card}>
              <div style={ui.cardHead}>
                <span>Bước 2 — Thành viên nhóm</span>
                {members.length > 0 && (
                  <span style={ui.pill}>{selMemberIds.length}/{members.length} đã chọn</span>
                )}
              </div>

              {members.length > 0 && (
                <div style={ui.searchBox}>
                  <input
                    type="text"
                    placeholder="🔍 Tìm kiếm theo tên hoặc SĐT..."
                    value={searchText}
                    onChange={(e) => setSearchText(e.target.value)}
                    style={ui.input}
                  />
                </div>
              )}

              <div style={{ ...ui.tableWrap, maxHeight: 430 }}>
                <table style={ui.table}>
                  <thead>
                    <tr>
                      <th style={{ ...ui.th, width: 42 }}>
                        <input
                          type="checkbox"
                          checked={allFiltered && filteredMembers.length > 0}
                          onChange={toggleAllMembers}
                          disabled={filteredMembers.length === 0}
                          style={{ accentColor: "#2563eb" }}
                        />
                      </th>
                      <th style={ui.th}>Tên</th>
                      <th style={{ ...ui.th, width: 112 }}>Vai trò</th>
                      <th style={{ ...ui.th, width: 120 }}>SĐT</th>
                    </tr>
                  </thead>

                  <tbody>
                    {filteredMembers.length === 0 ? (
                      <tr>
                        <td colSpan={4} className={styles.emptyCell}>
                          <div className={styles.emptyIcon}>🏘</div>
                          <div>{loadingMembers ? "⏳ Đang tải..." : "Chọn nhóm rồi nhấn \"👥 Lấy thành viên\""}</div>
                        </td>
                      </tr>
                    ) : filteredMembers.map((m) => {
                      const selected = selMemberIds.includes(m.userId);

                      return (
                        <tr
                          key={m.userId}
                          onClick={() => toggleMember(m.userId)}
                          style={{
                            cursor: "pointer",
                            background: selected ? "#eff6ff" : "#fff",
                          }}
                        >
                          <td style={ui.td} onClick={(e) => e.stopPropagation()}>
                            <input
                              type="checkbox"
                              checked={selected}
                              onChange={() => toggleMember(m.userId)}
                              style={{ accentColor: "#2563eb" }}
                            />
                          </td>
                          <td style={ui.td}>
                            <div className={styles.accCell}>
                              {m.avatar ? (
                                <img src={m.avatar} alt="" style={ui.avatar} />
                              ) : (
                                <div style={ui.avatarPH}>{m.name?.[0] || "?"}</div>
                              )}
                              <span style={{ fontWeight: 800 }}>{m.name}</span>
                            </div>
                          </td>
                          <td style={{ ...ui.td, color: "#64748b", fontSize: 11 }}>
                            {m.role === "Trưởng nhóm" ? "👑 Trưởng nhóm" :
                              m.role === "Phó nhóm" ? "⭐ Phó nhóm" :
                                "Thành viên"}
                          </td>
                          <td style={{ ...ui.td, fontFamily: "monospace", fontSize: 11 }}>
                            {m.phone || "—"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {logs.length > 0 && (
              <div style={ui.card}>
                <div style={ui.cardHead}>📊 Nhật ký</div>

                {progress && (
                  <div style={ui.progressBox}>
                    <div style={{ display: "flex", justifyContent: "space-between", color: "#64748b", fontSize: 11, marginBottom: 6 }}>
                      <span>Đang xử lý</span>
                      <b>{progress.done}/{progress.total} ({progressPct}%)</b>
                    </div>
                    <div style={ui.progressTrack}>
                      <div style={{
                        height: "100%",
                        width: `${progressPct}%`,
                        background: "#2563eb",
                        borderRadius: 999,
                        transition: "width 0.25s ease",
                      }} />
                    </div>
                  </div>
                )}

                <div className={styles.logBox} style={{ margin: 12, maxHeight: 220 }}>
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
    </div>
  );
}
