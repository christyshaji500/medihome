'use client';

import { useMemo, useState } from 'react';
import { ClipboardPlus, Trash2, Plus } from 'lucide-react';
import { PageHeader, Panel, Badge, Tabs, Modal, Field, EmptyState, ErrorNote, Spinner, useSubmit } from '@/components/ui';
import PrescriptionDetail from '@/components/PrescriptionDetail';
import BillView from '@/components/BillView';
import { useAuth } from '@/lib/auth';
import { can } from '@/lib/roles';
import PdfButton from '@/components/PdfButton';
import { useApi } from '@/lib/hooks';
import { api } from '@/lib/api';
import { fmtDateTime, fmtMoney } from '@/lib/format';

const GST = 0.05;

export default function PharmacyQueue() {
  const [status, setStatus] = useState('pending');
  const { data, loading, error, reload } = useApi('/pharmacy/getPrecription', { status: status || undefined });
  const meds = useApi('/pharmacy/getMedicines');
  const [selected, setSelected] = useState(null);
  const [items, setItems] = useState([]);
  const [discount, setDiscount] = useState(0);
  const { user } = useAuth();
  const [paymentMode, setPaymentMode] = useState('cash');
  const [bill, setBill] = useState(null);
  const [run, busy] = useSubmit();

  const byName = useMemo(() => Object.fromEntries((meds.data || []).map((m) => [m.name.toLowerCase(), m])), [meds.data]);
  const byId = useMemo(() => Object.fromEntries((meds.data || []).map((m) => [m._id, m])), [meds.data]);

  const open = (rx) => {
    setSelected(rx);
    setDiscount(0);
    setPaymentMode('cash');
    setItems(rx.medicines.map((m) => {
      const med = byId[m.medicineId] || byName[m.name.toLowerCase()];
      return { prescribed: m.name, medicineId: med?._id || '', quantity: m.quantity || 1 };
    }));
  };

  const lines = items.map((i) => ({ ...i, med: byId[i.medicineId] })).map((i) => ({ ...i, total: i.med ? i.med.unitPrice * Number(i.quantity || 0) : 0 }));
  const subtotal = lines.reduce((s, l) => s + l.total, 0);
  const tax = (subtotal - Math.min(discount, subtotal)) * GST;
  const total = subtotal - Math.min(discount, subtotal) + tax;
  const short = lines.some((l) => l.med && l.med.stock < Number(l.quantity));

  const generate = async () => {
    const result = await run(() => api('/pharmacy/generateBill', {
      method: 'POST',
      body: {
        prescriptionId: selected._id, patientId: selected.patientId, patientName: selected.patientName, patientNo: selected.patientNo, doctorName: selected.doctorName,
        items: lines.filter((l) => l.medicineId).map((l) => ({ medicineId: l.medicineId, quantity: Number(l.quantity) })),
        discount: Number(discount) || 0, paymentMode,
      },
    }), { success: (b) => `Bill ${b.billNo} generated` });
    if (result) { setSelected(null); setBill(result); reload(); meds.reload(); }
  };

  return (
    <>
      <PageHeader title="Prescriptions" description="Doctors’ prescriptions arrive here. Check stock, dispense and bill in one step." />
      <div className="mb-4"><Tabs value={status} onChange={setStatus} options={[{ value: 'pending', label: 'To dispense' }, { value: 'dispensed', label: 'Dispensed' }, { value: '', label: 'All' }]} /></div>
      <ErrorNote error={error} onRetry={reload} />
      {loading && !data ? <Spinner /> : !data?.length ? (
        <Panel><EmptyState icon={ClipboardPlus} title={status === 'pending' ? 'Nothing to dispense' : 'No prescriptions here'}>New prescriptions appear the moment a doctor saves them.</EmptyState></Panel>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {data.map((rx) => (
            <article key={rx._id} className="panel flex flex-col p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-display text-[18px] font-semibold">{rx.patientName}</p>
                  <p className="text-[13px] text-muted"><span className="font-mono">{rx.patientNo}</span> · {rx.doctorName}</p>
                </div>
                <Badge status={rx.status} />
              </div>
              <ul className="mt-4 flex-1 space-y-1.5 border-t border-line/70 pt-3 text-[14px]">
                {rx.medicines.map((m, i) => (
                  <li key={i} className="flex justify-between gap-3"><span>{m.name} <span className="font-mono text-[12px] text-muted">{m.frequency}</span></span><span className="tabular-nums text-muted">× {m.quantity}</span></li>
                ))}
                {!rx.medicines.length && <li className="text-muted">Referral only, no medicines</li>}
              </ul>
              <div className="mt-4 flex items-center justify-between gap-2">
                <span className="text-[12.5px] text-muted">{fmtDateTime(rx.createdAt)}</span>
                {rx.status === 'pending' && rx.medicines.length > 0
                  ? <button className="btn-sm btn btn-primary bg-band-pharmacy hover:bg-band-pharmacy/90" onClick={() => open(rx)}>Dispense and bill</button>
                  : <button className="btn-sm btn-outline" onClick={() => setSelected({ ...rx, viewOnly: true })}>View</button>}
              </div>
            </article>
          ))}
        </div>
      )}

      <Modal
        open={!!selected && !selected.viewOnly}
        onClose={() => setSelected(null)}
        size="lg"
        title={`Dispense for ${selected?.patientName || ''}`}
        description={selected ? `${selected.diagnosis} · ${selected.doctorName}` : ''}
        footer={selected && !selected.viewOnly && <>
          <span className="mr-auto self-center font-display text-[20px] font-semibold tabular-nums">{fmtMoney(total)}</span>
          <button className="btn-ghost" onClick={() => setSelected(null)}>Cancel</button>
          <button className="btn btn-primary bg-band-pharmacy hover:bg-band-pharmacy/90" onClick={generate} disabled={busy || short || !lines.some((l) => l.medicineId)}>Generate bill</button>
        </>}
      >
        <div className="space-y-2.5">
          {lines.map((l, i) => (
            <div key={i} className="grid items-center gap-2 rounded-[12px] border border-line p-3 sm:grid-cols-[1.6fr_0.6fr_0.8fr_auto]">
              <div>
                {l.prescribed && <p className="mb-1 text-[12.5px] text-muted">Prescribed: {l.prescribed}</p>}
                <select className="field" value={l.medicineId} onChange={(e) => setItems((s) => s.map((x, j) => (j === i ? { ...x, medicineId: e.target.value } : x)))} aria-label="Medicine to dispense">
                  <option value="">Not in stock / skip</option>
                  {meds.data?.map((m) => <option key={m._id} value={m._id}>{m.name} ({m.stock} left)</option>)}
                </select>
              </div>
              <input className="field" type="number" min="1" value={l.quantity} onChange={(e) => setItems((s) => s.map((x, j) => (j === i ? { ...x, quantity: e.target.value } : x)))} aria-label="Quantity" />
              <div className="text-right">
                <p className="font-semibold tabular-nums">{fmtMoney(l.total)}</p>
                {l.med && l.med.stock < Number(l.quantity) && <p className="text-[12.5px] text-alert">Only {l.med.stock} left</p>}
              </div>
              <button className="btn-ghost px-2 text-muted" onClick={() => setItems((s) => s.filter((_, j) => j !== i))} aria-label="Remove line"><Trash2 className="size-4" /></button>
            </div>
          ))}
          <button className="btn-sm btn-outline" onClick={() => setItems((s) => [...s, { prescribed: '', medicineId: '', quantity: 1 }])}><Plus className="size-4" /> Add item</button>
        </div>
        <div className="mt-5 grid gap-4 border-t border-line/70 pt-5 sm:grid-cols-[1fr_1fr_1.2fr]">
          <Field label="Discount (₹)" type="number" min="0" name="discount" value={discount} onChange={(e) => setDiscount(Number(e.target.value))} disabled={!can(user, 'pharmacy.discount')} hint={can(user, 'pharmacy.discount') ? undefined : 'Needs the discount permission'} />
          <Field as="select" label="Payment" name="paymentMode" value={paymentMode} onChange={(e) => setPaymentMode(e.target.value)}>
            <option value="cash">Cash</option><option value="upi">UPI</option><option value="card">Card</option><option value="insurance">Insurance</option>
          </Field>
          <dl className="space-y-1 self-end text-[14px]">
            <div className="flex justify-between"><dt className="text-muted">Subtotal</dt><dd className="tabular-nums">{fmtMoney(subtotal)}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">GST 5%</dt><dd className="tabular-nums">{fmtMoney(tax)}</dd></div>
          </dl>
        </div>
      </Modal>

      <Modal open={!!selected?.viewOnly} onClose={() => setSelected(null)} size="lg" title={selected?.patientName || ''}><PrescriptionDetail rx={selected} /></Modal>
      <Modal open={!!bill} onClose={() => setBill(null)} title="Bill generated"><BillView bill={bill} />{bill && <div className="mt-4 flex justify-end"><PdfButton kind="pharmacy-bill" id={bill._id} label="Print bill (PDF)" /></div>}</Modal>
    </>
  );
}
