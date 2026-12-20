import type {
  EmployeeAccessPermissionRecord,
  EmployeeRecord,
  HrVerificationWorkflowKey,
  JobPosition,
  MainModuleId,
  OrganizationalUnit,
  RoleTemplate,
  UserCategory,
  UserProfile
} from '../types/enterprise';
import { ROLE_MODULE_MATRIX } from '../types/rbac';
import { normalizeDepartmentKey } from './departmentScope';

export const DEFAULT_HR_WORKFLOW_SCOPE: HrVerificationWorkflowKey[] = [
  'LEAVE',
  'TRANSFER',
  'ATTENDANCE_CORRECTION',
  'KPI',
  'BENEFIT',
  'BUSINESS_TRIP'
];

export interface HrWorkflowGovernancePolicyItem {
  key: HrVerificationWorkflowKey;
  titleLo: string;
  titleEn: string;
  descriptionLo: string;
  descriptionEn: string;
  userRoleLo: string;
  userRoleEn: string;
  deptAdminRoleLo: string;
  deptAdminRoleEn: string;
  hrRequirementLo: string;
  hrRequirementEn: string;
}

export const HR_WORKFLOW_GOVERNANCE_CATALOG: ReadonlyArray<HrWorkflowGovernancePolicyItem> = [
  {
    key: 'LEAVE',
    titleLo: 'ການລາພັກ ແລະ ຫັກຍອດວັນພັກ',
    titleEn: 'Leave Requests & Balance Deduction',
    descriptionLo: 'ລາພັກປະຈຳປີ, ລາປ່ວຍ, ລາທຸລະກິດ, ລາເກີດລູກ ແລະ ລາອື່ນໆ',
    descriptionEn: 'Annual, sick, personal, maternity, and special leave requests',
    userRoleLo: 'ຍື່ນຄຳຮ້ອງ ແລະ ຕິດຕາມສະຖານະຂອງຕົນເອງ',
    userRoleEn: 'Submit & track own requests',
    deptAdminRoleLo: 'ກວດສອບເບື້ອງຕົ້ນແລ້ວສົ່ງຕໍ່ HR ຢັ້ງຢືນ',
    deptAdminRoleEn: 'Step-1 dept review → routes to HR Review',
    hrRequirementLo: 'ບັງຄັບ HR ຢັ້ງຢືນຂັ້ນສຸດທ້າຍກ່ອນອະນຸມັດ & ຫັກຍອດວັນພັກ',
    hrRequirementEn: 'Mandatory HR final verification before approval & balance deduction'
  },
  {
    key: 'TRANSFER',
    titleLo: 'ການໂອນຍ້າຍ ແລະ ແຕ່ງຕັ້ງພະນັກງານ',
    titleEn: 'Employee Transfers & Appointments',
    descriptionLo: 'ການຍົກຍ້າຍລະຫວ່າງພະແນກ ຫຼື ປັບປ່ຽນຕຳແໜ່ງງານ',
    descriptionEn: 'Cross-department transfers and official position appointments',
    userRoleLo: 'ເບິ່ງປະຫວັດການແຕ່ງຕັ້ງຂອງຕົນເອງ',
    userRoleEn: 'View own appointment & transfer history',
    deptAdminRoleLo: 'ພິຈາລະນາຕົ້ນສັງກັດ/ປາຍທາງ ແລ້ວສົ່ງ HR ຢັ້ງຢືນ',
    deptAdminRoleEn: 'Origin/destination review → routes to HR Review',
    hrRequirementLo: 'ບັງຄັບ HR ຢັ້ງຢືນກ່ອນອັບເດດທະບຽນພະນັກງານ',
    hrRequirementEn: 'Mandatory HR confirmation before updating registry'
  },
  {
    key: 'ATTENDANCE_CORRECTION',
    titleLo: 'ການແກ້ໄຂເວລາເຂົ້າ-ອອກວຽກ',
    titleEn: 'Attendance Time Corrections',
    descriptionLo: 'ສະເພາະຄຳຮ້ອງຂໍແກ້ໄຂເວລາທີ່ຜິດພາດ (ການ ເຂົ້າວຽກ Check In / ອອກວຽກ Check Out ປົກກະຕິ ບໍ່ຕ້ອງລໍຖ້າ HR ຢັ້ງຢືນ)',
    descriptionEn: 'Manual time-correction requests only (standard daily Check In / Check Out does not require HR verification)',
    userRoleLo: 'ສົ່ງຄຳຮ້ອງແກ້ໄຂເວລາພ້ອມເຫດຜົນ',
    userRoleEn: 'Submit correction request with reason',
    deptAdminRoleLo: 'ຢັ້ງຢືນການມາປະຕິບັດວຽກແລ້ວສົ່ງ HR',
    deptAdminRoleEn: 'Verify presence → routes to HR Review',
    hrRequirementLo: 'ບັງຄັບ HR ຢັ້ງຢືນກ່ອນມີຜົນກັບສະຖິຕິເຂົ້າວຽກ',
    hrRequirementEn: 'Mandatory HR confirmation before committing attendance log'
  },
  {
    key: 'KPI',
    titleLo: 'ການປະເມີນຜົນງານ (KPI)',
    titleEn: 'KPI Performance Evaluations',
    descriptionLo: 'ການສົ່ງຜົນງານປະຈຳໄຕມາດ ແລະ ຢັ້ງຢືນຄະແນນ KPI',
    descriptionEn: 'Quarterly KPI targets, check-ins, and final score validation',
    userRoleLo: 'ບັນທຶກຄວາມຄືບໜ້າ KPI ຂອງຕົນເອງ',
    userRoleEn: 'Submit self-progress KPI check-ins',
    deptAdminRoleLo: 'ໃຫ້ຄະແນນຫົວໜ້າພະແນກແລ້ວສົ່ງ HR ຢັ້ງຢືນ',
    deptAdminRoleEn: 'Supervisor scoring → routes to HR Review',
    hrRequirementLo: 'ບັງຄັບ HR ຢັ້ງຢືນກ່ອນປິດຮອບປະເມີນຜົນງານ',
    hrRequirementEn: 'Mandatory HR verification before finalizing evaluation cycle'
  },
  {
    key: 'BENEFIT',
    titleLo: 'ສະຫວັດດີການພະນັກງານ',
    titleEn: 'Employee Welfare & Benefits',
    descriptionLo: 'ຄຳຮ້ອງເບີກສະຫວັດດີການ, ຊ່ວຍເຫຼືອຄອບຄົວ ແລະ ອື່ນໆ',
    descriptionEn: 'Welfare allowances, medical support, and employee benefits',
    userRoleLo: 'ຍື່ນຄຳຮ້ອງຂໍສະຫວັດດີການ',
    userRoleEn: 'Submit employee benefit claims',
    deptAdminRoleLo: 'ກວດສອບເບື້ອງຕົ້ນແລ້ວສົ່ງ HR ຢັ້ງຢືນ',
    deptAdminRoleEn: 'Department check → routes to HR Review',
    hrRequirementLo: 'ບັງຄັບ HR ຢັ້ງຢືນສິດຕາມລະບຽບກ່ອນອະນຸມັດ',
    hrRequirementEn: 'Mandatory HR eligibility verification before payout approval'
  },
  {
    key: 'BUSINESS_TRIP',
    titleLo: 'ການເດີນທາງໄປວຽກທາງການ',
    titleEn: 'Official Business Travel',
    descriptionLo: 'ຂໍອະນຸຍາດໄປປະຕິບັດວຽກນອກສະຖານທີ່ ແລະ ຕ່າງແຂວງ/ຕ່າງປະເທດ',
    descriptionEn: 'Domestic and international business travel authorizations',
    userRoleLo: 'ຍື່ນແຜນການເດີນທາງໄປວຽກ',
    userRoleEn: 'Submit business travel itinerary',
    deptAdminRoleLo: 'ເຫັນດີຕາມໜ້າວຽກແລ້ວສົ່ງ HR ຢັ້ງຢືນ',
    deptAdminRoleEn: 'Department endorsement → routes to HR Review',
    hrRequirementLo: 'ບັງຄັບ HR ຢັ້ງຢືນວັນປະຕິບັດວຽກ & ນະໂຍບາຍເບ້ຍລ້ຽງ',
    hrRequirementEn: 'Mandatory HR verification for duty days & allowance policy'
  }
];

