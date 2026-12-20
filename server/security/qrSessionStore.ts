import crypto from 'node:crypto';
import type { AuthenticatedContext } from '../middleware/auth.ts';
import { authorizeDepartment, getServerFirebaseConfig } from '../middleware/auth.ts';
import {
  QrSecretConfigurationError,
  signQrPayload,
  verifyQrSignature
} from '../services/domainEngines.ts';
import {
  decodeFirestoreDocumentFields,
  encodeFirestoreFields
} from '../services/workflowRecordLoader.ts';
import { recordSecurityEvent } from './securityAuditTrail.ts';

export class QrStoreUnavailableError extends Error {
  public readonly code = 'QR_STORE_UNAVAILABLE';
  constructor(message: string) {
    super(message);
    this.name = 'QrStoreUnavailableError';
  }
}

export interface IssuedQrSession {
  id: string;
  departmentId: string;
  officeId: string;
  nonce: string;
  expiresAt: string;
  signature: string;
  createdAt: string;
  createdBy: string;
  durablePersisted?: boolean;
  consumedAt?: string;
  consumedByUid?: string;
}

export interface QrVerificationResult {
  valid: boolean;
  code:
    | 'VERIFIED'
    | 'QR_EXPIRED'
    | 'QR_INVALID_SIGNATURE'
    | 'QR_SESSION_UNKNOWN'
    | 'QR_REPLAY_DETECTED'
    | 'QR_DEPARTMENT_MISMATCH'
    | 'QR_SECRET_NOT_CONFIGURED'
    | 'QR_STORE_UNAVAILABLE'
    | 'ATTENDANCE_DUPLICATE'
    | 'ATTENDANCE_COMMIT_FAILED'
    | 'EMPLOYEE_IDENTITY_MISMATCH';
  error?: string;
  serverTimestampUtc: string;
  workDate?: string;
  consumedAt?: string;
  durableVerified?: boolean;
  attendanceEventId?: string;
  auditLogId?: string;
}

export interface AtomicAttendanceCommitResult {
  ok: boolean;
  statusCode: number;
  code:
    | 'COMMITTED'
    | 'ATTENDANCE_DUPLICATE'
    | 'ATTENDANCE_FORBIDDEN'
    | 'ATTENDANCE_STORE_UNAVAILABLE'
    | 'EMPLOYEE_IDENTITY_MISMATCH';
  error?: string;
  attendanceEventId?: string;
  auditLogId?: string;
  serverTimestampUtc: string;
  workDate: string;
  attendanceStatus?: 'PRESENT' | 'PENDING_REVIEW';
  isProvisional?: boolean;
}

interface DurableQrSessionDoc {
  id: string;
  organizationId: string;
  departmentId: string;
  officeId: string;
  nonce: string;
  expiresAt: string;
  signature: string;
  status: 'ACTIVE' | 'CONSUMED' | 'EXPIRED';
  createdAt: string;
  createdBy: string;
  consumedAt?: string;
  consumedByUid?: string;
  updateTime?: string;
}

export interface DurableQrStoreAdapter {
  createSession: (session: IssuedQrSession, idToken?: string) => Promise<{ ok: boolean; error?: string }>;
  getSession: (sessionId: string, idToken?: string) => Promise<{
    status: 'FOUND' | 'NOT_FOUND' | 'UNAVAILABLE';
    doc?: DurableQrSessionDoc;
    error?: string;
  }>;
  consumeSession: (params: {
    sessionId: string;
    consumedAt: string;
    consumedByUid: string;
    updateTime?: string;
    idToken?: string;
  }) => Promise<{ status: 'CONSUMED' | 'CONFLICT' | 'UNAVAILABLE'; error?: string }>;
  consumeAndRecordAttendance?: (params: {
    sessionId: string;
    consumedAt: string;
    consumedByUid: string;
    updateTime?: string;
    attendanceDocId: string;
    attendanceFields: Record<string, unknown>;
    auditLogId: string;
    auditFields: Record<string, unknown>;
    idToken?: string;
  }) => Promise<{ status: 'COMMITTED' | 'CONFLICT' | 'DUPLICATE' | 'FORBIDDEN' | 'UNAVAILABLE'; error?: string }>;
  recordAtomicAttendance?: (params: {
    attendanceDocId: string;
    attendanceFields: Record<string, unknown>;
    auditLogId: string;
    auditFields: Record<string, unknown>;
    idToken?: string;
  }) => Promise<{ status: 'COMMITTED' | 'DUPLICATE' | 'FORBIDDEN' | 'UNAVAILABLE'; error?: string }>;
}

const MAX_ACTIVE_SESSIONS = 2000;
const issuedSessions = new Map<string, IssuedQrSession>();
const consumedNonces = new Map<string, number>(); // key `${id}:${nonce}` -> expiresAtMs

type EmployeeIdentityVerifier = (
  employeeId: string,
  actor: AuthenticatedContext,
  options?: { allowKioskDelegation?: boolean; sessionDepartmentId?: string; sessionOfficeId?: string }
) => Promise<{ ok: boolean; error?: string; employeeDepartmentId?: string }>;

let durableStoreTestHook: DurableQrStoreAdapter | null = null;
let employeeIdentityVerifierTestHook: EmployeeIdentityVerifier | null = null;

export function setQrDurableStoreTestHook(adapter: DurableQrStoreAdapter | null): void {
  if (process.env.NODE_ENV !== 'test' && !process.env.VITEST) {
    throw new Error('QR durable store test hooks are strictly disabled outside test environments');
  }
  durableStoreTestHook = adapter;
}

export function setEmployeeIdentityVerifierTestHook(verifier: EmployeeIdentityVerifier | null): void {
  if (process.env.NODE_ENV !== 'test' && !process.env.VITEST) {
    throw new Error('Employee identity test hooks are strictly disabled outside test environments');
  }
  employeeIdentityVerifierTestHook = verifier;
}

const INACTIVE_EMPLOYMENT_STATUSES = new Set(['TERMINATED', 'RESIGNED', 'RETIRED', 'SUSPENDED', 'INACTIVE', 'ARCHIVED']);

/**
 * V3.2.2 (322-02): Verifies active linked employee identity & department BEFORE any attendance write.
 * - Never grants blind admin bypass across arbitrary employee IDs.
 * - Self check-in requires either employeeId === actor.uid (with assigned dept) OR an active
 *   Firestore `employees/{employeeId}` record linked to actor.uid / verified email.
 * - Delegated attendance for another employee is permitted ONLY for explicitly scoped QR kiosk
 *   delegation by SUPER_ADMIN / HR_ADMIN / DEPARTMENT_ADMIN within authorized department scope.
 */
