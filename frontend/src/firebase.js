import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

// ⚠️ Thay bằng config Firebase project của bạn
// Firebase Console → Project Settings → Your apps → SDK setup
const firebaseConfig = {
  apiKey: "AIzaSyCigEK4XzlOPXusqyuQC3cUrzAH4PWbfD4",
  authDomain: "toolzalo2026.firebaseapp.com",
  projectId: "toolzalo2026",
  storageBucket: "toolzalo2026.firebasestorage.app",
  messagingSenderId: "817291240368",
  appId: "1:817291240368:web:b11082a84baa9ca53a6c75",
  measurementId: "G-J1QS0PCWG5"
};

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db   = getFirestore(app);
