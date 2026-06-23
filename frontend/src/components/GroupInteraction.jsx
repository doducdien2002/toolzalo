import React, { useState, useEffect, useRef } from "react";
import { useStore } from "../store/useStore";
import { useAuth } from "../AuthContext";
import { SchedulerModal } from "./SchedulerModal";
import { API_URL } from "../config/backend";
import styles from "./GroupInteraction.module.css";

function roleLabel(role) {
  if (role === "Trưởng nhóm") return <span className="tag-role-0">👑 Trưởng nhóm</span>;
  if (role === "Phó nhóm") return <span className="tag-role-1">⭐ Phó nhóm</span>;
  return <span className="tag-role-2">Thành viên</span>;
}

function StatusCell({ statusObj, isSent, sentDetail }) {
  if (statusObj) {
    const { badges = [], status } = statusObj;

    if (badges.length > 0) {
      return (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 3 }}>
          {badges.map((b, i) => (
            <span
              key={i}
              className={b.success ? "badge badge-green" : "badge badge-red"}
              title={b.message}
              style={{ cursor: "default", whiteSpace: "nowrap" }}
            >
              {b.label} {b.icon}
            </span>
          ))}
        </div>
      );
    }

    return (
      <span
        className={
          status === "success"
            ? "badge badge-green"
            : status === "error"
              ? "badge badge-red"
              : "badge badge-yellow"
        }
      >
        {statusObj.label}
      </span>
    );
  }

  if (isSent && sentDetail?.badges?.length > 0) {
    return (
      <div style={{ display: "flex", flexWrap: "wrap", gap: 3 }}>
        {sentDetail.badges.map((b, i) => (
          <span
            key={i}
            className="badge badge-green"
            title={`${b.message || "Thành công"}${sentDetail.accountName ? ` — ${sentDetail.accountName}` : ""}`}
            style={{ cursor: "default", whiteSpace: "nowrap", opacity: 0.85 }}
          >
            {b.label} ✓
          </span>
        ))}
      </div>
    );
  }

  if (isSent) {
    return (
      <span
        className="badge badge-green"
        style={{ opacity: 0.75, fontSize: 11 }}
        title="Đã được nhắn tin trước đó"
      >
        📬 Đã nhắn tin
      </span>
    );
  }

  return <span className={styles.pending}>—</span>;
}

function useCountdown(running, delayMin, delayMax) {
  const [countdown, setCountdown] = useState(0);
  const timerRef = useRef(null);

  useEffect(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }

    if (!running) {
      setCountdown(0);
      return;
    }

    const getNextSeconds = () => {
      const min = Math.max(1, Number(delayMin) || 1);
      const max = Math.max(min, Number(delayMax) || min);
      return Math.round(min + Math.random() * (max - min));
    };

    let current = getNextSeconds();
    setCountdown(current);

    timerRef.current = setInterval(() => {
      current -= 1;

      if (current <= 0) {
        current = getNextSeconds();
      }

      setCountdown(current);
    }, 1000);

    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [running, delayMin, delayMax]);

  return countdown;
}

function MultiLinkInput({ groupLinks, onChange, onFetch, loadingMembers }) {
  const [expanded, setExpanded] = useState(false);
  const textareaRef = useRef(null);

  const parseLinks = (raw) =>
    [...new Set(raw.split(/[\n,]+/).map((s) => s.trim()).filter(Boolean))];

  const raw = groupLinks.join("\n");
  const linkCount = groupLinks.filter(Boolean).length;

  const handleTextareaChange = (e) => {
    onChange(parseLinks(e.target.value));
  };

  if (!expanded) {
    return (
      <div className={styles.groupInput} style={{ flexWrap: "wrap", gap: 6 }}>
        <span className={styles.inputLabel}>Link/ID nhóm</span>

        <div style={{ flex: 1, position: "relative", minWidth: 180 }}>
          <input
            className={styles.linkInput}
            placeholder="https://zalo.me/g/xxxxxx hoặc ID nhóm"
            value={groupLinks[0] || ""}
            onChange={(e) => {
              const newLinks = [...groupLinks];
              newLinks[0] = e.target.value;
              onChange(newLinks.filter(Boolean));
            }}
            style={{ paddingRight: 80 }}
          />

          {linkCount > 1 && (
            <span
              style={{
                position: "absolute",
                right: 38,
                top: "50%",
                transform: "translateY(-50%)",
                background: "var(--primary,#3b82f6)",
                color: "#fff",
                borderRadius: 12,
                padding: "1px 7px",
                fontSize: 11,
                fontWeight: 700,
                cursor: "pointer",
                userSelect: "none",
              }}
              onClick={() => setExpanded(true)}
              title="Xem tất cả link/ID"
            >
              +{linkCount - 1}
            </span>
          )}
        </div>

        <button
          className="btn btn-ghost btn-sm"
          onClick={() => setExpanded(true)}
          title="Thêm nhiều link/ID"
          style={{ whiteSpace: "nowrap", fontSize: 12 }}
        >
          ➕ Nhiều link/ID
        </button>

        <button
          className="btn btn-primary btn-sm"
          onClick={onFetch}
          disabled={loadingMembers}
          title="Quét thành viên"
        >
          {loadingMembers ? "⏳ Đang quét..." : "🔍 Quét"}
        </button>
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6, width: "100%" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <span className={styles.inputLabel} style={{ flexShrink: 0 }}>
          Link/ID nhóm
        </span>

        <span style={{ fontSize: 12, color: "var(--text2)" }}>
          Mỗi link hoặc ID một dòng — đã có{" "}
          <b style={{ color: "var(--primary,#3b82f6)" }}>{linkCount}</b> mục
        </span>

        <button
          className="btn btn-ghost btn-sm"
          style={{ marginLeft: "auto" }}
          onClick={() => setExpanded(false)}
        >
          ✕ Thu gọn
        </button>
      </div>

      <textarea
        ref={textareaRef}
        className={styles.linkInput}
        placeholder={"https://zalo.me/g/xxxxxx\n1234567890123456789\nhttps://zalo.me/g/yyyyyy"}
        value={raw}
        onChange={handleTextareaChange}
        rows={4}
        style={{
          resize: "vertical",
          fontFamily: "monospace",
          fontSize: 12,
          lineHeight: 1.6,
          padding: "8px 10px",
          width: "100%",
          boxSizing: "border-box",
        }}
      />

      <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
        {linkCount > 0 && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 4, flex: 1 }}>
            {groupLinks.filter(Boolean).map((lnk, i) => (
              <span
                key={i}
                style={{
                  background: "var(--bg2)",
                  border: "1px solid var(--border)",
                  borderRadius: 6,
                  padding: "2px 8px",
                  fontSize: 11,
                  display: "flex",
                  alignItems: "center",
                  gap: 4,
                  maxWidth: 220,
                }}
              >
                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  🔗 {lnk.replace("https://zalo.me/g/", "")}
                </span>

                <span
                  style={{ cursor: "pointer", color: "#ef4444", fontWeight: 700, flexShrink: 0 }}
                  onClick={() => onChange(groupLinks.filter((_, j) => j !== i))}
                >
                  ✕
                </span>
              </span>
            ))}
          </div>
        )}

        <button
          className="btn btn-primary btn-sm"
          onClick={onFetch}
          disabled={loadingMembers}
          style={{ whiteSpace: "nowrap", flexShrink: 0 }}
        >
          {loadingMembers ? "⏳ Đang quét..." : `🔍 Quét ${linkCount > 1 ? `(${linkCount} nhóm)` : ""}`}
        </button>
      </div>
    </div>
  );
}

