import React from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileUp,
  FolderOpen,
  Lock,
  Search,
  SlidersHorizontal,
  XCircle
} from 'lucide-react';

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
    secondary: 'bg-slate-100 text-slate-900 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700',
    outline: 'bg-white text-slate-800 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 border border-slate-300 dark:border-slate-700',
    danger: 'bg-[#D64545] text-white hover:bg-red-700 border border-transparent',
    ghost: 'bg-transparent text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 border border-transparent'
  };
  const sizes = {
    sm: 'px-3 py-1.5 text-xs min-h-[34px]',
    md: 'px-4 py-2 text-sm min-h-[40px]',
    lg: 'px-5 py-2.5 text-sm min-h-[44px]'
  };
  return (
    <button
      type={rest.type || 'button'}
      className={`inline-flex items-center justify-center gap-2 font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2196D3] disabled:opacity-50 disabled:cursor-not-allowed ${variants[variant]} ${sizes[size]} ${className}`}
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
        <label htmlFor={inputId} className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
          {label}
        </label>
      )}
      <input
        id={inputId}
        className={`w-full min-h-[40px] px-3 py-2 text-sm rounded-md bg-white dark:bg-slate-900 border ${
          error ? 'border-[#D64545]' : 'border-slate-300 dark:border-slate-700'
        } text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2196D3]/30 focus:border-[#0755AD] ${className}`}
        {...rest}
      />
      {error && <p className="text-xs text-[#D64545]">{error}</p>}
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
        <label htmlFor={selectId} className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
          {label}
        </label>
      )}
      <select
        id={selectId}
        className={`w-full min-h-[40px] px-3 py-2 text-sm rounded-md bg-white dark:bg-slate-900 border ${
          error ? 'border-[#D64545]' : 'border-slate-300 dark:border-slate-700'
        } text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#2196D3]/30 focus:border-[#0755AD] ${className}`}
        {...rest}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      {error && <p className="text-xs text-[#D64545]">{error}</p>}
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
}> = ({ value, onChange, placeholder = 'Search...', className = '' }) => (
  <div className={`relative ${className}`}>
    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
    <input
      type="search"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      aria-label={placeholder}
      className="w-full min-h-[40px] pl-9 pr-3 py-2 text-sm rounded-md bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2196D3]/30 focus:border-[#0755AD]"
    />
  </div>
);

// 6. FilterPanel
export const FilterPanel: React.FC<{
  children: React.ReactNode;
  onReset?: () => void;
  resetLabel?: string;
}> = ({ children, onReset, resetLabel = 'Reset' }) => (
  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 flex flex-wrap items-end gap-4">
    <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400 mr-2 self-center">
      <SlidersHorizontal className="w-4 h-4" />
    </div>
    <div className="flex-1 flex flex-wrap items-end gap-3">{children}</div>
    {onReset && (
      <Button variant="ghost" size="sm" onClick={onReset}>
        {resetLabel}
      </Button>
    )}
  </div>
);

