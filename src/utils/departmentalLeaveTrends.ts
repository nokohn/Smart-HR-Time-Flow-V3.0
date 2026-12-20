import { LHSE_CHART_COLORS } from '../components/charts/ModuleAnalyticsSection';
import { formatDepartmentCode } from '../services/firestoreService';
import { matchesDepartmentScope, normalizeDepartmentKey } from './departmentScope';
import type {
  EmployeeRecord,
  LanguageCode,
  LeaveBalanceRecord,
  LeaveRequestRecord,
  LeaveTypeRecord,
  OrganizationalUnit
} from '../types/enterprise';

export type LeaveTrendGranularity = 'MONTHLY' | 'QUARTERLY';
export type LeaveTrendMetricMode = 'CUMULATIVE_RATE' | 'PERIOD_DAYS' | 'REQUEST_COUNT';
export type LeavePaceTier = 'HIGH_USAGE' | 'ON_PACE' | 'UNDER_UTILIZED' | 'NO_DATA';

export interface LeaveTrendDepartmentSeries {
  departmentId: string;
  departmentCode: string;
  departmentName: string;
  color: string;
  headcount: number;
  annualEntitledDays: number;
  ytdUsedDays: number;
  periodTotalDays: number;
  requestCount: number;
  pendingDays: number;
  remainingDays: number;
  ytdUtilizationPct: number;
  latestPeriodDays: number;
  previousPeriodDays: number;
  deltaDays: number;
  peakPeriodLabel: string | null;
  peakPeriodDays: number;
  paceTier: LeavePaceTier;
}

export interface LeaveTrendPeriodPoint {
  periodKey: string;
  label: string;
  fullLabel: string;
  orgRatePct: number;
  orgPeriodDays: number;
  orgPeriodRequests: number;
  orgCumulativeDays: number;
  paceBenchmarkPct: number;
  [deptCode: string]: string | number;
}

export interface DepartmentalLeaveTrendResult {
  year: number;
  availableYears: number[];
  leaveTypeId: string;
  granularity: LeaveTrendGranularity;
  metricMode: LeaveTrendMetricMode;
  points: LeaveTrendPeriodPoint[];
  departmentSeries: LeaveTrendDepartmentSeries[];
  summary: {
    orgYtdUtilizationPct: number;
    totalUsedDays: number;
    totalPeriodDays: number;
    totalRequests: number;
    totalEntitledDays: number;
    totalPendingDays: number;
    avgDaysPerPeriod: number;
    peakPeriodLabel: string | null;
    peakPeriodDays: number;
    latestActivePeriodLabel: string | null;
    latestActivePeriodDays: number;
    previousPeriodDays: number;
    momDeltaDays: number | null;
    momDeltaPct: number | null;
    highestDeptCode: string | null;
    highestDeptRatePct: number | null;
    topVolumeDeptCode: string | null;
    topVolumeDeptDays: number;
    highUsageDeptCount: number;
    underUtilizedDeptCount: number;
  };
}

const MONTH_LABELS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_LABELS_LO = ['ມ.ກ', 'ກ.ພ', 'ມ.ນ', 'ມ.ສ', 'ພ.ພ', 'ມິ.ຖ', 'ກ.ລ', 'ສ.ຫ', 'ກ.ຍ', 'ຕ.ລ', 'ພ.ຈ', 'ທ.ວ'];
const MONTH_FULL_EN = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December'
];
const MONTH_FULL_LO = [
  'ມັງກອນ',
  'ກຸມພາ',
  'ມີນາ',
  'ເມສາ',
  'ພຶດສະພາ',
  'ມິຖຸນາ',
  'ກໍລະກົດ',
  'ສິງຫາ',
  'ກັນຍາ',
  'ຕຸລາ',
  'ພະຈິກ',
  'ທັນວາ'
];

const DEFAULT_FALLBACK_ENTITLEMENT_DAYS = 15;
const PENDING_STATUSES = new Set(['SUBMITTED', 'DEPARTMENT_REVIEW', 'HR_REVIEW']);

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

