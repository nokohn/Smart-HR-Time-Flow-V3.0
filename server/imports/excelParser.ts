import ExcelJS from 'exceljs';
import {
  classifyExcelHeader,
  normalizeLaoHeader,
  type ClassifiedColumn
} from '../security/restrictedFilter.ts';
import type {
  RestrictedColumnReport,
  SanitizedImportCandidate
} from '../../src/types/enterprise.ts';
import {
  cleanEducationValue,
  computeAgeYears,
  normalizeGenderInput,
  parseBirthDateToIso
} from '../../src/utils/demographics.ts';

export const WORKSHEET_DEPARTMENT_MAP: Record<
  string,
  { departmentId: string; unitType: 'DEPARTMENT' | 'EXECUTIVE_MANAGEMENT' }
> = {
  'ຄະນະອຳນວຍການ': { departmentId: 'BOD', unitType: 'EXECUTIVE_MANAGEMENT' },
  'ບໍລິຫານບັນຊີ-ການເງິນ': { departmentId: 'ADM-FIN', unitType: 'DEPARTMENT' },
  'ທຸລະກິດແຜນການ': { departmentId: 'B-PLAN', unitType: 'DEPARTMENT' },
  'ທຸລະກິດຂີ້ເທົ່າລອຍ': { departmentId: 'FLY-ASH', unitType: 'DEPARTMENT' },
  'ພັດທະນາ': { departmentId: 'DEV', unitType: 'DEPARTMENT' },
  'ກວດສອບພາຍໃນ': { departmentId: 'AUDIT', unitType: 'DEPARTMENT' }
};

export const SUMMARY_SHEET_NAME = 'ສະຫຼຸບລວມ';
export const COMBINED_SHEET_NAME = 'ຂໍ້ມູນລວມທັງໝົດ';

export const REFERENCE_TARGETS = {
  total: 96,
  withEmail: 79,
  withoutEmail: 17
};

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const MAX_SHEETS = 25;
const MAX_ROWS_PER_SHEET = 3000;
const MAX_COLUMNS_PER_SHEET = 50;
const MAX_TOTAL_CELLS = 100_000;
const PARSE_TIMEOUT_MS = 15_000;

// V3.2.1 (V321-010): Pre-decompression ZIP container safety budgets
export const MAX_ZIP_ENTRIES = 200;
export const MAX_ZIP_UNCOMPRESSED_BYTES = 50 * 1024 * 1024; // 50 MB
export const MAX_ZIP_COMPRESSION_RATIO = 100;
const MIN_BYTES_FOR_RATIO_CHECK = 64 * 1024; // 64 KB
const BLOCKED_OOXML_ENTRY_PATTERNS = [
  /(^|\/)vbaproject\.bin$/i,
  /(^|\/)activex\//i,
  /(^|\/)embeddings\//i,
  /\.(exe|bat|cmd|ps1|vbs|vbe|js|jse|msi|dll|scr|com|pif|hta)$/i
];

export interface ZipSafetyInspectionResult {
  entryCount: number;
  totalUncompressedBytes: number;
  totalCompressedBytes: number;
}

/**
 * V3.2.1 (V321-010): Pure-Buffer ZIP Central Directory pre-decompression safety inspection.
 * Runs BEFORE ExcelJS inflates any OOXML XML streams, blocking ZIP bombs, excessive entry counts,
 * path traversal entries, and embedded VBA macros/OLE payloads.
 */
