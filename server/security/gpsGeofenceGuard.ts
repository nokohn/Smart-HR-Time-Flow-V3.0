import { calculateHaversineMeters } from '../services/domainEngines.ts';
import { recordSecurityEvent } from './securityAuditTrail.ts';

export interface AuthoritativeOfficeGeofence {
  id: string;
  officeCode: string;
  departmentId: string;
  nameLo: string;
  nameEn: string;
  latitude: number;
  longitude: number;
  strictMaxRadiusMeters: number;
  configuredRadiusMeters: number;
}

/**
 * Authoritative server-side LHSE office coordinates.
 * VTE-HQ strictly enforces LHSE headquarters coordinates (17.967233, 102.615733)
 * and preserves the configured 10-meter maximum geofence policy.
 */
export const AUTHORITATIVE_LHSE_OFFICES: ReadonlyArray<AuthoritativeOfficeGeofence> = [
  {
    id: 'geo-lhse-hq',
    officeCode: 'VTE-HQ',
    departmentId: 'ADM-FIN',
    nameLo: 'ສຳນັກງານໃຫຍ່ LHSE (ນະຄອນຫຼວງວຽງຈັນ)',
    nameEn: 'LHSE Headquarters Vientiane',
    latitude: 17.967233,
    longitude: 102.615733,
    strictMaxRadiusMeters: 10,
    configuredRadiusMeters: 10
  },
  {
    id: 'geo-lhse-hongsa-flyash',
    officeCode: 'HGS-FA',
    departmentId: 'FLY-ASH',
    nameLo: 'ສຳນັກງານທຸລະກິດຂີ້ເທົ່າລອຍຫົງສາ LHSE (ບ້ານໂພນຈັນ, ເມືອງຫົງສາ, ແຂວງໄຊຍະບູລີ)',
    nameEn: 'LHSE Hongsa Fly Ash Business Office (Ban Phonechan, Hongsa, Xayaboury)',
    latitude: 19.671134,
    longitude: 101.271004,
    strictMaxRadiusMeters: 300,
    configuredRadiusMeters: 300
  }
];

export const MAX_ACCEPTABLE_GPS_ACCURACY_METERS = 100;

export interface ServerGpsVerifyInput {
  userLat: number;
  userLon: number;
  accuracyMeters: number;
  officeId?: string;
  actorUid?: string;
  departmentId?: string;
}

export interface ServerGpsVerifyResult {
  officeId: string;
  officeCode: string;
  officeLat: number;
  officeLon: number;
  policyMaxRadiusMeters: number;
  distanceMeters: number;
  geofenceVerified: boolean;
  flaggedSuspicious: boolean;
  suspiciousReason?: string;
  serverTimestampUtc: string;
}

export function resolveAuthoritativeOffice(
  officeIdOrCode?: string,
  userLat?: number,
  userLon?: number
): AuthoritativeOfficeGeofence {
  if (officeIdOrCode) {
    const norm = officeIdOrCode.trim().toLowerCase();
    const matched = AUTHORITATIVE_LHSE_OFFICES.find(
      (o) => o.id.toLowerCase() === norm || o.officeCode.toLowerCase() === norm
    );
    if (matched) return matched;
  }

  // If user is physically within another authoritative LHSE site (e.g. Hongsa), match that site; otherwise default to VTE-HQ
  if (typeof userLat === 'number' && typeof userLon === 'number') {
    for (const office of AUTHORITATIVE_LHSE_OFFICES) {
      const dist = calculateHaversineMeters(userLat, userLon, office.latitude, office.longitude);
      if (dist <= office.strictMaxRadiusMeters) {
        return office;
      }
    }
  }

  return AUTHORITATIVE_LHSE_OFFICES[0];
}

/**
 * Evaluates GPS attendance strictly on the server against authoritative LHSE office coordinates.
 * Client-supplied geofenceLat, geofenceLon, or radiusMeters are NEVER trusted.
 */
export function verifyServerGpsAttendance(input: ServerGpsVerifyInput): ServerGpsVerifyResult {
  const serverTimestampUtc = new Date().toISOString();
  const office = resolveAuthoritativeOffice(input.officeId, input.userLat, input.userLon);

  const isNullIsland = Math.abs(input.userLat) < 0.0001 && Math.abs(input.userLon) < 0.0001;
  const distanceMeters = calculateHaversineMeters(
    input.userLat,
    input.userLon,
    office.latitude,
    office.longitude
  );

  let flaggedSuspicious = false;
  let suspiciousReason: string | undefined;

  if (isNullIsland) {
    flaggedSuspicious = true;
    suspiciousReason = 'NULL_ISLAND_COORDINATES';
  } else if (input.accuracyMeters > MAX_ACCEPTABLE_GPS_ACCURACY_METERS) {
    flaggedSuspicious = true;
    suspiciousReason = `LOW_GPS_ACCURACY_${Math.round(input.accuracyMeters)}M`;
  }

  const geofenceVerified = !flaggedSuspicious && distanceMeters <= office.strictMaxRadiusMeters;

  recordSecurityEvent({
    category: 'GPS',
    action: geofenceVerified ? 'GPS_GEOFENCE_VERIFIED' : 'GPS_GEOFENCE_OUTSIDE_OR_FLAGGED',
    outcome: geofenceVerified ? 'ALLOWED' : 'DENIED',
    actorUid: input.actorUid,
    departmentId: input.departmentId || office.departmentId,
    detail: `${office.officeCode} dist=${distanceMeters}m max=${office.strictMaxRadiusMeters}m acc=${Math.round(input.accuracyMeters)}m${suspiciousReason ? ` flag=${suspiciousReason}` : ''}`
  });

  return {
    officeId: office.id,
    officeCode: office.officeCode,
    officeLat: office.latitude,
    officeLon: office.longitude,
    policyMaxRadiusMeters: office.strictMaxRadiusMeters,
    distanceMeters,
    geofenceVerified,
    flaggedSuspicious,
    suspiciousReason,
    serverTimestampUtc
  };
}
