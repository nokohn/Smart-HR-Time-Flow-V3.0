import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { recordSecurityEvent } from './securityAuditTrail.ts';

const scryptAsync = promisify(crypto.scrypt);

let ephemeralAuthGuardSecret: string | null = null;

function getAuthGuardSecret(): string {
  const configured = (process.env.LHSE_AUTH_GUARD_SECRET || process.env.LHSE_QR_SIGNING_SECRET || '').trim();
  if (configured.length >= 16) return configured;
  if (!ephemeralAuthGuardSecret) {
    ephemeralAuthGuardSecret = crypto.randomBytes(32).toString('hex');
  }
  return ephemeralAuthGuardSecret;
}

const WINDOW_MS = 15 * 60_000; // 15-minute sliding window
const CHALLENGE_THRESHOLD = 3; // Require anti-bot challenge after 3 consecutive failures
const FIRST_LOCKOUT_THRESHOLD = 5; // 5 consecutive failures -> 5 min lockout
const SECOND_LOCKOUT_THRESHOLD = 10; // 10 consecutive failures -> 15 min lockout
const FIRST_LOCKOUT_MS = 5 * 60_000;
const SECOND_LOCKOUT_MS = 15 * 60_000;
const MAX_TRACKED_KEYS = 2_000;
const CHALLENGE_TTL_MS = 5 * 60_000;

interface AttemptBucket {
  failedCount: number;
  windowStartMs: number;
  lockedUntilMs: number;
  lastAttemptMs: number;
}

const attemptBuckets = new Map<string, AttemptBucket>();

interface StepUpChallengeEntry {
  challengeId: string;
  uid: string;
  tokenVersion: number;
  codeHash: string;
  attempts: number;
  maxAttempts: number;
  expiresAtMs: number;
  consumed: boolean;
}

const stepUpStore = new Map<string, StepUpChallengeEntry>();
const MAX_STEP_UP_ENTRIES = 500;
const STEP_UP_TTL_MS = 5 * 60_000;
const STEP_UP_MAX_ATTEMPTS = 5;

function pruneBuckets(nowMs: number): void {
  for (const [key, bucket] of attemptBuckets.entries()) {
    const expiredWindow = nowMs - bucket.windowStartMs > WINDOW_MS && bucket.lockedUntilMs <= nowMs;
    if (expiredWindow) {
      attemptBuckets.delete(key);
    }
  }
  if (attemptBuckets.size > MAX_TRACKED_KEYS) {
    const excess = attemptBuckets.size - MAX_TRACKED_KEYS;
    let removed = 0;
    for (const key of attemptBuckets.keys()) {
      attemptBuckets.delete(key);
      if (++removed >= excess) break;
    }
  }
}

function pruneStepUpStore(nowMs: number): void {
  for (const [key, entry] of stepUpStore.entries()) {
    if (entry.expiresAtMs <= nowMs || entry.consumed) {
      stepUpStore.delete(key);
    }
  }
  if (stepUpStore.size > MAX_STEP_UP_ENTRIES) {
    const excess = stepUpStore.size - MAX_STEP_UP_ENTRIES;
    let removed = 0;
    for (const key of stepUpStore.keys()) {
      stepUpStore.delete(key);
      if (++removed >= excess) break;
    }
  }
}

/**
 * One-way keyed HMAC-SHA256 digest of login identifiers (email / phone / IP) so
 * plaintext PII is never stored in memory or emitted in security logs.
 */
export function hashLoginKey(namespace: 'ip' | 'id', rawValue: string): string {
  const clean = String(rawValue || '').trim().toLowerCase();
  return `${namespace}:${crypto
    .createHmac('sha256', getAuthGuardSecret())
    .update(`${namespace}|${clean}`)
    .digest('hex')
    .slice(0, 32)}`;
}

export interface SignedHumanChallenge {
  token: string;
  a: number;
  b: number;
  expiresAt: string;
}

export function issueSignedHumanChallenge(nowMs = Date.now()): SignedHumanChallenge {
  const a = crypto.randomInt(11, 49);
  const b = crypto.randomInt(3, 19);
  const answer = a + b;
  const nonce = crypto.randomBytes(8).toString('hex');
  const expMs = nowMs + CHALLENGE_TTL_MS;
  const payload = `${nonce}.${expMs}.${answer}`;
  const sig = crypto
    .createHmac('sha256', getAuthGuardSecret())
    .update(payload)
    .digest('hex');
  return {
    token: `${nonce}.${expMs}.${sig}`,
    a,
    b,
    expiresAt: new Date(expMs).toISOString()
  };
}

