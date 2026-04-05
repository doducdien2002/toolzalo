import React, { useState, useRef, useEffect, useCallback } from "react";
import styles from "./MessageByPhone.module.css";
import { ConfigModal } from "./ConfigModal";

export function MessageByPhone({ socket }) {
  const [form, setForm] = useState({
    tenYeuCau:    "13.12nt",
    doiTaiKhoan:  5,
    tgTamDungTu:  1,
    tgTamDungDen: 2,
    dungLaiLan:   1,
    dungLaiGiay:  1,
    gioiHanLan:   1,
    gioiHanDonVi: 1,
    gioiHanLoai:  "Phút",
    tuDongKetBan: false,
    locTrung:     false,
    chiaDeu:      true,
    noiDung:      "",
  });

  const [phones, setPhones]         = useState([]);
  const [accounts, setAccounts]     = useState([]);
  const [selAccIds, setSelAccIds]   = useState([]);
  const [image, setImage]           = useState(null);
  const [running, setRunning]       = useState(false);
  const [logs, setLogs]             = useState([]);
  const [progress, setProgress]     = useState(null);
  const [configOpen, setConfigOpen] = useState(false);

  const txtInputRef = useRef(null);
  const logEndRef   = useRef(null);

  const addLog = useCallback((msg, type = "info") => {
    const time = new Date().toLocaleTimeString("vi-VN");
    setLogs(prev => [...prev, { time, msg, type }]);
  }, []);

  useEffect(() => { logEndRef.current?.scrollIntoView({ behavior: "smooth" }); }, [logs]);

  useEffect(() => {
    if (!socket) return;
    socket.emit("get:accounts");
    socket.on("accounts", (data) => setAccounts(data || []));
    socket.on("msg:progress", ({ done, total, phone, success, error }) => {
      setProgress({ done, total });
      if (success) addLog(`✅ [${done}/${total}] Gửi tới ${phone} thành công`, "success");
      else         addLog(`❌ [${done}/${total}] Gửi tới ${phone} thất bại: ${error}`, "error");
    });
    socket.on("msg:done", ({ total, successCount, failCount }) => {
      setRunning(false); setProgress(null);
      addLog(`🏁 Hoàn tất: ${successCount}/${total} thành công, ${failCount} thất bại`, "done");
    });
    socket.on("msg:error", ({ message }) => {
      setRunning(false);
      addLog(`⛔ Lỗi: ${message}`, "error");
    });
    return () => { socket.off("accounts"); socket.off("msg:progress"); socket.off("msg:done"); socket.off("msg:error"); };
  }, [socket, addLog]);

  const handleUploadTxt = (e) => {
    const file = e.target.files[0]; if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const lines = ev.target.result.split("\n").map(l => l.trim()).filter(Boolean);
      setPhones(lines.map((p, i) => ({ id: i, phone: p })));
      addLog(`📋 Đã tải ${lines.length} số điện thoại`, "info");
    };
    reader.readAsText(file); e.target.value = "";
  };

  const toggleAcc    = (id) => setSelAccIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  const toggleAllAcc = () => setSelAccIds(selAccIds.length === accounts.length ? [] : accounts.map(a => a.accountId));

  const buildPayload = (imageBase64 = null) => ({
    accountIds: selAccIds, phones: phones.map(p => p.phone), message: form.noiDung,
    ...(imageBase64 ? { imageBase64 } : {}),
    config: {
      doiTaiKhoan: Number(form.doiTaiKhoan), tgTamDungTu: Number(form.tgTamDungTu),
      tgTamDungDen: Number(form.tgTamDungDen), dungLaiLan: Number(form.dungLaiLan),
      dungLaiGiay: Number(form.dungLaiGiay), gioiHanLan: Number(form.gioiHanLan),
      gioiHanDonVi: Number(form.gioiHanDonVi), gioiHanLoai: form.gioiHanLoai,
      tuDongKetBan: form.tuDongKetBan, locTrung: form.locTrung, chiaDeu: form.chiaDeu,
    },
  });

  const handleStart = () => {
    if (!socket)              { addLog("⛔ Chưa kết nối server", "error"); return; }
    if (!selAccIds.length)    { addLog("⚠️ Chưa chọn tài khoản", "warn"); return; }
    if (!phones.length)       { addLog("⚠️ Chưa có danh sách số điện thoại", "warn"); return; }
    if (!form.noiDung.trim()) { addLog("⚠️ Chưa nhập nội dung tin nhắn", "warn"); return; }
    setRunning(true); setLogs([]);
    addLog("🚀 Bắt đầu gửi tin theo số điện thoại...", "info");
    if (image?.file) {
      const reader = new FileReader();
      reader.onload = (ev) => socket.emit("msg:send-by-phone", buildPayload(ev.target.result));
      reader.readAsDataURL(image.file);
    } else { socket.emit("msg:send-by-phone", buildPayload()); }
  };

  const handleStop = () => { socket?.emit("msg:stop"); setRunning(false); addLog("⏹️ Đã yêu cầu dừng", "warn"); };
  const progressPct = progress ? Math.round((progress.done / progress.total) * 100) : 0;

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <h2 className={styles.title}>
          <span className={`${styles.connDot} ${socket ? styles.connOk : styles.connErr}`} />
          📱 NHẮN TIN THEO SỐ ĐIỆN THOẠI
        </h2>
        <div className={styles.headerBtns}>
          <button className={styles.btnConfig} onClick={() => setConfigOpen(true)}>⚙ Cấu hình tương tác</button>
          {running
            ? <button className={styles.btnStop} onClick={handleStop}>⏹ Dừng</button>
            : <button className={styles.btnStart} onClick={handleStart} disabled={!socket}>▶ Chạy ({phones.length})</button>}
        </div>
      </div>

      <ConfigModal
        open={configOpen} onClose={() => setConfigOpen(false)}
        form={form} setForm={setForm} image={image} setImage={setImage}
        extraFields={<>
          <label><input type="checkbox" checked={form.tuDongKetBan} onChange={e => setForm(f => ({ ...f, tuDongKetBan: e.target.checked }))} />{" "}Tự động kết bạn nếu chưa là bạn</label>
          <label><input type="checkbox" checked={form.locTrung} onChange={e => setForm(f => ({ ...f, locTrung: e.target.checked }))} />{" "}Lọc trùng số điện thoại</label>
          <label><input type="checkbox" checked={form.chiaDeu} onChange={e => setForm(f => ({ ...f, chiaDeu: e.target.checked }))} />{" "}Chia đều số điện thoại</label>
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

          {/* SĐT */}
          <div className={styles.rightSection}>
            <div className={styles.rightSectionTitle}>
              Danh sách số điện thoại
              <span className={styles.selCount}>{phones.length} số</span>
              <button className={styles.btnUpload} onClick={() => txtInputRef.current?.click()}>↑ Tải tệp lên</button>
              <input ref={txtInputRef} type="file" accept=".txt" style={{ display: "none" }} onChange={handleUploadTxt} />
            </div>
            <div className={styles.hint}>File .txt, mỗi số điện thoại 1 dòng. Bỏ số 0 đầu tiên.</div>
            <table className={styles.table}>
              <thead><tr>
                <th><input type="checkbox" /></th><th>#</th><th>Số điện thoại</th>
              </tr></thead>
              <tbody>
                {phones.length === 0
                  ? <tr><td colSpan={3} className={styles.emptyCell}><div className={styles.emptyIcon}>📭</div><div>Trống</div></td></tr>
                  : phones.map((p, i) => (
                    <tr key={p.id}>
                      <td><input type="checkbox" /></td><td>{i + 1}</td><td>{p.phone}</td>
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