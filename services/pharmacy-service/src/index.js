require('../../common/tracing');
const mongoose = require('mongoose');
const {
  createApp, finalize, start, asyncHandler, HttpError, ok, requireRole, requirePerm, requireInternal, callService,
  startOfDay, addDays, round2, nextNumber, runWithTenant, runUnscoped, hasPerm, DEFAULT_TENANT,
} = require('../../common');
const { publish, subscribe } = require('../../common/events');
const { validate, z } = require('../../common/validate');
const jobs = require('../../common/jobs');

const CLINICAL_SERVICE = process.env.CLINICAL_SERVICE_URL || 'http://localhost:4004';
const GST_RATE = Number(process.env.GST_RATE || 0.05);
const REPORT_TZ = process.env.REPORT_TZ || 'Asia/Kolkata';
const EXPIRY_WARN_DAYS = Number(process.env.EXPIRY_WARN_DAYS || 60);

/* ---------------- Models ---------------- */
const Medicine = mongoose.model('Medicine', new mongoose.Schema({
  name: { type: String, required: [true, 'Name is required'], trim: true },
  genericName: String,
  category: { type: String, default: 'General' },
  form: { type: String, enum: ['tablet', 'capsule', 'syrup', 'injection', 'ointment', 'drops', 'inhaler', 'other'], default: 'tablet' },
  strength: String,
  manufacturer: String,
  stock: { type: Number, default: 0, min: 0 }, // total across batches
  unitPrice: { type: Number, required: [true, 'Unit price is required'], min: 0 },
  reorderLevel: { type: Number, default: 20 },
  expiryDate: Date, // nearest batch expiry (kept for display)
}, { timestamps: true }).index({ tenantId: 1, name: 1 }, { unique: true }));

/** Stock arrives in batches with their own expiry. Bills take from the batch expiring first. */
const Batch = mongoose.model('Batch', new mongoose.Schema({
  medicineId: { type: String, required: true, index: true },
  batchNo: { type: String, required: true },
  expiryDate: { type: Date, required: true },
  quantity: { type: Number, required: true, min: 0 },
  unitCost: Number,
  supplierId: String,
  poId: String,
  receivedAt: { type: Date, default: Date.now },
}, { timestamps: true }));

const Supplier = mongoose.model('Supplier', new mongoose.Schema({
  name: { type: String, required: [true, 'Supplier name is required'], trim: true },
  contactPerson: String,
  phone: String,
  email: String,
  gstin: String,
  address: String,
  active: { type: Boolean, default: true },
}, { timestamps: true }));

const PurchaseOrder = mongoose.model('PurchaseOrder', new mongoose.Schema({
  poNo: String,
  supplierId: { type: String, required: true },
  supplierName: String,
  items: [{ medicineId: String, name: String, quantity: Number, unitCost: Number, received: { type: Number, default: 0 }, _id: false }],
  total: Number,
  status: { type: String, enum: ['draft', 'ordered', 'partially-received', 'received', 'cancelled'], default: 'draft' },
  expectedDate: Date,
  notes: String,
  createdBy: String,
  receipts: [{ at: Date, by: String, lines: [{ medicineId: String, quantity: Number, batchNo: String, expiryDate: Date, _id: false }], _id: false }],
}, { timestamps: true }));

const MedicineRequest = mongoose.model('MedicineRequest', new mongoose.Schema({
  medicineId: String,
  medicineName: { type: String, required: [true, 'Medicine name is required'] },
  quantity: { type: Number, required: [true, 'Quantity is required'], min: 1 },
  urgency: { type: String, enum: ['normal', 'urgent'], default: 'normal' },
  supplier: String,
  note: String,
  status: { type: String, enum: ['requested', 'ordered', 'received'], default: 'requested' },
  poId: String,
  requestedBy: String,
}, { timestamps: true }));

const Bill = mongoose.model('Bill', new mongoose.Schema({
  billNo: String,
  patientId: String,
  patientName: { type: String, required: [true, 'Patient name is required'] },
  patientNo: String,
  prescriptionId: String,
  doctorName: String,
  items: [{ medicineId: String, name: String, quantity: Number, unitPrice: Number, total: Number, batches: [{ batchNo: String, quantity: Number, expiryDate: Date, _id: false }], _id: false }],
  subtotal: Number,
  discount: { type: Number, default: 0 },
  tax: Number,
  total: Number,
  paymentMode: { type: String, enum: ['cash', 'card', 'upi', 'insurance'], default: 'cash' },
  createdBy: String,
}, { timestamps: true }));

