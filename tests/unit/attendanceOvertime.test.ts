import { describe, expect, it } from 'vitest';
import { buildAttendanceOvertimeSummary } from '../../src/utils/attendanceOvertime';
import type {
  AttendanceEventRecord,
  HolidayRecord,
  OrganizationalUnit,
  ShiftTemplateRecord
} from '../../src/types/enterprise';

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

const sampleUnits: OrganizationalUnit[] = [
  {
    id: 'u-adm',
    organizationId: 'LHSE',
    departmentId: 'ADM-FIN',
    code: 'ADM-FIN',
    isProvisionalCode: false,
    approvalStatus: 'APPROVED',
    nameLo: 'ພະແນກບໍລິຫານ ແລະ ການເງິນ',
    nameEn: 'Administration & Finance',
    unitType: 'DEPARTMENT',
    status: 'ACTIVE',
    createdAt: '2026-01-01T00:00:00Z',
    createdBy: 'admin',
    version: 1
  },
  {
    id: 'u-fly',
    organizationId: 'LHSE',
    departmentId: 'FLY-ASH',
    code: 'FLY-ASH',
    isProvisionalCode: false,
    approvalStatus: 'APPROVED',
    nameLo: 'ພະແນກຂາຍຂີ້ເຖົ່າລອຍ',
    nameEn: 'Fly Ash Operations',
    unitType: 'DEPARTMENT',
    status: 'ACTIVE',
    createdAt: '2026-01-01T00:00:00Z',
    createdBy: 'admin',
    version: 1
  }
];

const sampleHolidays: HolidayRecord[] = [
  {
    id: 'hol-1',
    organizationId: 'LHSE',
    departmentId: 'ALL',
    holidayDate: '2026-04-14',
    nameLo: 'ປີໃໝ່ລາວ',
    nameEn: 'Lao New Year',
    calendarScope: 'PUBLIC',
    verifiedByHr: true,
    status: 'ACTIVE',
    createdAt: '2026-01-01T00:00:00Z',
    createdBy: 'admin'
  }
];

let seq = 1;
const makePair = (params: {
  employeeId: string;
  departmentId: string;
  workDate: string;
  inIct: string; // HH:MM in Asia/Vientiane (+07:00)
  outIct: string;
}): AttendanceEventRecord[] => {
  const idBase = `ev-${seq++}`;
  const inIso = `${params.workDate}T${params.inIct}:00+07:00`;
  const outIso = `${params.workDate}T${params.outIct}:00+07:00`;
  return [
    {
      id: `${idBase}-in`,
      organizationId: 'LHSE',
      departmentId: params.departmentId,
      employeeId: params.employeeId,
      eventType: 'CHECK_IN',
      sourceMethod: 'WEB',
      eventTimestamp: inIso,
      workDate: params.workDate,
      attendanceStatus: 'PRESENT',
      idempotencyKey: `${idBase}-in`,
      createdAt: inIso,
      createdBy: 'u-1'
    },
    {
      id: `${idBase}-out`,
      organizationId: 'LHSE',
      departmentId: params.departmentId,
      employeeId: params.employeeId,
      eventType: 'CHECK_OUT',
      sourceMethod: 'WEB',
      eventTimestamp: outIso,
      workDate: params.workDate,
      attendanceStatus: 'PRESENT',
      idempotencyKey: `${idBase}-out`,
      createdAt: outIso,
      createdBy: 'u-1'
    }
  ];
};

