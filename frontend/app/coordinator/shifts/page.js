'use client';

import { useState } from 'react';
import { Badge, DataTable, EmptyState, PageHeader, Tabs } from '@/components/ui';
import { Check, ShiftModal, STATE_LABEL, time } from '@/components/Care';
import { useApi } from '@/lib/hooks';
import { todayISO, fmtDate } from '@/lib/format';

export default function ShiftsPage() {
  const [date, setDate] = useState(todayISO());
  const [status, setStatus] = useState('');
  const { data, loading } = useApi('/care/shifts', { date: date || undefined, status });
  const [open, setOpen] = useState(null);
  return (
    <>
      <PageHeader title="Shifts" description="Every caregiver visit with check-in and check-out proof. Open one to compare the selfie with the registered face." />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <input type="date" className="field w-auto" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Date" />
        <button className="btn-sm btn-ghost" onClick={() => setDate('')}>All dates</button>
        <Tabs value={status} onChange={setStatus} options={[{ value: '', label: 'All' }, { value: 'checked-in', label: 'On duty' }, { value: 'completed', label: 'Completed' }, { value: 'missed', label: 'Missed' }]} />
      </div>
      <div className="panel">
        <DataTable loading={loading} rows={data} onRowClick={(s) => setOpen(s._id)} empty={<EmptyState title="No shifts" />} columns={[
          { label: 'When', render: (s) => <div><p>{fmtDate(s.scheduledStart)}</p><p className="text-[12.5px] text-muted">{time(s.scheduledStart)}–{time(s.scheduledEnd)}</p></div> },
          { label: 'Patient', render: (s) => <span className="font-semibold">{s.patientName}</span> },
          { label: 'Caregiver', render: (s) => s.caregiverName },
          { label: 'Check-in', render: (s) => (s.checkIn?.at ? <div><p className="text-[13px]">{time(s.checkIn.at)}{s.late && <span className="text-amber"> · late</span>}</p><div className="flex gap-2"><Check ok={s.checkIn.withinFence} label="Loc" /><Check ok={s.checkIn.faceMatched} label="Face" /></div></div> : '—') },
          { label: 'Hours', align: 'right', render: (s) => (s.hours != null ? s.hours : '—') },
          { label: 'Status', render: (s) => <Badge status={s.status}>{STATE_LABEL[s.status]}</Badge> },
        ]} />
      </div>
      <ShiftModal id={open} onClose={() => setOpen(null)} />
    </>
  );
}
