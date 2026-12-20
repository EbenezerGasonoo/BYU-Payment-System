import { useState, useEffect } from 'react';
import { useSearchParams, useNavigate, Link } from 'react-router-dom';
import { studentAPI } from '../api/api';

export default function ResetPassword() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const tokenParam = searchParams.get('token') || '';
  const codeParam = searchParams.get('code') || '';
  const emailParam = searchParams.get('email') || '';

  const [token, setToken] = useState(tokenParam);
  const [resetCode, setResetCode] = useState(codeParam);
  const [emailOrByuId, setEmailOrByuId] = useState(emailParam);
  
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  // Compute password strength
  const getPasswordStrength = (pwd) => {
    if (!pwd) return { score: 0, label: '', color: '#cbd5e0' };
    let score = 0;
    if (pwd.length >= 6) score += 1;
    if (pwd.length >= 8) score += 1;
    if (/[0-9]/.test(pwd)) score += 1;
    if (/[a-z]/.test(pwd) && /[A-Z]/.test(pwd)) score += 1;
    if (/[^A-Za-z0-9]/.test(pwd)) score += 1;

    if (score <= 1) return { score: 20, label: 'Weak', color: '#e53e3e' };
    if (score <= 3) return { score: 60, label: 'Medium', color: '#dd6b20' };
    return { score: 100, label: 'Strong', color: '#38a169' };
  };

  const strength = getPasswordStrength(newPassword);

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!newPassword || newPassword.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setError('Passwords do not match. Please verify both fields.');
      return;
    }

    if (!token && !resetCode) {
      setError('Missing reset authorization. Please provide a valid token or 6-digit OTP code.');
      return;
    }

    setLoading(true);
    setError('');

    try {
      await studentAPI.resetPassword({
        token: token || undefined,
        resetCode: resetCode || undefined,
        emailOrByuId: emailOrByuId || undefined,
        newPassword
      });

      setSuccess(true);
    } catch (err) {
      setError(
        err.response?.data?.message ||
        'Failed to reset password. The link or code may have expired.'
      );
    } finally {
      setLoading(false);
    }
  };

  const mismatch = confirmPassword && newPassword !== confirmPassword;

  return (
    <div className="cp-auth">
      <div className="cp-auth__card cp-card">
        <div className="cp-card__body">
          <div className="cp-auth__head">
            <h1 className="cp-h2">Choose a new password</h1>
            <p>Use at least 8 characters.</p>
          </div>

          {success ? (
            <div className="cp-form">
              <div className="cp-alert cp-alert--success" role="status">
                Your password is updated. Sign in with your new password.
              </div>
              <button type="button" className="cp-btn cp-btn--primary cp-btn--lg cp-btn--block" onClick={() => navigate('/login')}>Sign in</button>
            </div>
          ) : (
            <form className="cp-form" onSubmit={handleSubmit}>
              {error && <div className="cp-alert cp-alert--error" role="alert">{error}</div>}

              {!token && (
                <div className="cp-field">
                  <label htmlFor="resetCode">6-digit code</label>
                  <input id="resetCode" type="text" inputMode="numeric" value={resetCode} onChange={(e) => setResetCode(e.target.value)} maxLength={6} required />
                </div>
              )}

              <div className="cp-field">
                <label htmlFor="newPassword">New password</label>
                <input id="newPassword" type={showPassword ? 'text' : 'password'} autoComplete="new-password" value={newPassword}
                  onChange={(e) => { setNewPassword(e.target.value); setError(''); }} required autoFocus />
                {newPassword && <small>Strength: <strong style={{ color: strength.color }}>{strength.label}</strong></small>}
              </div>

              <div className="cp-field">
                <label htmlFor="confirmPassword">Confirm new password</label>
                <input id="confirmPassword" type={showPassword ? 'text' : 'password'} autoComplete="new-password" value={confirmPassword}
                  onChange={(e) => { setConfirmPassword(e.target.value); setError(''); }} required aria-invalid={mismatch ? 'true' : 'false'} />
                {mismatch && <small style={{ color: 'var(--cp-err)' }}>Passwords do not match.</small>}
              </div>

              <label className="cp-small" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <input type="checkbox" checked={showPassword} onChange={(e) => setShowPassword(e.target.checked)} />
                Show passwords
              </label>

              <button type="submit" className="cp-btn cp-btn--primary cp-btn--lg cp-btn--block" disabled={loading || mismatch}>
                {loading ? <><span className="cp-spinner" /> Saving…</> : 'Save password'}
              </button>
            </form>
          )}
        </div>
        <div className="cp-card__foot cp-auth__switch" style={{ marginTop: 0 }}>
          <Link to="/forgot-password">Need a new code?</Link>
        </div>
      </div>
    </div>
  );
}
