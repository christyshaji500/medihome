require('../../common/tracing');
const crypto = require('crypto');
const mongoose = require('mongoose');
const {
  createApp, finalize, start, asyncHandler, HttpError, ok, requireRole, requirePerm, requireInternal, callService, withRetry,
  startOfDay, addDays, nextNumber, runWithTenant, DEFAULT_TENANT, SYSTEM_HEADERS,
} = require('../../common');
const { publish } = require('../../common/events');
const { validate, z } = require('../../common/validate');
const abdm = require('./abdm');

const AUTH_SERVICE = process.env.AUTH_SERVICE_URL || 'http://localhost:4001';
const HOSPITAL_SERVICE = process.env.HOSPITAL_SERVICE_URL || 'http://localhost:4002';
const CLINICAL_SERVICE = process.env.CLINICAL_SERVICE_URL || 'http://localhost:4004';
const JITSI_BASE = process.env.JITSI_BASE_URL || 'https://meet.jit.si';

/* ---------------- Models ---------------- */
const patientSchema = new mongoose.Schema({
  patientNo: { type: String },
  firstName: { type: String, required: [true, 'First name is required'], trim: true },
  lastName: { type: String, trim: true },
  gender: { type: String, enum: ['male', 'female', 'other'], set: (v) => v || undefined },
  dob: String,
  age: Number,
  email: { type: String, lowercase: true, trim: true },
  phoneNumber: String,
  bloodGroup: String,
  weight: String,
  address: String,
  allergies: String,
  emergencyContact: String,
  preferredLanguage: { type: String, enum: ['en', 'ml', 'hi'], default: 'en' },
  abha: {
    number: String, address: String, display: String, verified: Boolean, mode: String, linkedAt: Date,
  },
  insurance: { provider: String, policyNo: String, validTill: Date },
  userId: { type: String, index: true },
  source: { type: String, enum: ['reception', 'online'], default: 'reception' },
}, { timestamps: true });
patientSchema.index({ tenantId: 1, patientNo: 1 }, { unique: true, sparse: true });
patientSchema.virtual('fullName').get(function fullName() { return `${this.firstName} ${this.lastName || ''}`.trim(); });
patientSchema.set('toJSON', { virtuals: true });
patientSchema.pre('save', async function assignNo() {
  if (!this.patientNo) this.patientNo = await nextNumber('patient', { prefix: 'MH-' });
  if (this.dob && !this.age) {
    const age = Math.floor((Date.now() - new Date(this.dob).getTime()) / 31557600000);
    if (!Number.isNaN(age)) this.age = age;
  }
});
const Patient = mongoose.model('Patient', patientSchema);

const APPT_STATUS = ['scheduled', 'checked-in', 'in-consultation', 'completed', 'cancelled', 'no-show'];
const Appointment = mongoose.model('Appointment', new mongoose.Schema({
  patientId: { type: String, required: true, index: true },
  patientName: String,
  patientNo: String,
  doctorId: { type: String, required: true, index: true },
  doctorName: String,
  department: String,
  date: { type: Date, required: [true, 'Date is required'] },
  slot: String,
  tokenNo: Number,
  type: { type: String, enum: ['in-person', 'video'], default: 'in-person' },
  videoRoom: String,
  fee: Number,
  reason: String,
  notes: String,
  status: { type: String, enum: APPT_STATUS, default: 'scheduled' },
  cancelReason: String,
  calledAt: Date,
  completedAt: Date,
}, { timestamps: true }).index({ tenantId: 1, doctorId: 1, date: 1 }));

const AppointmentRequest = mongoose.model('AppointmentRequest', new mongoose.Schema({
  patientId: { type: String, required: true, index: true },
  patientName: String,
  phoneNumber: String,
  department: { type: String, required: [true, 'Choose a department'] },
  doctorId: String,
  doctorName: String,
  type: { type: String, enum: ['in-person', 'video'], default: 'in-person' },
  preferredDate: { type: Date, required: [true, 'Choose a preferred date'] },
  preferredSlot: String,
  reason: String,
  status: { type: String, enum: ['pending', 'scheduled', 'rejected'], default: 'pending' },
  appointmentId: String,
}, { timestamps: true }));

