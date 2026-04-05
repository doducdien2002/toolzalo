import React, { useState } from "react";
import styles from "./MessageByPhone.module.css";
import { ConfigModal } from "./ConfigModal";

export function MessageByFriends({ socket }) {
  const [form, setForm] = useState({
    tenYeuCau:    "13.12ntbb",
    doiTaiKhoan:  0,
    tgTamDungTu:  1,
    tgTamDungDen: 2,
    dungLaiLan:   1,
    dungLaiGiay:  1,
    gioiHanLan:   1,
    gioiHanDonVi: 1,
    gioiHanLoai:  "Phút",
    noiDung:      "",
  });

  const [image, setImage]           = useState(null);
  const [friends, setFriends]       = useState([]);
  const [configOpen, setConfigOpen] = useState(false);

  const accounts = [{ phone: "899181926", name: "Manh Cuonggg" }];

  const handleLoadFriends = () => {
    alert("Tải danh sách bạn bè từ tài khoản đã chọn...");
  };

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <h2 className={styles.title}>🤝 NHẮN TIN THEO BẠN BÈ</h2>
        <div className={styles.headerBtns}>
          <button className={styles.btnConfig} onClick={() => setConfigOpen(true)}>⚙ Cấu hình tương tác</button>
          <button className={styles.btnStart}>▶ Bắt đầu</button>
        </div>
      </div>

      <ConfigModal
        open={configOpen} onClose={() => setConfigOpen(false)}
        form={form} setForm={setForm} image={image} setImage={setImage}
      />

      <div className={styles.body}>
        <div className={styles.rightPanel}>

          {/* Tài khoản */}
          <div className={styles.rightSection}>
            <div className={styles.rightSectionTitle}>Danh sách tài khoản</div>
            <table className={styles.table}>
              <thead><tr>
                <th><input type="checkbox" /></th>
                <th>Số điện thoại</th><th>Tên</th>
              </tr></thead>
              <tbody>
                {accounts.map((a, i) => (
                  <tr key={i}>
                    <td><input type="checkbox" /></td>
                    <td>{a.phone}</td><td>{a.name}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className={styles.pagination}>
              Tổng cộng {accounts.length} bản ghi &nbsp;
              <button>‹</button>
              <button className={styles.pgActive}>1</button>
              <button>›</button>
              <select className={styles.select}><option>20 / trang</option></select>
            </div>
          </div>

          {/* Bạn bè */}
          <div className={styles.rightSection}>
            <div className={styles.rightSectionTitle}>
              Danh sách bạn bè
              <button className={styles.btnAction} onClick={handleLoadFriends}>🤝 Tải bạn bè</button>
            </div>
            <table className={styles.table}>
              <thead><tr>
                <th><input type="checkbox" /></th>
                <th>Hình ảnh</th><th>Tên tài khoản</th><th>Bạn của</th><th>Số điện thoại</th>
              </tr></thead>
              <tbody>
                {friends.length === 0
                  ? <tr><td colSpan={5} className={styles.emptyCell}><div className={styles.emptyIcon}>👥</div><div>Trống</div></td></tr>
                  : friends.map((f, i) => (
                    <tr key={i}>
                      <td><input type="checkbox" /></td>
                      <td>{f.avatar ? <img src={f.avatar} alt="" className={styles.avatarSmall} /> : <div className={styles.avatarPH}>{f.name?.[0]}</div>}</td>
                      <td>{f.name}</td><td>{f.owner}</td><td>{f.phone}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>

        </div>
      </div>
    </div>
  );
}