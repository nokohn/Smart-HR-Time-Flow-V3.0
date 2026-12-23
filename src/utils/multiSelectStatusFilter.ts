import { translateStatus } from './laoLabels';

export type StatusSemanticTone = 'success' | 'warning' | 'danger' | 'neutral' | 'info';

export interface StatusFilterOption {
  value: string;
  label: string;
  count: number;
  tone: StatusSemanticTone;
}

export interface KnownStatusDescriptor {
  value: string;
  label?: string;
}

export const STATUS_FIELD_CANDIDATES = [
  'status',
  'employmentStatus',
  'approvalStatus',
  'attendanceStatus',
  'rsvpStatus',
  'connectionStatus',
  'validationStatus',
  'accountStatus'
] as const;

const SUCCESS_STATUSES = new Set([
  'ACTIVE',
  'APPROVED',
  'COMPLETED',
  'PAID',
  'VALID',
  'IMPLEMENTED',
  'PASS',
  'ONLINE',
  'PROCESSED',
  'FINAL_APPROVED',
  'RELEASED',
  'CLOSED',
  'SUCCESS',
  'AVAILABLE',
  'READY',
  'ON_TRACK',
  'VERIFIED',
  'PRESENT',
  'FULLY_RECEIVED',
  'ALLOWED',
  'ENFORCED',
  'RESOLVED',
  'CONFIRMED',
  'ATTENDED',
  'CHECKED_IN',
  'DONE',
  'GOOD',
  'OPERATIONAL',
  'SCHEDULED'
]);

const WARNING_STATUSES = new Set([
  'NEEDS_APPROVAL',
  'IN_REVIEW',
  'SUBMITTED',
  'WARNING',
  'ACCOUNT_PENDING',
  'EXPIRING_SOON',
  'PENDING_REVIEW',
  'PROVISIONAL',
  'DRAFT',
  'DEPARTMENT_REVIEW',
  'HR_REVIEW',
  'FINANCE_REVIEW',
  'SUPERVISOR_REVIEW',
  'BUDGET_REVIEW',
  'FLEET_REVIEW',
  'TO_DEPT_REVIEW',
  'FROM_DEPT_REVIEW',
  'PENDING',
  'PARTIAL',
  'RETRYING',
  'SYNCING',
  'NEAR_LIMIT',
  'LATE',
  'NEEDS_TESTING',
  'IN_PROGRESS',
  'ON_LEAVE',
  'PROBATION',
  'MAINTENANCE',
  'IN_MAINTENANCE',
  'OPEN',
  'PLANNING',
  'INVITED',
  'TENTATIVE',
  'WAITLISTED',
  'RETURNED',
  'DEFERRED',
  'ASSIGNED',
  'IN_USE',
  'RESERVED',
  'OCCUPIED',
  'WAITING_PARTS',
  'UNDER_REPAIR'
]);

const DANGER_STATUSES = new Set([
  'REJECTED',
  'FAILED',
  'DISABLED',
  'SUSPENDED',
  'TERMINATED',
  'INVALID',
  'LOCKED',
  'LOST',
  'DAMAGED',
  'FAIL',
  'BLOCKED',
  'EXPIRED',
  'DENIED',
  'ERROR',
  'OVER_BUDGET',
  'ABSENT',
  'REVOKED',
  'OVERDUE',
  'DECLINED',
  'NO_SHOW',
  'DECOMMISSIONED',
  'BROKEN',
  'DISPOSED',
  'RESIGNED',
  'CRITICAL'
]);

const NEUTRAL_STATUSES = new Set([
  'NOT_STARTED',
  'NOT_CONFIGURED',
  'ARCHIVED',
  'INACTIVE',
  'DISCONNECTED',
  'OFFLINE',
  'NO_BUDGET',
  'CANCELLED',
  'CANCELED',
  'ENDED',
  'RETIRED',
  'SPARE',
  'UNASSIGNED'
]);

export function resolveStatusSemanticTone(status: string): StatusSemanticTone {
  const normalized = String(status || '').trim().toUpperCase();
  if (SUCCESS_STATUSES.has(normalized)) return 'success';
  if (WARNING_STATUSES.has(normalized)) return 'warning';
  if (DANGER_STATUSES.has(normalized)) return 'danger';
  if (NEUTRAL_STATUSES.has(normalized)) return 'neutral';
  return 'info';
}

export function normalizeStatusValue(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 48) return null;
  return trimmed;
}

/**
 * Inspects a record array and automatically identifies the canonical status key
 * (e.g., `status`, `employmentStatus`, `approvalStatus`, `rsvpStatus`, etc.).
 */
