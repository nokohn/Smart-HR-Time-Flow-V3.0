import fs from 'node:fs';
import path from 'node:path';
import type { Request, Response, NextFunction } from 'express';
import type { MainModuleId, PermissionAction, RoleTemplate } from '../../src/types/enterprise.ts';
import { ROLE_MODULE_MATRIX, ROLE_ACTION_MATRIX } from '../../src/types/rbac.ts';
import { recordSecurityEvent } from '../security/securityAuditTrail.ts';
import {
  verifyFirebaseIdTokenWithJwks,
  type VerifiedFirebaseIdToken
} from '../security/firebaseJwtVerifier.ts';

export type DecodedIdToken = VerifiedFirebaseIdToken;

export { ROLE_MODULE_MATRIX, ROLE_ACTION_MATRIX };

const SAFE_UID_REGEX = /^[a-zA-Z0-9_\-]{1,128}$/;
const PROFILE_CACHE_TTL_MS = 3_000;
const NOT_FOUND_CACHE_TTL_MS = 2_000;
const MAX_PROFILE_CACHE_SIZE = 1000;
const MUTATING_HTTP_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

let firebaseProjectId = '';
let firestoreDatabaseId = '(default)';
try {
  const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (fs.existsSync(cfgPath)) {
    const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    if (raw.projectId && raw.projectId !== 'remixed-project-id') {
      firebaseProjectId = String(raw.projectId);
    }
    if (raw.firestoreDatabaseId && raw.firestoreDatabaseId !== 'remixed-firestore-database-id') {
      firestoreDatabaseId = String(raw.firestoreDatabaseId);
    }
  }
} catch {
  firebaseProjectId = '';
}

export function configureServerFirebaseConfig(projectId: string, databaseId?: string): void {
  if (projectId && projectId !== 'remixed-project-id') {
    firebaseProjectId = String(projectId).trim();
  }
  if (databaseId && databaseId !== 'remixed-firestore-database-id') {
    firestoreDatabaseId = String(databaseId).trim();
  }
}

export function getServerFirebaseConfig(): { projectId: string; databaseId: string } {
  return {
    projectId: firebaseProjectId,
    databaseId: firestoreDatabaseId
  };
}

async function verifyIdTokenWithAdminSdk(idToken: string, checkRevoked: boolean): Promise<DecodedIdToken> {
  if (!firebaseProjectId) {
    throw Object.assign(new Error('NOT_CONFIGURED: Firebase projectId unavailable'), {
      code: 'NOT_CONFIGURED'
    });
  }
  const isWorkersRuntime =
    typeof navigator !== 'undefined' &&
    typeof navigator.userAgent === 'string' &&
    navigator.userAgent.includes('Cloudflare-Workers');
  if (isWorkersRuntime) {
    throw Object.assign(new Error('Admin SDK revocation lookup unavailable in Cloudflare Workers'), {
      code: 'REVOCATION_CHECK_UNAVAILABLE'
    });
  }
  const adminAppSpecifier = 'firebase-admin/app';
  const adminAuthSpecifier = 'firebase-admin/auth';
  const adminAppMod = (await import(adminAppSpecifier)) as {
    getApps: () => unknown[];
    getApp: () => unknown;
    initializeApp: (opts: { projectId: string }) => unknown;
  };
  const adminAuthMod = (await import(adminAuthSpecifier)) as {
    getAuth: (app: unknown) => { verifyIdToken: (t: string, c?: boolean) => Promise<DecodedIdToken> };
  };
  const app = adminAppMod.getApps().length
    ? adminAppMod.getApp()
    : adminAppMod.initializeApp({ projectId: firebaseProjectId });
  return adminAuthMod.getAuth(app).verifyIdToken(idToken, checkRevoked);
}

export type AccountStatus = 'ACTIVE' | 'DISABLED' | 'SUSPENDED' | 'INVITED';

export interface TrustedUserRecord {
  uid: string;
  roleTemplate: RoleTemplate;
  departmentId: string;
  departmentScopes: string[];
  canViewSensitive: boolean;
  status: AccountStatus;
  tokenVersion?: number;
}

export type ProfileLookupResult =
  | { status: 'FOUND'; profile: TrustedUserRecord }
  | { status: 'CONFIRMED_NOT_FOUND' }
  | { status: 'UNAVAILABLE'; reason: string }
  | { status: 'FORBIDDEN'; reason: string }
  | { status: 'INVALID'; reason: string };

