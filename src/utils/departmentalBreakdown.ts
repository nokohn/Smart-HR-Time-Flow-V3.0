import type {
  AttendanceEventRecord,
  EmployeeRecord,
  LanguageCode,
  OrganizationalUnit
} from '../types/enterprise';
import { formatDepartmentCode } from '../services/firestoreService';
import { matchesDepartmentScope, normalizeDepartmentKey } from './departmentScope';

export type AttendanceWindowKey = 'TODAY' | '7D' | '30D' | 'ALL';
export type DivisionSortKey = 'HEADCOUNT' | 'ATTENDANCE' | 'CODE';
export type AttendanceHealthTier = 'EXCELLENT' | 'ON_TARGET' | 'WATCH' | 'CRITICAL' | 'NO_DATA';

export interface DivisionBreakdownRow {
  departmentId: string;
  departmentCode: string;
  departmentName: string;
  unitType: OrganizationalUnit['unitType'];
  totalHeadcount: number;
  activeHeadcount: number;
  presentEmployeeDays: number;
  expectedEmployeeDays: number;
  todayPresentCount: number;
  lateEventDays: number;
  attendanceRatePct: number;
  onTimeRatePct: number;
  hasAttendanceData: boolean;
  healthTier: AttendanceHealthTier;
}

export interface DepartmentalBreakdownResult {
  rows: DivisionBreakdownRow[];
  windowKey: AttendanceWindowKey;
  observedWorkdays: number;
  summary: {
    divisionCount: number;
    totalActiveHeadcount: number;
    totalHeadcount: number;
    orgAttendanceRatePct: number;
    divisionsMeetingTarget: number;
    topDivisionCode: string | null;
    topDivisionRatePct: number | null;
    largestDivisionCode: string | null;
    largestDivisionHeadcount: number;
  };
}

export const ATTENDANCE_TARGET_PCT = 90;

export function classifyAttendanceHealth(
  ratePct: number,
  hasAttendanceData: boolean,
  activeHeadcount: number
): AttendanceHealthTier {
  if (activeHeadcount <= 0 || !hasAttendanceData) return 'NO_DATA';
  if (ratePct >= 95) return 'EXCELLENT';
  if (ratePct >= ATTENDANCE_TARGET_PCT) return 'ON_TARGET';
  if (ratePct >= 75) return 'WATCH';
  return 'CRITICAL';
}

