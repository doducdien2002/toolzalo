import { Router } from "express";
import puppeteer from "puppeteer";

export const accountRoutes = Router();

// Giu map accountId browser de tranh mo trung
const openBrowsers = new Map();

// GET all accounts
accountRoutes.get("/", (req, res) => {
  const zaloManager = req.app.get("zaloManager");
  const accounts = zaloManager.getAccounts();
  res.json({ success: true, accounts });
});

// POST add new account via cookie
accountRoutes.post("/add", async (req, res) => {
  const zaloManager = req.app.get("zaloManager");
  const { cookie, imei, userAgent } = req.body;
  if (!cookie) {
    return res.status(400).json({ success: false, error: "Cookie is required" });
  }
  const result = await zaloManager.addAccount({ cookie, imei, userAgent });
  res.json(result);
});

// POST dang nhap bang so dien thoai + mat khau (luu store, cho quet QR sau)
accountRoutes.post("/login-password", async (req, res) => {
  const zaloManager = req.app.get("zaloManager");
  const { phone, password, imei, userAgent } = req.body;
  if (!phone || !password) {
    return res.status(400).json({ success: false, error: "Thieu phone hoac password" });
  }
  try {
    const result = await zaloManager.loginWithPassword({ phone, password, imei, userAgent });
    res.json(result);
  } catch (err) {
    console.error(`[login-password] ${phone}:`, err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

// DELETE remove account
accountRoutes.delete("/:accountId", (req, res) => {
  const zaloManager = req.app.get("zaloManager");
  zaloManager.removeAccount(req.params.accountId);
  res.json({ success: true });
});

// GET so ban be
accountRoutes.get("/:accountId/friends/count", async (req, res) => {
  const zaloManager = req.app.get("zaloManager");
  const { accountId } = req.params;
  try {
    const api = zaloManager.getZaloApi(accountId);
    if (!api) return res.status(404).json({ success: false, error: "Account not found" });
    const result = await api.getFriendList();
    const count = Array.isArray(result?.data) ? result.data.length : (result?.total ?? result?.count ?? 0);
    res.json({ success: true, count });
  } catch (err) {
    console.error(`[friends/count] ${accountId}:`, err.message);
    res.status(500).json({ success: false, error: err.message, count: 0 });
  }
});

// GET so nhom
accountRoutes.get("/:accountId/groups/count", async (req, res) => {
  const zaloManager = req.app.get("zaloManager");
  const { accountId } = req.params;
  try {
    const api = zaloManager.getZaloApi(accountId);
    if (!api) return res.status(404).json({ success: false, error: "Account not found" });
    const result = await api.getGroupList();
    const count = Array.isArray(result?.data) ? result.data.length : (result?.total ?? result?.count ?? 0);
    res.json({ success: true, count });
  } catch (err) {
    console.error(`[groups/count] ${accountId}:`, err.message);
    res.status(500).json({ success: false, error: err.message, count: 0 });
  }
});

// POST mo trinh duyet Zalo
// - Co cookie (Live)    => inject cookie => vao chat.zalo.me
// - Khong cookie (Pending) => mo trang QR => cho login => lay cookie => upgrade Live
accountRoutes.post("/:accountId/open-browser", async (req, res) => {
  const zaloManager = req.app.get("zaloManager");
  const { accountId } = req.params;

  try {
    const account = zaloManager.getAccountById(accountId);
    if (!account) {
      return res.status(404).json({ success: false, error: "Khong tim thay tai khoan" });
    }

    const cookieStr = account.cookie || "";
    const userAgent = account.userAgent ||
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

    // Neu da co browser dang mo => focus lai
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

    if (cookieStr) {
      // Live: inject cookie => vao chat.zalo.me
      // Bước 1: Vào trang trước để set đúng origin
      await page.goto("https://chat.zalo.me/", { waitUntil: "domcontentloaded", timeout: 30000 });

      // Bước 2: Inject cookie cho cả 2 domain
      const cookies = [
        ...parseCookieString(cookieStr, ".zalo.me"),
        ...parseCookieString(cookieStr, "chat.zalo.me"),
      ];
      if (cookies.length) await page.setCookie(...cookies);

      // Bước 3: Reload để áp dụng cookie
      await page.reload({ waitUntil: "networkidle2", timeout: 60000 });

      res.json({ success: true, mode: "cookie" });

    } else {
      // Pending: mo trang QR, cho user quet, sau do lay cookie ve upgrade account
      await page.goto("https://id.zalo.me/account", { waitUntil: "domcontentloaded", timeout: 30000 });

      // Tra response ngay de frontend khong bi block
      res.json({ success: true, mode: "qr-pending" });

      const maxWait = 3 * 60 * 1000; // 3 phút
      const pollInterval = 3000;
      const started = Date.now();
      let upgrading = false; // chống chạy 2 lần

      const pollTimer = setInterval(async () => {
        try {
          if (upgrading) return;

          const url = page.url();
          const cookies = await page.cookies();
          const hasAuth = cookies.some(
            (c) => c.name === "zpsid" || c.name === "zpw_sek"
          );

          console.log("[poll]", accountId.slice(0, 8), "| url:", url, "| hasAuth:", hasAuth);

          // Chỉ upgrade khi có auth cookie VÀ đã redirect sang chat.zalo.me
          if (hasAuth && url.includes("chat.zalo.me")) {
            upgrading = true;
            clearInterval(pollTimer);
            console.log("[open-browser] QR login success:", accountId);

            // Lấy cookie từ tất cả domain liên quan
            const allCookies = [
              ...await page.cookies("https://chat.zalo.me"),
              ...await page.cookies("https://id.zalo.me"),
              ...await page.cookies("https://zalo.me"),
            ];

            // Dedup theo name
            const seen = new Set();
            const unique = allCookies.filter((c) => {
              if (seen.has(c.name)) return false;
              seen.add(c.name);
              return true;
            });

            const cookieString = unique
              .map((c) => c.name + "=" + c.value)
              .join("; ");

            console.log("[open-browser] cookie count:", unique.length, "| upgrading account...");

            const result = await zaloManager.upgradeAccount(accountId, {
              cookie: cookieString,
              imei: account.imei,
              userAgent: account.userAgent,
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

// Helper: parse cookie string => Puppeteer cookie array
function parseCookieString(raw, domain) {
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw);
    if (Array.isArray(arr)) {
      return arr.map((c) => ({
        name: c.name,
        value: c.value,
        domain: c.domain || domain,
        path: c.path || "/",
        httpOnly: c.httpOnly ?? false,
        secure: c.secure ?? true,
      }));
    }
  } catch {}
  return raw
    .split(";")
    .map((s) => s.trim())
    .filter(Boolean)
    .map((pair) => {
      const idx = pair.indexOf("=");
      const name = pair.slice(0, idx).trim();
      const value = pair.slice(idx + 1).trim();
      return { name, value, domain, path: "/", secure: true };
    })
    .filter((c) => c.name);
}