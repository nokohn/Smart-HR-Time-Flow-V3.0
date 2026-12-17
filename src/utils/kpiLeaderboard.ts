import type {
  EmployeeRecord,
  KpiEvaluationRecord,
  LanguageCode,
  OfficeRecord,
  OrganizationalUnit
} from '../types/enterprise';
import { formatDepartmentCode } from '../services/firestoreService';
import { matchesDepartmentScope, normalizeDepartmentKey } from './departmentScope';
import { normalizeQuarterCycle } from './kpiTrends';

export type KpiLeaderboardSortKey =
  | 'RANK'
  | 'IMPROVEMENT'
  | 'COVERAGE'
  | 'OFFICE'
  | 'SUBSIDIARY';

export type KpiLeaderboardQuarterFilter = 'ALL' | 'Q1' | 'Q2' | 'Q3' | 'Q4';

export type KpiLeaderboardTier =
  | 'TOP_PERFORMER'
  | 'EXCELLENT'
  | 'ON_TARGET'
  | 'NEEDS_ATTENTION'
  | 'CRITICAL'
  | 'UNRATED';

export interface KpiLeaderboardOfficeOption {
  officeId: string;
  officeCode: string;
  officeName: string;
  divisionCount: number;
  ratedCount: number;
}

export interface KpiLeaderboardSubsidiaryOption {
  subsidiaryId: string;
  subsidiaryCode: string;
  subsidiaryName: string;
  divisionCount: number;
  ratedCount: number;
}

export interface DepartmentKpiLeaderboardRow {
  rank: number | null; // 1-based rank among rated divisions in active scope; null if unrated
  previousRank: number | null;
  rankChange: number | null; // positive = moved up (e.g. +2), negative = moved down (-1), 0 = unchanged
  departmentId: string;
  departmentCode: string;
  departmentName: string;
  unitType: OrganizationalUnit['unitType'];
  officeId: string;
  officeCode: string;
  officeName: string;
  subsidiaryId: string;
  subsidiaryCode: string;
  subsidiaryName: string;
  score: number | null;
  previousScore: number | null;
  delta: number | null;
  vsOrgAvg: number | null;
  evalCount: number;
  approvedCount: number;
  approvedRatePct: number;
  activeHeadcount: number;
  evaluatedStaffCount: number;
  coveragePct: number;
  latestCycleLabel: string | null;
  tier: KpiLeaderboardTier;
}

export interface DepartmentalKpiLeaderboardResult {
  rows: DepartmentKpiLeaderboardRow[];
  topThree: DepartmentKpiLeaderboardRow[];
  availableCycles: string[];
  availableYears: number[];
  officeOptions: KpiLeaderboardOfficeOption[];
  subsidiaryOptions: KpiLeaderboardSubsidiaryOption[];
  activeCycle: string; // 'LATEST' | 'ALL_AVG' | specific normalized cycle e.g. '2026-Q4'
  activeYear: string; // 'ALL' | '2026' etc.
  activeQuarter: KpiLeaderboardQuarterFilter;
  activeOffice: string; // 'ALL' | officeId
  activeSubsidiary: string; // 'ALL' | subsidiaryId
  activeCycleDisplay: string;
  sortBy: KpiLeaderboardSortKey;
  finalApprovedOnly: boolean;
  summary: {
    orgAverageScore: number | null;
    ratedDivisionCount: number;
    totalDivisionCount: number;
    aboveTargetCount: number; // score >= 75
    excellentCount: number; // score >= 85
    totalEvaluations: number;
    approvedEvaluations: number;
    overallApprovalRatePct: number;
    topDivisionCode: string | null;
    topDivisionName: string | null;
    topDivisionScore: number | null;
    mostImprovedCode: string | null;
    mostImprovedDelta: number | null;
  };
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

export function classifyLeaderboardTier(
  score: number | null,
  rank: number | null
): KpiLeaderboardTier {
  if (score === null || !Number.isFinite(score)) return 'UNRATED';
  if (rank === 1 && score >= 80) return 'TOP_PERFORMER';
  if (score >= 85) return 'EXCELLENT';
  if (score >= 75) return 'ON_TARGET';
  if (score >= 60) return 'NEEDS_ATTENTION';
  return 'CRITICAL';
}

function isActiveEmployee(emp: EmployeeRecord): boolean {
  if (emp.employmentStatus === 'TERMINATED' || emp.employmentStatus === 'RESIGNED') return false;
  return emp.employmentStatus === 'ACTIVE' && emp.status === 'ACTIVE';
}

function compareScoreRowsForRank(
  a: { score: number; approvedRatePct: number; evalCount: number; departmentCode: string },
  b: { score: number; approvedRatePct: number; evalCount: number; departmentCode: string }
): number {
  if (b.score !== a.score) return b.score - a.score;
  if (b.approvedRatePct !== a.approvedRatePct) return b.approvedRatePct - a.approvedRatePct;
  if (b.evalCount !== a.evalCount) return b.evalCount - a.evalCount;
  return a.departmentCode.localeCompare(b.departmentCode);
}

function slugifyKey(raw: string): string {
  const cleaned = raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9\u0E80-\u0EFF]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned || 'HQ';
}

function deriveShortCode(name: string): string {
  const tokens = name
    .trim()
    .split(/[\s\-_/]+/)
    .filter(Boolean);
  if (tokens.length === 1) return tokens[0].slice(0, 8).toUpperCase();
  return tokens
    .slice(0, 3)
    .map((t) => t[0])
    .join('')
    .toUpperCase();
}

