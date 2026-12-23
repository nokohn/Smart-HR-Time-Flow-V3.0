import { describe, expect, it } from 'vitest';
import {
  buildLiveAttendanceRosterSummary,
  classifyAttendanceEventLiveState,
  formatLiveElapsedDuration,
  getVientianeWorkDateForMs,
  resolveEmployeeLiveAttendanceStatus
} from '../../src/utils/liveAttendanceStatus';
import type { AttendanceEventRecord, EmployeeRecord } from '../../src/types/enterprise';

// 2026-08-10 09:30:00 Asia/Vientiane (UTC+7) === 2026-08-10T02:30:00Z
const NOW_MS = Date.parse('2026-08-10T02:30:00.000Z');
const TODAY = getVientianeWorkDateForMs(NOW_MS);

function makeEmp(id: string, code: string, nameEn: string, dept = 'ADM-FIN'): EmployeeRecord {
  return {
    id,
    organizationId: 'LHSE',
    departmentId: dept,
    unitType: 'DEPARTMENT',
    employeeCode: code,
    fullNameLo: nameEn,
    fullNameEn: nameEn,
    employmentStatus: 'ACTIVE',
    accountStatus: 'ACTIVE',
    status: 'ACTIVE',
    createdAt: '2026-01-01T00:00:00.000Z',
    createdBy: 'uid-admin',
    version: 1
  };
}

function makeEvent(overrides: Partial<AttendanceEventRecord> & { id: string; employeeId: string }): AttendanceEventRecord {
  return {
    organizationId: 'LHSE',
    departmentId: 'ADM-FIN',
    eventType: 'CHECK_IN',
    sourceMethod: 'WEB',
    eventTimestamp: '2026-08-10T01:05:00.000Z', // 08:05 UTC+7
    workDate: TODAY,
    attendanceStatus: 'PRESENT',
    idempotencyKey: `idem-${overrides.id}`,
    createdAt: '2026-08-10T01:05:00.000Z',
    createdBy: 'uid-user',
    ...overrides
  };
}

