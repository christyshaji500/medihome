'use client';

import { useState } from 'react';
import { CreditCard } from 'lucide-react';
import { Badge, DataTable, EmptyState, Field, Modal, useSubmit, Spinner } from './ui';
import PdfButton from './PdfButton';
import { api } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { useAuth } from '@/lib/auth';
import { can } from '@/lib/roles';
import { fmtDate, fmtDateTime, fmtMoney } from '@/lib/format';

export const INVOICE_TYPES = { consultation: 'Consultation', lab: 'Lab', ipd: 'Inpatient', caregiver: 'Home care', pharmacy: 'Pharmacy', other: 'Other' };

export function InvoiceTable({ rows, loading, onOpen, showPatient = true, empty }) {
  return (
    <DataTable
      loading={loading}
      rows={rows}
      onRowClick={onOpen}
      empty={empty || <EmptyState title="No invoices" />}
      columns={[
        { label: 'Invoice', render: (i) => <span className="font-mono text-[13px]">{i.invoiceNo}</span> },
        ...(showPatient ? [{ label: 'Patient', render: (i) => <div><p className="font-semibold">{i.patientName}</p><p className="font-mono text-[12px] text-muted">{i.patientNo}</p></div> }] : []),
        { label: 'For', render: (i) => <div><p>{INVOICE_TYPES[i.type]}</p><p className="max-w-[240px] truncate text-[12.5px] text-muted">{i.items?.[0]?.description}</p></div> },
        { label: 'Date', render: (i) => fmtDate(i.createdAt) },
        { label: 'Total', align: 'right', render: (i) => <span className="tabular-nums">{fmtMoney(i.total)}</span> },
        { label: 'Balance', align: 'right', render: (i) => <span className={`font-semibold tabular-nums ${i.balance > 0 && i.status !== 'void' ? 'text-alert' : 'text-muted'}`}>{i.status === 'void' ? '—' : fmtMoney(i.balance)}</span> },
        { label: 'Status', render: (i) => <Badge status={i.status === 'partially-paid' ? 'pending' : i.status === 'paid' ? 'completed' : i.status === 'void' ? 'cancelled' : 'urgent'}>{i.status.replace('-', ' ')}</Badge> },
      ]}
    />
  );
}

/** Loads Razorpay Checkout once. */
function loadRazorpay() {
  if (window.Razorpay) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload = resolve;
    s.onerror = () => reject(new Error('Could not load Razorpay. Check your internet connection.'));
    document.body.appendChild(s);
  });
}