function shiftIsoDateDays(baseIso: string, deltaDays: number): string {
  const [y, m, d] = baseIso.split('-').map(Number);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return baseIso;
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

function isDateWithinWindow(workDate: string, todayIso: string, windowKey: AttendanceWindowKey): boolean {
  if (!workDate) return false;
  if (windowKey === 'ALL') return true;
  if (windowKey === 'TODAY') return workDate === todayIso;
  const lookbackDays = windowKey === '7D' ? 6 : 29;
  const minIso = shiftIsoDateDays(todayIso, -lookbackDays);
  return workDate >= minIso && workDate <= todayIso;
}

function isActiveEmployee(emp: EmployeeRecord): boolean {
  if (emp.employmentStatus === 'TERMINATED' || emp.employmentStatus === 'RESIGNED') return false;
  return emp.employmentStatus === 'ACTIVE' && emp.status === 'ACTIVE';
}

export function buildDepartmentalBreakdown(params: {
  units: ReadonlyArray<OrganizationalUnit>;
  employees: ReadonlyArray<EmployeeRecord>;
  attendanceEvents: ReadonlyArray<AttendanceEventRecord>;
  selectedDepartment?: string;
  windowKey?: AttendanceWindowKey;
  sortBy?: DivisionSortKey;
  lang: LanguageCode;
  todayIso?: string;
}): DepartmentalBreakdownResult {
  const {
    units,
    employees,
    attendanceEvents,
    selectedDepartment = 'ALL',
    windowKey = '30D',
    sortBy = 'HEADCOUNT',
    lang,
    todayIso = new Date().toISOString().slice(0, 10)
  } = params;

  // Build unified division registry: all units + any extra departmentIds referenced in employees/events
  const divisionMap = new Map<
    string,
    {
      departmentId: string;
      departmentCode: string;
      departmentName: string;
      unitType: OrganizationalUnit['unitType'];
    }
  >();

  units.forEach((u) => {
    const key = normalizeDepartmentKey(u.departmentId);
    if (!key || key === 'ALL') return;
    if (!matchesDepartmentScope(u.departmentId, selectedDepartment)) return;
    divisionMap.set(key, {
      departmentId: u.departmentId,
      departmentCode: formatDepartmentCode(u.code || u.departmentId),
      departmentName: lang === 'lo' ? u.nameLo : u.nameEn,
      unitType: u.unitType
    });
  });

  const registerFallbackDivision = (rawDeptId?: string) => {
    const key = normalizeDepartmentKey(rawDeptId);
    if (!key || key === 'ALL' || divisionMap.has(key)) return;
    if (!matchesDepartmentScope(rawDeptId, selectedDepartment)) return;
    const code = formatDepartmentCode(rawDeptId || key);
    divisionMap.set(key, {
      departmentId: rawDeptId || code,
      departmentCode: code,
      departmentName: code,
      unitType: code === 'BOD' ? 'EXECUTIVE_MANAGEMENT' : 'DEPARTMENT'
    });
  };

  employees.forEach((e) => registerFallbackDivision(e.departmentId));
  attendanceEvents.forEach((ev) => registerFallbackDivision(ev.departmentId));

  // Index employees by normalized division key and by employeeId
  const totalByDiv = new Map<string, number>();
  const activeByDiv = new Map<string, number>();
  const empDeptLookup = new Map<string, string>();

  employees.forEach((emp) => {
    const key = normalizeDepartmentKey(emp.departmentId);
    if (!key || !divisionMap.has(key)) return;
    empDeptLookup.set(emp.id, key);
    totalByDiv.set(key, (totalByDiv.get(key) || 0) + 1);
    if (isActiveEmployee(emp)) {
      activeByDiv.set(key, (activeByDiv.get(key) || 0) + 1);
    }
  });

  // Filter attendance events to selected window and deduplicate by (division, employeeId, workDate)
  const windowWorkDates = new Set<string>();
  const presentKeysByDiv = new Map<string, Set<string>>();
  const lateKeysByDiv = new Map<string, Set<string>>();
  const todayPresentByDiv = new Map<string, Set<string>>();

  attendanceEvents.forEach((ev) => {
    const divKey = normalizeDepartmentKey(ev.departmentId) || empDeptLookup.get(ev.employeeId) || '';
    if (!divKey || !divisionMap.has(divKey)) return;

    const isPresentEvent = ev.attendanceStatus !== 'ABSENT';
    const dayEmpKey = `${ev.employeeId}|${ev.workDate}`;

    if (ev.workDate === todayIso && isPresentEvent) {
      if (!todayPresentByDiv.has(divKey)) todayPresentByDiv.set(divKey, new Set());
      todayPresentByDiv.get(divKey)!.add(ev.employeeId);
    }

    if (!isDateWithinWindow(ev.workDate, todayIso, windowKey)) return;
    if (ev.workDate) windowWorkDates.add(ev.workDate);

    if (isPresentEvent) {
      if (!presentKeysByDiv.has(divKey)) presentKeysByDiv.set(divKey, new Set());
      presentKeysByDiv.get(divKey)!.add(dayEmpKey);
      if (ev.attendanceStatus === 'LATE') {
        if (!lateKeysByDiv.has(divKey)) lateKeysByDiv.set(divKey, new Set());
        lateKeysByDiv.get(divKey)!.add(dayEmpKey);
      }
    }
  });

  const observedWorkdays =
    windowKey === 'TODAY' ? 1 : windowWorkDates.size > 0 ? windowWorkDates.size : 0;

  const rows: DivisionBreakdownRow[] = Array.from(divisionMap.entries()).map(([key, meta]) => {
    const totalHeadcount = totalByDiv.get(key) || 0;
    const activeHeadcount = activeByDiv.get(key) || 0;
    const presentSet = presentKeysByDiv.get(key);
    const lateSet = lateKeysByDiv.get(key);
    const todaySet = todayPresentByDiv.get(key);

    const presentEmployeeDays = presentSet ? presentSet.size : 0;
    const lateEventDays = lateSet ? lateSet.size : 0;
    const todayPresentCount = todaySet ? todaySet.size : 0;
    const expectedEmployeeDays =
      observedWorkdays > 0 ? activeHeadcount * observedWorkdays : 0;

    const hasAttendanceData = expectedEmployeeDays > 0 && windowWorkDates.size > 0;
    const rawRate =
      hasAttendanceData && expectedEmployeeDays > 0
        ? (presentEmployeeDays / expectedEmployeeDays) * 100
        : 0;
    const attendanceRatePct = Math.min(100, Math.max(0, Math.round(rawRate * 10) / 10));

    const onTimeDays = Math.max(0, presentEmployeeDays - lateEventDays);
    const onTimeRatePct =
      presentEmployeeDays > 0
        ? Math.min(100, Math.max(0, Math.round((onTimeDays / presentEmployeeDays) * 1000) / 10))
        : 0;

    return {
      departmentId: meta.departmentId,
      departmentCode: meta.departmentCode,
      departmentName: meta.departmentName,
      unitType: meta.unitType,
      totalHeadcount,
      activeHeadcount,
      presentEmployeeDays,
      expectedEmployeeDays,
      todayPresentCount,
      lateEventDays,
      attendanceRatePct,
      onTimeRatePct,
      hasAttendanceData,
      healthTier: classifyAttendanceHealth(attendanceRatePct, hasAttendanceData, activeHeadcount)
    };
  });

  rows.sort((a, b) => {
    if (sortBy === 'ATTENDANCE') {
      if (b.attendanceRatePct !== a.attendanceRatePct) return b.attendanceRatePct - a.attendanceRatePct;
      if (b.activeHeadcount !== a.activeHeadcount) return b.activeHeadcount - a.activeHeadcount;
      return a.departmentCode.localeCompare(b.departmentCode);
    }
    if (sortBy === 'CODE') {
      if (a.unitType !== b.unitType) return a.unitType === 'EXECUTIVE_MANAGEMENT' ? -1 : 1;
      return a.departmentCode.localeCompare(b.departmentCode);
    }
    // HEADCOUNT (default)
    if (b.activeHeadcount !== a.activeHeadcount) return b.activeHeadcount - a.activeHeadcount;
    if (b.attendanceRatePct !== a.attendanceRatePct) return b.attendanceRatePct - a.attendanceRatePct;
    return a.departmentCode.localeCompare(b.departmentCode);
  });

  const totalActiveHeadcount = rows.reduce((sum, r) => sum + r.activeHeadcount, 0);
  const totalHeadcount = rows.reduce((sum, r) => sum + r.totalHeadcount, 0);
  const totalPresentDays = rows.reduce((sum, r) => sum + r.presentEmployeeDays, 0);
  const totalExpectedDays = rows.reduce((sum, r) => sum + r.expectedEmployeeDays, 0);

  const orgAttendanceRatePct =
    totalExpectedDays > 0 && windowWorkDates.size > 0
      ? Math.min(100, Math.max(0, Math.round((totalPresentDays / totalExpectedDays) * 1000) / 10))
      : 0;

  const divisionsMeetingTarget = rows.filter(
    (r) => r.hasAttendanceData && r.attendanceRatePct >= ATTENDANCE_TARGET_PCT
  ).length;

  const ratedRows = rows.filter((r) => r.hasAttendanceData && r.activeHeadcount > 0);
  const topAttendanceRow = [...ratedRows].sort(
    (a, b) => b.attendanceRatePct - a.attendanceRatePct || b.activeHeadcount - a.activeHeadcount
  )[0];

  const largestRow = [...rows].sort(
    (a, b) => b.activeHeadcount - a.activeHeadcount || a.departmentCode.localeCompare(b.departmentCode)
  )[0];

  return {
    rows,
    windowKey,
    observedWorkdays,
    summary: {
      divisionCount: rows.length,
      totalActiveHeadcount,
      totalHeadcount,
      orgAttendanceRatePct,
      divisionsMeetingTarget,
      topDivisionCode: topAttendanceRow ? topAttendanceRow.departmentCode : null,
      topDivisionRatePct: topAttendanceRow ? topAttendanceRow.attendanceRatePct : null,
      largestDivisionCode: largestRow && largestRow.activeHeadcount > 0 ? largestRow.departmentCode : null,
      largestDivisionHeadcount: largestRow ? largestRow.activeHeadcount : 0
    }
  };
}
