const axios = require('axios');

// Hubtel Online Checkout API Configuration
const HUBTEL_CLIENT_ID = process.env.HUBTEL_API_ID || process.env.HUBTEL_CLIENT_ID;
const HUBTEL_CLIENT_SECRET = process.env.HUBTEL_API_KEY || process.env.HUBTEL_CLIENT_SECRET;
const HUBTEL_CHECKOUT_URL = process.env.HUBTEL_CHECKOUT_URL || 'https://payproxyapi.hubtel.com/items/initiate';
const HUBTEL_STATUS_URL = process.env.HUBTEL_STATUS_URL || 'https://api-txnstatus.hubtel.com';
// Optional: our relay on a server whose IP Hubtel approved (see /relay). Without it, checks go straight to Hubtel.
const HUBTEL_RELAY_URL = (process.env.HUBTEL_RELAY_URL || '').trim();
const HUBTEL_RELAY_SECRET = (process.env.HUBTEL_RELAY_SECRET || '').trim();
const USE_RELAY = Boolean(HUBTEL_RELAY_URL && HUBTEL_RELAY_SECRET);
if (USE_RELAY && !HUBTEL_RELAY_URL.startsWith('https://')) throw new Error('HUBTEL_RELAY_URL must start with https://');
// The Collection (POS Sales) account number; Hubtel requires it to start a checkout and to check one
const HUBTEL_ACCOUNT_NUMBER = (process.env.HUBTEL_POS_SALES_ID || '').trim();
const HUBTEL_CALLBACK_URL = process.env.HUBTEL_CALLBACK_URL || `${process.env.BACKEND_URL || 'http://localhost:3000'}/api/student/hubtel-callback`;
const HUBTEL_RETURN_URL = process.env.HUBTEL_RETURN_URL || `${process.env.FRONTEND_URL || 'http://localhost:5173'}/request?payment=success`;

// Hubtel rejects descriptions with special characters
const cleanDescription = (text) => String(text || '')
  .normalize('NFD').replace(/[^A-Za-z0-9 .-]/g, '').replace(/\s+/g, ' ').trim() || 'Knektpay card payment';

/**
 * Initiate Hubtel Online Checkout Payment
 * @param {number} amount - Amount to charge (in GHS)
 * @param {string} paymentReference - Unique payment reference
 * @param {string} description - Payment description
 * @param {string} customerName - Customer name
 * @param {string} customerEmail - Customer email
 * @param {string} customerPhone - Customer phone number
 * @returns {Promise<Object>} Payment initiation result with checkout URL
 */
