import crypto from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(crypto.scrypt);

const SCRYPT_KEYLEN = 64;
const SCRYPT_PREFIX = 'scrypt$';
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 128;

export interface PasswordValidationResult {
  valid: boolean;
  reason?: string;
}

export function validateCredentialPasswordPolicy(password: string): PasswordValidationResult {
  if (typeof password !== 'string') {
    return { valid: false, reason: 'Password must be a string' };
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    return { valid: false, reason: `Password must be at least ${MIN_PASSWORD_LENGTH} characters` };
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    return { valid: false, reason: `Password must be at most ${MAX_PASSWORD_LENGTH} characters` };
  }
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    return { valid: false, reason: 'Password must include both letters and numbers' };
  }
  return { valid: true };
}

/**
 * Hashes a credential password using Node's native scrypt with a 16-byte random salt.
 * Output format: scrypt$<saltHex>$<derivedHex>
 */
export async function hashCredentialPassword(password: string): Promise<string> {
  const policy = validateCredentialPasswordPolicy(password);
  if (!policy.valid) {
    throw new Error(policy.reason || 'Invalid password');
  }
  const saltHex = crypto.randomBytes(16).toString('hex');
  const derived = (await scryptAsync(password, saltHex, SCRYPT_KEYLEN)) as Buffer;
  return `${SCRYPT_PREFIX}${saltHex}$${derived.toString('hex')}`;
}

/**
 * Constant-time verification of a plaintext password against a stored scrypt hash.
 */
export async function verifyCredentialPassword(password: string, storedHash: string): Promise<boolean> {
  if (typeof password !== 'string' || typeof storedHash !== 'string') return false;
  if (!storedHash.startsWith(SCRYPT_PREFIX)) return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3) return false;
  const [, saltHex, hashHex] = parts;
  if (!saltHex || !hashHex || !/^[a-f0-9]+$/i.test(saltHex) || !/^[a-f0-9]+$/i.test(hashHex)) {
    return false;
  }
  const expectedBuf = Buffer.from(hashHex, 'hex');
  const actualBuf = (await scryptAsync(password, saltHex, expectedBuf.length)) as Buffer;
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

// ============================================================================
// SERVER-SIDE PHONE OTP VERIFICATION CHALLENGE STORE (FOR CONTRACT EMPLOYEES)
// ============================================================================

interface PhoneOtpChallengeEntry {
  challengeId: string;
  employeeId: string;
  normalizedPhone: string;
  codeHash: string;
  issuedByUid: string;
  attempts: number;
  maxAttempts: number;
  expiresAtMs: number;
  consumed: boolean;
}

const MAX_CHALLENGES = 500;
const OTP_TTL_MS = 5 * 60_000; // 5 minutes
const OTP_MAX_ATTEMPTS = 5;
const phoneOtpStore = new Map<string, PhoneOtpChallengeEntry>();

function prunePhoneOtpStore(nowMs: number): void {
  for (const [key, entry] of phoneOtpStore.entries()) {
    if (entry.expiresAtMs <= nowMs || entry.consumed) {
      phoneOtpStore.delete(key);
    }
  }
  if (phoneOtpStore.size > MAX_CHALLENGES) {
    const excess = phoneOtpStore.size - MAX_CHALLENGES;
    let i = 0;
    for (const key of phoneOtpStore.keys()) {
      phoneOtpStore.delete(key);
      if (++i >= excess) break;
    }
  }
}

export function normalizeServerLaoPhone(raw: string): string | null {
  const digits = (raw || '').replace(/[^\d+]/g, '').trim();
  if (!digits) return null;
  let normalized = digits;
  if (normalized.startsWith('+856')) {
    normalized = `+856${normalized.slice(4).replace(/^0+/, '')}`;
  } else if (normalized.startsWith('856')) {
    normalized = `+856${normalized.slice(3).replace(/^0+/, '')}`;
  } else if (normalized.startsWith('0')) {
    normalized = `+856${normalized.slice(1)}`;
  } else if (/^(20|30)\d{7,8}$/.test(normalized)) {
    normalized = `+856${normalized}`;
  } else if (!normalized.startsWith('+')) {
    normalized = `+${normalized}`;
  }
  // E.164 valid range: + followed by 8 to 15 digits
  if (!/^\+\d{8,15}$/.test(normalized)) {
    return null;
  }
  return normalized;
}

