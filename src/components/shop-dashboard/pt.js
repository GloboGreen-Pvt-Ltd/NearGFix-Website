'use client';

/**
 * Partner website design system — shared primitives (shop-home only).
 * Tokens live in tailwind.config.js (colors pt-*, text-pt-*, shadow-pt-*); base rules in globals.css (.partner-ui).
 * Use these instead of per-page font sizes, colours, paddings and button styles.
 *
 * Type scale: text-pt-title 26/600 · text-pt-section 18/600 · text-pt-sub 16/600 · text-pt-card 15/600 ·
 * text-pt-body 14/400 · text-pt-label 13/500 · text-pt-btn 14/500 · text-pt-th 13/500 · text-pt-meta 12/400 ·
 * text-pt-status 12/500 · text-pt-metric 28/600.
 */
import { forwardRef, useEffect } from 'react';
import { ArrowLeft as ArrowLeftIcon, Loader2, X } from 'lucide-react';

import Link from '@/components/PortalLink';
import { cx } from '@/components/site/ui';

/* ---------- class tokens (for places that must stay plain elements, e.g. <Link>) ---------- */
export const PT = {
  card: 'rounded-xl border border-pt-line bg-pt-card p-4 sm:p-5',
  cardFlat: 'rounded-xl border border-pt-line bg-pt-card',
  focus: 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pt-primary/40 focus-visible:ring-offset-1',
  input: 'h-11 w-full rounded-lg border border-pt-line bg-white px-3 text-pt-body text-pt-ink outline-none transition placeholder:text-[#94A3B8] focus:border-pt-primary focus:ring-2 focus:ring-pt-primary/15 disabled:cursor-not-allowed disabled:bg-[#F8FAFC] disabled:text-pt-muted',
  label: 'mb-1.5 block text-pt-label text-pt-ink',
  th: 'px-3 py-2.5 text-left text-pt-th text-pt-muted',
  td: 'px-3 py-3 text-pt-body text-pt-ink',
  link: 'text-pt-btn text-pt-primary hover:underline',
};

const BTN_BASE = 'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-pt-btn transition disabled:cursor-not-allowed disabled:opacity-50';
const BTN_VARIANT = {
  primary: 'bg-pt-primary text-white hover:bg-pt-primary-hover',
  secondary: 'bg-pt-tint text-pt-primary hover:bg-[#D9EDEF]',
  outline: 'border border-pt-line bg-white text-pt-ink hover:border-pt-primary hover:text-pt-primary',
  text: 'bg-transparent text-pt-primary hover:bg-pt-tint',
  danger: 'bg-pt-error text-white hover:bg-[#B91C1C]',
  'danger-outline': 'border border-[#F5C2C2] bg-white text-pt-error hover:bg-pt-error-bg',
};
const BTN_SIZE = { sm: 'h-9 px-3', md: 'h-10 px-4', lg: 'h-11 px-5' };

export const buttonClass = ({ variant = 'primary', size = 'md', block = false, className } = {}) =>
  cx(BTN_BASE, BTN_VARIANT[variant], BTN_SIZE[size], block && 'w-full', PT.focus, className);

/** Button: primary | secondary | outline | text | danger | danger-outline; sizes sm | md | lg. */
export const Button = forwardRef(function Button({ variant = 'primary', size = 'md', block, loading = false, icon: Icon, children, className, type = 'button', disabled, ...rest }, ref) {
  return (
    <button ref={ref} type={type} disabled={disabled || loading} aria-busy={loading || undefined} className={buttonClass({ variant, size, block, className })} {...rest}>
      {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : Icon ? <Icon className="h-4 w-4" aria-hidden="true" /> : null}
      {children}
    </button>
  );
});

/** Square icon-only button (label required for screen readers). */
export function IconButton({ icon: Icon, label, variant = 'outline', size = 'md', className, ...rest }) {
  const dim = size === 'sm' ? 'h-9 w-9' : 'h-10 w-10';
  return (
    <button type="button" aria-label={label} title={label} className={cx(BTN_BASE, BTN_VARIANT[variant], dim, 'p-0', PT.focus, className)} {...rest}>
      <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
    </button>
  );
}

