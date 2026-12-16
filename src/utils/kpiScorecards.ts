import { buildDepartmentalKpiTrends } from './kpiTrends';
import type {
  KpiEvaluationRecord,
  LanguageCode,
  OrganizationalUnit
} from '../types/enterprise';

export type KpiScoreStatus =
  | 'EXCELLENT'
  | 'ON_TARGET'
  | 'NEEDS_ATTENTION'
  | 'CRITICAL'
  | 'NO_DATA';

export interface DepartmentKpiScorecard {
  departmentId: string;
  code: string;
  name: string;
  latestScore: number | null;
  previousScore: number | null;
  delta: number | null;
  avgScore: number | null;
  fillPercent: number;
  status: KpiScoreStatus;
  evalCount: number;
  approvedCount: number;
  approvedRatePct: number;
  latestCycleLabel: string | null;
}

export interface KpiScorecardsSummary {
  overallScore: number | null;
  fillPercent: number;
  status: KpiScoreStatus;
  delta: number | null;
  totalEvaluations: number;
  approvedCount: number;
  approvedRatePct: number;
  latestCycleLabel: string | null;
  excellentCount: number;
  onTargetCount: number;
  attentionCount: number;
}

export interface KpiScorecardsResult {
  summary: KpiScorecardsSummary;
  scorecards: DepartmentKpiScorecard[];
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

export function clampScorePct(score: number | null | undefined): number {
  if (score === null || score === undefined || !Number.isFinite(score)) {
    return 0;
  }
  return round1(Math.max(0, Math.min(100, score)));
}

export function classifyKpiScore(score: number | null | undefined): KpiScoreStatus {
  if (score === null || score === undefined || !Number.isFinite(score)) {
    return 'NO_DATA';
  }
  if (score >= 85) return 'EXCELLENT';
  if (score >= 75) return 'ON_TARGET';
  if (score >= 60) return 'NEEDS_ATTENTION';
  return 'CRITICAL';
}

export function buildKpiEvaluationScorecards(params: {
  units: OrganizationalUnit[];
  kpiEvaluations: KpiEvaluationRecord[];
  selectedDepartment?: string;
  finalApprovedOnly?: boolean;
  includeUnratedUnits?: boolean;
  lang?: LanguageCode;
}): KpiScorecardsResult {
  const {
    units,
    kpiEvaluations,
    selectedDepartment = 'ALL',
    finalApprovedOnly = false,
    includeUnratedUnits = false,
    lang = 'lo'
  } = params;

  const trends = buildDepartmentalKpiTrends({
    units,
    kpiEvaluations,
    selectedDepartment,
    selectedYear: 'ALL',
    finalApprovedOnly,
    lang
  });

  // Determine the latest quarter label where each department recorded a score
  const latestCycleByDept = new Map<string, string>();
  for (const pt of trends.points) {
    for (const series of trends.departmentSeries) {
      if (typeof pt[series.departmentId] === 'number') {
        latestCycleByDept.set(series.departmentId, pt.quarterLabel);
      }
    }
  }

  const ratedScorecards: DepartmentKpiScorecard[] = trends.departmentSeries
    .map((series) => {
      const score = series.latestScore ?? series.avgScore;
      const approvedRatePct =
        series.evalCount > 0
          ? round1((series.approvedCount / series.evalCount) * 100)
          : 0;
      return {
        departmentId: series.departmentId,
        code: series.code,
        name: series.name,
        latestScore: score,
        previousScore: series.previousScore,
        delta: series.delta,
        avgScore: series.avgScore,
        fillPercent: clampScorePct(score),
        status: classifyKpiScore(score),
        evalCount: series.evalCount,
        approvedCount: series.approvedCount,
        approvedRatePct,
        latestCycleLabel:
          latestCycleByDept.get(series.departmentId) ||
          trends.summary.latestQuarterLabel
      };
    })
    .sort((a, b) => (b.latestScore ?? -1) - (a.latestScore ?? -1));

  const scorecards: DepartmentKpiScorecard[] = [...ratedScorecards];

  if (includeUnratedUnits) {
    const ratedIds = new Set(ratedScorecards.map((s) => s.departmentId));
    const activeUnits = units.filter((u) => {
      if (u.status === 'ARCHIVED') return false;
      const deptId = u.departmentId || u.id;
      if (selectedDepartment !== 'ALL' && deptId !== selectedDepartment) return false;
      return !ratedIds.has(deptId);
    });

    for (const u of activeUnits) {
      const deptId = u.departmentId || u.id;
      scorecards.push({
        departmentId: deptId,
        code: u.code || deptId,
        name: lang === 'en' ? u.nameEn || u.nameLo || deptId : u.nameLo || u.nameEn || deptId,
        latestScore: null,
        previousScore: null,
        delta: null,
        avgScore: null,
        fillPercent: 0,
        status: 'NO_DATA',
        evalCount: 0,
        approvedCount: 0,
        approvedRatePct: 0,
        latestCycleLabel: null
      });
    }
  }

  const totalEvaluations = trends.summary.totalEvaluations;
  const approvedCount = trends.summary.finalApprovedCount;
  const approvedRatePct =
    totalEvaluations > 0 ? round1((approvedCount / totalEvaluations) * 100) : 0;

  const overallScore = trends.summary.latestOrgAvg;
  const excellentCount = ratedScorecards.filter((s) => s.status === 'EXCELLENT').length;
  const onTargetCount = ratedScorecards.filter((s) => s.status === 'ON_TARGET').length;
  const attentionCount = ratedScorecards.filter(
    (s) => s.status === 'NEEDS_ATTENTION' || s.status === 'CRITICAL'
  ).length;

  return {
    summary: {
      overallScore,
      fillPercent: clampScorePct(overallScore),
      status: classifyKpiScore(overallScore),
      delta: trends.summary.orgQuarterDelta,
      totalEvaluations,
      approvedCount,
      approvedRatePct,
      latestCycleLabel: trends.summary.latestQuarterLabel,
      excellentCount,
      onTargetCount,
      attentionCount
    },
    scorecards
  };
}
