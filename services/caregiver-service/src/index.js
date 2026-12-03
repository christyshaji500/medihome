require('../../common/tracing');
const mongoose = require('mongoose');
const {
  createApp, finalize, start, asyncHandler, HttpError, ok, requireRole, requirePerm, callService, withRetry,
  startOfDay, addDays, runWithTenant, runUnscoped, DEFAULT_TENANT, SYSTEM_HEADERS,
} = require('../../common');
const { publish, subscribe } = require('../../common/events');
const { validate, z } = require('../../common/validate');
const jobs = require('../../common/jobs');
const { withinFence, faceMatch, hoursBetween, shiftCharge, atTime } = require('./geo');

const AUTH_SERVICE = process.env.AUTH_SERVICE_URL || 'http://localhost:4001';
const PATIENT_SERVICE = process.env.PATIENT_SERVICE_URL || 'http://localhost:4003';
const DOCUMENT_SERVICE = process.env.DOCUMENT_SERVICE_URL || 'http://localhost:4009';
const LATE_MINUTES = Number(process.env.CARE_LATE_MINUTES || 15);
const MISSED_MINUTES = Number(process.env.CARE_MISSED_MINUTES || 120);
const SHIFT_HORIZON_DAYS = 14;
const MANAGERS = ['coordinator', 'admin'];

/* ---------------- Models ---------------- */
const Caregiver = mongoose.model('Caregiver', new mongoose.Schema({
  userId: String,
  name: { type: String, required: [true, 'Name is required'], trim: true },
  email: { type: String, required: true, lowercase: true, trim: true },
  phone: { type: String, required: [true, 'Phone is required'] },
  gender: { type: String, enum: ['male', 'female', 'other'] },
  qualification: String, // GNM nurse, ANM, trained attendant ...
  skills: [String],
  languages: [String],
  experienceYears: Number,
  payRatePerHour: Number,
  photoFileId: String, // registered face photo
  faceDescriptor: { type: [Number], select: false },
  faceRegisteredAt: Date,
  verified: { type: Boolean, default: false }, // documents / police verification checked
  status: { type: String, enum: ['active', 'inactive'], default: 'active' },
  rating: { avg: { type: Number, default: 0 }, count: { type: Number, default: 0 } },
}, { timestamps: true }));

const CarePackage = mongoose.model('CarePackage', new mongoose.Schema({
  name: { type: String, required: [true, 'Name is required'] },
  type: { type: String, enum: ['hourly', '12-hour', '24-hour', 'live-in'], required: true },
  unit: { type: String, enum: ['hour', 'shift', 'day'], required: true },
  rate: { type: Number, required: [true, 'Rate is required'], min: 0 },
  description: String,
  active: { type: Boolean, default: true },
}, { timestamps: true }));

const Assignment = mongoose.model('Assignment', new mongoose.Schema({
  patientId: { type: String, required: true, index: true },
  patientName: String,
  patientNo: String,
  caregiverId: { type: String, required: true, index: true },
  caregiverName: String,
  packageId: String,
  packageName: String,
  unit: String,
  rate: Number,
  address: { type: String, required: [true, 'Home address is required'] },
  location: { lat: { type: Number, required: true }, lng: { type: Number, required: true } },
  radiusMeters: { type: Number, default: 150 },
  startDate: { type: Date, required: true },
  endDate: Date,
  schedule: { days: [Number], start: String, end: String },
  tasks: [String],
  familyContact: String,
  notes: String,
  status: { type: String, enum: ['active', 'paused', 'ended'], default: 'active' },
}, { timestamps: true }));

const point = { at: Date, lat: Number, lng: Number, accuracy: Number, distanceMeters: Number, withinFence: Boolean, selfieFileId: String, faceDistance: Number, faceMatched: Boolean };
const Shift = mongoose.model('Shift', new mongoose.Schema({
  assignmentId: { type: String, required: true, index: true },
  caregiverId: { type: String, required: true, index: true },
  caregiverName: String,
  patientId: { type: String, index: true },
  patientName: String,
  scheduledStart: { type: Date, required: true, index: true },
  scheduledEnd: { type: Date, required: true },
  status: { type: String, enum: ['scheduled', 'checked-in', 'completed', 'missed', 'cancelled'], default: 'scheduled', index: true },
  checkIn: point,
  checkOut: point,
  hours: Number,
  late: Boolean,
  alerts: [{ kind: String, at: Date, _id: false }],
  tasks: [{ title: String, done: Boolean, doneAt: Date, note: String, _id: false }],
  billed: Boolean,
}, { timestamps: true }).index({ tenantId: 1, assignmentId: 1, scheduledStart: 1 }, { unique: true }));

const CareLog = mongoose.model('CareLog', new mongoose.Schema({
  shiftId: String,
  assignmentId: { type: String, index: true },
  patientId: { type: String, index: true },
  caregiverId: String,
  caregiverName: String,
  kind: { type: String, enum: ['vitals', 'medication', 'note', 'photo'], required: true },
  vitals: { bpSystolic: Number, bpDiastolic: Number, pulse: Number, temperature: Number, spo2: Number, sugar: Number, _id: false },
  medication: { name: String, dose: String, givenAt: Date, _id: false },
  note: String,
  photoFileId: String,
  at: { type: Date, default: Date.now },
}, { timestamps: true }));

