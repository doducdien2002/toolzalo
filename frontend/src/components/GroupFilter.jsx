import { useState, useRef } from "react";

const sampleData = [
  { id: 1, link: "https://facebook.com/groups/chungkhoan123", avatar: "CK", groupId: "123456789", name: "Chứng Khoán Việt Nam", desc: "Chia sẻ kinh nghiệm đầu tư", members: 45230, type: "Công khai", status: "Hoạt động" },
  { id: 2, link: "https://facebook.com/groups/dautu456", avatar: "ĐT", groupId: "987654321", name: "Đầu Tư Chứng Khoán 2024", desc: "Nhóm hỗ trợ đầu tư", members: 12870, type: "Riêng tư", status: "Hoạt động" },
  { id: 3, link: "https://facebook.com/groups/f0ck789", avatar: "F0", groupId: "112233445", name: "F0 Chứng Khoán", desc: "Dành cho nhà đầu tư mới", members: 8910, type: "Công khai", status: "Chậm" },
  { id: 4, link: "https://facebook.com/groups/vn30group", avatar: "VN", groupId: "556677889", name: "VN30 Trading Group", desc: "Giao dịch VN30", members: 33100, type: "Riêng tư", status: "Hoạt động" },
  { id: 5, link: "https://facebook.com/groups/coinvest", avatar: "CI", groupId: "998877665", name: "Coin & Invest VN", desc: "Đầu tư đa dạng", members: 5540, type: "Công khai", status: "Không hoạt động" },
];

function CopyBtn({ text }) {
  const [copied, setCopied] = useState(false);
  if (!text) return <span style={{ color: "#9ca3af", fontSize: 11 }}>—</span>;
  const handle = (e) => {
    e.stopPropagation();
    navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  };
  return (
    <button onClick={handle} title={text} style={{
      background: copied ? "rgba(34,197,94,0.1)" : "#f3f4f6",
      border: `1px solid ${copied ? "#86efac" : "#e5e7eb"}`,
      borderRadius: 5, color: copied ? "#16a34a" : "#374151",
      cursor: "pointer", fontSize: 10, fontFamily: "monospace",
      padding: "2px 7px", maxWidth: 140, overflow: "hidden",
      textOverflow: "ellipsis", whiteSpace: "nowrap",
      display: "inline-flex", alignItems: "center", gap: 4,
      transition: "all 0.15s",
    }}>
      {copied ? "✓ Đã copy" : `📋 ${text.length > 16 ? text.slice(0, 14) + "…" : text}`}
    </button>
  );
}

