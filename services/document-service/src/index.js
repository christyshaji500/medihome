require('../../common/tracing');
const crypto = require('crypto');
const mongoose = require('mongoose');
const Minio = require('minio');
const {
  createApp, finalize, start, asyncHandler, HttpError, ok, requireRole, requireInternal, callService, withRetry, runWithTenant,
} = require('../../common');
const { publish } = require('../../common/events');
const { validate, z } = require('../../common/validate');
const { render } = require('./pdf');

const S = {
  auth: process.env.AUTH_SERVICE_URL || 'http://localhost:4001',
  patient: process.env.PATIENT_SERVICE_URL || 'http://localhost:4003',
  clinical: process.env.CLINICAL_SERVICE_URL || 'http://localhost:4004',
  pharmacy: process.env.PHARMACY_SERVICE_URL || 'http://localhost:4005',
  billing: process.env.BILLING_SERVICE_URL || 'http://localhost:4006',
  ipd: process.env.IPD_SERVICE_URL || 'http://localhost:4010',
};
const APP_URL = process.env.PUBLIC_APP_URL || 'http://localhost:3000';
const BUCKET = process.env.MINIO_BUCKET || 'medihome';
const URL_SECRET = process.env.FILE_URL_SECRET || process.env.INTERNAL_API_KEY || 'dev-file-secret';
const MAX_BYTES = 8 * 1024 * 1024;
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
const PURPOSES = ['selfie', 'caregiver-photo', 'care-photo', 'medical-file', 'claim-document', 'incident-photo', 'other'];

const minio = new Minio.Client({
  endPoint: process.env.MINIO_ENDPOINT || 'localhost',
  port: Number(process.env.MINIO_PORT || 9000),
  useSSL: process.env.MINIO_USE_SSL === 'true',
  accessKey: process.env.MINIO_ACCESS_KEY || 'medihome',
  secretKey: process.env.MINIO_SECRET_KEY || 'medihome-secret',
  region: 'us-east-1',
});

/* ---------------- Models ---------------- */
const FileMeta = mongoose.model('File', new mongoose.Schema({
  key: { type: String, required: true },
  purpose: { type: String, enum: PURPOSES, default: 'other' },
  filename: String,
  contentType: String,
  size: Number,
  sha256: String,
  patientId: { type: String, index: true },
  refId: String,
  title: String,
  uploadedBy: { id: String, name: String, role: String },
}, { timestamps: true }));

/** Every issued PDF is recorded with a hash of its data and an RSA signature over that hash. */
const IssuedDoc = mongoose.model('IssuedDoc', new mongoose.Schema({
  docId: { type: String, unique: true },
  kind: String,
  refId: String,
  docNo: String,
  patientName: String,
  hash: String,
  signature: String,
  keyId: String,
  issuedBy: String,
  issuedAt: { type: Date, default: Date.now },
}, { timestamps: true, multiTenant: false }));

const SigningKey = mongoose.model('SigningKey', new mongoose.Schema({
  _id: String, publicKey: String, privateKey: String,
}, { timestamps: true, multiTenant: false }));

const app = createApp('document-service', { bodyLimit: '12mb' });

/* ---------------- Signed, expiring file links (for <img src>) ---------------- */
const sign = (id, exp) => crypto.createHmac('sha256', URL_SECRET).update(`${id}.${exp}`).digest('hex').slice(0, 32);
function signedUrl(id, ttlSeconds = 3600) {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  return `/api/files/${id}/content?exp=${exp}&sig=${sign(id, exp)}`;
}

