import React from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Award,
  BarChart3,
  CheckCircle2,
  Download,
  Eye,
  FileSpreadsheet,
  Layers,
  Minus,
  Printer,
  ShieldCheck,
  Target,
  TrendingUp,
  Users
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import {
  Button,
  ChartCard,
  DataTable,
  EmptyState,
  FilterPanel,
  KpiCard,
  Modal,
  SearchBox,
  Select,
  StatusBadge,
  type ColumnDef
} from '../../components/ui';
import { useToast } from '../../hooks/useToast';
import { exportRowsToCsv, formatDepartmentCode, formatVientianeDate, writeAuditLog } from '../../services/firestoreService';
import { printHtmlDocument } from '../../utils/departmentSummaryReport';
import { buildKpiEvaluationsCsvExport, formatKpiCycleType, formatKpiPerformanceGrade } from '../../utils/kpiExport';
import {
  buildIndicatorBenchmarksCsvExport,
  buildKpiReportAnalytics,
  buildQuarterlyKpiPrintHtml,
  buildQuarterlyKpiTrendCsvExport,
  formatKpiTierLabel,
  type KpiAnalyticsStatusMode,
  type KpiEvaluationLedgerRow,
  type KpiQuarterFilter,
  type KpiQuarterlyTierPoint
} from '../../utils/kpiReportAnalytics';
import type { DepartmentKpiSeriesMeta, KpiTrendQuarterPoint } from '../../utils/kpiTrends';
import type {
  EmployeeRecord,
  KpiEvaluationRecord,
  LanguageCode,
  OrganizationalUnit,
  UserProfile
} from '../../types/enterprise';

const QUARTER_OPTIONS: Array<{ id: KpiQuarterFilter; labelLo: string; labelEn: string }> = [
  { id: 'ALL', labelLo: 'ທຸກໄຕມາດ', labelEn: 'All Q' },
  { id: 'Q1', labelLo: 'Q1', labelEn: 'Q1' },
  { id: 'Q2', labelLo: 'Q2', labelEn: 'Q2' },
  { id: 'Q3', labelLo: 'Q3', labelEn: 'Q3' },
  { id: 'Q4', labelLo: 'Q4', labelEn: 'Q4' }
];

