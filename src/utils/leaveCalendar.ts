import type {
  EmployeeRecord,
  EmploymentStatus,
  HolidayRecord,
  LeaveRequestRecord,
  LeaveTypeRecord,
  OrganizationalUnit
} from '../types/enterprise';

export type EmployeeStatusFilter = 'ALL' | EmploymentStatus;

export interface CalendarDayCell {
  isoDate: string;
  dayNumber: number;
  inCurrentMonth: boolean;
  isWeekend: boolean;
  isToday: boolean;
  dayOfWeekMon0: number; // 0 = Monday .. 6 = Sunday
}

export interface DepartmentTone {
  badgeClass: string;
  chipClass: string;
  dotClass: string;
  matrixCellClass: string;
  textClass: string;
}

export interface EnrichedApprovedLeave {
  request: LeaveRequestRecord;
  employeeName: string;
  employeeCode: string;
  employeeStatus: EmploymentStatus | 'UNKNOWN';
  departmentCode: string;
  departmentName: string;
  leaveTypeName: string;
  leaveTypeCode: string;
  tone: DepartmentTone;
}

export interface DepartmentCoverageSummary {
  departmentId: string;
  code: string;
  name: string;
  tone: DepartmentTone;
  requestCount: number;
  approvedDaysInMonth: number;
  uniqueEmployees: number;
}

export interface LeaveCalendarDayBucket {
  leaves: EnrichedApprovedLeave[];
  holidays: HolidayRecord[];
}

export type CalendarQuickFilterKey = 'ANNUAL' | 'SICK' | 'UNPAID' | 'PUBLIC_HOLIDAYS';
export type LeaveCategoryBucket = 'ANNUAL' | 'SICK' | 'UNPAID' | 'OTHER';

export interface LeaveCalendarResult {
  monthStartIso: string;
  monthEndIso: string;
  daysInMonth: number;
  weeks: CalendarDayCell[][];
  monthDays: CalendarDayCell[];
  dayEntriesMap: Record<string, LeaveCalendarDayBucket>;
  monthLeaves: EnrichedApprovedLeave[];
  monthHolidays: HolidayRecord[];
  departmentSummary: DepartmentCoverageSummary[];
  quickFilterCounts: Record<CalendarQuickFilterKey, number>;
  metrics: {
    approvedRequestsInMonth: number;
    employeesOnLeaveInMonth: number;
    holidaysInMonth: number;
    departmentsAffected: number;
  };
}