/* ---------------- Files ---------------- */
app.post('/files', requireRole(), validate({
  body: z.object({
    purpose: z.enum(PURPOSES).default('other'),
    filename: z.string().min(1).max(200),
    contentType: z.string(),
    dataBase64: z.string().min(10, 'The file is empty'),
    patientId: z.string().optional(),
    refId: z.string().optional(),
    title: z.string().optional(),
  }),
}), asyncHandler(async (req, res) => {
  const b = req.body;
  if (!ALLOWED_TYPES.includes(b.contentType)) throw new HttpError(400, 'Upload a JPG, PNG, WebP image or a PDF');
  const buffer = Buffer.from(b.dataBase64.replace(/^data:[^;]+;base64,/, ''), 'base64');
  if (buffer.length > MAX_BYTES) throw new HttpError(413, 'That file is larger than 8 MB');
  const patientId = req.user.role === 'patient' ? req.user.profileId : b.patientId;
  const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' }[b.contentType];
  const key = `${req.user.tenantId || 'shared'}/${b.purpose}/${new Date().toISOString().slice(0, 7)}/${crypto.randomUUID()}.${ext}`;
  await minio.putObject(BUCKET, key, buffer, buffer.length, { 'Content-Type': b.contentType });
  const meta = await FileMeta.create({
    key, purpose: b.purpose, filename: b.filename, contentType: b.contentType, size: buffer.length,
    sha256: crypto.createHash('sha256').update(buffer).digest('hex'), patientId, refId: b.refId, title: b.title || b.filename,
    uploadedBy: { id: req.user.id, name: req.user.name, role: req.user.role },
  });
  if (b.purpose === 'medical-file' && patientId) publish('file.uploaded', { fileId: meta._id.toString(), patientId, title: meta.title, by: req.user.name });
  ok(res, { ...meta.toJSON(), url: signedUrl(meta._id.toString()) }, 'Uploaded', 201);
}));

app.get('/files', requireRole('doctor', 'op', 'admin', 'nurse', 'patient', 'coordinator'), asyncHandler(async (req, res) => {
  const filter = { purpose: { $in: String(req.query.purpose || 'medical-file,claim-document').split(',') } };
  if (req.user.role === 'patient') filter.patientId = req.user.profileId;
  else if (req.query.patientId) filter.patientId = req.query.patientId;
  else if (!['admin'].includes(req.user.role)) throw new HttpError(400, 'Choose a patient');
  const files = await FileMeta.find(filter).sort({ createdAt: -1 }).limit(200).lean();
  ok(res, files.map((f) => ({ ...f, url: signedUrl(f._id.toString()) })));
}));

app.delete('/files/:id', requireRole(), asyncHandler(async (req, res) => {
  const f = await FileMeta.findById(req.params.id);
  if (!f) throw new HttpError(404, 'File not found');
  if (f.uploadedBy?.id !== req.user.id && req.user.role !== 'admin') throw new HttpError(403, 'Only the uploader or an admin can delete this file');
  await minio.removeObject(BUCKET, f.key).catch(() => {});
  await f.deleteOne();
  ok(res, null, 'File deleted');
}));

/** Public, but only with a valid unexpired signature. */
app.get('/files/:id/content', asyncHandler(async (req, res) => {
  const { exp, sig } = req.query;
  if (!exp || !sig || Number(exp) < Date.now() / 1000 || sign(req.params.id, exp) !== sig) throw new HttpError(403, 'This link has expired');
  const f = await FileMeta.findById(req.params.id);
  if (!f) throw new HttpError(404, 'File not found');
  const stream = await minio.getObject(BUCKET, f.key);
  res.setHeader('Content-Type', f.contentType);
  res.setHeader('Cache-Control', 'private, max-age=3000');
  res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(f.filename)}"`);
  stream.pipe(res);
}));

app.get('/internal/files/:id/url', requireInternal, asyncHandler(async (req, res) => {
  ok(res, { url: signedUrl(req.params.id, Number(req.query.ttl || 3600)) });
}));

/* ---------------- Digital signatures ---------------- */
let keys = null;
async function loadKeys() {
  if (keys) return keys;
  if (process.env.SIGNING_PRIVATE_KEY && process.env.SIGNING_PUBLIC_KEY) {
    keys = { id: 'env', privateKey: process.env.SIGNING_PRIVATE_KEY.replace(/\\n/g, '\n'), publicKey: process.env.SIGNING_PUBLIC_KEY.replace(/\\n/g, '\n') };
    return keys;
  }
  let k = await SigningKey.findById('default');
  if (!k) {
    const pair = crypto.generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
    k = await SigningKey.create({ _id: 'default', ...pair });
    console.log('[document-service] generated a new RSA signing key');
  }
  keys = { id: k._id, privateKey: k.privateKey, publicKey: k.publicKey };
  return keys;
}

