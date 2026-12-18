import { doc, runTransaction } from 'firebase/firestore';
import { db } from '../firebase';
import { apiFetch, createNotification } from '../services/firestoreService';
import { computeEmployeeKpiProgress, MAX_KPI_MILESTONES, MAX_KPI_TARGET_ITEMS } from './employeeKpiTargets';
import { buildWorkflowTransitionPayload } from './leaveTransaction';
import type {
  EmployeeKpiTargetRecord,
  KpiCheckinMilestoneProposal,
  KpiCheckinStatus,
  KpiCheckinTargetProposal,
  KpiMilestoneItem,
  KpiMilestoneStatus,
  KpiProgressCheckinRecord,
  LanguageCode,
  QuantitativeKpiTargetItem,
  UserProfile
} from '../types/enterprise';

export class KpiCheckinTransactionError extends Error {
  public readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'KpiCheckinTransactionError';
    this.code = code;
  }
}

const TERMINAL_CHECKIN_STATUSES = new Set<KpiCheckinStatus>(['APPROVED', 'REJECTED', 'CANCELLED']);

export function buildKpiCheckinProposals(params: {
  plan: EmployeeKpiTargetRecord;
  actualOverrides: Record<string, number>;
  milestoneCompletionOverrides: Record<string, number>;
  milestoneStatusOverrides?: Record<string, KpiMilestoneStatus>;
}): {
  proposedTargets: KpiCheckinTargetProposal[];
  proposedMilestones: KpiCheckinMilestoneProposal[];
  proposedAttainmentPercent: number;
  proposedMilestoneProgressPercent: number;
} {
  const { plan, actualOverrides, milestoneCompletionOverrides, milestoneStatusOverrides = {} } = params;

  const updatedTargets: QuantitativeKpiTargetItem[] = plan.targets.slice(0, MAX_KPI_TARGET_ITEMS).map((t) => {
    const rawProposed = actualOverrides[t.id];
    const proposedActual =
      rawProposed !== undefined && Number.isFinite(Number(rawProposed))
        ? Math.max(0, Math.round(Number(rawProposed) * 100) / 100)
        : Number(t.actualNumeric ?? 0);
    return {
      ...t,
      actualNumeric: proposedActual
    };
  });

  const proposedTargets: KpiCheckinTargetProposal[] = plan.targets.slice(0, MAX_KPI_TARGET_ITEMS).map((t, idx) => ({
    targetId: t.id,
    titleLo: t.titleLo,
    titleEn: t.titleEn,
    unit: t.unit,
    weightPercent: t.weightPercent,
    targetNumeric: t.targetNumeric,
    previousActual: Number(t.actualNumeric ?? 0),
    proposedActual: Number(updatedTargets[idx].actualNumeric ?? 0)
  }));

  const updatedMilestones: KpiMilestoneItem[] = plan.milestones.slice(0, MAX_KPI_MILESTONES).map((ms) => {
    const rawPct = milestoneCompletionOverrides[ms.id];
    const completionPct =
      rawPct !== undefined && Number.isFinite(Number(rawPct))
        ? Math.max(0, Math.min(100, Math.round(Number(rawPct) * 100) / 100))
        : Number(ms.completionPercent ?? 0);
    const nextStatus: KpiMilestoneStatus =
      milestoneStatusOverrides[ms.id] ||
      (completionPct >= 100 ? 'ACHIEVED' : completionPct > 0 ? 'IN_PROGRESS' : 'PENDING');
    return {
      ...ms,
      completionPercent: nextStatus === 'ACHIEVED' ? 100 : completionPct,
      status: nextStatus
    };
  });

  const proposedMilestones: KpiCheckinMilestoneProposal[] = plan.milestones.slice(0, MAX_KPI_MILESTONES).map((ms, idx) => ({
    milestoneId: ms.id,
    titleLo: ms.titleLo,
    titleEn: ms.titleEn,
    quarterMonth: ms.quarterMonth,
    weightPercent: ms.weightPercent,
    previousCompletionPercent: Number(ms.completionPercent ?? 0),
    proposedCompletionPercent: Number(updatedMilestones[idx].completionPercent ?? 0),
    proposedStatus: updatedMilestones[idx].status
  }));

  const progress = computeEmployeeKpiProgress(updatedTargets, updatedMilestones);

  return {
    proposedTargets,
    proposedMilestones,
    proposedAttainmentPercent: progress.overallAttainmentPercent,
    proposedMilestoneProgressPercent: progress.milestoneProgressPercent
  };
}