const Incident = mongoose.model('Incident', new mongoose.Schema({
  shiftId: String,
  assignmentId: String,
  patientId: String,
  patientName: String,
  caregiverId: String,
  caregiverName: String,
  severity: { type: String, enum: ['low', 'medium', 'high', 'critical'], required: true },
  type: { type: String, enum: ['fall', 'medical', 'medication', 'behaviour', 'property', 'other'], required: true },
  description: { type: String, required: [true, 'Describe what happened'] },
  photoFileId: String,
  status: { type: String, enum: ['open', 'acknowledged', 'resolved'], default: 'open' },
  notes: [{ text: String, by: String, at: Date, _id: false }],
}, { timestamps: true }));

const Rating = mongoose.model('Rating', new mongoose.Schema({
  assignmentId: String, caregiverId: String, patientId: String, stars: { type: Number, min: 1, max: 5 }, comment: String,
}, { timestamps: true }));

const app = createApp('caregiver-service');
const fileUrl = (id) => (id ? callService(DOCUMENT_SERVICE, `/internal/files/${id}/url`).then((r) => r.data.url).catch(() => null) : null);
const myCaregiver = async (req) => {
  const c = await Caregiver.findById(req.user.profileId).select('+faceDescriptor');
  if (!c) throw new HttpError(404, 'Caregiver profile not found');
  return c;
};

/** Create shifts for an assignment from its weekly schedule for the next N days. */
async function generateShifts(a, fromDate = new Date(), days = SHIFT_HORIZON_DAYS) {
  if (a.status !== 'active') return 0;
  const tasks = (a.tasks || []).map((title) => ({ title, done: false }));
  let created = 0;
  for (let i = 0; i < days; i++) {
    const day = startOfDay(addDays(fromDate, i));
    if (day < startOfDay(a.startDate) || (a.endDate && day > a.endDate)) continue;
    if (!a.schedule.days.includes(day.getDay())) continue;
    const s = atTime(day, a.schedule.start);
    let e = atTime(day, a.schedule.end);
    if (e <= s) e = addDays(e, 1); // overnight / 24 h
    try {
      await Shift.create({
        assignmentId: a._id.toString(), caregiverId: a.caregiverId, caregiverName: a.caregiverName,
        patientId: a.patientId, patientName: a.patientName, scheduledStart: s, scheduledEnd: e, tasks,
      });
      created++;
    } catch (err) {
      if (err.code !== 11000) throw err; // already exists
    }
  }
  return created;
}

/* ---------------- Caregivers (coordinator) ---------------- */
app.get('/caregivers', requireRole(...MANAGERS), asyncHandler(async (req, res) => {
  const filter = req.query.status ? { status: req.query.status } : {};
  const list = await Caregiver.find(filter).sort({ name: 1 }).lean();
  ok(res, await Promise.all(list.map(async (c) => ({ ...c, photoUrl: await fileUrl(c.photoFileId), faceRegistered: Boolean(c.faceRegisteredAt) }))));
}));

app.post('/caregivers', requirePerm('care.manage'), validate({
  body: z.object({
    name: z.string().min(1, 'Name is required'), email: z.string().email('Enter a valid email'), phone: z.string().min(6, 'Phone is required'),
    gender: z.enum(['male', 'female', 'other']).optional(), qualification: z.string().optional(), skills: z.array(z.string()).optional(),
    languages: z.array(z.string()).optional(), experienceYears: z.coerce.number().optional(), payRatePerHour: z.coerce.number().optional(),
    password: z.string().min(6, 'At least 6 characters'), verified: z.boolean().optional(),
  }),
}), asyncHandler(async (req, res) => {
  const { password, ...data } = req.body;
  const c = await Caregiver.create(data);
  try {
    const user = await callService(AUTH_SERVICE, '/internal/users', { method: 'POST', body: { role: 'caregiver', email: c.email, password, name: c.name, phone: c.phone, profileId: c._id.toString() } });
    c.userId = user.data.id;
    await c.save();
  } catch (err) {
    await c.deleteOne();
    throw err;
  }
  ok(res, c, `${c.name} can now log in to the caregiver app`, 201);
}));

app.patch('/caregivers/:id', requirePerm('care.manage'), asyncHandler(async (req, res) => {
  const { faceDescriptor, userId, rating, ...update } = req.body; // eslint-disable-line no-unused-vars
  const c = await Caregiver.findByIdAndUpdate(req.params.id, update, { new: true, runValidators: true });
  if (!c) throw new HttpError(404, 'Caregiver not found');
  if (update.status) await callService(AUTH_SERVICE, `/internal/users/by-profile/${c._id}`, { method: 'PATCH', body: { blocked: update.status === 'inactive' } }).catch(() => {});
  ok(res, c, 'Caregiver updated');
}));

/** Reset a caregiver's registered face so they can enrol again. */
app.delete('/caregivers/:id/face', requirePerm('care.manage'), asyncHandler(async (req, res) => {
  await Caregiver.updateOne({ _id: req.params.id }, { $unset: { faceDescriptor: 1, faceRegisteredAt: 1, photoFileId: 1 } });
  ok(res, null, 'Face reset. The caregiver will be asked to register again.');
}));

