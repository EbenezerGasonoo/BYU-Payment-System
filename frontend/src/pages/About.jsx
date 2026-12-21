import { Link } from 'react-router-dom';
import IndependenceNotice from '../components/IndependenceNotice';
import { COMPANY, SERVICE, SUPPORT } from '../utils/siteInfo';
import '../styles/about.css';

const initials = (name) => name.split(' ').map((w) => w[0]).slice(0, 2).join('');

function About() {
  return (
    <div className="cp-flow cp-flow--wide kp-about">
      <div>
        <h1>About Knektpay</h1>
        <p className="cp-flow__lead" style={{ marginTop: 8 }}>
          Knektpay helps BYU-Pathway students in Ghana and Nigeria pay their fees in dollars, using cedis or naira.
        </p>
      </div>

      <section aria-labelledby="who-title">
        <h2 id="who-title" className="cp-h3">Who runs it</h2>
        <ul className="kp-about__people">
          <li>
            <span className="kp-about__avatar" aria-hidden="true">{initials(COMPANY.founder)}</span>
            <span>
              <strong>{COMPANY.founder}</strong>
              <span className="cp-small cp-muted">{COMPANY.founderRole}</span>
            </span>
          </li>
          <li>
            <span className="kp-about__avatar kp-about__avatar--co" aria-hidden="true">ENT</span>
            <span>
              <strong>{COMPANY.name}</strong>
              <span className="cp-small cp-muted">Operates Knektpay. {COMPANY.registration[0].toUpperCase() + COMPANY.registration.slice(1)}.</span>
            </span>
          </li>
        </ul>
      </section>

      <IndependenceNotice showLink={false} />

      <section aria-labelledby="what-title" className="kp-about__split">
        <div>
          <h2 id="what-title" className="cp-h3">What we do</h2>
          <ul className="kp-about__list">
            <li>Take your payment in cedis by Mobile Money through Hubtel, or in naira through Paystack.</li>
            <li>Give you a one-time USD card for the exact amount, plus a {SERVICE.feePercent}% service fee shown before you pay.</li>
            <li>You enter that card on the BYU-Pathway payment page yourself.</li>
          </ul>
        </div>
        <div>
          <h2 className="cp-h3">What we don&apos;t do</h2>
          <ul className="kp-about__list kp-about__list--no">
            <li>We can&apos;t see or change your BYU-Pathway account, fees, enrollment or grades.</li>
            <li>We never ask for your BYU-Pathway password.</li>
            <li>We don&apos;t pay BYU-Pathway on your behalf.</li>
          </ul>
        </div>
      </section>

      <section aria-labelledby="contact-title">
        <h2 id="contact-title" className="cp-h3" style={{ marginBottom: 10 }}>Contact us</h2>
        <ul className="cp-hist">
          <li><a className="cp-hist__row" href={`mailto:${COMPANY.email}`}><span><strong>Email</strong><span className="cp-small cp-muted" style={{ display: 'block' }}>Receipts or longer questions</span></span><span>{COMPANY.email}</span></a></li>
          <li><a className="cp-hist__row" href={SUPPORT.phoneUrl}><span><strong>Phone</strong><span className="cp-small cp-muted" style={{ display: 'block' }}>{SUPPORT.hours}</span></span><span className="cp-num">{SUPPORT.whatsappDisplay}</span></a></li>
          <li><a className="cp-hist__row" href={SUPPORT.whatsappUrl} target="_blank" rel="noopener noreferrer"><span><strong>WhatsApp</strong><span className="cp-small cp-muted" style={{ display: 'block' }}>Fastest for card and payment questions</span></span><span className="cp-num">{SUPPORT.whatsappDisplay}</span></a></li>
        </ul>
        <p className="cp-small cp-muted" style={{ marginTop: 12 }}>Or send a message from the <Link to="/contact">Contact page</Link>.</p>
      </section>
    </div>
  );
}

export default About;
