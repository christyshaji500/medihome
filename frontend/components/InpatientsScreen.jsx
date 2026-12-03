'use client';

import { useState } from 'react';
import { ArrowLeft, BedDouble, Plus } from 'lucide-react';
import { DataTable, EmptyState, PageHeader, Tabs } from './ui';
import { AdmissionDetail, AdmitModal, BedMap } from './Ipd';
import { useApi } from '@/lib/hooks';
import { useAuth } from '@/lib/auth';
import { useLiveRefresh } from '@/lib/realtime';
import { can } from '@/lib/roles';
import { fmtDate } from '@/lib/format';

/**
 * Inpatient list + chart. Used by doctors (their own patients), nurses (whole ward) and reception.
 * showMap adds the live bed map (nurse station / reception).
 */
export default function InpatientsScreen({ title = 'Inpatients', description, showMap = false, mineToggle = false }) {
  const { user } = useAuth();
  const [view, setView] = useState(showMap ? 'map' : 'list');
  const [status, setStatus] = useState('admitted');
  const [mine, setMine] = useState(true);
  const [selected, setSelected] = useState(null);
  const [admitting, setAdmitting] = useState(false);
  const list = useApi('/ipd/admissions', { status, mine: mineToggle ? String(mine) : undefined });
  const beds = useApi(view === 'map' ? '/ipd/beds' : null);
  useLiveRefresh('ipd', () => { list.reload(); beds.reload(); });

  if (selected) {
    return (
      <>
        <button className="btn-ghost mb-4 -ml-2" onClick={() => { setSelected(null); list.reload(); }}><ArrowLeft className="size-4" /> All inpatients</button>
        <AdmissionDetail id={selected} />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title={title}
        description={description}
        actions={can(user, 'ipd.admit') && <button className="btn-primary" onClick={() => setAdmitting(true)}><Plus className="size-4" /> Admit patient</button>}
      />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        {showMap && <Tabs value={view} onChange={setView} options={[{ value: 'map', label: 'Bed map' }, { value: 'list', label: 'List' }]} />}
        {view === 'list' && <Tabs value={status} onChange={setStatus} options={[{ value: 'admitted', label: 'Admitted' }, { value: 'discharged', label: 'Discharged' }]} />}
        {mineToggle && view === 'list' && <label className="flex items-center gap-2 text-[14px]"><input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} /> Only my patients</label>}
      </div>
      {view === 'map' ? (
        <BedMap data={beds.data} onBed={(b) => b.admission && setSelected(b.admission._id)} />
      ) : (
        <div className="panel">
          <DataTable loading={list.loading} rows={list.data} onRowClick={(a) => setSelected(a._id)} empty={<EmptyState icon={BedDouble} title={status === 'admitted' ? 'No one admitted right now' : 'No discharges yet'} />} columns={[
            { label: 'Patient', render: (a) => <div><p className="font-semibold">{a.patientName}</p><p className="font-mono text-[12px] text-muted">{a.admissionNo}</p></div> },
            { label: 'Bed', render: (a) => <span className="font-mono text-[13px]">{a.bedLabel}</span> },
            { label: 'Reason', render: (a) => <span className="line-clamp-1 max-w-[260px]">{a.reason}</span> },
            { label: 'Doctor', render: (a) => a.doctorName },
            { label: status === 'admitted' ? 'Admitted' : 'Discharged', render: (a) => fmtDate(status === 'admitted' ? a.admittedAt : a.dischargedAt) },
          ]} />
        </div>
      )}
      <AdmitModal open={admitting} onClose={() => setAdmitting(false)} onAdmitted={() => { list.reload(); beds.reload(); }} initialDoctorId={user.role === 'doctor' ? user.profileId : ''} />
    </>
  );
}
