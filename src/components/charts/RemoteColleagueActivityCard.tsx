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
import { Activity, Clock, TrendingUp, Users } from 'lucide-react';
import type {
  AttendanceEventRecord,
  BenefitRequestRecord,
  BusinessTripRecord,
  ContractRecord,
  DocumentRecord,
  EmployeeRecord,
  KpiEvaluationRecord,
  LanguageCode,
  LeaveRequestRecord,
  OrganizationalUnit,
  OvertimeRequestRecord,
  PurchaseRequestRecord,
  TrainingEnrollmentRecord,
  VehicleBookingRecord
} from '../../types/enterprise';
import {
  buildRemoteColleagueActivitySummary,
  type ActivityCategoryFilter,
  type ActivityDomainGroup
} from '../../utils/remoteColleagueActivity';
import {
  getSmartNoticeFeedSnapshot,
  subscribeSmartNoticeStore,
  type SmartNoticeItem
} from '../../utils/smartNotice';
import { translateDomainEnum } from '../../utils/laoLabels';

export interface RemoteColleagueActivityCardProps {
  currentUserUid: string;
  lang: LanguageCode;
  selectedDepartment: string;
  units: OrganizationalUnit[];
  employees: EmployeeRecord[];
  attendanceEvents: AttendanceEventRecord[];
  leaveRequests: LeaveRequestRecord[];
  overtimeRequests: OvertimeRequestRecord[];
  documents: DocumentRecord[];
  purchaseRequests: PurchaseRequestRecord[];
  contracts: ContractRecord[];
  businessTrips?: BusinessTripRecord[];
  trainingEnrollments?: TrainingEnrollmentRecord[];
  benefitRequests?: BenefitRequestRecord[];
  kpiEvaluations?: KpiEvaluationRecord[];
  vehicleBookings?: VehicleBookingRecord[];
}

const GROUP_COLORS: Record<ActivityDomainGroup, string> = {
  ATTENDANCE: '#0755AD',
  WORKFLOW: '#15966B',
  OPERATIONS: '#D97706'
};

function formatVientianeHourMinute(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Vientiane',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    }).format(d);
  } catch {
    return d.toISOString().slice(11, 16);
  }
}

