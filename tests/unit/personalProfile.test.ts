import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ROLE_MODULE_MATRIX } from '../../src/types/rbac';
import { translateModuleId } from '../../src/utils/laoLabels';
import { buildModuleHubCatalog, SELECTABLE_MODULE_ORDER } from '../../src/utils/moduleHubCatalog';
import {
  calculateProfileCompleteness,
  calculateServiceTenure,
  formatResidentialAddress,
  hasRestrictedPersonalKey,
  isValidPhotoDataUrl,
  resolveReferencedEmployee,
  translateBloodGroup,
  translateMaritalStatus,
  validatePersonalProfileInput
} from '../../src/utils/personalProfile';
import {
  buildPersonalProfileA4Html,
  buildPersonalProfileCsvFilename,
  buildPersonalProfilePdfFilename
} from '../../src/utils/personalProfileA4';
import { getLhseLogoDataUri, getLhseLogoSvgString } from '../../src/utils/lhseLogoSvg';
import type {
  EmployeePersonalProfileRecord,
  EmployeeRecord,
  RoleTemplate,
  UserProfile
} from '../../src/types/enterprise';

const SAMPLE_EMPLOYEE: EmployeeRecord = {
  id: 'emp-001',
  employeeCode: 'LHSE-001',
  organizationId: 'LHSE',
  departmentId: 'ADMIN',
  unitType: 'DEPARTMENT',
  fullNameLo: 'ທ້າວ ສົມຊາຍ ພົມມະວົງ',
  fullNameEn: 'Somchai Phommavong',
  gender: 'MALE',
  birthDate: '1990-05-15',
  educationLevel: 'ປະລິນຍາຕີ',
  generalEducation: 'ມ.7',
  email: 'somchai@lhse.la',
  phone: '+856 20 55551234',
  jobPositionTitle: 'ວິຊາການບຸກຄະລາກອນ',
  hireDate: '2021-01-10',
  employmentStatus: 'ACTIVE',
  accountStatus: 'ACTIVE',
  linkedUserId: 'uid-emp-001',
  status: 'ACTIVE',
  createdAt: '2021-01-10T00:00:00.000Z',
  createdBy: 'hr-admin',
  version: 1
};

const SAMPLE_PHOTO_JPEG = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAA==';

const SAMPLE_PERSONAL_PROFILE: EmployeePersonalProfileRecord = {
  id: 'uid-emp-001',
  organizationId: 'LHSE',
  departmentId: 'ADMIN',
  employeeId: 'emp-001',
  linkedUserId: 'uid-emp-001',
  employeeCode: 'LHSE-001',
  fullNameLo: 'ທ້າວ ສົມຊາຍ ພົມມະວົງ',
  fullNameEn: 'Somchai Phommavong',
  photoDataUrl: SAMPLE_PHOTO_JPEG,
  nickname: 'ຊາຍ',
  personalEmail: 'somchai.personal@example.com',
  phone: '+856 20 55551234',
  secondaryPhone: '+856 20 99990000',
  nationality: 'ລາວ',
  maritalStatus: 'MARRIED',
  bloodGroup: 'O+',
  currentVillage: 'ໂພນທັນ',
  currentDistrict: 'ໄຊເສດຖາ',
  currentProvince: 'ນະຄອນຫຼວງວຽງຈັນ',
  permanentAddress: 'ບ້ານໂພນທັນ, ເມືອງໄຊເສດຖາ, ນະຄອນຫຼວງວຽງຈັນ',
  emergencyContactName: 'ນາງ ຄຳແພງ ພົມມະວົງ',
  emergencyContactRelation: 'ຄູ່ສົມລົດ',
  emergencyContactPhone: '+856 20 77778888',
  emergencyContactAddress: 'ນະຄອນຫຼວງວຽງຈັນ',
  preferredLanguage: 'lo',
  shortBio: 'ພະນັກງານວິຊາການພະແນກບໍລິຫານ',
  status: 'ACTIVE',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-02-01T00:00:00.000Z',
  createdBy: 'uid-emp-001',
  updatedBy: 'uid-emp-001',
  version: 1
};

