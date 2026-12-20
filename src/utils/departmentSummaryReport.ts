import {
  buildDepartmentBudgetTracking,
  type BudgetTrackingStatus,
  type DepartmentBudgetRow
} from './budgetTracking';
import {
  categorizeEducationLevel,
  computeAgeYears,
  formatGenderLabel
} from './demographics';
import {
  buildKpiEvaluationScorecards,
  type DepartmentKpiScorecard,
  type KpiScoreStatus
} from './kpiScorecards';
import {
  formatCurrencyLak,
  translateDomainEnum,
  translateRole
} from './laoLabels';
import { formatDepartmentCode, formatVientianeDateTime } from '../services/firestoreService';
import { getLhseLogoSvgString } from './lhseLogoSvg';
import type {
  AssetRecord,
  AttendanceEventRecord,
  BenefitRequestRecord,
  BusinessTripRecord,
  ContractRecord,
  DepartmentBudgetRecord,
  DocumentRecord,
  EmployeeRecord,
  KpiEvaluationRecord,
  LanguageCode,
  LeaveRequestRecord,
  OrganizationalUnit,
  PayrollRecordItem,
  PurchaseRequestRecord,
  TrainingEnrollmentRecord,
  UserProfile,
  VehicleRecord
} from '../types/enterprise';

export interface DepartmentSummarySectionsConfig {
  includeOverview: boolean;
  includeKpi: boolean;
  includeBudget: boolean;
  includeAttendanceLeave: boolean;
  includeRoster: boolean;
  includeSignatureBlock: boolean;
  includeOfficialSeal: boolean;
}

export interface DepartmentSummarySignatories {
  preparedByName: string;
  preparedByTitle: string;
  reviewedByName: string;
  reviewedByTitle: string;
  approvedByName: string;
  approvedByTitle: string;
}

export interface DepartmentSummaryReportOptions {
  referenceNumber: string;
  reportPeriodLabel: string;
  fiscalYear: number;
  classification: 'OFFICIAL_INTERNAL' | 'CONFIDENTIAL' | 'PUBLIC_RELEASE';
  remarks: string;
  sections: DepartmentSummarySectionsConfig;
  signatories: DepartmentSummarySignatories;
}

export interface DepartmentRosterRow {
  employeeCode: string;
  fullName: string;
  positionTitle: string;
  departmentCode: string;
  genderLabel: string;
  educationLabel: string;
  ageYears: number | null;
  employmentStatus: string;
}

export interface DepartmentComparisonRow {
  departmentId: string;
  code: string;
  name: string;
  activeEmployees: number;
  totalEmployees: number;
  kpiScore: number | null;
  kpiStatus: KpiScoreStatus;
  allocatedBudgetLak: number;
  trackedSpendLak: number;
  budgetUtilizationPct: number;
  budgetStatus: BudgetTrackingStatus;
  pendingLeaves: number;
  documentsCount: number;
}

export interface DepartmentSummaryReportData {
  departmentId: string;
  departmentCode: string;
  departmentNameLo: string;
  departmentNameEn: string;
  departmentDisplayName: string;
  isConsolidated: boolean;
  unitTypeLabel: string;
  approvalStatusLabel: string;
  fiscalYear: number;
  generatedAtIso: string;
  generatedAtLabel: string;
  workforce: {
    activeCount: number;
    totalCount: number;
    maleCount: number;
    femaleCount: number;
    otherCount: number;
    unspecifiedGenderCount: number;
    averageAge: number | null;
    educationBreakdown: Array<{ label: string; count: number }>;
  };
  attendanceAndLeave: {
    totalAttendanceEvents: number;
    lateCount: number;
    absentCount: number;
    leaveTotalCount: number;
    leavePendingCount: number;
    leaveApprovedCount: number;
    leaveApprovedDays: number;
  };
  kpi: {
    overallScore: number | null;
    delta: number | null;
    status: KpiScoreStatus;
    totalEvaluations: number;
    approvedEvaluations: number;
    latestCycleLabel: string | null;
    scorecards: DepartmentKpiScorecard[];
    recentEvaluations: Array<{
      cycleLabel: string;
      employeeName: string;
      departmentCode: string;
      weightedScore: number;
      status: string;
    }>;
  };
  financeAndBudget: {
    canViewSensitive: boolean;
    totalNetPayrollLak: number | null;
    payrollRecordCount: number;
    allocatedBudgetLak: number;
    actualExpenditureLak: number;
    committedLak: number;
    trackedSpendLak: number;
    varianceLak: number;
    utilizationPct: number;
    budgetStatus: BudgetTrackingStatus;
    budgetRows: DepartmentBudgetRow[];
    openProcurementCount: number;
    openProcurementLak: number;
    activeContractsCount: number;
    totalContractsCount: number;
    activeContractsValueLak: number;
  };
  operations: {
    documentsTotal: number;
    documentsInReview: number;
    assetsTotal: number;
    vehiclesTotal: number;
    vehiclesAvailable: number;
    trainingCount: number;
    businessTripsCount: number;
  };
  comparisonRows: DepartmentComparisonRow[];
  roster: DepartmentRosterRow[];
  highlights: string[];
}

export interface BuildDepartmentSummaryInput {
  profile: UserProfile;
  lang: LanguageCode;
  departmentId: string;
  fiscalYear: number;
  units: OrganizationalUnit[];
  employees: EmployeeRecord[];
  attendanceEvents: AttendanceEventRecord[];
  leaveRequests: LeaveRequestRecord[];
  payrollRecords: PayrollRecordItem[];
  kpiEvaluations: KpiEvaluationRecord[];
  documents: DocumentRecord[];
  purchaseRequests: PurchaseRequestRecord[];
  contracts: ContractRecord[];
  assets: AssetRecord[];
  vehicles: VehicleRecord[];
  departmentBudgets?: DepartmentBudgetRecord[];
  businessTrips?: BusinessTripRecord[];
  trainingEnrollments?: TrainingEnrollmentRecord[];
  benefitRequests?: BenefitRequestRecord[];
  nowIso?: string;
}

