import type {
  AssetRecord,
  BenefitRequestRecord,
  BusinessTripRecord,
  ContractRecord,
  DepartmentBudgetRecord,
  LanguageCode,
  OrganizationalUnit,
  PayrollRecordItem,
  PurchaseRequestRecord,
  TrainingEnrollmentRecord
} from '../types/enterprise';

export type BudgetTrackingStatus = 'ON_TRACK' | 'NEAR_LIMIT' | 'OVER_BUDGET' | 'NO_BUDGET';

export interface DepartmentBudgetRow {
  departmentId: string;
  departmentCode: string;
  departmentName: string;
  budgetRecord: DepartmentBudgetRecord | null;
  allocatedBudgetLak: number;
  procurementBudgetLak: number;
  travelAndOpsBudgetLak: number;
  payrollBudgetLak: number;
  procurementActualLak: number;
  travelOpsAssetsActualLak: number;
  payrollActualLak: number;
  committedLak: number;
  actualExpenditureLak: number;
  trackedSpendLak: number;
  varianceLak: number;
  utilizationPct: number;
  status: BudgetTrackingStatus;
}

export interface DepartmentBudgetSummary {
  totalAllocatedLak: number;
  totalActualLak: number;
  totalCommittedLak: number;
  totalTrackedSpendLak: number;
  netVarianceLak: number;
  overallUtilizationPct: number;
  overBudgetCount: number;
  configuredDeptCount: number;
}

export interface DepartmentBudgetTrackingResult {
  availableYears: number[];
  rows: DepartmentBudgetRow[];
  summary: DepartmentBudgetSummary;
}

function extractYear(raw?: string): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  const yr = Number(trimmed.slice(0, 4));
  return Number.isFinite(yr) && yr >= 2020 && yr <= 2100 ? yr : null;
}

function getCurrentVientianeYear(): number {
  try {
    const str = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Vientiane',
      year: 'numeric'
    }).format(new Date());
    const yr = Number(str);
    if (Number.isFinite(yr) && yr >= 2020) return yr;
  } catch {
    // Fallback below
  }
  return new Date().getFullYear();
}

export function formatCompactLak(amount: number): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '-' : '';
  if (abs >= 1_000_000_000) {
    return `${sign}${(abs / 1_000_000_000).toFixed(1)}B`;
  }
  if (abs >= 1_000_000) {
    return `${sign}${(abs / 1_000_000).toFixed(1)}M`;
  }
  if (abs >= 1_000) {
    return `${sign}${(abs / 1_000).toFixed(0)}K`;
  }
  return `${sign}${Math.round(abs)}`;
}

