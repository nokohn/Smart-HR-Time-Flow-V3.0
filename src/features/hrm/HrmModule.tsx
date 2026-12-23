import React from 'react';
import { useTranslation } from 'react-i18next';
import { Users, Clock, CalendarClock, Banknote, BarChart3, Award, ChevronRight } from 'lucide-react';
import { Button, KpiCard, LoadingSkeleton, ModuleBanner, StatusBadge } from '../../components/ui';
import {
  ModuleBarChartCard,
  ModulePieChartCard,
  aggregateCounts
} from '../../components/charts/ModuleAnalyticsSection';
import { BiometricSyncMonitorWidget } from '../../components/charts/BiometricSyncMonitorWidget';
import { LivePulseBeacon } from '../../components/hrm/LiveAttendanceBadge';
import { buildLiveAttendanceRosterSummary } from '../../utils/liveAttendanceStatus';

const OrganizationModule = React.lazy(() =>
  import('../organization/OrganizationModule').then((m) => ({ default: m.OrganizationModule }))
);
const DataImportCenter = React.lazy(() =>
  import('../imports/DataImportCenter').then((m) => ({ default: m.DataImportCenter }))
);
const EmployeeLifecycleModule = React.lazy(() =>
  import('./EmployeeLifecycleModule').then((m) => ({ default: m.EmployeeLifecycleModule }))
);
const EmployeePersonalProfileModule = React.lazy(() =>
  import('../personal/EmployeePersonalProfileModule').then((m) => ({
    default: m.EmployeePersonalProfileModule
  }))
);
const AttendanceTimeModule = React.lazy(() =>
  import('./AttendanceTimeModule').then((m) => ({ default: m.AttendanceTimeModule }))
);
const PayrollKpiTrainingTravelModule = React.lazy(() =>
  import('./PayrollKpiTrainingTravelModule').then((m) => ({
    default: m.PayrollKpiTrainingTravelModule
  }))
);
import { exportRowsToCsv, formatDepartmentCode } from '../../services/firestoreService';
import { formatCurrencyLak } from '../../utils/laoLabels';
import { categorizeEducationLevel, computeAgeYears, formatGenderLabel } from '../../utils/demographics';
import { HRM_SUBMODULE_ICONS } from '../../config/moduleIcons';
import { filterRecordsByDepartment } from '../../utils/departmentScope';
import type {
  AttendanceCorrectionRecord,
  AttendanceDeviceRecord,
  AttendanceEventRecord,
  BenefitRequestRecord,
  BusinessTripRecord,
  DeviceSyncLogRecord,
  EmployeeAppointment,
  EmployeeKpiTargetRecord,
  EmployeePersonalProfileRecord,
  EmployeeRecord,
  EmployeeSkillRecord,
  EmployeeStatusHistory,
  EmployeeTransfer,
  EmploymentContract,
  GeofenceRecord,
  HolidayRecord,
  HrmSubmoduleId,
  ImportJobRecord,
  JobPosition,
  KpiEvaluationRecord,
  KpiProgressCheckinRecord,
  KpiWeightConfigRecord,
  LanguageCode,
  LeaveBalanceRecord,
  LeaveRequestRecord,
  LeaveTypeRecord,
  MainModuleId,
  OfficeRecord,
  OrganizationalUnit,
  PayrollPolicyRecord,
  PayrollRecordItem,
  ReportingRelationship,
  ShiftTemplateRecord,
  SystemSettingRecord,
  TrainingEnrollmentRecord,
  UserProfile
} from '../../types/enterprise';

