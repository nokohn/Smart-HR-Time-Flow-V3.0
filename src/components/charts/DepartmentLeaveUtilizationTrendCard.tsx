import React from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import {
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  CalendarClock,
  ChevronDown,
  ChevronUp,
  Download,
  Layers,
  Minus,
  RotateCcw,
  TrendingUp
} from 'lucide-react';
import { exportRowsToCsv } from '../../services/firestoreService';
import {
  buildDepartmentalLeaveTrends,
  type LeavePaceTier,
  type LeaveTrendDepartmentSeries,
  type LeaveTrendGranularity,
  type LeaveTrendMetricMode,
  type LeaveTrendPeriodPoint
} from '../../utils/departmentalLeaveTrends';
import type {
  EmployeeRecord,
  LanguageCode,
  LeaveBalanceRecord,
  LeaveRequestRecord,
  LeaveTypeRecord,
  OrganizationalUnit
} from '../../types/enterprise';

type LeaveChartVisualType = 'STACKED_BAR' | 'LINE' | 'AREA';

interface LeaveTrendTooltipEntry {
  dataKey?: string;
  value?: number;
  color?: string;
  payload?: LeaveTrendPeriodPoint;
}

function getPaceTierMeta(tier: LeavePaceTier, lang: LanguageCode): { label: string; textClass: string } {
  const isLo = lang === 'lo';
  switch (tier) {
    case 'HIGH_USAGE':
      return {
        label: isLo ? 'ໃຊ້ສູງ (≥85%)' : 'High Usage (≥85%)',
        textClass: 'text-[#C52828] dark:text-rose-400'
      };
    case 'ON_PACE':
      return {
        label: isLo ? 'ຕາມເກນ (40–84%)' : 'On Pace (40–84%)',
        textClass: 'text-[#15966B] dark:text-emerald-400'
      };
    case 'UNDER_UTILIZED':
      return {
        label: isLo ? 'ໃຊ້ໜ້ອຍ (<40%)' : 'Under-Utilized (<40%)',
        textClass: 'text-amber-700 dark:text-amber-400'
      };
    default:
      return {
        label: isLo ? 'ບໍ່ມີຂໍ້ມູນ' : 'No Data',
        textClass: 'text-slate-500 dark:text-slate-400'
      };
  }
}

