// AuthContext.jsx
import React, { createContext, useContext, useEffect, useState, useRef } from "react";
import { signInWithEmailAndPassword, signOut, onAuthStateChanged } from "firebase/auth";
import { doc, setDoc, onSnapshot } from "firebase/firestore";
import { auth, db } from "./firebase"; // thêm db
import { useStore } from "./store/useStore";

const AuthContext = createContext(null);

// Tạo sessionId ngẫu nhiên, lưu vào sessionStorage (tồn tại suốt tab)
function getOrCreateSessionId() {
  let sid = sessionStorage.getItem("sessionId");
  if (!sid) {
    sid = crypto.randomUUID();
    sessionStorage.setItem("sessionId", sid);
  }
  return sid;
}

export function AuthProvider({ children }) {
  const [user,          setUser]          = useState(null);
  const [loading,       setLoading]       = useState(true);
  const [userInfo,      setUserInfo]      = useState(null);
  const [kickedOut,     setKickedOut]     = useState(false); // hiển thị thông báo
  const sessionIdRef    = useRef(getOrCreateSessionId());
  const unsubSessionRef = useRef(null); // listener Firestore

  // Lắng nghe auth state
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setLoading(false);
      if (!u) {
        setUserInfo(null);
        // Huỷ listener Firestore khi logout
        unsubSessionRef.current?.();
        unsubSessionRef.current = null;
      }
    });
    return unsub;
  }, []);

  // Khi có user → bắt đầu lắng nghe sessionId trên Firestore
  useEffect(() => {
    if (!user) return;

    const sessionDocRef = doc(db, "sessions", user.uid);

    // Lắng nghe realtime
    const unsubFirestore = onSnapshot(sessionDocRef, (snap) => {
      if (!snap.exists()) return;

      const { sessionId } = snap.data();

      // Nếu sessionId trên Firestore khác với tab hiện tại → bị đá
      if (sessionId !== sessionIdRef.current) {
        setKickedOut(true);
        signOut(auth);
        useStore.getState().setAccounts([]);
        useStore.getState().setSelectedAccountIds([]);
      }
    });

    unsubSessionRef.current = unsubFirestore;
    return () => unsubFirestore();
  }, [user]);

  const login = async (email, password) => {
    const cred = await signInWithEmailAndPassword(auth, email, password);

    // Ghi sessionId mới lên Firestore → đá thiết bị cũ
    const sessionDocRef = doc(db, "sessions", cred.user.uid);
    await setDoc(sessionDocRef, {
      sessionId: sessionIdRef.current,
      loginAt:   new Date().toISOString(),
    });

    setKickedOut(false);
    return cred;
  };

  const logout = async () => {
    if (user) {
      // Xoá sessionId khỏi Firestore khi tự logout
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