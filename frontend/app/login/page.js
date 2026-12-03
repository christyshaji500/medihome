'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import clsx from 'clsx';
import { Eye, EyeOff, KeyRound, ShieldCheck, Mail } from 'lucide-react';
import Logo from '@/components/Logo';
import { Spinner } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import { DEMO_LOGINS, LOGIN_ROLES, ROLES } from '@/lib/roles';

function LoginForm() {
  const params = useSearchParams();
  const router = useRouter();
  const { t } = useI18n();
  const { login, verifyMfa, requestOtp, verifyOtp, user, ready } = useAuth();
  const initialRole = ROLES[params.get('role')] ? params.get('role') : 'doctor';
  const [role, setRole] = useState(initialRole);
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);
  const [mfaToken, setMfaToken] = useState(null); // step 2 for staff with 2FA
  const [otpMode, setOtpMode] = useState(false); // passwordless for patients
  const [otpSent, setOtpSent] = useState(false);
  const [code, setCode] = useState('');
  const cfg = ROLES[role];

  useEffect(() => {
    if (ready && user) router.replace(params.get('next') || `/${user.role}`);
  }, [ready, user, router, params]);

  const go = (u) => {
    const next = params.get('next');
    router.replace(next && next.startsWith(`/${u.role}`) ? next : `/${u.role}`);
  };

  const run = async (fn) => {
    setBusy(true);
    setError('');
    try { await fn(); } catch (err) { setError(err.message); } finally { setBusy(false); }
  };

  const submit = (e) => {
    e.preventDefault();
    run(async () => {
      if (mfaToken) return go(await verifyMfa(mfaToken, code));
      if (otpMode) {
        if (!otpSent) {
          await requestOtp(identifier);
          setOtpSent(true);
          setInfo('If that email is registered, a 6-digit code is on its way. Check your inbox (or Mailpit at localhost:8025 in development).');
          return;
        }
        return go(await verifyOtp(identifier, code));
      }
      const result = await login(role, identifier, password);
      if (result?.mfaRequired) { setMfaToken(result.mfaToken); setCode(''); return; }
      go(result);
    });
  };

  const switchRole = (k) => { setRole(k); setError(''); setInfo(''); setMfaToken(null); setOtpMode(false); setOtpSent(false); };
  const fillDemo = () => { const [id, pw] = DEMO_LOGINS[role]; setIdentifier(id); setPassword(pw); setOtpMode(false); };
  const roles = role === 'platform' ? [...LOGIN_ROLES, 'platform'] : LOGIN_ROLES;

  return (
    <div className="grid min-h-screen lg:grid-cols-[440px_1fr]">
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-ink p-10 text-white lg:flex">
        <Link href="/"><Logo light /></Link>
        <div>
          <p className="font-display text-[34px] font-semibold leading-tight">One login per workspace. Your band shows where you are.</p>
          <ul className="mt-8 space-y-2.5">
            {roles.map((k) => (
              <li key={k} className={clsx('flex items-center gap-3 text-[15px] transition-opacity', k === role ? 'opacity-100' : 'opacity-45')}>
                <span className="h-2.5 w-8 rounded-full" style={{ background: ROLES[k].color }} aria-hidden />
                {ROLES[k].label}
              </li>
            ))}
          </ul>
        </div>
        <p className="text-[13px] text-white/45">Sessions stay signed in for 7 days on this device and renew quietly in the background. Staff can turn on two-factor authentication under Security.</p>
      </aside>

      <main className="register-lines flex flex-col px-5 py-8 sm:px-10">
        <div className="lg:hidden"><Link href="/"><Logo /></Link></div>
        <div className="m-auto w-full max-w-[460px] py-10">
          <h1 className="text-[34px] font-semibold">{mfaToken ? 'Two-step check' : t('login.title')}</h1>
          <p className="mt-1 text-muted">{mfaToken ? 'Enter the 6-digit code from your authenticator app, or a recovery code.' : t('login.subtitle')}</p>

          {!mfaToken && (
            <div className="mt-7 grid grid-cols-3 gap-2" role="radiogroup" aria-label="Workspace">
              {roles.map((k) => (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={k === role}
                  onClick={() => switchRole(k)}
                  className={clsx(
                    'relative overflow-hidden rounded-[11px] border bg-white px-3 pb-2.5 pt-3.5 text-left text-[13px] font-semibold transition-all',
                    k === role ? 'border-ink shadow-panel' : 'border-line text-muted hover:border-ink/30'
                  )}
                >
                  <span className="absolute inset-x-0 top-0 h-1.5" style={{ background: ROLES[k].color, opacity: k === role ? 1 : 0.35 }} />
                  {ROLES[k].label}
                </button>
              ))}
            </div>
          )}

          <form onSubmit={submit} className="mt-7 space-y-4">
            {mfaToken ? (
              <div>
                <label htmlFor="code" className="field-label">Authentication code</label>
                <div className="relative">
                  <ShieldCheck className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
                  <input id="code" className="field pl-9 font-mono tracking-[0.3em]" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} required autoFocus />
                </div>
              </div>
            ) : (
              <>
                <div>
                  <label htmlFor="identifier" className="field-label">{cfg.loginField === 'username' ? t('login.username') : t('login.email')}</label>
                  <input id="identifier" className="field" type={cfg.loginField === 'username' ? 'text' : 'email'} autoComplete="username" value={identifier} onChange={(e) => setIdentifier(e.target.value)} required disabled={otpSent} />
                </div>
                {!otpMode && (
                  <div>
                    <label htmlFor="password" className="field-label">{t('login.password')}</label>
                    <div className="relative">
                      <input id="password" className="field pr-11" type={show ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
                      <button type="button" onClick={() => setShow((s) => !s)} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-muted hover:text-ink" aria-label={show ? 'Hide password' : 'Show password'}>
                        {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                      </button>
                    </div>
                  </div>
                )}
                {otpMode && otpSent && (
                  <div>
                    <label htmlFor="otp" className="field-label">{t('login.enterCode')}</label>
                    <input id="otp" className="field font-mono tracking-[0.3em]" inputMode="numeric" maxLength={6} autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} required autoFocus />
                  </div>
                )}
              </>
            )}
            {info && <p className="rounded-[10px] bg-scrub-tint px-3.5 py-2.5 text-[14px] text-scrub">{info}</p>}
            {error && <p className="rounded-[10px] bg-alert-tint px-3.5 py-2.5 text-[14px] text-alert" role="alert">{error}</p>}
            <button className="btn w-full py-3 text-[15px] text-white" style={{ background: cfg.color }} disabled={busy}>
              {busy ? <Spinner className="size-4 text-white" /> : mfaToken ? t('login.verify') : otpMode ? (otpSent ? t('login.verify') : t('login.sendCode')) : `Log in to ${cfg.label}`}
            </button>
          </form>

          {mfaToken ? (
            <button type="button" className="mt-4 w-full text-center text-[14px] text-muted underline underline-offset-4" onClick={() => { setMfaToken(null); setCode(''); }}>Start again</button>
          ) : (
            <>
              {role === 'patient' && (
                <button type="button" onClick={() => { setOtpMode((m) => !m); setOtpSent(false); setInfo(''); setError(''); setCode(''); }} className="mt-4 flex w-full items-center justify-center gap-2 rounded-[10px] border border-line bg-white py-2.5 text-[14px] font-medium hover:border-ink/30">
                  <Mail className="size-4" aria-hidden /> {otpMode ? t('login.usePassword') : t('login.useCode')}
                </button>
              )}
              <button type="button" onClick={fillDemo} className="mt-3 flex w-full items-center justify-center gap-2 rounded-[10px] border border-dashed border-line py-2.5 text-[13.5px] text-muted hover:border-ink/30 hover:text-ink">
                <KeyRound className="size-4" aria-hidden /> Fill in the demo {cfg.person.toLowerCase()} account
              </button>
              {role === 'patient' && (
                <p className="mt-6 text-center text-[14px] text-muted">
                  {t('login.newHere')} <Link href="/register" className="font-semibold text-ink underline underline-offset-4">{t('login.createAccount')}</Link>
                </p>
              )}
              {role !== 'platform' && (
                <p className="mt-8 text-center text-[12.5px] text-muted">
                  Run several hospitals? <button type="button" className="underline underline-offset-4" onClick={() => switchRole('platform')}>Platform owner login</button>
                </p>
              )}
            </>
          )}
        </div>
      </main>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginForm />
    </Suspense>
  );
}