interface ResolvedOfficeInfo {
  officeId: string;
  officeCode: string;
  officeName: string;
}

interface ResolvedSubsidiaryInfo {
  subsidiaryId: string;
  subsidiaryCode: string;
  subsidiaryName: string;
}

function resolveDivisionOffice(params: {
  deptKey: string;
  departmentCode: string;
  officeLocation?: string;
  offices: ReadonlyArray<OfficeRecord>;
  lang: LanguageCode;
}): ResolvedOfficeInfo {
  const { deptKey, departmentCode, officeLocation, offices, lang } = params;
  const activeOffices = offices.filter((o) => o.status !== 'INACTIVE');

  const toInfo = (o: OfficeRecord): ResolvedOfficeInfo => ({
    officeId: o.id,
    officeCode: (o.code || o.id).toUpperCase(),
    officeName: lang === 'en' ? o.nameEn || o.nameLo || o.code : o.nameLo || o.nameEn || o.code
  });

  // 1. Direct departmentId match on an OfficeRecord (e.g. FLY-ASH -> off-flyash-hongsa)
  const directMatch = activeOffices.find(
    (o) => normalizeDepartmentKey(o.departmentId) === deptKey && o.id !== 'off-lhse-hq'
  );
  if (directMatch) return toInfo(directMatch);

  // 2. Keyword / name match from unit.officeLocation
  if (officeLocation && officeLocation.trim()) {
    const locLower = officeLocation.trim().toLowerCase();
    const isVteHq =
      locLower.includes('vientiane') ||
      locLower.includes('hq') ||
      locLower.includes('ວຽງຈັນ') ||
      locLower.includes('ສຳນັກງານໃຫຍ່');
    const isHongsa =
      locLower.includes('hongsa') ||
      locLower.includes('ຫົງສາ') ||
      locLower.includes('ຂີ້ເທົ່າລອຍ') ||
      locLower.includes('ໂພນຈັນ');

    const matched = activeOffices.find((o) => {
      const nLo = (o.nameLo || '').toLowerCase();
      const nEn = (o.nameEn || '').toLowerCase();
      const code = (o.code || '').toLowerCase();
      const addr = (o.address || '').toLowerCase();
      if (
        nLo === locLower ||
        nEn === locLower ||
        code === locLower ||
        (nLo && (nLo.includes(locLower) || locLower.includes(nLo))) ||
        (nEn && (nEn.includes(locLower) || locLower.includes(nEn))) ||
        (addr && (addr.includes(locLower) || locLower.includes(addr)))
      ) {
        return true;
      }
      if (isVteHq && (o.id === 'off-lhse-hq' || code === 'vte-hq' || nEn.includes('vientiane'))) {
        return true;
      }
      if (
        isHongsa &&
        (o.id === 'off-flyash-hongsa' || code === 'hgs-fa' || nEn.includes('hongsa') || nLo.includes('ຫົງສາ'))
      ) {
        return true;
      }
      return false;
    });
    if (matched) return toInfo(matched);

    // Non-HQ custom office location
    if (!isVteHq) {
      return {
        officeId: `LOC_${slugifyKey(officeLocation)}`,
        officeCode: deriveShortCode(officeLocation),
        officeName: officeLocation.trim()
      };
    }
  }

  // 3. Special LHSE Fly Ash Hongsa default if office record wasn't passed
  if (departmentCode === 'FLY-ASH' || deptKey === 'FLY-ASH') {
    const hongsaOffice = activeOffices.find(
      (o) =>
        o.id === 'off-flyash-hongsa' ||
        (o.code || '').toUpperCase() === 'HGS-FA' ||
        (o.nameEn || '').toLowerCase().includes('hongsa')
    );
    if (hongsaOffice) return toInfo(hongsaOffice);
    return {
      officeId: 'off-flyash-hongsa',
      officeCode: 'HGS-FA',
      officeName:
        lang === 'en'
          ? 'LHSE Hongsa Fly Ash Business Office'
          : 'ສຳນັກງານທຸລະກິດຂີ້ເທົ່າລອຍຫົງສາ LHSE'
    };
  }

  // 4. Default to Vientiane Capital HQ
  const hqOffice =
    activeOffices.find(
      (o) =>
        o.id === 'off-lhse-hq' ||
        (o.code || '').toUpperCase() === 'VTE-HQ' ||
        (o.nameEn || '').toLowerCase().includes('hq')
    ) || activeOffices[0];

  if (hqOffice) return toInfo(hqOffice);

  return {
    officeId: 'off-lhse-hq',
    officeCode: 'VTE-HQ',
    officeName:
      lang === 'en'
        ? 'LHSE Vientiane Capital HQ'
        : 'ສຳນັກງານໃຫຍ່ ລັດວິສາຫະກິດຖືຮຸ້ນລາວ (LHSE)'
  };
}

