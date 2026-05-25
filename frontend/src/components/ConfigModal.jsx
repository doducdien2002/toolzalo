import React, { useRef, useState } from "react";
import styles from "./MessageByPhone.module.css";

const BACKEND = import.meta.env.VITE_BACKEND_URL || "https://toolzalo.onrender.com";

/**
 * ConfigModal — dùng chung cho MessageByPhone, MessageByFriends, MessageByGroup
 *
 * Props:
 *  open           boolean
 *  onClose        () => void
 *  onSave         (form) => void
 *  form           object   — state từ component cha
 *  setForm        fn       — setter từ component cha
 *  extraFields    ReactNode|null  — slot checkbox riêng (locTrung, chiaDeu, ...)
 *  hideAddFriend  boolean  — ẩn block kết bạn (dùng cho MessageByFriends)
 */
export function ConfigModal({ open, onClose, onSave, form, setForm, extraFields = null, hideAddFriend = false }) {
  const fileInputRef                  = useRef(null);
  const [uploading, setUploading]     = useState(false);
  const [uploadError, setUploadError] = useState("");

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const imageSources = form.imageSources || [];

  if (!open) return null;

  // ── Upload ảnh ──────────────────────────────────────────────────────────────
  const handleFileChange = async (e) => {
    const files = Array.from(e.target.files);
    if (!files.length) return;
    setUploading(true); setUploadError("");
    try {
      const fd = new FormData();
      files.forEach(f => fd.append("images", f));
      const res  = await fetch(`${BACKEND}/api/messages/upload-images`, { method: "POST", body: fd });
      const data = await res.json();
      if (!data.success) throw new Error(data.error || "Upload thất bại");
      set("imageSources", [...imageSources, ...data.files]);
    } catch (err) {
      setUploadError(err.message);
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const removeImage = (idx) => set("imageSources", imageSources.filter((_, i) => i !== idx));

  // Nếu hideAddFriend thì không tính doAddFriend vào noAction
  const noAction = hideAddFriend
    ? !form.doSendMessage && !form.doSendImage
    : !form.doAddFriend && !form.doSendMessage && !form.doSendImage;

  const handleSave = () => {
    if (noAction) { alert("Vui lòng chọn ít nhất một hành động!"); return; }
    if (form.doSendImage && !imageSources.length) { alert("Vui lòng upload ảnh trước khi lưu!"); return; }
    onSave?.(form);
    onClose();
  };

  return (
    <div className={styles.modalOverlay} onClick={e => e.target === e.currentTarget && onClose()}>
      <div className={styles.modalBox} style={{ width: 780, maxWidth: "95vw" }}>

        {/* Header */}
        <div className={styles.modalHeader}>
          <span className={styles.modalTitle}>⚙ Cấu hình tương tác</span>
          <button className={styles.modalClose} onClick={onClose}>✕</button>
        </div>

        {/* Body — 2 cột */}
        <div className={styles.modalBody}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20 }}>

            {/* ══ Cột trái: Chọn hành động ══ */}
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div className={styles.modalSectionTitle}>🎯 Chọn hành động</div>

              {/* Bỏ qua Trưởng/Phó nhóm */}
              <CheckRow>
                <input type="checkbox" id="cfg_skip"
                  checked={!!form.skipLeaders}
                  onChange={e => set("skipLeaders", e.target.checked)} />
                <label htmlFor="cfg_skip">🚫 Bỏ qua <b>Trưởng nhóm</b> &amp; <b>Phó nhóm</b> khi chạy</label>
              </CheckRow>

              {/* Kết bạn — ẩn khi hideAddFriend=true */}
              {!hideAddFriend && (
                <ActionBlock
                  checked={!!form.doAddFriend}
                  onToggle={v => set("doAddFriend", v)}
                  label="🤝 Kết bạn"
                >
                  <label style={labelStyle}>Lời nhắn kết bạn</label>
                  <textarea
                    style={taStyle} rows={3}
                    value={form.friendMsg || ""}
                    onChange={e => set("friendMsg", e.target.value)}
                    placeholder="Xin chào {name}, mình muốn kết bạn!"
                  />
                  <span style={hintStyle}>Dùng {"{name}"} để thay tên thành viên</span>
                </ActionBlock>
              )}

              {/* Nhắn tin */}
              <ActionBlock
                checked={!!form.doSendMessage}
                onToggle={v => set("doSendMessage", v)}
                label="💬 Nhắn tin"
              >
                <label style={labelStyle}>Nội dung tin nhắn</label>
                <textarea
                  style={taStyle} rows={4}
                  value={form.messageText || ""}
                  onChange={e => set("messageText", e.target.value)}
                  placeholder="Xin chào {name}..."
                />
                <span style={hintStyle}>Dùng {"{name}"} để thay tên thành viên</span>
              </ActionBlock>

              {/* Gửi ảnh */}
              <ActionBlock
                checked={!!form.doSendImage}
                onToggle={v => set("doSendImage", v)}
                label="🖼 Gửi ảnh"
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <button className="btn btn-primary btn-sm"
                    onClick={() => fileInputRef.current?.click()} disabled={uploading}>
                    {uploading ? "⏳ Đang upload..." : "📁 Chọn ảnh"}
                  </button>
                  {imageSources.length > 0 && (
                    <button className="btn btn-ghost btn-sm"
                      onClick={() => set("imageSources", [])}>🗑 Xoá tất cả</button>
                  )}
                  <span style={hintStyle}>
                    {imageSources.length > 0
                      ? `${imageSources.length} ảnh — gửi lần lượt`
                      : "Chọn 1 hoặc nhiều ảnh"}
                  </span>
                </div>
                <input ref={fileInputRef} type="file" multiple
                  accept="image/jpeg,image/png,image/gif,image/webp"
                  style={{ display: "none" }} onChange={handleFileChange} />
                {uploadError && <div style={{ color: "#dc2626", fontSize: 11, marginTop: 4 }}>⚠️ {uploadError}</div>}
                {imageSources.length > 0 && (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 8, maxHeight: 160, overflowY: "auto" }}>
                    {imageSources.map((img, idx) => (
                      <div key={idx} style={{ position: "relative" }}>
                        <img src={`${BACKEND}${img.previewUrl}`} alt=""
                          style={{ width: 64, height: 64, objectFit: "cover", borderRadius: 6, border: "2px solid var(--border)" }} />
                        <div style={{ position: "absolute", top: 2, left: 4, fontSize: 10, fontWeight: 700, color: "#fff", textShadow: "0 0 4px #000" }}>{idx + 1}</div>
                        <button onClick={() => removeImage(idx)}
                          style={{ position: "absolute", top: -6, right: -6, width: 18, height: 18, borderRadius: "50%", background: "#ef4444", color: "#fff", border: "none", cursor: "pointer", fontSize: 11, lineHeight: "18px", textAlign: "center", padding: 0 }}>✕</button>
                      </div>
                    ))}
                  </div>
                )}
                {imageSources.length === 0 && !uploading && (
                  <div style={{ color: "#d97706", fontSize: 11, marginTop: 4 }}>⚠️ Chưa có ảnh — hãy chọn ảnh trước khi chạy</div>
                )}
              </ActionBlock>

              {/* Extra fields */}
              {extraFields && (
                <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 4 }}>
                  {extraFields}
                </div>
              )}

              {noAction && (
                <div style={{ color: "#d97706", fontSize: 12 }}>⚠️ Hãy chọn ít nhất một hành động</div>
              )}
            </div>

            {/* ══ Cột phải: Thời gian & vòng lặp ══ */}
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div className={styles.modalSectionTitle}>⏱ Thời gian &amp; vòng lặp</div>

              <Field label="Delay giữa các lượt (giây)">
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <NumInput value={form.delayMin} min={1} onChange={v => set("delayMin", v)} />
                  <span style={{ color: "var(--text3)" }}>→</span>
                  <NumInput value={form.delayMax} min={1} onChange={v => set("delayMax", v)} />
                </div>
                <span style={hintStyle}>Random trong khoảng này để tránh bị block</span>
              </Field>

              <Field label="Số vòng lặp">
                <NumInput value={form.maxLoops} min={1} onChange={v => set("maxLoops", v)} />
              </Field>

              <Field label="Nghỉ giữa vòng lặp (phút)">
                <NumInput value={form.interval2Loop} min={1} onChange={v => set("interval2Loop", v)} />
              </Field>
              
            </div>

          </div>
        </div>

        {/* Footer */}
        <div className={styles.modalFooter}>
          <button className={styles.btnCancel} onClick={onClose}>Đóng</button>
          <button className={styles.btnSaveConfig} onClick={handleSave}>✓ Lưu cấu hình</button>
        </div>
      </div>
    </div>
  );
}

