/**
 * Razorpay (Indian payment gateway) in TEST MODE.
 *
 * Get free test keys at https://dashboard.razorpay.com (Test Mode toggle, no KYC needed) and set
 * RAZORPAY_KEY_ID=rzp_test_... and RAZORPAY_KEY_SECRET in .env. Then patients can pay invoices with
 * test cards / test UPI (success@razorpay). No real money moves in test mode.
 *
 * Without keys the app shows a clearly labelled "demo payment" instead, so the flow still works.
 */
const crypto = require('crypto');

const KEY_ID = process.env.RAZORPAY_KEY_ID;
const KEY_SECRET = process.env.RAZORPAY_KEY_SECRET;
const WEBHOOK_SECRET = process.env.RAZORPAY_WEBHOOK_SECRET;

const enabled = () => Boolean(KEY_ID && KEY_SECRET);

async function createOrder({ amountRupees, receipt, notes }) {
  const res = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Basic ${Buffer.from(`${KEY_ID}:${KEY_SECRET}`).toString('base64')}`,
    },
    body: JSON.stringify({ amount: Math.round(amountRupees * 100), currency: 'INR', receipt, notes }),
  });
  const data = await res.json();
  if (!res.ok) throw Object.assign(new Error(data?.error?.description || 'Razorpay order failed'), { status: 502 });
  return data;
}

/** Checkout signature = HMAC_SHA256(order_id + "|" + payment_id, key_secret) */
function verifyPaymentSignature({ orderId, paymentId, signature }) {
  if (!KEY_SECRET) return false;
  const expected = crypto.createHmac('sha256', KEY_SECRET).update(`${orderId}|${paymentId}`).digest('hex');
  return safeEqual(expected, signature);
}

/** Webhook signature = HMAC_SHA256(raw body, webhook_secret) */
function verifyWebhook(rawBody, signature) {
  if (!WEBHOOK_SECRET) return false;
  const expected = crypto.createHmac('sha256', WEBHOOK_SECRET).update(rawBody).digest('hex');
  return safeEqual(expected, signature);
}

function safeEqual(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b || ''));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

module.exports = { enabled, createOrder, verifyPaymentSignature, verifyWebhook, KEY_ID };
