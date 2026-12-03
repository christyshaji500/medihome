'use client';

import { useState } from 'react';
import { UserPlus, Users, CalendarPlus, Pencil, MessageSquareText } from 'lucide-react';
import { PageHeader, Panel, DataTable, SearchBox, Modal, Badge, EmptyState, ErrorNote, ConfirmButton, Spinner, useSubmit } from '@/components/ui';
import PatientForm, { EMPTY_PATIENT } from '@/components/PatientForm';
import BookAppointmentModal from '@/components/BookAppointmentModal';
import { useApi, useDebounced, useForm } from '@/lib/hooks';
import { api } from '@/lib/api';
import { fmtDate, fullName } from '@/lib/format';
import Link from 'next/link';

export default function OpPatients() {
  const [q, setQ] = useState('');
  const query = useDebounced(q);
  const { data, loading, error, reload } = useApi('/op/patientList', { q: query });
  const [editing, setEditing] = useState(null); // null | 'new' | patient
  const [viewing, setViewing] = useState(null);
  const [booking, setBooking] = useState(null);
  const form = useForm(EMPTY_PATIENT);
  const [run, busy] = useSubmit();
  const detail = useApi(viewing ? `/op/patientDetails/${viewing._id}` : null);

  const openNew = () => { form.reset(EMPTY_PATIENT); setEditing('new'); };
  const openEdit = (p) => { form.reset({ ...EMPTY_PATIENT, ...p, password: '' }); setEditing(p); setViewing(null); };

  const save = async (e) => {
    e.preventDefault();
    const isNew = editing === 'new';
    const saved = await run(
      () => (isNew ? api('/op/addPatient', { method: 'POST', body: form.values }) : api(`/op/editPatient/${editing._id}`, { method: 'PATCH', body: form.values })),
      { success: (p) => (isNew ? `${fullName(p)} registered as ${p.patientNo}` : 'Patient updated'), setErrors: form.setErrors }
    );
    if (saved) { setEditing(null); reload(); if (isNew) setBooking(saved); }
  };

  const remove = (p) => run(() => api(`/op/DeletePatient/${p._id}`, { method: 'DELETE' }), { success: `${fullName(p)} deleted` }).then(() => { setViewing(null); reload(); });

  return (
    <>
      <PageHeader title="Patients" description="Register walk-ins, update details and book them in." actions={<button className="btn-primary" onClick={openNew}><UserPlus className="size-4" /> Register patient</button>} />
      <div className="mb-4 flex justify-end"><SearchBox value={q} onChange={setQ} placeholder="Name, phone or MH number" /></div>
      <ErrorNote error={error} onRetry={reload} />
      <Panel padded={false}>
        <DataTable
          loading={loading}
          rows={data}
          onRowClick={setViewing}
          empty={<EmptyState icon={Users} title={q ? 'No patients match that search' : 'No patients yet'} action={<button className="btn-primary" onClick={openNew}>Register patient</button>} />}
          columns={[
            { label: 'MH no.', render: (p) => <span className="font-mono text-[13px]">{p.patientNo}</span> },
            { label: 'Name', render: (p) => <span className="font-semibold">{fullName(p)}</span> },
            { label: 'Age / sex', render: (p) => `${p.age ?? '—'} / ${p.gender ? p.gender[0].toUpperCase() : '—'}` },
            { label: 'Phone', key: 'phoneNumber' },
            { label: 'Blood', key: 'bloodGroup' },
            { label: 'Registered', render: (p) => fmtDate(p.createdAt) },
            { label: '', align: 'right', render: (p) => <button className="btn-sm btn-outline" onClick={(e) => { e.stopPropagation(); setBooking(p); }}><CalendarPlus className="size-4" /> Book</button> },
          ]}
        />
      </Panel>

      <Modal
        open={!!editing}
        onClose={() => setEditing(null)}
        size="lg"
        title={editing === 'new' ? 'Register patient' : 'Edit patient'}
        description={editing === 'new' ? 'They get an MH number straight away. You can book them in next.' : editing?.patientNo}
        footer={<><button className="btn-ghost" onClick={() => setEditing(null)}>Cancel</button><button form="patient-form" className="btn-primary" disabled={busy}>{editing === 'new' ? 'Register patient' : 'Save changes'}</button></>}
      >
        <PatientForm id="patient-form" form={form} onSubmit={save} withLogin={editing === 'new'} />
      </Modal>

      <Modal open={!!viewing} onClose={() => setViewing(null)} size="lg" title={viewing ? fullName(viewing) : ''} description={viewing?.patientNo}>
        {detail.loading || !detail.data ? <Spinner /> : (
          <div className="space-y-5">
            <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-[14.5px] sm:grid-cols-3">
              {[['Age', detail.data.age], ['Gender', detail.data.gender], ['Blood group', detail.data.bloodGroup], ['Phone', detail.data.phoneNumber], ['Email', detail.data.email], ['Weight', detail.data.weight], ['Address', detail.data.address], ['Allergies', detail.data.allergies], ['Emergency contact', detail.data.emergencyContact]].map(([k, v]) => (
                <div key={k}><dt className="text-[12.5px] text-muted">{k}</dt><dd className="capitalize-first">{v || '—'}</dd></div>
              ))}
            </dl>
            <div>
              <p className="mb-2 font-semibold">Appointments</p>
              {!detail.data.appointments.length ? <p className="text-[14px] text-muted">No appointments yet.</p> : (
                <ul className="divide-y divide-line/70 rounded-[12px] border border-line">
                  {detail.data.appointments.map((a) => (
                    <li key={a._id} className="flex items-center justify-between px-4 py-2.5 text-[14px]">
                      <span>{fmtDate(a.date)} · {a.doctorName} <span className="text-muted">({a.department})</span></span>
                      <Badge status={a.status} />
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="flex flex-wrap justify-between gap-2 border-t border-line/70 pt-4">
              <ConfirmButton onConfirm={() => remove(viewing)} confirmLabel="Delete this patient?" className="btn-sm btn-ghost text-alert">Delete patient</ConfirmButton>
              <div className="flex flex-wrap gap-2">
                <Link href={`/op/messages?patient=${viewing._id}`} className="btn-sm btn-outline"><MessageSquareText className="size-4" /> Message</Link>
                <button className="btn-sm btn-outline" onClick={() => openEdit(detail.data)}><Pencil className="size-4" /> Edit</button>
                <button className="btn-sm btn-primary" onClick={() => { setBooking(detail.data); setViewing(null); }}><CalendarPlus className="size-4" /> Book appointment</button>
              </div>
            </div>
          </div>
        )}
      </Modal>

      <BookAppointmentModal open={!!booking} onClose={() => setBooking(null)} initialPatient={booking} />
    </>
  );
}
