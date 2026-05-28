import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import axios from "axios";
import { useStore } from "../store/useStore";
import { API_URL, BACKEND_URL } from "../config/backend";

const API = API_URL;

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
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function resolveMediaUrl(url) {
  if (!url) return "";
  if (/^https?:\/\//i.test(url) || url.startsWith("data:") || url.startsWith("blob:")) return url;
  return `${BACKEND_URL}${url.startsWith("/") ? "" : "/"}${url}`;
}

function getMessageAttachments(msg) {
  return Array.isArray(msg?.attachments) ? msg.attachments.filter(Boolean) : [];
}

function getMessageImages(msg) {
  return getMessageAttachments(msg).filter((att) => att.type === "image" && (att.url || att.previewUrl || att.hdUrl));
}

function getMessagePreview(msg) {
  if (!msg) return "—";
  const images = getMessageImages(msg);

  if (msg.content) {
    return images.length
      ? `${msg.content} · ${images.length === 1 ? "Đã gửi 1 ảnh" : `Đã gửi ${images.length} ảnh`}`
      : msg.content;
  }

  if (images.length) return images.length === 1 ? "Đã gửi 1 ảnh" : `Đã gửi ${images.length} ảnh`;

  const attachments = getMessageAttachments(msg);
  if (attachments.length) return "[Ảnh / Tệp]";

  return "—";
}
function hasUsefulName(name, threadId) {
  if (!name || name === threadId) return false;
  return !/^\d{8,}$/.test(String(name));
}

function addMemberLookup(lookup, key, member) {
  const normalized = String(key || "").trim();
  if (!normalized || lookup.has(normalized)) return;
  lookup.set(normalized, member);
}

function latestInteractionMessage(messages, fallback = null) {
  const sentMessages = Array.isArray(messages) ? messages.filter(Boolean) : [];
  if (!sentMessages.length) return fallback;

  const last = sentMessages.reduce((latest, msg) =>
    (msg?.timestamp || 0) > (latest?.timestamp || 0) ? msg : latest
  , sentMessages[0]);

  const textMessage = [...sentMessages].reverse().find((msg) => msg?.content);
  const attachmentMap = new Map();

  sentMessages.forEach((msg) => {
    getMessageAttachments(msg).forEach((att, idx) => {
      const key = att.url || att.previewUrl || att.hdUrl || `${msg.msgId || "att"}_${idx}`;
      if (!attachmentMap.has(key)) attachmentMap.set(key, att);
    });
  });

  const timestamps = sentMessages.map((msg) => Number(msg?.timestamp || 0)).filter(Boolean);

  return {
    ...last,
    content: textMessage?.content || last?.content || "",
    attachments: [...attachmentMap.values()],
    timestamp: timestamps.length ? Math.max(...timestamps) : (fallback?.timestamp || Date.now()),
    isMe: last?.isMe ?? true,
  };
}

function getInteractionMessages(source = {}) {
  return mergeMessages([
    ...(Array.isArray(source.sentMessages) ? source.sentMessages : []),
    ...(source.lastSentMessage ? [source.lastSentMessage] : []),
    ...(source.lastMessage ? [source.lastMessage] : []),
  ]).filter(isRealMessage);
}

function isRealMessage(message) {
  return !!message && !message.isPlaceholder && (!!message.content || getMessageAttachments(message).length > 0);
}

function hasConversationContent(conv) {
  return isRealMessage(conv?.lastMessage) ||
    (Array.isArray(conv?.sentMessages) && conv.sentMessages.some(isRealMessage));
}

function messageRank(message) {
  if (!message) return 0;
  return message.isPlaceholder ? 1 : isRealMessage(message) ? 3 : 2;
}

function mergeMessages(messages = []) {
  const map = new Map();
  messages.filter(Boolean).forEach((msg) => {
    const attachments = getMessageAttachments(msg)
      .map((att) => att.url || att.previewUrl || att.hdUrl || att.name || "")
      .filter(Boolean)
      .sort()
      .join("|");
    const timeBucket = Math.floor(Number(msg.timestamp || 0) / 10000);
    const key = [
      msg.accountId || "",
      msg.threadId || "",
      msg.type || "user",
      String(msg.content || "").trim(),
      attachments,
      timeBucket,
    ].join("::") || String(msg.msgId || `${msg.threadId || ""}_${msg.timestamp || ""}_${msg.content || ""}`);
    if (!map.has(key)) map.set(key, msg);
  });
  return [...map.values()].sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
}
function Avatar({ src, name, size = 40, style = {} }) {
  const [err, setErr] = useState(false);
  const colors = ["#2563eb", "#db2777", "#16a34a", "#ea580c", "#7c3aed", "#0891b2"];
  const color = colors[(name?.charCodeAt(0) || 0) % colors.length];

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
        fontWeight: 800,
        flexShrink: 0,
        ...style,
      }}
    >
      {name?.[0]?.toUpperCase() || "?"}
    </div>
  );
}

