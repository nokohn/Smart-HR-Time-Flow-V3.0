import type {
  AttendanceEventRecord,
  HolidayRecord,
  OrganizationalUnit,
  ShiftTemplateRecord
} from '../types/enterprise';
import { resolveAttendanceRecordDate } from './attendanceDateFilter';
import { extractVientianeMinutes } from './attendancePunctuality';

export type OvertimeCategory =
  | 'WEEKDAY_STANDARD'
  | 'WEEKDAY_EXTENDED'
  | 'WEEKEND'
  | 'HOLIDAY';

export type OvertimeTrendWindow = '6M' | '12M' | 'ALL';

export interface OvertimeCategoryBreakdownItem {
  key: OvertimeCategory;
  labelLo: string;
  labelEn: string;
  hours: number;
  sessions: number;
  sharePercent: number;
  color: string;
}

export interface OvertimeDepartmentBreakdownItem {
  departmentId: string;
  departmentCode: string;
  departmentNameLo: string;
  departmentNameEn: string;
  overtimeHours: number;
  regularHours: number;
  sessionsWithOvertime: number;
  employeeCount: number;
  sharePercent: number;
}

export interface OvertimeMonthlyTrendPoint {
  monthKey: string;
  label: string;
  totalOvertimeHours: number;
  weekdayStandardHours: number;
  weekdayExtendedHours: number;
  weekendHours: number;
  holidayHours: number;
  sessionsWithOvertime: number;
  uniqueEmployees: number;
  movingAvgHours: number;
}

export interface AttendanceOvertimeSummary {
  totalOvertimeHours: number;
  totalRegularHours: number;
  overtimeSharePercent: number;
  totalSessions: number;
  sessionsWithOvertime: number;
  uniqueEmployeesWithOvertime: number;
  avgOvertimePerSession: number;
  standardDailyHours: number;
  peakMonth: {
    monthKey: string;
    label: string;
    overtimeHours: number;
  } | null;
  categoryBreakdown: OvertimeCategoryBreakdownItem[];
  departmentBreakdown: OvertimeDepartmentBreakdownItem[];
  monthlyTrend: OvertimeMonthlyTrendPoint[];
}

export const OVERTIME_CATEGORY_META: Record<
  OvertimeCategory,
  { labelLo: string; labelEn: string; color: string }
> = {
  WEEKDAY_STANDARD: {
    labelLo: 'ວັນເຮັດວຽກ (≤ 2 ຊມ)',
    labelEn: 'Weekday (≤ 2h)',
    color: '#0755AD'
  },
  WEEKDAY_EXTENDED: {
    labelLo: 'ວັນເຮັດວຽກ (> 2 ຊມ)',
    labelEn: 'Weekday Extended (> 2h)',
    color: '#4F46E5'
  },
  WEEKEND: {
    labelLo: 'ວັນເສົາ-ອາທິດ',
    labelEn: 'Weekend',
    color: '#D97706'
  },
  HOLIDAY: {
    labelLo: 'ວັນພັກທາງການ',
    labelEn: 'Public Holiday',
    color: '#DC2626'
  }
};

const HHMM_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const DEFAULT_SCHEDULED_MINUTES = 8 * 60;
const DEFAULT_BREAK_MINUTES = 60;
const DEFAULT_END_MINUTES = 17 * 60;
const MAX_NET_SESSION_MINUTES = 16 * 60;
const MAX_SINGLE_CHECKOUT_OT_MINUTES = 6 * 60;

function parseHhMm(hhmm?: string): number | null {
  if (!hhmm) return null;
  const match = HHMM_RE.exec(hhmm.trim());
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

function formatMonthLabel(monthKey: string): string {
  const parts = monthKey.split('-');
  if (parts.length !== 2) return monthKey;
  return `${parts[1]}/${parts[0].slice(-2)}`;
}

function getIsoDayOfWeekUtc(isoDate: string): number | null {
  if (!ISO_DATE_RE.test(isoDate)) return null;
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (Number.isNaN(dt.getTime())) return null;
  return dt.getUTCDay(); // 0 = Sun, 6 = Sat
}

function shiftMonthKey(monthKey: string, deltaMonths: number): string {
  const [y, m] = monthKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + deltaMonths, 1));
  const nextY = dt.getUTCFullYear();
  const nextM = String(dt.getUTCMonth() + 1).padStart(2, '0');
  return `${nextY}-${nextM}`;
}

