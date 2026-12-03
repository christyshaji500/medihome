require('../../common/tracing');
const mongoose = require('mongoose');
const {
  createApp, finalize, start, asyncHandler, HttpError, ok, requireRole, requirePerm, requireInternal, callService,
  startOfDay, nextNumber, runWithTenant, DEFAULT_TENANT,
} = require('../../common');
const { publish, subscribe } = require('../../common/events');
const { validate, z } = require('../../common/validate');

const PATIENT_SERVICE = process.env.PATIENT_SERVICE_URL || 'http://localhost:4003';
const HOSPITAL_SERVICE = process.env.HOSPITAL_SERVICE_URL || 'http://localhost:4002';
const CLINICAL = ['doctor', 'nurse', 'op', 'admin'];

/* ---------------- Models ---------------- */
const Ward = mongoose.model('Ward', new mongoose.Schema({
  name: { type: String, required: [true, 'Ward name is required'], trim: true },
  type: { type: String, enum: ['general', 'semi-private', 'private', 'icu', 'paediatric', 'maternity'], default: 'general' },
  floor: String,
  dailyRate: { type: Number, required: [true, 'Daily rate is required'], min: 0 },
  nursingRate: { type: Number, default: 0, min: 0 },
}, { timestamps: true }).index({ tenantId: 1, name: 1 }, { unique: true }));

const Bed = mongoose.model('Bed', new mongoose.Schema({
  wardId: { type: String, required: true, index: true },
  wardName: String,
  number: { type: String, required: [true, 'Bed number is required'] },
  status: { type: String, enum: ['available', 'occupied', 'cleaning', 'maintenance', 'reserved'], default: 'available' },
  admissionId: String,
}, { timestamps: true }).index({ tenantId: 1, wardId: 1, number: 1 }, { unique: true }));

const vitals = { bpSystolic: Number, bpDiastolic: Number, pulse: Number, temperature: Number, spo2: Number, respRate: Number, sugar: Number, painScore: Number };
const Admission = mongoose.model('Admission', new mongoose.Schema({
  admissionNo: String,
  patientId: { type: String, required: true, index: true },
  patientName: String,
  patientNo: String,
  doctorId: { type: String, required: true, index: true },
  doctorName: String,
  department: String,
  bedId: String,
  bedLabel: String,
  wardId: String,
  wardName: String,
  dailyRate: Number,
  nursingRate: Number,
  admittedAt: { type: Date, default: Date.now },
  reason: { type: String, required: [true, 'Reason for admission is required'] },
  diagnosis: String,
  status: { type: String, enum: ['admitted', 'discharged'], default: 'admitted', index: true },
  transfers: [{ from: String, to: String, at: Date, by: String, _id: false }],
  rounds: [{ doctorName: String, note: String, plan: String, at: Date }],
  nursing: [{ nurseName: String, vitals, note: String, at: Date }],
  dischargedAt: Date,
  dischargeSummary: {
    finalDiagnosis: String, treatment: String, procedures: String, medications: String, advice: String, followUp: String,
    condition: { type: String, enum: ['improved', 'stable', 'referred', 'lama', 'expired'] },
    text: String, aiDrafted: Boolean, approvedBy: String,
  },
}, { timestamps: true }));

const app = createApp('ipd-service');
const daysBetween = (a, b) => Math.max(1, Math.ceil((new Date(b) - startOfDay(a)) / 86400000));

/* ---------------- Wards & beds ---------------- */
app.get('/wards', requireRole(...CLINICAL), asyncHandler(async (_req, res) => ok(res, await Ward.find().sort({ name: 1 }))));
app.post('/wards', requireRole('admin'), validate({
  body: z.object({ name: z.string().min(1, 'Ward name is required'), type: z.string().optional(), floor: z.string().optional(), dailyRate: z.coerce.number().min(0), nursingRate: z.coerce.number().min(0).optional(), beds: z.coerce.number().int().min(0).max(100).default(0), prefix: z.string().optional() }),
}), asyncHandler(async (req, res) => {
  const { beds, prefix, ...data } = req.body;
  const ward = await Ward.create(data);
  if (beds) await Bed.insertMany(Array.from({ length: beds }, (_, i) => ({ wardId: ward._id.toString(), wardName: ward.name, number: `${prefix || ward.name.slice(0, 1).toUpperCase()}-${String(i + 1).padStart(2, '0')}` })));
  ok(res, ward, `${ward.name} added${beds ? ` with ${beds} beds` : ''}`, 201);
}));
app.patch('/wards/:id', requireRole('admin'), asyncHandler(async (req, res) => {
  const ward = await Ward.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
  if (!ward) throw new HttpError(404, 'Ward not found');
  if (req.body.name) await Bed.updateMany({ wardId: ward._id.toString() }, { wardName: ward.name });
  ok(res, ward, 'Ward updated');
}));
app.post('/wards/:id/beds', requireRole('admin'), validate({ body: z.object({ number: z.string().min(1) }) }), asyncHandler(async (req, res) => {
  const ward = await Ward.findById(req.params.id);
  if (!ward) throw new HttpError(404, 'Ward not found');
  ok(res, await Bed.create({ wardId: ward._id.toString(), wardName: ward.name, number: req.body.number }), 'Bed added', 201);
}));

