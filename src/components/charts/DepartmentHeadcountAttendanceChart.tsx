import React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import { BarChart3, ChevronDown, ChevronUp, Download } from 'lucide-react';
import { exportRowsToCsv } from '../../services/firestoreService';
import {
  ATTENDANCE_TARGET_PCT,
  buildDepartmentalBreakdown,
  type AttendanceHealthTier,
  type AttendanceWindowKey,
  type DivisionBreakdownRow,
  type DivisionSortKey
} from '../../utils/departmentalBreakdown';
import type {
  AttendanceEventRecord,
  EmployeeRecord,
  LanguageCode,
  OrganizationalUnit
} from '../../types/enterprise';

interface BreakdownTooltipEntry {
  payload?: DivisionBreakdownRow;
}

function getTierMeta(tier: AttendanceHealthTier, lang: LanguageCode): { label: string; textClass: string } {
  const isLo = lang === 'lo';
  switch (tier) {
    case 'EXCELLENT':
      return {
        label: isLo ? 'ດີເລີດ (≥95%)' : 'Excellent (≥95%)',
        textClass: 'text-[#15966B] dark:text-emerald-400'
      };
    case 'ON_TARGET':
      return {
        label: isLo ? 'ຕາມເປົ້າໝາຍ (≥90%)' : 'On Target (≥90%)',
        textClass: 'text-[#0755AD] dark:text-sky-400'
      };
    case 'WATCH':
      return {
        label: isLo ? 'ຕ້ອງຕິດຕາມ (75–89%)' : 'Watch (75–89%)',
        textClass: 'text-amber-700 dark:text-amber-400'
      };
    case 'CRITICAL':
      return {
        label: isLo ? 'ຕ່ຳກວ່າເກນ (<75%)' : 'Below Target (<75%)',
        textClass: 'text-[#C52828] dark:text-rose-400'
      };
    default:
      return {
        label: isLo ? 'ຍັງບໍ່ມີຂໍ້ມູນເຂົ້າວຽກ' : 'No Logs in Period',
        textClass: 'text-slate-500 dark:text-slate-400'
      };
  }
}

const BreakdownTooltip: React.FC<{
  active?: boolean;
  payload?: BreakdownTooltipEntry[];
  lang: LanguageCode;
  observedWorkdays: number;
}> = ({ active, payload, lang, observedWorkdays }) => {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload;
  if (!row) return null;

  const isLo = lang === 'lo';
  const tier = getTierMeta(row.healthTier, lang);

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg shadow-lg p-3.5 text-xs min-w-[260px] space-y-2.5">
      <div className="border-b border-slate-100 dark:border-slate-800 pb-2 space-y-0.5">
        <div className="font-bold text-[#0B2447] dark:text-slate-100 flex items-center justify-between gap-3">
          <span className="font-mono-tabular">{row.departmentCode}</span>
          <span className={`text-[11px] font-semibold ${tier.textClass}`}>{tier.label}</span>
        </div>
        <div className="text-slate-600 dark:text-slate-300 truncate max-w-[260px]">
          {row.departmentName}
        </div>
      </div>

      <div className="space-y-1.5 font-mono-tabular">
        <div className="flex justify-between gap-4">
          <span className="text-slate-600 dark:text-slate-300 font-sans">
            {isLo ? 'ພະນັກງານປະຈຳການ' : 'Active Headcount'}
          </span>
          <span className="font-bold text-[#0755AD] dark:text-sky-400">
            {row.activeHeadcount} / {row.totalHeadcount} {isLo ? 'ຄົນ' : 'staff'}
          </span>
        </div>

        <div className="flex justify-between gap-4">
          <span className="text-slate-600 dark:text-slate-300 font-sans">
            {isLo ? 'ອັດຕາການເຂົ້າວຽກ' : 'Attendance Rate'}
          </span>
          <span className="font-bold text-[#15966B] dark:text-emerald-400">
            {row.hasAttendanceData ? `${row.attendanceRatePct.toFixed(1)}%` : '—'}
          </span>
        </div>

        <div className="flex justify-between gap-4">
          <span className="text-slate-600 dark:text-slate-300 font-sans">
            {isLo ? 'ວັນປະຕິບັດງານທີ່ມາວຽກ' : 'Present Staff-Days'}
          </span>
          <span className="text-slate-900 dark:text-slate-100">
            {row.presentEmployeeDays} / {row.expectedEmployeeDays}
            {observedWorkdays > 0 ? ` (${observedWorkdays}${isLo ? ' ມື້' : 'd'})` : ''}
          </span>
        </div>

        <div className="flex justify-between gap-4">
          <span className="text-slate-600 dark:text-slate-300 font-sans">
            {isLo ? 'ລົງເວລາມື້ນີ້' : "Today's Check-Ins"}
          </span>
          <span className="text-slate-900 dark:text-slate-100">
            {row.todayPresentCount} {isLo ? 'ຄົນ' : 'staff'}
          </span>
        </div>

        {row.presentEmployeeDays > 0 && (
          <div className="flex justify-between gap-4 pt-1 border-t border-slate-100 dark:border-slate-800">
            <span className="text-slate-600 dark:text-slate-300 font-sans">
              {isLo ? 'ອັດຕາຕົງເວລາ (ມາຊ້າ)' : 'On-Time Rate (Late)'}
            </span>
            <span className="text-slate-900 dark:text-slate-100">
              {row.onTimeRatePct.toFixed(1)}% ({row.lateEventDays})
            </span>
          </div>
        )}
      </div>
    </div>
  );
};

