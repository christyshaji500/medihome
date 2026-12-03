/**
 * Prometheus metrics: process stats + HTTP request duration per route.
 * Exposed on GET /metrics of every service and scraped by Prometheus (see infra/prometheus).
 */
const client = require('prom-client');

const registry = new client.Registry();
let httpDuration;

function setupMetrics(app, service) {
  if (!httpDuration) {
    registry.setDefaultLabels({ service });
    client.collectDefaultMetrics({ register: registry });
    httpDuration = new client.Histogram({
    name: 'http_request_duration_seconds',
    help: 'HTTP request duration in seconds',
    labelNames: ['method', 'route', 'status'],
    buckets: [0.01, 0.05, 0.1, 0.25, 0.5, 1, 2, 5],
    registers: [registry],
    });
  }

  app.use((req, res, next) => {
    if (req.path === '/metrics' || req.path === '/health') return next();
    const end = httpDuration.startTimer();
    res.on('finish', () => {
      const route = req.route?.path || req.baseUrl || 'unmatched';
      end({ method: req.method, route, status: res.statusCode });
    });
    next();
  });

  app.get('/metrics', async (_req, res) => {
    res.set('Content-Type', registry.contentType);
    res.end(await registry.metrics());
  });
}

module.exports = { setupMetrics, registry, client };
