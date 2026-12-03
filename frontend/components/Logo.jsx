export default function Logo({ className = '', light = false }) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <svg width="30" height="30" viewBox="0 0 32 32" aria-hidden>
        <rect x="1" y="1" width="30" height="30" rx="9" fill={light ? '#F2F5F3' : '#0F2A2E'} />
        <path d="M9 21V11l7 6 7-6v10" fill="none" stroke={light ? '#0F2A2E' : '#F6C445'} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span className={`font-display text-[21px] font-semibold tracking-tight ${light ? 'text-white' : 'text-ink'}`}>medihome</span>
    </span>
  );
}
