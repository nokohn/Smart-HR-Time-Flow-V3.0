/**
 * Smart-HR-Time Flow V3.2.2 — Non-Destructive Attendance ID & Shift Reconciliation Engine
 *
 * Addresses Independent Release Review P0 ("Existing attendance IDs"):
 * - Classifies legacy vs canonical V3.2.2 IDs (`att-{empId}-{workDate}-{eventType}`) without deleting history.
 * - Detects same-employee / same-Vientiane-day / same-type duplicates across legacy and canonical IDs.
 * - Detects UTC vs Asia/Vientiane (UTC+7) workDate drift.
 * - Reconciles clock-in / clock-out pairing including overnight shifts crossing Vientiane midnight.
 * - Preserves provisional GPS events separately for HR review and verifies active employee linkage.
 */

export interface ReconcileAttendanceInput {
  id: string;
  employeeId: string;
  departmentId: string;
  workDate: string;
  eventType: 'CHECK_IN' | 'CHECK_OUT';
  eventTimestamp: string;
  sourceMethod: 'WEB' | 'QR' | 'GPS' | 'USB_IMPORT' | 'ZKTECO_K50' | 'CORRECTION';
  attendanceStatus?: string;
  isProvisional?: boolean;
  geofenceVerified?: boolean;
}

export interface ReconcileEmployeeRef {
  id: string;
  employeeCode?: string;
  linkedUserId?: string;
  departmentId: string;
  employmentStatus?: string;
  accountStatus?: string;
}

export type AttendanceIdFormat =
  | 'CANONICAL_V322'
  | 'LEGACY_QR_GPS_WEB'
  | 'PROVISIONAL_GPS'
  | 'DEVICE_IMPORT_OR_CORRECTION';

export interface DuplicateAttendanceGroup {
  employeeId: string;
  vientianeWorkDate: string;
  eventType: 'CHECK_IN' | 'CHECK_OUT';
  canonicalId: string;
  eventIds: string[];
  recommendedPrimaryId: string;
  legacyIdsToArchiveReference: string[];
}

export interface DateDriftAnomaly {
  eventId: string;
  employeeId: string;
  storedWorkDate: string;
  vientianeWorkDate: string;
  eventTimestamp: string;
  sourceMethod: string;
}

export interface UnmatchedEmployeeAnomaly {
  eventId: string;
  employeeId: string;
  departmentId: string;
  reason: 'EMPLOYEE_NOT_FOUND' | 'EMPLOYEE_INACTIVE' | 'DEPARTMENT_MISMATCH';
}

export interface ShiftPairingSummary {
  pairedStandardDays: number;
  pairedOvernightShifts: number;
  unpairedCheckIns: Array<{ eventId: string; employeeId: string; vientianeWorkDate: string; eventTimestamp: string }>;
  unpairedCheckOuts: Array<{ eventId: string; employeeId: string; vientianeWorkDate: string; eventTimestamp: string }>;
}

export interface AttendanceReconciliationReport {
  generatedAtUtc: string;
  timezone: 'Asia/Vientiane';
  totalEventsScanned: number;
  formatBreakdown: Record<AttendanceIdFormat, number>;
  provisionalGpsCount: number;
  duplicateGroups: DuplicateAttendanceGroup[];
  dateDriftAnomalies: DateDriftAnomaly[];
  unmatchedEmployeeAnomalies: UnmatchedEmployeeAnomaly[];
  shiftPairing: ShiftPairingSummary;
  migrationReady: boolean;
  summaryNotes: string[];
}

const VIENTIANE_OFFSET_MS = 7 * 60 * 60 * 1000;
const INACTIVE_STATUSES = new Set(['TERMINATED', 'RESIGNED', 'RETIRED', 'SUSPENDED', 'INACTIVE', 'ARCHIVED']);

export function buildCanonicalVerifiedAttendanceId(
  employeeId: string,
  workDate: string,
  eventType: 'CHECK_IN' | 'CHECK_OUT'
): string {
  const safeEmp = employeeId.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 72);
  return `att-${safeEmp}-${workDate}-${eventType}`.slice(0, 128);
}

