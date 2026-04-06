import React, { useState, useRef, useEffect, useCallback } from "react";
import styles from "./MessageByPhone.module.css";
import { ConfigModal } from "./ConfigModal";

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
  const [form, setForm]                 = useState(DEFAULT_FORM);
  const [accounts, setAccounts]         = useState([]);
  const [selAccIds, setSelAccIds]       = useState([]);
  const [friends, setFriends]           = useState([]);
  const [selFriendIds, setSelFriendIds] = useState([]);
  const [loadingFriends, setLoadingFriends] = useState(false);
  const [running, setRunning]           = useState(false);
  const [logs, setLogs]                 = useState([]);
  const [progress, setProgress]         = useState(null);
  const [configOpen, setConfigOpen]     = useState(false);
  const [searchText, setSearchText]     = useState("");

  const logEndRef = useRef(null);

  const addLog = useCallback((msg, type = "info") => {
    setLogs(prev => [...prev, { time: new Date().toLocaleTimeString("vi-VN"), msg, type }]);
  }, []);

  useEffect(() => { logEndRef.current?.scrollIntoView({ behavior: "smooth" }); }, [logs]);

  useEffect(() => {
    if (!socket) return;
    socket.emit("get:accounts");

    socket.on("accounts", data => setAccounts(data || []));

    socket.on("friends:list", data => {
      setFriends(data || []);
      setSelFriendIds((data || []).map(f => f.userId));
      setLoadingFriends(false);
      if (!data?.length) addLog("⚠️ Không tìm thấy bạn bè nào", "warn");
      else addLog(`✅ Đã tải ${data.length} bạn bè`, "info");
    });

    socket.on("friends:error", ({ message }) => {
      setLoadingFriends(false);
      addLog(`⛔ Lỗi tải bạn bè: ${message}`, "error");
    });

    socket.on("msg:progress", ({ done, total, phone, name, success, error }) => {
      setProgress({ done, total });
      const target = name || phone;
      if (success) addLog(`✅ [${done}/${total}] ${target} — thành công`, "success");
      else         addLog(`❌ [${done}/${total}] ${target} — thất bại: ${error}`, "error");
    });

    socket.on("msg:done", ({ total, successCount, failCount }) => {
      setRunning(false); setProgress(null);
      addLog(`🏁 Hoàn tất: ${successCount}/${total} thành công, ${failCount} thất bại`, "done");
    });

    socket.on("msg:error", ({ message }) => {
      setRunning(false);
      addLog(`⛔ ${message}`, "error");
    });

    return () => {
      ["accounts","friends:list","friends:error","msg:progress","msg:done","msg:error"]
        .forEach(e => socket.off(e));
    };
  }, [socket, addLog]);

  /* ── Load friends ── */
  const handleLoadFriends = () => {
    if (!socket)           { addLog("⛔ Chưa kết nối server", "error"); return; }
    if (!selAccIds.length) { addLog("⚠️ Chọn tài khoản trước", "warn"); return; }
    setLoadingFriends(true);
    setFriends([]);
    setSelFriendIds([]);
    addLog("🔄 Đang tải danh sách bạn bè...", "info");
    socket.emit("get:friends", { accountIds: selAccIds });
  };

  /* ── Toggles ── */
  const toggleAcc      = id => setSelAccIds(p => p.includes(id) ? p.filter(x => x !== id) : [...p, id]);
  const toggleAllAcc   = () => setSelAccIds(selAccIds.length === accounts.length ? [] : accounts.map(a => a.accountId));
  const toggleFriend   = id => setSelFriendIds(p => p.includes(id) ? p.filter(x => x !== id) : [...p, id]);
  const toggleAllFriends = () => setSelFriendIds(
    selFriendIds.length === filtered.length
      ? selFriendIds.filter(id => !filtered.find(f => f.userId === id))
      : [...new Set([...selFriendIds, ...filtered.map(f => f.userId)])]
  );

  /* ── Filter ── */
  const filtered = friends.filter(f => {
    const q = searchText.toLowerCase();
    return !q || f.name?.toLowerCase().includes(q) || f.phone?.includes(q);
  });

  /* ── Run ── */
  const handleStart = () => {
    if (!socket)             { addLog("⛔ Chưa kết nối server", "error"); return; }
    if (!selAccIds.length)   { addLog("⚠️ Chưa chọn tài khoản", "warn"); return; }
    if (!selFriendIds.length){ addLog("⚠️ Chưa chọn bạn bè nào", "warn"); return; }
    if (!form.doSendMessage && !form.doSendImage) {
      addLog("⚠️ Chưa chọn hành động trong cấu hình", "warn"); return;
    }
    const targets = friends.filter(f => selFriendIds.includes(f.userId));
    setRunning(true); setLogs([]); setProgress(null);
    addLog(`🚀 Bắt đầu xử lý ${targets.length} bạn bè...`, "info");
    socket.emit("msg:send-by-friends", {
      accountIds:    selAccIds,
      members:       targets,
      doAddFriend:   false,              // ← luôn false, đã là bạn rồi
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

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <h2 className={styles.title}>
          <span className={`${styles.connDot} ${socket ? styles.connOk : styles.connErr}`} />
          🤝 NHẮN TIN THEO BẠN BÈ
        </h2>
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
        hideAddFriend={true}   // ← ẩn checkbox kết bạn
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
                <th>Số điện thoại</th><th>Tên</th>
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
                      <td>{a.phone || "—"}</td><td>{a.name}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>

          {/* ── Danh sách bạn bè ── */}
          <div className={styles.rightSection}>
            <div className={styles.rightSectionTitle}>
              Danh sách bạn bè
              {friends.length > 0 && (
                <span className={styles.selCount}>{selFriendIds.length}/{friends.length} đã chọn</span>
              )}
              <button className={styles.btnAction} onClick={handleLoadFriends}
                disabled={loadingFriends || !socket || !selAccIds.length}>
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

            <table className={styles.table}>
              <thead><tr>
                <th><input type="checkbox"
                  checked={allFilteredSelected} onChange={toggleAllFriends}
                  disabled={filtered.length === 0} /></th>
                <th style={{ width: 40 }}>Ảnh</th>
                <th>Tên tài khoản</th>
                <th>Bạn của</th>
                <th style={{ width: 120 }}>Số điện thoại</th>
              </tr></thead>
              <tbody>
                {filtered.length === 0
                  ? <tr><td colSpan={5} className={styles.emptyCell}>
                      <div className={styles.emptyIcon}>👥</div>
                      <div>{loadingFriends ? "⏳ Đang tải..." : "Chọn tài khoản rồi nhấn \"Tải bạn bè\""}</div>
                    </td></tr>
                  : filtered.map(f => (
                    <tr key={f.userId}
                      className={selFriendIds.includes(f.userId) ? styles.rowSel : ""}
                      onClick={() => toggleFriend(f.userId)}>
                      <td onClick={e => e.stopPropagation()}>
                        <input type="checkbox" checked={selFriendIds.includes(f.userId)}
                          onChange={() => toggleFriend(f.userId)} />
                      </td>
                      <td>
                        {f.avatar
                          ? <img src={f.avatar} alt="" className={styles.avatarSmall} />
                          : <div className={styles.avatarPH}>{f.name?.[0] || "?"}</div>}
                      </td>
                      <td>{f.name}</td>
                      <td style={{ fontSize: 11, color: "var(--text3)" }}>{f.ownerName || "—"}</td>
                      <td style={{ fontFamily: "monospace", fontSize: 11 }}>{f.phone || "—"}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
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