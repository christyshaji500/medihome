'use client';

import { useEffect, useState } from 'react';
import { Plus, Trash2, FlaskConical, ClipboardPlus, History, ShieldAlert, ShieldCheck, BedDouble } from 'lucide-react';
import { Modal, Field, Tabs, Badge, Spinner, EmptyState, useSubmit } from './ui';
import { useApi } from '@/lib/hooks';
import { api } from '@/lib/api';
import { fmtDate, fullName, fmtMoney } from '@/lib/format';
import FilesPanel from './FilesPanel';
import { AdmitModal } from './Ipd';
import { useAuth } from '@/lib/auth';
import { can } from '@/lib/roles';

const FREQ = ['1-0-1', '1-0-0', '0-0-1', '1-1-1', '0-1-0', 'SOS'];
const perDay = (f) => (f === 'SOS' ? 1 : f.split('-').reduce((s, n) => s + Number(n), 0));
const COMMON_TESTS = ['Complete Blood Count', 'Lipid Profile', 'Fasting Blood Sugar', 'HbA1c', 'Liver Function Test', 'Kidney Function Test', 'Thyroid Profile', 'Urine Routine', 'ECG', 'Chest X-Ray'];
const blankLine = () => ({ name: '', medicineId: '', dosage: '', frequency: '1-0-1', days: 5, quantity: 10, instructions: 'After food' });

export function PatientHistory({ records }) {
  if (!records) return <Spinner />;
  const { prescriptions = [], labTests = [] } = records;
  if (!prescriptions.length && !labTests.length) return <EmptyState icon={History} title="No previous records">This is the first visit with a prescription or lab order.</EmptyState>;
  return (
    <ol className="relative space-y-5 border-l border-line pl-5">
      {[...prescriptions.map((p) => ({ ...p, kind: 'rx' })), ...labTests.map((t) => ({ ...t, kind: 'lab' }))]
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
        .map((r) => (
          <li key={r._id} className="relative">
            <span className={`absolute -left-[27px] top-1 size-3 rounded-full ring-4 ring-white ${r.kind === 'rx' ? 'bg-scrub' : 'bg-band-lab'}`} aria-hidden />
            <p className="text-[12.5px] text-muted">{fmtDate(r.createdAt)} · {r.doctorName}</p>
            {r.kind === 'rx' ? (
              <div>
                <p className="font-semibold">{r.diagnosis}</p>
                <p className="text-[14px] text-muted">{r.medicines.map((m) => `${m.name} ${m.frequency}`).join(', ') || 'No medicines'}</p>
                {r.referral?.department && <p className="text-[13.5px] text-scrub">Referred to {r.referral.department}</p>}
              </div>
            ) : (
              <div>
                <p className="flex items-center gap-2 font-semibold">{r.testName} <Badge status={r.status} /></p>
                {r.result && <p className="text-[14px] text-muted">{r.result}</p>}
                {r.report?.values?.length > 0 && (
                  <table className="mt-2 text-[13px]">
                    <tbody>{r.report.values.map((v) => <tr key={v.parameter}><td className="pr-4 text-muted">{v.parameter}</td><td className={`pr-2 font-semibold ${v.flag ? 'text-alert' : ''}`}>{v.value} {v.unit}</td><td className="text-muted">{v.range}</td></tr>)}</tbody>
                  </table>
                )}
              </div>
            )}
          </li>
        ))}
    </ol>
  );
}

