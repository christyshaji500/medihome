'use client';

import { useEffect, useState } from 'react';
import { Search, X } from 'lucide-react';
import { api } from '@/lib/api';
import { useDebounced } from '@/lib/hooks';
import { fullName } from '@/lib/format';

/** Type-ahead patient search for reception. */
export default function PatientPicker({ value, onChange, label = 'Patient' }) {
  const [q, setQ] = useState('');
  const [results, setResults] = useState([]);
  const [open, setOpen] = useState(false);
  const query = useDebounced(q, 250);

  useEffect(() => {
    if (!query) { setResults([]); return; }
    api('/patients', { query: { q: query } }).then((r) => setResults(r.slice(0, 8))).catch(() => setResults([]));
  }, [query]);

  if (value) {
    return (
      <div>
        <p className="field-label">{label}</p>
        <div className="flex items-center justify-between rounded-[10px] border border-scrub/40 bg-scrub-tint px-3.5 py-2.5">
          <div>
            <p className="font-semibold">{fullName(value)}</p>
            <p className="text-[13px] text-muted"><span className="font-mono">{value.patientNo}</span> · {value.phoneNumber || 'no phone'}</p>
          </div>
          <button type="button" className="rounded-md p-1 text-muted hover:text-ink" onClick={() => onChange(null)} aria-label="Change patient"><X className="size-4" /></button>
        </div>
      </div>
    );
  }

  return (
    <div className="relative">
      <label htmlFor="patient-search" className="field-label">{label}</label>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
        <input id="patient-search" className="field pl-9" placeholder="Search by name, phone or MH number" value={q} onChange={(e) => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} autoComplete="off" />
      </div>
      {open && q && (
        <ul className="absolute z-10 mt-1 max-h-64 w-full overflow-auto rounded-[12px] border border-line bg-white py-1 shadow-lift">
          {results.length ? results.map((p) => (
            <li key={p._id}>
              <button type="button" className="flex w-full items-center justify-between px-3.5 py-2.5 text-left hover:bg-paper" onClick={() => { onChange(p); setOpen(false); setQ(''); }}>
                <span className="font-semibold">{fullName(p)}</span>
                <span className="text-[13px] text-muted"><span className="font-mono">{p.patientNo}</span> · {p.phoneNumber}</span>
              </button>
            </li>
          )) : <li className="px-3.5 py-3 text-[14px] text-muted">No patient found. Register them from the Patients page.</li>}
        </ul>
      )}
    </div>
  );
}
