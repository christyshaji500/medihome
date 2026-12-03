'use client';

import { CalendarOff } from 'lucide-react';
import { PageHeader, Panel, Field, Badge, EmptyState, ErrorNote, Spinner, useSubmit } from '@/components/ui';
import { useApi, useForm } from '@/lib/hooks';
import { api } from '@/lib/api';
import { fmtDate, todayISO } from '@/lib/format';

export default function DoctorLeave() {
  const { data, loading, error, reload } = useApi('/doctor/leaves');
  const form = useForm({ from: todayISO(), to: todayISO(), reason: '' });
  const [run, busy] = useSubmit();

  const submit = async (e) => {
    e.preventDefault();
    const ok = await run(() => api('/doctor/applyLeave', { method: 'POST', body: form.values }), { success: 'Leave request sent to admin', setErrors: form.setErrors });
    if (ok) { form.reset({ from: todayISO(), to: todayISO(), reason: '' }); reload(); }
  };

  return (
    <>
      <PageHeader title="Leave" description="Apply for leave. The admin approves or declines it." />
      <div className="grid gap-6 lg:grid-cols-[380px_1fr]">
        <Panel title="Apply for leave">
          <form onSubmit={submit} className="grid gap-4">
            <div className="grid grid-cols-2 gap-3">
              <Field label="From" type="date" name="from" value={form.values.from} onChange={form.set('from')} min={todayISO()} required />
              <Field label="To" type="date" name="to" value={form.values.to} onChange={form.set('to')} min={form.values.from} required />
            </div>
            <Field as="textarea" label="Reason" name="reason" value={form.values.reason} onChange={form.set('reason')} error={form.errors.reason} required placeholder="Attending a conference in Chennai" />
            <button className="btn-accent" disabled={busy}>Send request</button>
          </form>
        </Panel>
        <Panel title="Your requests" padded={false}>
          <ErrorNote error={error} onRetry={reload} />
          {loading && !data ? <div className="p-5"><Spinner /></div> : !data?.length ? <EmptyState icon={CalendarOff} title="No leave requests yet" /> : (
            <ul className="divide-y divide-line/70">
              {data.map((l) => (
                <li key={l._id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                  <div>
                    <p className="font-semibold">{fmtDate(l.from)} to {fmtDate(l.to)}</p>
                    <p className="text-[14px] text-muted">{l.reason}</p>
                  </div>
                  <Badge status={l.status} />
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </>
  );
}