export default function ConsultModal({ patientId, appointment, open, onClose, onSaved }) {
  const patient = useApi(open && patientId ? `/doctor/patient/${patientId}` : null);
  const records = useApi(open && patientId ? `/doctor/patientRecords/${patientId}` : null);
  const meds = useApi(open ? '/doctor/medicines' : null);
  const depts = useApi(open ? '/doctor/departments' : null);
  const catalog = useApi(open ? '/lab/catalog' : null);
  const { user } = useAuth();
  const [check, setCheck] = useState(null);
  const [admitting, setAdmitting] = useState(false);
  const [tab, setTab] = useState('rx');
  const [rx, setRx] = useState({ diagnosis: '', advice: '', followUpDate: '', referralDept: '', referralNote: '' });
  const [lines, setLines] = useState([blankLine()]);
  const [tests, setTests] = useState([]);
  const [customTest, setCustomTest] = useState('');
  const [lab, setLab] = useState({ priority: 'routine', clinicalNotes: '' });
  const [run, busy] = useSubmit();

  useEffect(() => {
    if (open) { setTab('rx'); setRx({ diagnosis: '', advice: '', followUpDate: '', referralDept: '', referralNote: '' }); setLines([blankLine()]); setTests([]); setCheck(null); }
  }, [open, patientId]);

  const runCheck = async () => {
    const names = lines.map((l) => l.name).filter(Boolean);
    if (!names.length) return null;
    const r = await run(() => api('/ai/interactions', { method: 'POST', body: { medicines: names, patientId } }));
    if (r) setCheck(r);
    return r;
  };

  const updateLine = (i, key, value) => {
    if (key === 'name') setCheck(null); // medicines changed — re-check before saving
    setLines((ls) => ls.map((l, j) => {
    if (j !== i) return l;
    const next = { ...l, [key]: value };
    if (key === 'name') next.medicineId = meds.data?.find((m) => m.name === value)?._id || '';
    if (key === 'frequency' || key === 'days') next.quantity = perDay(next.frequency) * Number(next.days || 0);
    return next;
    }));
  };

  const savePrescription = async (e) => {
    e.preventDefault();
    let result = check;
    if (!result) {
      result = await runCheck();
      if (result?.findings?.some((f) => ['contraindicated', 'major'].includes(f.severity))) return; // show the warning first; a second click saves
    }
    const body = {
      interactionWarnings: result?.findings?.map((f) => `${f.severity}: ${f.message}`),
      patientId,
      appointmentId: appointment?._id,
      diagnosis: rx.diagnosis,
      advice: rx.advice,
      followUpDate: rx.followUpDate || undefined,
      medicines: lines.filter((l) => l.name).map((l) => ({ ...l, days: Number(l.days), quantity: Number(l.quantity) })),
      referral: rx.referralDept ? { department: rx.referralDept, note: rx.referralNote } : undefined,
    };
    const ok = await run(() => api('/doctor/addPrescription', { method: 'POST', body }), { success: 'Prescription sent to pharmacy' });
    if (ok) { records.reload(); onSaved?.('prescription'); setTab('history'); setCheck(null); }
  };

  const orderTests = async (e) => {
    e.preventDefault();
    const all = [...tests, ...(customTest ? [customTest] : [])];
    // catalogue names are matched server-side to get the price and report template
    if (!all.length) return;
    const ok = await run(() => api('/doctor/addLabtest', { method: 'POST', body: { patientId, tests: all.map((testName) => ({ testName, ...lab })) } }), { success: `${all.length} test${all.length > 1 ? 's' : ''} sent to the lab` });
    if (ok) { setTests([]); setCustomTest(''); records.reload(); onSaved?.('lab'); setTab('history'); }
  };

  const p = patient.data;
  return (
    <Modal open={open} onClose={onClose} size="xl" title={p ? fullName(p) : 'Patient'} description={p ? `${p.patientNo} · ${p.age ?? '—'} yrs · ${p.gender || '—'} · Blood ${p.bloodGroup || '—'} · ${p.weight || 'weight not recorded'}${appointment ? ` · Token ${appointment.tokenNo}` : ''}` : ''}>
      {p?.allergies && <p className="mb-4 rounded-[10px] bg-alert-tint px-3.5 py-2 text-[14px] font-semibold text-alert">Allergies: {p.allergies}</p>}
      {appointment?.reason && <p className="mb-4 text-[14.5px]"><span className="text-muted">Reason for visit:</span> {appointment.reason}</p>}
      <div className="mb-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Tabs value={tab} onChange={setTab} options={[{ value: 'rx', label: 'Prescribe' }, { value: 'lab', label: 'Order lab tests' }, { value: 'history', label: 'History', count: (records.data?.prescriptions?.length || 0) + (records.data?.labTests?.length || 0) }, { value: 'files', label: 'Files' }]} />
          {can(user, 'ipd.admit') && p && <button type="button" className="btn-sm btn-outline" onClick={() => setAdmitting(true)}><BedDouble className="size-4" /> Admit</button>}
        </div>
      </div>

      {tab === 'rx' && (
        <form onSubmit={savePrescription} className="space-y-5">
          <Field label="Diagnosis" name="diagnosis" value={rx.diagnosis} onChange={(e) => setRx({ ...rx, diagnosis: e.target.value })} required placeholder="Acute pharyngitis" />
          <div>
            <p className="field-label">Medicines</p>
            <datalist id="medicine-list">{meds.data?.map((m) => <option key={m._id} value={m.name}>{m.stock} in stock</option>)}</datalist>
            <div className="space-y-2.5">
              {lines.map((l, i) => (
                <div key={i} className="grid grid-cols-2 gap-2 rounded-[12px] border border-line bg-paper/50 p-3 sm:grid-cols-[2fr_1fr_1fr_0.7fr_0.7fr_1.2fr_auto]">
                  <input className="field col-span-2 sm:col-span-1" list="medicine-list" placeholder="Medicine" value={l.name} onChange={(e) => updateLine(i, 'name', e.target.value)} aria-label="Medicine" />
                  <input className="field" placeholder="Dose" value={l.dosage} onChange={(e) => updateLine(i, 'dosage', e.target.value)} aria-label="Dose" />
                  <select className="field" value={l.frequency} onChange={(e) => updateLine(i, 'frequency', e.target.value)} aria-label="Frequency">{FREQ.map((f) => <option key={f}>{f}</option>)}</select>
                  <input className="field" type="number" min="1" value={l.days} onChange={(e) => updateLine(i, 'days', e.target.value)} aria-label="Days" title="Days" />
                  <input className="field" type="number" min="1" value={l.quantity} onChange={(e) => updateLine(i, 'quantity', e.target.value)} aria-label="Quantity" title="Quantity" />
                  <select className="field" value={l.instructions} onChange={(e) => updateLine(i, 'instructions', e.target.value)} aria-label="Instructions">
                    <option>After food</option><option>Before food</option><option>At bedtime</option><option>When needed</option>
                  </select>
                  <button type="button" className="btn-ghost px-2 text-muted" onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))} aria-label="Remove medicine" disabled={lines.length === 1}><Trash2 className="size-4" /></button>
                </div>
              ))}
            </div>
            <p className="mt-1.5 text-[12.5px] text-muted">Columns: medicine, dose, frequency (morning-noon-night), days, quantity, instructions. Quantity fills in from frequency × days.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" className="btn-sm btn-outline" onClick={() => setLines((ls) => [...ls, blankLine()])}><Plus className="size-4" /> Add medicine</button>
              <button type="button" className="btn-sm btn-outline" onClick={runCheck} disabled={busy || !lines.some((l) => l.name)}><ShieldCheck className="size-4" /> Check interactions & allergies</button>
            </div>
            {check && (
              <div className={`mt-3 rounded-[12px] border p-3 text-[14px] ${check.findings.length ? 'border-alert/30 bg-alert-tint' : 'border-ok/30 bg-ok-tint'}`}>
                {!check.findings.length ? <p className="flex items-center gap-2 text-ok"><ShieldCheck className="size-4" /> No known interactions{check.allergies ? ` or allergy conflicts (allergies: ${check.allergies})` : ''}.</p> : (
                  <ul className="space-y-1.5">
                    {check.findings.map((f, k) => <li key={k} className="flex gap-2"><ShieldAlert className="mt-0.5 size-4 shrink-0 text-alert" /><span><b className="capitalize">{f.severity}</b> · {f.drugs.join(' + ')} — {f.message}</span></li>)}
                  </ul>
                )}
                <p className="mt-2 text-[12px] text-muted">{check.disclaimer}{check.findings.some((f) => ['contraindicated', 'major'].includes(f.severity)) ? ' Click Save again to prescribe anyway — the warning is recorded on the prescription.' : ''}</p>
              </div>
            )}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field as="textarea" label="Advice" name="advice" value={rx.advice} onChange={(e) => setRx({ ...rx, advice: e.target.value })} placeholder="Warm saline gargles, plenty of fluids" />
            <Field label="Follow-up date" type="date" name="followUpDate" value={rx.followUpDate} onChange={(e) => setRx({ ...rx, followUpDate: e.target.value })} />
          </div>
          <div className="rounded-[14px] border border-dashed border-line p-4">
            <p className="font-semibold">Refer to another department</p>
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              <Field as="select" label="Department" name="referralDept" value={rx.referralDept} onChange={(e) => setRx({ ...rx, referralDept: e.target.value })}>
                <option value="">No referral</option>
                {depts.data?.map((d) => <option key={d._id}>{d.departmentName}</option>)}
              </Field>
              <Field label="Note for the next doctor" name="referralNote" value={rx.referralNote} onChange={(e) => setRx({ ...rx, referralNote: e.target.value })} disabled={!rx.referralDept} />
            </div>
          </div>
          <div className="flex justify-end"><button className="btn-accent" disabled={busy}><ClipboardPlus className="size-4" /> Save prescription</button></div>
        </form>
      )}

      {tab === 'lab' && (
        <form onSubmit={orderTests} className="space-y-5">
          <fieldset>
            <legend className="field-label">Tests</legend>
            <div className="flex flex-wrap gap-2">
              {(catalog.data?.length ? catalog.data : COMMON_TESTS.map((name) => ({ _id: name, name }))).map((c) => {
                const t = c.name;
                const on = tests.includes(t);
                return (
                  <button type="button" key={c._id} aria-pressed={on} onClick={() => setTests((s) => (on ? s.filter((x) => x !== t) : [...s, t]))}
                    className={`rounded-full border px-3.5 py-1.5 text-[13.5px] font-medium transition-colors ${on ? 'border-band-lab bg-band-lab text-white' : 'border-line bg-white hover:border-ink/30'}`}>
                    {t}{c.price != null && <span className="ml-1.5 opacity-70">{fmtMoney(c.price)}</span>}
                  </button>
                );
              })}
            </div>
          </fieldset>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Another test" name="customTest" value={customTest} onChange={(e) => setCustomTest(e.target.value)} placeholder="Serum vitamin D" />
            <Field as="select" label="Priority" name="priority" value={lab.priority} onChange={(e) => setLab({ ...lab, priority: e.target.value })}>
              <option value="routine">Routine</option><option value="urgent">Urgent</option>
            </Field>
          </div>
          <Field as="textarea" label="Clinical notes for the lab" name="clinicalNotes" value={lab.clinicalNotes} onChange={(e) => setLab({ ...lab, clinicalNotes: e.target.value })} />
          <div className="flex justify-end">
            <button className="btn btn-primary bg-band-lab hover:bg-band-lab/90" disabled={busy || (!tests.length && !customTest)}>
              <FlaskConical className="size-4" /> Send {tests.length + (customTest ? 1 : 0) || ''} to lab
            </button>
          </div>
        </form>
      )}

      {tab === 'history' && <PatientHistory records={records.data} />}
      {tab === 'files' && <FilesPanel patientId={patientId} />}
      {admitting && <AdmitModal open onClose={() => setAdmitting(false)} initialPatient={p} initialDoctorId={user.profileId} onAdmitted={() => onSaved?.('admitted')} />}
    </Modal>
  );
}
