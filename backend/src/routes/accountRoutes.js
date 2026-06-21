import { Router } from "express";
import crypto from "crypto";
import { adminAuth } from "../firebaseAdmin.js";


export const accountRoutes = Router();



// ── Map quản lý browser Puppeteer đang mở ──

const openBrowsers = new Map();



// ── Map token tạm thời để mở Zalo Web (hết hạn 60s) ──

const sessionTokens = new Map();



// ─────────────────────────────────────────────

// Helper: kiểm tra cookie có hợp lệ không

// ─────────────────────────────────────────────

function isValidCookie(cookie) {
  if (!cookie) return false;
  if (typeof cookie === "string") return cookie.trim().length > 0;
  if (Array.isArray(cookie)) return cookie.length > 0;
  if (typeof cookie === "object") return Object.keys(cookie).length > 0;
  return false;
}

async function requireFirebaseUser(req, res, next) {
  try {
    if (!adminAuth) {
      return res.status(503).json({ success: false, error: "Firebase Admin chua duoc cau hinh." });
    }

    const token = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
    if (!token) {
      return res.status(401).json({ success: false, error: "Thieu token dang nhap." });
    }

    req.user = await adminAuth.verifyIdToken(token);
    next();
  } catch (err) {
    return res.status(401).json({ success: false, error: err.message || "Token khong hop le." });
  }
}


// ─────────────────────────────────────────────

// GET /api/accounts — danh sách tất cả tài khoản

// ─────────────────────────────────────────────

accountRoutes.get("/", requireFirebaseUser, (req, res) => {
  const zaloManager = req.app.get("zaloManager");
  const accounts = zaloManager.getAccounts(req.user.uid);
  res.json({ success: true, accounts });
});


// ─────────────────────────────────────────────

// POST /api/accounts/add — thêm tài khoản qua cookie

// ─────────────────────────────────────────────

accountRoutes.post("/add", requireFirebaseUser, async (req, res) => {
  const zaloManager = req.app.get("zaloManager");
  const { cookie, imei, userAgent } = req.body;
  if (!cookie) {
    return res.status(400).json({ success: false, error: "Cookie is required" });
  }
  const result = await zaloManager.addAccount({ cookie, imei, userAgent, ownerUid: req.user.uid });
  res.json(result);
});


// ─────────────────────────────────────────────

// POST /api/accounts/login-password

// ─────────────────────────────────────────────

accountRoutes.post("/login-password", requireFirebaseUser, async (req, res) => {
  const zaloManager = req.app.get("zaloManager");

  const { phone, password, imei, userAgent } = req.body;

  if (!phone || !password) {

    return res.status(400).json({ success: false, error: "Thieu phone hoac password" });

  }

  try {

    const result = await zaloManager.loginWithPassword({ phone, password, imei, userAgent, ownerUid: req.user.uid });
    res.json(result);

  } catch (err) {

    console.error(`[login-password] ${phone}:`, err.message);

    res.status(500).json({ success: false, error: err.message });

  }

});



// ─────────────────────────────────────────────

// GET /api/accounts/zalo-session/:token

// ĐẶT TRƯỚC /:accountId để tránh route conflict

// Dùng token → set cookie vào response → redirect sang Zalo Web

// ─────────────────────────────────────────────

