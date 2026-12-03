/**
 * Redis: caching and the connection for BullMQ background jobs.
 */
const IORedis = require('ioredis');

const REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6379';
let client = null;

function redis() {
  if (!client) {
    client = new IORedis(REDIS_URL, { maxRetriesPerRequest: null, lazyConnect: false });
    client.on('error', (err) => { if (err.code !== 'ECONNREFUSED') console.warn('[redis]', err.message); });
  }
  return client;
}

/** Fresh connection (BullMQ workers need their own). */
const newConnection = () => new IORedis(REDIS_URL, { maxRetriesPerRequest: null });

/**
 * Cache a JSON value for `ttl` seconds. Falls back to calling `fn` directly if Redis is down.
 */
async function cached(key, ttl, fn) {
  const r = redis();
  try {
    const hit = await r.get(key);
    if (hit) return JSON.parse(hit);
  } catch { /* redis unavailable: compute */ }
  const value = await fn();
  try { await r.set(key, JSON.stringify(value), 'EX', ttl); } catch { /* ignore */ }
  return value;
}

async function invalidate(pattern) {
  try {
    const keys = await redis().keys(pattern);
    if (keys.length) await redis().del(keys);
  } catch { /* ignore */ }
}

module.exports = { redis, newConnection, cached, invalidate, REDIS_URL };
