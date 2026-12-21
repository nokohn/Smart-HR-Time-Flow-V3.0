import type {
  CredentialAccountStatus,
  CredentialAuthMethod,
  EmployeeAccessPermissionRecord,
  EmployeeCredentialRecord,
  EmployeePersonalProfileRecord,
  EmployeeRecord,
  EmploymentContract,
  EmploymentCredentialCategory,
  RoleTemplate,
  UserProfile
} from '../types/enterprise';

const CONTRACT_KEYWORDS = [
  'ສັນຍາຈ້າງ',
  'ພະນັກງານສັນຍາ',
  'ສັນຍາ',
  'ຊົ່ວຄາວ',
  'ທົດລອງງານ',
  'contract',
  'contractor',
  'consultant',
  'fixed_term',
  'fixed-term',
  'probation',
  'temporary',
  'intern'
];

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * Normalizes Lao & international phone strings to E.164 (defaulting local 020/030 numbers to +856).
 */
export function normalizeLaoPhone(raw?: string | number | null): string {
  const cleaned = String(raw ?? '').replace(/[^\d+]/g, '').trim();
  if (!cleaned) return '';
  let normalized = cleaned;
  if (normalized.startsWith('+856')) {
    normalized = `+856${normalized.slice(4).replace(/^0+/, '')}`;
  } else if (normalized.startsWith('856')) {
    normalized = `+856${normalized.slice(3).replace(/^0+/, '')}`;
  } else if (normalized.startsWith('0')) {
    normalized = `+856${normalized.slice(1)}`;
  } else if (/^(20|30)\d{7,8}$/.test(normalized)) {
    normalized = `+856${normalized}`;
  } else if (!normalized.startsWith('+')) {
    normalized = `+${normalized}`;
  }
  return normalized;
}

export function isValidNormalizedPhone(raw?: string | number | null): boolean {
  const normalized = normalizeLaoPhone(raw);
  return /^\+\d{8,15}$/.test(normalized);
}

export function isValidReferenceEmail(raw?: string | null): boolean {
  const trimmed = String(raw ?? '').trim().toLowerCase();
  return trimmed.length > 0 && trimmed.length <= 200 && EMAIL_RE.test(trimmed);
}

/**
 * Resolves the latest/active employment contract for a given employee from employment_contracts.
 */
export function findLatestContractForEmployee(
  employeeId: string,
  contracts: ReadonlyArray<EmploymentContract>
): EmploymentContract | undefined {
  const empContracts = contracts.filter((c) => c.employeeId === employeeId && c.status !== 'ARCHIVED');
  if (empContracts.length === 0) return undefined;
  return [...empContracts].sort((a, b) => {
    const aActive = a.status === 'ACTIVE' || a.status === 'EXPIRING_SOON' ? 1 : 0;
    const bActive = b.status === 'ACTIVE' || b.status === 'EXPIRING_SOON' ? 1 : 0;
    if (aActive !== bActive) return bActive - aActive;
    return (b.startDate || b.createdAt || '').localeCompare(a.startDate || a.createdAt || '');
  })[0];
}

/**
 * Classifies an employee as REGULAR_EMPLOYEE (Email + Password) or CONTRACT_EMPLOYEE (Phone Verification)
 * systematically referenced from Employment Contracts and Employee Registry position metadata.
 */
export function resolveEmployeeCredentialCategory(
  employee: Pick<EmployeeRecord, 'id' | 'jobPositionTitle' | 'sourceRefNo' | 'email' | 'phone'>,
  contracts: ReadonlyArray<EmploymentContract>
): {
  category: EmploymentCredentialCategory;
  authMethod: CredentialAuthMethod;
  contractType: 'PERMANENT' | 'FIXED_TERM' | 'PROBATION' | 'CONSULTANT' | 'UNSPECIFIED';
  contractNumber?: string;
  reason: 'CONTRACT_RECORD' | 'POSITION_TITLE' | 'DEFAULT_REGULAR';
} {
  const latestContract = findLatestContractForEmployee(employee.id, contracts);
  if (latestContract) {
    const isContractStaff = latestContract.contractType !== 'PERMANENT';
    return {
      category: isContractStaff ? 'CONTRACT_EMPLOYEE' : 'REGULAR_EMPLOYEE',
      authMethod: isContractStaff ? 'PHONE_VERIFICATION' : 'EMAIL_PASSWORD',
      contractType: latestContract.contractType,
      contractNumber: latestContract.contractNumber,
      reason: 'CONTRACT_RECORD'
    };
  }

  const hay = `${employee.jobPositionTitle || ''} ${employee.sourceRefNo || ''}`.toLowerCase();
  if (CONTRACT_KEYWORDS.some((kw) => hay.includes(kw))) {
    return {
      category: 'CONTRACT_EMPLOYEE',
      authMethod: 'PHONE_VERIFICATION',
      contractType: 'FIXED_TERM',
      reason: 'POSITION_TITLE'
    };
  }

  return {
    category: 'REGULAR_EMPLOYEE',
    authMethod: 'EMAIL_PASSWORD',
    contractType: 'PERMANENT',
    reason: 'DEFAULT_REGULAR'
  };
}

