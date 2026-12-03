require('../../common/tracing');
const mongoose = require('mongoose');
const {
  createApp, finalize, start, asyncHandler, HttpError, ok, requireRole, requireInternal, callService, withRetry,
  runWithTenant, DEFAULT_TENANT, SYSTEM_HEADERS,
} = require('../../common');
const { publish, subscribe } = require('../../common/events');
const { cached, invalidate } = require('../../common/redis');
const { validate, z } = require('../../common/validate');
const { buildSlots, checkBlock, overlaps, parseDay } = require('./slots');

const AUTH_SERVICE = process.env.AUTH_SERVICE_URL || 'http://localhost:4001';
const PATIENT_SERVICE = process.env.PATIENT_SERVICE_URL || 'http://localhost:4003';

/* ---------------- Models ---------------- */
const Department = mongoose.model('Department', new mongoose.Schema({
  departmentName: { type: String, required: [true, 'Department name is required'], trim: true },
  description: { type: String, trim: true },
  floor: String,
}, { timestamps: true }).index({ tenantId: 1, departmentName: 1 }, { unique: true }));

const Doctor = mongoose.model('Doctor', new mongoose.Schema({
  firstName: { type: String, required: [true, 'First name is required'], trim: true },
  lastName: { type: String, trim: true },
  gender: { type: String, enum: ['male', 'female', 'other'], required: true },
  dob: String,
  email: { type: String, required: true, lowercase: true, trim: true, unique: true },
  phoneNumber: { type: String, required: [true, 'Phone number is required'] },
  department: { type: String, required: [true, 'Department is required'] },
  qualification: String,
  experienceYears: Number,
  consultationFee: { type: Number, default: 500, min: 0 },
  videoConsultation: { type: Boolean, default: true },
  languages: [String],
  isBlocked: { type: Boolean, default: false },
}, { timestamps: true }));

const Leave = mongoose.model('Leave', new mongoose.Schema({
  doctorId: { type: String, required: true, index: true },
  doctorName: String,
  department: String,
  from: { type: Date, required: [true, 'Start date is required'] },
  to: { type: Date, required: [true, 'End date is required'] },
  reason: { type: String, required: [true, 'Reason is required'] },
  status: { type: String, enum: ['pending', 'approved', 'declined'], default: 'pending' },
  decidedAt: Date,
  decidedBy: String,
}, { timestamps: true }));

/** Weekly OP timings, one row per block (Mon 09:00-13:00, Mon 16:00-18:00 ...). */
const Schedule = mongoose.model('Schedule', new mongoose.Schema({
  doctorId: { type: String, required: true, index: true },
  weekday: { type: Number, min: 0, max: 6, required: true },
  start: { type: String, required: true },
  end: { type: String, required: true },
  slotMinutes: { type: Number, default: 15, min: 5, max: 120 },
  room: String,
  active: { type: Boolean, default: true },
}, { timestamps: true }));

const app = createApp('hospital-service');
const doctorName = (d) => `Dr. ${d.firstName} ${d.lastName || ''}`.trim();

/* ---------------- Departments ---------------- */
app.post('/departments', requireRole('admin'), asyncHandler(async (req, res) => {
  const departmentName = req.body.departmentName || req.body['department Name'];
  const dept = await Department.create({ ...req.body, departmentName });
  await invalidate(`hosp:${req.user.tenantId}:*`);
  ok(res, dept, 'Department added', 201);
}));

app.get('/departments', requireRole(), asyncHandler(async (req, res) => {
  const data = await cached(`hosp:${req.user.tenantId}:departments`, 60, async () => {
    const [departments, counts] = await Promise.all([
      Department.find().sort({ departmentName: 1 }).lean(),
      Doctor.aggregate([{ $match: { isBlocked: false } }, { $group: { _id: '$department', n: { $sum: 1 } } }]),
    ]);
    const byName = Object.fromEntries(counts.map((c) => [c._id, c.n]));
    return departments.map((d) => ({ ...d, doctorCount: byName[d.departmentName] || 0 }));
  });
  ok(res, data);
}));

app.delete('/departments/:id', requireRole('admin'), asyncHandler(async (req, res) => {
  const dept = await Department.findById(req.params.id);
  if (!dept) throw new HttpError(404, 'Department not found');
  if (await Doctor.exists({ department: dept.departmentName, isBlocked: false })) {
    throw new HttpError(400, 'Move or block this department\'s doctors first');
  }
  await dept.deleteOne();
  await invalidate(`hosp:${req.user.tenantId}:*`);
  ok(res, null, 'Department removed');
}));

