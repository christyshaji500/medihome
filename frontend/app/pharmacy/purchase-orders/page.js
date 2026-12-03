'use client';

import { useState } from 'react';
import { PackageCheck, Plus, Trash2, Truck } from 'lucide-react';
import { Badge, DataTable, EmptyState, Field, Modal, PageHeader, Tabs, useSubmit } from '@/components/ui';
import { api } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { fmtDate, fmtDateTime, fmtMoney } from '@/lib/format';

const TONE = { draft: 'draft', ordered: 'scheduled', 'partially-received': 'pending', received: 'completed', cancelled: 'cancelled' };

function NewPO({ open, onClose, onDone }) {
  const suppliers = useApi(open ? '/pharmacy/suppliers' : null);
  const meds = useApi(open ? '/pharmacy/getMedicines' : null);
  const [supplierId, setSupplierId] = useState('');
  const [expectedDate, setExpected] = useState('');
  const [items, setItems] = useState([{ medicineId: '', quantity: '', unitCost: '' }]);
  const [run, busy] = useSubmit();
  const set = (i, k, v) => setItems((x) => x.map((it, j) => (j === i ? { ...it, [k]: v } : it)));
  const lowStock = () => {
    const low = (meds.data || []).filter((m) => m.stock <= m.reorderLevel);
    if (low.length) setItems(low.map((m) => ({ medicineId: m._id, quantity: String(Math.max(m.reorderLevel * 3 - m.stock, 10)), unitCost: String(Math.round(m.unitPrice * 0.7 * 100) / 100) })));
  };
  const total = items.reduce((s, i) => s + (Number(i.quantity) || 0) * (Number(i.unitCost) || 0), 0);
  const submit = (status) => async (e) => {
    e?.preventDefault();
    const r = await run(() => api('/pharmacy/purchase-orders', { method: 'POST', body: { supplierId, expectedDate: expectedDate || undefined, status, items: items.filter((i) => i.medicineId).map((i) => ({ medicineId: i.medicineId, quantity: Number(i.quantity), unitCost: Number(i.unitCost) })) } }), { success: (po) => `${po.poNo} ${status === 'draft' ? 'saved as draft' : 'created'}` });
    if (r) { onDone(); onClose(); setItems([{ medicineId: '', quantity: '', unitCost: '' }]); }
  };
  return (
    <Modal open={open} onClose={onClose} size="lg" title="New purchase order"
      footer={<><button className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-outline" disabled={busy || !supplierId} onClick={submit('draft')}>Save draft</button><button form="po" className="btn-primary" disabled={busy || !supplierId}>Place order · {fmtMoney(total)}</button></>}>
      <form id="po" onSubmit={submit('ordered')} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field as="select" label="Supplier" name="supplierId" value={supplierId} onChange={(e) => setSupplierId(e.target.value)} required>
            <option value="">Choose a supplier</option>
            {suppliers.data?.filter((s) => s.active).map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}
          </Field>
          <Field label="Expected delivery" type="date" name="expectedDate" value={expectedDate} onChange={(e) => setExpected(e.target.value)} />
        </div>
        <div className="flex items-center justify-between"><p className="field-label mb-0">Items</p><button type="button" className="btn-sm btn-ghost" onClick={lowStock}>Fill from low-stock list</button></div>
        {items.map((it, i) => (
          <div key={i} className="grid grid-cols-[1fr_90px_110px_auto] gap-2">
            <select className="field" value={it.medicineId} onChange={(e) => set(i, 'medicineId', e.target.value)} aria-label="Medicine">
              <option value="">Medicine</option>
              {meds.data?.map((m) => <option key={m._id} value={m._id}>{m.name} ({m.stock} in stock)</option>)}
            </select>
            <input className="field" type="number" min="1" placeholder="Qty" value={it.quantity} onChange={(e) => set(i, 'quantity', e.target.value)} aria-label="Quantity" required={Boolean(it.medicineId)} />
            <input className="field" type="number" min="0" step="0.01" placeholder="Cost ₹" value={it.unitCost} onChange={(e) => set(i, 'unitCost', e.target.value)} aria-label="Unit cost" required={Boolean(it.medicineId)} />
            <button type="button" className="btn-ghost px-2 text-muted" onClick={() => setItems((x) => x.filter((_, j) => j !== i))} aria-label="Remove"><Trash2 className="size-4" /></button>
          </div>
        ))}
        <button type="button" className="btn-sm btn-ghost" onClick={() => setItems((x) => [...x, { medicineId: '', quantity: '', unitCost: '' }])}><Plus className="size-4" /> Add item</button>
      </form>
    </Modal>
  );
}

function PODetail({ po, onClose, onChanged }) {
  const [lines, setLines] = useState(null);
  const [run, busy] = useSubmit();
  if (!po) return null;
  const open = ['ordered', 'partially-received', 'draft'].includes(po.status);
  const startReceive = () => setLines(po.items.filter((i) => i.received < i.quantity).map((i) => ({ medicineId: i.medicineId, name: i.name, quantity: String(i.quantity - i.received), batchNo: '', expiryDate: '' })));
  const receive = async (e) => {
    e.preventDefault();
    const r = await run(() => api(`/pharmacy/purchase-orders/${po._id}/receive`, { method: 'POST', body: { lines: lines.filter((l) => Number(l.quantity) > 0).map(({ name, ...l }) => ({ ...l, quantity: Number(l.quantity) })) } }), { success: 'Stock received and batches added' });  
    if (r) { setLines(null); onChanged(r); }
  };
  const status = async (s) => { const r = await run(() => api(`/pharmacy/purchase-orders/${po._id}/status`, { method: 'PATCH', body: { status: s } }), { success: s === 'ordered' ? 'Order placed' : 'Order cancelled' }); if (r) onChanged(r); };
  return (
    <Modal open onClose={() => { setLines(null); onClose(); }} size="lg" title={po.poNo} description={`${po.supplierName} · ${fmtDate(po.createdAt)}${po.expectedDate ? ` · expected ${fmtDate(po.expectedDate)}` : ''}`}>
      {!lines ? (
        <>
          <table className="w-full text-[14px]">
            <thead><tr className="text-left text-[12.5px] text-muted"><th className="pb-2">Medicine</th><th className="pb-2 text-right">Ordered</th><th className="pb-2 text-right">Received</th><th className="pb-2 text-right">Cost</th></tr></thead>
            <tbody>{po.items.map((i) => <tr key={i.medicineId} className="border-t border-line/60"><td className="py-2">{i.name}</td><td className="py-2 text-right tabular-nums">{i.quantity}</td><td className={`py-2 text-right tabular-nums ${i.received >= i.quantity ? 'text-ok' : ''}`}>{i.received}</td><td className="py-2 text-right tabular-nums">{fmtMoney(i.unitCost * i.quantity)}</td></tr>)}</tbody>
          </table>
          <p className="mt-3 text-right font-display text-[18px] font-semibold">Total {fmtMoney(po.total)}</p>
          {po.receipts?.length > 0 && <div className="mt-4 text-[13.5px]"><p className="font-semibold">Deliveries</p>{po.receipts.map((r, k) => <p key={k} className="text-muted">{fmtDateTime(r.at)} · {r.by} · {r.lines.length} lines ({r.lines.map((l) => l.batchNo).join(', ')})</p>)}</div>}
          {open && (
            <div className="mt-5 flex flex-wrap justify-end gap-2 border-t border-line/70 pt-4">
              <button className="btn-ghost text-alert" disabled={busy} onClick={() => status('cancelled')}>Cancel order</button>
              {po.status === 'draft' && <button className="btn-outline" disabled={busy} onClick={() => status('ordered')}>Place order</button>}
              {po.status !== 'draft' && <button className="btn-primary" onClick={startReceive}><PackageCheck className="size-4" /> Receive delivery</button>}
            </div>
          )}
        </>
      ) : (
        <form onSubmit={receive} className="space-y-3">
          <p className="text-[14px] text-muted">Enter what actually arrived. Each line becomes a stock batch with its own expiry.</p>
          {lines.map((l, i) => (
            <div key={l.medicineId} className="grid grid-cols-2 gap-2 rounded-[12px] border border-line p-3 sm:grid-cols-[1.3fr_80px_1fr_1fr]">
              <p className="self-center font-semibold sm:col-span-1">{l.name}</p>
              <input className="field" type="number" min="0" value={l.quantity} onChange={(e) => setLines((x) => x.map((y, j) => (j === i ? { ...y, quantity: e.target.value } : y)))} aria-label="Quantity received" />
              <input className="field" placeholder="Batch no." value={l.batchNo} onChange={(e) => setLines((x) => x.map((y, j) => (j === i ? { ...y, batchNo: e.target.value } : y)))} required={Number(l.quantity) > 0} aria-label="Batch number" />
              <input className="field" type="date" value={l.expiryDate} onChange={(e) => setLines((x) => x.map((y, j) => (j === i ? { ...y, expiryDate: e.target.value } : y)))} required={Number(l.quantity) > 0} aria-label="Expiry" />
            </div>
          ))}
          <div className="flex justify-end gap-2"><button type="button" className="btn-ghost" onClick={() => setLines(null)}>Back</button><button className="btn-primary" disabled={busy}>Add to stock</button></div>
        </form>
      )}
    </Modal>
  );
}

export default function PurchaseOrdersPage() {
  const [status, setStatus] = useState('draft,ordered,partially-received');
  const { data, loading, reload, setData } = useApi('/pharmacy/purchase-orders', { status });
  const [open, setOpen] = useState(null);
  const [creating, setCreating] = useState(false);
  return (
    <>
      <PageHeader title="Purchase orders" description="Order from suppliers, then receive deliveries batch by batch with expiry dates." actions={<button className="btn-primary" onClick={() => setCreating(true)}><Plus className="size-4" /> New order</button>} />
      <div className="mb-4"><Tabs value={status} onChange={setStatus} options={[{ value: 'draft,ordered,partially-received', label: 'Open' }, { value: 'received', label: 'Received' }, { value: '', label: 'All' }]} /></div>
      <div className="panel">
        <DataTable loading={loading} rows={data} onRowClick={setOpen} empty={<EmptyState icon={Truck} title="No purchase orders" />} columns={[
          { label: 'PO', render: (p) => <span className="font-mono text-[13px]">{p.poNo}</span> },
          { label: 'Supplier', render: (p) => <span className="font-semibold">{p.supplierName}</span> },
          { label: 'Items', render: (p) => <span className="text-muted">{p.items.map((i) => i.name).slice(0, 3).join(', ')}{p.items.length > 3 ? ` +${p.items.length - 3}` : ''}</span> },
          { label: 'Created', render: (p) => fmtDate(p.createdAt) },
          { label: 'Total', align: 'right', render: (p) => <span className="tabular-nums">{fmtMoney(p.total)}</span> },
          { label: 'Status', render: (p) => <Badge status={TONE[p.status]}>{p.status.replace('-', ' ')}</Badge> },
        ]} />
      </div>
      <PODetail po={open} onClose={() => setOpen(null)} onChanged={(po) => { setOpen(po); setData((r) => r?.map((x) => (x._id === po._id ? po : x))); }} />
      <NewPO open={creating} onClose={() => setCreating(false)} onDone={reload} />
    </>
  );
}
