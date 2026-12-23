import React from 'react';
import { useTranslation } from 'react-i18next';
import { CheckSquare, Loader2, RefreshCw, X } from 'lucide-react';
import { Button } from './EnterpriseUI';
import { normalizeBulkStatusOptions, type BulkStatusOption } from '../../utils/bulkStatusUpdate';

export interface BulkStatusActionBarProps {
  selectedCount: number;
  totalSelectableCount: number;
  allFilteredSelected: boolean;
  statusOptions: ReadonlyArray<BulkStatusOption>;
  targetStatus: string;
  onTargetStatusChange: (nextStatus: string) => void;
  onApply: () => void;
  onSelectAllFiltered: () => void;
  onClearSelection: () => void;
  applying?: boolean;
  actionLabel?: string;
  selectPlaceholder?: string;
  eligibleToChangeCount?: number;
}

export const BulkStatusActionBar: React.FC<BulkStatusActionBarProps> = ({
  selectedCount,
  totalSelectableCount,
  allFilteredSelected,
  statusOptions,
  targetStatus,
  onTargetStatusChange,
  onApply,
  onSelectAllFiltered,
  onClearSelection,
  applying = false,
  actionLabel,
  selectPlaceholder,
  eligibleToChangeCount
}) => {
  const { i18n } = useTranslation();
  const isLo = i18n.language === 'lo';

  const normalizedOptions = React.useMemo(
    () => normalizeBulkStatusOptions(statusOptions),
    [statusOptions]
  );

  React.useEffect(() => {
    if (selectedCount <= 0 || applying) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClearSelection();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedCount, applying, onClearSelection]);

  if (selectedCount <= 0) return null;

  const canApply = Boolean(targetStatus) && !applying && selectedCount > 0;
  const resolvedPlaceholder =
    selectPlaceholder || (isLo ? 'ເລືອກສະຖານະປາຍທາງ...' : 'Select new status...');
  const resolvedApplyLabel =
    actionLabel ||
    (isLo
      ? `ອັບເດດ (${selectedCount})`
      : `Update (${selectedCount})`);

  const showAlreadyMatchedHint =
    Boolean(targetStatus) &&
    typeof eligibleToChangeCount === 'number' &&
    eligibleToChangeCount === 0;

  return (
    <div
      role="region"
      aria-label={isLo ? 'ແຖບດຳເນີນການອັບເດດຫຼາຍລາຍການ' : 'Bulk status update action bar'}
      className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-lg border border-[#93C5FD] dark:border-sky-800 bg-[#EFF6FF] dark:bg-sky-950/40 text-slate-900 dark:text-slate-100 transition-opacity duration-150"
    >
      {/* Left: Selection summary + select-all / clear controls */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 min-w-0">
        <div className="inline-flex items-center gap-2 text-sm font-semibold text-[#0755AD] dark:text-sky-300 whitespace-nowrap">
          <CheckSquare className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span className="font-mono-tabular tabular-nums">
            {isLo
              ? `ເລືອກແລ້ວ ${selectedCount} ລາຍການ`
              : `${selectedCount} record${selectedCount === 1 ? '' : 's'} selected`}
          </span>
        </div>

        {!allFilteredSelected && totalSelectableCount > selectedCount && (
          <>
            <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
              ·
            </span>
            <button
              type="button"
              disabled={applying}
              onClick={onSelectAllFiltered}
              className="text-xs font-semibold text-[#0755AD] dark:text-sky-400 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0755AD]/40 rounded px-1 py-0.5 whitespace-nowrap disabled:opacity-50"
            >
              {isLo
                ? `ເລືອກທັງໝົດ ${totalSelectableCount} ລາຍການ`
                : `Select all ${totalSelectableCount}`}
            </button>
          </>
        )}

        <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
          ·
        </span>

        <button
          type="button"
          disabled={applying}
          onClick={onClearSelection}
          className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0755AD]/40 rounded px-1 py-0.5 whitespace-nowrap disabled:opacity-50"
        >
          <X className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{isLo ? 'ຍົກເລີກການເລືອກ' : 'Clear'}</span>
        </button>
      </div>

      {/* Right: Target status dropdown + simultaneous update button */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="flex items-center gap-2">
          <label
            htmlFor="bulk-status-target-select"
            className="text-xs font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap"
          >
            {isLo ? 'ປ່ຽນສະຖານະເປັນ:' : 'Change status to:'}
          </label>
          <select
            id="bulk-status-target-select"
            value={targetStatus}
            disabled={applying}
            onChange={(e) => onTargetStatusChange(e.target.value)}
            aria-label={isLo ? 'ເລືອກສະຖານະປາຍທາງ' : 'Target status for selected records'}
            className="min-h-[38px] min-w-[185px] max-w-[260px] px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0755AD]/35 disabled:opacity-60"
          >
            <option value="">{resolvedPlaceholder}</option>
            {normalizedOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <Button
          type="button"
          size="sm"
          variant="primary"
          disabled={!canApply}
          onClick={onApply}
          className="min-h-[38px] whitespace-nowrap shrink-0"
        >
          {applying ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              <span>{isLo ? 'ກຳລັງອັບເດດ...' : 'Updating...'}</span>
            </>
          ) : (
            <>
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="font-mono-tabular tabular-nums">{resolvedApplyLabel}</span>
            </>
          )}
        </Button>

        {showAlreadyMatchedHint && (
          <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap">
            {isLo ? 'ທຸກລາຍການຢູ່ສະຖານະນີ້ແລ້ວ' : 'All selected already match'}
          </span>
        )}
      </div>
    </div>
  );
};