export interface PositionAccessRecommendation {
  accessTier: UserCategory;
  roleTemplate: RoleTemplate;
  allowedModules: MainModuleId[];
  departmentScopes: string[];
  canViewSensitive: boolean;
  hrVerificationRequired: boolean;
  hrWorkflowScope: HrVerificationWorkflowKey[];
  reasonLo: string;
  reasonEn: string;
}

export interface PositionRuleDescriptor {
  id: string;
  tier: UserCategory;
  roleTemplate: RoleTemplate;
  positionPatternLo: string;
  positionPatternEn: string;
  scopeSummaryLo: string;
  scopeSummaryEn: string;
  hrRuleLo: string;
  hrRuleEn: string;
}

export const POSITION_CLASSIFICATION_RULES: ReadonlyArray<PositionRuleDescriptor> = [
  {
    id: 'hr-admin',
    tier: 'ADMIN',
    roleTemplate: 'HR_ADMIN',
    positionPatternLo: 'ຫົວໜ້າ/ຮອງຫົວໜ້າ/ວິຊາການ ຝ່າຍບຸກຄະລາກອນ (HR / ຈັດຕັ້ງ-ບໍລິຫານ)',
    positionPatternEn: 'HR Manager, HR Officer, Personnel & Organization Staff',
    scopeSummaryLo: 'ຈັດການທະບຽນພະນັກງານ, ຂໍ້ມູນສ່ວນຕົວ, ກຳນົດສິດ ແລະ ຢັ້ງຢືນວຽກ HR ທຸກພະແນກ',
    scopeSummaryEn: 'Full HRM registry, personal profiles, access governance, and all-department HR verification',
    hrRuleLo: 'ຜູ້ຢັ້ງຢືນຫຼັກ (HR Verifier) ສຳລັບການລາພັກ ແລະ ວຽກ HR ທັງໝົດ',
    hrRuleEn: 'Primary HR Verifier for leave requests and all HR workflows'
  },
  {
    id: 'dept-admin',
    tier: 'ADMIN',
    roleTemplate: 'DEPARTMENT_ADMIN',
    positionPatternLo: 'ຫົວໜ້າພະແນກ, ຮອງຫົວໜ້າພະແນກ, ຜູ້ຈັດການ, ຫົວໜ້າຂະແໜງ/ໜ່ວຍງານ',
    positionPatternEn: 'Department Head, Deputy Head, Manager, Chief, Supervisor',
    scopeSummaryLo: 'ບໍລິຫານ ແລະ ກວດສອບວຽກພາຍໃນພະແນກຂອງຕົນເອງ',
    scopeSummaryEn: 'Department-scoped operations, staff overview, and step-1 review',
    hrRuleLo: 'ກວດສອບຂັ້ນທີ 1 ແລ້ວສົ່ງຕໍ່ HR ຢັ້ງຢືນຂັ້ນສຸດທ້າຍ',
    hrRuleEn: 'Step-1 review; final HR approval routed to HR_ADMIN'
  },
  {
    id: 'payroll-finance',
    tier: 'ADMIN',
    roleTemplate: 'PAYROLL_ADMIN',
    positionPatternLo: 'ຜູ້ຮັບຜິດຊອບເງິນເດືອນ / ຫົວໜ້າບັນຊີ-ການເງິນ',
    positionPatternEn: 'Payroll Lead, Finance & Accounting Manager',
    scopeSummaryLo: 'ຄິດໄລ່ເງິນເດືອນ, ພາສີ, ປະກັນສັງຄົມ ແລະ ລາຍງານການເງິນ',
    scopeSummaryEn: 'Payroll calculation, tax/SSO, and financial analytics',
    hrRuleLo: 'ການລາພັກ ແລະ ວຽກ HR ຕ້ອງໃຫ້ HR ຢັ້ງຢືນກ່ອນ',
    hrRuleEn: 'Leave and HR workflows require HR confirmation'
  },
  {
    id: 'domain-admins',
    tier: 'ADMIN',
    roleTemplate: 'DOCUMENT_ADMIN',
    positionPatternLo: 'ຜູ້ດູແລວຽກສະເພາະດ້ານ (ເອກະສານ / ຈັດຊື້ / ສັນຍາ / ຊັບສິນ / ພາຫະນະ)',
    positionPatternEn: 'Domain Leads (Document, Procurement, Contract, Asset, Fleet Admins)',
    scopeSummaryLo: 'ຈັດການໂມດູນສະເພາະດ້ານຕາມໜ້າວຽກທີ່ໄດ້ຮັບມອບໝາຍ',
    scopeSummaryEn: 'Dedicated operational administration for assigned enterprise module',
    hrRuleLo: 'ບໍ່ສາມາດອະນຸມັດວຽກ HR ແທນ HR ໄດ້ (ບັງຄັບ HR ຢັ້ງຢືນ)',
    hrRuleEn: 'Cannot finalize HR workflows; HR verification mandatory'
  },
  {
    id: 'executive-user',
    tier: 'USER',
    roleTemplate: 'EXECUTIVE_USER',
    positionPatternLo: 'ຄະນະອຳນວຍການ (ຜູ້ອຳນວຍການ, ຮອງຜູ້ອຳນວຍການ, BOD)',
    positionPatternEn: 'Executive Board (CEO, Managing Director, Deputy Director, BOD)',
    scopeSummaryLo: 'ຕິດຕາມພາບລວມອົງກອນ, ລາຍງານຜູ້ບໍລິຫານ ແລະ ພິຈາລະນາອະນຸມັດ',
    scopeSummaryEn: 'Enterprise-wide executive dashboards, reports, and endorsements',
    hrRuleLo: 'ວຽກ HR ຍັງຄົງຕ້ອງໃຫ້ HR ຢັ້ງຢືນຄວາມຖືກຕ້ອງຕາມລະບຽບ',
    hrRuleEn: 'HR compliance verification by HR remains enforced'
  },
  {
    id: 'employee-user',
    tier: 'USER',
    roleTemplate: 'EMPLOYEE_USER',
    positionPatternLo: 'ພະນັກງານທົ່ວໄປ, ວິຊາການ, ເຈົ້າໜ້າທີ່, ຊ່າງເຕັກນິກ, ພະນັກງານຂັບລົດ',
    positionPatternEn: 'General Staff, Officer, Specialist, Technician, Assistant, Driver',
    scopeSummaryLo: 'ບໍລິການຕົນເອງ (ລົງເວລາ, ຂໍລາພັກ, ເບິ່ງໃບເງິນເດືອນ, ຂໍ້ມູນສ່ວນຕົວ)',
    scopeSummaryEn: 'Self-service portal (attendance, leave, payslips, personal profile)',
    hrRuleLo: 'ທຸກຄຳຮ້ອງ HR (ລາພັກ, ຍົກຍ້າຍ, ແກ້ໄຂເວລາ) ຕ້ອງຜ່ານ HR ຢັ້ງຢືນ',
    hrRuleEn: 'All HR submissions require HR verification'
  }
];

