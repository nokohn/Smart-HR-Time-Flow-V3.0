import fs from 'node:fs';
import path from 'node:path';
import type { Request, Response, NextFunction } from 'express';
import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import type { MainModuleId, PermissionAction, RoleTemplate } from '../../src/types/enterprise.ts';
import { ROLE_MODULE_MATRIX, ROLE_ACTION_MATRIX } from '../../src/types/rbac.ts';
import { recordSecurityEvent } from '../security/securityAuditTrail.ts';

export { ROLE_MODULE_MATRIX, ROLE_ACTION_MATRIX };

const BOOTSTRAP_SUPER_ADMIN_EMAIL = 'nokohn@gmail.com';
const SAFE_UID_REGEX = /^[a-zA-Z0-9_\-]{1,128}$/;
const PROFILE_CACHE_TTL_MS = 5_000;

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

function getFirebaseAdminAuth() {
  if (!firebaseProjectId) return null;
  const app = getApps().length ? getApp() : initializeApp({ projectId: firebaseProjectId });
  return getAuth(app);
}

export type AccountStatus = 'ACTIVE' | 'DISABLED' | 'SUSPENDED' | 'INVITED';

export interface TrustedUserRecord {
  uid: string;
  roleTemplate: RoleTemplate;
  departmentId: string;
  departmentScopes: string[];
  canViewSensitive: boolean;
  status: AccountStatus;
}

export interface AuthenticatedContext {
  uid: string;
  email: string;
  emailVerified: boolean;
  roleTemplate: RoleTemplate;
  departmentId: string;
  departmentScopes: string[];
  canViewSensitive: boolean;
  status: AccountStatus;
  token: DecodedIdToken;
}

export interface AuthenticatedRequest extends Request {
  authContext?: AuthenticatedContext;
}

interface CachedProfileEntry {
  profile: TrustedUserRecord | null;
  expiresAtMs: number;
}

const profileCache = new Map<string, CachedProfileEntry>();

type TokenVerifierFn = (idToken: string) => Promise<DecodedIdToken>;
type ProfileResolverFn = (decoded: DecodedIdToken, idToken: string) => Promise<TrustedUserRecord | null>;

let customTokenVerifier: TokenVerifierFn | null = null;
let customProfileResolver: ProfileResolverFn | null = null;

export function setAuthTestHooks(hooks: {
  verifyToken?: TokenVerifierFn | null;
  resolveProfile?: ProfileResolverFn | null;
}): void {
  customTokenVerifier = hooks.verifyToken ?? null;
  customProfileResolver = hooks.resolveProfile ?? null;
  profileCache.clear();
}

function extractFirestoreString(fields: Record<string, unknown> | undefined, key: string): string | undefined {
  const field = fields?.[key] as { stringValue?: string } | undefined;
  return typeof field?.stringValue === 'string' ? field.stringValue : undefined;
}

function extractFirestoreBool(fields: Record<string, unknown> | undefined, key: string): boolean | undefined {
  const field = fields?.[key] as { booleanValue?: boolean } | undefined;
  return typeof field?.booleanValue === 'boolean' ? field.booleanValue : undefined;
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

function normalizeRoleTemplate(raw?: string): RoleTemplate {
  if (raw && Object.prototype.hasOwnProperty.call(ROLE_MODULE_MATRIX, raw)) {
    return raw as RoleTemplate;
  }
  return 'EMPLOYEE_USER';
}

function normalizeAccountStatus(raw?: string): AccountStatus {
  if (raw === 'ACTIVE' || raw === 'DISABLED' || raw === 'SUSPENDED' || raw === 'INVITED') {
    return raw;
  }
  return 'DISABLED'; // Default-deny unknown status
}

/**
 * Fetches the authoritative users/{uid} profile directly from Cloud Firestore REST API
 * using the caller's verified Firebase ID token.
 * - Never trusts x-lhse-role, x-lhse-dept, or x-lhse-status HTTP headers.
 * - Enforces firestore.rules ownership check on users/{uid} (no Admin IAM required on Starter Tier).
 */
async function fetchTrustedUserProfileFromFirestore(
  decoded: DecodedIdToken,
  idToken: string
): Promise<TrustedUserRecord | null> {
  if (!firebaseProjectId || !SAFE_UID_REGEX.test(decoded.uid)) {
    return null;
  }

  const cacheKey = `${decoded.uid}:${decoded.iat || 0}`;
  const cached = profileCache.get(cacheKey);
  if (cached && cached.expiresAtMs > Date.now()) {
    return cached.profile;
  }

  const encodedDb = encodeURIComponent(firestoreDatabaseId);
  const encodedUid = encodeURIComponent(decoded.uid);
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(firebaseProjectId)}/databases/${encodedDb}/documents/users/${encodedUid}`;

  try {
    const resp = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${idToken}`,
        Accept: 'application/json'
      },
      redirect: 'error',
      signal: AbortSignal.timeout(3000)
    });

    if (resp.status === 404) {
      profileCache.set(cacheKey, { profile: null, expiresAtMs: Date.now() + 5_000 });
      return null;
    }

    if (!resp.ok) {
      return null;
    }

    const docJson = (await resp.json()) as { fields?: Record<string, unknown> };
    const fields = docJson.fields;
    if (!fields) return null;

    const roleTemplate = normalizeRoleTemplate(extractFirestoreString(fields, 'roleTemplate'));
    const departmentId = extractFirestoreString(fields, 'departmentId') || 'UNASSIGNED';
    const scopes = extractFirestoreStringArray(fields, 'departmentScopes');
    const status = normalizeAccountStatus(extractFirestoreString(fields, 'status'));
    const explicitSensitive = extractFirestoreBool(fields, 'canViewSensitive');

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
          ? scopes
          : scopes.length > 0
          ? scopes
          : [departmentId],
      canViewSensitive: Boolean(explicitSensitive) && sensitiveEligibleRole,
      status
    };

    profileCache.set(cacheKey, {
      profile,
      expiresAtMs: Date.now() + PROFILE_CACHE_TTL_MS
    });
    return profile;
  } catch {
    return null;
  }
}

