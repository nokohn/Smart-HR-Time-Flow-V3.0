import type { AttendanceEventRecord } from '../types/enterprise';

export type AttendanceDatePreset =
  | 'ALL'
  | 'TODAY'
  | 'LAST_7_DAYS'
  | 'LAST_30_DAYS'
  | 'THIS_MONTH'
  | 'CUSTOM';

export interface AttendanceDateRange {
  fromDate: string; // YYYY-MM-DD or ''
  toDate: string; // YYYY-MM-DD or ''
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Formats a Date into YYYY-MM-DD in Asia/Vientiane timezone.
 */
export function formatVientianeIsoDate(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Vientiane',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(date);
}

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const yy = utc.getUTCFullYear();
  const mm = String(utc.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(utc.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

/**
 * Resolves start/end ISO date strings for quick attendance date range presets.
 */
export function computeAttendanceDatePreset(
  preset: Exclude<AttendanceDatePreset, 'CUSTOM'>,
  now: Date = new Date()
): AttendanceDateRange {
  if (preset === 'ALL') {
    return { fromDate: '', toDate: '' };
  }
  const today = formatVientianeIsoDate(now);
  if (preset === 'TODAY') {
    return { fromDate: today, toDate: today };
  }
  if (preset === 'LAST_7_DAYS') {
    return { fromDate: shiftIsoDate(today, -6), toDate: today };
  }
  if (preset === 'LAST_30_DAYS') {
    return { fromDate: shiftIsoDate(today, -29), toDate: today };
  }
  // THIS_MONTH
  const monthStart = `${today.slice(0, 7)}-01`;
  return { fromDate: monthStart, toDate: today };
}

/**
 * Extracts normalized YYYY-MM-DD date from an AttendanceEventRecord.
 */
export function resolveAttendanceRecordDate(event: Pick<AttendanceEventRecord, 'workDate' | 'eventTimestamp'>): string {
  const wd = (event.workDate || '').trim();
  if (ISO_DATE_RE.test(wd)) return wd;
  const ts = (event.eventTimestamp || '').trim().slice(0, 10);
  if (ISO_DATE_RE.test(ts)) return ts;
  return '';
}

export function isInvalidDateRange(range: AttendanceDateRange): boolean {
  return Boolean(
    range.fromDate &&
      range.toDate &&
      ISO_DATE_RE.test(range.fromDate) &&
      ISO_DATE_RE.test(range.toDate) &&
      range.fromDate > range.toDate
  );
}

/**
 * Filters attendance events by an inclusive [fromDate, toDate] range (YYYY-MM-DD)
 * and sorts most recent first.
 */
export function filterAttendanceEventsByDateRange<
  T extends Pick<AttendanceEventRecord, 'workDate' | 'eventTimestamp'>
>(events: ReadonlyArray<T>, range: AttendanceDateRange): T[] {
  const from = ISO_DATE_RE.test(range.fromDate.trim()) ? range.fromDate.trim() : '';
  const to = ISO_DATE_RE.test(range.toDate.trim()) ? range.toDate.trim() : '';

  if (from && to && from > to) {
    return [];
  }

  return events
    .filter((ev) => {
      if (!from && !to) return true;
      const evDate = resolveAttendanceRecordDate(ev);
      if (!evDate) return false;
      if (from && evDate < from) return false;
      if (to && evDate > to) return false;
      return true;
    })
    .sort((a, b) => {
      const tsA = a.eventTimestamp || a.workDate || '';
      const tsB = b.eventTimestamp || b.workDate || '';
      return tsB.localeCompare(tsA);
    });
}
