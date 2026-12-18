import { describe, expect, it } from 'vitest';
import {
  buildIndicatorBenchmarksCsvExport,
  buildKpiReportAnalytics,
  buildQuarterlyKpiPrintHtml,
  buildQuarterlyKpiTrendCsvExport
} from '../../src/utils/kpiReportAnalytics';
import type {
  EmployeeRecord,
  KpiEvaluationRecord,
  OrganizationalUnit
} from '../../src/types/enterprise';

const UNITS: OrganizationalUnit[] = [
  {
    id: 'unit-hr',
    organizationId: 'LHSE',
    departmentId: 'DEPT_HR',
    code: 'HR',
    nameLo: 'ພະແນກບຸກຄະລາກອນ',
    nameEn: 'Human Resources',
    unitType: 'DEPARTMENT',
    isProvisionalCode: false,
    approvalStatus: 'APPROVED',
    status: 'ACTIVE',
    createdAt: '2025-01-01T00:00:00Z',
    createdBy: 'system',
    version: 1
  },
  {
    id: 'unit-fin',
    organizationId: 'LHSE',
    departmentId: 'DEPT_FIN',
    code: 'FIN',
    nameLo: 'ພະແນກການເງິນ',
    nameEn: 'Finance',
    unitType: 'DEPARTMENT',
    isProvisionalCode: false,
    approvalStatus: 'APPROVED',
    status: 'ACTIVE',
    createdAt: '2025-01-01T00:00:00Z',
    createdBy: 'system',
    version: 1
  }
];

const EMPLOYEES: EmployeeRecord[] = [
  {
    id: 'emp-1',
    employeeCode: 'LHSE-001',
    organizationId: 'LHSE',
    departmentId: 'DEPT_HR',
    unitType: 'DEPARTMENT',
    fullNameLo: 'ນາງ ສົມໃຈ',
    fullNameEn: 'Somjai',
    employmentStatus: 'ACTIVE',
    accountStatus: 'ACTIVE',
    status: 'ACTIVE',
    createdAt: '2025-01-01T00:00:00Z',
    createdBy: 'system',
    version: 1
  },
  {
    id: 'emp-2',
    employeeCode: 'LHSE-002',
    organizationId: 'LHSE',
    departmentId: 'DEPT_HR',
    unitType: 'DEPARTMENT',
    fullNameLo: 'ທ້າວ ບຸນມີ',
    fullNameEn: 'Bounmy',
    employmentStatus: 'ACTIVE',
    accountStatus: 'ACTIVE',
    status: 'ACTIVE',
    createdAt: '2025-01-01T00:00:00Z',
    createdBy: 'system',
    version: 1
  },
  {
    id: 'emp-3',
    employeeCode: 'LHSE-003',
    organizationId: 'LHSE',
    departmentId: 'DEPT_FIN',
    unitType: 'DEPARTMENT',
    fullNameLo: 'ນາງ ແກ້ວ',
    fullNameEn: 'Keo',
    employmentStatus: 'ACTIVE',
    accountStatus: 'ACTIVE',
    status: 'ACTIVE',
    createdAt: '2025-01-01T00:00:00Z',
    createdBy: 'system',
    version: 1
  }
];