function parseIsoYearMonth(raw?: string): { year: number; month1: number } | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  const match = /^(\d{4})-(\d{2})/.exec(trimmed);
  if (!match) return null;
  const year = Number(match[1]);
  const month1 = Number(match[2]);
  if (!Number.isFinite(year) || year < 2000 || year > 2100) return null;
  if (!Number.isFinite(month1) || month1 < 1 || month1 > 12) return null;
  return { year, month1 };
}

function isActiveForQuota(emp: EmployeeRecord): boolean {
  if (emp.status === 'ARCHIVED') return false;
  return !['TERMINATED', 'RESIGNED', 'RETIRED'].includes(emp.employmentStatus);
}

export function classifyLeavePace(
  ytdUtilizationPct: number,
  annualEntitledDays: number,
  headcount: number
): LeavePaceTier {
  if (headcount <= 0 || annualEntitledDays <= 0) return 'NO_DATA';
  if (ytdUtilizationPct >= 85) return 'HIGH_USAGE';
  if (ytdUtilizationPct >= 40) return 'ON_PACE';
  return 'UNDER_UTILIZED';
}

export function buildDepartmentalLeaveTrends(params: {
  units: ReadonlyArray<OrganizationalUnit>;
  employees: ReadonlyArray<EmployeeRecord>;
  leaveTypes: ReadonlyArray<LeaveTypeRecord>;
  leaveRequests: ReadonlyArray<LeaveRequestRecord>;
  leaveBalances: ReadonlyArray<LeaveBalanceRecord>;
  selectedDepartment?: string;
  selectedYear?: number;
  leaveTypeId?: string;
  granularity?: LeaveTrendGranularity;
  metricMode?: LeaveTrendMetricMode;
  includePending?: boolean;
  lang: LanguageCode;
  fallbackYear?: number;
}): DepartmentalLeaveTrendResult {
  const {
    units,
    employees,
    leaveTypes,
    leaveRequests,
    leaveBalances,
    selectedDepartment = 'ALL',
    leaveTypeId = 'ALL',
    granularity = 'MONTHLY',
    metricMode = 'CUMULATIVE_RATE',
    includePending = false,
    lang,
    fallbackYear = new Date().getFullYear()
  } = params;

  const isLeaveTypeFiltered = Boolean(leaveTypeId && leaveTypeId !== 'ALL');

  // Discover available years from requests and balances
  const yearSet = new Set<number>();
  leaveRequests.forEach((req) => {
    const parsed = parseIsoYearMonth(req.startDate || req.createdAt);
    if (parsed) yearSet.add(parsed.year);
  });
  leaveBalances.forEach((bal) => {
    if (Number.isFinite(bal.year) && bal.year >= 2000 && bal.year <= 2100) {
      yearSet.add(bal.year);
    }
  });
  if (yearSet.size === 0) yearSet.add(fallbackYear);
  const availableYears = Array.from(yearSet).sort((a, b) => b - a);
  const year = params.selectedYear && yearSet.has(params.selectedYear) ? params.selectedYear : availableYears[0];

  // Unified department registry scoped by selectedDepartment
  const deptRegistry = new Map<
    string,
    { departmentId: string; departmentCode: string; departmentName: string }
  >();

  units.forEach((u) => {
    if (u.status === 'ARCHIVED') return;
    const key = normalizeDepartmentKey(u.departmentId);
    if (!key || key === 'ALL') return;
    if (!matchesDepartmentScope(u.departmentId, selectedDepartment)) return;
    deptRegistry.set(key, {
      departmentId: u.departmentId,
      departmentCode: formatDepartmentCode(u.code || u.departmentId),
      departmentName: lang === 'en' ? u.nameEn || u.nameLo : u.nameLo || u.nameEn
    });
  });

  const ensureDept = (rawDeptId?: string) => {
    const key = normalizeDepartmentKey(rawDeptId);
    if (!key || key === 'ALL' || deptRegistry.has(key)) return key;
    if (!matchesDepartmentScope(rawDeptId, selectedDepartment)) return '';
    const code = formatDepartmentCode(rawDeptId || key);
    deptRegistry.set(key, {
      departmentId: rawDeptId || code,
      departmentCode: code,
      departmentName: code
    });
    return key;
  };

  const empDeptMap = new Map<string, string>();
  const activeEmpsByDept = new Map<string, Set<string>>();

  employees.forEach((emp) => {
    const key = ensureDept(emp.departmentId);
    if (!key) return;
    empDeptMap.set(emp.id, key);
    if (isActiveForQuota(emp)) {
      if (!activeEmpsByDept.has(key)) activeEmpsByDept.set(key, new Set());
      activeEmpsByDept.get(key)!.add(emp.id);
    }
  });

  leaveRequests.forEach((req) => {
    if (req.departmentId) ensureDept(req.departmentId);
  });
  leaveBalances.forEach((bal) => {
    if (bal.departmentId) ensureDept(bal.departmentId);
  });

  // Compute default annual entitlement per employee from configured active leave types
  const activeLeaveTypes = leaveTypes.filter(
    (lt) => lt.status !== 'ARCHIVED' && (!isLeaveTypeFiltered || lt.id === leaveTypeId)
  );
  const configuredPerEmployeeDays = activeLeaveTypes.reduce(
    (sum, lt) => sum + Math.max(0, Number(lt.annualEntitlementDays) || 0),
    0
  );
  const perEmployeeDefaultEntitlement =
    configuredPerEmployeeDays > 0 ? configuredPerEmployeeDays : DEFAULT_FALLBACK_ENTITLEMENT_DAYS;

  // Gather per-employee balance entitlement & used for the selected year
  const empEntitledFromBalances = new Map<string, number>();
  const empUsedFromBalances = new Map<string, number>();

  leaveBalances.forEach((bal) => {
    if (bal.year !== year) return;
    if (isLeaveTypeFiltered && bal.leaveTypeId !== leaveTypeId) return;
    const key = normalizeDepartmentKey(bal.departmentId) || empDeptMap.get(bal.employeeId) || '';
    if (!key || !deptRegistry.has(key)) return;
    if (!activeEmpsByDept.has(key)) activeEmpsByDept.set(key, new Set());
    if (bal.employeeId) activeEmpsByDept.get(key)!.add(bal.employeeId);

    const ent = Math.max(
      (Number(bal.openingBalance) || 0) + (Number(bal.accrued) || 0),
      (Number(bal.used) || 0) + (Number(bal.remaining) || 0)
    );
    const empKey = `${key}|${bal.employeeId}`;
    empEntitledFromBalances.set(empKey, (empEntitledFromBalances.get(empKey) || 0) + ent);
    empUsedFromBalances.set(empKey, (empUsedFromBalances.get(empKey) || 0) + (Number(bal.used) || 0));
  });

  // Bucket leave request days and request counts by department and period (month 1..12 or quarter 1..4)
  const periodCount = granularity === 'QUARTERLY' ? 4 : 12;
  const approvedDaysByDeptPeriod = new Map<string, number[]>();
  const pendingDaysByDeptPeriod = new Map<string, number[]>();
  const approvedReqsByDeptPeriod = new Map<string, number[]>();
  const pendingReqsByDeptPeriod = new Map<string, number[]>();
  const approvedDaysByEmp = new Map<string, number>();
  const pendingDaysByDept = new Map<string, number>();

  deptRegistry.forEach((_meta, key) => {
    approvedDaysByDeptPeriod.set(key, Array(periodCount).fill(0));
    pendingDaysByDeptPeriod.set(key, Array(periodCount).fill(0));
    approvedReqsByDeptPeriod.set(key, Array(periodCount).fill(0));
    pendingReqsByDeptPeriod.set(key, Array(periodCount).fill(0));
  });

  leaveRequests.forEach((req) => {
    if (isLeaveTypeFiltered && req.leaveTypeId !== leaveTypeId) return;
    const parsed = parseIsoYearMonth(req.startDate || req.createdAt);
    if (!parsed || parsed.year !== year) return;
    const key = normalizeDepartmentKey(req.departmentId) || empDeptMap.get(req.employeeId) || '';
    if (!key || !deptRegistry.has(key)) return;

    const days = Math.max(0, Number(req.daysRequested) || 0);
    if (days <= 0) return;

    if (!activeEmpsByDept.has(key)) activeEmpsByDept.set(key, new Set());
    if (req.employeeId) activeEmpsByDept.get(key)!.add(req.employeeId);

    const bucketIdx = granularity === 'QUARTERLY' ? Math.floor((parsed.month1 - 1) / 3) : parsed.month1 - 1;

    if (req.status === 'APPROVED') {
      approvedDaysByDeptPeriod.get(key)![bucketIdx] += days;
      approvedReqsByDeptPeriod.get(key)![bucketIdx] += 1;
      const empKey = `${key}|${req.employeeId}`;
      approvedDaysByEmp.set(empKey, (approvedDaysByEmp.get(empKey) || 0) + days);
    } else if (PENDING_STATUSES.has(req.status)) {
      pendingDaysByDept.set(key, (pendingDaysByDept.get(key) || 0) + days);
      if (includePending) {
        pendingDaysByDeptPeriod.get(key)![bucketIdx] += days;
        pendingReqsByDeptPeriod.get(key)![bucketIdx] += 1;
      }
    }
  });

  const getPeriodFullLabel = (idx: number) =>
    granularity === 'QUARTERLY'
      ? lang === 'lo'
        ? `ໄຕມາດ ${idx + 1} / ${year}`
        : `Q${idx + 1} ${year}`
      : `${lang === 'lo' ? MONTH_FULL_LO[idx] : MONTH_FULL_EN[idx]} ${year}`;

  // Compute entitlement pool and balance-reconciled YTD days per department
  const rawSeries: Array<
    Omit<LeaveTrendDepartmentSeries, 'color'> & {
      periodDays: number[];
      periodRequests: number[];
      cumulativeDays: number[];
      cumulativeRates: number[];
    }
  > = [];

  deptRegistry.forEach((meta, key) => {
    const emps = activeEmpsByDept.get(key) || new Set<string>();
    const headcount = emps.size;

    let annualEntitledDays = 0;
    let balanceAdjustmentDays = 0;

    emps.forEach((empId) => {
      const empKey = `${key}|${empId}`;
      const balEnt = empEntitledFromBalances.get(empKey);
      annualEntitledDays += balEnt && balEnt > 0 ? balEnt : perEmployeeDefaultEntitlement;

      const balUsed = empUsedFromBalances.get(empKey) || 0;
      const reqApproved = approvedDaysByEmp.get(empKey) || 0;
      if (balUsed > reqApproved) {
        balanceAdjustmentDays += balUsed - reqApproved;
      }
    });

    const appBuckets = approvedDaysByDeptPeriod.get(key) || Array(periodCount).fill(0);
    const pendBuckets = pendingDaysByDeptPeriod.get(key) || Array(periodCount).fill(0);
    const appReqBuckets = approvedReqsByDeptPeriod.get(key) || Array(periodCount).fill(0);
    const pendReqBuckets = pendingReqsByDeptPeriod.get(key) || Array(periodCount).fill(0);

    const periodDays = appBuckets.map((val, idx) => round1(val + pendBuckets[idx]));
    const periodRequests = appReqBuckets.map((val, idx) => val + pendReqBuckets[idx]);
    const periodTotalDays = round1(periodDays.reduce((sum, v) => sum + v, 0));
    const requestCount = periodRequests.reduce((sum, v) => sum + v, 0);

    // Distribute balance-only historical usage (without dated requests) into period 0 baseline so cumulative rate stays reconciled
    const cumulativeDays: number[] = [];
    let running = balanceAdjustmentDays;
    for (let i = 0; i < periodCount; i++) {
      running += periodDays[i];
      cumulativeDays.push(round1(running));
    }

    const cumulativeRates = cumulativeDays.map((cum) =>
      annualEntitledDays > 0 ? round1((cum / annualEntitledDays) * 100) : 0
    );

    const ytdUsedDays = cumulativeDays[periodCount - 1] || 0;
    const pendingDays = round1(pendingDaysByDept.get(key) || 0);
    const remainingDays = round1(Math.max(0, annualEntitledDays - ytdUsedDays));
    const ytdUtilizationPct =
      annualEntitledDays > 0 ? round1((ytdUsedDays / annualEntitledDays) * 100) : 0;

    // Identify latest non-zero period (or last period) and peak period for this department
    let lastActiveIdx = periodCount - 1;
    let deptPeakIdx = -1;
    let deptPeakDays = 0;
    for (let i = 0; i < periodCount; i++) {
      if (periodDays[i] > deptPeakDays) {
        deptPeakDays = periodDays[i];
        deptPeakIdx = i;
      }
    }
    for (let i = periodCount - 1; i >= 0; i--) {
      if (periodDays[i] > 0) {
        lastActiveIdx = i;
        break;
      }
    }
    const latestPeriodDays = periodDays[lastActiveIdx] || 0;
    const previousPeriodDays = lastActiveIdx > 0 ? periodDays[lastActiveIdx - 1] || 0 : 0;
    const deltaDays = round1(latestPeriodDays - previousPeriodDays);

    rawSeries.push({
      departmentId: meta.departmentId,
      departmentCode: meta.departmentCode,
      departmentName: meta.departmentName,
      headcount,
      annualEntitledDays: round1(annualEntitledDays),
      ytdUsedDays,
      periodTotalDays,
      requestCount,
      pendingDays,
      remainingDays,
      ytdUtilizationPct,
      latestPeriodDays,
      previousPeriodDays,
      deltaDays,
      peakPeriodLabel: deptPeakIdx >= 0 ? getPeriodFullLabel(deptPeakIdx) : null,
      peakPeriodDays: round1(deptPeakDays),
      paceTier: classifyLeavePace(ytdUtilizationPct, annualEntitledDays, headcount),
      periodDays,
      periodRequests,
      cumulativeDays,
      cumulativeRates
    });
  });

  // Sort by highest utilization rate, then used days, then code
  rawSeries.sort(
    (a, b) =>
      b.ytdUtilizationPct - a.ytdUtilizationPct ||
      b.ytdUsedDays - a.ytdUsedDays ||
      a.departmentCode.localeCompare(b.departmentCode)
  );

  const departmentSeries: LeaveTrendDepartmentSeries[] = rawSeries.map((s, idx) => ({
    departmentId: s.departmentId,
    departmentCode: s.departmentCode,
    departmentName: s.departmentName,
    color: LHSE_CHART_COLORS[idx % LHSE_CHART_COLORS.length],
    headcount: s.headcount,
    annualEntitledDays: s.annualEntitledDays,
    ytdUsedDays: s.ytdUsedDays,
    periodTotalDays: s.periodTotalDays,
    requestCount: s.requestCount,
    pendingDays: s.pendingDays,
    remainingDays: s.remainingDays,
    ytdUtilizationPct: s.ytdUtilizationPct,
    latestPeriodDays: s.latestPeriodDays,
    previousPeriodDays: s.previousPeriodDays,
    deltaDays: s.deltaDays,
    peakPeriodLabel: s.peakPeriodLabel,
    peakPeriodDays: s.peakPeriodDays,
    paceTier: s.paceTier
  }));

  const totalEntitledDays = round1(rawSeries.reduce((s, d) => s + d.annualEntitledDays, 0));
  const totalUsedDays = round1(rawSeries.reduce((s, d) => s + d.ytdUsedDays, 0));
  const totalPeriodDays = round1(rawSeries.reduce((s, d) => s + d.periodTotalDays, 0));
  const totalRequests = rawSeries.reduce((s, d) => s + d.requestCount, 0);
  const totalPendingDays = round1(rawSeries.reduce((s, d) => s + d.pendingDays, 0));

  // Build period-by-period chart points
  const points: LeaveTrendPeriodPoint[] = [];
  let peakPeriodLabel: string | null = null;
  let peakPeriodDays = 0;
  let latestActiveIdx = -1;

  for (let i = 0; i < periodCount; i++) {
    const label =
      granularity === 'QUARTERLY'
        ? `Q${i + 1}`
        : lang === 'lo'
        ? MONTH_LABELS_LO[i]
        : MONTH_LABELS_EN[i];
    const fullLabel = getPeriodFullLabel(i);
    const periodKey =
      granularity === 'QUARTERLY' ? `${year}-Q${i + 1}` : `${year}-${String(i + 1).padStart(2, '0')}`;

    const orgPeriodDays = round1(rawSeries.reduce((sum, d) => sum + d.periodDays[i], 0));
    const orgPeriodRequests = rawSeries.reduce((sum, d) => sum + d.periodRequests[i], 0);
    const orgCumulativeDays = round1(rawSeries.reduce((sum, d) => sum + d.cumulativeDays[i], 0));
    const orgRatePct =
      totalEntitledDays > 0 ? round1((orgCumulativeDays / totalEntitledDays) * 100) : 0;
    const paceBenchmarkPct = round1(((i + 1) / periodCount) * 100);

    if (orgPeriodDays > 0 || orgPeriodRequests > 0) {
      latestActiveIdx = i;
    }

    if (orgPeriodDays > peakPeriodDays) {
      peakPeriodDays = orgPeriodDays;
      peakPeriodLabel = fullLabel;
    }

    const pt: LeaveTrendPeriodPoint = {
      periodKey,
      label,
      fullLabel,
      orgRatePct,
      orgPeriodDays,
      orgPeriodRequests,
      orgCumulativeDays,
      paceBenchmarkPct
    };

    rawSeries.forEach((d) => {
      pt[d.departmentCode] =
        metricMode === 'CUMULATIVE_RATE'
          ? d.cumulativeRates[i]
          : metricMode === 'REQUEST_COUNT'
          ? d.periodRequests[i]
          : d.periodDays[i];
      pt[`days_${d.departmentCode}`] = d.periodDays[i];
      pt[`req_${d.departmentCode}`] = d.periodRequests[i];
    });

    points.push(pt);
  }

  const orgYtdUtilizationPct =
    totalEntitledDays > 0 ? round1((totalUsedDays / totalEntitledDays) * 100) : 0;

  const ratedDepts = departmentSeries.filter((d) => d.annualEntitledDays > 0 && d.headcount > 0);
  const highestDept = ratedDepts[0] || null;

  const sortedByVolume = [...departmentSeries].sort(
    (a, b) => b.periodTotalDays - a.periodTotalDays || b.requestCount - a.requestCount
  );
  const topVolumeDept = sortedByVolume[0] && sortedByVolume[0].periodTotalDays > 0 ? sortedByVolume[0] : null;

  const activePeriodsCount = latestActiveIdx >= 0 ? latestActiveIdx + 1 : 0;
  const avgDaysPerPeriod = activePeriodsCount > 0 ? round1(totalPeriodDays / activePeriodsCount) : 0;

  const latestActivePoint = latestActiveIdx >= 0 ? points[latestActiveIdx] : null;
  const previousPoint = latestActiveIdx > 0 ? points[latestActiveIdx - 1] : null;
  const latestActivePeriodDays = latestActivePoint ? latestActivePoint.orgPeriodDays : 0;
  const previousPeriodDays = previousPoint ? previousPoint.orgPeriodDays : 0;
  const momDeltaDays =
    latestActivePoint && previousPoint ? round1(latestActivePeriodDays - previousPeriodDays) : null;
  const momDeltaPct =
    momDeltaDays !== null && previousPeriodDays > 0
      ? round1((momDeltaDays / previousPeriodDays) * 100)
      : null;

  return {
    year,
    availableYears,
    leaveTypeId: isLeaveTypeFiltered ? leaveTypeId : 'ALL',
    granularity,
    metricMode,
    points,
    departmentSeries,
    summary: {
      orgYtdUtilizationPct,
      totalUsedDays,
      totalPeriodDays,
      totalRequests,
      totalEntitledDays,
      totalPendingDays,
      avgDaysPerPeriod,
      peakPeriodLabel,
      peakPeriodDays,
      latestActivePeriodLabel: latestActivePoint ? latestActivePoint.fullLabel : null,
      latestActivePeriodDays,
      previousPeriodDays,
      momDeltaDays,
      momDeltaPct,
      highestDeptCode: highestDept ? highestDept.departmentCode : null,
      highestDeptRatePct: highestDept ? highestDept.ytdUtilizationPct : null,
      topVolumeDeptCode: topVolumeDept ? topVolumeDept.departmentCode : null,
      topVolumeDeptDays: topVolumeDept ? topVolumeDept.periodTotalDays : 0,
      highUsageDeptCount: departmentSeries.filter((d) => d.paceTier === 'HIGH_USAGE').length,
      underUtilizedDeptCount: departmentSeries.filter((d) => d.paceTier === 'UNDER_UTILIZED').length
    }
  };
}
