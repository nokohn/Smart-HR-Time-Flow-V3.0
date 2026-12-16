import type {
  LanguageCode,
  LeaveAccrualFrequency,
  LeaveGenderScope,
  LeaveTenureBonusTier,
  LeaveTypeRecord
} from '../types/enterprise';

export interface NormalizedLeavePolicy {
  id: string;
  code: string;
  nameLo: string;
  nameEn: string;
  annualEntitlementDays: number;
  allowPartialDay: boolean;
  isPaid: boolean;
  accrualFrequency: LeaveAccrualFrequency;
  accrualRatePerPeriod: number;
  prorateOnHire: boolean;
  probationWaitingDays: number;
  maxCarryOverDays: number;
  carryOverExpiryMonth: number; // 0 = no expiry, 1..12
  maxConsecutiveDays: number;
  requiresDocumentAfterDays: number;
  genderScope: LeaveGenderScope;
  tenureBonusTiers: LeaveTenureBonusTier[];
  effectiveDate: string;
  notes: string;
  approvalStatus: 'APPROVED' | 'NEEDS_APPROVAL';
  approvedBy?: string;
  status: 'ACTIVE' | 'ARCHIVED';
  version: number;
}

export interface LeaveAccrualMonthProjection {
  month: number; // 1..12
  monthLabel: string;
  accruedThisMonth: number;
  carryOverAvailable: number;
  carryOverExpired: number;
  cumulativeAccrued: number;
  totalAvailable: number;
  eligibleForUse: boolean;
}

export interface LeaveAccrualSimulationResult {
  baseAnnualDays: number;
  tenureBonusDays: number;
  effectiveAnnualDays: number;
  appliedCarryOverDays: number;
  forfeitedCarryOverDays: number;
  yearEndAvailableDays: number;
  months: LeaveAccrualMonthProjection[];
}

export interface LeavePolicyPreset {
  code: string;
  nameLo: string;
  nameEn: string;
  annualEntitlementDays: number;
  allowPartialDay: boolean;
  isPaid: boolean;
  accrualFrequency: LeaveAccrualFrequency;
  prorateOnHire: boolean;
  probationWaitingDays: number;
  maxCarryOverDays: number;
  carryOverExpiryMonth: number;
  maxConsecutiveDays: number;
  requiresDocumentAfterDays: number;
  genderScope: LeaveGenderScope;
  tenureBonusTiers: LeaveTenureBonusTier[];
  notes: string;
}

const MONTH_LABELS_LO = ['ມ.ກ.', 'ກ.ພ.', 'ມີ.ນ.', 'ເມ.ສ.', 'ພ.ພ.', 'ມິ.ຖ.', 'ກ.ລ.', 'ສ.ຫ.', 'ກ.ຍ.', 'ຕ.ລ.', 'ພ.ຈ.', 'ທ.ວ.'];
const MONTH_LABELS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

export function clampNumber(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, val));
}

export function computeAccrualRatePerPeriod(
  annualDays: number,
  frequency: LeaveAccrualFrequency
): number {
  const safeAnnual = clampNumber(annualDays, 0, 365);
  switch (frequency) {
    case 'MONTHLY':
      return round2(safeAnnual / 12);
    case 'QUARTERLY':
      return round2(safeAnnual / 4);
    case 'ANNUAL_UPFRONT':
    case 'PER_EVENT':
    default:
      return round2(safeAnnual);
  }
}

