'use client';

import { useState } from 'react';
import { Plus } from 'lucide-react';
import { Field, Modal, PageHeader, Stat, useSubmit } from '@/components/ui';
import { BedMap } from '@/components/Ipd';
import { api } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { useLiveRefresh } from '@/lib/realtime';

export default function WardsPage() {
  const { data, reload } = useApi('/ipd/beds');
  const [adding, setAdding] = useState(false);
  const [bed, setBed] = useState(null);
  const [f, setF] = useState({ name: '', type: 'general', floor: '', dailyRate: '', nursingRate: '', beds: 10, prefix: '' });
  const [run, busy] = useSubmit();
  useLiveRefresh('ipd', reload);

  const addWard = async (e) => {
    e.preventDefault();
    if (await run(() => api('/ipd/wards', { method: 'POST', body: { ...f, dailyRate: Number(f.dailyRate), nursingRate: Number(f.nursingRate || 0), beds: Number(f.beds), prefix: f.prefix || undefined } }), { success: `${f.name} added` })) { setAdding(false); reload(); }
  };
  const setStatus = async (status) => { if (await run(() => api(`/ipd/beds/${bed._id}/status`, { method: 'PATCH', body: { status } }), { success: `${bed.number} marked ${status}` })) { setBed(null); reload(); } };

  return (
    <>
      <PageHeader title="Wards & beds" description="Daily room rates here are used for the inpatient bill at discharge." actions={<button className="btn-primary" onClick={() => setAdding(true)}><Plus className="size-4" /> Add ward</button>} />
      {data && (
        <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Stat label="Beds" value={data.total} />
          <Stat label="Occupied" value={data.occupied} tone="scrub" />
          <Stat label="Available" value={data.available} tone="ok" />
          <Stat label="Occupancy" value={`${data.occupancy}%`} tone={data.occupancy > 85 ? 'alert' : 'ink'} />
        </div>
      )}
      <BedMap data={data} onBed={(b) => b.status !== 'occupied' && setBed(b)} />

      <Modal open={adding} onClose={() => setAdding(false)} title="Add ward" footer={<><button className="btn-ghost" onClick={() => setAdding(false)}>Cancel</button><button form="ward" className="btn-primary" disabled={busy}>Add ward</button></>}>
        <form id="ward" onSubmit={addWard} className="grid gap-4 sm:grid-cols-2">
          <Field label="Ward name" name="name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required placeholder="Ward B (Female)" />
          <Field as="select" label="Type" name="type" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>
            {['general', 'semi-private', 'private', 'icu', 'nicu', 'maternity'].map((t) => <option key={t} value={t}>{t.toUpperCase().length <= 4 ? t.toUpperCase() : t[0].toUpperCase() + t.slice(1)}</option>)}
          </Field>
          <Field label="Floor" name="floor" value={f.floor} onChange={(e) => setF({ ...f, floor: e.target.value })} placeholder="2nd floor" />
          <Field label="Room rate per day (₹)" type="number" min="0" name="dailyRate" value={f.dailyRate} onChange={(e) => setF({ ...f, dailyRate: e.target.value })} required />
          <Field label="Nursing charge per day (₹)" type="number" min="0" name="nursingRate" value={f.nursingRate} onChange={(e) => setF({ ...f, nursingRate: e.target.value })} />
          <Field label="Number of beds" type="number" min="0" max="200" name="beds" value={f.beds} onChange={(e) => setF({ ...f, beds: e.target.value })} />
          <Field label="Bed number prefix" name="prefix" value={f.prefix} onChange={(e) => setF({ ...f, prefix: e.target.value })} hint="e.g. B gives B-01, B-02…" />
        </form>
      </Modal>
      <Modal open={Boolean(bed)} onClose={() => setBed(null)} size="sm" title={`Bed ${bed?.number}`} description={`${bed?.wardName} · currently ${bed?.status}`}>
        <div className="grid grid-cols-2 gap-2">
          {['available', 'cleaning', 'maintenance', 'reserved'].filter((s) => s !== bed?.status).map((s) => <button key={s} className="btn-outline capitalize" disabled={busy} onClick={() => setStatus(s)}>{s}</button>)}
        </div>
      </Modal>
    </>
  );
}
