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
  AttendanceDeviceRecord,
  BenefitRequestRecord,
  BusinessTripRecord,
  ContractRecord,
  DepartmentBudgetRecord,
  DeviceSyncLogRecord,
  EmployeeRecord,
  EmployeeSkillRecord,
  HolidayRecord,
  KpiEvaluationRecord,
  KpiWeightConfigRecord,
  LeaveBalanceRecord,
  LeaveRequestRecord,
  LeaveTypeRecord,
  OrganizationalUnit,
  PayrollRecordItem,
  PurchaseRequestRecord,
  ReportingRelationship,
  TrainingEnrollmentRecord,
  UserProfile,
  VehicleBookingRecord
} from '../../src/types/enterprise.ts';
import { LHSE_HQ_GEOFENCE_DEFAULT, computeHaversineMeters, formatDecimalToDms, parseDmsPair } from '../../src/utils/geofence.ts';
import { buildOrgHierarchyTree, countSubtreeEmployees } from '../../src/utils/orgTree.ts';
import {
  buildCalendarWeeks,
  buildLeaveCalendarData,
  buildMonthlyLeaveTrends,
  classifyLeaveCategory,
  doesDateFallInLeaveRange
} from '../../src/utils/leaveCalendar.ts';
import { buildDepartmentLeaveUtilization } from '../../src/utils/leaveUtilization.ts';
import { buildDepartmentBudgetTracking } from '../../src/utils/budgetTracking.ts';
import { buildDepartmentalKpiTrends, normalizeQuarterCycle } from '../../src/utils/kpiTrends.ts';
import {
  buildKpiEvaluationScorecards,
  clampScorePct,
  classifyKpiScore
} from '../../src/utils/kpiScorecards.ts';
import {
  KPI_WEIGHT_PRESETS,
  autoBalanceWeights,
  computeTotalWeight,
  computeWeightedKpiScore,
  getDefaultKpiMetrics,
  getKpiWeightConfigDocId,
  resolveActiveKpiWeightConfig,
  sanitizeKpiWeightConfigPayload,
  validateKpiWeightConfig
} from '../../src/utils/kpiWeightConfig.ts';
import { buildKpiEvaluationsCsvExport } from '../../src/utils/kpiExport.ts';
import { buildSkillsMatrixData, evaluateCertificationStatus } from '../../src/utils/skillsMatrix.ts';
import {
  buildDepartmentSummaryPrintHtml,
  buildDepartmentSummaryReportData,
  escapeHtml,
  generateDepartmentReportReference,
  getDefaultSignatories,
  getLhseOfficialSealSvg
} from '../../src/utils/departmentSummaryReport.ts';
import {
  buildBiometricSyncMonitorSnapshot,
  formatRelativeAge,
  resolveDeviceModality
} from '../../src/utils/biometricSyncMonitor.ts';
import {
  buildHrmSubmenuPreviewRecords,
  buildModuleHubCatalog,
  type ModuleHubInput
} from '../../src/utils/moduleHubCatalog.ts';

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

  it('supports quick filter tabs (Annual, Sick, Unpaid, Public Holidays) with multi-toggle and live monthly counts', () => {
    expect(classifyLeaveCategory({ code: 'ANNUAL', nameEn: 'Annual Leave', nameLo: 'ລາພັກປະຈຳປີ', isPaid: true })).toBe('ANNUAL');
    expect(classifyLeaveCategory({ code: 'SICK', nameEn: 'Sick Leave', nameLo: 'ລາປ່ວຍ', isPaid: true })).toBe('SICK');
    expect(classifyLeaveCategory({ code: 'CUSTOM_LWOP', nameEn: 'Special Leave', nameLo: 'ລາພັກ', isPaid: false })).toBe('UNPAID');
    expect(classifyLeaveCategory({ code: 'MATERNITY', nameEn: 'Maternity Leave', nameLo: 'ລາເກີດລູກ', isPaid: true })).toBe('OTHER');

    const units: OrganizationalUnit[] = [
      {
        id: 'ADM-FIN',
        organizationId: 'LHSE',
        departmentId: 'ADM-FIN',
        code: 'ADM-FIN',
        unitType: 'DEPARTMENT',
        isProvisionalCode: false,
        approvalStatus: 'APPROVED',
        nameLo: 'ພະແນກບໍລິຫານ',
        nameEn: 'Admin',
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
        fullNameLo: 'ທ້າວ ກ',
        fullNameEn: 'Staff A',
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
        isPaid: true,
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
        annualEntitlementDays: 30,
        allowPartialDay: true,
        isPaid: true,
        approvalStatus: 'APPROVED',
        status: 'ACTIVE',
        createdAt: '2026-01-01T00:00:00Z',
        createdBy: 'u1',
        version: 1
      },
      {
        id: 'lt-unpaid',
        organizationId: 'LHSE',
        departmentId: 'ADM-FIN',
        code: 'UNPAID',
        nameLo: 'ລາພັກບໍ່ຮັບເງິນເດືອນ',
        nameEn: 'Unpaid Leave',
        annualEntitlementDays: 30,
        allowPartialDay: false,
        isPaid: false,
        approvalStatus: 'APPROVED',
        status: 'ACTIVE',
        createdAt: '2026-01-01T00:00:00Z',
        createdBy: 'u1',
        version: 1
      }
    ];

    const leaveRequests: LeaveRequestRecord[] = [
      {
        id: 'lr-a',
        organizationId: 'LHSE',
        departmentId: 'ADM-FIN',
        employeeId: 'emp-1',
        leaveTypeId: 'lt-annual',
        startDate: '2026-12-03',
        endDate: '2026-12-03',
        daysRequested: 1,
        isPartialDay: false,
        reason: 'Trip',
        status: 'APPROVED',
        createdAt: '2026-12-01T00:00:00Z',
        createdBy: 'u1',
        version: 1
      },
      {
        id: 'lr-s',
        organizationId: 'LHSE',
        departmentId: 'ADM-FIN',
        employeeId: 'emp-1',
        leaveTypeId: 'lt-sick',
        startDate: '2026-12-08',
        endDate: '2026-12-08',
        daysRequested: 1,
        isPartialDay: false,
        reason: 'Clinic visit',
        status: 'APPROVED',
        createdAt: '2026-12-01T00:00:00Z',
        createdBy: 'u1',
        version: 1
      },
      {
        id: 'lr-u',
        organizationId: 'LHSE',
        departmentId: 'ADM-FIN',
        employeeId: 'emp-1',
        leaveTypeId: 'lt-unpaid',
        startDate: '2026-12-15',
        endDate: '2026-12-15',
        daysRequested: 1,
        isPartialDay: false,
        reason: 'Personal',
        status: 'APPROVED',
        createdAt: '2026-12-01T00:00:00Z',
        createdBy: 'u1',
        version: 1
      }
    ];

    const holidays: HolidayRecord[] = [
      {
        id: 'hol-nat',
        organizationId: 'LHSE',
        departmentId: 'ADM-FIN',
        holidayDate: '2026-12-02',
        nameLo: 'ວັນຊາດ ສປປ ລາວ',
        nameEn: 'Lao National Day',
        calendarScope: 'PUBLIC',
        verifiedByHr: true,
        status: 'ACTIVE',
        createdAt: '2026-01-01T00:00:00Z',
        createdBy: 'u1'
      }
    ];

    const baseArgs = {
      year: 2026,
      monthIndex0: 11,
      leaveRequests,
      holidays,
      employees,
      leaveTypes,
      units,
      todayIso: '2026-12-10'
    };

    const sickOnly = buildLeaveCalendarData({ ...baseArgs, quickFilters: ['SICK'] });
    expect(sickOnly.quickFilterCounts).toEqual({ ANNUAL: 1, SICK: 1, UNPAID: 1, PUBLIC_HOLIDAYS: 1 });
    expect(sickOnly.metrics.approvedRequestsInMonth).toBe(1);
    expect(sickOnly.monthLeaves[0].request.id).toBe('lr-s');
    expect(sickOnly.metrics.holidaysInMonth).toBe(0);

    const holidaysOnly = buildLeaveCalendarData({ ...baseArgs, quickFilters: ['PUBLIC_HOLIDAYS'] });
    expect(holidaysOnly.metrics.approvedRequestsInMonth).toBe(0);
    expect(holidaysOnly.metrics.holidaysInMonth).toBe(1);

    const annualAndHolidays = buildLeaveCalendarData({
      ...baseArgs,
      quickFilters: ['ANNUAL', 'PUBLIC_HOLIDAYS']
    });
    expect(annualAndHolidays.metrics.approvedRequestsInMonth).toBe(1);
    expect(annualAndHolidays.monthLeaves[0].request.id).toBe('lr-a');
    expect(annualAndHolidays.metrics.holidaysInMonth).toBe(1);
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

  it('classifies KPI scorecard thresholds, clamps fill percentages, and computes departmental KPI scorecards', () => {
    expect(classifyKpiScore(null)).toBe('NO_DATA');
    expect(classifyKpiScore(91.2)).toBe('EXCELLENT');
    expect(classifyKpiScore(80)).toBe('ON_TARGET');
    expect(classifyKpiScore(68.5)).toBe('NEEDS_ATTENTION');
    expect(classifyKpiScore(54)).toBe('CRITICAL');

    expect(clampScorePct(null)).toBe(0);
    expect(clampScorePct(-12)).toBe(0);
    expect(clampScorePct(118.4)).toBe(100);
    expect(clampScorePct(86.46)).toBe(86.5);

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
        id: 'sc-1',
        organizationId: 'LHSE',
        departmentId: 'ADM-FIN',
        employeeId: 'e1',
        cycleType: 'QUARTERLY',
        cycleLabel: '2026-Q1',
        indicators: [],
        weightedScore: 82,
        status: 'FINAL_APPROVED',
        createdAt: '2026-03-20T00:00:00Z',
        createdBy: 'u1',
        version: 1
      },
      {
        id: 'sc-2',
        organizationId: 'LHSE',
        departmentId: 'ADM-FIN',
        employeeId: 'e1',
        cycleType: 'QUARTERLY',
        cycleLabel: '2026-Q2',
        indicators: [],
        weightedScore: 89,
        status: 'FINAL_APPROVED',
        createdAt: '2026-06-20T00:00:00Z',
        createdBy: 'u1',
        version: 1
      },
      {
        id: 'sc-3',
        organizationId: 'LHSE',
        departmentId: 'DEV',
        employeeId: 'e2',
        cycleType: 'QUARTERLY',
        cycleLabel: '2026-Q2',
        indicators: [],
        weightedScore: 71,
        status: 'SUPERVISOR_REVIEW',
        createdAt: '2026-06-22T00:00:00Z',
        createdBy: 'u2',
        version: 1
      }
    ];

    const allResult = buildKpiEvaluationScorecards({
      units,
      kpiEvaluations,
      selectedDepartment: 'ALL',
      finalApprovedOnly: false,
      lang: 'en'
    });

    expect(allResult.scorecards).toHaveLength(2);
    // Ranked descending by latestScore: ADM-FIN (89) then DEV (71)
    expect(allResult.scorecards[0].departmentId).toBe('ADM-FIN');
    expect(allResult.scorecards[0].status).toBe('EXCELLENT');
    expect(allResult.scorecards[0].fillPercent).toBe(89);
    expect(allResult.scorecards[0].delta).toBe(7);
    expect(allResult.scorecards[1].departmentId).toBe('DEV');
    expect(allResult.scorecards[1].status).toBe('NEEDS_ATTENTION');
    expect(allResult.summary.overallScore).toBe(80); // (89 + 71) / 2 in 2026-Q2
    expect(allResult.summary.status).toBe('ON_TARGET');
    expect(allResult.summary.excellentCount).toBe(1);
    expect(allResult.summary.attentionCount).toBe(1);

    const approvedOnly = buildKpiEvaluationScorecards({
      units,
      kpiEvaluations,
      selectedDepartment: 'ALL',
      finalApprovedOnly: true,
      lang: 'en'
    });
    expect(approvedOnly.scorecards).toHaveLength(1);
    expect(approvedOnly.scorecards[0].departmentId).toBe('ADM-FIN');
    expect(approvedOnly.summary.approvedRatePct).toBe(100);
  });

  it('computes live office geofence Haversine distance and DMS formatting accurately', () => {
    const { latitude, longitude } = LHSE_HQ_GEOFENCE_DEFAULT;
    expect(computeHaversineMeters(latitude, longitude, latitude, longitude)).toBe(0);
    // ~111 meters north (~0.001 deg latitude)
    const distNorth = computeHaversineMeters(latitude + 0.001, longitude, latitude, longitude);
    expect(distNorth).toBeGreaterThanOrEqual(105);
    expect(distNorth).toBeLessThanOrEqual(116);

    const dms = formatDecimalToDms(latitude, longitude);
    const parsed = parseDmsPair(dms);
    expect(parsed).not.toBeNull();
    expect(parsed!.latitude).toBeCloseTo(latitude, 4);
    expect(parsed!.longitude).toBeCloseTo(longitude, 4);
  });

  it('builds official LHSE-sealed department summary PDF HTML with signature blocks, payroll masking, and XSS escaping', () => {
    const restrictedProfile: UserProfile = {
      uid: 'u-dept-mgr',
      email: 'mgr@lhse.la',
      displayName: 'Somchai Manager',
      organizationId: 'LHSE',
      departmentId: 'ADM-FIN',
      departmentScopes: ['ADM-FIN'],
      category: 'ADMIN',
      roleTemplate: 'DEPARTMENT_ADMIN',
      allowedModules: ['dashboard', 'reports'],
      canViewSensitive: false,
      status: 'ACTIVE',
      tokenVersion: 1,
      mfaEnforced: false,
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
      version: 1
    };

    const units: OrganizationalUnit[] = [
      {
        id: 'ADM-FIN',
        organizationId: 'LHSE',
        departmentId: 'ADM-FIN',
        code: 'ADM-FIN',
        unitType: 'DEPARTMENT',
        isProvisionalCode: false,
        approvalStatus: 'APPROVED',
        nameLo: 'ພະແນກບໍລິຫານ-ການເງິນ',
        nameEn: 'Administration & Finance Department',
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
        fullNameLo: 'ນາງ ວິໄລພອນ',
        fullNameEn: 'Vilaiphone K.',
        gender: 'FEMALE',
        jobPositionTitle: 'Finance Officer',
        employmentStatus: 'ACTIVE',
        accountStatus: 'ACTIVE',
        status: 'ACTIVE',
        createdAt: '2026-01-01T00:00:00Z',
        createdBy: 'u1',
        version: 1
      }
    ];

    const payrollRecords: PayrollRecordItem[] = [
      {
        id: 'pay-1',
        organizationId: 'LHSE',
        departmentId: 'ADM-FIN',
        employeeId: 'emp-1',
        periodCode: '2026-12',
        baseSalaryLak: 8000000,
        allowancesLak: 500000,
        approvedOtLak: 0,
        bonusesLak: 0,
        grossEarningsLak: 8500000,
        deductionsLak: 0,
        taxLak: 400000,
        socialSecurityLak: 250000,
        netSalaryLak: 7850000,
        status: 'APPROVED',
        createdAt: '2026-12-01T00:00:00Z',
        createdBy: 'u1',
        version: 1
      }
    ];

    const data = buildDepartmentSummaryReportData({
      profile: restrictedProfile,
      lang: 'en',
      departmentId: 'ADM-FIN',
      fiscalYear: 2026,
      units,
      employees,
      attendanceEvents: [],
      leaveRequests: [],
      overtimeRequests: [],
      payrollRecords,
      kpiEvaluations: [],
      documents: [],
      purchaseRequests: [],
      contracts: [],
      assets: [],
      vehicles: [],
      nowIso: '2026-12-16T04:00:00.000Z'
    });

    // Payroll must be masked when canViewSensitive is false
    expect(data.financeAndBudget.totalNetPayrollLak).toBeNull();
    expect(data.workforce.activeCount).toBe(1);
    expect(data.departmentCode).toBe('ADM-FIN');

    const refNo = generateDepartmentReportReference('ADM-FIN', '2026-12-16T04:00:00.000Z');
    expect(refNo).toBe('LHSE/DSR/ADM-FIN/20261216');

    const sealSvg = getLhseOfficialSealSvg(78, 'header');
    expect(sealSvg).toContain('LAO STATE ENTERPRISE HOLDING');
    expect(sealSvg).toContain('ລັດວິສາຫະກິດຖືຮຸ້ນລາວ');

    const html = buildDepartmentSummaryPrintHtml(
      data,
      {
        referenceNumber: refNo,
        reportPeriodLabel: 'Q4 / FY 2026',
        fiscalYear: 2026,
        classification: 'OFFICIAL_INTERNAL',
        remarks: 'Review <script>alert(1)</script> & approve budget.',
        sections: {
          includeOverview: true,
          includeKpi: true,
          includeBudget: true,
          includeAttendanceLeave: true,
          includeRoster: true,
          includeSignatureBlock: true,
          includeOfficialSeal: true
        },
        signatories: getDefaultSignatories(restrictedProfile, 'ADM-FIN', data.departmentDisplayName, 'en')
      },
      'en'
    );

    expect(html).toContain("LAO PEOPLE'S DEMOCRATIC REPUBLIC");
    expect(html).toContain('OFFICIAL DEPARTMENT SUMMARY REPORT');
    expect(html).toContain('Prepared By');
    expect(html).toContain('Reviewed & Verified By');
    expect(html).toContain('Approved By');
    expect(html).toContain('OFFICIAL SEAL');
    expect(html).toContain('Restricted');
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain(escapeHtml('Review <script>alert(1)</script> & approve budget.'));
  });

  it('tracks real-time fingerprint and face-recognition daily pull timestamps, hourly cadence, and sync errors', () => {
    const devices: AttendanceDeviceRecord[] = [
      {
        id: 'dev-fp-01',
        organizationId: 'LHSE',
        departmentId: 'ADM-FIN',
        deviceIdentifier: 'ZK-K50-LHSE-01',
        model: 'ZKTeco K50',
        modality: 'FINGERPRINT',
        connectionStatus: 'ONLINE',
        syncSchedule: 'Every 15m',
        lastSyncAt: '2026-12-16T01:30:00.000Z', // 08:30:00 Vientiane
        lastSyncStatus: 'SUCCESS',
        createdAt: '2026-01-01T00:00:00Z',
        createdBy: 'u1',
        version: 1
      },
      {
        id: 'dev-face-01',
        organizationId: 'LHSE',
        departmentId: 'ADM-FIN',
        deviceIdentifier: 'ZK-FACE-LHSE-01',
        model: 'ZKTeco SpeedFace V5L',
        connectionStatus: 'DISCONNECTED',
        syncSchedule: 'Every 15m',
        lastSyncAt: '2026-12-16T02:15:00.000Z', // 09:15:00 Vientiane
        lastSyncStatus: 'FAILED',
        lastSyncError: 'Gateway timeout on port 4370',
        createdAt: '2026-01-01T00:00:00Z',
        createdBy: 'u1',
        version: 1
      }
    ];

    expect(resolveDeviceModality(devices[0])).toBe('FINGERPRINT');
    expect(resolveDeviceModality(devices[1])).toBe('FACE_RECOGNITION');

    const logs: DeviceSyncLogRecord[] = [
      {
        id: 'log-1',
        organizationId: 'LHSE',
        departmentId: 'ADM-FIN',
        deviceId: 'dev-fp-01',
        deviceIdentifier: 'ZK-K50-LHSE-01',
        deviceModel: 'ZKTeco K50',
        modality: 'FINGERPRINT',
        syncTrigger: 'SCHEDULED',
        status: 'SUCCESS',
        recordsFetched: 18,
        recordsCommitted: 15,
        duplicatesSkipped: 3,
        retryCount: 0,
        maxRetries: 3,
        latencyMs: 140,
        biometricTemplatesCollected: 0,
        startedAt: '2026-12-16T01:30:00.000Z', // 08:30 Vientiane
        completedAt: '2026-12-16T01:30:01.000Z',
        createdAt: '2026-12-16T01:30:01.000Z',
        createdBy: 'system'
      },
      {
        id: 'log-2',
        organizationId: 'LHSE',
        departmentId: 'ADM-FIN',
        deviceId: 'dev-face-01',
        deviceIdentifier: 'ZK-FACE-LHSE-01',
        deviceModel: 'ZKTeco SpeedFace V5L',
        modality: 'FACE_RECOGNITION',
        syncTrigger: 'SCHEDULED',
        status: 'FAILED',
        recordsFetched: 0,
        recordsCommitted: 0,
        duplicatesSkipped: 0,
        retryCount: 2,
        maxRetries: 3,
        latencyMs: 4200,
        errorCode: 'GATEWAY_TIMEOUT',
        errorMessage: 'Gateway timeout on port 4370',
        biometricTemplatesCollected: 0,
        startedAt: '2026-12-16T02:15:00.000Z', // 09:15 Vientiane
        completedAt: '2026-12-16T02:15:04.000Z',
        createdAt: '2026-12-16T02:15:04.000Z',
        createdBy: 'system'
      }
    ];

    const nowIso = '2026-12-16T02:20:00.000Z'; // 09:20:00 Vientiane
    const snapshot = buildBiometricSyncMonitorSnapshot({
      devices,
      deviceSyncLogs: logs,
      modalityFilter: 'ALL',
      nowIso
    });

    expect(snapshot.todayDateKey).toBe('2026-12-16');
    expect(snapshot.summary.totalDevices).toBe(2);
    expect(snapshot.summary.onlineDevices).toBe(1);
    expect(snapshot.summary.disconnectedDevices).toBe(1);
    expect(snapshot.summary.fingerprintDevices).toBe(1);
    expect(snapshot.summary.faceRecognitionDevices).toBe(1);
    expect(snapshot.summary.todayTotalPulls).toBe(2);
    expect(snapshot.summary.todaySuccessPulls).toBe(1);
    expect(snapshot.summary.todayErrorPulls).toBe(1);
    expect(snapshot.summary.todaySuccessRatePct).toBe(50);
    expect(snapshot.summary.todayPunchesCommitted).toBe(15);

    // ERROR device sorted first for operator triage
    expect(snapshot.devices[0].device.id).toBe('dev-face-01');
    expect(snapshot.devices[0].healthState).toBe('ERROR');
    expect(snapshot.devices[0].lastErrorCode).toBe('GATEWAY_TIMEOUT');
    expect(snapshot.devices[0].todayPulls[0].timeLabel).toBe('09:15:00');

    expect(snapshot.devices[1].device.id).toBe('dev-fp-01');
    expect(snapshot.devices[1].healthState).toBe('HEALTHY');
    expect(snapshot.devices[1].todayPulls[0].timeLabel).toBe('08:30:00');

    // Hourly buckets capture 08:00 success and 09:00 error
    expect(snapshot.hourlyBuckets.find((b) => b.hour === 8)?.successCount).toBe(1);
    expect(snapshot.hourlyBuckets.find((b) => b.hour === 9)?.errorCount).toBe(1);

    // Modality filter scopes cleanly to Face Recognition only
    const faceOnly = buildBiometricSyncMonitorSnapshot({
      devices,
      deviceSyncLogs: logs,
      modalityFilter: 'FACE_RECOGNITION',
      nowIso
    });
    expect(faceOnly.devices).toHaveLength(1);
    expect(faceOnly.devices[0].device.id).toBe('dev-face-01');
    expect(faceOnly.recentErrors).toHaveLength(1);

    expect(formatRelativeAge('2026-12-16T02:15:00.000Z', Date.parse(nowIso), 'en')).toBe('5m ago');
  });

  it('validates, auto-balances, computes, and sanitizes custom departmental KPI weighted scoring configurations', () => {
    const defaults = getDefaultKpiMetrics();
    expect(computeTotalWeight(defaults)).toBe(100);
    expect(validateKpiWeightConfig(defaults, 'en').valid).toBe(true);

    // Every LHSE preset must sum strictly to 100%
    KPI_WEIGHT_PRESETS.forEach((preset) => {
      const check = validateKpiWeightConfig(preset.metrics, 'en');
      expect(check.valid).toBe(true);
      expect(check.totalWeight).toBe(100);
    });

    // Rejects under-allocated or over-allocated weights
    const underAllocated = defaults.map((m, idx) => (idx === 0 ? { ...m, weightPercent: 25 } : m));
    const invalidRes = validateKpiWeightConfig(underAllocated, 'en');
    expect(invalidRes.valid).toBe(false);
    expect(invalidRes.totalWeight).toBe(85);
    expect(invalidRes.remainingWeight).toBe(15);

    // Auto-balance restores exact 100% total in both proportional and equal modes
    const balancedProportional = autoBalanceWeights(underAllocated, 'PROPORTIONAL');
    expect(computeTotalWeight(balancedProportional)).toBe(100);
    expect(validateKpiWeightConfig(balancedProportional, 'en').valid).toBe(true);

    const balancedEqual = autoBalanceWeights(defaults.slice(0, 3), 'EQUAL');
    expect(computeTotalWeight(balancedEqual)).toBe(100);
    expect(balancedEqual.map((m) => m.weightPercent)).toEqual([34, 33, 33]);

    // Weighted score computation & clamping
    const scoreResult = computeWeightedKpiScore(defaults, {
      'm-ops-delivery': 95,
      'm-quality': 90,
      'm-compliance': 80,
      'm-teamwork': 120 // clamped to 100
    });
    // 95*0.4 + 90*0.25 + 80*0.2 + 100*0.15 = 38 + 22.5 + 16 + 15 = 91.5
    expect(scoreResult.weightedScore).toBe(91.5);
    expect(scoreResult.grade).toBe('EXCELLENT');

    // Resolves department-specific saved config over default fallback
    const docId = getKpiWeightConfigDocId('ADM-FIN');
    expect(docId).toBe('kpi-weights-adm-fin');

    const savedV1 = sanitizeKpiWeightConfigPayload({
      id: docId,
      departmentId: 'ADM-FIN',
      nameLo: 'ນ້ຳໜັກ KPI ບໍລິຫານ-ການເງິນ',
      nameEn: 'Admin & Finance KPI Weights',
      metrics: KPI_WEIGHT_PRESETS[2].metrics,
      notes: 'Approved by department manager',
      actorUid: 'mgr-1',
      nowIso: '2026-12-16T00:00:00.000Z'
    });
    expect(savedV1.totalWeightPercent).toBe(100);
    expect(savedV1.version).toBe(1);
    expect(savedV1.organizationId).toBe('LHSE');

    const savedV2 = sanitizeKpiWeightConfigPayload({
      id: docId,
      departmentId: 'ADM-FIN',
      nameLo: 'ນ້ຳໜັກ KPI ບໍລິຫານ-ການເງິນ v2',
      nameEn: 'Admin & Finance KPI Weights v2',
      metrics: KPI_WEIGHT_PRESETS[1].metrics,
      actorUid: 'mgr-2',
      existing: savedV1,
      nowIso: '2026-12-16T05:00:00.000Z'
    });
    expect(savedV2.version).toBe(2);
    expect(savedV2.createdBy).toBe('mgr-1');
    expect(savedV2.updatedBy).toBe('mgr-2');

    const configs: KpiWeightConfigRecord[] = [savedV1, savedV2];
    const resolvedAdm = resolveActiveKpiWeightConfig(configs, 'ADM-FIN');
    expect(resolvedAdm.isCustom).toBe(true);
    expect(resolvedAdm.version).toBe(2);
    expect(resolvedAdm.configId).toBe(docId);

    const resolvedOther = resolveActiveKpiWeightConfig(configs, 'DEV');
    expect(resolvedOther.isCustom).toBe(false);
    expect(computeTotalWeight(resolvedOther.metrics)).toBe(100);
  });

  it('builds executive-ready KPI evaluations CSV archive rows with cycle/status filtering and Lao/English headers', () => {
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
      }
    ];

    const employees: EmployeeRecord[] = [
      {
        id: 'emp-1',
        employeeCode: 'LHSE-001',
        organizationId: 'LHSE',
        departmentId: 'ADM-FIN',
        unitType: 'DEPARTMENT',
        fullNameLo: 'ນາງ ສົມພອນ',
        fullNameEn: 'Ms. Somphone',
        jobPositionTitle: 'Senior Accountant',
        employmentStatus: 'ACTIVE',
        accountStatus: 'ACTIVE',
        status: 'ACTIVE',
        createdAt: '2026-01-01T00:00:00Z',
        createdBy: 'u1',
        version: 1
      }
    ];

    const evaluations: KpiEvaluationRecord[] = [
      {
        id: 'kpi-q2-1',
        organizationId: 'LHSE',
        departmentId: 'ADM-FIN',
        employeeId: 'emp-1',
        cycleType: 'QUARTERLY',
        cycleLabel: '2026-Q2',
        weightConfigId: 'kpi-weights-adm-fin',
        weightConfigVersion: 2,
        indicators: [
          { name: 'Audit Compliance', weightPercent: 60, targetValue: '0 findings', selfScore: 95, supervisorScore: 95 },
          { name: 'Reporting Accuracy', weightPercent: 40, targetValue: '100%', selfScore: 90, supervisorScore: 90 }
        ],
        weightedScore: 93,
        status: 'FINAL_APPROVED',
        approvedBy: 'mgr-1',
        createdAt: '2026-06-30T03:00:00.000Z',
        createdBy: 'mgr-1',
        version: 1
      },
      {
        id: 'kpi-q1-1',
        organizationId: 'LHSE',
        departmentId: 'ADM-FIN',
        employeeId: 'emp-1',
        cycleType: 'QUARTERLY',
        cycleLabel: '2026-Q1',
        indicators: [
          { name: 'Operational Delivery', weightPercent: 100, targetValue: '100%', selfScore: 78, supervisorScore: 78 }
        ],
        weightedScore: 78,
        status: 'SUPERVISOR_REVIEW',
        createdAt: '2026-03-31T03:00:00.000Z',
        createdBy: 'mgr-1',
        version: 1
      }
    ];

    const q2ApprovedEn = buildKpiEvaluationsCsvExport({
      evaluations,
      employees,
      units,
      lang: 'en',
      cycleFilter: '2026-Q2',
      statusFilter: 'FINAL_APPROVED',
      selectedDepartment: 'ADM-FIN',
      exportedAtIso: '2026-12-16T04:00:00.000Z'
    });

    expect(q2ApprovedEn.filename).toBe('lhse-kpi-evaluations-adm-fin-2026-q2-2026-12-16.csv');
    expect(q2ApprovedEn.exportedCount).toBe(1);
    expect(q2ApprovedEn.averageScore).toBe(93);
    expect(q2ApprovedEn.headers).toContain('Weighted Metrics Breakdown');
    expect(q2ApprovedEn.rows[0][0]).toBe('kpi-q2-1');
    expect(q2ApprovedEn.rows[0][5]).toBe('LHSE-001');
    expect(q2ApprovedEn.rows[0][6]).toBe('Ms. Somphone');
    expect(q2ApprovedEn.rows[0][8]).toBe('kpi-weights-adm-fin (v2)');
    expect(q2ApprovedEn.rows[0][10]).toBe('Audit Compliance (60%: 95/100) | Reporting Accuracy (40%: 90/100)');
    expect(q2ApprovedEn.rows[0][11]).toBe(100);
    expect(q2ApprovedEn.rows[0][12]).toBe(93);
    expect(q2ApprovedEn.rows[0][13]).toBe('Excellent (A)');

    const allLo = buildKpiEvaluationsCsvExport({
      evaluations,
      employees,
      units,
      lang: 'lo',
      cycleFilter: 'ALL',
      statusFilter: 'ALL',
      selectedDepartment: 'ALL',
      exportedAtIso: '2026-12-16T04:00:00.000Z'
    });
    expect(allLo.filename).toBe('lhse-kpi-evaluations-all-depts-all-cycles-2026-12-16.csv');
    expect(allLo.exportedCount).toBe(2);
    expect(allLo.averageScore).toBe(85.5);
    expect(allLo.headers[0]).toBe('ລະຫັດການປະເມີນ');
    expect(allLo.rows[0][6]).toBe('ນາງ ສົມພອນ');
  });

  it('aggregates 12-month departmental leave trends by category with cross-month day splitting and pending toggle', () => {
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
        id: 'BIZ-PLAN',
        organizationId: 'LHSE',
        departmentId: 'BIZ-PLAN',
        code: 'BIZ-PLAN',
        unitType: 'DEPARTMENT',
        isProvisionalCode: false,
        approvalStatus: 'APPROVED',
        nameLo: 'ແຜນການ-ທຸລະກິດ',
        nameEn: 'Business Planning',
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
        isPaid: true,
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
        annualEntitlementDays: 30,
        allowPartialDay: true,
        isPaid: true,
        approvalStatus: 'APPROVED',
        status: 'ACTIVE',
        createdAt: '2026-01-01T00:00:00Z',
        createdBy: 'u1',
        version: 1
      },
      {
        id: 'lt-unpaid',
        organizationId: 'LHSE',
        departmentId: 'ADM-FIN',
        code: 'UNPAID',
        nameLo: 'ລາບໍ່ຮັບເງິນ',
        nameEn: 'Unpaid Leave',
        annualEntitlementDays: 30,
        allowPartialDay: false,
        isPaid: false,
        approvalStatus: 'APPROVED',
        status: 'ACTIVE',
        createdAt: '2026-01-01T00:00:00Z',
        createdBy: 'u1',
        version: 1
      }
    ];

    const leaveRequests: LeaveRequestRecord[] = [
      // Cross-month annual leave: March 30 - April 2 (2 days Mar, 2 days Apr)
      {
        id: 'lr-cross',
        organizationId: 'LHSE',
        departmentId: 'ADM-FIN',
        employeeId: 'e1',
        leaveTypeId: 'lt-annual',
        startDate: '2026-03-30',
        endDate: '2026-04-02',
        daysRequested: 4,
        isPartialDay: false,
        reason: 'Family holiday',
        status: 'APPROVED',
        createdAt: '2026-03-20T00:00:00Z',
        createdBy: 'u1',
        version: 1
      },
      // Sick leave in April for BIZ-PLAN (normalized to B-PLAN)
      {
        id: 'lr-sick',
        organizationId: 'LHSE',
        departmentId: 'BIZ-PLAN',
        employeeId: 'e2',
        leaveTypeId: 'lt-sick',
        startDate: '2026-04-10',
        endDate: '2026-04-12',
        daysRequested: 3,
        isPartialDay: false,
        reason: 'Flu',
        status: 'APPROVED',
        createdAt: '2026-04-09T00:00:00Z',
        createdBy: 'u2',
        version: 1
      },
      // Pending unpaid leave in April (only included when includePending=true)
      {
        id: 'lr-pending-unpaid',
        organizationId: 'LHSE',
        departmentId: 'ADM-FIN',
        employeeId: 'e1',
        leaveTypeId: 'lt-unpaid',
        startDate: '2026-04-20',
        endDate: '2026-04-21',
        daysRequested: 2,
        isPartialDay: false,
        reason: 'Personal errand',
        status: 'SUBMITTED',
        createdAt: '2026-04-18T00:00:00Z',
        createdBy: 'u1',
        version: 1
      }
    ];

    const approvedOnly = buildMonthlyLeaveTrends({
      year: 2026,
      leaveRequests,
      leaveTypes,
      units,
      selectedDepartment: 'ALL',
      includePending: false,
      lang: 'en'
    });

    expect(approvedOnly.months).toHaveLength(12);
    expect(approvedOnly.months[2].label).toBe('Mar');
    expect(approvedOnly.months[2].ANNUAL).toBe(2);
    expect(approvedOnly.months[3].label).toBe('Apr');
    expect(approvedOnly.months[3].ANNUAL).toBe(2);
    expect(approvedOnly.months[3].SICK).toBe(3);
    expect(approvedOnly.months[3].UNPAID).toBe(0);
    expect(approvedOnly.months[3].totalDays).toBe(5);
    expect(approvedOnly.months[3].departments.map((d) => d.code)).toContain('B-PLAN');
    expect(approvedOnly.peakMonth?.monthIndex0).toBe(3);
    expect(approvedOnly.totals.totalDays).toBe(7);

    const withPending = buildMonthlyLeaveTrends({
      year: 2026,
      leaveRequests,
      leaveTypes,
      units,
      selectedDepartment: 'ADM-FIN',
      includePending: true,
      lang: 'lo'
    });
    expect(withPending.months[3].ANNUAL).toBe(2);
    expect(withPending.months[3].SICK).toBe(0); // BIZ-PLAN filtered out
    expect(withPending.months[3].UNPAID).toBe(2); // pending included
    expect(withPending.totals.totalDays).toBe(6);
  });

  it('filters leave calendar schedules and monthly trends by both department and employee status', () => {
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
        id: 'emp-active',
        employeeCode: 'LHSE-101',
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
        id: 'emp-onleave',
        employeeCode: 'LHSE-102',
        organizationId: 'LHSE',
        departmentId: 'ADM-FIN',
        unitType: 'DEPARTMENT',
        fullNameLo: 'ທ້າວ ຂ',
        employmentStatus: 'ON_LEAVE',
        accountStatus: 'ACTIVE',
        status: 'ACTIVE',
        createdAt: '2026-01-01T00:00:00Z',
        createdBy: 'u1',
        version: 1
      },
      {
        id: 'emp-dev-onleave',
        employeeCode: 'LHSE-103',
        organizationId: 'LHSE',
        departmentId: 'DEV',
        unitType: 'DEPARTMENT',
        fullNameLo: 'ທ້າວ ຄ',
        employmentStatus: 'ON_LEAVE',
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
        isPaid: true,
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
        employeeId: 'emp-active',
        leaveTypeId: 'lt-annual',
        startDate: '2026-07-06',
        endDate: '2026-07-08',
        daysRequested: 3,
        isPartialDay: false,
        reason: 'Vacation',
        status: 'APPROVED',
        createdAt: '2026-07-01T00:00:00Z',
        createdBy: 'u1',
        version: 1
      },
      {
        id: 'lr-2',
        organizationId: 'LHSE',
        departmentId: 'ADM-FIN',
        employeeId: 'emp-onleave',
        leaveTypeId: 'lt-annual',
        startDate: '2026-07-10',
        endDate: '2026-07-11',
        daysRequested: 2,
        isPartialDay: false,
        reason: 'Extended leave',
        status: 'APPROVED',
        createdAt: '2026-07-01T00:00:00Z',
        createdBy: 'u1',
        version: 1
      },
      {
        id: 'lr-3',
        organizationId: 'LHSE',
        departmentId: 'DEV',
        employeeId: 'emp-dev-onleave',
        leaveTypeId: 'lt-annual',
        startDate: '2026-07-15',
        endDate: '2026-07-16',
        daysRequested: 2,
        isPartialDay: false,
        reason: 'Personal',
        status: 'APPROVED',
        createdAt: '2026-07-01T00:00:00Z',
        createdBy: 'u1',
        version: 1
      }
    ];

    const onLeaveAllDepts = buildLeaveCalendarData({
      year: 2026,
      monthIndex0: 6, // July
      leaveRequests,
      holidays: [],
      employees,
      leaveTypes,
      units,
      selectedDepartment: 'ALL',
      selectedEmployeeStatus: 'ON_LEAVE',
      todayIso: '2026-07-10'
    });
    expect(onLeaveAllDepts.metrics.approvedRequestsInMonth).toBe(2);
    expect(onLeaveAllDepts.monthLeaves.every((l) => l.employeeStatus === 'ON_LEAVE')).toBe(true);

    const onLeaveAdmOnly = buildLeaveCalendarData({
      year: 2026,
      monthIndex0: 6,
      leaveRequests,
      holidays: [],
      employees,
      leaveTypes,
      units,
      selectedDepartment: 'ADM-FIN',
      selectedEmployeeStatus: 'ON_LEAVE',
      todayIso: '2026-07-10'
    });
    expect(onLeaveAdmOnly.metrics.approvedRequestsInMonth).toBe(1);
    expect(onLeaveAdmOnly.monthLeaves[0].request.id).toBe('lr-2');

    const activeTrends = buildMonthlyLeaveTrends({
      year: 2026,
      leaveRequests,
      leaveTypes,
      units,
      employees,
      selectedDepartment: 'ADM-FIN',
      selectedEmployeeStatus: 'ACTIVE',
      lang: 'en'
    });
    expect(activeTrends.months[6].ANNUAL).toBe(3);
    expect(activeTrends.totals.totalDays).toBe(3);
    expect(activeTrends.totals.totalRequests).toBe(1);
  });

  it('builds RBAC-filtered Unified Module Hub catalog with live department scoping and HRM sub-menu previews', () => {
    const profile: UserProfile = {
      uid: 'u-hub-1',
      organizationId: 'LHSE',
      departmentId: 'ADM-FIN',
      category: 'ADMIN',
      roleTemplate: 'HR_ADMIN',
      displayName: 'HR Director',
      email: 'hr@lhse.la',
      departmentScopes: ['ADM-FIN', 'ENG-OPS'],
      allowedModules: ['hub', 'dashboard', 'hrm', 'documents', 'approvals'],
      canViewSensitive: false,
      status: 'ACTIVE',
      tokenVersion: 1,
      mfaEnforced: false,
      createdAt: '2026-01-01T00:00:00Z',
      version: 1
    };

    const baseInput: ModuleHubInput = {
      profile,
      lang: 'lo',
      selectedDepartment: 'ALL',
      units: [
        {
          id: 'u-adm',
          organizationId: 'LHSE',
          departmentId: 'ADM-FIN',
          code: 'ADM-FIN',
          unitType: 'DEPARTMENT',
          isProvisionalCode: false,
          approvalStatus: 'APPROVED',
          nameLo: 'ພະແນກ ບໍລິຫານ-ການເງິນ',
          nameEn: 'Admin & Finance',
          status: 'ACTIVE',
          createdAt: '2026-01-01T00:00:00Z',
          createdBy: 'u1',
          version: 1
        }
      ],
      offices: [],
      positions: [],
      employees: [
        {
          id: 'emp-1',
          employeeCode: 'LHSE-001',
          organizationId: 'LHSE',
          departmentId: 'ADM-FIN',
          unitType: 'DEPARTMENT',
          fullNameLo: 'ທ້າວ ສົມຊາຍ',
          employmentStatus: 'ACTIVE',
          accountStatus: 'ACTIVE',
          status: 'ACTIVE',
          createdAt: '2026-01-10T00:00:00Z',
          createdBy: 'u1',
          version: 1
        },
        {
          id: 'emp-2',
          employeeCode: 'LHSE-002',
          organizationId: 'LHSE',
          departmentId: 'ENG-OPS',
          unitType: 'DEPARTMENT',
          fullNameLo: 'ນາງ ມະນີວັນ',
          employmentStatus: 'ACTIVE',
          accountStatus: 'ACTIVE',
          status: 'ACTIVE',
          createdAt: '2026-01-12T00:00:00Z',
          createdBy: 'u1',
          version: 1
        }
      ],
      employmentContracts: [],
      transfers: [],
      appointments: [],
      attendanceEvents: [],
      devices: [],
      shifts: [],
      holidays: [],
      leaveRequests: [
        {
          id: 'lr-hub-1',
          organizationId: 'LHSE',
          departmentId: 'ADM-FIN',
          employeeId: 'emp-1',
          leaveTypeId: 'lt-annual',
          startDate: '2026-08-01',
          endDate: '2026-08-03',
          daysRequested: 3,
          isPartialDay: false,
          reason: 'ພັກຜ່ອນປະຈຳປີ',
          status: 'SUBMITTED',
          createdAt: '2026-07-20T00:00:00Z',
          createdBy: 'u1',
          version: 1
        }
      ],
      overtimeRequests: [],
      payrollRecords: [
        {
          id: 'pay-1',
          organizationId: 'LHSE',
          departmentId: 'ADM-FIN',
          employeeId: 'emp-1',
          periodCode: '2026-07',
          baseSalaryLak: 5000000,
          allowancesLak: 0,
          approvedOtLak: 0,
          bonusesLak: 0,
          grossEarningsLak: 5000000,
          deductionsLak: 0,
          taxLak: 250000,
          socialSecurityLak: 250000,
          netSalaryLak: 4500000,
          status: 'APPROVED',
          createdAt: '2026-07-25T00:00:00Z',
          createdBy: 'u1',
          version: 1
        }
      ],
      kpiEvaluations: [],
      trainingEnrollments: [],
      benefitRequests: [],
      businessTrips: [],
      documents: [
        {
          id: 'doc-1',
          organizationId: 'LHSE',
          departmentId: 'ADM-FIN',
          registrationNumber: 'DOC-2026-001',
          title: 'ແຈ້ງການປະຊຸມ',
          documentType: 'NOTIFICATION',
          classification: 'INTERNAL',
          status: 'IN_REVIEW',
          createdAt: '2026-07-22T00:00:00Z',
          createdBy: 'u1',
          version: 1
        }
      ],
      purchaseRequests: [],
      suppliers: [],
      contracts: [],
      assets: [],
      vehicles: [],
      vehicleBookings: [],
      importJobs: [],
      users: [profile],
      auditLogs: [],
      systemSettings: []
    };

    const catalog = buildModuleHubCatalog(baseInput);
    // Only authorized modules (excluding 'hub' itself) should appear
    expect(catalog.map((m) => m.id)).toEqual(['dashboard', 'hrm', 'documents', 'approvals']);

    const hrmMod = catalog.find((m) => m.id === 'hrm');
    expect(hrmMod?.totalCount).toBe(2);
    expect(hrmMod?.submenus.length).toBe(20);

    const approvalsMod = catalog.find((m) => m.id === 'approvals');
    expect(approvalsMod?.pendingCount).toBe(2); // 1 submitted leave + 1 in-review doc

    // Department scoping narrows records to ADM-FIN only
    const admCatalog = buildModuleHubCatalog({ ...baseInput, selectedDepartment: 'ADM-FIN' });
    expect(admCatalog.find((m) => m.id === 'hrm')?.totalCount).toBe(1);

    // HRM sub-menu previews route directly to the chosen sub-menu and mask payroll when canViewSensitive=false
    const leavePreview = buildHrmSubmenuPreviewRecords('leave', baseInput);
    expect(leavePreview.length).toBe(1);
    expect(leavePreview[0].targetModule).toBe('hrm');
    expect(leavePreview[0].targetHrmSub).toBe('leave');

    const payrollPreview = buildHrmSubmenuPreviewRecords('payroll', baseInput);
    expect(payrollPreview.length).toBe(1);
    expect(payrollPreview[0].secondary).toContain('ຖືກປິດບັງ');
  });
});