export async function verifyAttendanceEmployeeIdentity(
  employeeId: string,
  actor: AuthenticatedContext,
  options?: { allowKioskDelegation?: boolean; sessionDepartmentId?: string; sessionOfficeId?: string }
): Promise<{ ok: boolean; error?: string; employeeDepartmentId?: string }> {
  if (employeeIdentityVerifierTestHook) {
    return employeeIdentityVerifierTestHook(employeeId, actor, options);
  }
  if (!employeeId || !/^[a-zA-Z0-9_\-]{1,128}$/.test(employeeId)) {
    return { ok: false, error: 'Invalid employee identifier' };
  }
  if (!actor.departmentId || actor.departmentId === 'UNASSIGNED' || actor.status !== 'ACTIVE') {
    return { ok: false, error: 'Active assigned LHSE department required before recording attendance' };
  }
  if (employeeId === actor.uid) {
    return { ok: true, employeeDepartmentId: actor.departmentId };
  }
  if (!actor.idToken) {
    return { ok: false, error: 'Employee identity cannot be verified without caller token' };
  }
  const cfg = getServerFirebaseConfig();
  if (!cfg.projectId) {
    return { ok: false, error: 'Firebase configuration unavailable for employee identity verification' };
  }
  const docBase = `projects/${cfg.projectId}/databases/${cfg.databaseId}/documents`;
  const url = `https://firestore.googleapis.com/v1/${docBase}/employees/${encodeURIComponent(employeeId)}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3500);
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { Authorization: `Bearer ${actor.idToken}` },
      signal: controller.signal
    });
    if (!res.ok) {
      return { ok: false, error: 'Cannot verify target employee record for attendance check-in' };
    }
    const json = (await res.json()) as { fields?: Record<string, any> };
    const f = decodeFirestoreDocumentFields(json.fields);
    const empStatus = String(f.employmentStatus || f.status || 'ACTIVE').trim().toUpperCase();
    const accountStatus = String(f.accountStatus || 'ACTIVE').trim().toUpperCase();
    if (INACTIVE_EMPLOYMENT_STATUSES.has(empStatus) || INACTIVE_EMPLOYMENT_STATUSES.has(accountStatus)) {
      return { ok: false, error: 'Target employee record is not active for attendance recording' };
    }

    const empDept = typeof f.departmentId === 'string' ? f.departmentId.trim() : '';
    if (!empDept || empDept === 'UNASSIGNED') {
      return { ok: false, error: 'Target employee does not have an assigned LHSE department' };
    }

    const linkedUid = typeof f.linkedUserId === 'string' ? f.linkedUserId.trim() : '';
    const empEmail = typeof f.email === 'string' ? f.email.trim().toLowerCase() : '';
    const actorEmail = (actor.email || '').trim().toLowerCase();
    const isOwner =
      (linkedUid && linkedUid === actor.uid) ||
      (empEmail && actorEmail && empEmail === actorEmail);

    if (isOwner) {
      const ownerDeptMatches =
        empDept === actor.departmentId ||
        actor.departmentScopes.includes(empDept) ||
        ['SUPER_ADMIN', 'HR_ADMIN'].includes(actor.roleTemplate);
      if (!ownerDeptMatches) {
        return { ok: false, error: 'Linked employee department does not match active account scope' };
      }
      return { ok: true, employeeDepartmentId: empDept };
    }

    // Delegated recording for another employee is strictly restricted to explicit QR kiosk delegation
    const canDelegateKiosk =
      Boolean(options?.allowKioskDelegation) &&
      ['SUPER_ADMIN', 'HR_ADMIN', 'DEPARTMENT_ADMIN'].includes(actor.roleTemplate) &&
      authorizeDepartment(empDept, actor);

    if (!canDelegateKiosk) {
      return { ok: false, error: 'Employee identity mismatch: cannot record attendance for another employee' };
    }
    if (
      options?.sessionDepartmentId &&
      options.sessionOfficeId !== 'VTE-HQ' &&
      empDept !== options.sessionDepartmentId
    ) {
      return { ok: false, error: 'Delegated employee department does not match QR kiosk department scope' };
    }
    return { ok: true, employeeDepartmentId: empDept };
  } catch {
    return { ok: false, error: 'Unable to verify employee identity for attendance check-in' };
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * V3.2.1 / V3.2.2 (322-02): Authoritative Asia/Vientiane (UTC+7) YYYY-MM-DD work date derivation.
 * Prevents midnight UTC vs Vientiane (+7h) date drift on attendance records.
 */
export function formatVientianeWorkDate(nowMs: number = Date.now()): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Vientiane',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  });
  return formatter.format(new Date(nowMs));
}

function toSafeAttendanceDocId(rawKey: string): string {
  const clean = rawKey.replace(/[^a-zA-Z0-9_\-]/g, '_');
  if (clean.length <= 116) {
    return `att-${clean}`;
  }
  const suffix = crypto.createHash('sha256').update(rawKey).digest('hex').slice(0, 12);
  return `att-${clean.slice(0, 103)}_${suffix}`;
}

/**
 * V3.2.2 (322-02): Canonical daily attendance ID shared across verified WEB, QR, and verified GPS check-in/out.
 * Guarantees at most one verified CHECK_IN and one verified CHECK_OUT per employee per Asia/Vientiane day.
 */
export function buildCanonicalDailyAttendanceId(
  employeeId: string,
  workDate: string,
  eventType: 'CHECK_IN' | 'CHECK_OUT'
): string {
  return toSafeAttendanceDocId(`daily_${employeeId}_${workDate}_${eventType}`);
}

function pruneExpiredSessions(nowMs: number): void {
  for (const [id, session] of issuedSessions.entries()) {
    const expMs = Date.parse(session.expiresAt);
    if (!Number.isFinite(expMs) || expMs + 5 * 60_000 < nowMs) {
      issuedSessions.delete(id);
    }
  }
  for (const [key, expMs] of consumedNonces.entries()) {
    if (expMs + 10 * 60_000 < nowMs) {
      consumedNonces.delete(key);
    }
  }
  if (issuedSessions.size > MAX_ACTIVE_SESSIONS) {
    const overflow = issuedSessions.size - MAX_ACTIVE_SESSIONS;
    let removed = 0;
    for (const key of issuedSessions.keys()) {
      issuedSessions.delete(key);
      removed += 1;
      if (removed >= overflow) break;
    }
  }
}

// =========================================================================
// FIRESTORE REST DURABLE ADAPTER (NO ADMIN IAM REQUIRED — USES CALLER TOKEN)
// =========================================================================
const firestoreDurableAdapter: DurableQrStoreAdapter = {
  async createSession(session, idToken) {
    if (!idToken) return { ok: false, error: 'Missing caller ID token' };
    const cfg = getServerFirebaseConfig();
    if (!cfg.projectId) return { ok: false, error: 'Firebase project configuration missing' };
    const docBase = `projects/${cfg.projectId}/databases/${cfg.databaseId}/documents`;
    const url = `https://firestore.googleapis.com/v1/${docBase}/qr_sessions?documentId=${encodeURIComponent(session.id)}`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4000);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          fields: encodeFirestoreFields({
            id: session.id,
            organizationId: 'LHSE',
            departmentId: session.departmentId,
            officeId: session.officeId,
            nonce: session.nonce,
            expiresAt: session.expiresAt,
            signature: session.signature,
            status: 'ACTIVE',
            createdAt: session.createdAt,
            createdBy: session.createdBy
          })
        }),
        signal: controller.signal
      });
      if (!res.ok) {
        return { ok: false, error: `Firestore QR persist failed (HTTP ${res.status})` };
      }
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Firestore QR persist error' };
    } finally {
      clearTimeout(timeout);
    }
  },

  async getSession(sessionId, idToken) {
    if (!idToken) return { status: 'UNAVAILABLE', error: 'Missing caller ID token' };
    const cfg = getServerFirebaseConfig();
    if (!cfg.projectId) return { status: 'UNAVAILABLE', error: 'Firebase project configuration missing' };
    const docBase = `projects/${cfg.projectId}/databases/${cfg.databaseId}/documents`;
    const url = `https://firestore.googleapis.com/v1/${docBase}/qr_sessions/${encodeURIComponent(sessionId)}`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4000);
    try {
      const res = await fetch(url, {
        method: 'GET',
        headers: { Authorization: `Bearer ${idToken}` },
        signal: controller.signal
      });
      if (res.status === 404) return { status: 'NOT_FOUND' };
      if (!res.ok) return { status: 'UNAVAILABLE', error: `Firestore QR read failed (HTTP ${res.status})` };
      const json = (await res.json()) as {
        fields?: Record<string, any>;
        updateTime?: string;
      };
      const f = decodeFirestoreDocumentFields(json.fields);
      if (
        typeof f.departmentId !== 'string' ||
        typeof f.officeId !== 'string' ||
        typeof f.nonce !== 'string' ||
        typeof f.expiresAt !== 'string' ||
        typeof f.signature !== 'string' ||
        typeof f.status !== 'string'
      ) {
        return { status: 'UNAVAILABLE', error: 'Malformed QR session document in Firestore' };
      }
      return {
        status: 'FOUND',
        doc: {
          id: sessionId,
          organizationId: String(f.organizationId || 'LHSE'),
          departmentId: f.departmentId,
          officeId: f.officeId,
          nonce: f.nonce,
          expiresAt: f.expiresAt,
          signature: f.signature,
          status: f.status as 'ACTIVE' | 'CONSUMED' | 'EXPIRED',
          createdAt: String(f.createdAt || ''),
          createdBy: String(f.createdBy || ''),
          consumedAt: typeof f.consumedAt === 'string' ? f.consumedAt : undefined,
          consumedByUid: typeof f.consumedByUid === 'string' ? f.consumedByUid : undefined,
          updateTime: json.updateTime
        }
      };
    } catch (err) {
      return { status: 'UNAVAILABLE', error: err instanceof Error ? err.message : 'Firestore QR read error' };
    } finally {
      clearTimeout(timeout);
    }
  },

  async consumeSession({ sessionId, consumedAt, consumedByUid, updateTime, idToken }) {
    if (!idToken) return { status: 'UNAVAILABLE', error: 'Missing caller ID token' };
    if (!updateTime) {
      return { status: 'CONFLICT', error: 'QR session updateTime precondition is required for atomic consumption' };
    }
    const cfg = getServerFirebaseConfig();
    if (!cfg.projectId) return { status: 'UNAVAILABLE', error: 'Firebase project configuration missing' };
    const docBase = `projects/${cfg.projectId}/databases/${cfg.databaseId}/documents`;
    const commitUrl = `https://firestore.googleapis.com/v1/${docBase}:commit`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4000);
    try {
      const res = await fetch(commitUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          writes: [
            {
              update: {
                name: `${docBase}/qr_sessions/${sessionId}`,
                fields: encodeFirestoreFields({
                  status: 'CONSUMED',
                  consumedAt,
                  consumedByUid,
                  updatedAt: consumedAt
                })
              },
              updateMask: {
                fieldPaths: ['status', 'consumedAt', 'consumedByUid', 'updatedAt']
              },
              currentDocument: { updateTime }
            }
          ]
        }),
        signal: controller.signal
      });
      if (res.status === 409 || res.status === 400) {
        return { status: 'CONFLICT', error: 'QR session was already consumed concurrently' };
      }
      if (res.status === 403) {
        return { status: 'CONFLICT', error: 'QR session cannot be consumed (already used or denied by rules)' };
      }
      if (!res.ok) {
        return { status: 'UNAVAILABLE', error: `Firestore QR consume failed (HTTP ${res.status})` };
      }
      return { status: 'CONSUMED' };
    } catch (err) {
      return { status: 'UNAVAILABLE', error: err instanceof Error ? err.message : 'Firestore QR consume error' };
    } finally {
      clearTimeout(timeout);
    }
  },

  async consumeAndRecordAttendance({
    sessionId,
    consumedAt,
    consumedByUid,
    updateTime,
    attendanceDocId,
    attendanceFields,
    auditLogId,
    auditFields,
    idToken
  }) {
    if (!idToken) return { status: 'UNAVAILABLE', error: 'Missing caller ID token' };
    if (!updateTime) {
      return { status: 'CONFLICT', error: 'QR session updateTime precondition is required for atomic attendance commit' };
    }
    const cfg = getServerFirebaseConfig();
    if (!cfg.projectId) return { status: 'UNAVAILABLE', error: 'Firebase project configuration missing' };
    const docBase = `projects/${cfg.projectId}/databases/${cfg.databaseId}/documents`;
    const commitUrl = `https://firestore.googleapis.com/v1/${docBase}:commit`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    try {
      const res = await fetch(commitUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          writes: [
            {
              update: {
                name: `${docBase}/qr_sessions/${sessionId}`,
                fields: encodeFirestoreFields({
                  status: 'CONSUMED',
                  consumedAt,
                  consumedByUid,
                  updatedAt: consumedAt
                })
              },
              updateMask: {
                fieldPaths: ['status', 'consumedAt', 'consumedByUid', 'updatedAt']
              },
              currentDocument: { updateTime }
            },
            {
              update: {
                name: `${docBase}/attendance_events/${attendanceDocId}`,
                fields: encodeFirestoreFields(attendanceFields)
              },
              currentDocument: { exists: false }
            },
            {
              update: {
                name: `${docBase}/audit_logs/${auditLogId}`,
                fields: encodeFirestoreFields(auditFields)
              },
              currentDocument: { exists: false }
            }
          ]
        }),
        signal: controller.signal
      });
      if (res.status === 409 || res.status === 400) {
        const txt = await res.text().catch(() => '');
        if (txt.includes('ALREADY_EXISTS') && txt.includes('attendance_events')) {
          return { status: 'DUPLICATE', error: 'QR attendance event already recorded for this work date' };
        }
        return { status: 'CONFLICT', error: 'QR session was already consumed concurrently' };
      }
      if (res.status === 401 || res.status === 403) {
        return { status: 'FORBIDDEN', error: 'Firestore security rules denied atomic QR attendance commit' };
      }
      if (!res.ok) {
        return { status: 'UNAVAILABLE', error: `Firestore atomic QR commit failed (HTTP ${res.status})` };
      }
      return { status: 'COMMITTED' };
    } catch (err) {
      return { status: 'UNAVAILABLE', error: err instanceof Error ? err.message : 'Firestore atomic QR commit error' };
    } finally {
      clearTimeout(timeout);
    }
  }
};