const canonical = (obj) => JSON.stringify(obj, Object.keys(obj).sort());

async function issue({ kind, refId, docNo, patientName, data, issuedBy }) {
  const k = await loadKeys();
  const hash = crypto.createHash('sha256').update(canonical(data)).digest('hex');
  const signature = crypto.sign('sha256', Buffer.from(hash), k.privateKey).toString('base64');
  const docId = crypto.randomBytes(9).toString('base64url');
  await IssuedDoc.create({ docId, kind, refId, docNo, patientName, hash, signature, keyId: k.id, issuedBy });
  return { docId, fingerprint: `${hash.slice(0, 16)}…`, verifyUrl: `${APP_URL}/verify/${docId}` };
}

const mask = (name = '') => name.split(' ').map((p) => (p.length > 1 ? `${p[0]}${'*'.repeat(Math.min(p.length - 1, 4))}` : p)).join(' ');

app.get('/public/verify/:docId', asyncHandler(async (req, res) => {
  const d = await IssuedDoc.findOne({ docId: req.params.docId }).lean();
  if (!d) return ok(res, { valid: false, reason: 'No document with this code was issued by Medihome.' });
  const k = await loadKeys();
  const valid = crypto.verify('sha256', Buffer.from(d.hash), k.publicKey, Buffer.from(d.signature, 'base64'));
  ok(res, { valid, kind: d.kind, docNo: d.docNo, patient: mask(d.patientName), issuedAt: d.issuedAt, issuedBy: d.issuedBy, fingerprint: `${d.hash.slice(0, 16)}…`, reason: valid ? null : 'The signature does not match.' });
}));

app.get('/public/signing-key', asyncHandler(async (_req, res) => ok(res, { publicKey: (await loadKeys()).publicKey })));

/* ---------------- PDFs ---------------- */
const tenantInfo = async (tenantId) => {
  const r = await callService(S.auth, '/tenants/public').catch(() => ({ data: [] }));
  return r.data.find((t) => t._id === tenantId) || { name: 'Medihome Hospital' };
};

