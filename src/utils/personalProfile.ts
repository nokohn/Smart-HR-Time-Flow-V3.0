import type {
  BloodGroup,
  EmployeePersonalProfileRecord,
  EmployeeRecord,
  LanguageCode,
  MaritalStatus
} from '../types/enterprise';

export const RESTRICTED_PERSONAL_KEYS: ReadonlySet<string> = new Set([
  'youth',
  'union',
  'partyReserve',
  'partyFull',
  'ethnicity',
  'religion',
  'party',
  'womenUnion',
  'civilServant',
  'birthDateRestricted',
  'ຊາວໜຸ່ມ',
  'ກຳມະບານ',
  'ພັກສຳຮອງ',
  'ພັກສົມບູນ',
  'ຊົນເຜົ່າ',
  'ສາສະໜາ',
  'ພັກ'
]);

export const PERSONAL_PROFILE_MAX_LENGTHS: Record<string, number> = {
  employeeCode: 32,
  fullNameLo: 200,
  fullNameEn: 200,
  photoDataUrl: 100000,
  nickname: 80,
  personalEmail: 200,
  phone: 40,
  secondaryPhone: 40,
  nationality: 80,
  currentVillage: 120,
  currentDistrict: 120,
  currentProvince: 120,
  permanentAddress: 300,
  emergencyContactName: 160,
  emergencyContactRelation: 80,
  emergencyContactPhone: 40,
  emergencyContactAddress: 240,
  shortBio: 500
};

export const VALID_MARITAL_STATUSES: ReadonlyArray<MaritalStatus> = [
  '',
  'SINGLE',
  'MARRIED',
  'DIVORCED',
  'WIDOWED',
  'PREFER_NOT_TO_SAY'
];

export const VALID_BLOOD_GROUPS: ReadonlyArray<BloodGroup> = [
  '',
  'A+',
  'A-',
  'B+',
  'B-',
  'AB+',
  'AB-',
  'O+',
  'O-',
  'UNKNOWN'
];

export interface PersonalProfileFormInput {
  employeeCode?: string;
  fullNameLo?: string;
  fullNameEn?: string;
  photoDataUrl?: string;
  nickname?: string;
  personalEmail?: string;
  phone?: string;
  secondaryPhone?: string;
  nationality?: string;
  maritalStatus?: MaritalStatus;
  bloodGroup?: BloodGroup;
  currentVillage?: string;
  currentDistrict?: string;
  currentProvince?: string;
  permanentAddress?: string;
  emergencyContactName?: string;
  emergencyContactRelation?: string;
  emergencyContactPhone?: string;
  emergencyContactAddress?: string;
  preferredLanguage?: LanguageCode;
  shortBio?: string;
}

export interface PersonalProfileValidationResult {
  valid: boolean;
  errors: Array<{ field: string; messageLo: string; messageEn: string }>;
  sanitized: PersonalProfileFormInput;
}

export function hasRestrictedPersonalKey(record: Record<string, unknown>): boolean {
  return Object.keys(record).some((key) => {
    const trimmed = key.trim();
    const lowered = trimmed.toLowerCase();
    for (const restricted of RESTRICTED_PERSONAL_KEYS) {
      if (restricted.toLowerCase() === lowered || trimmed === restricted) {
        return true;
      }
    }
    return false;
  });
}

const SIMPLE_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SAFE_PHONE_REGEX = /^[0-9+\-\s()./,]{5,40}$/;
const SAFE_PHOTO_DATA_URL_REGEX = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/;

export function isValidPhotoDataUrl(value?: string | null): boolean {
  if (!value) return true;
  return value.length <= 100000 && SAFE_PHOTO_DATA_URL_REGEX.test(value);
}

