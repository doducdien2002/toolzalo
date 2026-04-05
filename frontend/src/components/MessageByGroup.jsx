import React, { useState, useRef, useEffect, useCallback } from "react";
import styles from "./MessageByPhone.module.css";
import { ConfigModal } from "./ConfigModal";

export function MessageByGroup({ socket }) {
  const [form, setForm] = useState({
    tenYeuCau:          "13.12ntnhom",
    doiTaiKhoan:        0,
    tgTamDungTu:        1,
    tgTamDungDen:       2,
    dungLaiLan:         1,
    dungLaiGiay:        1,
    gioiHanLan:         1,
    gioiHanDonVi:       1,
    gioiHanLoai:        "Phút",
    tuDongKetBan:       true,
    khongGuiTruongNhom: true,
    noiDung:            "",
  });

  const [accounts, setAccounts]             = useState([]);
  const [selAccIds, setSelAccIds]           = useState([]);
  const [groups, setGroups]                 = useState([]);
  const [selectedGroup, setSelectedGroup]   = useState(null);
  const [loadingGroups, setLoadingGroups]   = useState(false);
  const [members, setMembers]               = useState([]);
  const [selMemberIds, setSelMemberIds]     = useState([]);
  const [loadingMembers, setLoadingMembers] = useState(false);
  const [image, setImage]                   = useState(null);
  const [running, setRunning]               = useState(false);
  const [logs, setLogs]                     = useState([]);
  const [progress, setProgress]             = useState(null);
  const [configOpen, setConfigOpen]         = useState(false);

  const logEndRef = useRef(null);

  const addLog = useCallback((msg, type = "info") => {
    const time = new Date().toLocaleTimeString("vi-VN");
    setLogs(prev => [...prev, { time, msg, type }]);
  }, []);

  useEffect(() => { logEndRef.current?.scrollIntoView({ behavior: "smooth" }); }, [logs]);

  useEffect(() => {
    if (!socket) return;
    socket.emit("get:accounts");
    socket.on("accounts", (data) => setAccounts(data || []));
    socket.on("groups:list", (data) => {
      setGroups(data || []); setLoadingGroups(false);
      if (!data?.length) addLog("⚠️ Không tìm thấy nhóm nào", "warn");
      else addLog(`📋 Đã tải ${data.length} nhóm`, "info");
    });
    socket.on("group-members:list", (data) => {
      setMembers(data || []); setSelMemberIds([]); setLoadingMembers(false);
      if (!data?.length) addLog("⚠️ Nhóm không có thành viên", "warn");
      else addLog(`✅ Đã tải ${data.length} thành viên`, "info");
    });
    socket.on("msg:progress", ({ done, total, phone, name, success, error }) => {
      setProgress({ done, total });
      const target = name || phone;
      if (success) addLog(`✅ [${done}/${total}] Gửi tới ${target} thành công`, "success");
      else         addLog(`❌ [${done}/${total}] Gửi tới ${target} thất bại: ${error}`, "error");
    });
    socket.on("msg:done", ({ total, successCount, failCount }) => {
      setRunning(false); setProgress(null);
      addLog(`🏁 Hoàn tất: ${successCount}/${total} thành công, ${failCount} thất bại`, "done");
    });
    socket.on("msg:error", ({ message }) => { setRunning(false); addLog(`⛔ Lỗi: ${message}`, "error"); });
    return () => {
      ["accounts","groups:list","group-members:list","msg:progress","msg:done","msg:error"]
        .forEach(e => socket.off(e));
    };
  }, [socket, addLog]);

  const handleLoadGroups = () => {
    if (!socket)           { addLog("⛔ Chưa kết nối server", "error"); return; }
    if (!selAccIds.length) { addLog("⚠️ Chọn tài khoản trước", "warn"); return; }
    setLoadingGroups(true); setGroups([]); setSelectedGroup(null); setMembers([]); setSelMemberIds([]);
    addLog("🔄 Đang tải danh sách nhóm...", "info");
    socket.emit("get:groups", { accountIds: selAccIds });
  };

  const handleGetMembers = () => {
    if (!socket)        { addLog("⛔ Chưa kết nối server", "error"); return; }
    if (!selectedGroup) { addLog("⚠️ Chọn 1 nhóm trước", "warn"); return; }
    setMembers([]); setSelMemberIds([]); setLoadingMembers(true);
    addLog(`🔄 Đang tải thành viên nhóm "${selectedGroup.name}"...`, "info");
    socket.emit("get:group-members", {
      accountId: selectedGroup.accountId, groupLink: selectedGroup.groupLink,
      groupId: selectedGroup.groupId, skipLeader: form.khongGuiTruongNhom,
    });
  };

  const toggleAcc        = (id) => setSelAccIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  const toggleAllAcc     = () => setSelAccIds(selAccIds.length === accounts.length ? [] : accounts.map(a => a.accountId));
  const toggleMember     = (id) => setSelMemberIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  const toggleAllMembers = () => setSelMemberIds(selMemberIds.length === members.length ? [] : members.map(m => m.userId));

  const buildPayload = (imageBase64 = null) => ({
    accountIds: selAccIds,
    memberIds: selMemberIds.length ? selMemberIds : members.map(m => m.userId),
    message: form.noiDung,
    ...(imageBase64 ? { imageBase64 } : {}),
    config: {
      doiTaiKhoan: Number(form.doiTaiKhoan), tgTamDungTu: Number(form.tgTamDungTu),
      tgTamDungDen: Number(form.tgTamDungDen), dungLaiLan: Number(form.dungLaiLan),
      dungLaiGiay: Number(form.dungLaiGiay), gioiHanLan: Number(form.gioiHanLan),
      gioiHanDonVi: Number(form.gioiHanDonVi), gioiHanLoai: form.gioiHanLoai,
      tuDongKetBan: form.tuDongKetBan, khongGuiTruongNhom: form.khongGuiTruongNhom,
    },
  });

  const handleStart = () => {
    if (!socket)              { addLog("⛔ Chưa kết nối server", "error"); return; }
    if (!selAccIds.length)    { addLog("⚠️ Chưa chọn tài khoản", "warn"); return; }
    if (!members.length)      { addLog("⚠️ Chưa tải danh sách thành viên nhóm", "warn"); return; }
    if (!form.noiDung.trim()) { addLog("⚠️ Chưa nhập nội dung tin nhắn", "warn"); return; }
    setRunning(true); setLogs([]);
    addLog("🚀 Bắt đầu gửi tin theo thành viên nhóm...", "info");
    if (image?.file) {
      const reader = new FileReader();
      reader.onload = (ev) => socket.emit("msg:send-by-group", buildPayload(ev.target.result));
      reader.readAsDataURL(image.file);
    } else { socket.emit("msg:send-by-group", buildPayload()); }
  };

  const handleStop = () => { socket?.emit("msg:stop"); setRunning(false); addLog("⏹️ Đã yêu cầu dừng", "warn"); };
  const progressPct = progress ? Math.round((progress.done / progress.total) * 100) : 0;

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <h2 className={styles.title}>
          <span className={`${styles.connDot} ${socket ? styles.connOk : styles.connErr}`} />
          👥 NHẮN TIN THEO THÀNH VIÊN NHÓM
        </h2>
        <div className={styles.headerBtns}>
          <button className={styles.btnConfig} onClick={() => setConfigOpen(true)}>⚙ Cấu hình tương tác</button>
          {running
            ? <button className={styles.btnStop} onClick={handleStop}>⏹ Dừng</button>
            : <button className={styles.btnStart} onClick={handleStart} disabled={!socket}>▶ Chạy ({members.length})</button>}
        </div>
      </div>

      <ConfigModal
        open={configOpen} onClose={() => setConfigOpen(false)}
        form={form} setForm={setForm} image={image} setImage={setImage}
        extraFields={<>
          <label><input type="checkbox" checked={form.tuDongKetBan} onChange={e => setForm(f => ({ ...f, tuDongKetBan: e.target.checked }))} />{" "}Tự động kết bạn nếu chưa là bạn</label>
          <label><input type="checkbox" checked={form.khongGuiTruongNhom} onChange={e => setForm(f => ({ ...f, khongGuiTruongNhom: e.target.checked }))} />{" "}Không gửi cho trưởng nhóm, phó nhóm</label>
        </>}
      />

      <div className={styles.body}>
        <div className={styles.rightPanel}>

          {/* Tài khoản */}
          <div className={styles.rightSection}>
            <div className={styles.rightSectionTitle}>
              Danh sách tài khoản
              <span className={styles.selCount}>{selAccIds.length}/{accounts.length} đã chọn</span>
            </div>
            <table className={styles.table}>
              <thead><tr>
                <th><input type="checkbox" checked={accounts.length > 0 && selAccIds.length === accounts.length} onChange={toggleAllAcc} /></th>
                <th>Số điện thoại</th><th>Tên</th>
              </tr></thead>
              <tbody>
                {accounts.length === 0
                  ? <tr><td colSpan={3} className={styles.emptyCell}><div className={styles.emptyIcon}>👤</div><div>Chưa có tài khoản</div></td></tr>
                  : accounts.map(a => (
                    <tr key={a.accountId} className={selAccIds.includes(a.accountId) ? styles.rowSel : ""} onClick={() => toggleAcc(a.accountId)}>
                      <td><input type="checkbox" readOnly checked={selAccIds.includes(a.accountId)} /></td>
                      <td>{a.phone}</td><td>{a.name}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>

          {/* Bước 1: Nhóm */}
          <div className={styles.rightSection}>
            <div className={styles.rightSectionTitle}>
              Bước 1 — Chọn nhóm
              {groups.length > 0 && <span className={styles.selCount}>{groups.length} nhóm</span>}
              <button className={styles.btnAction} onClick={handleLoadGroups} disabled={loadingGroups || !socket || !selAccIds.length}>
                {loadingGroups ? "⏳ Đang tải..." : "📋 Tải nhóm"}
              </button>
            </div>
            <table className={styles.table}>
              <thead><tr><th></th><th>Ảnh</th><th>Tên nhóm</th><th>Link</th><th>SL</th></tr></thead>
              <tbody>
                {groups.length === 0
                  ? <tr><td colSpan={5} className={styles.emptyCell}><div className={styles.emptyIcon}>📋</div><div>Chọn tài khoản rồi nhấn "Tải nhóm"</div></td></tr>
                  : groups.map(g => (
                    <tr key={g.groupId} className={selectedGroup?.groupId === g.groupId ? styles.rowSel : ""} onClick={() => setSelectedGroup(g)} style={{ cursor: "pointer" }}>
                      <td><input type="radio" readOnly checked={selectedGroup?.groupId === g.groupId} /></td>
                      <td>{g.avatar ? <img src={g.avatar} alt="" className={styles.avatarSmall} /> : <div className={styles.avatarPH}>{g.name?.[0]}</div>}</td>
                      <td>{g.name}</td>
                      <td style={{ fontSize: 11, color: "var(--text3)" }}>{g.groupLink ? "🔗 Có link" : "—"}</td>
                      <td style={{ fontFamily: "monospace", fontSize: 11 }}>{g.totalMember || "—"}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
            {selectedGroup && (
              <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginTop: 8 }}>
                <span style={{ fontSize: 13 }}>✅ Đã chọn: <b>{selectedGroup.name}</b></span>
                <button className={styles.btnAction} onClick={handleGetMembers} disabled={loadingMembers || !socket} style={{ marginLeft: "auto" }}>
                  {loadingMembers ? "⏳ Đang tải..." : "👥 Lấy thành viên"}
                </button>
              </div>
            )}
          </div>

          {/* Bước 2: Thành viên */}
          <div className={styles.rightSection}>
            <div className={styles.rightSectionTitle}>
              Bước 2 — Thành viên nhóm
              {members.length > 0 && <span className={styles.selCount}>{selMemberIds.length}/{members.length} đã chọn</span>}
            </div>
            <table className={styles.table}>
              <thead><tr>
                <th><input type="checkbox" checked={members.length > 0 && selMemberIds.length === members.length} onChange={toggleAllMembers} /></th>
                <th>Ảnh</th><th>Tên</th><th>Vai trò</th><th>SĐT</th>
              </tr></thead>
              <tbody>
                {members.length === 0
                  ? <tr><td colSpan={5} className={styles.emptyCell}><div className={styles.emptyIcon}>🏘</div><div>{loadingMembers ? "⏳ Đang tải..." : "Chọn nhóm rồi nhấn \"👥 Lấy thành viên\""}</div></td></tr>
                  : members.map(m => (
                    <tr key={m.userId} className={selMemberIds.includes(m.userId) ? styles.rowSel : ""} onClick={() => toggleMember(m.userId)}>
                      <td><input type="checkbox" readOnly checked={selMemberIds.includes(m.userId)} /></td>
                      <td>{m.avatar ? <img src={m.avatar} alt="" className={styles.avatarSmall} /> : <div className={styles.avatarPH}>{m.name?.[0]}</div>}</td>
                      <td>{m.name}</td>
                      <td style={{ fontSize: 11, color: "var(--text3)" }}>{m.role || "—"}</td>
                      <td style={{ fontFamily: "monospace", fontSize: 11 }}>{m.phone || "—"}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>

          {/* Log */}
          {logs.length > 0 && (
            <div className={styles.rightSection}>
              <div className={styles.rightSectionTitle}>Nhật ký</div>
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