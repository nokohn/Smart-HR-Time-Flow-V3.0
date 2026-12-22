/**
 * Strict Whole-Kip (LAK) Money Input, Formatting, PII Masking & Buddhist Era Date Utilities
 *
 * Enforces LHSE Master Build Rules:
 * - A blank money input returns `null` (error), NEVER `0`
 * - Whole kip (integer LAK) only; commas allowed in display/input
 * - Positive-required fields (base salary, benefit claims, purchase totals, contract values, asset costs) enforce `> 0`
 * - Negative values show an explicit minus sign `-`, never colour alone
 * - National IDs in lists are masked so only the last 4 characters are visible
 * - Dates display as DD/MM/YYYY with Buddhist Era toggle (2026 CE = 2569 BE) in Asia/Vientiane
 */

export interface MoneyParseOptions {
  /** Require strictly greater than 0 (e.g., contract salary, benefit claim, contract value). */
  requirePositive?: boolean;
  /** Allow zero (e.g., optional allowances, bonuses, deductions when explicitly typed as "0"). */
  allowZero?: boolean;
  /** Allow negative adjustments (e.g., reversal entries). Defaults to false. */
  allowNegative?: boolean;
  /** Upper bound safety cap in LAK (defaults to 100 trillion LAK). */
  maxLak?: number;
}

export interface MoneyParseResult {
  ok: boolean;
  value: number | null;
  errorCode: 'BLANK' | 'NOT_WHOLE_KIP' | 'INVALID_FORMAT' | 'MUST_BE_POSITIVE' | 'NEGATIVE_NOT_ALLOWED' | 'OUT_OF_RANGE' | null;
}

const DEFAULT_MAX_LAK = 100_000_000_000_000;

export function parseWholeKipLak(
  raw: string | number | null | undefined,
  options: MoneyParseOptions = {}
): MoneyParseResult {
  const {
    requirePositive = false,
    allowZero = !requirePositive,
    allowNegative = false,
    maxLak = DEFAULT_MAX_LAK
  } = options;

  if (raw === null || raw === undefined) {
    return { ok: false, value: null, errorCode: 'BLANK' };
  }

  const trimmed = String(raw).trim();
  if (trimmed === '') {
    return { ok: false, value: null, errorCode: 'BLANK' };
  }

  // Strip currency symbol (₭ / LAK), spaces, and thousands-separator commas
  const cleaned = trimmed.replace(/[₭,\s]/g, '').replace(/lak$/i, '');
  if (cleaned === '' || cleaned === '-' || cleaned === '+') {
    return { ok: false, value: null, errorCode: 'INVALID_FORMAT' };
  }

  if (cleaned.includes('.')) {
    return { ok: false, value: null, errorCode: 'NOT_WHOLE_KIP' };
  }

  if (!/^[+-]?\d+$/.test(cleaned)) {
    return { ok: false, value: null, errorCode: 'INVALID_FORMAT' };
  }

  const parsed = Number(cleaned);
  if (!Number.isSafeInteger(parsed)) {
    return { ok: false, value: null, errorCode: 'OUT_OF_RANGE' };
  }

  if (parsed < 0 && !allowNegative) {
    return { ok: false, value: null, errorCode: 'NEGATIVE_NOT_ALLOWED' };
  }

  if (parsed === 0 && (requirePositive || !allowZero)) {
    return { ok: false, value: null, errorCode: 'MUST_BE_POSITIVE' };
  }

  if (requirePositive && parsed <= 0) {
    return { ok: false, value: null, errorCode: 'MUST_BE_POSITIVE' };
  }

  if (Math.abs(parsed) > maxLak) {
    return { ok: false, value: null, errorCode: 'OUT_OF_RANGE' };
  }

  return { ok: true, value: parsed, errorCode: null };
}

