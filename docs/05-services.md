# 5. Services reference

Every service is an Express app built from the shared `services/common` library, which provides app setup, identity, errors, validation, metrics, health check, events, jobs, tenancy and numbering. Each service:

- listens on its own port and exposes `GET /health` (used by Docker health checks and `/api/health`) and `GET /metrics` (Prometheus),
- owns one MongoDB database,
- trusts the user identity only from the gateway (signed with `INTERNAL_API_KEY`),
- exposes `/internal/...` endpoints that only other services can call,
- exports its `app` so tests can call it directly without opening a port.

The live, always-current list of public endpoints is at **http://localhost:4000/api/docs** (Swagger UI), generated from the gateway's route table.

---

## gateway (:4000)

**Job:** the only service the browser talks to.

- Verifies JWT access tokens, checks roles and permissions per route (`src/routes.js`).
- Rate limits stored in Redis: login 30 per 15 minutes and OTP requests 10 per 15 minutes per IP; the rest of the API 600 per minute (`API_RATE_LIMIT`).
- Proxies requests binary-safe (PDFs and uploads pass through untouched) and forwards `Set-Cookie` from auth.
- Proxies Socket.io (`/api/realtime`, including WebSocket upgrades) to notification-service.
- Publishes `audit.request` for every non-GET request.
- `GET /api/health` checks all 13 services. `GET /api/admin/stats` fans out to seven services in parallel. `GET /api/docs`, `/api/openapi.json` and `/api/routes` are generated from the route table.

## auth-service (:4001) · database `medihome_auth`

**Job:** identities, sessions and hospitals.

| Area | Details |
| --- | --- |
| Login | `POST /login/:role` (one per portal, as in the spec). Lockout after 5 wrong passwords for 15 minutes. |
| Sessions | 15-minute JWT access token plus a 7-day **opaque refresh token** in an httpOnly cookie, rotated on every use, with **reuse detection** (replaying an old token revokes the whole family) |
| 2FA | TOTP (Google/Microsoft Authenticator): `/mfa/setup` (QR), `/mfa/enable`, `/mfa/verify`, `/mfa/disable`, plus 8 one-time recovery codes |
| Patient OTP | `/otp/request` emails a 6-digit code (stored hashed, expires automatically); `/otp/verify` signs in |
| Permissions | Defaults per role, overridable per hospital (`RolePermission`). Included in the JWT as `perms`. |
| Tenants | `Tenant` collection. Platform owner endpoints create and suspend hospitals and publish `tenant.created`. |
| Internal | Other services create logins for doctors, staff, caregivers and patients (`/internal/users`) and block or delete them |

Models: `Tenant`, `User`, `RefreshToken`, `Otp`, `RolePermission`.

## hospital-service (:4002) · `medihome_hospital`

**Job:** departments, doctors, OP timings, leave.

- `Schedule` blocks (weekday, start, end, slot length, room) per doctor. `PUT /doctors/:id/schedule` replaces them all after validation (no overlaps, end after start).
- `GET /doctors/:id/slots?date=` combines timings, **approved leave** and **booked slots** (asked from patient-service) into free and taken slots. The logic is a pure function in `src/slots.js`, unit-tested.
- Doctors' leave (`leave.requested` / `leave.decided` events).
- New doctors get a default Mon–Sat 09:00–13:00 schedule. New hospitals get default departments (`tenant.created`).

## patient-service (:4003) · `medihome_patient`

**Job:** patients, appointments, online requests, ABHA.

- Patients get a sequential number per hospital (`MH-00001`, or `MH-THRISSUR-00001` for other tenants).
- **Booking checks the slot** with hospital-service, so you cannot book outside timings, on leave days, or a taken slot. Tokens are numbered per doctor per day.
- Appointment types: `in-person` (token) or `video` (gets a random Jitsi room). `GET /appointments/:id/video` returns the room only to that doctor or that patient.
- Check-in, status changes, cancellation; online requests with preferred slot and type.
- ABHA linking (`src/abdm.js`): mock mode checks the format; sandbox mode calls the free ABDM sandbox when credentials are set.
- `/internal/queue/today` feeds the TV display.

Events: `patient.registered`, `appointment.booked/status/cancelled/requested/request-rejected`, `patient.abha-linked`, `patient.deleted`.

## clinical-service (:4004) · `medihome_clinical`

**Job:** prescriptions, lab catalogue, lab tests and reports.

- `LabCatalog`: name, code, sample type, **price**, turnaround, **report parameters with units and ranges**. Ten common tests are seeded.
- Ordering a test matches the catalogue to get the price and template, and publishes `labtest.ordered` with the price (billing turns it into an invoice line).
- Prescriptions can carry `interactionWarnings` from the AI check.
- `GET /patients/:id/records` gives the doctor the full history.

## pharmacy-service (:4005) · `medihome_pharmacy`

**Job:** medicines, stock batches, suppliers, purchase orders, bills.

- Stock is held in **batches** (batch number, expiry, quantity, cost). `Medicine.stock` is the sum, kept in sync.
- Billing deducts from the **earliest-expiring batch first (FEFO)** and records which batches were used on the bill.
- Purchase orders: draft → ordered → partially received → received. Receiving creates batches.
- Daily job `pharmacy-expiry-scan` publishes `stock.expiring` and the expiry screen supports write-offs.
- Events: `pharmacy.billed` (billing mirrors it as a paid invoice so the patient sees all spending in one place), `stock.low`, `po.created/received`, `stock.written-off`.