/** Bed map grouped by ward. */
app.get('/beds', requireRole(...CLINICAL), asyncHandler(async (_req, res) => {
  const [wards, beds, admissions] = await Promise.all([
    Ward.find().sort({ name: 1 }).lean(),
    Bed.find().sort({ number: 1 }).lean(),
    Admission.find({ status: 'admitted' }).select('patientName patientNo doctorName admittedAt bedId reason').lean(),
  ]);
  const byBed = Object.fromEntries(admissions.map((a) => [a.bedId, a]));
  const data = wards.map((w) => {
    const wb = beds.filter((b) => b.wardId === w._id.toString()).map((b) => ({ ...b, admission: byBed[b._id.toString()] || null }));
    return { ...w, beds: wb, occupied: wb.filter((b) => b.status === 'occupied').length, available: wb.filter((b) => b.status === 'available').length };
  });
  const total = beds.length;
  const occupied = beds.filter((b) => b.status === 'occupied').length;
  ok(res, { wards: data, total, occupied, available: beds.filter((b) => b.status === 'available').length, occupancy: total ? Math.round((occupied / total) * 100) : 0 });
}));

app.patch('/beds/:id/status', requireRole('nurse', 'admin', 'op'), validate({ body: z.object({ status: z.enum(['available', 'cleaning', 'maintenance', 'reserved']) }) }), asyncHandler(async (req, res) => {
  const bed = await Bed.findById(req.params.id);
  if (!bed) throw new HttpError(404, 'Bed not found');
  if (bed.status === 'occupied') throw new HttpError(400, 'Discharge or transfer the patient first');
  bed.status = req.body.status;
  await bed.save();
  publish('admission.updated', { bedId: bed._id.toString(), status: bed.status });
  ok(res, bed, `${bed.wardName} ${bed.number} is ${bed.status}`);
}));

/* ---------------- Admissions ---------------- */
app.post('/admissions', requirePerm('ipd.admit'), validate({
  body: z.object({ patientId: z.string().min(1, 'Choose a patient'), doctorId: z.string().min(1, 'Choose a doctor'), bedId: z.string().min(1, 'Choose a bed'), reason: z.string().min(3, 'Reason is required'), diagnosis: z.string().optional() }),
}), asyncHandler(async (req, res) => {
  if (await Admission.exists({ patientId: req.body.patientId, status: 'admitted' })) throw new HttpError(409, 'This patient is already admitted');
  const [patient, doctor] = await Promise.all([
    callService(PATIENT_SERVICE, `/internal/patients/${req.body.patientId}`).then((r) => r.data),
    callService(HOSPITAL_SERVICE, `/internal/doctors/${req.body.doctorId}`).then((r) => r.data),
  ]);
  // claim the bed atomically
  const bed = await Bed.findOneAndUpdate({ _id: req.body.bedId, status: { $in: ['available', 'reserved'] } }, { status: 'occupied' }, { new: true });
  if (!bed) throw new HttpError(409, 'That bed is no longer free');
  const ward = await Ward.findById(bed.wardId);
  try {
    const adm = await Admission.create({
      ...req.body, admissionNo: await nextNumber('admission', { prefix: 'ADM-', yearly: true }),
      patientName: patient.fullName, patientNo: patient.patientNo, doctorName: doctor.name, department: doctor.department,
      bedLabel: `${bed.wardName} · ${bed.number}`, wardId: bed.wardId, wardName: bed.wardName, dailyRate: ward.dailyRate, nursingRate: ward.nursingRate,
    });
    bed.admissionId = adm._id.toString();
    await bed.save();
    publish('admission.created', { admissionId: adm._id.toString(), admissionNo: adm.admissionNo, patientId: adm.patientId, patientName: adm.patientName, doctorId: adm.doctorId, bedLabel: adm.bedLabel });
    ok(res, adm, `${adm.patientName} admitted to ${adm.bedLabel}`, 201);
  } catch (err) {
    await Bed.updateOne({ _id: bed._id }, { status: 'available', $unset: { admissionId: 1 } });
    throw err;
  }
}));

