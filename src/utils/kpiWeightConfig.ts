import type {
  KpiMetricCategory,
  KpiMetricDefinition,
  KpiWeightConfigRecord,
  LanguageCode
} from '../types/enterprise';

export interface KpiCategoryMeta {
  code: KpiMetricCategory;
  labelLo: string;
  labelEn: string;
  color: string;
  barClass: string;
}

export const KPI_METRIC_CATEGORIES: KpiCategoryMeta[] = [
  { code: 'OPERATIONS', labelLo: 'ຜົນສຳເລັດວຽກງານ', labelEn: 'Operational Delivery', color: '#0755AD', barClass: 'bg-[#0755AD]' },
  { code: 'QUALITY', labelLo: 'ຄຸນນະພາບ & ຄວາມຖືກຕ້ອງ', labelEn: 'Quality & Accuracy', color: '#15966B', barClass: 'bg-[#15966B]' },
  { code: 'COMPLIANCE', labelLo: 'ລະບຽບວິໄນ & ການປະຕິບັດຕາມ', labelEn: 'Compliance & Attendance', color: '#6366F1', barClass: 'bg-[#6366F1]' },
  { code: 'TEAMWORK', labelLo: 'ການເຮັດວຽກເປັນທີມ', labelEn: 'Teamwork & Collaboration', color: '#0F766E', barClass: 'bg-[#0F766E]' },
  { code: 'FINANCE', labelLo: 'ປະສິດທິພາບງົບປະມານ', labelEn: 'Budget & Financial Control', color: '#D97706', barClass: 'bg-[#D97706]' },
  { code: 'SAFETY', labelLo: 'ຄວາມປອດໄພ & ຄວາມສ່ຽງ', labelEn: 'Safety & Risk Control', color: '#D64545', barClass: 'bg-[#D64545]' },
  { code: 'INNOVATION', labelLo: 'ການພັດທະນາ & ນະວັດຕະກຳ', labelEn: 'Process Improvement', color: '#0284C7', barClass: 'bg-[#0284C7]' },
  { code: 'CUSTOMER', labelLo: 'ການບໍລິການ & ຜູ້ມີສ່ວນຮ່ວມ', labelEn: 'Stakeholder Service', color: '#7C3AED', barClass: 'bg-[#7C3AED]' }
];

export interface KpiWeightPreset {
  id: string;
  nameLo: string;
  nameEn: string;
  descriptionLo: string;
  descriptionEn: string;
  metrics: KpiMetricDefinition[];
}

