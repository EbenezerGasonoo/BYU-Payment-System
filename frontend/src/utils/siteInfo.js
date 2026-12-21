// Facts shown across the public site. Keep these in one place so the
// pages never disagree with each other.

export const SUPPORT = {
  whatsappDisplay: '+233 54 369 2272',
  whatsappUrl: 'https://wa.me/233543692272',
  phoneUrl: 'tel:+233543692272',
  email: 'eg@entechnologygh.com',
  hours: 'Monday to Friday, 9:00 to 17:00 GMT'
};

// Who runs Knektpay, shown on the About page, the home page and in the footer
export const COMPANY = {
  name: 'Encryption Nonce Technology',
  registration: 'a registered company in Ghana',
  founder: 'Ebenezer Gasonoo',
  founderRole: 'Founder',
  email: 'eg@entechnologygh.com'
};

export const SERVICE = {
  feePercent: 5,
  processingTime: '2 to 4 business hours',
  cardValidity: '4 to 6 hours',
  // Ghana pays by Mobile Money through Hubtel
  networks: ['MTN MoMo', 'Telecel Cash', 'AT Money'],
  // Nigeria pays in naira through Paystack
  nigeriaMethods: ['card', 'bank transfer', 'USSD'],
  fallbackGhsRate: 15.5,
  fallbackNgnRate: 1520
};

// Support desk is open on weekdays, 9:00–17:00 GMT (Ghana time)
export const isSupportOpen = (now = new Date()) => {
  const day = now.getUTCDay();
  const hour = now.getUTCHours();
  return day >= 1 && day <= 5 && hour >= 9 && hour < 17;
};
