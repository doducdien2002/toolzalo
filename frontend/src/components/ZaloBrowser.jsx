import React, { useState, useCallback, useEffect } from "react";
import { useStore } from "../store/useStore";
import axios from "axios";
import styles from "./ZaloBrowser.module.css";

const API = `${"https://toolzalo.onrender.com"}/api`;

export function ZaloBrowser() {
  const storeAccounts = useStore((s) => s.accounts);

  const [backendAccounts, setBackendAccounts] = useState([]);
  const [activeId,  setActiveId]  = useState(null);
  const [iframeUrl, setIframeUrl] = useState(null);
  const [loadingId, setLoadingId] = useState(null);
  const [error,     setError]     = useState(null);
  const [fetching,  setFetching]  = useState(false);
  const [retryCount, setRetryCount] = useState(0);

  const fetchBackendAccounts = useCallback(async () => {
    setFetching(true);
    setError(null);
    try {
      const res = await axios.get(`${API}/accounts`, { timeout: 8000 });
      if (res.data?.success && res.data.accounts?.length > 0) {
        setBackendAccounts(res.data.accounts);
      } else {
        // Server đang restore — thông báo và cho user tự nhấn thử lại
        setBackendAccounts([]);
        setError("Server đang khởi động, vui lòng nhấn 🔄 thử lại sau vài giây.");
      }
    } catch (err) {
      console.error("[ZaloBrowser] lỗi:", err.message);
      setError("Không kết nối được server. Nhấn 🔄 để thử lại.");
    } finally {
      setFetching(false);
    }
  }, []);

  // Auto retry tối đa 5 lần, mỗi lần cách 3s nếu chưa có accounts
  useEffect(() => {
    if (backendAccounts.length > 0) return;
    if (retryCount >= 5) return;
    const timer = setTimeout(() => {
      setRetryCount(c => c + 1);
      fetchBackendAccounts();
    }, retryCount === 0 ? 0 : 3000);
    return () => clearTimeout(timer);
  }, [retryCount, backendAccounts.length]); // eslint-disable-line react-hooks/exhaustive-deps

  // Merge avatar từ store nếu backend thiếu
  const accounts = backendAccounts.map(backendAcc => {
    const storeAcc = storeAccounts.find(
      s => s.phone === backendAcc.phone || s.name === backendAcc.name
    );
    return {
      ...backendAcc,
      avatar: backendAcc.avatar || storeAcc?.avatar || "",
    };
  });

  const handleOpenZalo = useCallback(async (acc) => {
    if (loadingId) return;
    setLoadingId(acc.accountId);
    setError(null);
    try {
      const res = await axios.post(`${API}/accounts/${acc.accountId}/open-zalo`);
      if (res.data?.success) {
        setActiveId(acc.accountId);
        setIframeUrl(res.data.url);
      } else {
        setError(res.data?.error || "Không thể mở Zalo cho tài khoản này.");
      }
    } catch (err) {
      setError(err?.response?.data?.error || "Lỗi kết nối server.");
    } finally {
      setLoadingId(null);
    }
  }, [loadingId]);

  const handleOpenNewTab = useCallback(async (acc, e) => {
    e.stopPropagation();
    try {
      const res = await axios.post(`${API}/accounts/${acc.accountId}/open-zalo`);
      if (res.data?.success) window.open(res.data.url, "_blank");
    } catch (err) {
      console.error("open new tab error:", err.message);
    }
  }, []);

  const handleRetry = () => {
    setRetryCount(0);
    setBackendAccounts([]);
  };

  const activeAcc = accounts.find(a => a.accountId === activeId);

  return (
    <div className={styles.wrap}>
      {/* ── Sidebar ── */}
      <aside className={styles.sidebar}>
        <div className={styles.sidebarHeader}>
          <span className={styles.sidebarTitle}>🌐 Trình duyệt Zalo</span>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span className={styles.sidebarCount}>{accounts.length} nick</span>
            <button
              onClick={handleRetry}
              disabled={fetching}
              title="Tải lại danh sách"
              style={{
                background: "none", border: "none",
                cursor: fetching ? "default" : "pointer",
                fontSize: 14, opacity: fetching ? 0.4 : 1, padding: "0 2px",
              }}
            >
              {fetching ? "⏳" : "🔄"}
            </button>
          </div>
        </div>

        {fetching ? (
          <div className={styles.empty}>
            <span style={{ fontSize: 24 }}>⏳</span>
            <p style={{ fontSize: 12, color: "var(--text3)" }}>
              Đang tải... {retryCount > 0 ? `(lần ${retryCount}/5)` : ""}
            </p>
          </div>
        ) : accounts.length === 0 ? (
          <div className={styles.empty}>
            <span>👤</span>
            <p>Chưa có tài khoản nào</p>
            {retryCount >= 5 && (
              <button
                onClick={handleRetry}
                style={{
                  marginTop: 8, fontSize: 12, padding: "4px 10px",
                  borderRadius: 6, border: "1px solid #ccc",
                  cursor: "pointer", background: "none",
                }}
              >
                🔄 Thử lại
              </button>
            )}
          </div>
        ) : (
          <ul className={styles.list}>
            {accounts.map((acc) => {
              const isActive  = acc.accountId === activeId;
              const isLoading = acc.accountId === loadingId;
              return (
                <li
                  key={acc.accountId}
                  className={`${styles.item} ${isActive ? styles.itemActive : ""}`}
                  onClick={() => handleOpenZalo(acc)}
                  title={`Mở Zalo: ${acc.name}`}
                >
                  <div className={styles.avatar}>
                    {acc.avatar
                      ? <img src={acc.avatar} alt="" className={styles.avatarImg} />
                      : <span className={styles.avatarText}>{acc.name?.[0] || "?"}</span>
                    }
                    <span className={`${styles.dot} ${acc.status === "Live" ? styles.dotLive : styles.dotOff}`} />
                  </div>
                  <div className={styles.info}>
                    <span className={styles.name}>{acc.name || "Unknown"}</span>
                    <span className={styles.phone}>{acc.phone || "—"}</span>
                  </div>
                  <div className={styles.actions}>
                    {isLoading ? (
                      <span className={styles.spinner} title="Đang mở..." />
                    ) : (
                      <>
                        <button
                          className={`${styles.btn} ${isActive ? styles.btnActive : ""}`}
                          onClick={(e) => { e.stopPropagation(); handleOpenZalo(acc); }}
                          title="Mở trong khung bên phải"
                        >⬜</button>
                        <button
                          className={styles.btn}
                          onClick={(e) => handleOpenNewTab(acc, e)}
                          title="Mở tab mới"
                        >↗</button>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {error && <div className={styles.errorToast}>⚠️ {error}</div>}
      </aside>

      {/* ── Main panel ── */}
      <main className={styles.main}>
        {!iframeUrl ? (
          <div className={styles.placeholder}>
            <div className={styles.placeholderIcon}>🌐</div>
            <p className={styles.placeholderText}>Chọn một tài khoản để mở Zalo Web</p>
            <p className={styles.placeholderSub}>Click vào nick bên trái hoặc nhấn ↗ để mở tab mới</p>
          </div>
        ) : (
          <>
            <div className={styles.topBar}>
              {activeAcc?.avatar
                ? <img src={activeAcc.avatar} alt="" className={styles.topAvatar} />
                : <span className={styles.topAvatarText}>{activeAcc?.name?.[0] || "?"}</span>
              }
              <span className={styles.topName}>{activeAcc?.name}</span>
              <span className={styles.topPhone}>{activeAcc?.phone}</span>
              <div className={styles.topActions}>
                <button className={styles.topBtn} onClick={() => setIframeUrl(null)} title="Đóng">✕</button>
                <button className={styles.topBtn} onClick={() => window.open(iframeUrl, "_blank")} title="Mở tab mới">
                  ↗ Tab mới
                </button>
              </div>
            </div>
            <div className={styles.iframeWrap}>
              <iframe
                key={iframeUrl}
                src={iframeUrl}
                title={`Zalo - ${activeAcc?.name}`}
                className={styles.iframe}
                allow="clipboard-read; clipboard-write"
              />
            </div>
          </>
        )}
      </main>
    </div>
  );
}