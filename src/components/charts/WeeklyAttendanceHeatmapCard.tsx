import React from 'react';
import {
  Building2,
  CalendarRange,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Download
} from 'lucide-react';
import { exportRowsToCsv } from '../../services/firestoreService';
import {
  buildWeeklyAttendanceHeatmap,
  type AbsenteeismBasis,
  type AbsenteeismIntensityTier,
  type HeatmapDayCell,
  type HeatmapWeekWindow
} from '../../utils/attendanceHeatmap';
import type {
  AttendanceEventRecord,
  EmployeeRecord,
  HolidayRecord,
  LanguageCode,
  LeaveRequestRecord,
  OfficeRecord,
  OrganizationalUnit
} from '../../types/enterprise';

function getCellSurfaceClasses(tier: AbsenteeismIntensityTier): {
  bg: string;
  text: string;
  subtext: string;
  border: string;
} {
  switch (tier) {
    case 'PEAK':
      return {
        bg: 'bg-[#C52828] dark:bg-rose-700',
        text: 'text-white',
        subtext: 'text-rose-100',
        border: 'border-[#A61E1E] dark:border-rose-600'
      };
    case 'ELEVATED':
      return {
        bg: 'bg-[#EA580C]/85 dark:bg-orange-600/85',
        text: 'text-white',
        subtext: 'text-orange-100',
        border: 'border-[#C2410C]/80 dark:border-orange-500'
      };
    case 'MODERATE':
      return {
        bg: 'bg-amber-200/85 dark:bg-amber-500/35',
        text: 'text-amber-950 dark:text-amber-100',
        subtext: 'text-amber-800 dark:text-amber-200/90',
        border: 'border-amber-300 dark:border-amber-500/50'
      };
    case 'LOW':
      return {
        bg: 'bg-emerald-100/80 dark:bg-emerald-900/45',
        text: 'text-emerald-950 dark:text-emerald-100',
        subtext: 'text-emerald-800/80 dark:text-emerald-300/90',
        border: 'border-emerald-200 dark:border-emerald-800/70'
      };
    case 'HOLIDAY':
      return {
        bg: 'bg-sky-50 dark:bg-sky-950/40',
        text: 'text-[#0755AD] dark:text-sky-300',
        subtext: 'text-sky-700/80 dark:text-sky-400/80',
        border: 'border-sky-200 dark:border-sky-800/70'
      };
    case 'FUTURE':
      return {
        bg: 'bg-slate-50/70 dark:bg-slate-900/40',
        text: 'text-slate-400 dark:text-slate-600',
        subtext: 'text-slate-400 dark:text-slate-600',
        border: 'border-slate-200/60 dark:border-slate-800/70'
      };
    case 'WEEKEND':
      return {
        bg: 'bg-slate-100/80 dark:bg-slate-800/40',
        text: 'text-slate-500 dark:text-slate-400',
        subtext: 'text-slate-400 dark:text-slate-500',
        border: 'border-slate-200/80 dark:border-slate-800'
      };
    case 'NO_DATA':
    default:
      return {
        bg: 'bg-slate-100/60 dark:bg-slate-800/50',
        text: 'text-slate-500 dark:text-slate-400',
        subtext: 'text-slate-400 dark:text-slate-500',
        border: 'border-slate-200/80 dark:border-slate-700/70'
      };
  }
}

function getTierLabel(tier: AbsenteeismIntensityTier, lang: LanguageCode): { label: string; textClass: string } {
  const isLo = lang === 'lo';
  switch (tier) {
    case 'PEAK':
      return {
        label: isLo ? 'ຂາດວຽກສູງສຸດ (≥22%)' : 'Peak Absenteeism (≥22%)',
        textClass: 'text-[#C52828] dark:text-rose-400'
      };
    case 'ELEVATED':
      return {
        label: isLo ? 'ຂາດວຽກສູງ (12–21.9%)' : 'Elevated (12–21.9%)',
        textClass: 'text-orange-700 dark:text-orange-400'
      };
    case 'MODERATE':
      return {
        label: isLo ? 'ປານກາງ (5–11.9%)' : 'Moderate (5–11.9%)',
        textClass: 'text-amber-700 dark:text-amber-400'
      };
    case 'LOW':
      return {
        label: isLo ? 'ປົກກະຕິ (<5%)' : 'Nominal (<5%)',
        textClass: 'text-[#15966B] dark:text-emerald-400'
      };
    case 'HOLIDAY':
      return {
        label: isLo ? 'ວັນພັກລັດຖະການ' : 'Public Holiday',
        textClass: 'text-[#0755AD] dark:text-sky-400'
      };
    case 'FUTURE':
      return {
        label: isLo ? 'ຍັງບໍ່ຮອດກຳນົດ' : 'Upcoming',
        textClass: 'text-slate-500 dark:text-slate-400'
      };
    case 'WEEKEND':
      return {
        label: isLo ? 'ວັນພັກທ້າຍອາທິດ' : 'Weekend',
        textClass: 'text-slate-500 dark:text-slate-400'
      };
    default:
      return {
        label: isLo ? 'ບໍ່ມີບັນທຶກລົງເວລາ' : 'No Logs Recorded',
        textClass: 'text-slate-500 dark:text-slate-400'
      };
  }
}

