# ⚡ MAX ZALO — Phần Mềm Tự Động Hóa Zalo

Công cụ tương tác nhóm Zalo tự động: quét thành viên, kết bạn hàng loạt, nhắn tin tự động — được xây dựng bằng **ReactJS + NodeJS + zca-js**.

---

## 🗂 Cấu trúc dự án

```
zalo-group-tool/
├── backend/
│   ├── src/
│   │   ├── index.js                  # Entry point, Express + Socket.IO
│   │   ├── services/
│   │   │   └── ZaloManager.js        # Quản lý nhiều tài khoản Zalo
│   │   └── routes/
│   │       ├── accountRoutes.js      # API thêm/xóa tài khoản
│   │       ├── groupRoutes.js        # API quét thành viên nhóm
│   │       └── messageRoutes.js      # API kết bạn / nhắn tin / batch
│   └── package.json
└── frontend/
    ├── public/index.html
    ├── src/
    │   ├── App.jsx                   # Layout chính
    │   ├── index.js / index.css
    │   ├── store/useStore.js         # Zustand state management
    │   ├── hooks/useSocket.js        # Socket.IO real-time listener
    │   └── components/
    │       ├── AccountManager.jsx    # Quản lý tài khoản (sidebar trái)
    │       └── GroupInteraction.jsx  # Bảng thành viên + config + log
    └── package.json
```

---

## 🚀 Cài đặt & Chạy

### Yêu cầu
- Node.js >= 18
- npm hoặc yarn

---

### 1. Cài đặt Backend

```bash
cd backend
npm install
npm run dev
```

Server chạy tại: `http://localhost:5000`

---

### 2. Cài đặt Frontend

```bash
cd frontend
npm install
npm start
```

App chạy tại: `http://localhost:3000`

---

## 📖 Hướng dẫn sử dụng

### Bước 1 — Thêm tài khoản Zalo

1. Nhấn **"+ Thêm ACC"** ở sidebar trái.
2. Dán **Cookie** của tài khoản Zalo vào ô (lấy từ trình duyệt khi đã đăng nhập Zalo Web).
3. Điền **IMEI** và **User Agent** (tùy chọn, nhưng nên có để tránh bị khóa).
4. Nhấn **"Đăng nhập"** — tài khoản sẽ xuất hiện trong bảng.
5. **Tích chọn** tài khoản muốn dùng.

> **Lấy Cookie:** Mở [zalo.me](https://zalo.me) → F12 → Application → Cookies → Copy toàn bộ cookie dạng JSON.

---

### Bước 2 — Quét thành viên nhóm

1. Nhập **link nhóm Zalo** vào ô (ví dụ: `https://zalo.me/g/abcxyz`).
2. Nhấn **"🔍 Quét thành viên"**.
3. Danh sách thành viên hiển thị trong bảng với đầy đủ thông tin: Tên, Giới tính, Ngày sinh, SĐT, Vai trò.

---

### Bước 3 — Cấu hình tương tác

Vào tab **⚙ Cấu hình tương tác**:

| Tùy chọn | Mô tả |
|---|---|
| **Hành động** | Kết bạn + Nhắn tin / Chỉ kết bạn / Chỉ nhắn tin |
| **Nội dung tin nhắn** | Dùng `{name}` để tự động thay tên thành viên |
| **Delay (giây)** | Thời gian chờ ngẫu nhiên giữa mỗi lần gửi (Min → Max) |
| **Số vòng lặp** | Số lần lặp lại toàn bộ danh sách |
| **Nghỉ giữa vòng lặp** | Số phút nghỉ giữa các vòng |

---

### Bước 4 — Chạy

1. **Tích chọn** các thành viên muốn tương tác (hoặc chọn tất cả).
2. Nhấn **"▶ Chạy"**.
3. Theo dõi **cột Trạng thái** trong bảng — cập nhật real-time từng người.
4. Xem chi tiết tại tab **📊 Nhật ký**.

---

## ⚙️ API Backend

| Method | Endpoint | Mô tả |
|---|---|---|
| GET | `/api/accounts` | Lấy danh sách tài khoản |
| POST | `/api/accounts/add` | Thêm tài khoản mới |
| DELETE | `/api/accounts/:id` | Xóa tài khoản |
| POST | `/api/groups/members` | Quét thành viên nhóm |
| POST | `/api/messages/add-friend` | Kết bạn 1 người |
| POST | `/api/messages/send` | Nhắn tin 1 người |
| POST | `/api/messages/batch` | Chạy hàng loạt |

---

## 🔌 Socket.IO Events (Real-time)

| Event | Mô tả |
|---|---|
| `account:added` | Tài khoản mới được thêm |
| `account:removed` | Tài khoản bị xóa |
| `action:result` | Kết quả từng hành động (kết bạn / nhắn tin) |
| `batch:done` | Hoàn thành toàn bộ batch |

---

## ⚠️ Lưu ý quan trọng

- **Chỉ dùng với tài khoản của chính bạn** — vi phạm ToS của Zalo có thể bị khóa tài khoản.
- Nên đặt **delay tối thiểu 3-5 giây** để tránh bị rate limit.
- **Cookie hết hạn** sau một thời gian — cần cập nhật lại.
- Sử dụng đúng mục đích, tuân thủ pháp luật.

---

## 🛠 Tech Stack

- **Frontend:** ReactJS, Zustand, Socket.IO Client, CSS Modules
- **Backend:** Node.js, Express, Socket.IO, zca-js
- **Real-time:** Socket.IO (WebSocket)
