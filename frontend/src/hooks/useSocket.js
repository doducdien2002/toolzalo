import { useEffect, useState, useRef } from "react";
import { io } from "socket.io-client";

const BACKEND_URL = "https://toolzalo.onrender.com";

// Ping health trước khi connect socket, chờ backend wake up nếu đang sleep
async function waitForBackend(maxTries = 15, intervalMs = 3000) {
  for (let i = 0; i < maxTries; i++) {
    try {
      const res = await fetch(`${BACKEND_URL}/health`, {
        signal: AbortSignal.timeout(5000),
      });
      if (res.ok) return true;
    } catch {}
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  return false;
}

export function useSocket() {
  const [socket, setSocket] = useState(null);
  const [status, setStatus] = useState("connecting"); // connecting | ready | error
  const socketRef = useRef(null);

  useEffect(() => {
    let cancelled = false;

    const init = async () => {
      setStatus("connecting");

      const ok = await waitForBackend();
      if (cancelled) return;

      if (!ok) {
        setStatus("error");
        return;
      }

      const s = io(BACKEND_URL, {
        transports: ["websocket", "polling"], // fallback sang polling nếu ws fail
        reconnectionAttempts: 10,
        reconnectionDelay: 2000,
        timeout: 20000,
      });

      s.on("connect", () => setStatus("ready"));
      s.on("disconnect", () => setStatus("connecting"));
      s.on("connect_error", () => setStatus("connecting"));

      socketRef.current = s;
      setSocket(s);
    };

    init();

    return () => {
      cancelled = true;
      socketRef.current?.disconnect();
    };
  }, []);

  return { socket, status };
}