// 7. StatusBadge — Zero-Pill typographic indicator (icon + crisp text label, never rounded-full capsule)
export const StatusBadge: React.FC<{ status: string; label?: string }> = ({ status, label }) => {
  const s = (status || '').toUpperCase();
  let tone = 'text-slate-600 dark:text-slate-300';
  let Icon = Clock;

  if (['ACTIVE', 'APPROVED', 'COMPLETED', 'PAID', 'VALID', 'IMPLEMENTED', 'PASS', 'ONLINE', 'PROCESSED', 'FINAL_APPROVED', 'RELEASED', 'CLOSED'].includes(s)) {
    tone = 'text-[#15966B] dark:text-emerald-400';
    Icon = CheckCircle2;
  } else if (['NEEDS_APPROVAL', 'IN_REVIEW', 'SUBMITTED', 'WARNING', 'ACCOUNT_PENDING', 'EXPIRING_SOON', 'PENDING_REVIEW', 'PROVISIONAL', 'DRAFT', 'DEPARTMENT_REVIEW', 'HR_REVIEW', 'FINANCE_REVIEW', 'SUPERVISOR_REVIEW', 'BUDGET_REVIEW'].includes(s)) {
    tone = 'text-[#B7791F] dark:text-amber-400';
    Icon = AlertTriangle;
  } else if (['REJECTED', 'FAILED', 'DISABLED', 'TERMINATED', 'INVALID', 'LOCKED', 'LOST', 'DAMAGED', 'FAIL', 'BLOCKED', 'EXPIRED'].includes(s)) {
    tone = 'text-[#D64545] dark:text-rose-400';
    Icon = s === 'LOCKED' ? Lock : XCircle;
  } else if (['NOT_STARTED', 'NOT_CONFIGURED', 'ARCHIVED', 'INACTIVE', 'DISCONNECTED'].includes(s)) {
    tone = 'text-slate-500 dark:text-slate-400';
    Icon = AlertCircle;
  }

  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap ${tone}`}>
      <Icon className="w-3.5 h-3.5 shrink-0" />
      <span>{label || status}</span>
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
    label: 'text-slate-600 dark:text-slate-300',
    value: 'text-[#0B2447] dark:text-sky-300',
    iconBox: 'bg-[#0755AD]/10 text-[#0755AD] dark:bg-sky-900/50 dark:text-sky-300'
  },
  primary: {
    surface:
      'bg-gradient-to-br from-blue-50 via-white to-sky-50/70 dark:from-blue-950/45 dark:via-slate-900 dark:to-slate-900 border-blue-200 dark:border-blue-800/70 border-t-2 border-t-[#0755AD] dark:border-t-blue-400',
    label: 'text-blue-900/75 dark:text-blue-200/80',
    value: 'text-[#0755AD] dark:text-blue-300',
    iconBox: 'bg-[#0755AD]/15 text-[#0755AD] dark:bg-blue-900/60 dark:text-blue-300'
  },
  info: {
    surface:
      'bg-gradient-to-br from-sky-50 via-white to-cyan-50/60 dark:from-sky-950/45 dark:via-slate-900 dark:to-slate-900 border-sky-200 dark:border-sky-800/70 border-t-2 border-t-[#0284C7] dark:border-t-sky-400',
    label: 'text-sky-900/75 dark:text-sky-200/80',
    value: 'text-[#0369A1] dark:text-sky-300',
    iconBox: 'bg-sky-500/15 text-[#0284C7] dark:bg-sky-900/60 dark:text-sky-300'
  },
  success: {
    surface:
      'bg-gradient-to-br from-emerald-50 via-white to-teal-50/50 dark:from-emerald-950/45 dark:via-slate-900 dark:to-slate-900 border-emerald-200 dark:border-emerald-800/70 border-t-2 border-t-[#15966B] dark:border-t-emerald-400',
    label: 'text-emerald-900/75 dark:text-emerald-200/80',
    value: 'text-[#15966B] dark:text-emerald-300',
    iconBox: 'bg-emerald-500/15 text-[#15966B] dark:bg-emerald-900/60 dark:text-emerald-300'
  },
  warning: {
    surface:
      'bg-gradient-to-br from-amber-50 via-white to-orange-50/50 dark:from-amber-950/40 dark:via-slate-900 dark:to-slate-900 border-amber-200 dark:border-amber-800/70 border-t-2 border-t-[#D97706] dark:border-t-amber-400',
    label: 'text-amber-900/80 dark:text-amber-200/80',
    value: 'text-[#B45309] dark:text-amber-300',
    iconBox: 'bg-amber-500/15 text-[#D97706] dark:bg-amber-900/60 dark:text-amber-300'
  },
  danger: {
    surface:
      'bg-gradient-to-br from-rose-50 via-white to-red-50/50 dark:from-rose-950/40 dark:via-slate-900 dark:to-slate-900 border-rose-200 dark:border-rose-800/70 border-t-2 border-t-[#D64545] dark:border-t-rose-400',
    label: 'text-rose-900/80 dark:text-rose-200/80',
    value: 'text-[#D64545] dark:text-rose-300',
    iconBox: 'bg-rose-500/15 text-[#D64545] dark:bg-rose-900/60 dark:text-rose-300'
  },
  indigo: {
    surface:
      'bg-gradient-to-br from-indigo-50 via-white to-violet-50/50 dark:from-indigo-950/45 dark:via-slate-900 dark:to-slate-900 border-indigo-200 dark:border-indigo-800/70 border-t-2 border-t-[#4338CA] dark:border-t-indigo-400',
    label: 'text-indigo-900/75 dark:text-indigo-200/80',
    value: 'text-[#4338CA] dark:text-indigo-300',
    iconBox: 'bg-indigo-500/15 text-[#4338CA] dark:bg-indigo-900/60 dark:text-indigo-300'
  },
  teal: {
    surface:
      'bg-gradient-to-br from-teal-50 via-white to-cyan-50/50 dark:from-teal-950/45 dark:via-slate-900 dark:to-slate-900 border-teal-200 dark:border-teal-800/70 border-t-2 border-t-[#0F766E] dark:border-t-teal-400',
    label: 'text-teal-900/75 dark:text-teal-200/80',
    value: 'text-[#0F766E] dark:text-teal-300',
    iconBox: 'bg-teal-500/15 text-[#0F766E] dark:bg-teal-900/60 dark:text-teal-300'
  }
};

// 8. KpiCard (single-elevation colorized institutional card, tabular figures, no thick left borders)
export const KpiCard: React.FC<{
  title: string;
  value: string | number;
  subtitle?: string;
  tone?: KpiTone;
  icon?: React.ReactNode;
}> = ({ title, value, subtitle, tone = 'default', icon }) => {
  const styles = KPI_TONE_STYLES[tone] || KPI_TONE_STYLES.default;

  return (
    <div className={`border rounded-lg p-4 space-y-1.5 transition-colors ${styles.surface}`}>
      <div className="flex items-center justify-between gap-2">
        <div className={`text-xs font-semibold truncate ${styles.label}`}>{title}</div>
        {icon && (
          <div className={`w-7 h-7 rounded-md flex items-center justify-center shrink-0 ${styles.iconBox}`}>
            {icon}
          </div>
        )}
      </div>
      <div className={`text-2xl font-bold font-mono-tabular ${styles.value}`}>{value}</div>
      {subtitle && <div className="text-xs text-slate-600/90 dark:text-slate-400 truncate">{subtitle}</div>}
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
  <div className={`rounded-lg border px-5 py-4 flex flex-wrap items-center justify-between gap-4 ${BANNER_TONES[tone]}`}>
    <div className="flex items-center gap-3.5 min-w-0">
      {icon && (
        <div className="w-10 h-10 rounded-lg bg-white/15 border border-white/20 flex items-center justify-center shrink-0 text-white">
          {icon}
        </div>
      )}
      <div className="min-w-0">
        <h2 className="text-lg sm:text-xl font-bold text-white leading-tight truncate">{title}</h2>
        {subtitle && <p className="text-xs text-white/85 mt-0.5 truncate">{subtitle}</p>}
      </div>
    </div>
    {rightContent && <div className="flex flex-wrap items-center gap-2 shrink-0">{rightContent}</div>}
  </div>
);

export type ChartAccent = 'blue' | 'emerald' | 'amber' | 'indigo' | 'teal' | 'rose';

const CHART_ACCENTS: Record<ChartAccent, string> = {
  blue: 'border-t-2 border-t-[#0755AD] dark:border-t-[#2196D3]',
  emerald: 'border-t-2 border-t-[#15966B] dark:border-t-emerald-400',
  amber: 'border-t-2 border-t-[#E6A126] dark:border-t-amber-400',
  indigo: 'border-t-2 border-t-[#4F46E5] dark:border-t-indigo-400',
  teal: 'border-t-2 border-t-[#0F766E] dark:border-t-teal-400',
  rose: 'border-t-2 border-t-[#D64545] dark:border-t-rose-400'
};

// 9. ChartCard
export const ChartCard: React.FC<{
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  accent?: ChartAccent;
  children: React.ReactNode;
}> = ({ title, subtitle, action, accent = 'blue', children }) => (
  <div className={`bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 ${CHART_ACCENTS[accent]} rounded-lg p-5 space-y-4`}>
    <div className="flex items-start justify-between gap-4">
      <div>
        <h3 className="text-sm font-semibold text-[#0B2447] dark:text-slate-100">{title}</h3>
        {subtitle && <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>}
      </div>
      {action}
    </div>
    <div className="w-full min-h-[240px]">{children}</div>
  </div>
);

// 10. Tabs
export const Tabs: React.FC<{
  items: Array<{ id: string; label: string; disabled?: boolean }>;
  activeId: string;
  onChange: (id: string) => void;
}> = ({ items, activeId, onChange }) => (
  <div className="flex items-center gap-1 overflow-x-auto border-b border-slate-200 dark:border-slate-800 pb-px">
    {items.map((tab) => {
      const isActive = tab.id === activeId;
      return (
        <button
          key={tab.id}
          type="button"
          disabled={tab.disabled}
          onClick={() => onChange(tab.id)}
          className={`px-3.5 py-2.5 text-xs font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors ${
            isActive
              ? 'border-[#0755AD] text-[#0755AD] dark:border-[#2196D3] dark:text-[#2196D3]'
              : 'border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
          } disabled:opacity-40 disabled:cursor-not-allowed`}
        >
          {tab.label}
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
    <div className="border border-dashed border-slate-300 dark:border-slate-700 rounded-lg p-6 text-center bg-slate-50/70 dark:bg-slate-900/50 space-y-2">
      <FileUp className="w-7 h-7 text-[#0755AD] mx-auto" />
      <div className="text-sm font-medium text-slate-800 dark:text-slate-200">{label}</div>
      {helperText && <div className="text-xs text-slate-500 dark:text-slate-400">{helperText}</div>}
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
  <ol className="space-y-3 border-l border-slate-200 dark:border-slate-700 pl-4 ml-2">
    {steps.map((step, idx) => (
      <li key={`${step.label}-${idx}`} className="space-y-0.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">{step.label}</span>
          <span aria-hidden="true" className="text-slate-400">·</span>
          <StatusBadge status={step.status} />
        </div>
        {(step.actor || step.timestamp) && (
          <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
            {step.actor || '—'} {step.timestamp ? `· ${step.timestamp}` : ''}
          </div>
        )}
        {step.note && <div className="text-xs text-slate-600 dark:text-slate-300">{step.note}</div>}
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
    <FolderOpen className="w-8 h-8 text-slate-400 mx-auto" />
    <div className="text-sm font-semibold text-slate-800 dark:text-slate-200">{title}</div>
    {description && <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">{description}</p>}
    {action && <div className="pt-1">{action}</div>}
  </div>
);

// 14. ErrorState
export const ErrorState: React.FC<{
  title: string;
  message: string;
  onRetry?: () => void;
}> = ({ title, message, onRetry }) => (
  <div className="bg-white dark:bg-slate-900 border border-red-200 dark:border-red-900/60 rounded-lg p-6 space-y-3">
    <div className="flex items-center gap-2 text-[#D64545]">
      <AlertTriangle className="w-5 h-5 shrink-0" />
      <h3 className="text-sm font-semibold">{title}</h3>
    </div>
    <p className="text-xs text-slate-600 dark:text-slate-300 break-words">{message}</p>
    {onRetry && (
      <Button variant="outline" size="sm" onClick={onRetry}>
        Retry
      </Button>
    )}
  </div>
);

// 15. LoadingSkeleton
export const LoadingSkeleton: React.FC<{ rows?: number }> = ({ rows = 5 }) => (
  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-3">
    {Array.from({ length: rows }).map((_, i) => (
      <div key={i} className="h-9 bg-slate-100 dark:bg-slate-800 rounded animate-pulse" />
    ))}
  </div>
);
