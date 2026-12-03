require('../../common/tracing');
const http = require('http');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const nodemailer = require('nodemailer');
const { Server } = require('socket.io');
const {
  createApp, finalize, connectDb, asyncHandler, HttpError, ok, requireRole, callService, runWithTenant, getTenantId,
} = require('../../common');
const { subscribe } = require('../../common/events');
const { cached } = require('../../common/redis');
const jobs = require('../../common/jobs');
const { validate, z } = require('../../common/validate');

const PATIENT_SERVICE = process.env.PATIENT_SERVICE_URL || 'http://localhost:4003';
const ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || 'dev-access-secret-change-me';
const APP_URL = process.env.PUBLIC_APP_URL || 'http://localhost:3000';
const MAIL_FROM = process.env.MAIL_FROM || 'Medihome <no-reply@medihome.local>';

/* ---------------- Models ---------------- */
const Notification = mongoose.model('Notification', new mongoose.Schema({
  targetType: { type: String, enum: ['user', 'profile', 'role'], required: true },
  target: { type: String, required: true, index: true },
  title: { type: String, required: true },
  body: String,
  kind: { type: String, default: 'info' }, // info | success | warning | urgent
  link: String,
  readBy: [String],
}, { timestamps: true }));

const Message = mongoose.model('Message', new mongoose.Schema({
  channel: { type: String, enum: ['email', 'sms', 'whatsapp'], required: true },
  to: { type: String, required: true },
  patientId: String,
  patientName: String,
  subject: String,
  body: { type: String, required: true },
  status: { type: String, enum: ['queued', 'sent', 'failed', 'simulated'], default: 'queued' },
  provider: String,
  error: String,
  sentBy: String,
}, { timestamps: true }));

/* ---------------- Email transport (SMTP: Mailpit locally, Resend/any SMTP in production) ---------------- */
const transport = nodemailer.createTransport({
  host: process.env.SMTP_HOST || 'localhost',
  port: Number(process.env.SMTP_PORT || 1025),
  secure: process.env.SMTP_SECURE === 'true',
  auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
});

const emailHtml = (subject, text) => `<!doctype html><html><body style="margin:0;background:#F2F5F3;font-family:Arial,sans-serif;color:#0F2A2E">
<table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 12px">
<table width="560" cellpadding="0" cellspacing="0" style="background:#fff;border-radius:16px;overflow:hidden">
<tr><td style="background:#0F2A2E;padding:20px 28px;color:#fff;font-size:20px;font-weight:bold">medihome</td></tr>
<tr><td style="padding:28px"><h2 style="margin:0 0 12px;font-size:20px">${subject}</h2>
<p style="white-space:pre-line;line-height:1.6;font-size:15px">${String(text).replace(/</g, '&lt;')}</p>
<p style="margin-top:24px"><a href="${APP_URL}" style="background:#1E7A6B;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none">Open Medihome</a></p>
</td></tr></table><p style="font-size:12px;color:#5B6E6A">You received this because you are registered with a Medihome hospital.</p></td></tr></table></body></html>`;

async function queueEmail({ to, subject, text, patientId, patientName, sentBy }) {
  if (!to) return null;
  const msg = await Message.create({ channel: 'email', to, subject, body: text, patientId, patientName, sentBy, provider: process.env.SMTP_HOST || 'smtp' });
  await jobs.queue('email').add('send', { messageId: msg._id.toString(), tenantId: getTenantId() });
  return msg;
}

/* ---------------- Notifications + realtime ---------------- */
let io = null;
const roomFor = (t, tenantId) => (t.type === 'role' ? `role:${tenantId}:${t.id}` : `${t.type}:${t.id}`);

/**
 * notify([{type:'role', id:'pharmacy'}, {type:'profile', id: patientId}], { title, body, kind, link })
 */
async function notify(targets, payload) {
  const tenantId = getTenantId();
  const docs = await Notification.insertMany(targets.filter((t) => t.id).map((t) => ({ targetType: t.type, target: t.id, ...payload })));
  docs.forEach((doc) => io?.to(roomFor({ type: doc.targetType, id: doc.target }, tenantId)).emit('notification', doc));
  return docs;
}

/** Tell open screens to reload a list (e.g. the doctor's queue) without a page refresh. */
function refresh(targets, topic, data = {}) {
  const tenantId = getTenantId();
  targets.forEach((t) => io?.to(roomFor(t, tenantId)).emit('refresh', { topic, ...data }));
}