accountRoutes.get("/zalo-session/:token", (req, res) => {

  const { token } = req.params;

  const session = sessionTokens.get(token);



  if (!session || Date.now() > session.expiresAt) {

    sessionTokens.delete(token);

    return res.status(410).send(`

      <html>

        <head><meta charset="utf-8"><title>Hết hạn</title></head>

        <body style="font-family:sans-serif;text-align:center;padding:80px;color:#374151">

          <div style="font-size:48px">⏰</div>

          <h2>Link đã hết hạn</h2>

          <p style="color:#6b7280">Vui lòng quay lại và thử mở lại từ danh sách tài khoản.</p>

          <script>setTimeout(()=>window.close(),3000)</script>

        </body>

      </html>

    `);

  }



  // Xoá token ngay (one-time use)

  sessionTokens.delete(token);



  // Parse cookie sang array

  let cookieArr = session.cookie;

  if (typeof cookieArr === "string") {

    try {

      cookieArr = JSON.parse(cookieArr);

    } catch {

      cookieArr = cookieArr

        .split(";")

        .map((c) => {

          const idx   = c.indexOf("=");

          const name  = c.slice(0, idx).trim();

          const value = c.slice(idx + 1).trim();

          return { name, value };

        })

        .filter((c) => c.name);

    }

  }

  if (!Array.isArray(cookieArr) && typeof cookieArr === "object") {

    cookieArr = Object.entries(cookieArr).map(([name, value]) => ({

      name,

      value: String(value),

    }));

  }



  // Set cookie vào response (browser sẽ gửi lên chat.zalo.me)

  for (const c of (cookieArr || [])) {

    if (!c.name || !c.value) continue;

    res.cookie(c.name, c.value, {

      domain:   ".zalo.me",

      path:     "/",

      secure:   true,

      sameSite: "None",

      httpOnly: false,

    });

  }



  return res.redirect("https://chat.zalo.me");

});



// ─────────────────────────────────────────────

// DELETE /api/accounts/:accountId

// ─────────────────────────────────────────────

accountRoutes.delete("/:accountId", requireFirebaseUser, async (req, res) => {
  const zaloManager = req.app.get("zaloManager");
  const removed = await zaloManager.removeAccount(req.params.accountId, req.user.uid);
  if (!removed) return res.status(404).json({ success: false, error: "Khong tim thay tai khoan." });
  res.json({ success: true });
});


// ─────────────────────────────────────────────

// GET /api/accounts/:accountId/friends/count

// ─────────────────────────────────────────────

accountRoutes.get("/:accountId/friends/count", requireFirebaseUser, async (req, res) => {
  const zaloManager = req.app.get("zaloManager");
  const { accountId } = req.params;
  try {
    if (!zaloManager.getAccountByIdForOwner(accountId, req.user.uid)) {
      return res.status(404).json({ success: false, error: "Account not found" });
    }
    const api = zaloManager.getZaloApi(accountId);
    if (!api) return res.status(404).json({ success: false, error: "Account not found" });

    const result = await api.getFriendList();

    const count = Array.isArray(result?.data)

      ? result.data.length

      : (result?.total ?? result?.count ?? 0);

    res.json({ success: true, count });

  } catch (err) {

    console.error(`[friends/count] ${accountId}:`, err.message);

    res.status(500).json({ success: false, error: err.message, count: 0 });

  }

});



// ─────────────────────────────────────────────

// GET /api/accounts/:accountId/groups/count

// ─────────────────────────────────────────────

accountRoutes.get("/:accountId/groups/count", requireFirebaseUser, async (req, res) => {
  const zaloManager = req.app.get("zaloManager");
  const { accountId } = req.params;
  try {
    if (!zaloManager.getAccountByIdForOwner(accountId, req.user.uid)) {
      return res.status(404).json({ success: false, error: "Account not found" });
    }
    const api = zaloManager.getZaloApi(accountId);
    if (!api) return res.status(404).json({ success: false, error: "Account not found" });

    const result = await api.getGroupList();

    const count = Array.isArray(result?.data)

      ? result.data.length

      : (result?.total ?? result?.count ?? 0);

    res.json({ success: true, count });

  } catch (err) {

    console.error(`[groups/count] ${accountId}:`, err.message);

    res.status(500).json({ success: false, error: err.message, count: 0 });

  }

});



// ─────────────────────────────────────────────

// POST /api/accounts/:accountId/open-zalo

// Tạo one-time token → frontend dùng để mở web Zalo

// ─────────────────────────────────────────────

