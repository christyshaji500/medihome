'use client';

import { useState } from 'react';
import { ClipboardPlus } from 'lucide-react';
import { PageHeader, Panel, DataTable, Badge, Modal, EmptyState, ErrorNote, Tabs } from '@/components/ui';
import { useApi } from '@/lib/hooks';
import { fmtDate } from '@/lib/format';
import PrescriptionDetail from '@/components/PrescriptionDetail';

export default function DoctorPrescriptions() {
  const [status, setStatus] = useState('');
  const { data, loading, error, reload } = useApi('/doctor/prescriptions', { status });
  const [selected, setSelected] = useState(null);
  return (
    <>
      <PageHeader title="Prescriptions" description="Prescriptions you’ve written. Start a new one from the queue or a patient’s record." />
      <div className="mb-4"><Tabs value={status} onChange={setStatus} options={[{ value: '', label: 'All' }, { value: 'pending', label: 'Waiting at pharmacy' }, { value: 'dispensed', label: 'Dispensed' }]} /></div>
      <ErrorNote error={error} onRetry={reload} />
      <Panel padded={false}>
        <DataTable
          loading={loading}
          rows={data}
          onRowClick={setSelected}
          empty={<EmptyState icon={ClipboardPlus} title="No prescriptions yet">Open a patient from your queue to write one.</EmptyState>}
          columns={[
            { label: 'Date', render: (r) => fmtDate(r.createdAt) },
            { label: 'Patient', render: (r) => <div><p className="font-semibold">{r.patientName}</p><p className="font-mono text-[12.5px] text-muted">{r.patientNo}</p></div> },
            { label: 'Diagnosis', key: 'diagnosis' },
            { label: 'Medicines', render: (r) => r.medicines.length },
            { label: 'Referral', render: (r) => r.referral?.department || '—' },
            { label: 'Status', render: (r) => <Badge status={r.status} /> },
          ]}
        />
      </Panel>
      <Modal open={!!selected} onClose={() => setSelected(null)} title={selected?.patientName || ''} size="lg"><PrescriptionDetail rx={selected} /></Modal>
    </>
  );
}