function resolveDivisionSubsidiary(params: {
  unit?: OrganizationalUnit;
  departmentCode: string;
  unitType: OrganizationalUnit['unitType'];
  unitById: Map<string, OrganizationalUnit>;
  lang: LanguageCode;
}): ResolvedSubsidiaryInfo {
  const { unit, departmentCode, unitType, unitById, lang } = params;
  const codeUpper = departmentCode.toUpperCase();
  const combinedName = `${unit?.code || ''} ${unit?.nameEn || ''} ${unit?.nameLo || ''}`.toLowerCase();

  // 1. Explicit non-LHSE subsidiary organizationId
  if (unit?.organizationId && unit.organizationId.trim() && unit.organizationId.toUpperCase() !== 'LHSE') {
    const orgCode = unit.organizationId.trim().toUpperCase();
    return {
      subsidiaryId: `SUB_${slugifyKey(orgCode)}`,
      subsidiaryCode: orgCode,
      subsidiaryName: orgCode
    };
  }

  // 2. Explicit subsidiary/venture parent unit (excluding BOD/LHSE root)
  if (unit?.parentUnitId) {
    const parentUpper = unit.parentUnitId.trim().toUpperCase();
    if (parentUpper && parentUpper !== 'BOD' && parentUpper !== 'LHSE') {
      const parentUnit = unitById.get(unit.parentUnitId);
      if (parentUnit) {
        const pCode = formatDepartmentCode(parentUnit.code || parentUnit.id);
        return {
          subsidiaryId: `SUB_${slugifyKey(pCode)}`,
          subsidiaryCode: pCode,
          subsidiaryName:
            lang === 'en'
              ? parentUnit.nameEn || parentUnit.nameLo || pCode
              : parentUnit.nameLo || parentUnit.nameEn || pCode
        };
      }
    }
  }

  // 3. Executive Management Board
  if (unitType === 'EXECUTIVE_MANAGEMENT' || codeUpper === 'BOD') {
    return {
      subsidiaryId: 'ENTITY_EXECUTIVE',
      subsidiaryCode: 'LHSE-EXEC',
      subsidiaryName:
        lang === 'en' ? 'LHSE Executive Management' : 'ຄະນະອຳນວຍການ LHSE'
    };
  }

  // 4. LHSE Subsidiaries, Business Ventures & Power Projects (e.g., Fly Ash, HPC, NT2, subsidiary entities)
  const isSubsidiaryOrVenture =
    codeUpper === 'FLY-ASH' ||
    codeUpper.startsWith('SUB-') ||
    codeUpper.startsWith('JV-') ||
    combinedName.includes('fly ash') ||
    combinedName.includes('ຂີ້ເທົ່າລອຍ') ||
    combinedName.includes('subsidiary') ||
    combinedName.includes('venture') ||
    combinedName.includes('joint venture') ||
    combinedName.includes('power company') ||
    combinedName.includes('ບໍລິສັດລູກ') ||
    combinedName.includes('ຮ່ວມທຶນ') ||
    combinedName.includes('ໂຄງການໄຟຟ້າ');

  if (isSubsidiaryOrVenture) {
    return {
      subsidiaryId: 'ENTITY_SUBSIDIARIES',
      subsidiaryCode: 'LHSE-SUB',
      subsidiaryName:
        lang === 'en'
          ? 'LHSE Subsidiaries & Business Ventures'
          : 'ບໍລິສັດລູກ ແລະ ໜ່ວຍທຸລະກິດ LHSE'
    };
  }

  // 5. Core Holding HQ Divisions
  return {
    subsidiaryId: 'ENTITY_HOLDING_HQ',
    subsidiaryCode: 'LHSE-HQ',
    subsidiaryName:
      lang === 'en' ? 'LHSE Holding HQ Divisions' : 'ກົງຈັກສຳນັກງານໃຫຍ່ LHSE'
  };
}

