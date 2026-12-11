import React, { useRef } from 'react';
import { motion, useInView } from 'motion/react';
import { Link } from 'react-router-dom';
import { useCountUp } from '../../hooks/useCountUp';

// Shared building blocks for every admin page, so headers, cards, badges and empty states look
// and behave the same everywhere instead of each page restyling them slightly differently.
// Visual language: white cards on a slate-50 canvas, one brand accent (emerald), color reserved
// for meaning (status, alerts) rather than decoration.

export const cx = (...classes: (string | false | null | undefined)[]) => classes.filter(Boolean).join(' ');

/* ----------------------------------------------------------------------------------------------
 * Page shell
 * -------------------------------------------------------------------------------------------- */

/** Standard top-of-page header: title, one-line description, and right-aligned actions. */
export const PageHeader: React.FC<{
  title: string;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  children?: React.ReactNode; // optional second row (filters, tabs)
}> = ({ title, description, actions, children }) => (
  <header className="border-b border-slate-200/80 dark:border-slate-800 bg-white/80 dark:bg-slate-950/80 backdrop-blur supports-[backdrop-filter]:bg-white/70 dark:supports-[backdrop-filter]:bg-slate-950/70 px-4 sm:px-6 lg:px-8 py-5 sticky top-16 lg:top-0 z-20">
    <div className="max-w-[1280px] mx-auto w-full flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">{title}</h1>
          {description && <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {children}
    </div>
  </header>
);

/** Page body container - consistent max width and spacing under a PageHeader. */
export const PageBody: React.FC<{ children: React.ReactNode; className?: string }> = ({ children, className }) => (
  <div className={cx('px-4 sm:px-6 lg:px-8 py-6 max-w-[1280px] mx-auto w-full flex flex-col gap-6', className)}>{children}</div>
);

/* ----------------------------------------------------------------------------------------------
 * Cards
 * -------------------------------------------------------------------------------------------- */

export const Card: React.FC<{ children: React.ReactNode; className?: string; id?: string }> = ({ children, className, id }) => (
  <section
    id={id}
    className={cx(
      'bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.04)]',
      className
    )}
  >
    {children}
  </section>
);

export const CardHeader: React.FC<{
  title: string;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}> = ({ title, description, actions, className }) => (
  <div className={cx('flex flex-wrap items-start justify-between gap-3 px-5 pt-5 pb-4', className)}>
    <div className="min-w-0">
      <h2 className="text-[15px] font-semibold text-slate-900 dark:text-white">{title}</h2>
      {description && <p className="mt-0.5 text-[13px] text-slate-500 dark:text-slate-400">{description}</p>}
    </div>
    {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
  </div>
);

/* ----------------------------------------------------------------------------------------------
 * Buttons & controls
 * -------------------------------------------------------------------------------------------- */

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm shadow-emerald-600/20',
  secondary:
    'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800',
  ghost: 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800',
  danger: 'bg-rose-600 text-white hover:bg-rose-700',
};

export const Button: React.FC<
  React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; icon?: React.ElementType; size?: 'sm' | 'md' }
> = ({ variant = 'secondary', icon: Icon, size = 'md', className, children, ...rest }) => (
  <button
    {...rest}
    className={cx(
      'inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-1',
      size === 'sm' ? 'h-8 px-3 text-xs' : 'h-9 px-3.5 text-sm',
      BUTTON_VARIANTS[variant],
      className
    )}
  >
    {Icon && <Icon size={size === 'sm' ? 14 : 16} />}
    {children}
  </button>
);

export type TabItem<T extends string> = {
  value: T;
  label: React.ReactNode;
  count?: number;
  /** CSS color for a small status dot before the label. */
  dot?: string;
  /** Draw the count in amber when inactive, for "needs attention" tabs. */
  highlight?: boolean;
  icon?: React.ElementType;
  /** Render as a router link instead of a button. */
  to?: string;
};

/**
 * Filter / section tabs. Phones, tablets and small laptops get wrapping chips, so every tab is
 * always visible (no hidden sideways scrolling); wide screens get underline tabs, which also
 * wrap instead of scrolling if they ever run out of room.
 * `inHeader` pulls the underline onto the PageHeader's bottom border.
 */
