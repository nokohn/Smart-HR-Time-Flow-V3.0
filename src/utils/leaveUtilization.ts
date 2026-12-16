import { LHSE_CHART_COLORS } from '../components/charts/ModuleAnalyticsSection';
import type {
  EmployeeRecord,
  LanguageCode,
  LeaveBalanceRecord,
  LeaveRequestRecord,
  LeaveTypeRecord,
  OrganizationalUnit
} from '../types/enterprise';

export type LeaveUtilizationMetricMode = 'rate' | 'days';

export interface LeaveTypeSeriesMeta {
  id: string;
  code: string;
  name: string;
  annualEntitlementDays: number;
  color: string;
  rateKey: string;
  daysKey: string;
  entitledKey: string;
}

export interface LeaveTypeCellUtilization {
  leaveTypeId: string;
  code: string;
  name: string;
  usedDays: number;
  entitledDays: number;
  utilizationRatePct: number;
  requestCount: number;
}

export interface DepartmentLeaveUtilizationRow {
  departmentId: string;
  departmentCode: string;
  departmentName: string;
  headcount: number;
  totalUsedDays: number;
  totalEntitledDays: number;
  overallUtilizationRate: number;
  byType: Record<string, LeaveTypeCellUtilization>;
  [key: string]:
    | string
    | number
    | Record<string, LeaveTypeCellUtilization>;
}

export interface LeaveUtilizationSummary {
  totalUsedDays: number;
  totalEntitledDays: number;
  overallRatePct: number;
  activeDepartments: number;
  highestDeptCode: string | null;
  highestRatePct: number;
}

