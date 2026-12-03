require('../../common/tracing');
const http = require('http');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { rateLimit } = require('express-rate-limit');
const { RedisStore } = require('rate-limit-redis');
const jwt = require('jsonwebtoken');
const swaggerUi = require('swagger-ui-express');
const { createProxyMiddleware } = require('http-proxy-middleware');
const { routes } = require('./routes');
const { buildOpenApi } = require('./openapi');
const { setupMetrics } = require('../../common/metrics');
const { publish } = require('../../common/events');
const IORedis = require('ioredis');
const { REDIS_URL } = require('../../common/redis');

const SERVICES = {
  auth: process.env.AUTH_SERVICE_URL || 'http://localhost:4001',
  hospital: process.env.HOSPITAL_SERVICE_URL || 'http://localhost:4002',
  patient: process.env.PATIENT_SERVICE_URL || 'http://localhost:4003',
  clinical: process.env.CLINICAL_SERVICE_URL || 'http://localhost:4004',
  pharmacy: process.env.PHARMACY_SERVICE_URL || 'http://localhost:4005',
  billing: process.env.BILLING_SERVICE_URL || 'http://localhost:4006',
  notification: process.env.NOTIFICATION_SERVICE_URL || 'http://localhost:4007',
  caregiver: process.env.CAREGIVER_SERVICE_URL || 'http://localhost:4008',
  document: process.env.DOCUMENT_SERVICE_URL || 'http://localhost:4009',
  ipd: process.env.IPD_SERVICE_URL || 'http://localhost:4010',
  ai: process.env.AI_SERVICE_URL || 'http://localhost:4011',
  audit: process.env.AUDIT_SERVICE_URL || 'http://localhost:4012',
};
const ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || 'dev-access-secret-change-me';
const INTERNAL_KEY = process.env.INTERNAL_API_KEY || 'dev-internal-key';
const ORIGINS = (process.env.CORS_ORIGINS || 'http://localhost:3000').split(',');
const PASS_HEADERS = ['content-type', 'content-disposition', 'cache-control', 'content-length'];

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(helmet({ crossOriginResourcePolicy: false, contentSecurityPolicy: false }));
app.use(cors({ origin: ORIGINS, credentials: true }));
setupMetrics(app, 'gateway');

/* ---------- Real-time: Socket.io is proxied to notification-service (HTTP long-polling + WebSocket) ---------- */
const realtimeProxy = createProxyMiddleware({ target: SERVICES.notification, ws: true, changeOrigin: true, pathFilter: '/api/realtime' });
app.use(realtimeProxy);

// keep the exact request bytes so webhook signatures stay valid when forwarded
app.use(express.json({ limit: '12mb', verify: (req, _res, buf) => { req.rawBody = buf; } }));

/* ---------- Rate limits (shared across gateway instances via Redis) ---------- */
// No offline queue: if Redis is down, limiter calls fail fast and requests pass (passOnStoreError) instead of hanging.
const limiterRedis = new IORedis(REDIS_URL, { enableOfflineQueue: false, maxRetriesPerRequest: 1 });
limiterRedis.on('error', () => {});
const limiterStore = (prefix) => new RedisStore({ prefix: `rl:${prefix}:`, sendCommand: (...args) => limiterRedis.call(...args) });
const makeLimiter = (prefix, limit, minutes, message) => rateLimit({
  windowMs: minutes * 60 * 1000, limit, standardHeaders: true, legacyHeaders: false, passOnStoreError: true,
  store: limiterStore(prefix), message: { status: 'error', message },
});
const loginLimiter = makeLimiter('login', 30, 15, 'Too many login attempts. Try again in 15 minutes.');
const otpLimiter = makeLimiter('otp', 10, 15, 'Too many code requests. Try again in 15 minutes.');
const apiLimiter = makeLimiter('api', Number(process.env.API_RATE_LIMIT || 600), 1, 'Too many requests. Slow down a little.');
app.use('/api', apiLimiter);

/* ---------- Auth: verify access token, role and permission ---------- */
function authenticate(roles, perm) {
  return (req, res, next) => {
    if (roles === null) return next();
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) return res.status(401).json({ status: 'error', message: 'Authentication required', code: 'NO_TOKEN' });
    try {
      req.user = jwt.verify(token, ACCESS_SECRET, { issuer: 'medihome-auth' });
    } catch (err) {
      const expired = err.name === 'TokenExpiredError';
      return res.status(401).json({ status: 'error', message: expired ? 'Access token expired' : 'Invalid token', code: expired ? 'TOKEN_EXPIRED' : 'BAD_TOKEN' });
    }
    if (roles.length && !roles.includes(req.user.role)) return res.status(403).json({ status: 'error', message: 'You do not have access to this resource' });
    if (perm && !(req.user.perms || []).includes(perm)) return res.status(403).json({ status: 'error', message: 'Your role is not allowed to do this' });
    next();
  };
}

function identityHeaders(user) {
  const h = { 'x-internal-key': INTERNAL_KEY };
  if (user) {
    h['x-user-id'] = user.sub;
    h['x-user-role'] = user.role;
    if (user.profileId) h['x-user-profile'] = user.profileId;
    if (user.tenantId) h['x-tenant-id'] = user.tenantId;
    h['x-user-name'] = encodeURIComponent(user.name || '');
    h['x-user-perms'] = (user.perms || []).join(',');
  }
  return h;
}

