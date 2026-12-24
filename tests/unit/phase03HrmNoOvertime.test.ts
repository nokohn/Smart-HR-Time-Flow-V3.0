import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildAttendanceWorkingHoursSummary } from '../../src/utils/attendanceWorkingHours';
import { LHSE_HQ_GEOFENCE_DEFAULT } from '../../src/utils/geofence';
import { HONGSA_LAT, HONGSA_LNG, LHSE_PENDING_CONFIRMATIONS } from '../../src/config/lhseConfig';
import {
  calculateDecimalSafePayroll,
  calculateHaversineMeters,
  calculateScheduleAttendance
} from '../../server/services/domainEngines';
import { evaluateWorkflowTransition } from '../../server/services/workflowEngine';
import type { AttendanceEventRecord, OrganizationalUnit, ShiftTemplateRecord } from '../../src/types/enterprise';
import type { AuthenticatedContext, DecodedIdToken } from '../../server/middleware/auth';

const SAMPLE_SHIFTS: ShiftTemplateRecord[] = [
  {
    id: 'shift-std',
    organizationId: 'LHSE',
    departmentId: 'ADM-FIN',
    code: 'DAY-STD',
    nameLo: 'ກະປົກກະຕິ 08:00-17:00',
    nameEn: 'Standard Shift 08:00-17:00',
    startTime: '08:00',
    endTime: '17:00',
    breakMinutes: 60,
    graceMinutes: 15,
    isOvernight: false,
    status: 'ACTIVE',
    createdAt: '2026-01-01T00:00:00.000Z',
    createdBy: 'uid-admin',
    version: 1
  }
];

const SAMPLE_UNITS: OrganizationalUnit[] = [
  {
    id: 'ADM-FIN',
    organizationId: 'LHSE',
    departmentId: 'ADM-FIN',
    code: 'ADM-FIN',
    nameLo: 'ພະແນກ ບໍລິຫານ ແລະ ການເງິນ',
    nameEn: 'Administration & Finance',
    unitType: 'DEPARTMENT',
    isProvisionalCode: false,
    approvalStatus: 'APPROVED',
    status: 'ACTIVE',
    createdAt: '2026-01-01T00:00:00.000Z',
    createdBy: 'uid-admin',
    version: 1
  },
  {
    id: 'DEV',
    organizationId: 'LHSE',
    departmentId: 'DEV',
    code: 'DEV',
    nameLo: 'ພະແນກ ພັດທະນາໂຄງການ',
    nameEn: 'Project Development',
    unitType: 'DEPARTMENT',
    isProvisionalCode: false,
    approvalStatus: 'APPROVED',
    status: 'ACTIVE',
    createdAt: '2026-01-01T00:00:00.000Z',
    createdBy: 'uid-admin',
    version: 1
  }
];

function makeEvent(
  id: string,
  employeeId: string,
  departmentId: string,
  workDate: string,
  eventType: 'CHECK_IN' | 'CHECK_OUT',
  vteTime: string
): AttendanceEventRecord {
  return {
    id,
    organizationId: 'LHSE',
    departmentId,
    employeeId,
    workDate,
    eventType,
    eventTimestamp: `${workDate}T${vteTime}:00+07:00`,
    sourceMethod: 'GPS',
    attendanceStatus: 'PRESENT',
    idempotencyKey: `idem-${id}`,
    createdAt: `${workDate}T${vteTime}:00+07:00`,
    createdBy: employeeId
  };
}

