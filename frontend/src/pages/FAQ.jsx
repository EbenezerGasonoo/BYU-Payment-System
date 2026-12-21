import { Link } from 'react-router-dom';
import { SERVICE, SUPPORT } from '../utils/siteInfo';

const GROUPS = [
  {
    title: 'Getting started',
    items: [
      {
        q: 'Who can use Knektpay?',
        a: [
          'BYU-Pathway students in Ghana or Nigeria with a BYU Student ID and an active @byupathway.edu email address.',
          `In Ghana you pay in cedis by Mobile Money. In Nigeria you pay in naira through Paystack by ${SERVICE.nigeriaMethods.join(', ')}. More countries are coming.`
        ]
      },
      {
        q: 'How do I create an account?',
        a: [
          'Go to Create account and enter your name, country, BYU Student ID, phone number, Pathway email and a password.',
          'We email a confirmation link to your Pathway address. You need to confirm it before you can request a card.'
        ]
      },
      {
        q: 'I had an account before passwords were added. How do I sign in?',
        a: [
          'Use Forgot password with your BYU Student ID or Pathway email. We email you a 6-digit code, and you can then choose a password.'
        ]
      },
      {
        q: 'Does it cost anything to sign up?',
        a: ['No. You only pay when you request a card: the card amount plus the service fee.']
      }
    ]
  },
  {
    title: 'Paying and fees',
    items: [
      {
        q: 'How much does it cost?',
        a: [
          `A ${SERVICE.feePercent}% service fee on top of the card amount. For a $150 card, you pay the cedi or naira value of $150 plus ${SERVICE.feePercent}%.`,
          'The total in your currency is shown before you pay. There are no other charges.'
        ]
      },
      {
        q: 'Which exchange rate do you use?',
        a: ['The market USD to GHS (Ghana) or USD to NGN (Nigeria) rate at the moment you submit your request. The amount is then fixed for that request.']
      },
      {
        q: 'How can I pay?',
        a: [
          `In Ghana: ${SERVICE.networks.join(', ')}. Payments go through Hubtel, and you approve the prompt on your phone.`,
          `In Nigeria: ${SERVICE.nigeriaMethods.join(', ')} through Paystack. You pay on the Paystack page and are brought back to Knektpay.`
        ]
      },
      {
        q: 'What amount should I request?',
        a: ['The exact amount shown in USD on your BYU-Pathway payment page. The card is loaded with that amount only.']
      }
    ]
  },
  {
    title: 'Your card',
    items: [
      {
        q: 'How long does it take to get my card?',
        a: [
          `Usually ${SERVICE.processingTime} after your payment is confirmed, during support hours (${SUPPORT.hours}).`,
          'You can follow the status in your dashboard.'
        ]
      },
      {
        q: 'Where do I find the card details?',
        a: ['In your dashboard after you sign in, and in an email to your Pathway address. You get the card number, expiry date and CVV.']
      },
      {
        q: 'How long is the card valid?',
        a: [
          `${SERVICE.cardValidity} after it is issued. This protects the balance from being used by anyone else.`,
          'Request your card when you are ready to pay, with your BYU-Pathway payment page open.'
        ]
      },
      {
        q: 'My card expired before I used it. What now?',
        a: [
          `Message support on WhatsApp (${SUPPORT.whatsappDisplay}) straight away with your request reference from the dashboard.`
        ]
      },
      {
        q: 'Can I have more than one card at a time?',
        a: ['No. You can have one open request at a time. Once a card is used or expires, you can request another.']
      }
    ]
  },
  {
    title: 'Account and problems',
    items: [
      {
        q: 'I did not get an email from Knektpay.',
        a: [
          'Check the spam or junk folder of your Pathway inbox. Card details are also shown in your dashboard.',
          'If you still cannot find it, contact support.'
        ]
      },
      {
        q: 'How do I change my email or phone number?',
        a: ['Contact support from the Contact page. We confirm your identity before changing account details.']
      },
      {
        q: 'Is Knektpay part of BYU-Pathway?',
        a: [
          'No. Knektpay is an independent payment service operated by Encryption Nonce Technology, a registered company in Ghana. It helps students in Ghana and Nigeria pay BYU-Pathway fees. It is not affiliated with, endorsed by or sponsored by BYU-Pathway Worldwide or Brigham Young University.',
          'See the About page for who runs Knektpay and how to reach us.'
        ]
      }
    ]
  }
];

const slug = (t) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

function FAQ() {
  return (
    <div className="cp-flow cp-flow--wide">
      <div>
        <h1>Frequently asked questions</h1>
        <p className="cp-flow__lead" style={{ marginTop: 8 }}>Quick answers before you pay. Tap a question to open it.</p>
      </div>

      <nav aria-label="Question groups" className="cp-chips">
        {GROUPS.map((group) => (
          <a key={group.title} href={`#${slug(group.title)}`} className="cp-chip">{group.title}</a>
        ))}
      </nav>

      {GROUPS.map((group) => (
        <section key={group.title} id={slug(group.title)} aria-labelledby={`h-${slug(group.title)}`} className="cp-faqgroup">
          <h2 id={`h-${slug(group.title)}`} className="cp-h3">{group.title}</h2>
          {group.items.map((item) => (
            <details key={item.q} className="cp-fold">
              <summary>{item.q}</summary>
              <div className="cp-fold__body">{item.a.map((para) => <p key={para}>{para}</p>)}</div>
            </details>
          ))}
        </section>
      ))}

      <section className="cp-hero-card" aria-labelledby="faq-help">
        <h2 id="faq-help" className="cp-hero-card__title">Still stuck?</h2>
        <p>WhatsApp is the fastest way to reach us. {SUPPORT.hours}.</p>
        <a className="cp-btn cp-btn--primary cp-btn--lg cp-btn--block" href={SUPPORT.whatsappUrl} target="_blank" rel="noopener noreferrer">Message us on WhatsApp</a>
        <Link className="cp-btn cp-btn--secondary cp-btn--block" to="/contact">Send a message instead</Link>
      </section>
    </div>
  );
}

export default FAQ;
