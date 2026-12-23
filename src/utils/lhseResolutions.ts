import type {
  LhseMeetingResolutionRecord,
  LhseResolutionPriority,
  LhseResolutionStatus
} from '../types/enterprise';

export type ResolutionDeadlineState =
  | 'OVERDUE'
  | 'DUE_SOON'
  | 'ON_TRACK'
  | 'COMPLETED_ON_TIME'
  | 'COMPLETED_LATE'
  | 'DEFERRED';

export type ResolutionDeadlineFilter =
  | 'ALL'
  | 'OVERDUE'
  | 'DUE_SOON'
  | 'ACTIVE'
  | 'COMPLETED'
  | 'URGENT'
  | 'MINE';

export type ResolutionSortKey = 'DEADLINE_ASC' | 'OVERDUE_FIRST' | 'PRIORITY_DESC' | 'NEWEST';

export interface ResolutionDeadlineInfo {
  state: ResolutionDeadlineState;
  daysDelta: number; // negative => overdue by |daysDelta|, 0 => due today, positive => days remaining
  isOverdue: boolean;
  isDueSoon: boolean;
  labelLo: string;
  labelEn: string;
}

export interface ResolutionSummaryMetrics {
  total: number;
  active: number;
  open: number;
  inProgress: number;
  deferred: number;
  implemented: number;
  overdue: number;
  dueSoon: number;
  completedOnTime: number;
  onTimeRatePct: number;
  implementationRatePct: number;
  urgentOpen: number;
}

export interface ResolutionOwnerGroup {
  ownerKey: string;
  ownerName: string;
  employeeId?: string;
  departmentId: string;
  total: number;
  active: number;
  overdue: number;
  dueSoon: number;
  implemented: number;
  nearestDeadline?: string;
  items: LhseMeetingResolutionRecord[];
}

const PRIORITY_RANK: Record<LhseResolutionPriority, number> = {
  URGENT: 3,
  HIGH: 2,
  NORMAL: 1
};

/**
 * Returns YYYY-MM-DD in Asia/Vientiane (UTC+7) timezone.
 */
export function getVientianeTodayIso(now: Date = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Vientiane',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).formatToParts(now);
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // Fallback below
  }
  return now.toISOString().slice(0, 10);
}

/**
 * Parses YYYY-MM-DD into UTC midnight epoch ms for deterministic calendar day math.
 */
export function parseIsoDateToUtcMs(isoDate: string): number | null {
  const clean = (isoDate || '').trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return null;
  const [y, m, d] = clean.split('-').map(Number);
  if (!y || !m || !d) return null;
  return Date.UTC(y, m - 1, d);
}

/**
 * Computes whole-day difference (target - reference) using ISO calendar dates.
 */
export function diffCalendarDays(targetIso: string, referenceIso: string): number {
  const tMs = parseIsoDateToUtcMs(targetIso);
  const rMs = parseIsoDateToUtcMs(referenceIso);
  if (tMs === null || rMs === null) return 0;
  return Math.round((tMs - rMs) / 86_400_000);
}

/**
 * Adds a given number of calendar days to an ISO date string (YYYY-MM-DD).
 */
export function addCalendarDaysIso(baseIso: string, days: number): string {
  const baseMs = parseIsoDateToUtcMs(baseIso) ?? Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate());
  const next = new Date(baseMs + days * 86_400_000);
  return next.toISOString().slice(0, 10);
}

/**
 * Returns the last calendar day of the month for the given ISO date string.
 */
export function endOfMonthIso(baseIso: string): string {
  const clean = (baseIso || '').trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return baseIso;
  const [y, m] = clean.split('-').map(Number);
  const lastDay = new Date(Date.UTC(y, m, 0));
  return lastDay.toISOString().slice(0, 10);
}

/**
 * Classifies an LHSE meeting resolution's deadline health relative to todayIso.
 */
