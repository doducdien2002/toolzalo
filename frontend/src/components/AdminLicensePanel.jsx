import React, { useEffect, useMemo, useState } from "react";
import axios from "axios";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from "firebase/firestore";
import { db } from "../firebase";
import { API_URL } from "../config/backend";

const API = API_URL;

const STATUS = {
  unused: { label: "Chưa kích hoạt", color: "#64748b", bg: "#f8fafc", border: "#e2e8f0" },
  active: { label: "Đang dùng", color: "#047857", bg: "#ecfdf5", border: "#a7f3d0" },
  paused: { label: "Tạm khóa", color: "#b45309", bg: "#fffbeb", border: "#fde68a" },
  expired: { label: "Hết hạn", color: "#b91c1c", bg: "#fef2f2", border: "#fecaca" },
};

function toDate(value) {
  if (!value) return null;
  if (typeof value.toDate === "function") return value.toDate();
  if (typeof value === "object" && typeof value.seconds === "number") {
    return new Date(value.seconds * 1000);
  }
  if (typeof value === "number") {
    return new Date(value < 1e12 ? value * 1000 : value);
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function toInputDate(value) {
  const date = toDate(value);
  if (!date) return "";
  return date.toISOString().slice(0, 10);
}

function daysLeft(expiresAt) {
  const date = toDate(expiresAt);
  if (!date) return null;
  return Math.max(0, Math.ceil((date.getTime() - Date.now()) / 86400000));
}

function isExpired(expiresAt) {
  const date = toDate(expiresAt);
  return !!date && date.getTime() < Date.now();
}

function expiryLabel(expiresAt) {
  const left = daysLeft(expiresAt);
  if (left === null) return "Chưa kích hoạt";
  if (left === 0 && isExpired(expiresAt)) return "Đã hết hạn";
  return `Còn ${left} ngày`;
}

function addDaysFrom(baseDate, days) {
  const next = new Date(baseDate);
  next.setDate(next.getDate() + Number(days || 0));
  next.setHours(23, 59, 59, 999);
  return next;
}

function makeKey() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const part = () => Array.from({ length: 4 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join("");
  return `MZF-${part()}-${part()}-${part()}`;
}

function fmtDate(value) {
  const date = toDate(value);
  return date ? date.toLocaleDateString("vi-VN") : "Chưa có";
}

function statusOf(item) {
  if (item.status !== "active") return item.status || "unused";
  return isExpired(item.expiresAt) ? "expired" : "active";
}

export function AdminLicensePanel({ currentUser }) {
  const [keys, setKeys] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [findingUid, setFindingUid] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [form, setForm] = useState({
    code: makeKey(),
    ownerEmail: "",
    ownerUid: "",
    password: "",
    planName: "Gói 30 ngày",
    days: 30,
    note: "",
  });

  useEffect(() => {
    const q = query(collection(db, "licenseKeys"), orderBy("createdAt", "desc"));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setKeys(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
        setLoading(false);
      },
      (err) => {
        setError(err.message || "Không tải được danh sách key.");
        setLoading(false);
      }
    );
    return () => unsub();
  }, []);

  const stats = useMemo(() => {
    return keys.reduce((acc, item) => {
      const st = statusOf(item);
      acc.total += 1;
      acc[st] = (acc[st] || 0) + 1;
      return acc;
    }, { total: 0, active: 0, unused: 0, expired: 0, paused: 0 });
  }, [keys]);

  const filtered = keys.filter((item) => {
    const needle = search.trim().toLowerCase();
    if (!needle) return true;
    return [item.code, item.ownerEmail, item.ownerUid, item.planName, item.note]
      .some((value) => String(value || "").toLowerCase().includes(needle));
  });

  const createKey = async () => {
    setSaving(true);
    setError("");
    try {
      const ownerEmail = form.ownerEmail.trim().toLowerCase();
      const ownerUid = form.ownerUid.trim() || await ensureCustomerAccount(ownerEmail, form.password);
      if (ownerEmail && !ownerUid) {
        throw new Error("Không tạo/lấy được UID cho email này.");
      }

      await addDoc(collection(db, "licenseKeys"), {
        code: form.code.trim() || makeKey(),
        ownerEmail,
        ownerUid,
        planName: form.planName.trim() || "Gói sử dụng",
        days: Number(form.days || 0),
        note: form.note.trim(),
        status: "unused",
        createdBy: currentUser?.email || currentUser?.uid || "",
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setForm((cur) => ({ ...cur, code: makeKey(), ownerEmail: "", ownerUid: "", password: "", note: "" }));
    } catch (err) {
      setError(err.message || "Tạo key thất bại.");
    } finally {
      setSaving(false);
    }
  };

  const adminAuthHeaders = async () => {
    const token = await currentUser?.getIdToken?.();
    if (!token) throw new Error("Bạn cần đăng nhập bằng tài khoản admin.");
    return { Authorization: `Bearer ${token}` };
  };

  const ensureCustomerAccount = async (emailValue = form.ownerEmail, passwordValue = form.password) => {
    const email = String(emailValue || "").trim().toLowerCase();
    const password = String(passwordValue || "");
    if (!email) return "";

    const { data } = await axios.post(`${API}/admin/users/ensure`, {
      email,
      password,
      displayName: email.split("@")[0],
    }, {
      headers: await adminAuthHeaders(),
    });

    if (!data?.success || !data.uid) {
      throw new Error(data?.error || "Không tạo/lấy được tài khoản khách.");
    }
    return data.uid;
  };

  const findUidByEmail = async (emailValue = form.ownerEmail) => {
    const email = String(emailValue || "").trim().toLowerCase();
    if (!email) return "";

    const q = query(collection(db, "users"), where("email", "==", email), limit(1));
    const snap = await getDocs(q);
    return snap.empty ? "" : snap.docs[0].id;
  };

  const fillUidFromEmail = async () => {
    setFindingUid(true);
    setError("");
    try {
      let uid = "";
      try {
        const { data } = await axios.post(`${API}/admin/users/uid-by-email`, {
          email: form.ownerEmail.trim().toLowerCase(),
        }, {
          headers: await adminAuthHeaders(),
        });
        uid = data?.uid || "";
      } catch {
        uid = await findUidByEmail();
      }
      if (!uid) {
        setError("Không tìm thấy UID. Nếu đây là tài khoản mới, nhập mật khẩu rồi bấm Tạo/Lấy TK.");
        return;
      }
      setForm((cur) => ({ ...cur, ownerUid: uid }));
    } catch (err) {
      setError(err.message || "Không tìm được UID theo email.");
    } finally {
      setFindingUid(false);
    }
  };

  const createOrFillAccount = async () => {
    setFindingUid(true);
    setError("");
    try {
      const uid = await ensureCustomerAccount();
      setForm((cur) => ({ ...cur, ownerUid: uid }));
    } catch (err) {
      setError(err?.response?.data?.error || err.message || "Không tạo/lấy được tài khoản khách.");
    } finally {
      setFindingUid(false);
    }
  };

  const syncUserExpiry = async (item, expiresAt, extra = {}) => {
    if (!item.ownerUid) return;
    await setDoc(doc(db, "users", item.ownerUid), {
      email: item.ownerEmail || "",
      licenseKey: item.code,
      planName: item.planName || "",
      expiresAt: Timestamp.fromDate(expiresAt),
      status: "active",
      ...extra,
      updatedAt: serverTimestamp(),
    }, { merge: true });
  };

  const setUserForceLogout = async (uid, reason) => {
    if (!uid) return;
    await setDoc(doc(db, "sessions", uid), {
      sessionId: `revoked_${Date.now()}`,
      forceLogoutAt: serverTimestamp(),
      forceLogoutReason: reason,
    }, { merge: true });
  };

  const clearUserForceLogout = async (uid) => {
    if (!uid) return;
    await setDoc(doc(db, "sessions", uid), {
      forceLogoutAt: null,
      forceLogoutReason: null,
    }, { merge: true });
  };

  const revokeUserAccess = async (uid, reason = "Tài khoản đã bị thu hồi quyền sử dụng.") => {
    if (!uid) return;
    await setDoc(doc(db, "users", uid), {
      status: "expired",
      licenseKey: "",
      planName: "",
      expiresAt: null,
      updatedAt: serverTimestamp(),
    }, { merge: true });
    await setUserForceLogout(uid, reason);
  };

  const syncActiveKeyToUser = async (item, extra = {}) => {
    const expiresAt = toDate(item.expiresAt);
    if (!item.ownerUid || !expiresAt) return false;

    const status = statusOf(item);
    await syncUserExpiry(item, expiresAt, {
      status,
      ...extra,
    });
    if (status === "expired") {
      await setUserForceLogout(item.ownerUid, "TÃ i khoáº£n Ä‘Ã£ háº¿t háº¡n sá»­ dá»¥ng.");
    } else if (status === "active") {
      await clearUserForceLogout(item.ownerUid);
    }
    return true;
  };

  const activateKey = async (item) => {
    setError("");
    const base = new Date();
    const expiresAt = addDaysFrom(base, item.days || 30);
    try {
      await updateDoc(doc(db, "licenseKeys", item.id), {
        status: "active",
        activatedAt: serverTimestamp(),
        expiresAt: Timestamp.fromDate(expiresAt),
        updatedAt: serverTimestamp(),
      });
      await syncUserExpiry(item, expiresAt, { activatedAt: serverTimestamp() });
      await clearUserForceLogout(item.ownerUid);
    } catch (err) {
      setError(err.message || "Kích hoạt key thất bại.");
    }
  };

  const extendKey = async (item, days) => {
    const amount = Number(days || 0);
    if (!amount) return;
    setError("");
    const currentExpiry = toDate(item.expiresAt);
    const base = currentExpiry && currentExpiry > new Date() ? currentExpiry : new Date();
    const expiresAt = addDaysFrom(base, amount);
    try {
      await updateDoc(doc(db, "licenseKeys", item.id), {
        status: "active",
        expiresAt: Timestamp.fromDate(expiresAt),
        updatedAt: serverTimestamp(),
      });
      await syncUserExpiry(item, expiresAt);
      await clearUserForceLogout(item.ownerUid);
    } catch (err) {
      setError(err.message || "Gia hạn key thất bại.");
    }
  };

  const setExpiryDate = async (item, value) => {
    if (!value) return;
    setError("");
    const expiresAt = new Date(`${value}T23:59:59.999`);
    try {
      await updateDoc(doc(db, "licenseKeys", item.id), {
        status: expiresAt > new Date() ? "active" : "expired",
        expiresAt: Timestamp.fromDate(expiresAt),
        updatedAt: serverTimestamp(),
      });
      await syncUserExpiry(item, expiresAt);
      if (expiresAt <= new Date()) {
        await setUserForceLogout(item.ownerUid, "Tài khoản đã hết hạn sử dụng.");
      } else {
        await clearUserForceLogout(item.ownerUid);
      }
    } catch (err) {
      setError(err.message || "Cập nhật hạn dùng thất bại.");
    }
  };

  const setStatus = async (item, status) => {
    setError("");
    try {
      await updateDoc(doc(db, "licenseKeys", item.id), {
        status,
        updatedAt: serverTimestamp(),
      });
      const syncedActiveKey = status === "active"
        ? await syncActiveKeyToUser({ ...item, status: "active" })
        : false;

      if (item.ownerUid) {
        if (!syncedActiveKey) {
          await setDoc(doc(db, "users", item.ownerUid), {
            status,
            updatedAt: serverTimestamp(),
          }, { merge: true });
        }
        if (status === "paused") {
          await setUserForceLogout(item.ownerUid, "Tài khoản đã bị tạm khóa.");
        } else if (status === "expired") {
          await setUserForceLogout(item.ownerUid, "Tài khoản đã hết hạn sử dụng.");
        } else if (status === "active") {
          await clearUserForceLogout(item.ownerUid);
        }
      }
    } catch (err) {
      setError(err.message || "Cập nhật trạng thái thất bại.");
    }
  };

  const updateKeyFields = async (item, patch) => {
    const next = { ...item, ...patch };
    setError("");
    try {
      await updateDoc(doc(db, "licenseKeys", item.id), {
        ...patch,
        updatedAt: serverTimestamp(),
      });

      const expiresAt = toDate(next.expiresAt);
      if (next.ownerUid && expiresAt) {
        await syncUserExpiry(next, expiresAt, {
          status: statusOf(next),
        });
        if (statusOf(next) === "expired") {
          await setUserForceLogout(next.ownerUid, "Tài khoản đã hết hạn sử dụng.");
        }
      }
    } catch (err) {
      setError(err.message || "Cập nhật key thất bại.");
    }
  };

  const updateKeyTextField = (item, field, value) => {
    const nextValue = value.trim();
    if (String(item[field] || "") === nextValue) return;
    updateKeyFields(item, { [field]: nextValue });
  };

  const updateKeyNumberField = (item, field, value) => {
    const nextValue = Math.max(1, Number(value || 1));
    if (Number(item[field] || 0) === nextValue) return;
    updateKeyFields(item, { [field]: nextValue });
  };

  const deleteKey = async (item) => {
    const ok = window.confirm(`Xóa key ${item.code}? Tài khoản khách đang gán key này sẽ bị thu hồi hạn dùng.`);
    if (!ok) return;

    setError("");
    try {
      await deleteDoc(doc(db, "licenseKeys", item.id));

      await revokeUserAccess(item.ownerUid, "Key đã bị xóa, tài khoản đã bị thu hồi quyền sử dụng.");
    } catch (err) {
      setError(err.message || "Xóa key thất bại.");
    }
  };

  return (
    <div style={S.root}>
      <div style={S.header}>
        <div>
          <div style={S.title}>Quản lý key phần mềm</div>
          <div style={S.sub}>Tạo key, kích hoạt và gia hạn thời gian sử dụng lưu trên Firestore.</div>
        </div>
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Tìm key, email, UID..."
          style={S.search}
        />
      </div>

      <div style={S.stats}>
        <Stat label="Tổng key" value={stats.total} />
        <Stat label="Đang dùng" value={stats.active} color="#047857" />
        <Stat label="Chưa kích hoạt" value={stats.unused} color="#475569" />
        <Stat label="Hết hạn" value={stats.expired} color="#b91c1c" />
        <Stat label="Tạm khóa" value={stats.paused} color="#b45309" />
      </div>

      <div style={S.form}>
        <Field label="Key">
          <div style={S.row}>
            <input value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} style={S.input} />
            <button style={S.ghostBtn} onClick={() => setForm({ ...form, code: makeKey() })}>Tạo mã</button>
          </div>
        </Field>
        <Field label="Email khách">
          <input value={form.ownerEmail} onChange={(e) => setForm({ ...form, ownerEmail: e.target.value })} style={S.input} />
        </Field>
        <Field label="Mật khẩu đăng nhập">
          <input
            type="text"
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            placeholder="Tối thiểu 6 ký tự"
            style={S.input}
          />
        </Field>
        <Field label="UID Firebase">
          <div style={S.row}>
            <input value={form.ownerUid} onChange={(e) => setForm({ ...form, ownerUid: e.target.value })} style={S.input} />
            <button type="button" disabled={findingUid || !form.ownerEmail.trim()} style={S.ghostBtn} onClick={fillUidFromEmail}>
              {findingUid ? "Đang tìm" : "Tìm UID"}
            </button>
            <button type="button" disabled={findingUid || !form.ownerEmail.trim()} style={S.ghostBtn} onClick={createOrFillAccount}>
              Tạo/Lấy TK
            </button>
          </div>
        </Field>
        <Field label="Gói">
          <input value={form.planName} onChange={(e) => setForm({ ...form, planName: e.target.value })} style={S.input} />
        </Field>
        <Field label="Số ngày">
          <input type="number" min="1" value={form.days} onChange={(e) => setForm({ ...form, days: e.target.value })} style={S.input} />
        </Field>
        <Field label="Ghi chú">
          <input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} style={S.input} />
        </Field>
        <button disabled={saving} onClick={createKey} style={{ ...S.primaryBtn, opacity: saving ? 0.55 : 1 }}>
          {saving ? "Đang lưu..." : "Thêm key"}
        </button>
      </div>

      {error && <div style={S.error}>⚠ {error}</div>}

      <div style={S.tableWrap}>
        <table style={S.table}>
          <thead>
            <tr>
              <th style={S.th}>Key</th>
              <th style={S.th}>Khách hàng</th>
              <th style={S.th}>Gói</th>
              <th style={S.th}>Trạng thái</th>
              <th style={S.th}>Hạn dùng</th>
              <th style={S.th}>Còn lại</th>
              <th style={S.th}>Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan="7" style={S.empty}>Đang tải key...</td></tr>}
            {!loading && filtered.length === 0 && <tr><td colSpan="7" style={S.empty}>Chưa có key nào</td></tr>}
            {filtered.map((item) => {
              const st = STATUS[statusOf(item)] || STATUS.unused;
              const left = daysLeft(item.expiresAt);
              return (
                <tr key={item.id}>
                  <td style={S.td}>
                    <input
                      defaultValue={item.code || ""}
                      placeholder="Mã key"
                      onBlur={(e) => updateKeyTextField(item, "code", e.target.value)}
                      style={{ ...S.inlineInput, ...S.codeInput }}
                    />
                    <input
                      defaultValue={item.note || ""}
                      placeholder="Ghi chú"
                      onBlur={(e) => updateKeyTextField(item, "note", e.target.value)}
                      style={S.inlineInput}
                    />
                  </td>
                  <td style={S.td}>
                    <input
                      defaultValue={item.ownerEmail || ""}
                      placeholder="Email khách"
                      onBlur={(e) => updateKeyTextField(item, "ownerEmail", e.target.value)}
                      style={S.inlineInput}
                    />
                    <input
                      defaultValue={item.ownerUid || ""}
                      placeholder="UID Firebase"
                      onBlur={(e) => updateKeyTextField(item, "ownerUid", e.target.value)}
                      style={{ ...S.inlineInput, ...S.inlineMonoInput }}
                    />
                  </td>
                  <td style={S.td}>
                    <input
                      defaultValue={item.planName || "Gói sử dụng"}
                      onBlur={(e) => updateKeyTextField(item, "planName", e.target.value || "Gói sử dụng")}
                      style={S.inlineInput}
                    />
                    <input
                      type="number"
                      min="1"
                      defaultValue={item.days || 30}
                      onBlur={(e) => updateKeyNumberField(item, "days", e.target.value)}
                      style={S.inlineInput}
                    />
                  </td>
                  <td style={S.td}>
                    <span style={S.badge(st)}>{st.label}</span>
                  </td>
                  <td style={S.td}>
                    <div style={left !== null && left <= 3 ? S.dangerText : S.strong}>{fmtDate(item.expiresAt)}</div>
                    <input type="date" defaultValue={toInputDate(item.expiresAt)} onChange={(e) => setExpiryDate(item, e.target.value)} style={S.dateInput} />
                  </td>
                  <td style={S.td}>
                    <div style={left !== null && left <= 3 ? S.daysPillDanger : S.daysPill}>
                      {expiryLabel(item.expiresAt)}
                    </div>
                    {item.ownerUid ? (
                      <div style={S.note}>Đã đồng bộ user</div>
                    ) : (
                      <div style={S.warnNote}>Thiếu UID nên app chưa hiện ngày</div>
                    )}
                  </td>
                  <td style={S.td}>
                    <div style={S.actions}>
                      <button style={S.smallPrimary} onClick={() => activateKey(item)}>Kích hoạt</button>
                      <button style={S.smallBtn} onClick={() => extendKey(item, 7)}>+7 ngày</button>
                      <button style={S.smallBtn} onClick={() => extendKey(item, 30)}>+30 ngày</button>
                      <button style={S.smallBtn} onClick={() => extendKey(item, 365)}>+365 ngày</button>
                      <button style={S.smallBtn} onClick={() => updateKeyFields(item, {})}>Đồng bộ user</button>
                      <button style={S.warnBtn} onClick={() => setStatus(item, "paused")}>Tạm khóa</button>
                      <button style={S.smallBtn} onClick={() => setStatus(item, "active")}>Mở lại</button>
                      <button style={S.dangerBtn} onClick={() => deleteKey(item)}>Xóa</button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Field({ label, children }) {
  return (
    <label style={S.field}>
      <span style={S.label}>{label}</span>
      {children}
    </label>
  );
}

function Stat({ label, value, color = "#0f172a" }) {
  return (
    <div style={S.stat}>
      <span style={S.statLabel}>{label}</span>
      <span style={{ ...S.statValue, color }}>{value}</span>
    </div>
  );
}

const S = {
  root: { display: "flex", flexDirection: "column", gap: 12, height: "100%", overflow: "hidden" },
  header: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, padding: "14px 16px", border: "1px solid #e5e7eb", borderRadius: 8, background: "#fff" },
  title: { fontSize: 17, fontWeight: 900, color: "#0f172a" },
  sub: { marginTop: 3, fontSize: 12.5, color: "#64748b" },
  search: { width: 280, height: 36, border: "1px solid #dbe3ef", borderRadius: 8, padding: "0 11px", outline: "none" },
  stats: { display: "grid", gridTemplateColumns: "repeat(5, minmax(120px, 1fr))", gap: 10 },
  stat: { border: "1px solid #e5e7eb", borderRadius: 8, background: "#fff", padding: "11px 12px" },
  statLabel: { display: "block", color: "#64748b", fontSize: 11, fontWeight: 800 },
  statValue: { display: "block", marginTop: 4, fontSize: 22, fontWeight: 950, lineHeight: 1 },
  form: { display: "grid", gridTemplateColumns: "1.1fr 1fr 1fr 1.8fr 1fr 90px 1fr auto", gap: 8, alignItems: "end", border: "1px solid #e5e7eb", borderRadius: 8, background: "#fff", padding: 12 },
  field: { display: "flex", flexDirection: "column", gap: 5, minWidth: 0 },
  label: { color: "#64748b", fontSize: 11, fontWeight: 850 },
  row: { display: "flex", gap: 6 },
  input: { width: "100%", height: 34, border: "1px solid #dbe3ef", borderRadius: 8, padding: "0 10px", outline: "none", minWidth: 0 },
  inlineInput: { width: "100%", height: 30, border: "1px solid #e2e8f0", borderRadius: 7, padding: "0 8px", outline: "none", minWidth: 0, color: "#0f172a", fontWeight: 750, marginBottom: 5 },
  inlineMonoInput: { color: "#64748b", fontSize: 11, fontFamily: "Consolas, monospace", fontWeight: 650 },
  codeInput: { fontFamily: "Consolas, monospace", fontSize: 13, fontWeight: 900 },
  primaryBtn: { height: 34, border: "none", borderRadius: 8, background: "#2563eb", color: "#fff", padding: "0 14px", fontWeight: 900, cursor: "pointer" },
  ghostBtn: { height: 34, border: "1px solid #dbe3ef", borderRadius: 8, background: "#fff", color: "#2563eb", padding: "0 10px", fontWeight: 850, cursor: "pointer", whiteSpace: "nowrap" },
  error: { padding: "9px 11px", border: "1px solid #fecaca", background: "#fef2f2", color: "#b91c1c", borderRadius: 8, fontSize: 12.5 },
  tableWrap: { flex: 1, minHeight: 0, overflow: "auto", border: "1px solid #e5e7eb", borderRadius: 8, background: "#fff" },
  table: { width: "100%", borderCollapse: "collapse", fontSize: 12.5 },
  th: { position: "sticky", top: 0, zIndex: 1, textAlign: "left", background: "#f8fafc", color: "#64748b", borderBottom: "1px solid #e5e7eb", padding: "10px 12px", fontSize: 11, textTransform: "uppercase" },
  td: { borderBottom: "1px solid #f1f5f9", padding: "10px 12px", verticalAlign: "top", color: "#334155" },
  empty: { padding: 30, textAlign: "center", color: "#94a3b8" },
  code: { fontFamily: "Consolas, monospace", fontSize: 13, fontWeight: 900, color: "#0f172a" },
  note: { marginTop: 3, color: "#94a3b8", fontSize: 11 },
  strong: { fontWeight: 850, color: "#0f172a" },
  mono: { marginTop: 3, color: "#64748b", fontSize: 11, fontFamily: "Consolas, monospace" },
  dangerText: { fontWeight: 900, color: "#b91c1c" },
  warnNote: { marginTop: 5, color: "#b45309", fontSize: 11, fontWeight: 700 },
  daysPill: { display: "inline-flex", alignItems: "center", height: 28, borderRadius: 999, padding: "0 10px", background: "#ecfdf5", color: "#047857", border: "1px solid #a7f3d0", fontWeight: 900, whiteSpace: "nowrap" },
  daysPillDanger: { display: "inline-flex", alignItems: "center", height: 28, borderRadius: 999, padding: "0 10px", background: "#fef2f2", color: "#b91c1c", border: "1px solid #fecaca", fontWeight: 900, whiteSpace: "nowrap" },
  badge: (st) => ({ display: "inline-flex", padding: "3px 8px", borderRadius: 999, background: st.bg, border: `1px solid ${st.border}`, color: st.color, fontSize: 11, fontWeight: 900 }),
  dateInput: { marginTop: 6, height: 30, border: "1px solid #dbe3ef", borderRadius: 7, padding: "0 8px", fontSize: 12 },
  actions: { display: "flex", flexWrap: "wrap", gap: 6, maxWidth: 360 },
  smallPrimary: { height: 28, border: "none", borderRadius: 7, background: "#2563eb", color: "#fff", padding: "0 9px", fontSize: 11.5, fontWeight: 850, cursor: "pointer" },
  smallBtn: { height: 28, border: "1px solid #dbe3ef", borderRadius: 7, background: "#fff", color: "#334155", padding: "0 9px", fontSize: 11.5, fontWeight: 800, cursor: "pointer" },
  warnBtn: { height: 28, border: "1px solid #fde68a", borderRadius: 7, background: "#fffbeb", color: "#b45309", padding: "0 9px", fontSize: 11.5, fontWeight: 850, cursor: "pointer" },
  dangerBtn: { height: 28, border: "1px solid #fecaca", borderRadius: 7, background: "#fef2f2", color: "#b91c1c", padding: "0 9px", fontSize: 11.5, fontWeight: 850, cursor: "pointer" },
};
