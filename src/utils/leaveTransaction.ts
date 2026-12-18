import { doc, runTransaction } from 'firebase/firestore';
import { db } from '../firebase';
import { apiFetch, writeAuditLog } from '../services/firestoreService';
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

export function computeAtomicLeaveBalanceUpdate(input: AtomicLeaveDeductionInput): AtomicLeaveBalancePayload {
  const { request, existingBalance, leaveType, balanceDocId, actorUid, year, nowIso } = input;
  const daysRequested = Number(request.daysRequested);

  if (!Number.isFinite(daysRequested) || daysRequested <= 0) {
    throw new LeaveTransactionError('INVALID_DAYS_REQUESTED', 'Requested leave days must be greater than 0');
  }

  const openingBalance = Number(
    existingBalance?.openingBalance ?? leaveType?.annualEntitlementDays ?? 0
  );
  const currentRemaining = Number(
    existingBalance?.remaining !== undefined ? existingBalance.remaining : openingBalance
  );
  const currentUsed = Number(existingBalance?.used ?? 0);

  if (currentRemaining < daysRequested) {
    throw new LeaveTransactionError(
      'INSUFFICIENT_LEAVE_BALANCE',
      `Insufficient leave balance (${currentRemaining}d available < ${daysRequested}d requested)`,
      currentRemaining,
      daysRequested
    );
  }

  const nextRemaining = Math.max(0, Number((currentRemaining - daysRequested).toFixed(2)));
  const nextUsed = Number((currentUsed + daysRequested).toFixed(2));

  return {
    id: existingBalance?.id || balanceDocId,
    organizationId: 'LHSE',
    departmentId: existingBalance?.departmentId || request.departmentId,
    employeeId: request.employeeId,
    leaveTypeId: request.leaveTypeId,
    year: existingBalance?.year ?? year,
    openingBalance,
    accrued: existingBalance?.accrued ?? 0,
    used: nextUsed,
    remaining: nextRemaining,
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
  reason?: string;
}

export function buildWorkflowTransitionPayload(params: {
  moduleKey: string;
  recordId: string;
  departmentId: string;
  currentStatus: string;
  creatorUid: string;
  decision: 'APPROVED' | 'REJECTED' | 'RETURNED';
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

  const payload = buildWorkflowTransitionPayload({
    moduleKey: 'LEAVE',
    recordId: request.id,
    departmentId: request.departmentId,
    currentStatus: request.status,
    creatorUid: request.createdBy,
    decision,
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
  const year = new Date().getFullYear();

  const existingBal = leaveBalances.find(
    (b) => b.employeeId === request.employeeId && b.leaveTypeId === request.leaveTypeId && b.year === year
  ) || leaveBalances.find((b) => b.employeeId === request.employeeId && b.leaveTypeId === request.leaveTypeId);

  const fallbackBalId = `lb-${request.employeeId}-${request.leaveTypeId}-${year}`
    .replace(/[^a-zA-Z0-9_\-]/g, '_')
    .slice(0, 120);
  const balanceDocId = existingBal?.id || fallbackBalId;
  const leaveType = leaveTypes.find((lt) => lt.id === request.leaveTypeId) || null;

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

    const balRef = doc(db, 'leave_balances', balanceDocId);
    let balSnap = null;
    if (nextStatus === 'APPROVED') {
      balSnap = await tx.get(balRef);
    }

    if (nextStatus === 'APPROVED') {
      const balData = balSnap && balSnap.exists()
        ? (balSnap.data() as Partial<LeaveBalanceRecord> & { createdAt?: string })
        : existingBal || null;
      const nextBalPayload = computeAtomicLeaveBalanceUpdate({
        request: freshReq,
        existingBalance: balData,
        leaveType,
        balanceDocId,
        actorUid: profile.uid,
        year,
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

    tx.update(reqRef, {
      status: nextStatus,
      approvedBy: profile.uid,
      updatedAt: nowIso,
      version: (freshReq.version || 1) + 1
    });
  });

  await writeAuditLog(
    profile,
    `LEAVE_${nextStatus}`,
    'LEAVE_REQUEST',
    request.id,
    'SUCCESS',
    `${request.daysRequested}d`,
    request.departmentId
  ).catch(() => {});

  return { nextStatus };
}
