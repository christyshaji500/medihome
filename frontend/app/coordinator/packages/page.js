'use client';

import { useState } from 'react';
import { Plus } from 'lucide-react';
import { Badge, DataTable, Field, Modal, PageHeader, useSubmit } from '@/components/ui';
import { api } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { fmtMoney } from '@/lib/format';

const EMPTY = { name: '', type: 'hourly', unit: 'hour', rate: '', description: '', active: true };
const UNIT_FOR = { hourly: 'hour', '12-hour': 'shift', '24-hour': 'shift', 'live-in': 'day' };

export default function PackagesPage() {
  const { data, loading, reload } = useApi('/care/packages', { all: 'true' });
  const [edit, setEdit] = useState(null);
  const [run, busy] = useSubmit();
  const save = async (e) => {
    e.preventDefault();
    const { _id, createdAt, updatedAt, tenantId, __v, ...body } = edit;  
    body.rate = Number(body.rate);
    if (await run(() => (_id ? api(`/care/packages/${_id}`, { method: 'PATCH', body }) : api('/care/packages', { method: 'POST', body })), { success: 'Package saved' })) { setEdit(null); reload(); }
  };
  return (
    <>
      <PageHeader title="Care packages" description="Hourly visits are billed by hours worked; 12-hour and 24-hour care per shift; live-in care per day." actions={<button className="btn-primary" onClick={() => setEdit(EMPTY)}><Plus className="size-4" /> Add package</button>} />
      <div className="panel">
        <DataTable loading={loading} rows={data} onRowClick={setEdit} columns={[
          { label: 'Package', render: (p) => <div><p className="font-semibold">{p.name}</p><p className="text-[12.5px] text-muted">{p.description}</p></div> },
          { label: 'Type', render: (p) => p.type },
          { label: 'Rate', align: 'right', render: (p) => <span className="font-semibold tabular-nums">{fmtMoney(p.rate)} / {p.unit}</span> },
          { label: '', render: (p) => !p.active && <Badge status="inactive">Hidden</Badge> },
        ]} />
      </div>
      <Modal open={Boolean(edit)} onClose={() => setEdit(null)} title={edit?._id ? edit.name : 'Add package'} footer={<><button className="btn-ghost" onClick={() => setEdit(null)}>Cancel</button><button form="pkg" className="btn-primary" disabled={busy}>Save</button></>}>
        {edit && (
          <form id="pkg" onSubmit={save} className="grid gap-4 sm:grid-cols-2">
            <Field label="Name" name="name" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} required className="sm:col-span-2" />
            <Field as="select" label="Type" name="type" value={edit.type} onChange={(e) => setEdit({ ...edit, type: e.target.value, unit: UNIT_FOR[e.target.value] })}>
              {Object.keys(UNIT_FOR).map((t) => <option key={t} value={t}>{t}</option>)}
            </Field>
            <Field label={`Rate per ${edit.unit} (₹)`} type="number" min="0" name="rate" value={edit.rate} onChange={(e) => setEdit({ ...edit, rate: e.target.value })} required />
            <Field as="textarea" label="Description" name="description" value={edit.description || ''} onChange={(e) => setEdit({ ...edit, description: e.target.value })} className="sm:col-span-2" />
            <label className="flex items-center gap-2 text-[14px]"><input type="checkbox" checked={edit.active} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} /> Available for new assignments</label>
          </form>
        )}
      </Modal>
    </>
  );
}
