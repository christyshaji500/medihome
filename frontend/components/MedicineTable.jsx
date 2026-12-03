'use client';

import { Pill } from 'lucide-react';
import { DataTable, EmptyState, Badge } from './ui';
import { fmtDate, fmtMoney } from '@/lib/format';

export function StockLevel({ m }) {
  const low = m.stock <= m.reorderLevel;
  const pct = Math.min(100, (m.stock / Math.max(m.reorderLevel * 4, 1)) * 100);
  return (
    <div className="min-w-[120px]">
      <div className="flex items-baseline justify-between gap-2">
        <span className={`font-semibold tabular-nums ${low ? 'text-alert' : ''}`}>{m.stock}</span>
        {low && <Badge status="low">Reorder</Badge>}
      </div>
      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-paper">
        <div className="h-full rounded-full" style={{ width: `${pct}%`, background: low ? '#C2412D' : '#1E7A6B' }} />
      </div>
    </div>
  );
}

export default function MedicineTable({ rows, loading, actions }) {
  return (
    <DataTable
      loading={loading}
      rows={rows}
      empty={<EmptyState icon={Pill} title="No medicines found" />}
      columns={[
        { label: 'Medicine', render: (m) => <div><p className="font-semibold">{m.name}</p><p className="text-[13px] text-muted">{m.genericName} {m.strength && `· ${m.strength}`}</p></div> },
        { label: 'Category', render: (m) => <div><p>{m.category}</p><p className="text-[13px] capitalize text-muted">{m.form}</p></div> },
        { label: 'In stock', render: (m) => <StockLevel m={m} /> },
        { label: 'Unit price', align: 'right', render: (m) => <span className="tabular-nums">{fmtMoney(m.unitPrice)}</span> },
        { label: 'Expiry', render: (m) => fmtDate(m.expiryDate, { month: 'short', year: 'numeric' }) },
        ...(actions ? [{ label: '', align: 'right', render: actions }] : []),
      ]}
    />
  );
}
