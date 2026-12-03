'use client';

import { useState } from 'react';
import { Plus } from 'lucide-react';
import { Field, Modal, PageHeader, SearchBox, Tabs, useSubmit } from './ui';
import { InvoiceModal, InvoiceTable, INVOICE_TYPES } from './Billing';
import PatientPicker from './PatientPicker';
import { api } from '@/lib/api';
import { useApi, useDebounced } from '@/lib/hooks';
import { useLiveRefresh } from '@/lib/realtime';

const STATUS_TABS = [
  { value: 'unpaid,partially-paid', label: 'Due' },
  { value: 'paid', label: 'Paid' },
  { value: '', label: 'All' },
];

/** New manual invoice (misc charges such as dressing, ambulance, certificates). */
function NewInvoiceModal({ open, onClose, onCreated }) {
  const [patient, setPatient] = useState(null);
  const [items, setItems] = useState([{ description: '', qty: 1, unitPrice: '' }]);
  const [run, busy] = useSubmit();
  const setItem = (i, k, v) => setItems((x) => x.map((it, j) => (j === i ? { ...it, [k]: v } : it)));
  const submit = async (e) => {
    e.preventDefault();
    const r = await run(() => api('/billing/invoices', { method: 'POST', body: { patientId: patient._id, type: 'other', items: items.filter((i) => i.description).map((i) => ({ ...i, qty: Number(i.qty), unitPrice: Number(i.unitPrice) })) } }), { success: (inv) => `Invoice ${inv.invoiceNo} created` });
    if (r) { onCreated(r); onClose(); setPatient(null); setItems([{ description: '', qty: 1, unitPrice: '' }]); }
  };
  return (
    <Modal open={open} onClose={onClose} size="lg" title="New invoice" description="For charges that are not billed automatically — dressings, ambulance, certificates."
      footer={<><button className="btn-ghost" onClick={onClose}>Cancel</button><button form="new-inv" className="btn-primary" disabled={busy || !patient}>Create invoice</button></>}>
      <form id="new-inv" onSubmit={submit} className="space-y-4">
        <PatientPicker value={patient} onChange={setPatient} />
        {items.map((it, i) => (
          <div key={i} className="grid grid-cols-[1fr_80px_120px] gap-2">
            <Field label={i ? undefined : 'Item'} name={`d${i}`} value={it.description} onChange={(e) => setItem(i, 'description', e.target.value)} required={i === 0} />
            <Field label={i ? undefined : 'Qty'} type="number" min="1" name={`q${i}`} value={it.qty} onChange={(e) => setItem(i, 'qty', e.target.value)} />
            <Field label={i ? undefined : 'Rate (₹)'} type="number" min="0" step="0.01" name={`p${i}`} value={it.unitPrice} onChange={(e) => setItem(i, 'unitPrice', e.target.value)} required={Boolean(it.description)} />
          </div>
        ))}
        <button type="button" className="btn-sm btn-ghost" onClick={() => setItems((x) => [...x, { description: '', qty: 1, unitPrice: '' }])}><Plus className="size-4" /> Add line</button>
      </form>
    </Modal>
  );
}

/** Invoice list used by admin, reception billing counter and coordinator (care invoices). */
export default function InvoicesScreen({ title = 'Invoices & payments', description, fixedType, allowCreate = true }) {
  const [status, setStatus] = useState('unpaid,partially-paid');
  const [type, setType] = useState(fixedType || '');
  const [q, setQ] = useState('');
  const query = useDebounced(q, 300);
  const { data, loading, reload, setData } = useApi('/billing/invoices', { status, type: fixedType || type, q: query });
  const [open, setOpen] = useState(null);
  const [creating, setCreating] = useState(false);
  useLiveRefresh('invoices', reload);
  const due = (data || []).reduce((s, i) => s + (i.status === 'void' ? 0 : i.balance), 0);

  const changed = (inv) => {
    setOpen(inv);
    setData((rows) => rows?.map((r) => (r._id === inv._id ? inv : r)));
  };

  return (
    <>
      <PageHeader
        title={title}
        description={description || 'Consultation, lab, inpatient, pharmacy and home-care charges are invoiced automatically. Collect payments, give discounts and print receipts here.'}
        actions={allowCreate && <button className="btn-primary" onClick={() => setCreating(true)}><Plus className="size-4" /> New invoice</button>}
      />
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap gap-2">
          <Tabs value={status} onChange={setStatus} options={STATUS_TABS} />
          {!fixedType && (
            <select className="field w-auto" value={type} onChange={(e) => setType(e.target.value)} aria-label="Type">
              <option value="">All types</option>
              {Object.entries(INVOICE_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          )}
        </div>
        <div className="flex items-center gap-4">
          {status.includes('unpaid') && data && <p className="text-[14px] text-muted">Outstanding <span className="font-display text-[18px] font-semibold tabular-nums text-alert">₹{due.toLocaleString('en-IN')}</span></p>}
          <div className="w-full sm:w-72"><SearchBox value={q} onChange={setQ} placeholder="Invoice no, patient, MH number" /></div>
        </div>
      </div>
      <div className="panel"><InvoiceTable rows={data} loading={loading} onOpen={setOpen} /></div>
      <InvoiceModal invoice={open} onClose={() => setOpen(null)} onChanged={changed} />
      <NewInvoiceModal open={creating} onClose={() => setCreating(false)} onCreated={(inv) => { reload(); setOpen(inv); }} />
    </>
  );
}
