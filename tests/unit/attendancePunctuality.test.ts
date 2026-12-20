import { describe, expect, it } from 'vitest';
import {
  buildAttendancePunctualitySummary,
  classifyCheckInEvent,
  resolveShiftCutoff
} from '../../src/utils/attendancePunctuality';
import { getOrgNodeTheme } from '../../src/components/charts/OrgHierarchyTree';
import type { AttendanceEventRecord, ShiftTemplateRecord } from '../../src/types/enterprise';

const makeEvent = (overrides: Partial<AttendanceEventRecord> = {}): AttendanceEventRecord => ({
  id: 'att-1',
  organizationId: 'LHSE',
  departmentId: 'ADM-FIN',
  employeeId: 'emp-1',
  eventType: 'CHECK_IN',
  sourceMethod: 'WEB',
  eventTimestamp: '2026-06-01T01:05:00.000Z', // 08:05 Vientiane (+07:00)
  workDate: '2026-06-01',
  attendanceStatus: 'PRESENT',
  idempotencyKey: 'k-1',
  createdAt: '2026-06-01T01:05:00.000Z',
  createdBy: 'u-1',
  ...overrides
});

const stdShift: ShiftTemplateRecord = {
  id: 'sh-day',
  organizationId: 'LHSE',
  departmentId: 'ADM-FIN',
  code: 'DAY-STD',
  nameLo: 'ກະປົກກະຕິ',
  nameEn: 'Day Standard',
  startTime: '08:00',
  endTime: '17:00',
  isOvernight: false,
  breakMinutes: 60,
  graceMinutes: 15,
  status: 'ACTIVE',
  createdAt: '2026-01-01T00:00:00Z',
  createdBy: 'admin',
  version: 1
};

describe('attendancePunctuality', () => {
  it('resolves default 08:15 cutoff when shifts are empty and respects active shift grace minutes', () => {
    const fallback = resolveShiftCutoff([]);
    expect(fallback.cutoffLabel).toBe('08:15');
    expect(fallback.cutoffMinutes).toBe(495);

    const custom = resolveShiftCutoff([{ ...stdShift, startTime: '08:30', graceMinutes: 10 }], 'ADM-FIN');
    expect(custom.cutoffLabel).toBe('08:40');
    expect(custom.cutoffMinutes).toBe(520);
  });

  it('classifies on-time vs late check-ins using Asia/Vientiane time and explicit LATE status', () => {
    // 08:10 ICT -> ON_TIME (cutoff 08:15)
    const onTime = classifyCheckInEvent(
      makeEvent({ eventTimestamp: '2026-06-01T01:10:00.000Z', attendanceStatus: 'PRESENT' }),
      [stdShift]
    );
    expect(onTime.category).toBe('ON_TIME');
    expect(onTime.lateMinutes).toBe(0);

    // 08:32 ICT -> LATE by 17 minutes
    const lateByTime = classifyCheckInEvent(
      makeEvent({ eventTimestamp: '2026-06-01T01:32:00.000Z', attendanceStatus: 'PRESENT' }),
      [stdShift]
    );
    expect(lateByTime.category).toBe('LATE');
    expect(lateByTime.lateMinutes).toBe(17);

    // Explicit LATE status always counts as LATE even if timestamp is early
    const explicitLate = classifyCheckInEvent(
      makeEvent({ eventTimestamp: '2026-06-01T00:50:00.000Z', attendanceStatus: 'LATE' }),
      [stdShift]
    );
    expect(explicitLate.category).toBe('LATE');
  });

  it('aggregates on-time vs late check-ins chronologically and ignores CHECK_OUT events', () => {
    const events: AttendanceEventRecord[] = [
      makeEvent({ id: 'e1', workDate: '2026-06-02', eventTimestamp: '2026-06-02T01:00:00.000Z', eventType: 'CHECK_IN' }),
      makeEvent({ id: 'e2', workDate: '2026-06-02', eventTimestamp: '2026-06-02T10:00:00.000Z', eventType: 'CHECK_OUT' }),
      makeEvent({ id: 'e3', workDate: '2026-06-01', eventTimestamp: '2026-06-01T01:05:00.000Z', eventType: 'CHECK_IN' }),
      makeEvent({ id: 'e4', workDate: '2026-06-01', eventTimestamp: '2026-06-01T01:45:00.000Z', eventType: 'CHECK_IN' })
    ];

    const summary = buildAttendancePunctualitySummary(events, [stdShift]);
    expect(summary.totalCheckIns).toBe(3);
    expect(summary.onTimeCount).toBe(2);
    expect(summary.lateCount).toBe(1);
    expect(summary.avgLateMinutes).toBe(30);
    expect(summary.series).toHaveLength(2);
    expect(summary.series[0]).toMatchObject({ bucketKey: '2026-06-01', onTime: 1, late: 1, total: 2 });
    expect(summary.series[1]).toMatchObject({ bucketKey: '2026-06-02', onTime: 1, late: 0, total: 1 });
    expect(summary.classifiedByEventId['e2']).toBeUndefined();
  });

  it('assigns distinct colors to LHSE root, BOD executive unit, and all 5 departments', () => {
    const codes: Array<[string, 'ROOT' | 'EXECUTIVE_MANAGEMENT' | 'DEPARTMENT']> = [
      ['LHSE', 'ROOT'],
      ['BOD', 'EXECUTIVE_MANAGEMENT'],
      ['ADM-FIN', 'DEPARTMENT'],
      ['FLY-ASH', 'DEPARTMENT'],
      ['INT-AUD', 'DEPARTMENT'],
      ['INV-MGMT', 'DEPARTMENT'],
      ['PLAN-DEV', 'DEPARTMENT']
    ];
    const hexes = codes.map(([code, type]) => getOrgNodeTheme(code, type).swatchHex);
    expect(new Set(hexes).size).toBe(codes.length);
  });
});