export const KPI_WEIGHT_PRESETS: KpiWeightPreset[] = [
  {
    id: 'STANDARD_BALANCED',
    nameLo: 'ມາດຕະຖານສົມດຸນ LHSE',
    nameEn: 'LHSE Standard Balanced',
    descriptionLo: 'ເໝາະສົມສຳລັບພະແນກທົ່ວໄປ — ສົມດຸນລະຫວ່າງຜົນງານ, ຄຸນນະພາບ ແລະ ລະບຽບວິໄນ',
    descriptionEn: 'General departmental benchmark balancing delivery, quality, compliance, and teamwork',
    metrics: [
      {
        id: 'm-ops-delivery',
        nameLo: 'ຜົນສຳເລັດຕາມແຜນວຽກ',
        nameEn: 'Operational Delivery',
        category: 'OPERATIONS',
        weightPercent: 40,
        targetValue: '≥ 95% on-time'
      },
      {
        id: 'm-quality',
        nameLo: 'ຄຸນນະພາບ ແລະ ຄວາມຖືກຕ້ອງຂອງວຽກ',
        nameEn: 'Work Quality & Accuracy',
        category: 'QUALITY',
        weightPercent: 25,
        targetValue: '≤ 2% error rate'
      },
      {
        id: 'm-compliance',
        nameLo: 'ລະບຽບວິໄນ ແລະ ການມາປະຈຳການ',
        nameEn: 'Compliance & Attendance',
        category: 'COMPLIANCE',
        weightPercent: 20,
        targetValue: '100% policy adherence'
      },
      {
        id: 'm-teamwork',
        nameLo: 'ການປະສານງານ ແລະ ການພັດທະນາຕົນເອງ',
        nameEn: 'Teamwork & Initiative',
        category: 'TEAMWORK',
        weightPercent: 15,
        targetValue: '≥ 4.0 / 5.0 review'
      }
    ]
  },
  {
    id: 'OPERATIONS_EXECUTION',
    nameLo: 'ພາກສະໜາມ & ປະຕິບັດການ',
    nameEn: 'Operations & Field Execution',
    descriptionLo: 'ເນັ້ນການສົ່ງມອບໂຄງການ, ຄວາມປອດໄພ ແລະ ການບໍລິຫານຊັບພະຍາກອນ',
    descriptionEn: 'Prioritizes schedule delivery, safety standards, and resource efficiency',
    metrics: [
      {
        id: 'm-field-delivery',
        nameLo: 'ການສົ່ງມອບໂຄງການຕາມກຳນົດ',
        nameEn: 'Project Milestone Delivery',
        category: 'OPERATIONS',
        weightPercent: 45,
        targetValue: '100% milestones met'
      },
      {
        id: 'm-safety',
        nameLo: 'ມາດຕະຖານຄວາມປອດໄພ ແລະ ການຄວບຄຸມຄວາມສ່ຽງ',
        nameEn: 'Safety & Risk Compliance',
        category: 'SAFETY',
        weightPercent: 25,
        targetValue: '0 safety incidents'
      },
      {
        id: 'm-efficiency',
        nameLo: 'ການນຳໃຊ້ງົບປະມານ ແລະ ຊັບພະຍາກອນ',
        nameEn: 'Resource & Cost Efficiency',
        category: 'FINANCE',
        weightPercent: 15,
        targetValue: 'Within ±5% budget'
      },
      {
        id: 'm-discipline',
        nameLo: 'ການມາວຽກ ແລະ ລະບຽບພະແນກ',
        nameEn: 'Attendance & Discipline',
        category: 'COMPLIANCE',
        weightPercent: 15,
        targetValue: '≥ 98% attendance'
      }
    ]
  },
  {
    id: 'FINANCE_GOVERNANCE',
    nameLo: 'ການເງິນ, ກວດສອບ & ນິຕິກຳ',
    nameEn: 'Finance, Audit & Governance',
    descriptionLo: 'ເນັ້ນຄວາມຖືກຕ້ອງຕາມລະບຽບການ, ລາຍງານທັນເວລາ ແລະ ການຄວບຄຸມພາຍໃນ',
    descriptionEn: 'Emphasizes audit compliance, reporting accuracy, and internal controls',
    metrics: [
      {
        id: 'm-regulatory',
        nameLo: 'ການປະຕິບັດຕາມລະບຽບ ແລະ ຜົນກວດສອບ',
        nameEn: 'Regulatory & Audit Compliance',
        category: 'COMPLIANCE',
        weightPercent: 40,
        targetValue: '0 critical findings'
      },
      {
        id: 'm-reporting',
        nameLo: 'ຄວາມຖືກຕ້ອງ ແລະ ທັນເວລາຂອງລາຍງານ',
        nameEn: 'Reporting Accuracy & Timeliness',
        category: 'QUALITY',
        weightPercent: 30,
        targetValue: '100% on-schedule'
      },
      {
        id: 'm-budget-ctrl',
        nameLo: 'ການຄວບຄຸມງົບປະມານ ແລະ ຕົ້ນທຶນ',
        nameEn: 'Budget & Financial Control',
        category: 'FINANCE',
        weightPercent: 20,
        targetValue: '100% reconciled'
      },
      {
        id: 'm-ethics',
        nameLo: 'ຈັນຍາບັນ ແລະ ການປະສານງານພາຍໃນ',
        nameEn: 'Governance Ethics & Teamwork',
        category: 'TEAMWORK',
        weightPercent: 10,
        targetValue: '100% adherence'
      }
    ]
  },
  {
    id: 'LEADERSHIP_STRATEGIC',
    nameLo: 'ຜູ້ບໍລິຫານ & ຫົວໜ້າພະແນກ',
    nameEn: 'Department Leadership & Strategy',
    descriptionLo: 'ສຳລັບລະດັບຄຸ້ມຄອງ — ວັດຜົນສຳເລັດພະແນກ, ການບໍລິຫານທີມ ແລະ ແຜນຍຸດທະສາດ',
    descriptionEn: 'Designed for managers focusing on unit KPIs, budget stewardship, and coaching',
    metrics: [
      {
        id: 'm-dept-kpi',
        nameLo: 'ຜົນສຳເລັດຕາມເປົ້າໝາຍພະແນກ',
        nameEn: 'Departmental Target Achievement',
        category: 'OPERATIONS',
        weightPercent: 40,
        targetValue: '≥ 95% annual plan'
      },
      {
        id: 'm-budget-gov',
        nameLo: 'ການບໍລິຫານງົບປະມານ ແລະ ຊັບສິນ',
        nameEn: 'Budget & Asset Stewardship',
        category: 'FINANCE',
        weightPercent: 25,
        targetValue: '≤ 100% approved cap'
      },
      {
        id: 'm-people-dev',
        nameLo: 'ການພັດທະນາບຸກຄະລາກອນ ແລະ ທີມງານ',
        nameEn: 'Team Development & Coaching',
        category: 'TEAMWORK',
        weightPercent: 20,
        targetValue: '100% reviews completed'
      },
      {
        id: 'm-innovation',
        nameLo: 'ການປັບປຸງຂະບວນການ ແລະ ຍຸດທະສາດ',
        nameEn: 'Process Innovation & Strategy',
        category: 'INNOVATION',
        weightPercent: 15,
        targetValue: '≥ 2 improvements/yr'
      }
    ]
  }
];