const LeaveTrendTooltip: React.FC<{
  active?: boolean;
  payload?: LeaveTrendTooltipEntry[];
  metricMode: LeaveTrendMetricMode;
  departmentSeries: LeaveTrendDepartmentSeries[];
  lang: LanguageCode;
}> = ({ active, payload, metricMode, departmentSeries, lang }) => {
  if (!active || !payload || payload.length === 0) return null;
  const pt = payload[0]?.payload;
  if (!pt) return null;

  const isLo = lang === 'lo';
  const periodTotal =
    metricMode === 'REQUEST_COUNT' ? pt.orgPeriodRequests : pt.orgPeriodDays;

  const deptEntries = departmentSeries
    .map((s) => ({
      code: s.departmentCode,
      name: s.departmentName,
      color: s.color,
      val: Number(pt[s.departmentCode] ?? 0),
      days: Number(pt[`days_${s.departmentCode}`] ?? 0),
      reqs: Number(pt[`req_${s.departmentCode}`] ?? 0)
    }))
    .sort((a, b) => b.val - a.val || a.code.localeCompare(b.code));

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg shadow-lg p-3.5 text-xs min-w-[265px] max-w-[320px] space-y-2">
      <div className="border-b border-slate-100 dark:border-slate-800 pb-2 flex items-center justify-between gap-3">
        <span className="font-bold text-[#0B2447] dark:text-slate-100">{pt.fullLabel}</span>
        <span className="font-mono-tabular font-semibold text-[#0755AD] dark:text-sky-400 whitespace-nowrap">
          {metricMode === 'CUMULATIVE_RATE'
            ? `${isLo ? 'ສະເລ່ຍ' : 'Org'} ${pt.orgRatePct.toFixed(1)}%`
            : metricMode === 'REQUEST_COUNT'
            ? `${pt.orgPeriodRequests} ${isLo ? 'ຄຳຮ້ອງ' : 'reqs'} · ${pt.orgPeriodDays} ${isLo ? 'ມື້' : 'd'}`
            : `${pt.orgPeriodDays} ${isLo ? 'ມື້' : 'd'} · ${pt.orgPeriodRequests} ${isLo ? 'ຄຳຮ້ອງ' : 'reqs'}`}
        </span>
      </div>

      <div className="space-y-1.5 max-h-52 overflow-y-auto">
        {deptEntries.map((item) => {
          const sharePct =
            metricMode !== 'CUMULATIVE_RATE' && periodTotal > 0
              ? Math.round((item.val / periodTotal) * 100)
              : null;
          return (
            <div key={item.code} className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-1.5 min-w-0">
                <span
                  className="w-2.5 h-2.5 rounded-xs shrink-0"
                  style={{ backgroundColor: item.color }}
                />
                <span className="font-mono-tabular font-semibold text-slate-800 dark:text-slate-200 shrink-0">
                  {item.code}
                </span>
                <span className="text-slate-500 dark:text-slate-400 truncate text-[11px]">
                  {item.name}
                </span>
              </div>
              <div className="font-mono-tabular text-right shrink-0 whitespace-nowrap">
                {metricMode === 'CUMULATIVE_RATE' ? (
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {item.val.toFixed(1)}%
                  </span>
                ) : metricMode === 'REQUEST_COUNT' ? (
                  <>
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {item.reqs}
                    </span>
                    <span className="text-slate-500 dark:text-slate-400 text-[11px] ml-1">
                      ({item.days}{isLo ? 'ມື້' : 'd'})
                    </span>
                  </>
                ) : (
                  <>
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {item.days.toFixed(1)}{isLo ? ' ມື້' : 'd'}
                    </span>
                    {sharePct !== null && item.days > 0 && (
                      <span className="text-slate-500 dark:text-slate-400 text-[11px] ml-1">
                        ({sharePct}%)
                      </span>
                    )}
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {metricMode === 'CUMULATIVE_RATE' && (
        <div className="pt-1.5 border-t border-slate-100 dark:border-slate-800 flex justify-between text-[11px] text-slate-500 dark:text-slate-400 font-mono-tabular">
          <span>{isLo ? 'ເສັ້ນເກນສະສົມປົກກະຕິ' : 'Linear Annual Pace'}</span>
          <span>{pt.paceBenchmarkPct.toFixed(1)}%</span>
        </div>
      )}
    </div>
  );
};

export const DepartmentLeaveUtilizationTrendCard: React.FC<{
  lang: LanguageCode;
  units: OrganizationalUnit[];
  employees: EmployeeRecord[];
  leaveTypes: LeaveTypeRecord[];
  leaveRequests: LeaveRequestRecord[];
  leaveBalances: LeaveBalanceRecord[];
  selectedDepartment: string;
}> = ({
  lang,
  units,
  employees,
  leaveTypes,
  leaveRequests,
  leaveBalances,
  selectedDepartment
}) => {
  const isLo = lang === 'lo';
  const [chartType, setChartType] = React.useState<LeaveChartVisualType>('STACKED_BAR');
  const [granularity, setGranularity] = React.useState<LeaveTrendGranularity>('MONTHLY');
  const [metricMode, setMetricMode] = React.useState<LeaveTrendMetricMode>('PERIOD_DAYS');
  const [leaveTypeId, setLeaveTypeId] = React.useState<string>('ALL');
  const [includePending, setIncludePending] = React.useState(false);
  const [selectedYear, setSelectedYear] = React.useState<number | undefined>(undefined);
  const [hiddenDepts, setHiddenDepts] = React.useState<string[]>([]);
  const [showTable, setShowTable] = React.useState(false);

  const activeLeaveTypes = React.useMemo(
    () => leaveTypes.filter((lt) => lt.status !== 'ARCHIVED'),
    [leaveTypes]
  );

  // Stacked bars/areas only apply to additive counts/days; cumulative % always renders as lines
  const effectiveChartType: LeaveChartVisualType =
    metricMode === 'CUMULATIVE_RATE' ? 'LINE' : chartType;

  const handleSelectChartType = (nextType: LeaveChartVisualType) => {
    setChartType(nextType);
    if (nextType !== 'LINE' && metricMode === 'CUMULATIVE_RATE') {
      setMetricMode('PERIOD_DAYS');
    }
  };

  const handleSelectMetricMode = (nextMode: LeaveTrendMetricMode) => {
    setMetricMode(nextMode);
    if (nextMode === 'CUMULATIVE_RATE') {
      setChartType('LINE');
    }
  };

  const trend = React.useMemo(
    () =>
      buildDepartmentalLeaveTrends({
        units,
        employees,
        leaveTypes,
        leaveRequests,
        leaveBalances,
        selectedDepartment,
        selectedYear,
        leaveTypeId,
        granularity,
        metricMode,
        includePending,
        lang
      }),
    [
      units,
      employees,
      leaveTypes,
      leaveRequests,
      leaveBalances,
      selectedDepartment,
      selectedYear,
      leaveTypeId,
      granularity,
      metricMode,
      includePending,
      lang
    ]
  );

  // Reset hidden series if department filter narrows
  React.useEffect(() => {
    setHiddenDepts([]);
  }, [selectedDepartment]);

  const visibleSeries = React.useMemo(
    () => trend.departmentSeries.filter((s) => !hiddenDepts.includes(s.departmentCode)),
    [trend.departmentSeries, hiddenDepts]
  );

  const toggleDeptSeries = (code: string) => {
    setHiddenDepts((prev) => {
      if (prev.includes(code)) return prev.filter((c) => c !== code);
      // Prevent hiding every single series at once
      if (prev.length >= trend.departmentSeries.length - 1) return prev;
      return [...prev, code];
    });
  };

  const selectedLeaveTypeLabel = React.useMemo(() => {
    if (leaveTypeId === 'ALL') return isLo ? 'ທຸກປະເພດລາພັກ' : 'All Leave Types';
    const match = activeLeaveTypes.find((lt) => lt.id === leaveTypeId);
    if (!match) return isLo ? 'ທຸກປະເພດລາພັກ' : 'All Leave Types';
    return isLo ? match.nameLo || match.nameEn : match.nameEn || match.nameLo;
  }, [leaveTypeId, activeLeaveTypes, isLo]);

  const hasFiltersActive = leaveTypeId !== 'ALL' || hiddenDepts.length > 0;
  const hasAnyRecordedLeave =
    trend.summary.totalPeriodDays > 0 ||
    trend.summary.totalRequests > 0 ||
    (metricMode === 'CUMULATIVE_RATE' && trend.summary.totalUsedDays > 0);

  const handleResetFilters = () => {
    setLeaveTypeId('ALL');
    setHiddenDepts([]);
    if (!includePending && trend.summary.totalPendingDays > 0) {
      setIncludePending(true);
    }
  };

  const handleExportCsv = () => {
    const metricSuffix =
      metricMode === 'CUMULATIVE_RATE'
        ? 'RatePct'
        : metricMode === 'REQUEST_COUNT'
        ? 'Requests'
        : 'Days';

    exportRowsToCsv(
      `lhse-monthly-leave-trends-${trend.year}-${granularity.toLowerCase()}-${metricSuffix.toLowerCase()}.csv`,
      [
        'Period',
        'OrgPeriodDays',
        'OrgPeriodRequests',
        'OrgAvgRatePct',
        ...trend.departmentSeries.map((s) => `${s.departmentCode}_${metricSuffix}`)
      ],
      trend.points.map((pt) => [
        pt.periodKey,
        pt.orgPeriodDays,
        pt.orgPeriodRequests,
        `${pt.orgRatePct.toFixed(1)}%`,
        ...trend.departmentSeries.map((s) => {
          const v = Number(pt[s.departmentCode] ?? 0);
          return metricMode === 'CUMULATIVE_RATE' ? `${v.toFixed(1)}%` : v;
        })
      ])
    );
  };

  const headingTitle =
    granularity === 'MONTHLY'
      ? isLo
        ? 'ແນວໂນ້ມການລາພັກລາຍເດືອນຕາມພະແນກ'
        : 'Monthly Leave Trends Across Departments'
      : isLo
      ? 'ແນວໂນ້ມການລາພັກລາຍໄຕມາດຕາມພະແນກ'
      : 'Quarterly Leave Trends Across Departments';

  return (
    <section
      aria-label={headingTitle}
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden"
    >
      {/* Header Row */}
      <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-teal-500/10 dark:bg-teal-400/15 text-[#0F766E] dark:text-teal-300 flex items-center justify-center shrink-0 mt-0.5">
            <CalendarClock className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-[#0B2447] dark:text-slate-100 leading-snug">
              {headingTitle}
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-1.5">
              <span className="font-mono-tabular">
                {isLo ? `ປີ ${trend.year}` : `FY ${trend.year}`}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular">
                {trend.departmentSeries.length === 1
                  ? `${trend.departmentSeries[0].departmentCode} · ${trend.departmentSeries[0].departmentName}`
                  : `${trend.departmentSeries.length} ${isLo ? 'ພະແນກ' : 'departments'}`}
              </span>
              <span aria-hidden="true">·</span>
              <span>{selectedLeaveTypeLabel}</span>
              <span aria-hidden="true">·</span>
              <span>
                {includePending
                  ? isLo
                    ? 'ອະນຸມັດ + ລໍຖ້າອະນຸມັດ'
                    : 'Approved + Pending'
                  : isLo
                  ? 'ສະເພາະອະນຸມັດແລ້ວ'
                  : 'Approved only'}
              </span>
            </p>
          </div>
        </div>

        {/* Interactive Toolbar */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Chart Visual Type Switcher */}
          <div
            role="group"
            aria-label={isLo ? 'ຮູບແບບກຣາຟ' : 'Chart type'}
            className="inline-flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 rounded-md border border-slate-200/80 dark:border-slate-700"
          >
            <button
              type="button"
              onClick={() => handleSelectChartType('STACKED_BAR')}
              className={`px-2 py-1 text-xs font-medium rounded inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0755AD] ${
                effectiveChartType === 'STACKED_BAR'
                  ? 'bg-white dark:bg-slate-900 text-[#0755AD] dark:text-sky-300 font-semibold shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5 shrink-0" />
              <span>{isLo ? 'ແທ່ງຊ້ອນ' : 'Stacked'}</span>
            </button>
            <button
              type="button"
              onClick={() => handleSelectChartType('LINE')}
              className={`px-2 py-1 text-xs font-medium rounded inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0755AD] ${
                effectiveChartType === 'LINE'
                  ? 'bg-white dark:bg-slate-900 text-[#0755AD] dark:text-sky-300 font-semibold shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5 shrink-0" />
              <span>{isLo ? 'ເສັ້ນ' : 'Lines'}</span>
            </button>
            <button
              type="button"
              onClick={() => handleSelectChartType('AREA')}
              className={`px-2 py-1 text-xs font-medium rounded inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0755AD] ${
                effectiveChartType === 'AREA'
                  ? 'bg-white dark:bg-slate-900 text-[#0755AD] dark:text-sky-300 font-semibold shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Layers className="w-3.5 h-3.5 shrink-0" />
              <span>{isLo ? 'ພື້ນທີ່' : 'Area'}</span>
            </button>
          </div>

          {/* Metric Mode Toggle */}
          <div
            role="group"
            aria-label={isLo ? 'ຕົວຊີ້ວັດ' : 'Metric mode'}
            className="inline-flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 rounded-md border border-slate-200/80 dark:border-slate-700"
          >
            <button
              type="button"
              onClick={() => handleSelectMetricMode('PERIOD_DAYS')}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0755AD] ${
                metricMode === 'PERIOD_DAYS'
                  ? 'bg-white dark:bg-slate-900 text-[#0B2447] dark:text-white font-semibold shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {isLo ? 'ມື້ລາພັກ' : 'Leave Days'}
            </button>
            <button
              type="button"
              onClick={() => handleSelectMetricMode('REQUEST_COUNT')}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0755AD] ${
                metricMode === 'REQUEST_COUNT'
                  ? 'bg-white dark:bg-slate-900 text-[#0B2447] dark:text-white font-semibold shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {isLo ? 'ຈຳນວນຄຳຮ້ອງ' : 'Requests'}
            </button>
            <button
              type="button"
              onClick={() => handleSelectMetricMode('CUMULATIVE_RATE')}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0755AD] ${
                metricMode === 'CUMULATIVE_RATE'
                  ? 'bg-white dark:bg-slate-900 text-[#0B2447] dark:text-white font-semibold shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {isLo ? 'ອັດຕາ YTD %' : 'YTD %'}
            </button>
          </div>

          {/* Granularity Toggle */}
          <div
            role="group"
            aria-label={isLo ? 'ໄລຍະເວລາ' : 'Trend granularity'}
            className="inline-flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 rounded-md border border-slate-200/80 dark:border-slate-700"
          >
            <button
              type="button"
              onClick={() => setGranularity('MONTHLY')}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0755AD] ${
                granularity === 'MONTHLY'
                  ? 'bg-white dark:bg-slate-900 text-[#0755AD] dark:text-sky-300 font-semibold shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {isLo ? 'ລາຍເດືອນ' : 'Monthly'}
            </button>
            <button
              type="button"
              onClick={() => setGranularity('QUARTERLY')}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0755AD] ${
                granularity === 'QUARTERLY'
                  ? 'bg-white dark:bg-slate-900 text-[#0755AD] dark:text-sky-300 font-semibold shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {isLo ? 'ລາຍໄຕມາດ' : 'Quarterly'}
            </button>
          </div>

          {/* Leave Type Filter */}
          {activeLeaveTypes.length > 0 && (
            <select
              aria-label={isLo ? 'ກັ່ນຕອງຕາມປະເພດລາພັກ' : 'Filter by leave type'}
              value={leaveTypeId}
              onChange={(e) => setLeaveTypeId(e.target.value)}
              className="h-8 max-w-[165px] px-2 text-xs font-medium rounded-md bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-slate-800 dark:text-slate-100 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0755AD]"
            >
              <option value="ALL">{isLo ? 'ທຸກປະເພດລາພັກ' : 'All Leave Types'}</option>
              {activeLeaveTypes.map((lt) => (
                <option key={lt.id} value={lt.id}>
                  {isLo ? lt.nameLo || lt.nameEn : lt.nameEn || lt.nameLo}
                </option>
              ))}
            </select>
          )}

          {/* Pending Requests Toggle */}
          <button
            type="button"
            onClick={() => setIncludePending((p) => !p)}
            className={`h-8 px-2.5 text-xs font-semibold rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0755AD] ${
              includePending
                ? 'border-[#0755AD]/60 dark:border-sky-500/60 bg-sky-50/80 dark:bg-sky-950/50 text-[#0755AD] dark:text-sky-300'
                : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            {includePending
              ? isLo
                ? 'ລວມຄຳຮ້ອງລໍຖ້າ'
                : '+ Pending'
              : isLo
              ? 'ສະເພາະອະນຸມັດ'
              : 'Approved Only'}
          </button>

          {/* Year Select */}
          {trend.availableYears.length > 0 && (
            <select
              aria-label={isLo ? 'ເລືອກປີ' : 'Select fiscal year'}
              value={trend.year}
              onChange={(e) => setSelectedYear(Number(e.target.value))}
              className="h-8 px-2 text-xs font-mono-tabular font-semibold rounded-md bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-slate-800 dark:text-slate-100 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0755AD]"
            >
              {trend.availableYears.map((yr) => (
                <option key={yr} value={yr}>
                  {yr}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={trend.departmentSeries.length === 0}
            className="h-8 px-2.5 inline-flex items-center gap-1.5 text-xs font-semibold rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0755AD]"
          >
            <Download className="w-3.5 h-3.5 text-[#0755AD] dark:text-sky-400" />
            <span>CSV</span>
          </button>
        </div>
      </div>

      {/* Inline 4-Metric Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200/80 dark:divide-slate-800 bg-slate-50/60 dark:bg-slate-800/30 border-b border-slate-200 dark:border-slate-800">
        <div className="px-5 py-3">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {metricMode === 'CUMULATIVE_RATE'
              ? isLo
                ? 'ອັດຕາໃຊ້ວັນລາພັກສະສົມອົງກອນ'
                : 'Org YTD Leave Utilization'
              : isLo
              ? `ຍອດລາພັກລວມ (${trend.year})`
              : `Total Leave Volume (${trend.year})`}
          </div>
          <div className="mt-0.5 flex items-baseline gap-2 font-mono-tabular">
            {metricMode === 'CUMULATIVE_RATE' ? (
              <>
                <span className="text-lg font-bold text-[#0F766E] dark:text-teal-300">
                  {trend.summary.orgYtdUtilizationPct.toFixed(1)}%
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {trend.summary.totalUsedDays}/{trend.summary.totalEntitledDays} {isLo ? 'ມື້' : 'd'}
                </span>
              </>
            ) : (
              <>
                <span className="text-lg font-bold text-[#0F766E] dark:text-teal-300">
                  {trend.summary.totalPeriodDays} {isLo ? 'ມື້' : 'd'}
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {trend.summary.totalRequests} {isLo ? 'ຄຳຮ້ອງ' : 'requests'}
                </span>
              </>
            )}
          </div>
        </div>

        <div className="px-5 py-3">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {granularity === 'MONTHLY'
              ? isLo
                ? 'ສະເລ່ຍຕໍ່ເດືອນ · ທຽບເດືອນກ່ອນ'
                : 'Monthly Avg · Latest MoM'
              : isLo
              ? 'ສະເລ່ຍຕໍ່ໄຕມາດ · ທຽບໄຕມາດກ່ອນ'
              : 'Quarterly Avg · Latest QoQ'}
          </div>
          <div className="mt-0.5 flex items-baseline gap-2 font-mono-tabular">
            <span className="text-lg font-bold text-slate-900 dark:text-slate-100">
              {trend.summary.avgDaysPerPeriod.toFixed(1)}{' '}
              <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                {granularity === 'MONTHLY' ? (isLo ? 'ມື້/ເດືອນ' : 'd/mo') : isLo ? 'ມື້/ໄຕມາດ' : 'd/qtr'}
              </span>
            </span>
            {trend.summary.momDeltaDays !== null && (
              <span
                className={`inline-flex items-center gap-0.5 text-xs font-semibold shrink-0 ${
                  trend.summary.momDeltaDays > 0
                    ? 'text-amber-700 dark:text-amber-400'
                    : trend.summary.momDeltaDays < 0
                    ? 'text-[#15966B] dark:text-emerald-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {trend.summary.momDeltaDays > 0 ? (
                  <ArrowUpRight className="w-3 h-3" />
                ) : trend.summary.momDeltaDays < 0 ? (
                  <ArrowDownRight className="w-3 h-3" />
                ) : (
                  <Minus className="w-3 h-3" />
                )}
                {trend.summary.momDeltaDays > 0 ? '+' : ''}
                {trend.summary.momDeltaDays}
                {isLo ? 'ມື້' : 'd'}
              </span>
            )}
          </div>
        </div>

        <div className="px-5 py-3">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {granularity === 'MONTHLY'
              ? isLo
                ? 'ເດືອນທີ່ມີການລາພັກສູງສຸດ'
                : 'Peak Leave Month'
              : isLo
              ? 'ໄຕມາດທີ່ມີການລາພັກສູງສຸດ'
              : 'Peak Leave Quarter'}
          </div>
          <div className="mt-0.5 flex items-baseline gap-2 font-mono-tabular">
            <span className="text-base font-bold text-slate-900 dark:text-slate-100 truncate">
              {trend.summary.peakPeriodLabel || '—'}
            </span>
            {trend.summary.peakPeriodDays > 0 && (
              <span className="text-xs font-semibold text-[#0755AD] dark:text-sky-400 shrink-0">
                {trend.summary.peakPeriodDays} {isLo ? 'ມື້' : 'd'}
              </span>
            )}
          </div>
        </div>

        <div className="px-5 py-3">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {metricMode === 'CUMULATIVE_RATE'
              ? isLo
                ? 'ພະແນກໃຊ້ສິດສູງສຸດ · ລໍຖ້າ'
                : 'Highest Utilization · Pending'
              : isLo
              ? 'ພະແນກລາພັກສູງສຸດ · ລໍຖ້າ'
              : 'Top Leave Dept · Pending'}
          </div>
          <div className="mt-0.5 flex items-baseline gap-2 font-mono-tabular">
            {metricMode === 'CUMULATIVE_RATE' ? (
              <>
                <span className="text-lg font-bold text-slate-900 dark:text-slate-100">
                  {trend.summary.highestDeptCode || '—'}
                </span>
                {trend.summary.highestDeptRatePct !== null && (
                  <span className="text-xs font-semibold text-amber-700 dark:text-amber-400">
                    {trend.summary.highestDeptRatePct.toFixed(1)}%
                  </span>
                )}
              </>
            ) : (
              <>
                <span className="text-lg font-bold text-slate-900 dark:text-slate-100">
                  {trend.summary.topVolumeDeptCode || '—'}
                </span>
                {trend.summary.topVolumeDeptDays > 0 && (
                  <span className="text-xs font-semibold text-amber-700 dark:text-amber-400">
                    {trend.summary.topVolumeDeptDays} {isLo ? 'ມື້' : 'd'}
                  </span>
                )}
              </>
            )}
            <span className="text-xs text-slate-500 dark:text-slate-400 truncate">
              · {trend.summary.totalPendingDays} {isLo ? 'ມື້ລໍຖ້າ' : 'd pending'}
            </span>
          </div>
        </div>
      </div>

      {/* Main Recharts Visualization */}
      <div className="p-5">
        {trend.departmentSeries.length === 0 ? (
          <div className="h-72 flex flex-col items-center justify-center gap-2 text-center">
            <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
              {isLo ? 'ບໍ່ມີຂໍ້ມູນການລາພັກໃນຂອບເຂດທີ່ເລືອກ' : 'No departmental leave data available in this scope'}
            </p>
          </div>
        ) : (
          <>
            {!hasAnyRecordedLeave && (
              <div className="mb-3 px-3.5 py-2.5 rounded-md bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
                <span>
                  {isLo
                    ? `ຍັງບໍ່ມີລາຍການລາພັກທີ່ກົງກັບເງື່ອນໄຂ (${selectedLeaveTypeLabel}, ປີ ${trend.year})`
                    : `No leave records match the current filters (${selectedLeaveTypeLabel}, FY ${trend.year}).`}
                  {!includePending && trend.summary.totalPendingDays > 0 && (
                    <span className="ml-1 font-mono-tabular font-semibold text-[#0755AD] dark:text-sky-400">
                      {isLo
                        ? `· ມີ ${trend.summary.totalPendingDays} ມື້ທີ່ລໍຖ້າອະນຸມັດ`
                        : `· ${trend.summary.totalPendingDays}d pending approval`}
                    </span>
                  )}
                </span>
                {(hasFiltersActive || (!includePending && trend.summary.totalPendingDays > 0)) && (
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    className="inline-flex items-center gap-1 font-semibold text-[#0755AD] dark:text-sky-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>{isLo ? 'ລ້າງຕົວກັ່ນຕອງ' : 'Reset Filters'}</span>
                  </button>
                )}
              </div>
            )}

            <div className="h-80 w-full">
              <ResponsiveContainer width="100%" height="100%">
                {effectiveChartType === 'STACKED_BAR' ? (
                  <BarChart data={trend.points} margin={{ top: 12, right: 16, left: 4, bottom: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 11, fill: '#475569', fontWeight: 600 }}
                      tickLine={false}
                    />
                    <YAxis
                      allowDecimals={metricMode === 'PERIOD_DAYS'}
                      tick={{ fontSize: 11, fill: '#475569' }}
                      width={42}
                    />
                    <Tooltip
                      cursor={{ fill: 'rgba(148, 163, 184, 0.12)' }}
                      content={
                        <LeaveTrendTooltip
                          metricMode={metricMode}
                          departmentSeries={visibleSeries}
                          lang={lang}
                        />
                      }
                    />
                    {metricMode === 'PERIOD_DAYS' && trend.summary.avgDaysPerPeriod > 0 && (
                      <ReferenceLine
                        y={trend.summary.avgDaysPerPeriod}
                        stroke="#475569"
                        strokeDasharray="4 4"
                        strokeOpacity={0.65}
                        label={{
                          value: `${isLo ? 'ສະເລ່ຍ' : 'Avg'} ${trend.summary.avgDaysPerPeriod.toFixed(1)}`,
                          position: 'insideTopRight',
                          fill: '#475569',
                          fontSize: 11
                        }}
                      />
                    )}
                    {visibleSeries.map((series, idx) => (
                      <Bar
                        key={series.departmentCode}
                        dataKey={series.departmentCode}
                        name={series.departmentCode}
                        stackId="dept"
                        fill={series.color}
                        maxBarSize={42}
                        radius={idx === visibleSeries.length - 1 ? [4, 4, 0, 0] : [0, 0, 0, 0]}
                      />
                    ))}
                  </BarChart>
                ) : effectiveChartType === 'AREA' ? (
                  <AreaChart data={trend.points} margin={{ top: 12, right: 16, left: 4, bottom: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 11, fill: '#475569', fontWeight: 600 }}
                      tickLine={false}
                    />
                    <YAxis
                      allowDecimals={metricMode === 'PERIOD_DAYS'}
                      tick={{ fontSize: 11, fill: '#475569' }}
                      width={42}
                    />
                    <Tooltip
                      content={
                        <LeaveTrendTooltip
                          metricMode={metricMode}
                          departmentSeries={visibleSeries}
                          lang={lang}
                        />
                      }
                    />
                    {visibleSeries.map((series) => (
                      <Area
                        key={series.departmentCode}
                        type="monotone"
                        dataKey={series.departmentCode}
                        name={series.departmentCode}
                        stackId="dept"
                        stroke={series.color}
                        fill={series.color}
                        fillOpacity={0.28}
                        strokeWidth={2}
                        activeDot={{ r: 4 }}
                      />
                    ))}
                  </AreaChart>
                ) : (
                  <LineChart data={trend.points} margin={{ top: 12, right: 16, left: 4, bottom: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 11, fill: '#475569', fontWeight: 600 }}
                      tickLine={false}
                    />
                    <YAxis
                      allowDecimals={metricMode === 'PERIOD_DAYS'}
                      domain={[0, 'auto']}
                      tickFormatter={(v) => (metricMode === 'CUMULATIVE_RATE' ? `${v}%` : `${v}`)}
                      tick={{ fontSize: 11, fill: '#475569' }}
                      width={46}
                    />
                    <Tooltip
                      content={
                        <LeaveTrendTooltip
                          metricMode={metricMode}
                          departmentSeries={visibleSeries}
                          lang={lang}
                        />
                      }
                    />
                    {metricMode === 'CUMULATIVE_RATE' && (
                      <ReferenceLine
                        y={85}
                        stroke="#D64545"
                        strokeDasharray="4 4"
                        strokeOpacity={0.55}
                        label={{
                          value: isLo ? 'ເກນ 85%' : '85% Threshold',
                          position: 'insideTopRight',
                          fill: '#D64545',
                          fontSize: 11
                        }}
                      />
                    )}
                    {metricMode === 'CUMULATIVE_RATE' && (
                      <Line
                        type="monotone"
                        dataKey="orgRatePct"
                        name={isLo ? 'ສະເລ່ຍອົງກອນ (%)' : 'Org Average (%)'}
                        stroke="#334155"
                        strokeWidth={2}
                        strokeDasharray="5 4"
                        dot={false}
                        activeDot={{ r: 4 }}
                      />
                    )}
                    {visibleSeries.map((series) => (
                      <Line
                        key={series.departmentCode}
                        type="monotone"
                        dataKey={series.departmentCode}
                        name={series.departmentCode}
                        stroke={series.color}
                        strokeWidth={2.25}
                        dot={{ r: 3, strokeWidth: 1.5 }}
                        activeDot={{ r: 5 }}
                      />
                    ))}
                  </LineChart>
                )}
              </ResponsiveContainer>
            </div>

            {/* Interactive Department Series Toggle Strip */}
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              {metricMode === 'CUMULATIVE_RATE' && (
                <span className="inline-flex items-center gap-1.5 pr-2 mr-1 text-[11px] font-medium text-slate-500 dark:text-slate-400 border-r border-slate-200 dark:border-slate-700">
                  <span className="w-4 border-t-2 border-dashed border-slate-600 dark:border-slate-400" />
                  <span>{isLo ? 'ສະເລ່ຍອົງກອນ' : 'Org Avg'}</span>
                </span>
              )}
              {trend.departmentSeries.map((s) => {
                const isHidden = hiddenDepts.includes(s.departmentCode);
                const chipMetric =
                  metricMode === 'CUMULATIVE_RATE'
                    ? `${s.ytdUtilizationPct.toFixed(0)}%`
                    : metricMode === 'REQUEST_COUNT'
                    ? `${s.requestCount}`
                    : `${s.periodTotalDays}${isLo ? 'ມ' : 'd'}`;
                return (
                  <button
                    key={s.departmentCode}
                    type="button"
                    onClick={() => toggleDeptSeries(s.departmentCode)}
                    aria-pressed={!isHidden}
                    title={`${s.departmentName} — ${s.periodTotalDays} ${isLo ? 'ມື້' : 'days'} (${s.requestCount} ${isLo ? 'ຄຳຮ້ອງ' : 'requests'})`}
                    className={`px-2 py-1 rounded text-[11px] font-mono-tabular font-semibold inline-flex items-center gap-1.5 transition-opacity whitespace-nowrap shrink-0 cursor-pointer border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0755AD] ${
                      isHidden
                        ? 'opacity-40 line-through border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 text-slate-500'
                        : 'border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700/80'
                    }`}
                  >
                    <span
                      className="w-2 h-2 rounded-xs shrink-0"
                      style={{ backgroundColor: s.color }}
                    />
                    <span>{s.departmentCode}</span>
                    <span className="text-slate-500 dark:text-slate-400 font-normal">
                      {chipMetric}
                    </span>
                  </button>
                );
              })}
              {hiddenDepts.length > 0 && (
                <button
                  type="button"
                  onClick={() => setHiddenDepts([])}
                  className="px-2 py-1 text-[11px] font-semibold text-[#0755AD] dark:text-sky-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {isLo ? 'ສະແດງທຸກພະແນກ' : 'Show All'}
                </button>
              )}
            </div>

            {/* Footer & Collapsible Breakdown Table */}
            <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
              <span>
                {metricMode === 'CUMULATIVE_RATE'
                  ? isLo
                    ? 'ຄລິກລະຫັດພະແນກດ້ານເທິງເພື່ອເປີດ/ປິດເສັ້ນກຣາຟ · ເສັ້ນປະສີແດງ = ເກນໃຊ້ສູງ 85%'
                    : 'Click department codes above to toggle series · Dashed red guide = 85% high-utilization threshold'
                  : isLo
                  ? 'ຄລິກລະຫັດພະແນກດ້ານເທິງເພື່ອປຽບທຽບສະເພາະພະແນກ · ສາມາດສະຫຼັບແທ່ງຊ້ອນ, ເສັ້ນ, ຫຼື ພື້ນທີ່ໄດ້'
                  : 'Click department codes above to isolate divisions · Switch between Stacked Bar, Lines, or Area views'}
              </span>
              <button
                type="button"
                onClick={() => setShowTable((prev) => !prev)}
                className="inline-flex items-center gap-1 font-semibold text-[#0755AD] dark:text-sky-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>
                  {showTable
                    ? isLo
                      ? 'ເຊື່ອງຕາຕະລາງພະແນກ'
                      : 'Hide Department Breakdown'
                    : isLo
                    ? `ເບິ່ງຕາຕະລາງທັງ ${trend.departmentSeries.length} ພະແນກ`
                    : `View All ${trend.departmentSeries.length} Departments`}
                </span>
                {showTable ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>
            </div>

            {showTable && (
              <div className="mt-3 overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-md">
                <table className="w-full text-xs text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
                      <th className="px-3 py-2 font-semibold">{isLo ? 'ລະຫັດ' : 'Code'}</th>
                      <th className="px-3 py-2 font-semibold">{isLo ? 'ພະແນກ / ໜ່ວຍງານ' : 'Department'}</th>
                      <th className="px-3 py-2 font-semibold text-right">{isLo ? 'ພະນັກງານ' : 'Staff'}</th>
                      <th className="px-3 py-2 font-semibold text-right">{isLo ? 'ຄຳຮ້ອງ' : 'Reqs'}</th>
                      <th className="px-3 py-2 font-semibold text-right">{isLo ? 'ມື້ລາພັກ' : 'Days'}</th>
                      <th className="px-3 py-2 font-semibold">{isLo ? 'ເດືອນສູງສຸດ' : 'Peak Period'}</th>
                      <th className="px-3 py-2 font-semibold text-right">{isLo ? 'ສິດທັງປີ' : 'Pool (d)'}</th>
                      <th className="px-3 py-2 font-semibold text-right">{isLo ? 'ອັດຕາ YTD' : 'YTD %'}</th>
                      <th className="px-3 py-2 font-semibold text-right">{isLo ? 'ສະຖານະ' : 'Pace'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {trend.departmentSeries.map((s) => {
                      const tier = getPaceTierMeta(s.paceTier, lang);
                      const barPct = Math.min(100, Math.max(0, s.ytdUtilizationPct));
                      return (
                        <tr key={s.departmentCode} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <td className="px-3 py-2 font-mono-tabular font-bold text-[#0755AD] dark:text-sky-400 whitespace-nowrap">
                            {s.departmentCode}
                          </td>
                          <td className="px-3 py-2 text-slate-800 dark:text-slate-200 max-w-[220px] truncate">
                            {s.departmentName}
                          </td>
                          <td className="px-3 py-2 text-right font-mono-tabular text-slate-700 dark:text-slate-300">
                            {s.headcount}
                          </td>
                          <td className="px-3 py-2 text-right font-mono-tabular text-slate-700 dark:text-slate-300">
                            {s.requestCount}
                          </td>
                          <td className="px-3 py-2 text-right font-mono-tabular font-semibold text-slate-900 dark:text-slate-100">
                            {s.periodTotalDays}
                          </td>
                          <td className="px-3 py-2 text-slate-600 dark:text-slate-300 whitespace-nowrap font-mono-tabular">
                            {s.peakPeriodLabel
                              ? `${s.peakPeriodLabel} (${s.peakPeriodDays}${isLo ? 'ມ' : 'd'})`
                              : '—'}
                          </td>
                          <td className="px-3 py-2 text-right font-mono-tabular text-slate-600 dark:text-slate-400">
                            {s.annualEntitledDays}
                          </td>
                          <td className="px-3 py-2 text-right font-mono-tabular">
                            <div className="inline-flex items-center justify-end gap-2 min-w-[104px]">
                              <div className="w-12 h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                                <div
                                  className="h-full rounded-full"
                                  style={{ width: `${barPct}%`, backgroundColor: s.color }}
                                />
                              </div>
                              <span className="font-semibold text-slate-900 dark:text-slate-100 w-11 text-right">
                                {s.ytdUtilizationPct.toFixed(1)}%
                              </span>
                            </div>
                          </td>
                          <td className={`px-3 py-2 text-right font-semibold whitespace-nowrap ${tier.textClass}`}>
                            {tier.label}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
};
