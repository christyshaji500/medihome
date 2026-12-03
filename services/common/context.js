/**
 * Request context shared across async calls (AsyncLocalStorage).
 * Holds the tenant (hospital branch) and the current user so that
 *  - the Mongoose tenancy plugin can scope every query automatically, and
 *  - service-to-service calls forward the same tenant.
 */
const { AsyncLocalStorage } = require('async_hooks');

const als = new AsyncLocalStorage();

const getContext = () => als.getStore() || {};
const getTenantId = () => getContext().tenantId || null;

/** Run fn with the given context (merged over the current one). */
function runWithContext(ctx, fn) {
  return als.run({ ...getContext(), ...ctx }, fn);
}

/** Run fn scoped to a tenant. Used by seeders, event consumers and background jobs. */
const runWithTenant = (tenantId, fn) => runWithContext({ tenantId }, fn);

/** Run fn with tenant scoping switched off (platform-wide queries, background scans). */
const runUnscoped = (fn) => als.run({ ...getContext(), tenantId: null }, fn);

module.exports = { als, getContext, getTenantId, runWithContext, runWithTenant, runUnscoped };