function getDurableAdapter(): DurableQrStoreAdapter {
  return durableStoreTestHook || firestoreDurableAdapter;
}

export function issueAtomicQrSession(params: {
  departmentId: string;
  officeId?: string;
  ttlMinutes?: number;
  createdBy: string;
  nowMs?: number;
}): IssuedQrSession {
  const nowMs = params.nowMs ?? Date.now();
  pruneExpiredSessions(nowMs);

  const ttlMinutes = Math.min(15, Math.max(1, Math.round(params.ttlMinutes ?? 5)));
  const id = `qr-${crypto.randomUUID().slice(0, 12)}`;
  const nonce = crypto.randomBytes(32).toString('hex');
  const createdAt = new Date(nowMs).toISOString();
  const expiresAt = new Date(nowMs + ttlMinutes * 60_000).toISOString();
  const officeId = (params.officeId || 'VTE-HQ').slice(0, 64);
  const signature = signQrPayload(id, params.departmentId, nonce, expiresAt);

  const session: IssuedQrSession = {
    id,
    departmentId: params.departmentId,
    officeId,
    nonce,
    expiresAt,
    signature,
    createdAt,
    createdBy: params.createdBy
  };

  issuedSessions.set(id, session);
  recordSecurityEvent({
    category: 'QR',
    action: 'QR_SESSION_ISSUED',
    outcome: 'ALLOWED',
    actorUid: params.createdBy,
    departmentId: params.departmentId,
    targetId: id,
    detail: `Issued one-time QR session ${id} (${officeId}, TTL ${ttlMinutes}m)`
  });

  return { ...session };
}

/**
 * V3.2.1 (V321-005): Issues a signed QR session and persists it durably to Firestore `qr_sessions/{id}`.
 * In production (NODE_ENV === 'production'), durable persistence is MANDATORY — if persistence fails,
 * the in-memory entry is rolled back and QrStoreUnavailableError (HTTP 503) is thrown (fail-closed).
 */