/** Full invoice with payments, plus actions depending on who is looking. */
export function InvoiceModal({ invoice, onClose, onChanged }) {
  const { user } = useAuth();
  const [mode, setMode] = useState(null); // pay | discount | void | refund
  const [form, setForm] = useState({ amount: '', mode: 'cash', reference: '', note: '', reason: '' });
  const [run, busy] = useSubmit();
  const config = useApi(invoice && user?.role === 'patient' ? '/billing/payments/config' : null);
  if (!invoice) return null;
  const inv = invoice;
  const staff = ['op', 'admin'].includes(user.role);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const done = (r) => { if (r) { setMode(null); onChanged?.(r); } };

  const payOnline = async () => {
    if (!config.data?.razorpay) {
      return done(await run(() => api('/billing/payments/demo', { method: 'POST', body: { invoiceId: inv._id } }), { success: 'Demo payment recorded' }));
    }
    await run(async () => {
      await loadRazorpay();
      const order = await api('/billing/payments/razorpay/order', { method: 'POST', body: { invoiceId: inv._id } });
      await new Promise((resolve, reject) => {
        const rzp = new window.Razorpay({
          key: order.keyId, order_id: order.orderId, amount: order.amount, currency: order.currency, name: 'Medihome', description: order.invoiceNo,
          prefill: { name: order.name, email: user.email },
          theme: { color: '#1E7A6B' },
          handler: async (resp) => {
            try { const r = await api('/billing/payments/razorpay/verify', { method: 'POST', body: { invoiceId: inv._id, ...resp } }); done(r); resolve(); } catch (e) { reject(e); }
          },
          modal: { ondismiss: () => reject(new Error('Payment cancelled')) },
        });
        rzp.open();
      });
    }, { success: 'Payment received. Thank you!' });
  };

  const submitAction = async (e) => {
    e.preventDefault();
    const map = {
      pay: () => api(`/billing/invoices/${inv._id}/payments`, { method: 'POST', body: { amount: Number(form.amount || inv.balance), mode: form.mode, reference: form.reference || undefined, note: form.note || undefined } }),
      discount: () => api(`/billing/invoices/${inv._id}/discount`, { method: 'POST', body: { amount: Number(form.amount), reason: form.reason } }),
      void: () => api(`/billing/invoices/${inv._id}/void`, { method: 'POST', body: { reason: form.reason } }),
      refund: () => api(`/billing/invoices/${inv._id}/refund`, { method: 'POST', body: { amount: Number(form.amount), mode: form.mode, note: form.reason } }),
    };
    done(await run(map[mode], { success: { pay: 'Payment recorded', discount: 'Discount applied', void: 'Invoice voided', refund: 'Refund recorded' }[mode] }));
  };

  return (
    <Modal open onClose={onClose} size="lg" title={`Invoice ${inv.invoiceNo}`} description={`${inv.patientName} · ${INVOICE_TYPES[inv.type]} · ${fmtDate(inv.createdAt)}`}>
      <table className="w-full text-[14px]">
        <thead><tr className="text-left text-[12.5px] text-muted"><th className="pb-2 font-semibold">Item</th><th className="pb-2 text-right font-semibold">Qty</th><th className="pb-2 text-right font-semibold">Rate</th><th className="pb-2 text-right font-semibold">Amount</th></tr></thead>
        <tbody>{inv.items.map((i, k) => <tr key={k} className="border-t border-line/60"><td className="py-2">{i.description}</td><td className="py-2 text-right tabular-nums">{i.qty}</td><td className="py-2 text-right tabular-nums">{fmtMoney(i.unitPrice)}</td><td className="py-2 text-right tabular-nums">{fmtMoney(i.amount)}</td></tr>)}</tbody>
      </table>
      <dl className="ml-auto mt-4 w-full max-w-[280px] space-y-1.5 text-[14px]">
        <div className="flex justify-between"><dt className="text-muted">Subtotal</dt><dd className="tabular-nums">{fmtMoney(inv.subtotal)}</dd></div>
        {inv.discount > 0 && <div className="flex justify-between"><dt className="text-muted">Discount</dt><dd className="tabular-nums">−{fmtMoney(inv.discount)}</dd></div>}
        {inv.tax > 0 && <div className="flex justify-between"><dt className="text-muted">GST</dt><dd className="tabular-nums">{fmtMoney(inv.tax)}</dd></div>}
        <div className="flex justify-between border-t border-line pt-2 font-display text-[18px] font-semibold"><dt>Total</dt><dd className="tabular-nums">{fmtMoney(inv.total)}</dd></div>
        <div className="flex justify-between"><dt className="text-muted">Paid</dt><dd className="tabular-nums">{fmtMoney(inv.paid)}</dd></div>
        <div className="flex justify-between font-semibold"><dt>Balance</dt><dd className={`tabular-nums ${inv.balance > 0 ? 'text-alert' : ''}`}>{fmtMoney(inv.balance)}</dd></div>
      </dl>
      {inv.discountReason && <p className="mt-2 text-[12.5px] text-muted">Discount: {inv.discountReason}</p>}
      {inv.voidReason && <p className="mt-2 rounded-[10px] bg-paper px-3 py-2 text-[13px] text-muted">Void: {inv.voidReason}</p>}

      {inv.payments?.length > 0 && (
        <div className="mt-5">
          <p className="mb-2 font-semibold">Payments</p>
          <ul className="divide-y divide-line/70 rounded-[12px] border border-line text-[13.5px]">
            {inv.payments.map((p) => (
              <li key={p._id} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                <span>{fmtDateTime(p.at)} · <span className="font-semibold uppercase">{p.mode}</span>{p.reference ? ` · ${p.reference}` : ''}{p.mode === 'upi-demo' && <span className="ml-1 text-amber">(demo)</span>}</span>
                <span className={`font-semibold tabular-nums ${p.kind === 'refund' ? 'text-alert' : ''}`}>{p.kind === 'refund' ? '−' : ''}{fmtMoney(p.amount)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {mode && (
        <form onSubmit={submitAction} className="mt-5 grid gap-3 rounded-[14px] border border-line bg-paper/50 p-4 sm:grid-cols-2">
          {['pay', 'discount', 'refund'].includes(mode) && <Field label="Amount (₹)" type="number" min="0" step="0.01" name="amount" value={form.amount} onChange={set('amount')} placeholder={mode === 'pay' ? String(inv.balance) : ''} required={mode !== 'pay'} />}
          {['pay', 'refund'].includes(mode) && (
            <Field as="select" label="Mode" name="mode" value={form.mode} onChange={set('mode')}>
              <option value="cash">Cash</option><option value="card">Card</option><option value="upi">UPI</option>
            </Field>
          )}
          {mode === 'pay' && <Field label="Reference (card/UPI txn)" name="reference" value={form.reference} onChange={set('reference')} />}
          {['discount', 'void', 'refund'].includes(mode) && <Field label="Reason" name="reason" value={form.reason} onChange={set('reason')} required className="sm:col-span-2" />}
          <div className="flex justify-end gap-2 sm:col-span-2">
            <button type="button" className="btn-ghost" onClick={() => setMode(null)}>Cancel</button>
            <button className={mode === 'void' ? 'btn-danger' : 'btn-primary'} disabled={busy}>{{ pay: 'Record payment', discount: 'Apply discount', void: 'Void invoice', refund: 'Record refund' }[mode]}</button>
          </div>
        </form>
      )}

      <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-line/70 pt-4">
        <PdfButton kind="invoice" id={inv._id} label="Download PDF" />
        <div className="flex flex-wrap gap-2">
          {staff && inv.status !== 'void' && !mode && (
            <>
              {can(user, 'billing.void') && inv.paid === 0 && <button className="btn-sm btn-ghost text-alert" onClick={() => setMode('void')}>Void</button>}
              {can(user, 'billing.refund') && inv.paid > 0 && <button className="btn-sm btn-outline" onClick={() => setMode('refund')}>Refund</button>}
              {can(user, 'billing.discount') && inv.balance > 0 && <button className="btn-sm btn-outline" onClick={() => setMode('discount')}>Discount</button>}
              {inv.balance > 0 && <button className="btn-sm btn-primary" onClick={() => { setForm((f) => ({ ...f, amount: String(inv.balance) })); setMode('pay'); }}>Collect payment</button>}
            </>
          )}
          {user.role === 'patient' && inv.balance > 0 && inv.status !== 'void' && (
            <button className="btn-accent" onClick={payOnline} disabled={busy || config.loading}>
              {busy ? <Spinner className="size-4 text-white" /> : <CreditCard className="size-4" />}
              {config.data?.razorpay ? `Pay ${fmtMoney(inv.balance)} online` : `Pay ${fmtMoney(inv.balance)} (demo)`}
            </button>
          )}
        </div>
      </div>
      {user.role === 'patient' && inv.balance > 0 && config.data && !config.data.razorpay && (
        <p className="mt-3 text-[12.5px] text-muted">Online payment runs in demo mode because Razorpay test keys are not configured. No money moves.</p>
      )}
    </Modal>
  );
}
