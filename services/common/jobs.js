/**
 * Background jobs with BullMQ (stored in Redis, survive restarts, retried on failure).
 *
 * Usage:
 *   const q = jobs.queue('email');           q.add('send', { to, subject });
 *   jobs.worker('email', async (job) => ...);
 *   jobs.every('shift-monitor', 5 * 60_000, async () => ...);   // repeatable
 */
const { Queue, Worker } = require('bullmq');
const { newConnection } = require('./redis');

const queues = {};

function queue(name) {
  if (!queues[name]) {
    queues[name] = new Queue(name, {
      connection: newConnection(),
      defaultJobOptions: { attempts: 5, backoff: { type: 'exponential', delay: 5000 }, removeOnComplete: 500, removeOnFail: 1000 },
    });
  }
  return queues[name];
}

function worker(name, processor, opts = {}) {
  const w = new Worker(name, processor, { connection: newConnection(), concurrency: opts.concurrency || 5 });
  w.on('failed', (job, err) => console.warn(`[jobs] ${name}#${job?.id} failed: ${err.message}`));
  return w;
}

/** Run `fn` every `ms` milliseconds across restarts (one schedule per name). */
async function every(name, ms, fn) {
  const q = queue(name);
  try {
    await q.upsertJobScheduler(`${name}-schedule`, { every: ms }, { name });
  } catch (err) {
    console.warn(`[jobs] could not schedule ${name}: ${err.message}`);
  }
  return worker(name, fn, { concurrency: 1 });
}

module.exports = { queue, worker, every };
