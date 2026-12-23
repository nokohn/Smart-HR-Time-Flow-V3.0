import { computeTotalWeight, resolveActiveKpiWeightConfig } from './kpiWeightConfig';
import type {
  EmployeeKpiTargetRecord,
  EmployeeKpiTargetStatus,
  KpiMetricCategory,
  KpiMilestoneItem,
  KpiQuarter,
  KpiWeightConfigRecord,
  LanguageCode,
  QuantitativeKpiTargetItem
} from '../types/enterprise';

export const MAX_KPI_TARGET_ITEMS = 12;
export const MAX_KPI_MILESTONES = 12;

export type KpiTargetPeriodMode = 'QUARTERLY' | 'MONTHLY';

export const KPI_QUARTERS: KpiQuarter[] = ['Q1', 'Q2', 'Q3', 'Q4'];

export const KPI_MONTH_OPTIONS: Array<{ value: number; labelLo: string; labelEn: string }> = [
  { value: 1, labelLo: '01 · ມັງກອນ', labelEn: '01 · January' },
  { value: 2, labelLo: '02 · ກຸມພາ', labelEn: '02 · February' },
  { value: 3, labelLo: '03 · ມີນາ', labelEn: '03 · March' },
  { value: 4, labelLo: '04 · ເມສາ', labelEn: '04 · April' },
  { value: 5, labelLo: '05 · ພຶດສະພາ', labelEn: '05 · May' },
  { value: 6, labelLo: '06 · ມິຖຸນາ', labelEn: '06 · June' },
  { value: 7, labelLo: '07 · ກໍລະກົດ', labelEn: '07 · July' },
  { value: 8, labelLo: '08 · ສິງຫາ', labelEn: '08 · August' },
  { value: 9, labelLo: '09 · ກັນຍາ', labelEn: '09 · September' },
  { value: 10, labelLo: '10 · ຕຸລາ', labelEn: '10 · October' },
  { value: 11, labelLo: '11 · ພະຈິກ', labelEn: '11 · November' },
  { value: 12, labelLo: '12 · ທັນວາ', labelEn: '12 · December' }
];

export const KPI_UNIT_PRESETS: Array<{ value: string; labelLo: string; labelEn: string }> = [
  { value: '%', labelLo: '% (ເປີເຊັນ)', labelEn: '% (Percent)' },
  { value: 'LAK', labelLo: 'LAK (ກີບ)', labelEn: 'LAK (Currency)' },
  { value: 'Cases', labelLo: 'ຄຳຮ້ອງ / ລາຍການ', labelEn: 'Cases / Items' },
  { value: 'Docs', labelLo: 'ສະບັບ / ເອກະສານ', labelEn: 'Documents' },
  { value: 'Days', labelLo: 'ວັນ', labelEn: 'Days' },
  { value: 'Hours', labelLo: 'ຊົ່ວໂມງ', labelEn: 'Hours' },
  { value: 'Tons', labelLo: 'ໂຕນ (ຂີ້ເທົ່າລອຍ)', labelEn: 'Metric Tons' },
  { value: 'Score', labelLo: 'ຄະແນນ', labelEn: 'Score' }
];

export function formatCycleLabel(fiscalYear: number, quarter: KpiQuarter): string {
  const safeYear = Number.isFinite(fiscalYear) ? Math.trunc(fiscalYear) : new Date().getFullYear();
  return `${safeYear}-${quarter}`;
}

export function monthToFiscalQuarter(month: number): KpiQuarter {
  const m = Math.max(1, Math.min(12, Math.trunc(Number(month) || 1)));
  return m <= 3 ? 'Q1' : m <= 6 ? 'Q2' : m <= 9 ? 'Q3' : 'Q4';
}

export function formatMonthlyCycleLabel(fiscalYear: number, month: number): string {
  const safeYear = Number.isFinite(fiscalYear) ? Math.trunc(fiscalYear) : new Date().getFullYear();
  const safeMonth = Math.max(1, Math.min(12, Math.trunc(Number(month) || 1)));
  return `${safeYear}-${String(safeMonth).padStart(2, '0')}`;
}

export function isMonthlyCycleLabel(cycleLabel?: string | null): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test((cycleLabel || '').trim());
}

