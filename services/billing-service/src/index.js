require('../../common/tracing');
const mongoose = require('mongoose');
const {
  createApp, finalize, start, asyncHandler, HttpError, ok, requireRole, requirePerm, requireInternal, callService,
  startOfDay, addDays, nextNumber, round2,
} = require('../../common');
const { publish, subscribe } = require('../../common/events');
const { validate, z } = require('../../common/validate');
const { recompute } = require('./calc');
const razorpay = require('./razorpay');

const PATIENT_SERVICE = process.env.PATIENT_SERVICE_URL || 'http://localhost:4003';
const GST_RATE = Number(process.env.GST_RATE || 0.05);
const REPORT_TZ = process.env.REPORT_TZ || 'Asia/Kolkata';
const STAFF = ['op', 'admin'];

/* ---------------- Models ---------------- */
const paymentSchema = new mongoose.Schema({
  kind: { type: String, enum: ['payment', 'refund'], default: 'payment' },
  amount: { type: Number, required: true, min: 0.01 },
  mode: { type: String, enum: ['cash', 'card', 'upi', 'razorpay', 'insurance', 'upi-demo', 'adjustment'], required: true },
  reference: String,
  note: String,
  at: { type: Date, default: Date.now },
  by: String,
}, { _id: true });

const Invoice = mongoose.model('Invoice', new mongoose.Schema({
  invoiceNo: String,
  patientId: { type: String, index: true },
  patientName: { type: String, required: true },
  patientNo: String,
  type: { type: String, enum: ['consultation', 'lab', 'ipd', 'caregiver', 'pharmacy', 'other'], required: true },
  source: { kind: String, id: String },
  items: [{ description: String, qty: Number, unitPrice: Number, amount: Number, refId: String, _id: false }],
  taxRate: { type: Number, default: 0 },
  subtotal: Number,
  discount: { type: Number, default: 0 },
  discountReason: String,
  tax: Number,
  total: Number,
  paid: { type: Number, default: 0 },
  balance: Number,
  status: { type: String, enum: ['unpaid', 'partially-paid', 'paid', 'void'], default: 'unpaid', index: true },
  voidReason: String,
  payments: [paymentSchema],
  razorpayOrderId: String,
  claimId: String,
  dueDate: Date,
  notes: String,
}, { timestamps: true }).index({ tenantId: 1, invoiceNo: 1 }, { unique: true, sparse: true }));

const CLAIM_FLOW = {
  draft: ['pre-auth', 'submitted', 'cancelled'],
  'pre-auth': ['submitted', 'rejected', 'cancelled'],
  submitted: ['approved', 'partially-approved', 'rejected', 'query'],
  query: ['submitted', 'rejected'],
  approved: ['settled'],
  'partially-approved': ['settled'],
  rejected: [],
  settled: [],
  cancelled: [],
};
const Claim = mongoose.model('Claim', new mongoose.Schema({
  claimNo: String,
  invoiceId: { type: String, required: true },
  invoiceNo: String,
  patientId: String,
  patientName: String,
  insurer: { type: String, required: [true, 'Insurer is required'] },
  policyNo: { type: String, required: [true, 'Policy number is required'] },
  tpa: String,
  amountClaimed: { type: Number, required: true, min: 1 },
  amountApproved: Number,
  status: { type: String, enum: Object.keys(CLAIM_FLOW), default: 'draft' },
  documents: [{ fileId: String, name: String, _id: false }],
  history: [{ status: String, note: String, at: Date, by: String, _id: false }],
}, { timestamps: true }));

const app = createApp('billing-service');

const newInvoiceNo = () => nextNumber('invoice', { prefix: 'INV-', yearly: true });

async function createInvoice(data) {
  const inv = new Invoice({ ...data, invoiceNo: await newInvoiceNo(), payments: data.payments || [] });
  recompute(inv, inv.taxRate);
  await inv.save();
  publish('invoice.created', { invoiceId: inv._id.toString(), invoiceNo: inv.invoiceNo, patientId: inv.patientId, patientName: inv.patientName, type: inv.type, total: inv.total, status: inv.status });
  return inv;
}

