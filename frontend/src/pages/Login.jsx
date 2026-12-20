import { useState } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { useAuth } from '../utils/AuthContext';
import { studentAPI } from '../api/api';

export default function Login() {
  const [byuId, setByuId] = useState('');
  const [password, setPassword] = useState('');
  const [needsPassword, setNeedsPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  // Where to go after login (default → dashboard)
  const from = location.state?.from?.pathname || '/dashboard';

  const handleLogin = async (e) => {
    e.preventDefault();
    if (!/^\d{7,8}$/.test(byuId.trim())) {
      setError('Please enter your valid 7–8 digit BYU Student ID.');
      return;
    }
    if (!password) {
      setError('Please enter your password.');
      return;
    }
    setLoading(true);
    setError('');
    setNeedsPassword(false);
    try {
      const response = await studentAPI.login(byuId.trim(), password);
      const { student, token } = response;

      login({
        byuId: student.byuId,
        name: student.name,
        email: student.email,
        token
      });

      navigate(from, { replace: true });
    } catch (err) {
      setNeedsPassword(err.response?.data?.code === 'PASSWORD_NOT_SET');
      setError(
        err.response?.data?.message ||
        'Sign in failed. Please check your BYU ID and password.'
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
            <h1 className="cp-h2">Sign in</h1>
            <p>Use your BYU Student ID and password.</p>
          </div>

          {error && (
            <div className="cp-alert cp-alert--error" style={{ marginBottom: 18 }} role="alert">
              {error}
              {needsPassword && <> <Link to="/forgot-password">Set your password</Link></>}
            </div>
          )}

          <form className="cp-form" onSubmit={handleLogin}>
            <div className="cp-field">
              <label htmlFor="byuId">BYU Student ID</label>
              <input id="byuId" type="text" inputMode="numeric" placeholder="7 or 8 digits" value={byuId}
                onChange={(e) => { setByuId(e.target.value); setError(''); }}
                pattern="[0-9]{7,8}" maxLength={8} required autoFocus />
            </div>
            <div className="cp-field">
              <div className="cp-field__row">
                <label htmlFor="password">Password</label>
                <Link to="/forgot-password">Forgot password?</Link>
              </div>
              <input id="password" type="password" value={password}
                onChange={(e) => { setPassword(e.target.value); setError(''); }}
                autoComplete="current-password" required />
            </div>
            <button type="submit" className="cp-btn cp-btn--primary cp-btn--lg cp-btn--block" disabled={loading}>
              {loading ? <><span className="cp-spinner" /> Signing in…</> : 'Sign in'}
            </button>
          </form>
        </div>
        <div className="cp-card__foot cp-auth__switch" style={{ marginTop: 0 }}>
          New to ConnectPay? <Link to="/register">Create an account</Link>
        </div>
      </div>
    </div>
  );
}
