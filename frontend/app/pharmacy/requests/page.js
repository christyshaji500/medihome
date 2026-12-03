'use client';

import { useState } from 'react';
import { PackageSearch, Plus } from 'lucide-react';
import { PageHeader, Panel, DataTable, Badge, Modal, Field, EmptyState, ErrorNote, useSubmit } from '@/components/ui';
import { useApi, useForm } from '@/lib/hooks';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';

const NEXT = { requested: ['ordered', 'Mark ordered'], ordered: ['received', 'Mark received'] };

export default function StockRequests() {
  const { data, loading, error, reload } = useApi('/pharmacy/requests');
  const meds = useApi('/pharmacy/getMedicines', { low: 'true' });
  const all = useApi('/pharmacy/getMedicines');
  const [open, setOpen] = useState(false);
  const form = useForm({ medicineId: '', medicineName: '', quantity: '', urgency: 'normal', supplier: '', note: '' });
  const [run, busy] = useSubmit();

  const start = (m) => { form.reset({ medicineId: m?._id || '', medicineName: m?.name || '', quantity: m ? String(m.reorderLevel * 3) : '', urgency: m && m.stock === 0 ? 'urgent' : 'normal', supplier: '', note: '' }); setOpen(true); };

  const save = async (e) => {
    e.preventDefault();
    const ok = await run(() => api('/pharmacy/requestMedicine', { method: 'POST', body: { ...form.values, quantity: Number(form.values.quantity) } }), { success: 'Stock request raised', setErrors: form.setErrors });
    if (ok) { setOpen(false); reload(); }
  };

  return (
    <>
      <PageHeader title="Stock requests" description="Ask purchasing for medicines that are out of stock or running low. Receiving a request adds it to inventory." actions={<button className="btn-primary" onClick={() => start(null)}><Plus className="size-4" /> New request</button>} />
      {meds.data?.length > 0 && (
        <div className="mb-6 rounded-panel border border-alert/20 bg-alert-tint p-5">
          <p className="font-semibold text-alert">{meds.data.length} medicines at or below reorder level</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {meds.data.map((m) => <button key={m._id} className="btn-sm btn-outline bg-white" onClick={() => start(m)}>{m.name} · {m.stock} left</button>)}
          </div>
        </div>
      )}
      <ErrorNote error={error} onRetry={reload} />
      <Panel padded={false}>
        <DataTable
          loading={loading}
          rows={data}
          empty={<EmptyState icon={PackageSearch} title="No stock requests yet" />}
          columns={[
            { label: 'Medicine', render: (r) => <span className="font-semibold">{r.medicineName}</span> },
            { label: 'Quantity', render: (r) => <span className="tabular-nums">{r.quantity}</span> },
            { label: 'Urgency', render: (r) => <Badge status={r.urgency === 'urgent' ? 'urgent' : 'routine'}>{r.urgency}</Badge> },
            { label: 'Supplier', render: (r) => r.supplier || '—' },
            { label: 'Raised', render: (r) => <div className="text-[13.5px]"><p>{fmtDateTime(r.createdAt)}</p><p className="text-muted">{r.requestedBy}</p></div> },
            { label: 'Status', render: (r) => <Badge status={r.status} /> },
            { label: '', align: 'right', render: (r) => NEXT[r.status] && <button className="btn-sm btn-outline" onClick={() => run(() => api(`/pharmacy/requests/${r._id}`, { method: 'PATCH', body: { status: NEXT[r.status][0] } }), { success: `Marked ${NEXT[r.status][0]}` }).then(() => { reload(); meds.reload(); })}>{NEXT[r.status][1]}</button> },
          ]}
        />
      </Panel>
      <Modal open={open} onClose={() => setOpen(false)} title="Request stock" footer={<><button className="btn-ghost" onClick={() => setOpen(false)}>Cancel</button><button form="req-form" className="btn-primary" disabled={busy}>Raise request</button></>}>
        <form id="req-form" onSubmit={save} className="grid gap-4 sm:grid-cols-2">
          <Field as="select" label="Medicine in inventory" name="medicineId" value={form.values.medicineId} className="sm:col-span-2"
            onChange={(e) => { const m = all.data?.find((x) => x._id === e.target.value); form.setValues((v) => ({ ...v, medicineId: e.target.value, medicineName: m?.name || v.medicineName })); }}>
            <option value="">New medicine (not in inventory)</option>
            {all.data?.map((m) => <option key={m._id} value={m._id}>{m.name}</option>)}
          </Field>
          {!form.values.medicineId && <Field label="Medicine name" name="medicineName" value={form.values.medicineName} onChange={form.set('medicineName')} required className="sm:col-span-2" />}
          <Field label="Quantity" type="number" min="1" name="quantity" value={form.values.quantity} onChange={form.set('quantity')} required />
          <Field as="select" label="Urgency" name="urgency" value={form.values.urgency} onChange={form.set('urgency')}><option value="normal">Normal</option><option value="urgent">Urgent</option></Field>
          <Field label="Preferred supplier" name="supplier" value={form.values.supplier} onChange={form.set('supplier')} className="sm:col-span-2" />
          <Field as="textarea" label="Note" name="note" value={form.values.note} onChange={form.set('note')} className="sm:col-span-2" />
        </form>
      </Modal>
    </>
  );
}
