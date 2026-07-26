// App.jsx
import React, { useEffect, useState, useCallback, useMemo, useRef } from "react";
import { updateProfile } from "firebase/auth";
import { doc, setDoc } from "firebase/firestore";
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
import { GroupSeeding }     from "./components/GroupSeeding";
import { ToastContainer }   from "./components/GroupInteraction";
import GroupSearch from "./components/GroupSearch";
import { ZaloBrowser } from "./components/ZaloBrowser";
import { AdminLicensePanel } from "./components/AdminLicensePanel";
import { JoinGroup } from "./components/JoinGroup";
import  GroupFilter  from "./components/GroupFilter";
import  InviteToGroup  from "./components/InviteToGroup";   
import  InviteToGroupNguoiLa  from "./components/InviteToGroupNguoiLa";
import  Banggia  from "./components/Banggia";
import { UsageGuide } from "./components/UsageGuide";
import { db } from "./firebase";
import maofast from "./components/maofast.jpg";
const LOGO_SRC = maofast;
const NAV = [
  {
    id: "account",
    icon: "👤",
    label: "Quản Lý Tài Khoản",
    iconClass: "iconAccount",
    subs: [{ id: "account-list", label: "Danh Sách Tài Khoản" }],
  },
  {
    id: "group",
    icon: "👥",
    label: "Chức Năng Nhóm",
    iconClass: "iconGroup",
    subs: [
      { id: "group-interact", label: "Tương Tác Nhóm" },
      { id: "group-join",     label: "Tham Gia Nhóm" },
      { id: "group-filter",     label: "Tìm Kiếm Nhóm" }, 
      { id: "group-add-member",     label: "Mời Bạn Bè Vào Nhóm" },
      { id: "group-add-user",     label: "Mời Người Lạ Vào Nhóm" },
    ],
  },
  {
    id: "message",
    icon: "📩",
    label: "Chức Năng Nhắn Tin",
    iconClass: "iconMessage",
    subs: [
      { id: "msg-phone",   label: "Theo Số Điện Thoại" },
      { id: "msg-friends", label: "Theo Bạn Bè" },
      { id: "msg-group",   label: "Theo Nhóm" },
      { id: "msg-seeding", label: "Seeding Nhóm" },
    ],
  },
   {
    id: "thongtin",
    icon: "➕",
    label: "Tiện Ích & Hỗ Trợ",
    iconClass: "iconUtil",
    subs: [
      { id: "friend-add",        label: "Hướng Dẫn Sử Dụng" },
      { id: "bang-gia", label: "Bảng Giá" },
       { id: "chat", label: "Quản Lý Nhắn Tin" },
    ],
  },
];

function isAdminUser(userInfo, user) {
  return !!(
    userInfo?.isAdmin ||
    userInfo?.admin ||
    userInfo?.role === "admin" ||
    userInfo?.roles?.includes?.("admin") ||
    user?.email === "admin@maofast.vn"
  );
}

function buildNav(userInfo, user) {
  if (!isAdminUser(userInfo, user)) return NAV;
  return [
    ...NAV,
    {
      id: "admin",
      icon: "🛡️",
      label: "Quản Trị",
      iconClass: "iconUtil",
      subs: [{ id: "admin-licenses", label: "Quản Lý Key" }],
    },
  ];
}
 
/* ─────────────────────────────────────────────
   CONNECTION BANNER
   ───────────────────────────────────────────── */
