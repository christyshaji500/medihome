'use client';

import { useEffect, useMemo, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { PageHeader, Panel, Field, useSubmit } from '@/components/ui';
import DoctorDirectory from '@/components/DoctorDirectory';
import SlotPicker from '@/components/SlotPicker';
import { useI18n } from '@/lib/i18n';
import { useApi, useForm } from '@/lib/hooks';
import { api } from '@/lib/api';
import { todayISO } from '@/lib/format';

export default function BookVisit() {
  const router = useRouter();
  const doctors = useApi('/patient/getDoctors');
  const departments = useApi('/patient/getDepartments');
  const { t } = useI18n();
  const form = useForm({ department: '', doctorId: '', preferredDate: todayISO(), preferredSlot: '', type: 'in-person', reason: '' });
  useEffect(() => {
    const dep = new URLSearchParams(window.location.search).get('department');
    if (dep) form.setValues((v) => ({ ...v, department: dep }));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [run, busy] = useSubmit();
  const formRef = useRef(null);

  const options = useMemo(() => (doctors.data || []).filter((d) => !form.values.department || d.department === form.values.department), [doctors.data, form.values.department]);

  const doctor = (doctors.data || []).find((d) => d._id === form.values.doctorId);

  const submit = async (e) => {
    e.preventDefault();
    const ok = await run(() => api('/patient/requestAppointment', { method: 'POST', body: { ...form.values, doctorId: form.values.doctorId || undefined, preferredSlot: form.values.preferredSlot || undefined } }), {
      success: 'Request sent. Reception will confirm your token.',
      setErrors: form.setErrors,
    });
    if (ok) router.push('/patient');
  };

  const pick = (d) => {
    form.setValues((v) => ({ ...v, department: d.department, doctorId: d._id }));
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <>
      <PageHeader title={t('book.title')} description={t('book.subtitle')} />
      <div ref={formRef}>
        <Panel title="Your request" className="mb-8">
          <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field as="select" label={t('book.department')} name="department" value={form.values.department} onChange={(e) => form.setValues((v) => ({ ...v, department: e.target.value, doctorId: '' }))} error={form.errors.department} required>
              <option value="">Choose a department</option>
              {departments.data?.map((d) => <option key={d._id}>{d.departmentName}</option>)}
            </Field>
            <Field as="select" label={t('book.doctor')} name="doctorId" value={form.values.doctorId} onChange={(e) => form.setValues((v) => ({ ...v, doctorId: e.target.value, preferredSlot: '', type: 'in-person' }))}>
              <option value="">Any available doctor</option>
              {options.map((d) => <option key={d._id} value={d._id}>Dr. {d.firstName} {d.lastName}</option>)}
            </Field>
            <Field label={t('book.date')} type="date" name="preferredDate" min={todayISO()} value={form.values.preferredDate} onChange={(e) => form.setValues((v) => ({ ...v, preferredDate: e.target.value, preferredSlot: '' }))} required />
            <Field as="select" label="Visit type" name="type" value={form.values.type} onChange={form.set('type')}>
              <option value="in-person">{t('book.inPerson')}</option>
              <option value="video" disabled={!doctor?.videoConsultation}>{t('book.video')}{doctor && !doctor.videoConsultation ? ' (not offered)' : !doctor ? ' (choose a doctor)' : ''}</option>
            </Field>
            <div className="sm:col-span-2 lg:col-span-3">
              <SlotPicker doctorId={form.values.doctorId} date={form.values.preferredDate} value={form.values.preferredSlot} onChange={(v) => form.setValues((x) => ({ ...x, preferredSlot: v }))} label={t('book.time')} />
            </div>
            <Field label={t('book.reason')} name="reason" value={form.values.reason} onChange={form.set('reason')} placeholder="Recurring headache" className="sm:col-span-2 lg:col-span-4" />
            <div className="flex justify-end sm:col-span-2 lg:col-span-4">
              <button className="btn btn-primary bg-band-patient hover:bg-band-patient/90" disabled={busy}>{t('book.send')}</button>
            </div>
          </form>
        </Panel>
      </div>
      <h2 className="mb-4 text-[24px] font-semibold">Our doctors</h2>
      <DoctorDirectory doctors={doctors.data} departments={departments.data} loading={doctors.loading}
        action={(d) => <button className="btn-sm btn-outline w-full" onClick={() => pick(d)}>Request Dr. {d.firstName}</button>} />
    </>
  );
}