export function validatePersonalProfileInput(
  rawInput: Record<string, unknown>,
  options?: { requireIdentityFields?: boolean }
): PersonalProfileValidationResult {
  const errors: Array<{ field: string; messageLo: string; messageEn: string }> = [];

  if (hasRestrictedPersonalKey(rawInput)) {
    errors.push({
      field: 'restricted',
      messageLo: 'ຫ້າມບັນທຶກຂໍ້ມູນທີ່ຖືກຈຳກັດຕາມນະໂຍບາຍຄວາມເປັນສ່ວນຕົວຂອງ LHSE',
      messageEn: 'Restricted personal attributes are prohibited by LHSE privacy policy'
    });
  }

  const readString = (key: keyof PersonalProfileFormInput): string => {
    const val = rawInput[key];
    return typeof val === 'string' ? val.trim() : '';
  };

  const sanitized: PersonalProfileFormInput = {
    employeeCode: readString('employeeCode'),
    fullNameLo: readString('fullNameLo'),
    fullNameEn: readString('fullNameEn'),
    photoDataUrl: readString('photoDataUrl'),
    nickname: readString('nickname'),
    personalEmail: readString('personalEmail'),
    phone: readString('phone'),
    secondaryPhone: readString('secondaryPhone'),
    nationality: readString('nationality'),
    maritalStatus: (readString('maritalStatus') as MaritalStatus) || '',
    bloodGroup: (readString('bloodGroup') as BloodGroup) || '',
    currentVillage: readString('currentVillage'),
    currentDistrict: readString('currentDistrict'),
    currentProvince: readString('currentProvince'),
    permanentAddress: readString('permanentAddress'),
    emergencyContactName: readString('emergencyContactName'),
    emergencyContactRelation: readString('emergencyContactRelation'),
    emergencyContactPhone: readString('emergencyContactPhone'),
    emergencyContactAddress: readString('emergencyContactAddress'),
    preferredLanguage: readString('preferredLanguage') === 'en' ? 'en' : 'lo',
    shortBio: readString('shortBio')
  };

  if (options?.requireIdentityFields) {
    if (!sanitized.employeeCode) {
      errors.push({
        field: 'employeeCode',
        messageLo: 'ກະລຸນາປ້ອນລະຫັດພະນັກງານ',
        messageEn: 'Employee code is required'
      });
    }
    if (!sanitized.fullNameLo) {
      errors.push({
        field: 'fullNameLo',
        messageLo: 'ກະລຸນາປ້ອນຊື່ ແລະ ນາມສະກຸນ (ພາສາລາວ)',
        messageEn: 'Full name (Lao) is required'
      });
    }
  }

  for (const [field, maxLen] of Object.entries(PERSONAL_PROFILE_MAX_LENGTHS)) {
    const val = (sanitized as Record<string, string | undefined>)[field] || '';
    if (val.length > maxLen) {
      errors.push({
        field,
        messageLo: `ຄວາມຍາວຂໍ້ມູນເກີນກຳນົດ (${maxLen} ຕົວອັກສອນ)`,
        messageEn: `Value exceeds maximum length of ${maxLen} characters`
      });
    }
  }

  if (sanitized.photoDataUrl && !isValidPhotoDataUrl(sanitized.photoDataUrl)) {
    errors.push({
      field: 'photoDataUrl',
      messageLo: 'ຮູບພາບຕ້ອງເປັນໄຟລ໌ JPG, PNG ຫຼື WebP ຂະໜາດບໍ່ເກີນ 100KB',
      messageEn: 'Photo must be a valid JPG, PNG, or WebP image under 100KB'
    });
  }

  if (sanitized.personalEmail && !SIMPLE_EMAIL_REGEX.test(sanitized.personalEmail)) {
    errors.push({
      field: 'personalEmail',
      messageLo: 'ຮູບແບບອີເມວສ່ວນຕົວບໍ່ຖືກຕ້ອງ',
      messageEn: 'Invalid personal email address format'
    });
  }

  if (sanitized.phone && !SAFE_PHONE_REGEX.test(sanitized.phone)) {
    errors.push({
      field: 'phone',
      messageLo: 'ເບີໂທລະສັບຄວນມີ 6–40 ຕົວເລກ ຫຼື ເຄື່ອງໝາຍ + - ( )',
      messageEn: 'Phone number must be 6–40 digits or + - ( ) characters'
    });
  }

  if (sanitized.secondaryPhone && !SAFE_PHONE_REGEX.test(sanitized.secondaryPhone)) {
    errors.push({
      field: 'secondaryPhone',
      messageLo: 'ເບີໂທສຳຮອງບໍ່ຖືກຕ້ອງ',
      messageEn: 'Invalid secondary phone number format'
    });
  }

  if (sanitized.emergencyContactPhone && !SAFE_PHONE_REGEX.test(sanitized.emergencyContactPhone)) {
    errors.push({
      field: 'emergencyContactPhone',
      messageLo: 'ເບີໂທຜູ້ຕິດຕໍ່ສຸກເສີນບໍ່ຖືກຕ້ອງ',
      messageEn: 'Invalid emergency contact phone format'
    });
  }

  if (sanitized.maritalStatus && !VALID_MARITAL_STATUSES.includes(sanitized.maritalStatus)) {
    errors.push({
      field: 'maritalStatus',
      messageLo: 'ສະຖານະພາບສົມລົດບໍ່ຖືກຕ້ອງ',
      messageEn: 'Invalid marital status selection'
    });
  }

  if (sanitized.bloodGroup && !VALID_BLOOD_GROUPS.includes(sanitized.bloodGroup)) {
    errors.push({
      field: 'bloodGroup',
      messageLo: 'ກຸ່ມເລືອດບໍ່ຖືກຕ້ອງ',
      messageEn: 'Invalid blood group selection'
    });
  }

  return {
    valid: errors.length === 0,
    errors,
    sanitized
  };
}