export function parseMonthlyCycleLabel(cycleLabel?: string | null): { fiscalYear: number; month: number } | null {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec((cycleLabel || '').trim());
  if (!match) return null;
  return {
    fiscalYear: Number(match[1]),
    month: Number(match[2])
  };
}

export function getMonthDateBounds(fiscalYear: number, month: number): {
  startDate: string;
  endDate: string;
  checkpointDates: [string, string, string];
} {
  const y = Number.isFinite(fiscalYear) ? Math.trunc(fiscalYear) : new Date().getFullYear();
  const m = Math.max(1, Math.min(12, Math.trunc(Number(month) || 1)));
  const pad = (n: number) => String(n).padStart(2, '0');
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const earlyDay = Math.min(10, lastDay);
  const midDay = Math.min(20, lastDay);

  return {
    startDate: `${y}-${pad(m)}-01`,
    endDate: `${y}-${pad(m)}-${pad(lastDay)}`,
    checkpointDates: [
      `${y}-${pad(m)}-${pad(earlyDay)}`,
      `${y}-${pad(m)}-${pad(midDay)}`,
      `${y}-${pad(m)}-${pad(lastDay)}`
    ]
  };
}

export function getQuarterDateBounds(fiscalYear: number, quarter: KpiQuarter): {
  startDate: string;
  endDate: string;
  monthEndDates: [string, string, string];
} {
  const y = Math.trunc(fiscalYear);
  const pad = (n: number) => String(n).padStart(2, '0');
  const lastDay = (month: number) => new Date(Date.UTC(y, month, 0)).getUTCDate();

  const startMonthMap: Record<KpiQuarter, number> = {
    Q1: 1,
    Q2: 4,
    Q3: 7,
    Q4: 10
  };
  const m1 = startMonthMap[quarter];
  const m2 = m1 + 1;
  const m3 = m1 + 2;

  return {
    startDate: `${y}-${pad(m1)}-01`,
    endDate: `${y}-${pad(m3)}-${pad(lastDay(m3))}`,
    monthEndDates: [
      `${y}-${pad(m1)}-${pad(lastDay(m1))}`,
      `${y}-${pad(m2)}-${pad(lastDay(m2))}`,
      `${y}-${pad(m3)}-${pad(lastDay(m3))}`
    ]
  };
}

export function getCurrentFiscalQuarter(now: Date = new Date()): {
  fiscalYear: number;
  quarter: KpiQuarter;
} {
  const m = now.getMonth() + 1;
  const quarter: KpiQuarter = m <= 3 ? 'Q1' : m <= 6 ? 'Q2' : m <= 9 ? 'Q3' : 'Q4';
  return { fiscalYear: now.getFullYear(), quarter };
}

export function getCurrentFiscalMonth(now: Date = new Date()): {
  fiscalYear: number;
  month: number;
  quarter: KpiQuarter;
  cycleLabel: string;
} {
  const fiscalYear = now.getFullYear();
  const month = now.getMonth() + 1;
  return {
    fiscalYear,
    month,
    quarter: monthToFiscalQuarter(month),
    cycleLabel: formatMonthlyCycleLabel(fiscalYear, month)
  };
}

export function getEmployeeKpiTargetDocId(
  employeeId: string,
  fiscalYear: number,
  quarter: KpiQuarter
): string {
  const normalizedEmp = (employeeId || 'emp')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 38);
  const safeYear = Math.trunc(fiscalYear);
  return `ekpi-${safeYear}-${quarter.toLowerCase()}-${normalizedEmp || 'emp'}`;
}

export function getEmployeeMonthlyKpiTargetDocId(
  employeeId: string,
  fiscalYear: number,
  month: number
): string {
  const normalizedEmp = (employeeId || 'emp')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36);
  const safeYear = Math.trunc(fiscalYear);
  const safeMonth = String(Math.max(1, Math.min(12, Math.trunc(Number(month) || 1)))).padStart(2, '0');
  return `ekpi-${safeYear}-m${safeMonth}-${normalizedEmp || 'emp'}`;
}