export async function issueDurableQrSession(params: {
  departmentId: string;
  officeId?: string;
  ttlMinutes?: number;
  actor: AuthenticatedContext;
  nowMs?: number;
}): Promise<IssuedQrSession> {
  const isProduction = process.env.NODE_ENV === 'production';
  const session = issueAtomicQrSession({
    departmentId: params.departmentId,
    officeId: params.officeId,
    ttlMinutes: params.ttlMinutes,
    createdBy: params.actor.uid,
    nowMs: params.nowMs
  });

  if (durableStoreTestHook || params.actor.idToken || isProduction) {
    const persist = await getDurableAdapter().createSession(session, params.actor.idToken);
    session.durablePersisted = persist.ok;
    if (!persist.ok) {
      recordSecurityEvent({
        category: 'QR',
        action: isProduction ? 'QR_SESSION_DURABLE_PERSIST_FAILED' : 'QR_SESSION_DURABLE_PERSIST_WARN',
        outcome: isProduction ? 'FAILED' : 'DENIED',
        actorUid: params.actor.uid,
        departmentId: params.departmentId,
        targetId: session.id,
        reasonCode: 'QR_STORE_UNAVAILABLE',
        detail: `Firestore durable persist failed for ${session.id}: ${persist.error}`
      });
      if (isProduction) {
        issuedSessions.delete(session.id);
        throw new QrStoreUnavailableError(
          `Durable QR session persistence required in production: ${persist.error || 'store unavailable'}`
        );
      }
    }
  }

  return session;
}

/**
 * Atomic, one-time verification with cryptographic HMAC-SHA256 validation,
 * strict expiry check, server session registry match, and replay rejection.
 */
export function verifyAndConsumeQrSession(params: {
  id: string;
  departmentId: string;
  nonce: string;
  expiresAt: string;
  signature: string;
  actorUid: string;
  nowMs?: number;
}): QrVerificationResult {
  const nowMs = params.nowMs ?? Date.now();
  const serverTimestampUtc = new Date(nowMs).toISOString();
  const workDate = formatVientianeWorkDate(nowMs);
  pruneExpiredSessions(nowMs);

  const expMs = Date.parse(params.expiresAt);
  if (!Number.isFinite(expMs) || nowMs > expMs) {
    recordSecurityEvent({
      category: 'QR',
      action: 'QR_VERIFY_EXPIRED',
      outcome: 'DENIED',
      actorUid: params.actorUid,
      departmentId: params.departmentId,
      targetId: params.id,
      reasonCode: 'QR_EXPIRED',
      detail: `Rejected expired QR session ${params.id}`
    });
    return {
      valid: false,
      code: 'QR_EXPIRED',
      error: 'QR session expired',
      serverTimestampUtc,
      workDate
    };
  }

  let signatureOk = false;
  try {
    signatureOk = verifyQrSignature(
      params.id,
      params.departmentId,
      params.nonce,
      params.expiresAt,
      params.signature
    );
  } catch (err) {
    if (err instanceof QrSecretConfigurationError) {
      return {
        valid: false,
        code: 'QR_SECRET_NOT_CONFIGURED',
        error: err.message,
        serverTimestampUtc,
        workDate
      };
    }
    throw err;
  }

  if (!signatureOk) {
    recordSecurityEvent({
      category: 'QR',
      action: 'QR_VERIFY_INVALID_SIGNATURE',
      outcome: 'DENIED',
      actorUid: params.actorUid,
      departmentId: params.departmentId,
      targetId: params.id,
      reasonCode: 'QR_INVALID_SIGNATURE',
      detail: `Invalid HMAC-SHA256 signature for QR session ${params.id}`
    });
    return {
      valid: false,
      code: 'QR_INVALID_SIGNATURE',
      error: 'Invalid QR signature',
      serverTimestampUtc,
      workDate
    };
  }

  const nonceKey = `${params.id}:${params.nonce}`;
  const stored = issuedSessions.get(params.id);

  // Replay guard: check both consumed nonces set and session consumption flag atomically
  if (consumedNonces.has(nonceKey) || stored?.consumedAt) {
    recordSecurityEvent({
      category: 'QR',
      action: 'QR_REPLAY_DETECTED',
      outcome: 'BLOCKED',
      actorUid: params.actorUid,
      departmentId: params.departmentId,
      targetId: params.id,
      reasonCode: 'QR_REPLAY_DETECTED',
      detail: `Replay attempt blocked on already-consumed QR session ${params.id}`
    });
    return {
      valid: false,
      code: 'QR_REPLAY_DETECTED',
      error: 'QR session already consumed (replay blocked)',
      serverTimestampUtc,
      workDate
    };
  }

  if (!stored || stored.nonce !== params.nonce || stored.departmentId !== params.departmentId) {
    recordSecurityEvent({
      category: 'QR',
      action: 'QR_SESSION_UNKNOWN',
      outcome: 'DENIED',
      actorUid: params.actorUid,
      departmentId: params.departmentId,
      targetId: params.id,
      reasonCode: 'QR_SESSION_UNKNOWN',
      detail: `Unregistered or mismatched QR session ${params.id}`
    });
    return {
      valid: false,
      code: 'QR_SESSION_UNKNOWN',
      error: 'QR session not recognized by server',
      serverTimestampUtc,
      workDate
    };
  }

  // Atomic one-time consumption (synchronous critical section in single-threaded Node event loop)
  stored.consumedAt = serverTimestampUtc;
  stored.consumedByUid = params.actorUid;
  consumedNonces.set(nonceKey, expMs);

  recordSecurityEvent({
    category: 'QR',
    action: 'QR_SESSION_CONSUMED',
    outcome: 'ALLOWED',
    actorUid: params.actorUid,
    departmentId: params.departmentId,
    targetId: params.id,
    detail: `Consumed one-time QR session ${params.id} (${stored.officeId})`
  });

  return {
    valid: true,
    code: 'VERIFIED',
    serverTimestampUtc,
    workDate,
    consumedAt: serverTimestampUtc
  };
}

function isActorEligibleForQrDepartment(
  sessionDepartmentId: string,
  sessionOfficeId: string,
  actor: AuthenticatedContext
): boolean {
  if (actor.status !== 'ACTIVE' || !actor.departmentId || actor.departmentId === 'UNASSIGNED') {
    return false;
  }
  if (sessionOfficeId === 'VTE-HQ') {
    return true;
  }
  if (authorizeDepartment(sessionDepartmentId, actor)) {
    return true;
  }
  return (
    actor.departmentId === sessionDepartmentId ||
    actor.departmentScopes.includes(sessionDepartmentId)
  );
}

/**
 * V3.2.1 (V321-005): Durable verification & one-time consumption backed by Firestore `qr_sessions`.
 * In production (NODE_ENV === 'production'), NEVER falls back to in-memory `issuedSessions` when
 * the durable store is unavailable or returns NOT_FOUND.
 */