export interface AuthenticatedContext {
  uid: string;
  email: string;
  emailVerified: boolean;
  roleTemplate: RoleTemplate;
  departmentId: string;
  departmentScopes: string[];
  canViewSensitive: boolean;
  status: AccountStatus;
  tokenVersion?: number;
  token: DecodedIdToken;
  /** Verified raw Firebase ID token kept in memory for downstream rules-enforced Firestore REST calls. Never logged. */
  idToken?: string;
}

export interface AuthenticatedRequest extends Request {
  authContext?: AuthenticatedContext;
  correlationId?: string;
}

interface CachedProfileEntry {
  result: ProfileLookupResult;
  expiresAtMs: number;
}

const profileCache = new Map<string, CachedProfileEntry>();

type TokenVerifierFn = (idToken: string, checkRevoked?: boolean) => Promise<DecodedIdToken>;
type ProfileResolverFn = (
  decoded: DecodedIdToken,
  idToken: string,
  options?: { bypassCache?: boolean }
) => Promise<TrustedUserRecord | ProfileLookupResult | null>;

let customTokenVerifier: TokenVerifierFn | null = null;
let customProfileResolver: ProfileResolverFn | null = null;

function isTestRuntime(): boolean {
  return process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST);
}

export function setAuthTestHooks(hooks: {
  verifyToken?: TokenVerifierFn | null;
  resolveProfile?: ProfileResolverFn | null;
}): void {
  if (!isTestRuntime()) {
    throw new Error('SECURITY_VIOLATION: setAuthTestHooks is prohibited outside automated test runtimes');
  }
  customTokenVerifier = hooks.verifyToken ?? null;
  customProfileResolver = hooks.resolveProfile ?? null;
  profileCache.clear();
}

export function invalidateUserProfileCache(uid?: string): void {
  if (!uid) {
    profileCache.clear();
    return;
  }
  const prefix = `${uid}:`;
  for (const key of profileCache.keys()) {
    if (key.startsWith(prefix)) {
      profileCache.delete(key);
    }
  }
}

function setCachedLookup(cacheKey: string, result: ProfileLookupResult, ttlMs: number): void {
  if (profileCache.size >= MAX_PROFILE_CACHE_SIZE) {
    const oldestKey = profileCache.keys().next().value;
    if (oldestKey) profileCache.delete(oldestKey);
  }
  profileCache.set(cacheKey, {
    result,
    expiresAtMs: Date.now() + ttlMs
  });
}

function extractFirestoreString(fields: Record<string, unknown> | undefined, key: string): string | undefined {
  const field = fields?.[key] as { stringValue?: string } | undefined;
  return typeof field?.stringValue === 'string' ? field.stringValue : undefined;
}

function extractFirestoreBool(fields: Record<string, unknown> | undefined, key: string): boolean | undefined {
  const field = fields?.[key] as { booleanValue?: boolean } | undefined;
  return typeof field?.booleanValue === 'boolean' ? field.booleanValue : undefined;
}

