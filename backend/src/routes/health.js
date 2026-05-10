// Thêm route này vào app.js / server.js của backend
// Đảm bảo zaloManager đã được khởi tạo trước khi dùng

// ✅ FIX 1: /api/health trả trạng thái restore thực tế
// Frontend sẽ poll route này cho đến khi ready: true && accounts > 0
app.get("/api/health", (req, res) => {
  res.json({
    ok:       true,
    ready:    zaloManager._restoreDone,      // true khi _restoreAccounts() đã chạy xong
    accounts: zaloManager.accounts.size,     // số tài khoản đã restore được
  });
});