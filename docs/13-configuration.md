# 13. Configuration

All configuration is through environment variables in `.env` (copy it from `.env.example`). Docker Compose passes `.env` to every service. Templates for the three environments are in `deploy/env/dev.env.example`, `qas.env.example` and `prod.env.example`.

**Rule of thumb:** the defaults work for local development. Before any public deployment, change every value marked 🔒.

## Security

| Variable | Default | Meaning |
| --- | --- | --- |
| `JWT_ACCESS_SECRET` 🔒 | dev value | Signs access tokens (gateway, auth and notification must share it) |
| `ACCESS_TOKEN_TTL` | `15m` | Access token lifetime |
| `REFRESH_TOKEN_DAYS` | `7` | How long a session lasts without activity |
| `INTERNAL_API_KEY` 🔒 | dev value | Shared secret between the gateway and services |
| `FILE_URL_SECRET` 🔒 | dev value | Signs expiring file download links |
| `COOKIE_SECURE` | `false` | `true` when served over HTTPS |
| `CORS_ORIGINS` | `http://localhost:3000` | Allowed browser origins (comma separated) |
| `PUBLIC_APP_URL` | `http://localhost:3000` | Used in PDF QR codes and email links |
| `API_RATE_LIMIT` | `600` | Requests per minute per client through the gateway |

## Database and seed data

| Variable | Default | Meaning |
| --- | --- | --- |
| `MONGO_BASE_URL` | `mongodb://mongo:27017` | MongoDB server. Each service appends its own database name. Use an Atlas `mongodb+srv://…` URL for hosted MongoDB. |
| `SEED_DEMO` | `true` | `false` creates only the hospital, admin, platform owner and default catalogues (departments, wards, lab tests, care packages) |
| `ADMIN_USERNAME` / `ADMIN_PASSWORD` 🔒 | `admin` / `admin123` | First hospital admin |
| `PLATFORM_USERNAME` / `PLATFORM_PASSWORD` 🔒 | `platform` / `platform123` | Platform owner |
| `DEFAULT_TENANT` | `main` | Code of the first hospital |

## Host ports

`FRONTEND_PORT` (3000), `GATEWAY_PORT` (4000), `MAILPIT_UI_PORT` (8025), `RABBITMQ_UI_PORT` (15672), `MINIO_CONSOLE_PORT` (9001), `GRAFANA_PORT` (3001), `PROMETHEUS_PORT` (9090), `JAEGER_PORT` (16686). Change any of them if another program uses the port.

## Infrastructure credentials

| Variable | Default |
| --- | --- |
| `RABBITMQ_USER` / `RABBITMQ_PASSWORD` 🔒 | `medihome` / `medihome` |
| `MINIO_ACCESS_KEY` / `MINIO_SECRET_KEY` 🔒 | `medihome` / `medihome-secret` |
| `MINIO_BUCKET` | `medihome` |
| `GRAFANA_PASSWORD` 🔒 | `admin` |

## Email

| Variable | Default | Meaning |
| --- | --- | --- |
| `SMTP_HOST`, `SMTP_PORT` | `mailpit`, `1025` | Mail server. Mailpit catches everything locally. |
| `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS` | empty | For a real SMTP server. Resend: `smtp.resend.com`, `465`, `true`, `resend`, your API key. |
| `MAIL_FROM` | `Medihome <no-reply@medihome.local>` | Sender |

## Payments

| Variable | Default | Meaning |
| --- | --- | --- |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | empty | **Test-mode** keys (`rzp_test_…`) from the Razorpay dashboard. Empty means a clearly labelled demo payment. |
| `RAZORPAY_WEBHOOK_SECRET` | empty | For the payment webhook (`/api/billing/payments/razorpay/webhook`) |
| `GST_RATE` | `0.05` | Tax on pharmacy bills |

## AI

| Variable | Default | Meaning |
| --- | --- | --- |
| `AI_PROVIDER` | `rules` | `rules` (free, offline), `ollama` (free, run `--profile ai` and pull the model), `openai` (any OpenAI-compatible API), `anthropic` |
| `OLLAMA_MODEL` | `llama3.2:3b` | Model for Ollama |
| `OPENAI_BASE_URL`, `OPENAI_API_KEY`, `OPENAI_MODEL` | — | Optional |
| `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` | — | Optional |

## Integrations

| Variable | Default | Meaning |
| --- | --- | --- |
| `ABDM_CLIENT_ID`, `ABDM_CLIENT_SECRET` | empty | Free ABDM sandbox credentials. Empty means "mock" ABHA mode (format check only). |
| `ABDM_BASE_URL`, `ABDM_SESSION_PATH`, `ABDM_VERIFY_PATH` | sandbox defaults | Change if NHA updates API versions |
| `JITSI_BASE_URL` | `https://meet.jit.si` | Or your own Jitsi server |

## Home care

| Variable | Default | Meaning |
| --- | --- | --- |
| `CARE_LATE_MINUTES` | `15` | Minutes after the start before a shift counts as late |
| `CARE_MISSED_MINUTES` | `120` | Minutes after the start before a shift counts as missed |
| `FACE_MATCH_THRESHOLD` | `0.5` | Maximum face-descriptor distance for a match (lower is stricter) |
| `CARE_BLOCK_OUTSIDE_FENCE` | `false` | `true` refuses check-ins outside the home area |
| `CARE_BLOCK_FACE_MISMATCH` | `false` | `true` refuses check-ins whose face doesn't match |

## Time, reports, retention

| Variable | Default | Meaning |
| --- | --- | --- |
| `TZ`, `REPORT_TZ` | `Asia/Kolkata` | Time zone for containers and daily reports |
| `EXPIRY_WARN_DAYS` | `60` | Pharmacy expiry warning window |
| `AUDIT_RETENTION_DAYS` | `365` | How long audit entries are kept |

## Observability

| Variable | Default | Meaning |
| --- | --- | --- |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | empty | e.g. `http://jaeger:4318` to turn on tracing |

## Images and deployment

| Variable | Meaning |
| --- | --- |
| `IMAGE_PREFIX` | e.g. `ghcr.io/christyshaji500/medihome` (set by CI/CD; local default `medihome`) |
| `IMAGE_TAG` | e.g. `dev`, `qas-1a2b3c4`, `prod-9f8e7d6` (local default `local`) |

## Frontend build-time

| Variable | Meaning |
| --- | --- |
| `GATEWAY_URL` | Where Next.js forwards `/api/*` (Docker: `http://gateway:4000`; local: `http://localhost:4000`) |
| `NEXT_PUBLIC_REALTIME_URL` | Optional. Set to the gateway URL to use WebSockets directly instead of long-polling. |