export function validateKpiCheckinInput(params: {
  plan?: EmployeeKpiTargetRecord | null;
  proposedTargets: KpiCheckinTargetProposal[];
  proposedMilestones: KpiCheckinMilestoneProposal[];
  employeeNotes: string;
  lang?: LanguageCode;
}): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  const isLo = params.lang === 'lo';

  if (!params.plan) {
    errors.push(isLo ? 'ກະລຸນາເລືອກແຜນເປົ້າໝາຍ KPI ປະຈຳໄຕມາດ' : 'Please select a quarterly KPI target plan');
  } else if (params.plan.status === 'ARCHIVED') {
    errors.push(isLo ? 'ແຜນ KPI ນີ້ຖືກເກັບຮັກສາແລ້ວ' : 'Archived KPI target plans cannot receive check-ins');
  }

  if (!Array.isArray(params.proposedTargets) || params.proposedTargets.length === 0) {
    errors.push(isLo ? 'ຕ້ອງມີຢ່າງໜ້ອຍ 1 ຕົວຊີ້ວັດເພື່ອລາຍງານຄວາມຄືບໜ້າ' : 'At least one KPI target update is required');
  } else {
    params.proposedTargets.forEach((t, idx) => {
      if (!Number.isFinite(Number(t.proposedActual)) || Number(t.proposedActual) < 0) {
        errors.push(
          isLo
            ? `ຄ່າຜົນສຳເລັດຕົວຈິງຂອງ "${t.titleLo || `#${idx + 1}`}" ຕ້ອງ >= 0`
            : `Proposed actual for "${t.titleEn || `#${idx + 1}`}" must be >= 0`
        );
      }
    });
  }

  if (!Array.isArray(params.proposedMilestones) || params.proposedMilestones.length === 0) {
    errors.push(isLo ? 'ຕ້ອງມີຢ່າງໜ້ອຍ 1 Milestone' : 'At least one milestone update is required');
  } else {
    params.proposedMilestones.forEach((ms, idx) => {
      const pct = Number(ms.proposedCompletionPercent);
      if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
        errors.push(
          isLo
            ? `ຄວາມຄືບໜ້າ Milestone #${idx + 1} ຕ້ອງຢູ່ລະຫວ່າງ 0% ຫາ 100%`
            : `Milestone #${idx + 1} completion must be between 0% and 100%`
        );
      }
    });
  }

  const trimmedNotes = (params.employeeNotes || '').trim();
  if (trimmedNotes.length < 3) {
    errors.push(
      isLo
        ? 'ກະລຸນາລະບຸລາຍລະອຽດຜົນສຳເລັດ ຫຼື ຫຼັກຖານອ້າງອີງ (ຢ່າງໜ້ອຍ 3 ຕົວອັກສອນ)'
        : 'Please describe your progress or supporting evidence (at least 3 characters)'
    );
  } else if (trimmedNotes.length > 500) {
    errors.push(
      isLo
        ? 'ບົດສະຫຼຸບຄວາມຄືບໜ້າຕ້ອງບໍ່ເກີນ 500 ຕົວອັກສອນ'
        : 'Progress notes cannot exceed 500 characters'
    );
  }

  return {
    valid: errors.length === 0,
    errors
  };
}

