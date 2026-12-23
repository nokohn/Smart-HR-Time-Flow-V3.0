import { resolveStatusSemanticTone, type StatusSemanticTone } from './multiSelectStatusFilter';

export interface BulkStatusOption {
  value: string;
  label: string;
  tone?: StatusSemanticTone;
}

export interface BulkStatusFailure {
  id: string;
  error: string;
}

export interface BulkStatusExecutionResult {
  targetStatus: string;
  updatedIds: string[];
  skippedIds: string[];
  failedItems: BulkStatusFailure[];
}

export interface PageSelectionState {
  selectableKeys: string[];
  selectedOnPageCount: number;
  allPageSelected: boolean;
  somePageSelected: boolean;
}

/**
 * Toggles a single row key in an immutable selection array.
 */
export function toggleRowSelection(currentKeys: ReadonlyArray<string>, key: string): string[] {
  if (currentKeys.includes(key)) {
    return currentKeys.filter((k) => k !== key);
  }
  return [...currentKeys, key];
}

/**
 * Computes whether the current visible page is fully, partially, or not selected.
 */
export function computePageSelectionState(
  selectablePageKeys: ReadonlyArray<string>,
  selectedKeySet: ReadonlySet<string>
): PageSelectionState {
  const selectableKeys = Array.from(new Set(selectablePageKeys));
  let selectedOnPageCount = 0;
  for (const key of selectableKeys) {
    if (selectedKeySet.has(key)) selectedOnPageCount += 1;
  }
  const allPageSelected = selectableKeys.length > 0 && selectedOnPageCount === selectableKeys.length;
  const somePageSelected = selectedOnPageCount > 0 && !allPageSelected;
  return {
    selectableKeys,
    selectedOnPageCount,
    allPageSelected,
    somePageSelected
  };
}

/**
 * Selects or deselects all selectable rows on the current page while preserving selections on other pages.
 */
export function togglePageSelection(
  currentKeys: ReadonlyArray<string>,
  selectablePageKeys: ReadonlyArray<string>
): string[] {
  const uniquePageKeys = Array.from(new Set(selectablePageKeys));
  if (uniquePageKeys.length === 0) return [...currentKeys];

  const currentSet = new Set(currentKeys);
  const allSelected = uniquePageKeys.every((k) => currentSet.has(k));

  if (allSelected) {
    const pageKeySet = new Set(uniquePageKeys);
    return currentKeys.filter((k) => !pageKeySet.has(k));
  }

  const next = [...currentKeys];
  for (const key of uniquePageKeys) {
    if (!currentSet.has(key)) {
      next.push(key);
      currentSet.add(key);
    }
  }
  return next;
}

/**
 * Removes selected keys that are no longer present in the dataset or no longer selectable.
 */
export function pruneSelectedKeys(
  currentKeys: ReadonlyArray<string>,
  validSelectableKeySet: ReadonlySet<string>
): string[] {
  if (currentKeys.length === 0) return [];
  const next = currentKeys.filter((k) => validSelectableKeySet.has(k));
  return next.length === currentKeys.length ? (currentKeys as string[]) : next;
}

/**
 * Resolves a normalized list of bulk status options with guaranteed semantic tones.
 */
export function normalizeBulkStatusOptions(
  options: ReadonlyArray<BulkStatusOption>
): Array<Required<BulkStatusOption>> {
  return options.map((opt) => ({
    value: opt.value,
    label: opt.label,
    tone: opt.tone || resolveStatusSemanticTone(opt.value)
  }));
}

/**
 * Executes a simultaneous bulk status update across multiple selected records in parallel chunks.
 * - Skips no-op updates where a record already matches `targetStatus` (saves Firestore write quota).
 * - Reports exact updated, skipped, and failed record IDs cleanly so partial failures never corrupt state.
 */