export function Tabs<T extends string>({
  items, value, onChange, inHeader = true, ariaLabel,
}: {
  items: TabItem<NoInfer<T>>[];
  value: T;
  onChange?: (v: NoInfer<T>) => void;
  inHeader?: boolean;
  ariaLabel?: string;
}) {
  return (
    <nav aria-label={ariaLabel} className={cx('flex flex-wrap gap-1.5 xl:gap-x-1 xl:gap-y-0', inHeader && 'xl:-mb-5')}>
      {items.map(item => {
        const active = item.value === value;
        const Icon = item.icon;
        const cls = cx(
          'relative inline-flex items-center gap-1.5 whitespace-nowrap text-[13px] xl:text-sm font-medium transition-colors',
          'h-8 px-3 rounded-full border',
          'xl:h-auto xl:px-3 xl:pb-3 xl:pt-1 xl:rounded-none xl:border-0 xl:gap-2',
          active
            ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900 dark:border-white xl:bg-transparent xl:text-slate-900 xl:dark:bg-transparent xl:dark:text-white'
            : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300 hover:text-slate-900 dark:bg-slate-900 dark:text-slate-300 dark:border-slate-700 dark:hover:text-white xl:bg-transparent xl:dark:bg-transparent xl:text-slate-500 xl:dark:text-slate-400'
        );
        const content = (
          <>
            {Icon && <Icon size={15} className={active ? 'xl:text-emerald-600 xl:dark:text-emerald-400' : ''} />}
            {item.dot && <span className="w-2 h-2 rounded-full shrink-0" style={{ background: item.dot }} />}
            {item.label}
            {item.count !== undefined && (
              <span className={cx(
                'min-w-[20px] h-[18px] xl:h-5 px-1.5 rounded-full text-[11px] font-semibold inline-flex items-center justify-center tabular-nums',
                active
                  ? 'bg-white/20 text-white dark:bg-slate-900/10 dark:text-slate-900 xl:bg-slate-900 xl:text-white xl:dark:bg-white xl:dark:text-slate-900'
                  : item.highlight && item.count > 0
                    ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                    : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
              )}>
                {item.count}
              </span>
            )}
            {active && <span className="hidden xl:block absolute left-2 right-2 -bottom-px h-0.5 rounded-full bg-emerald-600" />}
          </>
        );
        return item.to ? (
          <Link key={item.value} to={item.to} className={cls} aria-current={active ? 'page' : undefined}>{content}</Link>
        ) : (
          <button key={item.value} type="button" className={cls} aria-pressed={active} onClick={() => onChange?.(item.value)}>{content}</button>
        );
      })}
    </nav>
  );
}

