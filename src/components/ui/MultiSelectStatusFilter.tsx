import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Filter,
  Search,
  X,
  XCircle
} from 'lucide-react';
import {
  type StatusFilterOption,
  type StatusSemanticTone,
  toggleStatusSelection
} from '../../utils/multiSelectStatusFilter';

export interface MultiSelectStatusFilterProps {
  label?: string;
  options: ReadonlyArray<StatusFilterOption>;
  selectedValues: ReadonlyArray<string>;
  onChange: (nextValues: string[]) => void;
  allLabel?: string;
  placeholder?: string;
  align?: 'left' | 'right';
  size?: 'sm' | 'md';
  className?: string;
  disabled?: boolean;
}

const TONE_ICON_STYLES: Record<StatusSemanticTone, { icon: React.FC<{ className?: string }>; cls: string }> = {
  success: { icon: CheckCircle2, cls: 'text-[#0D7A56] dark:text-emerald-400' },
  warning: { icon: AlertTriangle, cls: 'text-[#9A5B06] dark:text-amber-400' },
  danger: { icon: XCircle, cls: 'text-[#C52828] dark:text-rose-400' },
  neutral: { icon: AlertCircle, cls: 'text-slate-500 dark:text-slate-400' },
  info: { icon: Clock, cls: 'text-[#0755AD] dark:text-sky-400' }
};