export interface LeaveUtilizationResult {
  availableYears: number[];
  leaveTypeSeries: LeaveTypeSeriesMeta[];
  rows: DepartmentLeaveUtilizationRow[];
  summary: LeaveUtilizationSummary;
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

function extractRequestYear(req: LeaveRequestRecord): number | null {
  const raw = (req.startDate || req.createdAt || '').trim();
  const yr = Number(raw.slice(0, 4));
  return Number.isFinite(yr) && yr >= 2000 && yr <= 2100 ? yr : null;
}

function isEmployeeActiveForQuota(emp: EmployeeRecord): boolean {
  if (emp.status === 'ARCHIVED') return false;
  if (['RESIGNED', 'TERMINATED', 'RETIRED'].includes(emp.employmentStatus)) return false;
  return true;
}

export function buildDepartmentLeaveUtilization(params: {
  units: OrganizationalUnit[];
  employees: EmployeeRecord[];
  leaveTypes: LeaveTypeRecord[];
  leaveRequests: LeaveRequestRecord[];
  leaveBalances: LeaveBalanceRecord[];
  selectedDepartment?: string;
  selectedYear?: number | 'ALL';
  includePending?: boolean;
  lang?: LanguageCode;
}): LeaveUtilizationResult {
  const {
    units,
    employees,
    leaveTypes,
    leaveRequests,
    leaveBalances,
    selectedDepartment = 'ALL',
    selectedYear = 'ALL',
    includePending = false,
    lang = 'lo'
  } = params;

  // Collect all years present in requests & balances
  const yearSet = new Set<number>();
  for (const req of leaveRequests) {
    const y = extractRequestYear(req);
    if (y !== null) yearSet.add(y);
  }
  for (const bal of leaveBalances) {
    if (Number.isFinite(bal.year) && bal.year >= 2000) {
      yearSet.add(bal.year);
    }
  }
  const availableYears = Array.from(yearSet).sort((a, b) => b - a);

  // Build canonical leave types (non-archived configured types + any referenced IDs)
  const leaveTypeMap = new Map<string, LeaveTypeRecord>();
  for (const lt of leaveTypes) {
    if (lt.status !== 'ARCHIVED') {
      leaveTypeMap.set(lt.id, lt);
    }
  }
  for (const req of leaveRequests) {
    if (req.leaveTypeId && !leaveTypeMap.has(req.leaveTypeId)) {
      leaveTypeMap.set(req.leaveTypeId, {
        id: req.leaveTypeId,
        organizationId: req.organizationId || 'LHSE',
        departmentId: req.departmentId || 'ADM-FIN',
        code: req.leaveTypeId.toUpperCase(),
        nameLo: req.leaveTypeId,
        nameEn: req.leaveTypeId,
        annualEntitlementDays: 0,
        allowPartialDay: true,
        approvalStatus: 'APPROVED',
        status: 'ACTIVE',
        createdAt: req.createdAt,
        createdBy: req.createdBy,
        version: 1
      });
    }
  }
  for (const bal of leaveBalances) {
    if (bal.leaveTypeId && !leaveTypeMap.has(bal.leaveTypeId)) {
      leaveTypeMap.set(bal.leaveTypeId, {
        id: bal.leaveTypeId,
        organizationId: bal.organizationId || 'LHSE',
        departmentId: bal.departmentId || 'ADM-FIN',
        code: bal.leaveTypeId.toUpperCase(),
        nameLo: bal.leaveTypeId,
        nameEn: bal.leaveTypeId,
        annualEntitlementDays: Math.max(0, (bal.openingBalance || 0) + (bal.accrued || 0)),
        allowPartialDay: true,
        approvalStatus: 'APPROVED',
        status: 'ACTIVE',
        createdAt: bal.updatedAt,
        createdBy: bal.createdBy,
        version: 1
      });
    }
  }

  const orderedLeaveTypes = Array.from(leaveTypeMap.values()).sort((a, b) =>
    (a.code || a.id).localeCompare(b.code || b.id)
  );

  const leaveTypeSeries: LeaveTypeSeriesMeta[] = orderedLeaveTypes.map((lt, idx) => ({
    id: lt.id,
    code: lt.code || lt.id,
    name: lang === 'en' ? lt.nameEn || lt.nameLo || lt.code : lt.nameLo || lt.nameEn || lt.code,
    annualEntitlementDays: Number(lt.annualEntitlementDays) || 0,
    color: LHSE_CHART_COLORS[idx % LHSE_CHART_COLORS.length],
    rateKey: `rate_${lt.id}`,
    daysKey: `used_${lt.id}`,
    entitledKey: `entitled_${lt.id}`
  }));

  // Build department catalog
  const unitMap = new Map<string, { departmentId: string; code: string; name: string }>();
  for (const u of units) {
    if (u.status === 'ARCHIVED') continue;
    const deptId = u.departmentId || u.id;
    unitMap.set(deptId, {
      departmentId: deptId,
      code: u.code || deptId,
      name: lang === 'en' ? u.nameEn || u.nameLo || deptId : u.nameLo || u.nameEn || deptId
    });
  }

  const ensureDept = (deptId: string) => {
    const clean = (deptId || '').trim() || 'UNASSIGNED';
    if (!unitMap.has(clean)) {
      unitMap.set(clean, {
        departmentId: clean,
        code: clean,
        name: clean
      });
    }
    return clean;
  };

  for (const emp of employees) {
    if (isEmployeeActiveForQuota(emp) && emp.departmentId) {
      ensureDept(emp.departmentId);
    }
  }
  for (const req of leaveRequests) {
    if (req.departmentId) ensureDept(req.departmentId);
  }
  for (const bal of leaveBalances) {
    if (bal.departmentId) ensureDept(bal.departmentId);
  }

  const deptList = Array.from(unitMap.values()).filter(
    (d) => selectedDepartment === 'ALL' || d.departmentId === selectedDepartment
  );

  // Filter requests & balances by selectedYear
  const scopedRequests = leaveRequests.filter((req) => {
    if (selectedYear === 'ALL') return true;
    const yr = extractRequestYear(req);
    return yr === selectedYear;
  });

  const scopedBalances = leaveBalances.filter((bal) => {
    if (selectedYear === 'ALL') return true;
    return bal.year === selectedYear;
  });

  const empDeptLookup = new Map<string, string>();
  const activeEmpsByDept = new Map<string, Set<string>>();
  for (const emp of employees) {
    if (!emp.departmentId) continue;
    empDeptLookup.set(emp.id, emp.departmentId);
    if (isEmployeeActiveForQuota(emp)) {
      if (!activeEmpsByDept.has(emp.departmentId)) {
        activeEmpsByDept.set(emp.departmentId, new Set());
      }
      activeEmpsByDept.get(emp.departmentId)!.add(emp.id);
    }
  }

  const rows: DepartmentLeaveUtilizationRow[] = [];

  for (const dept of deptList) {
    const deptEmployees = new Set<string>(activeEmpsByDept.get(dept.departmentId) || []);

    // Track per (employeeId, leaveTypeId) requests & balances within this department
    const deptRequests = scopedRequests.filter((req) => {
      const resolvedDept = req.departmentId || empDeptLookup.get(req.employeeId) || 'UNASSIGNED';
      return resolvedDept === dept.departmentId;
    });

    const deptBalances = scopedBalances.filter((bal) => {
      const resolvedDept = bal.departmentId || empDeptLookup.get(bal.employeeId) || 'UNASSIGNED';
      return resolvedDept === dept.departmentId;
    });

    for (const req of deptRequests) {
      if (req.employeeId) deptEmployees.add(req.employeeId);
    }
    for (const bal of deptBalances) {
      if (bal.employeeId) deptEmployees.add(bal.employeeId);
    }

    const headcount = deptEmployees.size;
    const byType: Record<string, LeaveTypeCellUtilization> = {};
    let totalUsedDays = 0;
    let totalEntitledDays = 0;

    const row: DepartmentLeaveUtilizationRow = {
      departmentId: dept.departmentId,
      departmentCode: dept.code,
      departmentName: dept.name,
      headcount,
      totalUsedDays: 0,
      totalEntitledDays: 0,
      overallUtilizationRate: 0,
      byType
    };

    for (const ltSeries of leaveTypeSeries) {
      const ltId = ltSeries.id;
      const typeRequests = deptRequests.filter((r) => r.leaveTypeId === ltId);
      const typeBalances = deptBalances.filter((b) => b.leaveTypeId === ltId);

      // Group per employee to avoid double-counting balances and approved requests
      const empUsedFromBal = new Map<string, number>();
      const empEntitledFromBal = new Map<string, number>();
      for (const bal of typeBalances) {
        const curUsed = empUsedFromBal.get(bal.employeeId) || 0;
        empUsedFromBal.set(bal.employeeId, curUsed + (Number(bal.used) || 0));

        const balEntitlement = Math.max(
          (Number(bal.openingBalance) || 0) + (Number(bal.accrued) || 0),
          (Number(bal.used) || 0) + (Number(bal.remaining) || 0)
        );
        const curEnt = empEntitledFromBal.get(bal.employeeId) || 0;
        empEntitledFromBal.set(bal.employeeId, curEnt + balEntitlement);
      }

      const empApprovedReqDays = new Map<string, number>();
      const empPendingReqDays = new Map<string, number>();
      let countedRequestCount = 0;

      for (const req of typeRequests) {
        const days = Number(req.daysRequested) || 0;
        if (req.status === 'APPROVED') {
          countedRequestCount += 1;
          empApprovedReqDays.set(
            req.employeeId,
            (empApprovedReqDays.get(req.employeeId) || 0) + days
          );
        } else if (
          includePending &&
          ['SUBMITTED', 'DEPARTMENT_REVIEW', 'HR_REVIEW'].includes(req.status)
        ) {
          countedRequestCount += 1;
          empPendingReqDays.set(
            req.employeeId,
            (empPendingReqDays.get(req.employeeId) || 0) + days
          );
        }
      }

      let typeUsedDays = 0;
      let typeEntitledDays = 0;
      const yearsFactor =
        selectedYear === 'ALL' && availableYears.length > 1 ? 1 : 1;

      if (deptEmployees.size > 0) {
        for (const empId of deptEmployees) {
          const balUsed = empUsedFromBal.get(empId) || 0;
          const approvedReq = empApprovedReqDays.get(empId) || 0;
          const pendingReq = empPendingReqDays.get(empId) || 0;
          const baseUsed = Math.max(balUsed, approvedReq);
          typeUsedDays += baseUsed + pendingReq;

          const balEntitled = empEntitledFromBal.get(empId);
          if (balEntitled !== undefined && balEntitled > 0) {
            typeEntitledDays += balEntitled;
          } else {
            typeEntitledDays += ltSeries.annualEntitlementDays * yearsFactor;
          }
        }
      }

      const roundedUsed = round1(typeUsedDays);
      const roundedEntitled = round1(typeEntitledDays);
      const utilizationRatePct =
        roundedEntitled > 0 ? round1((roundedUsed / roundedEntitled) * 100) : 0;

      byType[ltId] = {
        leaveTypeId: ltId,
        code: ltSeries.code,
        name: ltSeries.name,
        usedDays: roundedUsed,
        entitledDays: roundedEntitled,
        utilizationRatePct,
        requestCount: countedRequestCount
      };

      row[ltSeries.rateKey] = utilizationRatePct;
      row[ltSeries.daysKey] = roundedUsed;
      row[ltSeries.entitledKey] = roundedEntitled;

      totalUsedDays += roundedUsed;
      totalEntitledDays += roundedEntitled;
    }

    row.totalUsedDays = round1(totalUsedDays);
    row.totalEntitledDays = round1(totalEntitledDays);
    row.overallUtilizationRate =
      row.totalEntitledDays > 0
        ? round1((row.totalUsedDays / row.totalEntitledDays) * 100)
        : 0;

    rows.push(row);
  }

  rows.sort(
    (a, b) =>
      b.overallUtilizationRate - a.overallUtilizationRate ||
      b.totalUsedDays - a.totalUsedDays ||
      a.departmentCode.localeCompare(b.departmentCode)
  );

  const summaryTotalUsed = round1(rows.reduce((s, r) => s + r.totalUsedDays, 0));
  const summaryTotalEntitled = round1(rows.reduce((s, r) => s + r.totalEntitledDays, 0));
  const overallRatePct =
    summaryTotalEntitled > 0 ? round1((summaryTotalUsed / summaryTotalEntitled) * 100) : 0;
  const highestRow = rows.find((r) => r.totalEntitledDays > 0 || r.totalUsedDays > 0) || null;

  return {
    availableYears,
    leaveTypeSeries,
    rows,
    summary: {
      totalUsedDays: summaryTotalUsed,
      totalEntitledDays: summaryTotalEntitled,
      overallRatePct,
      activeDepartments: rows.filter((r) => r.headcount > 0 || r.totalUsedDays > 0).length,
      highestDeptCode: highestRow ? highestRow.departmentCode : null,
      highestRatePct: highestRow ? highestRow.overallUtilizationRate : 0
    }
  };
}
