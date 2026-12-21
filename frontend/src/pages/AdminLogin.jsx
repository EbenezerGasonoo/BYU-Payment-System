import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAdminAuth } from '../utils/AdminAuthContext';
import { Cowrie, Wordmark, BRAND } from '../components/Logo';
import {
  IconAlert, IconArrowRight, IconCard, IconChat, IconEye, IconEyeOff, IconGlobe, IconKey, IconRefresh, IconShield
} from '../components/AdminIcons';
import './AdminLogin.css';

const POINTS = [
  { icon: IconCard, text: 'Confirm payments and assign cards' },
  { icon: IconGlobe, text: "Watch each country's card float" },
  { icon: IconChat, text: 'Answer students on live chat' }
];

export default function AdminLogin() {
  const [key, setKey] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { adminLogin } = useAdminAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!key.trim()) { setError('Enter the admin key.'); return; }
    setLoading(true);
    setError('');
    const result = await adminLogin(key.trim());
    setLoading(false);
    if (result.success) {
      navigate('/admin', { replace: true });
    } else {
      setError(result.message || 'That key did not work. Check it and try again.');
    }
  };

  return (
    <div className="al-page">
      <aside className="al-panel">
        <Cowrie className="al-panel__shell" shell={BRAND.mango} slit="#08382a" />
        <Link to="/" className="al-panel__logo" aria-label="Knektpay home"><Wordmark variant="light" ground="#08382a" /></Link>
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
        <form className="al-form" onSubmit={handleSubmit} noValidate>
          <span className="al-badge"><IconShield size={15} /> Restricted access</span>
          <h1>Sign in</h1>
          <p className="al-lead">Enter the admin key to open the dashboard.</p>

          {error && (
            <div className="al-error" role="alert"><IconAlert size={18} /><span>{error}</span></div>
          )}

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
            {loading
              ? <><IconRefresh size={17} className="al-spin" /> Checking…</>
              : <>Open dashboard <IconArrowRight size={17} /></>}
          </button>

          <p className="al-note">For Knektpay staff only. Keep the key in a password manager and never share it in chat.</p>
          <Link to="/" className="al-back">Back to the student site</Link>
        </form>
      </main>
    </div>
  );
}