export function verifySignedHumanChallenge(
  token: string | undefined,
  answerInput: string | number | undefined,
  nowMs = Date.now()
): boolean {
  if (!token || typeof token !== 'string') return false;
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  const [nonce, expStr, providedSig] = parts;
  if (!/^[a-f0-9]{16}$/.test(nonce) || !/^\d{13}$/.test(expStr) || !/^[a-f0-9]{64}$/.test(providedSig)) {
    return false;
  }
  const expMs = Number(expStr);
  if (!Number.isFinite(expMs) || expMs <= nowMs) return false;
  const numericAnswer = Number(String(answerInput ?? '').trim());
  if (!Number.isInteger(numericAnswer) || numericAnswer < 0 || numericAnswer > 200) return false;

  const expectedSig = crypto
    .createHmac('sha256', getAuthGuardSecret())
    .update(`${nonce}.${expStr}.${numericAnswer}`)
    .digest('hex');

  const aBuf = Buffer.from(providedSig, 'hex');
  const bBuf = Buffer.from(expectedSig, 'hex');
  if (aBuf.length !== bBuf.length) return false;
  return crypto.timingSafeEqual(aBuf, bBuf);
}

export interface LoginPreCheckResult {
  allowed: boolean;
  locked: boolean;
  lockedUntil: string | null;
  retryAfterSeconds: number;
  failedAttempts: number;
  remainingAttempts: number;
  requiresChallenge: boolean;
  challenge?: SignedHumanChallenge;
  serverTimeUtc: string;
}

function getEffectiveBucket(keys: string[], nowMs: number): AttemptBucket {
  let maxFailed = 0;
  let maxLockUntil = 0;
  let earliestWindow = nowMs;

  for (const key of keys) {
    const existing = attemptBuckets.get(key);
    if (!existing) continue;
    if (nowMs - existing.windowStartMs > WINDOW_MS && existing.lockedUntilMs <= nowMs) {
      attemptBuckets.delete(key);
      continue;
    }
    if (existing.failedCount > maxFailed) maxFailed = existing.failedCount;
    if (existing.lockedUntilMs > maxLockUntil) maxLockUntil = existing.lockedUntilMs;
    if (existing.windowStartMs < earliestWindow) earliestWindow = existing.windowStartMs;
  }

  return {
    failedCount: maxFailed,
    windowStartMs: earliestWindow,
    lockedUntilMs: maxLockUntil,
    lastAttemptMs: nowMs
  };
}

export function evaluateLoginPreCheck(params: {
  clientIp: string;
  identifier?: string;
  challengeToken?: string;
  challengeAnswer?: string | number;
  correlationId?: string;
  nowMs?: number;
}): LoginPreCheckResult {
  const nowMs = params.nowMs ?? Date.now();
  pruneBuckets(nowMs);

  const keys = [hashLoginKey('ip', params.clientIp || 'unknown')];
  if (params.identifier && params.identifier.trim().length > 0) {
    keys.push(hashLoginKey('id', params.identifier));
  }

  const agg = getEffectiveBucket(keys, nowMs);
  const locked = agg.lockedUntilMs > nowMs;
  const retryAfterSeconds = locked ? Math.max(1, Math.ceil((agg.lockedUntilMs - nowMs) / 1000)) : 0;
  const remainingAttempts = locked ? 0 : Math.max(0, FIRST_LOCKOUT_THRESHOLD - agg.failedCount);

  if (locked) {
    return {
      allowed: false,
      locked: true,
      lockedUntil: new Date(agg.lockedUntilMs).toISOString(),
      retryAfterSeconds,
      failedAttempts: agg.failedCount,
      remainingAttempts: 0,
      requiresChallenge: false,
      serverTimeUtc: new Date(nowMs).toISOString()
    };
  }

  const needsChallenge = agg.failedCount >= CHALLENGE_THRESHOLD;
  if (needsChallenge) {
    const passed = verifySignedHumanChallenge(params.challengeToken, params.challengeAnswer, nowMs);
    if (!passed) {
      return {
        allowed: false,
        locked: false,
        lockedUntil: null,
        retryAfterSeconds: 0,
        failedAttempts: agg.failedCount,
        remainingAttempts,
        requiresChallenge: true,
        challenge: issueSignedHumanChallenge(nowMs),
        serverTimeUtc: new Date(nowMs).toISOString()
      };
    }
  }

  return {
    allowed: true,
    locked: false,
    lockedUntil: null,
    retryAfterSeconds: 0,
    failedAttempts: agg.failedCount,
    remainingAttempts,
    requiresChallenge: false,
    serverTimeUtc: new Date(nowMs).toISOString()
  };
}