app.get('/admissions', requireRole(...CLINICAL, 'patient'), asyncHandler(async (req, res) => {
  const filter = {};
  if (req.user.role === 'patient') filter.patientId = req.user.profileId;
  else if (req.user.role === 'doctor' && req.query.mine !== 'false') filter.doctorId = req.user.profileId;
  filter.status = req.query.status || (req.user.role === 'patient' ? { $in: ['admitted', 'discharged'] } : 'admitted');
  if (req.query.patientId) filter.patientId = req.query.patientId;
  ok(res, await Admission.find(filter).sort({ admittedAt: -1 }).limit(300));
}));

app.get('/admissions/:id', requireRole(...CLINICAL, 'patient'), asyncHandler(async (req, res) => {
  const adm = await Admission.findById(req.params.id);
  if (!adm) throw new HttpError(404, 'Admission not found');
  if (req.user.role === 'patient' && adm.patientId !== req.user.profileId) throw new HttpError(403, 'Not your admission');
  ok(res, { ...adm.toJSON(), days: daysBetween(adm.admittedAt, adm.dischargedAt || new Date()) });
}));

app.post('/admissions/:id/rounds', requireRole('doctor'), validate({ body: z.object({ note: z.string().min(2, 'Write a note'), plan: z.string().optional(), diagnosis: z.string().optional() }) }), asyncHandler(async (req, res) => {
  const adm = await Admission.findOne({ _id: req.params.id, status: 'admitted' });
  if (!adm) throw new HttpError(404, 'Admission not found');
  adm.rounds.push({ doctorName: req.user.name, note: req.body.note, plan: req.body.plan, at: new Date() });
  if (req.body.diagnosis) adm.diagnosis = req.body.diagnosis;
  await adm.save();
  publish('admission.updated', { admissionId: adm._id.toString(), doctorId: adm.doctorId });
  ok(res, adm, 'Round note saved');
}));

app.post('/admissions/:id/nursing', requireRole('nurse', 'doctor'), validate({
  body: z.object({
    vitals: z.object(Object.fromEntries(Object.keys(vitals).map((k) => [k, z.coerce.number().optional()]))).optional(),
    note: z.string().optional(),
  }),
}), asyncHandler(async (req, res) => {
  const adm = await Admission.findOne({ _id: req.params.id, status: 'admitted' });
  if (!adm) throw new HttpError(404, 'Admission not found');
  if (!req.body.note && !Object.values(req.body.vitals || {}).some((v) => v !== undefined)) throw new HttpError(400, 'Enter vitals or a note');
  adm.nursing.push({ nurseName: req.user.name, vitals: req.body.vitals, note: req.body.note, at: new Date() });
  await adm.save();
  publish('admission.updated', { admissionId: adm._id.toString(), doctorId: adm.doctorId });
  ok(res, adm, 'Nursing note saved');
}));

app.post('/admissions/:id/transfer', requireRole('nurse', 'op', 'admin', 'doctor'), validate({ body: z.object({ bedId: z.string().min(1, 'Choose a bed') }) }), asyncHandler(async (req, res) => {
  const adm = await Admission.findOne({ _id: req.params.id, status: 'admitted' });
  if (!adm) throw new HttpError(404, 'Admission not found');
  const bed = await Bed.findOneAndUpdate({ _id: req.body.bedId, status: { $in: ['available', 'reserved'] } }, { status: 'occupied', admissionId: adm._id.toString() }, { new: true });
  if (!bed) throw new HttpError(409, 'That bed is no longer free');
  await Bed.updateOne({ _id: adm.bedId }, { status: 'cleaning', $unset: { admissionId: 1 } });
  const ward = await Ward.findById(bed.wardId);
  adm.transfers.push({ from: adm.bedLabel, to: `${bed.wardName} · ${bed.number}`, at: new Date(), by: req.user.name });
  Object.assign(adm, { bedId: bed._id.toString(), bedLabel: `${bed.wardName} · ${bed.number}`, wardId: bed.wardId, wardName: bed.wardName, dailyRate: ward.dailyRate, nursingRate: ward.nursingRate });
  await adm.save();
  publish('admission.updated', { admissionId: adm._id.toString(), doctorId: adm.doctorId });
  ok(res, adm, `Moved to ${adm.bedLabel}`);
}));

