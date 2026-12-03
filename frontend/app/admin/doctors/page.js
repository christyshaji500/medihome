'use client';

import { useMemo, useState } from 'react';
import { Plus, Stethoscope } from 'lucide-react';
import { PageHeader, Panel, Modal, Field, DataTable, Badge, Avatar, SearchBox, EmptyState, ErrorNote, Tabs, useSubmit } from '@/components/ui';
import ScheduleEditor from '@/components/ScheduleEditor';
import { useApi, useForm } from '@/lib/hooks';
import { api } from '@/lib/api';

const EMPTY = { firstName: '', lastName: '', gender: 'male', dob: '', email: '', phoneNumber: '', department: '', qualification: '', experienceYears: '', consultationFee: '500', password: '' };

export default function Doctors() {
  const doctors = useApi('/admin/getdoctorDetails');
  const departments = useApi('/admin/department');
  const [q, setQ] = useState('');
  const [tab, setTab] = useState('all');
  const [open, setOpen] = useState(false);
  const form = useForm(EMPTY);
  const [run, busy] = useSubmit();

  const rows = useMemo(() => (doctors.data || []).filter((d) => {
    if (tab === 'blocked' && !d.isBlocked) return false;
    if (tab !== 'all' && tab !== 'blocked' && d.department !== tab) return false;
    return !q || `${d.firstName} ${d.lastName} ${d.department} ${d.email}`.toLowerCase().includes(q.toLowerCase());
  }), [doctors.data, q, tab]);

  const save = async (e) => {
    e.preventDefault();
    const ok = await run(() => api('/admin/addDoctor', { method: 'POST', body: { ...form.values, experienceYears: Number(form.values.experienceYears) || undefined, consultationFee: Number(form.values.consultationFee) } }), {
      success: (d) => `Dr. ${d.firstName} can now log in with ${d.email}`,
      setErrors: form.setErrors,
    });
    if (ok) { setOpen(false); form.reset(); doctors.reload(); }
  };

  const toggleBlock = (d) =>
    run(() => api(`/admin/blockDoctor/${d._id}`, { method: 'PATCH', body: { blocked: !d.isBlocked } }), {
      success: d.isBlocked ? `Dr. ${d.firstName} unblocked` : `Dr. ${d.firstName} blocked and signed out`,
    }).then(doctors.reload);

  const [timings, setTimings] = useState(null);
  const depts = departments.data || [];
  const blockedCount = (doctors.data || []).filter((d) => d.isBlocked).length;

  return (
    <>
      <PageHeader
        title="Doctors & timings"
        description="Adding a doctor also creates their login. Weekly OP timings decide which appointment slots patients and reception can book. Blocking signs them out everywhere."
        actions={<button className="btn-primary" onClick={() => setOpen(true)}><Plus className="size-4" /> Add doctor</button>}
      />
      <ErrorNote error={doctors.error} onRetry={doctors.reload} />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Tabs value={tab} onChange={setTab} options={[{ value: 'all', label: 'All', count: doctors.data?.length }, ...depts.slice(0, 4).map((d) => ({ value: d.departmentName, label: d.departmentName })), { value: 'blocked', label: 'Blocked', count: blockedCount }]} />
        <SearchBox value={q} onChange={setQ} placeholder="Search doctors" />
      </div>
      <Panel padded={false}>
        <DataTable
          loading={doctors.loading}
          rows={rows}
          empty={<EmptyState icon={Stethoscope} title={q ? 'No doctors match that search' : 'No doctors yet'}>Add a doctor and they can log in straight away.</EmptyState>}
          columns={[
            { label: 'Doctor', render: (d) => (
              <div className="flex items-center gap-3">
                <Avatar name={`${d.firstName} ${d.lastName}`} color={d.isBlocked ? '#8A9995' : '#1E7A6B'} />
                <div>
                  <p className="font-semibold">Dr. {d.firstName} {d.lastName}</p>
                  <p className="text-[13px] text-muted">{d.qualification || '—'}</p>
                </div>
              </div>
            ) },
            { label: 'Department', key: 'department' },
            { label: 'Contact', render: (d) => <div className="text-[13.5px]"><p>{d.email}</p><p className="text-muted">{d.phoneNumber}</p></div> },
            { label: 'Experience', render: (d) => (d.experienceYears ? `${d.experienceYears} yrs` : '—') },
            { label: 'Fee', render: (d) => `₹${d.consultationFee}` },
            { label: 'Status', render: (d) => <Badge status={d.isBlocked ? 'blocked' : 'active'} /> },
            { label: '', align: 'right', render: (d) => (
              <div className="flex justify-end gap-2">
              <button className="btn-sm btn-outline" onClick={() => setTimings(d)}>Timings</button>
              <button className={d.isBlocked ? 'btn-sm btn-outline' : 'btn-sm btn-outline text-alert'} onClick={() => toggleBlock(d)}>
                {d.isBlocked ? 'Unblock' : 'Block'}
              </button>
              </div>
            ) },
          ]}
        />
      </Panel>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        size="lg"
        title="Add doctor"
        description="They’ll log in to the Doctor workspace with this email and password."
        footer={<><button className="btn-ghost" onClick={() => setOpen(false)}>Cancel</button><button form="doctor-form" className="btn-primary" disabled={busy}>Add doctor</button></>}
      >
        <form id="doctor-form" onSubmit={save} className="grid gap-4 sm:grid-cols-2">
          <Field label="First name" name="firstName" value={form.values.firstName} onChange={form.set('firstName')} error={form.errors.firstName} required />
          <Field label="Last name" name="lastName" value={form.values.lastName} onChange={form.set('lastName')} />
          <Field as="select" label="Gender" name="gender" value={form.values.gender} onChange={form.set('gender')}>
            <option value="male">Male</option><option value="female">Female</option><option value="other">Other</option>
          </Field>
          <Field label="Date of birth" type="date" name="dob" value={form.values.dob} onChange={form.set('dob')} />
          <Field label="Email" type="email" name="email" value={form.values.email} onChange={form.set('email')} error={form.errors.email} required />
          <Field label="Phone number" type="tel" name="phoneNumber" value={form.values.phoneNumber} onChange={form.set('phoneNumber')} error={form.errors.phoneNumber} required />
          <Field as="select" label="Department" name="department" value={form.values.department} onChange={form.set('department')} error={form.errors.department} required>
            <option value="">Choose a department</option>
            {depts.map((d) => <option key={d._id} value={d.departmentName}>{d.departmentName}</option>)}
          </Field>
          <Field label="Qualification" name="qualification" value={form.values.qualification} onChange={form.set('qualification')} placeholder="MBBS, MD" />
          <Field label="Experience (years)" type="number" min="0" name="experienceYears" value={form.values.experienceYears} onChange={form.set('experienceYears')} />
          <Field label="Consultation fee (₹)" type="number" min="0" name="consultationFee" value={form.values.consultationFee} onChange={form.set('consultationFee')} />
          <Field label="Temporary password" type="text" name="password" value={form.values.password} onChange={form.set('password')} required minLength={6} hint="Share this with the doctor; at least 6 characters" className="sm:col-span-2" />
        </form>
      </Modal>
      <Modal open={Boolean(timings)} onClose={() => setTimings(null)} size="lg" title={`OP timings — Dr. ${timings?.firstName || ''} ${timings?.lastName || ''}`} description="Click a day to add a block. Slots already booked stay booked if you change timings.">
        {timings && <ScheduleEditor doctorId={timings._id} onSaved={() => setTimings(null)} />}
      </Modal>
    </>
  );
}
