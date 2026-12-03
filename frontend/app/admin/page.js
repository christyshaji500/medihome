'use client';

import Link from 'next/link';
import { Building2, CalendarClock, Stethoscope, Users, AlertTriangle, IndianRupee, BedDouble, Wallet, HeartHandshake, FileCheck2 } from 'lucide-react';
import { PageHeader, Panel, Stat, Badge, ErrorNote, Spinner, EmptyState, useSubmit } from '@/components/ui';
import WeekBars from '@/components/WeekBars';
import { useApi } from '@/lib/hooks';
import { api } from '@/lib/api';
import { fmtDate, fmtMoney, greeting } from '@/lib/format';
import { useAuth } from '@/lib/auth';

export default function AdminOverview() {
  const { user } = useAuth();
  const stats = useApi('/admin/stats');
  const leaves = useApi('/admin/leaves', { status: 'pending' });
  const bills = useApi('/admin/BillingRecords');
  const [run] = useSubmit();
  const s = stats.data || {};

  const decide = (id, action) =>
    run(() => api(`/admin/${action === 'approve' ? 'approveLeave' : 'DeclineLeave'}/${id}`, { method: 'PATCH' }), {
      success: action === 'approve' ? 'Leave approved' : 'Leave declined',
    }).then(() => { leaves.reload(); stats.reload(); });

  return (
    <>
      <PageHeader title={`${greeting()}, ${user.name}`} description="Here is how the hospital is running today." />
      <ErrorNote error={stats.error} onRetry={stats.reload} />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Appointments today" value={s.patient?.appointmentsToday} icon={CalendarClock} hint={`${s.patient?.pendingRequests ?? 0} online requests waiting`} />
        <Stat label="Registered patients" value={s.patient?.patients} icon={Users} />
        <Stat label="Active doctors" value={s.hospital?.doctors} icon={Stethoscope} hint={`${s.hospital?.departments ?? 0} departments`} />
        <Stat label="Pharmacy sales today" value={s.pharmacy ? fmtMoney(s.pharmacy.revenueToday) : undefined} icon={IndianRupee} tone="scrub" />
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Collected today" value={s.billing ? fmtMoney(s.billing.collectionsToday) : undefined} icon={Wallet} tone="ok" hint={s.billing?.collectionsByMode?.map((m) => `${m._id} ${fmtMoney(m.total)}`).join(' · ') || 'All payment modes'} />
        <Stat label="Outstanding" value={s.billing ? fmtMoney(s.billing.outstanding.total) : undefined} icon={IndianRupee} tone="alert" hint={`${s.billing?.outstanding.count ?? 0} unpaid invoices · ${s.billing?.pendingClaims ?? 0} open claims`} />
        <Stat label="Bed occupancy" value={s.ipd ? `${s.ipd.occupancy}%` : undefined} icon={BedDouble} hint={s.ipd ? `${s.ipd.occupied}/${s.ipd.beds} beds · ${s.ipd.admittedToday} in, ${s.ipd.dischargedToday} out today` : ''} />
        <Stat label="Home-care shifts today" value={s.caregiver ? `${s.caregiver.completedToday}/${s.caregiver.shiftsToday}` : undefined} icon={HeartHandshake} tone={s.caregiver?.openIncidents ? 'amber' : 'scrub'} hint={s.caregiver ? `${s.caregiver.activeAssignments} active · ${s.caregiver.openIncidents} open incidents` : ''} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Panel title="Appointments, last 7 days">
          {stats.loading && !stats.data ? <Spinner /> : <WeekBars points={s.patient?.appointmentsByDay} />}
        </Panel>
        <Panel title="Payments collected, last 7 days">
          {stats.loading && !stats.data ? <Spinner /> : <WeekBars points={s.billing?.collectionsByDay || s.pharmacy?.revenueByDay} valueKey="total" color="#A23E62" format={(v) => `₹${Math.round(v)}`} />}
        </Panel>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.1fr_1fr]">
        <Panel title="Leave waiting for you" action={<Link href="/admin/leaves" className="text-[13.5px] font-semibold text-scrub">All leave</Link>} padded={false}>
          {!leaves.data?.length ? (
            <EmptyState title="No pending leave">Doctors’ leave requests show up here for approval.</EmptyState>
          ) : (
            <ul className="divide-y divide-line/70">
              {leaves.data.slice(0, 5).map((l) => (
                <li key={l._id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                  <div>
                    <p className="font-semibold">{l.doctorName}</p>
                    <p className="text-[13.5px] text-muted">{fmtDate(l.from)} to {fmtDate(l.to)}, {l.reason}</p>
                  </div>
                  <div className="flex gap-2">
                    <button className="btn-sm btn-outline" onClick={() => decide(l._id, 'decline')}>Decline</button>
                    <button className="btn-sm btn-accent" onClick={() => decide(l._id, 'approve')}>Approve</button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Needs attention">
          <ul className="space-y-3 text-[14.5px]">
            <li className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-2.5"><AlertTriangle className="size-4 text-alert" aria-hidden /> Medicines at or below reorder level</span>
              <Link href="/admin/medicines" className="font-semibold tabular-nums">{s.pharmacy?.lowStock ?? '—'}</Link>
            </li>
            <li className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-2.5"><CalendarClock className="size-4 text-amber" aria-hidden /> Lab tests not yet reported</span>
              <span className="font-semibold tabular-nums">{s.clinical?.pendingLabTests ?? '—'}</span>
            </li>
            <li className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-2.5"><Building2 className="size-4 text-muted" aria-hidden /> Prescriptions waiting at pharmacy</span>
              <span className="font-semibold tabular-nums">{s.clinical?.pendingPrescriptions ?? '—'}</span>
            </li>
            <li className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-2.5"><Stethoscope className="size-4 text-muted" aria-hidden /> Blocked doctors</span>
              <span className="font-semibold tabular-nums">{s.hospital?.blockedDoctors ?? '—'}</span>
            </li>
          </ul>
          <div className="mt-6 border-t border-line/70 pt-4">
            <p className="mb-3 text-[13.5px] font-semibold text-muted">Latest bills</p>
            {(bills.data || []).slice(0, 4).map((b) => (
              <div key={b._id} className="flex items-center justify-between py-1.5 text-[14px]">
                <span>{b.patientName} <span className="text-muted">{b.billNo}</span></span>
                <span className="font-semibold tabular-nums">{fmtMoney(b.total)}</span>
              </div>
            ))}
            {bills.data && !bills.data.length && <p className="text-[14px] text-muted">No bills yet today.</p>}
          </div>
        </Panel>
      </div>
      {s.hospital === null && <div className="mt-4"><Badge status="blocked">Hospital service unreachable</Badge></div>}
    </>
  );
}
