import { useCallback, useEffect, useState } from 'react';
import { adminPushAPI } from '../api/api';
import { IconAlert, IconBell, IconCheckCircle, IconClose, IconDownload, IconPhone } from './AdminIcons';
import './AdminNotifications.css';

const TOPIC_LABELS = {
  chat: { title: 'Live chat messages', sub: 'When a student writes to support' },
  payments: { title: 'Payments received', sub: 'When a student pays and needs a card' }
};

const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
const isIOS = /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && typeof document !== 'undefined' && 'ontouchend' in document);
const isAndroid = /Android/.test(ua);
const isStandalone = () => window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;
const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

function deviceLabel() {
  if (isIOS) return /iPad/.test(ua) ? 'iPad' : 'iPhone';
  if (isAndroid) return 'Android phone';
  if (/Windows/.test(ua)) return 'Windows computer';
  if (/Macintosh/.test(ua)) return 'Mac';
  return 'This device';
}

// VAPID public key (base64url) to the bytes PushManager wants
function keyToBytes(base64url) {
  const padded = `${base64url}${'='.repeat((4 - (base64url.length % 4)) % 4)}`.replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
}

async function getRegistration() {
  if (!('serviceWorker' in navigator)) return null;
  const existing = await navigator.serviceWorker.getRegistration();
  if (existing) return navigator.serviceWorker.ready;
  return null;
}

const errText = (err, fallback) => err?.response?.data?.message || err?.message || fallback;

