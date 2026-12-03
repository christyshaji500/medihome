'use client';

import { useState } from 'react';
import { FlaskConical } from 'lucide-react';
import { PageHeader, Panel, DataTable, Badge, Modal, EmptyState, ErrorNote, Tabs } from '@/components/ui';
import LabReport from '@/components/LabReport';
import { useApi } from '@/lib/hooks';
import { fmtDate } from '@/lib/format';

export default function DoctorLabTests() {
  const [status, setStatus] = useState('');
  const { data, loading, error, reload } = useApi('/doctor/labtests', { status });
  const [selected, setSelected] = useState(null);
  return (
    <>
      <PageHeader title="Lab orders" description="Tests you’ve ordered and the reports the lab has published." />
      <div className="mb-4"><Tabs value={status} onChange={setStatus} options={[{ value: '', label: 'All' }, { value: 'ordered,sample-collected,in-progress', label: 'In progress' }, { value: 'completed', label: 'Reported' }]} /></div>
      <ErrorNote error={error} onRetry={reload} />
      <Panel padded={false}>
        <DataTable
          loading={loading}
          rows={data}
          onRowClick={(t) => t.status === 'completed' && setSelected(t)}
          empty={<EmptyState icon={FlaskConical} title="No lab orders yet">Order tests from a patient’s consult screen.</EmptyState>}
          columns={[
            { label: 'Test no.', render: (t) => <span className="font-mono text-[13px]">{t.testNo}</span> },
            { label: 'Test', render: (t) => <span className="font-semibold">{t.testName}</span> },
            { label: 'Patient', key: 'patientName' },
            { label: 'Priority', render: (t) => <Badge status={t.priority} /> },
            { label: 'Ordered', render: (t) => fmtDate(t.createdAt) },
            { label: 'Status', render: (t) => <Badge status={t.status} /> },
            { label: 'Result', render: (t) => t.status === 'completed' ? <span className="font-semibold text-scrub">View report</span> : <span className="text-muted">{t.result || '—'}</span> },
          ]}
        />
      </Panel>
      <Modal open={!!selected} onClose={() => setSelected(null)} title={selected?.testName || ''} size="lg"><LabReport test={selected} /></Modal>
    </>
  );
}
