import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../utils/AuthContext';
import { COMPANY, SERVICE, SUPPORT } from '../utils/siteInfo';
import IndependenceNotice from '../components/IndependenceNotice';
import PhoneDemo from '../components/PhoneDemo';
import { COUNTRIES, formatMoney } from '../utils/countries';
import '../styles/home.css';
import Media from '../components/Media';
import { detectCountry } from '../utils/detectCountry';

const CALC_CURRENCIES = [
  { code: 'GHS', label: 'Ghana', name: 'cedis', fallback: SERVICE.fallbackGhsRate },
  { code: 'NGN', label: COUNTRIES.NG.comingSoon ? 'Nigeria (soon)' : 'Nigeria', name: 'naira', fallback: SERVICE.fallbackNgnRate, comingSoon: COUNTRIES.NG.comingSoon }
];

function CheckIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}

function FeeCalculator() {
  const [usd, setUsd] = useState('50');
  const [currencyCode, setCurrencyCode] = useState('GHS');
  const picked = useRef(false);
  const [liveRates, setLiveRates] = useState(null);

  useEffect(() => {
    fetch('https://open.er-api.com/v6/latest/USD')
      .then((res) => res.json())
      .then((data) => { if (data?.rates) setLiveRates(data.rates); })
      .catch(() => {});
    // Start on the visitor's own currency, unless they already picked one
    detectCountry().then((code) => { if (code && !picked.current) setCurrencyCode(COUNTRIES[code].currency); });
  }, []);

  const currency = CALC_CURRENCIES.find((c) => c.code === currencyCode);
  const isLive = Boolean(liveRates?.[currency.code]);
  const rate = isLive ? liveRates[currency.code] : currency.fallback;
  const amount = Math.max(0, parseFloat(usd) || 0);
  const tuition = amount * rate;
  const fee = tuition * (SERVICE.feePercent / 100);

  return (
    <section className="hm-calc" aria-labelledby="calc-title">
      <h2 id="calc-title" className="hm-calc__title">See your full cost</h2>

      <div role="group" aria-label="Country you pay from" className="hm-seg">
        {CALC_CURRENCIES.map((c) => (
          <button key={c.code} type="button" aria-pressed={currencyCode === c.code} onClick={() => { picked.current = true; setCurrencyCode(c.code); }}>
            {c.label}
          </button>
        ))}
      </div>

      <div className="cp-field">
        <label htmlFor="calc-usd">Amount due in US dollars</label>
        <input id="calc-usd" type="number" inputMode="decimal" min="1" step="0.01" className="cp-bigmoney" value={usd} onChange={(e) => setUsd(e.target.value)} />
      </div>

      <dl className="cp-rows cp-rows--tint">
        <div><dt>School fee</dt><dd>{formatMoney(tuition, currency.code)}</dd></div>
        <div><dt>Service fee ({SERVICE.feePercent}%)</dt><dd>{formatMoney(fee, currency.code)}</dd></div>
        <div className="cp-rows__total"><dt>You pay</dt><dd>{formatMoney(tuition + fee, currency.code)}</dd></div>
      </dl>

      {currency.comingSoon ? (
        <div className="cp-note" role="status">Payments from {COUNTRIES.NG.name} are coming soon. This is an estimate only.</div>
      ) : (
        <Link to="/request" className="cp-btn cp-btn--primary cp-btn--lg cp-btn--block">Pay this amount</Link>
      )}
      <p className="cp-small cp-muted">
        {isLive ? 'Live rate' : 'Example rate'}: <span className="cp-num">1 USD = {formatMoney(rate, currency.code)}</span>.{currency.comingSoon ? '' : ' Your rate is fixed when you submit the request.'}
      </p>
    </section>
  );
}