async function addPayment(inv, payment) {
  if (inv.status === 'void') throw new HttpError(400, 'This invoice is void');
  if (payment.kind !== 'refund' && payment.amount > inv.balance + 0.005) throw new HttpError(400, `Amount is more than the balance of ₹${inv.balance}`);
  if (payment.reference && inv.payments.some((p) => p.reference === payment.reference && p.mode === payment.mode)) return inv; // idempotent
  inv.payments.push(payment);
  recompute(inv, inv.taxRate);
  await inv.save();
  publish(payment.kind === 'refund' ? 'payment.refunded' : 'payment.received', {
    invoiceId: inv._id.toString(), invoiceNo: inv.invoiceNo, patientId: inv.patientId, patientName: inv.patientName,
    amount: payment.amount, mode: payment.mode, status: inv.status, balance: inv.balance,
  });
  return inv;
}

const canSee = (req, inv) => req.user.role !== 'patient' || inv.patientId === req.user.profileId;

/* ---------------- Invoices ---------------- */
app.get('/invoices', requireRole(...STAFF, 'patient', 'coordinator'), asyncHandler(async (req, res) => {
  const filter = {};
  if (req.user.role === 'patient') filter.patientId = req.user.profileId;
  else if (req.query.patientId) filter.patientId = req.query.patientId;
  if (req.user.role === 'coordinator') filter.type = 'caregiver';
  if (req.query.status) filter.status = { $in: String(req.query.status).split(',') };
  if (req.query.type) filter.type = { $in: String(req.query.type).split(',') };
  if (req.query.q) {
    const rx = new RegExp(String(req.query.q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ invoiceNo: rx }, { patientName: rx }, { patientNo: rx }];
  }
  if (req.query.from) filter.createdAt = { $gte: new Date(req.query.from) };
  ok(res, await Invoice.find(filter).sort({ createdAt: -1 }).limit(500));
}));

app.get('/invoices/:id', requireRole(...STAFF, 'patient', 'coordinator', 'pharmacy'), asyncHandler(async (req, res) => {
  const inv = await Invoice.findById(req.params.id);
  if (!inv || !canSee(req, inv)) throw new HttpError(404, 'Invoice not found');
  ok(res, inv);
}));

const itemSchema = z.object({ description: z.string().min(1, 'Description is required'), qty: z.coerce.number().min(1).default(1), unitPrice: z.coerce.number().min(0) });
app.post('/invoices', requireRole(...STAFF), validate({
  body: z.object({ patientId: z.string().min(1, 'Choose a patient'), type: z.enum(['other', 'consultation', 'lab', 'ipd']).default('other'), items: z.array(itemSchema).min(1, 'Add at least one line'), notes: z.string().optional() }),
}), asyncHandler(async (req, res) => {
  const p = (await callService(PATIENT_SERVICE, `/internal/patients/${req.body.patientId}`)).data;
  const inv = await createInvoice({ ...req.body, patientName: p.fullName, patientNo: p.patientNo, source: { kind: 'manual' }, dueDate: new Date() });
  ok(res, inv, `Invoice ${inv.invoiceNo} created`, 201);
}));

app.post('/invoices/:id/items', requireRole(...STAFF), validate({ body: itemSchema }), asyncHandler(async (req, res) => {
  const inv = await Invoice.findById(req.params.id);
  if (!inv) throw new HttpError(404, 'Invoice not found');
  if (inv.status !== 'unpaid') throw new HttpError(400, 'Lines can only be added to unpaid invoices');
  inv.items.push(req.body);
  recompute(inv, inv.taxRate);
  await inv.save();
  ok(res, inv, 'Line added');
}));

app.post('/invoices/:id/payments', requireRole(...STAFF), validate({
  body: z.object({ amount: z.coerce.number().positive('Enter an amount'), mode: z.enum(['cash', 'card', 'upi']), reference: z.string().optional(), note: z.string().optional() }),
}), asyncHandler(async (req, res) => {
  const inv = await Invoice.findById(req.params.id);
  if (!inv) throw new HttpError(404, 'Invoice not found');
  await addPayment(inv, { ...req.body, kind: 'payment', by: req.user.name });
  ok(res, inv, inv.status === 'paid' ? `${inv.invoiceNo} fully paid` : `₹${req.body.amount} received. Balance ₹${inv.balance}`);
}));

