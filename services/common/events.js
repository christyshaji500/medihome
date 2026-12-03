/**
 * Event bus on RabbitMQ (topic exchange "medihome.events").
 *
 * Services publish facts ("appointment.booked", "labtest.reported", ...) and other services
 * react to them without the publisher knowing who listens. Example:
 *   patient-service publishes appointment.booked
 *     -> billing-service creates the consultation invoice
 *     -> notification-service tells the patient and updates the TV token display
 *
 * If RabbitMQ is down, publishing logs a warning and the request still succeeds.
 */
const crypto = require('crypto');
const amqp = require('amqplib');
const { getTenantId, getContext, runWithContext } = require('./context');

const URL = process.env.RABBITMQ_URL || 'amqp://medihome:medihome@localhost:5672';
const EXCHANGE = 'medihome.events';

let connection = null;
let channel = null;
let connecting = null;
const subscriptions = [];

async function connect() {
  if (channel) return channel;
  if (connecting) return connecting;
  connecting = (async () => {
    for (let attempt = 1; ; attempt++) {
      try {
        connection = await amqp.connect(URL);
        channel = await connection.createChannel();
        await channel.assertExchange(EXCHANGE, 'topic', { durable: true });
        connection.on('close', () => {
          channel = null; connection = null;
          console.warn('[events] RabbitMQ connection closed, reconnecting');
          setTimeout(() => connect().then(resubscribe).catch(() => {}), 3000);
        });
        connection.on('error', (err) => console.warn('[events] RabbitMQ error', err.message));
        console.log('[events] connected to RabbitMQ');
        connecting = null;
        return channel;
      } catch (err) {
        if (attempt % 5 === 1) console.log(`[events] RabbitMQ not ready (attempt ${attempt}): ${err.message}`);
        await new Promise((r) => setTimeout(r, Math.min(2000 * attempt, 10000)));
      }
    }
  })();
  return connecting;
}

/** Publish an event. Never throws. */
async function publish(type, data = {}) {
  const ctx = getContext();
  const event = {
    id: crypto.randomUUID(),
    type,
    tenantId: data.tenantId || getTenantId(),
    actor: ctx.user ? { id: ctx.user.id, name: ctx.user.name, role: ctx.user.role } : null,
    at: new Date().toISOString(),
    data,
  };
  try {
    const ch = channel || (await Promise.race([connect(), new Promise((_, rej) => setTimeout(() => rej(new Error('RabbitMQ not connected')), 1500))]));
    ch.publish(EXCHANGE, type, Buffer.from(JSON.stringify(event)), { persistent: true, contentType: 'application/json', messageId: event.id });
  } catch (err) {
    console.warn(`[events] could not publish ${type}: ${err.message}`);
  }
  return event;
}

async function bindSubscription({ queue, patterns, handler }) {
  const ch = await connect();
  await ch.assertQueue(queue, { durable: true });
  for (const p of patterns) await ch.bindQueue(queue, EXCHANGE, p);
  await ch.prefetch(10);
  await ch.consume(queue, async (msg) => {
    if (!msg) return;
    let event;
    try {
      event = JSON.parse(msg.content.toString());
      await runWithContext({ tenantId: event.tenantId || null, user: event.actor }, () => handler(event));
      ch.ack(msg);
    } catch (err) {
      console.error(`[events] ${queue} failed on ${event?.type}: ${err.message}`);
      // retry once by re-queueing, then drop to avoid a poison-message loop
      ch.nack(msg, false, !msg.fields.redelivered);
    }
  });
  console.log(`[events] ${queue} listening for ${patterns.join(', ')}`);
}

/**
 * Subscribe a durable queue to one or more routing patterns ("appointment.*", "#").
 * The handler runs inside the event's tenant context.
 */
async function subscribe(queue, patterns, handler) {
  const sub = { queue, patterns, handler };
  subscriptions.push(sub);
  connect().then(() => bindSubscription(sub)).catch((err) => console.error('[events] subscribe failed', err.message));
}

async function resubscribe() {
  for (const sub of subscriptions) await bindSubscription(sub).catch((e) => console.error(e.message));
}

module.exports = { publish, subscribe, connect };