export function inspectOoxmlZipArchiveSafety(buffer: Buffer): ZipSafetyInspectionResult {
  if (!buffer || buffer.length < 22) {
    throw new Error('Invalid file signature: expected OOXML (.xlsx) container');
  }
  if (buffer[0] !== 0x50 || buffer[1] !== 0x4b || buffer[2] !== 0x03 || buffer[3] !== 0x04) {
    throw new Error('Invalid file signature: expected OOXML (.xlsx) container');
  }

  // Locate ZIP End of Central Directory record (EOCD signature 0x06054b50) within last 65,557 bytes
  const minEocdOffset = Math.max(0, buffer.length - 65557);
  let eocdOffset = -1;
  for (let i = buffer.length - 22; i >= minEocdOffset; i--) {
    if (
      buffer[i] === 0x50 &&
      buffer[i + 1] === 0x4b &&
      buffer[i + 2] === 0x05 &&
      buffer[i + 3] === 0x06
    ) {
      const commentLen = buffer.readUInt16LE(i + 20);
      if (i + 22 + commentLen === buffer.length) {
        eocdOffset = i;
        break;
      }
    }
  }

  if (eocdOffset === -1) {
    throw new Error('ZIP_CONTAINER_INVALID: Missing ZIP End-of-Central-Directory record');
  }

  const totalEntries = buffer.readUInt16LE(eocdOffset + 10);
  const centralDirSize = buffer.readUInt32LE(eocdOffset + 12);
  const centralDirOffset = buffer.readUInt32LE(eocdOffset + 16);

  if (totalEntries === 0) {
    throw new Error('ZIP_CONTAINER_INVALID: Archive contains zero entries');
  }
  if (totalEntries > MAX_ZIP_ENTRIES) {
    throw new Error(
      `ZIP_BOMB_REJECTED: Archive contains ${totalEntries} entries (exceeds limit of ${MAX_ZIP_ENTRIES})`
    );
  }
  if (
    centralDirOffset > buffer.length ||
    centralDirOffset + centralDirSize > buffer.length
  ) {
    throw new Error('ZIP_CONTAINER_INVALID: Central directory extends beyond archive bounds');
  }

  let offset = centralDirOffset;
  let parsedEntries = 0;
  let totalUncompressedBytes = 0;
  let totalCompressedBytes = 0;
  const centralDirEnd = centralDirOffset + centralDirSize;

  while (offset < centralDirEnd && parsedEntries < totalEntries) {
    if (offset + 46 > buffer.length) {
      throw new Error('ZIP_CONTAINER_INVALID: Truncated central directory entry header');
    }
    if (buffer.readUInt32LE(offset) !== 0x02014b50) {
      throw new Error('ZIP_CONTAINER_INVALID: Corrupt central directory signature');
    }

    const compressionMethod = buffer.readUInt16LE(offset + 10);
    const compressedSize = buffer.readUInt32LE(offset + 20);
    const uncompressedSize = buffer.readUInt32LE(offset + 24);
    const fileNameLen = buffer.readUInt16LE(offset + 28);
    const extraFieldLen = buffer.readUInt16LE(offset + 30);
    const commentLen = buffer.readUInt16LE(offset + 32);

    const headerEnd = offset + 46 + fileNameLen + extraFieldLen + commentLen;
    if (headerEnd > buffer.length) {
      throw new Error('ZIP_CONTAINER_INVALID: Central directory entry exceeds buffer length');
    }

    const entryName = buffer.toString('utf8', offset + 46, offset + 46 + fileNameLen);

    // Reject path traversal & illegal characters
    if (
      entryName.includes('\0') ||
      entryName.startsWith('/') ||
      entryName.includes('\\') ||
      entryName.split('/').some((seg) => seg === '..')
    ) {
      throw new Error(`ZIP_PATH_TRAVERSAL_REJECTED: Unsafe archive entry path "${entryName.slice(0, 80)}"`);
    }

    // Reject embedded VBA macros, ActiveX, OLE embeddings, and executable files
    if (BLOCKED_OOXML_ENTRY_PATTERNS.some((re) => re.test(entryName))) {
      throw new Error(
        `ZIP_MACRO_OR_EMBEDDING_REJECTED: Disallowed macro or embedded object "${entryName.slice(0, 80)}"`
      );
    }

    // Reject ZIP64 sentinel / overflow values or decompression bombs before inflating
    if (uncompressedSize === 0xffffffff || compressedSize === 0xffffffff) {
      throw new Error('ZIP_BOMB_REJECTED: ZIP64 oversized entry is not permitted for HR Excel imports');
    }

    totalUncompressedBytes += uncompressedSize;
    totalCompressedBytes += compressedSize;

    if (totalUncompressedBytes > MAX_ZIP_UNCOMPRESSED_BYTES) {
      throw new Error(
        `ZIP_BOMB_REJECTED: Total uncompressed archive size exceeds ${Math.round(MAX_ZIP_UNCOMPRESSED_BYTES / (1024 * 1024))} MB limit`
      );
    }

    if (uncompressedSize >= MIN_BYTES_FOR_RATIO_CHECK) {
      if (compressionMethod !== 0 && compressedSize === 0) {
        throw new Error(`ZIP_BOMB_REJECTED: Entry "${entryName.slice(0, 80)}" declares zero compressed bytes`);
      }
      if (compressedSize > 0 && uncompressedSize / compressedSize > MAX_ZIP_COMPRESSION_RATIO) {
        throw new Error(
          `ZIP_BOMB_REJECTED: Compression ratio exceeds ${MAX_ZIP_COMPRESSION_RATIO}:1 on "${entryName.slice(0, 80)}"`
        );
      }
    }

    parsedEntries += 1;
    offset = headerEnd;
  }

  return {
    entryCount: parsedEntries,
    totalUncompressedBytes,
    totalCompressedBytes
  };
}

