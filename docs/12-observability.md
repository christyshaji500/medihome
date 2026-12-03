# 12. Observability

"Observability" means being able to answer *is it working, and if not, where is it broken?* without guessing.

## Health checks

| Check | Where | Used by |
| --- | --- | --- |
| `GET /health` on every service | `common/index.js` | Docker `HEALTHCHECK` in the image, so `docker compose ps` shows **healthy** or **unhealthy** |
| `GET /api/health` on the gateway | calls all 13 services' `/health` (2 s timeout each) | you, the CD workflow after deploying, and the e2e test. Returns `200` only when everything is ok, otherwise `503` with the list. |
| Infrastructure health checks | `docker-compose.yml` (mongo ping, redis ping, rabbitmq diagnostics) | services start only after their dependencies are healthy |

## Metrics (Prometheus + Grafana)

Every service exposes `GET /metrics` in Prometheus format (via `prom-client`):

- `http_request_duration_seconds` histogram, labelled by method, route and status, which gives requests per second, latency percentiles and error rate
- Node.js process metrics: memory, CPU, event-loop lag, garbage collection

Start the optional observability profile:

```bash
docker compose --profile observability up -d
```

| Tool | URL | What you see |
| --- | --- | --- |
| Grafana | http://localhost:3001 (admin / admin) | Dashboard **"Medihome services"**: requests per second, p95 latency, 5xx error rate, memory, event-loop lag per service. Provisioned automatically from `infra/grafana/`. |
| Prometheus | http://localhost:9090 | Raw metrics and queries. Scrapes every service every 15 s (`infra/prometheus/prometheus.yml`). |
| Jaeger | http://localhost:16686 | Distributed traces (see below) |

**Why Prometheus + Grafana?** They are the free, open-source standard and work the same on a laptop, a VM or Kubernetes.

## Distributed tracing (OpenTelemetry → Jaeger)

One click in the UI can touch the gateway, three services, MongoDB and RabbitMQ. Tracing shows the whole path with timings. It is **off by default** (zero overhead). To turn it on, add to `.env`:

```ini
OTEL_EXPORTER_OTLP_ENDPOINT=http://jaeger:4318
```

and run `docker compose --profile observability up -d`. HTTP, Express and Mongoose calls are instrumented automatically (`common/tracing.js`). Any OTLP-compatible backend works, such as Grafana Tempo or Honeycomb's free tier.

## Logs

Services log to stdout and Docker collects them:

```bash
docker compose logs -f --tail=100 billing-service
docker compose logs -f gateway auth-service patient-service
```

Every request is logged with method, path, status and duration. Event handling and job failures are logged with the event type and tenant.

## Business monitoring built into the app

- The **admin overview** is an operations dashboard: collections, outstanding dues, bed occupancy, home-care shifts and incidents.
- The **audit log** shows every change and security event.
- The **coordinator live board** surfaces late, missed and "needs review" shifts the moment they happen.
- The RabbitMQ console (:15672) shows queue depth per service. A growing queue means a consumer is down or slow.