/* ---------------- Doctors ---------------- */
app.post('/doctors', requireRole('admin'), asyncHandler(async (req, res) => {
  const body = { ...req.body, dob: req.body.dob || req.body.Dob, department: req.body.department || req.body.Department };
  const { password } = body;
  if (!password || password.length < 6) throw new HttpError(400, 'Password must be at least 6 characters', { password: 'At least 6 characters' });
  if (!(await Department.exists({ departmentName: body.department }))) throw new HttpError(400, 'Choose an existing department', { department: 'Choose a department' });

  const doctor = await Doctor.create(body);
  try {
    await callService(AUTH_SERVICE, '/internal/users', {
      method: 'POST',
      body: { role: 'doctor', email: doctor.email, password, name: doctorName(doctor), profileId: doctor._id.toString(), phone: doctor.phoneNumber },
    });
  } catch (err) {
    await doctor.deleteOne();
    throw err;
  }
  // Default OP timings Mon-Sat 09:00-13:00 so the doctor is bookable straight away
  await Schedule.insertMany([1, 2, 3, 4, 5, 6].map((weekday) => ({ doctorId: doctor._id.toString(), weekday, start: '09:00', end: '13:00', slotMinutes: 15 })));
  await invalidate(`hosp:${req.user.tenantId}:*`);
  publish('doctor.created', { doctorId: doctor._id.toString(), name: doctorName(doctor), department: doctor.department });
  ok(res, doctor, 'Doctor added', 201);
}));

app.get('/doctors', requireRole(), asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.department) filter.department = req.query.department;
  if (req.user.role !== 'admin') filter.isBlocked = false;
  if (req.query.q) filter.$or = ['firstName', 'lastName', 'department'].map((f) => ({ [f]: new RegExp(String(req.query.q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') }));
  ok(res, await Doctor.find(filter).sort({ firstName: 1 }));
}));

app.get('/doctors/me', requireRole('doctor'), asyncHandler(async (req, res) => {
  const doctor = await Doctor.findById(req.user.profileId);
  if (!doctor) throw new HttpError(404, 'Doctor profile not found');
  ok(res, doctor);
}));

app.patch('/doctors/me', requireRole('doctor'), asyncHandler(async (req, res) => {
  const allowed = ['phoneNumber', 'qualification', 'experienceYears', 'languages', 'videoConsultation'];
  const update = Object.fromEntries(allowed.filter((k) => req.body[k] !== undefined).map((k) => [k, req.body[k]]));
  ok(res, await Doctor.findByIdAndUpdate(req.user.profileId, update, { new: true, runValidators: true }), 'Profile saved');
}));

app.get('/doctors/:id', requireRole(), asyncHandler(async (req, res) => {
  const doctor = await Doctor.findById(req.params.id);
  if (!doctor) throw new HttpError(404, 'Doctor not found');
  ok(res, doctor);
}));

app.patch('/doctors/:id', requireRole('admin'), asyncHandler(async (req, res) => {
  const { password, email, isBlocked, ...update } = req.body; // eslint-disable-line no-unused-vars
  const doctor = await Doctor.findByIdAndUpdate(req.params.id, update, { new: true, runValidators: true });
  if (!doctor) throw new HttpError(404, 'Doctor not found');
  await invalidate(`hosp:${req.user.tenantId}:*`);
  ok(res, doctor, 'Doctor updated');
}));

app.patch('/doctors/:id/block', requireRole('admin'), asyncHandler(async (req, res) => {
  const doctor = await Doctor.findById(req.params.id || req.body.id);
  if (!doctor) throw new HttpError(404, 'Doctor not found');
  doctor.isBlocked = typeof req.body.blocked === 'boolean' ? req.body.blocked : !doctor.isBlocked;
  await doctor.save();
  await callService(AUTH_SERVICE, `/internal/users/by-profile/${doctor._id}`, { method: 'PATCH', body: { blocked: doctor.isBlocked } });
  await invalidate(`hosp:${req.user.tenantId}:*`);
  ok(res, doctor, doctor.isBlocked ? 'Doctor blocked' : 'Doctor unblocked');
}));

/* ---------------- Schedules & slots ---------------- */
const canEditSchedule = (req, doctorId) => req.user.role === 'admin' || (req.user.role === 'doctor' && req.user.profileId === doctorId);

app.get('/doctors/:id/schedule', requireRole(), asyncHandler(async (req, res) => {
  ok(res, await Schedule.find({ doctorId: req.params.id }).sort({ weekday: 1, start: 1 }));
}));

const blockSchema = z.object({
  weekday: z.coerce.number().int().min(0).max(6),
  start: z.string(), end: z.string(),
  slotMinutes: z.coerce.number().int().min(5).max(120).default(15),
  room: z.string().optional(),
  active: z.boolean().optional(),
});

/** Replace the whole weekly schedule in one go (the editor sends every block). */
app.put('/doctors/:id/schedule', requireRole('admin', 'doctor'), validate({ body: z.object({ blocks: z.array(blockSchema) }) }), asyncHandler(async (req, res) => {
  const doctorId = req.params.id;
  if (!canEditSchedule(req, doctorId)) throw new HttpError(403, 'You can only edit your own schedule');
  const { blocks } = req.body;
  for (const [i, b] of blocks.entries()) {
    const err = checkBlock(b);
    if (err) throw new HttpError(400, `Block ${i + 1}: ${err}`);
    const clash = blocks.findIndex((o, j) => j !== i && overlaps(b, o));
    if (clash >= 0) throw new HttpError(400, `Blocks ${i + 1} and ${clash + 1} overlap`);
  }
  await Schedule.deleteMany({ doctorId });
  const saved = await Schedule.insertMany(blocks.map((b) => ({ ...b, doctorId })));
  publish('schedule.updated', { doctorId });
  ok(res, saved, 'Schedule saved');
}));

app.get('/doctors/:id/slots', requireRole(), asyncHandler(async (req, res) => {
  const { date } = req.query;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date))) throw new HttpError(400, 'Pass date=YYYY-MM-DD');
  const doctor = await Doctor.findById(req.params.id);
  if (!doctor) throw new HttpError(404, 'Doctor not found');
  const day = parseDay(date);
  const [schedules, leaves, booked] = await Promise.all([
    Schedule.find({ doctorId: req.params.id }).lean(),
    Leave.find({ doctorId: req.params.id, status: 'approved', from: { $lte: new Date(day.getTime() + 86400000) }, to: { $gte: new Date(day.getTime() - 86400000) } }).lean(),
    callService(PATIENT_SERVICE, `/internal/appointments/booked?doctorId=${req.params.id}&date=${date}`).then((r) => r.data).catch(() => []),
  ]);
  const result = buildSlots(date, schedules, leaves, booked);
  ok(res, { ...result, hasSchedule: schedules.length > 0, doctorId: req.params.id, date });
}));

