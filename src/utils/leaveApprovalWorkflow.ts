import type {
  EmployeeRecord,
  LanguageCode,
  LeaveRequestRecord,
  OrganizationalUnit,
  ReportingRelationship,
  UserProfile
} from '../types/enterprise';
import { normalizeDepartmentKey } from './departmentScope';

export type LeaveStepState = 'done' | 'current' | 'upcoming' | 'returned' | 'rejected' | 'cancelled';

export interface LeaveProgressStep {
  stepNumber: 1 | 2 | 3 | 4;
  key: 'SUBMITTED' | 'SUPERVISOR_APPROVAL' | 'HR_VERIFICATION' | 'APPROVED';
  titleLo: string;
  titleEn: string;
  actorLabelLo: string;
  actorLabelEn: string;
  state: LeaveStepState;
  detailLo?: string;
  detailEn?: string;
}

export interface ResolvedLineSupervisor {
  supervisorEmployee: EmployeeRecord | null;
  supervisorUnit: OrganizationalUnit | null;
  displayNameLo: string;
  displayNameEn: string;
  roleHintLo: string;
  roleHintEn: string;
  escalatedToUpperLine: boolean;
}

export interface LeaveApprovalGuardResult {
  isSelfRequest: boolean;
  canApprove: boolean;
  canReturnOrReject: boolean;
  isLineSupervisorStep: boolean;
  isHrVerificationStep: boolean;
  actionLabelLo: string;
  actionLabelEn: string;
  blockedReasonLo?: string;
  blockedReasonEn?: string;
}

const SUPERVISOR_TITLE_PATTERN =
  /ຫົວໜ້າ|ຮອງຫົວໜ້າ|ຜູ້ຈັດການ|ຜູ້ອຳນວຍການ|ຮອງຜູ້ອຳນວຍການ|head|manager|director|chief|supervisor|lead|ceo|md/i;

/**
 * Resolves the EmployeeRecord linked to a given UserProfile (by linkedUserId or email).
 */
export function resolveEmployeeForUser(
  profile: Pick<UserProfile, 'uid' | 'email'>,
  employees: ReadonlyArray<EmployeeRecord>
): EmployeeRecord | undefined {
  const emailLower = (profile.email || '').trim().toLowerCase();
  return employees.find(
    (e) =>
      e.linkedUserId === profile.uid ||
      e.id === profile.uid ||
      (Boolean(emailLower) && Boolean(e.email) && e.email!.trim().toLowerCase() === emailLower)
  );
}

/**
 * Strict Maker-Checker ownership check: returns true if the leave request belongs
 * to the logged-in user (either created by them OR filed for their employee record).
 * No user — regardless of role (including SUPER_ADMIN / HR_ADMIN) — may approve their own leave.
 */
export function isOwnLeaveRequest(
  request: Pick<LeaveRequestRecord, 'createdBy' | 'employeeId'>,
  profile: Pick<UserProfile, 'uid' | 'email'>,
  employees: ReadonlyArray<EmployeeRecord> = []
): boolean {
  if (!request || !profile) return false;
  if (request.createdBy === profile.uid) return true;
  if (request.employeeId === profile.uid) return true;

  const selfEmp = resolveEmployeeForUser(profile, employees);
  if (selfEmp && request.employeeId === selfEmp.id) return true;

  const targetEmp = employees.find((e) => e.id === request.employeeId);
  if (targetEmp) {
    if (targetEmp.linkedUserId && targetEmp.linkedUserId === profile.uid) return true;
    const profEmail = (profile.email || '').trim().toLowerCase();
    const empEmail = (targetEmp.email || '').trim().toLowerCase();
    if (profEmail && empEmail && profEmail === empEmail) return true;
  }

  return false;
}

/**
 * Resolves the line supervisor (`ຫົວໜ້າຕາມສາຍງານ`) for a leave request using
 * OrganizationalUnit.managerEmployeeId, ReportingRelationship hierarchy, and department head titles.
 * Never returns the requester themselves — if a department head requests leave, walks UP the reporting line.
 */
