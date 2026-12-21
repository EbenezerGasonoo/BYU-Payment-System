/**
 * West Africa Multi-Gateway Payment Router & FX Exchange Rate Service
 * Supports Ghana (GHS), Nigeria (NGN), Francophone West Africa (XOF), Liberia (LRD), Sierra Leone (SLE)
 */

const axios = require('axios');

// Default fallback conversion rates to USD (1 USD = X Local Currency)
const DEFAULT_RATES = {
  GHS: 15.50,   // Ghanaian Cedi
  NGN: 1520.00, // Nigerian Naira
  XOF: 605.00,  // CFA Franc (CI, SN, BJ, TG)
  LRD: 195.00,  // Liberian Dollar
  SLE: 22.50,   // Sierra Leonean Leone
  USD: 1.00     // US Dollar
};

const COUNTRY_CONFIGS = {
  GH: { name: 'Ghana', currency: 'GHS', flag: '🇬🇭', dialCode: '+233', defaultGateway: 'hubtel' },
  NG: { name: 'Nigeria', currency: 'NGN', flag: '🇳🇬', dialCode: '+234', defaultGateway: 'paystack' },
  CI: { name: "Côte d'Ivoire", currency: 'XOF', flag: '🇨🇮', dialCode: '+225', defaultGateway: 'paystack' },
  SN: { name: 'Senegal', currency: 'XOF', flag: '🇸🇳', dialCode: '+221', defaultGateway: 'wave' },
  LR: { name: 'Liberia', currency: 'LRD', flag: '🇱🇷', dialCode: '+231', defaultGateway: 'flutterwave' },
  SL: { name: 'Sierra Leone', currency: 'SLE', flag: '🇸🇱', dialCode: '+232', defaultGateway: 'flutterwave' }
};

// Countries students can register and pay from today (pilot: Ghana and Nigeria)
const STUDENT_COUNTRIES = ['GH', 'NG'];

/**
 * Resolve a student's country to its pilot config; anything unknown or missing is Ghana,
 * which is what every account created before country selection existed used.
 */
function getStudentCountry(countryCode) {
  const code = String(countryCode || '').toUpperCase();
  const resolved = STUDENT_COUNTRIES.includes(code) ? code : 'GH';
  return { code: resolved, ...COUNTRY_CONFIGS[resolved] };
}

let cachedRates = { ...DEFAULT_RATES };
let lastFetchTime = 0;

/**
 * Fetch live exchange rates (or fallback to configured rates)
 */
// Fake Paystack approvals are only allowed when explicitly enabled (never in production)
const SIMULATION_ENABLED = process.env.PAYMENT_SIMULATION === 'true';

async function getExchangeRates() {
  const now = Date.now();
  // Cache for 30 minutes
  if (now - lastFetchTime < 30 * 60 * 1000) {
    return cachedRates;
  }

  try {
    const response = await axios.get('https://open.er-api.com/v6/latest/USD', { timeout: 4000 });
    if (response.data && response.data.rates) {
      const r = response.data.rates;
      cachedRates = {
        GHS: r.GHS || DEFAULT_RATES.GHS,
        NGN: r.NGN || DEFAULT_RATES.NGN,
        XOF: r.XOF || DEFAULT_RATES.XOF,
        LRD: r.LRD || DEFAULT_RATES.LRD,
        SLE: r.SLE || DEFAULT_RATES.SLE,
        USD: 1.0
      };
      lastFetchTime = now;
      console.log('✅ Updated West Africa FX exchange rates:', cachedRates);
    }
  } catch (err) {
    console.warn('⚠️ Could not fetch live FX rates, using standard West Africa rates:', err.message);
  }

  return cachedRates;
}

// Processing fee added on top of the card's USD amount
const CARD_FEE_PERCENT = 5;

/**
 * Calculate total local currency amount for USD virtual card request (USD + processing fee)
 */
