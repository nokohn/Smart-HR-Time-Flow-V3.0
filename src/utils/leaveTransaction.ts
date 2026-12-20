import { apiFetch } from '../services/firestoreService';
import { isOwnLeaveRequest } from './leaveApprovalWorkflow';
import type {
  EmployeeRecord,
  LeaveBalanceRecord,
  LeaveRequestRecord,
  LeaveTypeRecord,
  UserProfile
} from '../types/enterprise';

export class LeaveTransactionError extends Error {
  public readonly code: string;
  public readonly availableDays?: number;
  public readonly requestedDays?: number;

  constructor(code: string, message: string, availableDays?: number, requestedDays?: number) {
    super(message);
    this.name = 'LeaveTransactionError';
    this.code = code;
    this.availableDays = availableDays;
    this.requestedDays = requestedDays;
  }
}

export interface AtomicLeaveDeductionInput {
  request: LeaveRequestRecord;
  existingBalance?: (Partial<LeaveBalanceRecord> & { createdAt?: string; lastLeaveRequestId?: string }) | null;
  leaveType?: Partial<LeaveTypeRecord> | null;
  balanceDocId: string;
  actorUid: string;
  year: number;
  nowIso: string;
}

export type AtomicLeaveBalancePayload = LeaveBalanceRecord & {
  createdAt: string;
  lastLeaveRequestId: string;
};

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * V3.2 / V3.2.1 (V321-002): Strictly derive the leave balance fiscal year from request.startDate
 * and reject cross-year leave spans so balances are never deducted from the wrong calendar year.
 */
export function resolveLeaveYearStrict(startDate: string, endDate?: string): number {
  const start = String(startDate || '').trim();
  const end = String(endDate || start).trim();

  if (!ISO_DATE_RE.test(start) || !ISO_DATE_RE.test(end)) {
    throw new LeaveTransactionError(
      'INVALID_LEAVE_DATE_RANGE',
      'Leave startDate and endDate must use valid YYYY-MM-DD format'
    );
  }
  if (end < start) {
    throw new LeaveTransactionError(
      'INVALID_LEAVE_DATE_RANGE',
      'Leave endDate cannot be earlier than startDate'
    );
  }

  const startYear = Number(start.slice(0, 4));
  const endYear = Number(end.slice(0, 4));
  if (!Number.isInteger(startYear) || startYear < 2020 || startYear > 2100) {
    throw new LeaveTransactionError('INVALID_LEAVE_DATE_RANGE', 'Leave year is out of valid range');
  }
  if (startYear !== endYear) {
    throw new LeaveTransactionError(
      'LEAVE_CROSS_YEAR_POLICY_REQUIRED',
      `Cross-year leave requests (${start} to ${end}) must be split into separate calendar-year requests`
    );
  }

  return startYear;
}