const app = createApp('pharmacy-service');

/** Recalculate a medicine's total stock and nearest expiry from its batches. */
async function syncStock(medicineId) {
  const batches = await Batch.find({ medicineId, quantity: { $gt: 0 } }).sort({ expiryDate: 1 }).lean();
  const stock = batches.reduce((s, b) => s + b.quantity, 0);
  const med = await Medicine.findByIdAndUpdate(medicineId, { stock, expiryDate: batches[0]?.expiryDate }, { new: true });
  if (med && stock <= med.reorderLevel) publish('stock.low', { medicineId, name: med.name, stock, reorderLevel: med.reorderLevel });
  return med;
}

async function addBatch({ medicineId, batchNo, expiryDate, quantity, unitCost, supplierId, poId }) {
  await Batch.create({ medicineId, batchNo, expiryDate, quantity, unitCost, supplierId, poId });
  return syncStock(medicineId);
}

/* ---------------- Medicines ---------------- */
app.get('/medicines', requireRole('pharmacy', 'admin', 'doctor', 'nurse'), asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.q) {
    const rx = new RegExp(String(req.query.q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ name: rx }, { genericName: rx }];
  }
  if (req.query.low === 'true') filter.$expr = { $lte: ['$stock', '$reorderLevel'] };
  if (req.query.expiring === 'true') filter.expiryDate = { $lte: addDays(new Date(), EXPIRY_WARN_DAYS) };
  ok(res, await Medicine.find(filter).sort({ name: 1 }));
}));

const medicineSchema = z.object({
  name: z.string().min(1, 'Name is required'),
  genericName: z.string().optional(), category: z.string().optional(), form: z.string().optional(),
  strength: z.string().optional(), manufacturer: z.string().optional(),
  unitPrice: z.coerce.number().min(0, 'Unit price is required'),
  reorderLevel: z.coerce.number().min(0).optional(),
  stock: z.coerce.number().min(0).optional(),
  batchNo: z.string().optional(),
  expiryDate: z.string().optional(),
});
app.post('/medicines', requireRole('pharmacy'), validate({ body: medicineSchema }), asyncHandler(async (req, res) => {
  const { stock, batchNo, expiryDate, ...data } = req.body;
  const med = await Medicine.create({ ...data, stock: 0 });
  if (stock > 0) {
    if (!expiryDate) throw new HttpError(400, 'Opening stock needs an expiry date', { expiryDate: 'Required with opening stock' });
    await addBatch({ medicineId: med._id.toString(), batchNo: batchNo || 'OPENING', expiryDate: new Date(expiryDate), quantity: stock });
  }
  ok(res, await Medicine.findById(med._id), 'Medicine added', 201);
}));

app.patch('/medicines/:id', requireRole('pharmacy'), asyncHandler(async (req, res) => {
  const { addStock, batchNo, expiryDate, stock, ...rest } = req.body; // eslint-disable-line no-unused-vars
  let med = await Medicine.findByIdAndUpdate(req.params.id, { $set: rest }, { new: true, runValidators: true });
  if (!med) throw new HttpError(404, 'Medicine not found');
  if (addStock) {
    if (!expiryDate) throw new HttpError(400, 'Enter the batch expiry date', { expiryDate: 'Required' });
    med = await addBatch({ medicineId: med._id.toString(), batchNo: batchNo || `MAN-${Date.now().toString(36).toUpperCase()}`, expiryDate: new Date(expiryDate), quantity: Number(addStock) });
  }
  ok(res, med, addStock ? `Added ${addStock} to stock` : 'Medicine updated');
}));

app.get('/medicines/:id/batches', requireRole('pharmacy', 'admin'), asyncHandler(async (req, res) => {
  ok(res, await Batch.find({ medicineId: req.params.id }).sort({ expiryDate: 1 }));
}));

app.get('/batches/expiring', requireRole('pharmacy', 'admin'), asyncHandler(async (req, res) => {
  const days = Number(req.query.days || EXPIRY_WARN_DAYS);
  const batches = await Batch.find({ quantity: { $gt: 0 }, expiryDate: { $lte: addDays(new Date(), days) } }).sort({ expiryDate: 1 }).lean();
  const meds = await Medicine.find({ _id: { $in: batches.map((b) => b.medicineId) } }).select('name unitPrice').lean();
  const byId = Object.fromEntries(meds.map((m) => [m._id.toString(), m]));
  ok(res, batches.map((b) => ({ ...b, medicineName: byId[b.medicineId]?.name, value: round2((byId[b.medicineId]?.unitPrice || 0) * b.quantity), expired: b.expiryDate < new Date() })));
}));

