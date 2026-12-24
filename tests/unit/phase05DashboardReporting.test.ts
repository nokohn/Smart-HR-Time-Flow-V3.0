import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { sanitizeCsvCell } from '../../src/services/firestoreService.ts';
import { sanitizeExcelText } from '../../server/services/executiveExcelExport.ts';
import { escapeHtml } from '../../src/utils/departmentSummaryReport.ts';
import { buildExecutiveSummaryCsvExport } from '../../src/utils/executiveCsvExport.ts';
import type { ExecutiveExportDataset } from '../../src/features/dashboard/ExecutiveExportGenerator.tsx';
import type { UserProfile } from '../../src/types/enterprise.ts';

function flattenKeys(obj: Record<string, unknown>, prefix = ''): string[] {
  return Object.entries(obj).flatMap(([k, v]) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? flattenKeys(v as Record<string, unknown>, prefix ? `${prefix}.${k}` : k)
      : [prefix ? `${prefix}.${k}` : k]
  );
}

const sampleDataset: ExecutiveExportDataset = {
  organizationName: 'ລັດວິສາຫະກິດຖືຮຸ້ນລາວ (LHSE)',
  scopeLabel: 'ADM-FIN',
  fiscalYear: 2026,
  summary: {
    activeEmployees: 18,
    totalEmployees: 20,
    todayAttendanceEvents: 15,
    todayIso: '2026-12-24',
    pendingLeaves: 2,
    totalNetPayrollLak: 185000000,
    payrollRecordCount: 18,
    scopedDocuments: 12,
    inReviewDocuments: 3,
    openProcurementLak: 24000000,
    procurementCount: 4,
    activeContracts: 5,
    totalContracts: 6,
    scopedAssets: 45,
    availableVehicles: 3,
    totalVehicles: 4
  },
  workforceByDepartment: [{ code: 'ADM-FIN', name: 'ພະແນກບໍລິຫານບັນຊີການເງິນ', employees: 18 }],
  genderBreakdown: [
    { name: 'ຊາຍ', value: 10 },
    { name: 'ຍິງ', value: 8 }
  ],
  kpiScorecards: {
    scorecards: [],
    summary: {
      overallScore: 84.5,
      fillPercent: 84.5,
      status: 'ON_TARGET',
      delta: 3.5,
      totalEvaluations: 10,
      approvedCount: 8,
      approvedRatePct: 80,
      latestCycleLabel: '2026 Q4',
      excellentCount: 0,
      onTargetCount: 1,
      attentionCount: 0
    }
  },
  kpiTrends: {
    points: [],
    departmentSeries: [],
    availableYears: [2026],
    summary: {
      totalEvaluations: 10,
      finalApprovedCount: 8,
      quarterCount: 1,
      latestQuarterLabel: '2026 Q4',
      latestOrgAvg: 84.5,
      orgQuarterDelta: 3.5,
      topDepartmentCode: 'ADM-FIN',
      topDepartmentScore: 84.5
    }
  },
  budgetTracking: {
    availableYears: [2026],
    rows: [],
    summary: {
      totalAllocatedLak: 500000000,
      totalActualLak: 210000000,
      totalCommittedLak: 35000000,
      totalTrackedSpendLak: 245000000,
      netVarianceLak: 255000000,
      overallUtilizationPct: 49.0,
      overBudgetCount: 0,
      configuredDeptCount: 1
    }
  },
  includePayrollInBudget: true,
  includeCommittedInBudget: true
};

function makeProfile(canViewSensitive: boolean): UserProfile {
  return {
    uid: 'u-1',
    organizationId: 'LHSE',
    departmentId: 'DEPT-ADM',
    category: 'ADMIN',
    roleTemplate: canViewSensitive ? 'HR_ADMIN' : 'DEPARTMENT_ADMIN',
    displayName: 'Test Manager',
    email: 'manager@lhse.la',
    departmentScopes: ['DEPT-ADM'],
    allowedModules: ['dashboard', 'reports'],
    canViewSensitive,
    status: 'ACTIVE',
    tokenVersion: 1,
    mfaEnforced: false,
    createdAt: '2026-01-01T00:00:00Z',
    version: 1
  };
}

