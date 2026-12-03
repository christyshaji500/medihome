'use client';

import { useMemo, useState } from 'react';
import clsx from 'clsx';
import { BedDouble, Sparkles } from 'lucide-react';
import { Badge, EmptyState, Field, Modal, Panel, Spinner, Tabs, useSubmit } from './ui';
import PatientPicker from './PatientPicker';
import PdfButton from './PdfButton';
import VitalsChart from './VitalsChart';
import { api } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { useAuth } from '@/lib/auth';
import { can } from '@/lib/roles';
import { fmtDateTime, fmtMoney } from '@/lib/format';

const BED_STYLE = {
  available: 'border-ok/40 bg-ok-tint text-ok',
  occupied: 'border-ink/20 bg-ink text-white',
  cleaning: 'border-amber/40 bg-amber-tint text-amber',
  maintenance: 'border-line bg-paper text-muted',
  reserved: 'border-[#2563A8]/30 bg-[#E6EEF8] text-[#2563A8]',
};

/** Ward-by-ward bed grid. onBed(bed) is called when a bed is clicked. */
export function BedMap({ data, onBed, selectable }) {
  if (!data) return <Spinner />;
  if (!data.wards.length) return <EmptyState icon={BedDouble} title="No wards yet">An admin adds wards and beds under Wards & beds.</EmptyState>;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-3 text-[12.5px]">
        {Object.keys(BED_STYLE).map((s) => <span key={s} className="flex items-center gap-1.5 capitalize"><span className={clsx('size-3 rounded-[4px] border', BED_STYLE[s])} />{s}</span>)}
      </div>
      {data.wards.map((w) => (
        <section key={w._id} className="panel p-4">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="font-display text-[17px] font-semibold">{w.name} <span className="text-[13px] font-normal text-muted">· {w.floor} · {fmtMoney(w.dailyRate)}/day</span></h3>
            <span className="text-[13px] text-muted tabular-nums">{w.occupied}/{w.beds.length} occupied</span>
          </div>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-8">
            {w.beds.map((b) => (
              <button
                key={b._id} type="button" onClick={() => onBed?.(b, w)}
                disabled={selectable && !['available', 'reserved'].includes(b.status)}
                className={clsx('rounded-[10px] border px-2 py-2 text-left transition-transform hover:-translate-y-px disabled:cursor-not-allowed disabled:opacity-50', BED_STYLE[b.status])}
                title={b.admission ? `${b.admission.patientName} — ${b.admission.reason}` : b.status}
              >
                <p className="font-mono text-[12.5px] font-semibold">{b.number}</p>
                <p className="truncate text-[11.5px] opacity-80">{b.admission ? b.admission.patientName : b.status}</p>
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

/** Admit a patient: choose patient, doctor, bed. */
export function AdmitModal({ open, onClose, onAdmitted, initialPatient, initialDoctorId }) {
  const beds = useApi(open ? '/ipd/beds' : null);
  const doctors = useApi(open ? '/doctors' : null);
  const [patient, setPatient] = useState(initialPatient || null);
  const [doctorId, setDoctorId] = useState(initialDoctorId || '');
  const [bed, setBed] = useState(null);
  const [reason, setReason] = useState('');
  const [diagnosis, setDiagnosis] = useState('');
  const [run, busy] = useSubmit();
  const submit = async (e) => {
    e.preventDefault();
    const r = await run(() => api('/ipd/admissions', { method: 'POST', body: { patientId: patient._id, doctorId, bedId: bed._id, reason, diagnosis } }), { success: (a) => `Admitted to ${a.bedLabel}` });
    if (r) { onAdmitted?.(r); onClose(); }
  };
  return (
    <Modal open={open} onClose={onClose} size="xl" title="Admit patient" footer={<><button className="btn-ghost" onClick={onClose}>Cancel</button><button form="admit-form" className="btn-primary" disabled={busy || !patient || !doctorId || !bed}>Admit{bed ? ` to ${bed.number}` : ''}</button></>}>
      <form id="admit-form" onSubmit={submit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <PatientPicker value={patient} onChange={setPatient} />
          <Field as="select" label="Treating doctor" name="doctorId" value={doctorId} onChange={(e) => setDoctorId(e.target.value)} required>
            <option value="">Choose a doctor</option>
            {doctors.data?.map((d) => <option key={d._id} value={d._id}>Dr. {d.firstName} {d.lastName} — {d.department}</option>)}
          </Field>
          <Field label="Reason for admission" name="reason" value={reason} onChange={(e) => setReason(e.target.value)} required placeholder="Post-op monitoring" />
          <Field label="Provisional diagnosis" name="diagnosis" value={diagnosis} onChange={(e) => setDiagnosis(e.target.value)} />
        </div>
        <div>
          <p className="field-label">Bed {bed && <span className="font-normal text-scrub">— {bed.wardName} {bed.number} selected</span>}</p>
          <BedMap data={beds.data} selectable onBed={(b) => setBed(b)} />
        </div>
      </form>
    </Modal>
  );
}

const VITAL_FIELDS = [['bpSystolic', 'BP sys'], ['bpDiastolic', 'BP dia'], ['pulse', 'Pulse'], ['temperature', 'Temp °F'], ['spo2', 'SpO₂ %'], ['respRate', 'Resp/min'], ['sugar', 'Sugar'], ['painScore', 'Pain 0-10']];

/** Inpatient chart: rounds, nursing notes, vitals trend, transfer and discharge (actions depend on role). */
export function AdmissionDetail({ id }) {
  const { user } = useAuth();
  const { data: adm, loading, reload } = useApi(id ? `/ipd/admissions/${id}` : null);
  const [tab, setTab] = useState('chart');
  const [note, setNote] = useState({ note: '', plan: '' });
  const [vitals, setVitals] = useState({});
  const [nurseNote, setNurseNote] = useState('');
  const [discharge, setDischarge] = useState(null);
  const [transfer, setTransfer] = useState(false);
  const beds = useApi(transfer ? '/ipd/beds' : null);
  const [run, busy] = useSubmit();
  const series = useMemo(() => (adm?.nursing || []).filter((n) => n.vitals).map((n) => ({ at: n.at, ...n.vitals })), [adm]);

  if (loading && !adm) return <Spinner />;
  if (!adm) return null;
  const open = adm.status === 'admitted';
  const isDoctor = user.role === 'doctor';
  const isNurse = user.role === 'nurse';

  const saveRound = async (e) => { e.preventDefault(); if (await run(() => api(`/ipd/admissions/${id}/rounds`, { method: 'POST', body: note }), { success: 'Round note saved' })) { setNote({ note: '', plan: '' }); reload(); } };
  const saveNursing = async (e) => {
    e.preventDefault();
    const v = Object.fromEntries(Object.entries(vitals).filter(([, x]) => x !== '').map(([k, x]) => [k, Number(x)]));
    if (await run(() => api(`/ipd/admissions/${id}/nursing`, { method: 'POST', body: { vitals: v, note: nurseNote || undefined } }), { success: 'Saved' })) { setVitals({}); setNurseNote(''); reload(); }
  };
  const aiDraft = async () => {
    const d = await run(() => api('/ai/discharge-draft', { method: 'POST', body: { admissionId: id } }), { success: 'Draft ready — please review' });
    if (d) setDischarge({ finalDiagnosis: d.finalDiagnosis || '', treatment: d.treatment || '', procedures: '', medications: d.medications || '', advice: d.advice || '', followUp: d.followUp || '', condition: 'improved', aiDrafted: true });
  };
  const doDischarge = async (e) => { e.preventDefault(); if (await run(() => api(`/ipd/admissions/${id}/discharge`, { method: 'POST', body: discharge }), { success: (a) => `${a.patientName} discharged` })) { setDischarge(null); reload(); } };
  const doTransfer = async (b) => { if (await run(() => api(`/ipd/admissions/${id}/transfer`, { method: 'POST', body: { bedId: b._id } }), { success: `Moved to ${b.number}` })) { setTransfer(false); reload(); } };

  return (
    <div className="space-y-6">
      <section className="panel flex flex-wrap items-start justify-between gap-4 p-5">
        <div>
          <p className="font-mono text-[12.5px] text-muted">{adm.admissionNo} · {adm.patientNo}</p>
          <h2 className="text-[26px] font-semibold">{adm.patientName}</h2>
          <p className="text-[14.5px] text-muted">{adm.bedLabel} · {adm.doctorName} ({adm.department}) · day {adm.days}</p>
          <p className="mt-2 text-[14.5px]"><span className="text-muted">Reason:</span> {adm.reason}{adm.diagnosis ? <> · <span className="text-muted">Diagnosis:</span> {adm.diagnosis}</> : null}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge status={open ? 'in-progress' : 'completed'}>{adm.status}</Badge>
          {open && ['nurse', 'op', 'admin', 'doctor'].includes(user.role) && <button className="btn-sm btn-outline" onClick={() => setTransfer(true)}>Transfer bed</button>}
          {open && isDoctor && can(user, 'ipd.discharge') && !discharge && (
            <>
              <button className="btn-sm btn-outline" onClick={aiDraft} disabled={busy}><Sparkles className="size-4" /> AI discharge draft</button>
              <button className="btn-sm btn-primary" onClick={() => setDischarge({ finalDiagnosis: adm.diagnosis || '', treatment: '', procedures: '', medications: '', advice: '', followUp: '', condition: 'improved' })}>Discharge</button>
            </>
          )}
          {!open && <PdfButton kind="discharge" id={adm._id} label="Discharge summary" />}
        </div>
      </section>

      {discharge && (
        <Panel title={discharge.aiDrafted ? 'Discharge summary (AI draft — review before approving)' : 'Discharge summary'}>
          <form onSubmit={doDischarge} className="grid gap-4 sm:grid-cols-2">
            {[['finalDiagnosis', 'Final diagnosis', 'input'], ['condition', 'Condition at discharge', 'select'], ['treatment', 'Treatment / hospital course', 'textarea'], ['procedures', 'Procedures', 'textarea'], ['medications', 'Medicines on discharge', 'textarea'], ['advice', 'Advice', 'textarea'], ['followUp', 'Follow-up', 'input']].map(([k, label, as]) => (
              as === 'select' ? (
                <Field key={k} as="select" label={label} name={k} value={discharge[k]} onChange={(e) => setDischarge({ ...discharge, [k]: e.target.value })}>
                  {['improved', 'stable', 'referred', 'lama', 'expired'].map((c) => <option key={c} value={c}>{c === 'lama' ? 'Left against advice' : c[0].toUpperCase() + c.slice(1)}</option>)}
                </Field>
              ) : <Field key={k} as={as} label={label} name={k} value={discharge[k]} onChange={(e) => setDischarge({ ...discharge, [k]: e.target.value })} required={k === 'finalDiagnosis'} className={as === 'textarea' ? 'sm:col-span-2' : ''} />
            ))}
            <div className="flex justify-end gap-2 sm:col-span-2">
              <button type="button" className="btn-ghost" onClick={() => setDischarge(null)}>Cancel</button>
              <button className="btn-primary" disabled={busy}>Approve and discharge</button>
            </div>
          </form>
        </Panel>
      )}

      <Tabs value={tab} onChange={setTab} options={[{ value: 'chart', label: 'Vitals chart' }, { value: 'rounds', label: 'Doctor rounds', count: adm.rounds.length }, { value: 'nursing', label: 'Nursing notes', count: adm.nursing.length }]} />

      {tab === 'chart' && (
        <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
          <Panel title="Vitals trend"><VitalsChart data={series} /></Panel>
          {open && (isNurse || isDoctor) ? (
            <Panel title="Record vitals">
              <form onSubmit={saveNursing} className="space-y-3">
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {VITAL_FIELDS.map(([k, label]) => <Field key={k} label={label} type="number" step="any" name={k} value={vitals[k] || ''} onChange={(e) => setVitals({ ...vitals, [k]: e.target.value })} />)}
                </div>
                <Field as="textarea" label="Note" name="nurseNote" value={nurseNote} onChange={(e) => setNurseNote(e.target.value)} placeholder="Comfortable, IV fluids running" />
                <div className="flex justify-end"><button className="btn-accent" disabled={busy}>Save</button></div>
              </form>
            </Panel>
          ) : <Panel title="Transfers">{adm.transfers.length ? <ul className="space-y-2 text-[14px]">{adm.transfers.map((t, i) => <li key={i}>{fmtDateTime(t.at)}: {t.from} → {t.to} <span className="text-muted">({t.by})</span></li>)}</ul> : <p className="text-[14px] text-muted">No transfers.</p>}</Panel>}
        </div>
      )}

      {tab === 'rounds' && (
        <div className="grid gap-6 lg:grid-cols-[1fr_1fr]">
          {open && isDoctor && (
            <Panel title="Add round note">
              <form onSubmit={saveRound} className="space-y-3">
                <Field as="textarea" label="Findings" name="note" value={note.note} onChange={(e) => setNote({ ...note, note: e.target.value })} required />
                <Field as="textarea" label="Plan" name="plan" value={note.plan} onChange={(e) => setNote({ ...note, plan: e.target.value })} />
                <div className="flex justify-end"><button className="btn-accent" disabled={busy}>Save round</button></div>
              </form>
            </Panel>
          )}
          <Panel title="Rounds" padded={false} className={open && isDoctor ? '' : 'lg:col-span-2'}>
            {!adm.rounds.length ? <p className="px-5 py-4 text-[14px] text-muted">No round notes yet.</p> : (
              <ul className="divide-y divide-line/70">{[...adm.rounds].reverse().map((r) => <li key={r._id} className="px-5 py-3"><p className="text-[12.5px] text-muted">{fmtDateTime(r.at)} · {r.doctorName}</p><p className="text-[14.5px]">{r.note}</p>{r.plan && <p className="text-[14px] text-scrub">Plan: {r.plan}</p>}</li>)}</ul>
            )}
          </Panel>
        </div>
      )}

      {tab === 'nursing' && (
        <Panel title="Nursing notes" padded={false}>
          {!adm.nursing.length ? <p className="px-5 py-4 text-[14px] text-muted">No nursing notes yet.</p> : (
            <ul className="divide-y divide-line/70">{[...adm.nursing].reverse().map((n) => (
              <li key={n._id} className="px-5 py-3 text-[14px]">
                <p className="text-[12.5px] text-muted">{fmtDateTime(n.at)} · {n.nurseName}</p>
                {n.vitals && <p className="font-mono text-[12.5px]">{VITAL_FIELDS.filter(([k]) => n.vitals[k] != null).map(([k, l]) => `${l} ${n.vitals[k]}`).join('  ·  ')}</p>}
                {n.note && <p>{n.note}</p>}
              </li>
            ))}</ul>
          )}
        </Panel>
      )}

      <Modal open={transfer} onClose={() => setTransfer(false)} size="xl" title="Move to another bed" description="The current bed goes to cleaning.">
        <BedMap data={beds.data} selectable onBed={doTransfer} />
      </Modal>
    </div>
  );
}
