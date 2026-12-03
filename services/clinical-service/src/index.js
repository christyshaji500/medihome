require('../../common/tracing');
const mongoose = require('mongoose');
const {
  createApp, finalize, start, asyncHandler, HttpError, ok, requireRole, requireInternal, callService,
  nextNumber, runWithTenant, DEFAULT_TENANT,
} = require('../../common');
const { publish, subscribe } = require('../../common/events');
const { validate, z } = require('../../common/validate');

const PATIENT_SERVICE = process.env.PATIENT_SERVICE_URL || 'http://localhost:4003';
const HOSPITAL_SERVICE = process.env.HOSPITAL_SERVICE_URL || 'http://localhost:4002';

/* ---------------- Models ---------------- */
const medicineLine = new mongoose.Schema({
  name: { type: String, required: true },
  medicineId: String,
  dosage: String, // 500 mg
  frequency: String, // 1-0-1
  days: Number,
  quantity: { type: Number, default: 1 },
  instructions: String, // after food
}, { _id: false });

const Prescription = mongoose.model('Prescription', new mongoose.Schema({
  rxNo: String,
  patientId: { type: String, required: true, index: true },
  patientName: String,
  patientNo: String,
  doctorId: { type: String, required: true, index: true },
  doctorName: String,
  department: String,
  appointmentId: String,
  admissionId: String,
  diagnosis: { type: String, required: [true, 'Diagnosis is required'] },
  medicines: [medicineLine],
  advice: String,
  followUpDate: Date,
  referral: { department: String, note: String },
  interactionWarnings: [String],
  status: { type: String, enum: ['pending', 'dispensed'], default: 'pending' },
  billId: String,
}, { timestamps: true }));

/** Price list and report template for each test. */
const LabCatalog = mongoose.model('LabCatalog', new mongoose.Schema({
  name: { type: String, required: [true, 'Test name is required'], trim: true },
  code: String,
  sampleType: { type: String, default: 'Blood' },
  price: { type: Number, required: [true, 'Price is required'], min: 0 },
  turnaroundHours: { type: Number, default: 24 },
  parameters: [{ parameter: String, unit: String, range: String, _id: false }],
  active: { type: Boolean, default: true },
}, { timestamps: true }).index({ tenantId: 1, name: 1 }, { unique: true }));

const LabTest = mongoose.model('LabTest', new mongoose.Schema({
  testNo: String,
  catalogId: String,
  patientId: { type: String, required: true, index: true },
  patientName: String,
  patientNo: String,
  doctorId: { type: String, required: true, index: true },
  doctorName: String,
  admissionId: String,
  testName: { type: String, required: [true, 'Test name is required'] },
  sampleType: String,
  price: { type: Number, default: 0 },
  priority: { type: String, enum: ['routine', 'urgent'], default: 'routine' },
  clinicalNotes: String,
  status: { type: String, enum: ['ordered', 'sample-collected', 'in-progress', 'completed'], default: 'ordered' },
  sampleCollectedAt: Date,
  result: String,
  report: {
    summary: String,
    values: [{ parameter: String, value: String, unit: String, range: String, flag: String, _id: false }],
    technician: String,
    reportedAt: Date,
  },
}, { timestamps: true }));

const app = createApp('clinical-service');

async function patientInfo(patientId) {
  const p = (await callService(PATIENT_SERVICE, `/internal/patients/${patientId}`)).data;
  return { patientName: p.fullName || `${p.firstName} ${p.lastName || ''}`.trim(), patientNo: p.patientNo, allergies: p.allergies };
}
async function doctorInfo(user) {
  const d = await callService(HOSPITAL_SERVICE, `/internal/doctors/${user.profileId}`).then((r) => r.data).catch(() => null);
  return { doctorId: user.profileId, doctorName: d?.name || user.name, department: d?.department };
}

