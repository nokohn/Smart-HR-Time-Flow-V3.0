import React from 'react';
import { useTranslation } from 'react-i18next';
import { BarChart3, Download, Printer, Users, FileText, ShoppingCart, Package, FileSignature, TrendingUp } from 'lucide-react';
import { Button, KpiCard, ModuleBanner, Tabs } from '../../components/ui';
import {
  ModuleBarChartCard,
  ModulePieChartCard,
  aggregateCounts
} from '../../components/charts/ModuleAnalyticsSection';
import { DepartmentSummaryPdfModal, LhseOfficialSeal } from './DepartmentSummaryPdfModal';
import { KpiAnalyticsReportView } from './KpiAnalyticsReportView';
import { exportRowsToCsv, formatDepartmentCode, writeAuditLog } from '../../services/firestoreService';
import {
  categorizeEducationLevel,
  computeAgeYears,
  formatGenderLabel
} from '../../utils/demographics';
import { formatCurrencyLak } from '../../utils/laoLabels';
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
  PayrollRecordItem,
  PurchaseRequestRecord,
  TrainingEnrollmentRecord,
  UserProfile,
  VehicleRecord
} from '../../types/enterprise';

const REPORT_CARD_ACCENTS = [
  'bg-gradient-to-br from-blue-50/60 to-white dark:from-blue-950/30 dark:to-slate-900 border-blue-200 dark:border-blue-800/60',
  'bg-gradient-to-br from-emerald-50/60 to-white dark:from-emerald-950/30 dark:to-slate-900 border-emerald-200 dark:border-emerald-800/60',
  'bg-gradient-to-br from-amber-50/60 to-white dark:from-amber-950/30 dark:to-slate-900 border-amber-200 dark:border-amber-800/60',
  'bg-gradient-to-br from-indigo-50/60 to-white dark:from-indigo-950/30 dark:to-slate-900 border-indigo-200 dark:border-indigo-800/60',
  'bg-gradient-to-br from-teal-50/60 to-white dark:from-teal-950/30 dark:to-slate-900 border-teal-200 dark:border-teal-800/60',
  'bg-gradient-to-br from-sky-50/60 to-white dark:from-sky-950/30 dark:to-slate-900 border-sky-200 dark:border-sky-800/60',
  'bg-gradient-to-br from-rose-50/60 to-white dark:from-rose-950/30 dark:to-slate-900 border-rose-200 dark:border-rose-800/60',
  'bg-gradient-to-br from-cyan-50/60 to-white dark:from-cyan-950/30 dark:to-slate-900 border-cyan-200 dark:border-cyan-800/60'
];