export function getMoneyParseErrorMessage(
  errorCode: MoneyParseResult['errorCode'],
  fieldLabel: string,
  lang: 'lo' | 'en'
): string {
  const isLo = lang === 'lo';
  switch (errorCode) {
    case 'BLANK':
      return isLo
        ? `ກະລຸນາປ້ອນ ${fieldLabel} (ຫ້າມປ່ອຍວ່າງ — ບໍ່ປ່ຽນເປັນ 0 ອັດຕະໂນມັດ)`
        : `${fieldLabel} is required and cannot be blank`;
    case 'NOT_WHOLE_KIP':
      return isLo
        ? `${fieldLabel} ຕ້ອງເປັນຈຳນວນເຕັມກີບ (LAK) ໂດຍບໍ່ມີທົດສະນິຍົມ`
        : `${fieldLabel} must be a whole kip (LAK) integer without decimals`;
    case 'MUST_BE_POSITIVE':
      return isLo
        ? `${fieldLabel} ຕ້ອງຫຼາຍກວ່າ 0 ₭`
        : `${fieldLabel} must be greater than 0 ₭`;
    case 'NEGATIVE_NOT_ALLOWED':
      return isLo
        ? `${fieldLabel} ຕ້ອງບໍ່ເປັນຄ່າຕິດລົບ`
        : `${fieldLabel} cannot be negative`;
    case 'OUT_OF_RANGE':
      return isLo
        ? `${fieldLabel} ເກີນຂອບເຂດຈຳນວນທີ່ອະນຸຍາດ`
        : `${fieldLabel} exceeds allowed LAK range`;
    default:
      return isLo
        ? `${fieldLabel} ບໍ່ຖືກຮູບແບບຕົວເລກ LAK`
        : `${fieldLabel} is not a valid LAK amount`;
  }
}

/**
 * Formats whole kip with thousands separators and explicit minus sign for negative numbers.
 * Example: 1500000 -> "1,500,000 ₭", -250000 -> "-250,000 ₭"
 */
export function formatLakDisplay(amountLak: number | null | undefined, includeSymbol = true): string {
  if (amountLak === null || amountLak === undefined || !Number.isFinite(amountLak)) {
    return includeSymbol ? '— ₭' : '—';
  }
  const rounded = Math.round(amountLak);
  const sign = rounded < 0 ? '-' : '';
  const formatted = Math.abs(rounded).toLocaleString('en-US', {
    maximumFractionDigits: 0,
    minimumFractionDigits: 0
  });
  return includeSymbol ? `${sign}${formatted} ₭` : `${sign}${formatted}`;
}

/**
 * Masks national ID / passport numbers in list views so only the last 4 characters are visible.
 * Example: "0000-DEMO-0001" -> "**********0001"
 */
export function maskNationalIdLast4(rawId: string | null | undefined): string {
  const clean = (rawId || '').trim();
  if (!clean) return '—';
  if (clean.length <= 4) return clean;
  const visible = clean.slice(-4);
  const maskedLen = Math.min(10, Math.max(4, clean.length - 4));
  return `${'•'.repeat(maskedLen)}${visible}`;
}

/**
 * Formats an ISO date/timestamp as DD/MM/YYYY in Asia/Vientiane (+07:00),
 * with optional Buddhist Era (BE = CE + 543, e.g. 2026 CE = 2569 BE).
 */
export function formatVientianeDateDDMMYYYY(
  isoOrYmd: string | null | undefined,
  options: { buddhistEra?: boolean; lang?: 'lo' | 'en' } = {}
): string {
  if (!isoOrYmd) return '—';
  const trimmed = isoOrYmd.trim();
  let year: number;
  let month: number;
  let day: number;

  const ymdMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (ymdMatch) {
    year = Number(ymdMatch[1]);
    month = Number(ymdMatch[2]);
    day = Number(ymdMatch[3]);
  } else {
    const ms = Date.parse(trimmed);
    if (!Number.isFinite(ms)) return trimmed;
    const shifted = new Date(ms + 7 * 3600 * 1000);
    year = shifted.getUTCFullYear();
    month = shifted.getUTCMonth() + 1;
    day = shifted.getUTCDate();
  }

  const displayYear = options.buddhistEra ? year + 543 : year;
  const dd = String(day).padStart(2, '0');
  const mm = String(month).padStart(2, '0');
  const suffix = options.buddhistEra
    ? options.lang === 'en'
      ? ' BE'
      : ' ພ.ສ.'
    : '';
  return `${dd}/${mm}/${displayYear}${suffix}`;
}
