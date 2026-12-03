import InpatientsScreen from '@/components/InpatientsScreen';

export const metadata = { title: 'Inpatients' };
export default function Page() {
  return <InpatientsScreen title="Inpatients" description="Your admitted patients. Open one to add round notes, see the vitals trend, or discharge with an AI-drafted summary you review first." mineToggle />;
}
