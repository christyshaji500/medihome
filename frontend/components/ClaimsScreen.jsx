'use client';

import { useState } from 'react';
import { Plus } from 'lucide-react';
import { Badge, DataTable, EmptyState, Field, Modal, PageHeader, Tabs, useSubmit } from './ui';
import { api } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { fmtDate, fmtDateTime, fmtMoney } from '@/lib/format';

// Mirrors CLAIM_FLOW in billing-service: which statuses a claim can move to next.
const NEXT = {
  draft: ['pre-auth', 'submitted', 'cancelled'],
  'pre-auth': ['submitted', 'rejected', 'cancelled'],
  submitted: ['approved', 'partially-approved', 'rejected', 'query'],
  query: ['submitted', 'rejected'],
  approved: ['settled'],
  'partially-approved': ['settled'],
};
const LABEL = { 'pre-auth': 'Pre-authorisation', submitted: 'Submitted', query: 'Query from insurer', approved: 'Approved', 'partially-approved': 'Partly approved', rejected: 'Rejected', settled: 'Settled', cancelled: 'Cancelled', draft: 'Draft' };
const TONE = { 'pre-auth': 'pending', submitted: 'scheduled', query: 'pending', approved: 'approved', 'partially-approved': 'approved', rejected: 'rejected', settled: 'completed', cancelled: 'cancelled' };

function NewClaim({ open, onClose, onDone }) {
  const invoices = useApi(open ? '/billing/invoices' : null, { status: 'unpaid,partially-paid' });
  const [f, setF] = useState({ invoiceId: '', insurer: '', policyNo: '', tpa: '', amountClaimed: '', preAuth: false });
  const [run, busy] = useSubmit();
  const inv = invoices.data?.find((i) => i._id === f.invoiceId);
  const submit = async (e) => {
    e.preventDefault();
    if (await run(() => api('/billing/claims', { method: 'POST', body: { ...f, amountClaimed: Number(f.amountClaimed) } }), { success: (c) => `Claim ${c.claimNo} created` })) { onDone(); onClose(); }
  };
  return (
    <Modal open={open} onClose={onClose} title="New insurance claim" footer={<><button className="btn-ghost" onClick={onClose}>Cancel</button><button form="claim" className="btn-primary" disabled={busy}>Create claim</button></>}>
      <form id="claim" onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <Field as="select" label="Invoice" name="invoiceId" value={f.invoiceId} onChange={(e) => { const i = invoices.data.find((x) => x._id === e.target.value); setF({ ...f, invoiceId: e.target.value, amountClaimed: i ? String(i.balance) : '' }); }} required className="sm:col-span-2">
          <option value="">Choose an unpaid invoice</option>
          {invoices.data?.filter((i) => !i.claimId).map((i) => <option key={i._id} value={i._id}>{i.invoiceNo} — {i.patientName} — balance {fmtMoney(i.balance)}</option>)}
        </Field>
        <Field label="Insurer" name="insurer" value={f.insurer} onChange={(e) => setF({ ...f, insurer: e.target.value })} required placeholder="Star Health" />
        <Field label="Policy number" name="policyNo" value={f.policyNo} onChange={(e) => setF({ ...f, policyNo: e.target.value })} required />
        <Field label="TPA (optional)" name="tpa" value={f.tpa} onChange={(e) => setF({ ...f, tpa: e.target.value })} placeholder="Medi Assist" />
        <Field label="Amount claimed (₹)" type="number" name="amountClaimed" value={f.amountClaimed} onChange={(e) => setF({ ...f, amountClaimed: e.target.value })} required max={inv?.balance} />
        <label className="flex items-center gap-2 text-[14px] sm:col-span-2"><input type="checkbox" checked={f.preAuth} onChange={(e) => setF({ ...f, preAuth: e.target.checked })} /> Ask for pre-authorisation first (cashless admission)</label>
      </form>
    </Modal>
  );
}

