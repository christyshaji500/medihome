'use client';

import { useState } from 'react';
import { Building2, Plus } from 'lucide-react';
import { PageHeader, Panel, Modal, Field, ConfirmButton, EmptyState, Spinner, ErrorNote, useSubmit } from '@/components/ui';
import { useApi, useForm } from '@/lib/hooks';
import { api } from '@/lib/api';

export default function Departments() {
  const { data, loading, error, reload } = useApi('/admin/department');
  const [open, setOpen] = useState(false);
  const form = useForm({ departmentName: '', description: '', floor: '' });
  const [run, busy] = useSubmit();

  const save = async (e) => {
    e.preventDefault();
    const ok = await run(() => api('/admin/addDepartment', { method: 'POST', body: form.values }), { success: 'Department added', setErrors: form.setErrors });
    if (ok) { setOpen(false); form.reset(); reload(); }
  };

  return (
    <>
      <PageHeader
        title="Departments"
        description="Doctors are assigned to a department, and patients book by department."
        actions={<button className="btn-primary" onClick={() => setOpen(true)}><Plus className="size-4" /> Add department</button>}
      />
      <ErrorNote error={error} onRetry={reload} />
      {loading && !data ? <Spinner /> : !data?.length ? (
        <Panel><EmptyState icon={Building2} title="No departments yet" action={<button className="btn-primary" onClick={() => setOpen(true)}>Add the first department</button>}>Start with the departments your OP runs every day.</EmptyState></Panel>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {data.map((d) => (
            <article key={d._id} className="panel flex flex-col p-5">
              <div className="flex items-start justify-between gap-3">
                <h2 className="text-[20px] font-semibold">{d.departmentName}</h2>
                <span className="rounded-full bg-scrub-tint px-2.5 py-1 text-[12.5px] font-semibold text-scrub tabular-nums">
                  {d.doctorCount} {d.doctorCount === 1 ? 'doctor' : 'doctors'}
                </span>
              </div>
              <p className="mt-1.5 flex-1 text-[14.5px] text-muted">{d.description || 'No description'}</p>
              <div className="mt-5 flex items-center justify-between text-[13.5px] text-muted">
                <span>{d.floor || 'Floor not set'}</span>
                <ConfirmButton onConfirm={() => run(() => api(`/admin/department/${d._id}`, { method: 'DELETE' }), { success: 'Department removed' }).then(reload)} confirmLabel="Remove?">
                  Remove
                </ConfirmButton>
              </div>
            </article>
          ))}
        </div>
      )}

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Add department"
        footer={<><button className="btn-ghost" onClick={() => setOpen(false)}>Cancel</button><button form="dept-form" className="btn-primary" disabled={busy}>Add department</button></>}
      >
        <form id="dept-form" onSubmit={save} className="grid gap-4">
          <Field label="Department name" name="departmentName" value={form.values.departmentName} onChange={form.set('departmentName')} error={form.errors.departmentName} required placeholder="Oncology" />
          <Field as="textarea" label="What it covers" name="description" value={form.values.description} onChange={form.set('description')} placeholder="Cancer diagnosis and treatment" />
          <Field label="Floor or block" name="floor" value={form.values.floor} onChange={form.set('floor')} placeholder="3rd floor, Block B" />
        </form>
      </Modal>
    </>
  );
}
