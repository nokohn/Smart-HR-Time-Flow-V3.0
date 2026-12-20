import React from 'react';
import {
  FileText,
  Printer,
  RotateCcw,
  ShieldCheck,
  X,
  Loader2,
  Building2,
  FileSignature
} from 'lucide-react';
import { Button } from '../../components/ui';
import { useToast } from '../../hooks/useToast';
import { formatDepartmentCode, writeAuditLog } from '../../services/firestoreService';
import {
  buildDepartmentSummaryPrintHtml,
  buildDepartmentSummaryReportData,
  generateDepartmentReportReference,
  getBudgetStatusText,
  getClassificationLabel,
  getDefaultSignatories,
  getKpiStatusText,
  printHtmlDocument,
  type DepartmentSummaryReportOptions,
  type DepartmentSummarySectionsConfig,
  type DepartmentSummarySignatories
} from '../../utils/departmentSummaryReport';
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
import { LhseLogo } from '../../components/brand/LhseLogo';

/**
 * Official LHSE logo (header variant) and corporate stamp seal (stamp variant).
 */
export const LhseOfficialSeal: React.FC<{
  size?: number;
  variant?: 'header' | 'stamp';
  className?: string;
}> = ({ size = 76, variant = 'header', className }) => {
  const isStamp = variant === 'stamp';
  const primary = '#0B2447';
  const accent = isStamp ? '#0755AD' : '#B4831D';
  const fillBg = isStamp ? 'none' : '#F8FAFC';
  const uid = React.useId().replace(/[^a-zA-Z0-9_-]/g, '');

  if (!isStamp) {
    return <LhseLogo size={size} variant="emblem" ariaLabel="Official LHSE Seal" className={className} />;
  }

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 140 140"
      role="img"
      aria-label="Official LHSE Seal"
      className={className}
    >
      <defs>
        <path id={`lhseTop_${uid}`} d="M 22,70 A 48,48 0 1,1 118,70" />
        <path id={`lhseBot_${uid}`} d="M 118,74 A 48,48 0 1,1 22,74" />
      </defs>
      <circle cx="70" cy="70" r="66" fill={fillBg} stroke={primary} strokeWidth="2.8" />
      <circle
        cx="70"
        cy="70"
        r="61"
        fill="none"
        stroke={accent}
        strokeWidth="1.2"
        strokeDasharray="3 2"
      />
      <circle cx="70" cy="70" r="40" fill="none" stroke={primary} strokeWidth="1.4" />
      <circle cx="70" cy="70" r="36.5" fill="none" stroke={accent} strokeWidth="0.9" />
      <text
        fontFamily="'Plus Jakarta Sans', sans-serif"
        fontSize="7.6"
        fontWeight="700"
        fill={primary}
        letterSpacing="1.2"
      >
        <textPath href={`#lhseTop_${uid}`} startOffset="50%" textAnchor="middle">
          LAO STATE ENTERPRISE HOLDING
        </textPath>
      </text>
      <text
        fontFamily="'Phetsarath OT', 'Phetsarath', sans-serif"
        fontSize="8.2"
        fontWeight="700"
        fill={primary}
      >
        <textPath href={`#lhseBot_${uid}`} startOffset="50%" textAnchor="middle">
          ລັດວິສາຫະກິດຖືຮຸ້ນລາວ
        </textPath>
      </text>
      <polygon
        points="15,70 17.5,68.5 18.5,66 19.5,68.5 22,70 19.5,71.5 18.5,74 17.5,71.5"
        fill={accent}
      />
      <polygon
        points="118,70 120.5,68.5 121.5,66 122.5,68.5 125,70 122.5,71.5 121.5,74 120.5,71.5"
        fill={accent}
      />
      <path
        d="M 70 40 L 89 47 L 89 67 C 89 81 79 91 70 96 C 61 91 51 81 51 67 L 51 47 Z"
        fill={isStamp ? 'none' : '#0B2447'}
        stroke={primary}
        strokeWidth="1.8"
      />
      <polygon
        points="70,45 71.7,50 77,50 72.7,53 74.3,58 70,55 65.7,58 67.3,53 63,50 68.3,50"
        fill={accent}
      />
      <rect x="59" y="61" width="3.5" height="12" rx="0.6" fill={isStamp ? primary : '#FFFFFF'} />
      <rect x="65.2" y="58.5" width="3.5" height="14.5" rx="0.6" fill={isStamp ? primary : '#FFFFFF'} />
      <rect x="71.4" y="58.5" width="3.5" height="14.5" rx="0.6" fill={isStamp ? primary : '#FFFFFF'} />
      <rect x="77.5" y="61" width="3.5" height="12" rx="0.6" fill={isStamp ? primary : '#FFFFFF'} />
      <line x1="57" y1="74.5" x2="83" y2="74.5" stroke={accent} strokeWidth="1.4" />
      <text
        x="70"
        y="86.5"
        textAnchor="middle"
        fontFamily="'Plus Jakarta Sans', sans-serif"
        fontSize="11.5"
        fontWeight="800"
        fill={isStamp ? primary : '#FFFFFF'}
        letterSpacing="1.4"
      >
        LHSE
      </text>
    </svg>
  );
};

export interface DepartmentSummaryPdfModalProps {
  open: boolean;
  onClose: () => void;
  profile: UserProfile;
  lang: LanguageCode;
  initialDepartmentId: string;
  units: OrganizationalUnit[];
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
}

function getCurrentVientianeYear(): number {
  try {
    const y = Number(
      new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Vientiane', year: 'numeric' }).format(
        new Date()
      )
    );
    if (Number.isFinite(y) && y >= 2020) return y;
  } catch {
    // fallback below
  }
  return new Date().getFullYear();
}

function getCurrentQuarterLabel(lang: LanguageCode, fy: number): string {
  const m = new Date().getMonth() + 1;
  const q = Math.ceil(m / 3);
  return lang === 'lo' ? `ໄຕມາດ ${q} / ປີ ${fy}` : `Q${q} / FY ${fy}`;
}

