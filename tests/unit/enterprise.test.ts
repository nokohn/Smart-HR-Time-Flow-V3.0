import { describe, expect, it } from 'vitest';
import {
  calculateDecimalSafePayroll,
  calculateHaversineMeters,
  calculateScheduleAttendance,
  calculateStraightLineDepreciation,
  calculateWeightedKpiScore,
  evaluateDeviceSyncAttempt,
  hasVehicleBookingConflict,
  isAllowedEmploymentTransition,
  parseZktecoUsbLog,
  signQrPayload,
  verifyQrSignature,
  wouldCreateReportingCycle
} from '../../server/services/domainEngines.ts';
import type {
  AssetRecord,
  BenefitRequestRecord,
  BusinessTripRecord,
  ContractRecord,
  DepartmentBudgetRecord,
  EmployeeRecord,
  EmployeeSkillRecord,
  HolidayRecord,
  KpiEvaluationRecord,
  LeaveBalanceRecord,
  LeaveRequestRecord,
  LeaveTypeRecord,
  OrganizationalUnit,
  PayrollRecordItem,
  PurchaseRequestRecord,
  ReportingRelationship,
  TrainingEnrollmentRecord,
  VehicleBookingRecord
} from '../../src/types/enterprise.ts';
import { LHSE_HQ_GEOFENCE_DEFAULT, formatDecimalToDms, parseDmsPair } from '../../src/utils/geofence.ts';
import { buildOrgHierarchyTree, countSubtreeEmployees } from '../../src/utils/orgTree.ts';
import {
  buildCalendarWeeks,
  buildLeaveCalendarData,
  doesDateFallInLeaveRange
} from '../../src/utils/leaveCalendar.ts';
import { buildDepartmentLeaveUtilization } from '../../src/utils/leaveUtilization.ts';
import { buildDepartmentBudgetTracking } from '../../src/utils/budgetTracking.ts';
import { buildDepartmentalKpiTrends, normalizeQuarterCycle } from '../../src/utils/kpiTrends.ts';
import { buildSkillsMatrixData, evaluateCertificationStatus } from '../../src/utils/skillsMatrix.ts';

