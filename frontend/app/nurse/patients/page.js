import InpatientsScreen from '@/components/InpatientsScreen';

export const metadata = { title: 'Inpatients' };
export default function Page() {
  return <InpatientsScreen title="Inpatients" description="Everyone currently admitted. Open a patient to chart vitals — the trend updates for the doctor straight away." />;
}
