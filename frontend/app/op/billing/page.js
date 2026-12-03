import InvoicesScreen from '@/components/InvoicesScreen';

export const metadata = { title: 'Billing counter' };
export default function Page() {
  return <InvoicesScreen title="Billing counter" description="Collect consultation, lab and inpatient payments. Bills are created automatically when appointments are booked, tests are ordered and patients are discharged." />;
}