const KPI_RECORDS: KpiEvaluationRecord[] = [
  {
    id: 'kpi-1',
    organizationId: 'LHSE',
    departmentId: 'DEPT_HR',
    employeeId: 'emp-1',
    cycleType: 'QUARTERLY',
    cycleLabel: '2025-Q4',
    indicators: [
      { name: 'Attendance Punctuality', weightPercent: 40, targetValue: '>=95%', selfScore: 80, supervisorScore: 82 },
      { name: 'Report Delivery', weightPercent: 60, targetValue: 'On time', selfScore: 78, supervisorScore: 78 }
    ],
    weightedScore: 79.6,
    status: 'FINAL_APPROVED',
    approvedBy: 'hr-director',
    createdAt: '2025-12-20T09:00:00Z',
    createdBy: 'hr-admin',
    version: 1
  },
  {
    id: 'kpi-2',
    organizationId: 'LHSE',
    departmentId: 'DEPT_HR',
    employeeId: 'emp-1',
    cycleType: 'QUARTERLY',
    cycleLabel: '2026-Q1',
    indicators: [
      { name: 'Attendance Punctuality', weightPercent: 40, targetValue: '>=95%', selfScore: 88, supervisorScore: 90 },
      { name: 'Report Delivery', weightPercent: 60, targetValue: 'On time', selfScore: 85, supervisorScore: 86 }
    ],
    weightedScore: 87.6,
    status: 'FINAL_APPROVED',
    approvedBy: 'hr-director',
    createdAt: '2026-03-25T09:00:00Z',
    createdBy: 'hr-admin',
    version: 1
  },
  {
    id: 'kpi-3',
    organizationId: 'LHSE',
    departmentId: 'DEPT_FIN',
    employeeId: 'emp-3',
    cycleType: 'QUARTERLY',
    cycleLabel: '2026-Q1',
    indicators: [
      { name: 'Attendance Punctuality', weightPercent: 40, targetValue: '>=95%', selfScore: 72, supervisorScore: 68 },
      { name: 'Audit Accuracy', weightPercent: 60, targetValue: '0 defects', selfScore: 75, supervisorScore: 70 }
    ],
    weightedScore: 69.2,
    status: 'HR_REVIEW',
    createdAt: '2026-03-28T09:00:00Z',
    createdBy: 'fin-admin',
    version: 1
  },
  {
    id: 'kpi-draft-ignored',
    organizationId: 'LHSE',
    departmentId: 'DEPT_HR',
    employeeId: 'emp-2',
    cycleType: 'QUARTERLY',
    cycleLabel: '2026-Q1',
    indicators: [],
    weightedScore: 50,
    status: 'DRAFT',
    createdAt: '2026-03-29T09:00:00Z',
    createdBy: 'hr-admin',
    version: 1
  }
];

