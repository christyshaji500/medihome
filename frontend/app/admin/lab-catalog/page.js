'use client';

import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Badge, DataTable, Field, Modal, PageHeader, useSubmit } from '@/components/ui';
import { api } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { fmtMoney } from '@/lib/format';

const EMPTY = { name: '', code: '', sampleType: 'Blood', price: '', turnaroundHours: 24, parameters: [{ parameter: '', unit: '', range: '' }], active: true };

export default function LabCatalogPage() {
  const { data, loading, reload } = useApi('/lab/catalog', { all: 'true' });
  const [edit, setEdit] = useState(null);
  const [run, busy] = useSubmit();
  const setP = (i, k, v) => setEdit((e) => ({ ...e, parameters: e.parameters.map((p, j) => (j === i ? { ...p, [k]: v } : p)) }));

  const save = async (e) => {
    e.preventDefault();
    const body = { ...edit, price: Number(edit.price), turnaroundHours: Number(edit.turnaroundHours), parameters: edit.parameters.filter((p) => p.parameter) };
    delete body._id; delete body.createdAt; delete body.updatedAt; delete body.tenantId; delete body.__v;
    const r = await run(() => (edit._id ? api(`/admin/labCatalog/${edit._id}`, { method: 'PATCH', body }) : api('/admin/labCatalog', { method: 'POST', body })), { success: edit._id ? 'Test updated' : 'Test added' });
    if (r) { setEdit(null); reload(); }
  };

  return (
    <>
      <PageHeader title="Lab tests & prices" description="Doctors order from this list. The price is billed automatically and the parameters become the report template for the lab." actions={<button className="btn-primary" onClick={() => setEdit(EMPTY)}><Plus className="size-4" /> Add test</button>} />
      <div className="panel">
        <DataTable loading={loading} rows={data} onRowClick={(t) => setEdit({ ...EMPTY, ...t, parameters: t.parameters?.length ? t.parameters : EMPTY.parameters })} columns={[
          { label: 'Test', render: (t) => <div><p className="font-semibold">{t.name}</p><p className="font-mono text-[12px] text-muted">{t.code}</p></div> },
          { label: 'Sample', render: (t) => t.sampleType },
          { label: 'Parameters', render: (t) => <span className="text-muted">{t.parameters?.map((p) => p.parameter).join(', ') || '—'}</span> },
          { label: 'Report in', render: (t) => `${t.turnaroundHours} h` },
          { label: 'Price', align: 'right', render: (t) => <span className="font-semibold tabular-nums">{fmtMoney(t.price)}</span> },
          { label: '', render: (t) => !t.active && <Badge status="cancelled">Hidden</Badge> },
        ]} />
      </div>
      <Modal open={Boolean(edit)} onClose={() => setEdit(null)} size="lg" title={edit?._id ? edit.name : 'Add lab test'} footer={<><button className="btn-ghost" onClick={() => setEdit(null)}>Cancel</button><button form="cat" className="btn-primary" disabled={busy}>Save</button></>}>
        {edit && (
          <form id="cat" onSubmit={save} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-4">
              <Field label="Test name" name="name" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} required className="sm:col-span-2" />
              <Field label="Code" name="code" value={edit.code || ''} onChange={(e) => setEdit({ ...edit, code: e.target.value })} />
              <Field label="Sample" name="sampleType" value={edit.sampleType} onChange={(e) => setEdit({ ...edit, sampleType: e.target.value })} />
              <Field label="Price (₹)" type="number" min="0" name="price" value={edit.price} onChange={(e) => setEdit({ ...edit, price: e.target.value })} required />
              <Field label="Report in (hours)" type="number" min="1" name="tat" value={edit.turnaroundHours} onChange={(e) => setEdit({ ...edit, turnaroundHours: e.target.value })} />
              <label className="flex items-end gap-2 pb-3 text-[14px] sm:col-span-2"><input type="checkbox" checked={edit.active} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} /> Doctors can order this test</label>
            </div>
            <div>
              <p className="field-label">Report parameters</p>
              <div className="space-y-2">
                {edit.parameters.map((p, i) => (
                  <div key={i} className="grid grid-cols-[1.4fr_0.8fr_1fr_auto] gap-2">
                    <input className="field" placeholder="Haemoglobin" value={p.parameter} onChange={(e) => setP(i, 'parameter', e.target.value)} aria-label="Parameter" />
                    <input className="field" placeholder="g/dL" value={p.unit} onChange={(e) => setP(i, 'unit', e.target.value)} aria-label="Unit" />
                    <input className="field" placeholder="13–17" value={p.range} onChange={(e) => setP(i, 'range', e.target.value)} aria-label="Normal range" />
                    <button type="button" className="btn-ghost px-2 text-muted" onClick={() => setEdit((x) => ({ ...x, parameters: x.parameters.filter((_, j) => j !== i) }))} aria-label="Remove"><Trash2 className="size-4" /></button>
                  </div>
                ))}
              </div>
              <button type="button" className="btn-sm btn-ghost mt-2" onClick={() => setEdit((x) => ({ ...x, parameters: [...x.parameters, { parameter: '', unit: '', range: '' }] }))}><Plus className="size-4" /> Add parameter</button>
            </div>
          </form>
        )}
      </Modal>
    </>
  );
}
