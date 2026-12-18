import http from 'node:http';
import type { AddressInfo } from 'node:net';
import type { DecodedIdToken } from 'firebase-admin/auth';
import ExcelJS from 'exceljs';
import { afterEach, describe, expect, it } from 'vitest';
import { createEnterpriseApp } from '../../server.ts';
import {
  invalidateUserProfileCache,
  setAuthTestHooks,
  type ProfileLookupResult,
  type TrustedUserRecord
} from '../../server/middleware/auth.ts';
import { ROLE_ACTION_MATRIX, ROLE_MODULE_MATRIX } from '../../src/types/rbac.ts';
import type { RoleTemplate } from '../../src/types/enterprise.ts';
import {
  generateExecutiveDashboardExcelBuffer,
  type ExecutiveDashboardExportPayload
} from '../../server/services/executiveExcelExport.ts';
import { translateRole, translateStatus } from '../../src/utils/laoLabels.ts';

const ALL_13_ROLES: RoleTemplate[] = [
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

function makeDecodedToken(uid: string, email: string): DecodedIdToken {
  const nowSec = Math.floor(Date.now() / 1000);
  return {
    uid,
    sub: uid,
    email,
    email_verified: true,
    aud: 'algebraic-lambda-2szp9',
    iss: 'https://securetoken.google.com/algebraic-lambda-2szp9',
    iat: nowSec - 60,
    exp: nowSec + 3600,
    auth_time: nowSec - 60,
    firebase: { identities: { email: [email] }, sign_in_provider: 'google.com' }
  };
}

function makeTrustedProfile(
  uid: string,
  roleTemplate: RoleTemplate,
  overrides: Partial<TrustedUserRecord> = {}
): TrustedUserRecord {
  const dept = overrides.departmentId ?? 'ADM-FIN';
  return {
    uid,
    roleTemplate,
    departmentId: dept,
    departmentScopes: overrides.departmentScopes ?? [dept],
    canViewSensitive: overrides.canViewSensitive ?? ROLE_ACTION_MATRIX[roleTemplate].includes('VIEW_SENSITIVE'),
    status: overrides.status ?? 'ACTIVE',
    tokenVersion: overrides.tokenVersion ?? 1
  };
}

async function startServer() {
  const app = createEnterpriseApp({ isProduction: false, disableRateLimit: true });
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve()))
  };
}

