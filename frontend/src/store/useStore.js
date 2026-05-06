// useStore.js
import { create } from "zustand";
import axios from "axios";
import { io } from "socket.io-client";
import {
  collection, getDocs, doc,
  setDoc, deleteDoc
} from "firebase/firestore";
import { db } from "../firebase";

const BACKEND_URL = "https://toolzalo.onrender.com";
const API         = `${BACKEND_URL}/api`;
const socket      = io(BACKEND_URL);
axios.defaults.withCredentials = true;

// Keepalive: ping mỗi 20s để Render không sleep
setInterval(() => {
  if (socket.connected) socket.emit("ping");
}, 20000);

/* ─────────────────────────────────────────────
   PENDING ACTIONS (flush helper)
   ───────────────────────────────────────────── */
const pendingActions = {};

const AUTH_KEYWORDS = [
  "session", "expired", "unauthorized", "cookie",
  "login", "token", "authenticate", "forbidden", "401", "403",
  "invalid", "hết hạn", "đăng nhập",
];

function flushMember(userId, store) {
  const entry = pendingActions[userId];
  if (!entry) return;
  clearTimeout(entry.timer);
  delete pendingActions[userId];

  const actions = entry.actions;
  const hasError   = actions.some(a => a.status === "error");
  const hasPartial = actions.some(a => a.status === "partial");
  const overallStatus = hasError ? "error" : hasPartial ? "partial" : "success";

  // ✅ Detect lỗi tài khoản cần đăng nhập lại
  actions.forEach(a => {
    if (a.status === "error") {
      const msg = (a.message || "").toLowerCase();
      const isAuthError = AUTH_KEYWORDS.some(k => msg.includes(k));
      if (isAuthError) {
        store.addToast({
          type: "error",
          message: `🔑 Tài khoản "${a.accountName}" hết phiên — vui lòng đăng nhập lại!`,
          duration: 8000,
        });
      }
    }
  });

  const actionLabel = {
    addFriend:   "🤝 Kết bạn",
    sendMessage: "💬 Nhắn tin",
    sendImages:  "🖼 Gửi ảnh",
  };
  const statusIcon = { success: "✓", partial: "⚠", error: "✗" };

  const label = actions
    .map(a => `${actionLabel[a.action] || a.action} ${statusIcon[a.status] || ""}`)
    .join(" · ");

  store.updateMemberStatus(userId, {
    status: overallStatus,
    label,
    accountName: actions[0]?.accountName,
  });

  // ✅ Bỏ tích member ngay sau khi xử lý xong
  store.deselectMember(userId);

  // ✅ Đếm số member đã xử lý ở frontend (không phụ thuộc vào backend)
  store.incrementProcessed();
}

/* ─────────────────────────────────────────────
   STORE
   ───────────────────────────────────────────── */