describe('attendanceOvertime', () => {
  it('returns a safe zeroed summary when there are no events or only absent/on-leave records', () => {
    const empty = buildAttendanceOvertimeSummary({
      events: [],
      shifts: [stdShift],
      holidays: sampleHolidays,
      units: sampleUnits,
      trendWindow: '6M',
      anchorDate: '2026-06-15'
    });

    expect(empty.totalOvertimeHours).toBe(0);
    expect(empty.totalRegularHours).toBe(0);
    expect(empty.overtimeSharePercent).toBe(0);
    expect(empty.sessionsWithOvertime).toBe(0);
    expect(empty.avgOvertimePerSession).toBe(0);
    expect(empty.peakMonth).toBeNull();
    expect(empty.monthlyTrend).toHaveLength(6);
    expect(empty.monthlyTrend[0].monthKey).toBe('2026-01');
    expect(empty.monthlyTrend[5].monthKey).toBe('2026-06');
  });

  it('computes 0h overtime for a standard 8h weekday shift (08:00-17:00 with 60m break)', () => {
    const events = makePair({
      employeeId: 'emp-1',
      departmentId: 'ADM-FIN',
      workDate: '2026-06-01', // Monday
      inIct: '08:00',
      outIct: '17:00'
    });

    const summary = buildAttendanceOvertimeSummary({
      events,
      shifts: [stdShift],
      units: sampleUnits,
      anchorDate: '2026-06-15'
    });

    expect(summary.totalRegularHours).toBe(8);
    expect(summary.totalOvertimeHours).toBe(0);
    expect(summary.totalSessions).toBe(1);
    expect(summary.sessionsWithOvertime).toBe(0);
  });

  it('classifies weekday standard (<=2h), weekday extended (>2h), weekend, and holiday overtime accurately', () => {
    const events: AttendanceEventRecord[] = [
      // Monday 2026-06-01: 08:00-18:30 (10.5h gross - 1h break = 9.5h net -> 8h reg + 1.5h WEEKDAY_STANDARD)
      ...makePair({
        employeeId: 'emp-1',
        departmentId: 'ADM-FIN',
        workDate: '2026-06-01',
        inIct: '08:00',
        outIct: '18:30'
      }),
      // Tuesday 2026-06-02: 08:00-20:00 (12h gross - 1h break = 11h net -> 8h reg + 3.0h WEEKDAY_EXTENDED)
      ...makePair({
        employeeId: 'emp-2',
        departmentId: 'FLY-ASH',
        workDate: '2026-06-02',
        inIct: '08:00',
        outIct: '20:00'
      }),
      // Saturday 2026-06-06: 09:00-13:00 (4h gross <= 5h so no break deducted -> 4.0h WEEKEND)
      ...makePair({
        employeeId: 'emp-2',
        departmentId: 'FLY-ASH',
        workDate: '2026-06-06',
        inIct: '09:00',
        outIct: '13:00'
      }),
      // Holiday 2026-04-14 (Tuesday, Lao New Year): 08:00-12:00 (4.0h HOLIDAY)
      ...makePair({
        employeeId: 'emp-3',
        departmentId: 'ADM-FIN',
        workDate: '2026-04-14',
        inIct: '08:00',
        outIct: '12:00'
      })
    ];

    const summary = buildAttendanceOvertimeSummary({
      events,
      shifts: [stdShift],
      holidays: sampleHolidays,
      units: sampleUnits,
      trendWindow: '6M',
      anchorDate: '2026-06-15'
    });

    // Total OT = 1.5 + 3.0 + 4.0 + 4.0 = 12.5h
    expect(summary.totalOvertimeHours).toBe(12.5);
    expect(summary.totalRegularHours).toBe(16);
    expect(summary.sessionsWithOvertime).toBe(4);
    expect(summary.uniqueEmployeesWithOvertime).toBe(3);

    const byCat = Object.fromEntries(summary.categoryBreakdown.map((c) => [c.key, c]));
    expect(byCat.WEEKDAY_STANDARD.hours).toBe(1.5);
    expect(byCat.WEEKDAY_EXTENDED.hours).toBe(3);
    expect(byCat.WEEKEND.hours).toBe(4);
    expect(byCat.HOLIDAY.hours).toBe(4);

    // Department breakdown: FLY-ASH = 7.0h (rank 1), ADM-FIN = 5.5h (rank 2)
    expect(summary.departmentBreakdown).toHaveLength(2);
    expect(summary.departmentBreakdown[0]).toMatchObject({
      departmentId: 'FLY-ASH',
      overtimeHours: 7,
      employeeCount: 1
    });
    expect(summary.departmentBreakdown[1]).toMatchObject({
      departmentId: 'ADM-FIN',
      overtimeHours: 5.5,
      employeeCount: 2
    });

    // Monthly trend peak should be 2026-06 with 8.5h (1.5 + 3.0 + 4.0)
    expect(summary.peakMonth).toMatchObject({
      monthKey: '2026-06',
      overtimeHours: 8.5
    });

    const jun = summary.monthlyTrend.find((m) => m.monthKey === '2026-06');
    const apr = summary.monthlyTrend.find((m) => m.monthKey === '2026-04');
    const may = summary.monthlyTrend.find((m) => m.monthKey === '2026-05');
    expect(apr?.holidayHours).toBe(4);
    expect(may?.totalOvertimeHours).toBe(0);
    expect(jun?.totalOvertimeHours).toBe(8.5);
    // 3-month trailing moving average for June = (Apr 4.0 + May 0 + Jun 8.5) / 3 = 4.166... -> 4.2
    expect(jun?.movingAvgHours).toBe(4.2);
  });

  it('supports 12M and ALL monthly trend windows cleanly', () => {
    const events: AttendanceEventRecord[] = [
      ...makePair({
        employeeId: 'emp-1',
        departmentId: 'ADM-FIN',
        workDate: '2026-03-10',
        inIct: '08:00',
        outIct: '19:00' // 2h OT
      }),
      ...makePair({
        employeeId: 'emp-1',
        departmentId: 'ADM-FIN',
        workDate: '2026-06-10',
        inIct: '08:00',
        outIct: '19:00' // 2h OT
      })
    ];

    const summary12 = buildAttendanceOvertimeSummary({
      events,
      shifts: [stdShift],
      trendWindow: '12M',
      anchorDate: '2026-06-15'
    });
    expect(summary12.monthlyTrend).toHaveLength(12);
    expect(summary12.monthlyTrend[0].monthKey).toBe('2025-07');
    expect(summary12.monthlyTrend[11].monthKey).toBe('2026-06');

    const summaryAll = buildAttendanceOvertimeSummary({
      events,
      shifts: [stdShift],
      trendWindow: 'ALL',
      anchorDate: '2026-06-15'
    });
    expect(summaryAll.monthlyTrend.map((m) => m.monthKey)).toEqual([
      '2026-03',
      '2026-04',
      '2026-05',
      '2026-06'
    ]);
  });
});
