'use client';

import { useState } from 'react';
import { Plus, Truck } from 'lucide-react';
import { Badge, DataTable, EmptyState, Field, Modal, PageHeader, useSubmit } from '@/components/ui';
import { api } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { useAuth } from '@/lib/auth';
import { can } from '@/lib/roles';

const EMPTY = { name: '', contactPerson: '', phone: '', email: '', gstin: '', address: '', active: true };

export default function SuppliersPage() {
  const { user } = useAuth();
  const { data, loading, reload } = useApi('/pharmacy/suppliers');
  const [edit, setEdit] = useState(null);
  const [run, busy] = useSubmit();
  const editable = can(user, 'pharmacy.purchase');
  const save = async (e) => {
    e.preventDefault();
    const { _id, createdAt, updatedAt, tenantId, __v, ...body } = edit;  
    if (await run(() => (_id ? api(`/pharmacy/suppliers/${_id}`, { method: 'PATCH', body }) : api('/pharmacy/suppliers', { method: 'POST', body })), { success: _id ? 'Supplier updated' : 'Supplier added' })) { setEdit(null); reload(); }
  };
  const set = (k) => (e) => setEdit({ ...edit, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  return (
    <>
      <PageHeader title="Suppliers" description="Distributors you order medicines from." actions={editable && <button className="btn-primary" onClick={() => setEdit(EMPTY)}><Plus className="size-4" /> Add supplier</button>} />
      <div className="panel">
        <DataTable loading={loading} rows={data} onRowClick={editable ? setEdit : undefined} empty={<EmptyState icon={Truck} title="No suppliers yet" />} columns={[
          { label: 'Supplier', render: (s) => <div><p className="font-semibold">{s.name}</p><p className="text-[12.5px] text-muted">{s.address}</p></div> },
          { label: 'Contact', render: (s) => <div className="text-[13.5px]"><p>{s.contactPerson}</p><p className="text-muted">{s.phone} {s.email && `· ${s.email}`}</p></div> },
          { label: 'GSTIN', render: (s) => <span className="font-mono text-[12.5px]">{s.gstin || '—'}</span> },
          { label: '', render: (s) => <Badge status={s.active ? 'active' : 'inactive'}>{s.active ? 'Active' : 'Inactive'}</Badge> },
        ]} />
      </div>
      <Modal open={Boolean(edit)} onClose={() => setEdit(null)} title={edit?._id ? edit.name : 'Add supplier'} footer={<><button className="btn-ghost" onClick={() => setEdit(null)}>Cancel</button><button form="sup" className="btn-primary" disabled={busy}>Save</button></>}>
        {edit && (
          <form id="sup" onSubmit={save} className="grid gap-4 sm:grid-cols-2">
            <Field label="Name" name="name" value={edit.name} onChange={set('name')} required className="sm:col-span-2" />
            <Field label="Contact person" name="contactPerson" value={edit.contactPerson || ''} onChange={set('contactPerson')} />
            <Field label="Phone" name="phone" value={edit.phone || ''} onChange={set('phone')} />
            <Field label="Email" type="email" name="email" value={edit.email || ''} onChange={set('email')} />
            <Field label="GSTIN" name="gstin" value={edit.gstin || ''} onChange={set('gstin')} />
            <Field as="textarea" label="Address" name="address" value={edit.address || ''} onChange={set('address')} className="sm:col-span-2" />
            <label className="flex items-center gap-2 text-[14px]"><input type="checkbox" checked={edit.active} onChange={set('active')} /> Active</label>
          </form>
        )}
      </Modal>
    </>
  );
}
