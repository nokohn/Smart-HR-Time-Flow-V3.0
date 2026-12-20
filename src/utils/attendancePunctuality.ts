import type { AttendanceEventRecord, ShiftTemplateRecord } from '../types/enterprise';
import { resolveAttendanceRecordDate } from './attendanceDateFilter';

export type PunctualityCategory = 'ON_TIME' | 'LATE';
export type PunctualityFilter = 'ALL' | PunctualityCategory;

export interface AttendanceShiftCutoff {
  startTime: string;
  graceMinutes: number;
  cutoffMinutes: number;
  cutoffLabel: string;
  shiftCode?: string;
}

export interface ClassifiedCheckIn {
  event: AttendanceEventRecord;
  date: string;
  category: PunctualityCategory;
  lateMinutes: number;
}

export interface PunctualitySeriesPoint {
  bucketKey: string;
  label: string;
  onTime: number;
  late: number;
  total: number;
  onTimeRate: number;
}

export interface AttendancePunctualitySummary {
  totalCheckIns: number;
  onTimeCount: number;
  lateCount: number;
  onTimeRate: number;
  lateRate: number;
  avgLateMinutes: number;
  granularity: 'DAY' | 'MONTH';
  cutoff: AttendanceShiftCutoff;
  series: PunctualitySeriesPoint[];
  classifiedByEventId: Record<string, PunctualityCategory>;
}

const DEFAULT_START_TIME = '08:00';
const DEFAULT_GRACE_MINUTES = 15;
const HHMM_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

