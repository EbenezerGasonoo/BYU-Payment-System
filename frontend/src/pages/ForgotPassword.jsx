import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { studentAPI } from '../api/api';

export default function ForgotPassword() {
  const [emailOrByuId, setEmailOrByuId] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successInfo, setSuccessInfo] = useState(null);
  const [step, setStep] = useState(1); // 1 = Request, 2 = Verify Code
  const navigate = useNavigate();

  const handleRequestReset = async (e) => {
    e.preventDefault();
    if (!emailOrByuId.trim()) {
      setError('Please enter your Pathway Email or BYU Student ID.');
      return;
    }

    setLoading(true);
    setError('');
    try {
      const response = await studentAPI.forgotPassword(emailOrByuId.trim());
      setSuccessInfo(response);
      setStep(2);
    } catch (err) {
      setError(
        err.response?.data?.message ||
        'Unable to process password reset. Please verify your details.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    if (!otpCode.trim() || otpCode.trim().length !== 6) {
      setError('Please enter the valid 6-digit reset code sent to your email.');
      return;
    }

    setLoading(true);
    setError('');
    try {
      const response = await studentAPI.verifyResetCode({
        emailOrByuId: emailOrByuId.trim(),
        resetCode: otpCode.trim()
      });
      
      // Navigate to reset-password page with token or code
      navigate(`/reset-password?code=${encodeURIComponent(otpCode.trim())}&email=${encodeURIComponent(emailOrByuId.trim())}`);
    } catch (err) {
      setError(
        err.response?.data?.message ||
        'Invalid or expired 6-digit code. Please try again or request a new code.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="cp-auth">
      <div className="cp-auth__card cp-card">
        <div className="cp-card__body">
          <div className="cp-auth__head">
            <h1 className="cp-h2">Reset your password</h1>
            <p>
              {step === 1
                ? 'Enter your BYU Student ID or Pathway email. We will email you a 6-digit code. Use this also if you have never set a password.'
                : 'Check your email for the 6-digit code.'}
            </p>
          </div>

          {error && <div className="cp-alert cp-alert--error" style={{ marginBottom: 18 }} role="alert">{error}</div>}

          {step === 1 ? (
            <form className="cp-form" onSubmit={handleRequestReset}>
              <div className="cp-field">
                <label htmlFor="emailOrByuId">Pathway email or BYU Student ID</label>
                <input id="emailOrByuId" type="text" placeholder="1234567 or name@byupathway.edu" value={emailOrByuId}
                  onChange={(e) => { setEmailOrByuId(e.target.value); setError(''); }} required autoFocus />
              </div>
              <button type="submit" className="cp-btn cp-btn--primary cp-btn--lg cp-btn--block" disabled={loading}>
                {loading ? <><span className="cp-spinner" /> Sending…</> : 'Email me a code'}
              </button>
            </form>
          ) : (
            <form className="cp-form" onSubmit={handleVerifyOtp}>
              <div className="cp-alert cp-alert--info" role="status">
                {successInfo?.message || 'A code was sent to your registered email.'}
              </div>
              <div className="cp-field">
                <label htmlFor="otpCode">6-digit code</label>
                <input id="otpCode" type="text" inputMode="numeric" className="cp-num" placeholder="849201" value={otpCode}
                  onChange={(e) => { setOtpCode(e.target.value); setError(''); }}
                  maxLength={6} pattern="[0-9]{6}" style={{ fontSize: 22, letterSpacing: 6, textAlign: 'center' }} required autoFocus />
                <small>Check your inbox and spam folder.</small>
              </div>
              <button type="submit" className="cp-btn cp-btn--primary cp-btn--lg cp-btn--block" disabled={loading}>
                {loading ? <><span className="cp-spinner" /> Checking…</> : 'Continue'}
              </button>
              <button type="button" className="cp-btn cp-btn--ghost" onClick={() => { setStep(1); setError(''); }}>
                Use a different email or ID
              </button>
            </form>
          )}
        </div>
        <div className="cp-card__foot cp-auth__switch" style={{ marginTop: 0 }}>
          Remembered it? <Link to="/login">Back to sign in</Link>
        </div>
      </div>
    </div>
  );
}