const DEPARTMENT_TONE_MAP: Record<string, DepartmentTone> = {
  'ADM-FIN': {
    badgeClass: 'bg-blue-50 text-[#0755AD] border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800/80',
    chipClass: 'bg-blue-50/90 hover:bg-blue-100/90 text-[#0B2447] border-blue-200 dark:bg-blue-950/60 dark:hover:bg-blue-900/70 dark:text-blue-100 dark:border-blue-800',
    dotClass: 'bg-[#0755AD] dark:bg-blue-400',
    matrixCellClass: 'bg-blue-500/20 text-[#0755AD] border-blue-300 dark:bg-blue-500/30 dark:text-blue-200 dark:border-blue-700',
    textClass: 'text-[#0755AD] dark:text-blue-300'
  },
  'B-PLAN': {
    badgeClass: 'bg-indigo-50 text-[#4338CA] border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800/80',
    chipClass: 'bg-indigo-50/90 hover:bg-indigo-100/90 text-indigo-950 border-indigo-200 dark:bg-indigo-950/60 dark:hover:bg-indigo-900/70 dark:text-indigo-100 dark:border-indigo-800',
    dotClass: 'bg-[#4338CA] dark:bg-indigo-400',
    matrixCellClass: 'bg-indigo-500/20 text-[#4338CA] border-indigo-300 dark:bg-indigo-500/30 dark:text-indigo-200 dark:border-indigo-700',
    textClass: 'text-[#4338CA] dark:text-indigo-300'
  },
  'BIZ-PLAN': {
    badgeClass: 'bg-indigo-50 text-[#4338CA] border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800/80',
    chipClass: 'bg-indigo-50/90 hover:bg-indigo-100/90 text-indigo-950 border-indigo-200 dark:bg-indigo-950/60 dark:hover:bg-indigo-900/70 dark:text-indigo-100 dark:border-indigo-800',
    dotClass: 'bg-[#4338CA] dark:bg-indigo-400',
    matrixCellClass: 'bg-indigo-500/20 text-[#4338CA] border-indigo-300 dark:bg-indigo-500/30 dark:text-indigo-200 dark:border-indigo-700',
    textClass: 'text-[#4338CA] dark:text-indigo-300'
  },
  'FLY-ASH': {
    badgeClass: 'bg-amber-50 text-[#B45309] border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/80',
    chipClass: 'bg-amber-50/90 hover:bg-amber-100/90 text-amber-950 border-amber-200 dark:bg-amber-950/60 dark:hover:bg-amber-900/70 dark:text-amber-100 dark:border-amber-800',
    dotClass: 'bg-[#D97706] dark:bg-amber-400',
    matrixCellClass: 'bg-amber-500/20 text-[#B45309] border-amber-300 dark:bg-amber-500/30 dark:text-amber-200 dark:border-amber-700',
    textClass: 'text-[#B45309] dark:text-amber-300'
  },
  DEV: {
    badgeClass: 'bg-emerald-50 text-[#15966B] border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/80',
    chipClass: 'bg-emerald-50/90 hover:bg-emerald-100/90 text-emerald-950 border-emerald-200 dark:bg-emerald-950/60 dark:hover:bg-emerald-900/70 dark:text-emerald-100 dark:border-emerald-800',
    dotClass: 'bg-[#15966B] dark:bg-emerald-400',
    matrixCellClass: 'bg-emerald-500/20 text-[#15966B] border-emerald-300 dark:bg-emerald-500/30 dark:text-emerald-200 dark:border-emerald-700',
    textClass: 'text-[#15966B] dark:text-emerald-300'
  },
  AUDIT: {
    badgeClass: 'bg-teal-50 text-[#0F766E] border-teal-200 dark:bg-teal-950/60 dark:text-teal-300 dark:border-teal-800/80',
    chipClass: 'bg-teal-50/90 hover:bg-teal-100/90 text-teal-950 border-teal-200 dark:bg-teal-950/60 dark:hover:bg-teal-900/70 dark:text-teal-100 dark:border-teal-800',
    dotClass: 'bg-[#0F766E] dark:bg-teal-400',
    matrixCellClass: 'bg-teal-500/20 text-[#0F766E] border-teal-300 dark:bg-teal-500/30 dark:text-teal-200 dark:border-teal-700',
    textClass: 'text-[#0F766E] dark:text-teal-300'
  },
  BOD: {
    badgeClass: 'bg-rose-50 text-[#BE123C] border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800/80',
    chipClass: 'bg-rose-50/90 hover:bg-rose-100/90 text-rose-950 border-rose-200 dark:bg-rose-950/60 dark:hover:bg-rose-900/70 dark:text-rose-100 dark:border-rose-800',
    dotClass: 'bg-[#BE123C] dark:bg-rose-400',
    matrixCellClass: 'bg-rose-500/20 text-[#BE123C] border-rose-300 dark:bg-rose-500/30 dark:text-rose-200 dark:border-rose-700',
    textClass: 'text-[#BE123C] dark:text-rose-300'
  }
};

const FALLBACK_TONES: DepartmentTone[] = [
  {
    badgeClass: 'bg-sky-50 text-[#0369A1] border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800/80',
    chipClass: 'bg-sky-50/90 hover:bg-sky-100/90 text-sky-950 border-sky-200 dark:bg-sky-950/60 dark:hover:bg-sky-900/70 dark:text-sky-100 dark:border-sky-800',
    dotClass: 'bg-[#0284C7] dark:bg-sky-400',
    matrixCellClass: 'bg-sky-500/20 text-[#0369A1] border-sky-300 dark:bg-sky-500/30 dark:text-sky-200 dark:border-sky-700',
    textClass: 'text-[#0369A1] dark:text-sky-300'
  },
  {
    badgeClass: 'bg-cyan-50 text-[#0E7490] border-cyan-200 dark:bg-cyan-950/60 dark:text-cyan-300 dark:border-cyan-800/80',
    chipClass: 'bg-cyan-50/90 hover:bg-cyan-100/90 text-cyan-950 border-cyan-200 dark:bg-cyan-950/60 dark:hover:bg-cyan-900/70 dark:text-cyan-100 dark:border-cyan-800',
    dotClass: 'bg-[#0E7490] dark:bg-cyan-400',
    matrixCellClass: 'bg-cyan-500/20 text-[#0E7490] border-cyan-300 dark:bg-cyan-500/30 dark:text-cyan-200 dark:border-cyan-700',
    textClass: 'text-[#0E7490] dark:text-cyan-300'
  },
  {
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
    chipClass: 'bg-slate-100 hover:bg-slate-200 text-slate-900 border-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-100 dark:border-slate-700',
    dotClass: 'bg-slate-600 dark:bg-slate-400',
    matrixCellClass: 'bg-slate-500/20 text-slate-700 border-slate-300 dark:bg-slate-600/40 dark:text-slate-200 dark:border-slate-600',
    textClass: 'text-slate-700 dark:text-slate-300'
  }
];

