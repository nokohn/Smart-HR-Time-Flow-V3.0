import { formatDepartmentCode, formatVientianeDate } from '../services/firestoreService';
import { translateStatus } from './laoLabels';
import { classifyKpiScore, type KpiScoreStatus } from './kpiScorecards';
import {
  buildDepartmentalKpiTrends,
  normalizeQuarterCycle,
  type DepartmentalKpiTrendResult,
  type NormalizedQuarterCycle
} from './kpiTrends';
import type {
  EmployeeRecord,
  KpiEvaluationRecord,
  LanguageCode,
  OrganizationalUnit
} from '../types/enterprise';

export type KpiQuarterFilter = 'ALL' | 'Q1' | 'Q2' | 'Q3' | 'Q4';
export type KpiAnalyticsStatusMode = 'ALL_ACTIVE' | 'FINAL_APPROVED';

export interface KpiReportFilterParams {
  kpiEvaluations: KpiEvaluationRecord[];
  employees: EmployeeRecord[];
  units: OrganizationalUnit[];
  selectedDepartment?: string;
  yearFilter?: number | 'ALL';
  quarterFilter?: KpiQuarterFilter;
  statusMode?: KpiAnalyticsStatusMode;
  lang?: LanguageCode;
}

export interface KpiReportSummaryMetrics {
  totalEvaluations: number;
  finalApprovedCount: number;
  approvalRatePct: number;
  avgScore: number | null;
  medianScore: number | null;
  minScore: number | null;
  maxScore: number | null;
  latestQuarterLabel: string | null;
  latestQuarterAvg: number | null;
  qoqDelta: number | null;
  excellentCount: number;
  onTargetCount: number;
  attentionCount: number;
  criticalCount: number;
  targetAttainmentPct: number;
  evaluatedStaffCount: number;
  activeHeadcount: number;
  coveragePct: number;
  avgSelfScore: number | null;
  avgSupervisorScore: number | null;
  supervisorVariance: number | null;
}

export interface KpiQuarterlyTierPoint {
  quarterKey: string;
  quarterLabel: string;
  year: number;
  quarter: number;
  sortOrder: number;
  avgScore: number | null;
  qoqDelta: number | null;
  evalCount: number;
  approvedCount: number;
  excellentCount: number;
  onTargetCount: number;
  attentionCount: number;
  criticalCount: number;
  targetBenchmark: number;
}

export interface KpiDepartmentQuarterMatrixRow {
  departmentId: string;
  code: string;
  name: string;
  activeStaff: number;
  evaluatedStaff: number;
  coveragePct: number;
  evalCount: number;
  approvedCount: number;
  approvalRatePct: number;
  quarterScores: Record<string, number | null>;
  quarterCounts: Record<string, number>;
  latestScore: number | null;
  previousScore: number | null;
  qoqDelta: number | null;
  overallAvg: number | null;
  status: KpiScoreStatus;
}

export interface KpiIndicatorBenchmarkRow {
  indicatorKey: string;
  indicatorName: string;
  evalCount: number;
  avgWeightPercent: number;
  avgSelfScore: number;
  avgSupervisorScore: number;
  variance: number;
  attainmentGapFrom80: number;
}

export interface KpiEvaluationLedgerRow {
  record: KpiEvaluationRecord;
  employeeName: string;
  employeeCode: string;
  positionTitle: string;
  departmentCode: string;
  departmentName: string;
  quarterKey: string;
  quarterLabel: string;
  avgSelfScore: number | null;
  avgSupervisorScore: number | null;
  variance: number | null;
  tierStatus: KpiScoreStatus;
}

export interface KpiReportAnalyticsResult {
  availableYears: number[];
  quarterColumns: Array<{ key: string; label: string; year: number; quarter: number }>;
  summary: KpiReportSummaryMetrics;
  quarterlyTrendAndTiers: KpiQuarterlyTierPoint[];
  departmentalTrends: DepartmentalKpiTrendResult;
  departmentMatrix: KpiDepartmentQuarterMatrixRow[];
  indicatorBenchmarks: KpiIndicatorBenchmarkRow[];
  ledgerRows: KpiEvaluationLedgerRow[];
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function computeMedian(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return round1(sorted[mid]);
  }
  return round1((sorted[mid - 1] + sorted[mid]) / 2);
}

function normalizeIndicatorKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

function quarterFilterToNumber(quarterFilter: KpiQuarterFilter): number | null {
  if (quarterFilter === 'Q1') return 1;
  if (quarterFilter === 'Q2') return 2;
  if (quarterFilter === 'Q3') return 3;
  if (quarterFilter === 'Q4') return 4;
  return null;
}