export async function verifyAndConsumeDurableQrSession(params: {
  id: string;
  departmentId: string;
  nonce: string;
  expiresAt: string;
  signature: string;
  actor: AuthenticatedContext;
  nowMs?: number;
}): Promise<QrVerificationResult> {
  const nowMs = params.nowMs ?? Date.now();
  const serverTimestampUtc = new Date(nowMs).toISOString();
  const workDate = formatVientianeWorkDate(nowMs);
  const isProduction = process.env.NODE_ENV === 'production';
  pruneExpiredSessions(nowMs);

  const expMs = Date.parse(params.expiresAt);
  if (!Number.isFinite(expMs) || nowMs > expMs) {
    return {
      valid: false,
      code: 'QR_EXPIRED',
      error: 'QR session expired',
      serverTimestampUtc,
      workDate
    };
  }

  let signatureOk = false;
  try {
    signatureOk = verifyQrSignature(
      params.id,
      params.departmentId,
      params.nonce,
      params.expiresAt,
      params.signature
    );
  } catch (err) {
    if (err instanceof QrSecretConfigurationError) {
      return {
        valid: false,
        code: 'QR_SECRET_NOT_CONFIGURED',
        error: err.message,
        serverTimestampUtc,
        workDate
      };
    }
    throw err;
  }

  if (!signatureOk) {
    recordSecurityEvent({
      category: 'QR',
      action: 'QR_VERIFY_INVALID_SIGNATURE',
      outcome: 'DENIED',
      actorUid: params.actor.uid,
      departmentId: params.departmentId,
      targetId: params.id,
      reasonCode: 'QR_INVALID_SIGNATURE',
      detail: `Invalid HMAC-SHA256 signature for QR session ${params.id}`
    });
    return {
      valid: false,
      code: 'QR_INVALID_SIGNATURE',
      error: 'Invalid QR signature',
      serverTimestampUtc,
      workDate
    };
  }

  const nonceKey = `${params.id}:${params.nonce}`;
  const inMemory = issuedSessions.get(params.id);

  // Fast local replay reject before hitting Firestore
  if (consumedNonces.has(nonceKey) || inMemory?.consumedAt) {
    recordSecurityEvent({
      category: 'QR',
      action: 'QR_REPLAY_DETECTED',
      outcome: 'BLOCKED',
      actorUid: params.actor.uid,
      departmentId: params.departmentId,
      targetId: params.id,
      reasonCode: 'QR_REPLAY_DETECTED',
      detail: `Replay attempt blocked on already-consumed QR session ${params.id}`
    });
    return {
      valid: false,
      code: 'QR_REPLAY_DETECTED',
      error: 'QR session already consumed (replay blocked)',
      serverTimestampUtc,
      workDate
    };
  }

  // Check durable Firestore store when available (mandatory in production!)
  if (durableStoreTestHook || params.actor.idToken || isProduction) {
    const adapter = getDurableAdapter();
    const lookup = await adapter.getSession(params.id, params.actor.idToken);

    if (lookup.status === 'FOUND' && lookup.doc) {
      const doc = lookup.doc;
      if (doc.status !== 'ACTIVE' || doc.consumedAt) {
        consumedNonces.set(nonceKey, expMs);
        recordSecurityEvent({
          category: 'QR',
          action: 'QR_REPLAY_DETECTED',
          outcome: 'BLOCKED',
          actorUid: params.actor.uid,
          departmentId: params.departmentId,
          targetId: params.id,
          reasonCode: 'QR_REPLAY_DETECTED',
          detail: `Durable Firestore replay attempt blocked on QR session ${params.id}`
        });
        return {
          valid: false,
          code: 'QR_REPLAY_DETECTED',
          error: 'QR session already consumed (replay blocked)',
          serverTimestampUtc,
          workDate
        };
      }

      if (
        doc.nonce !== params.nonce ||
        doc.departmentId !== params.departmentId ||
        doc.signature !== params.signature ||
        doc.expiresAt !== params.expiresAt
      ) {
        return {
          valid: false,
          code: 'QR_SESSION_UNKNOWN',
          error: 'QR token payload does not match persisted session',
          serverTimestampUtc,
          workDate
        };
      }

      const eligible = isActorEligibleForQrDepartment(doc.departmentId, doc.officeId, params.actor);
      if (!eligible) {
        recordSecurityEvent({
          category: 'QR',
          action: 'QR_DEPARTMENT_MISMATCH',
          outcome: 'DENIED',
          actorUid: params.actor.uid,
          departmentId: params.actor.departmentId,
          targetId: params.id,
          reasonCode: 'QR_DEPARTMENT_MISMATCH',
          detail: `Actor (${params.actor.departmentId}) attempted QR verify for restricted department ${doc.departmentId} (${doc.officeId})`
        });
        return {
          valid: false,
          code: 'QR_DEPARTMENT_MISMATCH',
          error: `Actor is not eligible to check in using department ${doc.departmentId} QR kiosk`,
          serverTimestampUtc,
          workDate
        };
      }

      const consumed = await adapter.consumeSession({
        sessionId: params.id,
        consumedAt: serverTimestampUtc,
        consumedByUid: params.actor.uid,
        updateTime: doc.updateTime,
        idToken: params.actor.idToken
      });

      if (consumed.status === 'CONFLICT') {
        consumedNonces.set(nonceKey, expMs);
        return {
          valid: false,
          code: 'QR_REPLAY_DETECTED',
          error: 'QR session already consumed concurrently (replay blocked)',
          serverTimestampUtc,
          workDate
        };
      }
      if (consumed.status === 'UNAVAILABLE') {
        return {
          valid: false,
          code: 'QR_STORE_UNAVAILABLE',
          error: consumed.error || 'Unable to commit durable QR session consumption',
          serverTimestampUtc,
          workDate
        };
      }

      if (inMemory) {
        inMemory.consumedAt = serverTimestampUtc;
        inMemory.consumedByUid = params.actor.uid;
      }
      consumedNonces.set(nonceKey, expMs);

      recordSecurityEvent({
        category: 'QR',
        action: 'QR_SESSION_CONSUMED',
        outcome: 'ALLOWED',
        actorUid: params.actor.uid,
        departmentId: doc.departmentId,
        targetId: params.id,
        detail: `Durably consumed one-time QR session ${params.id} (${doc.officeId})`
      });

      return {
        valid: true,
        code: 'VERIFIED',
        serverTimestampUtc,
        workDate,
        consumedAt: serverTimestampUtc,
        durableVerified: true
      };
    }

    // V3.2.1 (V321-005): Fail-closed in production — never fall back to process memory!
    if (lookup.status === 'UNAVAILABLE') {
      if (isProduction || !inMemory) {
        return {
          valid: false,
          code: 'QR_STORE_UNAVAILABLE',
          error: lookup.error || 'Durable QR session store unavailable',
          serverTimestampUtc,
          workDate
        };
      }
    }
    if (lookup.status === 'NOT_FOUND' && isProduction) {
      return {
        valid: false,
        code: 'QR_SESSION_UNKNOWN',
        error: 'QR session not found in durable store',
        serverTimestampUtc,
        workDate
      };
    }
  }

  // Non-production dev/test fallback ONLY when session was issued in this process
  if (inMemory) {
    const eligible = isActorEligibleForQrDepartment(inMemory.departmentId, inMemory.officeId, params.actor);
    if (!eligible) {
      recordSecurityEvent({
        category: 'QR',
        action: 'QR_DEPARTMENT_MISMATCH',
        outcome: 'DENIED',
        actorUid: params.actor.uid,
        departmentId: params.actor.departmentId,
        targetId: params.id,
        reasonCode: 'QR_DEPARTMENT_MISMATCH',
        detail: `Actor (${params.actor.departmentId}) attempted QR verify for restricted department ${inMemory.departmentId} (${inMemory.officeId})`
      });
      return {
        valid: false,
        code: 'QR_DEPARTMENT_MISMATCH',
        error: `Actor is not eligible to check in using department ${inMemory.departmentId} QR kiosk`,
        serverTimestampUtc,
        workDate
      };
    }
  }

  return verifyAndConsumeQrSession({
    id: params.id,
    departmentId: params.departmentId,
    nonce: params.nonce,
    expiresAt: params.expiresAt,
    signature: params.signature,
    actorUid: params.actor.uid,
    nowMs
  });
}

/**
 * V3.2.1 (V321-003): Atomic server-side QR check-in.
 * Verifies HMAC signature, expiry, and department eligibility, then commits
 * qr_sessions (ACTIVE -> CONSUMED) + attendance_events (new) + audit_logs (new)
 * in ONE atomic Firestore `:commit` transaction (coupled with firestore.rules getAfter()).
 * If attendance_events commit fails (e.g., duplicate check-in), the QR session is NOT consumed.
 */
