'use client';

import { useState } from 'react';
import { BadgeCheck } from 'lucide-react';
import { Field, Panel, useSubmit } from './ui';
import { api } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { fmtDate } from '@/lib/format';

/**
 * ABHA (Ayushman Bharat Health Account) link. In "mock" mode only the format is checked;
 * with free ABDM sandbox credentials it is verified against the sandbox.
 */
export default function AbhaPanel({ patient, patientId, onLinked }) {
  const mode = useApi('/abha/mode');
  const [abha, setAbha] = useState('');
  const [run, busy] = useSubmit();
  const linked = patient?.abha?.display;
  const link = async (e) => {
    e.preventDefault();
    const path = patientId ? `/op/abha/${patientId}` : '/patient/abha';
    const r = await run(() => api(path, { method: 'POST', body: { abha }, full: true }), { success: (x) => x.message });
    if (r) { setAbha(''); onLinked?.(r.data); }
  };
  return (
    <Panel title="ABHA health ID">
      {linked && (
        <p className="mb-3 flex items-center gap-2 text-[14.5px]"><BadgeCheck className={`size-5 ${patient.abha.verified ? 'text-ok' : 'text-muted'}`} /> <span className="font-mono">{linked}</span> <span className="text-muted">· {patient.abha.verified ? 'verified with ABDM' : 'format checked'} · linked {fmtDate(patient.abha.linkedAt)}</span></p>
      )}
      <form onSubmit={link} className="flex flex-wrap items-end gap-2">
        <Field label={linked ? 'Replace ABHA' : '14-digit ABHA number or ABHA address'} name="abha" value={abha} onChange={(e) => setAbha(e.target.value)} placeholder="91-1234-5678-9012 or name@abdm" className="min-w-[260px] flex-1" />
        <button className="btn-outline" disabled={busy || abha.length < 4}>Link ABHA</button>
      </form>
      {mode.data?.mode === 'mock' && <p className="mt-2 text-[12.5px] text-muted">Demo mode: the number is format-checked only. Add free ABDM sandbox credentials to verify for real.</p>}
    </Panel>
  );
}
