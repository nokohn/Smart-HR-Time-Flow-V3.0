import { describe, expect, it } from 'vitest';
import { buildDepartmentalLeaveTrends } from '../../src/utils/departmentalLeaveTrends';
import type {
  EmployeeRecord,
  LeaveRequestRecord,
  LeaveTypeRecord,
  OrganizationalUnit
} from '../../src/types/enterprise';

const UNITS: OrganizationalUnit[] = [
  {
    id: 'u-adm',
    organizationId: 'LHSE',
    departmentId: 'ADM-FIN',
    code: 'ADM-FIN',
    nameLo: 'ພະແນກບໍລິຫານ-ການເງິນ',
    nameEn: 'Administration & Finance',
    unitType: 'DEPARTMENT',
    isProvisionalCode: false,
    status: 'ACTIVE',
    approvalStatus: 'APPROVED',
    createdAt: '2026-01-01T00:00:00Z',
    createdBy: 'admin',
    version: 1
  },
  {
    id: 'u-dev',
    organizationId: 'LHSE',
    departmentId: 'DEV',
    code: 'DEV',
    nameLo: 'ພະແນກພັດທະນາໂຄງການ',
    nameEn: 'Project Development',
    unitType: 'DEPARTMENT',
    isProvisionalCode: false,
    status: 'ACTIVE',
    approvalStatus: 'APPROVED',
    createdAt: '2026-01-01T00:00:00Z',
    createdBy: 'admin',
    version: 1
  }
];

const EMPLOYEES: EmployeeRecord[] = [
  {
    id: 'e1',
    organizationId: 'LHSE',
    departmentId: 'ADM-FIN',
    unitType: 'DEPARTMENT',
    employeeCode: 'LHSE-001',
    fullNameLo: 'ສົມຊາຍ',
    fullNameEn: 'Somchai',
    employmentStatus: 'ACTIVE',
    accountStatus: 'ACTIVE',
    status: 'ACTIVE',
    createdAt: '2026-01-01T00:00:00Z',
    createdBy: 'admin',
    version: 1
  },
  {
    id: 'e2',
    organizationId: 'LHSE',
    departmentId: 'DEV',
    unitType: 'DEPARTMENT',
    employeeCode: 'LHSE-002',
    fullNameLo: 'ວິໄລ',
    fullNameEn: 'Vilai',
    employmentStatus: 'ACTIVE',
    accountStatus: 'ACTIVE',
    status: 'ACTIVE',
    createdAt: '2026-01-01T00:00:00Z',
    createdBy: 'admin',
    version: 1
  }
];

const LEAVE_TYPES: LeaveTypeRecord[] = [
  {
    id: 'lt-annual',
    organizationId: 'LHSE',
    departmentId: 'ALL',
    code: 'ANNUAL',
    nameLo: 'ລາພັກປະຈຳປີ',
    nameEn: 'Annual Leave',
    annualEntitlementDays: 15,
    allowPartialDay: true,
    status: 'ACTIVE',
    approvalStatus: 'APPROVED',
    createdAt: '2026-01-01T00:00:00Z',
    createdBy: 'admin',
    version: 1
  },
  {
    id: 'lt-sick',
    organizationId: 'LHSE',
    departmentId: 'ALL',
    code: 'SICK',
    nameLo: 'ລາປ່ວຍ',
    nameEn: 'Sick Leave',
    annualEntitlementDays: 10,
    allowPartialDay: true,
    status: 'ACTIVE',
    approvalStatus: 'APPROVED',
    createdAt: '2026-01-01T00:00:00Z',
    createdBy: 'admin',
    version: 1
  }
];

const REQUESTS: LeaveRequestRecord[] = [
  {
    id: 'lr-1',
    organizationId: 'LHSE',
    departmentId: 'ADM-FIN',
    employeeId: 'e1',
    leaveTypeId: 'lt-annual',
    startDate: '2026-03-10',
    endDate: '2026-03-12',
    daysRequested: 3,
    isPartialDay: false,
    reason: 'Family',
    status: 'APPROVED',
    createdAt: '2026-03-01T00:00:00Z',
    createdBy: 'u1',
    version: 1
  },
  {
    id: 'lr-2',
    organizationId: 'LHSE',
    departmentId: 'ADM-FIN',
    employeeId: 'e1',
    leaveTypeId: 'lt-sick',
    startDate: '2026-04-05',
    endDate: '2026-04-06',
    daysRequested: 2,
    isPartialDay: false,
    reason: 'Clinic visit',
    status: 'APPROVED',
    createdAt: '2026-04-04T00:00:00Z',
    createdBy: 'u1',
    version: 1
  },
  {
    id: 'lr-3',
    organizationId: 'LHSE',
    departmentId: 'DEV',
    employeeId: 'e2',
    leaveTypeId: 'lt-annual',
    startDate: '2026-04-14',
    endDate: '2026-04-17',
    daysRequested: 4,
    isPartialDay: false,
    reason: 'Lao New Year',
    status: 'APPROVED',
    createdAt: '2026-04-01T00:00:00Z',
    createdBy: 'u2',
    version: 1
  },
  {
    id: 'lr-4',
    organizationId: 'LHSE',
    departmentId: 'DEV',
    employeeId: 'e2',
    leaveTypeId: 'lt-annual',
    startDate: '2026-04-22',
    endDate: '2026-04-23',
    daysRequested: 2,
    isPartialDay: false,
    reason: 'Pending follow-up',
    status: 'SUBMITTED',
    createdAt: '2026-04-18T00:00:00Z',
    createdBy: 'u2',
    version: 1
  }
];

