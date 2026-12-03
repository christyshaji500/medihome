'use client';

import { useState } from 'react';
import { Wallet } from 'lucide-react';
import { EmptyState, PageHeader, Stat, Tabs } from '@/components/ui';
import { InvoiceModal, InvoiceTable } from '@/components/Billing';
import { useApi } from '@/lib/hooks';
import { useI18n } from '@/lib/i18n';
import { useLiveRefresh } from '@/lib/realtime';
import { fmtMoney } from '@/lib/format';

export default function PatientBills() {
  const { t } = useI18n();
  const [status, setStatus] = useState('unpaid,partially-paid');
  const { data, loading, reload, setData } = useApi('/billing/invoices', { status });
  const all = useApi('/billing/invoices');
  const [open, setOpen] = useState(null);
  useLiveRefresh('invoices', () => { reload(); all.reload(); });
  const due = (all.data || []).filter((i) => i.status !== 'void').reduce((s, i) => s + i.balance, 0);
  const paid = (all.data || []).reduce((s, i) => s + i.paid, 0);
  return (
    <>
      <PageHeader title={t('nav.Bills & payments')} description="Consultation, lab, inpatient, pharmacy and home-care bills. Pay online by UPI or card, or at the hospital counter." />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-3">
        <Stat label={t('patient.outstanding')} value={all.data ? fmtMoney(due) : undefined} tone={due ? 'alert' : 'ok'} icon={Wallet} />
        <Stat label="Paid so far" value={all.data ? fmtMoney(paid) : undefined} />
      </div>
      <div className="mb-4"><Tabs value={status} onChange={setStatus} options={[{ value: 'unpaid,partially-paid', label: 'Due' }, { value: 'paid', label: 'Paid' }, { value: '', label: 'All' }]} /></div>
      <div className="panel"><InvoiceTable rows={data} loading={loading} onOpen={setOpen} showPatient={false} empty={<EmptyState icon={Wallet} title={status.includes('unpaid') ? t('patient.allPaid') : 'No bills here'} />} /></div>
      <InvoiceModal invoice={open} onClose={() => setOpen(null)} onChanged={(inv) => { setOpen(inv); setData((r) => r?.map((x) => (x._id === inv._id ? inv : x))); all.reload(); }} />
    </>
  );
}