/** White card with the standard border, radius and padding. */
export function Card({ as: Tag = 'section', padded = true, className, children, ...rest }) {
  return <Tag className={cx(padded ? PT.card : PT.cardFlat, className)} {...rest}>{children}</Tag>;
}

/** Section heading row: title (18/600), optional hint and right-side action. */
export function SectionHeader({ title, hint, icon: Icon, action, className }) {
  return (
    <div className={cx('mb-3 flex items-center gap-2', className)}>
      {Icon ? <Icon className="h-[18px] w-[18px] text-pt-primary" aria-hidden="true" /> : null}
      <h2 className="text-pt-section text-pt-ink">{title}</h2>
      {hint ? <span className="text-pt-meta text-pt-muted">{hint}</span> : null}
      {action ? <div className="ml-auto">{action}</div> : null}
    </div>
  );
}

/** Label + control + help/error, with the required marker. */
export function Field({ label, required, error, help, htmlFor, children, className }) {
  return (
    <div className={className}>
      {label ? <label htmlFor={htmlFor} className={PT.label}>{label}{required ? <span className="ml-0.5 text-pt-error">*</span> : null}</label> : null}
      {children}
      {error ? <p role="alert" className="mt-1 text-pt-meta text-pt-error">{error}</p> : help ? <p className="mt-1 text-pt-meta text-pt-muted">{help}</p> : null}
    </div>
  );
}

export const Input = forwardRef(function Input({ className, invalid, ...rest }, ref) {
  return <input ref={ref} aria-invalid={invalid || undefined} className={cx(PT.input, invalid && 'border-pt-error focus:border-pt-error focus:ring-pt-error/15', className)} {...rest} />;
});

export const Select = forwardRef(function Select({ className, invalid, children, ...rest }, ref) {
  return <select ref={ref} aria-invalid={invalid || undefined} className={cx(PT.input, 'pr-8', invalid && 'border-pt-error', className)} {...rest}>{children}</select>;
});

export const Textarea = forwardRef(function Textarea({ className, invalid, rows = 3, ...rest }, ref) {
  return <textarea ref={ref} rows={rows} aria-invalid={invalid || undefined} className={cx(PT.input, 'h-auto py-2.5', invalid && 'border-pt-error', className)} {...rest} />;
});

const PILL_TONE = {
  neutral: 'bg-[#F1F5F9] text-pt-muted',
  primary: 'bg-pt-tint text-pt-primary',
  success: 'bg-pt-success-bg text-pt-success',
  warning: 'bg-pt-warning-bg text-pt-warning',
  error: 'bg-pt-error-bg text-pt-error',
};
/** Status label: neutral | primary | success | warning | error. */
export function StatusPill({ tone = 'neutral', children, className }) {
  return <span className={cx('inline-flex items-center whitespace-nowrap rounded-md px-2 py-0.5 text-pt-status', PILL_TONE[tone] || PILL_TONE.neutral, className)}>{children}</span>;
}

/** Standard dialog: title row with close, scrollable body, right-aligned footer. Esc + outside click close it. */
export function Dialog({ open, title, subtitle, icon: Icon, onClose, footer, size = 'md', busy = false, children }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === 'Escape' && !busy && onClose?.();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, busy, onClose]);
  if (!open) return null;
  const width = size === 'sm' ? 'max-w-[420px]' : size === 'lg' ? 'max-w-[720px]' : 'max-w-[520px]';
  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-[#0F172A]/40 p-0 sm:items-center sm:p-4" onMouseDown={() => !busy && onClose?.()}>
      <div role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : undefined} onMouseDown={(e) => e.stopPropagation()} className={cx('flex max-h-[90dvh] w-full flex-col rounded-t-xl bg-white shadow-pt-pop sm:rounded-xl', width)}>
        <div className="flex items-start gap-3 border-b border-pt-line px-5 py-4">
          {Icon ? <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-pt-tint text-pt-primary"><Icon className="h-[18px] w-[18px]" aria-hidden="true" /></span> : null}
          <div className="min-w-0 flex-1">
            <h2 className="text-pt-sub text-pt-ink">{title}</h2>
            {subtitle ? <p className="truncate text-pt-meta text-pt-muted">{subtitle}</p> : null}
          </div>
          <IconButton icon={X} label="Close" variant="text" size="sm" onClick={onClose} disabled={busy} />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 text-pt-body">{children}</div>
        {footer ? <div className="flex items-center justify-end gap-2 border-t border-pt-line px-5 py-3">{footer}</div> : null}
      </div>
    </div>
  );
}

