import type { AuthenticatedContext } from '../middleware/auth.ts';
import { authorizeDepartment } from '../middleware/auth.ts';
import { recordSecurityEvent } from '../security/securityAuditTrail.ts';

export type WorkflowAction =
  | 'SUBMIT'
  | 'REVIEW'
  | 'APPROVE'
  | 'REJECT'
  | 'RETURN'
  | 'RESUBMIT'
  | 'CANCEL'
  | 'DELEGATE'
  | 'ESCALATE'
  | 'COMPLETE'
  | 'ARCHIVE';

export type WorkflowModule =
  | 'LEAVE'
  | 'TRANSFER'
  | 'DOCUMENT'
  | 'PROCUREMENT'
  | 'CONTRACT'
  | 'FLEET'
  | 'PAYROLL'
  | 'BUSINESS_TRIP'
  | 'BENEFIT'
  | 'KPI'
  | 'ATTENDANCE_CORRECTION'
  | 'OVERTIME';

export interface ActiveDelegation {
  id: string;
  delegatorUid: string;
  delegateUid: string;
  departmentId: string;
  startsAt: string;
  endsAt: string;
  status: 'ACTIVE' | 'REVOKED' | 'EXPIRED';
}

export interface WorkflowTransitionInput {
  module: WorkflowModule;
  recordId: string;
  departmentId: string;
  currentStatus: string;
  action: WorkflowAction;
  creatorUid: string;
  actor: AuthenticatedContext;
  approvedByUids?: string[];
  requiredApprovers?: number;
  delegation?: ActiveDelegation | null;
  delegateTargetUid?: string;
  escalateToRole?: string;
  reason?: string;
  nowMs?: number;
}

export interface WorkflowTransitionResult {
  allowed: boolean;
  code: string;
  nextStatus?: string;
  nextApprovedByUids?: string[];
  delegatedByUid?: string;
  escalatedToRole?: string;
  hrVerificationPending?: boolean;
  error?: string;
  serverTimestampUtc: string;
}

export const HR_VERIFICATION_MODULES: ReadonlySet<WorkflowModule> = new Set<WorkflowModule>([
  'LEAVE',
  'TRANSFER',
  'ATTENDANCE_CORRECTION',
  'KPI',
  'BENEFIT',
  'BUSINESS_TRIP'
]);

export const HR_VERIFIER_ROLES: ReadonlySet<string> = new Set<string>([
  'SUPER_ADMIN',
  'HR_ADMIN'
]);

const TERMINAL_STATUSES = new Set([
  'COMPLETED',
  'ARCHIVED',
  'CLOSED',
  'CANCELLED',
  'PAID',
  'LOCKED',
  'REJECTED',
  'DISPOSED'
]);

const REVIEW_APPROVE_ROLES = new Set([
  'SUPER_ADMIN',
  'HR_ADMIN',
  'DEPARTMENT_ADMIN',
  'PAYROLL_ADMIN',
  'DOCUMENT_ADMIN',
  'PROCUREMENT_ADMIN',
  'CONTRACT_ADMIN',
  'ASSET_ADMIN',
  'FLEET_ADMIN',
  'FINANCE_REVIEWER',
  'EXECUTIVE_USER'
]);

