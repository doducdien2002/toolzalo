import { useState } from "react";

const FEATURES = [
  { cat: "Giá", rows: [
    { name: "Giá thanh toán",         month: "300.000đ",          year: "2.000.000đ",        life: "10.000.000đ",       type: "price" },
    { name: "Quy đổi / tháng",        month: "300.000đ",          year: "166.667đ",           life: "—",                 type: "equiv" },
    { name: "Mức tiết kiệm",          month: "—",                 year: "-44% so với tháng",  life: "Hoàn vốn tháng 34", type: "save"  },
    { name: "Thời hạn sử dụng",       month: "30 ngày",           year: "365 ngày",           life: "Vĩnh viễn ∞",       type: "dur"   },
  ]},
  { cat: "Nhắn tin", rows: [
    { name: "Nhắn tin theo số điện thoại" },
    { name: "Nhắn tin theo bạn bè" },
    { name: "Nhắn tin theo nhóm" },
    { name: "Gửi hình ảnh / file đính kèm" },
    { name: "Spin text (biến tấu nội dung)" },
  ]},
  { cat: "Tính năng nhóm", rows: [
    { name: "Tham gia nhóm tự động" },
    { name: "Tương tác nhóm (like, comment)" },
    { name: "Mời bạn bè vào nhóm" },
    { name: "Tìm kiếm & lọc nhóm" },
  ]},
  { cat: "Kết bạn", rows: [
    { name: "Kết bạn tự động" },
    { name: "Quản lý danh sách kết bạn" },
  ]},
  { cat: "Tiện ích", rows: [
    { name: "Trình duyệt Zalo tích hợp" },
    { name: "Quét SĐT có Zalo" },
    { name: "Convert UID Facebook → SĐT" },
  ]},
  { cat: "Hỗ trợ", rows: [
    { name: "Hỗ trợ kỹ thuật 24/7" },
    { name: "Cập nhật tính năng mới miễn phí" },
  ]},
];

const CARDS = [
  {
    id: "month", icon: "📅", name: "Hàng tháng",
    price: "300.000", period: "/ tháng", equiv: "", tag: null,
    featured: false, btn: "Đăng ký tháng",
  },
  {
    id: "year", icon: "📆", name: "Hàng năm",
    price: "2.000.000", period: "/ năm", equiv: "≈ 166.667đ / tháng",
    tag: { label: "Tiết kiệm 44%", color: "#16a34a", bg: "#f0fdf4", border: "#bbf7d0" },
    featured: true, btn: "Đăng ký năm",
  },
  {
    id: "life", icon: "♾️", name: "Vĩnh viễn",
    price: "10.000.000", period: "một lần duy nhất", equiv: "Dùng mãi · không gia hạn",
    tag: { label: "🔥 Hoàn vốn tháng 34", color: "#d97706", bg: "#fef3c7", border: "#fde68a" },
    featured: false, btn: "Mua vĩnh viễn",
  },
];

function CheckIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 15 15" fill="none">
      <circle cx="7.5" cy="7.5" r="7" fill="#dcfce7" />
      <path d="M4.5 7.5l2 2 4-4" stroke="#16a34a" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function BangGia() {
  const [hovered, setHovered] = useState(null);

  const renderCell = (row, col, ri) => {
    const base = {
      padding: "8px 14px",
      borderTop: "1px solid #f3f4f6",
      fontSize: 12,
      textAlign: "center",
      verticalAlign: "middle",
      background: ri % 2 === 0 ? "#fff" : "#fafafa",
    };
    if (row.type) {
      const val = row[col];
      if (row.type === "price") return <td key={col} style={{ ...base, fontWeight: 700, color: "#111827", fontSize: 13 }}>{val}</td>;
      if (row.type === "equiv") return <td key={col} style={{ ...base, fontWeight: 500, color: col === "year" ? "#16a34a" : "#6b7280" }}>{val}</td>;
      if (row.type === "save")  return <td key={col} style={{ ...base, fontWeight: 500, color: col === "year" ? "#16a34a" : col === "life" ? "#d97706" : "#9ca3af" }}>{val}</td>;
      if (row.type === "dur")   return <td key={col} style={{ ...base, color: col === "life" ? "#d97706" : "#374151", fontWeight: col === "life" ? 600 : 400 }}>{val}</td>;
    }
    return <td key={col} style={{ ...base }}><CheckIcon /></td>;
  };

  return (
    <div style={{ fontFamily: "'Inter','Segoe UI',sans-serif", background: "#f0f2f5", minHeight: "100%", padding: "24px 20px", fontSize: 13, color: "#111827", boxSizing: "border-box", overflowY: "auto", height: "100%" }}>

      {/* Hero */}
      <div style={{ textAlign: "center", marginBottom: 24 }}>
        <div style={{ display: "inline-flex", alignItems: "center", gap: 6, background: "#eff6ff", color: "#2563eb", fontSize: 11, fontWeight: 500, padding: "4px 14px", borderRadius: 20, marginBottom: 10 }}>
          ⚡ MAOFAST — Phần mềm tự động Zalo
        </div>
        <h1 style={{ fontSize: 22, fontWeight: 600, color: "#111827", margin: "0 0 6px" }}>Bảng giá & tính năng</h1>
        <p style={{ fontSize: 13, color: "#6b7280", margin: 0 }}>Một gói duy nhất · full toàn bộ tính năng · chọn chu kỳ phù hợp.</p>
      </div>

      {/* Cards */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 12, marginBottom: 20 }}>
        {CARDS.map((c) => (
          <div
            key={c.id}
            onMouseEnter={() => setHovered(c.id)}
            onMouseLeave={() => setHovered(null)}
            style={{
              background: "#fff",
              border: c.featured ? "2px solid #3b82f6" : "1px solid #e5e7eb",
              borderRadius: 12, padding: "20px 16px 16px",
              textAlign: "center", position: "relative",
              boxShadow: hovered === c.id ? "0 4px 16px rgba(0,0,0,0.08)" : "none",
              transition: "box-shadow .2s",
            }}
          >
            {c.featured && <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 3, background: "#3b82f6", borderRadius: "10px 10px 0 0" }} />}
            {c.featured && <div style={{ position: "absolute", top: -10, left: "50%", transform: "translateX(-50%)", background: "#eff6ff", color: "#2563eb", fontSize: 10, fontWeight: 500, padding: "3px 12px", borderRadius: 20, whiteSpace: "nowrap" }}>Tiết kiệm nhất</div>}
            <div style={{ fontSize: 22, marginBottom: 6 }}>{c.icon}</div>
            <div style={{ fontSize: 13, fontWeight: 600, color: "#111827", marginBottom: 10 }}>{c.name}</div>
            <div style={{ fontSize: 28, fontWeight: 700, color: "#111827", lineHeight: 1.1 }}>
              <sup style={{ fontSize: 13, fontWeight: 400, color: "#9ca3af", verticalAlign: "super" }}>đ</sup>{c.price}
            </div>
            <div style={{ fontSize: 11, color: "#9ca3af", marginTop: 3, marginBottom: 4 }}>{c.period}</div>
            <div style={{ fontSize: 11, fontWeight: 500, color: "#2563eb", minHeight: 18, marginBottom: 6 }}>{c.equiv}</div>
            {c.tag
              ? <div style={{ display: "inline-block", background: c.tag.bg, color: c.tag.color, border: `1px solid ${c.tag.border}`, fontSize: 10, fontWeight: 500, padding: "2px 8px", borderRadius: 20, marginBottom: 12 }}>{c.tag.label}</div>
              : <div style={{ minHeight: 28 }} />
            }
            <button style={{ width: "100%", padding: "9px 0", borderRadius: 8, border: c.featured ? "none" : "1px solid #d1d5db", background: c.featured ? "#2563eb" : "transparent", color: c.featured ? "#fff" : "#374151", fontSize: 12, fontWeight: 500, cursor: "pointer", fontFamily: "inherit" }}>
              {c.btn}
            </button>
          </div>
        ))}
      </div>

      {/* Table */}
      <div style={{ background: "#fff", border: "1px solid #e5e7eb", borderRadius: 12, overflow: "hidden", marginBottom: 16 }}>
        <div style={{ padding: "10px 16px", borderBottom: "1px solid #f3f4f6", fontSize: 13, fontWeight: 600, color: "#111827" }}>
          📊 Chi tiết tính năng & so sánh giá
        </div>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr>
                <th style={{ background: "#f9fafb", color: "#6b7280", fontWeight: 600, fontSize: 11, textTransform: "uppercase", letterSpacing: "0.06em", padding: "8px 14px", textAlign: "left", borderBottom: "1px solid #e5e7eb" }}>Tính năng</th>
                <th style={{ background: "#f9fafb", color: "#6b7280", fontWeight: 600, fontSize: 11, textTransform: "uppercase", letterSpacing: "0.06em", padding: "8px 14px", textAlign: "center", borderBottom: "1px solid #e5e7eb" }}>Tháng</th>
                <th style={{ background: "#f9fafb", color: "#2563eb", fontWeight: 600, fontSize: 11, textTransform: "uppercase", letterSpacing: "0.06em", padding: "8px 14px", textAlign: "center", borderBottom: "1px solid #e5e7eb" }}>Năm</th>
                <th style={{ background: "#f9fafb", color: "#d97706", fontWeight: 600, fontSize: 11, textTransform: "uppercase", letterSpacing: "0.06em", padding: "8px 14px", textAlign: "center", borderBottom: "1px solid #e5e7eb" }}>Vĩnh viễn</th>
              </tr>
            </thead>
            <tbody>
              {FEATURES.map((section) => (
                <>
                  <tr key={section.cat}>
                    <td colSpan={4} style={{ background: "#f9fafb", color: "#9ca3af", fontSize: 10, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.06em", padding: "5px 14px", borderTop: "1px solid #f3f4f6" }}>
                      {section.cat}
                    </td>
                  </tr>
                  {section.rows.map((row, ri) => (
                    <tr key={row.name}>
                      <td style={{ padding: "8px 14px", borderTop: "1px solid #f3f4f6", fontSize: 12, color: "#111827", background: ri % 2 === 0 ? "#fff" : "#fafafa" }}>{row.name}</td>
                      {renderCell(row, "month", ri)}
                      {renderCell(row, "year",  ri)}
                      {renderCell(row, "life",  ri)}
                    </tr>
                  ))}
                </>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Note */}
      <div style={{ background: "#f9fafb", border: "1px solid #e5e7eb", borderRadius: 8, padding: "10px 14px", fontSize: 12, color: "#6b7280", display: "flex", gap: 10, alignItems: "flex-start" }}>
        <span style={{ fontSize: 16, flexShrink: 0 }}>ℹ️</span>
        <span>
          Tất cả gói đều bao gồm <strong>100% tính năng</strong>, không giới hạn. Gói vĩnh viễn hoàn vốn sau ~34 tháng và bao gồm mọi cập nhật trong tương lai miễn phí. Liên hệ admin để dùng thử <strong>3 ngày miễn phí</strong>.
        </span>
      </div>

    </div>
  );
}