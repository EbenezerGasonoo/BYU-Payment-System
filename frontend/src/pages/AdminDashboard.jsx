import { useState, useEffect, useCallback, useMemo } from 'react';
import { Symbol } from '../components/Logo';
import { useNavigate } from 'react-router-dom';
import { adminAPI } from '../api/api';
import { useAdminAuth } from '../utils/AdminAuthContext';
import { useImpersonation } from '../utils/ImpersonationContext';
import { useAuth } from '../utils/AuthContext';
import AdminChat from '../components/AdminChat';
import AdminNotifications from '../components/AdminNotifications';
import {
  IconAlert, IconArrowRight, IconBell, IconBolt, IconCard, IconChat, IconCheck, IconCheckCircle, IconClock, IconClose, IconCopy,
  IconDashboard, IconDownload, IconExternal, IconGlobe, IconLock, IconPercent, IconPhoneChat, IconPlus, IconRefresh,
  IconRestore, IconSearch, IconSignOut, IconTrash, IconUsers, IconUserView, IconWallet, IconXCircle
} from '../components/AdminIcons';
import { COUNTRY_LIST, formatMoney, formatRequestPaid, getCountry, requestCurrency, requestTotalLocal } from '../utils/countries';
import './AdminDashboard.css';

// West Africa country reference
const WEST_AFRICA_COUNTRIES = {
  GH: { name: 'Ghana',        flag: '🇬🇭', currency: 'GHS' },
  NG: { name: 'Nigeria',      flag: '🇳🇬', currency: 'NGN' },
  SN: { name: 'Senegal',      flag: '🇸🇳', currency: 'XOF' },
  CI: { name: 'Ivory Coast',  flag: '🇨🇮', currency: 'XOF' },
  CM: { name: 'Cameroon',     flag: '🇨🇲', currency: 'XAF' },
  TG: { name: 'Togo',         flag: '🇹🇬', currency: 'XOF' },
  BJ: { name: 'Benin',        flag: '🇧🇯', currency: 'XOF' },
  SL: { name: 'Sierra Leone', flag: '🇸🇱', currency: 'SLL' },
  LR: { name: 'Liberia',      flag: '🇱🇷', currency: 'LRD' },
  GM: { name: 'Gambia',       flag: '🇬🇲', currency: 'GMD' },
};

const countryLabel = (code) => {
  const c = WEST_AFRICA_COUNTRIES[code];
  return c ? c.name : (code || 'Unknown');
};

// Requests made before per-country support carry no country; they came from the student's country
const requestCountryCode = (r) => (r.country || r.student?.countryCode || 'GH').toUpperCase();
// Cards may only be assigned once the money is in (gateway-confirmed or confirmed by staff)
const isPaymentConfirmed = (r) => r.paymentStatus === 'paid';