export const RemoteColleagueActivityCard: React.FC<RemoteColleagueActivityCardProps> = ({
  currentUserUid,
  lang,
  selectedDepartment,
  units,
  employees,
  attendanceEvents,
  leaveRequests,
  overtimeRequests,
  documents,
  purchaseRequests,
  contracts,
  businessTrips = [],
  trainingEnrollments = [],
  benefitRequests = [],
  kpiEvaluations = [],
  vehicleBookings = []
}) => {
  const isLo = lang === 'lo';

  const [includeCurrentUser, setIncludeCurrentUser] = React.useState(false);
  const [categoryFilter, setCategoryFilter] = React.useState<ActivityCategoryFilter>('ALL');
  const [nowMs, setNowMs] = React.useState<number>(() => Date.now());
  const [smartFeed, setSmartFeed] = React.useState<SmartNoticeItem[]>(() =>
    getSmartNoticeFeedSnapshot()
  );

  // Stay synced with live Smart Notice remote events & refresh 24h rolling window every 60s
  React.useEffect(() => {
    const unsub = subscribeSmartNoticeStore(() => {
      setSmartFeed(getSmartNoticeFeedSnapshot());
      setNowMs(Date.now());
    });
    const timer = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => {
      unsub();
      window.clearInterval(timer);
    };
  }, []);

  const summary = React.useMemo(
    () =>
      buildRemoteColleagueActivitySummary({
        currentUserUid,
        selectedDepartment,
        lang,
        units,
        employees,
        attendanceEvents,
        leaveRequests,
        overtimeRequests,
        documents,
        purchaseRequests,
        contracts,
        businessTrips,
        trainingEnrollments,
        benefitRequests,
        kpiEvaluations,
        vehicleBookings,
        smartNoticeFeed: smartFeed,
        includeCurrentUser,
        categoryFilter,
        nowMs
      }),
    [
      currentUserUid,
      selectedDepartment,
      lang,
      units,
      employees,
      attendanceEvents,
      leaveRequests,
      overtimeRequests,
      documents,
      purchaseRequests,
      contracts,
      businessTrips,
      trainingEnrollments,
      benefitRequests,
      kpiEvaluations,
      vehicleBookings,
      smartFeed,
      includeCurrentUser,
      categoryFilter,
      nowMs
    ]
  );

  const filterOptions: Array<{ id: ActivityCategoryFilter; label: string }> = [
    { id: 'ALL', label: isLo ? 'ທັງໝົດ' : 'All' },
    { id: 'ATTENDANCE', label: isLo ? 'ລົງເວລາ' : 'Attendance' },
    { id: 'WORKFLOW', label: isLo ? 'ບຸກຄະລາກອນ & ລາ' : 'HR & Leave' },
    { id: 'OPERATIONS', label: isLo ? 'ເອກະສານ & ຈັດຊື້' : 'Docs & Ops' }
  ];

  return (
    <section
      aria-label={
        isLo
          ? 'ສະຫຼຸບການເຄື່ອນໄຫວເພື່ອນຮ່ວມງານແບບສົດ 24 ຊົ່ວໂມງ'
          : '24-Hour Remote Colleague Activity Summary'
      }
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5"
    >
      {/* Card Header & Interactive Scope / Category Filters */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-[#0755AD] dark:text-sky-400 shrink-0" />
            <h3 className="text-sm sm:text-base font-bold text-[#0B2447] dark:text-white truncate">
              {isLo
                ? 'ການເຄື່ອນໄຫວເພື່ອນຮ່ວມງານແບບສົດ (24 ຊົ່ວໂມງຜ່ານມາ)'
                : 'Real-Time Remote Colleague Activity (Past 24 Hours)'}
            </h3>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
            {isLo
              ? `ຕິດຕາມປະລິມານ ແລະ ຄວາມຖີ່ລາຍຊົ່ວໂມງ · ເວລາວຽງຈັນ ICT (UTC+7) · ອັບເດດລ່າສຸດ ${formatVientianeHourMinute(summary.windowEndIso)}`
              : `Live volume & hourly frequency across LHSE divisions · ICT (UTC+7) · Updated ${formatVientianeHourMinute(summary.windowEndIso)}`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Scope Toggle: Remote Colleagues vs All Staff */}
          <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setIncludeCurrentUser(false)}
              className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                !includeCurrentUser
                  ? 'bg-white dark:bg-slate-900 text-[#0755AD] dark:text-sky-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {isLo ? 'ເພື່ອນຮ່ວມງານ (Remote)' : 'Remote Colleagues'}
            </button>
            <button
              type="button"
              onClick={() => setIncludeCurrentUser(true)}
              className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                includeCurrentUser
                  ? 'bg-white dark:bg-slate-900 text-[#0755AD] dark:text-sky-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {isLo ? 'ທັງໝົດ (ລວມຕົນເອງ)' : 'All Staff'}
            </button>
          </div>

          {/* Domain Category Segmented Filter */}
          <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
            {filterOptions.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setCategoryFilter(opt.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  categoryFilter === opt.id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs font-semibold'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 4-Metric Inline Summary Strip (Clean Tabular Figures, Zero Nested Cards) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div className="space-y-1">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {isLo ? 'ປະລິມານກິດຈະກຳ (24 ຊມ)' : '24h Activity Volume'}
          </div>
          <div className="font-mono-tabular text-2xl font-bold text-[#0B2447] dark:text-white leading-tight">
            {summary.totalEvents24h}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-tabular">
            {summary.eventsLastHour} {isLo ? 'ລາຍການໃນ 60 ນາທີລ່າສຸດ' : 'in last 60 min'}
          </div>
        </div>

        <div className="space-y-1">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400 flex items-center gap-1">
            <TrendingUp className="w-3.5 h-3.5 text-[#15966B]" />
            <span>{isLo ? 'ຄວາມຖີ່ສະເລ່ຍຕໍ່ຊົ່ວໂມງ' : 'Hourly Frequency'}</span>
          </div>
          <div className="font-mono-tabular text-2xl font-bold text-[#0B2447] dark:text-white leading-tight">
            {summary.avgEventsPerHour.toFixed(1)}
            <span className="text-xs font-normal text-slate-500 dark:text-slate-400 ml-1">
              /{isLo ? 'ຊມ' : 'hr'}
            </span>
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-tabular">
            {summary.activeHoursCount}/24 {isLo ? 'ຊົ່ວໂມງທີ່ມີການເຄື່ອນໄຫວ' : 'active hours'}
          </div>
        </div>

        <div className="space-y-1">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400 flex items-center gap-1">
            <Clock className="w-3.5 h-3.5 text-[#0755AD] dark:text-sky-400" />
            <span>{isLo ? 'ຊົ່ວໂມງທີ່ຄຶກຄັກສຸດ' : 'Peak Activity Hour'}</span>
          </div>
          <div className="font-mono-tabular text-2xl font-bold text-[#0B2447] dark:text-white leading-tight">
            {summary.peakHourLabel}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-tabular">
            {summary.peakHourCount}{' '}
            {isLo ? 'ລາຍການສູງສຸດຕໍ່ຊົ່ວໂມງ' : 'events in peak hour'}
          </div>
        </div>

        <div className="space-y-1">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400 flex items-center gap-1">
            <Users className="w-3.5 h-3.5 text-[#D97706]" />
            <span>{isLo ? 'ເພື່ອນຮ່ວມງານທີ່ເຄື່ອນໄຫວ' : 'Active Colleagues'}</span>
          </div>
          <div className="font-mono-tabular text-2xl font-bold text-[#0B2447] dark:text-white leading-tight">
            {summary.activeColleaguesCount}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-tabular">
            {summary.activeDepartmentsCount}{' '}
            {isLo ? 'ພະແນກ/ໜ່ວຍງານ LHSE' : 'LHSE divisions'}
          </div>
        </div>
      </div>

      {/* Main Content: 24h Hourly Frequency Bar Chart + Breakdown & Recent Live Feed */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left (8 cols): 24-Hour Stacked Frequency Chart */}
        <div className="lg:col-span-8 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-800 dark:text-slate-200">
              {isLo ? 'ຄວາມຖີ່ການເຄື່ອນໄຫວລາຍຊົ່ວໂມງ (24 ຊົ່ວໂມງ)' : 'Hourly Activity Frequency (Rolling 24h)'}
            </span>
            <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#0755AD] inline-block" />
                {isLo ? 'ລົງເວລາ' : 'Attendance'}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#15966B] inline-block" />
                {isLo ? 'ບຸກຄະລາກອນ/ລາ/KPI' : 'HR / Leave / KPI'}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#D97706] inline-block" />
                {isLo ? 'ເອກະສານ/ຈັດຊື້/ລົດ' : 'Docs / Ops / Fleet'}
              </span>
            </div>
          </div>

          <div className="h-[230px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={summary.hourlyBuckets}
                margin={{ top: 8, right: 8, left: -18, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                <XAxis
                  dataKey="hourLabel"
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  interval={2}
                  axisLine={{ stroke: '#CBD5E1' }}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(7, 85, 173, 0.06)' }}
                  contentStyle={{
                    borderRadius: '8px',
                    border: '1px solid #CBD5E1',
                    fontSize: '12px'
                  }}
                  formatter={(value, name) => {
                    const labelMap: Record<string, string> = {
                      attendance: isLo ? 'ລົງເວລາ' : 'Attendance',
                      workflow: isLo ? 'ບຸກຄະລາກອນ/ລາ/KPI' : 'HR & Leave',
                      operations: isLo ? 'ເອກະສານ/ຈັດຊື້/ລົດ' : 'Docs & Ops'
                    };
                    return [value, labelMap[String(name)] || String(name)];
                  }}
                  labelFormatter={(label) =>
                    isLo ? `ຊ່ວງເວລາ ${label} (ICT)` : `Hour ${label} (ICT)`
                  }
                />
                <Bar
                  dataKey="attendance"
                  stackId="activity"
                  fill={GROUP_COLORS.ATTENDANCE}
                  radius={[0, 0, 0, 0]}
                  maxBarSize={18}
                />
                <Bar
                  dataKey="workflow"
                  stackId="activity"
                  fill={GROUP_COLORS.WORKFLOW}
                  radius={[0, 0, 0, 0]}
                  maxBarSize={18}
                />
                <Bar
                  dataKey="operations"
                  stackId="activity"
                  fill={GROUP_COLORS.OPERATIONS}
                  radius={[3, 3, 0, 0]}
                  maxBarSize={18}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Right (4 cols): Category Distribution & Recent Activity Feed */}
        <div className="lg:col-span-4 space-y-4 lg:border-l lg:border-slate-200 dark:lg:border-slate-800 lg:pl-5">
          {/* Category Breakdown */}
          <div className="space-y-2">
            <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200">
              {isLo ? 'ສັດສ່ວນຕາມໝວດໝູ່ (24 ຊມ)' : 'Activity Mix (24h)'}
            </h4>
            {summary.categoryBreakdown.length === 0 ? (
              <div className="text-xs text-slate-500 dark:text-slate-400 space-y-1.5 py-2">
                <p>
                  {includeCurrentUser
                    ? isLo
                      ? 'ຍັງບໍ່ມີການເຄື່ອນໄຫວໃນຮອບ 24 ຊົ່ວໂມງຜ່ານມາ'
                      : 'No recorded activities in the past 24 hours.'
                    : isLo
                      ? 'ຍັງບໍ່ມີການເຄື່ອນໄຫວຈາກເພື່ອນຮ່ວມງານຄົນອື່ນໃນ 24 ຊົ່ວໂມງຜ່ານມາ.'
                      : 'No incoming remote colleague activities in the past 24 hours.'}
                </p>
                {!includeCurrentUser && (
                  <button
                    type="button"
                    onClick={() => setIncludeCurrentUser(true)}
                    className="text-xs font-semibold text-[#0755AD] dark:text-sky-400 hover:underline cursor-pointer"
                  >
                    {isLo ? 'ເບິ່ງການເຄື່ອນໄຫວທັງໝົດ (ລວມຕົນເອງ)' : 'View All Staff (Incl. My Activity)'}
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                {summary.categoryBreakdown.slice(0, 4).map((cat) => (
                  <div key={cat.category} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-700 dark:text-slate-300 truncate">
                        {translateDomainEnum(cat.category, lang)}
                      </span>
                      <span className="font-mono-tabular font-semibold text-slate-900 dark:text-white shrink-0">
                        {cat.count} ({cat.sharePct}%)
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${Math.max(4, cat.sharePct)}%`,
                          backgroundColor: GROUP_COLORS[cat.group]
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Latest Colleague Events */}
          {summary.recentEvents.length > 0 && (
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
              <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200">
                {isLo ? 'ການເຄື່ອນໄຫວລ່າສຸດ' : 'Latest Activities'}
              </h4>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {summary.recentEvents.slice(0, 4).map((ev) => (
                  <div key={ev.id} className="py-1.5 flex items-start justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <p className="font-medium text-slate-900 dark:text-slate-100 truncate">
                        {ev.summary}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {ev.actorLabel} · {ev.departmentCode}
                      </p>
                    </div>
                    <span className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                      {formatVientianeHourMinute(ev.timestampIso)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
