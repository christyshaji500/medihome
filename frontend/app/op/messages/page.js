'use client';

import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Send, MessageSquareText } from 'lucide-react';
import { PageHeader, Panel, Field, EmptyState, ErrorNote, Spinner, useSubmit } from '@/components/ui';
import PatientPicker from '@/components/PatientPicker';
import { useApi } from '@/lib/hooks';
import { api } from '@/lib/api';
import { fmtDateTime, fullName } from '@/lib/format';

const TEMPLATES = [
  { label: 'Appointment reminder', text: 'Reminder: you have an appointment at Medihome tomorrow. Please arrive 15 minutes early with this message.' },
  { label: 'Report ready', text: 'Your lab report is ready. You can view it in the Medihome patient portal or collect it from the lab counter.' },
  { label: 'Doctor on leave', text: 'Your doctor is on leave on your appointment date. Please call reception to reschedule.' },
];

function Messages() {
  const params = useSearchParams();
  const history = useApi('/op/messages');
  const [patient, setPatient] = useState(null);
  const [phone, setPhone] = useState('');
  const [body, setBody] = useState('');
  const [channel, setChannel] = useState('sms');
  const [run, busy] = useSubmit();

  useEffect(() => {
    const id = params.get('patient');
    if (id) api(`/op/patientDetails/${id}`).then(setPatient).catch(() => {});
  }, [params]);

  const send = async (e) => {
    e.preventDefault();
    const ok = await run(() => api('/op/sendMessage', { method: 'POST', body: { patientId: patient?._id, phoneNumber: patient?.phoneNumber || phone, body, channel } }), { success: 'Message sent' });
    if (ok) { setBody(''); history.reload(); }
  };

  return (
    <>
      <PageHeader title="Messages" description="Send reminders and updates to patients by SMS or WhatsApp." />
      <div className="grid gap-6 lg:grid-cols-[1fr_1fr]">
        <Panel title="New message">
          <form onSubmit={send} className="space-y-4">
            <PatientPicker value={patient} onChange={setPatient} label="To patient" />
            {!patient && <Field label="Or a phone number" type="tel" name="phone" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="98765 43210" />}
            <div>
              <p className="field-label">Start from a template</p>
              <div className="flex flex-wrap gap-2">
                {TEMPLATES.map((t) => <button type="button" key={t.label} className="btn-sm btn-outline" onClick={() => setBody(t.text)}>{t.label}</button>)}
              </div>
            </div>
            <Field as="textarea" label="Message" name="body" value={body} onChange={(e) => setBody(e.target.value)} required maxLength={480} hint={`${body.length}/480 characters`} />
            <div className="flex items-center justify-between gap-3">
              <div className="flex gap-4 text-[14px]">
                {['sms', 'whatsapp'].map((c) => (
                  <label key={c} className="flex items-center gap-2"><input type="radio" name="channel" checked={channel === c} onChange={() => setChannel(c)} className="accent-[#2563A8]" />{c === 'sms' ? 'SMS' : 'WhatsApp'}</label>
                ))}
              </div>
              <button className="btn btn-primary bg-band-op hover:bg-band-op/90" disabled={busy || (!patient && !phone) || !body}><Send className="size-4" /> Send</button>
            </div>
          </form>
        </Panel>
        <Panel title="Sent" padded={false}>
          <ErrorNote error={history.error} onRetry={history.reload} />
          {history.loading && !history.data ? <div className="p-5"><Spinner /></div> : !history.data?.length ? <EmptyState icon={MessageSquareText} title="No messages sent yet" /> : (
            <ul className="max-h-[560px] divide-y divide-line/70 overflow-y-auto">
              {history.data.map((m) => (
                <li key={m._id} className="px-5 py-4">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="font-semibold">{m.patientName || m.phoneNumber}</p>
                    <span className="text-[12.5px] text-muted">{fmtDateTime(m.createdAt)}</span>
                  </div>
                  <p className="mt-1 text-[14px] text-muted">{m.body}</p>
                  <p className="mt-1.5 text-[12.5px] text-muted">{m.channel === 'sms' ? 'SMS' : 'WhatsApp'} to {m.phoneNumber} · by {m.sentBy}</p>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </>
  );
}

export default function MessagesPage() {
  return <Suspense fallback={null}><Messages /></Suspense>;
}
