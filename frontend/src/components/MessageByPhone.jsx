import React, { useState, useRef, useEffect, useCallback } from "react";
import styles from "./MessageByPhone.module.css";
import { ConfigModal } from "./ConfigModal";
import { useStore } from "../store/useStore";
import { PhoneScanLogic } from "../utils/PhoneScanLogic";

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
  // Phone-specific
  locTrung:  false,
  chiaDeu:   true,
};

export function MessageByPhone({ socket }) {
  const accounts = useStore((s) => s.accounts);

  const [form, setForm]               = useState(DEFAULT_FORM);
  const [phones, setPhones]           = useState([]);
  const [selPhoneIds, setSelPhoneIds] = useState([]);
  const [selAccIds, setSelAccIds]     = useState([]);
  const [running, setRunning]         = useState(false);
  const [logs, setLogs]               = useState([]);
  const [progress, setProgress]       = useState(null);
  const [configOpen, setConfigOpen]   = useState(false);
  const [rawPhoneText, setRawPhoneText] = useState("");

  const txtInputRef = useRef(null);
  const logEndRef   = useRef(null);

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
    socket.on("msg:error", ({ message }) => { setRunning(false); addLog(`⛔ ${message}`, "error"); });
    return () => { ["msg:progress", "msg:done", "msg:error"].forEach(e => socket.off(e)); };
  }, [socket, addLog]);

  const importPhonesFromText = useCallback((content, sourceLabel = "nội dung") => {
    const result = PhoneScanLogic.extractAllSdt(content, {
      filterDuplicate: form.locTrung,
      existing: form.locTrung ? phones.map((p) => p.phone) : [],
    });

    if (!result.phones.length) {
      addLog(`Không tìm thấy SĐT hợp lệ từ ${sourceLabel}`, "warn");
      return;
    }

    const startIndex = phones.length;
    const newRows = result.phones.map((phone, index) => ({ id: startIndex + index, phone }));
    const newIds = newRows.map((row) => row.id);

    setPhones((prev) => [...prev, ...newRows]);
    setSelPhoneIds((prev) => [...new Set([...prev, ...newIds])]);
    addLog(`Đã tách ${result.phones.length} SĐT từ ${sourceLabel}${result.duplicateCount ? `, bỏ ${result.duplicateCount} số trùng` : ""}`, "info");
  }, [addLog, form.locTrung, phones]);

  const handleUploadTxt = (e) => {
    const file = e.target.files[0]; if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => {
      const { phones: deduped } = PhoneScanLogic.extractAllSdt(ev.target.result, {
        filterDuplicate: form.locTrung,
      });
      setPhones(deduped.map((p, i) => ({ id: i, phone: p })));
      setSelPhoneIds(deduped.map((_, i) => i));
      addLog(`📋 Đã tải ${deduped.length} số điện thoại`, "info");
    };
    reader.readAsText(file); e.target.value = "";
  };

  const toggleAcc      = id => setSelAccIds(p => p.includes(id) ? p.filter(x => x !== id) : [...p, id]);
  const toggleAllAcc   = ()  => setSelAccIds(selAccIds.length === accounts.length ? [] : accounts.map(a => a.accountId));
  const togglePhone    = id => setSelPhoneIds(p => p.includes(id) ? p.filter(x => x !== id) : [...p, id]);
  const toggleAllPhone = ()  => setSelPhoneIds(selPhoneIds.length === phones.length ? [] : phones.map(p => p.id));

  const handleStart = () => {
    if (!socket)             { addLog("⛔ Chưa kết nối server", "error"); return; }
    if (!selAccIds.length)   { addLog("⚠️ Chưa chọn tài khoản", "warn"); return; }
    if (!selPhoneIds.length) { addLog("⚠️ Chưa có số điện thoại nào được chọn", "warn"); return; }
    if (!form.doAddFriend && !form.doSendMessage && !form.doSendImage) {
      addLog("⚠️ Chưa chọn hành động trong cấu hình", "warn"); return;
    }
    const targetPhones = phones.filter(p => selPhoneIds.includes(p.id)).map(p => p.phone);
    setRunning(true); setLogs([]); setProgress(null);
    addLog(`🚀 Bắt đầu xử lý ${targetPhones.length} số điện thoại...`, "info");
    socket.emit("msg:send-by-phone", {
      accountIds:    selAccIds,
      phones:        targetPhones,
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
      chiaDeu:       form.chiaDeu,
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
                disabled={!socket || !selPhoneIds.length || !selAccIds.length}>
                ▶ Chạy ({selPhoneIds.length})
              </button>}
        </div>
      </div>

      <ConfigModal
        open={configOpen}
        onClose={() => setConfigOpen(false)}
        onSave={f => setForm(f)}
        form={form}
        setForm={setForm}
        extraFields={<>
          <CheckLabel>
            <input type="checkbox" checked={form.locTrung}
              onChange={e => setForm(f => ({ ...f, locTrung: e.target.checked }))} />
            Lọc trùng số điện thoại
          </CheckLabel>
          <CheckLabel>
            <input type="checkbox" checked={form.chiaDeu}
              onChange={e => setForm(f => ({ ...f, chiaDeu: e.target.checked }))} />
            Chia đều số điện thoại cho các tài khoản
          </CheckLabel>
        </>}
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

          {/* ── Danh sách SĐT ── */}
          <div className={styles.rightSection}>
            <div className={styles.rightSectionTitle}>
              Danh sách số điện thoại
              <span className={styles.selCount}>{selPhoneIds.length}/{phones.length} đã chọn</span>
              <button className={styles.btnUpload} onClick={() => txtInputRef.current?.click()}>
                ↑ Tải file .txt
              </button>
              <input ref={txtInputRef} type="file" accept=".txt"
                style={{ display: "none" }} onChange={handleUploadTxt} />
            </div>
            <div className={styles.hint} style={{ padding: "4px 0" }}>
              File .txt, mỗi số điện thoại 1 dòng. Bỏ số 0 đầu tiên (vd: 912345678).
            </div>

            {/* Bảng SĐT có scroll riêng */}
            <textarea
              className={styles.textarea}
              value={rawPhoneText}
              onChange={(e) => setRawPhoneText(e.target.value)}
              placeholder="Dán nội dung chứa SĐT: 0912 345 678, +84 912-345-678, 84.912.345.678..."
              rows={4}
            />
            <div className={styles.inlineRow}>
              <button
                className={styles.btnAction}
                type="button"
                onClick={() => importPhonesFromText(rawPhoneText, "nội dung dán")}
                disabled={!rawPhoneText.trim()}
              >
                Tách SĐT
              </button>
              <button
                className={styles.btnAction}
                type="button"
                onClick={() => setRawPhoneText("")}
                disabled={!rawPhoneText}
              >
                Xóa nội dung
              </button>
            </div>

            <div className={styles.friendsTableWrap}>
              <table className={styles.table}>
                <thead><tr>
                  <th><input type="checkbox"
                    checked={phones.length > 0 && selPhoneIds.length === phones.length}
                    onChange={toggleAllPhone} /></th>
                  <th style={{ width: 40 }}>#</th>
                  <th>Số điện thoại</th>
                </tr></thead>
                <tbody>
                  {phones.length === 0
                    ? <tr><td colSpan={3} className={styles.emptyCell}>
                        <div className={styles.emptyIcon}>📭</div><div>Trống</div>
                      </td></tr>
                    : phones.map((p, i) => (
                      <tr key={p.id}
                        className={selPhoneIds.includes(p.id) ? styles.rowSel : ""}
                        onClick={() => togglePhone(p.id)}>
                        <td onClick={e => e.stopPropagation()}>
                          <input type="checkbox" checked={selPhoneIds.includes(p.id)}
                            onChange={() => togglePhone(p.id)} />
                        </td>
                        <td style={{ textAlign: "center", color: "var(--text3)", fontSize: 11 }}>{i + 1}</td>
                        <td style={{ fontFamily: "monospace" }}>{p.phone}</td>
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

function CheckLabel({ children }) {
  return (
    <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12,
      color: "var(--text2)", cursor: "pointer", userSelect: "none" }}>
      {children}
    </label>
  );
}
