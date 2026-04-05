import React, { useState, useEffect, useCallback } from "react";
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
  const { batchConfig, members, selectedMembers, selectedAccountIds } = useStore();

  const [jobs, setJobs]           = useState([]);
  const [tab, setTab]             = useState("list"); // "list" | "create"
  const [saving, setSaving]       = useState(false);
  const [confirmId, setConfirmId] = useState(null); // ✅ thay thế confirm()

  // Form tạo job mới
  const [form, setForm] = useState({
    name:          "Lịch tự động",
    scheduleType:  "interval",   // "once" | "interval" | "daily"
    runAt:         "",           // datetime-local — dùng cho "once"
    intervalValue: 24,
    intervalUnit:  "hours",
    dailyTime:     "08:00",
  });

  // ✅ Bọc fetchJobs trong useCallback để dùng làm dependency
  const fetchJobs = useCallback(async () => {
    if (!user?.uid) return;
    try {
      const { data } = await axios.get(`${API}/${user.uid}`);
      if (data.success) setJobs(data.jobs);
    } catch (err) {
      console.error("Load jobs lỗi:", err.message);
    }
  }, [user?.uid]);

  // ✅ Không còn warning vì fetchJobs đã có trong deps
  useEffect(() => { fetchJobs(); }, [fetchJobs]);

  // Tạo job mới — dùng members + config hiện tại
  const handleCreate = async () => {
    if (!user?.uid) return alert("Bạn chưa đăng nhập");
    const targets = members.filter((m) => selectedMembers.includes(m.userId));
    if (!targets.length)            return alert("Chưa chọn thành viên nào");
    if (!selectedAccountIds.length) return alert("Chưa chọn tài khoản Zalo");

    setSaving(true);
    try {
      const { data } = await axios.post(API, {
        uid: user.uid,
        ...form,
        accountIds:  selectedAccountIds,
        members:     targets,
        batchConfig: batchConfig,
      });
      if (data.success) {
        await fetchJobs();
        setTab("list");
      }
    } catch (err) {
      alert("Tạo lịch thất bại: " + err.message);
    } finally {
      setSaving(false);
    }
  };

  // ✅ Dùng confirmId thay vì confirm()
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

                    {/* ✅ Kết quả lần chạy gần nhất */}
                    {job.lastResult && (
                      <div style={resultBox(!!job.lastResult.error)}>
                        {job.lastResult.error
                          ? `❌ Lỗi: ${job.lastResult.error}`
                          : `✅ ${job.lastResult.successCount}/${job.lastResult.total} thành công · ${job.lastResult.failCount} thất bại`
                        }
                        <span style={{marginLeft:6,opacity:0.6,fontSize:10}}>
                          {new Date(job.lastResult.runAt).toLocaleString("vi-VN")}
                        </span>
                      </div>
                    )}

                    {job.nextRunAt && job.status !== "done" && (
                      <div style={{ fontSize: 11, color: "#6b7280", marginTop: 4 }}>
                        ⏭ Lần tới: {new Date(job.nextRunAt).toLocaleString("vi-VN")}
                      </div>
                    )}

                    <div style={jobActions}>
                      {job.status === "active" || job.status === "running" ? (
                        <button style={btnGhost} onClick={() => handlePause(job.id)}>⏸ Tạm dừng</button>
                      ) : job.status === "paused" ? (
                        <button style={btnPrimary} onClick={() => handleResume(job.id)}>▶ Tiếp tục</button>
                      ) : null}
                      {/* ✅ Mở dialog xác nhận thay vì dùng confirm() */}
                      <button style={btnDanger} onClick={() => setConfirmId(job.id)}>🗑 Xóa</button>
                    </div>

                    {/* ✅ Dialog xác nhận xóa inline */}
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

            {/* Thông tin lấy từ màn hình hiện tại */}
            <div style={infoBox}>
              <div>📱 Tài khoản đã chọn: <b>{selectedAccountIds.length}</b></div>
              <div>👥 Thành viên đã chọn: <b>{members.filter(m => selectedMembers.includes(m.userId)).length}</b></div>
              <div style={{fontSize:11,color:"#6b7280",marginTop:4}}>
                Lịch sẽ dùng đúng danh sách và cấu hình hiện tại
              </div>
            </div>

            <div style={field}>
              <label style={label}>Tên lịch</label>
              <input style={input} value={form.name} onChange={(e) => set("name", e.target.value)} placeholder="VD: Kết bạn nhóm A mỗi ngày" />
            </div>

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

            {/* Tùy chọn theo kiểu */}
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

// ── Styles ────────────────────────────────────────────────────────────────────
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
const resultBox  = (isErr) => ({ fontSize:11,padding:"6px 10px",borderRadius:6,background:isErr?"rgba(239,68,68,0.1)":"rgba(16,185,129,0.1)",border:`1px solid ${isErr?"#ef4444":"#10b981"}`,color:isErr?"#f87171":"#34d399",marginTop:2 });