app.post('/admissions/:id/discharge', requirePerm('ipd.discharge'), validate({
  body: z.object({
    finalDiagnosis: z.string().min(2, 'Final diagnosis is required'), treatment: z.string().optional(), procedures: z.string().optional(),
    medications: z.string().optional(), advice: z.string().optional(), followUp: z.string().optional(),
    condition: z.enum(['improved', 'stable', 'referred', 'lama', 'expired']).default('improved'),
    text: z.string().optional(), aiDrafted: z.boolean().optional(),
  }),
}), asyncHandler(async (req, res) => {
  const adm = await Admission.findOne({ _id: req.params.id, status: 'admitted' });
  if (!adm) throw new HttpError(404, 'Admission not found');
  if (req.user.role === 'doctor' && adm.doctorId !== req.user.profileId && req.query.override !== 'true') throw new HttpError(403, 'Only the treating doctor can discharge');
  adm.status = 'discharged';
  adm.dischargedAt = new Date();
  adm.dischargeSummary = { ...req.body, approvedBy: req.user.name };
  await adm.save();
  await Bed.updateOne({ _id: adm.bedId }, { status: 'cleaning', $unset: { admissionId: 1 } });
  const days = daysBetween(adm.admittedAt, adm.dischargedAt);
  publish('admission.discharged', {
    admissionId: adm._id.toString(), admissionNo: adm.admissionNo, patientId: adm.patientId, patientName: adm.patientName, patientNo: adm.patientNo,
    doctorId: adm.doctorId, wardName: adm.wardName, days, dailyRate: adm.dailyRate,
    extras: adm.nursingRate ? [{ description: `Nursing charges (${days} day${days > 1 ? 's' : ''})`, qty: days, unitPrice: adm.nursingRate }] : [],
  });
  ok(res, adm, `${adm.patientName} discharged after ${days} day${days > 1 ? 's' : ''}. Bed sent for cleaning.`);
}));

app.get('/stats', requireRole('admin'), asyncHandler(async (_req, res) => {
  const [beds, occupied, admittedToday, dischargedToday] = await Promise.all([
    Bed.countDocuments(), Bed.countDocuments({ status: 'occupied' }),
    Admission.countDocuments({ admittedAt: { $gte: startOfDay() } }), Admission.countDocuments({ dischargedAt: { $gte: startOfDay() } }),
  ]);
  ok(res, { beds, occupied, occupancy: beds ? Math.round((occupied / beds) * 100) : 0, admittedToday, dischargedToday });
}));

app.get('/internal/admissions/:id', requireInternal, asyncHandler(async (req, res) => {
  const adm = await Admission.findById(req.params.id);
  if (!adm) throw new HttpError(404, 'Admission not found');
  ok(res, { ...adm.toJSON(), days: daysBetween(adm.admittedAt, adm.dischargedAt || new Date()) });
}));

finalize(app);

async function seed(tenantId, { demo }) {
  await runWithTenant(tenantId, async () => {
    if (await Ward.countDocuments()) return;
    const wards = [
      { name: 'General Ward A', type: 'general', floor: '1st floor', dailyRate: 800, nursingRate: 300, beds: 10, prefix: 'GA' },
      { name: 'Semi-Private B', type: 'semi-private', floor: '2nd floor', dailyRate: 1800, nursingRate: 400, beds: 6, prefix: 'SB' },
      { name: 'Private Rooms', type: 'private', floor: '3rd floor', dailyRate: 3500, nursingRate: 500, beds: 4, prefix: 'PR' },
      { name: 'ICU', type: 'icu', floor: '2nd floor', dailyRate: 9000, nursingRate: 1500, beds: 4, prefix: 'ICU' },
    ];
    for (const { beds, prefix, ...w } of wards) {
      const ward = await Ward.create(w);
      await Bed.insertMany(Array.from({ length: beds }, (_, i) => ({ wardId: ward._id.toString(), wardName: ward.name, number: `${prefix}-${String(i + 1).padStart(2, '0')}` })));
    }
    if (demo) {
      const b = await Bed.findOne({ wardName: 'General Ward A', number: 'GA-03' });
      b.status = 'cleaning';
      await b.save();
    }
    console.log(`[ipd-service] seeded wards and beds for ${tenantId}`);
  });
}

if (require.main === module) {
  start(app, {
    name: 'ipd-service',
    port: process.env.PORT || 4010,
    mongoName: 'medihome_ipd',
    onReady: async () => {
      subscribe('ipd.tenants', ['tenant.created'], (e) => seed(e.data.tenantId, { demo: false }));
      await seed(DEFAULT_TENANT, { demo: process.env.SEED_DEMO !== 'false' });
    },
  });
}

module.exports = { app, daysBetween };
