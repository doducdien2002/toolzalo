import express from "express";
import { createServer } from "http";
import { Server } from "socket.io";
import cors from "cors";
import "express-async-errors";
import dotenv from "dotenv";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { ThreadType } from "zca-js";
import axios from "axios";
import * as cheerio from "cheerio";
import { accountRoutes } from "./routes/accountRoutes.js";
import { groupRoutes,chatRoutes } from "./routes/groupRoutes.js";
import { messageRoutes } from "./routes/messageRoutes.js";
import { qrRoutes } from "./routes/qrRoutes.js";
import { schedulerRoutes } from "./routes/schedulerRoutes.js";
import { ZaloManager } from "./services/ZaloManager.js";
import { QrLoginService } from "./services/QrLoginService.js";
import { SchedulerService } from "./services/SchedulerService.js";
import healthRouter from "./routes/health.js";
import { adminDb, adminFieldValue } from "./firebaseAdmin.js";

// ══════════════════════════════════════════════════════════════════════════════
// ✅ FIX BIGINT PRECISION LOSS
// ══════════════════════════════════════════════════════════════════════════════
import JSONbig from "json-bigint";
const _JSONBig = JSONbig({ storeAsString: true });
const _originalJSONParse = JSON.parse;
JSON.parse = function (text, reviver) {
  try {
    const result = _JSONBig.parse(text);
    if (reviver) {
      const walk = (holder, key) => {
        const val = holder[key];
        if (val && typeof val === "object") {
          for (const k of Object.keys(val)) {
            const newVal = walk(val, k);
            if (newVal === undefined) delete val[k];
            else val[k] = newVal;
          }
        }
        return reviver.call(holder, key, val);
      };
      const wrapper = { "": result };
      return walk(wrapper, "");
    }
    return result;
  } catch {
    return _originalJSONParse(text, reviver);
  }
};
// ══════════════════════════════════════════════════════════════════════════════

dotenv.config();
process.env.TZ = "Asia/Ho_Chi_Minh";

const __dirname        = path.dirname(fileURLToPath(import.meta.url));
const USER_CONFIGS_DIR = path.resolve(__dirname, "../../user_configs");
if (!fs.existsSync(USER_CONFIGS_DIR)) fs.mkdirSync(USER_CONFIGS_DIR, { recursive: true });

const app        = express();
const httpServer = createServer(app);

const ALLOWED_ORIGINS = process.env.ALLOWED_ORIGINS
  ? process.env.ALLOWED_ORIGINS.split(",").map((o) => o.trim())
  : ["https://toolzalo.vercel.app", "http://localhost:5173", "http://localhost:3000"];
console.log("ALLOWED_ORIGINS:", ALLOWED_ORIGINS);

const io = new Server(httpServer, {
  cors: { origin: ALLOWED_ORIGINS, methods: ["GET", "POST"], credentials: true },
});
app.use(cors({ origin: ALLOWED_ORIGINS, credentials: true }));
app.use(express.json({ limit: "10mb" }));
app.use("/uploads", express.static("uploads"));

app.set("io", io);

const zaloManager      = new ZaloManager(io);
const qrLoginService   = new QrLoginService(io, zaloManager);
const schedulerService = new SchedulerService(io, zaloManager);

app.set("zaloManager",      zaloManager);
app.set("qrLoginService",   qrLoginService);
app.set("schedulerService", schedulerService);

app.get("/health", (req, res) => res.json({ status: "ok" }));
app.get("/api/health", (req, res) => {
  res.json({
    ok:       true,
    ready:    zaloManager._restoreDone,
    accounts: zaloManager.accounts.size,
  });
});
app.use("/api/accounts",  accountRoutes);
app.use("/api/groups",    groupRoutes);
app.use("/api/messages",  messageRoutes);
app.use("/api/chat",   chatRoutes);
app.use("/api/qr",        qrRoutes);
app.use("/api/scheduler", schedulerRoutes);
app.use("/api", healthRouter);

