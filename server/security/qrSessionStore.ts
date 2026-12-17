import crypto from 'node:crypto';
import { signQrPayload, verifyQrSignature } from '../services/domainEngines.ts';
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
    | 'QR_REPLAY_DETECTED';
  error?: string;
  serverTimestampUtc: string;
  consumedAt?: string;
}

const MAX_ACTIVE_SESSIONS = 2000;
const issuedSessions = new Map<string, IssuedQrSession>();
const consumedNonces = new Map<string, number>(); // key `${id}:${nonce}` -> expiresAtMs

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
    detail: `Issued one-time QR session ${id} (${officeId}, TTL ${ttlMinutes}m)`
  });

  return { ...session };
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
      detail: `Rejected expired QR session ${params.id}`
    });
    return {
      valid: false,
      code: 'QR_EXPIRED',
      error: 'QR session expired',
      serverTimestampUtc
    };
  }

  const signatureOk = verifyQrSignature(
    params.id,
    params.departmentId,
    params.nonce,
    params.expiresAt,
    params.signature
  );
  if (!signatureOk) {
    recordSecurityEvent({
      category: 'QR',
      action: 'QR_VERIFY_INVALID_SIGNATURE',
      outcome: 'DENIED',
      actorUid: params.actorUid,
      departmentId: params.departmentId,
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
    detail: `Consumed one-time QR session ${params.id} (${stored.officeId})`
  });

  return {
    valid: true,
    code: 'VERIFIED',
    serverTimestampUtc,
    consumedAt: serverTimestampUtc
  };
}

export function resetQrSessionStoreForTest(): void {
  issuedSessions.clear();
  consumedNonces.clear();
}