function parseHhMmToMinutes(hhmm: string): number | null {
  const match = HHMM_RE.exec((hhmm || '').trim());
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

function formatMinutesToHhMm(totalMinutes: number): string {
  const clamped = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const hh = String(Math.floor(clamped / 60)).padStart(2, '0');
  const mm = String(clamped % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

/**
 * Converts an ISO timestamp to minutes-since-midnight in Asia/Vientiane (+07:00).
 */
export function extractVientianeMinutes(timestampIso?: string): number | null {
  if (!timestampIso) return null;
  const parsed = new Date(timestampIso);
  if (Number.isNaN(parsed.getTime())) return null;
  const shifted = new Date(parsed.getTime() + 7 * 3600 * 1000);
  return shifted.getUTCHours() * 60 + shifted.getUTCMinutes();
}

/**
 * Resolves the active daytime shift cutoff (startTime + graceMinutes) used to
 * classify on-time versus late check-ins. Falls back to LHSE standard 08:00 + 15m.
 */
export function resolveShiftCutoff(
  shifts: ReadonlyArray<ShiftTemplateRecord> = [],
  departmentId?: string
): AttendanceShiftCutoff {
  const dayShifts = shifts.filter((s) => !s.isOvernight && parseHhMmToMinutes(s.startTime) !== null);
  const picked =
    (departmentId
      ? dayShifts.find((s) => s.status === 'ACTIVE' && s.departmentId === departmentId) ||
        dayShifts.find((s) => s.departmentId === departmentId)
      : undefined) ||
    dayShifts.find((s) => s.status === 'ACTIVE') ||
    dayShifts[0];

  const startTime = picked?.startTime || DEFAULT_START_TIME;
  const startMins = parseHhMmToMinutes(startTime) ?? 8 * 60;
  const graceMinutes =
    typeof picked?.graceMinutes === 'number' && Number.isFinite(picked.graceMinutes)
      ? Math.max(0, Math.round(picked.graceMinutes))
      : DEFAULT_GRACE_MINUTES;
  const cutoffMinutes = startMins + graceMinutes;

  return {
    startTime,
    graceMinutes,
    cutoffMinutes,
    cutoffLabel: formatMinutesToHhMm(cutoffMinutes),
    shiftCode: picked?.code
  };
}

/**
 * Classifies a single CHECK_IN attendance event as ON_TIME or LATE.
 * Explicit `LATE` attendanceStatus always counts as LATE; otherwise the
 * Asia/Vientiane check-in time is compared against the shift cutoff window.
 */
export function classifyCheckInEvent(
  event: Pick<AttendanceEventRecord, 'attendanceStatus' | 'eventTimestamp' | 'departmentId'>,
  shifts: ReadonlyArray<ShiftTemplateRecord> = []
): { category: PunctualityCategory; lateMinutes: number; cutoff: AttendanceShiftCutoff } {
  const cutoff = resolveShiftCutoff(shifts, event.departmentId);
  const checkInMins = extractVientianeMinutes(event.eventTimestamp);

  if (event.attendanceStatus === 'LATE') {
    const lateMinutes =
      checkInMins !== null && checkInMins > cutoff.cutoffMinutes
        ? checkInMins - cutoff.cutoffMinutes
        : 0;
    return { category: 'LATE', lateMinutes, cutoff };
  }

  if (checkInMins !== null && checkInMins > cutoff.cutoffMinutes) {
    return {
      category: 'LATE',
      lateMinutes: checkInMins - cutoff.cutoffMinutes,
      cutoff
    };
  }

  return { category: 'ON_TIME', lateMinutes: 0, cutoff };
}

function formatDayShortLabel(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}`;
}

function formatMonthShortLabel(isoMonth: string): string {
  const parts = isoMonth.split('-');
  if (parts.length !== 2) return isoMonth;
  return `${parts[1]}/${parts[0].slice(-2)}`;
}

/**
 * Aggregates on-time vs. late check-in statistics and a chronological chart series
 * from an already date-filtered list of attendance events.
 */
export function buildAttendancePunctualitySummary(
  events: ReadonlyArray<AttendanceEventRecord>,
  shifts: ReadonlyArray<ShiftTemplateRecord> = []
): AttendancePunctualitySummary {
  const defaultCutoff = resolveShiftCutoff(shifts);
  const checkIns = events.filter(
    (ev) => ev.eventType === 'CHECK_IN' && ev.attendanceStatus !== 'ABSENT' && ev.attendanceStatus !== 'ON_LEAVE'
  );

  const classified: ClassifiedCheckIn[] = [];
  const classifiedByEventId: Record<string, PunctualityCategory> = {};
  let onTimeCount = 0;
  let lateCount = 0;
  let lateMinutesTotal = 0;
  let lateMinutesCount = 0;

  for (const ev of checkIns) {
    const date = resolveAttendanceRecordDate(ev) || 'UNKNOWN';
    const result = classifyCheckInEvent(ev, shifts);
    classified.push({
      event: ev,
      date,
      category: result.category,
      lateMinutes: result.lateMinutes
    });
    classifiedByEventId[ev.id] = result.category;

    if (result.category === 'LATE') {
      lateCount += 1;
      if (result.lateMinutes > 0) {
        lateMinutesTotal += result.lateMinutes;
        lateMinutesCount += 1;
      }
    } else {
      onTimeCount += 1;
    }
  }

  const distinctDates = new Set(classified.map((c) => c.date).filter((d) => d !== 'UNKNOWN'));
  const granularity: 'DAY' | 'MONTH' = distinctDates.size > 45 ? 'MONTH' : 'DAY';

  const bucketMap = new Map<string, { onTime: number; late: number }>();
  for (const item of classified) {
    if (item.date === 'UNKNOWN') continue;
    const key = granularity === 'MONTH' ? item.date.slice(0, 7) : item.date;
    const existing = bucketMap.get(key) || { onTime: 0, late: 0 };
    if (item.category === 'LATE') {
      existing.late += 1;
    } else {
      existing.onTime += 1;
    }
    bucketMap.set(key, existing);
  }

  const series: PunctualitySeriesPoint[] = Array.from(bucketMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([bucketKey, counts]) => {
      const total = counts.onTime + counts.late;
      const onTimeRate = total > 0 ? Math.round((counts.onTime / total) * 100) : 0;
      return {
        bucketKey,
        label: granularity === 'MONTH' ? formatMonthShortLabel(bucketKey) : formatDayShortLabel(bucketKey),
        onTime: counts.onTime,
        late: counts.late,
        total,
        onTimeRate
      };
    });

  const totalCheckIns = onTimeCount + lateCount;
  const onTimeRate = totalCheckIns > 0 ? Math.round((onTimeCount / totalCheckIns) * 1000) / 10 : 0;
  const lateRate = totalCheckIns > 0 ? Math.round((lateCount / totalCheckIns) * 1000) / 10 : 0;
  const avgLateMinutes = lateMinutesCount > 0 ? Math.round(lateMinutesTotal / lateMinutesCount) : 0;

  return {
    totalCheckIns,
    onTimeCount,
    lateCount,
    onTimeRate,
    lateRate,
    avgLateMinutes,
    granularity,
    cutoff: defaultCutoff,
    series,
    classifiedByEventId
  };
}