export function detectStatusField<T>(rows: ReadonlyArray<T>): string | null {
  if (!rows || rows.length === 0) return null;
  const sampleLimit = Math.min(rows.length, 60);
  for (const field of STATUS_FIELD_CANDIDATES) {
    let validCount = 0;
    for (let i = 0; i < sampleLimit; i += 1) {
      const item = rows[i];
      if (item && typeof item === 'object' && field in item) {
        const val = normalizeStatusValue((item as Record<string, unknown>)[field]);
        if (val) validCount += 1;
      }
    }
    if (validCount > 0) return field;
  }
  return null;
}

export function extractRecordStatus<T>(
  row: T,
  statusFieldOrAccessor?: string | ((row: T) => string | undefined | null) | null
): string | null {
  if (!row || typeof row !== 'object') return null;
  if (typeof statusFieldOrAccessor === 'function') {
    return normalizeStatusValue(statusFieldOrAccessor(row));
  }
  if (typeof statusFieldOrAccessor === 'string' && statusFieldOrAccessor) {
    return normalizeStatusValue((row as Record<string, unknown>)[statusFieldOrAccessor]);
  }
  return null;
}

export interface BuildDynamicStatusOptionsParams<T> {
  getStatus?: (row: T) => string | undefined | null;
  statusField?: string | null;
  labelForStatus?: (status: string) => string;
  lang?: string;
  knownStatuses?: ReadonlyArray<KnownStatusDescriptor>;
  includeZeroCountKnown?: boolean;
  selectedValues?: ReadonlyArray<string>;
}

/**
 * Dynamically extracts distinct status values and live record counts from `rows`,
 * optionally merging predefined labels/ordering and preserving active selections.
 */
export function buildDynamicStatusOptions<T>(
  rows: ReadonlyArray<T>,
  params: BuildDynamicStatusOptionsParams<T> = {}
): StatusFilterOption[] {
  const {
    getStatus,
    statusField,
    labelForStatus,
    lang = 'lo',
    knownStatuses,
    includeZeroCountKnown = false,
    selectedValues = []
  } = params;

  const accessor = getStatus || statusField || detectStatusField(rows);
  const counts = new Map<string, number>();

  if (accessor) {
    for (const row of rows) {
      const value = extractRecordStatus(row, accessor);
      if (!value) continue;
      counts.set(value, (counts.get(value) || 0) + 1);
    }
  }

  const knownOrder = new Map<string, number>();
  const knownLabels = new Map<string, string>();
  if (knownStatuses) {
    knownStatuses.forEach((item, index) => {
      knownOrder.set(item.value, index);
      if (item.label) knownLabels.set(item.value, item.label);
      if (includeZeroCountKnown && !counts.has(item.value)) {
        counts.set(item.value, 0);
      }
    });
  }

  // Keep any currently selected status visible so the user can always deselect it
  for (const selected of selectedValues) {
    const normalized = normalizeStatusValue(selected);
    if (normalized && !counts.has(normalized)) {
      counts.set(normalized, 0);
    }
  }

  const resolveLabel = (value: string): string => {
    if (labelForStatus) return labelForStatus(value);
    const knownLabel = knownLabels.get(value);
    if (knownLabel) return knownLabel;
    return translateStatus(value, lang);
  };

  const options: StatusFilterOption[] = Array.from(counts.entries()).map(([value, count]) => ({
    value,
    label: resolveLabel(value),
    count,
    tone: resolveStatusSemanticTone(value)
  }));

  options.sort((a, b) => {
    const aKnown = knownOrder.has(a.value);
    const bKnown = knownOrder.has(b.value);
    if (aKnown && bKnown) {
      return (knownOrder.get(a.value) ?? 0) - (knownOrder.get(b.value) ?? 0);
    }
    if (aKnown) return -1;
    if (bKnown) return 1;
    if (b.count !== a.count) return b.count - a.count;
    return a.label.localeCompare(b.label);
  });

  return options;
}

export function filterRecordsByStatuses<T>(
  rows: ReadonlyArray<T>,
  selectedStatuses: ReadonlyArray<string>,
  statusFieldOrAccessor?: string | ((row: T) => string | undefined | null) | null
): T[] {
  if (!selectedStatuses || selectedStatuses.length === 0) {
    return rows as T[];
  }
  const activeSet = new Set(selectedStatuses.map((s) => s.trim().toUpperCase()).filter(Boolean));
  if (activeSet.size === 0) return rows as T[];

  const accessor = statusFieldOrAccessor || detectStatusField(rows);
  if (!accessor) return rows as T[];

  return rows.filter((row) => {
    const status = extractRecordStatus(row, accessor);
    if (!status) return false;
    return activeSet.has(status.toUpperCase());
  });
}

export function toggleStatusSelection(current: ReadonlyArray<string>, value: string): string[] {
  if (current.includes(value)) {
    return current.filter((item) => item !== value);
  }
  return [...current, value];
}
