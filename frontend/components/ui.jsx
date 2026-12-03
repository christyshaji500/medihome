'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import { X, Loader2, CheckCircle2, AlertTriangle, Search } from 'lucide-react';
import { initials } from '@/lib/format';

/* ---------------- Toasts ---------------- */
const ToastCtx = createContext(() => {});
export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const push = useCallback((message, tone = 'ok') => {
    const id = Math.random().toString(36).slice(2);
    setItems((s) => [...s, { id, message, tone }]);
    setTimeout(() => setItems((s) => s.filter((t) => t.id !== id)), 4200);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="fixed bottom-5 right-5 z-[100] flex flex-col gap-2" role="status" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className="animate-rise flex max-w-sm items-start gap-3 rounded-xl bg-ink px-4 py-3 text-[14px] text-white shadow-lift">
            {t.tone === 'error' ? <AlertTriangle className="mt-0.5 size-4 shrink-0 text-[#F3A493]" /> : <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-[#7FD3B8]" />}
            <span>{t.message}</span>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);

/* ---------------- Layout pieces ---------------- */
export function PageHeader({ title, description, actions, children }) {
  return (
    <header className="mb-7 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="max-w-2xl">
        <h1 className="text-[30px] font-semibold leading-tight sm:text-[34px]">{title}</h1>
        {description && <p className="mt-1.5 text-[15px] text-muted">{description}</p>}
        {children}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export function Panel({ title, action, children, className, padded = true }) {
  return (
    <section className={clsx('panel', className)}>
      {title && (
        <div className="flex items-center justify-between gap-3 border-b border-line/70 px-5 py-4">
          <h2 className="text-[17px] font-semibold">{title}</h2>
          {action}
        </div>
      )}
      <div className={clsx(padded && 'p-5')}>{children}</div>
    </section>
  );
}

export function Stat({ label, value, hint, tone = 'ink', icon: Icon }) {
  const toneCls = { ink: 'text-ink', scrub: 'text-scrub', amber: 'text-amber', alert: 'text-alert', ok: 'text-ok' }[tone];
  return (
    <div className="panel flex flex-col gap-3 p-5">
      <div className="flex items-center justify-between text-[13.5px] font-medium text-muted">
        <span>{label}</span>
        {Icon && <Icon className="size-4 opacity-70" aria-hidden />}
      </div>
      <div className={clsx('font-display text-[34px] font-semibold leading-none tabular-nums', toneCls)}>{value ?? '—'}</div>
      {hint && <div className="text-[13px] text-muted">{hint}</div>}
    </div>
  );
}

export function Spinner({ className }) {
  return <Loader2 className={clsx('size-5 animate-spin text-muted', className)} aria-label="Loading" />;
}

export function EmptyState({ icon: Icon, title, children, action }) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center">
      {Icon && (
        <div className="mb-4 grid size-12 place-items-center rounded-full bg-paper text-muted">
          <Icon className="size-5" aria-hidden />
        </div>
      )}
      <p className="font-display text-[18px] font-semibold">{title}</p>
      {children && <p className="mt-1 max-w-sm text-[14px] text-muted">{children}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function ErrorNote({ error, onRetry }) {
  if (!error) return null;
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-alert/25 bg-alert-tint px-4 py-3 text-[14px] text-alert">
      <span>{error.message}</span>
      {onRetry && <button className="btn-sm btn-outline" onClick={onRetry}>Try again</button>}
    </div>
  );
}

export function Avatar({ name, color = '#1E7A6B', size = 36 }) {
  return (
    <span
      className="grid shrink-0 place-items-center rounded-full font-display font-semibold text-white"
      style={{ width: size, height: size, background: color, fontSize: size * 0.38 }}
      aria-hidden
    >
      {initials(name) || '?'}
    </span>
  );
}

/* ---------------- Status badges ---------------- */
const STATUS_TONE = {
  scheduled: 'bg-[#E6EEF8] text-[#2563A8]',
  'checked-in': 'bg-amber-tint text-amber',
  'in-consultation': 'bg-scrub-tint text-scrub',
  completed: 'bg-ok-tint text-ok',
  cancelled: 'bg-paper text-muted line-through decoration-1',
  'no-show': 'bg-alert-tint text-alert',
  pending: 'bg-amber-tint text-amber',
  approved: 'bg-ok-tint text-ok',
  declined: 'bg-alert-tint text-alert',
  rejected: 'bg-alert-tint text-alert',
  dispensed: 'bg-ok-tint text-ok',
  ordered: 'bg-[#E6EEF8] text-[#2563A8]',
  'sample-collected': 'bg-amber-tint text-amber',
  'in-progress': 'bg-scrub-tint text-scrub',
  requested: 'bg-amber-tint text-amber',
  received: 'bg-ok-tint text-ok',
  urgent: 'bg-alert-tint text-alert',
  routine: 'bg-paper text-muted',
  active: 'bg-ok-tint text-ok',
  blocked: 'bg-alert-tint text-alert',
  low: 'bg-alert-tint text-alert',
  admitted: 'bg-scrub-tint text-scrub',
  discharged: 'bg-ok-tint text-ok',
  open: 'bg-alert-tint text-alert',
  acknowledged: 'bg-amber-tint text-amber',
  resolved: 'bg-ok-tint text-ok',
  late: 'bg-amber-tint text-amber',
  missed: 'bg-alert-tint text-alert',
  review: 'bg-alert-tint text-alert',
  'on-duty': 'bg-scrub-tint text-scrub',
  paused: 'bg-amber-tint text-amber',
  ended: 'bg-paper text-muted',
  inactive: 'bg-paper text-muted',
  draft: 'bg-paper text-muted',
  submitted: 'bg-[#E6EEF8] text-[#2563A8]',
  'query-raised': 'bg-amber-tint text-amber',
  settled: 'bg-ok-tint text-ok',
  sent: 'bg-[#E6EEF8] text-[#2563A8]',
  cancelled_po: 'bg-paper text-muted',
  high: 'bg-alert-tint text-alert',
  critical: 'bg-alert text-white',
  medium: 'bg-amber-tint text-amber',
  simulated: 'bg-amber-tint text-amber',
  failed: 'bg-alert-tint text-alert',
  queued: 'bg-paper text-muted',
};
export function Badge({ status, children }) {
  const label = children || String(status || '').replace(/-/g, ' ');
  return (
    <span className={clsx('inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12.5px] font-semibold capitalize', STATUS_TONE[status] || 'bg-paper text-muted')}>
      {label}
    </span>
  );
}

/* ---------------- Table ---------------- */
export function DataTable({ columns, rows, loading, empty, rowKey = (r) => r._id || r.id, onRowClick }) {
  if (loading && !rows) {
    return <div className="grid place-items-center py-16"><Spinner /></div>;
  }
  if (!rows?.length) return empty || <EmptyState title="Nothing here yet" />;
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse">
        <thead>
          <tr>{columns.map((c) => <th key={c.key || c.label} className={clsx('table-head', c.align === 'right' && 'text-right')}>{c.label}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr
              key={rowKey(r)}
              onClick={onRowClick ? () => onRowClick(r) : undefined}
              className={clsx('transition-colors', onRowClick && 'cursor-pointer hover:bg-paper/70')}
            >
              {columns.map((c) => (
                <td key={c.key || c.label} className={clsx('table-cell', c.align === 'right' && 'text-right', c.className)}>
                  {c.render ? c.render(r) : r[c.key] ?? '—'}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function SearchBox({ value, onChange, placeholder = 'Search' }) {
  return (
    <label className="relative block w-full sm:w-72">
      <span className="sr-only">{placeholder}</span>
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
      <input className="field pl-9" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
    </label>
  );
}

export function Tabs({ value, onChange, options }) {
  return (
    <div className="inline-flex rounded-[12px] border border-line bg-white p-1" role="tablist">
      {options.map((o) => (
        <button
          key={o.value}
          role="tab"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={clsx('rounded-[9px] px-3.5 py-1.5 text-[13.5px] font-semibold transition-colors', value === o.value ? 'bg-ink text-white' : 'text-muted hover:text-ink')}
        >
          {o.label}
          {o.count !== undefined && <span className={clsx('ml-1.5 tabular-nums', value === o.value ? 'text-white/60' : 'text-muted/70')}>{o.count}</span>}
        </button>
      ))}
    </div>
  );
}

/* ---------------- Form fields ---------------- */
export function Field({ label, error, hint, className, as = 'input', children, ...props }) {
  const id = props.id || props.name || label?.toLowerCase().replace(/\W+/g, '-');
  const Comp = as;
  return (
    <div className={className}>
      {label && <label htmlFor={id} className="field-label">{label}</label>}
      {as === 'select' ? (
        <select id={id} className={clsx('field', error && 'border-alert')} {...props}>{children}</select>
      ) : (
        <Comp id={id} className={clsx('field', as === 'textarea' && 'min-h-[92px] resize-y', error && 'border-alert')} {...props} />
      )}
      {error ? <p className="mt-1 text-[12.5px] text-alert">{error}</p> : hint && <p className="mt-1 text-[12.5px] text-muted">{hint}</p>}
    </div>
  );
}

/* ---------------- Modal ---------------- */
export function Modal({ open, onClose, title, description, children, footer, size = 'md' }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    const first = ref.current?.querySelector('input, select, textarea, button:not([data-close])');
    first?.focus();
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
  }, [open, onClose]);
  if (!open) return null;
  const width = { sm: 'max-w-md', md: 'max-w-xl', lg: 'max-w-3xl', xl: 'max-w-5xl' }[size];
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/45 p-0 backdrop-blur-[2px] sm:items-center sm:p-6" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} role="dialog" aria-modal="true" aria-label={title} className={clsx('animate-rise flex max-h-[92vh] w-full flex-col rounded-t-[22px] bg-white shadow-lift sm:rounded-[22px]', width)}>
        <div className="flex items-start justify-between gap-4 px-6 pb-2 pt-6">
          <div>
            <h2 className="text-[22px] font-semibold">{title}</h2>
            {description && <p className="mt-1 text-[14px] text-muted">{description}</p>}
          </div>
          <button data-close className="btn-ghost -mr-2 -mt-1 p-2" onClick={onClose} aria-label="Close"><X className="size-5" /></button>
        </div>
        <div className="overflow-y-auto px-6 py-4">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-line/70 px-6 py-4">{footer}</div>}
      </div>
    </div>
  );
}

/** Button that asks for a second click before doing something destructive. */
export function ConfirmButton({ onConfirm, children, confirmLabel = 'Click again to confirm', className = 'btn-sm btn-outline' }) {
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!armed) return undefined;
    const t = setTimeout(() => setArmed(false), 3000);
    return () => clearTimeout(t);
  }, [armed]);
  return (
    <button
      type="button"
      className={clsx(className, armed && '!border-alert !bg-alert !text-white')}
      disabled={busy}
      onClick={async (e) => {
        e.stopPropagation();
        if (!armed) return setArmed(true);
        setBusy(true);
        try { await onConfirm(); } finally { setBusy(false); setArmed(false); }
      }}
    >
      {busy ? <Spinner className="size-4 text-current" /> : armed ? confirmLabel : children}
    </button>
  );
}

/** Wrap an async submit with busy state + toast + field errors. */
export function useSubmit() {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const run = useCallback(async (fn, { success, setErrors } = {}) => {
    setBusy(true);
    try {
      const result = await fn();
      if (success) toast(typeof success === 'function' ? success(result) : success);
      return result;
    } catch (err) {
      if (err.details && setErrors) setErrors(err.details);
      toast(err.message, 'error');
      return undefined;
    } finally {
      setBusy(false);
    }
  }, [toast]);
  return [run, busy];
}
