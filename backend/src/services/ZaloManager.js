import { Zalo } from "zca-js";

import { v4 as uuidv4 } from "uuid";

import sharp from "sharp";

import fs from "fs";

import path from "path";
import crypto from "node:crypto";

import { fileURLToPath } from "url";

import { ThreadType } from "zca-js";

import { saveChatMessage } from "./ChatMemoryStore.js";

// ThĂªm vĂ o Ä‘áº§u file, sau cĂ¡c import khĂ¡c

import { adminDb } from "../firebaseAdmin.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const rootDir   = path.resolve(__dirname, "../../");



const ACCOUNTS_FILE = path.resolve(__dirname, "../../accounts_saved.json");



function imageSourceToAttachment(src, meta = {}, size = 0, index = 0) {

  const value = String(src?.value || "");

  const previewUrl = src?.previewUrl || (src?.type === "url" ? value : `/uploads/${path.basename(value)}`);



  return {

    type: "image",

    url: previewUrl,

    previewUrl,

    name: src?.originalName || path.basename(value) || `image_${index + 1}.jpg`,

    width: meta.width || 800,

    height: meta.height || 800,

    size,

    index: index + 1,

  };

}



function getRecipientKey(member = {}) {
  return [

    ["userId", member.userId],
    ["globalId", member.globalId],
    ["uid", member.uid],
    ["phone", member.phone],
  ]

    .map(([field, value]) => {

      const key = String(value || "").trim();

      return key && key !== "0" ? `${field}:${key}` : "";

    })
    .find(Boolean) || "";
}



function dedupeRecipients(members = []) {

  const seen = new Set();



  return members.filter((member) => {

    const key = getRecipientKey(member);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;

  });

}



function normalizeAvatar(av = "") {

  if (!av) return "";

  return String(av).startsWith("//") ? `https:${av}` : String(av);

}



function parseGender(gender) {

  if (gender === 0 || gender === "0") return "Nam";

  if (gender === 1 || gender === "1") return "Nữ";

  if (gender === 2 || gender === "2") return "Nữ";

  return "";

}



function parseDob(sdob, dob) {

  if (sdob && typeof sdob === "string" && sdob.trim()) return sdob.trim();

  if (dob && Number(dob) > 0) {

    const value = Number(dob);

    const d = new Date(value < 1e12 ? value * 1000 : value);

    return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;

  }

  return "";

}



function normalizeGroupMemberId(value) {

  if (value && typeof value === "object") {

    value = value.id || value.userId || value.uid || value.memberId || value.globalId || "";

  }

  return String(value || "").split(/[_:]/)[0].trim();

}



function toList(value) {

  if (!value) return [];

  if (Array.isArray(value)) return value;

  if (typeof value === "object") return Object.entries(value).map(([key, item]) => {

    if (item && typeof item === "object") return { id: key, ...item };

    return key;

  });

  return [value];

}

function unwrapZaloData(value) {
  let current = value;
  for (let i = 0; i < 3; i++) {
    if (!current || typeof current !== "object" || Array.isArray(current)) break;
    if (current.data && typeof current.data === "object" && !Array.isArray(current.data)) {
      current = current.data;
      continue;
    }
    break;
  }
  return current;
}

function findGroupIdFromLinkInfo(info = {}) {
  const seen = new Set();
  const queue = [
    info,
    info?.data,
    info?.groupInfo,
    info?.group,
    info?.info,
    info?.linkInfo,
    info?.data?.groupInfo,
    info?.data?.group,
    info?.data?.info,
    info?.data?.linkInfo,
  ].filter(Boolean);

  while (queue.length) {
    const item = queue.shift();
    if (!item || typeof item !== "object" || seen.has(item)) continue;
    seen.add(item);

    const id = String(item.groupId || item.grid || item.gridId || item.id || "").trim();
    if (id) return id;

    for (const key of ["data", "groupInfo", "group", "info", "linkInfo", "groupLinkInfo"]) {
      if (item[key] && typeof item[key] === "object") queue.push(item[key]);
    }
  }

  return "";
}

function findGroupInfoFromGetMg(root = {}, groupId = "") {
  const dataRoot = unwrapZaloData(root) || root;
  const id = String(groupId || "").trim();
  if (!dataRoot || typeof dataRoot !== "object") return null;

  const direct =
    dataRoot?.[id] ||
    dataRoot?.grids?.[id] ||
    dataRoot?.gridInfoMap?.[id] ||
    dataRoot?.groups?.[id] ||
    dataRoot?.data?.[id] ||
    dataRoot?.data?.grids?.[id] ||
    dataRoot?.data?.gridInfoMap?.[id] ||
    dataRoot?.data?.groups?.[id] ||
    null;

  if (direct) return direct;

  const containers = [dataRoot, dataRoot.grids, dataRoot.gridInfoMap, dataRoot.groups, dataRoot.data].filter(
    (item) => item && typeof item === "object"
  );

  for (const container of containers) {
    for (const [key, value] of Object.entries(container)) {
      if (String(key) === id && value && typeof value === "object") return value;
      if (
        value &&
        typeof value === "object" &&
        String(value.groupId || value.grid || value.id || "") === id
      ) {
        return value;
      }
    }
  }

  return null;
}

function getProfileContainer(data = {}) {
  const root = unwrapZaloData(data) || data;
  return (
    root?.profiles ||
    root?.profile ||
    root?.changed_profiles ||
    data?.profiles ||
    data?.data?.profiles ||
    data?.profile ||
    data?.data?.profile ||
    data?.changed_profiles ||
    data?.data?.changed_profiles ||
    {}
  );
}



function collectGroupMemberIds(group = {}, { includePreview = false } = {}) {
    const ids = [];

    // Ưu tiên memVerList trước
    const sources = [
        group.memVerList,      // ← Quan trọng nhất cho nhóm kín
        group.memberIds,
        group.members,
        group.currentMems,
        group.member_ids,
        group.mem_ver_list,
        group.membersId,
        group.membersIds,
    ];

    if (includePreview) {
        sources.push(group.currentMems, group.members, group.mems);
    }

    sources.forEach((source) => {
        toList(source).forEach((item) => {
            const id = normalizeGroupMemberId(item);
            if (id) ids.push(id);
        });
    });

    return [...new Set(ids)];
}



function getGroupJoinLink(group = {}) {

  return normalizeGroupLinkCandidate(

    group.linkJoin ||

    group.groupLink ||

    group.link ||

    group.joinLink ||

    group.url ||

    ""

  );

}



function getProfileMap(result = {}) {

  const profiles =

    result?.profiles ||

    result?.data?.profiles ||

    result?.changed_profiles ||

    result?.data?.changed_profiles ||

    result?.profile ||

    result?.data?.profile ||

    {};



  if (Array.isArray(profiles)) {

    return profiles.reduce((map, profile) => {

      const id = normalizeGroupMemberId(profile?.id || profile?.userId || profile?.uid || profile?.globalId);

      if (id) map[id] = profile;

      return map;

    }, {});

  }



  return profiles || {};

}



function getProfileByMemberId(profiles = {}, memberId = "") {

  const id = String(memberId || "");

  return profiles[id] || profiles[`${id}_0`] || profiles[id.split("_")[0]] || null;

}



function applyProfileToMember(member, info = {}) {

  if (!member || !info) return member;

  member.globalId = String(info.globalId || info.uid || info.id || info.userId || member.globalId || member.userId);

  member.name = info.displayName || info.zaloName || info.dName || info.username || member.name || member.userId;

  member.avatar = normalizeAvatar(info.avatar || info.avt || info.fullAvt) || member.avatar;

  member.phone = info.phoneNumber || info.phone || member.phone || "";

  member.gender = parseGender(info.gender) || member.gender;

  member.dob = parseDob(info.sdob, info.dob) || member.dob;

  return member;

}



function isZaloGroupLink(value = "") {

  return /^(https?:\/\/)?zalo\.me\/g\//i.test(String(value).trim());

}

function isLikelyZaloGroupInviteCode(value = "") {

  const s = String(value || "").trim();

  if (!s || s.includes("/") || s.includes(".")) return false;

  if (/^g\d+$/i.test(s)) return false;

  return /^[A-Za-z0-9_-]{6,32}$/.test(s) && /[A-Za-z]/.test(s);

}



function normalizeGroupLinkInput(value = "") {

  const s = String(value || "").trim();

  if (!s) return "";

  if (s.startsWith("https://zalo.me/g/")) return s;

  if (s.startsWith("http://zalo.me/g/")) return s.replace("http://", "https://");

  if (s.startsWith("zalo.me/g/")) return `https://${s}`;

  return "";

}



function normalizeGroupLinkCandidate(value = "") {

  const s = String(value || "").trim();

  if (!s) return "";

  const full = normalizeGroupLinkInput(s);

  if (full) return full;

  if (/^[A-Za-z0-9_-]+$/.test(s)) return `https://zalo.me/g/${s}`;

  return "";

}



function getGroupLinkCode(value = "") {

  const link = normalizeGroupLinkCandidate(value);

  return link ? link.split("/").filter(Boolean).pop() : "";

}



function formatGroupMember(rawMember, idx, creatorId = "", adminIds = new Set()) {

  const memberId = normalizeGroupMemberId(

    rawMember?.id ||

    rawMember?.userId ||

    rawMember?.uid ||

    rawMember?.memberId ||

    rawMember?.globalId ||

    rawMember

  );



  if (!memberId) return null;



  let role = "Thành viên";

  if (memberId === String(creatorId || "")) role = "Trưởng nhóm";

  else if (adminIds.has(memberId) || adminIds.has(`${memberId}_0`)) role = "Phó nhóm";



  const m = rawMember && typeof rawMember === "object" ? rawMember : {};



  return {

    stt: idx + 1,

    userId: memberId,

    globalId: String(m.globalId || m.uid || m.id || m.userId || memberId),

    name: m.dName || m.displayName || m.zaloName || m.username || memberId,

    gender: parseGender(m.gender),

    dob: parseDob(m.sdob, m.dob),

    phone: m.phoneNumber || m.phone || "",

    role,

    avatar: normalizeAvatar(m.avatar || m.avt || m.fullAvt),

    status: "",

    selected: false,

  };

}



function parseMessageContent(content) {

  if (typeof content !== "string") return content || {};

  const trimmed = content.trim();

  if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) return {};

  try {

    return JSON.parse(trimmed);

  } catch {

    return {};

  }

}



function getPeerThreadId(event = {}, raw = {}) {

  if (event.threadId) return String(event.threadId);

  const type = event.type === ThreadType.Group || event.type === "group" ? "group" : "user";



  if (type === "group") {

    return String(raw.grid || raw.idTo || raw.toId || "");

  }



  const isSelf = !!event.isSelf || raw.uidFrom === "0";

  if (isSelf) return String(raw.idTo || raw.toId || raw.userId || raw.globalId || "");

  return String(raw.uidFrom || raw.senderId || raw.userId || raw.globalId || "");

}