export function sanitizeKpiCheckinPayload(params: {
  id: string;
  plan: EmployeeKpiTargetRecord;
  actorUid: string;
  proposedTargets: KpiCheckinTargetProposal[];
  proposedMilestones: KpiCheckinMilestoneProposal[];
  proposedAttainmentPercent: number;
  proposedMilestoneProgressPercent: number;
  employeeNotes: string;
  existing?: KpiProgressCheckinRecord;
  nowIso?: string;
}): KpiProgressCheckinRecord {
  const now = params.nowIso || new Date().toISOString();

  const cleanTargets: KpiCheckinTargetProposal[] = params.proposedTargets.slice(0, MAX_KPI_TARGET_ITEMS).map((t) => ({
    targetId: String(t.targetId).slice(0, 48),
    titleLo: String(t.titleLo || t.titleEn || 'Target').trim().slice(0, 140),
    titleEn: String(t.titleEn || t.titleLo || 'Target').trim().slice(0, 140),
    unit: String(t.unit || '%').trim().slice(0, 24),
    weightPercent: Math.round((Number(t.weightPercent) || 0) * 100) / 100,
    targetNumeric: Math.round((Number(t.targetNumeric) || 0) * 100) / 100,
    previousActual: Math.round((Number(t.previousActual) || 0) * 100) / 100,
    proposedActual: Math.max(0, Math.round((Number(t.proposedActual) || 0) * 100) / 100)
  }));

  const cleanMilestones: KpiCheckinMilestoneProposal[] = params.proposedMilestones
    .slice(0, MAX_KPI_MILESTONES)
    .map((ms) => ({
      milestoneId: String(ms.milestoneId).slice(0, 48),
      titleLo: String(ms.titleLo || ms.titleEn || 'Milestone').trim().slice(0, 160),
      titleEn: String(ms.titleEn || ms.titleLo || 'Milestone').trim().slice(0, 160),
      quarterMonth: ms.quarterMonth === 1 || ms.quarterMonth === 2 || ms.quarterMonth === 3 ? ms.quarterMonth : 1,
      weightPercent: Math.round((Number(ms.weightPercent) || 0) * 100) / 100,
      previousCompletionPercent: Math.max(0, Math.min(100, Math.round((Number(ms.previousCompletionPercent) || 0) * 100) / 100)),
      proposedCompletionPercent: Math.max(0, Math.min(100, Math.round((Number(ms.proposedCompletionPercent) || 0) * 100) / 100)),
      proposedStatus: ms.proposedStatus || 'IN_PROGRESS'
    }));

  const payload: KpiProgressCheckinRecord = {
    id: params.id.slice(0, 64),
    organizationId: 'LHSE',
    departmentId: params.plan.departmentId,
    employeeId: params.plan.employeeId,
    linkedUserId: params.plan.linkedUserId || params.actorUid,
    targetPlanId: params.plan.id,
    fiscalYear: params.plan.fiscalYear,
    quarter: params.plan.quarter,
    cycleLabel: params.plan.cycleLabel,
    proposedTargets: cleanTargets,
    proposedMilestones: cleanMilestones,
    proposedAttainmentPercent: Math.max(0, Math.min(200, Math.round(params.proposedAttainmentPercent * 100) / 100)),
    proposedMilestoneProgressPercent: Math.max(0, Math.min(100, Math.round(params.proposedMilestoneProgressPercent * 100) / 100)),
    employeeNotes: params.employeeNotes.trim().slice(0, 500),
    status: 'SUBMITTED',
    createdAt: params.existing?.createdAt || now,
    createdBy: params.existing?.createdBy || params.actorUid,
    version: params.existing ? (params.existing.version || 1) + 1 : 1
  };

  if (params.existing) {
    payload.updatedAt = now;
  }

  return payload;
}

export function applyApprovedCheckinToTargetPlan(params: {
  plan: EmployeeKpiTargetRecord;
  checkin: KpiProgressCheckinRecord;
  reviewerUid: string;
  nowIso: string;
}): Pick<
  EmployeeKpiTargetRecord,
  | 'targets'
  | 'milestones'
  | 'overallAttainmentPercent'
  | 'milestoneProgressPercent'
  | 'status'
  | 'approvedBy'
  | 'updatedAt'
  | 'updatedBy'
  | 'version'
