import { createContext, useContext, useState, useEffect } from 'react';
import { adminAPI } from '../api/api';
import { isInstalledApp } from './installedApp';

const AdminAuthContext = createContext(null);
const STORAGE_KEY = 'adminKey';
// The installed phone app keeps an emailed-code session (12 hours at most) across closes and reloads,
// because phones clear sessionStorage when they close or reload an installed app.
// The raw admin key is never kept this way.
const APP_STORAGE_KEY = 'kp_admin_app_session';
const keepInApp = (value) => isInstalledApp() && typeof value === 'string' && value.startsWith('kps.');

// Sessions from an emailed code look like kps.<payload>.<signature>; the payload holds the expiry.
// The server checks the signature; this only spots an expired session so we can sign out early.
function sessionExpired(value) {
  if (!value || !value.startsWith('kps.')) return false;
  try {
    const payload = JSON.parse(atob(value.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    return typeof payload.x !== 'number' || payload.x <= Date.now();
  } catch {
    return true;
  }
}

export function AdminAuthProvider({ children }) {
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminKey, setAdminKey] = useState('');
  const [adminLoading, setAdminLoading] = useState(true);

  useEffect(() => {
    // Restore admin session from sessionStorage (clears on tab close)
    let stored = sessionStorage.getItem(STORAGE_KEY);
    if (!stored && isInstalledApp()) {
      const kept = localStorage.getItem(APP_STORAGE_KEY);
      if (kept && !sessionExpired(kept)) {
        stored = kept;
        sessionStorage.setItem(STORAGE_KEY, kept);
      }
    }
    if (stored && !sessionExpired(stored)) {
      setAdminKey(stored);
      setIsAdmin(true);
    } else if (stored) {
      sessionStorage.removeItem(STORAGE_KEY);
    }
    // Drop a kept session that has expired, or one left behind outside the app
    const kept = localStorage.getItem(APP_STORAGE_KEY);
    if (kept && (sessionExpired(kept) || !isInstalledApp())) localStorage.removeItem(APP_STORAGE_KEY);
    setAdminLoading(false);
  }, []);

  const startSession = (value) => {
    sessionStorage.setItem(STORAGE_KEY, value);
    if (keepInApp(value)) localStorage.setItem(APP_STORAGE_KEY, value);
    setAdminKey(value);
    setIsAdmin(true);
  };

  /**
   * Sign in with the admin key.
   * Returns { success, message }.
   */
  const adminLogin = async (key) => {
    try {
      await adminAPI.verifyKey(key);
      startSession(key);
      return { success: true };
    } catch (err) {
      const message = err.response?.data?.message || 'Invalid admin key';
      return { success: false, message };
    }
  };

  // Sign in with the session the server gave for a correct emailed code
  const adminLoginWithSession = (token) => startSession(token);

  const adminLogout = () => {
    sessionStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(APP_STORAGE_KEY);
    setAdminKey('');
    setIsAdmin(false);
  };

  return (
    <AdminAuthContext.Provider value={{ isAdmin, adminKey, adminLogin, adminLoginWithSession, adminLogout, adminLoading }}>
      {children}
    </AdminAuthContext.Provider>
  );
}

export function useAdminAuth() {
  const ctx = useContext(AdminAuthContext);
  if (!ctx) throw new Error('useAdminAuth must be used within AdminAuthProvider');
  return ctx;
}
