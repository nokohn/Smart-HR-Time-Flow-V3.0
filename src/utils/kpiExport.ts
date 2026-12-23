import { formatDepartmentCode, formatVientianeDate } from '../services/firestoreService';
import { translateStatus } from './laoLabels';
import type {
  EmployeeRecord,
  KpiEvaluationRecord,
  LanguageCode,
  OrganizationalUnit
} from '../types/enterprise';

export interface KpiCsvExportInput {
  evaluations: KpiEvaluationRecord[];
  employees: EmployeeRecord[];
  units?: OrganizationalUnit[];
  lang: LanguageCode;
  cycleFilter?: string;
  statusFilter?: string | ReadonlyArray<string>;
  selectedDepartment?: string;
  exportedAtIso?: string;
}

export interface KpiCsvExportResult {
  filename: string;
  headers: string[];
  rows: Array<Array<string | number>>;
  exportedCount: number;
  averageScore: number | null;
}

export function formatKpiPerformanceGrade(score: number, lang: LanguageCode): string {
  const isLo = lang === 'lo';
  if (score >= 90) return isLo ? 'ດີເລີດ (A)' : 'Excellent (A)';
  if (score >= 80) return isLo ? 'ດີ (B)' : 'Good (B)';
  if (score >= 70) return isLo ? 'ຜ່ານເກນ (C)' : 'Satisfactory (C)';
  return isLo ? 'ຕ້ອງປັບປຸງ (D)' : 'Needs Improvement (D)';
}

export function formatKpiCycleType(
  cycleType: KpiEvaluationRecord['cycleType'],
  lang: LanguageCode
): string {
  const isLo = lang === 'lo';
  switch (cycleType) {
    case 'MONTHLY':
      return isLo ? 'ປະຈຳເດືອນ' : 'Monthly';
    case 'QUARTERLY':
      return isLo ? 'ປະຈຳໄຕມາດ' : 'Quarterly';
    case 'SEMIANNUAL':
      return isLo ? '6 ເດືອນ' : 'Semi-Annual';
    case 'ANNUAL':
      return isLo ? 'ປະຈຳປີ' : 'Annual';
    default:
      return cycleType;
  }
}

function slugifySegment(value: string): string {
  return (
    value
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'all'
  );
}

