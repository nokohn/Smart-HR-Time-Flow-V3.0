import { describe, expect, it } from 'vitest';
import {
  buildKpiEvaluationSummaryWidgetData,
  computePerformanceDistribution,
  computeWeightBreakdown
} from '../../src/utils/kpiSummaryWidget';
import type { EmployeeRecord, KpiEvaluationRecord, KpiMetricDefinition } from '../../src/types/enterprise';

const sampleMetrics: KpiMetricDefinition[] = [
  { id: 'm1', nameLo: 'ສົ່ງມອບວຽກ', nameEn: 'Delivery', category: 'OPERATIONS', weightPercent: 30, targetValue: '95%' },
  { id: 'm2', nameLo: 'ໂຄງການຫຼັກ', nameEn: 'Core Projects', category: 'OPERATIONS', weightPercent: 15, targetValue: '100%' },
  { id: 'm3', nameLo: 'ຄຸນນະພາບ', nameEn: 'Quality', category: 'QUALITY', weightPercent: 35, targetValue: '98%' },
  { id: 'm4', nameLo: 'ລະບຽບວິໄນ', nameEn: 'Compliance', category: 'COMPLIANCE', weightPercent: 20, targetValue: '100%' }
];

const sampleEmployees: EmployeeRecord[] = [
  { id: 'e1', organizationId: 'LHSE', departmentId: 'DEPT-OP', unitType: 'DEPARTMENT', employeeCode: 'E01', fullNameLo: 'ກ', employmentStatus: 'ACTIVE', accountStatus: 'ACTIVE', status: 'ACTIVE', createdAt: '2026-01-01', createdBy: 'u1', version: 1 } as unknown as EmployeeRecord,
  { id: 'e2', organizationId: 'LHSE', departmentId: 'DEPT-OP', unitType: 'DEPARTMENT', employeeCode: 'E02', fullNameLo: 'ຂ', employmentStatus: 'ACTIVE', accountStatus: 'ACTIVE', status: 'ACTIVE', createdAt: '2026-01-01', createdBy: 'u1', version: 1 } as unknown as EmployeeRecord,
  { id: 'e3', organizationId: 'LHSE', departmentId: 'DEPT-OP', unitType: 'DEPARTMENT', employeeCode: 'E03', fullNameLo: 'ຄ', employmentStatus: 'ACTIVE', accountStatus: 'ACTIVE', status: 'ACTIVE', createdAt: '2026-01-01', createdBy: 'u1', version: 1 } as unknown as EmployeeRecord,
  { id: 'e4', organizationId: 'LHSE', departmentId: 'DEPT-OP', unitType: 'DEPARTMENT', employeeCode: 'E04', fullNameLo: 'ງ', employmentStatus: 'ACTIVE', accountStatus: 'ACTIVE', status: 'ACTIVE', createdAt: '2026-01-01', createdBy: 'u1', version: 1 } as unknown as EmployeeRecord,
  { id: 'e5', organizationId: 'LHSE', departmentId: 'DEPT-OP', unitType: 'DEPARTMENT', employeeCode: 'E05', fullNameLo: 'ຈ', employmentStatus: 'TERMINATED', accountStatus: 'DISABLED', status: 'TERMINATED', createdAt: '2026-01-01', createdBy: 'u1', version: 1 } as unknown as EmployeeRecord
];