describe('kpiReportAnalytics', () => {
  it('computes accurate summary metrics, quarterly trends, and staff coverage while excluding drafts', () => {
    const result = buildKpiReportAnalytics({
      kpiEvaluations: KPI_RECORDS,
      employees: EMPLOYEES,
      units: UNITS,
      selectedDepartment: 'ALL',
      yearFilter: 'ALL',
      quarterFilter: 'ALL',
      statusMode: 'ALL_ACTIVE',
      lang: 'en'
    });

    // Draft is excluded -> 3 records
    expect(result.summary.totalEvaluations).toBe(3);
    expect(result.summary.finalApprovedCount).toBe(2);
    expect(result.summary.approvalRatePct).toBe(66.7);

    // Scores: [79.6, 87.6, 69.2] -> avg 78.8, median 79.6, min 69.2, max 87.6
    expect(result.summary.avgScore).toBe(78.8);
    expect(result.summary.medianScore).toBe(79.6);
    expect(result.summary.minScore).toBe(69.2);
    expect(result.summary.maxScore).toBe(87.6);

    // Tiers: 87.6 (Excellent >=85), 79.6 (On Target 75-84), 69.2 (Attention 60-74)
    expect(result.summary.excellentCount).toBe(1);
    expect(result.summary.onTargetCount).toBe(1);
    expect(result.summary.attentionCount).toBe(1);
    expect(result.summary.criticalCount).toBe(0);
    expect(result.summary.targetAttainmentPct).toBe(66.7);

    // Staff coverage: emp-1 and emp-3 evaluated out of 3 active employees -> 66.7%
    expect(result.summary.evaluatedStaffCount).toBe(2);
    expect(result.summary.activeHeadcount).toBe(3);
    expect(result.summary.coveragePct).toBe(66.7);

    // Quarters ordered chronologically: 2025 Q4 (79.6), 2026 Q1 ((87.6 + 69.2)/2 = 78.4), delta -1.2
    expect(result.quarterlyTrendAndTiers).toHaveLength(2);
    expect(result.quarterlyTrendAndTiers[0].quarterLabel).toBe('2025 Q4');
    expect(result.quarterlyTrendAndTiers[1].quarterLabel).toBe('2026 Q1');
    expect(result.summary.latestQuarterLabel).toBe('2026 Q1');
    expect(result.summary.latestQuarterAvg).toBe(78.4);
    expect(result.summary.qoqDelta).toBe(-1.2);
  });

  it('filters cleanly by FINAL_APPROVED status, year, quarter, and department', () => {
    const approved2026 = buildKpiReportAnalytics({
      kpiEvaluations: KPI_RECORDS,
      employees: EMPLOYEES,
      units: UNITS,
      selectedDepartment: 'ALL',
      yearFilter: 2026,
      quarterFilter: 'Q1',
      statusMode: 'FINAL_APPROVED',
      lang: 'lo'
    });

    expect(approved2026.summary.totalEvaluations).toBe(1);
    expect(approved2026.summary.avgScore).toBe(87.6);
    expect(approved2026.summary.approvalRatePct).toBe(100);
    expect(approved2026.ledgerRows[0].employeeCode).toBe('LHSE-001');

    const finOnly = buildKpiReportAnalytics({
      kpiEvaluations: KPI_RECORDS,
      employees: EMPLOYEES,
      units: UNITS,
      selectedDepartment: 'DEPT_FIN',
      yearFilter: 'ALL',
      quarterFilter: 'ALL',
      statusMode: 'ALL_ACTIVE',
      lang: 'en'
    });

    expect(finOnly.summary.totalEvaluations).toBe(1);
    expect(finOnly.summary.activeHeadcount).toBe(1);
    expect(finOnly.summary.coveragePct).toBe(100);
    expect(finOnly.departmentMatrix).toHaveLength(1);
    expect(finOnly.departmentMatrix[0].code).toBe('FIN');
  });

  it('aggregates indicator self vs supervisor benchmarks accurately', () => {
    const result = buildKpiReportAnalytics({
      kpiEvaluations: KPI_RECORDS,
      employees: EMPLOYEES,
      units: UNITS,
      selectedDepartment: 'ALL',
      lang: 'en'
    });

    const attendanceInd = result.indicatorBenchmarks.find(
      (i) => i.indicatorName === 'Attendance Punctuality'
    );
    expect(attendanceInd).toBeDefined();
    // 3 evaluations with Attendance Punctuality: self (80,88,72 -> avg 80), sup (82,90,68 -> avg 80)
    expect(attendanceInd?.evalCount).toBe(3);
    expect(attendanceInd?.avgSelfScore).toBe(80);
    expect(attendanceInd?.avgSupervisorScore).toBe(80);
    expect(attendanceInd?.variance).toBe(0);
    expect(attendanceInd?.attainmentGapFrom80).toBe(0);
  });

  it('builds CSV and printable HTML safely, including empty-data fallback', () => {
    const analytics = buildKpiReportAnalytics({
      kpiEvaluations: KPI_RECORDS,
      employees: EMPLOYEES,
      units: UNITS,
      lang: 'en'
    });

    const trendCsv = buildQuarterlyKpiTrendCsvExport({
      analytics,
      lang: 'en',
      yearFilter: 'ALL',
      quarterFilter: 'ALL',
      selectedDepartment: 'ALL'
    });
    expect(trendCsv.filename).toBe('lhse-kpi-quarterly-trend-all-all-years-all.csv');
    expect(trendCsv.rows).toHaveLength(2);
    expect(trendCsv.headers).toContain('2025 Q4');
    expect(trendCsv.headers).toContain('2026 Q1');

    const indCsv = buildIndicatorBenchmarksCsvExport({
      analytics,
      lang: 'en',
      yearFilter: 2026
    });
    expect(indCsv.rows.length).toBeGreaterThanOrEqual(3);

    const html = buildQuarterlyKpiPrintHtml({
      analytics,
      lang: 'lo',
      yearFilter: 'ALL',
      quarterFilter: 'ALL',
      statusMode: 'ALL_ACTIVE',
      departmentLabel: 'ທຸກພະແນກ',
      generatedBy: 'HR Director <test@lhse.la>'
    });
    expect(html).toContain('<!DOCTYPE html>');
    expect(html).toContain('&lt;test@lhse.la&gt;');
    expect(html).toContain('2026 Q1');

    const empty = buildKpiReportAnalytics({
      kpiEvaluations: [],
      employees: [],
      units: []
    });
    expect(empty.summary.totalEvaluations).toBe(0);
    expect(empty.summary.avgScore).toBeNull();
    expect(empty.summary.coveragePct).toBe(0);
  });
});