export function buildDepartmentBudgetTracking(params: {
  units: OrganizationalUnit[];
  departmentBudgets: DepartmentBudgetRecord[];
  purchaseRequests: PurchaseRequestRecord[];
  contracts: ContractRecord[];
  businessTrips: BusinessTripRecord[];
  trainingEnrollments: TrainingEnrollmentRecord[];
  benefitRequests: BenefitRequestRecord[];
  assets: AssetRecord[];
  payrollRecords: PayrollRecordItem[];
  canViewSensitive: boolean;
  includePayroll: boolean;
  includeCommitted: boolean;
  selectedDepartment?: string;
  fiscalYear?: number;
  lang?: LanguageCode;
}): DepartmentBudgetTrackingResult {
  const {
    units,
    departmentBudgets,
    purchaseRequests,
    contracts,
    businessTrips,
    trainingEnrollments,
    benefitRequests,
    assets,
    payrollRecords,
    canViewSensitive,
    includePayroll,
    includeCommitted,
    selectedDepartment = 'ALL',
    fiscalYear = getCurrentVientianeYear(),
    lang = 'lo'
  } = params;

  const allowPayroll = Boolean(canViewSensitive && includePayroll);

  const yearSet = new Set<number>([fiscalYear, getCurrentVientianeYear()]);
  for (const b of departmentBudgets) {
    if (b.status !== 'ARCHIVED' && Number.isFinite(b.fiscalYear)) yearSet.add(b.fiscalYear);
  }
  for (const pr of purchaseRequests) {
    const y = extractYear(pr.requiredDate || pr.createdAt);
    if (y) yearSet.add(y);
  }
  for (const trip of businessTrips) {
    const y = extractYear(trip.departureDate || trip.createdAt);
    if (y) yearSet.add(y);
  }
  for (const p of payrollRecords) {
    const y = extractYear(p.periodCode || p.createdAt);
    if (y) yearSet.add(y);
  }
  const availableYears = Array.from(yearSet).sort((a, b) => b - a);

  // Build department catalog
  const deptMap = new Map<string, { departmentId: string; code: string; name: string }>();
  for (const u of units) {
    if (u.status === 'ARCHIVED') continue;
    const deptId = u.departmentId || u.id;
    deptMap.set(deptId, {
      departmentId: deptId,
      code: u.code || deptId,
      name: lang === 'en' ? u.nameEn || u.nameLo || deptId : u.nameLo || u.nameEn || deptId
    });
  }

  const ensureDept = (deptId?: string) => {
    const clean = (deptId || '').trim();
    if (!clean) return;
    if (!deptMap.has(clean)) {
      deptMap.set(clean, { departmentId: clean, code: clean, name: clean });
    }
  };

  for (const b of departmentBudgets) ensureDept(b.departmentId);
  for (const pr of purchaseRequests) ensureDept(pr.departmentId);
  for (const tr of businessTrips) ensureDept(tr.departmentId);
  for (const tn of trainingEnrollments) ensureDept(tn.departmentId);
  for (const ben of benefitRequests) ensureDept(ben.departmentId);
  for (const a of assets) ensureDept(a.departmentId);
  for (const c of contracts) ensureDept(c.departmentId);
  if (allowPayroll) {
    for (const p of payrollRecords) ensureDept(p.departmentId);
  }

  const departments = Array.from(deptMap.values()).filter(
    (d) => selectedDepartment === 'ALL' || d.departmentId === selectedDepartment
  );

  const ACTUAL_PR_STATUSES = new Set([
    'PO_ISSUED',
    'PARTIALLY_RECEIVED',
    'FULLY_RECEIVED',
    'CLOSED'
  ]);
  const COMMITTED_PR_STATUSES = new Set([
    'APPROVED',
    'QUOTATION_IN_PROGRESS',
    'EVALUATED',
    'SUPPLIER_APPROVED'
  ]);

  const rows: DepartmentBudgetRow[] = [];

  for (const dept of departments) {
    const matchingBudgets = departmentBudgets
      .filter(
        (b) =>
          b.departmentId === dept.departmentId &&
          b.fiscalYear === fiscalYear &&
          b.status !== 'ARCHIVED'
      )
      .sort((a, b) => (b.version || 0) - (a.version || 0));

    const budgetRecord = matchingBudgets[0] || null;
    const procBudget = Number(budgetRecord?.procurementBudgetLak) || 0;
    const opsBudget = Number(budgetRecord?.travelAndOpsBudgetLak) || 0;
    const payBudget = allowPayroll ? Number(budgetRecord?.payrollBudgetLak) || 0 : 0;

    let allocatedBudgetLak = 0;
    if (budgetRecord) {
      const categorySum = procBudget + opsBudget + payBudget;
      if (allowPayroll) {
        allocatedBudgetLak = Math.max(Number(budgetRecord.totalBudgetLak) || 0, categorySum);
      } else {
        allocatedBudgetLak =
          procBudget + opsBudget > 0
            ? procBudget + opsBudget
            : Number(budgetRecord.totalBudgetLak) || 0;
      }
    }

    // 1. Procurement actuals & committed
    let procurementActualLak = 0;
    let committedLak = 0;
    const countedPrRefs = new Set<string>();

    for (const pr of purchaseRequests) {
      if (pr.departmentId !== dept.departmentId) continue;
      const yr = extractYear(pr.requiredDate || pr.createdAt);
      if (yr !== null && yr !== fiscalYear) continue;

      const amt = Number(pr.estimatedTotalLak) || 0;
      if (ACTUAL_PR_STATUSES.has(pr.status)) {
        procurementActualLak += amt;
        if (pr.id) countedPrRefs.add(pr.id);
        if (pr.prNumber) countedPrRefs.add(pr.prNumber);
        if (pr.poNumber) countedPrRefs.add(pr.poNumber);
      } else if (COMMITTED_PR_STATUSES.has(pr.status)) {
        committedLak += amt;
        if (pr.id) countedPrRefs.add(pr.id);
        if (pr.prNumber) countedPrRefs.add(pr.prNumber);
      }
    }

    // 2. Travel, Training, Welfare Benefits, and Non-PR Asset Acquisitions
    let travelOpsAssetsActualLak = 0;

    for (const trip of businessTrips) {
      if (trip.departmentId !== dept.departmentId) continue;
      const yr = extractYear(trip.departureDate || trip.createdAt);
      if (yr !== null && yr !== fiscalYear) continue;

      if (['COMPLETED', 'EXPENSE_REVIEW', 'CLOSED'].includes(trip.status)) {
        travelOpsAssetsActualLak +=
          Number(trip.actualExpensesLak ?? trip.advanceAmountLak ?? trip.estimatedBudgetLak) || 0;
      } else if (['APPROVED', 'IN_PROGRESS'].includes(trip.status)) {
        const disbursed = Number(trip.advanceAmountLak) || 0;
        const est = Number(trip.estimatedBudgetLak) || 0;
        travelOpsAssetsActualLak += disbursed;
        if (est > disbursed) {
          committedLak += est - disbursed;
        }
      }
    }

    for (const tr of trainingEnrollments) {
      if (tr.departmentId !== dept.departmentId) continue;
      const yr = extractYear(tr.completionDate || tr.createdAt);
      if (yr !== null && yr !== fiscalYear) continue;
      if (['APPROVED', 'COMPLETED'].includes(tr.status)) {
        travelOpsAssetsActualLak += Number(tr.costLak) || 0;
      }
    }

    for (const ben of benefitRequests) {
      if (ben.departmentId !== dept.departmentId) continue;
      const yr = extractYear(ben.createdAt);
      if (yr !== null && yr !== fiscalYear) continue;
      if (ben.status === 'APPROVED') {
        travelOpsAssetsActualLak += Number(ben.amountLak) || 0;
      }
    }

    for (const asset of assets) {
      if (asset.departmentId !== dept.departmentId) continue;
      if (['DRAFT', 'DISPOSED'].includes(asset.status)) continue;
      const yr = extractYear(asset.acquisitionDate || asset.createdAt);
      if (yr !== null && yr !== fiscalYear) continue;
      if (asset.goodsReceiptRef && countedPrRefs.has(asset.goodsReceiptRef)) continue;
      travelOpsAssetsActualLak += Number(asset.acquisitionCostLak) || 0;
    }

    // Non-PR Active Contracts count toward Committed pipeline
    for (const c of contracts) {
      if (c.departmentId !== dept.departmentId) continue;
      if (!['APPROVED', 'ACTIVE', 'COMPLETED'].includes(c.status)) continue;
      const yr = extractYear(c.effectiveDate || c.createdAt);
      if (yr !== null && yr !== fiscalYear) continue;
      if (c.procurementRef && countedPrRefs.has(c.procurementRef)) continue;
      committedLak += Number(c.valueLak) || 0;
    }

    // 3. Payroll Actuals (strictly gated by canViewSensitive)
    let payrollActualLak = 0;
    if (allowPayroll) {
      for (const p of payrollRecords) {
        if (p.departmentId !== dept.departmentId) continue;
        const yr = extractYear(p.periodCode || p.createdAt);
        if (yr !== null && yr !== fiscalYear) continue;
        if (['APPROVED', 'LOCKED', 'RELEASED', 'PAID'].includes(p.status)) {
          payrollActualLak += Number(p.grossEarningsLak) || 0;
        }
      }
    }

    const actualExpenditureLak = Math.round(
      procurementActualLak + travelOpsAssetsActualLak + payrollActualLak
    );
    const roundedCommitted = Math.round(committedLak);
    const trackedSpendLak = includeCommitted
      ? actualExpenditureLak + roundedCommitted
      : actualExpenditureLak;

    const varianceLak = Math.round(allocatedBudgetLak - trackedSpendLak);
    const utilizationPct =
      allocatedBudgetLak > 0
        ? Math.round((trackedSpendLak / allocatedBudgetLak) * 1000) / 10
        : 0;

    let status: BudgetTrackingStatus = 'ON_TRACK';
    if (allocatedBudgetLak <= 0) {
      status = 'NO_BUDGET';
    } else if (trackedSpendLak > allocatedBudgetLak) {
      status = 'OVER_BUDGET';
    } else if (utilizationPct >= 85) {
      status = 'NEAR_LIMIT';
    }

    rows.push({
      departmentId: dept.departmentId,
      departmentCode: dept.code,
      departmentName: dept.name,
      budgetRecord,
      allocatedBudgetLak: Math.round(allocatedBudgetLak),
      procurementBudgetLak: Math.round(procBudget),
      travelAndOpsBudgetLak: Math.round(opsBudget),
      payrollBudgetLak: Math.round(payBudget),
      procurementActualLak: Math.round(procurementActualLak),
      travelOpsAssetsActualLak: Math.round(travelOpsAssetsActualLak),
      payrollActualLak: Math.round(payrollActualLak),
      committedLak: roundedCommitted,
      actualExpenditureLak,
      trackedSpendLak,
      varianceLak,
      utilizationPct,
      status
    });
  }

  rows.sort(
    (a, b) =>
      b.allocatedBudgetLak - a.allocatedBudgetLak ||
      b.trackedSpendLak - a.trackedSpendLak ||
      a.departmentCode.localeCompare(b.departmentCode)
  );

  const totalAllocatedLak = rows.reduce((s, r) => s + r.allocatedBudgetLak, 0);
  const totalActualLak = rows.reduce((s, r) => s + r.actualExpenditureLak, 0);
  const totalCommittedLak = rows.reduce((s, r) => s + r.committedLak, 0);
  const totalTrackedSpendLak = rows.reduce((s, r) => s + r.trackedSpendLak, 0);
  const netVarianceLak = totalAllocatedLak - totalTrackedSpendLak;
  const overallUtilizationPct =
    totalAllocatedLak > 0
      ? Math.round((totalTrackedSpendLak / totalAllocatedLak) * 1000) / 10
      : 0;

  return {
    availableYears,
    rows,
    summary: {
      totalAllocatedLak,
      totalActualLak,
      totalCommittedLak,
      totalTrackedSpendLak,
      netVarianceLak,
      overallUtilizationPct,
      overBudgetCount: rows.filter((r) => r.status === 'OVER_BUDGET').length,
      configuredDeptCount: rows.filter((r) => r.allocatedBudgetLak > 0).length
    }
  };
}
