import { useState, useRef, useCallback, useEffect } from "react";

const API_BASE = import.meta.env.VITE_BACKEND_URL || "http://localhost:5000";

const PLATFORMS = [
  { label: "Facebook", value: "site:facebook.com" },
  { label: "Zalo Blog", value: "site:zalo.me" },
  { label: "Tất cả trang", value: "" },
  { label: "Twitter/X", value: "site:twitter.com" },
  { label: "YouTube", value: "site:youtube.com" },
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
      padding: "2px 7px", maxWidth: 160, overflow: "hidden",
      textOverflow: "ellipsis", whiteSpace: "nowrap",
      display: "inline-flex", alignItems: "center", gap: 4,
      transition: "all 0.15s",
    }}>
      {copied ? "✓ Đã copy" : `📋 ${text.length > 20 ? text.slice(0, 18) + "…" : text}`}
    </button>
  );
}

// ── Progress ticker khi đang loading ─────────────────────────────────────────
function ProgressTicker({ pages, delayMs, startPage }) {
  const [, setTick] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const startRef = useRef(Date.now());

  // Ước tính thời gian mỗi trang: scrape ~5-15s + delay
  const avgPageMs = 10000 + Number(delayMs);
  const totalEstMs = pages * avgPageMs;

  useEffect(() => {
    startRef.current = Date.now();
    const id = setInterval(() => {
      const el = Date.now() - startRef.current;
      setElapsed(el);
      setTick(t => t + 1);
    }, 500);
    return () => clearInterval(id);
  }, []);

  const currentPage = Math.min(Math.floor(elapsed / avgPageMs) + 1, pages);
  const pct = Math.min(Math.round((elapsed / totalEstMs) * 100), 99);

  const steps = Array.from({ length: pages }, (_, i) => i + 1);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {/* Progress bar */}
      <div style={{ background: "#e5e7eb", borderRadius: 99, height: 6, overflow: "hidden" }}>
        <div style={{
          height: "100%", borderRadius: 99,
          background: "linear-gradient(90deg,#3b82f6,#60a5fa)",
          width: `${pct}%`,
          transition: "width 0.5s ease",
        }} />
      </div>

      {/* Step dots */}
      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
        {steps.map(s => {
          const done = s < currentPage;
          const active = s === currentPage;
          return (
            <div key={s} style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <div style={{
                width: active ? 20 : 16,
                height: active ? 20 : 16,
                borderRadius: "50%",
                background: done ? "#22c55e" : active ? "#3b82f6" : "#e5e7eb",
                border: active ? "2px solid #bfdbfe" : "none",
                display: "flex", alignItems: "center", justifyContent: "center",
                fontSize: 9, fontWeight: 700,
                color: done || active ? "#fff" : "#9ca3af",
                transition: "all 0.3s",
                flexShrink: 0,
              }}>
                {done ? "✓" : s + Number(startPage)}
              </div>
              {s < pages && (
                <div style={{ width: 16, height: 1.5, background: done ? "#22c55e" : "#e5e7eb", borderRadius: 1, transition: "background 0.3s" }} />
              )}
            </div>
          );
        })}
        <span style={{ marginLeft: 6, fontSize: 11, color: "#6b7280" }}>
          Trang {currentPage}/{pages} · {pct}% · {Math.round(elapsed / 1000)}s
        </span>
      </div>

      {/* Hint */}
      <div style={{ fontSize: 10, color: "#9ca3af", lineHeight: 1.5 }}>
        {currentPage <= pages
          ? `⏳ Đang scrape trang ${currentPage + Number(startPage)} từ Google... (mỗi trang ~${Math.round(avgPageMs / 1000)}s)`
          : "⏳ Đang xử lý kết quả..."}
      </div>
    </div>
  );
}

