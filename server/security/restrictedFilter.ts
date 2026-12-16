/**
 * Restricted Data Policy & Unicode Normalization Engine
 * Mandatory exclusions per LHSE Master Prompt & Phase 04.
 * NEVER transmits restricted cell values to preview, database, logs, exports, or AI.
 */

export function normalizeLaoHeader(raw: unknown): string {
  if (raw === null || raw === undefined) return '';
  return String(raw)
    .normalize('NFC')
    .replace(/\u0ECD\u0EB2/g, '\u0EB3')
    .replace(/[\u200B-\u200D\uFEFF\u00AD]/g, '')
    .replace(/\u00A0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface RestrictedRule {
  aliases: string[];
  policy: 'MANDATORY_EXCLUSION' | 'PRIVACY_SAFEGUARD_DEFAULT' | 'PENDING_HR_POLICY';
  reason: string;
}

export const RESTRICTED_COLUMN_RULES: RestrictedRule[] = [
  {
    aliases: ['ຊາວໜຸ່ມ'],
    policy: 'MANDATORY_EXCLUSION',
    reason: 'Youth union affiliation (Mandatory exclusion)'
  },
  {
    aliases: ['ກຳມະບານ'],
    policy: 'MANDATORY_EXCLUSION',
    reason: 'Trade union affiliation (Mandatory exclusion)'
  },
  {
    aliases: ['ພັກສຳຮອງ'],
    policy: 'MANDATORY_EXCLUSION',
    reason: 'Reserve party membership (Mandatory exclusion)'
  },
  {
    aliases: ['ພັກສົມບູນ', 'ສະມາຊິກພັກສົມບູນ'],
    policy: 'MANDATORY_EXCLUSION',
    reason: 'Full party membership (Mandatory exclusion)'
  },
  {
    aliases: ['ພັກ', 'ສະມາຊິກພັກ'],
    policy: 'MANDATORY_EXCLUSION',
    reason: 'Political party affiliation alias (Mandatory exclusion)'
  },
  {
    aliases: ['ຊົນເຜົ່າ'],
    policy: 'MANDATORY_EXCLUSION',
    reason: 'Ethnicity information (Mandatory exclusion)'
  },
  {
    aliases: ['ສາສະໜາ'],
    policy: 'PRIVACY_SAFEGUARD_DEFAULT',
    reason: 'Religion (Excluded by default privacy safeguard pending LHSE policy)'
  },
  {
    aliases: ['ສັງກັດລັດ'],
    policy: 'PENDING_HR_POLICY',
    reason: 'Civil servant status (Excluded until HR confirms field semantics)'
  },
  {
    aliases: ['ແມ່ຍິງ'],
    policy: 'PENDING_HR_POLICY',
    reason: 'Women union attribute (Excluded pending HR privacy review)'
  },
  {
    aliases: ['ທິດສະດີ'],
    policy: 'PENDING_HR_POLICY',
    reason: 'Political/theoretical education (Excluded pending HR review)'
  }
];

export type ApprovedColumnKey =
  | 'sourceRefNo'
  | 'fullNameLo'
  | 'email'
  | 'jobPositionTitle'
  | 'departmentRaw'
  | 'gender'
  | 'birthDate'
  | 'ageYears'
  | 'generalEducation'
  | 'educationLevel';

export const APPROVED_HEADER_ALIASES: Record<string, ApprovedColumnKey> = {
  no: 'sourceRefNo',
  'no.': 'sourceRefNo',
  'ລຳດັບ': 'sourceRefNo',
  'ຊື່ ແລະ ນາມສະກຸນ': 'fullNameLo',
  'ຊື່ແລະນາມສະກຸນ': 'fullNameLo',
  email: 'email',
  'ອີເມວ': 'email',
  'ຕຳແໜ່ງ': 'jobPositionTitle',
  'ພະແນກ': 'departmentRaw',
  'ເພດ': 'gender',
  gender: 'gender',
  sex: 'gender',
  'ວັນເດືອນປີເກິດ': 'birthDate',
  'ວັນເດືອນປີເກີດ': 'birthDate',
  dob: 'birthDate',
  'date of birth': 'birthDate',
  'birth date': 'birthDate',
  'ອາຍຸ': 'ageYears',
  age: 'ageYears',
  'ສາຍສາມັນ': 'generalEducation',
  'ວິຊາສະເພາະ': 'educationLevel',
  'ການສຶກສາ': 'educationLevel',
  'ການສືກສາ': 'educationLevel',
  'ລະດັບການສຶກສາ': 'educationLevel',
  'ວຸດທິການສຶກສາ': 'educationLevel',
  education: 'educationLevel',
  'education level': 'educationLevel'
};

export interface ClassifiedColumn {
  colIndex: number;
  colLetter: string;
  normalizedHeader: string;
  classification: 'APPROVED' | 'RESTRICTED' | 'UNKNOWN';
  approvedKey?: ApprovedColumnKey;
  restrictedPolicy?: RestrictedRule['policy'];
  restrictedReason?: string;
}

export function classifyExcelHeader(colIndex: number, colLetter: string, rawHeader: unknown): ClassifiedColumn {
  const normalizedHeader = normalizeLaoHeader(rawHeader);
  if (!normalizedHeader) {
    return {
      colIndex,
      colLetter,
      normalizedHeader: `(Empty Column ${colLetter})`,
      classification: 'UNKNOWN',
      restrictedReason: 'Empty or unnamed column excluded'
    };
  }

  const lower = normalizedHeader.toLowerCase();

  // Check explicit exact normalized restricted aliases first (never broad substring matching!)
  for (const rule of RESTRICTED_COLUMN_RULES) {
    if (rule.aliases.some((alias) => normalizeLaoHeader(alias).toLowerCase() === lower)) {
      return {
        colIndex,
        colLetter,
        normalizedHeader,
        classification: 'RESTRICTED',
        restrictedPolicy: rule.policy,
        restrictedReason: rule.reason
      };
    }
  }

  const approvedKey = APPROVED_HEADER_ALIASES[lower] ?? APPROVED_HEADER_ALIASES[normalizedHeader];
  if (approvedKey) {
    return {
      colIndex,
      colLetter,
      normalizedHeader,
      classification: 'APPROVED',
      approvedKey
    };
  }

  return {
    colIndex,
    colLetter,
    normalizedHeader,
    classification: 'UNKNOWN',
    restrictedReason: 'Unknown column not on explicit allowlist'
  };
}

/**
 * Prevents CSV / Spreadsheet Formula Injection (=, +, -, @, tab, CR)
 */
export function sanitizeSpreadsheetCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}