/**
 * Neutralizes spreadsheet formula injection prefixes (=, +, -, @, leading control tabs)
 * on imported text fields so downstream CSV/Excel exports cannot execute formulas.
 */
export function sanitizeImportedTextField(raw: string): string {
  const cleaned = raw.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
  if (!cleaned) return '';
  if (/^[=+\-@\t\r]/.test(cleaned)) {
    return `'${cleaned}`;
  }
  return cleaned;
}

function columnNumberToLetter(col: number): string {
  let temp = col;
  let letter = '';
  while (temp > 0) {
    const rem = (temp - 1) % 26;
    letter = String.fromCharCode(65 + rem) + letter;
    temp = Math.floor((temp - 1) / 26);
  }
  return letter || 'A';
}

function extractSafeCellText(cellValue: ExcelJS.CellValue): string {
  if (cellValue === null || cellValue === undefined) return '';
  if (typeof cellValue === 'string' || typeof cellValue === 'number' || typeof cellValue === 'boolean') {
    return String(cellValue).trim();
  }
  if (cellValue instanceof Date) {
    return cellValue.toISOString().slice(0, 10);
  }
  if (typeof cellValue === 'object') {
    if ('text' in cellValue && typeof cellValue.text === 'string') return cellValue.text.trim();
    if ('richText' in cellValue && Array.isArray(cellValue.richText)) {
      return cellValue.richText.map((r) => r.text).join('').trim();
    }
    // Never execute formulas; read cached primitive result only if safe, never formula string
    if ('result' in cellValue && cellValue.result !== undefined && cellValue.result !== null) {
      if (typeof cellValue.result === 'object') return '';
      return String(cellValue.result).trim();
    }
  }
  return '';
}

export function normalizeDepartmentInput(rawDept: string, fallbackDeptId: string): {
  departmentId: string;
  unitType: 'DEPARTMENT' | 'EXECUTIVE_MANAGEMENT';
  matched: boolean;
} {
  const norm = normalizeLaoHeader(rawDept);
  if (!norm) {
    return {
      departmentId: fallbackDeptId,
      unitType: fallbackDeptId === 'BOD' ? 'EXECUTIVE_MANAGEMENT' : 'DEPARTMENT',
      matched: true
    };
  }

  const upper = norm.toUpperCase();
  if (upper === 'ADM-FIN' || norm.includes('ບໍລິຫານບັນຊີ')) {
    return { departmentId: 'ADM-FIN', unitType: 'DEPARTMENT', matched: true };
  }
  if (
    upper === 'B-PLAN' ||
    upper === 'BIZ-PLAN' ||
    norm.includes('ທຸລະກິດແຜນການ') ||
    norm.includes('ແຜນການ')
  ) {
    return { departmentId: 'B-PLAN', unitType: 'DEPARTMENT', matched: true };
  }
  if (upper === 'FLY-ASH' || norm.includes('ຂີ້ເທົ່າລອຍ')) {
    return { departmentId: 'FLY-ASH', unitType: 'DEPARTMENT', matched: true };
  }
  if (upper === 'DEV' || norm === 'ພັດທະນາ' || norm.includes('ພະແນກພັດທະນາ')) {
    return { departmentId: 'DEV', unitType: 'DEPARTMENT', matched: true };
  }
  if (upper === 'AUDIT' || norm.includes('ກວດສອບພາຍໃນ')) {
    return { departmentId: 'AUDIT', unitType: 'DEPARTMENT', matched: true };
  }
  if (
    upper === 'BOD' ||
    upper === 'LHSE' ||
    norm === '-' ||
    norm.includes('ຄະນະອຳນວຍການ') ||
    norm.includes('ອຳນວຍການ') ||
    norm.includes('ຄະນະບໍລິຫານ')
  ) {
    return { departmentId: 'BOD', unitType: 'EXECUTIVE_MANAGEMENT', matched: true };
  }

  return {
    departmentId: fallbackDeptId,
    unitType: fallbackDeptId === 'BOD' ? 'EXECUTIVE_MANAGEMENT' : 'DEPARTMENT',
    matched: false
  };
}