export function classifyResolutionDeadline(
  res: Pick<LhseMeetingResolutionRecord, 'status' | 'targetDeadline' | 'completedDate'>,
  todayIso: string = getVientianeTodayIso(),
  dueSoonThresholdDays = 7
): ResolutionDeadlineInfo {
  if (res.status === 'IMPLEMENTED') {
    const doneDate = (res.completedDate || todayIso).slice(0, 10);
    const delta = diffCalendarDays(res.targetDeadline, doneDate);
    if (delta >= 0) {
      return {
        state: 'COMPLETED_ON_TIME',
        daysDelta: delta,
        isOverdue: false,
        isDueSoon: false,
        labelLo: 'ສຳເລັດຕາມກຳນົດ',
        labelEn: 'Completed on time'
      };
    }
    const lateDays = Math.abs(delta);
    return {
      state: 'COMPLETED_LATE',
      daysDelta: delta,
      isOverdue: false,
      isDueSoon: false,
      labelLo: `ສຳເລັດຊ້າ ${lateDays} ມື້`,
      labelEn: `Completed ${lateDays}d late`
    };
  }

  if (res.status === 'DEFERRED') {
    const delta = diffCalendarDays(res.targetDeadline, todayIso);
    return {
      state: 'DEFERRED',
      daysDelta: delta,
      isOverdue: false,
      isDueSoon: false,
      labelLo: 'ເລື່ອນພິຈາລະນາ',
      labelEn: 'Deferred'
    };
  }

  const delta = diffCalendarDays(res.targetDeadline, todayIso);
  if (delta < 0) {
    const overdueDays = Math.abs(delta);
    return {
      state: 'OVERDUE',
      daysDelta: delta,
      isOverdue: true,
      isDueSoon: false,
      labelLo: `ກາຍກຳນົດ ${overdueDays} ມື້`,
      labelEn: `Overdue by ${overdueDays}d`
    };
  }

  if (delta === 0) {
    return {
      state: 'DUE_SOON',
      daysDelta: 0,
      isOverdue: false,
      isDueSoon: true,
      labelLo: 'ຄົບກຳນົດມື້ນີ້',
      labelEn: 'Due today'
    };
  }

  if (delta <= dueSoonThresholdDays) {
    return {
      state: 'DUE_SOON',
      daysDelta: delta,
      isOverdue: false,
      isDueSoon: true,
      labelLo: `ເຫຼືອອີກ ${delta} ມື້`,
      labelEn: `Due in ${delta}d`
    };
  }

  return {
    state: 'ON_TRACK',
    daysDelta: delta,
    isOverdue: false,
    isDueSoon: false,
    labelLo: `ເຫຼືອອີກ ${delta} ມື້`,
    labelEn: `${delta}d remaining`
  };
}

/**
 * Computes aggregate metrics for the dedicated LHSE Resolution Tracker sub-view.
 */
export function computeResolutionSummary(
  resolutions: LhseMeetingResolutionRecord[],
  todayIso: string = getVientianeTodayIso()
): ResolutionSummaryMetrics {
  let open = 0;
  let inProgress = 0;
  let deferred = 0;
  let implemented = 0;
  let overdue = 0;
  let dueSoon = 0;
  let completedOnTime = 0;
  let urgentOpen = 0;

  for (const r of resolutions) {
    if (r.status === 'OPEN') open += 1;
    else if (r.status === 'IN_PROGRESS') inProgress += 1;
    else if (r.status === 'DEFERRED') deferred += 1;
    else if (r.status === 'IMPLEMENTED') implemented += 1;

    const info = classifyResolutionDeadline(r, todayIso);
    if (info.isOverdue) overdue += 1;
    if (info.isDueSoon) dueSoon += 1;
    if (info.state === 'COMPLETED_ON_TIME') completedOnTime += 1;
    if ((r.status === 'OPEN' || r.status === 'IN_PROGRESS') && r.priority === 'URGENT') {
      urgentOpen += 1;
    }
  }

  const total = resolutions.length;
  const active = open + inProgress;

  return {
    total,
    active,
    open,
    inProgress,
    deferred,
    implemented,
    overdue,
    dueSoon,
    completedOnTime,
    onTimeRatePct: implemented > 0 ? Math.round((completedOnTime / implemented) * 100) : 0,
    implementationRatePct: total > 0 ? Math.round((implemented / total) * 100) : 0,
    urgentOpen
  };
}

/**
 * Filters and sorts resolutions for the tracker table and owner board.
 */