export function getEmployeeMonthlyTargetPlans(
  employeeId: string,
  targetPlans: ReadonlyArray<EmployeeKpiTargetRecord>
): EmployeeKpiTargetRecord[] {
  return targetPlans
    .filter(
      (p) =>
        p.employeeId === employeeId &&
        p.status !== 'ARCHIVED' &&
        isMonthlyCycleLabel(p.cycleLabel)
    )
    .sort((a, b) => b.cycleLabel.localeCompare(a.cycleLabel));
}

export function buildDefaultTargetsFromDeptMatrix(
  kpiWeightConfigs: KpiWeightConfigRecord[],
  departmentId: string
): QuantitativeKpiTargetItem[] {
  const activeTemplate = resolveActiveKpiWeightConfig(kpiWeightConfigs, departmentId);
  return activeTemplate.metrics.slice(0, MAX_KPI_TARGET_ITEMS).map((m, idx) => {
    const numericMatch = String(m.targetValue || '').match(/-?\d+(\.\d+)?/);
    const parsedTarget = numericMatch ? Number(numericMatch[0]) : 95;
    return {
      id: (m.id || `tgt-${idx + 1}`).slice(0, 48),
      titleLo: m.nameLo,
      titleEn: m.nameEn,
      category: m.category,
      baselineNumeric: 0,
      targetNumeric: Number.isFinite(parsedTarget) && parsedTarget > 0 ? parsedTarget : 95,
      actualNumeric: 0,
      unit: '%',
      weightPercent: m.weightPercent
    };
  });
}

export function buildDefaultQuarterlyMilestones(
  fiscalYear: number,
  quarter: KpiQuarter
): KpiMilestoneItem[] {
  const { monthEndDates } = getQuarterDateBounds(fiscalYear, quarter);
  return [
    {
      id: 'ms-m1',
      titleLo: `ໄລຍະທີ 1 (ເດືອນ 1 ຂອງ ${quarter}): ວາງແຜນ ແລະ ເລີ່ມຈັດຕັ້ງປະຕິບັດ`,
      titleEn: `Milestone 1 (${quarter} Month 1): Kickoff & Baseline Delivery`,
      quarterMonth: 1,
      dueDate: monthEndDates[0],
      deliverableTarget: '30% cumulative target pace',
      weightPercent: 30,
      status: 'PENDING',
      completionPercent: 0
    },
    {
      id: 'ms-m2',
      titleLo: `ໄລຍະທີ 2 (ເດືອນ 2 ຂອງ ${quarter}): ທົບທວນກາງໄຕມາດ & ຄວາມຄືບໜ້າ`,
      titleEn: `Milestone 2 (${quarter} Month 2): Mid-Quarter Checkpoint & Review`,
      quarterMonth: 2,
      dueDate: monthEndDates[1],
      deliverableTarget: '65% cumulative target pace',
      weightPercent: 30,
      status: 'PENDING',
      completionPercent: 0
    },
    {
      id: 'ms-m3',
      titleLo: `ໄລຍະທີ 3 (ເດືອນ 3 ຂອງ ${quarter}): ສົ່ງມອບຜົນງານຄົບຖ້ວນ 100%`,
      titleEn: `Milestone 3 (${quarter} Month 3): Final Quarterly Completion`,
      quarterMonth: 3,
      dueDate: monthEndDates[2],
      deliverableTarget: '100% quarterly target completion',
      weightPercent: 40,
      status: 'PENDING',
      completionPercent: 0
    }
  ];
}

