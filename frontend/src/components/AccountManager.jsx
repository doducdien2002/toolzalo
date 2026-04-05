import React, { useState, useCallback, useEffect } from "react";
import { useStore } from "../store/useStore";
import { useAuth } from "../AuthContext";
import { LoginModal } from "./LoginModal";
import { ContextMenu } from "./ContextMenu";
import { collection, getDocs, deleteDoc, doc } from "firebase/firestore";
import { db } from "../firebase";
import styles from "./AccountManager.module.css";
import axios from "axios";

const API = `${import.meta.env.VITE_BACKEND_URL || "http://localhost:5000"}/api`;

export function AccountManager({ socket }) {
  const accounts            = useStore((s) => s.accounts);
  const selectedAccountIds  = useStore((s) => s.selectedAccountIds);
  const toggleSelectAccount = useStore((s) => s.toggleSelectAccount);
  const fetchAccounts       = useStore((s) => s.fetchAccounts);

  const { user } = useAuth();

  const [showLogin,      setShowLogin]      = useState(false);
  const [ctxMenu,        setCtxMenu]        = useState(null);
  const [qrRelogin,      setQrRelogin]      = useState(null);
  const [loadingRestore, setLoadingRestore] = useState(false);

  // accountId → { friends: number|null, groups: number|null, loading: bool }
  const [extraInfo, setExtraInfo] = useState({});

  // ── Tự động load tài khoản từ Firestore khi user đăng nhập ──
  useEffect(() => {
    if (!user?.uid) return;
    const restoreAccounts = async () => {
      setLoadingRestore(true);
      try {
        const snap = await getDocs(collection(db, "users", user.uid, "zaloAccounts"));
        if (snap.empty) return;
        for (const docSnap of snap.docs) {
          const { cookie, imei, userAgent } = docSnap.data();
          try {
            await axios.post(`${API}/accounts/add`, { cookie, imei, userAgent });
          } catch (err) {
            console.error("Auto restore lỗi:", err.message);
          }
        }
        await fetchAccounts();
      } catch (err) {
        console.error("restoreAccounts error:", err.message);
      } finally {
        setLoadingRestore(false);
      }
    };
    restoreAccounts();
  }, [user?.uid]);

  // ── Fetch số bạn bè + số nhóm khi danh sách accounts thay đổi ──
  useEffect(() => {
    if (!accounts.length) return;

    accounts.forEach(async (acc) => {
      const id = acc.accountId;

      // Bỏ qua nếu đã có data hoặc đang load
      setExtraInfo(prev => {
        if (prev[id]) return prev;
        return { ...prev, [id]: { friends: null, groups: null, loading: true } };
      });

      try {
        const [friendsRes, groupsRes] = await Promise.allSettled([
          axios.get(`${API}/accounts/${id}/friends/count`),
          axios.get(`${API}/accounts/${id}/groups/count`),
        ]);

        const friends = friendsRes.status === "fulfilled"
          ? (friendsRes.value.data?.count ?? friendsRes.value.data?.total ?? "—")
          : "—";

        const groups = groupsRes.status === "fulfilled"
          ? (groupsRes.value.data?.count ?? groupsRes.value.data?.total ?? "—")
          : "—";

        setExtraInfo(prev => ({
          ...prev,
          [id]: { friends, groups, loading: false },
        }));
      } catch {
        setExtraInfo(prev => ({
          ...prev,
          [id]: { friends: "—", groups: "—", loading: false },
        }));
      }
    });
  }, [accounts]);

  // ── Refresh thủ công một tài khoản ──
  const refreshExtra = useCallback(async (id) => {
    setExtraInfo(prev => ({ ...prev, [id]: { friends: null, groups: null, loading: true } }));
    try {
      const [friendsRes, groupsRes] = await Promise.allSettled([
        axios.get(`${API}/accounts/${id}/friends/count`),
        axios.get(`${API}/accounts/${id}/groups/count`),
      ]);
      const friends = friendsRes.status === "fulfilled"
        ? (friendsRes.value.data?.count ?? friendsRes.value.data?.total ?? "—")
        : "—";
      const groups = groupsRes.status === "fulfilled"
        ? (groupsRes.value.data?.count ?? groupsRes.value.data?.total ?? "—")
        : "—";
      setExtraInfo(prev => ({ ...prev, [id]: { friends, groups, loading: false } }));
    } catch {
      setExtraInfo(prev => ({ ...prev, [id]: { friends: "—", groups: "—", loading: false } }));
    }
  }, []);

  // ── Xoá tài khoản ──
  const handleRemove = useCallback(async (accountId) => {
    try {
      await axios.delete(`${API}/accounts/${accountId}`);
      if (user?.uid) {
        await deleteDoc(doc(db, "users", user.uid, "zaloAccounts", accountId));
      }
      await fetchAccounts();
      setExtraInfo(prev => { const n = { ...prev }; delete n[accountId]; return n; });
    } catch (err) {
      console.error("Remove account lỗi:", err.message);
    }
    setCtxMenu(null);
  }, [user?.uid, fetchAccounts]);

  const handleRightClick = useCallback((e, account) => {
    e.preventDefault();
    setCtxMenu({ x: e.clientX, y: e.clientY, account });
  }, []);

  // Tổng hợp để hiển thị ở header
  const totalFriends = Object.values(extraInfo).reduce((s, v) => {
    const n = Number(v?.friends);
    return isNaN(n) ? s : s + n;
  }, 0);
  const totalGroups = Object.values(extraInfo).reduce((s, v) => {
    const n = Number(v?.groups);
    return isNaN(n) ? s : s + n;
  }, 0);

  return (
    <div className={styles.wrap}>
      {/* Header */}
      <div className={styles.header}>
        <div className={styles.title}>
          <div className={styles.titleIcon}>👤</div>
          Tài khoản
        </div>
        <div className={styles.actions}>
          {accounts.length > 0 && (
            <div className={styles.statsRow}>
              <span className={styles.statChip} title="Tổng bạn bè">
                🤝 {totalFriends > 0 ? totalFriends.toLocaleString() : "—"}
              </span>
              <span className={styles.statChip} title="Tổng nhóm">
                👥 {totalGroups > 0 ? totalGroups.toLocaleString() : "—"}
              </span>
            </div>
          )}
          <span className={styles.counter}>
            <b>{selectedAccountIds.length}</b>/{accounts.length}
          </span>
          <button className={styles.addBtn} onClick={() => setShowLogin(true)}>
            + Thêm
          </button>
        </div>
      </div>

      {loadingRestore && (
        <div style={{ padding: "6px 12px", fontSize: 12, color: "var(--text2)" }}>
          ⏳ Đang khôi phục tài khoản...
        </div>
      )}

      {accounts.length > 0 && !loadingRestore && (
        <div className={styles.hint}>💡 Chuột phải để xem tùy chọn</div>
      )}

      {/* Table */}
      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th style={{ width: 28 }}>✓</th>
              <th style={{ width: 26 }}>#</th>
              <th>Tên</th>
              <th style={{ width: 110 }}>SĐT</th>
              <th style={{ width: 70 }}>Bạn bè</th>
              <th style={{ width: 60 }}>Nhóm</th>
              <th style={{ width: 70 }}>Live</th>
              <th style={{ width: 36 }}></th>
            </tr>
          </thead>
          <tbody>
            {accounts.length === 0 && !loadingRestore && (
              <tr>
                <td colSpan={8} className={styles.empty}>
                  <span className={styles.emptyIcon}>👤</span>
                  <div style={{ marginBottom: 10, fontSize: 12 }}>Chưa có tài khoản nào</div>
                  <button className="btn btn-primary btn-sm" onClick={() => setShowLogin(true)}>
                    + Thêm tài khoản
                  </button>
                </td>
              </tr>
            )}
            {accounts.map((acc, i) => {
              const selected = selectedAccountIds.includes(acc.accountId);
              const info     = extraInfo[acc.accountId];
              const loading  = info?.loading;

              return (
                <tr
                  key={acc.accountId}
                  className={selected ? styles.rowSelected : ""}
                  onContextMenu={(e) => handleRightClick(e, acc)}
                  title="Chuột phải để xem tùy chọn"
                >
                  <td>
                    <input type="checkbox" checked={selected}
                      onChange={() => toggleSelectAccount(acc.accountId)} />
                  </td>
                  <td className={styles.mono}>{i + 1}</td>
                  <td>
                    <div className={styles.accCell}>
                      {acc.avatar
                        ? <img src={acc.avatar} alt="" className={styles.avatar} />
                        : <div className={styles.avatarPlaceholder}>{acc.name?.[0] || "?"}</div>
                      }
                      <span className={styles.accName}>{acc.name}</span>
                    </div>
                  </td>
                  <td className={styles.mono}>{acc.phone || "—"}</td>

                  {/* Bạn bè */}
                  <td className={styles.countCell}>
                    {loading ? (
                      <span className={styles.countLoading}>...</span>
                    ) : (
                      <span className={styles.countBadge}>
                        🤝 {info?.friends ?? "—"}
                      </span>
                    )}
                  </td>

                  {/* Nhóm */}
                  <td className={styles.countCell}>
                    {loading ? (
                      <span className={styles.countLoading}>...</span>
                    ) : (
                      <span className={styles.countBadge}>
                        👥 {info?.groups ?? "—"}
                      </span>
                    )}
                  </td>

                  <td><span className="badge badge-green">{acc.status}</span></td>

                  {/* Nút refresh */}
                  <td>
                    <button
                      className={styles.refreshBtn}
                      onClick={(e) => { e.stopPropagation(); refreshExtra(acc.accountId); }}
                      title="Làm mới số bạn bè / nhóm"
                      disabled={loading}
                    >
                      {loading ? "⏳" : "↻"}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {showLogin && (
        <LoginModal
          socket={socket}
          uid={user?.uid}
          onClose={() => setShowLogin(false)}
          onSuccess={() => fetchAccounts()}
        />
      )}
      {qrRelogin && (
        <LoginModal
          socket={socket}
          uid={user?.uid}
          initialStep="qr"
          targetAccount={qrRelogin}
          onClose={() => setQrRelogin(null)}
          onSuccess={() => { fetchAccounts(); setQrRelogin(null); }}
        />
      )}
      {ctxMenu && (
        <ContextMenu
          x={ctxMenu.x} y={ctxMenu.y}
          account={ctxMenu.account}
          onClose={() => setCtxMenu(null)}
          onRemove={handleRemove}
          onLoginQr={(acc) => { setQrRelogin(acc); setCtxMenu(null); }}
        />
      )}
    </div>
  );
}