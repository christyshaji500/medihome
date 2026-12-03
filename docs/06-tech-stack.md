# 6. Tech stack and why

Every tool here is **free and open source** or has a free tier that covers this project. For each one: what it is, what Medihome uses it for, and why it was picked over alternatives.

## Frontend

| Tool | Used for | Why this one |
| --- | --- | --- |
| **Next.js 15** (App Router) | The whole web app: 60+ pages for nine workspaces plus public pages | You asked for Next.js. The App Router gives nested layouts (one `layout.js` per workspace adds the sidebar and login guard), server-rendered public pages (`/verify`) and **rewrites**, which let the browser call `/api` on its own origin. `output: 'standalone'` produces a small Docker image. |
| **React 19** | UI components | Comes with Next.js 15 |
| **Tailwind CSS 3** | Styling | Utility classes keep styles next to markup, and the design tokens (colours, radii, the role "band" colours) live in one `tailwind.config.js`. No CSS files to keep in sync. |
| **lucide-react** | Icons | Consistent, tree-shakeable, MIT |
| **Fontsource** (Bricolage Grotesque, Public Sans, Martian Mono) | Fonts | Self-hosted fonts, so no request to Google Fonts (better privacy and works offline). Bricolage for headings gives the product character; Public Sans is a highly legible UI face (made for the US government); Martian Mono suits token numbers and IDs. |
| **socket.io-client** | Live updates and notifications | Matches the server. Long-polling works through the Next.js proxy with no extra setup; WebSockets are used when `NEXT_PUBLIC_REALTIME_URL` is set. |
| **@vladmandic/face-api** (face-api.js) | Face detection and 128-number face codes **in the caregiver's browser** | Free and runs on the phone, so no paid cloud face API (AWS Rekognition was ❌) and no face images sent anywhere just to compare. The maintained fork works with modern TensorFlow.js. |
| **Jitsi Meet** (meet.jit.si) | Video consultations | Free, no account or API key, embeddable with its External API. Can be self-hosted later for privacy. |
| **Razorpay Checkout** (test mode) | Online payment popup | The standard Indian gateway with UPI. Test mode is free and needs no KYC. |
| **OpenStreetMap / Nominatim** | Address → map coordinates for home-care assignments; map links | Free with no API key, unlike Google Maps Platform |
| Service worker + web manifest | Installable caregiver app (PWA), cached face models | Gives an "app" on the phone without the Play Store or a React Native build |
| **ESLint** (next/core-web-vitals) | Linting | Catches React hooks mistakes and Next.js pitfalls in CI |
| **Playwright** | End-to-end tests | Real browser tests, a free GitHub Actions integration, traces on failure |

## Backend

