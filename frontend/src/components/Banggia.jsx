import { Fragment, useState } from "react";

const FEATURES = [
  { cat: "Giá", rows: [
    { name: "Giá thanh toán", month: "300.000đ", year: "2.000.000đ", life: "10.000.000đ", type: "price" },
    { name: "Quy đổi / tháng", month: "300.000đ", year: "166.667đ", life: "—", type: "equiv" },
    { name: "Mức tiết kiệm", month: "—", year: "-44% so với tháng", life: "Hoàn vốn tháng 34", type: "save" },
    { name: "Thời hạn sử dụng", month: "30 ngày", year: "365 ngày", life: "Vĩnh viễn ∞", type: "dur" },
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
    id: "month",
    icon: "📅",
    name: "Hàng tháng",
    price: "300.000",
    period: "/ tháng",
    equiv: "Linh hoạt, dễ bắt đầu",
    tag: null,
    featured: false,
    btn: "Đăng ký tháng",
  },
  {
    id: "year",
    icon: "📆",
    name: "Hàng năm",
    price: "2.000.000",
    period: "/ năm",
    equiv: "≈ 166.667đ / tháng",
    tag: { label: "Tiết kiệm 44%", color: "#047857", bg: "#ecfdf5", border: "#a7f3d0" },
    featured: true,
    btn: "Đăng ký năm",
  },
  {
    id: "life",
    icon: "♾️",
    name: "Vĩnh viễn",
    price: "10.000.000",
    period: "một lần duy nhất",
    equiv: "Dùng mãi · không gia hạn",
    tag: { label: "Hoàn vốn tháng 34", color: "#b45309", bg: "#fffbeb", border: "#fde68a" },
    featured: false,
    btn: "Mua vĩnh viễn",
  },
];

function CheckIcon() {
  return (
    <span style={s.checkWrap}>
      <svg width="13" height="13" viewBox="0 0 15 15" fill="none">
        <path d="M4.5 7.5l2 2 4-4" stroke="#047857" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );
}

export default function BangGia() {
  const [hovered, setHovered] = useState(null);

  const renderCell = (row, col, ri) => {
    const base = {
      ...s.td,
      textAlign: "center",
      background: ri % 2 === 0 ? "#fff" : "#fbfdff",
    };

    if (row.type) {
      const val = row[col];

      if (row.type === "price") {
        return <td key={col} style={{ ...base, fontWeight: 900, color: "#0f172a", fontSize: 13 }}>{val}</td>;
      }

      if (row.type === "equiv") {
        return (
          <td key={col} style={{
            ...base,
            fontWeight: 800,
            color: col === "year" ? "#047857" : "#64748b",
          }}>
            {val}
          </td>
        );
      }

      if (row.type === "save") {
        return (
          <td key={col} style={{
            ...base,
            fontWeight: 800,
            color: col === "year" ? "#047857" : col === "life" ? "#b45309" : "#94a3b8",
          }}>
            {val}
          </td>
        );
      }

      if (row.type === "dur") {
        return (
          <td key={col} style={{
            ...base,
            color: col === "life" ? "#b45309" : "#334155",
            fontWeight: col === "life" ? 900 : 700,
          }}>
            {val}
          </td>
        );
      }
    }

    return (
      <td key={col} style={base}>
        <CheckIcon />
      </td>
    );
  };

  return (
    <div style={s.page}>
      <style>{`
        @media (max-width: 900px) {
          .pricing-grid { grid-template-columns: 1fr !important; }
          .pricing-hero { text-align: left !important; }
          .pricing-hero h1 { font-size: 24px !important; }
        }
      `}</style>

      <div style={s.container}>
        <div className="pricing-hero" style={s.hero}>
          <div style={s.kicker}>⚡ MAOFAST · Phần mềm tự động Zalo</div>
          <h1 style={s.h1}>Bảng giá & tính năng</h1>
          <p style={s.desc}>
            Một gói duy nhất, mở toàn bộ tính năng. Bạn chỉ chọn chu kỳ thanh toán phù hợp với cách sử dụng.
          </p>
        </div>

        <div style={s.quickStats}>
          <div style={s.quickItem}>
            <span style={s.quickLabel}>Full tính năng</span>
            <b style={s.quickValue}>100%</b>
          </div>
          <div style={s.quickItem}>
            <span style={s.quickLabel}>Dùng thử</span>
            <b style={s.quickValue}>3 ngày</b>
          </div>
          <div style={s.quickItem}>
            <span style={s.quickLabel}>Tiết kiệm tốt nhất</span>
            <b style={{ ...s.quickValue, color: "#047857" }}>44%</b>
          </div>
        </div>

        <div className="pricing-grid" style={s.cardGrid}>
          {CARDS.map((c) => {
            const active = hovered === c.id || c.featured;

            return (
              <div
                key={c.id}
                onMouseEnter={() => setHovered(c.id)}
                onMouseLeave={() => setHovered(null)}
                style={{
                  ...s.card,
                  borderColor: c.featured ? "#2563eb" : active ? "#bfdbfe" : "#e5e7eb",
                  boxShadow: c.featured
                    ? "0 18px 40px rgba(37,99,235,0.16)"
                    : active
                      ? "0 16px 34px rgba(15,23,42,0.1)"
                      : "0 10px 28px rgba(15,23,42,0.05)",
                  transform: active ? "translateY(-2px)" : "translateY(0)",
                }}
              >
                {c.featured && <div style={s.ribbon}>Khuyến nghị</div>}

                <div style={s.cardTop}>
                  <div style={s.iconBox}>{c.icon}</div>
                  <div>
                    <div style={s.planName}>{c.name}</div>
                    <div style={s.planSub}>{c.equiv}</div>
                  </div>
                </div>

                <div style={s.priceLine}>
                  <span style={s.currency}>đ</span>
                  <span style={s.price}>{c.price}</span>
                </div>
                <div style={s.period}>{c.period}</div>

                {c.tag ? (
                  <div style={{
                    ...s.tag,
                    background: c.tag.bg,
                    color: c.tag.color,
                    borderColor: c.tag.border,
                  }}>
                    {c.tag.label}
                  </div>
                ) : (
                  <div style={s.tagPlaceholder}>Phù hợp dùng ngắn hạn</div>
                )}

                <button style={{
                  ...s.cta,
                  background: c.featured ? "#2563eb" : "#fff",
                  color: c.featured ? "#fff" : "#2563eb",
                  borderColor: c.featured ? "#2563eb" : "#bfdbfe",
                }}>
                  {c.btn}
                </button>

                <div style={s.miniList}>
                  <span><CheckIcon /> Full tính năng</span>
                  <span><CheckIcon /> Cập nhật miễn phí</span>
                  <span><CheckIcon /> Hỗ trợ kỹ thuật</span>
                </div>
              </div>
            );
          })}
        </div>

        <div style={s.tableCard}>
          <div style={s.tableHead}>
            <div>
              <div style={s.tableTitle}>Chi tiết tính năng & so sánh giá</div>
              <div style={s.tableSub}>Tất cả chu kỳ đều dùng cùng một bộ tính năng.</div>
            </div>
            <div style={s.tableBadge}>Full access</div>
          </div>

          <div style={s.tableScroll}>
            <table style={s.table}>
              <thead>
                <tr>
                  <th style={{ ...s.th, textAlign: "left", minWidth: 260 }}>Tính năng</th>
                  <th style={s.th}>Tháng</th>
                  <th style={{ ...s.th, color: "#2563eb", background: "#eff6ff" }}>Năm</th>
                  <th style={{ ...s.th, color: "#b45309" }}>Vĩnh viễn</th>
                </tr>
              </thead>

              <tbody>
                {FEATURES.map((section) => (
                  <Fragment key={section.cat}>
                    <tr>
                      <td colSpan={4} style={s.sectionRow}>
                        {section.cat}
                      </td>
                    </tr>

                    {section.rows.map((row, ri) => (
                      <tr key={row.name}>
                        <td style={{
                          ...s.td,
                          color: "#0f172a",
                          fontWeight: row.type ? 800 : 700,
                          background: ri % 2 === 0 ? "#fff" : "#fbfdff",
                        }}>
                          {row.name}
                        </td>
                        {renderCell(row, "month", ri)}
                        {renderCell(row, "year", ri)}
                        {renderCell(row, "life", ri)}
                      </tr>
                    ))}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div style={s.note}>
          <div style={s.noteIcon}>ℹ️</div>
          <div>
            <b style={{ color: "#0f172a" }}>Tất cả gói đều bao gồm 100% tính năng.</b>
            <div style={{ marginTop: 3 }}>
              Gói vĩnh viễn hoàn vốn sau khoảng 34 tháng và bao gồm mọi cập nhật trong tương lai miễn phí. Liên hệ admin để dùng thử 3 ngày miễn phí.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

const s = {
  page: {
    minHeight: "100%",
    height: "100%",
    overflowY: "auto",
    background: "#f6f8fb",
    color: "#0f172a",
    fontFamily: "'Inter','Segoe UI',sans-serif",
    fontSize: 13,
    boxSizing: "border-box",
  },
  container: {
    maxWidth: 1180,
    margin: "0 auto",
    padding: "28px 18px 30px",
  },
  hero: {
    textAlign: "center",
    marginBottom: 18,
  },
  kicker: {
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    background: "#eff6ff",
    color: "#2563eb",
    border: "1px solid #bfdbfe",
    fontSize: 12,
    fontWeight: 800,
    padding: "6px 14px",
    borderRadius: 999,
    marginBottom: 12,
  },
  h1: {
    fontSize: 30,
    lineHeight: 1.1,
    fontWeight: 900,
    color: "#0f172a",
    margin: "0 0 8px",
    letterSpacing: 0,
  },
  desc: {
    maxWidth: 620,
    margin: "0 auto",
    color: "#64748b",
    fontSize: 14,
    lineHeight: 1.6,
  },
  quickStats: {
    display: "grid",
    gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
    gap: 10,
    marginBottom: 18,
  },
  quickItem: {
    background: "#fff",
    border: "1px solid #e5e7eb",
    borderRadius: 10,
    padding: "12px 14px",
    boxShadow: "0 8px 22px rgba(15,23,42,0.04)",
  },
  quickLabel: {
    display: "block",
    color: "#94a3b8",
    fontSize: 11,
    fontWeight: 800,
    textTransform: "uppercase",
    letterSpacing: "0.04em",
  },
  quickValue: {
    display: "block",
    color: "#0f172a",
    fontSize: 20,
    fontWeight: 900,
    marginTop: 4,
  },
  cardGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
    gap: 14,
    marginBottom: 18,
  },
  card: {
    position: "relative",
    background: "#fff",
    border: "1.5px solid #e5e7eb",
    borderRadius: 14,
    padding: "18px 16px 16px",
    transition: "box-shadow .18s ease, transform .18s ease, border-color .18s ease",
    overflow: "hidden",
  },
  ribbon: {
    position: "absolute",
    top: 12,
    right: -34,
    transform: "rotate(35deg)",
    background: "#2563eb",
    color: "#fff",
    fontSize: 10,
    fontWeight: 900,
    padding: "5px 38px",
    boxShadow: "0 8px 18px rgba(37,99,235,0.25)",
  },
  cardTop: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    marginBottom: 16,
  },
  iconBox: {
    width: 42,
    height: 42,
    borderRadius: 11,
    display: "grid",
    placeItems: "center",
    background: "#f8fafc",
    border: "1px solid #e5e7eb",
    fontSize: 22,
  },
  planName: {
    fontSize: 15,
    fontWeight: 900,
    color: "#0f172a",
  },
  planSub: {
    marginTop: 2,
    minHeight: 16,
    fontSize: 11,
    color: "#64748b",
    fontWeight: 700,
  },
  priceLine: {
    display: "flex",
    alignItems: "flex-start",
    justifyContent: "center",
    gap: 3,
    marginBottom: 2,
  },
  currency: {
    color: "#94a3b8",
    fontSize: 14,
    fontWeight: 700,
    marginTop: 5,
  },
  price: {
    color: "#0f172a",
    fontSize: 34,
    fontWeight: 900,
    letterSpacing: 0,
    lineHeight: 1,
  },
  period: {
    textAlign: "center",
    color: "#94a3b8",
    fontSize: 12,
    fontWeight: 700,
    marginBottom: 10,
  },
  tag: {
    height: 26,
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    padding: "0 10px",
    borderRadius: 999,
    border: "1px solid",
    fontSize: 11,
    fontWeight: 900,
    marginBottom: 12,
  },
  tagPlaceholder: {
    height: 26,
    display: "inline-flex",
    alignItems: "center",
    color: "#94a3b8",
    fontSize: 11,
    fontWeight: 700,
    marginBottom: 12,
  },
  cta: {
    width: "100%",
    height: 38,
    borderRadius: 9,
    border: "1px solid",
    fontSize: 13,
    fontWeight: 900,
    cursor: "pointer",
    fontFamily: "inherit",
    marginBottom: 12,
  },
  miniList: {
    display: "grid",
    gap: 7,
    color: "#475569",
    fontSize: 12,
    fontWeight: 700,
  },
  checkWrap: {
    width: 18,
    height: 18,
    display: "inline-grid",
    placeItems: "center",
    borderRadius: 999,
    background: "#ecfdf5",
    border: "1px solid #a7f3d0",
    verticalAlign: "middle",
  },
  tableCard: {
    background: "#fff",
    border: "1px solid #e5e7eb",
    borderRadius: 14,
    overflow: "hidden",
    marginBottom: 14,
    boxShadow: "0 10px 28px rgba(15,23,42,0.05)",
  },
  tableHead: {
    padding: "14px 16px",
    borderBottom: "1px solid #e5e7eb",
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    background: "linear-gradient(180deg,#fff,#f8fafc)",
  },
  tableTitle: {
    fontSize: 14,
    fontWeight: 900,
    color: "#0f172a",
  },
  tableSub: {
    marginTop: 2,
    fontSize: 12,
    color: "#64748b",
  },
  tableBadge: {
    display: "inline-flex",
    alignItems: "center",
    height: 24,
    padding: "0 10px",
    borderRadius: 999,
    background: "#eff6ff",
    border: "1px solid #bfdbfe",
    color: "#2563eb",
    fontSize: 11,
    fontWeight: 900,
    whiteSpace: "nowrap",
  },
  tableScroll: {
    overflowX: "auto",
  },
  table: {
    width: "100%",
    borderCollapse: "separate",
    borderSpacing: 0,
  },
  th: {
    background: "#f8fafc",
    color: "#64748b",
    fontWeight: 900,
    fontSize: 11,
    textTransform: "uppercase",
    letterSpacing: "0.04em",
    padding: "11px 14px",
    textAlign: "center",
    borderBottom: "1px solid #e5e7eb",
    whiteSpace: "nowrap",
  },
  td: {
    padding: "10px 14px",
    borderTop: "1px solid #f1f5f9",
    fontSize: 12,
    verticalAlign: "middle",
  },
  sectionRow: {
    background: "#f1f5f9",
    color: "#475569",
    fontSize: 10.5,
    fontWeight: 900,
    textTransform: "uppercase",
    letterSpacing: "0.06em",
    padding: "7px 14px",
    borderTop: "1px solid #e5e7eb",
  },
  note: {
    background: "#fff",
    border: "1px solid #e5e7eb",
    borderRadius: 12,
    padding: "12px 14px",
    color: "#64748b",
    display: "flex",
    gap: 10,
    alignItems: "flex-start",
    lineHeight: 1.6,
    boxShadow: "0 8px 22px rgba(15,23,42,0.04)",
  },
  noteIcon: {
    width: 30,
    height: 30,
    flexShrink: 0,
    borderRadius: 9,
    display: "grid",
    placeItems: "center",
    background: "#eff6ff",
    border: "1px solid #bfdbfe",
  },
};