export const DepartmentSummaryPdfModal: React.FC<DepartmentSummaryPdfModalProps> = ({
  open,
  onClose,
  profile,
  lang,
  initialDepartmentId,
  units,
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
  const { pushToast } = useToast();
  const isLo = lang === 'lo';
  const defaultFy = React.useMemo(() => getCurrentVientianeYear(), []);

  const isCrossDept = ['SUPER_ADMIN', 'HR_ADMIN', 'EXECUTIVE_USER', 'AUDITOR'].includes(
    profile.roleTemplate
  );

  const authorizedUnits = React.useMemo(() => {
    if (isCrossDept) return units;
    return units.filter(
      (u) =>
        u.departmentId === profile.departmentId ||
        profile.departmentScopes.includes(u.departmentId)
    );
  }, [isCrossDept, units, profile.departmentId, profile.departmentScopes]);

  const resolveInitialDept = React.useCallback(() => {
    if (!isCrossDept) {
      return profile.departmentId;
    }
    if (initialDepartmentId && initialDepartmentId !== 'ALL') {
      const exists = authorizedUnits.some((u) => u.departmentId === initialDepartmentId);
      if (exists) return initialDepartmentId;
    }
    return initialDepartmentId || 'ALL';
  }, [isCrossDept, profile.departmentId, initialDepartmentId, authorizedUnits]);

  const [targetDeptId, setTargetDeptId] = React.useState<string>(resolveInitialDept);
  const [fiscalYear, setFiscalYear] = React.useState<number>(defaultFy);
  const [referenceNumber, setReferenceNumber] = React.useState<string>(() =>
    generateDepartmentReportReference(resolveInitialDept())
  );
  const [reportPeriodLabel, setReportPeriodLabel] = React.useState<string>(() =>
    getCurrentQuarterLabel(lang, defaultFy)
  );
  const [classification, setClassification] =
    React.useState<DepartmentSummaryReportOptions['classification']>('OFFICIAL_INTERNAL');
  const [remarks, setRemarks] = React.useState<string>('');
  const [exporting, setExporting] = React.useState(false);

  const [sections, setSections] = React.useState<DepartmentSummarySectionsConfig>({
    includeOverview: true,
    includeKpi: true,
    includeBudget: true,
    includeAttendanceLeave: true,
    includeRoster: true,
    includeSignatureBlock: true,
    includeOfficialSeal: true
  });

  const [signatories, setSignatories] = React.useState<DepartmentSummarySignatories>(() =>
    getDefaultSignatories(profile, 'ALL', '', lang)
  );

  // Reset department & defaults cleanly whenever modal opens with a new target
  React.useEffect(() => {
    if (!open) return;
    const dept = resolveInitialDept();
    setTargetDeptId(dept);
    const unit = units.find((u) => u.departmentId === dept);
    const code = dept === 'ALL' ? 'ALL' : formatDepartmentCode(unit?.code || dept);
    const name = unit ? (lang === 'lo' ? unit.nameLo : unit.nameEn) : code;
    setReferenceNumber(generateDepartmentReportReference(code));
    setReportPeriodLabel(getCurrentQuarterLabel(lang, fiscalYear));
    setSignatories(getDefaultSignatories(profile, code, name, lang));
  }, [open, initialDepartmentId, lang]);

  // Close on Escape key
  React.useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const handleDepartmentSelect = (nextDeptId: string) => {
    setTargetDeptId(nextDeptId);
    const unit = units.find((u) => u.departmentId === nextDeptId);
    const code = nextDeptId === 'ALL' ? 'ALL' : formatDepartmentCode(unit?.code || nextDeptId);
    const name = unit ? (isLo ? unit.nameLo : unit.nameEn) : code;
    setReferenceNumber(generateDepartmentReportReference(code));
    setSignatories((prev) => {
      const defaults = getDefaultSignatories(profile, code, name, lang);
      return {
        ...prev,
        reviewedByTitle: defaults.reviewedByTitle,
        approvedByTitle: defaults.approvedByTitle
      };
    });
  };

  const handleResetDefaults = () => {
    const unit = units.find((u) => u.departmentId === targetDeptId);
    const code = targetDeptId === 'ALL' ? 'ALL' : formatDepartmentCode(unit?.code || targetDeptId);
    const name = unit ? (isLo ? unit.nameLo : unit.nameEn) : code;
    setFiscalYear(defaultFy);
    setReferenceNumber(generateDepartmentReportReference(code));
    setReportPeriodLabel(getCurrentQuarterLabel(lang, defaultFy));
    setClassification('OFFICIAL_INTERNAL');
    setRemarks('');
    setSections({
      includeOverview: true,
      includeKpi: true,
      includeBudget: true,
      includeAttendanceLeave: true,
      includeRoster: true,
      includeSignatureBlock: true,
      includeOfficialSeal: true
    });
    setSignatories(getDefaultSignatories(profile, code, name, lang));
  };

  const reportData = React.useMemo(
    () =>
      buildDepartmentSummaryReportData({
        profile,
        lang,
        departmentId: targetDeptId,
        fiscalYear,
        units: authorizedUnits.length > 0 ? authorizedUnits : units,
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
        departmentBudgets,
        businessTrips,
        trainingEnrollments,
        benefitRequests
      }),
    [
      profile,
      lang,
      targetDeptId,
      fiscalYear,
      authorizedUnits,
      units,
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
      departmentBudgets,
      businessTrips,
      trainingEnrollments,
      benefitRequests
    ]
  );

  const reportOptions: DepartmentSummaryReportOptions = React.useMemo(
    () => ({
      referenceNumber: referenceNumber.trim() || generateDepartmentReportReference(reportData.departmentCode),
      reportPeriodLabel: reportPeriodLabel.trim() || getCurrentQuarterLabel(lang, fiscalYear),
      fiscalYear,
      classification,
      remarks,
      sections,
      signatories
    }),
    [
      referenceNumber,
      reportData.departmentCode,
      reportPeriodLabel,
      lang,
      fiscalYear,
      classification,
      remarks,
      sections,
      signatories
    ]
  );

  const handleExportPdf = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const html = buildDepartmentSummaryPrintHtml(reportData, reportOptions, lang);
      await writeAuditLog(
        profile,
        'DEPARTMENT_SUMMARY_EXPORTED_PDF',
        'DEPARTMENT_SUMMARY_REPORT',
        reportOptions.referenceNumber,
        'SUCCESS',
        `Exported official LHSE department summary PDF for ${reportData.departmentCode} (FY ${fiscalYear}, Ref=${reportOptions.referenceNumber}).`,
        reportData.isConsolidated ? undefined : reportData.departmentId
      ).catch(() => {});

      pushToast(
        'info',
        isLo
          ? `ກຳລັງເປີດໜ້າພິມ / ບັນທຶກ PDF ທາງການ (${reportOptions.referenceNumber})...`
          : `Opening official A4 PDF print dialog (${reportOptions.referenceNumber})...`
      );

      await printHtmlDocument(html);
    } catch (err) {
      pushToast(
        'error',
        isLo
          ? `ບໍ່ສາມາດສ້າງລາຍງານ PDF ໄດ້: ${err instanceof Error ? err.message : 'ເກີດຂໍ້ຜິດພາດ'}`
          : `Failed to export PDF report: ${err instanceof Error ? err.message : 'Unknown error'}`
      );
    } finally {
      setExporting(false);
    }
  };

  if (!open) return null;

  const issueDateStr = reportData.generatedAtIso.slice(0, 10);
  const toggleSection = (key: keyof DepartmentSummarySectionsConfig) =>
    setSections((prev) => ({ ...prev, [key]: !prev[key] }));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-[2px] p-3 md:p-5 no-print"
      role="dialog"
      aria-modal="true"
      aria-label={isLo ? 'ສົ່ງອອກ PDF ບົດລາຍງານສະຫຼຸບພະແນກ' : 'Export Official Department Summary PDF'}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-7xl h-[92vh] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl flex flex-col overflow-hidden">
        {/* Modal Top Header */}
        <div className="flex items-center justify-between gap-4 px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[#0B2447] text-white flex items-center justify-center shrink-0">
              <FileText className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-950 dark:text-white truncate">
                {isLo
                  ? 'ສົ່ງອອກ PDF ບົດລາຍງານສະຫຼຸບພະແນກ (ກາປະທັບທາງການ LHSE)'
                  : 'Official Department Summary Report — PDF Export'}
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 truncate">
                {isLo
                  ? 'ຮູບແບບເອກະສານທາງການ A4 ລວງຕັ້ງ · ຫົວເຈ້ຍກາປະທັບ LHSE · ຊ່ອງລາຍເຊັນອະນຸມັດ 3 ລະດັບ'
                  : 'Official A4 Portrait layout · LHSE corporate seal header · 3-tier authorization signature block'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={handleResetDefaults}
              className="whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{isLo ? 'ຄ່າເລີ່ມຕົ້ນ' : 'Reset'}</span>
            </Button>
            <Button
              size="sm"
              onClick={handleExportPdf}
              disabled={exporting}
              className="whitespace-nowrap shrink-0"
            >
              {exporting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Printer className="w-4 h-4" />
              )}
              <span>
                {exporting
                  ? isLo
                    ? 'ກຳລັງຈັດກຽມ PDF...'
                    : 'Preparing PDF...'
                  : isLo
                  ? 'ພິມ / ບັນທຶກ PDF'
                  : 'Export Official PDF'}
              </span>
            </Button>
            <button
              type="button"
              onClick={onClose}
              aria-label={isLo ? 'ປິດ' : 'Close'}
              className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Main Split Body: Left Config Panel + Right Live A4 Preview */}
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
          {/* Left Configuration Column */}
          <aside className="w-full lg:w-[350px] xl:w-[375px] shrink-0 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 overflow-y-auto p-4 md:p-5 space-y-5 bg-white dark:bg-slate-900">
            {/* 1. Scope & Document Control */}
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold text-[#0B2447] dark:text-sky-300">
                <Building2 className="w-3.5 h-3.5" />
                <span>{isLo ? 'ຂອບເຂດພະແນກ ແລະ ຂໍ້ມູນເອກະສານ' : 'Department Scope & Document Control'}</span>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {isLo ? 'ເລືອກພະແນກ / ໜ່ວຍງານ' : 'Department / Unit'}
                </label>
                <select
                  value={targetDeptId}
                  onChange={(e) => handleDepartmentSelect(e.target.value)}
                  disabled={!isCrossDept}
                  className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-[#0755AD] disabled:opacity-65"
                >
                  {isCrossDept && (
                    <option value="ALL">
                      {isLo ? 'ALL · ສະຫຼຸບລວມທຸກພະແນກ (Consolidated)' : 'ALL · Consolidated All Departments'}
                    </option>
                  )}
                  {(authorizedUnits.length > 0 ? authorizedUnits : units).map((u) => (
                    <option key={u.id} value={u.departmentId}>
                      {formatDepartmentCode(u.code)} · {isLo ? u.nameLo : u.nameEn}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {isLo ? 'ເລກທີເອກະສານ' : 'Reference No.'}
                  </label>
                  <input
                    type="text"
                    value={referenceNumber}
                    onChange={(e) => setReferenceNumber(e.target.value)}
                    className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 px-2.5 py-1.5 text-xs font-mono-tabular focus:outline-none focus:ring-2 focus:ring-[#0755AD]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {isLo ? 'ປີງົບປະມານ' : 'Fiscal Year'}
                  </label>
                  <input
                    type="number"
                    min={2020}
                    max={2040}
                    value={fiscalYear}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (Number.isFinite(val)) setFiscalYear(val);
                    }}
                    className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 px-2.5 py-1.5 text-xs font-mono-tabular focus:outline-none focus:ring-2 focus:ring-[#0755AD]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {isLo ? 'ໄລຍະລາຍງານ' : 'Reporting Period'}
                  </label>
                  <input
                    type="text"
                    value={reportPeriodLabel}
                    onChange={(e) => setReportPeriodLabel(e.target.value)}
                    className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#0755AD]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {isLo ? 'ຊັ້ນຄວາມລັບ' : 'Classification'}
                  </label>
                  <select
                    value={classification}
                    onChange={(e) =>
                      setClassification(
                        e.target.value as DepartmentSummaryReportOptions['classification']
                      )
                    }
                    className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#0755AD]"
                  >
                    <option value="OFFICIAL_INTERNAL">
                      {isLo ? 'ເອກະສານທາງການພາຍໃນ' : 'Official Internal'}
                    </option>
                    <option value="CONFIDENTIAL">
                      {isLo ? 'ເອກະສານລັບພາຍໃນ' : 'Confidential'}
                    </option>
                    <option value="PUBLIC_RELEASE">
                      {isLo ? 'ເຜີຍແຜ່ທົ່ວໄປ' : 'Official Public'}
                    </option>
                  </select>
                </div>
              </div>
            </div>

            {/* 2. Included Sections */}
            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-bold text-[#0B2447] dark:text-sky-300">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>{isLo ? 'ອົງປະກອບຂອງບົດລາຍງານ' : 'Report Sections & Seal'}</span>
              </div>

              <div className="grid grid-cols-1 gap-1.5">
                {(
                  [
                    ['includeOfficialSeal', isLo ? 'ກາປະທັບທາງການ LHSE (ຫົວເຈ້ຍ & ຊ່ອງປະທັບຕາ)' : 'Official LHSE Corporate Seal (Header & Stamp)'],
                    ['includeOverview', isLo ? '01. ສະຫຼຸບຕົວຊີ້ວັດຫຼັກ & ຂໍ້ສັງເກດ' : '01. Executive KPIs & Highlights'],
                    ['includeKpi', isLo ? '02. ຜົນການປະເມີນ KPI / ຕາຕະລາງສົມທຽບ' : '02. KPI Scorecards / Dept Matrix'],
                    ['includeBudget', isLo ? '03. ງົບປະມານ, ການຈັດຊື້ & ການດຳເນີນງານ' : '03. Budget, Procurement & Ops'],
                    ['includeAttendanceLeave', isLo ? '04. ການເຂົ້າ-ອອກວຽກ, ລາພັກ & ປະຊາກອນ' : '04. Attendance, Leave & Demographics'],
                    ['includeRoster', isLo ? '05. ບັນຊີລາຍຊື່ພະນັກງານໃນຂອບເຂດ' : '05. Personnel Roster Table'],
                    ['includeSignatureBlock', isLo ? 'ຊ່ອງລົງລາຍເຊັນອະນຸມັດ 3 ລະດັບ' : '3-Tier Authorization Signature Block']
                  ] as Array<[keyof DepartmentSummarySectionsConfig, string]>
                ).map(([key, label]) => (
                  <label
                    key={key}
                    className="flex items-center gap-2.5 py-1 text-xs text-slate-800 dark:text-slate-200 cursor-pointer select-none"
                  >
                    <input
                      type="checkbox"
                      checked={sections[key]}
                      onChange={() => toggleSection(key)}
                      className="w-4 h-4 rounded border-slate-300 text-[#0755AD] focus:ring-[#0755AD]"
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            </div>

            {/* 3. Signatories */}
            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold text-[#0B2447] dark:text-sky-300">
                <FileSignature className="w-3.5 h-3.5" />
                <span>{isLo ? 'ກຳນົດຜູ້ລົງລາຍເຊັນ (Signature Blocks)' : 'Authorization Signatories'}</span>
              </div>

              <div className="space-y-2.5">
                <div className="space-y-1">
                  <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                    {isLo ? '1. ຜູ້ສ້າງລາຍງານ (Prepared By)' : '1. Prepared By'}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      placeholder={isLo ? 'ຊື່-ນາມສະກຸນ' : 'Full name'}
                      value={signatories.preparedByName}
                      onChange={(e) =>
                        setSignatories((s) => ({ ...s, preparedByName: e.target.value }))
                      }
                      className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#0755AD]"
                    />
                    <input
                      type="text"
                      placeholder={isLo ? 'ຕຳແໜ່ງ' : 'Title / Role'}
                      value={signatories.preparedByTitle}
                      onChange={(e) =>
                        setSignatories((s) => ({ ...s, preparedByTitle: e.target.value }))
                      }
                      className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#0755AD]"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                    {isLo ? '2. ຜູ້ກວດສອບ (Reviewed By)' : '2. Reviewed & Verified By'}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      placeholder={isLo ? 'ຊື່-ນາມສະກຸນ (ວ່າງໄວ້ໄດ້)' : 'Full name (optional)'}
                      value={signatories.reviewedByName}
                      onChange={(e) =>
                        setSignatories((s) => ({ ...s, reviewedByName: e.target.value }))
                      }
                      className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#0755AD]"
                    />
                    <input
                      type="text"
                      placeholder={isLo ? 'ຕຳແໜ່ງ' : 'Title / Role'}
                      value={signatories.reviewedByTitle}
                      onChange={(e) =>
                        setSignatories((s) => ({ ...s, reviewedByTitle: e.target.value }))
                      }
                      className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#0755AD]"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                    {isLo ? '3. ຜູ້ອະນຸມັດ (Approved By)' : '3. Approved By'}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      placeholder={isLo ? 'ຊື່-ນາມສະກຸນ (ວ່າງໄວ້ໄດ້)' : 'Full name (optional)'}
                      value={signatories.approvedByName}
                      onChange={(e) =>
                        setSignatories((s) => ({ ...s, approvedByName: e.target.value }))
                      }
                      className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#0755AD]"
                    />
                    <input
                      type="text"
                      placeholder={isLo ? 'ຕຳແໜ່ງ' : 'Title / Role'}
                      value={signatories.approvedByTitle}
                      onChange={(e) =>
                        setSignatories((s) => ({ ...s, approvedByTitle: e.target.value }))
                      }
                      className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#0755AD]"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* 4. Optional Remarks */}
            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {isLo ? 'ຄຳເຫັນເພີ່ມເຕີມ / ຂໍ້ສະເໜີແນະ (ທາງເລືອກ)' : 'Departmental Remarks (Optional)'}
              </label>
              <textarea
                rows={3}
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder={
                  isLo
                    ? 'ລະບຸຂໍ້ສະເໜີແນະ ຫຼື ໝາຍເຫດເພີ່ມເຕີມສຳລັບຄະນະອຳນວຍການ...'
                    : 'Add executive notes or action recommendations for management...'
                }
                className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 px-2.5 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-[#0755AD] resize-none"
              />
            </div>
          </aside>

          {/* Right Live Institutional A4 Preview Canvas */}
          <div className="flex-1 min-w-0 overflow-y-auto bg-slate-200/75 dark:bg-slate-950 p-4 md:p-7">
            <div className="max-w-[794px] mx-auto bg-white text-slate-900 shadow-lg border border-slate-300 rounded-sm p-6 md:p-9 space-y-5 font-lao">
              {/* National Header */}
              <div className="text-center space-y-0.5">
                <p className="text-[13px] font-bold text-[#0B2447]">
                  {isLo
                    ? 'ສາທາລະນະລັດ ປະຊາທິປະໄຕ ປະຊາຊົນລາວ'
                    : "LAO PEOPLE'S DEMOCRATIC REPUBLIC"}
                </p>
                <p className="text-[11px] text-slate-700">
                  {isLo
                    ? 'ສັນຕິພາບ ເອກະລາດ ປະຊາທິປະໄຕ ເອກະພາບ ວັດທະນາຖາວອນ'
                    : 'Peace Independence Democracy Unity Prosperity'}
                </p>
                <div className="w-24 h-0.5 mx-auto mt-1 bg-gradient-to-r from-transparent via-[#B4831D] to-transparent" />
              </div>

              {/* Official LHSE Seal Letterhead */}
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-3 border-b-2 border-[#0B2447]">
                <div className="flex items-center gap-3.5">
                  {sections.includeOfficialSeal && (
                    <LhseOfficialSeal size={74} variant="header" className="shrink-0" />
                  )}
                  <div>
                    <div className="text-sm font-bold text-[#0B2447] leading-snug">
                      ລັດວິສາຫະກິດຖືຮຸ້ນລາວ (LHSE)
                    </div>
                    <div className="text-[11px] font-bold text-[#0755AD] tracking-wide uppercase">
                      Lao State Enterprise Holding
                    </div>
                    <div className="text-[11px] text-slate-700 mt-0.5">
                      <span className="font-semibold">{reportData.departmentDisplayName}</span>
                      {!reportData.isConsolidated && (
                        <>
                          {' · '}
                          <span className="font-mono-tabular">{reportData.departmentCode}</span>
                        </>
                      )}
                      {' · '}
                      <span>{reportData.unitTypeLabel}</span>
                    </div>
                  </div>
                </div>

                <div className="text-[10.5px] text-slate-800 border border-slate-300 bg-slate-50 rounded px-3 py-2 min-w-[205px] space-y-0.5">
                  <div className="flex justify-between gap-3">
                    <span className="text-slate-500">{isLo ? 'ເລກທີ:' : 'Ref No.:'}</span>
                    <span className="font-mono-tabular font-bold">{reportOptions.referenceNumber}</span>
                  </div>
                  <div className="flex justify-between gap-3">
                    <span className="text-slate-500">{isLo ? 'ວັນທີອອກ:' : 'Issue Date:'}</span>
                    <span className="font-mono-tabular">{issueDateStr}</span>
                  </div>
                  <div className="flex justify-between gap-3">
                    <span className="text-slate-500">{isLo ? 'ໄລຍະລາຍງານ:' : 'Period:'}</span>
                    <span className="font-mono-tabular">{reportOptions.reportPeriodLabel}</span>
                  </div>
                  <div className="flex justify-between gap-3">
                    <span className="text-slate-500">{isLo ? 'ປີງົບປະມານ:' : 'Fiscal Year:'}</span>
                    <span className="font-mono-tabular">{fiscalYear}</span>
                  </div>
                  <div className="pt-1 text-right">
                    <span className="inline-block px-1.5 py-0.5 border border-[#0B2447] text-[#0B2447] text-[9px] font-bold tracking-wider rounded-xs">
                      {getClassificationLabel(classification, lang)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Document Title */}
              <div className="text-center py-2.5 px-4 bg-slate-50 border border-slate-300 rounded">
                <h1 className="text-[15px] font-bold text-[#0B2447]">
                  {isLo
                    ? 'ບົດລາຍງານສະຫຼຸບຜົນການດຳເນີນງານປະຈຳພະແນກ'
                    : 'OFFICIAL DEPARTMENT SUMMARY REPORT'}
                </h1>
                <p className="text-[11px] text-slate-700 mt-0.5">
                  {reportData.isConsolidated
                    ? isLo
                      ? 'ສະຫຼຸບລວມທຸກພະແນກໃນຂອບເຂດສິດ · ລັດວິສາຫະກິດຖືຮຸ້ນລາວ (LHSE)'
                      : 'Consolidated All Authorized Departments · Lao State Enterprise Holding (LHSE)'
                    : `${reportData.departmentNameLo} (${reportData.departmentCode}) · ${reportData.departmentNameEn}`}
                </p>
              </div>

              {/* 01. Executive Summary KPIs */}
              {sections.includeOverview && (
                <section className="space-y-2.5">
                  <div className="flex items-center gap-2 border-b border-slate-300 pb-1">
                    <span className="px-1.5 py-0.5 bg-[#0B2447] text-white text-[10px] font-mono-tabular font-bold rounded-xs">
                      01
                    </span>
                    <h3 className="text-xs font-bold text-[#0B2447]">
                      {isLo ? 'ສະຫຼຸບຕົວຊີ້ວັດຫຼັກຂອງພະແນກ' : 'Executive Key Performance Summary'}
                    </h3>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <div className="border border-slate-300 rounded p-2.5">
                      <div className="text-[10px] font-semibold text-slate-600">
                        {isLo ? 'ພະນັກງານປະຈຳການ' : 'Active Personnel'}
                      </div>
                      <div className="text-base font-bold font-mono-tabular text-slate-900 mt-0.5">
                        {reportData.workforce.activeCount}
                      </div>
                      <div className="text-[9.5px] text-slate-600">
                        {isLo
                          ? `ທັງໝົດ ${reportData.workforce.totalCount} (ຊາຍ ${reportData.workforce.maleCount} / ຍິງ ${reportData.workforce.femaleCount})`
                          : `${reportData.workforce.totalCount} total (M ${reportData.workforce.maleCount} / F ${reportData.workforce.femaleCount})`}
                      </div>
                    </div>

                    <div className="border border-slate-300 rounded p-2.5">
                      <div className="text-[10px] font-semibold text-slate-600">
                        {isLo ? 'ຄະແນນ KPI ສະເລ່ຍ' : 'Department KPI Score'}
                      </div>
                      <div className="text-base font-bold font-mono-tabular text-[#0B2447] mt-0.5">
                        {reportData.kpi.overallScore !== null
                          ? `${reportData.kpi.overallScore.toFixed(1)} / 100`
                          : '—'}
                      </div>
                      <div className="text-[9.5px] text-slate-600">
                        {getKpiStatusText(reportData.kpi.status, lang)}
                      </div>
                    </div>

                    <div className="border border-slate-300 rounded p-2.5">
                      <div className="text-[10px] font-semibold text-slate-600">
                        {isLo ? 'ອັດຕາໃຊ້ງົບປະມານ' : 'Budget Utilization'}
                      </div>
                      <div className="text-base font-bold font-mono-tabular text-slate-900 mt-0.5">
                        {reportData.financeAndBudget.utilizationPct.toFixed(1)}%
                      </div>
                      <div className="text-[9.5px] text-slate-600">
                        {getBudgetStatusText(reportData.financeAndBudget.budgetStatus, lang)} · FY{' '}
                        {fiscalYear}
                      </div>
                    </div>

                    <div className="border border-slate-300 rounded p-2.5">
                      <div className="text-[10px] font-semibold text-slate-600">
                        {isLo ? 'ລາພັກລໍຖ້າ / ອະນຸມັດ' : 'Pending / Approved Leave'}
                      </div>
                      <div className="text-base font-bold font-mono-tabular text-slate-900 mt-0.5">
                        {reportData.attendanceAndLeave.leavePendingCount} /{' '}
                        {reportData.attendanceAndLeave.leaveApprovedDays}d
                      </div>
                      <div className="text-[9.5px] text-slate-600">
                        {reportData.attendanceAndLeave.totalAttendanceEvents}{' '}
                        {isLo ? 'ບັນທຶກເວລາ' : 'attendance logs'}
                      </div>
                    </div>
                  </div>

                  <div className="border border-slate-300 bg-slate-50 rounded p-2.5">
                    <div className="text-[10px] font-bold text-[#0B2447] mb-1">
                      {isLo ? 'ຂໍ້ສັງເກດຫຼັກຈາກຂໍ້ມູນລະບົບ' : 'Key Operational Highlights'}
                    </div>
                    <ul className="list-disc pl-4 text-[10.5px] text-slate-800 space-y-0.5">
                      {reportData.highlights.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                  </div>
                </section>
              )}

              {/* 02. KPI Matrix / Evaluation Summary */}
              {sections.includeKpi && (
                <section className="space-y-2">
                  <div className="flex items-center gap-2 border-b border-slate-300 pb-1">
                    <span className="px-1.5 py-0.5 bg-[#0B2447] text-white text-[10px] font-mono-tabular font-bold rounded-xs">
                      02
                    </span>
                    <h3 className="text-xs font-bold text-[#0B2447]">
                      {reportData.isConsolidated
                        ? isLo
                          ? 'ຕາຕະລາງສົມທຽບຜົນງານ ແລະ ງົບປະມານແຍກຕາມພະແນກ'
                          : 'Department Comparative Performance & Budget Matrix'
                        : isLo
                        ? 'ຜົນການປະເມີນ KPI ຂອງພະແນກ'
                        : 'Departmental KPI Evaluation Summary'}
                    </h3>
                  </div>

                  <div className="overflow-x-auto">
                    {reportData.isConsolidated ? (
                      <table className="w-full border-collapse text-[10.5px]">
                        <thead>
                          <tr className="bg-[#0B2447] text-white">
                            <th className="border border-[#0B2447] px-2 py-1 text-left">{isLo ? 'ລະຫັດ' : 'Code'}</th>
                            <th className="border border-[#0B2447] px-2 py-1 text-left">{isLo ? 'ພະແນກ' : 'Department'}</th>
                            <th className="border border-[#0B2447] px-2 py-1 text-right">{isLo ? 'ບຸກຄະລາກອນ' : 'Staff'}</th>
                            <th className="border border-[#0B2447] px-2 py-1 text-right">KPI</th>
                            <th className="border border-[#0B2447] px-2 py-1 text-right">{isLo ? 'ງົບປະມານ' : 'Allocated'}</th>
                            <th className="border border-[#0B2447] px-2 py-1 text-right">{isLo ? 'ໃຊ້ງົບ %' : 'Util %'}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {reportData.comparisonRows.map((row) => (
                            <tr key={row.departmentId} className="even:bg-slate-50">
                              <td className="border border-slate-300 px-2 py-1 font-mono-tabular font-bold">{row.code}</td>
                              <td className="border border-slate-300 px-2 py-1">{row.name}</td>
                              <td className="border border-slate-300 px-2 py-1 text-right font-mono-tabular">
                                {row.activeEmployees}/{row.totalEmployees}
                              </td>
                              <td className="border border-slate-300 px-2 py-1 text-right font-mono-tabular font-bold">
                                {row.kpiScore !== null ? row.kpiScore.toFixed(1) : '—'}
                              </td>
                              <td className="border border-slate-300 px-2 py-1 text-right font-mono-tabular">
                                {formatCurrencyLak(row.allocatedBudgetLak, lang)}
                              </td>
                              <td className="border border-slate-300 px-2 py-1 text-right font-mono-tabular">
                                {row.budgetUtilizationPct.toFixed(1)}%
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    ) : (
                      <table className="w-full border-collapse text-[10.5px]">
                        <thead>
                          <tr className="bg-[#0B2447] text-white">
                            <th className="border border-[#0B2447] px-2 py-1 text-left">{isLo ? 'ຮອບປະເມີນ' : 'Cycle'}</th>
                            <th className="border border-[#0B2447] px-2 py-1 text-left">{isLo ? 'ພະນັກງານ' : 'Employee'}</th>
                            <th className="border border-[#0B2447] px-2 py-1 text-right">{isLo ? 'ຄະແນນ' : 'Score'}</th>
                            <th className="border border-[#0B2447] px-2 py-1 text-center">{isLo ? 'ສະຖານະ' : 'Status'}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {reportData.kpi.recentEvaluations.length === 0 ? (
                            <tr>
                              <td colSpan={4} className="border border-slate-300 px-3 py-2 text-center text-slate-500">
                                {isLo ? 'ຍັງບໍ່ມີບັນທຶກການປະເມີນ KPI' : 'No KPI evaluation records found'}
                              </td>
                            </tr>
                          ) : (
                            reportData.kpi.recentEvaluations.map((ev, i) => (
                              <tr key={`${ev.cycleLabel}-${i}`} className="even:bg-slate-50">
                                <td className="border border-slate-300 px-2 py-1 font-mono-tabular">{ev.cycleLabel}</td>
                                <td className="border border-slate-300 px-2 py-1">{ev.employeeName}</td>
                                <td className="border border-slate-300 px-2 py-1 text-right font-mono-tabular font-bold">
                                  {ev.weightedScore.toFixed(1)}
                                </td>
                                <td className="border border-slate-300 px-2 py-1 text-center">{ev.status}</td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    )}
                  </div>
                </section>
              )}

              {/* 03. Budget & Operational Governance */}
              {sections.includeBudget && (
                <section className="space-y-2">
                  <div className="flex items-center gap-2 border-b border-slate-300 pb-1">
                    <span className="px-1.5 py-0.5 bg-[#0B2447] text-white text-[10px] font-mono-tabular font-bold rounded-xs">
                      03
                    </span>
                    <h3 className="text-xs font-bold text-[#0B2447]">
                      {isLo
                        ? `ສະຫຼຸບງົບປະມານ, ການຈັດຊື້ ແລະ ການດຳເນີນງານ (ປີ ${fiscalYear})`
                        : `Budget, Procurement & Operational Governance (FY ${fiscalYear})`}
                    </h3>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[10.5px]">
                    <table className="w-full border-collapse">
                      <thead>
                        <tr className="bg-[#0B2447] text-white">
                          <th colSpan={2} className="border border-[#0B2447] px-2 py-1 text-left">
                            {isLo ? 'ການເງິນ ແລະ ງົບປະມານ' : 'Financial & Budget Control'}
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr className="even:bg-slate-50">
                          <td className="border border-slate-300 px-2 py-1">{isLo ? 'ງົບປະມານອະນຸມັດ' : 'Allocated Budget'}</td>
                          <td className="border border-slate-300 px-2 py-1 text-right font-mono-tabular font-bold">
                            {formatCurrencyLak(reportData.financeAndBudget.allocatedBudgetLak, lang)}
                          </td>
                        </tr>
                        <tr className="even:bg-slate-50">
                          <td className="border border-slate-300 px-2 py-1">{isLo ? 'ລາຍຈ່າຍຈິງສະສົມ' : 'Actual Expenditure'}</td>
                          <td className="border border-slate-300 px-2 py-1 text-right font-mono-tabular">
                            {formatCurrencyLak(reportData.financeAndBudget.actualExpenditureLak, lang)}
                          </td>
                        </tr>
                        <tr className="even:bg-slate-50">
                          <td className="border border-slate-300 px-2 py-1">{isLo ? 'ລາຍຈ່າຍຜູກພັນ' : 'Committed Spend'}</td>
                          <td className="border border-slate-300 px-2 py-1 text-right font-mono-tabular">
                            {formatCurrencyLak(reportData.financeAndBudget.committedLak, lang)}
                          </td>
                        </tr>
                        <tr className="even:bg-slate-50">
                          <td className="border border-slate-300 px-2 py-1">{isLo ? 'ຍອດຄົງເຫຼືອ / ເກີນງົບ' : 'Net Variance'}</td>
                          <td
                            className={`border border-slate-300 px-2 py-1 text-right font-mono-tabular font-bold ${
                              reportData.financeAndBudget.varianceLak < 0 ? 'text-rose-700' : 'text-emerald-700'
                            }`}
                          >
                            {formatCurrencyLak(reportData.financeAndBudget.varianceLak, lang)}
                          </td>
                        </tr>
                        <tr className="even:bg-slate-50">
                          <td className="border border-slate-300 px-2 py-1">{isLo ? 'ເງິນເດືອນສຸດທິ (ຕາມສິດ)' : 'Authorized Payroll'}</td>
                          <td className="border border-slate-300 px-2 py-1 text-right font-mono-tabular">
                            {reportData.financeAndBudget.canViewSensitive
                              ? formatCurrencyLak(reportData.financeAndBudget.totalNetPayrollLak, lang)
                              : isLo
                              ? 'ຈຳກັດສິດ'
                              : 'Restricted'}
                          </td>
                        </tr>
                      </tbody>
                    </table>

                    <table className="w-full border-collapse">
                      <thead>
                        <tr className="bg-[#0B2447] text-white">
                          <th colSpan={2} className="border border-[#0B2447] px-2 py-1 text-left">
                            {isLo ? 'ການຈັດຊື້, ສັນຍາ & ຊັບສິນ' : 'Procurement, Contracts & Assets'}
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr className="even:bg-slate-50">
                          <td className="border border-slate-300 px-2 py-1">{isLo ? 'ຄຳຮ້ອງຈັດຊື້ເປີດຢູ່' : 'Open PRs'}</td>
                          <td className="border border-slate-300 px-2 py-1 text-right font-mono-tabular">
                            {reportData.financeAndBudget.openProcurementCount} (
                            {formatCurrencyLak(reportData.financeAndBudget.openProcurementLak, lang)})
                          </td>
                        </tr>
                        <tr className="even:bg-slate-50">
                          <td className="border border-slate-300 px-2 py-1">{isLo ? 'ສັນຍາມີຜົນບັງຄັບໃຊ້' : 'Active Contracts'}</td>
                          <td className="border border-slate-300 px-2 py-1 text-right font-mono-tabular">
                            {reportData.financeAndBudget.activeContractsCount} /{' '}
                            {reportData.financeAndBudget.totalContractsCount}
                          </td>
                        </tr>
                        <tr className="even:bg-slate-50">
                          <td className="border border-slate-300 px-2 py-1">{isLo ? 'ເອກະສານ / ລໍຖ້າກວດ' : 'Documents / Review'}</td>
                          <td className="border border-slate-300 px-2 py-1 text-right font-mono-tabular">
                            {reportData.operations.documentsTotal} / {reportData.operations.documentsInReview}
                          </td>
                        </tr>
                        <tr className="even:bg-slate-50">
                          <td className="border border-slate-300 px-2 py-1">{isLo ? 'ຊັບສິນໃນຄວາມຮັບຜິດຊອບ' : 'Assigned Assets'}</td>
                          <td className="border border-slate-300 px-2 py-1 text-right font-mono-tabular">
                            {reportData.operations.assetsTotal}
                          </td>
                        </tr>
                        <tr className="even:bg-slate-50">
                          <td className="border border-slate-300 px-2 py-1">{isLo ? 'ພາຫະນະພ້ອມໃຊ້ / ທັງໝົດ' : 'Fleet Avail / Total'}</td>
                          <td className="border border-slate-300 px-2 py-1 text-right font-mono-tabular">
                            {reportData.operations.vehiclesAvailable} / {reportData.operations.vehiclesTotal}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </section>
              )}

              {/* 04. Attendance, Leave & Demographics */}
              {sections.includeAttendanceLeave && (
                <section className="space-y-2">
                  <div className="flex items-center gap-2 border-b border-slate-300 pb-1">
                    <span className="px-1.5 py-0.5 bg-[#0B2447] text-white text-[10px] font-mono-tabular font-bold rounded-xs">
                      04
                    </span>
                    <h3 className="text-xs font-bold text-[#0B2447]">
                      {isLo
                        ? 'ສະຖິຕິການເຂົ້າ-ອອກວຽກ, ການລາພັກ ແລະ ໂຄງສ້າງບຸກຄະລາກອນ'
                        : 'Attendance, Leave & Demographics'}
                    </h3>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[10.5px]">
                    <div className="border border-slate-300 rounded px-2.5 py-1.5 flex justify-between">
                      <span className="text-slate-600">{isLo ? 'ມາຊ້າ / ຂາດ' : 'Late / Absent'}</span>
                      <strong className="font-mono-tabular">
                        {reportData.attendanceAndLeave.lateCount} / {reportData.attendanceAndLeave.absentCount}
                      </strong>
                    </div>
                    <div className="border border-slate-300 rounded px-2.5 py-1.5 flex justify-between">
                      <span className="text-slate-600">{isLo ? 'ວັນລາອະນຸມັດ' : 'Leave Days'}</span>
                      <strong className="font-mono-tabular">{reportData.attendanceAndLeave.leaveApprovedDays}</strong>
                    </div>
                    <div className="border border-slate-300 rounded px-2.5 py-1.5 flex justify-between">
                      <span className="text-slate-600">{isLo ? 'ອາຍຸສະເລ່ຍ' : 'Avg Age'}</span>
                      <strong className="font-mono-tabular">
                        {reportData.workforce.averageAge !== null ? `${reportData.workforce.averageAge}` : '—'}
                      </strong>
                    </div>
                    <div className="border border-slate-300 rounded px-2.5 py-1.5 flex justify-between">
                      <span className="text-slate-600">{isLo ? 'ຝຶກອົບຮົມ / ເດີນທາງ' : 'Train / Trips'}</span>
                      <strong className="font-mono-tabular">
                        {reportData.operations.trainingCount} / {reportData.operations.businessTripsCount}
                      </strong>
                    </div>
                  </div>
                </section>
              )}

              {/* 05. Personnel Roster Preview */}
              {sections.includeRoster && (
                <section className="space-y-2">
                  <div className="flex items-center gap-2 border-b border-slate-300 pb-1">
                    <span className="px-1.5 py-0.5 bg-[#0B2447] text-white text-[10px] font-mono-tabular font-bold rounded-xs">
                      05
                    </span>
                    <h3 className="text-xs font-bold text-[#0B2447]">
                      {isLo
                        ? `ບັນຊີລາຍຊື່ພະນັກງານ (${reportData.roster.length} ຄົນ)`
                        : `Personnel Roster (${reportData.roster.length} Employees)`}
                    </h3>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-[10px]">
                      <thead>
                        <tr className="bg-[#0B2447] text-white">
                          <th className="border border-[#0B2447] px-2 py-1 text-left">{isLo ? 'ລະຫັດ' : 'Code'}</th>
                          <th className="border border-[#0B2447] px-2 py-1 text-left">{isLo ? 'ຊື່ ແລະ ນາມສະກຸນ' : 'Full Name'}</th>
                          <th className="border border-[#0B2447] px-2 py-1 text-left">{isLo ? 'ຕຳແໜ່ງງານ' : 'Position'}</th>
                          <th className="border border-[#0B2447] px-2 py-1 text-center">{isLo ? 'ເພດ' : 'Gender'}</th>
                          <th className="border border-[#0B2447] px-2 py-1 text-center">{isLo ? 'ສະຖານະ' : 'Status'}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {reportData.roster.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="border border-slate-300 px-3 py-2 text-center text-slate-500">
                              {isLo ? 'ຍັງບໍ່ມີລາຍຊື່ພະນັກງານ' : 'No employee records in scope'}
                            </td>
                          </tr>
                        ) : (
                          reportData.roster.slice(0, 8).map((emp) => (
                            <tr key={emp.employeeCode} className="even:bg-slate-50">
                              <td className="border border-slate-300 px-2 py-1 font-mono-tabular font-bold">
                                {emp.employeeCode}
                              </td>
                              <td className="border border-slate-300 px-2 py-1">{emp.fullName}</td>
                              <td className="border border-slate-300 px-2 py-1">{emp.positionTitle}</td>
                              <td className="border border-slate-300 px-2 py-1 text-center">{emp.genderLabel}</td>
                              <td className="border border-slate-300 px-2 py-1 text-center">{emp.employmentStatus}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                    {reportData.roster.length > 8 && (
                      <p className="text-[10px] text-slate-500 mt-1 italic">
                        {isLo
                          ? `+ ອີກ ${reportData.roster.length - 8} ລາຍຊື່ຈະສະແດງໃນໄຟລ໌ PDF ສະບັບເຕັມ`
                          : `+ ${reportData.roster.length - 8} additional personnel included in exported PDF`}
                      </p>
                    )}
                  </div>
                </section>
              )}

              {/* Remarks Preview */}
              {remarks.trim() && (
                <section className="border border-slate-300 rounded p-3 bg-white">
                  <div className="text-[10.5px] font-bold text-[#0B2447] mb-1">
                    {isLo ? 'ຄຳເຫັນເພີ່ມເຕີມ ແລະ ຂໍ້ສະເໜີແນະ' : 'Departmental Remarks & Recommendations'}
                  </div>
                  <p className="text-[10.5px] text-slate-800 whitespace-pre-line">{remarks.trim()}</p>
                </section>
              )}

              {/* Official 3-Column Signature & Seal Stamp Block */}
              {sections.includeSignatureBlock && (
                <section className="border border-slate-300 rounded p-4 bg-white space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2 text-[10px] font-bold text-[#0B2447]">
                    <span>
                      {isLo
                        ? 'ການຢັ້ງຢືນ ແລະ ລົງລາຍເຊັນອະນຸມັດຢ່າງເປັນທາງການ'
                        : 'OFFICIAL VERIFICATION & EXECUTIVE AUTHORIZATION'}
                    </span>
                    <span className="font-mono-tabular">
                      {isLo ? 'ນະຄອນຫຼວງວຽງຈັນ, ວັນທີ' : 'Vientiane Capital, Date'}: {issueDateStr}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-5 text-center pt-1">
                    <div className="flex flex-col items-center">
                      <div className="text-[11px] font-bold text-[#0B2447]">
                        {isLo ? 'ຜູ້ສ້າງລາຍງານ' : 'Prepared By'}
                      </div>
                      <div className="h-14 w-full" />
                      <div className="w-4/5 border-b border-dashed border-slate-400 mb-1.5" />
                      <div className="text-[11px] font-bold text-slate-900">
                        {signatories.preparedByName || '........................................'}
                      </div>
                      <div className="text-[10px] text-slate-600">{signatories.preparedByTitle}</div>
                      <div className="text-[9.5px] font-mono-tabular text-slate-500 mt-1">
                        {isLo ? 'ວັນທີ' : 'Date'}: ____ / ____ / ________
                      </div>
                    </div>

                    <div className="flex flex-col items-center">
                      <div className="text-[11px] font-bold text-[#0B2447]">
                        {isLo ? 'ຜູ້ກວດສອບ' : 'Reviewed & Verified By'}
                      </div>
                      <div className="h-14 w-full" />
                      <div className="w-4/5 border-b border-dashed border-slate-400 mb-1.5" />
                      <div className="text-[11px] font-bold text-slate-900">
                        {signatories.reviewedByName || '........................................'}
                      </div>
                      <div className="text-[10px] text-slate-600">{signatories.reviewedByTitle}</div>
                      <div className="text-[9.5px] font-mono-tabular text-slate-500 mt-1">
                        {isLo ? 'ວັນທີ' : 'Date'}: ____ / ____ / ________
                      </div>
                    </div>

                    <div className="flex flex-col items-center">
                      <div className="text-[11px] font-bold text-[#0B2447]">
                        {isLo ? 'ຜູ້ອະນຸມັດ' : 'Approved By'}
                      </div>
                      <div className="h-14 w-full flex items-center justify-end pr-1">
                        {sections.includeOfficialSeal && (
                          <div className="flex flex-col items-center opacity-75">
                            <LhseOfficialSeal size={54} variant="stamp" />
                            <span className="text-[7.5px] font-bold text-[#0755AD] tracking-wider -mt-0.5">
                              {isLo ? 'ປະທັບຕາອົງກອນ' : 'OFFICIAL SEAL'}
                            </span>
                          </div>
                        )}
                      </div>
                      <div className="w-4/5 border-b border-dashed border-slate-400 mb-1.5" />
                      <div className="text-[11px] font-bold text-slate-900">
                        {signatories.approvedByName || '........................................'}
                      </div>
                      <div className="text-[10px] text-slate-600">{signatories.approvedByTitle}</div>
                      <div className="text-[9.5px] font-mono-tabular text-slate-500 mt-1">
                        {isLo ? 'ວັນທີ' : 'Date'}: ____ / ____ / ________
                      </div>
                    </div>
                  </div>
                </section>
              )}

              {/* Footer */}
              <div className="pt-2 border-t border-slate-300 flex flex-wrap justify-between gap-2 text-[9px] text-slate-500">
                <span>
                  {isLo
                    ? 'ລັດວິສາຫະກິດຖືຮຸ້ນລາວ (LHSE) · ລະບົບຄຸ້ມຄອງອົງກອນ Smart-HR'
                    : 'Lao State Enterprise Holding (LHSE) · Smart-HR Enterprise System'}
                </span>
                <span className="font-mono-tabular">
                  {reportOptions.referenceNumber} · {reportData.generatedAtLabel} (UTC+7)
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