export function getDepartmentTone(departmentId: string): DepartmentTone {
  const key = (departmentId || '').trim().toUpperCase();
  if (DEPARTMENT_TONE_MAP[key]) return DEPARTMENT_TONE_MAP[key];
  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 31 + key.charCodeAt(i)) % FALLBACK_TONES.length;
  }
  return FALLBACK_TONES[Math.abs(hash)] || FALLBACK_TONES[0];
}

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function toIsoDateParts(year: number, monthIndex0: number, day: number): string {
  const d = new Date(Date.UTC(year, monthIndex0, day));
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

export function getVientianeTodayIso(): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Vientiane',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).formatToParts(new Date());
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // Fallback below
  }
  return new Date().toISOString().slice(0, 10);
}

export function getMonthIsoRange(year: number, monthIndex0: number): {
  monthStartIso: string;
  monthEndIso: string;
  daysInMonth: number;
} {
  const daysInMonth = new Date(Date.UTC(year, monthIndex0 + 1, 0)).getUTCDate();
  return {
    monthStartIso: toIsoDateParts(year, monthIndex0, 1),
    monthEndIso: toIsoDateParts(year, monthIndex0, daysInMonth),
    daysInMonth
  };
}

export function buildCalendarWeeks(
  year: number,
  monthIndex0: number,
  todayIso: string = getVientianeTodayIso()
): { weeks: CalendarDayCell[][]; monthDays: CalendarDayCell[] } {
  const { daysInMonth } = getMonthIsoRange(year, monthIndex0);
  const firstDayUtc = new Date(Date.UTC(year, monthIndex0, 1)).getUTCDay(); // 0=Sun..6=Sat
  const leadingOffset = (firstDayUtc + 6) % 7; // Monday = 0 .. Sunday = 6
  const totalCells = Math.ceil((leadingOffset + daysInMonth) / 7) * 7;

  const cells: CalendarDayCell[] = [];
  const monthDays: CalendarDayCell[] = [];

  for (let i = 0; i < totalCells; i++) {
    const dayOffset = i - leadingOffset + 1;
    const cellDate = new Date(Date.UTC(year, monthIndex0, dayOffset));
    const cYear = cellDate.getUTCFullYear();
    const cMonth0 = cellDate.getUTCMonth();
    const cDay = cellDate.getUTCDate();
    const isoDate = `${cYear}-${pad2(cMonth0 + 1)}-${pad2(cDay)}`;
    const dayOfWeekMon0 = (cellDate.getUTCDay() + 6) % 7;
    const inCurrentMonth = cYear === year && cMonth0 === monthIndex0;

    const cell: CalendarDayCell = {
      isoDate,
      dayNumber: cDay,
      inCurrentMonth,
      isWeekend: dayOfWeekMon0 >= 5,
      isToday: isoDate === todayIso,
      dayOfWeekMon0
    };
    cells.push(cell);
    if (inCurrentMonth) monthDays.push(cell);
  }

  const weeks: CalendarDayCell[][] = [];
  for (let i = 0; i < cells.length; i += 7) {
    weeks.push(cells.slice(i, i + 7));
  }
  return { weeks, monthDays };
}

export function normalizeIsoDateOnly(value?: string): string {
  if (!value) return '';
  const trimmed = value.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) return trimmed.slice(0, 10);
  return '';
}

export function doesDateFallInLeaveRange(
  dayIso: string,
  startDate?: string,
  endDate?: string
): boolean {
  const start = normalizeIsoDateOnly(startDate);
  const end = normalizeIsoDateOnly(endDate) || start;
  if (!start || !dayIso) return false;
  const lo = start <= end ? start : end;
  const hi = start <= end ? end : start;
  return dayIso >= lo && dayIso <= hi;
}

export function doesRangeOverlapMonth(
  startDate: string | undefined,
  endDate: string | undefined,
  monthStartIso: string,
  monthEndIso: string
): boolean {
  const start = normalizeIsoDateOnly(startDate);
  const end = normalizeIsoDateOnly(endDate) || start;
  if (!start) return false;
  const lo = start <= end ? start : end;
  const hi = start <= end ? end : start;
  return hi >= monthStartIso && lo <= monthEndIso;
}

