import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

// ⚠️ Thay bằng config Firebase project của bạn
// Firebase Console → Project Settings → Your apps → SDK setup
const firebaseConfig = {
  apiKey: "AIzaSyCXpY8W87hBywWzW4sCOyjASDCTIHEU5KQ",
  authDomain: "toolzalo.firebaseapp.com",
  projectId: "toolzalo",
  storageBucket: "toolzalo.firebasestorage.app",
  messagingSenderId: "13921214521",
  appId: "1:13921214521:web:96ae82548618b6e4a82de8",
  measurementId: "G-HW126L6MQ9"
};
const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db   = getFirestore(app);
