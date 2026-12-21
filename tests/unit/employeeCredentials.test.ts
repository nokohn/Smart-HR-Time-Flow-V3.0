import { describe, expect, it } from 'vitest';
import {
  hashCredentialPassword,
  issuePhoneVerificationChallenge,
  maskPhoneNumber,
  normalizeServerLaoPhone,
  validateCredentialPasswordPolicy,
  verifyCredentialPassword,
  verifyPhoneVerificationChallenge
} from '../../server/security/credentialCrypto.ts';
import {
  buildEmployeeCredentialDirectory,
  isValidNormalizedPhone,
  isValidReferenceEmail,
  normalizeLaoPhone,
  resolveEmployeeCredentialCategory,
  resolveEmployeeReferenceContacts
} from '../../src/utils/employeeCredentials';
import type {
  EmployeeCredentialRecord,
  EmployeePersonalProfileRecord,
  EmployeeRecord,
  EmploymentContract,
  UserProfile
} from '../../src/types/enterprise';

function makeEmployee(overrides: Partial<EmployeeRecord> = {}): EmployeeRecord {
  return {
    id: 'emp-001',
    employeeCode: 'LHSE-001',
    organizationId: 'LHSE',
    departmentId: 'ADM-FIN',
    unitType: 'DEPARTMENT',
    fullNameLo: 'ທ້າວ ສົມຊາຍ ວົງສະຫວັນ',
    fullNameEn: 'Somchai Vongsavanh',
    email: 'somchai@lhse.la',
    phone: '020 5555 1234',
    jobPositionTitle: 'ວິຊາການບັນຊີ',
    employmentStatus: 'ACTIVE',
    accountStatus: 'ACCOUNT_PENDING',
    status: 'ACTIVE',
    createdAt: '2026-01-01T00:00:00.000Z',
    createdBy: 'admin-1',
    version: 1,
    ...overrides
  };
}

describe('Employee Credentials — Crypto & Phone OTP Verification', () => {
  it('enforces password policy and hashes/verifies with scrypt + timingSafeEqual', async () => {
    expect(validateCredentialPasswordPolicy('short1').valid).toBe(false);
    expect(validateCredentialPasswordPolicy('onlyletters').valid).toBe(false);
    expect(validateCredentialPasswordPolicy('123456789').valid).toBe(false);
    expect(validateCredentialPasswordPolicy('Lhse2026!').valid).toBe(true);

    const hash = await hashCredentialPassword('Lhse2026!');
    expect(hash).toMatch(/^scrypt\$[a-f0-9]+\$[a-f0-9]+$/);
    expect(hash).not.toContain('Lhse2026!');
    expect(await verifyCredentialPassword('Lhse2026!', hash)).toBe(true);
    expect(await verifyCredentialPassword('WrongPass123', hash)).toBe(false);
    expect(await verifyCredentialPassword('Lhse2026!', 'invalid-hash')).toBe(false);
  });

  it('normalizes Lao phone numbers consistently on client and server', () => {
    expect(normalizeLaoPhone('020 5555 1234')).toBe('+8562055551234');
    expect(normalizeLaoPhone('8562055551234')).toBe('+8562055551234');
    expect(normalizeLaoPhone('+856 020 5555 1234')).toBe('+8562055551234');
    expect(normalizeServerLaoPhone('020-5555-1234')).toBe('+8562055551234');
    expect(isValidNormalizedPhone('020 5555 1234')).toBe(true);
    expect(isValidNormalizedPhone('123')).toBe(false);
    expect(maskPhoneNumber('+8562055551234')).toBe('+85620****234');
  });

  it('issues, verifies, and consumes 6-digit phone OTP challenge (single-use)', async () => {
    const challenge = await issuePhoneVerificationChallenge({
      employeeId: 'emp-contract-1',
      phone: '020 9999 8888',
      issuedByUid: 'hr-admin-1'
    });
    expect(challenge.normalizedPhone).toBe('+8562099998888');
    expect(challenge.verificationCode).toMatch(/^\d{6}$/);

    // Wrong code rejected
    const wrong = await verifyPhoneVerificationChallenge({
      challengeId: challenge.challengeId,
      employeeId: 'emp-contract-1',
      phone: '020 9999 8888',
      code: challenge.verificationCode === '000000' ? '111111' : '000000'
    });
    expect(wrong.verified).toBe(false);

    // Valid code accepted
    const ok = await verifyPhoneVerificationChallenge({
      challengeId: challenge.challengeId,
      employeeId: 'emp-contract-1',
      phone: '+8562099998888',
      code: challenge.verificationCode
    });
    expect(ok.verified).toBe(true);
    if (ok.verified) {
      expect(ok.normalizedPhone).toBe('+8562099998888');
    }

    // Replay rejected (single-use consumed)
    const replay = await verifyPhoneVerificationChallenge({
      challengeId: challenge.challengeId,
      employeeId: 'emp-contract-1',
      phone: '+8562099998888',
      code: challenge.verificationCode
    });
    expect(replay.verified).toBe(false);
  });
});

