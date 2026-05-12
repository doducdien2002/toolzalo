import React, { useState, useCallback, useEffect } from "react";
import { useStore } from "../store/useStore";
import axios from "axios";
import styles from "./ZaloBrowser.module.css";

const API = `${"https://toolzalo.onrender.com"}/api`;

export function ZaloBrowser() {
  const storeAccounts = useStore((s) => s.accounts);

  // Accounts lấy trực tiếp từ backend (có đúng accountId mà backend đang dùng)
  const [backendAccounts, setBackendAccounts] = useState([]);
  const [activeId,  setActiveId]  = useState(null);
  const [iframeUrl, setIframeUrl] = useState(null);
  const [loadingId, setLoadingId] = useState(null);
  const [error,     setError]     = useState(null);

  // Lấy accounts từ backend khi component mount hoặc storeAccounts thay đổi
  useEffect(() => {
    const fetchBackendAccounts = async () => {
      try {
        const res = await axios.get(`${API}/accounts`);
        if (res.data?.success && Array.isArray(res.data.accounts)) {
          setBackendAccounts(res.data.accounts);
        }
      } catch (err) {
        console.error("[ZaloBrowser] fetchBackendAccounts lỗi:", err.message);
        // Fallback: dùng storeAccounts nếu backend không trả về
        setBackendAccounts(storeAccounts);
      }
    };
    fetchBackendAccounts();
  }, [storeAccounts]);

  // Merge thông tin: ưu tiên avatar/name từ store (đẹp hơn), dùng accountId từ backend
  const accounts = backendAccounts.map(backendAcc => {
    // Tìm account tương ứng trong store theo phone hoặc name để lấy avatar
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
      if (res.data?.success) {
        window.open(res.data.url, "_blank");
      }
    } catch (err) {
      console.error("open new tab error:", err.message);
    }
  }, []);

  const activeAcc = accounts.find(a => a.accountId === activeId);

  return (
    <div className={styles.wrap}>
      {/* ── Sidebar ── */}
      <aside className={styles.sidebar}>
        <div className={styles.sidebarHeader}>
          <span className={styles.sidebarTitle}>🌐 Trình duyệt Zalo</span>
          <span className={styles.sidebarCount}>{accounts.length} nick</span>
        </div>

        {accounts.length === 0 ? (
          <div className={styles.empty}>
            <span>👤</span>
            <p>Chưa có tài khoản nào</p>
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
                        >
                          ⬜
                        </button>
                        <button
                          className={styles.btn}
                          onClick={(e) => handleOpenNewTab(acc, e)}
                          title="Mở tab mới"
                        >
                          ↗
                        </button>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {error && (
          <div className={styles.errorToast}>
            ⚠️ {error}
          </div>
        )}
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
                <button
                  className={styles.topBtn}
                  onClick={() => setIframeUrl(null)}
                  title="Đóng"
                >
                  ✕
                </button>
                <button
                  className={styles.topBtn}
                  onClick={() => window.open(iframeUrl, "_blank")}
                  title="Mở tab mới"
                >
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