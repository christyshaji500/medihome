require('../../common/tracing');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const cookieParser = require('cookie-parser');
const { authenticator } = require('otplib');
const QRCode = require('qrcode');
const {
  createApp, finalize, start, asyncHandler, HttpError, ok, requireRole, requirePerm, requireInternal,
  callService, withRetry, runWithTenant, DEFAULT_TENANT,
} = require('../../common');
const { publish } = require('../../common/events');
const { validate, z } = require('../../common/validate');
const { ALL_PERMISSIONS, ROLE_DEFAULTS, ROLES } = require('../../common/permissions');
const { User, RefreshToken, Otp, Tenant, RolePermission } = require('./models');
const {
  hash, signAccessToken, signMfaToken, verifyMfaToken, issueRefreshToken, cookieOptions, REFRESH_COOKIE,
} = require('./tokens');

const PATIENT_SERVICE = process.env.PATIENT_SERVICE_URL || 'http://localhost:4003';
const MAX_FAILED = 5;
const LOCK_MINUTES = 15;
const STAFF_ROLES = ['op', 'lab', 'pharmacy', 'nurse', 'coordinator'];

const app = createApp('auth-service');
app.use(cookieParser());
authenticator.options = { window: 1 };

const security = (event, user, extra = {}) =>
  publish('audit.security', { event, userId: user?._id?.toString(), name: user?.name, role: user?.role, tenantId: user?.tenantId, ...extra });

async function startSession(res, user, userAgent, family) {
  const accessToken = await signAccessToken(user);
  const { token } = await issueRefreshToken(user, { family, userAgent });
  res.cookie(REFRESH_COOKIE, token, cookieOptions());
  return { token: accessToken, user: user.toPublic() };
}

const revokeAll = (userId) => RefreshToken.updateMany({ userId, revokedAt: null }, { revokedAt: new Date() });

/* ---------------- Login (one endpoint per role, matches spec: POST api/<role>) ---------------- */
app.post('/login/:role', asyncHandler(async (req, res) => {
  const { role } = req.params;
  if (!ROLES[role]) throw new HttpError(404, 'Unknown portal');
  const identifier = String(req.body.username || req.body.email || '').trim().toLowerCase();
  const { password } = req.body;
  if (!identifier || !password) throw new HttpError(400, 'Enter your username or email and password');

  const user = await User.findOne({ role, $or: [{ email: identifier }, { username: identifier }] });
  if (user?.lockedUntil && user.lockedUntil > new Date()) {
    throw new HttpError(429, `Too many failed attempts. Try again after ${user.lockedUntil.toLocaleTimeString('en-IN')}.`);
  }
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    if (user) {
      user.failedLogins += 1;
      if (user.failedLogins >= MAX_FAILED) { user.lockedUntil = new Date(Date.now() + LOCK_MINUTES * 60000); user.failedLogins = 0; }
      await user.save();
      security('login.failed', user);
    }
    throw new HttpError(401, 'That username or password is not correct');
  }
  if (user.isBlocked) throw new HttpError(403, 'This account has been blocked. Contact the hospital admin.');
  if (user.tenantId) {
    const tenant = await Tenant.findById(user.tenantId);
    if (tenant && !tenant.active) throw new HttpError(403, 'This hospital account is suspended.');
  }
  user.failedLogins = 0;
  user.lockedUntil = undefined;

  if (user.mfa?.enabled) {
    await user.save();
    return ok(res, { mfaRequired: true, mfaToken: signMfaToken(user) }, 'Enter the code from your authenticator app');
  }
  user.lastLoginAt = new Date();
  await user.save();
  security('login.success', user);
  ok(res, await startSession(res, user, req.headers['user-agent']), 'Logged in successfully');
}));

