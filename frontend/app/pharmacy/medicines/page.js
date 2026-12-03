'use client';

import { useState } from 'react';
import { Plus, PackagePlus } from 'lucide-react';
import { PageHeader, Panel, Modal, Field, SearchBox, Tabs, ErrorNote, useSubmit } from '@/components/ui';
import MedicineTable from '@/components/MedicineTable';
import { useApi, useDebounced, useForm } from '@/lib/hooks';
import { api } from '@/lib/api';

const EMPTY = { name: '', genericName: '', category: '', form: 'tablet', strength: '', manufacturer: '', stock: '', unitPrice: '', reorderLevel: '20', expiryDate: '', batchNo: '' };

export default function Inventory() {
  const [q, setQ] = useState('');
  const [low, setLow] = useState('all');
  const query = useDebounced(q);
  const { data, loading, error, reload } = useApi('/pharmacy/getMedicines', { q: query, low: low === 'low' ? 'true' : undefined });
  const [adding, setAdding] = useState(false);
  const [restock, setRestock] = useState(null);
  const [qty, setQty] = useState('');
  const [batch, setBatch] = useState({ batchNo: '', expiryDate: '' });
  const form = useForm(EMPTY);
  const [run, busy] = useSubmit();

  const save = async (e) => {
    e.preventDefault();
    const v = form.values;
    const ok = await run(() => api('/pharmacy/addMedicines', { method: 'POST', body: { ...v, stock: Number(v.stock) || 0, unitPrice: Number(v.unitPrice), reorderLevel: Number(v.reorderLevel) || 0, expiryDate: v.expiryDate || undefined, batchNo: v.batchNo || undefined } }), { success: `${v.name} added`, setErrors: form.setErrors });
    if (ok) { setAdding(false); form.reset(); reload(); }
  };

  const doRestock = async (e) => {
    e.preventDefault();
    const ok = await run(() => api(`/pharmacy/updateMedicine/${restock._id}`, { method: 'PATCH', body: { addStock: Number(qty), batchNo: batch.batchNo || undefined, expiryDate: batch.expiryDate } }), { success: `Added ${qty} to ${restock.name}` });
    if (ok) { setRestock(null); setQty(''); setBatch({ batchNo: '', expiryDate: '' }); reload(); }
  };

  return (
    <>
      <PageHeader title="Inventory" description="Stock goes down automatically when you generate a bill." actions={<button className="btn-primary" onClick={() => setAdding(true)}><Plus className="size-4" /> Add medicine</button>} />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Tabs value={low} onChange={setLow} options={[{ value: 'all', label: 'All medicines' }, { value: 'low', label: 'Needs reorder' }]} />
        <SearchBox value={q} onChange={setQ} placeholder="Search by brand or generic" />
      </div>
      <ErrorNote error={error} onRetry={reload} />
      <Panel padded={false}>
        <MedicineTable rows={data} loading={loading} actions={(m) => <button className="btn-sm btn-outline" onClick={() => setRestock(m)}><PackagePlus className="size-4" /> Restock</button>} />
      </Panel>

      <Modal open={adding} onClose={() => setAdding(false)} size="lg" title="Add medicine" footer={<><button className="btn-ghost" onClick={() => setAdding(false)}>Cancel</button><button form="med-form" className="btn-primary" disabled={busy}>Add medicine</button></>}>
        <form id="med-form" onSubmit={save} className="grid gap-4 sm:grid-cols-2">
          <Field label="Brand name" name="name" value={form.values.name} onChange={form.set('name')} error={form.errors.name} required placeholder="Dolo 650" />
          <Field label="Generic name" name="genericName" value={form.values.genericName} onChange={form.set('genericName')} placeholder="Paracetamol" />
          <Field label="Category" name="category" value={form.values.category} onChange={form.set('category')} placeholder="Analgesic" />
          <Field as="select" label="Form" name="form" value={form.values.form} onChange={form.set('form')}>
            {['tablet', 'capsule', 'syrup', 'injection', 'ointment', 'drops', 'inhaler', 'other'].map((f) => <option key={f} value={f}>{f[0].toUpperCase() + f.slice(1)}</option>)}
          </Field>
          <Field label="Strength" name="strength" value={form.values.strength} onChange={form.set('strength')} placeholder="650 mg" />
          <Field label="Manufacturer" name="manufacturer" value={form.values.manufacturer} onChange={form.set('manufacturer')} />
          <Field label="Opening stock" type="number" min="0" name="stock" value={form.values.stock} onChange={form.set('stock')} />
          <Field label="Unit price (₹)" type="number" min="0" step="0.01" name="unitPrice" value={form.values.unitPrice} onChange={form.set('unitPrice')} error={form.errors.unitPrice} required />
          <Field label="Reorder at" type="number" min="0" name="reorderLevel" value={form.values.reorderLevel} onChange={form.set('reorderLevel')} hint="Flagged when stock falls to this" />
          <Field label="Expiry of opening stock" type="date" name="expiryDate" value={form.values.expiryDate} onChange={form.set('expiryDate')} error={form.errors.expiryDate} required={Number(form.values.stock) > 0} />
          <Field label="Batch number" name="batchNo" value={form.values.batchNo} onChange={form.set('batchNo')} />
        </form>
      </Modal>

      <Modal open={!!restock} onClose={() => setRestock(null)} size="sm" title={`Restock ${restock?.name || ''}`} description={restock ? `${restock.stock} in stock now` : ''} footer={<><button className="btn-ghost" onClick={() => setRestock(null)}>Cancel</button><button form="restock-form" className="btn-primary" disabled={busy || !qty}>Add to stock</button></>}>
        <form id="restock-form" onSubmit={doRestock} className="space-y-4">
          <Field label="Quantity received" type="number" min="1" name="qty" value={qty} onChange={(e) => setQty(e.target.value)} required />
          <Field label="Batch number" name="batchNo" value={batch.batchNo} onChange={(e) => setBatch({ ...batch, batchNo: e.target.value })} placeholder="From the strip or carton" />
          <Field label="Expiry date" type="date" name="restockExpiry" value={batch.expiryDate} onChange={(e) => setBatch({ ...batch, expiryDate: e.target.value })} required hint="Stock is dispensed first-expiry-first-out (FEFO)" />
          <p className="text-[12.5px] text-muted">For supplier deliveries, receive the purchase order instead so cost and batch are linked.</p>
        </form>
      </Modal>
    </>
  );
}
