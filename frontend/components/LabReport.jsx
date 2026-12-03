'use client';

import { fmtDateTime } from '@/lib/format';

export default function LabReport({ test }) {
  if (!test) return null;
  const r = test.report || {};
  return (
    <div className="space-y-4 text-[14.5px]">
      <div className="grid grid-cols-2 gap-3 rounded-[12px] bg-paper p-4 sm:grid-cols-4">
        <div><p className="text-[12.5px] text-muted">Patient</p><p className="font-semibold">{test.patientName}</p></div>
        <div><p className="text-[12.5px] text-muted">Test no.</p><p className="font-mono text-[13px]">{test.testNo}</p></div>
        <div><p className="text-[12.5px] text-muted">Ordered by</p><p>{test.doctorName}</p></div>
        <div><p className="text-[12.5px] text-muted">Reported</p><p>{fmtDateTime(r.reportedAt)}</p></div>
      </div>
      {r.values?.length > 0 && (
        <table className="w-full">
          <thead><tr className="text-left text-[12.5px] text-muted"><th className="pb-2 font-semibold">Parameter</th><th className="pb-2 font-semibold">Result</th><th className="pb-2 font-semibold">Reference range</th></tr></thead>
          <tbody>{r.values.map((v) => (
            <tr key={v.parameter} className="border-t border-line/60">
              <td className="py-2.5">{v.parameter}</td>
              <td className={`py-2.5 font-semibold tabular-nums ${v.flag ? 'text-alert' : ''}`}>{v.value} {v.unit} {v.flag && <span className="ml-1 text-[12px] uppercase">{v.flag}</span>}</td>
              <td className="py-2.5 text-muted">{v.range || '—'}</td>
            </tr>
          ))}</tbody>
        </table>
      )}
      {(r.summary || test.result) && <div><p className="text-[13px] text-muted">Impression</p><p>{r.summary || test.result}</p></div>}
      {r.technician && <p className="text-[13px] text-muted">Reported by {r.technician}</p>}
    </div>
  );
}
