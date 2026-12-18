import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  applyApprovedCheckinToTargetPlan,
  buildKpiCheckinProposals,
  sanitizeKpiCheckinPayload,
  validateKpiCheckinInput
} from '../../src/utils/kpiCheckins';
import type { EmployeeKpiTargetRecord } from '../../src/types/enterprise';

function makeSamplePlan(overrides: Partial<EmployeeKpiTargetRecord> = {}): EmployeeKpiTargetRecord {
  return {
    id: 'ekpi-2026-q2-emp-101',
    organizationId: 'LHSE',
    departmentId: 'ADM-FIN',
    employeeId: 'emp-101',
    linkedUserId: 'uid-emp-101',
    fiscalYear: 2026,
    quarter: 'Q2',
    cycleLabel: '2026-Q2',
    targets: [
      {
        id: 't-1',
        titleLo: 'ອອກບົດລາຍງານການເງິນ',
        titleEn: 'Monthly Financial Reports',
        category: 'OPERATIONS',
        baselineNumeric: 0,
        targetNumeric: 10,
        actualNumeric: 4,
        unit: 'Docs',
        weightPercent: 60
      },
      {
        id: 't-2',
        titleLo: 'ຄວາມຖືກຕ້ອງຂອງບັນຊີ',
        titleEn: 'Accounting Accuracy',
        category: 'QUALITY',
        baselineNumeric: 0,
        targetNumeric: 100,
        actualNumeric: 90,
        unit: '%',
        weightPercent: 40
      }
    ],
    totalTargetWeightPercent: 100,
    milestones: [
      {
        id: 'ms-m1',
        titleLo: 'ໄລຍະ 1',
        titleEn: 'Month 1',
        quarterMonth: 1,
        dueDate: '2026-04-30',
        deliverableTarget: '30%',
        weightPercent: 30,
        status: 'ACHIEVED',
        completionPercent: 100
      },
      {
        id: 'ms-m2',
        titleLo: 'ໄລຍະ 2',
        titleEn: 'Month 2',
        quarterMonth: 2,
        dueDate: '2026-05-31',
        deliverableTarget: '65%',
        weightPercent: 30,
        status: 'IN_PROGRESS',
        completionPercent: 50
      },
      {
        id: 'ms-m3',
        titleLo: 'ໄລຍະ 3',
        titleEn: 'Month 3',
        quarterMonth: 3,
        dueDate: '2026-06-30',
        deliverableTarget: '100%',
        weightPercent: 40,
        status: 'PENDING',
        completionPercent: 0
      }
    ],
    totalMilestoneWeightPercent: 100,
    overallAttainmentPercent: 60,
    milestoneProgressPercent: 45,
    status: 'IN_PROGRESS',
    assignedBy: 'uid-hr-admin',
    createdAt: '2026-04-01T00:00:00.000Z',
    createdBy: 'uid-hr-admin',
    version: 1,
    ...overrides
  };
}

