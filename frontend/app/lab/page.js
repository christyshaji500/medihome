'use client';

import { useState } from 'react';
import { FlaskConical, Plus, Trash2 } from 'lucide-react';
import { PageHeader, Panel, DataTable, Badge, Tabs, Modal, Field, Stat, EmptyState, ErrorNote, useSubmit } from '@/components/ui';
import LabReport from '@/components/LabReport';
import PdfButton from '@/components/PdfButton';
import { useLiveRefresh } from '@/lib/realtime';
import { useApi } from '@/lib/hooks';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';

// Fallback templates; the admin-managed lab catalogue (parameters per test) takes priority.
const TEMPLATES = {
  'Complete Blood Count': [['Haemoglobin', 'g/dL', '13.0 – 17.0'], ['Total WBC', '/µL', '4,000 – 11,000'], ['Platelets', 'lakh/µL', '1.5 – 4.5'], ['RBC', 'million/µL', '4.5 – 5.5']],
  'Lipid Profile': [['Total cholesterol', 'mg/dL', '< 200'], ['LDL', 'mg/dL', '< 100'], ['HDL', 'mg/dL', '> 40'], ['Triglycerides', 'mg/dL', '< 150']],
  'Fasting Blood Sugar': [['Glucose (fasting)', 'mg/dL', '70 – 100']],
  HbA1c: [['HbA1c', '%', '< 5.7']],
  'Thyroid Profile': [['T3', 'ng/dL', '80 – 200'], ['T4', 'µg/dL', '5.1 – 14.1'], ['TSH', 'µIU/mL', '0.27 – 4.2']],
  'Kidney Function Test': [['Urea', 'mg/dL', '15 – 40'], ['Creatinine', 'mg/dL', '0.7 – 1.3'], ['Uric acid', 'mg/dL', '3.5 – 7.2']],
  'Liver Function Test': [['Total bilirubin', 'mg/dL', '0.3 – 1.2'], ['SGOT (AST)', 'U/L', '< 40'], ['SGPT (ALT)', 'U/L', '< 41'], ['Alkaline phosphatase', 'U/L', '40 – 129']],
};
const NEXT = { ordered: ['sample-collected', 'Sample collected'], 'sample-collected': ['in-progress', 'Start processing'] };
const blank = () => ({ parameter: '', value: '', unit: '', range: '', flag: '' });