export function deriveVientianeDateAndMinutes(isoTimestamp: string): {
  workDate: string;
  minutesOfDay: number;
  epochMs: number;
} | null {
  const epochMs = Date.parse(isoTimestamp);
  if (!Number.isFinite(epochMs)) return null;
  const shifted = new Date(epochMs + VIENTIANE_OFFSET_MS);
  const yyyy = shifted.getUTCFullYear();
  const mm = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(shifted.getUTCDate()).padStart(2, '0');
  const minutesOfDay = shifted.getUTCHours() * 60 + shifted.getUTCMinutes();
  return {
    workDate: `${yyyy}-${mm}-${dd}`,
    minutesOfDay,
    epochMs
  };
}

function addCalendarDay(yyyyMmDd: string, deltaDays: number): string {
  const [y, m, d] = yyyyMmDd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + deltaDays));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

export function classifyAttendanceIdFormat(event: ReconcileAttendanceInput): AttendanceIdFormat {
  if (
    event.sourceMethod === 'USB_IMPORT' ||
    event.sourceMethod === 'ZKTECO_K50' ||
    event.sourceMethod === 'CORRECTION'
  ) {
    return 'DEVICE_IMPORT_OR_CORRECTION';
  }
  if (event.sourceMethod === 'GPS' && (event.isProvisional || event.geofenceVerified === false)) {
    return 'PROVISIONAL_GPS';
  }
  const canonical = buildCanonicalVerifiedAttendanceId(event.employeeId, event.workDate, event.eventType);
  if (event.id === canonical) {
    return 'CANONICAL_V322';
  }
  return 'LEGACY_QR_GPS_WEB';
}

