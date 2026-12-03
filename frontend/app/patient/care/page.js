'use client';

import { useState } from 'react';
import { CheckCircle2, HeartHandshake, Phone, Star } from 'lucide-react';
import { Badge, EmptyState, PageHeader, Panel, Spinner, useSubmit } from '@/components/ui';
import VitalsChart from '@/components/VitalsChart';
import { LogLine, STATE_LABEL, time } from '@/components/Care';
import { api } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { useI18n } from '@/lib/i18n';
import { useLiveRefresh } from '@/lib/realtime';
import { fmtDate } from '@/lib/format';

function Rate({ assignment, onDone }) {
  const [stars, setStars] = useState(assignment.myRating?.stars || 0);
  const [comment, setComment] = useState(assignment.myRating?.comment || '');
  const [run, busy] = useSubmit();
  return (
    <div className="mt-4 rounded-[12px] bg-paper p-3">
      <div className="flex items-center gap-1" role="radiogroup" aria-label="Rating">
        {[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" role="radio" aria-checked={stars === n} onClick={() => setStars(n)} aria-label={`${n} star`}><Star className={`size-6 ${n <= stars ? 'fill-amber text-amber' : 'text-line'}`} /></button>)}
      </div>
      <textarea className="field mt-2" rows={2} placeholder="Anything to tell the coordinator?" value={comment} onChange={(e) => setComment(e.target.value)} />
      <button className="btn-sm btn-primary mt-2" disabled={!stars || busy} onClick={() => run(() => api('/care/family/ratings', { method: 'POST', body: { assignmentId: assignment._id, stars, comment } }), { success: 'Thanks for your feedback' }).then(onDone)}>Save rating</button>
    </div>
  );
}

export default function FamilyCare() {
  const { t } = useI18n();
  const { data, loading, reload } = useApi('/care/family/overview');
  useLiveRefresh('care', reload);
  if (loading && !data) return <Spinner />;
  if (!data?.assignments?.length) {
    return (
      <>
        <PageHeader title={t('care.title')} />
        <EmptyState icon={HeartHandshake} title="No home care booked">Ask the hospital for a home nurse or attendant. Once a caregiver is assigned, you can follow every visit here — arrival time with a photo, tasks done, vitals and medicines.</EmptyState>
      </>
    );
  }
  const today = data.today;
  const vitals = data.logs.filter((l) => l.kind === 'vitals').map((l) => ({ at: l.at, ...l.vitals }));
  return (
    <>
      <PageHeader title={t('care.title')} description="Live updates from your caregiver's visits. You get a notification when they arrive and leave." />
      <div className="grid gap-6 lg:grid-cols-[1fr_1.3fr]">
        <div className="space-y-6">
          <Panel title="Today">
            {!today ? <p className="text-[14px] text-muted">No visit scheduled today.</p> : (
              <div className="flex gap-4">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {today.checkInSelfieUrl && <img src={today.checkInSelfieUrl} alt="Caregiver arrival selfie" className="size-24 rounded-[14px] object-cover" />}
                <div>
                  <p className="font-display text-[18px] font-semibold">{today.caregiverName} {today.checkIn?.at ? t('care.arrived') : ''}</p>
                  <p className="text-[14px] text-muted">{today.checkIn?.at ? `at ${time(today.checkIn.at)}` : `${t('care.notYet')} · shift ${time(today.scheduledStart)}–${time(today.scheduledEnd)}`}</p>
                  {today.checkIn?.at && <p className="mt-1 flex items-center gap-1.5 text-[13.5px]">{today.checkIn.withinFence ? <><CheckCircle2 className="size-4 text-ok" /> Checked in at your home</> : <span className="text-amber">Check-in location is being verified</span>}</p>}
                  {today.tasks?.length > 0 && <p className="mt-1 text-[13.5px]">{today.tasks.filter((x) => x.done).length} of {today.tasks.length} tasks done</p>}
                  <Badge status={today.status}>{STATE_LABEL[today.status]}</Badge>
                </div>
              </div>
            )}
          </Panel>
          {data.assignments.map((a) => (
            <Panel key={a._id} title="Your caregiver">
              <div className="flex items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {a.caregiver?.photoUrl && <img src={a.caregiver.photoUrl} alt="" className="size-14 rounded-full object-cover" />}
                <div>
                  <p className="font-semibold">{a.caregiver?.name}</p>
                  <p className="text-[13.5px] text-muted">{a.caregiver?.qualification} · {a.caregiver?.languages?.join(', ')}</p>
                  <p className="text-[13.5px] text-muted">{a.packageName} · {a.schedule.start}–{a.schedule.end}</p>
                </div>
                {a.caregiver?.phone && <a href={`tel:${a.caregiver.phone}`} className="btn-sm btn-outline ml-auto"><Phone className="size-4" /> Call</a>}
              </div>
              <p className="mt-4 text-[13px] font-semibold">{t('care.rate')}</p>
              <Rate assignment={a} onDone={reload} />
            </Panel>
          ))}
        </div>
        <div className="space-y-6">
          <Panel title={t('care.vitals')}><VitalsChart data={vitals} /></Panel>
          <Panel title="Care log" padded={false}>
            {!data.logs.length ? <p className="px-5 py-4 text-[14px] text-muted">Nothing logged this week.</p> : (
              <ul className="max-h-[420px] divide-y divide-line/70 overflow-y-auto">{data.logs.map((l) => <li key={l._id} className="px-5 py-3 text-[14px]"><span className="text-muted">{fmtDate(l.at, { day: 'numeric', month: 'short' })} {time(l.at)} · {l.caregiverName}</span><p><LogLine l={l} /></p></li>)}</ul>
            )}
          </Panel>
          <Panel title="Visits this week" padded={false}>
            <ul className="divide-y divide-line/70">{data.shifts.map((s) => <li key={s._id} className="flex items-center justify-between gap-2 px-5 py-3 text-[14px]"><span>{fmtDate(s.scheduledStart, { weekday: 'short', day: 'numeric', month: 'short' })} · {s.checkInAt ? `${time(s.checkInAt)}–${time(s.checkOutAt)}` : `${time(s.scheduledStart)}–${time(s.scheduledEnd)}`}</span><span className="flex items-center gap-2">{s.hours != null && <span className="text-muted">{s.hours} h</span>}<Badge status={s.status}>{STATE_LABEL[s.status]}</Badge></span></li>)}</ul>
          </Panel>
          {data.incidents.length > 0 && (
            <Panel title="Incidents">
              <ul className="space-y-2 text-[14px]">{data.incidents.map((i) => <li key={i._id}><Badge status={i.severity}>{i.severity}</Badge> <span className="capitalize">{i.type}</span> · {fmtDate(i.createdAt)} — {i.description} <span className="text-muted">({i.status})</span></li>)}</ul>
            </Panel>
          )}
        </div>
      </div>
    </>
  );
}
