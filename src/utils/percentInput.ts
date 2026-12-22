/**
 * Strict Percentage Rate Parser (0 to 100, up to 6 decimal places)
 *
 * Enforces LHSE Review Rules:
 * - Blank or invalid input returns `null` (error), NEVER silent `0%`
 * - Never injects guessed or hardcoded Lao tax / social security defaults
 */

export interface PercentParseResult {
  ok: boolean;
  value: number | null;
  errorCode: 'BLANK' | 'INVALID_FORMAT' | 'TOO_MANY_DECIMALS' | 'OUT_OF_RANGE' | null;
}

export function parsePercentRate(raw: string | number | null | undefined): PercentParseResult {
  if (raw === null || raw === undefined) {
    return { ok: false, value: null, errorCode: 'BLANK' };
  }

  const trimmed = String(raw).trim().replace(/%$/, '').trim();
  if (trimmed === '') {
    return { ok: false, value: null, errorCode: 'BLANK' };
  }

  if (!/^\d+(\.\d+)?$/.test(trimmed)) {
    return { ok: false, value: null, errorCode: 'INVALID_FORMAT' };
  }

  const [, frac = ''] = trimmed.split('.');
  if (frac.length > 6) {
    return { ok: false, value: null, errorCode: 'TOO_MANY_DECIMALS' };
  }

  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100) {
    return { ok: false, value: null, errorCode: 'OUT_OF_RANGE' };
  }

  return { ok: true, value: parsed, errorCode: null };
}

export function getPercentParseErrorMessage(
  errorCode: PercentParseResult['errorCode'],
  fieldLabel: string,
  lang: 'lo' | 'en'
): string {
  const isLo = lang === 'lo';
  switch (errorCode) {
    case 'BLANK':
      return isLo
        ? `ກະລຸນາປ້ອນ ${fieldLabel} (ຫ້າມປ່ອຍວ່າງ — ບໍ່ໃຊ້ຄ່າເລີ່ມຕົ້ນອັດຕະໂນມັດ)`
        : `${fieldLabel} is required and cannot be blank (no default rates)`;
    case 'TOO_MANY_DECIMALS':
      return isLo
        ? `${fieldLabel} ອະນຸຍາດທົດສະນິຍົມສູງສຸດ 6 ຕຳແໜ່ງ`
        : `${fieldLabel} supports up to 6 decimal places`;
    case 'OUT_OF_RANGE':
      return isLo
        ? `${fieldLabel} ຕ້ອງຢູ່ລະຫວ່າງ 0 ຫາ 100%`
        : `${fieldLabel} must be between 0 and 100%`;
    default:
      return isLo
        ? `${fieldLabel} ບໍ່ຖືກຮູບແບບເປີເຊັນ (0 - 100)`
        : `${fieldLabel} must be a valid percentage between 0 and 100`;
  }
}