app.post('/invoices/:id/refund', requirePerm('billing.refund'), validate({
  body: z.object({ amount: z.coerce.number().positive(), mode: z.enum(['cash', 'card', 'upi']), note: z.string().min(3, 'Give a reason') }),
}), asyncHandler(async (req, res) => {
  const inv = await Invoice.findById(req.params.id);
  if (!inv) throw new HttpError(404, 'Invoice not found');
  if (req.body.amount > inv.paid) throw new HttpError(400, `Only ₹${inv.paid} has been paid`);
  await addPayment(inv, { ...req.body, kind: 'refund', by: req.user.name });
  ok(res, inv, `Refund of ₹${req.body.amount} recorded`);
}));

app.post('/invoices/:id/discount', requirePerm('billing.discount'), validate({
  body: z.object({ amount: z.coerce.number().min(0), reason: z.string().min(3, 'Give a reason') }),
}), asyncHandler(async (req, res) => {
  const inv = await Invoice.findById(req.params.id);
  if (!inv) throw new HttpError(404, 'Invoice not found');
  if (inv.status === 'void' || inv.status === 'paid') throw new HttpError(400, `Can't discount a ${inv.status} invoice`);
  inv.discount = req.body.amount;
  inv.discountReason = `${req.body.reason} (by ${req.user.name})`;
  recompute(inv, inv.taxRate);
  await inv.save();
  ok(res, inv, 'Discount applied');
}));

app.post('/invoices/:id/void', requirePerm('billing.void'), validate({ body: z.object({ reason: z.string().min(3, 'Give a reason') }) }), asyncHandler(async (req, res) => {
  const inv = await Invoice.findById(req.params.id);
  if (!inv) throw new HttpError(404, 'Invoice not found');
  if (inv.paid > 0) throw new HttpError(400, 'Refund the payments before voiding');
  inv.status = 'void';
  inv.voidReason = `${req.body.reason} (by ${req.user.name})`;
  await inv.save();
  publish('invoice.voided', { invoiceId: inv._id.toString(), invoiceNo: inv.invoiceNo, reason: inv.voidReason });
  ok(res, inv, `${inv.invoiceNo} voided`);
}));

/* ---------------- Online payments (Razorpay test mode / demo) ---------------- */
app.get('/payments/config', requireRole(), (_req, res) => ok(res, { razorpay: razorpay.enabled(), keyId: razorpay.enabled() ? razorpay.KEY_ID : null }));

app.post('/payments/razorpay/order', requireRole('patient', ...STAFF), validate({ body: z.object({ invoiceId: z.string() }) }), asyncHandler(async (req, res) => {
  if (!razorpay.enabled()) throw new HttpError(400, 'Online payments are not configured. Add Razorpay test keys or use the demo payment.');
  const inv = await Invoice.findById(req.body.invoiceId);
  if (!inv || !canSee(req, inv)) throw new HttpError(404, 'Invoice not found');
  if (inv.balance <= 0 || inv.status === 'void') throw new HttpError(400, 'Nothing to pay on this invoice');
  const order = await razorpay.createOrder({ amountRupees: inv.balance, receipt: inv.invoiceNo, notes: { invoiceId: inv._id.toString(), tenantId: inv.tenantId } });
  inv.razorpayOrderId = order.id;
  await inv.save();
  ok(res, { orderId: order.id, amount: order.amount, currency: order.currency, keyId: razorpay.KEY_ID, invoiceNo: inv.invoiceNo, name: inv.patientName });
}));

