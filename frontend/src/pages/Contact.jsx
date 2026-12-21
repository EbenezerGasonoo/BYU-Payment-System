import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { contactAPI } from '../api/api';
import { SUPPORT, isSupportOpen } from '../utils/siteInfo';

// Keys must match the subject labels in backend/routes/contactRoutes.js
const TOPICS = [
  { key: 'card-request', label: 'My card or card request' },
  { key: 'payment', label: 'Mobile Money payment' },
  { key: 'registration', label: 'Account or registration' },
  { key: 'technical', label: 'Something is not working' },
  { key: 'general', label: 'General question' },
  { key: 'other', label: 'Other' }
];

function Contact() {
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    byuId: '',
    subject: 'card-request',
    urgent: false,
    message: ''
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [referenceId, setReferenceId] = useState(null);
  const [open, setOpen] = useState(isSupportOpen());

  // Pre-fill from the signed-in student, if any
  useEffect(() => {
    setFormData((prev) => ({
      ...prev,
      name: prev.name || localStorage.getItem('userName') || '',
      email: prev.email || localStorage.getItem('userEmail') || '',
      byuId: prev.byuId || localStorage.getItem('userByuId') || ''
    }));
    const timer = setInterval(() => setOpen(isSupportOpen()), 60000);
    return () => clearInterval(timer);
  }, []);

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData((prev) => ({ ...prev, [name]: type === 'checkbox' ? checked : value }));
    setError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (formData.byuId && !/^\d{7,8}$/.test(formData.byuId.trim())) {
      setError('BYU Student ID should be 7 or 8 digits, or leave it empty.');
      return;
    }

    setLoading(true);
    setError('');
    try {
      const response = await contactAPI.submitMessage({
        name: formData.name.trim(),
        email: formData.email.trim(),
        byuId: formData.byuId.trim() || undefined,
        subject: formData.subject,
        message: formData.urgent ? `[URGENT: fee deadline within 24 hours]\n\n${formData.message}` : formData.message
      });
      setReferenceId(response.data?.referenceId || 'received');
      setFormData((prev) => ({ ...prev, message: '', urgent: false }));
    } catch (err) {
      setError(err.response?.data?.message || 'Your message could not be sent. Please try again or message us on WhatsApp.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="cp-flow cp-contact">
      <div className="cp-contact__info">
      <div>
        <h1>Contact support</h1>
        <p className="cp-flow__lead" style={{ marginTop: 8 }}>
          WhatsApp is the fastest way to reach us. For anything else, send a message and we reply by email.
        </p>
      </div>

      <section className="cp-hero-card" aria-labelledby="wa-title">
        <span className={`cp-status ${open ? 'cp-status--open' : 'cp-status--closed'}`}>
          {open ? 'Support is open now' : 'Support is closed now'}
        </span>
        <h2 id="wa-title" className="cp-hero-card__title">Message us on WhatsApp</h2>
        <p>Fastest for card and payment questions, and anything urgent. {SUPPORT.hours}.</p>
        <a className="cp-btn cp-btn--primary cp-btn--lg cp-btn--block" href={SUPPORT.whatsappUrl} target="_blank" rel="noopener noreferrer">
          Open WhatsApp
        </a>
      </section>

      <section aria-labelledby="other-title">
        <h2 id="other-title" className="cp-h3" style={{ marginBottom: 10 }}>Other ways to reach us</h2>
        <ul className="cp-hist">
          <li><a className="cp-hist__row" href={SUPPORT.phoneUrl}><span><strong>Phone</strong><span className="cp-small cp-muted" style={{ display: 'block' }}>During support hours</span></span><span className="cp-num">{SUPPORT.whatsappDisplay}</span></a></li>
          <li><a className="cp-hist__row" href={`mailto:${SUPPORT.email}`}><span><strong>Email</strong><span className="cp-small cp-muted" style={{ display: 'block' }}>Receipts or longer questions</span></span><span>{SUPPORT.email}</span></a></li>
        </ul>
        <p className="cp-small cp-muted" style={{ marginTop: 12 }}>Many questions are answered in the <Link to="/faq">FAQ</Link>.</p>
      </section>
      </div>

      <section aria-labelledby="msg-title" className="cp-flow__form cp-contact__form">
        <h2 id="msg-title" className="cp-h3">Or send a message</h2>
        {referenceId ? (
          <div className="cp-alert cp-alert--success" role="status">
            <strong>Message sent.</strong> We will reply to {formData.email || 'your email'}.
            {referenceId !== 'received' && <> Your reference is <span className="cp-num">{referenceId}</span>.</>}
            <div style={{ marginTop: 12 }}>
              <button type="button" className="cp-btn cp-btn--secondary" onClick={() => setReferenceId(null)}>Send another message</button>
            </div>
          </div>
        ) : (
          <form className="cp-flow__form" onSubmit={handleSubmit}>
            {error && <div className="cp-alert cp-alert--error" role="alert">{error}</div>}

            <div className="cp-contact__pair">
              <div className="cp-field">
                <label htmlFor="c-name">Full name</label>
                <input id="c-name" name="name" value={formData.name} onChange={handleChange} required autoComplete="name" />
              </div>
              <div className="cp-field">
                <label htmlFor="c-email">Email</label>
                <input id="c-email" name="email" type="email" value={formData.email} onChange={handleChange} required autoComplete="email" />
              </div>
            </div>
            <div className="cp-contact__pair">
            <div className="cp-field">
              <label htmlFor="c-byu">BYU Student ID <span className="cp-muted">(optional)</span></label>
              <input id="c-byu" name="byuId" value={formData.byuId} onChange={handleChange} inputMode="numeric" />
            </div>
            <div className="cp-field">
              <label htmlFor="c-topic">Topic</label>
              <select id="c-topic" name="subject" value={formData.subject} onChange={handleChange}>
                {TOPICS.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
              </select>
            </div>
            </div>
            <div className="cp-field">
              <label htmlFor="c-message">Message</label>
              <textarea id="c-message" name="message" rows={4} value={formData.message} onChange={handleChange} required maxLength={1500}
                placeholder="Include your request reference if you have one." />
              <small>We reply to your email; your Pathway email is best. {formData.message.length} / 1500</small>
            </div>

            <label className="cp-check-line">
              <input type="checkbox" name="urgent" checked={formData.urgent} onChange={handleChange} />
              <span>My fee deadline is within 24 hours</span>
            </label>

            <button type="submit" className="cp-btn cp-btn--primary cp-btn--lg cp-btn--block" disabled={loading}>
              {loading ? <><span className="cp-spinner" /> Sending…</> : 'Send message'}
            </button>
          </form>
        )}
      </section>
    </div>
  );
}

export default Contact;