// ── Main ──────────────────────────────────────────────────────────────────────
export default function ZaloGroupFinder() {
  const [keyword, setKeyword]     = useState("");
  const [keyword2, setKeyword2]   = useState("");
  const [platform, setPlatform]   = useState("site:facebook.com");
  const [pages, setPages]         = useState(3);
  const [startPage, setStartPage] = useState(0);
  const [delayMs, setDelayMs]     = useState(2000);

  const [status, setStatus]       = useState("idle");
  const [statusMsg, setStatusMsg] = useState("Đang chờ...");
  const [data, setData]           = useState([]);
  const [errors, setErrors]       = useState([]);
  const [blocked, setBlocked]     = useState(false);
  const [queryUsed, setQueryUsed] = useState("");
  const [search, setSearch]       = useState("");
  const [selected, setSelected]   = useState([]);

  const abortRef = useRef(null);

  const handleSearch = useCallback(async () => {
    if (!keyword.trim()) {
      setStatusMsg("⚠ Vui lòng nhập từ khóa!");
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
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || `HTTP ${res.status}`);
      }
      const json = await res.json();
      setData(json.links || []);
      setErrors(json.errors || []);
      setBlocked(json.blocked || false);
      setQueryUsed(json.query || "");
      const total = (json.links || []).length;
      if (json.blocked) {
        setStatusMsg(`⚠ Google chặn — tìm được ${total} nhóm`);
        setStatus("error");
      } else {
        setStatusMsg(`✓ Hoàn thành — ${total} link nhóm`);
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
  }, [keyword, keyword2, platform, pages, startPage, delayMs]);

  const handleStop = () => abortRef.current?.abort();

  const filtered = data.filter(r => {
    const q = search.toLowerCase();
    return (
      r.link.toLowerCase().includes(q) ||
      (r.title || "").toLowerCase().includes(q) ||
      (r.snippet || "").toLowerCase().includes(q)
    );
  });

  const allChecked = filtered.length > 0 && filtered.every(r => selected.includes(r.link));
  const toggleAll  = () => setSelected(allChecked ? [] : filtered.map(r => r.link));
  const toggle     = (link) => setSelected(prev =>
    prev.includes(link) ? prev.filter(x => x !== link) : [...prev, link]
  );

  const rows = () => selected.length ? filtered.filter(r => selected.includes(r.link)) : filtered;

  const exportTxt = () => {
    const blob = new Blob([rows().map(r => r.link).join("\n")], { type: "text/plain" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `zalo_groups_${Date.now()}.txt`;
    a.click();
  };

  const exportCsv = () => {
    const csv = [
      "STT,Link Zalo,Tiêu đề,Snippet,Nguồn,Từ khóa",
      ...rows().map((r, i) =>
        `${i+1},${r.link},"${(r.title||"").replace(/"/g,'""')}","${(r.snippet||"").replace(/"/g,'""')}",${r.source||""},${r.kw||""}`
      ),
    ].join("\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `zalo_groups_${Date.now()}.csv`;
    a.click();
  };

  const loading = status === "loading";
  const dotColor = loading ? "#22c55e" : status === "done" ? "#3b82f6" : status === "error" ? "#ef4444" : "#d1d5db";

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
        .gf-btn-pri:hover{filter:brightness(1.08)}
        .gf-btn-pri:disabled{background:#e5e7eb!important;color:#9ca3af!important;cursor:not-allowed;filter:none}
      `}</style>

      {/* Header */}
      <div style={{ background: "#fff", borderBottom: "1px solid #e5e7eb", padding: "10px 18px", display: "flex", alignItems: "center", gap: 10 }}>
        <div style={{ width: 8, height: 8, borderRadius: "50%", background: "#3b82f6", boxShadow: "0 0 8px #3b82f688" }} />
        <span style={{ fontWeight: 700, fontSize: 14, color: "#1f2937", letterSpacing: "0.01em" }}>ZALO GROUP FINDER</span>
        <span style={{ marginLeft: "auto", fontSize: 11, color: "#9ca3af", fontFamily: "monospace" }}>Tìm link nhóm từ Google</span>
      </div>

      <div style={{ padding: 14, display: "flex", flexDirection: "column", gap: 12 }}>

        {/* ── Cấu hình ── */}
        <div style={{ background: "#fff", border: "1px solid #e5e7eb", borderRadius: 10, overflow: "hidden", boxShadow: "0 1px 3px rgba(0,0,0,0.04)" }}>
          <div style={{ padding: "10px 14px", borderBottom: "1px solid #f3f4f6", fontWeight: 600, fontSize: 12, color: "#374151", background: "#fafafa" }}>
            ⚙ Cấu hình
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr auto", gap: 14, padding: "12px 14px", alignItems: "start" }}>

            {/* Keyword 1 */}
            <div>
              <div style={{ fontSize: 11, color: "#6b7280", fontWeight: 500, marginBottom: 4, textTransform: "uppercase", letterSpacing: "0.06em" }}>Từ khóa chính *</div>
              <textarea className="gf-input" value={keyword} onChange={e => setKeyword(e.target.value)}
                placeholder="VD: chứng khoán, bất động sản..." rows={3}
                style={{ width: "100%", padding: "7px 10px", borderRadius: 7, border: "1px solid #d1d5db", background: "#fff", color: "#111827", fontSize: 12, fontFamily: "inherit", resize: "vertical", minHeight: 66 }} />
            </div>

            {/* Keyword 2 */}
            <div>
              <div style={{ fontSize: 11, color: "#6b7280", fontWeight: 500, marginBottom: 4, textTransform: "uppercase", letterSpacing: "0.06em" }}>Từ khóa phụ (tuỳ chọn)</div>
              <textarea className="gf-input" value={keyword2} onChange={e => setKeyword2(e.target.value)}
                placeholder="VD: Hà Nội, TPHCM..." rows={3}
                style={{ width: "100%", padding: "7px 10px", borderRadius: 7, border: "1px solid #d1d5db", background: "#fff", color: "#111827", fontSize: 12, fontFamily: "inherit", resize: "vertical", minHeight: 66 }} />
            </div>

            {/* Platform + params */}
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <div>
                <div style={{ fontSize: 11, color: "#6b7280", fontWeight: 500, marginBottom: 4, textTransform: "uppercase", letterSpacing: "0.06em" }}>Nền tảng</div>
                <select className="gf-input" value={platform} onChange={e => setPlatform(e.target.value)}
                  style={{ width: "100%", padding: "7px 10px", borderRadius: 7, border: "1px solid #d1d5db", background: "#fff", color: "#374151", fontSize: 12, fontFamily: "inherit" }}>
                  {PLATFORMS.map(p => <option key={p.value} value={p.value}>{p.label}</option>)}
                </select>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
                {[
                  ["Số trang", pages, setPages, 1, 10, 1],
                  ["Trang bắt đầu", startPage, setStartPage, 0, 50, 1],
                  ["Delay (ms)", delayMs, setDelayMs, 500, 10000, 500],
                ].map(([label, val, set, min, max, step]) => (
                  <div key={label}>
                    <div style={{ fontSize: 10, color: "#9ca3af", fontWeight: 500, marginBottom: 3, textTransform: "uppercase", letterSpacing: "0.06em" }}>{label}</div>
                    <input type="number" className="gf-input" value={val}
                      onChange={e => set(e.target.value)} min={min} max={max} step={step}
                      style={{ width: "100%", padding: "6px 8px", borderRadius: 7, border: "1px solid #d1d5db", background: "#fff", color: "#111827", fontSize: 12, fontFamily: "inherit" }} />
                  </div>
                ))}
              </div>
            </div>

            {/* Controls */}
            <div style={{ display: "flex", flexDirection: "column", gap: 8, minWidth: 210 }}>

              {/* Status box */}
              <div style={{ background: "#f9fafb", border: "1px solid #e5e7eb", borderRadius: 7, padding: "9px 11px", fontSize: 11, color: "#6b7280" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: loading ? 10 : 0 }}>
                  <div style={{ width: 7, height: 7, borderRadius: "50%", background: dotColor, flexShrink: 0, animation: loading ? "gbPulse 1.4s infinite" : "none" }} />
                  <span style={{ color: "#111827", fontWeight: 500, display: "flex", alignItems: "center", gap: 6 }}>
                    {loading && (
                      <span style={{ display: "inline-block", width: 10, height: 10, border: "2px solid #e5e7eb", borderTopColor: "#3b82f6", borderRadius: "50%", animation: "gbSpin 0.7s linear infinite" }} />
                    )}
                    {statusMsg}
                  </span>
                </div>

                {/* Live progress ticker */}
                {loading && (
                  <ProgressTicker
                    pages={Number(pages)}
                    delayMs={Number(delayMs)}
                    startPage={Number(startPage)}
                  />
                )}
              </div>

              <button className="gf-btn-pri" onClick={handleSearch} disabled={loading}
                style={{ background: "linear-gradient(135deg,#3b82f6,#2563eb)", color: "#fff", border: "none", borderRadius: 7, padding: "8px 0", fontWeight: 600, fontSize: 12, cursor: "pointer", fontFamily: "inherit", width: "100%" }}>
                {loading ? "Đang chạy..." : "▶  Start"}
              </button>

              {loading && (
                <button onClick={handleStop}
                  style={{ background: "#ef4444", color: "#fff", border: "none", borderRadius: 7, padding: "7px 0", fontWeight: 600, fontSize: 12, cursor: "pointer", fontFamily: "inherit", width: "100%" }}>
                  ⏹ Dừng
                </button>
              )}

              {queryUsed && !loading && (
                <div style={{ background: "#f9fafb", border: "1px solid #e5e7eb", borderRadius: 7, padding: "6px 9px", fontSize: 10, color: "#6b7280", wordBreak: "break-all", lineHeight: 1.5, fontFamily: "monospace" }}>
                  <div style={{ color: "#2563eb", marginBottom: 2, fontWeight: 600 }}>Query:</div>
                  {queryUsed}
                </div>
              )}

              {blocked && (
                <div style={{ background: "#fef2f2", border: "1px solid #fecaca", borderRadius: 7, padding: "6px 9px", fontSize: 10, color: "#dc2626", lineHeight: 1.5 }}>
                  ⚠ Google chặn (captcha). Hãy đợi hoặc đổi IP.
                </div>
              )}

              {errors.length > 0 && (
                <details>
                  <summary style={{ fontSize: 10, color: "#ef4444", cursor: "pointer" }}>{errors.length} lỗi trang</summary>
                  <div style={{ marginTop: 4, fontSize: 10, color: "#6b7280", lineHeight: 1.6 }}>
                    {errors.map((e, i) => <div key={i}>• {e}</div>)}
                  </div>
                </details>
              )}
            </div>
          </div>
        </div>

        {/* ── Kết quả ── */}
        <div style={{ background: "#fff", border: "1px solid #e5e7eb", borderRadius: 10, overflow: "hidden", boxShadow: "0 1px 3px rgba(0,0,0,0.04)" }}>
          <div style={{ padding: "10px 14px", borderBottom: "1px solid #f3f4f6", fontWeight: 600, fontSize: 12, color: "#374151", background: "#fafafa", display: "flex", alignItems: "center", gap: 8 }}>
            📋 Danh sách link nhóm
            {data.length > 0 && (
              <span style={{ background: "#eff6ff", color: "#2563eb", borderRadius: 10, padding: "1px 8px", fontSize: 11, fontWeight: 500 }}>
                {filtered.length}/{data.length} link
              </span>
            )}
          </div>

          {/* Toolbar */}
          <div style={{ padding: "9px 14px", borderBottom: "1px solid #f3f4f6", display: "flex", alignItems: "center", gap: 8, background: "#fafafa", flexWrap: "wrap" }}>
            <input className="gf-input" placeholder="🔍 Lọc theo link, tiêu đề..." value={search}
              onChange={e => setSearch(e.target.value)}
              style={{ width: 260, padding: "6px 10px", borderRadius: 7, border: "1px solid #d1d5db", background: "#fff", color: "#111827", fontSize: 12, fontFamily: "inherit" }} />
            <div style={{ marginLeft: "auto", display: "flex", gap: 7 }}>
              <button className="gf-btn-sec" onClick={exportCsv}
                style={{ background: "#fff", color: "#374151", border: "1px solid #d1d5db", borderRadius: 7, padding: "6px 13px", fontSize: 12, fontWeight: 500, cursor: "pointer", fontFamily: "inherit" }}>
                ⬇ Xuất CSV
              </button>
              <button className="gf-btn-sec" onClick={exportTxt}
                style={{ background: "#fff", color: "#374151", border: "1px solid #d1d5db", borderRadius: 7, padding: "6px 13px", fontSize: 12, fontWeight: 500, cursor: "pointer", fontFamily: "inherit" }}>
                ⬇ Xuất Txt
              </button>
            </div>
          </div>

          {/* Table */}
          <div style={{ overflowX: "auto", maxHeight: 380, overflowY: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr>
                  {[null, "STT", "Link Zalo", "Tiêu đề", "Snippet", "Nguồn"].map((h, i) => (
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
                    <td colSpan={6} style={{ textAlign: "center", padding: "44px 0", color: "#9ca3af", fontSize: 13 }}>
                      {loading
                        ? <span style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 10 }}>
                            <span style={{ display: "inline-block", width: 14, height: 14, border: "2px solid #e5e7eb", borderTopColor: "#3b82f6", borderRadius: "50%", animation: "gbSpin 0.7s linear infinite" }} />
                            Đang chờ kết quả từ server...
                          </span>
                        : <><div style={{ fontSize: 28, marginBottom: 8 }}>🔍</div><div>Nhập từ khóa và nhấn Start</div></>
                      }
                    </td>
                  </tr>
                ) : filtered.map((row, i) => {
                  const isSel = selected.includes(row.link);
                  const slug = (row.link || "").replace("https://zalo.me/g/", "").slice(0, 4).toUpperCase();
                  return (
                    <tr key={row.link + i}
                      className={isSel ? "gf-row-sel" : "gf-row"}
                      onClick={() => toggle(row.link)}
                      style={{ cursor: "pointer", transition: "background 0.1s" }}>
                      <td style={{ padding: "8px 12px", borderBottom: "1px solid #f9fafb" }} onClick={e => e.stopPropagation()}>
                        <input type="checkbox" style={{ accentColor: "#3b82f6" }} checked={isSel} onChange={() => toggle(row.link)} />
                      </td>
                      <td style={{ padding: "8px 12px", borderBottom: "1px solid #f9fafb", color: "#9ca3af", fontSize: 11 }}>{i + 1}</td>
                      <td style={{ padding: "8px 12px", borderBottom: "1px solid #f9fafb" }} onClick={e => e.stopPropagation()}>
                        <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                          <div style={{ width: 26, height: 26, borderRadius: "50%", background: "linear-gradient(135deg,#dbeafe,#bfdbfe)", border: "1px solid #93c5fd", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 8, fontWeight: 700, color: "#2563eb", flexShrink: 0 }}>
                            {slug}
                          </div>
                          <CopyBtn text={row.link} />
                        </div>
                      </td>
                      <td style={{ padding: "8px 12px", borderBottom: "1px solid #f9fafb", maxWidth: 200, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: 12, color: "#1f2937", fontWeight: 500 }}>
                        {row.title || <span style={{ color: "#d1d5db" }}>—</span>}
                      </td>
                      <td style={{ padding: "8px 12px", borderBottom: "1px solid #f9fafb", color: "#6b7280", maxWidth: 220, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: 11 }}>
                        {row.snippet || "—"}
                      </td>
                      <td style={{ padding: "8px 12px", borderBottom: "1px solid #f9fafb" }} onClick={e => e.stopPropagation()}>
                        <CopyBtn text={row.source} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Footer */}
          <div style={{ background: "#f9fafb", borderTop: "1px solid #f3f4f6", padding: "7px 14px", fontSize: 11, color: "#9ca3af", display: "flex", gap: 20, alignItems: "center" }}>
            <span>Lọc đến: <span style={{ color: "#2563eb", fontWeight: 600 }}>{filtered.length}</span></span>
            <span>Đã chọn: <span style={{ color: "#2563eb", fontWeight: 600 }}>{selected.length}</span></span>
            <span>Tất cả: <span style={{ color: "#2563eb", fontWeight: 600 }}>{data.length}</span></span>
            {selected.length > 0 && (
              <button onClick={() => setSelected([])} style={{ marginLeft: "auto", background: "none", border: "none", color: "#9ca3af", cursor: "pointer", fontSize: 11, fontFamily: "inherit" }}>
                ✕ Bỏ chọn
              </button>
            )}
          </div>
        </div>

      </div>
    </div>
  );
}