export const ReportsModule: React.FC<{
  profile: UserProfile;
  lang: LanguageCode;
  selectedDepartment: string;
  units?: OrganizationalUnit[];
  employees: EmployeeRecord[];
  attendanceEvents: AttendanceEventRecord[];
  leaveRequests: LeaveRequestRecord[];
  payrollRecords: PayrollRecordItem[];
  kpiEvaluations: KpiEvaluationRecord[];
  documents: DocumentRecord[];
  purchaseRequests: PurchaseRequestRecord[];
  contracts: ContractRecord[];
  assets: AssetRecord[];
  vehicles: VehicleRecord[];
  departmentBudgets?: DepartmentBudgetRecord[];
  businessTrips?: BusinessTripRecord[];
  trainingEnrollments?: TrainingEnrollmentRecord[];
  benefitRequests?: BenefitRequestRecord[];
}> = ({
  profile,
  lang,
  selectedDepartment,
  units = [],
  employees,
  attendanceEvents,
  leaveRequests,
  payrollRecords,
  kpiEvaluations,
  documents,
  purchaseRequests,
  contracts,
  assets,
  vehicles,
  departmentBudgets = [],
  businessTrips = [],
  trainingEnrollments = [],
  benefitRequests = []
}) => {
  const { t } = useTranslation();
  const isLo = lang === 'lo';
  const [activeTab, setActiveTab] = React.useState<'overview' | 'kpi-analytics'>('overview');
  const [pdfModalOpen, setPdfModalOpen] = React.useState(false);
  const [pdfDeptTarget, setPdfDeptTarget] = React.useState<string>(selectedDepartment);

  const isCrossDept = ['SUPER_ADMIN', 'HR_ADMIN', 'EXECUTIVE_USER', 'AUDITOR'].includes(
    profile.roleTemplate
  );
  const authorizedUnits = React.useMemo(
    () =>
      isCrossDept
        ? units
        : units.filter(
            (u) =>
              u.departmentId === profile.departmentId ||
              profile.departmentScopes.includes(u.departmentId)
          ),
    [isCrossDept, units, profile.departmentId, profile.departmentScopes]
  );

  const openDepartmentSummaryPdf = (deptId: string) => {
    setPdfDeptTarget(deptId);
    setPdfModalOpen(true);
  };

  const scope = <T extends { departmentId: string }>(arr: T[]) =>
    selectedDepartment === 'ALL' ? arr : arr.filter((i) => i.departmentId === selectedDepartment);

  const scopedEmps = scope(employees);
  const scopedAtt = scope(attendanceEvents);
  const scopedLeave = scope(leaveRequests);
  const scopedPayroll = scope(payrollRecords);
  const scopedKpi = scope(kpiEvaluations);
  const scopedDocs = scope(documents);
  const scopedPrs = scope(purchaseRequests);
  const scopedCtrs = scope(contracts);
  const scopedAsts = scope(assets);

  const exportWithAudit = async (name: string, headers: string[], rows: Array<Array<unknown>>) => {
    exportRowsToCsv(name, headers, rows);
    await writeAuditLog(profile, 'REPORT_EXPORTED', 'REPORT', name, 'SUCCESS', `Exported ${rows.length} rows`);
  };

  const cards = [
    {
      title: isLo ? 'ລາຍງານທະບຽນພະນັກງານ' : 'HRM Employee Directory Report',
      count: scopedEmps.length,
      subtitle: isLo
        ? `${scopedEmps.length} ລາຍການໃນຂອບເຂດ · ຊາຍ ${scopedEmps.filter((e) => e.gender === 'MALE').length} / ຍິງ ${scopedEmps.filter((e) => e.gender === 'FEMALE').length}`
        : `${scopedEmps.length} scoped · Male ${scopedEmps.filter((e) => e.gender === 'MALE').length} / Female ${scopedEmps.filter((e) => e.gender === 'FEMALE').length}`,
      action: () =>
        exportWithAudit(
          'lhse-report-employees.csv',
          ['EmployeeCode', 'FullNameLo', 'Gender', 'BirthDate', 'Age', 'EducationLevel', 'GeneralEducation', 'DepartmentId', 'Position', 'Status'],
          scopedEmps.map((e) => [
            e.employeeCode,
            e.fullNameLo,
            formatGenderLabel(e.gender, 'lo'),
            e.birthDate || '',
            computeAgeYears(e.birthDate, e.ageYears) ?? '',
            e.educationLevel || categorizeEducationLevel(e.educationLevel, e.generalEducation, 'lo'),
            e.generalEducation || '',
            formatDepartmentCode(e.departmentId),
            e.jobPositionTitle || '',
            e.employmentStatus
          ])
        )
    },
    {
      title: isLo ? 'ລາຍງານການເຂົ້າ-ອອກວຽກ ແລະ ຄວາມຕົງເວລາ' : 'Attendance & Punctuality Report',
      count: scopedAtt.length,
      action: () =>
        exportWithAudit(
          'lhse-report-attendance.csv',
          ['WorkDate', 'EmployeeId', 'EventType', 'Method', 'Status'],
          scopedAtt.map((a) => [a.workDate, a.employeeId, a.eventType, a.sourceMethod, a.attendanceStatus])
        )
    },
    {
      title: isLo ? 'ລາຍງານການລາພັກພະນັກງານ' : 'Employee Leave Report',
      count: scopedLeave.length,
      action: () =>
        exportWithAudit(
          'lhse-report-leave.csv',
          ['Department', 'EmployeeId', 'StartDate', 'EndDate', 'DaysRequested', 'Status'],
          scopedLeave.map((l) => [formatDepartmentCode(l.departmentId), l.employeeId, l.startDate, l.endDate, l.daysRequested, l.status])
        )
    },
    {
      title: isLo ? 'ລາຍງານເງິນເດືອນ (ສຳລັບຜູ້ມີສິດ)' : 'Authorized Payroll Report',
      count: profile.canViewSensitive ? scopedPayroll.length : 0,
      disabled: !profile.canViewSensitive,
      subtitle: profile.canViewSensitive
        ? formatCurrencyLak(scopedPayroll.reduce((a, b) => a + b.netSalaryLak, 0), lang)
        : t('common.unauthorizedField'),
      action: () =>
        exportWithAudit(
          'lhse-report-payroll.csv',
          ['Period', 'Department', 'EmployeeId', 'GrossLAK', 'TaxLAK', 'SsoLAK', 'NetLAK', 'Status'],
          scopedPayroll.map((p) => [p.periodCode, formatDepartmentCode(p.departmentId), p.employeeId, p.grossEarningsLak, p.taxLak, p.socialSecurityLak, p.netSalaryLak, p.status])
        )
    },
    {
      title: isLo ? 'ລາຍງານຜົນການປະເມີນ KPI' : 'KPI Performance Report',
      count: scopedKpi.length,
      action: () =>
        exportWithAudit(
          'lhse-report-kpi.csv',
          ['Cycle', 'Department', 'EmployeeId', 'WeightedScore', 'Status'],
          scopedKpi.map((k) => [k.cycleLabel, formatDepartmentCode(k.departmentId), k.employeeId, k.weightedScore, k.status])
        )
    },
    {
      title: isLo ? 'ລາຍງານທະບຽນເອກະສານ' : 'Document Register Report',
      count: scopedDocs.length,
      action: () =>
        exportWithAudit(
          'lhse-report-documents.csv',
          ['RegNo', 'Title', 'Type', 'Classification', 'Department', 'Status'],
          scopedDocs.map((d) => [d.registrationNumber, d.title, d.documentType, d.classification, formatDepartmentCode(d.departmentId), d.status])
        )
    },
    {
      title: isLo ? 'ລາຍງານການຈັດຊື້ ແລະ ສັນຍາ' : 'Procurement & Contracts Report',
      count: scopedPrs.length + scopedCtrs.length,
      action: () =>
        exportWithAudit(
          'lhse-report-procurement-contracts.csv',
          ['Kind', 'Number', 'Department', 'AmountLAK', 'Status'],
          [
            ...scopedPrs.map((p) => ['PR', p.prNumber, formatDepartmentCode(p.departmentId), p.estimatedTotalLak, p.status]),
            ...scopedCtrs.map((c) => ['CONTRACT', c.contractNumber, formatDepartmentCode(c.departmentId), c.valueLak, c.status])
          ]
        )
    },
    {
      title: isLo ? 'ລາຍງານຊັບສິນ ແລະ ຍານພາຫະນະ' : 'Assets & Fleet Inventory Report',
      count: scopedAsts.length + vehicles.length,
      action: () =>
        exportWithAudit(
          'lhse-report-assets-fleet.csv',
          ['Kind', 'Identifier', 'Label', 'Department', 'Status'],
          [
            ...scopedAsts.map((a) => ['ASSET', a.assetCode, a.name, formatDepartmentCode(a.departmentId), a.status]),
            ...vehicles.map((v) => ['VEHICLE', v.registrationPlate, `${v.brand} ${v.model}`, formatDepartmentCode(v.departmentId), v.status])
          ]
        )
    }
  ];

  return (
    <div className="space-y-6">
      <ModuleBanner
        tone="teal"
        icon={<BarChart3 className="w-5 h-5" />}
        title={t('modules.reports')}
        subtitle={
          isLo
            ? 'ການວິເຄາະຂໍ້ມູນອົງກອນຕາມສິດເຂົ້າເຖິງ · ສົ່ງອອກ PDF ທາງການພ້ອມກາປະທັບ LHSE ແລະ CSV ພາສາລາວ'
            : 'Permission-scoped enterprise analytics · Official LHSE-sealed Department PDF & UTF-8 CSV exports'
        }
        rightContent={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant={activeTab === 'kpi-analytics' ? 'secondary' : 'outline'}
              size="sm"
              onClick={() =>
                setActiveTab((prev) => (prev === 'kpi-analytics' ? 'overview' : 'kpi-analytics'))
              }
              className="whitespace-nowrap shrink-0 bg-white/95 text-[#0B2447] hover:bg-white border-white/40"
            >
              <TrendingUp className="w-4 h-4 text-[#0755AD]" />
              <span>
                {isLo ? 'ວິເຄາະ KPI ປະຈຳໄຕມາດ' : 'KPI Quarterly Analytics'}
              </span>
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => openDepartmentSummaryPdf(selectedDepartment)}
              className="whitespace-nowrap shrink-0"
            >
              <FileSignature className="w-4 h-4" />
              <span>{isLo ? 'PDF ສະຫຼຸບພະແນກ (LHSE)' : 'Department Summary PDF'}</span>
            </Button>
            <Button variant="secondary" size="sm" onClick={() => window.print()} className="whitespace-nowrap shrink-0">
              <Printer className="w-4 h-4" /> {t('common.printReport')}
            </Button>
          </div>
        }
      />

      <Tabs
        activeId={activeTab}
        onChange={(id) => setActiveTab(id as 'overview' | 'kpi-analytics')}
        items={[
          {
            id: 'overview',
            label: isLo
              ? 'ສູນລາຍງານລວມ & PDF ທາງການ'
              : 'Enterprise Reports & Official PDFs'
          },
          {
            id: 'kpi-analytics',
            label: isLo
              ? `ວິເຄາະ KPI ຂັ້ນສູງ & ທ່າອ່ຽງປະຈຳໄຕມາດ (${scopedKpi.length})`
              : `KPI Analytics & Quarterly Trends (${scopedKpi.length})`
          }
        ]}
      />

      {activeTab === 'kpi-analytics' ? (
        <KpiAnalyticsReportView
          profile={profile}
          lang={lang}
          selectedDepartment={selectedDepartment}
          isCrossDept={isCrossDept}
          authorizedUnits={authorizedUnits}
          units={units}
          employees={employees}
          kpiEvaluations={kpiEvaluations}
        />
      ) : (
        <>
          {/* Official LHSE Department Summary PDF Center */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-3.5">
            <LhseOfficialSeal size={52} variant="header" className="shrink-0" />
            <div className="space-y-0.5">
              <h2 className="text-base font-bold text-[#0B2447] dark:text-slate-100">
                {isLo
                  ? 'ບົດລາຍງານສະຫຼຸບພະແນກຢ່າງເປັນທາງການ (Official LHSE PDF)'
                  : 'Official Department Summary Reports (LHSE Seal & Sign-Off)'}
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {isLo
                  ? 'ຫົວເຈ້ຍທາງການພ້ອມກາປະທັບ ລັດວິສາຫະກິດຖືຮຸ້ນລາວ · ຄະແນນ KPI · ງົບປະມານ · ບຸກຄະລາກອນ · ຊ່ອງລາຍເຊັນອະນຸມັດ 3 ລະດັບ'
                  : 'Formal LHSE seal letterhead · KPI scorecards · Budget vs. actuals · Personnel roster · 3-tier executive signature blocks'}
              </p>
            </div>
          </div>

          <Button
            size="sm"
            onClick={() => openDepartmentSummaryPdf(selectedDepartment)}
            className="whitespace-nowrap shrink-0 self-start sm:self-center"
          >
            <FileText className="w-4 h-4" />
            <span>{isLo ? 'ເປີດຕົວສ້າງ PDF ທາງການ' : 'Open Official PDF Builder'}</span>
          </Button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {isCrossDept && (
            <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3.5 bg-slate-50/70 dark:bg-slate-950/50 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs font-mono-tabular font-bold text-[#0755AD] dark:text-sky-400">
                  ALL · CONSOLIDATED
                </div>
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {isLo ? 'ສະຫຼຸບລວມທຸກພະແນກ (LHSE)' : 'All Authorized Departments'}
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-400 font-mono-tabular">
                  {employees.length} {isLo ? 'ພະນັກງານ' : 'employees'} · {authorizedUnits.length}{' '}
                  {isLo ? 'ໜ່ວຍງານ' : 'units'}
                </div>
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() => openDepartmentSummaryPdf('ALL')}
                className="whitespace-nowrap shrink-0"
              >
                <FileText className="w-3.5 h-3.5 text-rose-600" />
                <span>PDF</span>
              </Button>
            </div>
          )}

          {authorizedUnits.map((unit) => {
            const deptEmpCount = employees.filter(
              (e) =>
                formatDepartmentCode(e.departmentId) === formatDepartmentCode(unit.code) ||
                e.departmentId === unit.departmentId
            ).length;
            const deptKpiCount = kpiEvaluations.filter(
              (k) =>
                formatDepartmentCode(k.departmentId) === formatDepartmentCode(unit.code) ||
                k.departmentId === unit.departmentId
            ).length;
            return (
              <div
                key={unit.id}
                className="border border-slate-200 dark:border-slate-800 rounded-lg p-3.5 bg-white dark:bg-slate-900 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-xs font-mono-tabular font-bold text-[#0755AD] dark:text-sky-400">
                    {formatDepartmentCode(unit.code)}
                  </div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {isLo ? unit.nameLo : unit.nameEn}
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-400 font-mono-tabular">
                    {deptEmpCount} {isLo ? 'ຄົນ' : 'staff'} · {deptKpiCount} KPI
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => openDepartmentSummaryPdf(unit.departmentId)}
                  className="whitespace-nowrap shrink-0"
                >
                  <FileText className="w-3.5 h-3.5 text-rose-600" />
                  <span>PDF</span>
                </Button>
              </div>
            );
          })}
        </div>
      </section>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard tone="primary" icon={<Users className="w-4 h-4" />} title={isLo ? 'ພະນັກງານໃນຂອບເຂດ' : 'Scoped Employees'} value={scopedEmps.length} />
        <KpiCard tone="info" icon={<FileText className="w-4 h-4" />} title={isLo ? 'ເອກະສານໃນຂອບເຂດ' : 'Scoped Documents'} value={scopedDocs.length} />
        <KpiCard tone="warning" icon={<ShoppingCart className="w-4 h-4" />} title={isLo ? 'ຈັດຊື້ & ສັນຍາ' : 'Procurement & Contracts'} value={scopedPrs.length + scopedCtrs.length} />
        <KpiCard tone="success" icon={<Package className="w-4 h-4" />} title={isLo ? 'ຊັບສິນ & ພາຫະນະ' : 'Assets & Fleet'} value={scopedAsts.length + vehicles.length} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <ModuleBarChartCard
          accent="blue"
          title={isLo ? 'ປະລິມານຂໍ້ມູນລາຍງານຕາມໂມດູນ' : 'Scoped Records by Module'}
          data={[
            { name: isLo ? 'ບຸກຄະລາກອນ' : 'HR', value: scopedEmps.length },
            { name: isLo ? 'ເຂົ້າ-ອອກວຽກ' : 'Att', value: scopedAtt.length },
            { name: isLo ? 'ລາພັກ' : 'Leave', value: scopedLeave.length },
            { name: isLo ? 'ປະເມີນ KPI' : 'KPI', value: scopedKpi.length },
            { name: isLo ? 'ເອກະສານ' : 'Docs', value: scopedDocs.length },
            { name: isLo ? 'ຈັດຊື້/ສັນຍາ' : 'PR/Ctr', value: scopedPrs.length + scopedCtrs.length },
            { name: isLo ? 'ຊັບສິນ/ລົດ' : 'Assets', value: scopedAsts.length + vehicles.length }
          ].filter((d) => d.value > 0)}
        />
        <ModulePieChartCard
          accent="indigo"
          title={isLo ? 'ສັດສ່ວນເພດພະນັກງານ (ຈາກຖານຂໍ້ມູນຈິງ)' : 'Workforce Gender Breakdown'}
          data={aggregateCounts(scopedEmps, (e) => formatGenderLabel(e.gender, lang))}
        />
        <ModuleBarChartCard
          accent="emerald"
          title={isLo ? 'ລະດັບການສຶກສາພະນັກງານ' : 'Workforce Education Level'}
          data={aggregateCounts(scopedEmps, (e) => categorizeEducationLevel(e.educationLevel, e.generalEducation, lang))}
        />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {cards.map((c, idx) => (
          <div key={c.title} className={`border rounded-lg p-4 flex items-center justify-between gap-4 ${REPORT_CARD_ACCENTS[idx % REPORT_CARD_ACCENTS.length]}`}>
            <div className="space-y-1">
              <div className="text-sm font-semibold text-[#0B2447] dark:text-slate-100">{c.title}</div>
              <div className="text-xs text-slate-700 dark:text-slate-300 font-mono-tabular">
                {c.subtitle ? c.subtitle : isLo ? `${c.count} ລາຍການໃນຂອບເຂດ` : `${c.count} scoped records`}
              </div>
            </div>
            <Button size="sm" variant="outline" disabled={c.disabled} onClick={c.action}>
              <Download className="w-4 h-4" /> {isLo ? 'ສົ່ງອອກ CSV' : 'CSV'}
            </Button>
          </div>
        ))}
      </div>
        </>
      )}

      <DepartmentSummaryPdfModal
        open={pdfModalOpen}
        onClose={() => setPdfModalOpen(false)}
        profile={profile}
        lang={lang}
        initialDepartmentId={pdfDeptTarget}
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
    </div>
  );
};
