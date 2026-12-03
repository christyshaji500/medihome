const request = require('supertest');
const { describeDb, connect, disconnect, as } = require('./helpers');

describeDb('billing-service: invoices, payments and permissions', () => {
  let app;
  let handlers;
  const op = { role: 'op', name: 'Anjali', perms: ['billing.discount'] };
  const admin = { role: 'admin', name: 'Admin', perms: ['billing.void', 'billing.refund', 'billing.discount'] };
  let invoiceId;

  beforeAll(async () => {
    ({ app, handlers } = require('../../billing-service/src/index'));
    await connect('medihome_test_billing');
  });
  afterAll(disconnect);

  test('a lab order event creates an unpaid invoice automatically', async () => {
    const { runWithTenant } = require('../../common/context');
    await runWithTenant('main', () => handlers['labtest.ordered']({ data: { testId: 'lt1', testNo: 'LT-1', testName: 'Lipid Profile', price: 600, patientId: 'p1', patientName: 'Kiran Kumar', patientNo: 'MH-00001' } }));
    const res = await request(app).get('/invoices').set(as(op));
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0]).toMatchObject({ type: 'lab', total: 600, balance: 600, status: 'unpaid' });
    invoiceId = res.body.data[0]._id;
  });

  test('reception records a part payment', async () => {
    const res = await request(app).post(`/invoices/${invoiceId}/payments`).set(as(op)).send({ amount: 200, mode: 'upi', reference: 'UPI123' });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ paid: 200, balance: 400, status: 'partially-paid' });
  });

  test('paying more than the balance is refused', async () => {
    const res = await request(app).post(`/invoices/${invoiceId}/payments`).set(as(op)).send({ amount: 10000, mode: 'cash' });
    expect(res.status).toBe(400);
  });

  test('voiding needs the billing.void permission', async () => {
    const denied = await request(app).post(`/invoices/${invoiceId}/void`).set(as(op)).send({ reason: 'Duplicate bill' });
    expect(denied.status).toBe(403);
  });

  test('a refund needs billing.refund and reduces what was paid', async () => {
    const res = await request(app).post(`/invoices/${invoiceId}/refund`).set(as(admin)).send({ amount: 50, mode: 'cash', note: 'Overcharged' });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ paid: 150, balance: 450 });
  });

  test('requests without the gateway\'s internal key are rejected', async () => {
    const res = await request(app).get('/invoices').set({ 'x-user-id': 'x', 'x-user-role': 'admin' });
    expect(res.status).toBe(401);
  });

  test('another hospital sees no invoices', async () => {
    const res = await request(app).get('/invoices').set(as({ ...op, tenantId: 'thrissur' }));
    expect(res.body.data).toHaveLength(0);
  });
});