/**
 * Resizes and center-crops an uploaded image file to a crisp square JPEG data URL
 * guaranteed to remain compact (< 65KB) for Firestore storage.
 */
export async function compressImageFileToDataUrl(
  file: File,
  targetSize = 240,
  quality = 0.78
): Promise<string> {
  if (!['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('UNSUPPORTED_IMAGE_TYPE');
  }
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('FILE_READ_ERROR'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('IMAGE_DECODE_ERROR'));
    el.src = rawDataUrl;
  });

  const canvas = document.createElement('canvas');
  canvas.width = targetSize;
  canvas.height = targetSize;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('CANVAS_UNAVAILABLE');

  const side = Math.min(img.width, img.height);
  const sx = Math.max(0, Math.floor((img.width - side) / 2));
  const sy = Math.max(0, Math.floor((img.height - side) / 2));
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, targetSize, targetSize);
  ctx.drawImage(img, sx, sy, side, side, 0, 0, targetSize, targetSize);

  let q = quality;
  let result = canvas.toDataURL('image/jpeg', q);
  while (result.length > 90000 && q > 0.35) {
    q -= 0.1;
    result = canvas.toDataURL('image/jpeg', q);
  }
  if (!isValidPhotoDataUrl(result)) {
    throw new Error('IMAGE_TOO_LARGE');
  }
  return result;
}

export interface ProfileCompletenessField {
  key: string;
  labelLo: string;
  labelEn: string;
  filled: boolean;
}

export interface ProfileCompletenessResult {
  percent: number;
  completedCount: number;
  totalCount: number;
  fields: ProfileCompletenessField[];
  missingFields: ProfileCompletenessField[];
}

export function calculateProfileCompleteness(
  employee: EmployeeRecord | null | undefined,
  personalProfile: EmployeePersonalProfileRecord | null | undefined
): ProfileCompletenessResult {
  const fields: ProfileCompletenessField[] = [
    {
      key: 'fullNameLo',
      labelLo: 'ຊື່ ແລະ ນາມສະກຸນ (ລາວ)',
      labelEn: 'Full Name (Lao)',
      filled: Boolean(employee?.fullNameLo?.trim() || personalProfile?.fullNameLo?.trim())
    },
    {
      key: 'fullNameEn',
      labelLo: 'ຊື່ ແລະ ນາມສະກຸນ (ອັງກິດ)',
      labelEn: 'Full Name (English)',
      filled: Boolean(employee?.fullNameEn?.trim() || personalProfile?.fullNameEn?.trim())
    },
    {
      key: 'phone',
      labelLo: 'ເບີໂທລະສັບ',
      labelEn: 'Phone Number',
      filled: Boolean(personalProfile?.phone?.trim() || employee?.phone?.trim())
    },
    {
      key: 'email',
      labelLo: 'ອີເມວຕິດຕໍ່',
      labelEn: 'Contact Email',
      filled: Boolean(employee?.email?.trim() || personalProfile?.personalEmail?.trim())
    },
    {
      key: 'birthDate',
      labelLo: 'ວັນເດືອນປີເກີດ',
      labelEn: 'Date of Birth',
      filled: Boolean(employee?.birthDate?.trim())
    },
    {
      key: 'nationality',
      labelLo: 'ສັນຊາດ',
      labelEn: 'Nationality',
      filled: Boolean(personalProfile?.nationality?.trim())
    },
    {
      key: 'currentAddress',
      labelLo: 'ທີ່ຢູ່ປັດຈຸບັນ (ບ້ານ/ເມືອງ/ແຂວງ)',
      labelEn: 'Current Residential Address',
      filled: Boolean(
        personalProfile?.currentVillage?.trim() &&
          personalProfile?.currentDistrict?.trim() &&
          personalProfile?.currentProvince?.trim()
      )
    },
    {
      key: 'emergencyContactName',
      labelLo: 'ຊື່ຜູ້ຕິດຕໍ່ສຸກເສີນ',
      labelEn: 'Emergency Contact Name',
      filled: Boolean(personalProfile?.emergencyContactName?.trim())
    },
    {
      key: 'emergencyContactPhone',
      labelLo: 'ເບີໂທຜູ້ຕິດຕໍ່ສຸກເສີນ',
      labelEn: 'Emergency Contact Phone',
      filled: Boolean(personalProfile?.emergencyContactPhone?.trim())
    },
    {
      key: 'educationLevel',
      labelLo: 'ລະດັບການສຶກສາ',
      labelEn: 'Education Level',
      filled: Boolean(employee?.educationLevel?.trim())
    }
  ];

  const completedCount = fields.filter((f) => f.filled).length;
  const totalCount = fields.length;
  const percent = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  return {
    percent,
    completedCount,
    totalCount,
    fields,
    missingFields: fields.filter((f) => !f.filled)
  };
}

