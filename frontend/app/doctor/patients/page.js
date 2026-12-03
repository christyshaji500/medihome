'use client';

import { useMemo, useState } from 'react';
import { Users } from 'lucide-react';
import { PageHeader, Panel, DataTable, SearchBox, EmptyState, ErrorNote, Avatar } from '@/components/ui';
import ConsultModal from '@/components/ConsultModal';
import { useApi } from '@/lib/hooks';
import { fmtDate, fullName } from '@/lib/format';

export default function DoctorPatients() {
  const { data, loading, error, reload } = useApi('/doctor/getPatients');
  const [q, setQ] = useState('');
  const [selected, setSelected] = useState(null);
  const rows = useMemo(() => (data || []).filter((p) => !q || `${fullName(p)} ${p.patientNo} ${p.phoneNumber}`.toLowerCase().includes(q.toLowerCase())), [data, q]);

  return (
    <>
      <PageHeader title="My patients" description="Everyone who has had an appointment with you. Open a patient to see history or prescribe." />
      <div className="mb-4 flex justify-end"><SearchBox value={q} onChange={setQ} placeholder="Name, MH number or phone" /></div>
      <ErrorNote error={error} onRetry={reload} />
      <Panel padded={false}>
        <DataTable
          loading={loading}
          rows={rows}
          onRowClick={setSelected}
          empty={<EmptyState icon={Users} title="No patients yet">Patients appear here after their first appointment with you.</EmptyState>}
          columns={[
            { label: 'Patient', render: (p) => <div className="flex items-center gap-3"><Avatar name={fullName(p)} color="#2A4D52" /><div><p className="font-semibold">{fullName(p)}</p><p className="font-mono text-[12.5px] text-muted">{p.patientNo}</p></div></div> },
            { label: 'Age / sex', render: (p) => `${p.age ?? '—'} / ${p.gender ? p.gender[0].toUpperCase() : '—'}` },
            { label: 'Blood', key: 'bloodGroup' },
            { label: 'Phone', key: 'phoneNumber' },
            { label: 'Visits', render: (p) => <span className="tabular-nums">{p.visits}</span> },
            { label: 'Last visit', render: (p) => fmtDate(p.lastVisit) },
          ]}
        />
      </Panel>
      <ConsultModal open={!!selected} patientId={selected?._id} onClose={() => setSelected(null)} />
    </>
  );
}