export const HrmModule: React.FC<{
  subRoute: HrmSubmoduleId;
  onNavigateHrm: (sub: HrmSubmoduleId) => void;
  onNavigate?: (mod: MainModuleId, hrmSub?: HrmSubmoduleId) => void;
  profile: UserProfile;
  lang: LanguageCode;
  selectedDepartment: string;
  units: OrganizationalUnit[];
  offices: OfficeRecord[];
  positions: JobPosition[];
  relationships: ReportingRelationship[];
  employees: EmployeeRecord[];
  personalProfiles?: EmployeePersonalProfileRecord[];
  importJobs: ImportJobRecord[];
  employmentContracts: EmploymentContract[];
  transfers: EmployeeTransfer[];
  appointments: EmployeeAppointment[];
  statusHistory: EmployeeStatusHistory[];
  attendanceEvents: AttendanceEventRecord[];
  corrections: AttendanceCorrectionRecord[];
  devices: AttendanceDeviceRecord[];
  deviceSyncLogs: DeviceSyncLogRecord[];
  geofences: GeofenceRecord[];
  shifts: ShiftTemplateRecord[];
  holidays: HolidayRecord[];
  leaveTypes: LeaveTypeRecord[];
  leaveRequests: LeaveRequestRecord[];
  leaveBalances: LeaveBalanceRecord[];
  payrollPolicies: PayrollPolicyRecord[];
  payrollRecords: PayrollRecordItem[];
  kpiEvaluations: KpiEvaluationRecord[];
  kpiWeightConfigs: KpiWeightConfigRecord[];
  employeeKpiTargets?: EmployeeKpiTargetRecord[];
  kpiCheckins?: KpiProgressCheckinRecord[];
  systemSettings?: SystemSettingRecord[];
  trainingEnrollments: TrainingEnrollmentRecord[];
  employeeSkills?: EmployeeSkillRecord[];
  benefitRequests: BenefitRequestRecord[];
  businessTrips: BusinessTripRecord[];
  initialRegistryFocus?: { employeeId?: string; employeeCode?: string; nonce: number } | null;
}> = (props) => {
  const { t } = useTranslation();
  const { subRoute, onNavigateHrm, profile, lang, selectedDepartment, employees, attendanceEvents, leaveRequests, payrollRecords, kpiEvaluations } = props;
  const [focusedPersonalEmployeeId, setFocusedPersonalEmployeeId] = React.useState<string | undefined>(undefined);
  const [focusedRegistry, setFocusedRegistry] = React.useState<{
    employeeId?: string;
    employeeCode?: string;
    nonce: number;
  } | null>(null);

  const effectiveRegistryFocus = React.useMemo(() => {
    if (!focusedRegistry) return props.initialRegistryFocus || null;
    if (!props.initialRegistryFocus) return focusedRegistry;
    return focusedRegistry.nonce >= props.initialRegistryFocus.nonce
      ? focusedRegistry
      : props.initialRegistryFocus;
  }, [focusedRegistry, props.initialRegistryFocus]);

  const scopedEmployees = React.useMemo(
    () => filterRecordsByDepartment(employees, selectedDepartment),
    [employees, selectedDepartment]
  );
  const scopedPayrollRecords = React.useMemo(
    () => filterRecordsByDepartment(payrollRecords, selectedDepartment),
    [payrollRecords, selectedDepartment]
  );
  const scopedKpiEvaluations = React.useMemo(
    () => filterRecordsByDepartment(kpiEvaluations, selectedDepartment),
    [kpiEvaluations, selectedDepartment]
  );
  const scopedEmploymentContracts = React.useMemo(
    () => filterRecordsByDepartment(props.employmentContracts, selectedDepartment),
    [props.employmentContracts, selectedDepartment]
  );
  const scopedUnits = React.useMemo(
    () => filterRecordsByDepartment(props.units, selectedDepartment),
    [props.units, selectedDepartment]
  );

  const renderLazySubmodule = (node: React.ReactNode) => (
    <React.Suspense fallback={<LoadingSkeleton rows={6} />}>{node}</React.Suspense>
  );

  if (subRoute === 'departments' || subRoute === 'org-chart' || subRoute === 'positions') {
    return renderLazySubmodule(
      <OrganizationModule
        profile={profile}
        lang={lang}
        units={props.units}
        offices={props.offices}
        positions={props.positions}
        relationships={props.relationships}
        employees={employees}
        initialTab={subRoute}
        selectedDepartment={selectedDepartment}
      />
    );
  }

  if (subRoute === 'employee-import') {
    return renderLazySubmodule(
      <DataImportCenter
        profile={profile}
        lang={lang}
        existingEmployees={employees}
        importJobs={props.importJobs}
        selectedDepartment={selectedDepartment}
      />
    );
  }

  if (subRoute === 'personal-profile') {
    return renderLazySubmodule(
      <EmployeePersonalProfileModule
        profile={profile}
        lang={lang}
        selectedDepartment={selectedDepartment}
        initialEmployeeId={focusedPersonalEmployeeId}
        onOpenEmployeeRegistry={(employeeId, employeeCode) => {
          setFocusedRegistry({ employeeId, employeeCode, nonce: Date.now() });
          onNavigateHrm('employees');
        }}
        onNavigate={(mod, sub) => {
          if (props.onNavigate) {
            props.onNavigate(mod, sub);
          } else if (mod === 'hrm' && sub) {
            onNavigateHrm(sub);
          }
        }}
        units={props.units}
        offices={props.offices}
        positions={props.positions}
        employees={employees}
        personalProfiles={props.personalProfiles || []}
        employmentContracts={props.employmentContracts}
        transfers={props.transfers}
        appointments={props.appointments}
        statusHistory={props.statusHistory}
        employeeSkills={props.employeeSkills || []}
        trainingEnrollments={props.trainingEnrollments}
        leaveTypes={props.leaveTypes}
        leaveBalances={props.leaveBalances}
        leaveRequests={leaveRequests}
        kpiEvaluations={kpiEvaluations}
        employeeKpiTargets={props.employeeKpiTargets || []}
        attendanceEvents={attendanceEvents}
      />
    );
  }

  if (subRoute === 'employees' || subRoute === 'employment-contracts' || subRoute === 'transfers-appointments') {
    return renderLazySubmodule(
      <EmployeeLifecycleModule
        subTab={subRoute}
        profile={profile}
        lang={lang}
        units={props.units}
        positions={props.positions}
        employees={employees}
        contracts={props.employmentContracts}
        transfers={props.transfers}
        appointments={props.appointments}
        statusHistory={props.statusHistory}
        attendanceEvents={attendanceEvents}
        leaveRequests={leaveRequests}
        payrollRecords={payrollRecords}
        kpiEvaluations={kpiEvaluations}
        kpiWeightConfigs={props.kpiWeightConfigs || []}
        employeeKpiTargets={props.employeeKpiTargets || []}
        trainingEnrollments={props.trainingEnrollments}
        employeeSkills={props.employeeSkills || []}
        benefitRequests={props.benefitRequests}
        selectedDepartment={props.selectedDepartment}
        initialEmployeeId={effectiveRegistryFocus?.employeeId}
        initialEmployeeCode={effectiveRegistryFocus?.employeeCode}
        focusNonce={effectiveRegistryFocus?.nonce}
        onOpenPersonalProfile={(empId) => {
          setFocusedPersonalEmployeeId(empId);
          onNavigateHrm('personal-profile');
        }}
      />
    );
  }

  if (subRoute === 'attendance' || subRoute === 'work-shifts' || subRoute === 'holidays' || subRoute === 'leave') {
    return renderLazySubmodule(
      <AttendanceTimeModule
        subTab={subRoute}
        profile={profile}
        lang={lang}
        units={props.units}
        relationships={props.relationships}
        selectedDepartment={props.selectedDepartment}
        employees={employees}
        attendanceEvents={attendanceEvents}
        corrections={props.corrections}
        devices={props.devices}
        deviceSyncLogs={props.deviceSyncLogs}
        geofences={props.geofences}
        shifts={props.shifts}
        holidays={props.holidays}
        leaveTypes={props.leaveTypes}
        leaveRequests={leaveRequests}
        leaveBalances={props.leaveBalances}
      />
    );
  }

  if (subRoute === 'payroll' || subRoute === 'payslips' || subRoute === 'kpi' || subRoute === 'training' || subRoute === 'welfare' || subRoute === 'business-travel') {
    return renderLazySubmodule(
      <PayrollKpiTrainingTravelModule
        subTab={subRoute}
        profile={profile}
        lang={lang}
        units={props.units}
        selectedDepartment={props.selectedDepartment}
        employees={employees}
        employmentContracts={props.employmentContracts}
        payrollPolicies={props.payrollPolicies}
        payrollRecords={payrollRecords}
        kpiEvaluations={kpiEvaluations}
        kpiWeightConfigs={props.kpiWeightConfigs}
        employeeKpiTargets={props.employeeKpiTargets || []}
        kpiCheckins={props.kpiCheckins || []}
        systemSettings={props.systemSettings || []}
        trainingEnrollments={props.trainingEnrollments}
        benefitRequests={props.benefitRequests}
        businessTrips={props.businessTrips}
      />
    );
  }

  if (subRoute === 'hrm-reports') {
    const eduData = aggregateCounts(scopedEmployees, (e) => categorizeEducationLevel(e.educationLevel, e.generalEducation, lang));
    const attMethodData = aggregateCounts(attendanceEvents, (a) => a.sourceMethod);

    return (
      <div className="space-y-6">
        <ModuleBanner
          tone="teal"
          icon={<BarChart3 className="w-5 h-5" />}
          title={t('hrmSub.hrm-reports')}
          subtitle={
            lang === 'lo'
              ? 'ສົ່ງອອກລາຍງານ CSV ຕາມຂອບເຂດສິດພະແນກທີ່ໄດ້ຮັບອະນຸຍາດ'
              : 'Formula-safe UTF-8 CSV exports scoped to authorized department access'
          }
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <KpiCard tone="primary" icon={<Users className="w-4 h-4" />} title={lang === 'lo' ? 'ພະນັກງານໃນຂອບເຂດ' : 'Scoped Employees'} value={scopedEmployees.length} />
          <KpiCard tone="success" icon={<Clock className="w-4 h-4" />} title={lang === 'lo' ? 'ບັນທຶກເຂົ້າ-ອອກວຽກ' : 'Attendance Logs'} value={attendanceEvents.length} />
          <KpiCard tone="warning" icon={<CalendarClock className="w-4 h-4" />} title={lang === 'lo' ? 'ຄຳຮ້ອງລາພັກ' : 'Leave Requests'} value={leaveRequests.length} />
          <KpiCard tone="indigo" icon={<Award className="w-4 h-4" />} title={lang === 'lo' ? 'ການປະເມີນຜົນງານ' : 'KPI Evaluations'} value={scopedKpiEvaluations.length} />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <ModuleBarChartCard
            accent="blue"
            title={lang === 'lo' ? 'ລະດັບການສຶກສາພະນັກງານ' : 'Employee Education Breakdown'}
            subtitle={lang === 'lo' ? 'ຈາກຖານຂໍ້ມູນຈິງ' : 'Live DB records'}
            data={eduData}
          />
          <ModulePieChartCard
            accent="teal"
            title={lang === 'lo' ? 'ສັດສ່ວນການລົງເວລາຕາມຊ່ອງທາງ' : 'Attendance Events by Method'}
            subtitle={lang === 'lo' ? 'ເວັບໄຊ / QR / GPS / USB / ເຄື່ອງສະແກນ' : 'Real-time method mix'}
            data={attMethodData}
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="p-4 bg-gradient-to-br from-blue-50/60 to-white dark:from-blue-950/30 dark:to-slate-900 border border-blue-200 dark:border-blue-800/60 rounded-lg space-y-3">
            <div className="flex items-center gap-2.5">
              <span className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#0755AD] to-[#2196D3] text-white flex items-center justify-center shrink-0 shadow-xs">
                <Users className="w-4 h-4" />
              </span>
              <h3 className="text-sm font-semibold text-[#0B2447] dark:text-slate-100">
                {lang === 'lo' ? 'ລາຍງານຈຳນວນພະນັກງານ' : 'Headcount Report'}
              </h3>
            </div>
            <p className="text-xs text-slate-700 dark:text-slate-300">
              {scopedEmployees.length} {lang === 'lo' ? 'ພະນັກງານໃນຂອບເຂດ' : 'scoped employees'}
            </p>
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                exportRowsToCsv(
                  'lhse-hrm-headcount.csv',
                  ['EmployeeCode', 'FullNameLo', 'Gender', 'BirthDate', 'Age', 'EducationLevel', 'GeneralEducation', 'DepartmentId', 'Status'],
                  scopedEmployees.map((e) => [
                    e.employeeCode,
                    e.fullNameLo,
                    formatGenderLabel(e.gender, lang),
                    e.birthDate || '',
                    computeAgeYears(e.birthDate, e.ageYears) ?? '',
                    e.educationLevel || '',
                    e.generalEducation || '',
                    formatDepartmentCode(e.departmentId),
                    e.employmentStatus
                  ])
                )
              }
            >
              {lang === 'lo' ? 'ສົ່ງອອກລາຍງານພະນັກງານ (CSV)' : 'Export Headcount CSV'}
            </Button>
          </div>
          <div className="p-4 bg-gradient-to-br from-emerald-50/60 to-white dark:from-emerald-950/30 dark:to-slate-900 border border-emerald-200 dark:border-emerald-800/60 rounded-lg space-y-3">
            <div className="flex items-center gap-2.5">
              <span className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#0F5C44] to-[#15966B] text-white flex items-center justify-center shrink-0 shadow-xs">
                <Clock className="w-4 h-4" />
              </span>
              <h3 className="text-sm font-semibold text-[#0B2447] dark:text-slate-100">
                {lang === 'lo' ? 'ສະຫຼຸບການລົງເວລາ & ການລາພັກ' : 'Attendance & Leave Summary'}
              </h3>
            </div>
            <p className="text-xs text-slate-700 dark:text-slate-300">
              {attendanceEvents.length} {lang === 'lo' ? 'ລາຍການລົງເວລາ' : 'events'} · {leaveRequests.length}{' '}
              {lang === 'lo' ? 'ຄຳຮ້ອງລາພັກ' : 'leave requests'}
            </p>
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                exportRowsToCsv(
                  'lhse-hrm-attendance.csv',
                  ['WorkDate', 'EmployeeId', 'EventType', 'Method', 'Status'],
                  attendanceEvents.map((a) => [a.workDate, a.employeeId, a.eventType, a.sourceMethod, a.attendanceStatus])
                )
              }
            >
              {lang === 'lo' ? 'ສົ່ງອອກລາຍງານການລົງເວລາ (CSV)' : 'Export Attendance CSV'}
            </Button>
          </div>
          <div className="p-4 bg-gradient-to-br from-indigo-50/60 to-white dark:from-indigo-950/30 dark:to-slate-900 border border-indigo-200 dark:border-indigo-800/60 rounded-lg space-y-3">
            <div className="flex items-center gap-2.5">
              <span className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#3730A3] to-[#6366F1] text-white flex items-center justify-center shrink-0 shadow-xs">
                <Banknote className="w-4 h-4" />
              </span>
              <h3 className="text-sm font-semibold text-[#0B2447] dark:text-slate-100">
                {lang === 'lo' ? 'ສະຫຼຸບເງິນເດືອນຕາມສິດ' : 'Authorized Payroll Summary'}
              </h3>
            </div>
            <p className="text-xs text-slate-700 dark:text-slate-300">
              {profile.canViewSensitive
                ? `${scopedPayrollRecords.length} ${lang === 'lo' ? 'ລາຍການ' : 'records'}`
                : t('common.unauthorizedField')}
            </p>
            <Button
              size="sm"
              variant="outline"
              disabled={!profile.canViewSensitive}
              onClick={() =>
                exportRowsToCsv(
                  'lhse-hrm-payroll.csv',
                  ['Period', 'EmployeeId', 'GrossLAK', 'NetLAK', 'Status'],
                  scopedPayrollRecords.map((p) => [p.periodCode, p.employeeId, p.grossEarningsLak, p.netSalaryLak, p.status])
                )
              }
            >
              {lang === 'lo' ? 'ສົ່ງອອກລາຍງານເງິນເດືອນ (CSV)' : 'Export Payroll CSV'}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  // Default: 'hr-overview'
  const totalAuthorizedNet = profile.canViewSensitive
    ? formatCurrencyLak(scopedPayrollRecords.reduce((acc, p) => acc + p.netSalaryLak, 0), lang)
    : t('common.unauthorizedField');

  const deptDistribution = aggregateCounts(scopedEmployees, (e) => formatDepartmentCode(e.departmentId));
  const leaveStatusData = aggregateCounts(leaveRequests, (l) => l.status);

  const quickTiles: Array<{ sub: HrmSubmoduleId; count: number }> = [
    { sub: 'employees', count: scopedEmployees.length },
    { sub: 'departments', count: scopedUnits.length },
    { sub: 'employment-contracts', count: scopedEmploymentContracts.length },
    { sub: 'transfers-appointments', count: props.transfers.length + props.appointments.length },
    { sub: 'attendance', count: attendanceEvents.length },
    { sub: 'work-shifts', count: props.shifts.length },
    { sub: 'holidays', count: props.holidays.length },
    { sub: 'leave', count: leaveRequests.length },
    { sub: 'payroll', count: scopedPayrollRecords.length },
    { sub: 'kpi', count: scopedKpiEvaluations.length },
    { sub: 'training', count: props.trainingEnrollments.length },
    { sub: 'welfare', count: props.benefitRequests.length },
    { sub: 'business-travel', count: props.businessTrips.length }
  ];

  const liveRoster = buildLiveAttendanceRosterSummary(scopedEmployees, attendanceEvents, Date.now(), lang);

  return (
    <div className="space-y-6">
      <ModuleBanner
        tone="blue"
        icon={<Users className="w-5 h-5" />}
        title={t('hrmSub.hr-overview')}
        subtitle={
          lang === 'lo'
            ? 'ສູນກາງບໍລິຫານຊັບພະຍາກອນມະນຸດ ແລະ ການຄຸ້ມຄອງເວລາເຮັດວຽກ'
            : 'LHSE Human Resource & Time Management Hub'
        }
        rightContent={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigateHrm('attendance')}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-md bg-white/95 dark:bg-slate-900/95 border border-white/40 dark:border-slate-700 shadow-xs text-xs font-semibold text-[#0D7A56] dark:text-emerald-300 hover:bg-white dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
            >
              <LivePulseBeacon
                tone={liveRoster.activeOnDutyCount > 0 ? 'emerald' : 'slate'}
                pulse={liveRoster.activeOnDutyCount > 0}
              />
              <span className="font-mono-tabular">
                {lang === 'lo'
                  ? `ກຳລັງເຮັດວຽກ ${liveRoster.activeOnDutyCount} ຄົນ (ສົດ)`
                  : `${liveRoster.activeOnDutyCount} On Shift · Live`}
              </span>
            </button>
            <div className="px-3 py-1.5 rounded-md bg-white/95 dark:bg-slate-900/95 border border-white/40 dark:border-slate-700 shadow-xs">
              <StatusBadge
                status="ACTIVE"
                label={
                  lang === 'lo'
                    ? `ພະນັກງານໃນຂອບເຂດ ${employees.length} ຄົນ`
                    : `${employees.length} Scoped Employees`
                }
              />
            </div>
          </div>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard tone="primary" icon={<Users className="w-4 h-4" />} title={lang === 'lo' ? 'ພະນັກງານໃນຂອບເຂດ' : 'Scoped Employees'} value={employees.length} />
        <KpiCard tone="success" icon={<Clock className="w-4 h-4" />} title={lang === 'lo' ? 'ບັນທຶກເວລາເຮັດວຽກ' : 'Attendance Logs'} value={attendanceEvents.length} />
        <KpiCard tone="warning" icon={<CalendarClock className="w-4 h-4" />} title={lang === 'lo' ? 'ຄຳຮ້ອງລາພັກ' : 'Leave Requests'} value={leaveRequests.length} />
        <KpiCard tone="indigo" icon={<Banknote className="w-4 h-4" />} title={lang === 'lo' ? 'ເງິນເດືອນສຸດທິ (ຕາມສິດ)' : 'Authorized Net Payroll'} value={totalAuthorizedNet} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ModuleBarChartCard
          accent="blue"
          title={lang === 'lo' ? 'ພະນັກງານຕາມພະແນກ (ຈາກຖານຂໍ້ມູນຈິງ)' : 'Scoped Employees by Department'}
          subtitle={lang === 'lo' ? 'ນັບຈາກຖານຂໍ້ມູນຈິງ' : 'Live DB counts'}
          data={deptDistribution}
        />
        <ModulePieChartCard
          accent="emerald"
          title={lang === 'lo' ? 'ສະຖານະຄຳຮ້ອງລາພັກ' : 'Leave Requests by Status'}
          subtitle={lang === 'lo' ? 'ສະແດງສະຖານະຕາມຂໍ້ມູນຈິງໃນລະບົບ' : 'Live workflow breakdown'}
          data={leaveStatusData}
        />
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
        {quickTiles.map((tile) => {
          const meta = HRM_SUBMODULE_ICONS[tile.sub];
          const IconComp = meta.icon;
          return (
            <button
              key={tile.sub}
              type="button"
              onClick={() => onNavigateHrm(tile.sub)}
              className={`group text-left border rounded-lg p-4 transition-all flex items-center justify-between gap-3 cursor-pointer ${meta.cardSurface}`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${meta.surfaceBadge}`}>
                  <IconComp className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {t(`hrmSub.${tile.sub}`)}
                  </div>
                  <div className="text-xs font-mono-tabular text-slate-600 dark:text-slate-400">
                    <span className={`font-bold ${meta.cardValueText}`}>{tile.count}</span>{' '}
                    {lang === 'lo' ? 'ລາຍການ' : 'records'}
                  </div>
                </div>
              </div>
              <ChevronRight className={`w-4 h-4 opacity-60 group-hover:opacity-100 shrink-0 ${meta.accentText}`} />
            </button>
          );
        })}
      </div>

      <BiometricSyncMonitorWidget
        profile={profile}
        lang={lang}
        devices={props.devices}
        deviceSyncLogs={props.deviceSyncLogs}
        attendanceEvents={attendanceEvents}
        employees={employees}
        canManageHr={['SUPER_ADMIN', 'HR_ADMIN', 'DEPARTMENT_ADMIN'].includes(profile.roleTemplate)}
        compact
        onOpenFullLogs={() => onNavigateHrm('attendance')}
      />
    </div>
  );
};
