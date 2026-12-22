import { classifyKpiScore, type KpiScoreStatus } from './kpiScorecards';
import { getCategoryMeta, getMetricDisplayName } from './kpiWeightConfig';
import type {
  EmployeeRecord,
  KpiEvaluationRecord,
  KpiMetricCategory,
  KpiMetricDefinition,
  LanguageCode
} from '../types/enterprise';

export interface WeightCategoryBreakdownItem {
  category: KpiMetricCategory;
  labelLo: string;
  labelEn: string;
  color: string;
  weightPercent: number;
  shareOfTotalPct: number;
  metricCount: number;
  metricNames: string[];
}

export interface WeightBreakdownSummary {
  totalWeightPercent: number;
  isBalanced: boolean;
  deltaFrom100: number;
  metricCount: number;
  categories: WeightCategoryBreakdownItem[];
}

export type PerformanceBandKey = Exclude<KpiScoreStatus, 'NO_DATA'>;

export interface PerformanceBandItem {
  band: PerformanceBandKey;
  labelLo: string;
  labelEn: string;
  rangeLabel: string;
  color: string;
  barClass: string;
  textClass: string;
  employeeCount: number;
  percentage: number;
}

export interface PerformanceDistributionSummary {
  totalEvaluations: number;
  uniqueEvaluatedEmployees: number;
  activeEmployeeCount: number;
  coveragePct: number;
  averageScore: number | null;
  targetAttainmentPct: number;
  bands: PerformanceBandItem[];
}

