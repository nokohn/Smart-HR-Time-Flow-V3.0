import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell
} from 'recharts';
import {
  Users,
  Clock,
  CalendarClock,
  Banknote,
  FileText,
  ShoppingCart,
  FileSignature,
  Package,
  LayoutDashboard,
  Building2,
  Layers,
  GraduationCap,
  UsersRound,
  RotateCcw
} from 'lucide-react';
import { ChartCard, KpiCard, ModuleBanner, StatusBadge } from '../../components/ui';
import { DepartmentBudgetChart } from '../../components/charts/DepartmentBudgetChart';
import { DepartmentHeadcountAttendanceChart } from '../../components/charts/DepartmentHeadcountAttendanceChart';
import { DepartmentKpiTrendChart } from '../../components/charts/DepartmentKpiTrendChart';
import { DepartmentLeaveUtilizationTrendCard } from '../../components/charts/DepartmentLeaveUtilizationTrendCard';
import { WeeklyAttendanceHeatmapCard } from '../../components/charts/WeeklyAttendanceHeatmapCard';
import { KpiEvaluationScorecards } from '../../components/charts/KpiEvaluationScorecards';
import { DepartmentKpiLeaderboardCard } from '../../components/charts/DepartmentKpiLeaderboardCard';
import { RemoteColleagueActivityCard } from '../../components/charts/RemoteColleagueActivityCard';
import { LHSE_CHART_COLORS } from '../../components/charts/ModuleAnalyticsSection';
import { matchesDepartmentScope } from '../../utils/departmentScope';
import { formatCurrencyLak, translateRole } from '../../utils/laoLabels';
import { formatDepartmentCode } from '../../services/firestoreService';
import {
  categorizeEducationLevel,
  computeAgeYears,
  getAgeBracket
} from '../../utils/demographics';
import { buildDepartmentBudgetTracking } from '../../utils/budgetTracking';
import { buildKpiEvaluationScorecards } from '../../utils/kpiScorecards';
import { buildDepartmentalKpiTrends } from '../../utils/kpiTrends';
import { buildExecutiveKpiSparklines, toVientianeDateIso } from '../../utils/kpiSparklines';
import {
  ExecutiveExportActions,
  ExecutivePrintableReport,
  type ExecutiveExportDataset
} from './ExecutiveExportGenerator';
import { DepartmentSummaryPdfModal } from '../reports/DepartmentSummaryPdfModal';
import { BiometricSyncMonitorWidget } from '../../components/charts/BiometricSyncMonitorWidget';
import type {
  AssetRecord,
  AttendanceDeviceRecord,
  AttendanceEventRecord,
  BenefitRequestRecord,
  BusinessTripRecord,
  ContractRecord,
  DepartmentBudgetRecord,
  DeviceSyncLogRecord,
  DocumentRecord,
  EmployeeRecord,
  HolidayRecord,
  KpiEvaluationRecord,
  LanguageCode,
  LeaveBalanceRecord,
  LeaveRequestRecord,
  LeaveTypeRecord,
  OfficeRecord,
  OrganizationalUnit,
  PayrollRecordItem,
  PurchaseRequestRecord,
  TrainingEnrollmentRecord,
  UserProfile,
  VehicleBookingRecord,
  VehicleRecord
} from '../../types/enterprise';

