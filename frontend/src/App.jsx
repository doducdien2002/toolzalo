// App.jsx
import React, { useEffect, useState, useCallback, useRef } from "react";
import { GroupInteraction } from "./components/GroupInteraction";
import { useSocket } from "./hooks/useSocket";
import { useStore } from "./store/useStore";
import { LoginModal } from "./components/LoginModal";
import { ContextMenu } from "./components/ContextMenu";
import { LoginPage } from "./components/LoginPage";
import { AuthProvider, useAuth } from "./AuthContext";
import styles from "./App.module.css";
import { MessageByPhone }   from "./components/MessageByPhone";
import { MessageByFriends } from "./components/MessageByFriends";
import { MessageByGroup }   from "./components/MessageByGroup";
import { ToastContainer }   from "./components/GroupInteraction";

/* ─────────────────────────────────────────────
   NAV STRUCTURE
   ───────────────────────────────────────────── */
const NAV = [
  {
    id: "account",
    icon: "👤",
    label: "Quản lý tài khoản",
    iconClass: "iconAccount",
    subs: [
      { id: "account-list", label: "Danh sách tài khoản" },
    ],
  },
  {
    id: "group",
    icon: "👥",
    label: "Chức năng nhóm",
    iconClass: "iconGroup",
    subs: [
      { id: "group-interact", label: "Tương tác nhóm" },
      { id: "group-link",     label: "Tương tác link nhóm" },
    ],
  },
  {
    id: "message",
    icon: "💬",
    label: "Chức năng nhắn tin",
    iconClass: "iconMessage",
    subs: [
      { id: "msg-phone",   label: "Theo số điện thoại" },
      { id: "msg-friends", label: "Theo bạn bè" },
      { id: "msg-group",   label: "Theo nhóm" },
    ],
  },
  {
    id: "friend",
    icon: "🔗",
    label: "Chức năng kết bạn",
    iconClass: "iconFriend",
    subs: [
      { id: "friend-add",    label: "Kết bạn" },
      { id: "friend-manage", label: "Quản lý kết bạn" },
    ],
  },
  {
    id: "util",
    icon: "🧩",
    label: "Tiện ích",
    iconClass: "iconUtil",
    subs: [
      { id: "util-misc", label: "Tiện ích khác" },
    ],
  },
];

/* ─────────────────────────────────────────────
   ACCOUNT DROPDOWN
   ───────────────────────────────────────────── */
