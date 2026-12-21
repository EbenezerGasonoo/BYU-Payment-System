import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { getSocketUrl } from '../utils/socketUrl';
import { IconAlert, IconArrowLeft, IconChat, IconSearch, IconSend, IconUsers } from './AdminIcons';
import './AdminChat.css';

const SAVED_REPLIES = [
  'Thanks for reaching out. Let me check that for you now.',
  'We have received your payment. Your card is being prepared and you will get an email when it is ready.',
  'Could you send your BYU ID so I can find your request?',
  'Your card details are on your dashboard under My cards.',
  'Is there anything else I can help you with?'
];

const initials = (name) => String(name || 'Guest').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');

function shortTime(iso) {
  const d = new Date(iso);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return d.toLocaleDateString([], { day: 'numeric', month: 'short' });
}

function dayLabel(iso) {
  const d = new Date(iso);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return 'Today';
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return d.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' });
}

function beep() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.frequency.value = 660;
    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.start();
    osc.stop(ctx.currentTime + 0.35);
  } catch {
    // Sound is a nice-to-have
  }
}

/**
 * Admin inbox for live chat.
 * Stays mounted while the admin is on other tabs, so new messages still ring and count.
 * active: the Live chat tab is showing. onUnreadChange(total): for the sidebar badge.
 */