async function pushQueueDisplay() {
  const tenantId = getTenantId();
  if (!io || !tenantId) return;
  const queue = await callService(PATIENT_SERVICE, '/internal/queue/today').then((r) => r.data).catch(() => null);
  if (queue) io.of('/display').to(`display:${tenantId}`).emit('queue', { at: new Date(), queue });
}

const patientEmail = (patientId) => cached(`patient-email:${patientId}`, 300, () =>
  callService(PATIENT_SERVICE, `/internal/patients/${patientId}`).then((r) => r.data?.email || null).catch(() => null));

const money = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const day = (d) => new Date(d).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
const role = (id) => ({ type: 'role', id });
const profile = (id) => ({ type: 'profile', id });

/* ---------------- What each event means for people ---------------- */
const handlers = {
  'appointment.booked': async ({ data: d }) => {
    const when = `${day(d.date)}${d.slot ? ` at ${d.slot}` : ''}`;
    await notify([profile(d.patientId)], { title: `${d.type === 'video' ? 'Video consultation' : 'Appointment'} booked`, body: `Token ${d.tokenNo} with ${d.doctorName}, ${when}`, kind: 'success', link: '/patient' });
    refresh([role('op'), profile(d.doctorId)], 'appointments');
    const email = await patientEmail(d.patientId);
    if (email) await queueEmail({ to: email, subject: `Appointment confirmed — token ${d.tokenNo}`, text: `Your ${d.type === 'video' ? 'video consultation' : 'appointment'} with ${d.doctorName} (${d.department}) is booked for ${when}.\nToken number: ${d.tokenNo}${d.fee ? `\nConsultation fee: ${money(d.fee)}` : ''}`, patientId: d.patientId, patientName: d.patientName, sentBy: 'System' });
    await pushQueueDisplay();
  },
  'appointment.status': async ({ data: d }) => {
    if (d.status === 'in-consultation') {
      await notify([profile(d.patientId)], { title: d.type === 'video' ? 'Your doctor is ready' : `Token ${d.tokenNo} is being called`, body: d.type === 'video' ? `${d.doctorName} is waiting in the video room.` : `Please go to ${d.doctorName}'s room.`, kind: 'urgent', link: '/patient' });
    }
    refresh([role('op'), profile(d.doctorId)], 'appointments');
    await pushQueueDisplay();
  },
  'appointment.cancelled': async ({ data: d }) => {
    await notify([profile(d.patientId)], { title: 'Appointment cancelled', body: `${d.doctorName}, ${day(d.date)}${d.reason ? ` — ${d.reason}` : ''}`, kind: 'warning', link: '/patient' });
    refresh([role('op'), profile(d.doctorId)], 'appointments');
    await pushQueueDisplay();
  },
  'appointment.requested': ({ data: d }) => notify([role('op')], { title: 'New online request', body: `${d.patientName} wants a ${d.type === 'video' ? 'video ' : ''}visit in ${d.department}`, link: '/op/requests' }),
  'appointment.request-rejected': ({ data: d }) => notify([profile(d.patientId)], { title: 'Request not accepted', body: `Reception could not schedule your ${d.department} request. Please call the hospital.`, kind: 'warning', link: '/patient/book' }),

  'prescription.created': async ({ data: d }) => {
    if (d.medicines) {
      await notify([role('pharmacy')], { title: 'New prescription', body: `${d.patientName} — ${d.medicines} medicine${d.medicines > 1 ? 's' : ''} from ${d.doctorName}`, link: '/pharmacy' });
      await notify([profile(d.patientId)], { title: 'Prescription ready', body: `Collect your medicines at the pharmacy (${d.rxNo}).`, link: '/patient' });
    }
    refresh([role('pharmacy')], 'prescriptions');
  },
  'labtest.ordered': async ({ data: d }) => {
    await notify([role('lab')], { title: d.priority === 'urgent' ? 'URGENT test ordered' : 'New lab test', body: `${d.testName} for ${d.patientName} (${d.doctorName})`, kind: d.priority === 'urgent' ? 'urgent' : 'info', link: '/lab' });
    refresh([role('lab')], 'labtests');
  },
  'labtest.status': ({ data: d }) => refresh([role('lab')], 'labtests', d),
  'labtest.reported': async ({ data: d }) => {
    await notify([profile(d.patientId)], { title: 'Lab report ready', body: `${d.testName} (${d.testNo}) is ready to view.`, kind: 'success', link: '/patient' });
    await notify([profile(d.doctorId)], { title: d.abnormal ? `Report with ${d.abnormal} abnormal value${d.abnormal > 1 ? 's' : ''}` : 'Lab report ready', body: `${d.testName} for ${d.patientName}`, kind: d.abnormal ? 'warning' : 'info', link: '/doctor/labtests' });
    refresh([role('lab'), profile(d.doctorId)], 'labtests');
    const email = await patientEmail(d.patientId);
    if (email) await queueEmail({ to: email, subject: `Your ${d.testName} report is ready`, text: `Your ${d.testName} report (${d.testNo}) is ready. Sign in to Medihome to view or download it.`, patientId: d.patientId, patientName: d.patientName, sentBy: 'System' });
  },
  'leave.requested': ({ data: d }) => notify([role('admin')], { title: 'Leave request', body: `${d.doctorName}: ${day(d.from)} to ${day(d.to)}`, link: '/admin/leaves' }),
  'leave.decided': ({ data: d }) => notify([profile(d.doctorId)], { title: `Leave ${d.status}`, body: `${day(d.from)} to ${day(d.to)}`, kind: d.status === 'approved' ? 'success' : 'warning', link: '/doctor/leave' }),

  'stock.low': ({ data: d }) => notify([role('pharmacy')], { title: 'Low stock', body: `${d.name}: ${d.stock} left (reorder at ${d.reorderLevel})`, kind: 'warning', link: '/pharmacy/medicines' }),
  'stock.expiring': ({ data: d }) => notify([role('pharmacy'), role('admin')], { title: `${d.count} batch${d.count > 1 ? 'es' : ''} near expiry`, body: d.expired ? `${d.expired} already expired — write them off.` : 'Check the expiry report.', kind: 'warning', link: '/pharmacy/expiry' }),
  'stock.requested': ({ data: d }) => notify([role('admin')], { title: d.urgency === 'urgent' ? 'Urgent stock request' : 'Stock request', body: `${d.medicineName} × ${d.quantity}`, link: '/admin/medicines' }),

  'invoice.created': async ({ data: d }) => {
    if (d.status === 'paid') return;
    await notify([profile(d.patientId)], { title: 'New bill', body: `${d.invoiceNo}: ${money(d.total)}. You can pay online.`, link: '/patient/bills' });
    refresh([role('op')], 'invoices');
  },
  'payment.received': async ({ data: d }) => {
    await notify([profile(d.patientId)], { title: 'Payment received', body: `${money(d.amount)} for ${d.invoiceNo}${d.balance > 0 ? `. Balance ${money(d.balance)}` : '. Fully paid.'}`, kind: 'success', link: '/patient/bills' });
    refresh([role('op'), role('admin')], 'invoices');
    const email = await patientEmail(d.patientId);
    if (email) await queueEmail({ to: email, subject: `Payment receipt — ${d.invoiceNo}`, text: `We received ${money(d.amount)} by ${d.mode} for invoice ${d.invoiceNo}.\n${d.balance > 0 ? `Balance due: ${money(d.balance)}` : 'This invoice is fully paid.'}`, patientId: d.patientId, patientName: d.patientName, sentBy: 'System' });
  },
  'claim.updated': ({ data: d }) => notify([profile(d.patientId)], { title: `Insurance claim ${d.status}`, body: d.claimNo, kind: ['rejected'].includes(d.status) ? 'warning' : 'info', link: '/patient/bills' }),

  'admission.created': async ({ data: d }) => {
    await notify([role('nurse'), profile(d.doctorId)], { title: 'New admission', body: `${d.patientName} → ${d.bedLabel}`, link: '/nurse' });
    refresh([role('nurse'), role('op')], 'ipd');
  },
  'admission.updated': ({ data: d }) => refresh([role('nurse'), role('op'), profile(d.doctorId)], 'ipd'),
  'admission.discharged': async ({ data: d }) => {
    await notify([profile(d.patientId)], { title: 'Discharged', body: 'Your discharge summary is available in the app.', kind: 'success', link: '/patient' });
    refresh([role('nurse'), role('op')], 'ipd');
  },

  'caregiver.shift.checked-in': async ({ data: d }) => {
    await notify([profile(d.patientId)], { title: `${d.caregiverName} has arrived`, body: `Checked in at ${new Date(d.at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}${d.withinFence ? '' : ' (outside the home area)'}`, kind: 'success', link: '/patient/care' });
    if (!d.withinFence || d.faceMatched === false) {
      await notify([role('coordinator')], { title: 'Check-in needs review', body: `${d.caregiverName}: ${!d.withinFence ? `${d.distanceMeters} m from home` : ''}${!d.withinFence && d.faceMatched === false ? ', ' : ''}${d.faceMatched === false ? 'face did not match' : ''}`, kind: 'warning', link: '/coordinator' });
    }
    refresh([role('coordinator')], 'care');
  },
  'caregiver.shift.completed': async ({ data: d }) => {
    await notify([profile(d.patientId)], { title: 'Shift completed', body: `${d.caregiverName} checked out after ${d.hours} h`, link: '/patient/care' });
    refresh([role('coordinator')], 'care');
  },
  'caregiver.shift.late': async ({ data: d }) => {
    await notify([role('coordinator')], { title: 'Caregiver late', body: `${d.caregiverName} has not checked in for ${d.patientName} (due ${d.start})`, kind: 'urgent', link: '/coordinator' });
    refresh([role('coordinator')], 'care');
  },
  'caregiver.shift.missed': async ({ data: d }) => {
    await notify([role('coordinator')], { title: 'Shift missed', body: `${d.caregiverName} → ${d.patientName}`, kind: 'urgent', link: '/coordinator' });
    await notify([profile(d.patientId)], { title: 'Caregiver did not arrive', body: 'The care team has been alerted and will contact you.', kind: 'warning', link: '/patient/care' });
    refresh([role('coordinator')], 'care');
  },
  'caregiver.incident': async ({ data: d }) => {
    await notify([role('coordinator')], { title: `${d.severity.toUpperCase()} incident`, body: `${d.type}: ${d.patientName} — reported by ${d.caregiverName}`, kind: 'urgent', link: '/coordinator/incidents' });
    await notify([profile(d.patientId)], { title: 'Incident reported', body: `${d.caregiverName} reported: ${d.type}. The care team is on it.`, kind: 'warning', link: '/patient/care' });
    refresh([role('coordinator')], 'care');
  },
  'caregiver.log': ({ data: d }) => refresh([profile(d.patientId), role('coordinator')], 'care'),

  'email.send': ({ data: d }) => queueEmail({ ...d, sentBy: 'System' }),
};

