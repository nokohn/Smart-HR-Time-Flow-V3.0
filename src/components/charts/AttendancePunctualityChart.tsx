import React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import { BarChart3, Clock, RotateCcw } from 'lucide-react';
import type { LanguageCode } from '../../types/enterprise';
import type {
  AttendancePunctualitySummary,
  PunctualityFilter
} from '../../utils/attendancePunctuality';

const ON_TIME_COLOR = '#15966B';
const LATE_COLOR = '#D97706';

interface AttendancePunctualityChartProps {
  lang: LanguageCode;
  summary: AttendancePunctualitySummary;
  activeFilter: PunctualityFilter;
  onChangeFilter: (next: PunctualityFilter) => void;
  hasDateFilter: boolean;
  dateRangeLabel?: string;
  onResetDateFilter?: () => void;
  onQuickCheckIn?: () => void;
  disableQuickCheckIn?: boolean;
}

interface CustomTooltipPayloadItem {
  dataKey?: string;
  value?: number;
  payload?: {
    bucketKey: string;
    label: string;
    onTime: number;
    late: number;
    total: number;
    onTimeRate: number;
  };
}

const PunctualityTooltip: React.FC<{
  active?: boolean;
  payload?: CustomTooltipPayloadItem[];
  isLo: boolean;
}> = ({ active, payload, isLo }) => {
  if (!active || !payload || payload.length === 0 || !payload[0]?.payload) {
    return null;
  }
  const row = payload[0].payload;
  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2.5 shadow-md text-xs space-y-1.5 min-w-[172px]">
      <div className="font-mono-tabular font-semibold text-slate-900 dark:text-slate-100 border-b border-slate-100 dark:border-slate-800 pb-1">
        {row.bucketKey}
      </div>
      <div className="flex items-center justify-between gap-4">
        <span className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
          <span className="w-2.5 h-2.5 rounded-xs shrink-0" style={{ backgroundColor: ON_TIME_COLOR }} />
          {isLo ? 'ມາຕົງເວລາ' : 'On-Time'}
        </span>
        <span className="font-mono-tabular font-semibold text-emerald-700 dark:text-emerald-400">
          {row.onTime}
        </span>
      </div>
      <div className="flex items-center justify-between gap-4">
        <span className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
          <span className="w-2.5 h-2.5 rounded-xs shrink-0" style={{ backgroundColor: LATE_COLOR }} />
          {isLo ? 'ມາຊ້າ' : 'Late'}
        </span>
        <span className="font-mono-tabular font-semibold text-amber-700 dark:text-amber-400">
          {row.late}
        </span>
      </div>
      <div className="flex items-center justify-between gap-4 pt-1 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
        <span>{isLo ? 'ອັດຕາຕົງເວລາ' : 'Punctuality'}</span>
        <span className="font-mono-tabular font-semibold text-slate-800 dark:text-slate-200">
          {row.onTimeRate}% ({row.total})
        </span>
      </div>
    </div>
  );
};

