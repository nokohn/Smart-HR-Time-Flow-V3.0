/**
 * LHSE Official Configuration & Pending Client Confirmation Registry (ຕ້ອງຢືນຢັນ)
 *
 * Centralizes every external/regulatory value that requires formal client confirmation
 * prior to live production go-live. Never invent or hardcode unconfirmed regulatory figures.
 */

export const HONGSA_LAT = 'TBD' as const;
export const HONGSA_LNG = 'TBD' as const;

export interface PendingConfirmationItem {
  id: string;
  key: string;
  labelLo: string;
  labelEn: string;
  currentValueLo: string;
  currentValueEn: string;
  verified: false;
  category: 'PAYROLL_TAX' | 'SOCIAL_SECURITY' | 'LOCATION' | 'TYPOGRAPHY' | 'REPORTING';
}

export const LHSE_PENDING_CONFIRMATIONS: ReadonlyArray<PendingConfirmationItem> = [
  {
    id: 'confirm-pit-brackets',
    key: 'LAO_PIT_BRACKETS',
    labelLo: 'ຕາຕະລາງອັດຕາພາສີລາຍໄດ້ສ່ວນບຸກຄົນແບບຂັ້ນໄດ & ລະບຽບການຍື່ນພາສີ',
    labelEn: 'Lao Personal Income Tax progressive brackets & filing rules',
    currentValueLo: 'ກຳນົດໂດຍຜູ້ໃຊ້ໃນນະໂຍບາຍເງິນເດືອນ (ຕ້ອງຢືນຢັນ)',
    currentValueEn: 'User-entered in Payroll Policy (to verify)',
    verified: false,
    category: 'PAYROLL_TAX'
  },
  {
    id: 'confirm-ss-rules',
    key: 'LAO_SOCIAL_SECURITY_RULES',
    labelLo: 'ອັດຕາປະກັນສັງຄົມ (ພະນັກງານ/ນາຍຈ້າງ), ເພດານເງິນເດືອນ & ຖານຄຳນວນ',
    labelEn: 'Social security rates (employee/employer), salary ceiling & base components',
    currentValueLo: 'ກຳນົດໂດຍຜູ້ໃຊ້ໃນນະໂຍບາຍເງິນເດືອນ (ຕ້ອງຢືນຢັນ)',
    currentValueEn: 'User-entered in Payroll Policy (to verify)',
    verified: false,
    category: 'SOCIAL_SECURITY'
  },
  {
    id: 'confirm-ot-policy',
    key: 'LHSE_OVERTIME_RULE',
    labelLo: 'ນະໂຍບາຍບໍ່ຈ່າຍຄ່າລ່ວງເວລາ (OT = 0 ₭)',
    labelEn: 'No-Overtime Policy confirmation (OT pay = 0 ₭)',
    currentValueLo: 'ລັອກ OT = 0 ₭ ໃນລະບົບ (ຕ້ອງຢືນຢັນເອກະສານທາງການ)',
    currentValueEn: 'Locked to 0 ₭ in engine (verify formal directive)',
    verified: false,
    category: 'PAYROLL_TAX'
  },
  {
    id: 'confirm-rounding-unit',
    key: 'PILOT_ROUNDING_UNIT_LAK',
    labelLo: 'ໜ່ວຍປັດເສດເງິນເດືອນໃນໄລຍະທົດລອງ (HALF_UP)',
    labelEn: 'Pilot payroll rounding unit (HALF_UP)',
    currentValueLo: '1 ₭ (ຈຳນວນເຕັມກີບ, ຕ້ອງຢືນຢັນ)',
    currentValueEn: '1 LAK whole kip (to verify)',
    verified: false,
    category: 'PAYROLL_TAX'
  },
  {
    id: 'confirm-hongsa-gps',
    key: 'HONGSA_OFFICE_COORDINATES',
    labelLo: 'ພິກັດ GPS ຫ້ອງການຫົງສາ (ທຸລະກິດຂີ້ເທົ່າລອຍ)',
    labelEn: 'Hongsa office GPS coordinates (Fly-ash Business)',
    currentValueLo: `ລໍຖ້າພິກັດ (HONGSA_LAT=${HONGSA_LAT}, HONGSA_LNG=${HONGSA_LNG})`,
    currentValueEn: `Pending coordinates (HONGSA_LAT=${HONGSA_LAT}, HONGSA_LNG=${HONGSA_LNG})`,
    verified: false,
    category: 'LOCATION'
  },
  {
    id: 'confirm-phetsarath-font',
    key: 'OFFICIAL_LAO_FONT_LICENCE',
    labelLo: 'ໃບອະນຸຍາດຟອນ Phetsarath OT ສຳລັບເອກະສານທາງການ A4',
    labelEn: 'Phetsarath OT font licence status for Official A4 Documents',
    currentValueLo: 'ໃຊ້ Noto Sans Lao ຊົ່ວຄາວ (ຕ້ອງຢືນຢັນໃບອະນຸຍາດ Phetsarath OT)',
    currentValueEn: 'Using Noto Sans Lao until Phetsarath OT licence confirmed (to verify)',
    verified: false,
    category: 'TYPOGRAPHY'
  },
  {
    id: 'confirm-gov-formats',
    key: 'GOV_BANK_REPORT_FORMATS',
    labelLo: 'ແບບຟອມລາຍງານພາສີ/ປະກັນສັງຄົມພາກລັດ & ໄຟລ໌ໂອນເງິນທະນາຄານ',
    labelEn: 'Government tax/SSO report formats & bank transfer file layout',
    currentValueLo: 'ຮູບແບບມາດຕະຖານ Excel/PDF (ຕ້ອງຢືນຢັນ)',
    currentValueEn: 'Standard Excel/PDF templates (to verify)',
    verified: false,
    category: 'REPORTING'
  }
];

export const LHSE_BRAND_PALETTE = {
  inkNavy: '#000055',
  leafGreen: '#4F8F34',
  errorRed: '#C90808',
  surfaceWhite: '#FFFFFF',
  canvasCoolGrey: '#F4F6F9',
  borderCoolGrey: '#DCE2EC'
} as const;
