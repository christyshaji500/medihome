'use client';

import { useMemo, useState } from 'react';
import { Receipt } from 'lucide-react';
import { PageHeader, Panel, DataTable, Modal, Stat, EmptyState, ErrorNote, SearchBox } from '@/components/ui';
import BillView from '@/components/BillView';
import { useApi } from '@/lib/hooks';
import { fmtDateTime, fmtMoney } from '@/lib/format';

export default function Billing() {
  const { data, loading, error, reload } = useApi('/admin/BillingRecords');
  const [selected, setSelected] = useState(null);
  const [q, setQ] = useState('');

  const rows = useMemo(() => (data || []).filter((b) => !q || `${b.patientName} ${b.billNo}`.toLowerCase().includes(q.toLowerCase())), [data, q]);
  const total = rows.reduce((s, b) => s + b.total, 0);
  const tax = rows.reduce((s, b) => s + b.tax, 0);

  return (
    <>
      <PageHeader title="Billing records" description="Every bill generated at the pharmacy counter." />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Stat label="Bills" value={rows.length} />
        <Stat label="Collected" value={fmtMoney(total)} tone="scrub" />
        <Stat label="GST collected" value={fmtMoney(tax)} />
      </div>
      <div className="mb-4 flex justify-end"><SearchBox value={q} onChange={setQ} placeholder="Patient or bill number" /></div>
      <ErrorNote error={error} onRetry={reload} />
      <Panel padded={false}>
        <DataTable
          loading={loading}
          rows={rows}
          onRowClick={setSelected}
          empty={<EmptyState icon={Receipt} title="No bills yet">Bills appear here as soon as the pharmacy dispenses a prescription.</EmptyState>}
          columns={[
            { label: 'Bill', render: (b) => <span className="font-mono text-[13px]">{b.billNo}</span> },
            { label: 'Patient', render: (b) => <span className="font-semibold">{b.patientName}</span> },
            { label: 'Items', render: (b) => b.items.length },
            { label: 'Payment', render: (b) => <span className="uppercase text-[13px]">{b.paymentMode}</span> },
            { label: 'Date', render: (b) => fmtDateTime(b.createdAt) },
            { label: 'Billed by', key: 'createdBy' },
            { label: 'Total', align: 'right', render: (b) => <span className="font-semibold tabular-nums">{fmtMoney(b.total)}</span> },
          ]}
        />
      </Panel>
      <Modal open={!!selected} onClose={() => setSelected(null)} title="Bill" size="md">
        <BillView bill={selected} />
      </Modal>
    </>
  );
}
