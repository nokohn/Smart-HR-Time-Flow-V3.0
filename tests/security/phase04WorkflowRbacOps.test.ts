import { describe, it, expect, beforeEach } from 'vitest';
import { ROLE_ACTION_MATRIX, ROLE_MODULE_MATRIX } from '../../src/types/rbac.ts';
import type { MainModuleId, RoleTemplate } from '../../src/types/enterprise.ts';
import {
  evaluateWorkflowTransition,
  HR_VERIFICATION_MODULES,
  type ActiveDelegation,
  type WorkflowAction
} from '../../server/services/workflowEngine.ts';
import type { AuthenticatedContext } from '../../server/middleware/auth.ts';
import {
  clearSmartNoticeFeed,
  dispatchSmartNotice,
  getSmartNoticeFeedSnapshot,
  resetSmartNoticeDedupeCache,
  subscribeSmartNoticeToasts,
  updateSmartNoticeSettings
} from '../../src/utils/smartNotice.ts';
import { SELECTABLE_MODULE_ORDER } from '../../src/utils/moduleHubCatalog.ts';

function makeActor(overrides: Partial<AuthenticatedContext> = {}): AuthenticatedContext {
  return {
    uid: 'user-default',
    email: 'user@lhse.la',
    emailVerified: true,
    roleTemplate: 'DEPARTMENT_ADMIN',
    departmentId: 'DEPT-FIN',
    departmentScopes: ['DEPT-FIN'],
    canViewSensitive: false,
    status: 'ACTIVE',
    tokenVersion: 1,
    token: {
      uid: overrides.uid ?? 'user-default',
      sub: overrides.uid ?? 'user-default',
      aud: 'algebraic-lambda-2szp9',
      iss: 'https://securetoken.google.com/algebraic-lambda-2szp9',
      exp: Math.floor(Date.now() / 1000) + 3600,
      iat: Math.floor(Date.now() / 1000),
      auth_time: Math.floor(Date.now() / 1000),
      firebase: { sign_in_provider: 'password', identities: {} }
    },
    ...overrides
  };
}

