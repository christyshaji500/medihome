'use client';

import { useState } from 'react';
import { AlarmClock } from 'lucide-react';
import { Badge, ConfirmButton, DataTable, EmptyState, PageHeader, Stat, Tabs, useSubmit } from '@/components/ui';
import { api } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { fmtDate, fmtMoney } from '@/lib/format';

const daysLeft = (d) => Math.ceil((new Date(d) - Date.now()) / 86400000);

export default function ExpiryPage() {
  const [days, setDays] = useState('90');
  const { data, loading, reload } = useApi('/pharmacy/expiring', { days });
  const [run] = useSubmit();
  const expired = (data || []).filter((b) => b.expired);
  const value = (data || []).reduce((s, b) => s + b.value, 0);

  return (
    <>
      <PageHeader title="Expiry" description="Batches expiring soon, earliest first. Billing always uses the earliest-expiring batch first, and a daily check alerts you 30 days ahead. Write off expired stock so it can never be dispensed." />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-3">
        <Stat label="Batches in window" value={data?.length} icon={AlarmClock} />
        <Stat label="Already expired" value={expired.length} tone={expired.length ? 'alert' : 'ok'} />
        <Stat label="Stock value at risk" value={data ? fmtMoney(value) : undefined} tone="amber" />
      </div>
      <div className="mb-4"><Tabs value={days} onChange={setDays} options={[{ value: '30', label: '30 days' }, { value: '90', label: '90 days' }, { value: '180', label: '6 months' }]} /></div>
      <div className="panel">
        <DataTable loading={loading} rows={data} empty={<EmptyState icon={AlarmClock} title="Nothing expiring in this window" />} columns={[
          { label: 'Medicine', render: (b) => <span className="font-semibold">{b.medicineName}</span> },
          { label: 'Batch', render: (b) => <span className="font-mono text-[13px]">{b.batchNo}</span> },
          { label: 'Expiry', render: (b) => <div><p>{fmtDate(b.expiryDate)}</p><p className={`text-[12.5px] ${b.expired ? 'text-alert' : daysLeft(b.expiryDate) <= 30 ? 'text-amber' : 'text-muted'}`}>{b.expired ? `expired ${-daysLeft(b.expiryDate)} days ago` : `${daysLeft(b.expiryDate)} days left`}</p></div> },
          { label: 'Qty', align: 'right', render: (b) => <span className="tabular-nums">{b.quantity}</span> },
          { label: 'Value', align: 'right', render: (b) => <span className="tabular-nums">{fmtMoney(b.value)}</span> },
          { label: '', align: 'right', render: (b) => (b.expired
            ? <ConfirmButton className="btn-sm btn-outline text-alert" confirmLabel="Write off?" onConfirm={() => run(() => api(`/pharmacy/batches/${b._id}/write-off`, { method: 'POST', body: {} }), { success: `${b.quantity} × ${b.medicineName} written off` }).then(reload)}>Write off</ConfirmButton>
            : daysLeft(b.expiryDate) <= 30 ? <Badge status="pending">Sell first</Badge> : null) },
        ]} />
      </div>
    </>
  );
}
