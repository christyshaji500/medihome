'use client';

import { useState } from 'react';
import Link from 'next/link';
import { CalendarPlus, ClipboardList, FlaskConical, IdCard, Sparkles, Video, Wallet } from 'lucide-react';
import { PageHeader, Panel, Badge, Modal, EmptyState, ErrorNote, Spinner } from '@/components/ui';
import PrescriptionDetail from '@/components/PrescriptionDetail';
import LabReport from '@/components/LabReport';
import PdfButton from '@/components/PdfButton';
import { useApi } from '@/lib/hooks';
import { useLiveRefresh } from '@/lib/realtime';
import { api } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { fmtMoney } from '@/lib/format';
import { fmtDate, fullName, greeting } from '@/lib/format';

export default function PatientHome() {
  const { data, loading, error, reload } = useApi('/patient/Myprofile');
  const [rx, setRx] = useState(null);
  const [report, setReport] = useState(null);
  const [explain, setExplain] = useState(null);
  const { t } = useI18n();
  const bills = useApi('/billing/invoices', { status: 'unpaid,partially-paid' });
  useLiveRefresh('appointments', reload);
  useLiveRefresh('labtests', reload);
  const explainReport = async (test) => {
    setExplain({ loading: true });
    try { setExplain(await api('/ai/explain-report', { method: 'POST', body: { labTestId: test._id } })); } catch (e) { setExplain({ error: e.message }); }
  };
  const joinVideo = async (a) => {
    try { const v = await api(`/appointments/${a._id}/video`); if (v) window.location.href = `/video/${a._id}`; } catch (e) { alert(e.message); }  
  };

  if (loading && !data) return <Spinner />;
  if (error) return <ErrorNote error={error} onRetry={reload} />;
  const { patient, appointments = [], requests = [], prescriptions = [], labTests = [] } = data;
  const now = new Date(); now.setHours(0, 0, 0, 0);
  const upcoming = appointments.filter((a) => new Date(a.date) >= now && !['cancelled', 'completed', 'no-show'].includes(a.status)).sort((a, b) => new Date(a.date) - new Date(b.date));
  const pending = requests.filter((r) => r.status === 'pending');
  const incomplete = !patient.bloodGroup || !patient.phoneNumber || !patient.dob;
  const due = (bills.data || []).reduce((sum, i) => sum + i.balance, 0);

  return (
    <>
      <PageHeader title={`${greeting()}, ${patient.firstName}`} description="Your visits, prescriptions and lab reports at Medihome." actions={<Link href="/patient/book" className="btn-primary"><CalendarPlus className="size-4" /> Book a visit</Link>} />

      {due > 0 && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-panel border border-alert/25 bg-alert-tint px-5 py-4">
          <p className="text-[14.5px]"><span className="font-semibold">{fmtMoney(due)} is due</span> on {bills.data.length} bill{bills.data.length > 1 ? 's' : ''}.</p>
          <Link href="/patient/bills" className="btn-sm btn-primary"><Wallet className="size-4" /> {t('patient.payNow', 'Pay now')}</Link>
        </div>
      )}

      {incomplete && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-panel border border-amber/30 bg-amber-tint px-5 py-4">
          <p className="text-[14.5px]"><span className="font-semibold">Add your blood group, date of birth and phone.</span> Doctors see these before your consultation.</p>
          <Link href="/patient/details" className="btn-sm btn-outline bg-white"><IdCard className="size-4" /> Complete details</Link>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[360px_1fr]">
        <div className="space-y-6">
          <section className="overflow-hidden rounded-panel bg-white shadow-panel">
            <div className="h-2.5 bg-band-patient" />
            <div className="p-5">
              <p className="text-[12.5px] text-muted">Medihome number</p>
              <p className="font-mono text-[24px] font-semibold tracking-tight">{patient.patientNo}</p>
              <p className="mt-3 font-display text-[20px] font-semibold">{fullName(patient)}</p>
              <dl className="mt-4 grid grid-cols-3 gap-2 border-t border-line/70 pt-4 text-[13.5px]">
                <div><dt className="text-muted">Age</dt><dd className="font-semibold">{patient.age ?? '—'}</dd></div>
                <div><dt className="text-muted">Blood</dt><dd className="font-semibold">{patient.bloodGroup || '—'}</dd></div>
                <div><dt className="text-muted">Weight</dt><dd className="font-semibold">{patient.weight || '—'}</dd></div>
              </dl>
              {patient.allergies && <p className="mt-3 rounded-[8px] bg-alert-tint px-3 py-1.5 text-[13px] font-semibold text-alert">Allergies: {patient.allergies}</p>}
            </div>
          </section>

          <Panel title="Next visit">
            {upcoming[0] ? (
              <div>
                <p className="font-display text-[22px] font-semibold">{fmtDate(upcoming[0].date, { weekday: 'long', day: 'numeric', month: 'long' })}</p>
                <p className="text-[14.5px] text-muted">{upcoming[0].doctorName}, {upcoming[0].department}{upcoming[0].slot && ` at ${upcoming[0].slot}`}</p>
                {upcoming[0].type === 'video' ? (
                  <button className="btn mt-4 w-full bg-band-patient py-3 text-white" onClick={() => joinVideo(upcoming[0])}><Video className="size-5" /> {t('patient.joinVideo', 'Join video consultation')}</button>
                ) : (
                  <div className="mt-4 flex items-end justify-between rounded-[14px] bg-ink px-4 py-3 text-white">
                    <span className="text-[13px] text-white/60">Your token</span>
                    <span className="led-glow font-mono text-[34px] font-semibold leading-none text-led">{String(upcoming[0].tokenNo).padStart(3, '0')}</span>
                  </div>
                )}
                {upcoming.length > 1 && <p className="mt-3 text-[13.5px] text-muted">{upcoming.length - 1} more booked after this.</p>}
              </div>
            ) : pending.length ? (
              <div>
                <p className="font-semibold">Request sent for {fmtDate(pending[0].preferredDate)}</p>
                <p className="text-[14px] text-muted">Reception will confirm and give you a token. {pending[0].department}{pending[0].doctorName && `, ${pending[0].doctorName}`}.</p>
              </div>
            ) : (
              <EmptyState title="Nothing booked">Request a visit and reception will confirm a time.</EmptyState>
            )}
          </Panel>
        </div>

        <div className="space-y-6">
          <Panel title="Prescriptions" padded={false}>
            {!prescriptions.length ? <EmptyState icon={ClipboardList} title="No prescriptions yet">Prescriptions from your doctors appear here after each visit.</EmptyState> : (
              <ul className="divide-y divide-line/70">
                {prescriptions.map((p) => (
                  <li key={p._id}>
                    <button className="flex w-full flex-wrap items-center justify-between gap-3 px-5 py-4 text-left hover:bg-paper/60" onClick={() => setRx(p)}>
                      <div>
                        <p className="font-semibold">{p.diagnosis}</p>
                        <p className="text-[13.5px] text-muted">{fmtDate(p.createdAt)} · {p.doctorName} · {p.medicines.length} medicines</p>
                      </div>
                      <span className="flex items-center gap-2"><PdfButton kind="prescription" id={p._id} /><Badge status={p.status === 'dispensed' ? 'dispensed' : 'pending'}>{p.status === 'dispensed' ? 'Collected' : 'Ready at pharmacy'}</Badge></span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Panel title="Lab reports" padded={false}>
            {!labTests.length ? <EmptyState icon={FlaskConical} title="No lab tests yet" /> : (
              <ul className="divide-y divide-line/70">
                {labTests.map((t) => (
                  <li key={t._id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                    <div>
                      <p className="font-semibold">{t.testName}</p>
                      <p className="text-[13.5px] text-muted">{fmtDate(t.createdAt)} · ordered by {t.doctorName}</p>
                    </div>
                    {t.status === 'completed' ? <span className="flex gap-2"><PdfButton kind="lab-report" id={t._id} /><button className="btn-sm btn-outline" onClick={() => { setReport(t); setExplain(null); }}>View report</button></span> : <Badge status={t.status} />}
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Panel title="Visit history" padded={false}>
            {!appointments.length ? <p className="px-5 py-4 text-[14px] text-muted">No visits yet.</p> : (
              <ul className="divide-y divide-line/70">
                {appointments.map((a) => (
                  <li key={a._id} className="flex items-center justify-between gap-3 px-5 py-3 text-[14.5px]">
                    <span>{fmtDate(a.date)} · {a.doctorName} <span className="text-muted">({a.department})</span></span>
                    <Badge status={a.status} />
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>

      <Modal open={!!rx} onClose={() => setRx(null)} size="lg" title="Prescription"><PrescriptionDetail rx={rx} /></Modal>
      <Modal open={!!report} onClose={() => setReport(null)} size="lg" title={report?.testName || ''}>
        <LabReport test={report} />
        <div className="mt-5 rounded-[14px] border border-line bg-paper/60 p-4">
          {!explain ? (
            <button className="btn-sm btn-outline" onClick={() => explainReport(report)}><Sparkles className="size-4" /> Explain this report in simple words</button>
          ) : explain.loading ? <Spinner /> : explain.error ? <p className="text-[14px] text-alert">{explain.error}</p> : (
            <div className="space-y-2 text-[14.5px]">
              <p className="flex items-center gap-1.5 font-semibold"><Sparkles className="size-4 text-scrub" /> In simple words</p>
              <p className="whitespace-pre-line">{explain.text}</p>
              <p className="text-[12.5px] text-muted">{explain.disclaimer}{explain.provider && explain.provider !== 'rules' ? ` · written by ${explain.provider}` : ''}</p>
            </div>
          )}
        </div>
      </Modal>
    </>
  );
}
