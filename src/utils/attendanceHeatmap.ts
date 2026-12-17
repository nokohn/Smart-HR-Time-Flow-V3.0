import type {
  AttendanceEventRecord,
  EmployeeRecord,
  HolidayRecord,
  LanguageCode,
  LeaveRequestRecord,
  OfficeRecord,
  OrganizationalUnit
} from '../types/enterprise';
import { formatDepartmentCode } from '../services/firestoreService';
import { matchesDepartmentScope, normalizeDepartmentKey } from './departmentScope';

export type HeatmapWeekWindow = 4 | 8 | 12;
export type AbsenteeismBasis = 'TOTAL_AWAY' | 'UNEXCUSED_ONLY';
export type AbsenteeismIntensityTier =
  | 'LOW'
  | 'MODERATE'
  | 'ELEVATED'
  | 'PEAK'
  | 'HOLIDAY'
  | 'WEEKEND'
  | 'FUTURE'
  | 'NO_DATA';

export interface HeatmapOfficeOption {
  officeId: string;
  officeCode: string;
  officeName: string;
  address?: string;
  departmentKeys: string[];
  headcount: number;
}

export interface HeatmapOfficeDayBreakdown {
  officeId: string;
  officeCode: string;
  officeName: string;
  headcount: number;
  presentCount: number;
  lateCount: number;
  onLeaveCount: number;
  unexcusedAbsentCount: number;
  totalAbsentCount: number;
  absenteeismRatePct: number;
  hasActivityData: boolean;
}

export interface HeatmapDivisionDayBreakdown {
  departmentId: string;
  departmentCode: string;
  departmentName: string;
  headcount: number;
  presentCount: number;
  onLeaveCount: number;
  unexcusedAbsentCount: number;
  totalAbsentCount: number;
  absenteeismRatePct: number;
}

export interface HeatmapDayCell {
  dateIso: string;
  dayOfMonth: number;
  monthIndex: number; // 0-11
  weekdayIndex: number; // 0=Mon ... 6=Sun
  isWeekend: boolean;
  isToday: boolean;
  isFuture: boolean;
  holidayName: string | null;
  headcount: number;
  presentCount: number;
  lateCount: number;
  onLeaveCount: number;
  unexcusedAbsentCount: number;
  totalAbsentCount: number;
  absenteeismRatePct: number;
  attendanceRatePct: number;
  hasActivityData: boolean;
  tier: AbsenteeismIntensityTier;
  officeBreakdown: HeatmapOfficeDayBreakdown[];
  divisionBreakdown: HeatmapDivisionDayBreakdown[];
}

export interface HeatmapWeekRow {
  weekKey: string; // e.g. 2026-W50
  isoWeekNumber: number;
  startDateIso: string;
  endDateIso: string;
  rangeLabel: string;
  days: HeatmapDayCell[];
  observedDays: number;
  avgAbsenteeismRatePct: number;
  totalAbsentEmployeeDays: number;
}

export interface HeatmapWeekdayPattern {
  weekdayIndex: number; // 0=Mon ... 6=Sun
  shortLabel: string;
  fullLabel: string;
  observedDays: number;
  avgAbsenteeismRatePct: number;
  totalAbsentEmployeeDays: number;
  isPeakWeekday: boolean;
}

export interface HeatmapOfficeSummaryRow {
  officeId: string;
  officeCode: string;
  officeName: string;
  address?: string;
  headcount: number;
  observedDays: number;
  avgAbsenteeismRatePct: number;
  avgAttendanceRatePct: number;
  peakDayIso: string | null;
  peakDayRatePct: number | null;
  peakDayAbsentCount: number;
  peakWeekdayIndex: number | null;
  peakWeekdayLabel: string | null;
  totalAbsentEmployeeDays: number;
  unexcusedEmployeeDays: number;
  onLeaveEmployeeDays: number;
}

export interface WeeklyAttendanceHeatmapResult {
  weeks: HeatmapWeekRow[];
  weekdayPatterns: HeatmapWeekdayPattern[];
  officeOptions: HeatmapOfficeOption[];
  officeSummaries: HeatmapOfficeSummaryRow[];
  activeOfficeId: string;
  weeksCount: HeatmapWeekWindow;
  basis: AbsenteeismBasis;
  includeWeekends: boolean;
  rangeStartIso: string;
  rangeEndIso: string;
  todayIso: string;
  summary: {
    observedWorkdays: number;
    scopedHeadcount: number;
    avgAbsenteeismRatePct: number;
    avgAttendanceRatePct: number;
    totalAbsentEmployeeDays: number;
    totalOnLeaveEmployeeDays: number;
    totalUnexcusedEmployeeDays: number;
    peakDayIso: string | null;
    peakDayRatePct: number | null;
    peakDayAbsentCount: number;
    peakWeekdayIndex: number | null;
    peakWeekdayLabel: string | null;
    peakWeekdayRatePct: number | null;
    highestImpactOfficeCode: string | null;
    highestImpactOfficeName: string | null;
    highestImpactOfficeRatePct: number | null;
  };
}