export const ADMIN_ROLE_TEMPLATES: ReadonlyArray<RoleTemplate> = [
  'SUPER_ADMIN',
  'HR_ADMIN',
  'DEPARTMENT_ADMIN',
  'PAYROLL_ADMIN',
  'DOCUMENT_ADMIN',
  'PROCUREMENT_ADMIN',
  'CONTRACT_ADMIN',
  'ASSET_ADMIN',
  'FLEET_ADMIN',
  'FINANCE_REVIEWER'
];

export const USER_ROLE_TEMPLATES: ReadonlyArray<RoleTemplate> = [
  'EMPLOYEE_USER',
  'EXECUTIVE_USER',
  'AUDITOR'
];

export function resolveCategoryForRole(roleTemplate: RoleTemplate): UserCategory {
  return USER_ROLE_TEMPLATES.includes(roleTemplate) ? 'USER' : 'ADMIN';
}

export function isHrVerifierRole(roleTemplate: RoleTemplate): boolean {
  return roleTemplate === 'SUPER_ADMIN' || roleTemplate === 'HR_ADMIN';
}

export function canRoleViewSensitive(roleTemplate: RoleTemplate): boolean {
  return ['SUPER_ADMIN', 'HR_ADMIN', 'PAYROLL_ADMIN', 'FINANCE_REVIEWER'].includes(roleTemplate);
}