// Domain-specific approver role matrix (prevents cross-domain privilege abuse e.g. FLEET_ADMIN approving CONTRACT/LEAVE)
const MODULE_APPROVER_ROLES: Record<Exclude<WorkflowModule, 'OVERTIME'>, Set<string>> = {
  LEAVE: new Set(['SUPER_ADMIN', 'HR_ADMIN', 'DEPARTMENT_ADMIN', 'EXECUTIVE_USER']),
  TRANSFER: new Set(['SUPER_ADMIN', 'HR_ADMIN', 'DEPARTMENT_ADMIN', 'EXECUTIVE_USER']),
  ATTENDANCE_CORRECTION: new Set(['SUPER_ADMIN', 'HR_ADMIN', 'DEPARTMENT_ADMIN']),
  KPI: new Set(['SUPER_ADMIN', 'HR_ADMIN', 'DEPARTMENT_ADMIN', 'EXECUTIVE_USER']),
  BENEFIT: new Set(['SUPER_ADMIN', 'HR_ADMIN', 'DEPARTMENT_ADMIN', 'FINANCE_REVIEWER', 'EXECUTIVE_USER']),
  BUSINESS_TRIP: new Set(['SUPER_ADMIN', 'HR_ADMIN', 'DEPARTMENT_ADMIN', 'PAYROLL_ADMIN', 'FINANCE_REVIEWER', 'EXECUTIVE_USER']),
  PAYROLL: new Set(['SUPER_ADMIN', 'PAYROLL_ADMIN', 'FINANCE_REVIEWER']),
  DOCUMENT: new Set(['SUPER_ADMIN', 'HR_ADMIN', 'DEPARTMENT_ADMIN', 'DOCUMENT_ADMIN', 'EXECUTIVE_USER']),
  PROCUREMENT: new Set(['SUPER_ADMIN', 'HR_ADMIN', 'DEPARTMENT_ADMIN', 'PROCUREMENT_ADMIN', 'FINANCE_REVIEWER', 'EXECUTIVE_USER']),
  CONTRACT: new Set(['SUPER_ADMIN', 'HR_ADMIN', 'DEPARTMENT_ADMIN', 'CONTRACT_ADMIN', 'PROCUREMENT_ADMIN', 'FINANCE_REVIEWER', 'EXECUTIVE_USER']),
  FLEET: new Set(['SUPER_ADMIN', 'HR_ADMIN', 'DEPARTMENT_ADMIN', 'FLEET_ADMIN', 'EXECUTIVE_USER'])
};

const ALLOWED_FROM_STATES: Record<WorkflowAction, Set<string>> = {
  SUBMIT: new Set(['DRAFT', 'CALCULATED']),
  REVIEW: new Set(['SUBMITTED', 'REGISTERED', 'ASSIGNED', 'DEPARTMENT_REVIEW', 'HR_REVIEW', 'FINANCE_REVIEW', 'BUDGET_REVIEW', 'FLEET_REVIEW', 'SUPERVISOR_REVIEW', 'SELF_ASSESSED']),
  APPROVE: new Set(['SUBMITTED', 'REGISTERED', 'IN_REVIEW', 'DEPARTMENT_REVIEW', 'HR_REVIEW', 'FINANCE_REVIEW', 'BUDGET_REVIEW', 'FLEET_REVIEW', 'FROM_DEPT_REVIEW', 'TO_DEPT_REVIEW', 'SUPERVISOR_REVIEW', 'CALCULATED']),
  REJECT: new Set(['SUBMITTED', 'REGISTERED', 'IN_REVIEW', 'DEPARTMENT_REVIEW', 'HR_REVIEW', 'FINANCE_REVIEW', 'BUDGET_REVIEW', 'FLEET_REVIEW', 'FROM_DEPT_REVIEW', 'TO_DEPT_REVIEW', 'SUPERVISOR_REVIEW']),
  RETURN: new Set(['SUBMITTED', 'REGISTERED', 'IN_REVIEW', 'DEPARTMENT_REVIEW', 'HR_REVIEW', 'FINANCE_REVIEW', 'BUDGET_REVIEW', 'FLEET_REVIEW', 'SUPERVISOR_REVIEW']),
  RESUBMIT: new Set(['RETURNED', 'DRAFT']),
  CANCEL: new Set(['DRAFT', 'SUBMITTED', 'RETURNED', 'IN_REVIEW', 'DEPARTMENT_REVIEW', 'HR_REVIEW', 'FLEET_REVIEW']),
  DELEGATE: new Set(['SUBMITTED', 'REGISTERED', 'IN_REVIEW', 'DEPARTMENT_REVIEW', 'HR_REVIEW', 'FINANCE_REVIEW', 'BUDGET_REVIEW', 'FLEET_REVIEW']),
  ESCALATE: new Set(['SUBMITTED', 'REGISTERED', 'IN_REVIEW', 'DEPARTMENT_REVIEW', 'HR_REVIEW', 'FINANCE_REVIEW', 'BUDGET_REVIEW', 'FLEET_REVIEW']),
  COMPLETE: new Set(['APPROVED', 'IN_PROGRESS', 'DISPATCHED', 'VEHICLE_ASSIGNED', 'FULLY_RECEIVED', 'RETURNED', 'RELEASED']),
  ARCHIVE: new Set(['APPROVED', 'COMPLETED', 'CLOSED', 'CANCELLED', 'REJECTED', 'EXPIRED', 'DISPATCHED'])
};

