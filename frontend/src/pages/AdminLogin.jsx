import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAdminAuth } from '../utils/AdminAuthContext';
import { adminAuthAPI } from '../api/api';
import { Cowrie, Wordmark, BRAND } from '../components/Logo';
import {
  IconAlert, IconArrowLeft, IconArrowRight, IconCard, IconChat, IconCheckCircle, IconEye, IconEyeOff, IconGlobe,
  IconKey, IconMail, IconRefresh, IconShield
} from '../components/AdminIcons';
import { isInstalledApp } from '../utils/installedApp';
import './AdminLogin.css';

const POINTS = [
  { icon: IconCard, text: 'Confirm payments and assign cards' },
  { icon: IconGlobe, text: "Watch each country's card float" },
  { icon: IconChat, text: 'Answer students on live chat' }
];

const errorText = (err, fallback) => err?.response?.data?.message || fallback;

// Remember that a code was emailed (the address only, for 10 minutes), so the code step survives
// the phone reloading the app while the admin copies the code from their email
const PENDING_KEY = 'kp_admin_code_pending';
const PENDING_MS = 10 * 60 * 1000;
function readPending() {
  try {
    const p = JSON.parse(localStorage.getItem(PENDING_KEY) || 'null');
    if (p && typeof p.email === 'string' && Date.now() - p.at < PENDING_MS) return p;
  } catch { /* ignore */ }
  localStorage.removeItem(PENDING_KEY);
  return null;
}
const savePending = (email) => localStorage.setItem(PENDING_KEY, JSON.stringify({ email, at: Date.now() }));
const clearPending = () => localStorage.removeItem(PENDING_KEY);