export function resolveLineSupervisorForLeave(
  request: Pick<LeaveRequestRecord, 'employeeId' | 'departmentId' | 'createdBy'>,
  employees: ReadonlyArray<EmployeeRecord> = [],
  units: ReadonlyArray<OrganizationalUnit> = [],
  relationships: ReadonlyArray<ReportingRelationship> = []
): ResolvedLineSupervisor {
  const requesterEmp = employees.find(
    (e) => e.id === request.employeeId || e.linkedUserId === request.createdBy
  );
  const reqDeptKey = normalizeDepartmentKey(request.departmentId || requesterEmp?.departmentId || '');

  const isSamePerson = (candidate: EmployeeRecord | undefined | null): boolean => {
    if (!candidate) return false;
    if (candidate.id === request.employeeId) return true;
    if (candidate.linkedUserId && candidate.linkedUserId === request.createdBy) return true;
    if (requesterEmp && candidate.id === requesterEmp.id) return true;
    return false;
  };

  const findUnitByIdOrDept = (idOrDept?: string): OrganizationalUnit | undefined => {
    if (!idOrDept) return undefined;
    const norm = normalizeDepartmentKey(idOrDept);
    return units.find(
      (u) =>
        u.id === idOrDept ||
        u.departmentId === idOrDept ||
        normalizeDepartmentKey(u.departmentId) === norm ||
        normalizeDepartmentKey(u.code) === norm
    );
  };

  const empById = new Map(employees.map((e) => [e.id, e]));
  const currentUnit = findUnitByIdOrDept(request.departmentId || requesterEmp?.departmentId);

  // 1. Direct unit manager (if not the requester themselves)
  if (currentUnit?.managerEmployeeId) {
    const directMgr = empById.get(currentUnit.managerEmployeeId);
    if (directMgr && !isSamePerson(directMgr)) {
      return {
        supervisorEmployee: directMgr,
        supervisorUnit: currentUnit,
        displayNameLo: directMgr.fullNameLo,
        displayNameEn: directMgr.fullNameEn || directMgr.fullNameLo,
        roleHintLo: directMgr.jobPositionTitle || `ຫົວໜ້າ ${currentUnit.nameLo}`,
        roleHintEn: directMgr.jobPositionTitle || `Head of ${currentUnit.nameEn}`,
        escalatedToUpperLine: false
      };
    }
  }

  // 2. If requester IS the unit manager (or unit has no manager), walk UP ReportingRelationship / parentUnitId
  const requesterIsDeptManager =
    Boolean(currentUnit?.managerEmployeeId && requesterEmp && currentUnit.managerEmployeeId === requesterEmp.id) ||
    Boolean(requesterEmp?.jobPositionTitle && /ຫົວໜ້າພະແນກ|department head|director/i.test(requesterEmp.jobPositionTitle));

  const walkUpperUnit = (startUnit: OrganizationalUnit | undefined): OrganizationalUnit | undefined => {
    if (!startUnit) return undefined;
    const activeRel = relationships.find(
      (r) =>
        r.status === 'ACTIVE' &&
        (r.unitId === startUnit.id || normalizeDepartmentKey(r.unitId) === normalizeDepartmentKey(startUnit.departmentId))
    );
    if (activeRel?.reportsToUnitId) {
      const upper = findUnitByIdOrDept(activeRel.reportsToUnitId);
      if (upper && upper.id !== startUnit.id) return upper;
    }
    if (startUnit.parentUnitId) {
      const parent = findUnitByIdOrDept(startUnit.parentUnitId);
      if (parent && parent.id !== startUnit.id) return parent;
    }
    return units.find((u) => u.unitType === 'EXECUTIVE_MANAGEMENT' && u.id !== startUnit.id);
  };

  if (requesterIsDeptManager) {
    const upperUnit = walkUpperUnit(currentUnit);
    if (upperUnit?.managerEmployeeId) {
      const upperMgr = empById.get(upperUnit.managerEmployeeId);
      if (upperMgr && !isSamePerson(upperMgr)) {
        return {
          supervisorEmployee: upperMgr,
          supervisorUnit: upperUnit,
          displayNameLo: upperMgr.fullNameLo,
          displayNameEn: upperMgr.fullNameEn || upperMgr.fullNameLo,
          roleHintLo: upperMgr.jobPositionTitle || upperUnit.nameLo,
          roleHintEn: upperMgr.jobPositionTitle || upperUnit.nameEn,
          escalatedToUpperLine: true
        };
      }
    }
    if (upperUnit) {
      const execCandidate = employees.find(
        (e) =>
          !isSamePerson(e) &&
          e.employmentStatus === 'ACTIVE' &&
          (normalizeDepartmentKey(e.departmentId) === normalizeDepartmentKey(upperUnit.departmentId) ||
            e.unitType === 'EXECUTIVE_MANAGEMENT')
      );
      if (execCandidate) {
        return {
          supervisorEmployee: execCandidate,
          supervisorUnit: upperUnit,
          displayNameLo: execCandidate.fullNameLo,
          displayNameEn: execCandidate.fullNameEn || execCandidate.fullNameLo,
          roleHintLo: execCandidate.jobPositionTitle || upperUnit.nameLo,
          roleHintEn: execCandidate.jobPositionTitle || upperUnit.nameEn,
          escalatedToUpperLine: true
        };
      }
      return {
        supervisorEmployee: null,
        supervisorUnit: upperUnit,
        displayNameLo: upperUnit.nameLo,
        displayNameEn: upperUnit.nameEn,
        roleHintLo: 'ຫົວໜ້າສາຍງານຂັ້ນເທິງ (ຄະນະອຳນວຍການ)',
        roleHintEn: 'Upper Reporting Line (Executive Management)',
        escalatedToUpperLine: true
      };
    }
  }

  // 3. Fallback: Active manager/head in the same department (excluding the requester)
  const deptManagerCandidate = employees.find(
    (e) =>
      !isSamePerson(e) &&
      e.employmentStatus === 'ACTIVE' &&
      normalizeDepartmentKey(e.departmentId) === reqDeptKey &&
      Boolean(e.jobPositionTitle && SUPERVISOR_TITLE_PATTERN.test(e.jobPositionTitle))
  );
  if (deptManagerCandidate) {
    return {
      supervisorEmployee: deptManagerCandidate,
      supervisorUnit: currentUnit || null,
      displayNameLo: deptManagerCandidate.fullNameLo,
      displayNameEn: deptManagerCandidate.fullNameEn || deptManagerCandidate.fullNameLo,
      roleHintLo: deptManagerCandidate.jobPositionTitle || 'ຫົວໜ້າພະແນກ',
      roleHintEn: deptManagerCandidate.jobPositionTitle || 'Department Head',
      escalatedToUpperLine: false
    };
  }

  // 4. Generic line-of-command fallback
  return {
    supervisorEmployee: null,
    supervisorUnit: currentUnit || null,
    displayNameLo: requesterIsDeptManager ? 'ຄະນະອຳນວຍການ (ສາຍງານຂັ້ນເທິງ)' : 'ຫົວໜ້າພະແນກຕາມສາຍງານ',
    displayNameEn: requesterIsDeptManager ? 'Executive Line Supervisor' : 'Department Line Supervisor',
    roleHintLo: currentUnit ? currentUnit.nameLo : 'ຜູ້ບັງຄັບບັນຊາຕາມສາຍງານ',
    roleHintEn: currentUnit ? currentUnit.nameEn : 'Line Manager',
    escalatedToUpperLine: requesterIsDeptManager
  };
}