export function reconcileAttendanceRecords(
  events: ReconcileAttendanceInput[],
  employees: ReconcileEmployeeRef[]
): AttendanceReconciliationReport {
  const formatBreakdown: Record<AttendanceIdFormat, number> = {
    CANONICAL_V322: 0,
    LEGACY_QR_GPS_WEB: 0,
    PROVISIONAL_GPS: 0,
    DEVICE_IMPORT_OR_CORRECTION: 0
  };

  const employeeById = new Map<string, ReconcileEmployeeRef>();
  const employeeByUid = new Map<string, ReconcileEmployeeRef>();
  for (const emp of employees) {
    employeeById.set(emp.id, emp);
    if (emp.linkedUserId) {
      employeeByUid.set(emp.linkedUserId, emp);
    }
  }

  const dateDriftAnomalies: DateDriftAnomaly[] = [];
  const unmatchedEmployeeAnomalies: UnmatchedEmployeeAnomaly[] = [];

  type EnrichedEvent = {
    raw: ReconcileAttendanceInput;
    format: AttendanceIdFormat;
    vientianeWorkDate: string;
    minutesOfDay: number;
    epochMs: number;
  };

  const enrichedVerified: EnrichedEvent[] = [];
  let provisionalGpsCount = 0;

  for (const ev of events) {
    const format = classifyAttendanceIdFormat(ev);
    formatBreakdown[format] += 1;

    if (format === 'PROVISIONAL_GPS') {
      provisionalGpsCount += 1;
    }

    const derived = deriveVientianeDateAndMinutes(ev.eventTimestamp);
    const vientianeWorkDate = derived?.workDate || ev.workDate;
    if (derived && ev.workDate && ev.workDate !== derived.workDate) {
      dateDriftAnomalies.push({
        eventId: ev.id,
        employeeId: ev.employeeId,
        storedWorkDate: ev.workDate,
        vientianeWorkDate: derived.workDate,
        eventTimestamp: ev.eventTimestamp,
        sourceMethod: ev.sourceMethod
      });
    }

    // Employee registry linkage check (skip only if caller provided empty reference list)
    if (employees.length > 0) {
      const emp = employeeById.get(ev.employeeId) || employeeByUid.get(ev.employeeId);
      if (!emp) {
        unmatchedEmployeeAnomalies.push({
          eventId: ev.id,
          employeeId: ev.employeeId,
          departmentId: ev.departmentId,
          reason: 'EMPLOYEE_NOT_FOUND'
        });
      } else {
        const empStatus = String(emp.employmentStatus || 'ACTIVE').trim().toUpperCase();
        const accStatus = String(emp.accountStatus || 'ACTIVE').trim().toUpperCase();
        if (INACTIVE_STATUSES.has(empStatus) || INACTIVE_STATUSES.has(accStatus)) {
          unmatchedEmployeeAnomalies.push({
            eventId: ev.id,
            employeeId: ev.employeeId,
            departmentId: ev.departmentId,
            reason: 'EMPLOYEE_INACTIVE'
          });
        } else if (emp.departmentId && ev.departmentId && emp.departmentId !== ev.departmentId) {
          unmatchedEmployeeAnomalies.push({
            eventId: ev.id,
            employeeId: ev.employeeId,
            departmentId: ev.departmentId,
            reason: 'DEPARTMENT_MISMATCH'
          });
        }
      }
    }

    // Provisional GPS events remain separately reviewable and are excluded from verified duplicate & shift pairing sets
    if (format !== 'PROVISIONAL_GPS') {
      enrichedVerified.push({
        raw: ev,
        format,
        vientianeWorkDate,
        minutesOfDay: derived?.minutesOfDay ?? 0,
        epochMs: derived?.epochMs ?? 0
      });
    }
  }

  // Group by (employeeId, vientianeWorkDate, eventType) to detect duplicates without deleting any record
  const buckets = new Map<string, EnrichedEvent[]>();
  for (const item of enrichedVerified) {
    const key = `${item.raw.employeeId}|${item.vientianeWorkDate}|${item.raw.eventType}`;
    const list = buckets.get(key) || [];
    list.push(item);
    buckets.set(key, list);
  }

  const duplicateGroups: DuplicateAttendanceGroup[] = [];
  const dedupedForPairing: EnrichedEvent[] = [];

  for (const group of buckets.values()) {
    group.sort((a, b) => a.epochMs - b.epochMs);
    const first = group[0];
    const canonicalId = buildCanonicalVerifiedAttendanceId(
      first.raw.employeeId,
      first.vientianeWorkDate,
      first.raw.eventType
    );

    if (group.length > 1) {
      const canonicalHit = group.find((g) => g.raw.id === canonicalId);
      const primary = canonicalHit || group[0];
      duplicateGroups.push({
        employeeId: first.raw.employeeId,
        vientianeWorkDate: first.vientianeWorkDate,
        eventType: first.raw.eventType,
        canonicalId,
        eventIds: group.map((g) => g.raw.id),
        recommendedPrimaryId: primary.raw.id,
        legacyIdsToArchiveReference: group
          .filter((g) => g.raw.id !== primary.raw.id)
          .map((g) => g.raw.id)
      });
      dedupedForPairing.push(primary);
    } else {
      dedupedForPairing.push(first);
    }
  }

  // Reconcile standard same-day and overnight (midnight-crossing) check-in / check-out pairs
  const byEmployee = new Map<string, EnrichedEvent[]>();
  for (const ev of dedupedForPairing) {
    const list = byEmployee.get(ev.raw.employeeId) || [];
    list.push(ev);
    byEmployee.set(ev.raw.employeeId, list);
  }

  let pairedStandardDays = 0;
  let pairedOvernightShifts = 0;
  const unpairedCheckIns: ShiftPairingSummary['unpairedCheckIns'] = [];
  const unpairedCheckOuts: ShiftPairingSummary['unpairedCheckOuts'] = [];

  for (const empEvents of byEmployee.values()) {
    const checkIns = empEvents.filter((e) => e.raw.eventType === 'CHECK_IN').sort((a, b) => a.epochMs - b.epochMs);
    const checkOuts = empEvents.filter((e) => e.raw.eventType === 'CHECK_OUT').sort((a, b) => a.epochMs - b.epochMs);
    const matchedOutIds = new Set<string>();
    const matchedInIds = new Set<string>();

    // Pass 1: Standard same-Vientiane-day pairing (CHECK_OUT >= CHECK_IN)
    for (const ci of checkIns) {
      const sameDayOut = checkOuts.find(
        (co) =>
          !matchedOutIds.has(co.raw.id) &&
          co.vientianeWorkDate === ci.vientianeWorkDate &&
          co.epochMs >= ci.epochMs
      );
      if (sameDayOut) {
        matchedInIds.add(ci.raw.id);
        matchedOutIds.add(sameDayOut.raw.id);
        pairedStandardDays += 1;
      }
    }

    // Pass 2: Overnight shift pairing crossing Vientiane midnight (evening CHECK_IN >= 17:00 paired with next-day CHECK_OUT <= 11:00 within 18h)
    for (const ci of checkIns) {
      if (matchedInIds.has(ci.raw.id)) continue;
      if (ci.minutesOfDay < 17 * 60) continue;
      const nextDay = addCalendarDay(ci.vientianeWorkDate, 1);
      const overnightOut = checkOuts.find(
        (co) =>
          !matchedOutIds.has(co.raw.id) &&
          co.vientianeWorkDate === nextDay &&
          co.minutesOfDay <= 11 * 60 &&
          co.epochMs > ci.epochMs &&
          co.epochMs - ci.epochMs <= 18 * 60 * 60 * 1000
      );
      if (overnightOut) {
        matchedInIds.add(ci.raw.id);
        matchedOutIds.add(overnightOut.raw.id);
        pairedOvernightShifts += 1;
      }
    }

    for (const ci of checkIns) {
      if (!matchedInIds.has(ci.raw.id)) {
        unpairedCheckIns.push({
          eventId: ci.raw.id,
          employeeId: ci.raw.employeeId,
          vientianeWorkDate: ci.vientianeWorkDate,
          eventTimestamp: ci.raw.eventTimestamp
        });
      }
    }
    for (const co of checkOuts) {
      if (!matchedOutIds.has(co.raw.id)) {
        unpairedCheckOuts.push({
          eventId: co.raw.id,
          employeeId: co.raw.employeeId,
          vientianeWorkDate: co.vientianeWorkDate,
          eventTimestamp: co.raw.eventTimestamp
        });
      }
    }
  }

  const migrationReady =
    duplicateGroups.length === 0 &&
    dateDriftAnomalies.length === 0 &&
    unmatchedEmployeeAnomalies.length === 0;

  const summaryNotes: string[] = [];
  if (duplicateGroups.length > 0) {
    summaryNotes.push(
      `${duplicateGroups.length} duplicate day/type group(s) detected across legacy and canonical IDs — archive references without deleting history.`
    );
  }
  if (dateDriftAnomalies.length > 0) {
    summaryNotes.push(
      `${dateDriftAnomalies.length} record(s) have UTC vs Asia/Vientiane workDate drift around midnight.`
    );
  }
  if (unmatchedEmployeeAnomalies.length > 0) {
    summaryNotes.push(
      `${unmatchedEmployeeAnomalies.length} record(s) reference missing, inactive, or department-mismatched employee IDs.`
    );
  }
  if (provisionalGpsCount > 0) {
    summaryNotes.push(
      `${provisionalGpsCount} provisional GPS check-in(s) kept separate for HR supervisor verification.`
    );
  }
  if (summaryNotes.length === 0) {
    summaryNotes.push('All scanned attendance records are reconciled and free of duplicate/drift/employee-link anomalies.');
  }

  return {
    generatedAtUtc: new Date().toISOString(),
    timezone: 'Asia/Vientiane',
    totalEventsScanned: events.length,
    formatBreakdown,
    provisionalGpsCount,
    duplicateGroups,
    dateDriftAnomalies,
    unmatchedEmployeeAnomalies,
    shiftPairing: {
      pairedStandardDays,
      pairedOvernightShifts,
      unpairedCheckIns,
      unpairedCheckOuts
    },
    migrationReady,
    summaryNotes
  };
}