export const MultiSelectStatusFilter: React.FC<MultiSelectStatusFilterProps> = ({
  label,
  options,
  selectedValues,
  onChange,
  allLabel,
  placeholder,
  align = 'left',
  size = 'md',
  className = '',
  disabled = false
}) => {
  const { i18n } = useTranslation();
  const isLo = i18n.language === 'lo';

  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState('');
  const containerRef = React.useRef<HTMLDivElement>(null);
  const searchInputRef = React.useRef<HTMLInputElement>(null);
  const listboxId = React.useId();

  React.useEffect(() => {
    if (!open) {
      setQuery('');
      return;
    }

    const handlePointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);

    if (options.length > 5) {
      window.setTimeout(() => searchInputRef.current?.focus(), 0);
    }

    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, options.length]);

  const selectedSet = React.useMemo(() => new Set(selectedValues), [selectedValues]);
  const totalCount = React.useMemo(
    () => options.reduce((sum, item) => sum + item.count, 0),
    [options]
  );

  const visibleOptions = React.useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) return options;
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(trimmed) || opt.value.toLowerCase().includes(trimmed)
    );
  }, [options, query]);

  const resolvedAllLabel = allLabel || (isLo ? 'ທຸກສະຖານະ' : 'All Statuses');
  const activeCount = selectedValues.length;

  const summaryText = React.useMemo(() => {
    if (activeCount === 0) {
      return placeholder || resolvedAllLabel;
    }
    if (activeCount === 1) {
      const matched = options.find((opt) => opt.value === selectedValues[0]);
      return matched ? matched.label : selectedValues[0];
    }
    if (activeCount === 2) {
      const labels = selectedValues.map(
        (v) => options.find((opt) => opt.value === v)?.label || v
      );
      return `${labels[0]}, ${labels[1]}`;
    }
    return isLo ? `ເລືອກ ${activeCount} ສະຖານະ` : `${activeCount} statuses selected`;
  }, [activeCount, options, selectedValues, placeholder, resolvedAllLabel, isLo]);

  const triggerHeight = size === 'sm' ? 'min-h-[36px] py-1.5 text-xs' : 'min-h-[40px] py-2 text-sm';

  const handleToggleOption = (value: string) => {
    onChange(toggleStatusSelection(selectedValues, value));
  };

  const handleSelectAll = () => {
    const allValues = visibleOptions.map((opt) => opt.value);
    const merged = Array.from(new Set([...selectedValues, ...allValues]));
    onChange(merged);
  };

  const handleClear = () => {
    onChange([]);
  };

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      {label && (
        <span className="block text-xs font-semibold text-slate-800 dark:text-slate-100 mb-1.5">
          {label}
        </span>
      )}

      <div className="flex items-stretch">
        <button
          type="button"
          disabled={disabled}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={listboxId}
          onClick={() => setOpen((prev) => !prev)}
          className={`flex-1 inline-flex items-center justify-between gap-2 px-3 ${triggerHeight} bg-white dark:bg-slate-900 border transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2196D3] disabled:opacity-50 disabled:cursor-not-allowed ${
            activeCount > 0 ? 'rounded-l-md border-r-0' : 'rounded-md'
          } ${
            open || activeCount > 0
              ? 'border-[#0755AD] dark:border-sky-400 text-[#0B2447] dark:text-white ring-1 ring-[#0755AD]/15 dark:ring-sky-400/20'
              : 'border-slate-300 dark:border-slate-600 text-slate-900 dark:text-slate-100 hover:border-slate-400 dark:hover:border-slate-500'
          }`}
        >
          <span className="inline-flex items-center gap-2 min-w-0">
            <Filter
              className={`w-3.5 h-3.5 shrink-0 ${
                activeCount > 0
                  ? 'text-[#0755AD] dark:text-sky-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
              aria-hidden="true"
            />
            <span className="truncate font-medium max-w-[190px]">{summaryText}</span>
            {activeCount > 0 ? (
              <span className="font-mono-tabular tabular-nums text-[11px] font-bold text-[#0755AD] dark:text-sky-300 shrink-0">
                ({activeCount})
              </span>
            ) : (
              totalCount > 0 && (
                <span className="font-mono-tabular tabular-nums text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                  ({totalCount})
                </span>
              )
            )}
          </span>
          <ChevronDown
            className={`w-4 h-4 shrink-0 text-slate-500 dark:text-slate-400 transition-transform duration-150 ${
              open ? 'rotate-180' : ''
            }`}
            aria-hidden="true"
          />
        </button>

        {activeCount > 0 && (
          <button
            type="button"
            disabled={disabled}
            onClick={handleClear}
            title={isLo ? 'ລ້າງຕົວກອງສະຖານະ' : 'Clear status filter'}
            aria-label={isLo ? 'ລ້າງຕົວກອງສະຖານະ' : 'Clear status filter'}
            className={`inline-flex items-center justify-center px-2.5 ${triggerHeight} rounded-r-md bg-blue-50/70 dark:bg-sky-950/50 border border-[#0755AD] dark:border-sky-400 text-[#0755AD] dark:text-sky-300 hover:bg-blue-100 dark:hover:bg-sky-900/60 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2196D3]`}
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      {open && (
        <div
          id={listboxId}
          role="listbox"
          aria-multiselectable="true"
          aria-label={label || resolvedAllLabel}
          className={`absolute z-40 mt-1.5 w-72 max-w-[calc(100vw-2rem)] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg overflow-hidden ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          {options.length > 5 && (
            <div className="p-2 border-b border-slate-100 dark:border-slate-800">
              <div className="relative">
                <Search
                  className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={isLo ? 'ຄົ້ນຫາສະຖານະ...' : 'Filter statuses...'}
                  className="w-full pl-8 pr-2.5 py-1.5 text-xs rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-[#0755AD] dark:focus:border-sky-400"
                />
              </div>
            </div>
          )}

          <div className="px-3 py-2 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 bg-slate-50/70 dark:bg-slate-950/60 text-xs">
            <button
              type="button"
              onClick={handleSelectAll}
              disabled={visibleOptions.length === 0}
              className="font-semibold text-[#0755AD] dark:text-sky-400 hover:underline disabled:opacity-40 whitespace-nowrap"
            >
              {isLo ? 'ເລືອກທັງໝົດ' : 'Select all'}
            </button>
            <button
              type="button"
              onClick={handleClear}
              disabled={activeCount === 0}
              className="font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:underline disabled:opacity-40 whitespace-nowrap"
            >
              {isLo ? 'ລ້າງທັງໝົດ' : 'Clear all'}
            </button>
          </div>

          <div className="max-h-64 overflow-y-auto divide-y divide-slate-100/70 dark:divide-slate-800/70">
            {visibleOptions.length === 0 ? (
              <div className="px-3 py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                {isLo ? 'ບໍ່ພົບສະຖານະທີ່ກົງກັນ' : 'No matching statuses'}
              </div>
            ) : (
              visibleOptions.map((opt) => {
                const checked = selectedSet.has(opt.value);
                const toneConfig = TONE_ICON_STYLES[opt.tone];
                const ToneIcon = toneConfig.icon;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="option"
                    aria-selected={checked}
                    onClick={() => handleToggleOption(opt.value)}
                    className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 text-left text-xs transition-colors ${
                      checked
                        ? 'bg-blue-50/70 dark:bg-sky-950/40 text-slate-950 dark:text-white'
                        : 'text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 transition-colors ${
                          checked
                            ? 'bg-[#0755AD] border-[#0755AD] dark:bg-sky-500 dark:border-sky-500 text-white'
                            : 'bg-white dark:bg-slate-950 border-slate-300 dark:border-slate-600'
                        }`}
                        aria-hidden="true"
                      >
                        {checked && <Check className="w-3 h-3 stroke-[2.75]" />}
                      </span>
                      <ToneIcon className={`w-3.5 h-3.5 shrink-0 ${toneConfig.cls}`} aria-hidden="true" />
                      <span className="truncate font-medium">{opt.label}</span>
                    </span>
                    <span className="font-mono-tabular tabular-nums text-[11px] font-semibold text-slate-500 dark:text-slate-400 shrink-0">
                      {opt.count}
                    </span>
                  </button>
                );
              })
            )}
          </div>

          <div className="px-3 py-2 border-t border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60 flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-400 font-mono-tabular tabular-nums">
            <span>
              {activeCount === 0
                ? isLo
                  ? `ສະແດງທັງໝົດ ${options.length} ສະຖານະ`
                  : `Showing all ${options.length} statuses`
                : isLo
                ? `ເລືອກ ${activeCount} / ${options.length} ສະຖານະ`
                : `${activeCount} of ${options.length} selected`}
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="font-sans font-semibold text-[#0755AD] dark:text-sky-400 hover:underline"
            >
              {isLo ? 'ສຳເລັດ' : 'Done'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