function computeEvaluationIndicatorAverages(rec: KpiEvaluationRecord): {
  avgSelfScore: number | null;
  avgSupervisorScore: number | null;
} {
  const items = Array.isArray(rec.indicators) ? rec.indicators : [];
  if (items.length === 0) {
    return { avgSelfScore: null, avgSupervisorScore: null };
  }

  let weightSum = 0;
  let weightedSelf = 0;
  let weightedSup = 0;
  let simpleSelf = 0;
  let simpleSup = 0;
  let validCount = 0;

  for (const ind of items) {
    const selfVal = Number(ind.selfScore);
    const supVal = Number(ind.supervisorScore);
    const weight = Number(ind.weightPercent);
    if (!Number.isFinite(selfVal) && !Number.isFinite(supVal)) continue;

    const safeSelf = Number.isFinite(selfVal) ? selfVal : 0;
    const safeSup = Number.isFinite(supVal) ? supVal : 0;
    const safeWeight = Number.isFinite(weight) && weight > 0 ? weight : 0;

    weightSum += safeWeight;
    weightedSelf += safeSelf * safeWeight;
    weightedSup += safeSup * safeWeight;
    simpleSelf += safeSelf;
    simpleSup += safeSup;
    validCount += 1;
  }

  if (validCount === 0) {
    return { avgSelfScore: null, avgSupervisorScore: null };
  }

  if (weightSum > 0) {
    return {
      avgSelfScore: round1(weightedSelf / weightSum),
      avgSupervisorScore: round1(weightedSup / weightSum)
    };
  }

  return {
    avgSelfScore: round1(simpleSelf / validCount),
    avgSupervisorScore: round1(simpleSup / validCount)
  };
}

