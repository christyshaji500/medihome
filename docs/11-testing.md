# 11. Testing

Three levels, each catching a different kind of problem.

| Level | Tool | Where | Needs | Runs in CI |
| --- | --- | --- | --- | --- |
| Unit | Jest | `services/tests/unit/` | nothing | every push and PR |
| Integration | Jest + Supertest | `services/tests/integration/` | MongoDB (`MONGO_URL`) | every push and PR (MongoDB service container) |
| End-to-end | Playwright | `frontend/e2e/` | the whole stack running | every push and PR, against the freshly built images |

## Unit tests (43 tests)

Pure business rules with no I/O, so they are fast and exact:

| File | Covers |
| --- | --- |
| `slots.test.js` | Weekly timings → slots; booked slots; days without OP; **leave blocks the day**; past slots hidden today; inactive blocks; validation and overlap detection |
| `billing.test.js` | Line totals, discount capped at the subtotal, GST, status (unpaid / partial / paid / void) with rounding tolerance, refunds reduce what was paid |
| `geo.test.js` | Haversine distance, geofence in/out, **GPS accuracy tolerance and its 100 m cap**, face-descriptor distance and threshold, "not checked" for missing descriptors, hours rounding, hourly vs flat package charges |
| `ai-rules.test.js` | Red-flag symptoms → emergency with 108, department routing, only departments the hospital has, urgency; warfarin + aspirin major interaction; **penicillin allergy vs amoxicillin is contraindicated and sorted first**; report explanation mentions only abnormal values; discharge draft built from the record |
| `security.test.js` | Every default permission exists; admin has all and lab/patient none; `hasPerm`; ABHA number and address formats; **Razorpay checkout and webhook signature verification**, forged signatures rejected, disabled without keys |

**Why these?** They are the rules where a silent bug costs money or safety: wrong bills, a booking on a leave day, an honest caregiver marked absent, a missed allergy.

## Integration tests (17 tests)

Real HTTP requests to the Express apps (no network ports, thanks to Supertest) with a real MongoDB:

| File | Covers |
| --- | --- |
| `auth.test.js` | Seeded admin login returns a token and an **httpOnly cookie on `/api`**; wrong password is refused generically; a staff account can't use another portal; **refresh rotates the token, and replaying the old one revokes the whole session family**; **5 wrong passwords lock the account**; the public hospital list exposes only name and city |
| `tenancy.test.js` | Documents are stamped with the tenant; find, count and aggregate are scoped; **updates and deletes can't touch another hospital**; an id from another hospital returns "not found" |
| `billing.test.js` | A `labtest.ordered` event creates an unpaid invoice; part payment; overpayment refused; **void needs `billing.void`**; a refund needs `billing.refund` and reduces "paid"; **requests without the internal key are rejected**; another hospital sees no invoices |

They are skipped automatically when `MONGO_URL` isn't set, so `npm test` still works on a laptop without a database.

## End-to-end tests (Playwright)

`frontend/e2e/smoke.spec.js` drives a real Chromium browser against the running stack:

- `/api/health` reports **every** microservice as `ok`
- the landing page renders
- admin signs in through the real login screen and sees the dashboard, including bed occupancy
- a reception session **survives a page reload** (refresh-token cookie)
- a patient opens Bills & payments
- the coordinator sees the home-care live board

In CI these run against the exact Docker images that are then pushed to the registry, so what passed is what ships.

## Running the tests yourself

```bash
cd services
npm install
npx jest --selectProjects unit                 # unit only, no database needed

# integration: start MongoDB first (Docker), then
docker compose -f ../docker-compose.yml -f ../docker-compose.dev.yml up -d mongo
MONGO_URL=mongodb://localhost:27017 npx jest --selectProjects integration --runInBand
#   Windows PowerShell:  $env:MONGO_URL="mongodb://localhost:27017"; npx jest --selectProjects integration --runInBand

npm run lint
```

```bash
cd frontend
npm install
npm run lint
npm run build
# end-to-end, with the stack running (docker compose up -d):
npx playwright install chromium
npx playwright test            # BASE_URL=http://localhost:3100 if you changed FRONTEND_PORT
```

## What was verified while building this version

- All 13 services load and start their Express apps (module-load check).
- ESLint is clean on both backend and frontend.
- All 43 unit tests pass.
- The frontend production build succeeds (all 60+ routes), and key new screens (coordinator board, caregiver app, family view, bed map, billing counter) were rendered in a headless browser against a mock API and checked visually.
- The integration and end-to-end suites are written to run in CI against real MongoDB and the real Docker stack. They couldn't be run in the build sandbox, which had no MongoDB, so run them once locally or let the first CI run confirm them.
