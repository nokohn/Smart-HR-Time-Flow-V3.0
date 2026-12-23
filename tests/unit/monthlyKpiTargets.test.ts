import { describe, expect, it } from 'vitest';
import {
  buildDefaultMonthlyMilestones,
  formatMonthlyCycleLabel,
  getEmployeeMonthlyKpiTargetDocId,
  getEmployeeMonthlyTargetPlans,
  getMonthDateBounds,
  isMonthlyCycleLabel,
  monthToFiscalQuarter,
  parseMonthlyCycleLabel,
  sanitizeEmployeeKpiTargetPayload,
  validateEmployeeKpiTargets
} from '../../src/utils/employeeKpiTargets';
import { findLinkedTargetPlanForEvaluation } from '../../src/utils/kpiEvaluationProgress';
import type { EmployeeKpiTargetRecord, KpiEvaluationRecord } from '../../src/types/enterprise';

describe('Monthly KPI target utilities', () => {
  it('formats, validates, and parses YYYY-MM cycle labels and derives quarters accurately', () => {
    expect(formatMonthlyCycleLabel(2026, 4)).toBe('2026-04');
    expect(formatMonthlyCycleLabel(2026, 12)).toBe('2026-12');
    expect(isMonthlyCycleLabel('2026-04')).toBe(true);
    expect(isMonthlyCycleLabel('2026-12')).toBe(true);
    expect(isMonthlyCycleLabel('2026-00')).toBe(false);
    expect(isMonthlyCycleLabel('2026-13')).toBe(false);
    expect(isMonthlyCycleLabel('2026-Q2')).toBe(false);

    expect(parseMonthlyCycleLabel('2026-04')).toEqual({ fiscalYear: 2026, month: 4 });
    expect(parseMonthlyCycleLabel('2026-Q2')).toBeNull();

    expect(monthToFiscalQuarter(1)).toBe('Q1');
    expect(monthToFiscalQuarter(3)).toBe('Q1');
    expect(monthToFiscalQuarter(4)).toBe('Q2');
    expect(monthToFiscalQuarter(7)).toBe('Q3');
    expect(monthToFiscalQuarter(12)).toBe('Q4');
  });

  it('computes month date bounds including leap-year February', () => {
    expect(getMonthDateBounds(2024, 2)).toEqual({
      startDate: '2024-02-01',
      endDate: '2024-02-29',
      checkpointDates: ['2024-02-10', '2024-02-20', '2024-02-29']
    });
    expect(getMonthDateBounds(2026, 2)).toEqual({
      startDate: '2026-02-01',
      endDate: '2026-02-28',
      checkpointDates: ['2026-02-10', '2026-02-20', '2026-02-28']
    });
    expect(getMonthDateBounds(2026, 4).endDate).toBe('2026-04-30');
  });

  it('generates distinct Firestore-safe monthly doc IDs (<= 64 chars)', () => {
    const docId = getEmployeeMonthlyKpiTargetDocId('emp_001', 2026, 4);
    expect(docId).toBe('ekpi-2026-m04-emp_001');
    expect(docId).toMatch(/^[a-zA-Z0-9_-]+$/);
    expect(docId.length).toBeLessThanOrEqual(64);
  });

  it('builds 3 default monthly checkpoint milestones summing strictly to 100%', () => {
    const milestones = buildDefaultMonthlyMilestones(2026, 4);
    expect(milestones).toHaveLength(3);
    const totalWeight = milestones.reduce((acc, m) => acc + m.weightPercent, 0);
    expect(totalWeight).toBe(100);
    expect(milestones[0].dueDate).toBe('2026-04-10');
    expect(milestones[1].dueDate).toBe('2026-04-20');
    expect(milestones[2].dueDate).toBe('2026-04-30');
  });

  it('sanitizes a monthly KPI target payload conforming strictly to firestore.rules constraints', () => {
    const milestones = buildDefaultMonthlyMilestones(2026, 4);
    const targets = [
      {
        id: 't1',
        titleLo: 'ສົ່ງມອບລາຍງານການເງິນ',
        titleEn: 'Financial Report Delivery',
        category: 'OPERATIONS' as const,
        baselineNumeric: 0,
        targetNumeric: 20,
        actualNumeric: 15,
        unit: 'Docs',
        weightPercent: 60
      },
      {
        id: 't2',
        titleLo: 'ຄວາມຖືກຕ້ອງຂອງບັນຊີ',
        titleEn: 'Accounting Accuracy',
        category: 'QUALITY' as const,
        baselineNumeric: 0,
        targetNumeric: 100,
        actualNumeric: 95,
        unit: '%',
        weightPercent: 40
      }
    ];

    const validation = validateEmployeeKpiTargets({
      employeeId: 'emp-01',
      fiscalYear: 2026,
      quarter: monthToFiscalQuarter(4),
      targets,
      milestones,
      lang: 'en'
    });
    expect(validation.valid).toBe(true);

    const payload = sanitizeEmployeeKpiTargetPayload({
      id: getEmployeeMonthlyKpiTargetDocId('emp-01', 2026, 4),
      employeeId: 'emp-01',
      departmentId: 'ADM-FIN',
      fiscalYear: 2026,
      quarter: monthToFiscalQuarter(4),
      cycleLabel: formatMonthlyCycleLabel(2026, 4),
      status: 'IN_PROGRESS',
      targets,
      milestones,
      notes: 'Monthly review plan',
      actorUid: 'uid-hr-1'
    });

    expect(payload.cycleLabel).toBe('2026-04');
    expect(payload.quarter).toBe('Q2');
    expect(payload.totalTargetWeightPercent).toBe(100);
    expect(payload.totalMilestoneWeightPercent).toBe(100);
    expect(payload.overallAttainmentPercent).toBeCloseTo(83, 1);
  });

  it('filters and sorts employee monthly plans descending and links monthly evaluations accurately', () => {
    const base: Omit<EmployeeKpiTargetRecord, 'id' | 'cycleLabel' | 'status'> = {
      organizationId: 'LHSE',
      employeeId: 'emp-01',
      departmentId: 'ADM-FIN',
      fiscalYear: 2026,
      quarter: 'Q2',
      targets: [],
      totalTargetWeightPercent: 100,
      milestones: [],
      totalMilestoneWeightPercent: 100,
      overallAttainmentPercent: 80,
      milestoneProgressPercent: 60,
      assignedBy: 'uid-1',
      createdBy: 'uid-1',
      version: 1,
      createdAt: '2026-04-01T00:00:00Z',
      updatedAt: '2026-04-01T00:00:00Z'
    };

    const plans: EmployeeKpiTargetRecord[] = [
      { ...base, id: 'p-q2', cycleLabel: '2026-Q2', status: 'ASSIGNED' },
      { ...base, id: 'p-m03', cycleLabel: '2026-03', status: 'COMPLETED' },
      { ...base, id: 'p-m05', cycleLabel: '2026-05', status: 'IN_PROGRESS' },
      { ...base, id: 'p-m04', cycleLabel: '2026-04', status: 'ARCHIVED' },
      { ...base, employeeId: 'emp-02', id: 'p-other', cycleLabel: '2026-05', status: 'ASSIGNED' }
    ];

    const monthlyForEmp1 = getEmployeeMonthlyTargetPlans('emp-01', plans);
    expect(monthlyForEmp1.map((p) => p.cycleLabel)).toEqual(['2026-05', '2026-03']);

    const evalRec: KpiEvaluationRecord = {
      id: 'eval-1',
      organizationId: 'LHSE',
      employeeId: 'emp-01',
      departmentId: 'ADM-FIN',
      cycleType: 'MONTHLY',
      cycleLabel: '2026-05',
      indicators: [],
      weightedScore: 84,
      status: 'SUPERVISOR_REVIEW',
      createdBy: 'uid-1',
      version: 1,
      createdAt: '2026-05-20T00:00:00Z',
      updatedAt: '2026-05-20T00:00:00Z'
    };

    const linked = findLinkedTargetPlanForEvaluation(evalRec, plans);
    expect(linked?.id).toBe('p-m05');
  });
});
