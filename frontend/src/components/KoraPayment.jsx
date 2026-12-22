import { useEffect, useRef, useState } from 'react';
import { studentAPI } from '../api/api';

const POLL_MS = 4000;

// Ghana Mobile Money through Kora, test mode only: number, then texted code, then approval.
// The server decides whether this is offered at all (GET /student/kora/config).
function KoraPayment({ paymentReference, testNumbers, onPaid }) {
  const [step, setStep] = useState('phone'); // phone | otp | approve
  const [phoneNumber, setPhoneNumber] = useState('');
  const [otp, setOtp] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState({ type: '', text: '' });
  const finished = useRef(false);

  const finish = () => {
    if (finished.current) return;
    finished.current = true;
    onPaid();
  };

  const startAgain = (text) => {
    setStep('phone');
    setOtp('');
    setMessage({ type: 'error', text });
  };

  const checkStatus = async () => {
    const { status } = await studentAPI.koraStatus(paymentReference);
    if (status === 'paid') finish();
    if (status === 'failed') startAgain('The payment was declined. No money was taken. You can try again.');
    if (status === 'mismatch') startAgain('The amount paid does not match this request. Please contact support.');
  };

  // Kora names the next step after each call
  const follow = async (data) => {
    if (data.status === 'success' || data.status === 'failed') return checkStatus();
    if (data.nextStep === 'OTP') {
      setStep('otp');
      if (data.attemptsLeft !== null) {
        setOtp('');
        setMessage({ type: 'error', text: `That code is not right. Tries left: ${data.attemptsLeft}.` });
      }
      return undefined;
    }
    if (data.nextStep === 'STK_PROMPT') return setStep('approve');
    return startAgain('This number needs a payment step we do not support yet. Please choose another way to pay.');
  };

  const run = async (call) => {
    setBusy(true);
    setMessage({ type: '', text: '' });
    try {
      const response = await call();
      await follow(response.data);
    } catch (error) {
      setMessage({ type: 'error', text: error.response?.data?.message || 'Something went wrong. Please try again.' });
    } finally {
      setBusy(false);
    }
  };

  // While waiting for approval, keep asking the server. A missed check is retried on the next one.
  useEffect(() => {
    if (step !== 'approve') return undefined;
    const timer = setInterval(() => { checkStatus().catch(() => {}); }, POLL_MS);
    return () => clearInterval(timer);
  }, [step]);

  const submit = (e) => {
    e.preventDefault();
    if (step === 'phone') run(() => studentAPI.koraCharge(paymentReference, phoneNumber));
    if (step === 'otp') run(() => studentAPI.koraOtp(paymentReference, otp));
  };

  return (
    <form className="cp-form" style={{ marginTop: 20 }} onSubmit={submit}>
      <div className="cp-note">
        <strong>Test mode.</strong> No real money is taken and no card is issued. Use{' '}
        <span className="cp-num">{testNumbers.success.number}</span> for a payment that works or{' '}
        <span className="cp-num">{testNumbers.failed.number}</span> for one that is declined.
      </div>

      {message.text && (
        <div className={`cp-alert cp-alert--${message.type}`} role="status">{message.text}</div>
      )}

      {step === 'phone' && (
        <div className="cp-field">
          <label htmlFor="kora-phone">Mobile Money number</label>
          <input
            id="kora-phone"
            type="tel"
            inputMode="tel"
            placeholder="024 123 4567"
            value={phoneNumber}
            onChange={(e) => setPhoneNumber(e.target.value)}
            required
          />
        </div>
      )}

      {step === 'otp' && (
        <div className="cp-field">
          <label htmlFor="kora-otp">Code sent to {phoneNumber}</label>
          <input
            id="kora-otp"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={8}
            value={otp}
            onChange={(e) => setOtp(e.target.value)}
            required
            autoFocus
          />
          <small>The test code is <span className="cp-num">{testNumbers.success.otp}</span>.</small>
        </div>
      )}

      {step === 'approve' && (
        <p role="status">
          Waiting for approval on {phoneNumber}. A real student would now enter their PIN on their phone.
        </p>
      )}

      {step === 'approve' ? (
        <button
          type="button"
          className="cp-btn cp-btn--primary cp-btn--block"
          disabled={busy}
          onClick={() => run(() => studentAPI.koraSimulateApproval(paymentReference))}
        >
          {busy ? <><span className="cp-spinner" /> Approving…</> : 'Approve as the test phone'}
        </button>
      ) : (
        <button type="submit" className="cp-btn cp-btn--primary cp-btn--block" disabled={busy}>
          {busy ? <><span className="cp-spinner" /> Please wait…</> : step === 'phone' ? 'Send code' : 'Confirm code'}
        </button>
      )}
    </form>
  );
}

export default KoraPayment;
