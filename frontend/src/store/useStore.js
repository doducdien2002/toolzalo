// useStore.js
import { create } from "zustand";
import axios from "axios";
import { io } from "socket.io-client";
import {
  collection, getDocs, doc,
  setDoc, deleteDoc, getDoc,
  onSnapshot,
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

// ── Helper: groupLink → Firestore-safe key ──────────────────────────────────
function groupLinkToKey(link) {
  return (link || "unknown").replace(/https?:\/\//g, "").replace(/[^a-zA-Z0-9]/g, "_");
}

function toUserKey(userId) {
  return `u_${String(userId)}`;
}
function fromUserKey(key) {
  return key.startsWith("u_") ? key.slice(2) : String(key);
}

// ── Load sentLog từ groupSentLog (CHUNG) ────────────────────────────────────
async function loadSentFromFirestore(groupLink) {
  if (!groupLink) return { ids: new Set(), phones: new Set(), details: {} };
  try {
    const key  = groupLinkToKey(groupLink);
    const ref  = doc(db, "groupSentLog", key);
    const snap = await getDoc(ref);

    if (snap.exists()) {
      const data = snap.data();

      // ✅ FIX: strip "z_" prefix và normalize tất cả ids
      const ids = new Set(
        (data.userIds || []).map(id => {
          const s = String(id).trim();
          return s.startsWith("z_") ? s.slice(2) : s;
        })
      );

      const phones = new Set((data.phones || []).map(String).filter(Boolean));

      const details = {};
      Object.entries(data.users || {}).forEach(([key, val]) => {
        const uid = fromUserKey(key);
        details[uid] = val;
      });

      return { ids, phones, details };
    }
  } catch (err) {
    console.error("[loadSentFromFirestore] lỗi:", err.message);
  }
  return { ids: new Set(), phones: new Set(), details: {} };
}

// ── Load sentLog cho nhiều links ────────────────────────────────────────────
async function loadSentForLinks(links) {
  if (!links?.length) return { ids: new Set(), phones: new Set(), details: {} };
  let mergedIds     = new Set();
  let mergedPhones  = new Set();
  let mergedDetails = {};
  for (const link of links) {
    const { ids, phones, details } = await loadSentFromFirestore(link);
    ids.forEach(id => mergedIds.add(String(id)));
    phones.forEach(p => mergedPhones.add(String(p)));
    mergedDetails = { ...mergedDetails, ...details };
  }
  return { ids: mergedIds, phones: mergedPhones, details: mergedDetails };
}

// ── Realtime onSnapshot ──────────────────────────────────────────────────────
let _sentUnsubscribers = [];

function subscribeGroupSentLog(links, onUpdate) {
  _sentUnsubscribers.forEach(unsub => unsub());
  _sentUnsubscribers = [];

  if (!links?.length) return;

  links.forEach(link => {
    const key = groupLinkToKey(link);
    const ref = doc(db, "groupSentLog", key);

    const unsub = onSnapshot(ref, (snap) => {
      if (!snap.exists()) return;
      const data = snap.data();

      // ✅ FIX: strip "z_" và normalize
      const ids = new Set(
        (data.userIds || []).map(id => {
          const s = String(id).trim();
          return s.startsWith("z_") ? s.slice(2) : s;
        })
      );
      const phones = new Set(
        (data.phones || []).map(String).filter(Boolean)
      );
      const details = {};
      Object.entries(data.users || {}).forEach(([k, v]) => {
        details[fromUserKey(k)] = v;
      });

      console.log(`[onSnapshot] groupSentLog/${key} → ${ids.size} đã nhắn`);
      onUpdate({ ids, phones, details });
    }, (err) => {
      console.error("[onSnapshot] lỗi:", err.message);
    });

    _sentUnsubscribers.push(unsub);
  });
}

// ── Ghi sentLog lên groupSentLog (CHUNG) ────────────────────────────────────
// ✅ FIX: nhận thêm tham số userId để lưu cả 2 ids (globalId + userId)
async function saveSentToFirestore(groupLink, globalId, userId, phone, detail, sentByUid) {
  if (!groupLink || !globalId) {
    console.warn("[saveSent] SKIP - thiếu groupLink hoặc globalId:", { groupLink, globalId });
    return;
  }
  try {
    const globalStr = String(globalId).trim();
    const userStr   = String(userId || globalId).trim();
    const key       = groupLinkToKey(groupLink);
    const ref       = doc(db, "groupSentLog", key);
    const snap      = await getDoc(ref);

    const existing     = snap.exists() ? snap.data() : { userIds: [], phones: [], users: {} };

    // ✅ FIX: lưu cả z_globalId VÀ z_userId để FE match được dù quét trả về id nào
    const existingIds = (existing.userIds || []).map(String);
    const idsToAdd    = [...new Set([
      ...existingIds,
      `z_${globalStr}`,
      ...(userStr !== globalStr ? [`z_${userStr}`] : []),
    ])];

    const phones = [...new Set([
      ...(existing.phones || []).map(String),
      String(phone || ""),
    ])].filter(Boolean);

    const existingUsers = existing.users || {};
    const migratedUsers = {};
    Object.entries(existingUsers).forEach(([k, v]) => {
      migratedUsers[toUserKey(fromUserKey(k))] = v;
    });

    const userDetail = {
      ...detail,
      userId:    globalStr,
      phone:     phone || "",
      sentByUid: sentByUid || "unknown",
      sentAt:    new Date().toISOString(),
    };

    const users = {
      ...migratedUsers,
      [toUserKey(globalStr)]: userDetail,
      // ✅ FIX: lưu thêm key userId nếu khác globalId
      ...(userStr !== globalStr ? { [toUserKey(userStr)]: { ...userDetail, userId: userStr } } : {}),
    };

    await setDoc(ref, {
      userIds:   idsToAdd,
      phones,
      users,
      updatedAt: new Date().toISOString(),
    }, { merge: true });

    console.log(`[saveSent] ✅ groupSentLog/${key} globalId=${globalStr} userId=${userStr} phone=${phone}`);
  } catch (err) {
    console.error("[saveSentToFirestore] lỗi:", err.message);
  }
}

// ── Xử lý 1 event action:result ─────────────────────────────────────────────
function handleActionResult(result, store) {
  const { accountName, status, actions = [], memberPhone } = result;

  const userId   = String(result.userId || "");
  const globalId = String(result.globalId || result.userId || "");

  if (!userId || userId === "undefined") return;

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

  const hasSuccess = actions.some(a => a.success);
  if (hasSuccess) {
    const successBadges = badges.filter(b => b.success);
    const detail        = { badges: successBadges, accountName, phone: memberPhone || "" };

    // ✅ FIX: add cả globalId lẫn userId vào sentUserIds
    store.addSentUserIds([globalId]);
    if (globalId !== userId) store.addSentUserIds([userId]);
    if (memberPhone) store.addSentPhones([memberPhone]);

    store.setSentDetails(globalId, detail);
    if (globalId !== userId) store.setSentDetails(userId, detail);

    const link = store.groupLinks?.[0] || store.groupLink || "";
    if (link) {
      // ✅ FIX: truyền thêm userId vào saveSentToFirestore
      saveSentToFirestore(link, globalId, userId, memberPhone || "", detail, store._currentUid);
    } else {
      console.warn("[handleActionResult] ⚠️ Không có groupLink, bỏ qua saveSent!");
    }
  }
}

// ── localStorage helpers ─────────────────────────────────────────────────────
function loadGroupLinks() {
  try {
    const saved = localStorage.getItem("groupLinks");
    if (!saved) return [];
    const parsed = JSON.parse(saved);
    return [...new Set(parsed.map(l => (l || "").trim()).filter(Boolean))];
  } catch {
    return [];
  }
}

function saveGroupLinks(links) {
  try {
    localStorage.setItem("groupLinks", JSON.stringify(links));
  } catch {}
}

// ── Members cache helpers ────────────────────────────────────────────────────
function saveMembersCache(members) {
  try {
    localStorage.setItem("cachedMembers", JSON.stringify(members));
  } catch (e) {
    console.warn("[saveMembersCache] Không thể lưu cache:", e.message);
  }
}

function loadMembersCache() {
  try {
    const saved = localStorage.getItem("cachedMembers");
    return saved ? JSON.parse(saved) : [];
  } catch {
    return [];
  }
}

function clearMembersCache() {
  try {
    localStorage.removeItem("cachedMembers");
  } catch {}
}

//─────────────────────────────────────────────────────────────────────────────

export const useStore = create((set, get) => {

  socket.on("account:added",   () => get().fetchAccounts());
  socket.on("account:removed", () => get().fetchAccounts());

  socket.on("account:upgraded", ({ accountId, info }) => {
    get().updateAccount(accountId, { ...info, status: "Live" });
  });

  // socket.on("connect",       () => get().addToast({ type: "success", message: " Đã kết nối server" }));
  // socket.on("disconnect",    () => get().addToast({ type: "error",   message: " Mất kết nối server",       duration: 6000 }));
  // socket.on("connect_error", () => get().addToast({ type: "error",   message: " Không thể kết nối server", duration: 6000 }));

  socket.on("action:result", (result) => {
    const store = get();
    if (result.actions && Array.isArray(result.actions)) {
      handleActionResult(result, store);
    } else if (result.userId) {
      handleActionResult({
        ...result,
        status:  result.status || (result.success ? "success" : "error"),
        actions: [{
          action:  result.action,
          success: result.success ?? result.status === "success",
          message: result.message,
        }],
      }, store);
    }
    store.addLog(result);
  });

  socket.on("scheduler:done", (data) => {
    if (data.sentUserIds?.length) {
      set(s => ({
        sentUserIds: new Set([...s.sentUserIds, ...data.sentUserIds.map(String)]),
        sentVersion: s.sentVersion + 1,
      }));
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
      set({ running: false, _startingBatch: false, _processedCount: 0 });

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

  const _initLinks   = loadGroupLinks();
  const _initMembers = loadMembersCache();

  return {

    // ── Toast ────────────────────────────────────────────────────────────────
    toasts: [],

 addToast: ({ type = "info", message, duration = 4000 }) => {
  const now = Date.now();

  set((s) => {
    const duplicated = s.toasts.some(t =>
      t.type === type &&
      t.message === message &&
      now - (t.createdAt || 0) < 2500
    );

    if (duplicated) return s;

    return {
      toasts: [
        ...s.toasts,
        { id: `${now}_${Math.random()}`, type, message, duration, createdAt: now },
      ].slice(-5),
    };
  });
},

    removeToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
    clearAllToasts: () => set({ toasts: [] }),

    // ── Sent tracking ────────────────────────────────────────────────────────
    sentUserIds: new Set(),
    sentPhones:  new Set(),
    sentDetails: {},
    sentVersion: 0,

    addSentUserIds: (ids) => {
      set(s => ({
        sentUserIds: new Set([...s.sentUserIds, ...ids.map(String)]),
        sentVersion: s.sentVersion + 1,
      }));
    },

    addSentPhones: (phones) => {
      set(s => ({
        sentPhones: new Set([...s.sentPhones, ...phones.map(String).filter(Boolean)]),
        sentVersion: s.sentVersion + 1,
      }));
    },

    setSentDetails: (id, detail) => {
      set(s => ({
        sentDetails: { ...s.sentDetails, [String(id)]: detail },
      }));
    },

    // ── Accounts ─────────────────────────────────────────────────────────────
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

    setCurrentUid: async (uid) => {
      set({ _currentUid: uid });
      if (!uid) return;

      const savedLinks = loadGroupLinks();
      const linksToUse = savedLinks.length ? savedLinks : get().groupLinks;

      if (linksToUse?.length) {
        const { ids, phones, details } = await loadSentForLinks(linksToUse);
        if (ids.size > 0 || phones.size > 0) {
          set(s => ({
            sentUserIds: new Set([...s.sentUserIds, ...ids]),
            sentPhones:  new Set([...s.sentPhones,  ...phones]),
            sentDetails: { ...s.sentDetails, ...details },
            sentVersion: s.sentVersion + 1,
          }));
          console.log(`[setCurrentUid] ✅ Loaded ${ids.size} sent users, ${phones.size} phones từ groupSentLog`);
        }

        subscribeGroupSentLog(linksToUse, ({ ids, phones, details }) => {
          // ✅ FIX: luôn merge, không replace
          set(s => ({
            sentUserIds: new Set([...s.sentUserIds, ...ids]),
            sentPhones:  new Set([...s.sentPhones,  ...phones]),
            sentDetails: { ...s.sentDetails, ...details },
            sentVersion: s.sentVersion + 1,
          }));
        });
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

    // ── Group links ──────────────────────────────────────────────────────────
    groupLink:  _initLinks[0] || "",
    groupLinks: _initLinks,

    setGroupLink: (v) => set({ groupLink: v }),

    setGroupLinks: (links) => {
      const deduped = [...new Set(links.map(l => (l || "").trim()).filter(Boolean))];
      saveGroupLinks(deduped);
      set({ groupLinks: deduped, groupLink: deduped[0] || "" });

      if (deduped.length) {
        loadSentForLinks(deduped).then(({ ids, phones, details }) => {
          if (ids.size > 0 || phones.size > 0) {
            set(s => ({
              sentUserIds: new Set([...s.sentUserIds, ...ids]),
              sentPhones:  new Set([...s.sentPhones,  ...phones]),
              sentDetails: { ...s.sentDetails, ...details },
              sentVersion: s.sentVersion + 1,
            }));
            console.log(`[setGroupLinks] ✅ Loaded ${ids.size} sent users, ${phones.size} phones từ groupSentLog`);
          }
        });
      }
    },

    // ── Members ──────────────────────────────────────────────────────────────
    members:         _initMembers,
    selectedMembers: [],
    loadingMembers:  false,

    fetchMembers: async (links) => {
      const { selectedAccountIds } = get();

      const allLinks = links && links.length > 0
        ? [...new Set(links.map(l => (l || "").trim()).filter(Boolean))]
        : [];

      if (!selectedAccountIds.length) {
        get().addToast({ type: "warning", message: "⚠️ Vui lòng chọn tài khoản trước!" });
        return;
      }
      if (!allLinks.length) {
        get().addToast({ type: "warning", message: "⚠️ Vui lòng nhập link nhóm!" });
        return;
      }

      // ✅ FIX: hủy subscription cũ TRƯỚC KHI reset state
      subscribeGroupSentLog([], () => {});

      set({
        loadingMembers:  true,
        selectedMembers: [],
        sentUserIds:     new Set(),
        sentPhones:      new Set(),
        sentDetails:     {},
        sentVersion:     0,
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
          set({ loadingMembers: false });
          return;
        }

        const deduped   = [...new Map(allMembers.map(m => [String(m.userId), m])).values()];
        const reindexed = deduped.map((m, i) => ({
          ...m,
          stt:      i + 1,
          userId:   String(m.userId).trim(),
          globalId: String(m.globalId || m.userId).trim(),
        }));
const ytXo = reindexed.find(m => m.name?.includes("Ýt") || m.name?.includes("Na Ma"));
console.log("Ýt Xơ Na Ma Pát:", ytXo?.userId, ytXo?.globalId);
        const { ids: firestoreIds, phones: firestorePhones, details: firestoreDetails } = await loadSentForLinks(allLinks);

        console.log("[fetchMembers] allLinks:", allLinks);
        console.log("[fetchMembers] firestoreIds (globalIds):", [...firestoreIds].slice(0, 5));
        console.log("[fetchMembers] sample member:", reindexed.slice(0, 3).map(m => `userId=${m.userId} globalId=${m.globalId}`));

        let matchCount = 0;
        reindexed.forEach(m => {
          const hitByGlobal = firestoreIds.has(String(m.globalId).trim());
          const hitByUser   = firestoreIds.has(String(m.userId).trim());
          if (hitByGlobal || hitByUser) {
            matchCount++;
            console.log(`  MATCH: ${m.name} globalId=${m.globalId} userId=${m.userId} (byGlobal=${hitByGlobal} byUser=${hitByUser})`);
          }
        });
        console.log(`[fetchMembers] match ${matchCount}/${firestoreIds.size} sentIds với ${reindexed.length} members`);

        // ✅ FIX: debug log khi không match được
        if (matchCount < firestoreIds.size && firestoreIds.size > 0) {
          const memberGlobalIds = new Set(reindexed.map(m => String(m.globalId).trim()));
          const memberUserIds   = new Set(reindexed.map(m => String(m.userId).trim()));
          const unmatchedIds    = [...firestoreIds].filter(id =>
            !memberGlobalIds.has(id) && !memberUserIds.has(id)
          );
          console.warn("[fetchMembers] Unmatched Firestore ids (sample):", unmatchedIds.slice(0, 5));
          console.warn("[fetchMembers] Sample member globalIds:", [...memberGlobalIds].slice(0, 5));
          console.warn("[fetchMembers] Sample member userIds:", [...memberUserIds].slice(0, 5));
        }

        saveMembersCache(reindexed);

        set(s => ({
          members:        reindexed,
          sentUserIds:    firestoreIds,
          sentPhones:     firestorePhones,
          sentDetails:    firestoreDetails,
          sentVersion:    s.sentVersion + 1,
          loadingMembers: false,
        }));

        // ✅ FIX: subscribe realtime — merge thay vì replace
        subscribeGroupSentLog(allLinks, ({ ids, phones, details }) => {
          set(s => ({
            sentUserIds: new Set([...s.sentUserIds, ...ids]),
            sentPhones:  new Set([...s.sentPhones,  ...phones]),
            sentDetails: { ...s.sentDetails, ...details },
            sentVersion: s.sentVersion + 1,
          }));
        });

        get().addToast({
          type:    "success",
          message: allLinks.length > 1
            ? `✅ Tổng: ${reindexed.length} thành viên từ ${successes.length}/${allLinks.length} nhóm`
            : `✅ Quét xong: ${reindexed.length} thành viên`,
          duration: 4000,
        });

        const totalSent = firestoreIds.size;
        if (totalSent > 0) {
          get().addToast({
            type:    "info",
            message: `📬 ${totalSent} thành viên đã được nhắn tin trước đó`,
            duration: 4000,
          });
        }

      } catch (err) {
        get().addToast({ type: "error", message: `❌ Lỗi quét nhóm: ${err.message}` });
        set({ loadingMembers: false });
      }
    },

    clearMembersCache: () => {
      clearMembersCache();
      set({ members: [], selectedMembers: [] });
      get().addToast({ type: "info", message: "🗑 Đã xóa danh sách thành viên" });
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
      const uid = String(userId);
      set((s) => ({
        members: s.members.map(m =>
          (m.userId === uid || m.globalId === uid)
            ? { ...m, statusObj }
            : m
        ),
      }));
    },

    // ── Batch config ─────────────────────────────────────────────────────────
    batchConfig: {
      doAddFriend:   true,
      doSendMessage: false,
      doSendImage:   false,
      skipLeaders:   true,
      friendMsg:     "Xin chào {name}, mình muốn kết bạn!",
      messageText:   "Xin chào {name}, mình muốn kết nối với bạn!",
      imageSources:  [],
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

    // ── Run batch ────────────────────────────────────────────────────────────
    running: false,
_startingBatch: false,

   runBatch: async () => {
  const {
    selectedAccountIds,
    members,
    selectedMembers,
    batchConfig,
    _currentUid,
    groupLinks,
    groupLink,
  } = get();

  if (get().running || get()._startingBatch) {
    const result = {
      success: false,
      error: "Batch đang chạy hoặc đang khởi động, vui lòng chờ.",
    };

    get().addToast({
      type: "warning",
      message: `⚠️ ${result.error}`,
    });

    return result;
  }

  if (!selectedAccountIds.length) {
    const result = {
      success: false,
      authError: true,
      error: "Vui lòng đăng nhập lại hoặc chọn tài khoản gửi.",
    };

    get().addToast({
      type: "warning",
      message: `⚠️ ${result.error}`,
    });

    return result;
  }

  if (!selectedMembers.length) {
    const result = {
      success: false,
      error: "Vui lòng chọn ít nhất một thành viên.",
    };

    get().addToast({
      type: "warning",
      message: `⚠️ ${result.error}`,
    });

    return result;
  }

  if (!batchConfig.doAddFriend && !batchConfig.doSendMessage && !batchConfig.doSendImage) {
    const result = {
      success: false,
      error: "Vui lòng chọn ít nhất một hành động.",
    };

    get().addToast({
      type: "warning",
      message: `⚠️ ${result.error}`,
    });

    return result;
  }

  if (batchConfig.doSendImage && !batchConfig.imageSources?.length) {
    const result = {
      success: false,
      error: "Vui lòng upload ảnh trước khi gửi.",
    };

    get().addToast({
      type: "warning",
      message: `⚠️ ${result.error}`,
    });

    return result;
  }

  let targets = members.filter((m) => selectedMembers.includes(m.userId));

  if (batchConfig.skipLeaders) {
    targets = targets.filter(
      (m) => m.role !== "Trưởng nhóm" && m.role !== "Phó nhóm"
    );
  }

  if (!targets.length) {
    const result = {
      success: false,
      error: "Không có thành viên nào để xử lý.",
    };

    get().addToast({
      type: "warning",
      message: `⚠️ ${result.error}`,
    });

    return result;
  }

  set({ _startingBatch: true });

  try {
    let serverReady = false;
    let healthData = null;

    for (let i = 0; i < 40; i++) {
      try {
        const { data } = await axios.get(`${API}/health`, { timeout: 5000 });
        healthData = data;

        if (data.ready && data.accounts > 0) {
          serverReady = true;
          break;
        }
      } catch (err) {
        console.warn(`[runBatch] Poll ${i + 1}/40 lỗi:`, err.message);
      }

      await new Promise((r) => setTimeout(r, 2000));
    }

    if (!serverReady) {
      const result = {
        success: false,
        authError: true,
        error: healthData?.accounts === 0
          ? "Server chưa có tài khoản khả dụng. Vui lòng đăng nhập lại."
          : "Server chưa sẵn sàng sau 80s. Vui lòng kiểm tra lại tài khoản.",
      };

      get().addToast({
        type: "error",
        message: `❌ ${result.error}`,
        duration: 8000,
      });

      return result;
    }

    set({
      running: true,
      _startingBatch: false,
      _processedCount: 0,
    });

    const keepAlive = setInterval(async () => {
      if (!get().running) {
        clearInterval(keepAlive);
        return;
      }

      try {
        await axios.get(`${API}/health`, { timeout: 5000 });
      } catch (_) {}
    }, 25000);

    set({ _keepAlive: keepAlive });

    const safetyTimer = setTimeout(() => {
      if (get().running) {
        const currentKeepAlive = get()._keepAlive;

        if (currentKeepAlive) {
          clearInterval(currentKeepAlive);
        }

        set({
          running: false,
          _startingBatch: false,
          _safetyTimer: null,
          _keepAlive: null,
          _processedCount: 0,
        });

        get().addToast({
          type: "warning",
          message: "⚠️ Timeout: batch đã chạy quá 15 phút, tự dừng.",
        });
      }
    }, 15 * 60 * 1000);

    set({ _safetyTimer: safetyTimer });

    const primaryGroupLink = groupLinks[0] || groupLink || "";

    const delayMin = Math.max(1, Number(batchConfig.delayMin) || 1);
    const delayMax = Math.max(delayMin, Number(batchConfig.delayMax) || delayMin);
    const interval2Loop = Math.max(1, Number(batchConfig.interval2Loop) || 1);
    const maxLoops = Math.max(1, Number(batchConfig.maxLoops) || 1);

    const { data } = await axios.post(`${API}/messages/batch`, {
      accountIds: selectedAccountIds,
      members: targets,
      uid: _currentUid,
      groupLink: primaryGroupLink,
      ...batchConfig,
      delayMin,
      delayMax,
      interval2Loop,
      maxLoops,
    });

    if (data?.success === false) {
      clearTimeout(safetyTimer);
      clearInterval(keepAlive);

      set({
        running: false,
        _startingBatch: false,
        _safetyTimer: null,
        _keepAlive: null,
        _processedCount: 0,
      });

      get().addToast({
        type: data.authError ? "error" : "warning",
        message: `❌ ${data.error || "Không thể chạy batch."}`,
        duration: 8000,
      });

      get().addLog({
        action: "system",
        status: "error",
        message: data.error || "Không thể chạy batch.",
        timestamp: new Date().toISOString(),
      });

      return data;
    }

    return data || { success: true };
  } catch (err) {
    const timer = get()._safetyTimer;
    const keepAlive = get()._keepAlive;

    if (timer) clearTimeout(timer);
    if (keepAlive) clearInterval(keepAlive);

    const message =
      err?.response?.data?.error ||
      err?.response?.data?.message ||
      err.message ||
      "Không thể chạy batch.";

    const authError = AUTH_KEYWORDS.some((k) =>
      String(message).toLowerCase().includes(k)
    );

    set({
      running: false,
      _startingBatch: false,
      _safetyTimer: null,
      _keepAlive: null,
      _processedCount: 0,
    });

    get().addToast({
      type: "error",
      message: `❌ ${message}`,
      duration: 8000,
    });

    get().addLog({
      action: "system",
      status: "error",
      message: `Lỗi: ${message}`,
      timestamp: new Date().toISOString(),
    });

    return {
      success: false,
      authError,
      error: message,
    };
  } finally {
    if (!get().running) {
      set({ _startingBatch: false });
    }
  }
},

   stopBatch: () => {
  const timer = get()._safetyTimer;
  const keepAlive = get()._keepAlive;

  if (timer) {
    clearTimeout(timer);
  }

  if (keepAlive) {
    clearInterval(keepAlive);
  }

  set({
    running: false,
    _startingBatch: false,
    _safetyTimer: null,
    _keepAlive: null,
    _processedCount: 0,
  });

  socket.emit("batch:stop");

  get().addToast({
    type: "warning",
    message: "🛑 Đã dừng tiến trình!",
  });

  get().addLog({
    action: "system",
    status: "error",
    message: "🛑 Người dùng đã dừng.",
    timestamp: new Date().toISOString(),
  });
},
    // ── Socket emit helpers ──────────────────────────────────────────────────
    emitSendByPhone: (payload) => {
      const { _currentUid, groupLinks, groupLink } = get();
      socket.emit("msg:send-by-phone", {
        ...payload,
        uid:       _currentUid,
        groupLink: groupLinks[0] || groupLink,
      });
    },

    emitSendByFriends: (payload) => {
      const { _currentUid, groupLinks, groupLink } = get();
      socket.emit("msg:send-by-friends", {
        ...payload,
        uid:       _currentUid,
        groupLink: groupLinks[0] || groupLink,
      });
    },

    emitSendByGroup: (payload) => {
      const { _currentUid, groupLinks, groupLink } = get();
      socket.emit("msg:send-by-group", {
        ...payload,
        uid:       _currentUid,
        groupLink: groupLinks[0] || groupLink,
      });
    },

    emitInviteSend: (payload) => {
      const { _currentUid, groupLinks, groupLink } = get();
      socket.emit("invite:send", {
        ...payload,
        uid:       _currentUid,
        groupLink: groupLinks[0] || groupLink,
      });
    },

    emitAddStranger: (payload) => {
      const { _currentUid, groupLinks, groupLink } = get();
      socket.emit("invite:add-stranger", {
        ...payload,
        uid:       _currentUid,
        groupLink: groupLinks[0] || groupLink,
      });
    },

    // ── Logs ─────────────────────────────────────────────────────────────────
    logs: [],

    addLog: (log) =>
      set((s) => ({ logs: [log, ...s.logs].slice(0, 500) })),
  };
});