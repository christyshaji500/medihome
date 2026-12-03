require('../../common/tracing');
const mongoose = require('mongoose');
const { createApp, finalize, start, asyncHandler, ok, requirePerm, addDays, startOfDay } = require('../../common');
const { subscribe } = require('../../common/events');

/**
 * Audit log: who did what, when, from where.
 *  - audit.request  : every change (POST/PUT/PATCH/DELETE) that passes through the gateway
 *  - audit.security : logins, failed logins, 2FA changes, blocking, permission changes, token reuse
 * Kept for AUDIT_RETENTION_DAYS (default 365) and then removed automatically by MongoDB.
 */
const RETENTION_DAYS = Number(process.env.AUDIT_RETENTION_DAYS || 365);

const AuditLog = mongoose.model('AuditLog', new mongoose.Schema({
  category: { type: String, enum: ['request', 'security'], index: true },
  action: String, // "POST /api/op/addPatient" or "login.failed"
  userId: { type: String, index: true },
  userName: String,
  role: String,
  status: Number,
  ip: String,
  userAgent: String,
  durationMs: Number,
  details: mongoose.Schema.Types.Mixed,
  at: { type: Date, default: Date.now },
}, { timestamps: false }).index({ at: 1 }, { expireAfterSeconds: RETENTION_DAYS * 86400 }));

const app = createApp('audit-service');

app.get('/audit', requirePerm('audit.view'), asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.category) filter.category = req.query.category;
  if (req.query.userId) filter.userId = req.query.userId;
  if (req.query.role) filter.role = req.query.role;
  if (req.query.q) filter.$or = [{ action: new RegExp(String(req.query.q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') }, { userName: new RegExp(String(req.query.q), 'i') }];
  if (req.query.failed === 'true') filter.$or = [{ status: { $gte: 400 } }, { action: /failed|reuse/ }];
  const from = req.query.from ? new Date(req.query.from) : addDays(startOfDay(), -7);
  filter.at = { $gte: from };
  const page = Math.max(1, Number(req.query.page || 1));
  const [items, total] = await Promise.all([
    AuditLog.find(filter).sort({ at: -1 }).skip((page - 1) * 100).limit(100).lean(),
    AuditLog.countDocuments(filter),
  ]);
  ok(res, { items, total, page, pages: Math.ceil(total / 100) });
}));

app.get('/audit/summary', requirePerm('audit.view'), asyncHandler(async (_req, res) => {
  const since = addDays(new Date(), -1);
  const [byAction, failedLogins, changes] = await Promise.all([
    AuditLog.aggregate([{ $match: { category: 'security', at: { $gte: since } } }, { $group: { _id: '$action', n: { $sum: 1 } } }]),
    AuditLog.countDocuments({ action: 'login.failed', at: { $gte: since } }),
    AuditLog.countDocuments({ category: 'request', at: { $gte: since } }),
  ]);
  ok(res, { last24h: { securityEvents: byAction, failedLogins, changes } });
}));

finalize(app);

if (require.main === module) {
  start(app, {
    name: 'audit-service',
    port: process.env.PORT || 4012,
    mongoName: 'medihome_audit',
    onReady: () => subscribe('audit.events', ['audit.*'], async ({ type, data, at, tenantId }) => {
      const d = data || {};
      await AuditLog.create({
        tenantId: d.tenantId || tenantId,
        category: type === 'audit.security' ? 'security' : 'request',
        action: type === 'audit.security' ? d.event : `${d.method} ${d.path}`,
        userId: d.userId, userName: d.name || d.userName, role: d.role, status: d.status, ip: d.ip, userAgent: d.userAgent, durationMs: d.durationMs,
        details: type === 'audit.security' ? Object.fromEntries(Object.entries(d).filter(([k]) => !['event', 'userId', 'name', 'role', 'tenantId'].includes(k))) : d.details,
        at: at ? new Date(at) : new Date(),
      });
    }),
  });
}

module.exports = { app };