export default function LabWorklist() {
  const [status, setStatus] = useState('ordered,sample-collected,in-progress');
  const { data, loading, error, reload } = useApi('/lab/labTest', { status: status || undefined });
  const all = useApi('/lab/labTest');
  const catalog = useApi('/lab/catalog');
  const [reporting, setReporting] = useState(null);
  const [viewing, setViewing] = useState(null);
  const [values, setValues] = useState([blank()]);
  const [summary, setSummary] = useState('');
  const [run, busy] = useSubmit();

  const counts = (s) => (all.data || []).filter((t) => s.includes(t.status)).length;
  const refresh = () => { reload(); all.reload(); };
  useLiveRefresh('labtests', refresh);

  const advance = (t) => run(() => api(`/lab/updatelabTest/${t._id}`, { method: 'PATCH', body: { status: NEXT[t.status][0] } }), { success: `${t.testNo}: ${NEXT[t.status][1].toLowerCase()}` }).then(refresh);

  const openReport = (t) => {
    const fromCatalog = catalog.data?.find((c) => c._id === t.catalogId || c.name === t.testName)?.parameters;
    const tpl = fromCatalog?.length ? fromCatalog.map((p) => [p.parameter, p.unit, p.range]) : TEMPLATES[t.testName];
    setValues(tpl ? tpl.map(([parameter, unit, range]) => ({ parameter, unit, range, value: '', flag: '' })) : [blank()]);
    setSummary('');
    setReporting(t);
  };

  const saveReport = async (e) => {
    e.preventDefault();
    const ok = await run(() => api(`/lab/AddTestReport/${reporting._id}`, { method: 'POST', body: { values, summary } }), { success: `Report for ${reporting.patientName} sent to ${reporting.doctorName}` });
    if (ok) { setReporting(null); refresh(); }
  };

  const setVal = (i, k, v) => setValues((vs) => vs.map((x, j) => (j === i ? { ...x, [k]: v } : x)));

  return (
    <>
      <PageHeader title="Test worklist" description="Collect samples, process them and publish reports back to the ordering doctor." />
      <div className="mb-6 grid gap-4 sm:grid-cols-4">
        <Stat label="Waiting for sample" value={counts(['ordered'])} tone="amber" />
        <Stat label="Sample collected" value={counts(['sample-collected'])} />
        <Stat label="Processing" value={counts(['in-progress'])} tone="scrub" />
        <Stat label="Urgent open" value={(all.data || []).filter((t) => t.priority === 'urgent' && t.status !== 'completed').length} tone="alert" />
      </div>
      <div className="mb-4"><Tabs value={status} onChange={setStatus} options={[{ value: 'ordered,sample-collected,in-progress', label: 'Open' }, { value: 'completed', label: 'Reported' }, { value: '', label: 'All' }]} /></div>
      <ErrorNote error={error} onRetry={reload} />
      <Panel padded={false}>
        <DataTable
          loading={loading}
          rows={data}
          empty={<EmptyState icon={FlaskConical} title={status === 'completed' ? 'No reports yet' : 'Worklist is clear'}>Tests ordered by doctors show up here.</EmptyState>}
          columns={[
            { label: 'Test no.', render: (t) => <span className="font-mono text-[13px]">{t.testNo}</span> },
            { label: 'Test', render: (t) => <div><p className="font-semibold">{t.testName}</p>{t.clinicalNotes && <p className="max-w-[240px] truncate text-[13px] text-muted">{t.clinicalNotes}</p>}</div> },
            { label: 'Patient', render: (t) => <div><p>{t.patientName}</p><p className="font-mono text-[12.5px] text-muted">{t.patientNo}</p></div> },
            { label: 'Doctor', key: 'doctorName' },
            { label: 'Priority', render: (t) => <Badge status={t.priority} /> },
            { label: 'Ordered', render: (t) => <span className="text-[13.5px]">{fmtDateTime(t.createdAt)}</span> },
            { label: 'Status', render: (t) => <Badge status={t.status} /> },
            { label: '', align: 'right', render: (t) => (
              <div className="flex justify-end gap-2">
                {NEXT[t.status] && <button className="btn-sm btn-outline" onClick={() => advance(t)}>{NEXT[t.status][1]}</button>}
                {t.status === 'in-progress' && <button className="btn-sm btn btn-primary bg-band-lab hover:bg-band-lab/90" onClick={() => openReport(t)}>Enter report</button>}
                {t.status === 'completed' && <><button className="btn-sm btn-outline" onClick={() => setViewing(t)}>View report</button><PdfButton kind="lab-report" id={t._id} /></>}
              </div>
            ) },
          ]}
        />
      </Panel>

      <Modal
        open={!!reporting}
        onClose={() => setReporting(null)}
        size="lg"
        title={reporting ? `${reporting.testName} report` : ''}
        description={reporting ? `${reporting.patientName} · ${reporting.testNo} · for ${reporting.doctorName}` : ''}
        footer={<><button className="btn-ghost" onClick={() => setReporting(null)}>Cancel</button><button form="report-form" className="btn btn-primary bg-band-lab hover:bg-band-lab/90" disabled={busy}>Publish report</button></>}
      >
        <form id="report-form" onSubmit={saveReport} className="space-y-4">
          <div className="space-y-2">
            <div className="hidden grid-cols-[1.4fr_1fr_0.8fr_1.1fr_0.8fr_auto] gap-2 text-[12.5px] font-semibold text-muted sm:grid">
              <span>Parameter</span><span>Result</span><span>Unit</span><span>Reference range</span><span>Flag</span><span className="w-8" />
            </div>
            {values.map((v, i) => (
              <div key={i} className="grid grid-cols-2 gap-2 sm:grid-cols-[1.4fr_1fr_0.8fr_1.1fr_0.8fr_auto]">
                <input className="field" placeholder="Parameter" value={v.parameter} onChange={(e) => setVal(i, 'parameter', e.target.value)} aria-label="Parameter" />
                <input className="field font-semibold" placeholder="Result" value={v.value} onChange={(e) => setVal(i, 'value', e.target.value)} aria-label="Result" required={!!v.parameter} />
                <input className="field" placeholder="Unit" value={v.unit} onChange={(e) => setVal(i, 'unit', e.target.value)} aria-label="Unit" />
                <input className="field" placeholder="Range" value={v.range} onChange={(e) => setVal(i, 'range', e.target.value)} aria-label="Reference range" />
                <select className="field" value={v.flag} onChange={(e) => setVal(i, 'flag', e.target.value)} aria-label="Flag"><option value="">Normal</option><option value="high">High</option><option value="low">Low</option></select>
                <button type="button" className="btn-ghost px-2 text-muted" onClick={() => setValues((vs) => vs.filter((_, j) => j !== i))} aria-label="Remove row" disabled={values.length === 1}><Trash2 className="size-4" /></button>
              </div>
            ))}
            <button type="button" className="btn-sm btn-outline" onClick={() => setValues((vs) => [...vs, blank()])}><Plus className="size-4" /> Add parameter</button>
          </div>
          <Field as="textarea" label="Impression" name="summary" value={summary} onChange={(e) => setSummary(e.target.value)} placeholder="Values within normal limits" />
        </form>
      </Modal>
      <Modal open={!!viewing} onClose={() => setViewing(null)} size="lg" title={viewing?.testName || ''}><LabReport test={viewing} /></Modal>
    </>
  );
}