/** Remove an expired batch from stock (write-off). */
app.post('/batches/:id/write-off', requireRole('pharmacy'), asyncHandler(async (req, res) => {
  const batch = await Batch.findById(req.params.id);
  if (!batch) throw new HttpError(404, 'Batch not found');
  const qty = batch.quantity;
  batch.quantity = 0;
  await batch.save();
  await syncStock(batch.medicineId);
  publish('stock.written-off', { batchNo: batch.batchNo, medicineId: batch.medicineId, quantity: qty, by: req.user.name });
  ok(res, batch, `Batch ${batch.batchNo} written off`);
}));

/* ---------------- Suppliers ---------------- */
app.get('/suppliers', requireRole('pharmacy', 'admin'), asyncHandler(async (_req, res) => ok(res, await Supplier.find().sort({ name: 1 }))));
app.post('/suppliers', requirePerm('pharmacy.purchase'), asyncHandler(async (req, res) => ok(res, await Supplier.create(req.body), 'Supplier added', 201)));
app.patch('/suppliers/:id', requirePerm('pharmacy.purchase'), asyncHandler(async (req, res) => {
  const s = await Supplier.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
  if (!s) throw new HttpError(404, 'Supplier not found');
  ok(res, s, 'Supplier updated');
}));

/* ---------------- Purchase orders ---------------- */
app.get('/purchase-orders', requireRole('pharmacy', 'admin'), asyncHandler(async (req, res) => {
  const filter = req.query.status ? { status: { $in: String(req.query.status).split(',') } } : {};
  ok(res, await PurchaseOrder.find(filter).sort({ createdAt: -1 }).limit(300));
}));

const poSchema = z.object({
  supplierId: z.string().min(1, 'Choose a supplier'),
  items: z.array(z.object({ medicineId: z.string(), quantity: z.coerce.number().int().min(1), unitCost: z.coerce.number().min(0) })).min(1, 'Add at least one item'),
  expectedDate: z.string().optional(),
  notes: z.string().optional(),
  status: z.enum(['draft', 'ordered']).default('ordered'),
  requestIds: z.array(z.string()).optional(),
});
app.post('/purchase-orders', requirePerm('pharmacy.purchase'), validate({ body: poSchema }), asyncHandler(async (req, res) => {
  const supplier = await Supplier.findById(req.body.supplierId);
  if (!supplier) throw new HttpError(400, 'Choose a supplier');
  const meds = await Medicine.find({ _id: { $in: req.body.items.map((i) => i.medicineId) } }).lean();
  const items = req.body.items.map((i) => ({ ...i, name: meds.find((m) => m._id.toString() === i.medicineId)?.name || 'Unknown' }));
  const po = await PurchaseOrder.create({
    poNo: await nextNumber('po', { prefix: 'PO-', yearly: true }), supplierId: supplier._id.toString(), supplierName: supplier.name,
    items, total: round2(items.reduce((s, i) => s + i.quantity * i.unitCost, 0)), status: req.body.status,
    expectedDate: req.body.expectedDate, notes: req.body.notes, createdBy: req.user.name,
  });
  if (req.body.requestIds?.length) await MedicineRequest.updateMany({ _id: { $in: req.body.requestIds } }, { status: 'ordered', poId: po._id.toString() });
  publish('po.created', { poId: po._id.toString(), poNo: po.poNo, supplierName: po.supplierName, total: po.total });
  ok(res, po, `Purchase order ${po.poNo} created`, 201);
}));

app.patch('/purchase-orders/:id/status', requirePerm('pharmacy.purchase'), asyncHandler(async (req, res) => {
  const po = await PurchaseOrder.findById(req.params.id);
  if (!po) throw new HttpError(404, 'Purchase order not found');
  if (!['ordered', 'cancelled'].includes(req.body.status)) throw new HttpError(400, 'Status must be ordered or cancelled');
  if (['received', 'cancelled'].includes(po.status)) throw new HttpError(400, `This order is already ${po.status}`);
  po.status = req.body.status;
  await po.save();
  ok(res, po, `Marked ${po.status}`);
}));

