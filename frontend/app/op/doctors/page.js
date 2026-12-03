'use client';

import { PageHeader, ErrorNote } from '@/components/ui';
import DoctorDirectory from '@/components/DoctorDirectory';
import { useApi } from '@/lib/hooks';

export default function OpDoctors() {
  const doctors = useApi('/op/listDoctor');
  const departments = useApi('/op/departments');
  return (
    <>
      <PageHeader title="Doctors" description="Who is available, by department. Blocked doctors are hidden." />
      <ErrorNote error={doctors.error} onRetry={doctors.reload} />
      <DoctorDirectory doctors={doctors.data} departments={departments.data} loading={doctors.loading} />
    </>
  );
}