export function maskPhoneNumber(e164: string): string {
  if (e164.length <= 6) return e164;
  return `${e164.slice(0, 6)}****${e164.slice(-3)}`;
}

export async function issuePhoneVerificationChallenge(params: {
  employeeId: string;
  phone: string;
  issuedByUid: string;
}): Promise<{
  challengeId: string;
  normalizedPhone: string;
  maskedPhone: string;
  expiresAt: string;
  verificationCode: string;
}> {
  const normalizedPhone = normalizeServerLaoPhone(params.phone);
  if (!normalizedPhone) {
    throw new Error('INVALID_PHONE_NUMBER');
  }
  const nowMs = Date.now();
  prunePhoneOtpStore(nowMs);

  const code = String(crypto.randomInt(100_000, 1_000_000));
  const saltHex = crypto.randomBytes(16).toString('hex');
  const derived = (await scryptAsync(code, saltHex, 32)) as Buffer;
  const codeHash = `${SCRYPT_PREFIX}${saltHex}$${derived.toString('hex')}`;
  const challengeId = `otp-${crypto.randomBytes(12).toString('hex')}`;
  const expiresAtMs = nowMs + OTP_TTL_MS;

  phoneOtpStore.set(challengeId, {
    challengeId,
    employeeId: params.employeeId,
    normalizedPhone,
    codeHash,
    issuedByUid: params.issuedByUid,
    attempts: 0,
    maxAttempts: OTP_MAX_ATTEMPTS,
    expiresAtMs,
    consumed: false
  });

  return {
    challengeId,
    normalizedPhone,
    maskedPhone: maskPhoneNumber(normalizedPhone),
    expiresAt: new Date(expiresAtMs).toISOString(),
    verificationCode: code
  };
}

export async function verifyPhoneVerificationChallenge(params: {
  challengeId: string;
  employeeId: string;
  phone: string;
  code: string;
}): Promise<
  | { verified: true; normalizedPhone: string; verifiedAt: string }
  | { verified: false; code: 'NOT_FOUND' | 'EXPIRED' | 'TOO_MANY_ATTEMPTS' | 'MISMATCH' | 'INVALID_PHONE'; remainingAttempts?: number }
> {
  const normalizedPhone = normalizeServerLaoPhone(params.phone);
  if (!normalizedPhone) {
    return { verified: false, code: 'INVALID_PHONE' };
  }
  const entry = phoneOtpStore.get(params.challengeId);
  const nowMs = Date.now();
  if (!entry || entry.consumed) {
    return { verified: false, code: 'NOT_FOUND' };
  }
  if (entry.expiresAtMs <= nowMs) {
    phoneOtpStore.delete(params.challengeId);
    return { verified: false, code: 'EXPIRED' };
  }
  if (entry.employeeId !== params.employeeId || entry.normalizedPhone !== normalizedPhone) {
    return { verified: false, code: 'MISMATCH' };
  }
  if (entry.attempts >= entry.maxAttempts) {
    phoneOtpStore.delete(params.challengeId);
    return { verified: false, code: 'TOO_MANY_ATTEMPTS', remainingAttempts: 0 };
  }

  entry.attempts += 1;
  const ok = await verifyCredentialPassword(params.code.trim(), entry.codeHash);
  if (!ok) {
    const remainingAttempts = Math.max(0, entry.maxAttempts - entry.attempts);
    if (remainingAttempts === 0) {
      phoneOtpStore.delete(params.challengeId);
      return { verified: false, code: 'TOO_MANY_ATTEMPTS', remainingAttempts: 0 };
    }
    return { verified: false, code: 'MISMATCH', remainingAttempts };
  }

  entry.consumed = true;
  phoneOtpStore.delete(params.challengeId);
  return {
    verified: true,
    normalizedPhone,
    verifiedAt: new Date(nowMs).toISOString()
  };
}