app.post('/payments/razorpay/verify', requireRole('patient', ...STAFF), validate({
  body: z.object({ invoiceId: z.string(), razorpay_order_id: z.string(), razorpay_payment_id: z.string(), razorpay_signature: z.string() }),
}), asyncHandler(async (req, res) => {
  const inv = await Invoice.findById(req.body.invoiceId);
  if (!inv || !canSee(req, inv)) throw new HttpError(404, 'Invoice not found');
  if (inv.razorpayOrderId !== req.body.razorpay_order_id) throw new HttpError(400, 'Order does not match this invoice');
  if (!razorpay.verifyPaymentSignature({ orderId: req.body.razorpay_order_id, paymentId: req.body.razorpay_payment_id, signature: req.body.razorpay_signature })) {
    throw new HttpError(400, 'Payment signature is not valid');
  }
  await addPayment(inv, { kind: 'payment', amount: inv.balance, mode: 'razorpay', reference: req.body.razorpay_payment_id, by: req.user.name });
  ok(res, inv, 'Payment received. Thank you!');
}));

/** Demo payment when Razorpay keys are not set (clearly marked as upi-demo). */
app.post('/payments/demo', requireRole('patient', ...STAFF), validate({ body: z.object({ invoiceId: z.string() }) }), asyncHandler(async (req, res) => {
  if (razorpay.enabled() && process.env.ALLOW_DEMO_PAYMENTS !== 'true') throw new HttpError(400, 'Use online payment');
  const inv = await Invoice.findById(req.body.invoiceId);
  if (!inv || !canSee(req, inv)) throw new HttpError(404, 'Invoice not found');
  if (inv.balance <= 0) throw new HttpError(400, 'Nothing to pay on this invoice');
  await addPayment(inv, { kind: 'payment', amount: inv.balance, mode: 'upi-demo', reference: `DEMO-${Date.now()}`, note: 'Demo payment — Razorpay keys not configured', by: req.user.name });
  ok(res, inv, 'Demo payment recorded');
}));

/** Razorpay webhook (public). Signature checked against the exact raw body. */
app.post('/payments/razorpay/webhook', asyncHandler(async (req, res) => {
  if (!razorpay.verifyWebhook(req.rawBody || Buffer.from(''), req.headers['x-razorpay-signature'])) throw new HttpError(400, 'Invalid signature');
  const entity = req.body?.payload?.payment?.entity;
  if (req.body.event === 'payment.captured' && entity?.notes?.invoiceId) {
    const { runWithTenant } = require('../../common');
    await runWithTenant(entity.notes.tenantId, async () => {
      const inv = await Invoice.findById(entity.notes.invoiceId);
      if (inv && inv.balance > 0) await addPayment(inv, { kind: 'payment', amount: Math.min(inv.balance, entity.amount / 100), mode: 'razorpay', reference: entity.id, by: 'Razorpay webhook' });
    });
  }
  res.json({ received: true });
}));

/* ---------------- Insurance claims ---------------- */
app.get('/claims', requireRole(...STAFF), asyncHandler(async (req, res) => {
  const filter = req.query.status ? { status: { $in: String(req.query.status).split(',') } } : {};
  ok(res, await Claim.find(filter).sort({ updatedAt: -1 }).limit(300));
}));

app.post('/claims', requirePerm('claims.manage'), validate({
  body: z.object({
    invoiceId: z.string().min(1, 'Choose an invoice'), insurer: z.string().min(2, 'Insurer is required'), policyNo: z.string().min(2, 'Policy number is required'),
    tpa: z.string().optional(), amountClaimed: z.coerce.number().positive('Enter the amount'), preAuth: z.boolean().optional(),
    documents: z.array(z.object({ fileId: z.string(), name: z.string() })).optional(),
  }),
}), asyncHandler(async (req, res) => {
  const inv = await Invoice.findById(req.body.invoiceId);
  if (!inv) throw new HttpError(404, 'Invoice not found');
  if (inv.claimId) throw new HttpError(409, 'This invoice already has a claim');
  if (req.body.amountClaimed > inv.balance) throw new HttpError(400, `Claim can't be more than the balance (₹${inv.balance})`);
  const status = req.body.preAuth ? 'pre-auth' : 'submitted';
  const claim = await Claim.create({
    ...req.body, claimNo: await nextNumber('claim', { prefix: 'CLM-', yearly: true }), invoiceNo: inv.invoiceNo,
    patientId: inv.patientId, patientName: inv.patientName, status,
    history: [{ status: 'draft', note: 'Created', at: new Date(), by: req.user.name }, { status, note: req.body.preAuth ? 'Pre-authorisation requested' : 'Submitted to insurer', at: new Date(), by: req.user.name }],
  });
  inv.claimId = claim._id.toString();
  await inv.save();
  publish('claim.updated', { claimId: claim._id.toString(), claimNo: claim.claimNo, patientId: claim.patientId, status });
  ok(res, claim, `Claim ${claim.claimNo} ${status === 'pre-auth' ? 'sent for pre-authorisation' : 'submitted'}`, 201);
}));

