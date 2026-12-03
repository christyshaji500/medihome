'use client';

import { useMemo, useState } from 'react';
import { CalendarClock, CalendarPlus, MonitorPlay, UserCheck, Video } from 'lucide-react';
import { PageHeader, Panel, DataTable, Badge, Tabs, Stat, EmptyState, ErrorNote, ConfirmButton, useSubmit } from '@/components/ui';
import BookAppointmentModal from '@/components/BookAppointmentModal';
import { useApi } from '@/lib/hooks';
import { api } from '@/lib/api';
import { fmtDate, todayISO } from '@/lib/format';
import { useLiveRefresh } from '@/lib/realtime';
import { useAuth } from '@/lib/auth';

export default function Reception() {
  const [date, setDate] = useState(todayISO());
  const [doctor, setDoctor] = useState('all');
  const { data, loading, error, reload } = useApi('/op/appointments', { date });
  const requests = useApi('/op/patientRequest', { status: 'pending' });
  const [open, setOpen] = useState(false);
  const [run] = useSubmit();
  const { user } = useAuth();
  useLiveRefresh('appointments', () => { reload(); requests.reload(); });

  const all = useMemo(() => data || [], [data]);
  const doctors = [...new Map(all.map((a) => [a.doctorId, a.doctorName])).entries()];
  const rows = useMemo(() => all.filter((a) => doctor === 'all' || a.doctorId === doctor), [all, doctor]);
  const active = all.filter((a) => a.status !== 'cancelled');

  const checkIn = (a) => run(() => api(`/op/checkIn/${a._id}`, { method: 'PATCH', body: {} }), { success: `${a.patientName} checked in` }).then(reload);
  const cancel = (a) => run(() => api(`/lead/cancelAppointments/${a._id}`, { method: 'PATCH', body: { reason: 'Cancelled at reception' } }), { success: `Appointment for ${a.patientName} cancelled` }).then(reload);

  return (
    <>
      <PageHeader
        title="Appointments"
        description={date === todayISO() ? 'Today’s OP list across all doctors.' : `OP list for ${fmtDate(date)}`}
        actions={<>
          <a href={`/display/${user?.tenantId || 'main'}`} target="_blank" rel="noreferrer" className="btn-outline" title="Open on the waiting-hall TV"><MonitorPlay className="size-4" /> TV display</a>
          <input type="date" className="field w-auto" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Date" />
          <button className="btn-primary" onClick={() => setOpen(true)}><CalendarPlus className="size-4" /> Book appointment</button>
        </>}
      />
      <div className="mb-6 grid gap-4 sm:grid-cols-4">
        <Stat label="Booked" value={active.length} />
        <Stat label="Waiting" value={active.filter((a) => ['scheduled', 'checked-in'].includes(a.status)).length} tone="amber" />
        <Stat label="Seen" value={active.filter((a) => a.status === 'completed').length} tone="ok" />
        <Stat label="Online requests" value={requests.data?.length} tone="scrub" hint="Waiting to be scheduled" />
      </div>
      {doctors.length > 1 && (
        <div className="mb-4 overflow-x-auto">
          <Tabs value={doctor} onChange={setDoctor} options={[{ value: 'all', label: 'All doctors', count: all.length }, ...doctors.map(([id, name]) => ({ value: id, label: name, count: all.filter((a) => a.doctorId === id).length }))]} />
        </div>
      )}
      <ErrorNote error={error} onRetry={reload} />
      <Panel padded={false}>
        <DataTable
          loading={loading}
          rows={rows}
          empty={<EmptyState icon={CalendarClock} title="No appointments for this day" action={<button className="btn-primary" onClick={() => setOpen(true)}>Book appointment</button>} />}
          columns={[
            { label: 'Token', render: (a) => (a.type === 'video' ? <span className="inline-flex items-center gap-1 rounded-full bg-[#E6EEF8] px-2 py-0.5 text-[12px] font-semibold text-[#2563A8]"><Video className="size-3" /> Video</span> : <span className="font-mono text-[18px] font-semibold tabular-nums">{String(a.tokenNo).padStart(3, '0')}</span>) },
            { label: 'Patient', render: (a) => <div><p className="font-semibold">{a.patientName}</p><p className="font-mono text-[12.5px] text-muted">{a.patientNo}</p></div> },
            { label: 'Doctor', render: (a) => <div><p>{a.doctorName}</p><p className="text-[13px] text-muted">{a.department}</p></div> },
            { label: 'Time', render: (a) => <span className="font-mono text-[13px]">{a.slot || '—'}</span> },
            { label: 'Reason', key: 'reason', className: 'max-w-[220px] truncate' },
            { label: 'Status', render: (a) => <Badge status={a.status} /> },
            { label: '', align: 'right', render: (a) => ['scheduled', 'checked-in'].includes(a.status) && (
              <div className="flex justify-end gap-1.5">
                {a.status === 'scheduled' && a.type !== 'video' && date === todayISO() && <button className="btn-sm btn-outline" onClick={() => checkIn(a)}><UserCheck className="size-4" /> Arrived</button>}
                <ConfirmButton onConfirm={() => cancel(a)} confirmLabel="Cancel booking?">Cancel</ConfirmButton>
              </div>
            ) },
          ]}
        />
      </Panel>
      <BookAppointmentModal open={open} onClose={() => setOpen(false)} onBooked={reload} />
    </>
  );
}
