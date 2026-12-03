'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { CalendarClock, Megaphone, CheckCheck, UserX, Video } from 'lucide-react';
import { PageHeader, Panel, Badge, EmptyState, ErrorNote, Spinner, useSubmit } from '@/components/ui';
import ConsultModal from '@/components/ConsultModal';
import { useApi } from '@/lib/hooks';
import { api } from '@/lib/api';
import { fmtDate, greeting, todayISO } from '@/lib/format';
import { useAuth } from '@/lib/auth';
import { useLiveRefresh } from '@/lib/realtime';

const pad = (n) => String(n ?? 0).padStart(3, '0');

export default function DoctorQueue() {
  const { user } = useAuth();
  const [date, setDate] = useState(todayISO());
  const { data, loading, error, reload } = useApi('/doctor/getAppointments', { date });
  const [consult, setConsult] = useState(null);
  const [run] = useSubmit();
  useLiveRefresh('appointments', reload);

  const list = useMemo(() => (data || []).filter((a) => a.status !== 'cancelled').sort((a, b) => a.tokenNo - b.tokenNo), [data]);
  const current = list.find((a) => a.status === 'in-consultation');
  const waiting = list.filter((a) => ['scheduled', 'checked-in'].includes(a.status));
  const done = list.filter((a) => ['completed', 'no-show'].includes(a.status));

  const setStatus = (a, status, msg) => run(() => api(`/doctor/updateStatus/${a._id}`, { method: 'POST', body: { status } }), { success: msg }).then(reload);
  const callNext = (a) => setStatus(a, 'in-consultation', `Token ${pad(a.tokenNo)} called in`).then(() => setConsult(a));

  return (
    <>
      <PageHeader
        title={`${greeting()}, ${user.name}`}
        description={date === todayISO() ? `${waiting.length} waiting, ${done.length} seen today.` : `Queue for ${fmtDate(date)}`}
        actions={<input type="date" className="field w-auto" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Queue date" />}
      />
      <ErrorNote error={error} onRetry={reload} />

      <div className="grid gap-6 lg:grid-cols-[380px_1fr]">
        <div className="space-y-6">
          <section className="rounded-panel bg-ink p-6 text-white shadow-lift">
            <p className="text-[13.5px] text-white/60">In consultation</p>
            {current ? (
              <>
                <p className="led-glow mt-2 font-mono text-[64px] font-semibold leading-none text-led tabular-nums">{pad(current.tokenNo)}</p>
                <p className="mt-4 font-display text-[22px] font-semibold">{current.patientName}</p>
                <p className="text-[14px] text-white/60">{current.reason || 'No reason noted'}</p>
                <div className="mt-6 flex flex-wrap gap-2">
                  <button className="btn bg-white text-ink hover:bg-white/90" onClick={() => setConsult(current)}>Open consult</button>
                  <button className="btn bg-white/10 text-white hover:bg-white/15" onClick={() => setStatus(current, 'completed', 'Consultation completed')}><CheckCheck className="size-4" /> Complete</button>
                </div>
              </>
            ) : (
              <>
                <p className="mt-2 font-mono text-[64px] font-semibold leading-none text-white/20">---</p>
                <p className="mt-4 text-[15px] text-white/70">{waiting.length ? 'Call the next token when you’re ready.' : 'No one waiting right now.'}</p>
                {waiting[0] && <button className="btn mt-5 bg-led text-ink hover:brightness-95" onClick={() => callNext(waiting[0])}><Megaphone className="size-4" /> Call token {pad(waiting[0].tokenNo)}</button>}
              </>
            )}
          </section>
          <Panel title="Seen" padded={false}>
            {!done.length ? <p className="px-5 py-4 text-[14px] text-muted">Completed consultations appear here.</p> : (
              <ul className="divide-y divide-line/70">
                {done.map((a) => (
                  <li key={a._id} className="flex items-center justify-between px-5 py-3 text-[14.5px]">
                    <span><span className="mr-3 font-mono text-muted">{pad(a.tokenNo)}</span>{a.patientName}</span>
                    <Badge status={a.status} />
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>

        <Panel title="Waiting" padded={false}>
          {loading && !data ? <div className="p-6"><Spinner /></div> : !waiting.length ? (
            <EmptyState icon={CalendarClock} title="The queue is clear">Reception adds patients here as they book with you.</EmptyState>
          ) : (
            <ul className="divide-y divide-line/70">
              {waiting.map((a, i) => (
                <li key={a._id} className="flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-4">
                  <span className={`font-mono text-[26px] font-semibold tabular-nums ${i === 0 ? 'text-ink' : 'text-muted/60'}`}>{pad(a.tokenNo)}</span>
                  <div className="min-w-[180px] flex-1">
                    <p className="font-semibold">{a.patientName} <span className="font-mono text-[12.5px] font-normal text-muted">{a.patientNo}</span>{a.type === 'video' && <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-[#E6EEF8] px-2 py-0.5 text-[12px] font-semibold text-[#2563A8]"><Video className="size-3" /> Video</span>}</p>
                    <p className="truncate text-[14px] text-muted">{a.slot && `${a.slot} · `}{a.reason || 'No reason noted'}</p>
                  </div>
                  <div className="flex w-full items-center justify-end gap-2 sm:w-auto">
                    <Badge status={a.status} />
                    <button className="btn-sm btn-ghost text-muted" onClick={() => setStatus(a, 'no-show', 'Marked as no-show')} title="Mark as no-show"><UserX className="size-4" /><span className="sr-only">No-show</span></button>
                    <button className="btn-sm btn-outline" onClick={() => setConsult(a)}>View</button>
                    {a.type === 'video' && <Link href={`/video/${a._id}`} className="btn-sm btn-outline" onClick={() => !current && setStatus(a, 'in-consultation', 'Video consultation started')}><Video className="size-4" /> Join</Link>}
                    {!current && a.type !== 'video' && <button className="btn-sm btn-primary" onClick={() => callNext(a)}>Call in</button>}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <ConsultModal open={!!consult} patientId={consult?.patientId} appointment={consult} onClose={() => setConsult(null)} onSaved={reload} />
    </>
  );
}
