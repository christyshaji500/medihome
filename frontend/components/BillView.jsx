'use client';

import { Printer } from 'lucide-react';
import { fmtDateTime, fmtMoney } from '@/lib/format';
import Logo from './Logo';

/** Printable invoice. */
export default function BillView({ bill }) {
  if (!bill) return null;
  return (
    <div>
      <div id="printable-bill" className="rounded-[14px] border border-line p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <Logo />
            <p className="mt-2 text-[13px] text-muted">Pharmacy, ground floor</p>
          </div>
          <div className="text-right">
            <p className="font-mono text-[14px] font-semibold">{bill.billNo}</p>
            <p className="text-[13px] text-muted">{fmtDateTime(bill.createdAt)}</p>
          </div>
        </div>
        <div className="mt-5 grid grid-cols-2 gap-3 border-y border-line py-4 text-[14px]">
          <div><p className="text-muted">Patient</p><p className="font-semibold">{bill.patientName}</p>{bill.patientNo && <p className="font-mono text-[12.5px] text-muted">{bill.patientNo}</p>}</div>
          <div className="text-right"><p className="text-muted">Prescribed by</p><p className="font-semibold">{bill.doctorName || 'Walk-in'}</p></div>
        </div>
        <table className="mt-4 w-full text-[14px]">
          <thead><tr className="text-left text-[12.5px] text-muted"><th className="pb-2 font-semibold">Item</th><th className="pb-2 text-right font-semibold">Qty</th><th className="pb-2 text-right font-semibold">Rate</th><th className="pb-2 text-right font-semibold">Amount</th></tr></thead>
          <tbody>
            {bill.items.map((i) => (
              <tr key={i.medicineId} className="border-t border-line/60">
                <td className="py-2">{i.name}</td><td className="py-2 text-right tabular-nums">{i.quantity}</td>
                <td className="py-2 text-right tabular-nums">{fmtMoney(i.unitPrice)}</td><td className="py-2 text-right tabular-nums">{fmtMoney(i.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <dl className="ml-auto mt-4 w-full max-w-[260px] space-y-1.5 text-[14px]">
          <div className="flex justify-between"><dt className="text-muted">Subtotal</dt><dd className="tabular-nums">{fmtMoney(bill.subtotal)}</dd></div>
          {bill.discount > 0 && <div className="flex justify-between"><dt className="text-muted">Discount</dt><dd className="tabular-nums">−{fmtMoney(bill.discount)}</dd></div>}
          <div className="flex justify-between"><dt className="text-muted">GST</dt><dd className="tabular-nums">{fmtMoney(bill.tax)}</dd></div>
          <div className="flex justify-between border-t border-line pt-2 font-display text-[18px] font-semibold"><dt>Total</dt><dd className="tabular-nums">{fmtMoney(bill.total)}</dd></div>
          <div className="flex justify-between text-[12.5px] text-muted"><dt>Paid by</dt><dd className="uppercase">{bill.paymentMode}</dd></div>
        </dl>
      </div>
      <button className="btn-outline mt-4" onClick={() => window.print()}><Printer className="size-4" /> Print bill</button>
      <style>{`@media print { body * { visibility: hidden; } #printable-bill, #printable-bill * { visibility: visible; } #printable-bill { position: fixed; inset: 0; border: 0; } }`}</style>
    </div>
  );
}
