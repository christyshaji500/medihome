const crypto = require('crypto');
const { ROLE_DEFAULTS, ALL_PERMISSIONS, hasPerm } = require('../../common/permissions');
const { parseAbha } = require('../../patient-service/src/abdm');

describe('permissions', () => {
  test('every default permission exists in the catalogue', () => {
    Object.values(ROLE_DEFAULTS).flat().forEach((p) => expect(ALL_PERMISSIONS[p]).toBeDefined());
  });
  test('admin has everything; lab and patient have no sensitive actions', () => {
    expect(ROLE_DEFAULTS.admin.sort()).toEqual(Object.keys(ALL_PERMISSIONS).sort());
    expect(ROLE_DEFAULTS.lab).toEqual([]);
    expect(ROLE_DEFAULTS.patient).toEqual([]);
  });
  test('hasPerm reads the user claims', () => {
    expect(hasPerm({ perms: ['billing.void'] }, 'billing.void')).toBe(true);
    expect(hasPerm({ perms: [] }, 'billing.void')).toBe(false);
    expect(hasPerm(null, 'billing.void')).toBe(false);
  });
});

describe('ABHA format', () => {
  test('accepts a 14-digit number with or without dashes', () => {
    expect(parseAbha('91-1234-5678-9012')).toEqual({ type: 'number', value: '91123456789012', display: '91-1234-5678-9012' });
    expect(parseAbha('91 1234 5678 9012').type).toBe('number');
  });
  test('accepts an ABHA address', () => expect(parseAbha('Kiran.Kumar@abdm')).toEqual({ type: 'address', value: 'kiran.kumar@abdm', display: 'kiran.kumar@abdm' }));
  test('rejects anything else', () => {
    ['1234', 'kiran@gmail.com', '', null].forEach((v) => expect(parseAbha(v)).toBeNull());
  });
});

describe('Razorpay signatures (test mode)', () => {
  let rp;
  beforeAll(() => {
    process.env.RAZORPAY_KEY_ID = 'rzp_test_dummy';
    process.env.RAZORPAY_KEY_SECRET = 'secret123';
    process.env.RAZORPAY_WEBHOOK_SECRET = 'hook456';
    jest.isolateModules(() => { rp = require('../../billing-service/src/razorpay'); });
  });
  test('accepts a correct checkout signature and rejects a forged one', () => {
    const signature = crypto.createHmac('sha256', 'secret123').update('order_1|pay_1').digest('hex');
    expect(rp.verifyPaymentSignature({ orderId: 'order_1', paymentId: 'pay_1', signature })).toBe(true);
    expect(rp.verifyPaymentSignature({ orderId: 'order_1', paymentId: 'pay_2', signature })).toBe(false);
    expect(rp.verifyPaymentSignature({ orderId: 'order_1', paymentId: 'pay_1', signature: 'abc' })).toBe(false);
  });
  test('verifies webhooks against the raw body', () => {
    const body = Buffer.from('{"event":"payment.captured"}');
    const sig = crypto.createHmac('sha256', 'hook456').update(body).digest('hex');
    expect(rp.verifyWebhook(body, sig)).toBe(true);
    expect(rp.verifyWebhook(Buffer.from('{"event":"payment.failed"}'), sig)).toBe(false);
  });
  test('is disabled without keys', () => {
    let fresh;
    const saved = process.env.RAZORPAY_KEY_SECRET;
    delete process.env.RAZORPAY_KEY_SECRET;
    jest.isolateModules(() => { fresh = require('../../billing-service/src/razorpay'); });
    expect(fresh.enabled()).toBe(false);
    process.env.RAZORPAY_KEY_SECRET = saved;
  });
});
