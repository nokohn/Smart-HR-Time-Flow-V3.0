import React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import { BarChart3, Calendar, Layers, TrendingUp } from 'lucide-react';
import { formatDepartmentCode } from '../../services/firestoreService';
import {
  buildMonthlyLeaveTrends,
  type CalendarQuickFilterKey,
  type EmployeeStatusFilter,
  type MonthlyLeaveTrendPoint
} from '../../utils/leaveCalendar';
import { translateStatus } from '../../utils/laoLabels';
import type {
  EmployeeRecord,
  LanguageCode,
  LeaveRequestRecord,
  LeaveTypeRecord,
  OrganizationalUnit
} from '../../types/enterprise';

interface MonthlyLeaveTrendsChartProps {
  year: number;
  activeMonth0: number;
  lang: LanguageCode;
  leaveRequests: LeaveRequestRecord[];
  leaveTypes: LeaveTypeRecord[];
  units: OrganizationalUnit[];
  employees?: EmployeeRecord[];
  selectedDepartment?: string;
  selectedEmployeeStatus?: EmployeeStatusFilter;
  selectedLeaveType?: string;
  quickFilters?: CalendarQuickFilterKey[];
  onSelectMonth?: (monthIndex0: number) => void;
}

const SERIES_CONFIG = [
  {
    key: 'ANNUAL' as const,
    reqKey: 'annualRequests' as const,
    color: '#0755AD',
    labelLo: 'ລາພັກປະຈຳປີ',
    labelEn: 'Annual Leave'
  },
  {
    key: 'SICK' as const,
    reqKey: 'sickRequests' as const,
    color: '#E11D48',
    labelLo: 'ລາປ່ວຍ',
    labelEn: 'Sick Leave'
  },
  {
    key: 'UNPAID' as const,
    reqKey: 'unpaidRequests' as const,
    color: '#D97706',
    labelLo: 'ລາບໍ່ຮັບເງິນ',
    labelEn: 'Unpaid Leave'
  },
  {
    key: 'OTHER' as const,
    reqKey: 'otherRequests' as const,
    color: '#0F766E',
    labelLo: 'ລາປະເພດອື່ນ',
    labelEn: 'Other Leave'
  }
];

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{
    name?: string;
    value?: number;
    color?: string;
    payload?: MonthlyLeaveTrendPoint;
  }>;
  metricMode: 'DAYS' | 'REQUESTS';
  lang: LanguageCode;
  year: number;
}

