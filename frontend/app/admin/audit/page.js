'use client';

import { useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import { DataTable, EmptyState, PageHeader, SearchBox, Stat, Tabs } from '@/components/ui';
import { useApi, useDebounced } from '@/lib/hooks';
import { fmtDateTime } from '@/lib/format';

const ACTION_LABEL = {
  'login.success': 'Signed in', 'login.failed': 'Failed sign-in', 'mfa.enabled': '2FA turned on', 'mfa.disabled': '2FA turned off',
  'mfa.failed': 'Wrong 2FA code', 'mfa.recovery-code-used': 'Recovery code used', 'refresh.reuse-detected': 'Stolen session detected — all sessions ended',
  'permissions.changed': 'Permissions changed', 'password.changed': 'Password changed',
};

export default function AuditPage() {
  const [category, setCategory] = useState('');
  const [failed, setFailed] = useState(false);
  const [q, setQ] = useState('');
  const query = useDebounced(q, 300);
  const [page, setPage] = useState(1);
  const { data, loading } = useApi('/admin/audit', { category, q: query, failed: failed ? 'true' : undefined, page });
  const summary = useApi('/admin/audit/summary');
  const s = summary.data?.last24h;

  return (
    <>
      <PageHeader title="Audit log" description="Every change made through the system and every security event, with who did it and from where. Kept for a year." />
      {s && (
        <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-3">
          <Stat label="Changes in the last 24 h" value={s.changes} />
          <Stat label="Failed sign-ins (24 h)" value={s.failedLogins} tone={s.failedLogins > 10 ? 'alert' : 'ink'} icon={ShieldAlert} />
          <Stat label="Security events (24 h)" value={s.securityEvents.reduce((a, b) => a + b.n, 0)} />
        </div>
      )}
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <Tabs value={category} onChange={(v) => { setCategory(v); setPage(1); }} options={[{ value: '', label: 'Everything' }, { value: 'security', label: 'Security' }, { value: 'request', label: 'Changes' }]} />
          <label className="flex items-center gap-2 text-[14px]"><input type="checkbox" checked={failed} onChange={(e) => { setFailed(e.target.checked); setPage(1); }} /> Only failures</label>
        </div>
        <div className="w-full sm:w-72"><SearchBox value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Action or person" /></div>
      </div>
      <div className="panel">
        <DataTable loading={loading} rows={data?.items} rowKey={(r) => r._id} empty={<EmptyState title="Nothing in the last 7 days" />} columns={[
          { label: 'When', render: (r) => <span className="whitespace-nowrap text-[13px]">{fmtDateTime(r.at)}</span> },
          { label: 'Who', render: (r) => <div><p className="font-semibold">{r.userName || '—'}</p><p className="text-[12px] capitalize text-muted">{r.role}</p></div> },
          { label: 'What', render: (r) => <span className={r.status >= 400 || /failed|reuse/.test(r.action) ? 'text-alert' : ''}>{ACTION_LABEL[r.action] || <span className="font-mono text-[12.5px]">{r.action}</span>}</span> },
          { label: 'Result', render: (r) => (r.status ? <span className="font-mono text-[12.5px]">{r.status}</span> : '—') },
          { label: 'IP', render: (r) => <span className="font-mono text-[12px] text-muted">{r.ip}</span> },
        ]} />
      </div>
      {data?.pages > 1 && (
        <div className="mt-4 flex items-center justify-end gap-3 text-[14px]">
          <button className="btn-sm btn-outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Newer</button>
          <span className="text-muted">Page {page} of {data.pages}</span>
          <button className="btn-sm btn-outline" disabled={page >= data.pages} onClick={() => setPage((p) => p + 1)}>Older</button>
        </div>
      )}
    </>
  );
}
