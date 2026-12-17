export interface LhseDefaultGeofence {
  id: string;
  departmentId: string;
  officeCode: string;
  nameLo: string;
  nameEn: string;
  addressLo: string;
  addressEn: string;
  latitude: number;
  longitude: number;
  radiusMeters: number;
  dmsLabel: string;
}

export const LHSE_HQ_GEOFENCE_DEFAULT: LhseDefaultGeofence = {
  id: 'geo-lhse-hq',
  departmentId: 'ADM-FIN',
  officeCode: 'VTE-HQ',
  nameLo: 'ສຳນັກງານໃຫຍ່ LHSE (ນະຄອນຫຼວງວຽງຈັນ)',
  nameEn: 'LHSE Headquarters Vientiane',
  addressLo: 'ນະຄອນຫຼວງວຽງຈັນ',
  addressEn: 'Vientiane Capital',
  latitude: 17.967303,
  longitude: 102.615814,
  radiusMeters: 200,
  dmsLabel: '17°58\'02.29"N 102°36\'56.93"E'
};

export const LHSE_HONGSA_FLYASH_GEOFENCE_DEFAULT: LhseDefaultGeofence = {
  id: 'geo-lhse-hongsa-flyash',
  departmentId: 'FLY-ASH',
  officeCode: 'HGS-FA',
  nameLo: 'ສຳນັກງານທຸລະກິດຂີ້ເທົ່າລອຍຫົງສາ LHSE (ບ້ານໂພນຈັນ, ເມືອງຫົງສາ, ແຂວງໄຊຍະບູລີ)',
  nameEn: 'LHSE Hongsa Fly Ash Business Office (Ban Phonechan, Hongsa, Xayaboury)',
  addressLo: 'ບ້ານໂພນຈັນ, ເມືອງຫົງສາ, ແຂວງໄຊຍະບູລີ',
  addressEn: 'Ban Phonechan, Hongsa District, Xayaboury Province',
  latitude: 19.671134,
  longitude: 101.271004,
  radiusMeters: 300,
  dmsLabel: '19°40\'16.08"N 101°16\'15.62"E'
};

export const LHSE_DEFAULT_GEOFENCES: ReadonlyArray<LhseDefaultGeofence> = [
  LHSE_HQ_GEOFENCE_DEFAULT,
  LHSE_HONGSA_FLYASH_GEOFENCE_DEFAULT
];

export interface ResolvedOfficeGeofence {
  id: string;
  departmentId: string;
  officeCode: string;
  nameLo: string;
  nameEn: string;
  latitude: number;
  longitude: number;
  radiusMeters: number;
  createdAt?: string;
  createdBy?: string;
  version?: number;
}

export function resolveOfficeGeofences(
  firestoreGeofences: ReadonlyArray<{
    id: string;
    departmentId: string;
    nameLo: string;
    nameEn: string;
    latitude: number;
    longitude: number;
    radiusMeters: number;
    status?: string;
    createdAt?: string;
    createdBy?: string;
    version?: number;
  }>
): ResolvedOfficeGeofence[] {
  const activeMap = new Map<string, ResolvedOfficeGeofence>();

  // Start with official LHSE office geofence defaults (Vientiane HQ + Hongsa Fly Ash Office)
  for (const def of LHSE_DEFAULT_GEOFENCES) {
    activeMap.set(def.id, {
      id: def.id,
      departmentId: def.departmentId,
      officeCode: def.officeCode,
      nameLo: def.nameLo,
      nameEn: def.nameEn,
      latitude: def.latitude,
      longitude: def.longitude,
      radiusMeters: def.radiusMeters
    });
  }

  // Overlay persisted Firestore geofences (preserving HR edits and any additional branch offices)
  for (const g of firestoreGeofences) {
    if (g.status && g.status !== 'ACTIVE') continue;
    const def = LHSE_DEFAULT_GEOFENCES.find((d) => d.id === g.id);
    activeMap.set(g.id, {
      id: g.id,
      departmentId: g.departmentId || def?.departmentId || 'ADM-FIN',
      officeCode: def?.officeCode || (g.departmentId || 'OFFICE').toUpperCase(),
      nameLo: g.nameLo || def?.nameLo || g.id,
      nameEn: g.nameEn || def?.nameEn || g.nameLo || g.id,
      latitude: g.latitude,
      longitude: g.longitude,
      radiusMeters: g.radiusMeters || def?.radiusMeters || 200,
      createdAt: g.createdAt,
      createdBy: g.createdBy,
      version: g.version
    });
  }

  return Array.from(activeMap.values());
}

