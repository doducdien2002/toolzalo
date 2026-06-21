import React, { useState, useRef, useEffect, useCallback, useMemo } from "react";
import styles from "./MessageByPhone.module.css";
import { ConfigModal } from "./ConfigModal";
import { useStore } from "../store/useStore";

const DEFAULT_FORM = {
  doAddFriend: false,
  doSendMessage: true,
  doSendImage: false,
  skipLeaders: false,
  friendMsg: "Xin chào {name}, mình muốn kết bạn!",
  messageText: "",
  imageSources: [],
  delayMin: 3,
  delayMax: 8,
  maxLoops: 1,
  interval2Loop: 5,
};

export function MessageByFriends({ socket }) {
  const accounts = useStore((s) => s.accounts);

  const [form, setForm] = useState(DEFAULT_FORM);
  const [selAccIds, setSelAccIds] = useState([]);
  const [friends, setFriends] = useState([]);
  const [selFriendIds, setSelFriendIds] = useState([]);
  const [loadingFriends, setLoadingFriends] = useState(false);
  const [running, setRunning] = useState(false);
  const [logs, setLogs] = useState([]);
  const [progress, setProgress] = useState(null);
  const [configOpen, setConfigOpen] = useState(false);
  const [searchText, setSearchText] = useState("");
  const [errorAccIds, setErrorAccIds] = useState([]);

  const logEndRef = useRef(null);

  const accAvatarMap = useMemo(
    () => Object.fromEntries(accounts.map((a) => [a.name, a.avatar])),
    [accounts]
  );

  const addLog = useCallback((msg, type = "info") => {
    setLogs((prev) => [...prev, { time: new Date().toLocaleTimeString("vi-VN"), msg, type }]);
  }, []);

  const markAccError = useCallback((accountId) => {
    if (!accountId) return;
    setErrorAccIds((prev) => [...new Set([...prev, accountId])]);
  }, []);

  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [logs]);

  useEffect(() => {
    const validIds = accounts.map((a) => a.accountId);
    setSelAccIds((prev) => prev.filter((id) => validIds.includes(id)));
    setErrorAccIds((prev) => prev.filter((id) => validIds.includes(id)));
  }, [accounts]);

  useEffect(() => {
    if (!socket) return;

    const onFriendsList = (data) => {
      setFriends(data || []);
      setSelFriendIds((data || []).map((f) => f.userId));
      setLoadingFriends(false);
      if (!data?.length) addLog("⚠️ Không tìm thấy bạn bè nào", "warn");
      else addLog(`✅ Đã tải ${data.length} bạn bè`, "info");
    };

    const onFriendsError = ({ accountId, errorType, message }) => {
      setLoadingFriends(false);
      if (errorType === "auth") {
        markAccError(accountId);
        addLog(`🔐 ${message}`, "error");
      } else if (errorType === "ratelimit") {
        markAccError(accountId);
        addLog(`🚫 ${message}`, "error");
      } else if (errorType === "network") {
        addLog(`📡 ${message}`, "error");
      } else {
        addLog(`⛔ ${message}`, "error");
      }
    };

    const onProgress = ({ done, total, phone, name, success, error, errorType, accountId }) => {
      setProgress({ done, total });
      const target = name || phone;
      if (success) {
        addLog(`✅ [${done}/${total}] ${target} — thành công`, "success");
      } else {
        if (errorType === "auth") {
          markAccError(accountId);
          addLog(`🔐 [${done}/${total}] ${error}`, "error");
        } else if (errorType === "ratelimit") {
          markAccError(accountId);
          addLog(`🚫 [${done}/${total}] ${error}`, "error");
        } else if (errorType === "notfound") {
          addLog(`🔍 [${done}/${total}] ${target} — ${error}`, "warn");
        } else if (errorType === "network") {
          addLog(`📡 [${done}/${total}] ${target} — ${error}`, "error");
        } else {
          addLog(`❌ [${done}/${total}] ${target} — ${error}`, "error");
        }
      }
    };

    const onAccountNeedLogin = ({ accountId, message }) => {
      markAccError(accountId);
      addLog(`🔐 ${message}`, "error");
    };

    const onDone = ({ total, successCount, failCount }) => {
      setRunning(false);
      setProgress(null);
      addLog(`🏁 Hoàn tất: ${successCount}/${total} thành công, ${failCount} thất bại`, "done");
    };

    const onError = ({ message, errorType, accountId }) => {
      setRunning(false);
      if (errorType === "auth" && accountId) {
        markAccError(accountId);
        addLog(`🔐 ${message}`, "error");
      } else if (errorType === "ratelimit") {
        if (accountId) markAccError(accountId);
        addLog(`🚫 ${message}`, "error");
      } else if (errorType === "validation") {
        addLog(`⚠️ ${message}`, "warn");
      } else {
        addLog(`⛔ ${message}`, "error");
      }
    };

    const onAppError = ({ message }) => {
      addLog(`⛔ Lỗi hệ thống: ${message}`, "error");
    };

    socket.on("friends:list", onFriendsList);
    socket.on("friends:error", onFriendsError);
    socket.on("msg:progress", onProgress);
    socket.on("msg:done", onDone);
    socket.on("msg:error", onError);
    socket.on("account:needLogin", onAccountNeedLogin);
    socket.on("app:error", onAppError);

    return () => {
      socket.off("friends:list", onFriendsList);
      socket.off("friends:error", onFriendsError);
      socket.off("msg:progress", onProgress);
      socket.off("msg:done", onDone);
      socket.off("msg:error", onError);
      socket.off("account:needLogin", onAccountNeedLogin);
      socket.off("app:error", onAppError);
    };
  }, [socket, addLog, markAccError]);

  const handleLoadFriends = () => {
    if (!socket) {
      addLog("⛔ Chưa kết nối server", "error");
      return;
    }
    if (!selAccIds.length) {
      addLog("⚠️ Chọn tài khoản trước", "warn");
      return;
    }

    setLoadingFriends(true);
    setFriends([]);
    setSelFriendIds([]);
    setErrorAccIds([]);
    addLog("🔄 Đang tải danh sách bạn bè...", "info");
    socket.emit("get:friends", { accountIds: selAccIds });
  };

  const toggleAcc = (id) => {
    setSelAccIds((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  };

  const toggleAllAcc = () => {
    setSelAccIds(selAccIds.length === accounts.length ? [] : accounts.map((a) => a.accountId));
  };

  const toggleFriend = (id) => {
    setSelFriendIds((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  };

  const filtered = friends.filter((f) => {
    const q = searchText.toLowerCase();
    return !q || f.name?.toLowerCase().includes(q) || f.phone?.includes(q);
  });

  const toggleAllFriends = () => {
    setSelFriendIds(
      selFriendIds.length === filtered.length
        ? selFriendIds.filter((id) => !filtered.find((f) => f.userId === id))
        : [...new Set([...selFriendIds, ...filtered.map((f) => f.userId)])]
    );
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
    if (!selFriendIds.length) {
      addLog("⚠️ Chưa chọn bạn bè nào", "warn");
      return;
    }
    if (!form.doSendMessage && !form.doSendImage) {
      addLog("⚠️ Chưa chọn hành động trong cấu hình", "warn");
      return;
    }

    const errorAccsSelected = selAccIds.filter((id) => errorAccIds.includes(id));
    if (errorAccsSelected.length === selAccIds.length) {
      addLog("⛔ Tất cả tài khoản đang chọn đều cần đăng nhập lại.", "error");
      return;
    }
    if (errorAccsSelected.length > 0) {
      addLog(`⚠️ ${errorAccsSelected.length} tài khoản lỗi sẽ bị bỏ qua.`, "warn");
    }

    const validAccIds = selAccIds.filter((id) => !errorAccIds.includes(id));
    const targets = friends.filter((f) => selFriendIds.includes(f.userId));

    setRunning(true);
    setLogs([]);
    setProgress(null);
    setErrorAccIds([]);

    addLog(`🚀 Bắt đầu xử lý ${targets.length} bạn bè với ${validAccIds.length} tài khoản...`, "info");

    socket.emit("msg:send-by-friends", {
      accountIds: validAccIds,
      members: targets,
      doAddFriend: false,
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
  const allFilteredSelected = filtered.length > 0 && filtered.every((f) => selFriendIds.includes(f.userId));

  const ui = {
    shell: {
      padding: 14,
      display: "flex",
      flexDirection: "column",
      gap: 12,
      background: "#e6f7ff",
      minHeight: "100%",
    },
    top: {
      display: "flex",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
      padding: "12px 14px",
      background: "#fff",
      border: "1px solid #e5e7eb",
      borderRadius: 10,
      boxShadow: "0 10px 28px rgba(15,23,42,0.06)",
    },
    title: {
      fontSize: 15,
      fontWeight: 800,
      color: "#0f172a",
      display: "flex",
      alignItems: "center",
      gap: 8,
    },
    subtitle: {
      fontSize: 11,
      color: "#94a3b8",
      marginTop: 2,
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
      fontSize: 13,
      fontWeight: 800,
      cursor: "pointer",
      border: "1px solid transparent",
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
      gridTemplateColumns: "repeat(4, minmax(130px, 1fr))",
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
      fontSize: 11,
      color: "#94a3b8",
      fontWeight: 700,
      textTransform: "uppercase",
      letterSpacing: "0.04em",
    },
    statValue: {
      marginTop: 4,
      fontSize: 20,
      fontWeight: 900,
      color: "#0f172a",
      lineHeight: 1,
    },
    grid: {
      display: "grid",
      gridTemplateColumns: "minmax(440px, 0.9fr) minmax(440px, 1.1fr)",
      gap: 12,
      alignItems: "start",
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
      fontSize: 13,
      fontWeight: 900,
      color: "#0f172a",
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
      background: "#f8fafc",
      color: "#64748b",
      fontWeight: 900,
      fontSize: 11,
      textTransform: "uppercase",
      letterSpacing: "0.04em",
      padding: "10px 12px",
      textAlign: "left",
      borderBottom: "1px solid #e5e7eb",
      whiteSpace: "nowrap",
    },
    td: {
      padding: "9px 12px",
      borderBottom: "1px solid #f1f5f9",
      fontSize: 12,
      verticalAlign: "middle",
      color: "#0f172a",
    },
    footer: {
      background: "#f8fafc",
      borderTop: "1px solid #eef2f7",
      padding: "8px 12px",
      fontSize: 11,
      color: "#94a3b8",
      display: "flex",
      gap: 16,
      alignItems: "center",
      flexWrap: "wrap",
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
    warn: {
      margin: "8px 12px 12px",
      padding: "9px 11px",
      borderRadius: 8,
      background: "#fef2f2",
      border: "1px solid #fecaca",
      color: "#dc2626",
      fontSize: 12,
      lineHeight: 1.5,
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
      fontSize: 11,
      fontWeight: 900,
      color: "#2563eb",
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
  };

  const statusBadge = (status, isError = false) => ({
    display: "inline-flex",
    alignItems: "center",
    height: 22,
    padding: "0 9px",
    borderRadius: 999,
    background: isError ? "#fef2f2" : status === "Live" ? "#ecfdf5" : "#fef2f2",
    color: isError ? "#dc2626" : status === "Live" ? "#047857" : "#dc2626",
    border: `1px solid ${isError ? "#fecaca" : status === "Live" ? "#a7f3d0" : "#fecaca"}`,
    fontSize: 11,
    fontWeight: 800,
    whiteSpace: "nowrap",
  });

  return (
    <div className={styles.page}>
      <div style={ui.shell}>
        <div style={ui.top}>
          <div>
            <div style={ui.title}>💬 Nhắn tin bạn bè</div>
            <div style={ui.subtitle}>Chọn tài khoản, tải danh sách bạn bè và chạy tương tác</div>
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
                  opacity: !socket || !selFriendIds.length || !selAccIds.length ? 0.55 : 1,
                  cursor: !socket || !selFriendIds.length || !selAccIds.length ? "not-allowed" : "pointer",
                }}
                onClick={handleStart}
                disabled={!socket || !selFriendIds.length || !selAccIds.length}
              >
                ▶ Chạy ({selFriendIds.length})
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
            <div style={ui.statLabel}>Bạn bè</div>
            <div style={ui.statValue}>{friends.length}</div>
          </div>
          <div style={ui.stat}>
            <div style={ui.statLabel}>Đã chọn</div>
            <div style={ui.statValue}>{selFriendIds.length}</div>
          </div>
          <div style={ui.stat}>
            <div style={ui.statLabel}>Tài khoản lỗi</div>
            <div style={{ ...ui.statValue, color: errorAccIds.length ? "#dc2626" : "#16a34a" }}>
              {errorAccIds.length}
            </div>
          </div>
        </div>

        <ConfigModal
          open={configOpen}
          onClose={() => setConfigOpen(false)}
          onSave={(f) => setForm(f)}
          form={form}
          setForm={setForm}
          hideAddFriend={true}
        />

        <div style={ui.grid}>
          <div style={ui.card}>
            <div style={ui.cardHead}>
              <span>Danh sách tài khoản</span>
              <span style={ui.pill}>{selAccIds.length}/{accounts.length} đã chọn</span>
            </div>

            <div style={ui.tableWrap}>
              <table style={ui.table}>
                <thead>
                  <tr>
                    <th style={{ ...ui.th, width: 40 }}>
                      <input
                        type="checkbox"
                        style={{ accentColor: "#2563eb" }}
                        checked={accounts.length > 0 && selAccIds.length === accounts.length}
                        onChange={toggleAllAcc}
                      />
                    </th>
                    <th style={ui.th}>STT</th>
                    <th style={ui.th}>Avatar</th>
                    <th style={ui.th}>Phone</th>
                    <th style={ui.th}>Tên</th>
                    <th style={ui.th}>Tình trạng</th>
                  </tr>
                </thead>

                <tbody>
                  {accounts.length === 0 ? (
                    <tr>
                      <td colSpan={6} className={styles.emptyCell}>
                        <div className={styles.emptyIcon}>👤</div>
                        <div>Chưa có tài khoản</div>
                      </td>
                    </tr>
                  ) : accounts.map((a, i) => {
                    const isSel = selAccIds.includes(a.accountId);
                    const isError = errorAccIds.includes(a.accountId);

                    return (
                      <tr
                        key={a.accountId}
                        onClick={() => toggleAcc(a.accountId)}
                        style={{
                          cursor: "pointer",
                          background: isError ? "#fef2f2" : isSel ? "#eff6ff" : "#fff",
                        }}
                      >
                        <td style={ui.td} onClick={(e) => e.stopPropagation()}>
                          <input
                            type="checkbox"
                            style={{ accentColor: "#2563eb" }}
                            checked={isSel}
                            onChange={() => toggleAcc(a.accountId)}
                          />
                        </td>

                        <td style={{ ...ui.td, color: "#94a3b8" }}>{i + 1}</td>

                        <td style={ui.td}>
                          {a.avatar ? (
                            <img src={a.avatar} alt="" style={ui.avatar} />
                          ) : (
                            <div style={ui.avatarPH}>{a.name?.[0] || "?"}</div>
                          )}
                        </td>

                        <td style={{ ...ui.td, fontFamily: "monospace", fontSize: 11 }}>
                          {a.phone || "—"}
                        </td>

                        <td style={{ ...ui.td, fontWeight: 800 }}>
                          {a.name || "—"}
                        </td>

                        <td style={ui.td}>
                          <span style={statusBadge(a.status || "Live", isError)}>
                            {isError ? "🔐 Lỗi" : a.status || "Live"}
                          </span>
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

            {errorAccIds.length > 0 && (
              <div style={ui.warn}>
                ⚠️ <b>{errorAccIds.length}</b> tài khoản cần đăng nhập lại.
                Vào <b>Quản lý tài khoản</b> để xử lý.
              </div>
            )}
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={ui.card}>
              <div style={ui.cardHead}>
                <span>Danh sách bạn bè</span>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  {friends.length > 0 && (
                    <span style={ui.pill}>{selFriendIds.length}/{friends.length} đã chọn</span>
                  )}
                  <button
                    style={{
                      ...ui.btnBase,
                      height: 30,
                      padding: "0 10px",
                      fontSize: 12,
                      background: "#2563eb",
                      color: "#fff",
                      opacity: loadingFriends || !socket || !selAccIds.length ? 0.55 : 1,
                      cursor: loadingFriends || !socket || !selAccIds.length ? "not-allowed" : "pointer",
                    }}
                    onClick={handleLoadFriends}
                    disabled={loadingFriends || !socket || !selAccIds.length}
                  >
                    {loadingFriends ? "⏳ Đang tải..." : "🤝 Tải bạn bè"}
                  </button>
                </div>
              </div>

              {friends.length > 0 && (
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

              <div style={{ ...ui.tableWrap, maxHeight: 360 }}>
                <table style={ui.table}>
                  <thead>
                    <tr>
                      <th style={{ ...ui.th, width: 42 }}>
                        <input
                          type="checkbox"
                          checked={allFilteredSelected}
                          onChange={toggleAllFriends}
                          disabled={filtered.length === 0}
                          style={{ accentColor: "#2563eb" }}
                        />
                      </th>
                      <th style={ui.th}>Tên tài khoản</th>
                      <th style={ui.th}>Bạn của</th>
                      <th style={{ ...ui.th, width: 120 }}>Số điện thoại</th>
                    </tr>
                  </thead>

                  <tbody>
                    {filtered.length === 0 ? (
                      <tr>
                        <td colSpan={4} className={styles.emptyCell}>
                          <div className={styles.emptyIcon}>👥</div>
                          <div>{loadingFriends ? "⏳ Đang tải..." : "Chọn tài khoản rồi nhấn \"Tải bạn bè\""}</div>
                        </td>
                      </tr>
                    ) : filtered.map((f) => {
                      const selected = selFriendIds.includes(f.userId);

                      return (
                        <tr
                          key={f.userId}
                          onClick={() => toggleFriend(f.userId)}
                          style={{
                            cursor: "pointer",
                            background: selected ? "#eff6ff" : "#fff",
                          }}
                        >
                          <td style={ui.td} onClick={(e) => e.stopPropagation()}>
                            <input
                              type="checkbox"
                              checked={selected}
                              onChange={() => toggleFriend(f.userId)}
                              style={{ accentColor: "#2563eb" }}
                            />
                          </td>

                          <td style={ui.td}>
                            <div className={styles.accCell}>
                              {f.avatar ? (
                                <img src={f.avatar} alt="" style={ui.avatar} />
                              ) : (
                                <div style={ui.avatarPH}>{f.name?.[0] || "?"}</div>
                              )}
                              <span style={{ fontWeight: 800 }}>{f.name}</span>
                            </div>
                          </td>

                          <td style={ui.td}>
                            <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                              {accAvatarMap[f.ownerName] ? (
                                <img
                                  src={accAvatarMap[f.ownerName]}
                                  alt=""
                                  style={{ width: 24, height: 24, borderRadius: "50%", objectFit: "cover" }}
                                />
                              ) : (
                                <div style={{ ...ui.avatarPH, width: 24, height: 24, fontSize: 9 }}>
                                  {f.ownerName?.[0] || "?"}
                                </div>
                              )}
                              <span style={{ fontSize: 12, color: "#64748b" }}>{f.ownerName || "—"}</span>
                            </div>
                          </td>

                          <td style={{ ...ui.td, fontFamily: "monospace", fontSize: 11 }}>
                            {f.phone || "—"}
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
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "#64748b", marginBottom: 6 }}>
                      <span>Đang xử lý</span>
                      <b>{progress.done}/{progress.total} ({progressPct}%)</b>
                    </div>
                    <div style={ui.progressTrack}>
                      <div
                        style={{
                          height: "100%",
                          width: `${progressPct}%`,
                          background: "#2563eb",
                          borderRadius: 999,
                          transition: "width 0.25s ease",
                        }}
                      />
                    </div>
                  </div>
                )}

                <div className={styles.logBox} style={{ margin: 12, maxHeight: 190 }}>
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
