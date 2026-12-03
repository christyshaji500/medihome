const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { RefreshToken, RolePermission, Tenant } = require('./models');
const { ROLE_DEFAULTS } = require('../../common/permissions');
const { runWithTenant } = require('../../common/context');

const ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || 'dev-access-secret-change-me';
const ACCESS_TTL = process.env.ACCESS_TOKEN_TTL || '15m';
const REFRESH_DAYS = Number(process.env.REFRESH_TOKEN_DAYS || 7);

const hash = (t) => crypto.createHash('sha256').update(String(t)).digest('hex');

/** Effective permissions: the hospital's override for the role, or the defaults. */
async function permsFor(user) {
  if (!user.tenantId) return ROLE_DEFAULTS[user.role] || [];
  const override = await runWithTenant(user.tenantId, () => RolePermission.findOne({ role: user.role }).lean());
  return override ? override.perms : ROLE_DEFAULTS[user.role] || [];
}

async function signAccessToken(user) {
  const tenant = user.tenantId ? await Tenant.findById(user.tenantId).lean() : null;
  return jwt.sign(
    {
      sub: user._id.toString(),
      role: user.role,
      name: user.name,
      profileId: user.profileId || null,
      tenantId: user.tenantId || null,
      tenantName: tenant?.name || null,
      perms: await permsFor(user),
    },
    ACCESS_SECRET,
    { expiresIn: ACCESS_TTL, issuer: 'medihome-auth' }
  );
}

/** Short-lived token proving the password step passed; exchanged for a session after the 2FA code. */
const signMfaToken = (user) => jwt.sign({ sub: user._id.toString(), purpose: 'mfa' }, ACCESS_SECRET, { expiresIn: '5m', issuer: 'medihome-auth' });
function verifyMfaToken(token) {
  const payload = jwt.verify(token, ACCESS_SECRET, { issuer: 'medihome-auth' });
  if (payload.purpose !== 'mfa') throw new Error('wrong token');
  return payload.sub;
}

async function issueRefreshToken(user, { family, userAgent } = {}) {
  const token = crypto.randomBytes(48).toString('base64url');
  const doc = await RefreshToken.create({
    userId: user._id,
    tokenHash: hash(token),
    family: family || crypto.randomUUID(),
    expiresAt: new Date(Date.now() + REFRESH_DAYS * 24 * 60 * 60 * 1000),
    userAgent,
  });
  return { token, doc };
}

const cookieOptions = () => ({
  httpOnly: true,
  secure: process.env.COOKIE_SECURE === 'true',
  sameSite: 'lax',
  path: '/api',
  maxAge: REFRESH_DAYS * 24 * 60 * 60 * 1000,
});

module.exports = {
  hash, signAccessToken, signMfaToken, verifyMfaToken, issueRefreshToken, cookieOptions, permsFor,
  REFRESH_COOKIE: 'mh_refresh',
};