export async function authenticate(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    recordSecurityEvent({
      category: 'AUTH',
      action: 'AUTH_MISSING_BEARER',
      outcome: 'DENIED',
      detail: `Missing Bearer token on ${req.method} ${req.path}`
    });
    res.status(401).json({ error: 'Authentication required: missing Bearer token' });
    return;
  }

  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken) {
    res.status(401).json({ error: 'Authentication required: empty Bearer token' });
    return;
  }

  // Log & strictly ignore any legacy spoofed authorization headers
  if (req.headers['x-lhse-role'] || req.headers['x-lhse-dept'] || req.headers['x-lhse-status']) {
    recordSecurityEvent({
      category: 'AUTH',
      action: 'UNTRUSTED_AUTH_HEADERS_IGNORED',
      outcome: 'BLOCKED',
      detail: `Ignored untrusted x-lhse-* headers on ${req.method} ${req.path}`
    });
  }

  let decoded: DecodedIdToken;
  try {
    if (customTokenVerifier) {
      decoded = await customTokenVerifier(idToken);
    } else {
      const adminAuth = getFirebaseAdminAuth();
      if (!adminAuth) {
        res.status(503).json({ error: 'NOT_CONFIGURED: Firebase projectId unavailable' });
        return;
      }
      decoded = await adminAuth.verifyIdToken(idToken);
    }
  } catch {
    recordSecurityEvent({
      category: 'AUTH',
      action: 'AUTH_INVALID_OR_EXPIRED_TOKEN',
      outcome: 'DENIED',
      detail: `Invalid or expired Firebase ID token on ${req.method} ${req.path}`
    });
    res.status(401).json({ error: 'Invalid or expired Firebase ID token' });
    return;
  }

  if (!decoded.email_verified) {
    recordSecurityEvent({
      category: 'AUTH',
      action: 'AUTH_UNVERIFIED_EMAIL',
      outcome: 'DENIED',
      actorUid: decoded.uid,
      detail: 'Unverified email attempted enterprise API access'
    });
    res.status(403).json({ error: 'Email verification required before accessing enterprise API' });
    return;
  }

  // Enforce exp claim check defensively even when verifier mocks are injected
  if (typeof decoded.exp === 'number' && decoded.exp * 1000 < Date.now()) {
    recordSecurityEvent({
      category: 'AUTH',
      action: 'AUTH_TOKEN_EXPIRED',
      outcome: 'DENIED',
      actorUid: decoded.uid,
      detail: 'Expired ID token rejected'
    });
    res.status(401).json({ error: 'Invalid or expired Firebase ID token' });
    return;
  }

  const isBootAdmin = decoded.email === BOOTSTRAP_SUPER_ADMIN_EMAIL && Boolean(decoded.email_verified);
  const trustedProfile = customProfileResolver
    ? await customProfileResolver(decoded, idToken)
    : await fetchTrustedUserProfileFromFirestore(decoded, idToken);

  if (trustedProfile) {
    if (trustedProfile.status === 'DISABLED' || trustedProfile.status === 'SUSPENDED') {
      recordSecurityEvent({
        category: 'AUTH',
        action: `AUTH_ACCOUNT_${trustedProfile.status}`,
        outcome: 'DENIED',
        actorUid: decoded.uid,
        departmentId: trustedProfile.departmentId,
        detail: `Account status ${trustedProfile.status} blocked from API`
      });
      res.status(403).json({ error: `Account ${trustedProfile.status.toLowerCase()} by administrator` });
      return;
    }
    if (trustedProfile.status === 'INVITED') {
      recordSecurityEvent({
        category: 'AUTH',
        action: 'AUTH_ACCOUNT_INVITED_PENDING',
        outcome: 'DENIED',
        actorUid: decoded.uid,
        departmentId: trustedProfile.departmentId,
        detail: 'Unactivated invited account blocked from API'
      });
      res.status(403).json({ error: 'Account activation pending administrator approval' });
      return;
    }

    const effectiveRole: RoleTemplate =
      isBootAdmin && trustedProfile.roleTemplate === 'SUPER_ADMIN'
        ? 'SUPER_ADMIN'
        : normalizeRoleTemplate(trustedProfile.roleTemplate);

    req.authContext = {
      uid: decoded.uid,
      email: decoded.email || '',
      emailVerified: Boolean(decoded.email_verified),
      roleTemplate: effectiveRole,
      departmentId: trustedProfile.departmentId,
      departmentScopes: trustedProfile.departmentScopes,
      canViewSensitive:
        effectiveRole === 'SUPER_ADMIN' ||
        (trustedProfile.canViewSensitive &&
          ['HR_ADMIN', 'PAYROLL_ADMIN', 'FINANCE_REVIEWER'].includes(effectiveRole)),
      status: 'ACTIVE',
      token: decoded
    };
    next();
    return;
  }

  // Fallback ONLY when Firestore user document does not exist yet:
  // - Bootstrap verified admin gets SUPER_ADMIN
  // - All other verified users strictly receive least-privilege EMPLOYEE_USER (never elevated via headers)
  const fallbackRole: RoleTemplate = isBootAdmin ? 'SUPER_ADMIN' : 'EMPLOYEE_USER';
  req.authContext = {
    uid: decoded.uid,
    email: decoded.email || '',
    emailVerified: Boolean(decoded.email_verified),
    roleTemplate: fallbackRole,
    departmentId: isBootAdmin ? 'BOD' : 'UNASSIGNED',
    departmentScopes: isBootAdmin ? ['ADM-FIN', 'B-PLAN', 'FLY-ASH', 'DEV', 'AUDIT', 'BOD'] : [],
    canViewSensitive: isBootAdmin,
    status: 'ACTIVE',
    token: decoded
  };
  next();
}