const QUICK_FAQ = [
  {
    q: 'Why do I need this instead of my bank card?',
    a: 'Many Ghanaian and Nigerian debit cards are declined on the BYU-Pathway payment portal because of foreign-currency limits. A Knektpay card is a USD card, so it is charged in dollars like an international card.'
  },
  {
    q: 'How long until I get my card?',
    a: `Usually ${SERVICE.processingTime} after your payment is confirmed, during support hours (${SUPPORT.hours}).`
  },
  {
    q: 'What happens if my card expires before I use it?',
    a: `Cards are valid for ${SERVICE.cardValidity} after they are issued. If yours expires before you pay, contact support on WhatsApp straight away with your request reference.`
  },
  {
    q: 'Who can use Knektpay?',
    a: 'Students in Ghana with a BYU Student ID and an active @byupathway.edu email address. You pay by Mobile Money. Payments from Nigeria are coming soon.'
  }
];

const STEPS = [
  { title: 'Create your account', text: 'Sign up with your BYU Student ID and your @byupathway.edu email, then confirm the email we send you.' },
  { title: 'Request a card', text: 'Enter the exact USD amount from your BYU-Pathway payment page. You see the total in cedis before paying.' },
  { title: 'Pay in cedis', text: `Approve the Hubtel Mobile Money prompt on your phone (${SERVICE.networks.join(', ')}). Payments from Nigeria are coming soon.` },
  { title: 'Use your card', text: 'The card number, expiry and CVV appear in your dashboard and Pathway email. Use it on the payment portal right away.' }
];

function StickyCta({ user, heroRef }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const hero = heroRef.current;
      if (!hero) return;
      const pastHero = hero.getBoundingClientRect().bottom < 0;
      const nearEnd = window.innerHeight + window.scrollY > document.documentElement.scrollHeight - 420;
      setShow(pastHero && !nearEnd);
    };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(update); };
    window.addEventListener('scroll', onScroll, { passive: true });
    update();
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [heroRef]);

  return (
    <div className={`sticky-cta ${show ? 'is-shown' : ''}`} aria-hidden={!show}>
      {user ? (
        <Link to="/request" className="cp-btn cp-btn--primary cp-btn--block cp-btn--lg" tabIndex={show ? 0 : -1}>Request a card</Link>
      ) : (
        <>
          <Link to="/register" className="cp-btn cp-btn--primary cp-btn--lg" tabIndex={show ? 0 : -1}>Create account</Link>
          <Link to="/login" className="cp-btn cp-btn--secondary cp-btn--lg" tabIndex={show ? 0 : -1}>Sign in</Link>
        </>
      )}
    </div>
  );
}

// Set to a file in public/videos (for example '/videos/hero.mp4') to play it in place of the top photo
const HERO_VIDEO = null;

