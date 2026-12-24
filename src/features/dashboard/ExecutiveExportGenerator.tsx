import React from 'react';
import { ChevronDown, Download, FileSignature, FileSpreadsheet, FileText, Loader2, Table } from 'lucide-react';
import { useToast } from '../../hooks/useToast';
import {
  apiFetch,
  exportRowsToCsv,
  formatVientianeDateTime,
  writeAuditLog
} from '../../services/firestoreService';
import { buildExecutiveSummaryCsvExport } from '../../utils/executiveCsvExport';
import { formatCurrencyLak, translateRole } from '../../utils/laoLabels';
import type { DepartmentBudgetTrackingResult, BudgetTrackingStatus } from '../../utils/budgetTracking';
import type { KpiScorecardsResult, KpiScoreStatus } from '../../utils/kpiScorecards';
import type { DepartmentalKpiTrendResult } from '../../utils/kpiTrends';
import { ROLE_ACTION_MATRIX } from '../../types/rbac';
import type { LanguageCode, UserProfile } from '../../types/enterprise';

export interface ExecutiveExportDataset {
  organizationName: string;
  scopeLabel: string;
  fiscalYear: number;
  summary: {
    activeEmployees: number;
    totalEmployees: number;
    todayAttendanceEvents: number;
    todayIso: string;
    pendingLeaves: number;
    approvedOtHours?: number;
    totalNetPayrollLak: number | null;
    payrollRecordCount: number;
    scopedDocuments: number;
    inReviewDocuments: number;
    openProcurementLak: number;
    procurementCount: number;
    activeContracts: number;
    totalContracts: number;
    scopedAssets: number;
    availableVehicles: number;
    totalVehicles: number;
  };
  workforceByDepartment: Array<{ code: string; name: string; employees: number }>;
  genderBreakdown: Array<{ name: string; value: number }>;
  kpiScorecards: KpiScorecardsResult;
  kpiTrends: DepartmentalKpiTrendResult;
  budgetTracking: DepartmentBudgetTrackingResult;
  includePayrollInBudget: boolean;
  includeCommittedInBudget: boolean;
}

