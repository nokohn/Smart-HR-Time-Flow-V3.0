import { doc, runTransaction } from 'firebase/firestore';
import { db } from '../firebase';
import { apiFetch } from '../services/firestoreService';
import type {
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
  existingBalance?: Partial<LeaveBalanceRecord> & { createdAt?: string } | null;
  leaveType?: Partial<LeaveTypeRecord> | null;
  balanceDocId: string;
  actorUid: string;
  year: number;
  nowIso: string;
}

export type AtomicLeaveBalancePayload = LeaveBalanceRecord & {
  createdAt: string;
};

const TERMINAL_LEAVE_STATUSES = new Set(['APPROVED', 'REJECTED', 'CANCELLED', 'ARCHIVED']);
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * V3.2 (V32-004): Strictly derive the leave balance fiscal year from request.startDate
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
    createdAt: existingBalance?.createdAt || nowIso,
    updatedAt: nowIso,
    createdBy: existingBalance?.createdBy || actorUid,
    version: (existingBalance?.version ?? 0) + 1
  };
}

export interface WorkflowTransitionPayload {
  module: string;
  recordId: string;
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
    departmentId: params.departmentId,
    currentStatus: params.currentStatus,
    creatorUid: params.creatorUid,
    action,
    ...(params.expectedVersion !== undefined ? { expectedVersion: params.expectedVersion } : {}),
    ...(params.idempotencyKey ? { idempotencyKey: params.idempotencyKey } : {}),
    ...(params.reason ? { reason: params.reason } : {})
  };
}