function extractFirestoreNumber(fields: Record<string, unknown> | undefined, key: string): number | undefined {
  const field = fields?.[key] as { integerValue?: string; doubleValue?: number } | undefined;
  if (typeof field?.integerValue === 'string' && field.integerValue.trim() !== '') {
    const parsed = Number(field.integerValue);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  if (typeof field?.doubleValue === 'number' && Number.isFinite(field.doubleValue)) {
    return field.doubleValue;
  }
  return undefined;
}

function extractFirestoreStringArray(fields: Record<string, unknown> | undefined, key: string): string[] {
  const field = fields?.[key] as
    | { arrayValue?: { values?: Array<{ stringValue?: string }> } }
    | undefined;
  const vals = field?.arrayValue?.values;
  if (!Array.isArray(vals)) return [];
  return vals
    .map((v) => (typeof v?.stringValue === 'string' ? v.stringValue.trim() : ''))
    .filter(Boolean)
    .slice(0, 32);
}

function normalizeRoleTemplate(raw?: string): RoleTemplate | null {
  if (raw && Object.prototype.hasOwnProperty.call(ROLE_MODULE_MATRIX, raw)) {
    return raw as RoleTemplate;
  }
  return null;
}

function normalizeAccountStatus(raw?: string): AccountStatus | null {
  if (raw === 'ACTIVE' || raw === 'DISABLED' || raw === 'SUSPENDED' || raw === 'INVITED') {
    return raw;
  }
  return null;
}

function isProfileLookupResult(value: unknown): value is ProfileLookupResult {
  if (!value || typeof value !== 'object') return false;
  const status = (value as { status?: unknown }).status;
  return (
    status === 'FOUND' ||
    status === 'CONFIRMED_NOT_FOUND' ||
    status === 'UNAVAILABLE' ||
    status === 'FORBIDDEN' ||
    status === 'INVALID'
  );
}

/**
 * Fetches the authoritative users/{uid} profile directly from Cloud Firestore REST API
 * using the caller's verified Firebase ID token.
 * V3.2.1 Fail-Closed Guarantee:
 * - Strictly differentiates CONFIRMED_NOT_FOUND (HTTP 404) from UNAVAILABLE, FORBIDDEN, and INVALID.
 * - Never falls back to elevated roles or hardcoded bootstrap emails.
 * - Supports mandatory cache bypass on mutating requests so suspended/revoked users are denied immediately.
 */
export async function fetchTrustedUserProfileFromFirestore(
  decoded: DecodedIdToken,
  idToken: string,
  fetchImpl: typeof fetch = fetch,
  options?: { bypassCache?: boolean }
): Promise<ProfileLookupResult> {
  if (!firebaseProjectId) {
    return { status: 'UNAVAILABLE', reason: 'FIREBASE_PROJECT_NOT_CONFIGURED' };
  }
  if (!SAFE_UID_REGEX.test(decoded.uid)) {
    return { status: 'INVALID', reason: 'INVALID_UID_FORMAT' };
  }

  const cacheKey = `${decoded.uid}:${decoded.iat || 0}`;
  if (!options?.bypassCache) {
    const cached = profileCache.get(cacheKey);
    if (cached && cached.expiresAtMs > Date.now()) {
      return cached.result;
    }
  }

  const encodedDb = encodeURIComponent(firestoreDatabaseId);
  const encodedUid = encodeURIComponent(decoded.uid);
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(firebaseProjectId)}/databases/${encodedDb}/documents/users/${encodedUid}`;

  const controller = new AbortController();
  let timedOut = false;
  const timeoutTimer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, 8000);

  try {
    const resp = await fetchImpl(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${idToken}`,
        Accept: 'application/json'
      },
      redirect: 'manual',
      signal: controller.signal
    });

    if (resp.status >= 300 && resp.status < 400) {
      return { status: 'UNAVAILABLE', reason: 'FIRESTORE_REDIRECT_REJECTED' };
    }

    if (resp.status === 404) {
      const notFound: ProfileLookupResult = { status: 'CONFIRMED_NOT_FOUND' };
      setCachedLookup(cacheKey, notFound, NOT_FOUND_CACHE_TTL_MS);
      return notFound;
    }

    if (resp.status === 401 || resp.status === 403) {
      return { status: 'FORBIDDEN', reason: `FIRESTORE_HTTP_${resp.status}` };
    }

    if (!resp.ok) {
      return { status: 'UNAVAILABLE', reason: `FIRESTORE_HTTP_${resp.status}` };
    }

    let docJson: { fields?: Record<string, unknown> };
    try {
      docJson = (await resp.json()) as { fields?: Record<string, unknown> };
    } catch {
      return { status: 'INVALID', reason: 'MALFORMED_FIRESTORE_JSON' };
    }

    const fields = docJson?.fields;
    if (!fields || typeof fields !== 'object') {
      return { status: 'INVALID', reason: 'MISSING_PROFILE_FIELDS' };
    }

    // Phase 02 (V3.3): Treat the Firestore user profile as a strict security principal,
    // requiring verified identity binding, LHSE tenant isolation, bounded department scopes,
    // no privileged UNASSIGNED assignment, and strict integer tokenVersion >= 1.
    const docUid = extractFirestoreString(fields, 'uid');
    if (!docUid || docUid !== decoded.uid) {
      return { status: 'INVALID', reason: 'PROFILE_UID_MISMATCH' };
    }
    const organizationId = extractFirestoreString(fields, 'organizationId');
    if (organizationId !== 'LHSE') {
      return { status: 'INVALID', reason: 'PROFILE_ORGANIZATION_MISMATCH' };
    }

    const roleTemplate = normalizeRoleTemplate(extractFirestoreString(fields, 'roleTemplate'));
    const status = normalizeAccountStatus(extractFirestoreString(fields, 'status'));
    if (!roleTemplate || !status) {
      return { status: 'INVALID', reason: 'UNKNOWN_ROLE_OR_STATUS' };
    }

    const departmentId = extractFirestoreString(fields, 'departmentId')?.trim();
    if (!departmentId || departmentId === 'ALL' || departmentId === '*' || (departmentId !== 'UNASSIGNED' && !SAFE_UID_REGEX.test(departmentId))) {
      return { status: 'INVALID', reason: 'INVALID_PROFILE_DEPARTMENT' };
    }

    // Cloud Firestore REST API v1 serializes an empty array [] as { arrayValue: {} } (omitting `values`).
    // Accept { arrayValue: {} } as valid empty scopes while rejecting malformed or wildcard scope arrays.
    if (fields.departmentScopes !== undefined) {
      const rawScopes = fields.departmentScopes as { arrayValue?: unknown } | null;
      if (!rawScopes || typeof rawScopes !== 'object' || !rawScopes.arrayValue || typeof rawScopes.arrayValue !== 'object') {
        return { status: 'INVALID', reason: 'INVALID_PROFILE_DEPARTMENT_SCOPES' };
      }
      const rawScopeValues = (rawScopes.arrayValue as { values?: unknown }).values;
      if (rawScopeValues !== undefined) {
        if (
          !Array.isArray(rawScopeValues) ||
          rawScopeValues.length > 32 ||
          rawScopeValues.some((entry) => {
            const val = (entry as { stringValue?: unknown } | null)?.stringValue;
            if (typeof val !== 'string') return true;
            const trimmed = val.trim();
            return !SAFE_UID_REGEX.test(trimmed) || trimmed === 'UNASSIGNED' || trimmed === 'ALL' || trimmed === '*';
          })
        ) {
          return { status: 'INVALID', reason: 'INVALID_PROFILE_DEPARTMENT_SCOPES' };
        }
      }
    }

    const scopes = extractFirestoreStringArray(fields, 'departmentScopes');
    if (departmentId === 'UNASSIGNED' && (roleTemplate !== 'EMPLOYEE_USER' || scopes.length > 0)) {
      return { status: 'INVALID', reason: 'UNASSIGNED_PROFILE_PRIVILEGE_MISMATCH' };
    }

    const explicitSensitive = extractFirestoreBool(fields, 'canViewSensitive');
    let tokenVersion = 1;
    if (fields.tokenVersion !== undefined) {
      const storedTokenVersion = extractFirestoreNumber(fields, 'tokenVersion');
      if (storedTokenVersion === undefined || !Number.isSafeInteger(storedTokenVersion) || storedTokenVersion < 1) {
        return { status: 'INVALID', reason: 'INVALID_PROFILE_TOKEN_VERSION' };
      }
      tokenVersion = storedTokenVersion;
    }

    const sensitiveEligibleRole =
      roleTemplate === 'SUPER_ADMIN' ||
      roleTemplate === 'HR_ADMIN' ||
      roleTemplate === 'PAYROLL_ADMIN' ||
      roleTemplate === 'FINANCE_REVIEWER';

    const profile: TrustedUserRecord = {
      uid: decoded.uid,
      roleTemplate,
      departmentId,
      departmentScopes:
        departmentId === 'UNASSIGNED'
          ? []
          : scopes.length > 0
          ? scopes
          : [departmentId],
      canViewSensitive: Boolean(explicitSensitive) && sensitiveEligibleRole,
      status,
      tokenVersion
    };

    const found: ProfileLookupResult = { status: 'FOUND', profile };
    setCachedLookup(cacheKey, found, PROFILE_CACHE_TTL_MS);
    return found;
  } catch (err) {
    const isTimeout =
      timedOut ||
      (err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError'));
    return {
      status: 'UNAVAILABLE',
      reason: isTimeout ? 'FIRESTORE_LOOKUP_TIMEOUT' : 'FIRESTORE_LOOKUP_NETWORK_ERROR'
    };
  } finally {
    clearTimeout(timeoutTimer);
  }
}

