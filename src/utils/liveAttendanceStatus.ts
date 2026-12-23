import type {
  AttendanceEventRecord,
  AttendanceStatusType,
  EmployeeRecord,
  LanguageCode
} from '../types/enterprise';

export type EmployeeLivePresenceState =
  | 'ON_DUTY'
  | 'ON_DUTY_LATE'
  | 'ON_DUTY_PROVISIONAL'
  | 'CHECKED_OUT'
  | 'NOT_CHECKED_IN';

export type AttendanceEventLiveState =
  | 'LIVE_ON_DUTY'
  | 'LIVE_LATE'
  | 'LIVE_PROVISIONAL'
  | 'SHIFT_COMPLETED'
  | 'HISTORICAL';

export interface EmployeeLiveAttendanceStatus {
  employeeId: string;
  state: EmployeeLivePresenceState;
  isLiveActive: boolean;
  isJustCheckedIn: boolean;
  todayWorkDate: string;
  latestEvent?: AttendanceEventRecord;
  checkInEvent?: AttendanceEventRecord;
  checkOutEvent?: AttendanceEventRecord;
  elapsedMinutes: number | null;
}

export interface AttendanceEventLiveClassification {
  liveState: AttendanceEventLiveState;
  shouldPulse: boolean;
  isToday: boolean;
  isJustRecorded: boolean;
  elapsedMinutes: number | null;
  tone: 'emerald' | 'amber' | 'sky' | 'rose' | 'slate';
}

export interface LiveRosterEntry {
  employeeId: string;
  employeeCode: string;
  displayName: string;
  departmentId: string;
  status: EmployeeLiveAttendanceStatus;
}

export interface LiveAttendanceRosterSummary {
  todayWorkDate: string;
  activeOnDutyCount: number;
  onTimeActiveCount: number;
  lateActiveCount: number;
  provisionalActiveCount: number;
  checkedOutCount: number;
  notCheckedInCount: number;
  totalScopedEmployees: number;
  lastEventIso: string | null;
  activeCheckIns: LiveRosterEntry[];
  recentTodayEvents: LiveRosterEntry[];
}

/** 15 minutes window for highlighting freshly recorded live check-ins */
export const RECENT_CHECK_IN_WINDOW_MS = 15 * 60 * 1000;

export function getVientianeWorkDateForMs(nowMs: number): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Vientiane',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(new Date(nowMs));
  } catch {
    return new Date(nowMs).toISOString().slice(0, 10);
  }
}

export function formatVientianeClockShort(isoTimestamp?: string): string {
  if (!isoTimestamp) return '—';
  const d = new Date(isoTimestamp);
  if (Number.isNaN(d.getTime())) return '—';
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Vientiane',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    }).format(d);
  } catch {
    return d.toISOString().slice(11, 16);
  }
}

export function formatLiveElapsedDuration(
  elapsedMinutes: number | null,
  lang: LanguageCode
): string {
  if (elapsedMinutes === null || !Number.isFinite(elapsedMinutes) || elapsedMinutes < 0) {
    return '';
  }
  const mins = Math.floor(elapsedMinutes);
  if (mins < 1) {
    return lang === 'lo' ? 'ຫາກໍລົງເວລາ' : 'Just now';
  }
  if (mins < 60) {
    return lang === 'lo' ? `${mins} ນາທີ` : `${mins}m`;
  }
  const hours = Math.floor(mins / 60);
  const rem = mins % 60;
  if (lang === 'lo') {
    return rem > 0 ? `${hours} ຊມ ${rem} ນທ` : `${hours} ຊມ`;
  }
  return rem > 0 ? `${hours}h ${rem}m` : `${hours}h`;
}

function parseTimestampMs(iso?: string): number {
  if (!iso) return 0;
  const parsed = Date.parse(iso);
  return Number.isNaN(parsed) ? 0 : parsed;
}

function isProvisionalCheckIn(ev: AttendanceEventRecord): boolean {
  return Boolean(ev.isProvisional) || ev.attendanceStatus === 'PENDING_REVIEW';
}

function isLateCheckIn(ev: AttendanceEventRecord): boolean {
  return ev.attendanceStatus === 'LATE';
}