export async function executeBulkStatusUpdate<T>(params: {
  records: ReadonlyArray<T>;
  targetStatus: string;
  getId: (row: T) => string;
  getCurrentStatus?: (row: T) => string | undefined | null;
  updateRecord: (row: T, targetStatus: string) => Promise<void>;
  chunkSize?: number;
}): Promise<BulkStatusExecutionResult> {
  const {
    records,
    targetStatus,
    getId,
    getCurrentStatus,
    updateRecord,
    chunkSize = 10
  } = params;

  const updatedIds: string[] = [];
  const skippedIds: string[] = [];
  const failedItems: BulkStatusFailure[] = [];

  const normalizedTarget = targetStatus.trim().toUpperCase();
  const eligible: T[] = [];

  for (const row of records) {
    const id = getId(row);
    const current = getCurrentStatus ? getCurrentStatus(row) : undefined;
    if (typeof current === 'string' && current.trim().toUpperCase() === normalizedTarget) {
      skippedIds.push(id);
    } else {
      eligible.push(row);
    }
  }

  const safeChunkSize = Math.max(1, Math.min(25, Math.floor(chunkSize)));
  for (let i = 0; i < eligible.length; i += safeChunkSize) {
    const slice = eligible.slice(i, i + safeChunkSize);
    const settled = await Promise.allSettled(
      slice.map(async (row) => {
        await updateRecord(row, targetStatus);
        return getId(row);
      })
    );

    settled.forEach((res, idx) => {
      const id = getId(slice[idx]);
      if (res.status === 'fulfilled') {
        updatedIds.push(id);
      } else {
        const message =
          res.reason instanceof Error
            ? res.reason.message
            : typeof res.reason === 'string'
            ? res.reason
            : 'Update failed';
        failedItems.push({ id, error: message });
      }
    });
  }

  return {
    targetStatus,
    updatedIds,
    skippedIds,
    failedItems
  };
}

/**
 * Formats a concise bilingual summary message for a completed bulk status update.
 */
export function formatBulkStatusResultMessage(
  result: BulkStatusExecutionResult,
  statusLabel: string,
  lang: string
): { tone: 'success' | 'info' | 'error'; message: string } {
  const isLo = lang === 'lo';
  const updated = result.updatedIds.length;
  const skipped = result.skippedIds.length;
  const failed = result.failedItems.length;

  if (updated === 0 && failed === 0 && skipped > 0) {
    return {
      tone: 'info',
      message: isLo
        ? `ທັງໝົດ ${skipped} ລາຍການຢູ່ໃນສະຖານະ "${statusLabel}" ຢູ່ແລ້ວ`
        : `All ${skipped} selected records are already "${statusLabel}"`
    };
  }

  if (failed > 0 && updated === 0) {
    return {
      tone: 'error',
      message: isLo
        ? `ບໍ່ສາມາດອັບເດດໄດ້ (${failed} ລາຍການລົ້ມເຫຼວ)`
        : `Failed to update ${failed} selected record${failed === 1 ? '' : 's'}`
    };
  }

  if (failed > 0 && updated > 0) {
    return {
      tone: 'info',
      message: isLo
        ? `ອັບເດດສຳເລັດ ${updated} ລາຍການເປັນ "${statusLabel}" (${failed} ລາຍການລົ້ມເຫຼວ${
            skipped > 0 ? `, ຂ້າມ ${skipped}` : ''
          })`
        : `Updated ${updated} record${updated === 1 ? '' : 's'} to "${statusLabel}" (${failed} failed${
            skipped > 0 ? `, ${skipped} already matched` : ''
          })`
    };
  }

  if (skipped > 0) {
    return {
      tone: 'success',
      message: isLo
        ? `ອັບເດດສຳເລັດ ${updated} ລາຍການເປັນ "${statusLabel}" (ຂ້າມ ${skipped} ລາຍການທີ່ຕົງຢູ່ແລ້ວ)`
        : `Updated ${updated} record${updated === 1 ? '' : 's'} to "${statusLabel}" (${skipped} already matched)`
    };
  }

  return {
    tone: 'success',
    message: isLo
      ? `ອັບເດດສຳເລັດ ${updated} ລາຍການເປັນ "${statusLabel}"`
      : `Updated ${updated} record${updated === 1 ? '' : 's'} to "${statusLabel}"`
  };
}
