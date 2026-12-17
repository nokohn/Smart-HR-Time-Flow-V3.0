import { formatVientianeDateTime } from '../services/firestoreService';
import { formatCurrencyLak, formatHours, translateRole } from './laoLabels';
import type { ExecutiveExportDataset } from '../features/dashboard/ExecutiveExportGenerator';
import type { LanguageCode, UserProfile } from '../types/enterprise';

export interface ExecutiveCsvExportInput {
  dataset: ExecutiveExportDataset;
  profile: UserProfile;
  lang: LanguageCode;
  exportedAtIso?: string;
}

export interface ExecutiveCsvExportResult {
  filename: string;
  headers: string[];
  rows: Array<Array<string | number>>;
  totalMetricRows: number;
}

function slugifyScope(value: string): string {
  const ascii = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return ascii || 'all';
}

export function buildExecutiveSummaryCsvExport(
  input: ExecutiveCsvExportInput
): ExecutiveCsvExportResult {
  const { dataset, profile, lang, exportedAtIso = new Date().toISOString() } = input;
  const isLo = lang === 'lo';
  const generatedAt = formatVientianeDateTime(exportedAtIso);
  const datePart = exportedAtIso.slice(0, 10);
  const scopeSlug = slugifyScope(dataset.scopeLabel);
  const filename = `LHSE_Executive_Metrics_${scopeSlug}_${datePart}.csv`;

  const headers = isLo
    ? ['ໝວດໝູ່', 'ຕົວຊີ້ວັດ / ໜ່ວຍງານ', 'ຄ່າຫຼັກ', 'ລາຍລະອຽດເພີ່ມເຕີມ', 'ສະຖານະ / ໝາຍເຫດ']
    : ['Section', 'Metric / Unit', 'Primary Value', 'Additional Detail', 'Status / Notes'];

  const rows: Array<Array<string | number>> = [];

  // 0. Report Metadata
  const metaSection = isLo ? 'ຂໍ້ມູນບົດລາຍງານ' : 'Report Metadata';
  rows.push([metaSection, isLo ? 'ອົງກອນ' : 'Organization', dataset.organizationName, '', '']);
  rows.push([
    metaSection,
    isLo ? 'ຂອບເຂດພະແນກ' : 'Department Scope',
    dataset.scopeLabel,
    `${isLo ? 'ປີງົບປະມານ' : 'Fiscal Year'} ${dataset.fiscalYear}`,
    ''
  ]);
  rows.push([
    metaSection,
    isLo ? 'ວັນເວລາສົ່ງອອກ' : 'Generated At',
    `${generatedAt} (Asia/Vientiane)`,
    profile.displayName || profile.email,
    translateRole(profile.roleTemplate, lang)
  ]);

  // 1. Core Executive KPIs
  const kpiSection = isLo ? '1. ຕົວຊີ້ວັດຫຼັກອົງກອນ' : '1. Core Executive KPIs';
  const { summary, kpiScorecards, budgetTracking } = dataset;

  rows.push([
    kpiSection,
    isLo ? 'ພະນັກງານທີ່ຍັງປະຈຳການ' : 'Active Employees',
    summary.activeEmployees,
    `${summary.totalEmployees} ${isLo ? 'ລາຍການທັງໝົດ' : 'total records'}`,
    'ACTIVE'
  ]);
  rows.push([
    kpiSection,
    isLo ? 'ລົງເວລາມື້ນີ້' : "Today's Attendance Events",
    summary.todayAttendanceEvents,
    summary.todayIso,
    ''
  ]);
  rows.push([
    kpiSection,
    isLo ? 'ຄຳຮ້ອງລາພັກລໍຖ້າອະນຸມັດ' : 'Pending Leave Approvals',
    summary.pendingLeaves,
    `${formatHours(summary.approvedOtHours, lang)} ${isLo ? 'ລ່ວງເວລາທີ່ອະນຸມັດ' : 'approved OT'}`,
    summary.pendingLeaves > 0 ? (isLo ? 'ລໍຖ້າອະນຸມັດ' : 'Pending Review') : (isLo ? 'ປົກກະຕິ' : 'Clear')
  ]);
  rows.push([
    kpiSection,
    isLo ? 'ຍອດເງິນເດືອນສຸດທິ (ຕາມສິດ)' : 'Authorized Net Payroll',
    profile.canViewSensitive && summary.totalNetPayrollLak !== null
      ? formatCurrencyLak(summary.totalNetPayrollLak, lang)
      : isLo
      ? 'ຖືກປິດບັງ (ຈຳກັດສິດ)'
      : 'Masked (VIEW_SENSITIVE required)',
    `${summary.payrollRecordCount} ${isLo ? 'ລາຍການ' : 'records'}`,
    profile.canViewSensitive ? (isLo ? 'ອະນຸຍາດເຂົ້າເຖິງ' : 'Authorized') : (isLo ? 'ຈຳກັດສິດ' : 'Restricted')
  ]);
  rows.push([
    kpiSection,
    isLo ? 'ເອກະສານໃນຂອບເຂດສິດ' : 'Scoped Documents',
    summary.scopedDocuments,
    `${summary.inReviewDocuments} ${isLo ? 'ລໍຖ້າກວດສອບ' : 'in review'}`,
    ''
  ]);
  rows.push([
    kpiSection,
    isLo ? 'ຄຳຮ້ອງຈັດຊື້ທີ່ເປີດຢູ່' : 'Open Procurement Total',
    formatCurrencyLak(summary.openProcurementLak, lang),
    `${summary.procurementCount} ${isLo ? 'ໃບສະເໜີຈັດຊື້' : 'purchase requests'}`,
    ''
  ]);
  rows.push([
    kpiSection,
    isLo ? 'ສັນຍາທີ່ມີຜົນບັງຄັບໃຊ້' : 'Active Contracts',
    summary.activeContracts,
    `${summary.totalContracts} ${isLo ? 'ລາຍການທັງໝົດ' : 'total contracts'}`,
    ''
  ]);
  rows.push([
    kpiSection,
    isLo ? 'ຊັບສິນ & ພາຫະນະພ້ອມໃຊ້' : 'Assets & Available Fleet',
    `${summary.scopedAssets} / ${summary.availableVehicles}`,
    `${summary.totalVehicles} ${isLo ? 'ພາຫະນະທັງໝົດ' : 'total vehicles'}`,
    ''
  ]);
  rows.push([
    kpiSection,
    isLo ? 'ຄະແນນ KPI ສະເລ່ຍລວມ' : 'Overall KPI Score',
    kpiScorecards.summary.overallScore !== null
      ? `${kpiScorecards.summary.overallScore.toFixed(1)} / 100`
      : '—',
    `${kpiScorecards.summary.approvedCount}/${kpiScorecards.summary.totalEvaluations} ${isLo ? 'ອະນຸມັດແລ້ວ' : 'approved'}`,
    kpiScorecards.summary.latestCycleLabel || '—'
  ]);
  rows.push([
    kpiSection,
    isLo ? 'ອັດຕາການໃຊ້ງົບປະມານລວມ' : 'Overall Budget Utilization',
    `${budgetTracking.summary.overallUtilizationPct.toFixed(1)}%`,
    `${isLo ? 'ໃຊ້ໄປ' : 'Tracked'} ${formatCurrencyLak(budgetTracking.summary.totalTrackedSpendLak, lang)} / ${formatCurrencyLak(budgetTracking.summary.totalAllocatedLak, lang)}`,
    `${budgetTracking.summary.overBudgetCount} ${isLo ? 'ພະແນກເກີນງົບ' : 'over budget'}`
  ]);

  // 2. Departmental KPI Scorecards
  const scoreSection = isLo ? '2. ຄະແນນ KPI ແຍກຕາມພະແນກ' : '2. Departmental KPI Scorecards';
  kpiScorecards.scorecards.forEach((sc) => {
    const deltaText =
      sc.delta !== null ? `${sc.delta >= 0 ? '+' : ''}${sc.delta.toFixed(1)}` : '—';
    rows.push([
      scoreSection,
      `${sc.code} · ${sc.name}`,
      sc.latestScore !== null ? Number(sc.latestScore.toFixed(1)) : '—',
      `${isLo ? 'ສະເລ່ຍ' : 'Avg'} ${sc.avgScore !== null ? sc.avgScore.toFixed(1) : '—'} · QoQ ${deltaText} · ${sc.approvedCount}/${sc.evalCount}`,
      `${sc.status} (${sc.latestCycleLabel || '—'})`
    ]);
  });

  // 3. Departmental Budget vs. Actual
  const budgetSection = isLo
    ? `3. ງົບປະມານທຽບລາຍຈ່າຍຈິງ (${dataset.fiscalYear})`
    : `3. Budget vs Actual (FY ${dataset.fiscalYear})`;
  budgetTracking.rows.forEach((b) => {
    rows.push([
      budgetSection,
      `${b.departmentCode} · ${b.departmentName}`,
      `${b.utilizationPct.toFixed(1)}%`,
      `${isLo ? 'ງົບ' : 'Allocated'} ${formatCurrencyLak(b.allocatedBudgetLak, lang)} | ${isLo ? 'ຈ່າຍຈິງ+ຜູກພັນ' : 'Tracked'} ${formatCurrencyLak(b.trackedSpendLak, lang)} | ${isLo ? 'ຄົງເຫຼືອ' : 'Variance'} ${formatCurrencyLak(b.varianceLak, lang)}`,
      b.status
    ]);
  });

  // 4. Workforce by Department
  const workforceSection = isLo ? '4. ພະນັກງານຕາມໜ່ວຍງານ' : '4. Workforce by Department';
  dataset.workforceByDepartment.forEach((dept) => {
    rows.push([
      workforceSection,
      `${dept.code} · ${dept.name}`,
      dept.employees,
      isLo ? 'ພະນັກງານທີ່ຍັງປະຈຳການ' : 'Active employees',
      ''
    ]);
  });

  // 5. Gender Breakdown
  const genderSection = isLo ? '5. ສັດສ່ວນພະນັກງານຕາມເພດ' : '5. Gender Distribution';
  dataset.genderBreakdown.forEach((g) => {
    rows.push([genderSection, g.name, g.value, isLo ? 'ຄົນ' : 'employees', '']);
  });

  return {
    filename,
    headers,
    rows,
    totalMetricRows: rows.length
  };
}