function ClaimDetail({ claim, onClose, onChanged }) {
  const [to, setTo] = useState('');
  const [amountApproved, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [run, busy] = useSubmit();
  if (!claim) return null;
  const next = NEXT[claim.status] || [];
  const submit = async (e) => {
    e.preventDefault();
    const r = await run(() => api(`/billing/claims/${claim._id}/status`, { method: 'PATCH', body: { status: to, note: note || undefined, amountApproved: amountApproved ? Number(amountApproved) : undefined } }), { success: `Claim marked ${LABEL[to].toLowerCase()}` });
    if (r) { setTo(''); setNote(''); setAmount(''); onChanged(r); }
  };
  return (
    <Modal open onClose={onClose} size="lg" title={`Claim ${claim.claimNo}`} description={`${claim.patientName} · invoice ${claim.invoiceNo} · ${claim.insurer}${claim.tpa ? ` via ${claim.tpa}` : ''}`}>
      <dl className="grid grid-cols-3 gap-3 text-[14px]">
        <div className="rounded-[12px] bg-paper p-3"><dt className="text-muted">Claimed</dt><dd className="font-display text-[20px] font-semibold tabular-nums">{fmtMoney(claim.amountClaimed)}</dd></div>
        <div className="rounded-[12px] bg-paper p-3"><dt className="text-muted">Approved</dt><dd className="font-display text-[20px] font-semibold tabular-nums">{claim.amountApproved != null ? fmtMoney(claim.amountApproved) : '—'}</dd></div>
        <div className="rounded-[12px] bg-paper p-3"><dt className="text-muted">Status</dt><dd className="mt-1"><Badge status={TONE[claim.status]}>{LABEL[claim.status]}</Badge></dd></div>
      </dl>
      <p className="mb-2 mt-5 font-semibold">History</p>
      <ol className="space-y-2 border-l-2 border-line pl-4 text-[14px]">
        {claim.history.map((h, i) => <li key={i}><span className="font-semibold">{LABEL[h.status]}</span> <span className="text-muted">· {fmtDateTime(h.at)} · {h.by}</span>{h.note && <p className="text-muted">{h.note}</p>}</li>)}
      </ol>
      {next.length > 0 && (
        <form onSubmit={submit} className="mt-5 grid gap-3 rounded-[14px] border border-line bg-paper/50 p-4 sm:grid-cols-2">
          <Field as="select" label="Move to" name="to" value={to} onChange={(e) => setTo(e.target.value)} required>
            <option value="">Choose</option>
            {next.map((s) => <option key={s} value={s}>{LABEL[s]}</option>)}
          </Field>
          {['approved', 'partially-approved'].includes(to) && <Field label="Approved amount (₹)" type="number" name="amt" value={amountApproved} onChange={(e) => setAmount(e.target.value)} required max={claim.amountClaimed} />}
          <Field label="Note" name="note" value={note} onChange={(e) => setNote(e.target.value)} className="sm:col-span-2" placeholder={to === 'query' ? 'What the insurer asked for' : ''} />
          {to === 'settled' && <p className="text-[13px] text-muted sm:col-span-2">Settling records an insurance payment of {fmtMoney(claim.amountApproved)} against the invoice.</p>}
          <div className="flex justify-end sm:col-span-2"><button className="btn-primary" disabled={busy}>Update claim</button></div>
        </form>
      )}
    </Modal>
  );
}

export default function ClaimsScreen() {
  const [status, setStatus] = useState('pre-auth,submitted,query,approved,partially-approved');
  const { data, loading, reload, setData } = useApi('/billing/claims', { status });
  const [open, setOpen] = useState(null);
  const [creating, setCreating] = useState(false);
  return (
    <>
      <PageHeader title="Insurance claims" description="Track cashless and reimbursement claims from pre-authorisation to settlement. Settled amounts are posted to the invoice automatically." actions={<button className="btn-primary" onClick={() => setCreating(true)}><Plus className="size-4" /> New claim</button>} />
      <div className="mb-4"><Tabs value={status} onChange={setStatus} options={[{ value: 'pre-auth,submitted,query,approved,partially-approved', label: 'Open' }, { value: 'settled', label: 'Settled' }, { value: 'rejected,cancelled', label: 'Closed' }, { value: '', label: 'All' }]} /></div>
      <div className="panel">
        <DataTable loading={loading} rows={data} onRowClick={setOpen} empty={<EmptyState title="No claims here" />} columns={[
          { label: 'Claim', render: (c) => <span className="font-mono text-[13px]">{c.claimNo}</span> },
          { label: 'Patient', render: (c) => <div><p className="font-semibold">{c.patientName}</p><p className="font-mono text-[12px] text-muted">{c.invoiceNo}</p></div> },
          { label: 'Insurer', render: (c) => <div><p>{c.insurer}</p><p className="text-[12.5px] text-muted">{c.policyNo}</p></div> },
          { label: 'Updated', render: (c) => fmtDate(c.updatedAt) },
          { label: 'Claimed', align: 'right', render: (c) => <span className="tabular-nums">{fmtMoney(c.amountClaimed)}</span> },
          { label: 'Status', render: (c) => <Badge status={TONE[c.status]}>{LABEL[c.status]}</Badge> },
        ]} />
      </div>
      <ClaimDetail claim={open} onClose={() => setOpen(null)} onChanged={(c) => { setOpen(c); setData((r) => r?.map((x) => (x._id === c._id ? c : x))); }} />
      <NewClaim open={creating} onClose={() => setCreating(false)} onDone={reload} />
    </>
  );
}
