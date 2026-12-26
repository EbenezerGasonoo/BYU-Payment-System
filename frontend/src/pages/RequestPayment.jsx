import { useState, useEffect, useRef } from 'react';
import { studentAPI } from '../api/api';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import HubtelPayment from '../components/HubtelPayment';
import PaystackPayment from '../components/PaystackPayment';
import IndependenceNotice from '../components/IndependenceNotice';
import { getCountry, formatMoney } from '../utils/countries';
import { matchStudentCountry } from '../utils/detectCountry';

function RequestPayment() {
  const [formData, setFormData] = useState({
    byuId: '',
    amount: ''
  });
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState({ type: '', text: '' });
  const [requestToken, setRequestToken] = useState('');
  const [showTerms, setShowTerms] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [country, setCountry] = useState(getCountry('GH'));
  const [exchangeRate, setExchangeRate] = useState(country.fallbackRate);
  const [rateLastUpdated, setRateLastUpdated] = useState(null);
  const [fetchingRate, setFetchingRate] = useState(false);
  const [showPayment, setShowPayment] = useState(false);
  const [paymentData, setPaymentData] = useState(null);
  const CHARGE_FEE_PERCENT = 5; // 5% chargeback fee
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const paymentVerifiedRef = useRef(false);

  useEffect(() => {
    // Pre-fill BYU ID if user has registered
    const savedByuId = localStorage.getItem('userByuId');
    if (savedByuId) {
      setFormData(prev => ({ ...prev, byuId: savedByuId }));
    }

    // The student's country decides the currency and how they pay
    let studentCountry = getCountry('GH');
    const loadCountry = savedByuId
      ? studentAPI.getDashboard(savedByuId)
        .then(async (res) => {
          const student = res.data?.student;
          const switched = await matchStudentCountry(student, res.data?.cardRequests);
          studentCountry = getCountry((switched || student)?.countryCode);
          if (switched) {
            setMessage({ type: 'info', text: `It looks like you are in ${studentCountry.name}, so you now pay in ${studentCountry.currencyName}. You can change this on your dashboard.` });
          }
        })
        .catch(() => {})
      : Promise.resolve();
    loadCountry.then(() => {
      setCountry(studentCountry);
      setExchangeRate(studentCountry.fallbackRate);
      fetchExchangeRate(studentCountry.currency);
    });
  }, []);

  // Paystack sends the student back to /request?gateway=paystack&reference=...
  useEffect(() => {
    const reference = searchParams.get('reference') || searchParams.get('trxref');
    if (searchParams.get('gateway') !== 'paystack' || !reference) return;
    setSearchParams({}, { replace: true });

    setLoading(true);
    setMessage({ type: 'info', text: 'Confirming your payment with Paystack…' });
    studentAPI.verifyPaystack(reference)
      .then((res) => {
        setRequestToken(res.data?.requestToken || '');
        localStorage.setItem('hasRequestedCard', 'true');
        setMessage({
          type: 'success',
          text: `${res.message || 'Payment verified.'} You can follow your request on the dashboard.`
        });
        // Follow the request on its own page
        if (res.data?.requestToken) navigate(`/track/${res.data.requestToken}`, { replace: true });
      })
      .catch((error) => {
        setMessage({
          type: 'error',
          text: error.response?.data?.message || 'We could not confirm your Paystack payment yet. If you paid, check your dashboard or contact support with your reference.'
        });
      })
      .finally(() => setLoading(false));
  }, [searchParams, setSearchParams, navigate]);

  const fetchExchangeRate = async (currency = country.currency) => {
    setFetchingRate(true);
    try {
      // Same rate source the server prices requests with
      const data = await studentAPI.getRates();
      if (data?.rates?.[currency]) {
        setExchangeRate(data.rates[currency]);
        setRateLastUpdated(new Date());
      }
    } catch (error) {
      console.error('Failed to fetch exchange rate, using default:', error);
      setMessage({ type: 'error', text: 'Could not fetch live exchange rate. Using fallback rate.' });
      setTimeout(() => setMessage({ type: '', text: '' }), 3000);
    } finally {
      setFetchingRate(false);
    }
  };

  const handleChange = (e) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (country.comingSoon) return;

    // Check if terms are accepted
    if (!termsAccepted) {
      setMessage({ type: 'error', text: 'Please read and accept the Terms and Agreement before submitting.' });
      setShowTerms(true);
      return;
    }

    setLoading(true);
    setMessage({ type: '', text: '' });

    try {
      const amount = parseFloat(formData.amount);

      // Create the card request; the server prices it in the student's currency
      const requestResponse = await studentAPI.requestCard({
        byuId: formData.byuId,
        amount,
        paymentMethod: 'pending' // Will be updated when payment method is selected
      });

      // Show the payment modal with the server-computed amounts (the server decides what is charged)
      const quote = requestResponse.data;
      setPaymentData({
        amount: quote.amount ?? amount,
        currency: quote.currency || 'GHS',
        subtotalLocal: quote.subtotalLocal ?? quote.amountInGHS,
        amountLocal: quote.amountLocal ?? quote.totalPaidGHS,
        amountInGHS: quote.amountInGHS,
        totalPaidGHS: quote.totalPaidGHS,
        exchangeRate: quote.exchangeRate,
        byuId: formData.byuId,
        paymentReference: requestResponse.data.paymentReference,
        requestToken: requestResponse.data.requestToken,
        studentName: localStorage.getItem('userName') || 'Student',
        studentEmail: localStorage.getItem('userEmail') || ''
      });
      setShowPayment(true);
      setLoading(false);
    } catch (error) {
      setMessage({
        type: 'error',
        text: error.response?.data?.message || 'Failed to create payment request'
      });
      setLoading(false);
    }
  };

  const handlePaymentSuccess = async (paymentReference, paymentMethod) => {
    setShowPayment(false);
    setLoading(true);
    setMessage({ type: '', text: '' });
    paymentVerifiedRef.current = false;

    try {
      // For manual payments, skip automatic verification (admin will verify manually)
      if (paymentMethod === 'momo-manual') {
        setMessage({
          type: 'success',
          text: 'Payment confirmation received! Your request has been submitted. Admin will verify your payment and assign your card within 24 hours. Please check your dashboard for updates.'
        });
        setRequestToken(paymentData.requestToken);
        localStorage.setItem('hasRequestedCard', 'true');

        // Follow the request on its own page
        setTimeout(() => navigate(`/track/${paymentData.requestToken}`), 2500);

        setFormData({ byuId: formData.byuId, amount: '' });
        setTermsAccepted(false);
      } else {
        // For Hubtel/automated payments, verify as before
        // Start polling for payment status
        setMessage({
          type: 'info',
          text: 'Payment initiated! Waiting for confirmation... Please check your phone to approve the transaction.'
        });

        // Poll every 5 seconds
        const pollInterval = setInterval(async () => {
          try {
            const statusResponse = await studentAPI.checkPaymentStatus(paymentReference);

            if (statusResponse.success && statusResponse.status === 'paid') {
              clearInterval(pollInterval);
              paymentVerifiedRef.current = true;

              setMessage({ type: 'success', text: 'Payment verified successfully!' });
              setRequestToken(statusResponse.data.requestToken);
              localStorage.setItem('hasRequestedCard', 'true');

              // Follow the request on its own page
              setTimeout(() => navigate(`/track/${statusResponse.data.requestToken}`), 1200);

              setFormData({ byuId: formData.byuId, amount: '' });
              setTermsAccepted(false);
            }
          } catch (error) {
            console.error('Polling error:', error);
          }
        }, 5000);

        // Stop polling after 2 minutes (120000 ms)
        setTimeout(() => {
          clearInterval(pollInterval);
          if (!paymentVerifiedRef.current) {
            setMessage({
              type: 'warning',
              text: 'Payment verification timed out. If you have paid, please contact support or check your dashboard later.'
            });
            setLoading(false);
          }
        }, 120000);
      }
    } catch (error) {
      setMessage({
        type: 'error',
        text: error.response?.data?.message || 'Payment verification failed. Please contact admin with your payment reference.'
      });
    } finally {
      setLoading(false);
    }
  };

  const handlePaymentCancel = () => {
    setShowPayment(false);
    setPaymentData(null);
  };

  const amountValue = parseFloat(formData.amount) || 0;
  const estimateLocal = amountValue * exchangeRate;
  const estimateFee = estimateLocal * (CHARGE_FEE_PERCENT / 100);
  const studentName = localStorage.getItem('userName') || '';

  const payTotal = paymentData
    ? formatMoney(paymentData.amountLocal ?? paymentData.totalPaidGHS, paymentData.currency || 'GHS')
    : '';
  const estimateTotal = formatMoney(estimateLocal + estimateFee, country.currency);

  return (
    <>
      <div className="cp-flow">
        {message.text && (
          <div className={`cp-alert cp-alert--${message.type === 'error' ? 'error' : message.type === 'success' ? 'success' : message.type === 'warning' ? 'warning' : 'info'}`} role="status">
            {message.text}
            {requestToken && (
              <div style={{ marginTop: 8 }}>
                <Link to={`/track/${requestToken}`}>Follow your request</Link>
                {' · '}Reference: <span className="cp-num">{requestToken}</span>
              </div>
            )}
          </div>
        )}

        {country.comingSoon && !(showPayment && paymentData) ? (
          <>
            <h1>Payments from {country.name} are coming soon</h1>
            <p className="cp-flow__lead">
              You cannot request a card in {country.currencyName} yet. Your account is ready for when payments open.
            </p>
            <Link to="/contact" className="cp-btn cp-btn--secondary cp-btn--lg cp-btn--block">Contact support</Link>
          </>
        ) : !(showPayment && paymentData) ? (
          <>
            <h1>How much do you owe?</h1>
            <form onSubmit={handleSubmit} className="cp-flow__form">
              <div className="cp-field">
                <label htmlFor="amount">Amount in US dollars</label>
                <input
                  type="number"
                  id="amount"
                  name="amount"
                  className="cp-bigmoney"
                  inputMode="decimal"
                  value={formData.amount}
                  onChange={handleChange}
                  required
                  min="1"
                  step="0.01"
                  placeholder="0.00"
                  autoFocus
                />
                <small>Use the exact amount on your BYU-Pathway payment page.</small>
              </div>

              <dl className="cp-rows cp-rows--tint">
                <div><dt>School fee</dt><dd>{formatMoney(estimateLocal, country.currency)}</dd></div>
                <div><dt>Service fee ({CHARGE_FEE_PERCENT}%)</dt><dd>{formatMoney(estimateFee, country.currency)}</dd></div>
                <div className="cp-rows__total"><dt>You pay</dt><dd>{estimateTotal}</dd></div>
              </dl>
              <p className="cp-small cp-muted">
                {rateLastUpdated ? 'Live rate' : 'Estimated rate'}: <span className="cp-num">1 USD = {exchangeRate.toFixed(2)} {country.currency}</span>.
                {' '}Your final rate is fixed when you continue.{' '}
                <button type="button" className="cp-linkbtn" onClick={() => fetchExchangeRate()} disabled={fetchingRate}>
                  {fetchingRate ? 'Updating…' : 'Refresh rate'}
                </button>
              </p>

              <div className="cp-note">
                Your card works for 4 to 6 hours after it is issued. Have your payment page ready.
                You must confirm your Pathway email before requesting a card.
              </div>

              <label className="cp-check-line">
                <input type="checkbox" checked={termsAccepted} onChange={(e) => setTermsAccepted(e.target.checked)} />
                <span>
                  I accept the{' '}
                  <button type="button" className="cp-linkbtn" onClick={() => setShowTerms(true)}>terms of use</button>
                </span>
              </label>

              <button type="submit" className="cp-btn cp-btn--primary cp-btn--lg cp-btn--block" disabled={loading || !termsAccepted}>
                {loading ? <><span className="cp-spinner" /> Preparing…</> : 'Choose how to pay'}
              </button>
              <IndependenceNotice variant="inline" />
            </form>
          </>
        ) : (
          <>
            <button type="button" className="cp-btn cp-btn--ghost" style={{ alignSelf: 'flex-start' }} onClick={handlePaymentCancel}>Back</button>
            <h1>Pay {payTotal}</h1>
            {paymentData.currency === 'NGN' ? (
              <PaystackPayment inline paymentData={paymentData} onCancel={handlePaymentCancel} />
            ) : (
              <HubtelPayment inline paymentData={paymentData} onSuccess={handlePaymentSuccess} onCancel={handlePaymentCancel} />
            )}
            <p className="cp-small cp-muted">Approve prompts with your Mobile Money PIN on your phone. Never type your PIN into Knektpay.</p>
          </>
        )}
      </div>

      {/* Terms of use */}
      {showTerms && (
        <div className="cp-modal" role="dialog" aria-modal="true" aria-labelledby="terms-title" onClick={() => setShowTerms(false)}>
          <div className="cp-modal__panel cp-card" onClick={(e) => e.stopPropagation()}>
            <div className="cp-card__body">
              <h2 id="terms-title" className="cp-h2">Terms of use</h2>
              <ol className="cp-terms">
                <li>
                  <h3 className="cp-h3">Payment purpose</h3>
                  <p>The card is only for payment on the BYU-Pathway payment page. It must not be used for anything else.</p>
                </li>
                <li>
                  <h3 className="cp-h3">Currency and exchange rate</h3>
                  <p>You enter the amount in US dollars. The amount you pay in {country.code === 'NG' ? 'Nigerian naira' : 'Ghana cedis'} is calculated from the live exchange rate when you submit your request, and that rate applies even if the market moves afterwards.</p>
                </li>
                <li>
                  <h3 className="cp-h3">Service fee</h3>
                  <p>A {CHARGE_FEE_PERCENT}% fee is added to cover transaction and processing costs. It is included in the total you pay.</p>
                </li>
                <li>
                  <h3 className="cp-h3">Remaining balances</h3>
                  <p>If any balance is left on the card after payment, raise a support request so it can be processed and returned to you.</p>
                </li>
                <li>
                  <h3 className="cp-h3">Proper use</h3>
                  <p>Abuse or fraudulent activity leads to immediate account suspension and may lead to legal action.</p>
                </li>
                <li>
                  <h3 className="cp-h3">Card expiry</h3>
                  <p>Cards expire 4 to 6 hours after they are issued. Complete your payment promptly.</p>
                </li>
              </ol>
            </div>
            <div className="cp-card__foot" style={{ display: 'flex', gap: 12, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
              <button type="button" className="cp-btn cp-btn--secondary" onClick={() => setShowTerms(false)}>Close</button>
              <button
                type="button"
                className="cp-btn cp-btn--primary"
                onClick={() => {
                  setTermsAccepted(true);
                  setShowTerms(false);
                }}
              >
                I accept
              </button>
            </div>
          </div>
        </div>
      )}


    </>
  );
}

export default RequestPayment;