export async function authenticate(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    recordSecurityEvent({
      correlationId: req.correlationId,
      category: 'AUTH',
      action: 'AUTH_MISSING_BEARER',
      outcome: 'DENIED',
      reasonCode: 'MISSING_BEARER',
      detail: `Missing Bearer token on ${req.method} ${req.path}`
    });
    res.status(401).json({ error: 'Authentication required: missing Bearer token', code: 'MISSING_BEARER' });
    return;
  }

  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken) {
    res.status(401).json({ error: 'Authentication required: empty Bearer token', code: 'EMPTY_BEARER' });
    return;
  }

  // Log & strictly ignore any legacy spoofed authorization headers
  if (req.headers['x-lhse-role'] || req.headers['x-lhse-dept'] || req.headers['x-lhse-status']) {
    recordSecurityEvent({
      correlationId: req.correlationId,
      category: 'AUTH',
      action: 'UNTRUSTED_AUTH_HEADERS_IGNORED',
      outcome: 'BLOCKED',
      reasonCode: 'SPOOFED_HEADERS_IGNORED',
      detail: `Ignored untrusted x-lhse-* headers on ${req.method} ${req.path}`
    });
  }

  const isProduction = process.env.NODE_ENV === 'production';
  const checkRevoked =
    process.env.LHSE_ENABLE_ADMIN_REVOCATION_CHECK === 'true' ||
    (isProduction && process.env.LHSE_ENABLE_ADMIN_REVOCATION_CHECK !== 'false');
  let decoded: DecodedIdToken;
  try {
    if (customTokenVerifier && isTestRuntime()) {
      decoded = await customTokenVerifier(idToken, checkRevoked);
    } else {
      if (!firebaseProjectId) {
        res.status(503).json({ error: 'NOT_CONFIGURED: Firebase projectId unavailable', code: 'NOT_CONFIGURED' });
        return;
      }
      decoded = checkRevoked
        ? await verifyIdTokenWithAdminSdk(idToken, true)
        : await verifyFirebaseIdTokenWithJwks(idToken, firebaseProjectId);
    }
  } catch (err) {
    const errCode = (err as { code?: string } | null)?.code || '';
    const isRevoked = errCode === 'auth/id-token-revoked' || errCode === 'TOKEN_REVOKED';
    const isRevocationUnavailable =
      checkRevoked &&
      (errCode === 'auth/insufficient-permission' ||
        errCode === 'app/invalid-credential' ||
        errCode === 'REVOCATION_CHECK_UNAVAILABLE');
    recordSecurityEvent({
      correlationId: req.correlationId,
      category: 'AUTH',
      action: isRevoked
        ? 'AUTH_TOKEN_REVOKED'
        : isRevocationUnavailable
        ? 'AUTH_REVOCATION_CHECK_UNAVAILABLE'
        : 'AUTH_INVALID_OR_EXPIRED_TOKEN',
      outcome: isRevocationUnavailable ? 'FAILED' : 'DENIED',
      reasonCode: isRevoked
        ? 'TOKEN_REVOKED'
        : isRevocationUnavailable
        ? 'REVOCATION_CHECK_UNAVAILABLE'
        : 'INVALID_TOKEN',
      detail: isRevoked
        ? `Revoked Firebase ID token rejected on ${req.method} ${req.path}`
        : isRevocationUnavailable
        ? `Fail-closed: admin revocation lookup unavailable (${errCode}) on ${req.method} ${req.path}`
        : `Invalid or expired Firebase ID token on ${req.method} ${req.path}`
    });
    if (isRevocationUnavailable) {
      res.status(503).json({
        error: 'Token revocation check is unavailable under current IAM configuration; request denied fail-closed',
        code: 'REVOCATION_CHECK_UNAVAILABLE'
      });
      return;
    }
    res.status(401).json({
      error: isRevoked ? 'Firebase ID token has been revoked; please sign in again' : 'Invalid or expired Firebase ID token',
      code: isRevoked ? 'TOKEN_REVOKED' : 'INVALID_TOKEN'
    });
    return;
  }

  // Defensive issuer / audience validation
  if (firebaseProjectId) {
    const expectedIss = `https://securetoken.google.com/${firebaseProjectId}`;
    if ((decoded.aud && decoded.aud !== firebaseProjectId) || (decoded.iss && decoded.iss !== expectedIss)) {
      recordSecurityEvent({
        correlationId: req.correlationId,
        category: 'AUTH',
        action: 'AUTH_TOKEN_ISSUER_AUDIENCE_MISMATCH',
        outcome: 'DENIED',
        reasonCode: 'TOKEN_ISS_AUD_MISMATCH',
        actorUid: decoded.uid,
        detail: 'ID token audience or issuer does not match configured Firebase project'
      });
      res.status(401).json({ error: 'Invalid Firebase ID token audience or issuer', code: 'TOKEN_ISS_AUD_MISMATCH' });
      return;
    }
  }

  const isPhoneAuthVerified =
    decoded.firebase?.sign_in_provider === 'phone' &&
    typeof decoded.phone_number === 'string' &&
    decoded.phone_number.trim().length >= 8;

  if (!decoded.email_verified && !isPhoneAuthVerified) {
    recordSecurityEvent({
      correlationId: req.correlationId,
      category: 'AUTH',
      action: 'AUTH_UNVERIFIED_EMAIL',
      outcome: 'DENIED',
      reasonCode: 'UNVERIFIED_EMAIL',
      actorUid: decoded.uid,
      detail: 'Unverified email attempted enterprise API access'
    });
    res.status(403).json({ error: 'Email verification required before accessing enterprise API', code: 'UNVERIFIED_EMAIL' });
    return;
  }

  // Enforce exp claim check defensively even when verifier mocks are injected
  if (typeof decoded.exp === 'number' && decoded.exp * 1000 < Date.now()) {
    recordSecurityEvent({
      correlationId: req.correlationId,
      category: 'AUTH',
      action: 'AUTH_TOKEN_EXPIRED',
      outcome: 'DENIED',
      reasonCode: 'TOKEN_EXPIRED',
      actorUid: decoded.uid,
      detail: 'Expired ID token rejected'
    });
    res.status(401).json({ error: 'Invalid or expired Firebase ID token', code: 'TOKEN_EXPIRED' });
    return;
  }

  const bypassCache = isProduction || MUTATING_HTTP_METHODS.has(req.method.toUpperCase());
  let lookup: ProfileLookupResult;
  if (customProfileResolver && isTestRuntime()) {
    const resolved = await customProfileResolver(decoded, idToken, { bypassCache });
    if (resolved === null) {
      lookup = { status: 'CONFIRMED_NOT_FOUND' };
    } else if (isProfileLookupResult(resolved)) {
      lookup = resolved;
    } else {
      lookup = { status: 'FOUND', profile: resolved };
    }
  } else {
    lookup = await fetchTrustedUserProfileFromFirestore(decoded, idToken, fetch, { bypassCache });
  }

  // V3.2 Fail-Closed: Never fall back on UNAVAILABLE, FORBIDDEN, or INVALID lookups
  if (lookup.status === 'UNAVAILABLE') {
    recordSecurityEvent({
      correlationId: req.correlationId,
      category: 'AUTH',
      action: 'AUTH_PROFILE_LOOKUP_UNAVAILABLE',
      outcome: 'FAILED',
      reasonCode: lookup.reason,
      actorUid: decoded.uid,
      detail: `Fail-closed: unable to verify user profile (${lookup.reason})`
    });
    res.status(503).json({
      error: 'Unable to verify enterprise account profile at this time. Please retry.',
      code: 'AUTH_PROFILE_UNAVAILABLE'
    });
    return;
  }

  if (lookup.status === 'FORBIDDEN' || lookup.status === 'INVALID') {
    recordSecurityEvent({
      correlationId: req.correlationId,
      category: 'AUTH',
      action: `AUTH_PROFILE_${lookup.status}`,
      outcome: 'DENIED',
      reasonCode: lookup.reason,
      actorUid: decoded.uid,
      detail: `Fail-closed: user profile rejected (${lookup.reason})`
    });
    res.status(403).json({
      error: 'Enterprise account profile could not be authorized',
      code: `AUTH_PROFILE_${lookup.status}`
    });
    return;
  }

  if (lookup.status === 'FOUND') {
    const trustedProfile = lookup.profile;
    if (trustedProfile.status === 'DISABLED' || trustedProfile.status === 'SUSPENDED') {
      recordSecurityEvent({
        correlationId: req.correlationId,
        category: 'AUTH',
        action: `AUTH_ACCOUNT_${trustedProfile.status}`,
        outcome: 'DENIED',
        reasonCode: `ACCOUNT_${trustedProfile.status}`,
        actorUid: decoded.uid,
        departmentId: trustedProfile.departmentId,
        detail: `Account status ${trustedProfile.status} blocked from API`
      });
      res.status(403).json({
        error: `Account ${trustedProfile.status.toLowerCase()} by administrator`,
        code: `ACCOUNT_${trustedProfile.status}`
      });
      return;
    }
    if (trustedProfile.status === 'INVITED') {
      recordSecurityEvent({
        correlationId: req.correlationId,
        category: 'AUTH',
        action: 'AUTH_ACCOUNT_INVITED_PENDING',
        outcome: 'DENIED',
        reasonCode: 'ACCOUNT_INVITED',
        actorUid: decoded.uid,
        departmentId: trustedProfile.departmentId,
        detail: 'Unactivated invited account blocked from API'
      });
      res.status(403).json({
        error: 'Account activation pending administrator approval',
        code: 'ACCOUNT_INVITED'
      });
      return;
    }

    const effectiveRole = normalizeRoleTemplate(trustedProfile.roleTemplate);
    if (!effectiveRole) {
      res.status(403).json({ error: 'Invalid role template', code: 'INVALID_ROLE' });
      return;
    }

    req.authContext = {
      uid: decoded.uid,
      email: decoded.email || '',
      emailVerified: Boolean(decoded.email_verified),
      roleTemplate: effectiveRole,
      departmentId: trustedProfile.departmentId,
      departmentScopes: trustedProfile.departmentId === 'UNASSIGNED' ? [] : trustedProfile.departmentScopes,
      canViewSensitive:
        effectiveRole === 'SUPER_ADMIN' ||
        (trustedProfile.canViewSensitive &&
          ['HR_ADMIN', 'PAYROLL_ADMIN', 'FINANCE_REVIEWER'].includes(effectiveRole)),
      status: 'ACTIVE',
      tokenVersion: trustedProfile.tokenVersion ?? 1,
      token: decoded,
      idToken
    };
    next();
    return;
  }

  // CONFIRMED_NOT_FOUND (verified HTTP 404 on users/{uid}):
  // V3.2.1 (V321-001): No hardcoded email or runtime bootstrap SUPER_ADMIN escalation.
  // Every confirmed-missing profile is strictly constrained to UNASSIGNED read-only EMPLOYEE_USER.
  // Initial LHSE SUPER_ADMIN provisioning must be performed out-of-band via audited Admin SDK script / Firebase Console.
  recordSecurityEvent({
    correlationId: req.correlationId,
    category: 'AUTH',
    action: 'AUTH_UNASSIGNED_ONBOARDING_SESSION',
    outcome: 'ALLOWED',
    reasonCode: 'CONFIRMED_NOT_FOUND_ONBOARDING',
    actorUid: decoded.uid,
    departmentId: 'UNASSIGNED',
    detail: 'Confirmed-missing user profile constrained to UNASSIGNED read-only onboarding scope'
  });

  req.authContext = {
    uid: decoded.uid,
    email: decoded.email || '',
    emailVerified: Boolean(decoded.email_verified),
    roleTemplate: 'EMPLOYEE_USER',
    departmentId: 'UNASSIGNED',
    departmentScopes: [],
    canViewSensitive: false,
    status: 'ACTIVE',
    tokenVersion: 1,
    token: decoded,
    idToken
  };
  next();
}

