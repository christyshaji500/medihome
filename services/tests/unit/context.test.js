const { runWithTenant, runUnscoped, getTenantId } = require('../../common/context');

/** A stand-in for a lazy Mongoose query: it reads the tenant only when exec() runs. */
const lazyQuery = () => ({
  exec: async () => getTenantId(),
  then(resolve, reject) { return this.exec().then(resolve, reject); },
});

describe('tenant context', () => {
  test('a lazy query returned from runWithTenant runs inside that tenant', async () => {
    // Without the fix this resolved to null: the query executed only when awaited, outside the context.
    await expect(runWithTenant('thrissur', () => lazyQuery())).resolves.toBe('thrissur');
  });

  test('runUnscoped switches scoping off even inside a tenant', async () => {
    await expect(runWithTenant('kochi', () => runUnscoped(() => lazyQuery()))).resolves.toBeNull();
  });

  test('async callbacks and plain values still work', async () => {
    await expect(runWithTenant('kochi', async () => getTenantId())).resolves.toBe('kochi');
    expect(runWithTenant('kochi', () => 42)).toBe(42);
  });

  test('nested tenants do not leak', async () => {
    const seen = await runWithTenant('kochi', async () => [getTenantId(), await runWithTenant('thrissur', async () => getTenantId()), getTenantId()]);
    expect(seen).toEqual(['kochi', 'thrissur', 'kochi']);
  });
});