/**
 * Classifies an employee from the Employee Registry into USER vs ADMIN tier and
 * recommended RoleTemplate based on job position title, position level code, and department.
 */
export function classifyEmployeePositionAccess(
  employee: Pick<
    EmployeeRecord,
    'departmentId' | 'unitType' | 'jobPositionTitle' | 'positionId'
  >,
  positions: ReadonlyArray<JobPosition> = [],
  units: ReadonlyArray<OrganizationalUnit> = []
): PositionAccessRecommendation {
  const matchedPos = employee.positionId
    ? positions.find((p) => p.id === employee.positionId)
    : undefined;
  const matchedUnit = units.find(
    (u) => normalizeDepartmentKey(u.departmentId) === normalizeDepartmentKey(employee.departmentId)
  );

  const combinedTitle = [
    employee.jobPositionTitle || '',
    matchedPos?.titleLo || '',
    matchedPos?.titleEn || '',
    matchedPos?.levelCode || ''
  ]
    .join(' ')
    .toLowerCase();

  const deptKey = normalizeDepartmentKey(employee.departmentId);
  const isBodUnit =
    employee.unitType === 'EXECUTIVE_MANAGEMENT' ||
    deptKey === 'BOD' ||
    matchedUnit?.unitType === 'EXECUTIVE_MANAGEMENT';

  const makeRec = (
    roleTemplate: RoleTemplate,
    reasonLo: string,
    reasonEn: string,
    allDeptScopes = false
  ): PositionAccessRecommendation => {
    const accessTier = resolveCategoryForRole(roleTemplate);
    const deptScopes = allDeptScopes
      ? ['ALL']
      : employee.departmentId && employee.departmentId !== 'UNASSIGNED'
      ? [employee.departmentId]
      : [];
    return {
      accessTier,
      roleTemplate,
      allowedModules: [...(ROLE_MODULE_MATRIX[roleTemplate] || ['hub', 'dashboard', 'portal'])],
      departmentScopes: deptScopes,
      canViewSensitive: canRoleViewSensitive(roleTemplate),
      hrVerificationRequired: true,
      hrWorkflowScope: [...DEFAULT_HR_WORKFLOW_SCOPE],
      reasonLo,
      reasonEn
    };
  };

  // 1. System / IT Super Admin keywords
  if (
    /(super\s*admin|system\s*admin|it\s*admin|ຜູ້ດູແລລະບົບ|ແອັດມິນລະບົບ)/i.test(combinedTitle)
  ) {
    return makeRec(
      'SUPER_ADMIN',
      'ຕຳແໜ່ງຜູ້ດູແລລະບົບ (Admin ສູງສຸດ)',
      'System administrator position (Admin tier)',
      true
    );
  }

  // 2. Executive Management / Board of Directors
  if (
    isBodUnit ||
    /(ຜູ້ອຳນວຍການ|ຮອງຜູ້ອຳນວຍການ|ປະທານ|ຄະນະອຳນວຍການ|managing director|ceo|cfo|coo|executive director|board)/i.test(
      combinedTitle
    )
  ) {
    return makeRec(
      'EXECUTIVE_USER',
      'ຕຳແໜ່ງຄະນະອຳນວຍການ (User ລະດັບຜູ້ບໍລິຫານ)',
      'Executive Board position (Executive User tier)',
      true
    );
  }

  // 3. HR / Personnel / Organization specialists & managers
  if (
    /(ບຸກຄະລາກອນ|ຊັບພະຍາກອນມະນຸດ|human resource|\bhr\b|ຈັດຕັ້ງ-ພະນັກງານ|ພະນັກງານ-ຈັດຕັ້ງ|hr\s*manager|hr\s*admin|hr\s*officer)/i.test(
      combinedTitle
    )
  ) {
    return makeRec(
      'HR_ADMIN',
      'ຕຳແໜ່ງວຽກ HR / ບຸກຄະລາກອນ (Admin ພ້ອມສິດຢັ້ງຢືນວຽກ HR)',
      'HR / Personnel position (HR Admin with HR verification authority)',
      true
    );
  }

  // 4. Internal Audit / Auditor
  if (/(ກວດສອບພາຍໃນ|ຜູ້ກວດສອບ|\baudit|\bauditor)/i.test(combinedTitle)) {
    return makeRec(
      'AUDITOR',
      'ຕຳແໜ່ງກວດສອບ (User ອ່ານ/ກວດສອບ)',
      'Internal auditor position (Read-only Audit User)',
      true
    );
  }

  // 5. Payroll specialist / manager
  if (/(ເງິນເດືອນ|payroll|ຄ່າແຮງງານ)/i.test(combinedTitle)) {
    return makeRec(
      'PAYROLL_ADMIN',
      'ຕຳແໜ່ງຮັບຜິດຊອບເງິນເດືອນ (Admin ການເງິນ-ເງິນເດືອນ)',
      'Payroll administration position (Admin tier)'
    );
  }

  // 6. Finance / Accounting Manager / Reviewer
  if (
    /(ການເງິນ|ບັນຊີ|finance|accounting)/i.test(combinedTitle) &&
    /(ຫົວໜ້າ|ຮອງຫົວໜ້າ|ຜູ້ຈັດການ|manager|head|lead|chief|reviewer|supervisor|controller)/i.test(
      combinedTitle
    )
  ) {
    return makeRec(
      'FINANCE_REVIEWER',
      'ຕຳແໜ່ງຫົວໜ້າ/ກວດສອບການເງິນ (Admin ກວດສອບການເງິນ)',
      'Finance lead/reviewer position (Admin tier)'
    );
  }

  // 7. Specialized Admin Roles (Procurement, Contract, Asset, Fleet, Document)
  if (/(ຈັດຊື້|procurement|purchasing)/i.test(combinedTitle)) {
    return makeRec(
      'PROCUREMENT_ADMIN',
      'ຕຳແໜ່ງຄຸ້ມຄອງການຈັດຊື້ (Admin ສະເພາະດ້ານ)',
      'Procurement specialist/admin position (Admin tier)'
    );
  }
  if (/(ສັນຍາ|ນິຕິກຳ|contract|legal)/i.test(combinedTitle)) {
    return makeRec(
      'CONTRACT_ADMIN',
      'ຕຳແໜ່ງຄຸ້ມຄອງສັນຍາ/ນິຕິກຳ (Admin ສະເພາະດ້ານ)',
      'Contract/legal administration position (Admin tier)'
    );
  }
  if (/(ຊັບສິນ|asset|inventory|ຄັງພັດສະດຸ)/i.test(combinedTitle)) {
    return makeRec(
      'ASSET_ADMIN',
      'ຕຳແໜ່ງຄຸ້ມຄອງຊັບສິນ (Admin ສະເພາະດ້ານ)',
      'Asset management position (Admin tier)'
    );
  }
  if (/(ພາຫະນະ|fleet|transport\s*coord)/i.test(combinedTitle) && !/(ຂັບລົດ|driver)/i.test(combinedTitle)) {
    return makeRec(
      'FLEET_ADMIN',
      'ຕຳແໜ່ງຄຸ້ມຄອງພາຫະນະ (Admin ສະເພາະດ້ານ)',
      'Fleet management position (Admin tier)'
    );
  }
  if (/(ເອກະສານ|ຂາເຂົ້າ-ຂາອອກ|ເລຂາ|document\s*control|secretary|archive)/i.test(combinedTitle)) {
    return makeRec(
      'DOCUMENT_ADMIN',
      'ຕຳແໜ່ງຄຸ້ມຄອງເອກະສານ (Admin ສະເພາະດ້ານ)',
      'Document control position (Admin tier)'
    );
  }

  // 8. Department Head / Deputy Head / Manager / Supervisor / Level M-E
  const levelCode = (matchedPos?.levelCode || '').toUpperCase();
  if (
    /(ຫົວໜ້າ|ຮອງຫົວໜ້າ|ຜູ້ຈັດການ|ຮອງຜູ້ຈັດການ|ຜູ້ບໍລິຫານພະແນກ|head|deputy|manager|director|chief|supervisor|admin)/i.test(
      combinedTitle
    ) ||
    /^(M\d|E\d|D\d|L[4-9])/.test(levelCode)
  ) {
    return makeRec(
      'DEPARTMENT_ADMIN',
      'ຕຳແໜ່ງຫົວໜ້າ/ຮອງຫົວໜ້າ/ຜູ້ຈັດການພະແນກ (Admin ພະແນກ)',
      'Department management position (Department Admin tier)'
    );
  }

  // 9. Default: General Employee User
  return makeRec(
    'EMPLOYEE_USER',
    'ຕຳແໜ່ງພະນັກງານ/ວິຊາການທົ່ວໄປ (User ບໍລິການຕົນເອງ)',
    'General staff/specialist position (Standard User tier)'
  );
}

