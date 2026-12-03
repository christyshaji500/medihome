import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import Logo from '@/components/Logo';
import TokenBoard from '@/components/TokenBoard';
import { ROLES } from '@/lib/roles';

const JOURNEY = [
  { who: 'Reception', what: 'Registers the patient, books a doctor and hands over a token number.' },
  { who: 'Doctor', what: 'Calls the token, records the diagnosis, prescribes or orders lab tests.' },
  { who: 'Laboratory', what: 'Collects the sample, enters values and publishes the report to the doctor.' },
  { who: 'Pharmacy', what: 'Dispenses the prescription first-expiry-first-out and bills from live stock.' },
  { who: 'Billing', what: 'Every charge lands on one invoice. Patients pay online by UPI or card, or at the counter.' },
  { who: 'Ward', what: 'Nurses chart vitals on a live bed map; the doctor discharges with a reviewed AI summary.' },
  { who: 'Home care', what: 'Caregivers check in at the patient’s home with a selfie and GPS. Family sees every visit.' },
];

export default function Home() {
  return (
    <div className="register-lines min-h-screen">
      <header className="mx-auto flex max-w-[1200px] items-center justify-between px-5 py-6 sm:px-8">
        <Logo />
        <nav className="flex items-center gap-2">
          <Link href="/register" className="btn-ghost hidden sm:inline-flex">Patient sign up</Link>
          <Link href="/login" className="btn-primary">Log in</Link>
        </nav>
      </header>

      <main>
        <section className="mx-auto grid max-w-[1200px] items-center gap-12 px-5 pb-20 pt-8 sm:px-8 lg:grid-cols-[1.05fr_1fr] lg:pt-14">
          <div>
            <h1 className="max-w-[13ch] text-[46px] font-semibold leading-[1.02] sm:text-[64px]">
              From the OP counter to the pharmacy window.
            </h1>
            <p className="mt-6 max-w-[46ch] text-[17px] leading-relaxed text-muted">
              Medihome runs registration, consultations, lab work, billing, inpatient wards and home caregivers for your hospital. Every team works
              in its own space, and every patient’s visit moves between them without paper slips.
            </p>
            <div className="mt-9 flex flex-wrap gap-3">
              <Link href="/login" className="btn-primary px-5 py-3 text-[15px]">Open your workspace</Link>
              <Link href="/register" className="btn-outline px-5 py-3 text-[15px]">Book as a patient</Link>
            </div>
          </div>
          <TokenBoard />
        </section>

        <section className="border-y border-line bg-white/70">
          <div className="mx-auto max-w-[1200px] px-5 py-16 sm:px-8">
            <h2 className="text-[30px] font-semibold">How a visit moves</h2>
            <ol className="mt-10 grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
              {JOURNEY.map((s, i) => (
                <li key={s.who} className="relative">
                  <span className="font-mono text-[13px] text-scrub">{String(i + 1).padStart(2, '0')}</span>
                  <p className="mt-2 font-display text-[20px] font-semibold">{s.who}</p>
                  <p className="mt-1.5 text-[15px] text-muted">{s.what}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="mx-auto max-w-[1200px] px-5 py-20 sm:px-8">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <h2 className="text-[30px] font-semibold">Choose your workspace</h2>
            <p className="text-[15px] text-muted">Each colour matches the band on your sidebar after you log in.</p>
          </div>
          <div className="grid gap-px overflow-hidden rounded-panel border border-line bg-line sm:grid-cols-2 lg:grid-cols-3">
            {Object.entries(ROLES).map(([key, r]) => (
              <Link key={key} href={`/login?role=${key}`} className="group relative flex items-start justify-between gap-4 bg-white p-6 transition-colors hover:bg-paper">
                <span className="absolute inset-y-0 left-0 w-1.5" style={{ background: r.color }} aria-hidden />
                <div>
                  <p className="font-display text-[20px] font-semibold">{r.label}</p>
                  <p className="mt-1 text-[14.5px] text-muted">{r.blurb}</p>
                </div>
                <ArrowUpRight className="size-5 shrink-0 text-muted transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-ink" aria-hidden />
              </Link>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-4 px-5 py-8 text-[13.5px] text-muted sm:px-8">
          <Logo className="scale-90 origin-left" />
          <span>Built on Next.js and Node microservices</span>
        </div>
      </footer>
    </div>
  );
}