export function buildDefaultMonthlyMilestones(
  fiscalYear: number,
  month: number
): KpiMilestoneItem[] {
  const { checkpointDates } = getMonthDateBounds(fiscalYear, month);
  const cycle = formatMonthlyCycleLabel(fiscalYear, month);
  return [
    {
      id: 'ms-w1',
      titleLo: `ໄລຍະຕົ້ນເດືອນ (${cycle}): ເປີດແຜນ ແລະ ເລີ່ມດຳເນີນວຽກ`,
      titleEn: `Early-Month Checkpoint (${cycle}): Kickoff & Initial Output`,
      quarterMonth: 1,
      dueDate: checkpointDates[0],
      deliverableTarget: '30% monthly target pace',
      weightPercent: 30,
      status: 'PENDING',
      completionPercent: 0
    },
    {
      id: 'ms-w2',
      titleLo: `ໄລຍະກາງເດືອນ (${cycle}): ທົບທວນຄວາມຄືບໜ້າ`,
      titleEn: `Mid-Month Checkpoint (${cycle}): Progress Review`,
      quarterMonth: 2,
      dueDate: checkpointDates[1],
      deliverableTarget: '65% monthly target pace',
      weightPercent: 30,
      status: 'PENDING',
      completionPercent: 0
    },
    {
      id: 'ms-w3',
      titleLo: `ທ້າຍເດືອນ (${cycle}): ສະຫຼຸບຜົນສຳເລັດຄົບ 100%`,
      titleEn: `Month-End Delivery (${cycle}): Final Monthly Completion`,
      quarterMonth: 3,
      dueDate: checkpointDates[2],
      deliverableTarget: '100% monthly target completion',
      weightPercent: 40,
      status: 'PENDING',
      completionPercent: 0
    }
  ];
}

/**
 * Normalizes weights across any list of weighted items (targets or milestones)
 * so total weight sums to strictly 100 using largest-remainder integer rounding.
 */
export function autoBalanceWeightedItems<T extends { weightPercent: number }>(
  items: T[],
  mode: 'PROPORTIONAL' | 'EQUAL' = 'PROPORTIONAL'
): T[] {
  if (items.length === 0) return [];
  if (items.length === 1) {
    return [{ ...items[0], weightPercent: 100 }];
  }

  const rawValues = items.map((item) => {
    const n = Number(item.weightPercent);
    return Number.isFinite(n) && n > 0 ? n : 0;
  });
  const rawSum = rawValues.reduce((a, b) => a + b, 0);
  const useEqual = mode === 'EQUAL' || rawSum <= 0;

  const exactShares = items.map((_, i) => (useEqual ? 100 / items.length : (rawValues[i] / rawSum) * 100));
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

  return items.map((item, idx) => ({
    ...item,
    weightPercent: floors[idx]
  }));
}

export function computeSingleTargetAttainment(target: QuantitativeKpiTargetItem): number {
  const tgt = Number(target.targetNumeric);
  const act = Number(target.actualNumeric ?? 0);
  const base = Number(target.baselineNumeric ?? 0);

  if (!Number.isFinite(tgt) || !Number.isFinite(act)) return 0;

  // Handle "lower is better" targets when baseline > target (e.g. error rate 5% -> 1%)
  if (Number.isFinite(base) && base > tgt) {
    if (act <= tgt) return 100;
    if (act >= base) return 0;
    const pct = ((base - act) / (base - tgt)) * 100;
    return Math.round(Math.max(0, Math.min(150, pct)) * 100) / 100;
  }

  if (tgt <= 0) {
    return act <= 0 ? 100 : 0;
  }
  const pct = (act / tgt) * 100;
  return Math.round(Math.max(0, Math.min(150, pct)) * 100) / 100;
}

export function computeEmployeeKpiProgress(
  targets: QuantitativeKpiTargetItem[],
  milestones: KpiMilestoneItem[]
): {
  overallAttainmentPercent: number;
  milestoneProgressPercent: number;
} {
  let attainmentSum = 0;
  targets.forEach((t) => {
    const pct = computeSingleTargetAttainment(t);
    const clampedForScore = Math.min(100, pct);
    attainmentSum += (clampedForScore * (Number(t.weightPercent) || 0)) / 100;
  });

  let milestoneSum = 0;
  milestones.forEach((ms) => {
    const rawPct =
      ms.status === 'ACHIEVED'
        ? 100
        : ms.status === 'MISSED'
        ? Math.min(Number(ms.completionPercent) || 0, 99)
        : Math.max(0, Math.min(100, Number(ms.completionPercent) || 0));
    milestoneSum += (rawPct * (Number(ms.weightPercent) || 0)) / 100;
  });

  return {
    overallAttainmentPercent: Math.round(attainmentSum * 100) / 100,
    milestoneProgressPercent: Math.round(milestoneSum * 100) / 100
  };
}

export interface EmployeeKpiTargetValidationResult {
  valid: boolean;
  totalTargetWeight: number;
  totalMilestoneWeight: number;
  errors: string[];
}

