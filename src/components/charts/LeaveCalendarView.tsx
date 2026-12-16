import React from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  Building2,
  CalendarCheck,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Filter,
  Flag,
  HeartPulse,
  LayoutGrid,
  Plus,
  RotateCcw,
  Sun,
  UserCheck,
  Users,
  Wallet,
  X
} from 'lucide-react';
import { Button, EmptyState, Select, StatusBadge } from '../ui';
import { formatDepartmentCode, formatVientianeDate } from '../../services/firestoreService';
import { translateStatus } from '../../utils/laoLabels';
import {
  buildLeaveCalendarData,
  getDepartmentTone,
  getVientianeTodayIso,
  pad2,
  type CalendarQuickFilterKey,
  type EmployeeStatusFilter
} from '../../utils/leaveCalendar';
import {
  captureAnchorBox,
  LeaveCalendarPopover,
  type CalendarPopoverState
} from './LeaveCalendarPopover';
import { MonthlyLeaveTrendsChart } from './MonthlyLeaveTrendsChart';
import type {
  EmployeeRecord,
  EmploymentStatus,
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

  const shouldReduceMotion = useReducedMotion();
  const EASE_OUT: [number, number, number, number] = [0.16, 1, 0.3, 1];

  const [viewYear, setViewYear] = React.useState<number>(initY);
  const [viewMonth0, setViewMonth0] = React.useState<number>(initM);
  const [monthDirection, setMonthDirection] = React.useState<-1 | 0 | 1>(0);
  const [viewMode, setViewMode] = React.useState<'grid' | 'matrix'>('grid');
  const [deptFilter, setDeptFilter] = React.useState<string>(selectedDepartment || 'ALL');
  const [employeeStatusFilter, setEmployeeStatusFilter] = React.useState<EmployeeStatusFilter>('ALL');
  const [leaveTypeFilter, setLeaveTypeFilter] = React.useState<string>('ALL');
  const [activeQuickFilters, setActiveQuickFilters] = React.useState<CalendarQuickFilterKey[]>([]);
  const [verifiedHolidaysOnly, setVerifiedHolidaysOnly] = React.useState<boolean>(false);
  const [selectedDayIso, setSelectedDayIso] = React.useState<string>(todayIso);

  // Interactive floating hover tooltip popover state & hover-intent timers
  const [activePopover, setActivePopover] = React.useState<CalendarPopoverState | null>(null);
  const openTimerRef = React.useRef<number | null>(null);
  const closeTimerRef = React.useRef<number | null>(null);
  const isPopoverVisibleRef = React.useRef<boolean>(false);

  React.useEffect(() => {
    isPopoverVisibleRef.current = Boolean(activePopover);
  }, [activePopover]);

  const clearHoverTimers = React.useCallback(() => {
    if (openTimerRef.current !== null) {
      window.clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const dismissPopover = React.useCallback(() => {
    clearHoverTimers();
    setActivePopover(null);
  }, [clearHoverTimers]);

  const scheduleOpenPopover = React.useCallback(
    (next: CalendarPopoverState, immediate = false) => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
      if (openTimerRef.current !== null) {
        window.clearTimeout(openTimerRef.current);
        openTimerRef.current = null;
      }
      // Show immediately on keyboard focus or when smoothly moving between populated cells
      if (immediate || isPopoverVisibleRef.current) {
        setActivePopover(next);
        return;
      }
      openTimerRef.current = window.setTimeout(() => {
        setActivePopover(next);
        openTimerRef.current = null;
      }, 95);
    },
    []
  );

  const scheduleClosePopover = React.useCallback(() => {
    if (openTimerRef.current !== null) {
      window.clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
    }
    closeTimerRef.current = window.setTimeout(() => {
      setActivePopover(null);
      closeTimerRef.current = null;
    }, 140);
  }, []);

  const keepPopoverOpen = React.useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') dismissPopover();
    };
    const onViewportShift = () => dismissPopover();
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('scroll', onViewportShift, true);
    window.addEventListener('resize', onViewportShift);
    return () => {
      clearHoverTimers();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('scroll', onViewportShift, true);
      window.removeEventListener('resize', onViewportShift);
    };
  }, [clearHoverTimers, dismissPopover]);

  // Dismiss popover cleanly on month, view mode, or filter changes
  React.useEffect(() => {
    dismissPopover();
  }, [
    viewYear,
    viewMonth0,
    viewMode,
    deptFilter,
    leaveTypeFilter,
    activeQuickFilters,
    verifiedHolidaysOnly,
    dismissPopover
  ]);

  React.useEffect(() => {
    setDeptFilter(selectedDepartment || 'ALL');
  }, [selectedDepartment]);

  const toggleQuickFilter = React.useCallback((key: CalendarQuickFilterKey) => {
    setLeaveTypeFilter('ALL');
    setActiveQuickFilters((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]
    );
  }, []);

  const resetQuickFilters = React.useCallback(() => {
    setActiveQuickFilters([]);
    setLeaveTypeFilter('ALL');
  }, []);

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
        selectedEmployeeStatus: employeeStatusFilter,
        selectedLeaveType: leaveTypeFilter,
        quickFilters: activeQuickFilters,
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
      employeeStatusFilter,
      leaveTypeFilter,
      activeQuickFilters,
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
    dismissPopover();
    setMonthDirection(delta > 0 ? 1 : -1);
    const next = new Date(Date.UTC(viewYear, viewMonth0 + delta, 1));
    setViewYear(next.getUTCFullYear());
    setViewMonth0(next.getUTCMonth());
  };

  const jumpToToday = () => {
    dismissPopover();
    const [y, m] = todayIso.split('-').map(Number);
    const targetMonth0 = (m || 1) - 1;
    const currentOrder = viewYear * 12 + viewMonth0;
    const targetOrder = y * 12 + targetMonth0;
    setMonthDirection(targetOrder === currentOrder ? 0 : targetOrder > currentOrder ? 1 : -1);
    setViewYear(y);
    setViewMonth0(targetMonth0);
    setSelectedDayIso(todayIso);
  };

  const handleInspectFromPopover = React.useCallback(
    (isoDate: string) => {
      dismissPopover();
      setSelectedDayIso(isoDate);
      setViewMode('grid');
    },
    [dismissPopover]
  );

  const handleRequestFromPopover = React.useCallback(
    (isoDate: string) => {
      dismissPopover();
      onRequestLeaveForDate?.(isoDate);
    },
    [dismissPopover, onRequestLeaveForDate]
  );

  const monthTitle =
    lang === 'lo'
      ? `${MONTH_NAMES_LO[viewMonth0]} ${viewYear}`
      : `${MONTH_NAMES_EN[viewMonth0]} ${viewYear}`;

  const weekdays = lang === 'lo' ? WEEKDAYS_LO : WEEKDAYS_EN;
  const selectedBucket = calendarData.dayEntriesMap[selectedDayIso] || { holidays: [], leaves: [] };

  const deptScopedEmployees = React.useMemo(
    () =>
      deptFilter === 'ALL'
        ? employees
        : employees.filter((e) => e.departmentId === deptFilter),
    [employees, deptFilter]
  );

  const employeeStatusCounts = React.useMemo(() => {
    const counts: Record<EmployeeStatusFilter, number> = {
      ALL: deptScopedEmployees.length,
      ACTIVE: 0,
      ON_LEAVE: 0,
      SUSPENDED: 0,
      RESIGNED: 0,
      RETIRED: 0,
      TERMINATED: 0
    };
    for (const emp of deptScopedEmployees) {
      if (emp.employmentStatus && emp.employmentStatus in counts) {
        counts[emp.employmentStatus] += 1;
      }
    }
    return counts;
  }, [deptScopedEmployees]);

  const matchingScopedEmployeeCount = employeeStatusCounts[employeeStatusFilter] ?? 0;

  const departmentOptions = React.useMemo(() => {
    const countsByDept = new Map<string, number>();
    employees.forEach((e) => {
      const k = e.departmentId || 'UNKNOWN';
      countsByDept.set(k, (countsByDept.get(k) || 0) + 1);
    });
    const base = [
      {
        value: 'ALL',
        label:
          lang === 'lo'
            ? `ທຸກພະແນກ LHSE (${employees.length} ຄົນ)`
            : `All LHSE Departments (${employees.length})`
      }
    ];
    const fromUnits = units.map((u) => {
      const unitKey = u.departmentId || u.id;
      const code = formatDepartmentCode(u.code || unitKey);
      const count = countsByDept.get(unitKey) || 0;
      return {
        value: unitKey,
        label: `${code} — ${lang === 'en' ? u.nameEn || u.nameLo : u.nameLo || u.nameEn} (${count})`
      };
    });
    return [...base, ...fromUnits];
  }, [units, employees, lang]);

  const employeeStatusOptions = React.useMemo(() => {
    const statuses: EmploymentStatus[] = [
      'ACTIVE',
      'ON_LEAVE',
      'SUSPENDED',
      'RESIGNED',
      'RETIRED',
      'TERMINATED'
    ];
    return [
      {
        value: 'ALL',
        label:
          lang === 'lo'
            ? `ທຸກສະຖານະພະນັກງານ (${employeeStatusCounts.ALL})`
            : `All Employee Statuses (${employeeStatusCounts.ALL})`
      },
      ...statuses.map((st) => ({
        value: st,
        label: `${translateStatus(st, lang)} (${employeeStatusCounts[st]})`
      }))
    ];
  }, [employeeStatusCounts, lang]);

  const quickStatusTabs = React.useMemo(() => {
    const base: Array<{ key: EmployeeStatusFilter; dotClass: string }> = [
      { key: 'ALL', dotClass: 'bg-[#0755AD] dark:bg-sky-400' },
      { key: 'ACTIVE', dotClass: 'bg-[#15966B] dark:bg-emerald-400' },
      { key: 'ON_LEAVE', dotClass: 'bg-[#D97706] dark:bg-amber-400' },
      { key: 'SUSPENDED', dotClass: 'bg-[#D64545] dark:bg-rose-400' }
    ];
    const extraStatuses: EmploymentStatus[] = ['RESIGNED', 'RETIRED', 'TERMINATED'];
    extraStatuses.forEach((st) => {
      if (employeeStatusCounts[st] > 0 || employeeStatusFilter === st) {
        base.push({ key: st, dotClass: 'bg-slate-500 dark:bg-slate-400' });
      }
    });
    return base;
  }, [employeeStatusCounts, employeeStatusFilter]);

  const hasTopBarFilters = deptFilter !== 'ALL' || employeeStatusFilter !== 'ALL';

  const resetTopBarFilters = () => {
    setDeptFilter('ALL');
    setEmployeeStatusFilter('ALL');
  };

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
      {/* Dedicated Department & Employee Status Filter Bar Above Leave Calendar */}
      <div
        role="region"
        aria-label={lang === 'lo' ? 'ແຖບກັ່ນຕອງພະແນກ ແລະ ສະຖານະພະນັກງານ' : 'Department and employee status filter bar'}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-3.5 space-y-3"
      >
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-5">
            <label
              htmlFor="leave-cal-dept-bar"
              className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
            >
              <Building2 className="w-3.5 h-3.5 text-[#0755AD] dark:text-sky-400 shrink-0" />
              <span>{lang === 'lo' ? 'ພະແນກ LHSE' : 'LHSE Department'}</span>
            </label>
            <select
              id="leave-cal-dept-bar"
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              className="w-full h-9 px-2.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0755AD]/30"
            >
              {departmentOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-4">
            <label
              htmlFor="leave-cal-emp-status-bar"
              className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
            >
              <UserCheck className="w-3.5 h-3.5 text-[#15966B] dark:text-emerald-400 shrink-0" />
              <span>{lang === 'lo' ? 'ສະຖານະພະນັກງານ' : 'Employee Status'}</span>
            </label>
            <select
              id="leave-cal-emp-status-bar"
              value={employeeStatusFilter}
              onChange={(e) => setEmployeeStatusFilter(e.target.value as EmployeeStatusFilter)}
              className="w-full h-9 px-2.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0755AD]/30"
            >
              {employeeStatusOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3 flex flex-wrap items-center justify-between md:justify-end gap-2.5 min-h-[36px]">
            <div className="text-xs font-mono-tabular text-slate-600 dark:text-slate-300">
              <strong className="text-[#0B2447] dark:text-white">{matchingScopedEmployeeCount}</strong>{' '}
              {lang === 'lo' ? 'ພະນັກງານ' : 'staff'}
              <span className="mx-1.5 text-slate-300 dark:text-slate-700">·</span>
              <strong className="text-[#0755AD] dark:text-sky-400">
                {calendarData.metrics.approvedRequestsInMonth}
              </strong>{' '}
              {lang === 'lo' ? 'ລາພັກ' : 'leaves'}
            </div>

            {hasTopBarFilters && (
              <Button
                size="sm"
                variant="outline"
                onClick={resetTopBarFilters}
                className="whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {lang === 'lo' ? 'ລ້າງຕົວກອງ' : 'Reset'}
              </Button>
            )}
          </div>
        </div>

        {/* Quick One-Click Employee Status Segment Strip */}
        <div
          role="group"
          aria-label={lang === 'lo' ? 'ກັ່ນຕອງສະຖານະພະນັກງານດ່ວນ' : 'Quick employee status filter'}
          className="flex flex-wrap items-center gap-1.5 pt-2.5 border-t border-slate-100 dark:border-slate-800"
        >
          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mr-1">
            {lang === 'lo' ? 'ສະຖານະພະນັກງານ:' : 'Staff Status:'}
          </span>
          {quickStatusTabs.map((tab) => {
            const isActive = employeeStatusFilter === tab.key;
            const label =
              tab.key === 'ALL'
                ? lang === 'lo'
                  ? 'ທັງໝົດ'
                  : 'All'
                : translateStatus(tab.key, lang);
            const count = employeeStatusCounts[tab.key] ?? 0;
            return (
              <button
                key={tab.key}
                type="button"
                aria-pressed={isActive}
                onClick={() => setEmployeeStatusFilter(tab.key)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  isActive
                    ? 'bg-[#0755AD] text-white border-[#0755AD] dark:bg-[#2196D3] dark:text-slate-950 dark:border-[#2196D3]'
                    : 'bg-slate-50/80 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                    isActive ? 'bg-white dark:bg-slate-950' : tab.dotClass
                  }`}
                />
                <span>{label}</span>
                <span
                  className={`font-mono-tabular text-[11px] ${
                    isActive ? 'text-white/90 dark:text-slate-900' : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  ({count})
                </span>
              </button>
            );
          })}
        </div>
      </div>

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
            <div className="min-w-[176px] text-center px-2 overflow-hidden">
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={`${viewYear}-${viewMonth0}`}
                  initial={
                    shouldReduceMotion
                      ? { opacity: 0 }
                      : { opacity: 0, x: monthDirection * 18 }
                  }
                  animate={{ opacity: 1, x: 0 }}
                  exit={
                    shouldReduceMotion
                      ? { opacity: 0 }
                      : { opacity: 0, x: monthDirection * -18 }
                  }
                  transition={{ duration: shouldReduceMotion ? 0.08 : 0.18, ease: EASE_OUT }}
                >
                  <div className="text-sm font-bold text-[#0B2447] dark:text-slate-100 font-mono-tabular">
                    {monthTitle}
                  </div>
                  <div className="text-xs text-slate-700 dark:text-slate-300 font-mono-tabular">
                    {viewYear}-{pad2(viewMonth0 + 1)}
                  </div>
                </motion.div>
              </AnimatePresence>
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
          <div className="relative flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-md border border-slate-200 dark:border-slate-700">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={`relative z-[1] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer ${
                viewMode === 'grid'
                  ? 'text-[#0755AD] dark:text-[#2196D3]'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {viewMode === 'grid' && (
                <motion.span
                  layoutId="leave-calendar-view-pill"
                  transition={
                    shouldReduceMotion
                      ? { duration: 0.05 }
                      : { type: 'spring', stiffness: 520, damping: 38 }
                  }
                  className="absolute inset-0 -z-[1] bg-white dark:bg-slate-900 rounded shadow-xs border border-slate-200 dark:border-slate-700"
                />
              )}
              <CalendarDays className="w-3.5 h-3.5" />
              <span>{lang === 'lo' ? 'ປະຕິທິນລາຍເດືອນ' : 'Month Grid'}</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('matrix')}
              className={`relative z-[1] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer ${
                viewMode === 'matrix'
                  ? 'text-[#0755AD] dark:text-[#2196D3]'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {viewMode === 'matrix' && (
                <motion.span
                  layoutId="leave-calendar-view-pill"
                  transition={
                    shouldReduceMotion
                      ? { duration: 0.05 }
                      : { type: 'spring', stiffness: 520, damping: 38 }
                  }
                  className="absolute inset-0 -z-[1] bg-white dark:bg-slate-900 rounded shadow-xs border border-slate-200 dark:border-slate-700"
                />
              )}
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>{lang === 'lo' ? 'ຕາຕະລາງຂ້າມພະແນກ' : 'Dept Matrix'}</span>
            </button>
          </div>
        </div>

        {/* Quick Filter Tabs (Annual, Sick, Unpaid, Public Holidays) */}
        <div
          role="group"
          aria-label={lang === 'lo' ? 'ແຖບກັ່ນຕອງປະເພດການລາພັກດ່ວນ' : 'Quick leave type filter tabs'}
          className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800"
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 mr-1">
              <Filter className="w-3.5 h-3.5 text-[#0755AD] dark:text-sky-400" />
              <span>{lang === 'lo' ? 'ກັ່ນຕອງດ່ວນ:' : 'Quick Filter:'}</span>
            </span>

            {/* All Tab */}
            <button
              type="button"
              onClick={resetQuickFilters}
              aria-pressed={activeQuickFilters.length === 0 && leaveTypeFilter === 'ALL'}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border text-xs font-semibold transition-all duration-150 hover:-translate-y-0.5 active:translate-y-0 cursor-pointer ${
                activeQuickFilters.length === 0 && leaveTypeFilter === 'ALL'
                  ? 'bg-[#0755AD] text-white border-[#0755AD] dark:bg-[#2196D3] dark:text-slate-950 dark:border-[#2196D3] shadow-xs'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <span>{lang === 'lo' ? 'ທັງໝົດ' : 'All'}</span>
            </button>

            {(
              [
                {
                  key: 'ANNUAL' as CalendarQuickFilterKey,
                  labelLo: 'ລາພັກປະຈຳປີ',
                  labelEn: 'Annual',
                  icon: Sun,
                  activeClass:
                    'bg-blue-50 text-[#0755AD] border-blue-400 dark:bg-blue-950/75 dark:text-sky-300 dark:border-sky-500/80 shadow-xs',
                  countActiveClass:
                    'bg-[#0755AD]/15 text-[#0755AD] dark:bg-sky-400/20 dark:text-sky-200'
                },
                {
                  key: 'SICK' as CalendarQuickFilterKey,
                  labelLo: 'ລາປ່ວຍ',
                  labelEn: 'Sick',
                  icon: HeartPulse,
                  activeClass:
                    'bg-rose-50 text-[#BE123C] border-rose-400 dark:bg-rose-950/75 dark:text-rose-300 dark:border-rose-500/80 shadow-xs',
                  countActiveClass:
                    'bg-rose-600/15 text-[#BE123C] dark:bg-rose-400/20 dark:text-rose-200'
                },
                {
                  key: 'UNPAID' as CalendarQuickFilterKey,
                  labelLo: 'ລາບໍ່ຮັບເງິນເດືອນ',
                  labelEn: 'Unpaid',
                  icon: Wallet,
                  activeClass:
                    'bg-amber-50 text-[#B45309] border-amber-400 dark:bg-amber-950/75 dark:text-amber-300 dark:border-amber-500/80 shadow-xs',
                  countActiveClass:
                    'bg-amber-600/15 text-[#B45309] dark:bg-amber-400/20 dark:text-amber-200'
                },
                {
                  key: 'PUBLIC_HOLIDAYS' as CalendarQuickFilterKey,
                  labelLo: 'ວັນພັກລັດຖະການ',
                  labelEn: 'Public Holidays',
                  icon: Flag,
                  activeClass:
                    'bg-emerald-50 text-[#0F5C44] border-emerald-400 dark:bg-emerald-950/75 dark:text-emerald-300 dark:border-emerald-500/80 shadow-xs',
                  countActiveClass:
                    'bg-emerald-600/15 text-[#0F5C44] dark:bg-emerald-400/20 dark:text-emerald-200'
                }
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const isActive = activeQuickFilters.includes(tab.key);
              const count = calendarData.quickFilterCounts[tab.key];
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => toggleQuickFilter(tab.key)}
                  aria-pressed={isActive}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border text-xs font-semibold transition-all duration-150 hover:-translate-y-0.5 active:translate-y-0 cursor-pointer ${
                    isActive
                      ? tab.activeClass
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 hover:border-slate-300 dark:hover:border-slate-600'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{lang === 'lo' ? tab.labelLo : tab.labelEn}</span>
                  <span
                    className={`px-1.5 py-0.5 leading-none rounded text-[11px] font-mono-tabular font-bold ${
                      isActive
                        ? tab.countActiveClass
                        : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          {activeQuickFilters.length > 0 && (
            <button
              type="button"
              onClick={resetQuickFilters}
              className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-[#BE123C] dark:hover:text-rose-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>{lang === 'lo' ? 'ລ້າງຕົວກອງ' : 'Reset'}</span>
            </button>
          )}
        </div>

        {/* Leave Type Filter + Monthly Metrics */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 pt-3 border-t border-slate-100 dark:border-slate-800 items-end">
          <div className="md:col-span-5">
            <Select
              label={lang === 'lo' ? 'ປະເພດການລາພັກ' : 'Leave Type'}
              value={leaveTypeFilter}
              onChange={(e) => {
                setLeaveTypeFilter(e.target.value);
                if (e.target.value !== 'ALL') {
                  setActiveQuickFilters([]);
                }
              }}
              options={leaveTypeOptions}
            />
          </div>
          <div className="md:col-span-7 flex flex-wrap items-center justify-between gap-3 min-h-[40px]">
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
              aria-label={d.name}
              className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded border text-xs font-semibold transition-all duration-150 hover:-translate-y-0.5 active:translate-y-0 cursor-pointer ${
                deptFilter === d.id
                  ? `${d.tone.badgeClass} shadow-xs`
                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <span className={`w-2 h-2 rounded-sm shrink-0 ${d.tone.dotClass}`} />
              <span>{d.code}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Main Calendar Canvas + Selected Day Inspector */}
      <AnimatePresence mode="wait" initial={false}>
        {viewMode === 'grid' ? (
          <motion.div
            key="calendar-view-grid"
            initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
            transition={{ duration: shouldReduceMotion ? 0.08 : 0.18, ease: EASE_OUT }}
            className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start"
          >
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
                            ? 'text-slate-700 dark:text-slate-300'
                            : 'text-[#0B2447] dark:text-slate-200'
                        }`}
                      >
                        {dayLabel}
                      </div>
                    ))}
                  </div>

                  {/* Animated Month Weeks */}
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.div
                      key={`grid-${viewYear}-${viewMonth0}`}
                      initial={
                        shouldReduceMotion
                          ? { opacity: 0 }
                          : { opacity: 0, x: monthDirection * 24 }
                      }
                      animate={{ opacity: 1, x: 0 }}
                      exit={
                        shouldReduceMotion
                          ? { opacity: 0 }
                          : { opacity: 0, x: monthDirection * -24 }
                      }
                      transition={{ duration: shouldReduceMotion ? 0.08 : 0.2, ease: EASE_OUT }}
                      className="divide-y divide-slate-200 dark:divide-slate-800"
                    >
                      {calendarData.weeks.map((week, wIdx) => (
                        <div
                          key={`wk-${wIdx}`}
                          className="grid grid-cols-7 divide-x divide-slate-200 dark:divide-slate-800"
                        >
                          {week.map((cell) => {
                            const bucket = calendarData.dayEntriesMap[cell.isoDate] || {
                              holidays: [],
                              leaves: []
                            };
                            const isSelected = cell.isoDate === selectedDayIso;
                            const hasHoliday = bucket.holidays.length > 0;
                            const hasEntries = hasHoliday || bucket.leaves.length > 0;
                            const isHovered =
                              activePopover?.kind === 'day' &&
                              activePopover.isoDate === cell.isoDate;
                            const visibleLeaves = bucket.leaves.slice(0, 3);
                            const overflowCount = Math.max(
                              0,
                              bucket.leaves.length - visibleLeaves.length
                            );

                            let cellBg =
                              'bg-white dark:bg-slate-900 hover:bg-slate-50/95 dark:hover:bg-slate-800/50';
                            if (!cell.inCurrentMonth) {
                              cellBg =
                                'bg-slate-50/70 dark:bg-slate-950/60 text-slate-700 dark:text-slate-300 hover:bg-slate-100/80 dark:hover:bg-slate-900/70';
                            } else if (hasHoliday) {
                              cellBg =
                                'bg-emerald-50/55 dark:bg-emerald-950/20 hover:bg-emerald-50/95 dark:hover:bg-emerald-950/40';
                            } else if (cell.isWeekend) {
                              cellBg =
                                'bg-slate-50/60 dark:bg-slate-800/25 hover:bg-slate-100/80 dark:hover:bg-slate-800/50';
                            }

                            const triggerDayPopover = (
                              target: HTMLButtonElement,
                              immediate = false
                            ) => {
                              if (!hasEntries) return;
                              scheduleOpenPopover(
                                {
                                  kind: 'day',
                                  id: `day-${cell.isoDate}`,
                                  isoDate: cell.isoDate,
                                  holidays: bucket.holidays,
                                  leaves: bucket.leaves,
                                  anchorRect: captureAnchorBox(target)
                                },
                                immediate
                              );
                            };

                            return (
                              <button
                                key={cell.isoDate}
                                type="button"
                                onClick={() => setSelectedDayIso(cell.isoDate)}
                                onMouseEnter={(e) => triggerDayPopover(e.currentTarget, false)}
                                onMouseLeave={scheduleClosePopover}
                                onFocus={(e) => triggerDayPopover(e.currentTarget, true)}
                                onBlur={scheduleClosePopover}
                                aria-pressed={isSelected}
                                aria-label={`${formatVientianeDate(cell.isoDate)}${
                                  bucket.holidays.length > 0
                                    ? `, ${bucket.holidays.length} ${lang === 'lo' ? 'ວັນພັກ' : 'holidays'}`
                                    : ''
                                }${
                                  bucket.leaves.length > 0
                                    ? `, ${bucket.leaves.length} ${lang === 'lo' ? 'ຄົນລາພັກ' : 'on leave'}`
                                    : ''
                                }`}
                                className={`relative min-h-[114px] p-1.5 text-left align-top flex flex-col gap-1 transition-all duration-150 focus:outline-none cursor-pointer active:scale-[0.99] ${cellBg} ${
                                  isSelected
                                    ? 'ring-2 ring-inset ring-[#0755AD] dark:ring-[#2196D3] z-[2]'
                                    : isHovered
                                    ? 'ring-1 ring-inset ring-[#0755AD]/55 dark:ring-sky-400/60 shadow-xs z-[1]'
                                    : ''
                                }`}
                              >
                                {/* Day Number Row */}
                                <div className="flex items-center justify-between gap-1 w-full">
                                  <span
                                    className={`inline-flex items-center justify-center text-xs font-mono-tabular font-semibold px-1.5 py-0.5 rounded transition-transform duration-150 ${
                                      cell.isToday
                                        ? 'bg-[#0755AD] text-white dark:bg-[#2196D3] dark:text-slate-950 shadow-xs'
                                        : cell.inCurrentMonth
                                        ? 'text-slate-800 dark:text-slate-200'
                                        : 'text-slate-700 dark:text-slate-300'
                                    }`}
                                  >
                                    {cell.dayNumber}
                                  </span>

                                  {bucket.leaves.length > 0 && (
                                    <span className="text-xs font-mono-tabular font-semibold text-slate-700 dark:text-slate-300">
                                      {bucket.leaves.length}{' '}
                                      {lang === 'lo' ? 'ຄົນ' : 'away'}
                                    </span>
                                  )}
                                </div>

                                {/* Holidays on this date */}
                                {bucket.holidays.map((hol) => (
                                  <div
                                    key={hol.id}
                                    className={`w-full px-1.5 py-0.5 rounded border text-xs font-semibold flex items-center gap-1 truncate transition-colors duration-150 ${
                                      hol.verifiedByHr
                                        ? 'bg-emerald-100/90 text-[#0F5C44] border-emerald-300 dark:bg-emerald-950/80 dark:text-emerald-300 dark:border-emerald-800'
                                        : 'bg-amber-100/90 text-[#92400E] border-amber-300 dark:bg-amber-950/70 dark:text-amber-300 dark:border-amber-800'
                                    }`}
                                  >
                                    <CalendarDays className="w-3 h-3 shrink-0" />
                                    <span className="truncate">
                                      {lang === 'en'
                                        ? hol.nameEn || hol.nameLo
                                        : hol.nameLo || hol.nameEn}
                                    </span>
                                  </div>
                                ))}

                                {/* Approved Leaves on this date */}
                                <div className="space-y-1 w-full">
                                  {visibleLeaves.map((item) => (
                                    <div
                                      key={`${cell.isoDate}-${item.request.id}`}
                                      className={`w-full px-1.5 py-0.5 rounded border text-xs leading-tight flex items-center gap-1 truncate transition-colors duration-150 ${item.tone.chipClass}`}
                                    >
                                      <span
                                        className={`w-1.5 h-1.5 rounded-sm shrink-0 ${item.tone.dotClass}`}
                                      />
                                      <span className="font-bold shrink-0">
                                        {item.departmentCode}
                                      </span>
                                      <span className="truncate">{item.employeeName}</span>
                                    </div>
                                  ))}
                                  {overflowCount > 0 && (
                                    <div className="text-xs font-semibold text-[#0755AD] dark:text-sky-300 px-1 font-mono-tabular">
                                      +{overflowCount} {lang === 'lo' ? 'ລາຍການເພີ່ມ' : 'more'}
                                    </div>
                                  )}
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      ))}
                    </motion.div>
                  </AnimatePresence>
                </div>
              </div>
            </div>

            {/* Selected Day Inspector */}
            <div className="xl:col-span-4 space-y-4">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 border-t-2 border-t-[#0755AD] dark:border-t-[#2196D3] rounded-lg p-4 space-y-4 overflow-hidden">
                <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                  <div>
                    <div className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300">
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

                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={selectedDayIso}
                    initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
                    transition={{ duration: shouldReduceMotion ? 0.08 : 0.17, ease: EASE_OUT }}
                    className="space-y-4"
                  >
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
                        {selectedBucket.holidays.map((hol, idx) => (
                          <motion.div
                            key={hol.id}
                            initial={shouldReduceMotion ? false : { opacity: 0, y: 4 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{
                              duration: shouldReduceMotion ? 0 : 0.16,
                              delay: shouldReduceMotion ? 0 : Math.min(idx * 0.03, 0.12),
                              ease: EASE_OUT
                            }}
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
                              <div className="text-xs text-slate-700 dark:text-slate-300">
                                {hol.nameEn}
                              </div>
                            )}
                            <div className="text-xs text-slate-700 dark:text-slate-300">
                              {lang === 'lo' ? 'ຂອບເຂດ:' : 'Scope:'}{' '}
                              {lang === 'lo'
                                ? hol.calendarScope === 'PUBLIC'
                                  ? 'ວັນພັກລັດຖະການແຫ່ງຊາດ'
                                  : hol.calendarScope === 'ORGANIZATION'
                                  ? 'ວັນພັກສະເພາະອົງກອນ'
                                  : hol.calendarScope
                                : hol.calendarScope}
                            </div>
                          </motion.div>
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
                        <span className="font-mono-tabular text-slate-700 dark:text-slate-300">
                          {selectedBucket.leaves.length}
                        </span>
                      </div>

                      {selectedBucket.leaves.length === 0 ? (
                        <div className="p-4 rounded-md border border-dashed border-slate-200 dark:border-slate-700 text-center text-xs text-slate-700 dark:text-slate-300 space-y-1.5">
                          <p>
                            {lang === 'lo'
                              ? 'ບໍ່ມີລາຍການລາພັກທີ່ອະນຸມັດໃນມື້ນີ້'
                              : 'No approved leave requests on this date.'}
                          </p>
                          {onOpenRequestsTab && (
                            <button
                              type="button"
                              onClick={onOpenRequestsTab}
                              className="text-[#0755AD] dark:text-sky-400 font-semibold hover:underline cursor-pointer"
                            >
                              {lang === 'lo'
                                ? 'ເບິ່ງຄຳຮ້ອງລາພັກທັງໝົດ →'
                                : 'View all leave requests →'}
                            </button>
                          )}
                        </div>
                      ) : (
                        <div className="space-y-2 max-h-[340px] overflow-y-auto pr-0.5">
                          {selectedBucket.leaves.map((item, idx) => (
                            <motion.div
                              key={item.request.id}
                              initial={shouldReduceMotion ? false : { opacity: 0, y: 5 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={{
                                duration: shouldReduceMotion ? 0 : 0.16,
                                delay: shouldReduceMotion ? 0 : Math.min(idx * 0.03, 0.15),
                                ease: EASE_OUT
                              }}
                              className="p-2.5 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 hover:border-slate-300 dark:hover:border-slate-700 transition-colors space-y-1.5"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                                    {item.employeeName}
                                  </div>
                                  <div className="text-xs font-mono-tabular text-slate-700 dark:text-slate-300">
                                    {item.employeeCode}
                                  </div>
                                </div>
                                <span
                                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-xs font-semibold shrink-0 ${item.tone.badgeClass}`}
                                >
                                  <span
                                    className={`w-1.5 h-1.5 rounded-sm ${item.tone.dotClass}`}
                                  />
                                  <span>{item.departmentCode}</span>
                                </span>
                              </div>

                              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                <span className="font-semibold text-slate-700 dark:text-slate-200">
                                  {item.leaveTypeName}
                                </span>
                                <span className="font-mono-tabular text-slate-600 dark:text-slate-300">
                                  {formatVientianeDate(item.request.startDate)} —{' '}
                                  {formatVientianeDate(item.request.endDate)} (
                                  {item.request.daysRequested}
                                  {lang === 'lo' ? ' ມື້' : 'd'}
                                  {item.request.isPartialDay
                                    ? lang === 'lo'
                                      ? ' · ລາເຄິ່ງມື້'
                                      : ' · Partial'
                                    : ''}
                                  )
                                </span>
                              </div>

                              {item.request.reason && (
                                <div className="text-xs text-slate-700 dark:text-slate-300 border-t border-slate-200/70 dark:border-slate-700/70 pt-1">
                                  {item.request.reason}
                                </div>
                              )}
                            </motion.div>
                          ))}
                        </div>
                      )}
                    </div>
                  </motion.div>
                </AnimatePresence>
              </div>

              {/* Department Coverage Breakdown for Selected Month */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-[#0B2447] dark:text-slate-100 flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5 text-[#4338CA] dark:text-indigo-400" />
                    <span>
                      {lang === 'lo'
                        ? 'ສະຫຼຸບການລາພັກຕາມພະແນກ (ເດືອນນີ້)'
                        : 'Monthly Coverage by Dept'}
                    </span>
                  </h4>
                  <span className="text-xs font-mono-tabular text-slate-700 dark:text-slate-300">
                    {calendarData.metrics.employeesOnLeaveInMonth}{' '}
                    {lang === 'lo' ? 'ຄົນ' : 'staff'}
                  </span>
                </div>

                {calendarData.departmentSummary.length === 0 ? (
                  <p className="text-xs text-slate-700 dark:text-slate-300">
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
                          <span
                            className={`w-2.5 h-2.5 rounded-sm shrink-0 ${dept.tone.dotClass}`}
                          />
                          <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                            {dept.code}
                          </span>
                          <span className="text-xs text-slate-700 dark:text-slate-300 truncate hidden sm:inline">
                            {dept.name}
                          </span>
                        </div>
                        <div className="font-mono-tabular text-xs text-slate-700 dark:text-slate-300 shrink-0">
                          <strong>{dept.uniqueEmployees}</strong> {lang === 'lo' ? 'ຄົນ' : 'staff'}{' '}
                          · <strong>{dept.approvedDaysInMonth}</strong>
                          {lang === 'lo' ? ' ມື້' : 'd'}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300 flex items-start gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#15966B] shrink-0 mt-0.5" />
                  <span>
                    {lang === 'lo'
                      ? 'ສະແດງສະເພາະຄຳຮ້ອງລາພັກທີ່ອະນຸມັດແລ້ວ ແລະ ວັນພັກຈາກຖານຂໍ້ມູນ HR ຕົວຈິງ.'
                      : 'Displays only HR-approved leaves and recorded holidays from Firestore.'}
                  </span>
                </div>
              </div>
            </div>
          </motion.div>
        ) : (
          /* View 2: Cross-Department Daily Coverage Matrix */
          <motion.div
            key="calendar-view-matrix"
            initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
            transition={{ duration: shouldReduceMotion ? 0.08 : 0.18, ease: EASE_OUT }}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden"
          >
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={`matrix-${viewYear}-${viewMonth0}`}
                initial={
                  shouldReduceMotion
                    ? { opacity: 0 }
                    : { opacity: 0, x: monthDirection * 24 }
                }
                animate={{ opacity: 1, x: 0 }}
                exit={
                  shouldReduceMotion
                    ? { opacity: 0 }
                    : { opacity: 0, x: monthDirection * -24 }
                }
                transition={{ duration: shouldReduceMotion ? 0.08 : 0.2, ease: EASE_OUT }}
              >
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
                            const bucket = calendarData.dayEntriesMap[day.isoDate] || {
                              holidays: [],
                              leaves: []
                            };
                            const isHoliday = bucket.holidays.length > 0;
                            const hasAny = isHoliday || bucket.leaves.length > 0;
                            const openHeaderPopover = (el: HTMLElement, immediate = false) => {
                              if (!hasAny) return;
                              scheduleOpenPopover(
                                isHoliday && bucket.leaves.length === 0
                                  ? {
                                      kind: 'matrix-holiday',
                                      id: `mh-hdr-${day.isoDate}`,
                                      isoDate: day.isoDate,
                                      holidays: bucket.holidays,
                                      anchorRect: captureAnchorBox(el)
                                    }
                                  : {
                                      kind: 'matrix-summary',
                                      id: `ms-hdr-${day.isoDate}`,
                                      isoDate: day.isoDate,
                                      leaves: bucket.leaves,
                                      holidays: bucket.holidays,
                                      anchorRect: captureAnchorBox(el)
                                    },
                                immediate
                              );
                            };
                            return (
                              <th
                                key={day.isoDate}
                                tabIndex={hasAny ? 0 : undefined}
                                onMouseEnter={(e) => openHeaderPopover(e.currentTarget, false)}
                                onMouseLeave={scheduleClosePopover}
                                onFocus={(e) => openHeaderPopover(e.currentTarget, true)}
                                onBlur={scheduleClosePopover}
                                onClick={() => {
                                  dismissPopover();
                                  setSelectedDayIso(day.isoDate);
                                  setViewMode('grid');
                                }}
                                className={`px-1 py-2 text-center font-mono-tabular cursor-pointer border-r border-slate-200/70 dark:border-slate-800 min-w-[28px] transition-colors duration-150 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-[#0755AD] ${
                                  day.isToday
                                    ? 'bg-[#0755AD] text-white hover:bg-[#053D7A]'
                                    : isHoliday
                                    ? 'bg-emerald-100 dark:bg-emerald-950/70 text-[#0F5C44] dark:text-emerald-300 hover:bg-emerald-200/80 dark:hover:bg-emerald-900/70'
                                    : day.isWeekend
                                    ? 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700/80'
                                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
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
                              className="px-4 py-6 text-center text-slate-700 dark:text-slate-300"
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
                              className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors duration-150"
                            >
                              <td className="sticky left-0 z-10 bg-white dark:bg-slate-900 px-3 py-2 border-r border-slate-200 dark:border-slate-800">
                                <div className="flex items-center justify-between gap-2">
                                  <div className="min-w-0">
                                    <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                                      {row.employeeName}
                                    </div>
                                    <div className="text-xs font-mono-tabular text-slate-700 dark:text-slate-300">
                                      {row.employeeCode}
                                    </div>
                                  </div>
                                  <span
                                    className={`px-1.5 py-0.5 rounded border text-xs font-bold shrink-0 ${row.tone.badgeClass}`}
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

                                const openCellPopover = (
                                  el: HTMLElement,
                                  immediate = false
                                ) => {
                                  if (leaveEntry) {
                                    scheduleOpenPopover(
                                      {
                                        kind: 'matrix-leave',
                                        id: `ml-${row.key}-${day.isoDate}`,
                                        isoDate: day.isoDate,
                                        item: leaveEntry,
                                        anchorRect: captureAnchorBox(el)
                                      },
                                      immediate
                                    );
                                  } else if (isHoliday && bucket?.holidays) {
                                    scheduleOpenPopover(
                                      {
                                        kind: 'matrix-holiday',
                                        id: `mh-${row.key}-${day.isoDate}`,
                                        isoDate: day.isoDate,
                                        holidays: bucket.holidays,
                                        anchorRect: captureAnchorBox(el)
                                      },
                                      immediate
                                    );
                                  }
                                };

                                return (
                                  <td
                                    key={`${row.key}-${day.isoDate}`}
                                    className={`p-0.5 text-center border-r border-slate-100 dark:border-slate-800/70 ${
                                      isHoliday
                                        ? 'bg-emerald-50/70 dark:bg-emerald-950/25'
                                        : day.isWeekend
                                        ? 'bg-slate-50/70 dark:bg-slate-800/30'
                                        : ''
                                    }`}
                                  >
                                    {leaveEntry ? (
                                      <button
                                        type="button"
                                        onClick={() => handleInspectFromPopover(day.isoDate)}
                                        onMouseEnter={(e) =>
                                          openCellPopover(e.currentTarget, false)
                                        }
                                        onMouseLeave={scheduleClosePopover}
                                        onFocus={(e) => openCellPopover(e.currentTarget, true)}
                                        onBlur={scheduleClosePopover}
                                        aria-label={`${row.employeeName}: ${leaveEntry.leaveTypeName}`}
                                        className={`w-full h-6 rounded-sm border flex items-center justify-center font-mono-tabular text-xs font-bold cursor-pointer transition-transform duration-150 hover:scale-110 focus:scale-110 focus:outline-none focus:ring-2 focus:ring-[#0755AD] ${row.tone.matrixCellClass}`}
                                      >
                                        {leaveEntry.request.isPartialDay ? '½' : 'L'}
                                      </button>
                                    ) : isHoliday ? (
                                      <button
                                        type="button"
                                        onClick={() => handleInspectFromPopover(day.isoDate)}
                                        onMouseEnter={(e) =>
                                          openCellPopover(e.currentTarget, false)
                                        }
                                        onMouseLeave={scheduleClosePopover}
                                        onFocus={(e) => openCellPopover(e.currentTarget, true)}
                                        onBlur={scheduleClosePopover}
                                        aria-label={bucket?.holidays
                                          .map((h) => h.nameLo)
                                          .join(', ')}
                                        className="w-full h-6 rounded-sm flex items-center justify-center text-xs font-bold text-[#15966B] dark:text-emerald-400 cursor-pointer transition-transform duration-150 hover:scale-110 focus:scale-110 focus:outline-none"
                                      >
                                        H
                                      </button>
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
                            <span>
                              {lang === 'lo' ? 'ຈຳນວນພະນັກງານລາພັກ/ມື້' : 'Daily Away Count'}
                            </span>
                          </td>
                          {calendarData.monthDays.map((day) => {
                            const bucket = calendarData.dayEntriesMap[day.isoDate] || {
                              holidays: [],
                              leaves: []
                            };
                            const count = bucket.leaves.length;
                            const openSummaryPopover = (el: HTMLElement, immediate = false) => {
                              if (count === 0) return;
                              scheduleOpenPopover(
                                {
                                  kind: 'matrix-summary',
                                  id: `ms-ft-${day.isoDate}`,
                                  isoDate: day.isoDate,
                                  leaves: bucket.leaves,
                                  holidays: bucket.holidays,
                                  anchorRect: captureAnchorBox(el)
                                },
                                immediate
                              );
                            };
                            return (
                              <td
                                key={`sum-${day.isoDate}`}
                                tabIndex={count > 0 ? 0 : undefined}
                                onClick={
                                  count > 0
                                    ? () => handleInspectFromPopover(day.isoDate)
                                    : undefined
                                }
                                onMouseEnter={(e) => openSummaryPopover(e.currentTarget, false)}
                                onMouseLeave={scheduleClosePopover}
                                onFocus={(e) => openSummaryPopover(e.currentTarget, true)}
                                onBlur={scheduleClosePopover}
                                className={`px-1 py-2 text-center font-mono-tabular font-bold border-r border-slate-200/60 dark:border-slate-800 transition-colors duration-150 ${
                                  count > 0
                                    ? 'text-[#0755AD] dark:text-sky-300 cursor-pointer hover:bg-blue-50 dark:hover:bg-blue-950/50 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-[#0755AD]'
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
              </motion.div>
            </AnimatePresence>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Recorded Holidays List for Selected Month (Quick Reference) */}
      <AnimatePresence initial={false}>
        {calendarData.monthHolidays.length > 0 && (
          <motion.div
            key={`month-holidays-${viewYear}-${viewMonth0}`}
            initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
            transition={{ duration: shouldReduceMotion ? 0.08 : 0.18, ease: EASE_OUT }}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4"
          >
            <div className="flex items-center justify-between gap-2 mb-3">
              <h4 className="text-xs font-bold text-[#0B2447] dark:text-slate-100 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-[#15966B]" />
                <span>
                  {lang === 'lo'
                    ? `ວັນພັກໃນເດືອນ ${monthTitle}`
                    : `Holidays in ${monthTitle}`}
                </span>
              </h4>
              <span className="text-xs font-mono-tabular text-slate-700 dark:text-slate-300">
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
                  className="text-left p-2.5 rounded-md border border-slate-200 dark:border-slate-800 hover:border-[#15966B] dark:hover:border-emerald-500 bg-slate-50/50 dark:bg-slate-800/30 transition-all duration-150 hover:-translate-y-0.5 hover:shadow-xs active:translate-y-0 cursor-pointer space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-mono-tabular font-bold text-[#15966B] dark:text-emerald-400">
                      {formatVientianeDate(hol.holidayDate)}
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
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {hol.nameLo}
                  </div>
                  {hol.nameEn && (
                    <div className="text-xs text-slate-700 dark:text-slate-300 truncate">
                      {hol.nameEn}
                    </div>
                  )}
                </button>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Monthly Leave Trends Recharts Bar Chart by Category */}
      <MonthlyLeaveTrendsChart
        year={viewYear}
        activeMonth0={viewMonth0}
        lang={lang}
        leaveRequests={leaveRequests}
        leaveTypes={leaveTypes}
        units={units}
        employees={employees}
        selectedDepartment={deptFilter}
        selectedEmployeeStatus={employeeStatusFilter}
        selectedLeaveType={leaveTypeFilter}
        quickFilters={activeQuickFilters}
        onSelectMonth={(targetMonth0) => {
          if (targetMonth0 === viewMonth0) return;
          dismissPopover();
          setMonthDirection(targetMonth0 > viewMonth0 ? 1 : -1);
          setViewMonth0(targetMonth0);
        }}
      />

      {/* Portal-Mounted Interactive Hover Tooltip Popover */}
      <LeaveCalendarPopover
        popover={activePopover}
        lang={lang}
        onMouseEnter={keepPopoverOpen}
        onMouseLeave={scheduleClosePopover}
        onInspectDay={handleInspectFromPopover}
        onRequestLeaveForDate={onRequestLeaveForDate ? handleRequestFromPopover : undefined}
      />
    </div>
  );
};
