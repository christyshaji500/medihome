import InvoicesScreen from '@/components/InvoicesScreen';

export const metadata = { title: 'Care invoices' };
export default function Page() {
  return <InvoicesScreen title="Care invoices" description="One invoice line is added automatically for every completed shift, priced from the package." fixedType="caregiver" allowCreate={false} />;
}
