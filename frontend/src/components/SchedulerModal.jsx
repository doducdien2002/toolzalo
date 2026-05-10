import React, { useState, useEffect, useCallback, useRef } from "react";
import axios from "axios";
import { useAuth } from "../AuthContext";
import { useStore } from "../store/useStore";

const API = `${import.meta.env.VITE_BACKEND_URL || "https://toolzalo.onrender.com"}/api/scheduler`;

const STATUS_LABEL = {
  active:  { text: "Đang chờ",  color: "#3b82f6" },
  running: { text: "Đang chạy", color: "#f59e0b" },
  paused:  { text: "Tạm dừng",  color: "#6b7280" },
  done:    { text: "Hoàn tất",  color: "#10b981" },
};

export function SchedulerModal({ onClose }) {
  const { user } = useAuth();
  // Lấy thêm `accounts` từ store (danh sách tài khoản Zalo đã đăng nhập)
  const { batchConfig, members, selectedMembers, selectedAccountIds, accounts } = useStore();

  const [jobs, setJobs]             = useState([]);
  const [tab, setTab]               = useState("list");
  const [saving, setSaving]         = useState(false);
  const [confirmId, setConfirmId]   = useState(null);
  const [expandedHistory, setExpandedHistory] = useState({});

  // ── Account selector state ────────────────────────────────────────────────
  const [chosenAccountIds, setChosenAccountIds] = useState(selectedAccountIds || []);
  const [acDropOpen, setAcDropOpen]             = useState(false);
  const acDropRef                               = useRef(null);

  // Đóng dropdown khi click ngoài
  useEffect(() => {
    const handler = (e) => {
      if (acDropRef.current && !acDropRef.current.contains(e.target)) {
        setAcDropOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const toggleAccount = (id) => {
    setChosenAccountIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const selectAllAccounts = () => {
    const allIds = (accounts || []).map((a) => a.accountId);
    setChosenAccountIds(allIds);
  };

  const clearAllAccounts = () => setChosenAccountIds([]);
  // ─────────────────────────────────────────────────────────────────────────

  const [form, setForm] = useState({
    name:          "Lịch tự động",
    scheduleType:  "interval",
    runAt:         "",
    intervalValue: 24,
    intervalUnit:  "hours",
    dailyTime:     "08:00",
  });

  const fetchJobs = useCallback(async () => {
    if (!user?.uid) return;
    try {
      const { data } = await axios.get(`${API}/${user.uid}`);
      if (data.success) setJobs(data.jobs);
    } catch (err) {
      console.error("Load jobs lỗi:", err.message);
    }
  }, [user?.uid]);

  useEffect(() => { fetchJobs(); }, [fetchJobs]);

  const toggleHistory = (jobId) => {
    setExpandedHistory(prev => ({ ...prev, [jobId]: !prev[jobId] }));
  };

  const handleCreate = async () => {
    if (!user?.uid) return alert("Bạn chưa đăng nhập");
    const targets = members.filter((m) => selectedMembers.includes(m.userId));
    if (!targets.length)            return alert("Chưa chọn thành viên nào");
    if (!chosenAccountIds.length)   return alert("Chưa chọn tài khoản Zalo nào");

    setSaving(true);
    try {
      let runAt = form.runAt;
      if (runAt) runAt = form.runAt + ":00+07:00";

      const { data } = await axios.post(API, {
        uid: user.uid,
        ...form,
        runAt,
        accountIds:  chosenAccountIds,
        members:     targets,
        batchConfig: batchConfig,
      });
      if (data.success) {
        await fetchJobs();
        setTab("list");
      }
    } catch (err) {
      alert("Tạo lịch thất bại: " + (err.response?.data?.error || err.message));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (jobId) => {
    await axios.delete(`${API}/${user.uid}/${jobId}`);
    setConfirmId(null);
    fetchJobs();
  };

  const handlePause = async (jobId) => {
    await axios.post(`${API}/${user.uid}/${jobId}/pause`);
    fetchJobs();
  };

  const handleResume = async (jobId) => {
    await axios.post(`${API}/${user.uid}/${jobId}/resume`);
    fetchJobs();
  };

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  // Helper lấy id và tên account — dùng đúng field từ AccountManager
  const getAccountId    = (acc) => acc.accountId;
  const getAccountLabel = (acc) => acc.name || acc.phone || acc.accountId || "Tài khoản";

  // Label cho dropdown button
  const accountBtnLabel = () => {
    if (!chosenAccountIds.length) return "── Chọn tài khoản ──";
    if (chosenAccountIds.length === 1) {
      const acc = (accounts || []).find((a) => getAccountId(a) === chosenAccountIds[0]);
      return acc ? getAccountLabel(acc) : `1 tài khoản`;
    }
    return `${chosenAccountIds.length} tài khoản đã chọn`;
  };

  return (
    <div style={overlay} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div style={modal}>

        {/* Header */}
        <div style={header}>
          <span>🕐 Lên lịch chạy ngầm</span>
          <button style={closeBtn} onClick={onClose}>✕</button>
        </div>

        {/* Tabs */}
        <div style={tabBar}>
          <button style={tabBtn(tab === "list")}   onClick={() => setTab("list")}>📋 Danh sách lịch ({jobs.length})</button>
          <button style={tabBtn(tab === "create")} onClick={() => setTab("create")}>➕ Tạo lịch mới</button>
        </div>

        {/* ── TAB: DANH SÁCH ── */}
        {tab === "list" && (
          <div style={body}>
            {jobs.length === 0 ? (
              <div style={empty}>
                <div style={{fontSize:36}}>🕐</div>
                <div>Chưa có lịch nào. Nhấn "Tạo lịch mới" để bắt đầu.</div>
              </div>
            ) : (
              jobs.map((job) => {
                const s = STATUS_LABEL[job.status] || STATUS_LABEL.active;
                const history = job.history || [];
                const isExpanded = !!expandedHistory[job.id];

                return (
                  <div key={job.id} style={jobCard}>
                    <div style={jobTop}>
                      <div style={jobName}>{job.name}</div>
                      <span style={{ ...badge, background: s.color }}>{s.text}</span>
                    </div>

                    <div style={jobMeta}>
                      <span>👥 {job.members?.length || 0} thành viên</span>
                      <span>📱 {job.accountIds?.length || 0} tài khoản</span>
                      <span>🔁 Đã chạy: {job.runCount || 0} lần</span>
                    </div>

                    <div style={jobMeta}>
                      {job.scheduleType === "once"     && <span>⏰ Một lần lúc {job.runAt ? new Date(job.runAt).toLocaleString("vi-VN") : "—"}</span>}
                      {job.scheduleType === "interval" && <span>🔄 Mỗi {job.intervalValue} {job.intervalUnit === "hours" ? "giờ" : job.intervalUnit === "minutes" ? "phút" : "ngày"}</span>}
                      {job.scheduleType === "daily"    && <span>📅 Mỗi ngày lúc {job.dailyTime}</span>}
                    </div>

                    {job.nextRunAt && job.status !== "done" && (
                      <div style={{ fontSize: 11, color: "#6b7280", marginTop: 2 }}>
                        ⏭ Lần tới: {new Date(job.nextRunAt).toLocaleString("vi-VN")}
                      </div>
                    )}

                    {history.length > 0 && (
                      <button style={historyToggleBtn} onClick={() => toggleHistory(job.id)}>
                        📜 Lịch sử chạy ({history.length} lần) {isExpanded ? "▲" : "▼"}
                      </button>
                    )}

                    {isExpanded && (
                      <div style={historyBox}>
                        {[...history].reverse().map((h, idx) => (
                          <div key={idx} style={historyRow(!!h.error)}>
                            <div style={historyRowTop}>
                              <span style={historyTime}>
                                🕐 {new Date(h.runAt).toLocaleString("vi-VN")}
                              </span>
                              {h.error ? (
                                <span style={historyBadgeErr}>❌ Lỗi</span>
                              ) : (
                                <span style={historyBadgeOk}>✅ {h.successCount}/{h.total}</span>
                              )}
                            </div>
                            {!h.error && (
                              <div style={historyStats}>
                                <span style={{color:"#34d399"}}>✅ Thành công: {h.successCount}</span>
                                <span style={{color:"#f87171"}}>❌ Thất bại: {h.failCount}</span>
                                <span style={{color:"#9ca3af"}}>📊 Tổng: {h.total}</span>
                              </div>
                            )}
                            {h.error && (
                              <div style={historyErrorMsg}>{h.error}</div>
                            )}
                            {!h.error && h.errors?.length > 0 && (
                              <div style={historyErrorList}>
                                <div style={{fontSize:10,color:"#9ca3af",marginBottom:4}}>Chi tiết lỗi:</div>
                                {h.errors.map((e, i) => (
                                  <div key={i} style={historyErrorItem}>
                                    <span style={{color:"#f87171"}}>• {e.name}</span>
                                    <span style={{color:"#9ca3af",marginLeft:6}}>{e.error}</span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    <div style={jobActions}>
                      {(job.status === "active" || job.status === "running") ? (
                        <button style={btnGhost} onClick={() => handlePause(job.id)}>⏸ Tạm dừng</button>
                      ) : job.status === "paused" ? (
                        <button style={btnPrimary} onClick={() => handleResume(job.id)}>▶ Tiếp tục</button>
                      ) : null}
                      <button style={btnDanger} onClick={() => setConfirmId(job.id)}>🗑 Xóa</button>
                    </div>

                    {confirmId === job.id && (
                      <div style={confirmBox}>
                        <span style={{fontSize:13}}>Xóa lịch "<b>{job.name}</b>"?</span>
                        <div style={{display:"flex",gap:8}}>
                          <button style={btnGhost}  onClick={() => setConfirmId(null)}>Hủy</button>
                          <button style={btnDanger} onClick={() => handleDelete(job.id)}>Xóa</button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* ── TAB: TẠO MỚI ── */}
        {tab === "create" && (
          <div style={body}>

            {/* ── Thành viên đã chọn (read-only, từ store) ── */}
            <div style={infoBox}>
              <div>👥 Thành viên đã chọn: <b>{members.filter(m => selectedMembers.includes(m.userId)).length}</b></div>
              <div style={{fontSize:11,color:"#6b7280",marginTop:2}}>
                Lịch sẽ dùng đúng danh sách thành viên và cấu hình hiện tại
              </div>
            </div>

            {/* ── Account selector (dropdown checkbox) ── */}
            <div style={field}>
              <label style={label}>📱 Tài khoản Zalo chạy lịch</label>

              <div style={{position:"relative"}} ref={acDropRef}>
                {/* Trigger button */}
                <button
                  style={acTrigger(acDropOpen, !chosenAccountIds.length)}
                  onClick={() => setAcDropOpen((v) => !v)}
                  type="button"
                >
                  <span style={{flex:1,textAlign:"left",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>
                    {accountBtnLabel()}
                  </span>
                  <span style={{fontSize:10,marginLeft:6,opacity:0.6}}>{acDropOpen ? "▲" : "▼"}</span>
                </button>

                {/* Dropdown panel */}
                {acDropOpen && (
                  <div style={acPanel}>
                    {/* Header actions */}
                    <div style={acPanelHeader}>
                      <span style={{fontSize:11,color:"#9ca3af"}}>
                        {chosenAccountIds.length}/{(accounts||[]).length} đã chọn
                      </span>
                      <div style={{display:"flex",gap:8}}>
                        <button style={acLinkBtn} onClick={selectAllAccounts}>Chọn tất cả</button>
                        <button style={acLinkBtn} onClick={clearAllAccounts}>Bỏ chọn</button>
                      </div>
                    </div>

                    {/* Account list */}
                    <div style={acList}>
                      {(accounts || []).length === 0 ? (
                        <div style={{padding:"12px 14px",fontSize:12,color:"#6b7280",textAlign:"center"}}>
                          Chưa có tài khoản nào. Vui lòng thêm tài khoản trước.
                        </div>
                      ) : (
                        (accounts || []).map((acc) => {
                          const id      = getAccountId(acc);
                          const checked = chosenAccountIds.includes(id);
                          const label   = getAccountLabel(acc);
                          const avatar  = acc.avatar || acc.avatarUrl || null;

                          return (
                            <label key={id} style={acItem(checked)}>
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleAccount(id)}
                                style={{display:"none"}}
                              />
                              {/* Custom checkbox */}
                              <span style={acCheckbox(checked)}>
                                {checked && <span style={{fontSize:9,lineHeight:1}}>✓</span>}
                              </span>
                              {/* Avatar */}
                              {avatar ? (
                                <img src={avatar} alt="" style={acAvatar} />
                              ) : (
                                <div style={acAvatarFallback}>
                                  {label.charAt(0).toUpperCase()}
                                </div>
                              )}
                              {/* Info */}
                              <div style={{flex:1,minWidth:0}}>
                                <div style={{fontSize:13,fontWeight:checked?600:400,color:"var(--text,#eee)",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>
                                  {label}
                                </div>
                                {acc.phone && acc.phone !== label && (
                                  <div style={{fontSize:10,color:"#6b7280"}}>{acc.phone}</div>
                                )}
                              </div>
                              {/* Status dot */}
                              <span style={acStatusDot(acc.status === "online" || acc.status === "active")}/>
                            </label>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Selected tags */}
              {chosenAccountIds.length > 0 && (
                <div style={acTags}>
                  {chosenAccountIds.map((id) => {
                    const acc = (accounts || []).find((a) => getAccountId(a) === id);
                    const lbl = acc ? getAccountLabel(acc) : id;
                    return (
                      <span key={id} style={acTag}>
                        {lbl}
                        <button
                          style={acTagRemove}
                          onClick={() => toggleAccount(id)}
                          type="button"
                        >✕</button>
                      </span>
                    );
                  })}
                </div>
              )}
            </div>

            {/* ── Tên lịch ── */}
            <div style={field}>
              <label style={label}>Tên lịch</label>
              <input style={input} value={form.name} onChange={(e) => set("name", e.target.value)} placeholder="VD: Kết bạn nhóm A mỗi ngày" />
            </div>

            {/* ── Kiểu lên lịch ── */}
            <div style={field}>
              <label style={label}>Kiểu lên lịch</label>
              <div style={radioGroup}>
                {[
                  { value: "once",     icon: "⏰", text: "Chạy 1 lần" },
                  { value: "interval", icon: "🔄", text: "Lặp lại sau X giờ" },
                  { value: "daily",    icon: "📅", text: "Mỗi ngày 1 lần" },
                ].map((opt) => (
                  <label key={opt.value} style={radioLabel(form.scheduleType === opt.value)}>
                    <input type="radio" name="scheduleType" value={opt.value}
                      checked={form.scheduleType === opt.value}
                      onChange={() => set("scheduleType", opt.value)}
                      style={{display:"none"}}
                    />
                    {opt.icon} {opt.text}
                  </label>
                ))}
              </div>
            </div>

            {form.scheduleType === "once" && (
              <div style={field}>
                <label style={label}>Thời điểm chạy</label>
                <input style={input} type="datetime-local" value={form.runAt}
                  onChange={(e) => set("runAt", e.target.value)} />
              </div>
            )}

            {form.scheduleType === "interval" && (
              <div style={field}>
                <label style={label}>Lặp lại sau mỗi</label>
                <div style={{display:"flex",gap:8,alignItems:"center"}}>
                  <input style={{...input, width:80}} type="number" min={1} value={form.intervalValue}
                    onChange={(e) => set("intervalValue", +e.target.value)} />
                  <select style={input} value={form.intervalUnit} onChange={(e) => set("intervalUnit", e.target.value)}>
                    <option value="minutes">Phút</option>
                    <option value="hours">Giờ</option>
                    <option value="days">Ngày</option>
                  </select>
                </div>
              </div>
            )}

            {form.scheduleType === "daily" && (
              <div style={field}>
                <label style={label}>Chạy lúc (giờ mỗi ngày)</label>
                <input style={{...input, width:120}} type="time" value={form.dailyTime}
                  onChange={(e) => set("dailyTime", e.target.value)} />
              </div>
            )}

            <div style={{display:"flex",gap:8,marginTop:16}}>
              <button style={btnGhost} onClick={() => setTab("list")}>← Quay lại</button>
              <button style={btnPrimary} onClick={handleCreate} disabled={saving}>
                {saving ? "⏳ Đang tạo..." : "✓ Tạo lịch"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Base styles ───────────────────────────────────────────────────────────────
const overlay    = { position:"fixed",inset:0,background:"rgba(0,0,0,0.5)",zIndex:1000,display:"flex",alignItems:"center",justifyContent:"center" };
const modal      = { background:"var(--bg,#1e1e2e)",border:"1px solid var(--border,#2e2e3e)",borderRadius:12,width:"100%",maxWidth:520,maxHeight:"85vh",display:"flex",flexDirection:"column",overflow:"hidden" };
const header     = { display:"flex",justifyContent:"space-between",alignItems:"center",padding:"14px 18px",borderBottom:"1px solid var(--border,#2e2e3e)",fontWeight:600,fontSize:15 };
const closeBtn   = { background:"none",border:"none",cursor:"pointer",fontSize:16,color:"var(--text,#ccc)" };
const tabBar     = { display:"flex",gap:0,borderBottom:"1px solid var(--border,#2e2e3e)" };
const tabBtn     = (a) => ({ flex:1,padding:"10px 0",border:"none",background:a?"var(--bg2,#2a2a3e)":"transparent",color:a?"var(--primary,#6366f1)":"var(--text2,#888)",fontWeight:a?600:400,cursor:"pointer",fontSize:13,borderBottom:a?"2px solid var(--primary,#6366f1)":"2px solid transparent" });
const body       = { padding:16,overflowY:"auto",flex:1,display:"flex",flexDirection:"column",gap:10 };
const empty      = { textAlign:"center",padding:"40px 0",color:"var(--text2,#888)",display:"flex",flexDirection:"column",alignItems:"center",gap:10 };
const jobCard    = { background:"var(--bg2,#2a2a3e)",border:"1px solid var(--border,#2e2e3e)",borderRadius:8,padding:"12px 14px",display:"flex",flexDirection:"column",gap:6 };
const jobTop     = { display:"flex",justifyContent:"space-between",alignItems:"center" };
const jobName    = { fontWeight:600,fontSize:14 };
const badge      = { fontSize:11,padding:"2px 8px",borderRadius:10,color:"#fff" };
const jobMeta    = { display:"flex",gap:12,fontSize:12,color:"var(--text2,#888)",flexWrap:"wrap" };
const jobActions = { display:"flex",gap:8,marginTop:4 };
const confirmBox = { background:"rgba(239,68,68,0.1)",border:"1px solid #ef4444",borderRadius:6,padding:"10px 12px",display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,flexWrap:"wrap" };
const infoBox    = { background:"var(--bg2,#2a2a3e)",border:"1px solid var(--border,#2e2e3e)",borderRadius:8,padding:"10px 14px",fontSize:13,display:"flex",flexDirection:"column",gap:4 };
const field      = { display:"flex",flexDirection:"column",gap:6 };
const label      = { fontSize:12,color:"var(--text2,#888)",fontWeight:500 };
const input      = { padding:"7px 10px",borderRadius:6,border:"1px solid var(--border,#2e2e3e)",background:"var(--bg2,#2a2a3e)",color:"var(--text,#eee)",fontSize:13,outline:"none",width:"100%",boxSizing:"border-box" };
const radioGroup = { display:"flex",gap:8,flexWrap:"wrap" };
const radioLabel = (a) => ({ padding:"7px 14px",borderRadius:8,border:`1px solid ${a?"var(--primary,#6366f1)":"var(--border,#2e2e3e)"}`,cursor:"pointer",fontSize:13,background:a?"rgba(99,102,241,0.1)":"transparent",color:a?"var(--primary,#6366f1)":"var(--text,#eee)" });
const btnPrimary = { padding:"7px 16px",borderRadius:6,border:"none",background:"var(--primary,#6366f1)",color:"#fff",cursor:"pointer",fontSize:13,fontWeight:500 };
const btnGhost   = { padding:"7px 16px",borderRadius:6,border:"1px solid var(--border,#2e2e3e)",background:"transparent",color:"var(--text,#eee)",cursor:"pointer",fontSize:13 };
const btnDanger  = { padding:"7px 16px",borderRadius:6,border:"none",background:"#ef4444",color:"#fff",cursor:"pointer",fontSize:13 };

// ── Account selector styles ───────────────────────────────────────────────────
const acTrigger  = (open, empty) => ({
  display:"flex",alignItems:"center",width:"100%",padding:"8px 10px",
  borderRadius:6,border:`1px solid ${open?"var(--primary,#6366f1)":empty?"rgba(239,68,68,0.4)":"var(--border,#2e2e3e)"}`,
  background:"var(--bg2,#2a2a3e)",color: empty?"#6b7280":"var(--text,#eee)",
  cursor:"pointer",fontSize:13,outline:"none",boxSizing:"border-box",
  transition:"border-color 0.15s",
});
const acPanel    = {
  position:"absolute",top:"calc(100% + 4px)",left:0,right:0,zIndex:200,
  background:"var(--bg,#1e1e2e)",border:"1px solid var(--primary,#6366f1)",
  borderRadius:8,overflow:"hidden",
  boxShadow:"0 8px 24px rgba(0,0,0,0.4)",
};
const acPanelHeader = {
  display:"flex",justifyContent:"space-between",alignItems:"center",
  padding:"8px 12px",borderBottom:"1px solid var(--border,#2e2e3e)",
  background:"rgba(99,102,241,0.06)",
};
const acLinkBtn  = { background:"none",border:"none",cursor:"pointer",fontSize:11,color:"var(--primary,#6366f1)",padding:0 };
const acList     = { maxHeight:200,overflowY:"auto" };
const acItem     = (checked) => ({
  display:"flex",alignItems:"center",gap:10,padding:"8px 12px",cursor:"pointer",
  background: checked?"rgba(99,102,241,0.08)":"transparent",
  transition:"background 0.12s",
});
const acCheckbox = (checked) => ({
  width:16,height:16,borderRadius:4,flexShrink:0,
  border:`1.5px solid ${checked?"var(--primary,#6366f1)":"#4b5563"}`,
  background: checked?"var(--primary,#6366f1)":"transparent",
  display:"flex",alignItems:"center",justifyContent:"center",
  color:"#fff",transition:"all 0.15s",
});
const acAvatar   = { width:28,height:28,borderRadius:"50%",objectFit:"cover",flexShrink:0 };
const acAvatarFallback = {
  width:28,height:28,borderRadius:"50%",flexShrink:0,
  background:"rgba(99,102,241,0.3)",color:"var(--primary,#6366f1)",
  display:"flex",alignItems:"center",justifyContent:"center",
  fontSize:12,fontWeight:700,
};
const acStatusDot = (online) => ({
  width:7,height:7,borderRadius:"50%",flexShrink:0,
  background: online?"#10b981":"#4b5563",
  boxShadow: online?"0 0 4px #10b981":"none",
});
const acTags     = { display:"flex",flexWrap:"wrap",gap:6,marginTop:4 };
const acTag      = {
  display:"flex",alignItems:"center",gap:5,
  padding:"3px 8px",borderRadius:20,
  background:"rgba(99,102,241,0.15)",border:"1px solid rgba(99,102,241,0.3)",
  color:"var(--primary,#6366f1)",fontSize:11,
};
const acTagRemove = {
  background:"none",border:"none",cursor:"pointer",
  color:"rgba(99,102,241,0.7)",fontSize:10,padding:0,lineHeight:1,
};

// ── History styles ────────────────────────────────────────────────────────────
const historyToggleBtn = { background:"rgba(99,102,241,0.08)",border:"1px solid rgba(99,102,241,0.2)",borderRadius:6,padding:"5px 10px",fontSize:11,color:"var(--primary,#6366f1)",cursor:"pointer",textAlign:"left",width:"100%" };
const historyBox       = { display:"flex",flexDirection:"column",gap:6,maxHeight:260,overflowY:"auto",paddingRight:2 };
const historyRow       = (isErr) => ({ background:isErr?"rgba(239,68,68,0.05)":"rgba(16,185,129,0.05)",border:`1px solid ${isErr?"rgba(239,68,68,0.2)":"rgba(16,185,129,0.2)"}`,borderRadius:6,padding:"8px 10px",display:"flex",flexDirection:"column",gap:4 });
const historyRowTop    = { display:"flex",justifyContent:"space-between",alignItems:"center" };
const historyTime      = { fontSize:11,color:"#9ca3af" };
const historyBadgeOk   = { fontSize:11,color:"#34d399",fontWeight:600 };
const historyBadgeErr  = { fontSize:11,color:"#f87171",fontWeight:600 };
const historyStats     = { display:"flex",gap:12,fontSize:11 };
const historyErrorMsg  = { fontSize:11,color:"#f87171",marginTop:2 };
const historyErrorList = { background:"rgba(0,0,0,0.15)",borderRadius:4,padding:"6px 8px",display:"flex",flexDirection:"column",gap:3 };
const historyErrorItem = { fontSize:10,display:"flex",flexWrap:"wrap" };