export function buildKpiEvaluationsCsvExport(input: KpiCsvExportInput): KpiCsvExportResult {
  const {
    evaluations,
    employees,
    units = [],
    lang,
    cycleFilter = 'ALL',
    statusFilter = 'ALL',
    selectedDepartment = 'ALL',
    exportedAtIso = new Date().toISOString()
  } = input;

  const isLo = lang === 'lo';
  const empMap = new Map(employees.map((e) => [e.id, e]));
  const unitMap = new Map<string, OrganizationalUnit>();
  units.forEach((u) => {
    unitMap.set(u.id, u);
    if (u.departmentId) unitMap.set(u.departmentId, u);
  });

  const filtered = evaluations.filter((rec) => {
    if (cycleFilter && cycleFilter !== 'ALL' && rec.cycleLabel !== cycleFilter) return false;
    if (Array.isArray(statusFilter)) {
      if (statusFilter.length > 0 && !statusFilter.includes(rec.status)) return false;
    } else if (statusFilter && statusFilter !== 'ALL' && rec.status !== statusFilter) {
      return false;
    }
    return true;
  });

  const sorted = [...filtered].sort((a, b) => {
    const cycleCmp = (b.cycleLabel || '').localeCompare(a.cycleLabel || '');
    if (cycleCmp !== 0) return cycleCmp;
    return (b.weightedScore || 0) - (a.weightedScore || 0);
  });

  const headers = isLo
    ? [
        'ລະຫັດການປະເມີນ',
        'ຮອບການປະເມີນ',
        'ປະເພດຮອບ',
        'ລະຫັດພະແນກ',
        'ຊື່ພະແນກ',
        'ລະຫັດພະນັກງານ',
        'ຊື່ ແລະ ນາມສະກຸນ',
        'ຕຳແໜ່ງງານ',
        'ໂຄງສ້າງນ້ຳໜັກອ້າງອີງ',
        'ຈຳນວນຕົວຊີ້ວັດ',
        'ລາຍລະອຽດຕົວຊີ້ວັດ (ນ້ຳໜັກ & ຄະແນນ)',
        'ນ້ຳໜັກລວມ (%)',
        'ຄະແນນຖ່ວງນ້ຳໜັກ',
        'ລະດັບຜົນງານ',
        'ສະຖານະ',
        'ຜູ້ອະນຸມັດ',
        'ວັນທີບັນທຶກ'
      ]
    : [
        'Evaluation ID',
        'Cycle Label',
        'Cycle Type',
        'Department Code',
        'Department Name',
        'Employee Code',
        'Employee Name',
        'Job Position',
        'Weight Config Ref',
        'Metrics Count',
        'Weighted Metrics Breakdown',
        'Total Weight (%)',
        'Weighted Score',
        'Performance Grade',
        'Status',
        'Approved By',
        'Recorded At (Vientiane)'
      ];

  const rows: Array<Array<string | number>> = sorted.map((rec) => {
    const emp = empMap.get(rec.employeeId);
    const unit = unitMap.get(rec.departmentId);
    const deptCode = formatDepartmentCode(unit?.code || rec.departmentId);
    const deptName = unit
      ? isLo
        ? unit.nameLo
        : unit.nameEn || unit.nameLo
      : deptCode;

    const empName = emp
      ? isLo
        ? emp.fullNameLo
        : emp.fullNameEn || emp.fullNameLo
      : rec.employeeId;

    const indicators = Array.isArray(rec.indicators) ? rec.indicators : [];
    const totalWeight = Math.round(
      indicators.reduce((sum, ind) => sum + (Number(ind.weightPercent) || 0), 0) * 100
    ) / 100;

    const breakdownText = indicators
      .map((ind) => {
        const score = Number.isFinite(Number(ind.supervisorScore))
          ? Number(ind.supervisorScore)
          : Number(ind.selfScore) || 0;
        return `${ind.name} (${ind.weightPercent}%: ${score}/100)`;
      })
      .join(' | ');

    const weightRef = rec.weightConfigId
      ? `${rec.weightConfigId} (v${rec.weightConfigVersion || 1})`
      : isLo
      ? 'ມາດຕະຖານ LHSE'
      : 'LHSE Standard';

    const roundedScore = Math.round((Number(rec.weightedScore) || 0) * 100) / 100;

    return [
      rec.id,
      rec.cycleLabel || '',
      formatKpiCycleType(rec.cycleType, lang),
      deptCode,
      deptName,
      emp?.employeeCode || '',
      empName,
      emp?.jobPositionTitle || '',
      weightRef,
      indicators.length,
      breakdownText,
      totalWeight,
      roundedScore,
      formatKpiPerformanceGrade(roundedScore, lang),
      translateStatus(rec.status, lang),
      rec.approvedBy || '',
      rec.createdAt ? formatVientianeDate(rec.createdAt) : ''
    ];
  });

  const averageScore =
    sorted.length > 0
      ? Math.round(
          (sorted.reduce((sum, r) => sum + (Number(r.weightedScore) || 0), 0) / sorted.length) * 100
        ) / 100
      : null;

  const datePart = exportedAtIso.slice(0, 10);
  const deptPart = slugifySegment(
    selectedDepartment && selectedDepartment !== 'ALL'
      ? formatDepartmentCode(selectedDepartment)
      : 'all-depts'
  );
  const cyclePart = slugifySegment(cycleFilter && cycleFilter !== 'ALL' ? cycleFilter : 'all-cycles');
  const filename = `lhse-kpi-evaluations-${deptPart}-${cyclePart}-${datePart}.csv`;

  return {
    filename,
    headers,
    rows,
    exportedCount: sorted.length,
    averageScore
  };
}