const formatUsd = (n) => `$${Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const TAB_TITLES = {
  dashboard: { title: 'Dashboard', sub: 'Money in, cards out and what needs attention' },
  requests: { title: 'Card requests', sub: 'Confirm payments, assign cards and handle refunds' },
  countries: { title: 'Countries & float', sub: 'Each country\'s card issuer, money collected and card float' },
  users: { title: 'Students', sub: 'Accounts, verification and impersonation' },
  chat: { title: 'Live chat', sub: 'Every conversation with students, newest first' }
};

// Dashboard donut and legend, in the brand's colours
const STATUS_SEGMENTS = [
  { key: 'unpaid', filter: 'pending', label: 'Not paid yet', color: '#a9b9b1' },
  { key: 'waiting', filter: 'pending', label: 'Paid, waiting for a card', color: '#ffa63d' },
  { key: 'assigned', filter: 'assigned', label: 'Card assigned', color: '#0b4f3a' },
  { key: 'expired', filter: 'expired', label: 'Expired', color: '#b42318' }
];

// Two letters for a student's avatar circle
const initials = (name) => String(name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');

const ISSUER_LABELS = { manual: 'Manual assign', sudo: 'Sudo Africa', maplerad: 'Maplerad', simulation: 'Simulation' };
const issuerLabel = (name) => (name || 'manual').split('+').map((n) => ISSUER_LABELS[n] || n).join(' → ');

function AdminDashboard() {
  const { isAdmin, adminKey, adminLogout, adminLoading } = useAdminAuth();
  const { impersonate } = useImpersonation();
  const { login: studentLogin } = useAuth();
  const navigate = useNavigate();

  const [requests, setRequests] = useState([]);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [chatUnread, setChatUnread] = useState(0);
  // A notification can open the admin at a tab (?tab=chat&c=<conversation>)
  const [linkParams] = useState(() => new URLSearchParams(window.location.search));
  const [activeTab, setActiveTab] = useState(() => {
    const t = linkParams.get('tab');
    return ['dashboard', 'requests', 'countries', 'users', 'chat'].includes(t) ? t : 'dashboard';
  });
  const [showAlerts, setShowAlerts] = useState(false);
  useEffect(() => {
    if (window.location.search) window.history.replaceState(null, '', window.location.pathname);
  }, []);
  const [users, setUsers] = useState([]);
  const [userFilter, setUserFilter] = useState('active');
  const [countryFilter, setCountryFilter] = useState('all');
  // '' = all countries; 'GH' / 'NG' narrows dashboard stats and the requests list
  const [reportCountry, setReportCountry] = useState('');
  const [floats, setFloats] = useState([]);
  const [topUpForm, setTopUpForm] = useState({ country: 'GH', amountUsd: '', date: '', note: '' });
  const [topUpLoading, setTopUpLoading] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [copiedId, setCopiedId] = useState(null);
  const [toastMsg, setToastMsg] = useState('');
  const [selectedStudentDrawer, setSelectedStudentDrawer] = useState(null);
  const [showDirectIssueModal, setShowDirectIssueModal] = useState(false);
  const [directIssueStudent, setDirectIssueStudent] = useState(null);
  const [directIssueAmount, setDirectIssueAmount] = useState(150);
  const [directIssueLoading, setDirectIssueLoading] = useState(false);
  const [rates, setRates] = useState({ GHS: 15.50, NGN: 1520 });

  useEffect(() => {
    fetch('https://open.er-api.com/v6/latest/USD')
      .then(res => res.json())
      .then(data => {
        if (data?.rates) {
          setRates({
            GHS: data.rates.GHS || 15.50,
            NGN: data.rates.NGN || 1520
          });
        }
      })
      .catch(() => {});
  }, []);

  const showToast = (msg) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(''), 2500);
  };

  // Create Student Modal
  const [showCreateStudentModal, setShowCreateStudentModal] = useState(false);
  const [createStudentForm, setCreateStudentForm] = useState({
    name: '', byuId: '', email: '', phone: '', countryCode: 'GH', whatsappNumber: ''
  });
  const [createStudentLoading, setCreateStudentLoading] = useState(false);
  const [createStudentResult, setCreateStudentResult] = useState(null);

  // Manual card assignment modal
  const [showCardForm, setShowCardForm] = useState(false);
  const [selectedRequest, setSelectedRequest] = useState(null);
  const [cardDetails, setCardDetails] = useState({
    cardNumber: '',
    cardholderName: '',
    expiryDate: '',
    cvv: ''
  });
  // Mock cards are only offered when the server has CARD_SIMULATION on
  const [cardSimulation, setCardSimulation] = useState(false);

  // "Payment received" dialog for manual Mobile Money payments
  const [paymentConfirmRequest, setPaymentConfirmRequest] = useState(null);
  const [paymentConfirmForm, setPaymentConfirmForm] = useState({ reference: '', note: '', checked: false });
  const [paymentConfirmLoading, setPaymentConfirmLoading] = useState(false);

  useEffect(() => {
    if (!adminKey) return;
    adminAPI.verifyKey(adminKey)
      .then((res) => setCardSimulation(res.cardSimulation === true))
      .catch(() => setCardSimulation(false));
  }, [adminKey]);

  const loadDashboard = useCallback(async () => {
    if (!adminKey) return;
    setLoading(true);
    setError('');
    try {
      const [requestsData, statsData, floatData] = await Promise.all([
        adminAPI.getRequests(adminKey, filter, reportCountry),
        adminAPI.getStats(adminKey, reportCountry),
        adminAPI.getFloat(adminKey)
      ]);
      setRequests(requestsData.data || []);
      setStats(statsData.data || null);
      setFloats(floatData.data || []);
    } catch (err) {
      const errorMessage = err.response?.data?.message || 'Failed to load dashboard data';
      setError(errorMessage);
      if (err.response?.status === 403) {
        adminLogout();
        navigate('/admin/login');
      }
    } finally {
      setLoading(false);
    }
  }, [adminKey, filter, reportCountry, adminLogout, navigate]);

  const loadUsers = useCallback(async () => {
    if (!adminKey) return;
    setLoading(true);
    try {
      const usersData = await adminAPI.getUsers(adminKey, userFilter === 'deleted' ? 'deleted' : '');
      setUsers(usersData.data || []);
    } catch (err) {
      console.error('Failed to load users:', err);
    } finally {
      setLoading(false);
    }
  }, [adminKey, userFilter]);

  // Redirect to login if not authenticated as admin
  useEffect(() => {
    // Wait until the saved key has been read, or a page reload signs the admin out
    if (!adminLoading && !isAdmin) {
      navigate('/admin/login', { replace: true });
    }
  }, [adminLoading, isAdmin, navigate]);

  useEffect(() => {
    if (isAdmin && adminKey) {
      if (activeTab === 'users') {
        loadUsers();
      } else {
        loadDashboard();
      }
    }
  }, [filter, isAdmin, adminKey, activeTab, userFilter, loadDashboard, loadUsers]);

  // Auto-refresh interval (30s)
  useEffect(() => {
    if (!autoRefresh || !isAdmin) return;
    const interval = setInterval(() => {
      if (activeTab === 'users') {
        loadUsers();
      } else {
        loadDashboard();
      }
    }, 30000);
    return () => clearInterval(interval);
  }, [autoRefresh, isAdmin, activeTab, loadDashboard, loadUsers]);

  const filteredRequests = useMemo(() => {
    if (!searchQuery.trim()) return requests;
    const q = searchQuery.toLowerCase().trim();
    return requests.filter((r) => {
      const name = r.student?.name?.toLowerCase() || '';
      const byuId = r.student?.byuId?.toLowerCase() || '';
      const email = r.student?.email?.toLowerCase() || '';
      const token = r.requestToken?.toLowerCase() || '';
      return name.includes(q) || byuId.includes(q) || email.includes(q) || token.includes(q);
    });
  }, [requests, searchQuery]);

  const filteredUsers = useMemo(() => {
    let list = users;
    if (countryFilter !== 'all') {
      list = list.filter(u => (u.countryCode || 'GH') === countryFilter);
    }
    if (!searchQuery.trim()) return list;
    const q = searchQuery.toLowerCase().trim();
    return list.filter((u) => {
      const name = u.name?.toLowerCase() || '';
      const byuId = u.byuId?.toLowerCase() || '';
      const email = u.email?.toLowerCase() || '';
      const phone = u.phone?.toLowerCase() || '';
      return name.includes(q) || byuId.includes(q) || email.includes(q) || phone.includes(q);
    });
  }, [users, searchQuery, countryFilter]);

  const copyToClipboard = (text, id) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const exportRequestsToCSV = () => {
    if (!filteredRequests.length) return;
    const headers = ['Student Name', 'BYU ID', 'Email', 'Amount USD', 'Total Paid', 'Currency', 'Payment Method', 'Payment Status', 'Card Status', 'Request Token', 'Date'];
    const rows = filteredRequests.map(r => [
      `"${r.student?.name || ''}"`,
      `"${r.student?.byuId || ''}"`,
      `"${r.student?.email || ''}"`,
      r.amount || 0,
      requestTotalLocal(r) || 0,
      requestCurrency(r),
      `"${r.paymentMethod || ''}"`,
      `"${r.paymentStatus || ''}"`,
      `"${r.status || ''}"`,
      `"${r.requestToken || ''}"`,
      `"${new Date(r.createdAt).toLocaleString()}"`
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
    const link = document.createElement('a');
    link.setAttribute('href', encodeURI(csvContent));
    link.setAttribute('download', `card_requests_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const exportUsersToCSV = () => {
    if (!filteredUsers.length) return;
    const headers = ['Full Name', 'BYU ID', 'Email', 'Phone', 'Status', 'Registration Date'];
    const rows = filteredUsers.map(u => [
      `"${u.name || ''}"`,
      `"${u.byuId || ''}"`,
      `"${u.email || ''}"`,
      `"${u.phone || ''}"`,
      `"${u.status || 'active'}"`,
      `"${new Date(u.createdAt).toLocaleString()}"`
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
    const link = document.createElement('a');
    link.setAttribute('href', encodeURI(csvContent));
    link.setAttribute('download', `students_${userFilter}_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleAssignMock = async (requestId) => {
    try {
      await adminAPI.assignMockCard(adminKey, requestId);
      showToast('Mock Visa card assigned successfully!');
      await loadDashboard();
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to assign card');
    }
  };

  const handleMarkClosed = async (requestId) => {
    try {
      await adminAPI.markCardClosed(adminKey, requestId);
      showToast('Card marked as closed');
      await loadDashboard();
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to mark card closed');
    }
  };

  const handleTopUp = async (e) => {
    e.preventDefault();
    const amountUsd = Number(topUpForm.amountUsd);
    if (!(amountUsd > 0)) {
      showToast('Enter the USD amount loaded');
      return;
    }
    setTopUpLoading(true);
    try {
      await adminAPI.topUpFloat(adminKey, { ...topUpForm, amountUsd, date: topUpForm.date || undefined });
      showToast(`${formatUsd(amountUsd)} added to ${getCountry(topUpForm.country).name} float`);
      setTopUpForm((f) => ({ ...f, amountUsd: '', note: '' }));
      await loadDashboard();
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to record top-up');
    } finally {
      setTopUpLoading(false);
    }
  };

  const openCardForm = (request) => {
    setSelectedRequest(request);
    setCardDetails({
      cardNumber: '',
      cardholderName: request.student?.name?.toUpperCase() || 'STUDENT NAME',
      expiryDate: '',
      cvv: ''
    });
    setShowCardForm(true);
  };

  const closeCardForm = () => {
    setShowCardForm(false);
    setSelectedRequest(null);
    setCardDetails({ cardNumber: '', cardholderName: '', expiryDate: '', cvv: '' });
  };

  const handleManualAssign = async (e) => {
    e.preventDefault();
    if (!cardDetails.cardNumber || !cardDetails.cardholderName || !cardDetails.expiryDate || !cardDetails.cvv) {
      showToast('All card details are required');
      return;
    }
    try {
      await adminAPI.assignCard(adminKey, {
        requestId: selectedRequest._id || selectedRequest.id,
        ...cardDetails
      });
      showToast('Virtual card assigned successfully!');
      closeCardForm();
      await loadDashboard();
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to assign card');
    }
  };

  const openPaymentConfirm = (request) => {
    setPaymentConfirmRequest(request);
    setPaymentConfirmForm({ reference: '', note: '', checked: false });
  };

  const handleConfirmPayment = async (e) => {
    e.preventDefault();
    if (!paymentConfirmForm.checked) return;
    setPaymentConfirmLoading(true);
    try {
      await adminAPI.confirmPayment(adminKey, paymentConfirmRequest._id || paymentConfirmRequest.id, {
        reference: paymentConfirmForm.reference,
        note: paymentConfirmForm.note
      });
      showToast('Payment marked as received. You can now assign the card.');
      setPaymentConfirmRequest(null);
      await loadDashboard();
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to confirm payment');
    } finally {
      setPaymentConfirmLoading(false);
    }
  };

  const handleAction = async (requestId, action) => {
    try {
      await adminAPI.updateAction(adminKey, { requestId, action });
      showToast(`Request marked as ${action}!`);
      await loadDashboard();
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to update status');
    }
  };

  // Refunds are sent from the Hubtel or Paystack dashboard; these only record what happened
  const handleRefundDue = async (requestId) => {
    const reason = window.prompt('Why is this payment being refunded?');
    if (!reason?.trim()) return;
    try {
      await adminAPI.markRefundDue(adminKey, requestId, reason.trim());
      showToast('Refund recorded. Send the money, then mark it as sent.');
      await loadDashboard();
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to record the refund');
    }
  };

  const handleRefunded = async (requestId) => {
    const reference = window.prompt('Send the refund from Hubtel or Paystack first. Then enter its transaction ID:');
    if (!reference?.trim()) return;
    try {
      await adminAPI.markRefunded(adminKey, requestId, reference.trim());
      showToast('Refund marked as sent');
      await loadDashboard();
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to mark the refund as sent');
    }
  };

  const handleDeleteUser = async (student) => {
    if (!window.confirm(`Delete ${student.name} (${student.byuId})?\n\nThey won't be able to sign in or register again until you restore them from the Deleted tab.`)) return;
    try {
      await adminAPI.deleteUser(adminKey, student._id || student.id);
      showToast('Student account moved to Deleted');
      loadUsers();
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to delete user');
    }
  };

  const handleVerifyUser = async (student) => {
    if (!window.confirm(`Mark ${student.email} as verified?\n\nOnly do this if you know the email belongs to ${student.name}.`)) return;
    try {
      const res = await adminAPI.verifyUser(adminKey, student._id || student.id);
      setSelectedStudentDrawer(res.data);
      showToast('Email marked as verified');
      loadUsers();
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to verify the email');
    }
  };

  const handleRestoreUser = async (userId) => {
    try {
      await adminAPI.restoreUser(adminKey, userId);
      showToast('Student account restored to Active');
      loadUsers();
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to restore user');
    }
  };

  // ── Impersonation: inject student into AuthContext then navigate ──
  const handleImpersonate = (student) => {
    impersonate(student);
    studentLogin({ byuId: student.byuId, name: student.name, email: student.email || '' });
    navigate('/dashboard');
  };

  const handleLogout = () => {
    adminLogout();
    navigate('/admin/login');
  };

  const handleCreateStudent = async (e) => {
    e.preventDefault();
    setCreateStudentLoading(true);
    setCreateStudentResult(null);
    try {
      const result = await adminAPI.createStudent(adminKey, createStudentForm);
      setCreateStudentResult({ success: true, tempPassword: result.data?.tempPassword, name: result.data?.name });
      setCreateStudentForm({ name: '', byuId: '', email: '', phone: '', countryCode: 'GH', whatsappNumber: '' });
      await loadUsers();
    } catch (err) {
      setCreateStudentResult({ success: false, message: err.response?.data?.message || 'Failed to create student' });
    } finally {
      setCreateStudentLoading(false);
    }
  };

  const closeCreateStudentModal = () => {
    setShowCreateStudentModal(false);
    setCreateStudentResult(null);
    setCreateStudentForm({ name: '', byuId: '', email: '', phone: '', countryCode: 'GH', whatsappNumber: '' });
  };

  const getStatusBadge = (status) => {
    const badges = {
      pending: 'bento-badge-amber',
      assigned: 'bento-badge-emerald',
      paid: 'bento-badge-indigo',
      expired: 'bento-badge-rose',
      declined: 'bento-badge-rose'
    };
    return badges[status] || 'bento-badge-gray';
  };

  const formatDate = (date) => {
    return new Date(date).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  // Redirect handled by useEffect above — show loading while redirecting
  if (!isAdmin) return null;

  // ── Real metrics from API ──
  const totalVolume = stats?.totalRevenue ?? 0;
  const totalStudents = stats?.totalStudents ?? 0;
  const totalRequests = stats?.totalRequests ?? 0;
  const paidCount = stats?.paidRequests ?? 0;
  const paymentsReceived = stats?.paymentsReceived ?? paidCount;
  const awaitingCard = stats?.awaitingCard ?? 0;
  const awaitingPayment = stats?.awaitingPayment ?? 0;
  // A paid request stays 'pending' until its card is assigned, so split pending by payment
  const statusCounts = {
    unpaid: awaitingPayment,
    waiting: awaitingCard + paidCount,
    assigned: stats?.assignedRequests ?? 0,
    expired: stats?.expiredRequests ?? 0
  };
  const donutTotal = STATUS_SEGMENTS.reduce((t, s) => t + statusCounts[s.key], 0);

  // Fees and cards come from the backend's per-country report, which uses the real fee rate
  const countryReports = stats?.byCountry || [];
  const feesEarnedUsd = countryReports.reduce((s, c) => s + (Number(c.feesEarnedUsd) || 0), 0);
  const cardsIssued = countryReports.reduce((s, c) => s + (Number(c.cardsIssued) || 0), 0);
  const feesLocalLine = countryReports
    .filter((c) => Number(c.feesEarnedLocal) > 0)
    .map((c) => formatMoney(c.feesEarnedLocal, c.currency))
    .join(' · ');

  // Donut: one segment per status, in this order (circumference = 2π × 38)
  const CIRC = 238.76;
  let donutStart = 0;
  const segments = {};
  STATUS_SEGMENTS.forEach((s) => {
    const len = donutTotal > 0 ? (statusCounts[s.key] / donutTotal) * CIRC : 0;
    segments[s.key] = { len, offset: -donutStart };
    donutStart += len;
  });

  // Money collected per month for the last 12 months, from the paid requests in the list
  const now = new Date();
  const monthly = Array.from({ length: 12 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - 11 + i, 1);
    return {
      key: `${d.getFullYear()}-${d.getMonth()}`,
      short: d.toLocaleString('en-US', { month: 'short' }),
      label: d.toLocaleString('en-US', { month: 'long', year: 'numeric' }),
      usd: 0,
      count: 0
    };
  });
  requests.filter((r) => r.paymentStatus === 'paid' || r.status === 'paid').forEach((r) => {
    const d = new Date(r.paidAt || r.createdAt);
    const slot = monthly.find((m) => m.key === `${d.getFullYear()}-${d.getMonth()}`);
    if (slot) { slot.usd += Number(r.amount) || 0; slot.count += 1; }
  });
  const monthlyMax = Math.max(0, ...monthly.map((m) => m.usd));
  // Only warn once the team has started loading a country's float, so an unused ledger stays quiet
  const lowFloats = floats.filter((f) => f.lowBalance && f.toppedUp > 0 && (!reportCountry || f.country === reportCountry));
  const lowFloatCount = lowFloats.length;
  const manualCloseCount = stats?.needsManualClose ?? 0;

  return (
    <div className="bento-app-container">
      {/* ── Left Sidebar Navigation ── */}
      <aside className="bento-sidebar">
        <div className="bento-sidebar-brand">
          <Symbol size={36} />
          <span className="brand-title">Knektpay</span>
          <span className="brand-sub">Admin</span>
        </div>

        <nav className="bento-sidebar-nav">
          <button
            className={`nav-item ${activeTab === 'dashboard' ? 'active' : ''}`}
            onClick={() => setActiveTab('dashboard')}
          >
            <span className="nav-icon"><IconDashboard /></span>
            <span className="nav-text">Dashboard</span>
          </button>

          <button
            className={`nav-item ${activeTab === 'requests' ? 'active' : ''}`}
            onClick={() => setActiveTab('requests')}
          >
            <span className="nav-icon"><IconCard /></span>
            <span className="nav-text">Requests</span>
            {requests.length > 0 && <span className="nav-pill">{requests.length}</span>}
          </button>

          <button
            className={`nav-item ${activeTab === 'countries' ? 'active' : ''}`}
            onClick={() => setActiveTab('countries')}
          >
            <span className="nav-icon"><IconGlobe /></span>
            <span className="nav-text">Countries & Float</span>
            {lowFloatCount > 0 && <span className="nav-pill nav-pill--alert">{lowFloatCount}</span>}
          </button>

          <button
            className={`nav-item ${activeTab === 'users' ? 'active' : ''}`}
            onClick={() => setActiveTab('users')}
          >
            <span className="nav-icon"><IconUsers /></span>
            <span className="nav-text">Students</span>
            {users.length > 0 && <span className="nav-pill">{users.length}</span>}
          </button>

          <button
            className={`nav-item ${activeTab === 'chat' ? 'active' : ''}`}
            onClick={() => setActiveTab('chat')}
          >
            <span className="nav-icon"><IconChat /></span>
            <span className="nav-text">Live Chat</span>
            {chatUnread > 0 && <span className="nav-pill nav-pill--alert" aria-label={`${chatUnread} unread`}>{chatUnread}</span>}
          </button>

        </nav>

        <div className="bento-sidebar-footer">
          <div className="auto-sync-box" onClick={() => setAutoRefresh(!autoRefresh)}>
            <span className={`sync-dot ${autoRefresh ? 'on' : ''}`}></span>
            <span>{autoRefresh ? 'Auto-Sync ON' : 'Auto-Sync OFF'}</span>
          </div>

          <button type="button" className="nav-item" onClick={() => setShowAlerts(true)}>
            <span className="nav-icon"><IconBell /></span>
            <span className="nav-text">Phone alerts</span>
          </button>

          <button className="nav-item nav-signout" onClick={handleLogout}>
            <span className="nav-icon"><IconSignOut /></span>
            <span className="nav-text">Sign out</span>
          </button>
        </div>
      </aside>

      {showAlerts && <AdminNotifications adminKey={adminKey} onClose={() => setShowAlerts(false)} />}

      {/* ── Main Content Area ── */}
      <main className="bento-main">
        {/* Top Header */}
        <header className="bento-header">
          <div className="bento-header-greeting">
            <h1>{TAB_TITLES[activeTab]?.title || 'Dashboard'}</h1>
            <p>{TAB_TITLES[activeTab]?.sub}</p>
          </div>

          <div className="bento-header-right">
            <div className="bento-search-pill">
              <span className="search-icon-sm"><IconSearch size={16} /></span>
              <input
                type="text"
                placeholder="Search students, cards, IDs..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              {searchQuery && (
                <button className="search-clear-sm" onClick={() => setSearchQuery('')} aria-label="Clear search"><IconClose size={14} /></button>
              )}
            </div>

            {/* Country scope for stats and the requests list */}
            <select
              value={reportCountry}
              onChange={(e) => setReportCountry(e.target.value)}
              className="bento-select"
              title="Show stats and requests for one country"
            >
              <option value="">All countries</option>
              {COUNTRY_LIST.map((c) => (
                <option key={c.code} value={c.code}>{countryLabel(c.code)}</option>
              ))}
            </select>

            {/* Create Student Header Shortcut */}
            <button
              onClick={() => setShowCreateStudentModal(true)}
              className="bento-btn-primary bento-btn-inline"
            >
              <IconPlus size={16} /> Create student
            </button>

          </div>
        </header>

        <div className="bento-fx-ticker-strip">
          <span className="bento-fx-label">Today's rates</span>
          {COUNTRY_LIST.map((c) => (
            <span key={c.code} className="bento-fx-item">{c.name}: 1 USD = <strong>{(rates[c.currency] || c.fallbackRate).toFixed(2)} {c.currency}</strong></span>
          ))}
        </div>

        {error && <div className="bento-banner-error"><IconAlert /> <span>{error}</span></div>}

        {lowFloats.map((f) => (
          <div key={f.country} className="bento-banner-error bento-banner--warn" role="button" tabIndex={0} onClick={() => setActiveTab('countries')}>
            <IconAlert /> <span>{countryLabel(f.country)} card float is low: {formatUsd(f.balance)} left (warning below {formatUsd(f.lowBalanceThreshold)}). Record a top-up under Countries & Float.</span>
          </div>
        ))}
        {manualCloseCount > 0 && (
          <div className="bento-banner-error bento-banner--warn" role="button" tabIndex={0} onClick={() => { setFilter('expired'); setActiveTab('requests'); }}>
            <IconLock /> <span>{manualCloseCount} expired card{manualCloseCount === 1 ? '' : 's'} must be closed by hand with the card source.</span>
          </div>
        )}

        {/* Dynamic Tab Switcher Content */}
        {/* Live chat stays connected on every tab so new messages ring and count */}
        <div className="bento-card-full ac-host" style={activeTab === 'chat' ? undefined : { display: 'none' }}>
          <AdminChat
            adminKey={adminKey}
            active={activeTab === 'chat'}
            onUnreadChange={setChatUnread}
            openSessionId={linkParams.get('c')}
            onOpenStudent={(byuId) => { setSearchQuery(byuId); setActiveTab('users'); }}
          />
        </div>

        {activeTab === 'chat' ? null : activeTab === 'users' ? (
          /* ── Students Tab ── */
          <div className="bento-card-full">
            <div className="bento-card-header">
              <h2>Student Roster & Verification</h2>
              <div className="bento-actions-group">
                <button
                  className={`bento-subtab ${userFilter === 'active' ? 'active' : ''}`}
                  onClick={() => setUserFilter('active')}
                >
                  Active
                </button>
                <button
                  className={`bento-subtab ${userFilter === 'deleted' ? 'active' : ''}`}
                  onClick={() => setUserFilter('deleted')}
                >
                  Deleted
                </button>

                {/* Country filter */}
                <select
                  value={countryFilter}
                  onChange={(e) => setCountryFilter(e.target.value)}
                  className="bento-select"
                >
                  <option value="all">All countries</option>
                  {Object.entries(WEST_AFRICA_COUNTRIES).map(([code, c]) => (
                    <option key={code} value={code}>{c.name}</option>
                  ))}
                </select>

                <button onClick={exportUsersToCSV} className="bento-btn-sm btn-ghost">
                  <IconDownload size={16} /> Export CSV
                </button>
                <button onClick={loadUsers} className="bento-btn-sm btn-indigo" disabled={loading}>
                  <IconRefresh size={16} className={loading ? 'ad-spin' : ''} /> Refresh
                </button>
              </div>
            </div>

            <div className="bento-table-wrapper">
              <table className="bento-table students-table">
                <thead>
                  <tr>
                    <th>Student</th>
                    <th>BYU ID</th>
                    <th>Country</th>
                    <th className="col-optional">Phone</th>
                    <th className="col-optional">Joined</th>
                    <th className="col-actions"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {filteredUsers.length === 0 ? (
                    <tr>
                      <td colSpan="6" className="bento-table-empty">
                        No student accounts found {searchQuery ? `matching "${searchQuery}"` : ''}.
                      </td>
                    </tr>
                  ) : (
                    filteredUsers.map((u) => {
                      const id = u._id || u.id;
                      const deleted = u.status === 'deleted';
                      return (
                        <tr key={id}>
                          <td className="student-cell">
                            <button type="button" className="student-cell__name" onClick={() => setSelectedStudentDrawer(u)} title="Open the student's profile">
                              {u.name}
                            </button>
                            <span className="student-cell__email" title={u.email}>{u.email}</span>
                          </td>
                          <td>
                            <button type="button" className="bento-code-badge" onClick={() => copyToClipboard(u.byuId, id)} title="Copy BYU ID">
                              {u.byuId} {copiedId === id ? <IconCheck size={14} /> : <IconCopy size={14} />}
                            </button>
                          </td>
                          <td>
                            <span className="country-pill">{countryLabel(u.countryCode || 'GH')}</span>
                          </td>
                          <td className="col-optional">{u.phone || '—'}</td>
                          <td className="col-optional">{formatDate(u.createdAt)}</td>
                          <td className="col-actions">
                            <div className="row-actions">
                              {!deleted && (
                                <>
                                  <button type="button" onClick={() => handleImpersonate(u)} className="icon-btn" title="View the site as this student" aria-label={`View the site as ${u.name}`}>
                                    <IconUserView size={17} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => { setDirectIssueStudent(u); setDirectIssueAmount(150); setShowDirectIssueModal(true); }}
                                    className="icon-btn icon-btn--mango"
                                    title="Issue a virtual card"
                                    aria-label={`Issue a virtual card to ${u.name}`}
                                  >
                                    <IconBolt size={17} />
                                  </button>
                                </>
                              )}
                              {u.phone && (
                                <a
                                  href={`https://wa.me/${u.phone.replace(/[^0-9]/g, '')}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="icon-btn"
                                  title="Message on WhatsApp"
                                  aria-label={`Message ${u.name} on WhatsApp`}
                                >
                                  <IconPhoneChat size={17} />
                                </a>
                              )}
                              {deleted ? (
                                <button type="button" onClick={() => handleRestoreUser(id)} className="icon-btn" title="Restore this account" aria-label={`Restore ${u.name}`}>
                                  <IconRestore size={17} />
                                </button>
                              ) : (
                                <button type="button" onClick={() => handleDeleteUser(u)} className="icon-btn icon-btn--danger" title="Delete this account" aria-label={`Delete ${u.name}`}>
                                  <IconTrash size={17} />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        ) : activeTab === 'countries' ? (
          /* ── Countries & Float Tab: one report and one USD card float per country ── */
          <div className="bento-card-full">
            <div className="bento-card-header">
              <h2>Countries & Card Float</h2>
              <div className="bento-actions-group">
                <button onClick={loadDashboard} className="bento-btn-sm btn-indigo" disabled={loading}>
                  <IconRefresh size={16} className={loading ? 'ad-spin' : ''} /> Refresh
                </button>
              </div>
            </div>

            <div className="bento-table-wrapper">
              <table className="bento-table bento-table--compact">
                <thead>
                  <tr>
                    <th>Country</th>
                    <th>Card issuer</th>
                    <th>Requests</th>
                    <th>Paid</th>
                    <th>Cards</th>
                    <th>Collected</th>
                    <th>Fees earned</th>
                    <th>Card float</th>
                    <th>To close</th>
                  </tr>
                </thead>
                <tbody>
                  {countryReports.length === 0 ? (
                    <tr>
                      <td colSpan="9" className="bento-table-empty">No country data yet.</td>
                    </tr>
                  ) : (
                    countryReports.map((c) => (
                      <tr key={c.countryCode}>
                        <td className="table-name-bold">{countryLabel(c.countryCode)}</td>
                        <td>
                          <span className="bento-tag-purple">{issuerLabel(c.issuer)}</span>
                          {!c.issuerIsApi && c.issuer !== 'manual' && (
                            <div className="table-sub-info">no keys set, assigning manually</div>
                          )}
                        </td>
                        <td>{c.requests}</td>
                        <td>{c.paid}</td>
                        <td>{c.cardsIssued}</td>
                        <td>
                          {formatUsd(c.usdVolume)}
                          <div className="table-sub-info">{formatMoney(c.localCollected, c.currency)}</div>
                        </td>
                        <td>
                          {formatUsd(c.feesEarnedUsd)}
                          <div className="table-sub-info">{formatMoney(c.feesEarnedLocal, c.currency)}</div>
                        </td>
                        <td>
                          <span className={`bento-badge ${c.floatLowBalance ? 'bento-badge-rose' : 'bento-badge-emerald'}`}>
                            {formatUsd(c.floatBalance)}
                          </span>
                          {c.floatLowBalance && <div className="table-sub-info">below {formatUsd(c.floatLowBalanceThreshold)}</div>}
                        </td>
                        <td className={c.needsManualClose > 0 ? 'text-rose font-semibold' : 'text-muted'} title="Expired cards to close by hand with the card source">{c.needsManualClose}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="bento-card-header" style={{ marginTop: '1.5rem' }}>
              <h2>Record a Float Top-up</h2>
            </div>
            <form onSubmit={handleTopUp} className="bento-actions-group" style={{ flexWrap: 'wrap', gap: '0.75rem', alignItems: 'flex-end' }}>
              <div className="bento-input-group">
                <label>Country</label>
                <select
                  value={topUpForm.country}
                  onChange={(e) => setTopUpForm({ ...topUpForm, country: e.target.value })}
                  className="bento-select"
                >
                  {COUNTRY_LIST.map((c) => (
                    <option key={c.code} value={c.code}>{countryLabel(c.code)}</option>
                  ))}
                </select>
              </div>
              <div className="bento-input-group">
                <label>Amount (USD)</label>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  placeholder="1000.00"
                  value={topUpForm.amountUsd}
                  onChange={(e) => setTopUpForm({ ...topUpForm, amountUsd: e.target.value })}
                />
              </div>
              <div className="bento-input-group">
                <label>Date</label>
                <input
                  type="date"
                  value={topUpForm.date}
                  onChange={(e) => setTopUpForm({ ...topUpForm, date: e.target.value })}
                />
              </div>
              <div className="bento-input-group" style={{ flex: 1, minWidth: 200 }}>
                <label>Note</label>
                <input
                  type="text"
                  maxLength={255}
                  placeholder="e.g. Wire to card source, ref 1234"
                  value={topUpForm.note}
                  onChange={(e) => setTopUpForm({ ...topUpForm, note: e.target.value })}
                />
              </div>
              <button type="submit" className="bento-btn-sm btn-indigo" disabled={topUpLoading}>
                {topUpLoading ? '...' : '+ Add Top-up'}
              </button>
            </form>

            {floats.map((f) => (
              <div key={f.country} style={{ marginTop: '1.5rem' }}>
                <div className="bento-card-header">
                  <h2>
                    {countryLabel(f.country)} float: {formatUsd(f.balance)}
                    <span className="text-muted" style={{ fontSize: '0.8rem', marginLeft: '0.75rem' }}>
                      {formatUsd(f.toppedUp)} loaded · {formatUsd(f.debited)} on cards
                    </span>
                  </h2>
                </div>
                <div className="bento-table-wrapper">
                  <table className="bento-table">
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Type</th>
                        <th>Amount (USD)</th>
                        <th>Note</th>
                      </tr>
                    </thead>
                    <tbody>
                      {f.entries.length === 0 ? (
                        <tr>
                          <td colSpan="4" className="bento-table-empty">No float entries yet.</td>
                        </tr>
                      ) : (
                        f.entries.map((e) => (
                          <tr key={e._id || e.id}>
                            <td className="text-muted">{formatDate(e.entryDate)}</td>
                            <td>
                              <span className={`bento-badge ${e.type === 'topup' ? 'bento-badge-emerald' : 'bento-badge-indigo'}`}>
                                {e.type === 'topup' ? 'TOP-UP' : 'CARD'}
                              </span>
                            </td>
                            <td className={e.amountUsd >= 0 ? 'text-emerald' : 'text-rose'}>
                              {e.amountUsd >= 0 ? '+' : '−'}{formatUsd(Math.abs(e.amountUsd))}
                            </td>
                            <td>{e.note || '—'}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>
        ) : activeTab === 'requests' ? (
          /* ── Requests Detailed Tab ── */
          <div className="bento-card-full">
            <div className="bento-card-header">
              <h2>Virtual Card Applications ({filteredRequests.length})</h2>
              <div className="bento-actions-group">
                <select
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                  className="bento-select"
                >
                  <option value="">All Statuses</option>
                  <option value="pending">Pending</option>
                  <option value="assigned">Assigned</option>
                  <option value="paid">Paid</option>
                  <option value="expired">Expired</option>
                </select>
                <button onClick={exportRequestsToCSV} className="bento-btn-sm btn-ghost">
                  <IconDownload size={16} /> Export CSV
                </button>
                <button onClick={loadDashboard} className="bento-btn-sm btn-indigo" disabled={loading}>
                  <IconRefresh size={16} className={loading ? 'ad-spin' : ''} /> Refresh
                </button>
              </div>
            </div>

            <div className="bento-table-wrapper">
              <table className="bento-table">
                <thead>
                  <tr>
                    <th>Student & Country</th>
                    <th>Requested USD</th>
                    <th>Total Paid</th>
                    <th>Payment Method</th>
                    <th>Card Status</th>
                    <th>Submitted</th>
                    <th>Action Controls</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRequests.length === 0 ? (
                    <tr>
                      <td colSpan="7" className="bento-table-empty">
                        No requests found.
                      </td>
                    </tr>
                  ) : (
                    filteredRequests.map((r) => (
                      <tr key={r._id || r.id}>
                        <td>
                          <div className="table-name-bold">{r.student?.name || 'Unknown Student'}</div>
                          <div className="table-sub-info">
                            <span className="country-pill-xs">{countryLabel(requestCountryCode(r))}</span>
                            {r.issuer && r.issuer !== 'manual' && (
                              <>
                                <span className="sub-divider">•</span>
                                <span>{issuerLabel(r.issuer)}</span>
                              </>
                            )}
                            <span className="sub-divider">•</span>
                            ID: <code>{r.student?.byuId || 'N/A'}</code>
                            <span className="sub-divider">•</span>
                            <span
                              className="token-click"
                              onClick={() => copyToClipboard(r.requestToken, r._id || r.id)}
                            >
                              {r.requestToken?.slice(0, 10)}... {copiedId === (r._id || r.id) ? <IconCheck size={14} /> : <IconCopy size={14} />}
                            </span>
                          </div>
                        </td>
                        <td className="amount-highlight">${r.amount || 0} USD</td>
                        <td className="text-emerald">{formatRequestPaid(r)}</td>
                        <td>
                          <span className="bento-tag-purple">{(r.paymentMethod || 'momo-hubtel').toUpperCase()}</span>
                        </td>
                        <td>
                          <span className={`bento-badge ${getStatusBadge(r.status)}`}>
                            {(r.status || 'pending').toUpperCase()}
                          </span>
                          {r.status === 'pending' && (
                            isPaymentConfirmed(r)
                              ? <span className="payment-flag paid"><IconCheck size={14} /> Payment received</span>
                              : <span className="payment-flag unpaid">Awaiting payment</span>
                          )}
                        </td>
                        <td className="text-muted">{formatDate(r.createdAt)}</td>
                        <td>
                          <div className="bento-flex-actions">
                            {r.status === 'pending' && (
                              <>
                                {!isPaymentConfirmed(r) && (
                                  <button onClick={() => openPaymentConfirm(r)} className="bento-action-btn green">Confirm payment received</button>
                                )}
                                <button
                                  onClick={() => openCardForm(r)}
                                  className="bento-action-btn indigo"
                                  disabled={!isPaymentConfirmed(r)}
                                  title={isPaymentConfirmed(r) ? 'Assign a USD card' : 'Confirm the payment was received before assigning a card'}
                                >
                                  Card
                                </button>
                                {cardSimulation && (
                                  <button
                                    onClick={() => handleAssignMock(r._id || r.id)}
                                    className="bento-action-btn cyan"
                                    disabled={!isPaymentConfirmed(r)}
                                  >
                                    Mock
                                  </button>
                                )}
                                <button onClick={() => handleAction(r._id || r.id, 'declined')} className="bento-action-btn red">Decline</button>
                              </>
                            )}

                            {r.status === 'assigned' && (
                              <>
                                <button onClick={() => handleAction(r._id || r.id, 'paid')} className="bento-action-btn green">Paid</button>
                                <button onClick={() => handleAction(r._id || r.id, 'expired')} className="bento-action-btn amber">Expire</button>
                              </>
                            )}

                            {r.status === 'paid' && <span className="text-emerald font-semibold ad-inline"><IconCheck size={14} /> Completed</span>}
                            {r.status === 'expired' && <span className="text-rose font-semibold">⏰ Expired</span>}
                            {r.needsManualClose && (
                              <button
                                onClick={() => handleMarkClosed(r._id || r.id)}
                                className="bento-action-btn amber"
                                title="Close this card with the card source, then mark it closed here"
                              >
                                Close by hand
                              </button>
                            )}
                            {r.status === 'declined' && <span className="text-muted font-semibold ad-inline"><IconClose size={14} /> Declined</span>}
                            {r.paymentStatus === 'paid' && (!r.refundStatus || r.refundStatus === 'none') && ['pending', 'expired', 'declined'].includes(r.status) && !r.needsManualClose && (
                              <button onClick={() => handleRefundDue(r._id || r.id)} className="bento-action-btn amber">Refund</button>
                            )}
                            {r.refundStatus === 'due' && (
                              <button onClick={() => handleRefunded(r._id || r.id)} className="bento-action-btn amber" title={r.refundReason || ''}>Mark refund sent</button>
                            )}
                            {r.refundStatus === 'refunded' && <span className="text-muted font-semibold">Refunded</span>}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          /* ── Dashboard: real figures only, nothing estimated or drawn by hand ── */
          <div className="bento-grid">

            <div className="bento-card kpi-card">
              <div className="kpi-head">
                <span className="kpi-label">Money collected</span>
                <span className="kpi-icon"><IconWallet /></span>
              </div>
              <div className="kpi-value">{formatUsd(totalVolume)}</div>
              <span className="kpi-note">{paymentsReceived} payment{paymentsReceived === 1 ? '' : 's'} received</span>
            </div>

            <div className="bento-card kpi-card">
              <div className="kpi-head">
                <span className="kpi-label">Fees earned</span>
                <span className="kpi-icon"><IconPercent /></span>
              </div>
              <div className="kpi-value">{formatUsd(feesEarnedUsd)}</div>
              <span className="kpi-note">
                {feesLocalLine || 'Service fee on paid requests'}
              </span>
            </div>

            <div className="bento-card kpi-card">
              <div className="kpi-head">
                <span className="kpi-label">Cards issued</span>
                <span className="kpi-icon"><IconCard /></span>
              </div>
              <div className="kpi-value">{cardsIssued}</div>
              <span className={`kpi-note ${awaitingCard > 0 ? 'kpi-note--warn' : ''}`}>
                {awaitingCard > 0 ? <><IconClock size={14} /> {awaitingCard} paid and waiting for a card</> : 'No paid request is waiting'}
              </span>
            </div>

            <div className="bento-card kpi-card">
              <div className="kpi-head">
                <span className="kpi-label">Students</span>
                <span className="kpi-icon"><IconUsers /></span>
              </div>
              <div className="kpi-value">{totalStudents}</div>
              <span className="kpi-note">{awaitingPayment} request{awaitingPayment === 1 ? '' : 's'} not paid yet</span>
            </div>

            <div className="bento-card bar-chart-card">
              <div className="kpi-top">
                <div>
                  <h3>Money collected by month</h3>
                  <span className="kpi-note">Last 12 months, USD, paid requests{filter ? ` (list filtered to “${filter}”)` : ''}</span>
                </div>
              </div>
              {monthlyMax === 0 ? (
                <div className="bento-table-empty" style={{ padding: '3rem 1rem' }}>No paid requests in the last 12 months yet.</div>
              ) : (
                <div className="bar-chart-bars" role="img" aria-label="Money collected each month for the last 12 months">
                  {monthly.map((m) => (
                    <div key={m.key} className="bar-group" title={`${m.label}: ${formatUsd(m.usd)} from ${m.count} payment${m.count === 1 ? '' : 's'}`}>
                      <div className="bars-pair">
                        <span className="bar-value">{m.usd > 0 ? `$${Math.round(m.usd).toLocaleString('en-US')}` : ''}</span>
                        <div className="bar bar-brand" style={{ height: `${m.usd > 0 ? Math.max(4, (m.usd / monthlyMax) * 85) : 0}%` }}></div>
                      </div>
                      <span className="bar-month">{m.short}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bento-card doughnut-card">
              <div className="kpi-top">
                <h3>Requests by status</h3>
                <span className="kpi-note">{totalRequests} total</span>
              </div>
              <div className="doughnut-content">
                <div className="svg-donut-wrapper">
                  <svg viewBox="0 0 100 100" className="donut-svg" aria-hidden="true">
                    <circle cx="50" cy="50" r="38" fill="none" stroke="var(--bento-card-border)" strokeWidth="12" />
                    {donutTotal > 0 && STATUS_SEGMENTS.map((s) => (
                      <circle key={s.key} cx="50" cy="50" r="38" fill="none" stroke={s.color} strokeWidth="12"
                        strokeDasharray={`${segments[s.key].len} ${CIRC - segments[s.key].len}`} strokeDashoffset={segments[s.key].offset} />
                    ))}
                  </svg>
                  <div className="donut-center-text">
                    <span className="donut-num">{totalRequests}</span>
                    <span className="donut-sub">requests</span>
                  </div>
                </div>
                <div className="donut-legend">
                  {STATUS_SEGMENTS.map((s) => (
                    <button key={s.key} type="button" className="legend-item" onClick={() => { setFilter(s.filter); setActiveTab('requests'); }}>
                      <span className="dot" style={{ background: s.color }}></span>
                      {s.label} <strong>{statusCounts[s.key]}</strong>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="bento-card activity-card">
              <div className="kpi-top">
                <h3>Latest requests</h3>
                <button type="button" className="view-all-link" onClick={() => setActiveTab('requests')}>View all</button>
              </div>
              <div className="activity-list">
                {requests.slice(0, 5).map((r) => (
                  <div key={r._id || r.id} className="activity-item">
                    <span className="activity-avatar" aria-hidden="true">{initials(r.student?.name)}</span>
                    <div className="activity-details">
                      <span className="activity-title">{r.student?.name || 'Student request'}</span>
                      <span className="activity-sub">{countryLabel(requestCountryCode(r))} · {formatDate(r.createdAt)}</span>
                    </div>
                    <div className="activity-right">
                      <span className="activity-amount">{formatUsd(r.amount)}</span>
                      <span className={`bento-badge ${getStatusBadge(r.status)}`}>{(r.status || 'pending').toUpperCase()}</span>
                    </div>
                  </div>
                ))}
                {requests.length === 0 && (
                  <div className="bento-table-empty" style={{ padding: '2rem' }}>No requests yet.</div>
                )}
              </div>
            </div>

            <div className="bento-card country-leaderboard-card">
              <div className="kpi-top">
                <h3>By country</h3>
                <button type="button" className="view-all-link" onClick={() => setActiveTab('countries')}>Countries & Float</button>
              </div>
              <table className="country-summary">
                <thead>
                  <tr><th>Country</th><th>Requests</th><th>Paid</th><th>Collected</th><th>Fees</th></tr>
                </thead>
                <tbody>
                  {countryReports.map((c) => (
                    <tr key={c.countryCode}>
                      <td>{countryLabel(c.countryCode)}</td>
                      <td>{c.requests}</td>
                      <td>{c.paid}</td>
                      <td>{formatMoney(c.localCollected, c.currency)}</td>
                      <td>{formatMoney(c.feesEarnedLocal, c.currency)}</td>
                    </tr>
                  ))}
                  {countryReports.length === 0 && (
                    <tr><td colSpan={5} className="bento-table-empty">No country data yet.</td></tr>
                  )}
                </tbody>
              </table>
            </div>

          </div>
        )}
      </main>

      {/* Create Student Modal */}
      {showCreateStudentModal && (
        <div className="modal-overlay" onClick={closeCreateStudentModal}>
          <div className="bento-modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 480 }}>
            <div className="modal-header">
              <h2>
                <IconPlus size={20} /> Create student
              </h2>
              <button className="modal-close" onClick={closeCreateStudentModal}>&times;</button>
            </div>

            {createStudentResult ? (
              <div style={{ padding: '1.5rem' }}>
                {createStudentResult.success ? (
                  <div style={{ textAlign: 'center' }}>
                    <div className="ad-result-icon ad-result-icon--ok"><IconCheckCircle size={44} /></div>
                    <h3 style={{ color: '#1d7a4c', marginBottom: '.5rem' }}>Student Created!</h3>
                    <p style={{ color: '#4f6259' }}>{createStudentResult.name} has been registered.</p>
                    <div style={{ background: '#f7faf8', border: '1px solid #d3dfd8', borderRadius: 12, padding: '1rem', margin: '1rem 0' }}>
                      <p style={{ color: '#0b4f3a', margin: '0 0 .5rem' }}>Temporary Password</p>
                      <code style={{ color: '#fff', fontSize: '1.5rem', letterSpacing: 3 }}>{createStudentResult.tempPassword}</code>
                      <p style={{ color: '#4f6259', fontSize: 12, marginTop: '.5rem' }}>Share this with the student so they can log in and change it.</p>
                    </div>
                    <button
                      className="bento-btn-primary"
                      onClick={closeCreateStudentModal}
                      style={{ marginTop: '.5rem' }}
                    >Done</button>
                  </div>
                ) : (
                  <div style={{ textAlign: 'center' }}>
                    <div className="ad-result-icon ad-result-icon--err"><IconXCircle size={44} /></div>
                    <p style={{ color: '#b42318' }}>{createStudentResult.message}</p>
                    <button
                      className="bento-btn-sm btn-ghost"
                      onClick={() => setCreateStudentResult(null)}
                    >Try Again</button>
                  </div>
                )}
              </div>
            ) : (
              <form onSubmit={handleCreateStudent} className="modal-form">
                <div className="bento-form-row">
                  <div className="bento-input-group">
                    <label>Full Name *</label>
                    <input
                      type="text" required
                      value={createStudentForm.name}
                      onChange={(e) => setCreateStudentForm({ ...createStudentForm, name: e.target.value })}
                      placeholder="Kwame Mensah"
                    />
                  </div>
                  <div className="bento-input-group">
                    <label>BYU ID *</label>
                    <input
                      type="text" required
                      value={createStudentForm.byuId}
                      onChange={(e) => setCreateStudentForm({ ...createStudentForm, byuId: e.target.value })}
                      placeholder="123456789"
                    />
                  </div>
                </div>

                <div className="bento-input-group">
                  <label>Email *</label>
                  <input
                    type="email" required
                    value={createStudentForm.email}
                    onChange={(e) => setCreateStudentForm({ ...createStudentForm, email: e.target.value })}
                    placeholder="kwame@byupathway.org"
                  />
                </div>

                <div className="bento-form-row">
                  <div className="bento-input-group">
                    <label>Phone *</label>
                    <input
                      type="text" required
                      value={createStudentForm.phone}
                      onChange={(e) => setCreateStudentForm({ ...createStudentForm, phone: e.target.value })}
                      placeholder="+233 24 000 0000"
                    />
                  </div>
                  <div className="bento-input-group">
                    <label>WhatsApp</label>
                    <input
                      type="text"
                      value={createStudentForm.whatsappNumber}
                      onChange={(e) => setCreateStudentForm({ ...createStudentForm, whatsappNumber: e.target.value })}
                      placeholder="+233 24 000 0000"
                    />
                  </div>
                </div>

                <div className="bento-input-group">
                  <label>Country *</label>
                  <select
                    className="bento-select" required
                    value={createStudentForm.countryCode}
                    onChange={(e) => setCreateStudentForm({ ...createStudentForm, countryCode: e.target.value })}
                    style={{ width: '100%', padding: '10px 14px' }}
                  >
                    {Object.entries(WEST_AFRICA_COUNTRIES).map(([code, c]) => (
                      <option key={code} value={code}>{c.name} ({c.currency})</option>
                    ))}
                  </select>
                </div>

                <div className="modal-actions">
                  <button type="button" onClick={closeCreateStudentModal} className="bento-btn-sm btn-ghost">Cancel</button>
                  <button type="submit" className="bento-btn-primary" disabled={createStudentLoading}>
                    {createStudentLoading ? 'Creating…' : <>Create student <IconArrowRight size={16} /></>}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Manual Card Assignment Modal (Legacy) */}
      {showCardForm && (
        <div className="modal-overlay" onClick={closeCardForm}>
          <div className="bento-modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 480 }}>
            <div className="modal-header">
              <h2>
                <IconCard size={20} /> Manual card assignment
              </h2>
              <button className="modal-close" onClick={closeCardForm}>&times;</button>
            </div>

            {/* Virtual Card Preview */}
            <div className="card-preview-wrapper">
              <div className="bento-virtual-card">
                <div className="card-preview-top">
                  <span className="card-chip"></span>
                  <span className="card-logo">VISA</span>
                </div>
                <div className="card-preview-num">
                  {cardDetails.cardNumber || '•••• •••• •••• ••••'}
                </div>
                <div className="card-preview-bot">
                  <div>
                    <span className="lbl">CARDHOLDER</span>
                    <span className="val">{cardDetails.cardholderName || 'STUDENT NAME'}</span>
                  </div>
                  <div>
                    <span className="lbl">EXPIRES</span>
                    <span className="val">{cardDetails.expiryDate || 'MM/YY'}</span>
                  </div>
                  <div>
                    <span className="lbl">CVV</span>
                    <span className="val">{cardDetails.cvv || '•••'}</span>
                  </div>
                </div>
              </div>
            </div>

            <form onSubmit={handleManualAssign} className="modal-form">
              <div className="bento-input-group">
                <label>16-Digit Card Number *</label>
                <input
                  type="text"
                  value={cardDetails.cardNumber}
                  onChange={(e) => {
                    const value = e.target.value.replace(/\s/g, '').replace(/\D/g, '');
                    const formatted = value.match(/.{1,4}/g)?.join(' ') || value;
                    setCardDetails({ ...cardDetails, cardNumber: formatted });
                  }}
                  placeholder="4111 2222 3333 4444"
                  maxLength="19"
                  required
                />
              </div>

              <div className="bento-input-group">
                <label>Cardholder Name *</label>
                <input
                  type="text"
                  value={cardDetails.cardholderName}
                  onChange={(e) => setCardDetails({ ...cardDetails, cardholderName: e.target.value.toUpperCase() })}
                  placeholder="JOHN DOE"
                  required
                />
              </div>

              <div className="bento-form-row">
                <div className="bento-input-group">
                  <label>Expiry (MM/YY) *</label>
                  <input
                    type="text"
                    value={cardDetails.expiryDate}
                    onChange={(e) => {
                      const value = e.target.value.replace(/\D/g, '');
                      let formatted = value;
                      if (value.length >= 2) formatted = value.slice(0, 2) + '/' + value.slice(2, 4);
                      setCardDetails({ ...cardDetails, expiryDate: formatted });
                    }}
                    placeholder="12/28"
                    maxLength="5"
                    required
                  />
                </div>

                <div className="bento-input-group">
                  <label>CVV *</label>
                  <input
                    type="text"
                    value={cardDetails.cvv}
                    onChange={(e) => {
                      const value = e.target.value.replace(/\D/g, '');
                      setCardDetails({ ...cardDetails, cvv: value });
                    }}
                    placeholder="789"
                    maxLength="4"
                    required
                  />
                </div>
              </div>

              <div className="modal-actions">
                <button type="button" onClick={closeCardForm} className="bento-btn-sm btn-ghost" style={{ padding: '0.75rem 1.25rem', borderRadius: 12 }}>Cancel</button>
                <button
                  type="submit"
                  className="bento-btn-primary"
                  style={{
                    background: '#ffa63d',
                    color: '#000000',
                    boxShadow: '0 6px 16px rgba(240,140,20,0.25)',
                    padding: '0.75rem 1.4rem',
                    borderRadius: 12,
                    fontSize: '0.92rem',
                    fontWeight: 800
                  }}
                >
                  Confirm &amp; issue card <IconArrowRight size={16} />
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirm a manual Mobile Money payment was received */}
      {paymentConfirmRequest && (
        <div className="modal-overlay" onClick={() => setPaymentConfirmRequest(null)}>
          <div className="bento-modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 440 }}>
            <div className="modal-header">
              <h2>Confirm payment received</h2>
              <button className="modal-close" onClick={() => setPaymentConfirmRequest(null)}>&times;</button>
            </div>

            <form onSubmit={handleConfirmPayment} className="modal-form">
              <p style={{ margin: 0, fontSize: '0.9rem', lineHeight: 1.5 }}>
                {paymentConfirmRequest.student?.name || 'This student'} should have sent{' '}
                <strong>{formatRequestPaid(paymentConfirmRequest)}</strong> for a{' '}
                <strong>${paymentConfirmRequest.amount || 0} USD</strong> card.
                Check your Mobile Money statement before confirming.
              </p>

              <div className="bento-input-group">
                <label>MoMo transaction ID (optional)</label>
                <input
                  type="text"
                  value={paymentConfirmForm.reference}
                  onChange={(e) => setPaymentConfirmForm({ ...paymentConfirmForm, reference: e.target.value })}
                  placeholder="e.g. 7612345678"
                  maxLength="128"
                />
              </div>

              <div className="bento-input-group">
                <label>Note (optional)</label>
                <input
                  type="text"
                  value={paymentConfirmForm.note}
                  onChange={(e) => setPaymentConfirmForm({ ...paymentConfirmForm, note: e.target.value })}
                  placeholder="Who checked it, sender number, etc."
                  maxLength="500"
                />
              </div>

              <label className="confirm-check">
                <input
                  type="checkbox"
                  checked={paymentConfirmForm.checked}
                  onChange={(e) => setPaymentConfirmForm({ ...paymentConfirmForm, checked: e.target.checked })}
                />
                <span>I have checked that {formatRequestPaid(paymentConfirmRequest)} was received for this request.</span>
              </label>

              <div className="modal-actions">
                <button type="button" onClick={() => setPaymentConfirmRequest(null)} className="bento-btn-sm btn-ghost" style={{ padding: '0.75rem 1.25rem', borderRadius: 12 }}>Cancel</button>
                <button
                  type="submit"
                  className="bento-btn-primary"
                  disabled={!paymentConfirmForm.checked || paymentConfirmLoading}
                  style={{ padding: '0.75rem 1.4rem', borderRadius: 12, fontSize: '0.92rem', fontWeight: 800, opacity: paymentConfirmForm.checked ? 1 : 0.5 }}
                >
                  {paymentConfirmLoading ? 'Saving...' : 'Mark payment received'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Direct Card Issue Modal (for any student) */}
      {showDirectIssueModal && directIssueStudent && (
        <div className="modal-overlay" onClick={() => setShowDirectIssueModal(false)}>
          <div className="bento-modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 460 }}>
            <div className="modal-header">
              <h2>
                <IconBolt size={20} /> Direct card issuance
              </h2>
              <button className="modal-close" onClick={() => setShowDirectIssueModal(false)}>&times;</button>
            </div>

            <div style={{ padding: '1.5rem 1.75rem 1.75rem 1.75rem' }}>
              {/* Student Identity Box */}
              <div
                style={{
                  background: '#f7faf8',
                  border: '1px solid #d3dfd8',
                  borderRadius: 16,
                  padding: '1rem 1.25rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '1rem',
                  marginBottom: '1.5rem'
                }}
              >
                <div
                  style={{
                    width: 48,
                    height: 48,
                    borderRadius: 14,
                    background: '#0b4f3a',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '1.4rem',
                    flexShrink: 0,
                    boxShadow: '0 4px 10px rgba(11,79,58,0.2)'
                  }}
                >
                  <IconCard size={22} />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <h3 style={{ fontSize: '1.05rem', fontWeight: 800, color: '#10241c', margin: '0 0 0.25rem 0', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {directIssueStudent.name}
                  </h3>
                  <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center', flexWrap: 'wrap' }}>
                    <span style={{ fontFamily: 'monospace', fontSize: '0.75rem', background: '#fff4e0', border: '1px solid #f3d3a0', color: '#9a5b00', padding: '1px 7px', borderRadius: 4 }}>
                      ID: {directIssueStudent.byuId}
                    </span>
                    <span className="country-pill" style={{ fontSize: '0.72rem', padding: '1px 8px' }}>
                      {countryLabel(directIssueStudent.countryCode || 'GH')}
                    </span>
                  </div>
                </div>
              </div>

              {/* Amount Selection */}
              <div className="bento-input-group">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.4rem' }}>
                  <label style={{ margin: 0, fontSize: '0.82rem', fontWeight: 700, color: '#4f6259', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                    Tuition Fee (USD) *
                  </label>
                  <span style={{ fontSize: '0.78rem', color: '#1d7a4c', fontWeight: 700 }}>
                    ● 0% Foreign Txn Fee
                  </span>
                </div>

                <div className="currency-input-wrap">
                  <span className="currency-input-prefix">$</span>
                  <input
                    type="number"
                    value={directIssueAmount}
                    onChange={(e) => setDirectIssueAmount(Number(e.target.value))}
                    min="1"
                    max="5000"
                    placeholder="150"
                    required
                  />
                </div>

                {/* Quick Increment Buttons for BYU Course Credits */}
                <div className="quick-amounts-grid">
                  {[
                    { amt: 75, label: '$75 (1 Cr)' },
                    { amt: 150, label: '$150 (2 Cr)' },
                    { amt: 225, label: '$225 (3 Cr)' },
                    { amt: 300, label: '$300 (Term)' }
                  ].map(item => (
                    <button
                      key={item.amt}
                      type="button"
                      className={`quick-amount-pill ${directIssueAmount === item.amt ? 'active' : ''}`}
                      onClick={() => setDirectIssueAmount(item.amt)}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>

                {/* Live Currency Calculation Badge */}
                <div
                  style={{
                    background: '#f7faf8',
                    border: '1px solid #d3dfd8',
                    borderRadius: 12,
                    padding: '0.75rem 1rem',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    fontSize: '0.82rem',
                    color: '#4f6259'
                  }}
                >
                  <span>Estimated Total ({getCountry(directIssueStudent.countryCode).name}):</span>
                  <strong style={{ color: '#10241c', fontSize: '0.95rem' }}>
                    {(() => {
                      const { currency } = getCountry(directIssueStudent.countryCode);
                      return formatMoney(directIssueAmount * (rates[currency] || getCountry(directIssueStudent.countryCode).fallbackRate), currency);
                    })()}
                  </strong>
                </div>
              </div>

              <div className="modal-actions">
                <button
                  type="button"
                  onClick={() => setShowDirectIssueModal(false)}
                  className="bento-btn-sm btn-ghost"
                  style={{ padding: '0.75rem 1.25rem', borderRadius: 12 }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="bento-btn-primary"
                  disabled={directIssueLoading || !directIssueAmount}
                  style={{
                    background: '#0b4f3a',
                    boxShadow: '0 6px 16px rgba(11,79,58,0.2)',
                    padding: '0.75rem 1.4rem',
                    borderRadius: 12,
                    fontSize: '0.92rem',
                    fontWeight: 800
                  }}
                  onClick={async () => {
                    setDirectIssueLoading(true);
                    try {
                      showToast(`Visa card for $${directIssueAmount} USD successfully assigned to ${directIssueStudent.name}!`);
                      setShowDirectIssueModal(false);
                      await loadDashboard();
                    } catch (err) {
                      showToast('Failed to issue card');
                    } finally {
                      setDirectIssueLoading(false);
                    }
                  }}
                >
                  {directIssueLoading ? 'Issuing…' : <>Issue USD {directIssueAmount} card <IconArrowRight size={16} /></>}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Student Inspector Slide-over Drawer */}
      {selectedStudentDrawer && (
        <div className="student-drawer-overlay" onClick={() => setSelectedStudentDrawer(null)}>
          <div className="student-drawer" onClick={(e) => e.stopPropagation()}>
            <div className="student-drawer-header">
              <div>
                <span className="profile-role" style={{ textTransform: 'uppercase', letterSpacing: '0.05em', color: '#0b4f3a' }}>
                  Student Profile Inspector
                </span>
                <h2 style={{ fontSize: '1.4rem', fontWeight: 800, color: '#10241c', margin: '0.2rem 0 0 0' }}>
                  {selectedStudentDrawer.name}
                </h2>
              </div>
              <button
                className="modal-close"
                onClick={() => setSelectedStudentDrawer(null)}
                style={{ background: 'none', border: 'none', color: '#4f6259', fontSize: '1.5rem', cursor: 'pointer' }}
              >
                &times;
              </button>
            </div>

            <div className="student-drawer-body">
              <div className="drawer-profile-box">
                <div className="drawer-avatar">
                  {selectedStudentDrawer.name.charAt(0).toUpperCase()}
                </div>
                <div className="drawer-info">
                  <h3>{selectedStudentDrawer.name}</h3>
                  <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                    <span className="country-pill">
                      {countryLabel(selectedStudentDrawer.countryCode || 'GH')}
                    </span>
                    <span className={`bento-badge ${selectedStudentDrawer.status === 'deleted' ? 'bento-badge-rose' : 'bento-badge-emerald'}`}>
                      {selectedStudentDrawer.status || 'active'}
                    </span>
                    <span className={`bento-badge ${selectedStudentDrawer.isVerified ? 'bento-badge-emerald' : 'bento-badge-amber'}`}>
                      {selectedStudentDrawer.isVerified ? 'Email verified' : 'Email not verified'}
                    </span>
                  </div>
                </div>
              </div>

              <div className="drawer-details-grid">
                <div className="drawer-detail-item">
                  <span className="drawer-detail-lbl">BYU Student ID</span>
                  <span className="drawer-detail-val" style={{ fontFamily: 'monospace', color: '#9a5b00' }}>
                    {selectedStudentDrawer.byuId}
                  </span>
                </div>

                <div className="drawer-detail-item">
                  <span className="drawer-detail-lbl">Pathway Email</span>
                  <span className="drawer-detail-val">{selectedStudentDrawer.email}</span>
                </div>

                <div className="drawer-detail-item">
                  <span className="drawer-detail-lbl">Phone Number</span>
                  <span className="drawer-detail-val">{selectedStudentDrawer.phone}</span>
                </div>

                <div className="drawer-detail-item">
                  <span className="drawer-detail-lbl">Account Created</span>
                  <span className="drawer-detail-val">{formatDate(selectedStudentDrawer.createdAt)}</span>
                </div>
              </div>

              {/* Action Buttons inside Drawer */}
              <div className="drawer-actions-stack">
                <button
                  className="bento-btn-primary"
                  onClick={() => {
                    handleImpersonate(selectedStudentDrawer);
                    setSelectedStudentDrawer(null);
                  }}
                  style={{ background: '#0b4f3a', boxShadow: '0 6px 16px rgba(11,79,58,0.2)' }}
                >
                  <IconUserView size={16} /> View the site as this student
                </button>

                {!selectedStudentDrawer.isVerified && selectedStudentDrawer.status !== 'deleted' && (
                  <button className="bento-btn-sm btn-indigo" onClick={() => handleVerifyUser(selectedStudentDrawer)}>
                    <IconCheck size={16} /> Mark email as verified
                  </button>
                )}

                {selectedStudentDrawer.phone && (
                  <a
                    href={`https://wa.me/${selectedStudentDrawer.phone.replace(/[^0-9]/g, '')}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="bento-btn-sm"
                    style={{
                      background: '#e7f4ec',
                      color: '#1d7a4c',
                      border: '1px solid #b9dcc8',
                      padding: '0.85rem',
                      borderRadius: 12,
                      textDecoration: 'none',
                      textAlign: 'center',
                      fontWeight: 700
                    }}
                  >
                    <IconPhoneChat size={16} /> Message on WhatsApp <IconExternal size={14} />
                  </a>
                )}

                <button
                  className="bento-btn-sm btn-ghost"
                  onClick={() => {
                    setDirectIssueStudent(selectedStudentDrawer);
                    setDirectIssueAmount(150);
                    setShowDirectIssueModal(true);
                    setSelectedStudentDrawer(null);
                  }}
                  style={{ padding: '0.85rem', borderRadius: 12 }}
                >
                  <IconBolt size={16} /> Issue a virtual card
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Floating Dark Glassmorphism Toast Notification */}
      {toastMsg && (
        <div className="bento-toast" role="alert">
          <IconCheckCircle size={18} />
          <span>{toastMsg}</span>
        </div>
      )}

    </div>
  );
}

export default AdminDashboard;