/**
 * Resolves authoritative reference contact details (email & phone) strictly starting
 * from the Employee Registry (`employees`), with fallback inspection of `employee_personal_profiles`
 * and linked `users`.
 */
export function resolveEmployeeReferenceContacts(
  employee: EmployeeRecord,
  personalProfiles: ReadonlyArray<EmployeePersonalProfileRecord>,
  users: ReadonlyArray<UserProfile>
): {
  referenceEmail: string;
  emailSource: 'EMPLOYEE_REGISTRY' | 'PERSONAL_PROFILE' | 'USER_ACCOUNT' | 'MISSING';
  referencePhone: string;
  normalizedPhone: string;
  phoneSource: 'EMPLOYEE_REGISTRY' | 'PERSONAL_PROFILE' | 'MISSING';
  linkedUser?: UserProfile;
} {
  const linkedUser = users.find(
    (u) =>
      (employee.linkedUserId && u.uid === employee.linkedUserId) ||
      (employee.email && u.email && u.email.toLowerCase() === employee.email.toLowerCase())
  );

  const personalProfile = personalProfiles.find(
    (p) =>
      p.employeeId === employee.id ||
      (employee.linkedUserId && p.linkedUserId === employee.linkedUserId) ||
      (linkedUser && p.linkedUserId === linkedUser.uid)
  );

  const empEmail = String(employee.email ?? '').trim();
  const empPhone = String(employee.phone ?? '').trim();
  const profileEmail = String(personalProfile?.personalEmail ?? '').trim();
  const profilePhone = String(personalProfile?.phone ?? '').trim();
  const userEmail = String(linkedUser?.email ?? '').trim();

  let referenceEmail = '';
  let emailSource: 'EMPLOYEE_REGISTRY' | 'PERSONAL_PROFILE' | 'USER_ACCOUNT' | 'MISSING' = 'MISSING';
  if (empEmail) {
    referenceEmail = empEmail.toLowerCase();
    emailSource = 'EMPLOYEE_REGISTRY';
  } else if (profileEmail) {
    referenceEmail = profileEmail.toLowerCase();
    emailSource = 'PERSONAL_PROFILE';
  } else if (userEmail) {
    referenceEmail = userEmail.toLowerCase();
    emailSource = 'USER_ACCOUNT';
  }

  let referencePhone = '';
  let phoneSource: 'EMPLOYEE_REGISTRY' | 'PERSONAL_PROFILE' | 'MISSING' = 'MISSING';
  if (empPhone) {
    referencePhone = empPhone;
    phoneSource = 'EMPLOYEE_REGISTRY';
  } else if (profilePhone) {
    referencePhone = profilePhone;
    phoneSource = 'PERSONAL_PROFILE';
  }

  return {
    referenceEmail,
    emailSource,
    referencePhone,
    normalizedPhone: normalizeLaoPhone(referencePhone),
    phoneSource,
    linkedUser
  };
}

export interface EmployeeCredentialDirectoryRow {
  employee: EmployeeRecord;
  credential?: EmployeeCredentialRecord;
  linkedUser?: UserProfile;
  permission?: EmployeeAccessPermissionRecord;
  employmentCategory: EmploymentCredentialCategory;
  authMethod: CredentialAuthMethod;
  contractType: 'PERMANENT' | 'FIXED_TERM' | 'PROBATION' | 'CONSULTANT' | 'UNSPECIFIED';
  contractNumber?: string;
  referenceEmail: string;
  emailSource: 'EMPLOYEE_REGISTRY' | 'PERSONAL_PROFILE' | 'USER_ACCOUNT' | 'MISSING';
  referencePhone: string;
  normalizedPhone: string;
  phoneSource: 'EMPLOYEE_REGISTRY' | 'PERSONAL_PROFILE' | 'MISSING';
  effectiveUsername: string;
  roleTemplate: RoleTemplate;
  isProvisioned: boolean;
  isPasswordSet: boolean;
  isPhoneVerified: boolean;
  needsReferenceContact: boolean;
  accountStatus: CredentialAccountStatus;
}

