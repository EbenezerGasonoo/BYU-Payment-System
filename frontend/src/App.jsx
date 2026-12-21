import { BrowserRouter as Router, Routes, Route, useLocation } from 'react-router-dom';
import { useEffect } from 'react';
import StudentRegister from './pages/StudentRegister';
import RequestPayment from './pages/RequestPayment';
import StudentDashboard from './pages/StudentDashboard';
import AdminDashboard from './pages/AdminDashboard';
import AdminLogin from './pages/AdminLogin';
import Home from './pages/Home';
import FAQ from './pages/FAQ';
import Contact from './pages/Contact';
import About from './pages/About';
import VerifyEmail from './pages/VerifyEmail';
import Login from './pages/Login';
import PhotoSide from './components/PhotoSide';
import ForgotPassword from './pages/ForgotPassword';
import ResetPassword from './pages/ResetPassword';
import LiveChat from './components/LiveChat';
import ProtectedRoute from './components/ProtectedRoute';
import NotFound from './pages/NotFound';
import TrackRequest from './pages/TrackRequest';
import ImpersonationBanner from './components/ImpersonationBanner';
import SiteHeader from './components/SiteHeader';
import SiteFooter from './components/SiteFooter';
import { AuthProvider } from './utils/AuthContext';
import { AdminAuthProvider } from './utils/AdminAuthContext';
import { ImpersonationProvider } from './utils/ImpersonationContext';
import './App.css';
import './styles/site.css';
import './styles/flow.css';
import './styles/brand.css';

// Scroll to #section links (e.g. /#fees), otherwise to the top on page change
function ScrollManager() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (hash) {
      const target = document.getElementById(hash.slice(1));
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
    }
    window.scrollTo(0, 0);
  }, [pathname, hash]);
  return null;
}

// The admin installs as its own app ("Knektpay Admin", opens at /admin); the site keeps its own manifest
function useAppManifest(isAdminPage) {
  useEffect(() => {
    const set = (selector, attr, value) => {
      const el = document.head.querySelector(selector);
      if (el) el.setAttribute(attr, value);
    };
    set('link[rel="manifest"]', 'href', isAdminPage ? '/admin.webmanifest' : '/manifest.json');
    set('meta[name="apple-mobile-web-app-title"]', 'content', isAdminPage ? 'KP Admin' : 'Knektpay');
    set('meta[name="theme-color"]', 'content', isAdminPage ? '#08382a' : '#0b4f3a');
  }, [isAdminPage]);
}

function AppContent() {
  const location = useLocation();
  const isAdminPage = location.pathname.startsWith('/admin');
  useAppManifest(isAdminPage);

  return (
    <div className={`app ${isAdminPage ? '' : 'cp-site'}`}>
      <ScrollManager />
      {/* Impersonation banner — always on top when active */}
      <ImpersonationBanner />

      {!isAdminPage && <LiveChat />}
      {!isAdminPage && <SiteHeader />}

      <main className="main-content">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/register" element={<PhotoSide image="/images/story-pay.webp"><StudentRegister /></PhotoSide>} />
          <Route path="/login" element={<PhotoSide image="/images/story-ready.webp"><Login /></PhotoSide>} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/faq" element={<FAQ />} />
          <Route path="/contact" element={<Contact />} />
          <Route path="/about" element={<About />} />
          <Route path="/verify-email" element={<VerifyEmail />} />

          {/* ── ADMIN ROUTES ── */}
          <Route path="/admin/login" element={<AdminLogin />} />
          <Route path="/admin" element={<AdminDashboard />} />

          {/* ── PROTECTED STUDENT ROUTES ── */}
          <Route
            path="/request"
            element={
              <ProtectedRoute>
                <RequestPayment />
              </ProtectedRoute>
            }
          />
          <Route
            path="/track/:requestToken"
            element={
              <ProtectedRoute>
                <TrackRequest />
              </ProtectedRoute>
            }
          />
          <Route
            path="/dashboard"
            element={
              <ProtectedRoute>
                <StudentDashboard />
              </ProtectedRoute>
            }
          />

          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>

      {!isAdminPage && <SiteFooter />}
    </div>
  );
}

function App() {
  return (
    <Router>
      <AdminAuthProvider>
        <ImpersonationProvider>
          <AuthProvider>
            <AppContent />
          </AuthProvider>
        </ImpersonationProvider>
      </AdminAuthProvider>
    </Router>
  );
}

export default App;

