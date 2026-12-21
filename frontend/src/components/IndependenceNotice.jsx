import { Link } from 'react-router-dom';
import { COMPANY } from '../utils/siteInfo';
import '../styles/about.css';

// The independence statement, in one place so every page says the same thing.
// variant="box": the full statement. variant="inline": one line with a link to the About page.
export default function IndependenceNotice({ variant = 'box', showLink = true }) {
  if (variant === 'inline') {
    return (
      <p className="kp-indep kp-indep--inline">
        <ShieldIcon />
        <span>
          Knektpay is independent and not affiliated with BYU-Pathway Worldwide or Brigham Young University.
          {showLink && <> <Link to="/about">Who runs Knektpay</Link></>}
        </span>
      </p>
    );
  }

  return (
    <aside className="kp-indep" aria-labelledby="kp-indep-title">
      <div className="kp-indep__head">
        <ShieldIcon />
        <h2 id="kp-indep-title">An independent service</h2>
      </div>
      <p>
        Knektpay is run by {COMPANY.name}. It is <strong>not part of, affiliated with, endorsed by or sponsored by
        BYU-Pathway Worldwide or Brigham Young University</strong>. We name BYU-Pathway only to describe the fees we help you pay.
      </p>
      <p>
        For your enrollment, the fees you owe or your student account, contact BYU-Pathway directly.
        We will never ask for your BYU-Pathway password.
      </p>
      {showLink && <Link to="/about" className="kp-indep__link">Who runs Knektpay</Link>}
    </aside>
  );
}

function ShieldIcon() {
  return (
    <svg className="kp-indep__icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3l7 3v5c0 4.5-3 8.3-7 10-4-1.7-7-5.5-7-10V6l7-3z" />
      <path d="M9 12l2 2 4-4" />
    </svg>
  );
}