export function computeAtomicLeaveBalanceUpdate(input: AtomicLeaveDeductionInput): AtomicLeaveBalancePayload {
  const { request, existingBalance, leaveType, balanceDocId, actorUid, year, nowIso } = input;
  const daysRequested = Number(request.daysRequested);

  if (!Number.isFinite(daysRequested) || daysRequested <= 0) {
    throw new LeaveTransactionError('INVALID_DAYS_REQUESTED', 'Requested leave days must be greater than 0');
  }

  // Enforce strict year matching when updating an existing balance record
  if (existingBalance?.year !== undefined && existingBalance.year !== year) {
    throw new LeaveTransactionError(
      'LEAVE_BALANCE_YEAR_MISMATCH',
      `Leave balance year (${existingBalance.year}) does not match leave request year (${year})`
    );
  }

  const openingBalance = Number(
    existingBalance?.openingBalance ?? leaveType?.annualEntitlementDays ?? 0
  );
  const accrued = Number(existingBalance?.accrued ?? 0);
  const currentUsed = Number(existingBalance?.used ?? 0);
  const currentRemaining = Number(
    existingBalance?.remaining !== undefined ? existingBalance.remaining : openingBalance + accrued - currentUsed
  );

  if (
    !Number.isFinite(openingBalance) ||
    !Number.isFinite(accrued) ||
    !Number.isFinite(currentUsed) ||
    !Number.isFinite(currentRemaining) ||
    openingBalance < 0 ||
    accrued < 0 ||
    currentUsed < 0 ||
    currentRemaining < 0
  ) {
    throw new LeaveTransactionError(
      'LEAVE_BALANCE_INTEGRITY_ERROR',
      'Leave balance contains invalid negative or non-finite values'
    );
  }

  // Accounting invariant check: openingBalance + accrued - used == remaining (within 0.01 rounding)
  const expectedRemaining = Number((openingBalance + accrued - currentUsed).toFixed(2));
  if (Math.abs(expectedRemaining - currentRemaining) > 0.01) {
    throw new LeaveTransactionError(
      'LEAVE_BALANCE_INTEGRITY_ERROR',
      `Leave balance invariant failed: opening(${openingBalance}) + accrued(${accrued}) - used(${currentUsed}) != remaining(${currentRemaining})`
    );
  }

  if (currentRemaining < daysRequested) {
    throw new LeaveTransactionError(
      'INSUFFICIENT_LEAVE_BALANCE',
      `Insufficient leave balance (${currentRemaining}d available < ${daysRequested}d requested)`,
      currentRemaining,
      daysRequested
    );
  }

  const nextUsed = Number((currentUsed + daysRequested).toFixed(2));
  const nextRemaining = Number((openingBalance + accrued - nextUsed).toFixed(2));

  return {
    id: existingBalance?.id || balanceDocId,
    organizationId: 'LHSE',
    departmentId: existingBalance?.departmentId || request.departmentId,
    employeeId: request.employeeId,
    leaveTypeId: request.leaveTypeId,
    year,
    openingBalance,
    accrued,
    used: nextUsed,
    remaining: Math.max(0, nextRemaining),
    lastLeaveRequestId: request.id,
    createdAt: existingBalance?.createdAt || nowIso,
    updatedAt: nowIso,
    createdBy: existingBalance?.createdBy || actorUid,
    version: (existingBalance?.version ?? 0) + 1
  };
}

export interface WorkflowTransitionPayload {
  module: string;
  recordId: string;
  collection?: string;
  departmentId: string;
  currentStatus: string;
  creatorUid: string;
  action: 'SUBMIT' | 'REVIEW' | 'APPROVE' | 'REJECT' | 'RETURN' | 'RESUBMIT' | 'CANCEL' | 'COMPLETE' | 'ARCHIVE';
  expectedVersion?: number;
  idempotencyKey?: string;
  reason?: string;
}

export function buildWorkflowTransitionPayload(params: {
  moduleKey: string;
  recordId: string;
  collection?: string;
  departmentId: string;
  currentStatus: string;
  creatorUid: string;
  decision: 'APPROVED' | 'REJECTED' | 'RETURNED';
  expectedVersion?: number;
  idempotencyKey?: string;
  reason?: string;
}): WorkflowTransitionPayload {
  const action =
    params.decision === 'APPROVED'
      ? 'APPROVE'
      : params.decision === 'REJECTED'
      ? 'REJECT'
      : 'RETURN';
  return {
    module: params.moduleKey,
    recordId: params.recordId,
    ...(params.collection ? { collection: params.collection } : {}),
    departmentId: params.departmentId,
    currentStatus: params.currentStatus,
    creatorUid: params.creatorUid,
    action,
    ...(params.expectedVersion !== undefined ? { expectedVersion: params.expectedVersion } : {}),
    ...(params.idempotencyKey ? { idempotencyKey: params.idempotencyKey } : {}),
    ...(params.reason ? { reason: params.reason } : {})
  };
}

