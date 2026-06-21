import { useState, useRef, useCallback, useEffect } from "react";
import { useStore } from "../store/useStore";
import { API_URL } from "../config/backend";

const API_BASE = API_URL.replace(/\/api$/, "");

const PLATFORMS = [
  { label: "Facebook", value: "site:facebook.com" },
  { label: "Zalo Blog", value: "site:zalo.me" },
  { label: "Tất cả trang", value: "" },
  { label: "Twitter/X", value: "site:twitter.com" },
  { label: "YouTube", value: "site:youtube.com" },
];

const S = {
  page: {
    minHeight: "100vh",
    background: "#e6f7ff",
    color: "#0f172a",
    fontFamily: "var(--sans)",
    fontSize: 13,
  },
  header: {
    height: 52,
    padding: "0 18px",
    display: "flex",
    alignItems: "center",
    gap: 10,
    background: "#ffffff",
    borderBottom: "1px solid #e5e7eb",
    position: "sticky",
    top: 0,
    zIndex: 20,
  },
  mark: {
    width: 9,
    height: 9,
    borderRadius: 999,
    background: "#2563eb",
    boxShadow: "0 0 0 4px #dbeafe",
  },
  title: {
    fontWeight: 900,
    fontSize: 14,
    letterSpacing: "0.02em",
  },
  subTitle: {
    marginLeft: "auto",
    fontSize: 11,
    color: "#94a3b8",
    fontFamily: "monospace",
  },
  shell: {
    padding: 14,
    display: "grid",
    gap: 12,
  },
  card: {
    background: "#fff",
    border: "1px solid #e5e7eb",
    borderRadius: 10,
    overflow: "hidden",
    boxShadow: "0 10px 28px rgba(15,23,42,0.05)",
  },
  cardHead: {
    minHeight: 42,
    padding: "0 14px",
    display: "flex",
    alignItems: "center",
    gap: 8,
    justifyContent: "space-between",
    background: "linear-gradient(180deg,#fff,#f8fafc)",
    borderBottom: "1px solid #e5e7eb",
    fontWeight: 900,
    fontSize: 13,
  },
  badge: {
    display: "inline-flex",
    alignItems: "center",
    height: 22,
    padding: "0 9px",
    borderRadius: 999,
    background: "#eff6ff",
    color: "#2563eb",
    fontSize: 11,
    fontWeight: 800,
  },
  configGrid: {
    padding: 14,
    display: "grid",
    gridTemplateColumns: "minmax(230px, 1fr) minmax(230px, 1fr) minmax(260px, 1fr) 230px",
    gap: 14,
    alignItems: "start",
  },
  label: {
    fontSize: 11,
    color: "#64748b",
    fontWeight: 900,
    marginBottom: 5,
    textTransform: "uppercase",
    letterSpacing: "0.04em",
  },
  input: {
    width: "100%",
    padding: "8px 10px",
    borderRadius: 8,
    border: "1px solid #dbe3ef",
    background: "#fff",
    color: "#0f172a",
    fontSize: 12,
    fontFamily: "inherit",
    outline: "none",
  },
  textarea: {
    width: "100%",
    minHeight: 72,
    padding: "9px 10px",
    borderRadius: 8,
    border: "1px solid #dbe3ef",
    background: "#fff",
    color: "#0f172a",
    fontSize: 12,
    fontFamily: "inherit",
    resize: "vertical",
    outline: "none",
  },
  statBox: {
    background: "#f8fafc",
    border: "1px solid #e5e7eb",
    borderRadius: 9,
    padding: 10,
    fontSize: 11,
    color: "#64748b",
  },
  btnPrimary: {
    width: "100%",
    height: 36,
    border: 0,
    borderRadius: 8,
    background: "#2563eb",
    color: "#fff",
    fontWeight: 900,
    fontSize: 13,
    cursor: "pointer",
    boxShadow: "0 8px 18px rgba(37,99,235,0.2)",
  },
  btnDanger: {
    width: "100%",
    height: 34,
    border: 0,
    borderRadius: 8,
    background: "#dc2626",
    color: "#fff",
    fontWeight: 900,
    fontSize: 12,
    cursor: "pointer",
  },
  btnGhost: {
    height: 32,
    padding: "0 12px",
    borderRadius: 8,
    border: "1px solid #dbe3ef",
    background: "#fff",
    color: "#475569",
    fontWeight: 800,
    fontSize: 12,
    cursor: "pointer",
    fontFamily: "inherit",
  },
  toolbar: {
    padding: "10px 14px",
    borderBottom: "1px solid #e5e7eb",
    display: "flex",
    alignItems: "center",
    gap: 8,
    background: "#f8fafc",
    flexWrap: "wrap",
  },
  tableWrap: {
    overflowX: "auto",
    maxHeight: 420,
    overflowY: "auto",
  },
  table: {
    width: "100%",
    borderCollapse: "separate",
    borderSpacing: 0,
  },
  th: {
    position: "sticky",
    top: 0,
    zIndex: 2,
    background: "#f8fafc",
    color: "#64748b",
    fontWeight: 900,
    fontSize: 11,
    textTransform: "uppercase",
    letterSpacing: "0.04em",
    padding: "10px 12px",
    textAlign: "left",
    borderBottom: "1px solid #e5e7eb",
    whiteSpace: "nowrap",
  },
  td: {
    padding: "9px 12px",
    borderBottom: "1px solid #f1f5f9",
    verticalAlign: "middle",
  },
  footer: {
    background: "#f8fafc",
    borderTop: "1px solid #e5e7eb",
    padding: "8px 14px",
    fontSize: 11,
    color: "#94a3b8",
    display: "flex",
    gap: 20,
    alignItems: "center",
  },
};

