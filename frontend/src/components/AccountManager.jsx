import React, { useState, useCallback, useEffect } from "react";
import { useStore } from "../store/useStore";
import { useAuth } from "../AuthContext";
import { LoginModal } from "./LoginModal";
import { ContextMenu } from "./ContextMenu";
import { deleteDoc, doc } from "firebase/firestore";
import { db } from "../firebase";
import styles from "./AccountManager.module.css";
import axios from "axios";
import { API_URL } from "../config/backend";
import { getAuthHeaders } from "../utils/authHeaders";

const API = API_URL;
const EMPTY = "-";

async function fetchAccountCounts(accountId) {
  const headers = await getAuthHeaders();
  const [friendsRes, groupsRes] = await Promise.allSettled([
    axios.get(API + "/accounts/" + accountId + "/friends/count", { headers }),
    axios.get(API + "/accounts/" + accountId + "/groups/count", { headers }),
  ]);

  return {
    friends: friendsRes.status === "fulfilled"
      ? (friendsRes.value.data?.count ?? friendsRes.value.data?.total ?? EMPTY)
      : EMPTY,
    groups: groupsRes.status === "fulfilled"
      ? (groupsRes.value.data?.count ?? groupsRes.value.data?.total ?? EMPTY)
      : EMPTY,
  };
}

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

  const [extraInfo, setExtraInfo] = useState({});

  useEffect(() => {
    if (!user?.uid) return;
    const loadAccounts = async () => {
      setLoadingRestore(true);
      try {
        await fetchAccounts(user.uid);
      } catch (err) {
        console.error("loadAccounts error:", err.message);
      } finally {
        setLoadingRestore(false);
      }
    };
    loadAccounts();
  }, [user?.uid, fetchAccounts]);

  useEffect(() => {
    if (!accounts.length) return;

    accounts.forEach(async (acc) => {
      const id = acc.accountId;

      let shouldFetch = false;
      setExtraInfo((prev) => {
        if (prev[id]) return prev;
        shouldFetch = true;
        return { ...prev, [id]: { friends: null, groups: null, loading: true } };
      });
      if (!shouldFetch) return;

      try {
        const counts = await fetchAccountCounts(id);
        setExtraInfo((prev) => ({ ...prev, [id]: { ...counts, loading: false } }));
      } catch (err) {
        console.error("fetchAccountCounts error:", err.message);
        setExtraInfo((prev) => ({ ...prev, [id]: { friends: EMPTY, groups: EMPTY, loading: false } }));
      }
    });
  }, [accounts]);

  const refreshExtra = useCallback(async (id) => {
    setExtraInfo((prev) => ({ ...prev, [id]: { friends: null, groups: null, loading: true } }));
    try {
      const counts = await fetchAccountCounts(id);
      setExtraInfo((prev) => ({ ...prev, [id]: { ...counts, loading: false } }));
    } catch (err) {
      console.error("refreshExtra error:", err.message);
      setExtraInfo((prev) => ({ ...prev, [id]: { friends: EMPTY, groups: EMPTY, loading: false } }));
    }
  }, []);

  const handleRemove = useCallback(async (accountId) => {
    const ids = selectedAccountIds.includes(accountId) ? selectedAccountIds : [accountId];
    const accountIds = [...new Set(ids.map(String).filter(Boolean))];

    if (!accountIds.length) {
      setCtxMenu(null);
      return;
    }

    try {
      const headers = await getAuthHeaders();
      await Promise.all(accountIds.map(async (id) => {
        try {
          await axios.delete(API + "/accounts/" + id, { headers });
        } catch (err) {
          if (err?.response?.status !== 404) throw err;
        }
      }));
      if (user?.uid) {
        await Promise.all(accountIds.map((id) => deleteDoc(doc(db, "users", user.uid, "accounts", id))));
      }
      await fetchAccounts(user?.uid);
      setExtraInfo((prev) => {
        const n = { ...prev };
        accountIds.forEach((id) => { delete n[id]; });
        return n;
      });
    } catch (err) {
      console.error("Remove account l?i:", err.message);
    }
    setCtxMenu(null);
  }, [selectedAccountIds, user?.uid, fetchAccounts]);

  const handleRightClick = useCallback((e, account) => {
    e.preventDefault();
    setCtxMenu({ x: e.clientX, y: e.clientY, account });
  }, []);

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
      <div className={styles.header}>
        <div className={styles.title}>
          <div className={styles.titleIcon}>??</div>
          T?i kho?n
        </div>
        <div className={styles.actions}>
          {accounts.length > 0 && (
            <div className={styles.statsRow}>
              <span className={styles.statChip} title="T?ng b?n b?">
                ?? {totalFriends > 0 ? totalFriends.toLocaleString() : EMPTY}
              </span>
              <span className={styles.statChip} title="T?ng nh?m">
                ?? {totalGroups > 0 ? totalGroups.toLocaleString() : EMPTY}
              </span>
            </div>
          )}
          <span className={styles.counter}>
            <b>{selectedAccountIds.length}</b>/{accounts.length}
          </span>
          <button className={styles.addBtn} onClick={() => setShowLogin(true)}>
            + Th?m
          </button>
        </div>
      </div>

      {loadingRestore && (
        <div style={{ padding: "6px 12px", fontSize: 12, color: "var(--text2)" }}>
          ? ?ang kh?i ph?c t?i kho?n...
        </div>
      )}

      {accounts.length > 0 && !loadingRestore && (
        <div className={styles.hint}>?? Chu?t ph?i ?? xem t?y ch?n</div>
      )}

      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th style={{ width: 28 }}>?</th>
              <th style={{ width: 26 }}>#</th>
              <th>T?n</th>
              <th style={{ width: 110 }}>S?T</th>
              <th style={{ width: 70 }}>B?n b?</th>
              <th style={{ width: 60 }}>Nh?m</th>
              <th style={{ width: 70 }}>Live</th>
              <th style={{ width: 36 }}></th>
            </tr>
          </thead>
          <tbody>
            {accounts.length === 0 && !loadingRestore && (
              <tr>
                <td colSpan={8} className={styles.empty}>
                  <span className={styles.emptyIcon}>??</span>
                  <div style={{ marginBottom: 10, fontSize: 12 }}>Ch?a c? t?i kho?n n?o</div>
                  <button className="btn btn-primary btn-sm" onClick={() => setShowLogin(true)}>
                    + Th?m t?i kho?n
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
                  title="Chu?t ph?i ?? xem t?y ch?n"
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
                  <td className={styles.mono}>{acc.phone || EMPTY}</td>

                  <td className={styles.countCell}>
                    {loading ? (
                      <span className={styles.countLoading}>...</span>
                    ) : (
                      <span className={styles.countBadge}>
                        ?? {info?.friends ?? EMPTY}
                      </span>
                    )}
                  </td>

                  <td className={styles.countCell}>
                    {loading ? (
                      <span className={styles.countLoading}>...</span>
                    ) : (
                      <span className={styles.countBadge}>
                        ?? {info?.groups ?? EMPTY}
                      </span>
                    )}
                  </td>

                  <td><span className="badge badge-green">{acc.status}</span></td>

                  <td>
                    <button
                      className={styles.refreshBtn}
                      onClick={(e) => { e.stopPropagation(); refreshExtra(acc.accountId); }}
                      title="L?m m?i s? b?n b? / nh?m"
                      disabled={loading}
                    >
                      {loading ? "?" : "?"}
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
          onSuccess={() => fetchAccounts(user?.uid)}
        />
      )}
      {qrRelogin && (
        <LoginModal
          socket={socket}
          uid={user?.uid}
          initialStep="qr"
          targetAccount={qrRelogin}
          onClose={() => setQrRelogin(null)}
          onSuccess={() => { fetchAccounts(user?.uid); setQrRelogin(null); }}
        />
      )}
      {ctxMenu && (
        <ContextMenu
          x={ctxMenu.x} y={ctxMenu.y}
          account={ctxMenu.account}
          onClose={() => setCtxMenu(null)}
          onRemove={handleRemove}
          onLoginQr={(acc) => { setQrRelogin(acc); setCtxMenu(null); }}
          onAccountUpdated={() => fetchAccounts(user?.uid)}
        />
      )}
    </div>
  );
}
