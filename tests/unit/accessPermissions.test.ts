import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { DecodedIdToken } from 'firebase-admin/auth';
import {
  buildUnifiedEmployeeAccessRows,
  classifyEmployeePositionAccess,
  computeAccessCoverageSummary,
  DEFAULT_HR_WORKFLOW_SCOPE,
  isHrVerifierRole,
  resolveCategoryForRole
} from '../../src/utils/accessPermissions';
import { evaluateWorkflowTransition, HR_VERIFICATION_MODULES } from '../../server/services/workflowEngine';
import type { AuthenticatedContext } from '../../server/middleware/auth';
import type {
  EmployeeAccessPermissionRecord,
  EmployeeRecord,
  JobPosition,
  OrganizationalUnit,
  UserProfile
} from '../../src/types/enterprise';

function makeActor(overrides: Partial<AuthenticatedContext> = {}): AuthenticatedContext {
  const uid = overrides.uid ?? 'actor-default';
  return {
    uid,
    email: 'actor@lhse.la',
    emailVerified: true,
    roleTemplate: 'DEPARTMENT_ADMIN',
    departmentId: 'DEPT_ENG',
    departmentScopes: ['DEPT_ENG'],
    canViewSensitive: false,
    status: 'ACTIVE',
    token: { uid } as DecodedIdToken,
    ...overrides
  };
}

function makeEmployee(overrides: Partial<EmployeeRecord> = {}): EmployeeRecord {
  return {
    id: 'emp-001',
    organizationId: 'LHSE',
    departmentId: 'DEPT_ENG',
    employeeCode: 'LHSE-001',
    fullNameLo: 'ທ້າວ ສົມຊາຍ ພົມມະວົງ',
    fullNameEn: 'Somchai Phommavong',
    gender: 'MALE',
    unitType: 'DEPARTMENT',
    jobPositionTitle: 'ວິຊາການໄຟຟ້າ',
    employmentStatus: 'ACTIVE',
    accountStatus: 'ACCOUNT_PENDING',
    hireDate: '2023-01-10',
    email: 'somchai@lhse.la',
    status: 'ACTIVE',
    createdAt: '2026-01-01T00:00:00Z',
    createdBy: 'u-hr',
    version: 1,
    ...overrides
  };
}

