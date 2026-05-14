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
  const { batchConfig, members, selectedMembers, selectedAccountIds, accounts } = useStore();

  const [jobs, setJobs]           = useState([]);
  const [tab, setTab]             = useState("list");
  const [saving, setSaving]       = useState(false);
  const [confirmId, setConfirmId] = useState(null);
  const [expandedHistory, setExpandedHistory] = useState({});

  // ── Form state ──────────────────────────────────────────────────────────────
  const [form, setForm] = useState({
    name:          "Lịch tự động",
    scheduleType:  "interval",
    runAt:         "",
    intervalValue: 24,
    intervalUnit:  "hours",
    dailyTime:     "08:00",
  });

  // ── Per-account member assignment ──────────────────────────────────────────
  const [accountSlots, setAccountSlots] = useState([]);
  const [expandedSlot, setExpandedSlot] = useState(null);

  useEffect(() => {
    const ids = selectedAccountIds || [];
    setAccountSlots(
      ids.map((id) => ({
        accountId: id,
        memberIds: new Set(),
      }))
    );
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
        const next = new Set([...s.memberIds, ...unassigned]);
        return { ...s, memberIds: next };
      })
    );
  };

  const clearSlot = (accountId) => {
    setAccountSlots((prev) =>
      prev.map((s) =>
        s.accountId === accountId ? { ...s, memberIds: new Set() } : s
      )
    );
  };

  const distributeEvenly = () => {
    const allIds = selectedMembers;
    const n      = accountSlots.length;
    if (!n) return;
    const chunk  = Math.ceil(allIds.length / n);
    setAccountSlots((prev) =>
      prev.map((s, i) => ({
        ...s,
        memberIds: new Set(allIds.slice(i * chunk, (i + 1) * chunk)),
      }))
    );
  };

  // ── Fetch jobs ──────────────────────────────────────────────────────────────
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

  // ✅ Auto-refresh khi có job đang chạy (bù cho socket disconnect)
  useEffect(() => {
    const hasRunning = jobs.some((j) => j.status === "running" || j.status === "active");
    if (!hasRunning) return;
    const interval = setInterval(() => fetchJobs(), 4000);
    return () => clearInterval(interval);
  }, [jobs, fetchJobs]);

  const toggleHistory = (jobId) =>
    setExpandedHistory((prev) => ({ ...prev, [jobId]: !prev[jobId] }));

  // ── Create job ──────────────────────────────────────────────────────────────
  const handleCreate = async () => {
    if (!user?.uid) return alert("Bạn chưa đăng nhập");
    if (!accountSlots.length) return alert("Chưa có tài khoản nào. Vui lòng chọn tài khoản ở màn hình chính.");

    // ✅ Validate batchConfig — phải có ít nhất 1 action
    const { doAddFriend, doSendMessage, doSendImage } = batchConfig || {};
    if (!doAddFriend && !doSendMessage && !doSendImage) {
      return alert(
        "⚠️ Chưa bật hành động nào!\n\n" +
        "Vui lòng bật ít nhất một trong các hành động:\n" +
        "• Kết bạn\n• Nhắn tin\n• Gửi ảnh\n\n" +
        "ở màn hình chính trước khi tạo lịch."
      );
    }

    // ✅ Validate imageSources nếu chọn Gửi ảnh
    if (doSendImage && !batchConfig.imageSources?.length) {
      return alert("⚠️ Bạn đã bật Gửi ảnh nhưng chưa upload ảnh nào!\nVui lòng upload ảnh ở màn hình chính trước.");
    }

    // Kiểm tra mỗi slot phải có ít nhất 1 member
    const empty = accountSlots.find((s) => s.memberIds.size === 0);
    if (empty) {
      const acc = (accounts || []).find((a) => a.accountId === empty.accountId);
      const lbl = acc ? (acc.name || acc.phone || empty.accountId) : empty.accountId;
      return alert(`Tài khoản "${lbl}" chưa được gán thành viên nào!`);
    }

    setSaving(true);
    try {
      let runAt = form.runAt;
      if (runAt) runAt = form.runAt + ":00+07:00";

      const accountsPayload = accountSlots.map((s) => ({
        accountId: s.accountId,
        members:   members.filter((m) => s.memberIds.has(m.userId)),
      }));

      // ✅ Log để debug
      console.log("[SchedulerModal] accountsPayload:", JSON.stringify(
        accountsPayload.map(a => ({ accountId: a.accountId, membersCount: a.members.length }))
      ));
      console.log("[SchedulerModal] batchConfig:", JSON.stringify(batchConfig));

      const { data } = await axios.post(API, {
        uid: user.uid,
        ...form,
        runAt,
        accounts:    accountsPayload,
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

  const handlePause  = async (jobId) => { await axios.post(`${API}/${user.uid}/${jobId}/pause`);  fetchJobs(); };
  const handleResume = async (jobId) => { await axios.post(`${API}/${user.uid}/${jobId}/resume`); fetchJobs(); };

  const setF = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const getAccountLabel = (acc) => acc.name || acc.phone || acc.accountId || "Tài khoản";

  const totalAssigned = accountSlots.reduce((s, a) => s + a.memberIds.size, 0);
  const totalSelected = selectedMembers.length;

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

  // ── Tóm tắt batchConfig hiện tại ────────────────────────────────────────────
  const batchSummary = () => {
    const actions = [];
    if (batchConfig?.doAddFriend)   actions.push("🤝 Kết bạn");
    if (batchConfig?.doSendMessage) actions.push("💬 Nhắn tin");
    if (batchConfig?.doSendImage)   actions.push("🖼 Gửi ảnh");
    return actions.length > 0 ? actions.join(" · ") : null;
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
                <div style={{ fontSize: 36 }}>🕐</div>
                <div>Chưa có lịch nào. Nhấn "Tạo lịch mới" để bắt đầu.</div>
              </div>
            ) : (
              jobs.map((job) => {
                const s          = STATUS_LABEL[job.status] || STATUS_LABEL.active;
                const history    = job.history || [];
                const isExpanded = !!expandedHistory[job.id];
                const jobAccs    = getJobAccounts(job);

                return (
                  <div key={job.id} style={jobCard}>
                    <div style={jobTop}>
                      <div style={jobName}>{job.name}</div>
                      <span style={{ ...badge, background: s.color }}>{s.text}</span>
                    </div>

                    {/* ── Tiến độ từng acc ── */}
                    <div style={accProgressList}>
                      {jobAccs.map((accEntry) => {
                        const accInfo  = (accounts || []).find((a) => a.accountId === accEntry.accountId);
                        const accLabel = accInfo ? getAccountLabel(accInfo) : accEntry.accountId;
                        const total    = accEntry.members?.length || 0;
                        const offset   = accEntry.memberOffset || 0;
                        const pct      = total > 0 ? Math.min(100, Math.round((offset / total) * 100)) : 0;
                        const success  = accEntry.successCount || 0;
                        const fail     = accEntry.failCount    || 0;
                        const done     = accEntry.done         || false;

                        return (
                          <div key={accEntry.accountId} style={accProgressRow}>
                            <div style={accProgressTop}>
                              <span style={accProgressName}>📱 {accLabel}</span>
                              <span style={{ fontSize: 11, color: done ? "#10b981" : "#9ca3af" }}>
                                {done ? "✅ Xong" : `${offset}/${total}`}
                              </span>
                            </div>
                            <div style={progressBarBg}>
                              <div style={{ ...progressBarFill(pct), background: done ? "#10b981" : "#6366f1" }} />
                            </div>
                            <div style={accProgressStats}>
                              <span style={{ color: "#34d399" }}>✅ {success}</span>
                              <span style={{ color: "#f87171" }}>❌ {fail}</span>
                              <span style={{ color: "#9ca3af" }}>({total} người)</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Actions của job */}
                    {job.batchConfig && (
                      <div style={jobBatchBadges}>
                        {job.batchConfig.doAddFriend   && <span style={batchBadge("#3b82f6")}>🤝 Kết bạn</span>}
                        {job.batchConfig.doSendMessage && <span style={batchBadge("#8b5cf6")}>💬 Nhắn tin</span>}
                        {job.batchConfig.doSendImage   && <span style={batchBadge("#ec4899")}>🖼 Gửi ảnh</span>}
                      </div>
                    )}

                    <div style={jobMeta}>
                      <span>🔁 Đã chạy: {job.runCount || 0} lần</span>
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
                              <span style={historyTime}>🕐 {new Date(h.runAt).toLocaleString("vi-VN")}</span>
                              {h.error ? (
                                <span style={historyBadgeErr}>❌ Lỗi</span>
                              ) : (
                                <span style={historyBadgeOk}>✅ {h.successCount}/{h.total}</span>
                              )}
                            </div>
                            {!h.error && (
                              <div style={historyStats}>
                                <span style={{ color: "#34d399" }}>✅ {h.successCount}</span>
                                <span style={{ color: "#f87171" }}>❌ {h.failCount}</span>
                                <span style={{ color: "#9ca3af" }}>📊 {h.total}</span>
                              </div>
                            )}
                            {!h.error && h.perAccProgress?.length > 0 && (
                              <div style={historyAccList}>
                                {h.perAccProgress.map((ap) => {
                                  const accInfo  = (accounts || []).find((a) => a.accountId === ap.accountId);
                                  const accLabel = accInfo ? getAccountLabel(accInfo) : ap.accountId;
                                  return (
                                    <div key={ap.accountId} style={historyAccRow}>
                                      <span style={{ color: "#9ca3af" }}>📱 {accLabel}</span>
                                      <span style={{ color: "#34d399" }}>✅ {ap.successCount}</span>
                                      <span style={{ color: "#f87171" }}>❌ {ap.failCount}</span>
                                      <span style={{ color: "#6b7280" }}>{ap.progress}</span>
                                      {ap.done && <span style={{ color: "#10b981" }}>✓ Xong</span>}
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                            {h.error && <div style={historyErrorMsg}>{h.error}</div>}
                            {!h.error && h.errors?.length > 0 && (
                              <div style={historyErrorList}>
                                <div style={{ fontSize: 10, color: "#9ca3af", marginBottom: 4 }}>Chi tiết lỗi:</div>
                                {h.errors.map((e, i) => (
                                  <div key={i} style={historyErrorItem}>
                                    <span style={{ color: "#f87171" }}>• {e.name}</span>
                                    <span style={{ color: "#9ca3af", marginLeft: 6 }}>{e.error}</span>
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
                        <span style={{ fontSize: 13 }}>Xóa lịch "<b>{job.name}</b>"?</span>
                        <div style={{ display: "flex", gap: 8 }}>
                          <button style={btnGhost} onClick={() => setConfirmId(null)}>Hủy</button>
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

            {/* ✅ Hiển thị batchConfig hiện tại — cảnh báo nếu chưa có action */}
            {batchSummary() ? (
              <div style={{ ...infoBox, borderColor: "rgba(99,102,241,0.3)" }}>
                <div style={{ fontSize: 12, color: "#9ca3af", marginBottom: 2 }}>⚙️ Hành động sẽ thực hiện:</div>
                <div style={{ fontSize: 13, color: "#a5b4fc", fontWeight: 500 }}>{batchSummary()}</div>
                {batchConfig?.delayMin && (
                  <div style={{ fontSize: 11, color: "#6b7280", marginTop: 2 }}>
                    ⏱ Delay: {batchConfig.delayMin}–{batchConfig.delayMax}s · {batchConfig.skipLeaders ? "Bỏ qua trưởng/phó nhóm" : "Bao gồm tất cả"}
                  </div>
                )}
              </div>
            ) : (
              <div style={{ ...infoBox, borderColor: "rgba(239,68,68,0.4)", background: "rgba(239,68,68,0.06)" }}>
                <div style={{ fontSize: 13, color: "#f87171", fontWeight: 500 }}>
                  ⚠️ Chưa bật hành động nào!
                </div>
                <div style={{ fontSize: 11, color: "#9ca3af", marginTop: 2 }}>
                  Vui lòng bật Kết bạn / Nhắn tin / Gửi ảnh ở màn hình chính trước khi tạo lịch.
                </div>
              </div>
            )}

            {/* Tóm tắt members */}
            <div style={infoBox}>
              <div>
                👥 Thành viên đã chọn: <b>{totalSelected}</b>
                {totalAssigned > 0 && (
                  <span style={{ marginLeft: 8, color: totalAssigned === totalSelected ? "#10b981" : "#f59e0b" }}>
                    ({totalAssigned} đã gán{totalAssigned < totalSelected ? `, ${totalSelected - totalAssigned} chưa gán` : " ✓"})
                  </span>
                )}
              </div>
              <div style={{ fontSize: 11, color: "#6b7280", marginTop: 2 }}>
                Gán thành viên riêng cho từng tài khoản bên dưới
              </div>
            </div>

            {/* ── Gán thành viên theo từng acc ── */}
            <div style={field}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <label style={label}>📱 Phân công tài khoản & thành viên</label>
                {accountSlots.length > 1 && (
                  <button style={linkBtn} onClick={distributeEvenly} type="button">
                    ⚡ Chia đều
                  </button>
                )}
              </div>

              {accountSlots.length === 0 ? (
                <div style={emptySlot}>Chưa có tài khoản. Vui lòng chọn tài khoản ở màn hình chính.</div>
              ) : (
                accountSlots.map((slot) => {
                  const accInfo  = (accounts || []).find((a) => a.accountId === slot.accountId);
                  const accLabel = accInfo ? getAccountLabel(accInfo) : slot.accountId;
                  const isOpen   = expandedSlot === slot.accountId;
                  const count    = slot.memberIds.size;

                  const availableMembers = members.filter(
                    (m) => selectedMembers.includes(m.userId) &&
                           (slot.memberIds.has(m.userId) || !assignedMemberIds.has(m.userId))
                  );

                  return (
                    <div key={slot.accountId} style={slotCard(count > 0)}>
                      <div style={slotHeader} onClick={() => setExpandedSlot(isOpen ? null : slot.accountId)}>
                        <div style={slotHeaderLeft}>
                          <span style={slotDot(count > 0)} />
                          <span style={slotName}>{accLabel}</span>
                          <span style={slotCount(count > 0)}>
                            {count > 0 ? `${count} người` : "Chưa gán"}
                          </span>
                        </div>
                        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                          {count > 0 && (
                            <button
                              style={slotClearBtn}
                              onClick={(e) => { e.stopPropagation(); clearSlot(slot.accountId); }}
                              type="button"
                            >
                              ✕ Xóa
                            </button>
                          )}
                          <span style={{ fontSize: 10, color: "#6b7280" }}>{isOpen ? "▲" : "▼"}</span>
                        </div>
                      </div>

                      {isOpen && (
                        <div style={slotPickerBox}>
                          <div style={slotPickerHeader}>
                            <span style={{ fontSize: 11, color: "#9ca3af" }}>
                              {availableMembers.length} thành viên có thể chọn
                            </span>
                            <button style={acLinkBtn} onClick={() => assignAllToSlot(slot.accountId)} type="button">
                              Chọn tất cả chưa gán
                            </button>
                          </div>
                          <div style={slotPickerList}>
                            {availableMembers.length === 0 ? (
                              <div style={{ padding: "10px 12px", fontSize: 12, color: "#6b7280", textAlign: "center" }}>
                                Không còn thành viên nào chưa được gán
                              </div>
                            ) : (
                              availableMembers.map((m) => {
                                const checked = slot.memberIds.has(m.userId);
                                return (
                                  <label key={m.userId} style={slotMemberItem(checked)}>
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={() => toggleSlotMember(slot.accountId, m.userId)}
                                      style={{ display: "none" }}
                                    />
                                    <span style={acCheckbox(checked)}>
                                      {checked && <span style={{ fontSize: 9 }}>✓</span>}
                                    </span>
                                    <span style={{ fontSize: 12, color: "var(--text,#eee)", flex: 1 }}>
                                      {m.name || m.userId}
                                    </span>
                                    {m.role && (
                                      <span style={{ fontSize: 10, color: "#6b7280" }}>{m.role}</span>
                                    )}
                                  </label>
                                );
                              })
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {/* ── Tên lịch ── */}
            <div style={field}>
              <label style={label}>Tên lịch</label>
              <input style={input} value={form.name} onChange={(e) => setF("name", e.target.value)} placeholder="VD: Kết bạn nhóm A mỗi ngày" />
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
                      onChange={() => setF("scheduleType", opt.value)}
                      style={{ display: "none" }}
                    />
                    {opt.icon} {opt.text}
                  </label>
                ))}
              </div>
            </div>

            {form.scheduleType === "once" && (
              <div style={field}>
                <label style={label}>Thời điểm chạy</label>
                <input style={input} type="datetime-local" value={form.runAt} onChange={(e) => setF("runAt", e.target.value)} />
              </div>
            )}

            {form.scheduleType === "interval" && (
              <div style={field}>
                <label style={label}>Lặp lại sau mỗi</label>
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <input style={{ ...input, width: 80 }} type="number" min={1} value={form.intervalValue} onChange={(e) => setF("intervalValue", +e.target.value)} />
                  <select style={input} value={form.intervalUnit} onChange={(e) => setF("intervalUnit", e.target.value)}>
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
                <input style={{ ...input, width: 120 }} type="time" value={form.dailyTime} onChange={(e) => setF("dailyTime", e.target.value)} />
              </div>
            )}

            <div style={{ display: "flex", gap: 8, marginTop: 16 }}>
              <button style={btnGhost} onClick={() => setTab("list")}>← Quay lại</button>
              <button
                style={{ ...btnPrimary, opacity: !batchSummary() ? 0.5 : 1 }}
                onClick={handleCreate}
                disabled={saving}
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

// ── Base styles ────────────────────────────────────────────────────────────────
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
const linkBtn    = { background:"none",border:"none",cursor:"pointer",fontSize:11,color:"var(--primary,#6366f1)",padding:0 };

// ── Batch badges (trong job card) ──────────────────────────────────────────────
const jobBatchBadges = { display:"flex",gap:5,flexWrap:"wrap" };
const batchBadge     = (color) => ({ fontSize:10,padding:"2px 7px",borderRadius:10,background:`${color}22`,color,border:`1px solid ${color}44`,fontWeight:500 });

// ── Slot styles ────────────────────────────────────────────────────────────────
const slotCard       = (hasMembers) => ({ border:`1px solid ${hasMembers?"rgba(99,102,241,0.4)":"var(--border,#2e2e3e)"}`,borderRadius:8,overflow:"hidden",background:hasMembers?"rgba(99,102,241,0.04)":"transparent" });
const slotHeader     = { display:"flex",justifyContent:"space-between",alignItems:"center",padding:"9px 12px",cursor:"pointer",userSelect:"none" };
const slotHeaderLeft = { display:"flex",alignItems:"center",gap:8 };
const slotDot        = (active) => ({ width:8,height:8,borderRadius:"50%",background:active?"#6366f1":"#4b5563",flexShrink:0 });
const slotName       = { fontSize:13,fontWeight:500,color:"var(--text,#eee)" };
const slotCount      = (hasMembers) => ({ fontSize:11,padding:"1px 7px",borderRadius:10,background:hasMembers?"rgba(99,102,241,0.2)":"rgba(255,255,255,0.06)",color:hasMembers?"var(--primary,#6366f1)":"#6b7280" });
const slotClearBtn   = { background:"rgba(239,68,68,0.1)",border:"1px solid rgba(239,68,68,0.3)",borderRadius:4,padding:"2px 7px",fontSize:10,color:"#f87171",cursor:"pointer" };
const slotPickerBox  = { borderTop:"1px solid var(--border,#2e2e3e)" };
const slotPickerHeader = { display:"flex",justifyContent:"space-between",alignItems:"center",padding:"7px 12px",background:"rgba(0,0,0,0.15)",borderBottom:"1px solid var(--border,#2e2e3e)" };
const slotPickerList   = { maxHeight:180,overflowY:"auto" };
const slotMemberItem   = (checked) => ({ display:"flex",alignItems:"center",gap:8,padding:"6px 12px",cursor:"pointer",background:checked?"rgba(99,102,241,0.08)":"transparent" });
const emptySlot      = { fontSize:12,color:"#6b7280",textAlign:"center",padding:"12px",border:"1px dashed var(--border,#2e2e3e)",borderRadius:8 };

// ── Account progress styles ────────────────────────────────────────────────────
const accProgressList  = { display:"flex",flexDirection:"column",gap:6 };
const accProgressRow   = { display:"flex",flexDirection:"column",gap:3,background:"rgba(0,0,0,0.12)",borderRadius:6,padding:"7px 10px" };
const accProgressTop   = { display:"flex",justifyContent:"space-between",alignItems:"center" };
const accProgressName  = { fontSize:12,color:"var(--text,#eee)",fontWeight:500 };
const accProgressStats = { display:"flex",gap:10,fontSize:11 };
const progressBarBg    = { height:4,borderRadius:2,background:"rgba(255,255,255,0.08)",overflow:"hidden" };
const progressBarFill  = (pct) => ({ height:"100%",width:`${pct}%`,borderRadius:2,transition:"width 0.4s ease" });

// ── Checkbox styles ────────────────────────────────────────────────────────────
const acCheckbox = (checked) => ({ width:16,height:16,borderRadius:4,flexShrink:0,border:`1.5px solid ${checked?"var(--primary,#6366f1)":"#4b5563"}`,background:checked?"var(--primary,#6366f1)":"transparent",display:"flex",alignItems:"center",justifyContent:"center",color:"#fff",transition:"all 0.15s" });
const acLinkBtn  = { background:"none",border:"none",cursor:"pointer",fontSize:11,color:"var(--primary,#6366f1)",padding:0 };

// ── History styles ─────────────────────────────────────────────────────────────
const historyToggleBtn = { background:"rgba(99,102,241,0.08)",border:"1px solid rgba(99,102,241,0.2)",borderRadius:6,padding:"5px 10px",fontSize:11,color:"var(--primary,#6366f1)",cursor:"pointer",textAlign:"left",width:"100%" };
const historyBox       = { display:"flex",flexDirection:"column",gap:6,maxHeight:280,overflowY:"auto",paddingRight:2 };
const historyRow       = (isErr) => ({ background:isErr?"rgba(239,68,68,0.05)":"rgba(16,185,129,0.05)",border:`1px solid ${isErr?"rgba(239,68,68,0.2)":"rgba(16,185,129,0.2)"}`,borderRadius:6,padding:"8px 10px",display:"flex",flexDirection:"column",gap:4 });
const historyRowTop    = { display:"flex",justifyContent:"space-between",alignItems:"center" };
const historyTime      = { fontSize:11,color:"#9ca3af" };
const historyBadgeOk   = { fontSize:11,color:"#34d399",fontWeight:600 };
const historyBadgeErr  = { fontSize:11,color:"#f87171",fontWeight:600 };
const historyStats     = { display:"flex",gap:12,fontSize:11 };
const historyErrorMsg  = { fontSize:11,color:"#f87171",marginTop:2 };
const historyErrorList = { background:"rgba(0,0,0,0.15)",borderRadius:4,padding:"6px 8px",display:"flex",flexDirection:"column",gap:3 };
const historyErrorItem = { fontSize:10,display:"flex",flexWrap:"wrap" };
const historyAccList   = { display:"flex",flexDirection:"column",gap:3,background:"rgba(0,0,0,0.1)",borderRadius:4,padding:"6px 8px",marginTop:2 };
const historyAccRow    = { display:"flex",gap:10,fontSize:11,flexWrap:"wrap",alignItems:"center" };