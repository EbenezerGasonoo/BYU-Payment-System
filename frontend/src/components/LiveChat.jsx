import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { getSocketUrl } from '../utils/socketUrl';
import { STUDENT_TOKEN_KEY } from '../api/api';
import { useAuth } from '../utils/AuthContext';
import { IconChat, IconChevronDown, IconClose, IconSend } from './AdminIcons';
import './LiveChat.css';

// One conversation per browser. The long random id is what lets this browser read its own chat.
const SESSION_KEY = 'kp_chat_session';
const NAME_KEY = 'kp_chat_name';
const TOPICS = ['How do I pay my fees?', 'When will I get my card?', 'I paid but have no card yet', 'How do refunds work?'];

const newSessionId = () => {
  const uuid = window.crypto?.randomUUID?.()
    || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
  return `chat_${uuid}`;
};

const timeLabel = (iso) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

function beep() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.frequency.value = 740;
    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.start();
    osc.stop(ctx.currentTime + 0.35);
  } catch {
    // Sound is a nice-to-have
  }
}

export default function LiveChat() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [sessionId, setSessionId] = useState(() => localStorage.getItem(SESSION_KEY));
  const [connected, setConnected] = useState(false);
  const [supportOnline, setSupportOnline] = useState(false);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState('');
  const [name, setName] = useState(() => localStorage.getItem(NAME_KEY) || '');
  const [signedInName, setSignedInName] = useState(null);
  const [supportTyping, setSupportTyping] = useState(false);
  const [unread, setUnread] = useState(0);
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);

  const socketRef = useRef(null);
  const openRef = useRef(open);
  const listRef = useRef(null);
  const inputRef = useRef(null);
  const typingTimer = useRef(null);
  const typingSent = useRef(false);

  openRef.current = open;

  // Start a conversation the first time the chat is opened; reconnect to it on later visits
  useEffect(() => {
    if (open && !sessionId) {
      const id = newSessionId();
      localStorage.setItem(SESSION_KEY, id);
      setSessionId(id);
    }
  }, [open, sessionId]);

  useEffect(() => {
    if (!sessionId) return undefined;
    const socket = io(getSocketUrl(), { transports: ['websocket', 'polling'] });
    socketRef.current = socket;

    socket.on('connect', () => {
      setConnected(true);
      socket.emit('student:join', {
        sessionId,
        name: localStorage.getItem(NAME_KEY) || '',
        token: localStorage.getItem(STUDENT_TOKEN_KEY) || undefined
      });
    });
    socket.on('disconnect', () => setConnected(false));
    socket.on('joined', ({ signedIn, name: serverName }) => setSignedInName(signedIn ? serverName : null));
    socket.on('support-status', ({ online }) => setSupportOnline(Boolean(online)));
    socket.on('history', (list) => setMessages(Array.isArray(list) ? list : []));
    socket.on('message', (msg) => {
      setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
      if (msg.sender === 'admin') {
        setSupportTyping(false);
        if (!openRef.current || document.hidden) {
          setUnread((n) => n + 1);
          beep();
        }
      }
    });
    socket.on('typing', ({ from, typing }) => { if (from === 'admin') setSupportTyping(Boolean(typing)); });
    socket.on('chat-error', (msg) => setError(String(msg)));

    return () => { socket.disconnect(); socketRef.current = null; };
  }, [sessionId]);

  // A student who signs in mid-visit: reconnect so support sees their name and BYU ID
  useEffect(() => {
    const socket = socketRef.current;
    if (socket?.connected && user) socket.disconnect().connect();
  }, [user]);

  useLayoutEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, supportTyping, open]);

  useEffect(() => {
    if (open) {
      setUnread(0);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const stopTyping = useCallback(() => {
    clearTimeout(typingTimer.current);
    if (typingSent.current) socketRef.current?.emit('typing', { typing: false });
    typingSent.current = false;
  }, []);

  const send = (text) => {
    const message = String(text || '').trim();
    const socket = socketRef.current;
    if (!message || !socket || !connected || sending) return;
    setSending(true);
    setError('');
    stopTyping();
    socket.timeout(10000).emit('message', { text: message }, (timeoutErr, res) => {
      setSending(false);
      if (timeoutErr || !res?.ok) {
        setError(res?.error || 'The message could not be sent. Check your connection and try again.');
        setDraft((d) => d || message);
        return;
      }
      setMessages((prev) => (prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]));
    });
    setDraft('');
  };

  const onDraftChange = (e) => {
    setDraft(e.target.value);
    if (!typingSent.current) {
      socketRef.current?.emit('typing', { typing: true });
      typingSent.current = true;
    }
    clearTimeout(typingTimer.current);
    typingTimer.current = setTimeout(stopTyping, 1500);
  };

  const onKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send(draft);
    }
  };

  const saveName = (value) => {
    const clean = value.trim().slice(0, 60);
    setName(clean);
    if (clean) localStorage.setItem(NAME_KEY, clean); else localStorage.removeItem(NAME_KEY);
    socketRef.current?.emit('student:set-name', { name: clean });
  };

  const displayName = signedInName || user?.name || name;
  const firstName = displayName ? displayName.split(' ')[0] : '';
  const askName = !signedInName && !user && messages.length === 0;

  let status;
  if (!connected) status = { tone: 'wait', text: 'Connecting…' };
  else if (supportOnline) status = { tone: 'on', text: 'Online now. We usually reply in a few minutes.' };
  else status = { tone: 'away', text: "We're away. Leave a message and we'll reply here." };

  return (
    <div className="kp-chat">
      {open && (
        <section className="kp-chat__panel" role="dialog" aria-label="Chat with Knektpay support">
          <header className="kp-chat__head">
            <div className="kp-chat__avatar" aria-hidden="true">K</div>
            <div className="kp-chat__who">
              <h2>Knektpay support</h2>
              <p className={`kp-chat__status kp-chat__status--${status.tone}`}><span aria-hidden="true" />{status.text}</p>
            </div>
            <button type="button" className="kp-chat__icon-btn" onClick={() => setOpen(false)} aria-label="Close chat">
              <IconChevronDown size={20} />
            </button>
          </header>

          <div className="kp-chat__body" ref={listRef} aria-live="polite">
            {messages.length === 0 ? (
              <div className="kp-chat__welcome">
                <h3>{firstName ? `Hi ${firstName}!` : 'Hi there!'}</h3>
                <p>Ask us anything about paying your fees or your virtual card. A real person from our team will answer.</p>
                {askName && (
                  <label className="kp-chat__name">
                    <span>Your name</span>
                    <input
                      type="text"
                      defaultValue={name}
                      maxLength={60}
                      placeholder="So we know who we're talking to"
                      onBlur={(e) => saveName(e.target.value)}
                      autoComplete="name"
                    />
                  </label>
                )}
                <div className="kp-chat__topics">
                  {TOPICS.map((t) => (
                    <button key={t} type="button" onClick={() => send(t)} disabled={!connected || sending}>{t}</button>
                  ))}
                </div>
              </div>
            ) : (
              <ol className="kp-chat__list">
                {messages.map((m, i) => {
                  const mine = m.sender === 'user';
                  const prev = messages[i - 1];
                  const grouped = prev && prev.sender === m.sender && new Date(m.createdAt) - new Date(prev.createdAt) < 5 * 60 * 1000;
                  return (
                    <li key={m.id || i} className={`kp-msg ${mine ? 'kp-msg--mine' : 'kp-msg--theirs'} ${grouped ? 'kp-msg--grouped' : ''}`}>
                      {!mine && !grouped && <span className="kp-msg__name">{m.senderName || 'Knektpay support'}</span>}
                      <div className="kp-msg__bubble">{m.message}</div>
                      <time className="kp-msg__time" dateTime={m.createdAt}>{timeLabel(m.createdAt)}</time>
                    </li>
                  );
                })}
                {supportTyping && (
                  <li className="kp-msg kp-msg--theirs" aria-label="Support is typing">
                    <div className="kp-msg__bubble kp-msg__typing"><span /><span /><span /></div>
                  </li>
                )}
              </ol>
            )}
          </div>

          {error && <p className="kp-chat__error" role="alert">{error}</p>}

          <form className="kp-chat__composer" onSubmit={(e) => { e.preventDefault(); send(draft); }}>
            <textarea
              ref={inputRef}
              rows={1}
              value={draft}
              onChange={onDraftChange}
              onKeyDown={onKeyDown}
              onBlur={stopTyping}
              placeholder={connected ? 'Write a message…' : 'Connecting…'}
              maxLength={2000}
              aria-label="Message"
            />
            <button type="submit" className="kp-chat__send" disabled={!connected || sending || !draft.trim()} aria-label="Send message">
              <IconSend size={18} />
            </button>
          </form>
        </section>
      )}

      <button
        type="button"
        className={`kp-chat__launcher ${open ? 'is-open' : ''}`}
        onClick={() => setOpen((o) => !o)}
        aria-label={open ? 'Close chat' : unread ? `Open chat, ${unread} new ${unread === 1 ? 'message' : 'messages'}` : 'Chat with support'}
        aria-expanded={open}
      >
        {open ? <IconClose size={22} /> : <IconChat size={24} />}
        {!open && unread > 0 && <span className="kp-chat__badge">{unread}</span>}
      </button>
    </div>
  );
}