describe('Employee Credentials — Registry Reference Linkage', () => {
  it('classifies permanent staff as REGULAR_EMPLOYEE (Email) and contract staff as CONTRACT_EMPLOYEE (Phone)', () => {
    const regularEmp = makeEmployee({ id: 'emp-reg', email: 'regular@lhse.la' });
    const contractEmp = makeEmployee({
      id: 'emp-con',
      employeeCode: 'LHSE-002',
      email: '',
      phone: '020 7777 6666',
      jobPositionTitle: 'ພະນັກງານຂັບລົດ'
    });
    const keywordContractEmp = makeEmployee({
      id: 'emp-kw',
      employeeCode: 'LHSE-003',
      jobPositionTitle: 'ພະນັກງານສັນຍາຈ້າງ ພາກສະໜາມ',
      phone: '020 8888 1111'
    });

    const contracts: EmploymentContract[] = [
      {
        id: 'ctr-1',
        organizationId: 'LHSE',
        departmentId: 'ADM-FIN',
        employeeId: 'emp-reg',
        contractNumber: 'CTR-PERM-001',
        contractType: 'PERMANENT',
        positionTitle: 'ວິຊາການບັນຊີ',
        baseSalaryLak: 5500000,
        startDate: '2025-01-01',
        status: 'ACTIVE',
        createdAt: '2025-01-01T00:00:00.000Z',
        createdBy: 'hr-1',
        version: 1
      },
      {
        id: 'ctr-2',
        organizationId: 'LHSE',
        departmentId: 'ADM-FIN',
        employeeId: 'emp-con',
        contractNumber: 'CTR-FIX-002',
        contractType: 'FIXED_TERM',
        positionTitle: 'ພະນັກງານຂັບລົດ',
        baseSalaryLak: 4000000,
        startDate: '2026-01-01',
        endDate: '2026-12-31',
        status: 'ACTIVE',
        createdAt: '2026-01-01T00:00:00.000Z',
        createdBy: 'hr-1',
        version: 1
      }
    ];

    const regCat = resolveEmployeeCredentialCategory(regularEmp, contracts);
    expect(regCat.category).toBe('REGULAR_EMPLOYEE');
    expect(regCat.authMethod).toBe('EMAIL_PASSWORD');

    const conCat = resolveEmployeeCredentialCategory(contractEmp, contracts);
    expect(conCat.category).toBe('CONTRACT_EMPLOYEE');
    expect(conCat.authMethod).toBe('PHONE_VERIFICATION');
    expect(conCat.contractNumber).toBe('CTR-FIX-002');

    const kwCat = resolveEmployeeCredentialCategory(keywordContractEmp, contracts);
    expect(kwCat.category).toBe('CONTRACT_EMPLOYEE');
    expect(kwCat.authMethod).toBe('PHONE_VERIFICATION');
    expect(kwCat.reason).toBe('POSITION_TITLE');
  });

  it('prefers Employee Registry email/phone over Personal Profile fallbacks and builds full directory', () => {
    const emp1 = makeEmployee({ id: 'emp-1', email: 'Primary@LHSE.la', phone: '020 1111 2222' });
    const emp2 = makeEmployee({
      id: 'emp-2',
      employeeCode: 'LHSE-002',
      email: '',
      phone: '',
      jobPositionTitle: 'ພະນັກງານສັນຍາຈ້າງ'
    });

    const profiles: EmployeePersonalProfileRecord[] = [
      {
        id: 'emp-1',
        organizationId: 'LHSE',
        departmentId: 'ADM-FIN',
        employeeId: 'emp-1',
        linkedUserId: '',
        personalEmail: 'fallback@gmail.com',
        phone: '020 9999 9999',
        status: 'ACTIVE',
        createdAt: '2026-01-01T00:00:00.000Z',
        createdBy: 'hr-1',
        version: 1
      },
      {
        id: 'emp-2',
        organizationId: 'LHSE',
        departmentId: 'ADM-FIN',
        employeeId: 'emp-2',
        linkedUserId: '',
        phone: '020 3333 4444',
        status: 'ACTIVE',
        createdAt: '2026-01-01T00:00:00.000Z',
        createdBy: 'hr-1',
        version: 1
      }
    ];

    const contacts1 = resolveEmployeeReferenceContacts(emp1, profiles, [] as UserProfile[]);
    expect(contacts1.referenceEmail).toBe('primary@lhse.la');
    expect(contacts1.emailSource).toBe('EMPLOYEE_REGISTRY');
    expect(contacts1.phoneSource).toBe('EMPLOYEE_REGISTRY');

    const contacts2 = resolveEmployeeReferenceContacts(emp2, profiles, [] as UserProfile[]);
    expect(contacts2.normalizedPhone).toBe('+8562033334444');
    expect(contacts2.phoneSource).toBe('PERSONAL_PROFILE');

    const cred1: EmployeeCredentialRecord = {
      id: 'emp-1',
      organizationId: 'LHSE',
      departmentId: 'ADM-FIN',
      employeeId: 'emp-1',
      employeeCode: 'LHSE-001',
      fullNameLo: emp1.fullNameLo,
      roleTemplate: 'EMPLOYEE_USER',
      employmentCategory: 'REGULAR_EMPLOYEE',
      authMethod: 'EMAIL_PASSWORD',
      contractType: 'PERMANENT',
      username: 'primary@lhse.la',
      referenceEmail: 'primary@lhse.la',
      passwordHash: 'scrypt$00112233445566778899aabbccddeeff$00112233445566778899aabbccddeeff',
      passwordAlgorithm: 'scrypt-v1',
      passwordSet: true,
      mustChangePassword: true,
      phoneVerificationStatus: 'NOT_REQUIRED',
      accountStatus: 'ACTIVE',
      createdAt: '2026-01-01T00:00:00.000Z',
      createdBy: 'admin-1',
      version: 1
    };

    const dir = buildEmployeeCredentialDirectory({
      employees: [emp1, emp2],
      contracts: [],
      personalProfiles: profiles,
      credentials: [cred1],
      permissions: [],
      users: []
    });

    expect(dir).toHaveLength(2);
    expect(dir[0].effectiveUsername).toBe('primary@lhse.la');
    expect(dir[0].isProvisioned).toBe(true);
    expect(dir[1].employmentCategory).toBe('CONTRACT_EMPLOYEE');
    expect(dir[1].effectiveUsername).toBe('+8562033334444');
    expect(dir[1].isProvisioned).toBe(false);
    expect(isValidReferenceEmail('primary@lhse.la')).toBe(true);
    expect(isValidReferenceEmail('not-an-email')).toBe(false);
  });
});