export interface UnifiedEmployeeAccessRow {
  employee: EmployeeRecord;
  savedPermission: EmployeeAccessPermissionRecord | null;
  linkedUser: UserProfile | null;
  recommendation: PositionAccessRecommendation;
  effectiveTier: UserCategory;
  effectiveRole: RoleTemplate;
  effectiveModules: MainModuleId[];
  effectiveDepartmentScopes: string[];
  effectiveCanViewSensitive: boolean;
  isConfigured: boolean;
  hrVerifiedStatus: 'PENDING_HR' | 'HR_VERIFIED';
  accountSyncStatus: 'SYNCED' | 'PENDING_ACCOUNT_LINK' | 'OUT_OF_SYNC';
  resolvedPositionTitle: string;
}

export function resolveLinkedUserForEmployee(
  employee: EmployeeRecord,
  users: ReadonlyArray<UserProfile>
): UserProfile | null {
  if (employee.linkedUserId) {
    const byUid = users.find((u) => u.uid === employee.linkedUserId);
    if (byUid) return byUid;
  }
  const emailLower = (employee.email || '').trim().toLowerCase();
  if (emailLower) {
    const byEmail = users.find((u) => (u.email || '').trim().toLowerCase() === emailLower);
    if (byEmail) return byEmail;
  }
  return null;
}