/** Compact KPI card. */
export function MetricCard({ icon: Icon, label, value, hint, tone = '#035C6C', className, ...rest }) {
  return (
    <div className={cx(PT.card, 'flex items-center gap-3', className)} {...rest}>
      {Icon ? <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg" style={{ background: `${tone}14`, color: tone }}><Icon className="h-5 w-5" aria-hidden="true" /></span> : null}
      <div className="min-w-0">
        <p className="truncate text-pt-label text-pt-muted">{label}</p>
        <p className="text-pt-metric text-pt-ink">{value}</p>
        {hint ? <p className="truncate text-pt-meta text-pt-muted">{hint}</p> : null}
      </div>
    </div>
  );
}

/**
 * StatusTabs — the one horizontal status tab bar for list pages (Jobs, Pickups, Quotations, Orders…):
 * icon above label, count badge, equal widths, light teal selected background + bottom teal underline,
 * scrolls sideways on small screens. items: [{ key, label, icon, href? }].
 */
export function StatusTabs({ items, value, onChange, counts = {}, loading = false, ariaLabel = 'Status', className }) {
  return (
    <div role="tablist" aria-label={ariaLabel} className={cx('flex w-full overflow-x-auto rounded-xl border border-pt-line bg-[#F1F3F5] p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden', className)}>
      {items.map(({ key, label, icon: Icon, href }) => {
        const on = !href && value === key;
        const n = loading ? '…' : counts?.[key];
        const body = (
          <>
            <span className="relative">
              {Icon ? <Icon className="h-5 w-5" aria-hidden="true" /> : null}
              {n != null && n !== '' ? <span className={cx('absolute -right-3.5 -top-2 min-w-[18px] rounded-full px-1 text-center text-[10.5px] font-semibold leading-[18px]', on ? 'bg-pt-primary text-white' : 'bg-white text-pt-ink ring-1 ring-pt-line')}>{n}</span> : null}
            </span>
            <span className={cx('whitespace-nowrap text-pt-label', on ? 'font-semibold' : 'font-medium')}>{label}</span>
          </>
        );
        const cls = cx('relative flex min-w-[96px] flex-1 flex-col items-center gap-1.5 rounded-lg px-3 py-2.5 transition', PT.focus, on ? 'bg-pt-tint text-pt-primary after:absolute after:inset-x-0 after:bottom-0 after:h-[3px] after:rounded-full after:bg-pt-primary' : 'text-pt-muted hover:bg-white/70 hover:text-pt-ink');
        return href ? (
          <Link key={key} href={href} className={cls}>{body}</Link>
        ) : (
          <button key={key} type="button" role="tab" aria-selected={on} onClick={() => onChange?.(key)} className={cls}>{body}</button>
        );
      })}
    </div>
  );
}

/** ListHeader — list-page heading: optional back, icon, 24px title, description, actions on the right. */
export function ListHeader({ icon: Icon, title, subtitle, actions, onBack }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex min-w-0 items-center gap-3">
        {onBack ? <IconButton icon={ArrowLeftIcon} label="Back" onClick={onBack} className="rounded-full" /> : null}
        {Icon ? <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-pt-tint text-pt-primary"><Icon className="h-5 w-5" aria-hidden="true" /></span> : null}
        <div className="min-w-0">
          <h1 className="truncate text-pt-title text-pt-ink">{title}</h1>
          {subtitle ? <p className="truncate text-pt-body text-pt-muted">{subtitle}</p> : null}
        </div>
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}