function CopyBtn({ text }) {
  const [copied, setCopied] = useState(false);

  if (!text) return <span style={{ color: "#cbd5e1", fontSize: 11 }}>—</span>;

  const handle = (e) => {
    e.stopPropagation();
    navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  };

  return (
    <button
      onClick={handle}
      title={text}
      style={{
        maxWidth: 180,
        height: 26,
        padding: "0 9px",
        display: "inline-flex",
        alignItems: "center",
        gap: 5,
        borderRadius: 7,
        border: `1px solid ${copied ? "#86efac" : "#dbe3ef"}`,
        background: copied ? "#ecfdf5" : "#fff",
        color: copied ? "#047857" : "#334155",
        cursor: "pointer",
        fontSize: 11,
        fontWeight: 800,
        fontFamily: "monospace",
        overflow: "hidden",
        textOverflow: "ellipsis",
        whiteSpace: "nowrap",
      }}
    >
      {copied ? "Đã copy" : text.length > 24 ? `${text.slice(0, 22)}...` : text}
    </button>
  );
}

function ProgressTicker({ pages, delayMs, startPage }) {
  const [elapsed, setElapsed] = useState(0);
  const startRef = useRef(Date.now());

  const avgPageMs = 10000 + Number(delayMs);
  const totalEstMs = Math.max(1, pages * avgPageMs);

  useEffect(() => {
    startRef.current = Date.now();
    const id = setInterval(() => {
      setElapsed(Date.now() - startRef.current);
    }, 500);
    return () => clearInterval(id);
  }, []);

  const currentPage = Math.min(Math.floor(elapsed / avgPageMs) + 1, pages);
  const pct = Math.min(Math.round((elapsed / totalEstMs) * 100), 99);

  return (
    <div style={{ display: "grid", gap: 8, marginTop: 10 }}>
      <div style={{ height: 6, background: "#e5e7eb", borderRadius: 999, overflow: "hidden" }}>
        <div style={{
          height: "100%",
          width: `${pct}%`,
          borderRadius: 999,
          background: "#2563eb",
          transition: "width 0.4s ease",
        }} />
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
        {Array.from({ length: Number(pages) }, (_, i) => i + 1).map((s) => {
          const done = s < currentPage;
          const active = s === currentPage;
          return (
            <span
              key={s}
              style={{
                width: active ? 22 : 18,
                height: active ? 22 : 18,
                display: "grid",
                placeItems: "center",
                borderRadius: 999,
                background: done ? "#22c55e" : active ? "#2563eb" : "#e5e7eb",
                color: done || active ? "#fff" : "#94a3b8",
                fontSize: 9,
                fontWeight: 900,
              }}
            >
              {done ? "✓" : s + Number(startPage)}
            </span>
          );
        })}
      </div>

      <div style={{ fontSize: 10, color: "#94a3b8", lineHeight: 1.4 }}>
        Trang {currentPage}/{pages} · {pct}% · {Math.round(elapsed / 1000)}s
      </div>
    </div>
  );
}

