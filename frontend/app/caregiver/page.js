'use client';

import { useState } from 'react';
import Link from 'next/link';
import clsx from 'clsx';
import { AlertTriangle, CheckCircle2, Clock, LogIn, LogOut, MapPin, Phone, Pill, ScanFace, Stethoscope } from 'lucide-react';
import { Badge, EmptyState, Field, Modal, PageHeader, Panel, Spinner, Tabs, useSubmit, useToast } from '@/components/ui';
import SelfieCamera from '@/components/SelfieCamera';
import { STATE_LABEL, time } from '@/components/Care';
import { api } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { fmtDate } from '@/lib/format';

/** Ask the phone for a fresh, accurate GPS fix. */
function getPosition() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('This device cannot share its location.'));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: Math.round(p.coords.accuracy) }),
      (e) => reject(new Error(e.code === 1 ? 'Location permission is needed to check in. Allow location for this site and try again.' : 'Could not get your location. Move near a window or outdoors and try again.')),
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 },
    );
  });
}

/** Check-in / check-out: GPS first, then selfie → upload → face descriptor → server decides. */
function PresenceModal({ shift, kind, onClose, onDone }) {
  const toast = useToast();
  const [pos, setPos] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const locate = async () => { setErr(''); try { setPos(await getPosition()); } catch (e) { setErr(e.message); } };
  if (shift && !pos && !err) locate();

  const capture = async ({ dataBase64, contentType, descriptor }) => {
    setBusy(true);
    try {
      const file = await api('/files', { method: 'POST', body: { purpose: 'selfie', filename: `${kind}-${Date.now()}.jpg`, contentType, dataBase64, patientId: shift.patientId } });
      const res = await api(`/care/me/shifts/${shift._id}/${kind}`, { method: 'POST', full: true, body: { ...pos, selfieFileId: file._id, descriptor: descriptor || undefined } });
      toast(res.message, /review|didn't match|from the home/.test(res.message) ? 'error' : 'ok');
      onDone(res.data);
    } catch (e) {
      setErr(e.message);
    } finally { setBusy(false); }
  };

  return (
    <Modal open={Boolean(shift)} onClose={onClose} title={kind === 'check-in' ? 'Check in' : 'Check out'} description={shift ? `${shift.patientName} · ${shift.assignment?.address || ''}` : ''}>
      <div className="space-y-4">
        <div className={clsx('flex items-center gap-2 rounded-[12px] px-3 py-2.5 text-[14px]', pos ? 'bg-ok-tint text-ok' : 'bg-paper text-muted')}>
          <MapPin className="size-4 shrink-0" />
          {pos ? `Location found (±${pos.accuracy} m)` : err ? 'Location needed' : 'Finding your location…'}
          {!pos && <button className="ml-auto text-[13px] font-semibold underline" onClick={locate}>Retry</button>}
        </div>
        {err && <p className="rounded-[10px] bg-alert-tint px-3 py-2 text-[14px] text-alert" role="alert">{err}</p>}
        {pos && <SelfieCamera onCapture={capture} busy={busy} actionLabel={kind === 'check-in' ? 'Take selfie and check in' : 'Take selfie and check out'} />}
      </div>
    </Modal>
  );
}

const VITALS = [['bpSystolic', 'BP sys'], ['bpDiastolic', 'BP dia'], ['pulse', 'Pulse'], ['spo2', 'SpO₂'], ['temperature', 'Temp °F'], ['sugar', 'Sugar']];

function ActiveShift({ shift, onChange }) {
  const [run, busy] = useSubmit();
  const [tab, setTab] = useState('tasks');
  const [vitals, setVitals] = useState({});
  const [med, setMed] = useState({ name: '', dose: '' });
  const [note, setNote] = useState('');
  const [incident, setIncident] = useState(null);
  const toggle = async (i, done) => { const r = await run(() => api(`/care/me/shifts/${shift._id}/tasks/${i}`, { method: 'PATCH', body: { done } })); if (r) onChange(r); };
  const log = async (body, reset) => { if (await run(() => api(`/care/me/shifts/${shift._id}/logs`, { method: 'POST', body }), { success: body.kind === 'vitals' ? 'Vitals saved' : body.kind === 'medication' ? 'Medicine recorded' : 'Note saved' })) reset(); };
  const report = async (e) => { e.preventDefault(); if (await run(() => api(`/care/me/shifts/${shift._id}/incidents`, { method: 'POST', body: incident }), { success: 'Reported. Your coordinator has been alerted.' })) setIncident(null); };
  const done = shift.tasks.filter((t) => t.done).length;

  return (
    <Panel title={`On duty with ${shift.patientName}`} action={<span className="text-[13px] text-muted">since {time(shift.checkIn?.at)}</span>}>
      <div className="mb-4"><Tabs value={tab} onChange={setTab} options={[{ value: 'tasks', label: 'Tasks', count: `${done}/${shift.tasks.length}` }, { value: 'vitals', label: 'Vitals' }, { value: 'meds', label: 'Medicine' }, { value: 'note', label: 'Note' }]} /></div>
      {tab === 'tasks' && (
        <ul className="space-y-2">
          {shift.tasks.map((t, i) => (
            <li key={i}>
              <button disabled={busy} onClick={() => toggle(i, !t.done)} className={clsx('flex w-full items-center gap-3 rounded-[12px] border p-3.5 text-left text-[15px] transition-colors', t.done ? 'border-ok/30 bg-ok-tint' : 'border-line bg-white')}>
                {t.done ? <CheckCircle2 className="size-6 shrink-0 text-ok" /> : <span className="size-6 shrink-0 rounded-full border-2 border-line" />}
                <span className={t.done ? 'text-muted line-through' : ''}>{t.title}</span>
                {t.doneAt && <span className="ml-auto text-[12px] text-muted">{time(t.doneAt)}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      {tab === 'vitals' && (
        <form onSubmit={(e) => { e.preventDefault(); log({ kind: 'vitals', vitals: Object.fromEntries(Object.entries(vitals).filter(([, v]) => v !== '').map(([k, v]) => [k, Number(v)])), note: note || undefined }, () => { setVitals({}); setNote(''); }); }} className="space-y-3">
          <div className="grid grid-cols-3 gap-2">{VITALS.map(([k, l]) => <Field key={k} label={l} type="number" step="any" inputMode="decimal" name={k} value={vitals[k] || ''} onChange={(e) => setVitals({ ...vitals, [k]: e.target.value })} />)}</div>
          <button className="btn-accent w-full" disabled={busy || !Object.values(vitals).some(Boolean)}><Stethoscope className="size-4" /> Save vitals</button>
        </form>
      )}
      {tab === 'meds' && (
        <form onSubmit={(e) => { e.preventDefault(); log({ kind: 'medication', medication: med }, () => setMed({ name: '', dose: '' })); }} className="space-y-3">
          <Field label="Medicine given" name="medName" value={med.name} onChange={(e) => setMed({ ...med, name: e.target.value })} required placeholder="Metformin 500" />
          <Field label="Dose" name="dose" value={med.dose} onChange={(e) => setMed({ ...med, dose: e.target.value })} placeholder="1 tablet after food" />
          <button className="btn-accent w-full" disabled={busy}><Pill className="size-4" /> Record medicine</button>
        </form>
      )}
      {tab === 'note' && (
        <form onSubmit={(e) => { e.preventDefault(); log({ kind: 'note', note }, () => setNote('')); }} className="space-y-3">
          <Field as="textarea" label="Note for the family and coordinator" name="careNote" value={note} onChange={(e) => setNote(e.target.value)} required placeholder="Ate well, walked for 15 minutes, slept after lunch." />
          <button className="btn-accent w-full" disabled={busy}>Save note</button>
        </form>
      )}
      <button className="btn-outline mt-5 w-full border-alert/40 text-alert" onClick={() => setIncident({ severity: 'medium', type: 'fall', description: '' })}><AlertTriangle className="size-4" /> Report an incident</button>
      <Modal open={Boolean(incident)} onClose={() => setIncident(null)} title="Report an incident" description="For emergencies call 108 first.">
        {incident && (
          <form onSubmit={report} className="grid gap-3 sm:grid-cols-2">
            <Field as="select" label="What happened" name="type" value={incident.type} onChange={(e) => setIncident({ ...incident, type: e.target.value })}>{['fall', 'medical', 'medication', 'behaviour', 'property', 'other'].map((t) => <option key={t} value={t}>{t[0].toUpperCase() + t.slice(1)}</option>)}</Field>
            <Field as="select" label="How serious" name="severity" value={incident.severity} onChange={(e) => setIncident({ ...incident, severity: e.target.value })}>{['low', 'medium', 'high', 'critical'].map((t) => <option key={t} value={t}>{t[0].toUpperCase() + t.slice(1)}</option>)}</Field>
            <Field as="textarea" label="Details" name="description" value={incident.description} onChange={(e) => setIncident({ ...incident, description: e.target.value })} required minLength={5} className="sm:col-span-2" />
            <button className="btn-danger sm:col-span-2" disabled={busy}>Send report</button>
          </form>
        )}
      </Modal>
    </Panel>
  );
}

export default function CaregiverHome() {
  const me = useApi('/care/me');
  const { data, loading, reload, setData } = useApi('/care/me/shifts');
  const [presence, setPresence] = useState(null); // { shift, kind }
  if (loading && !data) return <Spinner />;
  const shifts = data || [];
  const active = shifts.find((s) => s.status === 'checked-in');
  const upcoming = shifts.filter((s) => s.status === 'scheduled' && new Date(s.scheduledEnd) > new Date());
  const past = shifts.filter((s) => ['completed', 'missed'].includes(s.status)).reverse();
  const canCheckIn = (s) => Date.now() >= new Date(s.scheduledStart).getTime() - 3600000;
  const replace = (s) => setData((x) => x.map((y) => (y._id === s._id ? { ...y, ...s } : y)));

  return (
    <div className="mx-auto max-w-[640px]">
      <PageHeader title="My shifts" description="Check in with a selfie when you reach the patient's home. Your location is only read at check-in and check-out." />
      {me.data && !me.data.faceRegistered && (
        <Link href="/caregiver/profile" className="mb-5 flex items-center gap-3 rounded-[14px] border border-amber/40 bg-amber-tint p-4 text-amber">
          <ScanFace className="size-6 shrink-0" />
          <span className="text-[14.5px]"><b>Register your face first.</b> It takes 10 seconds and is needed to confirm your check-ins.</span>
        </Link>
      )}
      {active && <ActiveShift shift={active} onChange={replace} />}
      {active && <button className="btn mt-3 w-full bg-ink py-3 text-white" onClick={() => setPresence({ shift: active, kind: 'check-out' })}><LogOut className="size-5" /> Check out</button>}

      <h2 className="mb-3 mt-8 font-display text-[19px] font-semibold">Coming up</h2>
      {!upcoming.length ? <EmptyState icon={Clock} title="No upcoming shifts this week" /> : (
        <ul className="space-y-3">
          {upcoming.map((s) => (
            <li key={s._id} className="panel p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[13px] font-semibold text-band-caregiver">{fmtDate(s.scheduledStart, { weekday: 'short', day: 'numeric', month: 'short' })} · {time(s.scheduledStart)}–{time(s.scheduledEnd)}</p>
                  <p className="font-display text-[18px] font-semibold">{s.patientName}</p>
                  <p className="text-[13.5px] text-muted">{s.assignment?.address}</p>
                  {s.assignment?.notes && <p className="mt-1 text-[13px]">{s.assignment.notes}</p>}
                </div>
                {s.late && <Badge status="late">Late</Badge>}
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <a className="btn-sm btn-outline" target="_blank" rel="noreferrer" href={`https://www.google.com/maps/dir/?api=1&destination=${s.assignment?.location?.lat},${s.assignment?.location?.lng}`}><MapPin className="size-4" /> Directions</a>
                {s.assignment?.familyContact && <a className="btn-sm btn-outline" href={`tel:${s.assignment.familyContact.replace(/[^\d+]/g, '')}`}><Phone className="size-4" /> Family</a>}
                <button className="btn-sm ml-auto bg-band-caregiver text-white disabled:opacity-40" disabled={Boolean(active) || !canCheckIn(s)} onClick={() => setPresence({ shift: s, kind: 'check-in' })} title={canCheckIn(s) ? '' : 'Opens 1 hour before the shift'}><LogIn className="size-4" /> Check in</button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {past.length > 0 && (
        <>
          <h2 className="mb-3 mt-8 font-display text-[19px] font-semibold">Recent</h2>
          <ul className="panel divide-y divide-line/70">
            {past.map((s) => <li key={s._id} className="flex items-center justify-between px-4 py-3 text-[14px]"><span>{fmtDate(s.scheduledStart)} · {s.patientName}</span><span className="flex items-center gap-2">{s.hours != null && <span className="text-muted">{s.hours} h</span>}<Badge status={s.status}>{STATE_LABEL[s.status]}</Badge></span></li>)}
          </ul>
        </>
      )}
      <PresenceModal shift={presence?.shift} kind={presence?.kind} onClose={() => setPresence(null)} onDone={(s) => { setPresence(null); replace(s); reload(); }} />
    </div>
  );
}