function isSubtotalOrFooterRow(sourceRefNo: string, fullNameLo: string, emailRaw: string): boolean {
  const refNorm = normalizeLaoHeader(sourceRefNo).toLowerCase();
  const nameNorm = normalizeLaoHeader(fullNameLo).toLowerCase();
  if (/^(ລວມ|ລວມທັງໝົດ|ຍອດລວມ|total|subtotal|grand total|summary)/.test(refNorm)) {
    return true;
  }
  if (/^(ລວມ|ລວມທັງໝົດ|ຍອດລວມ|total|subtotal|grand total|summary)/.test(nameNorm)) {
    return true;
  }
  // Subtotal footer rows in LHSE workbook often put 'ລວມ' in col A and employee count (digits) in col B
  if (!emailRaw && /^\d+(\.\d+)?$/.test(nameNorm)) {
    return true;
  }
  return false;
}

export function isValidEmailFormat(email: string): boolean {
  if (!email) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export interface ParsedWorkbookAnalysis {
  fileName: string;
  worksheetCount: number;
  sheetNames: string[];
  candidates: SanitizedImportCandidate[];
  restrictedColumnsDetected: RestrictedColumnReport[];
  unknownColumnsExcluded: RestrictedColumnReport[];
  totalCandidates: number;
  validRows: number;
  invalidRows: number;
  duplicateRows: number;
  missingEmails: number;
  departmentMismatches: number;
  reconciliationSummary: {
    referenceTargetTotal: number;
    referenceTargetWithEmail: number;
    referenceTargetWithoutEmail: number;
    detectedDepartmentRows: number;
    detectedCombinedRows: number;
    summarySheetRows: Record<string, number>;
    warnings: string[];
  };
}

export async function parseAndScrubWorkbookBuffer(
  buffer: Buffer,
  fileName: string,
  existingEmployees: Array<{ id: string; email?: string; fullNameLo: string; departmentId: string }> = []
): Promise<ParsedWorkbookAnalysis> {
  if (!buffer || buffer.length === 0) {
    throw new Error('Uploaded file is empty');
  }
  if (buffer.length > MAX_UPLOAD_BYTES) {
    throw new Error('File exceeds maximum allowed 10 MB security limit');
  }
  // V3.2.1 (V321-010): Inspect ZIP Central Directory BEFORE ExcelJS inflates any XML streams
  inspectOoxmlZipArchiveSafety(buffer);

  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as unknown as ArrayBuffer);

  if (workbook.worksheets.length === 0 || workbook.worksheets.length > MAX_SHEETS) {
    throw new Error(`Unexpected worksheet count (${workbook.worksheets.length}); workbook rejected`);
  }

  const restrictedMap = new Map<string, RestrictedColumnReport>();
  const unknownMap = new Map<string, RestrictedColumnReport>();
  const candidates: SanitizedImportCandidate[] = [];
  const summarySheetRows: Record<string, number> = {};
  const warnings: string[] = [];

  let detectedCombinedRows = 0;
  let departmentMismatches = 0;

  const existingByEmail = new Set(
    existingEmployees.filter((e) => e.email).map((e) => e.email!.trim().toLowerCase())
  );
  const existingByNameDept = new Set(
    existingEmployees.map((e) => `${normalizeLaoHeader(e.fullNameLo)}|${e.departmentId}`)
  );

  const seenEmailInBatch = new Set<string>();
  const seenNameDeptInBatch = new Set<string>();
  const parseDeadlineMs = Date.now() + PARSE_TIMEOUT_MS;
  let totalProcessedCells = 0;

  for (const worksheet of workbook.worksheets) {
    if (Date.now() > parseDeadlineMs) {
      throw new Error('Workbook parsing exceeded maximum allowed processing time (15s)');
    }
    const sheetName = normalizeLaoHeader(worksheet.name);
    if (worksheet.rowCount > MAX_ROWS_PER_SHEET) {
      throw new Error(`Worksheet "${sheetName}" exceeds maximum safe row limit (${MAX_ROWS_PER_SHEET})`);
    }
    if (worksheet.columnCount > MAX_COLUMNS_PER_SHEET) {
      throw new Error(`Worksheet "${sheetName}" exceeds maximum safe column limit (${MAX_COLUMNS_PER_SHEET})`);
    }
    totalProcessedCells += worksheet.rowCount * Math.max(1, worksheet.columnCount);
    if (totalProcessedCells > MAX_TOTAL_CELLS) {
      throw new Error(`Workbook exceeds maximum safe cell budget (${MAX_TOTAL_CELLS.toLocaleString()} cells)`);
    }

    // Apply header inspection & restricted filtering to EVERY worksheet (including summary & combined!)
    const headerRowIdx = sheetName === SUMMARY_SHEET_NAME ? 3 : 4;
    const headerRow = worksheet.getRow(headerRowIdx);
    const classifiedCols: ClassifiedColumn[] = [];

    headerRow.eachCell({ includeEmpty: false }, (cell, colNumber) => {
      if (colNumber > MAX_COLUMNS_PER_SHEET) return;
      const colLetter = columnNumberToLetter(colNumber);
      const classified = classifyExcelHeader(colNumber, colLetter, extractSafeCellText(cell.value));
      classifiedCols.push(classified);

      if (classified.classification === 'RESTRICTED') {
        const key = `${classified.colLetter}:${classified.normalizedHeader}`;
        const prev = restrictedMap.get(key);
        if (!prev) {
          restrictedMap.set(key, {
            sourceColumnRef: `${sheetName}!${classified.colLetter}`,
            normalizedHeader: classified.normalizedHeader,
            detectedCount: 0,
            exclusionReason: classified.restrictedReason || 'Restricted policy column',
            exclusionPolicy:
              classified.restrictedPolicy === 'PENDING_HR_POLICY'
                ? 'PENDING_HR_POLICY'
                : classified.restrictedPolicy === 'PRIVACY_SAFEGUARD_DEFAULT'
                ? 'PRIVACY_SAFEGUARD_DEFAULT'
                : 'MANDATORY_EXCLUSION',
            status: 'EXCLUDED_BEFORE_PREVIEW'
          });
        }
      } else if (classified.classification === 'UNKNOWN') {
        const key = `${classified.colLetter}:${classified.normalizedHeader}`;
        if (!unknownMap.has(key)) {
          unknownMap.set(key, {
            sourceColumnRef: `${sheetName}!${classified.colLetter}`,
            normalizedHeader: classified.normalizedHeader,
            detectedCount: 0,
            exclusionReason: classified.restrictedReason || 'Unknown header',
            exclusionPolicy: 'UNKNOWN_COLUMN',
            status: 'EXCLUDED_BEFORE_PREVIEW'
          });
        }
      }
    });

    // Count non-empty restricted cells ONLY as integer metadata counts (NEVER reading or storing values!)
    for (let r = headerRowIdx + 1; r <= worksheet.rowCount; r++) {
      const row = worksheet.getRow(r);
      for (const col of classifiedCols) {
        if (col.classification === 'RESTRICTED') {
          const val = extractSafeCellText(row.getCell(col.colIndex).value);
          if (val !== '') {
            const key = `${col.colLetter}:${col.normalizedHeader}`;
            const entry = restrictedMap.get(key);
            if (entry) entry.detectedCount += 1;
          }
        } else if (col.classification === 'UNKNOWN') {
          const val = extractSafeCellText(row.getCell(col.colIndex).value);
          if (val !== '') {
            const key = `${col.colLetter}:${col.normalizedHeader}`;
            const entry = unknownMap.get(key);
            if (entry) entry.detectedCount += 1;
          }
        }
      }
    }

    if (sheetName === SUMMARY_SHEET_NAME) {
      let summaryCount = 0;
      for (let r = 4; r <= worksheet.rowCount; r++) {
        const text = extractSafeCellText(worksheet.getRow(r).getCell(2).value);
        if (text) summaryCount++;
      }
      summarySheetRows[sheetName] = summaryCount;
      continue;
    }

    if (sheetName === COMBINED_SHEET_NAME) {
      for (let r = 5; r <= worksheet.rowCount; r++) {
        const row = worksheet.getRow(r);
        const refCol = classifiedCols.find((c) => c.approvedKey === 'sourceRefNo');
        const nameCol = classifiedCols.find((c) => c.approvedKey === 'fullNameLo');
        const emailCol = classifiedCols.find((c) => c.approvedKey === 'email');
        const refVal = refCol ? extractSafeCellText(row.getCell(refCol.colIndex).value) : '';
        const nameVal = nameCol ? normalizeLaoHeader(extractSafeCellText(row.getCell(nameCol.colIndex).value)) : '';
        const emailVal = emailCol ? extractSafeCellText(row.getCell(emailCol.colIndex).value) : '';
        if (nameVal && !isSubtotalOrFooterRow(refVal, nameVal, emailVal)) {
          detectedCombinedRows++;
        }
      }
      continue;
    }

    const mappedUnit = WORKSHEET_DEPARTMENT_MAP[sheetName];
    if (!mappedUnit) {
      warnings.push(`Unexpected worksheet "${sheetName}" skipped from primary employee import.`);
      continue;
    }

    let sheetCandidates = 0;
    for (let r = 5; r <= worksheet.rowCount; r++) {
      const row = worksheet.getRow(r);
      const getApproved = (key: string): string => {
        const col = classifiedCols.find((c) => c.approvedKey === key);
        if (!col) return '';
        return extractSafeCellText(row.getCell(col.colIndex).value);
      };

      const sourceRefNo = sanitizeImportedTextField(normalizeLaoHeader(getApproved('sourceRefNo')));
      const fullNameLo = sanitizeImportedTextField(normalizeLaoHeader(getApproved('fullNameLo')));
      const emailRaw = getApproved('email').trim();
      const jobPositionTitle = sanitizeImportedTextField(normalizeLaoHeader(getApproved('jobPositionTitle')));
      const departmentRaw = getApproved('departmentRaw');
      const genderRaw = getApproved('gender');
      const birthDateRaw = getApproved('birthDate');
      const ageRaw = getApproved('ageYears');
      const generalEduRaw = getApproved('generalEducation');
      const eduLevelRaw = getApproved('educationLevel');

      // Skip empty trailing rows and summary total rows ("ລວມທັງໝົດ", "ລວມ", numeric footer totals)
      if (!fullNameLo && !emailRaw && !jobPositionTitle) continue;
      if (isSubtotalOrFooterRow(sourceRefNo, fullNameLo, emailRaw)) continue;

      const gender = normalizeGenderInput(genderRaw, fullNameLo);
      const birthDate = parseBirthDateToIso(birthDateRaw);
      const parsedAgeNum = ageRaw && /^\d{1,3}$/.test(ageRaw.trim()) ? Number(ageRaw.trim()) : undefined;
      const ageYears = computeAgeYears(birthDate, parsedAgeNum) ?? undefined;
      const generalEducation = cleanEducationValue(generalEduRaw, 'ສາຍສາມັນ');
      const educationLevel = cleanEducationValue(eduLevelRaw, 'ວິຊາສະເພາະ');

      sheetCandidates++;
      const validationMessages: string[] = [];
      let validationStatus: SanitizedImportCandidate['validationStatus'] = 'VALID';

      if (!fullNameLo) {
        validationStatus = 'INVALID';
        validationMessages.push('Missing full name (ຊື່ ແລະ ນາມສະກຸນ)');
      }
      if (!sourceRefNo) {
        validationMessages.push('Source No is missing (preserved as valid candidate if name exists)');
        if (validationStatus === 'VALID') validationStatus = 'WARNING';
      }

      const deptCheck = normalizeDepartmentInput(departmentRaw, mappedUnit.departmentId);
      if (!deptCheck.matched) {
        departmentMismatches++;
        validationMessages.push(`Department value "${departmentRaw}" mismatched sheet unit ${mappedUnit.departmentId}`);
        if (validationStatus === 'VALID') validationStatus = 'WARNING';
      }

      let email = '';
      if (emailRaw) {
        if (isValidEmailFormat(emailRaw)) {
          email = emailRaw.toLowerCase();
        } else {
          validationStatus = 'INVALID';
          validationMessages.push(`Invalid email format: ${emailRaw}`);
        }
      } else {
        validationMessages.push('Missing email — employee will remain ACCOUNT_PENDING');
        if (validationStatus === 'VALID') validationStatus = 'WARNING';
      }

      const nameDeptKey = `${fullNameLo}|${deptCheck.departmentId}`;
      const isDuplicateEmail = Boolean(email && (existingByEmail.has(email) || seenEmailInBatch.has(email)));
      const isDuplicateNameDept = Boolean(
        fullNameLo && (existingByNameDept.has(nameDeptKey) || seenNameDeptInBatch.has(nameDeptKey))
      );

      if (isDuplicateEmail || isDuplicateNameDept) {
        validationStatus = 'DUPLICATE';
        validationMessages.push(
          isDuplicateEmail ? 'Duplicate email detected' : 'Duplicate name + department candidate detected'
        );
      }

      if (email) seenEmailInBatch.add(email);
      if (fullNameLo) seenNameDeptInBatch.add(nameDeptKey);

      candidates.push({
        id: `row-${mappedUnit.departmentId}-${r}`,
        sheetName,
        rowNumber: r,
        sourceRefNo,
        fullNameLo,
        email,
        gender,
        birthDate,
        ageYears,
        educationLevel,
        generalEducation,
        jobPositionTitle,
        departmentId: deptCheck.departmentId,
        unitType: deptCheck.unitType,
        validationStatus,
        validationMessages
      });
    }

    summarySheetRows[mappedUnit.departmentId] = sheetCandidates;
  }

  const validRows = candidates.filter((c) => c.validationStatus === 'VALID' || c.validationStatus === 'WARNING').length;
  const invalidRows = candidates.filter((c) => c.validationStatus === 'INVALID').length;
  const duplicateRows = candidates.filter((c) => c.validationStatus === 'DUPLICATE').length;
  const missingEmails = candidates.filter((c) => !c.email).length;

  if (candidates.length !== REFERENCE_TARGETS.total) {
    warnings.push(
      `Detected ${candidates.length} candidate rows vs Excel summary target ${REFERENCE_TARGETS.total}. Review missing/incomplete rows before HR approval.`
    );
  }

  return {
    fileName,
    worksheetCount: workbook.worksheets.length,
    sheetNames: workbook.worksheets.map((w) => normalizeLaoHeader(w.name)),
    candidates,
    restrictedColumnsDetected: Array.from(restrictedMap.values()),
    unknownColumnsExcluded: Array.from(unknownMap.values()),
    totalCandidates: candidates.length,
    validRows,
    invalidRows,
    duplicateRows,
    missingEmails,
    departmentMismatches,
    reconciliationSummary: {
      referenceTargetTotal: REFERENCE_TARGETS.total,
      referenceTargetWithEmail: REFERENCE_TARGETS.withEmail,
      referenceTargetWithoutEmail: REFERENCE_TARGETS.withoutEmail,
      detectedDepartmentRows: candidates.length,
      detectedCombinedRows,
      summarySheetRows,
      warnings
    }
  };
}

