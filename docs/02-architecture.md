# 2. Architecture

## The big picture

```
                         Browser / phone (Next.js app, PWA for caregivers)
                                        │  same origin: /api/*  and  /api/realtime (Socket.io)
                                        ▼
                         ┌──────────────────────────────┐
                         │  frontend (Next.js :3000)    │  rewrites /api/* → gateway
                         └──────────────┬───────────────┘
                                        ▼
                         ┌──────────────────────────────┐
                         │  gateway (:4000)             │  JWT check · roles/permissions · rate limit
                         │                              │  audit · route table · Swagger · fan-out stats
                         └──┬────┬────┬────┬────┬────┬──┘
     signed identity headers│    │    │    │    │    │   (x-user-*, x-tenant-id, x-internal-key)
        ┌───────────────────┘    │    │    │    │    └──────────────────────┐
        ▼            ▼           ▼    ▼    ▼    ▼             ▼             ▼
   auth :4001  hospital :4002  patient :4003  clinical :4004  pharmacy :4005  billing :4006
   notification :4007  caregiver :4008  document :4009  ipd :4010  ai :4011  audit :4012
        │  each service owns its own MongoDB database (medihome_auth, medihome_billing, …)
        │
        ├── RabbitMQ  topic exchange "medihome.events"   (service → service events)
        ├── Redis     cache · rate-limit counters · BullMQ job queues
        ├── MinIO     S3-compatible file storage (selfies, reports, scans)
        └── Mailpit   catches every email in development (Resend SMTP in production)
```

## Why microservices?

The user asked for a microservice architecture. Beyond that, the hospital domain divides naturally into areas that change for different reasons and have different load:

- **Clear ownership.** Billing rules, pharmacy stock and caregiver attendance are separate bodies of knowledge. Each service owns its data and rules, so changing one cannot break another's database.
- **Independent failure.** If the AI service or the document service crashes, appointments and billing keep working. The gateway's `/api/admin/stats` fans out to seven services and shows whatever answers.
- **Independent scaling.** The notification service, which holds many open Socket.io connections, can be scaled separately from, say, the lab.
- **Learning and portfolio value.** It shows API gateways, service-to-service authentication, event-driven design, background jobs and per-service databases. These patterns transfer directly to real production systems.

The cost is more moving parts. That is managed with one shared `common` library, one Dockerfile for all services, one `docker compose up`, and health checks everywhere.

## The gateway: one front door

Every request from the browser goes to the gateway (`services/gateway`). The gateway holds a single **route table** (`gateway/src/routes.js`):

```js
['post', '/api/op/addPatient', 'patient', '/patients', ['op']],
['delete', '/api/admin/deletePatient/:id', 'patient', '/patients/:id', ['admin'], 'patients.delete'],
['all', '/api/billing/*', 'billing', '/*', []],
```

Each row is *method, public path, target service, path inside the service, allowed roles, optional permission*. For each request the gateway:

1. verifies the **JWT access token** (or allows the route if it is public),
2. checks the **role** and the **fine-grained permission**,
3. applies **rate limits** (stored in Redis so they work across restarts and instances),
4. forwards the request to the service with **signed identity headers** (`x-user-id`, `x-user-role`, `x-user-perms`, `x-tenant-id` and `x-internal-key`),
5. records non-GET requests to the **audit log**.

Services never see the JWT. They trust identity headers *only* when `x-internal-key` matches the shared secret (`INTERNAL_API_KEY`), so a request that bypasses the gateway is treated as anonymous. Services also check roles themselves (defence in depth).

The same table generates the **Swagger docs** at `/api/docs`, so the documentation cannot drift from the real routes.

**Why a single table?** Because it makes authorisation reviewable in one file. Reading `routes.js` tells you exactly who can call what.

## Service-to-service communication

There are two styles, each used where it fits:

| Style | Used for | Example |
| --- | --- | --- |
| **Synchronous HTTP** (`callService`) | "I need an answer now" | patient-service asks hospital-service for free slots before booking; ai-service reads the admission from ipd-service to draft a discharge summary |
| **Asynchronous events** (RabbitMQ) | "Something happened; whoever cares can react" | `labtest.ordered` → billing adds a lab charge, notification tells the lab, audit records it |

Events keep services **decoupled**. The clinical service does not know billing exists. It announces that a test was ordered, and billing adds the charge. A new feature, such as SMS later, just subscribes to the same events. See [08-events-realtime.md](08-events-realtime.md).

`publish()` never throws and waits at most 1.5 s, so a RabbitMQ outage slows nothing down and loses only side effects (notifications), never the main action.

## Data: a database per service

Each service connects to its own database on the same MongoDB server (`medihome_auth`, `medihome_patient`, `medihome_billing` and so on). No service reads another service's collections. When it needs data, it calls an `/internal/...` endpoint or keeps a copy of the fields it needs, for example the patient's name on an invoice, which is a deliberate denormalisation so invoices read correctly even if the name changes later.

**Why MongoDB?** Medical records vary in shape (lab reports have different parameters, prescriptions have different medicines, home-care logs hold vitals, medicines or notes), and documents fit that naturally. The free MongoDB Atlas M0 tier also gives a free hosted option later.

## Multi-tenancy (several hospitals on one installation)

A **tenant** is one hospital or branch, identified by a short code such as `main` or `thrissur`. The tenant id travels inside the JWT, then in `x-tenant-id`, then in an `AsyncLocalStorage` context inside the service. A global Mongoose plugin (`common/tenancy.js`) then:

- stamps `tenantId` on every new document,
- adds `tenantId` to every query, update, delete, count and aggregation automatically.

Developers cannot forget the filter, because they never write it. A document id from another hospital simply returns "not found". This is tested in `tests/integration/tenancy.test.js`. When the platform owner creates a hospital, a `tenant.created` event makes each service seed its defaults (departments, wards, lab catalogue, care packages).

**Why shared-database tenancy instead of one database per hospital?** One set of containers can serve many hospitals cheaply, which matters on free hosting tiers. The automatic plugin gives strong isolation without per-tenant infrastructure.

## Frontend architecture

- **Next.js App Router**, all JavaScript (no TypeScript, to match the original project).
- The browser only ever calls **its own origin** (`/api/...`). Next.js rewrites those calls to the gateway. Because of that the refresh-token cookie is first-party and `httpOnly`, and there is no CORS configuration to get wrong.
- Each workspace has a `layout.js` that wraps pages in `PortalShell`, which checks that you are signed in with the right role, shows the coloured "wristband" sidebar, the notification bell and the language switch.
- Data fetching is a small `useApi(path, query)` hook plus `useLiveRefresh(topic, reload)` for realtime updates. No heavy state library is needed.

## Deployment shape

The same images run everywhere. `docker-compose.yml` defines the stack, CI builds and tests it, publishes images to GitHub Container Registry, and `docker-compose.prod.yml` makes a server pull those images instead of building. See [10-cicd.md](10-cicd.md).