export function validateEmployeeKpiTargets(params: {
  employeeId: string;
  fiscalYear: number;
  quarter: KpiQuarter;
  targets: QuantitativeKpiTargetItem[];
  milestones: KpiMilestoneItem[];
  lang?: LanguageCode;
}): EmployeeKpiTargetValidationResult {
  const errors: string[] = [];
  const isLo = params.lang === 'lo';

  if (!params.employeeId || !params.employeeId.trim()) {
    errors.push(isLo ? 'ກະລຸນາເລືອກພະນັກງານ' : 'Please select an employee');
  }
  if (!Number.isFinite(params.fiscalYear) || params.fiscalYear < 2020 || params.fiscalYear > 2100) {
    errors.push(isLo ? 'ປີງົບປະມານຕ້ອງຢູ່ລະຫວ່າງ 2020 ຫາ 2100' : 'Fiscal year must be between 2020 and 2100');
  }
  if (!KPI_QUARTERS.includes(params.quarter)) {
    errors.push(isLo ? 'ກະລຸນາເລືອກໄຕມາດ Q1-Q4' : 'Quarter must be Q1, Q2, Q3, or Q4');
  }

  // Quantitative KPI Targets validation
  if (!Array.isArray(params.targets) || params.targets.length === 0) {
    errors.push(isLo ? 'ຕ້ອງກຳນົດເປົ້າໝາຍ KPI ເຊີງປະລິມານຢ່າງໜ້ອຍ 1 ຂໍ້' : 'At least one quantitative KPI target is required');
  } else if (params.targets.length > MAX_KPI_TARGET_ITEMS) {
    errors.push(
      isLo
        ? `ສາມາດກຳນົດເປົ້າໝາຍໄດ້ສູງສຸດ ${MAX_KPI_TARGET_ITEMS} ລາຍການ`
        : `Maximum of ${MAX_KPI_TARGET_ITEMS} quantitative targets allowed`
    );
  }

  const seenTargetIds = new Set<string>();
  params.targets.forEach((t, idx) => {
    const label = t.titleLo?.trim() || t.titleEn?.trim();
    if (!label) {
      errors.push(
        isLo ? `ເປົ້າໝາຍແຖວທີ ${idx + 1} ຕ້ອງລະບຸຊື່ຕົວຊີ້ວັດ` : `Target #${idx + 1} must have a title`
      );
    }
    if (seenTargetIds.has(t.id)) {
      errors.push(isLo ? `ພົບລະຫັດເປົ້າໝາຍຊ້ຳ (${t.id})` : `Duplicate target ID (${t.id})`);
    }
    seenTargetIds.add(t.id);

    if (!Number.isFinite(Number(t.targetNumeric)) || Number(t.targetNumeric) < 0) {
      errors.push(
        isLo
          ? `ຄ່າເປົ້າໝາຍເຊີງປະລິມານ "${label || `#${idx + 1}`}" ຕ້ອງເປັນຕົວເລກ >= 0`
          : `Quantitative target value for "${label || `#${idx + 1}`}" must be a non-negative number`
      );
    }
    if (!t.unit || !t.unit.trim()) {
      errors.push(
        isLo ? `ກະລຸນາລະບຸຫົວໜ່ວຍໃຫ້ "${label || `#${idx + 1}`}"` : `Unit is required for "${label || `#${idx + 1}`}"`
      );
    }
    const w = Number(t.weightPercent);
    if (!Number.isFinite(w) || w <= 0 || w > 100) {
      errors.push(
        isLo
          ? `ນ້ຳໜັກຂອງເປົ້າໝາຍ "${label || `#${idx + 1}`}" ຕ້ອງຢູ່ລະຫວ່າງ 1% ຫາ 100%`
          : `Target weight for "${label || `#${idx + 1}`}" must be between 1% and 100%`
      );
    }
  });

  const totalTargetWeight = computeTotalWeight(params.targets);
  if (params.targets.length > 0 && Math.abs(totalTargetWeight - 100) > 0.01) {
    errors.push(
      isLo
        ? `ຜົນລວມນ້ຳໜັກເປົ້າໝາຍ KPI ຕ້ອງເທົ່າກັບ 100% ພໍດີ (ປັດຈຸບັນ ${totalTargetWeight}%)`
        : `Quantitative target weights must sum to exactly 100% (currently ${totalTargetWeight}%)`
    );
  }

  // Quarterly Milestones validation
  if (!Array.isArray(params.milestones) || params.milestones.length === 0) {
    errors.push(isLo ? 'ຕ້ອງກຳນົດ Milestone ປະຈຳໄຕມາດຢ່າງໜ້ອຍ 1 ໄລຍະ' : 'At least one quarterly milestone is required');
  } else if (params.milestones.length > MAX_KPI_MILESTONES) {
    errors.push(
      isLo
        ? `ສາມາດກຳນົດ Milestone ໄດ້ສູງສຸດ ${MAX_KPI_MILESTONES} ໄລຍະ`
        : `Maximum of ${MAX_KPI_MILESTONES} milestones allowed`
    );
  }

  const seenMilestoneIds = new Set<string>();
  params.milestones.forEach((ms, idx) => {
    const label = ms.titleLo?.trim() || ms.titleEn?.trim();
    if (!label) {
      errors.push(
        isLo ? `Milestone ແຖວທີ ${idx + 1} ຕ້ອງລະບຸຊື່ຜົນສຳເລັດ` : `Milestone #${idx + 1} must have a title`
      );
    }
    if (seenMilestoneIds.has(ms.id)) {
      errors.push(isLo ? `ພົບລະຫັດ Milestone ຊ້ຳ (${ms.id})` : `Duplicate milestone ID (${ms.id})`);
    }
    seenMilestoneIds.add(ms.id);

    if (!ms.dueDate || !/^\d{4}-\d{2}-\d{2}$/.test(ms.dueDate.trim())) {
      errors.push(
        isLo
          ? `Milestone "${label || `#${idx + 1}`}" ຕ້ອງລະບຸວັນກຳນົດສົ່ງ (YYYY-MM-DD)`
          : `Milestone "${label || `#${idx + 1}`}" requires a valid due date`
      );
    }
    const w = Number(ms.weightPercent);
    if (!Number.isFinite(w) || w <= 0 || w > 100) {
      errors.push(
        isLo
          ? `ນ້ຳໜັກ Milestone "${label || `#${idx + 1}`}" ຕ້ອງຢູ່ລະຫວ່າງ 1% ຫາ 100%`
          : `Milestone weight for "${label || `#${idx + 1}`}" must be between 1% and 100%`
      );
    }
  });

  const totalMilestoneWeight = computeTotalWeight(params.milestones);
  if (params.milestones.length > 0 && Math.abs(totalMilestoneWeight - 100) > 0.01) {
    errors.push(
      isLo
        ? `ຜົນລວມນ້ຳໜັກ Milestone ຕ້ອງເທົ່າກັບ 100% ພໍດີ (ປັດຈຸບັນ ${totalMilestoneWeight}%)`
        : `Milestone weights must sum to exactly 100% (currently ${totalMilestoneWeight}%)`
    );
  }

  return {
    valid: errors.length === 0,
    totalTargetWeight,
    totalMilestoneWeight,
    errors
  };
}

