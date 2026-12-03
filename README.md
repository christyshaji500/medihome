# Medihome — Hospital Management System

Medihome runs a hospital end to end: patient registration, appointments with real time slots, consultations, lab, pharmacy with batches and expiry dates, billing with online payment, insurance claims, inpatient wards, and home-care caregivers who check in with a selfie and GPS. Nine role-based workspaces sit on top of 13 Node.js microservices and a Next.js frontend. Everything runs in Docker, and a GitHub Actions pipeline promotes code through **dev → qas → prod**.

Everything in this project is free to run. Paid services such as SMS, WhatsApp, live payments and paid AI were left out on purpose and replaced with free equivalents. [docs/14-excluded-and-future.md](docs/14-excluded-and-future.md) explains each choice.

---

## Start it (Docker, recommended)

You need **Docker Desktop** running (whale icon steady, not animating).

```bash
cd medihome
cp .env.example .env          # Windows PowerShell:  copy .env.example .env
docker compose up -d --build  # first time: 5–10 minutes
```

Open **http://localhost:3000**. On the login screen, pick a workspace and click **"Fill in the demo … account"**.

| What | URL |
| --- | --- |
| Web app | http://localhost:3000 |
| API health (all services) | http://localhost:4000/api/health |
| API docs (Swagger) | http://localhost:4000/api/docs |
| Emails the app sends (Mailpit) | http://localhost:8025 |
| RabbitMQ console (medihome / medihome) | http://localhost:15672 |
| MinIO file storage console (medihome / medihome-secret) | http://localhost:9001 |
| Waiting-hall TV token display | http://localhost:3000/display/main |

Everyday commands:

```bash
docker compose ps                  # what is running
docker compose logs -f gateway     # follow one service's logs
docker compose up -d --build       # after you change code
docker compose stop                # pause (data kept)
docker compose down -v             # delete everything including data (demo data re-seeds)
```

**Port 4000 or 3000 already used?** (for example, by your ShopVerse project). Set `GATEWAY_PORT=4100` or `FRONTEND_PORT=3100` in `.env`, then run `docker compose up -d` again. Every host port can be changed. See [docs/03-getting-started.md](docs/03-getting-started.md).

Optional extras, all free:

```bash
docker compose --profile observability up -d   # Grafana :3001, Prometheus :9090, Jaeger :16686
docker compose --profile ai up -d              # Ollama local AI model (set AI_PROVIDER=ollama)
```

## Demo accounts

| Workspace | Login | Password |
| --- | --- | --- |
| Administration | `admin` | `admin123` |
| Doctor | `ram@medihome.in` (also meera@, arjun@, sara@) | `password` |
| Reception | `reception@medihome.in` | `password` |
| Laboratory | `lab@medihome.in` | `password` |
| Pharmacy | `pharmacy@medihome.in` | `password` |
| Nursing | `nurse@medihome.in` | `password` |
| Home-care coordinator | `coordinator@medihome.in` | `password` |
| Caregiver (mobile app) | `bindu@medihome.in` (also manoj@) | `password` |
| Patient | `kiran@medihome.in`, `lakshmi@medihome.in` | `password` |
| Platform owner (all hospitals) | `platform` | `platform123` |

Patients can also sign in with a 6-digit code sent to their email. The code appears in Mailpit.

## What's inside

```
medihome/
├── frontend/                 Next.js 15 app (all 9 workspaces + public pages)
├── services/                 13 Node.js microservices (npm workspaces) + shared "common" library
│   ├── gateway/              single entry point: auth, rate limits, routing, Swagger
│   ├── auth-service/         logins, refresh tokens, 2FA, OTP, permissions, hospitals (tenants)
│   ├── hospital-service/     departments, doctors, OP timings, slots, leave
│   ├── patient-service/      patients, appointments, online requests, ABHA
│   ├── clinical-service/     prescriptions, lab catalogue, lab tests and reports
│   ├── pharmacy-service/     medicines, batches (FEFO), suppliers, purchase orders, bills
│   ├── billing-service/      invoices, payments (Razorpay test / demo), refunds, insurance claims
│   ├── ipd-service/          wards, beds, admissions, rounds, nursing, discharge
│   ├── caregiver-service/    home-care packages, assignments, shifts, selfie+GPS attendance
│   ├── notification-service/ in-app notifications, email, realtime (Socket.io), TV display
│   ├── document-service/     file storage (MinIO), signed PDFs with QR verification
│   ├── ai-service/           triage, drug interactions, report explainer, discharge draft
│   ├── audit-service/        who-did-what log for every change and security event
│   └── tests/                Jest unit + integration tests
├── infra/                    Prometheus + Grafana config
├── deploy/env/               dev / qas / prod environment templates
├── .github/workflows/        CI, CD and promotion pipelines
├── docker-compose.yml        the whole stack
├── docker-compose.dev.yml    exposes databases for local npm development
├── docker-compose.prod.yml   server override (pull images from GHCR)
└── docs/                     full documentation (start at docs/README.md)
```

## Documentation

| | |
| --- | --- |
| [01 Overview](docs/01-overview.md) | What Medihome does and for whom |
| [02 Architecture](docs/02-architecture.md) | Microservices, gateway, events, data, and why it is split this way |
| [03 Getting started](docs/03-getting-started.md) | Docker, local npm, Windows tips, ports, troubleshooting |
| [04 Features by role](docs/04-features-by-role.md) | Every screen in every workspace |
| [05 Services reference](docs/05-services.md) | Each microservice: responsibility, data, endpoints, events |
| [06 Tech stack and why](docs/06-tech-stack.md) | Every library and tool, and the reason it was chosen |
| [07 Security](docs/07-security.md) | Tokens, 2FA, permissions, multi-tenancy, audit |
| [08 Events and realtime](docs/08-events-realtime.md) | RabbitMQ events, background jobs, Socket.io |
| [09 Home-care module](docs/09-caregiver-module.md) | Selfie + GPS attendance, face match, family view |
| [10 CI/CD and branches](docs/10-cicd.md) | dev → qas → prod, GitHub Actions, GHCR, deployment |
| [11 Testing](docs/11-testing.md) | Unit, integration and end-to-end tests |
| [12 Observability](docs/12-observability.md) | Health checks, metrics, Grafana, tracing, logs |
| [13 Configuration](docs/13-configuration.md) | Every environment variable |
| [14 Excluded items and future work](docs/14-excluded-and-future.md) | What was left out (❌), the free alternative used, and how to upgrade |

## Git branches

| Branch | Purpose | Deploys to |
| --- | --- | --- |
| `dev` | Day-to-day work; feature branches merge here | dev environment |
| `qas` | Quality assurance / testing; promoted from dev | qas environment |
| `prod` | What real users run; promoted from qas | production (approval required) |

Push to GitHub the first time:

```bash
git remote add origin https://github.com/christyshaji500/medihome.git
git push -u origin dev qas prod
```

Then set **dev** as the default branch (GitHub → Settings → General). The full flow is in [docs/10-cicd.md](docs/10-cicd.md).
