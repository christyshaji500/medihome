'use client';

/**
 * Vitals over time as small multiples: one sparkline row per measurement, each on its own
 * honest scale (min–max shown), with the latest value and its normal range beside it.
 * Separate rows avoid the misleading look of unrelated units sharing one axis.
 */
const SERIES = [
  { key: 'bpSystolic', label: 'BP systolic', unit: 'mmHg', normal: [90, 140] },
  { key: 'bpDiastolic', label: 'BP diastolic', unit: 'mmHg', normal: [60, 90] },
  { key: 'pulse', label: 'Pulse', unit: 'bpm', normal: [60, 100] },
  { key: 'spo2', label: 'SpO₂', unit: '%', normal: [95, 100] },
  { key: 'temperature', label: 'Temperature', unit: '°F', normal: [97, 99.5] },
  { key: 'sugar', label: 'Blood sugar', unit: 'mg/dL', normal: [70, 180] },
  { key: 'respRate', label: 'Resp. rate', unit: '/min', normal: [12, 20] },
];

function Spark({ points, normal, W = 260, H = 34 }) {
  const vals = points.map((p) => p.v);
  const lo = Math.min(...vals, normal[0]);
  const hi = Math.max(...vals, normal[1]);
  const span = hi - lo || 1;
  const t0 = points[0].t;
  const t1 = Math.max(points[points.length - 1].t, t0 + 1);
  const x = (t) => 3 + ((t - t0) / (t1 - t0)) * (W - 6);
  const y = (v) => H - 3 - ((v - lo) / span) * (H - 6);
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-[34px] w-full" preserveAspectRatio="none" aria-hidden>
      <rect x="0" width={W} y={y(normal[1])} height={Math.max(1, y(normal[0]) - y(normal[1]))} fill="#E3F1EC" />
      <path d={d} fill="none" stroke="#0F2A2E" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      {points.map((p, i) => {
        const out = p.v < normal[0] || p.v > normal[1];
        return <circle key={i} cx={x(p.t)} cy={y(p.v)} r={i === points.length - 1 ? 3.2 : 2.2} fill={out ? '#C2412D' : '#1E7A6B'} />;
      })}
    </svg>
  );
}

export default function VitalsChart({ data = [] }) {
  const rows = SERIES.map((s) => ({
    ...s,
    points: data.filter((p) => p && p[s.key] != null && p[s.key] !== '').map((p) => ({ t: new Date(p.at).getTime(), v: Number(p[s.key]) })).sort((a, b) => a.t - b.t),
  })).filter((r) => r.points.length);
  if (!rows.length) return <p className="py-10 text-center text-[14px] text-muted">No vitals recorded yet.</p>;
  const first = Math.min(...rows.map((r) => r.points[0].t));
  const last = Math.max(...rows.map((r) => r.points[r.points.length - 1].t));
  const fmt = (t) => new Date(t).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric' });
  return (
    <div>
      <ul className="divide-y divide-line/60">
        {rows.map((r) => {
          const latest = r.points[r.points.length - 1].v;
          const out = latest < r.normal[0] || latest > r.normal[1];
          return (
            <li key={r.key} className="grid grid-cols-[110px_1fr_92px] items-center gap-3 py-2.5">
              <span className="text-[13px] text-muted">{r.label}</span>
              {r.points.length > 1 ? <Spark points={r.points} normal={r.normal} /> : <span className="text-[12px] text-muted">one reading</span>}
              <span className="text-right">
                <span className={`font-display text-[17px] font-semibold tabular-nums ${out ? 'text-alert' : ''}`}>{latest}</span>
                <span className="ml-1 text-[11.5px] text-muted">{r.unit}</span>
              </span>
            </li>
          );
        })}
      </ul>
      <p className="mt-2 flex justify-between text-[11.5px] text-muted">
        <span>{fmt(first)}</span>
        <span className="flex items-center gap-1.5"><span className="inline-block h-2.5 w-4 rounded-sm bg-[#E3F1EC]" /> normal range · <span className="inline-block size-2 rounded-full bg-alert" /> outside</span>
        <span>{fmt(last)}</span>
      </p>
    </div>
  );
}
