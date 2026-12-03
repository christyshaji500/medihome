/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./app/**/*.{js,jsx}', './components/**/*.{js,jsx}', './lib/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        ink: { DEFAULT: '#0F2A2E', soft: '#1B3C41', faint: '#2A4D52' },
        paper: '#F2F5F3',
        line: '#D9E1DD',
        muted: '#5B6E6A',
        scrub: { DEFAULT: '#1E7A6B', dark: '#155C50', tint: '#E3F1ED' },
        amber: { DEFAULT: '#B7860B', tint: '#FBF2D9' },
        alert: { DEFAULT: '#C2412D', tint: '#FBE7E3' },
        ok: { DEFAULT: '#2F8F5B', tint: '#E2F3E8' },
        led: '#F6C445',
        band: {
          admin: '#4B3F8F',
          doctor: '#1E7A6B',
          op: '#2563A8',
          lab: '#B7791F',
          pharmacy: '#A23E62',
          patient: '#5F7F1E',
          nurse: '#0E7490',
          coordinator: '#B45309',
          caregiver: '#C2410C',
          platform: '#334155',
        },
      },
      fontFamily: {
        display: ['"Bricolage Grotesque Variable"', 'system-ui', 'sans-serif'],
        sans: ['"Public Sans Variable"', 'system-ui', 'sans-serif'],
        mono: ['"Martian Mono Variable"', 'ui-monospace', 'monospace'],
      },
      borderRadius: { panel: '18px' },
      boxShadow: {
        panel: '0 1px 0 rgba(15,42,46,0.04), 0 8px 24px -12px rgba(15,42,46,0.18)',
        lift: '0 24px 48px -24px rgba(15,42,46,0.35)',
      },
      keyframes: {
        flip: { '0%': { transform: 'rotateX(90deg)', opacity: 0 }, '100%': { transform: 'rotateX(0)', opacity: 1 } },
        rise: { '0%': { transform: 'translateY(8px)', opacity: 0 }, '100%': { transform: 'translateY(0)', opacity: 1 } },
        pulseDot: { '0%,100%': { opacity: 1 }, '50%': { opacity: 0.25 } },
      },
      animation: {
        flip: 'flip 420ms cubic-bezier(.2,.8,.2,1) both',
        rise: 'rise 260ms ease-out both',
        pulseDot: 'pulseDot 1.6s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};
