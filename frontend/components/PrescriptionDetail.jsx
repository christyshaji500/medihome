'use client';

import { Badge } from './ui';
import { fmtDate, fmtDateTime } from '@/lib/format';

export default function PrescriptionDetail({ rx }) {
  if (!rx) return null;
  return (
    <div className="space-y-4 text-[14.5px]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-muted">{fmtDateTime(rx.createdAt)} · {rx.doctorName}{rx.department ? `, ${rx.department}` : ''}</p>
        <Badge status={rx.status} />
      </div>
      <div><p className="text-[13px] text-muted">Diagnosis</p><p className="font-display text-[19px] font-semibold">{rx.diagnosis}</p></div>
      {rx.medicines.length > 0 && (
        <table className="w-full">
          <thead><tr className="text-left text-[12.5px] text-muted"><th className="pb-2 font-semibold">Medicine</th><th className="pb-2 font-semibold">Dose</th><th className="pb-2 font-semibold">When</th><th className="pb-2 text-right font-semibold">Days</th><th className="pb-2 text-right font-semibold">Qty</th></tr></thead>
          <tbody>{rx.medicines.map((m, i) => (
            <tr key={i} className="border-t border-line/60"><td className="py-2 font-semibold">{m.name}</td><td className="py-2">{m.dosage || '—'}</td><td className="py-2"><span className="font-mono text-[13px]">{m.frequency}</span> <span className="text-muted">{m.instructions}</span></td><td className="py-2 text-right tabular-nums">{m.days}</td><td className="py-2 text-right tabular-nums">{m.quantity}</td></tr>
          ))}</tbody>
        </table>
      )}
      {rx.advice && <div><p className="text-[13px] text-muted">Advice</p><p>{rx.advice}</p></div>}
      {rx.followUpDate && <p><span className="text-muted">Follow up on</span> {fmtDate(rx.followUpDate)}</p>}
      {rx.referral?.department && <div className="rounded-[12px] bg-scrub-tint p-3.5 text-scrub"><p className="font-semibold">Referred to {rx.referral.department}</p>{rx.referral.note && <p className="text-[14px]">{rx.referral.note}</p>}</div>}
    </div>
  );
}