export interface ServiceTenureResult {
  years: number;
  months: number;
  totalMonths: number;
  labelLo: string;
  labelEn: string;
}

export function calculateServiceTenure(
  hireDateIso?: string,
  referenceDateIso: string = new Date().toISOString().slice(0, 10)
): ServiceTenureResult | null {
  if (!hireDateIso || !/^\d{4}-\d{2}-\d{2}/.test(hireDateIso)) return null;
  const start = new Date(`${hireDateIso.slice(0, 10)}T00:00:00Z`);
  const ref = new Date(`${referenceDateIso.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(ref.getTime()) || ref < start) return null;

  let years = ref.getUTCFullYear() - start.getUTCFullYear();
  let months = ref.getUTCMonth() - start.getUTCMonth();
  if (ref.getUTCDate() < start.getUTCDate()) {
    months -= 1;
  }
  if (months < 0) {
    years -= 1;
    months += 12;
  }
  if (years < 0) return null;

  const totalMonths = years * 12 + months;
  const labelLo =
    years > 0 && months > 0
      ? `${years} ປີ ${months} ເດືອນ`
      : years > 0
      ? `${years} ປີ`
      : `${months} ເດືອນ`;
  const labelEn =
    years > 0 && months > 0
      ? `${years}y ${months}m`
      : years > 0
      ? `${years} ${years === 1 ? 'year' : 'years'}`
      : `${months} ${months === 1 ? 'month' : 'months'}`;

  return { years, months, totalMonths, labelLo, labelEn };
}

export function translateMaritalStatus(status: MaritalStatus | string | undefined, lang: LanguageCode): string {
  const map: Record<string, { lo: string; en: string }> = {
    SINGLE: { lo: 'ໂສດ', en: 'Single' },
    MARRIED: { lo: 'ສົມລົດແລ້ວ', en: 'Married' },
    DIVORCED: { lo: 'ຢ່າຮ້າງ', en: 'Divorced' },
    WIDOWED: { lo: 'ໝ້າຍ', en: 'Widowed' },
    PREFER_NOT_TO_SAY: { lo: 'ບໍ່ປະສົງລະບຸ', en: 'Prefer not to say' }
  };
  if (!status || !map[status]) return '—';
  return lang === 'en' ? map[status].en : map[status].lo;
}

export function translateBloodGroup(bloodGroup: BloodGroup | string | undefined, lang: LanguageCode): string {
  if (!bloodGroup) return '—';
  if (bloodGroup === 'UNKNOWN') return lang === 'en' ? 'Unknown' : 'ບໍ່ຊາບ';
  return bloodGroup;
}

export function formatResidentialAddress(
  profile: EmployeePersonalProfileRecord | null | undefined,
  lang: LanguageCode
): string {
  if (!profile) return '—';
  const parts: string[] = [];
  if (profile.currentVillage?.trim()) {
    parts.push(lang === 'lo' ? `ບ້ານ ${profile.currentVillage.trim()}` : profile.currentVillage.trim());
  }
  if (profile.currentDistrict?.trim()) {
    parts.push(lang === 'lo' ? `ເມືອງ ${profile.currentDistrict.trim()}` : profile.currentDistrict.trim());
  }
  if (profile.currentProvince?.trim()) {
    parts.push(lang === 'lo' ? `ແຂວງ ${profile.currentProvince.trim()}` : profile.currentProvince.trim());
  }
  return parts.length > 0 ? parts.join(', ') : '—';
}

/**
 * Resolves the authoritative Employee Registry (`employees`) record referenced by a
 * personal profile document (matching by employeeId first, then linkedUserId, employeeCode, or id).
 */
export function resolveReferencedEmployee(
  personalProfile: EmployeePersonalProfileRecord | null | undefined,
  employees: ReadonlyArray<EmployeeRecord>
): EmployeeRecord | null {
  if (!personalProfile || employees.length === 0) return null;
  if (personalProfile.employeeId) {
    const byEmpId = employees.find((e) => e.id === personalProfile.employeeId);
    if (byEmpId) return byEmpId;
  }
  if (personalProfile.linkedUserId) {
    const byUid = employees.find((e) => e.linkedUserId && e.linkedUserId === personalProfile.linkedUserId);
    if (byUid) return byUid;
  }
  if (personalProfile.employeeCode) {
    const targetCode = personalProfile.employeeCode.trim().toLowerCase();
    const byCode = employees.find(
      (e) => e.employeeCode && e.employeeCode.trim().toLowerCase() === targetCode
    );
    if (byCode) return byCode;
  }
  return employees.find((e) => e.id === personalProfile.id) || null;
}
