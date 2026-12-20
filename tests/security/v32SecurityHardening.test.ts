import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import { createEnterpriseApp, isCorsOriginAllowed, buildCspDirectives } from '../../server.ts';
import {
  invalidateUserProfileCache,
  setAuthTestHooks,
  type AuthenticatedContext,
  type ProfileLookupResult,
  type TrustedUserRecord
} from '../../server/middleware/auth.ts';
import {
  setWorkflowRecordLoaderTestHooks,
  type AuthoritativeWorkflowRecord
} from '../../server/services/workflowRecordLoader.ts';
import {
  issueDurableQrSession,
  resetQrSessionStoreForTest,
  setQrDurableStoreTestHook,
  verifyAndConsumeDurableQrSession,
  type DurableQrStoreAdapter
} from '../../server/security/qrSessionStore.ts';
import {
  QrSecretConfigurationError,
  signQrPayload
} from '../../server/services/domainEngines.ts';
import {
  parseAndScrubWorkbookBuffer,
  sanitizeImportedTextField
} from '../../server/imports/excelParser.ts';
import {
  computeAtomicLeaveBalanceUpdate,
  LeaveTransactionError,
  resolveLeaveYearStrict
} from '../../src/utils/leaveTransaction.ts';
import { classifyFirestoreConnectionError } from '../../src/firebase.ts';

interface HttpResp {
  status: number;
  headers: http.IncomingHttpHeaders;
  body: any;
  raw: string;
}

function makeDecodedToken(uid: string, email: string, emailVerified = true): DecodedIdToken {
  const nowSec = Math.floor(Date.now() / 1000);
  return {
    uid,
    sub: uid,
    email,
    email_verified: emailVerified,
    aud: 'algebraic-lambda-2szp9',
    iss: 'https://securetoken.google.com/algebraic-lambda-2szp9',
    iat: nowSec - 60,
    exp: nowSec + 3600,
    auth_time: nowSec - 60,
    firebase: { identities: { email: [email] }, sign_in_provider: 'google.com' }
  };
}

async function startTestApp(isProduction = false): Promise<{
  server: http.Server;
  baseUrl: string;
  close: () => Promise<void>;
}> {
  const app = createEnterpriseApp({ isProduction, disableRateLimit: true });
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    server,
    baseUrl: `http://127.0.0.1:${port}`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve()))
  };
}

