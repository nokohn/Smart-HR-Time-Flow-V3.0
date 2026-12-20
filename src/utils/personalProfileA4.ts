import type {
  EmployeePersonalProfileRecord,
  EmployeeRecord,
  EmployeeSkillRecord,
  EmploymentContract,
  LanguageCode,
  TrainingEnrollmentRecord
} from '../types/enterprise';
import { formatEmployeeEducation, formatGenderLabel } from './demographics';
import { translateDomainEnum, translateStatus } from './laoLabels';
import {
  formatResidentialAddress,
  isValidPhotoDataUrl,
  translateBloodGroup,
  translateMaritalStatus,
  type ServiceTenureResult
} from './personalProfile';
import { getLhseLogoDataUri, getLhseLogoSvgString } from './lhseLogoSvg';

export interface PersonalProfileA4Data {
  lang: LanguageCode;
  employeeCode: string;
  fullNameLo: string;
  fullNameEn: string;
  photoDataUrl: string;
  departmentLabel: string;
  departmentCode: string;
  officeName: string;
  positionTitle: string;
  workEmail: string;
  primaryPhone: string;
  employmentStatus: string;
  computedAge: number | null;
  tenure: ServiceTenureResult | null;
  employee: EmployeeRecord | null;
  personalProfile: EmployeePersonalProfileRecord | null;
  contracts: EmploymentContract[];
  skills: EmployeeSkillRecord[];
  trainings: TrainingEnrollmentRecord[];
  generatedDateIso?: string;
}

export function escapeHtml(value: string | number | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value);
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getSafeInitials(name: string): string {
  const cleaned = (name || '').trim();
  if (!cleaned) return 'LH';
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0].slice(0, 1)}${parts[1].slice(0, 1)}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

const LHSE_A4_SEAL_SVG = getLhseLogoSvgString({
  sizePx: 60,
  idPrefix: 'lhseA4',
  ariaLabel: 'Official LHSE Seal',
  style: 'flex-shrink:0;margin-top:2px;'
});

/**
 * Generates an archive-ready, filesystem-safe PDF filename for an Employee Personal Profile A4 document.
 */
export function buildPersonalProfilePdfFilename(
  employeeCode?: string | null,
  generatedDateIso?: string | null
): string {
  const cleanedCode = (employeeCode || '')
    .trim()
    .replace(/[^A-Za-z0-9_-]/g, '');
  const safeCode = cleanedCode && cleanedCode !== '-' ? cleanedCode : 'EMPLOYEE';
  const rawDate = (generatedDateIso || new Date().toISOString().slice(0, 10)).trim();
  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
    ? rawDate
    : new Date().toISOString().slice(0, 10);
  return `LHSE_Personal_Profile_${safeCode}_${safeDate}.pdf`;
}

export function buildPersonalProfileCsvFilename(
  employeeCode?: string | null,
  generatedDateIso?: string | null
): string {
  return buildPersonalProfilePdfFilename(employeeCode, generatedDateIso).replace(/\.pdf$/i, '.csv');
}

/**
 * Reliably triggers a browser file download inside standard tabs and sandboxed iframes.
 * Appends the anchor to document.body and keeps the Blob URL alive long enough for
 * slow browsers / OS save dialogs to complete reading the blob.
 */
export function triggerBrowserFileDownload(blob: Blob, filename: string): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return;
  }
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  setTimeout(() => {
    if (link.parentNode) {
      link.parentNode.removeChild(link);
    }
  }, 150);
  setTimeout(() => {
    URL.revokeObjectURL(objectUrl);
  }, 60_000);
}

export interface BuildPersonalProfileA4HtmlOptions {
  /**
   * When true, optimizes the HTML for html2canvas PDF rasterization by omitting external
   * cross-origin font stylesheets and rendering the LHSE seal as a pre-rasterized image.
   */
  forPdfCanvas?: boolean;
  /** Optional pre-rasterized PNG/SVG data URL for the LHSE seal when forPdfCanvas is true. */
  logoImgSrc?: string;
}

/**
 * Generates a self-contained, XSS-safe official A4 Portrait (210mm x 297mm) HTML document
 * for printing and direct PDF export of an LHSE Employee Personal Information Form.
 */