/**
 * Evaluates whether the current user can approve/return/reject a leave request at its current step.
 * Enforces:
 * 1. Zero self-approval for ALL roles (including SUPER_ADMIN & HR_ADMIN).
 * 2. Step-by-step progression:
 *    - Step 2 (SUBMITTED / DEPARTMENT_REVIEW): Line Supervisor (DEPARTMENT_ADMIN / EXECUTIVE_USER / unit manager)
 *      endorses and advances to HR_REVIEW. (HR_ADMIN may also act on HR's own department; non-HR depts wait for supervisor first.)
 *    - Step 3 (HR_REVIEW): HR_ADMIN / SUPER_ADMIN verifies policy & balance to finalize APPROVED.
 */
export function evaluateLeaveApprovalGuard(params: {
  request: LeaveRequestRecord;
  profile: UserProfile;
  employees?: ReadonlyArray<EmployeeRecord>;
  units?: ReadonlyArray<OrganizationalUnit>;
  relationships?: ReadonlyArray<ReportingRelationship>;
}): LeaveApprovalGuardResult {
  const { request, profile, employees = [], units = [], relationships = [] } = params;
  const isSelf = isOwnLeaveRequest(request, profile, employees);

  if (isSelf) {
    return {
      isSelfRequest: true,
      canApprove: false,
      canReturnOrReject: false,
      isLineSupervisorStep: false,
      isHrVerificationStep: false,
      actionLabelLo: 'ລໍຖ້າຫົວໜ້າຕາມສາຍງານ',
      actionLabelEn: 'Awaiting Line Supervisor',
      blockedReasonLo: 'ບໍ່ສາມາດອະນຸມັດຄຳຮ້ອງຂອງຕົນເອງໄດ້ (ຕ້ອງໃຫ້ຫົວໜ້າຕາມສາຍງານອະນຸມັດ)',
      blockedReasonEn: 'Self-approval is prohibited — must be approved by your line supervisor'
    };
  }

  const isActionableStatus = ['SUBMITTED', 'DEPARTMENT_REVIEW', 'HR_REVIEW'].includes(request.status);
  if (!isActionableStatus) {
    return {
      isSelfRequest: false,
      canApprove: false,
      canReturnOrReject: false,
      isLineSupervisorStep: false,
      isHrVerificationStep: false,
      actionLabelLo: '—',
      actionLabelEn: '—'
    };
  }

  const isHrVerifier = profile.roleTemplate === 'SUPER_ADMIN' || profile.roleTemplate === 'HR_ADMIN';
  const isLineRole = ['DEPARTMENT_ADMIN', 'EXECUTIVE_USER', 'SUPER_ADMIN', 'HR_ADMIN'].includes(profile.roleTemplate);
  const inDeptScope =
    isHrVerifier ||
    profile.roleTemplate === 'EXECUTIVE_USER' ||
    profile.departmentScopes.includes('ALL') ||
    normalizeDepartmentKey(profile.departmentId) === normalizeDepartmentKey(request.departmentId) ||
    profile.departmentScopes.some((d) => normalizeDepartmentKey(d) === normalizeDepartmentKey(request.departmentId));

  if (!isLineRole || !inDeptScope || profile.departmentId === 'UNASSIGNED') {
    return {
      isSelfRequest: false,
      canApprove: false,
      canReturnOrReject: false,
      isLineSupervisorStep: false,
      isHrVerificationStep: false,
      actionLabelLo: '—',
      actionLabelEn: '—'
    };
  }

  // Step 3: HR Verification stage
  if (request.status === 'HR_REVIEW') {
    if (!isHrVerifier) {
      return {
        isSelfRequest: false,
        canApprove: false,
        canReturnOrReject: false,
        isLineSupervisorStep: false,
        isHrVerificationStep: true,
        actionLabelLo: 'ລໍຖ້າ HR ຢັ້ງຢືນ (ຂັ້ນ 3)',
        actionLabelEn: 'Awaiting HR Verify (Step 3)',
        blockedReasonLo: 'ຫົວໜ້າສາຍງານອະນຸມັດແລ້ວ — ລໍຖ້າຝ່າຍ HR ຢັ້ງຢືນຂັ້ນສຸດທ້າຍ',
        blockedReasonEn: 'Line supervisor endorsed — awaiting final HR verification'
      };
    }
    return {
      isSelfRequest: false,
      canApprove: true,
      canReturnOrReject: true,
      isLineSupervisorStep: false,
      isHrVerificationStep: true,
      actionLabelLo: 'HR ຢັ້ງຢືນ & ອະນຸມັດ (ຂັ້ນ 3)',
      actionLabelEn: 'HR Verify & Approve (Step 3)'
    };
  }

  // Step 2: Line Supervisor approval stage (SUBMITTED / DEPARTMENT_REVIEW)
  const resolvedSup = resolveLineSupervisorForLeave(request, employees, units, relationships);
  const actorIsDeptSupervisor =
    profile.roleTemplate === 'DEPARTMENT_ADMIN' ||
    profile.roleTemplate === 'EXECUTIVE_USER' ||
    (resolvedSup.supervisorEmployee?.linkedUserId === profile.uid);

  const isHrOwnDept =
    normalizeDepartmentKey(request.departmentId) === normalizeDepartmentKey(profile.departmentId) ||
    /^(HR|DEPT_HR|ADM-HR)$/i.test(request.departmentId);

  if (actorIsDeptSupervisor) {
    return {
      isSelfRequest: false,
      canApprove: true,
      canReturnOrReject: true,
      isLineSupervisorStep: true,
      isHrVerificationStep: false,
      actionLabelLo: 'ຫົວໜ້າອະນຸມັດ → ສົ່ງ HR (ຂັ້ນ 2)',
      actionLabelEn: 'Supervisor Approve → HR (Step 2)'
    };
  }

  // HR_ADMIN / SUPER_ADMIN viewing Step 2:
  // Allow when HR is the requester's own department or SUPER_ADMIN executive line; otherwise clearly indicate Step 2 is line supervisor's turn
  if (isHrVerifier) {
    if (isHrOwnDept || profile.roleTemplate === 'SUPER_ADMIN') {
      return {
        isSelfRequest: false,
        canApprove: true,
        canReturnOrReject: true,
        isLineSupervisorStep: true,
        isHrVerificationStep: false,
        actionLabelLo: isHrOwnDept
          ? 'HR ຢັ້ງຢືນ & ອະນຸມັດ'
          : 'ອະນຸມັດຕາມສາຍງານ & ຢັ້ງຢືນ HR',
        actionLabelEn: isHrOwnDept
          ? 'HR Verify & Approve'
          : 'Approve & HR Verify'
      };
    }
    return {
      isSelfRequest: false,
      canApprove: false,
      canReturnOrReject: true,
      isLineSupervisorStep: true,
      isHrVerificationStep: false,
      actionLabelLo: 'ລໍຖ້າຫົວໜ້າສາຍງານ (ຂັ້ນ 2)',
      actionLabelEn: 'Awaiting Line Supervisor (Step 2)',
      blockedReasonLo: `ລໍຖ້າ ${resolvedSup.displayNameLo} ອະນຸມັດຂັ້ນ 2 ກ່ອນ HR ຢັ້ງຢືນ`,
      blockedReasonEn: `Awaiting ${resolvedSup.displayNameEn} (Step 2) before HR confirmation`
    };
  }

  return {
    isSelfRequest: false,
    canApprove: false,
    canReturnOrReject: false,
    isLineSupervisorStep: false,
    isHrVerificationStep: false,
    actionLabelLo: '—',
    actionLabelEn: '—'
  };
}

