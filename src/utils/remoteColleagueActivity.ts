import type {
  AttendanceEventRecord,
  BenefitRequestRecord,
  BusinessTripRecord,
  ContractRecord,
  DocumentRecord,
  EmployeeRecord,
  KpiEvaluationRecord,
  LanguageCode,
  LeaveRequestRecord,
  OrganizationalUnit,
  OvertimeRequestRecord,
  PurchaseRequestRecord,
  TrainingEnrollmentRecord,
  VehicleBookingRecord
} from '../types/enterprise';
import { matchesDepartmentScope } from './departmentScope';
import type { SmartNoticeItem } from './smartNotice';

export type ActivityDomainGroup = 'ATTENDANCE' | 'WORKFLOW' | 'OPERATIONS';
export type ActivityCategoryFilter = 'ALL' | ActivityDomainGroup;

export interface RemoteActivityEvent {
  id: string;
  actorId: string;
  actorLabel: string;
  departmentId: string;
  departmentCode: string;
  category: string;
  group: ActivityDomainGroup;
  summary: string;
  timestampIso: string;
  timestampMs: number;
  isRemote: boolean;
}

export interface HourlyActivityBucket {
  hourIndex: number;
  hourLabel: string;
  total: number;
  attendance: number;
  workflow: number;
  operations: number;
  windowStartMs: number;
  windowEndMs: number;
}

export interface ActivityCategorySummary {
  category: string;
  group: ActivityDomainGroup;
  count: number;
  sharePct: number;
}

export interface RemoteColleagueActivitySummary {
  windowStartIso: string;
  windowEndIso: string;
  totalEvents24h: number;
  eventsLastHour: number;
  avgEventsPerHour: number;
  activeHoursCount: number;
  peakHourLabel: string;
  peakHourCount: number;
  activeColleaguesCount: number;
  activeDepartmentsCount: number;
  hourlyBuckets: HourlyActivityBucket[];
  categoryBreakdown: ActivityCategorySummary[];
  recentEvents: RemoteActivityEvent[];
}

export interface BuildRemoteColleagueActivityInput {
  currentUserUid: string;
  selectedDepartment: string;
  lang: LanguageCode;
  units: ReadonlyArray<OrganizationalUnit>;
  employees: ReadonlyArray<EmployeeRecord>;
  attendanceEvents: ReadonlyArray<AttendanceEventRecord>;
  leaveRequests: ReadonlyArray<LeaveRequestRecord>;
  overtimeRequests: ReadonlyArray<OvertimeRequestRecord>;
  documents: ReadonlyArray<DocumentRecord>;
  purchaseRequests: ReadonlyArray<PurchaseRequestRecord>;
  contracts: ReadonlyArray<ContractRecord>;
  businessTrips?: ReadonlyArray<BusinessTripRecord>;
  trainingEnrollments?: ReadonlyArray<TrainingEnrollmentRecord>;
  benefitRequests?: ReadonlyArray<BenefitRequestRecord>;
  kpiEvaluations?: ReadonlyArray<KpiEvaluationRecord>;
  vehicleBookings?: ReadonlyArray<VehicleBookingRecord>;
  smartNoticeFeed?: ReadonlyArray<SmartNoticeItem>;
  includeCurrentUser?: boolean;
  categoryFilter?: ActivityCategoryFilter;
  nowMs?: number;
}

const HOUR_MS = 60 * 60 * 1000;
const WINDOW_HOURS = 24;
const VIENTIANE_OFFSET_MS = 7 * HOUR_MS;

function formatVientianeHourLabel(utcMs: number): string {
  const localMs = utcMs + VIENTIANE_OFFSET_MS;
  const hour = new Date(localMs).getUTCHours();
  return `${String(hour).padStart(2, '0')}:00`;
}

function classifyCategoryGroup(category: string): ActivityDomainGroup {
  const upper = (category || '').toUpperCase();
  if (upper === 'ATTENDANCE') return 'ATTENDANCE';
  if (['LEAVE', 'OVERTIME', 'KPI', 'TRAINING', 'BENEFITS', 'TRAVEL', 'HRM'].includes(upper)) {
    return 'WORKFLOW';
  }
  return 'OPERATIONS';
}

function parseTimestampMs(primary?: string, fallback?: string): { ms: number; iso: string } | null {
  const candidate = primary || fallback;
  if (!candidate) return null;
  const ms = Date.parse(candidate);
  if (!Number.isFinite(ms)) return null;
  return { ms, iso: new Date(ms).toISOString() };
}