describe('Live Attendance Check-In Status & Pulse Classification', () => {
  it('activates subtle pulse only for live active today check-ins and disables pulse once checked out or historical', () => {
    const activeCheckIn = makeEvent({
      id: 'att-1',
      employeeId: 'emp-1',
      eventTimestamp: '2026-08-10T02:22:00.000Z', // 8 min ago => recent
      attendanceStatus: 'PRESENT'
    });
    const completedCheckIn = makeEvent({
      id: 'att-2',
      employeeId: 'emp-2',
      eventTimestamp: '2026-08-10T01:00:00.000Z',
      attendanceStatus: 'PRESENT'
    });
    const completedCheckOut = makeEvent({
      id: 'att-3',
      employeeId: 'emp-2',
      eventType: 'CHECK_OUT',
      eventTimestamp: '2026-08-10T02:00:00.000Z',
      attendanceStatus: 'PRESENT'
    });
    const historicalCheckIn = makeEvent({
      id: 'att-4',
      employeeId: 'emp-1',
      workDate: '2026-08-09',
      eventTimestamp: '2026-08-09T01:00:00.000Z',
      attendanceStatus: 'PRESENT'
    });

    const all = [activeCheckIn, completedCheckIn, completedCheckOut, historicalCheckIn];

    const liveActive = classifyAttendanceEventLiveState(activeCheckIn, all, NOW_MS);
    expect(liveActive.liveState).toBe('LIVE_ON_DUTY');
    expect(liveActive.shouldPulse).toBe(true);
    expect(liveActive.isJustRecorded).toBe(true);
    expect(liveActive.elapsedMinutes).toBe(8);
    expect(liveActive.tone).toBe('emerald');

    const supersededIn = classifyAttendanceEventLiveState(completedCheckIn, all, NOW_MS);
    expect(supersededIn.liveState).toBe('SHIFT_COMPLETED');
    expect(supersededIn.shouldPulse).toBe(false);

    const checkOutClass = classifyAttendanceEventLiveState(completedCheckOut, all, NOW_MS);
    expect(checkOutClass.liveState).toBe('SHIFT_COMPLETED');
    expect(checkOutClass.shouldPulse).toBe(false);

    const historical = classifyAttendanceEventLiveState(historicalCheckIn, all, NOW_MS);
    expect(historical.liveState).toBe('HISTORICAL');
    expect(historical.shouldPulse).toBe(false);
    expect(historical.isToday).toBe(false);
  });

  it('distinguishes late and provisional active check-ins with amber live pulse indicators', () => {
    const lateEv = makeEvent({
      id: 'att-late',
      employeeId: 'emp-late',
      eventTimestamp: '2026-08-10T01:45:00.000Z', // 45m ago
      attendanceStatus: 'LATE'
    });
    const provEv = makeEvent({
      id: 'att-prov',
      employeeId: 'emp-prov',
      sourceMethod: 'GPS',
      eventTimestamp: '2026-08-10T02:25:00.000Z', // 5m ago
      attendanceStatus: 'PENDING_REVIEW',
      isProvisional: true
    });

    const lateStatus = resolveEmployeeLiveAttendanceStatus('emp-late', [lateEv], NOW_MS);
    expect(lateStatus.state).toBe('ON_DUTY_LATE');
    expect(lateStatus.isLiveActive).toBe(true);
    expect(lateStatus.isJustCheckedIn).toBe(false);
    expect(lateStatus.elapsedMinutes).toBe(45);

    const lateClass = classifyAttendanceEventLiveState(lateEv, [lateEv], NOW_MS);
    expect(lateClass.liveState).toBe('LIVE_LATE');
    expect(lateClass.shouldPulse).toBe(true);
    expect(lateClass.tone).toBe('amber');

    const provStatus = resolveEmployeeLiveAttendanceStatus('emp-prov', [provEv], NOW_MS);
    expect(provStatus.state).toBe('ON_DUTY_PROVISIONAL');
    expect(provStatus.isLiveActive).toBe(true);
    expect(provStatus.isJustCheckedIn).toBe(true);
  });

  it('aggregates live attendance roster summary accurately across on-duty, late, checked-out, and absent employees', () => {
    const employees = [
      makeEmp('emp-1', 'LHSE-001', 'Somsak'),
      makeEmp('emp-2', 'LHSE-002', 'Khamla'),
      makeEmp('emp-3', 'LHSE-003', 'Noy'),
      makeEmp('emp-4', 'LHSE-004', 'Boun')
    ];

    const events: AttendanceEventRecord[] = [
      makeEvent({
        id: 'e1',
        employeeId: 'emp-1',
        eventTimestamp: '2026-08-10T01:05:00.000Z',
        attendanceStatus: 'PRESENT'
      }),
      makeEvent({
        id: 'e2',
        employeeId: 'emp-2',
        eventTimestamp: '2026-08-10T02:20:00.000Z',
        attendanceStatus: 'LATE',
        sourceMethod: 'QR'
      }),
      makeEvent({
        id: 'e3-in',
        employeeId: 'emp-3',
        eventTimestamp: '2026-08-10T00:30:00.000Z',
        attendanceStatus: 'PRESENT'
      }),
      makeEvent({
        id: 'e3-out',
        employeeId: 'emp-3',
        eventType: 'CHECK_OUT',
        eventTimestamp: '2026-08-10T02:10:00.000Z',
        attendanceStatus: 'PRESENT'
      })
    ];

    const summary = buildLiveAttendanceRosterSummary(employees, events, NOW_MS, 'en');
    expect(summary.activeOnDutyCount).toBe(2);
    expect(summary.onTimeActiveCount).toBe(1);
    expect(summary.lateActiveCount).toBe(1);
    expect(summary.checkedOutCount).toBe(1);
    expect(summary.notCheckedInCount).toBe(1);
    expect(summary.activeCheckIns.map((x) => x.employeeId)).toEqual(['emp-2', 'emp-1']);
    expect(summary.lastEventIso).toBe('2026-08-10T02:20:00.000Z');
  });

  it('formats live elapsed shift duration cleanly in both English and Lao', () => {
    expect(formatLiveElapsedDuration(0, 'en')).toBe('Just now');
    expect(formatLiveElapsedDuration(0, 'lo')).toBe('ຫາກໍລົງເວລາ');
    expect(formatLiveElapsedDuration(24, 'en')).toBe('24m');
    expect(formatLiveElapsedDuration(24, 'lo')).toBe('24 ນາທີ');
    expect(formatLiveElapsedDuration(135, 'en')).toBe('2h 15m');
    expect(formatLiveElapsedDuration(135, 'lo')).toBe('2 ຊມ 15 ນທ');
  });
});