export function normalizeLeavePolicy(record: LeaveTypeRecord): NormalizedLeavePolicy {
  const annual = clampNumber(Number(record.annualEntitlementDays) || 0, 0, 365);
  const freq: LeaveAccrualFrequency = record.accrualFrequency || 'ANNUAL_UPFRONT';
  const rate =
    typeof record.accrualRatePerPeriod === 'number' && Number.isFinite(record.accrualRatePerPeriod)
      ? clampNumber(record.accrualRatePerPeriod, 0, 365)
      : computeAccrualRatePerPeriod(annual, freq);

  const sanitizedTiers = Array.isArray(record.tenureBonusTiers)
    ? record.tenureBonusTiers
        .filter((t) => t && Number.isFinite(Number(t.minYears)) && Number.isFinite(Number(t.bonusDays)))
        .map((t) => ({
          minYears: Math.round(clampNumber(Number(t.minYears), 1, 50)),
          bonusDays: round2(clampNumber(Number(t.bonusDays), 0, 60))
        }))
        .sort((a, b) => a.minYears - b.minYears)
        .slice(0, 10)
    : [];

  return {
    id: record.id,
    code: (record.code || '').trim().toUpperCase(),
    nameLo: (record.nameLo || record.code || '').trim(),
    nameEn: (record.nameEn || record.nameLo || record.code || '').trim(),
    annualEntitlementDays: annual,
    allowPartialDay: Boolean(record.allowPartialDay),
    isPaid: record.isPaid !== false,
    accrualFrequency: freq,
    accrualRatePerPeriod: rate,
    prorateOnHire: record.prorateOnHire ?? (freq === 'MONTHLY' || freq === 'QUARTERLY'),
    probationWaitingDays: Math.round(clampNumber(Number(record.probationWaitingDays ?? 0), 0, 730)),
    maxCarryOverDays: round2(clampNumber(Number(record.maxCarryOverDays ?? 0), 0, 180)),
    carryOverExpiryMonth: Math.round(clampNumber(Number(record.carryOverExpiryMonth ?? 0), 0, 12)),
    maxConsecutiveDays: round2(clampNumber(Number(record.maxConsecutiveDays ?? annual), 0, 365)),
    requiresDocumentAfterDays: round2(clampNumber(Number(record.requiresDocumentAfterDays ?? 0), 0, 60)),
    genderScope: record.genderScope || 'ALL',
    tenureBonusTiers: sanitizedTiers,
    effectiveDate: record.effectiveDate || (record.createdAt || '').slice(0, 10) || new Date().toISOString().slice(0, 10),
    notes: (record.notes || '').slice(0, 500),
    approvalStatus: record.approvalStatus || 'NEEDS_APPROVAL',
    approvedBy: record.approvedBy,
    status: record.status || 'ACTIVE',
    version: record.version || 1
  };
}

export function resolveTenureBonusDays(
  tiers: LeaveTenureBonusTier[],
  tenureYears: number
): number {
  if (!Array.isArray(tiers) || tiers.length === 0) return 0;
  const safeTenure = Math.max(0, tenureYears);
  let bonus = 0;
  for (const tier of tiers) {
    if (safeTenure >= tier.minYears && tier.bonusDays > bonus) {
      bonus = tier.bonusDays;
    }
  }
  return round2(bonus);
}

/**
 * Simulates a 12-month leave accrual, carry-over cap/expiry, and probation eligibility schedule
 * for a given policy and employee scenario.
 */
