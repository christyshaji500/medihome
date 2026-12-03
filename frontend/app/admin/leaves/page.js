'use client';

import { useState } from 'react';
import { CalendarOff } from 'lucide-react';
import { PageHeader, Panel, DataTable, Badge, Tabs, EmptyState, ErrorNote, useSubmit } from '@/components/ui';
import { useApi } from '@/lib/hooks';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';

const days = (l) => Math.round((new Date(l.to) - new Date(l.from)) / 86400000) + 1;

export default function Leaves() {
  const [status, setStatus] = useState('pending');
  const { data, loading, error, reload } = useApi('/admin/leaves', { status: status === 'all' ? undefined : status });
  const [run] = useSubmit();

  const decide = (l, approve) =>
    run(() => api(`/admin/${approve ? 'approveLeave' : 'DeclineLeave'}/${l._id}`, { method: 'PATCH' }), {
      success: approve ? `Leave approved for ${l.doctorName}` : `Leave declined for ${l.doctorName}`,
    }).then(reload);

  return (
    <>
      <PageHeader title="Leave requests" description="Doctors apply from their workspace. Approve before reception books them on those days." />
      <div className="mb-4">
        <Tabs value={status} onChange={setStatus} options={[{ value: 'pending', label: 'Pending' }, { value: 'approved', label: 'Approved' }, { value: 'declined', label: 'Declined' }, { value: 'all', label: 'All' }]} />
      </div>
      <ErrorNote error={error} onRetry={reload} />
      <Panel padded={false}>
        <DataTable
          loading={loading}
          rows={data}
          empty={<EmptyState icon={CalendarOff} title={status === 'pending' ? 'Nothing waiting for approval' : 'No leave in this list'} />}
          columns={[
            { label: 'Doctor', render: (l) => <div><p className="font-semibold">{l.doctorName}</p><p className="text-[13px] text-muted">{l.department}</p></div> },
            { label: 'Dates', render: (l) => <div><p>{fmtDate(l.from)} to {fmtDate(l.to)}</p><p className="text-[13px] text-muted">{days(l)} {days(l) === 1 ? 'day' : 'days'}</p></div> },
            { label: 'Reason', key: 'reason', className: 'max-w-xs' },
            { label: 'Requested', render: (l) => fmtDate(l.createdAt) },
            { label: 'Status', render: (l) => <Badge status={l.status} /> },
            { label: '', align: 'right', render: (l) => l.status === 'pending' && (
              <div className="flex justify-end gap-2">
                <button className="btn-sm btn-outline" onClick={() => decide(l, false)}>Decline</button>
                <button className="btn-sm btn-accent" onClick={() => decide(l, true)}>Approve</button>
              </div>
            ) },
          ]}
        />
      </Panel>
    </>
  );
}
