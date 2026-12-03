'use client';

import clsx from 'clsx';
import { useApi } from '@/lib/hooks';
import { Spinner } from './ui';

/** Shows a doctor's free time slots for a date (from their weekly timings, leave and bookings). */
export default function SlotPicker({ doctorId, date, value, onChange, label = 'Time' }) {
  const { data, loading, error } = useApi(doctorId && date ? `/doctors/${doctorId}/slots` : null, { date });
  if (!doctorId || !date) return <div><p className="field-label">{label}</p><p className="text-[13.5px] text-muted">Choose a doctor and date to see free times.</p></div>;
  return (
    <div>
      <p className="field-label">{label}</p>
      {loading && !data ? <Spinner className="size-4" /> : error ? <p className="text-[13.5px] text-alert">{error.message}</p> : data?.onLeave ? (
        <p className="rounded-[10px] bg-amber-tint px-3 py-2 text-[13.5px] text-amber">The doctor is on leave that day. Pick another date.</p>
      ) : !data?.hasSchedule ? (
        <p className="text-[13.5px] text-muted">No fixed timings for this doctor — a token is given in order of arrival.</p>
      ) : !data.slots.length ? (
        <p className="rounded-[10px] bg-paper px-3 py-2 text-[13.5px] text-muted">No OP on this day. Try another date.</p>
      ) : (
        <div className="flex max-h-44 flex-wrap gap-1.5 overflow-y-auto">
          {data.slots.map((s) => (
            <button
              type="button" key={s.time} disabled={!s.available} aria-pressed={value === s.time}
              onClick={() => onChange(value === s.time ? '' : s.time)}
              className={clsx('rounded-[8px] border px-2.5 py-1.5 font-mono text-[12.5px] transition-colors',
                value === s.time ? 'border-ink bg-ink text-white' : s.available ? 'border-line bg-white hover:border-ink/30' : 'cursor-not-allowed border-line bg-paper text-muted/50 line-through')}
              title={s.available ? 'Free' : 'Booked'}
            >
              {s.time}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
