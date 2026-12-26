import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileUp,
  FolderOpen,
  Lock,
  Minus,
  Search,
  SlidersHorizontal,
  TrendingDown,
  TrendingUp,
  XCircle
} from 'lucide-react';
import { Area, AreaChart, ResponsiveContainer, Tooltip, YAxis } from 'recharts';
import { translateStatus } from '../../utils/laoLabels';

// 1. Button
export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'danger' | 'ghost';
  size?: 'sm' | 'md' | 'lg';
}

export const Button: React.FC<ButtonProps> = ({
  variant = 'primary',
  size = 'md',
  className = '',
  children,
  ...rest
}) => {
  const variants = {
    primary: 'bg-[#0755AD] text-white hover:bg-[#0B2447] border border-transparent',
    secondary: 'bg-slate-100 text-slate-900 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-50 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-600',
    outline: 'bg-white text-slate-900 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800 border border-slate-300 dark:border-slate-600',
    danger: 'bg-[#C52828] text-white hover:bg-red-800 border border-transparent',
    ghost: 'bg-transparent text-slate-800 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800 border border-transparent'
  };
  const sizes = {
    sm: 'px-3 py-1.5 text-xs min-h-[40px] sm:min-h-[36px]',
    md: 'px-4 py-2 text-sm min-h-[44px] sm:min-h-[40px]',
    lg: 'px-5 py-2.5 text-sm min-h-[48px] sm:min-h-[44px]'
  };
  return (
    <button
      type={rest.type || 'button'}
      className={`inline-flex items-center justify-center gap-2 font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2196D3] disabled:opacity-50 disabled:cursor-not-allowed ${variants[variant]} ${sizes[size]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
};

// 2. Input
export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
}

export const Input: React.FC<InputProps> = ({ label, error, id, className = '', ...rest }) => {
  const inputId = id || (label ? `inp-${label.replace(/\s+/g, '-').toLowerCase()}` : undefined);
  return (
    <div className="space-y-1.5">
      {label && (
        <label htmlFor={inputId} className="block text-xs font-semibold text-slate-800 dark:text-slate-100">
          {label}
        </label>
      )}
      <input
        id={inputId}
        className={`w-full min-h-[44px] sm:min-h-[40px] px-3 py-2 text-base sm:text-sm rounded-md bg-white dark:bg-slate-900 border ${
          error ? 'border-[#C52828]' : 'border-slate-300 dark:border-slate-600'
        } text-slate-950 dark:text-white placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2196D3]/30 focus:border-[#0755AD] ${className}`}
        {...rest}
      />
      {error && <p className="text-xs font-medium text-[#C52828] dark:text-rose-300">{error}</p>}
    </div>
  );
};

// 2b. Textarea
export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  error?: string;
}

export const Textarea: React.FC<TextareaProps> = ({ label, error, id, className = '', ...rest }) => {
  const textareaId = id || (label ? `txt-${label.replace(/\s+/g, '-').toLowerCase()}` : undefined);
  return (
    <div className="space-y-1.5">
      {label && (
        <label htmlFor={textareaId} className="block text-xs font-semibold text-slate-800 dark:text-slate-100">
          {label}
        </label>
      )}
      <textarea
        id={textareaId}
        className={`w-full px-3 py-2 text-sm rounded-md bg-white dark:bg-slate-900 border ${
          error ? 'border-[#C52828]' : 'border-slate-300 dark:border-slate-600'
        } text-slate-950 dark:text-white placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2196D3]/30 focus:border-[#0755AD] ${className}`}
        {...rest}
      />
      {error && <p className="text-xs font-medium text-[#C52828] dark:text-rose-300">{error}</p>}
    </div>
  );
};

// 3. Select
export interface SelectOption {
  value: string;
  label: string;
}

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  options: SelectOption[];
  error?: string;
}

export const Select: React.FC<SelectProps> = ({ label, options, error, id, className = '', ...rest }) => {
  const selectId = id || (label ? `sel-${label.replace(/\s+/g, '-').toLowerCase()}` : undefined);
  return (
    <div className="space-y-1.5">
      {label && (
        <label htmlFor={selectId} className="block text-xs font-semibold text-slate-800 dark:text-slate-100">
          {label}
        </label>
      )}
      <select
        id={selectId}
        className={`w-full min-h-[44px] sm:min-h-[40px] px-3 py-2 text-base sm:text-sm rounded-md bg-white dark:bg-slate-900 border ${
          error ? 'border-[#C52828]' : 'border-slate-300 dark:border-slate-600'
        } text-slate-950 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#2196D3]/30 focus:border-[#0755AD] ${className}`}
        {...rest}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      {error && <p className="text-xs font-medium text-[#C52828] dark:text-rose-300">{error}</p>}
    </div>
  );
};

