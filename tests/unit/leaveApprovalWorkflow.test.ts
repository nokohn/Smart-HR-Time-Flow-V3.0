import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildLeaveProgressSteps,
  evaluateLeaveApprovalGuard,
  isOwnLeaveRequest,
  resolveLineSupervisorForLeave
} from '../../src/utils/leaveApprovalWorkflow';
import type {
  EmployeeRecord,
  LeaveRequestRecord,
  OrganizationalUnit,
  ReportingRelationship,
  UserProfile
} from '../../src/types/enterprise';

function makeUser(overrides: Partial<UserProfile> = {}): UserProfile {
  return {
    uid: 'u-staff',
    organizationId: 'LHSE',
    departmentId: 'DEPT_ENG',
    category: 'USER',
    roleTemplate: 'EMPLOYEE_USER',
    displayName: 'Somchai',
    email: 'somchai@lhse.la',
    departmentScopes: ['DEPT_ENG'],
    allowedModules: ['hub', 'hrm', 'portal'],
    canViewSensitive: false,
    status: 'ACTIVE',
    tokenVersion: 1,
    mfaEnforced: false,
    createdAt: '2026-01-01T00:00:00Z',
    version: 1,
    ...overrides
  };
}

function makeEmp(overrides: Partial<EmployeeRecord> = {}): EmployeeRecord {
  return {
    id: 'emp-staff',
    employeeCode: 'LHSE-101',
    organizationId: 'LHSE',
    departmentId: 'DEPT_ENG',
    unitType: 'DEPARTMENT',
    fullNameLo: 'ທ້າວ ສົມຊາຍ',
    fullNameEn: 'Somchai',
    email: 'somchai@lhse.la',
    jobPositionTitle: 'ວິຊາການໄຟຟ້າ',
    employmentStatus: 'ACTIVE',
    accountStatus: 'ACTIVE',
    linkedUserId: 'u-staff',
    status: 'ACTIVE',
    createdAt: '2026-01-01T00:00:00Z',
    createdBy: 'u-hr',
    version: 1,
    ...overrides
  };
}

function makeLeave(overrides: Partial<LeaveRequestRecord> = {}): LeaveRequestRecord {
  return {
    id: 'lr-001',
    organizationId: 'LHSE',
    departmentId: 'DEPT_ENG',
    employeeId: 'emp-staff',
    leaveTypeId: 'lt-annual',
    startDate: '2026-06-10',
    endDate: '2026-06-12',
    daysRequested: 3,
    isPartialDay: false,
    reason: 'ພັກຜ່ອນຄອບຄົວ',
    status: 'SUBMITTED',
    createdAt: '2026-06-01T08:00:00Z',
    createdBy: 'u-staff',
    version: 1,
    ...overrides
  };
}

