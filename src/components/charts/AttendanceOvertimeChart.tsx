import React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import { Clock, RotateCcw, TrendingUp } from 'lucide-react';
import type { LanguageCode } from '../../types/enterprise';
import {
  OVERTIME_CATEGORY_META,
  type AttendanceOvertimeSummary,
  type OvertimeTrendWindow
} from '../../utils/attendanceOvertime';

const TREND_LINE_COLOR = '#0F766E';
const DEPT_BAR_COLORS = ['#0755AD', '#0F766E', '#4F46E5', '#D97706', '#0284C7', '#7C3AED'];

interface AttendanceOvertimeChartProps {
  lang: LanguageCode;
  summary: AttendanceOvertimeSummary;
  trendWindow: OvertimeTrendWindow;
  onChangeTrendWindow: (next: OvertimeTrendWindow) => void;
  hasDateFilter: boolean;
  dateRangeLabel?: string;
  onResetDateFilter?: () => void;
}

interface MonthlyTooltipPayloadItem {
  payload?: {
    monthKey: string;
    label: string;
    totalOvertimeHours: number;
    weekdayStandardHours: number;
    weekdayExtendedHours: number;
    weekendHours: number;
    holidayHours: number;
    sessionsWithOvertime: number;
    uniqueEmployees: number;
    movingAvgHours: number;
  };
}

const MonthlyOvertimeTooltip: React.FC<{
  active?: boolean;
  payload?: MonthlyTooltipPayloadItem[];
  isLo: boolean;
}> = ({ active, payload, isLo }) => {
  if (!active || !payload || payload.length === 0 || !payload[0]?.payload) return null;
  const row = payload[0].payload;
  const hUnit = isLo ? 'ຊມ' : 'h';

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2.5 shadow-md text-xs space-y-1.5 min-w-[205px]">
      <div className="flex items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-1">
        <span className="font-mono-tabular font-semibold text-slate-900 dark:text-slate-100">
          {row.monthKey}
        </span>
        <span className="font-mono-tabular font-bold text-[#0755AD] dark:text-sky-300">
          {row.totalOvertimeHours} {hUnit}
        </span>
      </div>

      <div className="space-y-1">
        <div className="flex items-center justify-between gap-3">
          <span className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
            <span
              className="w-2.5 h-2.5 rounded-xs shrink-0"
              style={{ backgroundColor: OVERTIME_CATEGORY_META.WEEKDAY_STANDARD.color }}
            />
            {isLo
              ? OVERTIME_CATEGORY_META.WEEKDAY_STANDARD.labelLo
              : OVERTIME_CATEGORY_META.WEEKDAY_STANDARD.labelEn}
          </span>
          <span className="font-mono-tabular font-semibold text-slate-900 dark:text-slate-100">
            {row.weekdayStandardHours} {hUnit}
          </span>
        </div>

        <div className="flex items-center justify-between gap-3">
          <span className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
            <span
              className="w-2.5 h-2.5 rounded-xs shrink-0"
              style={{ backgroundColor: OVERTIME_CATEGORY_META.WEEKDAY_EXTENDED.color }}
            />
            {isLo
              ? OVERTIME_CATEGORY_META.WEEKDAY_EXTENDED.labelLo
              : OVERTIME_CATEGORY_META.WEEKDAY_EXTENDED.labelEn}
          </span>
          <span className="font-mono-tabular font-semibold text-slate-900 dark:text-slate-100">
            {row.weekdayExtendedHours} {hUnit}
          </span>
        </div>

        <div className="flex items-center justify-between gap-3">
          <span className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
            <span
              className="w-2.5 h-2.5 rounded-xs shrink-0"
              style={{ backgroundColor: OVERTIME_CATEGORY_META.WEEKEND.color }}
            />
            {isLo
              ? OVERTIME_CATEGORY_META.WEEKEND.labelLo
              : OVERTIME_CATEGORY_META.WEEKEND.labelEn}
          </span>
          <span className="font-mono-tabular font-semibold text-slate-900 dark:text-slate-100">
            {row.weekendHours} {hUnit}
          </span>
        </div>

        <div className="flex items-center justify-between gap-3">
          <span className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
            <span
              className="w-2.5 h-2.5 rounded-xs shrink-0"
              style={{ backgroundColor: OVERTIME_CATEGORY_META.HOLIDAY.color }}
            />
            {isLo
              ? OVERTIME_CATEGORY_META.HOLIDAY.labelLo
              : OVERTIME_CATEGORY_META.HOLIDAY.labelEn}
          </span>
          <span className="font-mono-tabular font-semibold text-slate-900 dark:text-slate-100">
            {row.holidayHours} {hUnit}
          </span>
        </div>
      </div>

      <div className="pt-1 border-t border-slate-100 dark:border-slate-800 space-y-0.5 text-[11px] text-slate-600 dark:text-slate-400">
        <div className="flex items-center justify-between gap-3">
          <span>{isLo ? 'ຄ່າສະເລ່ຍເຄື່ອນທີ່ 3 ເດືອນ' : '3-Month Rolling Avg'}</span>
          <span className="font-mono-tabular font-semibold text-[#0F766E] dark:text-teal-300">
            {row.movingAvgHours} {hUnit}
          </span>
        </div>
        <div className="flex items-center justify-between gap-3">
          <span>{isLo ? 'ຈຳນວນຄັ້ງ / ພະນັກງານ' : 'Sessions / Staff'}</span>
          <span className="font-mono-tabular font-semibold text-slate-800 dark:text-slate-200">
            {row.sessionsWithOvertime} · {row.uniqueEmployees}
          </span>
        </div>
      </div>
    </div>
  );
};

