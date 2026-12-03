/**
 * Multi-tenancy (multiple hospitals / branches in one installation).
 *
 * Registered as a global Mongoose plugin, so every schema gets a `tenantId` field and
 * every query is filtered by the tenant of the current request — services cannot
 * accidentally read another hospital's data.
 *
 * Opt out per schema with: new Schema({...}, { multiTenant: false })
 */
const { getTenantId } = require('./context');

const QUERY_HOOKS = [
  'find', 'findOne', 'countDocuments', 'distinct',
  'findOneAndUpdate', 'findOneAndDelete', 'findOneAndReplace',
  'updateOne', 'updateMany', 'deleteOne', 'deleteMany', 'replaceOne',
];

function tenantPlugin(schema) {
  if (schema.options.multiTenant === false) return;
  if (!schema.path('tenantId')) schema.add({ tenantId: { type: String, index: true } });

  schema.pre('save', function setTenant() {
    const tenantId = getTenantId();
    if (!this.tenantId && tenantId) this.tenantId = tenantId;
  });

  schema.pre('insertMany', function setTenantMany(next, docs) {
    const tenantId = getTenantId();
    if (tenantId && Array.isArray(docs)) docs.forEach((d) => { if (!d.tenantId) d.tenantId = tenantId; });
    next();
  });

  for (const hook of QUERY_HOOKS) {
    schema.pre(hook, function scope() {
      const tenantId = getTenantId();
      if (!tenantId) return;
      const filter = this.getFilter();
      if (filter.tenantId === undefined) this.where({ tenantId });
      // upserts must create the document in the same tenant
      const update = this.getUpdate();
      if (this.getOptions().upsert && update && !Array.isArray(update)) {
        update.$setOnInsert = { ...(update.$setOnInsert || {}), tenantId };
        this.setUpdate(update);
      }
    });
  }

  schema.pre('aggregate', function scopeAggregate() {
    const tenantId = getTenantId();
    if (!tenantId) return;
    this.pipeline().unshift({ $match: { tenantId } });
  });
}

module.exports = { tenantPlugin };