// 4. DatePicker
export interface DatePickerProps extends Omit<InputProps, 'type'> {}

export const DatePicker: React.FC<DatePickerProps> = (props) => {
  return <Input type="date" {...props} />;
};

// 5. SearchBox
export const SearchBox: React.FC<{
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
}> = ({ value, onChange, placeholder, className = '' }) => {
  const { t } = useTranslation();
  const resolvedPlaceholder = placeholder || t('common.searchPlaceholder');
  return (
    <div className={`relative ${className}`}>
      <Search className="w-4 h-4 text-slate-500 dark:text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={resolvedPlaceholder}
        aria-label={resolvedPlaceholder}
        className="w-full min-h-[44px] sm:min-h-[40px] pl-9 pr-3 py-2 text-base sm:text-sm rounded-md bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-slate-950 dark:text-white placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2196D3]/30 focus:border-[#0755AD]"
      />
    </div>
  );
};

// 6. FilterPanel
export const FilterPanel: React.FC<{
  children: React.ReactNode;
  onReset?: () => void;
  resetLabel?: string;
}> = ({ children, onReset, resetLabel }) => {
  const { t } = useTranslation();
  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg p-4 flex flex-wrap items-end gap-4">
      <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 mr-2 self-center">
        <SlidersHorizontal className="w-4 h-4" />
      </div>
      <div className="flex-1 flex flex-wrap items-end gap-3">{children}</div>
      {onReset && (
        <Button variant="ghost" size="sm" onClick={onReset}>
          {resetLabel || t('common.reset')}
        </Button>
      )}
    </div>
  );
};