/* ---------------- Two-factor authentication (TOTP, for staff) ---------------- */
app.post('/mfa/verify', validate({ body: z.object({ mfaToken: z.string(), code: z.string().min(6) }) }), asyncHandler(async (req, res) => {
  let userId;
  try { userId = verifyMfaToken(req.body.mfaToken); } catch { throw new HttpError(401, 'Your sign-in took too long. Start again.'); }
  const user = await User.findById(userId);
  if (!user?.mfa?.enabled) throw new HttpError(400, 'Two-factor authentication is not enabled');
  const code = req.body.code.replace(/\s/g, '');
  let valid = authenticator.check(code, user.mfa.secret);
  if (!valid) {
    const idx = user.mfa.recoveryCodes.indexOf(hash(code.toUpperCase()));
    if (idx >= 0) { user.mfa.recoveryCodes.splice(idx, 1); valid = true; security('mfa.recovery-code-used', user); }
  }
  if (!valid) { security('mfa.failed', user); throw new HttpError(401, 'That code is not correct'); }
  user.lastLoginAt = new Date();
  await user.save();
  security('login.success', user, { mfa: true });
  ok(res, await startSession(res, user, req.headers['user-agent']), 'Logged in successfully');
}));

app.post('/mfa/setup', requireRole(), asyncHandler(async (req, res) => {
  if (req.user.role === 'patient') throw new HttpError(400, 'Patients sign in with email codes instead');
  const user = await User.findById(req.user.id);
  const secret = authenticator.generateSecret();
  user.mfa.pendingSecret = secret;
  await user.save();
  const otpauth = authenticator.keyuri(user.email || user.username, 'Medihome', secret);
  ok(res, { secret, otpauth, qr: await QRCode.toDataURL(otpauth) }, 'Scan the QR code with your authenticator app');
}));

app.post('/mfa/enable', requireRole(), validate({ body: z.object({ code: z.string().min(6) }) }), asyncHandler(async (req, res) => {
  const user = await User.findById(req.user.id);
  if (!user.mfa.pendingSecret || !authenticator.check(req.body.code.replace(/\s/g, ''), user.mfa.pendingSecret)) {
    throw new HttpError(400, 'That code is not correct. Check the time on your phone and try again.');
  }
  const recovery = Array.from({ length: 8 }, () => crypto.randomBytes(4).toString('hex').toUpperCase());
  user.mfa = { enabled: true, secret: user.mfa.pendingSecret, pendingSecret: undefined, recoveryCodes: recovery.map(hash) };
  await user.save();
  security('mfa.enabled', user);
  ok(res, { recoveryCodes: recovery }, 'Two-factor authentication is on');
}));

app.post('/mfa/disable', requireRole(), validate({ body: z.object({ code: z.string().min(6) }) }), asyncHandler(async (req, res) => {
  const user = await User.findById(req.user.id);
  if (!user.mfa?.enabled || !authenticator.check(req.body.code.replace(/\s/g, ''), user.mfa.secret)) {
    throw new HttpError(400, 'That code is not correct');
  }
  user.mfa = { enabled: false, recoveryCodes: [] };
  await user.save();
  security('mfa.disabled', user);
  ok(res, user.toPublic(), 'Two-factor authentication is off');
}));

/* ---------------- Passwordless email OTP login (patients) ---------------- */
app.post('/otp/request', validate({ body: z.object({ email: z.string().email('Enter a valid email') }) }), asyncHandler(async (req, res) => {
  const email = req.body.email.toLowerCase();
  const user = await User.findOne({ email, role: 'patient' });
  // Same response whether or not the account exists, so emails can't be probed.
  if (user && !user.isBlocked) {
    const recent = await Otp.countDocuments({ email, createdAt: { $gte: new Date(Date.now() - 10 * 60000) } });
    if (recent >= 3) throw new HttpError(429, 'Too many codes requested. Wait 10 minutes.');
    const code = String(crypto.randomInt(100000, 1000000));
    await Otp.create({ email, codeHash: hash(code), expiresAt: new Date(Date.now() + 10 * 60000) });
    await runWithTenant(user.tenantId, () => publish('email.send', {
      to: email,
      subject: `Your Medihome sign-in code: ${code}`,
      text: `Hello ${user.name},\n\nYour sign-in code is ${code}. It expires in 10 minutes.\nIf you didn't ask for it, you can ignore this email.`,
    }));
  }
  ok(res, null, 'If that email is registered, a 6-digit code is on its way');
}));