export function simulateLeaveAccrual(params: {
  policy: NormalizedLeavePolicy;
  tenureYears: number;
  hireMonthInYear?: number; // 0 = hired in prior year (full year), 1..12 = hired during current year
  priorYearUnusedDays: number;
  lang?: LanguageCode;
}): LeaveAccrualSimulationResult {
  const {
    policy,
    tenureYears,
    hireMonthInYear = 0,
    priorYearUnusedDays,
    lang = 'lo'
  } = params;

  const baseAnnualDays = policy.annualEntitlementDays;
  const tenureBonusDays = resolveTenureBonusDays(policy.tenureBonusTiers, tenureYears);
  const fullYearEntitlement = round2(baseAnnualDays + tenureBonusDays);

  const isMidYearHire = hireMonthInYear >= 1 && hireMonthInYear <= 12;
  const startMonth = isMidYearHire ? hireMonthInYear : 1;
  const activeMonthsCount = 13 - startMonth;

  const effectiveAnnualDays =
    isMidYearHire && policy.prorateOnHire
      ? round2((fullYearEntitlement * activeMonthsCount) / 12)
      : fullYearEntitlement;

  const safeUnused = Math.max(0, priorYearUnusedDays);
  const appliedCarryOverDays = isMidYearHire
    ? 0
    : round2(Math.min(safeUnused, policy.maxCarryOverDays));
  const forfeitedCarryOverDays = isMidYearHire
    ? 0
    : round2(Math.max(0, safeUnused - appliedCarryOverDays));

  // Probation waiting period converted to approximate months (30 days = 1 month)
  const probationMonths = Math.ceil(policy.probationWaitingDays / 30);
  const eligibleFromMonth = isMidYearHire
    ? Math.min(13, startMonth + probationMonths)
    : tenureYears * 12 >= probationMonths
    ? 1
    : Math.min(13, 1 + probationMonths);

  const labels = lang === 'en' ? MONTH_LABELS_EN : MONTH_LABELS_LO;
  const months: LeaveAccrualMonthProjection[] = [];

  let cumulativeAccrued = 0;

  for (let m = 1; m <= 12; m += 1) {
    let accruedThisMonth = 0;
    if (m >= startMonth) {
      if (policy.accrualFrequency === 'ANNUAL_UPFRONT' || policy.accrualFrequency === 'PER_EVENT') {
        accruedThisMonth = m === startMonth ? effectiveAnnualDays : 0;
      } else if (policy.accrualFrequency === 'MONTHLY') {
        accruedThisMonth = round2(fullYearEntitlement / 12);
        // Align final month to eliminate 0.01 rounding drift
        if (m === 12) {
          accruedThisMonth = round2(Math.max(0, effectiveAnnualDays - cumulativeAccrued));
        }
      } else if (policy.accrualFrequency === 'QUARTERLY') {
        const isQuarterGrant = m === 1 || m === 4 || m === 7 || m === 10 || (m === startMonth && ![1, 4, 7, 10].includes(startMonth));
        if (isQuarterGrant) {
          const remainingQuarters = [1, 4, 7, 10].filter((qm) => qm >= startMonth).length || 1;
          const quarterAmt = isMidYearHire && policy.prorateOnHire
            ? round2(effectiveAnnualDays / remainingQuarters)
            : round2(fullYearEntitlement / 4);
          if (m === startMonth && ![1, 4, 7, 10].includes(startMonth)) {
            accruedThisMonth = round2(fullYearEntitlement / 12);
          } else {
            accruedThisMonth = quarterAmt;
          }
        }
      }
    }

    cumulativeAccrued = round2(Math.min(effectiveAnnualDays, cumulativeAccrued + accruedThisMonth));

    const carryExpired =
      policy.carryOverExpiryMonth > 0 && m > policy.carryOverExpiryMonth
        ? appliedCarryOverDays
        : 0;
    const carryAvailable = round2(Math.max(0, appliedCarryOverDays - carryExpired));
    const eligibleForUse = m >= eligibleFromMonth;

    months.push({
      month: m,
      monthLabel: labels[m - 1],
      accruedThisMonth: round2(accruedThisMonth),
      carryOverAvailable: carryAvailable,
      carryOverExpired: carryExpired,
      cumulativeAccrued,
      totalAvailable: round2(cumulativeAccrued + carryAvailable),
      eligibleForUse
    });
  }

  const lastMonth = months[months.length - 1];
  return {
    baseAnnualDays,
    tenureBonusDays,
    effectiveAnnualDays,
    appliedCarryOverDays,
    forfeitedCarryOverDays,
    yearEndAvailableDays: lastMonth ? lastMonth.totalAvailable : 0,
    months
  };
}

export function translateAccrualFrequency(freq: LeaveAccrualFrequency, lang: LanguageCode): string {
  const isLo = lang === 'lo';
  switch (freq) {
    case 'MONTHLY':
      return isLo ? 'ສະສົມລາຍເດືອນ' : 'Monthly Accrual';
    case 'QUARTERLY':
      return isLo ? 'ສະສົມລາຍໄຕມາດ' : 'Quarterly Accrual';
    case 'PER_EVENT':
      return isLo ? 'ຕາມເຫດການ' : 'Per Event';
    case 'ANNUAL_UPFRONT':
    default:
      return isLo ? 'ໃຫ້ສິດຕົ້ນປີທັງໝົດ' : 'Annual Upfront';
  }
}

export function translateGenderScope(scope: LeaveGenderScope, lang: LanguageCode): string {
  const isLo = lang === 'lo';
  switch (scope) {
    case 'FEMALE':
      return isLo ? 'ສະເພາະຍິງ' : 'Female Only';
    case 'MALE':
      return isLo ? 'ສະເພາະຊາຍ' : 'Male Only';
    case 'ALL':
    default:
      return isLo ? 'ທຸກເພດ' : 'All Staff';
  }
}

export function formatExpiryMonth(month: number, lang: LanguageCode): string {
  const isLo = lang === 'lo';
  if (!month || month <= 0) {
    return isLo ? 'ບໍ່ໝົດອາຍຸ' : 'No Expiry';
  }
  const idx = Math.max(0, Math.min(11, Math.round(month) - 1));
  return isLo
    ? `ສິ້ນເດືອນ ${MONTH_LABELS_LO[idx]}`
    : `End of ${MONTH_LABELS_EN[idx]}`;
}

