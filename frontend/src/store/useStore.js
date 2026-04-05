import { create } from "zustand";
import axios from "axios";
import { io } from "socket.io-client";

const BACKEND_URL = "https://toolzalo.onrender.com";
const API = `${BACKEND_URL}/api`;
const socket = io(BACKEND_URL);

export const useStore = create((set, get) => {

  socket.on("account:added",   () => get().fetchAccounts());
  socket.on("account:removed", () => get().fetchAccounts());

  socket.on("account:upgraded", ({ accountId, info }) => {
    get().updateAccount(accountId, { ...info, status: "Live" });
  });

  socket.on("action:result", (result) => {
    if (result.userId) {
      let statusText;

      switch (result.action) {
        case "addFriend":
          statusText = result.status === "success"
            ? `[${result.accountName}]: Gửi kết bạn thành công`
            : `[${result.accountName}]: Lỗi kết bạn - ${result.message}`;
          break;

        case "sendImage":
          if (result.status === "success") {
            statusText = `[${result.accountName}]: Gửi ảnh thành công`;
          } else if (result.status === "partial") {
            statusText = `[${result.accountName}]: ${result.message}`;
          } else {
            statusText = `[${result.accountName}]: Lỗi gửi ảnh - ${result.message}`;
          }
          break;

        case "sendMessage":
          statusText = result.status === "success"
            ? `[${result.accountName}]: Nhắn tin thành công`
            : `[${result.accountName}]: Lỗi nhắn tin - ${result.message}`;
          break;

        default:
          statusText = result.status === "success"
            ? `[${result.accountName}]: Thành công`
            : `[${result.accountName}]: Lỗi - ${result.message}`;
      }

      get().updateMemberStatus(result.userId, statusText);
    }
    get().addLog(result);
  });

  socket.on("batch:done", ({ totalMembers }) => {
    set({ running: false });
    get().addLog({
      action: "system",
      status: "success",
      message: `✅ Hoàn thành! Đã xử lý ${totalMembers} thành viên.`,
      timestamp: new Date().toISOString(),
    });
  });

  return {
    // ── Accounts ─────────────────────────────────────────────────────────────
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

    updateMemberStatus: (userId, status) => {
      set((s) => ({
        members: s.members.map((m) =>
          m.userId === userId ? { ...m, status } : m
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

    // ── Running ───────────────────────────────────────────────────────────────
    running: false,

    runBatch: async () => {
      const { selectedAccountIds, members, selectedMembers, batchConfig } = get();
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
      set({ running: false });
      get().addLog({
        action: "system",
        status: "error",
        message: "Người dùng đã dừng.",
        timestamp: new Date().toISOString(),
      });
    },

    // ── Logs ──────────────────────────────────────────────────────────────────
    logs: [],

    addLog: (log) =>
      set((s) => ({ logs: [log, ...s.logs].slice(0, 500) })),
  };
});