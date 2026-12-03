'use client';

import { useState } from 'react';
import { Plus, ScanFace, Star } from 'lucide-react';
import { Avatar, Badge, ConfirmButton, DataTable, EmptyState, Field, Modal, PageHeader, useSubmit } from '@/components/ui';
import { api } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { fmtMoney } from '@/lib/format';

const EMPTY = { name: '', email: '', phone: '', gender: 'female', qualification: '', skills: '', languages: 'Malayalam, English', experienceYears: '', payRatePerHour: '', password: '', verified: false };
const list = (s) => (Array.isArray(s) ? s : String(s || '').split(',').map((x) => x.trim()).filter(Boolean));

export default function CaregiversPage() {
  const { data, loading, reload } = useApi('/care/caregivers');
  const [edit, setEdit] = useState(null);
  const [run, busy] = useSubmit();
  const set = (k) => (e) => setEdit({ ...edit, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const save = async (e) => {
    e.preventDefault();
    const body = { ...edit, skills: list(edit.skills), languages: list(edit.languages), experienceYears: edit.experienceYears ? Number(edit.experienceYears) : undefined, payRatePerHour: edit.payRatePerHour ? Number(edit.payRatePerHour) : undefined };
    ['_id', 'createdAt', 'updatedAt', 'tenantId', '__v', 'photoUrl', 'faceRegistered', 'rating', 'userId', 'photoFileId', 'faceRegisteredAt'].forEach((k) => delete body[k]);
    if (edit._id) delete body.password;
    const ok = await run(() => (edit._id ? api(`/care/caregivers/${edit._id}`, { method: 'PATCH', body }) : api('/care/caregivers', { method: 'POST', body })), { success: edit._id ? 'Caregiver updated' : `${edit.name} can now log in to the caregiver app` });
    if (ok) { setEdit(null); reload(); }
  };
  return (
    <>
      <PageHeader title="Caregivers" description="Home nurses and attendants. Each one registers their face once in the caregiver app; every check-in selfie is compared with it." actions={<button className="btn-primary" onClick={() => setEdit(EMPTY)}><Plus className="size-4" /> Add caregiver</button>} />
      <div className="panel">
        <DataTable loading={loading} rows={data} onRowClick={(c) => setEdit({ ...EMPTY, ...c, skills: (c.skills || []).join(', '), languages: (c.languages || []).join(', ') })} empty={<EmptyState title="No caregivers yet" />} columns={[
          { label: 'Caregiver', render: (c) => (
            <div className="flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {c.photoUrl ? <img src={c.photoUrl} alt="" className="size-10 rounded-full object-cover" /> : <Avatar name={c.name} color="#C2410C" size={40} />}
              <div><p className="font-semibold">{c.name}</p><p className="text-[12.5px] text-muted">{c.qualification}{c.experienceYears ? ` · ${c.experienceYears} yrs` : ''}</p></div>
            </div>
          ) },
          { label: 'Contact', render: (c) => <div className="text-[13px]"><p>{c.phone}</p><p className="text-muted">{c.email}</p></div> },
          { label: 'Languages', render: (c) => <span className="text-[13px]">{c.languages?.join(', ')}</span> },
          { label: 'Rating', render: (c) => (c.rating?.count ? <span className="inline-flex items-center gap-1"><Star className="size-3.5 fill-amber text-amber" />{c.rating.avg} <span className="text-muted">({c.rating.count})</span></span> : <span className="text-muted">—</span>) },
          { label: 'Face', render: (c) => (c.faceRegistered ? <Badge status="active">Registered</Badge> : <Badge status="pending">Not yet</Badge>) },
          { label: 'Status', render: (c) => <div className="flex gap-1"><Badge status={c.status}>{c.status}</Badge>{c.verified && <Badge status="approved">Verified</Badge>}</div> },
        ]} />
      </div>
      <Modal open={Boolean(edit)} onClose={() => setEdit(null)} size="lg" title={edit?._id ? edit.name : 'Add caregiver'} footer={<><button className="btn-ghost" onClick={() => setEdit(null)}>Cancel</button><button form="cg" className="btn-primary" disabled={busy}>Save</button></>}>
        {edit && (
          <form id="cg" onSubmit={save} className="grid gap-4 sm:grid-cols-2">
            <Field label="Full name" name="name" value={edit.name} onChange={set('name')} required />
            <Field as="select" label="Gender" name="gender" value={edit.gender || ''} onChange={set('gender')}><option value="female">Female</option><option value="male">Male</option><option value="other">Other</option></Field>
            <Field label="Email (login)" type="email" name="email" value={edit.email} onChange={set('email')} required disabled={Boolean(edit._id)} />
            <Field label="Phone" name="phone" value={edit.phone} onChange={set('phone')} required />
            <Field label="Qualification" name="qualification" value={edit.qualification || ''} onChange={set('qualification')} placeholder="GNM nurse, trained attendant" />
            <Field label="Experience (years)" type="number" name="experienceYears" value={edit.experienceYears || ''} onChange={set('experienceYears')} />
            <Field label="Skills" name="skills" value={edit.skills} onChange={set('skills')} hint="Comma separated — injections, wound dressing, dementia care" className="sm:col-span-2" />
            <Field label="Languages" name="languages" value={edit.languages} onChange={set('languages')} />
            <Field label="Pay rate per hour (₹)" type="number" name="payRatePerHour" value={edit.payRatePerHour || ''} onChange={set('payRatePerHour')} />
            {!edit._id && <Field label="Temporary password" type="password" name="password" value={edit.password} onChange={set('password')} required minLength={6} />}
            {edit._id && <Field as="select" label="Status" name="status" value={edit.status} onChange={set('status')}><option value="active">Active</option><option value="inactive">Inactive (cannot log in)</option></Field>}
            <label className="flex items-center gap-2 text-[14px] sm:col-span-2"><input type="checkbox" checked={edit.verified} onChange={set('verified')} /> ID and police verification checked</label>
            {edit._id && edit.faceRegistered && (
              <div className="flex items-center justify-between rounded-[12px] bg-paper p-3 sm:col-span-2">
                <span className="flex items-center gap-2 text-[14px]"><ScanFace className="size-4" /> Face registered. Reset it if the caregiver needs to enrol again.</span>
                <ConfirmButton confirmLabel="Reset face?" onConfirm={() => run(() => api(`/care/caregivers/${edit._id}/face`, { method: 'DELETE' }), { success: 'Face reset' }).then(() => { setEdit(null); reload(); })}>Reset face</ConfirmButton>
              </div>
            )}
          </form>
        )}
      </Modal>
    </>
  );
}