export function sanitizeEmployeeKpiTargetPayload(params: {
  id: string;
  departmentId: string;
  employeeId: string;
  linkedUserId?: string;
  fiscalYear: number;
  quarter: KpiQuarter;
  cycleLabel?: string;
  targets: QuantitativeKpiTargetItem[];
  milestones: KpiMilestoneItem[];
  status: EmployeeKpiTargetStatus;
  notes?: string;
  actorUid: string;
  existing?: EmployeeKpiTargetRecord;
  nowIso?: string;
}): EmployeeKpiTargetRecord {
  const now = params.nowIso || new Date().toISOString();
  const safeYear = Math.trunc(params.fiscalYear);

  const cleanTargets: QuantitativeKpiTargetItem[] = params.targets
    .slice(0, MAX_KPI_TARGET_ITEMS)
    .map((t, idx) => {
      const cleanId = (t.id || `tgt-${idx + 1}`).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48) || `tgt-${idx + 1}`;
      const cleanLo = (t.titleLo || t.titleEn || `Target ${idx + 1}`).trim().slice(0, 140);
      const cleanEn = (t.titleEn || t.titleLo || `Target ${idx + 1}`).trim().slice(0, 140);
      const item: QuantitativeKpiTargetItem = {
        id: cleanId,
        titleLo: cleanLo,
        titleEn: cleanEn,
        category: (t.category || 'OPERATIONS') as KpiMetricCategory,
        targetNumeric: Math.round((Number(t.targetNumeric) || 0) * 100) / 100,
        actualNumeric: Math.round((Number(t.actualNumeric ?? 0) || 0) * 100) / 100,
        unit: (t.unit || '%').trim().slice(0, 24) || '%',
        weightPercent: Math.round((Number(t.weightPercent) || 0) * 100) / 100
      };
      if (t.baselineNumeric !== undefined && Number.isFinite(Number(t.baselineNumeric))) {
        item.baselineNumeric = Math.round(Number(t.baselineNumeric) * 100) / 100;
      }
      return item;
    });

  const cleanMilestones: KpiMilestoneItem[] = params.milestones
    .slice(0, MAX_KPI_MILESTONES)
    .map((ms, idx) => {
      const cleanId = (ms.id || `ms-${idx + 1}`).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48) || `ms-${idx + 1}`;
      const cleanLo = (ms.titleLo || ms.titleEn || `Milestone ${idx + 1}`).trim().slice(0, 160);
      const cleanEn = (ms.titleEn || ms.titleLo || `Milestone ${idx + 1}`).trim().slice(0, 160);
      const qMonth = ms.quarterMonth === 1 || ms.quarterMonth === 2 || ms.quarterMonth === 3 ? ms.quarterMonth : 1;
      const pct =
        ms.status === 'ACHIEVED'
          ? 100
          : Math.max(0, Math.min(100, Math.round((Number(ms.completionPercent) || 0) * 100) / 100));
      return {
        id: cleanId,
        titleLo: cleanLo,
        titleEn: cleanEn,
        quarterMonth: qMonth,
        dueDate: (ms.dueDate || now.slice(0, 10)).trim().slice(0, 16),
        deliverableTarget: (ms.deliverableTarget || '100% deliverable').trim().slice(0, 140),
        weightPercent: Math.round((Number(ms.weightPercent) || 0) * 100) / 100,
        status: ms.status || 'PENDING',
        completionPercent: pct
      };
    });

  const progress = computeEmployeeKpiProgress(cleanTargets, cleanMilestones);
  const resolvedCycleLabel = (
    params.cycleLabel?.trim() || formatCycleLabel(safeYear, params.quarter)
  ).slice(0, 32);

  const payload: EmployeeKpiTargetRecord = {
    id: params.id.slice(0, 64),
    organizationId: 'LHSE',
    departmentId: params.departmentId,
    employeeId: params.employeeId.slice(0, 64),
    fiscalYear: safeYear,
    quarter: params.quarter,
    cycleLabel: resolvedCycleLabel,
    targets: cleanTargets,
    totalTargetWeightPercent: computeTotalWeight(cleanTargets),
    milestones: cleanMilestones,
    totalMilestoneWeightPercent: computeTotalWeight(cleanMilestones),
    overallAttainmentPercent: progress.overallAttainmentPercent,
    milestoneProgressPercent: progress.milestoneProgressPercent,
    status: params.status || 'ASSIGNED',
    assignedBy: params.existing?.assignedBy || params.actorUid,
    createdAt: params.existing?.createdAt || now,
    createdBy: params.existing?.createdBy || params.actorUid,
    version: params.existing ? (params.existing.version || 1) + 1 : 1
  };

  if (params.linkedUserId && params.linkedUserId.trim()) {
    payload.linkedUserId = params.linkedUserId.trim().slice(0, 128);
  }
  if (params.notes && params.notes.trim()) {
    payload.notes = params.notes.trim().slice(0, 500);
  }
  if (params.status === 'COMPLETED') {
    payload.approvedBy = params.existing?.approvedBy || params.actorUid;
  }
  if (params.existing) {
    payload.updatedAt = now;
    payload.updatedBy = params.actorUid;
  }

  return payload;
}