export const useStore = create((set, get) => {

  /* ── Socket events ── */
  socket.on("account:added",   () => get().fetchAccounts());
  socket.on("account:removed", () => get().fetchAccounts());

  socket.on("account:upgraded", ({ accountId, info }) => {
    get().updateAccount(accountId, { ...info, status: "Live" });
  });

  socket.on("connect",       () => get().addToast({ type: "success", message: "✅ Đã kết nối server" }));
  socket.on("disconnect",    () => get().addToast({ type: "error",   message: "❌ Mất kết nối server",       duration: 6000 }));
  socket.on("connect_error", () => get().addToast({ type: "error",   message: "❌ Không thể kết nối server", duration: 6000 }));

  socket.on("action:result", (result) => {
    if (result.userId) {
      if (!pendingActions[result.userId]) {
        pendingActions[result.userId] = { actions: [], timer: null };
      }
      pendingActions[result.userId].actions.push(result);
      clearTimeout(pendingActions[result.userId].timer);
      pendingActions[result.userId].timer = setTimeout(() => {
        flushMember(result.userId, get());
      }, 1500);
    }
    get().addLog(result);
  });

  socket.on("batch:done", ({ totalMembers }) => {
    const timer = get()._safetyTimer;
    if (timer) { clearTimeout(timer); set({ _safetyTimer: null }); }

    // Flush hết pending còn lại trước khi tính số
    Object.keys(pendingActions).forEach(userId => flushMember(userId, get()));

    // ✅ Dùng số đếm từ frontend, fallback về totalMembers từ backend
    const processed = get()._processedCount || totalMembers;

    set({ running: false, _processedCount: 0 });

    get().addToast({
      type: "success",
      message: `✅ Hoàn thành! Đã xử lý ${processed} thành viên.`,
      duration: 5000,
    });
    get().addLog({
      action:    "system",
      status:    "success",
      message:   `✅ Hoàn thành! Đã xử lý ${processed} thành viên.`,
      timestamp: new Date().toISOString(),
    });
  });

  return {

    /* ══════════════════════════════════════════
       TOAST
    ══════════════════════════════════════════ */
    toasts: [],

    addToast: ({ type = "info", message, duration = 4000 }) => {
      const id = Date.now() + Math.random();
      set((s) => ({ toasts: [...s.toasts, { id, type, message, duration }] }));
    },

    removeToast: (id) => {
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
    },

    /* ══════════════════════════════════════════
       ACCOUNTS
    ══════════════════════════════════════════ */
    accounts:           [],
    selectedAccountIds: [],
    _currentUid:        null,
    _safetyTimer:       null,
    _processedCount:    0,

    fetchAccounts: async (uid) => {
      const resolvedUid = uid ?? get()._currentUid;
      if (!resolvedUid) return;
      if (uid) set({ _currentUid: uid });
      try {
        const snap = await getDocs(
          collection(db, "users", resolvedUid, "accounts")
        );
        const accounts = snap.docs.map(d => ({ accountId: d.id, ...d.data() }));
        set({ accounts });
      } catch (err) {
        get().addToast({ type: "error", message: `❌ Lấy tài khoản thất bại: ${err.message}` });
      }
    },

    addAccount: async (uid, payload) => {
      if (!uid) {
        get().addToast({ type: "error", message: "❌ Chưa đăng nhập!" });
        return { success: false };
      }
      try {
        const { data } = await axios.post(`${API}/accounts/add`, payload);
        if (!data.success) {
          get().addToast({ type: "error", message: `❌ ${data.error || "Thêm tài khoản thất bại"}` });
          return data;
        }
        const account = data.account ?? payload;
        await setDoc(
          doc(db, "users", uid, "accounts", account.accountId),
          {
            name:   account.name   ?? "",
            phone:  account.phone  ?? "",
            avatar: account.avatar ?? "",
            status: account.status ?? "Live",
          }
        );
        await get().fetchAccounts(uid);
        get().addToast({ type: "success", message: "✅ Thêm tài khoản thành công!" });
        return data;
      } catch (err) {
        get().addToast({ type: "error", message: `❌ Lỗi kết nối: ${err.message}` });
        return { success: false, error: err.message };
      }
    },

    removeAccount: async (accountId) => {
      const uid = get()._currentUid;
      try {
        await axios.delete(`${API}/accounts/${accountId}`);
        if (uid) {
          await deleteDoc(doc(db, "users", uid, "accounts", accountId));
        }
        set((s) => ({
          accounts:           s.accounts.filter(a => a.accountId !== accountId),
          selectedAccountIds: s.selectedAccountIds.filter(id => id !== accountId),
        }));
        get().addToast({ type: "success", message: "✅ Đã xóa tài khoản" });
      } catch (err) {
        get().addToast({ type: "error", message: `❌ Xóa tài khoản thất bại: ${err.message}` });
      }
    },

    updateAccount: (accountId, patch) => {
      set((s) => ({
        accounts: s.accounts.map(a =>
          a.accountId === accountId ? { ...a, ...patch } : a
        ),
      }));
      const uid = get()._currentUid;
      if (uid) {
        setDoc(
          doc(db, "users", uid, "accounts", accountId),
          patch,
          { merge: true }
        ).catch(console.error);
      }
    },

    setAccounts:           (accounts)           => set({ accounts }),
    setSelectedAccountIds: (selectedAccountIds) => set({ selectedAccountIds }),

    toggleSelectAccount: (accountId) => {
      set((s) => ({
        selectedAccountIds: s.selectedAccountIds.includes(accountId)
          ? s.selectedAccountIds.filter(id => id !== accountId)
          : [...s.selectedAccountIds, accountId],
      }));
    },

    /* ══════════════════════════════════════════
       GROUP MEMBERS
    ══════════════════════════════════════════ */
    groupLink:       "",
    members:         [],
    selectedMembers: [],
    loadingMembers:  false,

    setGroupLink: (v) => set({ groupLink: v }),

    fetchMembers: async () => {
      const { selectedAccountIds, groupLink } = get();
      if (!selectedAccountIds.length) {
        get().addToast({ type: "warning", message: "⚠️ Vui lòng chọn tài khoản trước!" });
        return;
      }
      if (!groupLink) {
        get().addToast({ type: "warning", message: "⚠️ Vui lòng nhập link nhóm!" });
        return;
      }
      set({ loadingMembers: true, members: [], selectedMembers: [] });
      try {
        const { data } = await axios.post(`${API}/groups/members`, {
          accountId: selectedAccountIds[0],
          groupLink,
        });
        if (data.success) {
          set({ members: data.members });
          get().addToast({ type: "success", message: `✅ Quét được ${data.members.length} thành viên` });
        } else {
          get().addToast({ type: "error", message: `❌ ${data.error || "Quét thành viên thất bại"}` });
        }
      } catch (err) {
        get().addToast({ type: "error", message: `❌ Lỗi quét nhóm: ${err.message}` });
      } finally {
        set({ loadingMembers: false });
      }
    },

    toggleSelectMember: (userId) => {
      set((s) => ({
        selectedMembers: s.selectedMembers.includes(userId)
          ? s.selectedMembers.filter(id => id !== userId)
          : [...s.selectedMembers, userId],
      }));
    },

    // ✅ Bỏ tích 1 member
    deselectMember: (userId) => {
      set((s) => ({
        selectedMembers: s.selectedMembers.filter(id => id !== userId),
      }));
    },

    // ✅ Đếm số member đã xử lý xong ở frontend
    incrementProcessed: () => {
      set((s) => ({ _processedCount: s._processedCount + 1 }));
    },

    toggleSelectAllMembers: () => {
      const { members, selectedMembers } = get();
      const allIds = members.map(m => m.userId);
      set({
        selectedMembers: selectedMembers.length === allIds.length ? [] : allIds,
      });
    },

    selectMemberRange: (userIds) => {
      set((s) => ({
        selectedMembers: [...new Set([...s.selectedMembers, ...userIds])],
      }));
    },

    clearMemberRange: (userIds) => {
      set((s) => ({
        selectedMembers: s.selectedMembers.filter(id => !userIds.includes(id)),
      }));
    },

    updateMemberStatus: (userId, statusObj) => {
      set((s) => ({
        members: s.members.map(m =>
          m.userId === userId ? { ...m, statusObj } : m
        ),
      }));
    },

    /* ══════════════════════════════════════════
       BATCH CONFIG
    ══════════════════════════════════════════ */
    batchConfig: {
      doAddFriend:   true,
      doSendMessage: false,
      doSendImage:   false,
      skipLeaders:   true,
      friendMsg:     "Xin chào {name}, mình muốn kết bạn!",
      messageText:   "Xin chào {name}, mình muốn kết nối với bạn!",
      delayMin:      3,
      delayMax:      8,
      interval2Loop: 5,
      maxLoops:      1,
    },

    setBatchConfig: (patch) =>
      set((s) => ({ batchConfig: { ...s.batchConfig, ...patch } })),

    saveBatchConfig: async (uid, config) => {
      if (!uid) {
        get().addToast({ type: "error", message: "❌ Chưa đăng nhập!" });
        throw new Error("Chưa đăng nhập");
      }
      try {
        const { data } = await axios.post(`${API}/users/${uid}/batch-config`, config);
        if (!data.success) throw new Error(data.error || "Lưu thất bại");
        get().addToast({ type: "success", message: "✅ Đã lưu cấu hình!" });
      } catch (err) {
        get().addToast({ type: "error", message: `❌ Lưu cấu hình thất bại: ${err.message}` });
        throw err;
      }
    },

    loadBatchConfig: async (uid) => {
      if (!uid) return;
      try {
        const { data } = await axios.get(`${API}/users/${uid}/batch-config`);
        if (data.success && data.config) {
          set((s) => ({ batchConfig: { ...s.batchConfig, ...data.config } }));
        }
      } catch (err) {
        console.error("[loadBatchConfig] Lỗi:", err.message);
      }
    },

    /* ══════════════════════════════════════════
       BATCH RUN / STOP
    ══════════════════════════════════════════ */
    running: false,

    runBatch: async () => {
      const { selectedAccountIds, members, selectedMembers, batchConfig } = get();

      if (get().running) {
        get().addToast({ type: "warning", message: "⚠️ Đang chạy rồi, vui lòng chờ!" });
        return;
      }
      if (!selectedAccountIds.length) {
        get().addToast({ type: "warning", message: "⚠️ Vui lòng chọn ít nhất một tài khoản!" });
        return;
      }
      if (!selectedMembers.length) {
        get().addToast({ type: "warning", message: "⚠️ Vui lòng chọn ít nhất một thành viên!" });
        return;
      }
      if (!batchConfig.doAddFriend && !batchConfig.doSendMessage && !batchConfig.doSendImage) {
        get().addToast({ type: "warning", message: "⚠️ Vui lòng chọn ít nhất một hành động!" });
        return;
      }
      if (batchConfig.doSendImage && !batchConfig.imageSources?.length) {
        get().addToast({ type: "warning", message: "⚠️ Vui lòng upload ảnh trước khi gửi!" });
        return;
      }

      let targets = members.filter(m => selectedMembers.includes(m.userId));
      if (batchConfig.skipLeaders) {
        targets = targets.filter(
          m => m.role !== "Trưởng nhóm" && m.role !== "Phó nhóm"
        );
      }
      if (!targets.length) {
        get().addToast({ type: "warning", message: "⚠️ Không có thành viên nào để xử lý!" });
        return;
      }

      // ✅ Reset bộ đếm frontend trước khi chạy
      set({ running: true, _processedCount: 0 });
      get().addToast({ type: "info", message: `🚀 Bắt đầu xử lý ${targets.length} thành viên...`, duration: 3000 });

      const safetyTimer = setTimeout(() => {
        if (get().running) {
          set({ running: false, _safetyTimer: null, _processedCount: 0 });
          get().addToast({ type: "warning", message: "⚠️ Timeout: batch đã chạy quá 15 phút, tự dừng." });
        }
      }, 15 * 60 * 1000);
      set({ _safetyTimer: safetyTimer });

      try {
        await axios.post(`${API}/messages/batch`, {
          accountIds: selectedAccountIds,
          members:    targets,
          ...batchConfig,
        });
      } catch (err) {
        clearTimeout(safetyTimer);
        set({ running: false, _safetyTimer: null, _processedCount: 0 });
        get().addToast({ type: "error", message: `❌ Lỗi: ${err.message}` });
        get().addLog({
          action:    "system",
          status:    "error",
          message:   `Lỗi: ${err.message}`,
          timestamp: new Date().toISOString(),
        });
      }
    },

    stopBatch: () => {
      const timer = get()._safetyTimer;
      if (timer) { clearTimeout(timer); set({ _safetyTimer: null }); }

      Object.keys(pendingActions).forEach(userId => flushMember(userId, get()));
      socket.emit("batch:stop");
      set({ running: false, _processedCount: 0 });
      get().addToast({ type: "warning", message: "🛑 Đã dừng tiến trình!" });
      get().addLog({
        action:    "system",
        status:    "error",
        message:   "🛑 Người dùng đã dừng.",
        timestamp: new Date().toISOString(),
      });
    },

    /* ══════════════════════════════════════════
       LOGS
    ══════════════════════════════════════════ */
    logs: [],

    addLog: (log) =>
      set((s) => ({ logs: [log, ...s.logs].slice(0, 500) })),
  };
});
