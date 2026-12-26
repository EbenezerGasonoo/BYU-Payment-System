import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { studentAPI } from '../api/api';
import { useAuth } from '../utils/AuthContext';
import { SERVICE, SUPPORT } from '../utils/siteInfo';
import { COUNTRY_LIST, formatRequestPaid, getCountry, requestCurrency } from '../utils/countries';
import { matchStudentCountry, rememberCountryChoice } from '../utils/detectCountry';

const BYU_PAYMENT_URL = 'https://my.byupathway.edu';

// ── Status helpers ──────────────────────────────────────────────

// Turns the backend's status + paymentStatus pair into what the student needs to know
function describeRequest(req) {
  if (req.refundStatus === 'refunded') return { key: 'refunded', label: 'Refunded', tone: 'neutral' };
  if (req.refundStatus === 'due') return { key: 'refund', label: 'Refund on the way', tone: 'info' };
  if (req.status === 'assigned') return { key: 'ready', label: 'Card ready', tone: 'ok' };
  if (req.status === 'paid') return { key: 'done', label: 'Completed', tone: 'neutral' };
  if (req.status === 'expired') return { key: 'expired', label: 'Expired', tone: 'neutral' };
  if (req.status === 'declined' || req.paymentStatus === 'failed') return { key: 'declined', label: 'Cancelled', tone: 'err' };
  if (req.paymentStatus === 'paid') return { key: 'preparing', label: 'Preparing card', tone: 'info' };
  return { key: 'awaiting', label: 'Awaiting payment', tone: 'warn' };
}

const isOpen = (req) => ['awaiting', 'preparing', 'ready'].includes(describeRequest(req).key);

const formatDate = (date) =>
  date
    ? new Date(date).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
    : '—';

const formatUsd = (value) => `$${(Number(value) || 0).toFixed(2)}`;

function useNow(intervalMs = 30000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}

