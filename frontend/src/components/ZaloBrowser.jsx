
import { useStore } from "../store/useStore";
import axios from "axios";
import React, { useState, useCallback, useEffect, useRef, useMemo } from "react";
const API = `${"https://toolzalo.onrender.com"}/api`;

function timeAgo(ts) {
  if (!ts || ts <= 0) return "";
  const ms = ts < 1e12 ? ts * 1000 : ts;
  const diff = Math.floor((Date.now() - ms) / 1000);
  if (diff < 60) return "vừa xong";
  if (diff < 3600) return `${Math.floor(diff / 60)} phút`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} giờ`;
  return `${Math.floor(diff / 86400)} ngày`;
}

function formatTime(ts) {
  if (!ts || ts <= 0) return "";
  const ms = ts < 1e12 ? ts * 1000 : ts;
  const d = new Date(ms);
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

function Avatar({ src, name, size = 40, style = {} }) {
  const [err, setErr] = useState(false);
  const bg = ["#1a73e8", "#e91e63", "#4caf50", "#ff9800", "#9c27b0", "#00bcd4"];
  const color = bg[(name?.charCodeAt(0) || 0) % bg.length];

  if (src && !err) {
    return (
      <img
        src={src}
        alt=""
        onError={() => setErr(true)}
        style={{
          width: size,
          height: size,
          borderRadius: "50%",
          objectFit: "cover",
          flexShrink: 0,
          ...style,
        }}
      />
    );
  }

  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: "50%",
        background: color,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        color: "#fff",
        fontSize: size * 0.4,
        fontWeight: 700,
        flexShrink: 0,
        ...style,
      }}
    >
      {name?.[0]?.toUpperCase() || "?"}
    </div>
  );
}

function ChatPanel({ socket, conv, accountId, accountName }) {
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [input, setInput] = useState("");
  const [error, setError] = useState(null);
  const bottomRef = useRef(null);

  const fetchMessages = useCallback(async () => {
    if (!conv || !accountId) return;
    setLoading(true);
    setError(null);

    try {
      const res = await axios.get(`${API}/chat/messages`, {
        params: {
          accountId,
          threadId: conv.threadId,
          type: conv.type,
          limit: 50,
        },
        timeout: 10000,
      });

      if (res.data?.success) {
        setMessages(res.data.messages || []);
      }
    } catch (err) {
      setError(err?.response?.data?.error || "Không tải được tin nhắn.");
    } finally {
      setLoading(false);
    }
  }, [conv, accountId]);

  useEffect(() => {
    setMessages([]);
    setInput("");
    fetchMessages();
  }, [fetchMessages]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  useEffect(() => {
    if (!socket || !conv || !accountId) return;

    const handler = ({ accountId: msgAccountId, threadId, message }) => {
      if (
        String(msgAccountId) === String(accountId) &&
        String(threadId) === String(conv.threadId)
      ) {
        setMessages(prev => {
          const exists = prev.some(m => m.msgId && message?.msgId && m.msgId === message.msgId);
          if (exists) return prev;
          return [...prev, message];
        });
      }
    };

    socket.on("chat:message", handler);
    return () => socket.off("chat:message", handler);
  }, [socket, conv, accountId]);

  const handleSend = async () => {
    const text = input.trim();
    if (!text || sending || !conv || !accountId) return;

    setSending(true);

    const tempMsg = {
      msgId: `tmp_${Date.now()}`,
      content: text,
      isMe: true,
      timestamp: Date.now(),
      formattedTime: formatTime(Date.now()),
      senderName: accountName,
    };

    setMessages(prev => [...prev, tempMsg]);
    setInput("");

    try {
      const res = await axios.post(`${API}/chat/send`, {
        accountId,
        threadId: conv.threadId,
        type: conv.type,
        message: text,
      });

      if (res.data?.message) {
        setMessages(prev => prev.map(m => (m.msgId === tempMsg.msgId ? res.data.message : m)));
      }
    } catch (err) {
      setMessages(prev => prev.filter(m => m.msgId !== tempMsg.msgId));
      setError("Gửi thất bại: " + (err?.response?.data?.error || err.message));
    } finally {
      setSending(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  if (!conv) {
    return (
      <div style={S.emptyPanel}>
        <div style={{ fontSize: 56, marginBottom: 16 }}>💬</div>
        <p style={{ fontSize: 15, color: "#aaa", fontWeight: 500 }}>
          Chọn một hội thoại bên trái để chat
        </p>
        <p style={{ fontSize: 13, color: "#ccc", marginTop: 6 }}>
          Click vào nick hoặc nhóm để bắt đầu
        </p>
      </div>
    );
  }

  return (
    <div style={S.chatPanel}>
      <div style={S.chatHeader}>
        <Avatar src={conv.avatar} name={conv.name} size={38} />
        <div style={{ flex: 1, minWidth: 0, marginLeft: 10 }}>
          <div style={{ fontWeight: 600, fontSize: 14, color: "#111", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
            {conv.name}
          </div>
          <div style={{ fontSize: 11, color: "#888" }}>
            {conv.type === "group" ? "Nhóm" : "Cá nhân"} · via {conv.ownerName}
          </div>
        </div>
        <button onClick={fetchMessages} style={S.iconBtn} title="Tải lại">🔄</button>
      </div>

      <div style={S.msgList}>
        {loading && (
          <div style={{ textAlign: "center", padding: 40, color: "#aaa", fontSize: 13 }}>
            ⏳ Đang tải tin nhắn...
          </div>
        )}

        {!loading && messages.length === 0 && (
          <div style={{ textAlign: "center", padding: 40, color: "#ccc", fontSize: 13 }}>
            Chưa có tin nhắn nào
          </div>
        )}

        {messages.map((msg, idx) => (
          <div
            key={msg.msgId || idx}
            style={{
              display: "flex",
              flexDirection: msg.isMe ? "row-reverse" : "row",
              alignItems: "flex-end",
              marginBottom: 8,
              gap: 6,
            }}
          >
            {!msg.isMe && <Avatar src={conv.avatar} name={msg.senderName || conv.name} size={28} />}
            <div style={{ maxWidth: "65%" }}>
              {!msg.isMe && conv.type === "group" && (
                <div style={{ fontSize: 11, color: "#888", marginBottom: 2, paddingLeft: 4 }}>
                  {msg.senderName}
                </div>
              )}
              <div
                style={{
                  background: msg.isMe ? "#0068ff" : "#f0f0f0",
                  color: msg.isMe ? "#fff" : "#111",
                  borderRadius: msg.isMe ? "18px 18px 4px 18px" : "18px 18px 18px 4px",
                  padding: "8px 12px",
                  fontSize: 14,
                  lineHeight: 1.5,
                  wordBreak: "break-word",
                }}
              >
                {msg.isRecalled
                  ? <em style={{ color: msg.isMe ? "rgba(255,255,255,0.7)" : "#aaa" }}>Tin nhắn đã thu hồi</em>
                  : msg.content || <em style={{ opacity: 0.6 }}>[Ảnh / Tệp]</em>}
              </div>
              <div style={{ fontSize: 10, color: "#bbb", textAlign: msg.isMe ? "right" : "left", marginTop: 3 }}>
                {msg.formattedTime || formatTime(msg.timestamp)}
              </div>
            </div>
          </div>
        ))}

        <div ref={bottomRef} />
      </div>

      {error && (
        <div style={{ padding: "6px 12px", background: "#fff3f3", color: "#e53935", fontSize: 12, borderTop: "1px solid #ffd0d0" }}>
          ⚠️ {error}
        </div>
      )}

      <div style={S.inputBar}>
        <textarea
          value={input}
          onChange={e => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Nhập tin nhắn... (Enter để gửi)"
          rows={1}
          style={S.textarea}
        />
        <button
          onClick={handleSend}
          disabled={!input.trim() || sending}
          style={{
            ...S.sendBtn,
            opacity: (!input.trim() || sending) ? 0.4 : 1,
          }}
        >
          {sending ? "⏳" : "➤"}
        </button>
      </div>
    </div>
  );
}

function ConversationList({ socket, accounts, activeConv, onSelect }) {
  const [tab, setTab] = useState("user");
  const [conversations, setConversations] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
const [search, setSearch] = useState("");

const accountIds = useMemo(
  () => accounts.map(a => a.accountId).filter(Boolean),
  [accounts]
);
  const fetchConversations = useCallback(async () => {
    if (!accountIds.length) return;
    setLoading(true);
    setError(null);

    try {
      const res = await axios.get(`${API}/chat/conversations`, {
        params: {
          accountIds: accountIds.join(","),
          type: tab,
          limit: 50,
        },
        timeout: 15000,
      });

      if (res.data?.success) {
        setConversations(res.data.conversations || []);
      } else {
        setError("Không tải được danh sách hội thoại.");
      }
    } catch (err) {
      setError(err?.response?.data?.error || "Lỗi kết nối server.");
    } finally {
      setLoading(false);
    }
  }, [accountIds.join(","), tab]); // eslint-disable-line



useEffect(() => {
  setConversations([]);
  setError(null);

  if (!accountIds.length) return;

  fetchConversations();
}, [tab, accountIds.join(",")]); // eslint-disable-line
useEffect(() => {
  if (!socket) return;

  const handler = ({ accountId, threadId, message }) => {
    const owner = accounts.find(a => String(a.accountId) === String(accountId));
    if (!owner) return;

    setConversations(prev => {
      const idx = prev.findIndex(c =>
        String(c.ownerAccountId) === String(accountId) &&
        String(c.threadId) === String(threadId)
      );

      const lastMessage = {
        content: message?.content || "",
        timestamp: message?.timestamp || Date.now(),
      };

      if (idx >= 0) {
        const current = prev[idx];
        return [
          {
            ...current,
            lastMessage,
          },
          ...prev.filter((_, i) => i !== idx),
        ];
      }

      return [
        {
          threadId,
          type: message?.type || "user",
          name:
            message?.receiverName ||
            message?.memberName ||
            message?.senderName ||
            String(threadId),
          avatar: "",
          ownerAccountId: accountId,
          ownerName: owner.name || owner.phone || accountId,
          unreadCount: 0,
          lastMessage,
        },
        ...prev,
      ];
    });
  };

  socket.on("chat:message", handler);
  return () => socket.off("chat:message", handler);
}, [socket, accounts]);
  const filtered = conversations.filter(c =>
    !search || c.name?.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div style={S.convPanel}>
      <div style={S.pillRow}>
        {accounts.map(a => (
          <span key={a.accountId} style={S.pill}>
            {a.name || a.phone || a.accountId}
          </span>
        ))}
      <button onClick={fetchConversations} style={S.refreshBtn} disabled={loading} title="Tải lại">
  {loading ? "⏳" : "🔄"}
</button>
      </div>

      <div style={S.tabRow}>
        <button style={{ ...S.tab, ...(tab === "user" ? S.tabActive : {}) }} onClick={() => setTab("user")}>Cá nhân</button>
        <button style={{ ...S.tab, ...(tab === "group" ? S.tabActive : {}) }} onClick={() => setTab("group")}>Nhóm</button>
      </div>

      <div style={S.searchWrap}>
        <span style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", fontSize: 14, color: "#bbb" }}>🔍</span>
        <input
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder={tab === "group" ? "Tìm nhóm theo tên..." : "Tìm bạn bè theo tên, SĐT..."}
          style={S.searchInput}
        />
      </div>

      <div style={S.convList}>
        {loading && (
          <div style={{ textAlign: "center", padding: 32, color: "#aaa", fontSize: 13 }}>
            ⏳ Đang tải...
          </div>
        )}

        {!loading && !filtered.length && !error && (
          <div style={{ textAlign: "center", padding: 32, color: "#ccc", fontSize: 13 }}>
            {search ? "Không tìm thấy" : "Chưa có hội thoại nào"}
          </div>
        )}

        {!loading && error && (
          <div style={{ padding: 16, color: "#e53935", fontSize: 12, textAlign: "center" }}>
            ⚠️ {error}
            <br />
            <button onClick={fetchConversations} style={{ marginTop: 8, fontSize: 12, padding: "4px 10px", borderRadius: 6, border: "1px solid #ccc", cursor: "pointer", background: "none" }}>
              🔄 Thử lại
            </button>
          </div>
        )}

        {filtered.map(conv => {
          const isActive = activeConv?.threadId === conv.threadId && activeConv?.ownerAccountId === conv.ownerAccountId;

          return (
            <div
              key={`${conv.ownerAccountId}_${conv.threadId}`}
              onClick={() => onSelect(conv)}
              style={{
                ...S.convItem,
                ...(isActive ? S.convItemActive : {}),
              }}
            >
              <div style={{ position: "relative", flexShrink: 0 }}>
                <Avatar src={conv.avatar} name={conv.name} size={44} />
                {conv.unreadCount > 0 && (
                  <span style={S.badge}>{conv.unreadCount > 99 ? "99+" : conv.unreadCount}</span>
                )}
              </div>
              <div style={{ flex: 1, minWidth: 0, marginLeft: 10 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                  <span style={{ fontWeight: conv.unreadCount > 0 ? 700 : 500, fontSize: 14, color: "#111", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: 130 }}>
                    {conv.name}
                  </span>
                  <span style={{ fontSize: 11, color: "#bbb", flexShrink: 0, marginLeft: 4 }}>
                    {timeAgo(conv.lastMessage?.timestamp)}
                  </span>
                </div>
                <div style={{ fontSize: 12, color: "#999", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                  {conv.lastMessage?.content || "—"}
                </div>
                <div style={{ fontSize: 10, color: "#ccc", marginTop: 1 }}>
                  via {conv.ownerName}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function ZaloBrowser({ socket }) {
  const storeAccounts = useStore((s) => s.accounts);

  const [backendAccounts, setBackendAccounts] = useState([]);
  const [fetching, setFetching] = useState(false);
  const [, setFetchError] = useState(null);
  const [retryCount, setRetryCount] = useState(0);

  const [mode, setMode] = useState("browser");

  const [activeId, setActiveId] = useState(null);
  const [iframeUrl, setIframeUrl] = useState(null);
  const [loadingId, setLoadingId] = useState(null);
  const [iframeLoading, setIframeLoading] = useState(false);
  const [iframeError, setIframeError] = useState(false);
  const [browserError, setBrowserError] = useState(null);
  const iframeRef = useRef(null);

  const [activeConv, setActiveConv] = useState(null);
  const [selectedAccIds, setSelectedAccIds] = useState([]);

  const fetchBackendAccounts = useCallback(async () => {
    setFetching(true);
    setFetchError(null);

    try {
      const res = await axios.get(`${API}/accounts`, { timeout: 8000 });

      if (res.data?.success && res.data.accounts?.length > 0) {
        setBackendAccounts(res.data.accounts);
        setSelectedAccIds(res.data.accounts.map(a => a.accountId));
      } else {
        setBackendAccounts([]);
        setFetchError("Server đang khởi động, vui lòng nhấn 🔄 thử lại sau vài giây.");
      }
    } catch {
      setFetchError("Không kết nối được server. Nhấn 🔄 để thử lại.");
    } finally {
      setFetching(false);
    }
  }, []);

  useEffect(() => {
    if (backendAccounts.length > 0) return;
    if (retryCount >= 5) return;

    const timer = setTimeout(() => {
      setRetryCount(c => c + 1);
      fetchBackendAccounts();
    }, retryCount === 0 ? 0 : 3000);

    return () => clearTimeout(timer);
  }, [retryCount, backendAccounts.length]); // eslint-disable-line

const accounts = useMemo(() => {
  if (backendAccounts.length > 0) {
    return backendAccounts.map(backendAcc => {
      const storeAcc = storeAccounts.find(
        s => s.phone === backendAcc.phone || s.name === backendAcc.name
      );

      return {
        ...backendAcc,
        accountId: backendAcc.accountId || storeAcc?.accountId,
        avatar: backendAcc.avatar || storeAcc?.avatar || "",
      };
    });
  }

  return storeAccounts.map(acc => ({
    accountId: acc.accountId,
    name: acc.name,
    phone: acc.phone,
    avatar: acc.avatar || "",
    status: acc.status || "Live",
  }));
}, [backendAccounts, storeAccounts]);

useEffect(() => {
  if (!selectedAccIds.length && accounts.length > 0) {
    setSelectedAccIds(accounts.map(a => a.accountId).filter(Boolean));
  }
}, [accounts, selectedAccIds.length]);
  const handleRetry = () => {
    setRetryCount(0);
    setBackendAccounts([]);
  };

  const handleOpenZalo = useCallback(async (acc) => {
    if (loadingId) return;

    setLoadingId(acc.accountId);
    setBrowserError(null);
    setIframeError(false);

    try {
      const res = await axios.post(`${API}/accounts/${acc.accountId}/open-zalo`);

      if (res.data?.success) {
        setActiveId(acc.accountId);
        setIframeLoading(true);
        setIframeError(false);

        const url = res.data.url;
        const sep = url.includes("?") ? "&" : "?";
        setIframeUrl(`${url}${sep}_t=${Date.now()}`);
      } else {
        setBrowserError(res.data?.error || "Không thể mở Zalo cho tài khoản này.");
      }
    } catch (err) {
      setBrowserError(err?.response?.data?.error || "Lỗi kết nối server.");
    } finally {
      setLoadingId(null);
    }
  }, [loadingId]);

  const handleOpenNewTab = useCallback(async (acc, e) => {
    e.stopPropagation();

    try {
      const res = await axios.post(`${API}/accounts/${acc.accountId}/open-zalo`);
      if (res.data?.success) window.open(res.data.url, "_blank");
    } catch (err) {
      console.error("open new tab error:", err.message);
    }
  }, []);

  const handleIframeLoad = () => {
    try {
      const iframe = iframeRef.current;
      if (iframe) {
        const doc = iframe.contentDocument || iframe.contentWindow?.document;
        if (!doc || doc.body === null) setIframeError(true);
      }
    } catch {
      // cross-origin normal
    }

    setIframeLoading(false);
  };

  const handleIframeError = () => {
    setIframeLoading(false);
    setIframeError(true);
  };

  const handleClose = () => {
    setIframeUrl(null);
    setActiveId(null);
    setIframeError(false);
    setIframeLoading(false);
  };

  const activeAcc = accounts.find(a => a.accountId === activeId);
  const chatAccounts = accounts.filter(a => selectedAccIds.includes(a.accountId));

  return (
    <div style={S.root}>
      <aside style={S.sidebar}>
        <div style={S.modeBar}>
          <button
            style={{ ...S.modeBtn, ...(mode === "browser" ? S.modeBtnActive : {}) }}
            onClick={() => setMode("browser")}
          >
            🌐 Browser
          </button>
          <button
            style={{ ...S.modeBtn, ...(mode === "chat" ? S.modeBtnActive : {}) }}
            onClick={() => setMode("chat")}
          >
            💬 Chat
          </button>
        </div>

        <div style={S.sidebarHeader}>
          <span style={S.sidebarTitle}>
            {mode === "browser" ? "🌐 Trình duyệt Zalo" : "💬 Chat Zalo"}
          </span>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span style={S.countBadge}>{accounts.length} nick</span>
            <button
              onClick={handleRetry}
              disabled={fetching}
              title="Tải lại danh sách"
              style={{
                background: "none",
                border: "none",
                cursor: fetching ? "default" : "pointer",
                fontSize: 14,
                opacity: fetching ? 0.4 : 1,
                padding: "0 2px",
              }}
            >
              {fetching ? "⏳" : "🔄"}
            </button>
          </div>
        </div>

        {mode === "browser" && (
          <>
            {fetching ? (
              <div style={S.empty}>
                <span style={{ fontSize: 24 }}>⏳</span>
                <p style={{ fontSize: 12, color: "#888" }}>
                  Đang tải... {retryCount > 0 ? `(lần ${retryCount}/5)` : ""}
                </p>
              </div>
            ) : accounts.length === 0 ? (
              <div style={S.empty}>
                <span>👤</span>
                <p>Chưa có tài khoản nào</p>
                {retryCount >= 5 && (
                  <button onClick={handleRetry} style={{ marginTop: 8, fontSize: 12, padding: "4px 10px", borderRadius: 6, border: "1px solid #ccc", cursor: "pointer", background: "none" }}>
                    🔄 Thử lại
                  </button>
                )}
              </div>
            ) : (
              <ul style={{ listStyle: "none", margin: 0, padding: "4px 0", overflowY: "auto", flex: 1 }}>
                {accounts.map((acc) => {
                  const isActive = acc.accountId === activeId;
                  const isLoading = acc.accountId === loadingId;

                  return (
                    <li
                      key={acc.accountId}
                      onClick={() => handleOpenZalo(acc)}
                      title={`Mở Zalo: ${acc.name}`}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        padding: "10px 12px",
                        cursor: "pointer",
                        gap: 10,
                        borderBottom: "1px solid #f0f0f0",
                        background: isActive ? "#e8f0fe" : "transparent",
                        transition: "background 0.15s",
                      }}
                    >
                      <div style={{ position: "relative" }}>
                        <Avatar src={acc.avatar} name={acc.name} size={38} />
                        <span
                          style={{
                            position: "absolute",
                            bottom: 0,
                            right: 0,
                            width: 10,
                            height: 10,
                            borderRadius: "50%",
                            border: "2px solid #fff",
                            background: acc.status === "Live" ? "#4caf50" : "#bbb",
                          }}
                        />
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontWeight: 600, fontSize: 13, color: "#111", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                          {acc.name || "Unknown"}
                        </div>
                        <div style={{ fontSize: 11, color: "#999" }}>{acc.phone || "—"}</div>
                      </div>
                      <div style={{ display: "flex", gap: 4 }}>
                        {isLoading ? (
                          <span style={{ fontSize: 16 }}>⏳</span>
                        ) : (
                          <>
                            <button
                              style={{
                                ...S.iconBtn,
                                background: isActive ? "#1a6ed8" : "#f5f5f5",
                                color: isActive ? "#fff" : "#555",
                              }}
                              onClick={e => {
                                e.stopPropagation();
                                handleOpenZalo(acc);
                              }}
                              title="Mở trong khung"
                            >
                              ⬜
                            </button>
                            <button
                              style={S.iconBtn}
                              onClick={e => handleOpenNewTab(acc, e)}
                              title="Mở tab mới"
                            >
                              ↗
                            </button>
                          </>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
            {browserError && <div style={S.errorToast}>⚠️ {browserError}</div>}
          </>
        )}

        {mode === "chat" && (
          <>
            {accounts.length === 0 ? (
              <div style={S.empty}>
                <span>👤</span>
                <p>{fetching ? "Đang tải..." : "Chưa có tài khoản nào"}</p>
              </div>
            ) : (
              <>
                <div style={{ padding: "8px 10px", borderBottom: "1px solid #f0f0f0", display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {accounts.map(acc => {
                    const selected = selectedAccIds.includes(acc.accountId);

                    return (
                      <button
                        key={acc.accountId}
                        onClick={() => {
                          setSelectedAccIds(prev =>
                            selected
                              ? prev.filter(id => id !== acc.accountId)
                              : [...prev, acc.accountId]
                          );
                          setActiveConv(null);
                        }}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 5,
                          padding: "3px 8px 3px 4px",
                          borderRadius: 20,
                          border: "1.5px solid",
                          borderColor: selected ? "#1a6ed8" : "#ddd",
                          background: selected ? "#e8f0fe" : "#fff",
                          color: selected ? "#1a6ed8" : "#888",
                          cursor: "pointer",
                          fontSize: 12,
                          fontWeight: selected ? 600 : 400,
                          transition: "all 0.15s",
                        }}
                      >
                        <Avatar src={acc.avatar} name={acc.name} size={20} />
                        {acc.name || acc.phone}
                        {selected && <span style={{ fontSize: 10 }}>✓</span>}
                      </button>
                    );
                  })}
                </div>

                <ConversationList
                 socket={socket}
                  accounts={chatAccounts}
                  activeConv={activeConv}
                  onSelect={setActiveConv}
                />
              </>
            )}
          </>
        )}
      </aside>

      <main style={S.main}>
        {mode === "browser" && (
          !iframeUrl ? (
            <div style={S.placeholder}>
              <div style={{ fontSize: 56, marginBottom: 12 }}>🌐</div>
              <p style={{ fontSize: 15, color: "#888", fontWeight: 500 }}>
                Chọn một tài khoản để mở Zalo Web
              </p>
              <p style={{ fontSize: 13, color: "#bbb", marginTop: 6 }}>
                Click vào nick bên trái hoặc nhấn ↗ để mở tab mới
              </p>
            </div>
          ) : (
            <>
              <div style={S.topBar}>
                <Avatar src={activeAcc?.avatar} name={activeAcc?.name} size={32} />
                <span style={{ fontWeight: 600, fontSize: 14, marginLeft: 8, color: "#111" }}>{activeAcc?.name}</span>
                <span style={{ fontSize: 12, color: "#999", marginLeft: 6 }}>{activeAcc?.phone}</span>
                <div style={{ marginLeft: "auto", display: "flex", gap: 6 }}>
                  <button style={S.topBtn} onClick={() => { setIframeLoading(true); setIframeError(false); setIframeUrl(u => u + ""); }} title="Tải lại">🔄</button>
                  <button style={S.topBtn} onClick={() => window.open(iframeUrl, "_blank")} title="Mở tab mới">↗ Tab mới</button>
                  <button style={S.topBtn} onClick={handleClose} title="Đóng">✕</button>
                </div>
              </div>

              <div style={{ flex: 1, position: "relative", overflow: "hidden" }}>
                {iframeLoading && !iframeError && (
                  <div style={S.overlay}>
                    <div style={S.spinner} />
                    <p style={{ fontSize: 13, color: "#888", marginTop: 12 }}>Đang tải Zalo...</p>
                    <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
                  </div>
                )}

                {iframeError && (
                  <div style={S.overlay}>
                    <span style={{ fontSize: 40 }}>🚫</span>
                    <p style={{ fontSize: 15, fontWeight: 600, color: "#333", marginTop: 12 }}>
                      Không thể hiển thị trong khung
                    </p>
                    <p style={{ fontSize: 13, color: "#888", maxWidth: 320, textAlign: "center", lineHeight: 1.6 }}>
                      Trang bị chặn nhúng (X-Frame-Options). Hãy mở tab mới để dùng bình thường.
                    </p>
                    <button onClick={() => window.open(iframeUrl, "_blank")} style={S.openTabBtn}>
                      ↗ Mở tab mới
                    </button>
                  </div>
                )}

                <iframe
                  ref={iframeRef}
                  key={iframeUrl}
                  src={iframeUrl}
                  title={`Zalo - ${activeAcc?.name}`}
                  style={{
                    width: "100%",
                    height: "100%",
                    border: "none",
                    opacity: iframeLoading || iframeError ? 0 : 1,
                    transition: "opacity 0.2s",
                  }}
                  allow="clipboard-read; clipboard-write; microphone; camera"
                  sandbox="allow-same-origin allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-downloads"
                  onLoad={handleIframeLoad}
                  onError={handleIframeError}
                />
              </div>
            </>
          )
        )}

        {mode === "chat" && (
          <ChatPanel
            socket={socket}
            conv={activeConv}
            accountId={activeConv?.ownerAccountId}
            accountName={activeConv?.ownerName}
          />
        )}
      </main>
    </div>
  );
}

const S = {
  root: {
    display: "flex",
    height: "100%",
    overflow: "hidden",
    fontFamily: "'Segoe UI', sans-serif",
    background: "#fff",
  },
  sidebar: {
    width: 280,
    minWidth: 240,
    display: "flex",
    flexDirection: "column",
    borderRight: "1px solid #e8e8e8",
    background: "#fafafa",
    overflow: "hidden",
  },
  modeBar: {
    display: "flex",
    borderBottom: "1px solid #e8e8e8",
    background: "#fff",
  },
  modeBtn: {
    flex: 1,
    padding: "10px 0",
    borderWidth: 0,
    borderStyle: "solid",
    borderColor: "transparent",
    borderBottomWidth: 2,
    borderBottomColor: "transparent",
    background: "none",
    cursor: "pointer",
    fontSize: 13,
    fontWeight: 500,
    color: "#888",
    transition: "all 0.15s",
  },
  modeBtnActive: {
    color: "#0068ff",
    borderBottomColor: "#0068ff",
    fontWeight: 700,
  },
  sidebarHeader: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    padding: "8px 12px",
    borderBottom: "1px solid #f0f0f0",
  },
  sidebarTitle: {
    fontWeight: 700,
    fontSize: 13,
    color: "#333",
  },
  countBadge: {
    fontSize: 11,
    color: "#888",
    background: "#f0f0f0",
    borderRadius: 10,
    padding: "1px 7px",
  },
  empty: {
    flex: 1,
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    color: "#bbb",
    fontSize: 13,
    padding: 24,
  },
  errorToast: {
    margin: 8,
    padding: "8px 12px",
    background: "#fff3f3",
    color: "#e53935",
    fontSize: 12,
    borderRadius: 8,
    border: "1px solid #ffd0d0",
  },
  main: {
    flex: 1,
    display: "flex",
    flexDirection: "column",
    overflow: "hidden",
    background: "#fff",
  },
  placeholder: {
    flex: 1,
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  topBar: {
    display: "flex",
    alignItems: "center",
    padding: "8px 14px",
    borderBottom: "1px solid #f0f0f0",
    background: "#fff",
    gap: 4,
  },
  topBtn: {
    padding: "5px 10px",
    border: "1px solid #e0e0e0",
    borderRadius: 6,
    background: "#fff",
    cursor: "pointer",
    fontSize: 12,
    color: "#555",
  },
  overlay: {
    position: "absolute",
    inset: 0,
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    background: "#f5f7fa",
    zIndex: 10,
    gap: 8,
  },
  spinner: {
    width: 36,
    height: 36,
    borderRadius: "50%",
    border: "3px solid #e0e0e0",
    borderTopColor: "#1a6ed8",
    animation: "spin 0.8s linear infinite",
  },
  openTabBtn: {
    marginTop: 8,
    padding: "8px 20px",
    background: "#1a6ed8",
    color: "#fff",
    border: "none",
    borderRadius: 8,
    fontSize: 13,
    cursor: "pointer",
    fontWeight: 500,
  },
  iconBtn: {
    width: 28,
    height: 28,
    border: "1px solid #e8e8e8",
    borderRadius: 6,
    background: "#f5f5f5",
    cursor: "pointer",
    fontSize: 12,
    color: "#555",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },
  convPanel: {
    display: "flex",
    flexDirection: "column",
    flex: 1,
    overflow: "hidden",
  },
  pillRow: {
    display: "flex",
    flexWrap: "wrap",
    gap: 4,
    padding: "8px 10px",
    borderBottom: "1px solid #f0f0f0",
    alignItems: "center",
  },
  pill: {
    fontSize: 11,
    padding: "2px 8px",
    borderRadius: 10,
    background: "#e8f0fe",
    color: "#1a6ed8",
    fontWeight: 600,
  },
  refreshBtn: {
    marginLeft: "auto",
    background: "none",
    border: "none",
    cursor: "pointer",
    fontSize: 14,
  },
  tabRow: {
    display: "flex",
    borderBottom: "1px solid #f0f0f0",
  },
  tab: {
    flex: 1,
    padding: "9px 0",
    borderWidth: 0,
    borderStyle: "solid",
    borderColor: "transparent",
    borderBottomWidth: 2,
    borderBottomColor: "transparent",
    background: "none",
    cursor: "pointer",
    fontSize: 13,
    fontWeight: 500,
    color: "#888",
  },
  tabActive: {
    color: "#0068ff",
    borderBottomColor: "#0068ff",
    fontWeight: 700,
  },
  searchWrap: {
    position: "relative",
    padding: "8px 10px",
    borderBottom: "1px solid #f0f0f0",
  },
  searchInput: {
    width: "100%",
    padding: "7px 10px 7px 30px",
    border: "1px solid #e8e8e8",
    borderRadius: 20,
    fontSize: 13,
    outline: "none",
    background: "#f5f5f5",
    boxSizing: "border-box",
  },
  convList: {
    flex: 1,
    overflowY: "auto",
  },
  convItem: {
    display: "flex",
    alignItems: "center",
    padding: "10px 12px",
    cursor: "pointer",
    borderBottom: "1px solid #f5f5f5",
    transition: "background 0.12s",
  },
  convItemActive: {
    background: "#e8f0fe",
  },
  badge: {
    position: "absolute",
    top: -3,
    right: -3,
    background: "#e53935",
    color: "#fff",
    fontSize: 9,
    fontWeight: 700,
    borderRadius: 10,
    padding: "1px 4px",
    minWidth: 16,
    textAlign: "center",
    border: "1.5px solid #fff",
  },
  chatPanel: {
    display: "flex",
    flexDirection: "column",
    height: "100%",
    overflow: "hidden",
  },
  chatHeader: {
    display: "flex",
    alignItems: "center",
    padding: "10px 14px",
    borderBottom: "1px solid #f0f0f0",
    background: "#fff",
  },
  msgList: {
    flex: 1,
    overflowY: "auto",
    padding: "16px 16px 8px",
    background: "#f8f9fa",
  },
  emptyPanel: {
    flex: 1,
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
  },
  inputBar: {
    display: "flex",
    alignItems: "flex-end",
    gap: 8,
    padding: "10px 14px",
    borderTop: "1px solid #f0f0f0",
    background: "#fff",
  },
  textarea: {
    flex: 1,
    border: "1px solid #e0e0e0",
    borderRadius: 20,
    padding: "9px 14px",
    fontSize: 14,
    resize: "none",
    outline: "none",
    fontFamily: "inherit",
    lineHeight: 1.5,
    maxHeight: 100,
    overflowY: "auto",
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: "50%",
    background: "#0068ff",
    color: "#fff",
    border: "none",
    cursor: "pointer",
    fontSize: 16,
    flexShrink: 0,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    transition: "opacity 0.15s",
  },
};