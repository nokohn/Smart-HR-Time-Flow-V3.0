import React from 'react';
import {
  Archive,
  Camera,
  Download,
  Edit3,
  FileDown,
  FileText,
  Link2,
  Loader2,
  Printer,
  RotateCcw,
  Trash2
} from 'lucide-react';
import { Button } from '../../components/ui';
import { LhseOfficialSeal } from '../reports/DepartmentSummaryPdfModal';
import { formatEmployeeEducation, formatGenderLabel } from '../../utils/demographics';
import { translateDomainEnum, translateStatus } from '../../utils/laoLabels';
import {
  formatResidentialAddress,
  translateBloodGroup,
  translateMaritalStatus
} from '../../utils/personalProfile';
import type { PersonalProfileA4Data } from '../../utils/personalProfileA4';

export interface PersonalProfileA4FormProps {
  data: PersonalProfileA4Data;
  isArchived?: boolean;
  canEdit?: boolean;
  canArchive?: boolean;
  canRestore?: boolean;
  saving?: boolean;
  downloadingPdf?: boolean;
  printingA4?: boolean;
  onDownloadPdf: () => void;
  onPrintA4: () => void;
  onExportCsv: () => void;
  onEdit?: () => void;
  onArchive?: () => void;
  onRestore?: () => void;
  onOpenRegistry?: () => void;
}

function getInitials(name?: string): string {
  const cleaned = (name || '').trim();
  if (!cleaned) return 'LH';
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0].slice(0, 1)}${parts[1].slice(0, 1)}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

