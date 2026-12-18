import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  autoBalanceWeightedItems,
  buildDefaultQuarterlyMilestones,
  buildDefaultTargetsFromDeptMatrix,
  computeEmployeeKpiProgress,
  computeSingleTargetAttainment,
  getEmployeeKpiTargetDocId,
  getQuarterDateBounds,
  sanitizeEmployeeKpiTargetPayload,
  validateEmployeeKpiTargets
} from '../../src/utils/employeeKpiTargets';
import type { KpiMilestoneItem, QuantitativeKpiTargetItem } from '../../src/types/enterprise';

describe('Quarterly Employee Quantitative KPI Targets & Milestone Weights', () => {
  it('validates that both quantitative target weights and milestone weights sum strictly to 100%', () => {
    const targets = buildDefaultTargetsFromDeptMatrix([], 'ADM-FIN');
    const milestones = buildDefaultQuarterlyMilestones(2026, 'Q2');

    const ok = validateEmployeeKpiTargets({
      employeeId: 'emp-101',
      fiscalYear: 2026,
      quarter: 'Q2',
      targets,
      milestones,
      lang: 'en'
    });

    expect(ok.valid).toBe(true);
    expect(ok.totalTargetWeight).toBe(100);
    expect(ok.totalMilestoneWeight).toBe(100);
    expect(ok.errors).toHaveLength(0);

    const brokenTargets = targets.map((t, i) => (i === 0 ? { ...t, weightPercent: 55 } : t));
    const brokenMilestones = milestones.map((m, i) => (i === 0 ? { ...m, weightPercent: 10 } : m));

    const bad = validateEmployeeKpiTargets({
      employeeId: 'emp-101',
      fiscalYear: 2026,
      quarter: 'Q2',
      targets: brokenTargets,
      milestones: brokenMilestones,
      lang: 'lo'
    });

    expect(bad.valid).toBe(false);
    expect(bad.errors.length).toBeGreaterThanOrEqual(2);
  });

  it('auto-balances arbitrary target and milestone weights to exactly 100%', () => {
    const rawTargets: QuantitativeKpiTargetItem[] = [
      { id: 't1', titleLo: 'ເປົ້າໝາຍ 1', titleEn: 'Target 1', category: 'OPERATIONS', targetNumeric: 100, actualNumeric: 80, unit: '%', weightPercent: 33 },
      { id: 't2', titleLo: 'ເປົ້າໝາຍ 2', titleEn: 'Target 2', category: 'QUALITY', targetNumeric: 20, actualNumeric: 15, unit: 'Docs', weightPercent: 33 },
      { id: 't3', titleLo: 'ເປົ້າໝາຍ 3', titleEn: 'Target 3', category: 'COMPLIANCE', targetNumeric: 95, actualNumeric: 95, unit: '%', weightPercent: 12 }
    ];

    const prop = autoBalanceWeightedItems(rawTargets, 'PROPORTIONAL');
    expect(prop.reduce((acc, item) => acc + item.weightPercent, 0)).toBe(100);

    const equal = autoBalanceWeightedItems(rawTargets, 'EQUAL');
    expect(equal.reduce((acc, item) => acc + item.weightPercent, 0)).toBe(100);
    expect(equal.every((item) => item.weightPercent >= 33 && item.weightPercent <= 34)).toBe(true);
  });

  it('computes weighted quantitative attainment (including inverse error-rate targets) and milestone progress', () => {
    const targets: QuantitativeKpiTargetItem[] = [
      { id: 't1', titleLo: 'ວຽກງານ', titleEn: 'Output', category: 'OPERATIONS', baselineNumeric: 0, targetNumeric: 100, actualNumeric: 80, unit: 'Cases', weightPercent: 60 },
      { id: 't2', titleLo: 'ຄວາມຜິດພາດ', titleEn: 'Error Rate', category: 'QUALITY', baselineNumeric: 10, targetNumeric: 2, actualNumeric: 2, unit: '%', weightPercent: 40 }
    ];

    expect(computeSingleTargetAttainment(targets[0])).toBe(80);
    expect(computeSingleTargetAttainment(targets[1])).toBe(100);

    const milestones: KpiMilestoneItem[] = [
      { id: 'ms-1', titleLo: 'M1', titleEn: 'M1', quarterMonth: 1, dueDate: '2026-04-30', deliverableTarget: '30%', weightPercent: 30, status: 'ACHIEVED', completionPercent: 100 },
      { id: 'ms-2', titleLo: 'M2', titleEn: 'M2', quarterMonth: 2, dueDate: '2026-05-31', deliverableTarget: '65%', weightPercent: 30, status: 'IN_PROGRESS', completionPercent: 50 },
      { id: 'ms-3', titleLo: 'M3', titleEn: 'M3', quarterMonth: 3, dueDate: '2026-06-30', deliverableTarget: '100%', weightPercent: 40, status: 'PENDING', completionPercent: 0 }
    ];

    const summary = computeEmployeeKpiProgress(targets, milestones);
    // (80 * 0.6) + (100 * 0.4) = 48 + 40 = 88
    expect(summary.overallAttainmentPercent).toBe(88);
    // (100 * 0.3) + (50 * 0.3) + (0 * 0.4) = 30 + 15 = 45
    expect(summary.milestoneProgressPercent).toBe(45);
  });

  it('produces deterministic quarter bounds, canonical doc IDs, and sanitized Firestore payloads', () => {
    const q3 = getQuarterDateBounds(2026, 'Q3');
    expect(q3.startDate).toBe('2026-07-01');
    expect(q3.endDate).toBe('2026-09-30');
    expect(q3.monthEndDates).toEqual(['2026-07-31', '2026-08-31', '2026-09-30']);

    const docId = getEmployeeKpiTargetDocId('EMP_007', 2026, 'Q3');
    expect(docId).toBe('ekpi-2026-q3-emp_007');
    expect(docId.length).toBeLessThanOrEqual(64);

    const targets = buildDefaultTargetsFromDeptMatrix([], 'B-PLAN');
    const milestones = buildDefaultQuarterlyMilestones(2026, 'Q3');
    const payload = sanitizeEmployeeKpiTargetPayload({
      id: docId,
      departmentId: 'B-PLAN',
      employeeId: 'EMP_007',
      linkedUserId: 'uid-7',
      fiscalYear: 2026,
      quarter: 'Q3',
      targets,
      milestones,
      status: 'ASSIGNED',
      actorUid: 'admin-1',
      nowIso: '2026-07-01T00:00:00.000Z'
    });

    expect(payload.organizationId).toBe('LHSE');
    expect(payload.cycleLabel).toBe('2026-Q3');
    expect(payload.totalTargetWeightPercent).toBe(100);
    expect(payload.totalMilestoneWeightPercent).toBe(100);
    expect(payload.version).toBe(1);
    expect(payload.assignedBy).toBe('admin-1');
  });

  it('enforces EmployeeKpiTarget schema in firebase-blueprint.json and strict RBAC rules in firestore.rules', () => {
    const rootDir = process.cwd();
    const blueprint = JSON.parse(fs.readFileSync(path.join(rootDir, 'firebase-blueprint.json'), 'utf8'));
    const rules = fs.readFileSync(path.join(rootDir, 'firestore.rules'), 'utf8');

    expect(blueprint.entities.EmployeeKpiTarget).toBeDefined();
    expect(blueprint.firestore['/employee_kpi_targets/{targetId}']).toBeDefined();

    expect(rules).toContain('function isValidEmployeeKpiTarget(data)');
    expect(rules).toContain('match /employee_kpi_targets/{targetId}');
    expect(rules).toContain("data.departmentId != 'UNASSIGNED'");
    expect(rules).toContain('data.totalTargetWeightPercent == 100');
    expect(rules).toContain('data.totalMilestoneWeightPercent == 100');
  });
});
