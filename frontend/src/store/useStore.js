// useStore.js
import { create } from "zustand";
import axios from "axios";
import { io } from "socket.io-client";
import {
  collection, getDocs, doc,
  setDoc, deleteDoc, getDoc,
} from "firebase/firestore";
import { db } from "../firebase";

const BACKEND_URL = "https://toolzalo.onrender.com";
const API         = `${BACKEND_URL}/api`;
const socket      = io(BACKEND_URL);
axios.defaults.withCredentials = true;

setInterval(() => {
  if (socket.connected) socket.emit("ping");
}, 20000);

const AUTH_KEYWORDS = [
  "session", "expired", "unauthorized", "cookie",
  "login", "token", "authenticate", "forbidden", "401", "403",
  "invalid", "hết hạn", "đăng nhập",
];

const ACTION_LABEL = {
  addFriend:   "➕ Kết bạn",
  sendMessage: "💬 Nhắn tin",
  sendImage:   "📩 Gửi ảnh",
};

// ── Helper: groupLink → Firestore-safe key ────────────────────────────────────
function groupLinkToKey(link) {
  return (link || "unknown").replace(/https?:\/\//g, "").replace(/[^a-zA-Z0-9]/g, "_");
}

// ── Load sentLog từ Firestore → { ids: Set, details: { [userId]: {...} } } ────
// Frontend CHỈ ĐỌC — backend lo việc ghi (đảm bảo đồng bộ đa tài khoản)
async function loadSentFromFirestore(uid, groupLink) {
  if (!uid || !groupLink) return { ids: new Set(), details: {} };
  try {
    const key  = groupLinkToKey(groupLink);
    const ref  = doc(db, "users", uid, "sentLog", key);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data    = snap.data();
      const ids     = new Set(data.userIds || []);
      const details = data.users || {};
      return { ids, details };
    }
  } catch (err) {
    console.error("[loadSentFromFirestore] lỗi:", err.message);
  }
  return { ids: new Set(), details: {} };
}

// ── Xử lý 1 event action:result ──────────────────────────────────────────────
// Frontend CHỈ cập nhật store local, KHÔNG ghi Firestore
// (backend đã ghi rồi, tránh double-write)
function handleActionResult(result, store) {
  const { userId, accountName, status, actions = [] } = result;
  if (!userId) return;

  actions.forEach(a => {
    if (!a.success) {
      const msg = (a.message || "").toLowerCase();
      const isAuthError = AUTH_KEYWORDS.some(k => msg.includes(k));
      if (isAuthError) {
        store.addToast({
          type:     "error",
          message:  `🔑 Tài khoản "${accountName}" hết phiên — vui lòng đăng nhập lại!`,
          duration: 8000,
        });
      }
    }
  });

  const badges = actions.map(a => ({
    action:  a.action,
    label:   ACTION_LABEL[a.action] || a.action,
    success: a.success,
    message: a.message || (a.success ? "Thành công" : "Thất bại"),
    icon:    a.success ? "✓" : "✗",
  }));

  store.updateMemberStatus(userId, { status, badges, accountName });
  store.deselectMember(userId);
  store.incrementProcessed();

  // ✅ Chỉ cập nhật store local — KHÔNG gọi saveSentToFirestore nữa
  // Backend đã ghi Firestore sau mỗi action thành công
  const hasSuccess = actions.some(a => a.success);
  if (hasSuccess) {
    const successBadges = badges.filter(b => b.success);
    store.addSentUserIds([userId]);
    store.setSentDetails(userId, { badges: successBadges, accountName });
  }
}

// ── localStorage helpers ──────────────────────────────────────────────────────
function loadGroupLinks() {
  try {
    const saved = localStorage.getItem("groupLinks");
    return saved ? JSON.parse(saved) : [];
  } catch {
    return [];
  }
}

function saveGroupLinks(links) {
  try {
    localStorage.setItem("groupLinks", JSON.stringify(links));
  } catch {}
}
// ─────────────────────────────────────────────────────────────────────────────