app.post('/otp/verify', validate({ body: z.object({ email: z.string().email(), code: z.string().length(6, 'Enter the 6-digit code') }) }), asyncHandler(async (req, res) => {
  const email = req.body.email.toLowerCase();
  const otp = await Otp.findOne({ email, expiresAt: { $gt: new Date() } }).sort({ createdAt: -1 });
  if (!otp) throw new HttpError(401, 'That code has expired. Request a new one.');
  if (otp.attempts >= 5) throw new HttpError(429, 'Too many wrong attempts. Request a new code.');
  if (otp.codeHash !== hash(req.body.code)) {
    otp.attempts += 1;
    await otp.save();
    throw new HttpError(401, 'That code is not correct');
  }
  await Otp.deleteMany({ email });
  const user = await User.findOne({ email, role: 'patient' });
  if (!user || user.isBlocked) throw new HttpError(403, 'Account is not active');
  user.lastLoginAt = new Date();
  await user.save();
  security('login.success', user, { otp: true });
  ok(res, await startSession(res, user, req.headers['user-agent']), 'Logged in successfully');
}));

/* ---------------- Refresh: rotate token, detect reuse ---------------- */
app.post('/refresh', asyncHandler(async (req, res) => {
  const presented = req.cookies[REFRESH_COOKIE] || req.body.refreshToken;
  if (!presented) throw new HttpError(401, 'No session');

  const existing = await RefreshToken.findOne({ tokenHash: hash(presented) });
  if (!existing || existing.expiresAt < new Date()) {
    res.clearCookie(REFRESH_COOKIE, { path: '/api' });
    throw new HttpError(401, 'Session expired. Please log in again.');
  }
  if (existing.revokedAt) {
    // A rotated token was replayed: someone may have stolen it. Kill the whole family.
    await RefreshToken.updateMany({ family: existing.family, revokedAt: null }, { revokedAt: new Date() });
    res.clearCookie(REFRESH_COOKIE, { path: '/api' });
    publish('audit.security', { event: 'refresh.reuse-detected', userId: existing.userId.toString() });
    throw new HttpError(401, 'Session was revoked for security. Please log in again.');
  }

  const user = await User.findById(existing.userId);
  if (!user || user.isBlocked) {
    existing.revokedAt = new Date();
    await existing.save();
    res.clearCookie(REFRESH_COOKIE, { path: '/api' });
    throw new HttpError(401, 'Account is not active');
  }

  const accessToken = await signAccessToken(user);
  const { token, doc } = await issueRefreshToken(user, { family: existing.family, userAgent: req.headers['user-agent'] });
  existing.revokedAt = new Date();
  existing.replacedBy = doc._id.toString();
  await existing.save();
  res.cookie(REFRESH_COOKIE, token, cookieOptions());
  ok(res, { token: accessToken, user: user.toPublic() }, 'Token refreshed');
}));

/* ---------------- Logout (spec: POST api/<role>/logout) ---------------- */
app.post('/logout', asyncHandler(async (req, res) => {
  // Cookie first; the spec's { "token": "..." } body is also accepted.
  const presented = req.cookies[REFRESH_COOKIE] || req.body.refreshToken || req.body.token;
  if (presented) {
    const existing = await RefreshToken.findOne({ tokenHash: hash(presented) });
    if (existing) await RefreshToken.updateMany({ family: existing.family, revokedAt: null }, { revokedAt: new Date() });
  }
  res.clearCookie(REFRESH_COOKIE, { path: '/api' });
  res.json({ message: 'Logout successful' });
}));

app.get('/me', requireRole(), asyncHandler(async (req, res) => {
  const user = await User.findById(req.user.id);
  if (!user) throw new HttpError(404, 'User not found');
  ok(res, user.toPublic());
}));

app.patch('/me', requireRole(), validate({ body: z.object({ language: z.enum(['en', 'ml', 'hi']).optional(), phone: z.string().optional() }) }), asyncHandler(async (req, res) => {
  const user = await User.findByIdAndUpdate(req.user.id, req.body, { new: true });
  ok(res, user.toPublic(), 'Saved');
}));