async function calculateLocalAmount(usdAmount, currency = 'GHS', feePercentage = CARD_FEE_PERCENT) {
  const rates = await getExchangeRates();
  const rate = rates[currency.toUpperCase()] || DEFAULT_RATES[currency.toUpperCase()] || 1.0;
  
  const subtotalUsd = parseFloat(usdAmount);
  const feeUsd = subtotalUsd * (feePercentage / 100);
  const totalUsd = subtotalUsd + feeUsd;
  
  const subtotalLocal = Math.ceil(subtotalUsd * rate * 100) / 100;
  const feeLocal = Math.ceil(feeUsd * rate * 100) / 100;
  const totalLocal = Math.ceil(totalUsd * rate * 100) / 100;

  return {
    usdAmount: subtotalUsd,
    feeUsd: Math.round(feeUsd * 100) / 100,
    totalUsd: Math.round(totalUsd * 100) / 100,
    currency,
    exchangeRate: rate,
    subtotalLocal,
    feeLocal,
    totalLocal
  };
}

/**
 * Initialize Paystack Payment Transaction
 */
async function initializePaystackPayment({ email, amountLocal, currency, reference, callbackUrl }) {
  const PAYSTACK_SECRET_KEY = process.env.PAYSTACK_SECRET_KEY;
  
  if (!PAYSTACK_SECRET_KEY || PAYSTACK_SECRET_KEY.includes('YOUR_')) {
    if (!SIMULATION_ENABLED) {
      return { success: false, message: 'Paystack is not configured' };
    }
    // Sandbox / Test simulation mode: send the student straight back the way Paystack would
    const returnTo = new URL(callbackUrl || 'https://byupay.vercel.app');
    returnTo.searchParams.set('reference', reference);
    returnTo.searchParams.set('status', 'simulated');
    return {
      success: true,
      authorizationUrl: returnTo.toString(),
      reference,
      simulated: true,
      message: 'Paystack transaction initialized (Simulation mode)'
    };
  }

  try {
    // Paystack amounts are in kobo / pesewas (multiply by 100)
    const payload = {
      email,
      amount: Math.round(amountLocal * 100),
      currency: currency.toUpperCase(),
      reference,
      callback_url: callbackUrl,
      metadata: { custom_fields: [{ display_name: "Service", variable_name: "service", value: "BYU Pathway USD Virtual Card" }] }
    };

    const response = await axios.post(
      'https://api.paystack.co/transaction/initialize',
      payload,
      {
        headers: {
          Authorization: `Bearer ${PAYSTACK_SECRET_KEY}`,
          'Content-Type': 'application/json'
        }
      }
    );

    if (response.data && response.data.status) {
      return {
        success: true,
        authorizationUrl: response.data.data.authorization_url,
        accessCode: response.data.data.access_code,
        reference,
        simulated: false
      };
    }
    throw new Error(response.data.message || 'Failed to initialize Paystack payment');
  } catch (error) {
    console.error('Paystack init error:', error.response?.data || error.message);
    return {
      success: false,
      error: error.response?.data?.message || error.message
    };
  }
}

/**
 * Verify Paystack Payment Status
 */
async function verifyPaystackPayment(reference) {
  const PAYSTACK_SECRET_KEY = process.env.PAYSTACK_SECRET_KEY;

  if (!PAYSTACK_SECRET_KEY || PAYSTACK_SECRET_KEY.includes('YOUR_')) {
    // Without a key, payments can only be "verified" in explicit simulation mode;
    // otherwise any request could be marked paid for free
    if (!SIMULATION_ENABLED) {
      return { success: false, verified: false, reference };
    }
    return { success: true, verified: true, status: 'success', reference, simulated: true };
  }

  try {
    const response = await axios.get(
      `https://api.paystack.co/transaction/verify/${reference}`,
      {
        headers: { Authorization: `Bearer ${PAYSTACK_SECRET_KEY}` }
      }
    );

    if (response.data && response.data.status && response.data.data.status === 'success') {
      return {
        success: true,
        verified: true,
        status: 'success',
        amountPaid: response.data.data.amount / 100,
        currency: response.data.data.currency,
        reference
      };
    }

    return {
      success: false,
      verified: false,
      status: response.data?.data?.status || 'failed'
    };
  } catch (error) {
    // httpStatus is missing when Paystack could not be reached at all
    return { success: false, error: error.message, httpStatus: error.response?.status || null };
  }
}

module.exports = {
  CARD_FEE_PERCENT,
  COUNTRY_CONFIGS,
  STUDENT_COUNTRIES,
  getStudentCountry,
  DEFAULT_RATES,
  getExchangeRates,
  calculateLocalAmount,
  initializePaystackPayment,
  verifyPaystackPayment
};