function formatReadableDate(dateIso: string, lang: LanguageCode): string {
  const [y, m, d] = dateIso.split('-');
  if (!y || !m || !d) return dateIso;
  if (lang === 'lo') return `${d}/${m}/${y}`;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const mIdx = Math.max(0, Math.min(11, Number(m) - 1));
  return `${months[mIdx]} ${Number(d)}, ${y}`;
}

export const WeeklyAttendanceHeatmapCard: React.FC<{
  lang: LanguageCode;
  units: OrganizationalUnit[];
  offices: OfficeRecord[];
  employees: EmployeeRecord[];
  attendanceEvents: AttendanceEventRecord[];
  leaveRequests: LeaveRequestRecord[];
  holidays: HolidayRecord[];
  selectedDepartment: string;
}> = ({
  lang,
  units,
  offices,
  employees,
  attendanceEvents,
  leaveRequests,
  holidays,
  selectedDepartment
}) => {
  const isLo = lang === 'lo';
  const [weeksCount, setWeeksCount] = React.useState<HeatmapWeekWindow>(8);
  const [weekOffset, setWeekOffset] = React.useState<number>(0);
  const [basis, setBasis] = React.useState<AbsenteeismBasis>('TOTAL_AWAY');
  const [includeWeekends, setIncludeWeekends] = React.useState<boolean>(false);
  const [selectedOfficeId, setSelectedOfficeId] = React.useState<string>('ALL');
  const [selectedDateIso, setSelectedDateIso] = React.useState<string | null>(null);
  const [showOfficeTable, setShowOfficeTable] = React.useState<boolean>(false);

  const heatmap = React.useMemo(
    () =>
      buildWeeklyAttendanceHeatmap({
        units,
        offices,
        employees,
        attendanceEvents,
        leaveRequests,
        holidays,
        selectedDepartment,
        selectedOfficeId,
        weeksCount,
        weekOffset,
        includeWeekends,
        basis,
        lang
      }),
    [
      units,
      offices,
      employees,
      attendanceEvents,
      leaveRequests,
      holidays,
      selectedDepartment,
      selectedOfficeId,
      weeksCount,
      weekOffset,
      includeWeekends,
      basis,
      lang
    ]
  );

  // Flatten cells for quick lookup
  const cellByDate = React.useMemo(() => {
    const map = new Map<string, HeatmapDayCell>();
    heatmap.weeks.forEach((w) => {
      w.days.forEach((d) => map.set(d.dateIso, d));
    });
    return map;
  }, [heatmap.weeks]);

  // Default inspected day: user-selected cell if still in window -> peak absenteeism day -> today -> last non-future cell
  const inspectedCell = React.useMemo<HeatmapDayCell | null>(() => {
    if (selectedDateIso && cellByDate.has(selectedDateIso)) {
      return cellByDate.get(selectedDateIso) || null;
    }
    if (heatmap.summary.peakDayIso && cellByDate.has(heatmap.summary.peakDayIso)) {
      return cellByDate.get(heatmap.summary.peakDayIso) || null;
    }
    if (cellByDate.has(heatmap.todayIso)) {
      return cellByDate.get(heatmap.todayIso) || null;
    }
    const allCells = heatmap.weeks.flatMap((w) => w.days);
    const nonFuture = [...allCells].reverse().find((c) => !c.isFuture);
    return nonFuture || allCells[allCells.length - 1] || null;
  }, [selectedDateIso, cellByDate, heatmap.summary.peakDayIso, heatmap.todayIso, heatmap.weeks]);

  const handleExportCsv = () => {
    const rows: Array<Array<string | number>> = [];
    heatmap.weeks.forEach((w) => {
      w.days.forEach((d) => {
        if (d.officeBreakdown.length === 0) {
          rows.push([
            w.weekKey,
            d.dateIso,
            heatmap.weekdayPatterns[d.weekdayIndex]?.fullLabel || '',
            'ALL',
            d.headcount,
            d.presentCount,
            d.lateCount,
            d.onLeaveCount,
            d.unexcusedAbsentCount,
            d.totalAbsentCount,
            `${d.absenteeismRatePct.toFixed(1)}%`,
            d.tier
          ]);
        } else {
          d.officeBreakdown.forEach((ob) => {
            rows.push([
              w.weekKey,
              d.dateIso,
              heatmap.weekdayPatterns[d.weekdayIndex]?.fullLabel || '',
              `${ob.officeCode} - ${ob.officeName}`,
              ob.headcount,
              ob.presentCount,
              ob.lateCount,
              ob.onLeaveCount,
              ob.unexcusedAbsentCount,
              ob.totalAbsentCount,
              `${ob.absenteeismRatePct.toFixed(1)}%`,
              d.tier
            ]);
          });
        }
      });
    });

    exportRowsToCsv(
      `lhse-weekly-attendance-heatmap-${heatmap.rangeStartIso}-to-${heatmap.rangeEndIso}.csv`,
      [
        'ISOWeek',
        'Date',
        'Weekday',
        'Office',
        'Headcount',
        'Present',
        'Late',
        'ApprovedLeave',
        'UnexcusedAbsent',
        'TotalAbsent',
        'AbsenteeismRatePct',
        'Tier'
      ],
      rows
    );
  };

  const inspectedTierMeta = inspectedCell ? getTierLabel(inspectedCell.tier, lang) : null;
  const inspectedWeekdayLabel = inspectedCell
    ? heatmap.weekdayPatterns[inspectedCell.weekdayIndex]?.fullLabel || ''
    : '';

  return (
    <section
      aria-label={isLo ? 'ປະຕິທິນ Heatmap ການຂາດວຽກປະຈຳອາທິດ' : 'Weekly Attendance Heatmap Calendar'}
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden"
    >
      {/* Header Row */}
      <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-rose-500/10 dark:bg-rose-400/15 text-[#C52828] dark:text-rose-300 flex items-center justify-center shrink-0 mt-0.5">
            <CalendarRange className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-[#0B2447] dark:text-slate-100 leading-snug">
              {isLo
                ? 'ປະຕິທິນ Heatmap ການຂາດວຽກປະຈຳອາທິດຕາມຫ້ອງການ'
                : 'Weekly Attendance Heatmap Calendar'}
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              {isLo
                ? `${formatReadableDate(heatmap.rangeStartIso, lang)} – ${formatReadableDate(heatmap.rangeEndIso, lang)} · ${heatmap.officeSummaries.length} ຫ້ອງການ LHSE · ຕິດຕາມວັນຂາດວຽກສູງສຸດ`
                : `${formatReadableDate(heatmap.rangeStartIso, lang)} – ${formatReadableDate(heatmap.rangeEndIso, lang)} · ${heatmap.officeSummaries.length} LHSE ${heatmap.officeSummaries.length === 1 ? 'office' : 'offices'} · Monitors peak absenteeism days`}
            </p>
          </div>
        </div>

        {/* Interactive Toolbar */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Office Filter Dropdown */}
          {heatmap.officeOptions.length > 0 && (
            <select
              aria-label={isLo ? 'ເລືອກຫ້ອງການ LHSE' : 'Filter by LHSE office'}
              value={heatmap.activeOfficeId}
              onChange={(e) => setSelectedOfficeId(e.target.value)}
              className="h-8 px-2.5 text-xs font-semibold rounded-md bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-slate-800 dark:text-slate-100 cursor-pointer max-w-[190px] truncate"
            >
              <option value="ALL">
                {isLo
                  ? `ທຸກຫ້ອງການ (${heatmap.officeOptions.length})`
                  : `All Offices (${heatmap.officeOptions.length})`}
              </option>
              {heatmap.officeOptions.map((o) => (
                <option key={o.officeId} value={o.officeId}>
                  {o.officeCode} · {o.officeName} ({o.headcount})
                </option>
              ))}
            </select>
          )}

          {/* Rolling Weeks Window Toggle */}
          <div
            role="group"
            aria-label={isLo ? 'ຊ່ວງອາທິດ' : 'Weeks range'}
            className="inline-flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 rounded-md border border-slate-200/80 dark:border-slate-700"
          >
            {([4, 8, 12] as HeatmapWeekWindow[]).map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => setWeeksCount(w)}
                className={`px-2 py-1 text-xs font-mono-tabular font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  weeksCount === w
                    ? 'bg-white dark:bg-slate-900 text-[#0755AD] dark:text-sky-300 font-semibold shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {w}W
              </button>
            ))}
          </div>

          {/* Absenteeism Basis Toggle */}
          <div
            role="group"
            aria-label={isLo ? 'ປະເພດການຂາດວຽກ' : 'Absenteeism metric basis'}
            className="inline-flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 rounded-md border border-slate-200/80 dark:border-slate-700"
          >
            <button
              type="button"
              onClick={() => setBasis('TOTAL_AWAY')}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                basis === 'TOTAL_AWAY'
                  ? 'bg-white dark:bg-slate-900 text-[#0B2447] dark:text-white font-semibold shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {isLo ? 'ຂາດ+ລາພັກ' : 'All Away'}
            </button>
            <button
              type="button"
              onClick={() => setBasis('UNEXCUSED_ONLY')}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                basis === 'UNEXCUSED_ONLY'
                  ? 'bg-white dark:bg-slate-900 text-[#0B2447] dark:text-white font-semibold shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {isLo ? 'ຂາດບໍ່ມີເຫດຜົນ' : 'Unexcused'}
            </button>
          </div>

          {/* Mon-Fri / 7-Day Toggle */}
          <button
            type="button"
            onClick={() => setIncludeWeekends((v) => !v)}
            className={`h-8 px-2.5 text-xs font-semibold rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              includeWeekends
                ? 'border-[#0755AD]/60 dark:border-sky-500/60 bg-sky-50/80 dark:bg-sky-950/50 text-[#0755AD] dark:text-sky-300'
                : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            {includeWeekends ? (isLo ? '7 ມື້' : 'Mon–Sun') : isLo ? 'ຈັນ–ສຸກ' : 'Mon–Fri'}
          </button>

          {/* Week Stepper */}
          <div className="inline-flex items-center border border-slate-300 dark:border-slate-600 rounded-md bg-white dark:bg-slate-900 overflow-hidden shrink-0">
            <button
              type="button"
              aria-label={isLo ? 'ອາທິດກ່ອນໜ້າ' : 'Previous weeks'}
              onClick={() => setWeekOffset((prev) => prev - 1)}
              className="h-8 px-2 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setWeekOffset(0)}
              disabled={weekOffset === 0}
              className="h-8 px-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-45 border-x border-slate-200 dark:border-slate-700 whitespace-nowrap cursor-pointer"
            >
              {isLo ? 'ປະຈຸບັນ' : 'Current'}
            </button>
            <button
              type="button"
              aria-label={isLo ? 'ອາທິດຖັດໄປ' : 'Next weeks'}
              onClick={() => setWeekOffset((prev) => Math.min(0, prev + 1))}
              disabled={weekOffset >= 0}
              className="h-8 px-2 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 transition-colors cursor-pointer"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* CSV Export */}
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={heatmap.weeks.length === 0}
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
            {isLo ? 'ອັດຕາຂາດວຽກສະເລ່ຍ' : 'Avg Daily Absenteeism'}
          </div>
          <div className="mt-0.5 flex items-baseline gap-2 font-mono-tabular">
            <span className="text-lg font-bold text-[#0B2447] dark:text-slate-100">
              {heatmap.summary.observedWorkdays > 0
                ? `${heatmap.summary.avgAbsenteeismRatePct.toFixed(1)}%`
                : '—'}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {heatmap.summary.observedWorkdays > 0
                ? isLo
                  ? `ມາວຽກ ${heatmap.summary.avgAttendanceRatePct.toFixed(1)}%`
                  : `${heatmap.summary.avgAttendanceRatePct.toFixed(1)}% present`
                : isLo
                ? 'ຍັງບໍ່ມີຂໍ້ມູນ'
                : 'no logs in range'}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            if (heatmap.summary.peakDayIso) setSelectedDateIso(heatmap.summary.peakDayIso);
          }}
          disabled={!heatmap.summary.peakDayIso}
          className="px-5 py-3 text-left hover:bg-slate-100/70 dark:hover:bg-slate-800/60 transition-colors disabled:cursor-default cursor-pointer"
        >
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {isLo ? 'ວັນທີ່ຂາດວຽກສູງສຸດ (ຄລິກເບິ່ງ)' : 'Peak Absenteeism Day'}
          </div>
          <div className="mt-0.5 flex items-baseline gap-2 font-mono-tabular">
            <span className="text-base font-bold text-[#C52828] dark:text-rose-400 truncate">
              {heatmap.summary.peakDayIso
                ? formatReadableDate(heatmap.summary.peakDayIso, lang)
                : '—'}
            </span>
            {heatmap.summary.peakDayRatePct !== null && (
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 shrink-0">
                {heatmap.summary.peakDayRatePct.toFixed(1)}% ({heatmap.summary.peakDayAbsentCount})
              </span>
            )}
          </div>
        </button>

        <div className="px-5 py-3">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {isLo ? 'ມື້ປະຈຳອາທິດທີ່ຂາດຫຼາຍສຸດ' : 'Peak Absenteeism Weekday'}
          </div>
          <div className="mt-0.5 flex items-baseline gap-2 font-mono-tabular">
            <span className="text-base font-bold text-slate-900 dark:text-slate-100 truncate">
              {heatmap.summary.peakWeekdayLabel || '—'}
            </span>
            {heatmap.summary.peakWeekdayRatePct !== null && (
              <span className="text-xs font-semibold text-amber-700 dark:text-amber-400 shrink-0">
                {heatmap.summary.peakWeekdayRatePct.toFixed(1)}% {isLo ? 'ສະເລ່ຍ' : 'avg'}
              </span>
            )}
          </div>
        </div>

        <div className="px-5 py-3">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {isLo ? 'ຫ້ອງການທີ່ຂາດວຽກສູງສຸດ' : 'Highest-Impact Office'}
          </div>
          <div className="mt-0.5 flex items-baseline gap-2 font-mono-tabular">
            <span className="text-base font-bold text-slate-900 dark:text-slate-100 truncate">
              {heatmap.summary.highestImpactOfficeCode || '—'}
            </span>
            {heatmap.summary.highestImpactOfficeRatePct !== null && (
              <span className="text-xs font-semibold text-[#0755AD] dark:text-sky-400 shrink-0">
                {heatmap.summary.highestImpactOfficeRatePct.toFixed(1)}%
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Main Split: Left 8-col Heatmap Calendar Grid | Right 4-col Day Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12">
        {/* Left: Weekly Calendar Heatmap Matrix */}
        <div className="lg:col-span-8 p-5">
          <div className="overflow-x-auto">
            <div className="min-w-[540px]">
              {/* Column Header Row */}
              <div
                className="grid gap-1.5 items-center pb-2 text-[11px] font-semibold text-slate-500 dark:text-slate-400"
                style={{
                  gridTemplateColumns: `112px repeat(${includeWeekends ? 7 : 5}, minmax(0, 1fr)) 62px`
                }}
              >
                <div className="text-left pl-1">{isLo ? 'ອາທິດ' : 'Week'}</div>
                {heatmap.weekdayPatterns.map((wp) => (
                  <div
                    key={wp.weekdayIndex}
                    className={`text-center py-0.5 rounded ${
                      wp.isPeakWeekday
                        ? 'text-[#C52828] dark:text-rose-400 font-bold bg-rose-50/80 dark:bg-rose-950/40'
                        : ''
                    }`}
                  >
                    <span>{wp.shortLabel}</span>
                    {wp.isPeakWeekday && (
                      <span className="ml-1 text-[10px] font-normal">
                        {isLo ? '· ສູງສຸດ' : '· Peak'}
                      </span>
                    )}
                  </div>
                ))}
                <div className="text-right pr-1">{isLo ? 'ສະເລ່ຍ' : 'Wk Avg'}</div>
              </div>

              {/* Week Rows */}
              <div className="space-y-1.5">
                {heatmap.weeks.map((week) => (
                  <div
                    key={week.weekKey}
                    className="grid gap-1.5 items-stretch"
                    style={{
                      gridTemplateColumns: `112px repeat(${includeWeekends ? 7 : 5}, minmax(0, 1fr)) 62px`
                    }}
                  >
                    {/* Week Label */}
                    <div className="flex flex-col justify-center pl-1 pr-2">
                      <span className="text-[11px] font-mono-tabular font-bold text-slate-800 dark:text-slate-200 leading-tight">
                        W{String(week.isoWeekNumber).padStart(2, '0')}
                      </span>
                      <span className="text-[10px] text-slate-500 dark:text-slate-400 truncate leading-tight mt-0.5">
                        {week.rangeLabel}
                      </span>
                    </div>

                    {/* Day Cells */}
                    {week.days.map((cell) => {
                      const style = getCellSurfaceClasses(cell.tier);
                      const isSelected = inspectedCell?.dateIso === cell.dateIso;
                      return (
                        <button
                          key={cell.dateIso}
                          type="button"
                          onClick={() => setSelectedDateIso(cell.dateIso)}
                          title={`${cell.dateIso} · ${
                            cell.holidayName
                              ? cell.holidayName
                              : cell.hasActivityData
                              ? `${cell.absenteeismRatePct.toFixed(1)}% (${cell.totalAbsentCount}/${cell.headcount})`
                              : isLo
                              ? 'ບໍ່ມີບັນທຶກ'
                              : 'No logs'
                          }`}
                          className={`min-h-[46px] px-1.5 py-1 rounded border text-left flex flex-col justify-between transition-transform duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0755AD] cursor-pointer ${style.bg} ${style.border} ${
                            isSelected
                              ? 'ring-2 ring-[#0755AD] dark:ring-sky-400 ring-offset-1 dark:ring-offset-slate-900 scale-[1.01]'
                              : 'hover:opacity-90'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1 w-full">
                            <span className={`text-[10px] font-mono-tabular leading-none ${style.subtext}`}>
                              {cell.dayOfMonth}
                            </span>
                            {cell.isToday && (
                              <span
                                className={`text-[9px] font-bold uppercase tracking-tight leading-none ${
                                  cell.tier === 'PEAK' || cell.tier === 'ELEVATED'
                                    ? 'text-white'
                                    : 'text-[#0755AD] dark:text-sky-300'
                                }`}
                              >
                                {isLo ? 'ມື້ນີ້' : 'NOW'}
                              </span>
                            )}
                          </div>

                          <div className={`text-xs font-mono-tabular font-bold leading-none ${style.text}`}>
                            {cell.holidayName
                              ? isLo
                                ? 'ພັກ'
                                : 'HOL'
                              : cell.hasActivityData
                              ? `${cell.absenteeismRatePct.toFixed(0)}%`
                              : '—'}
                          </div>
                        </button>
                      );
                    })}

                    {/* Weekly Avg Column */}
                    <div className="flex flex-col justify-center items-end pr-1 font-mono-tabular">
                      <span
                        className={`text-xs font-bold ${
                          week.observedDays === 0
                            ? 'text-slate-400 dark:text-slate-600'
                            : week.avgAbsenteeismRatePct >= 22
                            ? 'text-[#C52828] dark:text-rose-400'
                            : week.avgAbsenteeismRatePct >= 12
                            ? 'text-orange-700 dark:text-orange-400'
                            : 'text-slate-800 dark:text-slate-200'
                        }`}
                      >
                        {week.observedDays > 0 ? `${week.avgAbsenteeismRatePct.toFixed(1)}%` : '—'}
                      </span>
                      <span className="text-[10px] text-slate-400 dark:text-slate-500">
                        {week.observedDays > 0
                          ? `${week.totalAbsentEmployeeDays}${isLo ? 'ຄ' : 'd'}`
                          : ''}
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              {/* Bottom Weekday Pattern Footer Row */}
              <div
                className="mt-2.5 pt-2.5 border-t border-slate-200 dark:border-slate-800 grid gap-1.5 items-center"
                style={{
                  gridTemplateColumns: `112px repeat(${includeWeekends ? 7 : 5}, minmax(0, 1fr)) 62px`
                }}
              >
                <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 pl-1">
                  {isLo ? 'ສະເລ່ຍແຕ່ລະມື້' : 'Day-of-Week Avg'}
                </div>
                {heatmap.weekdayPatterns.map((wp) => (
                  <div
                    key={wp.weekdayIndex}
                    className={`text-center py-1 rounded font-mono-tabular text-xs ${
                      wp.isPeakWeekday
                        ? 'font-bold text-[#C52828] dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40'
                        : 'font-semibold text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {wp.observedDays > 0 ? `${wp.avgAbsenteeismRatePct.toFixed(1)}%` : '—'}
                  </div>
                ))}
                <div className="text-right pr-1 font-mono-tabular text-xs font-bold text-[#0B2447] dark:text-slate-100">
                  {heatmap.summary.observedWorkdays > 0
                    ? `${heatmap.summary.avgAbsenteeismRatePct.toFixed(1)}%`
                    : '—'}
                </div>
              </div>
            </div>
          </div>

          {/* Intensity Scale Legend (unboxed swatches + explicit % labels) */}
          <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-[11px] text-slate-600 dark:text-slate-400">
            <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5">
              <span className="font-semibold text-slate-700 dark:text-slate-300">
                {isLo ? 'ລະດັບການຂາດວຽກ:' : 'Absenteeism Intensity:'}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-xs bg-emerald-100 dark:bg-emerald-900/50 border border-emerald-300 dark:border-emerald-700" />
                <span>{isLo ? '<5% ປົກກະຕິ' : '<5% Low'}</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-xs bg-amber-200 dark:bg-amber-500/40 border border-amber-300 dark:border-amber-500/60" />
                <span>{isLo ? '5–11.9% ປານກາງ' : '5–11.9% Moderate'}</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-xs bg-[#EA580C]/85 dark:bg-orange-600 border border-[#C2410C]" />
                <span>{isLo ? '12–21.9% ສູງ' : '12–21.9% Elevated'}</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-xs bg-[#C52828] dark:bg-rose-700 border border-[#A61E1E]" />
                <span>{isLo ? '≥22% ສູງສຸດ' : '≥22% Peak'}</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-xs bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800" />
                <span>{isLo ? 'ວັນພັກ' : 'Holiday'}</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-xs bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700" />
                <span>{isLo ? 'ບໍ່ມີບັນທຶກ' : 'No Data'}</span>
              </span>
            </div>
          </div>
        </div>

        {/* Right: Hairline-Separated Day Inspector */}
        <div className="lg:col-span-4 border-t lg:border-t-0 lg:border-l border-slate-200 dark:border-slate-800 p-5 flex flex-col justify-between bg-slate-50/35 dark:bg-slate-900/60">
          {inspectedCell ? (
            <div className="space-y-4">
              {/* Inspected Day Header */}
              <div className="pb-3 border-b border-slate-200/80 dark:border-slate-800">
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="text-sm font-bold text-[#0B2447] dark:text-slate-100">
                    {formatReadableDate(inspectedCell.dateIso, lang)}
                  </h3>
                  <span className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400">
                    {inspectedWeekdayLabel}
                  </span>
                </div>
                <div className="mt-1 flex items-center justify-between gap-2 text-xs">
                  <span className={`font-semibold ${inspectedTierMeta?.textClass || ''}`}>
                    {inspectedCell.holidayName || inspectedTierMeta?.label}
                  </span>
                  {inspectedCell.hasActivityData && (
                    <span className="font-mono-tabular font-bold text-slate-900 dark:text-slate-100">
                      {inspectedCell.absenteeismRatePct.toFixed(1)}%{' '}
                      {isLo ? 'ຂາດວຽກ' : 'absent'}
                    </span>
                  )}
                </div>
              </div>

              {/* Daily Headcount Breakdown */}
              <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs">
                <div className="flex items-baseline justify-between border-b border-slate-200/60 dark:border-slate-800 pb-1.5">
                  <span className="text-slate-500 dark:text-slate-400">
                    {isLo ? 'ມາປະຈຳການ' : 'Present'}
                  </span>
                  <span className="font-mono-tabular font-bold text-[#15966B] dark:text-emerald-400">
                    {inspectedCell.presentCount}
                  </span>
                </div>
                <div className="flex items-baseline justify-between border-b border-slate-200/60 dark:border-slate-800 pb-1.5">
                  <span className="text-slate-500 dark:text-slate-400">
                    {isLo ? 'ມາຊ້າ' : 'Late'}
                  </span>
                  <span className="font-mono-tabular font-bold text-amber-700 dark:text-amber-400">
                    {inspectedCell.lateCount}
                  </span>
                </div>
                <div className="flex items-baseline justify-between border-b border-slate-200/60 dark:border-slate-800 pb-1.5">
                  <span className="text-slate-500 dark:text-slate-400">
                    {isLo ? 'ລາພັກອະນຸມັດ' : 'Approved Leave'}
                  </span>
                  <span className="font-mono-tabular font-bold text-[#0755AD] dark:text-sky-400">
                    {inspectedCell.onLeaveCount}
                  </span>
                </div>
                <div className="flex items-baseline justify-between border-b border-slate-200/60 dark:border-slate-800 pb-1.5">
                  <span className="text-slate-500 dark:text-slate-400">
                    {isLo ? 'ຂາດບໍ່ມີເຫດຜົນ' : 'Unexcused'}
                  </span>
                  <span className="font-mono-tabular font-bold text-[#C52828] dark:text-rose-400">
                    {inspectedCell.unexcusedAbsentCount}
                  </span>
                </div>
              </div>

              {/* Per-Office Breakdown for Selected Day */}
              <div>
                <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-2">
                  <span className="inline-flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5 text-slate-400" />
                    <span>{isLo ? 'ສະຖິຕິຕາມຫ້ອງການ LHSE' : 'LHSE Offices on This Day'}</span>
                  </span>
                  <span className="font-mono-tabular">
                    {inspectedCell.totalAbsentCount}/{inspectedCell.headcount}
                  </span>
                </div>

                {inspectedCell.officeBreakdown.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {isLo ? 'ບໍ່ມີຂໍ້ມູນຫ້ອງການໃນຂອບເຂດນີ້' : 'No active offices in current scope.'}
                  </p>
                ) : (
                  <div className="space-y-2">
                    {inspectedCell.officeBreakdown.slice(0, 5).map((ob) => {
                      const barWidth = Math.min(100, Math.max(0, ob.absenteeismRatePct));
                      const barColor =
                        ob.absenteeismRatePct >= 22
                          ? 'bg-[#C52828] dark:bg-rose-500'
                          : ob.absenteeismRatePct >= 12
                          ? 'bg-orange-500'
                          : ob.absenteeismRatePct >= 5
                          ? 'bg-amber-500'
                          : 'bg-emerald-500';
                      return (
                        <div key={ob.officeId} className="space-y-1">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                              <span className="font-mono-tabular font-bold text-[#0755AD] dark:text-sky-400 mr-1.5">
                                {ob.officeCode}
                              </span>
                              {ob.officeName}
                            </span>
                            <span className="font-mono-tabular font-semibold text-slate-900 dark:text-slate-100 shrink-0">
                              {ob.hasActivityData ? `${ob.absenteeismRatePct.toFixed(1)}%` : '—'}
                              <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400 ml-1">
                                ({ob.totalAbsentCount}/{ob.headcount})
                              </span>
                            </span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${barColor}`}
                              style={{ width: `${ob.hasActivityData ? barWidth : 0}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Top Affected Divisions on Selected Day */}
              {inspectedCell.hasActivityData && inspectedCell.divisionBreakdown.length > 0 && (
                <div className="pt-3 border-t border-slate-200/80 dark:border-slate-800">
                  <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-2">
                    {isLo ? 'ພະແນກທີ່ຂາດວຽກຫຼາຍສຸດໃນມື້ນີ້' : 'Top Impacted Divisions'}
                  </div>
                  <div className="space-y-1.5">
                    {inspectedCell.divisionBreakdown.slice(0, 4).map((div) => (
                      <div
                        key={div.departmentCode}
                        className="flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0 truncate text-slate-700 dark:text-slate-300">
                          <span className="font-mono-tabular font-bold text-slate-900 dark:text-slate-100 mr-1.5">
                            {div.departmentCode}
                          </span>
                          <span className="text-[11px] text-slate-500 dark:text-slate-400">
                            {div.departmentName}
                          </span>
                        </div>
                        <span className="font-mono-tabular font-semibold text-slate-800 dark:text-slate-200 shrink-0">
                          {div.absenteeismRatePct.toFixed(0)}%{' '}
                          <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400">
                            ({div.totalAbsentCount}/{div.headcount})
                          </span>
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="h-full flex items-center justify-center text-xs text-slate-500 dark:text-slate-400">
              {isLo ? 'ເລືອກວັນທີໃນປະຕິທິນເພື່ອເບິ່ງລາຍລະອຽດ' : 'Select a day cell to inspect office absenteeism.'}
            </div>
          )}

          {/* Inspector Footer Hint */}
          <div className="mt-4 pt-3 border-t border-slate-200/80 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
            {isLo
              ? `ຂໍ້ມູນທີ່ກວດພົບ: ${heatmap.summary.observedWorkdays} ວັນເຮັດວຽກ · ພະນັກງານໃນຂອບເຂດ ${heatmap.summary.scopedHeadcount} ຄົນ`
              : `Observed ${heatmap.summary.observedWorkdays} active workdays · ${heatmap.summary.scopedHeadcount} active staff in scope`}
          </div>
        </div>
      </div>

      {/* Footer Toggle + Collapsible Office Comparison Table */}
      <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
        <span>
          {basis === 'TOTAL_AWAY'
            ? isLo
              ? 'ຄຳນວນຈາກພະນັກງານຂາດວຽກ + ລາພັກທີ່ອະນຸມັດແລ້ວ · ຄລິກຊ່ອງວັນທີເພື່ອເບິ່ງລາຍລະອຽດແຕ່ລະຫ້ອງການ'
              : 'Measures combined unexcused absences and approved leave · Click any calendar cell to inspect office breakdown'
            : isLo
            ? 'ສະແດງສະເພາະການຂາດວຽກທີ່ບໍ່ມີໃບລາອະນຸມັດ ເພື່ອກວດຈັບການຂາດວຽກຜິດປົກກະຕິ'
            : 'Isolates unexcused absences only (excludes approved leave) to surface unplanned attendance gaps'}
        </span>
        <button
          type="button"
          onClick={() => setShowOfficeTable((prev) => !prev)}
          className="inline-flex items-center gap-1 font-semibold text-[#0755AD] dark:text-sky-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
        >
          <span>
            {showOfficeTable
              ? isLo
                ? 'ເຊື່ອງຕາຕະລາງຫ້ອງການ'
                : 'Hide Office Summary Table'
              : isLo
              ? `ເບິ່ງສະຫຼຸບທັງ ${heatmap.officeSummaries.length} ຫ້ອງການ`
              : `View Office Summary (${heatmap.officeSummaries.length})`}
          </span>
          {showOfficeTable ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>
      </div>

      {showOfficeTable && (
        <div className="px-5 pb-5">
          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-md">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
                  <th className="px-3 py-2 font-semibold">{isLo ? 'ລະຫັດ' : 'Code'}</th>
                  <th className="px-3 py-2 font-semibold">{isLo ? 'ຫ້ອງການ LHSE' : 'LHSE Office'}</th>
                  <th className="px-3 py-2 font-semibold text-right">{isLo ? 'ພະນັກງານ' : 'Staff'}</th>
                  <th className="px-3 py-2 font-semibold text-right">{isLo ? 'ຂາດສະເລ່ຍ %' : 'Avg Absent %'}</th>
                  <th className="px-3 py-2 font-semibold text-right">{isLo ? 'ມາວຽກ %' : 'Attend %'}</th>
                  <th className="px-3 py-2 font-semibold">{isLo ? 'ວັນຂາດສູງສຸດ' : 'Peak Day'}</th>
                  <th className="px-3 py-2 font-semibold">{isLo ? 'ມື້ອາທິດສູງສຸດ' : 'Peak Weekday'}</th>
                  <th className="px-3 py-2 font-semibold text-right">{isLo ? 'ຂາດ/ລາ (ມື້ຄົນ)' : 'Unexc / Leave'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {heatmap.officeSummaries.map((row) => (
                  <tr key={row.officeId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-3 py-2 font-mono-tabular font-bold text-[#0755AD] dark:text-sky-400 whitespace-nowrap">
                      {row.officeCode}
                    </td>
                    <td className="px-3 py-2 text-slate-800 dark:text-slate-200 max-w-[260px]">
                      <div className="truncate font-medium">{row.officeName}</div>
                      {row.address && (
                        <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                          {row.address}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right font-mono-tabular text-slate-700 dark:text-slate-300">
                      {row.headcount}
                    </td>
                    <td
                      className={`px-3 py-2 text-right font-mono-tabular font-semibold ${
                        row.avgAbsenteeismRatePct >= 22
                          ? 'text-[#C52828] dark:text-rose-400'
                          : row.avgAbsenteeismRatePct >= 12
                          ? 'text-orange-700 dark:text-orange-400'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {row.observedDays > 0 ? `${row.avgAbsenteeismRatePct.toFixed(1)}%` : '—'}
                    </td>
                    <td className="px-3 py-2 text-right font-mono-tabular text-[#15966B] dark:text-emerald-400">
                      {row.observedDays > 0 ? `${row.avgAttendanceRatePct.toFixed(1)}%` : '—'}
                    </td>
                    <td className="px-3 py-2 font-mono-tabular text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {row.peakDayIso && row.peakDayRatePct !== null ? (
                        <button
                          type="button"
                          onClick={() => setSelectedDateIso(row.peakDayIso)}
                          className="hover:underline text-left cursor-pointer"
                        >
                          {formatReadableDate(row.peakDayIso, lang)}{' '}
                          <span className="text-[#C52828] dark:text-rose-400 font-semibold">
                            ({row.peakDayRatePct.toFixed(0)}%)
                          </span>
                        </button>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-3 py-2 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {row.peakWeekdayLabel || '—'}
                    </td>
                    <td className="px-3 py-2 text-right font-mono-tabular text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {row.unexcusedEmployeeDays} / {row.onLeaveEmployeeDays}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
};