/* ---------------- Packages ---------------- */
app.get('/packages', requireRole(...MANAGERS, 'patient'), asyncHandler(async (req, res) => {
  ok(res, await CarePackage.find(req.query.all === 'true' ? {} : { active: true }).sort({ rate: 1 }));
}));
app.post('/packages', requirePerm('care.manage'), asyncHandler(async (req, res) => ok(res, await CarePackage.create(req.body), 'Package added', 201)));
app.patch('/packages/:id', requirePerm('care.manage'), asyncHandler(async (req, res) => {
  const p = await CarePackage.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
  if (!p) throw new HttpError(404, 'Package not found');
  ok(res, p, 'Package updated');
}));

/* ---------------- Assignments ---------------- */
app.get('/assignments', requireRole(...MANAGERS), asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.status) filter.status = req.query.status;
  if (req.query.caregiverId) filter.caregiverId = req.query.caregiverId;
  if (req.query.patientId) filter.patientId = req.query.patientId;
  ok(res, await Assignment.find(filter).sort({ createdAt: -1 }));
}));

const assignmentSchema = z.object({
  patientId: z.string().min(1, 'Choose a patient'),
  caregiverId: z.string().min(1, 'Choose a caregiver'),
  packageId: z.string().min(1, 'Choose a package'),
  address: z.string().min(5, 'Home address is required'),
  location: z.object({ lat: z.coerce.number().min(-90).max(90), lng: z.coerce.number().min(-180).max(180) }),
  radiusMeters: z.coerce.number().min(30).max(2000).default(150),
  startDate: z.string().min(8, 'Choose a start date'),
  endDate: z.string().optional(),
  schedule: z.object({ days: z.array(z.number().int().min(0).max(6)).min(1, 'Choose at least one day'), start: z.string(), end: z.string() }),
  tasks: z.array(z.string()).default([]),
  familyContact: z.string().optional(),
  notes: z.string().optional(),
});
app.post('/assignments', requirePerm('care.manage'), validate({ body: assignmentSchema }), asyncHandler(async (req, res) => {
  const [patient, caregiver, pkg] = await Promise.all([
    callService(PATIENT_SERVICE, `/internal/patients/${req.body.patientId}`).then((r) => r.data),
    Caregiver.findById(req.body.caregiverId),
    CarePackage.findById(req.body.packageId),
  ]);
  if (!caregiver || caregiver.status !== 'active') throw new HttpError(400, 'Choose an active caregiver');
  if (!pkg) throw new HttpError(400, 'Choose a package');
  const a = await Assignment.create({
    ...req.body, startDate: new Date(req.body.startDate), endDate: req.body.endDate ? new Date(req.body.endDate) : undefined,
    patientName: patient.fullName, patientNo: patient.patientNo, caregiverName: caregiver.name,
    packageName: pkg.name, unit: pkg.unit, rate: pkg.rate,
  });
  const shifts = await generateShifts(a);
  publish('caregiver.assigned', { assignmentId: a._id.toString(), patientId: a.patientId, patientName: a.patientName, caregiverName: a.caregiverName });
  ok(res, a, `Assignment created with ${shifts} upcoming shifts`, 201);
}));

app.patch('/assignments/:id', requirePerm('care.manage'), asyncHandler(async (req, res) => {
  const a = await Assignment.findById(req.params.id);
  if (!a) throw new HttpError(404, 'Assignment not found');
  const { status, tasks, notes, familyContact, radiusMeters, endDate } = req.body;
  Object.assign(a, Object.fromEntries(Object.entries({ status, tasks, notes, familyContact, radiusMeters, endDate }).filter(([, v]) => v !== undefined)));
  await a.save();
  if (status && status !== 'active') {
    await Shift.updateMany({ assignmentId: a._id.toString(), status: 'scheduled', scheduledStart: { $gte: new Date() } }, { status: 'cancelled' });
  } else if (status === 'active') {
    await generateShifts(a);
  }
  ok(res, a, 'Assignment updated');
}));

/* ---------------- Shifts & live board (coordinator) ---------------- */
app.get('/shifts', requireRole(...MANAGERS), asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.date) { const d = startOfDay(new Date(req.query.date)); filter.scheduledStart = { $gte: d, $lt: addDays(d, 1) }; }
  if (req.query.status) filter.status = { $in: String(req.query.status).split(',') };
  if (req.query.assignmentId) filter.assignmentId = req.query.assignmentId;
  if (req.query.caregiverId) filter.caregiverId = req.query.caregiverId;
  ok(res, await Shift.find(filter).sort({ scheduledStart: -1 }).limit(300));
}));

app.get('/shifts/:id', requireRole(...MANAGERS), asyncHandler(async (req, res) => {
  const shift = await Shift.findById(req.params.id).lean();
  if (!shift) throw new HttpError(404, 'Shift not found');
  const [logs, incidents, assignment] = await Promise.all([
    CareLog.find({ shiftId: req.params.id }).sort({ at: 1 }).lean(),
    Incident.find({ shiftId: req.params.id }).lean(),
    Assignment.findById(shift.assignmentId).lean(),
  ]);
  const caregiver = await Caregiver.findById(shift.caregiverId).lean();
  ok(res, {
    ...shift, assignment, logs, incidents,
    checkInSelfieUrl: await fileUrl(shift.checkIn?.selfieFileId),
    checkOutSelfieUrl: await fileUrl(shift.checkOut?.selfieFileId),
    registeredPhotoUrl: await fileUrl(caregiver?.photoFileId),
  });
}));

