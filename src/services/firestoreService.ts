import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
  type QueryConstraint
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import type {
  AttendanceEventRecord,
  AuditLogRecord,
  IntegrationEventRecord,
  LanguageCode,
  MainModuleId,
  NotificationRecord,
  OfficeRecord,
  OrganizationalUnit,
  RoleTemplate,
  UserAccessLogRecord,
  UserProfile
} from '../types/enterprise';
import { ROLE_MODULE_MATRIX } from '../types/rbac';
import {
  LHSE_HONGSA_FLYASH_GEOFENCE_DEFAULT,
  LHSE_HQ_GEOFENCE_DEFAULT
} from '../utils/geofence';
import { notifyScopedWriteActivity } from '../utils/smartNotice';

export const LHSE_DEPARTMENTS_SEED: Array<
  Pick<
    OrganizationalUnit,
    'id' | 'departmentId' | 'code' | 'unitType' | 'isProvisionalCode' | 'approvalStatus' | 'nameLo' | 'nameEn'
  >
> = [
  {
    id: 'ADM-FIN',
    departmentId: 'ADM-FIN',
    code: 'ADM-FIN',
    unitType: 'DEPARTMENT',
    isProvisionalCode: false,
    approvalStatus: 'APPROVED',
    nameLo: 'ພະແນກບໍລິຫານບັນຊີການເງິນ',
    nameEn: 'Administration, Accounting & Finance Department'
  },
  {
    id: 'B-PLAN',
    departmentId: 'B-PLAN',
    code: 'B-PLAN',
    unitType: 'DEPARTMENT',
    isProvisionalCode: false,
    approvalStatus: 'APPROVED',
    nameLo: 'ພະແນກທຸລະກິດແຜນການ',
    nameEn: 'Business & Planning Department'
  },
  {
    id: 'FLY-ASH',
    departmentId: 'FLY-ASH',
    code: 'FLY-ASH',
    unitType: 'DEPARTMENT',
    isProvisionalCode: false,
    approvalStatus: 'APPROVED',
    nameLo: 'ພະແນກທຸລະກິດຂີ້ເທົ່າລອຍ',
    nameEn: 'Fly Ash Business Department'
  },
  {
    id: 'DEV',
    departmentId: 'DEV',
    code: 'DEV',
    unitType: 'DEPARTMENT',
    isProvisionalCode: false,
    approvalStatus: 'APPROVED',
    nameLo: 'ພະແນກພັດທະນາ',
    nameEn: 'Development Department'
  },
  {
    id: 'AUDIT',
    departmentId: 'AUDIT',
    code: 'AUDIT',
    unitType: 'DEPARTMENT',
    isProvisionalCode: false,
    approvalStatus: 'APPROVED',
    nameLo: 'ຫ້ອງການກວດສອບພາຍໃນ',
    nameEn: 'Internal Audit Office'
  },
  {
    id: 'BOD',
    departmentId: 'BOD',
    code: 'BOD',
    unitType: 'EXECUTIVE_MANAGEMENT',
    isProvisionalCode: true,
    approvalStatus: 'NEEDS_APPROVAL',
    nameLo: 'ຄະນະອຳນວຍການ',
    nameEn: 'Executive Management (Provisional Code: BOD)'
  }
];

export const LHSE_OFFICES_SEED: Array<
  Pick<OfficeRecord, 'id' | 'departmentId' | 'code' | 'nameLo' | 'nameEn' | 'address'>
> = [
  {
    id: 'off-lhse-hq',
    departmentId: 'ADM-FIN',
    code: 'VTE-HQ',
    nameLo: 'ສຳນັກງານໃຫຍ່ ລັດວິສາຫະກິດຖືຮຸ້ນລາວ (LHSE)',
    nameEn: 'LHSE Vientiane Capital HQ',
    address: 'ນະຄອນຫຼວງວຽງຈັນ'
  },
  {
    id: 'off-flyash-hongsa',
    departmentId: 'FLY-ASH',
    code: 'HGS-FA',
    nameLo: 'ສຳນັກງານທຸລະກິດຂີ້ເທົ່າລອຍຫົງສາ LHSE',
    nameEn: 'LHSE Hongsa Fly Ash Business Office',
    address: 'ບ້ານໂພນຈັນ, ເມືອງຫົງສາ, ແຂວງໄຊຍະບູລີ'
  }
];

