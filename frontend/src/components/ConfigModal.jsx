import React, { useRef, useState } from "react";
import styles from "./MessageByPhone.module.css";

/**
 * ConfigModal — dùng chung cho MessageByPhone, MessageByFriends, MessageByGroup
 *
 * Props:
 *  open          boolean           — hiện/ẩn modal
 *  onClose       () => void
 *  onSave        (form, image) => void  — callback khi nhấn Lưu
 *  form          object            — state form từ component cha
 *  setForm       fn                — setter form từ component cha
 *  image         { file, url }|null
 *  setImage      fn
 *  extraFields   ReactNode|null    — slot cho checkbox riêng mỗi component
 *                                    (vd: tuDongKetBan, chiaDeu, locTrung...)
 */
export function ConfigModal({
  open,
  onClose,
  onSave,
  form,
  setForm,
  image,
  setImage,
  extraFields = null,
}) {
  const fileInputRef = useRef(null);
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const handleImageUpload = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setImage({ file, url: URL.createObjectURL(file) });
    e.target.value = "";
  };

  const handleSave = () => {
    if (!form.tenYeuCau?.trim()) { alert("Vui lòng nhập tên yêu cầu!"); return; }
    if (!form.noiDung?.trim())   { alert("Vui lòng nhập nội dung nhắn tin!"); return; }
    onSave?.(form, image);
    onClose();
  };

  if (!open) return null;

  return (
    <div className={styles.modalOverlay} onClick={onClose}>
      <div className={styles.modalBox} onClick={e => e.stopPropagation()}>

        {/* Header */}
        <div className={styles.modalHeader}>
          <span className={styles.modalTitle}>⚙ Cấu hình tương tác</span>
          <button className={styles.modalClose} onClick={onClose}>✕</button>
        </div>

        {/* Body */}
        <div className={styles.modalBody}>

          {/* ── Lưu ý ── */}
          <div className={styles.noteBox}>
            <b>* Lưu ý:</b>
            <div>- Không đặt khoảng cách giữa 2 lần hành động dưới 15 giây để tránh tài khoản bị khóa</div>
            <div>- Khi phần mềm đang chạy vui lòng không chỉnh kích thước trình duyệt</div>
          </div>

          {/* ── Thông tin chung ── */}
          <div className={styles.modalSection}>
            <div className={styles.modalSectionTitle}>Thông tin chung</div>
            <div className={styles.formGrid}>
              <label className={styles.label}>*Tên yêu cầu:</label>
              <input className={styles.input} value={form.tenYeuCau}
                onChange={e => set("tenYeuCau", e.target.value)} />
            </div>
          </div>

          {/* ── Giới hạn & tốc độ ── */}
          <div className={styles.modalSection}>
            <div className={styles.modalSectionTitle}>Giới hạn & tốc độ</div>
            <div className={styles.formGrid}>

              <label className={styles.label}>Đổi tài khoản nếu lỗi:</label>
              <div className={styles.inlineRow}>
                <input className={styles.inputSmall} type="number" min={0}
                  value={form.doiTaiKhoan} onChange={e => set("doiTaiKhoan", e.target.value)} />
                <span className={styles.unit}>lần</span>
              </div>

              <label className={styles.label}>Thời gian tạm dừng từ:</label>
              <div className={styles.inlineRow}>
                <input className={styles.inputSmall} type="number" min={1}
                  value={form.tgTamDungTu} onChange={e => set("tgTamDungTu", e.target.value)} />
                <span className={styles.unit}>đến</span>
                <input className={styles.inputSmall} type="number" min={1}
                  value={form.tgTamDungDen} onChange={e => set("tgTamDungDen", e.target.value)} />
                <span className={styles.unit}>giây</span>
              </div>

              <label className={styles.label}>Dừng nếu gửi thành công:</label>
              <div className={styles.inlineRow}>
                <input className={styles.inputSmall} type="number" min={1}
                  value={form.dungLaiLan} onChange={e => set("dungLaiLan", e.target.value)} />
                <span className={styles.unit}>lần, tạm dừng</span>
                <input className={styles.inputSmall} type="number" min={1}
                  value={form.dungLaiGiay} onChange={e => set("dungLaiGiay", e.target.value)} />
                <span className={styles.unit}>giây</span>
              </div>

              <label className={styles.label}>*Giới hạn thực thi:</label>
              <div className={styles.inlineRow}>
                <input className={styles.inputSmall} type="number" min={1}
                  value={form.gioiHanLan} onChange={e => set("gioiHanLan", e.target.value)} />
                <span className={styles.unit}>lần/</span>
                <input className={styles.inputSmall} type="number" min={1}
                  value={form.gioiHanDonVi} onChange={e => set("gioiHanDonVi", e.target.value)} />
                <select className={styles.select} value={form.gioiHanLoai}
                  onChange={e => set("gioiHanLoai", e.target.value)}>
                  <option>Phút</option>
                  <option>Giờ</option>
                  <option>Ngày</option>
                </select>
              </div>
            </div>
          </div>

          {/* ── Extra fields (tuỳ component) ── */}
          {extraFields && (
            <div className={styles.modalSection}>
              <div className={styles.modalSectionTitle}>Tuỳ chọn</div>
              <div className={styles.checkRow}>{extraFields}</div>
            </div>
          )}

          {/* ── Nội dung tin nhắn ── */}
          <div className={styles.modalSection}>
            <div className={styles.modalSectionTitle}>Nội dung tin nhắn</div>

            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <div className={styles.imageUploadBox}
                onClick={() => fileInputRef.current?.click()}>
                {image
                  ? <img src={image.url} alt="preview" className={styles.imagePreview} />
                  : (
                    <>
                      <span className={styles.imagePlus}>+</span>
                      <span style={{ fontSize: 11, color: "var(--blue)" }}>Tải ảnh</span>
                    </>
                  )}
              </div>
              {image && (
                <button className={styles.btnCancel}
                  style={{ fontSize: 11, padding: "4px 10px" }}
                  onClick={() => setImage(null)}>
                  Xoá ảnh
                </button>
              )}
            </div>
            <input ref={fileInputRef} type="file" accept="image/*"
              style={{ display: "none" }} onChange={handleImageUpload} />

            <textarea className={styles.textarea}
              placeholder="Nhập nội dung tin nhắn"
              value={form.noiDung}
              onChange={e => set("noiDung", e.target.value)} />
          </div>

        </div>

        {/* Footer */}
        <div className={styles.modalFooter}>
          <button className={styles.btnCancel} onClick={onClose}>Huỷ</button>
          <button className={styles.btnSaveConfig} onClick={handleSave}>✓ Lưu cấu hình</button>
        </div>
      </div>
    </div>
  );
}