export const useStore = create((set, get) => {

  socket.on("account:added",   () => get().fetchAccounts());
  socket.on("account:removed", () => get().fetchAccounts());

  socket.on("account:upgraded", ({ accountId, info }) => {
    get().updateAccount(accountId, { ...info, status: "Live" });
  });

  socket.on("connect",       () => get().addToast({ type: "success", message: " Đã kết nối server" }));
  socket.on("disconnect",    () => get().addToast({ type: "error",   message: " Mất kết nối server",       duration: 6000 }));
  socket.on("connect_error", () => get().addToast({ type: "error",   message: " Không thể kết nối server", duration: 6000 }));

  socket.on("action:result", (result) => {
    if (result.actions && Array.isArray(result.actions)) {
      handleActionResult(result, get());
    } else if (result.userId) {
      handleActionResult({
        ...result,
        status:  result.status || (result.success ? "success" : "error"),
        actions: [{
          action:  result.action,
          success: result.success ?? result.status === "success",
          message: result.message,
        }],
      }, get());
    }
    get().addLog(result);
  });

  // ✅ Scheduler done → chỉ cập nhật store local
  socket.on("scheduler:done", (data) => {
    if (data.sentUserIds?.length) {
      set(s => ({ sentUserIds: new Set([...s.sentUserIds, ...data.sentUserIds]) }));
    }
    get().addToast({
      type:    "success",
      message: `✅ Lịch "${data.name}" chạy xong: ${data.successCount || 0} thành công`,
      duration: 5000,
    });
  });

  socket.on("scheduler:error", (data) => {
    get().addToast({
      type:    "error",
      message: `❌ Lịch "${data.name}" lỗi: ${data.error}`,
      duration: 6000,
    });
  });

  socket.on("batch:done", ({ totalMembers }) => {
    const keepAlive = get()._keepAlive;
    if (keepAlive) { clearInterval(keepAlive); set({ _keepAlive: null }); }

    const timer = get()._safetyTimer;
    if (timer) { clearTimeout(timer); set({ _safetyTimer: null }); }

    const processed = get()._processedCount;

    setTimeout(() => {
      set({ running: false, _processedCount: 0 });

      const isIncomplete = totalMembers > 0 && processed < totalMembers;

      get().addToast({
        type:    isIncomplete ? "warning" : "success",
        message: isIncomplete
          ? `⚠️ Chỉ xử lý được ${processed}/${totalMembers} thành viên — server có thể bị gián đoạn, hãy chạy lại!`
          : `✅ Hoàn thành! Đã xử lý ${processed} thành viên.`,
        duration: isIncomplete ? 8000 : 5000,
      });

      get().addLog({
        action:    "system",
        status:    isIncomplete ? "partial" : "success",
        message:   isIncomplete
          ? `⚠️ Hoàn thành một phần: ${processed}/${totalMembers} thành viên.`
          : `✅ Hoàn thành! Đã xử lý ${processed} thành viên.`,
        timestamp: new Date().toISOString(),
      });
    }, 500);
  });

  // ── Đọc groupLinks từ localStorage khi khởi tạo store ────────────────────
  const _initLinks = loadGroupLinks();

  return {

    // ── Toast system ──────────────────────────────────────────────────────────
    toasts: [],

    addToast: ({ type = "info", message, duration = 4000 }) => {
      const id = Date.now() + Math.random();
      set((s) => {
        const next = [...s.toasts, { id, type, message, duration }];
        return { toasts: next.slice(-5) };
      });
    },

    removeToast: (id) => {
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
    },

    clearAllToasts: () => {
      set({ toasts: [] });
    },

    // ── Sent tracking ─────────────────────────────────────────────────────────
    sentUserIds: new Set(),
    sentDetails: {},

    addSentUserIds: (ids) => {
      set(s => ({ sentUserIds: new Set([...s.sentUserIds, ...ids]) }));
    },

    setSentDetails: (userId, detail) => {
      set(s => ({
        sentDetails: { ...s.sentDetails, [userId]: detail },
      }));
    },

    // ─────────────────────────────────────────────────────────────────────────

    accounts:           [],
    selectedAccountIds: [],
    _currentUid:        null,
    _safetyTimer:       null,
    _keepAlive:         null,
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

    // ── Group links (persist localStorage) ───────────────────────────────────
    groupLink:  _initLinks[0] || "",
    groupLinks: _initLinks,

    setGroupLink: (v) => set({ groupLink: v }),

    setGroupLinks: (links) => {
      saveGroupLinks(links);
      set({ groupLinks: links, groupLink: links[0] || "" });
    },
    // ─────────────────────────────────────────────────────────────────────────

    members:         [],
    selectedMembers: [],
    loadingMembers:  false,

    fetchMembers: async (links) => {
      const { selectedAccountIds, groupLink, groupLinks: storedLinks, _currentUid } = get();

      const allLinks = (links && links.length > 0)
        ? links
        : (storedLinks && storedLinks.length > 0)
          ? storedLinks
          : (groupLink ? [groupLink] : []);

      if (!selectedAccountIds.length) {
        get().addToast({ type: "warning", message: "⚠️ Vui lòng chọn tài khoản trước!" });
        return;
      }
      if (!allLinks.length) {
        get().addToast({ type: "warning", message: "⚠️ Vui lòng nhập link nhóm!" });
        return;
      }

      set({
        loadingMembers: true,
        members:        [],
        selectedMembers:[],
        sentUserIds:    new Set(),
        sentDetails:    {},
      });

      get().clearAllToasts();

      try {
        let allMembers = [];
        const errors   = [];
        const successes = [];

        for (const link of allLinks) {
          try {
            const { data } = await axios.post(`${API}/groups/members`, {
              accountId: selectedAccountIds[0],
              groupLink: link,
            });
            if (data.success) {
              const membersWithSource = data.members.map(m => ({
                ...m,
                _groupLink: link,
              }));
              allMembers = [...allMembers, ...membersWithSource];
              successes.push({ link, count: data.members.length });
            } else {
              errors.push(`${link.split("/").pop()}: ${data.error || "Quét thất bại"}`);
            }
          } catch (err) {
            errors.push(`${link.split("/").pop()}: ${err.message}`);
          }
        }

        if (errors.length) {
          get().addToast({
            type:    "error",
            message: `❌ ${errors.length} nhóm lỗi:\n${errors.slice(0, 3).join("\n")}${errors.length > 3 ? `\n...+${errors.length - 3} nữa` : ""}`,
            duration: 6000,
          });
        }

        if (!allMembers.length) {
          get().addToast({ type: "warning", message: "⚠️ Không quét được thành viên nào!" });
          return;
        }

        const deduped   = [...new Map(allMembers.map(m => [m.userId, m])).values()];
        const reindexed = deduped.map((m, i) => ({ ...m, stt: i + 1 }));

        set({ members: reindexed });

        get().addToast({
          type:    "success",
          message: allLinks.length > 1
            ? `✅ Tổng: ${reindexed.length} thành viên từ ${successes.length}/${allLinks.length} nhóm`
            : `✅ Quét xong: ${reindexed.length} thành viên`,
          duration: 4000,
        });

        // ✅ Load sentLog từ Firestore — đọc data backend đã ghi (đồng bộ đa acc)
        let mergedIds     = new Set();
        let mergedDetails = {};
        for (const link of allLinks) {
          const { ids, details } = await loadSentFromFirestore(_currentUid, link);
          ids.forEach(id => mergedIds.add(id));
          mergedDetails = { ...mergedDetails, ...details };
        }
        if (mergedIds.size > 0) {
          set({ sentUserIds: mergedIds, sentDetails: mergedDetails });
          get().addToast({
            type:    "info",
            message: `📬 ${mergedIds.size} thành viên đã được nhắn tin trước đó`,
            duration: 4000,
          });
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

    deselectMember: (userId) => {
      set((s) => ({
        selectedMembers: s.selectedMembers.filter(id => id !== userId),
      }));
    },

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

    running: false,

    runBatch: async () => {
      const { selectedAccountIds, members, selectedMembers, batchConfig, _currentUid, groupLink } = get();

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

      get().addToast({ type: "info", message: "⏳ Đang chờ server khởi động & restore tài khoản...", duration: 10000 });

      let serverReady = false;
      for (let i = 0; i < 40; i++) {
        try {
          const { data } = await axios.get(`${API}/health`, { timeout: 5000 });
          if (data.ready && data.accounts > 0) { serverReady = true; break; }
        } catch (err) {
          console.warn(`[runBatch] Poll ${i + 1}/40 lỗi:`, err.message);
        }
        await new Promise(r => setTimeout(r, 2000));
      }

      if (!serverReady) {
        get().addToast({
          type:     "error",
          message:  "❌ Server chưa sẵn sàng sau 80s — kiểm tra lại tài khoản hoặc thử lại!",
          duration: 8000,
        });
        return;
      }

      get().addToast({ type: "success", message: "✅ Server sẵn sàng, đang bắt đầu...", duration: 3000 });

      set({ running: true, _processedCount: 0 });
      get().addToast({ type: "info", message: `🚀 Bắt đầu xử lý ${targets.length} thành viên...`, duration: 3000 });

      const keepAlive = setInterval(async () => {
        if (!get().running) { clearInterval(keepAlive); return; }
        try { await axios.get(`${API}/health`, { timeout: 5000 }); } catch (_) {}
      }, 25000);
      set({ _keepAlive: keepAlive });

      const safetyTimer = setTimeout(() => {
        if (get().running) {
          const keepAlive = get()._keepAlive;
          if (keepAlive) { clearInterval(keepAlive); }
          set({ running: false, _safetyTimer: null, _keepAlive: null, _processedCount: 0 });
          get().addToast({ type: "warning", message: "⚠️ Timeout: batch đã chạy quá 15 phút, tự dừng." });
        }
      }, 15 * 60 * 1000);
      set({ _safetyTimer: safetyTimer });

      try {
        await axios.post(`${API}/messages/batch`, {
          accountIds: selectedAccountIds,
          members:    targets,
          // ✅ Truyền uid + groupLink để backend đồng bộ Firestore
          uid:        _currentUid,
          groupLink:  groupLink,
          ...batchConfig,
        });
      } catch (err) {
        clearTimeout(safetyTimer);
        clearInterval(get()._keepAlive);
        set({ running: false, _safetyTimer: null, _keepAlive: null, _processedCount: 0 });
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
      const timer     = get()._safetyTimer;
      const keepAlive = get()._keepAlive;
      if (timer)      { clearTimeout(timer);     set({ _safetyTimer: null }); }
      if (keepAlive)  { clearInterval(keepAlive); set({ _keepAlive: null });  }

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

    // ── Socket emit helpers — tự động đính kèm uid + groupLink ───────────────
    // Dùng các hàm này thay vì gọi socket.emit trực tiếp trong component

    emitSendByPhone: (payload) => {
      const { _currentUid, groupLink } = get();
      socket.emit("msg:send-by-phone", {
        ...payload,
        uid:       _currentUid,
        groupLink: groupLink,
      });
    },

    emitSendByFriends: (payload) => {
      const { _currentUid, groupLink } = get();
      socket.emit("msg:send-by-friends", {
        ...payload,
        uid:       _currentUid,
        groupLink: groupLink,
      });
    },

    emitSendByGroup: (payload) => {
      const { _currentUid, groupLink } = get();
      socket.emit("msg:send-by-group", {
        ...payload,
        uid:       _currentUid,
        groupLink: groupLink,
      });
    },

    emitInviteSend: (payload) => {
      const { _currentUid, groupLink } = get();
      socket.emit("invite:send", {
        ...payload,
        uid:       _currentUid,
        groupLink: groupLink,
      });
    },

    emitAddStranger: (payload) => {
      const { _currentUid, groupLink } = get();
      socket.emit("invite:add-stranger", {
        ...payload,
        uid:       _currentUid,
        groupLink: groupLink,
      });
    },

    // ─────────────────────────────────────────────────────────────────────────

    logs: [],

    addLog: (log) =>
      set((s) => ({ logs: [log, ...s.logs].slice(0, 500) })),
  };
});