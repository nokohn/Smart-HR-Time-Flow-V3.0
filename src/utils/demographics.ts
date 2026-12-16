import type { LanguageCode } from '../types/enterprise';

export type GenderValue = 'MALE' | 'FEMALE' | 'OTHER' | '';

export function normalizeLaoText(raw: unknown): string {
  if (raw === null || raw === undefined) return '';
  return String(raw)
    .normalize('NFC')
    .replace(/\u0ECD\u0EB2/g, '\u0EB3')
    .replace(/[\u200B-\u200D\uFEFF\u00AD]/g, '')
    .replace(/\u00A0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeGenderInput(rawGender?: unknown, fullNameLo?: unknown): GenderValue {
  const g = normalizeLaoText(rawGender).toLowerCase();
  if (g) {
    if (
      g === 'm' ||
      g === 'male' ||
      g === 'ຊາຍ' ||
      g === 'ຊ' ||
      g === 'ທ້າວ' ||
      g === 'ເພດຊາຍ'
    ) {
      return 'MALE';
    }
    if (
      g === 'f' ||
      g === 'female' ||
      g === 'ຍິງ' ||
      g === 'ຍ' ||
      g === 'ນາງ' ||
      g === 'ເພດຍິງ'
    ) {
      return 'FEMALE';
    }
    if (g === 'other' || g === 'ອື່ນໆ') {
      return 'OTHER';
    }
  }

  // Infer strictly from approved Lao honorific prefix in Full Name (never from restricted Women's Union column)
  const name = normalizeLaoText(fullNameLo);
  if (!name) return '';

  if (/^(ທ່ານ\s*ນາງ|ທ່ານ\s*ນ\.?|ທ່ານນາງ|ນາງ\b|ນ\.)/i.test(name)) {
    return 'FEMALE';
  }
  if (/^(ທ້າວ\b|ທ\.)/i.test(name)) {
    return 'MALE';
  }
  if (/^ທ່ານ\s+/i.test(name)) {
    return 'MALE';
  }

  return '';
}

export function formatGenderLabel(gender?: string | null, lang: LanguageCode = 'lo'): string {
  switch (gender) {
    case 'MALE':
      return lang === 'lo' ? 'ຊາຍ' : 'Male';
    case 'FEMALE':
      return lang === 'lo' ? 'ຍິງ' : 'Female';
    case 'OTHER':
      return lang === 'lo' ? 'ອື່ນໆ' : 'Other';
    default:
      return '—';
  }
}

function adjustBuddhistEraYear(year: number): number {
  return year > 2400 ? year - 543 : year;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function isValidYmd(year: number, month: number, day: number): boolean {
  if (year < 1920 || year > 2020) return false;
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const d = new Date(Date.UTC(year, month - 1, day));
  return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
}

export function parseBirthDateToIso(raw: unknown): string {
  if (raw === null || raw === undefined || raw === '') return '';

  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    const y = adjustBuddhistEraYear(raw.getUTCFullYear());
    const m = raw.getUTCMonth() + 1;
    const d = raw.getUTCDate();
    return isValidYmd(y, m, d) ? `${y}-${pad2(m)}-${pad2(d)}` : '';
  }

  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 1000 && raw < 70000) {
    const excelEpochMs = Date.UTC(1899, 11, 30) + Math.round(raw) * 86_400_000;
    const d = new Date(excelEpochMs);
    const y = adjustBuddhistEraYear(d.getUTCFullYear());
    const m = d.getUTCMonth() + 1;
    const day = d.getUTCDate();
    return isValidYmd(y, m, day) ? `${y}-${pad2(m)}-${pad2(day)}` : '';
  }

  const text = normalizeLaoText(raw);
  if (!text) return '';

  // Excel serial passed as string
  if (/^\d{4,5}$/.test(text)) {
    const serial = Number(text);
    if (serial > 1000 && serial < 70000) {
      return parseBirthDateToIso(serial);
    }
  }

  // YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = text.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:T.*)?$/);
  if (isoMatch) {
    const y = adjustBuddhistEraYear(Number(isoMatch[1]));
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    return isValidYmd(y, m, d) ? `${y}-${pad2(m)}-${pad2(d)}` : '';
  }

  // DD/MM/YYYY or DD-MM-YYYY or DD.MM.YYYY (standard Lao date notation)
  const dmyMatch = text.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (dmyMatch) {
    const d = Number(dmyMatch[1]);
    const m = Number(dmyMatch[2]);
    const y = adjustBuddhistEraYear(Number(dmyMatch[3]));
    if (isValidYmd(y, m, d)) {
      return `${y}-${pad2(m)}-${pad2(d)}`;
    }
    // Fallback if MM/DD/YYYY
    if (isValidYmd(y, d, m)) {
      return `${y}-${pad2(d)}-${pad2(m)}`;
    }
  }

  return '';
}

export function getVientianeTodayParts(refDate: Date = new Date()): { year: number; month: number; day: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Vientiane',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(refDate);

  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value || '0');
  return { year: get('year'), month: get('month'), day: get('day') };
}

