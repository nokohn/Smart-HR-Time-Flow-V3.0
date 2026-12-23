import { describe, expect, it, vi } from 'vitest';
import {
  computePageSelectionState,
  executeBulkStatusUpdate,
  formatBulkStatusResultMessage,
  normalizeBulkStatusOptions,
  pruneSelectedKeys,
  togglePageSelection,
  toggleRowSelection
} from '../../src/utils/bulkStatusUpdate';

describe('Bulk Selection & Simultaneous Status Update utilities', () => {
  it('toggles single row selection immutably', () => {
    const start = ['a', 'b'];
    const added = toggleRowSelection(start, 'c');
    expect(added).toEqual(['a', 'b', 'c']);
    expect(start).toEqual(['a', 'b']);

    const removed = toggleRowSelection(added, 'b');
    expect(removed).toEqual(['a', 'c']);
  });

  it('computes accurate page selection states including indeterminate partial selection', () => {
    const none = computePageSelectionState(['r1', 'r2', 'r3'], new Set());
    expect(none).toMatchObject({
      selectedOnPageCount: 0,
      allPageSelected: false,
      somePageSelected: false
    });

    const partial = computePageSelectionState(['r1', 'r2', 'r3'], new Set(['r2']));
    expect(partial).toMatchObject({
      selectedOnPageCount: 1,
      allPageSelected: false,
      somePageSelected: true
    });

    const full = computePageSelectionState(['r1', 'r2'], new Set(['r1', 'r2', 'r9']));
    expect(full).toMatchObject({
      selectedOnPageCount: 2,
      allPageSelected: true,
      somePageSelected: false
    });

    const empty = computePageSelectionState([], new Set(['r1']));
    expect(empty.allPageSelected).toBe(false);
    expect(empty.somePageSelected).toBe(false);
  });

  it('toggles page selection while preserving selections from other pages', () => {
    const selectedFromOtherPage = ['p2-1'];
    const page1Keys = ['p1-1', 'p1-2'];

    const afterSelectPage1 = togglePageSelection(selectedFromOtherPage, page1Keys);
    expect(afterSelectPage1).toEqual(['p2-1', 'p1-1', 'p1-2']);

    const afterDeselectPage1 = togglePageSelection(afterSelectPage1, page1Keys);
    expect(afterDeselectPage1).toEqual(['p2-1']);
  });

  it('prunes keys that are no longer visible or selectable', () => {
    const current = ['a', 'b', 'c'];
    const valid = new Set(['a', 'c', 'd']);
    expect(pruneSelectedKeys(current, valid)).toEqual(['a', 'c']);

    const allValid = new Set(['a', 'b', 'c']);
    expect(pruneSelectedKeys(current, allValid)).toBe(current);
  });

  it('normalizes bulk status options with resolved semantic tones', () => {
    const normalized = normalizeBulkStatusOptions([
      { value: 'APPROVED', label: 'Approved' },
      { value: 'IN_PROGRESS', label: 'In Progress' },
      { value: 'REJECTED', label: 'Rejected' }
    ]);
    expect(normalized).toEqual([
      { value: 'APPROVED', label: 'Approved', tone: 'success' },
      { value: 'IN_PROGRESS', label: 'In Progress', tone: 'warning' },
      { value: 'REJECTED', label: 'Rejected', tone: 'danger' }
    ]);
  });

  it('executes simultaneous bulk status updates, skips already-matching records, and isolates partial failures', async () => {
    const rows = [
      { id: 't1', status: 'OPEN' },
      { id: 't2', status: 'RESOLVED' },
      { id: 't3', status: 'IN_PROGRESS' },
      { id: 't4', status: 'OPEN' }
    ];

    const updater = vi.fn(async (row: { id: string; status: string }) => {
      if (row.id === 't3') {
        throw new Error('Permission denied for t3');
      }
    });

    const result = await executeBulkStatusUpdate({
      records: rows,
      targetStatus: 'RESOLVED',
      getId: (r) => r.id,
      getCurrentStatus: (r) => r.status,
      updateRecord: updater,
      chunkSize: 2
    });

    // t2 was skipped (already RESOLVED), so updater is called only for t1, t3, t4
    expect(updater).toHaveBeenCalledTimes(3);
    expect(result.updatedIds).toEqual(['t1', 't4']);
    expect(result.skippedIds).toEqual(['t2']);
    expect(result.failedItems).toEqual([{ id: 't3', error: 'Permission denied for t3' }]);
  });

  it('formats bilingual summary feedback messages for success, skipped, and failure outcomes', () => {
    const allUpdated = formatBulkStatusResultMessage(
      { targetStatus: 'COMPLETED', updatedIds: ['1', '2'], skippedIds: [], failedItems: [] },
      'Completed',
      'en'
    );
    expect(allUpdated).toEqual({
      tone: 'success',
      message: 'Updated 2 records to "Completed"'
    });

    const allSkippedLo = formatBulkStatusResultMessage(
      { targetStatus: 'ACTIVE', updatedIds: [], skippedIds: ['1', '2'], failedItems: [] },
      'ກຳລັງເຮັດວຽກ',
      'lo'
    );
    expect(allSkippedLo.tone).toBe('info');
    expect(allSkippedLo.message).toContain('2');

    const partial = formatBulkStatusResultMessage(
      {
        targetStatus: 'RESOLVED',
        updatedIds: ['1'],
        skippedIds: ['2'],
        failedItems: [{ id: '3', error: 'fail' }]
      },
      'Resolved',
      'en'
    );
    expect(partial.tone).toBe('info');
    expect(partial.message).toContain('1 record');
    expect(partial.message).toContain('1 failed');
    expect(partial.message).toContain('1 already matched');

    const allFailed = formatBulkStatusResultMessage(
      {
        targetStatus: 'CLOSED',
        updatedIds: [],
        skippedIds: [],
        failedItems: [{ id: '1', error: 'denied' }]
      },
      'Closed',
      'en'
    );
    expect(allFailed).toEqual({
      tone: 'error',
      message: 'Failed to update 1 selected record'
    });
  });
});
