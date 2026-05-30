import { useMemo, useRef, useState } from "react";
import { API_URL } from "../config/backend";
import { useStore } from "../store/useStore";
import "./GroupSearch.css";

const API_BASE = API_URL.replace(/\/api$/, "");

const GOOGLE_PLATFORMS = [
  { label: "Facebook", value: "site:facebook.com" },
  { label: "Tất cả trang", value: "" },
  { label: "Zalo", value: "site:zalo.me" },
  { label: "YouTube", value: "site:youtube.com" },
  { label: "Twitter/X", value: "site:twitter.com" },
];

function toCsvCell(value) {
  return `"${String(value ?? "").replace(/"/g, '""')}"`;
}

function downloadFile(name, content, type) {
  const blob = new Blob([content], { type });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  URL.revokeObjectURL(link.href);
}

function normalizeCount(value) {
  const n = Number(value || 0);
  return Number.isFinite(n) && n > 0 ? n.toLocaleString("vi-VN") : "—";
}

export default function GroupSearch() {
  const accounts = useStore((s) => s.accounts);
  const selectedAccountIds = useStore((s) => s.selectedAccountIds);

  const activeAccountId = selectedAccountIds?.[0] || "";
  const activeAccount = accounts.find((acc) => acc.accountId === activeAccountId || acc.id === activeAccountId);

  const [keyword, setKeyword] = useState("");
  const [keyword2, setKeyword2] = useState("");
  const [sourceMode, setSourceMode] = useState("GOOGLE");
  const [platform, setPlatform] = useState("site:facebook.com");
  const [threads, setThreads] = useState(1);
  const [delayMs, setDelayMs] = useState(3000);
  const [maxLink, setMaxLink] = useState(50);
  const [pages, setPages] = useState(3);
  const [filterDuplicate, setFilterDuplicate] = useState(true);

  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState("Sẵn sàng");
  const [queryUsed, setQueryUsed] = useState("");
  const [rows, setRows] = useState([]);
  const [errors, setErrors] = useState([]);
  const [selected, setSelected] = useState([]);
  const [search, setSearch] = useState("");

  const abortRef = useRef(null);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;

    return rows.filter((row) => {
      return [
        row.link,
        row.groupName,
        row.groupId,
        row.kw,
        row.title,
        row.snippet,
        row.error,
      ].some((value) => String(value || "").toLowerCase().includes(q));
    });
  }, [rows, search]);

  const selectedRows = useMemo(() => {
    const picked = selected.length
      ? filteredRows.filter((row) => selected.includes(row.link))
      : filteredRows;

    return picked.map((row, index) => ({ ...row, stt: index + 1 }));
  }, [filteredRows, selected]);

  const allChecked = filteredRows.length > 0 && filteredRows.every((row) => selected.includes(row.link));

  const startSearch = async (mode = sourceMode) => {
    if (!keyword.trim()) {
      setStatus("Vui lòng nhập từ khóa");
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;

    setSourceMode(mode);
    setLoading(true);
    setStatus(mode === "FACEBOOK" ? "Đang quét Facebook..." : "Đang quét Google...");
    setRows([]);
    setErrors([]);
    setSelected([]);
    setQueryUsed("");

    try {
      const res = await fetch(`${API_BASE}/api/zalo-search/scrape`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          keyword,
          keyword2,
          sourceMode: mode,
          platform: mode === "FACEBOOK" ? "site:facebook.com" : platform,
          pages: Number(pages),
          delayMs: Number(delayMs),
          maxLink: Number(maxLink),
          filterDuplicate,
          accountId: activeAccountId,
        }),
      });

      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        throw new Error(json.error || `HTTP ${res.status}`);
      }

      const nextRows = (json.links || []).map((row, index) => ({
        ...row,
        stt: index + 1,
        result: row.valid === false ? "Tìm thấy link mới" : "Cào link thành công",
      }));

      setRows(nextRows);
      setErrors(json.errors || []);
      setQueryUsed(json.query || "");
      setStatus(json.blocked ? `Google bị captcha, lấy được ${nextRows.length} link` : `Hoàn tất, lấy được ${nextRows.length} link`);
    } catch (err) {
      if (err.name === "AbortError") {
        setStatus("Đã dừng quét");
      } else {
        setStatus(`Lỗi: ${err.message}`);
      }
    } finally {
      setLoading(false);
    }
  };

  const stopSearch = () => {
    abortRef.current?.abort();
  };

  const toggle = (link) => {
    setSelected((prev) => prev.includes(link) ? prev.filter((item) => item !== link) : [...prev, link]);
  };

  const toggleAll = () => {
    setSelected(allChecked ? [] : filteredRows.map((row) => row.link));
  };

  const copyLinks = async () => {
    await navigator.clipboard.writeText(selectedRows.map((row) => row.link).join("\n"));
    setStatus(`Đã copy ${selectedRows.length} link`);
  };

  const exportTxt = () => {
    downloadFile(`zalo_groups_${Date.now()}.txt`, selectedRows.map((row) => row.link).join("\n"), "text/plain;charset=utf-8");
  };

  const exportCsv = () => {
    const header = ["STT", "Tu khoa", "Ten nhom", "Thanh vien", "ID nhom", "Link nhom", "Ket qua", "Tieu de", "Snippet"];
    const lines = selectedRows.map((row, index) => [
      index + 1,
      row.kw,
      row.groupName,
      row.totalMember,
      row.groupId,
      row.link,
      row.result || row.error || "",
      row.title,
      row.snippet,
    ].map(toCsvCell).join(","));

    downloadFile(`zalo_groups_${Date.now()}.csv`, `\uFEFF${header.join(",")}\n${lines.join("\n")}`, "text/csv;charset=utf-8");
  };

  return (
    <div className="group-search-page">
      <div className="group-search-header">
        <div>
          <h1>Tìm kiếm link nhóm Zalo</h1>
          <p>Quét link zalo.me/g từ Google/Facebook, lọc trùng và lấy thông tin nhóm bằng tài khoản đang chọn.</p>
        </div>
        <div className="account-chip">
          <span>Tài khoản</span>
          <b>{activeAccount?.name || activeAccount?.phone || activeAccountId || "Chưa chọn"}</b>
        </div>
      </div>

      <section className="group-search-panel">
        <div className="panel-title">
          <span>Cấu hình quét</span>
          <strong className={loading ? "running" : ""}>{status}</strong>
        </div>

        <div className="config-grid">
          <label className="field wide">
            <span>Từ khóa chính</span>
            <textarea
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder={"Mỗi dòng một từ khóa\nVí dụ: bất động sản\nchứng khoán"}
              rows={5}
            />
          </label>

          <label className="field">
            <span>Từ khóa phụ</span>
            <textarea
              value={keyword2}
              onChange={(e) => setKeyword2(e.target.value)}
              placeholder="Ví dụ: Hà Nội, TPHCM..."
              rows={5}
            />
          </label>

          <div className="settings-card">
            <label className="field">
              <span>Nguồn Google</span>
              <select value={platform} onChange={(e) => setPlatform(e.target.value)}>
                {GOOGLE_PLATFORMS.map((item) => (
                  <option key={item.label} value={item.value}>{item.label}</option>
                ))}
              </select>
            </label>

            <div className="number-grid">
              <label className="field">
                <span>Luồng</span>
                <input type="number" min="1" max="10" value={threads} onChange={(e) => setThreads(e.target.value)} />
              </label>
              <label className="field">
                <span>Số trang</span>
                <input type="number" min="1" max="10" value={pages} onChange={(e) => setPages(e.target.value)} />
              </label>
              <label className="field">
                <span>Max link</span>
                <input type="number" min="1" max="1000" value={maxLink} onChange={(e) => setMaxLink(e.target.value)} />
              </label>
              <label className="field">
                <span>Delay ms</span>
                <input type="number" min="0" max="15000" step="500" value={delayMs} onChange={(e) => setDelayMs(e.target.value)} />
              </label>
            </div>

            <label className="check-row">
              <input type="checkbox" checked={filterDuplicate} onChange={(e) => setFilterDuplicate(e.target.checked)} />
              <span>Lọc trùng link nhóm</span>
            </label>

            <div className="action-grid">
              <button disabled={loading} onClick={() => startSearch("FACEBOOK")}>Quét Facebook</button>
              <button disabled={loading} onClick={() => startSearch("GOOGLE")}>Quét Google</button>
              <button className="ghost" disabled={!loading} onClick={stopSearch}>Dừng</button>
            </div>
          </div>
        </div>

        {queryUsed && (
          <pre className="query-box">{queryUsed}</pre>
        )}

        {errors.length > 0 && (
          <details className="error-box">
            <summary>{errors.length} lỗi khi quét</summary>
            {errors.map((err, index) => <div key={index}>{err}</div>)}
          </details>
        )}
      </section>

      <section className="group-search-panel">
        <div className="panel-title">
          <span>Danh sách link nhóm</span>
          <strong>{filteredRows.length}/{rows.length} link</strong>
        </div>

        <div className="result-toolbar">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Lọc theo link, tên nhóm, ID, từ khóa..."
          />
          <button disabled={!selectedRows.length} onClick={copyLinks}>Copy link</button>
          <button disabled={!selectedRows.length} onClick={exportTxt}>Xuất TXT</button>
          <button disabled={!selectedRows.length} onClick={exportCsv}>Xuất CSV</button>
        </div>

        <div className="result-table-wrap">
          <table className="result-table">
            <thead>
              <tr>
                <th className="check-col"><input type="checkbox" checked={allChecked} onChange={toggleAll} /></th>
                <th>STT</th>
                <th>Từ khóa</th>
                <th>Tên nhóm</th>
                <th>Thành viên</th>
                <th>ID nhóm</th>
                <th>Link nhóm</th>
                <th>Kết quả</th>
              </tr>
            </thead>
            <tbody>
              {filteredRows.length === 0 ? (
                <tr>
                  <td colSpan="8" className="empty-cell">
                    {loading ? "Đang chờ kết quả từ server..." : "Chưa có dữ liệu"}
                  </td>
                </tr>
              ) : filteredRows.map((row, index) => {
                const checked = selected.includes(row.link);
                return (
                  <tr key={`${row.link}-${index}`} className={checked ? "selected-row" : ""} onClick={() => toggle(row.link)}>
                    <td className="check-col" onClick={(e) => e.stopPropagation()}>
                      <input type="checkbox" checked={checked} onChange={() => toggle(row.link)} />
                    </td>
                    <td>{index + 1}</td>
                    <td>{row.kw || "—"}</td>
                    <td className="strong-cell">{row.groupName || "—"}</td>
                    <td>{normalizeCount(row.totalMember)}</td>
                    <td className="mono-cell">{row.groupId || "—"}</td>
                    <td className="link-cell">
                      <a href={row.link} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>{row.link}</a>
                    </td>
                    <td>{row.result || row.error || "Tìm thấy link mới"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="result-footer">
          <span>Đã chọn: <b>{selected.length}</b></span>
          <span>Xuất theo: <b>{selected.length ? "dòng đã chọn" : "toàn bộ đang lọc"}</b></span>
          {threads > 1 && <span>Luồng cấu hình: <b>{threads}</b></span>}
        </div>
      </section>
    </div>
  );
}
