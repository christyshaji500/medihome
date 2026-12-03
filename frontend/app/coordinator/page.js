'use client';

import { useState } from 'react';
import clsx from 'clsx';
import { AlertTriangle, Clock, HeartHandshake, UserCheck } from 'lucide-react';
import { EmptyState, PageHeader, Spinner, Stat } from '@/components/ui';
import { Check, ShiftModal, STATE_LABEL, time } from '@/components/Care';
import { useApi } from '@/lib/hooks';
import { useLiveRefresh } from '@/lib/realtime';

const COLS = [
  { key: 'scheduled', title: 'Starting later', tone: 'border-line' },
  { key: 'late', title: 'Late — not checked in', tone: 'border-amber' },
  { key: 'review', title: 'On duty — needs review', tone: 'border-alert' },
  { key: 'on-duty', title: 'On duty', tone: 'border-scrub' },
  { key: 'completed', title: 'Completed', tone: 'border-ok' },
  { key: 'missed', title: 'Missed', tone: 'border-alert' },
];

export default function LiveBoard() {
  const { data, reload } = useApi('/care/board/today');
  const [open, setOpen] = useState(null);
  useLiveRefresh('care', reload);
  if (!data) return <Spinner />;
  const c = data.counts;
  return (
    <>
      <PageHeader title="Home-care live board" description="Today's shifts update as caregivers check in with a selfie and their location. Late and missed shifts raise an alert automatically." />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="On duty now" value={(c['on-duty'] || 0) + (c.review || 0)} icon={UserCheck} tone="scrub" />
        <Stat label="Late" value={c.late || 0} icon={Clock} tone={c.late ? 'amber' : 'ink'} />
        <Stat label="Open incidents" value={data.openIncidents} icon={AlertTriangle} tone={data.openIncidents ? 'alert' : 'ink'} />
        <Stat label="Active home-care patients" value={data.activeAssignments} icon={HeartHandshake} />
      </div>
      {!data.shifts.length ? <EmptyState icon={HeartHandshake} title="No shifts today">Create an assignment to schedule caregivers.</EmptyState> : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {COLS.filter((col) => c[col.key] || ['scheduled', 'on-duty', 'late'].includes(col.key)).map((col) => (
            <section key={col.key} className={clsx('panel border-t-4 p-4', col.tone)}>
              <h2 className="mb-3 flex justify-between font-display text-[16px] font-semibold">{col.title}<span className="tabular-nums text-muted">{c[col.key] || 0}</span></h2>
              <ul className="space-y-2">
                {data.shifts.filter((s) => s.state === col.key).map((s) => (
                  <li key={s._id}>
                    <button onClick={() => setOpen(s._id)} className="w-full rounded-[12px] border border-line bg-white p-3 text-left transition-colors hover:border-ink/30">
                      <p className="font-semibold">{s.patientName}</p>
                      <p className="text-[13px] text-muted">{s.caregiverName} · {time(s.scheduledStart)}–{time(s.scheduledEnd)}</p>
                      {s.checkIn?.at && <div className="mt-1.5 flex flex-wrap gap-x-3"><span className="text-[12.5px] text-muted">In {time(s.checkIn.at)}</span><Check ok={s.checkIn.withinFence} label="Location" /><Check ok={s.checkIn.faceMatched} label="Face" /></div>}
                      {s.status === 'checked-in' && <p className="mt-1 text-[12.5px] text-muted">{s.tasks.filter((t) => t.done).length}/{s.tasks.length} tasks done</p>}
                    </button>
                  </li>
                ))}
                {!data.shifts.some((s) => s.state === col.key) && <li className="py-3 text-center text-[13px] text-muted">None</li>}
              </ul>
            </section>
          ))}
        </div>
      )}
      <ShiftModal id={open} onClose={() => setOpen(null)} />
      <p className="sr-only">{Object.entries(c).map(([k, v]) => `${STATE_LABEL[k]} ${v}`).join(', ')}</p>
    </>
  );
}