export function classifyLeaveCategory(
  leaveType?: Pick<LeaveTypeRecord, 'code' | 'nameEn' | 'nameLo' | 'isPaid'>,
  fallbackId?: string
): LeaveCategoryBucket {
  const code = (leaveType?.code || fallbackId || '').trim().toUpperCase();
  const nameEn = (leaveType?.nameEn || '').toLowerCase();
  const nameLo = leaveType?.nameLo || '';

  if (
    leaveType?.isPaid === false ||
    code.includes('UNPAID') ||
    code === 'UL' ||
    code === 'LWOP' ||
    nameEn.includes('unpaid') ||
    nameLo.includes('ບໍ່ຮັບເງິນ')
  ) {
    return 'UNPAID';
  }

  if (
    code.includes('SICK') ||
    code === 'SL' ||
    nameEn.includes('sick') ||
    nameEn.includes('medical') ||
    nameLo.includes('ປ່ວຍ')
  ) {
    return 'SICK';
  }

  if (
    code.includes('ANNUAL') ||
    code === 'AL' ||
    nameEn.includes('annual') ||
    nameLo.includes('ປະຈຳປີ')
  ) {
    return 'ANNUAL';
  }

  return 'OTHER';
}

export function buildLeaveCalendarData(params: {
  year: number;
  monthIndex0: number;
  leaveRequests: LeaveRequestRecord[];
  holidays: HolidayRecord[];
  employees: EmployeeRecord[];
  leaveTypes: LeaveTypeRecord[];
  units: OrganizationalUnit[];
  selectedDepartment?: string;
  selectedEmployeeStatus?: EmployeeStatusFilter;
  selectedLeaveType?: string;
  quickFilters?: CalendarQuickFilterKey[];
  verifiedHolidaysOnly?: boolean;
  todayIso?: string;
  lang?: 'lo' | 'en';
}): LeaveCalendarResult {
  const {
    year,
    monthIndex0,
    leaveRequests,
    holidays,
    employees,
    leaveTypes,
    units,
    selectedDepartment = 'ALL',
    selectedEmployeeStatus = 'ALL',
    selectedLeaveType = 'ALL',
    quickFilters = [],
    verifiedHolidaysOnly = false,
    todayIso = getVientianeTodayIso(),
    lang = 'lo'
  } = params;

  const { monthStartIso, monthEndIso, daysInMonth } = getMonthIsoRange(year, monthIndex0);
  const { weeks, monthDays } = buildCalendarWeeks(year, monthIndex0, todayIso);

  const empMap = new Map(employees.map((e) => [e.id, e]));
  const leaveTypeMap = new Map(leaveTypes.map((lt) => [lt.id, lt]));
  const unitMap = new Map(units.map((u) => [u.departmentId || u.id, u]));

  const hasQuickFilters = quickFilters.length > 0;
  const activeQuickSet = new Set<CalendarQuickFilterKey>(quickFilters);

  const baseApprovedLeavesInMonth = leaveRequests.filter((req) => {
    if (req.status !== 'APPROVED') return false;
    if (selectedDepartment !== 'ALL' && req.departmentId !== selectedDepartment) return false;
    if (selectedEmployeeStatus !== 'ALL') {
      const emp = empMap.get(req.employeeId);
      if (!emp || emp.employmentStatus !== selectedEmployeeStatus) return false;
    }
    return doesRangeOverlapMonth(req.startDate, req.endDate, monthStartIso, monthEndIso);
  });

  const baseFilteredHolidays = holidays.filter((h) => {
    if (h.status === 'ARCHIVED') return false;
    if (verifiedHolidaysOnly && !h.verifiedByHr) return false;
    if (
      selectedDepartment !== 'ALL' &&
      h.calendarScope !== 'ORGANIZATION' &&
      h.calendarScope !== 'PUBLIC' &&
      h.departmentId !== selectedDepartment
    ) {
      return false;
    }
    return Boolean(normalizeIsoDateOnly(h.holidayDate));
  });

  const quickFilterCounts: Record<CalendarQuickFilterKey, number> = {
    ANNUAL: 0,
    SICK: 0,
    UNPAID: 0,
    PUBLIC_HOLIDAYS: baseFilteredHolidays.filter((h) => {
      const d = normalizeIsoDateOnly(h.holidayDate);
      return d >= monthStartIso && d <= monthEndIso;
    }).length
  };

  for (const req of baseApprovedLeavesInMonth) {
    const cat = classifyLeaveCategory(leaveTypeMap.get(req.leaveTypeId), req.leaveTypeId);
    if (cat === 'ANNUAL' || cat === 'SICK' || cat === 'UNPAID') {
      quickFilterCounts[cat] += 1;
    }
  }

  const approvedLeavesInMonth = baseApprovedLeavesInMonth
    .filter((req) => {
      if (selectedLeaveType !== 'ALL' && req.leaveTypeId !== selectedLeaveType) return false;
      if (hasQuickFilters) {
        const cat = classifyLeaveCategory(leaveTypeMap.get(req.leaveTypeId), req.leaveTypeId);
        if (cat === 'OTHER') return false;
        if (!activeQuickSet.has(cat)) return false;
      }
      return true;
    })
    .map<EnrichedApprovedLeave>((req) => {
      const emp = empMap.get(req.employeeId);
      const lt = leaveTypeMap.get(req.leaveTypeId);
      const deptId = req.departmentId || emp?.departmentId || 'UNKNOWN';
      const unit = unitMap.get(deptId);
      return {
        request: req,
        employeeName:
          lang === 'en'
            ? emp?.fullNameEn || emp?.fullNameLo || req.employeeId
            : emp?.fullNameLo || emp?.fullNameEn || req.employeeId,
        employeeCode: emp?.employeeCode || '—',
        employeeStatus: emp?.employmentStatus || 'UNKNOWN',
        departmentCode:
          unit?.code === 'BIZ-PLAN'
            ? 'B-PLAN'
            : unit?.code || (deptId.toUpperCase() === 'BIZ-PLAN' ? 'B-PLAN' : deptId),
        departmentName:
          lang === 'en' ? unit?.nameEn || unit?.nameLo || deptId : unit?.nameLo || unit?.nameEn || deptId,
        leaveTypeName:
          lang === 'en'
            ? lt?.nameEn || lt?.nameLo || req.leaveTypeId
            : lt?.nameLo || lt?.nameEn || req.leaveTypeId,
        leaveTypeCode: lt?.code || 'LEAVE',
        tone: getDepartmentTone(deptId)
      };
    })
    .sort((a, b) => (a.request.startDate || '').localeCompare(b.request.startDate || ''));

  const showHolidays = !hasQuickFilters || activeQuickSet.has('PUBLIC_HOLIDAYS');
  const filteredHolidays = showHolidays ? baseFilteredHolidays : [];

  const dayEntriesMap: Record<string, LeaveCalendarDayBucket> = {};
  for (const week of weeks) {
    for (const cell of week) {
      const cellHolidays = filteredHolidays.filter(
        (h) => normalizeIsoDateOnly(h.holidayDate) === cell.isoDate
      );
      const cellLeaves = approvedLeavesInMonth.filter((item) =>
        doesDateFallInLeaveRange(cell.isoDate, item.request.startDate, item.request.endDate)
      );
      dayEntriesMap[cell.isoDate] = {
        holidays: cellHolidays,
        leaves: cellLeaves
      };
    }
  }

  const monthHolidays = filteredHolidays
    .filter((h) => {
      const d = normalizeIsoDateOnly(h.holidayDate);
      return d >= monthStartIso && d <= monthEndIso;
    })
    .sort((a, b) => a.holidayDate.localeCompare(b.holidayDate));

  // Build department coverage summary across the month
  const deptAccumulator = new Map<
    string,
    {
      departmentId: string;
      code: string;
      name: string;
      tone: DepartmentTone;
      requestIds: Set<string>;
      employeeIds: Set<string>;
      approvedDaysInMonth: number;
    }
  >();

  for (const item of approvedLeavesInMonth) {
    const deptId = item.request.departmentId || 'UNKNOWN';
    if (!deptAccumulator.has(deptId)) {
      deptAccumulator.set(deptId, {
        departmentId: deptId,
        code: item.departmentCode,
        name: item.departmentName,
        tone: item.tone,
        requestIds: new Set<string>(),
        employeeIds: new Set<string>(),
        approvedDaysInMonth: 0
      });
    }
    const bucket = deptAccumulator.get(deptId)!;
    bucket.requestIds.add(item.request.id);
    bucket.employeeIds.add(item.request.employeeId);
  }

  for (const cell of monthDays) {
    const bucket = dayEntriesMap[cell.isoDate];
    if (!bucket) continue;
    for (const item of bucket.leaves) {
      const deptId = item.request.departmentId || 'UNKNOWN';
      const acc = deptAccumulator.get(deptId);
      if (acc) {
        acc.approvedDaysInMonth += item.request.isPartialDay ? item.request.daysRequested || 0.5 : 1;
      }
    }
  }

  const departmentSummary: DepartmentCoverageSummary[] = Array.from(deptAccumulator.values())
    .map((acc) => ({
      departmentId: acc.departmentId,
      code: acc.code,
      name: acc.name,
      tone: acc.tone,
      requestCount: acc.requestIds.size,
      approvedDaysInMonth: Math.round(acc.approvedDaysInMonth * 10) / 10,
      uniqueEmployees: acc.employeeIds.size
    }))
    .sort((a, b) => b.approvedDaysInMonth - a.approvedDaysInMonth);

  const uniqueEmployees = new Set(approvedLeavesInMonth.map((l) => l.request.employeeId));
  const affectedDepartments = new Set(approvedLeavesInMonth.map((l) => l.request.departmentId));

  return {
    monthStartIso,
    monthEndIso,
    daysInMonth,
    weeks,
    monthDays,
    dayEntriesMap,
    monthLeaves: approvedLeavesInMonth,
    monthHolidays,
    departmentSummary,
    quickFilterCounts,
    metrics: {
      approvedRequestsInMonth: approvedLeavesInMonth.length,
      employeesOnLeaveInMonth: uniqueEmployees.size,
      holidaysInMonth: monthHolidays.length,
      departmentsAffected: affectedDepartments.size
    }
  };
}