describe('Enterprise Domain Engines (Phases 03-17)', () => {
  it('blocks circular reporting relationships in Org Chart', () => {
    const edges: ReportingRelationship[] = [
      {
        id: 'r1',
        organizationId: 'LHSE',
        departmentId: 'ADM-FIN',
        unitId: 'ADM-FIN',
        reportsToUnitId: 'BOD',
        effectiveDate: '2026-01-01',
        approvalStatus: 'APPROVED',
        status: 'ACTIVE',
        createdAt: '2026-01-01T00:00:00Z',
        createdBy: 'u1',
        version: 1
      }
    ];
    expect(wouldCreateReportingCycle(edges, 'BOD', 'BOD')).toBe(true);
    expect(wouldCreateReportingCycle(edges, 'BOD', 'ADM-FIN')).toBe(true);
    expect(wouldCreateReportingCycle(edges, 'DEV', 'BOD')).toBe(false);
  });

  it('enforces employee status transition guards', () => {
    expect(isAllowedEmploymentTransition('ACTIVE', 'ON_LEAVE')).toBe(true);
    expect(isAllowedEmploymentTransition('RESIGNED', 'ACTIVE')).toBe(false);
    expect(isAllowedEmploymentTransition('TERMINATED', 'ON_LEAVE')).toBe(false);
  });

  it('signs and verifies dynamic QR payloads using timing-safe HMAC', () => {
    const sig = signQrPayload('qr-1', 'ADM-FIN', 'nonce123', '2099-01-01T00:00:00Z');
    expect(verifyQrSignature('qr-1', 'ADM-FIN', 'nonce123', '2099-01-01T00:00:00Z', sig)).toBe(true);
    expect(verifyQrSignature('qr-1', 'DEV', 'nonce123', '2099-01-01T00:00:00Z', sig)).toBe(false);
    expect(verifyQrSignature('qr-1', 'ADM-FIN', 'tamper', '2099-01-01T00:00:00Z', sig)).toBe(false);
  });

  it('computes accurate Haversine geofence distances and parses DMS coordinates', () => {
    const parsed = parseDmsPair(`17°58'02.29"N 102°36'56.93"E`);
    expect(parsed).toEqual({
      latitude: LHSE_HQ_GEOFENCE_DEFAULT.latitude,
      longitude: LHSE_HQ_GEOFENCE_DEFAULT.longitude
    });
    expect(formatDecimalToDms(LHSE_HQ_GEOFENCE_DEFAULT.latitude, LHSE_HQ_GEOFENCE_DEFAULT.longitude)).toBe(
      `17°58'02.29"N 102°36'56.93"E`
    );

    const samePoint = calculateHaversineMeters(
      LHSE_HQ_GEOFENCE_DEFAULT.latitude,
      LHSE_HQ_GEOFENCE_DEFAULT.longitude,
      LHSE_HQ_GEOFENCE_DEFAULT.latitude,
      LHSE_HQ_GEOFENCE_DEFAULT.longitude
    );
    expect(samePoint).toBe(0);
    const nearby = calculateHaversineMeters(
      LHSE_HQ_GEOFENCE_DEFAULT.latitude,
      LHSE_HQ_GEOFENCE_DEFAULT.longitude,
      LHSE_HQ_GEOFENCE_DEFAULT.latitude + 0.0008,
      LHSE_HQ_GEOFENCE_DEFAULT.longitude
    );
    expect(nearby).toBeGreaterThan(70);
    expect(nearby).toBeLessThan(110);
  });

  it('parses ZKTeco USB attlog.dat lines cleanly', () => {
    const sample = '101\t2026-06-01 07:58:12\t1\t0\n101\t2026-06-01 17:04:00\t1\t1\nbadline\n';
    const parsed = parseZktecoUsbLog(sample);
    expect(parsed).toHaveLength(2);
    expect(parsed[0].eventType).toBe('CHECK_IN');
    expect(parsed[1].eventType).toBe('CHECK_OUT');
  });

  it('calculates overnight shifts accurately without negative work minutes', () => {
    const res = calculateScheduleAttendance(
      { startTime: '22:00', endTime: '06:00', isOvernight: true, breakMinutes: 30, graceMinutes: 15 },
      '2026-06-01T15:00:00Z', // 22:00 Vientiane
      '2026-06-01T23:00:00Z' // 06:00 Vientiane next day
    );
    expect(res.scheduledMinutes).toBe(450);
    expect(res.actualWorkedMinutes).toBe(450);
    expect(res.lateMinutes).toBe(0);
    expect(res.missingEvents).toHaveLength(0);
  });

  it('computes decimal-safe integer LAK payroll values', () => {
    const out = calculateDecimalSafePayroll({
      baseSalaryLak: 10000000,
      allowancesLak: 500000,
      approvedOtLak: 500000,
      bonusesLak: 0,
      deductionsLak: 100000,
      taxRatePercent: 5,
      socialSecurityRatePercent: 5.5
    });
    expect(out.grossEarningsLak).toBe(11000000);
    expect(out.taxLak).toBe(550000);
    expect(out.socialSecurityLak).toBe(605000);
    expect(out.netSalaryLak).toBe(9745000);
  });

  it('validates KPI weight sum must equal 100%', () => {
    const valid = calculateWeightedKpiScore([
      { name: 'A', weightPercent: 60, targetValue: '100', selfScore: 80, supervisorScore: 90 },
      { name: 'B', weightPercent: 40, targetValue: '100', selfScore: 80, supervisorScore: 80 }
    ]);
    expect(valid.validWeightSum).toBe(true);
    expect(valid.weightedScore).toBe(86);

    const invalid = calculateWeightedKpiScore([
      { name: 'A', weightPercent: 50, targetValue: '100', selfScore: 80, supervisorScore: 90 }
    ]);
    expect(invalid.validWeightSum).toBe(false);
  });

  it('computes reproducible straight-line asset depreciation', () => {
    const dep = calculateStraightLineDepreciation(12000000, 0, 5, 12);
    expect(dep.annualDepreciationLak).toBe(2400000);
    expect(dep.bookValueLak).toBe(9600000);
  });

  it('prevents double-booking overlapping active vehicle reservations', () => {
    const existing: VehicleBookingRecord[] = [
      {
        id: 'vb1',
        organizationId: 'LHSE',
        departmentId: 'ADM-FIN',
        vehicleId: 'v1',
        startDate: '2026-07-10',
        endDate: '2026-07-12',
        passengerCount: 3,
        status: 'APPROVED',
        createdAt: '2026-07-01T00:00:00Z',
        createdBy: 'u1',
        version: 1
      },
      {
        id: 'vb2',
        organizationId: 'LHSE',
        departmentId: 'DEV',
        vehicleId: 'v1',
        startDate: '2026-07-15',
        endDate: '2026-07-16',
        passengerCount: 2,
        status: 'REJECTED',
        createdAt: '2026-07-01T00:00:00Z',
        createdBy: 'u2',
        version: 1
      }
    ];
    expect(hasVehicleBookingConflict(existing, 'v1', '2026-07-11', '2026-07-13')).toBe(true);
    expect(hasVehicleBookingConflict(existing, 'v1', '2026-07-13', '2026-07-14')).toBe(false);
    expect(hasVehicleBookingConflict(existing, 'v1', '2026-07-15', '2026-07-16')).toBe(false);
  });

  it('builds a cycle-safe hierarchical org tree from units and active reporting lines', () => {
    const units: OrganizationalUnit[] = [
      {
        id: 'BOD',
        organizationId: 'LHSE',
        departmentId: 'BOD',
        code: 'BOD',
        unitType: 'EXECUTIVE_MANAGEMENT',
        isProvisionalCode: true,
        approvalStatus: 'NEEDS_APPROVAL',
        nameLo: 'ຄະນະອຳນວຍການ',
        nameEn: 'Executive Management',
        status: 'ACTIVE',
        createdAt: '2026-01-01T00:00:00Z',
        createdBy: 'u1',
        version: 1
      },
      {
        id: 'ADM-FIN',
        organizationId: 'LHSE',
        departmentId: 'ADM-FIN',
        code: 'ADM-FIN',
        unitType: 'DEPARTMENT',
        isProvisionalCode: false,
        approvalStatus: 'APPROVED',
        nameLo: 'ບໍລິຫານ-ການເງິນ',
        nameEn: 'Admin & Finance',
        status: 'ACTIVE',
        createdAt: '2026-01-01T00:00:00Z',
        createdBy: 'u1',
        version: 1
      },
      {
        id: 'DEV',
        organizationId: 'LHSE',
        departmentId: 'DEV',
        code: 'DEV',
        unitType: 'DEPARTMENT',
        isProvisionalCode: false,
        approvalStatus: 'APPROVED',
        nameLo: 'ພັດທະນາ',
        nameEn: 'Development',
        status: 'ACTIVE',
        createdAt: '2026-01-01T00:00:00Z',
        createdBy: 'u1',
        version: 1
      }
    ];

    const rels: ReportingRelationship[] = [
      {
        id: 'rel-1',
        organizationId: 'LHSE',
        departmentId: 'DEV',
        unitId: 'DEV',
        reportsToUnitId: 'ADM-FIN',
        effectiveDate: '2026-05-01',
        approvalStatus: 'APPROVED',
        status: 'ACTIVE',
        createdAt: '2026-05-01T00:00:00Z',
        createdBy: 'u1',
        version: 1
      }
    ];

    const emps: EmployeeRecord[] = [
      {
        id: 'e1',
        employeeCode: 'LHSE-0001',
        organizationId: 'LHSE',
        departmentId: 'ADM-FIN',
        unitType: 'DEPARTMENT',
        fullNameLo: 'ພະນັກງານ 1',
        employmentStatus: 'ACTIVE',
        accountStatus: 'ACTIVE',
        status: 'ACTIVE',
        createdAt: '2026-01-01T00:00:00Z',
        createdBy: 'u1',
        version: 1
      },
      {
        id: 'e2',
        employeeCode: 'LHSE-0002',
        organizationId: 'LHSE',
        departmentId: 'DEV',
        unitType: 'DEPARTMENT',
        fullNameLo: 'ພະນັກງານ 2',
        employmentStatus: 'ACTIVE',
        accountStatus: 'ACTIVE',
        status: 'ACTIVE',
        createdAt: '2026-01-01T00:00:00Z',
        createdBy: 'u1',
        version: 1
      }
    ];

    const tree = buildOrgHierarchyTree(units, rels, emps, [], []);
    expect(tree.root.id).toBe('LHSE');
    expect(tree.nodeMap['BOD'].parentId).toBe('LHSE');
    expect(tree.nodeMap['ADM-FIN'].parentId).toBe('BOD');
    expect(tree.nodeMap['DEV'].parentId).toBe('ADM-FIN');
    expect(countSubtreeEmployees(tree.nodeMap['ADM-FIN'])).toBe(2);
    expect(countSubtreeEmployees(tree.root)).toBe(2);

    // Cycle safety: ADM-FIN -> DEV while DEV -> ADM-FIN should safely break back to LHSE
    const cyclicRels: ReportingRelationship[] = [
      ...rels,
      {
        id: 'rel-cycle',
        organizationId: 'LHSE',
        departmentId: 'ADM-FIN',
        unitId: 'ADM-FIN',
        reportsToUnitId: 'DEV',
        effectiveDate: '2026-06-01',
        approvalStatus: 'APPROVED',
        status: 'ACTIVE',
        createdAt: '2026-06-01T00:00:00Z',
        createdBy: 'u1',
        version: 1
      }
    ];
    const safeTree = buildOrgHierarchyTree(units, cyclicRels, emps, [], []);
    expect(safeTree.flatNodes.length).toBe(4);
  });

  it('builds Monday-first leave calendar grids and filters approved leaves & holidays across departments', () => {
    // December 2026 starts on Tuesday (index 1 in Mon=0..Sun=6) and has 31 days
    const { weeks, monthDays } = buildCalendarWeeks(2026, 11, '2026-12-10');
    expect(monthDays).toHaveLength(31);
    expect(weeks[0][0].isoDate).toBe('2026-11-30');
    expect(weeks[0][1].isoDate).toBe('2026-12-01');
    expect(weeks.flat().find((c) => c.isoDate === '2026-12-10')?.isToday).toBe(true);

    expect(doesDateFallInLeaveRange('2026-12-05', '2026-12-03', '2026-12-06')).toBe(true);
    expect(doesDateFallInLeaveRange('2026-12-07', '2026-12-03', '2026-12-06')).toBe(false);

    const units: OrganizationalUnit[] = [
      {
        id: 'ADM-FIN',
        organizationId: 'LHSE',
        departmentId: 'ADM-FIN',
        code: 'ADM-FIN',
        unitType: 'DEPARTMENT',
        isProvisionalCode: false,
        approvalStatus: 'APPROVED',
        nameLo: 'ບໍລິຫານ-ການເງິນ',
        nameEn: 'Admin & Finance',
        status: 'ACTIVE',
        createdAt: '2026-01-01T00:00:00Z',
        createdBy: 'u1',
        version: 1
      },
      {
        id: 'DEV',
        organizationId: 'LHSE',
        departmentId: 'DEV',
        code: 'DEV',
        unitType: 'DEPARTMENT',
        isProvisionalCode: false,
        approvalStatus: 'APPROVED',
        nameLo: 'ພັດທະນາ',
        nameEn: 'Development',
        status: 'ACTIVE',
        createdAt: '2026-01-01T00:00:00Z',
        createdBy: 'u1',
        version: 1
      }
    ];

    const employees: EmployeeRecord[] = [
      {
        id: 'emp-1',
        employeeCode: 'LHSE-001',
        organizationId: 'LHSE',
        departmentId: 'ADM-FIN',
        unitType: 'DEPARTMENT',
        fullNameLo: 'ນາງ ກ',
        employmentStatus: 'ACTIVE',
        accountStatus: 'ACTIVE',
        status: 'ACTIVE',
        createdAt: '2026-01-01T00:00:00Z',
        createdBy: 'u1',
        version: 1
      },
      {
        id: 'emp-2',
        employeeCode: 'LHSE-002',
        organizationId: 'LHSE',
        departmentId: 'DEV',
        unitType: 'DEPARTMENT',
        fullNameLo: 'ທ້າວ ຂ',
        employmentStatus: 'ACTIVE',
        accountStatus: 'ACTIVE',
        status: 'ACTIVE',
        createdAt: '2026-01-01T00:00:00Z',
        createdBy: 'u1',
        version: 1
      }
    ];

    const leaveTypes: LeaveTypeRecord[] = [
      {
        id: 'lt-annual',
        organizationId: 'LHSE',
        departmentId: 'ADM-FIN',
        code: 'ANNUAL',
        nameLo: 'ລາພັກປະຈຳປີ',
        nameEn: 'Annual Leave',
        annualEntitlementDays: 15,
        allowPartialDay: true,
        approvalStatus: 'APPROVED',
        status: 'ACTIVE',
        createdAt: '2026-01-01T00:00:00Z',
        createdBy: 'u1',
        version: 1
      }
    ];

    const leaveRequests: LeaveRequestRecord[] = [
      {
        id: 'lr-approved-1',
        organizationId: 'LHSE',
        departmentId: 'ADM-FIN',
        employeeId: 'emp-1',
        leaveTypeId: 'lt-annual',
        startDate: '2026-12-03',
        endDate: '2026-12-05',
        daysRequested: 3,
        isPartialDay: false,
        reason: 'Family travel',
        status: 'APPROVED',
        createdAt: '2026-12-01T00:00:00Z',
        createdBy: 'u1',
        version: 1
      },
      {
        id: 'lr-approved-2',
        organizationId: 'LHSE',
        departmentId: 'DEV',
        employeeId: 'emp-2',
        leaveTypeId: 'lt-annual',
        startDate: '2026-12-04',
        endDate: '2026-12-04',
        daysRequested: 1,
        isPartialDay: false,
        reason: 'Personal errand',
        status: 'APPROVED',
        createdAt: '2026-12-01T00:00:00Z',
        createdBy: 'u2',
        version: 1
      },
      {
        id: 'lr-pending-ignored',
        organizationId: 'LHSE',
        departmentId: 'DEV',
        employeeId: 'emp-2',
        leaveTypeId: 'lt-annual',
        startDate: '2026-12-10',
        endDate: '2026-12-11',
        daysRequested: 2,
        isPartialDay: false,
        reason: 'Pending review',
        status: 'SUBMITTED',
        createdAt: '2026-12-02T00:00:00Z',
        createdBy: 'u2',
        version: 1
      }
    ];

    const holidays: HolidayRecord[] = [
      {
        id: 'hol-1',
        organizationId: 'LHSE',
        departmentId: 'ADM-FIN',
        holidayDate: '2026-12-02',
        nameLo: 'ວັນຊາດ ສປປ ລາວ',
        nameEn: 'Lao National Day',
        calendarScope: 'ORGANIZATION',
        verifiedByHr: true,
        status: 'ACTIVE',
        createdAt: '2026-01-01T00:00:00Z',
        createdBy: 'u1'
      },
      {
        id: 'hol-2',
        organizationId: 'LHSE',
        departmentId: 'ADM-FIN',
        holidayDate: '2026-12-25',
        nameLo: 'ວັນພັກພິເສດ',
        nameEn: 'Special Holiday',
        calendarScope: 'ORGANIZATION',
        verifiedByHr: false,
        status: 'ACTIVE',
        createdAt: '2026-01-01T00:00:00Z',
        createdBy: 'u1'
      }
    ];

    const allDeptsCal = buildLeaveCalendarData({
      year: 2026,
      monthIndex0: 11,
      leaveRequests,
      holidays,
      employees,
      leaveTypes,
      units,
      selectedDepartment: 'ALL',
      verifiedHolidaysOnly: false,
      todayIso: '2026-12-10'
    });

    expect(allDeptsCal.metrics.approvedRequestsInMonth).toBe(2);
    expect(allDeptsCal.metrics.employeesOnLeaveInMonth).toBe(2);
    expect(allDeptsCal.metrics.holidaysInMonth).toBe(2);
    expect(allDeptsCal.metrics.departmentsAffected).toBe(2);
    expect(allDeptsCal.dayEntriesMap['2026-12-04'].leaves).toHaveLength(2);
    expect(allDeptsCal.dayEntriesMap['2026-12-10'].leaves).toHaveLength(0);
    expect(allDeptsCal.dayEntriesMap['2026-12-02'].holidays).toHaveLength(1);

    const devOnlyCal = buildLeaveCalendarData({
      year: 2026,
      monthIndex0: 11,
      leaveRequests,
      holidays,
      employees,
      leaveTypes,
      units,
      selectedDepartment: 'DEV',
      verifiedHolidaysOnly: true,
      todayIso: '2026-12-10'
    });

    expect(devOnlyCal.metrics.approvedRequestsInMonth).toBe(1);
    expect(devOnlyCal.metrics.holidaysInMonth).toBe(1);
    expect(devOnlyCal.dayEntriesMap['2026-12-04'].leaves).toHaveLength(1);
    expect(devOnlyCal.dayEntriesMap['2026-12-25'].holidays).toHaveLength(0);
  });

  it('evaluates biometric and face-recognition device sync & manual retry attempts with zero biometric templates stored', () => {
    const unconfigured = evaluateDeviceSyncAttempt({
      deviceId: 'zk-face-01',
      deviceIdentifier: 'ZK-FACE-01',
      deviceModel: 'ZKTeco SpeedFace V5L',
      modality: 'FACE_RECOGNITION',
      connectionStatus: 'NOT_CONFIGURED',
      syncTrigger: 'MANUAL_SYNC',
      retryCount: 0,
      maxRetries: 3
    });
    expect(unconfigured.status).toBe('FAILED');
    expect(unconfigured.errorCode).toBe('GATEWAY_NOT_CONFIGURED');
    expect(unconfigured.biometricTemplatesCollected).toBe(0);

    const maxRetryBlocked = evaluateDeviceSyncAttempt({
      deviceId: 'zk-face-01',
      deviceIdentifier: 'ZK-FACE-01',
      deviceModel: 'ZKTeco SpeedFace V5L',
      modality: 'FACE_RECOGNITION',
      connectionStatus: 'ONLINE',
      gatewayEndpoint: 'adms://hq-gateway:4370',
      syncTrigger: 'MANUAL_RETRY',
      retryCount: 3,
      maxRetries: 3,
      forceOverride: false
    });
    expect(maxRetryBlocked.status).toBe('FAILED');
    expect(maxRetryBlocked.errorCode).toBe('MAX_RETRIES_EXCEEDED');
    expect(maxRetryBlocked.nextRetryCount).toBe(3);

    const retryWithBufferedBatch = evaluateDeviceSyncAttempt({
      deviceId: 'zk-face-01',
      deviceIdentifier: 'ZK-FACE-01',
      deviceModel: 'ZKTeco SpeedFace V5L',
      modality: 'FACE_RECOGNITION',
      connectionStatus: 'ONLINE',
      gatewayEndpoint: 'adms://hq-gateway:4370',
      syncTrigger: 'MANUAL_RETRY',
      retryCount: 3,
      maxRetries: 3,
      forceOverride: true,
      rawBatchText: '101\t2026-12-10 07:58:00\t1\t0\n101\t2026-12-10 17:02:00\t1\t1\n',
      existingIdempotencyKeys: ['101_2026-12-10_CHECK_IN_2026-12-10T00:58:00.000Z']
    });
    expect(retryWithBufferedBatch.status).toBe('SUCCESS');
    expect(retryWithBufferedBatch.recordsFetched).toBe(2);
    expect(retryWithBufferedBatch.recordsCommitted).toBe(1);
    expect(retryWithBufferedBatch.duplicatesSkipped).toBe(1);
    expect(retryWithBufferedBatch.nextRetryCount).toBe(4);
    expect(retryWithBufferedBatch.biometricTemplatesCollected).toBe(0);
  });

  it('computes departmental leave utilization rates across leave types without double-counting balances', () => {
    const units: OrganizationalUnit[] = [
      {
        id: 'ADM-FIN',
        organizationId: 'LHSE',
        departmentId: 'ADM-FIN',
        code: 'ADM-FIN',
        unitType: 'DEPARTMENT',
        isProvisionalCode: false,
        approvalStatus: 'APPROVED',
        nameLo: 'ບໍລິຫານ-ການເງິນ',
        nameEn: 'Admin & Finance',
        status: 'ACTIVE',
        createdAt: '2026-01-01T00:00:00Z',
        createdBy: 'u1',
        version: 1
      },
      {
        id: 'DEV',
        organizationId: 'LHSE',
        departmentId: 'DEV',
        code: 'DEV',
        unitType: 'DEPARTMENT',
        isProvisionalCode: false,
        approvalStatus: 'APPROVED',
        nameLo: 'ພັດທະນາ',
        nameEn: 'Development',
        status: 'ACTIVE',
        createdAt: '2026-01-01T00:00:00Z',
        createdBy: 'u1',
        version: 1
      }
    ];

    const employees: EmployeeRecord[] = [
      {
        id: 'e1',
        employeeCode: 'LHSE-001',
        organizationId: 'LHSE',
        departmentId: 'ADM-FIN',
        unitType: 'DEPARTMENT',
        fullNameLo: 'ນາງ ກ',
        employmentStatus: 'ACTIVE',
        accountStatus: 'ACTIVE',
        status: 'ACTIVE',
        createdAt: '2026-01-01T00:00:00Z',
        createdBy: 'u1',
        version: 1
      },
      {
        id: 'e2',
        employeeCode: 'LHSE-002',
        organizationId: 'LHSE',
        departmentId: 'ADM-FIN',
        unitType: 'DEPARTMENT',
        fullNameLo: 'ທ້າວ ຂ',
        employmentStatus: 'ACTIVE',
        accountStatus: 'ACTIVE',
        status: 'ACTIVE',
        createdAt: '2026-01-01T00:00:00Z',
        createdBy: 'u1',
        version: 1
      },
      {
        id: 'e3',
        employeeCode: 'LHSE-003',
        organizationId: 'LHSE',
        departmentId: 'DEV',
        unitType: 'DEPARTMENT',
        fullNameLo: 'ນາງ ຄ',
        employmentStatus: 'ACTIVE',
        accountStatus: 'ACTIVE',
        status: 'ACTIVE',
        createdAt: '2026-01-01T00:00:00Z',
        createdBy: 'u1',
        version: 1
      }
    ];

    const leaveTypes: LeaveTypeRecord[] = [
      {
        id: 'lt-annual',
        organizationId: 'LHSE',
        departmentId: 'ADM-FIN',
        code: 'ANNUAL',
        nameLo: 'ລາພັກປະຈຳປີ',
        nameEn: 'Annual Leave',
        annualEntitlementDays: 10,
        allowPartialDay: true,
        approvalStatus: 'APPROVED',
        status: 'ACTIVE',
        createdAt: '2026-01-01T00:00:00Z',
        createdBy: 'u1',
        version: 1
      },
      {
        id: 'lt-sick',
        organizationId: 'LHSE',
        departmentId: 'ADM-FIN',
        code: 'SICK',
        nameLo: 'ລາປ່ວຍ',
        nameEn: 'Sick Leave',
        annualEntitlementDays: 5,
        allowPartialDay: true,
        approvalStatus: 'APPROVED',
        status: 'ACTIVE',
        createdAt: '2026-01-01T00:00:00Z',
        createdBy: 'u1',
        version: 1
      }
    ];

    const leaveRequests: LeaveRequestRecord[] = [
      {
        id: 'lr-1',
        organizationId: 'LHSE',
        departmentId: 'ADM-FIN',
        employeeId: 'e1',
        leaveTypeId: 'lt-annual',
        startDate: '2026-05-10',
        endDate: '2026-05-14',
        daysRequested: 5,
        isPartialDay: false,
        reason: 'Annual trip',
        status: 'APPROVED',
        createdAt: '2026-05-01T00:00:00Z',
        createdBy: 'u1',
        version: 1
      },
      {
        id: 'lr-2',
        organizationId: 'LHSE',
        departmentId: 'DEV',
        employeeId: 'e3',
        leaveTypeId: 'lt-sick',
        startDate: '2026-06-02',
        endDate: '2026-06-03',
        daysRequested: 2,
        isPartialDay: false,
        reason: 'Fever',
        status: 'APPROVED',
        createdAt: '2026-06-01T00:00:00Z',
        createdBy: 'u3',
        version: 1
      },
      {
        id: 'lr-3-pending',
        organizationId: 'LHSE',
        departmentId: 'DEV',
        employeeId: 'e3',
        leaveTypeId: 'lt-annual',
        startDate: '2026-12-15',
        endDate: '2026-12-17',
        daysRequested: 3,
        isPartialDay: false,
        reason: 'Pending annual',
        status: 'SUBMITTED',
        createdAt: '2026-12-01T00:00:00Z',
        createdBy: 'u3',
        version: 1
      }
    ];

    // Balance record mirrors lr-1 (5d used out of 10d) — must NOT double-count 5 + 5 = 10
    const leaveBalances: LeaveBalanceRecord[] = [
      {
        id: 'lb-e1-annual-2026',
        organizationId: 'LHSE',
        departmentId: 'ADM-FIN',
        employeeId: 'e1',
        leaveTypeId: 'lt-annual',
        year: 2026,
        openingBalance: 10,
        accrued: 0,
        used: 5,
        remaining: 5,
        updatedAt: '2026-05-10T00:00:00Z',
        createdBy: 'u1',
        version: 1
      }
    ];

    const approvedOnly = buildDepartmentLeaveUtilization({
      units,
      employees,
      leaveTypes,
      leaveRequests,
      leaveBalances,
      selectedYear: 2026,
      includePending: false,
      lang: 'en'
    });

    const adm = approvedOnly.rows.find((r) => r.departmentId === 'ADM-FIN')!;
    const dev = approvedOnly.rows.find((r) => r.departmentId === 'DEV')!;

    // ADM-FIN has 2 staff: ANNUAL pool = 20d, used = 5d (not 10d!) -> 25%; SICK pool = 10d, used = 0 -> 0%
    expect(adm.byType['lt-annual'].usedDays).toBe(5);
    expect(adm.byType['lt-annual'].entitledDays).toBe(20);
    expect(adm.byType['lt-annual'].utilizationRatePct).toBe(25);
    expect(adm['rate_lt-annual']).toBe(25);
    expect(adm.overallUtilizationRate).toBe(16.7); // 5 / 30

    // DEV has 1 staff: ANNUAL = 0/10 (0%), SICK = 2/5 (40%) -> overall 2 / 15 = 13.3%
    expect(dev.byType['lt-sick'].utilizationRatePct).toBe(40);
    expect(dev.byType['lt-annual'].utilizationRatePct).toBe(0);
    expect(dev.overallUtilizationRate).toBe(13.3);

    // Including pending adds lr-3-pending (3d) to DEV ANNUAL -> 3/10 = 30%
    const withPending = buildDepartmentLeaveUtilization({
      units,
      employees,
      leaveTypes,
      leaveRequests,
      leaveBalances,
      selectedDepartment: 'DEV',
      selectedYear: 2026,
      includePending: true,
      lang: 'en'
    });
    expect(withPending.rows).toHaveLength(1);
    expect(withPending.rows[0].byType['lt-annual'].usedDays).toBe(3);
    expect(withPending.rows[0].byType['lt-annual'].utilizationRatePct).toBe(30);
    expect(withPending.rows[0].overallUtilizationRate).toBe(33.3); // 5 / 15
  });

  it('computes departmental budget vs actual expenditure with deduplication, committed toggle, and payroll confidentiality gating', () => {
    const units: OrganizationalUnit[] = [
      {
        id: 'ADM-FIN',
        organizationId: 'LHSE',
        departmentId: 'ADM-FIN',
        code: 'ADM-FIN',
        unitType: 'DEPARTMENT',
        isProvisionalCode: false,
        approvalStatus: 'APPROVED',
        nameLo: 'ບໍລິຫານ-ການເງິນ',
        nameEn: 'Admin & Finance',
        status: 'ACTIVE',
        createdAt: '2026-01-01T00:00:00Z',
        createdBy: 'u1',
        version: 1
      },
      {
        id: 'DEV',
        organizationId: 'LHSE',
        departmentId: 'DEV',
        code: 'DEV',
        unitType: 'DEPARTMENT',
        isProvisionalCode: false,
        approvalStatus: 'APPROVED',
        nameLo: 'ພັດທະນາ',
        nameEn: 'Development',
        status: 'ACTIVE',
        createdAt: '2026-01-01T00:00:00Z',
        createdBy: 'u1',
        version: 1
      },
      {
        id: 'AUDIT',
        organizationId: 'LHSE',
        departmentId: 'AUDIT',
        code: 'AUDIT',
        unitType: 'DEPARTMENT',
        isProvisionalCode: false,
        approvalStatus: 'APPROVED',
        nameLo: 'ກວດສອບພາຍໃນ',
        nameEn: 'Internal Audit',
        status: 'ACTIVE',
        createdAt: '2026-01-01T00:00:00Z',
        createdBy: 'u1',
        version: 1
      }
    ];

    const departmentBudgets: DepartmentBudgetRecord[] = [
      {
        id: 'dbud-ADM-FIN-2026',
        organizationId: 'LHSE',
        departmentId: 'ADM-FIN',
        fiscalYear: 2026,
        procurementBudgetLak: 100_000_000,
        travelAndOpsBudgetLak: 50_000_000,
        payrollBudgetLak: 200_000_000,
        totalBudgetLak: 350_000_000,
        status: 'ACTIVE',
        createdAt: '2026-01-01T00:00:00Z',
        createdBy: 'u1',
        version: 1
      },
      {
        id: 'dbud-DEV-2026',
        organizationId: 'LHSE',
        departmentId: 'DEV',
        fiscalYear: 2026,
        procurementBudgetLak: 40_000_000,
        travelAndOpsBudgetLak: 10_000_000,
        payrollBudgetLak: 0,
        totalBudgetLak: 50_000_000,
        status: 'ACTIVE',
        createdAt: '2026-01-01T00:00:00Z',
        createdBy: 'u1',
        version: 1
      }
    ];

    const purchaseRequests: PurchaseRequestRecord[] = [
      {
        id: 'pr-1',
        organizationId: 'LHSE',
        departmentId: 'ADM-FIN',
        prNumber: 'PR-2026-001',
        poNumber: 'PO-2026-001',
        purpose: 'Servers & UPS',
        requiredDate: '2026-03-10',
        estimatedTotalLak: 80_000_000,
        status: 'PO_ISSUED',
        createdAt: '2026-03-01T00:00:00Z',
        createdBy: 'u1',
        version: 1
      },
      {
        id: 'pr-2',
        organizationId: 'LHSE',
        departmentId: 'DEV',
        prNumber: 'PR-2026-002',
        purpose: 'Field Survey Drone',
        requiredDate: '2026-04-15',
        estimatedTotalLak: 45_000_000,
        status: 'APPROVED',
        createdAt: '2026-04-01T00:00:00Z',
        createdBy: 'u2',
        version: 1
      }
    ];

    const businessTrips: BusinessTripRecord[] = [
      {
        id: 'bt-1',
        organizationId: 'LHSE',
        departmentId: 'ADM-FIN',
        leadEmployeeId: 'e1',
        purpose: 'Site inspection',
        destination: 'Luang Prabang',
        departureDate: '2026-05-05',
        returnDate: '2026-05-08',
        estimatedBudgetLak: 12_000_000,
        actualExpensesLak: 10_000_000,
        status: 'COMPLETED',
        createdAt: '2026-05-01T00:00:00Z',
        createdBy: 'u1',
        version: 1
      },
      {
        id: 'bt-2',
        organizationId: 'LHSE',
        departmentId: 'DEV',
        leadEmployeeId: 'e2',
        purpose: 'Power plant survey',
        destination: 'Khammouane',
        departureDate: '2026-06-10',
        returnDate: '2026-06-12',
        estimatedBudgetLak: 15_000_000,
        advanceAmountLak: 10_000_000,
        status: 'APPROVED',
        createdAt: '2026-06-01T00:00:00Z',
        createdBy: 'u2',
        version: 1
      }
    ];

    const trainingEnrollments: TrainingEnrollmentRecord[] = [
      {
        id: 'tr-1',
        organizationId: 'LHSE',
        departmentId: 'ADM-FIN',
        employeeId: 'e1',
        courseTitleLo: 'IFRS Finance',
        courseTitleEn: 'IFRS Finance',
        costLak: 5_000_000,
        completionDate: '2026-04-20',
        status: 'COMPLETED',
        createdAt: '2026-04-01T00:00:00Z',
        createdBy: 'u1',
        version: 1
      }
    ];

    const benefitRequests: BenefitRequestRecord[] = [
      {
        id: 'ben-1',
        organizationId: 'LHSE',
        departmentId: 'ADM-FIN',
        employeeId: 'e1',
        benefitTypeCode: 'MEDICAL',
        titleLo: 'Medical',
        titleEn: 'Medical',
        amountLak: 5_000_000,
        status: 'APPROVED',
        createdAt: '2026-05-15T00:00:00Z',
        createdBy: 'u1',
        version: 1
      }
    ];

    const assets: AssetRecord[] = [
      {
        id: 'ast-dup-po',
        organizationId: 'LHSE',
        departmentId: 'ADM-FIN',
        assetCode: 'AST-001',
        name: 'Server Rack from PR-2026-001',
        category: 'IT',
        acquisitionDate: '2026-03-20',
        acquisitionCostLak: 80_000_000,
        goodsReceiptRef: 'PO-2026-001', // Should NOT double-count pr-1
        status: 'IN_USE',
        createdAt: '2026-03-20T00:00:00Z',
        createdBy: 'u1',
        version: 1
      },
      {
        id: 'ast-direct',
        organizationId: 'LHSE',
        departmentId: 'ADM-FIN',
        assetCode: 'AST-002',
        name: 'Direct Printer Purchase',
        category: 'OFFICE',
        acquisitionDate: '2026-06-01',
        acquisitionCostLak: 10_000_000,
        status: 'AVAILABLE',
        createdAt: '2026-06-01T00:00:00Z',
        createdBy: 'u1',
        version: 1
      }
    ];

    const contracts: ContractRecord[] = [
      {
        id: 'con-dup-pr',
        organizationId: 'LHSE',
        departmentId: 'ADM-FIN',
        contractNumber: 'CON-001',
        title: 'Server Supply',
        contractType: 'PROCUREMENT',
        counterpartyName: 'Tech Lao',
        valueLak: 80_000_000,
        effectiveDate: '2026-03-05',
        expiryDate: '2026-12-31',
        procurementRef: 'PR-2026-001', // Should NOT double-count pr-1
        status: 'ACTIVE',
        createdAt: '2026-03-05T00:00:00Z',
        createdBy: 'u1',
        version: 1
      },
      {
        id: 'con-direct',
        organizationId: 'LHSE',
        departmentId: 'ADM-FIN',
        contractNumber: 'CON-002',
        title: 'Audit Retainer',
        contractType: 'SERVICE',
        counterpartyName: 'Lao Advisory',
        valueLak: 20_000_000,
        effectiveDate: '2026-02-01',
        expiryDate: '2026-12-31',
        status: 'ACTIVE',
        createdAt: '2026-02-01T00:00:00Z',
        createdBy: 'u1',
        version: 1
      }
    ];

    const payrollRecords: PayrollRecordItem[] = [
      {
        id: 'pay-1',
        organizationId: 'LHSE',
        departmentId: 'ADM-FIN',
        employeeId: 'e1',
        periodCode: '2026-05',
        baseSalaryLak: 150_000_000,
        allowancesLak: 10_000_000,
        approvedOtLak: 0,
        bonusesLak: 0,
        grossEarningsLak: 160_000_000,
        deductionsLak: 0,
        taxLak: 10_000_000,
        socialSecurityLak: 5_000_000,
        netSalaryLak: 145_000_000,
        status: 'PAID',
        createdAt: '2026-05-28T00:00:00Z',
        createdBy: 'u1',
        version: 1
      }
    ];

    // Case 1: Executive with sensitive view & payroll included + committed included
    const execWithPayroll = buildDepartmentBudgetTracking({
      units,
      departmentBudgets,
      purchaseRequests,
      contracts,
      businessTrips,
      trainingEnrollments,
      benefitRequests,
      assets,
      payrollRecords,
      canViewSensitive: true,
      includePayroll: true,
      includeCommitted: true,
      fiscalYear: 2026,
      lang: 'en'
    });

    const admExec = execWithPayroll.rows.find((r) => r.departmentId === 'ADM-FIN')!;
    const devExec = execWithPayroll.rows.find((r) => r.departmentId === 'DEV')!;
    const auditExec = execWithPayroll.rows.find((r) => r.departmentId === 'AUDIT')!;

    // ADM-FIN: allocated 350M; procurement 80M; ops/travel/training/benefit/non-PR asset = 10M + 5M + 5M + 10M = 30M;
    // payroll 160M; committed non-PR contract = 20M -> actual 270M, tracked 290M, variance +60M (82.9% ON_TRACK)
    expect(admExec.allocatedBudgetLak).toBe(350_000_000);
    expect(admExec.procurementActualLak).toBe(80_000_000);
    expect(admExec.travelOpsAssetsActualLak).toBe(30_000_000);
    expect(admExec.payrollActualLak).toBe(160_000_000);
    expect(admExec.committedLak).toBe(20_000_000);
    expect(admExec.actualExpenditureLak).toBe(270_000_000);
    expect(admExec.trackedSpendLak).toBe(290_000_000);
    expect(admExec.status).toBe('ON_TRACK');

    // DEV: allocated 50M; actual travel advance 10M; committed = PR 45M + remaining trip est 5M = 50M; tracked 60M -> OVER_BUDGET
    expect(devExec.allocatedBudgetLak).toBe(50_000_000);
    expect(devExec.actualExpenditureLak).toBe(10_000_000);
    expect(devExec.committedLak).toBe(50_000_000);
    expect(devExec.trackedSpendLak).toBe(60_000_000);
    expect(devExec.varianceLak).toBe(-10_000_000);
    expect(devExec.status).toBe('OVER_BUDGET');

    // AUDIT: no budget configured
    expect(auditExec.status).toBe('NO_BUDGET');
    expect(execWithPayroll.summary.overBudgetCount).toBe(1);
    expect(execWithPayroll.summary.configuredDeptCount).toBe(2);

    // Case 2: Non-sensitive user must NEVER see payroll spend or payroll budget ceiling even if includePayroll is true
    const restrictedOpsOnly = buildDepartmentBudgetTracking({
      units,
      departmentBudgets,
      purchaseRequests,
      contracts,
      businessTrips,
      trainingEnrollments,
      benefitRequests,
      assets,
      payrollRecords,
      canViewSensitive: false,
      includePayroll: true,
      includeCommitted: true,
      fiscalYear: 2026,
      lang: 'en'
    });
    const admRestricted = restrictedOpsOnly.rows.find((r) => r.departmentId === 'ADM-FIN')!;
    // Operating budget only = 100M + 50M = 150M; spend = 80M + 30M + 20M committed = 130M (86.7% -> NEAR_LIMIT)
    expect(admRestricted.allocatedBudgetLak).toBe(150_000_000);
    expect(admRestricted.payrollActualLak).toBe(0);
    expect(admRestricted.trackedSpendLak).toBe(130_000_000);
    expect(admRestricted.status).toBe('NEAR_LIMIT');

    // Case 3: Actual-only mode excludes committed PRs & contracts
    const actualOnly = buildDepartmentBudgetTracking({
      units,
      departmentBudgets,
      purchaseRequests,
      contracts,
      businessTrips,
      trainingEnrollments,
      benefitRequests,
      assets,
      payrollRecords,
      canViewSensitive: false,
      includePayroll: false,
      includeCommitted: false,
      selectedDepartment: 'DEV',
      fiscalYear: 2026,
      lang: 'en'
    });
    expect(actualOnly.rows).toHaveLength(1);
    expect(actualOnly.rows[0].trackedSpendLak).toBe(10_000_000);
    expect(actualOnly.rows[0].status).toBe('ON_TRACK');
  });

  it('normalizes evaluation cycle labels and computes chronological quarterly KPI trends across departments', () => {
    expect(normalizeQuarterCycle('2025-Q4', 'QUARTERLY').key).toBe('2025-Q4');
    expect(normalizeQuarterCycle('Q1 2026', 'QUARTERLY').key).toBe('2026-Q1');
    expect(normalizeQuarterCycle('2026-05', 'MONTHLY').key).toBe('2026-Q2');
    expect(normalizeQuarterCycle('H1 2026', 'SEMIANNUAL').key).toBe('2026-Q2');

    const units: OrganizationalUnit[] = [
      {
        id: 'ADM-FIN',
        organizationId: 'LHSE',
        departmentId: 'ADM-FIN',
        code: 'ADM-FIN',
        unitType: 'DEPARTMENT',
        isProvisionalCode: false,
        approvalStatus: 'APPROVED',
        nameLo: 'ບໍລິຫານ-ການເງິນ',
        nameEn: 'Admin & Finance',
        status: 'ACTIVE',
        createdAt: '2026-01-01T00:00:00Z',
        createdBy: 'u1',
        version: 1
      },
      {
        id: 'DEV',
        organizationId: 'LHSE',
        departmentId: 'DEV',
        code: 'DEV',
        unitType: 'DEPARTMENT',
        isProvisionalCode: false,
        approvalStatus: 'APPROVED',
        nameLo: 'ພັດທະນາ',
        nameEn: 'Development',
        status: 'ACTIVE',
        createdAt: '2026-01-01T00:00:00Z',
        createdBy: 'u1',
        version: 1
      }
    ];

    const kpiEvaluations: KpiEvaluationRecord[] = [
      {
        id: 'k-adm-2025q4',
        organizationId: 'LHSE',
        departmentId: 'ADM-FIN',
        employeeId: 'e1',
        cycleType: 'QUARTERLY',
        cycleLabel: '2025-Q4',
        indicators: [],
        weightedScore: 80,
        status: 'FINAL_APPROVED',
        createdAt: '2025-12-20T00:00:00Z',
        createdBy: 'u1',
        version: 1
      },
      {
        id: 'k-adm-2026q1-a',
        organizationId: 'LHSE',
        departmentId: 'ADM-FIN',
        employeeId: 'e1',
        cycleType: 'QUARTERLY',
        cycleLabel: 'Q1 2026',
        indicators: [],
        weightedScore: 84,
        status: 'FINAL_APPROVED',
        createdAt: '2026-03-25T00:00:00Z',
        createdBy: 'u1',
        version: 1
      },
      {
        id: 'k-adm-2026q1-b',
        organizationId: 'LHSE',
        departmentId: 'ADM-FIN',
        employeeId: 'e2',
        cycleType: 'QUARTERLY',
        cycleLabel: '2026-Q1',
        indicators: [],
        weightedScore: 88,
        status: 'SUPERVISOR_REVIEW',
        createdAt: '2026-03-26T00:00:00Z',
        createdBy: 'u1',
        version: 1
      },
      {
        id: 'k-dev-2026q1',
        organizationId: 'LHSE',
        departmentId: 'DEV',
        employeeId: 'e3',
        cycleType: 'QUARTERLY',
        cycleLabel: '2026-Q1',
        indicators: [],
        weightedScore: 78,
        status: 'FINAL_APPROVED',
        createdAt: '2026-03-27T00:00:00Z',
        createdBy: 'u2',
        version: 1
      },
      {
        id: 'k-dev-2026q2-monthly',
        organizationId: 'LHSE',
        departmentId: 'DEV',
        employeeId: 'e3',
        cycleType: 'MONTHLY',
        cycleLabel: '2026-05',
        indicators: [],
        weightedScore: 90,
        status: 'FINAL_APPROVED',
        createdAt: '2026-05-30T00:00:00Z',
        createdBy: 'u2',
        version: 1
      },
      {
        id: 'k-draft-ignored',
        organizationId: 'LHSE',
        departmentId: 'DEV',
        employeeId: 'e3',
        cycleType: 'QUARTERLY',
        cycleLabel: '2026-Q2',
        indicators: [],
        weightedScore: 10,
        status: 'DRAFT',
        createdAt: '2026-06-01T00:00:00Z',
        createdBy: 'u2',
        version: 1
      }
    ];

    const allActive = buildDepartmentalKpiTrends({
      units,
      kpiEvaluations,
      selectedDepartment: 'ALL',
      selectedYear: 'ALL',
      finalApprovedOnly: false,
      lang: 'en'
    });

    // Chronological order: 2025-Q4 -> 2026-Q1 -> 2026-Q2
    expect(allActive.points.map((p) => p.quarterKey)).toEqual([
      '2025-Q4',
      '2026-Q1',
      '2026-Q2'
    ]);
    expect(allActive.availableYears).toEqual([2026, 2025]);
    expect(allActive.points[0]['ADM-FIN']).toBe(80);
    expect(allActive.points[1]['ADM-FIN']).toBe(86); // (84 + 88) / 2
    expect(allActive.points[1]['DEV']).toBe(78);
    expect(allActive.points[1].orgAvg).toBe(83.3); // (84 + 88 + 78) / 3
    expect(allActive.points[2]['DEV']).toBe(90); // Draft (10) ignored

    const admSeries = allActive.departmentSeries.find((s) => s.departmentId === 'ADM-FIN')!;
    const devSeries = allActive.departmentSeries.find((s) => s.departmentId === 'DEV')!;
    expect(admSeries.delta).toBe(6); // 86 - 80
    expect(devSeries.delta).toBe(12); // 90 - 78
    expect(allActive.summary.topDepartmentCode).toBe('DEV');
    expect(allActive.summary.topDepartmentScore).toBe(90);

    // Final approved only filter drops 88 (SUPERVISOR_REVIEW) -> 2026-Q1 ADM-FIN = 84
    const approvedOnly = buildDepartmentalKpiTrends({
      units,
      kpiEvaluations,
      selectedDepartment: 'ADM-FIN',
      selectedYear: 2026,
      finalApprovedOnly: true,
      lang: 'en'
    });
    expect(approvedOnly.points).toHaveLength(1);
    expect(approvedOnly.points[0]['ADM-FIN']).toBe(84);
    expect(approvedOnly.departmentSeries).toHaveLength(1);
  });

  it('evaluates certification expiry windows and builds the employee skills matrix with training cert deduplication', () => {
    expect(evaluateCertificationStatus('2026-12-01', '2026-12-10')).toEqual({
      health: 'EXPIRED',
      daysRemaining: -9
    });
    expect(evaluateCertificationStatus('2027-01-15', '2026-12-10')).toEqual({
      health: 'EXPIRING_SOON',
      daysRemaining: 36
    });
    expect(evaluateCertificationStatus('2027-06-01', '2026-12-10')).toEqual({
      health: 'VALID',
      daysRemaining: 173
    });
    expect(evaluateCertificationStatus('', '2026-12-10')).toEqual({
      health: 'NO_EXPIRY',
      daysRemaining: null
    });

    const employees: EmployeeRecord[] = [
      {
        id: 'e1',
        employeeCode: 'LHSE-001',
        organizationId: 'LHSE',
        departmentId: 'ADM-FIN',
        unitType: 'DEPARTMENT',
        fullNameLo: 'ນາງ ກ',
        employmentStatus: 'ACTIVE',
        accountStatus: 'ACTIVE',
        status: 'ACTIVE',
        createdAt: '2026-01-01T00:00:00Z',
        createdBy: 'u1',
        version: 1
      },
      {
        id: 'e2',
        employeeCode: 'LHSE-002',
        organizationId: 'LHSE',
        departmentId: 'DEV',
        unitType: 'DEPARTMENT',
        fullNameLo: 'ທ້າວ ຂ',
        employmentStatus: 'ACTIVE',
        accountStatus: 'ACTIVE',
        status: 'ACTIVE',
        createdAt: '2026-01-01T00:00:00Z',
        createdBy: 'u1',
        version: 1
      }
    ];

    const skills: EmployeeSkillRecord[] = [
      {
        id: 'sk-1',
        organizationId: 'LHSE',
        departmentId: 'ADM-FIN',
        employeeId: 'e1',
        skillName: 'IFRS Accounting',
        category: 'FINANCE_AUDIT',
        proficiencyLevel: 4,
        targetLevel: 3,
        certified: true,
        certificationName: 'CPA Lao',
        certificateNumber: 'CERT-IFRS-01',
        issuedDate: '2025-01-10',
        expiryDate: '2027-01-15', // EXPIRING_SOON (36 days)
        status: 'ACTIVE',
        verifiedBy: 'u1',
        createdAt: '2026-01-01T00:00:00Z',
        createdBy: 'u1',
        version: 1
      },
      {
        id: 'sk-2',
        organizationId: 'LHSE',
        departmentId: 'DEV',
        employeeId: 'e2',
        skillName: 'SCADA Telemetry',
        category: 'TECHNICAL',
        proficiencyLevel: 2,
        targetLevel: 4, // Gap
        certified: true,
        certificationName: 'SCADA Operator',
        certificateNumber: 'CERT-SCADA-99',
        issuedDate: '2024-01-01',
        expiryDate: '2026-12-01', // EXPIRED (-9 days)
        status: 'ACTIVE',
        createdAt: '2026-01-01T00:00:00Z',
        createdBy: 'u1',
        version: 1
      },
      {
        id: 'sk-archived',
        organizationId: 'LHSE',
        departmentId: 'DEV',
        employeeId: 'e2',
        skillName: 'Legacy Tool',
        category: 'TECHNICAL',
        proficiencyLevel: 1,
        certified: false,
        status: 'ARCHIVED',
        createdAt: '2025-01-01T00:00:00Z',
        createdBy: 'u1',
        version: 1
      }
    ];

    const trainingEnrollments: TrainingEnrollmentRecord[] = [
      {
        id: 'tr-dup',
        organizationId: 'LHSE',
        departmentId: 'ADM-FIN',
        employeeId: 'e1',
        courseTitleLo: 'IFRS Workshop',
        courseTitleEn: 'IFRS Workshop',
        certificateNumber: 'CERT-IFRS-01', // Duplicate cert number for e1 -> deduplicated
        certificateExpiry: '2027-01-15',
        status: 'COMPLETED',
        createdAt: '2026-02-01T00:00:00Z',
        createdBy: 'u1',
        version: 1
      },
      {
        id: 'tr-unique',
        organizationId: 'LHSE',
        departmentId: 'DEV',
        employeeId: 'e2',
        courseTitleLo: 'High Voltage Safety',
        courseTitleEn: 'High Voltage Safety',
        certificateNumber: 'CERT-HV-2026',
        certificateExpiry: '2027-09-01', // VALID
        completionDate: '2026-09-01',
        status: 'COMPLETED',
        createdAt: '2026-09-01T00:00:00Z',
        createdBy: 'u1',
        version: 1
      }
    ];

    const full = buildSkillsMatrixData({
      employees,
      skills,
      trainingEnrollments,
      todayIso: '2026-12-10'
    });

    expect(full.skillColumns).toHaveLength(2); // ARCHIVED excluded
    expect(full.summary.mappedEmployeesCount).toBe(2);
    expect(full.summary.avgProficiency).toBe(3); // (4 + 2) / 2
    expect(full.summary.skillGapCount).toBe(1);
    expect(full.summary.expiringSoonCertsCount).toBe(1);
    expect(full.summary.expiredCertsCount).toBe(1);
    expect(full.summary.activeCertsCount).toBe(1);
    // Unified certs: CERT-IFRS-01 (deduped), CERT-SCADA-99, CERT-HV-2026 -> 3 total, sorted EXPIRED first
    expect(full.certifications).toHaveLength(3);
    expect(full.certifications.map((c) => c.health)).toEqual([
      'EXPIRED',
      'EXPIRING_SOON',
      'VALID'
    ]);

    const gapOnly = buildSkillsMatrixData({
      employees,
      skills,
      trainingEnrollments,
      certFilter: 'GAP',
      todayIso: '2026-12-10'
    });
    expect(gapOnly.rows).toHaveLength(1);
    expect(gapOnly.rows[0].employee.id).toBe('e2');
  });
});