const WEEKDAY_LABELS_EN = [
  { short: 'Mon', full: 'Monday' },
  { short: 'Tue', full: 'Tuesday' },
  { short: 'Wed', full: 'Wednesday' },
  { short: 'Thu', full: 'Thursday' },
  { short: 'Fri', full: 'Friday' },
  { short: 'Sat', full: 'Saturday' },
  { short: 'Sun', full: 'Sunday' }
];

const WEEKDAY_LABELS_LO = [
  { short: 'ຈັນ', full: 'ວັນຈັນ' },
  { short: 'ຄານ', full: 'ວັນອັງຄານ' },
  { short: 'ພຸດ', full: 'ວັນພຸດ' },
  { short: 'ພະຫັດ', full: 'ວັນພະຫັດ' },
  { short: 'ສຸກ', full: 'ວັນສຸກ' },
  { short: 'ເສົາ', full: 'ວັນເສົາ' },
  { short: 'ທິດ', full: 'ວັນອາທິດ' }
];

const MONTH_SHORT_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_SHORT_LO = ['ມ.ກ.', 'ກ.ພ.', 'ມ.ນ.', 'ມ.ສ.', 'ພ.ພ.', 'ມ.ຖ.', 'ກ.ລ.', 'ສ.ຫ.', 'ກ.ຍ.', 'ຕ.ລ.', 'ພ.ຈ.', 'ທ.ວ.'];

const PRESENT_STATUSES = new Set([
  'PRESENT',
  'LATE',
  'BUSINESS_TRIP',
  'MISSING_CHECKOUT',
  'PENDING_REVIEW'
]);

export function classifyAbsenteeismIntensity(params: {
  ratePct: number;
  hasActivityData: boolean;
  isFuture: boolean;
  isHoliday: boolean;
  isWeekend: boolean;
}): AbsenteeismIntensityTier {
  const { ratePct, hasActivityData, isFuture, isHoliday, isWeekend } = params;
  if (isHoliday) return 'HOLIDAY';
  if (isFuture) return 'FUTURE';
  if (isWeekend && !hasActivityData) return 'WEEKEND';
  if (!hasActivityData) return 'NO_DATA';
  if (ratePct >= 22) return 'PEAK';
  if (ratePct >= 12) return 'ELEVATED';
  if (ratePct >= 5) return 'MODERATE';
  return 'LOW';
}

export function getVientianeTodayIso(now: Date = new Date()): string {
  try {
    const formatted = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Vientiane',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(now);
    if (/^\d{4}-\d{2}-\d{2}$/.test(formatted)) return formatted;
  } catch {
    // fallback below
  }
  return now.toISOString().slice(0, 10);
}

function parseIsoUtc(dateIso: string): Date {
  const [y, m, d] = dateIso.split('-').map(Number);
  return new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1));
}

function toIsoUtc(dt: Date): string {
  return dt.toISOString().slice(0, 10);
}

function addDaysIso(dateIso: string, delta: number): string {
  const dt = parseIsoUtc(dateIso);
  dt.setUTCDate(dt.getUTCDate() + delta);
  return toIsoUtc(dt);
}

/** Returns 0 = Monday ... 6 = Sunday */
function getMondayBasedWeekday(dateIso: string): number {
  const day = parseIsoUtc(dateIso).getUTCDay(); // 0=Sun..6=Sat
  return (day + 6) % 7;
}

function getMondayOfWeek(dateIso: string): string {
  const offset = getMondayBasedWeekday(dateIso);
  return addDaysIso(dateIso, -offset);
}