const app = createApp('patient-service');
const parseDay = (s) => { const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); };
const dayRange = (d) => { const day = startOfDay(typeof d === 'string' ? parseDay(d) : d); return { $gte: day, $lt: addDays(day, 1) }; };
const getDoctor = async (id) => (await callService(HOSPITAL_SERVICE, `/internal/doctors/${id}`)).data;

async function linkedAccount(patient, password) {
  if (!password || !patient.email) return;
  const user = await callService(AUTH_SERVICE, '/internal/users', {
    method: 'POST',
    body: { role: 'patient', email: patient.email, password, name: patient.fullName, profileId: patient._id.toString(), phone: patient.phoneNumber },
  });
  patient.userId = user.data.id;
  await patient.save();
}

const apptEvent = (a, extra = {}) => ({
  appointmentId: a._id.toString(), patientId: a.patientId, patientName: a.patientName, patientNo: a.patientNo,
  doctorId: a.doctorId, doctorName: a.doctorName, department: a.department, date: a.date, slot: a.slot,
  tokenNo: a.tokenNo, type: a.type, fee: a.fee, status: a.status, ...extra,
});

/* ---------------- Patients (reception / admin) ---------------- */
app.post('/patients', requireRole('op', 'admin'), asyncHandler(async (req, res) => {
  const { password, ...data } = req.body;
  const patient = await Patient.create({ ...data, source: 'reception' });
  try {
    await linkedAccount(patient, password);
  } catch (err) {
    await patient.deleteOne();
    throw err;
  }
  publish('patient.registered', { patientId: patient._id.toString(), name: patient.fullName, email: patient.email });
  ok(res, patient, 'Patient registered', 201);
}));

app.get('/patients', requireRole('op', 'admin', 'nurse', 'coordinator', 'doctor'), asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.q) {
    const rx = new RegExp(String(req.query.q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ firstName: rx }, { lastName: rx }, { phoneNumber: rx }, { patientNo: rx }, { email: rx }, { 'abha.number': rx }];
  }
  ok(res, await Patient.find(filter).sort({ createdAt: -1 }).limit(500));
}));

app.get('/patients/me/profile', requireRole('patient'), asyncHandler(async (req, res) => {
  const patient = await Patient.findById(req.user.profileId);
  if (!patient) throw new HttpError(404, 'Patient profile not found');
  const id = patient._id.toString();
  const [appointments, requests, records] = await Promise.all([
    Appointment.find({ patientId: id }).sort({ date: -1 }),
    AppointmentRequest.find({ patientId: id }).sort({ createdAt: -1 }),
    callService(CLINICAL_SERVICE, `/internal/patients/${id}/records`).then((r) => r.data).catch(() => ({ prescriptions: [], labTests: [] })),
  ]);
  ok(res, { patient, appointments, requests, ...records });
}));

// spec: POST api/patient/addDetails
app.post('/patients/me/details', requireRole('patient'), asyncHandler(async (req, res) => {
  const allowed = ['firstName', 'lastName', 'gender', 'dob', 'age', 'phoneNumber', 'bloodGroup', 'weight', 'address', 'allergies', 'emergencyContact', 'preferredLanguage', 'insurance'];
  const update = Object.fromEntries(allowed.filter((k) => req.body[k] !== undefined).map((k) => [k, req.body[k]]));
  if (req.body['Blood Group']) update.bloodGroup = req.body['Blood Group'];
  if (req.body.Dob) update.dob = req.body.Dob;
  const patient = await Patient.findByIdAndUpdate(req.user.profileId, update, { new: true, runValidators: true });
  if (!patient) throw new HttpError(404, 'Patient profile not found');
  ok(res, patient, 'Details saved');
}));