export const DepartmentHeadcountAttendanceChart: React.FC<{
  lang: LanguageCode;
  units: OrganizationalUnit[];
  employees: EmployeeRecord[];
  attendanceEvents: AttendanceEventRecord[];
  selectedDepartment: string;
}> = ({ lang, units, employees, attendanceEvents, selectedDepartment }) => {
  const isLo = lang === 'lo';
  const [windowKey, setWindowKey] = React.useState<AttendanceWindowKey>('30D');
  const [sortBy, setSortBy] = React.useState<DivisionSortKey>('HEADCOUNT');
  const [showTable, setShowTable] = React.useState(false);

  const breakdown = React.useMemo(
    () =>
      buildDepartmentalBreakdown({
        units,
        employees,
        attendanceEvents,
        selectedDepartment,
        windowKey,
        sortBy,
        lang
      }),
    [units, employees, attendanceEvents, selectedDepartment, windowKey, sortBy, lang]
  );

  const windowOptions: Array<{ key: AttendanceWindowKey; label: string }> = [
    { key: 'TODAY', label: isLo ? 'ມື້ນີ້' : 'Today' },
    { key: '7D', label: isLo ? '7 ມື້' : '7D' },
    { key: '30D', label: isLo ? '30 ມື້' : '30D' },
    { key: 'ALL', label: isLo ? 'ທັງໝົດ' : 'All' }
  ];

  const sortOptions: Array<{ key: DivisionSortKey; label: string }> = [
    { key: 'HEADCOUNT', label: isLo ? 'ຈຳນວນຄົນ' : 'Headcount' },
    { key: 'ATTENDANCE', label: isLo ? 'ອັດຕາເຂົ້າວຽກ' : 'Attendance %' },
    { key: 'CODE', label: isLo ? 'ລະຫັດ' : 'Code' }
  ];

  const handleExportCsv = () => {
    exportRowsToCsv(
      `lhse-departmental-headcount-attendance-${windowKey.toLowerCase()}.csv`,
      [
        'DivisionCode',
        'DivisionName',
        'ActiveHeadcount',
        'TotalHeadcount',
        'AttendanceRatePct',
        'PresentStaffDays',
        'ExpectedStaffDays',
        'TodayPresentCount',
        'LateDays',
        'OnTimeRatePct',
        'Window'
      ],
      breakdown.rows.map((r) => [
        r.departmentCode,
        r.departmentName,
        r.activeHeadcount,
        r.totalHeadcount,
        r.hasAttendanceData ? `${r.attendanceRatePct.toFixed(1)}%` : 'N/A',
        r.presentEmployeeDays,
        r.expectedEmployeeDays,
        r.todayPresentCount,
        r.lateEventDays,
        r.presentEmployeeDays > 0 ? `${r.onTimeRatePct.toFixed(1)}%` : 'N/A',
        windowKey
      ])
    );
  };

  const rotateXLabels = breakdown.rows.length > 7;

  return (
    <section
      aria-label={isLo ? 'ກຣາຟປຽບທຽບພະນັກງານ ແລະ ອັດຕາການເຂົ້າວຽກຕາມພະແນກ' : 'Departmental Headcount and Attendance Breakdown'}
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden"
    >
      {/* Header Row */}
      <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-[#0755AD]/10 dark:bg-sky-500/15 text-[#0755AD] dark:text-sky-400 flex items-center justify-center shrink-0 mt-0.5">
            <BarChart3 className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-[#0B2447] dark:text-slate-100 leading-snug">
              {isLo
                ? 'ປຽບທຽບຈຳນວນພະນັກງານ ແລະ ອັດຕາການເຂົ້າວຽກຕາມໜ່ວຍງານ LHSE'
                : 'Departmental Breakdown: Staff Headcounts vs. Attendance Rates'}
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              {isLo
                ? `${breakdown.summary.divisionCount} ໜ່ວຍງານໃນຂອບເຂດ · ເກນເປົ້າໝາຍ ${ATTENDANCE_TARGET_PCT}% · ອັບເດດຈາກຂໍ້ມູນຈິງ (${breakdown.observedWorkdays} ວັນປະຕິບັດງານ)`
                : `${breakdown.summary.divisionCount} LHSE divisions in scope · ${ATTENDANCE_TARGET_PCT}% target benchmark · Live Firestore data (${breakdown.observedWorkdays} observed workdays)`}
            </p>
          </div>
        </div>

        {/* Interactive Controls */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Time Window Segmented Switch */}
          <div
            role="group"
            aria-label={isLo ? 'ຊ່ວງເວລາຄຳນວນການເຂົ້າວຽກ' : 'Attendance timeframe'}
            className="inline-flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 rounded-md border border-slate-200/80 dark:border-slate-700"
          >
            {windowOptions.map((opt) => {
              const active = windowKey === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setWindowKey(opt.key)}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-white dark:bg-slate-900 text-[#0755AD] dark:text-sky-300 font-semibold shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {/* Sort Segmented Switch */}
          <div
            role="group"
            aria-label={isLo ? 'ຈັດລຽງຕາມ' : 'Sort divisions by'}
            className="inline-flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 rounded-md border border-slate-200/80 dark:border-slate-700"
          >
            {sortOptions.map((opt) => {
              const active = sortBy === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setSortBy(opt.key)}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-white dark:bg-slate-900 text-[#0B2447] dark:text-white font-semibold shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={breakdown.rows.length === 0}
            className="h-8 px-2.5 inline-flex items-center gap-1.5 text-xs font-semibold rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-[#0755AD] dark:text-sky-400" />
            <span>CSV</span>
          </button>
        </div>
      </div>

      {/* Inline Summary Metrics Strip (hairline dividers, no nested cards) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200/80 dark:divide-slate-800 bg-slate-50/60 dark:bg-slate-800/30 border-b border-slate-200 dark:border-slate-800">
        <div className="px-5 py-3">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {isLo ? 'ພະນັກງານປະຈຳການລວມ' : 'Total Active Staff'}
          </div>
          <div className="mt-0.5 flex items-baseline gap-2 font-mono-tabular">
            <span className="text-lg font-bold text-[#0755AD] dark:text-sky-400">
              {breakdown.summary.totalActiveHeadcount}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              / {breakdown.summary.totalHeadcount} {isLo ? 'ທັງໝົດ' : 'total'}
            </span>
          </div>
        </div>

        <div className="px-5 py-3">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {isLo ? 'ອັດຕາເຂົ້າວຽກສະເລ່ຍອົງກອນ' : 'Org Avg Attendance Rate'}
          </div>
          <div className="mt-0.5 flex items-baseline gap-2 font-mono-tabular">
            <span className="text-lg font-bold text-[#15966B] dark:text-emerald-400">
              {breakdown.observedWorkdays > 0 ? `${breakdown.summary.orgAttendanceRatePct.toFixed(1)}%` : '—'}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {isLo ? `ເປົ້າໝາຍ ≥${ATTENDANCE_TARGET_PCT}%` : `Target ≥${ATTENDANCE_TARGET_PCT}%`}
            </span>
          </div>
        </div>

        <div className="px-5 py-3">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {isLo ? 'ໜ່ວຍງານຜ່ານເກນເປົ້າໝາຍ' : 'Divisions Meeting Target'}
          </div>
          <div className="mt-0.5 flex items-baseline gap-2 font-mono-tabular">
            <span className="text-lg font-bold text-slate-900 dark:text-slate-100">
              {breakdown.summary.divisionsMeetingTarget}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              / {breakdown.summary.divisionCount} {isLo ? 'ໜ່ວຍງານ' : 'divisions'}
            </span>
          </div>
        </div>

        <div className="px-5 py-3">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {isLo ? 'ໜ່ວຍງານເຂົ້າວຽກສູງສຸດ' : 'Highest Attendance Division'}
          </div>
          <div className="mt-0.5 flex items-baseline gap-2 font-mono-tabular">
            <span className="text-lg font-bold text-slate-900 dark:text-slate-100">
              {breakdown.summary.topDivisionCode || '—'}
            </span>
            {breakdown.summary.topDivisionRatePct !== null && (
              <span className="text-xs font-semibold text-[#15966B] dark:text-emerald-400">
                {breakdown.summary.topDivisionRatePct.toFixed(1)}%
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Main Dual-Axis Comparative Bar Chart */}
      <div className="p-5">
        {breakdown.rows.length === 0 ? (
          <div className="h-72 flex items-center justify-center text-xs text-slate-500 dark:text-slate-400">
            {isLo ? 'ບໍ່ມີຂໍ້ມູນໜ່ວຍງານໃນຂອບເຂດທີ່ເລືອກ' : 'No divisions available in the selected scope'}
          </div>
        ) : (
          <div className="h-80 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={breakdown.rows}
                margin={{ top: 12, right: 16, left: 4, bottom: rotateXLabels ? 28 : 8 }}
                barGap={4}
                barCategoryGap="22%"
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis
                  dataKey="departmentCode"
                  interval={0}
                  angle={rotateXLabels ? -30 : 0}
                  textAnchor={rotateXLabels ? 'end' : 'middle'}
                  height={rotateXLabels ? 52 : 28}
                  tick={{ fontSize: 11, fill: '#475569', fontWeight: 600 }}
                />
                <YAxis
                  yAxisId="headcount"
                  orientation="left"
                  allowDecimals={false}
                  tick={{ fontSize: 11, fill: '#0755AD' }}
                  width={42}
                />
                <YAxis
                  yAxisId="attendance"
                  orientation="right"
                  domain={[0, 100]}
                  tickFormatter={(v) => `${v}%`}
                  tick={{ fontSize: 11, fill: '#15966B' }}
                  width={46}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(148, 163, 184, 0.12)' }}
                  content={
                    <BreakdownTooltip
                      lang={lang}
                      observedWorkdays={breakdown.observedWorkdays}
                    />
                  }
                />
                <Legend
                  verticalAlign="top"
                  align="left"
                  height={30}
                  wrapperStyle={{ fontSize: 12 }}
                />
                <ReferenceLine
                  yAxisId="attendance"
                  y={ATTENDANCE_TARGET_PCT}
                  stroke="#15966B"
                  strokeDasharray="4 4"
                  strokeOpacity={0.55}
                />
                <Bar
                  yAxisId="headcount"
                  dataKey="activeHeadcount"
                  name={isLo ? 'ພະນັກງານປະຈຳການ (ຄົນ)' : 'Active Headcount (Staff)'}
                  fill="#0755AD"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={36}
                />
                <Bar
                  yAxisId="attendance"
                  dataKey="attendanceRatePct"
                  name={isLo ? 'ອັດຕາການເຂົ້າວຽກ (%)' : 'Attendance Rate (%)'}
                  fill="#15966B"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={36}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}

        {/* Footer / Expandable Division Data Table Toggle */}
        {breakdown.rows.length > 0 && (
          <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
            <div className="flex flex-wrap items-center gap-3">
              <span>
                {isLo ? 'ແກນຊ້າຍ: ຈຳນວນພະນັກງານ (ຄົນ)' : 'Left axis: Active headcount (staff)'}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {isLo ? `ແກນຂວາ: ອັດຕາເຂົ້າວຽກ (%) — ເສັ້ນປະ ${ATTENDANCE_TARGET_PCT}%` : `Right axis: Attendance rate (%) — dashed ${ATTENDANCE_TARGET_PCT}% target`}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowTable((prev) => !prev)}
              className="inline-flex items-center gap-1 font-semibold text-[#0755AD] dark:text-sky-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>
                {showTable
                  ? isLo
                    ? 'ເຊື່ອງຕາຕະລາງລາຍລະອຽດ'
                    : 'Hide Division Table'
                  : isLo
                  ? `ເບິ່ງຕາຕະລາງທັງ ${breakdown.rows.length} ໜ່ວຍງານ`
                  : `View All ${breakdown.rows.length} Divisions Table`}
              </span>
              {showTable ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          </div>
        )}

        {showTable && breakdown.rows.length > 0 && (
          <div className="mt-3 overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-md">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
                  <th className="px-3 py-2 font-semibold">{isLo ? 'ລະຫັດ' : 'Code'}</th>
                  <th className="px-3 py-2 font-semibold">{isLo ? 'ໜ່ວຍງານ / ພະແນກ' : 'Division'}</th>
                  <th className="px-3 py-2 font-semibold text-right">{isLo ? 'ປະຈຳການ' : 'Active'}</th>
                  <th className="px-3 py-2 font-semibold text-right">{isLo ? 'ທັງໝົດ' : 'Total'}</th>
                  <th className="px-3 py-2 font-semibold text-right">{isLo ? 'ມື້ນີ້' : 'Today'}</th>
                  <th className="px-3 py-2 font-semibold text-right">{isLo ? 'ອັດຕາເຂົ້າວຽກ' : 'Attendance Rate'}</th>
                  <th className="px-3 py-2 font-semibold text-right">{isLo ? 'ຕົງເວລາ' : 'On-Time'}</th>
                  <th className="px-3 py-2 font-semibold text-right">{isLo ? 'ສະຖານະ' : 'Status'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {breakdown.rows.map((r) => {
                  const tier = getTierMeta(r.healthTier, lang);
                  return (
                    <tr key={r.departmentCode} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-3 py-2 font-mono-tabular font-bold text-[#0755AD] dark:text-sky-400 whitespace-nowrap">
                        {r.departmentCode}
                      </td>
                      <td className="px-3 py-2 text-slate-800 dark:text-slate-200 max-w-[260px] truncate">
                        {r.departmentName}
                      </td>
                      <td className="px-3 py-2 text-right font-mono-tabular font-semibold text-slate-900 dark:text-slate-100">
                        {r.activeHeadcount}
                      </td>
                      <td className="px-3 py-2 text-right font-mono-tabular text-slate-600 dark:text-slate-400">
                        {r.totalHeadcount}
                      </td>
                      <td className="px-3 py-2 text-right font-mono-tabular text-slate-700 dark:text-slate-300">
                        {r.todayPresentCount}
                      </td>
                      <td className="px-3 py-2 text-right font-mono-tabular">
                        <div className="inline-flex items-center justify-end gap-2 min-w-[110px]">
                          <div className="w-14 h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-[#15966B]"
                              style={{ width: `${r.hasAttendanceData ? r.attendanceRatePct : 0}%` }}
                            />
                          </div>
                          <span className="font-semibold text-slate-900 dark:text-slate-100 w-11 text-right">
                            {r.hasAttendanceData ? `${r.attendanceRatePct.toFixed(1)}%` : '—'}
                          </span>
                        </div>
                      </td>
                      <td className="px-3 py-2 text-right font-mono-tabular text-slate-700 dark:text-slate-300">
                        {r.presentEmployeeDays > 0 ? `${r.onTimeRatePct.toFixed(1)}%` : '—'}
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
      </div>
    </section>
  );
};