// 7. StatusBadge — Zero-Pill typographic indicator (icon + crisp text label, WCAG AA+ contrast)
export const StatusBadge: React.FC<{ status: string; label?: string }> = ({ status, label }) => {
  const { i18n } = useTranslation();
  const s = (status || '').toUpperCase();
  let tone = 'text-slate-700 dark:text-slate-200';
  let Icon = Clock;

  if (['ACTIVE', 'APPROVED', 'COMPLETED', 'PAID', 'VALID', 'IMPLEMENTED', 'PASS', 'ONLINE', 'PROCESSED', 'FINAL_APPROVED', 'RELEASED', 'CLOSED', 'SUCCESS', 'AVAILABLE', 'READY', 'ON_TRACK', 'VERIFIED', 'PRESENT', 'FULLY_RECEIVED', 'ALLOWED', 'ENFORCED'].includes(s)) {
    tone = 'text-[#0D7A56] dark:text-emerald-300';
    Icon = CheckCircle2;
  } else if (['NEEDS_APPROVAL', 'IN_REVIEW', 'SUBMITTED', 'WARNING', 'ACCOUNT_PENDING', 'EXPIRING_SOON', 'PENDING_REVIEW', 'PROVISIONAL', 'DRAFT', 'DEPARTMENT_REVIEW', 'HR_REVIEW', 'FINANCE_REVIEW', 'SUPERVISOR_REVIEW', 'BUDGET_REVIEW', 'FLEET_REVIEW', 'TO_DEPT_REVIEW', 'FROM_DEPT_REVIEW', 'PENDING', 'PARTIAL', 'RETRYING', 'SYNCING', 'NEAR_LIMIT', 'LATE', 'NEEDS_TESTING'].includes(s)) {
    tone = 'text-[#9A5B06] dark:text-amber-300';
    Icon = AlertTriangle;
  } else if (['REJECTED', 'FAILED', 'DISABLED', 'SUSPENDED', 'TERMINATED', 'INVALID', 'LOCKED', 'LOST', 'DAMAGED', 'FAIL', 'BLOCKED', 'EXPIRED', 'DENIED', 'ERROR', 'OVER_BUDGET', 'ABSENT', 'REVOKED'].includes(s)) {
    tone = 'text-[#C52828] dark:text-rose-300';
    Icon = s === 'LOCKED' ? Lock : XCircle;
  } else if (['NOT_STARTED', 'NOT_CONFIGURED', 'ARCHIVED', 'INACTIVE', 'DISCONNECTED', 'OFFLINE', 'NO_BUDGET', 'CANCELLED', 'ENDED'].includes(s)) {
    tone = 'text-slate-600 dark:text-slate-300';
    Icon = AlertCircle;
  }

  const displayLabel = label ? translateStatus(label, i18n.language) : translateStatus(status, i18n.language);

  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap ${tone}`}>
      <Icon className="w-3.5 h-3.5 shrink-0" />
      <span>{displayLabel}</span>
    </span>
  );
};

export type KpiTone = 'default' | 'primary' | 'info' | 'success' | 'warning' | 'danger' | 'indigo' | 'teal';

const KPI_TONE_STYLES: Record<
  KpiTone,
  {
    surface: string;
    label: string;
    value: string;
    iconBox: string;
  }
> = {
  default: {
    surface:
      'bg-gradient-to-br from-blue-50/80 via-white to-slate-50 dark:from-slate-800/80 dark:via-slate-900 dark:to-slate-900 border-blue-200/80 dark:border-slate-700 border-t-2 border-t-[#0755AD] dark:border-t-[#2196D3]',
    label: 'text-slate-800 dark:text-slate-100',
    value: 'text-[#0B2447] dark:text-sky-200',
    iconBox: 'bg-[#0755AD]/12 text-[#0755AD] dark:bg-sky-900/50 dark:text-sky-300'
  },
  primary: {
    surface:
      'bg-gradient-to-br from-blue-50 via-white to-sky-50/70 dark:from-blue-950/45 dark:via-slate-900 dark:to-slate-900 border-blue-200 dark:border-blue-800/70 border-t-2 border-t-[#0755AD] dark:border-t-blue-400',
    label: 'text-blue-950 dark:text-blue-100',
    value: 'text-[#064A96] dark:text-blue-200',
    iconBox: 'bg-[#0755AD]/15 text-[#0755AD] dark:bg-blue-900/60 dark:text-blue-300'
  },
  info: {
    surface:
      'bg-gradient-to-br from-sky-50 via-white to-cyan-50/60 dark:from-sky-950/45 dark:via-slate-900 dark:to-slate-900 border-sky-200 dark:border-sky-800/70 border-t-2 border-t-[#0284C7] dark:border-t-sky-400',
    label: 'text-sky-950 dark:text-sky-100',
    value: 'text-[#035C8C] dark:text-sky-200',
    iconBox: 'bg-sky-500/15 text-[#0284C7] dark:bg-sky-900/60 dark:text-sky-300'
  },
  success: {
    surface:
      'bg-gradient-to-br from-emerald-50 via-white to-teal-50/50 dark:from-emerald-950/45 dark:via-slate-900 dark:to-slate-900 border-emerald-200 dark:border-emerald-800/70 border-t-2 border-t-[#15966B] dark:border-t-emerald-400',
    label: 'text-emerald-950 dark:text-emerald-100',
    value: 'text-[#0D7A56] dark:text-emerald-200',
    iconBox: 'bg-emerald-500/15 text-[#0D7A56] dark:bg-emerald-900/60 dark:text-emerald-300'
  },
  warning: {
    surface:
      'bg-gradient-to-br from-amber-50 via-white to-orange-50/50 dark:from-amber-950/40 dark:via-slate-900 dark:to-slate-900 border-amber-200 dark:border-amber-800/70 border-t-2 border-t-[#D97706] dark:border-t-amber-400',
    label: 'text-amber-950 dark:text-amber-100',
    value: 'text-[#9A4B06] dark:text-amber-200',
    iconBox: 'bg-amber-500/15 text-[#B45309] dark:bg-amber-900/60 dark:text-amber-300'
  },
  danger: {
    surface:
      'bg-gradient-to-br from-rose-50 via-white to-red-50/50 dark:from-rose-950/40 dark:via-slate-900 dark:to-slate-900 border-rose-200 dark:border-rose-800/70 border-t-2 border-t-[#D64545] dark:border-t-rose-400',
    label: 'text-rose-950 dark:text-rose-100',
    value: 'text-[#B91C1C] dark:text-rose-200',
    iconBox: 'bg-rose-500/15 text-[#C52828] dark:bg-rose-900/60 dark:text-rose-300'
  },
  indigo: {
    surface:
      'bg-gradient-to-br from-indigo-50 via-white to-violet-50/50 dark:from-indigo-950/45 dark:via-slate-900 dark:to-slate-900 border-indigo-200 dark:border-indigo-800/70 border-t-2 border-t-[#4338CA] dark:border-t-indigo-400',
    label: 'text-indigo-950 dark:text-indigo-100',
    value: 'text-[#3730A3] dark:text-indigo-200',
    iconBox: 'bg-indigo-500/15 text-[#4338CA] dark:bg-indigo-900/60 dark:text-indigo-300'
  },
  teal: {
    surface:
      'bg-gradient-to-br from-teal-50 via-white to-cyan-50/50 dark:from-teal-950/45 dark:via-slate-900 dark:to-slate-900 border-teal-200 dark:border-teal-800/70 border-t-2 border-t-[#0F766E] dark:border-t-teal-400',
    label: 'text-teal-950 dark:text-teal-100',
    value: 'text-[#0D625B] dark:text-teal-200',
    iconBox: 'bg-teal-500/15 text-[#0F766E] dark:bg-teal-900/60 dark:text-teal-300'
  }
};

const KPI_SPARKLINE_COLORS: Record<KpiTone, string> = {
  default: '#0755AD',
  primary: '#0755AD',
  info: '#0284C7',
  success: '#15966B',
  warning: '#D97706',
  danger: '#D64545',
  indigo: '#4338CA',
  teal: '#0F766E'
};

export interface KpiCardSparklinePoint {
  date: string;
  label: string;
  value: number;
}

export interface KpiCardSparklineConfig {
  points: KpiCardSparklinePoint[];
  deltaLabel?: string;
  periodLabel?: string;
  direction?: 'up' | 'down' | 'flat';
  metricLabel?: string;
  color?: string;
  invertTrendColor?: boolean;
  valueFormatter?: (value: number) => string;
}

// 8. KpiCard (single-elevation colorized institutional card, tabular figures, optional 7-day Recharts sparkline)
export const KpiCard: React.FC<{
  title: string;
  value: string | number;
  subtitle?: string;
  tone?: KpiTone;
  icon?: React.ReactNode;
  sparkline?: KpiCardSparklineConfig | null;
}> = ({ title, value, subtitle, tone = 'default', icon, sparkline }) => {
  const styles = KPI_TONE_STYLES[tone] || KPI_TONE_STYLES.default;
  const rawId = React.useId();
  const gradientId = `kpi-spark-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const strokeColor = sparkline?.color || KPI_SPARKLINE_COLORS[tone] || '#0755AD';

  const trendColorClass = React.useMemo(() => {
    const dir = sparkline?.direction || 'flat';
    if (dir === 'flat') return 'text-slate-600 dark:text-slate-400';
    const isPositive = sparkline?.invertTrendColor ? dir === 'down' : dir === 'up';
    return isPositive
      ? 'text-emerald-700 dark:text-emerald-300'
      : 'text-amber-700 dark:text-amber-300';
  }, [sparkline?.direction, sparkline?.invertTrendColor]);

  const hasSparkline = Boolean(sparkline && sparkline.points && sparkline.points.length > 0);
  const sparklineDomain = React.useMemo<[number, number]>(() => {
    if (!sparkline?.points?.length) return [0, 1];
    const values = sparkline.points.map((p) => Number(p.value) || 0);
    const min = Math.min(...values);
    const max = Math.max(...values);
    if (min === max) {
      return max === 0 ? [0, 1] : [Math.max(0, min * 0.85), max * 1.15];
    }
    const pad = (max - min) * 0.15;
    return [Math.max(0, min - pad), max + pad];
  }, [sparkline?.points]);

  return (
    <div
      className={`border rounded-lg p-4 flex flex-col justify-between gap-1.5 transition-colors hover:border-slate-300 dark:hover:border-slate-600 ${styles.surface}`}
    >
      <div className="space-y-1.5 min-w-0">
        <div className="flex items-center justify-between gap-2">
          <div className={`text-xs font-semibold truncate ${styles.label}`}>{title}</div>
          {icon && (
            <div
              className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 shadow-xs ring-1 ring-inset ring-black/5 dark:ring-white/10 ${styles.iconBox}`}
            >
              {icon}
            </div>
          )}
        </div>
        <div className={`text-2xl font-bold font-mono-tabular truncate ${styles.value}`}>{value}</div>
      </div>

      {hasSparkline && sparkline && (
        <div className="h-9 w-full -mx-0.5 pt-0.5" aria-label={sparkline.metricLabel || title}>
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart
              data={sparkline.points}
              margin={{ top: 3, right: 2, left: 2, bottom: 2 }}
            >
              <defs>
                <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={strokeColor} stopOpacity={0.28} />
                  <stop offset="100%" stopColor={strokeColor} stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <YAxis hide domain={sparklineDomain} />
              <Tooltip
                cursor={{ stroke: strokeColor, strokeWidth: 1, strokeDasharray: '2 2', strokeOpacity: 0.65 }}
                content={({ active, payload }) => {
                  if (!active || !payload || !payload.length) return null;
                  const pt = payload[0]?.payload as KpiCardSparklinePoint | undefined;
                  if (!pt) return null;
                  const formattedVal = sparkline.valueFormatter
                    ? sparkline.valueFormatter(pt.value)
                    : pt.value.toLocaleString('en-US');
                  return (
                    <div className="rounded-md border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 px-2.5 py-1.5 shadow-md text-[11px] leading-tight pointer-events-none">
                      <div className="font-semibold text-slate-500 dark:text-slate-400">
                        {pt.label} · {pt.date}
                      </div>
                      <div className="font-bold font-mono-tabular text-slate-900 dark:text-slate-50 mt-0.5">
                        {formattedVal}
                      </div>
                    </div>
                  );
                }}
              />
              <Area
                type="monotone"
                dataKey="value"
                stroke={strokeColor}
                strokeWidth={1.75}
                fill={`url(#${gradientId})`}
                fillOpacity={1}
                dot={false}
                activeDot={{ r: 3, strokeWidth: 1.5, stroke: '#FFFFFF', fill: strokeColor }}
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}

      {(subtitle || sparkline?.deltaLabel) && (
        <div className="flex items-center justify-between gap-2 pt-0.5 min-w-0">
          {subtitle ? (
            <div className="text-xs font-medium text-slate-700 dark:text-slate-300 truncate">
              {subtitle}
            </div>
          ) : (
            <span />
          )}
          {sparkline?.deltaLabel && (
            <div
              className={`inline-flex items-center gap-1 text-[11px] font-semibold font-mono-tabular shrink-0 ${trendColorClass}`}
              title={`${sparkline.periodLabel || '7d'}: ${sparkline.deltaLabel}`}
            >
              {sparkline.direction === 'up' ? (
                <TrendingUp className="w-3 h-3 shrink-0" />
              ) : sparkline.direction === 'down' ? (
                <TrendingDown className="w-3 h-3 shrink-0" />
              ) : (
                <Minus className="w-3 h-3 shrink-0" />
              )}
              <span>{sparkline.deltaLabel}</span>
              <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                {sparkline.periodLabel || '7d'}
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export type ModuleBannerTone = 'navy' | 'blue' | 'emerald' | 'indigo' | 'teal' | 'amber' | 'rose';

const BANNER_TONES: Record<ModuleBannerTone, string> = {
  navy: 'bg-gradient-to-r from-[#0B2447] via-[#0755AD] to-[#1D74C8] text-white border-[#0B2447]',
  blue: 'bg-gradient-to-r from-[#0755AD] via-[#0E6AC7] to-[#2196D3] text-white border-[#0755AD]',
  emerald: 'bg-gradient-to-r from-[#0F5C44] via-[#15966B] to-[#0D9488] text-white border-[#15966B]',
  indigo: 'bg-gradient-to-r from-[#1E1B4B] via-[#3730A3] to-[#4F46E5] text-white border-[#3730A3]',
  teal: 'bg-gradient-to-r from-[#115E59] via-[#0F766E] to-[#0284C7] text-white border-[#0F766E]',
  amber: 'bg-gradient-to-r from-[#78350F] via-[#B45309] to-[#D97706] text-white border-[#B45309]',
  rose: 'bg-gradient-to-r from-[#881337] via-[#BE123C] to-[#D64545] text-white border-[#BE123C]'
};

export const ModuleBanner: React.FC<{
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  tone?: ModuleBannerTone;
  rightContent?: React.ReactNode;
}> = ({ title, subtitle, icon, tone = 'navy', rightContent }) => (
  <div className={`relative rounded-xl border px-4 py-3.5 sm:px-5 sm:py-4 flex flex-wrap items-center justify-between gap-3 sm:gap-4 shadow-xs ${BANNER_TONES[tone]}`}>
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden rounded-xl">
      <div className="absolute -right-12 -top-12 w-44 h-44 rounded-full bg-white/10 blur-2xl" />
    </div>
    <div className="relative flex items-center gap-3 sm:gap-3.5 min-w-0 flex-1">
      {icon && (
        <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-white/15 border border-white/25 ring-1 ring-inset ring-white/15 shadow-sm backdrop-blur-xs flex items-center justify-center shrink-0 text-white">
          {icon}
        </div>
      )}
      <div className="min-w-0 flex-1">
        <h2 className="text-base sm:text-xl font-bold text-white leading-tight truncate">{title}</h2>
        {subtitle && <p className="text-xs sm:text-sm font-medium text-white/95 mt-0.5 line-clamp-2 sm:truncate">{subtitle}</p>}
      </div>
    </div>
    {rightContent && <div className="relative z-10 flex flex-wrap items-center gap-2 shrink-0 w-full sm:w-auto">{rightContent}</div>}
  </div>
);

export type ChartAccent = 'blue' | 'emerald' | 'amber' | 'indigo' | 'teal' | 'rose';

const CHART_ACCENTS: Record<ChartAccent, { border: string; iconBox: string }> = {
  blue: {
    border: 'border-t-2 border-t-[#0755AD] dark:border-t-[#2196D3]',
    iconBox: 'bg-blue-500/12 text-[#0755AD] dark:bg-sky-900/50 dark:text-sky-300'
  },
  emerald: {
    border: 'border-t-2 border-t-[#15966B] dark:border-t-emerald-400',
    iconBox: 'bg-emerald-500/12 text-[#0D7A56] dark:bg-emerald-900/50 dark:text-emerald-300'
  },
  amber: {
    border: 'border-t-2 border-t-[#E6A126] dark:border-t-amber-400',
    iconBox: 'bg-amber-500/12 text-[#B45309] dark:bg-amber-900/50 dark:text-amber-300'
  },
  indigo: {
    border: 'border-t-2 border-t-[#4F46E5] dark:border-t-indigo-400',
    iconBox: 'bg-indigo-500/12 text-[#4338CA] dark:bg-indigo-900/50 dark:text-indigo-300'
  },
  teal: {
    border: 'border-t-2 border-t-[#0F766E] dark:border-t-teal-400',
    iconBox: 'bg-teal-500/12 text-[#0F766E] dark:bg-teal-900/50 dark:text-teal-300'
  },
  rose: {
    border: 'border-t-2 border-t-[#D64545] dark:border-t-rose-400',
    iconBox: 'bg-rose-500/12 text-[#C52828] dark:bg-rose-900/50 dark:text-rose-300'
  }
};

// 9. ChartCard
export const ChartCard: React.FC<{
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  action?: React.ReactNode;
  accent?: ChartAccent;
  children: React.ReactNode;
}> = ({ title, subtitle, icon, action, accent = 'blue', children }) => {
  const accentStyle = CHART_ACCENTS[accent] || CHART_ACCENTS.blue;
  return (
    <div className={`bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 ${accentStyle.border} rounded-lg p-3.5 sm:p-5 space-y-3.5 sm:space-y-4`}>
      <div className="flex flex-wrap items-start justify-between gap-3 sm:gap-4">
        <div className="flex items-start gap-2.5 sm:gap-3 min-w-0">
          {icon && (
            <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${accentStyle.iconBox}`}>
              {icon}
            </div>
          )}
          <div className="min-w-0">
            <h3 className="text-sm sm:text-[15px] font-bold text-[#0B2447] dark:text-white leading-snug">{title}</h3>
            {subtitle && <p className="text-xs font-medium text-slate-600 dark:text-slate-300 mt-0.5">{subtitle}</p>}
          </div>
        </div>
        {action}
      </div>
      <div className="w-full min-h-[220px] sm:min-h-[240px]">{children}</div>
    </div>
  );
};

// 10. Tabs
export type TabAccent = 'blue' | 'teal' | 'indigo' | 'emerald' | 'amber' | 'violet' | 'rose';

const TAB_ACCENT_STYLES: Record<TabAccent, { active: string; inactive: string; bar: string }> = {
  blue: {
    active: 'border-[#0755AD] bg-[#0755AD]/10 text-[#0755AD] dark:border-sky-400 dark:bg-sky-500/15 dark:text-sky-300',
    inactive: 'border-transparent text-slate-700 hover:bg-blue-50/70 hover:text-[#0755AD] dark:text-slate-300 dark:hover:bg-sky-950/40 dark:hover:text-sky-300',
    bar: 'bg-[#0755AD] dark:bg-sky-400'
  },
  teal: {
    active: 'border-[#0F766E] bg-[#0F766E]/10 text-[#0F766E] dark:border-teal-400 dark:bg-teal-500/15 dark:text-teal-300',
    inactive: 'border-transparent text-slate-700 hover:bg-teal-50/70 hover:text-[#0F766E] dark:text-slate-300 dark:hover:bg-teal-950/40 dark:hover:text-teal-300',
    bar: 'bg-[#0F766E] dark:bg-teal-400'
  },
  indigo: {
    active: 'border-[#4F46E5] bg-[#4F46E5]/10 text-[#4338CA] dark:border-indigo-400 dark:bg-indigo-500/15 dark:text-indigo-300',
    inactive: 'border-transparent text-slate-700 hover:bg-indigo-50/70 hover:text-[#4338CA] dark:text-slate-300 dark:hover:bg-indigo-950/40 dark:hover:text-indigo-300',
    bar: 'bg-[#4F46E5] dark:bg-indigo-400'
  },
  emerald: {
    active: 'border-[#0F8A5F] bg-[#0F8A5F]/10 text-[#0D7A56] dark:border-emerald-400 dark:bg-emerald-500/15 dark:text-emerald-300',
    inactive: 'border-transparent text-slate-700 hover:bg-emerald-50/70 hover:text-[#0D7A56] dark:text-slate-300 dark:hover:bg-emerald-950/40 dark:hover:text-emerald-300',
    bar: 'bg-[#0F8A5F] dark:bg-emerald-400'
  },
  amber: {
    active: 'border-[#D97706] bg-[#D97706]/10 text-[#B45309] dark:border-amber-400 dark:bg-amber-500/15 dark:text-amber-300',
    inactive: 'border-transparent text-slate-700 hover:bg-amber-50/70 hover:text-[#B45309] dark:text-slate-300 dark:hover:bg-amber-950/40 dark:hover:text-amber-300',
    bar: 'bg-[#D97706] dark:bg-amber-400'
  },
  violet: {
    active: 'border-[#7C3AED] bg-[#7C3AED]/10 text-[#6D28D9] dark:border-violet-400 dark:bg-violet-500/15 dark:text-violet-300',
    inactive: 'border-transparent text-slate-700 hover:bg-violet-50/70 hover:text-[#6D28D9] dark:text-slate-300 dark:hover:bg-violet-950/40 dark:hover:text-violet-300',
    bar: 'bg-[#7C3AED] dark:bg-violet-400'
  },
  rose: {
    active: 'border-[#DC2626] bg-[#DC2626]/10 text-[#B91C1C] dark:border-rose-400 dark:bg-rose-500/15 dark:text-rose-300',
    inactive: 'border-transparent text-slate-700 hover:bg-rose-50/70 hover:text-[#B91C1C] dark:text-slate-300 dark:hover:bg-rose-950/40 dark:hover:text-rose-300',
    bar: 'bg-[#DC2626] dark:bg-rose-400'
  }
};

export const Tabs: React.FC<{
  items: Array<{ id: string; label: string; disabled?: boolean; accent?: TabAccent }>;
  activeId: string;
  onChange: (id: string) => void;
}> = ({ items, activeId, onChange }) => (
  <div className="flex items-center gap-1 sm:gap-1.5 overflow-x-auto no-scrollbar touch-scroll-x border-b border-slate-200 dark:border-slate-700 pb-px">
    {items.map((tab) => {
      const isActive = tab.id === activeId;
      const accentStyle = tab.accent ? TAB_ACCENT_STYLES[tab.accent] : null;
      const colorClass = accentStyle
        ? isActive
          ? accentStyle.active
          : accentStyle.inactive
        : isActive
        ? 'border-[#0755AD] text-[#0755AD] dark:border-sky-400 dark:text-sky-300'
        : 'border-transparent text-slate-700 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white';

      return (
        <button
          key={tab.id}
          type="button"
          disabled={tab.disabled}
          onClick={() => onChange(tab.id)}
          className={`inline-flex items-center gap-2 min-h-[44px] sm:min-h-[40px] px-3 sm:px-3.5 py-2.5 text-xs font-semibold whitespace-nowrap shrink-0 rounded-t-md border-b-2 transition-colors cursor-pointer ${colorClass} disabled:opacity-40 disabled:cursor-not-allowed`}
        >
          {accentStyle && (
            <span
              aria-hidden="true"
              className={`w-2 h-2 rounded-xs shrink-0 ${accentStyle.bar} ${isActive ? 'opacity-100' : 'opacity-65'}`}
            />
          )}
          <span>{tab.label}</span>
        </button>
      );
    })}
  </div>
);

// 11. FileUploader
export const FileUploader: React.FC<{
  accept: string;
  label: string;
  helperText?: string;
  onFileSelected: (file: File) => void;
  disabled?: boolean;
}> = ({ accept, label, helperText, onFileSelected, disabled }) => {
  const inputRef = React.useRef<HTMLInputElement | null>(null);
  return (
    <div className="border border-dashed border-slate-300 dark:border-slate-600 rounded-lg p-6 text-center bg-slate-50/70 dark:bg-slate-900/50 space-y-2">
      <FileUp className="w-7 h-7 text-[#0755AD] dark:text-sky-400 mx-auto" />
      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">{label}</div>
      {helperText && <div className="text-xs font-medium text-slate-600 dark:text-slate-300">{helperText}</div>}
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        disabled={disabled}
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onFileSelected(f);
          e.target.value = '';
        }}
      />
      <Button variant="outline" size="sm" disabled={disabled} onClick={() => inputRef.current?.click()}>
        {label}
      </Button>
    </div>
  );
};

// 12. ApprovalTimeline
export interface TimelineStep {
  label: string;
  actor?: string;
  timestamp?: string;
  status: string;
  note?: string;
}

export const ApprovalTimeline: React.FC<{ steps: TimelineStep[] }> = ({ steps }) => (
  <ol className="space-y-3 border-l border-slate-300 dark:border-slate-700 pl-4 ml-2">
    {steps.map((step, idx) => (
      <li key={`${step.label}-${idx}`} className="space-y-0.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">{step.label}</span>
          <span aria-hidden="true" className="text-slate-500 dark:text-slate-400">·</span>
          <StatusBadge status={step.status} />
        </div>
        {(step.actor || step.timestamp) && (
          <div className="text-xs text-slate-700 dark:text-slate-300 font-mono-tabular">
            {step.actor || '—'} {step.timestamp ? `· ${step.timestamp}` : ''}
          </div>
        )}
        {step.note && <div className="text-xs text-slate-700 dark:text-slate-200">{step.note}</div>}
      </li>
    ))}
  </ol>
);

// 13. EmptyState
export const EmptyState: React.FC<{
  title: string;
  description?: string;
  action?: React.ReactNode;
}> = ({ title, description, action }) => (
  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-8 text-center space-y-3">
    <FolderOpen className="w-8 h-8 text-slate-500 dark:text-slate-400 mx-auto" />
    <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">{title}</div>
    {description && <p className="text-xs font-medium text-slate-600 dark:text-slate-300 max-w-md mx-auto">{description}</p>}
    {action && <div className="pt-1">{action}</div>}
  </div>
);

// 14. ErrorState
export const ErrorState: React.FC<{
  title: string;
  message: string;
  onRetry?: () => void;
}> = ({ title, message, onRetry }) => {
  const { t } = useTranslation();
  return (
    <div className="bg-white dark:bg-slate-900 border border-red-200 dark:border-red-900/60 rounded-lg p-6 space-y-3">
      <div className="flex items-center gap-2 text-[#C52828] dark:text-rose-300">
        <AlertTriangle className="w-5 h-5 shrink-0" />
        <h3 className="text-sm font-bold">{title}</h3>
      </div>
      <p className="text-xs font-medium text-slate-700 dark:text-slate-200 break-words">{message}</p>
      {onRetry && (
        <Button variant="outline" size="sm" onClick={onRetry}>
          {t('common.retry')}
        </Button>
      )}
    </div>
  );
};

// 15. LoadingSkeleton
export const LoadingSkeleton: React.FC<{ rows?: number }> = ({ rows = 5 }) => (
  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-3">
    {Array.from({ length: rows }).map((_, i) => (
      <div key={i} className="h-9 bg-slate-100 dark:bg-slate-800 rounded animate-pulse" />
    ))}
  </div>
);