export function buildDepartmentalKpiLeaderboard(params: {
  units: ReadonlyArray<OrganizationalUnit>;
  offices?: ReadonlyArray<OfficeRecord>;
  employees?: ReadonlyArray<EmployeeRecord>;
  kpiEvaluations: ReadonlyArray<KpiEvaluationRecord>;
  selectedDepartment?: string;
  selectedOffice?: string; // 'ALL' | officeId
  selectedSubsidiary?: string; // 'ALL' | subsidiaryId
  selectedYear?: string | number; // 'ALL' | 2026 | '2026'
  selectedQuarter?: KpiLeaderboardQuarterFilter; // 'ALL' | 'Q1' | 'Q2' | 'Q3' | 'Q4'
  selectedCycle?: string; // 'LATEST' | 'ALL_AVG' | '2026-Q4' etc.
  finalApprovedOnly?: boolean;
  sortBy?: KpiLeaderboardSortKey;
  lang: LanguageCode;
}): DepartmentalKpiLeaderboardResult {
  const {
    units,
    offices = [],
    employees = [],
    kpiEvaluations,
    selectedDepartment = 'ALL',
    selectedOffice = 'ALL',
    selectedSubsidiary = 'ALL',
    selectedYear = 'ALL',
    selectedQuarter = 'ALL',
    selectedCycle = 'LATEST',
    finalApprovedOnly = false,
    sortBy = 'RANK',
    lang
  } = params;

  const activeYear =
    selectedYear === 'ALL' || selectedYear === '' || selectedYear === undefined
      ? 'ALL'
      : String(selectedYear);

  const unitById = new Map<string, OrganizationalUnit>();
  units.forEach((u) => {
    if (u.id) unitById.set(u.id, u);
    if (u.departmentId) unitById.set(u.departmentId, u);
  });

  // 1. Register all department-scoped divisions first (before office/subsidiary narrowing)
  // so office & subsidiary dropdown options remain complete and selectable!
  interface DivisionMeta {
    deptKey: string;
    departmentId: string;
    departmentCode: string;
    departmentName: string;
    unitType: OrganizationalUnit['unitType'];
    office: ResolvedOfficeInfo;
    subsidiary: ResolvedSubsidiaryInfo;
  }

  const allDivisionMap = new Map<string, DivisionMeta>();

  units.forEach((u) => {
    if (u.status === 'ARCHIVED') return;
    const key = normalizeDepartmentKey(u.departmentId || u.id);
    if (!key || key === 'ALL') return;
    if (!matchesDepartmentScope(u.departmentId || u.id, selectedDepartment)) return;
    const departmentCode = formatDepartmentCode(u.code || u.departmentId || u.id);
    allDivisionMap.set(key, {
      deptKey: key,
      departmentId: u.departmentId || u.id,
      departmentCode,
      departmentName: lang === 'en' ? u.nameEn || u.nameLo || key : u.nameLo || u.nameEn || key,
      unitType: u.unitType,
      office: resolveDivisionOffice({
        deptKey: key,
        departmentCode,
        officeLocation: u.officeLocation,
        offices,
        lang
      }),
      subsidiary: resolveDivisionSubsidiary({
        unit: u,
        departmentCode,
        unitType: u.unitType,
        unitById,
        lang
      })
    });
  });

  const ensureFallbackDept = (rawDeptId?: string) => {
    const key = normalizeDepartmentKey(rawDeptId);
    if (!key || key === 'ALL' || allDivisionMap.has(key)) return;
    if (!matchesDepartmentScope(rawDeptId, selectedDepartment)) return;
    const code = formatDepartmentCode(rawDeptId || key);
    const unitType: OrganizationalUnit['unitType'] =
      code === 'BOD' ? 'EXECUTIVE_MANAGEMENT' : 'DEPARTMENT';
    allDivisionMap.set(key, {
      deptKey: key,
      departmentId: rawDeptId || code,
      departmentCode: code,
      departmentName: code,
      unitType,
      office: resolveDivisionOffice({
        deptKey: key,
        departmentCode: code,
        offices,
        lang
      }),
      subsidiary: resolveDivisionSubsidiary({
        departmentCode: code,
        unitType,
        unitById,
        lang
      })
    });
  };

  employees.forEach((e) => ensureFallbackDept(e.departmentId));
  kpiEvaluations.forEach((ev) => ensureFallbackDept(ev.departmentId));

  // Build available Office & Subsidiary filter catalogs across the department-scoped divisions
  const officeOptionMap = new Map<string, KpiLeaderboardOfficeOption>();
  offices.forEach((o) => {
    if (o.status === 'INACTIVE') return;
    officeOptionMap.set(o.id, {
      officeId: o.id,
      officeCode: (o.code || o.id).toUpperCase(),
      officeName: lang === 'en' ? o.nameEn || o.nameLo || o.code : o.nameLo || o.nameEn || o.code,
      divisionCount: 0,
      ratedCount: 0
    });
  });

  const subsidiaryOptionMap = new Map<string, KpiLeaderboardSubsidiaryOption>();

  allDivisionMap.forEach((meta) => {
    const off = officeOptionMap.get(meta.office.officeId);
    if (off) {
      off.divisionCount += 1;
    } else {
      officeOptionMap.set(meta.office.officeId, {
        officeId: meta.office.officeId,
        officeCode: meta.office.officeCode,
        officeName: meta.office.officeName,
        divisionCount: 1,
        ratedCount: 0
      });
    }

    const sub = subsidiaryOptionMap.get(meta.subsidiary.subsidiaryId);
    if (sub) {
      sub.divisionCount += 1;
    } else {
      subsidiaryOptionMap.set(meta.subsidiary.subsidiaryId, {
        subsidiaryId: meta.subsidiary.subsidiaryId,
        subsidiaryCode: meta.subsidiary.subsidiaryCode,
        subsidiaryName: meta.subsidiary.subsidiaryName,
        divisionCount: 1,
        ratedCount: 0
      });
    }
  });

  // Resolve valid active office / subsidiary filter values
  const activeOffice =
    selectedOffice !== 'ALL' && officeOptionMap.has(selectedOffice) ? selectedOffice : 'ALL';
  const activeSubsidiary =
    selectedSubsidiary !== 'ALL' && subsidiaryOptionMap.has(selectedSubsidiary)
      ? selectedSubsidiary
      : 'ALL';

  // Narrow divisionMap to the selected Office & Subsidiary scope
  const divisionMap = new Map<string, DivisionMeta>();
  allDivisionMap.forEach((meta, key) => {
    if (activeOffice !== 'ALL' && meta.office.officeId !== activeOffice) return;
    if (activeSubsidiary !== 'ALL' && meta.subsidiary.subsidiaryId !== activeSubsidiary) return;
    divisionMap.set(key, meta);
  });

  // 2. Active headcount per division
  const activeHeadcountByDept = new Map<string, number>();
  employees.forEach((emp) => {
    if (!isActiveEmployee(emp)) return;
    const key = normalizeDepartmentKey(emp.departmentId);
    if (!key || !divisionMap.has(key)) return;
    activeHeadcountByDept.set(key, (activeHeadcountByDept.get(key) || 0) + 1);
  });

  // 3. Filter and normalize KPI evaluations by cycle (with Year & Quarter tracking)
  interface NormalizedEval {
    record: KpiEvaluationRecord;
    deptKey: string;
    cycleLabel: string;
    year: number;
    quarter: number;
    quarterTag: 'Q1' | 'Q2' | 'Q3' | 'Q4';
    cycleSortKey: number;
    score: number;
    isApproved: boolean;
  }

  const allNormalizedEvals: NormalizedEval[] = [];
  const yearSet = new Set<number>();
  const allCycleSortMap = new Map<string, number>();

  kpiEvaluations.forEach((ev) => {
    const deptKey = normalizeDepartmentKey(ev.departmentId);
    if (!deptKey || !allDivisionMap.has(deptKey)) return;
    if (ev.status === 'DRAFT') return;
    const isApproved = ev.status === 'FINAL_APPROVED';
    if (finalApprovedOnly && !isApproved) return;
    if (!Number.isFinite(ev.weightedScore)) return;

    const norm = normalizeQuarterCycle(ev.cycleLabel, ev.cycleType, ev.createdAt);
    if (!norm) return;

    yearSet.add(norm.year);
    allCycleSortMap.set(norm.key, norm.sortOrder);

    const quarterTag = `Q${norm.quarter}` as 'Q1' | 'Q2' | 'Q3' | 'Q4';

    // Track rated counts on office/subsidiary options
    const meta = allDivisionMap.get(deptKey);
    if (meta) {
      const offOpt = officeOptionMap.get(meta.office.officeId);
      if (offOpt) offOpt.ratedCount += 1;
      const subOpt = subsidiaryOptionMap.get(meta.subsidiary.subsidiaryId);
      if (subOpt) subOpt.ratedCount += 1;
    }

    if (!divisionMap.has(deptKey)) return;

    allNormalizedEvals.push({
      record: ev,
      deptKey,
      cycleLabel: norm.key,
      year: norm.year,
      quarter: norm.quarter,
      quarterTag,
      cycleSortKey: norm.sortOrder,
      score: Math.max(0, Math.min(100, ev.weightedScore)),
      isApproved
    });
  });

  const availableYears = Array.from(yearSet).sort((a, b) => b - a);
  const resolvedYear =
    activeYear !== 'ALL' && availableYears.includes(Number(activeYear)) ? activeYear : 'ALL';

  // Apply Fiscal Year & Quarter filters when computing candidate cycles
  const normalizedEvals = allNormalizedEvals.filter((item) => {
    if (resolvedYear !== 'ALL' && String(item.year) !== resolvedYear) return false;
    if (selectedQuarter !== 'ALL' && item.quarterTag !== selectedQuarter) return false;
    return true;
  });

  const cycleSortMap = new Map<string, number>();
  normalizedEvals.forEach((item) => {
    cycleSortMap.set(item.cycleLabel, item.cycleSortKey);
  });

  // Chronological cycles descending (newest first) for selector, ascending for prev-cycle lookup
  const cyclesAsc = Array.from(cycleSortMap.entries())
    .sort((a, b) => a[1] - b[1])
    .map(([label]) => label);
  const availableCycles = [...cyclesAsc].reverse();

  // Full unfiltered ascending cycle list so QoQ delta can still compare Q1 -> prior Q4 even when filtering by a single quarter!
  const allCyclesAsc = Array.from(allCycleSortMap.entries())
    .sort((a, b) => a[1] - b[1])
    .map(([label]) => label);

  const resolvedCycle =
    selectedCycle === 'ALL_AVG'
      ? 'ALL_AVG'
      : selectedCycle !== 'LATEST' && availableCycles.includes(selectedCycle)
      ? selectedCycle
      : 'LATEST';

  const latestOrgCycle = availableCycles[0] || null;
  const targetCycleLabel =
    resolvedCycle === 'LATEST'
      ? latestOrgCycle
      : resolvedCycle === 'ALL_AVG'
      ? null
      : resolvedCycle;

  const targetCycleAllIdx = targetCycleLabel ? allCyclesAsc.indexOf(targetCycleLabel) : -1;
  const prevOrgCycleLabel =
    targetCycleAllIdx > 0 ? allCyclesAsc[targetCycleAllIdx - 1] : null;

  // 4. Helper to aggregate division metrics for a subset of evaluations
  const aggregateByDept = (subset: NormalizedEval[]) => {
    const map = new Map<
      string,
      {
        sumScore: number;
        evalCount: number;
        approvedCount: number;
        staffIds: Set<string>;
        latestCycleSort: number;
        latestCycleLabel: string | null;
      }
    >();
    subset.forEach((item) => {
      let bucket = map.get(item.deptKey);
      if (!bucket) {
        bucket = {
          sumScore: 0,
          evalCount: 0,
          approvedCount: 0,
          staffIds: new Set(),
          latestCycleSort: -1,
          latestCycleLabel: null
        };
        map.set(item.deptKey, bucket);
      }
      bucket.sumScore += item.score;
      bucket.evalCount += 1;
      if (item.isApproved) bucket.approvedCount += 1;
      if (item.record.employeeId) bucket.staffIds.add(item.record.employeeId);
      if (item.cycleSortKey >= bucket.latestCycleSort) {
        bucket.latestCycleSort = item.cycleSortKey;
        bucket.latestCycleLabel = item.cycleLabel;
      }
    });
    return map;
  };

  // Current window evaluations per division
  const currentEvals =
    resolvedCycle === 'ALL_AVG'
      ? normalizedEvals
      : targetCycleLabel
      ? normalizedEvals.filter((e) => e.cycleLabel === targetCycleLabel)
      : [];

  const currentAgg = aggregateByDept(currentEvals);

  // Per-division full cycle map (using allNormalizedEvals so QoQ prior cycle lookup always works cleanly)
  const allByDeptAndCycle = new Map<string, Map<string, NormalizedEval[]>>();
  allNormalizedEvals.forEach((item) => {
    let cMap = allByDeptAndCycle.get(item.deptKey);
    if (!cMap) {
      cMap = new Map();
      allByDeptAndCycle.set(item.deptKey, cMap);
    }
    let arr = cMap.get(item.cycleLabel);
    if (!arr) {
      arr = [];
      cMap.set(item.cycleLabel, arr);
    }
    arr.push(item);
  });

  const filteredByDeptAndCycle = new Map<string, Map<string, NormalizedEval[]>>();
  normalizedEvals.forEach((item) => {
    let cMap = filteredByDeptAndCycle.get(item.deptKey);
    if (!cMap) {
      cMap = new Map();
      filteredByDeptAndCycle.set(item.deptKey, cMap);
    }
    let arr = cMap.get(item.cycleLabel);
    if (!arr) {
      arr = [];
      cMap.set(item.cycleLabel, arr);
    }
    arr.push(item);
  });

  // Compute previous cycle ranking map (for rankChange indicators)
  const prevCycleRankMap = new Map<string, number>();
  const prevCycleScoreMap = new Map<string, number>();
  if (prevOrgCycleLabel) {
    const prevAgg = aggregateByDept(
      allNormalizedEvals.filter((e) => e.cycleLabel === prevOrgCycleLabel)
    );
    const prevScored: Array<{
      deptKey: string;
      score: number;
      approvedRatePct: number;
      evalCount: number;
      departmentCode: string;
    }> = [];
    prevAgg.forEach((b, deptKey) => {
      if (b.evalCount <= 0) return;
      const meta = divisionMap.get(deptKey);
      const score = round1(b.sumScore / b.evalCount);
      prevCycleScoreMap.set(deptKey, score);
      prevScored.push({
        deptKey,
        score,
        approvedRatePct: round1((b.approvedCount / b.evalCount) * 100),
        evalCount: b.evalCount,
        departmentCode: meta?.departmentCode || deptKey
      });
    });
    prevScored.sort(compareScoreRowsForRank);
    prevScored.forEach((item, idx) => {
      prevCycleRankMap.set(item.deptKey, idx + 1);
    });
  }

  // 5. Build raw rows for every scoped division
  interface RawRow {
    deptKey: string;
    departmentId: string;
    departmentCode: string;
    departmentName: string;
    unitType: OrganizationalUnit['unitType'];
    office: ResolvedOfficeInfo;
    subsidiary: ResolvedSubsidiaryInfo;
    score: number | null;
    previousScore: number | null;
    delta: number | null;
    evalCount: number;
    approvedCount: number;
    approvedRatePct: number;
    activeHeadcount: number;
    evaluatedStaffCount: number;
    coveragePct: number;
    latestCycleLabel: string | null;
  }

  const rawRows: RawRow[] = Array.from(divisionMap.entries()).map(([deptKey, meta]) => {
    const activeHeadcount = activeHeadcountByDept.get(deptKey) || 0;
    const deptAllCyclesMap = allByDeptAndCycle.get(deptKey);
    const deptAllCyclesAsc = deptAllCyclesMap
      ? Array.from(deptAllCyclesMap.keys()).sort(
          (a, b) => (allCycleSortMap.get(a) || 0) - (allCycleSortMap.get(b) || 0)
        )
      : [];
    const deptFilteredCyclesMap = filteredByDeptAndCycle.get(deptKey);
    const deptFilteredCyclesAsc = deptFilteredCyclesMap
      ? Array.from(deptFilteredCyclesMap.keys()).sort(
          (a, b) => (cycleSortMap.get(a) || 0) - (cycleSortMap.get(b) || 0)
        )
      : [];

    let chosenEvals: NormalizedEval[] = [];
    let chosenCycleLabel: string | null = null;
    let previousScore: number | null = null;

    if (resolvedCycle === 'ALL_AVG') {
      chosenEvals = normalizedEvals.filter((e) => e.deptKey === deptKey);
      chosenCycleLabel = deptFilteredCyclesAsc[deptFilteredCyclesAsc.length - 1] || null;
      if (deptFilteredCyclesAsc.length >= 2) {
        const prevLabel = deptFilteredCyclesAsc[deptFilteredCyclesAsc.length - 2];
        const prevList = deptFilteredCyclesMap?.get(prevLabel) || [];
        if (prevList.length > 0) {
          previousScore = round1(prevList.reduce((s, x) => s + x.score, 0) / prevList.length);
        }
      }
    } else if (resolvedCycle === 'LATEST') {
      const latestBucket = currentAgg.get(deptKey);
      if (latestBucket && latestBucket.evalCount > 0 && targetCycleLabel) {
        chosenEvals = currentEvals.filter((e) => e.deptKey === deptKey);
        chosenCycleLabel = targetCycleLabel;
        const idx = deptAllCyclesAsc.indexOf(targetCycleLabel);
        if (idx > 0) {
          const prevLabel = deptAllCyclesAsc[idx - 1];
          const prevList = deptAllCyclesMap?.get(prevLabel) || [];
          if (prevList.length > 0) {
            previousScore = round1(prevList.reduce((s, x) => s + x.score, 0) / prevList.length);
          }
        }
      } else if (selectedQuarter === 'ALL' && resolvedYear === 'ALL' && deptFilteredCyclesAsc.length > 0) {
        const fallbackLabel = deptFilteredCyclesAsc[deptFilteredCyclesAsc.length - 1];
        chosenEvals = deptFilteredCyclesMap?.get(fallbackLabel) || [];
        chosenCycleLabel = fallbackLabel;
        const idx = deptAllCyclesAsc.indexOf(fallbackLabel);
        if (idx > 0) {
          const prevLabel = deptAllCyclesAsc[idx - 1];
          const prevList = deptAllCyclesMap?.get(prevLabel) || [];
          if (prevList.length > 0) {
            previousScore = round1(prevList.reduce((s, x) => s + x.score, 0) / prevList.length);
          }
        }
      }
    } else {
      // Explicit quarter cycle selected
      chosenEvals = currentEvals.filter((e) => e.deptKey === deptKey);
      chosenCycleLabel = chosenEvals.length > 0 ? targetCycleLabel : null;
      if (prevCycleScoreMap.has(deptKey)) {
        previousScore = prevCycleScoreMap.get(deptKey) ?? null;
      } else if (targetCycleLabel && deptAllCyclesAsc.length > 0) {
        const idx = deptAllCyclesAsc.indexOf(targetCycleLabel);
        if (idx > 0) {
          const prevList = deptAllCyclesMap?.get(deptAllCyclesAsc[idx - 1]) || [];
          if (prevList.length > 0) {
            previousScore = round1(prevList.reduce((s, x) => s + x.score, 0) / prevList.length);
          }
        }
      }
    }

    const evalCount = chosenEvals.length;
    const approvedCount = chosenEvals.filter((e) => e.isApproved).length;
    const score =
      evalCount > 0 ? round1(chosenEvals.reduce((s, x) => s + x.score, 0) / evalCount) : null;
    const delta =
      score !== null && previousScore !== null ? round1(score - previousScore) : null;
    const approvedRatePct = evalCount > 0 ? round1((approvedCount / evalCount) * 100) : 0;
    const uniqueStaff = new Set(chosenEvals.map((e) => e.record.employeeId).filter(Boolean));
    const evaluatedStaffCount = uniqueStaff.size;
    const coveragePct =
      activeHeadcount > 0
        ? Math.min(100, round1((evaluatedStaffCount / activeHeadcount) * 100))
        : evalCount > 0
        ? 100
        : 0;

    return {
      deptKey,
      departmentId: meta.departmentId,
      departmentCode: meta.departmentCode,
      departmentName: meta.departmentName,
      unitType: meta.unitType,
      office: meta.office,
      subsidiary: meta.subsidiary,
      score,
      previousScore,
      delta,
      evalCount,
      approvedCount,
      approvedRatePct,
      activeHeadcount,
      evaluatedStaffCount,
      coveragePct,
      latestCycleLabel: chosenCycleLabel
    };
  });

  // 6. Assign official performance ranks strictly by score (descending)
  const ratedRaw = rawRows.filter((r): r is RawRow & { score: number } => r.score !== null);
  const unratedRaw = rawRows.filter((r) => r.score === null);

  ratedRaw.sort(compareScoreRowsForRank);

  const orgAverageScore =
    ratedRaw.length > 0
      ? round1(ratedRaw.reduce((sum, r) => sum + r.score, 0) / ratedRaw.length)
      : null;

  const rankedRows: DepartmentKpiLeaderboardRow[] = ratedRaw.map((r, idx) => {
    const rank = idx + 1;
    const previousRank = prevCycleRankMap.get(r.deptKey) ?? null;
    const rankChange = previousRank !== null ? previousRank - rank : null;
    const vsOrgAvg = orgAverageScore !== null ? round1(r.score - orgAverageScore) : null;
    return {
      rank,
      previousRank,
      rankChange,
      departmentId: r.departmentId,
      departmentCode: r.departmentCode,
      departmentName: r.departmentName,
      unitType: r.unitType,
      officeId: r.office.officeId,
      officeCode: r.office.officeCode,
      officeName: r.office.officeName,
      subsidiaryId: r.subsidiary.subsidiaryId,
      subsidiaryCode: r.subsidiary.subsidiaryCode,
      subsidiaryName: r.subsidiary.subsidiaryName,
      score: r.score,
      previousScore: r.previousScore,
      delta: r.delta,
      vsOrgAvg,
      evalCount: r.evalCount,
      approvedCount: r.approvedCount,
      approvedRatePct: r.approvedRatePct,
      activeHeadcount: r.activeHeadcount,
      evaluatedStaffCount: r.evaluatedStaffCount,
      coveragePct: r.coveragePct,
      latestCycleLabel: r.latestCycleLabel,
      tier: classifyLeaderboardTier(r.score, rank)
    };
  });

  const unratedRows: DepartmentKpiLeaderboardRow[] = unratedRaw
    .sort((a, b) => a.departmentCode.localeCompare(b.departmentCode))
    .map((r) => ({
      rank: null,
      previousRank: null,
      rankChange: null,
      departmentId: r.departmentId,
      departmentCode: r.departmentCode,
      departmentName: r.departmentName,
      unitType: r.unitType,
      officeId: r.office.officeId,
      officeCode: r.office.officeCode,
      officeName: r.office.officeName,
      subsidiaryId: r.subsidiary.subsidiaryId,
      subsidiaryCode: r.subsidiary.subsidiaryCode,
      subsidiaryName: r.subsidiary.subsidiaryName,
      score: null,
      previousScore: null,
      delta: null,
      vsOrgAvg: null,
      evalCount: 0,
      approvedCount: 0,
      approvedRatePct: 0,
      activeHeadcount: r.activeHeadcount,
      evaluatedStaffCount: 0,
      coveragePct: 0,
      latestCycleLabel: null,
      tier: 'UNRATED'
    }));

  const topThree = rankedRows.slice(0, 3);

  // Apply display sort while preserving each division's true KPI rank
  const displayRows = [...rankedRows, ...unratedRows];
  if (sortBy === 'IMPROVEMENT') {
    displayRows.sort((a, b) => {
      const ad = a.delta ?? -999;
      const bd = b.delta ?? -999;
      if (bd !== ad) return bd - ad;
      return (b.score ?? -1) - (a.score ?? -1);
    });
  } else if (sortBy === 'COVERAGE') {
    displayRows.sort((a, b) => {
      if (b.coveragePct !== a.coveragePct) return b.coveragePct - a.coveragePct;
      return (b.score ?? -1) - (a.score ?? -1);
    });
  } else if (sortBy === 'OFFICE') {
    displayRows.sort((a, b) => {
      const cmp = a.officeCode.localeCompare(b.officeCode);
      if (cmp !== 0) return cmp;
      return (b.score ?? -1) - (a.score ?? -1);
    });
  } else if (sortBy === 'SUBSIDIARY') {
    displayRows.sort((a, b) => {
      const cmp = a.subsidiaryCode.localeCompare(b.subsidiaryCode);
      if (cmp !== 0) return cmp;
      return (b.score ?? -1) - (a.score ?? -1);
    });
  }

  const mostImproved = [...rankedRows]
    .filter((r) => r.delta !== null && r.delta > 0)
    .sort((a, b) => (b.delta || 0) - (a.delta || 0) || (b.score || 0) - (a.score || 0))[0];

  const totalEvaluations = rankedRows.reduce((s, r) => s + r.evalCount, 0);
  const approvedEvaluations = rankedRows.reduce((s, r) => s + r.approvedCount, 0);
  const overallApprovalRatePct =
    totalEvaluations > 0 ? round1((approvedEvaluations / totalEvaluations) * 100) : 0;

  const quarterScopeSuffix =
    selectedQuarter !== 'ALL'
      ? resolvedYear !== 'ALL'
        ? `${resolvedYear}-${selectedQuarter}`
        : selectedQuarter
      : resolvedYear !== 'ALL'
      ? `${lang === 'lo' ? 'ປີ' : 'FY'} ${resolvedYear}`
      : '';

  const activeCycleDisplay =
    resolvedCycle === 'ALL_AVG'
      ? quarterScopeSuffix
        ? `${quarterScopeSuffix} · ${lang === 'lo' ? 'ຄ່າສະເລ່ຍ' : 'Average'}`
        : lang === 'lo'
        ? 'ຄ່າສະເລ່ຍທຸກຮອບ'
        : 'All-Time Average'
      : targetCycleLabel
      ? resolvedCycle === 'LATEST'
        ? `${targetCycleLabel} (${lang === 'lo' ? 'ຫຼ້າສຸດ' : 'Latest'})`
        : targetCycleLabel
      : quarterScopeSuffix
      ? `${quarterScopeSuffix} · ${lang === 'lo' ? 'ຍັງບໍ່ມີຜົນປະເມີນ' : 'No Evaluations'}`
      : lang === 'lo'
      ? 'ຍັງບໍ່ມີຮອບປະເມີນ'
      : 'No Active Cycle';

  const officeOptions = Array.from(officeOptionMap.values()).sort((a, b) => {
    if (a.officeCode === 'VTE-HQ') return -1;
    if (b.officeCode === 'VTE-HQ') return 1;
    return a.officeCode.localeCompare(b.officeCode);
  });

  const subsidiaryOptions = Array.from(subsidiaryOptionMap.values()).sort((a, b) => {
    const order = (id: string) =>
      id === 'ENTITY_HOLDING_HQ' ? 0 : id === 'ENTITY_SUBSIDIARIES' ? 1 : id === 'ENTITY_EXECUTIVE' ? 2 : 3;
    const diff = order(a.subsidiaryId) - order(b.subsidiaryId);
    if (diff !== 0) return diff;
    return a.subsidiaryCode.localeCompare(b.subsidiaryCode);
  });

  return {
    rows: displayRows,
    topThree,
    availableCycles,
    availableYears,
    officeOptions,
    subsidiaryOptions,
    activeCycle: resolvedCycle,
    activeYear: resolvedYear,
    activeQuarter: selectedQuarter,
    activeOffice,
    activeSubsidiary,
    activeCycleDisplay,
    sortBy,
    finalApprovedOnly,
    summary: {
      orgAverageScore,
      ratedDivisionCount: rankedRows.length,
      totalDivisionCount: displayRows.length,
      aboveTargetCount: rankedRows.filter((r) => (r.score || 0) >= 75).length,
      excellentCount: rankedRows.filter((r) => (r.score || 0) >= 85).length,
      totalEvaluations,
      approvedEvaluations,
      overallApprovalRatePct,
      topDivisionCode: rankedRows[0]?.departmentCode || null,
      topDivisionName: rankedRows[0]?.departmentName || null,
      topDivisionScore: rankedRows[0]?.score ?? null,
      mostImprovedCode: mostImproved?.departmentCode || null,
      mostImprovedDelta: mostImproved?.delta ?? null
    }
  };
}
