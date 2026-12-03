'use client';

import { useState } from 'react';
import { Crosshair, MapPin, Plus, Search, Trash2 } from 'lucide-react';
import { Badge, DataTable, EmptyState, Field, Modal, PageHeader, Tabs, useSubmit } from '@/components/ui';
import PatientPicker from '@/components/PatientPicker';
import { DAYS } from '@/components/Care';
import { api } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { fmtDate, fmtMoney, todayISO } from '@/lib/format';

const DEFAULT_TASKS = ['Morning medicines', 'Check BP and sugar', 'Help with bath and hygiene', 'Lunch and fluids', 'Evening walk / physiotherapy exercises'];

function NewAssignment({ open, onClose, onDone }) {
  const caregivers = useApi(open ? '/care/caregivers' : null, { status: 'active' });
  const packages = useApi(open ? '/care/packages' : null);
  const [patient, setPatient] = useState(null);
  const [f, setF] = useState({ caregiverId: '', packageId: '', address: '', lat: '', lng: '', radiusMeters: 150, startDate: todayISO(), endDate: '', days: [0, 1, 2, 3, 4, 5, 6], start: '08:00', end: '20:00', familyContact: '', notes: '' });
  const [tasks, setTasks] = useState(DEFAULT_TASKS);
  const [geo, setGeo] = useState('');
  const [run, busy] = useSubmit();
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const locate = () => navigator.geolocation?.getCurrentPosition((p) => setF((x) => ({ ...x, lat: p.coords.latitude.toFixed(6), lng: p.coords.longitude.toFixed(6) })), () => setGeo('Location permission was denied.'));
  const geocode = async () => {
    setGeo('Searching…');
    try {
      // Free OpenStreetMap geocoder — fine for occasional look-ups. Coordinates can always be typed in.
      const r = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=in&q=${encodeURIComponent(f.address)}`, { headers: { 'Accept-Language': 'en' } });
      const [hit] = await r.json();
      if (!hit) return setGeo('Address not found — try a nearby landmark, or paste coordinates from Google Maps.');
      setF((x) => ({ ...x, lat: Number(hit.lat).toFixed(6), lng: Number(hit.lon).toFixed(6) }));
      setGeo(`Found: ${hit.display_name}`);
    } catch { setGeo('Could not reach the map service. Enter the coordinates by hand.'); }
  };
  const submit = async (e) => {
    e.preventDefault();
    const body = {
      patientId: patient?._id, caregiverId: f.caregiverId, packageId: f.packageId, address: f.address,
      location: { lat: Number(f.lat), lng: Number(f.lng) }, radiusMeters: Number(f.radiusMeters), startDate: f.startDate, endDate: f.endDate || undefined,
      schedule: { days: f.days, start: f.start, end: f.end }, tasks: tasks.filter(Boolean), familyContact: f.familyContact || undefined, notes: f.notes || undefined,
    };
    if (await run(() => api('/care/assignments', { method: 'POST', body }), { success: 'Assignment created — shifts for the next two weeks are scheduled' })) { onDone(); onClose(); }
  };
  return (
    <Modal open={open} onClose={onClose} size="xl" title="New home-care assignment" footer={<><button className="btn-ghost" onClick={onClose}>Cancel</button><button form="asg" className="btn-primary" disabled={busy || !patient || !f.lat}>Create assignment</button></>}>
      <form id="asg" onSubmit={submit} className="grid gap-4 md:grid-cols-2">
        <PatientPicker value={patient} onChange={setPatient} />
        <Field as="select" label="Caregiver" name="caregiverId" value={f.caregiverId} onChange={set('caregiverId')} required>
          <option value="">Choose a caregiver</option>
          {caregivers.data?.map((c) => <option key={c._id} value={c._id}>{c.name} — {c.qualification || 'caregiver'}{c.faceRegistered ? '' : ' (face not registered)'}</option>)}
        </Field>
        <Field as="select" label="Package" name="packageId" value={f.packageId} onChange={set('packageId')} required>
          <option value="">Choose a package</option>
          {packages.data?.map((p) => <option key={p._id} value={p._id}>{p.name} — {fmtMoney(p.rate)}/{p.unit}</option>)}
        </Field>
        <Field label="Family contact" name="familyContact" value={f.familyContact} onChange={set('familyContact')} placeholder="Son — 98xxxxxx10" />
        <div className="md:col-span-2">
          <Field as="textarea" label="Home address" name="address" value={f.address} onChange={set('address')} required />
          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-[1fr_1fr_120px_auto_auto]">
            <input className="field" placeholder="Latitude" value={f.lat} onChange={set('lat')} required aria-label="Latitude" />
            <input className="field" placeholder="Longitude" value={f.lng} onChange={set('lng')} required aria-label="Longitude" />
            <input className="field" type="number" min="30" max="2000" value={f.radiusMeters} onChange={set('radiusMeters')} aria-label="Allowed radius in metres" title="Allowed radius (m)" />
            <button type="button" className="btn-sm btn-outline" onClick={geocode} disabled={!f.address}><Search className="size-4" /> Find address</button>
            <button type="button" className="btn-sm btn-outline" onClick={locate}><Crosshair className="size-4" /> I&apos;m here</button>
          </div>
          <p className="mt-1 text-[12.5px] text-muted">{geo || 'Check-ins further than the radius (metres) from this point are flagged for review.'} {f.lat && f.lng && <a className="text-scrub underline" target="_blank" rel="noreferrer" href={`https://www.openstreetmap.org/?mlat=${f.lat}&mlon=${f.lng}#map=17/${f.lat}/${f.lng}`}><MapPin className="inline size-3" /> View on map</a>}</p>
        </div>
        <div>
          <p className="field-label">Days</p>
          <div className="flex flex-wrap gap-1.5">{DAYS.map((d, i) => <button type="button" key={d} aria-pressed={f.days.includes(i)} onClick={() => setF((x) => ({ ...x, days: x.days.includes(i) ? x.days.filter((y) => y !== i) : [...x.days, i].sort() }))} className={`rounded-[8px] border px-2.5 py-1.5 text-[13px] ${f.days.includes(i) ? 'border-ink bg-ink text-white' : 'border-line bg-white'}`}>{d}</button>)}</div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Shift starts" type="time" name="start" value={f.start} onChange={set('start')} />
          <Field label="Shift ends" type="time" name="end" value={f.end} onChange={set('end')} hint="Earlier than start = overnight" />
        </div>
        <Field label="Start date" type="date" name="startDate" value={f.startDate} onChange={set('startDate')} required />
        <Field label="End date (optional)" type="date" name="endDate" value={f.endDate} onChange={set('endDate')} />
        <div className="md:col-span-2">
          <p className="field-label">Daily task checklist</p>
          <div className="space-y-1.5">{tasks.map((t, i) => <div key={i} className="flex gap-2"><input className="field" value={t} onChange={(e) => setTasks((x) => x.map((y, j) => (j === i ? e.target.value : y)))} aria-label={`Task ${i + 1}`} /><button type="button" className="btn-ghost px-2 text-muted" onClick={() => setTasks((x) => x.filter((_, j) => j !== i))} aria-label="Remove task"><Trash2 className="size-4" /></button></div>)}</div>
          <button type="button" className="btn-sm btn-ghost mt-1" onClick={() => setTasks((x) => [...x, ''])}><Plus className="size-4" /> Add task</button>
        </div>
        <Field as="textarea" label="Notes for the caregiver" name="notes" value={f.notes} onChange={set('notes')} className="md:col-span-2" placeholder="Diabetic — no sugar in tea. Uses a walker." />
      </form>
    </Modal>
  );
}

export default function AssignmentsPage() {
  const [status, setStatus] = useState('active');
  const { data, loading, reload } = useApi('/care/assignments', { status });
  const [creating, setCreating] = useState(false);
  const [run] = useSubmit();
  const setAssignmentStatus = (a, s) => run(() => api(`/care/assignments/${a._id}`, { method: 'PATCH', body: { status: s } }), { success: `Assignment ${s === 'active' ? 'resumed' : s}` }).then(reload);
  return (
    <>
      <PageHeader title="Assignments" description="Which caregiver looks after which patient, where, and when. Shifts are generated two weeks ahead and extended every night." actions={<button className="btn-primary" onClick={() => setCreating(true)}><Plus className="size-4" /> New assignment</button>} />
      <div className="mb-4"><Tabs value={status} onChange={setStatus} options={[{ value: 'active', label: 'Active' }, { value: 'paused', label: 'Paused' }, { value: 'ended', label: 'Ended' }]} /></div>
      <div className="panel">
        <DataTable loading={loading} rows={data} empty={<EmptyState title="No assignments" />} columns={[
          { label: 'Patient', render: (a) => <div><p className="font-semibold">{a.patientName}</p><p className="max-w-[260px] truncate text-[12.5px] text-muted">{a.address}</p></div> },
          { label: 'Caregiver', render: (a) => a.caregiverName },
          { label: 'Package', render: (a) => <div><p>{a.packageName}</p><p className="text-[12.5px] text-muted">{fmtMoney(a.rate)}/{a.unit}</p></div> },
          { label: 'Schedule', render: (a) => <div className="text-[13px]"><p>{a.schedule.start}–{a.schedule.end}</p><p className="text-muted">{a.schedule.days.length === 7 ? 'Every day' : a.schedule.days.map((d) => DAYS[d]).join(' ')}</p></div> },
          { label: 'Since', render: (a) => fmtDate(a.startDate) },
          { label: '', align: 'right', render: (a) => (
            <div className="flex justify-end gap-1.5">
              {a.status === 'active' && <button className="btn-sm btn-outline" onClick={() => setAssignmentStatus(a, 'paused')}>Pause</button>}
              {a.status === 'paused' && <button className="btn-sm btn-outline" onClick={() => setAssignmentStatus(a, 'active')}>Resume</button>}
              {a.status !== 'ended' && <button className="btn-sm btn-ghost text-alert" onClick={() => setAssignmentStatus(a, 'ended')}>End</button>}
              {a.status === 'ended' && <Badge status="ended">Ended</Badge>}
            </div>
          ) },
        ]} />
      </div>
      <NewAssignment open={creating} onClose={() => setCreating(false)} onDone={reload} />
    </>
  );
}