describe('Access Permissions Module — Position Classification & Registry Coverage', () => {
  const units: OrganizationalUnit[] = [
    {
      id: 'unit-bod',
      organizationId: 'LHSE',
      departmentId: 'BOD',
      code: 'BOD',
      nameLo: 'ຄະນະອຳນວຍການ',
      nameEn: 'Board of Directors',
      unitType: 'EXECUTIVE_MANAGEMENT',
      isProvisionalCode: false,
      approvalStatus: 'APPROVED',
      status: 'ACTIVE',
      createdAt: '2026-01-01T00:00:00Z',
      createdBy: 'u-hr',
      version: 1
    },
    {
      id: 'unit-hr',
      organizationId: 'LHSE',
      departmentId: 'DEPT_HR',
      code: 'HR',
      nameLo: 'ພະແນກຈັດຕັ້ງ-ບຸກຄະລາກອນ',
      nameEn: 'HR & Organization',
      unitType: 'DEPARTMENT',
      isProvisionalCode: false,
      approvalStatus: 'APPROVED',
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
      nameLo: 'ພະແນກວິສະວະກຳ',
      nameEn: 'Engineering Department',
      unitType: 'DEPARTMENT',
      isProvisionalCode: false,
      approvalStatus: 'APPROVED',
      status: 'ACTIVE',
      createdAt: '2026-01-01T00:00:00Z',
      createdBy: 'u-hr',
      version: 1
    }
  ];

  const positions: JobPosition[] = [
    {
      id: 'pos-hr',
      organizationId: 'LHSE',
      departmentId: 'DEPT_HR',
      code: 'HR-MGR',
      titleLo: 'ຫົວໜ້າພະແນກບຸກຄະລາກອນ',
      titleEn: 'HR Manager',
      levelCode: 'M2',
      status: 'ACTIVE',
      createdAt: '2026-01-01T00:00:00Z',
      createdBy: 'u-hr',
      version: 1
    },
    {
      id: 'pos-head',
      organizationId: 'LHSE',
      departmentId: 'DEPT_ENG',
      code: 'ENG-HEAD',
      titleLo: 'ຫົວໜ້າພະແນກວິສະວະກຳ',
      titleEn: 'Department Head',
      levelCode: 'M2',
      status: 'ACTIVE',
      createdAt: '2026-01-01T00:00:00Z',
      createdBy: 'u-hr',
      version: 1
    },
    {
      id: 'pos-staff',
      organizationId: 'LHSE',
      departmentId: 'DEPT_ENG',
      code: 'ENG-STF',
      titleLo: 'ວິຊາການໄຟຟ້າ',
      titleEn: 'Electrical Specialist',
      levelCode: 'S1',
      status: 'ACTIVE',
      createdAt: '2026-01-01T00:00:00Z',
      createdBy: 'u-hr',
      version: 1
    }
  ];

  it('classifies HR positions as ADMIN / HR_ADMIN with sensitive & HR verifier capabilities', () => {
    const rec = classifyEmployeePositionAccess(
      { departmentId: 'DEPT_HR', unitType: 'DEPARTMENT', jobPositionTitle: 'ຫົວໜ້າພະແນກບຸກຄະລາກອນ', positionId: 'pos-hr' },
      positions,
      units
    );
    expect(rec.accessTier).toBe('ADMIN');
    expect(rec.roleTemplate).toBe('HR_ADMIN');
    expect(rec.canViewSensitive).toBe(true);
    expect(isHrVerifierRole(rec.roleTemplate)).toBe(true);
    expect(rec.allowedModules).toContain('access-permissions');
  });

  it('classifies Department Heads as ADMIN / DEPARTMENT_ADMIN with mandatory HR verification on HR workflows', () => {
    const rec = classifyEmployeePositionAccess(
      { departmentId: 'DEPT_ENG', unitType: 'DEPARTMENT', jobPositionTitle: 'ຫົວໜ້າພະແນກວິສະວະກຳ', positionId: 'pos-head' },
      positions,
      units
    );
    expect(rec.accessTier).toBe('ADMIN');
    expect(rec.roleTemplate).toBe('DEPARTMENT_ADMIN');
    expect(rec.hrVerificationRequired).toBe(true);
    expect(rec.hrWorkflowScope).toEqual(DEFAULT_HR_WORKFLOW_SCOPE);
    expect(isHrVerifierRole(rec.roleTemplate)).toBe(false);
  });

  it('classifies BOD / Executive Management positions as USER / EXECUTIVE_USER', () => {
    const rec = classifyEmployeePositionAccess(
      { departmentId: 'BOD', unitType: 'EXECUTIVE_MANAGEMENT', jobPositionTitle: 'ຜູ້ອຳນວຍການໃຫຍ່' },
      positions,
      units
    );
    expect(rec.accessTier).toBe('USER');
    expect(rec.roleTemplate).toBe('EXECUTIVE_USER');
    expect(resolveCategoryForRole(rec.roleTemplate)).toBe('USER');
  });

  it('classifies general staff / technicians as USER / EMPLOYEE_USER', () => {
    const rec = classifyEmployeePositionAccess(
      { departmentId: 'DEPT_ENG', unitType: 'DEPARTMENT', jobPositionTitle: 'ວິຊາການໄຟຟ້າ', positionId: 'pos-staff' },
      positions,
      units
    );
    expect(rec.accessTier).toBe('USER');
    expect(rec.roleTemplate).toBe('EMPLOYEE_USER');
    expect(rec.canViewSensitive).toBe(false);
    expect(rec.hrVerificationRequired).toBe(true);
  });

  it('covers 100% of registry employees including those without linked login accounts and detects sync drift', () => {
    const employees: EmployeeRecord[] = [
      makeEmployee({
        id: 'emp-1',
        employeeCode: 'LHSE-001',
        jobPositionTitle: 'ຫົວໜ້າພະແນກວິສະວະກຳ',
        email: 'head@lhse.la',
        linkedUserId: 'u-head',
        accountStatus: 'ACTIVE'
      }),
      makeEmployee({
        id: 'emp-2',
        employeeCode: 'LHSE-002',
        jobPositionTitle: 'ວິຊາການໄຟຟ້າ',
        email: 'staff@lhse.la',
        accountStatus: 'ACCOUNT_PENDING'
      }),
      makeEmployee({
        id: 'emp-3',
        employeeCode: 'LHSE-003',
        departmentId: 'DEPT_HR',
        jobPositionTitle: 'ວິຊາການບຸກຄະລາກອນ (HR)',
        email: 'hr@lhse.la',
        linkedUserId: 'u-hr',
        accountStatus: 'ACTIVE'
      })
    ];

    const users: UserProfile[] = [
      {
        uid: 'u-head',
        organizationId: 'LHSE',
        email: 'head@lhse.la',
        displayName: 'Department Head',
        departmentId: 'DEPT_ENG',
        departmentScopes: ['DEPT_ENG'],
        category: 'USER', // Out of sync with ADMIN / DEPARTMENT_ADMIN permission
        roleTemplate: 'EMPLOYEE_USER',
        allowedModules: ['portal', 'personal-profile'],
        canViewSensitive: false,
        status: 'ACTIVE',
        tokenVersion: 1,
        mfaEnforced: false,
        createdAt: '2026-01-01T00:00:00Z',
        version: 1
      },
      {
        uid: 'u-hr',
        organizationId: 'LHSE',
        email: 'hr@lhse.la',
        displayName: 'HR Officer',
        departmentId: 'DEPT_HR',
        departmentScopes: ['ALL'],
        category: 'ADMIN',
        roleTemplate: 'HR_ADMIN',
        allowedModules: ['hub', 'dashboard', 'hrm', 'access-permissions'],
        canViewSensitive: true,
        status: 'ACTIVE',
        tokenVersion: 1,
        mfaEnforced: false,
        createdAt: '2026-01-01T00:00:00Z',
        version: 1
      }
    ];

    const savedPerms: EmployeeAccessPermissionRecord[] = [
      {
        id: 'emp-1',
        organizationId: 'LHSE',
        employeeId: 'emp-1',
        employeeCode: 'LHSE-001',
        fullNameLo: employees[0].fullNameLo,
        fullNameEn: employees[0].fullNameEn,
        departmentId: 'DEPT_ENG',
        jobPositionTitle: employees[0].jobPositionTitle,
        linkedUserId: 'u-head',
        email: 'head@lhse.la',
        accessTier: 'ADMIN',
        roleTemplate: 'DEPARTMENT_ADMIN',
        allowedModules: ['hub', 'hrm', 'approvals'],
        departmentScopes: ['DEPT_ENG'],
        canViewSensitive: false,
        hrVerificationRequired: true,
        hrWorkflowScope: DEFAULT_HR_WORKFLOW_SCOPE,
        assignmentSource: 'POSITION_AUTO',
        hrVerifiedStatus: 'HR_VERIFIED',
        hrVerifiedBy: 'u-hr',
        hrVerifiedAt: '2026-06-01T00:00:00Z',
        accountSyncStatus: 'OUT_OF_SYNC',
        status: 'ACTIVE',
        createdAt: '2026-06-01T00:00:00Z',
        createdBy: 'u-hr',
        version: 1
      }
    ];

    const rows = buildUnifiedEmployeeAccessRows({
      employees,
      accessPermissions: savedPerms,
      users,
      positions,
      units
    });
    expect(rows).toHaveLength(3);

    const headRow = rows.find((r) => r.employee.id === 'emp-1')!;
    const staffRow = rows.find((r) => r.employee.id === 'emp-2')!;
    const hrRow = rows.find((r) => r.employee.id === 'emp-3')!;

    expect(headRow.isConfigured).toBe(true);
    expect(headRow.accountSyncStatus).toBe('OUT_OF_SYNC');
    expect(staffRow.isConfigured).toBe(false);
    expect(staffRow.accountSyncStatus).toBe('PENDING_ACCOUNT_LINK');
    expect(staffRow.effectiveTier).toBe('USER');
    expect(hrRow.effectiveRole).toBe('HR_ADMIN');
    expect(hrRow.accountSyncStatus).toBe('SYNCED');

    const summary = computeAccessCoverageSummary(rows);
    expect(summary.totalEmployees).toBe(3);
    expect(summary.configuredCount).toBe(1);
    expect(summary.unconfiguredCount).toBe(2);
    expect(summary.adminCount).toBe(2);
    expect(summary.userCount).toBe(1);
    expect(summary.hrVerifiedCount).toBe(1);
    expect(summary.outOfSyncCount).toBe(1);
    expect(summary.linkedAccountCount).toBe(2);
  });
});