export const ExecutiveDashboard: React.FC<{
  profile: UserProfile;
  lang: LanguageCode;
  units: OrganizationalUnit[];
  offices?: OfficeRecord[];
  employees: EmployeeRecord[];
  attendanceEvents: AttendanceEventRecord[];
  holidays?: HolidayRecord[];
  devices?: AttendanceDeviceRecord[];
  deviceSyncLogs?: DeviceSyncLogRecord[];
  leaveTypes?: LeaveTypeRecord[];
  leaveRequests: LeaveRequestRecord[];
  leaveBalances?: LeaveBalanceRecord[];
  payrollRecords: PayrollRecordItem[];
  documents: DocumentRecord[];
  purchaseRequests: PurchaseRequestRecord[];
  contracts: ContractRecord[];
  assets: AssetRecord[];
  vehicles: VehicleRecord[];
  vehicleBookings?: VehicleBookingRecord[];
  departmentBudgets?: DepartmentBudgetRecord[];
  businessTrips?: BusinessTripRecord[];
  trainingEnrollments?: TrainingEnrollmentRecord[];
  benefitRequests?: BenefitRequestRecord[];
  kpiEvaluations?: KpiEvaluationRecord[];
  selectedDepartment: string;
  onOpenAttendanceMonitor?: () => void;
}> = ({
  profile,
  lang,
  units,
  offices = [],
  employees,
  attendanceEvents,
  holidays = [],
  devices = [],
  deviceSyncLogs = [],
  leaveTypes = [],
  leaveRequests,
  leaveBalances = [],
  payrollRecords,
  documents,
  purchaseRequests,
  contracts,
  assets,
  vehicles,
  vehicleBookings = [],
  departmentBudgets = [],
  businessTrips = [],
  trainingEnrollments = [],
  benefitRequests = [],
  kpiEvaluations = [],
  selectedDepartment,
  onOpenAttendanceMonitor
}) => {
  const { t } = useTranslation();
  const [deptPdfOpen, setDeptPdfOpen] = React.useState(false);
  const [leaveTrendDepartment, setLeaveTrendDepartment] = React.useState<string>(selectedDepartment);

  React.useEffect(() => {
    setLeaveTrendDepartment(selectedDepartment);
  }, [selectedDepartment]);

  const leaveTrendUnitOptions = React.useMemo(() => {
    const activeUnits = units.filter((u) => u.status !== 'ARCHIVED');
    const scoped =
      selectedDepartment === 'ALL'
        ? activeUnits
        : activeUnits.filter((u) => matchesDepartmentScope(u.departmentId, selectedDepartment));

    return scoped
      .map((u) => ({
        departmentId: u.departmentId,
        code: u.code || formatDepartmentCode(u.departmentId),
        label: lang === 'lo' ? u.nameLo || u.nameEn : u.nameEn || u.nameLo,
        activeCount: employees.filter(
          (e) => matchesDepartmentScope(e.departmentId, u.departmentId) && e.status === 'ACTIVE'
        ).length
      }))
      .sort((a, b) => a.code.localeCompare(b.code));
  }, [units, employees, selectedDepartment, lang]);

  const selectedLeaveTrendUnit = React.useMemo(
    () => leaveTrendUnitOptions.find((u) => matchesDepartmentScope(u.departmentId, leaveTrendDepartment)) || null,
    [leaveTrendUnitOptions, leaveTrendDepartment]
  );

  const filterByDept = <T extends { departmentId: string }>(arr: T[]) =>
    selectedDepartment === 'ALL' ? arr : arr.filter((i) => matchesDepartmentScope(i.departmentId, selectedDepartment));

  const scopedEmployees = filterByDept(employees);
  const activeEmployees = scopedEmployees.filter((e) => e.employmentStatus === 'ACTIVE' && e.status === 'ACTIVE');

  const todayIso = toVientianeDateIso(new Date()) || new Date().toISOString().slice(0, 10);
  const todayEvents = filterByDept(attendanceEvents).filter((e) => e.workDate === todayIso);
  const pendingLeaves = filterByDept(leaveRequests).filter((l) =>
    ['SUBMITTED', 'DEPARTMENT_REVIEW', 'HR_REVIEW'].includes(l.status)
  );
  const approvedLeaveCount = filterByDept(leaveRequests).filter((l) => l.status === 'APPROVED').length;

  const scopedPayroll = filterByDept(payrollRecords);
  const totalNetPayroll = profile.canViewSensitive
    ? scopedPayroll.reduce((acc, p) => acc + p.netSalaryLak, 0)
    : null;

  const scopedDocs = filterByDept(documents);
  const scopedPrs = filterByDept(purchaseRequests);
  const openPrTotal = scopedPrs
    .filter((p) => !['CLOSED', 'CANCELLED'].includes(p.status))
    .reduce((acc, p) => acc + p.estimatedTotalLak, 0);

  const scopedContracts = filterByDept(contracts);
  const activeContracts = scopedContracts.filter((c) => c.status === 'ACTIVE');

  const scopedAssets = filterByDept(assets);
  const scopedVehicles = filterByDept(vehicles);
  const availableVehicles = scopedVehicles.filter((v) => v.status === 'AVAILABLE');

  const kpiSparklines = React.useMemo(
    () =>
      buildExecutiveKpiSparklines({
        employees,
        attendanceEvents,
        leaveRequests,
        payrollRecords,
        documents,
        purchaseRequests,
        contracts,
        assets,
        vehicles,
        vehicleBookings,
        selectedDepartment,
        canViewSensitive: profile.canViewSensitive,
        lang,
        anchorDateIso: todayIso
      }),
    [
      employees,
      attendanceEvents,
      leaveRequests,
      payrollRecords,
      documents,
      purchaseRequests,
      contracts,
      assets,
      vehicles,
      vehicleBookings,
      selectedDepartment,
      profile.canViewSensitive,
      lang,
      todayIso
    ]
  );

  const deptChartData = React.useMemo(() => {
    return units.map((u) => {
      const count = employees.filter((e) => e.departmentId === u.departmentId && e.status === 'ACTIVE').length;
      return {
        code: u.code,
        name: lang === 'lo' ? u.nameLo : u.nameEn,
        employees: count
      };
    });
  }, [units, employees, lang]);

  const moduleCountChart = React.useMemo(() => {
    return [
      { name: lang === 'lo' ? 'ເອກະສານ' : 'Documents', value: scopedDocs.length },
      { name: lang === 'lo' ? 'ຈັດຊື້-ຈັດຈ້າງ' : 'Procurement', value: scopedPrs.length },
      { name: lang === 'lo' ? 'ສັນຍາ' : 'Contracts', value: scopedContracts.length },
      { name: lang === 'lo' ? 'ຊັບສິນ' : 'Assets', value: scopedAssets.length },
      { name: lang === 'lo' ? 'ພາຫະນະ' : 'Vehicles', value: scopedVehicles.length }
    ].filter((x) => x.value > 0);
  }, [scopedDocs.length, scopedPrs.length, scopedContracts.length, scopedAssets.length, scopedVehicles.length, lang]);

  const genderBreakdown = React.useMemo(() => {
    const male = scopedEmployees.filter((e) => e.gender === 'MALE').length;
    const female = scopedEmployees.filter((e) => e.gender === 'FEMALE').length;
    const other = scopedEmployees.filter((e) => e.gender === 'OTHER').length;
    const unspecified = scopedEmployees.length - male - female - other;
    return [
      { name: lang === 'lo' ? 'ຊາຍ' : 'Male', value: male },
      { name: lang === 'lo' ? 'ຍິງ' : 'Female', value: female },
      { name: lang === 'lo' ? 'ອື່ນໆ' : 'Other', value: other },
      { name: lang === 'lo' ? 'ຍັງບໍ່ໄດ້ລະບຸ' : 'Unspecified', value: unspecified }
    ].filter((x) => x.value > 0);
  }, [scopedEmployees, lang]);

  const ageAnalytics = React.useMemo(() => {
    const order = ['< 25', '25–34', '35–44', '45–54', '55+', lang === 'lo' ? 'ຍັງບໍ່ໄດ້ລະບຸ' : 'Unspecified'];
    const counts = new Map<string, number>();
    order.forEach((k) => counts.set(k, 0));
    let sumAge = 0;
    let knownAgeCount = 0;

    scopedEmployees.forEach((e) => {
      const age = computeAgeYears(e.birthDate, e.ageYears);
      if (age !== null) {
        sumAge += age;
        knownAgeCount += 1;
      }
      const bracket = getAgeBracket(age, lang);
      counts.set(bracket, (counts.get(bracket) || 0) + 1);
    });

    const data = order
      .map((bracket) => ({ bracket, employees: counts.get(bracket) || 0 }))
      .filter((row) => row.employees > 0);

    const avgAge = knownAgeCount > 0 ? Math.round((sumAge / knownAgeCount) * 10) / 10 : null;
    return { data, avgAge, knownAgeCount };
  }, [scopedEmployees, lang]);

  const educationChartData = React.useMemo(() => {
    const counts = new Map<string, number>();
    scopedEmployees.forEach((e) => {
      const cat = categorizeEducationLevel(e.educationLevel, e.generalEducation, lang);
      counts.set(cat, (counts.get(cat) || 0) + 1);
    });
    return Array.from(counts.entries())
      .map(([level, employees]) => ({ level, employees }))
      .sort((a, b) => b.employees - a.employees);
  }, [scopedEmployees, lang]);

  const scopeLabel = React.useMemo(() => {
    if (selectedDepartment === 'ALL') return t('common.allDepartments');
    const unit = units.find((u) => u.departmentId === selectedDepartment);
    return unit ? (lang === 'lo' ? unit.nameLo : unit.nameEn) : selectedDepartment;
  }, [selectedDepartment, units, lang, t]);

  const currentFiscalYear = React.useMemo(() => {
    try {
      const y = Number(
        new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Vientiane', year: 'numeric' }).format(new Date())
      );
      if (Number.isFinite(y) && y >= 2020) return y;
    } catch {
      // fallback below
    }
    return new Date().getFullYear();
  }, []);

  const exportDataset = React.useMemo<ExecutiveExportDataset>(() => {
    const kpiScorecards = buildKpiEvaluationScorecards({
      units,
      kpiEvaluations,
      selectedDepartment,
      finalApprovedOnly: false,
      includeUnratedUnits: true,
      lang
    });
    const kpiTrends = buildDepartmentalKpiTrends({
      units,
      kpiEvaluations,
      selectedDepartment,
      selectedYear: 'ALL',
      finalApprovedOnly: false,
      lang
    });
    const includePayrollInBudget = Boolean(profile.canViewSensitive);
    const includeCommittedInBudget = true;
    const budgetTracking = buildDepartmentBudgetTracking({
      units,
      departmentBudgets,
      purchaseRequests,
      contracts,
      businessTrips,
      trainingEnrollments,
      benefitRequests,
      assets,
      payrollRecords,
      canViewSensitive: profile.canViewSensitive,
      includePayroll: includePayrollInBudget,
      includeCommitted: includeCommittedInBudget,
      selectedDepartment,
      fiscalYear: currentFiscalYear,
      lang
    });

    return {
      organizationName: t('app.orgName'),
      scopeLabel,
      fiscalYear: currentFiscalYear,
      summary: {
        activeEmployees: activeEmployees.length,
        totalEmployees: scopedEmployees.length,
        todayAttendanceEvents: todayEvents.length,
        todayIso,
        pendingLeaves: pendingLeaves.length,
        approvedOtHours: 0,
        totalNetPayrollLak: totalNetPayroll,
        payrollRecordCount: scopedPayroll.length,
        scopedDocuments: scopedDocs.length,
        inReviewDocuments: scopedDocs.filter((d) => d.status === 'IN_REVIEW').length,
        openProcurementLak: openPrTotal,
        procurementCount: scopedPrs.length,
        activeContracts: activeContracts.length,
        totalContracts: scopedContracts.length,
        scopedAssets: scopedAssets.length,
        availableVehicles: availableVehicles.length,
        totalVehicles: scopedVehicles.length
      },
      workforceByDepartment: deptChartData,
      genderBreakdown,
      kpiScorecards,
      kpiTrends,
      budgetTracking,
      includePayrollInBudget,
      includeCommittedInBudget
    };
  }, [
    units,
    kpiEvaluations,
    selectedDepartment,
    lang,
    profile.canViewSensitive,
    departmentBudgets,
    purchaseRequests,
    contracts,
    businessTrips,
    trainingEnrollments,
    benefitRequests,
    assets,
    payrollRecords,
    currentFiscalYear,
    t,
    scopeLabel,
    activeEmployees.length,
    scopedEmployees.length,
    todayEvents.length,
    todayIso,
    pendingLeaves.length,
    totalNetPayroll,
    scopedPayroll.length,
    scopedDocs,
    openPrTotal,
    scopedPrs.length,
    activeContracts.length,
    scopedContracts.length,
    scopedAssets.length,
    availableVehicles.length,
    scopedVehicles.length,
    deptChartData,
    genderBreakdown
  ]);

  return (
    <>
      <div className="no-print space-y-6">
        <ModuleBanner
          tone="navy"
          icon={<LayoutDashboard className="w-5 h-5" />}
          title={t('modules.dashboard')}
          subtitle={`${t('app.orgName')} · ${scopeLabel}`}
          rightContent={
            <div className="flex flex-wrap items-center justify-end gap-2">
              <ExecutiveExportActions
                profile={profile}
                lang={lang}
                dataset={exportDataset}
                onOpenDeptPdf={() => setDeptPdfOpen(true)}
              />
              <div className="px-3 py-1.5 rounded-md bg-white/95 dark:bg-slate-900/95 border border-white/40 dark:border-slate-700 shadow-xs">
                <StatusBadge
                  status="ACTIVE"
                  label={`${translateRole(profile.roleTemplate, lang)} · ${units.find((u) => u.departmentId === profile.departmentId)?.code || formatDepartmentCode(profile.departmentId)}`}
                />
              </div>
            </div>
          }
        />

      {/* Primary KPI Grid — calculated dynamically from Firestore records with 7-day sparkline trends */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          tone="primary"
          icon={<Users className="w-4 h-4" />}
          title={lang === 'lo' ? 'ພະນັກງານທີ່ຍັງປະຈຳການ' : 'Active Employees'}
          value={activeEmployees.length}
          subtitle={`${scopedEmployees.length} ${lang === 'lo' ? 'ລາຍການທັງໝົດໃນຖານຂໍ້ມູນ' : 'total DB records'}`}
          sparkline={kpiSparklines.activeEmployees}
        />
        <KpiCard
          tone="success"
          icon={<Clock className="w-4 h-4" />}
          title={lang === 'lo' ? 'ລົງເວລາມື້ນີ້' : "Today's Attendance Events"}
          value={todayEvents.length}
          subtitle={todayIso}
          sparkline={kpiSparklines.attendance}
        />
        <KpiCard
          tone={pendingLeaves.length > 0 ? 'warning' : 'teal'}
          icon={<CalendarClock className="w-4 h-4" />}
          title={lang === 'lo' ? 'ຄຳຮ້ອງລາພັກລໍຖ້າອະນຸມັດ' : 'Pending Leave Approvals'}
          value={pendingLeaves.length}
          subtitle={`${approvedLeaveCount} ${lang === 'lo' ? 'ລາພັກທີ່ອະນຸມັດແລ້ວ' : 'approved leaves'}`}
          sparkline={{
            ...kpiSparklines.pendingLeaves,
            invertTrendColor: true
          }}
        />
        <KpiCard
          tone="indigo"
          icon={<Banknote className="w-4 h-4" />}
          title={lang === 'lo' ? 'ຍອດເງິນເດືອນສຸດທິ (ຕາມສິດ)' : 'Authorized Payroll Total'}
          value={profile.canViewSensitive ? formatCurrencyLak(totalNetPayroll, lang) : t('common.unauthorizedField')}
          subtitle={`${scopedPayroll.length} ${lang === 'lo' ? 'ລາຍການ' : 'records'}`}
          sparkline={
            kpiSparklines.payroll
              ? {
                  ...kpiSparklines.payroll,
                  valueFormatter: (v) => formatCurrencyLak(v, lang)
                }
              : null
          }
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          tone="info"
          icon={<FileText className="w-4 h-4" />}
          title={lang === 'lo' ? 'ເອກະສານໃນຂອບເຂດສິດ' : 'Scoped Documents'}
          value={scopedDocs.length}
          subtitle={`${scopedDocs.filter((d) => d.status === 'IN_REVIEW').length} ${lang === 'lo' ? 'ລໍຖ້າກວດສອບ' : 'in review'}`}
          sparkline={kpiSparklines.documents}
        />
        <KpiCard
          tone="warning"
          icon={<ShoppingCart className="w-4 h-4" />}
          title={lang === 'lo' ? 'ຄຳຮ້ອງຈັດຊື້ທີ່ເປີດຢູ່' : 'Open Procurement Total'}
          value={formatCurrencyLak(openPrTotal, lang)}
          subtitle={`${scopedPrs.length} ${lang === 'lo' ? 'ໃບສະເໜີຈັດຊື້' : 'PRs'}`}
          sparkline={{
            ...kpiSparklines.procurement,
            valueFormatter: (v) => formatCurrencyLak(v, lang)
          }}
        />
        <KpiCard
          tone="teal"
          icon={<FileSignature className="w-4 h-4" />}
          title={lang === 'lo' ? 'ສັນຍາທີ່ມີຜົນບັງຄັບໃຊ້' : 'Active Contracts'}
          value={activeContracts.length}
          subtitle={`${scopedContracts.length} ${lang === 'lo' ? 'ລາຍການທັງໝົດ' : 'total'}`}
          sparkline={kpiSparklines.contracts}
        />
        <KpiCard
          tone="indigo"
          icon={<Package className="w-4 h-4" />}
          title={lang === 'lo' ? 'ຊັບສິນ & ພາຫະນະພ້ອມໃຊ້' : 'Assets & Available Fleet'}
          value={`${scopedAssets.length} / ${availableVehicles.length}`}
          subtitle={`${scopedVehicles.length} ${lang === 'lo' ? 'ພາຫະນະທັງໝົດ' : 'total vehicles'}`}
          sparkline={kpiSparklines.assetsFleet}
        />
      </div>

      {/* Real-Time Remote Colleague Activity Volume & 24-Hour Frequency Summary */}
      <RemoteColleagueActivityCard
        currentUserUid={profile.uid}
        lang={lang}
        selectedDepartment={selectedDepartment}
        units={units}
        employees={employees}
        attendanceEvents={attendanceEvents}
        leaveRequests={leaveRequests}
        documents={documents}
        purchaseRequests={purchaseRequests}
        contracts={contracts}
        businessTrips={businessTrips}
        trainingEnrollments={trainingEnrollments}
        benefitRequests={benefitRequests}
        kpiEvaluations={kpiEvaluations}
        vehicleBookings={vehicleBookings}
      />

      {/* Departmental Breakdown Bar Chart: Staff Headcounts vs. Attendance Rates Across LHSE Divisions */}
      <DepartmentHeadcountAttendanceChart
        lang={lang}
        units={units}
        employees={employees}
        attendanceEvents={attendanceEvents}
        selectedDepartment={selectedDepartment}
      />

      {/* Weekly Attendance Heatmap Calendar View: Monitor Peak Absenteeism Days Across LHSE Offices */}
      <WeeklyAttendanceHeatmapCard
        lang={lang}
        units={units}
        offices={offices}
        employees={employees}
        attendanceEvents={attendanceEvents}
        leaveRequests={leaveRequests}
        holidays={holidays}
        selectedDepartment={selectedDepartment}
      />

      {/* Departmental Leave Utilization Trend Analysis Card + Instant Business Unit Filter */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg">
          <div className="flex flex-wrap items-center gap-2 min-w-0 text-xs">
            <Building2 className="w-4 h-4 text-[#0755AD] dark:text-sky-400 shrink-0" aria-hidden="true" />
            <label
              htmlFor="executive-leave-trend-department-filter"
              className="font-semibold text-[#0B2447] dark:text-slate-100 whitespace-nowrap"
            >
              {lang === 'lo' ? 'ກັ່ນຕອງໜ່ວຍງານສຳລັບແນວໂນ້ມການລາພັກ' : 'Business Unit Filter'}
            </label>
            <span aria-hidden="true" className="text-slate-300 dark:text-slate-600 hidden sm:inline">
              ·
            </span>
            <span className="text-slate-600 dark:text-slate-400 truncate font-mono-tabular">
              {leaveTrendDepartment === 'ALL'
                ? lang === 'lo'
                  ? `ກຳລັງສະແດງທຸກໜ່ວຍງານ (${leaveTrendUnitOptions.length} ພະແນກ)`
                  : `Showing all ${leaveTrendUnitOptions.length} business units`
                : selectedLeaveTrendUnit
                ? `${selectedLeaveTrendUnit.code} · ${selectedLeaveTrendUnit.label}`
                : formatDepartmentCode(leaveTrendDepartment)}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto">
            <select
              id="executive-leave-trend-department-filter"
              aria-label={lang === 'lo' ? 'ເລືອກພະແນກ / ໜ່ວຍງານສຳລັບກຣາຟແນວໂນ້ມການລາພັກ' : 'Filter leave trend chart by business unit'}
              value={leaveTrendDepartment}
              onChange={(e) => setLeaveTrendDepartment(e.target.value)}
              className="h-10 flex-1 sm:flex-initial sm:min-w-[260px] max-w-full px-3 text-xs font-semibold rounded-md bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 cursor-pointer transition-colors hover:border-slate-400 dark:hover:border-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0755AD]"
            >
              {selectedDepartment === 'ALL' && (
                <option value="ALL">
                  {lang === 'lo'
                    ? `ທຸກພະແນກ / ໜ່ວຍງານ (${leaveTrendUnitOptions.length})`
                    : `All Business Units (${leaveTrendUnitOptions.length})`}
                </option>
              )}
              {leaveTrendUnitOptions.map((unit) => (
                <option key={unit.departmentId} value={unit.departmentId}>
                  {`${unit.code} — ${unit.label} (${unit.activeCount})`}
                </option>
              ))}
            </select>

            {selectedDepartment === 'ALL' && leaveTrendDepartment !== 'ALL' && (
              <button
                type="button"
                onClick={() => setLeaveTrendDepartment('ALL')}
                className="h-10 px-3 inline-flex items-center gap-1.5 text-xs font-semibold rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0755AD]"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{lang === 'lo' ? 'ທຸກພະແນກ' : 'All Units'}</span>
              </button>
            )}
          </div>
        </div>

        <DepartmentLeaveUtilizationTrendCard
          lang={lang}
          units={units}
          employees={employees}
          leaveTypes={leaveTypes}
          leaveRequests={leaveRequests}
          leaveBalances={leaveBalances}
          selectedDepartment={leaveTrendDepartment}
        />
      </div>

      {/* Departmental Budget vs. Actual Expenditure Tracking (Recharts) */}
      <DepartmentBudgetChart
        profile={profile}
        lang={lang}
        units={units}
        departmentBudgets={departmentBudgets}
        purchaseRequests={purchaseRequests}
        contracts={contracts}
        businessTrips={businessTrips}
        trainingEnrollments={trainingEnrollments}
        benefitRequests={benefitRequests}
        assets={assets}
        payrollRecords={payrollRecords}
        selectedDepartment={selectedDepartment}
      />

      {/* Departmental KPI Performance Ranking Leaderboard */}
      <DepartmentKpiLeaderboardCard
        lang={lang}
        units={units}
        offices={offices}
        employees={employees}
        kpiEvaluations={kpiEvaluations}
        selectedDepartment={selectedDepartment}
      />

      {/* Animated KPI Evaluation Scorecards with Smooth Fill Bars & Glowing Status Indicators */}
      <KpiEvaluationScorecards
        lang={lang}
        units={units}
        kpiEvaluations={kpiEvaluations}
        selectedDepartment={selectedDepartment}
      />

      {/* Historical Quarterly KPI Performance Trends (Recharts) */}
      <DepartmentKpiTrendChart
        lang={lang}
        units={units}
        kpiEvaluations={kpiEvaluations}
        selectedDepartment={selectedDepartment}
      />

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ChartCard
          accent="blue"
          icon={<Building2 className="w-4 h-4" />}
          title={lang === 'lo' ? 'ການກະຈາຍພະນັກງານຕາມໜ່ວຍງານ (ຈາກຖານຂໍ້ມູນຈິງ)' : 'Employee Distribution by Unit (Live DB)'}
          subtitle={lang === 'lo' ? 'ຄຳນວນຈາກທະບຽນພະນັກງານທີ່ບັນທຶກແລ້ວ (ບໍ່ໄດ້ກຳນົດຄ່າຕາຍຕົວ)' : 'Computed dynamically from approved Firestore employee records'}
        >
          {deptChartData.every((d) => d.employees === 0) ? (
            <div className="h-60 flex items-center justify-center text-xs text-slate-700 dark:text-slate-300">
              {t('common.noData')}
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={deptChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="code" tick={{ fontSize: 12 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Bar dataKey="employees" name={lang === 'lo' ? 'ພະນັກງານ' : 'Employees'} radius={[5, 5, 0, 0]}>
                    {deptChartData.map((entry, idx) => (
                      <Cell key={entry.code} fill={LHSE_CHART_COLORS[idx % LHSE_CHART_COLORS.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </ChartCard>

        <ChartCard
          accent="emerald"
          icon={<Layers className="w-4 h-4" />}
          title={lang === 'lo' ? 'ສັດສ່ວນຂໍ້ມູນປະຕິບັດງານຕາມໂມດູນ' : 'Operational Records Across Modules'}
          subtitle={lang === 'lo' ? 'ສະແດງຂໍ້ມູນຈິງຕາມຈຳນວນລາຍການໃນແຕ່ລະໂມດູນ' : 'Displays live operational counts across enterprise modules'}
        >
          {moduleCountChart.length === 0 ? (
            <div className="h-60 flex items-center justify-center text-xs text-slate-700 dark:text-slate-300">
              {t('common.noData')}
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={moduleCountChart} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={85} label>
                    {moduleCountChart.map((entry, idx) => (
                      <Cell key={entry.name} fill={LHSE_CHART_COLORS[idx % LHSE_CHART_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </ChartCard>
      </div>

      {/* Live DB Demographics & Education Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <ChartCard
          accent="indigo"
          icon={<UsersRound className="w-4 h-4" />}
          title={lang === 'lo' ? 'ສັດສ່ວນພະນັກງານຕາມເພດ (ຈາກຖານຂໍ້ມູນຈິງ)' : 'Gender Distribution (Live DB)'}
          subtitle={
            scopedEmployees.length === 0
              ? t('common.noData')
              : `${lang === 'lo' ? 'ຊາຍ' : 'Male'}: ${scopedEmployees.filter((e) => e.gender === 'MALE').length} · ${lang === 'lo' ? 'ຍິງ' : 'Female'}: ${scopedEmployees.filter((e) => e.gender === 'FEMALE').length}`
          }
        >
          {genderBreakdown.length === 0 ? (
            <div className="h-60 flex items-center justify-center text-xs text-slate-700 dark:text-slate-300">
              {t('common.noData')}
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={genderBreakdown} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={80} label>
                    {genderBreakdown.map((entry, idx) => (
                      <Cell key={entry.name} fill={LHSE_CHART_COLORS[idx % LHSE_CHART_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </ChartCard>

        <ChartCard
          accent="teal"
          icon={<CalendarClock className="w-4 h-4" />}
          title={lang === 'lo' ? 'ການກະຈາຍຕາມຊ່ວງອາຍຸ (ຈາກຖານຂໍ້ມູນຈິງ)' : 'Age Distribution (Live DB)'}
          subtitle={
            ageAnalytics.avgAge !== null
              ? `${lang === 'lo' ? 'ອາຍຸສະເລ່ຍ' : 'Avg Age'}: ${ageAnalytics.avgAge} ${lang === 'lo' ? 'ປີ' : 'yrs'} (${ageAnalytics.knownAgeCount}/${scopedEmployees.length})`
              : lang === 'lo'
              ? 'ຄຳນວນຈາກວັນເດືອນປີເກີດ/ອາຍຸໃນຖານຂໍ້ມູນຈິງ'
              : 'Computed live from database birth dates'
          }
        >
          {ageAnalytics.data.length === 0 ? (
            <div className="h-60 flex items-center justify-center text-xs text-slate-700 dark:text-slate-300">
              {t('common.noData')}
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={ageAnalytics.data}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="bracket" tick={{ fontSize: 12 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Bar dataKey="employees" name={lang === 'lo' ? 'ພະນັກງານ' : 'Employees'} radius={[5, 5, 0, 0]}>
                    {ageAnalytics.data.map((entry, idx) => (
                      <Cell key={entry.bracket} fill={LHSE_CHART_COLORS[(idx + 2) % LHSE_CHART_COLORS.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </ChartCard>

        <ChartCard
          accent="amber"
          icon={<GraduationCap className="w-4 h-4" />}
          title={lang === 'lo' ? 'ລະດັບການສຶກສາ (ຈາກຖານຂໍ້ມູນຈິງ)' : 'Education Level (Live DB)'}
          subtitle={lang === 'lo' ? 'ສະຫຼຸບຈາກທະບຽນພະນັກງານໃນຖານຂໍ້ມູນຈິງ' : 'Aggregated from live Firestore employee records'}
        >
          {educationChartData.length === 0 ? (
            <div className="h-60 flex items-center justify-center text-xs text-slate-700 dark:text-slate-300">
              {t('common.noData')}
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={educationChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="level" tick={{ fontSize: 12 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Bar dataKey="employees" name={lang === 'lo' ? 'ພະນັກງານ' : 'Employees'} radius={[5, 5, 0, 0]}>
                    {educationChartData.map((entry, idx) => (
                      <Cell key={entry.level} fill={LHSE_CHART_COLORS[(idx + 1) % LHSE_CHART_COLORS.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </ChartCard>
      </div>

      {/* Real-Time Biometric Attendance Sync Monitor Widget */}
      <BiometricSyncMonitorWidget
        profile={profile}
        lang={lang}
        devices={devices}
        deviceSyncLogs={deviceSyncLogs}
        attendanceEvents={attendanceEvents}
        employees={employees}
        canManageHr={['SUPER_ADMIN', 'HR_ADMIN', 'DEPARTMENT_ADMIN'].includes(profile.roleTemplate)}
        compact
        onOpenFullLogs={onOpenAttendanceMonitor}
      />
      </div>

      <ExecutivePrintableReport profile={profile} lang={lang} dataset={exportDataset} />

      <DepartmentSummaryPdfModal
        open={deptPdfOpen}
        onClose={() => setDeptPdfOpen(false)}
        profile={profile}
        lang={lang}
        initialDepartmentId={selectedDepartment}
        units={units}
        employees={employees}
        attendanceEvents={attendanceEvents}
        leaveRequests={leaveRequests}
        payrollRecords={payrollRecords}
        kpiEvaluations={kpiEvaluations}
        documents={documents}
        purchaseRequests={purchaseRequests}
        contracts={contracts}
        assets={assets}
        vehicles={vehicles}
        departmentBudgets={departmentBudgets}
        businessTrips={businessTrips}
        trainingEnrollments={trainingEnrollments}
        benefitRequests={benefitRequests}
      />
    </>
  );
};