app.patch('/claims/:id/status', requirePerm('claims.manage'), validate({
  body: z.object({ status: z.enum(Object.keys(CLAIM_FLOW)), amountApproved: z.coerce.number().min(0).optional(), note: z.string().optional() }),
}), asyncHandler(async (req, res) => {
  const claim = await Claim.findById(req.params.id);
  if (!claim) throw new HttpError(404, 'Claim not found');
  const { status, amountApproved, note } = req.body;
  if (!CLAIM_FLOW[claim.status].includes(status)) throw new HttpError(400, `A ${claim.status} claim can't move to ${status}`);
  if (['approved', 'partially-approved'].includes(status)) {
    if (amountApproved === undefined) throw new HttpError(400, 'Enter the approved amount', { amountApproved: 'Required' });
    claim.amountApproved = Math.min(amountApproved, claim.amountClaimed);
  }
  if (status === 'settled') {
    const inv = await Invoice.findById(claim.invoiceId);
    const amount = Math.min(claim.amountApproved || 0, inv.balance);
    if (amount > 0) await addPayment(inv, { kind: 'payment', amount, mode: 'insurance', reference: claim.claimNo, note: `${claim.insurer} settlement`, by: req.user.name });
  }
  claim.status = status;
  claim.history.push({ status, note, at: new Date(), by: req.user.name });
  await claim.save();
  publish('claim.updated', { claimId: claim._id.toString(), claimNo: claim.claimNo, patientId: claim.patientId, status });
  ok(res, claim, `Claim marked ${status}`);
}));