export const MAX_KPI_METRICS = 12;

export function getDefaultKpiMetrics(): KpiMetricDefinition[] {
  return KPI_WEIGHT_PRESETS[0].metrics.map((m) => ({ ...m }));
}

export function getCategoryMeta(category: KpiMetricCategory): KpiCategoryMeta {
  return KPI_METRIC_CATEGORIES.find((c) => c.code === category) || KPI_METRIC_CATEGORIES[0];
}

export function getMetricDisplayName(metric: KpiMetricDefinition, lang: LanguageCode): string {
  if (lang === 'lo') {
    return metric.nameLo?.trim() || metric.nameEn?.trim() || metric.id;
  }
  return metric.nameEn?.trim() || metric.nameLo?.trim() || metric.id;
}

export function computeTotalWeight(metrics: Array<{ weightPercent: number }>): number {
  const sum = metrics.reduce((acc, m) => acc + (Number.isFinite(Number(m.weightPercent)) ? Number(m.weightPercent) : 0), 0);
  return Math.round(sum * 100) / 100;
}

export interface KpiWeightValidationResult {
  valid: boolean;
  totalWeight: number;
  remainingWeight: number;
  errors: string[];
}

export function validateKpiWeightConfig(
  metrics: KpiMetricDefinition[],
  lang: LanguageCode = 'en'
): KpiWeightValidationResult {
  const errors: string[] = [];
  const isLo = lang === 'lo';

  if (!Array.isArray(metrics) || metrics.length === 0) {
    errors.push(isLo ? 'ຕ້ອງມີຢ່າງໜ້ອຍ 1 ຕົວຊີ້ວັດຜົນງານ' : 'At least one performance metric is required');
  } else if (metrics.length > MAX_KPI_METRICS) {
    errors.push(
      isLo
        ? `ສາມາດກຳນົດໄດ້ສູງສຸດ ${MAX_KPI_METRICS} ຕົວຊີ້ວັດ`
        : `Maximum of ${MAX_KPI_METRICS} performance metrics allowed`
    );
  }

  const seenIds = new Set<string>();
  metrics.forEach((m, index) => {
    const label = m.nameLo?.trim() || m.nameEn?.trim();
    if (!label) {
      errors.push(
        isLo
          ? `ຕົວຊີ້ວັດແຖວທີ ${index + 1} ຕ້ອງລະບຸຊື່`
          : `Metric #${index + 1} must have a name`
      );
    }
    if (seenIds.has(m.id)) {
      errors.push(isLo ? `ພົບລະຫັດຕົວຊີ້ວັດຊ້ຳກັນ (${m.id})` : `Duplicate metric ID detected (${m.id})`);
    }
    seenIds.add(m.id);

    const w = Number(m.weightPercent);
    if (!Number.isFinite(w) || w <= 0 || w > 100) {
      errors.push(
        isLo
          ? `ນ້ຳໜັກຂອງ "${label || `#${index + 1}`}" ຕ້ອງຢູ່ລະຫວ່າງ 1% ຫາ 100%`
          : `Weight for "${label || `#${index + 1}`}" must be between 1% and 100%`
      );
    }
  });

  const totalWeight = computeTotalWeight(metrics);
  const remainingWeight = Math.round((100 - totalWeight) * 100) / 100;

  if (metrics.length > 0 && Math.abs(totalWeight - 100) > 0.01) {
    errors.push(
      isLo
        ? `ຜົນລວມນ້ຳໜັກຕ້ອງເທົ່າກັບ 100% ພໍດີ (ປັດຈຸບັນ ${totalWeight}%)`
        : `Total weight must equal exactly 100% (currently ${totalWeight}%)`
    );
  }

  return {
    valid: errors.length === 0,
    totalWeight,
    remainingWeight,
    errors
  };
}