describe('Monthly departmental leave trends analytics', () => {
  it('aggregates monthly leave days, MoM deltas, and per-department peak periods', () => {
    const result = buildDepartmentalLeaveTrends({
      units: UNITS,
      employees: EMPLOYEES,
      leaveTypes: LEAVE_TYPES,
      leaveRequests: REQUESTS,
      leaveBalances: [],
      selectedDepartment: 'ALL',
      selectedYear: 2026,
      granularity: 'MONTHLY',
      metricMode: 'PERIOD_DAYS',
      includePending: false,
      lang: 'en'
    });

    expect(result.points).toHaveLength(12);
    // March (index 2): ADM-FIN = 3d, DEV = 0d
    expect(result.points[2]['ADM-FIN']).toBe(3);
    expect(result.points[2]['DEV']).toBe(0);
    expect(result.points[2].orgPeriodDays).toBe(3);
    expect(result.points[2].orgPeriodRequests).toBe(1);

    // April (index 3): ADM-FIN = 2d, DEV = 4d -> total 6d, 2 approved requests
    expect(result.points[3]['ADM-FIN']).toBe(2);
    expect(result.points[3]['DEV']).toBe(4);
    expect(result.points[3].orgPeriodDays).toBe(6);
    expect(result.points[3].orgPeriodRequests).toBe(2);

    // Summary checks
    expect(result.summary.totalPeriodDays).toBe(9);
    expect(result.summary.totalRequests).toBe(3);
    expect(result.summary.totalPendingDays).toBe(2);
    expect(result.summary.peakPeriodLabel).toBe('April 2026');
    expect(result.summary.peakPeriodDays).toBe(6);
    expect(result.summary.latestActivePeriodLabel).toBe('April 2026');
    expect(result.summary.momDeltaDays).toBe(3);
    expect(result.summary.momDeltaPct).toBe(100);
    expect(result.summary.topVolumeDeptCode).toBe('ADM-FIN');
    expect(result.summary.topVolumeDeptDays).toBe(5);
  });

  it('supports REQUEST_COUNT mode and includes pending requests when toggled on', () => {
    const result = buildDepartmentalLeaveTrends({
      units: UNITS,
      employees: EMPLOYEES,
      leaveTypes: LEAVE_TYPES,
      leaveRequests: REQUESTS,
      leaveBalances: [],
      selectedDepartment: 'ALL',
      selectedYear: 2026,
      granularity: 'MONTHLY',
      metricMode: 'REQUEST_COUNT',
      includePending: true,
      lang: 'en'
    });

    // April (index 3): ADM-FIN = 1 req, DEV = 2 reqs (1 approved + 1 submitted)
    expect(result.points[3]['ADM-FIN']).toBe(1);
    expect(result.points[3]['DEV']).toBe(2);
    expect(result.points[3].orgPeriodRequests).toBe(3);
    expect(result.points[3]['days_DEV']).toBe(6);
    expect(result.summary.totalRequests).toBe(4);
    expect(result.summary.totalPeriodDays).toBe(11);
    expect(result.summary.topVolumeDeptCode).toBe('DEV');
    expect(result.summary.topVolumeDeptDays).toBe(6);
  });

  it('filters monthly trends accurately by leaveTypeId', () => {
    const sickOnly = buildDepartmentalLeaveTrends({
      units: UNITS,
      employees: EMPLOYEES,
      leaveTypes: LEAVE_TYPES,
      leaveRequests: REQUESTS,
      leaveBalances: [],
      selectedDepartment: 'ALL',
      selectedYear: 2026,
      leaveTypeId: 'lt-sick',
      granularity: 'MONTHLY',
      metricMode: 'PERIOD_DAYS',
      includePending: true,
      lang: 'en'
    });

    expect(sickOnly.leaveTypeId).toBe('lt-sick');
    expect(sickOnly.summary.totalPeriodDays).toBe(2);
    expect(sickOnly.summary.totalRequests).toBe(1);
    expect(sickOnly.points[3]['ADM-FIN']).toBe(2);
    expect(sickOnly.points[3]['DEV']).toBe(0);
    expect(sickOnly.summary.topVolumeDeptCode).toBe('ADM-FIN');
  });

  it('handles empty leave datasets gracefully without NaN values', () => {
    const empty = buildDepartmentalLeaveTrends({
      units: UNITS,
      employees: EMPLOYEES,
      leaveTypes: LEAVE_TYPES,
      leaveRequests: [],
      leaveBalances: [],
      selectedDepartment: 'ALL',
      selectedYear: 2026,
      granularity: 'MONTHLY',
      metricMode: 'PERIOD_DAYS',
      includePending: false,
      lang: 'lo',
      fallbackYear: 2026
    });

    expect(empty.points).toHaveLength(12);
    expect(empty.summary.totalPeriodDays).toBe(0);
    expect(empty.summary.totalRequests).toBe(0);
    expect(empty.summary.avgDaysPerPeriod).toBe(0);
    expect(empty.summary.momDeltaDays).toBeNull();
    expect(empty.summary.peakPeriodLabel).toBeNull();
    expect(empty.summary.topVolumeDeptCode).toBeNull();
  });
});
