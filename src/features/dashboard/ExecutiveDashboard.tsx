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
  LayoutDashboard
} from 'lucide-react';
import { ChartCard, KpiCard, ModuleBanner, StatusBadge } from '../../components/ui';
import { DepartmentBudgetChart } from '../../components/charts/DepartmentBudgetChart';
import { DepartmentKpiTrendChart } from '../../components/charts/DepartmentKpiTrendChart';
import { LHSE_CHART_COLORS } from '../../components/charts/ModuleAnalyticsSection';
import { formatLak } from '../../services/firestoreService';
import {
  categorizeEducationLevel,
  computeAgeYears,
  getAgeBracket
} from '../../utils/demographics';
import type {
  AssetRecord,
  AttendanceEventRecord,
  BenefitRequestRecord,
  BusinessTripRecord,
  ContractRecord,
  DepartmentBudgetRecord,
  DocumentRecord,
  EmployeeRecord,
  KpiEvaluationRecord,
  LanguageCode,
  LeaveRequestRecord,
  OrganizationalUnit,
  OvertimeRequestRecord,
  PayrollRecordItem,
  PurchaseRequestRecord,
  TrainingEnrollmentRecord,
  UserProfile,
  VehicleRecord
} from '../../types/enterprise';

export const ExecutiveDashboard: React.FC<{
  profile: UserProfile;
  lang: LanguageCode;
  units: OrganizationalUnit[];
  employees: EmployeeRecord[];
  attendanceEvents: AttendanceEventRecord[];
  leaveRequests: LeaveRequestRecord[];
  overtimeRequests: OvertimeRequestRecord[];
  payrollRecords: PayrollRecordItem[];
  documents: DocumentRecord[];
  purchaseRequests: PurchaseRequestRecord[];
  contracts: ContractRecord[];
  assets: AssetRecord[];
  vehicles: VehicleRecord[];
  departmentBudgets?: DepartmentBudgetRecord[];
  businessTrips?: BusinessTripRecord[];
  trainingEnrollments?: TrainingEnrollmentRecord[];
  benefitRequests?: BenefitRequestRecord[];
  kpiEvaluations?: KpiEvaluationRecord[];
  selectedDepartment: string;
}> = ({
  profile,
  lang,
  units,
  employees,
  attendanceEvents,
  leaveRequests,
  overtimeRequests,
  payrollRecords,
  documents,
  purchaseRequests,
  contracts,
  assets,
  vehicles,
  departmentBudgets = [],
  businessTrips = [],
  trainingEnrollments = [],
  benefitRequests = [],
  kpiEvaluations = [],
  selectedDepartment
}) => {
  const { t } = useTranslation();

  const filterByDept = <T extends { departmentId: string }>(arr: T[]) =>
    selectedDepartment === 'ALL' ? arr : arr.filter((i) => i.departmentId === selectedDepartment);

  const scopedEmployees = filterByDept(employees);
  const activeEmployees = scopedEmployees.filter((e) => e.employmentStatus === 'ACTIVE' && e.status === 'ACTIVE');

  const todayIso = new Date().toISOString().slice(0, 10);
  const todayEvents = filterByDept(attendanceEvents).filter((e) => e.workDate === todayIso);
  const pendingLeaves = filterByDept(leaveRequests).filter((l) =>
    ['SUBMITTED', 'DEPARTMENT_REVIEW', 'HR_REVIEW'].includes(l.status)
  );
  const approvedOtHours = filterByDept(overtimeRequests)
    .filter((o) => o.status === 'APPROVED')
    .reduce((acc, o) => acc + (o.approvedPayableHours ?? o.actualConfirmedHours ?? 0), 0);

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
  const availableVehicles = vehicles.filter((v) => v.status === 'AVAILABLE');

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
      { name: 'Documents', value: scopedDocs.length },
      { name: 'Procurement', value: scopedPrs.length },
      { name: 'Contracts', value: scopedContracts.length },
      { name: 'Assets', value: scopedAssets.length },
      { name: 'Vehicles', value: vehicles.length }
    ].filter((x) => x.value > 0);
  }, [scopedDocs.length, scopedPrs.length, scopedContracts.length, scopedAssets.length, vehicles.length]);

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

  return (
    <div className="space-y-6">
      <ModuleBanner
        tone="navy"
        icon={<LayoutDashboard className="w-5 h-5" />}
        title={t('modules.dashboard')}
        subtitle={`${t('app.orgName')} · ${selectedDepartment === 'ALL' ? t('common.allDepartments') : selectedDepartment}`}
        rightContent={
          <div className="px-3 py-1.5 rounded-md bg-white/15 border border-white/20 text-xs font-medium text-white">
            <StatusBadge status="ACTIVE" label={`${profile.roleTemplate} · ${profile.departmentId}`} />
          </div>
        }
      />

      {/* Primary KPI Grid — calculated dynamically from Firestore records, never hardcoded */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          tone="primary"
          icon={<Users className="w-4 h-4" />}
          title={lang === 'lo' ? 'ພະນັກງານທີ່ຍັງປະຈຳການ' : 'Active Employees'}
          value={activeEmployees.length}
          subtitle={`${scopedEmployees.length} ${lang === 'lo' ? 'ລາຍການທັງໝົດໃນຖານຂໍ້ມູນ' : 'total DB records'}`}
        />
        <KpiCard
          tone="success"
          icon={<Clock className="w-4 h-4" />}
          title={lang === 'lo' ? 'ລົງເວລາມື້ນີ້' : "Today's Attendance Events"}
          value={todayEvents.length}
          subtitle={todayIso}
        />
        <KpiCard
          tone={pendingLeaves.length > 0 ? 'warning' : 'teal'}
          icon={<CalendarClock className="w-4 h-4" />}
          title={lang === 'lo' ? 'ຄຳຮ້ອງລາພັກລໍຖ້າອະນຸມັດ' : 'Pending Leave Approvals'}
          value={pendingLeaves.length}
          subtitle={`${approvedOtHours}h ${lang === 'lo' ? 'OT ທີ່ອະນຸມັດແລ້ວ' : 'approved OT'}`}
        />
        <KpiCard
          tone="indigo"
          icon={<Banknote className="w-4 h-4" />}
          title={lang === 'lo' ? 'ຍອດເງິນເດືອນສຸດທິ (ຕາມສິດ)' : 'Authorized Payroll Total'}
          value={profile.canViewSensitive ? formatLak(totalNetPayroll) : t('common.unauthorizedField')}
          subtitle={`${scopedPayroll.length} ${lang === 'lo' ? 'ລາຍການ' : 'records'}`}
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          tone="info"
          icon={<FileText className="w-4 h-4" />}
          title={lang === 'lo' ? 'ເອກະສານໃນຂອບເຂດສິດ' : 'Scoped Documents'}
          value={scopedDocs.length}
          subtitle={`${scopedDocs.filter((d) => d.status === 'IN_REVIEW').length} in review`}
        />
        <KpiCard
          tone="warning"
          icon={<ShoppingCart className="w-4 h-4" />}
          title={lang === 'lo' ? 'ຄຳຮ້ອງຈັດຊື້ທີ່ເປີດຢູ່' : 'Open Procurement Total'}
          value={formatLak(openPrTotal)}
          subtitle={`${scopedPrs.length} PRs`}
        />
        <KpiCard
          tone="teal"
          icon={<FileSignature className="w-4 h-4" />}
          title={lang === 'lo' ? 'ສັນຍາທີ່ມີຜົນບັງຄັບໃຊ້' : 'Active Contracts'}
          value={activeContracts.length}
          subtitle={`${scopedContracts.length} total`}
        />
        <KpiCard
          tone="indigo"
          icon={<Package className="w-4 h-4" />}
          title={lang === 'lo' ? 'ຊັບສິນ & ພາຫະນະພ້ອມໃຊ້' : 'Assets & Available Fleet'}
          value={`${scopedAssets.length} / ${availableVehicles.length}`}
          subtitle={`${vehicles.length} total vehicles`}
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
          title={lang === 'lo' ? 'ການກະຈາຍພະນັກງານຕາມໜ່ວຍງານ (ຈາກຖານຂໍ້ມູນຈິງ)' : 'Employee Distribution by Unit (Live DB)'}
          subtitle={lang === 'lo' ? 'ຄຳນວນຈາກທະບຽນພະນັກງານທີ່ບັນທຶກແລ້ວ (ບໍ່ໄດ້ກຳນົດຄ່າຕາຍຕົວ)' : 'Computed dynamically from approved Firestore employee records'}
        >
          {deptChartData.every((d) => d.employees === 0) ? (
            <div className="h-60 flex items-center justify-center text-xs text-slate-500">
              {t('common.noData')}
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={deptChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="code" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="employees" radius={[5, 5, 0, 0]}>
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
          title={lang === 'lo' ? 'ສັດສ່ວນຂໍ້ມູນປະຕິບັດງານຕາມໂມດູນ' : 'Operational Records Across Modules'}
          subtitle={lang === 'lo' ? 'ສະແດງ NO_DATA ເມື່ອຍັງບໍ່ມີຂໍ້ມູນໃນຖານຂໍ້ມູນ' : 'Displays NO_DATA when zero records exist'}
        >
          {moduleCountChart.length === 0 ? (
            <div className="h-60 flex items-center justify-center text-xs text-slate-500">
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
          title={lang === 'lo' ? 'ສັດສ່ວນພະນັກງານຕາມເພດ (ຈາກຖານຂໍ້ມູນຈິງ)' : 'Gender Distribution (Live DB)'}
          subtitle={
            scopedEmployees.length === 0
              ? t('common.noData')
              : `${lang === 'lo' ? 'ຊາຍ' : 'Male'}: ${scopedEmployees.filter((e) => e.gender === 'MALE').length} · ${lang === 'lo' ? 'ຍິງ' : 'Female'}: ${scopedEmployees.filter((e) => e.gender === 'FEMALE').length}`
          }
        >
          {genderBreakdown.length === 0 ? (
            <div className="h-60 flex items-center justify-center text-xs text-slate-500">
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
            <div className="h-60 flex items-center justify-center text-xs text-slate-500">
              {t('common.noData')}
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={ageAnalytics.data}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="bracket" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="employees" radius={[5, 5, 0, 0]}>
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
          title={lang === 'lo' ? 'ລະດັບການສຶກສາ (ຈາກຖານຂໍ້ມູນຈິງ)' : 'Education Level (Live DB)'}
          subtitle={lang === 'lo' ? 'ສະຫຼຸບຈາກທະບຽນພະນັກງານໃນຖານຂໍ້ມູນຈິງ' : 'Aggregated from live Firestore employee records'}
        >
          {educationChartData.length === 0 ? (
            <div className="h-60 flex items-center justify-center text-xs text-slate-500">
              {t('common.noData')}
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={educationChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="level" tick={{ fontSize: 10 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="employees" radius={[5, 5, 0, 0]}>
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
    </div>
  );
};
