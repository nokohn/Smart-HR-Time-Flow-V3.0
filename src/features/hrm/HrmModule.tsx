import React from 'react';
import { useTranslation } from 'react-i18next';
import { Users, Clock, CalendarClock, Banknote, BarChart3, Award } from 'lucide-react';
import { Button, KpiCard, ModuleBanner, StatusBadge } from '../../components/ui';
import {
  ModuleBarChartCard,
  ModulePieChartCard,
  aggregateCounts
} from '../../components/charts/ModuleAnalyticsSection';
import { OrganizationModule } from '../organization/OrganizationModule';
import { DataImportCenter } from '../imports/DataImportCenter';
import { EmployeeLifecycleModule } from './EmployeeLifecycleModule';
import { AttendanceTimeModule } from './AttendanceTimeModule';
import { PayrollKpiTrainingTravelModule } from './PayrollKpiTrainingTravelModule';
import { exportRowsToCsv, formatLak } from '../../services/firestoreService';
import { categorizeEducationLevel, computeAgeYears, formatGenderLabel } from '../../utils/demographics';
import type {
  AttendanceCorrectionRecord,
  AttendanceDeviceRecord,
  AttendanceEventRecord,
  BenefitRequestRecord,
  BusinessTripRecord,
  DeviceSyncLogRecord,
  EmployeeAppointment,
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
  LanguageCode,
  LeaveBalanceRecord,
  LeaveRequestRecord,
  LeaveTypeRecord,
  OfficeRecord,
  OrganizationalUnit,
  OvertimeRequestRecord,
  PayrollPolicyRecord,
  PayrollRecordItem,
  ReportingRelationship,
  ShiftTemplateRecord,
  TrainingEnrollmentRecord,
  UserProfile
} from '../../types/enterprise';

const QUICK_TILE_ACCENTS = [
  'bg-gradient-to-br from-blue-50 to-white dark:from-blue-950/35 dark:to-slate-900 border-blue-200 dark:border-blue-800/60 hover:border-[#0755AD]',
  'bg-gradient-to-br from-emerald-50 to-white dark:from-emerald-950/35 dark:to-slate-900 border-emerald-200 dark:border-emerald-800/60 hover:border-[#15966B]',
  'bg-gradient-to-br from-indigo-50 to-white dark:from-indigo-950/35 dark:to-slate-900 border-indigo-200 dark:border-indigo-800/60 hover:border-[#4338CA]',
  'bg-gradient-to-br from-teal-50 to-white dark:from-teal-950/35 dark:to-slate-900 border-teal-200 dark:border-teal-800/60 hover:border-[#0F766E]',
  'bg-gradient-to-br from-amber-50 to-white dark:from-amber-950/35 dark:to-slate-900 border-amber-200 dark:border-amber-800/60 hover:border-[#D97706]',
  'bg-gradient-to-br from-sky-50 to-white dark:from-sky-950/35 dark:to-slate-900 border-sky-200 dark:border-sky-800/60 hover:border-[#0284C7]',
  'bg-gradient-to-br from-rose-50 to-white dark:from-rose-950/35 dark:to-slate-900 border-rose-200 dark:border-rose-800/60 hover:border-[#D64545]',
  'bg-gradient-to-br from-cyan-50 to-white dark:from-cyan-950/35 dark:to-slate-900 border-cyan-200 dark:border-cyan-800/60 hover:border-[#0E7490]'
];

