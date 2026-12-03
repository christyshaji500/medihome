const mongoose = require('mongoose');
require('../../common'); // registers the global tenant plugin
const { runWithTenant, runUnscoped } = require('../../common/context');
const { describeDb, connect, disconnect } = require('./helpers');

describeDb('multi-tenancy: one hospital never sees another hospital\'s data', () => {
  let Note;
  beforeAll(async () => {
    await connect('medihome_test_tenancy');
    Note = mongoose.models.TenancyNote || mongoose.model('TenancyNote', new mongoose.Schema({ text: String, n: Number }));
    await runWithTenant('kochi', () => Note.create([{ text: 'kochi-1', n: 1 }, { text: 'kochi-2', n: 2 }]));
    await runWithTenant('thrissur', () => Note.create({ text: 'thrissur-1', n: 1 }));
  });
  afterAll(disconnect);

  test('documents are stamped with the tenant automatically', async () => {
    const all = await runUnscoped(() => Note.find().lean());
    expect(all.map((d) => d.tenantId).sort()).toEqual(['kochi', 'kochi', 'thrissur']);
  });

  test('find, count and aggregate are filtered to the current tenant', async () => {
    await runWithTenant('thrissur', async () => {
      expect((await Note.find()).map((d) => d.text)).toEqual(['thrissur-1']);
      expect(await Note.countDocuments()).toBe(1);
      const agg = await Note.aggregate([{ $group: { _id: null, total: { $sum: '$n' } } }]);
      expect(agg[0].total).toBe(1);
    });
  });

  test('updates and deletes cannot touch another tenant', async () => {
    await runWithTenant('thrissur', () => Note.updateMany({}, { text: 'hacked' }));
    await runWithTenant('thrissur', () => Note.deleteMany({ text: 'kochi-1' }));
    const kochi = await runWithTenant('kochi', () => Note.find().sort({ n: 1 }).lean());
    expect(kochi.map((d) => d.text)).toEqual(['kochi-1', 'kochi-2']);
  });

  test('a document id from another tenant is "not found"', async () => {
    const other = await runWithTenant('kochi', () => Note.findOne({ n: 1 }));
    expect(await runWithTenant('thrissur', () => Note.findById(other._id))).toBeNull();
  });
});
