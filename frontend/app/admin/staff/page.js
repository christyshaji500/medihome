'use client';

import { useState } from 'react';
import { Plus } from 'lucide-react';
import { PageHeader, Panel, DataTable, Modal, Field, Badge, Avatar, ErrorNote, useSubmit } from '@/components/ui';
import { useApi, useForm } from '@/lib/hooks';
import { api } from '@/lib/api';
import { ROLES } from '@/lib/roles';
import { fmtDateTime } from '@/lib/format';

export default function Staff() {
  const { data, loading, error, reload } = useApi('/admin/staff');
  const [open, setOpen] = useState(false);
  const form = useForm({ name: '', email: '', role: 'op', password: '' });
  const [run, busy] = useSubmit();

  const save = async (e) => {
    e.preventDefault();
    const ok = await run(() => api('/admin/addStaff', { method: 'POST', body: form.values }), { success: (u) => `${u.name} can now log in`, setErrors: form.setErrors });
    if (ok) { setOpen(false); form.reset(); reload(); }
  };

  return (
    <>
      <PageHeader
        title="Staff accounts"
        description="Logins for reception, laboratory and pharmacy. Doctors are added from the Doctors page."
        actions={<button className="btn-primary" onClick={() => setOpen(true)}><Plus className="size-4" /> Add staff</button>}
      />
      <ErrorNote error={error} onRetry={reload} />
      <Panel padded={false}>
        <DataTable
          loading={loading}
          rows={data}
          columns={[
            { label: 'Name', render: (u) => <div className="flex items-center gap-3"><Avatar name={u.name} color={ROLES[u.role].color} /><span className="font-semibold">{u.name}</span></div> },
            { label: 'Workspace', render: (u) => <span className="inline-flex items-center gap-2"><span className="h-2 w-5 rounded-full" style={{ background: ROLES[u.role].color }} />{ROLES[u.role].label}</span> },
            { label: 'Login', render: (u) => <span className="text-[14px]">{u.email || u.username}</span> },
            { label: 'Last login', render: (u) => fmtDateTime(u.lastLoginAt) },
            { label: 'Status', render: (u) => <Badge status={u.isBlocked ? 'blocked' : 'active'} /> },
            { label: '', align: 'right', render: (u) => u.role !== 'admin' && (
              <button className="btn-sm btn-outline" onClick={() => run(() => api(`/admin/blockStaff/${u._id || u.id}`, { method: 'PATCH', body: { blocked: !u.isBlocked } }), { success: u.isBlocked ? 'Unblocked' : 'Blocked and signed out' }).then(reload)}>
                {u.isBlocked ? 'Unblock' : 'Block'}
              </button>
            ) },
          ]}
        />
      </Panel>
      <Modal open={open} onClose={() => setOpen(false)} title="Add staff account" footer={<><button className="btn-ghost" onClick={() => setOpen(false)}>Cancel</button><button form="staff-form" className="btn-primary" disabled={busy}>Create account</button></>}>
        <form id="staff-form" onSubmit={save} className="grid gap-4">
          <Field label="Full name" name="name" value={form.values.name} onChange={form.set('name')} required />
          <Field label="Email" type="email" name="email" value={form.values.email} onChange={form.set('email')} required />
          <Field as="select" label="Workspace" name="role" value={form.values.role} onChange={form.set('role')}>
            <option value="op">Reception</option><option value="lab">Laboratory</option><option value="pharmacy">Pharmacy</option>
          </Field>
          <Field label="Temporary password" name="password" value={form.values.password} onChange={form.set('password')} required minLength={6} />
        </form>
      </Modal>
    </>
  );
}