app.get('/board/today', requireRole(...MANAGERS), asyncHandler(async (_req, res) => {
  const today = startOfDay();
  const shifts = await Shift.find({ $or: [{ scheduledStart: { $gte: today, $lt: addDays(today, 1) } }, { status: 'checked-in' }] }).sort({ scheduledStart: 1 }).lean();
  const now = new Date();
  const enriched = shifts.map((s) => ({
    ...s,
    state: s.status === 'checked-in' ? (s.checkIn?.withinFence === false || s.checkIn?.faceMatched === false ? 'review' : 'on-duty')
      : s.status === 'scheduled' && now > new Date(s.scheduledStart.getTime() + LATE_MINUTES * 60000) ? 'late'
        : s.status,
  }));
  const counts = enriched.reduce((acc, s) => { acc[s.state] = (acc[s.state] || 0) + 1; return acc; }, {});
  const openIncidents = await Incident.countDocuments({ status: { $ne: 'resolved' } });
  ok(res, { shifts: enriched, counts, openIncidents, activeAssignments: await Assignment.countDocuments({ status: 'active' }) });
}));

/* ---------------- Incidents ---------------- */
app.get('/incidents', requireRole(...MANAGERS), asyncHandler(async (req, res) => {
  const filter = req.query.status ? { status: { $in: String(req.query.status).split(',') } } : {};
  ok(res, await Incident.find(filter).sort({ createdAt: -1 }).limit(200));
}));
app.patch('/incidents/:id', requireRole(...MANAGERS), validate({ body: z.object({ status: z.enum(['acknowledged', 'resolved']).optional(), note: z.string().optional() }) }), asyncHandler(async (req, res) => {
  const inc = await Incident.findById(req.params.id);
  if (!inc) throw new HttpError(404, 'Incident not found');
  if (req.body.status) inc.status = req.body.status;
  if (req.body.note) inc.notes.push({ text: req.body.note, by: req.user.name, at: new Date() });
  await inc.save();
  ok(res, inc, `Incident ${inc.status}`);
}));

/* ---------------- Caregiver app ---------------- */
app.get('/me', requireRole('caregiver'), asyncHandler(async (req, res) => {
  const c = await myCaregiver(req);
  ok(res, { ...c.toJSON(), faceDescriptor: undefined, faceRegistered: Boolean(c.faceRegisteredAt), photoUrl: await fileUrl(c.photoFileId) });
}));

app.post('/me/face', requireRole('caregiver'), validate({
  body: z.object({ descriptor: z.array(z.number()).length(128, 'Face not detected clearly. Try again in good light.'), photoFileId: z.string() }),
}), asyncHandler(async (req, res) => {
  const c = await myCaregiver(req);
  if (c.faceRegisteredAt) throw new HttpError(400, 'Your face is already registered. Ask your coordinator to reset it.');
  c.faceDescriptor = req.body.descriptor;
  c.photoFileId = req.body.photoFileId;
  c.faceRegisteredAt = new Date();
  await c.save();
  ok(res, null, 'Face registered. You can check in now.');
}));

app.get('/me/shifts', requireRole('caregiver'), asyncHandler(async (req, res) => {
  const from = req.query.date ? startOfDay(new Date(req.query.date)) : addDays(startOfDay(), -1);
  const to = req.query.date ? addDays(from, 1) : addDays(startOfDay(), 7);
  const shifts = await Shift.find({ caregiverId: req.user.profileId, $or: [{ scheduledStart: { $gte: from, $lt: to } }, { status: 'checked-in' }] }).sort({ scheduledStart: 1 }).lean();
  const assignments = await Assignment.find({ _id: { $in: [...new Set(shifts.map((s) => s.assignmentId))] } }).lean();
  const byId = Object.fromEntries(assignments.map((a) => [a._id.toString(), a]));
  ok(res, shifts.map((s) => ({ ...s, assignment: byId[s.assignmentId] && { address: byId[s.assignmentId].address, location: byId[s.assignmentId].location, radiusMeters: byId[s.assignmentId].radiusMeters, familyContact: byId[s.assignmentId].familyContact, notes: byId[s.assignmentId].notes, packageName: byId[s.assignmentId].packageName } })));
}));

async function myShift(req) {
  const shift = await Shift.findOne({ _id: req.params.id, caregiverId: req.user.profileId });
  if (!shift) throw new HttpError(404, 'Shift not found');
  return shift;
}

const presenceSchema = z.object({
  lat: z.coerce.number(), lng: z.coerce.number(), accuracy: z.coerce.number().optional(),
  selfieFileId: z.string().min(1, 'Take a selfie first'),
  descriptor: z.array(z.number()).length(128).optional(),
});

async function presence(req, shift, kind) {
  const caregiver = await myCaregiver(req);
  const assignment = await Assignment.findById(shift.assignmentId);
  const fence = withinFence({ lat: req.body.lat, lng: req.body.lng }, assignment.location, assignment.radiusMeters, req.body.accuracy);
  const face = caregiver.faceDescriptor?.length && req.body.descriptor ? faceMatch(req.body.descriptor, caregiver.faceDescriptor) : { distance: null, matched: null };
  return {
    // The server's clock is the source of truth for attendance times.
    at: new Date(), lat: req.body.lat, lng: req.body.lng, accuracy: req.body.accuracy, distanceMeters: fence.distance, withinFence: fence.inside,
    selfieFileId: req.body.selfieFileId, faceDistance: face.distance ?? undefined, faceMatched: face.matched ?? undefined, kind,
    radius: assignment.radiusMeters, assignment,
  };
}

