# 8. Events, background jobs and realtime

## Events (RabbitMQ)

### How it works

All services share one **topic exchange** called `medihome.events`. A service announces that something happened:

```js
publish('labtest.ordered', { testId, testName, price, patientId, patientName, ... });
```

and any service that cares listens on its own durable queue:

```js
subscribe('billing.events', ['labtest.ordered', 'admission.discharged', ...], handler);
```

Every message has the same envelope:

```json
{ "id": "uuid", "type": "labtest.ordered", "tenantId": "main", "actor": { "id": "...", "name": "Dr. Ram Das" }, "at": "2026-12-03T09:41:00Z", "data": { ... } }
```

The subscriber runs the handler **inside the event's tenant context**, so database writes land in the right hospital automatically. A failed handler is retried once (nack + requeue) and then dropped with a log line. `publish()` never throws and gives up after 1.5 s if RabbitMQ is unreachable, so the user's action always completes.

**Why events instead of direct calls?** The publisher doesn't need to know who listens. Ordering a lab test shouldn't fail because the email server is slow, and adding SMS notifications later means adding a subscriber, not editing the clinical service.

### Event catalogue

| Event | Published by | Consumed by (effect) |
| --- | --- | --- |
| `tenant.created` | auth | hospital, clinical, pharmacy, ipd (seed defaults for the new hospital) |
| `staff.created`, `doctor.created` | auth, hospital | notification |
| `patient.registered`, `patient.deleted`, `patient.abha-linked` | patient | notification, audit |
| `appointment.booked` | patient | **billing** (consultation invoice), notification (doctor, patient email, TV display) |
| `appointment.status` | patient | notification (patient "you're next", TV display, doctor queue refresh) |
| `appointment.cancelled` | patient | **billing** (void unpaid invoice), notification |
| `appointment.requested`, `appointment.request-rejected` | patient | notification (reception, patient) |
| `schedule.updated`, `leave.requested`, `leave.decided` | hospital | notification |
| `prescription.created` | clinical | notification (pharmacy, patient) |
| `labtest.ordered` | clinical | **billing** (lab charge), notification (lab worklist) |
| `labtest.status`, `labtest.reported` | clinical | notification (doctor, patient email "report ready") |
| `pharmacy.billed` | pharmacy | **billing** (mirror invoice, paid) |
| `stock.low`, `stock.expiring`, `stock.requested`, `stock.written-off`, `po.created`, `po.received` | pharmacy | notification (pharmacy, admin) |
| `invoice.created`, `invoice.voided`, `payment.received`, `payment.refunded`, `claim.updated` | billing | notification (patient email receipt, live billing screens) |
| `admission.created`, `admission.updated` | ipd | notification (nurses, doctor, bed map) |
| `admission.discharged` | ipd | **billing** (inpatient bill), notification |
| `caregiver.assigned` | caregiver | notification (family) |
| `caregiver.shift.checked-in` | caregiver | notification (family: "Bindu Varghese has arrived"; coordinator alert if outside the home or face mismatch) |
| `caregiver.shift.completed` | caregiver | **billing** (care charge), notification |
| `caregiver.shift.late`, `caregiver.shift.missed` | caregiver (monitor job) | notification (coordinator; family for missed) |
| `caregiver.incident` | caregiver | notification (coordinator; family if high or critical) |
| `caregiver.log` | caregiver | notification (family screen refresh) |
| `file.uploaded` | document | notification |
| `email.send` | auth (OTP) | notification (queues the email) |
| `audit.request`, `audit.security` | gateway, auth | **audit** (stored) |

You can watch messages flow in the RabbitMQ console at http://localhost:15672 (user `medihome`, password `medihome`).

## Background jobs (BullMQ on Redis)

| Job | Where | Schedule | What it does |
| --- | --- | --- | --- |
| `email` queue | notification | on demand | Sends queued emails with retries and backoff; marks the message `sent` or `failed` |
| `care-shift-monitor` | caregiver | every 5 min | Marks shifts **late** (15 min, `CARE_LATE_MINUTES`) and **missed** (120 min, `CARE_MISSED_MINUTES`), flags shifts with no check-out, and publishes alerts once per shift |
| `care-shift-extend` | caregiver | every 6 h | Keeps 14 days of future shifts generated for active assignments |
| `pharmacy-expiry-scan` | pharmacy | daily | Publishes `stock.expiring` for batches within `EXPIRY_WARN_DAYS` |

**Why BullMQ instead of `setInterval`?** With several copies of a service, `setInterval` would run the job in every copy. BullMQ's job schedulers run each scheduled job once across all copies, survive restarts, and retry failures.

## Realtime (Socket.io)

notification-service runs a Socket.io server at the path `/api/realtime`. The browser connects to its **own origin**, Next.js forwards to the gateway, and the gateway proxies to notification-service, including WebSocket upgrades. The connection authenticates with the access token.

Each connection joins **rooms**:

| Room | Who | Used for |
| --- | --- | --- |
| `user:<userId>` | that user | personal notifications |
| `role:<tenant>:<role>` | everyone in a role at one hospital | "new lab order" for all lab staff of that hospital |
| `profile:<profileId>` | a specific doctor, patient or caregiver | "your report is ready", "the caregiver arrived" |
| `/display` namespace, room `display:<tenant>` | public TV screens | token queue snapshots |

The server sends two kinds of message:

- **`notification`**: a stored notification. The bell's unread count goes up and a toast appears.
- **`refresh`** with a topic (`appointments`, `labtests`, `invoices`, `ipd`, `care`, `prescriptions`, `lab`): open screens that show that data reload quietly. A page subscribes with one line:

```js
useLiveRefresh('appointments', reload);
```

**Why "refresh" signals instead of pushing full data?** The REST endpoints stay the single source of truth, including permissions and tenant filtering, and the socket only says "something changed". It is simple and safe.

By default the client uses HTTP long-polling, which works through every proxy with no configuration. Set `NEXT_PUBLIC_REALTIME_URL=http://localhost:4000` at build time to use WebSockets directly to the gateway.