describe('Leave Approval Line-of-Command, Zero Self-Approval & Step-by-Step Progress', () => {
  const empStaff = makeEmp();
  const empHead = makeEmp({
    id: 'emp-head',
    employeeCode: 'LHSE-010',
    fullNameLo: 'ທ່ານ ບຸນມີ (ຫົວໜ້າພະແນກ)',
    fullNameEn: 'Bounmee (Dept Head)',
    email: 'head@lhse.la',
    jobPositionTitle: 'ຫົວໜ້າພະແນກວິສະວະກຳ',
    linkedUserId: 'u-head'
  });
  const empDirector = makeEmp({
    id: 'emp-bod',
    employeeCode: 'LHSE-001',
    departmentId: 'BOD',
    unitType: 'EXECUTIVE_MANAGEMENT',
    fullNameLo: 'ທ່ານ ຜູ້ອຳນວຍການໃຫຍ່',
    fullNameEn: 'Managing Director',
    email: 'ceo@lhse.la',
    jobPositionTitle: 'ຜູ້ອຳນວຍການໃຫຍ່',
    linkedUserId: 'u-bod'
  });

  const employees = [empStaff, empHead, empDirector];

  const units: OrganizationalUnit[] = [
    {
      id: 'unit-bod',
      organizationId: 'LHSE',
      departmentId: 'BOD',
      code: 'BOD',
      unitType: 'EXECUTIVE_MANAGEMENT',
      isProvisionalCode: false,
      approvalStatus: 'APPROVED',
      nameLo: 'ຄະນະອຳນວຍການ',
      nameEn: 'Board of Directors',
      managerEmployeeId: 'emp-bod',
      status: 'ACTIVE',
      createdAt: '2026-01-01T00:00:00Z',
      createdBy: 'u-hr',
      version: 1
    },
    {
      id: 'unit-eng',
      organizationId: 'LHSE',
      departmentId: 'DEPT_ENG',
      code: 'ENG',
      unitType: 'DEPARTMENT',
      isProvisionalCode: false,
      approvalStatus: 'APPROVED',
      nameLo: 'ພະແນກວິສະວະກຳ',
      nameEn: 'Engineering',
      parentUnitId: 'unit-bod',
      managerEmployeeId: 'emp-head',
      status: 'ACTIVE',
      createdAt: '2026-01-01T00:00:00Z',
      createdBy: 'u-hr',
      version: 1
    }
  ];

  const relationships: ReportingRelationship[] = [
    {
      id: 'rel-eng-bod',
      organizationId: 'LHSE',
      departmentId: 'DEPT_ENG',
      unitId: 'unit-eng',
      reportsToUnitId: 'unit-bod',
      effectiveDate: '2026-01-01',
      approvalStatus: 'APPROVED',
      status: 'ACTIVE',
      createdAt: '2026-01-01T00:00:00Z',
      createdBy: 'u-hr',
      version: 1
    }
  ];

  it('strictly blocks self-approval across ALL roles (including SUPER_ADMIN and HR_ADMIN), both by createdBy and employeeId', () => {
    const reqBySuper = makeLeave({ employeeId: 'emp-head', createdBy: 'u-head' });
    const superAdminSelf = makeUser({ uid: 'u-head', roleTemplate: 'SUPER_ADMIN', email: 'head@lhse.la' });
    expect(isOwnLeaveRequest(reqBySuper, superAdminSelf, employees)).toBe(true);

    const guardSelf = evaluateLeaveApprovalGuard({
      request: reqBySuper,
      profile: superAdminSelf,
      employees,
      units,
      relationships
    });
    expect(guardSelf.isSelfRequest).toBe(true);
    expect(guardSelf.canApprove).toBe(false);
    expect(guardSelf.canReturnOrReject).toBe(false);

    // Even if HR filed the leave on behalf of emp-head (different createdBy), emp-head STILL cannot approve their own leave!
    const filedByOther = makeLeave({ employeeId: 'emp-head', createdBy: 'u-hr-clerk' });
    const headUser = makeUser({ uid: 'u-head', roleTemplate: 'DEPARTMENT_ADMIN', email: 'head@lhse.la' });
    expect(isOwnLeaveRequest(filedByOther, headUser, employees)).toBe(true);
    const guardFiledByOther = evaluateLeaveApprovalGuard({
      request: filedByOther,
      profile: headUser,
      employees,
      units,
      relationships
    });
    expect(guardFiledByOther.isSelfRequest).toBe(true);
    expect(guardFiledByOther.canApprove).toBe(false);
  });

  it('resolves direct department manager for staff and walks UP reporting line when department head requests leave', () => {
    const staffLeave = makeLeave({ employeeId: 'emp-staff', createdBy: 'u-staff' });
    const supForStaff = resolveLineSupervisorForLeave(staffLeave, employees, units, relationships);
    expect(supForStaff.supervisorEmployee?.id).toBe('emp-head');
    expect(supForStaff.escalatedToUpperLine).toBe(false);

    // When Department Head requests leave, supervisor must escalate UP to Managing Director (never themselves!)
    const headLeave = makeLeave({ employeeId: 'emp-head', createdBy: 'u-head' });
    const supForHead = resolveLineSupervisorForLeave(headLeave, employees, units, relationships);
    expect(supForHead.supervisorEmployee?.id).toBe('emp-bod');
    expect(supForHead.escalatedToUpperLine).toBe(true);
  });

  it('enforces step-by-step approval order: Step 2 Line Supervisor -> Step 3 HR Verification -> Step 4 Approved', () => {
    const deptHead = makeUser({ uid: 'u-head', roleTemplate: 'DEPARTMENT_ADMIN', departmentId: 'DEPT_ENG', email: 'head@lhse.la' });
    const hrAdmin = makeUser({ uid: 'u-hr', roleTemplate: 'HR_ADMIN', departmentId: 'DEPT_HR', departmentScopes: ['ALL'], email: 'hr@lhse.la' });

    // Stage 2: SUBMITTED — Line Supervisor can approve to send to HR; HR waits for Line Supervisor first on non-HR dept
    const submittedLeave = makeLeave({ status: 'SUBMITTED' });
    const headGuardStep2 = evaluateLeaveApprovalGuard({ request: submittedLeave, profile: deptHead, employees, units, relationships });
    expect(headGuardStep2.canApprove).toBe(true);
    expect(headGuardStep2.isLineSupervisorStep).toBe(true);

    const hrGuardStep2 = evaluateLeaveApprovalGuard({ request: submittedLeave, profile: hrAdmin, employees, units, relationships });
    expect(hrGuardStep2.canApprove).toBe(false);
    expect(hrGuardStep2.blockedReasonLo).toContain('ຂັ້ນ 2');

    // Stage 3: HR_REVIEW — Line Supervisor waits; HR_ADMIN can finalize approval
    const hrReviewLeave = makeLeave({ status: 'HR_REVIEW', approvedByUids: ['u-head'] });
    const headGuardStep3 = evaluateLeaveApprovalGuard({ request: hrReviewLeave, profile: deptHead, employees, units, relationships });
    expect(headGuardStep3.canApprove).toBe(false);

    const hrGuardStep3 = evaluateLeaveApprovalGuard({ request: hrReviewLeave, profile: hrAdmin, employees, units, relationships });
    expect(hrGuardStep3.canApprove).toBe(true);
    expect(hrGuardStep3.isHrVerificationStep).toBe(true);
  });

  it('builds accurate 4-step progress models across all leave lifecycle statuses', () => {
    const sub = buildLeaveProgressSteps({ request: makeLeave({ status: 'SUBMITTED' }), employees, units, relationships });
    expect(sub.steps.map((s) => s.state)).toEqual(['done', 'current', 'upcoming', 'upcoming']);
    expect(sub.completedCount).toBe(1);

    const hrRev = buildLeaveProgressSteps({ request: makeLeave({ status: 'HR_REVIEW' }), employees, units, relationships });
    expect(hrRev.steps.map((s) => s.state)).toEqual(['done', 'done', 'current', 'upcoming']);
    expect(hrRev.completedCount).toBe(2);

    const app = buildLeaveProgressSteps({ request: makeLeave({ status: 'APPROVED' }), employees, units, relationships });
    expect(app.steps.map((s) => s.state)).toEqual(['done', 'done', 'done', 'done']);
    expect(app.percentComplete).toBe(100);

    const retByHr = buildLeaveProgressSteps({
      request: makeLeave({ status: 'RETURNED', approvedByUids: ['u-head'] }),
      employees,
      units,
      relationships
    });
    expect(retByHr.steps.map((s) => s.state)).toEqual(['done', 'done', 'returned', 'upcoming']);
  });

  it('verifies firestore.rules blocks self-approval on both createdBy and employeeId', () => {
    const rules = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf8');
    expect(rules).toContain('cur.createdBy != request.auth.uid');
    expect(rules).toContain('cur.employeeId != request.auth.uid');
  });
});