describe('Phase 03 — LHSE No-Overtime Policy & Normal Working Hours Compliance', () => {
  it('removes obsolete active Overtime chart and utility files from the codebase', () => {
    const root = process.cwd();
    expect(fs.existsSync(path.join(root, 'src/components/charts/AttendanceOvertimeChart.tsx'))).toBe(false);
    expect(fs.existsSync(path.join(root, 'src/utils/attendanceOvertime.ts'))).toBe(false);
    expect(fs.existsSync(path.join(root, 'src/components/charts/AttendanceNormalHoursChart.tsx'))).toBe(true);
    expect(fs.existsSync(path.join(root, 'src/utils/attendanceWorkingHours.ts'))).toBe(true);

    const attModule = fs.readFileSync(path.join(root, 'src/features/hrm/AttendanceTimeModule.tsx'), 'utf8');
    expect(attModule).not.toContain('AttendanceOvertimeChart');
    expect(attModule).not.toContain('buildAttendanceOvertimeSummary');
    expect(attModule).toContain('AttendanceNormalHoursChart');

    const smartNotice = fs.readFileSync(path.join(root, 'src/utils/smartNotice.ts'), 'utf8');
    expect(smartNotice).not.toContain('overtime_requests:');

    const laoLabels = fs.readFileSync(path.join(root, 'src/utils/laoLabels.ts'), 'utf8');
    expect(laoLabels).not.toContain("OVERTIME: { lo: 'ລ່ວງເວລາ (OT)'");
  });

  it('caps daily working time strictly at standardDailyHours (8.0h) with zero overtime calculation even on 13h stays', () => {
    const events: AttendanceEventRecord[] = [
      // Standard full day: 08:00 - 17:00 (9h gross - 1h break = 8.0h normal)
      makeEvent('e1', 'emp-1', 'ADM-FIN', '2026-12-10', 'CHECK_IN', '08:00'),
      makeEvent('e2', 'emp-1', 'ADM-FIN', '2026-12-10', 'CHECK_OUT', '17:00'),
      // Long stay: 08:00 - 21:00 (13h gross - 1h break = 12h elapsed -> capped strictly at 8.0h normal, 0 OT!)
      makeEvent('e3', 'emp-2', 'DEV', '2026-12-10', 'CHECK_IN', '08:00'),
      makeEvent('e4', 'emp-2', 'DEV', '2026-12-10', 'CHECK_OUT', '21:00'),
      // Partial day: 08:00 - 12:00 (4h gross, <5h so 0 break = 4.0h normal)
      makeEvent('e5', 'emp-1', 'ADM-FIN', '2026-12-11', 'CHECK_IN', '08:00'),
      makeEvent('e6', 'emp-1', 'ADM-FIN', '2026-12-11', 'CHECK_OUT', '12:00')
    ];

    const summary = buildAttendanceWorkingHoursSummary({
      events,
      shifts: SAMPLE_SHIFTS,
      units: SAMPLE_UNITS,
      trendWindow: '6M',
      anchorDate: '2026-12-24'
    });

    expect(summary.standardDailyHours).toBe(8);
    expect(summary.pairedSessions).toBe(3);
    expect(summary.totalNormalHours).toBe(20); // 8 + 8 + 4 = 20h (zero OT hours added)
    expect(summary.compliantSessions).toBe(2);
    expect(summary.partialSessions).toBe(1);
    expect(summary.complianceRatePercent).toBe(66.7);
    expect(summary.uniqueEmployees).toBe(2);
    expect(summary.departmentBreakdown).toHaveLength(2);
    expect(summary.monthlyTrend).toHaveLength(6);
    expect(summary.peakMonth?.monthKey).toBe('2026-12');
    expect(summary.peakMonth?.normalHours).toBe(20);
  });

  it('blocks overtime submission/approval in workflowEngine and forces overtime = 0 in schedule & payroll engines', () => {
    const actor: AuthenticatedContext = {
      uid: 'uid-hr-1',
      email: 'hr@lhse.la',
      emailVerified: true,
      roleTemplate: 'HR_ADMIN',
      departmentId: 'ADM-FIN',
      departmentScopes: ['ADM-FIN'],
      canViewSensitive: true,
      status: 'ACTIVE',
      token: { uid: 'uid-hr-1' } as DecodedIdToken
    };

    const wfResult = evaluateWorkflowTransition({
      module: 'OVERTIME',
      recordId: 'ot-legacy-1',
      action: 'APPROVE',
      currentStatus: 'PENDING_APPROVAL',
      departmentId: 'ADM-FIN',
      creatorUid: 'uid-emp-1',
      actor
    });
    expect(wfResult.allowed).toBe(false);
    expect(wfResult.code).toBe('LHSE_NO_OVERTIME_POLICY');

    const sched = calculateScheduleAttendance(
      {
        startTime: '08:00',
        endTime: '17:00',
        breakMinutes: 60,
        graceMinutes: 15,
        isOvernight: false
      },
      '2026-12-10T08:00:00+07:00',
      '2026-12-10T21:00:00+07:00'
    );
    expect(sched.potentialOvertimeMinutes).toBe(0);

    // Even if a caller passes a non-zero approvedOtLak into payroll engine, OT pay is strictly 0 LAK
    const payroll = calculateDecimalSafePayroll({
      baseSalaryLak: 10_000_000,
      allowancesLak: 500_000,
      approvedOtLak: 2_500_000,
      bonusesLak: 0,
      deductionsLak: 0,
      taxRatePercent: 5,
      socialSecurityRatePercent: 5.5
    });
    expect(payroll.approvedOtLak).toBe(0);
    expect(payroll.grossEarningsLak).toBe(10_500_000);
  });

  it('preserves LHSE HQ GPS coordinates (17.967233, 102.615733, 10m) and keeps unconfirmed regulatory items marked unverified', () => {
    expect(LHSE_HQ_GEOFENCE_DEFAULT.latitude).toBe(17.967233);
    expect(LHSE_HQ_GEOFENCE_DEFAULT.longitude).toBe(102.615733);
    expect(LHSE_HQ_GEOFENCE_DEFAULT.radiusMeters).toBe(10);

    // Within 10m of LHSE HQ passes; 50m away exceeds 10m radius
    const insideMeters = calculateHaversineMeters(17.967233, 102.615733, 17.96725, 102.61574);
    const outsideMeters = calculateHaversineMeters(17.967233, 102.615733, 17.9678, 102.615733);
    expect(insideMeters).toBeLessThanOrEqual(LHSE_HQ_GEOFENCE_DEFAULT.radiusMeters);
    expect(outsideMeters).toBeGreaterThan(LHSE_HQ_GEOFENCE_DEFAULT.radiusMeters);

    // Regulatory & hardware items must remain honestly unverified (zero fabricated statutory figures)
    expect(HONGSA_LAT).toBe('TBD');
    expect(HONGSA_LNG).toBe('TBD');
    const pendingKeys = LHSE_PENDING_CONFIRMATIONS.map((item) => item.key);
    expect(pendingKeys).toContain('LAO_PIT_BRACKETS');
    expect(pendingKeys).toContain('LAO_SOCIAL_SECURITY_RULES');
    expect(LHSE_PENDING_CONFIRMATIONS.every((item) => item.verified === false)).toBe(true);
  });

  it('keeps historical Firestore overtime_requests read-only and blocks non-zero OT in payroll_records', () => {
    const rules = fs.readFileSync(path.join(process.cwd(), 'firestore.rules'), 'utf8');
    const otBlock = rules.match(/match \/overtime_requests\/\{otRequestId\}\s*\{[\s\S]*?\}/);
    expect(otBlock?.[0]).toContain('allow create, update, delete: if false;');
    expect(rules).toContain("(!('approvedOtLak' in incoming()) || incoming().approvedOtLak == 0)");
    expect(rules).toContain("(!('overtimeMultiplier' in incoming()) || incoming().overtimeMultiplier == 0)");
  });
});