/* ---------- Audit every change ---------- */
function audit(req, res, next) {
  if (req.method === 'GET' || req.method === 'OPTIONS') return next();
  const started = Date.now();
  res.on('finish', () => {
    if (!req.user && res.statusCode < 400) return; // public calls are covered by auth-service security events
    publish('audit.request', {
      tenantId: req.user?.tenantId, userId: req.user?.sub, name: req.user?.name, role: req.user?.role,
      method: req.method, path: req.originalUrl.split('?')[0], status: res.statusCode, ip: req.ip,
      userAgent: req.headers['user-agent'], durationMs: Date.now() - started,
    });
  });
  next();
}

/* ---------- Generic proxy (JSON and binary, e.g. PDFs and images) ---------- */
function proxy(service, servicePath) {
  return async (req, res) => {
    const path = servicePath
      .replace(/:(\w+)/g, (_, k) => encodeURIComponent(req.params[k]))
      .replace('*', req.params[0] ? req.params[0].replace(/^\/?/, '') : '');
    const qs = req.originalUrl.includes('?') ? req.originalUrl.slice(req.originalUrl.indexOf('?')) : '';
    const headers = { 'content-type': req.headers['content-type'] || 'application/json', ...identityHeaders(req.user) };
    if (service === 'auth' && req.headers.cookie) headers.cookie = req.headers.cookie;
    for (const h of ['user-agent', 'x-razorpay-signature', 'x-forwarded-for']) if (req.headers[h]) headers[h] = req.headers[h];
    try {
      const upstream = await fetch(`${SERVICES[service]}${path.startsWith('/') ? path : `/${path}`}${qs}`, {
        method: req.method,
        headers,
        body: ['GET', 'HEAD'].includes(req.method) ? undefined : (req.rawBody?.length ? req.rawBody : JSON.stringify(req.body || {})),
      });
      const cookies = upstream.headers.getSetCookie?.() || [];
      if (cookies.length) res.setHeader('set-cookie', cookies);
      PASS_HEADERS.forEach((h) => { const v = upstream.headers.get(h); if (v && h !== 'content-length') res.setHeader(h, v); });
      res.status(upstream.status).send(Buffer.from(await upstream.arrayBuffer()));
    } catch (err) {
      console.error(`[gateway] ${service} unreachable: ${err.message}`);
      res.status(503).json({ status: 'error', message: `The ${service} service is not reachable right now` });
    }
  };
}

for (const [method, publicPath, service, servicePath, roles, perm] of routes) {
  const middleware = [authenticate(roles, perm), audit];
  if (roles === null && /^\/api\/\w+$/.test(publicPath)) middleware.unshift(loginLimiter); // login endpoints
  if (/otp\/request|mfa\/verify/.test(publicPath)) middleware.unshift(otpLimiter);
  app[method](publicPath, ...middleware, proxy(service, servicePath));
}

/* ---------- Aggregated admin dashboard (fan-out to every service) ---------- */
app.get('/api/admin/stats', authenticate(['admin']), async (req, res) => {
  const headers = identityHeaders(req.user);
  const names = ['hospital', 'patient', 'clinical', 'pharmacy', 'billing', 'ipd', 'caregiver'];
  const results = await Promise.allSettled(names.map((n) => fetch(`${SERVICES[n]}/stats`, { headers, signal: AbortSignal.timeout(5000) }).then((r) => r.json())));
  const data = {};
  results.forEach((r, i) => { data[names[i]] = r.status === 'fulfilled' ? r.value.data : null; });
  res.json({ status: 'success', message: 'OK', data });
});

app.get('/health', (_req, res) => res.json({ service: 'gateway', status: 'ok' }));

/* ---------- Health of the whole system ---------- */
app.get('/api/health', async (_req, res) => {
  const entries = await Promise.all(Object.entries(SERVICES).map(async ([name, url]) => {
    try {
      const r = await fetch(`${url}/health`, { signal: AbortSignal.timeout(2000) });
      const body = await r.json();
      return [name, body.status === 'ok' && body.db !== false ? 'ok' : 'degraded'];
    } catch { return [name, 'down']; }
  }));
  const services = Object.fromEntries(entries);
  res.status(Object.values(services).every((s) => s === 'ok') ? 200 : 503).json({ gateway: 'ok', services });
});

/* ---------- API docs ---------- */
const openapi = buildOpenApi(routes);
app.get('/api/openapi.json', (_req, res) => res.json(openapi));
app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openapi, { customSiteTitle: 'Medihome API' }));
app.get('/api/routes', (_req, res) => res.json(routes.map(([m, p, s, , r, perm]) => ({ method: m.toUpperCase(), path: p, service: s, roles: r, perm }))));

app.use((_req, res) => res.status(404).json({ status: 'error', message: 'Route not found' }));

process.on('unhandledRejection', (err) => console.warn('[gateway] unhandled:', err?.message || err));

const PORT = process.env.PORT || 4000;
const server = http.createServer(app);
server.on('upgrade', realtimeProxy.upgrade);
if (require.main === module) {
  server.listen(PORT, () => console.log(`[gateway] listening on ${PORT} with ${routes.length} routes`));
}

module.exports = { app, server, SERVICES };