const KINDS = {
  prescription: {
    roles: ['doctor', 'pharmacy', 'admin', 'nurse', 'patient'],
    load: (id) => callService(S.clinical, `/internal/prescriptions/${id}`).then((r) => r.data),
    title: 'Prescription', no: (d) => d.rxNo || d._id,
    data: (d) => ({ id: d._id, diagnosis: d.diagnosis, medicines: d.medicines, patient: d.patientId, doctor: d.doctorId, at: d.createdAt }),
    draw: (d) => async (doc, h) => {
      h.kv([['Patient', `${d.patientName} (${d.patientNo || '-'})`], ['Date', h.date(d.createdAt)], ['Doctor', d.doctorName], ['Department', d.department || '-']]);
      h.section('Diagnosis');
      doc.text(d.diagnosis);
      if (d.medicines?.length) {
        h.section('Rx');
        h.table(d.medicines, [
          { label: 'Medicine', key: 'name', width: 160, bold: true }, { label: 'Dose', key: 'dosage', width: 70 },
          { label: 'When', value: (m) => `${m.frequency || ''} ${m.instructions || ''}`.trim(), width: 140 },
          { label: 'Days', key: 'days', width: 50, align: 'right' }, { label: 'Qty', key: 'quantity', width: 79, align: 'right' },
        ]);
      }
      if (d.advice) { h.section('Advice'); doc.text(d.advice); }
      if (d.followUpDate) { h.section('Follow-up'); doc.text(h.date(d.followUpDate)); }
      if (d.referral?.department) { h.section('Referral'); doc.text(`Referred to ${d.referral.department}${d.referral.note ? ` — ${d.referral.note}` : ''}`); }
    },
  },
  'lab-report': {
    roles: ['doctor', 'lab', 'admin', 'nurse', 'patient'],
    load: (id) => callService(S.clinical, `/internal/labtests/${id}`).then((r) => r.data),
    check: (d) => { if (d.status !== 'completed') throw new HttpError(400, 'This report is not ready yet'); },
    title: 'Laboratory report', no: (d) => d.testNo,
    data: (d) => ({ id: d._id, test: d.testName, values: d.report?.values, summary: d.report?.summary, at: d.report?.reportedAt }),
    draw: (d) => async (doc, h) => {
      h.kv([['Patient', `${d.patientName} (${d.patientNo || '-'})`], ['Test', d.testName], ['Referred by', d.doctorName], ['Sample', d.sampleType || '-'], ['Collected', h.dateTime(d.sampleCollectedAt)], ['Reported', h.dateTime(d.report?.reportedAt)]]);
      h.section('Results');
      h.table(d.report?.values || [], [
        { label: 'Parameter', key: 'parameter', width: 170 },
        { label: 'Result', value: (v) => `${v.value} ${v.unit || ''}${v.flag ? `  (${v.flag.toUpperCase()})` : ''}`, width: 150, bold: true, color: (v) => (v.flag ? '#C2412D' : '#0F2A2E') },
        { label: 'Reference range', key: 'range', width: 179 },
      ]);
      if (d.report?.summary) { h.section('Impression'); doc.text(d.report.summary); }
      doc.moveDown(0.5).fontSize(9).fillColor(h.MUTED).text(`Reported by ${d.report?.technician || '-'}`);
    },
  },
  invoice: {
    roles: ['op', 'admin', 'patient', 'coordinator', 'pharmacy'],
    load: (id) => callService(S.billing, `/internal/invoices/${id}`).then((r) => r.data),
    title: 'Invoice', no: (d) => d.invoiceNo,
    data: (d) => ({ id: d._id, total: d.total, items: d.items, patient: d.patientId, at: d.createdAt }),
    draw: (d) => async (doc, h) => {
      h.kv([['Billed to', `${d.patientName} (${d.patientNo || '-'})`], ['Date', h.date(d.createdAt)], ['Type', d.type], ['Status', d.status.toUpperCase()]]);
      h.section('Items');
      h.table(d.items, [
        { label: 'Description', key: 'description', width: 260 }, { label: 'Qty', key: 'qty', width: 50, align: 'right' },
        { label: 'Rate', value: (i) => h.money(i.unitPrice), width: 90, align: 'right' }, { label: 'Amount', value: (i) => h.money(i.amount), width: 99, align: 'right', bold: true },
      ]);
      const rows = [['Subtotal', d.subtotal], ...(d.discount ? [['Discount', -d.discount]] : []), ...(d.tax ? [['GST', d.tax]] : []), ['Total', d.total], ['Paid', d.paid], ['Balance due', d.balance]];
      rows.forEach(([k, v]) => {
        doc.font(k === 'Total' || k === 'Balance due' ? 'Helvetica-Bold' : 'Helvetica').fontSize(10).fillColor('#0F2A2E')
          .text(k, 330, doc.y, { width: 120, continued: false }).moveUp().text(h.money(v), 450, doc.y, { width: 97, align: 'right' });
      });
      if (d.payments?.length) {
        h.section('Payments');
        h.table(d.payments, [
          { label: 'Date', value: (p) => h.dateTime(p.at), width: 150 }, { label: 'Mode', value: (p) => p.mode.toUpperCase(), width: 90 },
          { label: 'Reference', value: (p) => p.reference || '-', width: 160 }, { label: 'Amount', value: (p) => `${p.kind === 'refund' ? '-' : ''}${h.money(p.amount)}`, width: 99, align: 'right' },
        ]);
      }
    },
  },
  'pharmacy-bill': {
    roles: ['pharmacy', 'admin', 'patient'],
    load: (id) => callService(S.pharmacy, `/internal/bills/${id}`).then((r) => r.data),
    title: 'Pharmacy bill', no: (d) => d.billNo,
    data: (d) => ({ id: d._id, total: d.total, items: d.items, at: d.createdAt }),
    draw: (d) => async (doc, h) => {
      h.kv([['Patient', `${d.patientName} ${d.patientNo ? `(${d.patientNo})` : ''}`], ['Date', h.dateTime(d.createdAt)], ['Prescribed by', d.doctorName || 'Walk-in'], ['Paid by', d.paymentMode.toUpperCase()]]);
      h.table(d.items, [
        { label: 'Medicine', key: 'name', width: 170, bold: true }, { label: 'Batch', value: (i) => (i.batches || []).map((b) => b.batchNo).join(', '), width: 120 },
        { label: 'Qty', key: 'quantity', width: 50, align: 'right' }, { label: 'Rate', value: (i) => h.money(i.unitPrice), width: 70, align: 'right' }, { label: 'Amount', value: (i) => h.money(i.total), width: 89, align: 'right' },
      ]);
      [['Subtotal', d.subtotal], ['Discount', -d.discount], ['GST', d.tax], ['Total', d.total]].forEach(([k, v]) => {
        doc.font(k === 'Total' ? 'Helvetica-Bold' : 'Helvetica').fontSize(10).text(k, 330, doc.y, { width: 120 }).moveUp().text(h.money(v), 450, doc.y, { width: 97, align: 'right' });
      });
    },
  },
  discharge: {
    roles: ['doctor', 'nurse', 'admin', 'op', 'patient'],
    load: (id) => callService(S.ipd, `/internal/admissions/${id}`).then((r) => r.data),
    check: (d) => { if (d.status !== 'discharged') throw new HttpError(400, 'The patient has not been discharged yet'); },
    title: 'Discharge summary', no: (d) => d.admissionNo,
    data: (d) => ({ id: d._id, summary: d.dischargeSummary, admittedAt: d.admittedAt, dischargedAt: d.dischargedAt }),
    draw: (d) => async (doc, h) => {
      const s = d.dischargeSummary || {};
      h.kv([['Patient', `${d.patientName} (${d.patientNo || '-'})`], ['Consultant', `${d.doctorName}, ${d.department || ''}`], ['Admitted', h.dateTime(d.admittedAt)], ['Discharged', h.dateTime(d.dischargedAt)], ['Ward / bed', d.bedLabel], ['Condition at discharge', (s.condition || '-').toUpperCase()]]);
      [['Reason for admission', d.reason], ['Final diagnosis', s.finalDiagnosis], ['Treatment given', s.treatment], ['Procedures', s.procedures], ['Medicines on discharge', s.medications], ['Advice', s.advice], ['Follow-up', s.followUp]]
        .filter(([, v]) => v).forEach(([t, v]) => { h.section(t); doc.text(v); });
      if (s.text) { h.section('Notes'); doc.text(s.text); }
      doc.moveDown(0.5).fontSize(9).fillColor(h.MUTED).text(`Approved by ${s.approvedBy || d.doctorName}${s.aiDrafted ? ' (drafted with AI assistance and reviewed by the doctor)' : ''}`);
    },
  },
};