function ConnectionBanner({ status }) {
  if (status === "ready") return null;
  const isError = status === "error";
 
  return (
    <div style={{
      position:     "fixed",
      bottom:       16,
      right:        16,
      zIndex:       9999,
      background:   isError ? "#1e1518" : "#1c1f2e",
      border:       `0.5px solid ${isError ? "#4a2030" : "#2e3650"}`,
      color:        isError ? "#e8909a" : "#a8b4d0",
      padding:      "9px 14px",
      borderRadius: 10,
      fontSize:     12.5,
      display:      "flex",
      alignItems:   "center",
      gap:          10,
      maxWidth:     260,
    }}>
      <span style={{
        width:        7,
        height:       7,
        borderRadius: "50%",
        background:   isError ? "#E24B4A" : "#EF9F27",
        flexShrink:   0,
        ...(isError ? {} : { animation: "cbPulse 1.6s ease-in-out infinite" }),
      }} />
      <span style={{ fontSize: 15, opacity: 0.65, display: "flex", alignItems: "center" }}>
        🖥️
      </span>
      <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
        <span style={{ fontWeight: 500, fontSize: 12.5, lineHeight: 1.3 }}>
          {isError ? "Không thể kết nối" : "Đang kết nối server"}
        </span>
        <span style={{ fontSize: 11, opacity: 0.5 }}>
          {isError ? "Tải lại trang để thử lại" : "Vui lòng chờ..."}
        </span>
      </div>
      <style>{`@keyframes cbPulse { 0%,100%{opacity:1;transform:scale(1)} 50%{opacity:.35;transform:scale(.85)} }`}</style>
    </div>
  );
}
 
/* ─────────────────────────────────────────────
   ACCOUNT DROPDOWN
   ───────────────────────────────────────────── */
