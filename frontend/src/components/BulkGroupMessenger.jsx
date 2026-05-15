import React, { useState, useRef, useCallback } from "react";
import { useStore } from "../store/useStore";

/* ─────────────────────────────────────────────
   Styles (injected once)
───────────────────────────────────────────── */
const CSS = `
.bgm-wrap {
  display: flex; flex-direction: column; gap: 0;
  font-family: inherit; color: var(--text);
}
.bgm-header {
  display: flex; align-items: center; justify-content: space-between;
  padding: 14px 16px 10px; border-bottom: 1px solid var(--border);
}
.bgm-title { font-size: 15px; font-weight: 600; display: flex; align-items: center; gap: 7px; }
.bgm-badge { background: var(--primary,#3b82f6); color:#fff; border-radius:99px; padding:2px 8px; font-size:11px; font-weight:700; }

/* Link input area */
.bgm-input-area { padding: 12px 16px; border-bottom: 1px solid var(--border); }
.bgm-textarea-wrap { position: relative; }
.bgm-textarea {
  width: 100%; min-height: 96px; max-height: 180px;
  padding: 9px 11px; font-size: 12.5px; line-height: 1.6;
  border: 1px solid var(--border); border-radius: 8px;
  background: var(--bg2); color: var(--text);
  resize: vertical; outline: none; box-sizing: border-box;
  font-family: 'Courier New', monospace;
  transition: border-color .15s;
}
.bgm-textarea:focus { border-color: var(--primary,#3b82f6); }
.bgm-textarea-hint { font-size: 11px; color: var(--text2); margin-top: 5px; }
.bgm-actions { display: flex; gap: 7px; margin-top: 9px; flex-wrap: wrap; align-items: center; }

/* Filter row */
.bgm-filter-row {
  display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
  padding: 9px 16px; border-bottom: 1px solid var(--border);
  background: var(--bg2,#f8f9fa); font-size: 12px;
}
.bgm-filter-label { color: var(--text2); font-weight: 500; }
.bgm-filter-chips { display: flex; gap: 6px; flex-wrap: wrap; }
.bgm-chip {
  display: flex; align-items: center; gap: 4px;
  padding: 3px 10px; border-radius: 99px; font-size: 11.5px; font-weight: 500;
  border: 1.5px solid transparent; cursor: pointer; transition: all .15s;
  user-select: none;
}
.bgm-chip-all    { border-color: #64748b; color: #64748b; }
.bgm-chip-leader { border-color: #f59e0b; color: #f59e0b; }
.bgm-chip-deputy { border-color: #8b5cf6; color: #8b5cf6; }
.bgm-chip.active.bgm-chip-all    { background: #64748b; color: #fff; }
.bgm-chip.active.bgm-chip-leader { background: #f59e0b; color: #fff; }
.bgm-chip.active.bgm-chip-deputy { background: #8b5cf6; color: #fff; }

/* Progress area */
.bgm-progress { padding: 10px 16px; border-bottom: 1px solid var(--border); }
.bgm-progress-bar-wrap {
  height: 6px; background: var(--border); border-radius: 99px; overflow: hidden; margin-bottom: 6px;
}
.bgm-progress-bar {
  height: 100%; background: var(--primary,#3b82f6); border-radius: 99px;
  transition: width .3s ease;
}
.bgm-progress-stats { display: flex; gap: 14px; font-size: 11px; color: var(--text2); flex-wrap: wrap; }
.bgm-stat { display: flex; align-items: center; gap: 3px; }
.bgm-stat b { color: var(--text); }

/* Table */
.bgm-table-wrap { overflow: auto; flex: 1; }
.bgm-table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
.bgm-table th {
  padding: 7px 10px; text-align: left; font-size: 11px; font-weight: 600;
  color: var(--text2); background: var(--bg2,#f8f9fa);
  border-bottom: 1px solid var(--border); position: sticky; top: 0; z-index: 1;
  white-space: nowrap;
}
.bgm-table td { padding: 7px 10px; border-bottom: 1px solid var(--border); vertical-align: middle; }
.bgm-table tr:hover td { background: var(--bg2,#f8f9fa); }
.bgm-table tr.row-sel td { background: rgba(59,130,246,.07); }

/* Status badges */
.bgm-st { display:inline-flex;align-items:center;gap:3px;padding:2px 7px;border-radius:4px;font-size:11px;font-weight:500; }
.bgm-st-wait   { background:rgba(100,116,139,.12); color:#64748b; }
.bgm-st-scan   { background:rgba(59,130,246,.12);  color:#3b82f6; animation: bgm-pulse 1s infinite; }
.bgm-st-ok     { background:rgba(34,197,94,.12);   color:#16a34a; }
.bgm-st-sent   { background:rgba(16,185,129,.12);  color:#059669; }
.bgm-st-err    { background:rgba(239,68,68,.12);   color:#dc2626; }
.bgm-st-skip   { background:rgba(234,179,8,.12);   color:#b45309; }

.bgm-role-leader { color:#f59e0b; font-weight:600; font-size:11px; }
.bgm-role-deputy { color:#8b5cf6; font-weight:600; font-size:11px; }
.bgm-role-member { color:var(--text2); font-size:11px; }

.bgm-link-cell { font-size:11px; color:var(--text2); max-width:160px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.bgm-name-cell { font-weight:500; font-size:12.5px; }
.bgm-mono { font-family:'Courier New',monospace; font-size:11px; }

/* Message modal */
.bgm-modal-bg {
  position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:9000;
  display:flex;align-items:center;justify-content:center;
}
.bgm-modal {
  background:var(--bg,#fff);border-radius:12px;padding:20px;
  width:420px;max-width:96vw;box-shadow:0 20px 60px rgba(0,0,0,.25);
}
.bgm-modal-title { font-size:14px;font-weight:600;margin-bottom:14px;display:flex;align-items:center;gap:6px; }
.bgm-modal textarea {
  width:100%;min-height:100px;padding:9px 11px;font-size:13px;
  border:1px solid var(--border);border-radius:7px;background:var(--bg2);
  color:var(--text);resize:vertical;outline:none;box-sizing:border-box;
  font-family:inherit;
}
.bgm-modal textarea:focus { border-color:var(--primary,#3b82f6); }
.bgm-modal-hint { font-size:11px;color:var(--text2);margin-top:5px; }
.bgm-modal-footer { display:flex;gap:8px;justify-content:flex-end;margin-top:14px; }

.bgm-empty { padding:40px;text-align:center;color:var(--text2);font-size:13px; }
.bgm-empty-icon { font-size:32px;margin-bottom:8px; }

@keyframes bgm-pulse {
  0%,100% { opacity:1; } 50% { opacity:.5; }
}
`;

