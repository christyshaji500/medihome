/**
 * Pure invoice maths (unit-tested).
 */
const round2 = (n) => Math.round(Number(n) * 100) / 100;

/**
 * @param {Array<{qty, unitPrice}>} items
 * @param {{ discount?: number, taxRate?: number }} opts
 */
function totals(items, { discount = 0, taxRate = 0 } = {}) {
  const lines = items.map((i) => ({ ...i, qty: Number(i.qty || 1), unitPrice: round2(i.unitPrice || 0), amount: round2(Number(i.qty || 1) * Number(i.unitPrice || 0)) }));
  const subtotal = round2(lines.reduce((s, l) => s + l.amount, 0));
  const disc = Math.min(Math.max(0, round2(discount)), subtotal);
  const tax = round2((subtotal - disc) * taxRate);
  const total = round2(subtotal - disc + tax);
  return { items: lines, subtotal, discount: disc, tax, total };
}

/** Invoice status from what has been paid. */
function statusFor(total, paid, current) {
  if (current === 'void') return 'void';
  if (paid <= 0) return 'unpaid';
  if (paid + 0.005 < total) return 'partially-paid';
  return 'paid';
}

/** Recalculate an invoice document in place (works on plain objects and Mongoose docs). */
function recompute(inv, taxRate = 0) {
  const t = totals(inv.items, { discount: inv.discount, taxRate });
  inv.items = t.items;
  inv.subtotal = t.subtotal;
  inv.discount = t.discount;
  inv.tax = t.tax;
  inv.total = t.total;
  inv.paid = round2((inv.payments || []).reduce((s, p) => s + (p.kind === 'refund' ? -p.amount : p.amount), 0));
  inv.balance = round2(inv.total - inv.paid);
  inv.status = statusFor(inv.total, inv.paid, inv.status);
  return inv;
}

module.exports = { totals, statusFor, recompute, round2 };