function AccountDropdown({ socket, onAccountAdded }) {
  const { user }            = useAuth();
  const accounts            = useStore((s) => s.accounts);
  const selectedAccountIds  = useStore((s) => s.selectedAccountIds);
  const toggleSelectAccount = useStore((s) => s.toggleSelectAccount);
  const fetchAccounts       = useStore((s) => s.fetchAccounts);
  const removeAccount       = useStore((s) => s.removeAccount);
 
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
          uid={user?.uid}
          onClose={() => setShowLogin(false)}
          onSuccess={async () => {
            await fetchAccounts(user.uid);
            onAccountAdded && onAccountAdded();
          }}
        />
      )}
      {qrRelogin && (
        <LoginModal
          socket={socket}
          uid={user?.uid}
          initialStep="qr"
          targetAccount={qrRelogin}
          onClose={() => setQrRelogin(null)}
          onSuccess={async () => {
            await fetchAccounts(user.uid);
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
 
function toLicenseDate(value) {
  if (!value) return null;
  if (typeof value.toDate === "function") return value.toDate();
  if (typeof value === "object" && typeof value.seconds === "number") {
    return new Date(value.seconds * 1000);
  }
  if (typeof value === "number") {
    return new Date(value < 1e12 ? value * 1000 : value);
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function getRemainingLicenseDays(expiresAt) {
  const expires = toLicenseDate(expiresAt);
  if (!expires) return null;
  return Math.max(0, Math.ceil((expires.getTime() - Date.now()) / 86400000));
}

function resizeAvatarFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Không đọc được file ảnh."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("File ảnh không hợp lệ."));
      img.onload = () => {
        const size = 160;
        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d");
        canvas.width = size;
        canvas.height = size;

        const scale = Math.max(size / img.width, size / img.height);
        const width = img.width * scale;
        const height = img.height * scale;
        const x = (size - width) / 2;
        const y = (size - height) / 2;

        ctx.fillStyle = "#0f172a";
        ctx.fillRect(0, 0, size, size);
        ctx.drawImage(img, x, y, width, height);
        resolve(canvas.toDataURL("image/jpeg", 0.82));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

/* ─────────────────────────────────────────────
   USER BADGE
   ───────────────────────────────────────────── */
function UserBadge() {
  const { user, userInfo, logout } = useAuth();
  const [confirm, setConfirm] = useState(false);
  const [editing, setEditing] = useState(false);
  const [nameDraft, setNameDraft] = useState("");
  const [avatarDraft, setAvatarDraft] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState("");
  if (!user) return null;
 
  const displayName = userInfo?.displayName || user.displayName || user.email?.split("@")[0] || "User";
  const avatarUrl = userInfo?.avatarUrl || userInfo?.photoURL || user.photoURL || "";
 
  const daysLeft = getRemainingLicenseDays(userInfo?.expiresAt);

  const openEditor = () => {
    setConfirm(false);
    setNameDraft(displayName);
    setAvatarDraft(avatarUrl);
    setProfileError("");
    setEditing(true);
  };

  const handleAvatarFile = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setProfileError("");
    try {
      const dataUrl = await resizeAvatarFile(file);
      setAvatarDraft(dataUrl);
    } catch (err) {
      setProfileError(err.message || "Không xử lý được ảnh.");
    } finally {
      event.target.value = "";
    }
  };

  const saveProfile = async () => {
    const nextName = nameDraft.trim() || displayName;
    const nextAvatar = avatarDraft.trim();
    const authPhotoURL = /^https?:\/\//i.test(nextAvatar) && nextAvatar.length <= 1000
      ? nextAvatar
      : null;

    setSavingProfile(true);
    setProfileError("");
    try {
      await updateProfile(user, {
        displayName: nextName,
        photoURL: authPhotoURL,
      });
      await setDoc(doc(db, "users", user.uid), {
        displayName: nextName,
        photoURL: nextAvatar,
        avatarUrl: nextAvatar,
        updatedAt: new Date().toISOString(),
      }, { merge: true });
      setEditing(false);
    } catch (err) {
      setProfileError(err.message || "Không lưu được hồ sơ.");
    } finally {
      setSavingProfile(false);
    }
  };
 
  return (
    <div className={styles.userBadgeWrap}>
      <div className={styles.userBadge}>
      <button className={styles.userBadgeProfileBtn} onClick={openEditor} title="Đổi tên và avatar">
        {avatarUrl ? (
          <img src={avatarUrl} alt="" className={styles.userBadgeAvatarImg} />
        ) : (
          <div className={styles.userBadgeAvatar}>{displayName[0]?.toUpperCase()}</div>
        )}
      </button>
      <div className={styles.userBadgeInfo}>
        <button className={styles.userBadgeNameBtn} onClick={openEditor} title="Đổi tên và avatar">
          <span className={styles.userBadgeName}>{displayName}</span>
        </button>
        {daysLeft !== null && (
          <span className={styles.userBadgeDays} style={{ color: daysLeft <= 3 ? "#ef4444" : undefined }}>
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
      {editing && (
        <div className={styles.profileEditor}>
          <div className={styles.profileEditorTitle}>Hồ sơ tài khoản</div>
          <label className={styles.profileEditorField}>
            <span>Tên hiển thị</span>
            <input value={nameDraft} onChange={(e) => setNameDraft(e.target.value)} />
          </label>
          <label className={styles.profileEditorField}>
            <span>Link avatar</span>
            <input value={avatarDraft} onChange={(e) => setAvatarDraft(e.target.value)} placeholder="https://..." />
          </label>
          <label className={styles.profileFileBtn}>
            Chọn ảnh
            <input type="file" accept="image/*" onChange={handleAvatarFile} />
          </label>
          {avatarDraft && <img src={avatarDraft} alt="" className={styles.profilePreview} />}
          {profileError && <div className={styles.profileEditorError}>{profileError}</div>}
          <div className={styles.profileEditorActions}>
            <button onClick={() => setEditing(false)} disabled={savingProfile}>Hủy</button>
            <button onClick={saveProfile} disabled={savingProfile}>{savingProfile ? "Đang lưu..." : "Lưu"}</button>
          </div>
        </div>
      )}
    </div>
  );
}

function LicenseStatusBadge() {
  const { userInfo } = useAuth();
  const days = getRemainingLicenseDays(userInfo?.expiresAt);

  if (days === null) {
    return <div className={styles.licenseTopBadgeMuted}>Chưa có hạn dùng</div>;
  }

  const urgent = days <= 3;

  return (
    <div className={`${styles.licenseTopBadge} ${urgent ? styles.licenseTopBadgeUrgent : ""}`}>
      <span className={styles.licenseTopLabel}>Hạn dùng</span>
      <span className={styles.licenseTopDays}>{days} ngày</span>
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
function Sidebar({ socket, navItems, activeNav, activeSub, onNavClick, onSubClick, running, collapsed, onToggle, mobileOpen, onMobileClose, onAccountAdded }) {
  const [expanded, setExpanded] = useState(() => {
    const init = {};
    (navItems || NAV).forEach(n => { init[n.id] = false; });
    init["group"] = true;
    return init;
  });
 
  const handleNavClick = (nav) => {
    if (nav.subs?.length > 0) setExpanded(prev => ({ ...prev, [nav.id]: !prev[nav.id] }));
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
 
        {/* ── LOGO ── */}
        <div className={styles.sidebarLogo}>
          {collapsed ? (
            <img src={LOGO_SRC} alt="Logo" style={{ width: 36, height: 36, objectFit: "cover", borderRadius: "50%" }} />
          ) : (
            <>
              <img src={LOGO_SRC} alt="Logo" style={{ height: 44, width: 44, objectFit: "cover", borderRadius: "50%", flexShrink: 0 }} />
              <div className={styles.sidebarLogoText}>
                <div className={styles.sidebarBrand}>MAOFAST</div>
                <div className={styles.sidebarVersion}>Phần mềm tự động Zalo</div>
              </div>
            </>
          )}
          <button className={styles.sidebarToggleBtn} onClick={onToggle} title={collapsed ? "Mở rộng" : "Thu gọn"}>
            {collapsed ? "›" : "‹"}
          </button>
        </div>
 
        <div className={styles.sidebarNav}>
          {(navItems || NAV).map(nav => {
            const isOpen   = expanded[nav.id] && !collapsed;
            const isActive = activeNav === nav.id;
            return (
              <div key={nav.id} className={styles.sidebarNavGroup}>
                <button
                  className={`${styles.sidebarItem} ${isActive ? styles.sidebarItemActive : ""}`}
                  onClick={() => handleNavClick(nav)}
                  title={collapsed ? nav.label : undefined}
                >
                  <span className={`${styles.sidebarItemIcon} ${styles[nav.iconClass]}`}>{nav.icon}</span>
                  {!collapsed && (
                    <>
                      <span className={styles.sidebarItemLabel}>{nav.label}</span>
                      {nav.subs?.length > 0 && (
                        <span className={`${styles.sidebarChevron} ${isOpen ? styles.sidebarChevronOpen : ""}`}>›</span>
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
  const { socket, status } = useSocket();
 
  const running  = useStore((s) => s.running);
  const { user, userInfo } = useAuth();
  const navItems = useMemo(() => buildNav(userInfo, user), [userInfo, user]);
 
  const [activeNav,  setActiveNav]  = useState("group");
  const [activeSub,  setActiveSub]  = useState("group-interact");
  const [collapsed,  setCollapsed]  = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  // ── FIX: gọi setCurrentUid TRƯỚC — load sentLog từ Firestore ngay khi login ──
  useEffect(() => {
    if (!user?.uid) return;
    useStore.getState().setCurrentUid(user.uid);
    useStore.getState().fetchAccounts(user.uid);
    useStore.getState().loadBatchConfig(user.uid);
  }, [user?.uid]);
  // ─────────────────────────────────────────────────────────────────────────────
 
  const isMobile = () => window.innerWidth < 640;
 
  const handleToggle = () => {
    if (isMobile()) setMobileOpen(o => !o);
    else            setCollapsed(c => !c);
  };
 
  const handleNavClick = (navId) => {
    const nav = navItems.find(n => n.id === navId);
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
 
  const currentNavObj = navItems.find(n => n.id === activeNav);
  const currentSubObj = currentNavObj?.subs?.find(s => s.id === activeSub);
 
  const renderContent = () => {
    switch (activeSub) {
      case "account-list":      return <AccountListPanel socket={socket} onAccountAdded={handleAccountAdded} />;
      case "group-interact":    return <GroupInteraction socket={socket} />;
      case "group-join":        return <JoinGroup socket={socket} />; 
      case "group-filter":      return <GroupFilter socket={socket} />;
      case "group-add-member":  return <InviteToGroup socket={socket} />;
      case "group-add-user":    return <InviteToGroupNguoiLa socket={socket} />;
      case "bang-gia":          return <Banggia socket={socket} />;
      case "msg-phone":         return <MessageByPhone   socket={socket} />;
      case "msg-friends":       return <MessageByFriends socket={socket} />;
      case "msg-group":         return <MessageByGroup   socket={socket} />;
      case "msg-seeding":       return <GroupSeeding     socket={socket} />;
      case "friend-add":        return <UsageGuide />;
      case "friend-manage":     return <ComingSoon icon="📂" label="Quản lý kết bạn" />;
      case "util-search-group": return <GroupSearch />;
      case "chat": return <ZaloBrowser socket={socket} />;
      case "admin-licenses":    return isAdminUser(userInfo, user)
        ? <AdminLicensePanel currentUser={user} />
        : <ComingSoon icon="🔒" label="Không có quyền truy cập" />;
      default:                  return null;
    }
  };
 
  return (
    <div className={styles.app}>
      <Sidebar
        socket={socket}
        navItems={navItems}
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
          <div className={styles.topBarSpacer} />
          <LicenseStatusBadge />
        </div>
        <div className={styles.content}>
          {renderContent()}
        </div>
      </div>
 
      <ToastContainer />
      <ConnectionBanner status={status} />
    </div>
  );
}
 
/* ─────────────────────────────────────────────
   AUTH GATE
   ───────────────────────────────────────────── */
function AppContent() {
  const { user, loading, kickedOut, kickReason } = useAuth();
 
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
 
  if (kickedOut) {
    return (
      <div style={{
        minHeight: "100vh", background: "#0d0d14",
        display: "flex", alignItems: "center", justifyContent: "center",
        flexDirection: "column", gap: 14,
      }}>
        <span style={{ fontSize: 40 }}>🔒</span>
        <span style={{ color: "#ef4444", fontSize: 15, fontWeight: 600 }}>
          {kickReason || "Tài khoản đã bị đăng xuất"}
        </span>
        <span style={{ color: "rgba(255,255,255,0.4)", fontSize: 13 }}>
          Vui lòng đăng nhập lại
        </span>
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
  const { user }            = useAuth();
  const accounts            = useStore((s) => s.accounts);
  const selectedAccountIds  = useStore((s) => s.selectedAccountIds);
  const toggleSelectAccount = useStore((s) => s.toggleSelectAccount);
  const fetchAccounts       = useStore((s) => s.fetchAccounts);
  const removeAccount       = useStore((s) => s.removeAccount);
 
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
              <th style={{ width: 32 }}><input type="checkbox" checked={allSelected} onChange={toggleAll} /></th>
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
                  <div style={{ marginBottom: 12, color: "var(--text3)", fontSize: 13 }}>Chưa có tài khoản nào</div>
                  <button className="btn btn-primary btn-sm" onClick={() => setShowLogin(true)}>+ Thêm tài khoản</button>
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
          uid={user?.uid}
          onClose={() => setShowLogin(false)}
          onSuccess={async () => {
            await fetchAccounts(user.uid);
            onAccountAdded && onAccountAdded();
          }}
        />
      )}
      {qrRelogin && (
        <LoginModal
          socket={socket}
          uid={user?.uid}
          initialStep="qr"
          targetAccount={qrRelogin}
          onClose={() => setQrRelogin(null)}
          onSuccess={async () => {
            await fetchAccounts(user.uid);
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