describe('Employee Self-Service KPI Progress Check-Ins & Strict Approval Merge', () => {
  it('builds weighted target and milestone proposals accurately from overrides', () => {
    const plan = makeSamplePlan();
    const result = buildKpiCheckinProposals({
      plan,
      actualOverrides: { 't-1': 8, 't-2': 95 },
      milestoneCompletionOverrides: { 'ms-m1': 100, 'ms-m2': 100, 'ms-m3': 50 }
    });

    // t-1 = 8/10 (80% * 0.6 = 48), t-2 = 95/100 (95% * 0.4 = 38) -> 86
    expect(result.proposedAttainmentPercent).toBe(86);
    // ms-m1 = 100*0.3 (30), ms-m2 = 100*0.3 (30), ms-m3 = 50*0.4 (20) -> 80
    expect(result.proposedMilestoneProgressPercent).toBe(80);
    expect(result.proposedTargets[0].previousActual).toBe(4);
    expect(result.proposedTargets[0].proposedActual).toBe(8);
    expect(result.proposedMilestones[1].proposedStatus).toBe('ACHIEVED');
    expect(result.proposedMilestones[2].proposedStatus).toBe('IN_PROGRESS');
  });

  it('validates check-in inputs strictly across notes, numeric bounds, and archived plans', () => {
    const plan = makeSamplePlan();
    const proposals = buildKpiCheckinProposals({
      plan,
      actualOverrides: { 't-1': 8 },
      milestoneCompletionOverrides: { 'ms-m2': 80 }
    });

    expect(
      validateKpiCheckinInput({
        plan,
        proposedTargets: proposals.proposedTargets,
        proposedMilestones: proposals.proposedMilestones,
        employeeNotes: 'Completed monthly reconciliations and 8 financial docs (DOC-2026-11).',
        lang: 'en'
      }).valid
    ).toBe(true);

    const shortNotes = validateKpiCheckinInput({
      plan,
      proposedTargets: proposals.proposedTargets,
      proposedMilestones: proposals.proposedMilestones,
      employeeNotes: 'ok',
      lang: 'lo'
    });
    expect(shortNotes.valid).toBe(false);

    const negativeTarget = validateKpiCheckinInput({
      plan,
      proposedTargets: proposals.proposedTargets.map((t, idx) => (idx === 0 ? { ...t, proposedActual: -5 } : t)),
      proposedMilestones: proposals.proposedMilestones,
      employeeNotes: 'Progress update notes valid length',
      lang: 'en'
    });
    expect(negativeTarget.valid).toBe(false);

    const badMilestone = validateKpiCheckinInput({
      plan,
      proposedTargets: proposals.proposedTargets,
      proposedMilestones: proposals.proposedMilestones.map((m, idx) =>
        idx === 0 ? { ...m, proposedCompletionPercent: 120 } : m
      ),
      employeeNotes: 'Progress update notes valid length',
      lang: 'en'
    });
    expect(badMilestone.valid).toBe(false);

    const archivedPlan = validateKpiCheckinInput({
      plan: makeSamplePlan({ status: 'ARCHIVED' }),
      proposedTargets: proposals.proposedTargets,
      proposedMilestones: proposals.proposedMilestones,
      employeeNotes: 'Progress update notes valid length',
      lang: 'en'
    });
    expect(archivedPlan.valid).toBe(false);
  });

  it('sanitizes payloads and atomically merges approved check-ins into assigned targets (IN_PROGRESS vs COMPLETED)', () => {
    const plan = makeSamplePlan();

    // Case 1: Partial progress -> IN_PROGRESS
    const partialProposals = buildKpiCheckinProposals({
      plan,
      actualOverrides: { 't-1': 8, 't-2': 95 },
      milestoneCompletionOverrides: { 'ms-m1': 100, 'ms-m2': 100, 'ms-m3': 50 }
    });
    const partialCheckin = sanitizeKpiCheckinPayload({
      id: 'kpic-1001',
      plan,
      actorUid: 'uid-emp-101',
      proposedTargets: partialProposals.proposedTargets,
      proposedMilestones: partialProposals.proposedMilestones,
      proposedAttainmentPercent: partialProposals.proposedAttainmentPercent,
      proposedMilestoneProgressPercent: partialProposals.proposedMilestoneProgressPercent,
      employeeNotes: 'Submitted 8 docs and milestone 2 deliverable',
      nowIso: '2026-05-31T10:00:00.000Z'
    });

    expect(partialCheckin.status).toBe('SUBMITTED');
    expect(partialCheckin.organizationId).toBe('LHSE');
    expect(partialCheckin.version).toBe(1);

    const mergedPartial = applyApprovedCheckinToTargetPlan({
      plan,
      checkin: partialCheckin,
      reviewerUid: 'uid-dept-admin',
      nowIso: '2026-06-01T08:00:00.000Z'
    });
    expect(mergedPartial.status).toBe('IN_PROGRESS');
    expect(mergedPartial.overallAttainmentPercent).toBe(86);
    expect(mergedPartial.milestoneProgressPercent).toBe(80);
    expect(mergedPartial.approvedBy).toBe('uid-dept-admin');
    expect(mergedPartial.version).toBe(2);

    // Case 2: 100% attainment + all milestones ACHIEVED -> COMPLETED
    const fullProposals = buildKpiCheckinProposals({
      plan,
      actualOverrides: { 't-1': 10, 't-2': 100 },
      milestoneCompletionOverrides: { 'ms-m1': 100, 'ms-m2': 100, 'ms-m3': 100 },
      milestoneStatusOverrides: { 'ms-m1': 'ACHIEVED', 'ms-m2': 'ACHIEVED', 'ms-m3': 'ACHIEVED' }
    });
    const fullCheckin = sanitizeKpiCheckinPayload({
      id: 'kpic-1002',
      plan,
      actorUid: 'uid-emp-101',
      proposedTargets: fullProposals.proposedTargets,
      proposedMilestones: fullProposals.proposedMilestones,
      proposedAttainmentPercent: fullProposals.proposedAttainmentPercent,
      proposedMilestoneProgressPercent: fullProposals.proposedMilestoneProgressPercent,
      employeeNotes: 'All Q2 deliverables and quantitative targets finalized 100%',
      nowIso: '2026-06-30T10:00:00.000Z'
    });
    const mergedComplete = applyApprovedCheckinToTargetPlan({
      plan,
      checkin: fullCheckin,
      reviewerUid: 'uid-hr-admin',
      nowIso: '2026-07-01T08:00:00.000Z'
    });
    expect(mergedComplete.status).toBe('COMPLETED');
    expect(mergedComplete.overallAttainmentPercent).toBe(100);
    expect(mergedComplete.milestoneProgressPercent).toBe(100);
  });

  it('registers KpiProgressCheckin in firebase-blueprint.json and strict maker-checker rules in firestore.rules', () => {
    const rootDir = process.cwd();
    const blueprint = JSON.parse(fs.readFileSync(path.join(rootDir, 'firebase-blueprint.json'), 'utf8'));
    const rules = fs.readFileSync(path.join(rootDir, 'firestore.rules'), 'utf8');

    expect(blueprint.entities.KpiProgressCheckin).toBeDefined();
    expect(blueprint.firestore['/kpi_checkins/{checkinId}']).toBeDefined();

    expect(rules).toContain('function isValidKpiCheckin(data)');
    expect(rules).toContain('match /kpi_checkins/{checkinId}');
    expect(rules).toContain("incoming().status == 'SUBMITTED'");
    expect(rules).toContain('existing().createdBy != request.auth.uid');
    expect(rules).toContain("incoming().status in ['APPROVED', 'RETURNED', 'REJECTED']");
  });
});