/**
 * Generates a 100% SYNTHETIC 8-worksheet .xlsx fixture matching Employ_Data_with_Email(1).xlsx
 * Includes synthetic Lao names and dummy restricted column values (H, J, K, L, M, N) + invisible U+200B headers
 * so QA/HR can prove restricted values are scrubbed prior to preview and persistence.
 */
export async function generateSyntheticExcelFixtureBuffer(): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();

  const headers = [
    'No',
    'ຊື່ ແລະ ນາມສະກຸນ',
    'Email',
    'ຕຳແໜ່ງ',
    'ພະແນກ',
    'ວັນເດືອນປີເກິດ',
    'ສັງກັດລັດ',
    'ຊາວ\u200Bໜຸ່ມ', // includes invisible U+200B to test Unicode normalization!
    'ແມ່ຍິງ',
    'ກຳມະບານ',
    'ພັກ\u200Bສຳຮອງ',
    'ພັກສົມບູນ',
    'ຊົນເຜົ່າ',
    'ສາສະໜາ',
    'ສາຍສາມັນ',
    'ວິຊາສະເພາະ',
    'ທິດສະດີ'
  ];

  const summary = wb.addWorksheet(SUMMARY_SHEET_NAME);
  summary.getRow(3).values = ['No', 'ພະແນກ', 'ຈຳນວນ'];
  summary.getRow(4).values = [1, 'ຄະນະອຳນວຍການ', 2];
  summary.getRow(5).values = [2, 'ບໍລິຫານບັນຊີ-ການເງິນ', 3];

  const unitFixtures: Array<{ sheet: string; dept: string; rows: Array<[number | string, string, string, string]> }> = [
    {
      sheet: 'ຄະນະອຳນວຍການ',
      dept: 'ຄະນະອຳນວຍການ',
      rows: [
        [1, 'ທ່ານ ຄຳພອນ ວົງສະຫວັດ (ຕົວຢ່າງ)', 'syn.bod1@lhse-synthetic.test', 'ຜູ້ອຳນວຍການໃຫຍ່'],
        [2, 'ທ່ານ ນາງ ມະນີວັນ ສີປະເສີດ (ຕົວຢ່າງ)', 'syn.bod2@lhse-synthetic.test', 'ຮອງຜູ້ອຳນວຍການ']
      ]
    },
    {
      sheet: 'ບໍລິຫານບັນຊີ-ການເງິນ',
      dept: 'ADM-FIN',
      rows: [
        [1, 'ທ້າວ ສົມຊາຍ ພົມມະວົງ (ຕົວຢ່າງ)', 'syn.fin1@lhse-synthetic.test', 'ຫົວໜ້າພະແນກ'],
        [2, 'ນາງ ວິໄລພອນ ແກ້ວມະນີ (ຕົວຢ່າງ)', 'syn.fin2@lhse-synthetic.test', 'ພະນັກງານບັນຊີ'],
        [3, 'ທ້າວ ບຸນມີ ໄຊຍະວົງ (ຕົວຢ່າງ)', '', 'ພະນັກງານບໍລິຫານ']
      ]
    },
    {
      sheet: 'ທຸລະກິດແຜນການ',
      dept: 'B-PLAN',
      rows: [[1, 'ນາງ ຈັນທະລາ ດວງປັນຍາ (ຕົວຢ່າງ)', 'syn.biz1@lhse-synthetic.test', 'ວິຊາການແຜນການ']]
    },
    {
      sheet: 'ທຸລະກິດຂີ້ເທົ່າລອຍ',
      dept: 'FLY-ASH',
      rows: [[1, 'ທ້າວ ພູທອນ ລາດຊະວົງ (ຕົວຢ່າງ)', 'syn.fly1@lhse-synthetic.test', 'ວິສະວະກອນພາກສະໜາມ']]
    },
    {
      sheet: 'ພັດທະນາ',
      dept: 'DEV',
      rows: [[1, 'ນາງ ປານີ ອິນທະວົງ (ຕົວຢ່າງ)', 'syn.dev1@lhse-synthetic.test', 'ນັກວິເຄາະໂຄງການ']]
    },
    {
      sheet: 'ກວດສອບພາຍໃນ',
      dept: 'AUDIT',
      rows: [[1, 'ທ້າວ ອານຸສອນ ສຸວັນນະວົງ (ຕົວຢ່າງ)', 'syn.aud1@lhse-synthetic.test', 'ຜູ້ກວດສອບພາຍໃນ']]
    }
  ];

  const combinedRows: Array<[number, string, string, string, string]> = [];
  let seq = 1;

  for (const unit of unitFixtures) {
    const ws = wb.addWorksheet(unit.sheet);
    ws.getRow(1).values = [`Synthetic Fixture — ${unit.sheet}`];
    ws.getRow(4).values = headers;
    unit.rows.forEach((r, idx) => {
      ws.getRow(5 + idx).values = [
        r[0],
        r[1],
        r[2],
        r[3],
        unit.dept,
        '1990-01-01',
        'ລັດຖະກອນ',
        'SYNTHETIC_RESTRICTED_YOUTH',
        'SYNTHETIC_WOMEN',
        'SYNTHETIC_RESTRICTED_UNION',
        'SYNTHETIC_RESTRICTED_RESERVE_PARTY',
        'SYNTHETIC_RESTRICTED_FULL_PARTY',
        'SYNTHETIC_RESTRICTED_ETHNICITY',
        'SYNTHETIC_RESTRICTED_RELIGION',
        'ມ.7',
        'ປະລິນຍາຕີ',
        'ຂັ້ນຕົ້ນ'
      ];
      combinedRows.push([seq++, r[1], r[2], r[3], unit.dept]);
    });
  }

  const combined = wb.addWorksheet(COMBINED_SHEET_NAME);
  combined.getRow(4).values = headers.slice(0, 5);
  combinedRows.forEach((r, idx) => {
    combined.getRow(5 + idx).values = r;
  });

  const out = await wb.xlsx.writeBuffer();
  return Buffer.from(out);
}