function getJoinedGroupTarget(group) {
  return String(group?.groupId || group?.id || group?.threadId || group?.groupLink || "").trim();
}

function JoinedGroupPicker({ selectedAccountIds, groupLinks, onChange, onFetch, loadingMembers, addToast }) {
  const activeAccountId = selectedAccountIds?.[0] || "";
  const [groups, setGroups] = useState([]);
  const [loadingGroups, setLoadingGroups] = useState(false);
  const [groupError, setGroupError] = useState("");
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [groupSearch, setGroupSearch] = useState("");
  const [hasLoadedGroups, setHasLoadedGroups] = useState(false);
  const dropdownRef = useRef(null);

  const selectedSet = new Set((groupLinks || []).map(String));
  const selectedCount = selectedSet.size;
  const groupTargets = groups.map(getJoinedGroupTarget).filter(Boolean);
  const selectedGroups = groups.filter((group) => selectedSet.has(getJoinedGroupTarget(group)));
  const allGroupsSelected = !!groupTargets.length && selectedCount === groupTargets.length;
  const searchTerm = groupSearch.trim().toLowerCase();
  const visibleGroups = searchTerm
    ? groups.filter((group) => {
        const target = getJoinedGroupTarget(group);
        return [
          group.name,
          group.groupName,
          group.groupId,
          group.groupLink,
          target,
        ].some((value) => String(value || "").toLowerCase().includes(searchTerm));
      })
    : groups;

  const loadGroups = async () => {
    if (!activeAccountId) {
      setGroups([]);
      setGroupError("");
      return;
    }

    setLoadingGroups(true);
    setGroupError("");

    try {
      const res = await fetch(`${API_URL}/groups?accountId=${encodeURIComponent(activeAccountId)}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) throw new Error(data.error || `HTTP ${res.status}`);
      setGroups(data.groups || []);
      setHasLoadedGroups(true);
    } catch (err) {
      const message = err?.message || "Không tải được danh sách nhóm.";
      setGroupError(message);
      addToast?.({ type: "error", message: `Không tải được danh sách nhóm: ${message}`, duration: 6000 });
    } finally {
      setLoadingGroups(false);
    }
  };

  useEffect(() => {
    onChange([]);
    setGroups([]);
    setDropdownOpen(false);
    setGroupSearch("");
    setHasLoadedGroups(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeAccountId]);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (!dropdownRef.current?.contains(event.target)) {
        setDropdownOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const toggleGroup = (group) => {
    const target = getJoinedGroupTarget(group);
    if (!target) return;
    const next = selectedSet.has(target)
      ? (groupLinks || []).filter((item) => String(item) !== target)
      : [...(groupLinks || []), target];
    onChange(next);
  };

  const toggleAllGroups = () => {
    onChange(allGroupsSelected ? [] : groupTargets);
  };

  const handleDropdownToggle = () => {
    const nextOpen = !dropdownOpen;
    setDropdownOpen(nextOpen);
    if (nextOpen && activeAccountId && !hasLoadedGroups && !loadingGroups) {
      loadGroups();
    }
  };

  const selectedSummary = selectedCount
    ? selectedGroups.slice(0, 2).map((group) => group.name || group.groupName || getJoinedGroupTarget(group)).join(", ")
    : "Chọn nhóm đã tham gia";

  return (
    <div className={`${styles.groupInput} ${styles.joinedGroupPicker}`}>
      <div className={styles.joinedGroupToolbar}>
        <span className={styles.inputLabel}>Nhóm đã tham gia</span>

        <div className={styles.joinedDropdown} ref={dropdownRef}>
          <button
            type="button"
            className={styles.joinedSelectBtn}
            onClick={handleDropdownToggle}
            disabled={!activeAccountId}
            title={selectedSummary}
          >
            <span className={styles.joinedSelectText}>
              {selectedSummary}
              {selectedCount > 2 ? ` +${selectedCount - 2}` : ""}
            </span>
            <span className={styles.joinedSelectCount}>{selectedCount || 0}</span>
            <span className={`${styles.joinedChevron} ${dropdownOpen ? styles.joinedChevronOpen : ""}`}>⌄</span>
          </button>

          {dropdownOpen && (
            <div className={styles.joinedMenu}>
              <div className={styles.joinedMenuHead}>
                <input
                  className={styles.joinedSearch}
                  value={groupSearch}
                  onChange={(e) => setGroupSearch(e.target.value)}
                  placeholder="Tìm nhóm..."
                  autoFocus
                />
                <button
                  type="button"
                  className={styles.joinedTextBtn}
                  onClick={toggleAllGroups}
                  disabled={!groups.length || loadingGroups}
                >
                  {allGroupsSelected ? "Bỏ tất cả" : "Chọn tất cả"}
                </button>
              </div>

              <div className={styles.joinedList}>
                {loadingGroups ? (
                  <div className={styles.joinedEmpty}>Đang tải nhóm...</div>
                ) : visibleGroups.length ? visibleGroups.map((group) => {
                  const target = getJoinedGroupTarget(group);
                  const checked = selectedSet.has(target);

                  return (
                    <button
                      key={target}
                      type="button"
                      className={`${styles.joinedOption} ${checked ? styles.joinedOptionSelected : ""}`}
                      onClick={() => toggleGroup(group)}
                      title={group.groupId || group.groupLink || group.name}
                    >
                      <input type="checkbox" checked={checked} readOnly />
                      <span className={styles.joinedOptionMeta}>
                        <span className={styles.joinedOptionName}>{group.name || group.groupName || target}</span>
                        <span className={styles.joinedOptionSub}>{group.totalMember || 0} thành viên</span>
                      </span>
                    </button>
                  );
                }) : (
                  <div className={styles.joinedEmpty}>
                    {groups.length ? "Không tìm thấy nhóm phù hợp." : "Tài khoản này chưa có nhóm hoặc chưa tải được nhóm."}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        <button className="btn btn-ghost btn-sm" onClick={loadGroups} disabled={!activeAccountId || loadingGroups}>
          {loadingGroups ? "Đang tải..." : "Tải lại"}
        </button>

        <button className="btn btn-primary btn-sm" onClick={onFetch} disabled={loadingMembers || !selectedCount}>
          {loadingMembers ? "Đang quét..." : `Quét (${selectedCount})`}
        </button>
      </div>

      {!activeAccountId && (
        <div style={{ color: "var(--text2)", fontSize: 12 }}>
          Chọn tài khoản trước để lấy danh sách nhóm đã tham gia.
        </div>
      )}

      {groupError && (
        <div style={{ color: "var(--red,#ef4444)", fontSize: 12 }}>
          {groupError}
        </div>
      )}

      {activeAccountId && selectedCount > 0 && (
        <div className={styles.joinedSelectedLine}>
          Đã chọn {selectedCount} nhóm
        </div>
      )}
    </div>
  );
}

const ROLE_FILTERS = [
  { value: "all", label: "👥 Tất cả", title: "Hiển thị tất cả thành viên" },
  { value: "leader", label: "👑 Trưởng nhóm", title: "Chỉ hiển thị Trưởng nhóm" },
  { value: "deputy", label: "⭐ Phó nhóm", title: "Chỉ hiển thị Phó nhóm" },
  { value: "admin", label: "🛡 Admin (TN+PN)", title: "Hiển thị Trưởng nhóm & Phó nhóm" },
  { value: "member", label: "🙋 Thành viên", title: "Chỉ hiển thị thành viên thường" },
  { value: "sent", label: "📬 Đã nhắn", title: "Chỉ hiển thị người đã được nhắn tin" },
  { value: "unsent", label: "📭 Chưa nhắn", title: "Chỉ hiển thị người chưa được nhắn tin" },
];

function filterByRole(members, roleFilter, sentUserIds) {
  switch (roleFilter) {
    case "leader":
      return members.filter((m) => m.role === "Trưởng nhóm");
    case "deputy":
      return members.filter((m) => m.role === "Phó nhóm");
    case "admin":
      return members.filter((m) => m.role === "Trưởng nhóm" || m.role === "Phó nhóm");
    case "member":
      return members.filter((m) => m.role !== "Trưởng nhóm" && m.role !== "Phó nhóm");
    case "sent":
      return members.filter((m) => sentUserIds?.has(m.userId));
    case "unsent":
      return members.filter((m) => !sentUserIds?.has(m.userId));
    default:
      return members;
  }
}

export function GroupInteraction() {
  const { user } = useAuth();

  const {
    groupLinks,
    setGroupLinks,
    fetchMembers,
    loadingMembers,
    members,
    selectedMembers,
    toggleSelectMember,
    toggleSelectAllMembers,
    batchConfig,
    setBatchConfig,
    saveBatchConfig,
    running,
    runBatch,
    stopBatch,
    logs,
    accounts,
    selectedAccountIds,
    selectMemberRange,
    clearMemberRange,
    sentUserIds,
    sentDetails,
    addToast,
  } = useStore();

  const [activeTab, setActiveTab] = useState("members");
  const [showConfig, setShowConfig] = useState(false);
  const [showScheduler, setShowScheduler] = useState(false);
  const [searchText, setSearchText] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [logAccountFilter, setLogAccountFilter] = useState("all");
  const [scanMode, setScanMode] = useState("link");
  const [saving, setSaving] = useState(false);
  const [startingBatch, setStartingBatch] = useState(false);
  const startingBatchRef = useRef(false);

  const countdown = useCountdown(running, batchConfig.delayMin, batchConfig.delayMax);

  const selectedLogAccountIds = new Set(selectedAccountIds.map(String));
  const scopedLogs = logs.filter((log) => {
    const logUid = String(log.ownerUid || log.uid || "");
    if (logUid && user?.uid && logUid !== String(user.uid)) return false;

    const logAccountId = String(log.accountId || "");
    return !logAccountId || !selectedLogAccountIds.size || selectedLogAccountIds.has(logAccountId);
  });
  const visibleLogs = scopedLogs.filter((log) => {
    const logAccountId = String(log.accountId || "");
    if (logAccountFilter === "all") return true;
    if (logAccountFilter === "system") return !logAccountId;
    return logAccountId === String(logAccountFilter);
  });
  const logAccounts = accounts
    .filter((account) => scopedLogs.some((log) => String(log.accountId || "") === String(account.accountId)))
    .filter((account) => !selectedLogAccountIds.size || selectedLogAccountIds.has(String(account.accountId)));

  useEffect(() => {
    if (logAccountFilter === "all" || logAccountFilter === "system") return;
    const stillAvailable = logAccounts.some((account) => String(account.accountId) === String(logAccountFilter));
    if (!stillAvailable) setLogAccountFilter("all");
  }, [logAccountFilter, logAccounts]);

  const noAction = !batchConfig.doAddFriend && !batchConfig.doSendMessage && !batchConfig.doSendImage;
  const imageMissing = batchConfig.doSendImage && !(batchConfig.imageSources?.length);

  const notifyRunError = (message) => {
    addToast({ type: "warning", message, duration: 6000 });
  };

  const getRunBlockReason = () => {
    if (!selectedAccountIds.length) return "Vui lòng đăng nhập lại hoặc chọn tài khoản gửi.";
    if (!selectedMembers.length) return "Vui lòng chọn thành viên trước khi chạy.";
    if (noAction) return "Hãy chọn ít nhất một hành động.";
    if (imageMissing) return "Hãy upload ảnh trước khi gửi.";
    return "";
  };

  const runBlockReason = getRunBlockReason();

  const handleGroupLinksChange = (links) => {
    setGroupLinks(links);
  };

  const handleFetchMembers = () => {
    const linkCount = groupLinks.filter(Boolean).length;

    if (!selectedAccountIds.length) {
      notifyRunError("Vui lòng đăng nhập lại hoặc chọn tài khoản trước khi quét nhóm.");
      return;
    }

    if (!linkCount) {
      notifyRunError(scanMode === "link" ? "Vui lòng nhập link hoặc ID nhóm trước khi quét." : "Vui lòng chọn nhóm đã tham gia trước khi quét.");
      return;
    }

    fetchMembers(groupLinks);
  };

  const handleRunBatch = async () => {
    const reason = getRunBlockReason();

    if (running || startingBatchRef.current) {
      notifyRunError("Batch đang chạy, vui lòng chờ hoàn tất hoặc bấm Dừng.");
      return;
    }

    if (reason) {
      notifyRunError(reason);
      return;
    }

    startingBatchRef.current = true;
    setStartingBatch(true);

    try {
      const result = await runBatch();

      if (result?.authError) {
        notifyRunError(result.error || "Phiên đăng nhập đã hết. Vui lòng đăng nhập lại.");
        return;
      }

      if (result?.success === false) {
        notifyRunError(result.error || "Không thể chạy batch.");
      }
    } catch (err) {
      notifyRunError(err?.message || "Không thể chạy batch.");
    } finally {
      startingBatchRef.current = false;
      setStartingBatch(false);
    }
  };

  const handleStopBatch = () => {
    startingBatchRef.current = false;
    setStartingBatch(false);
    stopBatch();
  };

  const handleSaveConfig = async () => {
    setSaving(true);

    try {
      await saveBatchConfig(user?.uid, batchConfig);
      setShowConfig(false);
    } catch {
      addToast({ type: "error", message: "Lưu cấu hình thất bại, vui lòng thử lại.", duration: 6000 });
    } finally {
      setSaving(false);
    }
  };

  const roleFilterCounts = {
    all: members.length,
    leader: members.filter((m) => m.role === "Trưởng nhóm").length,
    deputy: members.filter((m) => m.role === "Phó nhóm").length,
    admin: members.filter((m) => m.role === "Trưởng nhóm" || m.role === "Phó nhóm").length,
    member: members.filter((m) => m.role !== "Trưởng nhóm" && m.role !== "Phó nhóm").length,
    sent: sentUserIds?.size || 0,
    unsent: members.filter((m) => !sentUserIds?.has(m.userId)).length,
  };

  return (
    <div className={styles.wrap}>
      <div className={styles.topBar}>
        <div className={styles.scanPicker}>
          <div className={styles.scanModeTabs}>
            <button
              type="button"
              className={`${styles.scanModeBtn} ${scanMode === "link" ? styles.scanModeBtnActive : ""}`}
              onClick={() => {
                setScanMode("link");
                setGroupLinks([]);
              }}
            >
              Quét bằng link/ID
            </button>

            <button
              type="button"
              className={`${styles.scanModeBtn} ${scanMode === "joined" ? styles.scanModeBtnActive : ""}`}
              onClick={() => {
                setScanMode("joined");
                setGroupLinks([]);
              }}
            >
              Nhóm đã tham gia
            </button>
          </div>

          {scanMode === "link" ? (
            <MultiLinkInput
              groupLinks={groupLinks}
              onChange={handleGroupLinksChange}
              onFetch={handleFetchMembers}
              loadingMembers={loadingMembers}
            />
          ) : (
            <JoinedGroupPicker
              selectedAccountIds={selectedAccountIds}
              groupLinks={groupLinks}
              onChange={handleGroupLinksChange}
              onFetch={handleFetchMembers}
              loadingMembers={loadingMembers}
              addToast={addToast}
            />
          )}
        </div>

        <div className={styles.stats}>
          <div className={styles.statChip}>
            🔵 Bôi đen: <b>{selectedMembers.length}</b>
          </div>

          <div className={styles.statChip}>
            👥 Tổng: <b>{members.length}</b>
          </div>

          {groupLinks.length > 1 && (
            <div className={styles.statChip} style={{ color: "var(--primary,#3b82f6)" }}>
              🔗 Nhóm: <b>{groupLinks.length}</b>
            </div>
          )}

          {sentUserIds?.size > 0 && (
            <div className={styles.statChip} style={{ color: "#10b981" }}>
              📬 Đã nhắn: <b>{sentUserIds.size}</b>
            </div>
          )}

          {running && countdown > 0 && (
            <div className={styles.countdown}>
              ⏱ <b>{countdown}s</b>
            </div>
          )}
        </div>
      </div>

      <div className={styles.actionBar}>
        {!running ? (
          <button
            className={styles.runBtn}
            onClick={handleRunBatch}
            disabled={startingBatch}
            title={runBlockReason || ""}
            style={startingBatch ? { opacity: 0.75, cursor: "not-allowed" } : undefined}
          >
            {startingBatch ? "⏳ Đang chạy..." : `▶ Chạy (${selectedMembers.length})`}
          </button>
        ) : (
          <button className={styles.stopBtn} onClick={handleStopBatch}>
            ⏹ Dừng
          </button>
        )}

        <button className={styles.actionBtn} onClick={() => setShowConfig(true)}>
          ⚙ Cấu hình tương tác
        </button>

        <button className={styles.actionBtn} onClick={() => setShowScheduler(true)}>
          🕐 Lên lịch
        </button>
      </div>

      <div className={styles.tabs}>
        <button
          className={`${styles.tab} ${activeTab === "members" ? styles.tabActive : ""}`}
          onClick={() => setActiveTab("members")}
        >
          <span className={styles.tabIcon}>👥</span>
          Thành viên
          {members.length > 0 && (
            <span className="badge badge-blue" style={{ marginLeft: 2, padding: "1px 6px", fontSize: 10 }}>
              {members.length}
            </span>
          )}
        </button>

        <button
          className={`${styles.tab} ${activeTab === "logs" ? styles.tabActive : ""}`}
          onClick={() => setActiveTab("logs")}
        >
          <span className={styles.tabIcon}>📊</span>
          Nhật ký
          {visibleLogs.length > 0 && (
            <span className="badge badge-blue" style={{ marginLeft: 2, padding: "1px 6px", fontSize: 10 }}>
              {visibleLogs.length}
            </span>
          )}
        </button>

        <div className={styles.tabActions}>
          <button className={styles.actionBtn} onClick={() => setShowConfig(true)}>
            ⚙ Cấu hình tương tác
          </button>

          <button className={styles.actionBtn} onClick={() => setShowScheduler(true)}>
            ◷ Lên lịch
          </button>

          {!running ? (
            <button
              className={styles.runBtn}
              onClick={handleRunBatch}
              disabled={startingBatch}
              title={runBlockReason || ""}
              style={startingBatch ? { opacity: 0.75, cursor: "not-allowed" } : undefined}
            >
              {startingBatch ? "Đang chạy..." : `▶ Chạy (${selectedMembers.length})`}
            </button>
          ) : (
            <button className={styles.stopBtn} onClick={handleStopBatch}>
              ⏹ Dừng
            </button>
          )}
        </div>
      </div>

      {activeTab === "members" && members.length > 0 && (
        <div
          style={{
            display: "flex",
            overflowX: "auto",
            gap: 6,
            padding: "8px 12px",
            borderBottom: "1px solid var(--border)",
            background: "var(--bg)",
            scrollbarWidth: "none",
          }}
        >
          {ROLE_FILTERS.map((f) => {
            const count = roleFilterCounts[f.value];
            const active = roleFilter === f.value;

            return (
              <button
                key={f.value}
                title={f.title}
                onClick={() => setRoleFilter(f.value)}
                style={{
                  whiteSpace: "nowrap",
                  flexShrink: 0,
                  display: "flex",
                  alignItems: "center",
                  gap: 5,
                  padding: "4px 10px",
                  borderRadius: 20,
                  fontSize: 12,
                  fontWeight: 500,
                  cursor: "pointer",
                  border: "1px solid",
                  transition: "all 0.15s",
                  background: active ? "var(--primary,#3b82f6)" : "var(--bg2)",
                  borderColor: active ? "var(--primary,#3b82f6)" : "var(--border)",
                  color: active ? "#fff" : "var(--text2)",
                }}
              >
                {f.label}
                {count !== undefined && (
                  <span
                    style={{
                      background: active ? "rgba(255,255,255,0.25)" : "var(--bg)",
                      borderRadius: 10,
                      padding: "0 5px",
                      fontSize: 10,
                      fontWeight: 700,
                      color: active ? "#fff" : "var(--text2)",
                      minWidth: 18,
                      textAlign: "center",
                    }}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      <div className={styles.content}>
        {activeTab === "members" && (
          <MemberTable
            members={members}
            roleFilter={roleFilter}
            selectedMembers={selectedMembers}
            onToggle={toggleSelectMember}
            onToggleAll={toggleSelectAllMembers}
            onSelectRange={selectMemberRange}
            onClearRange={clearMemberRange}
            loading={loadingMembers}
            searchText={searchText}
            setSearchText={setSearchText}
            sentUserIds={sentUserIds}
            sentDetails={sentDetails}
          />
        )}

        {activeTab === "logs" && (
          <LogPanel
            logs={visibleLogs}
            allLogs={scopedLogs}
            accounts={logAccounts}
            accountFilter={logAccountFilter}
            onAccountFilterChange={setLogAccountFilter}
          />
        )}
      </div>

      {showConfig && (
        <div
          className={styles.configOverlay}
          onClick={(e) => e.target === e.currentTarget && setShowConfig(false)}
        >
          <div className={styles.configModal}>
            <div className={styles.configModalHeader}>
              <div className={styles.configModalTitle}>⚙ Cấu hình tương tác</div>
              <button className={styles.configModalClose} onClick={() => setShowConfig(false)}>
                ✕
              </button>
            </div>

            <div className={styles.configWrap}>
              <ConfigPanel config={batchConfig} onChange={setBatchConfig} />
            </div>

            <div className={styles.configModalFooter}>
              <button className="btn btn-ghost" onClick={() => setShowConfig(false)}>
                Đóng
              </button>

              <button className="btn btn-primary" onClick={handleSaveConfig} disabled={saving}>
                {saving ? "⏳ Đang lưu..." : "✓ Lưu cấu hình"}
              </button>
            </div>
          </div>
        </div>
      )}

      {showScheduler && <SchedulerModal onClose={() => setShowScheduler(false)} />}
    </div>
  );
}

function MemberTable({
  members,
  roleFilter,
  selectedMembers,
  onToggle,
  onToggleAll,
  onSelectRange,
  onClearRange,
  loading,
  searchText,
  setSearchText,
  sentUserIds,
  sentDetails,
}) {
  const lastClickedIndexRef = useRef(null);
  const [fromStt, setFromStt] = useState("");
  const [toStt, setToStt] = useState("");

  if (loading) {
    return (
      <div className={styles.loadingWrap}>
        <div className={styles.spinner} />
        <span>Đang quét thành viên nhóm...</span>
      </div>
    );
  }

  if (!members.length) {
    return (
      <div className={styles.emptyState}>
        <div className={styles.emptyIcon}>👥</div>
        <div>Chọn Nhóm Tham Gia và ấn Quét</div>
      </div>
    );
  }

  const afterRole = filterByRole(members, roleFilter, sentUserIds);
  const filtered = afterRole.filter((m) => {
    const q = (searchText || "").toLowerCase();
    return m.name?.toLowerCase().includes(q) || m.phone?.includes(q);
  });

  const allFilteredSelected = filtered.length > 0 && filtered.every((m) => selectedMembers.includes(m.userId));

  const handleToggleAll = () => {
    const ids = filtered.map((m) => m.userId);

    if (allFilteredSelected) {
      ids.forEach((id) => {
        if (selectedMembers.includes(id)) onToggle(id);
      });
    } else {
      ids.forEach((id) => {
        if (!selectedMembers.includes(id)) onToggle(id);
      });
    }

    lastClickedIndexRef.current = null;
  };

  const handleSelectRange = () => {
    const from = parseInt(fromStt, 10);
    const to = parseInt(toStt, 10);

    if (isNaN(from) || isNaN(to) || from > to) return;

    onSelectRange(filtered.filter((m) => m.stt >= from && m.stt <= to).map((m) => m.userId));
  };

  const handleClearRange = () => {
    const from = parseInt(fromStt, 10);
    const to = parseInt(toStt, 10);

    if (isNaN(from) || isNaN(to) || from > to) return;

    onClearRange(filtered.filter((m) => m.stt >= from && m.stt <= to).map((m) => m.userId));
  };

  const handleRowClick = (userId, index, e) => {
    if (e.shiftKey && lastClickedIndexRef.current !== null) {
      const from = Math.min(lastClickedIndexRef.current, index);
      const to = Math.max(lastClickedIndexRef.current, index);
      const rangeIds = filtered.slice(from, to + 1).map((m) => m.userId);
      const shouldSelect = !selectedMembers.includes(filtered[lastClickedIndexRef.current].userId);

      rangeIds.forEach((id) => {
        const isSel = selectedMembers.includes(id);

        if (shouldSelect && !isSel) onToggle(id);
        else if (!shouldSelect && isSel) onToggle(id);
      });
    } else {
      onToggle(userId);
      lastClickedIndexRef.current = index;
    }
  };

  const sentCount = filtered.filter((m) => sentUserIds?.has(m.userId)).length;
  const filterLabel = ROLE_FILTERS.find((f) => f.value === roleFilter)?.label || "";

  return (
    <div className={styles.tableWrap}>
      <div style={{ padding: "8px 12px", borderBottom: "1px solid var(--border)", background: "var(--bg)" }}>
        <input
          type="text"
          placeholder="🔍 Tìm kiếm theo tên hoặc SĐT..."
          value={searchText}
          onChange={(e) => setSearchText(e.target.value)}
          style={{
            width: "100%",
            padding: "6px 10px",
            borderRadius: 6,
            border: "1px solid var(--border)",
            background: "var(--bg2)",
            color: "var(--text)",
            fontSize: 13,
            outline: "none",
            boxSizing: "border-box",
          }}
        />

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginTop: 4,
            flexWrap: "wrap",
            gap: 4,
          }}
        >
          <div style={{ fontSize: 11, color: "var(--text2)" }}>
            {roleFilter !== "all" ? (
              <>
                <b style={{ color: "var(--primary,#3b82f6)" }}>{filterLabel}</b>: {filtered.length} / {members.length} thành viên
              </>
            ) : searchText ? (
              <>
                Tìm thấy <b>{filtered.length}</b> / {members.length} thành viên
              </>
            ) : null}
          </div>

          {sentCount > 0 && (
            <div style={{ fontSize: 11, color: "#10b981" }}>
              📬 <b>{sentCount}</b> người đã được nhắn tin
            </div>
          )}
        </div>

        {members.length > 0 && (
          <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 8, flexWrap: "wrap" }}>
            <span style={{ fontSize: 12, color: "var(--text2)" }}>Chọn STT từ</span>

            <input
              type="number"
              min={1}
              value={fromStt}
              onChange={(e) => setFromStt(e.target.value)}
              placeholder="1"
              style={{
                width: 60,
                padding: "3px 6px",
                borderRadius: 4,
                border: "1px solid var(--border)",
                background: "var(--bg2)",
                color: "var(--text)",
                fontSize: 12,
                outline: "none",
              }}
            />

            <span style={{ fontSize: 12, color: "var(--text2)" }}>đến</span>

            <input
              type="number"
              min={1}
              value={toStt}
              onChange={(e) => setToStt(e.target.value)}
              placeholder="30"
              style={{
                width: 60,
                padding: "3px 6px",
                borderRadius: 4,
                border: "1px solid var(--border)",
                background: "var(--bg2)",
                color: "var(--text)",
                fontSize: 12,
                outline: "none",
              }}
            />

            <button className="btn btn-primary btn-sm" onClick={handleSelectRange}>
              ✓ Chọn
            </button>

            <button className="btn btn-ghost btn-sm" onClick={handleClearRange}>
              ✕ Bỏ
            </button>
          </div>
        )}
      </div>

      <table className={styles.table}>
        <thead>
          <tr>
            <th style={{ width: 32 }}>
              <input type="checkbox" checked={allFilteredSelected} onChange={handleToggleAll} />
            </th>
            <th style={{ width: 36 }}>STT</th>
            <th style={{ width: 34 }}>Ảnh</th>
            <th>Tên</th>
            <th style={{ width: 54 }}>Giới tính</th>
            <th style={{ width: 88 }}>Ngày sinh</th>
            <th style={{ width: 108 }}>SĐT</th>
            <th style={{ width: 108 }}>Vai trò</th>
            <th style={{ minWidth: 180 }}>Trạng thái</th>
          </tr>
        </thead>

        <tbody>
          {filtered.length === 0 ? (
            <tr>
              <td colSpan={9} style={{ textAlign: "center", padding: "24px 0", color: "var(--text2)", fontSize: 13 }}>
                Không có thành viên nào khớp với bộ lọc
              </td>
            </tr>
          ) : (
            filtered.map((m, idx) => {
              const sel = selectedMembers.includes(m.userId);
              const isSent = sentUserIds?.has(m.userId);
              const sentDetail = sentDetails?.[m.userId] || null;

              return (
                <tr
                  key={m.userId || m.stt}
                  className={`${sel ? styles.rowSelected : ""} ${m.statusObj || isSent ? styles.rowDone : ""}`}
                  onClick={(e) => handleRowClick(m.userId, idx, e)}
                  style={{ userSelect: "none" }}
                >
                  <td onClick={(e) => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      checked={sel}
                      onChange={() => {
                        onToggle(m.userId);
                        lastClickedIndexRef.current = idx;
                      }}
                    />
                  </td>

                  <td className={styles.mono}>{m.stt}</td>

                  <td>
                    {m.avatar ? (
                      <img
                        src={m.avatar}
                        alt=""
                        className={styles.memberAvatar}
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          e.target.style.display = "none";
                        }}
                      />
                    ) : (
                      <div className={styles.avatarPlaceholder}>{m.name?.[0] || "?"}</div>
                    )}
                  </td>

                  <td className={styles.memberName}>{m.name}</td>
                  <td className={styles.mono}>{m.gender}</td>
                  <td className={styles.mono}>{m.dob || "—"}</td>
                  <td className={styles.mono}>{m.phone || "—"}</td>
                  <td>{roleLabel(m.role)}</td>

                  <td className={styles.statusCell}>
                    <StatusCell statusObj={m.statusObj} isSent={isSent} sentDetail={sentDetail} />
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
}

function ConfigPanel({ config, onChange }) {
  const fileInputRef = useRef(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const imageSources = config.imageSources || [];

  const sanitizeNumber = (value, fallback = 1) => Math.max(1, Number(value) || fallback);

  const handleFileChange = async (e) => {
    const files = Array.from(e.target.files);

    if (!files.length) return;

    setUploading(true);
    setUploadError("");

    try {
      const formData = new FormData();
      files.forEach((f) => formData.append("images", f));

      const res = await fetch(`${import.meta.env.VITE_BACKEND_URL || "https://toolzalo.onrender.com"}/api/messages/upload-images`, {
        method: "POST",
        body: formData,
      });

      const data = await res.json();

      if (!data.success) throw new Error(data.error || "Upload thất bại");

      onChange({ imageSources: [...imageSources, ...data.files] });
    } catch (err) {
      setUploadError(err.message);
    } finally {
      setUploading(false);

      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  return (
    <div className={styles.configGrid}>
      <div className={styles.configSection}>
        <div className={styles.configTitle}>🎯 Chọn hành động</div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            background: "var(--bg2)",
            border: "1px solid var(--border)",
            borderRadius: 8,
            padding: "8px 12px",
            marginBottom: 10,
          }}
        >
          <input
            type="checkbox"
            id="skipLeaders"
            checked={!!config.skipLeaders}
            onChange={(e) => onChange({ skipLeaders: e.target.checked })}
            style={{ cursor: "pointer", width: 15, height: 15 }}
          />

          <label htmlFor="skipLeaders" style={{ cursor: "pointer", fontSize: 13, userSelect: "none" }}>
            🚫 Bỏ qua <b>Trưởng nhóm</b> & <b>Phó nhóm</b> khi chạy
          </label>
        </div>

        <div className={styles.actionCheckbox}>
          <label className={styles.checkboxLabel}>
            <input
              type="checkbox"
              checked={!!config.doAddFriend}
              onChange={(e) => onChange({ doAddFriend: e.target.checked })}
            />
            <span>🤝 Kết bạn</span>
          </label>

          {config.doAddFriend && (
            <div className={styles.configField} style={{ marginTop: 6 }}>
              <label>Lời nhắn kết bạn</label>
              <textarea
                rows={3}
                value={config.friendMsg || ""}
                onChange={(e) => onChange({ friendMsg: e.target.value })}
                placeholder="Xin chào {name}, mình muốn kết bạn!"
              />
              <span className={styles.hint}>Dùng {"{name}"} để thay tên thành viên</span>
            </div>
          )}
        </div>

        <div className={styles.actionCheckbox}>
          <label className={styles.checkboxLabel}>
            <input
              type="checkbox"
              checked={!!config.doSendMessage}
              onChange={(e) => onChange({ doSendMessage: e.target.checked })}
            />
            <span>💬 Nhắn tin</span>
          </label>

          {config.doSendMessage && (
            <div className={styles.configField} style={{ marginTop: 6 }}>
              <label>Nội dung tin nhắn</label>
              <textarea
                rows={4}
                value={config.messageText || ""}
                onChange={(e) => onChange({ messageText: e.target.value })}
                placeholder="Xin chào {name}..."
              />
              <span className={styles.hint}>Dùng {"{name}"} để thay tên thành viên</span>
            </div>
          )}
        </div>

        <div className={styles.actionCheckbox}>
          <label className={styles.checkboxLabel}>
            <input
              type="checkbox"
              checked={!!config.doSendImage}
              onChange={(e) => onChange({ doSendImage: e.target.checked })}
            />
            <span>🖼 Gửi ảnh</span>
          </label>

          {config.doSendImage && (
            <div className={styles.configField} style={{ marginTop: 8 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <button className="btn btn-primary btn-sm" onClick={() => fileInputRef.current?.click()} disabled={uploading}>
                  {uploading ? "⏳ Đang upload..." : "📁 Chọn ảnh"}
                </button>

                {imageSources.length > 0 && (
                  <button className="btn btn-ghost btn-sm" onClick={() => onChange({ imageSources: [] })}>
                    🗑 Xoá tất cả
                  </button>
                )}

                <span className={styles.hint} style={{ margin: 0 }}>
                  {imageSources.length > 0 ? `${imageSources.length} ảnh đã chọn` : "Chọn 1 hoặc nhiều ảnh"}
                </span>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="image/jpeg,image/png,image/gif,image/webp"
                style={{ display: "none" }}
                onChange={handleFileChange}
              />

              {uploadError && (
                <div className={styles.warnText} style={{ marginTop: 4 }}>
                  ⚠️ {uploadError}
                </div>
              )}

              {imageSources.length > 0 && (
                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    gap: 8,
                    marginTop: 10,
                    maxHeight: 220,
                    overflowY: "auto",
                    padding: 4,
                  }}
                >
                  {imageSources.map((img, idx) => (
                    <div key={idx} style={{ position: "relative" }}>
                      <img
                        src={`${import.meta.env.VITE_BACKEND_URL || "https://toolzalo.onrender.com"}${img.previewUrl}`}
                        alt={img.originalName}
                        title={`${idx + 1}. ${img.originalName}`}
                        style={{
                          width: 72,
                          height: 72,
                          objectFit: "cover",
                          borderRadius: 6,
                          border: "2px solid var(--border)",
                        }}
                      />

                      <div
                        style={{
                          position: "absolute",
                          top: 2,
                          left: 4,
                          fontSize: 10,
                          fontWeight: 700,
                          color: "#fff",
                          textShadow: "0 0 4px #000",
                        }}
                      >
                        {idx + 1}
                      </div>

                      <button
                        onClick={() => onChange({ imageSources: imageSources.filter((_, i) => i !== idx) })}
                        style={{
                          position: "absolute",
                          top: -6,
                          right: -6,
                          width: 18,
                          height: 18,
                          borderRadius: "50%",
                          background: "#ef4444",
                          color: "#fff",
                          border: "none",
                          cursor: "pointer",
                          fontSize: 11,
                          lineHeight: "18px",
                          textAlign: "center",
                          padding: 0,
                        }}
                      >
                        ✕
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {imageSources.length === 0 && !uploading && (
                <div className={styles.warnText} style={{ marginTop: 6 }}>
                  ⚠️ Chưa có ảnh nào — hãy chọn ảnh trước khi chạy
                </div>
              )}
            </div>
          )}
        </div>

        {!config.doAddFriend && !config.doSendMessage && !config.doSendImage && (
          <div className={styles.warnText}>⚠️ Hãy chọn ít nhất một hành động</div>
        )}
      </div>

      <div className={styles.configSection}>
        <div className={styles.configTitle}>⏱ Thời gian & vòng lặp</div>

        <div className={styles.configField}>
          <label>Delay giữa các lượt (giây)</label>

          <div className={styles.rangeRow}>
            <input
              type="number"
              value={config.delayMin || 1}
              min={1}
              onChange={(e) => onChange({ delayMin: sanitizeNumber(e.target.value) })}
            />

            <span>→</span>

            <input
              type="number"
              value={config.delayMax || 1}
              min={1}
              onChange={(e) => {
                const delayMin = sanitizeNumber(config.delayMin);
                const delayMax = Math.max(delayMin, sanitizeNumber(e.target.value));
                onChange({ delayMax });
              }}
            />
          </div>

          <span className={styles.hint}>Random trong khoảng này để tránh bị block</span>
        </div>

        <div className={styles.configField}>
          <label>Số vòng lặp</label>
          <input
            type="number"
            value={config.maxLoops || 1}
            min={1}
            onChange={(e) => onChange({ maxLoops: sanitizeNumber(e.target.value) })}
          />
        </div>

        <div className={styles.configField}>
          <label>Nghỉ giữa vòng lặp (phút)</label>
          <input
            type="number"
            value={config.interval2Loop || 1}
            min={1}
            onChange={(e) => onChange({ interval2Loop: sanitizeNumber(e.target.value) })}
          />
        </div>
      </div>
    </div>
  );
}

const ACTION_BADGE = {
  addFriend: <span className="badge badge-blue">🤝 Kết bạn</span>,
  sendMessage: <span className="badge badge-yellow">💬 Nhắn tin</span>,
  sendImage: <span className="badge badge-purple">🖼 Gửi ảnh</span>,
  system: <span className="badge badge-green">⚙ Hệ thống</span>,
};

function LogRow({ log, i }) {
  if (Array.isArray(log.actions) && log.actions.length > 0) {
    return (
      <tr key={i}>
        <td className={styles.mono} style={{ fontSize: 10 }}>
          {log.timestamp ? new Date(log.timestamp).toLocaleTimeString("vi-VN") : ""}
        </td>

        <td>{log.accountName || "—"}</td>
        <td>{log.memberName || "—"}</td>

        <td>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 3 }}>
            {log.actions.map((a, j) => (
              <span key={j}>{ACTION_BADGE[a.action] || <span className="badge badge-blue">{a.action}</span>}</span>
            ))}
          </div>
        </td>

        <td>
          {log.status === "success" && <span className="badge badge-green"> OK</span>}
          {log.status === "partial" && <span className="badge badge-yellow">⚠ Một phần</span>}
          {log.status === "error" && <span className="badge badge-red"> Lỗi</span>}
        </td>

        <td style={{ fontSize: 11 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
            {log.actions.map((a, j) => {
              const lbl = { addFriend: "🤝 Kết bạn", sendMessage: "💬 Nhắn tin", sendImage: "🖼 Gửi ảnh" }[a.action] || a.action;
              const color = a.success ? "var(--green,#22c55e)" : "var(--red,#ef4444)";

              return (
                <span key={j} style={{ color }}>
                  {a.success ? "✓" : "✗"} {lbl}: {a.message}
                </span>
              );
            })}
          </div>
        </td>
      </tr>
    );
  }

  return (
    <tr key={i}>
      <td className={styles.mono} style={{ fontSize: 10 }}>
        {log.timestamp ? new Date(log.timestamp).toLocaleTimeString("vi-VN") : ""}
      </td>

      <td>{log.accountName || "—"}</td>
      <td>{log.memberName || "—"}</td>
      <td>{ACTION_BADGE[log.action] || null}</td>

      <td>
        {log.status === "success" && <span className="badge badge-green"> OK</span>}
        {log.status === "partial" && <span className="badge badge-yellow">⚠ Một phần</span>}
        {log.status === "error" && <span className="badge badge-red"> Lỗi</span>}
      </td>

      <td style={{ fontSize: 11, color: "var(--text2)" }}>{log.message || log.summary}</td>
    </tr>
  );
}

function LogPanel({ logs, allLogs = logs, accounts = [], accountFilter = "all", onAccountFilterChange }) {
  const countsByAccount = allLogs.reduce((map, log) => {
    const accountId = String(log.accountId || "");
    if (!accountId) return map;
    map.set(accountId, (map.get(accountId) || 0) + 1);
    return map;
  }, new Map());
  const systemCount = allLogs.filter((log) => !log.accountId).length;

  if (!allLogs.length) {
    return (
      <div className={styles.emptyState}>
        <div className={styles.emptyIcon}>📊</div>
        <div>Chưa có hoạt động nào</div>
      </div>
    );
  }

  return (
    <div className={styles.logWrap}>
      {(accounts.length > 0 || systemCount > 0) && (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", padding: "8px 12px", borderBottom: "1px solid var(--border)" }}>
          <button
            className={`btn btn-sm ${accountFilter === "all" ? "btn-primary" : "btn-ghost"}`}
            onClick={() => onAccountFilterChange?.("all")}
          >
            Tất cả ({allLogs.length})
          </button>

          {accounts.map((account) => {
            const count = countsByAccount.get(String(account.accountId)) || 0;
            return (
              <button
                key={account.accountId}
                className={`btn btn-sm ${String(accountFilter) === String(account.accountId) ? "btn-primary" : "btn-ghost"}`}
                onClick={() => onAccountFilterChange?.(account.accountId)}
              >
                {account.name || account.phone || account.accountId} ({count})
              </button>
            );
          })}

          {systemCount > 0 && (
            <button
              className={`btn btn-sm ${accountFilter === "system" ? "btn-primary" : "btn-ghost"}`}
              onClick={() => onAccountFilterChange?.("system")}
            >
              Hệ thống ({systemCount})
            </button>
          )}
        </div>
      )}

      {!logs.length ? (
        <div className={styles.emptyState}>
          <div className={styles.emptyIcon}>📊</div>
          <div>Chưa có hoạt động nào</div>
        </div>
      ) : (
      <table className={styles.table}>
        <thead>
          <tr>
            <th style={{ width: 80 }}>Thời gian</th>
            <th style={{ width: 120 }}>Tài khoản</th>
            <th style={{ width: 120 }}>Thành viên</th>
            <th style={{ width: 150 }}>Hành động</th>
            <th style={{ width: 80 }}>Kết quả</th>
            <th>Chi tiết</th>
          </tr>
        </thead>

        <tbody>{logs.map((log, i) => <LogRow key={i} log={log} i={i} />)}</tbody>
      </table>
      )}
    </div>
  );
}

const TOAST_CONFIG = {
  success: {
    bg: "#0e1f14",
    border: "#1a4026",
    iconBg: "#1a4026",
    iconClr: "#4ade80",
    titleClr: "#86efac",
    bar: "#22c55e",
    icon: "✓",
  },
  error: {
    bg: "#1f0e0e",
    border: "#401a1a",
    iconBg: "#401a1a",
    iconClr: "#f87171",
    titleClr: "#fca5a5",
    bar: "#ef4444",
    icon: "✕",
  },
  warning: {
    bg: "#1e180a",
    border: "#3d2f0a",
    iconBg: "#3d2f0a",
    iconClr: "#fbbf24",
    titleClr: "#fcd34d",
    bar: "#f59e0b",
    icon: "⚠",
  },
  info: {
    bg: "#0d1829",
    border: "#1a3060",
    iconBg: "#1a3060",
    iconClr: "#60a5fa",
    titleClr: "#93c5fd",
    bar: "#3b82f6",
    icon: "i",
  },
};

function Toast({ toast, onClose }) {
  const duration = toast.duration || 4000;

 useEffect(() => {
  const t = setTimeout(() => {
    onClose();
  }, duration);

  return () => clearTimeout(t);
}, [toast.id, duration,onClose]);

  const cfg = TOAST_CONFIG[toast.type] || TOAST_CONFIG.info;
  const parts = (toast.message || "").split("\n");
  const title = parts[0];
  const subtext = parts.slice(1).join(" ").trim();

  return (
    <div
      
      style={{
        position: "relative",
        display: "flex",
        alignItems: "flex-start",
        gap: 10,
        padding: "9px 13px 11px 11px",
        borderRadius: 9,
        background: cfg.bg,
        border: `0.5px solid ${cfg.border}`,
        minWidth: 220,
        maxWidth: 300,
        cursor: "pointer",
        userSelect: "none",
        overflow: "hidden",
        animation: "toastSlideIn 0.22s cubic-bezier(.16,1,.3,1) both",
      }}
    >
      <div
        style={{
          width: 22,
          height: 22,
          borderRadius: "50%",
          background: cfg.iconBg,
          color: cfg.iconClr,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: 11,
          fontWeight: 700,
          flexShrink: 0,
          marginTop: 1,
        }}
      >
        {cfg.icon}
      </div>

      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 12.5, fontWeight: 500, color: cfg.titleClr, lineHeight: 1.35, wordBreak: "break-word" }}>
          {title}
        </div>

        {subtext && (
          <div style={{ fontSize: 11.5, color: "rgba(255,255,255,0.38)", marginTop: 2, lineHeight: 1.3, wordBreak: "break-word" }}>
            {subtext}
          </div>
        )}
      </div>

      <div style={{ fontSize: 12, color: "rgba(255,255,255,0.2)", flexShrink: 0, marginTop: 2, lineHeight: 1 }}>✕</div>

      <div
        style={{
          position: "absolute",
          bottom: 0,
          left: 0,
          height: 2,
          background: cfg.bar,
          borderRadius: "0 0 9px 9px",
          animation: `toastProgress ${duration}ms linear forwards`,
        }}
      />
    </div>
  );
}

export function ToastContainer() {
  const { toasts, removeToast } = useStore();

  return (
    <>
      <style>{`
        @keyframes toastSlideIn {
          from { opacity: 0; transform: translateX(16px) scale(0.97); }
          to   { opacity: 1; transform: translateX(0)    scale(1);    }
        }
        @keyframes toastProgress {
          from { width: 100%; }
          to   { width: 0%;   }
        }
      `}</style>

      <div
        style={{
          position: "fixed",
          bottom: 72,
          right: 16,
          zIndex: 9998,
          display: "flex",
          flexDirection: "column",
          alignItems: "flex-end",
          gap: 7,
          pointerEvents: "none",
        }}
      >
        {toasts.map((t) => (
          <div key={t.id} style={{ pointerEvents: "auto" }}>
            <Toast toast={t} onClose={() => removeToast(t.id)} />
          </div>
        ))}
      </div>
    </>
  );
}