/**
 * Standard Lao Labor Law / LHSE reference templates for explicit one-click HR setup.
 * Never auto-seeded on mount — only applied when HR clicks "Load Standard Policies".
 */
export const LHSE_LEAVE_POLICY_PRESETS: LeavePolicyPreset[] = [
  {
    code: 'ANNUAL',
    nameLo: 'ລາພັກປະຈຳປີ',
    nameEn: 'Annual Leave',
    annualEntitlementDays: 15,
    allowPartialDay: true,
    isPaid: true,
    accrualFrequency: 'MONTHLY',
    prorateOnHire: true,
    probationWaitingDays: 90,
    maxCarryOverDays: 5,
    carryOverExpiryMonth: 3,
    maxConsecutiveDays: 15,
    requiresDocumentAfterDays: 0,
    genderScope: 'ALL',
    tenureBonusTiers: [
      { minYears: 3, bonusDays: 1 },
      { minYears: 5, bonusDays: 3 },
      { minYears: 10, bonusDays: 5 }
    ],
    notes: 'ຕາມກົດໝາຍແຮງງານ ສປປ ລາວ (15 ມື້/ປີ, ສະສົມລາຍເດືອນ 1.25 ມື້/ເດືອນ)'
  },
  {
    code: 'SICK',
    nameLo: 'ລາປ່ວຍ',
    nameEn: 'Sick Leave',
    annualEntitlementDays: 30,
    allowPartialDay: true,
    isPaid: true,
    accrualFrequency: 'ANNUAL_UPFRONT',
    prorateOnHire: false,
    probationWaitingDays: 0,
    maxCarryOverDays: 0,
    carryOverExpiryMonth: 0,
    maxConsecutiveDays: 30,
    requiresDocumentAfterDays: 2,
    genderScope: 'ALL',
    tenureBonusTiers: [],
    notes: 'ຕ້ອງແນບໃບຢັ້ງຢືນແພດເມື່ອລາປ່ວຍເກີນ 2 ມື້ຕິດຕໍ່ກັນ'
  },
  {
    code: 'MATERNITY',
    nameLo: 'ລາເກີດລູກ',
    nameEn: 'Maternity Leave',
    annualEntitlementDays: 105,
    allowPartialDay: false,
    isPaid: true,
    accrualFrequency: 'PER_EVENT',
    prorateOnHire: false,
    probationWaitingDays: 0,
    maxCarryOverDays: 0,
    carryOverExpiryMonth: 0,
    maxConsecutiveDays: 105,
    requiresDocumentAfterDays: 1,
    genderScope: 'FEMALE',
    tenureBonusTiers: [],
    notes: 'ສິດລາເກີດລູກ 105 ມື້ ຕາມກົດໝາຍແຮງງານ (ແນບໃບຢັ້ງຢືນໂຮງໝໍ)'
  },
  {
    code: 'PERSONAL',
    nameLo: 'ລາກິດສ່ວນຕົວ / ຄອບຄົວ',
    nameEn: 'Personal & Family Leave',
    annualEntitlementDays: 3,
    allowPartialDay: true,
    isPaid: true,
    accrualFrequency: 'ANNUAL_UPFRONT',
    prorateOnHire: false,
    probationWaitingDays: 0,
    maxCarryOverDays: 0,
    carryOverExpiryMonth: 0,
    maxConsecutiveDays: 3,
    requiresDocumentAfterDays: 0,
    genderScope: 'ALL',
    tenureBonusTiers: [],
    notes: 'ສຳລັບກິດທຸລະສຳຄັນຂອງຄອບຄົວ (ແຕ່ງງານ, ງານສົບ, ກິດຈຳເປັນ)'
  },
  {
    code: 'UNPAID',
    nameLo: 'ລາພັກບໍ່ຮັບເງິນເດືອນ',
    nameEn: 'Unpaid Leave',
    annualEntitlementDays: 30,
    allowPartialDay: false,
    isPaid: false,
    accrualFrequency: 'PER_EVENT',
    prorateOnHire: false,
    probationWaitingDays: 90,
    maxCarryOverDays: 0,
    carryOverExpiryMonth: 0,
    maxConsecutiveDays: 30,
    requiresDocumentAfterDays: 0,
    genderScope: 'ALL',
    tenureBonusTiers: [],
    notes: 'ຕ້ອງໄດ້ຮັບການອະນຸມັດຈາກຫົວໜ້າພະແນກ ແລະ ຝ່າຍບຸກຄະລາກອນ'
  }
];

