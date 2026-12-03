'use client';

import { useEffect } from 'react';
import { PageHeader, Panel, Spinner, ErrorNote, useSubmit } from '@/components/ui';
import AbhaPanel from '@/components/AbhaPanel';
import PatientForm, { EMPTY_PATIENT } from '@/components/PatientForm';
import { useApi, useForm } from '@/lib/hooks';
import { api } from '@/lib/api';

export default function MyDetails() {
  const { data, loading, error, reload } = useApi('/patient/Myprofile');
  const form = useForm(EMPTY_PATIENT);
  const [run, busy] = useSubmit();

  useEffect(() => {
    if (data?.patient) form.reset({ ...EMPTY_PATIENT, ...data.patient, dob: data.patient.dob?.slice(0, 10) || '' });
  }, [data]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async (e) => {
    e.preventDefault();
    const { email, password, ...body } = form.values;  
    const ok = await run(() => api('/patient/addDetails', { method: 'POST', body }), { success: 'Details saved', setErrors: form.setErrors });
    if (ok) reload();
  };

  return (
    <>
      <PageHeader title="My details" description="Keep these up to date. Your doctor sees them before each consultation." />
      <ErrorNote error={error} onRetry={reload} />
      {loading && !data ? <Spinner /> : (
        <Panel className="max-w-3xl">
          <PatientForm id="details-form" form={form} onSubmit={save} patientSide />
          <div className="mt-6 flex items-center justify-between border-t border-line/70 pt-5">
            <p className="text-[13.5px] text-muted">Signed in as {data?.patient?.email}</p>
            <button form="details-form" className="btn btn-primary bg-band-patient hover:bg-band-patient/90" disabled={busy}>Save details</button>
          </div>
        </Panel>
      )}
      {data?.patient && <div className="mt-6 max-w-3xl"><AbhaPanel patient={data.patient} onLinked={reload} /></div>}
    </>
  );
}