export function formatDepartmentCode(codeOrId?: string | null): string {
  if (!codeOrId) return '—';
  const trimmed = codeOrId.trim();
  if (!trimmed) return '—';
  if (trimmed.toUpperCase() === 'BIZ-PLAN') return 'B-PLAN';
  return trimmed;
}

export function formatVientianeDateTime(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Vientiane',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  }).format(d);
}

export function formatVientianeDate(iso?: string): string {
  if (!iso) return '—';
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    const [y, m, d] = iso.split('-');
    return `${d}/${m}/${y}`;
  }
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Vientiane',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric'
  }).format(d);
}

export function formatLak(amount?: number | null): string {
  if (amount === null || amount === undefined || Number.isNaN(amount)) return '—';
  return `${new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(Math.round(amount))} LAK`;
}

export function sanitizeCsvCell(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value);
  const safe = /^[\s\u00A0]*[=+\-@|]|^[\t\r\n]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function exportRowsToCsv(filename: string, headers: string[], rows: Array<Array<unknown>>) {
  const bom = '\uFEFF'; // UTF-8 BOM for Lao rendering in Excel
  const csvLines = [
    headers.map((h) => sanitizeCsvCell(h)).join(','),
    ...rows.map((r) => r.map((cell) => sanitizeCsvCell(cell)).join(','))
  ];
  const blob = new Blob([bom + csvLines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function resolveApiUrl(endpoint: string): string {
  if (!endpoint.startsWith('/')) return endpoint;
  const rawBase = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim();
  if (!rawBase) return endpoint;
  return `${rawBase.replace(/\/+$/, '')}${endpoint}`;
}

export async function apiFetch<T = unknown>(
  endpoint: string,
  _profile: UserProfile | null,
  init: RequestInit = {}
): Promise<T> {
  const user = auth.currentUser;
  if (!user) throw new Error('Authentication required');
  const token = await user.getIdToken();
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (!headers.has('Content-Type') && !(init.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  const resp = await fetch(resolveApiUrl(endpoint), { ...init, headers });
  if (!resp.ok) {
    const body = await resp.json().catch(() => ({ error: resp.statusText }));
    throw new Error(body.error || `Request failed (${resp.status})`);
  }
  const contentType = resp.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    return (await resp.json()) as T;
  }
  return (await resp.blob()) as unknown as T;
}

export async function ensureUserProfileAndSeedOrg(): Promise<UserProfile> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('No authenticated user');
  }

  const userRef = doc(db, 'users', currentUser.uid);
  let snap;
  try {
    snap = await getDoc(userRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${currentUser.uid}`);
  }

  const now = new Date().toISOString();

  let profile: UserProfile;
  if (!snap.exists()) {
    // V3.2.1 (V321-001): Never grant privileged SUPER_ADMIN from hardcoded email on the client.
    // All new web logins onboard strictly as read-only UNASSIGNED EMPLOYEE_USER pending admin activation.
    const readOnlyOnboardingModules: MainModuleId[] = ['hub', 'portal'];
    profile = {
      uid: currentUser.uid,
      organizationId: 'LHSE',
      departmentId: 'UNASSIGNED',
      category: 'USER',
      roleTemplate: 'EMPLOYEE_USER',
      displayName: currentUser.displayName || currentUser.email || currentUser.phoneNumber || 'LHSE User',
      email: currentUser.email || currentUser.phoneNumber || '',
      departmentScopes: [],
      allowedModules: readOnlyOnboardingModules,
      canViewSensitive: false,
      status: 'ACTIVE',
      tokenVersion: 1,
      mfaEnforced: false,
      createdAt: now,
      updatedAt: now,
      version: 1
    };
    try {
      await setDoc(userRef, profile);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `users/${currentUser.uid}`);
    }
  } else {
    profile = snap.data() as UserProfile;
    if (profile.departmentId === 'UNASSIGNED' && profile.roleTemplate === 'EMPLOYEE_USER') {
      profile = {
        ...profile,
        departmentScopes: [],
        canViewSensitive: false,
        allowedModules: ['hub', 'personal-profile', 'portal']
      };
    } else {
      const roleDefaults = ROLE_MODULE_MATRIX[profile.roleTemplate] || [];
      const autoSyncModules: MainModuleId[] = [
        'personal-profile',
        'audit',
        'access-permissions',
        'user-access',
        'security-system',
        'system-settings'
      ];
      const missingDefaults = autoSyncModules.filter(
        (m) => roleDefaults.includes(m) && !profile.allowedModules.includes(m)
      );
      if (missingDefaults.length > 0) {
        profile = {
          ...profile,
          allowedModules: [...profile.allowedModules, ...missingDefaults]
        };
      }
    }
  }

  // Seed structural Organization Master Data ONLY if authoritative Firestore profile is ACTIVE SUPER_ADMIN/HR_ADMIN
  // NEVER seed fake employee counts or salaries.
  if (
    profile.status === 'ACTIVE' &&
    profile.departmentId !== 'UNASSIGNED' &&
    (profile.roleTemplate === 'SUPER_ADMIN' || profile.roleTemplate === 'HR_ADMIN')
  ) {
    const orgRef = doc(db, 'organizations', 'LHSE');
    try {
      const orgSnap = await getDoc(orgRef);
      if (!orgSnap.exists()) {
        await setDoc(orgRef, {
          id: 'LHSE',
          code: 'LHSE',
          nameLo: 'ລັດວິສາຫະກິດຖືຮຸ້ນລາວ',
          nameEn: 'Lao State Enterprise Holding',
          timezone: 'Asia/Vientiane',
          currency: 'LAK',
          status: 'ACTIVE',
          createdAt: now,
          updatedAt: now,
          createdBy: currentUser.uid,
          updatedBy: currentUser.uid,
          version: 1
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'organizations/LHSE');
    }

    try {
      const unitsExisting = await getDocs(
        query(collection(db, 'organizational_units'), where('organizationId', '==', 'LHSE'), limit(1))
      );
      if (unitsExisting.empty) {
        for (const unit of LHSE_DEPARTMENTS_SEED) {
          await setDoc(doc(db, 'organizational_units', unit.id), {
            ...unit,
            organizationId: 'LHSE',
            parentUnitId: unit.id === 'BOD' ? '' : 'BOD',
            officeLocation:
              unit.id === 'FLY-ASH'
                ? 'ສຳນັກງານທຸລະກິດຂີ້ເທົ່າລອຍຫົງສາ LHSE (ບ້ານໂພນຈັນ, ເມືອງຫົງສາ, ແຂວງໄຊຍະບູລີ)'
                : 'Vientiane Capital HQ',
            effectiveDate: now.slice(0, 10),
            status: 'ACTIVE',
            createdAt: now,
            updatedAt: now,
            createdBy: currentUser.uid,
            updatedBy: currentUser.uid,
            version: 1
          });
        }

        // Seed provisional ZKTeco K50 adapter record honestly marked NOT_CONFIGURED
        await setDoc(doc(db, 'devices', 'zkteco-k50-hq'), {
          id: 'zkteco-k50-hq',
          organizationId: 'LHSE',
          departmentId: 'ADM-FIN',
          deviceIdentifier: 'ZK-K50-LHSE-01',
          model: 'ZKTeco K50',
          firmwareVersion: 'Pending live verification',
          protocol: 'Pending local gateway verification',
          connectionStatus: 'NOT_CONFIGURED',
          syncSchedule: 'Not configured',
          createdAt: now,
          createdBy: currentUser.uid,
          version: 1
        });

        // Seed HQ geofence with confirmed LHSE coordinates
        await setDoc(doc(db, 'geofences', LHSE_HQ_GEOFENCE_DEFAULT.id), {
          id: LHSE_HQ_GEOFENCE_DEFAULT.id,
          organizationId: 'LHSE',
          departmentId: 'ADM-FIN',
          nameLo: LHSE_HQ_GEOFENCE_DEFAULT.nameLo,
          nameEn: LHSE_HQ_GEOFENCE_DEFAULT.nameEn,
          latitude: LHSE_HQ_GEOFENCE_DEFAULT.latitude,
          longitude: LHSE_HQ_GEOFENCE_DEFAULT.longitude,
          radiusMeters: LHSE_HQ_GEOFENCE_DEFAULT.radiusMeters,
          status: 'ACTIVE',
          createdAt: now,
          createdBy: currentUser.uid,
          version: 1
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'organizational_units');
    }

    // Upgrade legacy provisional geofence coordinates (17.9757, 102.6331) if still present
    try {
      const geoRef = doc(db, 'geofences', LHSE_HQ_GEOFENCE_DEFAULT.id);
      const geoSnap = await getDoc(geoRef);
      if (!geoSnap.exists()) {
        await setDoc(geoRef, {
          id: LHSE_HQ_GEOFENCE_DEFAULT.id,
          organizationId: 'LHSE',
          departmentId: 'ADM-FIN',
          nameLo: LHSE_HQ_GEOFENCE_DEFAULT.nameLo,
          nameEn: LHSE_HQ_GEOFENCE_DEFAULT.nameEn,
          latitude: LHSE_HQ_GEOFENCE_DEFAULT.latitude,
          longitude: LHSE_HQ_GEOFENCE_DEFAULT.longitude,
          radiusMeters: LHSE_HQ_GEOFENCE_DEFAULT.radiusMeters,
          status: 'ACTIVE',
          createdAt: now,
          createdBy: currentUser.uid,
          version: 1
        });
      } else {
        const existingGeo = geoSnap.data();
        if (existingGeo?.latitude === 17.9757 && existingGeo?.longitude === 102.6331) {
          await updateDoc(geoRef, {
            latitude: LHSE_HQ_GEOFENCE_DEFAULT.latitude,
            longitude: LHSE_HQ_GEOFENCE_DEFAULT.longitude,
            updatedAt: now,
            version: (Number(existingGeo.version) || 1) + 1
          });
        }
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'geofences/geo-lhse-hq');
    }

    // Ensure Hongsa Fly Ash Business Office LHSE geofence exists in Firestore
    try {
      const hongsaGeoRef = doc(db, 'geofences', LHSE_HONGSA_FLYASH_GEOFENCE_DEFAULT.id);
      const hongsaGeoSnap = await getDoc(hongsaGeoRef);
      if (!hongsaGeoSnap.exists()) {
        await setDoc(hongsaGeoRef, {
          id: LHSE_HONGSA_FLYASH_GEOFENCE_DEFAULT.id,
          organizationId: 'LHSE',
          departmentId: LHSE_HONGSA_FLYASH_GEOFENCE_DEFAULT.departmentId,
          nameLo: LHSE_HONGSA_FLYASH_GEOFENCE_DEFAULT.nameLo,
          nameEn: LHSE_HONGSA_FLYASH_GEOFENCE_DEFAULT.nameEn,
          latitude: LHSE_HONGSA_FLYASH_GEOFENCE_DEFAULT.latitude,
          longitude: LHSE_HONGSA_FLYASH_GEOFENCE_DEFAULT.longitude,
          radiusMeters: LHSE_HONGSA_FLYASH_GEOFENCE_DEFAULT.radiusMeters,
          status: 'ACTIVE',
          createdAt: now,
          createdBy: currentUser.uid,
          version: 1
        });
      } else {
        const existingHongsa = hongsaGeoSnap.data();
        if (existingHongsa?.latitude === 19.682222 && existingHongsa?.longitude === 101.341111) {
          await updateDoc(hongsaGeoRef, {
            latitude: LHSE_HONGSA_FLYASH_GEOFENCE_DEFAULT.latitude,
            longitude: LHSE_HONGSA_FLYASH_GEOFENCE_DEFAULT.longitude,
            updatedAt: now,
            version: (Number(existingHongsa.version) || 1) + 1
          });
        }
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `geofences/${LHSE_HONGSA_FLYASH_GEOFENCE_DEFAULT.id}`);
    }

    // Upgrade legacy organizational unit display code BIZ-PLAN -> B-PLAN in-place
    // while preserving existing relational departmentId links across historical collections.
    try {
      const legacyBizRef = doc(db, 'organizational_units', 'BIZ-PLAN');
      const legacyBizSnap = await getDoc(legacyBizRef);
      if (legacyBizSnap.exists()) {
        const legacyData = legacyBizSnap.data();
        if (legacyData?.code === 'BIZ-PLAN') {
          await updateDoc(legacyBizRef, {
            code: 'B-PLAN',
            updatedAt: now,
            updatedBy: currentUser.uid,
            version: (Number(legacyData.version) || 1) + 1
          });
        }
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'organizational_units/BIZ-PLAN');
    }

    // Ensure official LHSE offices (including Hongsa Fly Ash Business Office LHSE) exist in Firestore
    try {
      const existingOfficesSnap = await getDocs(
        query(collection(db, 'offices'), where('organizationId', '==', 'LHSE'), limit(50))
      );
      const existingOfficeIds = new Set(existingOfficesSnap.docs.map((d) => d.id));
      for (const officeSeed of LHSE_OFFICES_SEED) {
        if (!existingOfficeIds.has(officeSeed.id)) {
          const officeDoc: OfficeRecord = {
            ...officeSeed,
            organizationId: 'LHSE',
            status: 'ACTIVE',
            createdAt: now,
            createdBy: currentUser.uid,
            version: 1
          };
          await setDoc(doc(db, 'offices', officeSeed.id), officeDoc);
        }
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'offices');
    }

    // Align FLY-ASH organizational unit officeLocation with Hongsa Fly Ash Business Office LHSE if still on default HQ
    try {
      const flyAshRef = doc(db, 'organizational_units', 'FLY-ASH');
      const flyAshSnap = await getDoc(flyAshRef);
      if (flyAshSnap.exists()) {
        const flyAshData = flyAshSnap.data();
        if (!flyAshData?.officeLocation || flyAshData.officeLocation === 'Vientiane Capital HQ') {
          await updateDoc(flyAshRef, {
            officeLocation: 'ສຳນັກງານທຸລະກິດຂີ້ເທົ່າລອຍຫົງສາ LHSE (ບ້ານໂພນຈັນ, ເມືອງຫົງສາ, ແຂວງໄຊຍະບູລີ)',
            updatedAt: now,
            updatedBy: currentUser.uid,
            version: (Number(flyAshData?.version) || 1) + 1
          });
        }
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'organizational_units/FLY-ASH');
    }
  }

  return profile;
}

const DEFAULT_SUBSCRIPTION_LIMIT = 500;

export function subscribeScopedCollection<T>(
  collectionName: string,
  constraints: QueryConstraint[],
  onData: (items: T[]) => void,
  onError?: (err: Error) => void
): () => void {
  const hasExplicitLimit = constraints.some(
    (c) => c.type === 'limit' || c.type === 'limitToLast'
  );
  const boundedConstraints = hasExplicitLimit
    ? constraints
    : [...constraints, limit(DEFAULT_SUBSCRIPTION_LIMIT)];
  const q = query(collection(db, collectionName), ...boundedConstraints);
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => ({ ...(d.data() as object), id: d.id }) as T);
      onData(items);
    },
    (error) => {
      onData([]);
      try {
        handleFirestoreError(error, OperationType.LIST, collectionName);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) {
          onError(wrapped);
        }
      }
    }
  );
}

export async function fetchMyWorkDateAttendanceEvents(
  uid: string,
  workDate: string
): Promise<AttendanceEventRecord[]> {
  try {
    const snap = await getDocs(
      query(
        collection(db, 'attendance_events'),
        where('createdBy', '==', uid),
        where('workDate', '==', workDate),
        limit(25)
      )
    );
    return snap.docs.map((d) => ({ ...(d.data() as object), id: d.id }) as AttendanceEventRecord);
  } catch {
    return [];
  }
}

export async function saveScopedDoc<T extends Record<string, unknown>>(
  collectionName: string,
  docId: string,
  payload: T
): Promise<void> {
  const path = `${collectionName}/${docId}`;
  try {
    await setDoc(doc(db, collectionName, docId), payload);
    notifyScopedWriteActivity(collectionName, 'SAVE');
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateScopedDoc(
  collectionName: string,
  docId: string,
  fields: Record<string, unknown>
): Promise<void> {
  const path = `${collectionName}/${docId}`;
  try {
    await updateDoc(doc(db, collectionName, docId), fields);
    notifyScopedWriteActivity(collectionName, 'UPDATE');
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function writeAuditLog(
  profile: UserProfile,
  action: string,
  resourceType: string,
  resourceId: string,
  outcome: AuditLogRecord['outcome'],
  summary: string,
  departmentId?: string
): Promise<void> {
  const id = `log-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const entry: AuditLogRecord & { createdBy: string } = {
    id,
    organizationId: 'LHSE',
    departmentId: departmentId || profile.departmentId,
    actorUid: profile.uid,
    actorEmail: profile.email,
    actorRole: profile.roleTemplate,
    action,
    resourceType,
    resourceId,
    outcome,
    summary: summary.slice(0, 480),
    detail: summary.slice(0, 480),
    createdAt: new Date().toISOString(),
    createdBy: profile.uid
  };
  await saveScopedDoc('audit_logs', id, entry as unknown as Record<string, unknown>);
}

export async function emitIntegrationEvent(
  profile: UserProfile,
  sourceModule: string,
  targetModule: string,
  eventType: string,
  sourceEntityId: string,
  targetEntityId: string,
  departmentId?: string
): Promise<void> {
  const idempotencyKey = `${sourceModule}_${targetModule}_${eventType}_${sourceEntityId}`.replace(/[^a-zA-Z0-9_\-]/g, '_');
  const evt: IntegrationEventRecord = {
    id: idempotencyKey.slice(0, 64),
    organizationId: 'LHSE',
    departmentId: departmentId || profile.departmentId,
    sourceModule,
    targetModule,
    eventType,
    sourceEntityId,
    targetEntityId,
    idempotencyKey,
    status: 'PROCESSED',
    createdAt: new Date().toISOString(),
    createdBy: profile.uid
  };
  await saveScopedDoc('integration_events', evt.id, evt as unknown as Record<string, unknown>);
}

export async function createNotification(
  profile: UserProfile,
  recipientUid: string,
  departmentId: string,
  category: string,
  titleLo: string,
  titleEn: string,
  targetRoute: string,
  idempotencyKey: string
): Promise<void> {
  const safeId = `ntf-${idempotencyKey.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 56)}`;
  const note: NotificationRecord = {
    id: safeId,
    organizationId: 'LHSE',
    departmentId,
    recipientUid,
    category,
    titleLo,
    titleEn,
    targetRoute,
    isRead: false,
    idempotencyKey,
    createdAt: new Date().toISOString(),
    createdBy: profile.uid
  };
  await saveScopedDoc('notifications', safeId, note as unknown as Record<string, unknown>);
}

export function parseClientDeviceMeta(uaInput?: string): {
  browser: string;
  platform: string;
  deviceType: 'DESKTOP' | 'MOBILE' | 'TABLET';
} {
  const ua = (uaInput ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '')).trim();
  const lower = ua.toLowerCase();

  let browser = 'Unknown Browser';
  if (lower.includes('edg/') || lower.includes('edge/')) browser = 'Microsoft Edge';
  else if (lower.includes('opr/') || lower.includes('opera')) browser = 'Opera';
  else if (lower.includes('chrome/') && !lower.includes('chromium')) browser = 'Google Chrome';
  else if (lower.includes('firefox/')) browser = 'Mozilla Firefox';
  else if (lower.includes('safari/') && !lower.includes('chrome')) browser = 'Apple Safari';
  else if (ua) browser = 'Web Browser';

  let platform = 'Unknown OS';
  if (lower.includes('iphone') || lower.includes('ipad') || lower.includes('ipod')) platform = 'iOS';
  else if (lower.includes('android')) platform = 'Android';
  else if (lower.includes('windows')) platform = 'Windows';
  else if (lower.includes('mac os') || lower.includes('macintosh')) platform = 'macOS';
  else if (lower.includes('cros')) platform = 'ChromeOS';
  else if (lower.includes('linux')) platform = 'Linux';

  let deviceType: 'DESKTOP' | 'MOBILE' | 'TABLET' = 'DESKTOP';
  if (lower.includes('ipad') || lower.includes('tablet')) deviceType = 'TABLET';
  else if (lower.includes('mobile') || lower.includes('iphone') || (lower.includes('android') && !lower.includes('tablet'))) {
    deviceType = 'MOBILE';
  }

  return {
    browser: browser.slice(0, 64),
    platform: platform.slice(0, 64),
    deviceType
  };
}

export async function recordUserAccessLogin(
  profile: UserProfile,
  lang: LanguageCode
): Promise<string> {
  const id = `sess-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const now = new Date().toISOString();
  const meta = parseClientDeviceMeta();
  const safeDept = /^[a-zA-Z0-9_\-]{2,64}$/.test(profile.departmentId || '')
    ? profile.departmentId
    : 'ADM-FIN';

  const record: UserAccessLogRecord = {
    id,
    organizationId: 'LHSE',
    departmentId: safeDept,
    actorUid: profile.uid,
    actorEmail: (profile.email || '').slice(0, 200),
    displayName: (profile.displayName || profile.email || 'LHSE User').slice(0, 200),
    roleTemplate: profile.roleTemplate,
    eventType: 'LOGIN',
    status: 'ACTIVE',
    browser: meta.browser,
    platform: meta.platform,
    deviceType: meta.deviceType,
    language: lang === 'en' ? 'en' : 'lo',
    loginAt: now,
    createdAt: now,
    createdBy: profile.uid
  };

  await saveScopedDoc('user_access_logs', id, record as unknown as Record<string, unknown>);
  return id;
}

export async function endUserAccessSession(sessionId: string): Promise<void> {
  if (!sessionId) return;
  const now = new Date().toISOString();
  await updateScopedDoc('user_access_logs', sessionId, {
    eventType: 'LOGOUT',
    status: 'ENDED',
    logoutAt: now,
    updatedAt: now
  });
}

export function buildDeptConstraints(profile: UserProfile, selectedDept?: string): QueryConstraint[] {
  const isCrossDept = ['SUPER_ADMIN', 'HR_ADMIN', 'EXECUTIVE_USER', 'AUDITOR'].includes(profile.roleTemplate);
  if (isCrossDept) {
    if (selectedDept && selectedDept !== 'ALL') {
      return [where('departmentId', '==', selectedDept)];
    }
    return [where('organizationId', '==', 'LHSE')];
  }
  if (profile.category === 'ADMIN') {
    const dept =
      selectedDept && selectedDept !== 'ALL' && profile.departmentScopes.includes(selectedDept)
        ? selectedDept
        : profile.departmentId;
    return [where('departmentId', '==', dept)];
  }
  return [where('createdBy', '==', profile.uid)];
}
