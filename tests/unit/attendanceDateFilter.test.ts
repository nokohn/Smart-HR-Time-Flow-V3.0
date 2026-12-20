import { describe, expect, it } from 'vitest';
import {
  computeAttendanceDatePreset,
  filterAttendanceEventsByDateRange,
  isInvalidDateRange,
  resolveAttendanceRecordDate
} from '../../src/utils/attendanceDateFilter';

describe('Attendance Date Range Picker Filter', () => {
  const fixedNow = new Date('2026-06-15T04:00:00.000Z'); // 2026-06-15 11:00 Asia/Vientiane

  const sampleEvents = [
    { id: 'e1', workDate: '2026-05-10', eventTimestamp: '2026-05-10T01:00:00.000Z' },
    { id: 'e2', workDate: '2026-06-01', eventTimestamp: '2026-06-01T01:00:00.000Z' },
    { id: 'e3', workDate: '2026-06-09', eventTimestamp: '2026-06-09T01:05:00.000Z' },
    { id: 'e4', workDate: '2026-06-12', eventTimestamp: '2026-06-12T01:10:00.000Z' },
    { id: 'e5', workDate: '2026-06-15', eventTimestamp: '2026-06-15T01:00:00.000Z' },
    { id: 'e6', workDate: '', eventTimestamp: '2026-06-15T09:00:00.000Z' }
  ];

  it('computes accurate Vientiane date presets (ALL, TODAY, LAST_7_DAYS, LAST_30_DAYS, THIS_MONTH)', () => {
    expect(computeAttendanceDatePreset('ALL', fixedNow)).toEqual({ fromDate: '', toDate: '' });
    expect(computeAttendanceDatePreset('TODAY', fixedNow)).toEqual({ fromDate: '2026-06-15', toDate: '2026-06-15' });
    expect(computeAttendanceDatePreset('LAST_7_DAYS', fixedNow)).toEqual({ fromDate: '2026-06-09', toDate: '2026-06-15' });
    expect(computeAttendanceDatePreset('LAST_30_DAYS', fixedNow)).toEqual({ fromDate: '2026-05-17', toDate: '2026-06-15' });
    expect(computeAttendanceDatePreset('THIS_MONTH', fixedNow)).toEqual({ fromDate: '2026-06-01', toDate: '2026-06-15' });
  });

  it('filters attendance events inclusively by date range and sorts newest first', () => {
    const last7 = computeAttendanceDatePreset('LAST_7_DAYS', fixedNow);
    const result = filterAttendanceEventsByDateRange(sampleEvents, last7);
    expect(result.map((e) => e.id)).toEqual(['e6', 'e5', 'e4', 'e3']);

    const todayOnly = filterAttendanceEventsByDateRange(sampleEvents, computeAttendanceDatePreset('TODAY', fixedNow));
    expect(todayOnly.map((e) => e.id)).toEqual(['e6', 'e5']);
  });

  it('supports open-ended fromDate-only and toDate-only ranges and falls back to eventTimestamp', () => {
    expect(resolveAttendanceRecordDate(sampleEvents[5])).toBe('2026-06-15');

    const fromOnly = filterAttendanceEventsByDateRange(sampleEvents, { fromDate: '2026-06-12', toDate: '' });
    expect(fromOnly.map((e) => e.id)).toEqual(['e6', 'e5', 'e4']);

    const toOnly = filterAttendanceEventsByDateRange(sampleEvents, { fromDate: '', toDate: '2026-06-01' });
    expect(toOnly.map((e) => e.id)).toEqual(['e2', 'e1']);
  });

  it('detects reversed date ranges and returns an empty array safely', () => {
    const invalid = { fromDate: '2026-06-20', toDate: '2026-06-10' };
    expect(isInvalidDateRange(invalid)).toBe(true);
    expect(filterAttendanceEventsByDateRange(sampleEvents, invalid)).toEqual([]);
  });
});