function AccountSelect({ accounts, selectedAccIds, onChange, disabled }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    const onDown = (e) => {
      if (!ref.current?.contains(e.target)) setOpen(false);
    };

    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  const selectedAccounts = accounts.filter((a) => selectedAccIds.includes(a.accountId));
  const allSelected = accounts.length > 0 && selectedAccIds.length === accounts.length;

  const toggleAccount = (accountId) => {
    const next = selectedAccIds.includes(accountId)
      ? selectedAccIds.filter((id) => id !== accountId)
      : [...selectedAccIds, accountId];

    onChange(next);
  };

  const toggleAll = () => {
    onChange(allSelected ? [] : accounts.map((a) => a.accountId).filter(Boolean));
  };

  return (
    <div style={S.accountSelect} ref={ref}>
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
        style={{
          ...S.accountSelectTrigger,
          ...(open ? S.accountSelectTriggerOpen : {}),
          opacity: disabled ? 0.6 : 1,
        }}
      >
        <span style={S.accountSelectTitle}>
          {selectedAccounts.length
            ? `${selectedAccounts.length}/${accounts.length} tài khoản`
            : "Chọn tài khoản"}
        </span>

        <span style={S.accountSelectPreview}>
          {selectedAccounts.slice(0, 2).map((a) => a.name || a.phone).join(", ") ||
            "Chọn nick để tải hội thoại"}
          {selectedAccounts.length > 2 ? ` +${selectedAccounts.length - 2}` : ""}
        </span>

        <span style={S.accountSelectChevron}>{open ? "⌃" : "⌄"}</span>
      </button>

      {open && (
        <div style={S.accountSelectMenu}>
          <div style={S.accountSelectMenuHead}>
            <button type="button" onClick={toggleAll} style={S.accountSelectMiniBtn}>
              {allSelected ? "Bỏ chọn tất cả" : "Chọn tất cả"}
            </button>
          </div>

          <div style={S.accountSelectList}>
            {accounts.length === 0 ? (
              <div style={S.accountSelectEmpty}>Chưa có tài khoản</div>
            ) : (
              accounts.map((acc) => {
                const selected = selectedAccIds.includes(acc.accountId);

                return (
                  <button
                    key={acc.accountId}
                    type="button"
                    onClick={() => toggleAccount(acc.accountId)}
                    style={{
                      ...S.accountSelectItem,
                      ...(selected ? S.accountSelectItemActive : {}),
                    }}
                  >
                    <Avatar src={acc.avatar} name={acc.name} size={28} />

                    <span style={S.accountSelectName}>
                      {acc.name || acc.phone || acc.accountId}
                    </span>

                    <span
                      style={{
                        ...S.accountSelectCheck,
                        ...(selected ? S.accountSelectCheckActive : {}),
                      }}
                    >
                      {selected ? "✓" : ""}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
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

    const localMessages = Array.isArray(conv.sentMessages)
      ? conv.sentMessages.filter(isRealMessage)
      : (isRealMessage(conv.lastMessage) ? [conv.lastMessage] : []);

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
        const fetched = res.data.messages || [];
        if (fetched.length > 0) {
          setMessages(mergeMessages([...localMessages, ...fetched]));
        } else if (localMessages.length) {
          setMessages(localMessages);
        } else {
          setMessages([]);
        }
      }
    } catch (err) {
      if (localMessages.length) {
        setMessages(localMessages);
      } else {
        setError(err?.response?.data?.error || "Không tải được tin nhắn.");
      }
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
      if (String(msgAccountId) !== String(accountId)) return;
      if (String(threadId) !== String(conv.threadId)) return;

      setMessages((prev) => {
        const exists = prev.some((m) => m.msgId && message?.msgId && m.msgId === message.msgId);
        if (exists) return prev;
        return [...prev, message];
      });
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

    setMessages((prev) => [...prev, tempMsg]);
    setInput("");

    try {
      const res = await axios.post(`${API}/chat/send`, {
        accountId,
        threadId: conv.threadId,
        type: conv.type,
        message: text,
        peerName: conv.name,
      });

      if (res.data?.message) {
        setMessages((prev) =>
          prev.map((m) => (m.msgId === tempMsg.msgId ? res.data.message : m))
        );
      }
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.msgId !== tempMsg.msgId));
      setError(`Gửi thất bại: ${err?.response?.data?.error || err.message}`);
    } finally {
      setSending(false);
    }
  };

  if (!conv) {
    return (
      <div style={S.emptyPanel}>
        <div style={{ fontSize: 54, marginBottom: 14 }}>💬</div>
        <p style={S.emptyTitle}>Chọn một hội thoại để bắt đầu</p>
        <p style={S.emptySub}>Chọn tài khoản, sau đó chọn bạn bè hoặc nhóm bên trái.</p>
      </div>
    );
  }

  return (
    <div style={S.chatPanel}>
      <div style={S.chatHeader}>
        <Avatar src={conv.avatar} name={conv.name} size={38} />

        <div style={{ flex: 1, minWidth: 0, marginLeft: 10 }}>
          <div style={S.chatName}>{conv.name}</div>
          <div style={S.chatMeta}>
            {conv.type === "group" ? "Nhóm" : "Cá nhân"} · via {conv.ownerName}
          </div>
        </div>

        <button onClick={fetchMessages} style={S.iconBtn} title="Tải lại">
          🔄
        </button>
      </div>

      <div style={S.msgList}>
        {loading && <div style={S.centerHint}>Đang tải tin nhắn...</div>}

        {!loading && messages.length === 0 && (
          <div style={S.centerHint}>Chưa có tin nhắn nào</div>
        )}

        {messages.map((msg, idx) => (
          <div
            key={msg.msgId || idx}
            style={{
              ...S.msgRow,
              ...(msg.isMe ? S.msgRowMe : {}),
            }}
          >
            {!msg.isMe && <Avatar src={conv.avatar} name={msg.senderName || conv.name} size={28} />}

            <div style={S.msgBubbleWrap}>
              {!msg.isMe && conv.type === "group" && (
                <div style={S.msgSender}>{msg.senderName}</div>
              )}

              <div
                style={{
                  ...S.msgBubble,
                  ...(msg.isMe ? S.msgBubbleMe : {}),
                }}
              >
                {msg.isRecalled ? (
                  <em style={{ opacity: 0.65 }}>Tin nhắn đã thu hồi</em>
                ) : (() => {
                  const images = getMessageImages(msg);
                  const attachments = getMessageAttachments(msg);

                  return (
                    <>
                      {msg.content && <div>{msg.content}</div>}

                      {images.length > 0 && (
                        <div style={S.msgImageGrid}>
                          {images.map((img, imgIdx) => (
                            <img
                              key={`${img.url || img.previewUrl || img.hdUrl}_${imgIdx}`}
                              src={resolveMediaUrl(img.hdUrl || img.url || img.previewUrl)}
                              alt={img.name || "Ảnh đã gửi"}
                              style={S.msgImage}
                              loading="lazy"
                            />
                          ))}
                        </div>
                      )}

                      {!msg.content && images.length === 0 && (
                        <em style={{ opacity: 0.65 }}>
                          {attachments.length ? "[Ảnh / Tệp]" : "—"}
                        </em>
                      )}
                    </>
                  );
                })()}
              </div>

              <div
                style={{
                  ...S.msgTime,
                  ...(msg.isMe ? S.msgTimeMe : {}),
                }}
              >
                {msg.formattedTime || formatTime(msg.timestamp)}
              </div>
            </div>
          </div>
        ))}

        <div ref={bottomRef} />
      </div>

      {error && <div style={S.inlineError}>⚠️ {error}</div>}

      <div style={S.inputBar}>
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              handleSend();
            }
          }}
          placeholder="Nhập tin nhắn... Enter để gửi"
          rows={1}
          style={S.textarea}
        />

        <button
          onClick={handleSend}
          disabled={!input.trim() || sending}
          style={{
            ...S.sendBtn,
            opacity: !input.trim() || sending ? 0.45 : 1,
          }}
        >
          {sending ? "…" : "➤"}
        </button>
      </div>
    </div>
  );
}

function mergeConversationLists(conversations) {
  const map = new Map();

  conversations.forEach((conv) => {
    if (!conv?.ownerAccountId || !conv?.threadId) return;

    const key = `${conv.ownerAccountId}_${conv.type}_${conv.threadId}`;
    const existing = map.get(key);
    if (!existing) {
      map.set(key, conv);
      return;
    }

    let lastMessage;
    if (messageRank(conv.lastMessage) !== messageRank(existing.lastMessage)) {
      lastMessage = messageRank(conv.lastMessage) > messageRank(existing.lastMessage)
        ? conv.lastMessage
        : existing.lastMessage;
    } else {
      lastMessage = (conv.lastMessage?.timestamp || 0) > (existing.lastMessage?.timestamp || 0)
        ? conv.lastMessage
        : existing.lastMessage;
    }

    map.set(key, {
      ...existing,
      ...conv,
      name: hasUsefulName(existing.name, existing.threadId) ? existing.name : conv.name,
      avatar: existing.avatar || conv.avatar || "",
      lastMessage,
      sentMessages: mergeMessages([
        ...(Array.isArray(existing.sentMessages) ? existing.sentMessages : []),
        ...(Array.isArray(conv.sentMessages) ? conv.sentMessages : []),
      ]),
    });
  });

  return [...map.values()];
}

function ConversationList({ socket, accounts, activeConv, onSelect, extraConversations = [] }) {
  const [tab, setTab] = useState("user");
  const [conversations, setConversations] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [search, setSearch] = useState("");

  const fetchingRef = useRef(false);
  const cooldownUntilRef = useRef(0);
  const socketRefreshTimerRef = useRef(null);

  const accountIds = useMemo(
    () => accounts.map((a) => a.accountId).filter(Boolean),
    [accounts]
  );

  const accountKey = accountIds.join(",");

  const fetchConversations = useCallback(
    async ({ silent = false, force = false } = {}) => {
      const now = Date.now();

      if (!accountIds.length) {
        setConversations([]);
        setError(null);
        return;
      }

      if (fetchingRef.current) return;

      if (!force && now < cooldownUntilRef.current) {
        if (!silent) {
          const wait = Math.ceil((cooldownUntilRef.current - now) / 1000);
          setError(`Server đang giới hạn tần suất. Chờ ${wait}s rồi thử lại.`);
        }
        return;
      }

      fetchingRef.current = true;
      if (!silent) setLoading(true);
      setError(null);

      try {
        const res = await axios.get(`${API}/chat/conversations`, {
          params: {
            accountIds: accountKey,
            type: tab,
            limit: 50,
            _t: Date.now(),
          },
          timeout: 15000,
        });

        if (res.data?.success) {
          const list = mergeConversationLists([
            ...(tab === "user" ? extraConversations : []),
            ...(res.data.conversations || []),
          ])
            .filter((conv) => tab !== "user" || hasConversationContent(conv))
            .sort(
            (a, b) => (b.lastMessage?.timestamp || 0) - (a.lastMessage?.timestamp || 0)
          );

          setConversations(list);
        } else {
          setError("Không tải được danh sách hội thoại.");
        }
      } catch (err) {
        if (err?.response?.status === 429) {
          cooldownUntilRef.current = Date.now() + 60000;
          setError("Server đang giới hạn tần suất tải hội thoại. Chờ khoảng 60 giây rồi thử lại.");
        } else {
          setError(err?.response?.data?.error || "Lỗi kết nối server.");
        }

        if (tab === "user" && extraConversations.length) {
          const fallbackList = mergeConversationLists(extraConversations)
            .filter(hasConversationContent)
            .sort(
            (a, b) => (b.lastMessage?.timestamp || 0) - (a.lastMessage?.timestamp || 0)
          );
          setConversations(fallbackList);
        }
      } finally {
        fetchingRef.current = false;
        if (!silent) setLoading(false);
      }
    },
    [accountKey, accountIds.length, extraConversations, tab]
  );

  useEffect(() => {
    setConversations([]);
    setError(null);
    fetchConversations();
  }, [fetchConversations]);

  useEffect(() => {
    const timer = setInterval(() => {
      fetchConversations({ silent: true });
    }, 80000);

    return () => clearInterval(timer);
  }, [fetchConversations]);

  const upsertConversation = useCallback((payload = {}) => {
    const sentMessages = [
      ...(Array.isArray(payload.sentMessages) ? payload.sentMessages : []),
      ...(payload.lastSentMessage ? [payload.lastSentMessage] : []),
    ].filter(Boolean);
    const message = latestInteractionMessage(sentMessages, payload.message || payload.lastMessage);
    const eventAccountId = String(payload.accountId || message?.accountId || "");
    const threadId = String(payload.threadId || message?.threadId || "");
    const type = payload.type || message?.type || "user";

    if (!eventAccountId || !threadId || type !== tab || !accountIds.includes(eventAccountId)) return;

    const account = accounts.find((acc) => String(acc.accountId) === eventAccountId);
    const name = [
      payload.name,
      message?.receiverName,
      message?.memberName,
      message?.senderName,
      threadId,
    ].find((candidate) => hasUsefulName(candidate, threadId)) || threadId;

    const nextConversation = {
      threadId,
      type,
      name,
      avatar: payload.avatar || "",
      ownerAccountId: eventAccountId,
      ownerName: account?.name || payload.accountName || eventAccountId,
      unreadCount: payload.unreadCount || 0,
      lastMessage: message || null,
      sentMessages,
    };

    setConversations((prev) =>
      mergeConversationLists([nextConversation, ...prev]).sort(
        (a, b) => (b.lastMessage?.timestamp || 0) - (a.lastMessage?.timestamp || 0)
      )
    );
  }, [accountIds, accounts, tab]);

  useEffect(() => {
    if (!socket) return;

    const handler = (payload) => {
      upsertConversation(payload);
      if (socketRefreshTimerRef.current) clearTimeout(socketRefreshTimerRef.current);

      socketRefreshTimerRef.current = setTimeout(() => {
        fetchConversations({ silent: true, force: true });
      }, 800);
    };

    socket.on("chat:message", handler);
    socket.on("conversation:update", handler);
    socket.on("action:result", handler);

    return () => {
      if (socketRefreshTimerRef.current) clearTimeout(socketRefreshTimerRef.current);
      socket.off("chat:message", handler);
      socket.off("conversation:update", handler);
      socket.off("action:result", handler);
    };
  }, [socket, fetchConversations, upsertConversation]);
  const filtered = conversations.filter((c) =>
    !search || c.name?.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div style={S.convPanel}>
      <div style={S.convToolbar}>
        <span style={S.convToolbarTitle}>
          {accounts.length ? `${accounts.length} tài khoản đang lọc` : "Chưa chọn tài khoản"}
        </span>

        <button
          onClick={() => fetchConversations({ force: true })}
          style={S.refreshBtn}
          disabled={loading || !accounts.length}
          title="Tải lại"
        >
          {loading ? "…" : "🔄"}
        </button>
      </div>

      <div style={S.tabRow}>
        <button
          style={{ ...S.tab, ...(tab === "user" ? S.tabActive : {}) }}
          onClick={() => setTab("user")}
        >
          Cá nhân
        </button>

        <button
          style={{ ...S.tab, ...(tab === "group" ? S.tabActive : {}) }}
          onClick={() => setTab("group")}
        >
          Nhóm
        </button>
      </div>

      <div style={S.searchWrap}>
        <span style={S.searchIcon}>🔍</span>
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={tab === "group" ? "Tìm nhóm..." : "Tìm bạn bè..."}
          style={S.searchInput}
        />
      </div>

      <div style={S.convList}>
        {loading && <div style={S.centerHint}>Đang tải...</div>}

        {!loading && error && (
          <div style={S.errorBox}>
            ⚠️ {error}
            <br />
            <button onClick={() => fetchConversations({ force: true })} style={S.retryBtn}>
              Thử lại
            </button>
          </div>
        )}

        {!loading && !error && !filtered.length && (
          <div style={S.centerHint}>
            {accounts.length ? (search ? "Không tìm thấy" : "Chưa có hội thoại nào") : "Hãy chọn tài khoản"}
          </div>
        )}

        {filtered.map((conv) => {
          const isActive =
            activeConv?.threadId === conv.threadId &&
            activeConv?.ownerAccountId === conv.ownerAccountId;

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
                <Avatar src={conv.avatar} name={conv.name} size={42} />

                {conv.unreadCount > 0 && (
                  <span style={S.badge}>{conv.unreadCount > 99 ? "99+" : conv.unreadCount}</span>
                )}
              </div>

              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={S.convLine}>
                  <span style={S.convName}>{conv.name}</span>
                  <span style={S.convTime}>{timeAgo(conv.lastMessage?.timestamp)}</span>
                </div>

                <div style={S.convLast}>{getMessagePreview(conv.lastMessage)}</div>
                <div style={S.convOwner}>via {conv.ownerName}</div>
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
  const currentUid = useStore((s) => s._currentUid);
  const interactionChats = useStore((s) => s.interactionChats);
  const fetchInteractionChats = useStore((s) => s.fetchInteractionChats);
  const members = useStore((s) => s.members);
  const sentDetails = useStore((s) => s.sentDetails);

  const [backendAccounts, setBackendAccounts] = useState([]);
  const [fetching, setFetching] = useState(false);
  const [fetchError, setFetchError] = useState(null);
  const [activeConv, setActiveConv] = useState(null);
  const [selectedAccIds, setSelectedAccIds] = useState([]);

  const fetchBackendAccounts = useCallback(async () => {
    setFetching(true);
    setFetchError(null);

    try {
      const res = await axios.get(`${API}/accounts`, { timeout: 8000 });

      if (res.data?.success && res.data.accounts?.length > 0) {
        const loadedAccounts = res.data.accounts;
        setBackendAccounts(loadedAccounts);
        setSelectedAccIds((current) => {
          const allIds = loadedAccounts.map((acc) => acc.accountId).filter(Boolean);
          const liveIds = loadedAccounts
            .filter((acc) => (acc.status || "Live") === "Live")
            .map((acc) => acc.accountId)
            .filter(Boolean);
          const validIds = new Set(allIds);
          const retained = current.filter((id) => validIds.has(id));

          return retained.length ? retained : (liveIds.length ? liveIds : allIds);
        });
      } else {
        setBackendAccounts([]);
        setFetchError("Server chưa có tài khoản khả dụng.");
      }
    } catch {
      setFetchError("Không kết nối được server.");
    } finally {
      setFetching(false);
    }
  }, []);

  useEffect(() => {
    fetchBackendAccounts();
  }, [fetchBackendAccounts]);

  useEffect(() => {
    if (currentUid) fetchInteractionChats(currentUid);
  }, [currentUid, fetchInteractionChats]);

  const accounts = useMemo(() => {
    if (backendAccounts.length > 0) {
      return backendAccounts
        .map((backendAcc) => {
          const storeAcc = storeAccounts.find(
            (s) => s.phone === backendAcc.phone || s.name === backendAcc.name
          );

          return {
            ...backendAcc,
            accountId: backendAcc.accountId || storeAcc?.accountId,
            avatar: backendAcc.avatar || storeAcc?.avatar || "",
            status: backendAcc.status || storeAcc?.status || "Live",
          };
        })
        .filter((a) => a.accountId);
    }

    return storeAccounts
      .map((acc) => ({
        accountId: acc.accountId,
        name: acc.name,
        phone: acc.phone,
        avatar: acc.avatar || "",
        status: acc.status || "Live",
      }))
      .filter((a) => a.accountId);
  }, [backendAccounts, storeAccounts]);

  const chatAccounts = useMemo(
    () => accounts.filter((a) => selectedAccIds.includes(a.accountId)),
    [accounts, selectedAccIds]
  );

  const memberLookup = useMemo(() => {
    const lookup = new Map();
    members.forEach((member) => {
      addMemberLookup(lookup, member.userId, member);
      addMemberLookup(lookup, member.globalId, member);
      addMemberLookup(lookup, member.uid, member);
      addMemberLookup(lookup, member.id, member);
      addMemberLookup(lookup, member.phone, member);
    });
    return lookup;
  }, [members]);

  const interactionConversations = useMemo(() => {
    if (!chatAccounts.length) return [];

    const accountMap = new Map(chatAccounts.map((acc) => [String(acc.accountId), acc]));

    const fromInteractionChats = (interactionChats || [])
      .map((chat) => {
        const accountId = String(chat.accountId || "");
        if (!accountMap.has(accountId)) return null;

        const sentMessages = getInteractionMessages(chat);
        const lastMessage = latestInteractionMessage(sentMessages, chat.lastMessage);
        if (!isRealMessage(lastMessage)) return null;

        const member = [
          chat.threadId,
          chat.userId,
          chat.globalId,
          chat.phone,
          lastMessage.userId,
          lastMessage.globalId,
          lastMessage.threadId,
        ].map((key) => memberLookup.get(String(key || "").trim())).find(Boolean);
        const account = accountMap.get(accountId);
        const threadId = String(lastMessage.threadId || chat.threadId || chat.userId || chat.globalId || "");
        const name = [
          chat.name,
          chat.memberName,
          lastMessage.receiverName,
          lastMessage.memberName,
          member?.name,
        ].find((candidate) => hasUsefulName(candidate, threadId)) || threadId;

        return {
          threadId,
          type: "user",
          name,
          avatar: chat.avatar || member?.avatar || "",
          ownerAccountId: accountId,
          ownerName: account?.name || chat.accountName || accountId,
          unreadCount: 0,
          lastMessage,
          sentMessages,
          source: "firebase-interaction",
        };
      })
      .filter(Boolean);

    const fromSentDetails = Object.values(sentDetails || {})
      .map((detail) => {
        const sentMessages = getInteractionMessages(detail);
        const lastMessage = latestInteractionMessage(sentMessages, detail.lastSentMessage || detail.lastMessage);
        if (!isRealMessage(lastMessage)) return null;

        const detailAccountId = String(detail.accountId || lastMessage.accountId || "");
        const matchedAccount = detailAccountId
          ? accountMap.get(detailAccountId)
          : chatAccounts.find((acc) => acc.name && acc.name === detail.accountName);
        const account = matchedAccount || (chatAccounts.length === 1 ? chatAccounts[0] : null);
        if (!account) return null;

        const threadId = String(lastMessage.threadId || detail.threadId || detail.userId || detail.globalId || "");
        if (!threadId) return null;

        const member = [
          detail.threadId,
          detail.userId,
          detail.globalId,
          detail.phone,
          lastMessage.userId,
          lastMessage.globalId,
          lastMessage.threadId,
        ].map((key) => memberLookup.get(String(key || "").trim())).find(Boolean);
        const name = [
          detail.memberName,
          detail.name,
          lastMessage.receiverName,
          lastMessage.memberName,
          member?.name,
        ].find((candidate) => hasUsefulName(candidate, threadId)) || threadId;

        return {
          threadId,
          type: "user",
          name,
          avatar: detail.avatar || member?.avatar || "",
          ownerAccountId: account.accountId,
          ownerName: account.name || detail.accountName || account.accountId,
          unreadCount: 0,
          lastMessage: {
            ...lastMessage,
            accountId: lastMessage.accountId || account.accountId,
            threadId,
          },
          sentMessages: sentMessages.map((msg) => ({
            ...msg,
            accountId: msg.accountId || account.accountId,
            threadId: msg.threadId || threadId,
          })),
          source: "group-sent-log",
        };
      })
      .filter(Boolean);

    return mergeConversationLists([...fromSentDetails, ...fromInteractionChats]);
  }, [chatAccounts, interactionChats, memberLookup, sentDetails]);

  return (
    <div style={S.root}>
      <aside style={S.sidebar}>
        <div style={S.sidebarHeader}>
          <span style={S.sidebarTitle}>💬 Chat Zalo</span>

          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span style={S.countBadge}>{accounts.length} nick</span>

            <button onClick={fetchBackendAccounts} disabled={fetching} style={S.refreshBtn}>
              {fetching ? "…" : "🔄"}
            </button>
          </div>
        </div>

        {fetchError && <div style={S.errorToast}>⚠️ {fetchError}</div>}

        <AccountSelect
          accounts={accounts}
          selectedAccIds={selectedAccIds}
          disabled={fetching}
          onChange={(next) => {
            setSelectedAccIds(next);
            setActiveConv(null);
          }}
        />

        <ConversationList
          socket={socket}
          accounts={chatAccounts}
          activeConv={activeConv}
          onSelect={setActiveConv}
          extraConversations={interactionConversations}
        />
      </aside>

      <main style={S.main}>
        <ChatPanel
          socket={socket}
          conv={activeConv}
          accountId={activeConv?.ownerAccountId}
          accountName={activeConv?.ownerName}
        />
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
    background: "#f3f6fa",
  },
  sidebar: {
    width: 330,
    minWidth: 310,
    display: "flex",
    flexDirection: "column",
    borderRight: "1px solid #dfe6f0",
    background: "#fff",
    overflow: "visible",
  },
  sidebarHeader: {
    minHeight: 52,
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    padding: "0 14px",
    borderBottom: "1px solid #e5eaf2",
    background: "#fff",
  },
  sidebarTitle: {
    fontWeight: 850,
    fontSize: 14,
    color: "#0f172a",
  },
  countBadge: {
    fontSize: 11.5,
    color: "#2563eb",
    background: "#eef4ff",
    borderRadius: 999,
    padding: "2px 8px",
    fontWeight: 800,
  },
  refreshBtn: {
    height: 30,
    minWidth: 30,
    border: "1px solid #d8e1ee",
    borderRadius: 8,
    background: "#fff",
    color: "#475569",
    cursor: "pointer",
    fontSize: 12,
    fontWeight: 800,
  },
  errorToast: {
    margin: 8,
    padding: "8px 10px",
    background: "#fef2f2",
    color: "#b91c1c",
    fontSize: 12,
    borderRadius: 8,
    border: "1px solid #fecaca",
  },

  accountSelect: {
    position: "relative",
    zIndex: 30,
    padding: 10,
    borderBottom: "1px solid #edf2f7",
    background: "#f8fafc",
  },
  accountSelectTrigger: {
    width: "100%",
    minHeight: 42,
    display: "grid",
    gridTemplateColumns: "minmax(0,1fr) auto",
    gridTemplateRows: "auto auto",
    columnGap: 8,
    alignItems: "center",
    boxSizing: "border-box",
    padding: "7px 10px",
    border: "1px solid #d8e1ee",
    borderRadius: 10,
    background: "#fff",
    color: "#111827",
    cursor: "pointer",
    textAlign: "left",
  },
  accountSelectTriggerOpen: {
    borderColor: "#2563eb",
    boxShadow: "0 0 0 3px rgba(37,99,235,0.1)",
  },
  accountSelectTitle: {
    minWidth: 0,
    overflow: "hidden",
    color: "#0f172a",
    fontSize: 13,
    fontWeight: 850,
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  accountSelectPreview: {
    minWidth: 0,
    gridColumn: "1 / 2",
    overflow: "hidden",
    color: "#64748b",
    fontSize: 11.5,
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  accountSelectChevron: {
    gridColumn: "2 / 3",
    gridRow: "1 / 3",
    color: "#64748b",
    fontSize: 16,
    fontWeight: 850,
  },
  accountSelectMenu: {
    position: "absolute",
    left: 10,
    right: 10,
    top: "calc(100% - 6px)",
    zIndex: 100,
    overflow: "hidden",
    border: "1px solid #d8e1ee",
    borderRadius: 10,
    background: "#fff",
    boxShadow: "0 16px 34px rgba(15,23,42,0.16)",
  },
  accountSelectMenuHead: {
    display: "flex",
    justifyContent: "flex-end",
    padding: 8,
    borderBottom: "1px solid #edf2f7",
    background: "#f8fafc",
  },
  accountSelectMiniBtn: {
    height: 28,
    padding: "0 10px",
    border: "1px solid #d8e1ee",
    borderRadius: 8,
    background: "#fff",
    color: "#2563eb",
    cursor: "pointer",
    fontSize: 12,
    fontWeight: 800,
  },
  accountSelectList: {
    maxHeight: 230,
    overflowY: "auto",
    padding: 6,
  },
  accountSelectEmpty: {
    padding: 18,
    textAlign: "center",
    color: "#94a3b8",
    fontSize: 12,
  },
  accountSelectItem: {
    width: "100%",
    minWidth: 0,
    height: 40,
    display: "flex",
    alignItems: "center",
    gap: 9,
    boxSizing: "border-box",
    padding: "5px 8px",
    border: "1px solid transparent",
    borderRadius: 8,
    background: "#fff",
    color: "#334155",
    cursor: "pointer",
    textAlign: "left",
  },
  accountSelectItemActive: {
    borderColor: "#bfdbfe",
    background: "#eff6ff",
    color: "#1d4ed8",
  },
  accountSelectName: {
    flex: 1,
    minWidth: 0,
    overflow: "hidden",
    color: "inherit",
    fontSize: 13,
    fontWeight: 750,
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  accountSelectCheck: {
    width: 18,
    height: 18,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
    border: "1px solid #cbd5e1",
    borderRadius: 6,
    background: "#fff",
    color: "#fff",
    fontSize: 11,
    fontWeight: 900,
  },
  accountSelectCheckActive: {
    borderColor: "#2563eb",
    background: "#2563eb",
  },

  convPanel: {
    display: "flex",
    flexDirection: "column",
    flex: 1,
    minHeight: 0,
    overflow: "hidden",
  },
  convToolbar: {
    height: 38,
    display: "flex",
    alignItems: "center",
    gap: 8,
    padding: "0 10px",
    borderBottom: "1px solid #edf2f7",
    background: "#fff",
  },
  convToolbarTitle: {
    flex: 1,
    minWidth: 0,
    color: "#64748b",
    fontSize: 12,
    fontWeight: 700,
  },
  tabRow: {
    display: "flex",
    borderBottom: "1px solid #edf2f7",
    background: "#fff",
  },
  tab: {
    flex: 1,
    height: 42,
    border: "none",
    borderBottom: "2px solid transparent",
    background: "transparent",
    cursor: "pointer",
    fontSize: 13,
    fontWeight: 800,
    color: "#64748b",
  },
  tabActive: {
    color: "#2563eb",
    borderBottomColor: "#2563eb",
  },
  searchWrap: {
    position: "relative",
    padding: 10,
    borderBottom: "1px solid #edf2f7",
    background: "#fff",
  },
  searchIcon: {
    position: "absolute",
    left: 20,
    top: "50%",
    transform: "translateY(-50%)",
    fontSize: 13,
    color: "#94a3b8",
  },
  searchInput: {
    width: "100%",
    height: 34,
    boxSizing: "border-box",
    padding: "0 10px 0 32px",
    border: "1px solid #d8e1ee",
    borderRadius: 9,
    fontSize: 13,
    outline: "none",
    background: "#fff",
    color: "#111827",
  },
  convList: {
    flex: 1,
    minHeight: 0,
    overflowY: "auto",
    background: "#fff",
  },
  convItem: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    padding: "10px 12px",
    cursor: "pointer",
    borderBottom: "1px solid #f1f5f9",
    background: "#fff",
  },
  convItemActive: {
    background: "#eff6ff",
  },
  convLine: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "baseline",
    gap: 8,
  },
  convName: {
    flex: 1,
    minWidth: 0,
    overflow: "hidden",
    color: "#0f172a",
    fontSize: 13.5,
    fontWeight: 800,
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  convTime: {
    flexShrink: 0,
    color: "#94a3b8",
    fontSize: 11,
  },
  convLast: {
    marginTop: 2,
    overflow: "hidden",
    color: "#64748b",
    fontSize: 12,
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  convOwner: {
    marginTop: 2,
    color: "#a0aec0",
    fontSize: 10.5,
  },
  badge: {
    position: "absolute",
    top: -3,
    right: -3,
    background: "#ef4444",
    color: "#fff",
    fontSize: 9,
    fontWeight: 850,
    borderRadius: 999,
    padding: "1px 4px",
    minWidth: 16,
    textAlign: "center",
    border: "1.5px solid #fff",
  },

  main: {
    flex: 1,
    minWidth: 0,
    display: "flex",
    flexDirection: "column",
    overflow: "hidden",
    background: "#f3f6fa",
  },
  chatPanel: {
    display: "flex",
    flexDirection: "column",
    height: "100%",
    overflow: "hidden",
  },
  chatHeader: {
    minHeight: 56,
    display: "flex",
    alignItems: "center",
    padding: "0 16px",
    borderBottom: "1px solid #dfe6f0",
    background: "#fff",
  },
  chatName: {
    fontWeight: 850,
    fontSize: 14,
    color: "#0f172a",
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
  },
  chatMeta: {
    fontSize: 11.5,
    color: "#64748b",
    marginTop: 2,
  },
  iconBtn: {
    width: 30,
    height: 30,
    border: "1px solid #d8e1ee",
    borderRadius: 8,
    background: "#fff",
    cursor: "pointer",
    fontSize: 12,
    color: "#475569",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },
  msgList: {
    flex: 1,
    minHeight: 0,
    overflowY: "auto",
    padding: 16,
    background: "#f3f6fa",
  },
  msgRow: {
    display: "flex",
    alignItems: "flex-end",
    gap: 7,
    marginBottom: 9,
  },
  msgRowMe: {
    flexDirection: "row-reverse",
  },
  msgBubbleWrap: {
    maxWidth: "66%",
  },
  msgSender: {
    margin: "0 0 3px 4px",
    color: "#64748b",
    fontSize: 11,
  },
  msgBubble: {
    padding: "8px 12px",
    borderRadius: 16,
    background: "#fff",
    color: "#111827",
    border: "1px solid #e5eaf2",
    fontSize: 14,
    lineHeight: 1.5,
    wordBreak: "break-word",
    boxShadow: "0 2px 8px rgba(15,23,42,0.04)",
  },
  msgImageGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(120px, 180px))",
    gap: 6,
    marginTop: 6,
  },
  msgImage: {
    width: "100%",
    maxWidth: 220,
    maxHeight: 260,
    borderRadius: 10,
    objectFit: "cover",
    display: "block",
    background: "#e5eaf2",
  },
  msgBubbleMe: {
    borderColor: "#2563eb",
    background: "#2563eb",
    color: "#fff",
  },
  msgTime: {
    marginTop: 3,
    color: "#94a3b8",
    fontSize: 10.5,
  },
  msgTimeMe: {
    textAlign: "right",
  },
  inputBar: {
    display: "flex",
    alignItems: "flex-end",
    gap: 8,
    padding: "10px 14px",
    borderTop: "1px solid #dfe6f0",
    background: "#fff",
  },
  textarea: {
    flex: 1,
    maxHeight: 110,
    minHeight: 38,
    boxSizing: "border-box",
    resize: "none",
    padding: "9px 13px",
    border: "1px solid #d8e1ee",
    borderRadius: 10,
    color: "#111827",
    fontSize: 14,
    fontFamily: "inherit",
    lineHeight: 1.45,
    outline: "none",
  },
  sendBtn: {
    width: 38,
    height: 38,
    flexShrink: 0,
    border: "none",
    borderRadius: 10,
    background: "#2563eb",
    color: "#fff",
    cursor: "pointer",
    fontSize: 15,
    fontWeight: 850,
  },
  emptyPanel: {
    flex: 1,
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    color: "#94a3b8",
    textAlign: "center",
  },
  emptyTitle: {
    margin: 0,
    color: "#475569",
    fontSize: 15,
    fontWeight: 800,
  },
  emptySub: {
    margin: "6px 0 0",
    color: "#94a3b8",
    fontSize: 12.5,
  },
  centerHint: {
    textAlign: "center",
    padding: 32,
    color: "#94a3b8",
    fontSize: 13,
  },
  errorBox: {
    padding: 16,
    color: "#b91c1c",
    fontSize: 12,
    textAlign: "center",
  },
  retryBtn: {
    marginTop: 8,
    padding: "5px 10px",
    border: "1px solid #d8e1ee",
    borderRadius: 8,
    background: "#fff",
    color: "#475569",
    cursor: "pointer",
    fontSize: 12,
    fontWeight: 750,
  },
  inlineError: {
    padding: "6px 12px",
    background: "#fef2f2",
    color: "#b91c1c",
    fontSize: 12,
    borderTop: "1px solid #fecaca",
  },
};