describe('V3.3 Phase 04 — RBAC Matrix, Workflow Governance & Enterprise Operations', () => {
  describe('13-Role RBAC Matrix Invariants', () => {
    const ALL_ROLES: RoleTemplate[] = [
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
      'EXECUTIVE_USER',
      'AUDITOR',
      'EMPLOYEE_USER'
    ];

    it('defines complete module and action matrices for all 13 enterprise role templates', () => {
      expect(Object.keys(ROLE_MODULE_MATRIX).sort()).toEqual([...ALL_ROLES].sort());
      expect(Object.keys(ROLE_ACTION_MATRIX).sort()).toEqual([...ALL_ROLES].sort());
      for (const role of ALL_ROLES) {
        expect(ROLE_MODULE_MATRIX[role].length).toBeGreaterThan(0);
        expect(ROLE_ACTION_MATRIX[role]).toContain('VIEW');
      }
    });

    it('enforces strict least privilege for AUDITOR (VIEW + EXPORT only) and EMPLOYEE_USER', () => {
      expect(ROLE_ACTION_MATRIX.AUDITOR).toEqual(['VIEW', 'EXPORT']);
      expect(ROLE_ACTION_MATRIX.AUDITOR).not.toContain('CREATE');
      expect(ROLE_ACTION_MATRIX.AUDITOR).not.toContain('APPROVE');
      expect(ROLE_ACTION_MATRIX.AUDITOR).not.toContain('MANAGE');

      expect(ROLE_ACTION_MATRIX.EMPLOYEE_USER).not.toContain('APPROVE');
      expect(ROLE_ACTION_MATRIX.EMPLOYEE_USER).not.toContain('REJECT');
      expect(ROLE_ACTION_MATRIX.EMPLOYEE_USER).not.toContain('MANAGE');
      expect(ROLE_ACTION_MATRIX.EMPLOYEE_USER).not.toContain('VIEW_SENSITIVE');
    });

    it('restricts VIEW_SENSITIVE strictly to SUPER_ADMIN, HR_ADMIN, PAYROLL_ADMIN, and FINANCE_REVIEWER', () => {
      const sensitiveRoles = ALL_ROLES.filter((r) => ROLE_ACTION_MATRIX[r].includes('VIEW_SENSITIVE'));
      expect(sensitiveRoles.sort()).toEqual([
        'FINANCE_REVIEWER',
        'HR_ADMIN',
        'PAYROLL_ADMIN',
        'SUPER_ADMIN'
      ]);
    });

    it('ensures SUPER_ADMIN and SELECTABLE_MODULE_ORDER cover all LHSE enterprise modules', () => {
      const requiredModules: MainModuleId[] = [
        'dashboard',
        'hrm',
        'documents',
        'procurement',
        'contracts',
        'assets',
        'fleet',
        'it-office',
        'meetings',
        'lhse-meetings',
        'new-year-events',
        'imports',
        'reports',
        'admin',
        'audit',
        'access-permissions',
        'user-access',
        'security-system',
        'system-settings',
        'approvals',
        'portal'
      ];
      for (const mod of requiredModules) {
        expect(ROLE_MODULE_MATRIX.SUPER_ADMIN).toContain(mod);
        expect(SELECTABLE_MODULE_ORDER).toContain(mod);
      }
    });
  });

  describe('Workflow Engine Hardening (V33-P04-001)', () => {
    it('blocks AUDITOR on every workflow transition action even as creator or delegate', () => {
      const auditor = makeActor({
        uid: 'auditor-1',
        roleTemplate: 'AUDITOR',
        departmentId: 'DEPT-AUDIT',
        departmentScopes: ['DEPT-AUDIT']
      });
      const activeDelegation: ActiveDelegation = {
        id: 'del-1',
        delegatorUid: 'dept-head-1',
        delegateUid: 'auditor-1',
        departmentId: 'DEPT-FIN',
        startsAt: '2026-01-01T00:00:00Z',
        endsAt: '2026-12-31T23:59:59Z',
        status: 'ACTIVE'
      };
      const actions: Array<{ action: WorkflowAction; status: string }> = [
        { action: 'SUBMIT', status: 'DRAFT' },
        { action: 'REVIEW', status: 'SUBMITTED' },
        { action: 'APPROVE', status: 'SUBMITTED' },
        { action: 'REJECT', status: 'SUBMITTED' },
        { action: 'RETURN', status: 'SUBMITTED' },
        { action: 'RESUBMIT', status: 'RETURNED' },
        { action: 'CANCEL', status: 'SUBMITTED' },
        { action: 'DELEGATE', status: 'SUBMITTED' },
        { action: 'ESCALATE', status: 'SUBMITTED' },
        { action: 'COMPLETE', status: 'APPROVED' },
        { action: 'ARCHIVE', status: 'COMPLETED' }
      ];

      for (const { action, status } of actions) {
        const res = evaluateWorkflowTransition({
          module: 'DOCUMENT',
          recordId: 'doc-1',
          departmentId: 'DEPT-FIN',
          currentStatus: status,
          action,
          creatorUid: 'auditor-1',
          actor: auditor,
          delegation: activeDelegation,
          delegateTargetUid: 'someone-else',
          nowMs: Date.parse('2026-06-01T10:00:00Z')
        });
        expect(res.allowed).toBe(false);
        expect(res.code).toBe('AUDITOR_READ_ONLY');
      }
    });

    it('blocks UNASSIGNED accounts from submitting or mutating departmental workflows', () => {
      const unassigned = makeActor({
        uid: 'new-emp-1',
        roleTemplate: 'EMPLOYEE_USER',
        departmentId: 'UNASSIGNED',
        departmentScopes: []
      });
      const res = evaluateWorkflowTransition({
        module: 'LEAVE',
        recordId: 'lv-unassigned',
        departmentId: 'DEPT-FIN',
        currentStatus: 'DRAFT',
        action: 'SUBMIT',
        creatorUid: 'new-emp-1',
        actor: unassigned
      });
      expect(res.allowed).toBe(false);
      expect(res.code).toBe('UNASSIGNED_WORKFLOW_BLOCKED');
    });

    it('enforces maker-checker, duplicate approval block, cross-department isolation, and cross-domain role isolation', () => {
      const deptHeadFin = makeActor({
        uid: 'head-fin',
        roleTemplate: 'DEPARTMENT_ADMIN',
        departmentId: 'DEPT-FIN',
        departmentScopes: ['DEPT-FIN']
      });
      const fleetAdmin = makeActor({
        uid: 'fleet-1',
        roleTemplate: 'FLEET_ADMIN',
        departmentId: 'DEPT-FIN',
        departmentScopes: ['DEPT-FIN']
      });

      // Self-approval prohibited
      const selfApprove = evaluateWorkflowTransition({
        module: 'DOCUMENT',
        recordId: 'doc-self',
        departmentId: 'DEPT-FIN',
        currentStatus: 'SUBMITTED',
        action: 'APPROVE',
        creatorUid: 'head-fin',
        actor: deptHeadFin
      });
      expect(selfApprove.allowed).toBe(false);
      expect(selfApprove.code).toBe('SELF_APPROVAL_PROHIBITED');

      // Duplicate approval blocked
      const dupApprove = evaluateWorkflowTransition({
        module: 'DOCUMENT',
        recordId: 'doc-dup',
        departmentId: 'DEPT-FIN',
        currentStatus: 'IN_REVIEW',
        action: 'APPROVE',
        creatorUid: 'staff-1',
        actor: deptHeadFin,
        approvedByUids: ['head-fin'],
        requiredApprovers: 2
      });
      expect(dupApprove.allowed).toBe(false);
      expect(dupApprove.code).toBe('DUPLICATE_APPROVAL_BLOCKED');

      // Cross-department denied
      const crossDept = evaluateWorkflowTransition({
        module: 'DOCUMENT',
        recordId: 'doc-other-dept',
        departmentId: 'DEPT-IT',
        currentStatus: 'SUBMITTED',
        action: 'APPROVE',
        creatorUid: 'staff-it',
        actor: deptHeadFin
      });
      expect(crossDept.allowed).toBe(false);
      expect(crossDept.code).toBe('APPROVAL_UNAUTHORIZED');

      // Cross-domain privilege abuse denied (FLEET_ADMIN cannot approve CONTRACT)
      const crossDomain = evaluateWorkflowTransition({
        module: 'CONTRACT',
        recordId: 'ctr-1',
        departmentId: 'DEPT-FIN',
        currentStatus: 'SUBMITTED',
        action: 'APPROVE',
        creatorUid: 'staff-1',
        actor: fleetAdmin
      });
      expect(crossDomain.allowed).toBe(false);
      expect(crossDomain.code).toBe('MODULE_ROLE_UNAUTHORIZED');
    });

    it('enforces mandatory HR_REVIEW gate for HR modules and permanently blocks OVERTIME', () => {
      const deptHead = makeActor({
        uid: 'head-1',
        roleTemplate: 'DEPARTMENT_ADMIN',
        departmentId: 'DEPT-FIN',
        departmentScopes: ['DEPT-FIN']
      });
      const hrAdmin = makeActor({
        uid: 'hr-1',
        roleTemplate: 'HR_ADMIN',
        departmentId: 'DEPT-ADM',
        departmentScopes: ['DEPT-ADM', 'DEPT-FIN'],
        canViewSensitive: true
      });

      expect(HR_VERIFICATION_MODULES.has('LEAVE')).toBe(true);
      expect(HR_VERIFICATION_MODULES.has('TRANSFER')).toBe(true);

      // Step 1: Department Admin approves -> transitions to HR_REVIEW (not final APPROVED)
      const step1 = evaluateWorkflowTransition({
        module: 'LEAVE',
        recordId: 'lv-1',
        departmentId: 'DEPT-FIN',
        currentStatus: 'SUBMITTED',
        action: 'APPROVE',
        creatorUid: 'emp-1',
        actor: deptHead
      });
      expect(step1.allowed).toBe(true);
      expect(step1.nextStatus).toBe('HR_REVIEW');
      expect(step1.hrVerificationPending).toBe(true);

      // Step 2: Department Admin cannot finalize HR_REVIEW
      const blockedDeptFinal = evaluateWorkflowTransition({
        module: 'LEAVE',
        recordId: 'lv-1',
        departmentId: 'DEPT-FIN',
        currentStatus: 'HR_REVIEW',
        action: 'APPROVE',
        creatorUid: 'emp-1',
        actor: deptHead
      });
      expect(blockedDeptFinal.allowed).toBe(false);
      expect(blockedDeptFinal.code).toBe('HR_VERIFICATION_REQUIRED');

      // Step 3: HR Admin finalizes HR_REVIEW -> APPROVED
      const step2 = evaluateWorkflowTransition({
        module: 'LEAVE',
        recordId: 'lv-1',
        departmentId: 'DEPT-FIN',
        currentStatus: 'HR_REVIEW',
        action: 'APPROVE',
        creatorUid: 'emp-1',
        actor: hrAdmin,
        approvedByUids: ['head-1']
      });
      expect(step2.allowed).toBe(true);
      expect(step2.nextStatus).toBe('APPROVED');
      expect(step2.hrVerificationPending).toBe(false);

      // LHSE No-Overtime policy permanently blocks OVERTIME module
      const otBlocked = evaluateWorkflowTransition({
        module: 'OVERTIME',
        recordId: 'ot-legacy',
        departmentId: 'DEPT-FIN',
        currentStatus: 'SUBMITTED',
        action: 'APPROVE',
        creatorUid: 'emp-1',
        actor: hrAdmin
      });
      expect(otBlocked.allowed).toBe(false);
      expect(otBlocked.code).toBe('LHSE_NO_OVERTIME_POLICY');
    });

    it('enforces terminal state locks and server-verified delegation time windows', () => {
      const superAdmin = makeActor({
        uid: 'super-1',
        roleTemplate: 'SUPER_ADMIN',
        departmentId: 'DEPT-ADM',
        departmentScopes: ['DEPT-ADM', 'DEPT-FIN']
      });
      const locked = evaluateWorkflowTransition({
        module: 'PAYROLL',
        recordId: 'pr-paid',
        departmentId: 'DEPT-FIN',
        currentStatus: 'PAID',
        action: 'APPROVE',
        creatorUid: 'payroll-1',
        actor: superAdmin
      });
      expect(locked.allowed).toBe(false);
      expect(locked.code).toBe('TERMINAL_STATE_LOCKED');

      const delegateActor = makeActor({
        uid: 'delegate-emp',
        roleTemplate: 'EMPLOYEE_USER',
        departmentId: 'DEPT-FIN',
        departmentScopes: ['DEPT-FIN']
      });
      const validDelegation: ActiveDelegation = {
        id: 'del-valid',
        delegatorUid: 'head-fin',
        delegateUid: 'delegate-emp',
        departmentId: 'DEPT-FIN',
        startsAt: '2026-06-01T00:00:00Z',
        endsAt: '2026-06-10T23:59:59Z',
        status: 'ACTIVE'
      };
      const delegatedOk = evaluateWorkflowTransition({
        module: 'DOCUMENT',
        recordId: 'doc-del-1',
        departmentId: 'DEPT-FIN',
        currentStatus: 'SUBMITTED',
        action: 'APPROVE',
        creatorUid: 'other-emp',
        actor: delegateActor,
        delegation: validDelegation,
        nowMs: Date.parse('2026-06-05T12:00:00Z')
      });
      expect(delegatedOk.allowed).toBe(true);
      expect(delegatedOk.delegatedByUid).toBe('head-fin');

      const expiredDelegation = evaluateWorkflowTransition({
        module: 'DOCUMENT',
        recordId: 'doc-del-2',
        departmentId: 'DEPT-FIN',
        currentStatus: 'SUBMITTED',
        action: 'APPROVE',
        creatorUid: 'other-emp',
        actor: delegateActor,
        delegation: validDelegation,
        nowMs: Date.parse('2026-06-15T12:00:00Z')
      });
      expect(expiredDelegation.allowed).toBe(false);
      expect(expiredDelegation.code).toBe('APPROVAL_UNAUTHORIZED');
    });
  });

  describe('Notification Deduplication Hardening (V33-P04-002)', () => {
    beforeEach(() => {
      clearSmartNoticeFeed();
      resetSmartNoticeDedupeCache();
      updateSmartNoticeSettings({
        showPopup: true,
        soundEnabled: false,
        speechEnabled: false
      });
    });

    it('deduplicates interleaved bursts (A -> B -> A) within the dedupe window and prevents duplicate toast banners', () => {
      const receivedToasts: string[] = [];
      const unsub = subscribeSmartNoticeToasts((item) => {
        receivedToasts.push(item.message);
      });

      try {
        dispatchSmartNotice({
          kind: 'info',
          category: 'WORKFLOW',
          message: 'Leave request LV-101 awaiting HR review',
          playSound: false,
          speakAnnouncement: false
        });
        dispatchSmartNotice({
          kind: 'info',
          category: 'WORKFLOW',
          message: 'Purchase request PR-202 approved',
          playSound: false,
          speakAnnouncement: false
        });
        // Interleaved duplicate of notice A within 3000ms
        dispatchSmartNotice({
          kind: 'info',
          category: 'WORKFLOW',
          message: 'Leave request LV-101 awaiting HR review',
          playSound: false,
          speakAnnouncement: false
        });

        expect(getSmartNoticeFeedSnapshot()).toHaveLength(2);
        expect(receivedToasts).toEqual([
          'Leave request LV-101 awaiting HR review',
          'Purchase request PR-202 approved'
        ]);
      } finally {
        unsub();
      }
    });

    it('supports explicit dedupeKey deduplication across differently formatted messages for the same event', () => {
      dispatchSmartNotice({
        kind: 'success',
        category: 'LEAVE',
        message: 'Approved LV-303',
        dedupeKey: 'leave:LV-303:APPROVED',
        playSound: false,
        speakAnnouncement: false
      });
      dispatchSmartNotice({
        kind: 'success',
        category: 'LEAVE',
        message: 'Leave LV-303 has been approved (sync)',
        dedupeKey: 'leave:LV-303:APPROVED',
        playSound: false,
        speakAnnouncement: false
      });

      expect(getSmartNoticeFeedSnapshot()).toHaveLength(1);
      expect(getSmartNoticeFeedSnapshot()[0]?.message).toBe('Approved LV-303');
    });
  });
});