app.get('/pdf/:kind/:id', requireRole(), asyncHandler(async (req, res) => {
  const k = KINDS[req.params.kind];
  if (!k) throw new HttpError(404, 'Unknown document type');
  if (!k.roles.includes(req.user.role)) throw new HttpError(403, 'You cannot download this document');
  const d = await k.load(req.params.id);
  if (req.user.role === 'patient' && d.patientId !== req.user.profileId) throw new HttpError(403, 'This is not your document');
  k.check?.(d);
  const hospital = await tenantInfo(req.user.tenantId);
  const signed = await issue({ kind: req.params.kind, refId: req.params.id, docNo: k.no(d), patientName: d.patientName, data: k.data(d), issuedBy: hospital.name });
  const pdf = await render({ title: k.title, docNo: k.no(d), hospital, verifyUrl: signed.verifyUrl, fingerprint: signed.fingerprint, issuedBy: hospital.name }, k.draw(d));
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${k.title.replace(/\s/g, '-')}-${k.no(d)}.pdf"`);
  res.send(pdf);
}));

finalize(app);

async function ensureBucket() {
  if (!(await minio.bucketExists(BUCKET))) {
    await minio.makeBucket(BUCKET, 'us-east-1');
    console.log(`[document-service] created bucket ${BUCKET}`);
  }
}

if (require.main === module) {
  start(app, {
    name: 'document-service',
    port: process.env.PORT || 4009,
    mongoName: 'medihome_document',
    onReady: async () => {
      await withRetry(ensureBucket, 'MinIO bucket');
      await loadKeys();
    },
  });
}

module.exports = { app, runWithTenant };