/**
 * Normalizes metric weights to sum strictly to 100 using largest-remainder integer rounding.
 * Preserves relative proportions unless `mode === 'EQUAL'` or all current weights are <= 0.
 */
export function autoBalanceWeights(
  metrics: KpiMetricDefinition[],
  mode: 'PROPORTIONAL' | 'EQUAL' = 'PROPORTIONAL'
): KpiMetricDefinition[] {
  if (metrics.length === 0) return [];
  if (metrics.length === 1) {
    return [{ ...metrics[0], weightPercent: 100 }];
  }

  const rawValues = metrics.map((m) => (Number.isFinite(Number(m.weightPercent)) && Number(m.weightPercent) > 0 ? Number(m.weightPercent) : 0));
  const rawSum = rawValues.reduce((a, b) => a + b, 0);
  const useEqual = mode === 'EQUAL' || rawSum <= 0;

  const exactShares = metrics.map((_, i) => (useEqual ? 100 / metrics.length : (rawValues[i] / rawSum) * 100));

  // Ensure every metric gets at least 1% when count <= 100
  const floors = exactShares.map((val) => Math.max(1, Math.floor(val)));
  let currentSum = floors.reduce((a, b) => a + b, 0);

  if (currentSum < 100) {
    const remainders = exactShares
      .map((val, idx) => ({ idx, rem: val - floors[idx] }))
      .sort((a, b) => b.rem - a.rem);
    let i = 0;
    while (currentSum < 100 && i < remainders.length) {
      floors[remainders[i].idx] += 1;
      currentSum += 1;
      i += 1;
    }
  } else if (currentSum > 100) {
    const candidates = exactShares
      .map((val, idx) => ({ idx, excess: floors[idx] - val }))
      .sort((a, b) => b.excess - a.excess);
    let guard = 0;
    while (currentSum > 100 && guard < 200) {
      let reduced = false;
      for (const c of candidates) {
        if (currentSum <= 100) break;
        if (floors[c.idx] > 1) {
          floors[c.idx] -= 1;
          currentSum -= 1;
          reduced = true;
        }
      }
      if (!reduced) break;
      guard += 1;
    }
  }

  return metrics.map((m, idx) => ({
    ...m,
    weightPercent: floors[idx]
  }));
}

export interface WeightedScoreBreakdownItem {
  id: string;
  nameLo: string;
  nameEn: string;
  weightPercent: number;
  rawScore: number;
  weightedContribution: number;
}

export interface WeightedScoreComputation {
  weightedScore: number;
  totalWeight: number;
  grade: 'EXCELLENT' | 'GOOD' | 'SATISFACTORY' | 'NEEDS_IMPROVEMENT';
  breakdown: WeightedScoreBreakdownItem[];
}

export function computeWeightedKpiScore(
  metrics: KpiMetricDefinition[],
  scoresByMetricId: Record<string, number>
): WeightedScoreComputation {
  const totalWeight = computeTotalWeight(metrics);
  let weightedSum = 0;

  const breakdown: WeightedScoreBreakdownItem[] = metrics.map((m) => {
    const raw = Number(scoresByMetricId[m.id]);
    const clampedScore = Number.isFinite(raw) ? Math.max(0, Math.min(100, raw)) : 0;
    const contribution = (clampedScore * (Number(m.weightPercent) || 0)) / 100;
    weightedSum += contribution;
    return {
      id: m.id,
      nameLo: m.nameLo,
      nameEn: m.nameEn,
      weightPercent: Number(m.weightPercent) || 0,
      rawScore: clampedScore,
      weightedContribution: Math.round(contribution * 100) / 100
    };
  });

  const weightedScore = Math.round(weightedSum * 100) / 100;
  const grade: WeightedScoreComputation['grade'] =
    weightedScore >= 90
      ? 'EXCELLENT'
      : weightedScore >= 80
      ? 'GOOD'
      : weightedScore >= 70
      ? 'SATISFACTORY'
      : 'NEEDS_IMPROVEMENT';

  return {
    weightedScore,
    totalWeight,
    grade,
    breakdown
  };
}