export async function approveOrRejectLeaveAtomic(params: {
  profile: UserProfile;
  request: LeaveRequestRecord;
  decision: 'APPROVED' | 'REJECTED' | 'RETURNED';
  leaveTypes: LeaveTypeRecord[];
  leaveBalances: LeaveBalanceRecord[];
  reason?: string;
}): Promise<{ nextStatus: string }> {
  const { profile, request, decision, leaveTypes, leaveBalances, reason } = params;

  if (request.createdBy === profile.uid) {
    throw new LeaveTransactionError(
      'SELF_APPROVAL_PROHIBITED',
      'Maker-checker violation: creator cannot approve or reject own leave request'
    );
  }

  // Strictly derive fiscal year from request.startDate and block cross-year spans before server call
  const leaveYear = resolveLeaveYearStrict(request.startDate, request.endDate);
  const expectedVersion = request.version || 1;
  const idempotencyKey = `leave-${request.id}-v${expectedVersion}-${decision}`;

  const payload = buildWorkflowTransitionPayload({
    moduleKey: 'LEAVE',
    recordId: request.id,
    departmentId: request.departmentId,
    currentStatus: request.status,
    creatorUid: request.createdBy,
    decision,
    expectedVersion,
    idempotencyKey,
    reason
  });

  const validation = await apiFetch<{
    allowed: boolean;
    nextStatus?: string;
    error?: string;
    code?: string;
    serverTimestampUtc?: string;
  }>('/api/v1/workflows/transition', profile, {
    method: 'POST',
    headers: { 'Idempotency-Key': idempotencyKey },
    body: JSON.stringify(payload)
  });

  if (!validation.allowed) {
    throw new LeaveTransactionError(
      validation.code || 'WORKFLOW_DENIED',
      validation.error || 'Workflow transition denied'
    );
  }

  const nextStatus = validation.nextStatus || decision;
  const nowIso = validation.serverTimestampUtc || new Date().toISOString();

  // V3.2 (V32-004): Strict same-year lookup only (never fall back to a previous year's balance!)
  const existingBal = leaveBalances.find(
    (b) => b.employeeId === request.employeeId && b.leaveTypeId === request.leaveTypeId && b.year === leaveYear
  );

  const canonicalBalId = `lb-${request.employeeId}-${request.leaveTypeId}-${leaveYear}`
    .replace(/[^a-zA-Z0-9_\-]/g, '_')
    .slice(0, 120);
  const balanceDocId = existingBal?.id || canonicalBalId;
  const leaveType = leaveTypes.find((lt) => lt.id === request.leaveTypeId) || null;
  const cleanNotes = (reason || '').trim().slice(0, 500);

  await runTransaction(db, async (tx) => {
    const reqRef = doc(db, 'leave_requests', request.id);
    const reqSnap = await tx.get(reqRef);
    if (!reqSnap.exists()) {
      throw new LeaveTransactionError('LEAVE_REQUEST_NOT_FOUND', 'Leave request record no longer exists');
    }

    const freshReq = reqSnap.data() as LeaveRequestRecord;
    if (TERMINAL_LEAVE_STATUSES.has(freshReq.status)) {
      throw new LeaveTransactionError(
        'LEAVE_ALREADY_FINALIZED',
        `Leave request is already finalized (${freshReq.status})`
      );
    }
    if (freshReq.createdBy === profile.uid) {
      throw new LeaveTransactionError(
        'SELF_APPROVAL_PROHIBITED',
        'Maker-checker violation: creator cannot approve own leave request'
      );
    }
    if ((freshReq.version || 1) !== expectedVersion) {
      throw new LeaveTransactionError(
        'VERSION_CONFLICT',
        'Leave request was modified by another user; please refresh and retry'
      );
    }

    const freshYear = resolveLeaveYearStrict(freshReq.startDate, freshReq.endDate);
    if (freshYear !== leaveYear) {
      throw new LeaveTransactionError(
        'LEAVE_BALANCE_YEAR_MISMATCH',
        'Leave request date year changed during transaction'
      );
    }

    const balRef = doc(db, 'leave_balances', balanceDocId);
    let balSnap = null;
    if (nextStatus === 'APPROVED') {
      balSnap = await tx.get(balRef);
    }

    if (nextStatus === 'APPROVED') {
      const balData = balSnap && balSnap.exists()
        ? (balSnap.data() as Partial<LeaveBalanceRecord> & { createdAt?: string })
        : null;
      const nextBalPayload = computeAtomicLeaveBalanceUpdate({
        request: freshReq,
        existingBalance: balData,
        leaveType,
        balanceDocId,
        actorUid: profile.uid,
        year: leaveYear,
        nowIso
      });

      if (balSnap && balSnap.exists()) {
        tx.update(balRef, {
          used: nextBalPayload.used,
          remaining: nextBalPayload.remaining,
          updatedAt: nextBalPayload.updatedAt,
          version: nextBalPayload.version
        });
      } else {
        tx.set(balRef, nextBalPayload);
      }
    }

    const nextVersion = (freshReq.version || 1) + 1;
    const reqUpdate: Record<string, unknown> = {
      status: nextStatus,
      approvedBy: profile.uid,
      updatedAt: nowIso,
      version: nextVersion
    };
    if (cleanNotes) {
      reqUpdate.reviewerNotes = cleanNotes;
    }

    tx.update(reqRef, reqUpdate);

    // Atomic audit log inside the exact same Firestore transaction
    const auditId = `aud-lr-${request.id}-v${nextVersion}-${Date.now()}`
      .replace(/[^a-zA-Z0-9_\-]/g, '_')
      .slice(0, 120);
    const auditRef = doc(db, 'audit_logs', auditId);
    tx.set(auditRef, {
      id: auditId,
      organizationId: 'LHSE',
      departmentId: freshReq.departmentId,
      actorUid: profile.uid,
      actorEmail: profile.email,
      actorRole: profile.roleTemplate,
      action: `LEAVE_${nextStatus}`,
      resourceType: 'LEAVE_REQUEST',
      resourceId: request.id,
      outcome: 'SUCCESS',
      detail: `${freshReq.daysRequested}d (${freshReq.startDate} -> ${freshReq.endDate}, FY${leaveYear}, v${nextVersion})`,
      createdAt: nowIso,
      createdBy: profile.uid
    });
  });

  return { nextStatus };
}
