import type { AttendanceEventRecord, OrganizationalUnit, ShiftTemplateRecord } from '../types/enterprise';

/**
 * Normal Working Hours Analytics (LHSE V3.3 — Strict No-Overtime Policy)
 *
 * Measures paired Check-In → Check-Out normal working time against the assigned
 * standard shift schedule (default 08:00–17:00 with 60m break = 8.0h standard day).
 *
 * LHSE No-Overtime Policy:
 * - Zero overtime hours, zero overtime multipliers, and zero overtime compensation are computed.
 * - Recognized daily normal hours are capped at standardDailyHours; any stay beyond the
 *   scheduled shift is strictly informational and never produces overtime eligibility.
 */

export type WorkingHoursTrendWindow = '3M' | '6M' | '12M';

export interface WorkingHoursDepartmentItem {
  departmentId: string;
  departmentCode: string;
  departmentNameLo: string;
  departmentNameEn: string;
  normalHours: number;
  pairedSessions: number;
  compliantSessions: number;
  complianceRatePercent: number;
  uniqueEmployees: number;
}

export interface WorkingHoursMonthlyTrendPoint {
  monthKey: string;
  labelLo: string;
  labelEn: string;
  totalNormalHours: number;
  compliantSessions: number;
  partialSessions: number;
  pairedSessions: number;
  uniqueEmployees: number;
}

export interface AttendanceWorkingHoursSummary {
  standardDailyHours: number;
  totalNormalHours: number;
  pairedSessions: number;
  compliantSessions: number;
  partialSessions: number;
  complianceRatePercent: number;
  avgNormalHoursPerSession: number;
  uniqueEmployees: number;
  departmentBreakdown: WorkingHoursDepartmentItem[];
  monthlyTrend: WorkingHoursMonthlyTrendPoint[];
  peakMonth: {
    monthKey: string;
    labelLo: string;
    labelEn: string;
    normalHours: number;
  } | null;
}

const DEFAULT_STANDARD_MINUTES = 480; // 8.0 hours (08:00-17:00 minus 60m lunch)
const FULL_DAY_COMPLIANCE_RATIO = 0.9; // >= 90% of standard shift counts as full standard day

const LAO_SHORT_MONTHS = [
  'ມ.ກ.', 'ກ.ພ.', 'ມີ.ນ.', 'ເມ.ສ.', 'ພ.ພ.', 'ມິ.ຖ.',
  'ກ.ລ.', 'ສ.ຫ.', 'ກ.ຍ.', 'ຕ.ລ.', 'ພ.ຈ.', 'ທ.ວ.'
] as const;

const EN_SHORT_MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'
] as const;

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

function parseHhMmToMinutes(hhmm?: string): number | null {
  if (!hhmm) return null;
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return h * 60 + min;
}

function resolveStandardDailyMinutes(shifts: ReadonlyArray<ShiftTemplateRecord>): number {
  const activeShift = shifts.find((s) => s.status === 'ACTIVE') || shifts[0];
  if (!activeShift) return DEFAULT_STANDARD_MINUTES;
  const start = parseHhMmToMinutes(activeShift.startTime);
  const end = parseHhMmToMinutes(activeShift.endTime);
  if (start === null || end === null) return DEFAULT_STANDARD_MINUTES;
  let span = end - start;
  if (span <= 0) span += 24 * 60;
  const breakMin = Math.max(0, Number(activeShift.breakMinutes || 0));
  const net = span - breakMin;
  return net >= 180 && net <= 720 ? net : DEFAULT_STANDARD_MINUTES;
}

function extractEventEpochMs(ev: AttendanceEventRecord): number | null {
  const iso = ev.eventTimestamp || ev.createdAt;
  if (!iso) return null;
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? parsed : null;
}

