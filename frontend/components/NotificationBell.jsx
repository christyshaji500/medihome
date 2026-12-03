'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import clsx from 'clsx';
import { Bell } from 'lucide-react';
import { api } from '@/lib/api';
import { useNotificationStream } from '@/lib/realtime';
import { useI18n } from '@/lib/i18n';
import { useToast } from './ui';

const KIND_DOT = { urgent: 'bg-alert', warning: 'bg-amber', success: 'bg-ok', info: 'bg-scrub' };
const ago = (d) => {
  const s = Math.floor((Date.now() - new Date(d)) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
};

export default function NotificationBell({ dark = true }) {
  const { t } = useI18n();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [data, setData] = useState({ items: [], unread: 0 });
  const ref = useRef(null);

  const load = useCallback(() => api('/notifications').then(setData).catch(() => {}), []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const close = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  useNotificationStream((n) => {
    setData((d) => ({ items: [{ ...n, read: false }, ...d.items].slice(0, 50), unread: d.unread + 1 }));
    toast(n.title + (n.body ? ` — ${n.body}` : ''), n.kind === 'urgent' || n.kind === 'warning' ? 'error' : 'ok');
  });

  const readAll = async () => {
    await api('/notifications/read-all', { method: 'POST', body: {} }).catch(() => {});
    setData((d) => ({ items: d.items.map((n) => ({ ...n, read: true })), unread: 0 }));
  };
  const readOne = (n) => {
    if (n.read) return;
    api(`/notifications/${n._id}/read`, { method: 'POST', body: {} }).catch(() => {});
    setData((d) => ({ items: d.items.map((x) => (x._id === n._id ? { ...x, read: true } : x)), unread: Math.max(0, d.unread - 1) }));
  };

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((o) => !o)}
        className={clsx('relative rounded-[10px] p-2 transition-colors', dark ? 'text-white/70 hover:bg-white/10 hover:text-white' : 'text-muted hover:bg-ink/5 hover:text-ink')}
        aria-label={`${t('common.notifications')}${data.unread ? `, ${data.unread} unread` : ''}`}
      >
        <Bell className="size-5" />
        {data.unread > 0 && <span className="absolute right-1 top-1 grid min-w-[18px] place-items-center rounded-full bg-alert px-1 text-[10.5px] font-bold leading-[18px] text-white">{data.unread > 9 ? '9+' : data.unread}</span>}
      </button>
      {open && (
        <div className={clsx('animate-rise absolute z-50 mt-2 w-[340px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-[16px] border border-line bg-white text-ink shadow-lift', dark ? 'left-0' : 'right-0')}>
          <div className="flex items-center justify-between border-b border-line/70 px-4 py-3">
            <p className="font-display text-[16px] font-semibold">{t('common.notifications')}</p>
            {data.unread > 0 && <button className="text-[13px] font-semibold text-scrub" onClick={readAll}>{t('common.markAllRead')}</button>}
          </div>
          <ul className="max-h-[420px] overflow-y-auto">
            {!data.items.length && <li className="px-4 py-8 text-center text-[14px] text-muted">{t('common.noNotifications')}</li>}
            {data.items.map((n) => {
              const body = (
                <div className={clsx('flex gap-3 px-4 py-3 transition-colors hover:bg-paper', !n.read && 'bg-scrub-tint/40')}>
                  <span className={clsx('mt-1.5 size-2 shrink-0 rounded-full', n.read ? 'bg-line' : KIND_DOT[n.kind] || 'bg-scrub')} />
                  <div className="min-w-0">
                    <p className="text-[14px] font-semibold leading-snug">{n.title}</p>
                    {n.body && <p className="text-[13px] text-muted">{n.body}</p>}
                    <p className="mt-0.5 text-[12px] text-muted/80">{ago(n.createdAt)}</p>
                  </div>
                </div>
              );
              return (
                <li key={n._id} className="border-b border-line/50 last:border-0">
                  {n.link ? <Link href={n.link} onClick={() => { readOne(n); setOpen(false); }}>{body}</Link> : <button className="w-full text-left" onClick={() => readOne(n)}>{body}</button>}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