export function buildPersonalProfileA4Html(
  data: PersonalProfileA4Data,
  options?: BuildPersonalProfileA4HtmlOptions
): string {
  const isLo = data.lang === 'lo';
  const forPdfCanvas = Boolean(options?.forPdfCanvas);
  const generatedDate = data.generatedDateIso || new Date().toISOString().slice(0, 10);
  const sealMarkup = forPdfCanvas
    ? `<img src="${escapeHtml(
        options?.logoImgSrc || getLhseLogoDataUri(64)
      )}" width="60" height="60" alt="Official LHSE Seal" style="width:60px;height:60px;flex-shrink:0;margin-top:2px;display:block;" />`
    : LHSE_A4_SEAL_SVG;
  const safePhoto =
    data.photoDataUrl && isValidPhotoDataUrl(data.photoDataUrl) ? data.photoDataUrl : '';
  const initials = escapeHtml(getSafeInitials(data.fullNameLo || data.fullNameEn));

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
  const maritalLabel = translateMaritalStatus(data.personalProfile?.maritalStatus, data.lang);
  const bloodLabel = translateBloodGroup(data.personalProfile?.bloodGroup, data.lang);
  const genderLabel = formatGenderLabel(data.employee?.gender, data.lang);
  const statusLabel = translateStatus(data.employmentStatus, data.lang);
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

  const contractRowsHtml =
    data.contracts.length > 0
      ? data.contracts
          .slice(0, 4)
          .map(
            (c, idx) => `
          <tr>
            <td class="center mono">${idx + 1}</td>
            <td class="mono">${escapeHtml(c.contractNumber)}</td>
            <td>${escapeHtml(translateDomainEnum(c.contractType, data.lang))}</td>
            <td>${escapeHtml(c.positionTitle)}</td>
            <td class="mono">${escapeHtml(c.startDate)} → ${escapeHtml(
              c.endDate || (isLo ? 'ບໍ່ມີກຳນົດ' : 'Open-ended')
            )}</td>
            <td class="center">${escapeHtml(translateStatus(c.status, data.lang))}</td>
          </tr>`
          )
          .join('')
      : `<tr><td colspan="6" class="center muted">${escapeHtml(
          isLo ? 'ຍັງບໍ່ມີຂໍ້ມູນສັນຍາຈ້າງງານທີ່ເຊື່ອມໂຍງ' : 'No linked employment contracts'
        )}</td></tr>`;

  const photoBlockHtml = safePhoto
    ? `<img src="${escapeHtml(safePhoto)}" alt="${escapeHtml(
        data.fullNameLo
      )}" class="photo-img" />`
    : `<div class="photo-fallback"><div class="photo-initials">${initials}</div><div class="photo-caption">${escapeHtml(
        isLo ? 'ຮູບ 3×4 ຊມ' : '3×4 Photo'
      )}</div></div>`;

  const formRef = `LHSE-HR-PP-${data.employeeCode && data.employeeCode !== '—' ? data.employeeCode : '000'}`;

  return `<!DOCTYPE html>
<html lang="${isLo ? 'lo' : 'en'}">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(
    isLo
      ? `ໃບຂໍ້ມູນສ່ວນຕົວພະນັກງານ - ${data.employeeCode}`
      : `Employee Personal Form - ${data.employeeCode}`
  )}</title>
  ${
    forPdfCanvas
      ? ''
      : `<link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600&family=Phetsarath:wght@400;700&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap" rel="stylesheet" />`
  }
  <style>
    @page {
      size: A4 portrait;
      margin: 12mm 13mm 12mm 13mm;
    }
    * {
      box-sizing: border-box;
    }
    html, body {
      margin: 0;
      padding: 0;
      background: #ffffff;
      color: #0f172a;
      font-family: 'Phetsarath OT', 'Phetsarath', 'Noto Sans Lao', 'Saysettha OT', 'Plus Jakarta Sans', system-ui, sans-serif;
      font-size: 11px;
      line-height: 1.5;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .sheet {
      width: 100%;
      max-width: 184mm;
      margin: 0 auto;
    }
    .national-header {
      text-align: center;
      margin-bottom: 6px;
    }
    .national-title {
      font-size: 13px;
      font-weight: 700;
      color: #0b2447;
    }
    .national-motto {
      font-size: 11px;
      font-weight: 600;
      color: #1e293b;
    }
    .motto-rule {
      width: 48mm;
      height: 1px;
      background: #0b2447;
      margin: 3px auto 0;
    }
    .org-top {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 12px;
      margin-top: 6px;
      padding-bottom: 8px;
      border-bottom: 1.5px solid #0b2447;
    }
    .org-left {
      flex: 1;
      display: flex;
      align-items: flex-start;
      gap: 12px;
      min-width: 0;
    }
    .org-info {
      flex: 1;
      min-width: 0;
    }
    .org-name {
      font-size: 12.5px;
      font-weight: 700;
      color: #0b2447;
    }
    .org-sub {
      font-size: 10px;
      color: #475569;
    }
    .org-meta {
      margin-top: 6px;
      font-size: 10.5px;
      color: #1e293b;
    }
    .org-meta strong {
      color: #0b2447;
    }
    .photo-box {
      width: 30mm;
      height: 38mm;
      border: 1.2px solid #0f172a;
      background: #f8fafc;
      flex-shrink: 0;
      overflow: hidden;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .photo-img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }
    .photo-fallback {
      text-align: center;
      color: #475569;
    }
    .photo-initials {
      font-size: 18px;
      font-weight: 700;
      color: #0b2447;
    }
    .photo-caption {
      font-size: 9px;
      margin-top: 2px;
    }
    .doc-title-wrap {
      text-align: center;
      margin: 10px 0 8px;
    }
    .doc-title {
      font-size: 15px;
      font-weight: 700;
      color: #0b2447;
      margin: 0;
    }
    .doc-subtitle {
      font-size: 10px;
      color: #475569;
      margin-top: 1px;
    }
    .section-title {
      font-size: 11.5px;
      font-weight: 700;
      color: #0b2447;
      background: #eef2f7;
      border: 1px solid #94a3b8;
      border-bottom: none;
      padding: 4px 8px;
      margin-top: 9px;
    }
    table.form-grid {
      width: 100%;
      border-collapse: collapse;
      table-layout: fixed;
    }
    table.form-grid th,
    table.form-grid td {
      border: 1px solid #94a3b8;
      padding: 4px 7px;
      vertical-align: top;
      word-wrap: break-word;
    }
    table.form-grid td.lbl {
      width: 21%;
      background: #f8fafc;
      font-weight: 600;
      color: #334155;
      font-size: 10px;
    }
    table.form-grid td.val {
      width: 29%;
      color: #0f172a;
      font-weight: 500;
    }
    table.form-grid td.val.strong {
      font-weight: 700;
      color: #0b2447;
    }
    table.form-grid th {
      background: #f8fafc;
      color: #334155;
      font-size: 10px;
      font-weight: 700;
      text-align: left;
    }
    .mono {
      font-family: 'JetBrains Mono', 'Phetsarath OT', ui-monospace, monospace;
      font-variant-numeric: tabular-nums;
    }
    .center { text-align: center; }
    .muted { color: #64748b; }
    .signatures {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 10px;
      margin-top: 16px;
      page-break-inside: avoid;
    }
    .sig-box {
      text-align: center;
      font-size: 10px;
    }
    .sig-role {
      font-weight: 700;
      color: #0b2447;
    }
    .sig-space {
      height: 16mm;
      border-bottom: 1px dotted #64748b;
      margin: 0 6mm 4px;
    }
    .sig-name {
      font-weight: 600;
      color: #0f172a;
    }
    .sig-date {
      font-size: 9.5px;
      color: #475569;
      margin-top: 2px;
    }
    .footer-note {
      margin-top: 12px;
      padding-top: 5px;
      border-top: 1px solid #cbd5e1;
      display: flex;
      justify-content: space-between;
      font-size: 9px;
      color: #64748b;
    }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="national-header">
      <div class="national-title">${escapeHtml(
        isLo ? 'ສາທາລະນະລັດ ປະຊາທິປະໄຕ ປະຊາຊົນລາວ' : 'LAO PEOPLE’S DEMOCRATIC REPUBLIC'
      )}</div>
      <div class="national-motto">${escapeHtml(
        isLo
          ? 'ສັນຕິພາບ ເອກະລາດ ປະຊາທິປະໄຕ ເອກະພາບ ວັດທະນາຖາວອນ'
          : 'Peace Independence Democracy Unity Prosperity'
      )}</div>
      <div class="motto-rule"></div>
    </div>

    <div class="org-top">
      <div class="org-left">
        ${sealMarkup}
        <div class="org-info">
          <div class="org-name">${escapeHtml(
            isLo ? 'ລັດວິສາຫະກິດຖືຮຸ້ນລາວ (LHSE)' : 'Lao State Enterprise Holding (LHSE)'
          )}</div>
          <div class="org-sub">${escapeHtml(
            isLo ? 'Lao State Enterprise Holding · ຝ່າຍບໍລິຫານຊັບພະຍາກອນມະນຸດ' : 'Human Resources Management Division'
          )}</div>
          <div class="org-meta">
            <div>${escapeHtml(isLo ? 'ພະແນກ / ໜ່ວຍງານ' : 'Department')}: <strong>${escapeHtml(
              data.departmentLabel
            )} (${escapeHtml(data.departmentCode)})</strong></div>
            <div>${escapeHtml(
              isLo ? 'ອ້າງອີງທະບຽນພະນັກງານ' : 'Employee Registry Ref'
            )}: <span class="mono"><strong>${escapeHtml(
              data.employee
                ? `${data.employee.employeeCode} (${data.employee.id})`
                : isLo
                ? 'ຍັງບໍ່ເຊື່ອມທະບຽນ'
                : 'Unlinked'
            )}</strong></span></div>
            <div>${escapeHtml(isLo ? 'ເລກທີແບບຟອມ' : 'Form Ref')}: <span class="mono"><strong>${escapeHtml(
              formRef
            )}</strong></span> · ${escapeHtml(isLo ? 'ວັນທີພິມ' : 'Printed')}: <span class="mono">${escapeHtml(
              generatedDate
            )}</span></div>
          </div>
        </div>
      </div>
      <div class="photo-box">${photoBlockHtml}</div>
    </div>

    <div class="doc-title-wrap">
      <h1 class="doc-title">${escapeHtml(
        isLo ? 'ແບບຟອມຂໍ້ມູນສ່ວນຕົວພະນັກງານ' : 'EMPLOYEE PERSONAL INFORMATION FORM'
      )}</h1>
      <div class="doc-subtitle">${escapeHtml(
        isLo
          ? 'EMPLOYEE PERSONAL INFORMATION DOSSIER (A4 STANDARD FORM)'
          : 'Official LHSE Personnel Record · Standard A4 Format'
      )}</div>
    </div>

    <div class="section-title">${escapeHtml(
      isLo ? 'I. ຂໍ້ມູນປະຈຳຕົວພື້ນຖານ (Personal Identity)' : 'I. Personal Identity'
    )}</div>
    <table class="form-grid">
      <tbody>
        <tr>
          <td class="lbl">${escapeHtml(isLo ? 'ລະຫັດພະນັກງານ' : 'Employee Code')}</td>
          <td class="val strong mono">${escapeHtml(data.employeeCode)}</td>
          <td class="lbl">${escapeHtml(isLo ? 'ສະຖານະການເຮັດວຽກ' : 'Status')}</td>
          <td class="val strong">${escapeHtml(statusLabel)}</td>
        </tr>
        <tr>
          <td class="lbl">${escapeHtml(isLo ? 'ຊື່ ແລະ ນາມສະກຸນ (ລາວ)' : 'Full Name (Lao)')}</td>
          <td class="val strong">${escapeHtml(data.fullNameLo)}</td>
          <td class="lbl">${escapeHtml(isLo ? 'ຊື່ ແລະ ນາມສະກຸນ (ອັງກິດ)' : 'Full Name (English)')}</td>
          <td class="val">${escapeHtml(data.fullNameEn || '—')}</td>
        </tr>
        <tr>
          <td class="lbl">${escapeHtml(isLo ? 'ຊື່ຫຼິ້ນ' : 'Nickname')}</td>
          <td class="val">${escapeHtml(data.personalProfile?.nickname || '—')}</td>
          <td class="lbl">${escapeHtml(isLo ? 'ເພດ' : 'Gender')}</td>
          <td class="val">${escapeHtml(genderLabel)}</td>
        </tr>
        <tr>
          <td class="lbl">${escapeHtml(isLo ? 'ວັນເດືອນປີເກີດ / ອາຍຸ' : 'Date of Birth / Age')}</td>
          <td class="val mono">${escapeHtml(dobAgeText)}</td>
          <td class="lbl">${escapeHtml(isLo ? 'ສັນຊາດ' : 'Nationality')}</td>
          <td class="val">${escapeHtml(data.personalProfile?.nationality || '—')}</td>
        </tr>
        <tr>
          <td class="lbl">${escapeHtml(isLo ? 'ສະຖານະພາບສົມລົດ' : 'Marital Status')}</td>
          <td class="val">${escapeHtml(maritalLabel)}</td>
          <td class="lbl">${escapeHtml(isLo ? 'ກຸ່ມເລືອດ' : 'Blood Group')}</td>
          <td class="val mono">${escapeHtml(bloodLabel)}</td>
        </tr>
      </tbody>
    </table>

    <div class="section-title">${escapeHtml(
      isLo ? 'II. ຂໍ້ມູນການຕິດຕໍ່ ແລະ ທີ່ຢູ່ (Contact & Residential Address)' : 'II. Contact & Residential Address'
    )}</div>
    <table class="form-grid">
      <tbody>
        <tr>
          <td class="lbl">${escapeHtml(isLo ? 'ເບີໂທລະສັບຫຼັກ' : 'Primary Phone')}</td>
          <td class="val mono">${escapeHtml(data.primaryPhone)}</td>
          <td class="lbl">${escapeHtml(isLo ? 'ເບີໂທສຳຮອງ' : 'Secondary Phone')}</td>
          <td class="val mono">${escapeHtml(data.personalProfile?.secondaryPhone || '—')}</td>
        </tr>
        <tr>
          <td class="lbl">${escapeHtml(isLo ? 'ອີເມວອົງກອນ' : 'Work Email')}</td>
          <td class="val">${escapeHtml(data.workEmail)}</td>
          <td class="lbl">${escapeHtml(isLo ? 'ອີເມວສ່ວນຕົວ' : 'Personal Email')}</td>
          <td class="val">${escapeHtml(data.personalProfile?.personalEmail || '—')}</td>
        </tr>
        <tr>
          <td class="lbl">${escapeHtml(isLo ? 'ທີ່ຢູ່ປັດຈຸບັນ (ບ້ານ/ເມືອງ/ແຂວງ)' : 'Current Address')}</td>
          <td class="val" colspan="3">${escapeHtml(currentAddress)}</td>
        </tr>
        <tr>
          <td class="lbl">${escapeHtml(isLo ? 'ທີ່ຢູ່ຖາວອນ / ລາຍລະອຽດ' : 'Permanent Address')}</td>
          <td class="val" colspan="3">${escapeHtml(data.personalProfile?.permanentAddress || '—')}</td>
        </tr>
      </tbody>
    </table>

    <div class="section-title">${escapeHtml(
      isLo ? 'III. ຜູ້ຕິດຕໍ່ກໍລະນີສຸກເສີນ (Emergency Contact)' : 'III. Emergency Contact'
    )}</div>
    <table class="form-grid">
      <tbody>
        <tr>
          <td class="lbl">${escapeHtml(isLo ? 'ຊື່ຜູ້ຕິດຕໍ່ສຸກເສີນ' : 'Contact Name')}</td>
          <td class="val strong">${escapeHtml(data.personalProfile?.emergencyContactName || '—')}</td>
          <td class="lbl">${escapeHtml(isLo ? 'ຄວາມສຳພັນ' : 'Relationship')}</td>
          <td class="val">${escapeHtml(data.personalProfile?.emergencyContactRelation || '—')}</td>
        </tr>
        <tr>
          <td class="lbl">${escapeHtml(isLo ? 'ເບີໂທສຸກເສີນ' : 'Emergency Phone')}</td>
          <td class="val mono">${escapeHtml(data.personalProfile?.emergencyContactPhone || '—')}</td>
          <td class="lbl">${escapeHtml(isLo ? 'ທີ່ຢູ່ຜູ້ຕິດຕໍ່ສຸກເສີນ' : 'Emergency Address')}</td>
          <td class="val">${escapeHtml(data.personalProfile?.emergencyContactAddress || '—')}</td>
        </tr>
      </tbody>
    </table>

    <div class="section-title">${escapeHtml(
      isLo ? 'IV. ຂໍ້ມູນສັງກັດ, ຕຳແໜ່ງ ແລະ ຄຸນວຸດທິ (Employment & Qualifications)' : 'IV. Employment & Qualifications'
    )}</div>
    <table class="form-grid">
      <tbody>
        <tr>
          <td class="lbl">${escapeHtml(isLo ? 'ພະແນກ / ໜ່ວຍງານ' : 'Department')}</td>
          <td class="val">${escapeHtml(data.departmentLabel)} (${escapeHtml(data.departmentCode)})</td>
          <td class="lbl">${escapeHtml(isLo ? 'ສະຖານທີ່ຫ້ອງການ' : 'Office Location')}</td>
          <td class="val">${escapeHtml(data.officeName || '—')}</td>
        </tr>
        <tr>
          <td class="lbl">${escapeHtml(isLo ? 'ຕຳແໜ່ງງານ' : 'Job Position')}</td>
          <td class="val strong">${escapeHtml(data.positionTitle)}</td>
          <td class="lbl">${escapeHtml(isLo ? 'ວັນເຂົ້າເຮັດວຽກ / ອາຍຸງານ' : 'Hire Date / Tenure')}</td>
          <td class="val mono">${escapeHtml(hireTenureText)}</td>
        </tr>
        <tr>
          <td class="lbl">${escapeHtml(isLo ? 'ວຸດທິການສຶກສາ' : 'Education')}</td>
          <td class="val" colspan="3">${escapeHtml(educationSummary)}</td>
        </tr>
        <tr>
          <td class="lbl">${escapeHtml(isLo ? 'ທັກສະຄວາມສາມາດ' : 'Skills')}</td>
          <td class="val" colspan="3">${escapeHtml(skillSummary)}</td>
        </tr>
        <tr>
          <td class="lbl">${escapeHtml(isLo ? 'ປະຫວັດການຝຶກອົບຮົມ' : 'Training History')}</td>
          <td class="val" colspan="3">${escapeHtml(trainingSummary)}</td>
        </tr>
        <tr>
          <td class="lbl">${escapeHtml(isLo ? 'ແນະນຳຕົວ / ໝາຍເຫດ' : 'Bio / Notes')}</td>
          <td class="val" colspan="3">${escapeHtml(data.personalProfile?.shortBio || '—')}</td>
        </tr>
      </tbody>
    </table>

    <div class="section-title">${escapeHtml(
      isLo ? 'V. ສັນຍາຈ້າງງານ (Employment Contracts)' : 'V. Employment Contracts'
    )}</div>
    <table class="form-grid">
      <thead>
        <tr>
          <th style="width:7%" class="center">${escapeHtml(isLo ? 'ລ/ດ' : '#')}</th>
          <th style="width:18%">${escapeHtml(isLo ? 'ເລກທີສັນຍາ' : 'Contract No.')}</th>
          <th style="width:18%">${escapeHtml(isLo ? 'ປະເພດ' : 'Type')}</th>
          <th style="width:22%">${escapeHtml(isLo ? 'ຕຳແໜ່ງ' : 'Position')}</th>
          <th style="width:22%">${escapeHtml(isLo ? 'ໄລຍະເວລາ' : 'Period')}</th>
          <th style="width:13%" class="center">${escapeHtml(isLo ? 'ສະຖານະ' : 'Status')}</th>
        </tr>
      </thead>
      <tbody>
        ${contractRowsHtml}
      </tbody>
    </table>

    <div class="signatures">
      <div class="sig-box">
        <div class="sig-role">${escapeHtml(isLo ? 'ຢັ້ງຢືນໂດຍພະນັກງານ' : 'Employee Signature')}</div>
        <div class="sig-space"></div>
        <div class="sig-name">${escapeHtml(data.fullNameLo)}</div>
        <div class="sig-date">${escapeHtml(isLo ? 'ວັນທີ: ....../....../..........' : 'Date: ....../....../..........')}</div>
      </div>
      <div class="sig-box">
        <div class="sig-role">${escapeHtml(isLo ? 'ຫົວໜ້າພະແນກ / ຜູ້ກວດສອບ' : 'Department Head')}</div>
        <div class="sig-space"></div>
        <div class="sig-name">........................................</div>
        <div class="sig-date">${escapeHtml(isLo ? 'ວັນທີ: ....../....../..........' : 'Date: ....../....../..........')}</div>
      </div>
      <div class="sig-box">
        <div class="sig-role">${escapeHtml(isLo ? 'ຝ່າຍບຸກຄະລາກອນ (HRM)' : 'HR Administration')}</div>
        <div class="sig-space"></div>
        <div class="sig-name">........................................</div>
        <div class="sig-date">${escapeHtml(isLo ? 'ວັນທີ: ....../....../..........' : 'Date: ....../....../..........')}</div>
      </div>
    </div>

    <div class="footer-note">
      <span>${escapeHtml(
        isLo
          ? 'ລັດວິສາຫະກິດຖືຮຸ້ນລາວ (LHSE) · ລະບົບບໍລິຫານຊັບພະຍາກອນມະນຸດ (Smart HR & Time Flow)'
          : 'Lao State Enterprise Holding (LHSE) · Smart HR & Time Flow'
      )}</span>
      <span class="mono">${escapeHtml(formRef)} · A4</span>
    </div>
  </div>
</body>
</html>`;
}

async function waitForIframeResources(doc: Document): Promise<void> {
  const fontReady = (doc as Document & { fonts?: { ready?: Promise<unknown> } }).fonts?.ready;
  if (fontReady) {
    await Promise.race([
      fontReady.catch(() => {}),
      new Promise<void>((resolve) => setTimeout(resolve, 1500))
    ]);
  }

  const images = Array.from(doc.querySelectorAll('img'));
  if (images.length > 0) {
    await Promise.race([
      Promise.all(
        images.map(
          (img) =>
            new Promise<void>((resolve) => {
              if (img.complete) {
                resolve();
                return;
              }
              img.addEventListener('load', () => resolve(), { once: true });
              img.addEventListener('error', () => resolve(), { once: true });
            })
        )
      ),
      new Promise<void>((resolve) => setTimeout(resolve, 1500))
    ]);
  }

  // Allow one animation frame for final font/SVG layout settle
  await new Promise<void>((resolve) => setTimeout(resolve, 60));
}

async function rasterizeSvgDataUriToPng(svgDataUri: string, sizePx = 64): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = sizePx * 2;
        canvas.height = sizePx * 2;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/png'));
          return;
        }
      } catch {
        // Fallback to original SVG data URI
      }
      resolve(svgDataUri);
    };
    img.onerror = () => resolve(svgDataUri);
    img.src = svgDataUri;
  });
}

/**
 * Generates and directly downloads an official A4 Portrait (210mm x 297mm) PDF file
 * of the Employee Personal Profile for official printing and archiving.
 *
 * Uses an isolated offscreen pure-hex A4 iframe so Tailwind v4 oklch() colors and
 * dark-mode styles never interfere with capture, while preserving crisp Lao typography,
 * embedded portrait photo, pre-rasterized official LHSE seal, and 3-column signature block.
 */
export async function exportPersonalProfileA4Pdf(data: PersonalProfileA4Data): Promise<string> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    throw new Error('PDF export requires a browser environment');
  }

  const [{ default: html2canvas }, { jsPDF }, logoPngDataUri] = await Promise.all([
    import('html2canvas'),
    import('jspdf'),
    rasterizeSvgDataUriToPng(getLhseLogoDataUri(64), 64)
  ]);

  const html = buildPersonalProfileA4Html(data, {
    forPdfCanvas: true,
    logoImgSrc: logoPngDataUri
  });
  const filename = buildPersonalProfilePdfFilename(data.employeeCode, data.generatedDateIso);

  // Exact A4 proportions at 96dpi (210mm = 794px, 297mm = 1123px)
  const A4_WIDTH_PX = 794;
  const A4_HEIGHT_PX = 1123;
  const A4_WIDTH_MM = 210;
  const A4_HEIGHT_MM = 297;

  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.left = '-10000px';
  iframe.style.top = '0';
  iframe.style.width = `${A4_WIDTH_PX}px`;
  iframe.style.height = `${A4_HEIGHT_PX}px`;
  iframe.style.border = '0';
  // Keep opacity: 1 and visibility: visible so Chromium paints the offscreen iframe for html2canvas
  iframe.style.opacity = '1';
  iframe.style.visibility = 'visible';
  iframe.style.zIndex = '-1';
  iframe.style.pointerEvents = 'none';
  iframe.style.background = '#ffffff';
  document.body.appendChild(iframe);

  try {
    const iframeDoc = iframe.contentDocument;
    if (!iframeDoc) {
      throw new Error('Unable to initialize offscreen A4 PDF renderer');
    }

    iframeDoc.open();
    iframeDoc.write(html);
    iframeDoc.close();

    await waitForIframeResources(iframeDoc);

    const sheetEl = iframeDoc.querySelector('.sheet') as HTMLElement | null;
    if (!sheetEl) {
      throw new Error('A4 document sheet container missing');
    }

    // Apply exact A4 outer sheet geometry with 12mm/13mm official margins
    sheetEl.style.width = `${A4_WIDTH_PX}px`;
    sheetEl.style.maxWidth = `${A4_WIDTH_PX}px`;
    sheetEl.style.minHeight = `${A4_HEIGHT_PX}px`;
    sheetEl.style.padding = '44px 48px';
    sheetEl.style.background = '#ffffff';
    sheetEl.style.display = 'flex';
    sheetEl.style.flexDirection = 'column';
    sheetEl.style.justifyContent = 'space-between';

    // Expand iframe height if content exceeds a single A4 page so nothing is clipped
    const totalHeightPx = Math.max(A4_HEIGHT_PX, sheetEl.scrollHeight);
    iframe.style.height = `${totalHeightPx}px`;

    // Let layout reflow settle one tick after adjusting iframe height
    await new Promise<void>((resolve) => setTimeout(resolve, 40));

    let canvas: HTMLCanvasElement;
    try {
      canvas = await html2canvas(sheetEl, {
        scale: 2,
        useCORS: true,
        allowTaint: false,
        backgroundColor: '#ffffff',
        width: A4_WIDTH_PX,
        height: totalHeightPx,
        windowWidth: A4_WIDTH_PX,
        windowHeight: totalHeightPx,
        scrollX: 0,
        scrollY: 0,
        logging: false
      });
    } catch {
      // Automatic fallback at lighter scale in memory-constrained browsers
      canvas = await html2canvas(sheetEl, {
        scale: 1.5,
        useCORS: true,
        allowTaint: false,
        backgroundColor: '#ffffff',
        width: A4_WIDTH_PX,
        height: totalHeightPx,
        windowWidth: A4_WIDTH_PX,
        windowHeight: totalHeightPx,
        scrollX: 0,
        scrollY: 0,
        logging: false
      });
    }

    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
      compress: true
    });

    const formRef = `LHSE-HR-PP-${data.employeeCode && data.employeeCode !== '—' ? data.employeeCode : '000'}`;
    pdf.setProperties({
      title: `LHSE Employee Personal Profile - ${data.employeeCode || 'EMPLOYEE'}`,
      subject: `Official A4 Personnel Dossier (${formRef})`,
      author: 'Lao State Enterprise Holding (LHSE)',
      creator: 'Smart-HR-Time Flow'
    });

    const totalHeightMm = (canvas.height * A4_WIDTH_MM) / canvas.width;

    if (totalHeightMm <= A4_HEIGHT_MM + 1.5) {
      // Single clean A4 page fit
      const fittedHeightMm = Math.min(totalHeightMm, A4_HEIGHT_MM);
      const imgData = canvas.toDataURL('image/png');
      pdf.addImage(imgData, 'PNG', 0, 0, A4_WIDTH_MM, fittedHeightMm, undefined, 'FAST');
    } else {
      // Multi-page A4 portrait pagination slicing exact page heights cleanly
      const pageCanvasHeightPx = Math.floor((canvas.width * A4_HEIGHT_MM) / A4_WIDTH_MM);
      let renderedPx = 0;
      let pageIndex = 0;

      while (renderedPx < canvas.height) {
        const sliceHeightPx = Math.min(pageCanvasHeightPx, canvas.height - renderedPx);
        const pageCanvas = document.createElement('canvas');
        pageCanvas.width = canvas.width;
        pageCanvas.height = sliceHeightPx;

        const ctx = pageCanvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
          ctx.drawImage(
            canvas,
            0,
            renderedPx,
            canvas.width,
            sliceHeightPx,
            0,
            0,
            canvas.width,
            sliceHeightPx
          );
        }

        const sliceHeightMm = (sliceHeightPx * A4_WIDTH_MM) / canvas.width;
        if (pageIndex > 0) {
          pdf.addPage('a4', 'portrait');
        }
        pdf.addImage(
          pageCanvas.toDataURL('image/png'),
          'PNG',
          0,
          0,
          A4_WIDTH_MM,
          sliceHeightMm,
          undefined,
          'FAST'
        );

        renderedPx += sliceHeightPx;
        pageIndex += 1;
      }
    }

    const pdfBlob = pdf.output('blob');
    triggerBrowserFileDownload(pdfBlob, filename);

    return filename;
  } finally {
    iframe.remove();
  }
}