export interface KpiEvaluationSummaryWidgetData {
  weighting: WeightBreakdownSummary;
  distribution: PerformanceDistributionSummary;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

const BAND_DEFINITIONS: ReadonlyArray<{
  band: PerformanceBandKey;
  labelLo: string;
  labelEn: string;
  rangeLabel: string;
  color: string;
  barClass: string;
  textClass: string;
}> = [
  {
    band: 'EXCELLENT',
    labelLo: 'ດີເດັ່ນ',
    labelEn: 'Excellent',
    rangeLabel: '≥ 85',
    color: '#15966B',
    barClass: 'bg-[#15966B]',
    textClass: 'text-[#15966B] dark:text-emerald-400'
  },
  {
    band: 'ON_TARGET',
    labelLo: 'ໄດ້ຕາມເປົ້າໝາຍ',
    labelEn: 'On Target',
    rangeLabel: '75 – 84.9',
    color: '#0755AD',
    barClass: 'bg-[#0755AD]',
    textClass: 'text-[#0755AD] dark:text-sky-400'
  },
  {
    band: 'NEEDS_ATTENTION',
    labelLo: 'ຕ້ອງປັບປຸງ',
    labelEn: 'Needs Attention',
    rangeLabel: '60 – 74.9',
    color: '#D97706',
    barClass: 'bg-[#D97706]',
    textClass: 'text-[#D97706] dark:text-amber-400'
  },
  {
    band: 'CRITICAL',
    labelLo: 'ຕ່ຳກວ່າເກນ',
    labelEn: 'Below Target',
    rangeLabel: '< 60',
    color: '#D64545',
    barClass: 'bg-[#D64545]',
    textClass: 'text-[#D64545] dark:text-rose-400'
  }
];

export function computeWeightBreakdown(
  metrics: ReadonlyArray<KpiMetricDefinition>,
  lang: LanguageCode = 'lo'
): WeightBreakdownSummary {
  const safeMetrics = Array.isArray(metrics) ? metrics : [];
  const totalWeightPercent = round1(
    safeMetrics.reduce((sum, m) => sum + (Number.isFinite(m.weightPercent) ? Math.max(0, m.weightPercent) : 0), 0)
  );
  const deltaFrom100 = round1(totalWeightPercent - 100);
  const isBalanced = Math.abs(deltaFrom100) <= 0.1;

  const grouped = new Map<
    KpiMetricCategory,
    { weightPercent: number; metricCount: number; metricNames: string[] }
  >();

  for (const m of safeMetrics) {
    const w = Number.isFinite(m.weightPercent) ? Math.max(0, m.weightPercent) : 0;
    const existing = grouped.get(m.category) || { weightPercent: 0, metricCount: 0, metricNames: [] };
    existing.weightPercent = round1(existing.weightPercent + w);
    existing.metricCount += 1;
    existing.metricNames.push(getMetricDisplayName(m, lang));
    grouped.set(m.category, existing);
  }

  const categories: WeightCategoryBreakdownItem[] = Array.from(grouped.entries())
    .map(([category, info]) => {
      const meta = getCategoryMeta(category);
      const shareOfTotalPct =
        totalWeightPercent > 0 ? round1((info.weightPercent / totalWeightPercent) * 100) : 0;
      return {
        category,
        labelLo: meta.labelLo,
        labelEn: meta.labelEn,
        color: meta.color,
        weightPercent: info.weightPercent,
        shareOfTotalPct,
        metricCount: info.metricCount,
        metricNames: info.metricNames
      };
    })
    .sort((a, b) => b.weightPercent - a.weightPercent);

  return {
    totalWeightPercent,
    isBalanced,
    deltaFrom100,
    metricCount: safeMetrics.length,
    categories
  };
}

export function computePerformanceDistribution(
  evaluations: ReadonlyArray<KpiEvaluationRecord>,
  employees: ReadonlyArray<EmployeeRecord>
): PerformanceDistributionSummary {
  const safeEvals = Array.isArray(evaluations) ? evaluations : [];
  const activeEmployees = (Array.isArray(employees) ? employees : []).filter(
    (e) => e.status !== 'TERMINATED' && e.status !== 'RESIGNED'
  );

  // Aggregate per unique employee (average weightedScore when multiple cycles are in scope)
  const employeeScores = new Map<string, { sum: number; count: number }>();
  for (const ev of safeEvals) {
    if (!Number.isFinite(ev.weightedScore)) continue;
    const empKey = ev.employeeId || ev.id;
    const cur = employeeScores.get(empKey) || { sum: 0, count: 0 };
    cur.sum += ev.weightedScore;
    cur.count += 1;
    employeeScores.set(empKey, cur);
  }

  const counts: Record<PerformanceBandKey, number> = {
    EXCELLENT: 0,
    ON_TARGET: 0,
    NEEDS_ATTENTION: 0,
    CRITICAL: 0
  };

  let totalScoreSum = 0;
  for (const agg of employeeScores.values()) {
    const avg = agg.sum / agg.count;
    totalScoreSum += avg;
    const status = classifyKpiScore(avg);
    if (status !== 'NO_DATA') {
      counts[status] += 1;
    }
  }

  const uniqueEvaluatedEmployees = employeeScores.size;
  const activeEmployeeCount = activeEmployees.length;
  const coveragePct =
    activeEmployeeCount > 0
      ? round1(Math.min(100, (uniqueEvaluatedEmployees / activeEmployeeCount) * 100))
      : uniqueEvaluatedEmployees > 0
      ? 100
      : 0;

  const averageScore =
    uniqueEvaluatedEmployees > 0 ? round1(totalScoreSum / uniqueEvaluatedEmployees) : null;

  const onTargetOrAbove = counts.EXCELLENT + counts.ON_TARGET;
  const targetAttainmentPct =
    uniqueEvaluatedEmployees > 0 ? round1((onTargetOrAbove / uniqueEvaluatedEmployees) * 100) : 0;

  const bands: PerformanceBandItem[] = BAND_DEFINITIONS.map((def) => {
    const employeeCount = counts[def.band];
    const percentage =
      uniqueEvaluatedEmployees > 0 ? round1((employeeCount / uniqueEvaluatedEmployees) * 100) : 0;
    return {
      ...def,
      employeeCount,
      percentage
    };
  });

  return {
    totalEvaluations: safeEvals.length,
    uniqueEvaluatedEmployees,
    activeEmployeeCount,
    coveragePct,
    averageScore,
    targetAttainmentPct,
    bands
  };
}

export function buildKpiEvaluationSummaryWidgetData(params: {
  metrics: ReadonlyArray<KpiMetricDefinition>;
  evaluations: ReadonlyArray<KpiEvaluationRecord>;
  employees: ReadonlyArray<EmployeeRecord>;
  lang?: LanguageCode;
}): KpiEvaluationSummaryWidgetData {
  return {
    weighting: computeWeightBreakdown(params.metrics, params.lang ?? 'lo'),
    distribution: computePerformanceDistribution(params.evaluations, params.employees)
  };
}