export const AttendanceOvertimeChart: React.FC<AttendanceOvertimeChartProps> = ({
  lang,
  summary,
  trendWindow,
  onChangeTrendWindow,
  hasDateFilter,
  dateRangeLabel,
  onResetDateFilter
}) => {
  const isLo = lang === 'lo';
  const [breakdownView, setBreakdownView] = React.useState<'category' | 'department'>('category');
  const hUnit = isLo ? 'ຊມ' : 'h';

  const activeCategorySlices = React.useMemo(
    () => summary.categoryBreakdown.filter((item) => item.hours > 0),
    [summary.categoryBreakdown]
  );

  const windowOptions: ReadonlyArray<{ id: OvertimeTrendWindow; label: string }> = [
    { id: '6M', label: isLo ? '6 ເດືອນ' : '6M' },
    { id: '12M', label: isLo ? '12 ເດືອນ' : '12M' },
    { id: 'ALL', label: isLo ? 'ທັງໝົດ' : 'All' }
  ];

  const hasOvertimeData = summary.totalOvertimeHours > 0;

  return (
    <section
      aria-label={
        isLo
          ? 'ກຣາຟສະຫຼຸບຊົ່ວໂມງເຮັດວຽກລ່ວງເວລາ ແລະ ແນວໂນ້ມລາຍເດືອນ'
          : 'Overtime hours breakdown and monthly trend visualization'
      }
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
    >
      {/* Header Row */}
      <div className="px-4 py-3.5 border-b border-slate-100 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-[#4F46E5] dark:text-indigo-400 shrink-0" />
            <h4 className="text-sm font-bold text-[#0B2447] dark:text-slate-100 truncate">
              {isLo
                ? 'ສະຫຼຸບຊົ່ວໂມງລ່ວງເວລາ & ແນວໂນ້ມລາຍເດືອນ'
                : 'Overtime Hours Breakdown & Monthly Trend'}
            </h4>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="font-mono-tabular">
              {isLo
                ? `ເກນປົກກະຕິ ${summary.standardDailyHours} ຊມ/ມື້ (ຄິດໄລ່ຈາກ Check In–Check Out)`
                : `Baseline ${summary.standardDailyHours}h/day from paired Check-In/Check-Out`}
            </span>
            {dateRangeLabel && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular">{dateRangeLabel}</span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span>
              {isLo
                ? 'ຕິດຕາມພາລະວຽກ (ບໍ່ຄິດໄລ່ເງິນ OT ຕາມນະໂຍບາຍ LHSE)'
                : 'Workload visibility (non-payable under LHSE No-OT policy)'}
            </span>
          </p>
        </div>

        {/* Interactive Controls */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div
            role="group"
            aria-label={isLo ? 'ເລືອກມຸມມອງການແຍກຊົ່ວໂມງ' : 'Breakdown dimension'}
            className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-lg"
          >
            <button
              type="button"
              aria-pressed={breakdownView === 'category'}
              onClick={() => setBreakdownView('category')}
              className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                breakdownView === 'category'
                  ? 'bg-white dark:bg-slate-900 text-[#0B2447] dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {isLo ? 'ຕາມປະເພດ' : 'By Category'}
            </button>
            <button
              type="button"
              aria-pressed={breakdownView === 'department'}
              onClick={() => setBreakdownView('department')}
              className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                breakdownView === 'department'
                  ? 'bg-white dark:bg-slate-900 text-[#0B2447] dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {isLo ? 'ຕາມພະແນກ' : 'By Department'}
            </button>
          </div>

          <div
            role="group"
            aria-label={isLo ? 'ຊ່ວງເວລາແນວໂນ້ມລາຍເດືອນ' : 'Monthly trend window'}
            className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-lg"
          >
            {windowOptions.map((opt) => {
              const active = trendWindow === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onChangeTrendWindow(opt.id)}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-white dark:bg-slate-900 text-[#0B2447] dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Tabular Summary Strip (hairline dividers, no nested cards) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-slate-100 dark:divide-slate-800 border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40">
        <div className="px-4 py-3">
          <div className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
            {isLo ? 'ຊົ່ວໂມງລ່ວງເວລາລວມ' : 'Total Overtime Hours'}
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="font-mono-tabular text-lg font-bold text-[#0B2447] dark:text-white">
              {summary.totalOvertimeHours} {hUnit}
            </span>
            <span className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400">
              {summary.overtimeSharePercent}% {isLo ? 'ຂອງຊົ່ວໂມງລວມ' : 'of worked hrs'}
            </span>
          </div>
        </div>

        <div className="px-4 py-3">
          <div className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
            {isLo ? 'ຈຳນວນຄັ້ງ & ພະນັກງານ' : 'OT Sessions & Staff'}
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="font-mono-tabular text-lg font-bold text-[#0755AD] dark:text-sky-300">
              {summary.sessionsWithOvertime}
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {isLo
                ? `ຄັ້ງ · ${summary.uniqueEmployeesWithOvertime} ຄົນ`
                : `sessions · ${summary.uniqueEmployeesWithOvertime} staff`}
            </span>
          </div>
        </div>

        <div className="px-4 py-3">
          <div className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
            {isLo ? 'ສະເລ່ຍຕໍ່ຄັ້ງ' : 'Avg. per OT Session'}
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="font-mono-tabular text-lg font-bold text-[#0F766E] dark:text-teal-300">
              {summary.avgOvertimePerSession} {hUnit}
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {isLo ? `ຈາກ ${summary.totalSessions} ວັນເຮັດວຽກ` : `across ${summary.totalSessions} days`}
            </span>
          </div>
        </div>

        <div className="px-4 py-3">
          <div className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
            {isLo ? 'ເດືອນທີ່ສູງສຸດ' : 'Peak Month'}
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="font-mono-tabular text-lg font-bold text-[#4F46E5] dark:text-indigo-300">
              {summary.peakMonth ? `${summary.peakMonth.overtimeHours} ${hUnit}` : '—'}
            </span>
            <span className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400">
              {summary.peakMonth ? summary.peakMonth.monthKey : isLo ? 'ຍັງບໍ່ມີຂໍ້ມູນ' : 'No OT logged'}
            </span>
          </div>
        </div>
      </div>

      {/* Main Visualization Area */}
      {!hasOvertimeData ? (
        <div className="px-6 py-10 text-center space-y-3">
          <div className="mx-auto w-10 h-10 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-500 dark:text-slate-400">
            <Clock className="w-5 h-5" />
          </div>
          <div className="space-y-1 max-w-lg mx-auto">
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
              {isLo
                ? 'ຍັງບໍ່ພົບຊົ່ວໂມງເຮັດວຽກລ່ວງເວລາໃນຊ່ວງເວລາທີ່ເລືອກ'
                : 'No overtime hours recorded in the selected period'}
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {isLo
                ? `ລະບົບຈະຄິດໄລ່ຊົ່ວໂມງລ່ວງເວລາອັດຕະໂນມັດ ເມື່ອໄລຍະເວລາ Check In → Check Out ເກີນ ${summary.standardDailyHours} ຊົ່ວໂມງ/ມື້ ຫຼື ມີການລົງເວລາໃນວັນເສົາ-ອາທິດ ແລະ ວັນພັກທາງການ.`
                : `Overtime hours are calculated automatically whenever paired Check-In to Check-Out duration exceeds ${summary.standardDailyHours}h/day, or on weekends and verified holidays.`}
            </p>
          </div>
          {hasDateFilter && onResetDateFilter && (
            <div className="pt-1">
              <button
                type="button"
                onClick={onResetDateFilter}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {isLo ? 'ລ້າງຕົວກອງວັນທີ' : 'Reset Date Filter'}
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12">
          {/* Left: Monthly Trend Visualization (Stacked Bars + 3M Moving Avg Line) */}
          <div className="xl:col-span-7 p-4 flex flex-col justify-between min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3 text-xs">
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                {isLo ? 'ແນວໂນ້ມຊົ່ວໂມງລ່ວງເວລາລາຍເດືອນ' : 'Monthly Overtime Trend'}
              </span>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-600 dark:text-slate-300">
                {summary.categoryBreakdown.map((cat) => (
                  <span key={cat.key} className="inline-flex items-center gap-1">
                    <span
                      className="w-2.5 h-2.5 rounded-xs shrink-0"
                      style={{ backgroundColor: cat.color }}
                    />
                    <span>{isLo ? cat.labelLo : cat.labelEn}</span>
                  </span>
                ))}
                <span className="inline-flex items-center gap-1">
                  <span
                    className="w-3 h-0.5 rounded-xs shrink-0"
                    style={{ backgroundColor: TREND_LINE_COLOR }}
                  />
                  <span>{isLo ? 'ຄ່າສະເລ່ຍ 3 ເດືອນ' : '3M Avg'}</span>
                </span>
              </div>
            </div>

            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={summary.monthlyTrend}
                  margin={{ top: 8, right: 12, left: -12, bottom: 2 }}
                  barCategoryGap="24%"
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke="#E2E8F0"
                    strokeOpacity={0.65}
                  />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    tickLine={false}
                    axisLine={{ stroke: '#CBD5E1' }}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    tickLine={false}
                    axisLine={false}
                    unit={isLo ? '' : 'h'}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(148, 163, 184, 0.12)' }}
                    content={<MonthlyOvertimeTooltip isLo={isLo} />}
                  />
                  <Bar
                    dataKey="weekdayStandardHours"
                    stackId="ot"
                    fill={OVERTIME_CATEGORY_META.WEEKDAY_STANDARD.color}
                    maxBarSize={36}
                  />
                  <Bar
                    dataKey="weekdayExtendedHours"
                    stackId="ot"
                    fill={OVERTIME_CATEGORY_META.WEEKDAY_EXTENDED.color}
                    maxBarSize={36}
                  />
                  <Bar
                    dataKey="weekendHours"
                    stackId="ot"
                    fill={OVERTIME_CATEGORY_META.WEEKEND.color}
                    maxBarSize={36}
                  />
                  <Bar
                    dataKey="holidayHours"
                    stackId="ot"
                    fill={OVERTIME_CATEGORY_META.HOLIDAY.color}
                    radius={[4, 4, 0, 0]}
                    maxBarSize={36}
                  />
                  <Line
                    type="monotone"
                    dataKey="movingAvgHours"
                    stroke={TREND_LINE_COLOR}
                    strokeWidth={2.25}
                    dot={{ r: 3, fill: TREND_LINE_COLOR, strokeWidth: 0 }}
                    activeDot={{ r: 5 }}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Right: Breakdown Visualization (By Category Donut or By Department Horizontal Bar) */}
          <div className="xl:col-span-5 p-4 border-t xl:border-t-0 xl:border-l border-slate-100 dark:border-slate-800 flex flex-col justify-between gap-3 min-w-0">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                {breakdownView === 'category'
                  ? isLo
                    ? 'ການແຈກຢາຍຕາມປະເພດລ່ວງເວລາ'
                    : 'Breakdown by Overtime Category'
                  : isLo
                  ? 'ການແຈກຢາຍຕາມພະແນກ'
                  : 'Breakdown by Department'}
              </span>
              <span className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400">
                {summary.totalOvertimeHours} {hUnit}
              </span>
            </div>

            {breakdownView === 'category' ? (
              <>
                <div className="relative h-40 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={activeCategorySlices}
                        dataKey="hours"
                        nameKey={isLo ? 'labelLo' : 'labelEn'}
                        cx="50%"
                        cy="50%"
                        innerRadius={46}
                        outerRadius={66}
                        paddingAngle={activeCategorySlices.length > 1 ? 3 : 0}
                        stroke="none"
                      >
                        {activeCategorySlices.map((entry) => (
                          <Cell key={entry.key} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(val, name) => [
                          `${Number(val ?? 0)} ${hUnit}`,
                          String(name)
                        ]}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                    <span className="font-mono-tabular text-lg font-bold text-[#0B2447] dark:text-slate-100 leading-none">
                      {summary.totalOvertimeHours} {hUnit}
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                      {isLo ? 'ຊົ່ວໂມງລວມ' : 'Total OT'}
                    </span>
                  </div>
                </div>

                <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {summary.categoryBreakdown.map((item) => (
                    <div key={item.key} className="py-2 flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2 text-slate-700 dark:text-slate-300 font-medium min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-xs shrink-0"
                          style={{ backgroundColor: item.color }}
                        />
                        <span className="truncate">{isLo ? item.labelLo : item.labelEn}</span>
                      </span>
                      <span className="font-mono-tabular font-semibold text-slate-900 dark:text-slate-100 shrink-0">
                        {item.hours} {hUnit}{' '}
                        <span className="text-slate-500 dark:text-slate-400 font-normal">
                          ({item.sharePercent}%)
                        </span>
                      </span>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <div className="flex flex-col justify-between gap-3 flex-1">
                <div className="h-44 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={summary.departmentBreakdown.slice(0, 6)}
                      layout="vertical"
                      margin={{ top: 4, right: 16, left: 4, bottom: 4 }}
                    >
                      <CartesianGrid
                        strokeDasharray="3 3"
                        horizontal={false}
                        stroke="#E2E8F0"
                        strokeOpacity={0.65}
                      />
                      <XAxis
                        type="number"
                        tick={{ fontSize: 11, fill: '#64748B' }}
                        tickLine={false}
                        axisLine={{ stroke: '#CBD5E1' }}
                      />
                      <YAxis
                        type="category"
                        dataKey="departmentCode"
                        width={68}
                        tick={{ fontSize: 11, fill: '#475569' }}
                        tickLine={false}
                        axisLine={false}
                      />
                      <Tooltip
                        formatter={(val) => [`${Number(val ?? 0)} ${hUnit}`, isLo ? 'ຊົ່ວໂມງລ່ວງເວລາ' : 'Overtime Hours']}
                      />
                      <Bar dataKey="overtimeHours" radius={[0, 4, 4, 0]} maxBarSize={20}>
                        {summary.departmentBreakdown.slice(0, 6).map((dept, idx) => (
                          <Cell
                            key={dept.departmentId}
                            fill={DEPT_BAR_COLORS[idx % DEPT_BAR_COLORS.length]}
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>

                <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {summary.departmentBreakdown.slice(0, 5).map((dept, idx) => (
                    <div key={dept.departmentId} className="py-1.5 flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2 min-w-0 text-slate-700 dark:text-slate-300">
                        <span
                          className="w-2.5 h-2.5 rounded-xs shrink-0"
                          style={{ backgroundColor: DEPT_BAR_COLORS[idx % DEPT_BAR_COLORS.length] }}
                        />
                        <span className="font-mono-tabular font-semibold">{dept.departmentCode}</span>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {dept.employeeCount} {isLo ? 'ຄົນ' : 'staff'} · {dept.sessionsWithOvertime}{' '}
                          {isLo ? 'ຄັ້ງ' : 'days'}
                        </span>
                      </span>
                      <span className="font-mono-tabular font-semibold text-slate-900 dark:text-slate-100 shrink-0">
                        {dept.overtimeHours} {hUnit}{' '}
                        <span className="text-slate-500 dark:text-slate-400 font-normal">
                          ({dept.sharePercent}%)
                        </span>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
