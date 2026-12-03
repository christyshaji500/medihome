'use client';

import { useEffect, useState } from 'react';

const ROWS = [
  { dept: 'General Medicine', room: 'OP 1', doctor: 'Dr. Arjun Pillai', now: 14 },
  { dept: 'Cardiology', room: 'OP 4', doctor: 'Dr. Meera Nair', now: 6 },
  { dept: 'Oncology', room: 'OP 7', doctor: 'Dr. Ram Das', now: 3 },
  { dept: 'Paediatrics', room: 'OP 2', doctor: 'Dr. Sara Thomas', now: 9 },
];

const pad = (n) => String(n).padStart(3, '0');

/** The OP "now serving" display that hangs over every Indian hospital waiting hall. */
export default function TokenBoard() {
  const [rows, setRows] = useState(ROWS);
  const [changed, setChanged] = useState(-1);
  const [clock, setClock] = useState('');

  useEffect(() => {
    const tick = () => setClock(new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }));
    tick();
    const c = setInterval(tick, 15000);
    let i = 0;
    const t = setInterval(() => {
      const idx = [2, 0, 3, 1][i++ % 4];
      setRows((r) => r.map((row, j) => (j === idx ? { ...row, now: row.now + 1 } : row)));
      setChanged(idx);
    }, 2600);
    return () => { clearInterval(t); clearInterval(c); };
  }, []);

  return (
    <div className="relative rounded-[26px] bg-ink p-2.5 shadow-lift" aria-label="Example token display board">
      <div className="rounded-[20px] border border-white/10 bg-[#0A1F22] p-5 sm:p-6">
        <div className="mb-5 flex items-center justify-between text-[13px] text-white/55">
          <span className="flex items-center gap-2">
            <span className="size-2 animate-pulseDot rounded-full bg-[#5FC2AC]" aria-hidden />
            Outpatient block, ground floor
          </span>
          <span className="font-mono tabular-nums text-white/70">{clock}</span>
        </div>
        <div className="grid grid-cols-[1fr_auto_auto] items-center gap-x-5 border-b border-white/10 pb-2 text-[12px] text-white/40">
          <span>Department</span><span>Room</span><span className="text-right">Now serving</span>
        </div>
        <ul>
          {rows.map((r, i) => (
            <li key={r.dept} className="grid grid-cols-[1fr_auto_auto] items-center gap-x-5 border-b border-white/[0.06] py-3.5 last:border-0">
              <div className="min-w-0">
                <p className="truncate font-display text-[17px] font-medium text-white">{r.dept}</p>
                <p className="truncate text-[12.5px] text-white/45">{r.doctor}</p>
              </div>
              <span className="font-mono text-[13px] text-white/60">{r.room}</span>
              <span style={{ perspective: 400 }} className="min-w-[96px] text-right">
                <span
                  key={r.now}
                  className={`led-glow inline-block font-mono text-[30px] font-semibold leading-none tabular-nums text-led ${changed === i ? 'animate-flip' : ''}`}
                >
                  {pad(r.now)}
                </span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
