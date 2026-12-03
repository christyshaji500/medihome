'use client';

import { useState } from 'react';
import { PageHeader, Panel, SearchBox, Tabs, ErrorNote } from '@/components/ui';
import MedicineTable from '@/components/MedicineTable';
import { useApi, useDebounced } from '@/lib/hooks';

export default function AdminMedicines() {
  const [q, setQ] = useState('');
  const [low, setLow] = useState('all');
  const query = useDebounced(q);
  const { data, loading, error, reload } = useApi('/admin/medicines', { q: query, low: low === 'low' ? 'true' : undefined });

  return (
    <>
      <PageHeader title="Medicines" description="Live pharmacy stock. The pharmacy team adds and restocks medicines." />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Tabs value={low} onChange={setLow} options={[{ value: 'all', label: 'All medicines' }, { value: 'low', label: 'Needs reorder' }]} />
        <SearchBox value={q} onChange={setQ} placeholder="Search by brand or generic" />
      </div>
      <ErrorNote error={error} onRetry={reload} />
      <Panel padded={false}><MedicineTable rows={data} loading={loading} /></Panel>
    </>
  );
}
