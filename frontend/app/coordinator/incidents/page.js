'use client';

import { useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Badge, DataTable, EmptyState, Field, Modal, PageHeader, Tabs, useSubmit } from '@/components/ui';
import { api } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { useLiveRefresh } from '@/lib/realtime';
import { fmtDateTime } from '@/lib/format';

export default function IncidentsPage() {
  const [status, setStatus] = useState('open,acknowledged');
  const { data, loading, reload, setData } = useApi('/care/incidents', { status });
  const [open, setOpen] = useState(null);
  const [note, setNote] = useState('');
  const [run, busy] = useSubmit();
  useLiveRefresh('care', reload);
  const update = async (body) => {
    const r = await run(() => api(`/care/incidents/${open._id}`, { method: 'PATCH', body }), { success: body.status ? `Incident ${body.status}` : 'Note added' });
    if (r) { setOpen(r); setNote(''); setData((x) => x?.map((i) => (i._id === r._id ? r : i))); }
  };
  return (
    <>
      <PageHeader title="Incidents" description="Falls, medical emergencies and other problems reported by caregivers. High and critical ones also alert the patient's family." />
      <div className="mb-4"><Tabs value={status} onChange={setStatus} options={[{ value: 'open,acknowledged', label: 'Open' }, { value: 'resolved', label: 'Resolved' }, { value: '', label: 'All' }]} /></div>
      <div className="panel">
        <DataTable loading={loading} rows={data} onRowClick={setOpen} empty={<EmptyState icon={AlertTriangle} title="No incidents" />} columns={[
          { label: 'Reported', render: (i) => <span className="text-[13px]">{fmtDateTime(i.createdAt)}</span> },
          { label: 'Patient', render: (i) => <span className="font-semibold">{i.patientName}</span> },
          { label: 'Type', render: (i) => <span className="capitalize">{i.type}</span> },
          { label: 'Severity', render: (i) => <Badge status={i.severity}>{i.severity}</Badge> },
          { label: 'By', render: (i) => i.caregiverName },
          { label: 'Status', render: (i) => <Badge status={i.status}>{i.status}</Badge> },
        ]} />
      </div>
      <Modal open={Boolean(open)} onClose={() => setOpen(null)} title={open ? `${open.type[0].toUpperCase() + open.type.slice(1)} — ${open.patientName}` : ''} description={open ? `${fmtDateTime(open.createdAt)} · reported by ${open.caregiverName}` : ''}>
        {open && (
          <div className="space-y-4">
            <div className="flex gap-2"><Badge status={open.severity}>{open.severity}</Badge><Badge status={open.status}>{open.status}</Badge></div>
            <p className="rounded-[12px] bg-paper p-3 text-[14.5px]">{open.description}</p>
            {open.notes?.length > 0 && <ul className="space-y-1.5 text-[14px]">{open.notes.map((n, k) => <li key={k}><span className="text-muted">{fmtDateTime(n.at)} · {n.by}:</span> {n.text}</li>)}</ul>}
            {open.status !== 'resolved' && (
              <>
                <Field as="textarea" label="Add a note" name="note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Called family, doctor advised…" />
                <div className="flex flex-wrap justify-end gap-2">
                  {note && <button className="btn-outline" disabled={busy} onClick={() => update({ note })}>Save note</button>}
                  {open.status === 'open' && <button className="btn-outline" disabled={busy} onClick={() => update({ status: 'acknowledged', note: note || undefined })}>Acknowledge</button>}
                  <button className="btn-primary" disabled={busy} onClick={() => update({ status: 'resolved', note: note || undefined })}>Mark resolved</button>
                </div>
              </>
            )}
          </div>
        )}
      </Modal>
    </>
  );
}