function getKpiStatusLabel(status: KpiScoreStatus, isLo: boolean): string {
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

function getKpiBarColor(status: KpiScoreStatus): string {
  switch (status) {
    case 'EXCELLENT':
      return 'bg-emerald-600';
    case 'ON_TARGET':
      return 'bg-blue-600';
    case 'NEEDS_ATTENTION':
      return 'bg-amber-500';
    case 'CRITICAL':
      return 'bg-rose-600';
    default:
      return 'bg-slate-400';
  }
}

function getKpiBadgeStyle(status: KpiScoreStatus): string {
  switch (status) {
    case 'EXCELLENT':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    case 'ON_TARGET':
      return 'bg-blue-50 text-blue-800 border-blue-200';
    case 'NEEDS_ATTENTION':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'CRITICAL':
      return 'bg-rose-50 text-rose-800 border-rose-200';
    default:
      return 'bg-slate-100 text-slate-600 border-slate-200';
  }
}

function getBudgetStatusLabel(status: BudgetTrackingStatus, isLo: boolean): string {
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

function getBudgetBadgeStyle(status: BudgetTrackingStatus): string {
  switch (status) {
    case 'ON_TRACK':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    case 'NEAR_LIMIT':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'OVER_BUDGET':
      return 'bg-rose-50 text-rose-800 border-rose-200';
    default:
      return 'bg-slate-100 text-slate-600 border-slate-200';
  }
}

export const ExecutiveExportActions: React.FC<{
  profile: UserProfile;
  lang: LanguageCode;
  dataset: ExecutiveExportDataset;
  onOpenDeptPdf?: () => void;
}> = ({ profile, lang, dataset, onOpenDeptPdf }) => {
  const { pushToast } = useToast();
  const isLo = lang === 'lo';
  const [menuOpen, setMenuOpen] = React.useState(false);
  const [exportingExcel, setExportingExcel] = React.useState(false);
  const containerRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [menuOpen]);

  const canExport = ROLE_ACTION_MATRIX[profile.roleTemplate]?.includes('EXPORT') ?? false;

  const handleExportCsv = async () => {
    if (!canExport) return;
    setMenuOpen(false);
    const csv = buildExecutiveSummaryCsvExport({ dataset, profile, lang });
    exportRowsToCsv(csv.filename, csv.headers, csv.rows);

    await writeAuditLog(
      profile,
      'EXECUTIVE_DASHBOARD_EXPORTED_CSV',
      'executive_dashboard',
      csv.filename,
      'SUCCESS',
      `Exported ${csv.totalMetricRows} executive summary metric rows to CSV for scope=${dataset.scopeLabel}, FY=${dataset.fiscalYear}.`
    ).catch(() => {});

    pushToast(
      'success',
      isLo
        ? `ດາວໂຫຼດລາຍງານຕົວຊີ້ວັດ CSV ສຳເລັດແລ້ວ (${csv.filename})`
        : `Downloaded executive metrics CSV report (${csv.filename})`
    );
  };

  const handleExportPdf = async () => {
    setMenuOpen(false);
    const generatedAt = formatVientianeDateTime(new Date().toISOString());
    await writeAuditLog(
      profile,
      'EXECUTIVE_DASHBOARD_EXPORTED_PDF',
      'executive_dashboard',
      `executive-pdf-${dataset.fiscalYear}`,
      'SUCCESS',
      `Triggered one-click PDF print report for scope=${dataset.scopeLabel}, FY=${dataset.fiscalYear}, generatedAt=${generatedAt}.`
    ).catch(() => {});

    pushToast(
      'info',
      isLo
        ? 'ກຳລັງເປີດໜ້າພິມ / ບັນທຶກເປັນ PDF (A4 ລວງນອນ)...'
        : 'Opening print dialog to save Executive Summary as PDF (A4 Landscape)...'
    );

    // Defer slightly so toast renders cleanly before print dialog opens
    window.setTimeout(() => {
      window.print();
    }, 150);
  };

  const handleExportExcel = async () => {
    if (!canExport || exportingExcel) return;
    setExportingExcel(true);
    try {
      const nowIso = new Date().toISOString();
      const generatedAtLabel = formatVientianeDateTime(nowIso);
      const payload = {
        lang,
        organizationName: dataset.organizationName,
        scopeLabel: dataset.scopeLabel,
        fiscalYear: dataset.fiscalYear,
        generatedAtLabel,
        preparedBy: profile.displayName || profile.email,
        preparedRoleLabel: translateRole(profile.roleTemplate, lang),
        summary: {
          activeEmployees: dataset.summary.activeEmployees,
          totalEmployees: dataset.summary.totalEmployees,
          todayAttendanceEvents: dataset.summary.todayAttendanceEvents,
          pendingLeaves: dataset.summary.pendingLeaves,
          approvedOtHours: 0,
          totalNetPayrollLak: profile.canViewSensitive ? dataset.summary.totalNetPayrollLak : null,
          payrollRecordCount: dataset.summary.payrollRecordCount,
          scopedDocuments: dataset.summary.scopedDocuments,
          inReviewDocuments: dataset.summary.inReviewDocuments,
          openProcurementLak: dataset.summary.openProcurementLak,
          procurementCount: dataset.summary.procurementCount,
          activeContracts: dataset.summary.activeContracts,
          totalContracts: dataset.summary.totalContracts,
          scopedAssets: dataset.summary.scopedAssets,
          availableVehicles: dataset.summary.availableVehicles,
          totalVehicles: dataset.summary.totalVehicles,
          overallKpiScore: dataset.kpiScorecards.summary.overallScore,
          overallKpiDelta: dataset.kpiScorecards.summary.delta,
          totalKpiEvaluations: dataset.kpiScorecards.summary.totalEvaluations,
          approvedKpiEvaluations: dataset.kpiScorecards.summary.approvedCount,
          latestKpiCycle: dataset.kpiScorecards.summary.latestCycleLabel
        },
        workforceByDepartment: dataset.workforceByDepartment,
        kpiScorecards: dataset.kpiScorecards.scorecards.map((sc) => ({
          code: sc.code,
          name: sc.name,
          latestScore: sc.latestScore,
          previousScore: sc.previousScore,
          delta: sc.delta,
          avgScore: sc.avgScore,
          status: sc.status,
          evalCount: sc.evalCount,
          approvedCount: sc.approvedCount,
          approvedRatePct: sc.approvedRatePct,
          latestCycleLabel: sc.latestCycleLabel
        })),
        kpiTrends: {
          departments: dataset.kpiTrends.departmentSeries.map((d) => ({
            departmentId: d.departmentId,
            code: d.code,
            name: d.name
          })),
          points: dataset.kpiTrends.points.map((pt) => {
            const scoresByDept: Record<string, number | null> = {};
            for (const d of dataset.kpiTrends.departmentSeries) {
              const raw = pt[d.departmentId];
              scoresByDept[d.departmentId] = typeof raw === 'number' ? raw : null;
            }
            return {
              quarterLabel: pt.quarterLabel,
              orgAvg: pt.orgAvg,
              evalCount: pt.evalCount,
              scoresByDept
            };
          })
        },
        budgetTracking: {
          includePayroll: Boolean(profile.canViewSensitive && dataset.includePayrollInBudget),
          includeCommitted: dataset.includeCommittedInBudget,
          totalAllocatedLak: dataset.budgetTracking.summary.totalAllocatedLak,
          totalActualLak: dataset.budgetTracking.summary.totalActualLak,
          totalCommittedLak: dataset.budgetTracking.summary.totalCommittedLak,
          totalTrackedSpendLak: dataset.budgetTracking.summary.totalTrackedSpendLak,
          netVarianceLak: dataset.budgetTracking.summary.netVarianceLak,
          overallUtilizationPct: dataset.budgetTracking.summary.overallUtilizationPct,
          rows: dataset.budgetTracking.rows.map((r) => ({
            departmentCode: r.departmentCode,
            departmentName: r.departmentName,
            allocatedBudgetLak: r.allocatedBudgetLak,
            procurementActualLak: r.procurementActualLak,
            travelOpsAssetsActualLak: r.travelOpsAssetsActualLak,
            payrollActualLak: profile.canViewSensitive ? r.payrollActualLak : 0,
            committedLak: r.committedLak,
            trackedSpendLak: r.trackedSpendLak,
            varianceLak: r.varianceLak,
            utilizationPct: r.utilizationPct,
            status: r.status
          }))
        }
      };

      const blob = await apiFetch<Blob>('/api/v1/exports/executive-dashboard', profile, {
        method: 'POST',
        body: JSON.stringify(payload)
      });

      const dateStr = nowIso.slice(0, 10);
      const filename = `LHSE_Executive_Summary_${dateStr}.xlsx`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);

      await writeAuditLog(
        profile,
        'EXECUTIVE_DASHBOARD_EXPORTED_EXCEL',
        'executive_dashboard',
        filename,
        'SUCCESS',
        `Generated 4-sheet Executive Summary Excel workbook (${dataset.kpiScorecards.scorecards.length} KPI dept scorecards, ${dataset.budgetTracking.rows.length} budget rows).`
      ).catch(() => {});

      pushToast(
        'success',
        isLo
          ? `ດາວໂຫຼດໄຟລ໌ Excel ສະຫຼຸບຜູ້ບໍລິຫານສຳເລັດແລ້ວ (${filename})`
          : `Downloaded Executive Summary Excel workbook (${filename})`
      );
    } catch (err) {
      pushToast(
        'error',
        isLo
          ? `ບໍ່ສາມາດສ້າງໄຟລ໌ Excel ໄດ້: ${err instanceof Error ? err.message : 'ເກີດຂໍ້ຜິດພາດ'}`
          : `Failed to export Excel workbook: ${err instanceof Error ? err.message : 'Unknown error'}`
      );
    } finally {
      setExportingExcel(false);
    }
  };

  if (!canExport) {
    return null;
  }

  return (
    <div ref={containerRef} className="relative inline-flex items-center">
      <button
        type="button"
        onClick={() => setMenuOpen((prev) => !prev)}
        disabled={exportingExcel}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        className="inline-flex items-center gap-2 px-3.5 py-2 rounded-md text-xs font-semibold bg-white hover:bg-slate-50 text-[#0B2447] border border-white/60 shadow-xs transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-65"
        title={
          isLo
            ? 'ສົ່ງອອກຕົວຊີ້ວັດຜູ້ບໍລິຫານທັງໝົດເປັນໄຟລ໌ CSV, PDF ຫຼື Excel'
            : 'Quick-export all executive summary metrics as CSV, PDF, or Excel'
        }
      >
        {exportingExcel ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0755AD]" />
        ) : (
          <Download className="w-3.5 h-3.5 text-[#0755AD]" />
        )}
        <span>
          {exportingExcel
            ? isLo
              ? 'ກຳລັງສົ່ງອອກ...'
              : 'Exporting...'
            : isLo
            ? 'ສົ່ງອອກດ່ວນ (CSV / PDF)'
            : 'Quick Export'}
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-slate-600 transition-transform duration-150 ${
            menuOpen ? 'rotate-180' : ''
          }`}
        />
      </button>

      {menuOpen && (
        <div
          role="menu"
          className="absolute right-0 top-full mt-2 w-72 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-lg py-1.5 z-50 text-left"
        >
          <div className="px-3.5 py-2 border-b border-slate-100 dark:border-slate-800">
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              {isLo ? 'ເລືອກຮູບແບບລາຍງານສົ່ງອອກ' : 'Export Executive Summary'}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {dataset.scopeLabel} · FY {dataset.fiscalYear}
            </div>
          </div>

          <button
            type="button"
            role="menuitem"
            onClick={handleExportCsv}
            className="w-full px-3.5 py-2.5 flex items-start gap-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/80 transition-colors cursor-pointer text-left"
          >
            <Table className="w-4 h-4 text-[#0755AD] dark:text-sky-400 mt-0.5 shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                {isLo ? 'ດາວໂຫຼດລາຍງານ CSV (.csv)' : 'Download Metrics CSV (.csv)'}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {isLo
                  ? 'ລວມ KPI ຫຼັກ, ຄະແນນພະແນກ, ງົບປະມານ ແລະ ສະຖິຕິພະນັກງານ'
                  : 'All core KPIs, dept scorecards, budgets & headcount'}
              </div>
            </div>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={handleExportPdf}
            className="w-full px-3.5 py-2.5 flex items-start gap-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/80 transition-colors cursor-pointer text-left"
          >
            <FileText className="w-4 h-4 text-rose-600 dark:text-rose-400 mt-0.5 shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                {isLo ? 'ລາຍງານສະຫຼຸບ PDF (.pdf)' : 'Download PDF Report (.pdf)'}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {isLo
                  ? 'ບົດລາຍງານຜູ້ບໍລິຫານພ້ອມພິມ (A4 ລວງນອນ)'
                  : 'Print-ready A4 landscape executive briefing'}
              </div>
            </div>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setMenuOpen(false);
              void handleExportExcel();
            }}
            disabled={exportingExcel}
            className="w-full px-3.5 py-2.5 flex items-start gap-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/80 transition-colors cursor-pointer text-left disabled:opacity-60"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-600 dark:text-emerald-400 mt-0.5 shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                {isLo ? 'ໄຟລ໌ Excel 4 ຊີດ (.xlsx)' : 'Excel Workbook (.xlsx)'}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {isLo
                  ? 'ຕາຕະລາງສະຫຼຸບ, KPI, ແນວໂນ້ມໄຕມາດ & ງົບປະມານ'
                  : '4-sheet formatted executive spreadsheet'}
              </div>
            </div>
          </button>

          {onOpenDeptPdf && (
            <div className="mt-1 pt-1 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenDeptPdf();
                }}
                className="w-full px-3.5 py-2.5 flex items-start gap-2.5 hover:bg-amber-50/70 dark:hover:bg-amber-950/30 transition-colors cursor-pointer text-left"
              >
                <FileSignature className="w-4 h-4 text-amber-600 dark:text-amber-400 mt-0.5 shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {isLo ? 'PDF ສະຫຼຸບພະແນກທາງການ (ກາປະທັບ LHSE)' : 'Official LHSE Dept Summary PDF'}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {isLo
                      ? 'ລວມກາປະທັບທາງການ ແລະ ຊ່ອງລາຍເຊັນຜູ້ອະນຸມັດ'
                      : 'Official seal header and approval signature blocks'}
                  </div>
                </div>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export const ExecutivePrintableReport: React.FC<{
  profile: UserProfile;
  lang: LanguageCode;
  dataset: ExecutiveExportDataset;
}> = ({ profile, lang, dataset }) => {
  const isLo = lang === 'lo';
  const generatedAt = formatVientianeDateTime(new Date().toISOString());
  const { summary, kpiScorecards, kpiTrends, budgetTracking, workforceByDepartment, genderBreakdown } = dataset;

  const totalDeptEmployees = workforceByDepartment.reduce((acc, d) => acc + d.employees, 0);

  return (
    <div className="hidden print-only font-lao text-slate-900 space-y-5">
      {/* 1. Official LHSE Briefing Header */}
      <div className="border-b-2 border-[#0B2447] pb-3 flex items-start justify-between gap-4">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wide text-[#0B2447]">
            {dataset.organizationName}
          </p>
          <h1 className="text-xl font-bold text-slate-900 mt-0.5">
            {isLo
              ? 'ລາຍງານສະຫຼຸບສຳລັບຜູ້ບໍລິຫານ ແລະ ຄະແນນ KPI ຕາມພະແນກ'
              : 'Executive Dashboard Summary & Departmental KPI Report'}
          </h1>
          <p className="text-xs text-slate-700 mt-1">
            {isLo ? 'ຂອບເຂດ' : 'Scope'}: <strong>{dataset.scopeLabel}</strong> ·{' '}
            {isLo ? 'ປີງົບປະມານ' : 'Fiscal Year'}: <strong>{dataset.fiscalYear}</strong>
          </p>
        </div>
        <div className="text-right text-[11px] text-slate-700 leading-relaxed">
          <div>
            <strong>{isLo ? 'ວັນເວລາອອກລາຍງານ' : 'Generated'}:</strong> {generatedAt} (Asia/Vientiane)
          </div>
          <div>
            <strong>{isLo ? 'ຜູ້ສ້າງລາຍງານ' : 'Prepared By'}:</strong> {profile.displayName || profile.email}
          </div>
          <div>
            <strong>{isLo ? 'ບົດບາດ' : 'Role'}:</strong> {translateRole(profile.roleTemplate, lang)}
          </div>
        </div>
      </div>

      {/* 2. Executive Key Metrics Grid */}
      <div>
        <h2 className="text-sm font-bold text-[#0B2447] mb-2">
          {isLo ? '1. ສະຫຼຸບຕົວຊີ້ວັດຫຼັກຂອງອົງກອນ' : '1. Executive Key Performance Indicators'}
        </h2>
        <div className="grid grid-cols-5 gap-2.5">
          <div className="border border-slate-300 rounded p-2.5 bg-slate-50">
            <div className="text-[10px] font-semibold text-slate-600">
              {isLo ? 'ພະນັກງານປະຈຳການ' : 'Active Employees'}
            </div>
            <div className="text-base font-bold text-slate-900 mt-0.5 tabular-nums">
              {summary.activeEmployees}
            </div>
            <div className="text-[10px] text-slate-600">
              {summary.totalEmployees} {isLo ? 'ທັງໝົດ' : 'total'}
            </div>
          </div>

          <div className="border border-slate-300 rounded p-2.5 bg-slate-50">
            <div className="text-[10px] font-semibold text-slate-600">
              {isLo ? 'ຄະແນນ KPI ສະເລ່ຍລວມ' : 'Overall KPI Score'}
            </div>
            <div className="text-base font-bold text-[#0B2447] mt-0.5 tabular-nums">
              {kpiScorecards.summary.overallScore !== null
                ? `${kpiScorecards.summary.overallScore.toFixed(1)} / 100`
                : '—'}
            </div>
            <div className="text-[10px] text-slate-600">
              {kpiScorecards.summary.approvedCount}/{kpiScorecards.summary.totalEvaluations}{' '}
              {isLo ? 'ອະນຸມັດແລ້ວ' : 'approved'}
            </div>
          </div>

          <div className="border border-slate-300 rounded p-2.5 bg-slate-50">
            <div className="text-[10px] font-semibold text-slate-600">
              {isLo ? 'ອັດຕາໃຊ້ງົບປະມານ' : 'Budget Utilization'}
            </div>
            <div className="text-base font-bold text-slate-900 mt-0.5 tabular-nums">
              {budgetTracking.summary.overallUtilizationPct.toFixed(1)}%
            </div>
            <div className="text-[10px] text-slate-600">
              {budgetTracking.summary.overBudgetCount} {isLo ? 'ພະແນກເກີນງົບ' : 'over budget'}
            </div>
          </div>

          <div className="border border-slate-300 rounded p-2.5 bg-slate-50">
            <div className="text-[10px] font-semibold text-slate-600">
              {isLo ? 'ລົງເວລາມື້ນີ້ / ລາພັກລໍຖ້າ' : 'Attendance / Pending Leave'}
            </div>
            <div className="text-base font-bold text-slate-900 mt-0.5 tabular-nums">
              {summary.todayAttendanceEvents} / {summary.pendingLeaves}
            </div>
            <div className="text-[10px] text-slate-600">
              {isLo ? 'ນະໂຍບາຍ LHSE: ບໍ່ມີ OT' : 'LHSE No-Overtime Policy'}
            </div>
          </div>

          <div className="border border-slate-300 rounded p-2.5 bg-slate-50">
            <div className="text-[10px] font-semibold text-slate-600">
              {isLo ? 'ຍອດເງິນເດືອນສຸດທິ' : 'Authorized Payroll'}
            </div>
            <div className="text-sm font-bold text-slate-900 mt-0.5 tabular-nums">
              {profile.canViewSensitive
                ? formatCurrencyLak(summary.totalNetPayrollLak, lang)
                : isLo
                ? 'ຈຳກັດສິດ'
                : 'Restricted'}
            </div>
            <div className="text-[10px] text-slate-600">
              {summary.payrollRecordCount} {isLo ? 'ລາຍການ' : 'records'}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-4 gap-2.5 mt-2">
          <div className="border border-slate-200 rounded px-2.5 py-1.5 text-[11px] flex justify-between">
            <span className="text-slate-600">{isLo ? 'ເອກະສານໃນຂອບເຂດ' : 'Scoped Documents'}</span>
            <strong>{summary.scopedDocuments}</strong>
          </div>
          <div className="border border-slate-200 rounded px-2.5 py-1.5 text-[11px] flex justify-between">
            <span className="text-slate-600">{isLo ? 'ຈັດຊື້ທີ່ເປີດຢູ່' : 'Open Procurement'}</span>
            <strong className="tabular-nums">{formatCurrencyLak(summary.openProcurementLak, lang)}</strong>
          </div>
          <div className="border border-slate-200 rounded px-2.5 py-1.5 text-[11px] flex justify-between">
            <span className="text-slate-600">{isLo ? 'ສັນຍາມີຜົນບັງຄັບໃຊ້' : 'Active Contracts'}</span>
            <strong>
              {summary.activeContracts} / {summary.totalContracts}
            </strong>
          </div>
          <div className="border border-slate-200 rounded px-2.5 py-1.5 text-[11px] flex justify-between">
            <span className="text-slate-600">{isLo ? 'ຊັບສິນ / ພາຫະນະພ້ອມໃຊ້' : 'Assets / Avail. Fleet'}</span>
            <strong>
              {summary.scopedAssets} / {summary.availableVehicles}
            </strong>
          </div>
        </div>
      </div>

      {/* 3. Departmental KPI Evaluation Scorecards */}
      <div>
        <h2 className="text-sm font-bold text-[#0B2447] mb-2">
          {isLo ? '2. ຄະແນນການປະເມີນ KPI ແຍກຕາມພະແນກ' : '2. Departmental KPI Evaluation Scorecards'}
        </h2>
        <table className="w-full border-collapse text-[11px]">
          <thead>
            <tr className="bg-[#0B2447] text-white">
              <th className="border border-slate-300 px-2 py-1.5 text-left">{isLo ? 'ລະຫັດ' : 'Code'}</th>
              <th className="border border-slate-300 px-2 py-1.5 text-left">{isLo ? 'ພະແນກ' : 'Department'}</th>
              <th className="border border-slate-300 px-2 py-1.5 text-right">{isLo ? 'ຄະແນນລ່າສຸດ' : 'Latest'}</th>
              <th className="border border-slate-300 px-2 py-1.5 text-left w-36">{isLo ? 'ລະດັບຜົນສຳເລັດ' : 'Progress'}</th>
              <th className="border border-slate-300 px-2 py-1.5 text-right">{isLo ? 'QoQ' : 'Delta'}</th>
              <th className="border border-slate-300 px-2 py-1.5 text-right">{isLo ? 'ສະເລ່ຍ' : 'Avg'}</th>
              <th className="border border-slate-300 px-2 py-1.5 text-center">{isLo ? 'ອະນຸມັດ' : 'Approved'}</th>
              <th className="border border-slate-300 px-2 py-1.5 text-center">{isLo ? 'ສະຖານະ' : 'Status'}</th>
              <th className="border border-slate-300 px-2 py-1.5 text-center">{isLo ? 'ຮອບລ່າສຸດ' : 'Cycle'}</th>
            </tr>
          </thead>
          <tbody>
            {kpiScorecards.scorecards.length === 0 ? (
              <tr>
                <td colSpan={9} className="border border-slate-300 px-3 py-3 text-center text-slate-500">
                  {isLo ? 'ຍັງບໍ່ມີຂໍ້ມູນການປະເມີນ KPI' : 'No KPI evaluation records available'}
                </td>
              </tr>
            ) : (
              kpiScorecards.scorecards.map((sc) => (
                <tr key={sc.departmentId} className="even:bg-slate-50">
                  <td className="border border-slate-300 px-2 py-1.5 font-bold">{sc.code}</td>
                  <td className="border border-slate-300 px-2 py-1.5">{sc.name}</td>
                  <td className="border border-slate-300 px-2 py-1.5 text-right font-bold tabular-nums">
                    {sc.latestScore !== null ? sc.latestScore.toFixed(1) : '—'}
                  </td>
                  <td className="border border-slate-300 px-2 py-1.5">
                    <div className="w-full h-2.5 bg-slate-200 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full ${getKpiBarColor(sc.status)}`}
                        style={{ width: `${sc.fillPercent}%` }}
                      />
                    </div>
                  </td>
                  <td
                    className={`border border-slate-300 px-2 py-1.5 text-right font-semibold tabular-nums ${
                      sc.delta !== null && sc.delta < 0 ? 'text-rose-700' : 'text-emerald-700'
                    }`}
                  >
                    {sc.delta !== null ? `${sc.delta >= 0 ? '+' : ''}${sc.delta.toFixed(1)}` : '—'}
                  </td>
                  <td className="border border-slate-300 px-2 py-1.5 text-right tabular-nums">
                    {sc.avgScore !== null ? sc.avgScore.toFixed(1) : '—'}
                  </td>
                  <td className="border border-slate-300 px-2 py-1.5 text-center tabular-nums">
                    {sc.approvedCount}/{sc.evalCount} ({sc.approvedRatePct.toFixed(0)}%)
                  </td>
                  <td className="border border-slate-300 px-2 py-1.5 text-center">
                    <span className={`inline-block px-1.5 py-0.5 rounded border text-[10px] font-semibold ${getKpiBadgeStyle(sc.status)}`}>
                      {getKpiStatusLabel(sc.status, isLo)}
                    </span>
                  </td>
                  <td className="border border-slate-300 px-2 py-1.5 text-center">
                    {sc.latestCycleLabel || '—'}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* 4. Historical Quarterly KPI Trends Matrix */}
      {kpiTrends.points.length > 0 && (
        <div className="break-inside-avoid">
          <h2 className="text-sm font-bold text-[#0B2447] mb-2">
            {isLo ? '3. ແນວໂນ້ມຄະແນນ KPI ລາຍໄຕມາດ' : '3. Historical Quarterly KPI Trends'}
          </h2>
          <table className="w-full border-collapse text-[11px]">
            <thead>
              <tr className="bg-slate-800 text-white">
                <th className="border border-slate-300 px-2 py-1.5 text-left">{isLo ? 'ໄຕມາດ' : 'Quarter'}</th>
                <th className="border border-slate-300 px-2 py-1.5 text-right">{isLo ? 'ສະເລ່ຍອົງກອນ' : 'Org Avg'}</th>
                <th className="border border-slate-300 px-2 py-1.5 text-right">{isLo ? 'ຈຳນວນປະເມີນ' : 'Evals'}</th>
                {kpiTrends.departmentSeries.map((d) => (
                  <th key={d.departmentId} className="border border-slate-300 px-2 py-1.5 text-right">
                    {d.code}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {kpiTrends.points.map((pt) => (
                <tr key={pt.quarterKey} className="even:bg-slate-50">
                  <td className="border border-slate-300 px-2 py-1 font-semibold">{pt.quarterLabel}</td>
                  <td className="border border-slate-300 px-2 py-1 text-right font-bold text-[#0B2447] tabular-nums">
                    {pt.orgAvg !== null ? pt.orgAvg.toFixed(1) : '—'}
                  </td>
                  <td className="border border-slate-300 px-2 py-1 text-right tabular-nums">{pt.evalCount}</td>
                  {kpiTrends.departmentSeries.map((d) => {
                    const val = pt[d.departmentId];
                    return (
                      <td key={d.departmentId} className="border border-slate-300 px-2 py-1 text-right tabular-nums">
                        {typeof val === 'number' ? val.toFixed(1) : '—'}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* 5. Departmental Budget vs. Actual Table */}
      <div className="break-inside-avoid">
        <h2 className="text-sm font-bold text-[#0B2447] mb-2">
          {isLo
            ? `4. ສະຫຼຸບງົບປະມານທຽບລາຍຈ່າຍຈິງ ປີ ${dataset.fiscalYear}`
            : `4. Departmental Budget vs. Actual Expenditure (FY ${dataset.fiscalYear})`}
        </h2>
        <table className="w-full border-collapse text-[11px]">
          <thead>
            <tr className="bg-[#0B2447] text-white">
              <th className="border border-slate-300 px-2 py-1.5 text-left">{isLo ? 'ລະຫັດ' : 'Code'}</th>
              <th className="border border-slate-300 px-2 py-1.5 text-left">{isLo ? 'ພະແນກ' : 'Department'}</th>
              <th className="border border-slate-300 px-2 py-1.5 text-right">{isLo ? 'ງົບປະມານ' : 'Allocated'}</th>
              <th className="border border-slate-300 px-2 py-1.5 text-right">{isLo ? 'ຈ່າຍຈິງ' : 'Actual'}</th>
              <th className="border border-slate-300 px-2 py-1.5 text-right">{isLo ? 'ຜູກພັນ' : 'Committed'}</th>
              <th className="border border-slate-300 px-2 py-1.5 text-right">{isLo ? 'ລວມຕິດຕາມ' : 'Tracked'}</th>
              <th className="border border-slate-300 px-2 py-1.5 text-right">{isLo ? 'ຄົງເຫຼືອ/ເກີນ' : 'Variance'}</th>
              <th className="border border-slate-300 px-2 py-1.5 text-right">{isLo ? 'ໃຊ້ງົບ %' : 'Util %'}</th>
              <th className="border border-slate-300 px-2 py-1.5 text-center">{isLo ? 'ສະຖານະ' : 'Status'}</th>
            </tr>
          </thead>
          <tbody>
            {budgetTracking.rows.length === 0 ? (
              <tr>
                <td colSpan={9} className="border border-slate-300 px-3 py-3 text-center text-slate-500">
                  {isLo ? 'ຍັງບໍ່ມີຂໍ້ມູນງົບປະມານ' : 'No departmental budget records'}
                </td>
              </tr>
            ) : (
              <>
                {budgetTracking.rows.map((r) => (
                  <tr key={r.departmentId} className="even:bg-slate-50">
                    <td className="border border-slate-300 px-2 py-1 font-bold">{r.departmentCode}</td>
                    <td className="border border-slate-300 px-2 py-1">{r.departmentName}</td>
                    <td className="border border-slate-300 px-2 py-1 text-right tabular-nums">
                      {formatCurrencyLak(r.allocatedBudgetLak, lang)}
                    </td>
                    <td className="border border-slate-300 px-2 py-1 text-right tabular-nums">
                      {formatCurrencyLak(r.actualExpenditureLak, lang)}
                    </td>
                    <td className="border border-slate-300 px-2 py-1 text-right tabular-nums">
                      {formatCurrencyLak(r.committedLak, lang)}
                    </td>
                    <td className="border border-slate-300 px-2 py-1 text-right font-semibold tabular-nums">
                      {formatCurrencyLak(r.trackedSpendLak, lang)}
                    </td>
                    <td
                      className={`border border-slate-300 px-2 py-1 text-right font-semibold tabular-nums ${
                        r.varianceLak < 0 ? 'text-rose-700' : 'text-emerald-700'
                      }`}
                    >
                      {formatCurrencyLak(r.varianceLak, lang)}
                    </td>
                    <td className="border border-slate-300 px-2 py-1 text-right tabular-nums">
                      {r.utilizationPct.toFixed(1)}%
                    </td>
                    <td className="border border-slate-300 px-2 py-1 text-center">
                      <span className={`inline-block px-1.5 py-0.5 rounded border text-[10px] font-semibold ${getBudgetBadgeStyle(r.status)}`}>
                        {getBudgetStatusLabel(r.status, isLo)}
                      </span>
                    </td>
                  </tr>
                ))}
                <tr className="bg-blue-50 font-bold">
                  <td colSpan={2} className="border border-slate-300 px-2 py-1.5 text-[#0B2447]">
                    {isLo ? 'ລວມທັງໝົດ' : 'TOTAL'}
                  </td>
                  <td className="border border-slate-300 px-2 py-1.5 text-right tabular-nums">
                    {formatCurrencyLak(budgetTracking.summary.totalAllocatedLak, lang)}
                  </td>
                  <td className="border border-slate-300 px-2 py-1.5 text-right tabular-nums">
                    {formatCurrencyLak(budgetTracking.summary.totalActualLak, lang)}
                  </td>
                  <td className="border border-slate-300 px-2 py-1.5 text-right tabular-nums">
                    {formatCurrencyLak(budgetTracking.summary.totalCommittedLak, lang)}
                  </td>
                  <td className="border border-slate-300 px-2 py-1.5 text-right tabular-nums">
                    {formatCurrencyLak(budgetTracking.summary.totalTrackedSpendLak, lang)}
                  </td>
                  <td className="border border-slate-300 px-2 py-1.5 text-right tabular-nums">
                    {formatCurrencyLak(budgetTracking.summary.netVarianceLak, lang)}
                  </td>
                  <td className="border border-slate-300 px-2 py-1.5 text-right tabular-nums">
                    {budgetTracking.summary.overallUtilizationPct.toFixed(1)}%
                  </td>
                  <td className="border border-slate-300 px-2 py-1.5" />
                </tr>
              </>
            )}
          </tbody>
        </table>
      </div>

      {/* 6. Workforce Summary & Sign-off */}
      <div className="grid grid-cols-2 gap-4 break-inside-avoid">
        <div>
          <h2 className="text-sm font-bold text-[#0B2447] mb-1.5">
            {isLo ? '5. ການກະຈາຍພະນັກງານຕາມພະແນກ' : '5. Workforce by Department'}
          </h2>
          <table className="w-full border-collapse text-[11px]">
            <thead>
              <tr className="bg-slate-800 text-white">
                <th className="border border-slate-300 px-2 py-1 text-left">{isLo ? 'ລະຫັດ' : 'Code'}</th>
                <th className="border border-slate-300 px-2 py-1 text-left">{isLo ? 'ພະແນກ' : 'Department'}</th>
                <th className="border border-slate-300 px-2 py-1 text-right">{isLo ? 'ຈຳນວນ' : 'Count'}</th>
                <th className="border border-slate-300 px-2 py-1 text-right">%</th>
              </tr>
            </thead>
            <tbody>
              {workforceByDepartment.map((d) => (
                <tr key={d.code} className="even:bg-slate-50">
                  <td className="border border-slate-300 px-2 py-1 font-semibold">{d.code}</td>
                  <td className="border border-slate-300 px-2 py-1">{d.name}</td>
                  <td className="border border-slate-300 px-2 py-1 text-right tabular-nums">{d.employees}</td>
                  <td className="border border-slate-300 px-2 py-1 text-right tabular-nums">
                    {totalDeptEmployees > 0 ? `${((d.employees / totalDeptEmployees) * 100).toFixed(1)}%` : '0.0%'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex flex-col justify-between border border-slate-300 rounded p-3 bg-slate-50">
          <div>
            <h2 className="text-sm font-bold text-[#0B2447] mb-1.5">
              {isLo ? '6. ສັດສ່ວນພະນັກງານຕາມເພດ' : '6. Gender Breakdown'}
            </h2>
            <div className="grid grid-cols-2 gap-2 text-[11px]">
              {genderBreakdown.map((g) => (
                <div key={g.name} className="flex justify-between border-b border-slate-200 py-1">
                  <span>{g.name}</span>
                  <strong className="tabular-nums">{g.value}</strong>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-4 pt-6 mt-4 border-t border-slate-300 text-center text-[10px] text-slate-700">
            <div>
              <div className="h-8 border-b border-dashed border-slate-400 mb-1" />
              <div className="font-semibold">{isLo ? 'ຜູ້ສ້າງລາຍງານ' : 'Prepared By'}</div>
              <div>{profile.displayName || profile.email}</div>
            </div>
            <div>
              <div className="h-8 border-b border-dashed border-slate-400 mb-1" />
              <div className="font-semibold">{isLo ? 'ຜູ້ກວດສອບ' : 'Reviewed By'}</div>
              <div>{isLo ? 'ຫົວໜ້າພະແນກ' : 'Department Head'}</div>
            </div>
            <div>
              <div className="h-8 border-b border-dashed border-slate-400 mb-1" />
              <div className="font-semibold">{isLo ? 'ຜູ້ອະນຸມັດ' : 'Approved By'}</div>
              <div>{isLo ? 'ຄະນະອຳນວຍການ' : 'Executive Management'}</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