const READ_ONLY_UNASSIGNED_MODULES: ReadonlyArray<MainModuleId> = [
  'hub',
  'dashboard',
  'hrm',
  'documents',
  'portal'
];

const READ_ONLY_UNASSIGNED_ACTIONS: ReadonlyArray<PermissionAction> = ['VIEW', 'DOWNLOAD'];

export function isReadOnlyUnassigned(ctx: AuthenticatedContext): boolean {
  return ctx.departmentId === 'UNASSIGNED' && ctx.roleTemplate === 'EMPLOYEE_USER';
}

export function authorizeModule(moduleId: MainModuleId) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const ctx = req.authContext;
    if (!ctx) {
      res.status(401).json({ error: 'Unauthenticated' });
      return;
    }
    if (isReadOnlyUnassigned(ctx) && !READ_ONLY_UNASSIGNED_MODULES.includes(moduleId)) {
      recordSecurityEvent({
        category: 'RBAC',
        action: 'UNASSIGNED_READ_ONLY_MODULE_BLOCKED',
        outcome: 'DENIED',
        actorUid: ctx.uid,
        departmentId: ctx.departmentId,
        detail: `Unassigned read-only user denied access to module ${moduleId}`
      });
      res.status(403).json({ error: 'Read-only onboarding account awaiting administrator department assignment' });
      return;
    }
    const allowed = ROLE_MODULE_MATRIX[ctx.roleTemplate] || [];
    if (!allowed.includes(moduleId)) {
      recordSecurityEvent({
        category: 'RBAC',
        action: 'MODULE_ACCESS_DENIED',
        outcome: 'DENIED',
        actorUid: ctx.uid,
        departmentId: ctx.departmentId,
        detail: `Role ${ctx.roleTemplate} denied access to module ${moduleId}`
      });
      res.status(403).json({ error: `Access denied to module: ${moduleId}` });
      return;
    }
    next();
  };
}

export function authorizeAction(action: PermissionAction) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const ctx = req.authContext;
    if (!ctx) {
      res.status(401).json({ error: 'Unauthenticated' });
      return;
    }
    if (isReadOnlyUnassigned(ctx) && !READ_ONLY_UNASSIGNED_ACTIONS.includes(action)) {
      recordSecurityEvent({
        category: 'RBAC',
        action: 'UNASSIGNED_READ_ONLY_ACTION_BLOCKED',
        outcome: 'DENIED',
        actorUid: ctx.uid,
        departmentId: ctx.departmentId,
        detail: `Unassigned read-only user denied mutating action ${action}`
      });
      res.status(403).json({
        error: 'Read-only onboarding account: administrator must assign an LHSE department before submitting or editing records'
      });
      return;
    }
    const allowed = ROLE_ACTION_MATRIX[ctx.roleTemplate] || [];
    if (!allowed.includes(action)) {
      recordSecurityEvent({
        category: 'RBAC',
        action: 'ACTION_DENIED',
        outcome: 'DENIED',
        actorUid: ctx.uid,
        departmentId: ctx.departmentId,
        detail: `Role ${ctx.roleTemplate} denied action ${action}`
      });
      res.status(403).json({ error: `Action denied: ${action}` });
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
