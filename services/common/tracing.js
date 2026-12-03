/**
 * Distributed tracing with OpenTelemetry.
 * Only switches on when OTEL_EXPORTER_OTLP_ENDPOINT is set (the "observability" compose profile
 * starts Jaeger and sets it). One login click then shows as a single trace across
 * frontend -> gateway -> auth-service -> MongoDB in the Jaeger UI.
 *
 * Must be required before anything else in a service's index.js.
 */
if (process.env.OTEL_EXPORTER_OTLP_ENDPOINT) {
  try {
    const { NodeSDK } = require('@opentelemetry/sdk-node');
    const { OTLPTraceExporter } = require('@opentelemetry/exporter-trace-otlp-http');
    const { HttpInstrumentation } = require('@opentelemetry/instrumentation-http');
    const { ExpressInstrumentation } = require('@opentelemetry/instrumentation-express');
    const { MongooseInstrumentation } = require('@opentelemetry/instrumentation-mongoose');

    const sdk = new NodeSDK({
      serviceName: process.env.OTEL_SERVICE_NAME || process.env.SERVICE || 'medihome',
      traceExporter: new OTLPTraceExporter({ url: `${process.env.OTEL_EXPORTER_OTLP_ENDPOINT}/v1/traces` }),
      instrumentations: [new HttpInstrumentation(), new ExpressInstrumentation(), new MongooseInstrumentation()],
    });
    sdk.start();
    process.on('SIGTERM', () => sdk.shutdown().catch(() => {}));
    console.log('[tracing] OpenTelemetry enabled');
  } catch (err) {
    console.warn('[tracing] could not start OpenTelemetry:', err.message);
  }
}