export function buildKpiReportAnalytics(params: KpiReportFilterParams): KpiReportAnalyticsResult {
  const {
    kpiEvaluations,
    employees,
    units,
    selectedDepartment = 'ALL',
    yearFilter = 'ALL',
    quarterFilter = 'ALL',
    statusMode = 'ALL_ACTIVE',
    lang = 'lo'
  } = params;

  const targetQuarterNum = quarterFilterToNumber(quarterFilter);

  const unitMetaMap = new Map<string, { code: string; name: string; order: number }>();
  units.forEach((u, idx) => {
    if (u.status === 'ARCHIVED') return;
    const deptId = u.departmentId || u.id;
    unitMetaMap.set(deptId, {
      code: formatDepartmentCode(u.code || deptId),
      name: lang === 'en' ? u.nameEn || u.nameLo || deptId : u.nameLo || u.nameEn || deptId,
      order: idx
    });
  });

  const employeeMap = new Map<string, EmployeeRecord>(employees.map((e) => [e.id, e]));

  // Active headcount scoped by department
  const activeHeadcountByDept = new Map<string, number>();
  let totalActiveHeadcount = 0;
  for (const emp of employees) {
    if (emp.status === 'ARCHIVED' || emp.status === 'INACTIVE') continue;
    if (
      emp.employmentStatus === 'RESIGNED' ||
      emp.employmentStatus === 'RETIRED' ||
      emp.employmentStatus === 'TERMINATED'
    ) {
      continue;
    }
    const deptId = (emp.departmentId || '').trim();
    if (!deptId) continue;
    if (selectedDepartment !== 'ALL' && deptId !== selectedDepartment) continue;
    activeHeadcountByDept.set(deptId, (activeHeadcountByDept.get(deptId) || 0) + 1);
    totalActiveHeadcount += 1;
  }

  // First pass: collect available years (respecting statusMode & department) & normalize
  const yearSet = new Set<number>();
  const normalizedAll: Array<{
    rec: KpiEvaluationRecord;
    cycle: NormalizedQuarterCycle;
    score: number;
  }> = [];

  for (const rec of kpiEvaluations) {
    if (statusMode === 'FINAL_APPROVED' && rec.status !== 'FINAL_APPROVED') continue;
    if (statusMode === 'ALL_ACTIVE' && rec.status === 'DRAFT') continue;
    const score = Number(rec.weightedScore);
    if (!Number.isFinite(score)) continue;
    const deptId = (rec.departmentId || '').trim();
    if (!deptId) continue;
    if (selectedDepartment !== 'ALL' && deptId !== selectedDepartment) continue;

    const cycle = normalizeQuarterCycle(rec.cycleLabel, rec.cycleType, rec.createdAt);
    yearSet.add(cycle.year);
    normalizedAll.push({ rec, cycle, score });
  }

  const availableYears = Array.from(yearSet).sort((a, b) => b - a);

  const filtered = normalizedAll.filter(({ cycle }) => {
    if (yearFilter !== 'ALL' && cycle.year !== yearFilter) return false;
    if (targetQuarterNum !== null && cycle.quarter !== targetQuarterNum) return false;
    return true;
  });

  // Build departmental multi-line trend on filtered evaluations
  const departmentalTrends = buildDepartmentalKpiTrends({
    units,
    kpiEvaluations: filtered.map((f) => f.rec),
    selectedDepartment,
    selectedYear: yearFilter,
    finalApprovedOnly: statusMode === 'FINAL_APPROVED',
    lang
  });

  // Aggregate quarterly tiers & summary stats
  const quarterBuckets = new Map<
    string,
    {
      cycle: NormalizedQuarterCycle;
      sumScore: number;
      evalCount: number;
      approvedCount: number;
      excellentCount: number;
      onTargetCount: number;
      attentionCount: number;
      criticalCount: number;
      byDept: Map<string, { sum: number; count: number; approvedCount: number }>;
    }
  >();

  const deptTotals = new Map<
    string,
    { sum: number; count: number; approvedCount: number; empIds: Set<string> }
  >();

  const indicatorAgg = new Map<
    string,
    {
      displayName: string;
      count: number;
      weightSum: number;
      selfSum: number;
      supSum: number;
    }
  >();

  const allScores: number[] = [];
  const evaluatedStaffIds = new Set<string>();
  let finalApprovedCount = 0;
  let excellentCount = 0;
  let onTargetCount = 0;
  let attentionCount = 0;
  let criticalCount = 0;
  let selfSumTotal = 0;
  let selfCountTotal = 0;
  let supSumTotal = 0;
  let supCountTotal = 0;

  const ledgerRows: KpiEvaluationLedgerRow[] = [];

  for (const { rec, cycle, score } of filtered) {
    allScores.push(score);
    if (rec.employeeId) evaluatedStaffIds.add(rec.employeeId);
    if (rec.status === 'FINAL_APPROVED') finalApprovedCount += 1;

    const tier = classifyKpiScore(score);
    if (tier === 'EXCELLENT') excellentCount += 1;
    else if (tier === 'ON_TARGET') onTargetCount += 1;
    else if (tier === 'NEEDS_ATTENTION') attentionCount += 1;
    else if (tier === 'CRITICAL') criticalCount += 1;

    let qb = quarterBuckets.get(cycle.key);
    if (!qb) {
      qb = {
        cycle,
        sumScore: 0,
        evalCount: 0,
        approvedCount: 0,
        excellentCount: 0,
        onTargetCount: 0,
        attentionCount: 0,
        criticalCount: 0,
        byDept: new Map()
      };
      quarterBuckets.set(cycle.key, qb);
    }

    qb.sumScore += score;
    qb.evalCount += 1;
    if (rec.status === 'FINAL_APPROVED') qb.approvedCount += 1;
    if (tier === 'EXCELLENT') qb.excellentCount += 1;
    else if (tier === 'ON_TARGET') qb.onTargetCount += 1;
    else if (tier === 'NEEDS_ATTENTION') qb.attentionCount += 1;
    else if (tier === 'CRITICAL') qb.criticalCount += 1;

    const deptCell = qb.byDept.get(rec.departmentId) || { sum: 0, count: 0, approvedCount: 0 };
    deptCell.sum += score;
    deptCell.count += 1;
    if (rec.status === 'FINAL_APPROVED') deptCell.approvedCount += 1;
    qb.byDept.set(rec.departmentId, deptCell);

    const dt = deptTotals.get(rec.departmentId) || {
      sum: 0,
      count: 0,
      approvedCount: 0,
      empIds: new Set<string>()
    };
    dt.sum += score;
    dt.count += 1;
    if (rec.status === 'FINAL_APPROVED') dt.approvedCount += 1;
    if (rec.employeeId) dt.empIds.add(rec.employeeId);
    deptTotals.set(rec.departmentId, dt);

    // Indicators aggregation
    if (Array.isArray(rec.indicators)) {
      for (const ind of rec.indicators) {
        const rawName = (ind.name || '').trim();
        if (!rawName) continue;
        const key = normalizeIndicatorKey(rawName);
        const weight = Number(ind.weightPercent) || 0;
        const selfScore = Number(ind.selfScore);
        const supScore = Number(ind.supervisorScore);
        const safeSelf = Number.isFinite(selfScore) ? selfScore : 0;
        const safeSup = Number.isFinite(supScore) ? supScore : 0;

        const cur = indicatorAgg.get(key) || {
          displayName: rawName,
          count: 0,
          weightSum: 0,
          selfSum: 0,
          supSum: 0
        };
        cur.count += 1;
        cur.weightSum += weight;
        cur.selfSum += safeSelf;
        cur.supSum += safeSup;
        indicatorAgg.set(key, cur);
      }
    }

    const { avgSelfScore: evalSelf, avgSupervisorScore: evalSup } =
      computeEvaluationIndicatorAverages(rec);
    if (evalSelf !== null) {
      selfSumTotal += evalSelf;
      selfCountTotal += 1;
    }
    if (evalSup !== null) {
      supSumTotal += evalSup;
      supCountTotal += 1;
    }

    const emp = employeeMap.get(rec.employeeId);
    const unitMeta = unitMetaMap.get(rec.departmentId);
    const deptCode = unitMeta?.code || formatDepartmentCode(rec.departmentId);
    const deptName = unitMeta?.name || deptCode;

    ledgerRows.push({
      record: rec,
      employeeName: emp
        ? lang === 'en'
          ? emp.fullNameEn || emp.fullNameLo || emp.employeeCode
          : emp.fullNameLo || emp.fullNameEn || emp.employeeCode
        : rec.employeeId,
      employeeCode: emp?.employeeCode || rec.employeeId,
      positionTitle: emp?.jobPositionTitle || '—',
      departmentCode: deptCode,
      departmentName: deptName,
      quarterKey: cycle.key,
      quarterLabel: cycle.label,
      avgSelfScore: evalSelf,
      avgSupervisorScore: evalSup,
      variance:
        evalSelf !== null && evalSup !== null ? round1(evalSup - evalSelf) : null,
      tierStatus: tier
    });
  }

  // Sort quarters chronologically
  const sortedQuarterBuckets = Array.from(quarterBuckets.values()).sort(
    (a, b) => a.cycle.sortOrder - b.cycle.sortOrder
  );

  const quarterColumns = sortedQuarterBuckets.map((qb) => ({
    key: qb.cycle.key,
    label: qb.cycle.label,
    year: qb.cycle.year,
    quarter: qb.cycle.quarter
  }));

  const quarterlyTrendAndTiers: KpiQuarterlyTierPoint[] = sortedQuarterBuckets.map(
    (qb, index) => {
      const avgScore = qb.evalCount > 0 ? round1(qb.sumScore / qb.evalCount) : null;
      const prevBucket = index > 0 ? sortedQuarterBuckets[index - 1] : null;
      const prevAvg =
        prevBucket && prevBucket.evalCount > 0
          ? round1(prevBucket.sumScore / prevBucket.evalCount)
          : null;
      const qoqDelta =
        avgScore !== null && prevAvg !== null ? round1(avgScore - prevAvg) : null;

      return {
        quarterKey: qb.cycle.key,
        quarterLabel: qb.cycle.label,
        year: qb.cycle.year,
        quarter: qb.cycle.quarter,
        sortOrder: qb.cycle.sortOrder,
        avgScore,
        qoqDelta,
        evalCount: qb.evalCount,
        approvedCount: qb.approvedCount,
        excellentCount: qb.excellentCount,
        onTargetCount: qb.onTargetCount,
        attentionCount: qb.attentionCount,
        criticalCount: qb.criticalCount,
        targetBenchmark: 80
      };
    }
  );

  // Build department quarterly matrix
  const deptIdsSet = new Set<string>([
    ...Array.from(deptTotals.keys()),
    ...(selectedDepartment === 'ALL'
      ? Array.from(unitMetaMap.keys())
      : unitMetaMap.has(selectedDepartment)
      ? [selectedDepartment]
      : [])
  ]);

  const departmentMatrix: KpiDepartmentQuarterMatrixRow[] = Array.from(deptIdsSet)
    .map((deptId) => {
      const meta = unitMetaMap.get(deptId) || {
        code: formatDepartmentCode(deptId),
        name: formatDepartmentCode(deptId),
        order: 999
      };
      const totals = deptTotals.get(deptId) || {
        sum: 0,
        count: 0,
        approvedCount: 0,
        empIds: new Set<string>()
      };
      const activeStaff = activeHeadcountByDept.get(deptId) || 0;
      const evaluatedStaff = totals.empIds.size;
      const coveragePct =
        activeStaff > 0 ? round1(Math.min(100, (evaluatedStaff / activeStaff) * 100)) : 0;

      const quarterScores: Record<string, number | null> = {};
      const quarterCounts: Record<string, number> = {};
      const nonNullScores: number[] = [];

      for (const qb of sortedQuarterBuckets) {
        const cell = qb.byDept.get(deptId);
        if (cell && cell.count > 0) {
          const val = round1(cell.sum / cell.count);
          quarterScores[qb.cycle.key] = val;
          quarterCounts[qb.cycle.key] = cell.count;
          nonNullScores.push(val);
        } else {
          quarterScores[qb.cycle.key] = null;
          quarterCounts[qb.cycle.key] = 0;
        }
      }

      const latestScore =
        nonNullScores.length > 0 ? nonNullScores[nonNullScores.length - 1] : null;
      const previousScore =
        nonNullScores.length > 1 ? nonNullScores[nonNullScores.length - 2] : null;
      const qoqDelta =
        latestScore !== null && previousScore !== null
          ? round1(latestScore - previousScore)
          : null;
      const overallAvg = totals.count > 0 ? round1(totals.sum / totals.count) : null;
      const approvalRatePct =
        totals.count > 0 ? round1((totals.approvedCount / totals.count) * 100) : 0;

      return {
        departmentId: deptId,
        code: meta.code,
        name: meta.name,
        activeStaff,
        evaluatedStaff,
        coveragePct,
        evalCount: totals.count,
        approvedCount: totals.approvedCount,
        approvalRatePct,
        quarterScores,
        quarterCounts,
        latestScore,
        previousScore,
        qoqDelta,
        overallAvg,
        status: classifyKpiScore(latestScore ?? overallAvg)
      };
    })
    .filter((row) => row.evalCount > 0 || row.activeStaff > 0)
    .sort((a, b) => {
      if ((b.latestScore ?? -1) !== (a.latestScore ?? -1)) {
        return (b.latestScore ?? -1) - (a.latestScore ?? -1);
      }
      return b.evalCount - a.evalCount;
    });

  // Indicator benchmarks sorted by supervisor score desc
  const indicatorBenchmarks: KpiIndicatorBenchmarkRow[] = Array.from(indicatorAgg.entries())
    .map(([indicatorKey, agg]) => {
      const avgWeightPercent = round1(agg.weightSum / agg.count);
      const avgSelfScore = round1(agg.selfSum / agg.count);
      const avgSupervisorScore = round1(agg.supSum / agg.count);
      return {
        indicatorKey,
        indicatorName: agg.displayName,
        evalCount: agg.count,
        avgWeightPercent,
        avgSelfScore,
        avgSupervisorScore,
        variance: round1(avgSupervisorScore - avgSelfScore),
        attainmentGapFrom80: round1(avgSupervisorScore - 80)
      };
    })
    .sort((a, b) => b.avgSupervisorScore - a.avgSupervisorScore);

  // Sort ledger rows newest cycle first, then highest score
  ledgerRows.sort((a, b) => {
    const qCmp = b.quarterKey.localeCompare(a.quarterKey);
    if (qCmp !== 0) return qCmp;
    return (b.record.weightedScore || 0) - (a.record.weightedScore || 0);
  });

  const totalEvaluations = filtered.length;
  const avgScore =
    totalEvaluations > 0
      ? round1(allScores.reduce((acc, s) => acc + s, 0) / totalEvaluations)
      : null;
  const medianScore = computeMedian(allScores);
  const minScore = totalEvaluations > 0 ? round1(Math.min(...allScores)) : null;
  const maxScore = totalEvaluations > 0 ? round1(Math.max(...allScores)) : null;

  const latestQuarter =
    quarterlyTrendAndTiers.length > 0
      ? quarterlyTrendAndTiers[quarterlyTrendAndTiers.length - 1]
      : null;

  const approvalRatePct =
    totalEvaluations > 0 ? round1((finalApprovedCount / totalEvaluations) * 100) : 0;
  const targetAttainmentPct =
    totalEvaluations > 0
      ? round1(((excellentCount + onTargetCount) / totalEvaluations) * 100)
      : 0;
  const coveragePct =
    totalActiveHeadcount > 0
      ? round1(Math.min(100, (evaluatedStaffIds.size / totalActiveHeadcount) * 100))
      : 0;

  const avgSelfScore =
    selfCountTotal > 0 ? round1(selfSumTotal / selfCountTotal) : null;
  const avgSupervisorScore =
    supCountTotal > 0 ? round1(supSumTotal / supCountTotal) : null;
  const supervisorVariance =
    avgSelfScore !== null && avgSupervisorScore !== null
      ? round1(avgSupervisorScore - avgSelfScore)
      : null;

  return {
    availableYears,
    quarterColumns,
    summary: {
      totalEvaluations,
      finalApprovedCount,
      approvalRatePct,
      avgScore,
      medianScore,
      minScore,
      maxScore,
      latestQuarterLabel: latestQuarter ? latestQuarter.quarterLabel : null,
      latestQuarterAvg: latestQuarter ? latestQuarter.avgScore : null,
      qoqDelta: latestQuarter ? latestQuarter.qoqDelta : null,
      excellentCount,
      onTargetCount,
      attentionCount,
      criticalCount,
      targetAttainmentPct,
      evaluatedStaffCount: evaluatedStaffIds.size,
      activeHeadcount: totalActiveHeadcount,
      coveragePct,
      avgSelfScore,
      avgSupervisorScore,
      supervisorVariance
    },
    quarterlyTrendAndTiers,
    departmentalTrends,
    departmentMatrix,
    indicatorBenchmarks,
    ledgerRows
  };
}

