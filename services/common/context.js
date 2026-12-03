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

/**
 * Mongoose queries are lazy: `Model.find()` only runs when something awaits it. If fn returns
 * a query and the caller awaits it *outside* the context, the query would run unscoped.
 * So queries returned by fn are executed here, inside the context.
 */
const execInside = (fn) => () => {
  const result = fn();
  // Query and Aggregate both have exec() + then(); plain promises have no exec()
  return result && typeof result.exec === 'function' && typeof result.then === 'function' ? result.exec() : result;
};

/** Run fn with the given context (merged over the current one). */
function runWithContext(ctx, fn) {
  return als.run({ ...getContext(), ...ctx }, execInside(fn));
}

/** Run fn scoped to a tenant. Used by seeders, event consumers and background jobs. */
const runWithTenant = (tenantId, fn) => runWithContext({ tenantId }, fn);

/** Run fn with tenant scoping switched off (platform-wide queries, background scans). */
const runUnscoped = (fn) => als.run({ ...getContext(), tenantId: null }, execInside(fn));

module.exports = { als, getContext, getTenantId, runWithContext, runWithTenant, runUnscoped };
