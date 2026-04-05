import { useEffect, useState } from "react";
import { io } from "socket.io-client";

const BACKEND_URL = "https://toolzalo.onrender.com";

export function useSocket() {
  const [socket, setSocket] = useState(null);

  useEffect(() => {
    const s = io(BACKEND_URL);
    setSocket(s);
    return () => s.disconnect();
  }, []);

  return socket;
}