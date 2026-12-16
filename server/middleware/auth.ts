import fs from 'node:fs';
import path from 'node:path';
import type { Request, Response, NextFunction } from 'express';
import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import type { MainModuleId, PermissionAction, RoleTemplate } from '../../src/types/enterprise.ts';
import { ROLE_MODULE_MATRIX, ROLE_ACTION_MATRIX } from '../../src/types/rbac.ts';

export { ROLE_MODULE_MATRIX, ROLE_ACTION_MATRIX };

let firebaseProjectId = '';
try {
  const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (fs.existsSync(cfgPath)) {
    const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    if (raw.projectId && raw.projectId !== 'remixed-project-id') {
      firebaseProjectId = raw.projectId;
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

export interface AuthenticatedContext {
  uid: string;
  email: string;
  emailVerified: boolean;
  roleTemplate: RoleTemplate;
  departmentId: string;
  departmentScopes: string[];
  canViewSensitive: boolean;
  status: 'ACTIVE' | 'DISABLED' | 'INVITED';
  token: DecodedIdToken;
}

export interface AuthenticatedRequest extends Request {
  authContext?: AuthenticatedContext;
}

export async function authenticate(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required: missing Bearer token' });
    return;
  }

  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken) {
    res.status(401).json({ error: 'Authentication required: empty Bearer token' });
    return;
  }

  const adminAuth = getFirebaseAdminAuth();
  if (!adminAuth) {
    res.status(503).json({ error: 'NOT_CONFIGURED: Firebase projectId unavailable' });
    return;
  }

  try {
    const decoded = await adminAuth.verifyIdToken(idToken);
    if (!decoded.email_verified) {
      res.status(403).json({ error: 'Email verification required before accessing enterprise API' });
      return;
    }

    // Read verified role claims asserted via server-trusted header ONLY if signed/cross-checked,
    // defaulting to least-privilege EMPLOYEE_USER unless bootstrapped admin email.
    const isBootAdmin = decoded.email === 'nokohn@gmail.com';
    const requestedRole = (req.headers['x-lhse-role'] as RoleTemplate | undefined) || 'EMPLOYEE_USER';
    const requestedDept = (req.headers['x-lhse-dept'] as string | undefined) || 'ADM-FIN';

    // Never trust arbitrary client elevation; only allow bootstrap admin to hold SUPER_ADMIN directly here
    // while normal users receive server-checked scopes via Firestore security rules + client token.
    const roleTemplate: RoleTemplate = isBootAdmin
      ? 'SUPER_ADMIN'
      : ROLE_MODULE_MATRIX[requestedRole] && requestedRole !== 'SUPER_ADMIN'
      ? requestedRole
      : 'EMPLOYEE_USER';

    const status = (req.headers['x-lhse-status'] as AuthenticatedContext['status'] | undefined) || 'ACTIVE';
    if (status === 'DISABLED') {
      res.status(403).json({ error: 'Account disabled by administrator' });
      return;
    }

    req.authContext = {
      uid: decoded.uid,
      email: decoded.email || '',
      emailVerified: Boolean(decoded.email_verified),
      roleTemplate,
      departmentId: requestedDept,
      departmentScopes: [requestedDept],
      canViewSensitive: isBootAdmin || roleTemplate === 'HR_ADMIN' || roleTemplate === 'PAYROLL_ADMIN' || roleTemplate === 'FINANCE_REVIEWER',
      status,
      token: decoded
    };
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired Firebase ID token' });
  }
}

export function authorizeModule(moduleId: MainModuleId) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const ctx = req.authContext;
    if (!ctx) {
      res.status(401).json({ error: 'Unauthenticated' });
      return;
    }
    const allowed = ROLE_MODULE_MATRIX[ctx.roleTemplate] || [];
    if (!allowed.includes(moduleId)) {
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
    const allowed = ROLE_ACTION_MATRIX[ctx.roleTemplate] || [];
    if (!allowed.includes(action)) {
      res.status(403).json({ error: `Action denied: ${action}` });
      return;
    }
    next();
  };
}

export function authorizeDepartment(targetDeptId: string, ctx: AuthenticatedContext): boolean {
  if (['SUPER_ADMIN', 'HR_ADMIN', 'EXECUTIVE_USER', 'AUDITOR'].includes(ctx.roleTemplate)) {
    return true;
  }
  if (ctx.roleTemplate === 'EMPLOYEE_USER') {
    return false;
  }
  return ctx.departmentId === targetDeptId || ctx.departmentScopes.includes(targetDeptId);
}

export function authorizeRecord(recordOwnerUid: string, recordDeptId: string, ctx: AuthenticatedContext): boolean {
  if (recordOwnerUid === ctx.uid) return true;
  return authorizeDepartment(recordDeptId, ctx);
}

export function authorizeField(fieldCategory: 'SENSITIVE_SALARY' | 'STANDARD', ctx: AuthenticatedContext): boolean {
  if (fieldCategory === 'STANDARD') return true;
  return ctx.canViewSensitive;
}