function getIsoWeekInfo(dateIso: string): { year: number; week: number } {
  const dt = parseIsoUtc(dateIso);
  const dayNum = dt.getUTCDay() || 7;
  dt.setUTCDate(dt.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((dt.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return { year: dt.getUTCFullYear(), week };
}

function formatShortDate(dateIso: string, lang: LanguageCode): string {
  const [, mStr, dStr] = dateIso.split('-');
  const mIdx = Math.max(0, Math.min(11, Number(mStr) - 1));
  const dayNum = Number(dStr);
  const months = lang === 'lo' ? MONTH_SHORT_LO : MONTH_SHORT_EN;
  return lang === 'lo' ? `${dayNum} ${months[mIdx]}` : `${months[mIdx]} ${dayNum}`;
}

function isActiveEmployee(emp: EmployeeRecord): boolean {
  if (emp.employmentStatus === 'TERMINATED' || emp.employmentStatus === 'RESIGNED') return false;
  return emp.employmentStatus === 'ACTIVE' && emp.status === 'ACTIVE';
}

function slugifyOfficeKey(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'HQ_OFFICE';
}

function deriveShortOfficeCode(name: string): string {
  const cleaned = name.trim();
  if (!cleaned) return 'HQ';
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length === 1) return words[0].slice(0, 6).toUpperCase();
  const initials = words
    .map((w) => w[0])
    .join('')
    .toUpperCase()
    .slice(0, 6);
  return initials || 'HQ';
}

function expandIsoDateRange(startIso: string, endIso: string, minIso: string, maxIso: string): string[] {
  if (!startIso || !endIso) return [];
  const effectiveStart = startIso < minIso ? minIso : startIso;
  const effectiveEnd = endIso > maxIso ? maxIso : endIso;
  if (effectiveStart > effectiveEnd) return [];

  const result: string[] = [];
  let cursor = effectiveStart;
  let guard = 0;
  while (cursor <= effectiveEnd && guard < 120) {
    result.push(cursor);
    cursor = addDaysIso(cursor, 1);
    guard += 1;
  }
  return result;
}

export function buildWeeklyAttendanceHeatmap(params: {
  units: ReadonlyArray<OrganizationalUnit>;
  offices?: ReadonlyArray<OfficeRecord>;
  employees: ReadonlyArray<EmployeeRecord>;
  attendanceEvents: ReadonlyArray<AttendanceEventRecord>;
  leaveRequests?: ReadonlyArray<LeaveRequestRecord>;
  holidays?: ReadonlyArray<HolidayRecord>;
  selectedDepartment?: string;
  selectedOfficeId?: string;
  weeksCount?: HeatmapWeekWindow;
  weekOffset?: number; // 0 = ends on current week, -1 = shifted 1 week earlier, etc.
  includeWeekends?: boolean;
  basis?: AbsenteeismBasis;
  lang: LanguageCode;
  todayIso?: string;
}): WeeklyAttendanceHeatmapResult {
  const {
    units,
    offices = [],
    employees,
    attendanceEvents,
    leaveRequests = [],
    holidays = [],
    selectedDepartment = 'ALL',
    selectedOfficeId = 'ALL',
    weeksCount = 8,
    weekOffset = 0,
    includeWeekends = false,
    basis = 'TOTAL_AWAY',
    lang,
    todayIso = getVientianeTodayIso()
  } = params;

  const weekdayLabels = lang === 'lo' ? WEEKDAY_LABELS_LO : WEEKDAY_LABELS_EN;

  // 1. Register scoped divisions
  const divisionMeta = new Map<
    string,
    {
      departmentId: string;
      departmentCode: string;
      departmentName: string;
      officeLocation?: string;
    }
  >();

  units.forEach((u) => {
    const key = normalizeDepartmentKey(u.departmentId);
    if (!key || key === 'ALL') return;
    if (!matchesDepartmentScope(u.departmentId, selectedDepartment)) return;
    divisionMeta.set(key, {
      departmentId: u.departmentId,
      departmentCode: formatDepartmentCode(u.code || u.departmentId),
      departmentName: lang === 'lo' ? u.nameLo : u.nameEn,
      officeLocation: u.officeLocation?.trim() || undefined
    });
  });

  const ensureDivision = (rawDeptId?: string) => {
    const key = normalizeDepartmentKey(rawDeptId);
    if (!key || key === 'ALL' || divisionMeta.has(key)) return;
    if (!matchesDepartmentScope(rawDeptId, selectedDepartment)) return;
    const code = formatDepartmentCode(rawDeptId || key);
    divisionMeta.set(key, {
      departmentId: rawDeptId || code,
      departmentCode: code,
      departmentName: code
    });
  };

  employees.forEach((e) => ensureDivision(e.departmentId));
  attendanceEvents.forEach((ev) => ensureDivision(ev.departmentId));

  // 2. Build LHSE Office registry & map each departmentKey -> officeId
  const activeOffices = offices.filter((o) => o.status === 'ACTIVE');
  const officeById = new Map<
    string,
    {
      officeId: string;
      officeCode: string;
      officeName: string;
      address?: string;
      departmentKeys: Set<string>;
    }
  >();
  const deptToOfficeId = new Map<string, string>();

  // First honor explicit active OfficeRecord entries
  const fallbackGlobalOffice = activeOffices.find((o) => {
    const k = normalizeDepartmentKey(o.departmentId);
    return !k || k === 'ALL' || k === 'LHSE' || k === 'BOD';
  });

  activeOffices.forEach((o) => {
    const deptKey = normalizeDepartmentKey(o.departmentId);
    const matchesSelected =
      selectedDepartment === 'ALL' ||
      !deptKey ||
      deptKey === 'ALL' ||
      deptKey === 'LHSE' ||
      matchesDepartmentScope(o.departmentId, selectedDepartment);
    if (!matchesSelected) return;

    officeById.set(o.id, {
      officeId: o.id,
      officeCode: (o.code || deriveShortOfficeCode(o.nameEn || o.nameLo)).toUpperCase(),
      officeName: lang === 'lo' ? o.nameLo || o.nameEn : o.nameEn || o.nameLo,
      address: o.address,
      departmentKeys: new Set()
    });

    if (deptKey && deptKey !== 'ALL' && deptKey !== 'LHSE' && divisionMeta.has(deptKey)) {
      if (!deptToOfficeId.has(deptKey)) {
        deptToOfficeId.set(deptKey, o.id);
        officeById.get(o.id)!.departmentKeys.add(deptKey);
      }
    }
  });

  // Next map remaining divisions via unit.officeLocation or fallback global office
  divisionMeta.forEach((meta, deptKey) => {
    if (deptToOfficeId.has(deptKey)) return;

    if (meta.officeLocation) {
      // Try matching an existing OfficeRecord by name/code/address/HQ or Hongsa keywords
      const locLower = meta.officeLocation.toLowerCase();
      const isVientianeHqLoc =
        locLower.includes('vientiane') || locLower.includes('hq') || locLower.includes('ວຽງຈັນ') || locLower.includes('ສຳນັກງານໃຫຍ່');
      const isHongsaLoc =
        locLower.includes('hongsa') || locLower.includes('ຫົງສາ') || locLower.includes('ຂີ້ເທົ່າລອຍ');

      const matchedOffice = Array.from(officeById.values()).find((off) => {
        const offNameLower = off.officeName.toLowerCase();
        const offCodeLower = off.officeCode.toLowerCase();
        const offAddrLower = (off.address || '').toLowerCase();
        if (
          offNameLower === locLower ||
          offCodeLower === locLower ||
          offNameLower.includes(locLower) ||
          locLower.includes(offNameLower) ||
          (offAddrLower && (offAddrLower.includes(locLower) || locLower.includes(offAddrLower)))
        ) {
          return true;
        }
        if (
          isVientianeHqLoc &&
          (off.officeId === 'off-lhse-hq' ||
            offCodeLower === 'vte-hq' ||
            offNameLower.includes('hq') ||
            offNameLower.includes('vientiane') ||
            offNameLower.includes('ສຳນັກງານໃຫຍ່'))
        ) {
          return true;
        }
        if (
          isHongsaLoc &&
          (off.officeId === 'off-flyash-hongsa' ||
            offCodeLower === 'hgs-fa' ||
            offNameLower.includes('hongsa') ||
            offNameLower.includes('ຫົງສາ'))
        ) {
          return true;
        }
        return false;
      });
      if (matchedOffice) {
        deptToOfficeId.set(deptKey, matchedOffice.officeId);
        matchedOffice.departmentKeys.add(deptKey);
        return;
      }

      const derivedId = `LOC_${slugifyOfficeKey(meta.officeLocation)}`;
      if (!officeById.has(derivedId)) {
        officeById.set(derivedId, {
          officeId: derivedId,
          officeCode: deriveShortOfficeCode(meta.officeLocation),
          officeName: meta.officeLocation,
          departmentKeys: new Set()
        });
      }
      deptToOfficeId.set(deptKey, derivedId);
      officeById.get(derivedId)!.departmentKeys.add(deptKey);
      return;
    }

    if (fallbackGlobalOffice && officeById.has(fallbackGlobalOffice.id)) {
      deptToOfficeId.set(deptKey, fallbackGlobalOffice.id);
      officeById.get(fallbackGlobalOffice.id)!.departmentKeys.add(deptKey);
      return;
    }

    const defaultHqId = 'LOC_LHSE_HQ';
    if (!officeById.has(defaultHqId)) {
      officeById.set(defaultHqId, {
        officeId: defaultHqId,
        officeCode: 'VTE-HQ',
        officeName: lang === 'lo' ? 'ສຳນັກງານໃຫຍ່ LHSE' : 'LHSE Headquarters',
        departmentKeys: new Set()
      });
    }
    deptToOfficeId.set(deptKey, defaultHqId);
    officeById.get(defaultHqId)!.departmentKeys.add(deptKey);
  });

  // 3. Index active employees by division and office
  const allScopedActiveEmployees: Array<{ empId: string; deptKey: string; officeId: string }> = [];
  const headcountByOffice = new Map<string, number>();

  employees.forEach((emp) => {
    if (!isActiveEmployee(emp)) return;
    const deptKey = normalizeDepartmentKey(emp.departmentId);
    if (!deptKey || !divisionMeta.has(deptKey)) return;
    const officeId = deptToOfficeId.get(deptKey) || 'LOC_LHSE_HQ';
    if (!officeById.has(officeId)) {
      officeById.set(officeId, {
        officeId,
        officeCode: 'VTE-HQ',
        officeName: lang === 'lo' ? 'ສຳນັກງານໃຫຍ່ LHSE' : 'LHSE Headquarters',
        departmentKeys: new Set([deptKey])
      });
    }
    allScopedActiveEmployees.push({ empId: emp.id, deptKey, officeId });
    headcountByOffice.set(officeId, (headcountByOffice.get(officeId) || 0) + 1);
  });

  const officeOptions: HeatmapOfficeOption[] = Array.from(officeById.values())
    .map((o) => ({
      officeId: o.officeId,
      officeCode: o.officeCode,
      officeName: o.officeName,
      address: o.address,
      departmentKeys: Array.from(o.departmentKeys),
      headcount: headcountByOffice.get(o.officeId) || 0
    }))
    .filter((o) => o.headcount > 0 || activeOffices.some((ao) => ao.id === o.officeId))
    .sort((a, b) => b.headcount - a.headcount || a.officeCode.localeCompare(b.officeCode));

  const activeOfficeId =
    selectedOfficeId !== 'ALL' && officeOptions.some((o) => o.officeId === selectedOfficeId)
      ? selectedOfficeId
      : 'ALL';

  const scopedEmployees =
    activeOfficeId === 'ALL'
      ? allScopedActiveEmployees
      : allScopedActiveEmployees.filter((e) => e.officeId === activeOfficeId);

  const scopedEmpMap = new Map<string, { deptKey: string; officeId: string }>();
  const scopedHeadcountByOffice = new Map<string, number>();
  const scopedHeadcountByDept = new Map<string, number>();
  scopedEmployees.forEach((e) => {
    scopedEmpMap.set(e.empId, { deptKey: e.deptKey, officeId: e.officeId });
    scopedHeadcountByOffice.set(e.officeId, (scopedHeadcountByOffice.get(e.officeId) || 0) + 1);
    scopedHeadcountByDept.set(e.deptKey, (scopedHeadcountByDept.get(e.deptKey) || 0) + 1);
  });

  const visibleOfficeOptions =
    activeOfficeId === 'ALL'
      ? officeOptions
      : officeOptions.filter((o) => o.officeId === activeOfficeId);

  // 4. Build calendar date window (N ISO weeks Monday -> Sunday)
  const currentWeekMonday = getMondayOfWeek(todayIso);
  const clampedOffset = Math.min(0, Math.trunc(weekOffset));
  const endWeekMonday = addDaysIso(currentWeekMonday, clampedOffset * 7);
  const startWeekMonday = addDaysIso(endWeekMonday, -(weeksCount - 1) * 7);
  const rangeStartIso = startWeekMonday;
  const rangeEndIso = addDaysIso(endWeekMonday, 6);

  // 5. Index holidays in date window
  const holidayByDate = new Map<string, string>();
  holidays.forEach((h) => {
    if (h.status !== 'ACTIVE' || !h.holidayDate) return;
    if (h.holidayDate < rangeStartIso || h.holidayDate > rangeEndIso) return;
    const hName = lang === 'lo' ? h.nameLo || h.nameEn : h.nameEn || h.nameLo;
    holidayByDate.set(h.holidayDate, hName);
  });

  // 6. Index daily attendance events & approved leaves in window
  const presentByDate = new Map<string, Set<string>>();
  const lateByDate = new Map<string, Set<string>>();
  const explicitAbsentByDate = new Map<string, Set<string>>();
  const leaveEventByDate = new Map<string, Set<string>>();
  const anyLogDates = new Set<string>();
  const anyLogDatesByOffice = new Map<string, Set<string>>();

  const addToSetMap = (map: Map<string, Set<string>>, key: string, val: string) => {
    let set = map.get(key);
    if (!set) {
      set = new Set();
      map.set(key, set);
    }
    set.add(val);
  };

  attendanceEvents.forEach((ev) => {
    if (!ev.workDate || ev.workDate < rangeStartIso || ev.workDate > rangeEndIso) return;
    anyLogDates.add(ev.workDate);
    const empInfo = scopedEmpMap.get(ev.employeeId);
    if (!empInfo) return;

    addToSetMap(anyLogDatesByOffice, empInfo.officeId, ev.workDate);

    if (ev.attendanceStatus === 'ABSENT') {
      addToSetMap(explicitAbsentByDate, ev.workDate, ev.employeeId);
    } else if (ev.attendanceStatus === 'ON_LEAVE') {
      addToSetMap(leaveEventByDate, ev.workDate, ev.employeeId);
    } else if (PRESENT_STATUSES.has(ev.attendanceStatus)) {
      addToSetMap(presentByDate, ev.workDate, ev.employeeId);
      if (ev.attendanceStatus === 'LATE') {
        addToSetMap(lateByDate, ev.workDate, ev.employeeId);
      }
    }
  });

  const approvedLeaveByDate = new Map<string, Set<string>>();
  leaveRequests.forEach((lr) => {
    if (lr.status !== 'APPROVED') return;
    if (!scopedEmpMap.has(lr.employeeId)) return;
    const dates = expandIsoDateRange(lr.startDate, lr.endDate, rangeStartIso, rangeEndIso);
    dates.forEach((d) => {
      addToSetMap(approvedLeaveByDate, d, lr.employeeId);
    });
  });

  // 7. Build weekly rows & daily cells
  const weeks: HeatmapWeekRow[] = [];
  const allCells: HeatmapDayCell[] = [];
  const officeAccum = new Map<
    string,
    {
      observedDays: number;
      sumRates: number;
      totalAbsentDays: number;
      unexcusedDays: number;
      onLeaveDays: number;
      peakDayIso: string | null;
      peakDayRatePct: number | null;
      peakDayAbsentCount: number;
      weekdayRates: Map<number, { sum: number; count: number }>;
    }
  >();

  visibleOfficeOptions.forEach((o) => {
    officeAccum.set(o.officeId, {
      observedDays: 0,
      sumRates: 0,
      totalAbsentDays: 0,
      unexcusedDays: 0,
      onLeaveDays: 0,
      peakDayIso: null,
      peakDayRatePct: null,
      peakDayAbsentCount: 0,
      weekdayRates: new Map()
    });
  });

  const dayColumnsPerWeek = includeWeekends ? 7 : 5;

  for (let w = 0; w < weeksCount; w += 1) {
    const mondayIso = addDaysIso(startWeekMonday, w * 7);
    const fridayIso = addDaysIso(mondayIso, 4);
    const sundayIso = addDaysIso(mondayIso, 6);
    const { year: isoYear, week: isoWeekNumber } = getIsoWeekInfo(mondayIso);
    const weekKey = `${isoYear}-W${String(isoWeekNumber).padStart(2, '0')}`;
    const endLabelIso = includeWeekends ? sundayIso : fridayIso;
    const rangeLabel = `${formatShortDate(mondayIso, lang)} – ${formatShortDate(endLabelIso, lang)}`;

    const days: HeatmapDayCell[] = [];
    let weekObserved = 0;
    let weekRateSum = 0;
    let weekTotalAbsent = 0;

    for (let dIdx = 0; dIdx < dayColumnsPerWeek; dIdx += 1) {
      const dateIso = addDaysIso(mondayIso, dIdx);
      const isWeekend = dIdx >= 5;
      const isToday = dateIso === todayIso;
      const isFuture = dateIso > todayIso;
      const holidayName = holidayByDate.get(dateIso) || null;
      const [, mStr, dayStr] = dateIso.split('-');
      const monthIndex = Math.max(0, Math.min(11, Number(mStr) - 1));
      const dayOfMonth = Number(dayStr);

      const presentSet = presentByDate.get(dateIso) || new Set<string>();
      const lateSet = lateByDate.get(dateIso) || new Set<string>();
      const explicitAbsentSet = explicitAbsentByDate.get(dateIso) || new Set<string>();
      const leaveSet = new Set<string>([
        ...(approvedLeaveByDate.get(dateIso) || []),
        ...(leaveEventByDate.get(dateIso) || [])
      ]);

      const dayHasOrgLogs = anyLogDates.has(dateIso);
      const headcount = scopedEmployees.length;

      // Compute per-office & per-division counts cleanly
      const officeCounts = new Map<
        string,
        {
          present: number;
          late: number;
          onLeave: number;
          unexcused: number;
          hasLogs: boolean;
        }
      >();
      visibleOfficeOptions.forEach((o) => {
        officeCounts.set(o.officeId, {
          present: 0,
          late: 0,
          onLeave: 0,
          unexcused: 0,
          hasLogs: anyLogDatesByOffice.get(o.officeId)?.has(dateIso) || false
        });
      });

      const divCounts = new Map<
        string,
        { present: number; onLeave: number; unexcused: number }
      >();

      let presentCount = 0;
      let lateCount = 0;
      let onLeaveCount = 0;
      let unexcusedAbsentCount = 0;

      if (!isFuture && !holidayName) {
        scopedEmployees.forEach((emp) => {
          const oBucket = officeCounts.get(emp.officeId);
          let dBucket = divCounts.get(emp.deptKey);
          if (!dBucket) {
            dBucket = { present: 0, onLeave: 0, unexcused: 0 };
            divCounts.set(emp.deptKey, dBucket);
          }

          if (presentSet.has(emp.empId)) {
            presentCount += 1;
            if (oBucket) oBucket.present += 1;
            dBucket.present += 1;
            if (lateSet.has(emp.empId)) {
              lateCount += 1;
              if (oBucket) oBucket.late += 1;
            }
          } else if (leaveSet.has(emp.empId)) {
            onLeaveCount += 1;
            if (oBucket) oBucket.onLeave += 1;
            dBucket.onLeave += 1;
          } else if (explicitAbsentSet.has(emp.empId)) {
            unexcusedAbsentCount += 1;
            if (oBucket) oBucket.unexcused += 1;
            dBucket.unexcused += 1;
          } else if (!isWeekend && dayHasOrgLogs) {
            // Active employee with neither check-in nor approved leave on an active workday with logs
            unexcusedAbsentCount += 1;
            if (oBucket) oBucket.unexcused += 1;
            dBucket.unexcused += 1;
          }
        });
      }

      const hasActivityData =
        !isFuture &&
        !holidayName &&
        headcount > 0 &&
        (dayHasOrgLogs || explicitAbsentSet.size > 0 || leaveSet.size > 0);

      const totalAbsentCount =
        basis === 'UNEXCUSED_ONLY'
          ? unexcusedAbsentCount
          : unexcusedAbsentCount + onLeaveCount;

      const absenteeismRatePct =
        hasActivityData && headcount > 0
          ? Math.min(100, Math.max(0, Math.round((totalAbsentCount / headcount) * 1000) / 10))
          : 0;
      const attendanceRatePct =
        hasActivityData && headcount > 0
          ? Math.min(100, Math.max(0, Math.round(((headcount - totalAbsentCount) / headcount) * 1000) / 10))
          : 0;

      const tier = classifyAbsenteeismIntensity({
        ratePct: absenteeismRatePct,
        hasActivityData,
        isFuture,
        isHoliday: Boolean(holidayName),
        isWeekend
      });

      const officeBreakdown: HeatmapOfficeDayBreakdown[] = visibleOfficeOptions
        .map((o) => {
          const b = officeCounts.get(o.officeId) || {
            present: 0,
            late: 0,
            onLeave: 0,
            unexcused: 0,
            hasLogs: false
          };
          const oHeadcount = scopedHeadcountByOffice.get(o.officeId) || 0;
          const oTotalAbsent =
            basis === 'UNEXCUSED_ONLY' ? b.unexcused : b.unexcused + b.onLeave;
          const oHasData =
            !isFuture &&
            !holidayName &&
            oHeadcount > 0 &&
            (dayHasOrgLogs || b.hasLogs || b.unexcused > 0 || b.onLeave > 0);
          const oRate =
            oHasData && oHeadcount > 0
              ? Math.min(100, Math.max(0, Math.round((oTotalAbsent / oHeadcount) * 1000) / 10))
              : 0;

          if (oHasData && !isWeekend) {
            const acc = officeAccum.get(o.officeId);
            if (acc) {
              acc.observedDays += 1;
              acc.sumRates += oRate;
              acc.totalAbsentDays += oTotalAbsent;
              acc.unexcusedDays += b.unexcused;
              acc.onLeaveDays += b.onLeave;
              if (
                acc.peakDayRatePct === null ||
                oRate > acc.peakDayRatePct ||
                (oRate === acc.peakDayRatePct && oTotalAbsent > acc.peakDayAbsentCount)
              ) {
                acc.peakDayIso = dateIso;
                acc.peakDayRatePct = oRate;
                acc.peakDayAbsentCount = oTotalAbsent;
              }
              const wdStat = acc.weekdayRates.get(dIdx) || { sum: 0, count: 0 };
              wdStat.sum += oRate;
              wdStat.count += 1;
              acc.weekdayRates.set(dIdx, wdStat);
            }
          }

          return {
            officeId: o.officeId,
            officeCode: o.officeCode,
            officeName: o.officeName,
            headcount: oHeadcount,
            presentCount: b.present,
            lateCount: b.late,
            onLeaveCount: b.onLeave,
            unexcusedAbsentCount: b.unexcused,
            totalAbsentCount: oTotalAbsent,
            absenteeismRatePct: oRate,
            hasActivityData: oHasData
          };
        })
        .sort((a, b) => b.absenteeismRatePct - a.absenteeismRatePct || b.totalAbsentCount - a.totalAbsentCount);

      const divisionBreakdown: HeatmapDivisionDayBreakdown[] = Array.from(scopedHeadcountByDept.entries())
        .map(([deptKey, dHeadcount]) => {
          const meta = divisionMeta.get(deptKey);
          const b = divCounts.get(deptKey) || { present: 0, onLeave: 0, unexcused: 0 };
          const dTotalAbsent =
            basis === 'UNEXCUSED_ONLY' ? b.unexcused : b.unexcused + b.onLeave;
          const dRate =
            hasActivityData && dHeadcount > 0
              ? Math.min(100, Math.max(0, Math.round((dTotalAbsent / dHeadcount) * 1000) / 10))
              : 0;
          return {
            departmentId: meta?.departmentId || deptKey,
            departmentCode: meta?.departmentCode || deptKey,
            departmentName: meta?.departmentName || deptKey,
            headcount: dHeadcount,
            presentCount: b.present,
            onLeaveCount: b.onLeave,
            unexcusedAbsentCount: b.unexcused,
            totalAbsentCount: dTotalAbsent,
            absenteeismRatePct: dRate
          };
        })
        .sort((a, b) => b.absenteeismRatePct - a.absenteeismRatePct || b.totalAbsentCount - a.totalAbsentCount);

      const cell: HeatmapDayCell = {
        dateIso,
        dayOfMonth,
        monthIndex,
        weekdayIndex: dIdx,
        isWeekend,
        isToday,
        isFuture,
        holidayName,
        headcount,
        presentCount,
        lateCount,
        onLeaveCount,
        unexcusedAbsentCount,
        totalAbsentCount,
        absenteeismRatePct,
        attendanceRatePct,
        hasActivityData,
        tier,
        officeBreakdown,
        divisionBreakdown
      };

      days.push(cell);
      allCells.push(cell);

      if (hasActivityData && !isWeekend) {
        weekObserved += 1;
        weekRateSum += absenteeismRatePct;
        weekTotalAbsent += totalAbsentCount;
      }
    }

    weeks.push({
      weekKey,
      isoWeekNumber,
      startDateIso: mondayIso,
      endDateIso: endLabelIso,
      rangeLabel,
      days,
      observedDays: weekObserved,
      avgAbsenteeismRatePct:
        weekObserved > 0 ? Math.round((weekRateSum / weekObserved) * 10) / 10 : 0,
      totalAbsentEmployeeDays: weekTotalAbsent
    });
  }

  // 8. Weekday patterns across observed days
  const weekdayPatternsRaw = Array.from({ length: dayColumnsPerWeek }, (_, idx) => {
    const matching = allCells.filter((c) => c.weekdayIndex === idx && c.hasActivityData);
    const observedDays = matching.length;
    const avgRate =
      observedDays > 0
        ? Math.round((matching.reduce((s, c) => s + c.absenteeismRatePct, 0) / observedDays) * 10) / 10
        : 0;
    const totalAbsentEmployeeDays = matching.reduce((s, c) => s + c.totalAbsentCount, 0);
    return {
      weekdayIndex: idx,
      shortLabel: weekdayLabels[idx].short,
      fullLabel: weekdayLabels[idx].full,
      observedDays,
      avgAbsenteeismRatePct: avgRate,
      totalAbsentEmployeeDays,
      isPeakWeekday: false
    };
  });

  const observedWeekdays = weekdayPatternsRaw.filter((w) => w.observedDays > 0 && w.weekdayIndex < 5);
  const peakWeekdayRow = [...observedWeekdays].sort(
    (a, b) =>
      b.avgAbsenteeismRatePct - a.avgAbsenteeismRatePct ||
      b.totalAbsentEmployeeDays - a.totalAbsentEmployeeDays
  )[0];

  const weekdayPatterns: HeatmapWeekdayPattern[] = weekdayPatternsRaw.map((w) => ({
    ...w,
    isPeakWeekday: Boolean(peakWeekdayRow && peakWeekdayRow.avgAbsenteeismRatePct > 0 && w.weekdayIndex === peakWeekdayRow.weekdayIndex)
  }));

  // 9. Office summaries
  const officeSummaries: HeatmapOfficeSummaryRow[] = visibleOfficeOptions
    .map((o) => {
      const acc = officeAccum.get(o.officeId);
      const observedDays = acc?.observedDays || 0;
      const avgAbsent =
        observedDays > 0 ? Math.round(((acc?.sumRates || 0) / observedDays) * 10) / 10 : 0;
      const avgAttendance = observedDays > 0 ? Math.max(0, Math.round((100 - avgAbsent) * 10) / 10) : 0;

      let officePeakWd: number | null = null;
      let officePeakWdRate = -1;
      acc?.weekdayRates.forEach((stat, wdIdx) => {
        if (stat.count <= 0) return;
        const avg = stat.sum / stat.count;
        if (avg > officePeakWdRate) {
          officePeakWdRate = avg;
          officePeakWd = wdIdx;
        }
      });

      return {
        officeId: o.officeId,
        officeCode: o.officeCode,
        officeName: o.officeName,
        address: o.address,
        headcount: scopedHeadcountByOffice.get(o.officeId) || 0,
        observedDays,
        avgAbsenteeismRatePct: avgAbsent,
        avgAttendanceRatePct: avgAttendance,
        peakDayIso: acc?.peakDayIso || null,
        peakDayRatePct: acc?.peakDayRatePct ?? null,
        peakDayAbsentCount: acc?.peakDayAbsentCount || 0,
        peakWeekdayIndex: officePeakWd,
        peakWeekdayLabel: officePeakWd !== null ? weekdayLabels[officePeakWd].full : null,
        totalAbsentEmployeeDays: acc?.totalAbsentDays || 0,
        unexcusedEmployeeDays: acc?.unexcusedDays || 0,
        onLeaveEmployeeDays: acc?.onLeaveDays || 0
      };
    })
    .sort((a, b) => b.avgAbsenteeismRatePct - a.avgAbsenteeismRatePct || b.headcount - a.headcount);

  // 10. Overall Executive Summary KPIs
  const observedWorkdayCells = allCells.filter((c) => c.hasActivityData && !c.isWeekend);
  const observedWorkdays = observedWorkdayCells.length;
  const avgAbsenteeismRatePct =
    observedWorkdays > 0
      ? Math.round(
          (observedWorkdayCells.reduce((s, c) => s + c.absenteeismRatePct, 0) / observedWorkdays) * 10
        ) / 10
      : 0;
  const avgAttendanceRatePct =
    observedWorkdays > 0 ? Math.max(0, Math.round((100 - avgAbsenteeismRatePct) * 10) / 10) : 0;

  const totalAbsentEmployeeDays = observedWorkdayCells.reduce((s, c) => s + c.totalAbsentCount, 0);
  const totalOnLeaveEmployeeDays = observedWorkdayCells.reduce((s, c) => s + c.onLeaveCount, 0);
  const totalUnexcusedEmployeeDays = observedWorkdayCells.reduce(
    (s, c) => s + c.unexcusedAbsentCount,
    0
  );

  const peakCell = [...observedWorkdayCells].sort(
    (a, b) =>
      b.absenteeismRatePct - a.absenteeismRatePct ||
      b.totalAbsentCount - a.totalAbsentCount ||
      b.dateIso.localeCompare(a.dateIso)
  )[0];

  const highestImpactOffice = officeSummaries.find((o) => o.observedDays > 0) || officeSummaries[0];

  return {
    weeks,
    weekdayPatterns,
    officeOptions,
    officeSummaries,
    activeOfficeId,
    weeksCount,
    basis,
    includeWeekends,
    rangeStartIso,
    rangeEndIso,
    todayIso,
    summary: {
      observedWorkdays,
      scopedHeadcount: scopedEmployees.length,
      avgAbsenteeismRatePct,
      avgAttendanceRatePct,
      totalAbsentEmployeeDays,
      totalOnLeaveEmployeeDays,
      totalUnexcusedEmployeeDays,
      peakDayIso: peakCell ? peakCell.dateIso : null,
      peakDayRatePct: peakCell ? peakCell.absenteeismRatePct : null,
      peakDayAbsentCount: peakCell ? peakCell.totalAbsentCount : 0,
      peakWeekdayIndex: peakWeekdayRow ? peakWeekdayRow.weekdayIndex : null,
      peakWeekdayLabel: peakWeekdayRow ? peakWeekdayRow.fullLabel : null,
      peakWeekdayRatePct: peakWeekdayRow ? peakWeekdayRow.avgAbsenteeismRatePct : null,
      highestImpactOfficeCode: highestImpactOffice ? highestImpactOffice.officeCode : null,
      highestImpactOfficeName: highestImpactOffice ? highestImpactOffice.officeName : null,
      highestImpactOfficeRatePct:
        highestImpactOffice && highestImpactOffice.observedDays > 0
          ? highestImpactOffice.avgAbsenteeismRatePct
          : null
    }
  };
}