app.post('/me/shifts/:id/check-in', requireRole('caregiver'), validate({ body: presenceSchema }), asyncHandler(async (req, res) => {
  const shift = await myShift(req);
  if (shift.status !== 'scheduled') throw new HttpError(400, `This shift is ${shift.status}`);
  const now = new Date();
  if (now < new Date(shift.scheduledStart.getTime() - 60 * 60000)) throw new HttpError(400, 'You can check in from 1 hour before the shift starts');
  if (now > shift.scheduledEnd) throw new HttpError(400, 'This shift has already ended');
  const p = await presence(req, shift, 'check-in');
  if (!p.withinFence && process.env.CARE_BLOCK_OUTSIDE_FENCE === 'true') throw new HttpError(400, `You are ${p.distanceMeters} m from the patient's home. Check in when you arrive.`);
  if (p.faceMatched === false && process.env.CARE_BLOCK_FACE_MISMATCH === 'true') throw new HttpError(400, "Your face didn't match your registered photo. Try again in better light.");
  const { assignment, kind, radius, ...checkIn } = p; // eslint-disable-line no-unused-vars
  shift.checkIn = checkIn;
  shift.status = 'checked-in';
  shift.late = now > new Date(shift.scheduledStart.getTime() + LATE_MINUTES * 60000);
  await shift.save();
  publish('caregiver.shift.checked-in', {
    shiftId: shift._id.toString(), patientId: shift.patientId, patientName: shift.patientName, caregiverName: shift.caregiverName,
    at: checkIn.at, withinFence: checkIn.withinFence, distanceMeters: checkIn.distanceMeters, faceMatched: checkIn.faceMatched, late: shift.late,
  });
  const warnings = [!checkIn.withinFence && `You are ${checkIn.distanceMeters} m from the home (allowed ${radius} m). Your coordinator will review this.`, checkIn.faceMatched === false && "Your face didn't match clearly. Your coordinator will review this."].filter(Boolean);
  ok(res, shift, warnings.length ? `Checked in. ${warnings.join(' ')}` : 'Checked in. Have a good shift.');
}));

app.post('/me/shifts/:id/check-out', requireRole('caregiver'), validate({ body: presenceSchema }), asyncHandler(async (req, res) => {
  const shift = await myShift(req);
  if (shift.status !== 'checked-in') throw new HttpError(400, 'Check in first');
  const p = await presence(req, shift, 'check-out');
  const { assignment, kind, radius, ...checkOut } = p; // eslint-disable-line no-unused-vars
  shift.checkOut = checkOut;
  shift.status = 'completed';
  shift.hours = hoursBetween(shift.checkIn.at, checkOut.at);
  await shift.save();
  const charge = shiftCharge(assignment.unit, assignment.rate, shift.hours);
  publish('caregiver.shift.completed', {
    shiftId: shift._id.toString(), assignmentId: shift.assignmentId, patientId: shift.patientId, patientName: shift.patientName, patientNo: assignment.patientNo,
    caregiverName: shift.caregiverName, hours: shift.hours, amount: charge.amount, qty: charge.qty, unitPrice: charge.unitPrice,
    description: `Home care — ${assignment.packageName}, ${shift.caregiverName}, ${shift.scheduledStart.toLocaleDateString('en-IN')} (${shift.hours} h)`,
  });
  const pending = shift.tasks.filter((t) => !t.done).length;
  ok(res, shift, `Checked out after ${shift.hours} h.${pending ? ` ${pending} task${pending > 1 ? 's were' : ' was'} not marked done.` : ''}`);
}));

app.patch('/me/shifts/:id/tasks/:index', requireRole('caregiver'), validate({ body: z.object({ done: z.boolean(), note: z.string().optional() }) }), asyncHandler(async (req, res) => {
  const shift = await myShift(req);
  if (shift.status !== 'checked-in') throw new HttpError(400, 'Check in first');
  const t = shift.tasks[Number(req.params.index)];
  if (!t) throw new HttpError(404, 'Task not found');
  t.done = req.body.done;
  t.doneAt = req.body.done ? new Date() : undefined;
  if (req.body.note !== undefined) t.note = req.body.note;
  shift.markModified('tasks');
  await shift.save();
  ok(res, shift, req.body.done ? `${t.title} done` : 'Task reopened');
}));

app.post('/me/shifts/:id/logs', requireRole('caregiver'), validate({
  body: z.object({
    kind: z.enum(['vitals', 'medication', 'note', 'photo']),
    vitals: z.object({ bpSystolic: z.coerce.number().optional(), bpDiastolic: z.coerce.number().optional(), pulse: z.coerce.number().optional(), temperature: z.coerce.number().optional(), spo2: z.coerce.number().optional(), sugar: z.coerce.number().optional() }).optional(),
    medication: z.object({ name: z.string().min(1), dose: z.string().optional() }).optional(),
    note: z.string().optional(),
    photoFileId: z.string().optional(),
  }),
}), asyncHandler(async (req, res) => {
  const shift = await myShift(req);
  if (shift.status !== 'checked-in') throw new HttpError(400, 'Check in first');
  const b = req.body;
  if (b.kind === 'medication' && !b.medication) throw new HttpError(400, 'Enter the medicine name');
  const log = await CareLog.create({
    ...b, medication: b.medication ? { ...b.medication, givenAt: new Date() } : undefined,
    shiftId: shift._id.toString(), assignmentId: shift.assignmentId, patientId: shift.patientId, caregiverId: shift.caregiverId, caregiverName: shift.caregiverName,
  });
  publish('caregiver.log', { patientId: shift.patientId, kind: b.kind });
  ok(res, log, b.kind === 'vitals' ? 'Vitals saved' : b.kind === 'medication' ? 'Medication recorded' : 'Saved', 201);
}));

