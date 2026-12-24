import React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import { Building2, CheckCircle2, Clock, ShieldCheck, TrendingUp } from 'lucide-react';
import { Button } from '../ui';
import type {
  AttendanceWorkingHoursSummary,
  WorkingHoursTrendWindow
} from '../../utils/attendanceWorkingHours';

interface AttendanceNormalHoursChartProps {
  lang: 'lo' | 'en';
  summary: AttendanceWorkingHoursSummary;
  trendWindow: WorkingHoursTrendWindow;
  onChangeTrendWindow: (next: WorkingHoursTrendWindow) => void;
  hasDateFilter: boolean;
  dateRangeLabel?: string;
  onResetDateFilter?: () => void;
}

interface TooltipPayloadItem {
  payload?: {
    labelLo: string;
    labelEn: string;
    totalNormalHours: number;
    compliantSessions: number;
    partialSessions: number;
    pairedSessions: number;
    uniqueEmployees: number;
  };
}

const MonthlyNormalHoursTooltip: React.FC<{
  active?: boolean;
  payload?: TooltipPayloadItem[];
  isLo: boolean;
}> = ({ active, payload, isLo }) => {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload;
  if (!row) return null;
  const hUnit = isLo ? 'ຊມ.' : 'h';

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm p-3 shadow-lg text-xs min-w-[205px]">
      <div className="flex items-center justify-between gap-3 pb-1.5 mb-1.5 border-b border-slate-100 dark:border-slate-800">
        <span className="font-bold text-[#0B2447] dark:text-slate-100">
          {isLo ? row.labelLo : row.labelEn}
        </span>
        <span className="font-mono-tabular font-bold text-[#0755AD] dark:text-sky-300">
          {row.totalNormalHours} {hUnit}
        </span>
      </div>
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-2">
          <span className="text-slate-600 dark:text-slate-300">
            {isLo ? 'ຄົບກະປົກກະຕິ' : 'Full Standard Sessions'}
          </span>
          <span className="font-mono-tabular font-semibold text-emerald-700 dark:text-emerald-300">
            {row.compliantSessions}
          </span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-slate-600 dark:text-slate-300">
            {isLo ? 'ບໍ່ຄົບກະ (Partial)' : 'Partial-Day Sessions'}
          </span>
          <span className="font-mono-tabular font-semibold text-amber-700 dark:text-amber-300">
            {row.partialSessions}
          </span>
        </div>
      </div>
      <div className="mt-2 pt-1.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
        <span>{isLo ? 'ຈຳນວນຄັ້ງ / ພະນັກງານ' : 'Sessions / Staff'}</span>
        <span className="font-mono-tabular font-semibold">
          {row.pairedSessions} · {row.uniqueEmployees}
        </span>
      </div>
    </div>
  );
};