export const PersonalProfileA4Form: React.FC<PersonalProfileA4FormProps> = ({
  data,
  isArchived = false,
  canEdit = false,
  canArchive = false,
  canRestore = false,
  saving = false,
  downloadingPdf = false,
  printingA4 = false,
  onDownloadPdf,
  onPrintA4,
  onExportCsv,
  onEdit,
  onArchive,
  onRestore,
  onOpenRegistry
}) => {
  const isLo = data.lang === 'lo';
  const todayIso = data.generatedDateIso || new Date().toISOString().slice(0, 10);
  const formRef = `LHSE-HR-PP-${data.employeeCode && data.employeeCode !== '—' ? data.employeeCode : '000'}`;

  const dobAgeText = data.employee?.birthDate
    ? `${data.employee.birthDate}${
        data.computedAge !== null
          ? isLo
            ? ` (${data.computedAge} ປີ)`
            : ` (${data.computedAge} yrs)`
          : ''
      }`
    : data.computedAge !== null
    ? isLo
      ? `${data.computedAge} ປີ`
      : `${data.computedAge} yrs`
    : '—';

  const hireTenureText = data.employee?.hireDate
    ? `${data.employee.hireDate}${
        data.tenure ? ` (${isLo ? data.tenure.labelLo : data.tenure.labelEn})` : ''
      }`
    : '—';

  const currentAddress = formatResidentialAddress(data.personalProfile, data.lang);
  const educationSummary = formatEmployeeEducation(
    data.employee?.educationLevel,
    data.employee?.generalEducation
  );
  const skillSummary =
    data.skills.length > 0
      ? data.skills
          .slice(0, 6)
          .map((s) => `${s.skillName} (L${s.proficiencyLevel}/4)`)
          .join(', ')
      : '—';
  const trainingSummary =
    data.trainings.length > 0
      ? data.trainings
          .slice(0, 4)
          .map((t) => (isLo ? t.courseTitleLo || t.courseTitleEn : t.courseTitleEn || t.courseTitleLo))
          .filter(Boolean)
          .join(', ')
      : '—';

  return (
    <div className="bg-slate-100/90 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-6 lg:p-8 space-y-5">
      {/* A4 Sheet Action Toolbar */}
      <div className="max-w-[210mm] mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg px-4 py-3 no-print">
        <div className="flex items-center gap-2.5 min-w-0">
          <FileText className="w-4 h-4 text-[#0755AD] dark:text-sky-400 shrink-0" />
          <div className="min-w-0">
            <div className="text-xs font-bold text-slate-950 dark:text-white truncate">
              {isLo
                ? `ແບບຟອມຂໍ້ມູນສ່ວນຕົວພະນັກງານ · ຂະໜາດເຈ້ຍ A4 (210 × 297 ມມ)`
                : `Employee Personal Information Form · A4 Paper (210 × 297 mm)`}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate font-mono-tabular">
              {data.employeeCode} · {data.fullNameLo}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button
            variant="primary"
            size="sm"
            disabled={downloadingPdf}
            onClick={onDownloadPdf}
            title={
              isLo
                ? 'ດາວໂຫຼດຟອມຂໍ້ມູນສ່ວນຕົວເປັນໄຟລ໌ PDF ຂະໜາດ A4 ສຳລັບພິມ ແລະ ເກັບສຳເນົາທາງການ'
                : 'Download official A4 PDF for printing and archiving'
            }
          >
            {downloadingPdf ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FileDown className="w-3.5 h-3.5" />
            )}
            <span>
              {downloadingPdf
                ? isLo
                  ? 'ກຳລັງສ້າງ PDF...'
                  : 'Generating PDF...'
                : isLo
                ? 'ດາວໂຫຼດ PDF'
                : 'Download PDF'}
            </span>
          </Button>
          <Button variant="secondary" size="sm" disabled={printingA4} onClick={onPrintA4}>
            {printingA4 ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Printer className="w-3.5 h-3.5" />
            )}
            <span>
              {printingA4
                ? isLo
                  ? 'ກຳລັງເປີດພິມ...'
                  : 'Preparing Print...'
                : isLo
                ? 'ພິມຟອມ A4'
                : 'Print A4'}
            </span>
          </Button>
          {canEdit && onEdit && (
            <Button variant="outline" size="sm" onClick={onEdit}>
              <Edit3 className="w-3.5 h-3.5" />
              <span>{isLo ? 'ແກ້ໄຂຂໍ້ມູນ' : 'Edit'}</span>
            </Button>
          )}
          {onOpenRegistry && (
            <Button variant="outline" size="sm" onClick={onOpenRegistry}>
              <Link2 className="w-3.5 h-3.5" />
              <span>{isLo ? 'ທະບຽນພະນັກງານ' : 'Registry'}</span>
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={onExportCsv}>
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </Button>
          {canArchive && onArchive && (
            <Button variant="danger" size="sm" onClick={onArchive}>
              <Trash2 className="w-3.5 h-3.5" />
              <span>{isLo ? 'ລຶບ' : 'Delete'}</span>
            </Button>
          )}
          {canRestore && onRestore && (
            <Button variant="outline" size="sm" disabled={saving} onClick={onRestore}>
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{isLo ? 'ກູ້ຄືນ' : 'Restore'}</span>
            </Button>
          )}
        </div>
      </div>

      {/* Archived Notice (Non-printing) */}
      {isArchived && (
        <div className="max-w-[210mm] mx-auto flex items-center gap-2 px-4 py-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300 no-print">
          <Archive className="w-4 h-4 shrink-0" />
          <span>
            {isLo
              ? 'ຂໍ້ມູນສ່ວນຕົວລາຍການນີ້ຖືກລຶບ (ເກັບຖາວອນ) ແລ້ວ — ຜູ້ບໍລິຫານສາມາດກົດ "ກູ້ຄືນ" ເພື່ອນຳກັບມາໃຊ້ງານໄດ້.'
              : 'This personal profile has been archived (soft-deleted). Authorized admins can restore it.'}
          </span>
        </div>
      )}

      {/* A4 PORTRAIT PAPER SHEET (210mm × 297mm proportions, always crisp white ink-on-paper) */}
      <div className="overflow-x-auto pb-2">
        <article
          aria-label={
            isLo
              ? `ແບບຟອມ A4 ຂໍ້ມູນສ່ວນຕົວພະນັກງານ ${data.fullNameLo}`
              : `A4 Employee Personal Form for ${data.fullNameLo}`
          }
          className="w-full min-w-[680px] max-w-[210mm] min-h-[297mm] mx-auto bg-white text-slate-950 border border-slate-300 shadow-[0_10px_30px_-10px_rgba(15,23,42,0.18)] px-8 sm:px-12 py-9 sm:py-11 flex flex-col justify-between font-lao"
        >
          <div className="space-y-4">
            {/* Official Lao PDR National Header */}
            <header className="text-center space-y-0.5">
              <div className="text-sm font-bold text-[#0B2447]">
                {isLo
                  ? 'ສາທາລະນະລັດ ປະຊາທິປະໄຕ ປະຊາຊົນລາວ'
                  : 'LAO PEOPLE’S DEMOCRATIC REPUBLIC'}
              </div>
              <div className="text-xs font-semibold text-slate-800">
                {isLo
                  ? 'ສັນຕິພາບ ເອກະລາດ ປະຊາທິປະໄຕ ເອກະພາບ ວັດທະນາຖາວອນ'
                  : 'Peace Independence Democracy Unity Prosperity'}
              </div>
              <div className="w-44 h-px bg-[#0B2447] mx-auto mt-1.5" />
            </header>

            {/* Organization Identity + Official 3x4 Portrait Photo Box */}
            <div className="flex items-start justify-between gap-6 pt-2 pb-4 border-b-2 border-[#0B2447]">
              <div className="flex items-start gap-3.5 min-w-0">
                <LhseOfficialSeal size={58} variant="header" className="shrink-0 mt-0.5" />
                <div className="min-w-0 space-y-1">
                  <div className="text-sm font-bold text-[#0B2447]">
                    {isLo ? 'ລັດວິສາຫະກິດຖືຮຸ້ນລາວ (LHSE)' : 'Lao State Enterprise Holding (LHSE)'}
                  </div>
                  <div className="text-xs text-slate-600">
                    {isLo
                      ? 'Lao State Enterprise Holding · ຝ່າຍບໍລິຫານຊັບພະຍາກອນມະນຸດ'
                      : 'Human Resources Management Division'}
                  </div>
                  <div className="pt-1.5 space-y-0.5 text-xs text-slate-800">
                    <div>
                      <span className="text-slate-500">
                        {isLo ? 'ພະແນກ / ໜ່ວຍງານ: ' : 'Department: '}
                      </span>
                      <span className="font-semibold text-slate-950">
                        {data.departmentLabel} ({data.departmentCode})
                      </span>
                    </div>
                    <div className="font-mono-tabular">
                      <span className="text-slate-500 font-sans">
                        {isLo ? 'ອ້າງອີງທະບຽນພະນັກງານ: ' : 'Employee Registry Ref: '}
                      </span>
                      <span className="font-semibold text-[#0755AD]">
                        {data.employee
                          ? `${data.employee.employeeCode} (${data.employee.id})`
                          : isLo
                          ? 'ຍັງບໍ່ເຊື່ອມທະບຽນ'
                          : 'Unlinked'}
                      </span>
                    </div>
                    <div className="font-mono-tabular">
                      <span className="text-slate-500 font-sans">
                        {isLo ? 'ເລກທີແບບຟອມ: ' : 'Form Ref: '}
                      </span>
                      <span className="font-semibold text-[#0B2447]">{formRef}</span>
                      <span className="mx-2 text-slate-300">|</span>
                      <span className="text-slate-500 font-sans">
                        {isLo ? 'ວັນທີພິມ: ' : 'Date: '}
                      </span>
                      <span>{todayIso}</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Official 3x4 cm Passport Photo Box */}
              <div className="relative group shrink-0">
                <div className="w-[108px] h-[138px] border-[1.5px] border-slate-800 bg-slate-50 flex flex-col items-center justify-center overflow-hidden">
                  {data.photoDataUrl ? (
                    <img
                      src={data.photoDataUrl}
                      alt={data.fullNameLo}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="text-center px-2">
                      <div className="text-2xl font-bold text-[#0B2447]">
                        {getInitials(data.fullNameLo || data.fullNameEn)}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-1">
                        {isLo ? 'ຮູບ 3×4 ຊມ' : '3×4 Photo'}
                      </div>
                    </div>
                  )}
                </div>
                {canEdit && onEdit && (
                  <button
                    type="button"
                    onClick={onEdit}
                    title={isLo ? 'ອັບໂຫຼດ / ປ່ຽນຮູບພະນັກງານ' : 'Upload / Change Photo'}
                    className="absolute -bottom-2 -right-2 w-7 h-7 rounded-full bg-[#0755AD] text-white border-2 border-white flex items-center justify-center hover:bg-[#0B2447] transition-colors cursor-pointer no-print shadow-sm"
                  >
                    <Camera className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Document Title */}
            <div className="text-center py-1">
              <h2 className="text-lg font-bold text-[#0B2447] tracking-tight">
                {isLo ? 'ແບບຟອມຂໍ້ມູນສ່ວນຕົວພະນັກງານ' : 'EMPLOYEE PERSONAL INFORMATION FORM'}
              </h2>
              <p className="text-[11px] text-slate-500">
                {isLo
                  ? 'EMPLOYEE PERSONAL INFORMATION DOSSIER · STANDARD A4 FORMAT'
                  : 'Official LHSE Personnel Record · Standard A4 Format'}
              </p>
            </div>

            {/* SECTION I: PERSONAL IDENTITY */}
            <A4Section
              title={
                isLo
                  ? 'I. ຂໍ້ມູນປະຈຳຕົວພື້ນຖານ (Personal Identity)'
                  : 'I. Personal Identity'
              }
            >
              <table className="w-full border-collapse table-fixed text-xs">
                <tbody>
                  <A4PairRow
                    label1={isLo ? 'ລະຫັດພະນັກງານ' : 'Employee Code'}
                    value1={data.employeeCode}
                    mono1
                    strong1
                    label2={isLo ? 'ສະຖານະການເຮັດວຽກ' : 'Employment Status'}
                    value2={translateStatus(data.employmentStatus, data.lang)}
                    strong2
                  />
                  <A4PairRow
                    label1={isLo ? 'ຊື່ ແລະ ນາມສະກຸນ (ລາວ)' : 'Full Name (Lao)'}
                    value1={data.fullNameLo}
                    strong1
                    label2={isLo ? 'ຊື່ ແລະ ນາມສະກຸນ (ອັງກິດ)' : 'Full Name (English)'}
                    value2={data.fullNameEn || '—'}
                  />
                  <A4PairRow
                    label1={isLo ? 'ຊື່ຫຼິ້ນ' : 'Nickname'}
                    value1={data.personalProfile?.nickname || '—'}
                    label2={isLo ? 'ເພດ' : 'Gender'}
                    value2={formatGenderLabel(data.employee?.gender, data.lang)}
                  />
                  <A4PairRow
                    label1={isLo ? 'ວັນເດືອນປີເກີດ / ອາຍຸ' : 'Date of Birth / Age'}
                    value1={dobAgeText}
                    mono1
                    label2={isLo ? 'ສັນຊາດ' : 'Nationality'}
                    value2={data.personalProfile?.nationality || '—'}
                  />
                  <A4PairRow
                    label1={isLo ? 'ສະຖານະພາບສົມລົດ' : 'Marital Status'}
                    value1={translateMaritalStatus(data.personalProfile?.maritalStatus, data.lang)}
                    label2={isLo ? 'ກຸ່ມເລືອດ' : 'Blood Group'}
                    value2={translateBloodGroup(data.personalProfile?.bloodGroup, data.lang)}
                    mono2
                  />
                </tbody>
              </table>
            </A4Section>

            {/* SECTION II: CONTACT & RESIDENTIAL ADDRESS */}
            <A4Section
              title={
                isLo
                  ? 'II. ຂໍ້ມູນການຕິດຕໍ່ ແລະ ທີ່ຢູ່ປັດຈຸບັນ (Contact & Residential Address)'
                  : 'II. Contact & Residential Address'
              }
            >
              <table className="w-full border-collapse table-fixed text-xs">
                <tbody>
                  <A4PairRow
                    label1={isLo ? 'ເບີໂທລະສັບຫຼັກ' : 'Primary Phone'}
                    value1={data.primaryPhone}
                    mono1
                    label2={isLo ? 'ເບີໂທສຳຮອງ' : 'Secondary Phone'}
                    value2={data.personalProfile?.secondaryPhone || '—'}
                    mono2
                  />
                  <A4PairRow
                    label1={isLo ? 'ອີເມວອົງກອນ' : 'Work Email'}
                    value1={data.workEmail}
                    label2={isLo ? 'ອີເມວສ່ວນຕົວ' : 'Personal Email'}
                    value2={data.personalProfile?.personalEmail || '—'}
                  />
                  <A4FullRow
                    label={isLo ? 'ທີ່ຢູ່ປັດຈຸບັນ (ບ້ານ/ເມືອງ/ແຂວງ)' : 'Current Address'}
                    value={currentAddress}
                  />
                  <A4FullRow
                    label={isLo ? 'ທີ່ຢູ່ຖາວອນ / ລາຍລະອຽດ' : 'Permanent Address'}
                    value={data.personalProfile?.permanentAddress || '—'}
                  />
                </tbody>
              </table>
            </A4Section>

            {/* SECTION III: EMERGENCY CONTACT */}
            <A4Section
              title={
                isLo
                  ? 'III. ຂໍ້ມູນຜູ້ຕິດຕໍ່ກໍລະນີສຸກເສີນ (Emergency Contact)'
                  : 'III. Emergency Contact'
              }
            >
              <table className="w-full border-collapse table-fixed text-xs">
                <tbody>
                  <A4PairRow
                    label1={isLo ? 'ຊື່ຜູ້ຕິດຕໍ່ສຸກເສີນ' : 'Contact Name'}
                    value1={data.personalProfile?.emergencyContactName || '—'}
                    strong1
                    label2={isLo ? 'ຄວາມສຳພັນ' : 'Relationship'}
                    value2={data.personalProfile?.emergencyContactRelation || '—'}
                  />
                  <A4PairRow
                    label1={isLo ? 'ເບີໂທລະສັບສຸກເສີນ' : 'Emergency Phone'}
                    value1={data.personalProfile?.emergencyContactPhone || '—'}
                    mono1
                    label2={isLo ? 'ທີ່ຢູ່ຜູ້ຕິດຕໍ່ສຸກເສີນ' : 'Emergency Address'}
                    value2={data.personalProfile?.emergencyContactAddress || '—'}
                  />
                </tbody>
              </table>
            </A4Section>

            {/* SECTION IV: EMPLOYMENT & QUALIFICATIONS */}
            <A4Section
              title={
                isLo
                  ? 'IV. ຂໍ້ມູນສັງກັດ, ຕຳແໜ່ງ ແລະ ຄຸນວຸດທິ (Employment & Qualifications)'
                  : 'IV. Employment & Qualifications'
              }
            >
              <table className="w-full border-collapse table-fixed text-xs">
                <tbody>
                  <A4PairRow
                    label1={isLo ? 'ພະແນກ / ໜ່ວຍງານ' : 'Department / Unit'}
                    value1={`${data.departmentLabel} (${data.departmentCode})`}
                    label2={isLo ? 'ສະຖານທີ່ຫ້ອງການ' : 'Office Location'}
                    value2={data.officeName || '—'}
                  />
                  <A4PairRow
                    label1={isLo ? 'ຕຳແໜ່ງງານ' : 'Job Position'}
                    value1={data.positionTitle}
                    strong1
                    label2={isLo ? 'ວັນເຂົ້າເຮັດວຽກ / ອາຍຸງານ' : 'Hire Date / Tenure'}
                    value2={hireTenureText}
                    mono2
                  />
                  <A4FullRow
                    label={isLo ? 'ວຸດທິການສຶກສາ' : 'Education'}
                    value={educationSummary}
                  />
                  <A4FullRow
                    label={isLo ? 'ທັກສະຄວາມສາມາດ' : 'Skills'}
                    value={skillSummary}
                  />
                  <A4FullRow
                    label={isLo ? 'ປະຫວັດການຝຶກອົບຮົມ' : 'Training History'}
                    value={trainingSummary}
                  />
                  <A4FullRow
                    label={isLo ? 'ແນະນຳຕົວ / ໝາຍເຫດ' : 'Bio / Notes'}
                    value={data.personalProfile?.shortBio || '—'}
                  />
                </tbody>
              </table>
            </A4Section>

            {/* SECTION V: EMPLOYMENT CONTRACTS */}
            <A4Section
              title={
                isLo
                  ? 'V. ປະຫວັດສັນຍາຈ້າງງານ (Employment Contracts)'
                  : 'V. Employment Contracts'
              }
            >
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 text-slate-700">
                    <th className="border border-slate-400 px-2 py-1.5 w-10 text-center font-semibold">
                      {isLo ? 'ລ/ດ' : '#'}
                    </th>
                    <th className="border border-slate-400 px-2.5 py-1.5 text-left font-semibold">
                      {isLo ? 'ເລກທີສັນຍາ' : 'Contract No.'}
                    </th>
                    <th className="border border-slate-400 px-2.5 py-1.5 text-left font-semibold">
                      {isLo ? 'ປະເພດ' : 'Type'}
                    </th>
                    <th className="border border-slate-400 px-2.5 py-1.5 text-left font-semibold">
                      {isLo ? 'ຕຳແໜ່ງ' : 'Position'}
                    </th>
                    <th className="border border-slate-400 px-2.5 py-1.5 text-left font-semibold">
                      {isLo ? 'ໄລຍະເວລາ' : 'Period'}
                    </th>
                    <th className="border border-slate-400 px-2.5 py-1.5 text-center font-semibold">
                      {isLo ? 'ສະຖານະ' : 'Status'}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.contracts.length === 0 ? (
                    <tr>
                      <td
                        colSpan={6}
                        className="border border-slate-400 px-3 py-2.5 text-center text-slate-500"
                      >
                        {isLo
                          ? 'ຍັງບໍ່ມີຂໍ້ມູນສັນຍາຈ້າງງານທີ່ເຊື່ອມໂຍງ'
                          : 'No linked employment contracts'}
                      </td>
                    </tr>
                  ) : (
                    data.contracts.slice(0, 4).map((c, idx) => (
                      <tr key={c.id}>
                        <td className="border border-slate-400 px-2 py-1.5 text-center font-mono-tabular">
                          {idx + 1}
                        </td>
                        <td className="border border-slate-400 px-2.5 py-1.5 font-mono-tabular font-semibold text-slate-900">
                          {c.contractNumber}
                        </td>
                        <td className="border border-slate-400 px-2.5 py-1.5">
                          {translateDomainEnum(c.contractType, data.lang)}
                        </td>
                        <td className="border border-slate-400 px-2.5 py-1.5">{c.positionTitle}</td>
                        <td className="border border-slate-400 px-2.5 py-1.5 font-mono-tabular">
                          {c.startDate} → {c.endDate || (isLo ? 'ບໍ່ມີກຳນົດ' : 'Open-ended')}
                        </td>
                        <td className="border border-slate-400 px-2.5 py-1.5 text-center">
                          {translateStatus(c.status, data.lang)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </A4Section>
          </div>

          {/* Official 3-Column Signature Block & Footer */}
          <footer className="pt-8 mt-6 space-y-5">
            <div className="grid grid-cols-3 gap-6 text-center text-xs">
              <div className="space-y-1">
                <div className="font-bold text-[#0B2447]">
                  {isLo ? 'ຢັ້ງຢືນໂດຍພະນັກງານ' : 'Employee Signature'}
                </div>
                <div className="h-14 border-b border-dotted border-slate-500 mx-4" />
                <div className="font-semibold text-slate-900 pt-1">{data.fullNameLo}</div>
                <div className="text-[11px] text-slate-500">
                  {isLo ? 'ວັນທີ: ....../....../..........' : 'Date: ....../....../..........'}
                </div>
              </div>

              <div className="space-y-1">
                <div className="font-bold text-[#0B2447]">
                  {isLo ? 'ຫົວໜ້າພະແນກ / ຜູ້ກວດສອບ' : 'Department Head'}
                </div>
                <div className="h-14 border-b border-dotted border-slate-500 mx-4" />
                <div className="font-medium text-slate-500 pt-1">
                  ........................................
                </div>
                <div className="text-[11px] text-slate-500">
                  {isLo ? 'ວັນທີ: ....../....../..........' : 'Date: ....../....../..........'}
                </div>
              </div>

              <div className="space-y-1">
                <div className="font-bold text-[#0B2447]">
                  {isLo ? 'ຝ່າຍບຸກຄະລາກອນ (HRM)' : 'HR Administration'}
                </div>
                <div className="h-14 border-b border-dotted border-slate-500 mx-4" />
                <div className="font-medium text-slate-500 pt-1">
                  ........................................
                </div>
                <div className="text-[11px] text-slate-500">
                  {isLo ? 'ວັນທີ: ....../....../..........' : 'Date: ....../....../..........'}
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-300 flex items-center justify-between text-[10px] text-slate-500">
              <span>
                {isLo
                  ? 'ລັດວິສາຫະກິດຖືຮຸ້ນລາວ (LHSE) · ຂໍ້ມູນສ່ວນຕົວປະຕິບັດຕາມນະໂຍບາຍຄວາມເປັນສ່ວນຕົວອົງກອນ'
                  : 'Lao State Enterprise Holding (LHSE) · Governed by LHSE Privacy Compliance Policy'}
              </span>
              <span className="font-mono-tabular">{formRef} · A4</span>
            </div>
          </footer>
        </article>
      </div>
    </div>
  );
};

const A4Section: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <section>
    <div className="bg-[#EEF2F7] border border-slate-400 border-b-0 px-3 py-1.5 text-xs font-bold text-[#0B2447]">
      {title}
    </div>
    {children}
  </section>
);

const A4PairRow: React.FC<{
  label1: string;
  value1: string;
  mono1?: boolean;
  strong1?: boolean;
  label2: string;
  value2: string;
  mono2?: boolean;
  strong2?: boolean;
}> = ({ label1, value1, mono1, strong1, label2, value2, mono2, strong2 }) => (
  <tr>
    <td className="border border-slate-400 bg-slate-50 px-2.5 py-1.5 w-[21%] font-semibold text-slate-700 align-top">
      {label1}
    </td>
    <td
      className={`border border-slate-400 px-2.5 py-1.5 w-[29%] align-top break-words ${
        mono1 ? 'font-mono-tabular' : ''
      } ${strong1 ? 'font-bold text-[#0B2447]' : 'text-slate-900'}`}
    >
      {value1}
    </td>
    <td className="border border-slate-400 bg-slate-50 px-2.5 py-1.5 w-[21%] font-semibold text-slate-700 align-top">
      {label2}
    </td>
    <td
      className={`border border-slate-400 px-2.5 py-1.5 w-[29%] align-top break-words ${
        mono2 ? 'font-mono-tabular' : ''
      } ${strong2 ? 'font-bold text-[#0B2447]' : 'text-slate-900'}`}
    >
      {value2}
    </td>
  </tr>
);

const A4FullRow: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <tr>
    <td className="border border-slate-400 bg-slate-50 px-2.5 py-1.5 w-[21%] font-semibold text-slate-700 align-top">
      {label}
    </td>
    <td
      colSpan={3}
      className="border border-slate-400 px-2.5 py-1.5 text-slate-900 align-top break-words"
    >
      {value}
    </td>
  </tr>
);

export default PersonalProfileA4Form;