export function recordFailedLoginAttempt(params: {
  clientIp: string;
  identifier?: string;
  method: 'google' | 'employee_email' | 'contract_phone';
  errorCode?: string;
  correlationId?: string;
  nowMs?: number;
}): LoginPreCheckResult {
  const nowMs = params.nowMs ?? Date.now();
  pruneBuckets(nowMs);

  const keys = [hashLoginKey('ip', params.clientIp || 'unknown')];
  if (params.identifier && params.identifier.trim().length > 0) {
    keys.push(hashLoginKey('id', params.identifier));
  }

  let triggeredLockout = false;
  let maxFailed = 0;
  let maxLockUntil = 0;

  for (const key of keys) {
    const prev = attemptBuckets.get(key);
    const withinWindow = prev && nowMs - prev.windowStartMs <= WINDOW_MS;
    const nextCount = withinWindow ? prev.failedCount + 1 : 1;
    const windowStartMs = withinWindow ? prev.windowStartMs : nowMs;
    let lockedUntilMs = withinWindow ? prev.lockedUntilMs : 0;

    if (nextCount >= SECOND_LOCKOUT_THRESHOLD) {
      lockedUntilMs = Math.max(lockedUntilMs, nowMs + SECOND_LOCKOUT_MS);
      triggeredLockout = true;
    } else if (nextCount >= FIRST_LOCKOUT_THRESHOLD) {
      lockedUntilMs = Math.max(lockedUntilMs, nowMs + FIRST_LOCKOUT_MS);
      triggeredLockout = true;
    }

    attemptBuckets.set(key, {
      failedCount: nextCount,
      windowStartMs,
      lockedUntilMs,
      lastAttemptMs: nowMs
    });

    if (nextCount > maxFailed) maxFailed = nextCount;
    if (lockedUntilMs > maxLockUntil) maxLockUntil = lockedUntilMs;
  }

  const safeCode = String(params.errorCode || 'AUTH_FAILED').replace(/[^a-zA-Z0-9/_-]/g, '').slice(0, 64);

  recordSecurityEvent({
    correlationId: params.correlationId,
    category: 'AUTH',
    action: triggeredLockout ? 'AUTH_BRUTE_FORCE_LOCKOUT' : 'AUTH_LOGIN_FAILED',
    outcome: triggeredLockout ? 'BLOCKED' : 'DENIED',
    reasonCode: triggeredLockout ? 'BRUTE_FORCE_LOCKOUT' : safeCode || 'LOGIN_FAILED',
    detail: triggeredLockout
      ? `Progressive lockout triggered after ${maxFailed} failed ${params.method} sign-in attempts`
      : `Failed ${params.method} sign-in attempt #${maxFailed} (${safeCode || 'AUTH_FAILED'})`
  });

  const locked = maxLockUntil > nowMs;
  const retryAfterSeconds = locked ? Math.max(1, Math.ceil((maxLockUntil - nowMs) / 1000)) : 0;
  const requiresChallenge = !locked && maxFailed >= CHALLENGE_THRESHOLD;

  return {
    allowed: !locked && !requiresChallenge,
    locked,
    lockedUntil: locked ? new Date(maxLockUntil).toISOString() : null,
    retryAfterSeconds,
    failedAttempts: maxFailed,
    remainingAttempts: locked ? 0 : Math.max(0, FIRST_LOCKOUT_THRESHOLD - maxFailed),
    requiresChallenge,
    ...(requiresChallenge ? { challenge: issueSignedHumanChallenge(nowMs) } : {}),
    serverTimeUtc: new Date(nowMs).toISOString()
  };
}

