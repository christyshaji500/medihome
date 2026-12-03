# 7. Security

Medihome holds medical and financial data, so security is designed in layers. Each layer is described below with the reason for it.

## 1. Authentication

### Access token + refresh token

| | Access token | Refresh token |
| --- | --- | --- |
| Format | JWT signed with `JWT_ACCESS_SECRET` | 48 random bytes (opaque) |
| Lifetime | 15 minutes (`ACCESS_TOKEN_TTL`) | 7 days (`REFRESH_TOKEN_DAYS`) |
| Stored in the browser | **Memory only** (a JavaScript variable) | **httpOnly, SameSite=Lax cookie** on path `/api` (`Secure` when `COOKIE_SECURE=true`) |
| Stored on the server | Not stored | Only its SHA-256 **hash**, with user, family id, expiry and device |
| Contains | user id, role, name, profile id, tenant id and name, permissions | nothing readable |

**Why this split?** Access tokens are short-lived, so a stolen one is useful for minutes at most, and keeping them in memory means injected scripts can't read them from storage. The refresh token can't be read by JavaScript at all. On page load the app calls `/api/auth/refresh`, the cookie is sent automatically, and the user stays signed in.

### Rotation and reuse detection

Every refresh **replaces** the refresh token and revokes the old one. If an old, already-used token is presented again, someone must have copied it. The auth service then revokes **every token in that session family** and logs a `refresh.reuse-detected` security event, so both the thief and the real user are signed out and the real user simply signs in again. Tested in `tests/integration/auth.test.js`.

### Other protections

- **Account lockout:** 5 wrong passwords lock the account for 15 minutes.
- **Rate limits** at the gateway on login, OTP and the general API (Redis-backed).
- **Generic error messages:** "That username or password is not correct" never reveals which part was wrong or whether the account exists. The OTP request always says "if that email is registered…".
- **Blocking** a user or suspending a hospital takes effect at the next refresh (within 15 minutes) and revokes their refresh tokens.
- **Changing the password** signs out every device.

### Two-factor authentication (staff)

TOTP, as used by Google/Microsoft Authenticator. Setup shows a QR code; the user confirms with a code; 8 single-use **recovery codes** are shown once and stored hashed. With 2FA on, the password step returns a 5-minute `mfaToken` and only the second step issues real tokens. **Why TOTP and not SMS?** It's free, works offline, and isn't vulnerable to SIM swapping.

### Patient email OTP

Patients can sign in with a 6-digit code emailed to them. The code is stored hashed, expires automatically (MongoDB TTL index), and allows limited attempts.

## 2. Authorisation

Two levels, checked at **both** the gateway and the service (defence in depth):

1. **Role**: which workspace and routes you can use (`admin`, `doctor`, `op`, `lab`, `pharmacy`, `nurse`, `coordinator`, `caregiver`, `patient`, `platform`). Defined per route in `gateway/src/routes.js`.
2. **Permission**: sensitive actions inside a workspace:

| Permission | Default roles |
| --- | --- |
| `patients.delete` | admin |
| `billing.discount` | admin, reception |
| `billing.void`, `billing.refund` | admin |
| `pharmacy.discount`, `pharmacy.purchase` | admin, pharmacy |
| `claims.manage` | admin, reception |
| `ipd.admit` | admin, doctor, reception |
| `ipd.discharge` | admin, doctor |
| `staff.manage`, `audit.view`, `reports.view` | admin |
| `care.manage` | admin, coordinator |

The hospital admin can change these per role (**Roles & permissions**). Permissions travel in the JWT, so checking them costs nothing.

**Ownership checks** go further: a patient can only see their own invoices, reports, files, admissions and video room; a doctor only joins video rooms for their own appointments; a caregiver only sees and acts on their own shifts.

## 3. Service-to-service trust

Services sit on a private Docker network. They accept user identity (`x-user-*`, `x-tenant-id`) **only** if the request also carries `x-internal-key` equal to `INTERNAL_API_KEY`. Otherwise the request is anonymous. `/internal/*` endpoints require the key. Tested in `tests/integration/billing.test.js`. Only the gateway (4000) and frontend (3000) need to be reachable from outside.

## 4. Multi-tenant isolation

Each hospital's data is isolated automatically by a global Mongoose plugin. Every query, update, delete, count and aggregation gets `tenantId` added from the request context, and every new document is stamped. A record id from another hospital returns "not found". See [02-architecture.md](02-architecture.md#multi-tenancy-several-hospitals-on-one-installation).

## 5. Files and documents

- Uploads are type-checked (JPG, PNG, WebP, PDF only) and size-limited (8 MB).
- Files live in MinIO, which is never exposed publicly. Downloads use **HMAC-signed URLs that expire**, so a forwarded link stops working.
- Only the uploader or an admin can delete a file. Patients only see their own files.
- **Signed PDFs:** each document's content hash is signed with an RSA private key held by document-service. Anyone can scan the QR code and the `/verify` page checks the signature with the public key, so a forged or altered prescription or bill fails verification.

## 6. Payments

- The amount is always taken from the server-side invoice, never from the browser.
- Razorpay's checkout result is accepted only after verifying `HMAC_SHA256(order_id|payment_id, key_secret)`. Webhooks are verified against the **raw request body**. Comparisons use `crypto.timingSafeEqual`.
- Payments with the same reference are idempotent (no double-counting on retries).
- Only Razorpay **test** keys are used in this project (live payments ❌).

## 7. Audit log

Every change through the gateway (method, path, user, role, hospital, status, IP, duration) and every security event (sign-in, failure, 2FA on/off, recovery-code use, password change, permission change, refresh-token reuse) is written to audit-service, kept for `AUDIT_RETENTION_DAYS` (default 365), and searchable by admins with `audit.view`.

## 8. HTTP hardening

- `helmet` security headers on the gateway; `X-Content-Type-Options`, `Referrer-Policy` and a `Permissions-Policy` that allows camera and location only for this site (and the Jitsi frame) on the frontend.
- CORS limited to `CORS_ORIGINS`. Since the browser uses the same origin, CORS is mostly unused.
- JSON body size limits; Zod validation on inputs.
- Containers run as the non-root `node` user.

## 9. AI safety

AI features are **decision support only** and labelled that way in the interface. Red-flag symptoms are always handled by deterministic rules that advise calling 108. The discharge summary is a draft the doctor must approve. Interaction warnings are recorded on the prescription if the doctor overrides them.

## Before going live: checklist

- [ ] Replace **every** secret in `.env` (`JWT_ACCESS_SECRET`, `INTERNAL_API_KEY`, `FILE_URL_SECRET`, database, RabbitMQ and MinIO passwords) with long random values. Generate one with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.
- [ ] `SEED_DEMO=false`, and change `ADMIN_PASSWORD` and `PLATFORM_PASSWORD`.
- [ ] Serve over **HTTPS** and set `COOKIE_SECURE=true`.
- [ ] Don't publish the RabbitMQ, MinIO or Mailpit ports (`docker-compose.prod.yml` removes them).
- [ ] Back up MongoDB and MinIO.
- [ ] Ask every staff member to turn on 2FA.
- [ ] Review legal requirements for health data in your jurisdiction (in India, the DPDP Act 2023 and ABDM guidelines).