export interface MonthlyLeaveDepartmentBreakdown {
  departmentId: string;
  code: string;
  days: number;
  requests: number;
}

export interface MonthlyLeaveTrendPoint {
  monthIndex0: number;
  monthKey: string; // YYYY-MM
  label: string;
  fullLabel: string;
  // Leave days by category
  ANNUAL: number;
  SICK: number;
  UNPAID: number;
  OTHER: number;
  totalDays: number;
  // Request counts by category
  annualRequests: number;
  sickRequests: number;
  unpaidRequests: number;
  otherRequests: number;
  totalRequests: number;
  departments: MonthlyLeaveDepartmentBreakdown[];
}

export interface MonthlyLeaveTrendsResult {
  year: number;
  months: MonthlyLeaveTrendPoint[];
  totals: {
    ANNUAL: number;
    SICK: number;
    UNPAID: number;
    OTHER: number;
    totalDays: number;
    totalRequests: number;
  };
  peakMonth: MonthlyLeaveTrendPoint | null;
}

const SHORT_MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const FULL_MONTHS_EN = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];
const SHORT_MONTHS_LO = [
  'ມ.ກ.', 'ກ.ພ.', 'ມ.ນ.', 'ມ.ສ.', 'ພ.ພ.', 'ມິ.ຖ.',
  'ກ.ລ.', 'ສ.ຫ.', 'ກ.ຍ.', 'ຕ.ລ.', 'ພ.ຈ.', 'ທ.ວ.'
];
const FULL_MONTHS_LO = [
  'ມັງກອນ', 'ກຸມພາ', 'ມີນາ', 'ເມສາ', 'ພຶດສະພາ', 'ມິຖຸນາ',
  'ກໍລະກົດ', 'ສິງຫາ', 'ກັນຍາ', 'ຕຸລາ', 'ພະຈິກ', 'ທັນວາ'
];