async function enrichStickerAttachment(api, raw = {}) {

  const content = parseMessageContent(raw.content || raw.data?.content);

  const stickerId = content.id || content.stickerId || content.sticker_id;

  const hasStickerUrl = content.stickerUrl || content.stickerWebpUrl || content.stickerSpriteUrl;



  if (!stickerId || hasStickerUrl || typeof api?.getStickersDetail !== "function") return raw;



  try {

    const details = await api.getStickersDetail(Number(stickerId));

    const sticker = Array.isArray(details) ? details[0] : details;

    if (!sticker) return raw;



    return {

      ...raw,

      attachments: [

        ...(Array.isArray(raw.attachments) ? raw.attachments : []),

        {

          type: "sticker",

          url: sticker.stickerWebpUrl || sticker.stickerUrl || sticker.stickerSpriteUrl || "",

          previewUrl: sticker.stickerUrl || sticker.stickerWebpUrl || "",

          name: sticker.text || "Sticker",

          stickerId: sticker.id || stickerId,

        },

      ],

    };

  } catch (err) {

    console.warn("[sticker-detail] Cannot load sticker detail:", err.message);

    return raw;

  }

}



function loadSavedAccounts() {
  try {
    if (fs.existsSync(ACCOUNTS_FILE)) {
      return JSON.parse(fs.readFileSync(ACCOUNTS_FILE, "utf-8"));

    }

  } catch (err) {

    console.error("[loadSavedAccounts] Lỗi đọc file:", err.message);

  }
  return [];
}

async function loadFirebaseAccounts() {
  if (!adminDb) return [];

  try {
    const snap = await adminDb.collectionGroup("accountSecrets").get();
    return snap.docs.map((doc) => {
      const data = doc.data() || {};
      const ownerUid = data.ownerUid || doc.ref.parent.parent?.id || "";
      return { accountId: doc.id, ownerUid, ...data };
    });
  } catch (err) {
    console.error("[loadFirebaseAccounts] Lỗi đọc Firebase:", err.message);
    return [];
  }
}

function buildPublicAccount(accountId, acc) {
  return {
    accountId,
    ...(acc.info || {}),
    status: acc.status || acc.info?.status || "Live",
    ownerUid: acc.ownerUid || "",
    updatedAt: new Date().toISOString(),
  };
}

function buildSecretAccount(accountId, acc) {
  return {
    accountId,
    ownerUid: acc.ownerUid || "",
    cookie: acc.cookie || "",
    imei: acc.imei || "",
    userAgent: acc.userAgent || "",
    info: acc.info || {},
    status: acc.status || acc.info?.status || "Live",
    updatedAt: new Date().toISOString(),
  };
}

function persistAccounts(accounts) {
  try {
    const data = [...accounts.entries()].map(([accountId, acc]) => ({
      accountId,
      ownerUid:  acc.ownerUid || "",
      cookie:    acc.cookie,
      imei:      acc.imei,
      userAgent: acc.userAgent,
      info:      acc.info,
      status:    acc.status,
    }));
    fs.writeFileSync(ACCOUNTS_FILE, JSON.stringify(data, null, 2), "utf-8");
  } catch (err) {
    console.error("[persistAccounts] Lỗi ghi file:", err.message);
  }
}

async function persistAccountToFirebase(accountId, acc) {
  if (!adminDb || !acc.ownerUid) return;

  try {
    const publicRef = adminDb.collection("users").doc(acc.ownerUid).collection("accounts").doc(accountId);
    const secretRef = adminDb.collection("users").doc(acc.ownerUid).collection("accountSecrets").doc(accountId);

    await Promise.all([
      publicRef.set(buildPublicAccount(accountId, acc), { merge: true }),
      secretRef.set(buildSecretAccount(accountId, acc), { merge: true }),
    ]);
  } catch (err) {
    console.error("[persistAccountToFirebase] Lỗi ghi Firebase:", err.message);
  }
}

async function deleteAccountFromFirebase(accountId, ownerUid) {
  if (!adminDb || !ownerUid) return;

  try {
    await Promise.all([
      adminDb.collection("users").doc(ownerUid).collection("accounts").doc(accountId).delete(),
      adminDb.collection("users").doc(ownerUid).collection("accountSecrets").doc(accountId).delete(),
    ]);
  } catch (err) {
    console.error("[deleteAccountFromFirebase] Lỗi xóa Firebase:", err.message);
  }
}

function buildCookieHeader(cookie) {
  if (!cookie) return "";
  if (typeof cookie === "string") return cookie;
  if (Array.isArray(cookie)) {
    return cookie
      .map((c) => {
        if (!c?.name) return "";
        return `${c.name}=${c.value ?? ""}`;
      })
      .filter(Boolean)
      .join("; ");
  }
  if (typeof cookie === "object") {
    return Object.entries(cookie).map(([name, value]) => `${name}=${value}`).join("; ");
  }
  return "";
}

function md5Hex(input) {
  return crypto.createHash("md5").update(input).digest("hex");
}

function splitEvenOdd(value = "") {
  const even = [];
  const odd = [];
  [...String(value || "")].forEach((char, index) => {
    (index % 2 === 0 ? even : odd).push(char);
  });
  return { even, odd };
}

function createZaloLoginEncKey(zcid, zcidExt) {
  const md5Parts = splitEvenOdd(md5Hex(Buffer.from(String(zcidExt || ""), "utf8")).toUpperCase());
  const zcidParts = splitEvenOdd(zcid || "");
  const key = [
    ...md5Parts.even.slice(0, 8),
    ...zcidParts.even.slice(0, 12),
    ...zcidParts.odd.reverse().slice(0, 12),
  ].join("");
  return Buffer.from(key.padEnd(32).slice(0, 32), "utf8");
}

function encodeZaloAesWithKey(data, key, { output = "base64" } = {}) {
  const cipher = crypto.createCipheriv(getAesCbcAlgorithm(key), key, Buffer.alloc(16));
  const encrypted = Buffer.concat([cipher.update(String(data || ""), "utf8"), cipher.final()]);
  return output === "hex" ? encrypted.toString("hex").toUpperCase() : encrypted.toString("base64");
}

function decodeZaloAesWithKey(data, key) {
  const decipher = crypto.createDecipheriv(getAesCbcAlgorithm(key), key, Buffer.alloc(16));
  return Buffer.concat([
    decipher.update(Buffer.from(decodeURIComponent(String(data || "")), "base64")),
    decipher.final(),
  ]).toString("utf8");
}

function encodeZaloAES(data, secretKey) {
  const key = Buffer.from(secretKey || "", "base64");
  if (!key.length) throw new Error("Thiếu zpw_enk để mã hóa request Zalo.");
  return encodeZaloAesWithKey(data, key);
}

function decodeZaloAES(data, secretKey) {
  const key = Buffer.from(secretKey || "", "base64");
  if (!key.length) throw new Error("Thiếu zpw_enk để giải mã response Zalo.");
  return decodeZaloAesWithKey(data, key);
}

function getAesCbcAlgorithm(key) {
  if (key.length === 16) return "aes-128-cbc";
  if (key.length === 24) return "aes-192-cbc";
  if (key.length === 32) return "aes-256-cbc";
  throw new Error(`zpw_enk không đúng độ dài AES (${key.length} bytes).`);
}

function hasUsableAesSessionKey(secretKey = "") {
  try {
    const key = Buffer.from(String(secretKey || ""), "base64");
    return key.length === 16 || key.length === 24 || key.length === 32;
  } catch {
    return false;
  }
}

function isZaloSessionKeyError(err) {
  const msg = String(err?.message || err || "").toLowerCase();
  return /zpw_(sek|enk)|secretkey|session|cookie|login|aes|encrypt|decrypt|mã hóa|giải mã/.test(msg);
}

function throwZaloError(payload = {}) {
  const code = payload.error_code ?? payload.errorCode ?? payload.code;
  const message = payload.error_message || payload.errorMessage || payload.message || `Zalo error ${code}`;
  const err = new Error(message);
  err.error_code = code;
  err.code = code;
  throw err;
}

function normalizeZaloDecodedPayload(payload) {
  if (!payload || typeof payload !== "object") return payload;
  if (payload.error_code && Number(payload.error_code) !== 0) {
    throwZaloError(payload);
  }
  return payload.data && typeof payload.data === "object" ? payload.data : payload;
}

async function resolveZaloResponse(response, secretKey) {
  const text = await response.text();
  if (!response.ok) throw new Error(`Zalo HTTP ${response.status}: ${text.slice(0, 200)}`);

  let json;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error(`Zalo trả response không phải JSON: ${text.slice(0, 200)}`);
  }

  if (json.error_code && Number(json.error_code) !== 0) {
    throwZaloError(json);
  }

  if (typeof json.data !== "string") return normalizeZaloDecodedPayload(json.data || json);

  const decodedText = decodeZaloAES(json.data, secretKey);
  if (!decodedText) return {};

  try {
    return normalizeZaloDecodedPayload(JSON.parse(decodedText));
  } catch {
    return decodedText;
  }
}

