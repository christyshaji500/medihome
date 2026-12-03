'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import clsx from 'clsx';
import { AlertTriangle, Bot, CalendarPlus, Send } from 'lucide-react';
import { PageHeader, Spinner } from '@/components/ui';
import { api } from '@/lib/api';
import { useI18n } from '@/lib/i18n';

export default function Assistant() {
  const { t } = useI18n();
  const [messages, setMessages] = useState([{ role: 'assistant', content: 'Hello! Tell me what is bothering you and for how long. I will suggest which department to see. I am not a doctor and cannot diagnose.' }]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState(null);
  const end = useRef(null);
  useEffect(() => end.current?.scrollIntoView({ behavior: 'smooth' }), [messages]);

  const send = async (e) => {
    e.preventDefault();
    if (!input.trim()) return;
    const msg = input.trim();
    const history = messages.slice(1).slice(-8);
    setMessages((m) => [...m, { role: 'user', content: msg }]);
    setInput('');
    setBusy(true);
    try {
      const r = await api('/ai/triage', { method: 'POST', body: { message: msg, history } });
      setLast(r);
      setMessages((m) => [...m, { role: 'assistant', content: r.reply, urgency: r.urgency }]);
    } catch (err) {
      setMessages((m) => [...m, { role: 'assistant', content: err.message, error: true }]);
    } finally { setBusy(false); }
  };

  return (
    <div className="mx-auto flex max-w-[760px] flex-col">
      <PageHeader title={t('assistant.title')} description={t('assistant.disclaimer')} />
      <div className="panel flex min-h-[420px] flex-col">
        <ul className="flex-1 space-y-3 overflow-y-auto p-5" aria-live="polite">
          {messages.map((m, i) => (
            <li key={i} className={clsx('flex gap-2', m.role === 'user' && 'justify-end')}>
              {m.role === 'assistant' && <span className="grid size-8 shrink-0 place-items-center rounded-full bg-scrub-tint text-scrub"><Bot className="size-4" /></span>}
              <p className={clsx('max-w-[80%] whitespace-pre-line rounded-[16px] px-4 py-2.5 text-[14.5px]',
                m.role === 'user' ? 'bg-ink text-white' : m.urgency === 'emergency' ? 'border border-alert bg-alert-tint font-semibold text-alert' : m.error ? 'bg-alert-tint text-alert' : 'bg-paper')}>
                {m.urgency === 'emergency' && <AlertTriangle className="mb-1 size-5" />}{m.content}
              </p>
            </li>
          ))}
          {busy && <li className="flex gap-2"><span className="grid size-8 place-items-center rounded-full bg-scrub-tint"><Spinner className="size-4" /></span></li>}
          <li ref={end} />
        </ul>
        {last?.suggestedDepartment && last.urgency !== 'emergency' && (
          <div className="mx-5 mb-3 flex flex-wrap items-center justify-between gap-2 rounded-[12px] bg-scrub-tint px-4 py-2.5 text-[14px] text-scrub">
            <span>Suggested: <b>{last.suggestedDepartment}</b>{last.urgency === 'soon' && ' — try to be seen today'}</span>
            <Link href={`/patient/book?department=${encodeURIComponent(last.suggestedDepartment)}`} className="btn-sm btn-primary"><CalendarPlus className="size-4" /> Book</Link>
          </div>
        )}
        <form onSubmit={send} className="flex gap-2 border-t border-line p-3">
          <input className="field" value={input} onChange={(e) => setInput(e.target.value)} placeholder={t('assistant.placeholder')} aria-label="Your message" maxLength={1500} />
          <button className="btn-primary" disabled={busy || !input.trim()} aria-label="Send"><Send className="size-4" /></button>
        </form>
      </div>
    </div>
  );
}