/* ---------------- ABHA (national health ID) ---------------- */
async function linkAbha(patientId, input) {
  const result = await abdm.verifyAbha(input);
  const patient = await Patient.findById(patientId);
  if (!patient) throw new HttpError(404, 'Patient not found');
  const clash = await Patient.findOne({ _id: { $ne: patient._id }, $or: [{ 'abha.number': result.abha.value }, { 'abha.address': result.abha.value }] });
  if (clash) throw new HttpError(409, `That ABHA is already linked to ${clash.patientNo}`);
  patient.abha = {
    number: result.abha.type === 'number' ? result.abha.value : patient.abha?.number,
    address: result.abha.type === 'address' ? result.abha.value : patient.abha?.address,
    display: result.abha.display, verified: result.verified, mode: result.mode, linkedAt: new Date(),
  };
  await patient.save();
  publish('patient.abha-linked', { patientId: patient._id.toString(), mode: result.mode });
  return { patient, message: result.message };
}
app.get('/abha/mode', requireRole(), (_req, res) => ok(res, { mode: abdm.mode() }));
app.post('/patients/me/abha', requireRole('patient'), validate({ body: z.object({ abha: z.string().min(4) }) }), asyncHandler(async (req, res) => {
  const { patient, message } = await linkAbha(req.user.profileId, req.body.abha);
  ok(res, patient, message);
}));
app.post('/patients/:id/abha', requireRole('op', 'admin'), validate({ body: z.object({ abha: z.string().min(4) }) }), asyncHandler(async (req, res) => {
  const { patient, message } = await linkAbha(req.params.id, req.body.abha);
  ok(res, patient, message);
}));

app.get('/patients/:id', requireRole('op', 'admin', 'doctor', 'nurse', 'coordinator'), asyncHandler(async (req, res) => {
  const patient = await Patient.findById(req.params.id);
  if (!patient) throw new HttpError(404, 'Patient not found');
  const appointments = await Appointment.find({ patientId: patient._id.toString() }).sort({ date: -1 }).limit(20);
  ok(res, { ...patient.toJSON(), appointments });
}));

app.patch('/patients/:id', requireRole('op', 'admin'), asyncHandler(async (req, res) => {
  const { password, patientNo, userId, abha, ...update } = req.body; // eslint-disable-line no-unused-vars
  const patient = await Patient.findByIdAndUpdate(req.params.id, update, { new: true, runValidators: true });
  if (!patient) throw new HttpError(404, 'Patient not found');
  await callService(AUTH_SERVICE, `/internal/users/by-profile/${patient._id}`, { method: 'PATCH', body: { name: patient.fullName } }).catch(() => {});
  ok(res, patient, 'Patient updated');
}));

app.delete('/patients/:id', requirePerm('patients.delete'), asyncHandler(async (req, res) => {
  const patient = await Patient.findByIdAndDelete(req.params.id);
  if (!patient) throw new HttpError(404, 'Patient not found');
  await Promise.all([
    Appointment.updateMany({ patientId: req.params.id, status: 'scheduled' }, { status: 'cancelled', cancelReason: 'Patient record deleted' }),
    callService(AUTH_SERVICE, `/internal/users/by-profile/${req.params.id}`, { method: 'DELETE' }).catch(() => {}),
  ]);
  publish('patient.deleted', { patientId: req.params.id, name: patient.fullName });
  ok(res, null, 'Patient deleted');
}));