export function formatKpiTierLabel(status: KpiScoreStatus, lang: LanguageCode): string {
  const isLo = lang === 'lo';
  switch (status) {
    case 'EXCELLENT':
      return isLo ? 'ດີເລີດ (≥85)' : 'Excellent (≥85)';
    case 'ON_TARGET':
      return isLo ? 'ຕາມເປົ້າໝາຍ (75–84)' : 'On Target (75–84)';
    case 'NEEDS_ATTENTION':
      return isLo ? 'ຕ້ອງຕິດຕາມ (60–74)' : 'Needs Attention (60–74)';
    case 'CRITICAL':
      return isLo ? 'ຕ່ຳກວ່າເກນ (<60)' : 'Critical (<60)';
    default:
      return isLo ? 'ບໍ່ມີຂໍ້ມູນ' : 'No Data';
  }
}

export function buildQuarterlyKpiTrendCsvExport(params: {
  analytics: KpiReportAnalyticsResult;
  lang: LanguageCode;
  yearFilter: number | 'ALL';
  quarterFilter: KpiQuarterFilter;
  selectedDepartment: string;
}): {
  filename: string;
  headers: string[];
  rows: Array<Array<string | number>>;
} {
  const { analytics, lang, yearFilter, quarterFilter, selectedDepartment } = params;
  const isLo = lang === 'lo';

  const quarterHeaders = analytics.quarterColumns.map((q) => q.label);
  const headers = isLo
    ? [
        'ລະຫັດພະແນກ',
        'ຊື່ພະແນກ',
        'ພະນັກງານປະຕິບັດການ',
        'ປະເມີນແລ້ວ (ຄົນ)',
        'ຄວາມຄອບຄຸມ (%)',
        'ຈຳນວນໃບປະເມີນ',
        'ອະນຸມັດສົມບູນ (%)',
        ...quarterHeaders,
        'ຄະແນນຫຼ້າສຸດ',
        'ປ່ຽນແປງ QoQ',
        'ຄະແນນສະເລ່ຍລວມ',
        'ລະດັບຜົນງານ'
      ]
    : [
        'Department Code',
        'Department Name',
        'Active Staff',
        'Evaluated Staff',
        'Coverage (%)',
        'Evaluations',
        'Approval Rate (%)',
        ...quarterHeaders,
        'Latest Score',
        'QoQ Delta',
        'Overall Avg',
        'Tier Standing'
      ];

  const rows: Array<Array<string | number>> = analytics.departmentMatrix.map((row) => [
    row.code,
    row.name,
    row.activeStaff,
    row.evaluatedStaff,
    row.coveragePct,
    row.evalCount,
    row.approvalRatePct,
    ...analytics.quarterColumns.map((q) =>
      row.quarterScores[q.key] !== null && row.quarterScores[q.key] !== undefined
        ? (row.quarterScores[q.key] as number)
        : '-'
    ),
    row.latestScore !== null ? row.latestScore : '-',
    row.qoqDelta !== null ? `${row.qoqDelta >= 0 ? '+' : ''}${row.qoqDelta}` : '-',
    row.overallAvg !== null ? row.overallAvg : '-',
    formatKpiTierLabel(row.status, lang)
  ]);

  const deptSlug = (selectedDepartment || 'all').toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const yearSlug = yearFilter === 'ALL' ? 'all-years' : String(yearFilter);
  const qSlug = quarterFilter.toLowerCase();

  return {
    filename: `lhse-kpi-quarterly-trend-${deptSlug}-${yearSlug}-${qSlug}.csv`,
    headers,
    rows
  };
}