export function escapeHtml(value: unknown): string {
  const str = String(value ?? '');
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function generateDepartmentReportReference(departmentCode: string, nowIso?: string): string {
  const iso = nowIso || new Date().toISOString();
  const yyyymmdd = iso.slice(0, 10).replace(/-/g, '');
  const cleanCode = formatDepartmentCode(departmentCode || 'ALL').replace(/[^A-Z0-9-]/gi, '').toUpperCase();
  return `LHSE/DSR/${cleanCode}/${yyyymmdd}`;
}

export function getDefaultSignatories(
  profile: UserProfile,
  departmentCode: string,
  departmentName: string,
  lang: LanguageCode
): DepartmentSummarySignatories {
  const isLo = lang === 'lo';
  const preparedByName = profile.displayName || profile.email || (isLo ? 'ພະນັກງານວິຊາການ' : 'Report Officer');
  const preparedByTitle = translateRole(profile.roleTemplate, lang);

  if (departmentCode === 'ALL') {
    return {
      preparedByName,
      preparedByTitle,
      reviewedByName: '',
      reviewedByTitle: isLo
        ? 'ຫົວໜ້າພະແນກບໍລິຫານ-ການເງິນ'
        : 'Head of Administration & Finance Dept.',
      approvedByName: '',
      approvedByTitle: isLo
        ? 'ຜູ້ອຳນວຍການໃຫຍ່ ລັດວິສາຫະກິດຖືຮຸ້ນລາວ'
        : 'Managing Director, LHSE'
    };
  }

  return {
    preparedByName,
    preparedByTitle,
    reviewedByName: '',
    reviewedByTitle: isLo
      ? `ຫົວໜ້າ${departmentName}`
      : `Head of ${departmentName}`,
    approvedByName: '',
    approvedByTitle: isLo
      ? 'ຄະນະອຳນວຍການ ລັດວິສາຫະກິດຖືຮຸ້ນລາວ'
      : 'Executive Management, LHSE'
  };
}

export function getKpiStatusText(status: KpiScoreStatus, lang: LanguageCode): string {
  const isLo = lang === 'lo';
  switch (status) {
    case 'EXCELLENT':
      return isLo ? 'ດີເລີດ (≥85)' : 'Excellent (≥85)';
    case 'ON_TARGET':
      return isLo ? 'ຕາມເປົ້າໝາຍ' : 'On Target';
    case 'NEEDS_ATTENTION':
      return isLo ? 'ຄວນປັບປຸງ' : 'Needs Attention';
    case 'CRITICAL':
      return isLo ? 'ຕ່ຳກວ່າເກນ' : 'Critical';
    default:
      return isLo ? 'ຍັງບໍ່ມີຂໍ້ມູນ' : 'No Data';
  }
}

export function getBudgetStatusText(status: BudgetTrackingStatus, lang: LanguageCode): string {
  const isLo = lang === 'lo';
  switch (status) {
    case 'ON_TRACK':
      return isLo ? 'ຢູ່ໃນແຜນ' : 'On Track';
    case 'NEAR_LIMIT':
      return isLo ? 'ໃກ້ເກີນງົບ' : 'Near Limit';
    case 'OVER_BUDGET':
      return isLo ? 'ເກີນງົບປະມານ' : 'Over Budget';
    default:
      return isLo ? 'ຍັງບໍ່ໄດ້ຕັ້ງງົບ' : 'No Budget';
  }
}

export function getClassificationLabel(
  classification: DepartmentSummaryReportOptions['classification'],
  lang: LanguageCode
): string {
  const isLo = lang === 'lo';
  switch (classification) {
    case 'CONFIDENTIAL':
      return isLo ? 'ເອກະສານລັບພາຍໃນ' : 'CONFIDENTIAL';
    case 'PUBLIC_RELEASE':
      return isLo ? 'ເຜີຍແຜ່ທົ່ວໄປ' : 'OFFICIAL PUBLIC';
    default:
      return isLo ? 'ເອກະສານທາງການພາຍໃນ' : 'OFFICIAL INTERNAL';
  }
}

function deriveOverallKpiStatus(score: number | null): KpiScoreStatus {
  if (score === null) return 'NO_DATA';
  if (score >= 85) return 'EXCELLENT';
  if (score >= 70) return 'ON_TARGET';
  if (score >= 55) return 'NEEDS_ATTENTION';
  return 'CRITICAL';
}

function deriveOverallBudgetStatus(allocated: number, utilizationPct: number): BudgetTrackingStatus {
  if (allocated <= 0) return 'NO_BUDGET';
  if (utilizationPct > 100) return 'OVER_BUDGET';
  if (utilizationPct >= 85) return 'NEAR_LIMIT';
  return 'ON_TRACK';
}

export function buildDepartmentSummaryReportData(
  input: BuildDepartmentSummaryInput
): DepartmentSummaryReportData {
  const {
    profile,
    lang,
    departmentId,
    fiscalYear,
    units,
    employees,
    attendanceEvents,
    leaveRequests,
    payrollRecords,
    kpiEvaluations,
    documents,
    purchaseRequests,
    contracts,
    assets,
    vehicles,
    departmentBudgets = [],
    businessTrips = [],
    trainingEnrollments = [],
    benefitRequests = []
  } = input;

  const isLo = lang === 'lo';
  const isConsolidated = departmentId === 'ALL';
  const generatedAtIso = input.nowIso || new Date().toISOString();
  const generatedAtLabel = formatVientianeDateTime(generatedAtIso);

  const unit = isConsolidated
    ? null
    : units.find((u) => u.departmentId === departmentId || u.code === departmentId) || null;

  const departmentCode = isConsolidated
    ? 'ALL'
    : formatDepartmentCode(unit?.code || departmentId);
  const departmentNameLo = isConsolidated
    ? 'ສະຫຼຸບລວມທຸກພະແນກໃນຂອບເຂດສິດ'
    : unit?.nameLo || departmentCode;
  const departmentNameEn = isConsolidated
    ? 'Consolidated All Authorized Departments'
    : unit?.nameEn || departmentCode;
  const departmentDisplayName = isLo ? departmentNameLo : departmentNameEn;

  const unitTypeLabel = isConsolidated
    ? isLo
      ? 'ລາຍງານສະຫຼຸບລວມລະດັບອົງກອນ'
      : 'Enterprise Consolidated Summary'
    : unit?.unitType === 'EXECUTIVE_MANAGEMENT'
    ? isLo
      ? 'ໜ່ວຍງານຄະນະອຳນວຍການ'
      : 'Executive Management Unit'
    : isLo
    ? 'ພະແນກການທາງການ'
    : 'Official Department';

  const approvalStatusLabel = unit
    ? translateDomainEnum(unit.approvalStatus, lang)
    : isLo
    ? 'ອະນຸມັດແລ້ວ'
    : 'Approved';

  const matchesDept = (itemDeptId: string): boolean => {
    if (isConsolidated) return true;
    return formatDepartmentCode(itemDeptId) === departmentCode || itemDeptId === departmentId;
  };

  const scopedEmployees = employees.filter((e) => matchesDept(e.departmentId));
  const activeEmployees = scopedEmployees.filter(
    (e) => e.employmentStatus === 'ACTIVE' && e.status === 'ACTIVE'
  );
  const scopedAttendance = attendanceEvents.filter((a) => matchesDept(a.departmentId));
  const scopedLeaves = leaveRequests.filter((l) => matchesDept(l.departmentId));
  const scopedPayroll = payrollRecords.filter((p) => matchesDept(p.departmentId));
  const scopedKpi = kpiEvaluations.filter((k) => matchesDept(k.departmentId));
  const scopedDocuments = documents.filter((d) => matchesDept(d.departmentId));
  const scopedPrs = purchaseRequests.filter((pr) => matchesDept(pr.departmentId));
  const scopedContracts = contracts.filter((c) => matchesDept(c.departmentId));
  const scopedAssets = assets.filter((a) => matchesDept(a.departmentId));
  const scopedVehicles = isConsolidated
    ? vehicles
    : vehicles.filter((v) => matchesDept(v.departmentId));
  const scopedTraining = trainingEnrollments.filter((tr) => matchesDept(tr.departmentId));
  const scopedTrips = businessTrips.filter((bt) => matchesDept(bt.departmentId));

  // Workforce demographics
  let maleCount = 0;
  let femaleCount = 0;
  let otherCount = 0;
  let unspecifiedGenderCount = 0;
  let ageSum = 0;
  let ageKnownCount = 0;
  const eduCounts = new Map<string, number>();

  for (const emp of scopedEmployees) {
    if (emp.gender === 'MALE') maleCount += 1;
    else if (emp.gender === 'FEMALE') femaleCount += 1;
    else if (emp.gender === 'OTHER') otherCount += 1;
    else unspecifiedGenderCount += 1;

    const age = computeAgeYears(emp.birthDate, emp.ageYears);
    if (age !== null) {
      ageSum += age;
      ageKnownCount += 1;
    }

    const eduLabel = categorizeEducationLevel(emp.educationLevel, emp.generalEducation, lang);
    eduCounts.set(eduLabel, (eduCounts.get(eduLabel) || 0) + 1);
  }

  const educationBreakdown = Array.from(eduCounts.entries())
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count);

  const averageAge = ageKnownCount > 0 ? Math.round((ageSum / ageKnownCount) * 10) / 10 : null;

  // Attendance & Leave (LHSE No-Overtime Policy enforced)
  const lateCount = scopedAttendance.filter((a) => a.attendanceStatus === 'LATE').length;
  const absentCount = scopedAttendance.filter((a) => a.attendanceStatus === 'ABSENT').length;
  const leavePendingCount = scopedLeaves.filter((l) =>
    ['SUBMITTED', 'DEPARTMENT_REVIEW', 'HR_REVIEW'].includes(l.status)
  ).length;
  const approvedLeaves = scopedLeaves.filter((l) => l.status === 'APPROVED');
  const leaveApprovedDays = approvedLeaves.reduce((acc, l) => acc + (Number(l.daysRequested) || 0), 0);

  // KPI Scorecards
  const kpiScorecardsResult = buildKpiEvaluationScorecards({
    units,
    kpiEvaluations,
    selectedDepartment: isConsolidated ? 'ALL' : unit?.departmentId || departmentId,
    finalApprovedOnly: false,
    includeUnratedUnits: true,
    lang
  });

  const empNameById = new Map<string, string>();
  for (const emp of employees) {
    empNameById.set(emp.id, isLo ? emp.fullNameLo : emp.fullNameEn || emp.fullNameLo);
    empNameById.set(emp.employeeCode, isLo ? emp.fullNameLo : emp.fullNameEn || emp.fullNameLo);
  }

  const recentEvaluations = [...scopedKpi]
    .sort((a, b) => (b.updatedAt || b.createdAt || '').localeCompare(a.updatedAt || a.createdAt || ''))
    .slice(0, 10)
    .map((k) => ({
      cycleLabel: k.cycleLabel,
      employeeName: empNameById.get(k.employeeId) || k.employeeId,
      departmentCode: formatDepartmentCode(k.departmentId),
      weightedScore: Number(k.weightedScore) || 0,
      status: translateDomainEnum(k.status, lang)
    }));

  const overallScore = kpiScorecardsResult.summary.overallScore;
  const kpiStatus = deriveOverallKpiStatus(overallScore);

  // Budget & Finance
  const budgetResult = buildDepartmentBudgetTracking({
    units,
    departmentBudgets,
    purchaseRequests,
    contracts,
    businessTrips,
    trainingEnrollments,
    benefitRequests,
    assets,
    payrollRecords,
    canViewSensitive: profile.canViewSensitive,
    includePayroll: Boolean(profile.canViewSensitive),
    includeCommitted: true,
    selectedDepartment: isConsolidated ? 'ALL' : unit?.departmentId || departmentId,
    fiscalYear,
    lang
  });

  const openPrs = scopedPrs.filter((p) => !['CLOSED', 'CANCELLED'].includes(p.status));
  const openProcurementLak = openPrs.reduce((acc, p) => acc + (Number(p.estimatedTotalLak) || 0), 0);
  const activeContracts = scopedContracts.filter((c) => c.status === 'ACTIVE');
  const activeContractsValueLak = activeContracts.reduce((acc, c) => acc + (Number(c.valueLak) || 0), 0);

  const totalNetPayrollLak = profile.canViewSensitive
    ? scopedPayroll.reduce((acc, p) => acc + (Number(p.netSalaryLak) || 0), 0)
    : null;

  const budgetStatus = deriveOverallBudgetStatus(
    budgetResult.summary.totalAllocatedLak,
    budgetResult.summary.overallUtilizationPct
  );

  // Comparison rows across departments (used for consolidated report)
  const comparisonRows: DepartmentComparisonRow[] = units.map((u) => {
    const code = formatDepartmentCode(u.code);
    const deptEmps = employees.filter(
      (e) => formatDepartmentCode(e.departmentId) === code || e.departmentId === u.departmentId
    );
    const activeCount = deptEmps.filter(
      (e) => e.employmentStatus === 'ACTIVE' && e.status === 'ACTIVE'
    ).length;
    const sc = kpiScorecardsResult.scorecards.find(
      (s) => s.departmentId === u.departmentId || formatDepartmentCode(s.code) === code
    );
    const br = budgetResult.rows.find(
      (b) => b.departmentId === u.departmentId || formatDepartmentCode(b.departmentCode) === code
    );
    const deptPendingLeaves = leaveRequests.filter(
      (l) =>
        (formatDepartmentCode(l.departmentId) === code || l.departmentId === u.departmentId) &&
        ['SUBMITTED', 'DEPARTMENT_REVIEW', 'HR_REVIEW'].includes(l.status)
    ).length;
    const deptDocsCount = documents.filter(
      (d) => formatDepartmentCode(d.departmentId) === code || d.departmentId === u.departmentId
    ).length;

    return {
      departmentId: u.departmentId,
      code,
      name: isLo ? u.nameLo : u.nameEn,
      activeEmployees: activeCount,
      totalEmployees: deptEmps.length,
      kpiScore: sc?.latestScore ?? null,
      kpiStatus: sc?.status ?? 'NO_DATA',
      allocatedBudgetLak: br?.allocatedBudgetLak ?? 0,
      trackedSpendLak: br?.trackedSpendLak ?? 0,
      budgetUtilizationPct: br?.utilizationPct ?? 0,
      budgetStatus: br?.status ?? 'NO_BUDGET',
      pendingLeaves: deptPendingLeaves,
      documentsCount: deptDocsCount
    };
  });

  // Roster (sorted by employeeCode)
  const roster: DepartmentRosterRow[] = [...scopedEmployees]
    .sort((a, b) => (a.employeeCode || '').localeCompare(b.employeeCode || ''))
    .map((e) => ({
      employeeCode: e.employeeCode || e.id,
      fullName: isLo ? e.fullNameLo : e.fullNameEn || e.fullNameLo,
      positionTitle: e.jobPositionTitle || '—',
      departmentCode: formatDepartmentCode(e.departmentId),
      genderLabel: formatGenderLabel(e.gender, lang),
      educationLabel: categorizeEducationLevel(e.educationLevel, e.generalEducation, lang),
      ageYears: computeAgeYears(e.birthDate, e.ageYears),
      employmentStatus: translateDomainEnum(e.employmentStatus, lang)
    }));

  // Factual auto-derived operational highlights
  const highlights: string[] = [];
  if (budgetStatus === 'OVER_BUDGET') {
    highlights.push(
      isLo
        ? `ການໃຊ້ຈ່າຍງົບປະມານປີ ${fiscalYear} ເກີນແຜນ (${budgetResult.summary.overallUtilizationPct.toFixed(1)}%) — ຕ້ອງການການກວດສອບຈາກພະແນກການເງິນ.`
        : `FY ${fiscalYear} budget utilization (${budgetResult.summary.overallUtilizationPct.toFixed(1)}%) exceeds allocation — requires financial review.`
    );
  } else if (budgetStatus === 'NEAR_LIMIT') {
    highlights.push(
      isLo
        ? `ການໃຊ້ຈ່າຍງົບປະມານປີ ${fiscalYear} ຢູ່ທີ່ ${budgetResult.summary.overallUtilizationPct.toFixed(1)}% (ໃກ້ຮອດຂີດຈຳກັດ).`
        : `FY ${fiscalYear} budget utilization has reached ${budgetResult.summary.overallUtilizationPct.toFixed(1)}% (approaching threshold).`
    );
  }
  if (leavePendingCount > 0) {
    highlights.push(
      isLo
        ? `ມີຄຳຮ້ອງຂໍລາພັກລໍຖ້າການອະນຸມັດຈຳນວນ ${leavePendingCount} ລາຍການ.`
        : `${leavePendingCount} pending leave request(s) awaiting departmental or HR approval.`
    );
  }
  if (overallScore !== null) {
    highlights.push(
      isLo
        ? `ຄະແນນ KPI ສະເລ່ຍຢູ່ທີ່ ${overallScore.toFixed(1)}/100 (${getKpiStatusText(kpiStatus, lang)}) ຈາກທັງໝົດ ${kpiScorecardsResult.summary.totalEvaluations} ລາຍການປະເມີນ.`
        : `Departmental KPI score stands at ${overallScore.toFixed(1)}/100 (${getKpiStatusText(kpiStatus, lang)}) across ${kpiScorecardsResult.summary.totalEvaluations} evaluation(s).`
    );
  }
  if (scopedDocuments.filter((d) => d.status === 'IN_REVIEW').length > 0) {
    const inRev = scopedDocuments.filter((d) => d.status === 'IN_REVIEW').length;
    highlights.push(
      isLo
        ? `ມີເອກະສານຢູ່ລະຫວ່າງກວດສອບຈຳນວນ ${inRev} ສະບັບ.`
        : `${inRev} official document(s) currently in review workflow.`
    );
  }
  if (highlights.length === 0) {
    highlights.push(
      isLo
        ? `ການດຳເນີນງານຂອງ ${departmentDisplayName} ຢູ່ໃນສະພາບປົກກະຕິ ໂດຍມີພະນັກງານປະຈຳການ ${activeEmployees.length} ຄົນ.`
        : `${departmentDisplayName} operations are nominal with ${activeEmployees.length} active personnel recorded.`
    );
  }

  return {
    departmentId,
    departmentCode,
    departmentNameLo,
    departmentNameEn,
    departmentDisplayName,
    isConsolidated,
    unitTypeLabel,
    approvalStatusLabel,
    fiscalYear,
    generatedAtIso,
    generatedAtLabel,
    workforce: {
      activeCount: activeEmployees.length,
      totalCount: scopedEmployees.length,
      maleCount,
      femaleCount,
      otherCount,
      unspecifiedGenderCount,
      averageAge,
      educationBreakdown
    },
    attendanceAndLeave: {
      totalAttendanceEvents: scopedAttendance.length,
      lateCount,
      absentCount,
      leaveTotalCount: scopedLeaves.length,
      leavePendingCount,
      leaveApprovedCount: approvedLeaves.length,
      leaveApprovedDays
    },
    kpi: {
      overallScore,
      delta: kpiScorecardsResult.summary.delta,
      status: kpiStatus,
      totalEvaluations: kpiScorecardsResult.summary.totalEvaluations,
      approvedEvaluations: kpiScorecardsResult.summary.approvedCount,
      latestCycleLabel: kpiScorecardsResult.summary.latestCycleLabel,
      scorecards: kpiScorecardsResult.scorecards,
      recentEvaluations
    },
    financeAndBudget: {
      canViewSensitive: profile.canViewSensitive,
      totalNetPayrollLak,
      payrollRecordCount: scopedPayroll.length,
      allocatedBudgetLak: budgetResult.summary.totalAllocatedLak,
      actualExpenditureLak: budgetResult.summary.totalActualLak,
      committedLak: budgetResult.summary.totalCommittedLak,
      trackedSpendLak: budgetResult.summary.totalTrackedSpendLak,
      varianceLak: budgetResult.summary.netVarianceLak,
      utilizationPct: budgetResult.summary.overallUtilizationPct,
      budgetStatus,
      budgetRows: budgetResult.rows,
      openProcurementCount: openPrs.length,
      openProcurementLak,
      activeContractsCount: activeContracts.length,
      totalContractsCount: scopedContracts.length,
      activeContractsValueLak
    },
    operations: {
      documentsTotal: scopedDocuments.length,
      documentsInReview: scopedDocuments.filter((d) => d.status === 'IN_REVIEW').length,
      assetsTotal: scopedAssets.length,
      vehiclesTotal: scopedVehicles.length,
      vehiclesAvailable: scopedVehicles.filter((v) => v.status === 'AVAILABLE').length,
      trainingCount: scopedTraining.length,
      businessTripsCount: scopedTrips.length
    },
    comparisonRows,
    roster,
    highlights
  };
}

