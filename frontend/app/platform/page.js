'use client';

import { useState } from 'react';
import { Hospital, Plus } from 'lucide-react';
import { Badge, DataTable, EmptyState, Field, Modal, PageHeader, useSubmit } from '@/components/ui';
import { api } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { fmtDate } from '@/lib/format';

const EMPTY = { code: '', name: '', city: '', phone: '', adminName: '', adminUsername: '', adminPassword: '' };

/** Platform owner: every hospital/branch (tenant) on this installation. Data is fully separated per tenant. */
export default function PlatformPage() {
  const { data, loading, reload } = useApi('/platform/tenants');
  const [form, setForm] = useState(null);
  const [run, busy] = useSubmit();
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const create = async (e) => {
    e.preventDefault();
    if (await run(() => api('/platform/tenants', { method: 'POST', body: form }), { success: `${form.name} created. Its admin can log in now.` })) { setForm(null); reload(); }
  };
  const toggle = (t) => run(() => api(`/platform/tenants/${t._id}`, { method: 'PATCH', body: { active: !t.active } }), { success: t.active ? `${t.name} suspended` : `${t.name} re-activated` }).then(reload);
  return (
    <>
      <PageHeader title="Hospitals" description="Each hospital or branch is a separate tenant: its patients, staff, bills and records are never visible to another. New hospitals get default departments, wards, lab tests and care packages." actions={<button className="btn-primary" onClick={() => setForm(EMPTY)}><Plus className="size-4" /> Add hospital</button>} />
      <div className="panel">
        <DataTable loading={loading} rows={data} empty={<EmptyState icon={Hospital} title="No hospitals" />} columns={[
          { label: 'Hospital', render: (t) => <div><p className="font-semibold">{t.name}</p><p className="font-mono text-[12px] text-muted">{t._id}</p></div> },
          { label: 'City', render: (t) => t.city || '—' },
          { label: 'Users', align: 'right', render: (t) => <span className="tabular-nums">{t.users}</span> },
          { label: 'Patients', align: 'right', render: (t) => <span className="tabular-nums">{t.patients}</span> },
          { label: 'Since', render: (t) => fmtDate(t.createdAt) },
          { label: 'Status', render: (t) => <Badge status={t.active ? 'active' : 'blocked'}>{t.active ? 'Active' : 'Suspended'}</Badge> },
          { label: '', align: 'right', render: (t) => <div className="flex justify-end gap-2"><a className="btn-sm btn-ghost" href={`/display/${t._id}`} target="_blank" rel="noreferrer">TV display</a>{t._id !== 'main' && <button className={`btn-sm btn-outline ${t.active ? 'text-alert' : ''}`} onClick={() => toggle(t)}>{t.active ? 'Suspend' : 'Activate'}</button>}</div> },
        ]} />
      </div>
      <Modal open={Boolean(form)} onClose={() => setForm(null)} title="Add hospital" footer={<><button className="btn-ghost" onClick={() => setForm(null)}>Cancel</button><button form="tenant" className="btn-primary" disabled={busy}>Create hospital</button></>}>
        {form && (
          <form id="tenant" onSubmit={create} className="grid gap-4 sm:grid-cols-2">
            <Field label="Hospital name" name="name" value={form.name} onChange={set('name')} required className="sm:col-span-2" placeholder="Medihome Thrissur" />
            <Field label="Code" name="code" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') })} required hint="Short id, e.g. thrissur" />
            <Field label="City" name="city" value={form.city} onChange={set('city')} />
            <Field label="Admin's name" name="adminName" value={form.adminName} onChange={set('adminName')} required />
            <Field label="Admin username" name="adminUsername" value={form.adminUsername} onChange={set('adminUsername')} required />
            <Field label="Admin password" type="password" name="adminPassword" value={form.adminPassword} onChange={set('adminPassword')} required minLength={8} className="sm:col-span-2" />
          </form>
        )}
      </Modal>
    </>
  );
}
