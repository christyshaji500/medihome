'use client';

/** Seven-day bar chart with direct labels. Points: [{ _id: 'YYYY-MM-DD', n|total }] */
export default function WeekBars({ points = [], valueKey = 'n', format = (v) => v, color = '#1E7A6B' }) {
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (6 - i));
    const key = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    const hit = points.find((p) => p._id === key);
    return { key, label: d.toLocaleDateString('en-IN', { weekday: 'short' }), value: hit ? hit[valueKey] : 0, today: i === 6 };
  });
  const max = Math.max(1, ...days.map((d) => d.value));
  return (
    <div className="flex h-[180px] items-end gap-2.5" role="img" aria-label={days.map((d) => `${d.label}: ${format(d.value)}`).join(', ')}>
      {days.map((d) => (
        <div key={d.key} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5">
          <span className="text-[11.5px] font-semibold tabular-nums text-muted">{d.value ? format(d.value) : ''}</span>
          <div
            className="w-full max-w-[44px] rounded-t-[6px] transition-[height] duration-500"
            style={{ height: `${Math.max(3, (d.value / max) * 120)}px`, background: d.today ? color : `${color}55` }}
          />
          <span className={`text-[12px] ${d.today ? 'font-semibold text-ink' : 'text-muted'}`}>{d.today ? 'Today' : d.label}</span>
        </div>
      ))}
    </div>
  );
}