export default function AdminLogin() {
  const { adminLogin, adminLoginWithSession } = useAdminAuth();
  const navigate = useNavigate();

  // Which ways to sign in the server offers. The key always works.
  const [emailEnabled, setEmailEnabled] = useState(false);
  const [pending] = useState(readPending);
  const inApp = isInstalledApp();
  const [mode, setMode] = useState(pending ? 'email' : 'key');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // Admin key
  const [key, setKey] = useState('');
  const [show, setShow] = useState(false);

  // Email code
  const [email, setEmail] = useState(pending?.email || '');
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(Boolean(pending));
  const [resendIn, setResendIn] = useState(0);

  useEffect(() => {
    let alive = true;
    adminAuthAPI.options()
      .then((o) => { if (alive && o.emailCode) { setEmailEnabled(true); setMode('email'); } })
      .catch(() => {});
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (resendIn <= 0) return undefined;
    const t = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  const switchMode = (next) => { setMode(next); setError(''); };

  const submitKey = async (e) => {
    e.preventDefault();
    if (!key.trim()) { setError('Enter the admin key.'); return; }
    setLoading(true);
    setError('');
    const result = await adminLogin(key.trim());
    setLoading(false);
    if (result.success) navigate('/admin', { replace: true });
    else setError(result.message || 'That key did not work. Check it and try again.');
  };

  const sendCode = async (e) => {
    e?.preventDefault();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { setError('Enter a valid email address.'); return; }
    setLoading(true);
    setError('');
    try {
      const res = await adminAuthAPI.requestCode(email.trim());
      setCodeSent(true);
      savePending(email.trim());
      setCode('');
      setResendIn(res.resendAfter || 60);
    } catch (err) {
      setError(errorText(err, 'The code could not be sent. Try again, or use the admin key.'));
    } finally {
      setLoading(false);
    }
  };

  const submitCode = async (e) => {
    e.preventDefault();
    if (code.length !== 6) { setError('Enter the 6-digit code from the email.'); return; }
    setLoading(true);
    setError('');
    try {
      const res = await adminAuthAPI.verifyCode(email.trim(), code);
      adminLoginWithSession(res.token);
      clearPending();
      navigate('/admin', { replace: true });
    } catch (err) {
      setError(errorText(err, 'That code did not work. Try again.'));
      setLoading(false);
    }
  };

  const changeEmail = () => { clearPending(); setCodeSent(false); setCode(''); setError(''); };

  const errorBox = error && (
    <div className="al-error" role="alert"><IconAlert size={18} /><span>{error}</span></div>
  );

  return (
    <div className="al-page">
      <aside className="al-panel">
        <Cowrie className="al-panel__shell" shell={BRAND.mango} slit="#08382a" />
        {inApp
          ? <span className="al-panel__logo"><Wordmark variant="light" ground="#08382a" /></span>
          : <Link to="/" className="al-panel__logo" aria-label="Knektpay home"><Wordmark variant="light" ground="#08382a" /></Link>}
        <div className="al-panel__copy">
          <span className="al-eyebrow">Admin</span>
          <h2>Run Knektpay from one place.</h2>
          <ul className="al-points">
            {POINTS.map(({ icon: PointIcon, text }) => (
              <li key={text}><span className="al-points__icon"><PointIcon size={18} /></span>{text}</li>
            ))}
          </ul>
        </div>
        <p className="al-panel__foot">Knektpay is independent of BYU-Pathway Worldwide and Brigham Young University.</p>
      </aside>

      <main className="al-main">
        <div className="al-form">
          <span className="al-badge"><IconShield size={15} /> Restricted access</span>
          <h1>Sign in</h1>
          <p className="al-lead">
            {mode === 'email' ? 'We will email you a 6-digit code.' : 'Enter the admin key to open the dashboard.'}
          </p>

          {emailEnabled && (
            <div className="al-tabs" role="tablist" aria-label="How to sign in">
              <button type="button" role="tab" aria-selected={mode === 'email'} className={`al-tab ${mode === 'email' ? 'is-active' : ''}`} onClick={() => switchMode('email')}>
                <IconMail size={16} /> Email code
              </button>
              <button type="button" role="tab" aria-selected={mode === 'key'} className={`al-tab ${mode === 'key' ? 'is-active' : ''}`} onClick={() => switchMode('key')}>
                <IconKey size={16} /> Admin key
              </button>
            </div>
          )}

          {mode === 'email' && !codeSent && (
            <form onSubmit={sendCode} noValidate className="al-stack">
              {errorBox}
              <label className="al-label" htmlFor="adminEmail">Work email</label>
              <div className={`al-input ${error ? 'al-input--error' : ''}`}>
                <IconMail size={18} />
                <input
                  id="adminEmail"
                  type="email"
                  className="al-input__plain"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => { setEmail(e.target.value); setError(''); }}
                  autoComplete="email"
                  autoFocus
                />
              </div>
              <button type="submit" className="al-submit" disabled={loading}>
                {loading ? <><IconRefresh size={17} className="al-spin" /> Sending…</> : <>Email me a code <IconArrowRight size={17} /></>}
              </button>
            </form>
          )}

          {mode === 'email' && codeSent && (
            <form onSubmit={submitCode} noValidate className="al-stack">
              <div className="al-sent"><IconCheckCircle size={18} /><span>If <strong>{email.trim()}</strong> can sign in, a code is on its way. It works for 10 minutes.</span></div>
              {errorBox}
              <label className="al-label" htmlFor="adminCode">6-digit code</label>
              <div className={`al-input ${error ? 'al-input--error' : ''}`}>
                <input
                  id="adminCode"
                  className="al-input__code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  placeholder="000000"
                  value={code}
                  onChange={(e) => { setCode(e.target.value.replace(/\D/g, '').slice(0, 6)); setError(''); }}
                  autoFocus
                />
              </div>
              <button type="submit" className="al-submit" disabled={loading}>
                {loading ? <><IconRefresh size={17} className="al-spin" /> Checking…</> : <>Open dashboard <IconArrowRight size={17} /></>}
              </button>
              <div className="al-row">
                <button type="button" className="al-link" onClick={changeEmail}><IconArrowLeft size={15} /> Use a different email</button>
                <button type="button" className="al-link" onClick={sendCode} disabled={resendIn > 0 || loading}>
                  {resendIn > 0 ? `Send a new code in ${resendIn}s` : 'Send a new code'}
                </button>
              </div>
            </form>
          )}

          {mode === 'key' && (
            <form onSubmit={submitKey} noValidate className="al-stack">
              {errorBox}
              <label className="al-label" htmlFor="adminKey">Admin key</label>
              <div className={`al-input ${error ? 'al-input--error' : ''}`}>
                <IconKey size={18} />
                <input
                  id="adminKey"
                  type={show ? 'text' : 'password'}
                  placeholder="Paste or type your key"
                  value={key}
                  onChange={(e) => { setKey(e.target.value); setError(''); }}
                  autoComplete="current-password"
                  spellCheck={false}
                  autoFocus
                  aria-invalid={error ? 'true' : 'false'}
                />
                <button type="button" className="al-input__toggle" onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide key' : 'Show key'}>
                  {show ? <IconEyeOff size={18} /> : <IconEye size={18} />}
                </button>
              </div>
              <button id="admin-login-submit" type="submit" className="al-submit" disabled={loading}>
                {loading ? <><IconRefresh size={17} className="al-spin" /> Checking…</> : <>Open dashboard <IconArrowRight size={17} /></>}
              </button>
            </form>
          )}

          <p className="al-note">For Knektpay staff only. Never share a key or code in chat.</p>
          {!inApp && <Link to="/" className="al-back">Back to the student site</Link>}
        </div>
      </main>
    </div>
  );
}
