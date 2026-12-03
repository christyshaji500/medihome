/**
 * Shared helpers for every Medihome microservice.
 *
 *  - createApp / finalize : Express app with JSON, logging, identity, metrics, health and error handling
 *  - identity             : trusts x-user-* / x-tenant-id headers only when signed with the internal key
 *  - requireRole / requirePerm / requireInternal : access control
 *  - callService          : service-to-service HTTP that forwards the tenant automatically
 *  - connectDb            : MongoDB with retries; registers the multi-tenancy plugin
 */
const express = require('express');
const mongoose = require('mongoose');
const { tenantPlugin } = require('./tenancy');
const { als, getContext, getTenantId, runWithTenant, runUnscoped, runWithContext } = require('./context');
const { setupMetrics } = require('./metrics');
const { hasPerm } = require('./permissions');

// Must run before any model is compiled.
mongoose.plugin(tenantPlugin);

const INTERNAL_KEY = process.env.INTERNAL_API_KEY || 'dev-internal-key';
const DEFAULT_TENANT = process.env.DEFAULT_TENANT || 'main';

class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

/** Connect to MongoDB with retries (containers start in any order). */
async function connectDb(uri, name) {
  const target = uri || `mongodb://localhost:27017/${name}`;
  for (let attempt = 1; attempt <= 60; attempt++) {
    try {
      await mongoose.connect(target);
      console.log(`[${name}] connected to MongoDB`);
      return;
    } catch (err) {
      console.log(`[${name}] MongoDB not ready (attempt ${attempt}): ${err.message}`);
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
  throw new Error('Could not connect to MongoDB');
}

/**
 * The gateway verifies the JWT and forwards identity in x-user-* headers plus x-tenant-id,
 * together with the shared internal key. Services never trust those headers without the key.
 * Everything after this middleware runs inside a request context (tenant + user).
 */
function identity(req, _res, next) {
  const ctx = { tenantId: null, user: null };
  if (req.headers['x-internal-key'] === INTERNAL_KEY) {
    req.internal = true;
    ctx.tenantId = req.headers['x-tenant-id'] || null;
    if (req.headers['x-user-id']) {
      req.user = {
        id: req.headers['x-user-id'],
        role: req.headers['x-user-role'],
        profileId: req.headers['x-user-profile'] || null,
        name: decodeURIComponent(req.headers['x-user-name'] || ''),
        tenantId: ctx.tenantId,
        perms: (req.headers['x-user-perms'] || '').split(',').filter(Boolean),
      };
      ctx.user = req.user;
    }
  }
  als.run(ctx, () => next());
}

/** Require one of the given roles. Use with no args to just require a logged-in user. */
const requireRole = (...roles) => (req, _res, next) => {
  if (!req.user) return next(new HttpError(401, 'Authentication required'));
  if (roles.length && !roles.includes(req.user.role)) {
    return next(new HttpError(403, 'You do not have access to this resource'));
  }
  next();
};

/** Require a fine-grained permission (see permissions.js). */
const requirePerm = (perm) => (req, _res, next) => {
  if (!req.user) return next(new HttpError(401, 'Authentication required'));
  if (!hasPerm(req.user, perm)) return next(new HttpError(403, 'Your role is not allowed to do this'));
  next();
};

const requireInternal = (req, _res, next) =>
  req.internal ? next() : next(new HttpError(403, 'Internal endpoint'));

/** Headers that make another service treat this call as coming from the system user. */
const SYSTEM_HEADERS = { 'x-user-id': 'system', 'x-user-role': 'admin', 'x-user-name': 'System', 'x-user-perms': '' };

/**
 * Call another service over the private Docker network.
 * The current tenant is forwarded automatically.
 */
async function callService(baseUrl, path, { method = 'GET', body, headers = {}, raw = false } = {}) {
  const tenantId = getTenantId();
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      'x-internal-key': INTERNAL_KEY,
      ...(tenantId ? { 'x-tenant-id': tenantId } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (raw) {
    if (!res.ok) throw new HttpError(res.status, `Upstream error from ${baseUrl}`);
    return res;
  }
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = { message: text }; }
  if (!res.ok) throw new HttpError(res.status, data?.message || `Upstream error from ${baseUrl}`);
  return data;
}

/** Retry a call while a dependency boots (used by seeders). */
async function withRetry(fn, label, attempts = 40) {
  for (let i = 1; i <= attempts; i++) {
    try {
      return await fn();
    } catch (err) {
      if (i === attempts) throw err;
      if (i % 5 === 1) console.log(`[seed] ${label} waiting (${err.message})`);
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
}

function createApp(name, { bodyLimit = '1mb' } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  // keep the exact bytes for webhook signature checks (Razorpay)
  app.use(express.json({ limit: bodyLimit, verify: (req, _res, buf) => { req.rawBody = buf; } }));
  app.use((req, _res, next) => {
    if (process.env.NODE_ENV !== 'test' && req.path !== '/health' && req.path !== '/metrics') {
      console.log(`[${name}] ${req.method} ${req.originalUrl}`);
    }
    next();
  });
  setupMetrics(app, name);
  app.use(identity);
  app.get('/health', (_req, res) => res.json({ service: name, status: 'ok', db: mongoose.connection.readyState === 1 }));
  return app;
}

function finalize(app) {
  app.use((_req, _res, next) => next(new HttpError(404, 'Route not found')));
   
  app.use((err, _req, res, _next) => {
    if (err.name === 'ValidationError') {
      const fields = Object.fromEntries(Object.entries(err.errors).map(([k, v]) => [k, v.message]));
      return res.status(400).json({ status: 'error', message: 'Please check the highlighted fields', details: fields });
    }
    if (err.name === 'CastError') return res.status(400).json({ status: 'error', message: `Invalid ${err.path}` });
    if (err.code === 11000) {
      const field = Object.keys(err.keyValue || {}).filter((k) => k !== 'tenantId')[0] || 'value';
      return res.status(409).json({ status: 'error', message: `That ${field} is already in use` });
    }
    if (err.type === 'entity.too.large') return res.status(413).json({ status: 'error', message: 'That file is too large' });
    const status = err.status || 500;
    if (status >= 500) console.error(err);
    res.status(status).json({ status: 'error', message: err.message || 'Something went wrong', details: err.details });
  });
  return app;
}

/** Wrap a response in the spec's envelope. */
const ok = (res, data, message = 'OK', status = 200) => res.status(status).json({ status: 'success', message, data });

function startOfDay(d = new Date()) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const round2 = (n) => Math.round(Number(n) * 100) / 100;

/** Sequential, per-tenant document numbers: INV-2026-00012, ADM-00004 ... */
const counterSchema = new mongoose.Schema({ _id: String, seq: Number }, { multiTenant: false, versionKey: false });
const Counter = mongoose.models.Counter || mongoose.model('Counter', counterSchema);
async function nextNumber(name, { prefix = '', pad = 5, yearly = false } = {}) {
  const tenant = getTenantId() || DEFAULT_TENANT;
  const year = new Date().getFullYear();
  const key = `${tenant}:${name}${yearly ? `:${year}` : ''}`;
  const c = await Counter.findOneAndUpdate({ _id: key }, { $inc: { seq: 1 } }, { upsert: true, new: true });
  const tenantTag = tenant === DEFAULT_TENANT ? '' : `${tenant.toUpperCase()}-`;
  return `${prefix}${tenantTag}${yearly ? `${year}-` : ''}${String(c.seq).padStart(pad, '0')}`;
}

/** Graceful start: connect DB, listen, then run optional async setup (seeders, consumers). */
async function start(app, { name, port, mongoName, onReady }) {
  await connectDb(process.env.MONGO_URI, mongoName);
  await new Promise((r) => app.listen(port, r));
  console.log(`[${name}] listening on ${port}`);
  if (onReady) {
    Promise.resolve()
      .then(onReady)
      .catch((err) => console.error(`[${name}] startup task failed:`, err.message));
  }
}

module.exports = {
  HttpError,
  asyncHandler,
  connectDb,
  requireRole,
  requirePerm,
  requireInternal,
  callService,
  withRetry,
  createApp,
  finalize,
  ok,
  start,
  startOfDay,
  addDays,
  round2,
  nextNumber,
  SYSTEM_HEADERS,
  INTERNAL_KEY,
  DEFAULT_TENANT,
  getContext,
  getTenantId,
  runWithTenant,
  runUnscoped,
  runWithContext,
  hasPerm,
};
