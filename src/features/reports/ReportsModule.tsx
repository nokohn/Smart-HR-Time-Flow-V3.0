import React from 'react';
import { useTranslation } from 'react-i18next';
import { BarChart3, Download, Printer, Users, FileText, ShoppingCart, Package } from 'lucide-react';
import { Button, KpiCard, ModuleBanner } from '../../components/ui';
import {
  ModuleBarChartCard,
  ModulePieChartCard,
  aggregateCounts
} from '../../components/charts/ModuleAnalyticsSection';
import { exportRowsToCsv, formatLak, writeAuditLog } from '../../services/firestoreService';
import {
  categorizeEducationLevel,
  computeAgeYears,
  formatGenderLabel
} from '../../utils/demographics';
import type {
  AssetRecord,
  AttendanceEventRecord,
  ContractRecord,
  DocumentRecord,
  EmployeeRecord,
  KpiEvaluationRecord,
  LanguageCode,
  LeaveRequestRecord,
  OvertimeRequestRecord,
  PayrollRecordItem,
  PurchaseRequestRecord,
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
  employees: EmployeeRecord[];
  attendanceEvents: AttendanceEventRecord[];
  leaveRequests: LeaveRequestRecord[];
  overtimeRequests: OvertimeRequestRecord[];
  payrollRecords: PayrollRecordItem[];
  kpiEvaluations: KpiEvaluationRecord[];
  documents: DocumentRecord[];
  purchaseRequests: PurchaseRequestRecord[];
  contracts: ContractRecord[];
  assets: AssetRecord[];
  vehicles: VehicleRecord[];
}> = ({
  profile,
  lang,
  selectedDepartment,
  employees,
  attendanceEvents,
  leaveRequests,
  overtimeRequests,
  payrollRecords,
  kpiEvaluations,
  documents,
  purchaseRequests,
  contracts,
  assets,
  vehicles
}) => {
  const { t } = useTranslation();

  const scope = <T extends { departmentId: string }>(arr: T[]) =>
    selectedDepartment === 'ALL' ? arr : arr.filter((i) => i.departmentId === selectedDepartment);

  const scopedEmps = scope(employees);
  const scopedAtt = scope(attendanceEvents);
  const scopedLeave = scope(leaveRequests);
  const scopedOt = scope(overtimeRequests);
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
      title: '1. HRM Employee Directory Report',
      count: scopedEmps.length,
      subtitle: `${scopedEmps.length} scoped · ຊາຍ ${scopedEmps.filter((e) => e.gender === 'MALE').length} / ຍິງ ${scopedEmps.filter((e) => e.gender === 'FEMALE').length}`,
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
            e.departmentId,
            e.jobPositionTitle || '',
            e.employmentStatus
          ])
        )
    },
    {
      title: '2. Attendance & Punctuality Report',
      count: scopedAtt.length,
      action: () =>
        exportWithAudit(
          'lhse-report-attendance.csv',
          ['WorkDate', 'EmployeeId', 'EventType', 'Method', 'Status'],
          scopedAtt.map((a) => [a.workDate, a.employeeId, a.eventType, a.sourceMethod, a.attendanceStatus])
        )
    },
    {
      title: '3. Leave & Overtime Report',
      count: scopedLeave.length + scopedOt.length,
      action: () =>
        exportWithAudit(
          'lhse-report-leave-ot.csv',
          ['Kind', 'Department', 'EmployeeId', 'DaysOrHours', 'Status'],
          [
            ...scopedLeave.map((l) => ['LEAVE', l.departmentId, l.employeeId, l.daysRequested, l.status]),
            ...scopedOt.map((o) => ['OVERTIME', o.departmentId, o.employeeId, o.approvedPayableHours ?? o.requestedHours, o.status])
          ]
        )
    },
    {
      title: '4. Authorized Payroll Report',
      count: profile.canViewSensitive ? scopedPayroll.length : 0,
      disabled: !profile.canViewSensitive,
      subtitle: profile.canViewSensitive ? formatLak(scopedPayroll.reduce((a, b) => a + b.netSalaryLak, 0)) : t('common.unauthorizedField'),
      action: () =>
        exportWithAudit(
          'lhse-report-payroll.csv',
          ['Period', 'Department', 'EmployeeId', 'GrossLAK', 'TaxLAK', 'SsoLAK', 'NetLAK', 'Status'],
          scopedPayroll.map((p) => [p.periodCode, p.departmentId, p.employeeId, p.grossEarningsLak, p.taxLak, p.socialSecurityLak, p.netSalaryLak, p.status])
        )
    },
    {
      title: '5. KPI Performance Report',
      count: scopedKpi.length,
      action: () =>
        exportWithAudit(
          'lhse-report-kpi.csv',
          ['Cycle', 'Department', 'EmployeeId', 'WeightedScore', 'Status'],
          scopedKpi.map((k) => [k.cycleLabel, k.departmentId, k.employeeId, k.weightedScore, k.status])
        )
    },
    {
      title: '6. Document Register Report',
      count: scopedDocs.length,
      action: () =>
        exportWithAudit(
          'lhse-report-documents.csv',
          ['RegNo', 'Title', 'Type', 'Classification', 'Department', 'Status'],
          scopedDocs.map((d) => [d.registrationNumber, d.title, d.documentType, d.classification, d.departmentId, d.status])
        )
    },
    {
      title: '7. Procurement & Contracts Report',
      count: scopedPrs.length + scopedCtrs.length,
      action: () =>
        exportWithAudit(
          'lhse-report-procurement-contracts.csv',
          ['Kind', 'Number', 'Department', 'AmountLAK', 'Status'],
          [
            ...scopedPrs.map((p) => ['PR', p.prNumber, p.departmentId, p.estimatedTotalLak, p.status]),
            ...scopedCtrs.map((c) => ['CONTRACT', c.contractNumber, c.departmentId, c.valueLak, c.status])
          ]
        )
    },
    {
      title: '8. Assets & Fleet Inventory Report',
      count: scopedAsts.length + vehicles.length,
      action: () =>
        exportWithAudit(
          'lhse-report-assets-fleet.csv',
          ['Kind', 'Identifier', 'Label', 'Department', 'Status'],
          [
            ...scopedAsts.map((a) => ['ASSET', a.assetCode, a.name, a.departmentId, a.status]),
            ...vehicles.map((v) => ['VEHICLE', v.registrationPlate, `${v.brand} ${v.model}`, v.departmentId, v.status])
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
        subtitle="Permission-scoped enterprise analytics · Formula-safe UTF-8 CSV & Print/PDF"
        rightContent={
          <Button variant="secondary" size="sm" onClick={() => window.print()}>
            <Printer className="w-4 h-4" /> {t('common.printReport')}
          </Button>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard tone="primary" icon={<Users className="w-4 h-4" />} title={lang === 'lo' ? 'ພະນັກງານໃນຂອບເຂດ' : 'Scoped Employees'} value={scopedEmps.length} />
        <KpiCard tone="info" icon={<FileText className="w-4 h-4" />} title={lang === 'lo' ? 'ເອກະສານໃນຂອບເຂດ' : 'Scoped Documents'} value={scopedDocs.length} />
        <KpiCard tone="warning" icon={<ShoppingCart className="w-4 h-4" />} title={lang === 'lo' ? 'ຈັດຊື້ & ສັນຍາ' : 'Procurement & Contracts'} value={scopedPrs.length + scopedCtrs.length} />
        <KpiCard tone="success" icon={<Package className="w-4 h-4" />} title={lang === 'lo' ? 'ຊັບສິນ & ພາຫະນະ' : 'Assets & Fleet'} value={scopedAsts.length + vehicles.length} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <ModuleBarChartCard
          accent="blue"
          title={lang === 'lo' ? 'ປະລິມານຂໍ້ມູນລາຍງານຕາມໂມດູນ' : 'Scoped Records by Module'}
          data={[
            { name: 'HR', value: scopedEmps.length },
            { name: 'Att', value: scopedAtt.length },
            { name: 'Leave/OT', value: scopedLeave.length + scopedOt.length },
            { name: 'KPI', value: scopedKpi.length },
            { name: 'Docs', value: scopedDocs.length },
            { name: 'PR/Ctr', value: scopedPrs.length + scopedCtrs.length },
            { name: 'Assets', value: scopedAsts.length + vehicles.length }
          ].filter((d) => d.value > 0)}
        />
        <ModulePieChartCard
          accent="indigo"
          title={lang === 'lo' ? 'ສັດສ່ວນເພດພະນັກງານ (ຈາກຖານຂໍ້ມູນຈິງ)' : 'Workforce Gender Breakdown'}
          data={aggregateCounts(scopedEmps, (e) => formatGenderLabel(e.gender, lang))}
        />
        <ModuleBarChartCard
          accent="emerald"
          title={lang === 'lo' ? 'ລະດັບການສຶກສາພະນັກງານ' : 'Workforce Education Level'}
          data={aggregateCounts(scopedEmps, (e) => categorizeEducationLevel(e.educationLevel, e.generalEducation, lang))}
        />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {cards.map((c, idx) => (
          <div key={c.title} className={`border rounded-lg p-4 flex items-center justify-between gap-4 ${REPORT_CARD_ACCENTS[idx % REPORT_CARD_ACCENTS.length]}`}>
            <div className="space-y-1">
              <div className="text-sm font-semibold text-[#0B2447] dark:text-slate-100">{c.title}</div>
              <div className="text-xs text-slate-600 dark:text-slate-400 font-mono-tabular">
                {c.subtitle ? c.subtitle : `${c.count} scoped records`}
              </div>
            </div>
            <Button size="sm" variant="outline" disabled={c.disabled} onClick={c.action}>
              <Download className="w-4 h-4" /> CSV
            </Button>
          </div>
        ))}
      </div>
    </div>
  );
};
