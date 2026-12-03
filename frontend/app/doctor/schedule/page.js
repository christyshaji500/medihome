'use client';

import { PageHeader, Panel } from '@/components/ui';
import ScheduleEditor from '@/components/ScheduleEditor';
import { useAuth } from '@/lib/auth';

export default function MySchedulePage() {
  const { user } = useAuth();
  return (
    <>
      <PageHeader title="My OP timings" description="Patients and reception can only book the slots inside these blocks. Approved leave blocks the whole day automatically." />
      <Panel><ScheduleEditor doctorId={user.profileId} /></Panel>
    </>
  );
}