function renderDelta(delta: number | null, lang: LanguageCode): React.ReactNode {
  if (delta === null) {
    return <span className="text-slate-500 dark:text-slate-400 font-mono-tabular">—</span>;
  }
  if (delta > 0) {
    return (
      <span className="inline-flex items-center gap-0.5 text-xs font-semibold font-mono-tabular text-[#0D7A56] dark:text-emerald-300">
        <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />+{delta}
      </span>
    );
  }
  if (delta < 0) {
    return (
      <span className="inline-flex items-center gap-0.5 text-xs font-semibold font-mono-tabular text-[#C52828] dark:text-rose-300">
        <ArrowDownRight className="w-3.5 h-3.5 shrink-0" />
        {delta}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-0.5 text-xs font-semibold font-mono-tabular text-slate-600 dark:text-slate-300">
      <Minus className="w-3.5 h-3.5 shrink-0" />0.0 {lang === 'lo' ? '' : ''}
    </span>
  );
}

const TrendChartTooltip: React.FC<{
  active?: boolean;
  payload?: Array<{ payload?: KpiTrendQuarterPoint }>;
  series: DepartmentKpiSeriesMeta[];
  showOrgAvg: boolean;
  lang: LanguageCode;
}> = ({ active, payload, series, showOrgAvg, lang }) => {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0]?.payload;
  if (!point) return null;

  const ranked = series
    .map((s) => ({
      meta: s,
      score: point[s.departmentId],
      count: point[`count_${s.departmentId}`]
    }))
    .filter(
      (item): item is { meta: DepartmentKpiSeriesMeta; score: number; count: number } =>
        typeof item.score === 'number'
    )
    .sort((a, b) => b.score - a.score);

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md shadow-lg p-3 text-xs min-w-[230px] space-y-2">
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-1.5">
        <div>
          <div className="font-bold text-[#0B2447] dark:text-slate-100">{point.quarterLabel}</div>
          <div className="text-xs font-mono-tabular text-slate-600 dark:text-slate-300">
            {point.evalCount} {lang === 'lo' ? 'ການປະເມີນ' : 'evaluations'}
          </div>
        </div>
        {showOrgAvg && point.orgAvg !== null && (
          <div className="text-right font-mono-tabular">
            <div className="text-[11px] text-slate-600 dark:text-slate-300">
              {lang === 'lo' ? 'ສະເລ່ຍລວມ' : 'Org Avg'}
            </div>
            <div className="font-bold text-[#0B2447] dark:text-slate-100">{point.orgAvg}</div>
          </div>
        )}
      </div>
      <div className="space-y-1">
        {ranked.map(({ meta, score, count }) => (
          <div key={meta.departmentId} className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-3 h-0.5 shrink-0" style={{ backgroundColor: meta.color }} />
              <span className="font-medium text-slate-700 dark:text-slate-200 truncate">
                {meta.code}
              </span>
            </div>
            <div className="font-mono-tabular text-right shrink-0">
              <span className="font-semibold text-slate-900 dark:text-slate-100">{score}</span>
              <span className="text-slate-500 dark:text-slate-400 ml-1">({count})</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

const TierChartTooltip: React.FC<{
  active?: boolean;
  payload?: Array<{ payload?: KpiQuarterlyTierPoint }>;
  lang: LanguageCode;
}> = ({ active, payload, lang }) => {
  if (!active || !payload || payload.length === 0) return null;
  const pt = payload[0]?.payload;
  if (!pt) return null;
  const isLo = lang === 'lo';

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md shadow-lg p-3 text-xs min-w-[210px] space-y-1.5">
      <div className="font-bold text-[#0B2447] dark:text-slate-100 border-b border-slate-100 dark:border-slate-800 pb-1 flex items-center justify-between">
        <span>{pt.quarterLabel}</span>
        <span className="font-mono-tabular text-slate-600 dark:text-slate-300">
          {pt.evalCount} {isLo ? 'ໃບ' : 'evals'}
        </span>
      </div>
      <div className="flex justify-between gap-3">
        <span className="text-[#0D7A56] dark:text-emerald-300 font-medium">
          {isLo ? 'ດີເລີດ (≥85)' : 'Excellent (≥85)'}
        </span>
        <span className="font-mono-tabular font-semibold">{pt.excellentCount}</span>
      </div>
      <div className="flex justify-between gap-3">
        <span className="text-[#0755AD] dark:text-sky-300 font-medium">
          {isLo ? 'ຕາມເປົ້າ (75–84)' : 'On Target (75–84)'}
        </span>
        <span className="font-mono-tabular font-semibold">{pt.onTargetCount}</span>
      </div>
      <div className="flex justify-between gap-3">
        <span className="text-[#B45309] dark:text-amber-300 font-medium">
          {isLo ? 'ຕ້ອງຕິດຕາມ (60–74)' : 'Attention (60–74)'}
        </span>
        <span className="font-mono-tabular font-semibold">{pt.attentionCount}</span>
      </div>
      <div className="flex justify-between gap-3">
        <span className="text-[#C52828] dark:text-rose-300 font-medium">
          {isLo ? 'ຕ່ຳກວ່າເກນ (<60)' : 'Critical (<60)'}
        </span>
        <span className="font-mono-tabular font-semibold">{pt.criticalCount}</span>
      </div>
    </div>
  );
};

export const KpiAnalyticsReportView: React.FC<{
  profile: UserProfile;
  lang: LanguageCode;
  selectedDepartment: string;
  isCrossDept: boolean;
  authorizedUnits: OrganizationalUnit[];
  units: OrganizationalUnit[];
  employees: EmployeeRecord[];
  kpiEvaluations: KpiEvaluationRecord[];
}> = ({
  profile,
  lang,
  selectedDepartment,
  isCrossDept,
  authorizedUnits,
  units,
  employees,
  kpiEvaluations
}) => {
  const isLo = lang === 'lo';
  const { pushToast } = useToast();

  const [deptFilter, setDeptFilter] = React.useState<string>(selectedDepartment);
  const [yearFilter, setYearFilter] = React.useState<number | 'ALL'>('ALL');
  const [quarterFilter, setQuarterFilter] = React.useState<KpiQuarterFilter>('ALL');
  const [statusMode, setStatusMode] = React.useState<KpiAnalyticsStatusMode>('ALL_ACTIVE');
  const [searchQuery, setSearchQuery] = React.useState('');
  const [showOrgAvg, setShowOrgAvg] = React.useState(true);
  const [hiddenDeptIds, setHiddenDeptIds] = React.useState<string[]>([]);
  const [inspectRow, setInspectRow] = React.useState<KpiEvaluationLedgerRow | null>(null);
  const [printing, setPrinting] = React.useState(false);

  // Sync top-level department selector when changed by user
  React.useEffect(() => {
    setDeptFilter(selectedDepartment);
  }, [selectedDepartment]);

  const effectiveDepartment = isCrossDept
    ? deptFilter
    : deptFilter !== 'ALL' && profile.departmentScopes.includes(deptFilter)
    ? deptFilter
    : profile.departmentId;

  const analytics = React.useMemo(
    () =>
      buildKpiReportAnalytics({
        kpiEvaluations,
        employees,
        units,
        selectedDepartment: effectiveDepartment,
        yearFilter,
        quarterFilter,
        statusMode,
        lang
      }),
    [kpiEvaluations, employees, units, effectiveDepartment, yearFilter, quarterFilter, statusMode, lang]
  );

  // Auto-reset year if selected year no longer exists
  React.useEffect(() => {
    if (
      yearFilter !== 'ALL' &&
      analytics.availableYears.length > 0 &&
      !analytics.availableYears.includes(yearFilter)
    ) {
      setYearFilter('ALL');
    }
  }, [analytics.availableYears, yearFilter]);

  const visibleSeries = React.useMemo(
    () =>
      analytics.departmentalTrends.departmentSeries.filter(
        (s) => !hiddenDeptIds.includes(s.departmentId)
      ),
    [analytics.departmentalTrends.departmentSeries, hiddenDeptIds]
  );

  const toggleDeptSeries = (deptId: string) => {
    setHiddenDeptIds((prev) =>
      prev.includes(deptId) ? prev.filter((id) => id !== deptId) : [...prev, deptId]
    );
  };

  const departmentLabel = React.useMemo(() => {
    if (effectiveDepartment === 'ALL') {
      return isLo ? 'ທຸກພະແນກໃນຂອບເຂດ (LHSE)' : 'All Authorized Departments';
    }
    const found = authorizedUnits.find(
      (u) => u.departmentId === effectiveDepartment || u.id === effectiveDepartment
    );
    if (found) {
      return `${formatDepartmentCode(found.code)} · ${isLo ? found.nameLo : found.nameEn}`;
    }
    return formatDepartmentCode(effectiveDepartment);
  }, [effectiveDepartment, authorizedUnits, isLo]);

  const filteredLedgerRows = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return analytics.ledgerRows;
    return analytics.ledgerRows.filter(
      (r) =>
        r.employeeName.toLowerCase().includes(q) ||
        r.employeeCode.toLowerCase().includes(q) ||
        r.departmentCode.toLowerCase().includes(q) ||
        r.departmentName.toLowerCase().includes(q) ||
        r.quarterLabel.toLowerCase().includes(q) ||
        r.record.cycleLabel.toLowerCase().includes(q)
    );
  }, [analytics.ledgerRows, searchQuery]);

  const handleResetFilters = () => {
    setDeptFilter(selectedDepartment);
    setYearFilter('ALL');
    setQuarterFilter('ALL');
    setStatusMode('ALL_ACTIVE');
    setSearchQuery('');
    setHiddenDeptIds([]);
  };

  const handleExportQuarterlyTrendCsv = async () => {
    const payload = buildQuarterlyKpiTrendCsvExport({
      analytics,
      lang,
      yearFilter,
      quarterFilter,
      selectedDepartment: effectiveDepartment
    });
    exportRowsToCsv(payload.filename, payload.headers, payload.rows);
    await writeAuditLog(
      profile,
      'REPORT_EXPORTED',
      'KPI_QUARTERLY_TREND_REPORT',
      payload.filename,
      'SUCCESS',
      `Exported KPI quarterly matrix (${payload.rows.length} departments)`
    );
    pushToast(
      'success',
      isLo
        ? `ສົ່ງອອກຕາຕະລາງທ່າອ່ຽງ KPI ປະຈຳໄຕມາດ (${payload.rows.length} ພະແນກ)`
        : `Exported quarterly KPI trend matrix (${payload.rows.length} departments)`
    );
  };

  const handleExportDetailedCsv = async () => {
    const detailRecords = analytics.ledgerRows.map((l) => l.record);
    const payload = buildKpiEvaluationsCsvExport({
      evaluations: detailRecords,
      employees,
      units,
      lang,
      cycleFilter: 'ALL',
      statusFilter: statusMode === 'FINAL_APPROVED' ? 'FINAL_APPROVED' : 'ALL',
      selectedDepartment: effectiveDepartment
    });
    exportRowsToCsv(payload.filename, payload.headers, payload.rows);
    await writeAuditLog(
      profile,
      'REPORT_EXPORTED',
      'KPI_DETAILED_REPORT',
      payload.filename,
      'SUCCESS',
      `Exported ${payload.exportedCount} detailed KPI evaluation rows`
    );
    pushToast(
      'success',
      isLo
        ? `ສົ່ງອອກລາຍລະອຽດການປະເມີນ KPI ${payload.exportedCount} ລາຍການ`
        : `Exported ${payload.exportedCount} KPI evaluation records`
    );
  };

  const handleExportIndicatorCsv = async () => {
    const payload = buildIndicatorBenchmarksCsvExport({
      analytics,
      lang,
      yearFilter
    });
    exportRowsToCsv(payload.filename, payload.headers, payload.rows);
    await writeAuditLog(
      profile,
      'REPORT_EXPORTED',
      'KPI_INDICATOR_BENCHMARKS',
      payload.filename,
      'SUCCESS',
      `Exported ${payload.rows.length} KPI indicator benchmarks`
    );
    pushToast(
      'success',
      isLo
        ? `ສົ່ງອອກຜົນວິເຄາະຕົວຊີ້ວັດ KPI ${payload.rows.length} ລາຍການ`
        : `Exported ${payload.rows.length} KPI indicator benchmarks`
    );
  };

  const handlePrintPdf = async () => {
    setPrinting(true);
    try {
      const html = buildQuarterlyKpiPrintHtml({
        analytics,
        lang,
        yearFilter,
        quarterFilter,
        statusMode,
        departmentLabel,
        generatedBy: profile.displayName || profile.email
      });
      await printHtmlDocument(html);
      await writeAuditLog(
        profile,
        'REPORT_PRINTED',
        'KPI_QUARTERLY_TREND_REPORT',
        `${effectiveDepartment}-${yearFilter}-${quarterFilter}`,
        'SUCCESS',
        'Printed KPI Quarterly Performance Trend Report'
      );
    } catch (err) {
      pushToast(
        'error',
        err instanceof Error
          ? err.message
          : isLo
          ? 'ບໍ່ສາມາດເປີດໜ້າພິມລາຍງານ KPI ໄດ້'
          : 'Unable to launch KPI print dialog'
      );
    } finally {
      setPrinting(false);
    }
  };

  const deptOptions = React.useMemo(() => {
    const list: Array<{ value: string; label: string }> = [];
    if (isCrossDept) {
      list.push({
        value: 'ALL',
        label: isLo ? 'ທຸກພະແນກ (LHSE ລວມ)' : 'All Departments (LHSE)'
      });
    }
    authorizedUnits.forEach((u) => {
      list.push({
        value: u.departmentId || u.id,
        label: `${formatDepartmentCode(u.code)} · ${isLo ? u.nameLo : u.nameEn}`
      });
    });
    if (list.length === 0) {
      list.push({
        value: profile.departmentId,
        label: formatDepartmentCode(profile.departmentId)
      });
    }
    return list;
  }, [authorizedUnits, isCrossDept, isLo, profile.departmentId]);

  const yearOptions = React.useMemo(
    () => [
      { value: 'ALL', label: isLo ? 'ທຸກປີປະເມີນ' : 'All Fiscal Years' },
      ...analytics.availableYears.map((yr) => ({
        value: String(yr),
        label: isLo ? `ປີ ${yr}` : `Year ${yr}`
      }))
    ],
    [analytics.availableYears, isLo]
  );

  const statusOptions = React.useMemo(
    () => [
      {
        value: 'ALL_ACTIVE',
        label: isLo ? 'ທຸກສະຖານະ (ຍົກເວັ້ນຮ່າງ)' : 'All Submitted & Reviewed'
      },
      {
        value: 'FINAL_APPROVED',
        label: isLo ? 'ສະເພາະອະນຸມັດສົມບູນ' : 'Final Approved Only'
      }
    ],
    [isLo]
  );

  const ledgerColumns: Array<ColumnDef<KpiEvaluationLedgerRow>> = [
    {
      key: 'employee',
      header: isLo ? 'ພະນັກງານ' : 'Employee',
      sortValue: (r) => r.employeeName,
      render: (r) => (
        <div className="min-w-[160px]">
          <div className="font-semibold text-slate-900 dark:text-slate-100">{r.employeeName}</div>
          <div className="text-xs text-slate-600 dark:text-slate-400 font-mono-tabular">
            {r.employeeCode} · {r.positionTitle}
          </div>
        </div>
      )
    },
    {
      key: 'department',
      header: isLo ? 'ພະແນກ' : 'Dept',
      sortValue: (r) => r.departmentCode,
      render: (r) => (
        <div className="font-mono-tabular text-xs font-semibold text-[#0755AD] dark:text-sky-300">
          {r.departmentCode}
        </div>
      )
    },
    {
      key: 'cycle',
      header: isLo ? 'ໄຕມາດ / ຮອບ' : 'Quarter / Cycle',
      sortValue: (r) => r.quarterKey,
      render: (r) => (
        <div>
          <div className="text-xs font-semibold font-mono-tabular text-slate-900 dark:text-slate-100">
            {r.quarterLabel}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-tabular">
            {r.record.cycleLabel} · {formatKpiCycleType(r.record.cycleType, lang)}
          </div>
        </div>
      )
    },
    {
      key: 'selfSup',
      header: isLo ? 'ຕົນເອງ / ຫົວໜ້າ' : 'Self / Sup',
      align: 'right',
      sortValue: (r) => r.avgSupervisorScore ?? -1,
      render: (r) => (
        <div className="font-mono-tabular text-xs">
          <span className="text-slate-600 dark:text-slate-300">
            {r.avgSelfScore !== null ? r.avgSelfScore : '—'}
          </span>
          <span className="mx-1 text-slate-400">/</span>
          <span className="font-semibold text-slate-900 dark:text-slate-100">
            {r.avgSupervisorScore !== null ? r.avgSupervisorScore : '—'}
          </span>
        </div>
      )
    },
    {
      key: 'weightedScore',
      header: isLo ? 'ຄະແນນຖ່ວງນ້ຳໜັກ' : 'Weighted Score',
      align: 'right',
      sortValue: (r) => r.record.weightedScore,
      render: (r) => (
        <div className="text-right font-mono-tabular">
          <span className="text-sm font-bold text-[#0B2447] dark:text-sky-200">
            {r.record.weightedScore}
          </span>
          <div className="text-[11px] text-slate-600 dark:text-slate-400">
            {formatKpiPerformanceGrade(r.record.weightedScore, lang)}
          </div>
        </div>
      )
    },
    {
      key: 'status',
      header: isLo ? 'ສະຖານະ' : 'Status',
      sortValue: (r) => r.record.status,
      render: (r) => <StatusBadge status={r.record.status} />
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (r) => (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setInspectRow(r)}
          className="whitespace-nowrap"
        >
          <Eye className="w-3.5 h-3.5" />
          <span>{isLo ? 'ເບິ່ງຕົວຊີ້ວັດ' : 'Inspect'}</span>
        </Button>
      )
    }
  ];

  const s = analytics.summary;

  return (
    <div className="space-y-6">
      {/* Header + Action Toolbar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#0755AD] dark:text-sky-400">
            <TrendingUp className="w-4 h-4 shrink-0" />
            <span>
              {isLo
                ? 'ສູນວິເຄາະ KPI ຂັ້ນສູງ & ທ່າອ່ຽງຜົນງານປະຈຳໄຕມາດ'
                : 'Advanced KPI Analytics & Quarterly Performance Trend Center'}
            </span>
          </div>
          <h3 className="text-base font-bold text-[#0B2447] dark:text-white truncate">
            {departmentLabel}
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            {isLo
              ? 'ຄຳນວນຈາກບົດປະເມີນ KPI ຕົວຈິງໃນລະບົບ · ປຽບທຽບປະສິດທິພາບ QoQ · ຕົວຊີ້ວັດຫຼັກ · ຄວາມຄອບຄຸມບຸກຄະລາກອນ'
              : 'Computed live from Firestore KPI evaluations · Quarter-over-quarter comparison · Indicator calibration · Workforce coverage'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button
            variant="outline"
            size="sm"
            disabled={analytics.departmentMatrix.length === 0}
            onClick={handleExportQuarterlyTrendCsv}
          >
            <FileSpreadsheet className="w-4 h-4 text-[#0D7A56]" />
            <span>{isLo ? 'ສົ່ງອອກຕາຕະລາງໄຕມາດ CSV' : 'Quarterly Trend CSV'}</span>
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={analytics.ledgerRows.length === 0}
            onClick={handleExportDetailedCsv}
          >
            <Download className="w-4 h-4 text-[#0755AD]" />
            <span>{isLo ? 'ສົ່ງອອກລາຍລະອຽດ CSV' : 'Detailed KPI CSV'}</span>
          </Button>
          <Button
            variant="primary"
            size="sm"
            disabled={printing || analytics.summary.totalEvaluations === 0}
            onClick={handlePrintPdf}
          >
            <Printer className="w-4 h-4" />
            <span>
              {printing
                ? isLo
                  ? 'ກຳລັງສ້າງ PDF...'
                  : 'Preparing...'
                : isLo
                ? 'ພິມ / PDF ລາຍງານ KPI'
                : 'Print / PDF KPI Report'}
            </span>
          </Button>
        </div>
      </div>

      {/* Interactive Filter Panel */}
      <FilterPanel onReset={handleResetFilters}>
        <div className="min-w-[200px] flex-1">
          <Select
            label={isLo ? 'ພະແນກ / ໜ່ວຍງານ' : 'Department / Unit'}
            value={effectiveDepartment}
            disabled={!isCrossDept && authorizedUnits.length <= 1}
            onChange={(e) => setDeptFilter(e.target.value)}
            options={deptOptions}
          />
        </div>

        <div className="w-full sm:w-40">
          <Select
            label={isLo ? 'ປີງົບປະມານ / ປະເມີນ' : 'Fiscal Year'}
            value={yearFilter === 'ALL' ? 'ALL' : String(yearFilter)}
            onChange={(e) =>
              setYearFilter(e.target.value === 'ALL' ? 'ALL' : Number(e.target.value))
            }
            options={yearOptions}
          />
        </div>

        <div className="space-y-1.5">
          <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
            {isLo ? 'ໄຕມາດ (Quarter)' : 'Quarter'}
          </div>
          <div
            role="group"
            aria-label={isLo ? 'ເລືອກໄຕມາດ' : 'Select Quarter'}
            className="inline-flex items-center rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 p-0.5"
          >
            {QUARTER_OPTIONS.map((q) => {
              const active = quarterFilter === q.id;
              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => setQuarterFilter(q.id)}
                  className={`px-2.5 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#0755AD] text-white'
                      : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {isLo ? q.labelLo : q.labelEn}
                </button>
              );
            })}
          </div>
        </div>

        <div className="w-full sm:w-52">
          <Select
            label={isLo ? 'ຂອບເຂດສະຖານະອະນຸມັດ' : 'Approval Scope'}
            value={statusMode}
            onChange={(e) => setStatusMode(e.target.value as KpiAnalyticsStatusMode)}
            options={statusOptions}
          />
        </div>
      </FilterPanel>

      {/* Empty state if no KPI records match */}
      {s.totalEvaluations === 0 ? (
        <EmptyState
          title={
            isLo
              ? 'ບໍ່ພົບຂໍ້ມູນການປະເມີນ KPI ຕາມເງື່ອນໄຂທີ່ເລືອກ'
              : 'No KPI evaluations match the selected filters'
          }
          description={
            isLo
              ? 'ລອງປ່ຽນປີ, ໄຕມາດ, ຫຼື ປ່ຽນຂອບເຂດສະຖານະຈາກ “ອະນຸມັດສົມບູນ” ເປັນ “ທຸກສະຖານະ” ເພື່ອເບິ່ງຂໍ້ມູນທີ່ກຳລັງດຳເນີນການ'
              : 'Try clearing the year/quarter filter or switching Approval Scope to view in-review evaluations.'
          }
          action={
            <Button variant="outline" size="sm" onClick={handleResetFilters}>
              {isLo ? 'ລ້າງຕົວກອງ' : 'Reset Filters'}
            </Button>
          }
        />
      ) : (
        <>
          {/* 5-Card Executive KPI Analytics Summary Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            <KpiCard
              tone="primary"
              icon={<Award className="w-4 h-4" />}
              title={isLo ? 'ຄະແນນສະເລ່ຍຖ່ວງນ້ຳໜັກ' : 'Weighted Avg Score'}
              value={s.avgScore !== null ? s.avgScore : '—'}
              subtitle={
                isLo
                  ? `ມັດທະຍະຖານ ${s.medianScore ?? '—'} · ຊ່ວງ ${s.minScore ?? '—'}–${s.maxScore ?? '—'}`
                  : `Median ${s.medianScore ?? '—'} · Range ${s.minScore ?? '—'}–${s.maxScore ?? '—'}`
              }
            />

            <KpiCard
              tone="teal"
              icon={<TrendingUp className="w-4 h-4" />}
              title={isLo ? 'ທ່າອ່ຽງໄຕມາດຫຼ້າສຸດ' : 'Latest Quarter Trend'}
              value={s.latestQuarterAvg !== null ? s.latestQuarterAvg : '—'}
              subtitle={
                s.latestQuarterLabel
                  ? `${s.latestQuarterLabel} · QoQ ${
                      s.qoqDelta !== null ? `${s.qoqDelta >= 0 ? '+' : ''}${s.qoqDelta}` : '—'
                    }`
                  : '—'
              }
            />

            <KpiCard
              tone="success"
              icon={<Target className="w-4 h-4" />}
              title={isLo ? 'ບັນລຸເປົ້າໝາຍ (≥75 ຄະແນນ)' : 'Target Attainment (≥75)'}
              value={`${s.targetAttainmentPct}%`}
              subtitle={
                isLo
                  ? `ດີເລີດ ${s.excellentCount} · ຕາມເປົ້າ ${s.onTargetCount} ໃບ`
                  : `Excellent ${s.excellentCount} · On Target ${s.onTargetCount}`
              }
            />

            <KpiCard
              tone="indigo"
              icon={<ShieldCheck className="w-4 h-4" />}
              title={isLo ? 'ອະນຸມັດສົມບູນແລ້ວ' : 'Final Approval Rate'}
              value={`${s.approvalRatePct}%`}
              subtitle={
                isLo
                  ? `${s.finalApprovedCount} ຈາກ ${s.totalEvaluations} ໃບປະເມີນ`
                  : `${s.finalApprovedCount} of ${s.totalEvaluations} evaluations`
              }
            />

            <KpiCard
              tone="info"
              icon={<Users className="w-4 h-4" />}
              title={isLo ? 'ຄວາມຄອບຄຸມບຸກຄະລາກອນ' : 'Staff Coverage'}
              value={`${s.coveragePct}%`}
              subtitle={
                isLo
                  ? `${s.evaluatedStaffCount} / ${s.activeHeadcount} ພະນັກງານ`
                  : `${s.evaluatedStaffCount} / ${s.activeHeadcount} active staff`
              }
            />
          </div>

          {/* Primary Charts Row: Quarterly Trajectory + Tier Distribution */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7">
              <ChartCard
                accent="blue"
                icon={<TrendingUp className="w-4 h-4" />}
                title={
                  isLo
                    ? 'ທ່າອ່ຽງຄະແນນ KPI ປະຈຳໄຕມາດແຍກຕາມພະແນກ'
                    : 'Quarterly KPI Trajectory by Department'
                }
                subtitle={
                  isLo
                    ? 'ເສັ້ນປະສີນ້ຳເງິນເຂັ້ມ: ສະເລ່ຍອົງກອນ · ເສັ້ນຂຽວ: ເກນເປົ້າໝາຍ 80 ຄະແນນ'
                    : 'Dashed navy line: Org Benchmark · Dashed green line: 80-pt target'
                }
                action={
                  <Button
                    variant={showOrgAvg ? 'primary' : 'outline'}
                    size="sm"
                    onClick={() => setShowOrgAvg((v) => !v)}
                  >
                    {isLo ? 'ສະເລ່ຍອົງກອນ' : 'Org Benchmark'}
                  </Button>
                }
              >
                <div className="space-y-3">
                  {/* Interactive department line toggles */}
                  {analytics.departmentalTrends.departmentSeries.length > 1 && (
                    <div className="flex flex-wrap items-center gap-2">
                      {analytics.departmentalTrends.departmentSeries.map((series) => {
                        const visible = !hiddenDeptIds.includes(series.departmentId);
                        return (
                          <button
                            key={series.departmentId}
                            type="button"
                            onClick={() => toggleDeptSeries(series.departmentId)}
                            aria-pressed={visible}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-semibold border transition-colors ${
                              visible
                                ? 'bg-slate-50 dark:bg-slate-800 border-slate-300 dark:border-slate-600 text-slate-900 dark:text-slate-100'
                                : 'bg-transparent border-slate-200 dark:border-slate-800 text-slate-400 dark:text-slate-500 opacity-70'
                            }`}
                          >
                            <span
                              className="w-2.5 h-2.5 rounded-sm shrink-0"
                              style={{ backgroundColor: visible ? series.color : '#94A3B8' }}
                            />
                            <span className="font-mono-tabular">{series.code}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <div className="w-full h-[290px] min-w-0">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart
                        data={analytics.departmentalTrends.points}
                        margin={{ top: 12, right: 16, left: -12, bottom: 4 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" vertical={false} />
                        <XAxis dataKey="quarterLabel" tick={{ fontSize: 11 }} />
                        <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                        <Tooltip
                          content={
                            <TrendChartTooltip
                              series={visibleSeries}
                              showOrgAvg={showOrgAvg}
                              lang={lang}
                            />
                          }
                        />
                        <ReferenceLine
                          y={80}
                          stroke="#15966B"
                          strokeDasharray="4 4"
                          strokeWidth={1.5}
                          label={{
                            value: isLo ? 'ເປົ້າໝາຍ 80' : 'Target 80',
                            position: 'insideTopRight',
                            fill: '#15966B',
                            fontSize: 11
                          }}
                        />
                        {showOrgAvg && (
                          <Line
                            type="monotone"
                            dataKey="orgAvg"
                            name={isLo ? 'ສະເລ່ຍອົງກອນ' : 'Org Benchmark'}
                            stroke="#0B2447"
                            strokeWidth={2.5}
                            strokeDasharray="5 4"
                            dot={{ r: 4, fill: '#0B2447', strokeWidth: 0 }}
                            connectNulls
                            isAnimationActive={false}
                          />
                        )}
                        {visibleSeries.map((series) => (
                          <Line
                            key={series.departmentId}
                            type="monotone"
                            dataKey={series.departmentId}
                            name={series.code}
                            stroke={series.color}
                            strokeWidth={2.2}
                            dot={{ r: 4, strokeWidth: 1.5, stroke: '#FFFFFF', fill: series.color }}
                            activeDot={{ r: 6 }}
                            connectNulls
                            isAnimationActive={false}
                          />
                        ))}
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </ChartCard>
            </div>

            <div className="lg:col-span-5">
              <ChartCard
                accent="emerald"
                icon={<BarChart3 className="w-4 h-4" />}
                title={
                  isLo
                    ? 'ການກະຈາຍລະດັບຜົນງານປະຈຳໄຕມາດ'
                    : 'Quarterly Performance Tier Distribution'
                }
                subtitle={
                  isLo
                    ? 'ຈຳນວນໃບປະເມີນແຍກຕາມລະດັບ: ດີເລີດ / ຕາມເປົ້າ / ຕິດຕາມ / ຕ່ຳກວ່າເກນ'
                    : 'Evaluation volume split across Excellent, On Target, Attention & Critical tiers'
                }
              >
                <div className="w-full h-[320px] min-w-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={analytics.quarterlyTrendAndTiers}
                      margin={{ top: 12, right: 12, left: -16, bottom: 4 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="quarterLabel" tick={{ fontSize: 11 }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                      <Tooltip content={<TierChartTooltip lang={lang} />} />
                      <Legend wrapperStyle={{ fontSize: '11px' }} />
                      <Bar
                        dataKey="excellentCount"
                        stackId="tiers"
                        name={isLo ? 'ດີເລີດ (≥85)' : 'Excellent (≥85)'}
                        fill="#15966B"
                        isAnimationActive={false}
                      />
                      <Bar
                        dataKey="onTargetCount"
                        stackId="tiers"
                        name={isLo ? 'ຕາມເປົ້າ (75–84)' : 'On Target (75–84)'}
                        fill="#0755AD"
                        isAnimationActive={false}
                      />
                      <Bar
                        dataKey="attentionCount"
                        stackId="tiers"
                        name={isLo ? 'ຕິດຕາມ (60–74)' : 'Attention (60–74)'}
                        fill="#E6A126"
                        isAnimationActive={false}
                      />
                      <Bar
                        dataKey="criticalCount"
                        stackId="tiers"
                        name={isLo ? 'ຕ່ຳກວ່າເກນ (<60)' : 'Critical (<60)'}
                        fill="#D64545"
                        radius={[3, 3, 0, 0]}
                        isAnimationActive={false}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </ChartCard>
            </div>
          </div>

          {/* Departmental Quarterly Benchmark Matrix */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <h4 className="text-sm font-bold text-[#0B2447] dark:text-white flex items-center gap-2">
                  <Layers className="w-4 h-4 text-[#0755AD]" />
                  <span>
                    {isLo
                      ? 'ຕາຕະລາງປຽບທຽບຜົນງານປະຈຳໄຕມາດແຍກຕາມພະແນກ'
                      : 'Departmental Quarterly Performance Comparison Matrix'}
                  </span>
                </h4>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  {isLo
                    ? 'ສະແດງຄະແນນສະເລ່ຍແຕ່ລະໄຕມາດ, ອັດຕາຄອບຄຸມພະນັກງານ, ອັດຕາອະນຸມັດ ແລະ ການປ່ຽນແປງ QoQ'
                    : 'Cross-quarter scores, employee evaluation coverage, approval completion, and QoQ change'}
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={handleExportQuarterlyTrendCsv}
              >
                <Download className="w-3.5 h-3.5" />
                <span>{isLo ? 'ສົ່ງອອກ Matrix CSV' : 'Export Matrix CSV'}</span>
              </Button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-700 bg-slate-100/90 dark:bg-slate-800/90 text-slate-800 dark:text-slate-100">
                    <th className="px-4 py-3 font-bold whitespace-nowrap">
                      {isLo ? 'ພະແນກ' : 'Department'}
                    </th>
                    <th className="px-3 py-3 font-bold text-right whitespace-nowrap">
                      {isLo ? 'ຄວາມຄອບຄຸມ' : 'Coverage'}
                    </th>
                    <th className="px-3 py-3 font-bold text-right whitespace-nowrap">
                      {isLo ? 'ອະນຸມັດ' : 'Appr %'}
                    </th>
                    {analytics.quarterColumns.map((q) => (
                      <th key={q.key} className="px-3 py-3 font-bold text-right whitespace-nowrap font-mono-tabular">
                        {q.label}
                      </th>
                    ))}
                    <th className="px-3 py-3 font-bold text-right whitespace-nowrap">
                      {isLo ? 'ຫຼ້າສຸດ' : 'Latest'}
                    </th>
                    <th className="px-3 py-3 font-bold text-right whitespace-nowrap">QoQ</th>
                    <th className="px-4 py-3 font-bold whitespace-nowrap">
                      {isLo ? 'ລະດັບຜົນງານ' : 'Standing'}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {analytics.departmentMatrix.map((row) => (
                    <tr
                      key={row.departmentId}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                    >
                      <td className="px-4 py-3">
                        <div className="font-mono-tabular font-bold text-[#0755AD] dark:text-sky-300">
                          {row.code}
                        </div>
                        <div className="text-slate-700 dark:text-slate-300 truncate max-w-[200px]">
                          {row.name}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-right font-mono-tabular whitespace-nowrap">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {row.evaluatedStaff}/{row.activeStaff}
                        </span>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {row.coveragePct}%
                        </div>
                      </td>
                      <td className="px-3 py-3 text-right font-mono-tabular whitespace-nowrap">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {row.approvalRatePct}%
                        </span>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {row.approvedCount}/{row.evalCount}
                        </div>
                      </td>
                      {analytics.quarterColumns.map((q) => {
                        const val = row.quarterScores[q.key];
                        const count = row.quarterCounts[q.key] || 0;
                        return (
                          <td
                            key={q.key}
                            className="px-3 py-3 text-right font-mono-tabular whitespace-nowrap"
                          >
                            {val !== null && val !== undefined ? (
                              <div>
                                <span
                                  className={`font-semibold ${
                                    val >= 85
                                      ? 'text-[#0D7A56] dark:text-emerald-300'
                                      : val >= 75
                                      ? 'text-[#0B2447] dark:text-sky-200'
                                      : val >= 60
                                      ? 'text-[#B45309] dark:text-amber-300'
                                      : 'text-[#C52828] dark:text-rose-300'
                                  }`}
                                >
                                  {val}
                                </span>
                                <span className="text-[11px] text-slate-400 ml-1">({count})</span>
                              </div>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                        );
                      })}
                      <td className="px-3 py-3 text-right font-mono-tabular font-bold text-[#0B2447] dark:text-white whitespace-nowrap">
                        {row.latestScore !== null ? row.latestScore : '—'}
                      </td>
                      <td className="px-3 py-3 text-right whitespace-nowrap">
                        {renderDelta(row.qoqDelta, lang)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <StatusBadge
                          status={
                            row.status === 'EXCELLENT' || row.status === 'ON_TARGET'
                              ? 'ON_TRACK'
                              : row.status === 'NEEDS_ATTENTION'
                              ? 'WARNING'
                              : row.status === 'CRITICAL'
                              ? 'FAILED'
                              : 'NOT_STARTED'
                          }
                          label={formatKpiTierLabel(row.status, lang)}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Indicator / Competency Calibration & Self vs Supervisor Analysis */}
          {analytics.indicatorBenchmarks.length > 0 && (
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <h4 className="text-sm font-bold text-[#0B2447] dark:text-white flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-[#0D7A56]" />
                    <span>
                      {isLo
                        ? 'ການວິເຄາະຕາມຕົວຊີ້ວັດ KPI & ສ່ວນຕ່າງຄະແນນ (ຕົນເອງ vs ຫົວໜ້າ)'
                        : 'KPI Indicator Benchmarks & Calibration (Self vs. Supervisor)'}
                    </span>
                  </h4>
                  <p className="text-xs text-slate-600 dark:text-slate-400 font-mono-tabular">
                    {isLo
                      ? `ສະເລ່ຍປະເມີນຕົນເອງ: ${s.avgSelfScore ?? '—'} · ສະເລ່ຍຫົວໜ້າປະເມີນ: ${s.avgSupervisorScore ?? '—'} · ສ່ວນຕ່າງສະເລ່ຍ: ${
                          s.supervisorVariance !== null
                            ? `${s.supervisorVariance >= 0 ? '+' : ''}${s.supervisorVariance}`
                            : '—'
                        }`
                      : `Org Self Avg: ${s.avgSelfScore ?? '—'} · Supervisor Avg: ${s.avgSupervisorScore ?? '—'} · Net Variance: ${
                          s.supervisorVariance !== null
                            ? `${s.supervisorVariance >= 0 ? '+' : ''}${s.supervisorVariance}`
                            : '—'
                        }`}
                  </p>
                </div>
                <Button variant="outline" size="sm" onClick={handleExportIndicatorCsv}>
                  <Download className="w-3.5 h-3.5" />
                  <span>{isLo ? 'ສົ່ງອອກຕົວຊີ້ວັດ CSV' : 'Export Indicators CSV'}</span>
                </Button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-700 bg-slate-100/90 dark:bg-slate-800/90 text-slate-800 dark:text-slate-100">
                      <th className="px-4 py-3 font-bold">
                        {isLo ? 'ຊື່ຕົວຊີ້ວັດ (KPI Indicator)' : 'Indicator'}
                      </th>
                      <th className="px-3 py-3 font-bold text-right whitespace-nowrap">
                        {isLo ? 'ຈຳນວນ' : 'Count'}
                      </th>
                      <th className="px-3 py-3 font-bold text-right whitespace-nowrap">
                        {isLo ? 'ນ້ຳໜັກ (%)' : 'Weight %'}
                      </th>
                      <th className="px-3 py-3 font-bold text-right whitespace-nowrap">
                        {isLo ? 'ຕົນເອງສະເລ່ຍ' : 'Self Avg'}
                      </th>
                      <th className="px-3 py-3 font-bold text-right whitespace-nowrap">
                        {isLo ? 'ຫົວໜ້າສະເລ່ຍ' : 'Supervisor Avg'}
                      </th>
                      <th className="px-3 py-3 font-bold text-right whitespace-nowrap">
                        {isLo ? 'ສ່ວນຕ່າງ (Sup - Self)' : 'Variance'}
                      </th>
                      <th className="px-4 py-3 font-bold text-right whitespace-nowrap">
                        {isLo ? 'ທຽບເກນ 80' : 'vs 80 Target'}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {analytics.indicatorBenchmarks.map((ind) => (
                      <tr
                        key={ind.indicatorKey}
                        className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                      >
                        <td className="px-4 py-3 font-semibold text-slate-900 dark:text-slate-100">
                          {ind.indicatorName}
                        </td>
                        <td className="px-3 py-3 text-right font-mono-tabular text-slate-700 dark:text-slate-300">
                          {ind.evalCount}
                        </td>
                        <td className="px-3 py-3 text-right font-mono-tabular text-slate-700 dark:text-slate-300">
                          {ind.avgWeightPercent}%
                        </td>
                        <td className="px-3 py-3 text-right font-mono-tabular text-slate-700 dark:text-slate-300">
                          {ind.avgSelfScore}
                        </td>
                        <td className="px-3 py-3 text-right font-mono-tabular font-bold text-[#0B2447] dark:text-sky-200">
                          {ind.avgSupervisorScore}
                        </td>
                        <td
                          className={`px-3 py-3 text-right font-mono-tabular font-semibold ${
                            ind.variance >= 0
                              ? 'text-[#0D7A56] dark:text-emerald-300'
                              : 'text-[#B45309] dark:text-amber-300'
                          }`}
                        >
                          {ind.variance >= 0 ? '+' : ''}
                          {ind.variance}
                        </td>
                        <td
                          className={`px-4 py-3 text-right font-mono-tabular font-semibold ${
                            ind.attainmentGapFrom80 >= 0
                              ? 'text-[#0D7A56] dark:text-emerald-300'
                              : 'text-[#C52828] dark:text-rose-300'
                          }`}
                        >
                          {ind.attainmentGapFrom80 >= 0 ? '+' : ''}
                          {ind.attainmentGapFrom80}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* Individual KPI Scorecard Ledger */}
          <section className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h4 className="text-sm font-bold text-[#0B2447] dark:text-white">
                  {isLo
                    ? `ລາຍການໃບປະເມີນ KPI ໃນຂອບເຂດ (${filteredLedgerRows.length})`
                    : `Scoped KPI Evaluation Scorecards (${filteredLedgerRows.length})`}
                </h4>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  {isLo
                    ? 'ຄົ້ນຫາຕາມຊື່ພະນັກງານ, ລະຫັດ, ພະແນກ ຫຼື ໄຕມາດ ແລະ ກົດ “ເບິ່ງຕົວຊີ້ວັດ” ເພື່ອກວດສອບລາຍລະອຽດ'
                    : 'Search by employee, code, department, or quarter and inspect full indicator breakdown'}
                </p>
              </div>
              <SearchBox
                value={searchQuery}
                onChange={setSearchQuery}
                placeholder={
                  isLo
                    ? 'ຄົ້ນຫາພະນັກງານ, ພະແນກ, ໄຕມາດ...'
                    : 'Search employee, dept, quarter...'
                }
                className="w-full sm:w-72"
              />
            </div>

            <DataTable
              data={filteredLedgerRows}
              columns={ledgerColumns}
              keyExtractor={(r) => r.record.id}
              pageSize={10}
              onRowClick={(r) => setInspectRow(r)}
              emptyTitle={
                isLo
                  ? 'ບໍ່ພົບລາຍການ KPI ທີ່ຄົ້ນຫາ'
                  : 'No matching KPI scorecards found'
              }
            />
          </section>
        </>
      )}

      {/* Individual KPI Evaluation Drilldown Modal */}
      <Modal
        open={Boolean(inspectRow)}
        onClose={() => setInspectRow(null)}
        maxWidth="max-w-2xl"
        title={
          inspectRow
            ? `${inspectRow.employeeName} (${inspectRow.employeeCode}) — ${inspectRow.quarterLabel}`
            : ''
        }
      >
        {inspectRow && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 border border-slate-200 dark:border-slate-800 rounded-lg p-3 bg-slate-50/70 dark:bg-slate-950/50">
              <div>
                <div className="text-slate-500 dark:text-slate-400">
                  {isLo ? 'ພະແນກ' : 'Department'}
                </div>
                <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                  {inspectRow.departmentCode} · {inspectRow.departmentName}
                </div>
              </div>
              <div>
                <div className="text-slate-500 dark:text-slate-400">
                  {isLo ? 'ຮອບການປະເມີນ' : 'Cycle'}
                </div>
                <div className="font-semibold font-mono-tabular text-slate-900 dark:text-slate-100 mt-0.5">
                  {inspectRow.record.cycleLabel} ({formatKpiCycleType(inspectRow.record.cycleType, lang)})
                </div>
              </div>
              <div>
                <div className="text-slate-500 dark:text-slate-400">
                  {isLo ? 'ຄະແນນຖ່ວງນ້ຳໜັກ' : 'Weighted Score'}
                </div>
                <div className="text-base font-bold font-mono-tabular text-[#0755AD] dark:text-sky-300 mt-0.5">
                  {inspectRow.record.weightedScore}{' '}
                  <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                    · {formatKpiPerformanceGrade(inspectRow.record.weightedScore, lang)}
                  </span>
                </div>
              </div>
              <div>
                <div className="text-slate-500 dark:text-slate-400">
                  {isLo ? 'ສະຖານະອະນຸມັດ' : 'Status'}
                </div>
                <div className="mt-0.5">
                  <StatusBadge status={inspectRow.record.status} />
                </div>
              </div>
            </div>

            <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-700 bg-slate-100/90 dark:bg-slate-800/90">
                    <th className="px-3 py-2.5 font-bold">
                      {isLo ? 'ຕົວຊີ້ວັດ (KPI Indicator)' : 'Indicator'}
                    </th>
                    <th className="px-3 py-2.5 font-bold">
                      {isLo ? 'ເປົ້າໝາຍ' : 'Target'}
                    </th>
                    <th className="px-3 py-2.5 font-bold text-right">
                      {isLo ? 'ນ້ຳໜັກ %' : 'Weight %'}
                    </th>
                    <th className="px-3 py-2.5 font-bold text-right">
                      {isLo ? 'ຕົນເອງ' : 'Self'}
                    </th>
                    <th className="px-3 py-2.5 font-bold text-right">
                      {isLo ? 'ຫົວໜ້າ' : 'Supervisor'}
                    </th>
                    <th className="px-3 py-2.5 font-bold text-right">
                      {isLo ? 'ສ່ວນຕ່າງ' : 'Diff'}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {(inspectRow.record.indicators || []).map((ind, idx) => {
                    const diff = Math.round((ind.supervisorScore - ind.selfScore) * 10) / 10;
                    return (
                      <tr key={`${ind.name}-${idx}`}>
                        <td className="px-3 py-2.5 font-semibold text-slate-900 dark:text-slate-100">
                          {ind.name}
                        </td>
                        <td className="px-3 py-2.5 text-slate-600 dark:text-slate-300">
                          {ind.targetValue || '—'}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono-tabular">
                          {ind.weightPercent}%
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono-tabular">
                          {ind.selfScore}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono-tabular font-bold text-[#0B2447] dark:text-sky-200">
                          {ind.supervisorScore}
                        </td>
                        <td
                          className={`px-3 py-2.5 text-right font-mono-tabular font-semibold ${
                            diff >= 0
                              ? 'text-[#0D7A56] dark:text-emerald-300'
                              : 'text-[#B45309] dark:text-amber-300'
                          }`}
                        >
                          {diff >= 0 ? '+' : ''}
                          {diff}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 font-mono-tabular pt-1">
              <span>
                {isLo ? 'ບັນທຶກວັນທີ' : 'Created'}: {formatVientianeDate(inspectRow.record.createdAt)}
              </span>
              {inspectRow.record.approvedBy && (
                <span>
                  {isLo ? 'ອະນຸມັດໂດຍ' : 'Approved by'}: {inspectRow.record.approvedBy}
                </span>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