/* ---------------- HTTP API ---------------- */
const app = createApp('notification-service');

const myTargets = (u) => [{ targetType: 'user', target: u.id }, ...(u.profileId ? [{ targetType: 'profile', target: u.profileId }] : []), { targetType: 'role', target: u.role }];

app.get('/notifications', requireRole(), asyncHandler(async (req, res) => {
  const list = await Notification.find({ $or: myTargets(req.user) }).sort({ createdAt: -1 }).limit(50).lean();
  const items = list.map((n) => ({ ...n, read: n.readBy.includes(req.user.id), readBy: undefined }));
  ok(res, { items, unread: items.filter((n) => !n.read).length });
}));
app.post('/notifications/:id/read', requireRole(), asyncHandler(async (req, res) => {
  await Notification.updateOne({ _id: req.params.id }, { $addToSet: { readBy: req.user.id } });
  ok(res, null, 'Marked as read');
}));
app.post('/notifications/read-all', requireRole(), asyncHandler(async (req, res) => {
  await Notification.updateMany({ $or: myTargets(req.user) }, { $addToSet: { readBy: req.user.id } });
  ok(res, null, 'All caught up');
}));

/* Messages to patients (spec: POST api/op/sendMessage). SMS/WhatsApp are simulated. */
app.get('/messages', requireRole('op', 'admin'), asyncHandler(async (req, res) => {
  const filter = req.query.channel ? { channel: req.query.channel } : {};
  ok(res, await Message.find(filter).sort({ createdAt: -1 }).limit(200));
}));
app.post('/messages', requireRole('op', 'admin'), validate({
  body: z.object({
    patientId: z.string().optional(), phoneNumber: z.string().optional(), email: z.string().optional(),
    channel: z.enum(['sms', 'whatsapp', 'email']).default('sms'), subject: z.string().optional(), body: z.string().min(1, 'Message is required').max(1000),
  }),
}), asyncHandler(async (req, res) => {
  const b = req.body;
  let patient = null;
  if (b.patientId) patient = await callService(PATIENT_SERVICE, `/internal/patients/${b.patientId}`).then((r) => r.data).catch(() => null);
  const to = b.channel === 'email' ? (b.email || patient?.email) : (b.phoneNumber || patient?.phoneNumber);
  if (!to) throw new HttpError(400, b.channel === 'email' ? 'This patient has no email address' : 'Enter a phone number');
  if (b.channel === 'email') {
    const msg = await queueEmail({ to, subject: b.subject || 'Message from Medihome', text: b.body, patientId: b.patientId, patientName: patient?.fullName, sentBy: req.user.name });
    return ok(res, msg, 'Email queued', 201);
  }
  // SMS/WhatsApp to Indian numbers need a registered business (TRAI DLT / WhatsApp Business), so they are simulated:
  // stored and logged with status "simulated". Swap in a provider here when the hospital has one.
  const msg = await Message.create({ ...b, to, patientName: patient?.fullName, status: 'simulated', provider: 'simulated', sentBy: req.user.name });
  console.log(`[notification-service] ${b.channel.toUpperCase()} (simulated) to ${to}: ${b.body}`);
  if (b.patientId) await notify([profile(b.patientId)], { title: 'Message from the hospital', body: b.body, link: '/patient' });
  ok(res, msg, `${b.channel === 'sms' ? 'SMS' : 'WhatsApp'} sent (simulated)`, 201);
}));