export function resolveEmployeeLiveAttendanceStatus(
  employeeId: string,
  attendanceEvents: AttendanceEventRecord[],
  nowMs: number = Date.now()
): EmployeeLiveAttendanceStatus {
  const todayWorkDate = getVientianeWorkDateForMs(nowMs);
  const todayEvents = attendanceEvents
    .filter((ev) => ev.employeeId === employeeId && ev.workDate === todayWorkDate)
    .sort((a, b) => parseTimestampMs(a.eventTimestamp) - parseTimestampMs(b.eventTimestamp));

  if (todayEvents.length === 0) {
    return {
      employeeId,
      state: 'NOT_CHECKED_IN',
      isLiveActive: false,
      isJustCheckedIn: false,
      todayWorkDate,
      elapsedMinutes: null
    };
  }

  const latestEvent = todayEvents[todayEvents.length - 1];
  const checkInEvents = todayEvents.filter((e) => e.eventType === 'CHECK_IN');
  const checkOutEvents = todayEvents.filter((e) => e.eventType === 'CHECK_OUT');
  const checkInEvent = checkInEvents[checkInEvents.length - 1];
  const checkOutEvent = checkOutEvents[checkOutEvents.length - 1];

  if (latestEvent.eventType === 'CHECK_OUT') {
    const startMs = checkInEvent ? parseTimestampMs(checkInEvent.eventTimestamp) : 0;
    const endMs = parseTimestampMs(latestEvent.eventTimestamp);
    const elapsedMinutes =
      startMs > 0 && endMs >= startMs ? Math.floor((endMs - startMs) / 60000) : null;

    return {
      employeeId,
      state: 'CHECKED_OUT',
      isLiveActive: false,
      isJustCheckedIn: false,
      todayWorkDate,
      latestEvent,
      checkInEvent,
      checkOutEvent: latestEvent,
      elapsedMinutes
    };
  }

  // Latest event today is CHECK_IN => employee is actively checked in / on duty right now
  const checkInMs = parseTimestampMs(latestEvent.eventTimestamp);
  const diffMs = checkInMs > 0 ? Math.max(0, nowMs - checkInMs) : 0;
  const elapsedMinutes = checkInMs > 0 ? Math.floor(diffMs / 60000) : null;
  const isJustCheckedIn = checkInMs > 0 && nowMs >= checkInMs && diffMs <= RECENT_CHECK_IN_WINDOW_MS;

  const state: EmployeeLivePresenceState = isProvisionalCheckIn(latestEvent)
    ? 'ON_DUTY_PROVISIONAL'
    : isLateCheckIn(latestEvent)
      ? 'ON_DUTY_LATE'
      : 'ON_DUTY';

  return {
    employeeId,
    state,
    isLiveActive: true,
    isJustCheckedIn,
    todayWorkDate,
    latestEvent,
    checkInEvent: latestEvent,
    checkOutEvent,
    elapsedMinutes
  };
}

export function classifyAttendanceEventLiveState(
  event: AttendanceEventRecord,
  allEvents: AttendanceEventRecord[],
  nowMs: number = Date.now()
): AttendanceEventLiveClassification {
  const todayWorkDate = getVientianeWorkDateForMs(nowMs);
  const isToday = event.workDate === todayWorkDate;
  const evMs = parseTimestampMs(event.eventTimestamp);
  const diffMs = evMs > 0 && nowMs >= evMs ? nowMs - evMs : null;
  const isJustRecorded =
    isToday && diffMs !== null && diffMs <= RECENT_CHECK_IN_WINDOW_MS;
  const elapsedMinutes = isToday && diffMs !== null ? Math.floor(diffMs / 60000) : null;

  const statusTone = resolveAttendanceStatusTone(event.attendanceStatus);

  if (!isToday) {
    return {
      liveState: 'HISTORICAL',
      shouldPulse: false,
      isToday: false,
      isJustRecorded: false,
      elapsedMinutes: null,
      tone: statusTone
    };
  }

  if (event.eventType === 'CHECK_OUT') {
    return {
      liveState: 'SHIFT_COMPLETED',
      shouldPulse: false,
      isToday: true,
      isJustRecorded,
      elapsedMinutes,
      tone: 'sky'
    };
  }

  // Check if a newer CHECK_OUT or newer CHECK_IN exists for this same employee today
  const empToday = allEvents.filter(
    (other) => other.employeeId === event.employeeId && other.workDate === todayWorkDate
  );
  const hasLaterCheckOut = empToday.some(
    (other) =>
      other.eventType === 'CHECK_OUT' && parseTimestampMs(other.eventTimestamp) >= evMs
  );
  const hasNewerCheckIn = empToday.some(
    (other) =>
      other.id !== event.id &&
      other.eventType === 'CHECK_IN' &&
      parseTimestampMs(other.eventTimestamp) > evMs
  );

  if (hasLaterCheckOut || hasNewerCheckIn) {
    return {
      liveState: 'SHIFT_COMPLETED',
      shouldPulse: false,
      isToday: true,
      isJustRecorded: false,
      elapsedMinutes,
      tone: statusTone
    };
  }

  if (isProvisionalCheckIn(event)) {
    return {
      liveState: 'LIVE_PROVISIONAL',
      shouldPulse: true,
      isToday: true,
      isJustRecorded,
      elapsedMinutes,
      tone: 'amber'
    };
  }

  if (isLateCheckIn(event)) {
    return {
      liveState: 'LIVE_LATE',
      shouldPulse: true,
      isToday: true,
      isJustRecorded,
      elapsedMinutes,
      tone: 'amber'
    };
  }

  return {
    liveState: 'LIVE_ON_DUTY',
    shouldPulse: true,
    isToday: true,
    isJustRecorded,
    elapsedMinutes,
    tone: 'emerald'
  };
}

