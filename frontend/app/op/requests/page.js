'use client';

import { useState } from 'react';
import { Inbox } from 'lucide-react';
import { PageHeader, Panel, DataTable, Badge, Tabs, EmptyState, ErrorNote, ConfirmButton, useSubmit } from '@/components/ui';
import BookAppointmentModal from '@/components/BookAppointmentModal';
import { useApi } from '@/lib/hooks';
import { api } from '@/lib/api';
import { fmtDate, fmtDateTime } from '@/lib/format';

export default function Requests() {
  const [status, setStatus] = useState('pending');
  const { data, loading, error, reload } = useApi('/op/patientRequest', { status: status === 'all' ? undefined : status });
  const [scheduling, setScheduling] = useState(null);
  const [run] = useSubmit();

  return (
    <>
      <PageHeader title="Online requests" description="Patients ask for a visit from the patient portal. Schedule it to give them a token, or decline." />
      <div className="mb-4"><Tabs value={status} onChange={setStatus} options={[{ value: 'pending', label: 'Waiting' }, { value: 'scheduled', label: 'Scheduled' }, { value: 'rejected', label: 'Declined' }, { value: 'all', label: 'All' }]} /></div>
      <ErrorNote error={error} onRetry={reload} />
      <Panel padded={false}>
        <DataTable
          loading={loading}
          rows={data}
          empty={<EmptyState icon={Inbox} title={status === 'pending' ? 'No requests waiting' : 'Nothing in this list'}>New online requests land here.</EmptyState>}
          columns={[
            { label: 'Patient', render: (r) => <div><p className="font-semibold">{r.patientName}</p><p className="text-[13px] text-muted">{r.phoneNumber || 'No phone'}</p></div> },
            { label: 'Wants', render: (r) => <div><p>{r.department}</p><p className="text-[13px] text-muted">{r.doctorName || 'Any doctor'}</p></div> },
            { label: 'Preferred date', render: (r) => fmtDate(r.preferredDate) },
            { label: 'Reason', key: 'reason', className: 'max-w-[240px]' },
            { label: 'Sent', render: (r) => <span className="text-[13.5px] text-muted">{fmtDateTime(r.createdAt)}</span> },
            { label: 'Status', render: (r) => <Badge status={r.status} /> },
            { label: '', align: 'right', render: (r) => r.status === 'pending' && (
              <div className="flex justify-end gap-2">
                <ConfirmButton onConfirm={() => run(() => api(`/op/rejectRequest/${r._id}`, { method: 'PATCH' }), { success: 'Request declined' }).then(reload)} confirmLabel="Decline?">Decline</ConfirmButton>
                <button className="btn-sm btn-primary" onClick={() => setScheduling(r)}>Schedule</button>
              </div>
            ) },
          ]}
        />
      </Panel>
      <BookAppointmentModal open={!!scheduling} request={scheduling} onClose={() => setScheduling(null)} onBooked={reload} />
    </>
  );
}