/** A pill-style segmented control, used for time ranges and list filters. */
export function SegmentedControl<T extends string>({
  value,
  onChange,
  options,
  size = 'md',
}: {
  value: T;
  onChange: (v: NoInfer<T>) => void;
  options: { value: NoInfer<T>; label: React.ReactNode }[];
  size?: 'sm' | 'md';
}) {
  return (
    <div className="inline-flex items-center rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={cx(
            'rounded-md font-medium transition-all whitespace-nowrap',
            size === 'sm' ? 'px-2.5 h-7 text-xs' : 'px-3 h-8 text-sm',
            value === o.value
              ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-sm'
              : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Class for an <input type="checkbox"> drawn as an on/off switch. */
export const switchInputClass =
  "relative shrink-0 appearance-none w-9 h-5 rounded-full bg-slate-300 dark:bg-slate-600 checked:bg-emerald-500 dark:checked:bg-emerald-500 cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50 before:content-[''] before:absolute before:top-0.5 before:left-0.5 before:w-4 before:h-4 before:rounded-full before:bg-white before:shadow before:transition-transform checked:before:translate-x-4";

export const selectClass =
  'h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm text-slate-700 dark:text-slate-200 outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500 transition-colors';

/* ----------------------------------------------------------------------------------------------
 * Badges
 * -------------------------------------------------------------------------------------------- */

export type Tone = 'neutral' | 'green' | 'amber' | 'red' | 'blue' | 'violet' | 'sky';
const TONES: Record<Tone, string> = {
  neutral: 'bg-slate-100 text-slate-700 ring-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700',
  green: 'bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-950 dark:text-emerald-300 dark:ring-emerald-900',
  amber: 'bg-amber-50 text-amber-800 ring-amber-200 dark:bg-amber-950 dark:text-amber-300 dark:ring-amber-900',
  red: 'bg-rose-50 text-rose-700 ring-rose-200 dark:bg-rose-950 dark:text-rose-300 dark:ring-rose-900',
  blue: 'bg-blue-50 text-blue-700 ring-blue-200 dark:bg-blue-950 dark:text-blue-300 dark:ring-blue-900',
  violet: 'bg-violet-50 text-violet-700 ring-violet-200 dark:bg-violet-950 dark:text-violet-300 dark:ring-violet-900',
  sky: 'bg-sky-50 text-sky-700 ring-sky-200 dark:bg-sky-950 dark:text-sky-300 dark:ring-sky-900',
};
const DOTS: Record<Tone, string> = {
  neutral: 'bg-slate-400', green: 'bg-emerald-500', amber: 'bg-amber-500', red: 'bg-rose-500',
  blue: 'bg-blue-500', violet: 'bg-violet-500', sky: 'bg-sky-500',
};

export const Badge: React.FC<{ tone?: Tone; dot?: boolean; children: React.ReactNode; className?: string }> = ({
  tone = 'neutral', dot, children, className,
}) => (
  <span className={cx('inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset whitespace-nowrap', TONES[tone], className)}>
    {dot && <span className={cx('w-1.5 h-1.5 rounded-full', DOTS[tone])} />}
    {children}
  </span>
);

/** One distinct color per order status, so statuses can be told apart at a glance. */
export const ORDER_STATUS_TONE: Record<string, Tone> = {
  Pending: 'amber',
  Processing: 'blue',
  Shipped: 'violet',
  Delivered: 'green',
  Cancelled: 'red',
  Returned: 'neutral',
};
/** Hex equivalents of ORDER_STATUS_TONE, for charts. */
export const ORDER_STATUS_HEX: Record<string, string> = {
  Pending: '#f59e0b',
  Processing: '#3b82f6',
  Shipped: '#8b5cf6',
  Delivered: '#10b981',
  Cancelled: '#f43f5e',
  Returned: '#94a3b8',
};

export const OrderStatusBadge: React.FC<{ status: string }> = ({ status }) => (
  <Badge tone={ORDER_STATUS_TONE[status] ?? 'neutral'} dot>{status}</Badge>
);

export const PaymentStatusBadge: React.FC<{ status?: string }> = ({ status }) => {
  const s = status ?? 'unpaid';
  const tone: Tone = s === 'paid' ? 'green' : s === 'failed' ? 'red' : 'neutral';
  return <Badge tone={tone}>{s.charAt(0).toUpperCase() + s.slice(1)}</Badge>;
};

/* ----------------------------------------------------------------------------------------------
 * Data display
 * -------------------------------------------------------------------------------------------- */

export const EmptyState: React.FC<{ icon?: React.ElementType; title: string; description?: string; action?: React.ReactNode }> = ({
  icon: Icon, title, description, action,
}) => (
  <div className="flex flex-col items-center justify-center text-center px-6 py-12">
    {Icon && (
      <div className="w-11 h-11 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center mb-3">
        <Icon size={20} />
      </div>
    )}
    <p className="text-sm font-medium text-slate-900 dark:text-white">{title}</p>
    {description && <p className="mt-1 text-sm text-slate-500 dark:text-slate-400 max-w-sm">{description}</p>}
    {action && <div className="mt-4">{action}</div>}
  </div>
);

/** Shared table styling - use on <th>/<td> so every admin table reads the same. */
export const th = 'px-3 sm:px-5 py-3 text-left text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap';
export const td = 'px-3 sm:px-5 py-3.5 text-sm text-slate-700 dark:text-slate-300';
export const theadRow = 'bg-slate-50/80 dark:bg-slate-950/50 border-y border-slate-100 dark:border-slate-800';
export const tbodyClass = 'divide-y divide-slate-100 dark:divide-slate-800';
export const trHover = 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors';

/* ----------------------------------------------------------------------------------------------
 * KPI stat card
 * -------------------------------------------------------------------------------------------- */

/**
 * A KPI tile: label, big number (counts up on first view), an honest comparison against the
 * previous period, and an optional sparkline drawn from real daily values. All cards share one
 * neutral style - the number is the hero, not the card's background color.
 */
export const StatCard: React.FC<{
  label: string;
  value: number;
  icon: React.ElementType;
  formatValue?: (n: number) => string;
  /** Percent change vs. the previous period, computed by the caller. null = no baseline. */
  trendPercent?: number | null;
  trendLabel?: string;
  /** Secondary line under the number, e.g. "562 units in stock". */
  hint?: React.ReactNode;
  sparkline?: number[];
}> = ({ label, value, icon: Icon, formatValue, trendPercent, trendLabel = 'vs previous 7 days', hint, sparkline }) => {
  const ref = useRef<HTMLDivElement>(null);
  const isInView = useInView(ref, { once: true, amount: 0.4 });
  const displayValue = useCountUp(value, isInView);

  let line: string | null = null;
  let area: string | null = null;
  if (sparkline && sparkline.length > 1 && sparkline.some((v) => v > 0)) {
    const w = 100, h = 28;
    const max = Math.max(...sparkline) || 1;
    const pts = sparkline.map((v, i) => [(i / (sparkline.length - 1)) * w, h - (v / max) * (h - 3) - 1.5] as const);
    line = pts.map(([x, y]) => `${x},${y}`).join(' ');
    area = `0,${h} ${line} ${w},${h}`;
  }

  const hasTrend = trendPercent !== undefined && trendPercent !== null;
  const up = (trendPercent ?? 0) >= 0;

  return (
    <div ref={ref} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.04)] p-4 sm:p-5 flex flex-col min-w-0">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs sm:text-[13px] font-medium text-slate-500 dark:text-slate-400 leading-snug">{label}</p>
        <div className="hidden min-[400px]:flex w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400 items-center justify-center shrink-0">
          <Icon size={16} />
        </div>
      </div>
      <p className="mt-2 text-lg min-[400px]:text-xl sm:text-[28px] leading-tight font-semibold tracking-tight text-slate-900 dark:text-white tabular-nums break-words">
        {formatValue ? formatValue(displayValue) : displayValue.toLocaleString()}
      </p>
      <div className="mt-1 min-h-[20px] flex flex-wrap items-center gap-x-1.5 text-xs">
        {hasTrend && (
          <span className={cx('inline-flex items-center font-semibold', up ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400')}>
            {up ? '↑' : '↓'} {Math.abs(trendPercent!).toFixed(0)}%
          </span>
        )}
        {hasTrend && <span className="text-slate-400 dark:text-slate-500">{trendLabel}</span>}
        {!hasTrend && hint && <span className="text-slate-500 dark:text-slate-400 leading-snug">{hint}</span>}
      </div>
      {hasTrend && hint && <p className="text-xs text-slate-500 dark:text-slate-400 leading-snug">{hint}</p>}
      {line && area ? (
        <svg viewBox="0 0 100 28" className="mt-3 w-full h-8 overflow-visible" preserveAspectRatio="none" aria-hidden>
          <defs>
            <linearGradient id={`spark-${label.replace(/\W/g, '')}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#10b981" stopOpacity={0.22} />
              <stop offset="100%" stopColor="#10b981" stopOpacity={0} />
            </linearGradient>
          </defs>
          <motion.polygon
            points={area}
            fill={`url(#spark-${label.replace(/\W/g, '')})`}
            initial={{ opacity: 0 }}
            animate={isInView ? { opacity: 1 } : {}}
            transition={{ duration: 0.6, delay: 0.3 }}
          />
          <motion.polyline
            points={line}
            fill="none"
            stroke="#10b981"
            strokeWidth={1.75}
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
            initial={{ pathLength: 0 }}
            animate={isInView ? { pathLength: 1 } : {}}
            transition={{ duration: 0.9, ease: 'easeOut' }}
          />
        </svg>
      ) : null}
    </div>
  );
};