/* ── Helpers ── */
function ActionBlock({ checked, onToggle, label, children }) {
  return (
    <div style={{
      border: "1px solid var(--border)",
      borderRadius: 8,
      overflow: "hidden",
      background: checked ? "rgba(37,99,235,0.04)" : "var(--bg2)",
    }}>
      <label style={{
        display: "flex", alignItems: "center", gap: 8,
        padding: "8px 12px", cursor: "pointer", userSelect: "none",
        background: checked ? "rgba(37,99,235,0.06)" : "transparent",
      }}>
        <input type="checkbox" checked={checked} onChange={e => onToggle(e.target.checked)}
          style={{ width: 15, height: 15, cursor: "pointer", accentColor: "var(--blue)" }} />
        <span style={{ fontSize: 13, fontWeight: 600 }}>{label}</span>
      </label>
      {checked && (
        <div style={{ padding: "8px 12px 10px", display: "flex", flexDirection: "column", gap: 5 }}>
          {children}
        </div>
      )}
    </div>
  );
}

function CheckRow({ children }) {
  return (
    <div style={{
      display: "flex", alignItems: "center", gap: 8,
      background: "var(--bg2)", border: "1px solid var(--border)",
      borderRadius: 8, padding: "8px 12px",
    }}>
      {children}
    </div>
  );
}

function Field({ label, children }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
      <label style={{ fontSize: 11.5, fontWeight: 600, color: "var(--text2)" }}>{label}</label>
      {children}
    </div>
  );
}

function NumInput({ value, min = 0, onChange }) {
  return (
    <input
      type="number" value={value} min={min}
      onChange={e => onChange(+e.target.value)}
      style={{
        width: 72, padding: "5px 8px", borderRadius: 7,
        border: "1px solid var(--border2)", background: "#fff",
        color: "var(--text1)", fontSize: 13, textAlign: "center", outline: "none",
      }}
    />
  );
}

const labelStyle  = { fontSize: 11.5, fontWeight: 600, color: "var(--text2)" };
const hintStyle   = { fontSize: 11, color: "var(--text3)" };
const taStyle     = {
  padding: "8px 10px", borderRadius: 7, border: "1px solid var(--border2)",
  background: "#fff", color: "var(--text1)", fontSize: 12,
  resize: "vertical", outline: "none", fontFamily: "inherit", lineHeight: 1.6,
};