export async function verifyAndCommitAtomicQrAttendance(params: {
  id: string;
  departmentId: string;
  nonce: string;
  expiresAt: string;
  signature: string;
  employeeId: string;
  eventType: 'CHECK_IN' | 'CHECK_OUT';
  actor: AuthenticatedContext;
  allowKioskDelegation?: boolean;
  nowMs?: number;
}): Promise<QrVerificationResult> {
  const nowMs = params.nowMs ?? Date.now();
  const serverTimestampUtc = new Date(nowMs).toISOString();
  const workDate = formatVientianeWorkDate(nowMs);
  pruneExpiredSessions(nowMs);

  const expMs = Date.parse(params.expiresAt);
  if (!Number.isFinite(expMs) || nowMs > expMs) {
    return {
      valid: false,
      code: 'QR_EXPIRED',
      error: 'QR session expired',
      serverTimestampUtc,
      workDate
    };
  }

  let signatureOk = false;
  try {
    signatureOk = verifyQrSignature(
      params.id,
      params.departmentId,
      params.nonce,
      params.expiresAt,
      params.signature
    );
  } catch (err) {
    if (err instanceof QrSecretConfigurationError) {
      return {
        valid: false,
        code: 'QR_SECRET_NOT_CONFIGURED',
        error: err.message,
        serverTimestampUtc,
        workDate
      };
    }
    throw err;
  }

  if (!signatureOk) {
    return {
      valid: false,
      code: 'QR_INVALID_SIGNATURE',
      error: 'Invalid QR signature',
      serverTimestampUtc,
      workDate
    };
  }

  const nonceKey = `${params.id}:${params.nonce}`;
  const inMemory = issuedSessions.get(params.id);
  if (consumedNonces.has(nonceKey) || inMemory?.consumedAt) {
    return {
      valid: false,
      code: 'QR_REPLAY_DETECTED',
      error: 'QR session already consumed (replay blocked)',
      serverTimestampUtc,
      workDate
    };
  }

  const adapter = getDurableAdapter();
  const lookup = await adapter.getSession(params.id, params.actor.idToken);

  if (lookup.status === 'UNAVAILABLE') {
    return {
      valid: false,
      code: 'QR_STORE_UNAVAILABLE',
      error: lookup.error || 'Durable QR session store unavailable',
      serverTimestampUtc,
      workDate
    };
  }
  if (lookup.status !== 'FOUND' || !lookup.doc) {
    return {
      valid: false,
      code: 'QR_SESSION_UNKNOWN',
      error: 'QR session not found in durable store',
      serverTimestampUtc,
      workDate
    };
  }

  const doc = lookup.doc;
  if (doc.status !== 'ACTIVE' || doc.consumedAt) {
    consumedNonces.set(nonceKey, expMs);
    return {
      valid: false,
      code: 'QR_REPLAY_DETECTED',
      error: 'QR session already consumed (replay blocked)',
      serverTimestampUtc,
      workDate
    };
  }

  if (
    doc.nonce !== params.nonce ||
    doc.departmentId !== params.departmentId ||
    doc.signature !== params.signature ||
    doc.expiresAt !== params.expiresAt
  ) {
    return {
      valid: false,
      code: 'QR_SESSION_UNKNOWN',
      error: 'QR token payload does not match persisted session',
      serverTimestampUtc,
      workDate
    };
  }

  if (!isActorEligibleForQrDepartment(doc.departmentId, doc.officeId, params.actor)) {
    return {
      valid: false,
      code: 'QR_DEPARTMENT_MISMATCH',
      error: `Actor is not eligible to check in using department ${doc.departmentId} QR kiosk`,
      serverTimestampUtc,
      workDate
    };
  }

  const identityCheck = await verifyAttendanceEmployeeIdentity(params.employeeId, params.actor, {
    allowKioskDelegation: Boolean(params.allowKioskDelegation),
    sessionDepartmentId: doc.departmentId,
    sessionOfficeId: doc.officeId
  });
  if (!identityCheck.ok) {
    recordSecurityEvent({
      category: 'QR',
      action: 'QR_EMPLOYEE_IDENTITY_MISMATCH',
      outcome: 'BLOCKED',
      actorUid: params.actor.uid,
      departmentId: params.actor.departmentId,
      targetId: params.employeeId,
      reasonCode: 'EMPLOYEE_IDENTITY_MISMATCH',
      detail: `Blocked QR check-in for unauthorized employeeId ${params.employeeId}`
    });
    return {
      valid: false,
      code: 'EMPLOYEE_IDENTITY_MISMATCH',
      error: identityCheck.error || 'Employee identity mismatch',
      serverTimestampUtc,
      workDate
    };
  }

  const safeDeptId =
    identityCheck.employeeDepartmentId ||
    (params.actor.departmentId && params.actor.departmentId !== 'UNASSIGNED'
      ? params.actor.departmentId
      : doc.departmentId);
  const idempotencyKey = `daily_${params.employeeId}_${workDate}_${params.eventType}`;
  const attendanceDocId = buildCanonicalDailyAttendanceId(params.employeeId, workDate, params.eventType);
  const auditLogId = `aud-qr-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;

  const attendanceFields: Record<string, unknown> = {
    id: attendanceDocId,
    organizationId: 'LHSE',
    departmentId: safeDeptId,
    employeeId: params.employeeId,
    eventType: params.eventType,
    sourceMethod: 'QR',
    eventTimestamp: serverTimestampUtc,
    workDate,
    attendanceStatus: 'PRESENT',
    qrSessionId: params.id,
    idempotencyKey,
    createdAt: serverTimestampUtc,
    createdBy: params.actor.uid
  };

  const auditFields: Record<string, unknown> = {
    id: auditLogId,
    organizationId: 'LHSE',
    departmentId: safeDeptId,
    actorUid: params.actor.uid,
    actorEmail: params.actor.email,
    actorRole: params.actor.roleTemplate,
    action: `QR_${params.eventType}`,
    resourceType: 'ATTENDANCE',
    resourceId: attendanceDocId,
    outcome: 'SUCCESS',
    detail: `Atomic QR ${params.eventType} (${doc.officeId}, ${workDate})`,
    createdAt: serverTimestampUtc,
    createdBy: params.actor.uid
  };

  const atomicCommitFn = adapter.consumeAndRecordAttendance || firestoreDurableAdapter.consumeAndRecordAttendance!;
  const commitRes = await atomicCommitFn({
    sessionId: params.id,
    consumedAt: serverTimestampUtc,
    consumedByUid: params.actor.uid,
    updateTime: doc.updateTime,
    attendanceDocId,
    attendanceFields,
    auditLogId,
    auditFields,
    idToken: params.actor.idToken
  });

  if (commitRes.status === 'CONFLICT') {
    consumedNonces.set(nonceKey, expMs);
    return {
      valid: false,
      code: 'QR_REPLAY_DETECTED',
      error: commitRes.error || 'QR session already consumed concurrently',
      serverTimestampUtc,
      workDate
    };
  }
  if (commitRes.status === 'DUPLICATE') {
    return {
      valid: false,
      code: 'ATTENDANCE_DUPLICATE',
      error: commitRes.error || `QR ${params.eventType} already recorded for ${workDate}`,
      serverTimestampUtc,
      workDate
    };
  }
  if (commitRes.status === 'FORBIDDEN') {
    return {
      valid: false,
      code: 'ATTENDANCE_COMMIT_FAILED',
      error: commitRes.error || 'Firestore rules denied atomic QR attendance commit',
      serverTimestampUtc,
      workDate
    };
  }
  if (commitRes.status === 'UNAVAILABLE') {
    return {
      valid: false,
      code: 'QR_STORE_UNAVAILABLE',
      error: commitRes.error || 'Unable to commit atomic QR attendance',
      serverTimestampUtc,
      workDate
    };
  }

  if (inMemory) {
    inMemory.consumedAt = serverTimestampUtc;
    inMemory.consumedByUid = params.actor.uid;
  }
  consumedNonces.set(nonceKey, expMs);

  recordSecurityEvent({
    category: 'QR',
    action: 'QR_ATOMIC_CHECKIN_COMMITTED',
    outcome: 'ALLOWED',
    actorUid: params.actor.uid,
    departmentId: safeDeptId,
    targetId: attendanceDocId,
    detail: `Atomically consumed QR ${params.id} and recorded ${params.eventType} for ${workDate}`
  });

  return {
    valid: true,
    code: 'VERIFIED',
    serverTimestampUtc,
    workDate,
    consumedAt: serverTimestampUtc,
    durableVerified: true,
    attendanceEventId: attendanceDocId,
    auditLogId
  };
}

/**
 * V3.2.1 (V321-003): Authoritative server-side atomic GPS attendance commit.
 * Uses server-computed geofence result, server UTC timestamp, and Asia/Vientiane workDate.
 * Never marks outside-fence, low-accuracy, or manual-provisional GPS check-ins as PRESENT.
 */
export async function commitAtomicGpsAttendance(params: {
  actor: AuthenticatedContext;
  employeeId: string;
  eventType: 'CHECK_IN' | 'CHECK_OUT';
  geofenceVerified: boolean;
  distanceMeters: number;
  officeCode: string;
  manualProvisional?: boolean;
  nowMs?: number;
}): Promise<AtomicAttendanceCommitResult> {
  const nowMs = params.nowMs ?? Date.now();
  const serverTimestampUtc = new Date(nowMs).toISOString();
  const workDate = formatVientianeWorkDate(nowMs);
  const effectiveVerified = !params.manualProvisional && Boolean(params.geofenceVerified);
  const attendanceStatus: 'PRESENT' | 'PENDING_REVIEW' = effectiveVerified ? 'PRESENT' : 'PENDING_REVIEW';
  const isProvisional = !effectiveVerified;

  if (!params.actor.idToken) {
    return {
      ok: false,
      statusCode: 403,
      code: 'ATTENDANCE_FORBIDDEN',
      error: 'Missing verified caller token for GPS attendance commit',
      serverTimestampUtc,
      workDate
    };
  }
  const cfg = getServerFirebaseConfig();
  if (!cfg.projectId) {
    return {
      ok: false,
      statusCode: 503,
      code: 'ATTENDANCE_STORE_UNAVAILABLE',
      error: 'Firebase configuration missing',
      serverTimestampUtc,
      workDate
    };
  }

  if (!params.actor.departmentId || params.actor.departmentId === 'UNASSIGNED') {
    return {
      ok: false,
      statusCode: 403,
      code: 'ATTENDANCE_FORBIDDEN',
      error: 'Assigned LHSE department required before recording GPS attendance',
      serverTimestampUtc,
      workDate
    };
  }

  const identityCheck = await verifyAttendanceEmployeeIdentity(params.employeeId, params.actor, {
    allowKioskDelegation: false
  });
  if (!identityCheck.ok) {
    recordSecurityEvent({
      category: 'GPS',
      action: 'GPS_EMPLOYEE_IDENTITY_MISMATCH',
      outcome: 'BLOCKED',
      actorUid: params.actor.uid,
      departmentId: params.actor.departmentId,
      targetId: params.employeeId,
      reasonCode: 'EMPLOYEE_IDENTITY_MISMATCH',
      detail: `Blocked GPS check-in for unauthorized employeeId ${params.employeeId}`
    });
    return {
      ok: false,
      statusCode: 403,
      code: 'EMPLOYEE_IDENTITY_MISMATCH',
      error: identityCheck.error || 'Employee identity mismatch',
      serverTimestampUtc,
      workDate
    };
  }

  const safeDeptId = identityCheck.employeeDepartmentId || params.actor.departmentId;
  const idempotencyKey = effectiveVerified
    ? `daily_${params.employeeId}_${workDate}_${params.eventType}`
    : `${params.employeeId}_${workDate}_GPS_PROVISIONAL_${params.eventType}`;
  const attendanceDocId = effectiveVerified
    ? buildCanonicalDailyAttendanceId(params.employeeId, workDate, params.eventType)
    : toSafeAttendanceDocId(idempotencyKey);
  const auditLogId = `aud-gps-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const docBase = `projects/${cfg.projectId}/databases/${cfg.databaseId}/documents`;

  const attendanceFields: Record<string, unknown> = {
    id: attendanceDocId,
    organizationId: 'LHSE',
    departmentId: safeDeptId,
    employeeId: params.employeeId,
    eventType: params.eventType,
    sourceMethod: 'GPS',
    eventTimestamp: serverTimestampUtc,
    workDate,
    attendanceStatus,
    isProvisional,
    geofenceVerified: effectiveVerified,
    geofenceDistanceMeters: params.distanceMeters,
    idempotencyKey,
    createdAt: serverTimestampUtc,
    createdBy: params.actor.uid
  };

  const auditFields: Record<string, unknown> = {
    id: auditLogId,
    organizationId: 'LHSE',
    departmentId: safeDeptId,
    actorUid: params.actor.uid,
    actorEmail: params.actor.email,
    actorRole: params.actor.roleTemplate,
    action: `GPS_${params.eventType}`,
    resourceType: 'ATTENDANCE',
    resourceId: attendanceDocId,
    outcome: 'SUCCESS',
    detail: `Server GPS ${params.eventType} (${params.officeCode}, ${params.distanceMeters}m, ${attendanceStatus}, ${workDate})`,
    createdAt: serverTimestampUtc,
    createdBy: params.actor.uid
  };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(`https://firestore.googleapis.com/v1/${docBase}:commit`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${params.actor.idToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        writes: [
          {
            update: {
              name: `${docBase}/attendance_events/${attendanceDocId}`,
              fields: encodeFirestoreFields(attendanceFields)
            },
            currentDocument: { exists: false }
          },
          {
            update: {
              name: `${docBase}/audit_logs/${auditLogId}`,
              fields: encodeFirestoreFields(auditFields)
            },
            currentDocument: { exists: false }
          }
        ]
      }),
      signal: controller.signal
    });

    if (res.status === 409 || res.status === 400) {
      const txt = await res.text().catch(() => '');
      if (txt.includes('ALREADY_EXISTS')) {
        return {
          ok: false,
          statusCode: 409,
          code: 'ATTENDANCE_DUPLICATE',
          error: `GPS ${effectiveVerified ? 'verified' : 'provisional'} ${params.eventType} already recorded for ${workDate}`,
          serverTimestampUtc,
          workDate
        };
      }
      return {
        ok: false,
        statusCode: 400,
        code: 'ATTENDANCE_FORBIDDEN',
        error: 'GPS attendance commit rejected',
        serverTimestampUtc,
        workDate
      };
    }
    if (res.status === 401 || res.status === 403) {
      return {
        ok: false,
        statusCode: 403,
        code: 'ATTENDANCE_FORBIDDEN',
        error: 'Firestore security rules denied GPS attendance commit',
        serverTimestampUtc,
        workDate
      };
    }
    if (!res.ok) {
      return {
        ok: false,
        statusCode: 503,
        code: 'ATTENDANCE_STORE_UNAVAILABLE',
        error: `Firestore GPS commit failed (HTTP ${res.status})`,
        serverTimestampUtc,
        workDate
      };
    }

    return {
      ok: true,
      statusCode: 200,
      code: 'COMMITTED',
      attendanceEventId: attendanceDocId,
      auditLogId,
      serverTimestampUtc,
      workDate,
      attendanceStatus,
      isProvisional
    };
  } catch (err) {
    return {
      ok: false,
      statusCode: 503,
      code: 'ATTENDANCE_STORE_UNAVAILABLE',
      error: err instanceof Error ? err.message : 'Firestore GPS commit error',
      serverTimestampUtc,
      workDate
    };
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * V3.2.2 (322-01 / 322-02): Server-authoritative atomic WEB check-in / check-out.
 * Uses server UTC timestamp, exact Asia/Vientiane (+07:00) workDate, verified active
 * linked employee & department, and canonical daily attendance ID shared with QR & verified GPS.
 */
export async function commitAtomicWebAttendance(params: {
  actor: AuthenticatedContext;
  employeeId: string;
  eventType: 'CHECK_IN' | 'CHECK_OUT';
  nowMs?: number;
}): Promise<AtomicAttendanceCommitResult> {
  const nowMs = params.nowMs ?? Date.now();
  const serverTimestampUtc = new Date(nowMs).toISOString();
  const workDate = formatVientianeWorkDate(nowMs);

  if (!params.actor.idToken) {
    return {
      ok: false,
      statusCode: 403,
      code: 'ATTENDANCE_FORBIDDEN',
      error: 'Missing verified caller token for web attendance commit',
      serverTimestampUtc,
      workDate
    };
  }
  const cfg = getServerFirebaseConfig();
  if (!cfg.projectId) {
    return {
      ok: false,
      statusCode: 503,
      code: 'ATTENDANCE_STORE_UNAVAILABLE',
      error: 'Firebase configuration missing',
      serverTimestampUtc,
      workDate
    };
  }
  if (!params.actor.departmentId || params.actor.departmentId === 'UNASSIGNED') {
    return {
      ok: false,
      statusCode: 403,
      code: 'ATTENDANCE_FORBIDDEN',
      error: 'Assigned LHSE department required before recording attendance',
      serverTimestampUtc,
      workDate
    };
  }

  const identityCheck = await verifyAttendanceEmployeeIdentity(params.employeeId, params.actor, {
    allowKioskDelegation: false
  });
  if (!identityCheck.ok) {
    recordSecurityEvent({
      category: 'AUTH',
      action: 'WEB_EMPLOYEE_IDENTITY_MISMATCH',
      outcome: 'BLOCKED',
      actorUid: params.actor.uid,
      departmentId: params.actor.departmentId,
      targetId: params.employeeId,
      reasonCode: 'EMPLOYEE_IDENTITY_MISMATCH',
      detail: `Blocked WEB attendance for unauthorized employeeId ${params.employeeId}`
    });
    return {
      ok: false,
      statusCode: 403,
      code: 'EMPLOYEE_IDENTITY_MISMATCH',
      error: identityCheck.error || 'Employee identity mismatch',
      serverTimestampUtc,
      workDate
    };
  }

  const safeDeptId = identityCheck.employeeDepartmentId || params.actor.departmentId;
  const idempotencyKey = `daily_${params.employeeId}_${workDate}_${params.eventType}`;
  const attendanceDocId = buildCanonicalDailyAttendanceId(params.employeeId, workDate, params.eventType);
  const auditLogId = `aud-web-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const docBase = `projects/${cfg.projectId}/databases/${cfg.databaseId}/documents`;

  const attendanceFields: Record<string, unknown> = {
    id: attendanceDocId,
    organizationId: 'LHSE',
    departmentId: safeDeptId,
    employeeId: params.employeeId,
    eventType: params.eventType,
    sourceMethod: 'WEB',
    eventTimestamp: serverTimestampUtc,
    workDate,
    attendanceStatus: 'PRESENT',
    idempotencyKey,
    createdAt: serverTimestampUtc,
    createdBy: params.actor.uid
  };

  const auditFields: Record<string, unknown> = {
    id: auditLogId,
    organizationId: 'LHSE',
    departmentId: safeDeptId,
    actorUid: params.actor.uid,
    actorEmail: params.actor.email,
    actorRole: params.actor.roleTemplate,
    action: `WEB_${params.eventType}`,
    resourceType: 'ATTENDANCE',
    resourceId: attendanceDocId,
    outcome: 'SUCCESS',
    detail: `Server WEB ${params.eventType} (${workDate})`,
    createdAt: serverTimestampUtc,
    createdBy: params.actor.uid
  };

  if (durableStoreTestHook?.recordAtomicAttendance) {
    const hookRes = await durableStoreTestHook.recordAtomicAttendance({
      attendanceDocId,
      attendanceFields,
      auditLogId,
      auditFields,
      idToken: params.actor.idToken
    });
    if (hookRes.status === 'COMMITTED') {
      return {
        ok: true,
        statusCode: 200,
        code: 'COMMITTED',
        attendanceEventId: attendanceDocId,
        auditLogId,
        serverTimestampUtc,
        workDate,
        attendanceStatus: 'PRESENT',
        isProvisional: false
      };
    }
    if (hookRes.status === 'DUPLICATE') {
      return {
        ok: false,
        statusCode: 409,
        code: 'ATTENDANCE_DUPLICATE',
        error: hookRes.error || `Attendance ${params.eventType} already recorded for ${workDate}`,
        serverTimestampUtc,
        workDate
      };
    }
    if (hookRes.status === 'FORBIDDEN') {
      return {
        ok: false,
        statusCode: 403,
        code: 'ATTENDANCE_FORBIDDEN',
        error: hookRes.error || 'Firestore security rules denied web attendance commit',
        serverTimestampUtc,
        workDate
      };
    }
    return {
      ok: false,
      statusCode: 503,
      code: 'ATTENDANCE_STORE_UNAVAILABLE',
      error: hookRes.error || 'Firestore web attendance commit unavailable',
      serverTimestampUtc,
      workDate
    };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(`https://firestore.googleapis.com/v1/${docBase}:commit`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${params.actor.idToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        writes: [
          {
            update: {
              name: `${docBase}/attendance_events/${attendanceDocId}`,
              fields: encodeFirestoreFields(attendanceFields)
            },
            currentDocument: { exists: false }
          },
          {
            update: {
              name: `${docBase}/audit_logs/${auditLogId}`,
              fields: encodeFirestoreFields(auditFields)
            },
            currentDocument: { exists: false }
          }
        ]
      }),
      signal: controller.signal
    });

    if (res.status === 409 || res.status === 400) {
      const txt = await res.text().catch(() => '');
      if (txt.includes('ALREADY_EXISTS')) {
        return {
          ok: false,
          statusCode: 409,
          code: 'ATTENDANCE_DUPLICATE',
          error: `Attendance ${params.eventType} already recorded for ${workDate}`,
          serverTimestampUtc,
          workDate
        };
      }
      return {
        ok: false,
        statusCode: 400,
        code: 'ATTENDANCE_FORBIDDEN',
        error: 'Web attendance commit rejected',
        serverTimestampUtc,
        workDate
      };
    }
    if (res.status === 401 || res.status === 403) {
      return {
        ok: false,
        statusCode: 403,
        code: 'ATTENDANCE_FORBIDDEN',
        error: 'Firestore security rules denied web attendance commit',
        serverTimestampUtc,
        workDate
      };
    }
    if (!res.ok) {
      return {
        ok: false,
        statusCode: 503,
        code: 'ATTENDANCE_STORE_UNAVAILABLE',
        error: `Firestore web attendance commit failed (HTTP ${res.status})`,
        serverTimestampUtc,
        workDate
      };
    }

    return {
      ok: true,
      statusCode: 200,
      code: 'COMMITTED',
      attendanceEventId: attendanceDocId,
      auditLogId,
      serverTimestampUtc,
      workDate,
      attendanceStatus: 'PRESENT',
      isProvisional: false
    };
  } catch (err) {
    return {
      ok: false,
      statusCode: 503,
      code: 'ATTENDANCE_STORE_UNAVAILABLE',
      error: err instanceof Error ? err.message : 'Firestore web attendance commit error',
      serverTimestampUtc,
      workDate
    };
  } finally {
    clearTimeout(timeout);
  }
}

export function resetQrSessionStoreForTest(): void {
  issuedSessions.clear();
  consumedNonces.clear();
  if (process.env.NODE_ENV === 'test' || process.env.VITEST) {
    durableStoreTestHook = null;
    employeeIdentityVerifierTestHook = null;
  }
}
