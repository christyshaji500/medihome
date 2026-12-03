const mongoose = require('mongoose');
const { ROLES } = require('../../common/permissions');

/** A hospital / branch. `_id` is a short code (e.g. "main", "kochi") used as tenantId everywhere. */
const Tenant = mongoose.model('Tenant', new mongoose.Schema({
  _id: { type: String, lowercase: true, trim: true, match: [/^[a-z0-9-]{2,20}$/, 'Use 2-20 lowercase letters, numbers or dashes'] },
  name: { type: String, required: [true, 'Hospital name is required'], trim: true },
  city: String,
  address: String,
  phone: String,
  email: String,
  active: { type: Boolean, default: true },
}, { timestamps: true, multiTenant: false }));

const userSchema = new mongoose.Schema(
  {
    role: { type: String, enum: Object.keys(ROLES), required: true },
    username: { type: String, trim: true, lowercase: true, sparse: true, unique: true },
    email: { type: String, trim: true, lowercase: true, sparse: true, unique: true },
    phone: String,
    passwordHash: { type: String, required: true },
    name: { type: String, required: true },
    // id of the matching record in the owning service (doctor id, patient id, caregiver id ...)
    profileId: { type: String, index: true },
    isBlocked: { type: Boolean, default: false },
    lastLoginAt: Date,
    failedLogins: { type: Number, default: 0 },
    lockedUntil: Date,
    mfa: {
      enabled: { type: Boolean, default: false },
      secret: String,
      pendingSecret: String,
      recoveryCodes: [String], // sha256 hashes
    },
    language: { type: String, enum: ['en', 'ml', 'hi'], default: 'en' },
  },
  { timestamps: true }
);

userSchema.methods.toPublic = function toPublic() {
  return {
    id: this._id.toString(),
    role: this.role,
    name: this.name,
    email: this.email,
    username: this.username,
    phone: this.phone,
    profileId: this.profileId,
    tenantId: this.tenantId,
    isBlocked: this.isBlocked,
    mfaEnabled: Boolean(this.mfa?.enabled),
    language: this.language,
    lastLoginAt: this.lastLoginAt,
    createdAt: this.createdAt,
  };
};

/**
 * Opaque refresh tokens. Only a SHA-256 hash is stored.
 * Every refresh rotates the token; tokens from the same login share a `family`
 * so a replayed (already-rotated) token revokes the whole family.
 */
const refreshTokenSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    tokenHash: { type: String, required: true, unique: true },
    family: { type: String, required: true, index: true },
    expiresAt: { type: Date, required: true },
    revokedAt: Date,
    replacedBy: String,
    userAgent: String,
  },
  { timestamps: true, multiTenant: false }
);
refreshTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

/** One-time codes for passwordless patient login (sent by email). */
const otpSchema = new mongoose.Schema({
  email: { type: String, lowercase: true, index: true },
  codeHash: String,
  attempts: { type: Number, default: 0 },
  expiresAt: Date,
}, { timestamps: true, multiTenant: false });
otpSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

/** Per-hospital override of a role's permissions. */
const RolePermission = mongoose.model('RolePermission', new mongoose.Schema({
  role: { type: String, required: true },
  perms: [String],
}, { timestamps: true }).index({ tenantId: 1, role: 1 }, { unique: true }));

module.exports = {
  Tenant,
  User: mongoose.model('User', userSchema),
  RefreshToken: mongoose.model('RefreshToken', refreshTokenSchema),
  Otp: mongoose.model('Otp', otpSchema),
  RolePermission,
};