function Home() {
  const { user } = useAuth();
  const heroRef = useRef(null);

  return (
    <div className="home hm">
      <section className="hm-hero" ref={heroRef}>
        <div className="hm-hero__media">
          <Media image="/images/story-hero.webp" video={HERO_VIDEO} alt="A student at a desk smiling at her phone, a laptop and an orange mug beside her" />
        </div>
        <div className="cp-container">
          <div className="hm-hero__copy">
            <h1>School fees in dollars. <span className="hm-grad">Paid in cedis.</span></h1>
            <p className="cp-flow__lead">
              Pay your BYU-Pathway fees with Mobile Money and get a one-time USD card for the exact amount you owe. Available in Ghana now, and coming soon to Nigeria.
            </p>
            <div className="hm-hero__cta">
              {user ? (
                <>
                  <Link to="/request" className="cp-btn cp-btn--primary cp-btn--lg">Request a card</Link>
                  <Link to="/dashboard" className="cp-btn cp-btn--secondary cp-btn--lg">Go to dashboard</Link>
                </>
              ) : (
                <>
                  <Link to="/register" className="cp-btn cp-btn--primary cp-btn--lg">Create an account</Link>
                  <Link to="/login" className="cp-btn cp-btn--secondary cp-btn--lg">Sign in</Link>
                </>
              )}
            </div>
          </div>
        </div>
      </section>

      <div className="hm-band">
        <div className="cp-container">
          <dl className="hm-stats">
            <div><dt>Service fee</dt><dd>{SERVICE.feePercent}%</dd></div>
            <div><dt>Card ready in</dt><dd>{SERVICE.processingTime}</dd></div>
            <div><dt>Card works for</dt><dd>{SERVICE.cardValidity}</dd></div>
          </dl>
        </div>
      </div>

      <section className="hm-problem" aria-labelledby="problem-title">
        <div className="hm-problem__media">
          <img src="/images/story-problem.webp" width="1672" height="941" loading="lazy" alt="A student working late at his desk, worried, with a calculator and notebook" />
        </div>
        <div className="cp-container">
          <div className="hm-problem__copy">
            <h2 id="problem-title" className="hm-h2">The fee is due, and your card says no.</h2>
            <p>Many Ghanaian and Nigerian debit cards are declined on the BYU-Pathway payment portal because of foreign-currency limits.</p>
            <p>So an evening that should go to coursework goes to finding someone who can pay in dollars for you.</p>
          </div>
        </div>
      </section>

      <section className="cp-section hm-solution" aria-labelledby="solution-title">
        <div className="cp-container hm-solution__grid">
          <div className="hm-split__text">
            <h2 id="solution-title" className="hm-h2">Pay in cedis. Your school gets dollars.</h2>
            <p className="cp-flow__lead">Knektpay takes your local payment and gives you a one-time USD card for the exact amount you owe.</p>
            <ul className="hm-list">
              <li><CheckIcon /> {SERVICE.networks.join(', ')} in Ghana</li>
              <li><CheckIcon /> Nigeria is coming soon</li>
              <li><CheckIcon /> One {SERVICE.feePercent}% service fee, shown before you pay</li>
              <li><CheckIcon /> Track your request and download a receipt</li>
            </ul>
          </div>
          <div className="hm-pair">
            <img src="/images/story-pay.webp" width="1122" height="1402" loading="lazy" alt="A student paying from her phone while an online lesson plays on her laptop" />
            <img src="/images/story-paid.webp" width="1122" height="1402" loading="lazy" alt="A phone held in two hands showing a successful payment" />
          </div>
        </div>
      </section>

      <section id="how-it-works" className="cp-section cp-section--white">
        <div className="cp-container hm-how">
          <div>
            <h2 className="hm-h2">Four steps, and you can see where you are in each one</h2>
            <ol className="hm-steps">
              {STEPS.map((step, i) => (
                <li key={step.title}>
                  <span className="hm-steps__n" aria-hidden="true">{i + 1}</span>
                  <div><h3>{step.title}</h3><p>{step.text}</p></div>
                </li>
              ))}
            </ol>
          </div>
          <div className="hm-how__demo" aria-hidden="false"><PhoneDemo /></div>
        </div>
      </section>

      <section id="fees" className="cp-section">
        <div className="cp-container hm-fees">
          <div>
          <h2 className="hm-h2">One fee, shown up front</h2>
          <p className="cp-flow__lead">You pay the tuition amount plus a {SERVICE.feePercent}% service fee. No sign-up cost and no monthly charge.</p>
          <dl className="hm-facts">
            {[
              ['Service fee', `${SERVICE.feePercent}% of the card amount, added on top and shown before you pay.`],
              ['Exchange rate', 'The market USD to GHS rate when you submit your request, fixed for that request.'],
              ['Processing time', `Usually ${SERVICE.processingTime} after your payment is confirmed (${SUPPORT.hours}).`],
              ['Card validity', `${SERVICE.cardValidity} from when the card is issued.`],
              ['Requests', 'One open request at a time. When a card is used or expires, you can request another.'],
              ['Payment methods', `Ghana: ${SERVICE.networks.join(', ')}, through Hubtel. Nigeria: coming soon.`]
            ].map(([term, desc], i) => (
              <div key={term} className={i === 0 ? 'is-feature' : undefined}><dt>{term}</dt><dd>{desc}</dd></div>
            ))}
          </dl>
          </div>
          <FeeCalculator />
        </div>
      </section>

      <section className="cp-section hm-success" aria-labelledby="success-title">
        <div className="cp-container hm-success__grid">
          <div className="hm-split__text">
            <h2 id="success-title" className="hm-h2">Keep your eyes on the finish line.</h2>
            <p className="cp-flow__lead">The fee is one step of the journey. Get it paid and give your time back to the work that earns your certificate.</p>
            <div>
              <Link to={user ? '/request' : '/register'} className="cp-btn cp-btn--accent cp-btn--lg">{user ? 'Request a card' : 'Create an account'}</Link>
            </div>
          </div>
          <img src="/images/story-success.webp" width="1672" height="941" loading="lazy" alt="A woman holding up a certificate while her family applauds behind her" />
        </div>
      </section>

      <section className="hm-ready hm-bleed">
          <div className="hm-bleed__media">
            <Media image="/images/story-group-green.webp" loading="lazy" alt="Six students talking around a table with laptops, notebooks and an orange mug, a green wall behind them" />
          </div>
          <div className="hm-bleed__text">
          <h2 className="hm-h2">Request your card when you are ready to pay</h2>
          <p>Your card works for {SERVICE.cardValidity} after it is issued. Have these ready first:</p>
          <ul className="hm-list">
            <li><CheckIcon /> Your BYU Student ID</li>
            <li><CheckIcon /> Access to your @byupathway.edu email</li>
            <li><CheckIcon /> The exact dollar amount you owe</li>
            <li><CheckIcon /> Enough money for the full local total</li>
          </ul>
          <p className="cp-muted">Requests are handled {SUPPORT.hours}.</p>
          </div>
      </section>

      <section id="about" className="cp-section cp-section--white" aria-labelledby="about-title">
        <div className="cp-container hm-about__grid">
          <div>
            <h2 id="about-title" className="hm-h2">Who runs Knektpay</h2>
            <p className="cp-flow__lead">A real company you can reach, separate from your school.</p>
            <ul className="hm-about__facts">
              <li><span><strong>Founder:</strong> {COMPANY.founder}</span></li>
              <li><span><strong>Company:</strong> {COMPANY.name}, {COMPANY.registration}</span></li>
              <li><span><strong>Email:</strong> <a href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a></span></li>
            </ul>
            <Link to="/about" className="cp-btn cp-btn--secondary">More about us</Link>
          </div>
          <IndependenceNotice showLink={false} />
        </div>
      </section>

      <section id="questions" className="hm-faq hm-bleed">
          <div className="hm-bleed__text">
          <h2 className="hm-h2">Before you pay</h2>
          {QUICK_FAQ.map((item, i) => (
            <details key={item.q} className="cp-fold" open={i === 0}>
              <summary>{item.q}</summary>
              <div className="cp-fold__body"><p>{item.a}</p></div>
            </details>
          ))}
          <p className="cp-muted" style={{ marginTop: 16 }}>
            More answers on the <Link to="/faq">FAQ page</Link>, or message us on{' '}
            <a href={SUPPORT.whatsappUrl} target="_blank" rel="noopener noreferrer">WhatsApp</a>.
          </p>
          </div>
          <div className="hm-bleed__media hm-bleed__media--ready">
            <Media image="/images/story-ready.webp" loading="lazy" alt="A student smiling at her phone at a table with her notebook and laptop" />
          </div>
      </section>

      <section className="closing">
        <div className="cp-container closing__inner">
          <h2 className="cp-h2">Ready when your fees are due.</h2>
          <p>Create your account now, then request a card on the day you pay.</p>
          <div className="hm-hero__cta" style={{ justifyContent: 'center' }}>
            {user ? (
              <Link to="/request" className="cp-btn cp-btn--accent cp-btn--lg">Request a card</Link>
            ) : (
              <>
                <Link to="/register" className="cp-btn cp-btn--accent cp-btn--lg">Create an account</Link>
                <a href={SUPPORT.whatsappUrl} target="_blank" rel="noopener noreferrer" className="cp-btn cp-btn--outline-light cp-btn--lg">Ask on WhatsApp</a>
              </>
            )}
          </div>
        </div>
      </section>

      <StickyCta user={user} heroRef={heroRef} />
    </div>
  );
}

export default Home;