| Tool | Used for | Why this one |
| --- | --- | --- |
| **Node.js 20 LTS** | All 13 services | One language across frontend and backend, matching your React/Node background. Version 20 is long-term-support and has `fetch`, `AbortSignal.timeout` and `--watch` built in. |
| **Express 4** | HTTP framework | The most widely known Node framework, simple middleware model, huge ecosystem. Easy for any reviewer to read. |
| **npm workspaces** | 13 services + `common` in one repo | One `npm install`, one lockfile, and the shared library is linked locally with no publishing step |
| **Mongoose 8 / MongoDB 7** | Data | Flexible documents for varied medical records; schemas and validation in Mongoose; a global plugin made automatic multi-tenancy possible; free Atlas tier for hosting |
| **jsonwebtoken** | Access tokens (15 minutes) | Stateless, so the gateway verifies tokens without a database call |
| **Opaque refresh tokens + cookie-parser** | 7-day sessions | Refresh tokens are random strings stored *hashed* in the database, so they can be revoked, rotated and checked for reuse. That isn't possible with a long-lived JWT. |
| **bcryptjs** | Password hashing | Slow, salted hashing; pure JS, so no native build problems on Windows or Alpine |
| **otplib + qrcode** | TOTP two-factor login | Works with any authenticator app, free (SMS OTP would cost money) |
| **Zod** | Request validation | Declarative schemas with readable error messages per field, shown under the right form input |
| **http-proxy-middleware** | Gateway → services, including WebSocket upgrades for Socket.io | Battle-tested proxy |
| **helmet, cors** | Security headers, CORS | Standard Express hardening |
| **express-rate-limit + rate-limit-redis** | Throttling logins, OTP and the API | Counters in Redis are shared between gateway instances and survive restarts |
| **swagger-ui-express** | `/api/docs` | Interactive API docs generated from the route table |
| **RabbitMQ** (amqplib) | Events between services | A real message broker with a topic exchange, durable queues and acknowledgements. Events survive a consumer restart, unlike Redis pub/sub. The management UI at :15672 lets you watch messages flow. |
| **Redis** (ioredis) | Cache, rate limits, job queues | One small, fast store for three jobs |
| **BullMQ** | Email queue; repeatable jobs (shift monitor every 5 minutes, nightly shift generation, daily expiry scan) | Retries with backoff, and scheduled jobs that run **once** even with several instances. `setInterval` would run in every container. |
| **MinIO** | File storage | S3-compatible and free to self-host. Moving to AWS S3, Cloudflare R2 or Backblaze later is a configuration change. |
| **nodemailer** | Email | Works with any SMTP server: Mailpit locally, Resend's free tier in production |
| **Mailpit** | Catch-all inbox for development | Shows every email the app sends at :8025, so OTPs, receipts and report notifications can be tested without a real mailbox |
| **pdfkit** | PDFs | Pure JS, with no headless browser in the container. Precise layout for prescriptions and bills. |
| **Node `crypto`** | RSA document signatures, HMAC signed file links, Razorpay signature checks, hashing tokens | Built in, so no extra dependency for security-critical code |
| **socket.io** | Realtime server | Rooms (per user, per role per hospital, per patient), automatic reconnection and a polling fallback |
| **prom-client** | `/metrics` on every service | Prometheus standard, which feeds Grafana |
| **OpenTelemetry** | Distributed tracing (optional) | Vendor-neutral. Traces go to Jaeger locally, or any OTLP backend. |

## Infrastructure and delivery

| Tool | Used for | Why this one |
| --- | --- | --- |
| **Docker** + one multi-stage `services/Dockerfile` | 13 service images from one recipe | The dependency stage doesn't depend on which service is built, so it is built once and cached for all 13. Images run as the non-root `node` user and have health checks. |
| **Docker Compose** with profiles | Local stack and simple servers | One command starts 19+ containers. Profiles keep optional parts (observability, Ollama) off by default. `docker-compose.prod.yml` reuses the same file on a server. |
| **GitHub Actions** | CI/CD | Free for public repositories (2,000 minutes/month for private), close to the code, environments with approvals |
| **GitHub Container Registry (GHCR)** | Storing built images | Free, uses the same login as the repository, and works with `GITHUB_TOKEN`, so no extra secret is needed |
| **Dependabot** | Weekly dependency updates | Free, built into GitHub |
| **Prometheus + Grafana** | Metrics and a ready-made dashboard | The open-source standard. The dashboard is provisioned from files in `infra/`. |
| **Jaeger** | Viewing traces | Free, all-in-one container |
| **Jest + Supertest** | Unit and integration tests | Most popular Node test runner. Supertest calls Express apps without opening ports. |

## Alternatives considered and not chosen

| Instead of | We chose | Reason |
| --- | --- | --- |
| PostgreSQL + Prisma | MongoDB + Mongoose | Varied document shapes; automatic tenancy via plugin; continuity with v1 |
| Kafka | RabbitMQ | Kafka is built for very high throughput and is heavy to run; RabbitMQ is lighter and ideal for business events at hospital scale |
| Kubernetes | Docker Compose | Kubernetes is far more than a portfolio project or a single small server needs. The images are ready for Kubernetes later. |
| AWS Rekognition | face-api.js in the browser | Free, private, and no cloud account (Rekognition was ❌) |
| Twilio SMS / WhatsApp Business API | Email + in-app + simulated SMS | SMS/WhatsApp to Indian numbers costs money and needs DLT registration (❌) |
| A paid LLM as a requirement | Rules engine by default, LLM optional | Free, offline, deterministic and testable. Medical safety rules shouldn't depend on a model's mood. |
| Google Maps | OpenStreetMap | No API key or billing account |