accountRoutes.post("/:accountId/open-zalo", requireFirebaseUser, (req, res) => {
  const zaloManager = req.app.get("zaloManager");
  const { accountId } = req.params;

  const account = zaloManager.getAccountByIdForOwner(accountId, req.user.uid);


  // ── Debug log ──

  console.log("[open-zalo] accountId:", accountId);

  console.log("[open-zalo] account found:", !!account);

  if (account) {

    console.log("[open-zalo] cookie type:", typeof account.cookie);

    console.log("[open-zalo] cookie isArray:", Array.isArray(account.cookie));

    console.log("[open-zalo] cookie valid:", isValidCookie(account.cookie));

    if (typeof account.cookie === "string") {

      console.log("[open-zalo] cookie length:", account.cookie.length);

    } else if (Array.isArray(account.cookie)) {

      console.log("[open-zalo] cookie array length:", account.cookie.length);

    }

  }



  if (!account) {

    return res.status(404).json({ success: false, error: "Không tìm thấy tài khoản" });

  }



  // ── FIX: kiểm tra cookie robust hơn ──

  if (!isValidCookie(account.cookie)) {

    console.warn("[open-zalo] ❌ Cookie không hợp lệ cho accountId:", accountId);

    return res.status(400).json({ success: false, error: "Tài khoản chưa có cookie (Pending)" });

  }



  // Tạo one-time token, hết hạn sau 60s

  const token = crypto.randomBytes(32).toString("hex");

  sessionTokens.set(token, {

    cookie:    account.cookie,

    imei:      account.imei,

    userAgent: account.userAgent,

    name:      account.name || "Unknown",

    expiresAt: Date.now() + 60_000,

  });

  setTimeout(() => sessionTokens.delete(token), 60_000);



  // FIX: dùng x-forwarded-proto để lấy đúng protocol trên Render/proxy

  const protocol = req.headers["x-forwarded-proto"]?.split(",")[0].trim() || req.protocol;

  const url = `${protocol}://${req.get("host")}/api/accounts/zalo-session/${token}`;



  console.log("[open-zalo] ✅ Token created, url:", url);

  return res.json({ success: true, url, expiresIn: 60 });

});



// ─────────────────────────────────────────────

// POST /api/accounts/:accountId/open-browser

// Mở Puppeteer browser thật (có/không có cookie)

// Chỉ hoạt động khi chạy local — trên server sẽ trả 501

// ─────────────────────────────────────────────