function enumerateMonthKeys(startMonth: string, endMonth: string): string[] {
  const out: string[] = [];
  let cursor = startMonth;
  let guard = 0;
  while (cursor <= endMonth && guard < 60) {
    out.push(cursor);
    cursor = shiftMonthKey(cursor, 1);
    guard += 1;
  }
  return out;
}

function resolveShiftSchedule(
  shifts: ReadonlyArray<ShiftTemplateRecord>,
  departmentId?: string
): { scheduledMinutes: number; breakMinutes: number; endMinutes: number } {
  const validDayShifts = shifts.filter(
    (s) => !s.isOvernight && parseHhMm(s.startTime) !== null && parseHhMm(s.endTime) !== null
  );
  const picked =
    (departmentId
      ? validDayShifts.find((s) => s.status === 'ACTIVE' && s.departmentId === departmentId) ||
        validDayShifts.find((s) => s.departmentId === departmentId)
      : undefined) ||
    validDayShifts.find((s) => s.status === 'ACTIVE') ||
    validDayShifts[0];

  if (!picked) {
    return {
      scheduledMinutes: DEFAULT_SCHEDULED_MINUTES,
      breakMinutes: DEFAULT_BREAK_MINUTES,
      endMinutes: DEFAULT_END_MINUTES
    };
  }

  const startMins = parseHhMm(picked.startTime) ?? 8 * 60;
  const endMins = parseHhMm(picked.endTime) ?? DEFAULT_END_MINUTES;
  const breakMins =
    typeof picked.breakMinutes === 'number' && Number.isFinite(picked.breakMinutes)
      ? Math.max(0, Math.min(180, Math.round(picked.breakMinutes)))
      : DEFAULT_BREAK_MINUTES;
  const gross = endMins > startMins ? endMins - startMins : DEFAULT_SCHEDULED_MINUTES + breakMins;
  const scheduled = Math.max(240, gross - breakMins);

  return {
    scheduledMinutes: scheduled,
    breakMinutes: breakMins,
    endMinutes: endMins
  };
}

interface DailyOvertimeSession {
  employeeId: string;
  departmentId: string;
  workDate: string;
  monthKey: string;
  regularHours: number;
  overtimeHours: number;
  category: OvertimeCategory | null;
}

/**
 * Computes daily regular & overtime worked hours by pairing CHECK_IN and CHECK_OUT
 * attendance events per (employeeId, workDate), categorized into Weekday Standard,
 * Weekday Extended, Weekend, and Verified Holiday hours, plus department breakdown
 * and continuous monthly trend series.
 */
