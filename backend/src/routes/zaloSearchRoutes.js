import { Router } from "express";
import axios from "axios";
import * as cheerio from "cheerio";

export const zaloSearchRoutes = Router();

const ZALO_GROUP_RE = /(?:https?:\/\/)?(?:www\.)?zalo\.me\/g\/[a-zA-Z0-9]+/gi;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function normalizeGroupLink(value = "") {
  const raw = String(value || "").trim().toLowerCase();
  if (!raw) return "";
  const match = raw.match(ZALO_GROUP_RE);
  if (!match) return "";
  const link = match[0].replace(/^http:\/\//, "https://").replace(/^www\./, "");
  return link.startsWith("http") ? link : `https://${link}`;
}

function decodeGoogleUrl(raw = "") {
  try {
    const url = new URL(raw, "https://www.google.com");
    const nested = url.searchParams.get("q") || url.searchParams.get("url");
    return nested || raw;
  } catch {
    return raw;
  }
}

function splitLines(value = "") {
  if (Array.isArray(value)) {
    return value.flatMap((item) => splitLines(item)).filter(Boolean);
  }

  return String(value || "")
    .split(/\r?\n|;/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function buildQuery({ keyword, keyword2, platform, sourceMode }) {
  const parts = [];
  const mode = String(sourceMode || "").toUpperCase();
  const site = mode === "FACEBOOK" ? "site:facebook.com" : platform;

  if (site) parts.push(site);
  parts.push('"zalo.me/g"');

  for (const item of [keyword, keyword2]) {
    const text = String(item || "").trim();
    if (text) parts.push(`"${text}"`);
  }

  return parts.join(" ");
}

function extractLinksFromHtml(html, kw = "") {
  const $ = cheerio.load(html);
  const rows = new Map();

  const addLink = (link, meta = {}) => {
    const normalized = normalizeGroupLink(link);
    if (!normalized || rows.has(normalized)) return;
    rows.set(normalized, {
      link: normalized,
      title: meta.title || "",
      snippet: meta.snippet || "",
      source: meta.source || "",
      kw,
    });
  };

  for (const match of String(html || "").matchAll(ZALO_GROUP_RE)) {
    addLink(match[0], { kw });
  }

  $("a[href]").each((_, el) => {
    const href = decodeGoogleUrl($(el).attr("href") || "");
    const text = $(el).text().replace(/\s+/g, " ").trim();
    addLink(href, { title: text, source: href, kw });
  });

  $("div.g, div[data-sokoban-container]").each((_, el) => {
    const block = $(el);
    const href = decodeGoogleUrl(block.find("a[href]").first().attr("href") || "");
    const text = `${href} ${block.text()}`;
    const matches = text.match(ZALO_GROUP_RE) || [];
    const title = block.find("h3").first().text().replace(/\s+/g, " ").trim();
    const snippet = block.text().replace(/\s+/g, " ").trim().slice(0, 260);
    matches.forEach((link) => addLink(link, { title, snippet, source: href, kw }));
  });

  return [...rows.values()];
}

function normalizeGroupInfo(info = {}, link = "") {
  const data = info.data && typeof info.data === "object" ? info.data : info;
  const groupId = data.groupId || data.id || data.grid || "";
  const name = data.name || data.groupName || data.title || "Nhóm Zalo";
  const totalMember =
    data.totalMember ??
    data.numMember ??
    data.totalMem ??
    data.memberCount ??
    data.memVerList?.length ??
    data.currentMems?.length ??
    0;

  return {
    groupName: String(name || ""),
    totalMember: Number(totalMember) || 0,
    groupId: String(groupId || ""),
    avatar: data.avt || data.avatar || "",
    link,
  };
}

async function enrichWithZaloApi(zaloManager, accountId, rows) {
  if (!accountId) return rows;

  const api = zaloManager.getApi(accountId);
  if (!api) {
    return rows.map((row) => ({
      ...row,
      valid: false,
      error: "Tài khoản chưa đăng nhập hoặc đã hết phiên.",
    }));
  }

  const enriched = [];
  for (const row of rows) {
    try {
      const info = await api.getGroupLinkInfo({
        link: row.link,
        avatar_size: 120,
        memberPage: 1,
      });
      enriched.push({
        ...row,
        ...normalizeGroupInfo(info, row.link),
        valid: true,
        error: "",
      });
    } catch (err) {
      enriched.push({
        ...row,
        groupName: "",
        totalMember: 0,
        groupId: "",
        avatar: "",
        valid: false,
        error: err?.message || "Không lấy được thông tin nhóm.",
      });
    }
  }

  return enriched;
}

zaloSearchRoutes.post("/scrape", async (req, res) => {
  const zaloManager = req.app.get("zaloManager");
  const {
    keyword = "",
    keywords = null,
    keyword2 = "",
    platform = "site:facebook.com",
    sourceMode = "GOOGLE",
    pages = 3,
    startPage = 0,
    delayMs = 2000,
    maxLink = 50,
    filterDuplicate = true,
    accountId = "",
  } = req.body || {};

  const keywordList = splitLines(keywords?.length ? keywords : keyword);

  if (!keywordList.length) {
    return res.status(400).json({ success: false, error: "Thiếu từ khóa tìm kiếm." });
  }

  const totalPages = Math.max(1, Math.min(Number(pages) || 1, 10));
  const offsetPage = Math.max(0, Number(startPage) || 0);
  const waitMs = Math.max(0, Math.min(Number(delayMs) || 0, 15000));
  const limit = Math.max(1, Math.min(Number(maxLink) || 50, 1000));
  const errors = [];
  const found = new Map();
  const queries = [];
  let blocked = false;

  for (const kw of keywordList) {
    if (found.size >= limit || blocked) break;

    const query = buildQuery({ keyword: kw, keyword2, platform, sourceMode });
    queries.push(query);

    for (let page = 0; page < totalPages; page++) {
      if (found.size >= limit || blocked) break;

      const start = (offsetPage + page) * 10;
      const url = `https://www.google.com/search?q=${encodeURIComponent(query)}&start=${start}`;

      try {
        const { data: html } = await axios.get(url, {
          timeout: 20000,
          headers: {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
            "Accept-Language": "vi,en-US;q=0.9,en;q=0.8",
          },
        });

        if (String(html).includes("/sorry/") || String(html).includes("g-recaptcha")) {
          blocked = true;
          errors.push(`Google blocked captcha on page ${offsetPage + page + 1}, keyword "${kw}".`);
          break;
        }

        const rows = extractLinksFromHtml(html, kw);
        rows.forEach((row) => {
          const key = filterDuplicate ? row.link : `${row.link}:${found.size}`;
          if (found.size < limit && !found.has(key)) found.set(key, row);
        });
      } catch (err) {
        errors.push(`Keyword "${kw}", page ${offsetPage + page + 1}: ${err.message}`);
      }

      if (page < totalPages - 1 && waitMs > 0) await sleep(waitMs);
    }

    if (waitMs > 0 && found.size < limit && !blocked) {
      await sleep(Math.min(waitMs, 3000));
    }
  }

  const links = await enrichWithZaloApi(zaloManager, accountId, [...found.values()].slice(0, limit));

  res.json({
    success: true,
    query: queries.join("\n"),
    queries,
    blocked,
    total: links.length,
    links,
    errors,
  });
});
