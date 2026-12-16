import React from 'react';
import {
  Building2,
  CalendarCheck,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  LayoutGrid,
  Plus,
  Users
} from 'lucide-react';
import { Button, EmptyState, Select, StatusBadge } from '../ui';
import { formatVientianeDate } from '../../services/firestoreService';
import {
  buildLeaveCalendarData,
  getDepartmentTone,
  getVientianeTodayIso,
  pad2
} from '../../utils/leaveCalendar';
import type {
  EmployeeRecord,
  HolidayRecord,
  LanguageCode,
  LeaveRequestRecord,
  LeaveTypeRecord,
  OrganizationalUnit
} from '../../types/enterprise';

const WEEKDAYS_LO = ['ຈັນ', 'ອັງຄານ', 'ພຸດ', 'ພະຫັດ', 'ສຸກ', 'ເສົາ', 'ອາທິດ'];
const WEEKDAYS_EN = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const MONTH_NAMES_LO = [
  'ມັງກອນ',
  'ກຸມພາ',
  'ມີນາ',
  'ເມສາ',
  'ພຶດສະພາ',
  'ມິຖຸນາ',
  'ກໍລະກົດ',
  'ສິງຫາ',
  'ກັນຍາ',
  'ຕຸລາ',
  'ພະຈິກ',
  'ທັນວາ'
];

const MONTH_NAMES_EN = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December'
];

