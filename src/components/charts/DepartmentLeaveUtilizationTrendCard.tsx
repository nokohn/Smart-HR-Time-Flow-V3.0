import React from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import { CalendarClock, ChevronDown, ChevronUp, Download } from 'lucide-react';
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
  const unitSuffix = metricMode === 'CUMULATIVE_RATE' ? '%' : isLo ? ' ມື້' : 'd';

  const deptEntries = departmentSeries
    .map((s) => ({
      code: s.departmentCode,
      name: s.departmentName,
      color: s.color,
      val: Number(pt[s.departmentCode] ?? 0)
    }))
    .sort((a, b) => b.val - a.val);

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg shadow-lg p-3.5 text-xs min-w-[250px] max-w-[300px] space-y-2">
      <div className="border-b border-slate-100 dark:border-slate-800 pb-2 flex items-center justify-between gap-3">
        <span className="font-bold text-[#0B2447] dark:text-slate-100">{pt.fullLabel}</span>
        <span className="font-mono-tabular font-semibold text-[#0755AD] dark:text-sky-400">
          {metricMode === 'CUMULATIVE_RATE'
            ? `${isLo ? 'ສະເລ່ຍ' : 'Org'} ${pt.orgRatePct.toFixed(1)}%`
            : `${pt.orgPeriodDays} ${isLo ? 'ມື້' : 'days'}`}
        </span>
      </div>

      <div className="space-y-1 max-h-48 overflow-y-auto">
        {deptEntries.map((item) => (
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
            <span className="font-mono-tabular font-semibold text-slate-900 dark:text-slate-100 shrink-0">
              {item.val.toFixed(1)}
              {unitSuffix}
            </span>
          </div>
        ))}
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
  const [granularity, setGranularity] = React.useState<LeaveTrendGranularity>('MONTHLY');
  const [metricMode, setMetricMode] = React.useState<LeaveTrendMetricMode>('CUMULATIVE_RATE');
  const [includePending, setIncludePending] = React.useState(false);
  const [selectedYear, setSelectedYear] = React.useState<number | undefined>(undefined);
  const [hiddenDepts, setHiddenDepts] = React.useState<string[]>([]);
  const [showTable, setShowTable] = React.useState(false);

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
      granularity,
      metricMode,
      includePending,
      lang
    ]
  );

  // Reset hidden series if department filter narrows to a single department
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

  const handleExportCsv = () => {
    exportRowsToCsv(
      `lhse-departmental-leave-trends-${trend.year}-${granularity.toLowerCase()}.csv`,
      [
        'Period',
        'OrgAvgRatePct',
        'OrgPeriodDays',
        'LinearPacePct',
        ...trend.departmentSeries.map(
          (s) => `${s.departmentCode}_${metricMode === 'CUMULATIVE_RATE' ? 'RatePct' : 'Days'}`
        )
      ],
      trend.points.map((pt) => [
        pt.periodKey,
        `${pt.orgRatePct.toFixed(1)}%`,
        pt.orgPeriodDays,
        `${pt.paceBenchmarkPct.toFixed(1)}%`,
        ...trend.departmentSeries.map((s) => {
          const v = Number(pt[s.departmentCode] ?? 0);
          return metricMode === 'CUMULATIVE_RATE' ? `${v.toFixed(1)}%` : v;
        })
      ])
    );
  };

  return (
    <section
      aria-label={isLo ? 'ການວິເຄາະແນວໂນ້ມການໃຊ້ວັນລາພັກຕາມພະແນກ' : 'Departmental Leave Utilization Trend Analysis'}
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
              {isLo
                ? 'ການວິເຄາະແນວໂນ້ມການໃຊ້ວັນລາພັກຕາມພະແນກ'
                : 'Departmental Leave Utilization Trend Analysis'}
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              {isLo
                ? `ປີງົບປະມານ ${trend.year} · ${trend.departmentSeries.length} ໜ່ວຍງານ · ຕິດຕາມອັດຕາສະສົມ ແລະ ຮອບລະດູການລາພັກ`
                : `FY ${trend.year} · ${trend.departmentSeries.length} divisions · Tracks YTD quota consumption vs. seasonal leave demand`}
            </p>
          </div>
        </div>

        {/* Interactive Toolbar */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Granularity Toggle */}
          <div
            role="group"
            aria-label={isLo ? 'ໄລຍະເວລາ' : 'Trend granularity'}
            className="inline-flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 rounded-md border border-slate-200/80 dark:border-slate-700"
          >
            <button
              type="button"
              onClick={() => setGranularity('MONTHLY')}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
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
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                granularity === 'QUARTERLY'
                  ? 'bg-white dark:bg-slate-900 text-[#0755AD] dark:text-sky-300 font-semibold shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {isLo ? 'ລາຍໄຕມາດ' : 'Quarterly'}
            </button>
          </div>

          {/* Metric Toggle */}
          <div
            role="group"
            aria-label={isLo ? 'ຕົວຊີ້ວັດ' : 'Metric mode'}
            className="inline-flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 rounded-md border border-slate-200/80 dark:border-slate-700"
          >
            <button
              type="button"
              onClick={() => setMetricMode('CUMULATIVE_RATE')}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                metricMode === 'CUMULATIVE_RATE'
                  ? 'bg-white dark:bg-slate-900 text-[#0B2447] dark:text-white font-semibold shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {isLo ? 'ອັດຕາສະສົມ (%)' : 'YTD Rate %'}
            </button>
            <button
              type="button"
              onClick={() => setMetricMode('PERIOD_DAYS')}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                metricMode === 'PERIOD_DAYS'
                  ? 'bg-white dark:bg-slate-900 text-[#0B2447] dark:text-white font-semibold shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {isLo ? 'ມື້ລາພັກ' : 'Leave Days'}
            </button>
          </div>

          {/* Pending Requests Toggle */}
          <button
            type="button"
            onClick={() => setIncludePending((p) => !p)}
            className={`h-8 px-2.5 text-xs font-semibold rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              includePending
                ? 'border-[#0755AD]/60 dark:border-sky-500/60 bg-sky-50/80 dark:bg-sky-950/50 text-[#0755AD] dark:text-sky-300'
                : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            {includePending
              ? isLo
                ? 'ລວມຄຳຮ້ອງລໍຖ້າ'
                : '+ Pending Included'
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
              className="h-8 px-2 text-xs font-mono-tabular font-semibold rounded-md bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-slate-800 dark:text-slate-100 cursor-pointer"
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
            className="h-8 px-2.5 inline-flex items-center gap-1.5 text-xs font-semibold rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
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
            {isLo ? 'ອັດຕາໃຊ້ວັນລາພັກສະສົມອົງກອນ' : 'Org YTD Leave Utilization'}
          </div>
          <div className="mt-0.5 flex items-baseline gap-2 font-mono-tabular">
            <span className="text-lg font-bold text-[#0F766E] dark:text-teal-300">
              {trend.summary.orgYtdUtilizationPct.toFixed(1)}%
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {trend.summary.totalUsedDays}/{trend.summary.totalEntitledDays} {isLo ? 'ມື້' : 'd'}
            </span>
          </div>
        </div>

        <div className="px-5 py-3">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {isLo ? 'ຊ່ວງເວລາລາພັກສູງສຸດ' : 'Peak Leave Demand Period'}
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
            {isLo ? 'ພະແນກໃຊ້ສິດສູງສຸດ' : 'Highest Utilization Dept'}
          </div>
          <div className="mt-0.5 flex items-baseline gap-2 font-mono-tabular">
            <span className="text-lg font-bold text-slate-900 dark:text-slate-100">
              {trend.summary.highestDeptCode || '—'}
            </span>
            {trend.summary.highestDeptRatePct !== null && (
              <span className="text-xs font-semibold text-amber-700 dark:text-amber-400">
                {trend.summary.highestDeptRatePct.toFixed(1)}%
              </span>
            )}
          </div>
        </div>

        <div className="px-5 py-3">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {isLo ? 'ຄວາມສ່ຽງສິດຄົງຄ້າງ / ລໍຖ້າອະນຸມັດ' : 'Pace Watch · Pending Load'}
          </div>
          <div className="mt-0.5 flex items-baseline gap-2 font-mono-tabular">
            <span className="text-lg font-bold text-slate-900 dark:text-slate-100">
              {trend.summary.highUsageDeptCount}
              <span className="text-xs font-normal text-slate-500 dark:text-slate-400 mx-1">/</span>
              {trend.summary.underUtilizedDeptCount}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {isLo
                ? `ສູງ/ໜ້ອຍ · ລໍຖ້າ ${trend.summary.totalPendingDays} ມື້`
                : `high/low · ${trend.summary.totalPendingDays}d pending`}
            </span>
          </div>
        </div>
      </div>

      {/* Main Trend Line Chart */}
      <div className="p-5">
        {trend.departmentSeries.length === 0 ? (
          <div className="h-72 flex items-center justify-center text-xs text-slate-500 dark:text-slate-400">
            {isLo ? 'ບໍ່ມີຂໍ້ມູນການລາພັກໃນຂອບເຂດທີ່ເລືອກ' : 'No departmental leave data available in this scope'}
          </div>
        ) : (
          <>
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={trend.points} margin={{ top: 10, right: 16, left: 4, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: '#475569', fontWeight: 600 }}
                  />
                  <YAxis
                    allowDecimals={metricMode === 'PERIOD_DAYS'}
                    domain={metricMode === 'CUMULATIVE_RATE' ? [0, 'auto'] : [0, 'auto']}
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
                      strokeOpacity={0.5}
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
                return (
                  <button
                    key={s.departmentCode}
                    type="button"
                    onClick={() => toggleDeptSeries(s.departmentCode)}
                    className={`px-2 py-1 rounded text-[11px] font-mono-tabular font-semibold inline-flex items-center gap-1.5 transition-opacity whitespace-nowrap shrink-0 cursor-pointer border ${
                      isHidden
                        ? 'opacity-40 border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 text-slate-500'
                        : 'border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700/80'
                    }`}
                  >
                    <span
                      className="w-2 h-2 rounded-xs shrink-0"
                      style={{ backgroundColor: s.color }}
                    />
                    <span>{s.departmentCode}</span>
                    <span className="text-slate-500 dark:text-slate-400 font-normal">
                      {s.ytdUtilizationPct.toFixed(0)}%
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Footer & Collapsible Breakdown Table */}
            <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
              <span>
                {metricMode === 'CUMULATIVE_RATE'
                  ? isLo
                    ? 'ຄລິກລະຫັດພະແນກດ້ານເທິງເພື່ອເປີດ/ປິດເສັ້ນກຣາຟ · ເສັ້ນປະສີແດງ = ເກນໃຊ້ສູງ 85%'
                    : 'Click department codes above to toggle lines · Dashed red guide = 85% high-utilization threshold'
                  : isLo
                  ? 'ສະແດງຈຳນວນມື້ລາພັກຕາມຊ່ວງເວລາ ເພື່ອກວດຈັບລະດູການລາພັກສູງ'
                  : 'Displays period leave volume in days to identify seasonal staffing bottlenecks'}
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
                      : 'Hide Utilization Table'
                    : isLo
                    ? `ເບິ່ງຕາຕະລາງທັງ ${trend.departmentSeries.length} ພະແນກ`
                    : `View All ${trend.departmentSeries.length} Divisions`}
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
                      <th className="px-3 py-2 font-semibold">{isLo ? 'ພະແນກ / ໜ່ວຍງານ' : 'Division'}</th>
                      <th className="px-3 py-2 font-semibold text-right">{isLo ? 'ພະນັກງານ' : 'Staff'}</th>
                      <th className="px-3 py-2 font-semibold text-right">{isLo ? 'ໃຊ້ແລ້ວ (ມື້)' : 'Used (d)'}</th>
                      <th className="px-3 py-2 font-semibold text-right">{isLo ? 'ສິດທັງປີ (ມື້)' : 'Pool (d)'}</th>
                      <th className="px-3 py-2 font-semibold text-right">{isLo ? 'ຄົງເຫຼືອ' : 'Remaining'}</th>
                      <th className="px-3 py-2 font-semibold text-right">{isLo ? 'ອັດຕາ YTD' : 'YTD %'}</th>
                      <th className="px-3 py-2 font-semibold text-right">{isLo ? 'ແນວໂນ້ມ' : 'Pace'}</th>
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
                          <td className="px-3 py-2 text-slate-800 dark:text-slate-200 max-w-[240px] truncate">
                            {s.departmentName}
                          </td>
                          <td className="px-3 py-2 text-right font-mono-tabular text-slate-700 dark:text-slate-300">
                            {s.headcount}
                          </td>
                          <td className="px-3 py-2 text-right font-mono-tabular font-semibold text-slate-900 dark:text-slate-100">
                            {s.ytdUsedDays}
                          </td>
                          <td className="px-3 py-2 text-right font-mono-tabular text-slate-600 dark:text-slate-400">
                            {s.annualEntitledDays}
                          </td>
                          <td className="px-3 py-2 text-right font-mono-tabular text-slate-700 dark:text-slate-300">
                            {s.remainingDays}
                          </td>
                          <td className="px-3 py-2 text-right font-mono-tabular">
                            <div className="inline-flex items-center justify-end gap-2 min-w-[106px]">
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
