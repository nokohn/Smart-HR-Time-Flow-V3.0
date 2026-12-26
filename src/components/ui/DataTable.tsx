import React from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowDown, ArrowUp, ArrowUpDown, LayoutList, RotateCcw, Table as TableIcon } from 'lucide-react';
import { Button, EmptyState, LoadingSkeleton } from './EnterpriseUI';
import { MultiSelectStatusFilter } from './MultiSelectStatusFilter';
import { BulkStatusActionBar } from './BulkStatusActionBar';
import {
  buildDynamicStatusOptions,
  detectStatusField,
  extractRecordStatus,
  filterRecordsByStatuses
} from '../../utils/multiSelectStatusFilter';
import {
  computePageSelectionState,
  pruneSelectedKeys,
  togglePageSelection,
  toggleRowSelection,
  type BulkStatusOption
} from '../../utils/bulkStatusUpdate';

export interface ColumnDef<T> {
  key: string;
  header: string;
  align?: 'left' | 'right';
  sortValue?: (row: T) => string | number;
  render: (row: T) => React.ReactNode;
}

export interface DataTableBulkStatusConfig<T> {
  /** Toggle bulk selection & action bar on/off (e.g., based on user RBAC write permission). Defaults to true. */
  enabled?: boolean;
  /** Valid target statuses that can be applied simultaneously to selected records. */
  options: ReadonlyArray<BulkStatusOption>;
  /** Handler invoked with the selected row objects and chosen target status. */
  onApplyStatus: (selectedRows: T[], nextStatus: string) => Promise<void> | void;
  /** Optional predicate to restrict which rows can be selected (e.g., disallow archived or self-created items). */
  isRowSelectable?: (row: T) => boolean;
  /** Optional accessor to inspect each row's current status (used to compute already-matching hints). */
  getRowStatus?: (row: T) => string | undefined | null;
  /** Optional custom CTA button label. */
  actionLabel?: string;
  /** Optional placeholder for the status select dropdown. */
  selectPlaceholder?: string;
  /** Optional tooltip shown on disabled checkboxes. */
  disabledReason?: string;
}

// 16. Pagination
export const Pagination: React.FC<{
  page: number;
  totalPages: number;
  onPageChange: (nextPage: number) => void;
}> = ({ page, totalPages, onPageChange }) => {
  const { t } = useTranslation();
  if (totalPages <= 1) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 pt-3 text-xs font-medium text-slate-700 dark:text-slate-200">
      <span className="font-mono-tabular">
        {t('common.pageOf', { page, total: totalPages })}
      </span>
      <div className="flex items-center gap-2">
        <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onPageChange(page - 1)}>
          {t('common.previous')}
        </Button>
        <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => onPageChange(page + 1)}>
          {t('common.next')}
        </Button>
      </div>
    </div>
  );
};