const initiatePayment = async (amount, paymentReference, description, customerName = 'Student', customerEmail = '', customerPhone = '', returnUrl = '') => {
  try {
    console.log('🚀 Initiating Hubtel Online Checkout:', {
      amount,
      paymentReference,
      description,
      customerName,
      customerEmail,
      customerPhone
    });

    if (!HUBTEL_CLIENT_ID || !HUBTEL_CLIENT_SECRET) {
      return {
        success: false,
        error: 'Hubtel credentials not configured. Please set HUBTEL_API_ID and HUBTEL_API_KEY environment variables.'
      };
    }

    if (!HUBTEL_ACCOUNT_NUMBER) {
      return {
        success: false,
        error: 'Hubtel account number not configured. Please set HUBTEL_POS_SALES_ID.'
      };
    }

    // Hubtel API expects Basic Auth with CLIENT_ID:CLIENT_SECRET
    const authToken = Buffer.from(`${HUBTEL_CLIENT_ID}:${HUBTEL_CLIENT_SECRET}`).toString('base64');

    // Hubtel Online Checkout API payload
    const requestBody = {
      totalAmount: Math.round(Number(amount) * 100) / 100,
      description: cleanDescription(description),
      callbackUrl: HUBTEL_CALLBACK_URL,
      // The caller's per-request page wins, so the student lands on their own tracking screen
      returnUrl: returnUrl || HUBTEL_RETURN_URL,
      merchantAccountNumber: HUBTEL_ACCOUNT_NUMBER,
      cancellationUrl: `${process.env.FRONTEND_URL || 'http://localhost:5173'}/request?payment=cancelled`,
      clientReference: paymentReference,
      payeeName: customerName,
      payeeEmail: customerEmail,
      payeeMobileNumber: customerPhone
    };

    console.log('📡 Using Hubtel Online Checkout API');
    console.log('📦 Request body:', { ...requestBody, callbackUrl: HUBTEL_CALLBACK_URL });

    const response = await axios.post(
      HUBTEL_CHECKOUT_URL,
      requestBody,
      {
        headers: {
          'Authorization': `Basic ${authToken}`,
          'Content-Type': 'application/json',
          'Accept': 'application/json'
        },
        timeout: 30000
      }
    );

    console.log('✅ Hubtel Online Checkout response:', response.data);

    // Hubtel Checkout response format
    if (response.data && response.data.responseCode) {
      const { responseCode, data } = response.data;
      
      if (responseCode === '0000' && data) {
        return {
          success: true,
          data: {
            checkoutUrl: data.checkoutUrl || data.checkoutDirectUrl,
            checkoutId: data.checkoutId || data.transactionId,
            status: 'pending',
            message: 'Payment checkout created successfully. Redirecting to Hubtel...',
            transactionId: data.checkoutId || data.transactionId
          }
        };
      } else {
        return {
          success: false,
          error: response.data.message || 'Failed to create checkout',
          details: response.data
        };
      }
    } else {
      console.error('❌ Hubtel returned unexpected response:', response.data);
      return {
        success: false,
        error: response.data?.message || 'Payment initiation failed',
        details: response.data
      };
    }
  } catch (error) {
    console.error('❌ Hubtel Online Checkout error:', error.response?.data || error.message);
    return {
      success: false,
      error: error.response?.data?.message || error.response?.data?.Message || error.message,
      details: error.response?.data
    };
  }
};

/**
 * Check Payment Status via Hubtel
 * @param {string} clientReference - The reference this app sent when it opened the checkout
 * @returns {Promise<Object>} Payment status result
 */
const checkPaymentStatus = async (clientReference) => {
  try {
    const authToken = Buffer.from(`${HUBTEL_CLIENT_ID}:${HUBTEL_CLIENT_SECRET}`).toString('base64');

    const response = await axios.get(
      USE_RELAY
        ? HUBTEL_RELAY_URL
        : `${HUBTEL_STATUS_URL}/transactions/${encodeURIComponent(HUBTEL_ACCOUNT_NUMBER)}/status`,
      {
        params: { clientReference },
        timeout: 20000,
        maxRedirects: USE_RELAY ? 0 : 5, // never carry the login to another address
        headers: USE_RELAY
          ? { 'X-Relay-Secret': HUBTEL_RELAY_SECRET, 'X-Hubtel-Authorization': `Basic ${authToken}`, 'Accept': 'application/json' }
          : { 'Authorization': `Basic ${authToken}`, 'Accept': 'application/json' }
      }
    );

    console.log('✅ Hubtel transaction status:', response.data);

    const code = response.data?.ResponseCode || response.data?.responseCode;
    const payload = response.data?.Data || response.data?.data;

    if ((code === '0000' || code === '00') && payload) {
      // Normalize the Hubtel status string ("Paid", "Success", etc.) so callers
      // can reliably check for `status === 'paid'`.
      const rawStatus = (payload.Status || payload.status || '').toString().toLowerCase();
      const normalizedStatus = ['paid', 'success', 'successful', 'completed'].includes(rawStatus)
        ? 'paid'
        : rawStatus || 'pending';

      return {
        success: true,
        data: { ...payload, status: normalizedStatus }
      };
    } else {
      return {
        success: false,
        error: response.data?.Message || response.data?.message || 'Status check failed'
      };
    }
  } catch (error) {
    console.error('❌ Hubtel status check error:', error.response?.status || 'no response', error.response?.data || error.message);
    return {
      success: false,
      error: error.response?.data?.Message || error.response?.data?.message || error.message
    };
  }
};

module.exports = {
  initiatePayment,
  checkPaymentStatus
};

