import React, { useState, useEffect, useCallback } from "react";
import axios from "axios";
import { useAuth } from "../AuthContext";
import { useStore } from "../store/useStore";

const API = `${import.meta.env.VITE_BACKEND_URL || "https://toolzalo.onrender.com"}/api/scheduler`;

const STATUS = {
  active:  { label: "Đang chờ",  color: "#3b82f6", bg: "rgba(59,130,246,0.12)" },
  running: { label: "Đang chạy", color: "#f59e0b", bg: "rgba(245,158,11,0.12)" },
  paused:  { label: "Tạm dừng",  color: "#6b7280", bg: "rgba(107,114,128,0.12)" },
  done:    { label: "Hoàn tất",  color: "#10b981", bg: "rgba(16,185,129,0.12)" },
};

export function SchedulerModal({ onClose }) {
  const { user } = useAuth();
  const { batchConfig, members, selectedMembers, selectedAccountIds, accounts } = useStore();

  const [jobs, setJobs]           = useState([]);
  const [tab, setTab]             = useState("list");
  const [saving, setSaving]       = useState(false);
  const [confirmId, setConfirmId] = useState(null);
  const [expandedJob, setExpandedJob] = useState(null);
  const [form, setForm] = useState({
    name:          "Lịch tự động",
    scheduleType:  "interval",
    runAt:         "",
    intervalValue: 24,
    intervalUnit:  "hours",
    dailyTime:     "08:00",
  });

  const [accountSlots, setAccountSlots] = useState([]);
  const [expandedSlot, setExpandedSlot] = useState(null);

  useEffect(() => {
    const ids = selectedAccountIds || [];
    setAccountSlots(ids.map((id) => ({ accountId: id, memberIds: new Set() })));
  }, [selectedAccountIds]);

  const assignedMemberIds = new Set(accountSlots.flatMap((s) => [...s.memberIds]));

  const toggleSlotMember = (accountId, memberId) => {
    setAccountSlots((prev) =>
      prev.map((s) => {
        if (s.accountId !== accountId) return s;
        const next = new Set(s.memberIds);
        next.has(memberId) ? next.delete(memberId) : next.add(memberId);
        return { ...s, memberIds: next };
      })
    );
  };

  const assignAllToSlot = (accountId) => {
    const unassigned = selectedMembers.filter((id) => !assignedMemberIds.has(id));
    setAccountSlots((prev) =>
      prev.map((s) => {
        if (s.accountId !== accountId) return s;
        return { ...s, memberIds: new Set([...s.memberIds, ...unassigned]) };
      })
    );
  };

  const clearSlot = (accountId) => {
    setAccountSlots((prev) =>
      prev.map((s) => s.accountId === accountId ? { ...s, memberIds: new Set() } : s)
    );
  };

  const distributeEvenly = () => {
    const allIds = selectedMembers;
    const n = accountSlots.length;
    if (!n) return;
    const chunk = Math.ceil(allIds.length / n);
    setAccountSlots((prev) =>
      prev.map((s, i) => ({ ...s, memberIds: new Set(allIds.slice(i * chunk, (i + 1) * chunk)) }))
    );
  };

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

  useEffect(() => {
    const hasRunning = jobs.some((j) => j.status === "running" || j.status === "active");
    if (!hasRunning) return;
    const interval = setInterval(() => fetchJobs(), 4000);
    return () => clearInterval(interval);
  }, [jobs, fetchJobs]);

  const handleCreate = async () => {
    if (!user?.uid) return alert("Bạn chưa đăng nhập");
    if (!accountSlots.length) return alert("Chưa có tài khoản nào.");
    const { doAddFriend, doSendMessage, doSendImage } = batchConfig || {};
    if (!doAddFriend && !doSendMessage && !doSendImage) {
      return alert("⚠️ Chưa bật hành động nào!\nVui lòng bật Kết bạn / Nhắn tin / Gửi ảnh ở màn hình chính.");
    }
    if (doSendImage && !batchConfig.imageSources?.length) {
      return alert("⚠️ Bạn đã bật Gửi ảnh nhưng chưa upload ảnh nào!");
    }
    const empty = accountSlots.find((s) => s.memberIds.size === 0);
    if (empty) {
      const acc = (accounts || []).find((a) => a.accountId === empty.accountId);
      return alert(`Tài khoản "${acc?.name || empty.accountId}" chưa được gán thành viên!`);
    }

    setSaving(true);
    try {
      let runAt = form.runAt;
      if (runAt) runAt = form.runAt + ":00+07:00";
      const accountsPayload = accountSlots.map((s) => ({
        accountId: s.accountId,
        members:   members.filter((m) => s.memberIds.has(m.userId)),
      }));
      const { data } = await axios.post(API, {
        uid: user.uid,
        ...form,
        runAt,
        accounts:    accountsPayload,
        batchConfig: batchConfig,
      });
      if (data.success) { await fetchJobs(); setTab("list"); }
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

  const handlePause  = async (jobId) => { await axios.post(`${API}/${user.uid}/${jobId}/pause`);  fetchJobs(); };
  const handleResume = async (jobId) => { await axios.post(`${API}/${user.uid}/${jobId}/resume`); fetchJobs(); };

  const setF = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const getAccLabel = (acc) => acc?.name || acc?.phone || acc?.accountId || "Tài khoản";

  const totalAssigned = accountSlots.reduce((s, a) => s + a.memberIds.size, 0);
  const totalSelected = selectedMembers.length;

  const batchActions = () => {
    const a = [];
    if (batchConfig?.doAddFriend)   a.push({ icon: "👥", label: "Kết bạn" });
    if (batchConfig?.doSendMessage) a.push({ icon: "💬", label: "Nhắn tin" });
    if (batchConfig?.doSendImage)   a.push({ icon: "🖼", label: "Gửi ảnh" });
    return a;
  };

  const getJobAccounts = (job) => {
    if (Array.isArray(job.accounts)) return job.accounts;
    return (job.accountIds || []).map((id) => ({
      accountId:    id,
      members:      job.members || [],
      memberOffset: job.memberOffset || 0,
      successCount: job.lastResult?.successCount || 0,
      failCount:    job.lastResult?.failCount    || 0,
      done:         job.status === "done",
    }));
  };

  const scheduleDesc = (job) => {
    if (job.scheduleType === "once") return `Một lần · ${job.runAt ? new Date(job.runAt).toLocaleString("vi-VN") : "—"}`;
    if (job.scheduleType === "interval") {
      const u = { hours: "giờ", minutes: "phút", days: "ngày" }[job.intervalUnit] || job.intervalUnit;
      return `Mỗi ${job.intervalValue} ${u}`;
    }
    if (job.scheduleType === "daily") return `Hằng ngày · ${job.dailyTime}`;
    return "";
  };

  return (
    <div style={s.overlay} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div style={s.modal}>

        {/* ── Header ── */}
        <div style={s.header}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div style={s.headerIcon}>🕐</div>
            <div>
              <div style={s.headerTitle}>Lên lịch tự động</div>
              <div style={s.headerSub}>{jobs.length} lịch đang hoạt động</div>
            </div>
          </div>
          <button style={s.closeBtn} onClick={onClose}>✕</button>
        </div>

        {/* ── Tabs ── */}
        <div style={s.tabBar}>
          <button style={s.tab(tab === "list")} onClick={() => setTab("list")}>
            📋 Danh sách {jobs.length > 0 && <span style={s.tabBadge}>{jobs.length}</span>}
          </button>
          <button style={s.tab(tab === "create")} onClick={() => setTab("create")}>
            ＋ Tạo lịch mới
          </button>
        </div>

        {/* ══════════════ TAB: DANH SÁCH ══════════════ */}
        {tab === "list" && (
          <div style={s.body}>
            {jobs.length === 0 ? (
              <div style={s.emptyState}>
                <div style={s.emptyIcon}>🕐</div>
                <div style={s.emptyTitle}>Chưa có lịch nào</div>
                <div style={s.emptySub}>Nhấn "Tạo lịch mới" để bắt đầu tự động hoá</div>
                <button style={s.btnPrimary} onClick={() => setTab("create")}>＋ Tạo lịch ngay</button>
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {jobs.map((job) => {
                  const st = STATUS[job.status] || STATUS.active;
                  const jobAccs = getJobAccounts(job);
                  const isOpen = expandedJob === job.id;
                  const totalDone = jobAccs.filter(a => a.done).length;
                  const overallOffset = jobAccs.reduce((s, a) => s + (a.memberOffset || 0), 0);
                  const overallTotal = jobAccs.reduce((s, a) => s + (a.members?.length || 0), 0);
                  const overallPct = overallTotal > 0 ? Math.round((overallOffset / overallTotal) * 100) : 0;

                  return (
                    <div key={job.id} style={s.jobCard}>
                      {/* Card top */}
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                            <span style={s.jobName}>{job.name}</span>
                            <span style={{ ...s.statusBadge, color: st.color, background: st.bg }}>
                              {st.label}
                            </span>
                          </div>
                          <div style={s.jobMeta}>
                            <span>🔁 {scheduleDesc(job)}</span>
                            <span>· Đã chạy {job.runCount || 0} lần</span>
                          </div>
                        </div>
                        <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                          {(job.status === "active" || job.status === "running") && (
                            <button style={s.iconBtn} onClick={() => handlePause(job.id)} title="Tạm dừng">⏸</button>
                          )}
                          {job.status === "paused" && (
                            <button style={{ ...s.iconBtn, color: "#6366f1" }} onClick={() => handleResume(job.id)} title="Tiếp tục">▶</button>
                          )}
                          <button style={{ ...s.iconBtn, color: "#ef4444" }} onClick={() => setConfirmId(job.id)} title="Xóa">🗑</button>
                        </div>
                      </div>

                      {/* Action badges */}
                      {job.batchConfig && (
                        <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                          {job.batchConfig.doAddFriend   && <span style={s.actionBadge("#6366f1")}>👥 Kết bạn</span>}
                          {job.batchConfig.doSendMessage && <span style={s.actionBadge("#8b5cf6")}>💬 Nhắn tin</span>}
                          {job.batchConfig.doSendImage   && <span style={s.actionBadge("#ec4899")}>🖼 Gửi ảnh</span>}
                        </div>
                      )}

                      {/* Overall progress bar */}
                      {overallTotal > 0 && (
                        <div>
                          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                            <span style={{ fontSize: 11, color: "#9ca3af" }}>Tổng tiến độ</span>
                            <span style={{ fontSize: 11, color: overallPct === 100 ? "#10b981" : "#9ca3af" }}>
                              {overallOffset}/{overallTotal} · {overallPct}%
                            </span>
                          </div>
                          <div style={s.barBg}>
                            <div style={{ ...s.barFill, width: `${overallPct}%`, background: overallPct === 100 ? "#10b981" : "#6366f1" }} />
                          </div>
                        </div>
                      )}

                      {/* Expand/collapse per-account details */}
                      <button style={s.expandBtn} onClick={() => setExpandedJob(isOpen ? null : job.id)}>
                        {isOpen ? "▲ Ẩn chi tiết" : `▼ Chi tiết ${jobAccs.length} tài khoản`}
                      </button>

                      {isOpen && (
                        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                          {jobAccs.map((accEntry) => {
                            const accInfo = (accounts || []).find((a) => a.accountId === accEntry.accountId);
                            const accLabel = accInfo ? getAccLabel(accInfo) : accEntry.accountId;
                            const total = accEntry.members?.length || 0;
                            const offset = accEntry.memberOffset || 0;
                            const pct = total > 0 ? Math.min(100, Math.round((offset / total) * 100)) : 0;

                            return (
                              <div key={accEntry.accountId} style={s.accRow}>
                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                  <span style={{ fontSize: 12, fontWeight: 500, color: "#e2e8f0" }}>📱 {accLabel}</span>
                                  <span style={{ fontSize: 11, color: accEntry.done ? "#10b981" : "#9ca3af" }}>
                                    {accEntry.done ? "✅ Hoàn tất" : `${offset}/${total}`}
                                  </span>
                                </div>
                                <div style={s.barBg}>
                                  <div style={{ ...s.barFill, width: `${pct}%`, background: accEntry.done ? "#10b981" : "#818cf8" }} />
                                </div>
                                <div style={{ display: "flex", gap: 12, fontSize: 11 }}>
                                  <span style={{ color: "#34d399" }}>✅ {accEntry.successCount || 0}</span>
                                  <span style={{ color: "#f87171" }}>❌ {accEntry.failCount || 0}</span>
                                  <span style={{ color: "#6b7280" }}>{total} người</span>
                                </div>
                              </div>
                            );
                          })}

                          {/* History */}
                          {(job.history || []).length > 0 && (
                            <div style={s.historySection}>
                              <div style={{ fontSize: 11, color: "#6b7280", marginBottom: 6, fontWeight: 500 }}>LỊCH SỬ CHẠY</div>
                              {[...job.history].reverse().slice(0, 5).map((h, idx) => (
                                <div key={idx} style={s.historyItem(!!h.error)}>
                                  <span style={{ fontSize: 11, color: "#9ca3af" }}>
                                    {new Date(h.runAt).toLocaleString("vi-VN")}
                                  </span>
                                  {h.error
                                    ? <span style={{ fontSize: 11, color: "#f87171" }}>❌ {h.error.slice(0, 60)}</span>
                                    : <span style={{ fontSize: 11, color: "#34d399" }}>✅ {h.successCount}/{h.total} thành công</span>
                                  }
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                      {/* Next run */}
                      {job.nextRunAt && job.status !== "done" && (
                        <div style={{ fontSize: 11, color: "#6b7280" }}>
                          ⏭ Lần tới: {new Date(job.nextRunAt).toLocaleString("vi-VN")}
                        </div>
                      )}

                      {/* Confirm delete */}
                      {confirmId === job.id && (
                        <div style={s.confirmBox}>
                          <span style={{ fontSize: 13, color: "#f87171" }}>Xóa lịch "{job.name}"?</span>
                          <div style={{ display: "flex", gap: 8 }}>
                            <button style={s.btnGhost} onClick={() => setConfirmId(null)}>Hủy</button>
                            <button style={s.btnDanger} onClick={() => handleDelete(job.id)}>Xóa</button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ══════════════ TAB: TẠO MỚI ══════════════ */}
        {tab === "create" && (
          <div style={s.body}>

            {/* Batchconfig summary / warning */}
            {batchActions().length > 0 ? (
              <div style={s.infoCard}>
                <div style={{ fontSize: 11, color: "#9ca3af", marginBottom: 6, fontWeight: 500, letterSpacing: "0.05em" }}>HÀNH ĐỘNG SẼ THỰC HIỆN</div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {batchActions().map((a) => (
                    <span key={a.label} style={{ fontSize: 12, padding: "4px 10px", borderRadius: 6, background: "rgba(99,102,241,0.15)", color: "#a5b4fc", fontWeight: 500 }}>
                      {a.icon} {a.label}
                    </span>
                  ))}
                </div>
                {batchConfig?.delayMin && (
                  <div style={{ fontSize: 11, color: "#6b7280", marginTop: 6 }}>
                    ⏱ Delay {batchConfig.delayMin}–{batchConfig.delayMax}s giữa mỗi người
                    {batchConfig.skipLeaders ? " · Bỏ qua trưởng/phó nhóm" : ""}
                  </div>
                )}
              </div>
            ) : (
              <div style={{ ...s.infoCard, borderColor: "rgba(239,68,68,0.3)", background: "rgba(239,68,68,0.06)" }}>
                <div style={{ fontSize: 13, color: "#f87171", fontWeight: 500 }}>⚠️ Chưa bật hành động nào</div>
                <div style={{ fontSize: 12, color: "#9ca3af", marginTop: 4 }}>
                  Vui lòng bật Kết bạn / Nhắn tin / Gửi ảnh ở màn hình chính trước khi tạo lịch.
                </div>
              </div>
            )}

            {/* Section: Tên lịch */}
            <div style={s.formSection}>
              <div style={s.sectionLabel}>TÊN LỊCH</div>
              <input
                style={s.input}
                value={form.name}
                onChange={(e) => setF("name", e.target.value)}
                placeholder="VD: Kết bạn nhóm A mỗi ngày"
              />
            </div>

            {/* Section: Kiểu lịch */}
            <div style={s.formSection}>
              <div style={s.sectionLabel}>KIỂU LÊN LỊCH</div>
              <div style={{ display: "flex", gap: 8 }}>
                {[
                  { value: "once",     icon: "⏰", label: "Một lần" },
                  { value: "interval", icon: "🔄", label: "Lặp lại" },
                  { value: "daily",    icon: "📅", label: "Hằng ngày" },
                ].map((opt) => (
                  <button
                    key={opt.value}
                    style={s.scheduleTypeBtn(form.scheduleType === opt.value)}
                    onClick={() => setF("scheduleType", opt.value)}
                  >
                    <span style={{ fontSize: 16 }}>{opt.icon}</span>
                    <span>{opt.label}</span>
                  </button>
                ))}
              </div>

              {form.scheduleType === "once" && (
                <input
                  style={{ ...s.input, marginTop: 8 }}
                  type="datetime-local"
                  value={form.runAt}
                  onChange={(e) => setF("runAt", e.target.value)}
                />
              )}

              {form.scheduleType === "interval" && (
                <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                  <input
                    style={{ ...s.input, width: 90 }}
                    type="number"
                    min={1}
                    value={form.intervalValue}
                    onChange={(e) => setF("intervalValue", +e.target.value)}
                  />
                  <select style={s.input} value={form.intervalUnit} onChange={(e) => setF("intervalUnit", e.target.value)}>
                    <option value="minutes">Phút</option>
                    <option value="hours">Giờ</option>
                    <option value="days">Ngày</option>
                  </select>
                </div>
              )}

              {form.scheduleType === "daily" && (
                <input
                  style={{ ...s.input, width: 130, marginTop: 8 }}
                  type="time"
                  value={form.dailyTime}
                  onChange={(e) => setF("dailyTime", e.target.value)}
                />
              )}
            </div>

            {/* Section: Gán thành viên */}
            <div style={s.formSection}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div style={s.sectionLabel}>GÁN THÀNH VIÊN</div>
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <span style={{ fontSize: 11, color: totalAssigned === totalSelected && totalSelected > 0 ? "#10b981" : "#9ca3af" }}>
                    {totalAssigned}/{totalSelected} đã gán
                  </span>
                  {accountSlots.length > 1 && (
                    <button style={s.linkBtn} onClick={distributeEvenly}>⚡ Chia đều</button>
                  )}
                </div>
              </div>

              {accountSlots.length === 0 ? (
                <div style={s.emptySlot}>Chưa có tài khoản. Vui lòng chọn tài khoản ở màn hình chính.</div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  {accountSlots.map((slot) => {
                    const accInfo  = (accounts || []).find((a) => a.accountId === slot.accountId);
                    const accLabel = accInfo ? getAccLabel(accInfo) : slot.accountId;
                    const isOpen   = expandedSlot === slot.accountId;
                    const count    = slot.memberIds.size;

                    const availableMembers = members.filter(
                      (m) => selectedMembers.includes(m.userId) &&
                             (slot.memberIds.has(m.userId) || !assignedMemberIds.has(m.userId))
                    );

                    return (
                      <div key={slot.accountId} style={s.slotCard(count > 0)}>
                        <div style={s.slotHeader} onClick={() => setExpandedSlot(isOpen ? null : slot.accountId)}>
                          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                            <div style={{ width: 8, height: 8, borderRadius: "50%", background: count > 0 ? "#6366f1" : "#374151", flexShrink: 0 }} />
                            <span style={{ fontSize: 13, fontWeight: 500, color: "#e2e8f0" }}>{accLabel}</span>
                            <span style={{
                              fontSize: 11, padding: "2px 8px", borderRadius: 10,
                              background: count > 0 ? "rgba(99,102,241,0.2)" : "rgba(255,255,255,0.05)",
                              color: count > 0 ? "#a5b4fc" : "#6b7280"
                            }}>
                              {count > 0 ? `${count} người` : "Chưa gán"}
                            </span>
                          </div>
                          <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                            {count > 0 && (
                              <button
                                style={{ fontSize: 11, color: "#f87171", background: "rgba(239,68,68,0.1)", border: "1px solid rgba(239,68,68,0.25)", borderRadius: 4, padding: "2px 7px", cursor: "pointer" }}
                                onClick={(e) => { e.stopPropagation(); clearSlot(slot.accountId); }}
                              >
                                Xóa
                              </button>
                            )}
                            <span style={{ fontSize: 10, color: "#4b5563" }}>{isOpen ? "▲" : "▼"}</span>
                          </div>
                        </div>

                        {isOpen && (
                          <div style={{ borderTop: "1px solid rgba(255,255,255,0.06)" }}>
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "7px 12px", background: "rgba(0,0,0,0.2)" }}>
                              <span style={{ fontSize: 11, color: "#6b7280" }}>{availableMembers.length} thành viên</span>
                              <button style={s.linkBtn} onClick={() => assignAllToSlot(slot.accountId)}>Chọn tất cả chưa gán</button>
                            </div>
                            <div style={{ maxHeight: 160, overflowY: "auto" }}>
                              {availableMembers.length === 0 ? (
                                <div style={{ padding: "12px", fontSize: 12, color: "#4b5563", textAlign: "center" }}>
                                  Không còn thành viên nào chưa được gán
                                </div>
                              ) : (
                                availableMembers.map((m) => {
                                  const checked = slot.memberIds.has(m.userId);
                                  return (
                                    <label key={m.userId} style={{ display: "flex", alignItems: "center", gap: 10, padding: "6px 12px", cursor: "pointer", background: checked ? "rgba(99,102,241,0.08)" : "transparent" }}>
                                      <input type="checkbox" checked={checked} onChange={() => toggleSlotMember(slot.accountId, m.userId)} style={{ display: "none" }} />
                                      <div style={{ width: 16, height: 16, borderRadius: 4, flexShrink: 0, border: `1.5px solid ${checked ? "#6366f1" : "#374151"}`, background: checked ? "#6366f1" : "transparent", display: "flex", alignItems: "center", justifyContent: "center", color: "#fff", fontSize: 10, transition: "all 0.15s" }}>
                                        {checked && "✓"}
                                      </div>
                                      <span style={{ fontSize: 12, color: "#d1d5db", flex: 1 }}>{m.name || m.userId}</span>
                                      {m.role && <span style={{ fontSize: 10, color: "#4b5563" }}>{m.role}</span>}
                                    </label>
                                  );
                                })
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Actions */}
            <div style={{ display: "flex", gap: 8, paddingTop: 4 }}>
              <button style={s.btnGhost} onClick={() => setTab("list")}>← Quay lại</button>
              <button
                style={{ ...s.btnPrimary, flex: 1, opacity: batchActions().length === 0 ? 0.45 : 1 }}
                onClick={handleCreate}
                disabled={saving || batchActions().length === 0}
              >
                {saving ? "⏳ Đang tạo..." : "✓ Tạo lịch"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Styles ──────────────────────────────────────────────────────────────────────
const s = {
  overlay: {
    position: "fixed", inset: 0,
    background: "rgba(0,0,0,0.6)",
    backdropFilter: "blur(4px)",
    zIndex: 1000,
    display: "flex", alignItems: "center", justifyContent: "center",
    padding: "16px",
  },
  modal: {
    background: "#0f1117",
    border: "1px solid rgba(255,255,255,0.08)",
    borderRadius: 16,
    width: "100%", maxWidth: 500,
    maxHeight: "88vh",
    display: "flex", flexDirection: "column",
    overflow: "hidden",
    boxShadow: "0 24px 64px rgba(0,0,0,0.5)",
  },
  header: {
    display: "flex", justifyContent: "space-between", alignItems: "center",
    padding: "16px 18px",
    borderBottom: "1px solid rgba(255,255,255,0.06)",
    background: "rgba(99,102,241,0.05)",
  },
  headerIcon: {
    width: 36, height: 36, borderRadius: 10,
    background: "rgba(99,102,241,0.2)",
    display: "flex", alignItems: "center", justifyContent: "center",
    fontSize: 18,
  },
  headerTitle: { fontSize: 15, fontWeight: 600, color: "#f1f5f9" },
  headerSub:   { fontSize: 11, color: "#6b7280", marginTop: 1 },
  closeBtn: {
    background: "rgba(255,255,255,0.06)", border: "none",
    cursor: "pointer", fontSize: 14, color: "#6b7280",
    width: 30, height: 30, borderRadius: 8,
    display: "flex", alignItems: "center", justifyContent: "center",
  },
  tabBar: {
    display: "flex",
    borderBottom: "1px solid rgba(255,255,255,0.06)",
    background: "rgba(0,0,0,0.2)",
  },
  tab: (active) => ({
    flex: 1, padding: "11px 0", border: "none",
    background: "transparent",
    color: active ? "#a5b4fc" : "#4b5563",
    fontWeight: active ? 600 : 400,
    fontSize: 13, cursor: "pointer",
    borderBottom: active ? "2px solid #6366f1" : "2px solid transparent",
    display: "flex", alignItems: "center", justifyContent: "center", gap: 6,
    transition: "all 0.15s",
  }),
  tabBadge: {
    fontSize: 10, padding: "1px 6px", borderRadius: 10,
    background: "rgba(99,102,241,0.25)", color: "#a5b4fc",
  },
  body: {
    padding: 16, overflowY: "auto", flex: 1,
    display: "flex", flexDirection: "column", gap: 12,
  },
  emptyState: {
    textAlign: "center", padding: "48px 20px",
    display: "flex", flexDirection: "column", alignItems: "center", gap: 10,
  },
  emptyIcon:  { fontSize: 48, opacity: 0.3 },
  emptyTitle: { fontSize: 15, fontWeight: 600, color: "#6b7280" },
  emptySub:   { fontSize: 13, color: "#374151" },
  jobCard: {
    background: "rgba(255,255,255,0.03)",
    border: "1px solid rgba(255,255,255,0.07)",
    borderRadius: 12, padding: "14px",
    display: "flex", flexDirection: "column", gap: 10,
    transition: "border-color 0.15s",
  },
  jobName:    { fontSize: 14, fontWeight: 600, color: "#f1f5f9" },
  jobMeta:    { fontSize: 11, color: "#6b7280", display: "flex", gap: 6, flexWrap: "wrap" },
  statusBadge: {
    fontSize: 10, padding: "2px 8px", borderRadius: 20,
    fontWeight: 600, flexShrink: 0,
  },
  actionBadge: (color) => ({
    fontSize: 10, padding: "3px 8px", borderRadius: 6,
    background: `${color}18`, color,
    border: `1px solid ${color}30`, fontWeight: 500,
  }),
  iconBtn: {
    background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.08)",
    borderRadius: 7, padding: "5px 9px", cursor: "pointer",
    fontSize: 14, color: "#9ca3af",
  },
  barBg:   { height: 4, borderRadius: 2, background: "rgba(255,255,255,0.07)", overflow: "hidden" },
  barFill: { height: "100%", borderRadius: 2, transition: "width 0.4s ease" },
  expandBtn: {
    background: "none", border: "none", cursor: "pointer",
    fontSize: 11, color: "#4b5563", padding: 0, textAlign: "left",
  },
  accRow: {
    background: "rgba(0,0,0,0.2)", borderRadius: 8, padding: "10px 12px",
    display: "flex", flexDirection: "column", gap: 6,
  },
  historySection: {
    borderTop: "1px solid rgba(255,255,255,0.05)",
    paddingTop: 10, marginTop: 2,
  },
  historyItem: (isErr) => ({
    display: "flex", justifyContent: "space-between", alignItems: "center",
    padding: "5px 0",
    borderBottom: "1px solid rgba(255,255,255,0.04)",
  }),
  confirmBox: {
    background: "rgba(239,68,68,0.08)",
    border: "1px solid rgba(239,68,68,0.25)",
    borderRadius: 8, padding: "10px 12px",
    display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8,
  },
  infoCard: {
    background: "rgba(99,102,241,0.07)",
    border: "1px solid rgba(99,102,241,0.2)",
    borderRadius: 10, padding: "12px 14px",
  },
  formSection: { display: "flex", flexDirection: "column", gap: 8 },
  sectionLabel: {
    fontSize: 10, fontWeight: 600, letterSpacing: "0.08em",
    color: "#4b5563",
  },
  input: {
    padding: "9px 12px", borderRadius: 8,
    border: "1px solid rgba(255,255,255,0.08)",
    background: "rgba(255,255,255,0.04)",
    color: "#e2e8f0", fontSize: 13, outline: "none",
    width: "100%", boxSizing: "border-box",
  },
  scheduleTypeBtn: (active) => ({
    flex: 1, padding: "10px 8px",
    display: "flex", flexDirection: "column", alignItems: "center", gap: 4,
    border: `1px solid ${active ? "rgba(99,102,241,0.5)" : "rgba(255,255,255,0.07)"}`,
    borderRadius: 10, cursor: "pointer",
    background: active ? "rgba(99,102,241,0.12)" : "rgba(255,255,255,0.03)",
    color: active ? "#a5b4fc" : "#6b7280",
    fontSize: 12, fontWeight: active ? 600 : 400,
    transition: "all 0.15s",
  }),
  slotCard: (hasMembers) => ({
    border: `1px solid ${hasMembers ? "rgba(99,102,241,0.3)" : "rgba(255,255,255,0.06)"}`,
    borderRadius: 10, overflow: "hidden",
    background: hasMembers ? "rgba(99,102,241,0.05)" : "rgba(255,255,255,0.02)",
  }),
  slotHeader: {
    display: "flex", justifyContent: "space-between", alignItems: "center",
    padding: "10px 12px", cursor: "pointer", userSelect: "none",
  },
  emptySlot: {
    fontSize: 12, color: "#4b5563", textAlign: "center",
    padding: "14px", border: "1px dashed rgba(255,255,255,0.08)", borderRadius: 8,
  },
  linkBtn: {
    background: "none", border: "none", cursor: "pointer",
    fontSize: 11, color: "#6366f1", padding: 0, fontWeight: 500,
  },
  btnPrimary: {
    padding: "10px 20px", borderRadius: 8,
    border: "none", background: "#6366f1",
    color: "#fff", cursor: "pointer", fontSize: 13, fontWeight: 600,
    transition: "opacity 0.15s",
  },
  btnGhost: {
    padding: "10px 16px", borderRadius: 8,
    border: "1px solid rgba(255,255,255,0.08)",
    background: "transparent", color: "#9ca3af",
    cursor: "pointer", fontSize: 13,
  },
  btnDanger: {
    padding: "7px 14px", borderRadius: 7,
    border: "none", background: "#ef4444",
    color: "#fff", cursor: "pointer", fontSize: 12,
  },
};