export const AttendancePunctualityChart: React.FC<AttendancePunctualityChartProps> = ({
  lang,
  summary,
  activeFilter,
  onChangeFilter,
  hasDateFilter,
  dateRangeLabel,
  onResetDateFilter,
  onQuickCheckIn,
  disableQuickCheckIn = false
}) => {
  const isLo = lang === 'lo';

  const donutData = React.useMemo(
    () => [
      {
        key: 'ON_TIME' as const,
        name: isLo ? 'ມາຕົງເວລາ' : 'On-Time',
        value: summary.onTimeCount,
        color: ON_TIME_COLOR
      },
      {
        key: 'LATE' as const,
        name: isLo ? 'ມາຊ້າ' : 'Late',
        value: summary.lateCount,
        color: LATE_COLOR
      }
    ],
    [isLo, summary.onTimeCount, summary.lateCount]
  );

  const filterOptions: ReadonlyArray<{ id: PunctualityFilter; label: string; count: number }> = [
    { id: 'ALL', label: isLo ? 'ທັງໝົດ' : 'All', count: summary.totalCheckIns },
    { id: 'ON_TIME', label: isLo ? 'ຕົງເວລາ' : 'On-Time', count: summary.onTimeCount },
    { id: 'LATE', label: isLo ? 'ມາຊ້າ' : 'Late', count: summary.lateCount }
  ];

  const showOnTimeSeries = activeFilter === 'ALL' || activeFilter === 'ON_TIME';
  const showLateSeries = activeFilter === 'ALL' || activeFilter === 'LATE';

  return (
    <section
      aria-label={isLo ? 'ສະຫຼຸບກຣາຟການເຂົ້າວຽກຕົງເວລາ ແລະ ມາຊ້າ' : 'On-time versus late check-ins summary chart'}
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
    >
      {/* Header Row */}
      <div className="px-4 py-3.5 border-b border-slate-100 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-[#0755AD] dark:text-sky-400 shrink-0" />
            <h4 className="text-sm font-bold text-[#0B2447] dark:text-slate-100 truncate">
              {isLo ? 'ສະຫຼຸບການເຂົ້າວຽກ: ຕົງເວລາ ທຽບກັບ ມາຊ້າ' : 'Check-In Punctuality: On-Time vs. Late'}
            </h4>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="font-mono-tabular">
              {isLo
                ? `ເກນເຂົ້າວຽກ ${summary.cutoff.startTime} + ຜ່ອນຜັນ ${summary.cutoff.graceMinutes} ນາທີ (ກຳນົດ ${summary.cutoff.cutoffLabel})`
                : `Cutoff ${summary.cutoff.cutoffLabel} (${summary.cutoff.startTime} + ${summary.cutoff.graceMinutes}m grace)`}
            </span>
            {dateRangeLabel && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular">{dateRangeLabel}</span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span>
              {summary.granularity === 'MONTH'
                ? isLo
                  ? 'ສະແດງລາຍເດືອນ'
                  : 'Monthly buckets'
                : isLo
                ? 'ສະແດງລາຍວັນ'
                : 'Daily breakdown'}
            </span>
          </p>
        </div>

        {/* Interactive Punctuality Filter Control */}
        <div
          role="group"
          aria-label={isLo ? 'ກອງຕາມການມາຕົງເວລາ' : 'Filter check-ins by punctuality'}
          className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-lg self-start lg:self-auto shrink-0"
        >
          {filterOptions.map((opt) => {
            const active = activeFilter === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={active}
                onClick={() => onChangeFilter(opt.id)}
                className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                  active
                    ? 'bg-white dark:bg-slate-900 text-[#0B2447] dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {opt.id === 'ON_TIME' && (
                  <span className="w-2 h-2 rounded-xs shrink-0" style={{ backgroundColor: ON_TIME_COLOR }} />
                )}
                {opt.id === 'LATE' && (
                  <span className="w-2 h-2 rounded-xs shrink-0" style={{ backgroundColor: LATE_COLOR }} />
                )}
                <span>{opt.label}</span>
                <span className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400">
                  {opt.count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Body: Populated vs. Empty */}
      {summary.totalCheckIns === 0 ? (
        <div className="px-6 py-10 text-center space-y-3">
          <div className="mx-auto w-10 h-10 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-500 dark:text-slate-400">
            <Clock className="w-5 h-5" />
          </div>
          <div className="space-y-1 max-w-md mx-auto">
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
              {isLo ? 'ຍັງບໍ່ມີຂໍ້ມູນການເຂົ້າວຽກ (Check In) ໃນຊ່ວງເວລານີ້' : 'No check-in records in the selected range'}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {hasDateFilter
                ? isLo
                  ? 'ລອງປ່ຽນຊ່ວງວັນທີ ຫຼື ລ້າງຕົວກອງເພື່ອເບິ່ງສະຖິຕິການເຂົ້າວຽກຕົງເວລາ ແລະ ມາຊ້າ'
                  : 'Expand the date range or reset the filter to view on-time versus late check-in trends.'
                : isLo
                ? 'ເມື່ອພະນັກງານລົງເວລາເຂົ້າວຽກ ກຣາຟສະຫຼຸບຕົງເວລາທຽບກັບມາຊ້າຈະສະແດງໂດຍອັດຕະໂນມັດ'
                : 'On-time and late check-in trends will appear here once employees clock in.'}
            </p>
          </div>
          <div className="flex items-center justify-center gap-2 pt-1">
            {hasDateFilter && onResetDateFilter && (
              <button
                type="button"
                onClick={onResetDateFilter}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {isLo ? 'ລ້າງຕົວກອງວັນທີ' : 'Reset Date Filter'}
              </button>
            )}
            {!hasDateFilter && onQuickCheckIn && !disableQuickCheckIn && (
              <button
                type="button"
                onClick={onQuickCheckIn}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-[#0755AD] text-white hover:bg-[#06458C] transition-colors cursor-pointer"
              >
                <Clock className="w-3.5 h-3.5" />
                {isLo ? 'ບັນທຶກເຂົ້າວຽກ Check In' : 'Record First Check-In'}
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-[1fr_296px]">
          {/* Left: Stacked Daily / Monthly Bar Chart */}
          <div className="p-4 flex flex-col justify-between min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3 text-xs">
              <span className="font-medium text-slate-600 dark:text-slate-300">
                {isLo ? 'ແນວໂນ້ມການເຂົ້າວຽກຕາມວັນທີ' : 'Check-In Trend by Date'}
              </span>
              <div className="flex items-center gap-4 text-slate-600 dark:text-slate-300">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs shrink-0" style={{ backgroundColor: ON_TIME_COLOR }} />
                  <span>{isLo ? 'ມາຕົງເວລາ' : 'On-Time'}</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs shrink-0" style={{ backgroundColor: LATE_COLOR }} />
                  <span>{isLo ? 'ມາຊ້າ' : 'Late'}</span>
                </span>
              </div>
            </div>

            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={summary.series}
                  margin={{ top: 6, right: 8, left: -12, bottom: 2 }}
                  barCategoryGap="24%"
                >
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" strokeOpacity={0.65} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    tickLine={false}
                    axisLine={{ stroke: '#CBD5E1' }}
                    minTickGap={16}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(148, 163, 184, 0.12)' }}
                    content={<PunctualityTooltip isLo={isLo} />}
                  />
                  {showOnTimeSeries && (
                    <Bar
                      dataKey="onTime"
                      name={isLo ? 'ມາຕົງເວລາ' : 'On-Time'}
                      stackId="punctuality"
                      fill={ON_TIME_COLOR}
                      radius={showLateSeries ? [0, 0, 0, 0] : [4, 4, 0, 0]}
                      maxBarSize={36}
                    />
                  )}
                  {showLateSeries && (
                    <Bar
                      dataKey="late"
                      name={isLo ? 'ມາຊ້າ' : 'Late'}
                      stackId="punctuality"
                      fill={LATE_COLOR}
                      radius={[4, 4, 0, 0]}
                      maxBarSize={36}
                    />
                  )}
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Right: Donut Split + Tabular Punctuality Metrics */}
          <div className="p-4 border-t xl:border-t-0 xl:border-l border-slate-100 dark:border-slate-800 flex flex-col justify-between gap-3">
            <div className="relative h-36 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={donutData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={44}
                    outerRadius={62}
                    paddingAngle={summary.onTimeCount > 0 && summary.lateCount > 0 ? 3 : 0}
                    stroke="none"
                  >
                    {donutData.map((entry) => (
                      <Cell
                        key={entry.key}
                        fill={entry.color}
                        fillOpacity={activeFilter === 'ALL' || activeFilter === entry.key ? 1 : 0.25}
                        className="cursor-pointer transition-opacity"
                        onClick={() =>
                          onChangeFilter(activeFilter === entry.key ? 'ALL' : entry.key)
                        }
                      />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(val, name) => [
                      `${Number(val ?? 0)} (${
                        summary.totalCheckIns > 0
                          ? Math.round((Number(val ?? 0) / summary.totalCheckIns) * 1000) / 10
                          : 0
                      }%)`,
                      String(name)
                    ]}
                  />
                </PieChart>
              </ResponsiveContainer>

              {/* Center Percentage Readout */}
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <span className="font-mono-tabular text-xl font-bold text-[#0B2447] dark:text-slate-100 leading-none">
                  {summary.onTimeRate}%
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  {isLo ? 'ຕົງເວລາ' : 'On-Time'}
                </span>
              </div>
            </div>

            {/* Clean Tabular Breakdown */}
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              <div className="py-2 flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-slate-700 dark:text-slate-300 font-medium">
                  <span className="w-2.5 h-2.5 rounded-xs shrink-0" style={{ backgroundColor: ON_TIME_COLOR }} />
                  {isLo ? 'ມາຕົງເວລາ' : 'On-Time Check-Ins'}
                </span>
                <span className="font-mono-tabular font-semibold text-emerald-700 dark:text-emerald-400">
                  {summary.onTimeCount}{' '}
                  <span className="text-slate-400 dark:text-slate-500 font-normal">({summary.onTimeRate}%)</span>
                </span>
              </div>

              <div className="py-2 flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-slate-700 dark:text-slate-300 font-medium">
                  <span className="w-2.5 h-2.5 rounded-xs shrink-0" style={{ backgroundColor: LATE_COLOR }} />
                  {isLo ? 'ມາຊ້າ' : 'Late Check-Ins'}
                </span>
                <span className="font-mono-tabular font-semibold text-amber-700 dark:text-amber-400">
                  {summary.lateCount}{' '}
                  <span className="text-slate-400 dark:text-slate-500 font-normal">({summary.lateRate}%)</span>
                </span>
              </div>

              <div className="pt-2 flex items-center justify-between gap-2 text-slate-500 dark:text-slate-400">
                <span>
                  {summary.avgLateMinutes > 0
                    ? isLo
                      ? 'ຊ້າສະເລ່ຍ'
                      : 'Avg. Late Delay'
                    : isLo
                    ? 'ຈຳນວນເຂົ້າວຽກທັງໝົດ'
                    : 'Total Check-Ins'}
                </span>
                <span className="font-mono-tabular font-semibold text-slate-800 dark:text-slate-200">
                  {summary.avgLateMinutes > 0
                    ? isLo
                      ? `${summary.avgLateMinutes} ນາທີ`
                      : `${summary.avgLateMinutes} min`
                    : summary.totalCheckIns}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