const sampleEvals: KpiEvaluationRecord[] = [
  // e1 has two cycles averaging 90 -> EXCELLENT
  { id: 'k1', organizationId: 'LHSE', departmentId: 'DEPT-OP', employeeId: 'e1', cycleLabel: '2026-Q1', cycleType: 'QUARTERLY', weightedScore: 88, status: 'FINAL_APPROVED', indicators: [], createdAt: '2026-03-31', createdBy: 'u1', version: 1 } as KpiEvaluationRecord,
  { id: 'k2', organizationId: 'LHSE', departmentId: 'DEPT-OP', employeeId: 'e1', cycleLabel: '2026-Q2', cycleType: 'QUARTERLY', weightedScore: 92, status: 'FINAL_APPROVED', indicators: [], createdAt: '2026-06-30', createdBy: 'u1', version: 1 } as KpiEvaluationRecord,
  // e2 -> 80 -> ON_TARGET
  { id: 'k3', organizationId: 'LHSE', departmentId: 'DEPT-OP', employeeId: 'e2', cycleLabel: '2026-Q2', cycleType: 'QUARTERLY', weightedScore: 80, status: 'FINAL_APPROVED', indicators: [], createdAt: '2026-06-30', createdBy: 'u1', version: 1 } as KpiEvaluationRecord,
  // e3 -> 68 -> NEEDS_ATTENTION
  { id: 'k4', organizationId: 'LHSE', departmentId: 'DEPT-OP', employeeId: 'e3', cycleLabel: '2026-Q2', cycleType: 'QUARTERLY', weightedScore: 68, status: 'DRAFT', indicators: [], createdAt: '2026-06-30', createdBy: 'u1', version: 1 } as KpiEvaluationRecord,
  // e4 -> 52 -> CRITICAL
  { id: 'k5', organizationId: 'LHSE', departmentId: 'DEPT-OP', employeeId: 'e4', cycleLabel: '2026-Q2', cycleType: 'QUARTERLY', weightedScore: 52, status: 'DRAFT', indicators: [], createdAt: '2026-06-30', createdBy: 'u1', version: 1 } as KpiEvaluationRecord
];

describe('KPI Evaluation Summary Widget Analytics', () => {
  it('aggregates weights by category and validates 100% balance', () => {
    const breakdown = computeWeightBreakdown(sampleMetrics, 'en');
    expect(breakdown.totalWeightPercent).toBe(100);
    expect(breakdown.isBalanced).toBe(true);
    expect(breakdown.deltaFrom100).toBe(0);
    expect(breakdown.metricCount).toBe(4);
    expect(breakdown.categories).toHaveLength(3);
    expect(breakdown.categories[0].category).toBe('OPERATIONS');
    expect(breakdown.categories[0].weightPercent).toBe(45);
    expect(breakdown.categories[0].metricCount).toBe(2);
    expect(breakdown.categories[1].category).toBe('QUALITY');
    expect(breakdown.categories[1].weightPercent).toBe(35);
  });

  it('flags imbalanced weight configurations cleanly', () => {
    const imbalanced = computeWeightBreakdown(sampleMetrics.slice(0, 2), 'en');
    expect(imbalanced.totalWeightPercent).toBe(45);
    expect(imbalanced.isBalanced).toBe(false);
    expect(imbalanced.deltaFrom100).toBe(-55);
  });

  it('computes unique-employee performance band distribution percentages and coverage', () => {
    const dist = computePerformanceDistribution(sampleEvals, sampleEmployees);
    expect(dist.totalEvaluations).toBe(5);
    expect(dist.uniqueEvaluatedEmployees).toBe(4);
    expect(dist.activeEmployeeCount).toBe(4); // excludes TERMINATED e5
    expect(dist.coveragePct).toBe(100);
    expect(dist.targetAttainmentPct).toBe(50); // 2 of 4 >= 75
    expect(dist.averageScore).toBe(72.5); // (90 + 80 + 68 + 52) / 4

    expect(dist.bands.map((b) => [b.band, b.employeeCount, b.percentage])).toEqual([
      ['EXCELLENT', 1, 25],
      ['ON_TARGET', 1, 25],
      ['NEEDS_ATTENTION', 1, 25],
      ['CRITICAL', 1, 25]
    ]);
  });

  it('handles empty evaluations gracefully', () => {
    const data = buildKpiEvaluationSummaryWidgetData({
      metrics: sampleMetrics,
      evaluations: [],
      employees: sampleEmployees,
      lang: 'lo'
    });
    expect(data.distribution.uniqueEvaluatedEmployees).toBe(0);
    expect(data.distribution.averageScore).toBeNull();
    expect(data.distribution.targetAttainmentPct).toBe(0);
    expect(data.distribution.bands.every((b) => b.percentage === 0)).toBe(true);
  });
});
