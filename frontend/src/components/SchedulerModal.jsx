import React, { useState, useEffect, useCallback, useRef } from "react";
import axios from "axios";
import { useAuth } from "../AuthContext";
import { useStore } from "../store/useStore";
import { API_URL } from "../config/backend";

const API = `${API_URL}/scheduler`;

const STATUS = {
  active:  { label: "Đang chờ",  color: "#2563eb", bg: "#eff6ff", border: "#bfdbfe" },
  running: { label: "Đang chạy", color: "#d97706", bg: "#fffbeb", border: "#fde68a" },
  paused:  { label: "Tạm dừng",  color: "#64748b", bg: "#f8fafc", border: "#e2e8f0" },
  done:    { label: "Hoàn tất",  color: "#047857", bg: "#ecfdf5", border: "#a7f3d0" },
};

const HOURS_24 = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0"));
const MINUTES = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, "0"));

function todayInputDate() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function splitDateTimeLocal(value) {
  const [date = "", time = ""] = String(value || "").split("T");
  const [hour = "00", minute = "00"] = time.split(":");
  return {
    date,
    hour: String(hour || "00").padStart(2, "0").slice(0, 2),
    minute: String(minute || "00").padStart(2, "0").slice(0, 2),
  };
}

function splitTime(value) {
  const [hour = "00", minute = "00"] = String(value || "00:00").split(":");
  return {
    hour: String(hour || "00").padStart(2, "0").slice(0, 2),
    minute: String(minute || "00").padStart(2, "0").slice(0, 2),
  };
}

function intervalUnitLabel(unit) {
  return { minutes: "phút", hours: "giờ", days: "ngày" }[unit] || unit;
}

function getSchedulePreview(form) {
  const now = new Date();

  if (form.scheduleType === "once") {
    if (!form.runAt) return { label: "Chưa chọn thời gian chạy", tone: "warn" };
    const runAt = new Date(`${form.runAt}:00+07:00`);
    if (Number.isNaN(runAt.getTime())) return { label: "Thời gian không hợp lệ", tone: "warn" };
    if (runAt.getTime() <= now.getTime()) return { label: "Thời gian đã qua, hãy chọn giờ trong tương lai", tone: "danger" };
    return { label: `Sẽ chạy một lần lúc ${runAt.toLocaleString("vi-VN")}`, tone: "ok" };
  }

  if (form.scheduleType === "interval") {
    const value = Math.max(1, Number(form.intervalValue) || 1);
    const unit = form.intervalUnit || "hours";
    const unitMs = { minutes: 60000, hours: 3600000, days: 86400000 }[unit] || 3600000;
    const firstRun = new Date(now.getTime() + value * unitMs);
    return { label: `Lần đầu chạy sau ${value} ${intervalUnitLabel(unit)}: ${firstRun.toLocaleString("vi-VN")}`, tone: "ok" };
  }

  if (form.scheduleType === "daily") {
    const [h = 8, m = 0] = String(form.dailyTime || "08:00").split(":").map(Number);
    const next = new Date();
    next.setHours(h, m, 0, 0);
    if (next.getTime() <= now.getTime()) next.setDate(next.getDate() + 1);
    return { label: `Lần tới chạy lúc ${next.toLocaleString("vi-VN")}`, tone: "ok" };
  }

  return { label: "", tone: "ok" };
}

