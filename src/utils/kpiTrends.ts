import { LHSE_CHART_COLORS } from '../components/charts/ModuleAnalyticsSection';
import type {
  KpiEvaluationRecord,
  LanguageCode,
  OrganizationalUnit
} from '../types/enterprise';

export interface NormalizedQuarterCycle {
  key: string; // e.g. '2026-Q1'
  label: string; // e.g. '2026 Q1'
  year: number;
  quarter: number; // 1..4
  sortOrder: number; // year * 4 + quarter
}

export interface DepartmentKpiSeriesMeta {
  departmentId: string;
  code: string;
  name: string;
  color: string;
  evalCount: number;
  approvedCount: number;
  latestScore: number | null;
  previousScore: number | null;
  delta: number | null;
  avgScore: number | null;
}

export interface KpiTrendQuarterPoint {
  quarterKey: string;
  quarterLabel: string;
  year: number;
  quarter: number;
  sortOrder: number;
  orgAvg: number | null;
  evalCount: number;
  [key: string]: string | number | null;
}

export interface DepartmentalKpiTrendResult {
  availableYears: number[];
  departmentSeries: DepartmentKpiSeriesMeta[];
  points: KpiTrendQuarterPoint[];
  summary: {
    totalEvaluations: number;
    finalApprovedCount: number;
    quarterCount: number;
    latestQuarterLabel: string | null;
    latestOrgAvg: number | null;
    orgQuarterDelta: number | null;
    topDepartmentCode: string | null;
    topDepartmentScore: number | null;
  };
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

function fallbackYearQuarterFromIso(iso?: string): { year: number; quarter: number } {
  if (iso) {
    const trimmed = iso.trim();
    const yMatch = trimmed.match(/^(\d{4})-(\d{2})/);
    if (yMatch) {
      const year = Number(yMatch[1]);
      const month = Number(yMatch[2]);
      if (year >= 2020 && year <= 2100 && month >= 1 && month <= 12) {
        return { year, quarter: Math.ceil(month / 3) };
      }
    }
    const parsed = new Date(trimmed);
    if (!Number.isNaN(parsed.getTime())) {
      const year = parsed.getUTCFullYear();
      const month = parsed.getUTCMonth() + 1;
      if (year >= 2020 && year <= 2100) {
        return { year, quarter: Math.ceil(month / 3) };
      }
    }
  }
  const now = new Date();
  return {
    year: now.getFullYear(),
    quarter: Math.ceil((now.getMonth() + 1) / 3)
  };
}

export function normalizeQuarterCycle(
  cycleLabel?: string,
  cycleType?: KpiEvaluationRecord['cycleType'],
  createdAt?: string
): NormalizedQuarterCycle {
  const raw = (cycleLabel || '').trim();
  const fallback = fallbackYearQuarterFromIso(createdAt);

  // Pattern 1: "2026-Q1", "2026 Q1", "2026Q1", "2026/Q1"
  const yearFirstQ = raw.match(/^(\d{4})[\s\-_/]?Q([1-4])$/i);
  if (yearFirstQ) {
    const year = Number(yearFirstQ[1]);
    const quarter = Number(yearFirstQ[2]);
    return {
      key: `${year}-Q${quarter}`,
      label: `${year} Q${quarter}`,
      year,
      quarter,
      sortOrder: year * 4 + quarter
    };
  }

  // Pattern 2: "Q1-2026", "Q1 2026", "Q1/2026"
  const qFirst = raw.match(/^Q([1-4])[\s\-_/]?(\d{4})$/i);
  if (qFirst) {
    const quarter = Number(qFirst[1]);
    const year = Number(qFirst[2]);
    return {
      key: `${year}-Q${quarter}`,
      label: `${year} Q${quarter}`,
      year,
      quarter,
      sortOrder: year * 4 + quarter
    };
  }

  // Pattern 3: Embedded "2026 ... Q2" or "Q2 ... 2026"
  const embeddedY = raw.match(/\b(20\d{2})\b/);
  const embeddedQ = raw.match(/\bQ([1-4])\b/i);
  if (embeddedQ) {
    const year = embeddedY ? Number(embeddedY[1]) : fallback.year;
    const quarter = Number(embeddedQ[1]);
    return {
      key: `${year}-Q${quarter}`,
      label: `${year} Q${quarter}`,
      year,
      quarter,
      sortOrder: year * 4 + quarter
    };
  }

  // Pattern 4: Year-Month ("2026-03", "2026/11") -> map to quarter
  const ymMatch = raw.match(/^(\d{4})[\-/](\d{1,2})(?:[\-/]\d{1,2})?$/);
  if (ymMatch) {
    const year = Number(ymMatch[1]);
    const month = Number(ymMatch[2]);
    if (month >= 1 && month <= 12) {
      const quarter = Math.ceil(month / 3);
      return {
        key: `${year}-Q${quarter}`,
        label: `${year} Q${quarter}`,
        year,
        quarter,
        sortOrder: year * 4 + quarter
      };
    }
  }

  // Pattern 5: Semiannual ("2026-H1", "H2 2026") -> Q2 / Q4
  const semiMatch = raw.match(/H([12])/i);
  if (semiMatch) {
    const year = embeddedY ? Number(embeddedY[1]) : fallback.year;
    const quarter = semiMatch[1] === '1' ? 2 : 4;
    return {
      key: `${year}-Q${quarter}`,
      label: `${year} Q${quarter}`,
      year,
      quarter,
      sortOrder: year * 4 + quarter
    };
  }

  // Pattern 6: Annual label ("2026" or cycleType === 'ANNUAL') -> Q4 of that year
  if (cycleType === 'ANNUAL' || /^\d{4}$/.test(raw)) {
    const year = embeddedY ? Number(embeddedY[1]) : fallback.year;
    return {
      key: `${year}-Q4`,
      label: `${year} Q4`,
      year,
      quarter: 4,
      sortOrder: year * 4 + 4
    };
  }

  return {
    key: `${fallback.year}-Q${fallback.quarter}`,
    label: `${fallback.year} Q${fallback.quarter}`,
    year: fallback.year,
    quarter: fallback.quarter,
    sortOrder: fallback.year * 4 + fallback.quarter
  };
}

export function buildDepartmentalKpiTrends(params: {
  units: OrganizationalUnit[];
  kpiEvaluations: KpiEvaluationRecord[];
  selectedDepartment?: string;
  selectedYear?: number | 'ALL';
  finalApprovedOnly?: boolean;
  lang?: LanguageCode;
}): DepartmentalKpiTrendResult {
  const {
    units,
    kpiEvaluations,
    selectedDepartment = 'ALL',
    selectedYear = 'ALL',
    finalApprovedOnly = false,
    lang = 'lo'
  } = params;

  // Build department catalog from active organizational units + any depts appearing in evaluations
  const deptMetaMap = new Map<string, { departmentId: string; code: string; name: string }>();
  for (const u of units) {
    if (u.status === 'ARCHIVED') continue;
    const deptId = u.departmentId || u.id;
    deptMetaMap.set(deptId, {
      departmentId: deptId,
      code: u.code || deptId,
      name: lang === 'en' ? u.nameEn || u.nameLo || deptId : u.nameLo || u.nameEn || deptId
    });
  }

  const yearSet = new Set<number>();
  const normalizedRecords: Array<{
    rec: KpiEvaluationRecord;
    cycle: NormalizedQuarterCycle;
    score: number;
  }> = [];

  for (const rec of kpiEvaluations) {
    if (finalApprovedOnly && rec.status !== 'FINAL_APPROVED') continue;
    if (!finalApprovedOnly && rec.status === 'DRAFT') continue;
    const score = Number(rec.weightedScore);
    if (!Number.isFinite(score)) continue;

    const cycle = normalizeQuarterCycle(rec.cycleLabel, rec.cycleType, rec.createdAt);
    yearSet.add(cycle.year);

    const deptId = (rec.departmentId || '').trim();
    if (!deptId) continue;
    if (selectedDepartment !== 'ALL' && deptId !== selectedDepartment) continue;

    if (!deptMetaMap.has(deptId)) {
      deptMetaMap.set(deptId, {
        departmentId: deptId,
        code: deptId,
        name: deptId
      });
    }

    normalizedRecords.push({ rec, cycle, score });
  }

  const availableYears = Array.from(yearSet).sort((a, b) => b - a);

  const scopedRecords =
    selectedYear === 'ALL'
      ? normalizedRecords
      : normalizedRecords.filter((item) => item.cycle.year === selectedYear);

  // Group by quarter -> department -> { sum, count }
  const quarterBuckets = new Map<
    string,
    {
      cycle: NormalizedQuarterCycle;
      orgSum: number;
      orgCount: number;
      byDept: Map<string, { sum: number; count: number; approvedCount: number }>;
    }
  >();

  const deptTotals = new Map<
    string,
    { sum: number; count: number; approvedCount: number }
  >();

  for (const { rec, cycle, score } of scopedRecords) {
    let qBucket = quarterBuckets.get(cycle.key);
    if (!qBucket) {
      qBucket = {
        cycle,
        orgSum: 0,
        orgCount: 0,
        byDept: new Map()
      };
      quarterBuckets.set(cycle.key, qBucket);
    }

    qBucket.orgSum += score;
    qBucket.orgCount += 1;

    const dCur = qBucket.byDept.get(rec.departmentId) || {
      sum: 0,
      count: 0,
      approvedCount: 0
    };
    dCur.sum += score;
    dCur.count += 1;
    if (rec.status === 'FINAL_APPROVED') dCur.approvedCount += 1;
    qBucket.byDept.set(rec.departmentId, dCur);

    const totalCur = deptTotals.get(rec.departmentId) || {
      sum: 0,
      count: 0,
      approvedCount: 0
    };
    totalCur.sum += score;
    totalCur.count += 1;
    if (rec.status === 'FINAL_APPROVED') totalCur.approvedCount += 1;
    deptTotals.set(rec.departmentId, totalCur);
  }

  const sortedQuarters = Array.from(quarterBuckets.values()).sort(
    (a, b) => a.cycle.sortOrder - b.cycle.sortOrder
  );

  // Order departments stably (matching units order first, then alphabetical)
  const unitOrder = new Map<string, number>();
  units.forEach((u, idx) => unitOrder.set(u.departmentId || u.id, idx));

  const activeDeptIds = Array.from(deptTotals.keys()).sort((a, b) => {
    const idxA = unitOrder.has(a) ? (unitOrder.get(a) as number) : 999;
    const idxB = unitOrder.has(b) ? (unitOrder.get(b) as number) : 999;
    if (idxA !== idxB) return idxA - idxB;
    return a.localeCompare(b);
  });

  const points: KpiTrendQuarterPoint[] = sortedQuarters.map((qb) => {
    const point: KpiTrendQuarterPoint = {
      quarterKey: qb.cycle.key,
      quarterLabel: qb.cycle.label,
      year: qb.cycle.year,
      quarter: qb.cycle.quarter,
      sortOrder: qb.cycle.sortOrder,
      orgAvg: qb.orgCount > 0 ? round1(qb.orgSum / qb.orgCount) : null,
      evalCount: qb.orgCount
    };

    for (const deptId of activeDeptIds) {
      const cell = qb.byDept.get(deptId);
      if (cell && cell.count > 0) {
        point[deptId] = round1(cell.sum / cell.count);
        point[`count_${deptId}`] = cell.count;
      } else {
        point[deptId] = null;
        point[`count_${deptId}`] = 0;
      }
    }

    return point;
  });

  const departmentSeries: DepartmentKpiSeriesMeta[] = activeDeptIds.map((deptId, idx) => {
    const meta = deptMetaMap.get(deptId) || {
      departmentId: deptId,
      code: deptId,
      name: deptId
    };
    const totals = deptTotals.get(deptId) || { sum: 0, count: 0, approvedCount: 0 };

    // Find latest and immediately prior quarter scores for this department
    const deptPoints = points
      .map((p) => p[deptId])
      .filter((v): v is number => typeof v === 'number');
    const latestScore = deptPoints.length > 0 ? deptPoints[deptPoints.length - 1] : null;
    const previousScore =
      deptPoints.length > 1 ? deptPoints[deptPoints.length - 2] : null;
    const delta =
      latestScore !== null && previousScore !== null
        ? round1(latestScore - previousScore)
        : null;

    return {
      departmentId: deptId,
      code: meta.code,
      name: meta.name,
      color: LHSE_CHART_COLORS[idx % LHSE_CHART_COLORS.length],
      evalCount: totals.count,
      approvedCount: totals.approvedCount,
      latestScore,
      previousScore,
      delta,
      avgScore: totals.count > 0 ? round1(totals.sum / totals.count) : null
    };
  });

  const latestPoint = points.length > 0 ? points[points.length - 1] : null;
  const prevPoint = points.length > 1 ? points[points.length - 2] : null;
  const latestOrgAvg = latestPoint ? latestPoint.orgAvg : null;
  const orgQuarterDelta =
    latestPoint?.orgAvg !== null &&
    latestPoint?.orgAvg !== undefined &&
    prevPoint?.orgAvg !== null &&
    prevPoint?.orgAvg !== undefined
      ? round1(latestPoint.orgAvg - prevPoint.orgAvg)
      : null;

  const rankedByLatest = [...departmentSeries]
    .filter((d) => d.latestScore !== null)
    .sort((a, b) => (b.latestScore ?? 0) - (a.latestScore ?? 0));

  const topDept = rankedByLatest[0] || null;

  return {
    availableYears,
    departmentSeries,
    points,
    summary: {
      totalEvaluations: scopedRecords.length,
      finalApprovedCount: scopedRecords.filter(
        (r) => r.rec.status === 'FINAL_APPROVED'
      ).length,
      quarterCount: points.length,
      latestQuarterLabel: latestPoint ? latestPoint.quarterLabel : null,
      latestOrgAvg,
      orgQuarterDelta,
      topDepartmentCode: topDept ? topDept.code : null,
      topDepartmentScore: topDept ? topDept.latestScore : null
    }
  };
}