export function computeAgeYears(
  birthDateIso?: string | null,
  fallbackAge?: number | null,
  refDate: Date = new Date()
): number | null {
  if (birthDateIso) {
    const m = birthDateIso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (m) {
      const by = Number(m[1]);
      const bm = Number(m[2]);
      const bd = Number(m[3]);
      const today = getVientianeTodayParts(refDate);
      let age = today.year - by;
      if (today.month < bm || (today.month === bm && today.day < bd)) {
        age -= 1;
      }
      if (age >= 14 && age <= 105) return age;
    }
  }

  if (typeof fallbackAge === 'number' && Number.isFinite(fallbackAge) && fallbackAge >= 14 && fallbackAge <= 105) {
    return Math.floor(fallbackAge);
  }
  return null;
}

export function cleanEducationValue(raw: unknown, fallbackLabel = ''): string {
  const text = normalizeLaoText(raw);
  if (!text || text === '-' || text === '—' || text === '0') return '';
  if (/^(x|✓|✔|1|yes|true)$/i.test(text)) {
    return fallbackLabel;
  }
  return text;
}

export function formatEmployeeEducation(educationLevel?: string | null, generalEducation?: string | null): string {
  const prof = normalizeLaoText(educationLevel);
  const gen = normalizeLaoText(generalEducation);
  if (prof && gen && prof !== gen) {
    return `${prof} (${gen})`;
  }
  return prof || gen || '—';
}

export function categorizeEducationLevel(
  educationLevel?: string | null,
  generalEducation?: string | null,
  lang: LanguageCode = 'lo'
): string {
  const combined = `${normalizeLaoText(educationLevel)} ${normalizeLaoText(generalEducation)}`.toLowerCase();
  if (!combined.trim()) {
    return lang === 'lo' ? 'ຍັງບໍ່ໄດ້ລະບຸ' : 'Unspecified';
  }

  if (/ປະລິນຍາເອກ|ປ\.?\s*ເອກ|ດຣ\.?|phd|doctor/.test(combined)) {
    return lang === 'lo' ? 'ປະລິນຍາເອກ' : 'Doctorate';
  }
  if (/ປະລິນຍາໂທ|ປ\.?\s*ໂທ|master|mba|msc/.test(combined)) {
    return lang === 'lo' ? 'ປະລິນຍາໂທ' : "Master's";
  }
  if (/ປະລິນຍາຕີ|ປ\.?\s*ຕີ|bachelor|bsc|bba/.test(combined)) {
    return lang === 'lo' ? 'ປະລິນຍາຕີ' : "Bachelor's";
  }
  if (/ຊັ້ນສູງ|ອະນຸປະລິນຍາ|higher\s*diploma|associate/.test(combined)) {
    return lang === 'lo' ? 'ຊັ້ນສູງ' : 'Higher Diploma';
  }
  if (/ຊັ້ນກາງ|diploma|vocational/.test(combined)) {
    return lang === 'lo' ? 'ຊັ້ນກາງ' : 'Diploma';
  }
  if (/ຊັ້ນຕົ້ນ|certificate/.test(combined)) {
    return lang === 'lo' ? 'ຊັ້ນຕົ້ນ' : 'Certificate';
  }
  if (/ສາຍສາມັນ|ມັດທະຍົມ|ມ\.?\s*[1-7]|ມ\.?\s*ປາຍ|ມ\.?\s*ຕົ້ນ|high\s*school|general/.test(combined)) {
    return lang === 'lo' ? 'ສາຍສາມັນ' : 'General Edu';
  }

  return normalizeLaoText(educationLevel) || normalizeLaoText(generalEducation) || (lang === 'lo' ? 'ອື່ນໆ' : 'Other');
}

export function getAgeBracket(age: number | null, lang: LanguageCode = 'lo'): string {
  if (age === null) return lang === 'lo' ? 'ຍັງບໍ່ໄດ້ລະບຸ' : 'Unspecified';
  if (age < 25) return '< 25';
  if (age <= 34) return '25–34';
  if (age <= 44) return '35–44';
  if (age <= 54) return '45–54';
  return '55+';
}