const MonthlyLeaveTooltip: React.FC<CustomTooltipProps> = ({
  active,
  payload,
  metricMode,
  lang,
  year
}) => {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0]?.payload;
  if (!point) return null;

  const isLo = lang === 'lo';
  const unitLabel =
    metricMode === 'DAYS'
      ? isLo
        ? 'ມື້'
        : 'days'
      : isLo
      ? 'ຄຳຮ້ອງ'
      : 'requests';

  const totalValue = metricMode === 'DAYS' ? point.totalDays : point.totalRequests;

  return (
    <div className="min-w-[220px] max-w-[270px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white/98 dark:bg-slate-900/98 shadow-lg p-3 text-xs space-y-2">
      <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-200/80 dark:border-slate-800">
        <span className="font-bold text-[#0B2447] dark:text-white">
          {point.fullLabel} {year}
        </span>
        <span className="font-mono-tabular font-bold text-[#0755AD] dark:text-sky-400">
          {totalValue} {unitLabel}
        </span>
      </div>

      <div className="space-y-1">
        {SERIES_CONFIG.map((s) => {
          const val = metricMode === 'DAYS' ? point[s.key] : point[s.reqKey];
          if (val <= 0) return null;
          return (
            <div key={s.key} className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                <span className="w-2.5 h-2.5 rounded-xs shrink-0" style={{ backgroundColor: s.color }} />
                <span>{isLo ? s.labelLo : s.labelEn}</span>
              </span>
              <span className="font-mono-tabular font-semibold text-slate-900 dark:text-slate-100">
                {val} {unitLabel}
              </span>
            </div>
          );
        })}
        {totalValue === 0 && (
          <div className="text-slate-500 dark:text-slate-400 italic">
            {isLo ? 'ບໍ່ມີລາຍການລາພັກໃນເດືອນນີ້' : 'No leave records in this month'}
          </div>
        )}
      </div>

      {point.departments.length > 0 && (
        <div className="pt-1.5 border-t border-slate-200/80 dark:border-slate-800 space-y-1">
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            {isLo ? 'ພະແນກ LHSE ທີ່ລາພັກ:' : 'LHSE Departments:'}
          </div>
          <div className="space-y-0.5">
            {point.departments.slice(0, 4).map((d) => (
              <div key={d.departmentId} className="flex items-center justify-between gap-2 text-[11px]">
                <span className="font-mono-tabular font-semibold text-slate-700 dark:text-slate-300">
                  {d.code}
                </span>
                <span className="font-mono-tabular text-slate-600 dark:text-slate-400">
                  {metricMode === 'DAYS'
                    ? `${d.days} ${isLo ? 'ມື້' : 'd'}`
                    : `${d.requests} ${isLo ? 'ຄຳຮ້ອງ' : 'req'}`}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="pt-1 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
        {isLo ? 'ຄລິກແທ່ງກຣາຟເພື່ອເປີດເດືອນນີ້ໃນປະຕິທິນ' : 'Click bar to jump calendar to this month'}
      </div>
    </div>
  );
};

export const MonthlyLeaveTrendsChart: React.FC<MonthlyLeaveTrendsChartProps> = ({
  year,
  activeMonth0,
  lang,
  leaveRequests,
  leaveTypes,
  units,
  employees = [],
  selectedDepartment = 'ALL',
  selectedEmployeeStatus = 'ALL',
  selectedLeaveType = 'ALL',
  quickFilters = [],
  onSelectMonth
}) => {
  const isLo = lang === 'lo';
  const [barLayout, setBarLayout] = React.useState<'STACKED' | 'GROUPED'>('STACKED');
  const [metricMode, setMetricMode] = React.useState<'DAYS' | 'REQUESTS'>('DAYS');
  const [includePending, setIncludePending] = React.useState<boolean>(false);

  const trends = React.useMemo(
    () =>
      buildMonthlyLeaveTrends({
        year,
        leaveRequests,
        leaveTypes,
        units,
        employees,
        selectedDepartment,
        selectedEmployeeStatus,
        selectedLeaveType,
        quickFilters,
        includePending,
        lang
      }),
    [year, leaveRequests, leaveTypes, units, employees, selectedDepartment, selectedEmployeeStatus, selectedLeaveType, quickFilters, includePending, lang]
  );

  const activeDepartmentLabel = React.useMemo(() => {
    if (!selectedDepartment || selectedDepartment === 'ALL') {
      return isLo ? 'ທຸກພະແນກ LHSE' : 'All LHSE Departments';
    }
    const unit = units.find((u) => u.id === selectedDepartment || u.departmentId === selectedDepartment);
    const code = formatDepartmentCode(unit?.code || selectedDepartment);
    const name = unit ? (isLo ? unit.nameLo : unit.nameEn || unit.nameLo) : '';
    return name ? `${code} — ${name}` : code;
  }, [selectedDepartment, units, isLo]);

  const activeMonthLabel = trends.months[activeMonth0]?.label;

  const hasAnyData = trends.totals.totalRequests > 0;

  const handleBarClick = (data: unknown) => {
    if (!onSelectMonth || !data || typeof data !== 'object') return;
    const rec = data as { monthIndex0?: number; payload?: { monthIndex0?: number } };
    const idx =
      typeof rec.monthIndex0 === 'number'
        ? rec.monthIndex0
        : typeof rec.payload?.monthIndex0 === 'number'
        ? rec.payload.monthIndex0
        : undefined;
    if (typeof idx === 'number' && idx >= 0 && idx <= 11) {
      onSelectMonth(idx);
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-4">
      {/* Header & Interactive Controls */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-0.5 min-w-0">
          <div className="flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-[#0755AD] dark:text-sky-400 shrink-0" />
            <h4 className="text-sm font-bold text-[#0B2447] dark:text-white">
              {isLo
                ? `ແນວໂນ້ມການລາພັກລາຍເດືອນຕາມປະເພດ (${year})`
                : `Monthly Leave Trends by Category (${year})`}
            </h4>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            {activeDepartmentLabel}
            {selectedEmployeeStatus !== 'ALL' && (
              <>
                {' · '}
                {isLo ? 'ສະຖານະ:' : 'Status:'} {translateStatus(selectedEmployeeStatus, lang)}
              </>
            )}
            {' · '}
            {includePending
              ? isLo
                ? 'ລວມຄຳຮ້ອງອະນຸມັດແລ້ວ ແລະ ລໍຖ້າອະນຸມັດ'
                : 'Approved & pending requests'
              : isLo
              ? 'ສະເພາະຄຳຮ້ອງທີ່ອະນຸມັດແລ້ວ'
              : 'Approved leave records only'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Metric Mode Toggle */}
          <div
            role="group"
            aria-label={isLo ? 'ໜ່ວຍວັດແທກ' : 'Metric unit'}
            className="inline-flex rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 p-0.5"
          >
            <button
              type="button"
              onClick={() => setMetricMode('DAYS')}
              className={`px-2.5 py-1 text-xs font-semibold rounded-sm transition-colors whitespace-nowrap ${
                metricMode === 'DAYS'
                  ? 'bg-white dark:bg-slate-900 text-[#0755AD] dark:text-sky-400 shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {isLo ? 'ຈຳນວນມື້' : 'Leave Days'}
            </button>
            <button
              type="button"
              onClick={() => setMetricMode('REQUESTS')}
              className={`px-2.5 py-1 text-xs font-semibold rounded-sm transition-colors whitespace-nowrap ${
                metricMode === 'REQUESTS'
                  ? 'bg-white dark:bg-slate-900 text-[#0755AD] dark:text-sky-400 shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {isLo ? 'ຄຳຮ້ອງ' : 'Requests'}
            </button>
          </div>

          {/* Stacked / Grouped Layout Toggle */}
          <div
            role="group"
            aria-label={isLo ? 'ຮູບແບບແທ່ງກຣາຟ' : 'Bar layout'}
            className="inline-flex rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 p-0.5"
          >
            <button
              type="button"
              onClick={() => setBarLayout('STACKED')}
              className={`px-2.5 py-1 text-xs font-semibold rounded-sm transition-colors inline-flex items-center gap-1 whitespace-nowrap ${
                barLayout === 'STACKED'
                  ? 'bg-white dark:bg-slate-900 text-[#0755AD] dark:text-sky-400 shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Layers className="w-3 h-3" />
              {isLo ? 'ຊ້ອນກັນ' : 'Stacked'}
            </button>
            <button
              type="button"
              onClick={() => setBarLayout('GROUPED')}
              className={`px-2.5 py-1 text-xs font-semibold rounded-sm transition-colors whitespace-nowrap ${
                barLayout === 'GROUPED'
                  ? 'bg-white dark:bg-slate-900 text-[#0755AD] dark:text-sky-400 shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {isLo ? 'ແຍກກຸ່ມ' : 'Grouped'}
            </button>
          </div>

          {/* Include Pending Checkbox */}
          <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer select-none px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50">
            <input
              type="checkbox"
              checked={includePending}
              onChange={(e) => setIncludePending(e.target.checked)}
              className="accent-[#0755AD] rounded-xs"
            />
            <span className="whitespace-nowrap">
              {isLo ? 'ລວມລໍຖ້າອະນຸມັດ' : 'Include Pending'}
            </span>
          </label>
        </div>
      </div>

      {/* Category Totals & Peak Month Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
        {SERIES_CONFIG.map((s) => {
          const ytdValue =
            metricMode === 'DAYS'
              ? trends.totals[s.key]
              : trends.months.reduce((sum, m) => sum + m[s.reqKey], 0);
          return (
            <div
              key={s.key}
              className="px-3 py-2 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40"
            >
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                <span className="w-2 h-2 rounded-xs shrink-0" style={{ backgroundColor: s.color }} />
                <span className="truncate">{isLo ? s.labelLo : s.labelEn}</span>
              </div>
              <div className="mt-1 text-sm font-bold font-mono-tabular text-slate-900 dark:text-slate-100">
                {ytdValue}{' '}
                <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400">
                  {metricMode === 'DAYS' ? (isLo ? 'ມື້' : 'days') : isLo ? 'ຄຳຮ້ອງ' : 'req'}
                </span>
              </div>
            </div>
          );
        })}

        <div className="col-span-2 sm:col-span-1 px-3 py-2 rounded-lg border border-blue-200/80 dark:border-blue-900/60 bg-blue-50/50 dark:bg-blue-950/30">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#0755AD] dark:text-sky-400">
            <TrendingUp className="w-3 h-3 shrink-0" />
            <span className="truncate">{isLo ? 'ເດືອນສູງສຸດ' : 'Peak Month'}</span>
          </div>
          <div className="mt-1 text-sm font-bold font-mono-tabular text-[#0B2447] dark:text-white truncate">
            {trends.peakMonth
              ? `${trends.peakMonth.label} (${
                  metricMode === 'DAYS'
                    ? `${trends.peakMonth.totalDays}${isLo ? 'ມ' : 'd'}`
                    : `${trends.peakMonth.totalRequests}`
                })`
              : '—'}
          </div>
        </div>
      </div>

      {/* Recharts Bar Chart Canvas */}
      <div className="w-full h-[270px] pt-1">
        {hasAnyData ? (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={trends.months}
              margin={{ top: 10, right: 12, left: -10, bottom: 2 }}
              barCategoryGap={barLayout === 'STACKED' ? '26%' : '18%'}
              barGap={2}
            >
              <CartesianGrid
                strokeDasharray="3 3"
                vertical={false}
                stroke="rgba(148, 163, 184, 0.28)"
              />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 11, fill: '#64748B' }}
                axisLine={{ stroke: 'rgba(148, 163, 184, 0.35)' }}
                tickLine={false}
              />
              <YAxis
                allowDecimals={metricMode === 'DAYS'}
                tick={{ fontSize: 11, fill: '#64748B' }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                cursor={{ fill: 'rgba(7, 85, 173, 0.07)' }}
                content={
                  <MonthlyLeaveTooltip
                    metricMode={metricMode}
                    lang={lang}
                    year={year}
                  />
                }
              />
              {activeMonthLabel && (
                <ReferenceLine
                  x={activeMonthLabel}
                  stroke="#0755AD"
                  strokeDasharray="4 4"
                  strokeOpacity={0.55}
                />
              )}
              {SERIES_CONFIG.map((series, idx) => (
                <Bar
                  key={series.key}
                  dataKey={metricMode === 'DAYS' ? series.key : series.reqKey}
                  name={isLo ? series.labelLo : series.labelEn}
                  stackId={barLayout === 'STACKED' ? 'leaveCat' : undefined}
                  fill={series.color}
                  radius={
                    barLayout === 'STACKED'
                      ? idx === SERIES_CONFIG.length - 1
                        ? [3, 3, 0, 0]
                        : [0, 0, 0, 0]
                      : [3, 3, 0, 0]
                  }
                  maxBarSize={barLayout === 'STACKED' ? 32 : 14}
                  className={onSelectMonth ? 'cursor-pointer' : undefined}
                  onClick={handleBarClick}
                />
              ))}
            </BarChart>
          </ResponsiveContainer>
        ) : (
          <div className="h-full rounded-lg border border-dashed border-slate-200 dark:border-slate-800 flex flex-col items-center justify-center text-center px-4">
            <Calendar className="w-7 h-7 text-slate-300 dark:text-slate-600 mb-2" />
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              {isLo
                ? `ຍັງບໍ່ມີຂໍ້ມູນການລາພັກໃນປີ ${year} ສຳລັບຕົວກອງທີ່ເລືອກ`
                : `No leave records found in ${year} for the active filter`}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              {isLo
                ? 'ປ່ຽນປີ, ພະແນກ ຫຼື ເປີດ "ລວມລໍຖ້າອະນຸມັດ" ເພື່ອເບິ່ງແນວໂນ້ມ'
                : 'Try switching year, department, or enabling "Include Pending"'}
            </p>
          </div>
        )}
      </div>

      {/* Footer Hint + Active Calendar Month Indicator */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          {SERIES_CONFIG.map((s) => (
            <span key={s.key} className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs shrink-0" style={{ backgroundColor: s.color }} />
              <span>{isLo ? s.labelLo : s.labelEn}</span>
            </span>
          ))}
        </div>
        <span className="font-mono-tabular">
          {isLo
            ? `ເສັ້ນປະ = ເດືອນປະຈຸບັນໃນປະຕິທິນ (${trends.months[activeMonth0]?.fullLabel || ''})`
            : `Dashed marker = active calendar month (${trends.months[activeMonth0]?.fullLabel || ''})`}
        </span>
      </div>
    </div>
  );
};