describe('V3.2 — Full 13-Role RBAC Matrix, Anti-Spoofing, Export Safety & Lao Coverage', () => {
  afterEach(() => {
    setAuthTestHooks({ verifyToken: null, resolveProfile: null });
    invalidateUserProfileCache();
  });

  it('defines module, action, and bilingual Lao/English labels for all 13 canonical LHSE roles', () => {
    expect(Object.keys(ROLE_MODULE_MATRIX)).toHaveLength(13);
    expect(Object.keys(ROLE_ACTION_MATRIX)).toHaveLength(13);

    for (const role of ALL_13_ROLES) {
      expect(ROLE_MODULE_MATRIX[role].length).toBeGreaterThan(0);
      expect(ROLE_ACTION_MATRIX[role].length).toBeGreaterThan(0);

      const labelLo = translateRole(role, 'lo');
      const labelEn = translateRole(role, 'en');
      expect(labelLo).not.toBe(role);
      expect(labelEn).not.toBe(role);
      expect(labelLo).not.toContain('_');
    }

    // Read-only AUDITOR must never have mutation permissions
    expect(ROLE_ACTION_MATRIX.AUDITOR).toEqual(['VIEW', 'EXPORT']);
    // V3.2 security & onboarding statuses translate cleanly without raw enum fallback
    for (const st of ['UNASSIGNED', 'PENDING_APPROVAL', 'CONSUMED', 'DEGRADED', 'ACCESS_DENIED', 'UNAVAILABLE']) {
      expect(translateStatus(st, 'lo')).not.toBe(st);
      expect(translateStatus(st, 'en')).not.toBe(st);
    }
  });

  it('enforces strict role permissions across all 13 roles on payroll, USB import, and security audit APIs', async () => {
    const profileMap = new Map<string, TrustedUserRecord>();
    for (const role of ALL_13_ROLES) {
      const uid = `u-${role.toLowerCase()}`;
      profileMap.set(uid, makeTrustedProfile(uid, role, { departmentId: 'ADM-FIN', departmentScopes: ['ADM-FIN'] }));
    }

    setAuthTestHooks({
      verifyToken: async (token: string) => {
        const uid = token.replace(/^tok-/, '');
        return makeDecodedToken(uid, `${uid}@lhse.la`);
      },
      resolveProfile: async (decoded: DecodedIdToken): Promise<ProfileLookupResult> => {
        const found = profileMap.get(decoded.uid);
        return found ? { status: 'FOUND', profile: found } : { status: 'CONFIRMED_NOT_FOUND' };
      }
    });

    const srv = await startServer();
    try {
      for (const role of ALL_13_ROLES) {
        const token = `tok-u-${role.toLowerCase()}`;
        const headers = {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        };

        // 1. Sensitive payroll calculation: only SUPER_ADMIN, HR_ADMIN, PAYROLL_ADMIN, FINANCE_REVIEWER allowed (AUDITOR blocked!)
        const payrollRes = await fetch(`${srv.baseUrl}/api/v1/payroll/calculate`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            departmentId: 'ADM-FIN',
            baseSalaryLak: 5_000_000,
            taxRatePercent: 5,
            socialSecurityRatePercent: 5.5
          })
        });
        const expectedPayrollAllowed = ['SUPER_ADMIN', 'HR_ADMIN', 'PAYROLL_ADMIN', 'FINANCE_REVIEWER'].includes(role);
        expect(payrollRes.status, `payroll/calculate for ${role}`).toBe(expectedPayrollAllowed ? 200 : 403);

        // 2. ZKTeco USB batch parser: only SUPER_ADMIN, HR_ADMIN, DEPARTMENT_ADMIN allowed
        const usbRes = await fetch(`${srv.baseUrl}/api/v1/attendance/usb-parse`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ rawText: '1001\t2026-12-18 08:05:00\t1\t0\t1\t0' })
        });
        const expectedUsbAllowed = ['SUPER_ADMIN', 'HR_ADMIN', 'DEPARTMENT_ADMIN'].includes(role);
        expect(usbRes.status, `attendance/usb-parse for ${role}`).toBe(expectedUsbAllowed ? 200 : 403);

        // 3. Security audit events: only roles with 'audit' module (SUPER_ADMIN, HR_ADMIN, AUDITOR)
        const auditRes = await fetch(`${srv.baseUrl}/api/v1/security/audit-events?limit=5`, {
          method: 'GET',
          headers
        });
        const expectedAuditAllowed = ROLE_MODULE_MATRIX[role].includes('audit');
        expect(auditRes.status, `security/audit-events for ${role}`).toBe(expectedAuditAllowed ? 200 : 403);
      }
    } finally {
      await srv.close();
    }
  });

  it('ignores spoofed x-lhse-* headers and rejects SUSPENDED and INVITED accounts with 401/403', async () => {
    setAuthTestHooks({
      verifyToken: async (token: string) => {
        if (token === 'tok-emp') return makeDecodedToken('emp-1', 'emp@lhse.la');
        if (token === 'tok-suspended') return makeDecodedToken('susp-1', 'susp@lhse.la');
        if (token === 'tok-invited') return makeDecodedToken('inv-1', 'inv@lhse.la');
        throw new Error('Invalid token');
      },
      resolveProfile: async (decoded: DecodedIdToken): Promise<ProfileLookupResult> => {
        if (decoded.uid === 'emp-1') {
          return { status: 'FOUND', profile: makeTrustedProfile('emp-1', 'EMPLOYEE_USER') };
        }
        if (decoded.uid === 'susp-1') {
          return { status: 'FOUND', profile: makeTrustedProfile('susp-1', 'SUPER_ADMIN', { status: 'SUSPENDED' }) };
        }
        if (decoded.uid === 'inv-1') {
          return { status: 'FOUND', profile: makeTrustedProfile('inv-1', 'HR_ADMIN', { status: 'INVITED' }) };
        }
        return { status: 'CONFIRMED_NOT_FOUND' };
      }
    });

    const srv = await startServer();
    try {
      // Unauthenticated request with spoofed SUPER_ADMIN headers -> 401
      const noToken = await fetch(`${srv.baseUrl}/api/v1/security/audit-events`, {
        headers: {
          'x-lhse-uid': 'root-admin',
          'x-lhse-role': 'SUPER_ADMIN',
          'x-lhse-department': 'ADM-FIN'
        }
      });
      expect(noToken.status).toBe(401);

      // Authenticated EMPLOYEE_USER sending spoofed SUPER_ADMIN headers -> still 403
      const spoofedEmp = await fetch(`${srv.baseUrl}/api/v1/security/audit-events`, {
        headers: {
          Authorization: 'Bearer tok-emp',
          'x-lhse-role': 'SUPER_ADMIN',
          'x-lhse-sensitive': 'true'
        }
      });
      expect(spoofedEmp.status).toBe(403);

      // Suspended SUPER_ADMIN -> 403
      const suspended = await fetch(`${srv.baseUrl}/api/v1/security/audit-events`, {
        headers: { Authorization: 'Bearer tok-suspended' }
      });
      expect(suspended.status).toBe(403);

      // Invited (unactivated) HR_ADMIN -> 403
      const invited = await fetch(`${srv.baseUrl}/api/v1/security/audit-events`, {
        headers: { Authorization: 'Bearer tok-invited' }
      });
      expect(invited.status).toBe(403);
    } finally {
      await srv.close();
    }
  });

  it('sanitizes formula-injection cells and redacts sensitive payroll data in Executive Excel exports', async () => {
    const payload: ExecutiveDashboardExportPayload = {
      lang: 'en',
      organizationName: '=CMD("calc")',
      scopeLabel: '+1+1',
      fiscalYear: 2026,
      generatedAtLabel: '18/12/2026 08:00',
      preparedBy: '@SUM(A1:A5)',
      preparedRoleLabel: '-2+3',
      summary: {
        activeEmployees: 96,
        totalEmployees: 96,
        todayAttendanceEvents: 42,
        pendingLeaves: 3,
        approvedOtHours: 0,
        totalNetPayrollLak: 480_000_000,
        payrollRecordCount: 96,
        scopedDocuments: 12,
        inReviewDocuments: 2,
        openProcurementLak: 15_000_000,
        procurementCount: 4,
        activeContracts: 8,
        totalContracts: 10,
        scopedAssets: 30,
        availableVehicles: 5,
        totalVehicles: 6,
        overallKpiScore: 86.5,
        overallKpiDelta: 2.1,
        totalKpiEvaluations: 10,
        approvedKpiEvaluations: 8,
        latestKpiCycle: '2026-Q4'
      },
      workforceByDepartment: [{ code: 'ADM-FIN', name: '=HYPERLINK("http://evil")', employees: 25 }],
      kpiScorecards: [],
      kpiTrends: { departments: [], points: [] },
      budgetTracking: {
        includePayroll: true,
        includeCommitted: true,
        totalAllocatedLak: 1_000_000_000,
        totalActualLak: 500_000_000,
        totalCommittedLak: 50_000_000,
        totalTrackedSpendLak: 550_000_000,
        netVarianceLak: 450_000_000,
        overallUtilizationPct: 55,
        rows: [
          {
            departmentCode: 'ADM-FIN',
            departmentName: 'Administration & Finance',
            allocatedBudgetLak: 1_000_000_000,
            procurementActualLak: 100_000_000,
            travelOpsAssetsActualLak: 50_000_000,
            payrollActualLak: 350_000_000,
            committedLak: 50_000_000,
            trackedSpendLak: 550_000_000,
            varianceLak: 450_000_000,
            utilizationPct: 55,
            status: 'ON_TRACK'
          }
        ]
      }
    };

    const buf = await generateExecutiveDashboardExcelBuffer(payload, { canViewSensitive: false });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ArrayBuffer);

    const summary = wb.getWorksheet('Executive Summary')!;
    expect(summary).toBeDefined();
    // Formula strings must be neutralized with leading single quote
    expect(String(summary.getRow(4).getCell(2).value)).toBe(`'=CMD("calc")`);
    expect(String(summary.getRow(4).getCell(4).value)).toBe(`'@SUM(A1:A5) (-2+3)`);
    expect(String(summary.getRow(5).getCell(2).value)).toBe(`'+1+1`);

    // Sensitive payroll total MUST be redacted when canViewSensitive is false
    const allCells: string[] = [];
    summary.eachRow((row) => {
      row.eachCell((cell) => allCells.push(String(cell.value ?? '')));
    });
    expect(allCells).not.toContain('480000000');
    expect(allCells.some((v) => v.includes('Restricted (RBAC)'))).toBe(true);
    expect(allCells.some((v) => v === `'=HYPERLINK("http://evil")`)).toBe(true);
  });
});