accountRoutes.post("/:accountId/open-browser", requireFirebaseUser, async (req, res) => {
  // Lazy import puppeteer — tránh crash khi package không được cài (vd: Render)

  let puppeteer;

  try {

    puppeteer = (await import("puppeteer")).default;

  } catch {

    return res.status(501).json({

      success: false,

      error:

        "Tính năng mở browser không khả dụng trên server này. " +

        "Chức năng này chỉ dùng được khi chạy local (cần GUI). " +

        "Hãy dùng 'Mở Zalo Web' (open-zalo) thay thế.",

    });

  }



  const zaloManager = req.app.get("zaloManager");

  const { accountId } = req.params;



  try {

    const account = zaloManager.getAccountByIdForOwner(accountId, req.user.uid);
    if (!account) {

      return res.status(404).json({ success: false, error: "Khong tim thay tai khoan" });

    }



    const cookieStr = account.cookie || "";

    const userAgent = account.userAgent ||

      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";



    // Nếu đã có browser đang mở → focus lại

    if (openBrowsers.has(accountId)) {

      const old = openBrowsers.get(accountId);

      try {

        const pages = await old.pages();

        if (pages.length) await pages[pages.length - 1].bringToFront();

        return res.json({ success: true, reused: true });

      } catch {

        openBrowsers.delete(accountId);

      }

    }



    const browser = await puppeteer.launch({

      headless: false,

      defaultViewport: null,

      args: [

        "--start-maximized",

        "--no-sandbox",

        "--disable-setuid-sandbox",

        "--disable-dev-shm-usage",

        "--disable-gpu",

        "--window-title=Zalo - " + (account.name || account.phone || accountId),

      ],

    });



    openBrowsers.set(accountId, browser);

    browser.on("disconnected", () => openBrowsers.delete(accountId));



    const page = (await browser.pages())[0] || await browser.newPage();

    await page.setUserAgent(userAgent);



    if (isValidCookie(cookieStr)) {

      // Live: inject cookie → vào chat.zalo.me

      await page.goto("https://chat.zalo.me/", { waitUntil: "domcontentloaded", timeout: 30000 });



      const cookies = [

        ...parseCookieString(cookieStr, ".zalo.me"),

        ...parseCookieString(cookieStr, "chat.zalo.me"),

      ];

      if (cookies.length) await page.setCookie(...cookies);



      await page.reload({ waitUntil: "networkidle2", timeout: 60000 });

      res.json({ success: true, mode: "cookie" });



    } else {

      // Pending: mở trang QR → chờ user quét → lấy cookie → upgrade

      await page.goto("https://id.zalo.me/account", { waitUntil: "domcontentloaded", timeout: 30000 });

      res.json({ success: true, mode: "qr-pending" });



      const maxWait      = 3 * 60 * 1000;

      const pollInterval = 3000;

      const started      = Date.now();

      let upgrading      = false;



      const pollTimer = setInterval(async () => {

        try {

          if (upgrading) return;



          const url     = page.url();

          const cookies = await page.cookies();

          const hasAuth = cookies.some(

            (c) => c.name === "zpsid" || c.name === "zpw_sek"

          );



          console.log("[poll]", accountId.slice(0, 8), "| url:", url, "| hasAuth:", hasAuth);



          if (hasAuth && url.includes("chat.zalo.me")) {

            upgrading = true;

            clearInterval(pollTimer);

            console.log("[open-browser] QR login success:", accountId);



            const allCookies = [

              ...await page.cookies("https://chat.zalo.me"),

              ...await page.cookies("https://id.zalo.me"),

              ...await page.cookies("https://zalo.me"),

            ];



            const seen   = new Set();

            const unique = allCookies.filter((c) => {

              if (seen.has(c.name)) return false;

              seen.add(c.name);

              return true;

            });



            const cookieString = unique.map((c) => c.name + "=" + c.value).join("; ");



            console.log("[open-browser] cookie count:", unique.length, "| upgrading account...");



            const result = await zaloManager.upgradeAccount(accountId, {
              cookie:    cookieString,
              imei:      account.imei,
              userAgent: account.userAgent,
              ownerUid:  req.user.uid,
            });


            console.log("[open-browser] upgradeAccount result:", JSON.stringify(result));



          } else if (Date.now() - started > maxWait) {

            clearInterval(pollTimer);

            console.warn("[open-browser] timeout QR", accountId);

          }

        } catch (e) {

          if (!upgrading) {

            clearInterval(pollTimer);

            console.error("[open-browser] poll error", accountId, e.message);

          }

        }

      }, pollInterval);

    }



  } catch (err) {

    console.error("[open-browser] " + accountId + ":", err.message);

    if (!res.headersSent) res.status(500).json({ success: false, error: err.message });

  }

});



// ─────────────────────────────────────────────

// Helper: parse cookie string → Puppeteer cookie array

// ─────────────────────────────────────────────

function parseCookieString(raw, domain) {

  if (!raw) return [];

  try {

    const arr = JSON.parse(raw);

    if (Array.isArray(arr)) {

      return arr.map((c) => ({

        name:     c.name,

        value:    c.value,

        domain:   c.domain || domain,

        path:     c.path || "/",

        httpOnly: c.httpOnly ?? false,

        secure:   c.secure  ?? true,

      }));

    }

  } catch {}

  return raw

    .split(";")

    .map((s) => s.trim())

    .filter(Boolean)

    .map((pair) => {

      const idx   = pair.indexOf("=");

      const name  = pair.slice(0, idx).trim();

      const value = pair.slice(idx + 1).trim();

      return { name, value, domain, path: "/", secure: true };

    })

    .filter((c) => c.name);

}
