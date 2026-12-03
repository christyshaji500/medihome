'use client';

import { useState } from 'react';
import { Receipt } from 'lucide-react';
import { PageHeader, Panel, DataTable, Modal, EmptyState, ErrorNote } from '@/components/ui';
import BillView from '@/components/BillView';
import PdfButton from '@/components/PdfButton';
import { useApi } from '@/lib/hooks';
import { fmtDateTime, fmtMoney } from '@/lib/format';

export default function Bills() {
  const { data, loading, error, reload } = useApi('/pharmacy/bills');
  const [selected, setSelected] = useState(null);
  return (
    <>
      <PageHeader title="Bills" description="Bills generated at this counter. Open one to reprint it." />
      <ErrorNote error={error} onRetry={reload} />
      <Panel padded={false}>
        <DataTable
          loading={loading}
          rows={data}
          onRowClick={setSelected}
          empty={<EmptyState icon={Receipt} title="No bills yet">Dispense a prescription to generate the first bill.</EmptyState>}
          columns={[
            { label: 'Bill', render: (b) => <span className="font-mono text-[13px]">{b.billNo}</span> },
            { label: 'Patient', render: (b) => <span className="font-semibold">{b.patientName}</span> },
            { label: 'Items', render: (b) => b.items.map((i) => i.name).join(', '), className: 'max-w-[280px] truncate' },
            { label: 'Payment', render: (b) => <span className="text-[13px] uppercase">{b.paymentMode}</span> },
            { label: 'Date', render: (b) => fmtDateTime(b.createdAt) },
            { label: 'Total', align: 'right', render: (b) => <span className="font-semibold tabular-nums">{fmtMoney(b.total)}</span> },
          ]}
        />
      </Panel>
      <Modal open={!!selected} onClose={() => setSelected(null)} title="Bill"><BillView bill={selected} />{selected && <div className="mt-4 flex justify-end"><PdfButton kind="pharmacy-bill" id={selected._id} label="Download PDF" /></div>}</Modal>
    </>
  );
}