export function buildUnifiedEmployeeAccessRows(params: {
  employees: ReadonlyArray<EmployeeRecord>;
  accessPermissions: ReadonlyArray<EmployeeAccessPermissionRecord>;
  users: ReadonlyArray<UserProfile>;
  positions: ReadonlyArray<JobPosition>;
  units: ReadonlyArray<OrganizationalUnit>;
}): UnifiedEmployeeAccessRow[] {
  const { employees, accessPermissions, users, positions, units } = params;
  const permByEmpId = new Map<string, EmployeeAccessPermissionRecord>();
  for (const perm of accessPermissions) {
    permByEmpId.set(perm.employeeId || perm.id, perm);
  }

  const posById = new Map(positions.map((p) => [p.id, p]));

  return employees
    .map((employee): UnifiedEmployeeAccessRow => {
      const savedPermission = permByEmpId.get(employee.id) || null;
      const linkedUser = resolveLinkedUserForEmployee(employee, users);
      const recommendation = classifyEmployeePositionAccess(employee, positions, units);
      const matchedPos = employee.positionId ? posById.get(employee.positionId) : undefined;
      const resolvedPositionTitle =
        employee.jobPositionTitle || matchedPos?.titleLo || matchedPos?.titleEn || '—';

      const effectiveRole: RoleTemplate =
        savedPermission?.roleTemplate ||
        (linkedUser && linkedUser.departmentId !== 'UNASSIGNED'
          ? linkedUser.roleTemplate
          : recommendation.roleTemplate);

      const effectiveTier: UserCategory =
        savedPermission?.accessTier || resolveCategoryForRole(effectiveRole);

      const effectiveModules: MainModuleId[] =
        savedPermission?.allowedModules ||
        ROLE_MODULE_MATRIX[effectiveRole] ||
        recommendation.allowedModules;

      const effectiveDepartmentScopes: string[] =
        savedPermission?.departmentScopes ||
        (employee.departmentId && employee.departmentId !== 'UNASSIGNED'
          ? [employee.departmentId]
          : []);

      const effectiveCanViewSensitive: boolean =
        savedPermission?.canViewSensitive ?? canRoleViewSensitive(effectiveRole);

      let accountSyncStatus: 'SYNCED' | 'PENDING_ACCOUNT_LINK' | 'OUT_OF_SYNC' =
        'PENDING_ACCOUNT_LINK';
      if (linkedUser) {
        const deptMatch =
          normalizeDepartmentKey(linkedUser.departmentId) ===
          normalizeDepartmentKey(employee.departmentId);
        const roleMatch = linkedUser.roleTemplate === effectiveRole;
        const catMatch = linkedUser.category === effectiveTier;
        accountSyncStatus = deptMatch && roleMatch && catMatch ? 'SYNCED' : 'OUT_OF_SYNC';
      }

      const hrVerifiedStatus: 'PENDING_HR' | 'HR_VERIFIED' =
        savedPermission?.hrVerifiedStatus || 'PENDING_HR';

      return {
        employee,
        savedPermission,
        linkedUser,
        recommendation,
        effectiveTier,
        effectiveRole,
        effectiveModules,
        effectiveDepartmentScopes,
        effectiveCanViewSensitive,
        isConfigured: savedPermission !== null,
        hrVerifiedStatus,
        accountSyncStatus,
        resolvedPositionTitle
      };
    })
    .sort((a, b) => {
      const codeCmp = (a.employee.employeeCode || '').localeCompare(b.employee.employeeCode || '');
      if (codeCmp !== 0) return codeCmp;
      return (a.employee.fullNameLo || '').localeCompare(b.employee.fullNameLo || '');
    });
}