/* ---------------- Appointments ---------------- */
async function createAppointment({ patientId, doctorId, date, slot, reason, type = 'in-person' }) {
  const patient = await Patient.findById(patientId);
  if (!patient) throw new HttpError(404, 'Patient not found');
  const doctor = await getDoctor(doctorId);
  if (doctor.isBlocked) throw new HttpError(400, 'This doctor is not taking appointments');
  if (type === 'video' && doctor.videoConsultation === false) throw new HttpError(400, 'This doctor does not offer video consultations');
  const dateStr = typeof date === 'string' ? date.slice(0, 10) : new Date(date).toISOString().slice(0, 10);
  const day = startOfDay(parseDay(dateStr));
  if (day < startOfDay()) throw new HttpError(400, 'Choose today or a future date');

  if (slot) {
    const { data } = await callService(HOSPITAL_SERVICE, `/doctors/${doctorId}/slots?date=${dateStr}`, { headers: SYSTEM_HEADERS });
    if (data.onLeave) throw new HttpError(400, `${doctor.name} is on leave that day`);
    if (data.hasSchedule) {
      const match = data.slots.find((s) => s.time === slot);
      if (!match) throw new HttpError(400, `${slot} is not in ${doctor.name}'s timings for that day`);
      if (!match.available) throw new HttpError(409, `${slot} is already booked. Pick another time.`);
    }
  }
  const tokenNo = (await Appointment.countDocuments({ doctorId, date: dayRange(day) })) + 1;
  return Appointment.create({
    patientId, patientName: patient.fullName, patientNo: patient.patientNo,
    doctorId, doctorName: doctor.name, department: doctor.department,
    date: day, slot, reason, tokenNo, type, fee: doctor.consultationFee,
    videoRoom: type === 'video' ? `medihome-${crypto.randomBytes(9).toString('base64url')}` : undefined,
  });
}

const bookSchema = z.object({
  patientId: z.string().min(1, 'Choose a patient'),
  doctorId: z.string().min(1, 'Choose a doctor'),
  date: z.string().min(8, 'Choose a date'),
  slot: z.string().optional(),
  reason: z.string().optional(),
  type: z.enum(['in-person', 'video']).optional(),
  requestId: z.string().optional(),
});
app.post('/appointments', requireRole('op'), validate({ body: bookSchema }), asyncHandler(async (req, res) => {
  const appt = await createAppointment(req.body);
  if (req.body.requestId) {
    await AppointmentRequest.findByIdAndUpdate(req.body.requestId, { status: 'scheduled', appointmentId: appt._id.toString() });
  }
  publish('appointment.booked', apptEvent(appt));
  ok(res, appt, `Appointment booked. Token ${appt.tokenNo}`, 201);
}));

app.get('/appointments', requireRole('op', 'doctor', 'admin'), asyncHandler(async (req, res) => {
  const filter = {};
  if (req.user.role === 'doctor') filter.doctorId = req.user.profileId;
  else if (req.query.doctorId) filter.doctorId = req.query.doctorId;
  if (req.query.status) filter.status = req.query.status;
  if (req.query.type) filter.type = req.query.type;
  if (req.query.date) filter.date = dayRange(req.query.date);
  ok(res, await Appointment.find(filter).sort({ date: -1, tokenNo: 1 }).limit(500));
}));

// spec: POST api/doctor/updateStatus
app.post('/appointments/:id/status', requireRole('doctor'), asyncHandler(async (req, res) => {
  const { status, notes } = req.body;
  if (!APPT_STATUS.includes(status)) throw new HttpError(400, 'Unknown status');
  const appt = await Appointment.findOne({ _id: req.params.id, doctorId: req.user.profileId });
  if (!appt) throw new HttpError(404, 'Appointment not found');
  appt.status = status;
  if (status === 'in-consultation') appt.calledAt = new Date();
  if (status === 'completed') appt.completedAt = new Date();
  if (notes !== undefined) appt.notes = notes;
  await appt.save();
  publish('appointment.status', apptEvent(appt));
  ok(res, appt, 'Status updated');
}));

app.patch('/appointments/:id/check-in', requireRole('op'), asyncHandler(async (req, res) => {
  const appt = await Appointment.findOneAndUpdate({ _id: req.params.id, status: 'scheduled' }, { status: 'checked-in' }, { new: true });
  if (!appt) throw new HttpError(400, 'Only scheduled appointments can be checked in');
  publish('appointment.status', apptEvent(appt));
  ok(res, appt, `${appt.patientName} checked in`);
}));