export function filterAndSortResolutions(
  resolutions: LhseMeetingResolutionRecord[],
  options: {
    search?: string;
    sessionId?: string;
    status?: 'ALL' | LhseResolutionStatus | ReadonlyArray<LhseResolutionStatus>;
    priority?: 'ALL' | LhseResolutionPriority;
    deadlineFilter?: ResolutionDeadlineFilter;
    ownerFilter?: string;
    sortKey?: ResolutionSortKey;
    currentUserUid?: string;
    currentEmployeeId?: string;
    currentDisplayName?: string;
    todayIso?: string;
  }
): LhseMeetingResolutionRecord[] {
  const {
    search = '',
    sessionId = 'ALL',
    status = 'ALL',
    priority = 'ALL',
    deadlineFilter = 'ALL',
    ownerFilter = 'ALL',
    sortKey = 'DEADLINE_ASC',
    currentUserUid,
    currentEmployeeId,
    currentDisplayName,
    todayIso = getVientianeTodayIso()
  } = options;

  const q = search.trim().toLowerCase();
  const normDisplay = (currentDisplayName || '').trim().toLowerCase();

  const filtered = resolutions.filter((r) => {
    if (sessionId !== 'ALL' && r.meetingId !== sessionId) return false;
    if (Array.isArray(status)) {
      if (status.length > 0 && !status.includes(r.status)) return false;
    } else if (status !== 'ALL' && r.status !== status) {
      return false;
    }
    if (priority !== 'ALL' && r.priority !== priority) return false;
    if (ownerFilter !== 'ALL') {
      const key = r.responsibleEmployeeId || r.responsiblePersonName;
      if (key !== ownerFilter) return false;
    }

    if (deadlineFilter !== 'ALL') {
      const info = classifyResolutionDeadline(r, todayIso);
      if (deadlineFilter === 'OVERDUE' && !info.isOverdue) return false;
      if (deadlineFilter === 'DUE_SOON' && !info.isDueSoon) return false;
      if (deadlineFilter === 'ACTIVE' && !['OPEN', 'IN_PROGRESS'].includes(r.status)) return false;
      if (deadlineFilter === 'COMPLETED' && r.status !== 'IMPLEMENTED') return false;
      if (
        deadlineFilter === 'URGENT' &&
        !(r.priority === 'URGENT' && ['OPEN', 'IN_PROGRESS'].includes(r.status))
      ) {
        return false;
      }
      if (deadlineFilter === 'MINE') {
        const matchesEmp = Boolean(currentEmployeeId && r.responsibleEmployeeId === currentEmployeeId);
        const matchesUid = Boolean(currentUserUid && r.createdBy === currentUserUid && !r.responsibleEmployeeId);
        const matchesName = Boolean(normDisplay && r.responsiblePersonName.trim().toLowerCase() === normDisplay);
        if (!matchesEmp && !matchesUid && !matchesName) return false;
      }
    }

    if (!q) return true;
    return (
      r.resolutionCode.toLowerCase().includes(q) ||
      r.resolutionNumber.toLowerCase().includes(q) ||
      r.subject.toLowerCase().includes(q) ||
      r.decisionText.toLowerCase().includes(q) ||
      r.meetingTitle.toLowerCase().includes(q) ||
      r.responsiblePersonName.toLowerCase().includes(q) ||
      (r.progressNotes || '').toLowerCase().includes(q)
    );
  });

  return [...filtered].sort((a, b) => {
    if (sortKey === 'NEWEST') {
      return (b.createdAt || '').localeCompare(a.createdAt || '');
    }
    if (sortKey === 'PRIORITY_DESC') {
      const pDiff = PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority];
      if (pDiff !== 0) return pDiff;
      return (a.targetDeadline || '').localeCompare(b.targetDeadline || '');
    }
    if (sortKey === 'OVERDUE_FIRST') {
      const aDone = a.status === 'IMPLEMENTED' ? 1 : 0;
      const bDone = b.status === 'IMPLEMENTED' ? 1 : 0;
      if (aDone !== bDone) return aDone - bDone;
      const aDelta = diffCalendarDays(a.targetDeadline, todayIso);
      const bDelta = diffCalendarDays(b.targetDeadline, todayIso);
      if (aDelta !== bDelta) return aDelta - bDelta;
      return PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority];
    }
    // DEADLINE_ASC (default): active items sorted by nearest deadline first, completed after
    const aDone = a.status === 'IMPLEMENTED' ? 1 : 0;
    const bDone = b.status === 'IMPLEMENTED' ? 1 : 0;
    if (aDone !== bDone) return aDone - bDone;
    return (a.targetDeadline || '').localeCompare(b.targetDeadline || '');
  });
}

/**
 * Groups resolutions by assigned responsible officer to provide workload & deadline accountability.
 */
export function groupResolutionsByOwner(
  resolutions: LhseMeetingResolutionRecord[],
  todayIso: string = getVientianeTodayIso()
): ResolutionOwnerGroup[] {
  const map = new Map<string, ResolutionOwnerGroup>();

  for (const r of resolutions) {
    const ownerKey = r.responsibleEmployeeId || r.responsiblePersonName.trim();
    const existing = map.get(ownerKey);
    const info = classifyResolutionDeadline(r, todayIso);
    const isActive = r.status === 'OPEN' || r.status === 'IN_PROGRESS';

    if (!existing) {
      map.set(ownerKey, {
        ownerKey,
        ownerName: r.responsiblePersonName,
        employeeId: r.responsibleEmployeeId,
        departmentId: r.departmentId,
        total: 1,
        active: isActive ? 1 : 0,
        overdue: info.isOverdue ? 1 : 0,
        dueSoon: info.isDueSoon ? 1 : 0,
        implemented: r.status === 'IMPLEMENTED' ? 1 : 0,
        nearestDeadline: isActive ? r.targetDeadline : undefined,
        items: [r]
      });
    } else {
      existing.total += 1;
      if (isActive) {
        existing.active += 1;
        if (!existing.nearestDeadline || r.targetDeadline < existing.nearestDeadline) {
          existing.nearestDeadline = r.targetDeadline;
        }
      }
      if (info.isOverdue) existing.overdue += 1;
      if (info.isDueSoon) existing.dueSoon += 1;
      if (r.status === 'IMPLEMENTED') existing.implemented += 1;
      existing.items.push(r);
    }
  }

  return Array.from(map.values()).sort((a, b) => {
    if (b.overdue !== a.overdue) return b.overdue - a.overdue;
    if (b.active !== a.active) return b.active - a.active;
    return a.ownerName.localeCompare(b.ownerName);
  });
}