function resolveAttendanceStatusTone(
  status: AttendanceStatusType
): 'emerald' | 'amber' | 'sky' | 'rose' | 'slate' {
  switch (status) {
    case 'PRESENT':
    case 'ON_LEAVE':
    case 'BUSINESS_TRIP':
      return 'emerald';
    case 'LATE':
    case 'PENDING_REVIEW':
    case 'MISSING_CHECKOUT':
      return 'amber';
    case 'ABSENT':
      return 'rose';
    default:
      return 'slate';
  }
}

export function buildLiveAttendanceRosterSummary(
  employees: EmployeeRecord[],
  attendanceEvents: AttendanceEventRecord[],
  nowMs: number = Date.now(),
  lang: LanguageCode = 'en'
): LiveAttendanceRosterSummary {
  const todayWorkDate = getVientianeWorkDateForMs(nowMs);
  const employeeById = new Map<string, EmployeeRecord>();
  for (const emp of employees) {
    employeeById.set(emp.id, emp);
  }

  // Group today's events by employeeId once (O(N))
  const todayByEmp = new Map<string, AttendanceEventRecord[]>();
  let lastEventIso: string | null = null;
  let lastEventMs = 0;

  for (const ev of attendanceEvents) {
    if (ev.workDate !== todayWorkDate) continue;
    const list = todayByEmp.get(ev.employeeId) || [];
    list.push(ev);
    todayByEmp.set(ev.employeeId, list);
    const ms = parseTimestampMs(ev.eventTimestamp);
    if (ms > lastEventMs) {
      lastEventMs = ms;
      lastEventIso = ev.eventTimestamp;
    }
  }

  // Include both scoped employees and any employeeIds present in today's events
  const trackedIds = new Set<string>(employees.map((e) => e.id));
  for (const empId of todayByEmp.keys()) {
    trackedIds.add(empId);
  }

  let activeOnDutyCount = 0;
  let onTimeActiveCount = 0;
  let lateActiveCount = 0;
  let provisionalActiveCount = 0;
  let checkedOutCount = 0;
  let notCheckedInCount = 0;

  const activeCheckIns: LiveRosterEntry[] = [];
  const recentTodayEvents: LiveRosterEntry[] = [];

  for (const empId of trackedIds) {
    const emp = employeeById.get(empId);
    const empEvents = todayByEmp.get(empId) || [];
    const status = resolveEmployeeLiveAttendanceStatus(empId, empEvents, nowMs);

    if (status.state === 'NOT_CHECKED_IN') {
      if (emp) notCheckedInCount += 1;
      continue;
    }

    const entry: LiveRosterEntry = {
      employeeId: empId,
      employeeCode: emp?.employeeCode || empId,
      displayName:
        (lang === 'lo' ? emp?.fullNameLo : emp?.fullNameEn || emp?.fullNameLo) || empId,
      departmentId: emp?.departmentId || status.latestEvent?.departmentId || '',
      status
    };

    recentTodayEvents.push(entry);

    if (status.isLiveActive) {
      activeOnDutyCount += 1;
      if (status.state === 'ON_DUTY_LATE') {
        lateActiveCount += 1;
      } else if (status.state === 'ON_DUTY_PROVISIONAL') {
        provisionalActiveCount += 1;
      } else {
        onTimeActiveCount += 1;
      }
      activeCheckIns.push(entry);
    } else if (status.state === 'CHECKED_OUT') {
      checkedOutCount += 1;
    }
  }

  const sortNewestFirst = (a: LiveRosterEntry, b: LiveRosterEntry) =>
    parseTimestampMs(b.status.latestEvent?.eventTimestamp) -
    parseTimestampMs(a.status.latestEvent?.eventTimestamp);

  activeCheckIns.sort(sortNewestFirst);
  recentTodayEvents.sort(sortNewestFirst);

  return {
    todayWorkDate,
    activeOnDutyCount,
    onTimeActiveCount,
    lateActiveCount,
    provisionalActiveCount,
    checkedOutCount,
    notCheckedInCount,
    totalScopedEmployees: employees.length,
    lastEventIso,
    activeCheckIns,
    recentTodayEvents
  };
}