/**
 * V3.2.1 (V321-002): Authoritative single-step atomic leave decision via `POST /api/v1/workflows/commit`.
 * The backend verifies maker-checker, version, same-year policy, and leave balance invariant,
 * then commits leave_requests + leave_balances + audit_logs + workflow_idempotency in ONE Firestore `:commit`
 * coupled with firestore.rules `getAfter()` verification.
 */
export async function approveOrRejectLeaveAtomic(params: {
  profile: UserProfile;
  request: LeaveRequestRecord;
  decision: 'APPROVED' | 'REJECTED' | 'RETURNED';
  leaveTypes: LeaveTypeRecord[];
  leaveBalances: LeaveBalanceRecord[];
  employees?: EmployeeRecord[];
  reason?: string;
}): Promise<{ nextStatus: string; nextVersion?: number; balanceDocId?: string; remainingDays?: number }> {
  const { profile, request, decision, employees = [], reason } = params;

  if (isOwnLeaveRequest(request, profile, employees)) {
    throw new LeaveTransactionError(
      'MAKER_CHECKER_VIOLATION',
      'Maker-checker violation: no employee may approve, return, or reject their own leave request'
    );
  }

  // Strictly derive fiscal year from request.startDate and block cross-year spans before server call
  resolveLeaveYearStrict(request.startDate, request.endDate);
  const expectedVersion = request.version || 1;
  const idempotencyKey = `leave-${request.id}-v${expectedVersion}-${decision}`;

  const payload = buildWorkflowTransitionPayload({
    moduleKey: 'LEAVE',
    recordId: request.id,
    collection: 'leave_requests',
    departmentId: request.departmentId,
    currentStatus: request.status,
    creatorUid: request.createdBy,
    decision,
    expectedVersion,
    idempotencyKey,
    reason
  });

  try {
    const committed = await apiFetch<{
      allowed: boolean;
      committed?: boolean;
      nextStatus?: string;
      nextVersion?: number;
      balanceDocId?: string;
      remainingDays?: number;
      error?: string;
      code?: string;
      availableDays?: number;
      requestedDays?: number;
    }>('/api/v1/workflows/commit', profile, {
      method: 'POST',
      headers: { 'Idempotency-Key': idempotencyKey },
      body: JSON.stringify(payload)
    });

    if (!committed.allowed) {
      throw new LeaveTransactionError(
        committed.code || 'WORKFLOW_DENIED',
        committed.error || 'Workflow commit denied',
        committed.availableDays,
        committed.requestedDays
      );
    }

    return {
      nextStatus: committed.nextStatus || decision,
      nextVersion: committed.nextVersion,
      balanceDocId: committed.balanceDocId,
      remainingDays: committed.remainingDays
    };
  } catch (err) {
    if (err instanceof LeaveTransactionError) {
      throw err;
    }
    const msg = err instanceof Error ? err.message : 'Leave workflow commit failed';
    if (msg.includes('INSUFFICIENT_LEAVE_BALANCE') || msg.toLowerCase().includes('insufficient leave balance')) {
      throw new LeaveTransactionError('INSUFFICIENT_LEAVE_BALANCE', msg);
    }
    if (msg.includes('LEAVE_CROSS_YEAR_POLICY_REQUIRED') || msg.toLowerCase().includes('cross-year')) {
      throw new LeaveTransactionError('LEAVE_CROSS_YEAR_POLICY_REQUIRED', msg);
    }
    if (msg.includes('VERSION_CONFLICT') || msg.includes('CLIENT_PAYLOAD_MISMATCH')) {
      throw new LeaveTransactionError('VERSION_CONFLICT', msg);
    }
    if (msg.includes('MAKER_CHECKER_VIOLATION') || msg.includes('SELF_APPROVAL')) {
      throw new LeaveTransactionError('MAKER_CHECKER_VIOLATION', msg);
    }
    throw new LeaveTransactionError('LEAVE_COMMIT_FAILED', msg);
  }
}