/* ---------------- Leave ---------------- */
app.post('/leaves', requireRole('doctor'), validate({
  body: z.object({ from: z.string(), to: z.string(), reason: z.string().min(3, 'Give a short reason') }),
}), asyncHandler(async (req, res) => {
  const doctor = await Doctor.findById(req.user.profileId);
  if (!doctor) throw new HttpError(404, 'Doctor profile not found');
  if (parseDay(req.body.to) < parseDay(req.body.from)) throw new HttpError(400, 'End date must be on or after the start date');
  const leave = await Leave.create({
    from: parseDay(req.body.from), to: parseDay(req.body.to), reason: req.body.reason,
    doctorId: doctor._id.toString(), doctorName: doctorName(doctor), department: doctor.department, status: 'pending',
  });
  publish('leave.requested', { leaveId: leave._id.toString(), doctorName: leave.doctorName, from: leave.from, to: leave.to });
  ok(res, leave, 'Leave request sent', 201);
}));

app.get('/leaves', requireRole('admin', 'doctor'), asyncHandler(async (req, res) => {
  const filter = req.user.role === 'doctor' ? { doctorId: req.user.profileId } : {};
  if (req.query.status) filter.status = req.query.status;
  ok(res, await Leave.find(filter).sort({ createdAt: -1 }));
}));

const decide = (status) => asyncHandler(async (req, res) => {
  const leave = await Leave.findById(req.params.id || req.body.id);
  if (!leave) throw new HttpError(404, 'Leave request not found');
  leave.status = status;
  leave.decidedAt = new Date();
  leave.decidedBy = req.user.name;
  await leave.save();
  publish('leave.decided', { leaveId: leave._id.toString(), doctorId: leave.doctorId, doctorName: leave.doctorName, status, from: leave.from, to: leave.to });
  ok(res, leave, status === 'approved' ? 'Leave approved' : 'Leave declined');
});
app.patch('/leaves/:id/approve', requireRole('admin'), decide('approved'));
app.patch('/leaves/:id/decline', requireRole('admin'), decide('declined'));

