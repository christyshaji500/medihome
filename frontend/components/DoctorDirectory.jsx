'use client';

import { useMemo, useState } from 'react';
import { Stethoscope } from 'lucide-react';
import { Avatar, EmptyState, Spinner, Tabs } from './ui';

/** Doctors grouped by department — used by reception and patients. */
export default function DoctorDirectory({ doctors, departments, loading, action }) {
  const [dept, setDept] = useState('all');
  const list = useMemo(() => (doctors || []).filter((d) => dept === 'all' || d.department === dept), [doctors, dept]);
  if (loading && !doctors) return <Spinner />;
  return (
    <>
      <div className="mb-5 overflow-x-auto">
        <Tabs value={dept} onChange={setDept} options={[{ value: 'all', label: 'All' }, ...(departments || []).map((d) => ({ value: d.departmentName, label: d.departmentName, count: d.doctorCount }))]} />
      </div>
      {!list.length ? <EmptyState icon={Stethoscope} title="No doctors in this department yet" /> : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {list.map((d) => (
            <article key={d._id} className="panel flex flex-col p-5">
              <div className="flex items-center gap-3.5">
                <Avatar name={`${d.firstName} ${d.lastName}`} size={48} color="#1E7A6B" />
                <div className="min-w-0">
                  <h2 className="truncate font-display text-[18px] font-semibold">Dr. {d.firstName} {d.lastName}</h2>
                  <p className="text-[14px] text-scrub">{d.department}</p>
                </div>
              </div>
              <dl className="mt-4 grid grid-cols-3 gap-2 border-t border-line/70 pt-4 text-[13.5px]">
                <div><dt className="text-muted">Qualification</dt><dd className="font-medium">{d.qualification || '—'}</dd></div>
                <div><dt className="text-muted">Experience</dt><dd className="font-medium">{d.experienceYears ? `${d.experienceYears} yrs` : '—'}</dd></div>
                <div><dt className="text-muted">Fee</dt><dd className="font-medium">₹{d.consultationFee}</dd></div>
              </dl>
              {action && <div className="mt-4">{action(d)}</div>}
            </article>
          ))}
        </div>
      )}
    </>
  );
}
