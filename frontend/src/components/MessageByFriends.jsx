import React, { useState, useRef, useEffect, useCallback, useMemo } from "react";
import styles from "./MessageByPhone.module.css";
import { ConfigModal } from "./ConfigModal";
import { useStore } from "../store/useStore";

const DEFAULT_FORM = {
  doAddFriend:   false,
  doSendMessage: true,
  doSendImage:   false,
  skipLeaders:   false,
  friendMsg:     "Xin chào {name}, mình muốn kết bạn!",
  messageText:   "",
  imageSources:  [],
  delayMin:      3,
  delayMax:      8,
  maxLoops:      1,
  interval2Loop: 5,
};

export function MessageByFriends({ socket }) {
  const accounts = useStore((s) => s.accounts);

  const [form, setForm]                     = useState(DEFAULT_FORM);
  const [selAccIds, setSelAccIds]           = useState([]);
  const [friends, setFriends]               = useState([]);
  const [selFriendIds, setSelFriendIds]     = useState([]);
  const [loadingFriends, setLoadingFriends] = useState(false);
  const [running, setRunning]               = useState(false);
  const [logs, setLogs]                     = useState([]);
  const [progress, setProgress]             = useState(null);
  const [configOpen, setConfigOpen]         = useState(false);
  const [searchText, setSearchText]         = useState("");
  const [errorAccIds, setErrorAccIds]       = useState([]);

  const logEndRef = useRef(null);

  // Map tên nick → avatar để hiển thị cột "Bạn của"
  const accAvatarMap = useMemo(
    () => Object.fromEntries(accounts.map(a => [a.name, a.avatar])),
    [accounts]
  );

  const addLog = useCallback((msg, type = "info") => {
    setLogs(prev => [...prev, { time: new Date().toLocaleTimeString("vi-VN"), msg, type }]);
  }, []);

  const markAccError = useCallback((accountId) => {
    if (!accountId) return;
    setErrorAccIds(prev => [...new Set([...prev, accountId])]);
  }, []);

  useEffect(() => { logEndRef.current?.scrollIntoView({ behavior: "smooth" }); }, [logs]);

  useEffect(() => {
    const validIds = accounts.map(a => a.accountId);
    setSelAccIds(prev => prev.filter(id => validIds.includes(id)));
    setErrorAccIds(prev => prev.filter(id => validIds.includes(id)));
  }, [accounts]);

  useEffect(() => {
    if (!socket) return;

    const onFriendsList = data => {
      setFriends(data || []);
      setSelFriendIds((data || []).map(f => f.userId));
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
      setRunning(false); setProgress(null);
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

    socket.on("friends:list",      onFriendsList);
    socket.on("friends:error",     onFriendsError);
    socket.on("msg:progress",      onProgress);
    socket.on("msg:done",          onDone);
    socket.on("msg:error",         onError);
    socket.on("account:needLogin", onAccountNeedLogin);
    socket.on("app:error",         onAppError);

    return () => {
      socket.off("friends:list",      onFriendsList);
      socket.off("friends:error",     onFriendsError);
      socket.off("msg:progress",      onProgress);
      socket.off("msg:done",          onDone);
      socket.off("msg:error",         onError);
      socket.off("account:needLogin", onAccountNeedLogin);
      socket.off("app:error",         onAppError);
    };
  }, [socket, addLog, markAccError]);

  const handleLoadFriends = () => {
    if (!socket)           { addLog("⛔ Chưa kết nối server", "error"); return; }
    if (!selAccIds.length) { addLog("⚠️ Chọn tài khoản trước", "warn"); return; }
    setLoadingFriends(true);
    setFriends([]);
    setSelFriendIds([]);
    setErrorAccIds([]);
    addLog("🔄 Đang tải danh sách bạn bè...", "info");
    socket.emit("get:friends", { accountIds: selAccIds });
  };

  const toggleAcc    = id => setSelAccIds(p => p.includes(id) ? p.filter(x => x !== id) : [...p, id]);
  const toggleAllAcc = () => setSelAccIds(selAccIds.length === accounts.length ? [] : accounts.map(a => a.accountId));

  const toggleFriend = id => setSelFriendIds(p => p.includes(id) ? p.filter(x => x !== id) : [...p, id]);
  const toggleAllFriends = () => setSelFriendIds(
    selFriendIds.length === filtered.length
      ? selFriendIds.filter(id => !filtered.find(f => f.userId === id))
      : [...new Set([...selFriendIds, ...filtered.map(f => f.userId)])]
  );

  const filtered = friends.filter(f => {
    const q = searchText.toLowerCase();
    return !q || f.name?.toLowerCase().includes(q) || f.phone?.includes(q);
  });

  const handleStart = () => {
    if (!socket)              { addLog("⛔ Chưa kết nối server", "error"); return; }
    if (!selAccIds.length)    { addLog("⚠️ Chưa chọn tài khoản", "warn"); return; }
    if (!selFriendIds.length) { addLog("⚠️ Chưa chọn bạn bè nào", "warn"); return; }
    if (!form.doSendMessage && !form.doSendImage) {
      addLog("⚠️ Chưa chọn hành động trong cấu hình", "warn"); return;
    }
    const errorAccsSelected = selAccIds.filter(id => errorAccIds.includes(id));
    if (errorAccsSelected.length === selAccIds.length) {
      addLog("⛔ Tất cả tài khoản đang chọn đều cần đăng nhập lại.", "error"); return;
    }
    if (errorAccsSelected.length > 0) {
      addLog(`⚠️ ${errorAccsSelected.length} tài khoản lỗi sẽ bị bỏ qua.`, "warn");
    }
    const validAccIds = selAccIds.filter(id => !errorAccIds.includes(id));
    const targets     = friends.filter(f => selFriendIds.includes(f.userId));
    setRunning(true); setLogs([]); setProgress(null); setErrorAccIds([]);
    addLog(`🚀 Bắt đầu xử lý ${targets.length} bạn bè với ${validAccIds.length} tài khoản...`, "info");
    socket.emit("msg:send-by-friends", {
      accountIds:    validAccIds,
      members:       targets,
      doAddFriend:   false,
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
  const allFilteredSelected = filtered.length > 0 && filtered.every(f => selFriendIds.includes(f.userId));

  // ── inline styles cho bảng tài khoản giống InviteToGroup ──
  const th = {
    background: "#f9fafb",
    color: "#6b7280",
    fontWeight: 600,
    fontSize: 11,
    textTransform: "uppercase",
    letterSpacing: "0.07em",
    padding: "8px 10px",
    textAlign: "left",
    borderBottom: "1px solid #e5e7eb",
    position: "sticky",
    top: 0,
    whiteSpace: "nowrap",
  };

  const td = {
    padding: "7px 10px",
    borderBottom: "1px solid #f3f4f6",
    fontSize: 12,
    verticalAlign: "middle",
  };

  const statusBadge = (status) => ({
    background:   status === "Live" ? "#f0fdf4" : "#fef2f2",
    color:        status === "Live" ? "#16a34a" : "#dc2626",
    border:       `1px solid ${status === "Live" ? "#bbf7d0" : "#fecaca"}`,
    borderRadius: 10,
    padding:      "1px 8px",
    fontSize:     10,
    fontWeight:   500,
    whiteSpace:   "nowrap",
  });

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <div className={styles.headerBtns}>
          <button className={styles.btnConfig} onClick={() => setConfigOpen(true)}>⚙ Cấu hình tương tác</button>
          {running
            ? <button className={styles.btnStop} onClick={handleStop}>⏹ Dừng</button>
            : <button className={styles.btnStart} onClick={handleStart}
                disabled={!socket || !selFriendIds.length || !selAccIds.length}>
                ▶ Chạy ({selFriendIds.length})
              </button>}
        </div>
      </div>

      <ConfigModal
        open={configOpen}
        onClose={() => setConfigOpen(false)}
        onSave={f => setForm(f)}
        form={form}
        setForm={setForm}
        hideAddFriend={true}
      />

      <div className={styles.body}>
        <div className={styles.rightPanel}>

          {/* ════════════════════════════════════════
              BẢNG TÀI KHOẢN — full columns giống InviteToGroup
          ════════════════════════════════════════ */}
          <div className={styles.rightSection}>
            <div className={styles.rightSectionTitle}>
              Danh sách tài khoản
              <span className={styles.selCount}>{selAccIds.length}/{accounts.length} đã chọn</span>
            </div>

            <div style={{ overflowX: "auto", maxHeight: 260, overflowY: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead>
                  <tr>
                    <th style={{ ...th, width: 36 }}>
                      <input
                        type="checkbox"
                        style={{ accentColor: "#3b82f6" }}
                        checked={accounts.length > 0 && selAccIds.length === accounts.length}
                        onChange={toggleAllAcc}
                      />
                    </th>
                    <th style={th}>STT</th>
                    <th style={th}>Avatar</th>
                    <th style={th}>Phone</th>
                    <th style={th}>Tên</th>
                    <th style={th}>Ngày sinh</th>
                    <th style={th}>Giới tính</th>
                    <th style={th}>Friend</th>
                    <th style={th}>Lần tương tác cuối</th>
                    <th style={th}>Tình trạng</th>
                    <th style={th}>Ghi chú</th>
                  </tr>
                </thead>
                <tbody>
                  {accounts.length === 0
                    ? <tr>
                        <td colSpan={11} className={styles.emptyCell}>
                          <div className={styles.emptyIcon}>👤</div>
                          <div>Chưa có tài khoản</div>
                        </td>
                      </tr>
                    : accounts.map((a, i) => {
                        const isSel   = selAccIds.includes(a.accountId);
                        const isError = errorAccIds.includes(a.accountId);
                        return (
                          <tr
                            key={a.accountId}
                            onClick={() => toggleAcc(a.accountId)}
                            style={{
                              cursor: "pointer",
                              background: isError
                                ? "rgba(255,80,80,0.07)"
                                : isSel
                                ? "#eff6ff"
                                : undefined,
                            }}
                            onMouseEnter={e => {
                              if (!isSel && !isError) e.currentTarget.style.background = "#f9fafb";
                            }}
                            onMouseLeave={e => {
                              if (!isSel && !isError) e.currentTarget.style.background = "";
                            }}
                          >
                            {/* Checkbox */}
                            <td style={td} onClick={e => e.stopPropagation()}>
                              <input
                                type="checkbox"
                                style={{ accentColor: "#3b82f6" }}
                                checked={isSel}
                                onChange={() => toggleAcc(a.accountId)}
                              />
                            </td>

                            {/* STT */}
                            <td style={{ ...td, color: "#9ca3af" }}>{i + 1}</td>

                            {/* Avatar */}
                            <td style={td}>
                              {a.avatar
                                ? <img
                                    src={a.avatar}
                                    alt=""
                                    style={{ width: 28, height: 28, borderRadius: "50%", objectFit: "cover" }}
                                  />
                                : <div style={{
                                    width: 28, height: 28, borderRadius: "50%",
                                    background: "#dbeafe",
                                    border: "1px solid #2563eb55",
                                    display: "flex", alignItems: "center", justifyContent: "center",
                                    fontSize: 10, fontWeight: 700, color: "#2563eb", flexShrink: 0,
                                  }}>
                                    {a.name?.[0] || "?"}
                                  </div>
                              }
                            </td>

                            {/* Phone */}
                            <td style={{ ...td, fontFamily: "monospace", fontSize: 11 }}>
                              {a.phone || "—"}
                            </td>

                            {/* Tên */}
                            <td style={{ ...td, fontWeight: 500 }}>{a.name || "—"}</td>

                            {/* Ngày sinh */}
                            <td style={{ ...td, fontSize: 11, color: "#6b7280" }}>
                              {a.dob || "—"}
                            </td>

                            {/* Giới tính */}
                            <td style={{ ...td, fontSize: 11 }}>
                              {a.gender || "—"}
                            </td>

                            {/* Friend count */}
                            <td style={{ ...td, fontFamily: "monospace", fontSize: 11, textAlign: "center" }}>
                              {a.friendCount ?? a.friend ?? "—"}
                            </td>

                            {/* Lần tương tác cuối */}
                            <td style={{ ...td, fontSize: 11, color: "#6b7280" }}>
                              {a.lastInteract || "—"}
                            </td>

                            {/* Tình trạng */}
                            <td style={td}>
                              {isError
                                ? <span style={{
                                    background: "#fef2f2", color: "#ff5050",
                                    border: "1px solid #fecaca", borderRadius: 10,
                                    padding: "1px 8px", fontSize: 10, fontWeight: 500,
                                  }}>
                                    🔐 Lỗi
                                  </span>
                                : <span style={statusBadge(a.status || "Live")}>
                                    {a.status || "Live"}
                                  </span>
                              }
                            </td>

                            {/* Ghi chú */}
                            <td style={{
                              ...td, fontSize: 11, color: "#16a34a",
                              maxWidth: 180, overflow: "hidden",
                              textOverflow: "ellipsis", whiteSpace: "nowrap",
                            }}>
                              {a.note || ""}
                            </td>
                          </tr>
                        );
                      })}
                </tbody>
              </table>
            </div>

            {/* Footer đếm */}
            <div style={{
              background: "#f9fafb", borderTop: "1px solid #f3f4f6",
              padding: "6px 12px", fontSize: 11, color: "#9ca3af",
              display: "flex", gap: 16,
            }}>
              <span>Đã chọn: <b style={{ color: "#2563eb" }}>{selAccIds.length}</b></span>
              <span>Tất cả: <b style={{ color: "#2563eb" }}>{accounts.length}</b></span>
            </div>

            {errorAccIds.length > 0 && (
              <div style={{
                margin: "6px 12px 8px", padding: "7px 10px", borderRadius: 6,
                background: "rgba(255,80,80,0.08)", border: "1px solid rgba(255,80,80,0.25)",
                fontSize: 12, color: "#ff5050", lineHeight: 1.5,
              }}>
                ⚠️ <b>{errorAccIds.length}</b> tài khoản cần đăng nhập lại.
                Vào <b>Quản lý tài khoản</b> để xử lý.
              </div>
            )}
          </div>

          {/* ════════════════════════════════════════
              BẢNG BẠN BÈ — giữ nguyên giao diện gốc
          ════════════════════════════════════════ */}
          <div className={styles.rightSection}>
            <div className={styles.rightSectionTitle}>
              Danh sách bạn bè
              {friends.length > 0 && (
                <span className={styles.selCount}>{selFriendIds.length}/{friends.length} đã chọn</span>
              )}
              <button
                className={styles.btnAction}
                onClick={handleLoadFriends}
                disabled={loadingFriends || !socket || !selAccIds.length}
              >
                {loadingFriends ? "⏳ Đang tải..." : "🤝 Tải bạn bè"}
              </button>
            </div>

            {friends.length > 0 && (
              <div style={{ padding: "6px 0" }}>
                <input
                  type="text"
                  placeholder="🔍 Tìm kiếm theo tên hoặc SĐT..."
                  value={searchText}
                  onChange={e => setSearchText(e.target.value)}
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
                <thead>
                  <tr>
                    <th>
                      <input
                        type="checkbox"
                        checked={allFilteredSelected}
                        onChange={toggleAllFriends}
                        disabled={filtered.length === 0}
                      />
                    </th>
                    <th>Tên tài khoản</th>
                    <th>Bạn của</th>
                    <th style={{ width: 120 }}>Số điện thoại</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.length === 0
                    ? <tr>
                        <td colSpan={4} className={styles.emptyCell}>
                          <div className={styles.emptyIcon}>👥</div>
                          <div>{loadingFriends ? "⏳ Đang tải..." : "Chọn tài khoản rồi nhấn \"Tải bạn bè\""}</div>
                        </td>
                      </tr>
                    : filtered.map(f => (
                        <tr
                          key={f.userId}
                          className={selFriendIds.includes(f.userId) ? styles.rowSel : ""}
                          onClick={() => toggleFriend(f.userId)}
                        >
                          <td onClick={e => e.stopPropagation()}>
                            <input
                              type="checkbox"
                              checked={selFriendIds.includes(f.userId)}
                              onChange={() => toggleFriend(f.userId)}
                            />
                          </td>

                          {/* Tên + Avatar */}
                          <td>
                            <div className={styles.accCell}>
                              {f.avatar
                                ? <img src={f.avatar} alt="" className={styles.avatarSmall} />
                                : <div className={styles.avatarPH}>{f.name?.[0] || "?"}</div>}
                              <span className={styles.accName}>{f.name}</span>
                            </div>
                          </td>

                          {/* Bạn của */}
                          <td>
                            <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
                              {accAvatarMap[f.ownerName]
                                ? <img
                                    src={accAvatarMap[f.ownerName]}
                                    alt=""
                                    style={{ width: 22, height: 22, borderRadius: "50%", objectFit: "cover", flexShrink: 0 }}
                                  />
                                : <div style={{
                                    width: 22, height: 22, borderRadius: "50%",
                                    background: "linear-gradient(135deg, var(--blue), #60a5fa)",
                                    display: "flex", alignItems: "center", justifyContent: "center",
                                    fontSize: 9, fontWeight: 700, color: "#fff", flexShrink: 0,
                                  }}>
                                    {f.ownerName?.[0] || "?"}
                                  </div>
                              }
                              <span style={{ fontSize: 11, color: "var(--text3)" }}>
                                {f.ownerName || "—"}
                              </span>
                            </div>
                          </td>

                          <td style={{ fontFamily: "monospace", fontSize: 11 }}>{f.phone || "—"}</td>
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
                    <span className={styles.progressLabel}>
                      {progress.done}/{progress.total} ({progressPct}%)
                    </span>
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