## billing-service (:4006) · `medihome_billing`

**Job:** one ledger for all money.

- `Invoice`: type (consultation, lab, ipd, caregiver, pharmacy, other), lines, discount, GST, payments **and refunds**, balance, status. All maths is in `src/calc.js` (unit-tested).
- **Invoices are created by events**: `appointment.booked` (consultation fee), `labtest.ordered` (test price, added to that day's lab invoice), `admission.discharged` (room × days, nursing, extras), `caregiver.shift.completed` (per package rule), `pharmacy.billed` (mirror, already paid). `appointment.cancelled` voids an unpaid consultation invoice.
- Payments: counter (cash, card, UPI, with an idempotent reference), **Razorpay test mode** (order → checkout → signature verification → webhook), or a **demo payment** when no keys are set.
- Discount, void and refund need permissions.
- `Claim`: insurer, TPA, policy, amounts, a state machine (`CLAIM_FLOW`) with history. Settling posts an `insurance` payment.

## ipd-service (:4010) · `medihome_ipd`

**Job:** inpatient care.

- `Ward` (type, floor, daily rate, nursing rate) and `Bed` (available, occupied, cleaning, maintenance, reserved).
- `Admission` with doctor **rounds**, **nursing** entries (vitals and notes), **transfers** (the old bed goes to cleaning), and a **discharge summary**.
- Discharge publishes `admission.discharged` with days, rates and nursing count for billing, and the bed goes to cleaning.
- Admit and discharge need `ipd.admit` / `ipd.discharge`.

## caregiver-service (:4008) · `medihome_caregiver`

**Job:** the home-care business. See [09-caregiver-module.md](09-caregiver-module.md) for the full flow.

Models: `Caregiver`, `CarePackage`, `Assignment`, `Shift`, `CareLog`, `Incident`, `Rating`. Background jobs: `care-shift-monitor` (every 5 minutes: late, missed, or no check-out) and `care-shift-extend` (keeps 14 days of shifts scheduled).

## notification-service (:4007) · `medihome_notification`

**Job:** telling people things.

- Consumes almost every business event and turns it into **in-app notifications** for a user, a profile (a specific patient or doctor) or a whole role, then emits Socket.io messages so open screens update.
- **Email** through a BullMQ queue, so slow SMTP never blocks a request and failed sends retry with backoff. In development every email lands in Mailpit.
- SMS and WhatsApp messages are **recorded as "simulated"** (no paid provider).
- Hosts the Socket.io server (`/api/realtime`) and the public `/display` namespace for TV screens.

## document-service (:4009) · `medihome_document`

**Job:** files and official documents.

- Uploads (JPG, PNG, WebP, PDF, up to 8 MB) are stored in **MinIO** (S3-compatible). Downloads use **short-lived HMAC-signed links**, so a leaked link stops working.
- **PDF generation** with pdfkit: prescription, lab report, invoice, pharmacy bill, discharge summary. Each PDF has a **QR code** and is **digitally signed**: the content hash is signed with an RSA key, and `/verify/<code>` checks the signature publicly.

## ai-service (:4011) · `medihome_ai`

**Job:** decision support, always labelled as a suggestion.

| Endpoint | What it does |
| --- | --- |
| `POST /triage` | Symptoms → department and urgency. Red flags → emergency / call 108. |
| `POST /interactions` | Medicines (+ patient allergies) → interaction and allergy warnings by severity |
| `POST /explain-report` | Lab report → plain-language explanation of out-of-range values |
| `POST /discharge-draft` | Admission + rounds + vitals + tests + prescriptions → draft discharge summary |

Default provider is **`rules`**: a deterministic, offline, free engine in `src/rules.js`, unit-tested. Optional providers: `ollama` (free, local), `openai`, `anthropic` (paid, only if you add a key). Emergencies are always answered by the rules engine.

## audit-service (:4012) · `medihome_audit`

**Job:** an append-only record of who did what.

Consumes `audit.request` (every change through the gateway, with user, role, status, IP and duration) and `audit.security` (logins, failures, 2FA, permission changes, refresh-token reuse). A MongoDB TTL index deletes entries after `AUDIT_RETENTION_DAYS` (default 365).

---

## The shared library (`services/common`)

| File | Provides |
| --- | --- |
| `index.js` | `createApp`, `finalize`, `start`, `HttpError`, `asyncHandler`, `requireRole`, `requirePerm`, `requireInternal`, `callService` (forwards tenant), `nextNumber` (per-tenant counters), date helpers |
| `context.js` | `AsyncLocalStorage` request context: tenant and user available anywhere without passing them around |
| `tenancy.js` | Global Mongoose plugin that scopes every query to the tenant |
| `permissions.js` | Permission catalogue, role defaults, `hasPerm` |
| `events.js` | `publish` / `subscribe` on RabbitMQ with tenant context, retry and never-throw publishing |
| `jobs.js` | BullMQ queues, workers and repeatable jobs |
| `redis.js` | Shared Redis connection, `cached()` and `invalidate()` helpers |
| `validate.js` | Zod request validation that returns readable field errors |
| `metrics.js` | Prometheus HTTP metrics |
| `tracing.js` | OpenTelemetry tracing (on when `OTEL_EXPORTER_OTLP_ENDPOINT` is set) |