app.post('/me/shifts/:id/incidents', requireRole('caregiver'), validate({
  body: z.object({ severity: z.enum(['low', 'medium', 'high', 'critical']), type: z.enum(['fall', 'medical', 'medication', 'behaviour', 'property', 'other']), description: z.string().min(5, 'Describe what happened'), photoFileId: z.string().optional() }),
}), asyncHandler(async (req, res) => {
  const shift = await myShift(req);
  const inc = await Incident.create({
    ...req.body, shiftId: shift._id.toString(), assignmentId: shift.assignmentId, patientId: shift.patientId, patientName: shift.patientName,
    caregiverId: shift.caregiverId, caregiverName: shift.caregiverName,
  });
  publish('caregiver.incident', { incidentId: inc._id.toString(), severity: inc.severity, type: inc.type, patientId: inc.patientId, patientName: inc.patientName, caregiverName: inc.caregiverName });
  ok(res, inc, 'Incident reported. Your coordinator has been alerted.', 201);
}));

/* ---------------- Family view (patient portal) ---------------- */
app.get('/family/overview', requireRole('patient'), asyncHandler(async (req, res) => {
  const patientId = req.user.profileId;
  const assignments = await Assignment.find({ patientId, status: { $ne: 'ended' } }).lean();
  if (!assignments.length) return ok(res, { assignments: [] });
  const today = startOfDay();
  const [shifts, logs, incidents, ratings] = await Promise.all([
    Shift.find({ patientId, scheduledStart: { $gte: addDays(today, -7), $lt: addDays(today, 2) } }).sort({ scheduledStart: -1 }).lean(),
    CareLog.find({ patientId, at: { $gte: addDays(today, -7) } }).sort({ at: -1 }).limit(100).lean(),
    Incident.find({ patientId }).sort({ createdAt: -1 }).limit(10).lean(),
    Rating.find({ patientId }).lean(),
  ]);
  const caregivers = await Caregiver.find({ _id: { $in: assignments.map((a) => a.caregiverId) } }).lean();
  const todayShift = shifts.find((s) => s.status === 'checked-in') || shifts.find((s) => s.scheduledStart >= today && s.scheduledStart < addDays(today, 1));
  ok(res, {
    assignments: await Promise.all(assignments.map(async (a) => {
      const c = caregivers.find((x) => x._id.toString() === a.caregiverId);
      return { ...a, caregiver: c && { name: c.name, phone: c.phone, qualification: c.qualification, languages: c.languages, rating: c.rating, photoUrl: await fileUrl(c.photoFileId) }, myRating: ratings.find((r) => r.assignmentId === a._id.toString()) };
    })),
    today: todayShift ? { ...todayShift, checkInSelfieUrl: await fileUrl(todayShift.checkIn?.selfieFileId) } : null,
    shifts: shifts.map((s) => ({ _id: s._id, scheduledStart: s.scheduledStart, scheduledEnd: s.scheduledEnd, status: s.status, hours: s.hours, caregiverName: s.caregiverName, checkInAt: s.checkIn?.at, checkOutAt: s.checkOut?.at, tasksDone: s.tasks.filter((t) => t.done).length, tasksTotal: s.tasks.length })),
    logs, incidents,
  });
}));

app.post('/family/ratings', requireRole('patient'), validate({ body: z.object({ assignmentId: z.string(), stars: z.coerce.number().int().min(1).max(5), comment: z.string().optional() }) }), asyncHandler(async (req, res) => {
  const a = await Assignment.findOne({ _id: req.body.assignmentId, patientId: req.user.profileId });
  if (!a) throw new HttpError(404, 'Assignment not found');
  await Rating.findOneAndUpdate({ assignmentId: a._id.toString() }, { ...req.body, caregiverId: a.caregiverId, patientId: a.patientId }, { upsert: true, new: true });
  const stats = await Rating.aggregate([{ $match: { caregiverId: a.caregiverId } }, { $group: { _id: null, avg: { $avg: '$stars' }, count: { $sum: 1 } } }]);
  await Caregiver.updateOne({ _id: a.caregiverId }, { rating: { avg: Math.round((stats[0]?.avg || 0) * 10) / 10, count: stats[0]?.count || 0 } });
  ok(res, null, 'Thanks for your feedback');
}));

app.get('/stats', requireRole('admin', 'coordinator'), asyncHandler(async (_req, res) => {
  const today = startOfDay();
  const [caregivers, activeAssignments, shiftsToday, completedToday, missed7, openIncidents] = await Promise.all([
    Caregiver.countDocuments({ status: 'active' }), Assignment.countDocuments({ status: 'active' }),
    Shift.countDocuments({ scheduledStart: { $gte: today, $lt: addDays(today, 1) } }),
    Shift.countDocuments({ scheduledStart: { $gte: today, $lt: addDays(today, 1) }, status: 'completed' }),
    Shift.countDocuments({ scheduledStart: { $gte: addDays(today, -7) }, status: 'missed' }),
    Incident.countDocuments({ status: { $ne: 'resolved' } }),
  ]);
  ok(res, { caregivers, activeAssignments, shiftsToday, completedToday, missed7, openIncidents });
}));