export default function GroupFilter() {
  const [cookie, setCookie] = useState("datr=88sGaucMnxMuqXLUXUEAYN5h; sb=88sGamu6wCKwXojtqCxKH0Nd;");
  const [keywords, setKeywords] = useState("chứng khoán");
  const [limit, setLimit] = useState(100);
  const [checkInfo, setCheckInfo] = useState(false);
  const [status, setStatus] = useState("Đang chờ...");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState([]);
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(false);
  const [filterType, setFilterType] = useState("Link Nhóm");
  const tableRef = useRef(null);

  const handleStart = () => {
    setLoading(true);
    setStatus("Đang tìm kiếm nhóm...");
    setData([]);
    setTimeout(() => {
      setData(sampleData);
      setStatus(`Hoàn thành — tìm được ${sampleData.length} nhóm`);
      setLoading(false);
    }, 1800);
  };

  const toggleSelect = (id) => setSelected(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  const filtered = data.filter(r =>
    r.name.toLowerCase().includes(search.toLowerCase()) ||
    r.link.toLowerCase().includes(search.toLowerCase()) ||
    r.groupId.includes(search)
  );
  const allChecked = filtered.length > 0 && filtered.every(r => selected.includes(r.id));
  const toggleAll = () => setSelected(allChecked ? [] : filtered.map(r => r.id));

  const exportTxt = () => {
    const rows = selected.length ? filtered.filter(r => selected.includes(r.id)) : filtered;
    const blob = new Blob([rows.map(r => r.link).join("\n")], { type: "text/plain" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "groups.txt"; a.click();
  };
  const exportExcel = () => {
    const rows = selected.length ? filtered.filter(r => selected.includes(r.id)) : filtered;
    const csv = ["STT,Link Nhóm,Id Nhóm,Tên Nhóm,Mô Tả,Thành Viên,Loại Nhóm,Trạng Thái",
      ...rows.map((r, i) => `${i+1},${r.link},${r.groupId},"${r.name}","${r.desc}",${r.members},${r.type},${r.status}`)
    ].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "groups.csv"; a.click();
  };

  const badgeType = (type) => {
    if (type === "Công khai") return { background: "#f0fdf4", color: "#16a34a", border: "1px solid #bbf7d0" };
    return { background: "#fefce8", color: "#ca8a04", border: "1px solid #fde68a" };
  };
  const badgeStatus = (st) => {
    if (st === "Hoạt động") return { background: "#f0fdf4", color: "#16a34a", border: "1px solid #bbf7d0" };
    if (st === "Chậm") return { background: "#fefce8", color: "#ca8a04", border: "1px solid #fde68a" };
    return { background: "#fef2f2", color: "#dc2626", border: "1px solid #fecaca" };
  };

  return (
    <div style={{ fontFamily: "'Inter','Segoe UI',sans-serif", background: "#f0f2f5", minHeight: "100vh", fontSize: 13, color: "#111827" }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap');
        *{box-sizing:border-box;margin:0;padding:0}
        ::-webkit-scrollbar{width:5px;height:5px}
        ::-webkit-scrollbar-track{background:#f3f4f6}
        ::-webkit-scrollbar-thumb{background:#d1d5db;border-radius:4px}
        ::-webkit-scrollbar-thumb:hover{background:#3b82f6}
        @keyframes gbSpin{to{transform:rotate(360deg)}}
        @keyframes gbPulse{0%,100%{opacity:1}50%{opacity:0.35}}
        .gf-input:focus{border-color:#3b82f6!important;box-shadow:0 0 0 3px rgba(59,130,246,0.1)!important;outline:none}
        .gf-row:hover{background:#f9fafb!important}
        .gf-row-sel{background:#eff6ff!important}
        .gf-row-sel:hover{background:#dbeafe!important}
        .gf-btn-sec:hover{background:#f3f4f6!important}
        .gf-btn-pri:hover{filter:brightness(1.1)}
        .gf-btn-pri:disabled{background:#e5e7eb!important;color:#9ca3af!important;cursor:not-allowed;filter:none}
      `}</style>

      {/* Header */}
      <div style={{ background: "#fff", borderBottom: "1px solid #e5e7eb", padding: "10px 18px", display: "flex", alignItems: "center", gap: 10 }}>
        <div style={{ width: 8, height: 8, borderRadius: "50%", background: "#3b82f6", boxShadow: "0 0 8px #3b82f688" }} />
        <span style={{ fontWeight: 700, fontSize: 14, color: "#1f2937", letterSpacing: "0.01em" }}>FB GROUP FINDER</span>
        <span style={{ marginLeft: "auto", background: "#f3f4f6", color: "#6b7280", borderRadius: 6, padding: "3px 10px", fontSize: 11, fontWeight: 500 }}>Cấu hình</span>
      </div>

      <div style={{ padding: 14, display: "flex", flexDirection: "column", gap: 12 }}>

        {/* ── Cấu hình ── */}
        <div style={{ background: "#fff", border: "1px solid #e5e7eb", borderRadius: 10, overflow: "hidden", boxShadow: "0 1px 3px rgba(0,0,0,0.04)" }}>
          <div style={{ padding: "10px 14px", borderBottom: "1px solid #f3f4f6", fontWeight: 600, fontSize: 12, color: "#374151", background: "#fafafa" }}>
            ⚙ Cấu hình
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr auto", gap: 14, padding: "12px 14px", alignItems: "start" }}>
            {/* Cookie */}
            <div>
              <div style={{ fontSize: 11, color: "#6b7280", fontWeight: 500, marginBottom: 4, textTransform: "uppercase", letterSpacing: "0.06em" }}>
                Nhập cookie facebook (1):
              </div>
              <textarea className="gf-input" value={cookie} onChange={e => setCookie(e.target.value)} rows={3}
                style={{ width: "100%", padding: "7px 10px", borderRadius: 7, border: "1px solid #d1d5db", background: "#fff", color: "#111827", fontSize: 12, fontFamily: "monospace", resize: "vertical", minHeight: 60 }} />
              <div style={{ marginTop: 5, display: "flex", gap: 12 }}>
            <button onClick={() => {}} style={{ fontSize: 11, color: "#2563eb", background: "none", border: "none", padding: 0, cursor: "pointer", fontFamily: "inherit" }}>Hướng dẫn lấy cookie</button>
<button onClick={() => {}} style={{ fontSize: 11, color: "#dc2626", background: "none", border: "none", padding: 0, cursor: "pointer", fontFamily: "inherit" }}>Cần lưu ý!!!</button>
              </div>
            </div>

            {/* Keywords */}
            <div>
              <div style={{ fontSize: 11, color: "#6b7280", fontWeight: 500, marginBottom: 4, textTransform: "uppercase", letterSpacing: "0.06em" }}>
                Nhập từ khóa tìm kiếm (1):
              </div>
              <textarea className="gf-input" value={keywords} onChange={e => setKeywords(e.target.value)} rows={3}
                style={{ width: "100%", padding: "7px 10px", borderRadius: 7, border: "1px solid #d1d5db", background: "#fff", color: "#111827", fontSize: 12, fontFamily: "inherit", resize: "vertical", minHeight: 60 }} />
            </div>

            {/* Controls */}
            <div style={{ display: "flex", flexDirection: "column", gap: 9, minWidth: 220 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ fontSize: 11, color: "#6b7280", fontWeight: 500, whiteSpace: "nowrap" }}>Giới hạn số nhóm:</span>
                <input type="number" className="gf-input" value={limit} onChange={e => setLimit(e.target.value)}
                  style={{ width: 70, padding: "6px 8px", borderRadius: 7, border: "1px solid #d1d5db", background: "#fff", color: "#111827", fontSize: 12, fontFamily: "inherit" }} />
              </div>
              <label style={{ display: "flex", alignItems: "center", gap: 6, cursor: "pointer", fontSize: 12, color: "#374151" }}>
                <input type="checkbox" checked={checkInfo} onChange={e => setCheckInfo(e.target.checked)} style={{ accentColor: "#3b82f6", width: 13, height: 13 }} />
                Check thông tin nhóm
              </label>
              <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                <span style={{ fontSize: 11, color: "#6b7280", fontWeight: 500, whiteSpace: "nowrap" }}>Tài khoản zalo (0):</span>
                <select className="gf-input"
                  style={{ flex: 1, padding: "6px 8px", borderRadius: 7, border: "1px solid #d1d5db", background: "#fff", color: "#374151", fontSize: 12, fontFamily: "inherit" }}>
                  <option>Chọn tài khoản...</option>
                </select>
                <button className="gf-btn-sec"
                  style={{ background: "#fff", color: "#374151", border: "1px solid #d1d5db", borderRadius: 7, padding: "6px 10px", cursor: "pointer", fontSize: 13 }}>↻</button>
              </div>
              {/* Status */}
              <div style={{ background: "#f9fafb", border: "1px solid #e5e7eb", borderRadius: 7, padding: "7px 11px", fontSize: 11, color: "#6b7280", display: "flex", alignItems: "center", gap: 6 }}>
                <div style={{ width: 7, height: 7, borderRadius: "50%", background: loading ? "#22c55e" : "#d1d5db", flexShrink: 0, boxShadow: loading ? "0 0 6px #22c55e88" : "none", animation: loading ? "gbPulse 1.4s infinite" : "none" }} />
                <span>Trạng thái:</span>
                <span style={{ color: "#111827", fontWeight: 500, display: "flex", alignItems: "center", gap: 6 }}>
                  {loading && <span style={{ display: "inline-block", width: 11, height: 11, border: "2px solid #e5e7eb", borderTopColor: "#3b82f6", borderRadius: "50%", animation: "gbSpin 0.7s linear infinite" }} />}
                  {status}
                </span>
              </div>
              <button className="gf-btn-pri" onClick={handleStart} disabled={loading}
                style={{ background: "linear-gradient(135deg,#3b82f6,#2563eb)", color: "#fff", border: "none", borderRadius: 7, padding: "8px 0", fontWeight: 600, fontSize: 12, cursor: "pointer", fontFamily: "inherit", width: "100%" }}>
                {loading ? "Đang chạy..." : "▶  Start"}
              </button>
            </div>
          </div>
        </div>

        {/* ── Danh sách nhóm ── */}
        <div style={{ background: "#fff", border: "1px solid #e5e7eb", borderRadius: 10, overflow: "hidden", boxShadow: "0 1px 3px rgba(0,0,0,0.04)" }}>
          <div style={{ padding: "10px 14px", borderBottom: "1px solid #f3f4f6", fontWeight: 600, fontSize: 12, color: "#374151", background: "#fafafa", display: "flex", alignItems: "center", gap: 8 }}>
            📋 Danh sách nhóm
            {data.length > 0 && (
              <span style={{ background: "#eff6ff", color: "#2563eb", borderRadius: 10, padding: "1px 8px", fontSize: 11, fontWeight: 500 }}>
                {filtered.length}/{data.length} nhóm
              </span>
            )}
          </div>

          {/* Toolbar */}
          <div style={{ padding: "9px 14px", borderBottom: "1px solid #f3f4f6", display: "flex", alignItems: "center", gap: 8, background: "#fafafa", flexWrap: "wrap" }}>
            <select className="gf-input"
              style={{ width: 130, padding: "6px 8px", borderRadius: 7, border: "1px solid #d1d5db", background: "#fff", color: "#374151", fontSize: 12, fontFamily: "inherit" }}
              value={filterType} onChange={e => setFilterType(e.target.value)}>
              <option>Link Nhóm</option>
              <option>Id Nhóm</option>
              <option>Tên Nhóm</option>
            </select>
            <input className="gf-input" placeholder="🔍 Tìm kiếm..." value={search} onChange={e => setSearch(e.target.value)}
              style={{ width: 220, padding: "6px 10px", borderRadius: 7, border: "1px solid #d1d5db", background: "#fff", color: "#111827", fontSize: 12, fontFamily: "inherit" }} />
            <button className="gf-btn-sec" style={{ background: "#fff", border: "1px solid #d1d5db", borderRadius: 7, padding: "6px 11px", cursor: "pointer", fontSize: 13 }}>🔍</button>
            <button className="gf-btn-sec" style={{ background: "#fff", border: "1px solid #d1d5db", borderRadius: 7, padding: "6px 11px", cursor: "pointer", fontSize: 13 }}>⚙</button>
            <div style={{ marginLeft: "auto", display: "flex", gap: 8 }}>
              <button className="gf-btn-sec" onClick={exportExcel}
                style={{ background: "#fff", color: "#374151", border: "1px solid #d1d5db", borderRadius: 7, padding: "6px 13px", fontSize: 12, fontWeight: 500, cursor: "pointer", fontFamily: "inherit" }}>
                ⬇ Xuất Excel
              </button>
              <button className="gf-btn-sec" onClick={exportTxt}
                style={{ background: "#fff", color: "#374151", border: "1px solid #d1d5db", borderRadius: 7, padding: "6px 13px", fontSize: 12, fontWeight: 500, cursor: "pointer", fontFamily: "inherit" }}>
                ⬇ Xuất Txt
              </button>
            </div>
          </div>

          {/* Table */}
          <div ref={tableRef} style={{ overflowX: "auto", maxHeight: 360, overflowY: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr>
                  {[null,"STT","Link Nhóm","Avatar","Id Nhóm","Tên Nhóm","Mô Tả","Thành Viên","Loại Nhóm","Trạng Thái"].map((h, i) => (
                    <th key={i} style={{ background: "#f9fafb", color: "#6b7280", fontWeight: 600, fontSize: 11, textTransform: "uppercase", letterSpacing: "0.07em", padding: "9px 12px", textAlign: "left", borderBottom: "1px solid #f3f4f6", position: "sticky", top: 0, whiteSpace: "nowrap" }}>
                      {i === 0
                        ? <input type="checkbox" style={{ accentColor: "#3b82f6" }} checked={allChecked} onChange={toggleAll} />
                        : h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={10} style={{ textAlign: "center", padding: "40px 0", color: "#9ca3af", fontSize: 13 }}>
                      {loading
                        ? <span style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 10 }}>
                            <span style={{ display: "inline-block", width: 14, height: 14, border: "2px solid #e5e7eb", borderTopColor: "#3b82f6", borderRadius: "50%", animation: "gbSpin 0.7s linear infinite" }} />
                            Đang tìm kiếm nhóm...
                          </span>
                        : <><div style={{ fontSize: 30, marginBottom: 8 }}>📋</div><div>Chưa có dữ liệu — nhấn Start để tìm kiếm</div></>
                      }
                    </td>
                  </tr>
                ) : filtered.map((row, i) => (
                  <tr key={row.id}
                    className={selected.includes(row.id) ? "gf-row-sel" : "gf-row"}
                    onClick={() => toggleSelect(row.id)}
                    style={{ cursor: "pointer", transition: "background 0.1s" }}>
                    <td style={{ padding: "8px 12px", borderBottom: "1px solid #f9fafb" }} onClick={e => e.stopPropagation()}>
                      <input type="checkbox" style={{ accentColor: "#3b82f6" }} checked={selected.includes(row.id)} onChange={() => toggleSelect(row.id)} />
                    </td>
                    <td style={{ padding: "8px 12px", borderBottom: "1px solid #f9fafb", color: "#9ca3af", fontSize: 11 }}>{i + 1}</td>
                    <td style={{ padding: "8px 12px", borderBottom: "1px solid #f9fafb" }} onClick={e => e.stopPropagation()}>
                      <CopyBtn text={row.link} />
                    </td>
                    <td style={{ padding: "8px 12px", borderBottom: "1px solid #f9fafb" }}>
                      <div style={{ width: 28, height: 28, borderRadius: "50%", background: "linear-gradient(135deg,#dbeafe,#bfdbfe)", border: "1px solid #93c5fd", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 10, fontWeight: 700, color: "#2563eb" }}>
                        {row.avatar}
                      </div>
                    </td>
                    <td style={{ padding: "8px 12px", borderBottom: "1px solid #f9fafb" }} onClick={e => e.stopPropagation()}>
                      <CopyBtn text={row.groupId} />
                    </td>
                    <td style={{ padding: "8px 12px", borderBottom: "1px solid #f9fafb" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                        <div style={{ width: 26, height: 26, borderRadius: "50%", background: "linear-gradient(135deg,#dbeafe,#bfdbfe)", border: "1px solid #93c5fd", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 9, fontWeight: 700, color: "#2563eb", flexShrink: 0 }}>
                          {row.avatar}
                        </div>
                        <span style={{ fontSize: 12, fontWeight: 500, color: "#1f2937" }}>{row.name}</span>
                      </div>
                    </td>
                    <td style={{ padding: "8px 12px", borderBottom: "1px solid #f9fafb", color: "#6b7280", maxWidth: 160, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: 12 }}>{row.desc}</td>
                    <td style={{ padding: "8px 12px", borderBottom: "1px solid #f9fafb", fontFamily: "monospace", color: "#d97706", fontWeight: 600, fontSize: 12 }}>{row.members.toLocaleString()}</td>
                    <td style={{ padding: "8px 12px", borderBottom: "1px solid #f9fafb" }}>
                      <span style={{ ...badgeType(row.type), borderRadius: 12, padding: "2px 8px", fontSize: 10, fontWeight: 500 }}>{row.type}</span>
                    </td>
                    <td style={{ padding: "8px 12px", borderBottom: "1px solid #f9fafb" }}>
                      <span style={{ ...badgeStatus(row.status), borderRadius: 12, padding: "2px 8px", fontSize: 10, fontWeight: 500 }}>{row.status}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Footer */}
          <div style={{ background: "#f9fafb", borderTop: "1px solid #f3f4f6", padding: "7px 14px", fontSize: 11, color: "#9ca3af", display: "flex", gap: 20 }}>
            <span>Lọc đến: <span style={{ color: "#2563eb", fontWeight: 600 }}>{filtered.length}</span></span>
            <span>Đã chọn: <span style={{ color: "#2563eb", fontWeight: 600 }}>{selected.length}</span></span>
            <span>Tất cả: <span style={{ color: "#2563eb", fontWeight: 600 }}>{data.length}</span></span>
          </div>
        </div>

      </div>
    </div>
  );
}