/* Public: waiting-hall TV display snapshot */
app.get('/public/queue/:tenantId', asyncHandler(async (req, res) => {
  const data = await runWithTenant(req.params.tenantId, () => callService(PATIENT_SERVICE, '/internal/queue/today'));
  ok(res, { at: new Date(), queue: data.data });
}));

finalize(app);

/* ---------------- Socket.io ---------------- */
function setupSockets(server) {
  io = new Server(server, { path: '/api/realtime', addTrailingSlash: false, cors: { origin: (process.env.CORS_ORIGINS || 'http://localhost:3000').split(','), credentials: true } });

  io.use((socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      const user = jwt.verify(token, ACCESS_SECRET, { issuer: 'medihome-auth' });
      socket.data.user = user;
      next();
    } catch {
      next(new Error('unauthorised'));
    }
  });
  io.on('connection', (socket) => {
    const u = socket.data.user;
    socket.join(`user:${u.sub}`);
    socket.join(`role:${u.tenantId}:${u.role}`);
    if (u.profileId) socket.join(`profile:${u.profileId}`);
  });

  // Public, read-only namespace for the TV token display
  io.of('/display').on('connection', (socket) => {
    const tenant = String(socket.handshake.query.tenant || 'main');
    socket.join(`display:${tenant}`);
    runWithTenant(tenant, () => callService(PATIENT_SERVICE, '/internal/queue/today'))
      .then((r) => socket.emit('queue', { at: new Date(), queue: r.data }))
      .catch(() => {});
  });
}

/* ---------------- Start ---------------- */
async function main() {
  await connectDb(process.env.MONGO_URI, 'medihome_notification');
  const server = http.createServer(app);
  setupSockets(server);
  const port = process.env.PORT || 4007;
  server.listen(port, () => console.log(`[notification-service] listening on ${port} (HTTP + Socket.io)`));

  jobs.worker('email', async (job) => runWithTenant(job.data.tenantId, async () => {
    const msg = await Message.findById(job.data.messageId);
    if (!msg || msg.status === 'sent') return;
    try {
      await transport.sendMail({ from: MAIL_FROM, to: msg.to, subject: msg.subject, text: msg.body, html: emailHtml(msg.subject, msg.body) });
      msg.status = 'sent';
      msg.error = undefined;
    } catch (err) {
      msg.status = 'failed';
      msg.error = err.message;
      await msg.save();
      throw err; // BullMQ retries with backoff
    }
    await msg.save();
  }));

  subscribe('notification.events', [...Object.keys(handlers)], (event) => handlers[event.type]?.(event));
}

if (require.main === module) main();

module.exports = { app, handlers };