async function reqJson(
  baseUrl: string,
  method: string,
  route: string,
  opts?: { headers?: Record<string, string>; body?: unknown }
): Promise<HttpResp> {
  const res = await fetch(`${baseUrl}${route}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(opts?.headers || {})
    },
    body: opts?.body !== undefined ? JSON.stringify(opts.body) : undefined
  });
  const raw = await res.text();
  let body: any = raw;
  try {
    body = JSON.parse(raw);
  } catch {
    // non-json
  }
  const headers: http.IncomingHttpHeaders = {};
  res.headers.forEach((v, k) => {
    headers[k.toLowerCase()] = v;
  });
  return { status: res.status, headers, body, raw };
}

describe('Smart-HR-Time Flow V3.2.0 — Security Hardening Regression Suite (V32-001..V32-008)', () => {
  const origNodeEnv = process.env.NODE_ENV;
  const origQrSecret = process.env.QR_SESSION_SECRET;
  const origAllowBootstrap = process.env.LHSE_ALLOW_BOOTSTRAP_ADMIN;
  const origDisableBootstrap = process.env.LHSE_DISABLE_BOOTSTRAP_ADMIN;
  const origAppUrl = process.env.APP_URL;
  const origAllowedCors = process.env.ALLOWED_CORS_ORIGINS;

  beforeEach(() => {
    invalidateUserProfileCache();
    resetQrSessionStoreForTest();
    setAuthTestHooks({ verifyToken: null, resolveProfile: null });
    setWorkflowRecordLoaderTestHooks({ loadRecord: null, loadDelegation: null, commitTransition: null });
  });

  afterEach(() => {
    process.env.NODE_ENV = origNodeEnv;
    if (origQrSecret === undefined) delete process.env.QR_SESSION_SECRET;
    else process.env.QR_SESSION_SECRET = origQrSecret;
    if (origAllowBootstrap === undefined) delete process.env.LHSE_ALLOW_BOOTSTRAP_ADMIN;
    else process.env.LHSE_ALLOW_BOOTSTRAP_ADMIN = origAllowBootstrap;
    if (origDisableBootstrap === undefined) delete process.env.LHSE_DISABLE_BOOTSTRAP_ADMIN;
    else process.env.LHSE_DISABLE_BOOTSTRAP_ADMIN = origDisableBootstrap;
    if (origAppUrl === undefined) delete process.env.APP_URL;
    else process.env.APP_URL = origAppUrl;
    if (origAllowedCors === undefined) delete process.env.ALLOWED_CORS_ORIGINS;
    else process.env.ALLOWED_CORS_ORIGINS = origAllowedCors;

    invalidateUserProfileCache();
    resetQrSessionStoreForTest();
    setAuthTestHooks({ verifyToken: null, resolveProfile: null });
    setWorkflowRecordLoaderTestHooks({ loadRecord: null, loadDelegation: null, commitTransition: null });
  });

  // =========================================================================
  // V32-001: Server-Authoritative Workflow Engine (No Client-Supplied Trust)
  // =========================================================================
  describe('V32-001: Server-Authoritative Workflow Transitions & Tamper Detection', () => {
    const hrTrustedRecord: TrustedUserRecord = {
      uid: 'uid-hr-01',
      roleTemplate: 'HR_ADMIN',
      departmentId: 'ADM-FIN',
      departmentScopes: ['ADM-FIN', 'DEV'],
      canViewSensitive: true,
      status: 'ACTIVE',
      tokenVersion: 1
    };

    it('blocks tampered client creatorUid/departmentId/currentStatus with 409 CLIENT_PAYLOAD_MISMATCH', async () => {
      const app = await startTestApp(false);
      try {
        setAuthTestHooks({
          verifyToken: async () => makeDecodedToken('uid-hr-01', 'hr.admin@lhse.la', true),
          resolveProfile: async (): Promise<ProfileLookupResult> => ({ status: 'FOUND', profile: hrTrustedRecord })
        });
        const persistedRecord: AuthoritativeWorkflowRecord = {
          collection: 'leave_requests',
          recordId: 'lr-2026-001',
          organizationId: 'LHSE',
          departmentId: 'DEV',
          currentStatus: 'SUBMITTED',
          creatorUid: 'uid-hr-01', // Actually created by caller -> self-approval attempt!
          approvedByUids: [],
          requiredApprovers: 1,
          version: 1,
          rawFields: {}
        };
        setWorkflowRecordLoaderTestHooks({
          loadRecord: async () => ({ status: 'FOUND', record: persistedRecord })
        });

        // Attacker lies about creatorUid to bypass maker-checker
        const tampered = await reqJson(app.baseUrl, 'POST', '/api/v1/workflows/transition', {
          headers: { Authorization: 'Bearer fake-hr-token' },
          body: {
            module: 'LEAVE',
            recordId: 'lr-2026-001',
            action: 'APPROVE',
            creatorUid: 'uid-someone-else',
            departmentId: 'DEV',
            currentStatus: 'SUBMITTED'
          }
        });
        expect(tampered.status).toBe(409);
        expect(tampered.body.code).toBe('CLIENT_PAYLOAD_MISMATCH');

        // Even when client omits hints completely, authoritative server record enforces maker-checker!
        const honest = await reqJson(app.baseUrl, 'POST', '/api/v1/workflows/transition', {
          headers: { Authorization: 'Bearer fake-hr-token' },
          body: {
            module: 'LEAVE',
            recordId: 'lr-2026-001',
            action: 'APPROVE'
          }
        });
        expect(honest.status).toBe(403);
        expect(honest.body.code).toBe('SELF_APPROVAL_PROHIBITED');
      } finally {
        await app.close();
      }
    });

    it('rejects stale expectedVersion with 409 VERSION_CONFLICT, missing records with 404, and replays idempotently', async () => {
      const app = await startTestApp(false);
      try {
        setAuthTestHooks({
          verifyToken: async () => makeDecodedToken('uid-hr-01', 'hr.admin@lhse.la', true),
          resolveProfile: async (): Promise<ProfileLookupResult> => ({ status: 'FOUND', profile: hrTrustedRecord })
        });
        setWorkflowRecordLoaderTestHooks({
          loadRecord: async (_mod, recId) => {
            if (recId === 'lr-missing') return { status: 'NOT_FOUND' };
            return {
              status: 'FOUND',
              record: {
                collection: 'leave_requests',
                recordId: recId,
                organizationId: 'LHSE',
                departmentId: 'DEV',
                currentStatus: 'SUBMITTED',
                creatorUid: 'uid-emp-99',
                approvedByUids: [],
                requiredApprovers: 1,
                version: 3,
                rawFields: {}
              }
            };
          }
        });

        const missing = await reqJson(app.baseUrl, 'POST', '/api/v1/workflows/transition', {
          headers: { Authorization: 'Bearer fake-hr-token' },
          body: { module: 'LEAVE', recordId: 'lr-missing', action: 'APPROVE' }
        });
        expect(missing.status).toBe(404);
        expect(missing.body.code).toBe('WORKFLOW_RECORD_NOT_FOUND');

        const stale = await reqJson(app.baseUrl, 'POST', '/api/v1/workflows/transition', {
          headers: { Authorization: 'Bearer fake-hr-token' },
          body: { module: 'LEAVE', recordId: 'lr-2026-002', action: 'APPROVE', expectedVersion: 2 }
        });
        expect(stale.status).toBe(409);
        expect(stale.body.code).toBe('VERSION_CONFLICT');
        expect(stale.body.currentVersion).toBe(3);

        const ok = await reqJson(app.baseUrl, 'POST', '/api/v1/workflows/transition', {
          headers: { Authorization: 'Bearer fake-hr-token', 'Idempotency-Key': 'idem-test-001' },
          body: { module: 'LEAVE', recordId: 'lr-2026-002', action: 'APPROVE', expectedVersion: 3 }
        });
        expect(ok.status).toBe(200);
        expect(ok.body.allowed).toBe(true);
        expect(ok.body.nextStatus).toBe('APPROVED');
        expect(ok.body.expectedNextVersion).toBe(4);

        // Idempotent replay returns cached result with X-Idempotent-Replay header
        const replay = await reqJson(app.baseUrl, 'POST', '/api/v1/workflows/transition', {
          headers: { Authorization: 'Bearer fake-hr-token', 'Idempotency-Key': 'idem-test-001' },
          body: { module: 'LEAVE', recordId: 'lr-2026-002', action: 'APPROVE', expectedVersion: 3 }
        });
        expect(replay.status).toBe(200);
        expect(replay.headers['x-idempotent-replay']).toBe('true');
      } finally {
        await app.close();
      }
    });
  });

  // =========================================================================
  // V32-002: Storage Rules Fail-Closed Contract
  // =========================================================================
  describe('V32-002: Firebase Storage Rules Hardening', () => {
    it('removes resource==null & hardcoded email bypasses, forbids list & update, and enforces active custom claims', () => {
      const storageRules = fs.readFileSync(path.resolve(process.cwd(), 'storage.rules'), 'utf8');
      expect(storageRules).not.toContain('resource == null ||');
      expect(storageRules).not.toContain("!('departmentId' in resource.metadata)");
      expect(storageRules).not.toContain('nokohn@gmail.com');
      expect(storageRules).toContain('allow list: if false;');
      expect(storageRules).toContain('allow update: if false;');
      expect(storageRules).toContain("request.auth.token.lhseStatus == 'ACTIVE'");
      expect(storageRules).toContain("request.resource.metadata.visibility in ['DEPARTMENT', 'PRIVATE']");
      expect(storageRules).toContain('request.resource.metadata.purpose == domain');
    });
  });

  // =========================================================================
  // V32-003: Auth Fail-Closed on Backend/Firestore Outage + Production Bootstrap Gate
  // =========================================================================
  describe('V32-003: Auth Fail-Closed & Controlled Bootstrap Admin', () => {
    it('fails closed with HTTP 503 when Firestore profile lookup is UNAVAILABLE even for bootstrap admin email', async () => {
      const app = await startTestApp(true);
      try {
        setAuthTestHooks({
          verifyToken: async () => makeDecodedToken('uid-admin', 'nokohn@gmail.com', true),
          resolveProfile: async (): Promise<ProfileLookupResult> => ({
            status: 'UNAVAILABLE',
            reason: 'FIRESTORE_LOOKUP_TIMEOUT'
          })
        });

        const res = await reqJson(app.baseUrl, 'POST', '/api/v1/kpi/calculate', {
          headers: { Authorization: 'Bearer fake-admin-token' },
          body: { indicators: [] }
        });
        expect(res.status).toBe(503);
        expect(res.body.code).toBe('AUTH_PROFILE_UNAVAILABLE');
      } finally {
        await app.close();
      }
    });

    it('permanently denies hardcoded email bootstrap elevation even when LHSE_ALLOW_BOOTSTRAP_ADMIN=true (V321-001)', async () => {
      process.env.NODE_ENV = 'production';
      delete process.env.LHSE_ALLOW_BOOTSTRAP_ADMIN;
      const app = await startTestApp(true);
      try {
        setAuthTestHooks({
          verifyToken: async () => makeDecodedToken('uid-admin', 'nokohn@gmail.com', true),
          resolveProfile: async (): Promise<ProfileLookupResult> => ({ status: 'CONFIRMED_NOT_FOUND' })
        });

        // Without users/{uid} doc, even formerly privileged email drops to UNASSIGNED read-only onboarding
        const denied = await reqJson(app.baseUrl, 'POST', '/api/v1/kpi/calculate', {
          headers: { Authorization: 'Bearer fake-admin-token' },
          body: { indicators: [] }
        });
        expect(denied.status).toBe(403);

        // Even if legacy env flag LHSE_ALLOW_BOOTSTRAP_ADMIN=true is set, V3.2.1 never elevates by email
        process.env.LHSE_ALLOW_BOOTSTRAP_ADMIN = 'true';
        invalidateUserProfileCache();
        const stillDenied = await reqJson(app.baseUrl, 'POST', '/api/v1/kpi/calculate', {
          headers: { Authorization: 'Bearer fake-admin-token' },
          body: {
            indicators: [
              { name: 'Safety', weightPercent: 100, targetValue: '100%', selfScore: 90, supervisorScore: 95 }
            ]
          }
        });
        expect(stillDenied.status).toBe(403);
      } finally {
        await app.close();
      }
    });

    it('restricts UNASSIGNED onboarding user to read-only hub/portal and blocks HRM/approvals writes', async () => {
      const app = await startTestApp(false);
      try {
        setAuthTestHooks({
          verifyToken: async () => makeDecodedToken('uid-new-user', 'new.staff@lhse.la', true),
          resolveProfile: async (): Promise<ProfileLookupResult> => ({ status: 'CONFIRMED_NOT_FOUND' })
        });

        const res = await reqJson(app.baseUrl, 'POST', '/api/v1/attendance/gps-verify', {
          headers: { Authorization: 'Bearer fake-new-token' },
          body: { userLat: 17.9685947, userLon: 102.607978, accuracyMeters: 5 }
        });
        expect(res.status).toBe(403);
      } finally {
        await app.close();
      }
    });
  });

  // =========================================================================
  // V32-004: Leave Fiscal Year Strictness, Accounting Invariant & Rules Hardening
  // =========================================================================
  describe('V32-004: Leave Fiscal Year, Balance Invariant & Firestore Rules Hardening', () => {
    it('derives year strictly from startDate and rejects cross-year leave requests', () => {
      expect(resolveLeaveYearStrict('2027-01-05', '2027-01-07')).toBe(2027);
      expect(() => resolveLeaveYearStrict('2026-12-30', '2027-01-03')).toThrowError(LeaveTransactionError);
      try {
        resolveLeaveYearStrict('2026-12-30', '2027-01-03');
      } catch (err) {
        expect((err as LeaveTransactionError).code).toBe('LEAVE_CROSS_YEAR_POLICY_REQUIRED');
      }
      expect(() => resolveLeaveYearStrict('2026-05-10', '2026-05-05')).toThrowError(LeaveTransactionError);
    });

    it('rejects cross-year balance mismatch and corrupted accounting invariant in computeAtomicLeaveBalanceUpdate', () => {
      const baseReq = {
        id: 'lr-fy-1',
        organizationId: 'LHSE',
        departmentId: 'ADM-FIN',
        employeeId: 'emp-1',
        leaveTypeId: 'lt-annual',
        startDate: '2027-02-01',
        endDate: '2027-02-02',
        daysRequested: 2,
        isPartialDay: false,
        reason: 'Annual leave',
        status: 'SUBMITTED' as const,
        createdAt: '2027-01-20T00:00:00.000Z',
        createdBy: 'uid-emp-1',
        version: 1
      };

      // Mismatched year (2026 balance passed for 2027 leave) -> MUST THROW!
      expect(() =>
        computeAtomicLeaveBalanceUpdate({
          request: baseReq,
          existingBalance: { id: 'lb-2026', year: 2026, openingBalance: 15, accrued: 0, used: 0, remaining: 15 },
          balanceDocId: 'lb-emp-1-lt-annual-2027',
          actorUid: 'uid-hr',
          year: 2027,
          nowIso: '2027-01-21T00:00:00.000Z'
        })
      ).toThrowError(LeaveTransactionError);

      // Corrupted balance accounting invariant (15 + 0 - 5 != 12) -> MUST THROW!
      expect(() =>
        computeAtomicLeaveBalanceUpdate({
          request: baseReq,
          existingBalance: { id: 'lb-2027', year: 2027, openingBalance: 15, accrued: 0, used: 5, remaining: 12 },
          balanceDocId: 'lb-emp-1-lt-annual-2027',
          actorUid: 'uid-hr',
          year: 2027,
          nowIso: '2027-01-21T00:00:00.000Z'
        })
      ).toThrowError(LeaveTransactionError);
    });

    it('enforces leave_requests/leave_balances immutability, accounting invariants, and UNASSIGNED isolation in firestore.rules', () => {
      const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
      expect(rules).toContain('function isValidLeaveRequest(data)');
      expect(rules).toContain('function isValidLeaveBalance(data)');
      expect(rules).toContain('(data.openingBalance + data.accrued - data.used - data.remaining) <= 0.01');
      expect(rules).toContain('incoming().version == existing().version + 1');
      expect(rules).toContain('function isValidAttendanceEvent(data)');
      expect(rules).toContain('function isValidQrSession(data)');
      expect(rules).toMatch(/match \/organizational_units\/\{unitId\}[\s\S]*?allow list: if isAssignedActiveUser\(\)/);
      expect(rules).toMatch(/match \/system_settings\/\{settingId\}[\s\S]*?allow list: if isAssignedActiveUser\(\)/);
    });
  });

  // =========================================================================
  // V32-005: Durable QR Session Persistence, Restart Replay Block & Production Secret Gate
  // =========================================================================
  describe('V32-005: QR Production Secret, Durable Replay Survival & Department Eligibility', () => {
    it('fails closed in production when QR_SESSION_SECRET is unset or shorter than 32 chars', () => {
      process.env.NODE_ENV = 'production';
      process.env.QR_SESSION_SECRET = 'too-short';
      expect(() => signQrPayload('qr-1', 'DEV', 'nonce-123', '2026-12-31T00:00:00.000Z')).toThrowError(
        QrSecretConfigurationError
      );
    });

    it('survives server restart via durable Firestore adapter and blocks replay + cross-department misuse', async () => {
      process.env.NODE_ENV = 'test';
      process.env.QR_SESSION_SECRET = 'lhse-v32-test-secret-key-minimum-32-characters-long';

      // Simulated Firestore persistence map surviving server restart
      const durableMap = new Map<string, any>();
      const mockAdapter: DurableQrStoreAdapter = {
        async createSession(session) {
          durableMap.set(session.id, { ...session, organizationId: 'LHSE', status: 'ACTIVE', updateTime: 't1' });
          return { ok: true };
        },
        async getSession(sessionId) {
          const doc = durableMap.get(sessionId);
          if (!doc) return { status: 'NOT_FOUND' };
          return { status: 'FOUND', doc: { ...doc } };
        },
        async consumeSession({ sessionId, consumedAt, consumedByUid, updateTime }) {
          const doc = durableMap.get(sessionId);
          if (!doc || doc.status !== 'ACTIVE' || doc.updateTime !== updateTime) {
            return { status: 'CONFLICT', error: 'Already consumed' };
          }
          doc.status = 'CONSUMED';
          doc.consumedAt = consumedAt;
          doc.consumedByUid = consumedByUid;
          doc.updateTime = 't2';
          return { status: 'CONSUMED' };
        }
      };

      const devAdmin: AuthenticatedContext = {
        uid: 'uid-dev-admin',
        email: 'dev.admin@lhse.la',
        emailVerified: true,
        roleTemplate: 'DEPARTMENT_ADMIN',
        departmentId: 'DEV',
        departmentScopes: ['DEV'],
        canViewSensitive: false,
        status: 'ACTIVE',
        tokenVersion: 1,
        token: makeDecodedToken('uid-dev-admin', 'dev.admin@lhse.la', true)
      };

      const devEmployee: AuthenticatedContext = {
        ...devAdmin,
        uid: 'uid-dev-emp',
        email: 'dev.emp@lhse.la',
        roleTemplate: 'EMPLOYEE_USER',
        token: makeDecodedToken('uid-dev-emp', 'dev.emp@lhse.la', true)
      };

      const auditEmployee: AuthenticatedContext = {
        ...devEmployee,
        uid: 'uid-audit-emp',
        email: 'audit.emp@lhse.la',
        departmentId: 'AUDIT',
        departmentScopes: ['AUDIT'],
        token: makeDecodedToken('uid-audit-emp', 'audit.emp@lhse.la', true)
      };

      setQrDurableStoreTestHook(mockAdapter);
      const issued = await issueDurableQrSession({
        departmentId: 'DEV',
        officeId: 'DEV-SITE-01', // Restricted non-HQ department kiosk
        ttlMinutes: 5,
        actor: devAdmin
      });
      expect(issued.durablePersisted).toBe(true);

      // Simulate server process restart (clear in-memory Maps, re-attach durable Firestore store)
      resetQrSessionStoreForTest();
      setQrDurableStoreTestHook(mockAdapter);

      // Cross-department user cannot consume a DEV-SITE-01 kiosk QR
      const wrongDept = await verifyAndConsumeDurableQrSession({
        id: issued.id,
        departmentId: issued.departmentId,
        nonce: issued.nonce,
        expiresAt: issued.expiresAt,
        signature: issued.signature,
        actor: auditEmployee
      });
      expect(wrongDept.valid).toBe(false);
      expect(wrongDept.code).toBe('QR_DEPARTMENT_MISMATCH');

      // Eligible DEV employee consumes successfully after server restart
      const firstUse = await verifyAndConsumeDurableQrSession({
        id: issued.id,
        departmentId: issued.departmentId,
        nonce: issued.nonce,
        expiresAt: issued.expiresAt,
        signature: issued.signature,
        actor: devEmployee
      });
      expect(firstUse.valid).toBe(true);
      expect(firstUse.durableVerified).toBe(true);

      // Simulate ANOTHER server restart -> replay MUST still be blocked by durable store!
      resetQrSessionStoreForTest();
      setQrDurableStoreTestHook(mockAdapter);
      const replayAfterRestart = await verifyAndConsumeDurableQrSession({
        id: issued.id,
        departmentId: issued.departmentId,
        nonce: issued.nonce,
        expiresAt: issued.expiresAt,
        signature: issued.signature,
        actor: devEmployee
      });
      expect(replayAfterRestart.valid).toBe(false);
      expect(replayAfterRestart.code).toBe('QR_REPLAY_DETECTED');
    });
  });

  // =========================================================================
  // V32-006: Strict CORS Allowlist (No *.run.app), JSON 404, CSP & /ready
  // =========================================================================
  describe('V32-006: Strict CORS, CSP, JSON 404 & Readiness Endpoint', () => {
    it('rejects arbitrary *.run.app origins and returns 403 on disallowed OPTIONS preflight', async () => {
      process.env.APP_URL = 'https://ais-pre-lhse.asia-southeast1.run.app';
      expect(isCorsOriginAllowed('https://evil-attacker.run.app', 'ais-pre-lhse.asia-southeast1.run.app', 'https', true)).toBe(false);
      expect(isCorsOriginAllowed('https://ais-pre-lhse.asia-southeast1.run.app', 'ais-pre-lhse.asia-southeast1.run.app', 'https', true)).toBe(true);

      const cspProd = buildCspDirectives(true);
      expect(cspProd.connectSrc).not.toContain('https://*.run.app');
      expect(cspProd.frameAncestors).not.toContain('https://*.run.app');
      expect(cspProd.frameAncestors).toContain('https://aistudio.google.com');

      const app = await startTestApp(true);
      try {
        const preflightBad = await reqJson(app.baseUrl, 'OPTIONS', '/api/v1/health', {
          headers: { Origin: 'https://evil-attacker.run.app' }
        });
        expect(preflightBad.status).toBe(403);
        expect(preflightBad.body.code).toBe('CORS_ORIGIN_DENIED');
        expect(preflightBad.headers['access-control-allow-origin']).toBeUndefined();

        const preflightGood = await reqJson(app.baseUrl, 'OPTIONS', '/api/v1/health', {
          headers: { Origin: 'https://ais-pre-lhse.asia-southeast1.run.app' }
        });
        expect(preflightGood.status).toBe(204);
        expect(preflightGood.headers['access-control-allow-origin']).toBe('https://ais-pre-lhse.asia-southeast1.run.app');

        // Unauthenticated unknown /api/v1/* is blocked by auth middleware (no route enumeration)
        const unauthV1 = await reqJson(app.baseUrl, 'GET', '/api/v1/non-existent-endpoint');
        expect(unauthV1.status).toBe(401);
        expect(unauthV1.headers['x-correlation-id']).toBeTruthy();

        // Unknown /api/* route returns explicit JSON 404 with correlation ID (never SPA HTML)
        const notFound = await reqJson(app.baseUrl, 'GET', '/api/non-existent-endpoint');
        expect(notFound.status).toBe(404);
        expect(notFound.body.code).toBe('NOT_FOUND');
        expect(notFound.headers['x-correlation-id']).toBeTruthy();

        // Non-preflight disallowed Origin GET must ALSO return 403 CORS_ORIGIN_DENIED + Cache-Control: no-store
        const getBadOrigin = await reqJson(app.baseUrl, 'GET', '/api/v1/health', {
          headers: { Origin: 'https://evil-attacker.example' }
        });
        expect(getBadOrigin.status).toBe(403);
        expect(getBadOrigin.body.code).toBe('CORS_ORIGIN_DENIED');
        expect(getBadOrigin.headers['cache-control']).toBe('no-store');

        // /api/v1/health reports version 3.2.2 with Cache-Control: no-store
        const health = await reqJson(app.baseUrl, 'GET', '/api/v1/health');
        expect(health.status).toBe(200);
        expect(health.body.version).toBe('3.2.2');
        expect(health.headers['cache-control']).toBe('no-store');
      } finally {
        await app.close();
      }
    });
  });

  // =========================================================================
  // V32-007: Honest Firestore Connection Classification & PII-Free Error Logs
  // =========================================================================
  describe('V32-007: Honest Firestore Connection Diagnostics & PII Minimization', () => {
    it('never reports connected=true on permission-denied, unavailable, or unconfigured errors', () => {
      const denied = classifyFirestoreConnectionError({ code: 'permission-denied', message: 'Missing or insufficient permissions' });
      expect(denied.connected).toBe(false);
      expect(denied.status).toBe('ACCESS_DENIED');

      const offline = classifyFirestoreConnectionError({ code: 'unavailable', message: 'the client is offline' });
      expect(offline.connected).toBe(false);
      expect(offline.status).toBe('UNAVAILABLE');

      const notCfg = classifyFirestoreConnectionError({ code: 'failed-precondition', message: 'Database not found' });
      expect(notCfg.connected).toBe(false);
      expect(notCfg.status).toBe('NOT_CONFIGURED');
    });

    it('does not leak raw email addresses in src/firebase.ts handleFirestoreError', () => {
      const firebaseSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/firebase.ts'), 'utf8');
      expect(firebaseSrc).not.toContain('email: auth.currentUser?.email');
      expect(firebaseSrc).not.toContain('email: provider.email');
    });
  });

  // =========================================================================
  // V32-008 / Phase 5: Excel Parser Formula Injection & Resource Bounds
  // =========================================================================
  describe('Phase 5: Excel Parser Bounds & Formula-Injection Sanitization', () => {
    it('neutralizes formula injection prefixes and rejects oversized column workbooks', async () => {
      expect(sanitizeImportedTextField('=CMD|\' /C calc\'!A0')).toBe("'=CMD|' /C calc'!A0");
      expect(sanitizeImportedTextField('+SUM(A1:A5)')).toBe("'+SUM(A1:A5)");
      expect(sanitizeImportedTextField('ທ້າວ ສົມຊາຍ')).toBe('ທ້າວ ສົມຊາຍ');

      // Build workbook exceeding MAX_COLUMNS_PER_SHEET (50)
      const wb = new ExcelJS.Workbook();
      const ws = wb.addWorksheet('ພັດທະນາ');
      const wideRow = Array.from({ length: 55 }, (_, i) => `Col_${i + 1}`);
      ws.getRow(4).values = wideRow;
      const buf = Buffer.from(await wb.xlsx.writeBuffer());
      await expect(parseAndScrubWorkbookBuffer(buf, 'wide.xlsx')).rejects.toThrow(/column limit/i);
    });
  });
});