describe('V3.3 Phase 05 — Enterprise Dashboard, Reporting & Localization Hardening', () => {
  it('neutralizes CSV and Excel formula injection including leading whitespace, NBSP, newline, and pipe payloads', () => {
    const payloads = [
      '=SUM(A1:A5)',
      '+cmd|\'/C calc\'!A0',
      '-2+3+cmd|\'/C calc\'!A0',
      '@SUM(1+1)',
      '|calc',
      ' =HYPERLINK("https://evil.example","click")',
      '\u00A0+1+1',
      '  @SUM(A1)',
      '\n=1+1',
      '\t=1+1',
      '\r=1+1'
    ];

    for (const p of payloads) {
      const csvCell = sanitizeCsvCell(p);
      expect(csvCell.startsWith(`"'`), `CSV cell failed for payload: ${JSON.stringify(p)}`).toBe(true);

      const excelCell = sanitizeExcelText(p);
      expect(excelCell.startsWith(`'`), `Excel cell failed for payload: ${JSON.stringify(p)}`).toBe(true);
    }

    expect(sanitizeCsvCell('ລັດວິສາຫະກິດຖືຮຸ້ນລາວ (LHSE)')).toBe('"ລັດວິສາຫະກິດຖືຮຸ້ນລາວ (LHSE)"');
    expect(sanitizeExcelText('ADM-FIN')).toBe('ADM-FIN');
  });

  it('redacts sensitive payroll totals in executive CSV exports when canViewSensitive is false', () => {
    const restricted = buildExecutiveSummaryCsvExport({
      dataset: sampleDataset,
      profile: makeProfile(false),
      lang: 'lo',
      exportedAtIso: '2026-12-24T08:00:00Z'
    });
    const serializedRestricted = JSON.stringify(restricted.rows);
    expect(serializedRestricted).not.toContain('185,000,000');
    expect(serializedRestricted).toContain('ຖືກປິດບັງ');
    expect(serializedRestricted).toContain('ບໍ່ມີ OT');

    const authorized = buildExecutiveSummaryCsvExport({
      dataset: sampleDataset,
      profile: makeProfile(true),
      lang: 'en',
      exportedAtIso: '2026-12-24T08:00:00Z'
    });
    const serializedAuth = JSON.stringify(authorized.rows);
    expect(serializedAuth).toContain('185,000,000');
    expect(serializedAuth).toContain('LHSE No-Overtime Policy');
  });

  it('escapes HTML special characters in official PDF report builders to prevent XSS', () => {
    const unsafe = `<script>alert("xss")</script> & 'quoted'`;
    const escaped = escapeHtml(unsafe);
    expect(escaped).not.toContain('<script>');
    expect(escaped).toContain('&lt;script&gt;');
    expect(escaped).toContain('&amp;');
    expect(escaped).toContain('&quot;');
  });

  it('maintains 100% Lao/English i18n key parity and Phetsarath typography configuration', () => {
    const lo = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'src/locales/lo.json'), 'utf8'));
    const en = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'src/locales/en.json'), 'utf8'));
    const loKeys = flattenKeys(lo).sort();
    const enKeys = flattenKeys(en).sort();

    expect(loKeys).toEqual(enKeys);
    expect(loKeys.length).toBeGreaterThanOrEqual(100);

    const indexHtml = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8');
    const indexCss = fs.readFileSync(path.resolve(process.cwd(), 'src/index.css'), 'utf8');
    expect(indexHtml).toContain('family=Phetsarath');
    expect(indexCss).toContain("'Phetsarath OT'");
    expect(indexCss).toContain('@custom-variant dark');
  });

  it('enforces department scoping for vehicles and RBAC EXPORT checks in ExecutiveDashboard and ReportsModule', () => {
    const dashSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/features/dashboard/ExecutiveDashboard.tsx'),
      'utf8'
    );
    const exportGenSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/features/dashboard/ExecutiveExportGenerator.tsx'),
      'utf8'
    );
    const reportsSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/features/reports/ReportsModule.tsx'),
      'utf8'
    );

    expect(dashSrc).toContain('const scopedVehicles = filterByDept(vehicles);');
    expect(reportsSrc).toContain('const scopedVehicles = scope(vehicles);');
    expect(reportsSrc).toContain("ROLE_ACTION_MATRIX[profile.roleTemplate]?.includes('EXPORT')");
    expect(exportGenSrc).toContain("ROLE_ACTION_MATRIX[profile.roleTemplate]?.includes('EXPORT')");
  });
});