export const HrmModule: React.FC<{
  subRoute: HrmSubmoduleId;
  onNavigateHrm: (sub: HrmSubmoduleId) => void;
  profile: UserProfile;
  lang: LanguageCode;
  selectedDepartment: string;
  units: OrganizationalUnit[];
  offices: OfficeRecord[];
  positions: JobPosition[];
  relationships: ReportingRelationship[];
  employees: EmployeeRecord[];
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
  overtimeRequests: OvertimeRequestRecord[];
  payrollPolicies: PayrollPolicyRecord[];
  payrollRecords: PayrollRecordItem[];
  kpiEvaluations: KpiEvaluationRecord[];
  trainingEnrollments: TrainingEnrollmentRecord[];
  employeeSkills?: EmployeeSkillRecord[];
  benefitRequests: BenefitRequestRecord[];
  businessTrips: BusinessTripRecord[];
}> = (props) => {
  const { t } = useTranslation();
  const { subRoute, onNavigateHrm, profile, lang, employees, attendanceEvents, leaveRequests, payrollRecords, kpiEvaluations } = props;

  if (subRoute === 'departments' || subRoute === 'org-chart' || subRoute === 'positions') {
    return (
      <OrganizationModule
        profile={profile}
        lang={lang}
        units={props.units}
        offices={props.offices}
        positions={props.positions}
        relationships={props.relationships}
        employees={employees}
        initialTab={subRoute}
      />
    );
  }

  if (subRoute === 'employee-import') {
    return (
      <DataImportCenter
        profile={profile}
        lang={lang}
        existingEmployees={employees}
        importJobs={props.importJobs}
      />
    );
  }

  if (subRoute === 'employees' || subRoute === 'employment-contracts' || subRoute === 'transfers-appointments') {
    return (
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
        overtimeRequests={props.overtimeRequests}
        payrollRecords={payrollRecords}
        kpiEvaluations={kpiEvaluations}
        trainingEnrollments={props.trainingEnrollments}
        employeeSkills={props.employeeSkills || []}
        benefitRequests={props.benefitRequests}
        selectedDepartment={props.selectedDepartment}
      />
    );
  }

  if (subRoute === 'attendance' || subRoute === 'work-shifts' || subRoute === 'holidays' || subRoute === 'leave' || subRoute === 'overtime') {
    return (
      <AttendanceTimeModule
        subTab={subRoute}
        profile={profile}
        lang={lang}
        units={props.units}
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
        overtimeRequests={props.overtimeRequests}
      />
    );
  }

  if (subRoute === 'payroll' || subRoute === 'payslips' || subRoute === 'kpi' || subRoute === 'training' || subRoute === 'welfare' || subRoute === 'business-travel') {
    return (
      <PayrollKpiTrainingTravelModule
        subTab={subRoute}
        profile={profile}
        lang={lang}
        employees={employees}
        employmentContracts={props.employmentContracts}
        overtimeRequests={props.overtimeRequests}
        payrollPolicies={props.payrollPolicies}
        payrollRecords={payrollRecords}
        kpiEvaluations={kpiEvaluations}
        trainingEnrollments={props.trainingEnrollments}
        benefitRequests={props.benefitRequests}
        businessTrips={props.businessTrips}
      />
    );
  }

  if (subRoute === 'hrm-reports') {
    const eduData = aggregateCounts(employees, (e) => categorizeEducationLevel(e.educationLevel, e.generalEducation, lang));
    const attMethodData = aggregateCounts(attendanceEvents, (a) => a.sourceMethod);

    return (
      <div className="space-y-6">
        <ModuleBanner
          tone="teal"
          icon={<BarChart3 className="w-5 h-5" />}
          title={t('hrmSub.hrm-reports')}
          subtitle="Formula-safe UTF-8 CSV exports scoped to authorized department access"
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <KpiCard tone="primary" icon={<Users className="w-4 h-4" />} title={lang === 'lo' ? 'ພະນັກງານໃນຂອບເຂດ' : 'Scoped Employees'} value={employees.length} />
          <KpiCard tone="success" icon={<Clock className="w-4 h-4" />} title={lang === 'lo' ? 'ບັນທຶກເຂົ້າ-ອອກວຽກ' : 'Attendance Logs'} value={attendanceEvents.length} />
          <KpiCard tone="warning" icon={<CalendarClock className="w-4 h-4" />} title={lang === 'lo' ? 'ຄຳຮ້ອງລາພັກ' : 'Leave Requests'} value={leaveRequests.length} />
          <KpiCard tone="indigo" icon={<Award className="w-4 h-4" />} title={lang === 'lo' ? 'ການປະເມີນ KPI' : 'KPI Evaluations'} value={kpiEvaluations.length} />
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
            subtitle={lang === 'lo' ? 'WEB / QR / GPS / USB / GATEWAY' : 'Real-time method mix'}
            data={attMethodData}
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="p-4 bg-gradient-to-br from-blue-50/60 to-white dark:from-blue-950/30 dark:to-slate-900 border border-blue-200 dark:border-blue-800/60 rounded-lg space-y-3">
            <h3 className="text-sm font-semibold text-[#0B2447] dark:text-slate-100">Headcount Report</h3>
            <p className="text-xs text-slate-500">{employees.length} scoped employees</p>
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                exportRowsToCsv(
                  'lhse-hrm-headcount.csv',
                  ['EmployeeCode', 'FullNameLo', 'Gender', 'BirthDate', 'Age', 'EducationLevel', 'GeneralEducation', 'DepartmentId', 'Status'],
                  employees.map((e) => [
                    e.employeeCode,
                    e.fullNameLo,
                    formatGenderLabel(e.gender, lang),
                    e.birthDate || '',
                    computeAgeYears(e.birthDate, e.ageYears) ?? '',
                    e.educationLevel || '',
                    e.generalEducation || '',
                    e.departmentId,
                    e.employmentStatus
                  ])
                )
              }
            >
              Export Headcount CSV
            </Button>
          </div>
          <div className="p-4 bg-gradient-to-br from-emerald-50/60 to-white dark:from-emerald-950/30 dark:to-slate-900 border border-emerald-200 dark:border-emerald-800/60 rounded-lg space-y-3">
            <h3 className="text-sm font-semibold text-[#0B2447] dark:text-slate-100">Attendance & Leave Summary</h3>
            <p className="text-xs text-slate-500">{attendanceEvents.length} events · {leaveRequests.length} leave requests</p>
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
              Export Attendance CSV
            </Button>
          </div>
          <div className="p-4 bg-gradient-to-br from-indigo-50/60 to-white dark:from-indigo-950/30 dark:to-slate-900 border border-indigo-200 dark:border-indigo-800/60 rounded-lg space-y-3">
            <h3 className="text-sm font-semibold text-[#0B2447] dark:text-slate-100">Authorized Payroll Summary</h3>
            <p className="text-xs text-slate-500">
              {profile.canViewSensitive ? `${payrollRecords.length} records` : t('common.unauthorizedField')}
            </p>
            <Button
              size="sm"
              variant="outline"
              disabled={!profile.canViewSensitive}
              onClick={() =>
                exportRowsToCsv(
                  'lhse-hrm-payroll.csv',
                  ['Period', 'EmployeeId', 'GrossLAK', 'NetLAK', 'Status'],
                  payrollRecords.map((p) => [p.periodCode, p.employeeId, p.grossEarningsLak, p.netSalaryLak, p.status])
                )
              }
            >
              Export Payroll CSV
            </Button>
          </div>
        </div>
      </div>
    );
  }

  // Default: 'hr-overview'
  const totalAuthorizedNet = profile.canViewSensitive
    ? formatLak(payrollRecords.reduce((acc, p) => acc + p.netSalaryLak, 0))
    : t('common.unauthorizedField');

  const deptDistribution = aggregateCounts(employees, (e) => e.departmentId);
  const leaveStatusData = aggregateCounts(leaveRequests, (l) => l.status);

  return (
    <div className="space-y-6">
      <ModuleBanner
        tone="blue"
        icon={<Users className="w-5 h-5" />}
        title={t('hrmSub.hr-overview')}
        subtitle="LHSE Human Resource & Time Management Hub"
        rightContent={
          <div className="px-3 py-1.5 rounded-md bg-white/15 border border-white/20 text-xs font-medium text-white">
            <StatusBadge status="ACTIVE" label={`${employees.length} Scoped Employees`} />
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
          subtitle={lang === 'lo' ? 'ສະແດງ NO_DATA ເມື່ອຍັງບໍ່ມີຄຳຮ້ອງ' : 'Live workflow breakdown'}
          data={leaveStatusData}
        />
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {(
          [
            'employees',
            'employee-import',
            'departments',
            'attendance',
            'leave',
            'overtime',
            'payroll',
            'kpi'
          ] as HrmSubmoduleId[]
        ).map((sub, idx) => (
          <button
            key={sub}
            type="button"
            onClick={() => onNavigateHrm(sub)}
            className={`p-4 text-left border rounded-lg transition-colors ${QUICK_TILE_ACCENTS[idx % QUICK_TILE_ACCENTS.length]}`}
          >
            <div className="text-xs font-semibold text-[#0B2447] dark:text-slate-100">{t(`hrmSub.${sub}`)}</div>
            <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-1">Open submodule</div>
          </button>
        ))}
      </div>
    </div>
  );
};