function AccountDropdown({ socket, onAccountAdded }) {
  const { user }            = useAuth(); // ✅ lấy uid
  const accounts            = useStore((s) => s.accounts);
  const selectedAccountIds  = useStore((s) => s.selectedAccountIds);
  const toggleSelectAccount = useStore((s) => s.toggleSelectAccount);
  const fetchAccounts       = useStore((s) => s.fetchAccounts);
  const removeAccount       = useStore((s) => s.removeAccount);
  const addAccount          = useStore((s) => s.addAccount); // ✅

  const [open,      setOpen]      = useState(false);
  const [showLogin, setShowLogin] = useState(false);
  const [ctxMenu,   setCtxMenu]   = useState(null);
  const [qrRelogin, setQrRelogin] = useState(null);
  const ref = useRef(null);

  useEffect(() => {
    const h = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);

  const handleRightClick = useCallback((e, acc) => {
    e.preventDefault(); e.stopPropagation();
    setCtxMenu({ x: e.clientX, y: e.clientY, account: acc });
  }, []);

  const activeAcc = accounts.find(a => selectedAccountIds.includes(a.accountId));
  const selCount  = selectedAccountIds.length;

  return (
    <div className={styles.accDropWrap} ref={ref}>
      <button className={styles.accTrigger} onClick={() => setOpen(o => !o)}>
        {activeAcc ? (
          activeAcc.avatar
            ? <img src={activeAcc.avatar} alt="" className={styles.accTriggerAvatar} />
            : <div className={styles.accTriggerPlaceholder}>{activeAcc.name?.[0] || "?"}</div>
        ) : (
          <div className={styles.accTriggerPlaceholder}>👤</div>
        )}
        <div className={styles.accTriggerInfo}>
          <span className={styles.accTriggerName}>
            {activeAcc ? activeAcc.name : "Chưa có tài khoản"}
          </span>
          {activeAcc && (
            <span className={styles.accTriggerPhone}>{activeAcc.phone || "—"}</span>
          )}
        </div>
        {selCount > 0 && (
          <span className={styles.accTriggerBadge}>{selCount}/{accounts.length}</span>
        )}
        <span className={styles.accTriggerChevron} style={{ transform: open ? "rotate(180deg)" : "none" }}>▾</span>
      </button>

      {open && (
        <div className={styles.accPanel}>
          <div className={styles.accPanelHead}>
            <span>👤 Tài khoản</span>
            <span className={styles.accPanelCounter}><b>{selCount}</b>/{accounts.length}</span>
          </div>
          {accounts.length > 0 && (
            <div className={styles.accPanelHint}>💡 Chuột phải để xem tùy chọn</div>
          )}
          <div className={styles.accList}>
            {accounts.length === 0 && (
              <div className={styles.accEmpty}>
                <span>👤</span>
                <div>Chưa có tài khoản nào</div>
              </div>
            )}
            {accounts.map((acc, i) => {
              const sel = selectedAccountIds.includes(acc.accountId);
              return (
                <div
                  key={acc.accountId}
                  className={`${styles.accRow} ${sel ? styles.accRowSel : ""}`}
                  onClick={() => toggleSelectAccount(acc.accountId)}
                  onContextMenu={(e) => handleRightClick(e, acc)}
                >
                  <input type="checkbox" checked={sel} readOnly className={styles.accCheck}
                    onClick={e => e.stopPropagation()} onChange={() => toggleSelectAccount(acc.accountId)} />
                  <span className={styles.accIdx}>{i + 1}</span>
                  {acc.avatar
                    ? <img src={acc.avatar} alt="" className={styles.accAvatar} />
                    : <div className={styles.accAvatarPH}>{acc.name?.[0] || "?"}</div>
                  }
                  <div className={styles.accInfo}>
                    <span className={styles.accName}>{acc.name}</span>
                    <span className={styles.accPhone}>{acc.phone || "—"}</span>
                  </div>
                  <span className="badge badge-green" style={{ fontSize: 10, padding: "1px 6px" }}>{acc.status}</span>
                </div>
              );
            })}
          </div>
          <div className={styles.accPanelFoot}>
            <button className="btn btn-primary btn-sm" style={{ width: "100%" }}
              onClick={() => { setShowLogin(true); setOpen(false); }}>
              + Thêm tài khoản
            </button>
          </div>
        </div>
      )}

      {showLogin && (
        <LoginModal
          socket={socket}
          onClose={() => setShowLogin(false)}
          onSuccess={async (newAccount) => {
            // ✅ lưu vào Firestore đúng uid
            if (newAccount) await addAccount(user.uid, newAccount);
            else await fetchAccounts(user.uid);
            onAccountAdded && onAccountAdded();
          }}
        />
      )}
      {qrRelogin && (
        <LoginModal
          socket={socket}
          initialStep="qr"
          targetAccount={qrRelogin}
          onClose={() => setQrRelogin(null)}
          onSuccess={async (newAccount) => {
            if (newAccount) await addAccount(user.uid, newAccount);
            else await fetchAccounts(user.uid);
            setQrRelogin(null);
          }}
        />
      )}
      {ctxMenu && (
        <ContextMenu
          x={ctxMenu.x} y={ctxMenu.y} account={ctxMenu.account}
          onClose={() => setCtxMenu(null)}
          onRemove={(id) => removeAccount(id)}
          onLoginQr={(acc) => { setQrRelogin(acc); setCtxMenu(null); }}
        />
      )}
    </div>
  );
}

/* ─────────────────────────────────────────────
   USER BADGE
   ───────────────────────────────────────────── */
function UserBadge() {
  const { user, userInfo, logout } = useAuth();
  const [confirm, setConfirm] = useState(false);
  if (!user) return null;

  const displayName = userInfo?.displayName || user.displayName || user.email?.split("@")[0] || "User";

  let daysLeft = null;
  if (userInfo?.expiresAt) {
    const now     = new Date();
    const expires = userInfo.expiresAt.toDate();
    const diff    = Math.ceil((expires - now) / (1000 * 60 * 60 * 24));
    daysLeft = diff > 0 ? diff : 0;
  }

  return (
    <div className={styles.userBadge}>
      <div className={styles.userBadgeAvatar}>{displayName[0]?.toUpperCase()}</div>
      <div className={styles.userBadgeInfo}>
        <span className={styles.userBadgeName}>{displayName}</span>
        {daysLeft !== null && (
          <span
            className={styles.userBadgeDays}
            style={{ color: daysLeft <= 3 ? "#ef4444" : undefined }}
          >
            Còn {daysLeft} ngày
          </span>
        )}
      </div>
      {!confirm ? (
        <button className={styles.logoutBtn} onClick={() => setConfirm(true)} title="Đăng xuất">⎋</button>
      ) : (
        <div className={styles.logoutConfirm}>
          <span>Đăng xuất?</span>
          <button className={styles.logoutConfirmYes} onClick={logout}>Có</button>
          <button className={styles.logoutConfirmNo} onClick={() => setConfirm(false)}>Không</button>
        </div>
      )}
    </div>
  );
}

/* ─────────────────────────────────────────────
   PLACEHOLDER
   ───────────────────────────────────────────── */
function ComingSoon({ icon, label }) {
  return (
    <div className={styles.comingSoon}>
      <div className={styles.comingSoonIcon}>{icon}</div>
      <div className={styles.comingSoonTitle}>{label}</div>
      <div className={styles.comingSoonSub}>Tính năng đang phát triển</div>
    </div>
  );
}

/* ─────────────────────────────────────────────
   SIDEBAR
   ───────────────────────────────────────────── */
function Sidebar({ socket, activeNav, activeSub, onNavClick, onSubClick, running, collapsed, onToggle, mobileOpen, onMobileClose, onAccountAdded }) {
  const [expanded, setExpanded] = useState(() => {
    const init = {};
    NAV.forEach(n => { init[n.id] = false; });
    init["group"] = true;
    return init;
  });

  const handleNavClick = (nav) => {
    if (nav.subs?.length > 0) {
      setExpanded(prev => ({ ...prev, [nav.id]: !prev[nav.id] }));
    }
    onNavClick(nav.id);
  };

  const handleSubClick = (navId, subId) => {
    onSubClick(navId, subId);
    onMobileClose();
  };

  return (
    <>
      <div
        className={`${styles.sidebarOverlay} ${mobileOpen ? "" : styles.sidebarOverlayHidden}`}
        onClick={onMobileClose}
      />

      <div className={`${styles.sidebar} ${collapsed ? styles.sidebarCollapsed : ""} ${mobileOpen ? styles.sidebarMobileOpen : ""}`}>
        {/* ── Logo + Toggle ── */}
        <div className={styles.sidebarLogo}>
          <div className={styles.sidebarLogoCircle}>Z</div>
          {!collapsed && (
            <div className={styles.sidebarLogoText}>
              <div className={styles.sidebarBrand}>MAOFAST</div>
              <div className={styles.sidebarVersion}>Phần mềm tự động Zalo</div>
            </div>
          )}
          <button
            className={styles.sidebarToggleBtn}
            onClick={onToggle}
            title={collapsed ? "Mở rộng" : "Thu gọn"}
          >
            {collapsed ? "›" : "‹"}
          </button>
        </div>

        {/* ── Nav ── */}
        <div className={styles.sidebarNav}>
          {NAV.map(nav => {
            const isOpen   = expanded[nav.id] && !collapsed;
            const isActive = activeNav === nav.id;
            return (
              <div key={nav.id} className={styles.sidebarNavGroup}>
                <button
                  className={`${styles.sidebarItem} ${isActive ? styles.sidebarItemActive : ""}`}
                  onClick={() => handleNavClick(nav)}
                  title={collapsed ? nav.label : undefined}
                >
                  <span className={`${styles.sidebarItemIcon} ${styles[nav.iconClass]}`}>
                    {nav.icon}
                  </span>
                  {!collapsed && (
                    <>
                      <span className={styles.sidebarItemLabel}>{nav.label}</span>
                      {nav.subs?.length > 0 && (
                        <span className={`${styles.sidebarChevron} ${isOpen ? styles.sidebarChevronOpen : ""}`}>
                          ›
                        </span>
                      )}
                    </>
                  )}
                </button>

                {isOpen && (
                  <div className={styles.sidebarSubGroup}>
                    {nav.subs.map(sub => (
                      <button
                        key={sub.id}
                        className={`${styles.sidebarSub} ${activeSub === sub.id ? styles.sidebarSubActive : ""}`}
                        onClick={() => handleSubClick(nav.id, sub.id)}
                      >
                        <span className={styles.sidebarSubDot} />
                        <span className={styles.sidebarSubLabel}>{sub.label}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* ── Footer ── */}
        <div className={styles.sidebarFooter}>
          {!collapsed && (
            <>
              {running && (
                <div className={styles.runningBadge}>
                  <span className={styles.pulse} />
                  Đang chạy...
                </div>
              )}
              <AccountDropdown socket={socket} onAccountAdded={onAccountAdded} />
              <UserBadge />
            </>
          )}
          {collapsed && running && (
            <div className={styles.runningDot} title="Đang chạy...">
              <span className={styles.pulse} />
            </div>
          )}
        </div>
      </div>
    </>
  );
}

/* ─────────────────────────────────────────────
   MAIN APP
   ───────────────────────────────────────────── */
function MainApp() {
  const socket          = useSocket();
  const fetchAccounts   = useStore((s) => s.fetchAccounts);
  const loadBatchConfig = useStore((s) => s.loadBatchConfig);
  const running         = useStore((s) => s.running);
  const { user }        = useAuth();

  const [activeNav,  setActiveNav]  = useState("group");
  const [activeSub,  setActiveSub]  = useState("group-interact");
  const [collapsed,  setCollapsed]  = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  // ✅ fetchAccounts theo uid
  useEffect(() => {
    if (user?.uid) fetchAccounts(user.uid);
  }, [user?.uid, fetchAccounts]);

  // ✅ loadBatchConfig theo uid
  useEffect(() => {
    if (user?.uid) loadBatchConfig(user.uid);
  }, [user?.uid, loadBatchConfig]);

  const isMobile = () => window.innerWidth < 640;

  const handleToggle = () => {
    if (isMobile()) setMobileOpen(o => !o);
    else            setCollapsed(c => !c);
  };

  const handleNavClick = (navId) => {
    const nav = NAV.find(n => n.id === navId);
    setActiveNav(navId);
    if (nav?.subs?.length) setActiveSub(nav.subs[0].id);
  };

  const handleSubClick = (navId, subId) => {
    setActiveNav(navId);
    setActiveSub(subId);
  };

  const handleAccountAdded = () => {
    setActiveNav("account");
    setActiveSub("account-list");
  };

  const currentNavObj = NAV.find(n => n.id === activeNav);
  const currentSubObj = currentNavObj?.subs?.find(s => s.id === activeSub);

  const renderContent = () => {
    switch (activeSub) {
      case "account-list":   return <AccountListPanel socket={socket} onAccountAdded={handleAccountAdded} />;
      case "group-interact": return <GroupInteraction socket={socket} />;
      case "group-link":     return <ComingSoon icon="🔗" label="Tương tác với link nhóm" />;
      case "msg-phone":      return <MessageByPhone   socket={socket} />;
      case "msg-friends":    return <MessageByFriends socket={socket} />;
      case "msg-group":      return <MessageByGroup   socket={socket} />;
      case "friend-add":     return <ComingSoon icon="➕" label="Kết bạn" />;
      case "friend-manage":  return <ComingSoon icon="📂" label="Quản lý kết bạn" />;
      case "util-misc":      return <ComingSoon icon="⚙️" label="Tiện ích khác" />;
      default:               return null;
    }
  };

  return (
    <div className={styles.app}>
      <Sidebar
        socket={socket}
        activeNav={activeNav}
        activeSub={activeSub}
        onNavClick={handleNavClick}
        onSubClick={handleSubClick}
        running={running}
        collapsed={collapsed}
        onToggle={handleToggle}
        mobileOpen={mobileOpen}
        onMobileClose={() => setMobileOpen(false)}
        onAccountAdded={handleAccountAdded}
      />

      <div className={styles.mainArea}>
        <div className={styles.topBar}>
          <button className={styles.topBarToggle} onClick={handleToggle} title="Menu">☰</button>
          <div className={styles.breadcrumb}>
            <span className={styles.breadcrumbNav}>{currentNavObj?.icon} {currentNavObj?.label}</span>
            {currentSubObj && (
              <>
                <span className={styles.breadcrumbSep}>›</span>
                <span className={styles.breadcrumbSub}>{currentSubObj.label}</span>
              </>
            )}
          </div>
        </div>

        <div className={styles.content}>
          {renderContent()}
        </div>
      </div>

      <ToastContainer /> {/* ✅ ngoài mainArea, dùng chung toàn app */}
    </div>
  );
}

/* ─────────────────────────────────────────────
   AUTH GATE
   ───────────────────────────────────────────── */
function AppContent() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div style={{
        minHeight: "100vh", background: "#0d0d14",
        display: "flex", alignItems: "center", justifyContent: "center",
        flexDirection: "column", gap: 14,
      }}>
        <div style={{
          width: 32, height: 32,
          border: "3px solid rgba(255,255,255,0.1)",
          borderTopColor: "#0084ff",
          borderRadius: "50%",
          animation: "spin 0.7s linear infinite",
        }} />
        <span style={{ color: "rgba(255,255,255,0.3)", fontSize: 13 }}>Đang tải...</span>
        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      </div>
    );
  }

  if (!user) return <LoginPage />;
  return <MainApp />;
}

export default function App() {
  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  );
}

/* ─────────────────────────────────────────────
   ACCOUNT LIST PANEL
   ───────────────────────────────────────────── */
function AccountListPanel({ socket, onAccountAdded }) {
  const { user }            = useAuth(); // ✅
  const accounts            = useStore((s) => s.accounts);
  const selectedAccountIds  = useStore((s) => s.selectedAccountIds);
  const toggleSelectAccount = useStore((s) => s.toggleSelectAccount);
  const fetchAccounts       = useStore((s) => s.fetchAccounts);
  const removeAccount       = useStore((s) => s.removeAccount);
  const addAccount          = useStore((s) => s.addAccount); // ✅

  const [showLogin, setShowLogin] = useState(false);
  const [ctxMenu,   setCtxMenu]   = useState(null);
  const [qrRelogin, setQrRelogin] = useState(null);

  const handleRightClick = useCallback((e, acc) => {
    e.preventDefault();
    setCtxMenu({ x: e.clientX, y: e.clientY, account: acc });
  }, []);

  const allSelected = accounts.length > 0 && selectedAccountIds.length === accounts.length;
  const toggleAll   = () => accounts.forEach(a => {
    const sel = selectedAccountIds.includes(a.accountId);
    if (allSelected ? sel : !sel) toggleSelectAccount(a.accountId);
  });

  return (
    <div className={styles.accountPage}>
      <div className={styles.accountPageHeader}>
        <div className={styles.accountPageTitle}>👤 Danh sách tài khoản</div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <span style={{ fontSize: 12, color: "var(--text3)" }}>
            <b>{selectedAccountIds.length}</b>/{accounts.length} đã chọn
          </span>
          <button className="btn btn-primary btn-sm" onClick={() => setShowLogin(true)}>
            + Thêm tài khoản
          </button>
        </div>
      </div>

      {accounts.length > 0 && (
        <div className={styles.accountPageHint}>💡 Chuột phải lên tài khoản để xem tùy chọn</div>
      )}

      <div className={styles.accountPageTable}>
        <table className={styles.accTable}>
          <thead>
            <tr>
              <th style={{ width: 32 }}>
                <input type="checkbox" checked={allSelected} onChange={toggleAll} />
              </th>
              <th style={{ width: 36 }}>#</th>
              <th style={{ width: 40 }}>Ảnh</th>
              <th>Tên</th>
              <th style={{ width: 130 }}>SĐT</th>
              <th style={{ width: 80 }}>Trạng thái</th>
            </tr>
          </thead>
          <tbody>
            {accounts.length === 0 && (
              <tr>
                <td colSpan={6} className={styles.accTableEmpty}>
                  <div>👤</div>
                  <div style={{ marginBottom: 12, color: "var(--text3)", fontSize: 13 }}>
                    Chưa có tài khoản nào
                  </div>
                  <button className="btn btn-primary btn-sm" onClick={() => setShowLogin(true)}>
                    + Thêm tài khoản
                  </button>
                </td>
              </tr>
            )}
            {accounts.map((acc, i) => {
              const sel = selectedAccountIds.includes(acc.accountId);
              return (
                <tr
                  key={acc.accountId}
                  className={sel ? styles.accTableRowSel : ""}
                  onContextMenu={(e) => handleRightClick(e, acc)}
                  onClick={() => toggleSelectAccount(acc.accountId)}
                >
                  <td onClick={e => e.stopPropagation()}>
                    <input type="checkbox" checked={sel} onChange={() => toggleSelectAccount(acc.accountId)} />
                  </td>
                  <td style={{ fontSize: 12, color: "var(--text3)", textAlign: "center" }}>{i + 1}</td>
                  <td>
                    {acc.avatar
                      ? <img src={acc.avatar} alt="" className={styles.accTableAvatar} />
                      : <div className={styles.accTableAvatarPH}>{acc.name?.[0] || "?"}</div>
                    }
                  </td>
                  <td><div className={styles.accTableName}>{acc.name}</div></td>
                  <td style={{ fontSize: 12, color: "var(--text2)", fontFamily: "monospace" }}>{acc.phone || "—"}</td>
                  <td><span className="badge badge-green">{acc.status}</span></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {showLogin && (
        <LoginModal
          socket={socket}
          onClose={() => setShowLogin(false)}
          onSuccess={async (newAccount) => {
            // ✅ lưu Firestore đúng uid
            if (newAccount) await addAccount(user.uid, newAccount);
            else await fetchAccounts(user.uid);
            onAccountAdded && onAccountAdded();
          }}
        />
      )}
      {qrRelogin && (
        <LoginModal
          socket={socket}
          initialStep="qr"
          targetAccount={qrRelogin}
          onClose={() => setQrRelogin(null)}
          onSuccess={async (newAccount) => {
            if (newAccount) await addAccount(user.uid, newAccount);
            else await fetchAccounts(user.uid);
            setQrRelogin(null);
          }}
        />
      )}
      {ctxMenu && (
        <ContextMenu
          x={ctxMenu.x} y={ctxMenu.y} account={ctxMenu.account}
          onClose={() => setCtxMenu(null)}
          onRemove={(id) => removeAccount(id)}
          onLoginQr={(acc) => { setQrRelogin(acc); setCtxMenu(null); }}
        />
      )}
    </div>
  );
}