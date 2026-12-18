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
    | 'QR_STORE_UNAVAILABLE';
  error?: string;
  serverTimestampUtc: string;
  consumedAt?: string;
  durableVerified?: boolean;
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
}

const MAX_ACTIVE_SESSIONS = 2000;
const issuedSessions = new Map<string, IssuedQrSession>();
const consumedNonces = new Map<string, number>(); // key `${id}:${nonce}` -> expiresAtMs

let durableStoreTestHook: DurableQrStoreAdapter | null = null;

export function setQrDurableStoreTestHook(adapter: DurableQrStoreAdapter | null): void {
  if (process.env.NODE_ENV !== 'test' && !process.env.VITEST) {
    throw new Error('QR durable store test hooks are strictly disabled outside test environments');
  }
  durableStoreTestHook = adapter;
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
              currentDocument: updateTime ? { updateTime } : { exists: true }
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
 * V3.2 (V32-005): Issues a signed QR session and persists it durably to Firestore
 * `qr_sessions/{id}` when a verified caller token or durable store adapter is present.
 */
export async function issueDurableQrSession(params: {
  departmentId: string;
  officeId?: string;
  ttlMinutes?: number;
  actor: AuthenticatedContext;
  nowMs?: number;
}): Promise<IssuedQrSession> {
  const session = issueAtomicQrSession({
    departmentId: params.departmentId,
    officeId: params.officeId,
    ttlMinutes: params.ttlMinutes,
    createdBy: params.actor.uid,
    nowMs: params.nowMs
  });

  if (durableStoreTestHook || params.actor.idToken) {
    const persist = await getDurableAdapter().createSession(session, params.actor.idToken);
    session.durablePersisted = persist.ok;
    if (!persist.ok) {
      recordSecurityEvent({
        category: 'QR',
        action: 'QR_SESSION_DURABLE_PERSIST_WARN',
        outcome: 'DENIED',
        actorUid: params.actor.uid,
        departmentId: params.departmentId,
        targetId: session.id,
        detail: `Firestore durable persist skipped/failed for ${session.id}: ${persist.error}`
      });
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
      serverTimestampUtc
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
        serverTimestampUtc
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
      serverTimestampUtc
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
      serverTimestampUtc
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
      serverTimestampUtc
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
 * V3.2 (V32-005): Durable verification & one-time consumption backed by Firestore `qr_sessions`
 * + actor department/office eligibility validation so replay protection survives restarts.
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
  pruneExpiredSessions(nowMs);

  const expMs = Date.parse(params.expiresAt);
  if (!Number.isFinite(expMs) || nowMs > expMs) {
    return {
      valid: false,
      code: 'QR_EXPIRED',
      error: 'QR session expired',
      serverTimestampUtc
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
        serverTimestampUtc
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
      serverTimestampUtc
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
      serverTimestampUtc
    };
  }

  // Check durable Firestore store when available (survives server restarts & multi-instance scaling)
  if (durableStoreTestHook || params.actor.idToken) {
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
          serverTimestampUtc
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
          serverTimestampUtc
        };
      }

      // Enforce department/office eligibility (shared HQ kiosk 'VTE-HQ' or matching department scope)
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
          serverTimestampUtc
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
          serverTimestampUtc
        };
      }
      if (consumed.status === 'UNAVAILABLE') {
        return {
          valid: false,
          code: 'QR_STORE_UNAVAILABLE',
          error: consumed.error || 'Unable to commit durable QR session consumption',
          serverTimestampUtc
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
        consumedAt: serverTimestampUtc,
        durableVerified: true
      };
    }

    if (lookup.status === 'UNAVAILABLE' && !inMemory) {
      return {
        valid: false,
        code: 'QR_STORE_UNAVAILABLE',
        error: lookup.error || 'Durable QR session store unavailable',
        serverTimestampUtc
      };
    }
  }

  // Fallback to in-memory store ONLY if session was issued in this process AND actor is department-eligible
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
        serverTimestampUtc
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

export function resetQrSessionStoreForTest(): void {
  issuedSessions.clear();
  consumedNonces.clear();
  if (process.env.NODE_ENV === 'test' || process.env.VITEST) {
    durableStoreTestHook = null;
  }
}