export default function ZaloGroupFinder() {
  const selectedAccountIds = useStore((s) => s.selectedAccountIds);
  const [keyword, setKeyword] = useState("");
  const [keyword2, setKeyword2] = useState("");
  const [platform, setPlatform] = useState("site:facebook.com");
  const [pages, setPages] = useState(3);
  const [startPage, setStartPage] = useState(0);
  const [delayMs, setDelayMs] = useState(2000);

  const [status, setStatus] = useState("idle");
  const [statusMsg, setStatusMsg] = useState("Đang chờ...");
  const [data, setData] = useState([]);
  const [errors, setErrors] = useState([]);
  const [blocked, setBlocked] = useState(false);
  const [queryUsed, setQueryUsed] = useState("");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState([]);

  const abortRef = useRef(null);

  const handleSearch = useCallback(async () => {
    if (!keyword.trim()) {
      setStatusMsg("Vui lòng nhập từ khóa");
      setStatus("error");
      return;
    }

    setStatus("loading");
    setStatusMsg(`Đang scrape ${pages} trang Google...`);
    setData([]);
    setErrors([]);
    setSelected([]);
    setBlocked(false);
    setQueryUsed("");

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const accountId = selectedAccountIds?.[0] || "";
      const res = await fetch(`${API_BASE}/api/zalo-search/scrape`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          keyword: keyword.trim(),
          keyword2: keyword2.trim(),
          platform,
          pages: Number(pages),
          startPage: Number(startPage),
          delayMs: Number(delayMs),
          accountId,
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || `HTTP ${res.status}`);
      }

      const json = await res.json();
      const total = (json.links || []).length;

      setData(json.links || []);
      setErrors(json.errors || []);
      setBlocked(json.blocked || false);
      setQueryUsed(json.query || "");

      if (json.blocked) {
        setStatusMsg(`Google chặn - tìm được ${total} nhóm`);
        setStatus("error");
      } else {
        setStatusMsg(`Hoàn thành - ${total} link nhóm`);
        setStatus("done");
      }
    } catch (err) {
      if (err.name === "AbortError") {
        setStatusMsg("Đã dừng tìm kiếm");
        setStatus("idle");
      } else {
        setStatusMsg(`Lỗi: ${err.message}`);
        setStatus("error");
      }
    }
  }, [keyword, keyword2, platform, pages, startPage, delayMs, selectedAccountIds]);

  const handleStop = () => abortRef.current?.abort();

  const filtered = data.filter((r) => {
    const q = search.toLowerCase();
    return (
      r.link.toLowerCase().includes(q) ||
      (r.groupName || "").toLowerCase().includes(q) ||
      (r.groupId || "").toLowerCase().includes(q) ||
      (r.title || "").toLowerCase().includes(q) ||
      (r.snippet || "").toLowerCase().includes(q)
    );
  });

  const allChecked = filtered.length > 0 && filtered.every((r) => selected.includes(r.link));

  const toggleAll = () => setSelected(allChecked ? [] : filtered.map((r) => r.link));

  const toggle = (link) => {
    setSelected((prev) => prev.includes(link) ? prev.filter((x) => x !== link) : [...prev, link]);
  };

  const rows = () => selected.length ? filtered.filter((r) => selected.includes(r.link)) : filtered;

  const exportTxt = () => {
    const blob = new Blob([rows().map((r) => r.link).join("\n")], { type: "text/plain" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `zalo_groups_${Date.now()}.txt`;
    a.click();
  };

  const exportCsv = () => {
    const csv = [
      "STT,Link Zalo,Tiêu đề,Snippet,Nguồn,Từ khóa",
      ...rows().map((r, i) =>
        `${i + 1},${r.link},"${(r.title || "").replace(/"/g, '""')}","${(r.snippet || "").replace(/"/g, '""')}",${r.source || ""},${r.kw || ""}`
      ),
    ].join("\n");

    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `zalo_groups_${Date.now()}.csv`;
    a.click();
  };

  const loading = status === "loading";
  const dotColor = loading ? "#22c55e" : status === "done" ? "#2563eb" : status === "error" ? "#dc2626" : "#cbd5e1";

  return (
    <div style={S.page}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Inter:wght@300;400;450;500;600;700;800&display=swap');
        *{box-sizing:border-box}
        ::-webkit-scrollbar{width:6px;height:6px}
        ::-webkit-scrollbar-track{background:#f1f5f9}
        ::-webkit-scrollbar-thumb{background:#cbd5e1;border-radius:999px}
        ::-webkit-scrollbar-thumb:hover{background:#94a3b8}
        @keyframes gfSpin{to{transform:rotate(360deg)}}
        @keyframes gfPulse{0%,100%{opacity:1}50%{opacity:.35}}
        .gf-input:focus{border-color:#2563eb!important;box-shadow:0 0 0 3px rgba(37,99,235,.1)!important}
        .gf-row:hover{background:#f8fafc!important}
        .gf-row-sel{background:#eff6ff!important}
      `}</style>

      <div style={S.header}>
        <div style={S.mark} />
        <div style={S.title}>ZALO GROUP FINDER</div>
        <div style={S.subTitle}>Tìm link nhóm từ Google</div>
      </div>

      <div style={S.shell}>
        <div style={S.card}>
          <div style={S.cardHead}>
            <span>Cấu hình tìm kiếm</span>
            <span style={S.badge}>{loading ? "Đang chạy" : "Sẵn sàng"}</span>
          </div>

          <div style={S.configGrid}>
            <div>
              <div style={S.label}>Từ khóa chính *</div>
              <textarea
                className="gf-input"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="VD: chứng khoán, bất động sản..."
                rows={3}
                style={S.textarea}
              />
            </div>

            <div>
              <div style={S.label}>Từ khóa phụ</div>
              <textarea
                className="gf-input"
                value={keyword2}
                onChange={(e) => setKeyword2(e.target.value)}
                placeholder="VD: Hà Nội, TPHCM..."
                rows={3}
                style={S.textarea}
              />
            </div>

            <div style={{ display: "grid", gap: 9 }}>
              <div>
                <div style={S.label}>Nền tảng</div>
                <select
                  className="gf-input"
                  value={platform}
                  onChange={(e) => setPlatform(e.target.value)}
                  style={S.input}
                >
                  {PLATFORMS.map((p) => (
                    <option key={p.value} value={p.value}>{p.label}</option>
                  ))}
                </select>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
                {[
                  ["Số trang", pages, setPages, 1, 10, 1],
                  ["Bắt đầu", startPage, setStartPage, 0, 50, 1],
                  ["Delay", delayMs, setDelayMs, 500, 10000, 500],
                ].map(([label, val, set, min, max, step]) => (
                  <div key={label}>
                    <div style={{ ...S.label, fontSize: 10, marginBottom: 4 }}>{label}</div>
                    <input
                      className="gf-input"
                      type="number"
                      value={val}
                      onChange={(e) => set(e.target.value)}
                      min={min}
                      max={max}
                      step={step}
                      style={S.input}
                    />
                  </div>
                ))}
              </div>
            </div>

            <div style={{ display: "grid", gap: 8 }}>
              <div style={S.statBox}>
                <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                  <span style={{
                    width: 8,
                    height: 8,
                    borderRadius: 999,
                    background: dotColor,
                    animation: loading ? "gfPulse 1.3s infinite" : "none",
                  }} />
                  {loading && (
                    <span style={{
                      width: 12,
                      height: 12,
                      border: "2px solid #e5e7eb",
                      borderTopColor: "#2563eb",
                      borderRadius: 999,
                      animation: "gfSpin .7s linear infinite",
                    }} />
                  )}
                  <span style={{ color: "#0f172a", fontWeight: 800 }}>{statusMsg}</span>
                </div>

                {loading && (
                  <ProgressTicker
                    pages={Number(pages)}
                    delayMs={Number(delayMs)}
                    startPage={Number(startPage)}
                  />
                )}
              </div>

              <button
                onClick={handleSearch}
                disabled={loading}
                style={{
                  ...S.btnPrimary,
                  opacity: loading ? 0.55 : 1,
                  cursor: loading ? "not-allowed" : "pointer",
                }}
              >
                {loading ? "Đang chạy..." : "Start"}
              </button>

              {loading && (
                <button onClick={handleStop} style={S.btnDanger}>
                  Dừng
                </button>
              )}

              {queryUsed && !loading && (
                <div style={{ ...S.statBox, wordBreak: "break-all", fontFamily: "monospace", fontSize: 10 }}>
                  <div style={{ color: "#2563eb", fontWeight: 900, marginBottom: 3 }}>Query</div>
                  {queryUsed}
                </div>
              )}

              {blocked && (
                <div style={{
                  padding: "8px 10px",
                  borderRadius: 8,
                  background: "#fef2f2",
                  border: "1px solid #fecaca",
                  color: "#dc2626",
                  fontSize: 11,
                  fontWeight: 700,
                }}>
                  Google chặn captcha. Hãy đợi hoặc đổi IP.
                </div>
              )}

              {errors.length > 0 && (
                <details>
                  <summary style={{ fontSize: 11, color: "#dc2626", cursor: "pointer", fontWeight: 800 }}>
                    {errors.length} lỗi trang
                  </summary>
                  <div style={{ marginTop: 5, fontSize: 11, color: "#64748b", lineHeight: 1.6 }}>
                    {errors.map((e, i) => <div key={i}>• {e}</div>)}
                  </div>
                </details>
              )}
            </div>
          </div>
        </div>

        <div style={S.card}>
          <div style={S.cardHead}>
            <span>Danh sách link nhóm</span>
            {data.length > 0 && <span style={S.badge}>{filtered.length}/{data.length} link</span>}
          </div>

          <div style={S.toolbar}>
            <input
              className="gf-input"
              placeholder="Lọc theo link, tiêu đề..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ ...S.input, width: 280 }}
            />

            <div style={{ marginLeft: "auto", display: "flex", gap: 8 }}>
              <button onClick={exportCsv} style={S.btnGhost}>Xuất CSV</button>
              <button onClick={exportTxt} style={S.btnGhost}>Xuất TXT</button>
            </div>
          </div>

          <div style={S.tableWrap}>
            <table style={S.table}>
              <thead>
                <tr>
                  <th style={{ ...S.th, width: 42 }}>
                    <input
                      type="checkbox"
                      checked={allChecked}
                      onChange={toggleAll}
                      style={{ accentColor: "#2563eb" }}
                    />
                  </th>
                  <th style={{ ...S.th, width: 56 }}>STT</th>
                  <th style={S.th}>Link Zalo</th>
                  <th style={S.th}>Tiêu đề</th>
                  <th style={S.th}>Snippet</th>
                  <th style={S.th}>Nguồn</th>
                </tr>
              </thead>

              <tbody>
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ textAlign: "center", padding: "48px 0", color: "#94a3b8" }}>
                      {loading ? (
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
                          <span style={{
                            width: 15,
                            height: 15,
                            border: "2px solid #e5e7eb",
                            borderTopColor: "#2563eb",
                            borderRadius: 999,
                            animation: "gfSpin .7s linear infinite",
                          }} />
                          Đang chờ kết quả từ server...
                        </span>
                      ) : (
                        <div>
                          <div style={{ fontSize: 28, marginBottom: 8 }}>🔍</div>
                          <div>Nhập từ khóa và nhấn Start</div>
                        </div>
                      )}
                    </td>
                  </tr>
                ) : filtered.map((row, i) => {
                  const isSel = selected.includes(row.link);
                  const slug = (row.link || "").replace("https://zalo.me/g/", "").slice(0, 4).toUpperCase();

                  return (
                    <tr
                      key={row.link + i}
                      className={isSel ? "gf-row-sel" : "gf-row"}
                      onClick={() => toggle(row.link)}
                      style={{ cursor: "pointer", background: "#fff" }}
                    >
                      <td style={S.td} onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={isSel}
                          onChange={() => toggle(row.link)}
                          style={{ accentColor: "#2563eb" }}
                        />
                      </td>
                      <td style={{ ...S.td, color: "#94a3b8", fontSize: 12 }}>{i + 1}</td>
                      <td style={S.td} onClick={(e) => e.stopPropagation()}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <div style={{
                            width: 30,
                            height: 30,
                            borderRadius: 999,
                            display: "grid",
                            placeItems: "center",
                            flexShrink: 0,
                            background: "#eff6ff",
                            border: "1px solid #bfdbfe",
                            color: "#2563eb",
                            fontSize: 9,
                            fontWeight: 900,
                          }}>
                            {slug}
                          </div>
                          <CopyBtn text={row.link} />
                        </div>
                      </td>
                      <td style={{
                        ...S.td,
                        maxWidth: 240,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                        fontWeight: 700,
                      }}>
                        {row.title || <span style={{ color: "#cbd5e1" }}>—</span>}
                      </td>
                      <td style={{
                        ...S.td,
                        maxWidth: 320,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                        color: "#64748b",
                        fontSize: 12,
                      }}>
                        {row.snippet || "—"}
                      </td>
                      <td style={S.td} onClick={(e) => e.stopPropagation()}>
                        <CopyBtn text={row.source} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div style={S.footer}>
            <span>Lọc đến: <b style={{ color: "#2563eb" }}>{filtered.length}</b></span>
            <span>Đã chọn: <b style={{ color: "#2563eb" }}>{selected.length}</b></span>
            <span>Tất cả: <b style={{ color: "#2563eb" }}>{data.length}</b></span>
            {selected.length > 0 && (
              <button
                onClick={() => setSelected([])}
                style={{
                  marginLeft: "auto",
                  background: "none",
                  border: 0,
                  color: "#94a3b8",
                  cursor: "pointer",
                  fontSize: 11,
                  fontWeight: 800,
                  fontFamily: "inherit",
                }}
              >
                Bỏ chọn
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