app.post("/api/users/:uid/batch-config", (req, res) => {
  const { uid } = req.params;
  try {
    fs.writeFileSync(path.join(USER_CONFIGS_DIR, `${uid}.json`), JSON.stringify(req.body, null, 2), "utf-8");
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get("/api/users/:uid/batch-config", (req, res) => {
  const { uid } = req.params;
  try {
    const filePath = path.join(USER_CONFIGS_DIR, `${uid}.json`);
    if (!fs.existsSync(filePath)) return res.json({ success: true, config: null });
    res.json({ success: true, config: JSON.parse(fs.readFileSync(filePath, "utf-8")) });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ══════════════════════════════════════════════════════════════════════════════
// REPAIR
// ══════════════════════════════════════════════════════════════════════════════
app.post("/api/admin/groupsentlog/repair", async (req, res) => {
  const { groupLink } = req.body;
  if (!adminDb || !groupLink) return res.status(400).json({ error: "thiếu groupLink" });
  
  const key = groupLinkToKey(groupLink);
  const ref = adminDb.collection("groupSentLog").doc(key);
  const snap = await ref.get();
  if (!snap.exists()) return res.json({ success: true, message: "doc không tồn tại" });
  
  const data = snap.data();
  const usersMap = data.users || {};
  const cleanIds = Object.values(usersMap)
    .map(v => v.userId ? `z_${String(v.userId)}` : null)
    .filter(Boolean);
  
  await ref.update({
    userIds: cleanIds,
    updatedAt: new Date().toISOString(),
  });
  
  res.json({ success: true, rebuilt: cleanIds.length });
});

app.post("/api/users/:uid/sentlog/repair", async (req, res) => {
  if (!adminDb) return res.status(500).json({ success: false, error: "adminDb không khả dụng" });
  const { uid } = req.params;
  try {
    const sentLogRef = adminDb.collection("users").doc(uid).collection("sentLog");
    const snap       = await sentLogRef.get();

    let repaired = 0;
    for (const docSnap of snap.docs) {
      const data = docSnap.data();
      await docSnap.ref.delete();
      await docSnap.ref.set({
        groupLink: data.groupLink || "",
        updatedAt: new Date().toISOString(),
        userIds:   Array.isArray(data.userIds) ? data.userIds : [],
        users:     (typeof data.users === "object" && data.users) ? data.users : {},
      });
      repaired++;
    }
    res.json({ success: true, repaired });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ══════════════════════════════════════════════════════════════════════════════
// FIRESTORE SYNC
// ══════════════════════════════════════════════════════════════════════════════

function groupLinkToKey(link) {
  return (link || "unknown")
    .replace(/https?:\/\//g, "")
    .replace(/[^a-zA-Z0-9]/g, "_");
}

async function saveSentAdmin(uid, groupLink, globalId, badges, accountName, extraUserId = null) {
  if (!adminDb || !groupLink || !globalId) return;
  try {
    const globalIdStr = String(globalId);
    const key         = groupLinkToKey(groupLink);
    const ref         = adminDb.collection("groupSentLog").doc(key);
 
    // ✅ Luôn lưu cả 2: z_<globalId> VÀ z_<userId> (nếu khác nhau)
    // Để FE match được dù quét trả về globalId nào
    const idsToAdd = [`z_${globalIdStr}`];
    if (extraUserId && String(extraUserId) !== globalIdStr) {
      idsToAdd.push(`z_${String(extraUserId)}`);
    }
 
    const userDetail = {
      badges:      badges || [],
      accountName: accountName || "",
      userId:      globalIdStr,
      sentByUid:   uid || "unknown",
      sentAt:      new Date().toISOString(),
    };
 
    const updateData = {
      groupLink,
      updatedAt: new Date().toISOString(),
      userIds:   adminFieldValue.arrayUnion(...idsToAdd),
      [`users.u_${globalIdStr}`]: userDetail,
    };
 
    // Nếu có extraUserId khác → lưu thêm key đó cũng
    if (extraUserId && String(extraUserId) !== globalIdStr) {
      updateData[`users.u_${String(extraUserId)}`] = {
        ...userDetail,
        userId: String(extraUserId),
      };
    }
 
    try {
      await ref.update(updateData);
    } catch (updateErr) {
      const isNotFound =
        updateErr.code === 5 ||
        updateErr.code === "NOT_FOUND" ||
        (updateErr.message || "").toLowerCase().includes("not found") ||
        (updateErr.message || "").toLowerCase().includes("no document");
 
      if (isNotFound) {
        const setData = {
          groupLink,
          updatedAt: new Date().toISOString(),
          userIds:   idsToAdd,
          [`users.u_${globalIdStr}`]: userDetail,
        };
        if (extraUserId && String(extraUserId) !== globalIdStr) {
          setData[`users.u_${String(extraUserId)}`] = { ...userDetail, userId: String(extraUserId) };
        }
        await ref.set(setData);
        console.log(`[saveSentAdmin] 🆕 Created groupSentLog/${key}`);
      } else {
        throw updateErr;
      }
    }
 
    console.log(`[saveSentAdmin] ✅ globalId=${globalIdStr} extraUserId=${extraUserId || "-"} ids=${idsToAdd.join(",")}`);
  } catch (err) {
    console.error("[saveSentAdmin] ❌ lỗi:", err.message);
  }
}

// ══════════════════════════════════════════════════════════════════════════════
// ZALO GROUP SEARCH
// ══════════════════════════════════════════════════════════════════════════════

const SEARCH_USER_AGENTS = [
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:125.0) Gecko/20100101 Firefox/125.0",
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1",
];
const randomUA  = () => SEARCH_USER_AGENTS[Math.floor(Math.random() * SEARCH_USER_AGENTS.length)];
const sleepRand = (base, jitter = 600) => new Promise(r => setTimeout(r, base + Math.random() * jitter));

const ZALO_RE = /https?:\/\/zalo\.me\/g\/[a-zA-Z0-9_\-]+/g;

function extractZaloLinks(text) {
  return [...new Set((text || "").match(ZALO_RE) || [])];
}

function normalizeZaloLink(link) {
  return (link || "").toLowerCase().replace(/\/+$/, "");
}

const FETCH_BLOCKED = [
  "facebook.com", "tiktok.com", "instagram.com",
  "twitter.com", "x.com", "t.co", "youtube.com",
  "google.com", "bing.com",
];

async function fetchPageLinks(url) {
  if (!url) return [];
  try {
    if (FETCH_BLOCKED.some(d => url.includes(d))) return [];
    const { data } = await axios.get(url, {
      headers: {
        "User-Agent":      randomUA(),
        "Accept":          "text/html,application/xhtml+xml,*/*;q=0.8",
        "Accept-Language": "vi-VN,vi;q=0.9,en;q=0.8",
        "Referer":         "https://www.google.com/",
      },
      timeout: 10000,
      maxRedirects: 3,
    });
    return extractZaloLinks(typeof data === "string" ? data : JSON.stringify(data));
  } catch { return []; }
}

async function serperSearch(query, start = 0) {
  const { data } = await axios.post(
    "https://google.serper.dev/search",
    {
      q:        query,
      gl:       "vn",
      hl:       "vi",
      location: "Vietnam",
      num:      10,
      start,
    },
    {
      headers: {
        "X-API-KEY":    process.env.SERPER_API_KEY,
        "Content-Type": "application/json",
      },
      timeout: 15000,
    }
  );
  return [
    ...(data.organic    || []),
    ...(data.topStories || []),
    ...(data.news       || []),
    ...(data.answerBox?.link
      ? [{ link: data.answerBox.link, title: data.answerBox.title || "", snippet: data.answerBox.snippet || "" }]
      : []),
  ].filter(r => r?.link);
}

const OPEN_SITES = [
  "site:zalo.me",
  "site:blogspot.com",
  "site:wordpress.com",
  "site:medium.com",
  "site:weebly.com",
  "site:wixsite.com",
];

function buildQueries({ keyword, keyword2, platforms, extraTerms }) {
  const kw1   = keyword.trim();
  const kw2   = (keyword2 || "").trim();
  const extra = (extraTerms || []).filter(Boolean);
  const ZG    = `"zalo.me/g"`;
  const IU    = `inurl:"zalo.me/g"`;
  const raw   = [];

  const plats = Array.isArray(platforms) && platforms.length ? platforms : [""];

  for (const platform of plats) {
    const pre = platform ? `${platform} ` : "";
    raw.push(`${pre}${IU} "${kw1}"${kw2 ? ` "${kw2}"` : ""}`);
    raw.push(`${pre}${ZG} "${kw1}"${kw2 ? ` "${kw2}"` : ""}`);
    raw.push(`${pre}"nhóm zalo" "${kw1}"${kw2 ? ` "${kw2}"` : ""}`);
    raw.push(`${pre}"link nhóm zalo" "${kw1}"${kw2 ? ` "${kw2}"` : ""}`);
    raw.push(`${pre}"tham gia nhóm" zalo "${kw1}"${kw2 ? ` "${kw2}"` : ""}`);
    raw.push(`${pre}"vào nhóm zalo" "${kw1}"${kw2 ? ` "${kw2}"` : ""}`);
    if (kw2) {
      raw.push(`${pre}${IU} "${kw1}"`);
      raw.push(`${pre}"nhóm zalo" "${kw1}"`);
    }
    for (const term of extra) {
      raw.push(`${pre}${IU} "${kw1}" ${term}`);
      raw.push(`${pre}"nhóm zalo" "${kw1}" ${term}`);
    }
  }

  for (const site of OPEN_SITES) {
    raw.push(`${site} ${ZG} "${kw1}"${kw2 ? ` "${kw2}"` : ""}`);
    raw.push(`${site} "nhóm zalo" "${kw1}"${kw2 ? ` "${kw2}"` : ""}`);
    if (kw2) raw.push(`${site} ${ZG} "${kw1}"`);
  }

  raw.push(`${IU} "${kw1}"${kw2 ? ` "${kw2}"` : ""}`);
  raw.push(`${ZG} "${kw1}"${kw2 ? ` "${kw2}"` : ""} "tham gia"`);
  raw.push(`${ZG} "${kw1}"${kw2 ? ` "${kw2}"` : ""} "miễn phí"`);
  raw.push(`${ZG} "${kw1}"${kw2 ? ` "${kw2}"` : ""} "link mời"`);
  raw.push(`"nhóm zalo ${kw1}"${kw2 ? ` "${kw2}"` : ""}`);
  raw.push(`"group zalo" "${kw1}"${kw2 ? ` "${kw2}"` : ""}`);
  raw.push(`nhóm zalo ${kw1}${kw2 ? ` ${kw2}` : ""} link`);
  raw.push(`vào nhóm zalo ${kw1}${kw2 ? ` ${kw2}` : ""}`);

  const seen = new Set();
  return raw.filter(q => {
    const key = q.trim().toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

async function scrapeOneQuery({ query, pages, startPage, doFetchPages }) {
  const results  = [];
  const seenNorm = new Set();
  let   anyBlock = false;

  for (let i = 0; i < pages; i++) {
    const start = (startPage + i) * 10;
    let items;
    try {
      items = await serperSearch(query, start);
    } catch (err) {
      const status = err.response?.status;
      console.warn(`[zs] serper err query="${query.slice(0, 60)}" start=${start}: ${err.message}`);
      if (status === 429 || status === 403) { anyBlock = true; break; }
      break;
    }

    if (!items.length) break;

    for (const item of items) {
      const text = `${item.title || ""} ${item.snippet || ""} ${item.link || ""}`;
      for (const link of extractZaloLinks(text)) {
        const norm = normalizeZaloLink(link);
        if (!seenNorm.has(norm)) {
          seenNorm.add(norm);
          results.push({ link, source: item.link || "", title: item.title || "", snippet: (item.snippet || "").slice(0, 200) });
        }
      }
    }

    if (doFetchPages !== false) {
      const fetchable = items.filter(item => item.link && !FETCH_BLOCKED.some(d => item.link.includes(d)));
      const fetched = await Promise.allSettled(fetchable.map(item => fetchPageLinks(item.link)));
      fetched.forEach((res, idx) => {
        if (res.status !== "fulfilled") return;
        const item = fetchable[idx];
        for (const link of res.value) {
          const norm = normalizeZaloLink(link);
          if (!seenNorm.has(norm)) {
            seenNorm.add(norm);
            results.push({ link, source: item.link || "", title: item.title || "", snippet: (item.snippet || "").slice(0, 200) });
          }
        }
      });
    }

    if (i < pages - 1) await sleepRand(400, 400);
  }

  console.log(`[zs] "${query.slice(0, 70)}" → ${results.length} raw`);
  return { results, blocked: anyBlock };
}

async function runParallel(queries, opts, concurrency = 4) {
  const allLinks = new Map();
  const errors   = [];
  let   blocked  = false;

  for (let i = 0; i < queries.length; i += concurrency) {
    const batch = queries.slice(i, i + concurrency);
    const settled = await Promise.allSettled(batch.map(query => scrapeOneQuery({ query, ...opts })));
    settled.forEach((res, idx) => {
      if (res.status === "rejected") {
        errors.push(`"${batch[idx].slice(0, 60)}": ${res.reason?.message || "lỗi"}`);
        return;
      }
      const { results, blocked: isBlocked } = res.value;
      if (isBlocked) blocked = true;
      results.forEach(({ link, source, title, snippet }) => {
        const norm = normalizeZaloLink(link);
        if (!allLinks.has(norm)) {
          allLinks.set(norm, { link, source, title, snippet, count: 1 });
        } else {
          const entry = allLinks.get(norm);
          entry.count++;
          if (!entry.title   && title)   entry.title   = title;
          if (!entry.snippet && snippet) entry.snippet = snippet;
        }
      });
    });
    if (i + concurrency < queries.length) await sleepRand(500, 400);
  }

  return { allLinks, errors, blocked };
}

app.post("/api/zalo-search/scrape", async (req, res) => {
  const { keyword, keyword2 = "", platforms, extraTerms = [], pages = 2, startPage = 0, doFetchPages = true, concurrency = 4 } = req.body;

  if (!keyword?.trim())
    return res.status(400).json({ success: false, error: "Thiếu keyword" });

  const platformList = Array.isArray(platforms) ? platforms : platforms ? [platforms] : ["site:facebook.com", "site:zalo.me", ""];
  const maxPages      = Math.min(Number(pages) || 2, 5);
  const maxConcurrent = Math.min(Number(concurrency) || 4, 6);

  const queries = buildQueries({ keyword: keyword.trim(), keyword2: keyword2.trim(), platforms: platformList, extraTerms: extraTerms.filter(Boolean) });

  console.log(`[zs] ▶ keyword="${keyword}" | ${queries.length} queries | pages=${maxPages} | concurrent=${maxConcurrent}`);

  const { allLinks, errors, blocked } = await runParallel(queries, { pages: maxPages, startPage: Number(startPage), doFetchPages }, maxConcurrent);

  const links = [...allLinks.values()].sort((a, b) => b.count - a.count).map(({ count, ...rest }) => rest);

  console.log(`[zs] ✅ ${links.length} unique | blocked=${blocked} | errors=${errors.length}`);

  return res.json({ success: true, total: links.length, queries: queries.length, blocked, errors: errors.length ? errors : undefined, links, query: queries[0] });
});

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS chung
// ══════════════════════════════════════════════════════════════════════════════

const sleep  = (ms) => new Promise(r => setTimeout(r, ms));
const random = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;

function parseGender(g) {
  if (g === 0 || g === "0") return "Nam";
  if (g === 1 || g === "1") return "Nữ";
  return "";
}

function parseDob(sdob, dob) {
  if (sdob && typeof sdob === "string" && sdob.trim()) return sdob.trim();
  if (dob && typeof dob === "number" && dob > 0) {
    const d = new Date(dob);
    return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
  }
  return "";
}

function parseLastAction(lastActionTime) {
  if (!lastActionTime || lastActionTime <= 0) return "";
  const d = new Date(lastActionTime);
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function parseStatus(isActive) {
  return isActive === 1 ? "Live" : "Die";
}

function normalizeAvatar(av) {
  if (!av) return "";
  if (av.startsWith("//")) return `https:${av}`;
  return av;
}

// ✅ Lấy globalId từ User model — ưu tiên globalId, fallback userId
function resolveGlobalId(raw, fallbackId) {
  if (raw?.globalId != null) return String(raw.globalId);
  return String(fallbackId || "");
}

function mapUser(u, accId, accName) {
  return {
    userId:         u.userId  || "",
    globalId:       resolveGlobalId(u, u.userId),
    name:           u.displayName || u.zaloName || u.username || "",
    phone:          u.phoneNumber || "",
    avatar:         normalizeAvatar(u.avatar),
    dob:            parseDob(u.sdob, u.dob),
    gender:         parseGender(u.gender),
    lastInteract:   parseLastAction(u.lastActionTime),
    status:         parseStatus(u.isActive),
    note:           "",
    ownerName:      accName,
    ownerAccountId: accId,
  };
}

function classifyError(err, accountId, accName) {
  const msg = err?.message || String(err) || "";
  const low = msg.toLowerCase();

  if (
    low.includes("login") || low.includes("logged") ||
    low.includes("session") || low.includes("token") ||
    low.includes("unauthorized") || low.includes("unauthenticated") ||
    low.includes("auth") || low.includes("cookie") ||
    low.includes("đăng nhập") || low.includes("hết hạn") ||
    low.includes("invalid credentials") || low.includes("403") ||
    low.includes("not logged")
  ) {
    return { type: "auth", accountId, accountName: accName, message: `Tài khoản "${accName}" đã hết phiên đăng nhập. Vui lòng đăng nhập lại.`, raw: msg };
  }

  if (
    low.includes("spam") || low.includes("block") || low.includes("banned") ||
    low.includes("rate") || low.includes("limit") || low.includes("too many") ||
    low.includes("flood") || low.includes("429") || low.includes("bị chặn") ||
    low.includes("tạm khóa") || low.includes("restricted")
  ) {
    return { type: "ratelimit", accountId, accountName: accName, message: `Tài khoản "${accName}" đang bị giới hạn hoặc tạm khóa bởi Zalo. Hãy thử lại sau.`, raw: msg };
  }

  if (
    low.includes("not found") || low.includes("user not") ||
    low.includes("no user") || low.includes("không tìm thấy") ||
    low.includes("does not exist") || low.includes("404")
  ) {
    return { type: "notfound", accountId, accountName: accName, message: `Không tìm thấy người dùng hoặc nhóm. Kiểm tra lại thông tin.`, raw: msg };
  }

  if (
    low.includes("timeout") || low.includes("econnrefused") ||
    low.includes("network") || low.includes("socket") ||
    low.includes("enotfound") || low.includes("fetch") ||
    low.includes("connection") || low.includes("etimedout")
  ) {
    return { type: "network", accountId, accountName: accName, message: `Mất kết nối khi xử lý tài khoản "${accName}". Kiểm tra mạng và thử lại.`, raw: msg };
  }

  if (
    low.includes("already friend") || low.includes("đã là bạn") ||
    low.includes("already sent") || low.includes("pending")
  ) {
    return { type: "already_friend", accountId, accountName: accName, message: `Đã là bạn bè hoặc đã gửi lời mời kết bạn rồi.`, raw: msg };
  }

  return { type: "unknown", accountId, accountName: accName, message: `Lỗi: ${msg || "Không xác định"}`, raw: msg };
}

const checkIsFriend = async (api, userId) => {
  try {
    const res      = await api.getUserInfo(userId);
    const profiles = res?.changed_profiles || {};
    const info     = profiles[userId] || profiles[String(userId)];
    return info?.isFr === 1;
  } catch { return false; }
};

function parseInviteResult(result, groupIds) {
  console.log(`[invite] raw API result:`, JSON.stringify(result));

  if (result == null) {
    return groupIds.map(gid => ({ groupId: gid, success: true, errorCode: 0, message: "Mời thành công" }));
  }

  if (typeof result.error_code === "number" && result.error_code !== 0) {
    return groupIds.map(gid => ({ groupId: gid, success: false, errorCode: result.error_code, message: result.error_message || `Lỗi ${result.error_code}` }));
  }

  const gridMap = result?.grid_message_map || result?.data?.grid_message_map || result?.gridMessageMap || null;

  if (gridMap && typeof gridMap === "object") {
    return groupIds.map(gid => {
      const v = gridMap[gid] ?? gridMap[String(gid)];
      if (v == null) return { groupId: gid, success: true, errorCode: 0, message: "Mời thành công" };
      const isSuccess = v.error_code === 0 || v.error_code === undefined || v.error_code === null;
      return { groupId: gid, success: isSuccess, errorCode: v.error_code ?? 0, message: v.error_message || (isSuccess ? "Mời thành công" : `Lỗi ${v.error_code}`) };
    });
  }

  if (Array.isArray(result)) {
    const byGroup = new Map(result.map(r => [String(r.groupId || r.group_id || ""), r]));
    return groupIds.map(gid => {
      const v = byGroup.get(String(gid));
      if (!v) return { groupId: gid, success: true, errorCode: 0, message: "Mời thành công" };
      const isSuccess = v.error_code === 0 || v.error_code == null;
      return { groupId: gid, success: isSuccess, errorCode: v.error_code ?? 0, message: v.error_message || (isSuccess ? "Mời thành công" : `Lỗi ${v.error_code}`) };
    });
  }

  if (result.error_code === 0 || result.error_code == null) {
    return groupIds.map(gid => ({ groupId: gid, success: true, errorCode: 0, message: "Mời thành công" }));
  }

  console.warn(`[invite] Không nhận ra format response, coi là thành công`);
  return groupIds.map(gid => ({ groupId: gid, success: true, errorCode: 0, message: "Mời thành công" }));
}

function parseAddUserResult(result, userId, groupId) {
  console.log(`[add-stranger] raw API result:`, JSON.stringify(result));

  if (result == null) return { groupId, userId, success: true, errorCode: 0, message: "Thêm thành công" };

  if (result.errorMembers && Array.isArray(result.errorMembers)) {
    const failed = result.errorMembers.includes(String(userId));
    return { groupId, userId, success: !failed, errorCode: failed ? -1 : 0, message: failed ? `Không thể thêm userId=${userId} vào nhóm` : "Thêm thành công" };
  }

  if (typeof result.error_code === "number") {
    const isSuccess = result.error_code === 0;
    return { groupId, userId, success: isSuccess, errorCode: result.error_code, message: result.error_message || (isSuccess ? "Thêm thành công" : `Lỗi ${result.error_code}`) };
  }

  return { groupId, userId, success: true, errorCode: 0, message: "Thêm thành công" };
}

// ══════════════════════════════════════════════════════════════════════════════
// runSendLoop
// ══════════════════════════════════════════════════════════════════════════════

const runSendLoop = async (socket, {
  label, accountIds, targets,
  doAddFriend, doSendMessage, doSendImage,
  friendMsg, messageText, imageSources,
  delayMin, delayMax, skipFriendError = false,
}) => {
  const total     = targets.length;
  const delay_min = delayMin ?? 3;
  const delay_max = delayMax ?? 8;
  let done = 0, successCount = 0, failCount = 0;
  socket._stopMsg = false;

  const uid       = socket._uid       || null;
  const groupLink = socket._groupLink || null;

  console.log(`[${label}] ▶ START ${total} targets | uid=${uid} groupLink=${groupLink}`);

  for (const target of targets) {
    if (socket._stopMsg || !socket.connected) {
      console.log(`[${label}] ⏹ Dừng tại ${done}/${total} | connected=${socket.connected}`);
      break;
    }

    const isPhoneMode = label === "send-by-phone";
    const displayName = typeof target === "object" ? (target.name || target.userId || "") : target;

    const effectiveId = isPhoneMode
      ? (typeof target === "string" ? target : (target.phone || target.userId || ""))
      : (typeof target === "object"
          ? (target.globalId || target.userId || target.uid || "")
          : target);

    const accId   = accountIds[done % accountIds.length];
    const api     = zaloManager.getApi(accId);
    const accInfo = zaloManager.getAccounts().find(a => a.accountId === accId);
    const accName = accInfo?.name || accId;

    if (!api) {
      failCount++;
      console.error(`[${label}] ❌ Không có api accId=${accId}`);
      socket.emit("msg:progress", {
        done: ++done, total, phone: displayName, success: false,
        error: `Tài khoản "${accName}" chưa đăng nhập hoặc không hợp lệ.`,
        errorType: "auth", accountId: accId, accountName: accName,
      });
      continue;
    }

    try {
      let finalUid = effectiveId;

      if (isPhoneMode) {
        let user;
        try {
          user = await api.findUser(effectiveId);
        } catch (err) {
          const errInfo = classifyError(err, accId, accName);
          throw Object.assign(new Error(errInfo.message), { classified: errInfo });
        }
        if (!user?.userId) throw Object.assign(
          new Error(`Số điện thoại ${effectiveId} không tồn tại trên Zalo hoặc không tìm thấy.`),
          { classified: { type: "notfound", accountId: accId, accountName: accName } }
        );
        finalUid = resolveGlobalId(user, user.userId);
      }

      const successBadges = [];

      if (doAddFriend) {
        let isFriend = false;
        try {
          isFriend = await checkIsFriend(api, finalUid);
        } catch (err) {
          const errInfo = classifyError(err, accId, accName);
          if (errInfo.type === "auth") throw Object.assign(new Error(errInfo.message), { classified: errInfo });
        }

        if (!isFriend) {
          const msg = (friendMsg || "Xin chào, mình muốn kết bạn!").replace("{name}", displayName);
          try {
            await api.sendFriendRequest(msg, finalUid);
            successBadges.push({ action: "addFriend", label: "➕ Kết bạn", success: true });
          } catch (err) {
            const errInfo = classifyError(err, accId, accName);
            if (errInfo.type === "auth")           throw Object.assign(new Error(errInfo.message), { classified: errInfo });
            if (errInfo.type === "ratelimit")      throw Object.assign(new Error(errInfo.message), { classified: errInfo });
            if (errInfo.type === "already_friend") {
              console.log(`[${label}] ℹ️ uid=${finalUid} đã là bạn hoặc đã gửi lời mời`);
            } else if (!skipFriendError) {
              throw Object.assign(new Error(errInfo.message), { classified: errInfo });
            } else {
              console.warn(`[${label}] ⚠️ Bỏ qua lỗi kết bạn: ${errInfo.message}`);
            }
          }
        }
      }

      if (doSendMessage && messageText) {
        const text = messageText.replace("{name}", displayName);
        try {
          await api.sendMessage({ msg: text }, finalUid, ThreadType.User);
          successBadges.push({ action: "sendMessage", label: "💬 Nhắn tin", success: true });
        } catch (err) {
          const errInfo = classifyError(err, accId, accName);
          throw Object.assign(new Error(errInfo.message), { classified: errInfo });
        }
      }

      if (doSendImage && imageSources?.length) {
        const result = await zaloManager.sendImages(accId, finalUid, displayName, imageSources);
        if (!result.success && !result.skipped) {
          throw Object.assign(
            new Error(result.result?.message || result.error || "Gửi ảnh thất bại"),
            { classified: { type: "unknown", accountId: accId, accountName: accName } }
          );
        }
        if (result.success) {
          successBadges.push({ action: "sendImage", label: "📩 Gửi ảnh", success: true });
        }
      }

      successCount++;

    // Tìm đoạn này trong runSendLoop:
if (groupLink && successBadges.length > 0) {
  const originalUserId = typeof target === "object"
    ? (target.userId || "")
    : "";
  saveSentAdmin(uid, groupLink, finalUid, successBadges, accName, originalUserId || null);
}
console.log(`[saveSent DEBUG] finalUid=${finalUid} originalUserId=${originalUserId}`);
      socket.emit("msg:progress", {
        done: ++done, total, phone: displayName, success: true,
        accountId: accId, accountName: accName,
      });

    } catch (err) {
      failCount++;
      const classified = err.classified || classifyError(err, accId, accName);
      console.error(`[${label}] ❌ ${displayName}: ${classified.message}`);
      socket.emit("msg:progress", {
        done: ++done, total, phone: displayName, success: false,
        error: classified.message, errorType: classified.type,
        accountId: accId, accountName: accName,
      });

      if (classified.type === "auth") {
        socket.emit("account:needLogin", { accountId: accId, accountName: accName, message: classified.message });
      }

      if (classified.type === "ratelimit") {
        socket.emit("msg:error", { message: classified.message, errorType: "ratelimit", accountId: accId, accountName: accName });
        socket._stopMsg = true;
        break;
      }
    }

    if (!socket._stopMsg && socket.connected) {
      const ms = random(delay_min, delay_max) * 1000;
      await sleep(ms);
    }
  }

  console.log(`[${label}] 🏁 success=${successCount} fail=${failCount} total=${total}`);
  socket.emit("msg:done", { total, successCount, failCount });
};

// ══════════════════════════════════════════════════════════════════════════════
// SOCKET.IO
// ══════════════════════════════════════════════════════════════════════════════

io.on("connection", (socket) => {
  console.log("Client connected:", socket.id);

  socket.on("get:accounts", () => {
    try {
      socket.emit("accounts", zaloManager.getAccounts());
    } catch (err) {
      console.error("[get:accounts]", err.message);
      socket.emit("app:error", { message: "Không thể tải danh sách tài khoản." });
    }
  });

  socket.on("get:friends", async ({ accountIds }) => {
    if (!accountIds?.length) return socket.emit("friends:list", []);

    const result = [];
    const errors = [];

    for (const accId of accountIds) {
      const api     = zaloManager.getApi(accId);
      const accInfo = zaloManager.getAccounts().find(a => a.accountId === accId);
      const accName = accInfo?.name || accId;

      if (!api) {
        errors.push({ accountId: accId, accountName: accName, type: "auth", message: `Tài khoản "${accName}" chưa đăng nhập hoặc không hợp lệ.` });
        continue;
      }

      try {
        const list = await api.getAllFriends();
        if (!Array.isArray(list) || !list.length) {
          console.warn(`[get:friends] accId=${accId} trả về danh sách rỗng`);
          continue;
        }
        console.log(`[get:friends] accId=${accId} total=${list.length} sample keys:`, Object.keys(list[0]));
        const friendItems = list.map(f => mapUser(f, accId, accName));

        for (let i = 0; i < friendItems.length; i += 50) {
          const chunk   = friendItems.slice(i, i + 50);
          const userIds = chunk.map(f => f.userId).filter(Boolean);
          if (!userIds.length) continue;
          try {
            const resInfo   = await api.getUserInfo(userIds);
            // ✅ Gộp cả changed VÀ unchanged profiles
            const changed   = resInfo?.changed_profiles   || {};
            const unchanged = resInfo?.unchanged_profiles || {};
            const profiles  = { ...unchanged, ...changed };

            if (i === 0) {
              const sampleKey = Object.keys(profiles)[0];
              if (sampleKey) {
                console.log(`[get:friends] getUserInfo profiles sample keys:`, Object.keys(profiles[sampleKey] || {}));
              } else {
                console.log(`[get:friends] getUserInfo: profiles rỗng`);
              }
            }
            chunk.forEach(item => {
              const info = profiles[item.userId] || profiles[String(item.userId)];
              if (!info) return;
              item.name         = info.displayName || info.zaloName || info.username || item.name;
              item.avatar       = normalizeAvatar(info.avatar) || item.avatar;
              item.phone        = info.phoneNumber || item.phone;
              item.gender       = parseGender(info.gender);
              item.dob          = parseDob(info.sdob, info.dob);
              item.lastInteract = parseLastAction(info.lastActionTime);
              item.status       = parseStatus(info.isActive);
              // ✅ globalId từ User model
              item.globalId     = String(info.globalId || "").trim() || item.userId;
            });
          } catch (err) {
            console.warn(`[get:friends] getUserInfo batch ${i}-${i + 50} lỗi:`, err.message);
          }
        }
        result.push(...friendItems);
      } catch (err) {
        const errInfo = classifyError(err, accId, accName);
        console.error(`[get:friends] lỗi accId=${accId}:`, errInfo.message);
        errors.push(errInfo);
      }
    }

    for (const e of errors) {
      socket.emit("friends:error", { accountId: e.accountId, accountName: e.accountName, errorType: e.type, message: e.message });
    }
    if (errors.length > 0 && result.length === 0) {
      console.log(`[get:friends] Tất cả tài khoản đều lỗi`);
      return;
    }
    console.log(`[get:friends] ✅ Trả về ${result.length} bạn bè, ${errors.length} tài khoản lỗi`);
    socket.emit("friends:list", result);
  });

  socket.on("get:groups", async ({ accountIds }) => {
    if (!accountIds?.length) return socket.emit("groups:list", []);
    const result = [];
    const errors = [];

    for (const accId of accountIds) {
      const api     = zaloManager.getApi(accId);
      const accInfo = zaloManager.getAccounts().find(a => a.accountId === accId);
      const accName = accInfo?.name || accId;

      if (!api) {
        errors.push({ accountId: accId, accountName: accName, type: "auth", message: `Tài khoản "${accName}" chưa đăng nhập hoặc không hợp lệ.` });
        continue;
      }

      try {
        const raw        = await api.getAllGroups();
        const gridVerMap = raw?.gridVerMap || raw?.data?.gridVerMap || {};
        const groupIds   = Object.keys(gridVerMap);
        if (!groupIds.length) {
          console.warn(`[get:groups] accId=${accId} không có nhóm nào`);
          continue;
        }
        for (let i = 0; i < groupIds.length; i += 50) {
          try {
            const infoResult   = await api.getGroupInfo(groupIds.slice(i, i + 50));
            const gridInfoMap  = infoResult?.gridInfoMap || {};
            const groupEntries = Object.values(gridInfoMap);
            const linkResults  = await Promise.allSettled(groupEntries.map(g => api.getGroupLinkDetail(g.groupId)));
            groupEntries.forEach((g, idx) => {
              const linkData  = linkResults[idx].status === "fulfilled" ? linkResults[idx].value : null;
              const groupLink = (linkData?.enabled === 1 && linkData?.link) ? linkData.link : "";
              result.push({
                accountId:   accId,
                ownerName:   accName,
                groupId:     g.groupId,
                groupLink,
                name:        g.name || "Không tên",
                avatar:      g.avt || "",
                totalMember: g.totalMem || g.memVerList?.length || g.memberIds?.length || 0,
              });
            });
          } catch (err) {
            const errInfo = classifyError(err, accId, accName);
            console.error(`[get:groups] chunk lỗi accId=${accId}:`, errInfo.message);
            errors.push(errInfo);
          }
        }
      } catch (err) {
        const errInfo = classifyError(err, accId, accName);
        console.error(`[get:groups] lỗi accId=${accId}:`, errInfo.message);
        errors.push(errInfo);
      }
    }

    for (const e of errors) {
      socket.emit("groups:error", { accountId: e.accountId, accountName: e.accountName, errorType: e.type, message: e.message });
    }
    if (errors.length > 0 && result.length === 0) return;
    console.log(`[get:groups] Trả về ${result.length} nhóm, ${errors.length} tài khoản lỗi`);
    socket.emit("groups:list", result);
  });

  socket.on("get:group-members", async ({ accountId, groupLink, groupId, skipLeader }) => {
    const accInfo = zaloManager.getAccounts().find(a => a.accountId === accountId);
    const accName = accInfo?.name || accountId;

    try {
      const api = zaloManager.getApi(accountId);
      if (!api) {
        return socket.emit("group-members:error", {
          accountId, accountName: accName, errorType: "auth",
          message: `Tài khoản "${accName}" chưa đăng nhập hoặc không hợp lệ.`,
        });
      }

      let members = [];

      if (groupLink) {
        console.log(`[get:group-members] Dùng getGroupLinkInfo, link=${groupLink}`);
        try {
          const firstPage = await api.getGroupLinkInfo({ link: groupLink, memberPage: 1 });
          let allMems     = firstPage?.currentMems || [];
          const total     = firstPage?.totalMember || 0;
          const creatorId = String(firstPage?.creatorId || "");
          const adminIds  = new Set((firstPage?.adminIds || []).map(String));
          let page = 2;
          while (allMems.length < total) {
            const next = await api.getGroupLinkInfo({ link: groupLink, memberPage: page });
            const more = next?.currentMems || [];
            if (!more.length) break;
            allMems = allMems.concat(more);
            page++;
            if (page > 100) break;
          }
          members = allMems.map((m, idx) => {
            const memberId = String(m.id || m.userId || m.uid || "");
            let role = "Thành viên";
            if (memberId === creatorId)      role = "Trưởng nhóm";
            else if (adminIds.has(memberId)) role = "Phó nhóm";
            return {
              stt:    idx + 1,
              userId: memberId,
              globalId: memberId, // sẽ được enrich bên dưới
              name:   m.dName || m.displayName || m.zaloName || memberId,
              avatar: normalizeAvatar(m.avatar),
              gender: parseGender(m.gender),
              dob:    parseDob(m.sdob, m.dob),
              phone:  m.phoneNumber || m.phone || "",
              role,
            };
          });
          console.log(`[get:group-members] getGroupLinkInfo → ${members.length}/${total} thành viên`);

          // ✅ Bước 1: getGroupMembersInfo để lấy globalId chính xác
          for (let i = 0; i < members.length; i += 50) {
            const chunk = members.slice(i, i + 50);
            try {
              const memInfo  = await api.getGroupMembersInfo(chunk.map(m => m.userId));
              const memProfs = memInfo?.profiles || {};
              chunk.forEach(m => {
                const mp = memProfs[m.userId] || memProfs[String(m.userId)];
                if (mp?.globalId) {
                  m.globalId = String(mp.globalId).trim();
                  m.name     = mp.displayName || mp.zaloName || m.name;
                  m.avatar   = normalizeAvatar(mp.avatar) || m.avatar;
                }
              });
            } catch (_) {}
          }

          // ✅ Bước 2: getUserInfo để lấy phone, gender, dob + fallback globalId
          for (let i = 0; i < members.length; i += 50) {
            const chunk = members.slice(i, i + 50);
            try {
              const resInfo   = await api.getUserInfo(chunk.map(m => m.userId));
              const changed   = resInfo?.changed_profiles   || {};
              const unchanged = resInfo?.unchanged_profiles || {};
              const profiles  = { ...unchanged, ...changed };
              if (i === 0) console.log("[get:group-members] getUserInfo keys sample:", Object.keys(profiles).slice(0, 2));
              chunk.forEach(m => {
                const info = profiles[m.userId] || profiles[String(m.userId)];
                if (info) {
                  m.name   = info.displayName || info.zaloName || info.username || m.name;
                  m.avatar = normalizeAvatar(info.avatar) || m.avatar;
                  m.phone  = info.phoneNumber || m.phone || "";
                  m.gender = parseGender(info.gender);
                  m.dob    = parseDob(info.sdob, info.dob);
                  // chỉ fallback nếu chưa có từ getGroupMembersInfo
                  if (!m.globalId || m.globalId === m.userId) {
                    m.globalId = String(info.globalId || "").trim() || m.userId;
                  }
                }
              });
            } catch (err) {
              console.warn(`[get:group-members] getUserInfo lỗi batch ${i}:`, err.message);
            }
          }

        } catch (err) {
          const errInfo = classifyError(err, accountId, accName);
          console.error("[get:group-members] getGroupLinkInfo lỗi:", errInfo.message);
          return socket.emit("group-members:error", { accountId, accountName: accName, errorType: errInfo.type, message: errInfo.message });
        }

      } else if (groupId) {
        console.log(`[get:group-members] Dùng getGroupInfo, groupId=${groupId}`);
        let res;
        try {
          res = await api.getGroupInfo([groupId]);
        } catch (err) {
          const errInfo = classifyError(err, accountId, accName);
          return socket.emit("group-members:error", { accountId, accountName: accName, errorType: errInfo.type, message: errInfo.message });
        }
        const group = res?.gridInfoMap?.[groupId];
        if (!group) {
          return socket.emit("group-members:error", {
            accountId, accountName: accName, errorType: "notfound",
            message: "Không tìm thấy nhóm. Tài khoản có thể không trong nhóm này.",
          });
        }
        const creatorId = String(group.creatorId || "");
        const adminIds  = new Set((group.adminIds || []).map(String));
        members = (group.memVerList || []).map((item, idx) => {
          const userId = item.split("_")[0];
          let role = "Thành viên";
          if (userId === creatorId)      role = "Trưởng nhóm";
          else if (adminIds.has(userId)) role = "Phó nhóm";
          return { stt: idx + 1, userId, globalId: userId, name: userId, avatar: "", gender: "", dob: "", phone: "", role };
        });

        // ✅ Bước 1: getGroupMembersInfo
        for (let i = 0; i < members.length; i += 50) {
          const chunk = members.slice(i, i + 50);
          try {
            const memInfo  = await api.getGroupMembersInfo(chunk.map(m => m.userId));
            const memProfs = memInfo?.profiles || {};
            chunk.forEach(m => {
              const mp = memProfs[m.userId] || memProfs[String(m.userId)];
              if (mp?.globalId) {
                m.globalId = String(mp.globalId).trim();
                m.name     = mp.displayName || mp.zaloName || m.name;
                m.avatar   = normalizeAvatar(mp.avatar) || m.avatar;
              }
            });
          } catch (_) {}
        }

        // ✅ Bước 2: getUserInfo
        for (let i = 0; i < members.length; i += 50) {
          const chunk = members.slice(i, i + 50);
          try {
            const resInfo   = await api.getUserInfo(chunk.map(m => m.userId));
            const changed   = resInfo?.changed_profiles   || {};
            const unchanged = resInfo?.unchanged_profiles || {};
            const profiles  = { ...unchanged, ...changed };
            if (i === 0) console.log("[get:group-members] getUserInfo keys sample:", Object.keys(profiles).slice(0, 2));
            chunk.forEach(m => {
              const info = profiles[m.userId] || profiles[String(m.userId)];
              if (info) {
                m.name   = info.displayName || info.zaloName || info.username || m.userId;
                m.avatar = normalizeAvatar(info.avatar);
                m.phone  = info.phoneNumber || "";
                m.gender = parseGender(info.gender);
                m.dob    = parseDob(info.sdob, info.dob);
                if (!m.globalId || m.globalId === m.userId) {
                  m.globalId = String(info.globalId || "").trim() || m.userId;
                }
              }
            });
          } catch (err) {
            console.warn(`[get:group-members] getUserInfo lỗi batch ${i}:`, err.message);
            chunk.forEach(m => { if (!m.name || m.name === m.userId) m.name = m.userId; });
          }
        }
        console.log(`[get:group-members] getGroupInfo → ${members.length} thành viên`);

      } else {
        return socket.emit("group-members:error", {
          accountId, accountName: accName, errorType: "validation", message: "Thiếu groupLink hoặc groupId.",
        });
      }

      if (skipLeader) members = members.filter(m => m.role === "Thành viên");
      console.log(`[get:group-members] ✅ Emit ${members.length} thành viên`);
      socket.emit("group-members:list", members);

    } catch (err) {
      const errInfo = classifyError(err, accountId, accName);
      console.error("[get:group-members] ❌", errInfo.message);
      socket.emit("group-members:error", { accountId, accountName: accName, errorType: errInfo.type, message: errInfo.message });
    }
  });

  socket.on("msg:send-by-phone", async (payload) => {
    const { accountIds, phones, doAddFriend, doSendMessage, doSendImage, friendMsg, messageText, imageSources, delayMin, delayMax, uid, groupLink } = payload;
    if (uid)       socket._uid       = uid;
    if (groupLink) socket._groupLink = groupLink;
    if (!phones?.length) return socket.emit("msg:done", { total: 0, successCount: 0, failCount: 0 });
    if (!accountIds?.length) return socket.emit("msg:error", { message: "Chưa chọn tài khoản.", errorType: "validation" });
    await runSendLoop(socket, { label: "send-by-phone", accountIds, targets: phones, doAddFriend: !!doAddFriend, doSendMessage: !!doSendMessage, doSendImage: !!doSendImage, friendMsg, messageText, imageSources, delayMin, delayMax, skipFriendError: false });
  });

  socket.on("msg:send-by-friends", async (payload) => {
    const { accountIds, members, friendIds, doSendMessage, doSendImage, friendMsg, messageText, imageSources, delayMin, delayMax, uid, groupLink } = payload;
    if (uid)       socket._uid       = uid;
    if (groupLink) socket._groupLink = groupLink;
    const targets = members?.length ? members : (friendIds || []);
    if (!targets.length) return socket.emit("msg:done", { total: 0, successCount: 0, failCount: 0 });
    if (!accountIds?.length) return socket.emit("msg:error", { message: "Chưa chọn tài khoản.", errorType: "validation" });
    await runSendLoop(socket, { label: "send-by-friends", accountIds, targets, doAddFriend: false, doSendMessage: !!doSendMessage, doSendImage: !!doSendImage, friendMsg, messageText, imageSources, delayMin, delayMax, skipFriendError: false });
  });

  socket.on("msg:send-by-group", async (payload) => {
    const { accountIds, members, memberIds, doAddFriend, doSendMessage, doSendImage, friendMsg, messageText, imageSources, delayMin, delayMax, uid, groupLink } = payload;
    if (uid)       socket._uid       = uid;
    if (groupLink) socket._groupLink = groupLink;
    const targets = members?.length ? members : (memberIds || []);
    if (!targets.length) return socket.emit("msg:done", { total: 0, successCount: 0, failCount: 0 });
    if (!accountIds?.length) return socket.emit("msg:error", { message: "Chưa chọn tài khoản.", errorType: "validation" });
    await runSendLoop(socket, { label: "send-by-group", accountIds, targets, doAddFriend: !!doAddFriend, doSendMessage: !!doSendMessage, doSendImage: !!doSendImage, friendMsg, messageText, imageSources, delayMin, delayMax, skipFriendError: true });
  });

  socket.on("batch:start", async (payload) => {
    const { accountIds, members, doAddFriend, doSendMessage, doSendImage, friendMsg, messageText, imageSources, delayMin, delayMax, interval2Loop, maxLoops, uid, groupLink } = payload;
    if (uid)       socket._uid       = uid;
    if (groupLink) socket._groupLink = groupLink;

    if (zaloManager._batchStopping) {
      console.log("[batch:start] ⏳ Đang dừng batch cũ, chờ xong...");
      await zaloManager.waitBatchStopped();
      console.log("[batch:start] ✅ Batch cũ đã dừng, bắt đầu chạy mới.");
    } else if (zaloManager._batchRunning) {
      console.warn("[batch:start] ⚠️ Batch đang chạy, từ chối.");
      return socket.emit("batch:error", { message: "Batch đang chạy. Vui lòng dừng trước khi chạy lại." });
    }

    const result = await zaloManager.runBatchAction({
      accountIds, members,
      doAddFriend:   !!doAddFriend,
      doSendMessage: !!doSendMessage,
      doSendImage:   !!doSendImage,
      friendMsg, messageText, imageSources,
      delayMin, delayMax, interval2Loop, maxLoops,
    });

    if (!result.success && result.error) {
      socket.emit("batch:error", { message: result.error });
    }
  });

  socket.on("invite:send", async (payload) => {
    const { accountIds = [], friends = [], groupIds = [], delayMin = 3, delayMax = 8, uid, groupLink: payloadGroupLink } = payload;
    if (uid)              socket._uid       = uid;
    if (payloadGroupLink) socket._groupLink = payloadGroupLink;

    if (!friends.length)  return socket.emit("invite:done", { total: 0, successCount: 0, failCount: 0 });
    if (!groupIds.length) return socket.emit("invite:error", { message: "Chưa chọn nhóm đích.", errorType: "validation" });
    if (!accountIds.length) return socket.emit("invite:error", { message: "Chưa chọn tài khoản.", errorType: "validation" });

    const total = friends.length;
    const delay_min = delayMin ?? 3;
    const delay_max = delayMax ?? 8;
    let done = 0, successCount = 0, failCount = 0;
    socket._stopInvite = false;

    const currentUid       = socket._uid;
    const currentGroupLink = socket._groupLink;

    for (const friend of friends) {
      if (socket._stopInvite || !socket.connected) break;

      const userId   = friend.globalId || friend.userId || friend.uid || "";
      const userName = friend.name || userId;
      const accId    = accountIds[done % accountIds.length];
      const api      = zaloManager.getApi(accId);
      const accInfo  = zaloManager.getAccounts().find(a => a.accountId === accId);
      const accName  = accInfo?.name || accId;

      if (!api) {
        failCount++;
        socket.emit("invite:progress", { done: ++done, total, userId, name: userName, success: false, error: `Tài khoản "${accName}" chưa đăng nhập hoặc không hợp lệ.`, errorType: "auth", accountId: accId, accountName: accName, groupResults: [] });
        continue;
      }

      try {
        const result       = await api.inviteUserToGroups(userId, groupIds);
        const groupResults = parseInviteResult(result, groupIds);
        const anySuccess   = groupResults.some(r => r.success);
        const allSuccess   = groupResults.every(r => r.success);
        if (anySuccess) successCount++; else failCount++;

        if (anySuccess && currentGroupLink) {
          const badges = groupResults.filter(r => r.success).map(r => ({ action: "invite", label: `📨 Mời vào ${r.groupId}`, success: true }));
          saveSentAdmin(currentUid, currentGroupLink, userId, badges, accName);
        }

        socket.emit("invite:progress", { done: ++done, total, userId, name: userName, success: allSuccess, partial: anySuccess && !allSuccess, accountId: accId, accountName: accName, groupResults });
      } catch (err) {
        failCount++;
        const errInfo = classifyError(err, accId, accName);
        socket.emit("invite:progress", { done: ++done, total, userId, name: userName, success: false, partial: false, error: errInfo.message, errorType: errInfo.type, accountId: accId, accountName: accName, groupResults: [] });
        if (errInfo.type === "auth") socket.emit("account:needLogin", { accountId: accId, accountName: accName, message: errInfo.message });
        if (errInfo.type === "ratelimit") { socket.emit("invite:error", { message: errInfo.message, errorType: "ratelimit", accountId: accId, accountName: accName }); socket._stopInvite = true; break; }
      }

      if (!socket._stopInvite && socket.connected) await sleep(random(delay_min, delay_max) * 1000);
    }

    socket.emit("invite:done", { total, successCount, failCount });
  });

  socket.on("invite:add-stranger", async (payload) => {
    const { accountIds = [], users = [], groupIds = [], delayMin = 3, delayMax = 8, uid, groupLink: payloadGroupLink } = payload;
    if (uid)              socket._uid       = uid;
    if (payloadGroupLink) socket._groupLink = payloadGroupLink;

    if (!users.length)    return socket.emit("invite:done", { total: 0, successCount: 0, failCount: 0 });
    if (!groupIds.length) return socket.emit("invite:error", { message: "Chưa chọn nhóm đích.", errorType: "validation" });
    if (!accountIds.length) return socket.emit("invite:error", { message: "Chưa chọn tài khoản.", errorType: "validation" });

    const total = users.length;
    const delay_min = delayMin ?? 3;
    const delay_max = delayMax ?? 8;
    let done = 0, successCount = 0, failCount = 0;
    socket._stopAddStranger = false;

    const currentUid       = socket._uid;
    const currentGroupLink = socket._groupLink;

    for (const user of users) {
      if (socket._stopAddStranger || !socket.connected) break;

      const userId   = typeof user === "string" ? user : (user.globalId || user.userId || user.uid || "");
      const userName = typeof user === "object"  ? (user.name || userId) : userId;
      const accId    = accountIds[done % accountIds.length];
      const api      = zaloManager.getApi(accId);
      const accInfo  = zaloManager.getAccounts().find(a => a.accountId === accId);
      const accName  = accInfo?.name || accId;

      if (!userId) {
        failCount++;
        socket.emit("invite:progress", { done: ++done, total, userId, name: userName, success: false, error: "userId không hợp lệ.", errorType: "validation", accountId: accId, accountName: accName, groupResults: [] });
        continue;
      }

      if (!api) {
        failCount++;
        socket.emit("invite:progress", { done: ++done, total, userId, name: userName, success: false, error: `Tài khoản "${accName}" chưa đăng nhập hoặc không hợp lệ.`, errorType: "auth", accountId: accId, accountName: accName, groupResults: [] });
        continue;
      }

      const groupResults = [];
      let anySuccess = false;

      for (const groupId of groupIds) {
        try {
          const result = await api.addUserToGroup(userId, groupId);
          const parsed = parseAddUserResult(result, userId, groupId);
          groupResults.push(parsed);
          if (parsed.success) anySuccess = true;
        } catch (err) {
          const errInfo = classifyError(err, accId, accName);
          groupResults.push({ groupId, userId, success: false, errorCode: -1, message: errInfo.message });
          if (errInfo.type === "auth") { socket.emit("account:needLogin", { accountId: accId, accountName: accName, message: errInfo.message }); socket._stopAddStranger = true; break; }
          if (errInfo.type === "ratelimit") { socket.emit("invite:error", { message: errInfo.message, errorType: "ratelimit", accountId: accId, accountName: accName }); socket._stopAddStranger = true; break; }
        }
      }

      const allSuccess = groupResults.length > 0 && groupResults.every(r => r.success);
      if (anySuccess) successCount++; else failCount++;

      if (anySuccess && currentGroupLink) {
        const badges = groupResults.filter(r => r.success).map(r => ({ action: "addStranger", label: `➕ Thêm vào ${r.groupId}`, success: true }));
        saveSentAdmin(currentUid, currentGroupLink, userId, badges, accName);
      }

      socket.emit("invite:progress", { done: ++done, total, userId, name: userName, success: allSuccess, partial: anySuccess && !allSuccess, accountId: accId, accountName: accName, groupResults });

      if (socket._stopAddStranger) break;
      if (done < total && socket.connected) await sleep(random(delay_min, delay_max) * 1000);
    }

    socket.emit("invite:done", { total, successCount, failCount });
  });

  socket.on("invite:add-stranger:stop", () => { socket._stopAddStranger = true; });
  socket.on("invite:stop", () => { socket._stopInvite = true; });
  socket.on("msg:stop",    () => { socket._stopMsg    = true; });

  socket.on("batch:stop", () => {
    zaloManager.stopBatch();
    socket._stopMsg         = true;
    socket._stopInvite      = true;
    socket._stopAddStranger = true;
  });

  socket.on("disconnect", () => {
    socket._stopMsg         = true;
    socket._stopInvite      = true;
    socket._stopAddStranger = true;
    zaloManager.stopBatch();
    console.log("Client disconnected:", socket.id);
  });
});

app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ success: false, error: err.message });
});

const PORT = process.env.PORT || 5000;
httpServer.listen(PORT, () => console.log(`🚀 Server running on http://localhost:${PORT}`));

export { io, zaloManager };