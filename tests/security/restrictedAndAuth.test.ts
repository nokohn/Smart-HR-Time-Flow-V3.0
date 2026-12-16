import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  classifyExcelHeader,
  normalizeLaoHeader,
  sanitizeSpreadsheetCell
} from '../../server/security/restrictedFilter.ts';
import {
  generateSyntheticExcelFixtureBuffer,
  parseAndScrubWorkbookBuffer
} from '../../server/imports/excelParser.ts';
import {
  authorizeDepartment,
  authorizeField,
  authorizeRecord,
  type AuthenticatedContext
} from '../../server/middleware/auth.ts';
import { ROLE_MODULE_MATRIX } from '../../src/types/rbac.ts';

describe('Security, Restricted Data & RBAC Isolation Tests', () => {
  it('excludes all mandatory Lao restricted columns including Unicode/alias/ZWSP variants', () => {
    const mandatorySamples = [
      'ຊາວໜຸ່ມ',
      'ກຳມະບານ',
      'ພັກສຳຮອງ',
      'ພັກສົມບູນ',
      'ຊົນເຜົ່າ',
      'ພັກ',
      'ສະມາຊິກພັກ',
      'ສະມາຊິກພັກສົມບູນ',
      'ຊາວ\u200Bໜຸ່ມ',
      'ສາສະໜາ'
    ];
    for (const raw of mandatorySamples) {
      const classified = classifyExcelHeader(8, 'H', raw);
      expect(classified.classification).toBe('RESTRICTED');
    }
  });

  it('excludes pending HR policy columns and unknown columns fail-closed while approving HR-authorized demographic & education fields', () => {
    const dob = classifyExcelHeader(6, 'F', 'ວັນເດືອນປີເກິດ');
    expect(dob.classification).toBe('APPROVED');
    expect(dob.approvedKey).toBe('birthDate');

    const generalEdu = classifyExcelHeader(15, 'O', 'ສາຍສາມັນ');
    expect(generalEdu.classification).toBe('APPROVED');
    expect(generalEdu.approvedKey).toBe('generalEducation');

    const profEdu = classifyExcelHeader(16, 'P', 'ວິຊາສະເພາະ');
    expect(profEdu.classification).toBe('APPROVED');
    expect(profEdu.approvedKey).toBe('educationLevel');

    const civil = classifyExcelHeader(7, 'G', 'ສັງກັດລັດ');
    expect(civil.classification).toBe('RESTRICTED');
    expect(civil.restrictedPolicy).toBe('PENDING_HR_POLICY');

    const womenUnion = classifyExcelHeader(9, 'I', 'ແມ່ຍິງ');
    expect(womenUnion.classification).toBe('RESTRICTED');
    expect(womenUnion.restrictedPolicy).toBe('PENDING_HR_POLICY');

    const theory = classifyExcelHeader(17, 'Q', 'ທິດສະດີ');
    expect(theory.classification).toBe('RESTRICTED');
    expect(theory.restrictedPolicy).toBe('PENDING_HR_POLICY');

    const unknown = classifyExcelHeader(20, 'T', 'unknown_arbitrary_header');
    expect(unknown.classification).toBe('UNKNOWN');

    expect(normalizeLaoHeader('  ຊື່\u200B ແລະ ນາມສະກຸນ  ')).toBe('ຊື່ ແລະ ນາມສະກຸນ');
    expect(normalizeLaoHeader('ຄະນະອ\u0ECD\u0EB2ນວຍການ')).toBe('ຄະນະອຳນວຍການ');
  });

  it('skips Excel subtotal footer rows where No is ລວມ and Name is a numeric count', async () => {
    const ExcelJS = (await import('exceljs')).default;
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('ຄະນະອຳນວຍການ');
    ws.getRow(4).values = ['No', 'ຊື່ ແລະ ນາມສະກຸນ', 'Email', 'ຕຳແໜ່ງ', 'ພະແນກ', 'ວັນເດືອນປີເກິດ', 'ສາຍສາມັນ', 'ວິຊາສະເພາະ'];
    ws.getRow(5).values = [1, 'ທ່ານ ນ ມະນີວັນ', 'bod1@lhse-synthetic.test', 'ຜູ້ອຳນວຍການ', 'ຄະນະອ\u0ECD\u0EB2ນວຍການ', '15/08/1986', 'ມ.7', 'ປະລິນຍາໂທ'];
    ws.getRow(6).values = ['ລວມ', '1', '', '', '', '', '', ''];
    const buf = Buffer.from(await wb.xlsx.writeBuffer());
    const parsed = await parseAndScrubWorkbookBuffer(buf, 'subtotal_test.xlsx', []);
    expect(parsed.candidates).toHaveLength(1);
    expect(parsed.candidates[0].departmentId).toBe('BOD');
    expect(parsed.candidates[0].gender).toBe('FEMALE');
    expect(parsed.candidates[0].birthDate).toBe('1986-08-15');
    expect(parsed.candidates[0].ageYears).toBeGreaterThanOrEqual(39);
    expect(parsed.candidates[0].generalEducation).toBe('ມ.7');
    expect(parsed.candidates[0].educationLevel).toBe('ປະລິນຍາໂທ');
    expect(parsed.candidates[0].validationStatus).toBe('VALID');
  });

  it('neutralizes CSV/Excel formula injection payloads', () => {
    expect(sanitizeSpreadsheetCell('=CMD("calc")')).toBe('\'=CMD("calc")');
    expect(sanitizeSpreadsheetCell('+SUM(A1:A2)')).toBe('\'+SUM(A1:A2)');
    expect(sanitizeSpreadsheetCell('-1+1')).toBe('\'-1+1');
    expect(sanitizeSpreadsheetCell('@IMPORTXML')).toBe('\'@IMPORTXML');
    expect(sanitizeSpreadsheetCell('Normal Lao Text')).toBe('Normal Lao Text');
  });

  it('parses synthetic 8-sheet LHSE workbook with ZERO restricted cell leakage and preserves approved demographic/education fields', async () => {
    const buffer = await generateSyntheticExcelFixtureBuffer();
    const parsed = await parseAndScrubWorkbookBuffer(buffer, 'synthetic_lhse_test.xlsx', []);
    expect(parsed.worksheetCount).toBe(8);
    expect(parsed.reconciliationSummary.detectedDepartmentRows).toBe(9);
    expect(parsed.candidates).toHaveLength(9);
    const withEmail = parsed.candidates.filter((c) => Boolean(c.email)).length;
    const withoutEmail = parsed.candidates.filter((c) => !c.email).length;
    expect(withEmail).toBe(8);
    expect(withoutEmail).toBe(1);
    expect(parsed.candidates[0].birthDate).toBe('1990-01-01');
    expect(parsed.candidates[0].educationLevel).toBe('ປະລິນຍາຕີ');
    expect(parsed.candidates[0].generalEducation).toBe('ມ.7');

    // Ensure metadata only, zero restricted field keys or leaked secret values in output JSON
    const serialized = JSON.stringify(parsed);
    expect(serialized).not.toContain('SYNTHETIC_RESTRICTED_');
    expect(serialized).not.toContain('SYNTHETIC_WOMEN');
    expect(parsed.restrictedColumnsDetected.length).toBeGreaterThanOrEqual(6);
  });

  it('enforces Department Isolation and Field-Level Masking', () => {
    const deptAdminAdm: AuthenticatedContext = {
      uid: 'u-adm',
      email: 'adm@lhse.la',
      emailVerified: true,
      roleTemplate: 'DEPARTMENT_ADMIN',
      departmentId: 'ADM-FIN',
      departmentScopes: ['ADM-FIN'],
      canViewSensitive: false,
      status: 'ACTIVE',
      token: {} as AuthenticatedContext['token']
    };
    expect(authorizeDepartment('ADM-FIN', deptAdminAdm)).toBe(true);
    expect(authorizeDepartment('DEV', deptAdminAdm)).toBe(false);
    expect(authorizeField('SENSITIVE_SALARY', deptAdminAdm)).toBe(false);

    const regularUser: AuthenticatedContext = {
      uid: 'u-emp-1',
      email: 'emp1@lhse.la',
      emailVerified: true,
      roleTemplate: 'EMPLOYEE_USER',
      departmentId: 'DEV',
      departmentScopes: ['DEV'],
      canViewSensitive: false,
      status: 'ACTIVE',
      token: {} as AuthenticatedContext['token']
    };
    expect(authorizeRecord('u-emp-1', 'DEV', regularUser)).toBe(true);
    expect(authorizeRecord('u-emp-2', 'DEV', regularUser)).toBe(false);
    expect(ROLE_MODULE_MATRIX.EMPLOYEE_USER).not.toContain('admin');
    expect(ROLE_MODULE_MATRIX.EMPLOYEE_USER).not.toContain('imports');
    expect(ROLE_MODULE_MATRIX.EMPLOYEE_USER).not.toContain('audit');
    expect(ROLE_MODULE_MATRIX.DEPARTMENT_ADMIN).not.toContain('audit');
    expect(ROLE_MODULE_MATRIX.SUPER_ADMIN).toContain('audit');
    expect(ROLE_MODULE_MATRIX.HR_ADMIN).toContain('audit');
    expect(ROLE_MODULE_MATRIX.AUDITOR).toContain('audit');
  });

  it('verifies deployed firestore.rules contains default-deny, restricted-key guards, and zero unauthenticated reads', () => {
    const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
    expect(rules).toContain('allow read, write: if false;');
    expect(rules).toContain('hasNoRestrictedKeys');
    expect(rules).toContain('email_verified == true');
    expect(rules).not.toContain('allow read, write: if true');
    expect(rules).not.toContain('allow list: if request.auth != null;');
  });
});