> {
  const { plan, checkin, reviewerUid, nowIso } = params;

  const targetProposalMap = new Map(checkin.proposedTargets.map((t) => [t.targetId, t]));
  const milestoneProposalMap = new Map(checkin.proposedMilestones.map((m) => [m.milestoneId, m]));

  const nextTargets: QuantitativeKpiTargetItem[] = plan.targets.map((t) => {
    const p = targetProposalMap.get(t.id);
    if (!p) return { ...t };
    return {
      ...t,
      actualNumeric: Math.max(0, Math.round((Number(p.proposedActual) || 0) * 100) / 100)
    };
  });

  const nextMilestones: KpiMilestoneItem[] = plan.milestones.map((ms) => {
    const p = milestoneProposalMap.get(ms.id);
    if (!p) return { ...ms };
    const nextPct = Math.max(0, Math.min(100, Math.round((Number(p.proposedCompletionPercent) || 0) * 100) / 100));
    return {
      ...ms,
      completionPercent: p.proposedStatus === 'ACHIEVED' ? 100 : nextPct,
      status: p.proposedStatus
    };
  });

  const progress = computeEmployeeKpiProgress(nextTargets, nextMilestones);
  const allMilestonesAchieved = nextMilestones.every((ms) => ms.status === 'ACHIEVED');
  const nextPlanStatus: EmployeeKpiTargetRecord['status'] =
    allMilestonesAchieved && progress.overallAttainmentPercent >= 100 ? 'COMPLETED' : 'IN_PROGRESS';

  return {
    targets: nextTargets,
    milestones: nextMilestones,
    overallAttainmentPercent: progress.overallAttainmentPercent,
    milestoneProgressPercent: progress.milestoneProgressPercent,
    status: nextPlanStatus,
    approvedBy: reviewerUid,
    updatedAt: nowIso,
    updatedBy: reviewerUid,
    version: (plan.version || 1) + 1
  };
}