function injectStyles() {
  if (document.getElementById("bgm-styles")) return;
  const s = document.createElement("style");
  s.id = "bgm-styles"; s.textContent = CSS;
  document.head.appendChild(s);
}

/* ─────────────────────────────────────────────
   Helpers
───────────────────────────────────────────── */
const BACKEND = import.meta.env.VITE_BACKEND_URL || "https://toolzalo.onrender.com";

function parseLinks(raw) {
  return raw
    .split(/[\n,;]+/)
    .map(l => l.trim())
    .filter(l => l.includes("zalo.me/g/") || l.includes("zalo.me/"));
}

function roleLabel(role) {
  if (role === "Trưởng nhóm") return <span className="bgm-role-leader">👑 Trưởng nhóm</span>;
  if (role === "Phó nhóm")    return <span className="bgm-role-deputy">⭐ Phó nhóm</span>;
  return <span className="bgm-role-member">Thành viên</span>;
}

function StatusBadge({ status, msg }) {
  const map = {
    wait:    ["bgm-st-wait",  "⏳ Chờ"],
    scanning:["bgm-st-scan",  "🔍 Đang quét"],
    done:    ["bgm-st-ok",    "✓ Đã quét"],
    sending: ["bgm-st-scan",  "💬 Đang gửi"],
    sent:    ["bgm-st-sent",  "📬 Đã gửi"],
    error:   ["bgm-st-err",   "✗ Lỗi"],
    skipped: ["bgm-st-skip",  "— Bỏ qua"],
  };
  const [cls, label] = map[status] || map.wait;
  return <span className={`bgm-st ${cls}`} title={msg || ""}>{label}</span>;
}

