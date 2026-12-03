'use client';

import { useEffect, useMemo, useState } from 'react';
import { Modal, Field, useSubmit } from './ui';
import PatientPicker from './PatientPicker';
import SlotPicker from './SlotPicker';
import { useApi } from '@/lib/hooks';
import { api } from '@/lib/api';
import { todayISO } from '@/lib/format';

export default function BookAppointmentModal({ open, onClose, onBooked, initialPatient, request }) {
  const doctors = useApi(open ? '/op/listDoctor' : null);
  const departments = useApi(open ? '/op/departments' : null);
  const [patient, setPatient] = useState(null);
  const [dept, setDept] = useState('');
  const [doctorId, setDoctorId] = useState('');
  const [date, setDate] = useState(todayISO());
  const [slot, setSlot] = useState('');
  const [reason, setReason] = useState('');
  const [type, setType] = useState('in-person');
  const [run, busy] = useSubmit();

  useEffect(() => {
    if (!open) return;
    setPatient(initialPatient || null);
    setDept(request?.department || '');
    setDoctorId(request?.doctorId || '');
    setDate(request?.preferredDate ? request.preferredDate.slice(0, 10) : todayISO());
    setReason(request?.reason || '');
    setSlot(request?.preferredSlot || '');
    setType(request?.type || 'in-person');
  }, [open, initialPatient, request]);

  useEffect(() => {
    if (open && request && !initialPatient) {
      api(`/op/patientDetails/${request.patientId}`).then(setPatient).catch(() => {});
    }
  }, [open, request, initialPatient]);

  const options = useMemo(() => (doctors.data || []).filter((d) => !dept || d.department === dept), [doctors.data, dept]);

  const submit = async (e) => {
    e.preventDefault();
    const appt = await run(() => api('/op/scheduleAppointments', { method: 'POST', body: { patientId: patient._id, doctorId, date, slot: slot || undefined, type, reason, requestId: request?._id } }), {
      success: (a) => (a.type === 'video' ? `Video consultation booked with ${a.doctorName}${a.slot ? ` at ${a.slot}` : ''}` : `Booked with ${a.doctorName}. Token ${String(a.tokenNo).padStart(3, '0')}`),
    });
    if (appt) { onBooked?.(appt); onClose(); }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={request ? 'Schedule online request' : 'Book appointment'}
      description="Free slots come from the doctor's OP timings. Tokens are numbered in order for that doctor and day."
      footer={<><button className="btn-ghost" onClick={onClose}>Cancel</button><button form="book-form" className="btn-primary" disabled={busy || !patient || !doctorId}>Book appointment</button></>}
    >
      <form id="book-form" onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2"><PatientPicker value={patient} onChange={setPatient} /></div>
        <Field as="select" label="Department" name="dept" value={dept} onChange={(e) => { setDept(e.target.value); setDoctorId(''); }}>
          <option value="">All departments</option>
          {departments.data?.map((d) => <option key={d._id}>{d.departmentName}</option>)}
        </Field>
        <Field as="select" label="Doctor" name="doctorId" value={doctorId} onChange={(e) => { setDoctorId(e.target.value); setSlot(''); }} required>
          <option value="">Choose a doctor</option>
          {options.map((d) => <option key={d._id} value={d._id}>Dr. {d.firstName} {d.lastName} — {d.department}</option>)}
        </Field>
        <Field label="Date" type="date" name="date" value={date} min={todayISO()} onChange={(e) => { setDate(e.target.value); setSlot(''); }} required />
        <Field as="select" label="Visit type" name="type" value={type} onChange={(e) => setType(e.target.value)}>
          <option value="in-person">At the hospital (token)</option>
          <option value="video">Video consultation</option>
        </Field>
        <div className="sm:col-span-2"><SlotPicker doctorId={doctorId} date={date} value={slot} onChange={setSlot} /></div>
        <Field as="textarea" label="Reason for visit" name="reason" value={reason} onChange={(e) => setReason(e.target.value)} className="sm:col-span-2" placeholder="Fever for 3 days" />
      </form>
    </Modal>
  );
}