export function buildIndicatorBenchmarksCsvExport(params: {
  analytics: KpiReportAnalyticsResult;
  lang: LanguageCode;
  yearFilter: number | 'ALL';
}): {
  filename: string;
  headers: string[];
  rows: Array<Array<string | number>>;
} {
  const { analytics, lang, yearFilter } = params;
  const isLo = lang === 'lo';

  const headers = isLo
    ? [
        'ຕົວຊີ້ວັດຜົນງານ (KPI Indicator)',
        'ຈຳນວນການປະເມີນ',
        'ນ້ຳໜັກສະເລ່ຍ (%)',
        'ຄະແນນປະເມີນຕົນເອງສະເລ່ຍ',
        'ຄະແນນຫົວໜ້າປະເມີນສະເລ່ຍ',
        'ສ່ວນຕ່າງ (ຫົວໜ້າ - ຕົນເອງ)',
        'ທຽບເກນມາດຕະຖານ 80 ຄະແນນ'
      ]
    : [
        'KPI Indicator',
        'Evaluation Count',
        'Avg Weight (%)',
        'Avg Self Score',
        'Avg Supervisor Score',
        'Variance (Sup - Self)',
        'Gap vs 80-pt Target'
      ];

  const rows: Array<Array<string | number>> = analytics.indicatorBenchmarks.map((ind) => [
    ind.indicatorName,
    ind.evalCount,
    ind.avgWeightPercent,
    ind.avgSelfScore,
    ind.avgSupervisorScore,
    `${ind.variance >= 0 ? '+' : ''}${ind.variance}`,
    `${ind.attainmentGapFrom80 >= 0 ? '+' : ''}${ind.attainmentGapFrom80}`
  ]);

  const yearSlug = yearFilter === 'ALL' ? 'all-years' : String(yearFilter);
  return {
    filename: `lhse-kpi-indicator-benchmarks-${yearSlug}.csv`,
    headers,
    rows
  };
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildQuarterlyKpiPrintHtml(params: {
  analytics: KpiReportAnalyticsResult;
  lang: LanguageCode;
  yearFilter: number | 'ALL';
  quarterFilter: KpiQuarterFilter;
  statusMode: KpiAnalyticsStatusMode;
  departmentLabel: string;
  generatedBy: string;
  generatedAtIso?: string;
}): string {
  const {
    analytics,
    lang,
    yearFilter,
    quarterFilter,
    statusMode,
    departmentLabel,
    generatedBy,
    generatedAtIso = new Date().toISOString()
  } = params;
  const isLo = lang === 'lo';
  const s = analytics.summary;

  const title = isLo
    ? 'ບົດລາຍງານວິເຄາະ KPI ຂັ້ນສູງ ແລະ ທ່າອ່ຽງຜົນງານປະຈຳໄຕມາດ'
    : 'Advanced KPI Analytics & Quarterly Performance Trend Report';
  const orgTitle = isLo
    ? 'ລັດວິສາຫະກິດຖືຮຸ້ນລາວ (LHSE)'
    : 'Lao State Enterprise Holding (LHSE)';

  const filterDesc = isLo
    ? `ຂອບເຂດ: ${departmentLabel} · ປີ: ${yearFilter === 'ALL' ? 'ທັງໝົດ' : yearFilter} · ໄຕມາດ: ${quarterFilter === 'ALL' ? 'ທັງໝົດ' : quarterFilter} · ສະຖານະ: ${statusMode === 'FINAL_APPROVED' ? 'ອະນຸມັດສົມບູນເທົ່ານັ້ນ' : 'ທຸກສະຖານະທີ່ສົ່ງປະເມີນ'}`
    : `Scope: ${departmentLabel} · Year: ${yearFilter === 'ALL' ? 'All' : yearFilter} · Quarter: ${quarterFilter} · Status: ${statusMode === 'FINAL_APPROVED' ? 'Final Approved Only' : 'All Submitted & Reviewed'}`;

  const qHeadersHtml = analytics.quarterColumns
    .map((q) => `<th class="num">${escapeHtml(q.label)}</th>`)
    .join('');

  const matrixRowsHtml = analytics.departmentMatrix
    .map((row) => {
      const qCells = analytics.quarterColumns
        .map((q) => {
          const val = row.quarterScores[q.key];
          return `<td class="num">${val !== null && val !== undefined ? escapeHtml(val) : '—'}</td>`;
        })
        .join('');
      const deltaStr =
        row.qoqDelta !== null
          ? `${row.qoqDelta >= 0 ? '+' : ''}${row.qoqDelta}`
          : '—';
      return `
        <tr>
          <td class="mono"><strong>${escapeHtml(row.code)}</strong></td>
          <td>${escapeHtml(row.name)}</td>
          <td class="num">${escapeHtml(row.evaluatedStaff)}/${escapeHtml(row.activeStaff)} (${escapeHtml(row.coveragePct)}%)</td>
          <td class="num">${escapeHtml(row.evalCount)}</td>
          <td class="num">${escapeHtml(row.approvalRatePct)}%</td>
          ${qCells}
          <td class="num"><strong>${row.latestScore !== null ? escapeHtml(row.latestScore) : '—'}</strong></td>
          <td class="num">${escapeHtml(deltaStr)}</td>
          <td>${escapeHtml(formatKpiTierLabel(row.status, lang))}</td>
        </tr>
      `;
    })
    .join('');

  const indicatorRowsHtml = analytics.indicatorBenchmarks
    .slice(0, 12)
    .map(
      (ind) => `
      <tr>
        <td>${escapeHtml(ind.indicatorName)}</td>
        <td class="num">${escapeHtml(ind.evalCount)}</td>
        <td class="num">${escapeHtml(ind.avgWeightPercent)}%</td>
        <td class="num">${escapeHtml(ind.avgSelfScore)}</td>
        <td class="num"><strong>${escapeHtml(ind.avgSupervisorScore)}</strong></td>
        <td class="num">${ind.variance >= 0 ? '+' : ''}${escapeHtml(ind.variance)}</td>
        <td class="num">${ind.attainmentGapFrom80 >= 0 ? '+' : ''}${escapeHtml(ind.attainmentGapFrom80)}</td>
      </tr>
    `
    )
    .join('');

  const quarterlyRowsHtml = analytics.quarterlyTrendAndTiers
    .map(
      (q) => `
      <tr>
        <td><strong>${escapeHtml(q.quarterLabel)}</strong></td>
        <td class="num">${q.avgScore !== null ? escapeHtml(q.avgScore) : '—'}</td>
        <td class="num">${q.qoqDelta !== null ? `${q.qoqDelta >= 0 ? '+' : ''}${escapeHtml(q.qoqDelta)}` : '—'}</td>
        <td class="num">${escapeHtml(q.evalCount)}</td>
        <td class="num">${escapeHtml(q.approvedCount)}</td>
        <td class="num">${escapeHtml(q.excellentCount)}</td>
        <td class="num">${escapeHtml(q.onTargetCount)}</td>
        <td class="num">${escapeHtml(q.attentionCount)}</td>
        <td class="num">${escapeHtml(q.criticalCount)}</td>
      </tr>
    `
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="${lang}">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(title)}</title>
<style>
  @page { size: A4 landscape; margin: 12mm; }
  * { box-sizing: border-box; }
  body { font-family: 'Phetsarath OT', 'Phetsarath', 'Plus Jakarta Sans', Arial, sans-serif; color: #0F172A; margin: 0; font-size: 11px; line-height: 1.5; }
  .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0B2447; padding-bottom: 10px; margin-bottom: 14px; }
  .org { font-size: 11px; font-weight: 700; color: #0755AD; text-transform: uppercase; letter-spacing: 0.4px; }
  h1 { margin: 2px 0 4px; font-size: 17px; color: #0B2447; }
  .meta { font-size: 10px; color: #475569; }
  .kpis { display: grid; grid-template-columns: repeat(5, 1fr); gap: 8px; margin-bottom: 14px; }
  .kpi { border: 1px solid #CBD5E1; border-top: 2px solid #0755AD; border-radius: 5px; padding: 8px 10px; background: #F8FAFC; }
  .kpi-label { font-size: 9.5px; font-weight: 700; color: #475569; }
  .kpi-val { font-size: 16px; font-weight: 700; color: #0B2447; font-variant-numeric: tabular-nums; margin-top: 2px; }
  .kpi-sub { font-size: 9.5px; color: #475569; font-variant-numeric: tabular-nums; }
  h2 { font-size: 12.5px; color: #0B2447; margin: 14px 0 6px; border-bottom: 1px solid #E2E8F0; padding-bottom: 3px; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 10px; font-size: 10px; }
  th, td { border: 1px solid #CBD5E1; padding: 5px 7px; text-align: left; }
  th { background: #F1F5F9; color: #0B2447; font-weight: 700; }
  .num { text-align: right; font-variant-numeric: tabular-nums; }
  .mono { font-variant-numeric: tabular-nums; }
  .footer { margin-top: 14px; border-top: 1px solid #CBD5E1; padding-top: 6px; display: flex; justify-content: space-between; font-size: 9.5px; color: #64748B; }
</style>
</head>
<body>
  <div class="header">
    <div>
      <div class="org">${escapeHtml(orgTitle)}</div>
      <h1>${escapeHtml(title)}</h1>
      <div class="meta">${escapeHtml(filterDesc)}</div>
    </div>
    <div style="text-align:right" class="meta">
      <div>${isLo ? 'ສ້າງລາຍງານໂດຍ' : 'Prepared by'}: <strong>${escapeHtml(generatedBy)}</strong></div>
      <div>${escapeHtml(formatVientianeDate(generatedAtIso))} (UTC+7)</div>
    </div>
  </div>

  <div class="kpis">
    <div class="kpi">
      <div class="kpi-label">${isLo ? 'ຄະແນນສະເລ່ຍລວມ' : 'Weighted Avg Score'}</div>
      <div class="kpi-val">${s.avgScore !== null ? escapeHtml(s.avgScore) : '—'}</div>
      <div class="kpi-sub">${isLo ? 'ມັດທະຍະຖານ' : 'Median'}: ${s.medianScore ?? '—'} · ${isLo ? 'ຊ່ວງ' : 'Range'}: ${s.minScore ?? '—'}–${s.maxScore ?? '—'}</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">${isLo ? 'ອັດຕາຜ່ານເປົ້າໝາຍ (≥75)' : 'Target Attainment (≥75)'}</div>
      <div class="kpi-val">${escapeHtml(s.targetAttainmentPct)}%</div>
      <div class="kpi-sub">${escapeHtml(s.excellentCount + s.onTargetCount)} / ${escapeHtml(s.totalEvaluations)} ${isLo ? 'ໃບປະເມີນ' : 'evals'}</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">${isLo ? 'ຄວາມຄືບໜ້າອະນຸມັດສົມບູນ' : 'Final Approval Rate'}</div>
      <div class="kpi-val">${escapeHtml(s.approvalRatePct)}%</div>
      <div class="kpi-sub">${escapeHtml(s.finalApprovedCount)} / ${escapeHtml(s.totalEvaluations)} ${isLo ? 'ອະນຸມັດແລ້ວ' : 'approved'}</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">${isLo ? 'ຄວາມຄອບຄຸມພະນັກງານ' : 'Staff Coverage'}</div>
      <div class="kpi-val">${escapeHtml(s.coveragePct)}%</div>
      <div class="kpi-sub">${escapeHtml(s.evaluatedStaffCount)} / ${escapeHtml(s.activeHeadcount)} ${isLo ? 'ຄົນ' : 'staff'}</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">${isLo ? 'ຫຼ້າສຸດ & ປ່ຽນແປງ QoQ' : 'Latest & QoQ Delta'}</div>
      <div class="kpi-val">${s.latestQuarterAvg !== null ? escapeHtml(s.latestQuarterAvg) : '—'}</div>
      <div class="kpi-sub">${escapeHtml(s.latestQuarterLabel || '—')} · ${s.qoqDelta !== null ? `${s.qoqDelta >= 0 ? '+' : ''}${escapeHtml(s.qoqDelta)}` : '—'}</div>
    </div>
  </div>

  <h2>${isLo ? '1. ຕາຕະລາງປຽບທຽບຜົນງານປະຈຳໄຕມາດແຍກຕາມພະແນກ' : '1. Departmental Quarterly Performance Matrix'}</h2>
  <table>
    <thead>
      <tr>
        <th>${isLo ? 'ລະຫັດ' : 'Code'}</th>
        <th>${isLo ? 'ພະແນກ' : 'Department'}</th>
        <th class="num">${isLo ? 'ຄວາມຄອບຄຸມ' : 'Coverage'}</th>
        <th class="num">${isLo ? 'ຈຳນວນ' : 'Evals'}</th>
        <th class="num">${isLo ? 'ອະນຸມັດ (%)' : 'Appr %'}</th>
        ${qHeadersHtml}
        <th class="num">${isLo ? 'ຫຼ້າສຸດ' : 'Latest'}</th>
        <th class="num">QoQ</th>
        <th>${isLo ? 'ລະດັບຜົນງານ' : 'Tier'}</th>
      </tr>
    </thead>
    <tbody>
      ${matrixRowsHtml || `<tr><td colspan="${8 + analytics.quarterColumns.length}">${escapeHtml(translateStatus('NO_DATA', lang))}</td></tr>`}
    </tbody>
  </table>

  <h2>${isLo ? '2. ການກະຈາຍຕົວຂອງລະດັບຜົນງານປະຈຳໄຕມາດ' : '2. Quarterly Tier Distribution Breakdown'}</h2>
  <table>
    <thead>
      <tr>
        <th>${isLo ? 'ໄຕມາດ' : 'Quarter'}</th>
        <th class="num">${isLo ? 'ສະເລ່ຍ' : 'Avg'}</th>
        <th class="num">QoQ</th>
        <th class="num">${isLo ? 'ທັງໝົດ' : 'Total'}</th>
        <th class="num">${isLo ? 'ອະນຸມັດແລ້ວ' : 'Approved'}</th>
        <th class="num">${isLo ? 'ດີເລີດ (≥85)' : 'Excellent'}</th>
        <th class="num">${isLo ? 'ຕາມເປົ້າ (75–84)' : 'On Target'}</th>
        <th class="num">${isLo ? 'ຕ້ອງຕິດຕາມ (60–74)' : 'Attention'}</th>
        <th class="num">${isLo ? 'ຕ່ຳກວ່າເກນ (<60)' : 'Critical'}</th>
      </tr>
    </thead>
    <tbody>
      ${quarterlyRowsHtml || `<tr><td colspan="9">—</td></tr>`}
    </tbody>
  </table>

  ${
    indicatorRowsHtml
      ? `
  <h2>${isLo ? '3. ການວິເຄາະຕາມຕົວຊີ້ວັດ (KPI Indicator Benchmarks)' : '3. KPI Indicator Performance Benchmarks'}</h2>
  <table>
    <thead>
      <tr>
        <th>${isLo ? 'ຕົວຊີ້ວັດ' : 'Indicator'}</th>
        <th class="num">${isLo ? 'ຈຳນວນ' : 'Count'}</th>
        <th class="num">${isLo ? 'ນ້ຳໜັກ (%)' : 'Weight %'}</th>
        <th class="num">${isLo ? 'ຕົນເອງປະເມີນ' : 'Self Avg'}</th>
        <th class="num">${isLo ? 'ຫົວໜ້າປະເມີນ' : 'Supervisor Avg'}</th>
        <th class="num">${isLo ? 'ສ່ວນຕ່າງ' : 'Variance'}</th>
        <th class="num">${isLo ? 'ທຽບເກນ 80' : 'vs 80 Target'}</th>
      </tr>
    </thead>
    <tbody>${indicatorRowsHtml}</tbody>
  </table>`
      : ''
  }

  <div class="footer">
    <span>${escapeHtml(orgTitle)} — Smart-HR-Time Flow V3.1</span>
    <span>${escapeHtml(formatVientianeDate(generatedAtIso))}</span>
  </div>
</body>
</html>`;
}