export async function approveOrRejectKpiCheckinAtomic(params: {
  profile: UserProfile;
  checkin: KpiProgressCheckinRecord;
  decision: 'APPROVED' | 'REJECTED' | 'RETURNED';
  reviewerNotes?: string;
}): Promise<{ nextStatus: KpiCheckinStatus }> {
  const { profile, checkin, decision, reviewerNotes } = params;

  if (checkin.createdBy === profile.uid) {
    throw new KpiCheckinTransactionError(
      'SELF_APPROVAL_PROHIBITED',
      'Maker-checker violation: employee cannot approve or review own KPI progress check-in'
    );
  }

  const expectedVersion = checkin.version || 1;
  const idempotencyKey = `kpic-${checkin.id}-v${expectedVersion}-${decision}`;

  const payload = buildWorkflowTransitionPayload({
    moduleKey: 'KPI',
    recordId: checkin.id,
    departmentId: checkin.departmentId,
    currentStatus: checkin.status,
    creatorUid: checkin.createdBy,
    decision,
    expectedVersion,
    idempotencyKey,
    reason: reviewerNotes
  });

  const validation = await apiFetch<{
    allowed: boolean;
    nextStatus?: string;
    error?: string;
    code?: string;
    serverTimestampUtc?: string;
  }>('/api/v1/workflows/transition', profile, {
    method: 'POST',
    headers: { 'Idempotency-Key': idempotencyKey },
    body: JSON.stringify(payload)
  });

  if (!validation.allowed) {
    throw new KpiCheckinTransactionError(
      validation.code || 'WORKFLOW_DENIED',
      validation.error || 'Workflow transition denied'
    );
  }

  const nextStatus = (validation.nextStatus || decision) as KpiCheckinStatus;
  const nowIso = validation.serverTimestampUtc || new Date().toISOString();
  const cleanReviewerNotes = (reviewerNotes || '').trim().slice(0, 500);

  await runTransaction(db, async (tx) => {
    const checkinRef = doc(db, 'kpi_checkins', checkin.id);
    const checkinSnap = await tx.get(checkinRef);
    if (!checkinSnap.exists()) {
      throw new KpiCheckinTransactionError('KPI_CHECKIN_NOT_FOUND', 'KPI progress check-in record no longer exists');
    }

    const freshCheckin = checkinSnap.data() as KpiProgressCheckinRecord;
    if (TERMINAL_CHECKIN_STATUSES.has(freshCheckin.status)) {
      throw new KpiCheckinTransactionError(
        'KPI_CHECKIN_ALREADY_FINALIZED',
        `KPI progress check-in is already finalized (${freshCheckin.status})`
      );
    }
    if (freshCheckin.createdBy === profile.uid) {
      throw new KpiCheckinTransactionError(
        'SELF_APPROVAL_PROHIBITED',
        'Maker-checker violation: employee cannot approve own KPI progress check-in'
      );
    }
    if ((freshCheckin.version || 1) !== expectedVersion) {
      throw new KpiCheckinTransactionError(
        'VERSION_CONFLICT',
        'KPI progress check-in was modified concurrently; please refresh and retry'
      );
    }

    let planRef = null;
    let freshPlan: EmployeeKpiTargetRecord | null = null;
    if (nextStatus === 'APPROVED') {
      planRef = doc(db, 'employee_kpi_targets', freshCheckin.targetPlanId);
      const planSnap = await tx.get(planRef);
      if (!planSnap.exists()) {
        throw new KpiCheckinTransactionError(
          'KPI_TARGET_PLAN_NOT_FOUND',
          'Assigned quarterly KPI target plan no longer exists'
        );
      }
      freshPlan = planSnap.data() as EmployeeKpiTargetRecord;
      if (freshPlan.status === 'ARCHIVED') {
        throw new KpiCheckinTransactionError(
          'KPI_TARGET_PLAN_ARCHIVED',
          'Assigned quarterly KPI target plan has been archived'
        );
      }
    }

    if (nextStatus === 'APPROVED' && planRef && freshPlan) {
      const updatedPlanFields = applyApprovedCheckinToTargetPlan({
        plan: freshPlan,
        checkin: freshCheckin,
        reviewerUid: profile.uid,
        nowIso
      });
      tx.update(planRef, updatedPlanFields);
    }

    const nextVersion = (freshCheckin.version || 1) + 1;
    const checkinUpdate: Record<string, unknown> = {
      status: nextStatus,
      reviewedBy: profile.uid,
      reviewedAt: nowIso,
      updatedAt: nowIso,
      version: nextVersion
    };
    if (cleanReviewerNotes) {
      checkinUpdate.reviewerNotes = cleanReviewerNotes;
    }

    tx.update(checkinRef, checkinUpdate);

    // Atomic audit log write inside the same transaction
    const auditId = `aud-kpic-${checkin.id}-v${nextVersion}-${Date.now()}`
      .replace(/[^a-zA-Z0-9_\-]/g, '_')
      .slice(0, 120);
    const auditRef = doc(db, 'audit_logs', auditId);
    tx.set(auditRef, {
      id: auditId,
      organizationId: 'LHSE',
      departmentId: freshCheckin.departmentId,
      actorUid: profile.uid,
      actorEmail: profile.email,
      actorRole: profile.roleTemplate,
      action: `KPI_CHECKIN_${nextStatus}`,
      resourceType: 'KPI_CHECKIN',
      resourceId: checkin.id,
      outcome: 'SUCCESS',
      detail: `${freshCheckin.cycleLabel} · ${freshCheckin.proposedAttainmentPercent}% attainment / ${freshCheckin.proposedMilestoneProgressPercent}% milestones (v${nextVersion})`,
      createdAt: nowIso,
      createdBy: profile.uid
    });
  });

  if (checkin.linkedUserId) {
    await createNotification(
      profile,
      checkin.linkedUserId,
      checkin.departmentId,
      'HR',
      nextStatus === 'APPROVED'
        ? `ອະນຸມັດລາຍງານຄວາມຄືບໜ້າ KPI ${checkin.cycleLabel} ແລ້ວ`
        : nextStatus === 'RETURNED'
        ? `ສົ່ງຄືນລາຍງານຄວາມຄືບໜ້າ KPI ${checkin.cycleLabel} ເພື່ອແກ້ໄຂ`
        : `ປະຕິເສດລາຍງານຄວາມຄືບໜ້າ KPI ${checkin.cycleLabel}`,
      nextStatus === 'APPROVED'
        ? `KPI Check-In Approved (${checkin.cycleLabel})`
        : nextStatus === 'RETURNED'
        ? `KPI Check-In Returned for Revision (${checkin.cycleLabel})`
        : `KPI Check-In Rejected (${checkin.cycleLabel})`,
      'portal',
      `kpic_${checkin.id}_${nextStatus}_v${(checkin.version || 1) + 1}`
    ).catch(() => {});
  }

  return { nextStatus };
}