/* ---------------- Prescriptions ---------------- */
const rxSchema = z.object({
  patientId: z.string().min(1, 'Choose a patient'),
  appointmentId: z.string().optional(),
  admissionId: z.string().optional(),
  diagnosis: z.string().min(2, 'Diagnosis is required'),
  medicines: z.array(z.object({
    name: z.string(), medicineId: z.string().optional(), dosage: z.string().optional(), frequency: z.string().optional(),
    days: z.coerce.number().optional(), quantity: z.coerce.number().optional(), instructions: z.string().optional(),
  })).default([]),
  advice: z.string().optional(),
  followUpDate: z.string().optional(),
  referral: z.object({ department: z.string(), note: z.string().optional() }).optional(),
  interactionWarnings: z.array(z.string()).optional(),
});
app.post('/prescriptions', requireRole('doctor'), validate({ body: rxSchema }), asyncHandler(async (req, res) => {
  const medicines = req.body.medicines.filter((m) => m.name);
  if (!medicines.length && !req.body.referral?.department) throw new HttpError(400, 'Add at least one medicine or a referral');
  const patient = await patientInfo(req.body.patientId);
  const doctor = await doctorInfo(req.user);
  const rx = await Prescription.create({
    ...req.body, medicines, patientName: patient.patientName, patientNo: patient.patientNo, ...doctor,
    rxNo: await nextNumber('rx', { prefix: 'RX-' }), status: 'pending',
  });
  publish('prescription.created', {
    prescriptionId: rx._id.toString(), rxNo: rx.rxNo, patientId: rx.patientId, patientName: rx.patientName,
    doctorName: rx.doctorName, medicines: rx.medicines.length, referral: rx.referral?.department,
  });
  ok(res, rx, 'Prescription saved', 201);
}));

app.get('/prescriptions', requireRole('doctor', 'pharmacy', 'admin', 'nurse'), asyncHandler(async (req, res) => {
  const filter = {};
  if (req.user.role === 'doctor') filter.doctorId = req.user.profileId;
  if (req.query.status) filter.status = req.query.status;
  if (req.query.patientId) filter.patientId = req.query.patientId;
  if (req.query.admissionId) filter.admissionId = req.query.admissionId;
  ok(res, await Prescription.find(filter).sort({ createdAt: -1 }).limit(300));
}));

app.get('/prescriptions/:id', requireRole('doctor', 'pharmacy', 'admin', 'nurse'), asyncHandler(async (req, res) => {
  const rx = await Prescription.findById(req.params.id);
  if (!rx) throw new HttpError(404, 'Prescription not found');
  ok(res, rx);
}));

/* ---------------- Lab catalogue (admin) ---------------- */
app.get('/catalog', requireRole(), asyncHandler(async (req, res) => {
  const filter = req.user.role === 'admin' && req.query.all === 'true' ? {} : { active: true };
  ok(res, await LabCatalog.find(filter).sort({ name: 1 }));
}));

const catalogSchema = z.object({
  name: z.string().min(2, 'Test name is required'),
  code: z.string().optional(),
  sampleType: z.string().optional(),
  price: z.coerce.number().min(0, 'Price is required'),
  turnaroundHours: z.coerce.number().optional(),
  parameters: z.array(z.object({ parameter: z.string(), unit: z.string().optional(), range: z.string().optional() })).optional(),
  active: z.boolean().optional(),
});
app.post('/catalog', requireRole('admin'), validate({ body: catalogSchema }), asyncHandler(async (req, res) => {
  ok(res, await LabCatalog.create(req.body), 'Test added to catalogue', 201);
}));
app.patch('/catalog/:id', requireRole('admin'), validate({ body: catalogSchema.partial() }), asyncHandler(async (req, res) => {
  const t = await LabCatalog.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
  if (!t) throw new HttpError(404, 'Test not found');
  ok(res, t, 'Test updated');
}));

/* ---------------- Lab tests ---------------- */
app.post('/labtests', requireRole('doctor'), asyncHandler(async (req, res) => {
  const tests = Array.isArray(req.body.tests) ? req.body.tests : [req.body];
  if (!req.body.patientId || !tests.length) throw new HttpError(400, 'Choose a patient and at least one test');
  const patient = await patientInfo(req.body.patientId);
  const doctor = await doctorInfo(req.user);
  const catalog = await LabCatalog.find({ active: true }).lean();
  const created = [];
  for (const t of tests) {
    const item = catalog.find((c) => (t.catalogId && c._id.toString() === t.catalogId) || c.name.toLowerCase() === String(t.testName).toLowerCase());
    const test = await LabTest.create({
      ...t,
      testName: item?.name || t.testName,
      catalogId: item?._id?.toString(),
      sampleType: item?.sampleType || t.sampleType,
      price: item?.price ?? Number(process.env.DEFAULT_LAB_PRICE || 300),
      patientId: req.body.patientId, admissionId: req.body.admissionId,
      patientName: patient.patientName, patientNo: patient.patientNo, doctorId: doctor.doctorId, doctorName: doctor.doctorName,
      testNo: await nextNumber('labtest', { prefix: 'LT-' }), status: 'ordered',
    });
    created.push(test);
    publish('labtest.ordered', {
      testId: test._id.toString(), testNo: test.testNo, testName: test.testName, price: test.price, priority: test.priority,
      patientId: test.patientId, patientName: test.patientName, patientNo: test.patientNo, doctorName: test.doctorName, admissionId: test.admissionId,
    });
  }
  ok(res, created, `${created.length} test${created.length > 1 ? 's' : ''} ordered`, 201);
}));