app.get('/stats', requireRole('admin'), asyncHandler(async (_req, res) => {
  const [departments, doctors, blockedDoctors, pendingLeaves] = await Promise.all([
    Department.countDocuments(), Doctor.countDocuments({ isBlocked: false }), Doctor.countDocuments({ isBlocked: true }), Leave.countDocuments({ status: 'pending' }),
  ]);
  ok(res, { departments, doctors, blockedDoctors, pendingLeaves });
}));

/* ---------------- Internal ---------------- */
app.get('/internal/doctors/:id', requireInternal, asyncHandler(async (req, res) => {
  const doctor = await Doctor.findById(req.params.id);
  if (!doctor) throw new HttpError(404, 'Doctor not found');
  ok(res, { ...doctor.toJSON(), name: doctorName(doctor) });
}));

finalize(app);

/* ---------------- Seed (per hospital) ---------------- */
async function seedTenant(tenantId, { demo }) {
  await runWithTenant(tenantId, async () => {
    if (await Department.countDocuments()) return;
    await Department.insertMany([
      { departmentName: 'General Medicine', description: 'First consultation, fevers, chronic care', floor: 'Ground floor' },
      { departmentName: 'Cardiology', description: 'Heart and blood vessels', floor: '2nd floor' },
      { departmentName: 'Oncology', description: 'Cancer diagnosis and treatment', floor: '3rd floor' },
      { departmentName: 'Orthopaedics', description: 'Bones, joints and fractures', floor: '1st floor' },
      { departmentName: 'Paediatrics', description: 'Children up to 16 years', floor: '1st floor' },
      { departmentName: 'Dermatology', description: 'Skin, hair and nails', floor: '2nd floor' },
    ]);
    if (!demo) return;
    const doctors = [
      { firstName: 'Ram', lastName: 'Das', gender: 'male', dob: '1979-05-25', email: 'ram@medihome.in', phoneNumber: '9645687845', department: 'Oncology', qualification: 'MBBS, MD, DM', experienceYears: 18, consultationFee: 800, languages: ['English', 'Malayalam'] },
      { firstName: 'Meera', lastName: 'Nair', gender: 'female', dob: '1985-11-02', email: 'meera@medihome.in', phoneNumber: '9847012345', department: 'Cardiology', qualification: 'MBBS, MD, DM Cardiology', experienceYears: 12, consultationFee: 700, languages: ['English', 'Malayalam', 'Hindi'] },
      { firstName: 'Arjun', lastName: 'Pillai', gender: 'male', dob: '1990-03-14', email: 'arjun@medihome.in', phoneNumber: '9895123456', department: 'General Medicine', qualification: 'MBBS, MD', experienceYears: 7, consultationFee: 400, languages: ['English', 'Malayalam', 'Tamil'] },
      { firstName: 'Sara', lastName: 'Thomas', gender: 'female', dob: '1988-08-21', email: 'sara@medihome.in', phoneNumber: '9746123987', department: 'Paediatrics', qualification: 'MBBS, DCH', experienceYears: 9, consultationFee: 500, languages: ['English', 'Malayalam'] },
    ];
    for (const d of doctors) {
      const doc = await Doctor.create(d);
      const id = doc._id.toString();
      await Schedule.insertMany([
        ...[1, 2, 3, 4, 5, 6].map((weekday) => ({ doctorId: id, weekday, start: '09:00', end: '13:00', slotMinutes: 15 })),
        ...[1, 3, 5].map((weekday) => ({ doctorId: id, weekday, start: '16:00', end: '18:00', slotMinutes: 20 })),
      ]);
      await withRetry(() => callService(AUTH_SERVICE, '/internal/users', {
        method: 'POST',
        body: { role: 'doctor', email: d.email, password: 'password', name: doctorName(d), profileId: id, phone: d.phoneNumber },
      }).catch((e) => { if (e.status === 409) return null; throw e; }), 'doctor account');
    }
    console.log(`[hospital-service] seeded departments and doctors for ${tenantId}`);
  });
}

if (require.main === module) {
  start(app, {
    name: 'hospital-service',
    port: process.env.PORT || 4002,
    mongoName: 'medihome_hospital',
    onReady: async () => {
      // A new hospital gets the standard departments (no demo doctors).
      subscribe('hospital.tenants', ['tenant.created'], (e) => seedTenant(e.data.tenantId, { demo: false }));
      await seedTenant(DEFAULT_TENANT, { demo: process.env.SEED_DEMO !== 'false' });
    },
  });
}

module.exports = { app, SYSTEM_HEADERS };