/* ---------------- Stats ---------------- */
app.get('/stats', requireRole('admin'), asyncHandler(async (_req, res) => {
  const today = startOfDay();
  const week = addDays(today, -6);
  const [byType, collectionsToday, outstanding, byDay, pendingClaims] = await Promise.all([
    Invoice.aggregate([{ $match: { createdAt: { $gte: week }, status: { $ne: 'void' } } }, { $group: { _id: '$type', total: { $sum: '$total' }, count: { $sum: 1 } } }]),
    Invoice.aggregate([
      { $unwind: '$payments' },
      { $match: { 'payments.at': { $gte: today }, 'payments.kind': 'payment' } },
      { $group: { _id: '$payments.mode', total: { $sum: '$payments.amount' } } },
    ]),
    Invoice.aggregate([{ $match: { status: { $in: ['unpaid', 'partially-paid'] } } }, { $group: { _id: null, total: { $sum: '$balance' }, count: { $sum: 1 } } }]),
    Invoice.aggregate([
      { $unwind: '$payments' },
      { $match: { 'payments.at': { $gte: week }, 'payments.kind': 'payment' } },
      { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$payments.at', timezone: REPORT_TZ } }, total: { $sum: '$payments.amount' } } },
    ]),
    Claim.countDocuments({ status: { $in: ['pre-auth', 'submitted', 'query', 'approved', 'partially-approved'] } }),
  ]);
  ok(res, {
    revenueByType: byType,
    collectionsToday: collectionsToday.reduce((s, c) => s + c.total, 0),
    collectionsByMode: collectionsToday,
    outstanding: outstanding[0] || { total: 0, count: 0 },
    collectionsByDay: byDay,
    pendingClaims,
  });
}));

app.get('/internal/invoices/:id', requireInternal, asyncHandler(async (req, res) => {
  const inv = await Invoice.findById(req.params.id);
  if (!inv) throw new HttpError(404, 'Invoice not found');
  ok(res, inv);
}));

finalize(app);

/* ---------------- Event consumers: invoices are created automatically ---------------- */
async function openInvoice(filter, data) {
  const inv = await Invoice.findOne({ ...filter, status: 'unpaid', 'payments.0': { $exists: false } }).sort({ createdAt: -1 });
  if (!inv) return createInvoice(data);
  inv.items.push(...data.items);
  recompute(inv, inv.taxRate);
  await inv.save();
  return inv;
}

const handlers = {
  'appointment.booked': async ({ data: d }) => {
    if (!d.fee) return;
    if (await Invoice.exists({ 'source.kind': 'appointment', 'source.id': d.appointmentId })) return;
    await createInvoice({
      patientId: d.patientId, patientName: d.patientName, patientNo: d.patientNo, type: 'consultation',
      source: { kind: 'appointment', id: d.appointmentId }, dueDate: d.date,
      items: [{ description: `${d.type === 'video' ? 'Video consultation' : 'Consultation'} — ${d.doctorName} (${d.department})`, qty: 1, unitPrice: d.fee, refId: d.appointmentId }],
    });
  },
  'appointment.cancelled': async ({ data: d }) => {
    const inv = await Invoice.findOne({ 'source.kind': 'appointment', 'source.id': d.appointmentId });
    if (inv && inv.paid === 0 && inv.status !== 'void') { inv.status = 'void'; inv.voidReason = 'Appointment cancelled'; await inv.save(); }
  },
  'labtest.ordered': async ({ data: d }) => {
    if (!d.price) return;
    if (await Invoice.exists({ 'items.refId': d.testId })) return;
    await openInvoice(
      { patientId: d.patientId, type: 'lab', createdAt: { $gte: startOfDay() } },
      { patientId: d.patientId, patientName: d.patientName, patientNo: d.patientNo, type: 'lab', source: { kind: 'lab' }, dueDate: new Date(), items: [{ description: `${d.testName} (${d.testNo})`, qty: 1, unitPrice: d.price, refId: d.testId }] },
    );
  },
  'admission.discharged': async ({ data: d }) => {
    if (await Invoice.exists({ 'source.kind': 'admission', 'source.id': d.admissionId })) return;
    await createInvoice({
      patientId: d.patientId, patientName: d.patientName, patientNo: d.patientNo, type: 'ipd',
      source: { kind: 'admission', id: d.admissionId }, dueDate: new Date(),
      items: [
        { description: `Bed charges — ${d.wardName} (${d.days} day${d.days > 1 ? 's' : ''})`, qty: d.days, unitPrice: d.dailyRate },
        ...(d.extras || []).map((x) => ({ description: x.description, qty: x.qty || 1, unitPrice: x.unitPrice })),
      ],
    });
  },
  'caregiver.shift.completed': async ({ data: d }) => {
    if (!d.amount) return;
    if (await Invoice.exists({ 'items.refId': d.shiftId })) return;
    await openInvoice(
      { 'source.kind': 'care-assignment', 'source.id': d.assignmentId },
      {
        patientId: d.patientId, patientName: d.patientName, patientNo: d.patientNo, type: 'caregiver', source: { kind: 'care-assignment', id: d.assignmentId },
        dueDate: addDays(new Date(), 7), items: [{ description: d.description, qty: d.qty, unitPrice: d.unitPrice, refId: d.shiftId }],
      },
    );
  },
  'pharmacy.billed': async ({ data: d }) => {
    if (await Invoice.exists({ 'source.kind': 'pharmacy-bill', 'source.id': d.billId })) return;
    await createInvoice({
      patientId: d.patientId, patientName: d.patientName, patientNo: d.patientNo, type: 'pharmacy', taxRate: GST_RATE,
      source: { kind: 'pharmacy-bill', id: d.billId }, discount: d.discount, notes: `Pharmacy bill ${d.billNo}`,
      items: d.items, payments: [{ kind: 'payment', amount: round2(d.total), mode: d.paymentMode === 'insurance' ? 'insurance' : d.paymentMode, reference: d.billNo, by: 'Pharmacy' }],
    });
  },
};

if (require.main === module) {
  start(app, {
    name: 'billing-service',
    port: process.env.PORT || 4006,
    mongoName: 'medihome_billing',
    onReady: () => subscribe('billing.events', Object.keys(handlers), (event) => handlers[event.type]?.(event)),
  });
}

module.exports = { app, handlers };
