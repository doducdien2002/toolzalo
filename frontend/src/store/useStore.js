import { create } from "zustand";
import axios from "axios";
import { io } from "socket.io-client";

const BACKEND_URL = "https://toolzalo.onrender.com";
const API = `${BACKEND_URL}/api`;
const socket = io(BACKEND_URL);

// Buffer gom action theo userId, xử lý ngoài store
const pendingActions = {}; // { userId: { actions: [], timer } }

function flushMember(userId, store) {
  const entry = pendingActions[userId];
  if (!entry) return;
  clearTimeout(entry.timer);
  delete pendingActions[userId];

  const actions = entry.actions;
  const hasError   = actions.some(a => a.status === "error");
  const hasPartial = actions.some(a => a.status === "partial");
  const overallStatus = hasError ? "error" : hasPartial ? "partial" : "success";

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
}

export const useStore = create((set, get) => {

  socket.on("account:added",   () => get().fetchAccounts());
  socket.on("account:removed", () => get().fetchAccounts());

  socket.on("account:upgraded", ({ accountId, info }) => {
    get().updateAccount(accountId, { ...info, status: "Live" });
  });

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
    Object.keys(pendingActions).forEach(userId => flushMember(userId, get()));
    set({ running: false });
    get().addLog({
      action: "system",
      status: "success",
      message: `✅ Hoàn thành! Đã xử lý ${totalMembers} thành viên.`,
      timestamp: new Date().toISOString(),
    });
  });

  return {
    // ── Accounts ──────────────────────────────────────────────────────────────
    accounts: [],
    selectedAccountIds: [],

    fetchAccounts: async () => {
      try {
        const { data } = await axios.get(`${API}/accounts`);
        if (data.success) set({ accounts: data.accounts });
      } catch (err) {
        console.error("fetchAccounts error:", err.message);
      }
    },

    updateAccount: (accountId, patch) => {
      set((s) => ({
        accounts: s.accounts.map((a) =>
          a.accountId === accountId ? { ...a, ...patch } : a
        ),
      }));
    },

    addAccount: async (payload) => {
      const { data } = await axios.post(`${API}/accounts/add`, payload);
      if (data.success) await get().fetchAccounts();
      return data;
    },

    removeAccount: async (accountId) => {
      await axios.delete(`${API}/accounts/${accountId}`);
      await get().fetchAccounts();
    },

    toggleSelectAccount: (accountId) => {
      set((s) => ({
        selectedAccountIds: s.selectedAccountIds.includes(accountId)
          ? s.selectedAccountIds.filter((id) => id !== accountId)
          : [...s.selectedAccountIds, accountId],
      }));
    },

    // ── Group Members ─────────────────────────────────────────────────────────
    groupLink: "",
    members: [],
    selectedMembers: [],
    loadingMembers: false,

    setGroupLink: (v) => set({ groupLink: v }),

    fetchMembers: async () => {
      const { selectedAccountIds, groupLink } = get();
      if (!selectedAccountIds.length || !groupLink) return;
      set({ loadingMembers: true, members: [], selectedMembers: [] });
      try {
        const { data } = await axios.post(`${API}/groups/members`, {
          accountId: selectedAccountIds[0],
          groupLink,
        });
        if (data.success) set({ members: data.members });
      } catch (err) {
        console.error("fetchMembers error:", err.message);
      } finally {
        set({ loadingMembers: false });
      }
    },

    toggleSelectMember: (userId) => {
      set((s) => ({
        selectedMembers: s.selectedMembers.includes(userId)
          ? s.selectedMembers.filter((id) => id !== userId)
          : [...s.selectedMembers, userId],
      }));
    },

    toggleSelectAllMembers: () => {
      const { members, selectedMembers } = get();
      const allIds = members.map((m) => m.userId);
      set({
        selectedMembers: selectedMembers.length === allIds.length ? [] : allIds,
      });
    },

    updateMemberStatus: (userId, statusObj) => {
      set((s) => ({
        members: s.members.map((m) =>
          m.userId === userId ? { ...m, statusObj } : m
        ),
      }));
    },

    // ── Batch config ──────────────────────────────────────────────────────────
    batchConfig: {
      doAddFriend: true,
      doSendMessage: false,
      doSendImage: false,
      skipLeaders: true,
      friendMsg: "Xin chào {name}, mình muốn kết bạn!",
      messageText: "Xin chào {name}, mình muốn kết nối với bạn!",
      delayMin: 3,
      delayMax: 8,
      interval2Loop: 5,
      maxLoops: 1,
    },

    setBatchConfig: (patch) =>
      set((s) => ({ batchConfig: { ...s.batchConfig, ...patch } })),

    // ✅ Lưu config lên server theo Firebase UID
    saveBatchConfig: async (uid, config) => {
      if (!uid) throw new Error("Chưa đăng nhập");
      const { data } = await axios.post(`${API}/users/${uid}/batch-config`, config);
      if (!data.success) throw new Error(data.error || "Lưu thất bại");
    },

    // ✅ Load config từ server theo Firebase UID — gọi sau khi user đăng nhập
    loadBatchConfig: async (uid) => {
      if (!uid) return;
      try {
        const { data } = await axios.get(`${API}/users/${uid}/batch-config`);
        if (data.success && data.config) {
          // Merge với default để không mất field mới nếu có
          set((s) => ({
            batchConfig: { ...s.batchConfig, ...data.config },
          }));
          console.log("[loadBatchConfig] ✅ Đã load config cho uid:", uid);
        }
      } catch (err) {
        console.error("[loadBatchConfig] Lỗi:", err.message);
      }
    },

    // ── Running ───────────────────────────────────────────────────────────────
    running: false,

    runBatch: async () => {
      const { selectedAccountIds, members, selectedMembers, batchConfig } = get();

      if (get().running) {
        console.warn("[runBatch] Đang chạy rồi, bỏ qua...");
        return;
      }

      let targets = members.filter((m) => selectedMembers.includes(m.userId));
      if (batchConfig.skipLeaders) {
        targets = targets.filter(
          (m) => m.role !== "Trưởng nhóm" && m.role !== "Phó nhóm"
        );
      }
      if (!targets.length || !selectedAccountIds.length) return;

      set({ running: true });

      try {
        await axios.post(`${API}/messages/batch`, {
          accountIds: selectedAccountIds,
          members: targets,
          ...batchConfig,
        });
      } catch (err) {
        set({ running: false });
        get().addLog({
          action: "system",
          status: "error",
          message: `Lỗi: ${err.message}`,
          timestamp: new Date().toISOString(),
        });
      }
    },

    stopBatch: () => {
      Object.keys(pendingActions).forEach(userId => flushMember(userId, get()));
      socket.emit("batch:stop");
      set({ running: false });
      get().addLog({
        action: "system",
        status: "error",
        message: "🛑 Người dùng đã dừng.",
        timestamp: new Date().toISOString(),
      });
    },

    // ── Logs ──────────────────────────────────────────────────────────────────
    logs: [],

    addLog: (log) =>
      set((s) => ({ logs: [log, ...s.logs].slice(0, 500) })),
  };
});