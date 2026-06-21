import React, { useEffect, useRef } from "react";

import axios from "axios";

import styles from "./ContextMenu.module.css";
import { API_URL } from "../config/backend";
import { getAuthHeaders } from "../utils/authHeaders";

const API = API_URL;

/**

 * ContextMenu

 * Props:

 *  x, y          — vị trí chuột

 *  account       — account object đang được click phải

 *  onClose       — đóng menu

 *  onRemove      — xóa account

 *  onLoginQr     — mở QR login cho account này (refresh session)

 *  onAccountUpdated — callback khi account được cập nhật (sau khi login QR thành công)

 */

export function ContextMenu({ x, y, account, onClose, onRemove, onLoginQr, onAccountUpdated }) {

  const ref = useRef(null);

  // Đóng khi click ngoài

  useEffect(() => {

    const handler = (e) => {

      if (ref.current && !ref.current.contains(e.target)) onClose();

    };

    document.addEventListener("mousedown", handler);

    return () => document.removeEventListener("mousedown", handler);

  }, [onClose]);

  // Điều chỉnh vị trí nếu ra ngoài viewport

  const style = {

    left: Math.min(x, window.innerWidth - 220),

    top: Math.min(y, window.innerHeight - 260),

  };

  // Polling để kiểm tra account đã được upgrade (Pending -> Live) chưa

  const pollAccountStatus = (accountId, maxAttempts = 30, interval = 3000) => {

    let attempts = 0;

    const timer = setInterval(async () => {

      attempts++;

      try {

        const headers = await getAuthHeaders();
        const { data } = await axios.get(`${API}/accounts`, { headers });

        if (data.success && Array.isArray(data.accounts)) {

          const updated = data.accounts.find((a) => a.accountId === accountId);

          if (updated && updated.status === "Live") {

            clearInterval(timer);

            if (onAccountUpdated) onAccountUpdated(updated);

          }

        }

      } catch (e) {

        console.warn("[pollAccountStatus] lỗi:", e.message);

      }

      if (attempts >= maxAttempts) {

        clearInterval(timer);

        console.warn("[pollAccountStatus] timeout sau", maxAttempts, "lần thử");

      }

    }, interval);

  };

  // Mở Zalo trên trình duyệt bằng cookie của tài khoản

  const handleOpenBrowser = async () => {

    onClose();

    try {

      const headers = await getAuthHeaders();
      const { data } = await axios.post(
        `${API}/accounts/${account.accountId}/open-browser`,
        {},
        { headers }
      );

      if (data.success) {

        // Puppeteer đã mở browser thành công

        if (data.mode === "qr-pending") {

          // Tài khoản đang Pending => bắt đầu polling chờ đăng nhập xong

          pollAccountStatus(account.accountId);

        }

        // mode === "cookie" => đã inject cookie, không cần làm gì thêm

        // mode === "reused" => browser cũ được focus lại

      } else {

        alert(data.error || "Không thể mở trình duyệt");

      }

    } catch (e) {

      alert("Lỗi: " + e.message);

    }

  };

  const items = [

    {

      icon: "🌐",

      label: "Mở Zalo trên trình duyệt",

      desc: "Đăng nhập sẵn bằng cookie",

      action: handleOpenBrowser,

      highlight: true,

    },

    {

      icon: "📱",

      label: "Đăng nhập lại bằng QR",

      desc: "Làm mới phiên đăng nhập",

      action: () => {

        onLoginQr(account);

        onClose();

      },

    },

    { divider: true },

    {

      icon: "📋",

      label: "Sao chép tên",

      action: () => {

        navigator.clipboard.writeText(account.name || "");

        onClose();

      },

      disabled: !account.name,

    },

    {

      icon: "📞",

      label: "Sao chép SĐT",

      action: () => {

        navigator.clipboard.writeText(account.phone || "");

        onClose();

      },

      disabled: !account.phone,

    },

    { divider: true },

    {

      icon: "🗑",

      label: "Xóa tài khoản",

      action: () => {

        onRemove(account.accountId);

        onClose();

      },

      danger: true,

    },

  ];

  return (

    <div className={styles.menu} style={style} ref={ref}>

      <div className={styles.menuHeader}>

        {account.avatar ? (

          <img src={account.avatar} alt="" className={styles.menuAvatar} />

        ) : (

          <div className={styles.menuAvatarPlaceholder}>

            {account.name?.[0] || account.phone?.[0] || "?"}

          </div>

        )}

        <div>

          <div className={styles.menuAccName}>{account.name || account.phone || "—"}</div>

          <div className={styles.menuAccPhone}>{account.phone || "—"}</div>

          <div

            className={styles.menuAccStatus}

            style={{ color: account.status === "Live" ? "#22c55e" : "#f59e0b", fontSize: 11 }}

          >

            {account.status === "Live" ? "● Đang hoạt động" : "● Chờ đăng nhập"}

          </div>

        </div>

      </div>

      <div className={styles.menuDivider} />

      {items.map((item, i) => {

        if (item.divider) return <div key={i} className={styles.menuDivider} />;

        return (

          <button

            key={i}

            className={[

              styles.menuItem,

              item.danger ? styles.danger : "",

              item.highlight ? styles.highlight : "",

              item.disabled ? styles.disabled : "",

            ].join(" ")}

            onClick={item.disabled ? undefined : item.action}

          >

            <span className={styles.menuItemIcon}>{item.icon}</span>

            <div className={styles.menuItemText}>

              <span className={styles.menuItemLabel}>{item.label}</span>

              {item.desc && (

                <span className={styles.menuItemDesc}>{item.desc}</span>

              )}

            </div>

          </button>

        );

      })}

    </div>

  );

}