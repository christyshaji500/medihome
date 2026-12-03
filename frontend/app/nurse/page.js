import InpatientsScreen from '@/components/InpatientsScreen';

export const metadata = { title: 'Nurse station' };
export default function Page() {
  return <InpatientsScreen title="Nurse station" description="Live bed map. Click an occupied bed to record vitals and nursing notes." showMap />;
}