/**
 * Builds the 4-stage Progress Step-by-Step model for any LeaveRequestRecord.
 */
export function buildLeaveProgressSteps(params: {
  request: LeaveRequestRecord;
  employees?: ReadonlyArray<EmployeeRecord>;
  units?: ReadonlyArray<OrganizationalUnit>;
  relationships?: ReadonlyArray<ReportingRelationship>;
  lang?: LanguageCode;
}): {
  steps: LeaveProgressStep[];
  supervisor: ResolvedLineSupervisor;
  completedCount: number;
  percentComplete: number;
  currentStageSummaryLo: string;
  currentStageSummaryEn: string;
} {
  const { request, employees = [], units = [], relationships = [] } = params;
  const requesterEmp = employees.find(
    (e) => e.id === request.employeeId || e.linkedUserId === request.createdBy
  );
  const requesterNameLo = requesterEmp?.fullNameLo || 'ພະນັກງານຜູ້ຂໍລາພັກ';
  const requesterNameEn = requesterEmp?.fullNameEn || requesterEmp?.fullNameLo || 'Requester';

  const supervisor = resolveLineSupervisorForLeave(request, employees, units, relationships);
  const approverCount = Array.isArray(request.approvedByUids) ? request.approvedByUids.length : 0;
  const hasSupervisorEndorsement =
    request.status === 'HR_REVIEW' ||
    request.status === 'APPROVED' ||
    approverCount >= 1;

  let step1: LeaveStepState = 'done';
  let step2: LeaveStepState = 'upcoming';
  let step3: LeaveStepState = 'upcoming';
  let step4: LeaveStepState = 'upcoming';
  let summaryLo = '';
  let summaryEn = '';

  switch (request.status) {
    case 'DRAFT':
      step1 = 'current';
      summaryLo = 'ຮ່າງຄຳຮ້ອງ (ຍັງບໍ່ທັນສົ່ງ)';
      summaryEn = 'Draft (not yet submitted)';
      break;
    case 'SUBMITTED':
    case 'DEPARTMENT_REVIEW':
      step1 = 'done';
      step2 = 'current';
      step3 = 'upcoming';
      step4 = 'upcoming';
      summaryLo = `ຂັ້ນ 2/4 · ລໍຖ້າຫົວໜ້າຕາມສາຍງານ (${supervisor.displayNameLo})`;
      summaryEn = `Step 2/4 · Awaiting Line Supervisor (${supervisor.displayNameEn})`;
      break;
    case 'HR_REVIEW':
      step1 = 'done';
      step2 = 'done';
      step3 = 'current';
      step4 = 'upcoming';
      summaryLo = 'ຂັ້ນ 3/4 · ຫົວໜ້າສາຍງານອະນຸມັດແລ້ວ · ລໍຖ້າຝ່າຍ HR ຢັ້ງຢືນ';
      summaryEn = 'Step 3/4 · Supervisor approved · Awaiting HR Verification';
      break;
    case 'APPROVED':
      step1 = 'done';
      step2 = 'done';
      step3 = 'done';
      step4 = 'done';
      summaryLo = 'ຂັ້ນ 4/4 · ອະນຸມັດສົມບູນ & ຫັກຍອດວັນພັກແລ້ວ';
      summaryEn = 'Step 4/4 · Fully Approved & Balance Deducted';
      break;
    case 'RETURNED':
      step1 = 'done';
      if (hasSupervisorEndorsement) {
        step2 = 'done';
        step3 = 'returned';
      } else {
        step2 = 'returned';
      }
      summaryLo = 'ຖືກສົ່ງຄືນໃຫ້ແກ້ໄຂ — ກະລຸນາປັບປຸງແລ້ວສົ່ງໃໝ່';
      summaryEn = 'Returned for revision — please update and resubmit';
      break;
    case 'REJECTED':
      step1 = 'done';
      if (hasSupervisorEndorsement) {
        step2 = 'done';
        step3 = 'rejected';
      } else {
        step2 = 'rejected';
      }
      summaryLo = 'ຄຳຮ້ອງຖືກປະຕິເສດ';
      summaryEn = 'Leave request rejected';
      break;
    case 'CANCELLED':
      step1 = 'cancelled';
      summaryLo = 'ຍົກເລີກໂດຍຜູ້ຍື່ນຄຳຮ້ອງ';
      summaryEn = 'Cancelled by requester';
      break;
  }

  const steps: LeaveProgressStep[] = [
    {
      stepNumber: 1,
      key: 'SUBMITTED',
      titleLo: 'ຍື່ນຄຳຮ້ອງ',
      titleEn: 'Submitted',
      actorLabelLo: requesterNameLo,
      actorLabelEn: requesterNameEn,
      state: step1,
      detailLo: request.createdAt ? `ສົ່ງເມື່ອ ${request.createdAt.slice(0, 10)}` : undefined,
      detailEn: request.createdAt ? `Submitted ${request.createdAt.slice(0, 10)}` : undefined
    },
    {
      stepNumber: 2,
      key: 'SUPERVISOR_APPROVAL',
      titleLo: 'ຫົວໜ້າຕາມສາຍງານ',
      titleEn: 'Line Supervisor',
      actorLabelLo: supervisor.displayNameLo,
      actorLabelEn: supervisor.displayNameEn,
      state: step2,
      detailLo: supervisor.roleHintLo,
      detailEn: supervisor.roleHintEn
    },
    {
      stepNumber: 3,
      key: 'HR_VERIFICATION',
      titleLo: 'ຝ່າຍ HR ຢັ້ງຢືນ',
      titleEn: 'HR Verification',
      actorLabelLo: 'ຝ່າຍບຸກຄະລາກອນ (HR)',
      actorLabelEn: 'HR Administration',
      state: step3,
      detailLo: 'ກວດສອບລະບຽບ & ຍອດວັນລາຄົງເຫຼືອ',
      detailEn: 'Verify policy & leave balance'
    },
    {
      stepNumber: 4,
      key: 'APPROVED',
      titleLo: 'ອະນຸມັດສົມບູນ',
      titleEn: 'Approved',
      actorLabelLo: 'ຫັກຍອດວັນພັກອັດຕະໂນມັດ',
      actorLabelEn: 'Balance Deducted',
      state: step4,
      detailLo: step4 === 'done' && request.updatedAt ? `ສຳເລັດ ${request.updatedAt.slice(0, 10)}` : 'ລໍຖ້າຄົບທຸກຂັ້ນຕອນ',
      detailEn: step4 === 'done' && request.updatedAt ? `Completed ${request.updatedAt.slice(0, 10)}` : 'Awaiting completion'
    }
  ];

  const completedCount = steps.filter((s) => s.state === 'done').length;
  const percentComplete = Math.round((completedCount / steps.length) * 100);

  return {
    steps,
    supervisor,
    completedCount,
    percentComplete,
    currentStageSummaryLo: summaryLo,
    currentStageSummaryEn: summaryEn
  };
}
