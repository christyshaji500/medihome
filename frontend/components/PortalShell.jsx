'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import clsx from 'clsx';
import { Languages, LogOut, Menu, ShieldCheck, X } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { ROLES, STAFF_ROLES, can } from '@/lib/roles';
import { LANGUAGES, useI18n } from '@/lib/i18n';
import Logo from './Logo';
import NotificationBell from './NotificationBell';
import { Spinner } from './ui';

/** Barcode stripes derived from the user id — purely decorative, but stable per person. */
function Barcode({ seed = 'medihome' }) {
  const bars = Array.from({ length: 28 }, (_, i) => ((seed.charCodeAt(i % seed.length) * (i + 7)) % 4) + 1);
  return (
    <div className="flex h-7 items-stretch gap-[2px]" aria-hidden>
      {bars.map((w, i) => <span key={i} className="bg-ink" style={{ width: w }} />)}
    </div>
  );
}

function Wristband({ role, user }) {
  const cfg = ROLES[role];
  const id = (user.profileId || user.id || '').slice(-6).toUpperCase();
  return (
    <div className="relative mx-4 overflow-hidden rounded-[14px] bg-[#FBFCFB] text-ink">
      <div className="h-2" style={{ background: cfg.color }} />
      <div className="px-4 pb-3.5 pt-3">
        <p className="text-[12px] font-semibold" style={{ color: cfg.color }}>{cfg.person}</p>
        <p className="mt-0.5 truncate font-display text-[17px] font-semibold leading-tight">{user.name}</p>
        {user.tenantName && <p className="truncate text-[12px] text-muted">{user.tenantName}</p>}
        <div className="mt-3 flex items-end justify-between gap-2">
          <Barcode seed={user.id || 'x'} />
          <span className="font-mono text-[10.5px] text-muted">{id}</span>
        </div>
      </div>
      {/* punched holes, like a real band */}
      <span className="absolute right-3 top-5 size-2 rounded-full bg-ink/80" aria-hidden />
      <span className="absolute right-6 top-5 size-2 rounded-full bg-ink/80" aria-hidden />
    </div>
  );
}

function LanguageSwitch() {
  const { lang, setLang, t } = useI18n();
  return (
    <label className="flex items-center gap-3 rounded-[10px] px-3 py-2 text-[14px] text-white/65">
      <Languages className="size-[18px]" aria-hidden />
      <span className="sr-only">{t('common.language')}</span>
      <select value={lang} onChange={(e) => setLang(e.target.value)} className="flex-1 rounded-md border-0 bg-white/10 px-2 py-1 text-[13.5px] text-white focus:ring-2 focus:ring-white/30">
        {Object.entries(LANGUAGES).map(([k, v]) => <option key={k} value={k} className="text-ink">{v}</option>)}
      </select>
    </label>
  );
}

/**
 * Layout for every signed-in workspace.
 * Pass role="any" for shared pages (e.g. /account/security, /video/[id]) — the user's own role is used.
 */
export default function PortalShell({ role: roleProp, children, wide = false }) {
  const { user, ready, logout } = useAuth();
  const { t } = useI18n();
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const role = roleProp === 'any' ? user?.role : roleProp;
  const cfg = ROLES[role];

  useEffect(() => {
    if (!ready) return;
    if (!user) router.replace(`/login?role=${roleProp === 'any' ? '' : roleProp}&next=${encodeURIComponent(pathname)}`);
    else if (roleProp !== 'any' && user.role !== roleProp) router.replace(`/${user.role}`);
  }, [ready, user, roleProp, router, pathname]);

  useEffect(() => setOpen(false), [pathname]);

  if (!ready || !user || !cfg || (roleProp !== 'any' && user.role !== roleProp)) {
    return (
      <div className="grid min-h-screen place-items-center bg-paper">
        <div className="flex items-center gap-3 text-muted"><Spinner /> Opening your workspace</div>
      </div>
    );
  }

  const links = cfg.nav.filter((n) => !n.perm || can(user, n.perm));
  const nav = (
    <nav className="flex flex-1 flex-col gap-0.5 overflow-y-auto px-3" aria-label={`${cfg.label} navigation`}>
      {links.map(({ href, label, icon: Icon }) => {
        const active = href === `/${role}` ? pathname === href : pathname.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? 'page' : undefined}
            className={clsx(
              'group relative flex items-center gap-3 rounded-[10px] px-3 py-2.5 text-[14.5px] font-medium transition-colors',
              active ? 'bg-white/10 text-white' : 'text-white/65 hover:bg-white/5 hover:text-white'
            )}
          >
            {active && <span className="absolute -left-3 bottom-2 top-2 w-1 rounded-r-full" style={{ background: cfg.color === '#1E7A6B' ? '#5FC2AC' : cfg.color }} />}
            <Icon className="size-[18px] shrink-0" aria-hidden />
            {t(`nav.${label}`, label)}
          </Link>
        );
      })}
    </nav>
  );

  const sidebar = (
    <div className="flex h-full flex-col gap-5 bg-ink pb-4 pt-6">
      <div className="flex items-center justify-between px-6">
        <Link href={`/${role}`}><Logo light /></Link>
        <div className="flex items-center gap-1">
          <NotificationBell />
          <button className="rounded-lg p-1.5 text-white/70 hover:bg-white/10 lg:hidden" onClick={() => setOpen(false)} aria-label="Close menu"><X className="size-5" /></button>
        </div>
      </div>
      <Wristband role={role} user={user} />
      {nav}
      <div className="space-y-0.5 px-3">
        <LanguageSwitch />
        {STAFF_ROLES.includes(role) && (
          <Link href="/account/security" className={clsx('flex items-center gap-3 rounded-[10px] px-3 py-2.5 text-[14.5px] font-medium transition-colors hover:bg-white/5 hover:text-white', pathname === '/account/security' ? 'bg-white/10 text-white' : 'text-white/65')}>
            <ShieldCheck className="size-[18px]" aria-hidden /> {t('common.security')}
          </Link>
        )}
        <button
          onClick={async () => { await logout(); router.replace('/'); }}
          className="flex w-full items-center gap-3 rounded-[10px] px-3 py-2.5 text-[14.5px] font-medium text-white/65 transition-colors hover:bg-white/5 hover:text-white"
        >
          <LogOut className="size-[18px]" aria-hidden /> {t('nav.Log out', 'Log out')}
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-paper">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[264px] lg:block">{sidebar}</aside>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-ink/50" onClick={() => setOpen(false)} />
          <aside className="animate-rise absolute inset-y-0 left-0 w-[280px]">{sidebar}</aside>
        </div>
      )}
      <div className="lg:pl-[264px]">
        <div className="sticky top-0 z-20 flex items-center justify-between border-b border-line bg-paper/90 px-4 py-3 backdrop-blur lg:hidden">
          <button className="btn-ghost p-2" onClick={() => setOpen(true)} aria-label="Open menu"><Menu className="size-5" /></button>
          <Logo />
          <NotificationBell dark={false} />
        </div>
        <main className={clsx('mx-auto px-4 py-8 sm:px-8 lg:py-10', wide ? 'max-w-[1440px]' : 'max-w-[1240px]')}>{children}</main>
      </div>
    </div>
  );
}