finalize(app);

/* ---------------- Background jobs (all hospitals) ---------------- */
async function monitorShifts() {
  const now = Date.now();
  const lateBefore = new Date(now - LATE_MINUTES * 60000);
  const missedBefore = new Date(now - MISSED_MINUTES * 60000);
  const shifts = await runUnscoped(() => Shift.find({
    $or: [
      { status: 'scheduled', scheduledStart: { $lte: lateBefore }, scheduledEnd: { $gte: new Date(now - 24 * 3600000) } },
      { status: 'checked-in', scheduledEnd: { $lte: new Date(now - 60 * 60000) } },
    ],
  }));
  let alerts = 0;
  for (const s of shifts) {
    await runWithTenant(s.tenantId, async () => {
      const has = (k) => s.alerts.some((a) => a.kind === k);
      const fmt = (d) => d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
      const base = { shiftId: s._id.toString(), patientId: s.patientId, patientName: s.patientName, caregiverName: s.caregiverName, start: fmt(s.scheduledStart) };
      if (s.status === 'scheduled' && s.scheduledStart <= missedBefore) {
        s.status = 'missed';
        s.alerts.push({ kind: 'missed', at: new Date() });
        await s.save();
        publish('caregiver.shift.missed', base);
        alerts++;
      } else if (s.status === 'scheduled' && !has('late')) {
        s.alerts.push({ kind: 'late', at: new Date() });
        await s.save();
        publish('caregiver.shift.late', base);
        alerts++;
      } else if (s.status === 'checked-in' && !has('no-checkout')) {
        s.alerts.push({ kind: 'no-checkout', at: new Date() });
        await s.save();
        publish('caregiver.shift.late', { ...base, start: `${fmt(s.scheduledEnd)} (has not checked out)` });
        alerts++;
      }
    });
  }
  return { checked: shifts.length, alerts };
}

/** Keep two weeks of shifts generated ahead for every active assignment. */
async function extendShifts() {
  const assignments = await runUnscoped(() => Assignment.find({ status: 'active' }));
  let created = 0;
  for (const a of assignments) created += await runWithTenant(a.tenantId, () => generateShifts(a));
  return { created };
}

/* ---------------- Seed demo ---------------- */
const DEFAULT_PACKAGES = [
  { name: 'Hourly nursing visit', type: 'hourly', unit: 'hour', rate: 350, description: 'Trained nurse, billed per hour on site' },
  { name: 'Day care (12 hours)', type: '12-hour', unit: 'shift', rate: 1400, description: '8 am to 8 pm attendant' },
  { name: 'Round-the-clock (24 hours)', type: '24-hour', unit: 'shift', rate: 2400, description: 'Two caregivers in 12-hour turns' },
  { name: 'Live-in caregiver', type: 'live-in', unit: 'day', rate: 1800, description: 'Stays with the patient, billed per day' },
];

/** Default care packages for a hospital (also run for every new hospital via tenant.created). */
async function seedPackages(tenantId) {
  return runWithTenant(tenantId, async () => {
    if (await CarePackage.countDocuments()) return CarePackage.find().sort({ rate: 1 });
    return CarePackage.insertMany(DEFAULT_PACKAGES);
  });
}