// spec: PATCH api/lead/cancelAppointments
app.patch('/appointments/:id/cancel', requireRole('op'), asyncHandler(async (req, res) => {
  const appt = await Appointment.findById(req.params.id);
  if (!appt) throw new HttpError(404, 'Appointment not found');
  if (['completed', 'cancelled'].includes(appt.status)) throw new HttpError(400, `Appointment is already ${appt.status}`);
  appt.status = 'cancelled';
  appt.cancelReason = req.body.reason;
  await appt.save();
  publish('appointment.cancelled', apptEvent(appt, { reason: appt.cancelReason }));
  ok(res, appt, 'Appointment cancelled');
}));

/** Video room link for the doctor or the patient of that appointment. */
app.get('/appointments/:id/video', requireRole('doctor', 'patient'), asyncHandler(async (req, res) => {
  const appt = await Appointment.findById(req.params.id);
  if (!appt || appt.type !== 'video') throw new HttpError(404, 'Video consultation not found');
  const mine = req.user.role === 'doctor' ? appt.doctorId === req.user.profileId : appt.patientId === req.user.profileId;
  if (!mine) throw new HttpError(403, 'This is not your consultation');
  if (['cancelled', 'no-show'].includes(appt.status)) throw new HttpError(400, `This consultation was ${appt.status}`);
  ok(res, {
    appointmentId: appt._id, room: appt.videoRoom, url: `${JITSI_BASE}/${appt.videoRoom}`, jitsiDomain: new URL(JITSI_BASE).host,
    displayName: req.user.role === 'doctor' ? appt.doctorName : appt.patientName,
    other: req.user.role === 'doctor' ? appt.patientName : appt.doctorName,
  });
}));

// spec: GET api/doctor/getPatients
app.get('/doctor/patients', requireRole('doctor'), asyncHandler(async (req, res) => {
  const appts = await Appointment.find({ doctorId: req.user.profileId }).sort({ date: -1 });
  const lastVisit = {};
  appts.forEach((a) => { if (!lastVisit[a.patientId]) lastVisit[a.patientId] = { date: a.date, visits: 0 }; lastVisit[a.patientId].visits++; });
  const patients = await Patient.find({ _id: { $in: Object.keys(lastVisit) } });
  ok(res, patients.map((p) => ({ ...p.toJSON(), lastVisit: lastVisit[p._id].date, visits: lastVisit[p._id].visits })));
}));

/* ---------------- Patient's own visits (patient portal) ---------------- */
app.get('/patients/me/appointments', requireRole('patient'), asyncHandler(async (req, res) => {
  ok(res, await Appointment.find({ patientId: req.user.profileId }).sort({ date: -1 }));
}));

/* ---------------- Online appointment requests ---------------- */
app.post('/requests', requireRole('patient'), validate({
  body: z.object({
    department: z.string().min(1, 'Choose a department'),
    doctorId: z.string().optional(),
    preferredDate: z.string().min(8, 'Choose a date'),
    preferredSlot: z.string().optional(),
    type: z.enum(['in-person', 'video']).optional(),
    reason: z.string().optional(),
  }),
}), asyncHandler(async (req, res) => {
  const patient = await Patient.findById(req.user.profileId);
  if (!patient) throw new HttpError(404, 'Patient profile not found');
  let doctorName;
  if (req.body.doctorId) doctorName = (await getDoctor(req.body.doctorId)).name;
  const request = await AppointmentRequest.create({
    ...req.body, preferredDate: parseDay(req.body.preferredDate), doctorName,
    patientId: patient._id.toString(), patientName: patient.fullName, phoneNumber: patient.phoneNumber, status: 'pending',
  });
  publish('appointment.requested', { requestId: request._id.toString(), patientName: request.patientName, department: request.department, type: request.type });
  ok(res, request, 'Request sent to reception', 201);
}));