export function clearLoginLockout(params: { clientIp?: string; identifier?: string }): void {
  if (params.clientIp) {
    attemptBuckets.delete(hashLoginKey('ip', params.clientIp));
  }
  if (params.identifier && params.identifier.trim().length > 0) {
    attemptBuckets.delete(hashLoginKey('id', params.identifier));
  }
}

export function resetAuthLoginGuardForTests(): void {
  if (process.env.NODE_ENV !== 'test' && !process.env.VITEST) {
    throw new Error('resetAuthLoginGuardForTests is prohibited outside test environments');
  }
  attemptBuckets.clear();
  stepUpStore.clear();
}

// ============================================================================
// SERVER-ISSUED STEP-UP VERIFICATION CHALLENGE (FOR MFA-ENFORCED ACCOUNTS)
// ============================================================================

export async function issueStepUpChallenge(params: {
  uid: string;
  tokenVersion: number;
  nowMs?: number;
}): Promise<{
  challengeId: string;
  expiresAt: string;
  verificationCode: string;
}> {
  const nowMs = params.nowMs ?? Date.now();
  pruneStepUpStore(nowMs);

  const code = String(crypto.randomInt(100_000, 1_000_000));
  const saltHex = crypto.randomBytes(16).toString('hex');
  const derived = (await scryptAsync(code, saltHex, 32)) as Buffer;
  const codeHash = `scrypt$${saltHex}$${derived.toString('hex')}`;
  const challengeId = `mfa-${crypto.randomBytes(12).toString('hex')}`;
  const expiresAtMs = nowMs + STEP_UP_TTL_MS;

  stepUpStore.set(challengeId, {
    challengeId,
    uid: params.uid,
    tokenVersion: params.tokenVersion,
    codeHash,
    attempts: 0,
    maxAttempts: STEP_UP_MAX_ATTEMPTS,
    expiresAtMs,
    consumed: false
  });

  return {
    challengeId,
    expiresAt: new Date(expiresAtMs).toISOString(),
    verificationCode: code
  };
}

export async function verifyStepUpChallenge(params: {
  challengeId: string;
  uid: string;
  tokenVersion: number;
  code: string;
  nowMs?: number;
}): Promise<
  | { verified: true; verifiedAt: string }
  | { verified: false; code: 'NOT_FOUND' | 'EXPIRED' | 'MISMATCH' | 'TOO_MANY_ATTEMPTS'; remainingAttempts?: number }
> {
  const nowMs = params.nowMs ?? Date.now();
  const entry = stepUpStore.get(params.challengeId);
  if (!entry || entry.consumed) {
    return { verified: false, code: 'NOT_FOUND' };
  }
  if (entry.expiresAtMs <= nowMs) {
    stepUpStore.delete(params.challengeId);
    return { verified: false, code: 'EXPIRED' };
  }
  if (entry.uid !== params.uid || entry.tokenVersion !== params.tokenVersion) {
    return { verified: false, code: 'MISMATCH' };
  }
  if (entry.attempts >= entry.maxAttempts) {
    stepUpStore.delete(params.challengeId);
    return { verified: false, code: 'TOO_MANY_ATTEMPTS', remainingAttempts: 0 };
  }

  entry.attempts += 1;
  const parts = entry.codeHash.split('$');
  const saltHex = parts[1];
  const expectedBuf = Buffer.from(parts[2], 'hex');
  const actualBuf = (await scryptAsync(params.code.trim(), saltHex, expectedBuf.length)) as Buffer;
  const ok = actualBuf.length === expectedBuf.length && crypto.timingSafeEqual(actualBuf, expectedBuf);

  if (!ok) {
    const remainingAttempts = Math.max(0, entry.maxAttempts - entry.attempts);
    if (remainingAttempts === 0) {
      stepUpStore.delete(params.challengeId);
      return { verified: false, code: 'TOO_MANY_ATTEMPTS', remainingAttempts: 0 };
    }
    return { verified: false, code: 'MISMATCH', remainingAttempts };
  }

  entry.consumed = true;
  stepUpStore.delete(params.challengeId);
  return {
    verified: true,
    verifiedAt: new Date(nowMs).toISOString()
  };
}