function timeLeft(expiresAt, now) {
  if (!expiresAt) return null;
  const ms = new Date(expiresAt).getTime() - now;
  if (ms <= 0) return 'expired';
  const hours = Math.floor(ms / 3600000);
  const minutes = Math.floor((ms % 3600000) / 60000);
  return hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`;
}

// ── Pieces ──────────────────────────────────────────────────────

function StatusBadge({ req }) {
  const { label, tone } = describeRequest(req);
  return <span className={`cp-badge cp-badge--${tone}`}>{label}</span>;
}

const STEPS = [
  { key: 'awaiting', label: 'Pay' },
  { key: 'preparing', label: 'Card prepared' },
  { key: 'ready', label: 'Card ready' }
];

function Progress({ current }) {
  const index = STEPS.findIndex((s) => s.key === current);
  return (
    <ol className="cp-progress" aria-label="Request progress">
      {STEPS.map((step, i) => (
        <li key={step.key} className={i < index ? 'is-done' : i === index ? 'is-current' : ''}>
          <span className="cp-progress__dot" aria-hidden="true" />
          {step.label}
        </li>
      ))}
    </ol>
  );
}

function Hero({ req, studentName, now, onFreeze, freezing, onCancel, cancelling, onRefresh, refreshing }) {
  const state = describeRequest(req).key;
  const paysWithPaystack = requestCurrency(req) === 'NGN';
  const [payError, setPayError] = useState('');
  const [opening, setOpening] = useState(false);
  const trackPath = `/track/${req.requestToken}`;

  const payWithPaystack = async () => {
    setPayError('');
    setOpening(true);
    try {
      const res = await studentAPI.initializePaystack(req.requestToken);
      if (res.success && res.authorizationUrl) {
        window.location.href = res.authorizationUrl;
        return;
      }
      setPayError(res.message || 'Could not open the Paystack checkout.');
    } catch (err) {
      setPayError(err.response?.data?.message || 'Could not open the Paystack checkout.');
    }
    setOpening(false);
  };

  const meta = (
    <p className="cp-small cp-muted">
      Reference <span className="cp-num">{req.requestToken}</span> · {formatDate(req.createdAt)}
    </p>
  );

  if (state === 'ready') {
    const remaining = timeLeft(req.expiresAt, now);
    const frozen = req.cardStatus === 'frozen';
    const last4 = String(req.virtualCardNumber || '').replace(/\D/g, '').slice(-4);
    return (
      <section className="cp-hero-card" aria-labelledby="hero-title">
        <h2 id="hero-title" className="cp-hero-card__title">Your card is ready</h2>
        {remaining && (
          <p className={`cp-expiry ${remaining === 'expired' ? 'is-expired' : ''}`} role="timer">
            {remaining === 'expired' ? 'This card has expired' : `Expires in ${remaining}`}
          </p>
        )}
        {frozen && <p className="cp-alert cp-alert--info">This card is frozen. Unfreeze it before you pay.</p>}
        <div className={`cp-vcard ${frozen ? 'is-frozen' : ''}`}>
          <div className="cp-vcard__top"><span>One-time USD card</span><strong>{formatUsd(req.amount)}</strong></div>
          <div className="cp-vcard__number cp-num">•••• •••• •••• {last4}</div>
          <div className="cp-vcard__bottom"><span>{req.cardholderName || studentName}</span><span>Expiry ••/••</span><span>CVV •••</span></div>
        </div>
        <Link to={trackPath} className="cp-btn cp-btn--primary cp-btn--lg cp-btn--block">Use my card</Link>
        <button type="button" className="cp-btn cp-btn--secondary cp-btn--block" onClick={onFreeze} disabled={freezing}>
          {freezing ? 'Updating…' : frozen ? 'Unfreeze card' : 'Freeze card'}
        </button>
        {meta}
      </section>
    );
  }

  if (state === 'preparing') {
    return (
      <section className="cp-hero-card" aria-labelledby="hero-title">
        <h2 id="hero-title" className="cp-hero-card__title">Your card is being prepared</h2>
        <p>Payment received. Your <strong className="cp-num">{formatUsd(req.amount)}</strong> card usually takes {SERVICE.processingTime} ({SUPPORT.hours}). We email you when it is ready.</p>
        <Progress current={state} />
        <Link to={trackPath} className="cp-btn cp-btn--secondary cp-btn--block">Open step-by-step view</Link>
        <button type="button" className="cp-btn cp-btn--ghost cp-btn--block" onClick={onRefresh} disabled={refreshing}>
          {refreshing ? 'Checking…' : 'Check again'}
        </button>
        {meta}
      </section>
    );
  }

  return (
    <section className="cp-hero-card" aria-labelledby="hero-title">
      <h2 id="hero-title" className="cp-hero-card__title">Waiting for your payment</h2>
      <p>
        We have not received your {paysWithPaystack ? 'Paystack' : 'Mobile Money'} payment of{' '}
        <strong className="cp-num">{formatRequestPaid(req)}</strong> for a <strong className="cp-num">{formatUsd(req.amount)}</strong> card yet.
      </p>
      <Progress current={state} />
      <p className="cp-small cp-muted">
        {paysWithPaystack
          ? 'If you closed Paystack before paying, continue to finish. If you were charged and this still shows unpaid, do not pay again: contact support with your reference.'
          : 'A Hubtel prompt can take a few minutes to confirm. Manual Mobile Money is confirmed by our team in support hours, so do not cancel. If you did not pay at all, cancel and start again.'}
      </p>
      {payError && <div className="cp-alert cp-alert--error" role="status">{payError}</div>}
      {paysWithPaystack && (
        <button type="button" className="cp-btn cp-btn--primary cp-btn--lg cp-btn--block" onClick={payWithPaystack} disabled={opening}>
          {opening ? 'Opening checkout…' : 'Continue to Paystack'}
        </button>
      )}
      <button type="button" className="cp-btn cp-btn--secondary cp-btn--block" onClick={onRefresh} disabled={refreshing}>
        {refreshing ? 'Checking…' : 'Check again'}
      </button>
      <button type="button" className="cp-btn cp-btn--ghost cp-btn--danger cp-btn--block" onClick={onCancel} disabled={cancelling}>
        {cancelling ? 'Cancelling…' : 'Cancel request'}
      </button>
      {meta}
    </section>
  );
}

function HowToPay() {
  return (
    <section className="cp-card">
      <div className="cp-card__body">
        <h2 className="cp-h3">Paying with your card</h2>
        <ol className="cp-howto">
          <li>Sign in at <strong>my.byupathway.edu</strong> and go to the payment page.</li>
          <li>Choose to pay by card.</li>
          <li>Copy the card number, name, expiry and CVV from this page.</li>
          <li>Pay the exact amount the card was issued for.</li>
        </ol>
        <p className="cp-small cp-muted" style={{ marginTop: 14 }}>
          Problem paying? Message us on{' '}
          <a href={SUPPORT.whatsappUrl} target="_blank" rel="noopener noreferrer">WhatsApp</a> with your request reference.
        </p>
      </div>
    </section>
  );
}

// Students pick where they pay from; older accounts start as Ghana
function CountrySetting({ student, locked, onSaved }) {
  const current = getCountry(student?.countryCode);
  const [value, setValue] = useState(current.code);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => { setValue(current.code); }, [current.code]);

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      const res = await studentAPI.updateCountry(value, student?.byuId);
      rememberCountryChoice(student?.byuId);
      onSaved(res.student, res.message);
    } catch (err) {
      setError(err.response?.data?.message || 'Could not change your country. Try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="cp-card">
      <div className="cp-card__body cp-form">
        <h2 className="cp-h3">Country</h2>
        <p className="cp-small cp-muted">
          {current.comingSoon
            ? `Payments from ${current.name} are coming soon. You cannot request a card yet.`
            : `You pay in ${current.currencyName} (${current.currency}) by ${current.payWith}.`}
        </p>
        <div className="cp-field">
          <label htmlFor="dash-country">Country you pay from</label>
          <select id="dash-country" value={value} onChange={(e) => setValue(e.target.value)} disabled={locked || saving}>
            {COUNTRY_LIST.map((c) => (
              <option key={c.code} value={c.code} disabled={c.comingSoon && c.code !== current.code}>
                {c.name} ({c.comingSoon ? 'coming soon' : c.currency})
              </option>
            ))}
          </select>
          {locked && <small>Finish or cancel your unpaid request before changing country.</small>}
        </div>
        {error && <div className="cp-alert cp-alert--error" role="status">{error}</div>}
        {value !== current.code && !locked && (
          <button type="button" className="cp-btn cp-btn--primary" onClick={save} disabled={saving}>
            {saving ? 'Saving…' : `Switch to ${getCountry(value).name}`}
          </button>
        )}
      </div>
    </section>
  );
}

function History({ requests }) {
  if (requests.length === 0) return null;
  return (
    <section aria-labelledby="hist-title">
      <h2 id="hist-title" className="cp-h3" style={{ marginBottom: 10 }}>Past requests</h2>
      <ul className="cp-hist">
        {requests.map((req) => (
          <li key={req._id || req.id}>
            <Link to={`/track/${req.requestToken}`} className="cp-hist__row">
              <span>
                <strong className="cp-num">{formatUsd(req.amount)}</strong>
                <span className="cp-small cp-muted"> · {formatRequestPaid(req)}</span>
                <span className="cp-small cp-muted" style={{ display: 'block' }}>{formatDate(req.createdAt)} · <span className="cp-num">{req.requestToken || '—'}</span></span>
              </span>
              <StatusBadge req={req} />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

// ── Page ────────────────────────────────────────────────────────

function StudentDashboard() {
  const { user } = useAuth();
  const byuId = user?.byuId || '';
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [freezing, setFreezing] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const now = useNow();
  const [switchedFrom, setSwitchedFrom] = useState(null); // country code before an automatic switch

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2500);
  };

  const load = useCallback(async ({ quiet = false } = {}) => {
    if (!byuId) return;
    quiet ? setRefreshing(true) : setLoading(true);
    setError('');
    try {
      const response = await studentAPI.getDashboard(byuId);
      setData(response.data);
      localStorage.setItem('hasViewedDashboard', 'true');
      const before = response.data?.student;
      matchStudentCountry(before, response.data?.cardRequests).then((updated) => {
        if (!updated) return;
        setData((prev) => ({ ...prev, student: updated }));
        setSwitchedFrom(getCountry(before.countryCode).code);
      });
    } catch (err) {
      setError(err.response?.data?.message || 'We could not load your account. Please try again.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [byuId]);

  useEffect(() => { load(); }, [load]);

  const requests = data?.cardRequests || [];
  const current = requests.find(isOpen) || null;
  const past = requests.filter((r) => r !== current);
  const student = data?.student;
  const firstName = (student?.name || user?.name || '').split(' ')[0];
  const totalCompletedUsd = requests
    .filter((r) => ['done', 'ready'].includes(describeRequest(r).key))
    .reduce((sum, r) => sum + (Number(r.amount) || 0), 0);

  const undoSwitch = async () => {
    try {
      const res = await studentAPI.updateCountry(switchedFrom, byuId);
      rememberCountryChoice(byuId);
      setData((prev) => ({ ...prev, student: res.student }));
      setSwitchedFrom(null);
      showToast(res.message || 'Country updated');
    } catch (err) {
      showToast(err.response?.data?.message || 'Could not change your country. Try again.');
    }
  };

  const handleFreeze = async () => {
    if (!current) return;
    setFreezing(true);
    try {
      const result = await studentAPI.freezeCard(current.id || current._id);
      if (result?.success) {
        setData((prev) => ({
          ...prev,
          cardRequests: prev.cardRequests.map((r) => (r === current ? { ...r, cardStatus: result.cardStatus } : r))
        }));
        showToast(result.cardStatus === 'frozen' ? 'Card frozen' : 'Card unfrozen');
      }
    } catch {
      showToast('Could not update the card. Try again.');
    } finally {
      setFreezing(false);
    }
  };

  const handleCancel = async () => {
    if (!current || !window.confirm('Cancel this request? Only do this if you did not pay anything for it.')) return;
    setCancelling(true);
    try {
      await studentAPI.paymentFailed({ paymentReference: current.paymentReference, reason: 'Cancelled by student' });
      showToast('Request cancelled');
      await load({ quiet: true });
    } catch {
      showToast('Could not cancel. Contact support.');
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div className="cp-flow cp-flow--wide">
      <header className="cp-dash__head">
        <div>
          <h1>{firstName ? `Hello, ${firstName}` : 'Your account'}</h1>
          <p className="cp-small cp-muted">BYU ID <span className="cp-num">{byuId}</span>{student?.email && <> · {student.email}</>}</p>
        </div>
        <button type="button" className="cp-btn cp-btn--ghost" onClick={() => load({ quiet: true })} disabled={refreshing || loading}>
          {refreshing ? 'Refreshing…' : 'Refresh'}
        </button>
      </header>

      {error && <div className="cp-alert cp-alert--error" role="alert">{error}</div>}

      {switchedFrom && student && (
        <div className="cp-alert cp-alert--info" role="status">
          It looks like you are in {getCountry(student.countryCode).name}, so you now pay in {getCountry(student.countryCode).currencyName}.{' '}
          <button type="button" className="cp-linkbtn" onClick={undoSwitch}>Switch back to {getCountry(switchedFrom).name}</button>
        </div>
      )}

      {student && student.isVerified === false && (
        <div className="cp-note">
          <strong>Confirm your email to request a card.</strong> Open the link we sent to {student.email}. Check spam, or{' '}
          <Link to="/contact">contact support</Link>.
        </div>
      )}

      {loading ? (
        <p role="status"><span className="cp-spinner" /> Loading your account…</p>
      ) : (
        <>
          {current ? (
            <Hero
              req={current}
              studentName={student?.name || user?.name}
              now={now}
              onFreeze={handleFreeze}
              freezing={freezing}
              onCancel={handleCancel}
              cancelling={cancelling}
              onRefresh={() => load({ quiet: true })}
              refreshing={refreshing}
            />
          ) : (
            <section className="cp-hero-card" aria-labelledby="hero-title">
              <h2 id="hero-title" className="cp-hero-card__title">Ready to pay your school?</h2>
              <p>Request a card for the exact amount you owe. Cards are valid for {SERVICE.cardValidity} after they are issued, so request one when you are ready to pay.</p>
              <Link to="/request" className="cp-btn cp-btn--primary cp-btn--lg cp-btn--block">Request a card</Link>
              {totalCompletedUsd > 0 && <p className="cp-small cp-muted">Paid through Knektpay so far: <strong className="cp-num">{formatUsd(totalCompletedUsd)}</strong></p>}
            </section>
          )}

          <History requests={past} />

          <details className="cp-fold">
            <summary>How to pay with your card</summary>
            <HowToPay />
          </details>
          {student && (
            <details className="cp-fold">
              <summary>Country and currency</summary>
              <CountrySetting
                student={student}
                locked={Boolean(current && describeRequest(current).key === 'awaiting')}
                onSaved={(updated, msg) => {
                  if (updated) setData((prev) => ({ ...prev, student: updated }));
                  showToast(msg || 'Country updated');
                }}
              />
            </details>
          )}
        </>
      )}

      {toast && <div className="cp-toast" role="status">{toast}</div>}
    </div>
  );
}

export default StudentDashboard;