export function buildEmployeeCredentialDirectory(params: {
  employees: ReadonlyArray<EmployeeRecord>;
  contracts: ReadonlyArray<EmploymentContract>;
  personalProfiles: ReadonlyArray<EmployeePersonalProfileRecord>;
  credentials: ReadonlyArray<EmployeeCredentialRecord>;
  permissions: ReadonlyArray<EmployeeAccessPermissionRecord>;
  users: ReadonlyArray<UserProfile>;
}): EmployeeCredentialDirectoryRow[] {
  const credByEmpId = new Map<string, EmployeeCredentialRecord>();
  params.credentials.forEach((c) => credByEmpId.set(c.employeeId, c));

  const permByEmpId = new Map<string, EmployeeAccessPermissionRecord>();
  params.permissions.forEach((p) => permByEmpId.set(p.employeeId, p));

  return params.employees
    .filter((e) => e.status !== 'ARCHIVED')
    .map((emp) => {
      const cred = credByEmpId.get(emp.id);
      const perm = permByEmpId.get(emp.id);
      const detected = resolveEmployeeCredentialCategory(emp, params.contracts);
      const contacts = resolveEmployeeReferenceContacts(emp, params.personalProfiles, params.users);

      const employmentCategory = cred?.employmentCategory || detected.category;
      const authMethod: CredentialAuthMethod =
        employmentCategory === 'CONTRACT_EMPLOYEE' ? 'PHONE_VERIFICATION' : 'EMAIL_PASSWORD';

      const effectiveUsername =
        cred?.username ||
        (employmentCategory === 'CONTRACT_EMPLOYEE'
          ? contacts.normalizedPhone || contacts.referencePhone
          : contacts.referenceEmail);

      const needsReferenceContact =
        employmentCategory === 'CONTRACT_EMPLOYEE'
          ? !isValidNormalizedPhone(cred?.referencePhone || contacts.referencePhone)
          : !isValidReferenceEmail(cred?.referenceEmail || contacts.referenceEmail);

      const isPasswordSet = Boolean(cred?.passwordSet && cred?.passwordHash);
      const isPhoneVerified = cred?.phoneVerificationStatus === 'VERIFIED';
      const isProvisioned =
        Boolean(cred) &&
        (employmentCategory === 'CONTRACT_EMPLOYEE'
          ? isPhoneVerified || isPasswordSet
          : isPasswordSet);

      const accountStatus: CredentialAccountStatus =
        cred?.accountStatus ||
        (needsReferenceContact
          ? 'PENDING_VERIFICATION'
          : isProvisioned
          ? 'ACTIVE'
          : 'PENDING_VERIFICATION');

      const roleTemplate: RoleTemplate =
        cred?.roleTemplate ||
        perm?.roleTemplate ||
        contacts.linkedUser?.roleTemplate ||
        'EMPLOYEE_USER';

      return {
        employee: emp,
        credential: cred,
        linkedUser: contacts.linkedUser,
        permission: perm,
        employmentCategory,
        authMethod,
        contractType: cred?.contractType || detected.contractType,
        contractNumber: cred?.contractNumber || detected.contractNumber,
        referenceEmail: cred?.referenceEmail || contacts.referenceEmail,
        emailSource: contacts.emailSource,
        referencePhone: cred?.referencePhone || contacts.referencePhone,
        normalizedPhone: normalizeLaoPhone(cred?.referencePhone || contacts.referencePhone),
        phoneSource: contacts.phoneSource,
        effectiveUsername,
        roleTemplate,
        isProvisioned,
        isPasswordSet,
        isPhoneVerified,
        needsReferenceContact,
        accountStatus
      };
    })
    .sort((a, b) =>
      String(a.employee.employeeCode || '').localeCompare(String(b.employee.employeeCode || ''))
    );
}

/**
 * Generates a cryptographically strong temporary password using Web Crypto API.
 */
export function generateStrongTemporaryPassword(length = 12): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '@#$%&*!';
  const all = upper + lower + digits + symbols;

  const buf = new Uint32Array(length);
  globalThis.crypto.getRandomValues(buf);

  const chars: string[] = [
    upper[buf[0] % upper.length],
    lower[buf[1] % lower.length],
    digits[buf[2] % digits.length],
    symbols[buf[3] % symbols.length]
  ];
  for (let i = 4; i < length; i += 1) {
    chars.push(all[buf[i] % all.length]);
  }
  // Fisher-Yates shuffle with crypto randomness
  const shuffleBuf = new Uint32Array(chars.length);
  globalThis.crypto.getRandomValues(shuffleBuf);
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = shuffleBuf[i] % (i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}
