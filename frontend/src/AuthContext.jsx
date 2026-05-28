// AuthContext.jsx
import React, { createContext, useContext, useEffect, useState, useRef } from "react";
import { signInWithEmailAndPassword, signOut, onAuthStateChanged } from "firebase/auth";
import { doc, setDoc, onSnapshot } from "firebase/firestore";
import { auth, db } from "./firebase";
import { useStore } from "./store/useStore";

const AuthContext = createContext(null);

function getOrCreateSessionId() {
  let sid = sessionStorage.getItem("sessionId");
  if (!sid) {
    sid = crypto.randomUUID();
    sessionStorage.setItem("sessionId", sid);
  }
  return sid;
}

export function AuthProvider({ children }) {
  const [user,      setUser]      = useState(null);
  const [loading,   setLoading]   = useState(true);
  const [userInfo,  setUserInfo]  = useState(null);
  const [kickedOut, setKickedOut] = useState(false);

  const sessionIdRef    = useRef(getOrCreateSessionId());
  const unsubSessionRef = useRef(null);
  const isLoggingInRef  = useRef(false);

  // Lắng nghe auth state
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setLoading(false);
      if (!u) {
        setUserInfo(null);
        unsubSessionRef.current?.();
        unsubSessionRef.current = null;
      }
    });
    return unsub;
  }, []);

  // ── FIX: Khi có user → gọi setCurrentUid để load sentLog + fetchAccounts ──
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!user) return;

    setDoc(doc(db, "users", user.uid), {
      email: user.email || "",
      displayName: user.displayName || user.email?.split("@")[0] || "",
      lastSeenAt: new Date().toISOString(),
    }, { merge: true }).catch((err) => {
      console.error("[AuthProvider] Không thể cập nhật user profile:", err.message);
    });

    // Set uid vào store để fetchMembers biết dùng uid nào khi load Firestore
    useStore.getState().setCurrentUid(user.uid);
    useStore.getState().fetchAccounts(user.uid);
    useStore.getState().loadBatchConfig(user.uid);
  }, [user]);
  // ─────────────────────────────────────────────────────────────────────────

  // Khi có user → lắng nghe sessionId trên Firestore
  useEffect(() => {
    if (!user) return;

    const sessionDocRef = doc(db, "sessions", user.uid);
    let initialized = false;

    const unsubFirestore = onSnapshot(
      sessionDocRef,
      { includeMetadataChanges: false },
      (snap) => {
        if (!snap.exists()) return;

        // Bỏ qua snapshot từ cache local — chỉ xử lý data từ server
        if (snap.metadata.fromCache) return;

        // Lần đầu nhận từ server → lưu làm baseline, không kick
        if (!initialized) {
          initialized = true;
          return;
        }

        // Đang trong quá trình login → bỏ qua
        if (isLoggingInRef.current) return;

        const { sessionId } = snap.data();

        if (sessionId && sessionId !== sessionIdRef.current) {
          setKickedOut(true);
          signOut(auth);
          useStore.getState().setAccounts([]);
          useStore.getState().setSelectedAccountIds([]);
        }
      }
    );

    unsubSessionRef.current = unsubFirestore;
    return () => unsubFirestore();
  }, [user]);

  useEffect(() => {
    if (!user) return;

    const userDocRef = doc(db, "users", user.uid);
    const unsubUser = onSnapshot(
      userDocRef,
      (snap) => {
        const data = snap.exists() ? snap.data() : {};
        setUserInfo({
          uid: user.uid,
          email: user.email,
          displayName: user.displayName,
          ...data,
        });
      },
      () => {
        setUserInfo({
          uid: user.uid,
          email: user.email,
          displayName: user.displayName,
        });
      }
    );

    return () => unsubUser();
  }, [user]);

  const login = async (email, password) => {
    isLoggingInRef.current = true;

    try {
      const cred = await signInWithEmailAndPassword(auth, email, password);

      const sessionDocRef = doc(db, "sessions", cred.user.uid);
      await setDoc(sessionDocRef, {
        sessionId: sessionIdRef.current,
        loginAt:   new Date().toISOString(),
      });

      setKickedOut(false);
      return cred;
    } finally {
      // Tăng lên 3s để tránh race condition khi Firestore snapshot về chậm
      setTimeout(() => { isLoggingInRef.current = false; }, 3000);
    }
  };

  const logout = async () => {
    if (user) {
      const sessionDocRef = doc(db, "sessions", user.uid);
      await setDoc(sessionDocRef, { sessionId: null });
    }
    await signOut(auth);
    useStore.getState().setAccounts([]);
    useStore.getState().setSelectedAccountIds([]);
  };

  return (
    <AuthContext.Provider value={{ user, loading, userInfo, login, logout, kickedOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
