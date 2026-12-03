const { totals, statusFor, recompute } = require('../../billing-service/src/calc');

describe('invoice maths', () => {
  test('adds lines, applies discount then tax', () => {
    const t = totals([{ qty: 2, unitPrice: 100 }, { qty: 1, unitPrice: 50.555 }], { discount: 20, taxRate: 0.05 });
    expect(t.subtotal).toBe(250.56);
    expect(t.discount).toBe(20);
    expect(t.tax).toBe(11.53);
    expect(t.total).toBe(242.09);
  });

  test('discount can never exceed the subtotal or be negative', () => {
    expect(totals([{ qty: 1, unitPrice: 100 }], { discount: 500 }).total).toBe(0);
    expect(totals([{ qty: 1, unitPrice: 100 }], { discount: -50 }).discount).toBe(0);
  });

  test('status follows what was paid', () => {
    expect(statusFor(100, 0)).toBe('unpaid');
    expect(statusFor(100, 40)).toBe('partially-paid');
    expect(statusFor(100, 100)).toBe('paid');
    expect(statusFor(100, 99.999)).toBe('paid'); // rounding tolerance
    expect(statusFor(100, 100, 'void')).toBe('void');
  });

  test('recompute counts refunds against payments', () => {
    const inv = recompute({ items: [{ description: 'Consultation', qty: 1, unitPrice: 500 }], discount: 0, payments: [{ kind: 'payment', amount: 500 }, { kind: 'refund', amount: 200 }] });
    expect(inv.paid).toBe(300);
    expect(inv.balance).toBe(200);
    expect(inv.status).toBe('partially-paid');
  });
});