describe('Employee Personal Information module domain helpers & governance', () => {
  it('grants personal-profile module access to all 13 LHSE roles', () => {
    const roles = Object.keys(ROLE_MODULE_MATRIX) as RoleTemplate[];
    expect(roles).toHaveLength(13);
    for (const role of roles) {
      expect(ROLE_MODULE_MATRIX[role]).toContain('personal-profile');
    }
  });

  it('places personal-profile directly under employees inside HRM submenu (not duplicated top-level)', () => {
    expect(translateModuleId('personal-profile', 'lo')).toBe('ຂໍ້ມູນສ່ວນຕົວພະນັກງານ');
    expect(translateModuleId('personal-profile', 'en')).toBe('Employee Personal Info');
    expect(SELECTABLE_MODULE_ORDER).not.toContain('personal-profile');

    const appShellSource = fs.readFileSync(
      path.resolve(process.cwd(), 'src/layouts/AppShell.tsx'),
      'utf8'
    );
    const empIdx = appShellSource.indexOf("{ id: 'employees' }");
    const ppIdx = appShellSource.indexOf("{ id: 'personal-profile' }");
    expect(empIdx).toBeGreaterThan(-1);
    expect(ppIdx).toBeGreaterThan(empIdx);
    // Directly adjacent in HRM_SUBMODULES
    expect(ppIdx - empIdx).toBeLessThan(80);

    const hrAdminUser: UserProfile = {
      uid: 'uid-hr-001',
      organizationId: 'LHSE',
      departmentId: 'ADMIN',
      category: 'ADMIN',
      roleTemplate: 'HR_ADMIN',
      displayName: 'HR Admin',
      email: 'hr@lhse.la',
      departmentScopes: ['*'],
      allowedModules: ROLE_MODULE_MATRIX.HR_ADMIN,
      canViewSensitive: true,
      status: 'ACTIVE',
      tokenVersion: 1,
      mfaEnforced: false,
      createdAt: '2026-01-01T00:00:00.000Z',
      version: 1
    };

    const catalog = buildModuleHubCatalog({
      profile: hrAdminUser,
      lang: 'lo',
      selectedDepartment: 'ALL',
      units: [],
      offices: [],
      positions: [],
      employees: [SAMPLE_EMPLOYEE],
      personalProfiles: [SAMPLE_PERSONAL_PROFILE],
      employmentContracts: [],
      transfers: [],
      appointments: [],
      attendanceEvents: [],
      devices: [],
      shifts: [],
      holidays: [],
      leaveRequests: [],
      payrollRecords: [],
      kpiEvaluations: [],
      trainingEnrollments: [],
      benefitRequests: [],
      businessTrips: [],
      documents: [],
      purchaseRequests: [],
      suppliers: [],
      contracts: [],
      assets: [],
      vehicles: [],
      vehicleBookings: [],
      importJobs: [],
      users: [hrAdminUser],
      auditLogs: [],
      systemSettings: []
    });

    const hrmEntry = catalog.find((m) => m.id === 'hrm');
    expect(hrmEntry).toBeDefined();
    const subIds = (hrmEntry?.submenus || []).map((s) => s.id);
    const subEmpIdx = subIds.indexOf('employees');
    const subPpIdx = subIds.indexOf('personal-profile');
    expect(subEmpIdx).toBeGreaterThanOrEqual(0);
    expect(subPpIdx).toBe(subEmpIdx + 1);
  });

  it('computes profile completeness accurately across empty, partial, and complete profiles', () => {
    const empty = calculateProfileCompleteness(null, null);
    expect(empty.percent).toBe(0);
    expect(empty.missingFields).toHaveLength(10);

    const partial = calculateProfileCompleteness(SAMPLE_EMPLOYEE, null);
    expect(partial.completedCount).toBe(6);
    expect(partial.percent).toBe(60);

    const full = calculateProfileCompleteness(SAMPLE_EMPLOYEE, SAMPLE_PERSONAL_PROFILE);
    expect(full.percent).toBe(100);
    expect(full.missingFields).toHaveLength(0);
  });

  it('computes service tenure accurately and ignores invalid or future dates', () => {
    const tenure = calculateServiceTenure('2021-01-10', '2026-04-15');
    expect(tenure).not.toBeNull();
    expect(tenure?.years).toBe(5);
    expect(tenure?.months).toBe(3);
    expect(tenure?.labelLo).toBe('5 ປີ 3 ເດືອນ');
    expect(tenure?.labelEn).toBe('5y 3m');

    expect(calculateServiceTenure('', '2026-04-15')).toBeNull();
    expect(calculateServiceTenure('2028-01-01', '2026-04-15')).toBeNull();
  });

  it('validates photoDataUrl safely and blocks SVG/XSS or oversized payloads', () => {
    expect(isValidPhotoDataUrl('')).toBe(true);
    expect(isValidPhotoDataUrl(SAMPLE_PHOTO_JPEG)).toBe(true);
    expect(isValidPhotoDataUrl('data:image/png;base64,iVBORw0KGgo=')).toBe(true);
    expect(isValidPhotoDataUrl('data:image/webp;base64,UklGRh4AAABXRUJQ')).toBe(true);
    // Reject unsafe SVG/HTML/JS and oversized payloads
    expect(isValidPhotoDataUrl('data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=')).toBe(false);
    expect(isValidPhotoDataUrl('javascript:alert(1)')).toBe(false);
    expect(isValidPhotoDataUrl(`data:image/jpeg;base64,${'A'.repeat(100005)}`)).toBe(false);
  });

  it('validates personal profile input, identity fields for CRUD, and strictly blocks LHSE restricted keys', () => {
    const ok = validatePersonalProfileInput(
      {
        employeeCode: 'LHSE-001',
        fullNameLo: 'ທ້າວ ສົມຊາຍ ພົມມະວົງ',
        fullNameEn: 'Somchai Phommavong',
        photoDataUrl: SAMPLE_PHOTO_JPEG,
        nickname: 'ຊາຍ',
        personalEmail: 'somchai@example.com',
        phone: '+856 20 55551234',
        nationality: 'ລາວ',
        maritalStatus: 'MARRIED',
        bloodGroup: 'A+',
        emergencyContactPhone: '+856 20 99998888'
      },
      { requireIdentityFields: true }
    );
    expect(ok.valid).toBe(true);
    expect(ok.errors).toHaveLength(0);

    const missingIdentity = validatePersonalProfileInput(
      {
        employeeCode: '',
        fullNameLo: ''
      },
      { requireIdentityFields: true }
    );
    expect(missingIdentity.valid).toBe(false);
    expect(missingIdentity.errors.map((e) => e.field)).toEqual(
      expect.arrayContaining(['employeeCode', 'fullNameLo'])
    );

    const badRestricted = validatePersonalProfileInput({
      nickname: 'Test',
      ethnicity: 'Lao',
      religion: 'Buddhism'
    });
    expect(badRestricted.valid).toBe(false);
    expect(hasRestrictedPersonalKey({ 'ຊົນເຜົ່າ': 'ລາວ' })).toBe(true);
    expect(hasRestrictedPersonalKey({ 'ສາສະໜາ': 'ພຸດ' })).toBe(true);

    const badFormat = validatePersonalProfileInput({
      photoDataUrl: 'data:image/svg+xml;base64,PHN2Zz4=',
      personalEmail: 'not-an-email',
      phone: 'abc',
      shortBio: 'x'.repeat(501)
    });
    expect(badFormat.valid).toBe(false);
    expect(badFormat.errors.map((e) => e.field)).toEqual(
      expect.arrayContaining(['photoDataUrl', 'personalEmail', 'phone', 'shortBio'])
    );
  });

  it('formats residential address, marital status, and blood group bilingually', () => {
    expect(formatResidentialAddress(SAMPLE_PERSONAL_PROFILE, 'lo')).toBe(
      'ບ້ານ ໂພນທັນ, ເມືອງ ໄຊເສດຖາ, ແຂວງ ນະຄອນຫຼວງວຽງຈັນ'
    );
    expect(translateMaritalStatus('MARRIED', 'lo')).toBe('ສົມລົດແລ້ວ');
    expect(translateMaritalStatus('SINGLE', 'en')).toBe('Single');
    expect(translateBloodGroup('UNKNOWN', 'lo')).toBe('ບໍ່ຊາບ');
    expect(translateBloodGroup('O+', 'en')).toBe('O+');
  });

  it('hardens firestore.rules for employee_personal_profiles with identity fields, photo guard, and no hard delete', () => {
    const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
    const rulesText = fs.readFileSync(rulesPath, 'utf8');
    expect(rulesText).toContain('function isValidEmployeePersonalProfile(data)');
    expect(rulesText).toContain('match /employee_personal_profiles/{profileId}');
    expect(rulesText).toContain("'employeeCode', 'fullNameLo', 'fullNameEn', 'photoDataUrl'");
    expect(rulesText).toContain('^data:image/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$');
    const matchStart = rulesText.indexOf('match /employee_personal_profiles/{profileId}');
    const block = rulesText.slice(matchStart);
    expect(block).toContain('isValidEmployeePersonalProfile(incoming())');
    expect(block).toContain('allow delete: if false;');
  });

  it('builds XSS-safe official A4 portrait HTML form with photo, employee code, full name, and signature blocks', () => {
    const html = buildPersonalProfileA4Html({
      lang: 'lo',
      employeeCode: 'LHSE-001',
      fullNameLo: 'ທ້າວ ສົມຊາຍ ພົມມະວົງ',
      fullNameEn: 'Somchai <script>alert(1)</script>',
      photoDataUrl: SAMPLE_PHOTO_JPEG,
      departmentLabel: 'ພະແນກບໍລິຫານ',
      departmentCode: 'ADMIN',
      officeName: 'ສຳນັກງານໃຫຍ່ LHSE',
      positionTitle: 'ວິຊາການບຸກຄະລາກອນ',
      workEmail: 'somchai@lhse.la',
      primaryPhone: '+856 20 55551234',
      employmentStatus: 'ACTIVE',
      computedAge: 36,
      tenure: calculateServiceTenure('2021-01-10', '2026-04-15'),
      employee: SAMPLE_EMPLOYEE,
      personalProfile: SAMPLE_PERSONAL_PROFILE,
      contracts: [],
      skills: [],
      trainings: [],
      generatedDateIso: '2026-12-18'
    });

    expect(html).toContain('size: A4 portrait;');
    expect(html).toContain('Official LHSE Seal');
    expect(html).toContain('family=Phetsarath');
    expect(html).toContain('ແບບຟອມຂໍ້ມູນສ່ວນຕົວພະນັກງານ');
    expect(html).toContain('ອ້າງອີງທະບຽນພະນັກງານ');
    expect(html).toContain('LHSE-001 (emp-001)');
    expect(html).toContain('LHSE-001');
    expect(html).toContain('ທ້າວ ສົມຊາຍ ພົມມະວົງ');
    expect(html).toContain(SAMPLE_PHOTO_JPEG);
    expect(html).toContain('ຢັ້ງຢືນໂດຍພະນັກງານ');
    expect(html).toContain('ຝ່າຍບຸກຄະລາກອນ (HRM)');
    // XSS escaping check
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');

    // Rejects unsafe SVG data URL in A4 photo block
    const unsafePhotoHtml = buildPersonalProfileA4Html({
      lang: 'en',
      employeeCode: 'LHSE-002',
      fullNameLo: 'Test User',
      fullNameEn: 'Test User',
      photoDataUrl: 'data:image/svg+xml;base64,PHN2Zz4=',
      departmentLabel: 'Admin',
      departmentCode: 'ADMIN',
      officeName: 'HQ',
      positionTitle: 'Officer',
      workEmail: 'test@lhse.la',
      primaryPhone: '+856 20 11112222',
      employmentStatus: 'ACTIVE',
      computedAge: null,
      tenure: null,
      employee: null,
      personalProfile: null,
      contracts: [],
      skills: [],
      trainings: []
    });
    expect(unsafePhotoHtml).not.toContain('image/svg+xml');
    expect(unsafePhotoHtml).toContain('3×4 Photo');
    expect(unsafePhotoHtml).toContain('Employee Registry Ref');
    expect(unsafePhotoHtml).toContain('Unlinked');
  });

  it('resolves authoritative Employee Registry record via employeeId, linkedUserId, employeeCode, or id', () => {
    const secondEmployee: EmployeeRecord = {
      ...SAMPLE_EMPLOYEE,
      id: 'emp-002',
      employeeCode: 'LHSE-002',
      linkedUserId: 'uid-emp-002',
      fullNameLo: 'ນາງ ວິໄລພອນ'
    };
    const registry = [SAMPLE_EMPLOYEE, secondEmployee];

    // 1. Direct employeeId match takes highest priority
    expect(
      resolveReferencedEmployee(
        { ...SAMPLE_PERSONAL_PROFILE, employeeId: 'emp-002', linkedUserId: 'uid-emp-001' },
        registry
      )?.id
    ).toBe('emp-002');

    // 2. Fallback to linkedUserId when employeeId is empty
    expect(
      resolveReferencedEmployee(
        { ...SAMPLE_PERSONAL_PROFILE, id: 'pp-custom', employeeId: '', linkedUserId: 'uid-emp-002', employeeCode: '' },
        registry
      )?.id
    ).toBe('emp-002');

    // 3. Fallback to case-insensitive employeeCode
    expect(
      resolveReferencedEmployee(
        { ...SAMPLE_PERSONAL_PROFILE, id: 'pp-code', employeeId: '', linkedUserId: '', employeeCode: 'lhse-001' },
        registry
      )?.id
    ).toBe('emp-001');

    // 4. Fallback to doc id matching employee id
    expect(
      resolveReferencedEmployee(
        { ...SAMPLE_PERSONAL_PROFILE, id: 'emp-001', employeeId: '', linkedUserId: '', employeeCode: '' },
        registry
      )?.id
    ).toBe('emp-001');

    // 5. Returns null when no matching Employee Registry record exists
    expect(
      resolveReferencedEmployee(
        { ...SAMPLE_PERSONAL_PROFILE, id: 'orphan-1', employeeId: 'missing', linkedUserId: 'missing-uid', employeeCode: 'LHSE-999' },
        registry
      )
    ).toBeNull();
    expect(resolveReferencedEmployee(null, registry)).toBeNull();
  });

  it('builds archive-ready filesystem-safe A4 PDF and CSV filenames', () => {
    expect(buildPersonalProfilePdfFilename('LHSE-001', '2026-12-19')).toBe(
      'LHSE_Personal_Profile_LHSE-001_2026-12-19.pdf'
    );
    expect(buildPersonalProfileCsvFilename('LHSE-001', '2026-12-19')).toBe(
      'LHSE_Personal_Profile_LHSE-001_2026-12-19.csv'
    );
    expect(buildPersonalProfilePdfFilename('—', '2026-12-19')).toBe(
      'LHSE_Personal_Profile_EMPLOYEE_2026-12-19.pdf'
    );
    expect(buildPersonalProfileCsvFilename('../LHSE/002<script>', '2026-12-19')).toBe(
      'LHSE_Personal_Profile_LHSE002script_2026-12-19.csv'
    );
    expect(buildPersonalProfilePdfFilename('', 'not-a-date')).toMatch(
      /^LHSE_Personal_Profile_EMPLOYEE_\d{4}-\d{2}-\d{2}\.pdf$/
    );
  });

  it('builds CORS-safe PDF canvas A4 HTML without external Google Font links and uses rasterized logo image', () => {
    const svgMarkup = getLhseLogoSvgString({ sizePx: 60, idPrefix: 'testSeal' });
    expect(svgMarkup).not.toContain('<use');
    expect(getLhseLogoDataUri(64)).toMatch(/^data:image\/svg\+xml;charset=utf-8,/);

    const pdfCanvasHtml = buildPersonalProfileA4Html(
      {
        lang: 'lo',
        employeeCode: 'LHSE-001',
        fullNameLo: 'ທ້າວ ສົມຊາຍ ພົມມະວົງ',
        fullNameEn: 'Somchai Phommavong',
        photoDataUrl: SAMPLE_PHOTO_JPEG,
        departmentLabel: 'ພະແນກບໍລິຫານ',
        departmentCode: 'ADMIN',
        officeName: 'ສຳນັກງານໃຫຍ່ LHSE',
        positionTitle: 'ວິຊາການບຸກຄະລາກອນ',
        workEmail: 'somchai@lhse.la',
        primaryPhone: '+856 20 55551234',
        employmentStatus: 'ACTIVE',
        computedAge: 36,
        tenure: calculateServiceTenure('2021-01-10', '2026-04-15'),
        employee: SAMPLE_EMPLOYEE,
        personalProfile: SAMPLE_PERSONAL_PROFILE,
        contracts: [],
        skills: [],
        trainings: [],
        generatedDateIso: '2026-12-19'
      },
      {
        forPdfCanvas: true,
        logoImgSrc: 'data:image/png;base64,iVBORw0KGgo='
      }
    );

    expect(pdfCanvasHtml).not.toContain('fonts.googleapis.com');
    expect(pdfCanvasHtml).toContain('data:image/png;base64,iVBORw0KGgo=');
    expect(pdfCanvasHtml).toContain('Official LHSE Seal');
    expect(pdfCanvasHtml).toContain('ແບບຟອມຂໍ້ມູນສ່ວນຕົວພະນັກງານ');
  });
});