/* ─────────────────────────────────────────────
   Main Component
───────────────────────────────────────────── */
export function BulkGroupMessenger() {
  injectStyles();

  const { selectedAccountIds, batchConfig } = useStore();

  // Raw textarea
  const [rawLinks, setRawLinks]       = useState("");
  // Array of { id, link, status, members:[], selected:bool }
  const [groups, setGroups]           = useState([]);
  // Flat list of admins extracted { groupLink, userId, name, avatar, role, status, msg }
  const [admins, setAdmins]           = useState([]);
  // Which roles to show/target
  const [roleFilter, setRoleFilter]   = useState(["Trưởng nhóm", "Phó nhóm"]);
  // Running states
  const [scanning, setScanning]       = useState(false);
  const [sending,  setSending]        = useState(false);
  const stopRef                       = useRef(false);
  // Message modal
  const [showMsg,  setShowMsg]        = useState(false);
  const [msgText,  setMsgText]        = useState(batchConfig?.messageText || "Xin chào {name}, ...");
  // Selected admin rows
  const [selectedIds, setSelectedIds] = useState(new Set());

  /* ── Parse links into group rows ── */
  const handleParseLinks = useCallback(() => {
    const links = parseLinks(rawLinks);
    if (!links.length) return;
    setGroups(links.map((link, i) => ({ id: i, link, status: "wait", members: [] })));
    setAdmins([]);
    setSelectedIds(new Set());
  }, [rawLinks]);

  /* ── Scan all groups sequentially ── */
  const handleScan = useCallback(async () => {
    if (!selectedAccountIds?.length) {
      alert("Hãy chọn tài khoản Zalo trước khi quét.");
      return;
    }
    setScanning(true);
    stopRef.current = false;
    const allAdmins = [];

    for (let i = 0; i < groups.length; i++) {
      if (stopRef.current) break;
      const g = groups[i];

      setGroups(prev => prev.map(x => x.id === g.id ? { ...x, status: "scanning" } : x));

      try {
        const res  = await fetch(`${BACKEND}/api/groups/members`, {
          method:  "POST",
          headers: { "Content-Type": "application/json" },
          body:    JSON.stringify({ groupLink: g.link, accountId: selectedAccountIds[0] }),
        });
        const data = await res.json();
        if (!data.success) throw new Error(data.error || "Lỗi quét");

        const members = data.members || [];
        const leaders = members.filter(m =>
          m.role === "Trưởng nhóm" || m.role === "Phó nhóm"
        );

        leaders.forEach(m => {
          allAdmins.push({
            key:       `${g.link}::${m.userId}`,
            groupLink: g.link,
            userId:    m.userId,
            name:      m.name,
            avatar:    m.avatar,
            role:      m.role,
            phone:     m.phone || "—",
            status:    "wait",
            msg:       "",
          });
        });

        setGroups(prev => prev.map(x => x.id === g.id ? { ...x, status: "done", members } : x));
        setAdmins([...allAdmins]);

        // Small delay between groups
        await new Promise(r => setTimeout(r, 1200));
      } catch (err) {
        setGroups(prev => prev.map(x => x.id === g.id ? { ...x, status: "error" } : x));
      }
    }

    setScanning(false);
  }, [groups, selectedAccountIds]);

  /* ── Send messages to selected/filtered admins ── */
  const handleSend = useCallback(async () => {
    if (!selectedAccountIds?.length) {
      alert("Hãy chọn tài khoản Zalo.");
      return;
    }
    const targets = admins.filter(a =>
      roleFilter.length === 0 || roleFilter.includes(a.role)
    );
    if (!targets.length) { alert("Không có admin nào khớp bộ lọc."); return; }

    setSending(true);
    stopRef.current = false;

    for (const admin of targets) {
      if (stopRef.current) break;
      setAdmins(prev => prev.map(a => a.key === admin.key ? { ...a, status: "sending" } : a));

      try {
        const text = msgText.replace(/\{name\}/gi, admin.name || "bạn");
        const res  = await fetch(`${BACKEND}/api/messages/send`, {
          method:  "POST",
          headers: { "Content-Type": "application/json" },
          body:    JSON.stringify({
            accountId: selectedAccountIds[0],
            toUserId:  admin.userId,
            message:   text,
          }),
        });
        const data = await res.json();
        if (data.success) {
          setAdmins(prev => prev.map(a => a.key === admin.key ? { ...a, status: "sent", msg: "OK" } : a));
        } else {
          throw new Error(data.error || "Gửi thất bại");
        }
      } catch (err) {
        setAdmins(prev => prev.map(a => a.key === admin.key ? { ...a, status: "error", msg: err.message } : a));
      }

      const delay = (batchConfig?.delayMin || 3) + Math.random() * ((batchConfig?.delayMax || 7) - (batchConfig?.delayMin || 3));
      await new Promise(r => setTimeout(r, delay * 1000));
    }

    setSending(false);
  }, [admins, selectedAccountIds, msgText, batchConfig, roleFilter]);

  /* ── Derived stats ── */
  const visibleAdmins = admins.filter(a =>
    roleFilter.length === 0 || roleFilter.includes(a.role)
  );
  const sentCount  = visibleAdmins.filter(a => a.status === "sent").length;
  const errorCount = visibleAdmins.filter(a => a.status === "error").length;
  const doneGroups = groups.filter(g => g.status === "done" || g.status === "error").length;
  const progress   = groups.length ? Math.round((doneGroups / groups.length) * 100) : 0;

  const allChecked = visibleAdmins.length > 0 && visibleAdmins.every(a => selectedIds.has(a.key));
  const toggleAll  = () => {
    if (allChecked) setSelectedIds(new Set());
    else setSelectedIds(new Set(visibleAdmins.map(a => a.key)));
  };
  const toggleOne  = key => setSelectedIds(prev => {
    const n = new Set(prev);
    n.has(key) ? n.delete(key) : n.add(key);
    return n;
  });

  /* ── Toggle role filter ── */
  const toggleRole = r => setRoleFilter(prev =>
    prev.includes(r) ? prev.filter(x => x !== r) : [...prev, r]
  );

  return (
    <div className="bgm-wrap">

      {/* ── Header ── */}
      <div className="bgm-header">
        <div className="bgm-title">
          🔗 Nhắn tin hàng loạt theo link nhóm
          {admins.length > 0 && <span className="bgm-badge">{visibleAdmins.length} admin</span>}
        </div>
        <div style={{ display: "flex", gap: 6 }}>
          {(scanning || sending) && (
            <button className="btn btn-ghost btn-sm" onClick={() => { stopRef.current = true; }}>
              ⏹ Dừng
            </button>
          )}
        </div>
      </div>

      {/* ── Link Input ── */}
      <div className="bgm-input-area">
        <div className="bgm-textarea-wrap">
          <textarea
            className="bgm-textarea"
            placeholder={"Dán link nhóm vào đây, mỗi link một dòng:\nhttps://zalo.me/g/abcdef\nhttps://zalo.me/g/xyzuvw\n..."}
            value={rawLinks}
            onChange={e => setRawLinks(e.target.value)}
            disabled={scanning || sending}
          />
        </div>
        <div className="bgm-textarea-hint">
          Mỗi link một dòng — hỗ trợ dán nhiều link cùng lúc
        </div>
        <div className="bgm-actions">
          <button
            className="btn btn-primary btn-sm"
            onClick={handleParseLinks}
            disabled={!rawLinks.trim() || scanning || sending}
          >
            📋 Phân tích links ({parseLinks(rawLinks).length})
          </button>

          {groups.length > 0 && (
            <button
              className="btn btn-primary btn-sm"
              onClick={handleScan}
              disabled={scanning || sending || !selectedAccountIds?.length}
            >
              {scanning ? "⏳ Đang quét..." : `🔍 Quét ${groups.length} nhóm`}
            </button>
          )}

          {visibleAdmins.length > 0 && (
            <button
              className="btn btn-sm"
              style={{ background: "#8b5cf6", color: "#fff", border: "none", cursor: "pointer", borderRadius: 6, padding: "4px 12px", fontSize: 12 }}
              onClick={() => setShowMsg(true)}
              disabled={scanning || sending}
            >
              💬 Cấu hình & Gửi tin
            </button>
          )}

          {(sending) && (
            <span style={{ fontSize: 11, color: "var(--text2)" }}>
              📬 {sentCount}/{visibleAdmins.length} đã gửi
            </span>
          )}
        </div>
      </div>

      {/* ── Filter row ── */}
      {admins.length > 0 && (
        <div className="bgm-filter-row">
          <span className="bgm-filter-label">Lọc vai trò:</span>
          <div className="bgm-filter-chips">
            <div
              className={`bgm-chip bgm-chip-leader ${roleFilter.includes("Trưởng nhóm") ? "active" : ""}`}
              onClick={() => toggleRole("Trưởng nhóm")}
            >
              👑 Trưởng nhóm ({admins.filter(a => a.role === "Trưởng nhóm").length})
            </div>
            <div
              className={`bgm-chip bgm-chip-deputy ${roleFilter.includes("Phó nhóm") ? "active" : ""}`}
              onClick={() => toggleRole("Phó nhóm")}
            >
              ⭐ Phó nhóm ({admins.filter(a => a.role === "Phó nhóm").length})
            </div>
            <div
              className={`bgm-chip bgm-chip-all ${roleFilter.length === 0 ? "active" : ""}`}
              onClick={() => setRoleFilter([])}
            >
              👥 Tất cả ({admins.length})
            </div>
          </div>
        </div>
      )}

      {/* ── Progress (scan phase) ── */}
      {groups.length > 0 && scanning && (
        <div className="bgm-progress">
          <div className="bgm-progress-bar-wrap">
            <div className="bgm-progress-bar" style={{ width: `${progress}%` }} />
          </div>
          <div className="bgm-progress-stats">
            <div className="bgm-stat">🔍 Đã quét: <b>{doneGroups}/{groups.length}</b></div>
            <div className="bgm-stat">👑 Admin tìm thấy: <b>{admins.length}</b></div>
          </div>
        </div>
      )}

      {/* ── Groups overview (compact) ── */}
      {groups.length > 0 && !scanning && admins.length === 0 && (
        <div style={{ padding: "8px 16px", borderBottom: "1px solid var(--border)" }}>
          <div style={{ fontSize: 12, color: "var(--text2)", marginBottom: 6 }}>
            {groups.length} nhóm đã phân tích — nhấn <b>Quét</b> để lấy danh sách admin
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
            {groups.map(g => (
              <div key={g.id} style={{
                display: "flex", alignItems: "center", gap: 4,
                padding: "3px 8px", borderRadius: 5, fontSize: 11,
                background: "var(--bg2)", border: "1px solid var(--border)",
                maxWidth: 200, overflow: "hidden",
              }}>
                <StatusBadge status={g.status} />
                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {g.link.replace("https://zalo.me/g/", "")}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── Admin table ── */}
      {visibleAdmins.length > 0 && (
        <>
          <div style={{ padding: "6px 16px", borderBottom: "1px solid var(--border)", display: "flex", gap: 12, fontSize: 11, color: "var(--text2)" }}>
            <span>📊 Tổng: <b style={{ color: "var(--text)" }}>{visibleAdmins.length}</b></span>
            <span>📬 Đã gửi: <b style={{ color: "#16a34a" }}>{sentCount}</b></span>
            {errorCount > 0 && <span>✗ Lỗi: <b style={{ color: "#dc2626" }}>{errorCount}</b></span>}
          </div>
          <div className="bgm-table-wrap">
            <table className="bgm-table">
              <thead>
                <tr>
                  <th style={{ width: 32 }}>
                    <input type="checkbox" checked={allChecked} onChange={toggleAll} />
                  </th>
                  <th style={{ width: 34 }}>Ảnh</th>
                  <th>Tên</th>
                  <th style={{ width: 100 }}>Vai trò</th>
                  <th style={{ width: 160 }}>Nhóm</th>
                  <th style={{ width: 110 }}>Trạng thái</th>
                </tr>
              </thead>
              <tbody>
                {visibleAdmins.map(a => (
                  <tr key={a.key} className={selectedIds.has(a.key) ? "row-sel" : ""}
                    onClick={() => toggleOne(a.key)} style={{ cursor: "pointer" }}>
                    <td onClick={e => e.stopPropagation()}>
                      <input type="checkbox" checked={selectedIds.has(a.key)} onChange={() => toggleOne(a.key)} />
                    </td>
                    <td>
                      {a.avatar
                        ? <img src={a.avatar} alt="" style={{ width: 28, height: 28, borderRadius: "50%", objectFit: "cover" }} referrerPolicy="no-referrer"
                            onError={e => { e.target.style.display = "none"; }} />
                        : <div style={{ width: 28, height: 28, borderRadius: "50%", background: "var(--border)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, fontWeight: 700 }}>
                            {a.name?.[0] || "?"}
                          </div>
                      }
                    </td>
                    <td className="bgm-name-cell">{a.name}</td>
                    <td>{roleLabel(a.role)}</td>
                    <td className="bgm-link-cell" title={a.groupLink}>
                      {a.groupLink.replace("https://zalo.me/g/", "zalo.me/g/")}
                    </td>
                    <td>
                      <StatusBadge status={a.status} msg={a.msg} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {groups.length === 0 && (
        <div className="bgm-empty">
          <div className="bgm-empty-icon">🔗</div>
          <div>Dán link nhóm Zalo vào ô trên và nhấn <b>Phân tích links</b></div>
          <div style={{ fontSize: 11, marginTop: 4 }}>Tool sẽ tự quét danh sách admin/phó nhóm và nhắn tin hàng loạt</div>
        </div>
      )}

      {/* ── Message Modal ── */}
      {showMsg && (
        <div className="bgm-modal-bg" onClick={e => e.target === e.currentTarget && setShowMsg(false)}>
          <div className="bgm-modal">
            <div className="bgm-modal-title">💬 Nội dung tin nhắn</div>
            <textarea
              value={msgText}
              onChange={e => setMsgText(e.target.value)}
              placeholder="Xin chào {name}, mình muốn kết hợp kinh doanh..."
            />
            <div className="bgm-modal-hint">
              Dùng <code>{"{name}"}</code> để tự động điền tên admin.
              Sẽ gửi đến <b>{visibleAdmins.filter(a => a.status === "wait" || a.status === "error").length}</b> người chưa nhắn.
            </div>
            <div className="bgm-modal-footer">
              <button className="btn btn-ghost" onClick={() => setShowMsg(false)}>Đóng</button>
              <button
                className="btn btn-primary"
                onClick={() => { setShowMsg(false); handleSend(); }}
                disabled={!msgText.trim()}
              >
                {sending ? "⏳ Đang gửi..." : `▶ Gửi cho ${visibleAdmins.length} admin`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}