/** Goods receipt: each line needs a batch number and expiry. Adds stock. */
app.post('/purchase-orders/:id/receive', requirePerm('pharmacy.purchase'), validate({
  body: z.object({ lines: z.array(z.object({ medicineId: z.string(), quantity: z.coerce.number().int().min(1), batchNo: z.string().min(1, 'Batch number is required'), expiryDate: z.string().min(8, 'Expiry is required') })).min(1) }),
}), asyncHandler(async (req, res) => {
  const po = await PurchaseOrder.findById(req.params.id);
  if (!po) throw new HttpError(404, 'Purchase order not found');
  if (!['ordered', 'partially-received'].includes(po.status)) throw new HttpError(400, 'Only ordered purchase orders can be received');
  for (const line of req.body.lines) {
    const item = po.items.find((i) => i.medicineId === line.medicineId);
    if (!item) throw new HttpError(400, 'A line is not part of this order');
    if (item.received + line.quantity > item.quantity) throw new HttpError(400, `${item.name}: receiving more than ordered`);
    if (new Date(line.expiryDate) <= new Date()) throw new HttpError(400, `${item.name}: batch ${line.batchNo} is already expired`);
  }
  for (const line of req.body.lines) {
    const item = po.items.find((i) => i.medicineId === line.medicineId);
    item.received += line.quantity;
    await addBatch({ ...line, expiryDate: new Date(line.expiryDate), unitCost: item.unitCost, supplierId: po.supplierId, poId: po._id.toString() });
  }
  po.receipts.push({ at: new Date(), by: req.user.name, lines: req.body.lines });
  po.status = po.items.every((i) => i.received >= i.quantity) ? 'received' : 'partially-received';
  po.markModified('items');
  await po.save();
  if (po.status === 'received') await MedicineRequest.updateMany({ poId: po._id.toString() }, { status: 'received' });
  publish('po.received', { poId: po._id.toString(), poNo: po.poNo, status: po.status });
  ok(res, po, po.status === 'received' ? 'All items received and added to stock' : 'Partial receipt saved');
}));

/* ---------------- Stock requests ---------------- */
app.post('/requests', requireRole('pharmacy'), asyncHandler(async (req, res) => {
  const r = await MedicineRequest.create({ ...req.body, requestedBy: req.user.name, status: 'requested' });
  publish('stock.requested', { requestId: r._id.toString(), medicineName: r.medicineName, quantity: r.quantity, urgency: r.urgency });
  ok(res, r, 'Request raised', 201);
}));
app.get('/requests', requireRole('pharmacy', 'admin'), asyncHandler(async (_req, res) => ok(res, await MedicineRequest.find().sort({ createdAt: -1 }))));
app.patch('/requests/:id', requireRole('pharmacy', 'admin'), asyncHandler(async (req, res) => {
  const r = await MedicineRequest.findByIdAndUpdate(req.params.id, { status: req.body.status }, { new: true, runValidators: true });
  if (!r) throw new HttpError(404, 'Request not found');
  ok(res, r, `Marked as ${r.status}`);
}));

/* ---------------- Billing (first-expiry-first-out) ---------------- */
async function takeFromBatches(medicineId, qty) {
  const batches = await Batch.find({ medicineId, quantity: { $gt: 0 }, expiryDate: { $gt: new Date() } }).sort({ expiryDate: 1 });
  const available = batches.reduce((s, b) => s + b.quantity, 0);
  if (available < qty) return null;
  const used = [];
  let left = qty;
  for (const b of batches) {
    if (!left) break;
    const take = Math.min(left, b.quantity);
    // atomic per batch: only decrement if still enough
    const updated = await Batch.findOneAndUpdate({ _id: b._id, quantity: { $gte: take } }, { $inc: { quantity: -take } }, { new: true });
    if (!updated) throw new HttpError(409, 'Stock changed while billing. Try again.');
    used.push({ batchId: b._id, batchNo: b.batchNo, quantity: take, expiryDate: b.expiryDate });
    left -= take;
  }
  return used;
}