export interface ResolvedKpiWeightTemplate {
  configId?: string;
  version?: number;
  departmentId: string;
  nameLo: string;
  nameEn: string;
  metrics: KpiMetricDefinition[];
  isCustom: boolean;
  updatedAt?: string;
}

export function resolveActiveKpiWeightConfig(
  configs: KpiWeightConfigRecord[],
  departmentId: string
): ResolvedKpiWeightTemplate {
  const active = configs
    .filter((c) => c.status === 'ACTIVE' && Array.isArray(c.metrics) && c.metrics.length > 0)
    .sort((a, b) => (b.version || 0) - (a.version || 0));

  const deptMatch = active.find((c) => c.departmentId === departmentId);
  if (deptMatch) {
    return {
      configId: deptMatch.id,
      version: deptMatch.version,
      departmentId: deptMatch.departmentId,
      nameLo: deptMatch.nameLo,
      nameEn: deptMatch.nameEn,
      metrics: deptMatch.metrics.map((m) => ({ ...m })),
      isCustom: true,
      updatedAt: deptMatch.updatedAt || deptMatch.createdAt
    };
  }

  return {
    departmentId,
    nameLo: KPI_WEIGHT_PRESETS[0].nameLo,
    nameEn: KPI_WEIGHT_PRESETS[0].nameEn,
    metrics: getDefaultKpiMetrics(),
    isCustom: false
  };
}

export function getKpiWeightConfigDocId(departmentId: string): string {
  const normalized = (departmentId || 'default')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 46);
  return `kpi-weights-${normalized || 'default'}`;
}

export function sanitizeKpiWeightConfigPayload(params: {
  id: string;
  departmentId: string;
  nameLo: string;
  nameEn: string;
  metrics: KpiMetricDefinition[];
  notes?: string;
  actorUid: string;
  existing?: KpiWeightConfigRecord;
  nowIso?: string;
}): KpiWeightConfigRecord {
  const now = params.nowIso || new Date().toISOString();
  const cleanMetrics: KpiMetricDefinition[] = params.metrics.slice(0, MAX_KPI_METRICS).map((m, idx) => {
    const cleanLo = (m.nameLo || m.nameEn || `Metric ${idx + 1}`).trim().slice(0, 140);
    const cleanEn = (m.nameEn || m.nameLo || `Metric ${idx + 1}`).trim().slice(0, 140);
    const cleanId = (m.id || `m-${idx + 1}`).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48) || `m-${idx + 1}`;
    const item: KpiMetricDefinition = {
      id: cleanId,
      nameLo: cleanLo,
      nameEn: cleanEn,
      category: m.category || 'OPERATIONS',
      weightPercent: Math.round(Number(m.weightPercent) * 100) / 100,
      targetValue: (m.targetValue || '100%').trim().slice(0, 80)
    };
    if (m.description && m.description.trim()) {
      item.description = m.description.trim().slice(0, 240);
    }
    return item;
  });

  const cleanNameLo = (params.nameLo || params.nameEn || 'ໂຄງສ້າງນ້ຳໜັກ KPI').trim().slice(0, 200);
  const cleanNameEn = (params.nameEn || params.nameLo || 'Department KPI Weighting').trim().slice(0, 200);

  const payload: KpiWeightConfigRecord = {
    id: params.id,
    organizationId: 'LHSE',
    departmentId: params.departmentId,
    nameLo: cleanNameLo,
    nameEn: cleanNameEn,
    metrics: cleanMetrics,
    totalWeightPercent: computeTotalWeight(cleanMetrics),
    status: 'ACTIVE',
    createdAt: params.existing?.createdAt || now,
    createdBy: params.existing?.createdBy || params.actorUid,
    version: params.existing ? (params.existing.version || 1) + 1 : 1
  };

  if (params.notes && params.notes.trim()) {
    payload.notes = params.notes.trim().slice(0, 500);
  }
  if (params.existing) {
    payload.updatedAt = now;
    payload.updatedBy = params.actorUid;
  }

  return payload;
}