export default function AdminChat({ adminKey, active = true, onUnreadChange, onOpenStudent, openSessionId }) {
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState('');
  const [conversations, setConversations] = useState([]);
  const [online, setOnline] = useState(() => new Set());
  const [typing, setTyping] = useState({});
  const [selectedId, setSelectedId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [loadingThread, setLoadingThread] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');

  const socketRef = useRef(null);
  const selectedRef = useRef(null);
  const activeRef = useRef(active);
  const threadRef = useRef(null);
  const inputRef = useRef(null);
  const typingTimers = useRef({});
  const myTypingTimer = useRef(null);
  const myTypingSent = useRef(false);

  selectedRef.current = selectedId;
  activeRef.current = active;

  const openConversation = useCallback((sessionId) => {
    const socket = socketRef.current;
    setSelectedId(sessionId);
    setMessages([]);
    setSendError('');
    if (!socket || !sessionId) return;
    setLoadingThread(true);
    socket.timeout(10000).emit('admin:open', { sessionId }, (err, res) => {
      if (selectedRef.current !== sessionId) return;
      setLoadingThread(false);
      if (err || !res?.ok) {
        setSendError(res?.error || 'This conversation could not be loaded.');
        return;
      }
      setMessages(res.messages || []);
    });
    setConversations((prev) => prev.map((c) => (c.sessionId === sessionId ? { ...c, unread: 0 } : c)));
  }, []);

  useEffect(() => {
    if (!adminKey) return undefined;
    const socket = io(getSocketUrl(), { transports: ['websocket', 'polling'] });
    socketRef.current = socket;

    socket.on('connect', () => {
      setConnected(true);
      setError('');
      socket.emit('admin:join', { adminKey });
      if (selectedRef.current) openConversation(selectedRef.current);
    });
    socket.on('disconnect', () => setConnected(false));
    socket.on('chat-error', (msg) => setError(String(msg)));

    socket.on('conversations', ({ items = [], online: onlineIds = [] }) => {
      setConversations(items);
      setOnline(new Set(onlineIds));
    });

    socket.on('presence', ({ sessionId, online: isOnline }) => {
      setOnline((prev) => {
        const next = new Set(prev);
        if (isOnline) next.add(sessionId); else next.delete(sessionId);
        return next;
      });
    });

    socket.on('conversation-read', ({ sessionId }) => {
      setConversations((prev) => prev.map((c) => (c.sessionId === sessionId ? { ...c, unread: 0 } : c)));
    });

    socket.on('typing', ({ sessionId, typing: isTyping, from }) => {
      if (from !== 'user') return;
      clearTimeout(typingTimers.current[sessionId]);
      setTyping((prev) => ({ ...prev, [sessionId]: isTyping }));
      if (isTyping) {
        typingTimers.current[sessionId] = setTimeout(() => setTyping((prev) => ({ ...prev, [sessionId]: false })), 5000);
      }
    });

    socket.on('message', (msg) => {
      const viewing = selectedRef.current === msg.sessionId && activeRef.current && !document.hidden;
      if (selectedRef.current === msg.sessionId) {
        setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
      }
      if (msg.sender === 'user') {
        setTyping((prev) => ({ ...prev, [msg.sessionId]: false }));
        if (viewing) socket.emit('admin:read', { sessionId: msg.sessionId });
        else beep();
      }
      setConversations((prev) => {
        const existing = prev.find((c) => c.sessionId === msg.sessionId);
        const updated = {
          sessionId: msg.sessionId,
          name: (msg.sender === 'user' && msg.senderName) || existing?.name || null,
          byuId: (msg.sender === 'user' && msg.byuId) || existing?.byuId || null,
          lastMessage: msg.message,
          lastSender: msg.sender,
          lastAt: msg.createdAt,
          startedAt: existing?.startedAt || msg.createdAt,
          unread: msg.sender === 'user' && !viewing ? (existing?.unread || 0) + 1 : (existing?.unread || 0)
        };
        return [updated, ...prev.filter((c) => c.sessionId !== msg.sessionId)];
      });
    });

    return () => {
      Object.values(typingTimers.current).forEach(clearTimeout);
      socket.disconnect();
      socketRef.current = null;
    };
  }, [adminKey, openConversation]);

  // Opened from a notification: go straight to that conversation once connected
  const openedFromLink = useRef(false);
  useEffect(() => {
    if (connected && openSessionId && !openedFromLink.current) {
      openedFromLink.current = true;
      openConversation(openSessionId);
    }
  }, [connected, openSessionId, openConversation]);

  const totalUnread = useMemo(() => conversations.reduce((sum, c) => sum + (c.unread || 0), 0), [conversations]);
  useEffect(() => { onUnreadChange?.(totalUnread); }, [totalUnread, onUnreadChange]);

  // Coming back to the tab with the conversation open counts as reading it
  useEffect(() => {
    const sid = selectedRef.current;
    if (!active || !sid) return;
    const convo = conversations.find((c) => c.sessionId === sid);
    if (convo?.unread) {
      socketRef.current?.emit('admin:read', { sessionId: sid });
      setConversations((prev) => prev.map((c) => (c.sessionId === sid ? { ...c, unread: 0 } : c)));
    }
  }, [active, conversations]);

  useLayoutEffect(() => {
    const el = threadRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, typing, selectedId, active]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return conversations.filter((c) => {
      if (filter === 'unread' && !c.unread) return false;
      if (filter === 'online' && !online.has(c.sessionId)) return false;
      if (!q) return true;
      return [c.name, c.byuId, c.lastMessage].some((v) => String(v || '').toLowerCase().includes(q));
    });
  }, [conversations, filter, query, online]);

  const selected = conversations.find((c) => c.sessionId === selectedId) || (selectedId ? { sessionId: selectedId } : null);

  const stopTyping = useCallback(() => {
    clearTimeout(myTypingTimer.current);
    if (myTypingSent.current && selectedRef.current) {
      socketRef.current?.emit('typing', { sessionId: selectedRef.current, typing: false });
    }
    myTypingSent.current = false;
  }, []);

  const send = (text) => {
    const message = String(text || '').trim();
    const socket = socketRef.current;
    if (!message || !socket || !selectedId || sending) return;
    setSending(true);
    setSendError('');
    stopTyping();
    socket.timeout(10000).emit('message', { sessionId: selectedId, text: message }, (err, res) => {
      setSending(false);
      if (err || !res?.ok) {
        setSendError(res?.error || 'The message could not be sent. Try again.');
        setDraft((d) => d || message);
      }
    });
    setDraft('');
    inputRef.current?.focus();
  };

  const onDraftChange = (e) => {
    setDraft(e.target.value);
    if (!selectedId) return;
    if (!myTypingSent.current) {
      socketRef.current?.emit('typing', { sessionId: selectedId, typing: true });
      myTypingSent.current = true;
    }
    clearTimeout(myTypingTimer.current);
    myTypingTimer.current = setTimeout(stopTyping, 1500);
  };

  const onKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send(draft);
    }
  };

  const selectedOnline = selected && online.has(selected.sessionId);

  return (
    <div className={`ac ${selectedId ? 'ac--thread-open' : ''}`}>
      {/* Inbox */}
      <aside className="ac-inbox" aria-label="Conversations">
        <div className="ac-inbox__head">
          <div className="ac-inbox__title">
            <h2>Conversations</h2>
            <span className={`ac-conn ${connected ? 'is-on' : ''}`}>{connected ? 'Connected' : 'Connecting…'}</span>
          </div>
          <label className="ac-search">
            <IconSearch size={16} />
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search name, BYU ID or message" aria-label="Search conversations" />
          </label>
          <div className="ac-filters" role="tablist" aria-label="Filter conversations">
            {[['all', 'All'], ['unread', `Unread${totalUnread ? ` (${totalUnread})` : ''}`], ['online', 'On the site']].map(([key, label]) => (
              <button key={key} type="button" role="tab" aria-selected={filter === key} className={filter === key ? 'is-active' : ''} onClick={() => setFilter(key)}>
                {label}
              </button>
            ))}
          </div>
        </div>

        {error && <p className="ac-error"><IconAlert size={16} /> {error}</p>}

        <ul className="ac-list">
          {visible.length === 0 ? (
            <li className="ac-list__empty">
              {conversations.length === 0 ? 'No conversations yet. When a student writes, it shows up here.' : 'Nothing matches.'}
            </li>
          ) : visible.map((c) => (
            <li key={c.sessionId}>
              <button
                type="button"
                className={`ac-item ${c.sessionId === selectedId ? 'is-selected' : ''} ${c.unread ? 'is-unread' : ''}`}
                onClick={() => openConversation(c.sessionId)}
              >
                <span className="ac-avatar">
                  {initials(c.name)}
                  {online.has(c.sessionId) && <span className="ac-avatar__dot" title="On the site now" />}
                </span>
                <span className="ac-item__main">
                  <span className="ac-item__row">
                    <span className="ac-item__name">{c.name || 'Guest'}</span>
                    <time className="ac-item__time" dateTime={c.lastAt}>{c.lastAt ? shortTime(c.lastAt) : ''}</time>
                  </span>
                  <span className="ac-item__row">
                    <span className="ac-item__preview">
                      {typing[c.sessionId] ? <em>Typing…</em> : <>{c.lastSender === 'admin' && 'You: '}{c.lastMessage}</>}
                    </span>
                    {c.unread > 0 && <span className="ac-item__badge">{c.unread}</span>}
                  </span>
                  {c.byuId && <span className="ac-item__id">BYU ID {c.byuId}</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </aside>

      {/* Thread */}
      <section className="ac-thread" aria-label="Conversation">
        {!selected ? (
          <div className="ac-thread__empty">
            <span className="ac-thread__empty-icon"><IconChat size={28} /></span>
            <h3>Pick a conversation</h3>
            <p>Students who write from the site appear on the left, newest first. Unanswered ones are marked in mango.</p>
          </div>
        ) : (
          <>
            <header className="ac-thread__head">
              <button type="button" className="ac-back" onClick={() => setSelectedId(null)} aria-label="Back to conversations">
                <IconArrowLeft size={18} />
              </button>
              <span className="ac-avatar ac-avatar--lg">
                {initials(selected.name)}
                {selectedOnline && <span className="ac-avatar__dot" />}
              </span>
              <div className="ac-thread__who">
                <h3>{selected.name || 'Guest'}</h3>
                <p>
                  {selectedOnline ? <span className="ac-live">On the site now</span> : 'Not on the site. They will see your reply next time they open the chat.'}
                </p>
              </div>
              {selected.byuId && onOpenStudent && (
                <button type="button" className="ac-ghost-btn" onClick={() => onOpenStudent(selected.byuId)}>
                  <IconUsers size={16} /> BYU ID {selected.byuId}
                </button>
              )}
            </header>

            <div className="ac-thread__body" ref={threadRef}>
              {loadingThread && <p className="ac-thread__note">Loading…</p>}
              <ol className="ac-msgs">
                {messages.map((m, i) => {
                  const prev = messages[i - 1];
                  const newDay = !prev || new Date(prev.createdAt).toDateString() !== new Date(m.createdAt).toDateString();
                  const mine = m.sender === 'admin';
                  return (
                    <li key={m.id || i} className="ac-msgs__item">
                      {newDay && <div className="ac-day"><span>{dayLabel(m.createdAt)}</span></div>}
                      <div className={`ac-msg ${mine ? 'ac-msg--mine' : ''}`}>
                        <div className="ac-msg__bubble">{m.message}</div>
                        <time className="ac-msg__time" dateTime={m.createdAt}>
                          {new Date(m.createdAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
                        </time>
                      </div>
                    </li>
                  );
                })}
                {typing[selected.sessionId] && (
                  <li className="ac-msgs__item">
                    <div className="ac-msg"><div className="ac-msg__bubble ac-typing" aria-label="Student is typing"><span /><span /><span /></div></div>
                  </li>
                )}
              </ol>
            </div>

            <div className="ac-saved" aria-label="Saved replies">
              {SAVED_REPLIES.map((r) => (
                <button key={r} type="button" onClick={() => { setDraft(r); inputRef.current?.focus(); }} title={r}>{r}</button>
              ))}
            </div>

            {sendError && <p className="ac-error ac-error--send"><IconAlert size={16} /> {sendError}</p>}

            <form className="ac-composer" onSubmit={(e) => { e.preventDefault(); send(draft); }}>
              <textarea
                ref={inputRef}
                rows={1}
                value={draft}
                onChange={onDraftChange}
                onKeyDown={onKeyDown}
                onBlur={stopTyping}
                placeholder={connected ? 'Write a reply. Enter sends, Shift+Enter adds a line.' : 'Connecting…'}
                maxLength={2000}
                aria-label="Reply"
              />
              <button type="submit" className="ac-send" disabled={!connected || sending || !draft.trim()}>
                <IconSend size={17} /> Send
              </button>
            </form>
          </>
        )}
      </section>
    </div>
  );
}