app.post('/bills', requireRole('pharmacy'), asyncHandler(async (req, res) => {
  const lines = (req.body.items || []).filter((i) => i.medicineId && Number(i.quantity) > 0);
  if (!lines.length) throw new HttpError(400, 'Add at least one medicine to the bill');
  const discountReq = Number(req.body.discount || 0);
  if (discountReq > 0 && !hasPerm(req.user, 'pharmacy.discount')) throw new HttpError(403, 'Your role is not allowed to give discounts');

  const taken = []; // for rollback
  const items = [];
  try {
    for (const line of lines) {
      const med = await Medicine.findById(line.medicineId);
      if (!med) throw new HttpError(400, 'Medicine not found');
      const qty = Number(line.quantity);
      const used = await takeFromBatches(med._id.toString(), qty);
      if (!used) throw new HttpError(400, `Only ${med.stock} of ${med.name} left in stock (excluding expired)`);
      taken.push(...used);
      items.push({ medicineId: med._id.toString(), name: med.name, quantity: qty, unitPrice: med.unitPrice, total: round2(med.unitPrice * qty), batches: used.map(({ batchNo, quantity, expiryDate }) => ({ batchNo, quantity, expiryDate })) });
    }
  } catch (err) {
    await Promise.all(taken.map((t) => Batch.findByIdAndUpdate(t.batchId, { $inc: { quantity: t.quantity } })));
    throw err;
  }
  await Promise.all([...new Set(items.map((i) => i.medicineId))].map(syncStock));

  const subtotal = round2(items.reduce((s, i) => s + i.total, 0));
  const discount = Math.min(discountReq, subtotal);
  const tax = round2((subtotal - discount) * GST_RATE);
  const bill = await Bill.create({
    ...req.body, items, subtotal, discount, tax, total: round2(subtotal - discount + tax), createdBy: req.user.name,
    billNo: await nextNumber('pharmacy-bill', { prefix: 'PH-', yearly: true }),
  });
  if (bill.prescriptionId) {
    await callService(CLINICAL_SERVICE, `/internal/prescriptions/${bill.prescriptionId}/dispensed`, { method: 'PATCH', body: { billId: bill._id.toString() } }).catch(() => {});
  }
  publish('pharmacy.billed', {
    billId: bill._id.toString(), billNo: bill.billNo, patientId: bill.patientId, patientName: bill.patientName, patientNo: bill.patientNo,
    items: bill.items.map((i) => ({ description: i.name, qty: i.quantity, unitPrice: i.unitPrice, amount: i.total })),
    subtotal: bill.subtotal, discount: bill.discount, tax: bill.tax, total: bill.total, paymentMode: bill.paymentMode,
  });
  ok(res, bill, `Bill ${bill.billNo} generated`, 201);
}));

app.get('/bills', requireRole('pharmacy', 'admin'), asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.from) filter.createdAt = { $gte: new Date(req.query.from) };
  ok(res, await Bill.find(filter).sort({ createdAt: -1 }).limit(500));
}));
app.get('/internal/bills/:id', requireInternal, asyncHandler(async (req, res) => {
  const bill = await Bill.findById(req.params.id);
  if (!bill) throw new HttpError(404, 'Bill not found');
  ok(res, bill);
}));

app.get('/stats', requireRole('admin'), asyncHandler(async (_req, res) => {
  const today = startOfDay();
  const week = addDays(today, -6);
  const [lowStock, medicines, expiring, revenueToday, revenueByDay] = await Promise.all([
    Medicine.countDocuments({ $expr: { $lte: ['$stock', '$reorderLevel'] } }),
    Medicine.countDocuments(),
    Batch.countDocuments({ quantity: { $gt: 0 }, expiryDate: { $lte: addDays(new Date(), EXPIRY_WARN_DAYS) } }),
    Bill.aggregate([{ $match: { createdAt: { $gte: today } } }, { $group: { _id: null, total: { $sum: '$total' } } }]),
    Bill.aggregate([
      { $match: { createdAt: { $gte: week } } },
      { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: REPORT_TZ } }, total: { $sum: '$total' } } },
    ]),
  ]);
  ok(res, { lowStock, medicines, expiring, revenueToday: revenueToday[0]?.total || 0, revenueByDay });
}));

finalize(app);

/* ---------------- Background job: daily expiry scan (all hospitals) ---------------- */
async function expiryScan() {
  const soon = addDays(new Date(), EXPIRY_WARN_DAYS);
  const batches = await runUnscoped(() => Batch.find({ quantity: { $gt: 0 }, expiryDate: { $lte: soon } }).lean());
  const byTenant = {};
  batches.forEach((b) => { (byTenant[b.tenantId] = byTenant[b.tenantId] || []).push(b); });
  for (const [tenantId, list] of Object.entries(byTenant)) {
    await runWithTenant(tenantId, () => publish('stock.expiring', {
      count: list.length, expired: list.filter((b) => b.expiryDate < new Date()).length,
      batches: list.slice(0, 20).map((b) => ({ batchNo: b.batchNo, medicineId: b.medicineId, expiryDate: b.expiryDate, quantity: b.quantity })),
    }));
  }
  return { tenants: Object.keys(byTenant).length, batches: batches.length };
}

