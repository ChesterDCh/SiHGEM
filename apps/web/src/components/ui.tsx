import { useEffect, type ReactNode } from 'react';
import { AlertCircle, Inbox, Loader2, RefreshCw, Search, X } from 'lucide-react';
import { classNames, statusLabel, statusTone } from '../lib/format';

export function PageHeader({
  title,
  subtitle,
  icon,
  actions,
  eyebrow,
}: {
  title: string;
  subtitle?: string;
  icon?: ReactNode;
  actions?: ReactNode;
  eyebrow?: string;
}) {
  return (
    <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
      <div className="flex min-w-0 items-start gap-3">
        {icon && (
          <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-blue-100 bg-blue-50 text-blue-700">
            {icon}
          </div>
        )}
        <div className="min-w-0">
          {eyebrow && (
            <p className="mb-1 text-[10px] font-bold uppercase tracking-[0.16em] text-blue-600">
              {eyebrow}
            </p>
          )}
          <h1 className="page-title">{title}</h1>
          {subtitle && <p className="page-subtitle">{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Card({
  children,
  className,
  padded = false,
}: {
  children: ReactNode;
  className?: string;
  padded?: boolean;
}) {
  return <div className={classNames('card', padded && 'p-5', className)}>{children}</div>;
}

export function CardHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="card-header">
      <div className="min-w-0">
        <h2 className="card-title">{title}</h2>
        {subtitle && <p className="card-subtitle">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function StatusBadge({ status }: { status?: string | null }) {
  return <span className={classNames('badge', statusTone(status))}>{statusLabel(status)}</span>;
}

export function Badge({
  children,
  tone = 'badge-slate',
}: {
  children: ReactNode;
  tone?: string;
}) {
  return <span className={classNames('badge', tone)}>{children}</span>;
}

export function Modal({
  open,
  title,
  subtitle,
  onClose,
  children,
  footer,
  size = 'md',
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
}) {
  useEffect(() => {
    if (!open) return;
    const handler = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handler);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', handler);
      document.body.style.overflow = previous;
    };
  }, [open, onClose]);

  if (!open) return null;

  const widths = { sm: 'max-w-md', md: 'max-w-2xl', lg: 'max-w-4xl', xl: 'max-w-6xl' };

  return (
    <div className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto p-3 sm:p-6">
      <div className="fixed inset-0 bg-slate-900/45 backdrop-blur-[2px]" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        className={classNames(
          'relative my-4 w-full rounded-2xl border border-slate-200 bg-white shadow-pop animate-slideUp',
          widths[size],
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-5 py-4">
          <div className="min-w-0">
            <h2 className="text-[15px] font-semibold tracking-tight text-slate-900">{title}</h2>
            {subtitle && <p className="mt-0.5 text-[11.5px] leading-5 text-slate-500">{subtitle}</p>}
          </div>
          <button
            type="button"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
            onClick={onClose}
            aria-label="Cerrar"
          >
            <X size={17} />
          </button>
        </div>
        <div className="max-h-[calc(100vh-13rem)] overflow-y-auto px-5 py-4">{children}</div>
        {footer && (
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 bg-slate-50/60 px-5 py-3.5">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

export function Field({
  label,
  required,
  hint,
  error,
  children,
  className,
}: {
  label: string;
  required?: boolean;
  hint?: string;
  error?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={className}>
      <label className="label">
        {label} {required && <span className="text-rose-500">*</span>}
      </label>
      {children}
      {hint && !error && <p className="hint">{hint}</p>}
      {error && <p className="form-error">{error}</p>}
    </div>
  );
}

export function Tabs({
  tabs,
  active,
  onChange,
}: {
  tabs: Array<{ id: string; label: string; count?: number; icon?: ReactNode }>;
  active: string;
  onChange: (id: string) => void;
}) {
  return (
    <div className="mb-4 flex gap-1 overflow-x-auto border-b border-slate-200 print-hidden">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          className={classNames('tab-button', active === tab.id && 'tab-button-active')}
          onClick={() => onChange(tab.id)}
        >
          {tab.icon}
          {tab.label}
          {typeof tab.count === 'number' && (
            <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[9.5px] font-bold text-slate-500">
              {tab.count}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}

export function EmptyState({
  title = 'Sin registros',
  message,
  action,
}: {
  title?: string;
  message?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
        <Inbox size={22} />
      </div>
      <h3 className="text-[13.5px] font-semibold text-slate-700">{title}</h3>
      {message && <p className="mt-1 max-w-sm text-[12px] leading-5 text-slate-400">{message}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="notice notice-danger m-4">
      <AlertCircle size={17} className="mt-0.5 shrink-0" />
      <div className="flex-1">
        <p className="font-semibold">No fue posible cargar la información</p>
        <p className="mt-0.5 text-[11.5px] opacity-90">{message}</p>
      </div>
      {onRetry && (
        <button type="button" className="btn btn-sm border-rose-300 bg-white text-rose-700" onClick={onRetry}>
          <RefreshCw size={12} /> Reintentar
        </button>
      )}
    </div>
  );
}

export function LoadingBlock({ rows = 5, className }: { rows?: number; className?: string }) {
  return (
    <div className={classNames('space-y-2 p-4', className)}>
      {Array.from({ length: rows }).map((_, index) => (
        <div key={index} className="skeleton h-9 w-full" style={{ opacity: 1 - index * 0.12 }} />
      ))}
    </div>
  );
}

export function Spinner({ label = 'Procesando…' }: { label?: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <Loader2 size={14} className="animate-spin" /> {label}
    </span>
  );
}

export function SearchInput({
  value,
  onChange,
  placeholder = 'Buscar…',
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
}) {
  return (
    <div className={classNames('relative', className)}>
      <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
      <input
        className="input pl-8"
        value={value}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  );
}

export function TotalsBar({
  items,
}: {
  items: Array<{ label: string; value: ReactNode; tone?: 'blue' | 'green' | 'slate' | 'rose' }>;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-slate-200 bg-slate-50/70 px-4 py-3">
      {items.map((item) => (
        <div key={item.label} className="flex items-baseline gap-1.5">
          <span className="text-[10.5px] font-bold uppercase tracking-wide text-slate-400">{item.label}</span>
          <span
            className={classNames(
              'tabular-nums text-[12.5px] font-bold',
              item.tone === 'green'
                ? 'text-emerald-700'
                : item.tone === 'rose'
                  ? 'text-rose-700'
                  : item.tone === 'blue'
                    ? 'text-blue-700'
                    : 'text-slate-700',
            )}
          >
            {item.value}
          </span>
        </div>
      ))}
    </div>
  );
}

export function Th({ children, align, width }: { children?: ReactNode; align?: 'left' | 'right' | 'center'; width?: string }) {
  return (
    <th style={width ? { width } : undefined} className={align === 'right' ? 'text-right' : align === 'center' ? 'text-center' : undefined}>
      {children}
    </th>
  );
}

export function TutorialNote({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="notice notice-info mb-4">
      <AlertCircle size={17} className="mt-0.5 shrink-0" />
      <div>
        <p className="font-semibold">{title}</p>
        <div className="mt-0.5 text-[11.5px] leading-5 opacity-90">{children}</div>
      </div>
    </div>
  );
}