async function seed() {
  await runWithTenant(DEFAULT_TENANT, async () => {
    if (await Caregiver.countDocuments()) return;
    const packages = await seedPackages(DEFAULT_TENANT);
    const caregivers = [
      { name: 'Bindu Varghese', email: 'bindu@medihome.in', phone: '9447123456', gender: 'female', qualification: 'GNM nurse', skills: ['Wound dressing', 'Insulin', 'Elder care'], languages: ['Malayalam', 'English'], experienceYears: 8, payRatePerHour: 180, verified: true },
      { name: 'Manoj Kumar', email: 'manoj@medihome.in', phone: '9846654321', gender: 'male', qualification: 'Trained attendant', skills: ['Mobility support', 'Physiotherapy assistance'], languages: ['Malayalam', 'Hindi', 'Tamil'], experienceYears: 5, payRatePerHour: 140, verified: true },
    ];
    const created = [];
    for (const c of caregivers) {
      const doc = await Caregiver.create(c);
      await withRetry(() => callService(AUTH_SERVICE, '/internal/users', { method: 'POST', body: { role: 'caregiver', email: c.email, password: 'password', name: c.name, phone: c.phone, profileId: doc._id.toString() } })
        .then((u) => { doc.userId = u.data.id; return doc.save(); })
        .catch((e) => { if (e.status === 409) return null; throw e; }), 'caregiver account');
      created.push(doc);
    }
    const patients = await withRetry(async () => {
      const list = (await callService(PATIENT_SERVICE, '/patients', { headers: SYSTEM_HEADERS })).data;
      if (!list.find((p) => p.firstName === 'Lakshmi')) throw new Error('patients not seeded yet');
      return list;
    }, 'patients for demo care assignment');
    const lakshmi = patients.find((p) => p.firstName === 'Lakshmi');
    const joseph = patients.find((p) => p.firstName === 'Joseph');
    const a1 = await Assignment.create({
      patientId: lakshmi._id, patientName: `${lakshmi.firstName} ${lakshmi.lastName}`, patientNo: lakshmi.patientNo,
      caregiverId: created[0]._id.toString(), caregiverName: created[0].name, packageId: packages[1]._id.toString(), packageName: packages[1].name, unit: 'shift', rate: 1400,
      address: '14/220 Changampuzha Nagar, Edappally, Kochi', location: { lat: 10.0261, lng: 76.3125 }, radiusMeters: 150,
      startDate: addDays(startOfDay(), -3), schedule: { days: [0, 1, 2, 3, 4, 5, 6], start: '08:00', end: '20:00' },
      tasks: ['Morning vitals', 'Breakfast and medicines', 'Wound dressing', 'Walk 15 minutes', 'Evening vitals'],
      familyContact: 'Arun Iyer (son) 9447001199', notes: 'Recovering from knee replacement. Diabetic — check sugar before meals.',
    });
    const a2 = await Assignment.create({
      patientId: joseph._id, patientName: `${joseph.firstName} ${joseph.lastName}`, patientNo: joseph.patientNo,
      caregiverId: created[1]._id.toString(), caregiverName: created[1].name, packageId: packages[0]._id.toString(), packageName: packages[0].name, unit: 'hour', rate: 350,
      address: 'Thottumugham, Aluva', location: { lat: 10.1004, lng: 76.357 }, radiusMeters: 200,
      startDate: addDays(startOfDay(), -3), schedule: { days: [1, 3, 5], start: '10:00', end: '13:00' },
      tasks: ['Physiotherapy exercises', 'Blood pressure check', 'Help with bath'],
      familyContact: 'Anna Mathew 9539887700',
    });
    await generateShifts(a1, addDays(new Date(), -3), SHIFT_HORIZON_DAYS + 3);
    await generateShifts(a2, addDays(new Date(), -3), SHIFT_HORIZON_DAYS + 3);
    // Mark past demo shifts as completed with logs so the family view has history
    const past = await Shift.find({ assignmentId: a1._id.toString(), scheduledEnd: { $lt: new Date() } });
    for (const s of past) {
      const inAt = new Date(s.scheduledStart.getTime() + 4 * 60000);
      const outAt = new Date(s.scheduledEnd.getTime() - 3 * 60000);
      Object.assign(s, {
        status: 'completed', hours: hoursBetween(inAt, outAt),
        checkIn: { at: inAt, lat: 10.0262, lng: 76.3126, accuracy: 12, distanceMeters: 14, withinFence: true },
        checkOut: { at: outAt, lat: 10.0261, lng: 76.3124, accuracy: 15, distanceMeters: 9, withinFence: true },
        tasks: s.tasks.map((t) => ({ ...t.toObject?.() ?? t, done: true, doneAt: outAt })),
      });
      await s.save();
      await CareLog.insertMany([
        { shiftId: s._id.toString(), assignmentId: s.assignmentId, patientId: s.patientId, caregiverId: s.caregiverId, caregiverName: s.caregiverName, kind: 'vitals', vitals: { bpSystolic: 128 + Math.round(Math.random() * 12), bpDiastolic: 80 + Math.round(Math.random() * 6), pulse: 74 + Math.round(Math.random() * 8), spo2: 97, sugar: 120 + Math.round(Math.random() * 30), temperature: 98.4 }, at: new Date(inAt.getTime() + 20 * 60000) },
        { shiftId: s._id.toString(), assignmentId: s.assignmentId, patientId: s.patientId, caregiverId: s.caregiverId, caregiverName: s.caregiverName, kind: 'medication', medication: { name: 'Metformin 500', dose: '1 tablet after breakfast', givenAt: new Date(inAt.getTime() + 60 * 60000) }, at: new Date(inAt.getTime() + 60 * 60000) },
        { shiftId: s._id.toString(), assignmentId: s.assignmentId, patientId: s.patientId, caregiverId: s.caregiverId, caregiverName: s.caregiverName, kind: 'note', note: 'Walked 15 minutes with support. Wound clean, no swelling.', at: new Date(inAt.getTime() + 5 * 3600000) },
      ]);
      const charge = shiftCharge(a1.unit, a1.rate, s.hours);
      publish('caregiver.shift.completed', { shiftId: s._id.toString(), assignmentId: s.assignmentId, patientId: s.patientId, patientName: s.patientName, patientNo: a1.patientNo, caregiverName: s.caregiverName, hours: s.hours, ...charge, description: `Home care — ${a1.packageName}, ${s.caregiverName}, ${s.scheduledStart.toLocaleDateString('en-IN')} (${s.hours} h)` });
    }
    console.log('[caregiver-service] seeded packages, caregivers and demo assignments');
  });
}

if (require.main === module) {
  start(app, {
    name: 'caregiver-service',
    port: process.env.PORT || 4008,
    mongoName: 'medihome_caregiver',
    onReady: async () => {
      await seedPackages(DEFAULT_TENANT);
      if (process.env.SEED_DEMO !== 'false') await seed();
      subscribe('caregiver.tenants', ['tenant.created'], (e) => seedPackages(e.data.tenantId));
      await jobs.every('care-shift-monitor', 5 * 60 * 1000, monitorShifts);
      await jobs.every('care-shift-extend', 6 * 60 * 60 * 1000, extendShifts);
    },
  });
}

module.exports = { app, monitorShifts, generateShifts };