/* ---------------- Seed ---------------- */
async function seed(tenantId, { demo }) {
  await runWithTenant(tenantId, async () => {
    if (await Medicine.countDocuments()) return;
    const inMonths = (m) => addDays(new Date(), Math.round(m * 30));
    const meds = [
      ['Paracetamol 650', 'Paracetamol', 'Analgesic', 'tablet', '650 mg', 'Micro Labs', 2.1, 20, [[300, 20], [120, 1.5]]],
      ['Amoxicillin 500', 'Amoxicillin', 'Antibiotic', 'capsule', '500 mg', 'Cipla', 6.5, 20, [[180, 12]]],
      ['Atorvastatin 20', 'Atorvastatin', 'Cardiac', 'tablet', '20 mg', 'Sun Pharma', 8.75, 20, [[95, 20]]],
      ['Metformin 500', 'Metformin', 'Diabetes', 'tablet', '500 mg', 'USV', 3.2, 20, [[260, 18]]],
      ['Ondansetron 4', 'Ondansetron', 'Antiemetic', 'tablet', '4 mg', 'Intas', 5.4, 30, [[14, 10]]],
      ['Salbutamol Inhaler', 'Salbutamol', 'Respiratory', 'inhaler', '100 mcg', 'Cipla', 145, 10, [[22, 14]]],
      ['Cetirizine 10', 'Cetirizine', 'Antihistamine', 'tablet', '10 mg', "Dr. Reddy's", 1.8, 20, [[300, 30]]],
      ['Pantoprazole 40', 'Pantoprazole', 'Gastro', 'tablet', '40 mg', 'Alkem', 7.9, 40, [[8, 0.8]]],
      ['Ibuprofen Syrup', 'Ibuprofen', 'Paediatric', 'syrup', '100 mg/5 ml', 'Abbott', 62, 15, [[40, 9]]],
      ['Aspirin 75', 'Aspirin', 'Cardiac', 'tablet', '75 mg', 'USV', 0.9, 30, [[400, 24]]],
      ['Warfarin 5', 'Warfarin', 'Anticoagulant', 'tablet', '5 mg', 'Cipla', 4.2, 20, [[60, 16]]],
    ];
    for (const [name, genericName, category, form, strength, manufacturer, unitPrice, reorderLevel, batches] of meds) {
      const med = await Medicine.create({ name, genericName, category, form, strength, manufacturer, unitPrice, reorderLevel, stock: 0 });
      if (demo) {
        for (const [i, [qty, months]] of batches.entries()) {
          await Batch.create({ medicineId: med._id.toString(), batchNo: `${name.slice(0, 3).toUpperCase()}${24 + i}${String(qty).padStart(3, '0')}`, expiryDate: inMonths(months), quantity: qty });
        }
        await syncStock(med._id.toString());
      }
    }
    if (demo) {
      await Supplier.insertMany([
        { name: 'Kerala Medical Distributors', contactPerson: 'Suresh P', phone: '0484 255 1100', email: 'orders@kmd.example', gstin: '32ABCDE1234F1Z5' },
        { name: 'Southern Pharma Agencies', contactPerson: 'Nisha R', phone: '0484 266 4422', email: 'sales@spa.example', gstin: '32FGHIJ5678K1Z2' },
      ]);
    }
    console.log(`[pharmacy-service] seeded medicines for ${tenantId}`);
  });
}

if (require.main === module) {
  start(app, {
    name: 'pharmacy-service',
    port: process.env.PORT || 4005,
    mongoName: 'medihome_pharmacy',
    onReady: async () => {
      subscribe('pharmacy.tenants', ['tenant.created'], (e) => seed(e.data.tenantId, { demo: false }));
      await seed(DEFAULT_TENANT, { demo: process.env.SEED_DEMO !== 'false' });
      await jobs.every('pharmacy-expiry-scan', 24 * 60 * 60 * 1000, expiryScan);
    },
  });
}

module.exports = { app, expiryScan };
