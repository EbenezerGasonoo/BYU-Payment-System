// Receipt for a paid request: the lines it shows, and a PNG drawn to the brand book.
import { formatMoney, requestCurrency, requestTotalLocal } from './countries';
import { SERVICE } from './siteInfo';

const usd = (v) => formatMoney(v, 'USD');
const day = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : '');

export const canHaveReceipt = (req) => req?.paymentStatus === 'paid' && Boolean(requestTotalLocal(req));

export function receiptDetails(req) {
  const currency = requestCurrency(req);
  const total = Number(requestTotalLocal(req));
  const rate = Number(req.exchangeRate) || 0;
  // Same rounding as the server's pricing; the fee line is the remainder so the lines always add up
  const schoolFee = rate ? Math.ceil(Number(req.amount) * rate * 100) / 100 : 0;

  const lines = [];
  if (schoolFee && schoolFee <= total) {
    lines.push(['School fee', formatMoney(schoolFee, currency)]);
    lines.push([`Service fee (${SERVICE.feePercent}%)`, formatMoney(total - schoolFee, currency)]);
  }
  lines.push(['Card amount', usd(req.amount)]);
  if (rate) lines.push(['Exchange rate', `USD 1.00 = ${formatMoney(rate, currency)}`]);

  let status = 'Payment received';
  if (req.refundStatus === 'refunded') status = 'Refunded';
  else if (req.refundStatus === 'due') status = 'Refund due';

  return {
    status,
    total: formatMoney(total, currency),
    lines,
    date: day(req.paidAt || req.paymentVerifiedAt || req.createdAt),
    reference: req.requestToken,
    paymentReference: req.paymentReference || '',
    refundReference: req.refundStatus === 'refunded' ? req.refundReference || '' : ''
  };
}

const INK = '#10241c';
const MUTED = '#52665d';
const FOREST = '#0b4f3a';
const RULE = '#e4f0e9';
const SANS = 'Figtree, system-ui, sans-serif';
const MONO = '"IBM Plex Mono", ui-monospace, monospace';
const DISPLAY = '"Bricolage Grotesque", Figtree, system-ui, sans-serif';
const WIDTH = 720;
const PAD = 56;

function wrap(ctx, text, maxWidth) {
  const out = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > maxWidth && line) {
      out.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) out.push(line);
  return out;
}

export async function downloadReceipt(req) {
  const r = receiptDetails(req);
  // Web fonts must be loaded before the canvas can draw with them
  await Promise.all([`700 34px ${DISPLAY}`, `400 20px ${SANS}`, `600 20px ${MONO}`]
    .map((f) => document.fonts?.load(f).catch(() => {})));

  const rows = [
    ...r.lines,
    ['Date', r.date],
    ['Reference', r.reference],
    ...(r.paymentReference ? [['Payment reference', r.paymentReference]] : []),
    ...(r.refundReference ? [['Refund transaction', r.refundReference]] : [])
  ];
  const height = 520 + rows.length * 46;

  const canvas = document.createElement('canvas');
  canvas.width = WIDTH * 2;
  canvas.height = height * 2;
  const ctx = canvas.getContext('2d');
  ctx.scale(2, 2);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, WIDTH, height);

  const text = (value, x, y, font, color = INK, align = 'left') => {
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.fillText(value, x, y);
  };
  const rule = (y) => {
    ctx.fillStyle = RULE;
    ctx.fillRect(PAD, y, WIDTH - PAD * 2, 2);
  };

  // One-colour wordmark, as the brand book asks for receipts
  text('knektpay', PAD, 88, `700 34px ${DISPLAY}`, FOREST);
  text(r.status, PAD, 160, `600 22px ${SANS}`, FOREST);
  text(r.total, PAD, 212, `600 44px ${MONO}`);
  rule(248);

  let y = 298;
  for (const [label, value] of rows) {
    text(label, PAD, y, `400 19px ${SANS}`, MUTED);
    text(String(value), WIDTH - PAD, y, `500 19px ${MONO}`, INK, 'right');
    y += 46;
  }
  rule(y - 14);
  y += 28;

  ctx.font = `400 15px ${SANS}`;
  const notes = [
    `Payments in Ghana by Hubtel. Payments in Nigeria by Paystack.`,
    'Knektpay is an independent payment service operated by Encryption Nonce Technology. It is not affiliated with, endorsed by or sponsored by BYU-Pathway Worldwide or Brigham Young University.'
  ].flatMap((n) => wrap(ctx, n, WIDTH - PAD * 2));
  for (const line of notes) {
    text(line, PAD, y, `400 15px ${SANS}`, MUTED);
    y += 23;
  }

  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('Could not create the receipt image');
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `knektpay-receipt-${r.reference}.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