function countInclusiveOverlapDays(
  startIso: string,
  endIso: string,
  rangeStartIso: string,
  rangeEndIso: string
): number {
  const lo = startIso > rangeStartIso ? startIso : rangeStartIso;
  const hi = endIso < rangeEndIso ? endIso : rangeEndIso;
  if (hi < lo) return 0;
  const loMs = Date.parse(`${lo}T00:00:00Z`);
  const hiMs = Date.parse(`${hi}T00:00:00Z`);
  if (!Number.isFinite(loMs) || !Number.isFinite(hiMs) || hiMs < loMs) return 0;
  return Math.floor((hiMs - loMs) / 86_400_000) + 1;
}

export function buildMonthlyLeaveTrends(params: {
  year: number;
  leaveRequests: LeaveRequestRecord[];
  leaveTypes: LeaveTypeRecord[];
  units: OrganizationalUnit[];
  employees?: EmployeeRecord[];
  selectedDepartment?: string;
  selectedEmployeeStatus?: EmployeeStatusFilter;
  selectedLeaveType?: string;
  quickFilters?: CalendarQuickFilterKey[];
  includePending?: boolean;
  lang?: 'lo' | 'en';
}): MonthlyLeaveTrendsResult {
  const {
    year,
    leaveRequests,
    leaveTypes,
    units,
    employees = [],
    selectedDepartment = 'ALL',
    selectedEmployeeStatus = 'ALL',
    selectedLeaveType = 'ALL',
    quickFilters = [],
    includePending = false,
    lang = 'lo'
  } = params;

  const empMap = new Map(employees.map((e) => [e.id, e]));
  const leaveTypeMap = new Map(leaveTypes.map((lt) => [lt.id, lt]));
  const unitMap = new Map(units.map((u) => [u.departmentId || u.id, u]));

  // Only leave-type quick filters apply to leave bars (PUBLIC_HOLIDAYS alone doesn't zero out leave trends unless leave filters are selected)
  const leaveQuickFilters = quickFilters.filter(
    (k): k is 'ANNUAL' | 'SICK' | 'UNPAID' => k === 'ANNUAL' || k === 'SICK' || k === 'UNPAID'
  );
  const activeLeaveQuickSet = new Set(leaveQuickFilters);
  const hasLeaveQuickFilter = activeLeaveQuickSet.size > 0;

  const allowedStatuses = new Set<LeaveRequestRecord['status']>(
    includePending
      ? ['APPROVED', 'SUBMITTED', 'DEPARTMENT_REVIEW', 'HR_REVIEW']
      : ['APPROVED']
  );

  const eligibleRequests = leaveRequests.filter((req) => {
    if (!allowedStatuses.has(req.status)) return false;
    if (selectedDepartment !== 'ALL' && req.departmentId !== selectedDepartment) return false;
    if (selectedEmployeeStatus !== 'ALL') {
      const emp = empMap.get(req.employeeId);
      if (!emp || emp.employmentStatus !== selectedEmployeeStatus) return false;
    }
    if (selectedLeaveType !== 'ALL' && req.leaveTypeId !== selectedLeaveType) return false;
    const cat = classifyLeaveCategory(leaveTypeMap.get(req.leaveTypeId), req.leaveTypeId);
    if (hasLeaveQuickFilter && (cat === 'OTHER' || !activeLeaveQuickSet.has(cat))) {
      return false;
    }
    return Boolean(normalizeIsoDateOnly(req.startDate));
  });

  const months: MonthlyLeaveTrendPoint[] = [];
  const totals = {
    ANNUAL: 0,
    SICK: 0,
    UNPAID: 0,
    OTHER: 0,
    totalDays: 0,
    totalRequests: 0
  };

  for (let m0 = 0; m0 < 12; m0++) {
    const { monthStartIso, monthEndIso } = getMonthIsoRange(year, m0);
    const catDays: Record<LeaveCategoryBucket, number> = {
      ANNUAL: 0,
      SICK: 0,
      UNPAID: 0,
      OTHER: 0
    };
    const catReqs: Record<LeaveCategoryBucket, number> = {
      ANNUAL: 0,
      SICK: 0,
      UNPAID: 0,
      OTHER: 0
    };
    const deptMap = new Map<string, MonthlyLeaveDepartmentBreakdown>();

    for (const req of eligibleRequests) {
      const start = normalizeIsoDateOnly(req.startDate);
      const end = normalizeIsoDateOnly(req.endDate) || start;
      const lo = start <= end ? start : end;
      const hi = start <= end ? end : start;

      if (hi < monthStartIso || lo > monthEndIso) continue;

      const overlapDays = countInclusiveOverlapDays(lo, hi, monthStartIso, monthEndIso);
      if (overlapDays <= 0) continue;

      const totalSpanDays = countInclusiveOverlapDays(lo, hi, lo, hi);
      let attributedDays = overlapDays;
      if (req.isPartialDay && totalSpanDays === 1) {
        attributedDays = req.daysRequested > 0 ? req.daysRequested : 0.5;
      } else if (
        Number.isFinite(req.daysRequested) &&
        req.daysRequested > 0 &&
        req.daysRequested < totalSpanDays
      ) {
        // Proportionally allocate requested working days when weekend days were excluded from daysRequested
        attributedDays = (req.daysRequested * overlapDays) / totalSpanDays;
      }

      const cat = classifyLeaveCategory(leaveTypeMap.get(req.leaveTypeId), req.leaveTypeId);
      catDays[cat] += attributedDays;
      catReqs[cat] += 1;

      const deptId = req.departmentId || 'UNKNOWN';
      const unit = unitMap.get(deptId);
      const rawCode = unit?.code || deptId;
      const deptCode = rawCode.toUpperCase() === 'BIZ-PLAN' ? 'B-PLAN' : rawCode;
      const curDept = deptMap.get(deptId) || {
        departmentId: deptId,
        code: deptCode,
        days: 0,
        requests: 0
      };
      curDept.days += attributedDays;
      curDept.requests += 1;
      deptMap.set(deptId, curDept);
    }

    const round1 = (v: number) => Math.round(v * 10) / 10;
    const annual = round1(catDays.ANNUAL);
    const sick = round1(catDays.SICK);
    const unpaid = round1(catDays.UNPAID);
    const other = round1(catDays.OTHER);
    const totalDays = round1(annual + sick + unpaid + other);
    const totalRequests = catReqs.ANNUAL + catReqs.SICK + catReqs.UNPAID + catReqs.OTHER;

    totals.ANNUAL = round1(totals.ANNUAL + annual);
    totals.SICK = round1(totals.SICK + sick);
    totals.UNPAID = round1(totals.UNPAID + unpaid);
    totals.OTHER = round1(totals.OTHER + other);
    totals.totalDays = round1(totals.totalDays + totalDays);
    totals.totalRequests += totalRequests;

    const departments = Array.from(deptMap.values())
      .map((d) => ({ ...d, days: round1(d.days) }))
      .sort((a, b) => b.days - a.days);

    months.push({
      monthIndex0: m0,
      monthKey: `${year}-${pad2(m0 + 1)}`,
      label: lang === 'lo' ? SHORT_MONTHS_LO[m0] : SHORT_MONTHS_EN[m0],
      fullLabel: lang === 'lo' ? FULL_MONTHS_LO[m0] : FULL_MONTHS_EN[m0],
      ANNUAL: annual,
      SICK: sick,
      UNPAID: unpaid,
      OTHER: other,
      totalDays,
      annualRequests: catReqs.ANNUAL,
      sickRequests: catReqs.SICK,
      unpaidRequests: catReqs.UNPAID,
      otherRequests: catReqs.OTHER,
      totalRequests,
      departments
    });
  }

  let peakMonth: MonthlyLeaveTrendPoint | null = null;
  for (const m of months) {
    if (m.totalDays > 0 && (!peakMonth || m.totalDays > peakMonth.totalDays)) {
      peakMonth = m;
    }
  }

  return {
    year,
    months,
    totals,
    peakMonth
  };
}