function resolveWorkDate(ev: AttendanceEventRecord): string | null {
  if (ev.workDate && /^\d{4}-\d{2}-\d{2}$/.test(ev.workDate)) return ev.workDate;
  const ms = extractEventEpochMs(ev);
  if (ms === null) return null;
  const vte = new Date(ms + 7 * 60 * 60 * 1000);
  const y = vte.getUTCFullYear();
  const m = String(vte.getUTCMonth() + 1).padStart(2, '0');
  const d = String(vte.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function buildMonthWindowKeys(anchorDate: string, window: WorkingHoursTrendWindow): string[] {
  const months = window === '3M' ? 3 : window === '12M' ? 12 : 6;
  const match = /^(\d{4})-(\d{2})/.exec(anchorDate);
  const now = new Date();
  const endYear = match ? Number(match[1]) : now.getUTCFullYear();
  const endMonth = match ? Number(match[2]) : now.getUTCMonth() + 1;

  const keys: string[] = [];
  for (let i = months - 1; i >= 0; i--) {
    const totalMonths = endYear * 12 + (endMonth - 1) - i;
    const y = Math.floor(totalMonths / 12);
    const m = (totalMonths % 12) + 1;
    keys.push(`${y}-${String(m).padStart(2, '0')}`);
  }
  return keys;
}

function formatMonthLabels(monthKey: string): { labelLo: string; labelEn: string } {
  const [yStr, mStr] = monthKey.split('-');
  const mIdx = Math.max(0, Math.min(11, Number(mStr) - 1));
  const shortYear = yStr ? yStr.slice(-2) : '';
  return {
    labelLo: `${LAO_SHORT_MONTHS[mIdx]} ${shortYear}`,
    labelEn: `${EN_SHORT_MONTHS[mIdx]} ${shortYear}`
  };
}

export interface BuildAttendanceWorkingHoursInput {
  events: ReadonlyArray<AttendanceEventRecord>;
  shifts: ReadonlyArray<ShiftTemplateRecord>;
  units: ReadonlyArray<OrganizationalUnit>;
  trendWindow: WorkingHoursTrendWindow;
  anchorDate: string;
}

export function buildAttendanceWorkingHoursSummary(
  input: BuildAttendanceWorkingHoursInput
): AttendanceWorkingHoursSummary {
  const standardMinutes = resolveStandardDailyMinutes(input.shifts);
  const standardDailyHours = round1(standardMinutes / 60);
  const complianceThresholdHours = standardDailyHours * FULL_DAY_COMPLIANCE_RATIO;
  const breakMinutes = Math.max(
    0,
    Number((input.shifts.find((s) => s.status === 'ACTIVE') || input.shifts[0])?.breakMinutes ?? 60)
  );

  // Pair earliest CHECK_IN and latest CHECK_OUT per employee per workDate
  const sessionMap = new Map<
    string,
    {
      employeeId: string;
      departmentId: string;
      workDate: string;
      earliestInMs: number | null;
      latestOutMs: number | null;
    }
  >();

  for (const ev of input.events) {
    if (ev.eventType !== 'CHECK_IN' && ev.eventType !== 'CHECK_OUT') continue;
    const workDate = resolveWorkDate(ev);
    const tsMs = extractEventEpochMs(ev);
    if (!workDate || tsMs === null) continue;
    const empKey = ev.employeeId || ev.createdBy || 'unknown';
    const key = `${empKey}::${workDate}`;
    const existing = sessionMap.get(key) ?? {
      employeeId: empKey,
      departmentId: ev.departmentId || 'UNASSIGNED',
      workDate,
      earliestInMs: null,
      latestOutMs: null
    };
    if (ev.eventType === 'CHECK_IN') {
      existing.earliestInMs = existing.earliestInMs === null ? tsMs : Math.min(existing.earliestInMs, tsMs);
    } else {
      existing.latestOutMs = existing.latestOutMs === null ? tsMs : Math.max(existing.latestOutMs, tsMs);
    }
    sessionMap.set(key, existing);
  }

  const unitMap = new Map<string, OrganizationalUnit>();
  for (const u of input.units) {
    unitMap.set(u.id, u);
    if (u.code) unitMap.set(u.code, u);
    if (u.departmentId) unitMap.set(u.departmentId, u);
  }

  let totalNormalRaw = 0;
  let pairedSessions = 0;
  let compliantSessions = 0;
  let partialSessions = 0;
  const allEmployees = new Set<string>();

  const deptTotals = new Map<
    string,
    {
      normalHours: number;
      pairedSessions: number;
      compliantSessions: number;
      employees: Set<string>;
    }
  >();

  const monthTotals = new Map<
    string,
    {
      normalHours: number;
      compliantSessions: number;
      partialSessions: number;
      pairedSessions: number;
      employees: Set<string>;
    }
  >();

  for (const session of sessionMap.values()) {
    if (session.earliestInMs === null || session.latestOutMs === null) continue;
    if (session.latestOutMs <= session.earliestInMs) continue;

    const grossMinutes = (session.latestOutMs - session.earliestInMs) / 60_000;
    const effectiveBreak = grossMinutes >= 300 ? breakMinutes : 0;
    // LHSE No-Overtime Policy: strictly cap recognized working hours to standardDailyHours (zero OT)
    const netNormalMinutes = Math.max(0, Math.min(standardMinutes, grossMinutes - effectiveBreak));
    const normalHours = netNormalMinutes / 60;
    if (normalHours <= 0) continue;

    pairedSessions += 1;
    totalNormalRaw += normalHours;
    allEmployees.add(session.employeeId);

    const isCompliant = normalHours >= complianceThresholdHours;
    if (isCompliant) compliantSessions += 1;
    else partialSessions += 1;

    const deptAgg = deptTotals.get(session.departmentId) ?? {
      normalHours: 0,
      pairedSessions: 0,
      compliantSessions: 0,
      employees: new Set<string>()
    };
    deptAgg.normalHours += normalHours;
    deptAgg.pairedSessions += 1;
    if (isCompliant) deptAgg.compliantSessions += 1;
    deptAgg.employees.add(session.employeeId);
    deptTotals.set(session.departmentId, deptAgg);

    const monthKey = session.workDate.slice(0, 7);
    const monthAgg = monthTotals.get(monthKey) ?? {
      normalHours: 0,
      compliantSessions: 0,
      partialSessions: 0,
      pairedSessions: 0,
      employees: new Set<string>()
    };
    monthAgg.normalHours += normalHours;
    monthAgg.pairedSessions += 1;
    if (isCompliant) monthAgg.compliantSessions += 1;
    else monthAgg.partialSessions += 1;
    monthAgg.employees.add(session.employeeId);
    monthTotals.set(monthKey, monthAgg);
  }

  const departmentBreakdown: WorkingHoursDepartmentItem[] = Array.from(deptTotals.entries())
    .map(([deptId, agg]) => {
      const unit = unitMap.get(deptId);
      return {
        departmentId: deptId,
        departmentCode: unit?.code || deptId,
        departmentNameLo: unit?.nameLo || deptId,
        departmentNameEn: unit?.nameEn || deptId,
        normalHours: round1(agg.normalHours),
        pairedSessions: agg.pairedSessions,
        compliantSessions: agg.compliantSessions,
        complianceRatePercent:
          agg.pairedSessions > 0 ? round1((agg.compliantSessions / agg.pairedSessions) * 100) : 0,
        uniqueEmployees: agg.employees.size
      };
    })
    .sort((a, b) => b.normalHours - a.normalHours || a.departmentCode.localeCompare(b.departmentCode));

  const windowKeys = buildMonthWindowKeys(input.anchorDate, input.trendWindow);
  const monthlyTrend: WorkingHoursMonthlyTrendPoint[] = windowKeys.map((monthKey) => {
    const labels = formatMonthLabels(monthKey);
    const agg = monthTotals.get(monthKey);
    return {
      monthKey,
      labelLo: labels.labelLo,
      labelEn: labels.labelEn,
      totalNormalHours: round1(agg?.normalHours ?? 0),
      compliantSessions: agg?.compliantSessions ?? 0,
      partialSessions: agg?.partialSessions ?? 0,
      pairedSessions: agg?.pairedSessions ?? 0,
      uniqueEmployees: agg?.employees.size ?? 0
    };
  });

  const nonZeroMonths = monthlyTrend.filter((m) => m.totalNormalHours > 0);
  const peakPoint =
    nonZeroMonths.length > 0
      ? nonZeroMonths.reduce((best, curr) => (curr.totalNormalHours > best.totalNormalHours ? curr : best))
      : null;

  return {
    standardDailyHours,
    totalNormalHours: round1(totalNormalRaw),
    pairedSessions,
    compliantSessions,
    partialSessions,
    complianceRatePercent: pairedSessions > 0 ? round1((compliantSessions / pairedSessions) * 100) : 0,
    avgNormalHoursPerSession: pairedSessions > 0 ? round1(totalNormalRaw / pairedSessions) : 0,
    uniqueEmployees: allEmployees.size,
    departmentBreakdown,
    monthlyTrend,
    peakMonth: peakPoint
      ? {
          monthKey: peakPoint.monthKey,
          labelLo: peakPoint.labelLo,
          labelEn: peakPoint.labelEn,
          normalHours: peakPoint.totalNormalHours
        }
      : null
  };
}
