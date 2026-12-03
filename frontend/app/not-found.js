import Link from 'next/link';
import Logo from '@/components/Logo';

export default function NotFound() {
  return (
    <div className="register-lines grid min-h-screen place-items-center px-6">
      <div className="text-center">
        <Logo />
        <p className="led-glow mt-10 font-mono text-[72px] font-semibold text-ink">404</p>
        <h1 className="mt-2 text-[28px] font-semibold">This page isn’t on the board</h1>
        <p className="mt-2 text-muted">The link may be old, or the page has moved.</p>
        <Link href="/" className="btn-primary mt-8">Go to the home page</Link>
      </div>
    </div>
  );
}