app.get('/requests', requireRole('op'), asyncHandler(async (req, res) => {
  const filter = req.query.status ? { status: req.query.status } : {};
  ok(res, await AppointmentRequest.find(filter).sort({ createdAt: -1 }));
}));

app.patch('/requests/:id/reject', requireRole('op'), asyncHandler(async (req, res) => {
  const r = await AppointmentRequest.findByIdAndUpdate(req.params.id, { status: 'rejected' }, { new: true });
  if (!r) throw new HttpError(404, 'Request not found');
  publish('appointment.request-rejected', { requestId: r._id.toString(), patientId: r.patientId, patientName: r.patientName, department: r.department });
  ok(res, r, 'Request declined');
}));

app.get('/stats', requireRole('admin'), asyncHandler(async (_req, res) => {
  const today = startOfDay();
  const tomorrow = addDays(today, 1);
  const week = addDays(today, -6);
  const tz = process.env.REPORT_TZ || 'Asia/Kolkata';
  const [patients, appointmentsToday, pendingRequests, videoToday, perDay] = await Promise.all([
    Patient.countDocuments(),
    Appointment.countDocuments({ date: { $gte: today, $lt: tomorrow }, status: { $ne: 'cancelled' } }),
    AppointmentRequest.countDocuments({ status: 'pending' }),
    Appointment.countDocuments({ date: { $gte: today, $lt: tomorrow }, type: 'video', status: { $ne: 'cancelled' } }),
    Appointment.aggregate([
      { $match: { date: { $gte: week, $lt: tomorrow }, status: { $ne: 'cancelled' } } },
      { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$date', timezone: tz } }, n: { $sum: 1 } } },
    ]),
  ]);
  ok(res, { patients, appointmentsToday, pendingRequests, videoToday, appointmentsByDay: perDay });
}));

/* ---------------- Internal ---------------- */
app.post('/internal/patients', requireInternal, asyncHandler(async (req, res) => {
  ok(res, await Patient.create(req.body), 'Patient created', 201);
}));
app.get('/internal/patients/:id', requireInternal, asyncHandler(async (req, res) => {
  const p = await Patient.findById(req.params.id);
  if (!p) throw new HttpError(404, 'Patient not found');
  ok(res, p);
}));
app.get('/internal/appointments/booked', requireInternal, asyncHandler(async (req, res) => {
  const { doctorId, date } = req.query;
  const appts = await Appointment.find({ doctorId, date: dayRange(date), status: { $nin: ['cancelled'] }, slot: { $exists: true, $ne: null } }).select('slot').lean();
  ok(res, appts.map((a) => a.slot));
}));
app.get('/internal/appointments/:id', requireInternal, asyncHandler(async (req, res) => {
  const a = await Appointment.findById(req.params.id);
  if (!a) throw new HttpError(404, 'Appointment not found');
  ok(res, a);
}));
/** Live queue for the waiting-hall TV display. */
app.get('/internal/queue/today', requireInternal, asyncHandler(async (_req, res) => {
  const appts = await Appointment.find({ date: dayRange(new Date()), type: 'in-person', status: { $nin: ['cancelled'] } }).sort({ tokenNo: 1 }).lean();
  const byDoctor = {};
  for (const a of appts) {
    const d = byDoctor[a.doctorId] || (byDoctor[a.doctorId] = { doctorId: a.doctorId, doctorName: a.doctorName, department: a.department, current: null, next: [], waiting: 0, done: 0 });
    if (a.status === 'in-consultation') d.current = a.tokenNo;
    else if (['scheduled', 'checked-in'].includes(a.status)) { d.waiting++; if (d.next.length < 3) d.next.push(a.tokenNo); }
    else d.done++;
  }
  ok(res, Object.values(byDoctor).sort((x, y) => x.department.localeCompare(y.department)));
}));

finalize(app);

/* ---------------- Seed demo data ---------------- */
async function seed() {
  await runWithTenant(DEFAULT_TENANT, async () => {
    if (await Patient.countDocuments()) return;
    const people = [
      { firstName: 'Kiran', lastName: 'Kumar', gender: 'male', dob: '1991-04-12', email: 'kiran@medihome.in', phoneNumber: '9876543210', bloodGroup: 'O+', weight: '72 kg', address: 'Kakkanad, Kochi', allergies: 'Penicillin', insurance: { provider: 'Star Health', policyNo: 'SH-2291-7741' }, password: 'password' },
      { firstName: 'Lakshmi', lastName: 'Iyer', gender: 'female', dob: '1968-09-30', email: 'lakshmi@medihome.in', phoneNumber: '9447001122', bloodGroup: 'B+', weight: '64 kg', address: 'Edappally, Kochi', password: 'password' },
      { firstName: 'Joseph', lastName: 'Mathew', gender: 'male', dob: '1948-01-18', phoneNumber: '9539887766', bloodGroup: 'A-', weight: '68 kg', address: 'Aluva', emergencyContact: 'Anna Mathew 9539887700' },
      { firstName: 'Ayesha', lastName: 'Basheer', gender: 'female', dob: '2016-06-05', phoneNumber: '9061223344', bloodGroup: 'AB+', weight: '24 kg', address: 'Fort Kochi' },
      { firstName: 'Vivek', lastName: 'Shenoy', gender: 'male', dob: '1983-12-11', phoneNumber: '9388112233', bloodGroup: 'O-', weight: '90 kg', address: 'Vyttila' },
    ];
    const created = [];
    for (const { password, ...p } of people) {
      const patient = await Patient.create(p);
      if (password) await withRetry(() => linkedAccount(patient, password).catch((e) => { if (e.status === 409) return; throw e; }), 'patient account');
      created.push(patient);
    }
    const doctors = await withRetry(async () => {
      const list = (await callService(HOSPITAL_SERVICE, '/doctors', { headers: SYSTEM_HEADERS })).data;
      if (list.length < 2) throw new Error('doctors not seeded yet');
      return list;
    }, 'doctors for demo appointments');
    const ram = doctors.find((d) => d.firstName === 'Ram') || doctors[0];
    const meera = doctors.find((d) => d.firstName === 'Meera') || doctors[1];
    const reasons = ['Follow-up review', 'Chest discomfort', 'Biopsy results', 'Fever for 3 days'];
    for (const [i, p] of created.slice(0, 4).entries()) {
      const doctor = i % 2 ? meera : ram;
      const appt = await createAppointment({ patientId: p._id, doctorId: doctor._id, date: new Date(), reason: reasons[i] });
      if (i === 0) { appt.status = 'checked-in'; await appt.save(); }
      publish('appointment.booked', apptEvent(appt));
    }
    const video = await createAppointment({ patientId: created[1]._id, doctorId: meera._id, date: addDays(new Date(), 1), reason: 'Review ECG and BP readings', type: 'video' });
    publish('appointment.booked', apptEvent(video));
    await AppointmentRequest.create({
      patientId: created[0]._id.toString(), patientName: created[0].fullName, phoneNumber: created[0].phoneNumber, department: 'Cardiology',
      doctorId: meera._id, doctorName: `Dr. ${meera.firstName} ${meera.lastName}`, preferredDate: addDays(startOfDay(), 2), reason: 'Palpitations after exercise',
    });
    console.log('[patient-service] seeded demo patients and appointments');
  });
}

if (require.main === module) {
  start(app, {
    name: 'patient-service',
    port: process.env.PORT || 4003,
    mongoName: 'medihome_patient',
    onReady: () => (process.env.SEED_DEMO === 'false' ? null : seed()),
  });
}

module.exports = { app };
