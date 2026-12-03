import InpatientsScreen from '@/components/InpatientsScreen';

export const metadata = { title: 'Admissions' };
export default function Page() {
  return <InpatientsScreen title="Admissions & beds" description="Admit patients to a free bed, move them between wards and see who is where. Room and nursing charges are billed at discharge." showMap />;
}