app.post('/password', requireRole(), validate({ body: z.object({ current: z.string(), next: z.string().min(8, 'Use at least 8 characters') }) }), asyncHandler(async (req, res) => {
  const user = await User.findById(req.user.id);
  if (!(await bcrypt.compare(req.body.current, user.passwordHash))) throw new HttpError(400, 'Your current password is not correct');
  user.passwordHash = await bcrypt.hash(req.body.next, 10);
  await user.save();
  await revokeAll(user._id);
  security('password.changed', user);
  ok(res, null, 'Password changed. Other devices have been signed out.');
}));

/* ---------------- Patient self-registration ---------------- */
const registerSchema = z.object({
  firstName: z.string().trim().min(1, 'First name is required'),
  lastName: z.string().trim().optional(),
  email: z.string().email('Enter a valid email'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  phoneNumber: z.string().optional(),
  gender: z.string().optional(),
  dob: z.string().optional(),
  tenantId: z.string().optional(),
});
app.post('/register/patient', validate({ body: registerSchema }), asyncHandler(async (req, res) => {
  const { firstName, lastName, email, password, phoneNumber, gender, dob } = req.body;
  const tenantId = req.body.tenantId || DEFAULT_TENANT;
  const tenant = await Tenant.findById(tenantId);
  if (!tenant || !tenant.active) throw new HttpError(400, 'Choose a hospital');
  if (await User.findOne({ email: email.toLowerCase() })) throw new HttpError(409, 'An account with that email already exists');

  const user = await runWithTenant(tenantId, async () => {
    const u = await User.create({
      role: 'patient', email, phone: phoneNumber, name: `${firstName} ${lastName || ''}`.trim(), passwordHash: await bcrypt.hash(password, 10),
    });
    try {
      const patient = await callService(PATIENT_SERVICE, '/internal/patients', {
        method: 'POST',
        body: { firstName, lastName, email, phoneNumber, gender: gender || undefined, dob, userId: u._id.toString(), source: 'online' },
      });
      u.profileId = patient.data._id;
      await u.save();
    } catch (err) {
      await u.deleteOne();
      throw err;
    }
    publish('patient.registered', { patientId: u.profileId, name: u.name, email });
    return u;
  });
  ok(res, await startSession(res, user, req.headers['user-agent']), 'Account created', 201);
}));

/* ---------------- Staff accounts (admin) ---------------- */
app.get('/staff', requireRole('admin'), asyncHandler(async (_req, res) => {
  const staff = await User.find({ role: { $in: [...STAFF_ROLES, 'admin'] } }).sort({ role: 1, name: 1 });
  ok(res, staff.map((s) => ({ ...s.toPublic(), roleLabel: ROLES[s.role] })));
}));

app.post('/staff', requirePerm('staff.manage'), validate({
  body: z.object({
    name: z.string().min(1, 'Name is required'),
    email: z.string().email('Enter a valid email'),
    role: z.enum(STAFF_ROLES, { errorMap: () => ({ message: 'Choose a workspace' }) }),
    password: z.string().min(6, 'At least 6 characters'),
    phone: z.string().optional(),
  }),
}), asyncHandler(async (req, res) => {
  const { name, email, role, password, phone } = req.body;
  const user = await User.create({ role, name, email, phone, passwordHash: await bcrypt.hash(password, 10) });
  publish('staff.created', { userId: user._id.toString(), role, name, email });
  ok(res, user.toPublic(), 'Staff account created', 201);
}));

app.patch('/staff/:id/block', requirePerm('staff.manage'), asyncHandler(async (req, res) => {
  const user = await User.findOne({ _id: req.params.id, role: { $in: STAFF_ROLES } });
  if (!user) throw new HttpError(404, 'Staff member not found');
  user.isBlocked = req.body.blocked ?? !user.isBlocked;
  await user.save();
  if (user.isBlocked) await revokeAll(user._id);
  security(user.isBlocked ? 'user.blocked' : 'user.unblocked', user, { by: req.user.name });
  ok(res, user.toPublic(), user.isBlocked ? 'Staff member blocked' : 'Staff member unblocked');
}));

/* ---------------- Roles & permissions (admin) ---------------- */
app.get('/permissions', requireRole('admin'), asyncHandler(async (_req, res) => {
  const overrides = await RolePermission.find().lean();
  const byRole = Object.fromEntries(overrides.map((o) => [o.role, o.perms]));
  const roles = Object.keys(ROLE_DEFAULTS).filter((r) => r !== 'platform').map((role) => ({
    role, label: ROLES[role], perms: byRole[role] || ROLE_DEFAULTS[role], customised: Boolean(byRole[role]),
  }));
  ok(res, { catalog: ALL_PERMISSIONS, roles });
}));

app.put('/permissions/:role', requireRole('admin'), validate({ body: z.object({ perms: z.array(z.string()) }) }), asyncHandler(async (req, res) => {
  const { role } = req.params;
  if (!ROLE_DEFAULTS[role] || role === 'platform') throw new HttpError(404, 'Unknown role');
  const perms = req.body.perms.filter((p) => ALL_PERMISSIONS[p]);
  if (role === 'admin' && !perms.includes('staff.manage')) throw new HttpError(400, 'Admins must keep "Create and block staff accounts"');
  await RolePermission.findOneAndUpdate({ role }, { role, perms }, { upsert: true, new: true });
  publish('audit.security', { event: 'permissions.changed', role, perms, by: req.user.name });
  ok(res, { role, perms }, `Permissions updated. ${ROLES[role]} users get them at their next sign-in.`);
}));

app.post('/permissions/:role/reset', requireRole('admin'), asyncHandler(async (req, res) => {
  await RolePermission.deleteOne({ role: req.params.role });
  ok(res, { role: req.params.role, perms: ROLE_DEFAULTS[req.params.role] }, 'Reset to defaults');
}));

/* ---------------- Hospitals / branches (multi-tenant) ---------------- */
app.get('/tenants/public', asyncHandler(async (_req, res) => {
  ok(res, await Tenant.find({ active: true }).select('name city').sort({ name: 1 }).lean());
}));

app.get('/tenants', requireRole('platform'), asyncHandler(async (_req, res) => {
  const tenants = await Tenant.find().sort({ createdAt: 1 }).lean();
  const counts = await User.aggregate([{ $group: { _id: { t: '$tenantId', r: '$role' }, n: { $sum: 1 } } }]);
  ok(res, tenants.map((t) => ({
    ...t,
    users: counts.filter((c) => c._id.t === t._id).reduce((s, c) => s + c.n, 0),
    patients: counts.find((c) => c._id.t === t._id && c._id.r === 'patient')?.n || 0,
  })));
}));

app.post('/tenants', requireRole('platform'), validate({
  body: z.object({
    code: z.string().regex(/^[a-z0-9-]{2,20}$/, 'Use 2-20 lowercase letters, numbers or dashes'),
    name: z.string().min(2, 'Hospital name is required'),
    city: z.string().optional(),
    phone: z.string().optional(),
    adminName: z.string().min(1, 'Admin name is required'),
    adminUsername: z.string().min(3, 'At least 3 characters'),
    adminPassword: z.string().min(8, 'At least 8 characters'),
  }),
}), asyncHandler(async (req, res) => {
  const b = req.body;
  if (await Tenant.findById(b.code)) throw new HttpError(409, 'That code is already used');
  if (await User.findOne({ username: b.adminUsername.toLowerCase() })) throw new HttpError(409, 'That admin username is taken');
  const tenant = await Tenant.create({ _id: b.code, name: b.name, city: b.city, phone: b.phone });
  await runWithTenant(tenant._id, async () => User.create({
    role: 'admin', username: b.adminUsername, name: b.adminName, passwordHash: await bcrypt.hash(b.adminPassword, 10),
  }));
  await runWithTenant(tenant._id, () => publish('tenant.created', { tenantId: tenant._id, name: tenant.name }));
  ok(res, tenant, `${tenant.name} created. Its admin can log in as ${b.adminUsername}.`, 201);
}));

app.patch('/tenants/:id', requireRole('platform'), asyncHandler(async (req, res) => {
  const { name, city, phone, address, active } = req.body;
  const tenant = await Tenant.findByIdAndUpdate(req.params.id, { name, city, phone, address, active }, { new: true, runValidators: true });
  if (!tenant) throw new HttpError(404, 'Hospital not found');
  ok(res, tenant, active === false ? 'Hospital suspended' : 'Hospital updated');
}));

app.get('/tenant', requireRole(), asyncHandler(async (req, res) => {
  ok(res, req.user.tenantId ? await Tenant.findById(req.user.tenantId) : null);
}));

/* ---------------- Internal endpoints used by other services ---------------- */
app.post('/internal/users', requireInternal, asyncHandler(async (req, res) => {
  const { role, email, username, password, name, profileId, phone } = req.body;
  const user = await User.create({ role, email, username, name, phone, profileId, passwordHash: await bcrypt.hash(password, 10) });
  ok(res, user.toPublic(), 'User created', 201);
}));

app.get('/internal/users/by-profile/:profileId', requireInternal, asyncHandler(async (req, res) => {
  const user = await User.findOne({ profileId: req.params.profileId });
  ok(res, user ? user.toPublic() : null);
}));

app.get('/internal/users/by-role/:role', requireInternal, asyncHandler(async (req, res) => {
  ok(res, await User.find({ role: req.params.role, isBlocked: false }).select('name email role').lean());
}));

app.patch('/internal/users/by-profile/:profileId', requireInternal, asyncHandler(async (req, res) => {
  const user = await User.findOne({ profileId: req.params.profileId });
  if (!user) return ok(res, null, 'No linked account');
  if (typeof req.body.blocked === 'boolean') {
    user.isBlocked = req.body.blocked;
    if (user.isBlocked) await revokeAll(user._id);
  }
  if (req.body.name) user.name = req.body.name;
  if (req.body.email) user.email = req.body.email;
  await user.save();
  ok(res, user.toPublic());
}));

app.delete('/internal/users/by-profile/:profileId', requireInternal, asyncHandler(async (req, res) => {
  const user = await User.findOneAndDelete({ profileId: req.params.profileId });
  if (user) await RefreshToken.deleteMany({ userId: user._id });
  ok(res, null, 'Account removed');
}));

finalize(app);

/* ---------------- Seed: default hospital and staff accounts ---------------- */
async function seed() {
  if (!(await Tenant.findById(DEFAULT_TENANT))) {
    await Tenant.create({ _id: DEFAULT_TENANT, name: 'Medihome Main Hospital', city: 'Kochi', phone: '0484 400 1234' });
    console.log('[auth-service] seeded default hospital');
  }
  // Platform owner (manages hospitals; not tied to one)
  if (!(await User.findOne({ role: 'platform' }))) {
    await User.create({
      role: 'platform', username: process.env.PLATFORM_USERNAME || 'platform', name: 'Platform Owner',
      passwordHash: await bcrypt.hash(process.env.PLATFORM_PASSWORD || 'platform123', 10),
    });
  }
  await runWithTenant(DEFAULT_TENANT, async () => {
    const defaults = [
      { role: 'admin', username: process.env.ADMIN_USERNAME || 'admin', name: 'Hospital Admin', password: process.env.ADMIN_PASSWORD || 'admin123' },
      { role: 'op', email: 'reception@medihome.in', name: 'Anjali Menon', password: 'password' },
      { role: 'lab', email: 'lab@medihome.in', name: 'Rahul Varma', password: 'password' },
      { role: 'pharmacy', email: 'pharmacy@medihome.in', name: 'Fathima Rasheed', password: 'password' },
      { role: 'nurse', email: 'nurse@medihome.in', name: 'Sr. Mary Joseph', password: 'password' },
      { role: 'coordinator', email: 'coordinator@medihome.in', name: 'Deepa Krishnan', password: 'password' },
    ];
    for (const { password, ...d } of defaults) {
      const exists = await User.findOne({ role: d.role, $or: [{ email: d.email || '__' }, { username: d.username || '__' }] });
      if (!exists) {
        await User.create({ ...d, passwordHash: await bcrypt.hash(password, 10) });
        console.log(`[auth-service] seeded ${d.role} account ${d.email || d.username}`);
      }
    }
  });
}

if (require.main === module) {
  start(app, {
    name: 'auth-service',
    port: process.env.PORT || 4001,
    mongoName: 'medihome_auth',
    onReady: () => withRetry(seed, 'auth seed'),
  });
}

module.exports = { app, seed };
