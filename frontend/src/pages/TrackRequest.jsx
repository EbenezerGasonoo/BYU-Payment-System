import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { studentAPI } from '../api/api';
import { useAuth } from '../utils/AuthContext';
import { formatRequestPaid } from '../utils/countries';
import ReceiptButton from '../components/ReceiptButton';

const POLL_MS = 15000;
const formatUsd = (v) => `$${(Number(v) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// Where the request is, in the student's terms
function stageOf(req) {
  if (req.refundStatus === 'due' || req.refundStatus === 'refunded') return 'refund';
  if (req.status === 'declined' || req.paymentStatus === 'failed') return 'cancelled';
  if (req.status === 'expired') return 'expired';
  if (req.status === 'assigned' || req.status === 'paid') return 'card';
  if (req.paymentStatus === 'paid') return 'preparing';
  return 'awaiting';
}

function timeLeft(expiresAt, now) {
  if (!expiresAt) return null;
  const ms = new Date(expiresAt).getTime() - now;
  if (ms <= 0) return null;
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  return h > 0 ? `${h} h ${m} min` : `${m} min`;
}

function Steps({ stage, paid }) {
  const items = [
    { key: 'paid', title: 'Payment received', note: paid },
    { key: 'prep', title: 'Preparing your card', note: 'Usually 2 to 4 business hours' },
    { key: 'ready', title: 'Card ready', note: 'It appears on this page and we email you' }
  ];
  const current = stage === 'awaiting' ? -1 : stage === 'preparing' ? 1 : 2;
  return (
    <ol className="cp-steps-list" aria-label="Request progress">
      {items.map((it, i) => (
        <li key={it.key} className={i < current ? 'is-done' : i === current ? 'is-current' : ''}>
          <strong>{it.title}</strong>
          <span>{it.note}</span>
        </li>
      ))}
    </ol>
  );
}

function CardScreen({ req, name, onPaid }) {
  const [shown, setShown] = useState(false);
  const [copied, setCopied] = useState('');
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);

  const digits = String(req.virtualCardNumber || '').replace(/\D/g, '');
  const grouped = digits.replace(/(.{4})/g, '$1 ').trim();
  const masked = `•••• •••• •••• ${digits.slice(-4)}`;
  const left = timeLeft(req.expiresAt, now);
  const frozen = req.cardStatus === 'frozen';

  const copy = async (label, value) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(label);
      setTimeout(() => setCopied(''), 1800);
    } catch { /* clipboard unavailable: details are visible to copy by hand */ }
  };

  return (
    <>
      <h1>Use your card now</h1>
      {left
        ? <p className="cp-expiry" role="timer">Expires in {left}</p>
        : <p className="cp-expiry is-expired">This card has expired. Contact support with reference {req.requestToken}.</p>}
      {frozen && <p className="cp-alert cp-alert--info">This card is frozen. Unfreeze it from your dashboard before paying.</p>}

      <div className={`cp-vcard ${frozen ? 'is-frozen' : ''}`}>
        <div className="cp-vcard__top"><span>One-time USD card</span><strong>{formatUsd(req.amount)}</strong></div>
        <div className="cp-vcard__number cp-num">{shown ? grouped : masked}</div>
        <div className="cp-vcard__bottom">
          <span>{req.cardholderName || name}</span>
          <span>Expiry {shown ? req.cardExpiryDate : '••/••'}</span>
          <span>CVV {shown ? req.cardCVV : '•••'}</span>
        </div>
      </div>

      <button type="button" className="cp-btn cp-btn--secondary cp-btn--lg" onClick={() => setShown(!shown)}>
        {shown ? 'Hide card details' : 'Show card details'}
      </button>
      {shown && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="cp-btn cp-btn--ghost" onClick={() => copy('number', digits)}>{copied === 'number' ? 'Copied' : 'Copy number'}</button>
          <button type="button" className="cp-btn cp-btn--ghost" onClick={() => copy('expiry', req.cardExpiryDate || '')}>{copied === 'expiry' ? 'Copied' : 'Copy expiry'}</button>
          <button type="button" className="cp-btn cp-btn--ghost" onClick={() => copy('cvv', req.cardCVV || '')}>{copied === 'cvv' ? 'Copied' : 'Copy CVV'}</button>
        </div>
      )}
      <p className="cp-flow__lead cp-muted" style={{ fontSize: 16 }}>
        Enter these details on the BYU-Pathway payment page. Card details stay here and are never sent by email.
      </p>

      <div className="cp-flow__spacer" />
      <a className="cp-btn cp-btn--secondary cp-btn--lg cp-btn--block" href="https://my.byupathway.edu" target="_blank" rel="noopener noreferrer">
        Open BYU-Pathway portal
      </a>
      <button type="button" className="cp-btn cp-btn--primary cp-btn--lg cp-btn--block" onClick={onPaid}>I have paid my school</button>
    </>
  );
}

function RateScreen({ requestToken, onDone }) {
  const [score, setScore] = useState(0);
  const [comment, setComment] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const send = async () => {
    setSaving(true);
    setError('');
    try {
      await studentAPI.submitRating(requestToken, { rating: score, comment });
      onDone();
    } catch (err) {
      // Already rated is fine: they have nothing more to do
      if (err.response?.status === 409) return onDone();
      setError(err.response?.data?.message || 'Could not save your rating. Try again.');
      setSaving(false);
    }
  };

  return (
    <>
      <h1>How easy was it to pay?</h1>
      <div role="group" aria-label="Ease of use, 1 to 5" className="cp-scale">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" aria-pressed={score === n} onClick={() => setScore(n)}>{n}</button>
        ))}
      </div>
      <div className="cp-scale-legend"><span>1 = very hard</span><span>5 = very easy</span></div>
      <div className="cp-field">
        <label htmlFor="slow">What slowed you down? (optional)</label>
        <textarea id="slow" rows={4} maxLength={1000} value={comment} onChange={(e) => setComment(e.target.value)} />
      </div>
      {error && <p className="cp-alert cp-alert--error" role="alert">{error}</p>}
      <div className="cp-flow__spacer" />
      <button type="button" className="cp-btn cp-btn--primary cp-btn--lg cp-btn--block" disabled={!score || saving} onClick={send}>
        {saving ? 'Saving…' : score ? 'Send rating' : 'Choose a rating'}
      </button>
      <button type="button" className="cp-btn cp-btn--ghost cp-btn--block" onClick={onDone}>Skip</button>
    </>
  );
}

export default function TrackRequest() {
  const { requestToken } = useParams();
  const { user } = useAuth();
  const [req, setReq] = useState(null);
  const [error, setError] = useState('');
  const [view, setView] = useState('auto'); // auto | rate | done

  const load = useCallback(async () => {
    try {
      let res = await studentAPI.getRequest(requestToken);
      // Coming straight back from Hubtel, the callback may not have arrived: ask the server to check
      const r = res.data;
      if (r.paymentStatus === 'pending' && r.status === 'pending' && r.hubtelCheckoutId && r.paymentReference) {
        const check = await studentAPI.checkPaymentStatus(r.paymentReference).catch(() => null);
        if (check?.status === 'paid') res = await studentAPI.getRequest(requestToken);
      }
      setReq(res.data);
      setError('');
    } catch (err) {
      if (err.response?.status !== 401) {
        setError(err.response?.status === 404 ? 'We could not find that request.' : 'Could not load your request. We will keep trying.');
      }
    }
  }, [requestToken]);

  useEffect(() => { load(); }, [load]);

  const stage = req ? stageOf(req) : null;
  // Keep checking while we wait for payment confirmation or the card
  useEffect(() => {
    if (stage !== 'awaiting' && stage !== 'preparing') return undefined;
    const t = setInterval(load, POLL_MS);
    return () => clearInterval(t);
  }, [stage, load]);

  const back = <Link to="/dashboard" className="cp-btn cp-btn--secondary cp-btn--lg cp-btn--block">Go to my dashboard</Link>;

  if (!req) {
    return (
      <div className="cp-flow">
        {error ? <><p className="cp-alert cp-alert--error" role="alert">{error}</p>{back}</> : <p role="status"><span className="cp-spinner" /> Loading your request…</p>}
      </div>
    );
  }

  let body;
  if (stage === 'card' && view === 'rate' && !req.ratedAt) {
    body = <RateScreen requestToken={requestToken} onDone={() => { setView('done'); load(); }} />;
  } else if (stage === 'card' && (view === 'done' || (view === 'rate' && req.ratedAt))) {
    body = (
      <>
        <h1>Thank you.{req.ratedAt || view === 'done' ? ' Your rating is saved.' : ''}</h1>
        <p className="cp-flow__lead">Check your BYU-Pathway account to confirm that your balance has been updated.</p>
        <div className="cp-flow__spacer" />
        <ReceiptButton request={req} />
        <Link to="/request" className="cp-btn cp-btn--secondary cp-btn--lg cp-btn--block">Make another payment</Link>
        {back}
      </>
    );
  } else if (stage === 'card') {
    body = (
      <>
        <CardScreen req={req} name={user?.name || ''} onPaid={() => setView('rate')} />
        <ReceiptButton request={req} />
      </>
    );
  } else if (stage === 'preparing') {
    body = (
      <>
        <h1>Your card is being prepared</h1>
        <p className="cp-flow__lead">Usually ready in 2 to 4 business hours. You can close this page.</p>
        <Steps stage={stage} paid={formatRequestPaid(req)} />
        <p className="cp-small cp-muted">Request reference: <span className="cp-num">{req.requestToken}</span></p>
        <div className="cp-flow__spacer" />
        <ReceiptButton request={req} />
        {back}
      </>
    );
  } else if (stage === 'refund') {
    const sent = req.refundStatus === 'refunded';
    body = (
      <>
        <h1>{sent ? 'Your refund has been sent' : 'Your refund is on the way'}</h1>
        <p className="cp-flow__lead">
          {sent
            ? `We sent ${formatRequestPaid(req)} back to you. It can take a few days to show, depending on your provider.`
            : `We owe you ${formatRequestPaid(req)} and have not sent it yet. This page changes when we do.`}
        </p>
        <p className="cp-small cp-muted">Request reference: <span className="cp-num">{req.requestToken}</span></p>
        {sent && req.refundReference && <p className="cp-small cp-muted">Refund transaction ID: <span className="cp-num">{req.refundReference}</span></p>}
        <div className="cp-flow__spacer" />
        <ReceiptButton request={req} />
        {back}
      </>
    );
  } else if (stage === 'awaiting') {
    body = (
      <>
        <h1>Waiting for your payment</h1>
        <p className="cp-flow__lead">We have not received {formatRequestPaid(req)} yet. If you approved the prompt, it can take a few minutes to show here.</p>
        <p className="cp-small cp-muted">Request reference: <span className="cp-num">{req.requestToken}</span>. If you were charged and this does not change, do not pay again. Contact support with this reference.</p>
        <div className="cp-flow__spacer" />
        {back}
      </>
    );
  } else {
    body = (
      <>
        <h1>{stage === 'expired' ? 'This card has expired' : 'This request was cancelled'}</h1>
        <p className="cp-flow__lead">
          {stage === 'expired'
            ? 'If you did not use it to pay your school, contact support with your request reference and ask for a refund.'
            : 'No card was issued. If you paid, contact support with your reference.'}
        </p>
        <p className="cp-small cp-muted">Request reference: <span className="cp-num">{req.requestToken}</span></p>
        <div className="cp-flow__spacer" />
        <ReceiptButton request={req} />
        {back}
      </>
    );
  }

  return <div className="cp-flow">{body}</div>;
}