function dedupeMembers(members = []) {
  const seen = new Set();
  return members.filter((member) => {
    const key = String(member.globalId || member.userId || "").trim();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function SchedulerModal({ onClose }) {
  const { user } = useAuth();
  const { batchConfig, members, selectedMembers, selectedAccountIds, accounts } = useStore();

  const [jobs, setJobs] = useState([]);
  const [tab, setTab] = useState("list");
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [confirmId, setConfirmId] = useState(null);
  const [expandedJob, setExpandedJob] = useState(null);

  const [form, setForm] = useState({
    name: "Lịch tự động",
    scheduleType: "interval",
    runAt: "",
    intervalValue: 24,
    intervalUnit: "hours",
    dailyTime: "08:00",
  });

  const [accountSlots, setAccountSlots] = useState([]);
  const [expandedSlot, setExpandedSlot] = useState(null);

  useEffect(() => {
    const ids = selectedAccountIds || [];
    setAccountSlots(ids.map((id) => ({ accountId: id, memberIds: new Set() })));
  }, [selectedAccountIds]);

  const assignedMemberIds = new Set(accountSlots.flatMap((s) => [...s.memberIds]));

  const fetchJobs = useCallback(async () => {
    if (!user?.uid) return;
    try {
      const { data } = await axios.get(`${API}/${user.uid}`);
      if (data.success) setJobs(data.jobs || []);
    } catch (err) {
      console.error("Load jobs lỗi:", err.message);
    }
  }, [user?.uid]);

  useEffect(() => {
    fetchJobs();
  }, [fetchJobs]);

  useEffect(() => {
    const hasRunning = jobs.some((j) => j.status === "running" || j.status === "active");
    if (!hasRunning) return;
    const interval = setInterval(() => fetchJobs(), 4000);
    return () => clearInterval(interval);
  }, [jobs, fetchJobs]);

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
      prev.map((s, i) => ({
        ...s,
        memberIds: new Set(allIds.slice(i * chunk, (i + 1) * chunk)),
      }))
    );
  };

  const handleCreate = async () => {
    if (savingRef.current) return;
    if (!user?.uid) return alert("Bạn chưa đăng nhập");
    if (!accountSlots.length) return alert("Chưa có tài khoản nào.");

    if (form.scheduleType === "once") {
      if (!form.runAt) return alert("Vui lòng chọn ngày giờ chạy.");
      const runAtMs = new Date(`${form.runAt}:00+07:00`).getTime();
      if (!Number.isFinite(runAtMs) || runAtMs <= Date.now()) {
        return alert("Thời gian chạy đã qua. Vui lòng chọn giờ trong tương lai.");
      }
    }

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

    savingRef.current = true;
    setSaving(true);
    try {
      let runAt = form.runAt;
      if (runAt) runAt = `${form.runAt}:00+07:00`;

      const accountsPayload = accountSlots.map((s) => ({
        accountId: s.accountId,
        members: dedupeMembers(members.filter((m) => s.memberIds.has(m.userId))),
      }));

      const { data } = await axios.post(API, {
        uid: user.uid,
        ...form,
        runAt,
        accounts: accountsPayload,
        batchConfig,
      });

      if (data.success) {
        await fetchJobs();
        setTab("list");
      }
    } catch (err) {
      alert("Tạo lịch thất bại: " + (err.response?.data?.error || err.message));
    } finally {
      savingRef.current = false;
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

  const setF = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const runAtParts = splitDateTimeLocal(form.runAt);
  const dailyTimeParts = splitTime(form.dailyTime);
  const schedulePreview = getSchedulePreview(form);

  const setRunAtPart = (part, value) => {
    const cur = splitDateTimeLocal(form.runAt);
    const next = {
      date: cur.date || todayInputDate(),
      hour: cur.hour,
      minute: cur.minute,
      [part]: value,
    };
    setF("runAt", `${next.date}T${next.hour}:${next.minute}`);
  };

  const setDailyTimePart = (part, value) => {
    const cur = splitTime(form.dailyTime);
    const next = { ...cur, [part]: value };
    setF("dailyTime", `${next.hour}:${next.minute}`);
  };

  const getAccLabel = (acc) => acc?.name || acc?.phone || acc?.accountId || "Tài khoản";

  const totalAssigned = accountSlots.reduce((sum, slot) => sum + slot.memberIds.size, 0);
  const totalSelected = selectedMembers.length;

  const batchActions = () => {
    const actions = [];
    if (batchConfig?.doAddFriend) actions.push({ icon: "👥", label: "Kết bạn", color: "#2563eb" });
    if (batchConfig?.doSendMessage) actions.push({ icon: "💬", label: "Nhắn tin", color: "#7c3aed" });
    if (batchConfig?.doSendImage) actions.push({ icon: "🖼", label: "Gửi ảnh", color: "#db2777" });
    return actions;
  };

  const getJobAccounts = (job) => {
    if (Array.isArray(job.accounts)) return job.accounts;
    return (job.accountIds || []).map((id) => ({
      accountId: id,
      members: job.members || [],
      memberOffset: job.memberOffset || 0,
      successCount: job.lastResult?.successCount || 0,
      failCount: job.lastResult?.failCount || 0,
      done: job.status === "done",
    }));
  };

  const scheduleDesc = (job) => {
    if (job.scheduleType === "once") {
      return `Một lần · ${job.runAt ? new Date(job.runAt).toLocaleString("vi-VN") : "—"}`;
    }
    if (job.scheduleType === "interval") {
      const unit = { hours: "giờ", minutes: "phút", days: "ngày" }[job.intervalUnit] || job.intervalUnit;
      return `Mỗi ${job.intervalValue} ${unit}`;
    }
    if (job.scheduleType === "daily") return `Hằng ngày · ${job.dailyTime}`;
    return "";
  };

  const activeJobs = jobs.filter((j) => j.status === "active" || j.status === "running").length;
  const doneJobs = jobs.filter((j) => j.status === "done").length;
  const actions = batchActions();

  return (
    <div style={s.overlay} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div style={s.modal}>
        <div style={s.header}>
          <div style={s.headerLeft}>
            <div style={s.headerIcon}>🕐</div>
            <div>
              <div style={s.headerTitle}>Lên lịch tự động</div>
              <div style={s.headerSub}>
                {jobs.length} lịch · {activeJobs} đang chờ/chạy · {doneJobs} hoàn tất
              </div>
            </div>
          </div>
          <button style={s.closeBtn} onClick={onClose}>✕</button>
        </div>

        <div style={s.summaryBar}>
          <div style={s.summaryItem}>
            <span style={s.summaryLabel}>Lịch</span>
            <b style={s.summaryValue}>{jobs.length}</b>
          </div>
          <div style={s.summaryItem}>
            <span style={s.summaryLabel}>Đang hoạt động</span>
            <b style={{ ...s.summaryValue, color: "#2563eb" }}>{activeJobs}</b>
          </div>
          <div style={s.summaryItem}>
            <span style={s.summaryLabel}>Tài khoản chọn</span>
            <b style={s.summaryValue}>{selectedAccountIds?.length || 0}</b>
          </div>
          <div style={s.summaryItem}>
            <span style={s.summaryLabel}>Thành viên chọn</span>
            <b style={s.summaryValue}>{selectedMembers?.length || 0}</b>
          </div>
        </div>

        <div style={s.tabBar}>
          <button style={s.tab(tab === "list")} onClick={() => setTab("list")}>
            📋 Danh sách
            {jobs.length > 0 && <span style={s.tabBadge}>{jobs.length}</span>}
          </button>
          <button style={s.tab(tab === "create")} onClick={() => setTab("create")}>
            ＋ Tạo lịch mới
          </button>
        </div>

        {tab === "list" && (
          <div style={s.body}>
            {jobs.length === 0 ? (
              <div style={s.emptyState}>
                <div style={s.emptyIcon}>🕐</div>
                <div style={s.emptyTitle}>Chưa có lịch nào</div>
                <div style={s.emptySub}>Tạo lịch để tự động chạy theo thời gian bạn chọn.</div>
                <button style={s.btnPrimary} onClick={() => setTab("create")}>＋ Tạo lịch ngay</button>
              </div>
            ) : (
              <div style={s.jobList}>
                {jobs.map((job) => {
                  const st = STATUS[job.status] || STATUS.active;
                  const jobAccs = getJobAccounts(job);
                  const isOpen = expandedJob === job.id;
                  const history = Array.isArray(job.history) ? [...job.history].reverse() : [];

                  const overallOffset = jobAccs.reduce((sum, acc) => sum + (acc.memberOffset || 0), 0);
                  const overallTotal = jobAccs.reduce((sum, acc) => sum + (acc.members?.length || 0), 0);
                  const overallPct = overallTotal > 0 ? Math.round((overallOffset / overallTotal) * 100) : 0;

                  return (
                    <div key={job.id} style={s.jobCard}>
                      <div style={s.jobTop}>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={s.jobNameRow}>
                            <span style={s.jobName}>{job.name}</span>
                            <span style={{
                              ...s.statusBadge,
                              color: st.color,
                              background: st.bg,
                              borderColor: st.border,
                            }}>
                              {st.label}
                            </span>
                          </div>

                          <div style={s.jobMeta}>
                            <span>🔁 {scheduleDesc(job)}</span>
                            <span>Đã chạy {job.runCount || 0} lần</span>
                            <span>{jobAccs.length} tài khoản</span>
                            <span>{history.length} lịch sử</span>
                          </div>
                        </div>

                        <div style={s.jobActions}>
                          {(job.status === "active" || job.status === "running") && (
                            <button style={s.iconBtn} onClick={() => handlePause(job.id)} title="Tạm dừng">⏸</button>
                          )}
                          {job.status === "paused" && (
                            <button style={{ ...s.iconBtn, color: "#2563eb" }} onClick={() => handleResume(job.id)} title="Tiếp tục">▶</button>
                          )}
                          <button style={{ ...s.iconBtn, color: "#dc2626" }} onClick={() => setConfirmId(job.id)} title="Xóa">🗑</button>
                        </div>
                      </div>

                      {job.batchConfig && (
                        <div style={s.actionRow}>
                          {job.batchConfig.doAddFriend && <span style={s.actionBadge("#2563eb")}>👥 Kết bạn</span>}
                          {job.batchConfig.doSendMessage && <span style={s.actionBadge("#7c3aed")}>💬 Nhắn tin</span>}
                          {job.batchConfig.doSendImage && <span style={s.actionBadge("#db2777")}>🖼 Gửi ảnh</span>}
                        </div>
                      )}

                      {overallTotal > 0 && (
                        <div>
                          <div style={s.progressMeta}>
                            <span>Tổng tiến độ</span>
                            <b style={{ color: overallPct === 100 ? "#047857" : "#475569" }}>
                              {overallOffset}/{overallTotal} · {overallPct}%
                            </b>
                          </div>
                          <div style={s.barBg}>
                            <div style={{
                              ...s.barFill,
                              width: `${overallPct}%`,
                              background: overallPct === 100 ? "#10b981" : "#2563eb",
                            }} />
                          </div>
                        </div>
                      )}

                      {job.nextRunAt && job.status !== "done" && (
                        <div style={s.nextRun}>
                          ⏭ Lần tới: {new Date(job.nextRunAt).toLocaleString("vi-VN")}
                        </div>
                      )}

                      <button style={s.expandBtn} onClick={() => setExpandedJob(isOpen ? null : job.id)}>
                        {isOpen ? "Ẩn chi tiết ▲" : `Xem chi tiết tài khoản và lịch sử ▼`}
                      </button>

                      {isOpen && (
                        <div style={s.detailBox}>
                          <div style={s.detailTitle}>Tài khoản trong lịch</div>

                          <div style={s.accountList}>
                            {jobAccs.map((accEntry) => {
                              const accInfo = (accounts || []).find((a) => a.accountId === accEntry.accountId);
                              const accLabel = accInfo ? getAccLabel(accInfo) : accEntry.accountId;
                              const total = accEntry.members?.length || 0;
                              const offset = accEntry.memberOffset || 0;
                              const pct = total > 0 ? Math.min(100, Math.round((offset / total) * 100)) : 0;

                              return (
                                <div key={accEntry.accountId} style={s.accRow}>
                                  <div style={s.accTop}>
                                    <span style={s.accName}>📱 {accLabel}</span>
                                    <span style={{
                                      ...s.smallPill,
                                      color: accEntry.done ? "#047857" : "#475569",
                                      background: accEntry.done ? "#ecfdf5" : "#f8fafc",
                                      borderColor: accEntry.done ? "#a7f3d0" : "#e2e8f0",
                                    }}>
                                      {accEntry.done ? "Hoàn tất" : `${offset}/${total}`}
                                    </span>
                                  </div>

                                  <div style={s.barBg}>
                                    <div style={{
                                      ...s.barFill,
                                      width: `${pct}%`,
                                      background: accEntry.done ? "#10b981" : "#60a5fa",
                                    }} />
                                  </div>

                                  <div style={s.accStats}>
                                    <span style={{ color: "#047857" }}>✅ {accEntry.successCount || 0} thành công</span>
                                    <span style={{ color: "#dc2626" }}>❌ {accEntry.failCount || 0} lỗi</span>
                                    <span>{total} người</span>
                                  </div>
                                </div>
                              );
                            })}
                          </div>

                          <div style={s.historyHeader}>
                            <div style={s.detailTitle}>Lịch sử chạy</div>
                            <span style={s.smallPill}>{history.length} bản ghi</span>
                          </div>

                          {history.length === 0 ? (
                            <div style={s.historyEmpty}>Chưa có lịch sử chạy.</div>
                          ) : (
                            <div style={s.historyList}>
                              {history.map((h, idx) => {
                                const failed = !!h.error;
                                return (
                                  <div key={idx} style={s.historyItem(failed)}>
                                    <div style={s.historyTime}>
                                      {h.runAt ? new Date(h.runAt).toLocaleString("vi-VN") : "—"}
                                    </div>
                                    <div style={{ flex: 1, minWidth: 0 }}>
                                      {failed ? (
                                        <div style={s.historyError}>❌ {h.error}</div>
                                      ) : (
                                        <div style={s.historySuccess}>
                                          ✅ {h.successCount || 0}/{h.total || 0} thành công
                                          {typeof h.failCount === "number" ? ` · ${h.failCount} thất bại` : ""}
                                        </div>
                                      )}
                                      {h.durationMs && (
                                        <div style={s.historySub}>Thời gian chạy: {Math.round(h.durationMs / 1000)}s</div>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}

                      {confirmId === job.id && (
                        <div style={s.confirmBox}>
                          <span style={{ fontSize: 13, color: "#b91c1c", fontWeight: 700 }}>
                            Xóa lịch "{job.name}"?
                          </span>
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

        {tab === "create" && (
          <div style={s.body}>
            {actions.length > 0 ? (
              <div style={s.infoCard}>
                <div style={s.sectionLabel}>Hành động sẽ thực hiện</div>
                <div style={s.actionRow}>
                  {actions.map((a) => (
                    <span key={a.label} style={s.actionBadge(a.color)}>
                      {a.icon} {a.label}
                    </span>
                  ))}
                </div>
                {batchConfig?.delayMin && (
                  <div style={s.infoText}>
                    ⏱ Delay {batchConfig.delayMin}–{batchConfig.delayMax}s giữa mỗi người
                    {batchConfig.skipLeaders ? " · Bỏ qua trưởng/phó nhóm" : ""}
                  </div>
                )}
              </div>
            ) : (
              <div style={s.warnCard}>
                <div style={{ fontSize: 13, color: "#b91c1c", fontWeight: 800 }}>⚠️ Chưa bật hành động nào</div>
                <div style={s.infoText}>Vui lòng bật Kết bạn / Nhắn tin / Gửi ảnh ở màn hình chính trước khi tạo lịch.</div>
              </div>
            )}

            <div style={s.formSection}>
              <div style={s.sectionLabel}>Tên lịch</div>
              <input
                style={s.input}
                value={form.name}
                onChange={(e) => setF("name", e.target.value)}
                placeholder="VD: Kết bạn nhóm A mỗi ngày"
              />
            </div>

            <div style={s.formSection}>
              <div style={s.sectionLabel}>Kiểu lên lịch</div>
              <div style={s.scheduleGrid}>
                {[
                  { value: "once", icon: "⏰", label: "Một lần" },
                  { value: "interval", icon: "🔄", label: "Lặp lại" },
                  { value: "daily", icon: "📅", label: "Hằng ngày" },
                ].map((opt) => (
                  <button
                    key={opt.value}
                    style={s.scheduleTypeBtn(form.scheduleType === opt.value)}
                    onClick={() => setF("scheduleType", opt.value)}
                  >
                    <span style={{ fontSize: 17 }}>{opt.icon}</span>
                    <span>{opt.label}</span>
                  </button>
                ))}
              </div>

              {form.scheduleType === "once" && (
                <div style={s.dateTime24Row}>
                  <input
                    style={{ ...s.input, flex: 1 }}
                    type="date"
                    value={runAtParts.date}
                    onChange={(e) => setRunAtPart("date", e.target.value)}
                  />
                  <select style={s.time24Select} value={runAtParts.hour} onChange={(e) => setRunAtPart("hour", e.target.value)}>
                    {HOURS_24.map((hour) => <option key={hour} value={hour}>{hour}</option>)}
                  </select>
                  <span style={s.time24Sep}>:</span>
                  <select style={s.time24Select} value={runAtParts.minute} onChange={(e) => setRunAtPart("minute", e.target.value)}>
                    {MINUTES.map((minute) => <option key={minute} value={minute}>{minute}</option>)}
                  </select>
                </div>
              )}

              {form.scheduleType === "interval" && (
                <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                  <input
                    style={{ ...s.input, width: 110 }}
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
                <div style={s.dateTime24Row}>
                  <select style={s.time24Select} value={dailyTimeParts.hour} onChange={(e) => setDailyTimePart("hour", e.target.value)}>
                    {HOURS_24.map((hour) => <option key={hour} value={hour}>{hour}</option>)}
                  </select>
                  <span style={s.time24Sep}>:</span>
                  <select style={s.time24Select} value={dailyTimeParts.minute} onChange={(e) => setDailyTimePart("minute", e.target.value)}>
                    {MINUTES.map((minute) => <option key={minute} value={minute}>{minute}</option>)}
                  </select>
                  <span style={s.time24Hint}>24h</span>
                </div>
              )}

              <div style={s.schedulePreview(schedulePreview.tone)}>
                <span style={s.previewDot(schedulePreview.tone)} />
                <span>{schedulePreview.label}</span>
              </div>
            </div>

            <div style={s.formSection}>
              <div style={s.assignHead}>
                <div style={s.sectionLabel}>Gán thành viên</div>
                <div style={s.assignActions}>
                  <span style={{
                    ...s.smallPill,
                    color: totalAssigned === totalSelected && totalSelected > 0 ? "#047857" : "#475569",
                    background: totalAssigned === totalSelected && totalSelected > 0 ? "#ecfdf5" : "#f8fafc",
                    borderColor: totalAssigned === totalSelected && totalSelected > 0 ? "#a7f3d0" : "#e2e8f0",
                  }}>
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
                <div style={s.slotList}>
                  {accountSlots.map((slot) => {
                    const accInfo = (accounts || []).find((a) => a.accountId === slot.accountId);
                    const accLabel = accInfo ? getAccLabel(accInfo) : slot.accountId;
                    const isOpen = expandedSlot === slot.accountId;
                    const count = slot.memberIds.size;

                    const availableMembers = members.filter(
                      (m) => selectedMembers.includes(m.userId) &&
                        (slot.memberIds.has(m.userId) || !assignedMemberIds.has(m.userId))
                    );

                    return (
                      <div key={slot.accountId} style={s.slotCard(count > 0)}>
                        <div style={s.slotHeader} onClick={() => setExpandedSlot(isOpen ? null : slot.accountId)}>
                          <div style={s.slotTitle}>
                            <span style={{
                              width: 8,
                              height: 8,
                              borderRadius: "50%",
                              background: count > 0 ? "#2563eb" : "#cbd5e1",
                              flexShrink: 0,
                            }} />
                            <span style={{ fontSize: 13, fontWeight: 800, color: "#0f172a" }}>{accLabel}</span>
                            <span style={s.smallPill}>{count > 0 ? `${count} người` : "Chưa gán"}</span>
                          </div>

                          <div style={s.slotControls}>
                            {count > 0 && (
                              <button
                                style={s.clearBtn}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  clearSlot(slot.accountId);
                                }}
                              >
                                Xóa
                              </button>
                            )}
                            <span style={{ fontSize: 11, color: "#94a3b8" }}>{isOpen ? "▲" : "▼"}</span>
                          </div>
                        </div>

                        {isOpen && (
                          <div style={s.slotBody}>
                            <div style={s.slotBodyHead}>
                              <span style={{ fontSize: 11, color: "#64748b" }}>{availableMembers.length} thành viên khả dụng</span>
                              <button style={s.linkBtn} onClick={() => assignAllToSlot(slot.accountId)}>Chọn tất cả chưa gán</button>
                            </div>

                            <div style={s.memberPickList}>
                              {availableMembers.length === 0 ? (
                                <div style={s.noMember}>Không còn thành viên nào chưa được gán</div>
                              ) : (
                                availableMembers.map((m) => {
                                  const checked = slot.memberIds.has(m.userId);
                                  return (
                                    <label key={m.userId} style={s.memberPickRow(checked)}>
                                      <input
                                        type="checkbox"
                                        checked={checked}
                                        onChange={() => toggleSlotMember(slot.accountId, m.userId)}
                                        style={{ display: "none" }}
                                      />
                                      <div style={s.fakeCheck(checked)}>{checked && "✓"}</div>
                                      <span style={s.memberName}>{m.name || m.userId}</span>
                                      {m.role && <span style={s.memberRole}>{m.role}</span>}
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

            <div style={s.footerActions}>
              <button style={s.btnGhost} onClick={() => setTab("list")}>← Quay lại</button>
              <button
                style={{ ...s.btnPrimary, flex: 1, opacity: actions.length === 0 ? 0.45 : 1 }}
                onClick={handleCreate}
                disabled={saving || actions.length === 0}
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

const s = {
  overlay: {
    position: "fixed",
    inset: 0,
    background: "rgba(15,23,42,0.46)",
    backdropFilter: "blur(4px)",
    zIndex: 1000,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    padding: 16,
  },
  modal: {
    background: "#ffffff",
    border: "1px solid #e5e7eb",
    borderRadius: 14,
    width: "100%",
    maxWidth: 760,
    maxHeight: "90vh",
    display: "flex",
    flexDirection: "column",
    overflow: "hidden",
    boxShadow: "0 24px 70px rgba(15,23,42,0.26)",
  },
  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "16px 18px",
    borderBottom: "1px solid #e5e7eb",
    background: "linear-gradient(180deg,#ffffff,#f8fafc)",
  },
  headerLeft: {
    display: "flex",
    alignItems: "center",
    gap: 10,
  },
  headerIcon: {
    width: 38,
    height: 38,
    borderRadius: 10,
    background: "#eff6ff",
    border: "1px solid #bfdbfe",
    display: "grid",
    placeItems: "center",
    fontSize: 18,
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: 900,
    color: "#0f172a",
  },
  headerSub: {
    fontSize: 11,
    color: "#64748b",
    marginTop: 2,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    border: "1px solid #e5e7eb",
    background: "#fff",
    cursor: "pointer",
    color: "#64748b",
    fontSize: 15,
    fontWeight: 800,
  },
  summaryBar: {
    display: "grid",
    gridTemplateColumns: "repeat(4, 1fr)",
    gap: 8,
    padding: 12,
    background: "#f8fafc",
    borderBottom: "1px solid #e5e7eb",
  },
  summaryItem: {
    padding: "9px 10px",
    borderRadius: 9,
    border: "1px solid #e5e7eb",
    background: "#fff",
  },
  summaryLabel: {
    display: "block",
    color: "#94a3b8",
    fontSize: 10,
    fontWeight: 800,
    textTransform: "uppercase",
    letterSpacing: "0.04em",
  },
  summaryValue: {
    display: "block",
    color: "#0f172a",
    fontSize: 18,
    fontWeight: 900,
    marginTop: 3,
    lineHeight: 1,
  },
  tabBar: {
    display: "flex",
    borderBottom: "1px solid #e5e7eb",
    background: "#fff",
  },
  tab: (active) => ({
    flex: 1,
    minHeight: 42,
    border: "none",
    background: active ? "#eff6ff" : "#fff",
    color: active ? "#2563eb" : "#64748b",
    fontWeight: active ? 900 : 700,
    fontSize: 13,
    cursor: "pointer",
    borderBottom: active ? "2px solid #2563eb" : "2px solid transparent",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  }),
  tabBadge: {
    fontSize: 10,
    padding: "1px 7px",
    borderRadius: 999,
    background: "#dbeafe",
    color: "#2563eb",
    fontWeight: 900,
  },
  body: {
    padding: 16,
    overflowY: "auto",
    flex: 1,
    display: "flex",
    flexDirection: "column",
    gap: 12,
    background: "#e6f7ff",
  },
  emptyState: {
    textAlign: "center",
    padding: "54px 20px",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: 10,
    background: "#fff",
    border: "1px solid #e5e7eb",
    borderRadius: 12,
  },
  emptyIcon: {
    width: 52,
    height: 52,
    borderRadius: 12,
    display: "grid",
    placeItems: "center",
    background: "#f1f5f9",
    fontSize: 28,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: 900,
    color: "#0f172a",
  },
  emptySub: {
    fontSize: 13,
    color: "#64748b",
  },
  jobList: {
    display: "flex",
    flexDirection: "column",
    gap: 10,
  },
  jobCard: {
    background: "#fff",
    border: "1px solid #e5e7eb",
    borderRadius: 12,
    padding: 14,
    display: "flex",
    flexDirection: "column",
    gap: 11,
    boxShadow: "0 10px 28px rgba(15,23,42,0.05)",
  },
  jobTop: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 10,
  },
  jobNameRow: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    flexWrap: "wrap",
    marginBottom: 5,
  },
  jobName: {
    fontSize: 14,
    fontWeight: 900,
    color: "#0f172a",
  },
  jobMeta: {
    fontSize: 11,
    color: "#64748b",
    display: "flex",
    gap: 8,
    flexWrap: "wrap",
  },
  jobActions: {
    display: "flex",
    gap: 6,
    flexShrink: 0,
  },
  statusBadge: {
    fontSize: 10,
    padding: "2px 8px",
    borderRadius: 999,
    border: "1px solid",
    fontWeight: 900,
    flexShrink: 0,
  },
  actionRow: {
    display: "flex",
    gap: 6,
    flexWrap: "wrap",
  },
  actionBadge: (color) => ({
    display: "inline-flex",
    alignItems: "center",
    minHeight: 24,
    padding: "0 9px",
    borderRadius: 999,
    background: `${color}12`,
    color,
    border: `1px solid ${color}30`,
    fontSize: 11,
    fontWeight: 800,
  }),
  iconBtn: {
    width: 32,
    height: 30,
    borderRadius: 8,
    border: "1px solid #e5e7eb",
    background: "#fff",
    cursor: "pointer",
    fontSize: 14,
    color: "#64748b",
  },
  progressMeta: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 5,
    color: "#64748b",
    fontSize: 11,
  },
  barBg: {
    height: 6,
    borderRadius: 999,
    background: "#e5e7eb",
    overflow: "hidden",
  },
  barFill: {
    height: "100%",
    borderRadius: 999,
    transition: "width 0.35s ease",
  },
  nextRun: {
    padding: "8px 10px",
    borderRadius: 8,
    background: "#f8fafc",
    border: "1px solid #e5e7eb",
    color: "#64748b",
    fontSize: 11,
    fontWeight: 700,
  },
  expandBtn: {
    height: 30,
    borderRadius: 8,
    border: "1px solid #dbe3ef",
    background: "#fff",
    cursor: "pointer",
    color: "#2563eb",
    fontSize: 12,
    fontWeight: 800,
    textAlign: "center",
  },
  detailBox: {
    display: "flex",
    flexDirection: "column",
    gap: 10,
    padding: 12,
    borderRadius: 10,
    background: "#f8fafc",
    border: "1px solid #e5e7eb",
  },
  detailTitle: {
    fontSize: 12,
    fontWeight: 900,
    color: "#0f172a",
  },
  accountList: {
    display: "grid",
    gap: 8,
  },
  accRow: {
    background: "#fff",
    border: "1px solid #e5e7eb",
    borderRadius: 9,
    padding: 10,
    display: "flex",
    flexDirection: "column",
    gap: 7,
  },
  accTop: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 10,
  },
  accName: {
    fontSize: 12,
    fontWeight: 800,
    color: "#0f172a",
  },
  accStats: {
    display: "flex",
    gap: 12,
    flexWrap: "wrap",
    fontSize: 11,
    color: "#64748b",
  },
  smallPill: {
    display: "inline-flex",
    alignItems: "center",
    minHeight: 22,
    padding: "0 8px",
    borderRadius: 999,
    border: "1px solid #e2e8f0",
    background: "#f8fafc",
    color: "#475569",
    fontSize: 11,
    fontWeight: 800,
    whiteSpace: "nowrap",
  },
  historyHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 10,
    paddingTop: 4,
  },
  historyEmpty: {
    padding: 14,
    textAlign: "center",
    color: "#94a3b8",
    fontSize: 12,
    borderRadius: 8,
    background: "#fff",
    border: "1px dashed #cbd5e1",
  },
  historyList: {
    maxHeight: 260,
    overflowY: "auto",
    display: "flex",
    flexDirection: "column",
    gap: 6,
    paddingRight: 2,
  },
  historyItem: (failed) => ({
    display: "flex",
    gap: 10,
    alignItems: "flex-start",
    padding: "9px 10px",
    borderRadius: 8,
    background: "#fff",
    border: `1px solid ${failed ? "#fecaca" : "#d1fae5"}`,
  }),
  historyTime: {
    width: 132,
    flexShrink: 0,
    color: "#64748b",
    fontSize: 11,
    fontFamily: "monospace",
  },
  historyError: {
    color: "#dc2626",
    fontSize: 12,
    fontWeight: 700,
    overflowWrap: "anywhere",
  },
  historySuccess: {
    color: "#047857",
    fontSize: 12,
    fontWeight: 800,
  },
  historySub: {
    color: "#94a3b8",
    fontSize: 11,
    marginTop: 2,
  },
  confirmBox: {
    background: "#fef2f2",
    border: "1px solid #fecaca",
    borderRadius: 9,
    padding: "10px 12px",
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  infoCard: {
    background: "#fff",
    border: "1px solid #bfdbfe",
    borderRadius: 10,
    padding: "12px 14px",
  },
  warnCard: {
    background: "#fff",
    border: "1px solid #fecaca",
    borderRadius: 10,
    padding: "12px 14px",
  },
  infoText: {
    fontSize: 12,
    color: "#64748b",
    marginTop: 7,
    lineHeight: 1.5,
  },
  formSection: {
    display: "flex",
    flexDirection: "column",
    gap: 8,
    background: "#fff",
    border: "1px solid #e5e7eb",
    borderRadius: 10,
    padding: 12,
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: 900,
    letterSpacing: "0.04em",
    textTransform: "uppercase",
    color: "#64748b",
  },
  input: {
    padding: "9px 11px",
    borderRadius: 8,
    border: "1px solid #dbe3ef",
    background: "#fff",
    color: "#0f172a",
    fontSize: 13,
    outline: "none",
    width: "100%",
    boxSizing: "border-box",
  },
  scheduleGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(3, 1fr)",
    gap: 8,
  },
  scheduleTypeBtn: (active) => ({
    minHeight: 64,
    padding: "10px 8px",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    border: `1.5px solid ${active ? "#2563eb" : "#dbe3ef"}`,
    borderRadius: 10,
    cursor: "pointer",
    background: active ? "#eff6ff" : "#fff",
    color: active ? "#2563eb" : "#475569",
    fontSize: 12,
    fontWeight: 900,
  }),
  dateTime24Row: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    marginTop: 8,
  },
  time24Select: {
    height: 38,
    minWidth: 66,
    border: "1px solid #dbe3ef",
    borderRadius: 10,
    padding: "0 10px",
    background: "#fff",
    color: "#0f172a",
    fontSize: 13,
    fontWeight: 850,
    outline: "none",
  },
  time24Sep: {
    color: "#64748b",
    fontWeight: 900,
  },
  time24Hint: {
    color: "#64748b",
    fontSize: 12,
    fontWeight: 850,
  },
  schedulePreview: (tone) => ({
    marginTop: 8,
    padding: "9px 11px",
    borderRadius: 8,
    border: `1px solid ${tone === "danger" ? "#fecaca" : tone === "warn" ? "#fde68a" : "#bbf7d0"}`,
    background: tone === "danger" ? "#fef2f2" : tone === "warn" ? "#fffbeb" : "#f0fdf4",
    color: tone === "danger" ? "#b91c1c" : tone === "warn" ? "#92400e" : "#047857",
    display: "flex",
    alignItems: "center",
    gap: 8,
    fontSize: 12,
    fontWeight: 800,
    lineHeight: 1.45,
  }),
  previewDot: (tone) => ({
    width: 8,
    height: 8,
    borderRadius: "50%",
    flexShrink: 0,
    background: tone === "danger" ? "#ef4444" : tone === "warn" ? "#f59e0b" : "#10b981",
  }),
  assignHead: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 10,
  },
  assignActions: {
    display: "flex",
    alignItems: "center",
    gap: 8,
  },
  slotList: {
    display: "flex",
    flexDirection: "column",
    gap: 8,
  },
  slotCard: (hasMembers) => ({
    border: `1px solid ${hasMembers ? "#bfdbfe" : "#e5e7eb"}`,
    borderRadius: 10,
    overflow: "hidden",
    background: hasMembers ? "#eff6ff" : "#fff",
  }),
  slotHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "10px 12px",
    cursor: "pointer",
    userSelect: "none",
  },
  slotTitle: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    minWidth: 0,
  },
  slotControls: {
    display: "flex",
    gap: 7,
    alignItems: "center",
  },
  clearBtn: {
    height: 24,
    padding: "0 8px",
    borderRadius: 6,
    border: "1px solid #fecaca",
    background: "#fef2f2",
    color: "#dc2626",
    cursor: "pointer",
    fontSize: 11,
    fontWeight: 800,
  },
  slotBody: {
    borderTop: "1px solid #dbeafe",
    background: "#fff",
  },
  slotBodyHead: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "8px 12px",
    background: "#f8fafc",
    borderBottom: "1px solid #e5e7eb",
  },
  memberPickList: {
    maxHeight: 180,
    overflowY: "auto",
  },
  memberPickRow: (checked) => ({
    display: "flex",
    alignItems: "center",
    gap: 10,
    padding: "7px 12px",
    cursor: "pointer",
    background: checked ? "#eff6ff" : "#fff",
    borderBottom: "1px solid #f1f5f9",
  }),
  fakeCheck: (checked) => ({
    width: 17,
    height: 17,
    borderRadius: 5,
    flexShrink: 0,
    border: `1.5px solid ${checked ? "#2563eb" : "#cbd5e1"}`,
    background: checked ? "#2563eb" : "#fff",
    display: "grid",
    placeItems: "center",
    color: "#fff",
    fontSize: 10,
    fontWeight: 900,
  }),
  memberName: {
    fontSize: 12,
    color: "#0f172a",
    flex: 1,
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontWeight: 700,
  },
  memberRole: {
    fontSize: 10,
    color: "#64748b",
    whiteSpace: "nowrap",
  },
  noMember: {
    padding: 14,
    fontSize: 12,
    color: "#94a3b8",
    textAlign: "center",
  },
  emptySlot: {
    fontSize: 12,
    color: "#94a3b8",
    textAlign: "center",
    padding: 16,
    border: "1px dashed #cbd5e1",
    borderRadius: 9,
    background: "#f8fafc",
  },
  linkBtn: {
    background: "none",
    border: "none",
    cursor: "pointer",
    fontSize: 11,
    color: "#2563eb",
    padding: 0,
    fontWeight: 900,
  },
  footerActions: {
    display: "flex",
    gap: 8,
    paddingTop: 2,
  },
  btnPrimary: {
    minHeight: 36,
    padding: "0 18px",
    borderRadius: 8,
    border: "none",
    background: "#2563eb",
    color: "#fff",
    cursor: "pointer",
    fontSize: 13,
    fontWeight: 900,
    boxShadow: "0 8px 18px rgba(37,99,235,0.18)",
  },
  btnGhost: {
    minHeight: 34,
    padding: "0 14px",
    borderRadius: 8,
    border: "1px solid #dbe3ef",
    background: "#fff",
    color: "#475569",
    cursor: "pointer",
    fontSize: 13,
    fontWeight: 800,
  },
  btnDanger: {
    minHeight: 34,
    padding: "0 14px",
    borderRadius: 8,
    border: "none",
    background: "#dc2626",
    color: "#fff",
    cursor: "pointer",
    fontSize: 13,
    fontWeight: 900,
  },
};
