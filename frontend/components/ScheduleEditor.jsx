'use client';

import { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Spinner, useSubmit } from './ui';
import { api } from '@/lib/api';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Weekly OP timings editor. Saves all blocks at once (PUT /doctors/:id/schedule). */
export default function ScheduleEditor({ doctorId, onSaved }) {
  const [blocks, setBlocks] = useState(null);
  const [run, busy] = useSubmit();

  useEffect(() => {
    if (!doctorId) return;
    api(`/doctors/${doctorId}/schedule`).then((list) => setBlocks(list.map(({ weekday, start, end, slotMinutes, room }) => ({ weekday, start, end, slotMinutes, room: room || '' })))).catch(() => setBlocks([]));
  }, [doctorId]);

  if (!blocks) return <Spinner />;
  const set = (i, k, v) => setBlocks((b) => b.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const add = (weekday = 1) => setBlocks((b) => [...b, { weekday, start: '09:00', end: '13:00', slotMinutes: 15, room: '' }]);
  const copyToWeekdays = () => {
    const mon = blocks.filter((b) => Number(b.weekday) === 1);
    if (!mon.length) return;
    setBlocks((b) => [...b.filter((x) => ![2, 3, 4, 5, 6].includes(Number(x.weekday))), ...[2, 3, 4, 5, 6].flatMap((d) => mon.map((m) => ({ ...m, weekday: d })))]);
  };
  const save = () => run(() => api(`/doctors/${doctorId}/schedule`, { method: 'PUT', body: { blocks: blocks.map((b) => ({ ...b, weekday: Number(b.weekday), slotMinutes: Number(b.slotMinutes) })) } }), { success: 'Timings saved' }).then((r) => r && onSaved?.());
  const sorted = blocks.map((b, i) => ({ ...b, i })).sort((a, b) => a.weekday - b.weekday || a.start.localeCompare(b.start));
  const perDay = (d) => blocks.filter((b) => Number(b.weekday) === d).reduce((s, b) => {
    const [sh, sm] = b.start.split(':').map(Number); const [eh, em] = b.end.split(':').map(Number);
    return s + Math.max(0, Math.floor(((eh * 60 + em) - (sh * 60 + sm)) / (Number(b.slotMinutes) || 15)));
  }, 0);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-7 gap-1.5">
        {DAYS.map((d, i) => (
          <button key={d} type="button" onClick={() => add(i)} className="rounded-[10px] border border-line bg-white px-1 py-2 text-center hover:border-ink/30" title={`Add a block on ${d}`}>
            <p className="text-[12.5px] font-semibold">{d}</p>
            <p className="text-[11.5px] text-muted tabular-nums">{perDay(i)} slots</p>
          </button>
        ))}
      </div>
      {!blocks.length && <p className="rounded-[12px] bg-paper px-4 py-6 text-center text-[14px] text-muted">No OP timings yet. Patients can still be booked without a time slot.</p>}
      <div className="space-y-2">
        {sorted.map((b) => (
          <div key={b.i} className="grid grid-cols-2 items-center gap-2 rounded-[12px] border border-line bg-paper/50 p-2.5 sm:grid-cols-[1fr_1fr_1fr_0.9fr_1fr_auto]">
            <select className="field" value={b.weekday} onChange={(e) => set(b.i, 'weekday', Number(e.target.value))} aria-label="Day">{DAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}</select>
            <input className="field" type="time" value={b.start} onChange={(e) => set(b.i, 'start', e.target.value)} aria-label="Start" />
            <input className="field" type="time" value={b.end} onChange={(e) => set(b.i, 'end', e.target.value)} aria-label="End" />
            <select className="field" value={b.slotMinutes} onChange={(e) => set(b.i, 'slotMinutes', e.target.value)} aria-label="Slot length">{[10, 15, 20, 30, 45, 60].map((m) => <option key={m} value={m}>{m} min</option>)}</select>
            <input className="field" placeholder="Room" value={b.room} onChange={(e) => set(b.i, 'room', e.target.value)} aria-label="Room" />
            <button type="button" className="btn-ghost px-2 text-muted" onClick={() => setBlocks((x) => x.filter((_, j) => j !== b.i))} aria-label="Remove block"><Trash2 className="size-4" /></button>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap justify-between gap-2">
        <div className="flex gap-2">
          <button type="button" className="btn-sm btn-outline" onClick={() => add(1)}><Plus className="size-4" /> Add block</button>
          <button type="button" className="btn-sm btn-ghost" onClick={copyToWeekdays}>Copy Monday to Tue–Sat</button>
        </div>
        <button type="button" className="btn-primary" onClick={save} disabled={busy}>Save timings</button>
      </div>
    </div>
  );
}