describe('Server-Side Mandatory HR Verification Enforcement on HR Workflows', () => {
  it('routes DEPARTMENT_ADMIN step-1 approvals on HR modules to HR_REVIEW instead of APPROVED', () => {
    const hrModules = Array.from(HR_VERIFICATION_MODULES);
    expect(hrModules).toEqual(
      expect.arrayContaining(['LEAVE', 'TRANSFER', 'ATTENDANCE_CORRECTION', 'KPI', 'BENEFIT', 'BUSINESS_TRIP'])
    );

    const deptAdmin = makeActor({ uid: 'u-dept-head', roleTemplate: 'DEPARTMENT_ADMIN', departmentId: 'DEPT_ENG' });
    for (const mod of hrModules) {
      const res = evaluateWorkflowTransition({
        module: mod,
        recordId: `rec-${mod}`,
        departmentId: 'DEPT_ENG',
        currentStatus: 'SUBMITTED',
        action: 'APPROVE',
        creatorUid: 'u-emp-01',
        actor: deptAdmin
      });
      expect(res.allowed).toBe(true);
      expect(res.nextStatus).toBe('HR_REVIEW');
      expect(res.hrVerificationPending).toBe(true);
      expect(res.code).toBe('OK');
    }
  });

  it('denies non-HR admin from finalizing HR_REVIEW records with HR_VERIFICATION_REQUIRED', () => {
    const deptAdmin = makeActor({ uid: 'u-dept-head-2', roleTemplate: 'DEPARTMENT_ADMIN', departmentId: 'DEPT_ENG' });
    const execUser = makeActor({
      uid: 'u-exec-1',
      roleTemplate: 'EXECUTIVE_USER',
      departmentId: 'BOD',
      departmentScopes: ['ALL']
    });

    for (const actor of [deptAdmin, execUser]) {
      const res = evaluateWorkflowTransition({
        module: 'LEAVE',
        recordId: 'leave-hr-review-1',
        departmentId: 'DEPT_ENG',
        currentStatus: 'HR_REVIEW',
        action: 'APPROVE',
        creatorUid: 'u-emp-01',
        actor
      });
      expect(res.allowed).toBe(false);
      expect(res.code).toBe('HR_VERIFICATION_REQUIRED');
    }
  });

  it('allows HR_ADMIN and SUPER_ADMIN to confirm HR_REVIEW records to final APPROVED', () => {
    const hrAdmin = makeActor({
      uid: 'u-hr-verifier',
      roleTemplate: 'HR_ADMIN',
      departmentId: 'DEPT_HR',
      departmentScopes: ['ALL'],
      canViewSensitive: true
    });
    const res = evaluateWorkflowTransition({
      module: 'LEAVE',
      recordId: 'leave-hr-review-2',
      departmentId: 'DEPT_ENG',
      currentStatus: 'HR_REVIEW',
      action: 'APPROVE',
      creatorUid: 'u-emp-01',
      actor: hrAdmin,
      approvedByUids: ['u-dept-head']
    });
    expect(res.allowed).toBe(true);
    expect(res.nextStatus).toBe('APPROVED');
    expect(res.hrVerificationPending).toBe(false);
  });

  it('keeps non-HR operational modules (e.g. FLEET) able to approve directly by domain admin', () => {
    const fleetAdmin = makeActor({
      uid: 'u-fleet-admin',
      roleTemplate: 'FLEET_ADMIN',
      departmentId: 'DEPT_ENG',
      departmentScopes: ['ALL']
    });
    const res = evaluateWorkflowTransition({
      module: 'FLEET',
      recordId: 'fleet-1',
      departmentId: 'DEPT_ENG',
      currentStatus: 'SUBMITTED',
      action: 'APPROVE',
      creatorUid: 'u-emp-01',
      actor: fleetAdmin
    });
    expect(res.allowed).toBe(true);
    expect(res.nextStatus).toBe('APPROVED');
    expect(res.hrVerificationPending).toBe(false);
  });
});

describe('Firestore Rules Governance Verification', () => {
  const rulesText = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf8');

  it('defines strict validation and anti-escalation rules for /employee_access_permissions/{permissionId}', () => {
    expect(rulesText).toContain('match /employee_access_permissions/{permissionId}');
    expect(rulesText).toContain('function isValidEmployeeAccessPermission(data)');
    expect(rulesText).toContain("incoming().roleTemplate != 'SUPER_ADMIN'");
  });

  it('enforces HR_ADMIN/SUPER_ADMIN gate on leave_requests final APPROVED status', () => {
    expect(rulesText).toMatch(/req\.status\s*!=\s*'APPROVED'\s*\|\|\s*\(\s*u\.roleTemplate\s+in\s+\['SUPER_ADMIN',\s*'HR_ADMIN'\]/);
  });
});