export interface AccessCoverageSummary {
  totalEmployees: number;
  configuredCount: number;
  unconfiguredCount: number;
  coveragePercent: number;
  adminCount: number;
  userCount: number;
  hrVerifierCount: number;
  linkedAccountCount: number;
  syncedAccountCount: number;
  outOfSyncCount: number;
  hrVerifiedCount: number;
  pendingHrVerificationCount: number;
}

export function computeAccessCoverageSummary(
  rows: ReadonlyArray<UnifiedEmployeeAccessRow>
): AccessCoverageSummary {
  const totalEmployees = rows.length;
  const configuredCount = rows.filter((r) => r.isConfigured).length;
  const adminCount = rows.filter((r) => r.effectiveTier === 'ADMIN').length;
  const userCount = rows.filter((r) => r.effectiveTier === 'USER').length;
  const hrVerifierCount = rows.filter((r) => isHrVerifierRole(r.effectiveRole)).length;
  const linkedAccountCount = rows.filter((r) => r.linkedUser !== null).length;
  const syncedAccountCount = rows.filter((r) => r.accountSyncStatus === 'SYNCED').length;
  const outOfSyncCount = rows.filter((r) => r.accountSyncStatus === 'OUT_OF_SYNC').length;
  const hrVerifiedCount = rows.filter((r) => r.hrVerifiedStatus === 'HR_VERIFIED').length;

  return {
    totalEmployees,
    configuredCount,
    unconfiguredCount: totalEmployees - configuredCount,
    coveragePercent: totalEmployees > 0 ? Math.round((configuredCount / totalEmployees) * 100) : 0,
    adminCount,
    userCount,
    hrVerifierCount,
    linkedAccountCount,
    syncedAccountCount,
    outOfSyncCount,
    hrVerifiedCount,
    pendingHrVerificationCount: totalEmployees - hrVerifiedCount
  };
}
