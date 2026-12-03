const mongoose = require('mongoose');

const MONGO_URL = process.env.MONGO_URL;
/** Skip a whole suite when no database is available (e.g. a quick local `npm test`). */
const describeDb = MONGO_URL ? describe : describe.skip;

async function connect(dbName) {
  await mongoose.connect(`${MONGO_URL.replace(/\/$/, '')}/${dbName}`);
  await mongoose.connection.dropDatabase();
}
async function disconnect() {
  await mongoose.connection.dropDatabase().catch(() => {});
  await mongoose.disconnect();
}

/** Headers the gateway would add after verifying a JWT. */
const as = (user) => ({
  'x-internal-key': process.env.INTERNAL_API_KEY,
  'x-user-id': user.id || 'u1',
  'x-user-role': user.role,
  'x-user-profile': user.profileId || '',
  'x-user-name': encodeURIComponent(user.name || 'Test User'),
  'x-user-perms': (user.perms || []).join(','),
  'x-tenant-id': user.tenantId || 'main',
});

module.exports = { describeDb, connect, disconnect, as };