const READ_ONLY_UNASSIGNED_MODULES: ReadonlyArray<MainModuleId> = ['hub', 'personal-profile', 'portal'];
const READ_ONLY_UNASSIGNED_ACTIONS: ReadonlyArray<PermissionAction> = ['VIEW'];

export function isReadOnlyUnassigned(ctx: AuthenticatedContext): boolean {
  return ctx.departmentId === 'UNASSIGNED' && ctx.roleTemplate === 'EMPLOYEE_USER';
}

export function authorizeModule(moduleId: MainModuleId) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const ctx = req.authContext;
    if (!ctx) {
      res.status(401).json({ error: 'Unauthenticated', code: 'UNAUTHENTICATED' });
      return;
    }
    if (isReadOnlyUnassigned(ctx) && !READ_ONLY_UNASSIGNED_MODULES.includes(moduleId)) {
      recordSecurityEvent({
        correlationId: req.correlationId,
        category: 'RBAC',
        action: 'UNASSIGNED_READ_ONLY_MODULE_BLOCKED',
        outcome: 'DENIED',
        reasonCode: 'UNASSIGNED_ONBOARDING_ONLY',
        actorUid: ctx.uid,
        departmentId: ctx.departmentId,
        detail: `Unassigned read-only user denied access to module ${moduleId}`
      });
      res.status(403).json({
        error: 'Read-only onboarding account awaiting administrator department assignment',
        code: 'UNASSIGNED_ONBOARDING_ONLY'
      });
      return;
    }
    const allowed = ROLE_MODULE_MATRIX[ctx.roleTemplate] || [];
    if (!allowed.includes(moduleId)) {
      recordSecurityEvent({
        correlationId: req.correlationId,
        category: 'RBAC',
        action: 'MODULE_ACCESS_DENIED',
        outcome: 'DENIED',
        reasonCode: 'MODULE_DENIED',
        actorUid: ctx.uid,
        departmentId: ctx.departmentId,
        detail: `Role ${ctx.roleTemplate} denied access to module ${moduleId}`
      });
      res.status(403).json({ error: `Access denied to module: ${moduleId}`, code: 'MODULE_DENIED' });
      return;
    }
    next();
  };
}

