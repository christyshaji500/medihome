'use client';

import clsx from 'clsx';
import { CheckCircle2, MapPin, ScanFace, XCircle } from 'lucide-react';
import { Badge, Modal, Spinner } from './ui';
import { useApi } from '@/lib/hooks';
import { fmtDateTime } from '@/lib/format';

export const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const time = (d) => (d ? new Date(d).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) : '—');
export const STATE_LABEL = { scheduled: 'Scheduled', late: 'Late', 'on-duty': 'On duty', review: 'Needs review', 'checked-in': 'On duty', completed: 'Completed', missed: 'Missed', cancelled: 'Cancelled' };

/** Small yes/no chip for geofence and face checks. */
export function Check({ ok, label, detail }) {
  if (ok == null) return <span className="inline-flex items-center gap-1 text-[12.5px] text-muted">{label}: not checked</span>;
  return (
    <span className={clsx('inline-flex items-center gap-1 text-[12.5px] font-semibold', ok ? 'text-ok' : 'text-alert')}>
      {ok ? <CheckCircle2 className="size-3.5" /> : <XCircle className="size-3.5" />} {label}{detail ? ` (${detail})` : ''}
    </span>
  );
}

function PresenceCard({ title, p, selfie, registered }) {
  if (!p?.at) return <div className="rounded-[14px] border border-dashed border-line p-4 text-[14px] text-muted">{title}: not yet</div>;
  return (
    <div className="rounded-[14px] border border-line p-4">
      <p className="font-semibold">{title} · {fmtDateTime(p.at)}</p>
      <div className="mt-3 flex gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {selfie ? <img src={selfie} alt={`${title} selfie`} className="size-28 rounded-[12px] object-cover" /> : <div className="grid size-28 place-items-center rounded-[12px] bg-paper text-muted"><ScanFace /></div>}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {registered && <img src={registered} alt="Registered face" className="size-28 rounded-[12px] object-cover opacity-80" />}
      </div>
      <div className="mt-3 flex flex-col gap-1">
        <Check ok={p.withinFence} label="At the patient's home" detail={p.distanceMeters != null ? `${p.distanceMeters} m away` : null} />
        <Check ok={p.faceMatched} label="Face matches" detail={p.faceDistance != null ? `distance ${p.faceDistance.toFixed(2)}` : null} />
        <a className="inline-flex items-center gap-1 text-[12.5px] text-scrub underline" href={`https://www.openstreetmap.org/?mlat=${p.lat}&mlon=${p.lng}#map=18/${p.lat}/${p.lng}`} target="_blank" rel="noreferrer"><MapPin className="size-3.5" /> {p.lat?.toFixed(5)}, {p.lng?.toFixed(5)} (±{Math.round(p.accuracy || 0)} m)</a>
      </div>
    </div>
  );
}

/** Coordinator's full view of one shift: selfies side by side with the registered face, location, tasks, logs. */
export function ShiftModal({ id, onClose }) {
  const { data: s, loading } = useApi(id ? `/care/shifts/${id}` : null);
  return (
    <Modal open={Boolean(id)} onClose={onClose} size="xl" title={s ? `${s.patientName} — ${s.caregiverName}` : 'Shift'} description={s ? `${fmtDateTime(s.scheduledStart)} to ${time(s.scheduledEnd)} · ${s.assignment?.address || ''}` : ''}>
      {loading && !s ? <Spinner /> : s && (
        <div className="space-y-5">
          <div className="flex flex-wrap gap-2"><Badge status={s.status}>{STATE_LABEL[s.status]}</Badge>{s.late && <Badge status="late">Late check-in</Badge>}{s.hours != null && <Badge status="routine">{s.hours} h worked</Badge>}{s.alerts?.map((a, i) => <Badge key={i} status="urgent">{a.kind}</Badge>)}</div>
          <div className="grid gap-4 md:grid-cols-2">
            <PresenceCard title="Check-in" p={s.checkIn} selfie={s.checkInSelfieUrl} registered={s.registeredPhotoUrl} />
            <PresenceCard title="Check-out" p={s.checkOut} selfie={s.checkOutSelfieUrl} />
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <p className="mb-2 font-semibold">Tasks</p>
              <ul className="space-y-1.5 text-[14px]">{s.tasks.map((t, i) => <li key={i} className="flex items-start gap-2">{t.done ? <CheckCircle2 className="mt-0.5 size-4 text-ok" /> : <span className="mt-1 size-3.5 rounded-full border-2 border-line" />}<span>{t.title}{t.doneAt && <span className="text-muted"> · {time(t.doneAt)}</span>}{t.note && <span className="block text-muted">{t.note}</span>}</span></li>)}</ul>
            </div>
            <div>
              <p className="mb-2 font-semibold">Care log</p>
              {!s.logs.length ? <p className="text-[14px] text-muted">Nothing logged.</p> : <ul className="space-y-2 text-[14px]">{s.logs.map((l) => <li key={l._id}><span className="text-muted">{time(l.at)}</span> · <LogLine l={l} /></li>)}</ul>}
              {s.incidents.length > 0 && <p className="mt-3 text-[14px] font-semibold text-alert">{s.incidents.length} incident(s) reported on this shift</p>}
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}

export function LogLine({ l }) {
  if (l.kind === 'vitals') return <span>Vitals: {[l.vitals?.bpSystolic && `BP ${l.vitals.bpSystolic}/${l.vitals.bpDiastolic}`, l.vitals?.pulse && `pulse ${l.vitals.pulse}`, l.vitals?.spo2 && `SpO₂ ${l.vitals.spo2}%`, l.vitals?.temperature && `${l.vitals.temperature}°F`, l.vitals?.sugar && `sugar ${l.vitals.sugar}`].filter(Boolean).join(', ')}{l.note ? ` — ${l.note}` : ''}</span>;
  if (l.kind === 'medication') return <span>Gave {l.medication?.name}{l.medication?.dose ? ` (${l.medication.dose})` : ''}</span>;
  return <span>{l.note}</span>;
}