export function findNearestOfficeGeofence(
  userLat: number,
  userLon: number,
  geofences: ReadonlyArray<ResolvedOfficeGeofence>
): { geofence: ResolvedOfficeGeofence; distanceMeters: number; withinFence: boolean } | null {
  if (geofences.length === 0) return null;
  let best: { geofence: ResolvedOfficeGeofence; distanceMeters: number; withinFence: boolean } | null = null;
  for (const g of geofences) {
    const dist = computeHaversineMeters(userLat, userLon, g.latitude, g.longitude);
    const within = dist <= g.radiusMeters;
    if (!best || dist < best.distanceMeters) {
      best = { geofence: g, distanceMeters: dist, withinFence: within };
    }
  }
  return best;
}

export function parseCoordinateInput(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Plain decimal degrees
  if (/^[+-]?\d+(\.\d+)?$/.test(trimmed)) {
    const val = Number(trimmed);
    return Number.isFinite(val) ? Math.round(val * 1_000_000) / 1_000_000 : null;
  }

  // DMS format e.g. 17°58'02.29"N or 102°36'56.93"E
  const match = trimmed.match(
    /^(\d+(?:\.\d+)?)\s*[°º]\s*(?:(\d+(?:\.\d+)?)\s*[′'’]\s*)?(?:(\d+(?:\.\d+)?)\s*[″"”]?\s*)?([NSEW])?$/i
  );
  if (!match) return null;

  const deg = Number(match[1]);
  const min = match[2] ? Number(match[2]) : 0;
  const sec = match[3] ? Number(match[3]) : 0;
  const hemi = (match[4] || '').toUpperCase();

  if (!Number.isFinite(deg) || !Number.isFinite(min) || !Number.isFinite(sec)) {
    return null;
  }
  let decimal = deg + min / 60 + sec / 3600;
  if (hemi === 'S' || hemi === 'W') {
    decimal = -decimal;
  }
  return Math.round(decimal * 1_000_000) / 1_000_000;
}

export function parseDmsPair(raw: string): { latitude: number; longitude: number } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Match two DMS or decimal tokens separated by space or comma
  const dmsMatches = trimmed.match(
    /\d+(?:\.\d+)?\s*[°º]\s*(?:\d+(?:\.\d+)?\s*[′'’]\s*)?(?:\d+(?:\.\d+)?\s*[″"”]?\s*)?[NSEW]/gi
  );
  if (dmsMatches && dmsMatches.length === 2) {
    const lat = parseCoordinateInput(dmsMatches[0]);
    const lon = parseCoordinateInput(dmsMatches[1]);
    if (lat !== null && lon !== null && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180) {
      return { latitude: lat, longitude: lon };
    }
  }

  const parts = trimmed.split(/[\s,;]+/).filter(Boolean);
  if (parts.length === 2) {
    const lat = parseCoordinateInput(parts[0]);
    const lon = parseCoordinateInput(parts[1]);
    if (lat !== null && lon !== null && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180) {
      return { latitude: lat, longitude: lon };
    }
  }

  return null;
}

function toDmsSingle(value: number, posHemi: string, negHemi: string): string {
  const hemi = value >= 0 ? posHemi : negHemi;
  const abs = Math.abs(value);
  const deg = Math.floor(abs);
  const minFloat = (abs - deg) * 60;
  const min = Math.floor(minFloat);
  const sec = (minFloat - min) * 60;
  const minStr = String(min).padStart(2, '0');
  const secStr = sec.toFixed(2).padStart(5, '0');
  return `${deg}°${minStr}'${secStr}"${hemi}`;
}

export function formatDecimalToDms(latitude: number, longitude: number): string {
  return `${toDmsSingle(latitude, 'N', 'S')} ${toDmsSingle(longitude, 'E', 'W')}`;
}

export function computeHaversineMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6_371_000;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}