// 17. DataTable
export function DataTable<T>({
  data,
  columns,
  keyExtractor,
  loading = false,
  emptyTitle,
  emptyDescription,
  pageSize = 15,
  onRowClick,
  statusAccessor,
  statusLabel,
  hideAutoStatusFilter = false,
  bulkStatusAction
}: {
  data: T[];
  columns: Array<ColumnDef<T>>;
  keyExtractor: (row: T) => string;
  loading?: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
  pageSize?: number;
  onRowClick?: (row: T) => void;
  statusAccessor?: (row: T) => string | undefined | null;
  statusLabel?: (status: string) => string;
  hideAutoStatusFilter?: boolean;
  bulkStatusAction?: DataTableBulkStatusConfig<T>;
}) {
  const { t, i18n } = useTranslation();
  const isLo = i18n.language === 'lo';
  const [sortKey, setSortKey] = React.useState<string | null>(null);
  const [sortDir, setSortDir] = React.useState<'asc' | 'desc'>('asc');
  const [page, setPage] = React.useState(1);
  const [selectedStatuses, setSelectedStatuses] = React.useState<string[]>([]);
  const [selectedKeys, setSelectedKeys] = React.useState<string[]>([]);
  const [bulkTargetStatus, setBulkTargetStatus] = React.useState<string>('');
  const [bulkApplying, setBulkApplying] = React.useState(false);
  const [mobileViewMode, setMobileViewMode] = React.useState<'cards' | 'table'>('cards');
  const selectAllCheckboxRef = React.useRef<HTMLInputElement | null>(null);

  const detectedField = React.useMemo(
    () => (hideAutoStatusFilter || statusAccessor ? null : detectStatusField(data)),
    [data, hideAutoStatusFilter, statusAccessor]
  );

  const effectiveStatusAccessor = statusAccessor || detectedField;

  const dynamicStatusOptions = React.useMemo(() => {
    if (hideAutoStatusFilter || !effectiveStatusAccessor) return [];
    return buildDynamicStatusOptions(data, {
      getStatus: typeof effectiveStatusAccessor === 'function' ? effectiveStatusAccessor : undefined,
      statusField: typeof effectiveStatusAccessor === 'string' ? effectiveStatusAccessor : undefined,
      labelForStatus: statusLabel,
      lang: i18n.language,
      selectedValues: selectedStatuses
    });
  }, [data, hideAutoStatusFilter, effectiveStatusAccessor, statusLabel, i18n.language, selectedStatuses]);

  const showAutoStatusToolbar =
    !hideAutoStatusFilter &&
    Boolean(effectiveStatusAccessor) &&
    (dynamicStatusOptions.length >= 2 || selectedStatuses.length > 0);

  const filteredData = React.useMemo(() => {
    if (!showAutoStatusToolbar || selectedStatuses.length === 0) return data;
    return filterRecordsByStatuses(data, selectedStatuses, effectiveStatusAccessor);
  }, [data, showAutoStatusToolbar, selectedStatuses, effectiveStatusAccessor]);

  React.useEffect(() => {
    setPage(1);
  }, [filteredData.length, selectedStatuses.length]);

  const sortedData = React.useMemo(() => {
    if (!sortKey) return filteredData;
    const col = columns.find((c) => c.key === sortKey);
    if (!col || !col.sortValue) return filteredData;
    const copy = [...filteredData];
    copy.sort((a, b) => {
      const av = col.sortValue!(a);
      const bv = col.sortValue!(b);
      if (av < bv) return sortDir === 'asc' ? -1 : 1;
      if (av > bv) return sortDir === 'asc' ? 1 : -1;
      return 0;
    });
    return copy;
  }, [filteredData, columns, sortKey, sortDir]);

  const totalPages = Math.max(1, Math.ceil(sortedData.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedData = sortedData.slice((safePage - 1) * pageSize, safePage * pageSize);

  const bulkEnabled = Boolean(
    bulkStatusAction &&
      bulkStatusAction.enabled !== false &&
      bulkStatusAction.options.length > 0
  );

  const selectableFilteredRows = React.useMemo(() => {
    if (!bulkEnabled) return [];
    const predicate = bulkStatusAction?.isRowSelectable;
    return predicate ? sortedData.filter((row) => predicate(row)) : sortedData;
  }, [bulkEnabled, bulkStatusAction, sortedData]);

  const selectableFilteredKeySet = React.useMemo(
    () => new Set(selectableFilteredRows.map((row) => keyExtractor(row))),
    [selectableFilteredRows, keyExtractor]
  );

  // Prune any selected keys that are no longer visible or selectable
  React.useEffect(() => {
    if (!bulkEnabled) {
      if (selectedKeys.length > 0) setSelectedKeys([]);
      return;
    }
    setSelectedKeys((prev) => pruneSelectedKeys(prev, selectableFilteredKeySet));
  }, [bulkEnabled, selectableFilteredKeySet, selectedKeys.length]);

  const selectedKeySet = React.useMemo(() => new Set(selectedKeys), [selectedKeys]);

  const selectablePageKeys = React.useMemo(() => {
    if (!bulkEnabled) return [];
    const predicate = bulkStatusAction?.isRowSelectable;
    return pagedData
      .filter((row) => (predicate ? predicate(row) : true))
      .map((row) => keyExtractor(row));
  }, [bulkEnabled, bulkStatusAction, pagedData, keyExtractor]);

  const pageSelectionState = React.useMemo(
    () => computePageSelectionState(selectablePageKeys, selectedKeySet),
    [selectablePageKeys, selectedKeySet]
  );

  React.useEffect(() => {
    if (selectAllCheckboxRef.current) {
      selectAllCheckboxRef.current.indeterminate = pageSelectionState.somePageSelected;
    }
  }, [pageSelectionState.somePageSelected]);

  const selectedRows = React.useMemo(() => {
    if (!bulkEnabled || selectedKeys.length === 0) return [];
    return selectableFilteredRows.filter((row) => selectedKeySet.has(keyExtractor(row)));
  }, [bulkEnabled, selectedKeys.length, selectableFilteredRows, selectedKeySet, keyExtractor]);

  const eligibleToChangeCount = React.useMemo(() => {
    if (!bulkTargetStatus || selectedRows.length === 0) return undefined;
    const statusGetter = bulkStatusAction?.getRowStatus || effectiveStatusAccessor;
    if (!statusGetter) return undefined;
    const targetUpper = bulkTargetStatus.trim().toUpperCase();
    let count = 0;
    for (const row of selectedRows) {
      const current = extractRecordStatus(row, statusGetter);
      if (!current || current.toUpperCase() !== targetUpper) {
        count += 1;
      }
    }
    return count;
  }, [bulkTargetStatus, selectedRows, bulkStatusAction, effectiveStatusAccessor]);

  const handleBulkApply = React.useCallback(async () => {
    if (!bulkStatusAction || !bulkTargetStatus || selectedRows.length === 0 || bulkApplying) return;
    setBulkApplying(true);
    try {
      await bulkStatusAction.onApplyStatus(selectedRows, bulkTargetStatus);
      setSelectedKeys([]);
      setBulkTargetStatus('');
    } finally {
      setBulkApplying(false);
    }
  }, [bulkStatusAction, bulkTargetStatus, selectedRows, bulkApplying]);

  const handleSelectAllFiltered = React.useCallback(() => {
    setSelectedKeys(selectableFilteredRows.map((row) => keyExtractor(row)));
  }, [selectableFilteredRows, keyExtractor]);

  const handleClearSelection = React.useCallback(() => {
    setSelectedKeys([]);
    setBulkTargetStatus('');
  }, []);

  if (loading) return <LoadingSkeleton rows={5} />;
  if (data.length === 0) return <EmptyState title={emptyTitle || t('common.noData')} description={emptyDescription} />;

  return (
    <div className="space-y-2.5">
      {showAutoStatusToolbar && (
        <div className="flex flex-wrap items-center justify-between gap-2.5 px-3 sm:px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/70">
          <div className="flex flex-wrap items-center gap-2.5">
            <MultiSelectStatusFilter
              size="sm"
              options={dynamicStatusOptions}
              selectedValues={selectedStatuses}
              onChange={setSelectedStatuses}
              allLabel={isLo ? 'ທຸກສະຖານະ' : 'All Statuses'}
            />
            {selectedStatuses.length > 0 && (
              <button
                type="button"
                onClick={() => setSelectedStatuses([])}
                className="inline-flex items-center gap-1 min-h-[36px] text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-[#0755AD] dark:hover:text-sky-400 transition-colors whitespace-nowrap cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{isLo ? 'ລ້າງຕົວກອງ' : 'Reset'}</span>
              </button>
            )}
          </div>
          <div className="text-xs font-mono-tabular tabular-nums text-slate-600 dark:text-slate-400">
            {isLo
              ? `ສະແດງ ${filteredData.length} / ${data.length} ລາຍການ`
              : `Showing ${filteredData.length} of ${data.length} records`}
          </div>
        </div>
      )}

      {bulkEnabled && bulkStatusAction && selectedRows.length > 0 && (
        <BulkStatusActionBar
          selectedCount={selectedRows.length}
          totalSelectableCount={selectableFilteredRows.length}
          allFilteredSelected={selectedRows.length >= selectableFilteredRows.length}
          statusOptions={bulkStatusAction.options}
          targetStatus={bulkTargetStatus}
          onTargetStatusChange={setBulkTargetStatus}
          onApply={() => void handleBulkApply()}
          onSelectAllFiltered={handleSelectAllFiltered}
          onClearSelection={handleClearSelection}
          applying={bulkApplying}
          actionLabel={bulkStatusAction.actionLabel}
          selectPlaceholder={bulkStatusAction.selectPlaceholder}
          eligibleToChangeCount={eligibleToChangeCount}
        />
      )}

      {filteredData.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg py-10 px-4 text-center space-y-3">
          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {isLo ? 'ບໍ່ພົບລາຍການທີ່ຕົງກັບສະຖານະທີ່ເລືອກ' : 'No records match the selected statuses'}
          </p>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            {isLo
              ? 'ລອງເລືອກສະຖານະອື່ນເພີ່ມເຕີມ ຫຼື ລ້າງຕົວກອງສະຖານະເພື່ອສະແດງຂໍ້ມູນທັງໝົດ.'
              : 'Select additional statuses or clear the status filter to view all records.'}
          </p>
          <div>
            <Button size="sm" variant="outline" onClick={() => setSelectedStatuses([])}>
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{isLo ? 'ລ້າງຕົວກອງສະຖານະ' : 'Clear Status Filter'}</span>
            </Button>
          </div>
        </div>
      ) : (
        <>
          {/* Smartphone-only Card / Table View Toggle */}
          <div className="sm:hidden flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
            <span className="font-mono-tabular">
              {isLo ? `${sortedData.length} ລາຍການ` : `${sortedData.length} records`}
            </span>
            <div className="inline-flex items-center p-0.5 rounded-md bg-slate-200/70 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
              <button
                type="button"
                onClick={() => setMobileViewMode('cards')}
                className={`min-h-[34px] px-2.5 inline-flex items-center gap-1 rounded text-[11px] font-semibold transition-colors cursor-pointer ${
                  mobileViewMode === 'cards'
                    ? 'bg-white dark:bg-slate-900 text-[#0755AD] dark:text-sky-300 shadow-xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <LayoutList className="w-3.5 h-3.5" />
                <span>{isLo ? 'ແບບກາດ' : 'Cards'}</span>
              </button>
              <button
                type="button"
                onClick={() => setMobileViewMode('table')}
                className={`min-h-[34px] px-2.5 inline-flex items-center gap-1 rounded text-[11px] font-semibold transition-colors cursor-pointer ${
                  mobileViewMode === 'table'
                    ? 'bg-white dark:bg-slate-900 text-[#0755AD] dark:text-sky-300 shadow-xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <TableIcon className="w-3.5 h-3.5" />
                <span>{isLo ? 'ຕາຕະລາງ' : 'Table'}</span>
              </button>
            </div>
          </div>

          {/* Smartphone Ergonomic Card Stack View (< 640px) */}
          {mobileViewMode === 'cards' && (
            <div className="sm:hidden space-y-2.5">
              {bulkEnabled && selectablePageKeys.length > 0 && (
                <label className="flex items-center gap-2.5 px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pageSelectionState.allPageSelected}
                    disabled={bulkApplying}
                    onChange={() =>
                      setSelectedKeys((prev) => togglePageSelection(prev, selectablePageKeys))
                    }
                    className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 accent-[#0755AD]"
                  />
                  <span>{isLo ? 'ເລືອກທຸກລາຍການໃນໜ້ານີ້' : 'Select all on this page'}</span>
                </label>
              )}

              {pagedData.map((row) => {
                const rowKey = keyExtractor(row);
                const isSelectable = bulkEnabled
                  ? bulkStatusAction?.isRowSelectable
                    ? bulkStatusAction.isRowSelectable(row)
                    : true
                  : false;
                const isSelected = bulkEnabled && selectedKeySet.has(rowKey);
                const [firstCol, ...restCols] = columns;

                return (
                  <div
                    key={rowKey}
                    onClick={onRowClick ? () => onRowClick(row) : undefined}
                    className={`rounded-xl border p-3.5 space-y-2.5 transition-colors ${
                      isSelected
                        ? 'bg-sky-50/80 dark:bg-sky-950/35 border-[#0755AD]/50 dark:border-sky-500/50'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                    } ${onRowClick ? 'cursor-pointer active:bg-slate-50 dark:active:bg-slate-800/70' : ''}`}
                  >
                    {firstCol && (
                      <div className="flex items-start justify-between gap-2.5 pb-2 border-b border-slate-100 dark:border-slate-800">
                        <div className="flex items-start gap-2.5 min-w-0 flex-1">
                          {bulkEnabled && (
                            <div
                              className="pt-0.5 shrink-0"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <input
                                type="checkbox"
                                checked={isSelected}
                                disabled={!isSelectable || bulkApplying}
                                onChange={() =>
                                  setSelectedKeys((prev) => toggleRowSelection(prev, rowKey))
                                }
                                aria-label={isLo ? `ເລືອກລາຍການ ${rowKey}` : `Select record ${rowKey}`}
                                className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 accent-[#0755AD]"
                              />
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                              {firstCol.header}
                            </div>
                            <div className="text-sm font-semibold text-slate-950 dark:text-white break-words">
                              {firstCol.render(row)}
                            </div>
                          </div>
                        </div>
                      </div>
                    )}

                    <div className="space-y-2">
                      {restCols.map((col) => (
                        <div
                          key={col.key}
                          className="flex items-start justify-between gap-3 text-xs"
                        >
                          <span className="font-semibold text-slate-500 dark:text-slate-400 shrink-0 max-w-[42%]">
                            {col.header}
                          </span>
                          <div
                            className={`text-right min-w-0 flex-1 flex justify-end flex-wrap gap-1 text-slate-900 dark:text-slate-100 ${
                              col.align === 'right' ? 'font-mono-tabular' : ''
                            }`}
                          >
                            {col.render(row)}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Tablet / Notebook / Desktop PC Table (and optional Smartphone table mode) */}
          <div
            className={`${
              mobileViewMode === 'cards' ? 'hidden sm:block' : 'block'
            } bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-x-auto touch-scroll-x`}
          >
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-700 bg-slate-100/90 dark:bg-slate-800/90">
                  {bulkEnabled && (
                    <th className="w-11 px-3 py-3 text-center">
                      <input
                        ref={selectAllCheckboxRef}
                        type="checkbox"
                        checked={pageSelectionState.allPageSelected}
                        disabled={pageSelectionState.selectableKeys.length === 0 || bulkApplying}
                        onChange={() =>
                          setSelectedKeys((prev) => togglePageSelection(prev, selectablePageKeys))
                        }
                        aria-label={
                          isLo
                            ? 'ເລືອກທຸກລາຍການໃນໜ້ານີ້'
                            : 'Select all records on this page'
                        }
                        className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-[#0755AD] focus:ring-2 focus:ring-[#0755AD]/35 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed accent-[#0755AD]"
                      />
                    </th>
                  )}
                  {columns.map((col) => {
                    const isSorted = sortKey === col.key;
                    return (
                      <th
                        key={col.key}
                        className={`px-3 lg:px-4 py-2.5 lg:py-3 text-xs font-bold text-slate-800 dark:text-slate-100 whitespace-nowrap ${
                          col.align === 'right' ? 'text-right' : 'text-left'
                        }`}
                      >
                        {col.sortValue ? (
                          <button
                            type="button"
                            onClick={() => {
                              if (sortKey === col.key) {
                                setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
                              } else {
                                setSortKey(col.key);
                                setSortDir('asc');
                              }
                            }}
                            className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                          >
                            <span>{col.header}</span>
                            {isSorted ? (
                              sortDir === 'asc' ? (
                                <ArrowUp className="w-3 h-3" />
                              ) : (
                                <ArrowDown className="w-3 h-3" />
                              )
                            ) : (
                              <ArrowUpDown className="w-3 h-3 opacity-40" />
                            )}
                          </button>
                        ) : (
                          col.header
                        )}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {pagedData.map((row) => {
                  const rowKey = keyExtractor(row);
                  const isSelectable = bulkEnabled
                    ? bulkStatusAction?.isRowSelectable
                      ? bulkStatusAction.isRowSelectable(row)
                      : true
                    : false;
                  const isSelected = bulkEnabled && selectedKeySet.has(rowKey);

                  return (
                    <tr
                      key={rowKey}
                      onClick={onRowClick ? () => onRowClick(row) : undefined}
                      className={`h-[42px] transition-colors ${
                        isSelected
                          ? 'bg-sky-50/80 dark:bg-sky-950/35 hover:bg-sky-50 dark:hover:bg-sky-950/45'
                          : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/40'
                      } ${onRowClick ? 'cursor-pointer' : ''}`}
                    >
                      {bulkEnabled && (
                        <td
                          className="w-11 px-3 py-2 text-center"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <input
                            type="checkbox"
                            checked={isSelected}
                            disabled={!isSelectable || bulkApplying}
                            title={!isSelectable ? bulkStatusAction?.disabledReason : undefined}
                            onChange={() =>
                              setSelectedKeys((prev) => toggleRowSelection(prev, rowKey))
                            }
                            aria-label={
                              isLo
                                ? `ເລືອກລາຍການ ${rowKey}`
                                : `Select record ${rowKey}`
                            }
                            className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-[#0755AD] focus:ring-2 focus:ring-[#0755AD]/35 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed accent-[#0755AD]"
                          />
                        </td>
                      )}
                      {columns.map((col) => (
                        <td
                          key={col.key}
                          className={`px-3 lg:px-4 py-2 lg:py-2.5 text-sm text-slate-900 dark:text-slate-100 ${
                            col.align === 'right' ? 'text-right font-mono-tabular' : 'text-left'
                          }`}
                        >
                          {col.render(row)}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pagination page={safePage} totalPages={totalPages} onPageChange={setPage} />
        </>
      )}
    </div>
  );
}


