'use client';

import { useState } from 'react';
import { Users } from 'lucide-react';
import { PageHeader, Panel, DataTable, SearchBox, ConfirmButton, EmptyState, ErrorNote, Badge, useSubmit } from '@/components/ui';
import { useApi, useDebounced } from '@/lib/hooks';
import { api } from '@/lib/api';
import { fmtDate, fullName } from '@/lib/format';

export default function AdminPatients() {
  const [q, setQ] = useState('');
  const query = useDebounced(q);
  const { data, loading, error, reload } = useApi('/admin/getPatientDetails', { q: query });
  const [run] = useSubmit();

  return (
    <>
      <PageHeader title="Patients" description="Everyone registered at reception or online. Deleting a patient also removes their login." />
      <div className="mb-4 flex justify-end"><SearchBox value={q} onChange={setQ} placeholder="Name, phone or MH number" /></div>
      <ErrorNote error={error} onRetry={reload} />
      <Panel padded={false}>
        <DataTable
          loading={loading}
          rows={data}
          empty={<EmptyState icon={Users} title={q ? 'No patients match that search' : 'No patients yet'}>Reception registers patients, or they sign up online.</EmptyState>}
          columns={[
            { label: 'MH no.', render: (p) => <span className="font-mono text-[13px]">{p.patientNo}</span> },
            { label: 'Name', render: (p) => <span className="font-semibold">{fullName(p)}</span> },
            { label: 'Age / sex', render: (p) => `${p.age ?? '—'} / ${p.gender ? p.gender[0].toUpperCase() : '—'}` },
            { label: 'Phone', key: 'phoneNumber' },
            { label: 'Blood', key: 'bloodGroup' },
            { label: 'Registered', render: (p) => <div><p>{fmtDate(p.createdAt)}</p><Badge status={p.source === 'online' ? 'in-progress' : 'routine'}>{p.source}</Badge></div> },
            { label: '', align: 'right', render: (p) => (
              <ConfirmButton onConfirm={() => run(() => api(`/admin/deletePatient/${p._id}`, { method: 'DELETE' }), { success: `${fullName(p)} deleted` }).then(reload)} confirmLabel="Delete for good?">
                Delete
              </ConfirmButton>
            ) },
          ]}
        />
      </Panel>
    </>
  );
}