app.get('/labtests', requireRole('doctor', 'lab', 'admin', 'nurse'), asyncHandler(async (req, res) => {
  const filter = {};
  if (req.user.role === 'doctor') filter.doctorId = req.user.profileId;
  if (req.query.status) filter.status = { $in: String(req.query.status).split(',') };
  if (req.query.patientId) filter.patientId = req.query.patientId;
  ok(res, await LabTest.find(filter).sort({ priority: -1, createdAt: -1 }).limit(300));
}));

app.get('/labtests/:id', requireRole('doctor', 'lab', 'admin', 'nurse', 'patient'), asyncHandler(async (req, res) => {
  const test = await LabTest.findById(req.params.id);
  if (!test) throw new HttpError(404, 'Lab test not found');
  if (req.user.role === 'patient' && test.patientId !== req.user.profileId) throw new HttpError(403, 'Not your report');
  ok(res, test);
}));

// spec: PATCH api/lab/updatelabTest
app.patch('/labtests/:id', requireRole('lab'), asyncHandler(async (req, res) => {
  const test = await LabTest.findById(req.params.id);
  if (!test) throw new HttpError(404, 'Lab test not found');
  if (req.body.status) {
    test.status = req.body.status;
    if (req.body.status === 'sample-collected') test.sampleCollectedAt = new Date();
  }
  if (req.body.result !== undefined) test.result = req.body.result;
  await test.save();
  publish('labtest.status', { testId: test._id.toString(), testName: test.testName, status: test.status, patientId: test.patientId });
  ok(res, test, 'Test updated');
}));

// spec: POST api/lab/AddTestReport
app.post('/labtests/:id/report', requireRole('lab'), asyncHandler(async (req, res) => {
  const test = await LabTest.findById(req.params.id);
  if (!test) throw new HttpError(404, 'Lab test not found');
  test.report = {
    summary: req.body.summary,
    values: (req.body.values || []).filter((v) => v.parameter),
    technician: req.user.name,
    reportedAt: new Date(),
  };
  test.result = req.body.result || req.body.summary || test.result;
  test.status = 'completed';
  await test.save();
  publish('labtest.reported', {
    testId: test._id.toString(), testNo: test.testNo, testName: test.testName, patientId: test.patientId, patientName: test.patientName,
    doctorId: test.doctorId, doctorName: test.doctorName, abnormal: test.report.values.filter((v) => v.flag).length,
  });
  ok(res, test, 'Report added');
}));

/* ---------------- Records & stats ---------------- */
const records = async (patientId) => {
  const [prescriptions, labTests] = await Promise.all([
    Prescription.find({ patientId }).sort({ createdAt: -1 }),
    LabTest.find({ patientId }).sort({ createdAt: -1 }),
  ]);
  return { prescriptions, labTests };
};
app.get('/patients/:id/records', requireRole('doctor', 'admin', 'nurse'), asyncHandler(async (req, res) => ok(res, await records(req.params.id))));
app.get('/internal/patients/:id/records', requireInternal, asyncHandler(async (req, res) => ok(res, await records(req.params.id))));

app.get('/internal/prescriptions/:id', requireInternal, asyncHandler(async (req, res) => {
  const rx = await Prescription.findById(req.params.id);
  if (!rx) throw new HttpError(404, 'Prescription not found');
  ok(res, rx);
}));
app.get('/internal/labtests/:id', requireInternal, asyncHandler(async (req, res) => {
  const t = await LabTest.findById(req.params.id);
  if (!t) throw new HttpError(404, 'Lab test not found');
  ok(res, t);
}));
app.get('/internal/admissions/:id/clinical', requireInternal, asyncHandler(async (req, res) => {
  const [prescriptions, labTests] = await Promise.all([
    Prescription.find({ admissionId: req.params.id }).sort({ createdAt: 1 }).lean(),
    LabTest.find({ admissionId: req.params.id }).sort({ createdAt: 1 }).lean(),
  ]);
  ok(res, { prescriptions, labTests });
}));