/**
 * Builds a sanitized, blueprint-compliant Firestore payload for leave_types create/update.
 */
export function buildSanitizedLeaveTypePayload(input: {
  id: string;
  departmentId: string;
  code: string;
  nameLo: string;
  nameEn: string;
  annualEntitlementDays: number;
  allowPartialDay: boolean;
  isPaid: boolean;
  accrualFrequency: LeaveAccrualFrequency;
  accrualRatePerPeriod?: number;
  prorateOnHire: boolean;
  probationWaitingDays: number;
  maxCarryOverDays: number;
  carryOverExpiryMonth: number;
  maxConsecutiveDays: number;
  requiresDocumentAfterDays: number;
  genderScope: LeaveGenderScope;
  tenureBonusTiers: LeaveTenureBonusTier[];
  effectiveDate?: string;
  notes?: string;
  approvalStatus: 'APPROVED' | 'NEEDS_APPROVAL';
  approvedBy?: string;
  status: 'ACTIVE' | 'ARCHIVED';
  createdAt: string;
  updatedAt?: string;
  createdBy: string;
  version: number;
}): LeaveTypeRecord {
  const annual = round2(clampNumber(input.annualEntitlementDays, 0, 365));
  const freq = input.accrualFrequency;
  const computedRate =
    typeof input.accrualRatePerPeriod === 'number' && Number.isFinite(input.accrualRatePerPeriod)
      ? round2(clampNumber(input.accrualRatePerPeriod, 0, 365))
      : computeAccrualRatePerPeriod(annual, freq);

  const cleanTiers = (input.tenureBonusTiers || [])
    .filter((t) => Number.isFinite(t.minYears) && Number.isFinite(t.bonusDays) && t.minYears >= 1 && t.bonusDays >= 0)
    .map((t) => ({
      minYears: Math.round(clampNumber(t.minYears, 1, 50)),
      bonusDays: round2(clampNumber(t.bonusDays, 0, 60))
    }))
    .sort((a, b) => a.minYears - b.minYears)
    .slice(0, 10);

  const cleanCode = input.code.trim().toUpperCase().slice(0, 32) || 'LEAVE';
  const cleanNameLo = input.nameLo.trim().slice(0, 200) || cleanCode;
  const cleanNameEn = (input.nameEn || input.nameLo).trim().slice(0, 200) || cleanCode;

  const payload: LeaveTypeRecord = {
    id: input.id.replace(/[^a-zA-Z0-9_\-]/g, '-').slice(0, 64),
    organizationId: 'LHSE',
    departmentId: (input.departmentId || 'ADM-FIN').slice(0, 64),
    code: cleanCode,
    nameLo: cleanNameLo,
    nameEn: cleanNameEn,
    annualEntitlementDays: annual,
    allowPartialDay: Boolean(input.allowPartialDay),
    isPaid: Boolean(input.isPaid),
    accrualFrequency: freq,
    accrualRatePerPeriod: computedRate,
    prorateOnHire: Boolean(input.prorateOnHire),
    probationWaitingDays: Math.round(clampNumber(input.probationWaitingDays, 0, 730)),
    maxCarryOverDays: round2(clampNumber(input.maxCarryOverDays, 0, 180)),
    carryOverExpiryMonth: Math.round(clampNumber(input.carryOverExpiryMonth, 0, 12)),
    maxConsecutiveDays: round2(clampNumber(input.maxConsecutiveDays, 0, 365)),
    requiresDocumentAfterDays: round2(clampNumber(input.requiresDocumentAfterDays, 0, 60)),
    genderScope: input.genderScope || 'ALL',
    tenureBonusTiers: cleanTiers,
    effectiveDate: (input.effectiveDate || input.createdAt.slice(0, 10)).slice(0, 32),
    notes: (input.notes || '').trim().slice(0, 500),
    approvalStatus: input.approvalStatus,
    status: input.status,
    createdAt: input.createdAt,
    createdBy: input.createdBy.slice(0, 128),
    version: Math.max(1, Math.round(input.version))
  };

  if (input.approvedBy) {
    payload.approvedBy = input.approvedBy.slice(0, 128);
  }
  if (input.updatedAt) {
    payload.updatedAt = input.updatedAt.slice(0, 64);
  }

  return payload;
}
