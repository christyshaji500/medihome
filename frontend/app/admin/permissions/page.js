'use client';

import { useEffect, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { PageHeader, Spinner, useSubmit } from '@/components/ui';
import { api } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { ROLES } from '@/lib/roles';

export default function PermissionsPage() {
  const { data, reload } = useApi('/admin/permissions');
  const [draft, setDraft] = useState({});
  const [run, busy] = useSubmit();
  useEffect(() => { if (data) setDraft(Object.fromEntries(data.roles.map((r) => [r.role, r.perms]))); }, [data]);
  if (!data) return <Spinner />;

  const toggle = (role, perm) => setDraft((d) => ({ ...d, [role]: d[role].includes(perm) ? d[role].filter((p) => p !== perm) : [...d[role], perm] }));
  const dirty = (r) => JSON.stringify([...(draft[r.role] || [])].sort()) !== JSON.stringify([...r.perms].sort());
  const roles = data.roles.filter((r) => !['patient'].includes(r.role));

  return (
    <>
      <PageHeader title="Roles & permissions" description="Each workspace has a fixed set of screens. These switches control the sensitive actions inside them. Changes apply the next time a person signs in or their session renews (within 15 minutes)." />
      <div className="panel overflow-x-auto">
        <table className="w-full min-w-[820px] text-[14px]">
          <thead>
            <tr className="border-b border-line">
              <th className="px-5 py-3 text-left font-semibold">Permission</th>
              {roles.map((r) => (
                <th key={r.role} className="px-2 py-3 text-center font-semibold">
                  <span className="mx-auto mb-1 block h-1.5 w-8 rounded-full" style={{ background: ROLES[r.role]?.color || '#999' }} />
                  {ROLES[r.role]?.label || r.label}
                  {r.customised && <span className="block text-[11px] font-normal text-amber">customised</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Object.entries(data.catalog).map(([perm, label]) => (
              <tr key={perm} className="border-b border-line/60 last:border-0 hover:bg-paper/50">
                <td className="px-5 py-2.5"><p>{label}</p><p className="font-mono text-[11.5px] text-muted">{perm}</p></td>
                {roles.map((r) => (
                  <td key={r.role} className="px-2 py-2.5 text-center">
                    <input type="checkbox" className="size-4 accent-[#1E7A6B]" disabled={r.role === 'admin' && ['staff.manage'].includes(perm)} checked={draft[r.role]?.includes(perm) || false} onChange={() => toggle(r.role, perm)} aria-label={`${label} for ${r.label}`} />
                  </td>
                ))}
              </tr>
            ))}
            <tr>
              <td className="px-5 py-3 text-[13px] text-muted">Save per role</td>
              {roles.map((r) => (
                <td key={r.role} className="px-1 py-3 text-center">
                  <div className="flex flex-col items-center gap-1">
                    <button className="btn-sm btn-primary px-2.5" disabled={busy || !dirty(r)} onClick={() => run(() => api(`/admin/permissions/${r.role}`, { method: 'PUT', body: { perms: draft[r.role] } }), { success: `${r.label} permissions saved` }).then(reload)}>Save</button>
                    {r.customised && <button className="text-[12px] text-muted underline" onClick={() => run(() => api(`/admin/permissions/${r.role}/reset`, { method: 'POST', body: {} }), { success: 'Reset to defaults' }).then(reload)}><RotateCcw className="inline size-3" /> default</button>}
                  </div>
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
    </>
  );
}