export interface LeaveDurationCalculation {
  isValidRange: boolean;
  calendarDays: number;
  weekendDays: number;
  holidayDays: number;
  workingDays: number;
  requestedDays: number;
}

function parseIsoDateUtcMs(iso: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((iso || '').trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) {
    return null;
  }
  return dt.getTime();
}

function formatUtcMsToIso(ms: number): string {
  const dt = new Date(ms);
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

/**
 * Automatically calculates requested leave days from startDate to endDate (inclusive),
 * optionally excluding Saturday/Sunday weekends and active official public holidays,
 * and supporting 0.5-day half-day leave on single-day requests.
 */
export function calculateLeaveRequestDays(params: {
  startDate: string;
  endDate: string;
  holidays?: ReadonlyArray<HolidayRecord>;
  excludeNonWorkingDays?: boolean;
  isHalfDay?: boolean;
}): LeaveDurationCalculation {
  const {
    startDate,
    endDate,
    holidays = [],
    excludeNonWorkingDays = true,
    isHalfDay = false
  } = params;

  const startMs = parseIsoDateUtcMs(startDate);
  const endMs = parseIsoDateUtcMs(endDate);
  if (startMs === null || endMs === null || endMs < startMs) {
    return {
      isValidRange: false,
      calendarDays: 0,
      weekendDays: 0,
      holidayDays: 0,
      workingDays: 0,
      requestedDays: 0
    };
  }

  const DAY_MS = 86_400_000;
  const totalSpan = Math.floor((endMs - startMs) / DAY_MS) + 1;
  // Guard against extreme accidental year entries (cap at 10 years)
  if (totalSpan > 3660) {
    return {
      isValidRange: false,
      calendarDays: 0,
      weekendDays: 0,
      holidayDays: 0,
      workingDays: 0,
      requestedDays: 0
    };
  }

  const activeHolidaySet = new Set<string>();
  for (const h of holidays) {
    if (h.status === 'ACTIVE' && h.holidayDate) {
      activeHolidaySet.add(h.holidayDate.slice(0, 10));
    }
  }

  let weekendDays = 0;
  let holidayDays = 0;
  let workingDays = 0;

  for (let i = 0; i < totalSpan; i++) {
    const curMs = startMs + i * DAY_MS;
    const dow = new Date(curMs).getUTCDay();
    const iso = formatUtcMsToIso(curMs);
    if (dow === 0 || dow === 6) {
      weekendDays += 1;
    } else if (activeHolidaySet.has(iso)) {
      holidayDays += 1;
    } else {
      workingDays += 1;
    }
  }

  const baseDays = excludeNonWorkingDays ? workingDays : totalSpan;
  const requestedDays =
    isHalfDay && totalSpan === 1 && baseDays === 1 ? 0.5 : baseDays;

  return {
    isValidRange: true,
    calendarDays: totalSpan,
    weekendDays,
    holidayDays,
    workingDays,
    requestedDays
  };
}