export const AttendanceNormalHoursChart: React.FC<AttendanceNormalHoursChartProps> = ({
  lang,
  summary,
  trendWindow,
  onChangeTrendWindow,
  hasDateFilter,
  dateRangeLabel,
  onResetDateFilter
}) => {
  const isLo = lang === 'lo';
  const hUnit = isLo ? 'ຊມ.' : 'h';
  const windowOptions: ReadonlyArray<{ id: WorkingHoursTrendWindow; label: string }> = [
    { id: '3M', label: isLo ? '3 ເດືອນ' : '3M' },
    { id: '6M', label: isLo ? '6 ເດືອນ' : '6M' },
    { id: '12M', label: isLo ? '12 ເດືອນ' : '12M' }
  ];
  const hasData = summary.pairedSessions > 0;

  return (
    <section
      aria-label={
        isLo
          ? 'ສະຫຼຸບຊົ່ວໂມງເຮັດວຽກປົກກະຕິ ແລະ ແນວໂນ້ມລາຍເດືອນ (ນະໂຍບາຍບໍ່ມີ OT)'
          : 'Normal working hours compliance and monthly trend visualization (LHSE No-Overtime Policy)'
      }
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 shadow-xs space-y-5"
    >
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#0755AD]/10 dark:bg-sky-500/15 text-[#0755AD] dark:text-sky-300 flex items-center justify-center shrink-0">
            <Clock className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-bold text-[#0B2447] dark:text-slate-100">
                {isLo
                  ? 'ສະຫຼຸບຊົ່ວໂມງເຮັດວຽກປົກກະຕິ ແລະ ແນວໂນ້ມລາຍເດືອນ'
                  : 'Normal Working Hours & Monthly Compliance Trend'}
              </h3>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800">
                <ShieldCheck className="w-3 h-3" />
                {isLo ? 'ນະໂຍບາຍ LHSE: ບໍ່ມີ OT' : 'LHSE No-Overtime Policy'}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isLo
                ? `ຄຳນວນສະເພາະຊົ່ວໂມງເຮັດວຽກປົກກະຕິຕາມກະມາດຕະຖານ (${summary.standardDailyHours} ຊມ./ວັນ) — ບໍ່ຄິດໄລ່ຄ່າລ່ວງເວລາ`
                : `Tracks standard scheduled working time only (${summary.standardDailyHours}h/day cap) — zero overtime calculation or pay`}
              {hasDateFilter && dateRangeLabel ? ` · ${dateRangeLabel}` : ''}
            </p>
          </div>
        </div>

        <div
          className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 self-start lg:self-auto"
          role="group"
          aria-label={isLo ? 'ຊ່ວງເວລາແນວໂນ້ມ' : 'Trend window'}
        >
          {windowOptions.map((opt) => {
            const active = trendWindow === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChangeTrendWindow(opt.id)}
                aria-pressed={active}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#0755AD] text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-[#0B2447] dark:hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-blue-200/80 dark:border-blue-900/50 bg-blue-50/70 dark:bg-blue-950/30 p-3.5">
          <div className="flex items-center justify-between text-xs font-medium text-blue-700 dark:text-blue-300">
            <span>{isLo ? 'ຊົ່ວໂມງປົກກະຕິລວມ' : 'Total Normal Hours'}</span>
            <Clock className="w-3.5 h-3.5" />
          </div>
          <div className="mt-1 text-xl font-bold font-mono-tabular text-[#0B2447] dark:text-slate-100">
            {summary.totalNormalHours} {hUnit}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-tabular">
            {isLo
              ? `${summary.pairedSessions} ຄັ້ງ · ${summary.uniqueEmployees} ຄົນ`
              : `${summary.pairedSessions} sessions · ${summary.uniqueEmployees} staff`}
          </div>
        </div>

        <div className="rounded-xl border border-emerald-200/80 dark:border-emerald-900/50 bg-emerald-50/70 dark:bg-emerald-950/30 p-3.5">
          <div className="flex items-center justify-between text-xs font-medium text-emerald-700 dark:text-emerald-300">
            <span>{isLo ? 'ອັດຕາຄົບກະມາດຕະຖານ' : 'Standard Shift Compliance'}</span>
            <CheckCircle2 className="w-3.5 h-3.5" />
          </div>
          <div className="mt-1 text-xl font-bold font-mono-tabular text-emerald-800 dark:text-emerald-200">
            {summary.complianceRatePercent}%
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-tabular">
            {isLo
              ? `ຄົບກະ ${summary.compliantSessions} · ບໍ່ຄົບ ${summary.partialSessions}`
              : `${summary.compliantSessions} full · ${summary.partialSessions} partial`}
          </div>
        </div>

        <div className="rounded-xl border border-indigo-200/80 dark:border-indigo-900/50 bg-indigo-50/70 dark:bg-indigo-950/30 p-3.5">
          <div className="flex items-center justify-between text-xs font-medium text-indigo-700 dark:text-indigo-300">
            <span>{isLo ? 'ສະເລ່ຍຕໍ່ມື້ເຮັດວຽກ' : 'Avg Normal Hrs / Day'}</span>
            <TrendingUp className="w-3.5 h-3.5" />
          </div>
          <div className="mt-1 text-xl font-bold font-mono-tabular text-[#0B2447] dark:text-slate-100">
            {summary.avgNormalHoursPerSession} {hUnit}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-tabular">
            {isLo
              ? `ເພດານມາດຕະຖານ ${summary.standardDailyHours} ຊມ./ວັນ`
              : `Standard cap ${summary.standardDailyHours}h/day`}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/40 p-3.5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-600 dark:text-slate-300">
            <span>{isLo ? 'ເດືອນທີ່ມີຊົ່ວໂມງສູງສຸດ' : 'Highest Normal Hrs Month'}</span>
            <Building2 className="w-3.5 h-3.5" />
          </div>
          <div className="mt-1 text-xl font-bold font-mono-tabular text-[#0B2447] dark:text-slate-100">
            {summary.peakMonth ? `${summary.peakMonth.normalHours} ${hUnit}` : '—'}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            {summary.peakMonth
              ? isLo
                ? summary.peakMonth.labelLo
                : summary.peakMonth.labelEn
              : isLo
              ? 'ຍັງບໍ່ມີຂໍ້ມູນ'
              : 'No paired records'}
          </div>
        </div>
      </div>

      {!hasData ? (
        <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/30 p-6 text-center space-y-2">
          <p className="text-sm font-semibold text-[#0B2447] dark:text-slate-200">
            {isLo
              ? 'ຍັງບໍ່ມີຄູ່ຂໍ້ມູນ Check-In ແລະ Check-Out ໃນຊ່ວງເວລາທີ່ເລືອກ'
              : 'No paired Check-In and Check-Out sessions recorded in the selected period'}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xl mx-auto">
            {isLo
              ? `ລະບົບຈະສະແດງສະຫຼຸບຊົ່ວໂມງເຮັດວຽກປົກກະຕິ (ສູງສຸດ ${summary.standardDailyHours} ຊມ./ວັນ) ໂດຍອັດຕະໂນມັດເມື່ອມີການລົງເວລາເຂົ້າ ແລະ ອອກວຽກຄົບຄູ່.`
              : `Normal working hours (capped at ${summary.standardDailyHours}h/day under LHSE No-Overtime Policy) appear automatically once paired Check-In and Check-Out events exist.`}
          </p>
          {hasDateFilter && onResetDateFilter && (
            <div className="pt-1">
              <Button size="sm" variant="outline" onClick={onResetDateFilter}>
                {isLo ? 'ລ້າງຕົວກອງວັນທີ' : 'Reset Date Filter'}
              </Button>
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
          {/* Monthly Trend Bar Chart */}
          <div className="xl:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold text-[#0B2447] dark:text-slate-100">
                {isLo ? 'ແນວໂນ້ມຊົ່ວໂມງເຮັດວຽກປົກກະຕິລາຍເດືອນ' : 'Monthly Normal Working Hours Trend'}
              </h4>
              <span className="text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400">
                {isLo ? 'ຫົວໜ່ວຍ: ຊົ່ວໂມງປົກກະຕິ' : 'Unit: Standard Hours'}
              </span>
            </div>
            <div className="h-[250px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={summary.monthlyTrend} margin={{ top: 8, right: 12, left: -10, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" opacity={0.5} />
                  <XAxis
                    dataKey={isLo ? 'labelLo' : 'labelEn'}
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip content={<MonthlyNormalHoursTooltip isLo={isLo} />} />
                  <Bar
                    dataKey="totalNormalHours"
                    name={isLo ? 'ຊົ່ວໂມງປົກກະຕິ' : 'Normal Working Hours'}
                    fill="#0755AD"
                    radius={[6, 6, 0, 0]}
                    maxBarSize={40}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Department Breakdown */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <h4 className="text-sm font-bold text-[#0B2447] dark:text-slate-100">
              {isLo ? 'ຊົ່ວໂມງປົກກະຕິແຍກຕາມພະແນກ' : 'Normal Hours by Department'}
            </h4>
            <div className="space-y-2.5 max-h-[250px] overflow-y-auto pr-1">
              {summary.departmentBreakdown.map((dept) => (
                <div
                  key={dept.departmentId}
                  className="rounded-lg border border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-2.5 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-[#0B2447] dark:text-slate-100 truncate">
                      {isLo ? dept.departmentNameLo : dept.departmentNameEn}
                    </span>
                    <span className="font-mono-tabular font-bold text-[#0755AD] dark:text-sky-300 shrink-0">
                      {dept.normalHours} {hUnit}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 font-mono-tabular">
                    <span>
                      {isLo
                        ? `${dept.pairedSessions} ຄັ້ງ · ${dept.uniqueEmployees} ຄົນ`
                        : `${dept.pairedSessions} sessions · ${dept.uniqueEmployees} staff`}
                    </span>
                    <span className="text-emerald-700 dark:text-emerald-300 font-semibold">
                      {dept.complianceRatePercent}% {isLo ? 'ຄົບກະ' : 'compliant'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