/**
 * Generates crisp vector SVG markup for the Official LHSE Corporate Seal.
 * Used both in the live preview and embedded cleanly in the print/PDF document.
 */
export function getLhseOfficialSealSvg(sizePx = 86, variant: 'header' | 'stamp' = 'header'): string {
  const isStamp = variant === 'stamp';
  if (!isStamp) {
    return getLhseLogoSvgString({
      sizePx,
      idPrefix: 'lhseRptHdr',
      ariaLabel: 'Official LHSE Seal'
    });
  }
  const primary = isStamp ? '#0B2447' : '#0B2447';
  const accent = isStamp ? '#0755AD' : '#B4831D';
  const fillBg = isStamp ? 'none' : '#F8FAFC';
  const idSuffix = isStamp ? 'stamp' : 'hdr';

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${sizePx}" height="${sizePx}" viewBox="0 0 140 140" role="img" aria-label="Official LHSE Seal">
    <defs>
      <path id="lhseTopArc_${idSuffix}" d="M 22,70 A 48,48 0 1,1 118,70" />
      <path id="lhseBotArc_${idSuffix}" d="M 118,74 A 48,48 0 1,1 22,74" />
    </defs>
    <circle cx="70" cy="70" r="66" fill="${fillBg}" stroke="${primary}" stroke-width="2.8" />
    <circle cx="70" cy="70" r="61" fill="none" stroke="${accent}" stroke-width="1.2" stroke-dasharray="3 2" />
    <circle cx="70" cy="70" r="40" fill="none" stroke="${primary}" stroke-width="1.4" />
    <circle cx="70" cy="70" r="36.5" fill="none" stroke="${accent}" stroke-width="0.9" />
    <text font-family="'Plus Jakarta Sans', sans-serif" font-size="7.6" font-weight="700" fill="${primary}" letter-spacing="1.2">
      <textPath href="#lhseTopArc_${idSuffix}" startOffset="50%" text-anchor="middle">LAO STATE ENTERPRISE HOLDING</textPath>
    </text>
    <text font-family="'Phetsarath OT', 'Phetsarath', sans-serif" font-size="8.2" font-weight="700" fill="${primary}">
      <textPath href="#lhseBotArc_${idSuffix}" startOffset="50%" text-anchor="middle">ລັດວິສາຫະກິດຖືຮຸ້ນລາວ</textPath>
    </text>
    <polygon points="15,70 17.5,68.5 18.5,66 19.5,68.5 22,70 19.5,71.5 18.5,74 17.5,71.5" fill="${accent}" />
    <polygon points="118,70 120.5,68.5 121.5,66 122.5,68.5 125,70 122.5,71.5 121.5,74 120.5,71.5" fill="${accent}" />
    <path d="M 70 40 L 89 47 L 89 67 C 89 81 79 91 70 96 C 61 91 51 81 51 67 L 51 47 Z" fill="${isStamp ? 'none' : '#0B2447'}" stroke="${primary}" stroke-width="1.8" />
    <polygon points="70,45 71.7,50 77,50 72.7,53 74.3,58 70,55 65.7,58 67.3,53 63,50 68.3,50" fill="${accent}" />
    <rect x="59" y="61" width="3.5" height="12" rx="0.6" fill="${isStamp ? primary : '#FFFFFF'}" />
    <rect x="65.2" y="58.5" width="3.5" height="14.5" rx="0.6" fill="${isStamp ? primary : '#FFFFFF'}" />
    <rect x="71.4" y="58.5" width="3.5" height="14.5" rx="0.6" fill="${isStamp ? primary : '#FFFFFF'}" />
    <rect x="77.5" y="61" width="3.5" height="12" rx="0.6" fill="${isStamp ? primary : '#FFFFFF'}" />
    <line x1="57" y1="74.5" x2="83" y2="74.5" stroke="${accent}" stroke-width="1.4" />
    <text x="70" y="86.5" text-anchor="middle" font-family="'Plus Jakarta Sans', sans-serif" font-size="11.5" font-weight="800" fill="${isStamp ? primary : '#FFFFFF'}" letter-spacing="1.4">LHSE</text>
  </svg>`;
}

function getStatusPillClass(kind: 'good' | 'info' | 'warn' | 'bad' | 'neutral'): string {
  switch (kind) {
    case 'good':
      return 'badge-good';
    case 'info':
      return 'badge-info';
    case 'warn':
      return 'badge-warn';
    case 'bad':
      return 'badge-bad';
    default:
      return 'badge-neutral';
  }
}

function mapKpiTone(status: KpiScoreStatus): 'good' | 'info' | 'warn' | 'bad' | 'neutral' {
  if (status === 'EXCELLENT') return 'good';
  if (status === 'ON_TARGET') return 'info';
  if (status === 'NEEDS_ATTENTION') return 'warn';
  if (status === 'CRITICAL') return 'bad';
  return 'neutral';
}

function mapBudgetTone(status: BudgetTrackingStatus): 'good' | 'info' | 'warn' | 'bad' | 'neutral' {
  if (status === 'ON_TRACK') return 'good';
  if (status === 'NEAR_LIMIT') return 'warn';
  if (status === 'OVER_BUDGET') return 'bad';
  return 'neutral';
}

/**
 * Generates a standalone, print-optimized A4 Portrait HTML document with
 * official Lao PDR & LHSE Seal Header, Phetsarath OT typography, structured
 * departmental tables, and formal three-column signature + corporate stamp blocks.
 */
export function buildDepartmentSummaryPrintHtml(
  data: DepartmentSummaryReportData,
  options: DepartmentSummaryReportOptions,
  lang: LanguageCode
): string {
  const isLo = lang === 'lo';
  const { sections, signatories } = options;

  const issueDateStr = data.generatedAtIso.slice(0, 10);
  const titleMain = isLo
    ? 'ບົດລາຍງານສະຫຼຸບຜົນການດຳເນີນງານປະຈຳພະແນກ'
    : 'OFFICIAL DEPARTMENT SUMMARY REPORT';
  const titleSub = data.isConsolidated
    ? isLo
      ? 'ສະຫຼຸບລວມທຸກພະແນກໃນຂອບເຂດສິດ · ລັດວິສາຫະກິດຖືຮຸ້ນລາວ (LHSE)'
      : 'Consolidated All Authorized Departments · Lao State Enterprise Holding (LHSE)'
    : `${escapeHtml(data.departmentNameLo)} (${escapeHtml(data.departmentCode)}) · ${escapeHtml(data.departmentNameEn)}`;

  const kpiScoreFormatted =
    data.kpi.overallScore !== null ? `${data.kpi.overallScore.toFixed(1)} / 100` : '—';
  const kpiDeltaFormatted =
    data.kpi.delta !== null
      ? `${data.kpi.delta >= 0 ? '+' : ''}${data.kpi.delta.toFixed(1)}`
      : '—';

  const payrollValueStr = data.financeAndBudget.canViewSensitive
    ? formatCurrencyLak(data.financeAndBudget.totalNetPayrollLak, lang)
    : isLo
    ? 'ຈຳກັດສິດການເຂົ້າເຖິງ'
    : 'Restricted';

  const overviewHtml = sections.includeOverview
    ? `
      <section class="section">
        <div class="section-heading">
          <span class="section-num">01</span>
          <h2>${isLo ? 'ສະຫຼຸບຕົວຊີ້ວັດຫຼັກຂອງພະແນກ' : 'Executive Key Performance Summary'}</h2>
        </div>
        <div class="kpi-grid">
          <div class="kpi-box">
            <div class="kpi-label">${isLo ? 'ພະນັກງານປະຈຳການ' : 'Active Personnel'}</div>
            <div class="kpi-value mono">${data.workforce.activeCount}</div>
            <div class="kpi-sub">${isLo ? `ທັງໝົດ ${data.workforce.totalCount} ຄົນ (ຊາຍ ${data.workforce.maleCount} / ຍິງ ${data.workforce.femaleCount})` : `${data.workforce.totalCount} total (M ${data.workforce.maleCount} / F ${data.workforce.femaleCount})`}</div>
          </div>
          <div class="kpi-box">
            <div class="kpi-label">${isLo ? 'ຄະແນນ KPI ສະເລ່ຍ' : 'Department KPI Score'}</div>
            <div class="kpi-value mono accent-navy">${escapeHtml(kpiScoreFormatted)}</div>
            <div class="kpi-sub">${escapeHtml(getKpiStatusText(data.kpi.status, lang))} · ${isLo ? 'QoQ' : 'Delta'}: ${escapeHtml(kpiDeltaFormatted)}</div>
          </div>
          <div class="kpi-box">
            <div class="kpi-label">${isLo ? 'ອັດຕາໃຊ້ງົບປະມານ' : 'Budget Utilization'}</div>
            <div class="kpi-value mono">${data.financeAndBudget.utilizationPct.toFixed(1)}%</div>
            <div class="kpi-sub">${escapeHtml(getBudgetStatusText(data.financeAndBudget.budgetStatus, lang))} · ${isLo ? 'ປີ' : 'FY'} ${data.fiscalYear}</div>
          </div>
          <div class="kpi-box">
            <div class="kpi-label">${isLo ? 'ລາພັກລໍຖ້າ / ອະນຸມັດ' : 'Pending / Approved Leave'}</div>
            <div class="kpi-value mono">${data.attendanceAndLeave.leavePendingCount} / ${data.attendanceAndLeave.leaveApprovedDays}d</div>
            <div class="kpi-sub">${isLo ? `ລົງເວລາ ${data.attendanceAndLeave.totalAttendanceEvents} ຄັ້ງ` : `${data.attendanceAndLeave.totalAttendanceEvents} attendance logs`}</div>
          </div>
        </div>

        <div class="highlights-box">
          <div class="highlights-title">${isLo ? 'ຂໍ້ສັງເກດຫຼັກຈາກຂໍ້ມູນລະບົບ' : 'Key Operational Highlights'}</div>
          <ul class="highlights-list">
            ${data.highlights.map((h) => `<li>${escapeHtml(h)}</li>`).join('')}
          </ul>
        </div>
      </section>
    `
    : '';

  const comparisonOrKpiHtml = sections.includeKpi
    ? data.isConsolidated
      ? `
      <section class="section avoid-break">
        <div class="section-heading">
          <span class="section-num">02</span>
          <h2>${isLo ? 'ຕາຕະລາງສົມທຽບຜົນງານ ແລະ ງົບປະມານແຍກຕາມພະແນກ' : 'Department Comparative Performance & Budget Matrix'}</h2>
        </div>
        <table class="data-table">
          <thead>
            <tr>
              <th>${isLo ? 'ລະຫັດ' : 'Code'}</th>
              <th>${isLo ? 'ພະແນກ / ໜ່ວຍງານ' : 'Department / Unit'}</th>
              <th class="num">${isLo ? 'ບຸກຄະລາກອນ' : 'Active / Total'}</th>
              <th class="num">${isLo ? 'ຄະແນນ KPI' : 'KPI Score'}</th>
              <th class="center">${isLo ? 'ສະຖານະ KPI' : 'KPI Status'}</th>
              <th class="num">${isLo ? 'ງົບປະມານ (LAK)' : 'Allocated (LAK)'}</th>
              <th class="num">${isLo ? 'ໃຊ້ງົບ %' : 'Util %'}</th>
              <th class="num">${isLo ? 'ລາພັກລໍຖ້າ' : 'Pending Leave'}</th>
            </tr>
          </thead>
          <tbody>
            ${
              data.comparisonRows.length === 0
                ? `<tr><td colspan="8" class="center muted">${isLo ? 'ຍັງບໍ່ມີຂໍ້ມູນພະແນກ' : 'No department records available'}</td></tr>`
                : data.comparisonRows
                    .map(
                      (row) => `
              <tr>
                <td class="mono bold">${escapeHtml(row.code)}</td>
                <td>${escapeHtml(row.name)}</td>
                <td class="num mono">${row.activeEmployees} / ${row.totalEmployees}</td>
                <td class="num mono bold">${row.kpiScore !== null ? row.kpiScore.toFixed(1) : '—'}</td>
                <td class="center"><span class="badge ${getStatusPillClass(mapKpiTone(row.kpiStatus))}">${escapeHtml(getKpiStatusText(row.kpiStatus, lang))}</span></td>
                <td class="num mono">${escapeHtml(formatCurrencyLak(row.allocatedBudgetLak, lang))}</td>
                <td class="num mono">${row.budgetUtilizationPct.toFixed(1)}%</td>
                <td class="num mono">${row.pendingLeaves}</td>
              </tr>`
                    )
                    .join('')
            }
          </tbody>
        </table>
      </section>
      `
      : `
      <section class="section avoid-break">
        <div class="section-heading">
          <span class="section-num">02</span>
          <h2>${isLo ? 'ຜົນການປະເມີນ KPI ຂອງພະແນກ' : 'Departmental KPI Evaluation Summary'}</h2>
        </div>
        <table class="data-table">
          <thead>
            <tr>
              <th>${isLo ? 'ຮອບການປະເມີນ' : 'Evaluation Cycle'}</th>
              <th>${isLo ? 'ພະນັກງານ' : 'Employee'}</th>
              <th class="num">${isLo ? 'ຄະແນນລວມ (100)' : 'Weighted Score'}</th>
              <th class="center">${isLo ? 'ສະຖານະການອະນຸມັດ' : 'Approval Status'}</th>
            </tr>
          </thead>
          <tbody>
            ${
              data.kpi.recentEvaluations.length === 0
                ? `<tr><td colspan="4" class="center muted">${isLo ? 'ຍັງບໍ່ມີບັນທຶກການປະເມີນ KPI ໃນພະແນກນີ້' : 'No KPI evaluation records found for this department'}</td></tr>`
                : data.kpi.recentEvaluations
                    .map(
                      (ev) => `
              <tr>
                <td class="mono">${escapeHtml(ev.cycleLabel)}</td>
                <td>${escapeHtml(ev.employeeName)}</td>
                <td class="num mono bold">${ev.weightedScore.toFixed(1)}</td>
                <td class="center">${escapeHtml(ev.status)}</td>
              </tr>`
                    )
                    .join('')
            }
          </tbody>
        </table>
      </section>
      `
    : '';

  const budgetHtml = sections.includeBudget
    ? `
      <section class="section avoid-break">
        <div class="section-heading">
          <span class="section-num">03</span>
          <h2>${isLo ? `ສະຫຼຸບງົບປະມານ, ການຈັດຊື້ ແລະ ການດຳເນີນງານ (ປີ ${data.fiscalYear})` : `Budget, Procurement & Operational Governance (FY ${data.fiscalYear})`}</h2>
        </div>
        <div class="two-col">
          <table class="kv-table">
            <thead>
              <tr>
                <th colspan="2">${isLo ? 'ການເງິນ ແລະ ງົບປະມານ' : 'Financial & Budget Control'}</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>${isLo ? 'ງົບປະມານທີ່ໄດ້ຮັບອະນຸມັດ' : 'Allocated Budget'}</td>
                <td class="num mono bold">${escapeHtml(formatCurrencyLak(data.financeAndBudget.allocatedBudgetLak, lang))}</td>
              </tr>
              <tr>
                <td>${isLo ? 'ລາຍຈ່າຍຈິງສະສົມ' : 'Actual Expenditure'}</td>
                <td class="num mono">${escapeHtml(formatCurrencyLak(data.financeAndBudget.actualExpenditureLak, lang))}</td>
              </tr>
              <tr>
                <td>${isLo ? 'ລາຍຈ່າຍຜູກພັນ (PR/ສັນຍາ)' : 'Committed Spend'}</td>
                <td class="num mono">${escapeHtml(formatCurrencyLak(data.financeAndBudget.committedLak, lang))}</td>
              </tr>
              <tr>
                <td>${isLo ? 'ຍອດຄົງເຫຼືອ / ເກີນງົບ' : 'Net Budget Variance'}</td>
                <td class="num mono bold ${data.financeAndBudget.varianceLak < 0 ? 'text-danger' : 'text-success'}">${escapeHtml(formatCurrencyLak(data.financeAndBudget.varianceLak, lang))}</td>
              </tr>
              <tr>
                <td>${isLo ? 'ສະຖານະງົບປະມານ' : 'Budget Status'}</td>
                <td class="num"><span class="badge ${getStatusPillClass(mapBudgetTone(data.financeAndBudget.budgetStatus))}">${escapeHtml(getBudgetStatusText(data.financeAndBudget.budgetStatus, lang))} (${data.financeAndBudget.utilizationPct.toFixed(1)}%)</span></td>
              </tr>
              <tr>
                <td>${isLo ? 'ຍອດເງິນເດືອນສຸດທິ (ຕາມສິດ)' : 'Authorized Net Payroll'}</td>
                <td class="num mono">${escapeHtml(payrollValueStr)}</td>
              </tr>
            </tbody>
          </table>

          <table class="kv-table">
            <thead>
              <tr>
                <th colspan="2">${isLo ? 'ການຈັດຊື້, ສັນຍາ, ເອກະສານ ແລະ ຊັບສິນ' : 'Procurement, Contracts & Operations'}</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>${isLo ? 'ຄຳຮ້ອງຈັດຊື້ທີ່ເປີດຢູ່' : 'Open Purchase Requests'}</td>
                <td class="num mono">${data.financeAndBudget.openProcurementCount} (${escapeHtml(formatCurrencyLak(data.financeAndBudget.openProcurementLak, lang))})</td>
              </tr>
              <tr>
                <td>${isLo ? 'ສັນຍາທີ່ມີຜົນບັງຄັບໃຊ້' : 'Active Contracts'}</td>
                <td class="num mono">${data.financeAndBudget.activeContractsCount} / ${data.financeAndBudget.totalContractsCount} (${escapeHtml(formatCurrencyLak(data.financeAndBudget.activeContractsValueLak, lang))})</td>
              </tr>
              <tr>
                <td>${isLo ? 'ເອກະສານທາງການ / ລໍຖ້າກວດ' : 'Official Documents / In Review'}</td>
                <td class="num mono">${data.operations.documentsTotal} / ${data.operations.documentsInReview}</td>
              </tr>
              <tr>
                <td>${isLo ? 'ຊັບສິນໃນຄວາມຮັບຜິດຊອບ' : 'Assigned Assets'}</td>
                <td class="num mono">${data.operations.assetsTotal}</td>
              </tr>
              <tr>
                <td>${isLo ? 'ພາຫະນະພ້ອມໃຊ້ / ທັງໝົດ' : 'Available / Total Fleet'}</td>
                <td class="num mono">${data.operations.vehiclesAvailable} / ${data.operations.vehiclesTotal}</td>
              </tr>
              <tr>
                <td>${isLo ? 'ຝຶກອົບຮົມ / ເດີນທາງປະຕິບັດງານ' : 'Training / Business Trips'}</td>
                <td class="num mono">${data.operations.trainingCount} / ${data.operations.businessTripsCount}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    `
    : '';

  const attendanceHtml = sections.includeAttendanceLeave
    ? `
      <section class="section avoid-break">
        <div class="section-heading">
          <span class="section-num">04</span>
          <h2>${isLo ? 'ສະຖິຕິການເຂົ້າ-ອອກວຽກ, ການລາພັກ ແລະ ໂຄງສ້າງບຸກຄະລາກອນ' : 'Attendance, Leave & Demographics'}</h2>
        </div>
        <div class="two-col">
          <table class="kv-table">
            <thead>
              <tr>
                <th colspan="2">${isLo ? 'ການເຂົ້າ-ອອກວຽກ ແລະ ລາພັກ' : 'Attendance & Leave Summary'}</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>${isLo ? 'ບັນທຶກການລົງເວລາທັງໝົດ' : 'Total Attendance Events'}</td>
                <td class="num mono bold">${data.attendanceAndLeave.totalAttendanceEvents}</td>
              </tr>
              <tr>
                <td>${isLo ? 'ມາຊ້າ / ຂາດວຽກ' : 'Late / Absent Records'}</td>
                <td class="num mono">${data.attendanceAndLeave.lateCount} / ${data.attendanceAndLeave.absentCount}</td>
              </tr>
              <tr>
                <td>${isLo ? 'ຄຳຮ້ອງລາພັກ (ອະນຸມັດ / ລໍຖ້າ)' : 'Leave Requests (Approved / Pending)'}</td>
                <td class="num mono">${data.attendanceAndLeave.leaveApprovedCount} / ${data.attendanceAndLeave.leavePendingCount}</td>
              </tr>
              <tr>
                <td>${isLo ? 'ວັນລາພັກທີ່ອະນຸມັດລວມ' : 'Total Approved Leave Days'}</td>
                <td class="num mono">${data.attendanceAndLeave.leaveApprovedDays} ${isLo ? 'ວັນ' : 'days'}</td>
              </tr>
            </tbody>
          </table>

          <table class="kv-table">
            <thead>
              <tr>
                <th colspan="2">${isLo ? 'ຂໍ້ມູນປະຊາກອນ ແລະ ວຸດທິການສຶກສາ' : 'Workforce Demographics & Education'}</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>${isLo ? 'ອາຍຸສະເລ່ຍຂອງພະນັກງານ' : 'Average Personnel Age'}</td>
                <td class="num mono">${data.workforce.averageAge !== null ? `${data.workforce.averageAge} ${isLo ? 'ປີ' : 'yrs'}` : '—'}</td>
              </tr>
              <tr>
                <td>${isLo ? 'ສັດສ່ວນເພດ (ຊາຍ / ຍິງ)' : 'Gender Ratio (Male / Female)'}</td>
                <td class="num mono">${data.workforce.maleCount} / ${data.workforce.femaleCount}</td>
              </tr>
              ${
                data.workforce.educationBreakdown.length === 0
                  ? `<tr><td>${isLo ? 'ລະດັບການສຶກສາ' : 'Education Breakdown'}</td><td class="num muted">—</td></tr>`
                  : data.workforce.educationBreakdown
                      .slice(0, 4)
                      .map(
                        (ed) => `
              <tr>
                <td>${escapeHtml(ed.label)}</td>
                <td class="num mono">${ed.count} ${isLo ? 'ຄົນ' : ''}</td>
              </tr>`
                      )
                      .join('')
              }
            </tbody>
          </table>
        </div>
      </section>
    `
    : '';

  const rosterLimit = data.isConsolidated ? 20 : 40;
  const visibleRoster = data.roster.slice(0, rosterLimit);
  const rosterHtml = sections.includeRoster
    ? `
      <section class="section">
        <div class="section-heading">
          <span class="section-num">05</span>
          <h2>${isLo ? `ບັນຊີລາຍຊື່ພະນັກງານໃນຂອບເຂດ (${data.roster.length} ຄົນ)` : `Personnel Roster (${data.roster.length} Employees)`}</h2>
        </div>
        <table class="data-table">
          <thead>
            <tr>
              <th>${isLo ? 'ລະຫັດ' : 'Code'}</th>
              <th>${isLo ? 'ຊື່ ແລະ ນາມສະກຸນ' : 'Full Name'}</th>
              <th>${isLo ? 'ຕຳແໜ່ງງານ' : 'Position'}</th>
              ${data.isConsolidated ? `<th>${isLo ? 'ພະແນກ' : 'Dept'}</th>` : ''}
              <th class="center">${isLo ? 'ເພດ' : 'Gender'}</th>
              <th>${isLo ? 'ວຸດທິການສຶກສາ' : 'Education'}</th>
              <th class="center">${isLo ? 'ສະຖານະ' : 'Status'}</th>
            </tr>
          </thead>
          <tbody>
            ${
              visibleRoster.length === 0
                ? `<tr><td colspan="${data.isConsolidated ? 7 : 6}" class="center muted">${isLo ? 'ຍັງບໍ່ມີລາຍຊື່ພະນັກງານໃນພະແນກນີ້' : 'No employee records in scope'}</td></tr>`
                : visibleRoster
                    .map(
                      (emp) => `
              <tr>
                <td class="mono bold">${escapeHtml(emp.employeeCode)}</td>
                <td>${escapeHtml(emp.fullName)}</td>
                <td>${escapeHtml(emp.positionTitle)}</td>
                ${data.isConsolidated ? `<td class="mono">${escapeHtml(emp.departmentCode)}</td>` : ''}
                <td class="center">${escapeHtml(emp.genderLabel)}</td>
                <td>${escapeHtml(emp.educationLabel)}</td>
                <td class="center">${escapeHtml(emp.employmentStatus)}</td>
              </tr>`
                    )
                    .join('')
            }
          </tbody>
        </table>
        ${
          data.roster.length > rosterLimit
            ? `<p class="roster-note">${
                isLo
                  ? `* ສະແດງ ${rosterLimit} ລາຍຊື່ທຳອິດຈາກທັງໝົດ ${data.roster.length} ຄົນ (ສາມາດສົ່ງອອກ CSV ເພື່ອເບິ່ງບັນຊີຄົບຖ້ວນ).`
                  : `* Displaying first ${rosterLimit} of ${data.roster.length} personnel (export CSV for complete directory).`
              }</p>`
            : ''
        }
      </section>
    `
    : '';

  const remarksTrimmed = options.remarks.trim();
  const remarksHtml = remarksTrimmed
    ? `
      <section class="section avoid-break">
        <div class="remarks-box">
          <div class="remarks-title">${isLo ? 'ຄຳເຫັນເພີ່ມເຕີມ ແລະ ຂໍ້ສະເໜີແນະ' : 'Departmental Remarks & Recommendations'}</div>
          <p class="remarks-text">${escapeHtml(remarksTrimmed).replace(/\n/g, '<br />')}</p>
        </div>
      </section>
    `
    : '';

  const signatureHtml = sections.includeSignatureBlock
    ? `
      <section class="signature-section avoid-break">
        <div class="sig-header-line">
          <span>${isLo ? 'ການຢັ້ງຢືນ ແລະ ລົງລາຍເຊັນອະນຸມັດຢ່າງເປັນທາງການ' : 'OFFICIAL VERIFICATION & EXECUTIVE AUTHORIZATION'}</span>
          <span class="mono">${isLo ? 'ນະຄອນຫຼວງວຽງຈັນ, ວັນທີ' : 'Vientiane Capital, Date'}: ${escapeHtml(issueDateStr)}</span>
        </div>
        <div class="sig-grid">
          <div class="sig-col">
            <div class="sig-role-header">${isLo ? 'ຜູ້ສ້າງລາຍງານ' : 'Prepared By'}</div>
            <div class="sig-space"></div>
            <div class="sig-line"></div>
            <div class="sig-name">${escapeHtml(signatories.preparedByName || '........................................')}</div>
            <div class="sig-title">${escapeHtml(signatories.preparedByTitle)}</div>
            <div class="sig-date">${isLo ? 'ວັນທີ' : 'Date'}: ____ / ____ / ________</div>
          </div>

          <div class="sig-col">
            <div class="sig-role-header">${isLo ? 'ຜູ້ກວດສອບ' : 'Reviewed & Verified By'}</div>
            <div class="sig-space"></div>
            <div class="sig-line"></div>
            <div class="sig-name">${escapeHtml(signatories.reviewedByName || '........................................')}</div>
            <div class="sig-title">${escapeHtml(signatories.reviewedByTitle)}</div>
            <div class="sig-date">${isLo ? 'ວັນທີ' : 'Date'}: ____ / ____ / ________</div>
          </div>

          <div class="sig-col sig-col-approved">
            <div class="sig-role-header">${isLo ? 'ຜູ້ອະນຸມັດ' : 'Approved By'}</div>
            <div class="sig-space-approved">
              ${
                sections.includeOfficialSeal
                  ? `<div class="stamp-guide">
                      <div class="stamp-svg">${getLhseOfficialSealSvg(62, 'stamp')}</div>
                      <div class="stamp-caption">${isLo ? 'ປະທັບຕາອົງກອນ' : 'OFFICIAL SEAL'}</div>
                    </div>`
                  : ''
              }
            </div>
            <div class="sig-line"></div>
            <div class="sig-name">${escapeHtml(signatories.approvedByName || '........................................')}</div>
            <div class="sig-title">${escapeHtml(signatories.approvedByTitle)}</div>
            <div class="sig-date">${isLo ? 'ວັນທີ' : 'Date'}: ____ / ____ / ________</div>
          </div>
        </div>
      </section>
    `
    : '';

  return `<!doctype html>
<html lang="${lang}">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(options.referenceNumber)} — ${escapeHtml(data.departmentDisplayName)}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600&family=Phetsarath:wght@400;700&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet" />
  <style>
    @page {
      size: A4 portrait;
      margin: 12mm 13mm 14mm 13mm;
    }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background: #ffffff;
      color: #0F172A;
      font-family: 'Phetsarath OT', 'Phetsarath', 'Plus Jakarta Sans', sans-serif;
      font-size: 11px;
      line-height: 1.55;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .page-wrap {
      width: 100%;
      max-width: 190mm;
      margin: 0 auto;
    }
    .mono {
      font-family: 'JetBrains Mono', 'Phetsarath OT', monospace;
      font-variant-numeric: tabular-nums;
    }
    .bold { font-weight: 700; }
    .num { text-align: right; }
    .center { text-align: center; }
    .muted { color: #64748B; }
    .accent-navy { color: #0B2447; }
    .text-danger { color: #B91C1C; }
    .text-success { color: #047857; }

    /* National Header */
    .national-header {
      text-align: center;
      margin-bottom: 10px;
    }
    .national-title {
      font-size: 12.5px;
      font-weight: 700;
      color: #0B2447;
      margin: 0;
    }
    .national-motto {
      font-size: 10.5px;
      color: #334155;
      margin: 1px 0 3px 0;
    }
    .national-ornament {
      width: 96px;
      height: 2px;
      background: linear-gradient(90deg, transparent, #B4831D, #0B2447, #B4831D, transparent);
      margin: 0 auto;
    }

    /* Official LHSE Seal Letterhead */
    .letterhead {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 14px;
      padding: 8px 0 10px 0;
      border-bottom: 2.5px solid #0B2447;
      position: relative;
    }
    .letterhead::after {
      content: '';
      position: absolute;
      left: 0;
      right: 0;
      bottom: -5px;
      height: 1px;
      background: #B4831D;
    }
    .org-brand {
      display: flex;
      align-items: center;
      gap: 12px;
      flex: 1;
    }
    .seal-container {
      flex-shrink: 0;
      width: 78px;
      height: 78px;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .org-text-lo {
      font-size: 13.5px;
      font-weight: 700;
      color: #0B2447;
      line-height: 1.35;
    }
    .org-text-en {
      font-size: 10.5px;
      font-weight: 700;
      color: #0755AD;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      margin-top: 1px;
    }
    .org-dept-line {
      font-size: 10.5px;
      color: #334155;
      margin-top: 3px;
    }
    .doc-meta {
      text-align: right;
      font-size: 10px;
      color: #1E293B;
      line-height: 1.55;
      border: 1px solid #CBD5E1;
      background: #F8FAFC;
      border-radius: 4px;
      padding: 6px 10px;
      min-width: 195px;
    }
    .doc-meta-row {
      display: flex;
      justify-content: space-between;
      gap: 10px;
    }
    .doc-meta-label {
      color: #64748B;
    }
    .doc-class {
      display: inline-block;
      margin-top: 3px;
      padding: 1px 6px;
      border: 1px solid #0B2447;
      color: #0B2447;
      font-size: 9px;
      font-weight: 700;
      letter-spacing: 0.06em;
      border-radius: 2px;
    }

    /* Report Banner Title */
    .report-title-block {
      text-align: center;
      margin: 14px 0 12px 0;
      padding: 8px 12px;
      background: #F8FAFC;
      border: 1px solid #CBD5E1;
      border-radius: 4px;
    }
    .report-title-block h1 {
      margin: 0;
      font-size: 15px;
      font-weight: 700;
      color: #0B2447;
    }
    .report-subtitle {
      font-size: 11px;
      color: #334155;
      margin-top: 2px;
    }

    /* Sections */
    .section {
      margin-bottom: 13px;
    }
    .avoid-break {
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .section-heading {
      display: flex;
      align-items: center;
      gap: 7px;
      margin-bottom: 6px;
      border-bottom: 1px solid #CBD5E1;
      padding-bottom: 3px;
    }
    .section-num {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 20px;
      height: 18px;
      background: #0B2447;
      color: #ffffff;
      font-family: 'JetBrains Mono', monospace;
      font-size: 9.5px;
      font-weight: 700;
      border-radius: 2px;
    }
    .section-heading h2 {
      margin: 0;
      font-size: 12px;
      font-weight: 700;
      color: #0B2447;
    }

    /* KPI Strip */
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 8px;
    }
    .kpi-box {
      border: 1px solid #CBD5E1;
      border-radius: 4px;
      padding: 7px 9px;
      background: #FFFFFF;
    }
    .kpi-label {
      font-size: 9.5px;
      font-weight: 600;
      color: #475569;
    }
    .kpi-value {
      font-size: 15px;
      font-weight: 700;
      color: #0F172A;
      margin: 2px 0;
    }
    .kpi-sub {
      font-size: 9px;
      color: #64748B;
      line-height: 1.35;
    }

    /* Highlights */
    .highlights-box {
      margin-top: 8px;
      border: 1px solid #CBD5E1;
      background: #F8FAFC;
      border-radius: 4px;
      padding: 7px 10px;
    }
    .highlights-title {
      font-size: 10px;
      font-weight: 700;
      color: #0B2447;
      margin-bottom: 3px;
    }
    .highlights-list {
      margin: 0;
      padding-left: 16px;
      font-size: 10px;
      color: #1E293B;
    }
    .highlights-list li {
      margin-bottom: 2px;
    }

    /* Tables */
    .two-col {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 10px;
    }
    thead {
      display: table-header-group;
    }
    tr {
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .data-table th,
    .kv-table th {
      background: #0B2447;
      color: #FFFFFF;
      font-weight: 600;
      text-align: left;
      padding: 5px 7px;
      border: 1px solid #0B2447;
    }
    .data-table th.num { text-align: right; }
    .data-table th.center { text-align: center; }
    .data-table td,
    .kv-table td {
      padding: 4.5px 7px;
      border: 1px solid #CBD5E1;
      vertical-align: middle;
    }
    .data-table tbody tr:nth-child(even),
    .kv-table tbody tr:nth-child(even) {
      background: #F8FAFC;
    }
    .roster-note {
      font-size: 9.5px;
      color: #64748B;
      margin: 4px 0 0 0;
      font-style: italic;
    }

    /* Status Badges */
    .badge {
      display: inline-block;
      padding: 1px 5px;
      border-radius: 3px;
      font-size: 9px;
      font-weight: 600;
      border: 1px solid transparent;
      white-space: nowrap;
    }
    .badge-good { background: #ECFDF5; color: #065F46; border-color: #A7F3D0; }
    .badge-info { background: #EFF6FF; color: #1E40AF; border-color: #BFDBFE; }
    .badge-warn { background: #FFFBEB; color: #92400E; border-color: #FDE68A; }
    .badge-bad { background: #FEF2F2; color: #991B1B; border-color: #FECACA; }
    .badge-neutral { background: #F1F5F9; color: #475569; border-color: #CBD5E1; }

    /* Remarks */
    .remarks-box {
      border: 1px solid #CBD5E1;
      border-radius: 4px;
      padding: 8px 10px;
      background: #FFFFFF;
    }
    .remarks-title {
      font-size: 10.5px;
      font-weight: 700;
      color: #0B2447;
      margin-bottom: 3px;
    }
    .remarks-text {
      margin: 0;
      font-size: 10.5px;
      color: #1E293B;
    }

    /* Signature & Corporate Seal Block */
    .signature-section {
      margin-top: 16px;
      border: 1px solid #CBD5E1;
      border-radius: 4px;
      padding: 10px 12px 12px 12px;
      background: #FFFFFF;
    }
    .sig-header-line {
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 9.5px;
      font-weight: 700;
      color: #0B2447;
      border-bottom: 1px solid #E2E8F0;
      padding-bottom: 5px;
      margin-bottom: 10px;
    }
    .sig-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 14px;
      text-align: center;
    }
    .sig-col {
      display: flex;
      flex-direction: column;
      align-items: center;
    }
    .sig-role-header {
      font-size: 10.5px;
      font-weight: 700;
      color: #0B2447;
    }
    .sig-space {
      height: 58px;
      width: 100%;
    }
    .sig-space-approved {
      height: 58px;
      width: 100%;
      display: flex;
      align-items: center;
      justify-content: flex-end;
      padding-right: 4px;
      position: relative;
    }
    .stamp-guide {
      display: inline-flex;
      flex-direction: column;
      align-items: center;
      opacity: 0.72;
    }
    .stamp-svg {
      line-height: 0;
    }
    .stamp-caption {
      font-size: 7.5px;
      font-weight: 700;
      color: #0755AD;
      letter-spacing: 0.05em;
      margin-top: -2px;
    }
    .sig-line {
      width: 86%;
      border-bottom: 1px dashed #64748B;
      margin-bottom: 5px;
    }
    .sig-name {
      font-size: 10.5px;
      font-weight: 700;
      color: #0F172A;
    }
    .sig-title {
      font-size: 9.5px;
      color: #475569;
      margin-top: 1px;
    }
    .sig-date {
      font-size: 9px;
      color: #64748B;
      margin-top: 4px;
      font-family: 'JetBrains Mono', 'Phetsarath OT', monospace;
    }

    /* Footer */
    .doc-footer {
      margin-top: 12px;
      padding-top: 6px;
      border-top: 1px solid #CBD5E1;
      display: flex;
      justify-content: space-between;
      font-size: 8.5px;
      color: #64748B;
    }
  </style>
</head>
<body>
  <div class="page-wrap">
    <div class="national-header">
      <p class="national-title">${
        isLo
          ? 'ສາທາລະນະລັດ ປະຊາທິປະໄຕ ປະຊາຊົນລາວ'
          : "LAO PEOPLE'S DEMOCRATIC REPUBLIC"
      }</p>
      <p class="national-motto">${
        isLo
          ? 'ສັນຕິພາບ ເອກະລາດ ປະຊາທິປະໄຕ ເອກະພາບ ວັດທະນາຖາວອນ'
          : 'Peace Independence Democracy Unity Prosperity'
      }</p>
      <div class="national-ornament"></div>
    </div>

    <header class="letterhead">
      <div class="org-brand">
        ${
          sections.includeOfficialSeal
            ? `<div class="seal-container">${getLhseOfficialSealSvg(78, 'header')}</div>`
            : ''
        }
        <div>
          <div class="org-text-lo">ລັດວິສາຫະກິດຖືຮຸ້ນລາວ (LHSE)</div>
          <div class="org-text-en">Lao State Enterprise Holding</div>
          <div class="org-dept-line">
            <strong>${escapeHtml(data.departmentDisplayName)}</strong>
            ${data.isConsolidated ? '' : ` · <span class="mono">${escapeHtml(data.departmentCode)}</span>`}
            · ${escapeHtml(data.unitTypeLabel)}
          </div>
        </div>
      </div>

      <div class="doc-meta">
        <div class="doc-meta-row">
          <span class="doc-meta-label">${isLo ? 'ເລກທີ:' : 'Ref No.:'}</span>
          <span class="mono bold">${escapeHtml(options.referenceNumber)}</span>
        </div>
        <div class="doc-meta-row">
          <span class="doc-meta-label">${isLo ? 'ວັນທີອອກ:' : 'Issue Date:'}</span>
          <span class="mono">${escapeHtml(issueDateStr)}</span>
        </div>
        <div class="doc-meta-row">
          <span class="doc-meta-label">${isLo ? 'ໄລຍະລາຍງານ:' : 'Period:'}</span>
          <span class="mono">${escapeHtml(options.reportPeriodLabel)}</span>
        </div>
        <div class="doc-meta-row">
          <span class="doc-meta-label">${isLo ? 'ປີງົບປະມານ:' : 'Fiscal Year:'}</span>
          <span class="mono">${data.fiscalYear}</span>
        </div>
        <div>
          <span class="doc-class">${escapeHtml(getClassificationLabel(options.classification, lang))}</span>
        </div>
      </div>
    </header>

    <div class="report-title-block">
      <h1>${titleMain}</h1>
      <div class="report-subtitle">${titleSub}</div>
    </div>

    ${overviewHtml}
    ${comparisonOrKpiHtml}
    ${budgetHtml}
    ${attendanceHtml}
    ${rosterHtml}
    ${remarksHtml}
    ${signatureHtml}

    <footer class="doc-footer">
      <span>${isLo ? 'ລັດວິສາຫະກິດຖືຮຸ້ນລາວ (LHSE) · ລະບົບຄຸ້ມຄອງອົງກອນ Smart-HR' : 'Lao State Enterprise Holding (LHSE) · Smart-HR Enterprise System'}</span>
      <span class="mono">${escapeHtml(options.referenceNumber)} · ${escapeHtml(data.generatedAtLabel)} (UTC+7)</span>
    </footer>
  </div>
</body>
</html>`;
}

/**
 * Renders HTML into a temporary hidden iframe and invokes browser print-to-PDF.
 * Avoids window.open() so it works cleanly inside sandboxed iframes.
 */
export function printHtmlDocument(html: string): Promise<void> {
  return new Promise((resolve, reject) => {
    try {
      const iframe = document.createElement('iframe');
      iframe.setAttribute('aria-hidden', 'true');
      iframe.style.position = 'fixed';
      iframe.style.left = '-10000px';
      iframe.style.top = '0';
      iframe.style.width = '210mm';
      iframe.style.height = '297mm';
      iframe.style.border = '0';
      iframe.style.visibility = 'hidden';
      iframe.style.pointerEvents = 'none';
      iframe.style.background = '#ffffff';

      let cleaned = false;
      const cleanup = () => {
        if (cleaned) return;
        cleaned = true;
        window.setTimeout(() => {
          iframe.remove();
        }, 1500);
      };

      document.body.appendChild(iframe);
      const doc = iframe.contentDocument;
      const win = iframe.contentWindow;
      if (!doc || !win) {
        cleanup();
        reject(new Error('Unable to initialize print frame document.'));
        return;
      }

      doc.open();
      doc.write(html);
      doc.close();

      const waitResources = async () => {
        const docFonts = (doc as Document & { fonts?: { ready?: Promise<unknown> } }).fonts;
        if (docFonts?.ready) {
          await Promise.race([
            docFonts.ready.catch(() => {}),
            new Promise((r) => window.setTimeout(r, 900))
          ]);
        }
        const imgs = Array.from(doc.querySelectorAll('img'));
        if (imgs.length > 0) {
          await Promise.race([
            Promise.all(
              imgs.map(
                (img) =>
                  new Promise<void>((resImg) => {
                    if (img.complete) {
                      resImg();
                      return;
                    }
                    img.addEventListener('load', () => resImg(), { once: true });
                    img.addEventListener('error', () => resImg(), { once: true });
                  })
              )
            ),
            new Promise((r) => window.setTimeout(r, 1000))
          ]);
        }
        await new Promise((r) => window.setTimeout(r, 120));
      };

      void waitResources()
        .then(() => {
          try {
            win.focus();
            win.onafterprint = () => {
              cleanup();
            };
            win.print();
            // Keep iframe alive long enough for user to interact with the print dialog
            window.setTimeout(cleanup, 60000);
            resolve();
          } catch (err) {
            cleanup();
            reject(err instanceof Error ? err : new Error('Failed to open print dialog.'));
          }
        })
        .catch((err) => {
          cleanup();
          reject(err instanceof Error ? err : new Error('Print resource load error.'));
        });
    } catch (err) {
      reject(err instanceof Error ? err : new Error('Print initialization error.'));
    }
  });
}