function makeDirectZaloClient(session = {}) {
  const { secretKey, cookieHeader, userAgent } = session;
  if (!secretKey) throw new Error("Thiếu zpw_enk. Vui lòng đăng nhập lại tài khoản Zalo.");
  if (!cookieHeader) throw new Error("Thiếu cookie phiên đăng nhập Zalo.");

  const headers = {
    Accept: "application/json, text/plain, */*",
    Origin: "https://chat.zalo.me",
    Referer: "https://chat.zalo.me/",
    Cookie: cookieHeader,
    "User-Agent": userAgent || "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  };

  const encryptParams = (params) => encodeZaloAES(JSON.stringify(params), secretKey);

  return {
    async get(baseUrl, params) {
      const url = new URL(baseUrl);
      url.searchParams.set("zpw_ver", "678");
      url.searchParams.set("zpw_type", "30");
      url.searchParams.set("params", encryptParams(params));
      const response = await fetch(url, { method: "GET", headers });
      return resolveZaloResponse(response, secretKey);
    },

    async post(baseUrl, params) {
      const body = new URLSearchParams({ params: encryptParams(params) }).toString();
      const response = await fetch(baseUrl, {
        method: "POST",
        headers: {
          ...headers,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body,
      });
      return resolveZaloResponse(response, secretKey);
    },
  };
}

async function refreshZaloDirectSessionKey(session = {}) {
  const cookieHeader = session.cookieHeader || "";
  const imei = session.imei || uuidv4();
  if (!cookieHeader) throw new Error("Thiếu cookie để lấy zpw_enk.");

  const ts = Date.now();
  const zcid = encodeZaloAesWithKey(
    `30,${imei},${ts}`,
    Buffer.from("3FC4F0D2AB50057BCE0D90D9187A22B1", "utf8"),
    { output: "hex" }
  );
  const zcidExt = crypto.randomBytes(5).toString("hex");
  const encKey = createZaloLoginEncKey(zcid, zcidExt);
  const paramsPayload = JSON.stringify({
    computer_name: "Web",
    imei,
    language: "vi",
    ts,
  });
  const encP = encodeZaloAesWithKey(paramsPayload, encKey);
  const apiParams = {
    zcid,
    zcid_ext: zcidExt,
    enc_ver: "v2",
    params: encP,
    type: "30",
    client_version: "678",
    nretry: "0",
  };
  const signBase = Object.keys(apiParams)
    .sort()
    .reduce((text, key) => text + apiParams[key], "zsecuregetlogininfo");
  const signkey = md5Hex(Buffer.from(signBase, "utf8"));

  const url = new URL("https://wpa.chat.zalo.me/api/login/getLoginInfo");
  Object.entries({ ...apiParams, signkey }).forEach(([key, value]) => url.searchParams.set(key, value));

  const response = await fetch(url, {
    method: "GET",
    headers: {
      Accept: "application/json, text/plain, */*",
      Origin: "https://chat.zalo.me",
      Referer: "https://chat.zalo.me/",
      Cookie: cookieHeader,
      "User-Agent": session.userAgent || "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    },
  });

  const text = await response.text();
  if (!response.ok) throw new Error(`getLoginInfo HTTP ${response.status}: ${text.slice(0, 200)}`);

  let json;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error(`getLoginInfo không trả JSON: ${text.slice(0, 200)}`);
  }

  if (String(json.error_code) !== "0") {
    throwZaloError(json);
  }

  const decodedText = decodeZaloAesWithKey(json.data || "", encKey);
  const decoded = JSON.parse(decodedText);
  const root = unwrapZaloData(decoded) || decoded;
  const secretKey = String(root?.zpw_enk || "").trim();
  if (!secretKey || !hasUsableAesSessionKey(secretKey)) {
    throw new Error("getLoginInfo không trả zpw_enk hợp lệ.");
  }

  return {
    ...session,
    secretKey,
    imei,
    uid: root?.uid || session.uid || "",
  };
}

function attachZaloSessionCapture(api) {
  if (!api?.custom) return null;

  const method = "__getDirectZaloSession";
  try {
    if (typeof api[method] !== "function") {
      api.custom(method, ({ ctx }) => ({
        secretKey: ctx?.secretKey || "",
        imei: ctx?.imei || "",
        userAgent: ctx?.userAgent || "",
        uid: ctx?.uid || "",
        cookieHeader: buildCookieHeader(ctx?.cookie),
      }));
    }
    return api[method]();
  } catch (err) {
    console.warn("[direct-zalo] Không capture được session:", err.message);
    return null;
  }
}

async function scanGroupMembersByPublicLinkDirect({ session, link }) {
  const normalizedLink = normalizeGroupLinkCandidate(link);
  if (!normalizedLink) throw new Error("Link nhóm không hợp lệ.");

  const client = makeDirectZaloClient(session);
  const imei = session.imei || "";

  const linkInfo = await client.get(
    "https://tt-group-wpa.chat.zalo.me/api/group/link/ginfo",
    { link: normalizedLink, mpage: 1 }
  );

  const linkRoot = unwrapZaloData(linkInfo) || linkInfo;
  const groupId = findGroupIdFromLinkInfo(linkInfo);
  if (!groupId) throw new Error("Không lấy được groupId từ link: " + normalizedLink);

  let groupName = linkRoot?.name || linkRoot?.groupName || "Nhóm Zalo";
  let creatorId = "";
  let adminIds = [];
  let totalMember = Number(linkRoot?.totalMember || linkRoot?.totalMem || linkRoot?.memberCount || 0);

  const memberIds = [];
  const addId = (value) => {
    const id = normalizeGroupMemberId(value);
    if (id && !memberIds.includes(id)) memberIds.push(id);
  };

  [
    linkRoot?.currentMems,
    linkRoot?.members,
    linkRoot?.mems,
    linkRoot?.memberList,
    linkRoot?.memberIds,
    linkRoot?.memVerList,
    linkRoot?.membersId,
    linkRoot?.membersIds,
  ].forEach((src) => toList(src).forEach(addId));

  for (let page = 1; page <= 200; page++) {
    const params = {
      grids: [groupId],
      avatar_size: 160,
      member_avatar_size: 160,
      mpage: page,
      mcount: 500,
      imei,
    };

    let root = null;
    let lastErr = null;
    try {
      const data = await client.post(
        "https://tt-group-wpa.chat.zalo.me/api/group/getmg?zpw_ver=678&zpw_type=30&nretry=0",
        params
      );
      root = data;
    } catch (err) {
      lastErr = err;
    }
    if (!root && lastErr) throw lastErr;

    const group = findGroupInfoFromGetMg(root, groupId);

    if (!group) break;

    if (page === 1) {
      groupName = group.name || group.groupName || groupName;
      creatorId = String(group.creatorId || creatorId || "");
      adminIds = Array.isArray(group.adminIds) ? group.adminIds.map(String) : adminIds;
      totalMember = Number(group.totalMember || group.totalMem || group.memberCount || totalMember || 0);
    }

    const before = memberIds.length;
    [
      group.members,
      group.memberIds,
      group.memVerList,
      group.currentMems,
      group.mems,
      group.memberList,
      group.membersId,
      group.membersIds,
    ].forEach((src) => toList(src).forEach(addId));

    const pageCount = memberIds.length - before;
    const sourceCount = [
      group.members,
      group.memberIds,
      group.memVerList,
      group.currentMems,
      group.mems,
      group.memberList,
      group.membersId,
      group.membersIds,
    ].reduce((count, src) => count + toList(src).length, 0);
    const hasMore = group.hasMoreMember === true || group.hasMoreMember === 1 || sourceCount >= 500 || pageCount >= 500;
    if (!hasMore) break;
  }

  const profiles = [];
  const chunks = [];
  for (let i = 0; i < memberIds.length; i += 50) {
    const chunk = memberIds
      .slice(i, i + 50)
      .map((id) => (String(id).includes("_") ? String(id) : `${id}_0`));

    chunks.push(chunk);
  }

  let chunkIndex = 0;
  const workers = Array.from({ length: Math.min(4, chunks.length) }, async () => {
    while (chunkIndex < chunks.length) {
      const current = chunks[chunkIndex++];
      const data = await client.post(
        "https://tt-profile-wpa.chat.zalo.me/api/social/group/members?zpw_ver=678&zpw_type=30&nretry=0",
        { friend_pversion_map: current }
      );

      const profileData = getProfileContainer(data);

      if (Array.isArray(profileData)) profiles.push(...profileData);
      else if (profileData && typeof profileData === "object") profiles.push(...Object.values(profileData));
    }
  });

  await Promise.all(workers);

  return {
    groupId,
    groupLink: normalizedLink,
    groupName,
    creatorId,
    adminIds,
    totalMember,
    memberIds,
    profiles,
  };
}

function attachFullGroupMembersApi(api) {
  if (!api?.custom) return;



  try {

    if (typeof api.getFullGroupMembers !== "function") {

    api.custom("getFullGroupMembers", async ({ utils, props }) => {

      const groupId = String(props?.groupId || "").trim();

      const offset = Math.max(0, Number(props?.offset) || 0);

      const count = Math.min(200, Math.max(1, Number(props?.count) || 200));



      if (!groupId) throw new Error("Missing groupId");



      const encryptedParams = utils.encodeAES(JSON.stringify({ groupId, offset, count }));

      if (!encryptedParams) throw new Error("Failed to encrypt getmembers params");



      const url = utils.makeURL("https://tt-group-wpa.zalo.me/api/group/getmembers", {

        zpw_ver: "678",

        zpw_type: "30",

        params: encryptedParams,

      });



      const response = await utils.request(url, {

        method: "GET",

        headers: {

          Origin: "https://chat.zalo.me",

          Referer: "https://chat.zalo.me/",

        },

      });



      return utils.resolve(response);

    });

    }

  } catch (err) {

    console.warn("[attachFullGroupMembersApi] cannot attach custom API:", err.message);

  }

  try {

    if (typeof api.getGroupMembersByPublicLink === "function") return;

api.custom("getGroupMembersByPublicLink", async ({ utils, props }) => {
  const link = String(props?.link || "").trim();
  const imei = String(props?.imei || "").trim();
  if (!link) throw new Error("Missing group link");
  const groupService = api?.zpwServiceMap?.group?.[0] || "https://tt-group-wpa.chat.zalo.me";
  const profileService = api?.zpwServiceMap?.profile?.[0] || "https://tt-profile-wpa.chat.zalo.me";

  const commonHeaders = {
    Accept: "application/json, text/plain, */*",
    Origin: "https://chat.zalo.me",
    Referer: "https://chat.zalo.me/",
  };

  // Match the C# flow: url + "?zpw_ver=678&zpw_type=30&params=" + EscapeDataString(enc)
  const makeGetUrl = (baseUrl, params) => {
    const encoded = utils.encodeAES(JSON.stringify(params));
    if (!encoded) throw new Error("encodeAES null");
    return utils.makeURL(baseUrl, { params: encoded });
  };

  // Match the C# flow: body = "params=" + EscapeDataString(enc)
  const makePostBody = (params) => {
    const encoded = utils.encodeAES(JSON.stringify(params));
    if (!encoded) throw new Error("encodeAES null");
    return `params=${encodeURIComponent(encoded)}`;
  };
  const makePostUrl = (baseUrl) => utils.makeURL(baseUrl, { nretry: 0 });

  const doGet = async (url) => {
    const raw = await utils.request(url, {
      method: "GET",
      headers: commonHeaders,
    });
    const result = utils.resolve(raw);
    console.log("[zca-debug] GET", url.split("?")[0], "→", JSON.stringify(result)?.slice(0, 200));
    return result;
  };

  const doPost = async (url, body) => {
    const raw = await utils.request(url, {
      method: "POST",
      headers: {
        ...commonHeaders,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body,
    });
    const result = utils.resolve(raw);
    console.log("[zca-debug] POST", url.split("?")[0], "→", JSON.stringify(result)?.slice(0, 200));
    return result;
  };

  // ── BƯỚC 1: Lấy groupId từ link ─────────────────────────────
  const ginfoUrl = makeGetUrl(
    `${groupService}/api/group/link/ginfo`,
    { link, mpage: 1 }
  );
  const linkInfo = await doGet(ginfoUrl);

  const linkRoot = unwrapZaloData(linkInfo) || linkInfo;

  const groupId = findGroupIdFromLinkInfo(linkInfo);

  if (!groupId) throw new Error("Không lấy được groupId từ link: " + link);

  let groupName = linkRoot?.name || linkRoot?.groupName || "Nhóm Zalo";
  let creatorId = "";
  let adminIds = [];
  let totalMember = Number(
    linkRoot?.totalMember || linkRoot?.totalMem || linkRoot?.memberCount || 0
  );

  // ── BƯỚC 2: Lấy memberIds qua getmg (phân trang) ─────────────
  const memberIds = [];
  const addId = (value) => {
    const id = normalizeGroupMemberId(value);
    if (id && !memberIds.includes(id)) memberIds.push(id);
  };

  // Lấy members từ ginfo trước
  [
    linkRoot?.currentMems,
    linkRoot?.members,
    linkRoot?.mems,
    linkRoot?.memberList,
    linkRoot?.memberIds,
    linkRoot?.memVerList,
    linkRoot?.membersId,
    linkRoot?.membersIds,
  ].forEach((src) => toList(src).forEach(addId));

  for (let page = 1; page <= 200; page++) {
    const body = makePostBody({
      grids: [groupId],
      avatar_size: 160,
      member_avatar_size: 160,
      mpage: page,
      mcount: 500,
      imei,
    });

    const data = await doPost(
      makePostUrl(`${groupService}/api/group/getmg`),
      body
    );

    const group = findGroupInfoFromGetMg(data, groupId);

    if (!group) {
      console.warn(`[getmg] page=${page} không tìm thấy groupId=${groupId} trong response`);
      break;
    }

    if (page === 1) {
      groupName   = group.name || group.groupName || groupName;
      creatorId   = String(group.creatorId || creatorId || "");
      adminIds    = Array.isArray(group.adminIds)
        ? group.adminIds.map(String)
        : adminIds;
      totalMember = Number(
        group.totalMember || group.totalMem || group.memberCount || totalMember || 0
      );
    }

    // C# lấy theo thứ tự ưu tiên: members → memberIds → memVerList
    const pageSrc = [
      group.members,
      group.memberIds,
      group.memVerList,
      group.currentMems,
      group.mems,
      group.memberList,
      group.membersId,
      group.membersIds,
    ];
    let pageCount = 0;
    pageSrc.forEach((src) =>
      toList(src).forEach((item) => {
        addId(item);
        pageCount++;
      })
    );

    console.log(`[getmg] page=${page} pageCount=${pageCount} total=${memberIds.length}`);

    // C# check hasMoreMember hoặc pageCount >= 500
    const sourceCount = pageSrc.reduce((count, src) => count + toList(src).length, 0);
    const hasMore =
      group.hasMoreMember === true || group.hasMoreMember === 1 || sourceCount >= 500 || pageCount >= 500;
    if (!hasMore) break;
  }

  console.log(`[getmg] Tổng memberIds=${memberIds.length}`);

  // ── BƯỚC 3: Lấy profiles theo chunk 50 ──────────────────────
  const profiles = [];
  const chunks = [];

  for (let i = 0; i < memberIds.length; i += 50) {
    const chunk = memberIds
      .slice(i, i + 50)
      .map((id) => (String(id).includes("_") ? String(id) : `${id}_0`));

    chunks.push({ start: i, ids: chunk });
  }

  let chunkIndex = 0;
  const workers = Array.from({ length: Math.min(4, chunks.length) }, async () => {
    while (chunkIndex < chunks.length) {
      const { start, ids } = chunks[chunkIndex++];
      const body = makePostBody({ friend_pversion_map: ids });

     const data = await doPost(
    makePostUrl(`${profileService}/api/social/friend/getprofiles/v2`),
    body
);

      const profileData = getProfileContainer(data);

      if (Array.isArray(profileData)) {
        profiles.push(...profileData);
      } else if (profileData && typeof profileData === "object") {
        profiles.push(...Object.values(profileData));
      }

      console.log(`[profiles] chunk ${start}~${start + 50} → +${profiles.length} profiles tổng`);
    }
  });

  await Promise.all(workers);

  return {
    groupId,
    groupLink: link,
    groupName,
    creatorId,
    adminIds,
    totalMember,
    memberIds,
    profiles,
  };
});
  } catch (err) {

    console.warn("[attachFullGroupMembersApi] cannot attach public link scan API:", err.message);

  }

}

export class ZaloManager {

  constructor(io) {

    this._chatListeners = new Map();

this.io = io;

this.accounts = new Map();



// Quáº£n lĂ½ nhiá»u batch song song.

// Má»—i batch cĂ³ batchId riĂªng, abort riĂªng.

this._batches = new Map();

    // âœ… FIX 1: ÄĂ¡nh dáº¥u restore status Ä‘á»ƒ /health tráº£ Ä‘Ăºng tráº¡ng thĂ¡i

    this._restoreDone    = false;

    this._restorePromise = this._restoreAccounts().then(() => {

      this._restoreDone = true;

      console.log(`[ZaloManager] ✅ Restore hoàn tất, accounts: ${this.accounts.size}`);

    });

  }



  async _restoreAccounts() {
    const byId = new Map();
    loadSavedAccounts().forEach((item) => byId.set(item.accountId, item));
    const firebaseSaved = await loadFirebaseAccounts();
    firebaseSaved.forEach((item) => byId.set(item.accountId, item));

    const saved = [...byId.values()];
    if (!saved.length) return;
    console.log(`[restore] ✅ Đang restore ${saved.length} tài khoản...`);
    for (const item of saved) {
      try {
        await this.addAccount({
          cookie:    item.cookie,
          imei:      item.imei,
          userAgent: item.userAgent,
          _forceId:  item.accountId,
          ownerUid:  item.ownerUid || "",
        });
        console.log(`[restore] ✅ Restored: ${item.info?.name || item.accountId}`);
      } catch (err) {
        console.error(`[restore] ❌ Lỗi restore ${item.accountId}:`, err.message);

      }

    }

  }



  emit(event, data) {

    this.io.emit(event, data);

  }



stopBatch(batchId) {

  if (!batchId) {

    return { success: false, error: "Thiếu batchId." };

  }



  const batch = this._batches.get(batchId);



  if (!batch) {

    return { success: false, error: "Không tìm thấy batch đang chạy." };

  }



  batch.abort = true;



  console.log(`[stopBatch] ✅ Đã yêu cầu dừng batch=${batchId}`);

  return { success: true, batchId };

}





  getAccountById(accountId) {
    const acc = this.accounts.get(accountId);
    if (!acc) return null;
    return { accountId, ownerUid: acc.ownerUid || "", cookie: acc.cookie, imei: acc.imei, userAgent: acc.userAgent, ...acc.info };
  }

  getAccountByIdForOwner(accountId, ownerUid) {
    const account = this.getAccountById(accountId);
    if (!account) return null;
    if (ownerUid && account.ownerUid !== ownerUid) return null;
    return account;
  }

  async upgradeAccount(accountId, { cookie, imei, userAgent, ownerUid }) {
    try {
      const oldAcc = this.accounts.get(accountId);
      const result = await this.addAccount({ cookie, imei, userAgent, ownerUid: ownerUid || oldAcc?.ownerUid || "" });
      if (result.success) {
        const newId  = result.accountId;
        const newAcc = this.accounts.get(newId);
        if (newAcc) {
          this.accounts.set(accountId, newAcc);
          this.accounts.delete(newId);

          newAcc.info.id = accountId;
          persistAccounts(this.accounts);
          await persistAccountToFirebase(accountId, newAcc);
          this.emit("account:upgraded", { accountId, info: newAcc.info });
        }
      }
      return result;

    } catch (err) {

      console.error("[upgradeAccount]", accountId, err.message);

      return { success: false, error: err.message };

    }

  }



  async addLiveAccount({ api, info, cookie = "", imei = "", userAgent = "", ownerUid = "", _forceId } = {}) {
    const accountId = _forceId || uuidv4();
    attachFullGroupMembersApi(api);
    const capturedSession = attachZaloSessionCapture(api) || {};
    const account = {
      api,
      info,
      status: "Live",
      cookie,
      imei: imei || capturedSession.imei || "",
      userAgent: userAgent || capturedSession.userAgent || "",
      ownerUid: ownerUid || "",
      directSession: {
        ...capturedSession,
        cookieHeader: capturedSession.cookieHeader || buildCookieHeader(cookie),
        imei: imei || capturedSession.imei || "",
        userAgent: userAgent || capturedSession.userAgent || "",
      },
    };
    this.accounts.set(accountId, account);
    this._attachChatListener(accountId, api);
    persistAccounts(this.accounts);
    await persistAccountToFirebase(accountId, account);
    this.emit("account:added", { accountId, info });
    return { success: true, accountId, info, account: buildPublicAccount(accountId, account) };
  }

  async addAccount({ cookie, imei, userAgent, _forceId, ownerUid }) {
    const accountId = _forceId || uuidv4();

    try {

      let parsedCookie = cookie;

      if (typeof cookie === "string") {

        try {

          parsedCookie = JSON.parse(cookie);

        } catch {

          parsedCookie = cookie

            .split(";")

            .map((c) => {

              const idx   = c.indexOf("=");

              const name  = c.slice(0, idx).trim();

              const value = c.slice(idx + 1).trim();

              return { name, value, domain: "chat.zalo.me", path: "/", secure: true };

            })

            .filter((c) => c.name);

        }

      }

      if (!Array.isArray(parsedCookie) && typeof parsedCookie === "object") {

        parsedCookie = Object.entries(parsedCookie).map(([name, value]) => ({

          name, value: String(value), domain: "chat.zalo.me", path: "/", secure: true,

        }));

      }



      const ua = userAgent || "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";



      const zalo = new Zalo({

        imageMetadataGetter: async (filePath) => {

          try {

            const data = await fs.promises.readFile(filePath);

            const meta = await sharp(data).metadata();

            return { width: meta.width || 800, height: meta.height || 800, size: data.length };

          } catch (err) {

            console.error("[imageMetadataGetter] Error:", err.message);

            const stat = await fs.promises.stat(filePath);

            return { width: 800, height: 800, totalSize: stat.size, fileName: path.basename(filePath) };

          }

        },

      });



      const api = await zalo.login({ cookie: parsedCookie, imei: imei || uuidv4(), userAgent: ua });

      attachFullGroupMembersApi(api);
      const capturedSession = attachZaloSessionCapture(api) || {};



      const profile = await api.fetchAccountInfo();

      const info = {

        id:     profile?.profile?.userId      || accountId,

        name:   profile?.profile?.displayName || "Unknown",

        phone:  profile?.profile?.phoneNumber || "",

        avatar: profile?.profile?.avatar      || "",

        status: "Live",

      };



      this.accounts.set(accountId, {
        api,
        info,
        status: "Live",
        cookie,
        imei: imei || capturedSession.imei || "",
        userAgent: userAgent || ua || capturedSession.userAgent || "",
        ownerUid: ownerUid || "",
        directSession: {
          ...capturedSession,
          cookieHeader: capturedSession.cookieHeader || buildCookieHeader(cookie || parsedCookie),
          imei: imei || capturedSession.imei || "",
          userAgent: userAgent || ua || capturedSession.userAgent || "",
        },
      });
      this._attachChatListener(accountId, api);
      persistAccounts(this.accounts);
      await persistAccountToFirebase(accountId, this.accounts.get(accountId));
      this.emit("account:added", { accountId, info });
      console.log(`[addAccount] âœ… Account added: ${info.name} (${info.id})`);
      return { success: true, accountId, info, account: buildPublicAccount(accountId, this.accounts.get(accountId)) };
    } catch (err) {

      console.error("[addAccount] âŒ Error:", err);

      return { success: false, error: err.message };

    }

  }

async ensureDirectSession(accountId) {
    const account = this.accounts.get(accountId);
    if (!account) throw new Error("Account không tồn tại");

    let session = account.directSession || {};

    if (!session.secretKey || !hasUsableAesSessionKey(session.secretKey)) {
        console.log(`[EnsureSession] Refreshing session for ${accountId}...`);

        try {
            const refreshed = await refreshZaloDirectSessionKey({
                cookieHeader: buildCookieHeader(account.cookie),
                userAgent: account.userAgent || "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
                imei: account.imei || uuidv4()
            });

            account.directSession = refreshed;
            this.accounts.set(accountId, account);

            console.log(`[EnsureSession] ✅ Refresh OK`);
            return refreshed;
        } catch (err) {
            console.error(`[EnsureSession] ❌ Refresh failed:`, err.message);
            throw new Error("Không refresh được session. Vui lòng đăng nhập lại.");
        }
    }
    return session;
}
  async loginWithPassword({ phone, password, imei, userAgent, ownerUid }) {
    const accountId = uuidv4();

    try {

      const ua   = userAgent || "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36";

      const info = { id: accountId, name: phone, phone, avatar: "", status: "Pending" };

      this.accounts.set(accountId, { api: null, info, status: "Pending", cookie: "", password, imei: imei || "", userAgent: ua, ownerUid: ownerUid || "" });
      persistAccounts(this.accounts);
      await persistAccountToFirebase(accountId, this.accounts.get(accountId));
      this.emit("account:added", { accountId, info });
      return { success: true, accountId, info, account: buildPublicAccount(accountId, this.accounts.get(accountId)) };
    } catch (err) {

      return { success: false, error: err.message };

    }

  }

_attachChatListener(accountId, api) {

  if (!api?.listener || this._chatListeners.has(accountId)) return;



  const onMessage = async (event) => {

    try {

      const raw = await enrichStickerAttachment(api, event?.data || event);

      const threadId = getPeerThreadId(event, raw);



      const saved = saveChatMessage(accountId, {

        ...raw,

        threadId,

        type: event?.type,

        isSelf: event?.isSelf,

      });



      if (!saved) return;



      this.io.emit("chat:message", {

        accountId,

        threadId,

        type: saved.type,

        message: saved,

      });



      this.io.emit("conversation:update", {

        accountId,

        threadId,

        type: saved.type,

        message: saved,

      });

    } catch (err) {

      console.error(`[chat-listener:${accountId}] message error:`, err.message);

    }

  };



  const onUndo = (data) => {

    this.io.emit("chat:undo", { accountId, data });

  };



  const onReaction = (data) => {

    this.io.emit("chat:reaction", { accountId, data });

  };



  api.listener.on("message", onMessage);

  api.listener.on("undo", onUndo);

  api.listener.on("reaction", onReaction);



  try {

    api.listener.start();

    console.log(`[chat-listener] started for ${accountId}`);

  } catch (err) {

    console.error(`[chat-listener] start failed for ${accountId}:`, err.message);

  }



  this._chatListeners.set(accountId, {

    stop: () => {

      api.listener.off?.("message", onMessage);

      api.listener.off?.("undo", onUndo);

      api.listener.off?.("reaction", onReaction);

      api.listener.stop?.();

    },

  });

}

async removeAccount(accountId, ownerUid = "") {
  const acc = this.accounts.get(accountId);
  if (!acc) return false;
  if (ownerUid && acc.ownerUid && acc.ownerUid !== ownerUid) return false;

  const listener = this._chatListeners.get(accountId);
  listener?.stop?.();
  this._chatListeners.delete(accountId);

  this.accounts.delete(accountId);
  persistAccounts(this.accounts);
  await deleteAccountFromFirebase(accountId, acc.ownerUid || ownerUid);
  this.emit("account:removed", { accountId });
  return true;
}

  getAccounts(ownerUid = "") {
    return [...this.accounts.entries()]
    .filter(([, acc]) => !ownerUid || acc.ownerUid === ownerUid)
    .map(([accountId, acc]) => ({
      accountId, ...acc.info, status: acc.status,
    }));
  }


  getApi(accountId) {

    return this.accounts.get(accountId)?.api || null;

  }



  getZaloApi(accountId) {

    return this.getApi(accountId);

  }



  async normalizeChatPayload(api, raw = {}) {

    return enrichStickerAttachment(api, raw);

  }



  async _enrichGroupMembers(api, members) {

    for (let i = 0; i < members.length; i += 100) {

      const chunk = members.slice(i, i + 100);

      const ids = chunk.map((m) => m.userId).filter(Boolean);

      if (!ids.length) continue;



      try {

        const resInfo = typeof api.getGroupMembersInfo === "function"

          ? await api.getGroupMembersInfo(ids)

          : null;

        const profiles = getProfileMap(resInfo);

        chunk.forEach((m) => {

          const info = getProfileByMemberId(profiles, m.userId);

          if (info) applyProfileToMember(m, info);

        });

      } catch (err) {

        console.warn("[getGroupMembers] getGroupMembersInfo loi:", err.message);

      }



      try {

        const resInfo = await api.getUserInfo(ids);

        const profiles = getProfileMap(resInfo);

        chunk.forEach((m) => {

          const info = getProfileByMemberId(profiles, m.userId);

          if (info) applyProfileToMember(m, info);

        });

      } catch (err) {

        console.warn("[getGroupMembers] getUserInfo loi:", err.message);

      }

    }



    return members;

  }



  async _getFullGroupMembersViaEndpoint(api, groupId, group = {}) {

    if (typeof api.getFullGroupMembers !== "function") return null;



    const creatorId = String(group.creatorId || "");

    const adminIds = new Set((group.adminIds || []).map((id) => normalizeGroupMemberId(id)));

    const members = [];

    const count = 200;

    let offset = 0;

    let totalMember = Number(group.totalMember || group.totalMem || group.memberCount || 0);



    while (true) {

      const data = await api.getFullGroupMembers({ groupId, offset, count });

      const pageMembers =

        data?.memberList ||

        data?.members ||

        data?.mems ||

        data?.data?.memberList ||

        [];



      if (!Array.isArray(pageMembers) || pageMembers.length === 0) break;



      if (!totalMember) {

        totalMember = Number(data?.totalMember || data?.totalMem || data?.total || data?.memberCount || 0);

      }



      for (const rawMember of pageMembers) {

        const formatted = formatGroupMember(rawMember, members.length, creatorId, adminIds);

        if (formatted) members.push(formatted);

      }



      if (totalMember > 0 && members.length >= totalMember) break;

      if (pageMembers.length < count) break;



      offset += count;

      if (offset > 100000) break;

    }



    if (!members.length) return null;



    await this._enrichGroupMembers(api, members);



    return {

      success: true,

      members,

      groupId,

      groupLink: getGroupJoinLink(group),

      total: members.length,

      totalMember: totalMember || members.length,

      source: "getmembers",

    };

  }

  async _findJoinedGroupIdByLink(api, groupLink) {

    const linkCode = getGroupLinkCode(groupLink);

    if (!linkCode) return "";



    const matchesLink = (candidate) => {

      const candidateCode = getGroupLinkCode(candidate);

      return candidateCode && candidateCode === linkCode;

    };



    try {

      let raw = null;

      if (typeof api.getAllGroups === "function") raw = await api.getAllGroups();

      else if (typeof api.getGroupList === "function") raw = await api.getGroupList();



      const directGroups = raw?.data || raw?.groups || raw?.list || (Array.isArray(raw) ? raw : []);

      const gridVerMap = raw?.gridVerMap || raw?.data?.gridVerMap || {};



      if (Array.isArray(directGroups)) {

        for (const group of directGroups) {

          if (!matchesLink(getGroupJoinLink(group))) continue;

          return String(group.groupId || group.grid || group.id || group.threadId || "");

        }

      }



      const directIds = Array.isArray(directGroups)

        ? directGroups.map((group) => String(group.groupId || group.grid || group.id || group.threadId || ""))

        : [];

      const groupIds = [...new Set([...Object.keys(gridVerMap), ...directIds].filter(Boolean))];



      for (let i = 0; i < groupIds.length; i += 50) {

        const ids = groupIds.slice(i, i + 50);

        const infoResult = await api.getGroupInfo(ids);

        const gridInfoMap = infoResult?.gridInfoMap || infoResult?.data?.gridInfoMap || {};



        for (const group of Object.values(gridInfoMap)) {

          if (!matchesLink(getGroupJoinLink(group))) continue;

          return String(group.groupId || group.grid || group.id || "");

        }

      }

    } catch (err) {

      console.warn("[getGroupMembers] tim groupId tu link nhom da tham gia loi:", err.message);

    }



    return "";

  }
// Thêm hàm này vào class ZaloManager
async ensureDirectSession(accountId) {
    const account = this.accounts.get(accountId);
    if (!account) throw new Error("Account không tồn tại");

    let session = account.directSession || {};

    // Nếu chưa có secretKey hoặc lỗi session
    if (!session.secretKey || !hasUsableAesSessionKey(session.secretKey)) {
        console.log(`[EnsureSession] Refreshing direct session for ${accountId}...`);
        
        try {
            const refreshed = await refreshZaloDirectSessionKey({
                cookieHeader: buildCookieHeader(account.cookie),
                userAgent: account.userAgent || account.info?.userAgent,
                imei: account.imei || uuidv4()
            });

            // Cập nhật lại account
            account.directSession = refreshed;
            this.accounts.set(accountId, account);

            console.log(`[EnsureSession] ✅ Refresh thành công cho ${accountId}`);
            return refreshed;
        } catch (err) {
            console.error(`[EnsureSession] ❌ Refresh thất bại:`, err.message);
            throw new Error("Không thể refresh session. Vui lòng đăng nhập lại tài khoản.");
        }
    }

    return session;
}
async _getGroupMembersViaPublicLink(accountId, api, groupLink) {
    const account = this.accounts.get(accountId);
    if (!account) throw new Error("Account không tồn tại");

    // ================== REFRESH SESSION ==================
    let session = account.directSession || {};
    if (!session.secretKey || !hasUsableAesSessionKey(session.secretKey)) {
        console.log(`[PublicScan] Refreshing session for ${accountId}...`);
        try {
            session = await refreshZaloDirectSessionKey({
                cookieHeader: buildCookieHeader(account.cookie),
                userAgent: account.userAgent || "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
                imei: account.imei || uuidv4()
            });
            account.directSession = session;
            this.accounts.set(accountId, account);
            console.log(`[PublicScan] ✅ Session refreshed successfully`);
        } catch (err) {
            console.error(`[PublicScan] ❌ Refresh session failed:`, err.message);
            throw new Error("Không refresh được session. Vui lòng đăng nhập lại tài khoản này.");
        }
    }
    // ====================================================

    const client = makeDirectZaloClient(session);
    const normalizedLink = normalizeGroupLinkCandidate(groupLink);

    if (!normalizedLink) throw new Error("Link nhóm không hợp lệ");

    console.log(`[PublicScan] Quét: ${normalizedLink}`);

    // 1. LẤY GROUP ID
    const linkInfo = await client.get(
        "https://tt-group-wpa.chat.zalo.me/api/group/link/ginfo",
        { link: normalizedLink, mpage: 1 }
    );

    const groupId = findGroupIdFromLinkInfo(linkInfo);
    if (!groupId) throw new Error("Không lấy được groupId từ link");

    let groupName = "Nhóm Zalo";
    let creatorId = "";
    let adminIds = new Set();

    // 2. QUÉT UID
    const memberIds = [];
    const addId = (val) => {
        const id = normalizeGroupMemberId(val);
        if (id && !memberIds.includes(id)) memberIds.push(id);
    };

    for (let page = 1; page <= 12; page++) {
        await new Promise(r => setTimeout(r, 1000));

        try {
            const data = await client.post(
                "https://tt-group-wpa.chat.zalo.me/api/group/getmg?zpw_ver=678&zpw_type=30&nretry=0",
                {
                    grids: [groupId],
                    avatar_size: 160,
                    member_avatar_size: 160,
                    mpage: page,
                    mcount: 500,
                    imei: session.imei || ""
                }
            );

            const group = findGroupInfoFromGetMg(data, groupId);
            if (!group) break;

            if (page === 1) {
                groupName = group.name || group.groupName || groupName;
                creatorId = String(group.creatorId || "");
                if (group.adminIds) adminIds = new Set(group.adminIds.map(String));
            }

            [group.memVerList, group.memberIds, group.members, group.currentMems]
                .forEach(src => toList(src).forEach(addId));

            const hasMore = group.hasMoreMember === true || group.hasMoreMember === 1;
            if (!hasMore) break;
        } catch (e) {
            console.warn(`[getmg] Page ${page} lỗi:`, e.message);
            break;
        }
    }

    if (memberIds.length < 10) {
        throw new Error(`Chỉ lấy được ${memberIds.length} UID. Nhóm có thể private hoặc session chưa ổn.`);
    }

    // 3. LẤY PROFILE
    const profiles = [];
    const BATCH_SIZE = 35;

    for (let i = 0; i < memberIds.length; i += BATCH_SIZE) {
        const batch = memberIds.slice(i, i + BATCH_SIZE)
            .map(uid => String(uid).includes("_") ? uid : `${uid}_0`);

        await new Promise(r => setTimeout(r, 700));

        try {
            const res = await client.post(
                "https://tt-profile-wpa.chat.zalo.me/api/social/friend/getprofiles/v2?zpw_ver=678&zpw_type=30&nretry=0",
                { friend_pversion_map: batch }
            );

            const container = getProfileContainer(res);
            if (Array.isArray(container)) profiles.push(...container);
            else if (container) profiles.push(...Object.values(container));
        } catch (e) {
            console.warn(`[Profile] Batch ${i} lỗi:`, e.message);
        }
    }

    const members = memberIds.map((uid, idx) => {
        const p = profiles.find(pr => normalizeGroupMemberId(pr) === uid) || {};
        return formatGroupMember({ id: uid, ...p }, idx, creatorId, adminIds);
    }).filter(Boolean);

    return {
        success: true,
        members,
        groupId,
        groupName,
        total: members.length,
        source: "publicLinkFixed_vFinal"
    };
}
  async getGroupMembers(accountId, groupTarget) {

    const api = this.getApi(accountId);

    if (!api) return { success: false, error: " Vui Lòng Đăng Nhập Lại" };

    try {

      const target = typeof groupTarget === "object" && groupTarget !== null

        ? groupTarget

        : { groupLink: groupTarget };



      const rawGroupLink = target.groupLink || target.link || "";

      const rawGroupId = target.groupId || target.id || "";

      const rawTarget = String(rawGroupLink || rawGroupId || "").trim();

      const groupLink =
        (isZaloGroupLink(rawGroupLink) ? normalizeGroupLinkInput(rawGroupLink) : "") ||
        (isLikelyZaloGroupInviteCode(rawTarget) ? normalizeGroupLinkCandidate(rawTarget) : "");

      let groupId = String(rawGroupId || (!groupLink ? rawGroupLink : "")).trim();

      let publicLinkError = "";

      if (groupLink && !groupId) {

        try {

          const joinedGroupId = await this._findJoinedGroupIdByLink(api, groupLink);

          if (joinedGroupId) groupId = joinedGroupId;

        } catch (err) {

          publicLinkError = err?.message || String(err) || "";
          console.warn("[getGroupMembers] tìm groupId từ link nhóm đã tham gia lỗi:", err.message);

        }

      }



      if (groupId) {

        let res = await api.getGroupInfo([groupId]);

        let group =

          res?.gridInfoMap?.[groupId] ||

          res?.data?.gridInfoMap?.[groupId] ||

          res?.[groupId] ||

          null;



        if (!group && typeof api.getGroupInfo2 === "function") {

          res = await api.getGroupInfo2(groupId);

          group = res?.data || res?.groupInfo || res;

        }



      if (!group) {
    if (groupLink) {
        const publicLinkResult = await this._getGroupMembersViaPublicLink(accountId, api, groupLink);
        if (publicLinkResult?.success && publicLinkResult.members?.length) {
            return publicLinkResult;
        }
    }
}


        let joinedGroupLink = getGroupJoinLink(group);

        if (!joinedGroupLink && typeof api.getGroupLinkDetail === "function") {

          try {

            const linkDetail = await api.getGroupLinkDetail(groupId);

            joinedGroupLink = normalizeGroupLinkCandidate(linkDetail?.link);

          } catch (err) {

            console.warn("[getGroupMembers] getGroupLinkDetail loi:", err.message);

          }

        }



        const creatorId = String(group.creatorId || "");

        const adminIds = new Set((group.adminIds || []).map((id) => normalizeGroupMemberId(id)));

        const currentMems = toList(group.currentMems);

        const currentMemMap = new Map(

          currentMems

            .map((m) => [normalizeGroupMemberId(m.id || m.userId || m.uid), m])

            .filter(([id]) => id)

        );



        let memberIds = collectGroupMemberIds(group);

        const expectedMemberCount = Number(group.totalMember || group.totalMem || group.memberCount || 0);



        if (!memberIds.length) {

          memberIds = collectGroupMemberIds(group, { includePreview: true });

          console.warn(

            `[getGroupMembers] groupId=${groupId} khong co memberIds/memVerList, fallback preview=${memberIds.length}`

          );

        } else if (expectedMemberCount > 0 && memberIds.length < expectedMemberCount) {

          console.warn(

            `[getGroupMembers] memberIds ${memberIds.length}/${expectedMemberCount}, van tiep tuc quet profiles theo logic goc, groupId=${groupId}`

          );

        }



        const formatted = memberIds.map((memberId, idx) => {

          const current = currentMemMap.get(memberId) || {};

          let role = "Thành viên";

          if (memberId === creatorId) role = "Trưởng nhóm";

          else if (adminIds.has(memberId)) role = "Phó nhóm";



          return {

            stt: idx + 1,

            userId: memberId,

            globalId: String(current.globalId || current.uid || current.id || memberId),

            name: current.dName || current.displayName || current.zaloName || memberId,

            gender: parseGender(current.gender),

            dob: parseDob(current.sdob, current.dob),

            phone: current.phoneNumber || current.phone || "",

            role,

            avatar: normalizeAvatar(current.avatar),

            status: "",

            selected: false,

          };

        });



        await this._enrichGroupMembers(api, formatted);



        return {

          success: true,

          members: formatted,

          groupId,

          groupLink: joinedGroupLink || getGroupJoinLink(group) || groupLink || "",

          total: formatted.length,

          totalMember: expectedMemberCount || formatted.length,

          source: "joinedGroupInfo",

        };

      }



      if (!groupLink) {

        return { success: false, error: "Thiếu link nhóm hoặc ID nhóm." };

      }

      let joinedGroupId = await this._findJoinedGroupIdByLink(api, groupLink);

      if (!joinedGroupId) {

        try {

          const linkInfo = await api.getGroupLinkInfo({ link: groupLink, memberPage: 1 });

          joinedGroupId = String(linkInfo?.groupId || linkInfo?.grid || linkInfo?.id || "");

        } catch (err) {

          console.warn("[getGroupMembers] lấy groupId từ link-info lỗi:", err.message);

        }

      }



      if (joinedGroupId) {

        return this.getGroupMembers(accountId, { groupId: joinedGroupId, groupLink });

      }



      return {

        success: false,

        error: publicLinkError
          ? `Không quét được link nhóm công khai: ${publicLinkError}`
          : "Không quét được link nhóm công khai hoặc link không hợp lệ.",

        groupLink,

        total: 0,

        source: "publicLinkWebApi",

      };

    } catch (err) {

      console.error("[getGroupMembers] âŒ", err.message);

      return { success: false, error: err.message };

    }

  }

async debugGroup(accountId, groupId) {

    const api = this.getApi(accountId);

    if (!api) return { error: "No API" };

    

    const res = await api.getGroupInfo([groupId]);

    const group = res?.gridInfoMap?.[groupId];

    

    console.log("totalMember:", group?.totalMember);

    console.log("memberIds.length:", group?.memberIds?.length);

    console.log("memVerList.length:", group?.memVerList?.length);

    console.log("hasMoreMember:", group?.hasMoreMember);

    console.log("currentMems.length:", group?.currentMems?.length);

    

    return {

        totalMember: group?.totalMember,

        memberIds: group?.memberIds?.length,

        memVerList: group?.memVerList?.length,

        hasMoreMember: group?.hasMoreMember,

        currentMems: group?.currentMems?.length,

    };

}

  async addFriend(accountId, userId, memberName, friendMsg) {

    const api = this.getApi(accountId);

    if (!api) return { success: false, action: "addFriend", error: "Account not found" };

    const msg = (friendMsg || "Xin chào {name}, mình muốn kết bạn!").replace(/\{name\}/g, memberName);

    try {

      await api.sendFriendRequest(msg, userId);

      return { success: true, action: "addFriend", message: "Kết bạn thành công" };

    } catch (err) {

      return { success: false, action: "addFriend", message: this._friendlyError("addFriend", err.message), rawError: err.message };

    }

  }



 async sendMessage(accountId, userId, memberName, messageText, member = {}) {

  const api = this.getApi(accountId);

  if (!api) return { success: false, action: "sendMessage", error: "Account not found" };



  const acc = this.accounts.get(accountId);

  const accName = acc?.info?.name || accountId;



  const finalText = (messageText || "Xin chào {name}!").replace(/\{name\}/g, memberName);



  try {

    console.log(`[sendMessage] 💬 uid=${userId} text="${finalText}"`);



    const result = await api.sendMessage({ msg: finalText }, userId, ThreadType.User);



    const saved = saveChatMessage(accountId, {

      msgId: result?.message?.msgId || result?.msgId,

      threadId: userId,

      userId: member.userId || userId,

      globalId: member.globalId || userId,

      type: ThreadType.User,

      content: finalText,

      senderId: accountId,

      senderName: accName,

      isMe: true,

      timestamp: Date.now(),

      receiverName: memberName,

      memberName,

    });



    this.emit("chat:message", {

      accountId,

      threadId: userId,

      message: {

        ...saved,

        receiverName: memberName,

        memberName,

      },

    });



    this.emit("conversation:update", {

      accountId,

      threadId: userId,

      type: "user",

      message: saved,

    });



    return {

      success: true,

      action: "sendMessage",

      message: "Nhận tin thành công",

      content: finalText,

      threadId: userId,

      chatMessage: saved,

      sentMessages: saved ? [saved] : [],

    };

  } catch (err) {

    console.error(`[sendMessage] 💬 uid=${userId} error:`, err.message);

    return {

      success: false,

      action: "sendMessage",

      message: this._friendlyError("sendMessage", err.message),

      rawError: err.message,

    };

  }

}

  async _resolveImagePath(imageSource) {

    if (imageSource.type === "url") {

      const res     = await fetch(imageSource.value);

      const buffer  = Buffer.from(await res.arrayBuffer());

      const tmpPath = path.join(rootDir, `uploads/tmp_${Date.now()}_${Math.random().toString(36).slice(2)}.jpg`);

      fs.writeFileSync(tmpPath, buffer);

      return { filePath: tmpPath, isTemp: true };

    }

    const filePath = path.resolve(rootDir, imageSource.value);

    return { filePath, isTemp: false };

  }



async sendChatImages({

  accountId,

  threadId,

  type = "user",

  peerName = "",

  messageText = "",

  imageSources = [],

  userId = "",

  globalId = "",

}) {

  const api = this.getApi(accountId);

  if (!api) {

    return { success: false, action: "sendImage", error: "Vui Lòng Đăng Nhập Lại" };

  }



  if (!threadId || !imageSources.length) {

    return { success: false, action: "sendImage", error: "Thiếu hội thoại hoặc ảnh." };

  }



  const acc = this.accounts.get(accountId);

  const accName = acc?.info?.name || accountId;

  const threadType = type === "group" ? ThreadType.Group : ThreadType.User;

  const attachments = [];

  const localAttachments = [];



  for (let i = 0; i < imageSources.length; i++) {

    const src = imageSources[i];

    let buffer;



    if (src.type === "url") {

      const res = await fetch(src.value);

      buffer = Buffer.from(await res.arrayBuffer());

    } else {

      const filePath = path.resolve(rootDir, src.value);

      if (!fs.existsSync(filePath)) {

        return { success: false, action: "sendImage", error: `  File không tồn tại: ${filePath}` };

      }

      buffer = await fs.promises.readFile(filePath);

    }



    const sharpImg = sharp(buffer);

    const meta = await sharpImg.metadata();

    const finalBuffer = meta.format === "jpeg" || meta.format === "jpg"

      ? buffer

      : await sharpImg.jpeg({ quality: 90 }).toBuffer();



    attachments.push({

      data: finalBuffer,

      filename: `chat_${Date.now()}_${i + 1}.jpg`,

      metadata: {

        totalSize: finalBuffer.length,

        width: meta.width || 800,

        height: meta.height || 800,

      },

    });



    localAttachments.push(imageSourceToAttachment(src, meta, finalBuffer.length, i));

  }



  const result = await api.sendMessage(

    { msg: messageText || "", attachments },

    threadId,

    threadType

  );



  const attachmentMsgIds = Array.isArray(result?.attachment)

    ? result.attachment.map((item) => item?.msgId).filter(Boolean)

    : [];



  const sentMessages = [];

  const textMsgId = result?.message?.msgId || result?.msgId || null;



  if (messageText || !localAttachments.length) {

    const saved = saveChatMessage(accountId, {

      msgId: textMsgId,

      threadId,

      userId: userId || threadId,

      globalId: globalId || userId || threadId,

      type,

      content: messageText || "",

      senderId: accountId,

      senderName: accName,

      receiverName: peerName,

      memberName: peerName,

      isMe: true,

      timestamp: Date.now(),

    });

    if (saved) sentMessages.push(saved);

  }



  localAttachments.forEach((attachment, index) => {

    const saved = saveChatMessage(accountId, {

      msgId: attachmentMsgIds[index] || `${Date.now()}_${index}`,

      threadId,

      userId: userId || threadId,

      globalId: globalId || userId || threadId,

      type,

      content: "",

      senderId: accountId,

      senderName: accName,

      receiverName: peerName,

      memberName: peerName,

      isMe: true,

      timestamp: Date.now() + index,

      attachments: [attachment],

    });

    if (saved) sentMessages.push(saved);

  });



  sentMessages.forEach((message) => {

    this.emit("chat:message", { accountId, threadId, type, message });

    this.emit("conversation:update", { accountId, threadId, type, message });

  });



  return { success: true, action: "sendImage", result, sentMessages };

}



async sendMessageWithImages(accountId, userId, memberName, messageText, imageSources = [], member = {}) {

  const finalText = (messageText || "").replace(/\{name\}/g, memberName);



  if (!imageSources.length) {

    return this.sendMessage(accountId, userId, memberName, finalText, member);

  }



  const result = await this.sendChatImages({

    accountId,

    threadId: userId,

    type: "user",

    peerName: memberName,

    messageText: finalText,

    imageSources,

    userId: member.userId || userId,

    globalId: member.globalId || userId,

  });



  if (!result.success) {

    return {

      success: false,

      action: "sendMessageImage",

      message: result.error || result.message || "Gửi tin nhắn kèm ảnh thất bại",

      rawError: result.error,

    };

  }



  return {

    success: true,

    action: "sendMessageImage",

    message: "Nhận tin kèm ảnh thành công",

    content: finalText,

    result: result.result,

    sentMessages: result.sentMessages || [],

    chatMessage: result.sentMessages?.at(-1) || null,

  };

}



async sendImages(accountId, userId, memberName, imageSources = [], member = {}) {

  console.log(`[sendImages] đŸ€ START accountId=${accountId} userId=${userId} sources=${JSON.stringify(imageSources)}`);

  

  const api = this.getApi(accountId);

  if (!api) {

    console.error(`[sendImages] 💔 Không có API`);

    return { success: false, action: "sendImage", error: "Vui Lòng Đăng Nhập Lại" };

  }

  if (!imageSources.length) {

    console.warn(`[sendImages] 💬 Không có ảnh`);

    return { success: true, action: "sendImage", skipped: true };

  }



  const delay = (ms) => new Promise(r => setTimeout(r, ms));

  let successCount = 0;

  const errors = [];

  const sentMessages = [];

  const acc = this.accounts.get(accountId);

  const accName = acc?.info?.name || accountId;



  for (let i = 0; i < imageSources.length; i++) {

    const src = imageSources[i];

    console.log(`[sendImages] 💬 [${i+1}] src=`, JSON.stringify(src));



    try {

      // â”€â”€ Äá»c Buffer â”€â”€

      let buffer;

      if (src.type === "url") {

        console.log(`[sendImages] 💬 Fetch URL: ${src.value}`);

        const res = await fetch(src.value);

        buffer = Buffer.from(await res.arrayBuffer());

      } else {

        const filePath = path.resolve(rootDir, src.value);

        console.log(`[sendImages] 💬 filePath=${filePath} exists=${fs.existsSync(filePath)}`);

        if (!fs.existsSync(filePath)) {

          errors.push({ index: i + 1, error: "File không tồn tại: " + filePath });

          continue;

        }

        buffer = await fs.promises.readFile(filePath);

        console.log(`[sendImages] 💬 buffer size=${buffer.length}`);

      }



      // â”€â”€ Sharp metadata â”€â”€

      const sharpImg = sharp(buffer);

      const meta = await sharpImg.metadata();

      console.log(`[sendImages] 💬 meta: format=${meta.format} w=${meta.width} h=${meta.height}`);



      let finalBuffer;

      if (meta.format !== "jpeg" && meta.format !== "jpg") {

        finalBuffer = await sharpImg.jpeg({ quality: 90 }).toBuffer();

        console.log(`[sendImages] 💬 Converted to JPEG size=${finalBuffer.length}`);

      } else {

        finalBuffer = buffer;

      }



      const attachmentSource = {

        data: finalBuffer,

        filename: `image_${Date.now()}.jpg`,

        metadata: {

          totalSize: finalBuffer.length,

          width: meta.width || 800,

          height: meta.height || 800,

        },

      };



      console.log(`[sendImages] 💬 Gửi sendMessage với attachment...`);

      const result = await api.sendMessage(

        { msg: "", attachments: [attachmentSource] },

        userId,

        ThreadType.User

      );

      console.log(`[sendImages] ✅ Result:`, JSON.stringify(result));

      successCount++;



      const attachment = imageSourceToAttachment(src, meta, finalBuffer.length, i);

      const saved = saveChatMessage(accountId, {

        msgId: result?.message?.msgId || result?.msgId || result?.data?.msgId,

        threadId: userId,

        userId: member.userId || userId,

        globalId: member.globalId || userId,

        type: ThreadType.User,

        content: "",

        senderId: accountId,

        senderName: accName,

        receiverName: memberName,

        memberName,

        isMe: true,

        timestamp: Date.now(),

        attachments: [attachment],

      });



      if (saved) {

        sentMessages.push(saved);



        this.emit("chat:message", {

          accountId,

          threadId: userId,

          type: "user",

          message: saved,

        });



        this.emit("conversation:update", {

          accountId,

          threadId: userId,

          type: "user",

          message: saved,

        });

      }



      if (i < imageSources.length - 1) await delay(1500);



    } catch (err) {

      console.error(`[sendImages] 💬 [${i+1}] CATCH:`, err.message);

      console.error(`[sendImages] 💬 Stack:`, err.stack);

      errors.push({ index: i + 1, error: err.message });

    }

  }



  const finalResult = {

    success: errors.length === 0,

    action: "sendImage",

    message: `Gửi ${successCount}/${imageSources.length} ảnh thành công`,

    sentMessages,

    images: sentMessages.flatMap((msg) => msg.attachments || []),

    ...(errors.length > 0 && { errors }),

  };

  console.log(`[sendImages] ✅ DONE`, JSON.stringify(finalResult));

  return finalResult;

}

  _friendlyError(action, rawError = "") {

    const msg = rawError.toLowerCase();



    if (action === "addFriend") {

      if (msg.includes("already") || msg.includes("friend"))   return "Đã là bạn bè hoặc đã gửi lời mời";

      if (msg.includes("block") || msg.includes("chặn"))       return "Người dùng đã chặn kết bạn";

      if (msg.includes("limit") || msg.includes("quota"))      return "Đã đạt giới hạn gửi lời mời";

      if (msg.includes("privacy") || msg.includes("private"))  return "Tài khoản không cho phép kết bạn";

      return `Kết bạn thất bại: ${rawError}`;

    }



    if (action === "sendMessage") {

      if (msg.includes("block") || msg.includes("chặn"))       return "Người dùng đã chặn nhận tin";

      if (msg.includes("friend") || msg.includes("stranger"))  return "Chỉ bạn bè mới có thể nhận tin";

      if (msg.includes("limit") || msg.includes("quota"))      return "Đã đạt giới hạn gửi tin nhắn";

      if (msg.includes("privacy") || msg.includes("private"))  return "Tài khoản không cho phép nhận tin nhắn";

      return `Nhận tin thất bại: ${rawError}`;

    }



    if (action === "sendImage") {

      if (msg.includes("block") || msg.includes("chặn"))       return "Người dùng đã chặn gửi ảnh";

      if (msg.includes("size") || msg.includes("large"))       return "File ảnh quá lớn";

      return `Gửi ảnh thất bại: ${rawError}`;

    }



    return rawError;

  }



  // â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

  // joinGroup â€” Tham gia nhĂ³m qua link

  // â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

  async joinGroup(accountId, link) {

    const api = this.getApi(accountId);

    const accInfo = this.getAccounts().find((a) => a.accountId === accountId);

    const accName = accInfo?.name || accountId;



    if (!api) {

      return {

        success:   false,

        authError: true,

        error:     `Tài khoản "${accName}" chưa đăng nhập hoặc không hợp lệ.`,

      };

    }



    try {

      // Thá»­ láº¥y thĂ´ng tin nhĂ³m trÆ°á»›c Ä‘á»ƒ check Ä‘Ă£ lĂ  member chÆ°a

      let groupInfo = null;

      try {

        groupInfo = await api.getGroupLinkInfo({ link, memberPage: 1 });

      } catch (_) {

        // Bá» qua â€” cá»© thá»­ join

      }



      // Náº¿u Ä‘Ă£ lĂ  thĂ nh viĂªn

      if (groupInfo?.isMember === true || groupInfo?.joined === true) {

        console.log(`[joinGroup] ✅ accId=${accountId} đã là member của: ${link}`);

        return {

          success:       true,

          alreadyMember: true,

          message:       "Tài khoản đã là thành viên của nhóm này.",

          groupName:     groupInfo?.name || "",

          groupId:       groupInfo?.groupId || "",

        };

      }



      console.log(`[joinGroup] ✅ accId=${accountId} đang join: ${link}`);

      const result = await api.joinGroupLink(link);

      console.log(`[joinGroup] ✅ accId=${accountId} join thành công: ${link}`);



      return {

        success:       true,

        alreadyMember: false,

        message:       "Đã tham gia nhóm thành công.",

        raw:           result,

      };

    } catch (err) {

      const msg = err?.message || String(err) || "";

      const low = msg.toLowerCase();



      console.error(`[joinGroup] ✅ accId=${accountId} link=${link} error:`, msg);



      // Đã là thành viên (Zalo trả lỗi)

      if (

        low.includes("already") || low.includes("member") ||

        low.includes("đã là") || low.includes("joined") ||

        low.includes("tham gia")

      ) {

        return {

          success:       true,

          alreadyMember: true,

          message:       "Tài khoản đã là thành viên của nhóm này.",

        };

      }



      // Link háº¿t háº¡n / khĂ´ng tá»“n táº¡i

      if (

        low.includes("not found") || low.includes("invalid") ||

        low.includes("expired") || low.includes("404") ||

        low.includes("không tồn tại") || low.includes("hết hạn") ||

        low.includes("invalid link")

      ) {

        return {

          success: false,

          error:   "Link nhóm không hợp lệ hoặc đã hết hạn.",

        };

      }



      // NhĂ³m Ä‘áº§y / bá»‹ háº¡n cháº¿ / bá»‹ cháº·n

      if (

        low.includes("full") || low.includes("limit") ||

        low.includes("restricted") || low.includes("block") ||

        low.includes("banned") || low.includes("spam") ||

        low.includes("429")

      ) {

        return {

          success: false,

          error:   "Nhóm đã đầy hoặc tài khoản bị hạn chế tham gia nhóm.",

        };

      }



      // Lá»—i auth / session

      if (

        low.includes("login") || low.includes("session") ||

        low.includes("token") || low.includes("unauthorized") ||

        low.includes("unauthenticated") || low.includes("403") ||

        low.includes("cookie") || low.includes("hết phiên")

      ) {

        return {

          success:   false,

          authError: true,

          error:     `Tài khoản "${accName}" hết phiên đăng nhập. Vui lòng đăng nhập lại.`,

        };

      }



      return {

        success: false,

        error:   msg || "Lỗi không xác định khi tham gia nhóm.",

      };

    }

  }



 async runBatchAction({

  batchId = `${Date.now()}_${Math.random().toString(36).slice(2)}`,

  uid = "",

  groupLink = "",

  accountIds,

  members,

  doAddFriend = false,

  doSendMessage = false,

  doSendImage = false,

  friendMsg,

  messageText,

  imageSources = [],

  delayMin = 3,

  delayMax = 8,

  interval2Loop = 5,

  maxLoops = 1,

}) {

  console.log(`[runBatchAction:${batchId}] ✅ Nhận batch: ${members?.length || 0} members, ${accountIds?.length || 0} accounts`);



  if (this._batches.has(batchId)) {

    return {

      success: false,

      batchId,

      error: "Batch này đang chạy.",

    };

  }



  if (!members?.length) {

    this.emit("batch:done", { batchId, uid, groupLink, totalMembers: 0, processed: 0 });

    return { success: false, batchId, error: "Không có members" };

  }



  if (!accountIds?.length) {

    this.emit("batch:done", { batchId, uid, groupLink, totalMembers: 0, processed: 0 });

    return {

      success: false,

      batchId,

      authError: true,

      error: "Vui lòng đăng nhập lại hoặc chọn tài khoản gửi.",

    };

  }



  if (!this._restoreDone && this._restorePromise) {

    await this._restorePromise;

  }



  maxLoops = Math.max(1, Number(maxLoops) || 1);

  delayMin = Math.max(1, Number(delayMin) || 1);

  delayMax = Math.max(delayMin, Number(delayMax) || delayMin);

  interval2Loop = Math.max(1, Number(interval2Loop) || 1);



  const validAccountIds = accountIds.filter((id) => {

    const acc = this.accounts.get(id);

    return acc?.api && acc?.status === "Live";

  });



  if (!validAccountIds.length) {

    this.emit("batch:done", { batchId, uid, groupLink, totalMembers: 0, processed: 0 });

    return {

      success: false,

      batchId,

      authError: true,

      error: "Tất cả tài khoản đã hết phiên. Vui lòng đăng nhập lại.",

    };

  }



  this._batches.set(batchId, {

    abort: false,

    accountIds: validAccountIds,

    startedAt: Date.now(),

  });



  const uniqueMembers = dedupeRecipients(members);

  const skippedDuplicates = members.length - uniqueMembers.length;

  if (skippedDuplicates > 0) {

    console.log(`[runBatchAction:${batchId}] Skip ${skippedDuplicates} duplicate recipients`);

  }



  const totalMembers = uniqueMembers.length * maxLoops;

  const delay = (ms) => new Promise((r) => setTimeout(r, ms));



  const isAborted = () => this._batches.get(batchId)?.abort === true;



  const abortableDelay = async (ms) => {

    const step = 200;

    let elapsed = 0;



    while (elapsed < ms) {

      if (isAborted()) throw new Error("ABORTED");

      await delay(Math.min(step, ms - elapsed));

      elapsed += step;

    }

  };



  const randomDelay = async () => {

    const ms = (delayMin + Math.random() * (delayMax - delayMin)) * 1000;

    await abortableDelay(ms);

  };



  let accIdx = 0;

  let processed = 0;



  try {

    for (let loop = 0; loop < maxLoops; loop++) {

      if (isAborted()) break;



      for (const member of uniqueMembers) {

        if (isAborted()) break;



        const accountId = validAccountIds[accIdx % validAccountIds.length];

        const acc = this.accounts.get(accountId);

        const accName = acc?.info?.name || accountId;

        accIdx++;



        const actionPromises = [];



        if (doAddFriend) {

          actionPromises.push(this.addFriend(accountId, member.userId, member.name, friendMsg));

        }



        if (doSendMessage && doSendImage && imageSources.length) {

          actionPromises.push(this.sendMessageWithImages(accountId, member.userId, member.name, messageText, imageSources, member));

        } else if (doSendMessage) {

          actionPromises.push(this.sendMessage(accountId, member.userId, member.name, messageText, member));

        } else if (doSendImage && imageSources.length) {

          actionPromises.push(this.sendImages(accountId, member.userId, member.name, imageSources, member));

        }



        const results = await Promise.allSettled(actionPromises);



        const actionResults = results.map((r) => {

          if (r.status === "fulfilled") return r.value;

          return {

            success: false,

            action: "unknown",

            message: r.reason?.message || "Lỗi không xác định",

          };

        });



        const anySuccess = actionResults.some((r) => r.success);

        const allSuccess = actionResults.length > 0 && actionResults.every((r) => r.success);

        const overallStatus = allSuccess ? "success" : anySuccess ? "partial" : "error";



        const summaryParts = actionResults.map((r) => {

          const icon = r.success ? "✅" : "❌";

          const label = {

            addFriend: "Kết bạn",

            sendMessage: "Nhắn tin",

            sendImage: "Gửi ảnh",

          }[r.action] || r.action;



          return `${icon} ${label}: ${r.message || (r.success ? "Thành công" : "Thất bại")}`;

        });



        const sentMessages = actionResults.flatMap((r) => r.sentMessages || (r.chatMessage ? [r.chatMessage] : []));

        const lastSentMessage = sentMessages.at(-1) || null;



        this.emit("action:result", {

          batchId,

          uid,

          groupLink,

          accountId,

          accountName: accName,

          userId: member.userId,

          globalId: member.globalId || member.userId,

          memberName: member.name,

          memberPhone: member.phone || "",

          threadId: lastSentMessage?.threadId || member.userId,

          sentMessages,

          lastSentMessage,

          status: overallStatus,

          actions: actionResults,

          summary: summaryParts.join(" | "),

          timestamp: new Date().toISOString(),

        });



        processed++;



        const isLastOverall = loop === maxLoops - 1 && processed >= totalMembers;



        if (!isLastOverall && !isAborted()) {

          await randomDelay();

        }

      }



      if (loop < maxLoops - 1 && !isAborted()) {

        await abortableDelay(interval2Loop * 60 * 1000);

      }

    }

  } catch (err) {

    if (err.message !== "ABORTED") {

      console.error(`[runBatchAction:${batchId}] ❌ Lỗi:`, err.message);

    }

  } finally {

    this._batches.delete(batchId);

  }



  this.emit("batch:done", {

    batchId,

    uid,

    groupLink,

    totalMembers,

    processed,

  });



  return {

    success: true,

    batchId,

    totalMembers,

    processed,

  };

}

}