export function buildRemoteColleagueActivitySummary(
  input: BuildRemoteColleagueActivityInput
): RemoteColleagueActivitySummary {
  const {
    currentUserUid,
    selectedDepartment,
    lang,
    units,
    employees,
    attendanceEvents,
    leaveRequests,
    overtimeRequests,
    documents,
    purchaseRequests,
    contracts,
    businessTrips = [],
    trainingEnrollments = [],
    benefitRequests = [],
    kpiEvaluations = [],
    vehicleBookings = [],
    smartNoticeFeed = [],
    includeCurrentUser = false,
    categoryFilter = 'ALL',
    nowMs = Date.now()
  } = input;

  const isLo = lang === 'lo';

  // Align 24 hourly buckets to the current hour boundary so bars stay crisp and deterministic
  const currentHourStartMs = Math.floor(nowMs / HOUR_MS) * HOUR_MS;
  const windowStartMs = currentHourStartMs - (WINDOW_HOURS - 1) * HOUR_MS;
  const windowEndMs = nowMs;
  const lastHourStartMs = nowMs - HOUR_MS;

  const unitCodeByDept = new Map<string, string>();
  for (const u of units) {
    unitCodeByDept.set(u.departmentId, u.code || u.departmentId);
  }

  const employeeByUid = new Map<string, EmployeeRecord>();
  const employeeById = new Map<string, EmployeeRecord>();
  for (const emp of employees) {
    employeeById.set(emp.id, emp);
    if (emp.linkedUserId) {
      employeeByUid.set(emp.linkedUserId, emp);
    }
  }

  const resolveActorLabel = (uid?: string, employeeId?: string): { actorId: string; label: string } => {
    const emp = (employeeId ? employeeById.get(employeeId) : undefined) || (uid ? employeeByUid.get(uid) : undefined);
    const actorId = (uid || employeeId || 'remote-colleague').trim();
    if (emp) {
      const name = isLo ? emp.fullNameLo : emp.fullNameEn || emp.fullNameLo;
      return { actorId, label: `${name} (${emp.employeeCode})` };
    }
    if (uid && uid.length > 0) {
      return {
        actorId,
        label: isLo ? `ຜູ້ໃຊ້ ${uid.slice(0, 6)}` : `User ${uid.slice(0, 6)}`
      };
    }
    return {
      actorId,
      label: isLo ? 'ເພື່ອນຮ່ວມງານ LHSE' : 'LHSE Colleague'
    };
  };

  const events: RemoteActivityEvent[] = [];
  const seenKeys = new Set<string>();

  const pushRecord = (params: {
    key: string;
    actorUid?: string;
    employeeId?: string;
    departmentId?: string;
    category: string;
    summary: string;
    primaryTs?: string;
    fallbackTs?: string;
    forceRemote?: boolean;
  }) => {
    const parsedTs = parseTimestampMs(params.primaryTs, params.fallbackTs);
    if (!parsedTs) return;
    if (parsedTs.ms < windowStartMs || parsedTs.ms > windowEndMs + 60_000) return;

    const deptId = params.departmentId || 'LHSE';
    if (
      selectedDepartment !== 'ALL' &&
      deptId !== 'LHSE' &&
      !matchesDepartmentScope(deptId, selectedDepartment)
    ) {
      return;
    }

    const isRemote =
      params.forceRemote === true
        ? true
        : Boolean(params.actorUid ? params.actorUid !== currentUserUid : true);

    if (!includeCurrentUser && !isRemote) return;

    const group = classifyCategoryGroup(params.category);
    if (categoryFilter !== 'ALL' && group !== categoryFilter) return;

    if (seenKeys.has(params.key)) return;
    seenKeys.add(params.key);

    const { actorId, label } = resolveActorLabel(params.actorUid, params.employeeId);
    events.push({
      id: params.key,
      actorId,
      actorLabel: label,
      departmentId: deptId,
      departmentCode: unitCodeByDept.get(deptId) || deptId,
      category: params.category,
      group,
      summary: params.summary,
      timestampIso: parsedTs.iso,
      timestampMs: parsedTs.ms,
      isRemote
    });
  };

  for (const a of attendanceEvents) {
    pushRecord({
      key: `att:${a.id}`,
      actorUid: a.createdBy,
      employeeId: a.employeeId,
      departmentId: a.departmentId,
      category: 'ATTENDANCE',
      summary: isLo
        ? `ລົງເວລາ ${a.eventType === 'CHECK_OUT' ? 'ອອກວຽກ' : 'ເຂົ້າວຽກ'} (${a.sourceMethod})`
        : `${a.eventType === 'CHECK_OUT' ? 'Check-Out' : 'Check-In'} (${a.sourceMethod})`,
      primaryTs: a.eventTimestamp,
      fallbackTs: a.createdAt
    });
  }

  for (const l of leaveRequests) {
    pushRecord({
      key: `leave:${l.id}`,
      actorUid: l.createdBy,
      employeeId: l.employeeId,
      departmentId: l.departmentId,
      category: 'LEAVE',
      summary: isLo
        ? `ຄຳຮ້ອງລາພັກ ${l.daysRequested} ມື້ (${l.startDate})`
        : `Leave request ${l.daysRequested}d (${l.startDate})`,
      primaryTs: l.updatedAt,
      fallbackTs: l.createdAt
    });
  }

  for (const o of overtimeRequests) {
    pushRecord({
      key: `ot:${o.id}`,
      actorUid: o.createdBy,
      employeeId: o.employeeId,
      departmentId: o.departmentId,
      category: 'OVERTIME',
      summary: isLo
        ? `ຄຳຮ້ອງ OT ${o.requestedHours} ຊມ (${o.otDate})`
        : `OT request ${o.requestedHours}h (${o.otDate})`,
      primaryTs: o.updatedAt,
      fallbackTs: o.createdAt
    });
  }

  for (const d of documents) {
    pushRecord({
      key: `doc:${d.id}`,
      actorUid: d.createdBy,
      departmentId: d.departmentId,
      category: 'DOCUMENTS',
      summary: isLo
        ? `ເອກະສານ: ${d.title || d.registrationNumber}`
        : `Document: ${d.title || d.registrationNumber}`,
      primaryTs: d.updatedAt,
      fallbackTs: d.createdAt
    });
  }

  for (const p of purchaseRequests) {
    pushRecord({
      key: `pr:${p.id}`,
      actorUid: p.createdBy,
      departmentId: p.departmentId,
      category: 'PROCUREMENT',
      summary: isLo ? `ຈັດຊື້ ${p.prNumber}` : `Procurement ${p.prNumber}`,
      primaryTs: p.updatedAt,
      fallbackTs: p.createdAt
    });
  }

  for (const c of contracts) {
    pushRecord({
      key: `con:${c.id}`,
      actorUid: c.createdBy,
      departmentId: c.departmentId,
      category: 'CONTRACTS',
      summary: isLo
        ? `ສັນຍາ ${c.contractNumber}`
        : `Contract ${c.contractNumber}`,
      primaryTs: c.updatedAt,
      fallbackTs: c.createdAt
    });
  }

  for (const t of businessTrips) {
    pushRecord({
      key: `trip:${t.id}`,
      actorUid: t.createdBy,
      employeeId: t.leadEmployeeId,
      departmentId: t.departmentId,
      category: 'TRAVEL',
      summary: isLo
        ? `ເດີນທາງໄປວຽກ (${t.destination})`
        : `Business trip (${t.destination})`,
      primaryTs: t.updatedAt,
      fallbackTs: t.createdAt
    });
  }

  for (const tr of trainingEnrollments) {
    pushRecord({
      key: `trn:${tr.id}`,
      actorUid: tr.createdBy,
      employeeId: tr.employeeId,
      departmentId: tr.departmentId,
      category: 'TRAINING',
      summary: isLo
        ? `ຝຶກອົບຮົມ: ${tr.courseTitleLo}`
        : `Training: ${tr.courseTitleEn || tr.courseTitleLo}`,
      primaryTs: tr.createdAt
    });
  }

  for (const b of benefitRequests) {
    pushRecord({
      key: `ben:${b.id}`,
      actorUid: b.createdBy,
      employeeId: b.employeeId,
      departmentId: b.departmentId,
      category: 'BENEFITS',
      summary: isLo
        ? `ສະຫວັດດີການ: ${b.titleLo || b.benefitTypeCode}`
        : `Welfare: ${b.titleEn || b.titleLo || b.benefitTypeCode}`,
      primaryTs: b.createdAt
    });
  }

  for (const k of kpiEvaluations) {
    pushRecord({
      key: `kpi:${k.id}`,
      actorUid: k.createdBy,
      employeeId: k.employeeId,
      departmentId: k.departmentId,
      category: 'KPI',
      summary: isLo
        ? `ປະເມີນ KPI (${k.cycleLabel})`
        : `KPI evaluation (${k.cycleLabel})`,
      primaryTs: k.updatedAt,
      fallbackTs: k.createdAt
    });
  }

  for (const vb of vehicleBookings) {
    pushRecord({
      key: `vb:${vb.id}`,
      actorUid: vb.createdBy,
      employeeId: vb.requesterEmployeeId,
      departmentId: vb.departmentId,
      category: 'FLEET',
      summary: isLo
        ? `ຈອງພາຫະນະ (${vb.purpose || vb.startDate})`
        : `Vehicle booking (${vb.purpose || vb.startDate})`,
      primaryTs: vb.createdAt
    });
  }

  // Merge live incoming REMOTE Smart Notice events that may not have a matching Firestore doc in scope
  for (const notice of smartNoticeFeed) {
    if (notice.source !== 'REMOTE') continue;
    const noticeMs = Date.parse(notice.createdAt);
    if (!Number.isFinite(noticeMs)) continue;
    // Skip if a Firestore record of the same category already arrived within ±4 seconds
    const hasNearbyFirestoreEvent = events.some(
      (ev) => ev.category === notice.category && Math.abs(ev.timestampMs - noticeMs) <= 4000
    );
    if (hasNearbyFirestoreEvent) continue;

    pushRecord({
      key: `sn:${notice.id}`,
      actorUid: `remote-notice-${notice.id}`,
      departmentId: 'LHSE',
      category: notice.category || 'ACTIVITY',
      summary: notice.message,
      primaryTs: notice.createdAt,
      forceRemote: true
    });
  }

  // Build 24 hourly buckets
  const hourlyBuckets: HourlyActivityBucket[] = Array.from({ length: WINDOW_HOURS }, (_, idx) => {
    const start = windowStartMs + idx * HOUR_MS;
    const end = start + HOUR_MS;
    return {
      hourIndex: idx,
      hourLabel: formatVientianeHourLabel(start),
      total: 0,
      attendance: 0,
      workflow: 0,
      operations: 0,
      windowStartMs: start,
      windowEndMs: end
    };
  });

  const actorSet = new Set<string>();
  const deptSet = new Set<string>();
  const categoryCounts = new Map<string, { group: ActivityDomainGroup; count: number }>();
  let eventsLastHour = 0;

  for (const ev of events) {
    const rawIdx = Math.floor((ev.timestampMs - windowStartMs) / HOUR_MS);
    const idx = Math.max(0, Math.min(WINDOW_HOURS - 1, rawIdx));
    const bucket = hourlyBuckets[idx];
    bucket.total += 1;
    if (ev.group === 'ATTENDANCE') bucket.attendance += 1;
    else if (ev.group === 'WORKFLOW') bucket.workflow += 1;
    else bucket.operations += 1;

    if (ev.timestampMs >= lastHourStartMs) {
      eventsLastHour += 1;
    }

    actorSet.add(ev.actorId);
    if (ev.departmentCode) {
      deptSet.add(ev.departmentCode);
    }

    const prevCat = categoryCounts.get(ev.category) || { group: ev.group, count: 0 };
    prevCat.count += 1;
    categoryCounts.set(ev.category, prevCat);
  }

  const totalEvents24h = events.length;
  const avgEventsPerHour = Math.round((totalEvents24h / WINDOW_HOURS) * 10) / 10;
  const activeHoursCount = hourlyBuckets.filter((b) => b.total > 0).length;

  let peakBucket = hourlyBuckets[hourlyBuckets.length - 1];
  for (const b of hourlyBuckets) {
    if (b.total > peakBucket.total) {
      peakBucket = b;
    }
  }

  const categoryBreakdown: ActivityCategorySummary[] = Array.from(categoryCounts.entries())
    .map(([category, info]) => ({
      category,
      group: info.group,
      count: info.count,
      sharePct: totalEvents24h > 0 ? Math.round((info.count / totalEvents24h) * 100) : 0
    }))
    .sort((a, b) => b.count - a.count || a.category.localeCompare(b.category));

  const recentEvents = [...events]
    .sort((a, b) => b.timestampMs - a.timestampMs)
    .slice(0, 6);

  return {
    windowStartIso: new Date(windowStartMs).toISOString(),
    windowEndIso: new Date(windowEndMs).toISOString(),
    totalEvents24h,
    eventsLastHour,
    avgEventsPerHour,
    activeHoursCount,
    peakHourLabel: peakBucket.total > 0 ? peakBucket.hourLabel : '—',
    peakHourCount: peakBucket.total,
    activeColleaguesCount: actorSet.size,
    activeDepartmentsCount: deptSet.size,
    hourlyBuckets,
    categoryBreakdown,
    recentEvents
  };
}