/** "Phone alerts" panel: install the admin as an app and turn push notifications on for this device. */
export default function AdminNotifications({ adminKey, onClose }) {
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [serverEnabled, setServerEnabled] = useState(false);
  const [publicKey, setPublicKey] = useState(null);
  const [endpoint, setEndpoint] = useState(null);
  const [subscribed, setSubscribed] = useState(false);
  const [topics, setTopics] = useState({ chat: true, payments: true });
  const [permission, setPermission] = useState(() => (typeof Notification !== 'undefined' ? Notification.permission : 'default'));
  const [hasWorker, setHasWorker] = useState(true);
  const [installPrompt, setInstallPrompt] = useState(() => window.deferredPrompt || null);
  const [installed, setInstalled] = useState(isStandalone);
  const [message, setMessage] = useState(null); // { tone: 'ok' | 'err', text }

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const cfg = await adminPushAPI.config(adminKey);
      setServerEnabled(Boolean(cfg.enabled));
      setPublicKey(cfg.publicKey || null);
      if (pushSupported()) {
        const reg = await getRegistration();
        setHasWorker(Boolean(reg));
        const sub = reg ? await reg.pushManager.getSubscription() : null;
        setEndpoint(sub?.endpoint || null);
        if (sub) {
          const st = await adminPushAPI.status(adminKey, sub.endpoint);
          setSubscribed(Boolean(st.subscribed));
          if (st.topics) setTopics(st.topics);
        } else {
          setSubscribed(false);
        }
      }
    } catch (err) {
      setMessage({ tone: 'err', text: errText(err, 'Could not check notification settings.') });
    } finally {
      setLoading(false);
    }
  }, [adminKey]);

  useEffect(() => { refresh(); }, [refresh]);

  useEffect(() => {
    const onPrompt = (e) => { e.preventDefault(); window.deferredPrompt = e; setInstallPrompt(e); };
    const onInstalled = () => { setInstalled(true); setInstallPrompt(null); };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  const install = async () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    const choice = await installPrompt.userChoice.catch(() => null);
    if (choice?.outcome === 'accepted') setInstalled(true);
    window.deferredPrompt = null;
    setInstallPrompt(null);
  };

  const turnOn = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const result = await Notification.requestPermission();
      setPermission(result);
      if (result !== 'granted') {
        setMessage({ tone: 'err', text: 'Notifications are blocked for this site. Allow them in your browser or phone settings, then try again.' });
        return;
      }
      const reg = await getRegistration();
      if (!reg) throw new Error('The app is still loading. Reload the page and try again.');
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyToBytes(publicKey) });
      }
      const res = await adminPushAPI.subscribe(adminKey, sub.toJSON(), deviceLabel(), topics);
      setEndpoint(sub.endpoint);
      setSubscribed(Boolean(res.subscribed));
      if (res.topics) setTopics(res.topics);
      setMessage({ tone: 'ok', text: 'Notifications are on for this device.' });
    } catch (err) {
      setMessage({ tone: 'err', text: errText(err, 'Notifications could not be turned on.') });
    } finally {
      setBusy(false);
    }
  };

  const turnOff = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const reg = await getRegistration();
      const sub = reg ? await reg.pushManager.getSubscription() : null;
      if (sub) {
        await adminPushAPI.unsubscribe(adminKey, sub.endpoint);
        await sub.unsubscribe();
      }
      setSubscribed(false);
      setEndpoint(null);
      setMessage({ tone: 'ok', text: 'Notifications are off for this device.' });
    } catch (err) {
      setMessage({ tone: 'err', text: errText(err, 'Could not turn notifications off.') });
    } finally {
      setBusy(false);
    }
  };

  const toggleTopic = async (key) => {
    const next = { ...topics, [key]: !topics[key] };
    setTopics(next);
    if (!subscribed || !endpoint) return;
    try {
      const res = await adminPushAPI.topics(adminKey, endpoint, next);
      if (res.topics) setTopics(res.topics);
    } catch (err) {
      setTopics(topics);
      setMessage({ tone: 'err', text: errText(err, 'Could not save that change.') });
    }
  };

  const sendTest = async () => {
    setBusy(true);
    setMessage(null);
    try {
      await adminPushAPI.test(adminKey, endpoint);
      setMessage({ tone: 'ok', text: 'Test sent. It should appear in a few seconds.' });
    } catch (err) {
      setMessage({ tone: 'err', text: errText(err, 'The test could not be sent.') });
    } finally {
      setBusy(false);
    }
  };

  // What stops notifications on this device, if anything
  let blocker = null;
  if (!loading) {
    if (!serverEnabled) blocker = 'Notifications are not set up on the server yet. Add the VAPID keys on Railway (see the README), then reopen this panel.';
    else if (isIOS && !installed) blocker = 'On iPhone and iPad, notifications only work in the installed app. Install it first (steps above), then open KP Admin from your Home Screen and come back here.';
    else if (!pushSupported()) blocker = 'This browser does not support notifications. Try Chrome on Android or a computer, or the installed app on iPhone.';
    else if (!hasWorker) blocker = 'Notifications need the live site (byupay.vercel.app). They do not work in a local preview.';
    else if (permission === 'denied') blocker = 'Notifications are blocked for this site. Allow them in your browser or phone settings, then reopen this panel.';
  }

  return (
    <div className="an-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="an-panel" role="dialog" aria-modal="true" aria-labelledby="an-title">
        <header className="an-head">
          <span className="an-head__icon"><IconBell size={20} /></span>
          <div>
            <h2 id="an-title">Phone alerts</h2>
            <p>Get a notification when a student writes or pays.</p>
          </div>
          <button type="button" className="an-close" onClick={onClose} aria-label="Close"><IconClose size={18} /></button>
        </header>

        <section className="an-section">
          <h3><IconPhone size={16} /> Install the admin app</h3>
          {installed ? (
            <p className="an-good"><IconCheckCircle size={16} /> You are using the installed app.</p>
          ) : installPrompt ? (
            <>
              <p>Add KP Admin to your home screen. It opens straight to the admin, like any other app.</p>
              <button type="button" className="an-btn an-btn--primary" onClick={install}><IconDownload size={16} /> Install KP Admin</button>
            </>
          ) : isIOS ? (
            <ol className="an-steps">
              <li>Open this page in <strong>Safari</strong>.</li>
              <li>Tap the <strong>Share</strong> button, then <strong>Add to Home Screen</strong>.</li>
              <li>Open <strong>KP Admin</strong> from your Home Screen and sign in.</li>
            </ol>
          ) : (
            <ol className="an-steps">
              <li>Open this page on your phone in <strong>Chrome</strong>.</li>
              <li>Tap the <strong>⋮</strong> menu, then <strong>Add to Home screen</strong> or <strong>Install app</strong>.</li>
              <li>Open <strong>KP Admin</strong> and sign in.</li>
            </ol>
          )}
        </section>

        <section className="an-section">
          <h3><IconBell size={16} /> Notifications on this device</h3>
          {loading ? (
            <p className="an-muted">Checking…</p>
          ) : blocker ? (
            <p className="an-warn"><IconAlert size={16} /> <span>{blocker}</span></p>
          ) : (
            <>
              <ul className="an-topics">
                {Object.entries(TOPIC_LABELS).map(([key, t]) => (
                  <li key={key}>
                    <label className="an-switch">
                      <span>
                        <strong>{t.title}</strong>
                        <small>{t.sub}</small>
                      </span>
                      <input type="checkbox" role="switch" checked={topics[key] !== false} onChange={() => toggleTopic(key)} disabled={busy} />
                      <span className="an-switch__track" aria-hidden="true" />
                    </label>
                  </li>
                ))}
              </ul>
              {subscribed ? (
                <div className="an-actions">
                  <span className="an-good"><IconCheckCircle size={16} /> On for this {deviceLabel().toLowerCase()}</span>
                  <button type="button" className="an-btn" onClick={sendTest} disabled={busy}>Send a test</button>
                  <button type="button" className="an-btn an-btn--quiet" onClick={turnOff} disabled={busy}>Turn off</button>
                </div>
              ) : (
                <button type="button" className="an-btn an-btn--primary" onClick={turnOn} disabled={busy}>
                  <IconBell size={16} /> Turn on notifications
                </button>
              )}
            </>
          )}
          {message && <p className={message.tone === 'ok' ? 'an-good' : 'an-warn'} role="status">{message.tone === 'ok' ? <IconCheckCircle size={16} /> : <IconAlert size={16} />} <span>{message.text}</span></p>}
          <p className="an-muted an-small">Each phone or computer is turned on separately. Alerts show the student&apos;s name and the start of their message.</p>
        </section>
      </div>
    </div>
  );
}