export function authorizeAction(action: PermissionAction) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const ctx = req.authContext;
    if (!ctx) {
      res.status(401).json({ error: 'Unauthenticated', code: 'UNAUTHENTICATED' });
      return;
    }
    if (isReadOnlyUnassigned(ctx) && !READ_ONLY_UNASSIGNED_ACTIONS.includes(action)) {
      recordSecurityEvent({
        correlationId: req.correlationId,
        category: 'RBAC',
        action: 'UNASSIGNED_READ_ONLY_ACTION_BLOCKED',
        outcome: 'DENIED',
        reasonCode: 'UNASSIGNED_MUTATION_DENIED',
        actorUid: ctx.uid,
        departmentId: ctx.departmentId,
        detail: `Unassigned read-only user denied mutating action ${action}`
      });
      res.status(403).json({
        error: 'Read-only onboarding account: administrator must assign an LHSE department before submitting or editing records',
        code: 'UNASSIGNED_MUTATION_DENIED'
      });
      return;
    }
    const allowed = ROLE_ACTION_MATRIX[ctx.roleTemplate] || [];
    if (!allowed.includes(action)) {
      recordSecurityEvent({
        correlationId: req.correlationId,
        category: 'RBAC',
        action: 'ACTION_DENIED',
        outcome: 'DENIED',
        reasonCode: 'ACTION_DENIED',
        actorUid: ctx.uid,
        departmentId: ctx.departmentId,
        detail: `Role ${ctx.roleTemplate} denied action ${action}`
      });
      res.status(403).json({ error: `Action denied: ${action}`, code: 'ACTION_DENIED' });
      return;
    }
    next();
  };
}

export function authorizeDepartment(targetDeptId: string, ctx: AuthenticatedContext): boolean {
  if (!targetDeptId || targetDeptId === 'UNASSIGNED' || ctx.departmentId === 'UNASSIGNED' || ctx.status !== 'ACTIVE') {
    return false;
  }
  if (['SUPER_ADMIN', 'HR_ADMIN', 'EXECUTIVE_USER', 'AUDITOR'].includes(ctx.roleTemplate)) {
    return true;
  }
  if (ctx.roleTemplate === 'EMPLOYEE_USER') {
    return false;
  }
  return ctx.departmentId === targetDeptId || ctx.departmentScopes.includes(targetDeptId);
}

export function authorizeRecord(recordOwnerUid: string, recordDeptId: string, ctx: AuthenticatedContext): boolean {
  if (ctx.status !== 'ACTIVE') return false;
  if (recordOwnerUid === ctx.uid) return true;
  return authorizeDepartment(recordDeptId, ctx);
}

export function authorizeField(fieldCategory: 'SENSITIVE_SALARY' | 'STANDARD', ctx: AuthenticatedContext): boolean {
  if (ctx.status !== 'ACTIVE') return false;
  if (fieldCategory === 'STANDARD') return true;
  return ctx.canViewSensitive;
}