export const LeaveCalendarView: React.FC<{
  lang: LanguageCode;
  leaveRequests: LeaveRequestRecord[];
  holidays: HolidayRecord[];
  employees: EmployeeRecord[];
  leaveTypes: LeaveTypeRecord[];
  units: OrganizationalUnit[];
  selectedDepartment?: string;
  onRequestLeaveForDate?: (isoDate: string) => void;
  onOpenRequestsTab?: () => void;
}> = ({
  lang,
  leaveRequests,
  holidays,
  employees,
  leaveTypes,
  units,
  selectedDepartment = 'ALL',
  onRequestLeaveForDate,
  onOpenRequestsTab
}) => {
  const todayIso = React.useMemo(() => getVientianeTodayIso(), []);
  const [initY, initM] = React.useMemo(() => {
    const parts = todayIso.split('-').map(Number);
    return [parts[0] || new Date().getFullYear(), (parts[1] || 1) - 1];
  }, [todayIso]);

  const [viewYear, setViewYear] = React.useState<number>(initY);
  const [viewMonth0, setViewMonth0] = React.useState<number>(initM);
  const [viewMode, setViewMode] = React.useState<'grid' | 'matrix'>('grid');
  const [deptFilter, setDeptFilter] = React.useState<string>(selectedDepartment || 'ALL');
  const [leaveTypeFilter, setLeaveTypeFilter] = React.useState<string>('ALL');
  const [verifiedHolidaysOnly, setVerifiedHolidaysOnly] = React.useState<boolean>(false);
  const [selectedDayIso, setSelectedDayIso] = React.useState<string>(todayIso);

  React.useEffect(() => {
    setDeptFilter(selectedDepartment || 'ALL');
  }, [selectedDepartment]);

  const calendarData = React.useMemo(
    () =>
      buildLeaveCalendarData({
        year: viewYear,
        monthIndex0: viewMonth0,
        leaveRequests,
        holidays,
        employees,
        leaveTypes,
        units,
        selectedDepartment: deptFilter,
        selectedLeaveType: leaveTypeFilter,
        verifiedHolidaysOnly,
        todayIso,
        lang
      }),
    [
      viewYear,
      viewMonth0,
      leaveRequests,
      holidays,
      employees,
      leaveTypes,
      units,
      deptFilter,
      leaveTypeFilter,
      verifiedHolidaysOnly,
      todayIso,
      lang
    ]
  );

  // Keep selectedDayIso inside the currently viewed month when switching months
  React.useEffect(() => {
    if (
      selectedDayIso < calendarData.monthStartIso ||
      selectedDayIso > calendarData.monthEndIso
    ) {
      const todayInMonth =
        todayIso >= calendarData.monthStartIso && todayIso <= calendarData.monthEndIso;
      if (todayInMonth) {
        setSelectedDayIso(todayIso);
      } else {
        const firstActiveDay =
          calendarData.monthDays.find((d) => {
            const b = calendarData.dayEntriesMap[d.isoDate];
            return b && (b.holidays.length > 0 || b.leaves.length > 0);
          })?.isoDate || calendarData.monthStartIso;
        setSelectedDayIso(firstActiveDay);
      }
    }
  }, [
    calendarData.monthStartIso,
    calendarData.monthEndIso,
    calendarData.monthDays,
    calendarData.dayEntriesMap,
    selectedDayIso,
    todayIso
  ]);

  const stepMonth = (delta: number) => {
    const next = new Date(Date.UTC(viewYear, viewMonth0 + delta, 1));
    setViewYear(next.getUTCFullYear());
    setViewMonth0(next.getUTCMonth());
  };

  const jumpToToday = () => {
    const [y, m] = todayIso.split('-').map(Number);
    setViewYear(y);
    setViewMonth0((m || 1) - 1);
    setSelectedDayIso(todayIso);
  };

  const monthTitle =
    lang === 'lo'
      ? `${MONTH_NAMES_LO[viewMonth0]} ${viewYear}`
      : `${MONTH_NAMES_EN[viewMonth0]} ${viewYear}`;

  const weekdays = lang === 'lo' ? WEEKDAYS_LO : WEEKDAYS_EN;
  const selectedBucket = calendarData.dayEntriesMap[selectedDayIso] || { holidays: [], leaves: [] };

  const departmentOptions = React.useMemo(() => {
    const base = [
      {
        value: 'ALL',
        label: lang === 'lo' ? 'ທຸກພະແນກ (ຂ້າມພະແນກ)' : 'All Departments'
      }
    ];
    const fromUnits = units.map((u) => ({
      value: u.departmentId || u.id,
      label: `${u.code} — ${lang === 'en' ? u.nameEn || u.nameLo : u.nameLo || u.nameEn}`
    }));
    return [...base, ...fromUnits];
  }, [units, lang]);

  const leaveTypeOptions = React.useMemo(
    () => [
      { value: 'ALL', label: lang === 'lo' ? 'ທຸກປະເພດການລາພັກ' : 'All Leave Types' },
      ...leaveTypes.map((lt) => ({
        value: lt.id,
        label: `${lt.code} — ${lang === 'en' ? lt.nameEn || lt.nameLo : lt.nameLo || lt.nameEn}`
      }))
    ],
    [leaveTypes, lang]
  );

  // Departments to show in legend (real units from Firestore or departments present in leave data)
  const legendDepartments = React.useMemo(() => {
    if (units.length > 0) {
      return units
        .filter((u) => deptFilter === 'ALL' || (u.departmentId || u.id) === deptFilter)
        .map((u) => ({
          id: u.departmentId || u.id,
          code: u.code,
          name: lang === 'en' ? u.nameEn || u.nameLo : u.nameLo || u.nameEn,
          tone: getDepartmentTone(u.departmentId || u.id)
        }));
    }
    return calendarData.departmentSummary.map((d) => ({
      id: d.departmentId,
      code: d.code,
      name: d.name,
      tone: d.tone
    }));
  }, [units, deptFilter, lang, calendarData.departmentSummary]);

  // Unique employee rows grouped by department for the cross-department coverage matrix
  const matrixRows = React.useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        employeeId: string;
        employeeName: string;
        employeeCode: string;
        departmentId: string;
        departmentCode: string;
        departmentName: string;
        tone: ReturnType<typeof getDepartmentTone>;
        requests: LeaveRequestRecord[];
      }
    >();

    for (const item of calendarData.monthLeaves) {
      const key = `${item.request.departmentId}::${item.request.employeeId}`;
      if (!map.has(key)) {
        map.set(key, {
          key,
          employeeId: item.request.employeeId,
          employeeName: item.employeeName,
          employeeCode: item.employeeCode,
          departmentId: item.request.departmentId,
          departmentCode: item.departmentCode,
          departmentName: item.departmentName,
          tone: item.tone,
          requests: []
        });
      }
      map.get(key)!.requests.push(item.request);
    }

    return Array.from(map.values()).sort(
      (a, b) =>
        a.departmentCode.localeCompare(b.departmentCode) ||
        a.employeeName.localeCompare(b.employeeName)
    );
  }, [calendarData.monthLeaves]);

  return (
    <div className="space-y-4">
      {/* Calendar Controls & Cross-Department Filters */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 border-t-2 border-t-[#4338CA] dark:border-t-indigo-400 rounded-lg p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Month Navigator */}
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => stepMonth(-1)}
              aria-label={lang === 'lo' ? 'ເດືອນກ່ອນໜ້າ' : 'Previous month'}
            >
              <ChevronLeft className="w-4 h-4" />
            </Button>
            <div className="min-w-[170px] text-center px-2">
              <div className="text-sm font-bold text-[#0B2447] dark:text-slate-100 font-mono-tabular">
                {monthTitle}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-tabular">
                {viewYear}-{pad2(viewMonth0 + 1)}
              </div>
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={() => stepMonth(1)}
              aria-label={lang === 'lo' ? 'ເດືອນຖັດໄປ' : 'Next month'}
            >
              <ChevronRight className="w-4 h-4" />
            </Button>
            <Button size="sm" variant="secondary" onClick={jumpToToday}>
              {lang === 'lo' ? 'ມື້ນີ້' : 'Today'}
            </Button>
          </div>

          {/* View Mode Switcher */}
          <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-md border border-slate-200 dark:border-slate-700">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded transition-colors ${
                viewMode === 'grid'
                  ? 'bg-white dark:bg-slate-900 text-[#0755AD] dark:text-[#2196D3] shadow-xs border border-slate-200 dark:border-slate-700'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <CalendarDays className="w-3.5 h-3.5" />
              <span>{lang === 'lo' ? 'ປະຕິທິນລາຍເດືອນ' : 'Month Grid'}</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('matrix')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded transition-colors ${
                viewMode === 'matrix'
                  ? 'bg-white dark:bg-slate-900 text-[#0755AD] dark:text-[#2196D3] shadow-xs border border-slate-200 dark:border-slate-700'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>{lang === 'lo' ? 'ຕາຕະລາງຂ້າມພະແນກ' : 'Dept Matrix'}</span>
            </button>
          </div>
        </div>

        {/* Filter Bar + Monthly Metrics */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 pt-3 border-t border-slate-100 dark:border-slate-800 items-end">
          <div className="md:col-span-4">
            <Select
              label={lang === 'lo' ? 'ກັ່ນຕອງຕາມພະແນກ' : 'Department Filter'}
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              options={departmentOptions}
            />
          </div>
          <div className="md:col-span-4">
            <Select
              label={lang === 'lo' ? 'ປະເພດການລາພັກ' : 'Leave Type'}
              value={leaveTypeFilter}
              onChange={(e) => setLeaveTypeFilter(e.target.value)}
              options={leaveTypeOptions}
            />
          </div>
          <div className="md:col-span-4 flex flex-wrap items-center justify-between gap-3 min-h-[40px]">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={verifiedHolidaysOnly}
                onChange={(e) => setVerifiedHolidaysOnly(e.target.checked)}
                className="rounded border-slate-300 dark:border-slate-600 text-[#0755AD] focus:ring-[#2196D3]"
              />
              <span>
                {lang === 'lo' ? 'ສະແດງສະເພາະວັນພັກທີ່ HR ຢືນຢັນ' : 'HR-Verified Holidays Only'}
              </span>
            </label>

            <div className="flex items-center gap-3 text-xs font-mono-tabular text-slate-600 dark:text-slate-300">
              <span title={lang === 'lo' ? 'ຄຳຮ້ອງທີ່ອະນຸມັດໃນເດືອນ' : 'Approved leaves in month'}>
                <strong className="text-[#0755AD] dark:text-sky-300">
                  {calendarData.metrics.approvedRequestsInMonth}
                </strong>{' '}
                {lang === 'lo' ? 'ລາຍການ' : 'approved'}
              </span>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">|</span>
              <span title={lang === 'lo' ? 'ວັນພັກໃນເດືອນ' : 'Holidays in month'}>
                <strong className="text-[#15966B] dark:text-emerald-300">
                  {calendarData.metrics.holidaysInMonth}
                </strong>{' '}
                {lang === 'lo' ? 'ວັນພັກ' : 'holidays'}
              </span>
            </div>
          </div>
        </div>

        {/* Department Color Legend & Holiday Legend */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
          <div className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300 font-medium">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#15966B] inline-block shrink-0" />
            <span>{lang === 'lo' ? 'ວັນພັກ (HR ຢືນຢັນແລ້ວ)' : 'Holiday (HR Verified)'}</span>
          </div>
          <div className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300 font-medium">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#D97706] inline-block shrink-0" />
            <span>{lang === 'lo' ? 'ວັນພັກ (ລໍຖ້າຢືນຢັນ)' : 'Holiday (Pending)'}</span>
          </div>
          <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">|</span>
          {legendDepartments.map((d) => (
            <button
              key={d.id}
              type="button"
              onClick={() => setDeptFilter((cur) => (cur === d.id ? 'ALL' : d.id))}
              title={d.name}
              className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded border text-[11px] font-semibold transition-colors ${
                deptFilter === d.id ? d.tone.badgeClass : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <span className={`w-2 h-2 rounded-sm shrink-0 ${d.tone.dotClass}`} />
              <span>{d.code}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Main Calendar Canvas + Selected Day Inspector */}
      {viewMode === 'grid' ? (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
          {/* 7-Column Month Grid */}
          <div className="xl:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <div className="min-w-[740px]">
                {/* Weekday Header */}
                <div className="grid grid-cols-7 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800">
                  {weekdays.map((dayLabel, idx) => (
                    <div
                      key={dayLabel}
                      className={`px-2.5 py-2.5 text-xs font-semibold border-r last:border-r-0 border-slate-200 dark:border-slate-800 ${
                        idx >= 5
                          ? 'text-slate-500 dark:text-slate-400'
                          : 'text-[#0B2447] dark:text-slate-200'
                      }`}
                    >
                      {dayLabel}
                    </div>
                  ))}
                </div>

                {/* Weeks */}
                <div className="divide-y divide-slate-200 dark:divide-slate-800">
                  {calendarData.weeks.map((week, wIdx) => (
                    <div key={`wk-${wIdx}`} className="grid grid-cols-7 divide-x divide-slate-200 dark:divide-slate-800">
                      {week.map((cell) => {
                        const bucket = calendarData.dayEntriesMap[cell.isoDate] || {
                          holidays: [],
                          leaves: []
                        };
                        const isSelected = cell.isoDate === selectedDayIso;
                        const hasHoliday = bucket.holidays.length > 0;
                        const visibleLeaves = bucket.leaves.slice(0, 3);
                        const overflowCount = Math.max(0, bucket.leaves.length - visibleLeaves.length);

                        let cellBg = 'bg-white dark:bg-slate-900 hover:bg-slate-50/90 dark:hover:bg-slate-800/40';
                        if (!cell.inCurrentMonth) {
                          cellBg = 'bg-slate-50/70 dark:bg-slate-950/60 text-slate-400 dark:text-slate-600 hover:bg-slate-100/70 dark:hover:bg-slate-900/60';
                        } else if (hasHoliday) {
                          cellBg = 'bg-emerald-50/55 dark:bg-emerald-950/20 hover:bg-emerald-50/90 dark:hover:bg-emerald-950/35';
                        } else if (cell.isWeekend) {
                          cellBg = 'bg-slate-50/60 dark:bg-slate-800/25 hover:bg-slate-100/70 dark:hover:bg-slate-800/45';
                        }

                        return (
                          <button
                            key={cell.isoDate}
                            type="button"
                            onClick={() => setSelectedDayIso(cell.isoDate)}
                            aria-pressed={isSelected}
                            className={`min-h-[114px] p-1.5 text-left align-top flex flex-col gap-1 transition-colors focus:outline-none ${cellBg} ${
                              isSelected
                                ? 'ring-2 ring-inset ring-[#0755AD] dark:ring-[#2196D3]'
                                : ''
                            }`}
                          >
                            {/* Day Number Row */}
                            <div className="flex items-center justify-between gap-1 w-full">
                              <span
                                className={`inline-flex items-center justify-center text-xs font-mono-tabular font-semibold px-1.5 py-0.5 rounded ${
                                  cell.isToday
                                    ? 'bg-[#0755AD] text-white dark:bg-[#2196D3] dark:text-slate-950'
                                    : cell.inCurrentMonth
                                    ? 'text-slate-800 dark:text-slate-200'
                                    : 'text-slate-400 dark:text-slate-600'
                                }`}
                              >
                                {cell.dayNumber}
                              </span>

                              {bucket.leaves.length > 0 && (
                                <span className="text-[10px] font-mono-tabular font-semibold text-slate-500 dark:text-slate-400">
                                  {bucket.leaves.length}{' '}
                                  {lang === 'lo' ? 'ຄົນ' : 'away'}
                                </span>
                              )}
                            </div>

                            {/* Holidays on this date */}
                            {bucket.holidays.map((hol) => (
                              <div
                                key={hol.id}
                                title={`${hol.nameLo} (${hol.nameEn})`}
                                className={`w-full px-1.5 py-0.5 rounded border text-[10px] font-semibold flex items-center gap-1 truncate ${
                                  hol.verifiedByHr
                                    ? 'bg-emerald-100/90 text-[#0F5C44] border-emerald-300 dark:bg-emerald-950/80 dark:text-emerald-300 dark:border-emerald-800'
                                    : 'bg-amber-100/90 text-[#92400E] border-amber-300 dark:bg-amber-950/70 dark:text-amber-300 dark:border-amber-800'
                                }`}
                              >
                                <CalendarDays className="w-3 h-3 shrink-0" />
                                <span className="truncate">
                                  {lang === 'en' ? hol.nameEn || hol.nameLo : hol.nameLo || hol.nameEn}
                                </span>
                              </div>
                            ))}

                            {/* Approved Leaves on this date */}
                            <div className="space-y-1 w-full">
                              {visibleLeaves.map((item) => (
                                <div
                                  key={`${cell.isoDate}-${item.request.id}`}
                                  title={`${item.departmentCode}: ${item.employeeName} — ${item.leaveTypeName}`}
                                  className={`w-full px-1.5 py-0.5 rounded border text-[10px] leading-tight flex items-center gap-1 truncate ${item.tone.chipClass}`}
                                >
                                  <span
                                    className={`w-1.5 h-1.5 rounded-sm shrink-0 ${item.tone.dotClass}`}
                                  />
                                  <span className="font-bold shrink-0">{item.departmentCode}</span>
                                  <span className="truncate">{item.employeeName}</span>
                                </div>
                              ))}
                              {overflowCount > 0 && (
                                <div className="text-[10px] font-semibold text-[#0755AD] dark:text-sky-300 px-1 font-mono-tabular">
                                  +{overflowCount} {lang === 'lo' ? 'ລາຍການເພີ່ມ' : 'more'}
                                </div>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Selected Day Inspector */}
          <div className="xl:col-span-4 space-y-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 border-t-2 border-t-[#0755AD] dark:border-t-[#2196D3] rounded-lg p-4 space-y-4">
              <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {lang === 'lo' ? 'ລາຍລະອຽດປະຈຳວັນ' : 'Selected Date Details'}
                  </div>
                  <h3 className="text-base font-bold text-[#0B2447] dark:text-slate-100 font-mono-tabular mt-0.5">
                    {formatVientianeDate(selectedDayIso)}
                  </h3>
                </div>
                {onRequestLeaveForDate && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => onRequestLeaveForDate(selectedDayIso)}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{lang === 'lo' ? 'ຂໍລາພັກ' : 'Request'}</span>
                  </Button>
                )}
              </div>

              {/* Holidays in Selected Day */}
              {selectedBucket.holidays.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-[#15966B] dark:text-emerald-400 flex items-center gap-1.5">
                    <CalendarDays className="w-3.5 h-3.5" />
                    <span>
                      {lang === 'lo' ? 'ວັນພັກລັດຖະການ / ອົງກອນ' : 'Recorded Holidays'} (
                      {selectedBucket.holidays.length})
                    </span>
                  </div>
                  {selectedBucket.holidays.map((hol) => (
                    <div
                      key={hol.id}
                      className="p-2.5 rounded-md border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/60 dark:bg-emerald-950/30 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                          {hol.nameLo}
                        </span>
                        <StatusBadge
                          status={hol.verifiedByHr ? 'APPROVED' : 'NEEDS_APPROVAL'}
                          label={
                            hol.verifiedByHr
                              ? lang === 'lo'
                                ? 'HR ຢືນຢັນ'
                                : 'HR Verified'
                              : lang === 'lo'
                              ? 'ລໍຖ້າຢືນຢັນ'
                              : 'Pending'
                          }
                        />
                      </div>
                      {hol.nameEn && hol.nameEn !== hol.nameLo && (
                        <div className="text-[11px] text-slate-600 dark:text-slate-400">
                          {hol.nameEn}
                        </div>
                      )}
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {lang === 'lo' ? 'ຂອບເຂດ:' : 'Scope:'} {hol.calendarScope}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Approved Leaves in Selected Day */}
              <div className="space-y-2">
                <div className="text-xs font-semibold text-[#0B2447] dark:text-slate-200 flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5">
                    <CalendarCheck className="w-3.5 h-3.5 text-[#0755AD] dark:text-sky-400" />
                    <span>
                      {lang === 'lo' ? 'ພະນັກງານທີ່ໄດ້ຮັບອະນຸມັດລາພັກ' : 'Approved Leaves'}
                    </span>
                  </span>
                  <span className="font-mono-tabular text-slate-500 dark:text-slate-400">
                    {selectedBucket.leaves.length}
                  </span>
                </div>

                {selectedBucket.leaves.length === 0 ? (
                  <div className="p-4 rounded-md border border-dashed border-slate-200 dark:border-slate-700 text-center text-xs text-slate-500 dark:text-slate-400 space-y-1.5">
                    <p>
                      {lang === 'lo'
                        ? 'ບໍ່ມີລາຍການລາພັກທີ່ອະນຸມັດໃນມື້ນີ້'
                        : 'No approved leave requests on this date.'}
                    </p>
                    {onOpenRequestsTab && (
                      <button
                        type="button"
                        onClick={onOpenRequestsTab}
                        className="text-[#0755AD] dark:text-sky-400 font-semibold hover:underline"
                      >
                        {lang === 'lo' ? 'ເບິ່ງຄຳຮ້ອງລາພັກທັງໝົດ →' : 'View all leave requests →'}
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="space-y-2 max-h-[340px] overflow-y-auto pr-0.5">
                    {selectedBucket.leaves.map((item) => (
                      <div
                        key={item.request.id}
                        className="p-2.5 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 space-y-1.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                              {item.employeeName}
                            </div>
                            <div className="text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400">
                              {item.employeeCode}
                            </div>
                          </div>
                          <span
                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-semibold shrink-0 ${item.tone.badgeClass}`}
                          >
                            <span className={`w-1.5 h-1.5 rounded-sm ${item.tone.dotClass}`} />
                            <span>{item.departmentCode}</span>
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                          <span className="font-semibold text-slate-700 dark:text-slate-200">
                            {item.leaveTypeName}
                          </span>
                          <span className="font-mono-tabular text-slate-600 dark:text-slate-300">
                            {formatVientianeDate(item.request.startDate)} —{' '}
                            {formatVientianeDate(item.request.endDate)} ({item.request.daysRequested}d
                            {item.request.isPartialDay ? ' · Partial' : ''})
                          </span>
                        </div>

                        {item.request.reason && (
                          <div className="text-[11px] text-slate-600 dark:text-slate-400 border-t border-slate-200/70 dark:border-slate-700/70 pt-1">
                            {item.request.reason}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Department Coverage Breakdown for Selected Month */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-[#0B2447] dark:text-slate-100 flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5 text-[#4338CA] dark:text-indigo-400" />
                  <span>
                    {lang === 'lo' ? 'ສະຫຼຸບການລາພັກຕາມພະແນກ (ເດືອນນີ້)' : 'Monthly Coverage by Dept'}
                  </span>
                </h4>
                <span className="text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400">
                  {calendarData.metrics.employeesOnLeaveInMonth}{' '}
                  {lang === 'lo' ? 'ຄົນ' : 'staff'}
                </span>
              </div>

              {calendarData.departmentSummary.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {lang === 'lo'
                    ? 'ຍັງບໍ່ມີຂໍ້ມູນການລາພັກທີ່ອະນຸມັດໃນເດືອນນີ້.'
                    : 'No approved leave overlaps in this month yet.'}
                </p>
              ) : (
                <div className="space-y-2">
                  {calendarData.departmentSummary.map((dept) => (
                    <div
                      key={dept.departmentId}
                      className="flex items-center justify-between gap-2 text-xs py-1 border-b last:border-b-0 border-slate-100 dark:border-slate-800"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className={`w-2.5 h-2.5 rounded-sm shrink-0 ${dept.tone.dotClass}`} />
                        <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                          {dept.code}
                        </span>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate hidden sm:inline">
                          {dept.name}
                        </span>
                      </div>
                      <div className="font-mono-tabular text-[11px] text-slate-700 dark:text-slate-300 shrink-0">
                        <strong>{dept.uniqueEmployees}</strong> {lang === 'lo' ? 'ຄົນ' : 'staff'} ·{' '}
                        <strong>{dept.approvedDaysInMonth}</strong>d
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400 flex items-start gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#15966B] shrink-0 mt-0.5" />
                <span>
                  {lang === 'lo'
                    ? 'ສະແດງສະເພາະຄຳຮ້ອງລາພັກທີ່ອະນຸມັດ (APPROVED) ແລະ ວັນພັກຈາກຖານຂໍ້ມູນ HR ຕົວຈິງ.'
                    : 'Displays only HR-approved leaves and recorded holidays from Firestore.'}
                </span>
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* View 2: Cross-Department Daily Coverage Matrix */
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          {matrixRows.length === 0 && calendarData.monthHolidays.length === 0 ? (
            <div className="p-4">
              <EmptyState
                title={
                  lang === 'lo'
                    ? 'ບໍ່ມີລາຍການລາພັກທີ່ອະນຸມັດ ຫຼື ວັນພັກໃນເດືອນນີ້'
                    : 'No approved leave or recorded holidays in this month'
                }
                description={
                  lang === 'lo'
                    ? 'ຕາຕະລາງຂ້າມພະແນກຈະສະແດງພະນັກງານທີ່ໄດ້ຮັບອະນຸມັດລາພັກ ແລະ ວັນພັກທາງການໃນເດືອນທີ່ເລືອກ.'
                    : 'The department coverage timeline displays approved leave spans and recorded holidays for the selected month.'
                }
                action={
                  onOpenRequestsTab ? (
                    <Button size="sm" variant="outline" onClick={onOpenRequestsTab}>
                      {lang === 'lo' ? 'ໄປທີ່ລາຍການຂໍລາພັກ' : 'Review Leave Requests'}
                    </Button>
                  ) : undefined
                }
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse min-w-[920px]">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800">
                    <th className="sticky left-0 z-10 bg-slate-50 dark:bg-slate-800 text-left px-3 py-2.5 font-semibold text-[#0B2447] dark:text-slate-100 border-r border-slate-200 dark:border-slate-700 min-w-[220px]">
                      {lang === 'lo' ? 'ພະແນກ / ພະນັກງານ' : 'Department / Employee'}
                    </th>
                    {calendarData.monthDays.map((day) => {
                      const bucket = calendarData.dayEntriesMap[day.isoDate];
                      const isHoliday = (bucket?.holidays.length || 0) > 0;
                      const holidayNames = bucket?.holidays.map((h) => h.nameLo).join(', ');
                      return (
                        <th
                          key={day.isoDate}
                          title={
                            isHoliday
                              ? `${formatVientianeDate(day.isoDate)} — ${holidayNames}`
                              : formatVientianeDate(day.isoDate)
                          }
                          onClick={() => {
                            setSelectedDayIso(day.isoDate);
                            setViewMode('grid');
                          }}
                          className={`px-1 py-2 text-center font-mono-tabular cursor-pointer border-r border-slate-200/70 dark:border-slate-800 min-w-[28px] ${
                            day.isToday
                              ? 'bg-[#0755AD] text-white'
                              : isHoliday
                              ? 'bg-emerald-100 dark:bg-emerald-950/70 text-[#0F5C44] dark:text-emerald-300'
                              : day.isWeekend
                              ? 'bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500'
                              : 'text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          <div>{day.dayNumber}</div>
                          {isHoliday && <div className="text-[9px] leading-none">H</div>}
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {matrixRows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={calendarData.monthDays.length + 1}
                        className="px-4 py-6 text-center text-slate-500 dark:text-slate-400"
                      >
                        {lang === 'lo'
                          ? 'ເດືອນນີ້ມີສະເພາະວັນພັກ (ບໍ່ມີພະນັກງານລາພັກທີ່ອະນຸມັດ).'
                          : 'This month has recorded holidays only (no approved employee leaves).'}
                      </td>
                    </tr>
                  ) : (
                    matrixRows.map((row) => (
                      <tr
                        key={row.key}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                      >
                        <td className="sticky left-0 z-10 bg-white dark:bg-slate-900 px-3 py-2 border-r border-slate-200 dark:border-slate-800">
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                                {row.employeeName}
                              </div>
                              <div className="text-[10px] font-mono-tabular text-slate-500 dark:text-slate-400">
                                {row.employeeCode}
                              </div>
                            </div>
                            <span
                              className={`px-1.5 py-0.5 rounded border text-[10px] font-bold shrink-0 ${row.tone.badgeClass}`}
                            >
                              {row.departmentCode}
                            </span>
                          </div>
                        </td>
                        {calendarData.monthDays.map((day) => {
                          const bucket = calendarData.dayEntriesMap[day.isoDate];
                          const isHoliday = (bucket?.holidays.length || 0) > 0;
                          const leaveEntry = bucket?.leaves.find(
                            (l) => l.request.employeeId === row.employeeId
                          );
                          return (
                            <td
                              key={`${row.key}-${day.isoDate}`}
                              title={
                                leaveEntry
                                  ? `${row.employeeName}: ${leaveEntry.leaveTypeName} (${formatVientianeDate(
                                      leaveEntry.request.startDate
                                    )}–${formatVientianeDate(leaveEntry.request.endDate)})`
                                  : isHoliday
                                  ? bucket?.holidays.map((h) => h.nameLo).join(', ')
                                  : undefined
                              }
                              className={`p-0.5 text-center border-r border-slate-100 dark:border-slate-800/70 ${
                                isHoliday
                                  ? 'bg-emerald-50/70 dark:bg-emerald-950/25'
                                  : day.isWeekend
                                  ? 'bg-slate-50/70 dark:bg-slate-800/30'
                                  : ''
                              }`}
                            >
                              {leaveEntry ? (
                                <div
                                  className={`h-6 rounded-sm border flex items-center justify-center font-mono-tabular text-[10px] font-bold ${row.tone.matrixCellClass}`}
                                >
                                  {leaveEntry.request.isPartialDay ? '½' : 'L'}
                                </div>
                              ) : isHoliday ? (
                                <div className="h-6 flex items-center justify-center text-[10px] font-bold text-[#15966B] dark:text-emerald-400">
                                  H
                                </div>
                              ) : null}
                            </td>
                          );
                        })}
                      </tr>
                    ))
                  )}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-50 dark:bg-slate-800/60 border-t border-slate-200 dark:border-slate-800">
                    <td className="sticky left-0 z-10 bg-slate-50 dark:bg-slate-800 px-3 py-2 font-semibold text-slate-700 dark:text-slate-200 border-r border-slate-200 dark:border-slate-700 flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-[#0755AD]" />
                      <span>{lang === 'lo' ? 'ຈຳນວນພະນັກງານລາພັກ/ມື້' : 'Daily Away Count'}</span>
                    </td>
                    {calendarData.monthDays.map((day) => {
                      const count = calendarData.dayEntriesMap[day.isoDate]?.leaves.length || 0;
                      return (
                        <td
                          key={`sum-${day.isoDate}`}
                          className={`px-1 py-2 text-center font-mono-tabular font-bold border-r border-slate-200/60 dark:border-slate-800 ${
                            count > 0
                              ? 'text-[#0755AD] dark:text-sky-300'
                              : 'text-slate-300 dark:text-slate-700'
                          }`}
                        >
                          {count || '·'}
                        </td>
                      );
                    })}
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Recorded Holidays List for Selected Month (Quick Reference) */}
      {calendarData.monthHolidays.length > 0 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h4 className="text-xs font-bold text-[#0B2447] dark:text-slate-100 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-[#15966B]" />
              <span>
                {lang === 'lo'
                  ? `ວັນພັກໃນເດືອນ ${monthTitle}`
                  : `Holidays in ${monthTitle}`}
              </span>
            </h4>
            <span className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400">
              {calendarData.monthHolidays.length}
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {calendarData.monthHolidays.map((hol) => (
              <button
                key={hol.id}
                type="button"
                onClick={() => {
                  setSelectedDayIso(hol.holidayDate.slice(0, 10));
                  setViewMode('grid');
                }}
                className="text-left p-2.5 rounded-md border border-slate-200 dark:border-slate-800 hover:border-[#15966B] dark:hover:border-emerald-500 bg-slate-50/50 dark:bg-slate-800/30 transition-colors space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-mono-tabular font-bold text-[#15966B] dark:text-emerald-400">
                    {formatVientianeDate(hol.holidayDate)}
                  </span>
                  <StatusBadge
                    status={hol.verifiedByHr ? 'APPROVED' : 'NEEDS_APPROVAL'}
                    label={hol.verifiedByHr ? 'HR Verified' : 'Pending'}
                  />
                </div>
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {hol.nameLo}
                </div>
                {hol.nameEn && (
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {hol.nameEn}
                  </div>
                )}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