function isDelegationValid(
  delegation: ActiveDelegation | null | undefined,
  actorUid: string,
  creatorUid: string,
  departmentId: string,
  nowMs: number
): boolean {
  if (!delegation || delegation.status !== 'ACTIVE') return false;
  if (delegation.delegateUid !== actorUid) return false;
  if (delegation.delegatorUid === creatorUid || delegation.delegateUid === creatorUid) return false;
  if (delegation.departmentId !== 'ALL' && delegation.departmentId !== departmentId) return false;
  const startMs = Date.parse(delegation.startsAt);
  const endMs = Date.parse(delegation.endsAt);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) return false;
  return nowMs >= startMs && nowMs <= endMs;
}

export function evaluateWorkflowTransition(input: WorkflowTransitionInput): WorkflowTransitionResult {
  const nowMs = input.nowMs ?? Date.now();
  const serverTimestampUtc = new Date(nowMs).toISOString();

  const deny = (code: string, error: string): WorkflowTransitionResult => {
    recordSecurityEvent({
      category: 'WORKFLOW',
      action: `${input.module}_${input.action}_DENIED`,
      outcome: 'DENIED',
      actorUid: input.actor.uid,
      departmentId: input.departmentId,
      detail: `${code} (${input.recordId}): ${error}`
    });
    return { allowed: false, code, error, serverTimestampUtc };
  };

  // 1. LHSE No-Overtime Policy: strictly prohibit all overtime workflow transitions
  if (input.module === 'OVERTIME') {
    return deny(
      'LHSE_NO_OVERTIME_POLICY',
      'LHSE policy prohibits overtime requests and approvals. Historical records remain read-only.'
    );
  }

  // 2. Account status check
  if (input.actor.status !== 'ACTIVE') {
    return deny('ACCOUNT_INACTIVE', 'Account is not active');
  }

  // 2b. V3.3 Phase 04 (V33-P04-001): AUDITOR is strictly read-only (VIEW + EXPORT only) and cannot mutate workflows
  if (input.actor.roleTemplate === 'AUDITOR') {
    return deny(
      'AUDITOR_READ_ONLY',
      'AUDITOR role is strictly read-only and cannot perform workflow transitions or mutations'
    );
  }

  // 2c. V3.3 Phase 04 (V33-P04-001): UNASSIGNED accounts cannot submit or mutate departmental workflows
  if (input.actor.departmentId === 'UNASSIGNED') {
    return deny(
      'UNASSIGNED_WORKFLOW_BLOCKED',
      'UNASSIGNED accounts cannot initiate or modify departmental workflows until assigned by HR/Admin'
    );
  }

  // 3. Terminal state lock (no modifying completed/archived/closed/locked/paid/cancelled records except ARCHIVE from COMPLETED/CLOSED/REJECTED/CANCELLED)
  if (TERMINAL_STATUSES.has(input.currentStatus)) {
    const canArchiveCompleted =
      input.action === 'ARCHIVE' &&
      ['COMPLETED', 'CLOSED', 'CANCELLED', 'REJECTED'].includes(input.currentStatus) &&
      ['SUPER_ADMIN', 'HR_ADMIN', 'DOCUMENT_ADMIN'].includes(input.actor.roleTemplate);
    if (!canArchiveCompleted) {
      return deny(
        'TERMINAL_STATE_LOCKED',
        `Cannot perform ${input.action} on terminal state ${input.currentStatus}`
      );
    }
  }

  // 4. Transition graph enforcement (prevent skipping mandatory states)
  const validSourceStates = ALLOWED_FROM_STATES[input.action];
  if (!validSourceStates || !validSourceStates.has(input.currentStatus)) {
    return deny(
      'INVALID_STATE_TRANSITION',
      `Action ${input.action} is not permitted from state ${input.currentStatus}`
    );
  }

  const isCreator = input.creatorUid === input.actor.uid;
  const hasValidDelegation = isDelegationValid(
    input.delegation,
    input.actor.uid,
    input.creatorUid,
    input.departmentId,
    nowMs
  );
  const inDeptScope = authorizeDepartment(input.departmentId, input.actor);
  const hasApproverRole = REVIEW_APPROVE_ROLES.has(input.actor.roleTemplate);

  // 5. Action-specific authorization & maker-checker rules
  if (input.action === 'SUBMIT' || input.action === 'RESUBMIT') {
    if (!isCreator && !['SUPER_ADMIN', 'HR_ADMIN'].includes(input.actor.roleTemplate)) {
      return deny('SUBMITTER_MISMATCH', 'Only the record creator or HR/Super Admin may submit or resubmit');
    }
    recordSecurityEvent({
      category: 'WORKFLOW',
      action: `${input.module}_${input.action}`,
      outcome: 'ALLOWED',
      actorUid: input.actor.uid,
      departmentId: input.departmentId,
      detail: `${input.recordId}: ${input.currentStatus} -> SUBMITTED`
    });
    return { allowed: true, code: 'OK', nextStatus: 'SUBMITTED', serverTimestampUtc };
  }

  if (input.action === 'CANCEL') {
    if (!isCreator && !['SUPER_ADMIN', 'HR_ADMIN'].includes(input.actor.roleTemplate)) {
      return deny('CANCEL_UNAUTHORIZED', 'Only the creator or HR/Super Admin may cancel');
    }
    return { allowed: true, code: 'OK', nextStatus: 'CANCELLED', serverTimestampUtc };
  }

  if (input.action === 'DELEGATE') {
    if (!hasApproverRole || !inDeptScope) {
      return deny('DELEGATE_UNAUTHORIZED', 'Unauthorized delegation attempt');
    }
    if (!input.delegateTargetUid || input.delegateTargetUid === input.creatorUid || input.delegateTargetUid === input.actor.uid) {
      return deny('INVALID_DELEGATE_TARGET', 'Cannot delegate to record creator or self');
    }
    return {
      allowed: true,
      code: 'OK',
      nextStatus: input.currentStatus,
      delegatedByUid: input.actor.uid,
      serverTimestampUtc
    };
  }

  if (input.action === 'ESCALATE') {
    if ((!hasApproverRole && !isCreator) || (!inDeptScope && !isCreator)) {
      return deny('ESCALATE_UNAUTHORIZED', 'Unauthorized escalation attempt');
    }
    return {
      allowed: true,
      code: 'OK',
      nextStatus: 'IN_REVIEW',
      escalatedToRole: input.escalateToRole || 'EXECUTIVE_USER',
      serverTimestampUtc
    };
  }

  // Review / Approve / Reject / Return / Complete / Archive require approver role + department scope (or active delegation)
  if (!hasValidDelegation && (!hasApproverRole || !inDeptScope)) {
    return deny(
      'APPROVAL_UNAUTHORIZED',
      `Role ${input.actor.roleTemplate} is not authorized for ${input.action} in department ${input.departmentId}`
    );
  }

  // Payroll strict authorization guard
  if (
    input.module === 'PAYROLL' &&
    !['SUPER_ADMIN', 'PAYROLL_ADMIN', 'FINANCE_REVIEWER'].includes(input.actor.roleTemplate)
  ) {
    return deny('PAYROLL_ROLE_REQUIRED', 'Payroll transitions require PAYROLL_ADMIN, FINANCE_REVIEWER, or SUPER_ADMIN');
  }

  // Domain-specific role authorization guard (applies unless acting under an active server-verified delegation)
  const allowedModuleRoles = MODULE_APPROVER_ROLES[input.module];
  if (!hasValidDelegation && allowedModuleRoles && !allowedModuleRoles.has(input.actor.roleTemplate)) {
    return deny(
      'MODULE_ROLE_UNAUTHORIZED',
      `Role ${input.actor.roleTemplate} is not authorized to ${input.action} ${input.module} workflows`
    );
  }

  // Strict maker-checker: prevent self-approval / self-review / self-rejection
  if (
    ['REVIEW', 'APPROVE', 'REJECT', 'RETURN'].includes(input.action) &&
    isCreator
  ) {
    return deny('SELF_APPROVAL_PROHIBITED', 'Maker-checker violation: creator cannot review or approve own request');
  }

  const existingApprovers = Array.from(new Set(input.approvedByUids || []));

  if (input.action === 'APPROVE') {
    if (existingApprovers.includes(input.actor.uid)) {
      return deny('DUPLICATE_APPROVAL_BLOCKED', 'Actor has already approved this record');
    }
    const nextApprovers = [...existingApprovers, input.actor.uid];

    // Mandatory HR verification gate for HR-related workflows (Leave, Transfer, Attendance Correction, KPI, Benefit, Business Trip)
    if (HR_VERIFICATION_MODULES.has(input.module) && !HR_VERIFIER_ROLES.has(input.actor.roleTemplate)) {
      if (input.currentStatus === 'HR_REVIEW') {
        return deny(
          'HR_VERIFICATION_REQUIRED',
          `HR workflow (${input.module}) is awaiting final verification by HR_ADMIN or SUPER_ADMIN`
        );
      }
      recordSecurityEvent({
        category: 'WORKFLOW',
        action: `${input.module}_APPROVE_PENDING_HR`,
        outcome: 'ALLOWED',
        actorUid: input.actor.uid,
        departmentId: input.departmentId,
        detail: `${input.recordId}: ${input.currentStatus} -> HR_REVIEW (awaiting HR confirmation)`
      });
      return {
        allowed: true,
        code: 'OK',
        nextStatus: 'HR_REVIEW',
        nextApprovedByUids: nextApprovers,
        hrVerificationPending: true,
        delegatedByUid: hasValidDelegation ? input.delegation?.delegatorUid : undefined,
        serverTimestampUtc
      };
    }

    const requiredApprovers = Math.max(1, Math.min(5, Math.round(input.requiredApprovers ?? 1)));
    const nextStatus = nextApprovers.length >= requiredApprovers ? 'APPROVED' : 'IN_REVIEW';

    recordSecurityEvent({
      category: 'WORKFLOW',
      action: `${input.module}_APPROVE`,
      outcome: 'ALLOWED',
      actorUid: input.actor.uid,
      departmentId: input.departmentId,
      detail: `${input.recordId}: ${input.currentStatus} -> ${nextStatus} (${nextApprovers.length}/${requiredApprovers})`
    });

    return {
      allowed: true,
      code: 'OK',
      nextStatus,
      nextApprovedByUids: nextApprovers,
      hrVerificationPending: false,
      delegatedByUid: hasValidDelegation ? input.delegation?.delegatorUid : undefined,
      serverTimestampUtc
    };
  }

  const statusMap: Record<'REVIEW' | 'REJECT' | 'RETURN' | 'COMPLETE' | 'ARCHIVE', string> = {
    REVIEW: 'IN_REVIEW',
    REJECT: 'REJECTED',
    RETURN: 'RETURNED',
    COMPLETE: 'COMPLETED',
    ARCHIVE: 'ARCHIVED'
  };

  const nextStatus = statusMap[input.action as keyof typeof statusMap];
  recordSecurityEvent({
    category: 'WORKFLOW',
    action: `${input.module}_${input.action}`,
    outcome: 'ALLOWED',
    actorUid: input.actor.uid,
    departmentId: input.departmentId,
    detail: `${input.recordId}: ${input.currentStatus} -> ${nextStatus}`
  });

  return {
    allowed: true,
    code: 'OK',
    nextStatus,
    delegatedByUid: hasValidDelegation ? input.delegation?.delegatorUid : undefined,
    serverTimestampUtc
  };
}
