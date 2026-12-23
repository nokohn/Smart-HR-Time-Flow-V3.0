import { describe, expect, it } from 'vitest';
import {
  buildKpiEvaluationProgressModel,
  findLinkedTargetPlanForEvaluation,
  resolveKpiScoreTier
} from '../../src/utils/kpiEvaluationProgress';
import type { EmployeeKpiTargetRecord } from '../../src/types/enterprise';

function makeTargetPlan(overrides: Partial<EmployeeKpiTargetRecord> = {}): EmployeeKpiTargetRecord {
  return {
    id: 'plan-1',
    organizationId: 'LHSE',
    departmentId: 'DEPT-HR',
    employeeId: 'emp-1',
    fiscalYear: 2026,
    quarter: 'Q2',
    cycleLabel: '2026-Q2',
    targets: [],
    totalTargetWeightPercent: 100,
    milestones: [
      {
        id: 'm1',
        titleLo: 'ໄລຍະ 1',
        titleEn: 'Phase 1 Kickoff',
        quarterMonth: 1,
        dueDate: '2026-04-30',
        deliverableTarget: '30%',
        weightPercent: 30,
        status: 'ACHIEVED',
        completionPercent: 100
      },
      {
        id: 'm2',
        titleLo: 'ໄລຍະ 2',
        titleEn: 'Mid-Quarter Delivery',
        quarterMonth: 2,
        dueDate: '2026-05-31',
        deliverableTarget: '65%',
        weightPercent: 35,
        status: 'IN_PROGRESS',
        completionPercent: 60
      },
      {
        id: 'm3',
        titleLo: 'ໄລຍະ 3',
        titleEn: 'Quarter Sign-off',
        quarterMonth: 3,
        dueDate: '2026-06-30',
        deliverableTarget: '100%',
        weightPercent: 35,
        status: 'PENDING',
        completionPercent: 0
      }
    ],
    totalMilestoneWeightPercent: 100,
    overallAttainmentPercent: 82.5,
    milestoneProgressPercent: 51,
    status: 'IN_PROGRESS',
    assignedBy: 'uid-hr',
    createdAt: '2026-04-01T00:00:00Z',
    createdBy: 'uid-hr',
    version: 1,
    ...overrides
  };
}

describe('kpiEvaluationProgress', () => {
  it('positions quarterly milestone markers at cumulative weight percentages', () => {
    const plan = makeTargetPlan();
    const model = buildKpiEvaluationProgressModel({
      evaluation: { weightedScore: 84.2 },
      linkedPlan: plan,
      lang: 'en'
    });

    expect(model.usesLinkedPlanMilestones).toBe(true);
    expect(model.scorePercent).toBe(84.2);
    expect(model.tier.tier).toBe('ON_TARGET');
    expect(model.achievedCount).toBe(1);
    expect(model.totalMilestones).toBe(3);
    expect(model.markers.map((m) => [m.shortLabel, m.positionPercent, m.state])).toEqual([
      ['M1', 30, 'ACHIEVED'],
      ['M2', 65, 'IN_PROGRESS'],
      ['M3', 100, 'PENDING']
    ]);
  });

  it('falls back to 60/75/90 benchmark milestone markers when no linked target plan exists', () => {
    const model = buildKpiEvaluationProgressModel({
      evaluation: { weightedScore: 78 },
      linkedPlan: null,
      lang: 'en'
    });

    expect(model.usesLinkedPlanMilestones).toBe(false);
    expect(model.achievedCount).toBe(2);
    expect(model.markers.map((m) => [m.shortLabel, m.positionPercent, m.state])).toEqual([
      ['60%', 60, 'ACHIEVED'],
      ['75%', 75, 'ACHIEVED'],
      ['90%', 90, 'PENDING']
    ]);
  });

  it('matches exact employeeId + cycleLabel target plans and falls back to latest active plan', () => {
    const q1 = makeTargetPlan({ id: 'plan-q1', cycleLabel: '2026-Q1', updatedAt: '2026-03-30T00:00:00Z' });
    const q2 = makeTargetPlan({ id: 'plan-q2', cycleLabel: '2026-Q2', updatedAt: '2026-05-15T00:00:00Z' });
    const archived = makeTargetPlan({ id: 'plan-arch', cycleLabel: '2026-Q3', status: 'ARCHIVED' });

    const exact = findLinkedTargetPlanForEvaluation(
      { employeeId: 'emp-1', cycleLabel: '2026-Q1' },
      [q1, q2, archived]
    );
    expect(exact?.id).toBe('plan-q1');

    const fallback = findLinkedTargetPlanForEvaluation(
      { employeeId: 'emp-1', cycleLabel: '2026-ANNUAL' },
      [q1, q2, archived]
    );
    expect(fallback?.id).toBe('plan-q2');
  });

  it('classifies score tiers accurately and clamps out-of-range values', () => {
    expect(resolveKpiScoreTier(95).tier).toBe('OUTSTANDING');
    expect(resolveKpiScoreTier(75).tier).toBe('ON_TARGET');
    expect(resolveKpiScoreTier(65).tier).toBe('DEVELOPING');
    expect(resolveKpiScoreTier(42).tier).toBe('BELOW_TARGET');
    expect(buildKpiEvaluationProgressModel({ evaluation: { weightedScore: 135 }, lang: 'lo' }).scorePercent).toBe(100);
    expect(buildKpiEvaluationProgressModel({ evaluation: { weightedScore: -10 }, lang: 'lo' }).scorePercent).toBe(0);
  });
});
