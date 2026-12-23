import type {
  EmployeeKpiTargetRecord,
  KpiEvaluationRecord,
  KpiMilestoneStatus,
  LanguageCode
} from '../types/enterprise';

export type KpiMilestoneMarkerState = KpiMilestoneStatus;

export interface KpiProgressMilestoneMarker {
  id: string;
  shortLabel: string;
  title: string;
  positionPercent: number;
  weightPercent?: number;
  dueDate?: string;
  completionPercent: number;
  state: KpiMilestoneMarkerState;
  isBenchmark: boolean;
}

export interface KpiScoreTierMeta {
  tier: 'OUTSTANDING' | 'ON_TARGET' | 'DEVELOPING' | 'BELOW_TARGET';
  labelLo: string;
  labelEn: string;
  barColor: string;
  textClass: string;
}

export interface KpiEvaluationProgressModel {
  scorePercent: number;
  tier: KpiScoreTierMeta;
  markers: KpiProgressMilestoneMarker[];
  usesLinkedPlanMilestones: boolean;
  achievedCount: number;
  totalMilestones: number;
  linkedPlanAttainmentPercent: number | null;
  linkedMilestoneProgressPercent: number | null;
}

export function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value * 10) / 10));
}

export function resolveKpiScoreTier(score: number): KpiScoreTierMeta {
  const safe = clampPercent(score);
  if (safe >= 90) {
    return {
      tier: 'OUTSTANDING',
      labelLo: 'ດີເດັ່ນ',
      labelEn: 'Outstanding',
      barColor: '#15966B',
      textClass: 'text-[#15966B] dark:text-emerald-400'
    };
  }
  if (safe >= 75) {
    return {
      tier: 'ON_TARGET',
      labelLo: 'ໄດ້ຕາມເປົ້າ',
      labelEn: 'On Target',
      barColor: '#0755AD',
      textClass: 'text-[#0755AD] dark:text-sky-400'
    };
  }
  if (safe >= 60) {
    return {
      tier: 'DEVELOPING',
      labelLo: 'ຕ້ອງພັດທະນາ',
      labelEn: 'Developing',
      barColor: '#D97706',
      textClass: 'text-[#B45309] dark:text-amber-400'
    };
  }
  return {
    tier: 'BELOW_TARGET',
    labelLo: 'ຕ່ຳກວ່າເກນ',
    labelEn: 'Below Target',
    barColor: '#DC2626',
    textClass: 'text-[#DC2626] dark:text-rose-400'
  };
}

/**
 * Finds the best matching EmployeeKpiTargetRecord for a given KPI evaluation:
 * prefers exact employeeId + cycleLabel match, otherwise falls back to the
 * employee's most recently updated non-archived plan.
 */
export function findLinkedTargetPlanForEvaluation(
  evaluation: Pick<KpiEvaluationRecord, 'employeeId' | 'cycleLabel'>,
  targetPlans: ReadonlyArray<EmployeeKpiTargetRecord>
): EmployeeKpiTargetRecord | null {
  const activePlans = targetPlans.filter(
    (p) => p.employeeId === evaluation.employeeId && p.status !== 'ARCHIVED'
  );
  if (activePlans.length === 0) return null;

  const exact = activePlans.find(
    (p) => (p.cycleLabel || '').trim().toUpperCase() === (evaluation.cycleLabel || '').trim().toUpperCase()
  );
  if (exact) return exact;

  return [...activePlans].sort((a, b) =>
    (b.updatedAt || b.createdAt || '').localeCompare(a.updatedAt || a.createdAt || '')
  )[0];
}

/**
 * Builds milestone markers positioned along a 0–100% KPI progress bar.
 * - When a linked quarterly target plan with milestones exists, positions each
 *   milestone at its cumulative weight percentage (e.g. 30%, 65%, 100%).
 * - Otherwise, renders standard LHSE KPI benchmark milestones at 60%, 75%, and 90%.
 */
export function buildKpiEvaluationProgressModel(params: {
  evaluation: Pick<KpiEvaluationRecord, 'weightedScore'>;
  linkedPlan?: EmployeeKpiTargetRecord | null;
  lang: LanguageCode;
}): KpiEvaluationProgressModel {
  const { evaluation, linkedPlan, lang } = params;
  const isLo = lang === 'lo';
  const scorePercent = clampPercent(evaluation.weightedScore || 0);
  const tier = resolveKpiScoreTier(scorePercent);

  const planMilestones = linkedPlan?.milestones || [];
  if (planMilestones.length > 0) {
    const sorted = [...planMilestones].sort((a, b) => a.quarterMonth - b.quarterMonth);
    const totalWeight = sorted.reduce((sum, m) => sum + Math.max(0, Number(m.weightPercent) || 0), 0);
    const divisor = totalWeight > 0 ? totalWeight : sorted.length;

    let cumulative = 0;
    const markers: KpiProgressMilestoneMarker[] = sorted.map((m, idx) => {
      const increment = totalWeight > 0 ? Math.max(0, Number(m.weightPercent) || 0) : 1;
      cumulative += increment;
      const positionPercent = clampPercent((cumulative / divisor) * 100);
      return {
        id: m.id || `ms-${idx + 1}`,
        shortLabel: `M${m.quarterMonth || idx + 1}`,
        title: isLo ? m.titleLo || m.titleEn : m.titleEn || m.titleLo,
        positionPercent,
        weightPercent: m.weightPercent,
        dueDate: m.dueDate,
        completionPercent: clampPercent(m.completionPercent || 0),
        state: m.status,
        isBenchmark: false
      };
    });

    const achievedCount = markers.filter((m) => m.state === 'ACHIEVED').length;
    return {
      scorePercent,
      tier,
      markers,
      usesLinkedPlanMilestones: true,
      achievedCount,
      totalMilestones: markers.length,
      linkedPlanAttainmentPercent: clampPercent(linkedPlan?.overallAttainmentPercent ?? 0),
      linkedMilestoneProgressPercent: clampPercent(linkedPlan?.milestoneProgressPercent ?? 0)
    };
  }

  const benchmarkDefs = [
    { id: 'bench-60', positionPercent: 60, shortLabel: '60%', titleLo: 'ເກນຜ່ານ (60)', titleEn: 'Pass (60)' },
    { id: 'bench-75', positionPercent: 75, shortLabel: '75%', titleLo: 'ເປົ້າໝາຍ (75)', titleEn: 'Target (75)' },
    { id: 'bench-90', positionPercent: 90, shortLabel: '90%', titleLo: 'ດີເດັ່ນ (90)', titleEn: 'Excellence (90)' }
  ];

  const markers: KpiProgressMilestoneMarker[] = benchmarkDefs.map((b) => {
    const reached = scorePercent >= b.positionPercent;
    return {
      id: b.id,
      shortLabel: b.shortLabel,
      title: isLo ? b.titleLo : b.titleEn,
      positionPercent: b.positionPercent,
      completionPercent: reached ? 100 : clampPercent((scorePercent / b.positionPercent) * 100),
      state: reached ? 'ACHIEVED' : scorePercent >= b.positionPercent - 10 ? 'IN_PROGRESS' : 'PENDING',
      isBenchmark: true
    };
  });

  return {
    scorePercent,
    tier,
    markers,
    usesLinkedPlanMilestones: false,
    achievedCount: markers.filter((m) => m.state === 'ACHIEVED').length,
    totalMilestones: markers.length,
    linkedPlanAttainmentPercent: null,
    linkedMilestoneProgressPercent: null
  };
}
