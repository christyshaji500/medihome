'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { CheckCircle2, Copy, ShieldCheck, ShieldOff } from 'lucide-react';
import { Field, PageHeader, Panel, Spinner, useSubmit } from '@/components/ui';
import { api } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { useAuth } from '@/lib/auth';

export default function SecurityPage() {
  const router = useRouter();
  const { logout } = useAuth();
  const me = useApi('/auth/me');
  const [setup, setSetup] = useState(null);
  const [code, setCode] = useState('');
  const [recovery, setRecovery] = useState(null);
  const [pw, setPw] = useState({ current: '', next: '', confirm: '' });
  const [run, busy] = useSubmit();
  const mfaOn = me.data?.mfaEnabled;

  const start = async () => { const r = await run(() => api('/auth/mfa/setup', { method: 'POST', body: {} })); if (r) { setSetup(r); setCode(''); } };
  const enable = async (e) => { e.preventDefault(); const r = await run(() => api('/auth/mfa/enable', { method: 'POST', body: { code } }), { success: 'Two-factor authentication is on' }); if (r) { setRecovery(r.recoveryCodes); setSetup(null); setCode(''); me.reload(); } };
  const disable = async (e) => { e.preventDefault(); if (await run(() => api('/auth/mfa/disable', { method: 'POST', body: { code } }), { success: 'Two-factor authentication is off' }) !== undefined) { setCode(''); me.reload(); } };
  const changePw = async (e) => {
    e.preventDefault();
    if (pw.next !== pw.confirm) return run(() => Promise.reject(new Error('The new passwords do not match')));
    const ok = await run(() => api('/auth/password', { method: 'POST', body: { current: pw.current, next: pw.next } }), { success: 'Password changed. Please log in again.' });
    if (ok !== undefined) { await logout(); router.replace('/login'); }
    return null;
  };

  if (!me.data) return <Spinner />;
  return (
    <div className="max-w-[760px] space-y-6">
      <PageHeader title="Security" description="Protect your account. Staff accounts can see patient records, so two-factor authentication is strongly recommended." />
      <Panel title="Two-factor authentication">
        {recovery ? (
          <div className="space-y-3">
            <p className="flex items-center gap-2 font-semibold text-ok"><CheckCircle2 className="size-5" /> Turned on.</p>
            <p className="text-[14.5px]">Save these recovery codes somewhere safe. Each one works once if you lose your phone. They won&apos;t be shown again.</p>
            <div className="grid grid-cols-2 gap-2 rounded-[12px] bg-paper p-4 font-mono text-[15px] sm:grid-cols-4">{recovery.map((c) => <span key={c}>{c}</span>)}</div>
            <div className="flex gap-2">
              <button className="btn-sm btn-outline" onClick={() => navigator.clipboard?.writeText(recovery.join('\n'))}><Copy className="size-4" /> Copy</button>
              <button className="btn-sm btn-primary" onClick={() => setRecovery(null)}>I have saved them</button>
            </div>
          </div>
        ) : mfaOn ? (
          <form onSubmit={disable} className="space-y-3">
            <p className="flex items-center gap-2 text-[14.5px] font-semibold text-ok"><ShieldCheck className="size-5" /> On — you&apos;ll be asked for a code from your authenticator app at every sign-in.</p>
            <div className="flex flex-wrap items-end gap-2">
              <Field label="Code from your app to turn it off" name="code" inputMode="numeric" value={code} onChange={(e) => setCode(e.target.value)} className="w-56" />
              <button className="btn-outline text-alert" disabled={busy || code.length < 6}><ShieldOff className="size-4" /> Turn off</button>
            </div>
          </form>
        ) : setup ? (
          <form onSubmit={enable} className="grid gap-5 sm:grid-cols-[200px_1fr]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={setup.qr} alt="QR code for your authenticator app" className="size-[200px] rounded-[12px] border border-line" />
            <div className="space-y-3 text-[14.5px]">
              <p>1. Open Google Authenticator, Microsoft Authenticator or any TOTP app and scan this code.</p>
              <p className="text-[13px] text-muted">Can&apos;t scan? Enter this key: <span className="break-all font-mono text-ink">{setup.secret}</span></p>
              <p>2. Enter the 6-digit code it shows.</p>
              <div className="flex flex-wrap items-end gap-2">
                <Field label="Code" name="code" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} className="w-40" required />
                <button className="btn-primary" disabled={busy}>Turn on</button>
                <button type="button" className="btn-ghost" onClick={() => setSetup(null)}>Cancel</button>
              </div>
            </div>
          </form>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-[14.5px] text-muted">Off. Anyone with your password can sign in.</p>
            <button className="btn-primary" onClick={start} disabled={busy}><ShieldCheck className="size-4" /> Set up</button>
          </div>
        )}
      </Panel>
      <Panel title="Change password">
        <form onSubmit={changePw} className="grid gap-4 sm:grid-cols-3">
          <Field label="Current password" type="password" name="current" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} required autoComplete="current-password" />
          <Field label="New password" type="password" name="next" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} required minLength={8} autoComplete="new-password" />
          <Field label="Repeat new password" type="password" name="confirm" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} required autoComplete="new-password" />
          <p className="text-[13px] text-muted sm:col-span-2">Changing your password signs you out on every device, including this one.</p>
          <div className="flex justify-end"><button className="btn-primary" disabled={busy}>Change password</button></div>
        </form>
      </Panel>
      {me.data.lastLoginAt && <p className="text-[13px] text-muted">Last sign-in: {new Date(me.data.lastLoginAt).toLocaleString('en-IN')}</p>}
    </div>
  );
}