export function buildAttendanceOvertimeSummary(params: {
  events: ReadonlyArray<AttendanceEventRecord>;
  shifts?: ReadonlyArray<ShiftTemplateRecord>;
  holidays?: ReadonlyArray<HolidayRecord>;
  units?: ReadonlyArray<OrganizationalUnit>;
  trendWindow?: OvertimeTrendWindow;
  anchorDate?: string;
}): AttendanceOvertimeSummary {
  const shifts = params.shifts || [];
  const holidays = params.holidays || [];
  const units = params.units || [];
  const trendWindow = params.trendWindow || '6M';

  const defaultShift = resolveShiftSchedule(shifts);
  const standardDailyHours = round1(defaultShift.scheduledMinutes / 60);

  const holidayDateSet = new Set(
    holidays
      .filter((h) => h.status !== 'ARCHIVED' && ISO_DATE_RE.test(h.holidayDate || ''))
      .map((h) => h.holidayDate)
  );

  const unitByDeptId = new Map<string, OrganizationalUnit>();
  units.forEach((u) => {
    unitByDeptId.set(u.departmentId, u);
  });

  // Group valid attendance events by (employeeId, workDate)
  const grouped = new Map<
    string,
    {
      employeeId: string;
      departmentId: string;
      workDate: string;
      checkIns: number[];
      checkOuts: number[];
      checkOutEvents: AttendanceEventRecord[];
    }
  >();

  for (const ev of params.events) {
    if (ev.attendanceStatus === 'ABSENT' || ev.attendanceStatus === 'ON_LEAVE') continue;
    const workDate = resolveAttendanceRecordDate(ev);
    if (!workDate || !ISO_DATE_RE.test(workDate)) continue;
    const tsMs = new Date(ev.eventTimestamp).getTime();
    if (Number.isNaN(tsMs)) continue;

    const key = `${ev.employeeId}::${workDate}`;
    const existing = grouped.get(key) || {
      employeeId: ev.employeeId,
      departmentId: ev.departmentId || 'UNASSIGNED',
      workDate,
      checkIns: [],
      checkOuts: [],
      checkOutEvents: []
    };
    if (ev.eventType === 'CHECK_IN') {
      existing.checkIns.push(tsMs);
    } else if (ev.eventType === 'CHECK_OUT') {
      existing.checkOuts.push(tsMs);
      existing.checkOutEvents.push(ev);
    }
    grouped.set(key, existing);
  }

  const sessions: DailyOvertimeSession[] = [];

  for (const item of grouped.values()) {
    const schedule = resolveShiftSchedule(shifts, item.departmentId);
    const isHoliday = holidayDateSet.has(item.workDate);
    const dow = getIsoDayOfWeekUtc(item.workDate);
    const isWeekend = dow === 0 || dow === 6;

    let netWorkedMinutes = 0;
    let overtimeMinutes = 0;
    let regularMinutes = 0;

    if (item.checkIns.length > 0 && item.checkOuts.length > 0) {
      const earliestIn = Math.min(...item.checkIns);
      const latestOut = Math.max(...item.checkOuts);
      if (latestOut > earliestIn) {
        const grossMinutes = (latestOut - earliestIn) / 60000;
        const deductedBreak = grossMinutes > 300 ? schedule.breakMinutes : 0;
        netWorkedMinutes = Math.min(MAX_NET_SESSION_MINUTES, Math.max(0, grossMinutes - deductedBreak));
        if (isHoliday || isWeekend) {
          overtimeMinutes = netWorkedMinutes;
          regularMinutes = 0;
        } else {
          regularMinutes = Math.min(schedule.scheduledMinutes, netWorkedMinutes);
          overtimeMinutes = Math.max(0, netWorkedMinutes - schedule.scheduledMinutes);
        }
      }
    } else if (item.checkOuts.length > 0) {
      // Fallback when only CHECK_OUT was logged after scheduled shift end
      const latestOutEv = item.checkOutEvents.reduce((latest, curr) =>
        new Date(curr.eventTimestamp).getTime() > new Date(latest.eventTimestamp).getTime() ? curr : latest
      );
      const outMins = extractVientianeMinutes(latestOutEv.eventTimestamp);
      if (outMins !== null && outMins > schedule.endMinutes) {
        overtimeMinutes = Math.min(MAX_SINGLE_CHECKOUT_OT_MINUTES, outMins - schedule.endMinutes);
        regularMinutes = isHoliday || isWeekend ? 0 : schedule.scheduledMinutes;
      }
    }

    if (regularMinutes === 0 && overtimeMinutes === 0) continue;

    // Ignore micro-overtime under 5 minutes (normal clock-out jitter)
    if (overtimeMinutes < 5) {
      overtimeMinutes = 0;
    }

    let category: OvertimeCategory | null = null;
    if (overtimeMinutes > 0) {
      if (isHoliday) {
        category = 'HOLIDAY';
      } else if (isWeekend) {
        category = 'WEEKEND';
      } else if (overtimeMinutes > 120) {
        category = 'WEEKDAY_EXTENDED';
      } else {
        category = 'WEEKDAY_STANDARD';
      }
    }

    sessions.push({
      employeeId: item.employeeId,
      departmentId: item.departmentId,
      workDate: item.workDate,
      monthKey: item.workDate.slice(0, 7),
      regularHours: regularMinutes / 60,
      overtimeHours: overtimeMinutes / 60,
      category
    });
  }

  let totalRegularRaw = 0;
  let totalOvertimeRaw = 0;
  let sessionsWithOvertime = 0;
  const otEmployees = new Set<string>();

  const catTotals: Record<OvertimeCategory, { hours: number; sessions: number }> = {
    WEEKDAY_STANDARD: { hours: 0, sessions: 0 },
    WEEKDAY_EXTENDED: { hours: 0, sessions: 0 },
    WEEKEND: { hours: 0, sessions: 0 },
    HOLIDAY: { hours: 0, sessions: 0 }
  };

  const deptTotals = new Map<
    string,
    {
      overtimeHours: number;
      regularHours: number;
      sessionsWithOvertime: number;
      employees: Set<string>;
    }
  >();

  const monthTotals = new Map<
    string,
    {
      weekdayStandardHours: number;
      weekdayExtendedHours: number;
      weekendHours: number;
      holidayHours: number;
      sessionsWithOvertime: number;
      employees: Set<string>;
    }
  >();

  for (const s of sessions) {
    totalRegularRaw += s.regularHours;
    totalOvertimeRaw += s.overtimeHours;

    const deptAgg = deptTotals.get(s.departmentId) || {
      overtimeHours: 0,
      regularHours: 0,
      sessionsWithOvertime: 0,
      employees: new Set<string>()
    };
    deptAgg.regularHours += s.regularHours;

    if (s.overtimeHours > 0 && s.category) {
      sessionsWithOvertime += 1;
      otEmployees.add(s.employeeId);
      catTotals[s.category].hours += s.overtimeHours;
      catTotals[s.category].sessions += 1;

      deptAgg.overtimeHours += s.overtimeHours;
      deptAgg.sessionsWithOvertime += 1;
      deptAgg.employees.add(s.employeeId);

      const mAgg = monthTotals.get(s.monthKey) || {
        weekdayStandardHours: 0,
        weekdayExtendedHours: 0,
        weekendHours: 0,
        holidayHours: 0,
        sessionsWithOvertime: 0,
        employees: new Set<string>()
      };
      if (s.category === 'WEEKDAY_STANDARD') mAgg.weekdayStandardHours += s.overtimeHours;
      else if (s.category === 'WEEKDAY_EXTENDED') mAgg.weekdayExtendedHours += s.overtimeHours;
      else if (s.category === 'WEEKEND') mAgg.weekendHours += s.overtimeHours;
      else if (s.category === 'HOLIDAY') mAgg.holidayHours += s.overtimeHours;
      mAgg.sessionsWithOvertime += 1;
      mAgg.employees.add(s.employeeId);
      monthTotals.set(s.monthKey, mAgg);
    }

    deptTotals.set(s.departmentId, deptAgg);
  }

  const totalOvertimeHours = round1(totalOvertimeRaw);
  const totalRegularHours = round1(totalRegularRaw);
  const totalCombined = totalRegularRaw + totalOvertimeRaw;
  const overtimeSharePercent =
    totalCombined > 0 ? round1((totalOvertimeRaw / totalCombined) * 100) : 0;
  const avgOvertimePerSession =
    sessionsWithOvertime > 0 ? round1(totalOvertimeRaw / sessionsWithOvertime) : 0;

  const categoryOrder: OvertimeCategory[] = [
    'WEEKDAY_STANDARD',
    'WEEKDAY_EXTENDED',
    'WEEKEND',
    'HOLIDAY'
  ];

  const categoryBreakdown: OvertimeCategoryBreakdownItem[] = categoryOrder.map((key) => {
    const meta = OVERTIME_CATEGORY_META[key];
    const agg = catTotals[key];
    return {
      key,
      labelLo: meta.labelLo,
      labelEn: meta.labelEn,
      hours: round1(agg.hours),
      sessions: agg.sessions,
      sharePercent: totalOvertimeRaw > 0 ? round1((agg.hours / totalOvertimeRaw) * 100) : 0,
      color: meta.color
    };
  });

  const departmentBreakdown: OvertimeDepartmentBreakdownItem[] = Array.from(deptTotals.entries())
    .filter(([, agg]) => agg.overtimeHours > 0)
    .map(([deptId, agg]) => {
      const unit = unitByDeptId.get(deptId);
      return {
        departmentId: deptId,
        departmentCode: unit?.code || deptId,
        departmentNameLo: unit?.nameLo || deptId,
        departmentNameEn: unit?.nameEn || deptId,
        overtimeHours: round1(agg.overtimeHours),
        regularHours: round1(agg.regularHours),
        sessionsWithOvertime: agg.sessionsWithOvertime,
        employeeCount: agg.employees.size,
        sharePercent: totalOvertimeRaw > 0 ? round1((agg.overtimeHours / totalOvertimeRaw) * 100) : 0
      };
    })
    .sort((a, b) => b.overtimeHours - a.overtimeHours || a.departmentCode.localeCompare(b.departmentCode));

  // Build continuous monthly trend range
  const allMonthKeys = Array.from(new Set(sessions.map((s) => s.monthKey))).sort();
  const anchorMonth =
    (params.anchorDate && ISO_DATE_RE.test(params.anchorDate)
      ? params.anchorDate.slice(0, 7)
      : undefined) ||
    allMonthKeys[allMonthKeys.length - 1] ||
    new Date().toISOString().slice(0, 7);

  let monthSequence: string[] = [];
  if (trendWindow === 'ALL') {
    if (allMonthKeys.length > 0) {
      const firstMonth = allMonthKeys[0];
      const lastMonth = allMonthKeys[allMonthKeys.length - 1];
      monthSequence = enumerateMonthKeys(firstMonth, lastMonth);
    } else {
      monthSequence = enumerateMonthKeys(shiftMonthKey(anchorMonth, -5), anchorMonth);
    }
  } else {
    const monthsBack = trendWindow === '12M' ? 11 : 5;
    const endMonth = allMonthKeys.length > 0 ? allMonthKeys[allMonthKeys.length - 1] : anchorMonth;
    monthSequence = enumerateMonthKeys(shiftMonthKey(endMonth, -monthsBack), endMonth);
  }

  const rawTrend = monthSequence.map((monthKey) => {
    const agg = monthTotals.get(monthKey);
    const weekdayStandardHours = round1(agg?.weekdayStandardHours || 0);
    const weekdayExtendedHours = round1(agg?.weekdayExtendedHours || 0);
    const weekendHours = round1(agg?.weekendHours || 0);
    const holidayHours = round1(agg?.holidayHours || 0);
    const total = round1(
      (agg?.weekdayStandardHours || 0) +
        (agg?.weekdayExtendedHours || 0) +
        (agg?.weekendHours || 0) +
        (agg?.holidayHours || 0)
    );
    return {
      monthKey,
      label: formatMonthLabel(monthKey),
      totalOvertimeHours: total,
      weekdayStandardHours,
      weekdayExtendedHours,
      weekendHours,
      holidayHours,
      sessionsWithOvertime: agg?.sessionsWithOvertime || 0,
      uniqueEmployees: agg?.employees.size || 0,
      movingAvgHours: total
    };
  });

  // Compute 3-month trailing moving average for smooth trend line overlay
  const monthlyTrend: OvertimeMonthlyTrendPoint[] = rawTrend.map((point, idx) => {
    const startIdx = Math.max(0, idx - 2);
    const slice = rawTrend.slice(startIdx, idx + 1);
    const avg = slice.reduce((acc, p) => acc + p.totalOvertimeHours, 0) / slice.length;
    return {
      ...point,
      movingAvgHours: round1(avg)
    };
  });

  const nonZeroMonths = monthlyTrend.filter((m) => m.totalOvertimeHours > 0);
  const peakPoint =
    nonZeroMonths.length > 0
      ? nonZeroMonths.reduce((best, curr) =>
          curr.totalOvertimeHours > best.totalOvertimeHours ? curr : best
        )
      : null;

  return {
    totalOvertimeHours,
    totalRegularHours,
    overtimeSharePercent,
    totalSessions: sessions.length,
    sessionsWithOvertime,
    uniqueEmployeesWithOvertime: otEmployees.size,
    avgOvertimePerSession,
    standardDailyHours,
    peakMonth: peakPoint
      ? {
          monthKey: peakPoint.monthKey,
          label: peakPoint.label,
          overtimeHours: peakPoint.totalOvertimeHours
        }
      : null,
    categoryBreakdown,
    departmentBreakdown,
    monthlyTrend
  };
}