app.patch('/internal/prescriptions/:id/dispensed', requireInternal, asyncHandler(async (req, res) => {
  const rx = await Prescription.findByIdAndUpdate(req.params.id, { status: 'dispensed', billId: req.body.billId }, { new: true });
  ok(res, rx);
}));

app.get('/stats', requireRole('admin'), asyncHandler(async (_req, res) => {
  const [pendingPrescriptions, pendingLabTests, completedLabTests] = await Promise.all([
    Prescription.countDocuments({ status: 'pending' }),
    LabTest.countDocuments({ status: { $ne: 'completed' } }),
    LabTest.countDocuments({ status: 'completed' }),
  ]);
  ok(res, { pendingPrescriptions, pendingLabTests, completedLabTests });
}));

finalize(app);

/* ---------------- Seed lab catalogue (per hospital) ---------------- */
const CATALOG = [
  { name: 'Complete Blood Count', code: 'CBC', price: 350, parameters: [['Haemoglobin', 'g/dL', '13.0 – 17.0'], ['Total WBC', '/µL', '4,000 – 11,000'], ['Platelets', 'lakh/µL', '1.5 – 4.5'], ['RBC', 'million/µL', '4.5 – 5.5']] },
  { name: 'Lipid Profile', code: 'LIPID', price: 600, parameters: [['Total cholesterol', 'mg/dL', '< 200'], ['LDL', 'mg/dL', '< 100'], ['HDL', 'mg/dL', '> 40'], ['Triglycerides', 'mg/dL', '< 150']] },
  { name: 'Fasting Blood Sugar', code: 'FBS', price: 120, parameters: [['Glucose (fasting)', 'mg/dL', '70 – 100']] },
  { name: 'HbA1c', code: 'HBA1C', price: 450, parameters: [['HbA1c', '%', '< 5.7']] },
  { name: 'Liver Function Test', code: 'LFT', price: 700, parameters: [['Total bilirubin', 'mg/dL', '0.3 – 1.2'], ['SGOT (AST)', 'U/L', '< 40'], ['SGPT (ALT)', 'U/L', '< 41'], ['Alkaline phosphatase', 'U/L', '40 – 129']] },
  { name: 'Kidney Function Test', code: 'KFT', price: 650, parameters: [['Urea', 'mg/dL', '15 – 40'], ['Creatinine', 'mg/dL', '0.7 – 1.3'], ['Uric acid', 'mg/dL', '3.5 – 7.2']] },
  { name: 'Thyroid Profile', code: 'TFT', price: 550, parameters: [['T3', 'ng/dL', '80 – 200'], ['T4', 'µg/dL', '5.1 – 14.1'], ['TSH', 'µIU/mL', '0.27 – 4.2']] },
  { name: 'Urine Routine', code: 'URINE', price: 150, sampleType: 'Urine', parameters: [['Colour', '', 'Pale yellow'], ['Protein', '', 'Nil'], ['Sugar', '', 'Nil'], ['Pus cells', '/hpf', '0 – 5']] },
  { name: 'ECG', code: 'ECG', price: 250, sampleType: 'Procedure', parameters: [['Rhythm', '', 'Sinus'], ['Heart rate', 'bpm', '60 – 100']] },
  { name: 'Chest X-Ray', code: 'CXR', price: 400, sampleType: 'Imaging', parameters: [['Findings', '', '']] },
];
async function seedCatalog(tenantId) {
  await runWithTenant(tenantId, async () => {
    if (await LabCatalog.countDocuments()) return;
    await LabCatalog.insertMany(CATALOG.map((c) => ({ ...c, parameters: c.parameters.map(([parameter, unit, range]) => ({ parameter, unit, range })) })));
    console.log(`[clinical-service] seeded lab catalogue for ${tenantId}`);
  });
}

if (require.main === module) {
  start(app, {
    name: 'clinical-service',
    port: process.env.PORT || 4004,
    mongoName: 'medihome_clinical',
    onReady: async () => {
      subscribe('clinical.tenants', ['tenant.created'], (e) => seedCatalog(e.data.tenantId));
      await seedCatalog(DEFAULT_TENANT);
    },
  });
}

module.exports = { app };
