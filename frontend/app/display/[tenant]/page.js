'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import clsx from 'clsx';
import Logo from '@/components/Logo';
import { useQueueDisplay } from '@/lib/realtime';

const pad = (n) => String(n ?? 0).padStart(3, '0');

/** Waiting-hall TV: open /display/main full-screen on a smart TV or a cheap laptop. No login. */
export default function QueueDisplay() {
  const { tenant } = useParams();
  const { queue, connected } = useQueueDisplay(tenant);
  const [now, setNow] = useState(null);
  useEffect(() => { setNow(new Date()); const t = setInterval(() => setNow(new Date()), 15000); return () => clearInterval(t); }, []);

  return (
    <div className="min-h-screen bg-ink px-8 py-6 text-white">
      <header className="mb-8 flex items-center justify-between">
        <Logo light />
        <div className="text-right">
          <p className="font-mono text-[34px] font-semibold tabular-nums">{now?.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}</p>
          <p className="text-[14px] text-white/50">{now?.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })} · <span className={connected ? 'text-led' : 'text-alert'}>{connected ? 'live' : 'reconnecting'}</span></p>
        </div>
      </header>
      {!queue ? <p className="text-center text-[22px] text-white/50">Loading today&apos;s queue…</p> : !queue.length ? <p className="text-center text-[26px] text-white/50">No OP queue right now.</p> : (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {queue.map((d) => (
            <section key={d.doctorId} className="rounded-[22px] border border-white/10 bg-white/[0.04] p-6">
              <p className="text-[15px] text-white/50">{d.department}</p>
              <p className="font-display text-[26px] font-semibold">{d.doctorName}</p>
              <div className="mt-5 flex items-end justify-between">
                <div>
                  <p className="text-[14px] text-white/50">Now serving</p>
                  <p className={clsx('font-mono text-[84px] font-semibold leading-none tabular-nums', d.current ? 'led-glow text-led' : 'text-white/20')}>{d.current ? pad(d.current) : '---'}</p>
                </div>
                <div className="text-right">
                  <p className="text-[14px] text-white/50">Next</p>
                  <p className="font-mono text-[28px] tabular-nums text-white/80">{d.next.map(pad).join('  ') || '—'}</p>
                  <p className="text-[13px] text-white/40">{d.waiting} waiting</p>
                </div>
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
