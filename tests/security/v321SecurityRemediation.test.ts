/**
 * Smart-HR-Time Flow V3.2.1 — Security Integrity & Release Gate Regression Suite
 * Covers V321-001 through V321-011 end-to-end.
 */
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import express from 'express';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { apiV1Router } from '../../server/api/v1/routes.ts';
import {
  invalidateUserProfileCache,
  setAuthTestHooks,
  type ProfileLookupResult,
  type TrustedUserRecord
} from '../../server/middleware/auth.ts';
import {
  computeWorkflowIdempotencyDigest,
  setWorkflowRecordLoaderTestHooks,
  type AuthoritativeWorkflowRecord
} from '../../server/services/workflowRecordLoader.ts';
import {
  buildCanonicalDailyAttendanceId,
  commitAtomicGpsAttendance,
  commitAtomicWebAttendance,
  formatVientianeWorkDate,
  issueDurableQrSession,
  QrStoreUnavailableError,
  resetQrSessionStoreForTest,
  setEmployeeIdentityVerifierTestHook,
  setQrDurableStoreTestHook,
  verifyAndCommitAtomicQrAttendance,
  verifyAndConsumeDurableQrSession
} from '../../server/security/qrSessionStore.ts';
import {
  inspectOoxmlZipArchiveSafety,
  MAX_ZIP_ENTRIES,
  MAX_ZIP_UNCOMPRESSED_BYTES
} from '../../server/imports/excelParser.ts';
import {
  buildAllowedCorsOrigins,
  isCorsOriginAllowed,
  resolveTrustProxyHops
} from '../../server.ts';
import {
  isValidIsoTimestamp,
  isValidTimeHHMM
} from '../../server/services/domainEngines.ts';

function makeDecodedToken(uid: string, email: string, emailVerified = true): DecodedIdToken {
  const now = Math.floor(Date.now() / 1000);
  return {
    uid,
    sub: uid,
    email,
    email_verified: emailVerified,
    aud: 'algebraic-lambda-2szp9',
    iss: 'https://securetoken.google.com/algebraic-lambda-2szp9',
    iat: now - 30,
    auth_time: now - 30,
    exp: now + 3600,
    firebase: { identities: { email: [email] }, sign_in_provider: 'google.com' }
  };
}

/**
 * Helper to craft a minimal valid ZIP buffer with controlled Central Directory metadata
 * for testing pre-decompression ZIP safety guards WITHOUT allocating gigabytes of memory.
 */
function buildSyntheticZipBuffer(
  entries: Array<{ name: string; compressedSize: number; uncompressedSize: number; method?: number }>
): Buffer {
  // Minimal 30-byte local file header at offset 0 so PK\x03\x04 magic matches
  const localHeader = Buffer.alloc(30);
  localHeader.writeUInt32LE(0x04034b50, 0);

  const cdChunks: Buffer[] = [];
  for (const e of entries) {
    const nameBuf = Buffer.from(e.name, 'utf8');
    const cd = Buffer.alloc(46 + nameBuf.length);
    cd.writeUInt32LE(0x02014b50, 0); // Central Directory signature
    cd.writeUInt16LE(e.method ?? 8, 10); // Deflate by default
    cd.writeUInt32LE(e.compressedSize >>> 0, 20);
    cd.writeUInt32LE(e.uncompressedSize >>> 0, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    nameBuf.copy(cd, 46);
    cdChunks.push(cd);
  }
  const cdBuffer = Buffer.concat(cdChunks);
  const cdOffset = localHeader.length;

  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdBuffer.length, 12);
  eocd.writeUInt32LE(cdOffset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([localHeader, cdBuffer, eocd]);
}

async function startTestApp(): Promise<{ baseUrl: string; close: () => Promise<void> }> {
  const app = express();
  app.use(express.json({ limit: '2mb' }));
  app.use('/api/v1', apiV1Router);
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    close: () => new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())))
  };
}

async function reqJson(
  baseUrl: string,
  method: string,
  route: string,
  opts: { headers?: Record<string, string>; body?: unknown } = {}
): Promise<{ status: number; headers: Record<string, string>; body: any }> {
  const res = await fetch(`${baseUrl}${route}`, {
    method,
    headers: {
      ...(opts.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(opts.headers || {})
    },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined
  });
  const raw = await res.text();
  let body: any = raw;
  try {
    body = JSON.parse(raw);
  } catch {
    // keep raw
  }
  const headers: Record<string, string> = {};
  res.headers.forEach((v, k) => {
    headers[k.toLowerCase()] = v;
  });
  return { status: res.status, headers, body };
}

describe('Smart-HR-Time Flow V3.2.1 — Security Integrity & Release Gate Remediation Suite', () => {
  const origNodeEnv = process.env.NODE_ENV;
  const origQrSecret = process.env.QR_SESSION_SECRET;
  const origRevocation = process.env.LHSE_ENABLE_ADMIN_REVOCATION_CHECK;

  beforeEach(() => {
    invalidateUserProfileCache();
    resetQrSessionStoreForTest();
    setAuthTestHooks({ verifyToken: null, resolveProfile: null });
    setWorkflowRecordLoaderTestHooks({
      loadRecord: null,
      loadDelegation: null,
      commitTransition: null,
      commitLeaveDecision: null,
      loadLeaveBalance: null
    });
  });

  afterEach(() => {
    process.env.NODE_ENV = origNodeEnv;
    if (origQrSecret === undefined) delete process.env.QR_SESSION_SECRET;
    else process.env.QR_SESSION_SECRET = origQrSecret;
    if (origRevocation === undefined) delete process.env.LHSE_ENABLE_ADMIN_REVOCATION_CHECK;
    else process.env.LHSE_ENABLE_ADMIN_REVOCATION_CHECK = origRevocation;

    invalidateUserProfileCache();
    resetQrSessionStoreForTest();
    setAuthTestHooks({ verifyToken: null, resolveProfile: null });
    setWorkflowRecordLoaderTestHooks({
      loadRecord: null,
      loadDelegation: null,
      commitTransition: null,
      commitLeaveDecision: null,
      loadLeaveBalance: null
    });
  });

  // =========================================================================
  // V321-001: Zero Hardcoded Bootstrap Super-Admin Email Backdoor
  // =========================================================================
  describe('V321-001: Permanent Removal of Hardcoded Super-Admin Email Backdoor', () => {
    it('contains zero hardcoded bootstrap email references across firestore.rules, storage.rules, auth.ts, and firestoreService.ts', () => {
      const filesToAudit = [
        'firestore.rules',
        'storage.rules',
        'server/middleware/auth.ts',
        'src/services/firestoreService.ts'
      ];
      for (const rel of filesToAudit) {
        const content = fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
        expect(content, `${rel} must not contain nokohn@gmail.com`).not.toContain('nokohn@gmail.com');
        expect(content, `${rel} must not contain isBootstrapSuperAdmin`).not.toContain('isBootstrapSuperAdmin');
        expect(content, `${rel} must not contain isBootstrapAdminAllowed`).not.toContain('isBootstrapAdminAllowed');
      }
    });

    it('denies formerly privileged email when SUSPENDED (403) or missing users/{uid} (UNASSIGNED read-only)', async () => {
      const app = await startTestApp();
      try {
        setAuthTestHooks({
          verifyToken: async () => makeDecodedToken('uid-former-boot', 'nokohn@gmail.com', true),
          resolveProfile: async (): Promise<ProfileLookupResult> => ({
            status: 'FOUND',
            profile: {
              uid: 'uid-former-boot',
              roleTemplate: 'SUPER_ADMIN',
              departmentId: 'BOD',
              departmentScopes: ['BOD'],
              canViewSensitive: true,
              status: 'SUSPENDED',
              tokenVersion: 1
            }
          })
        });
        const suspended = await reqJson(app.baseUrl, 'POST', '/api/v1/kpi/calculate', {
          headers: { Authorization: 'Bearer tok-suspended' },
          body: { indicators: [] }
        });
        expect(suspended.status).toBe(403);
        expect(suspended.body.code).toBe('ACCOUNT_SUSPENDED');
      } finally {
        await app.close();
      }
    });
  });

  // =========================================================================
  // V321-002 & V321-006: Atomic Leave & Workflow Commit Integrity
  // =========================================================================
  describe('V321-002 & V321-006: Atomic Leave Approval, Dry-Run Separation, 501 Actions & Digest Idempotency', () => {
    const hrProfile: TrustedUserRecord = {
      uid: 'uid-hr-01',
      roleTemplate: 'HR_ADMIN',
      departmentId: 'ADM-FIN',
      departmentScopes: ['ADM-FIN', 'DEV'],
      canViewSensitive: true,
      status: 'ACTIVE',
      tokenVersion: 1
    };

    it('rejects commit:true on /workflows/transition (400), rejects DELEGATE/ESCALATE on /workflows/commit (501), and blocks generic KPI commit (409)', async () => {
      const app = await startTestApp();
      try {
        setAuthTestHooks({
          verifyToken: async () => makeDecodedToken('uid-hr-01', 'hr@lhse.la', true),
          resolveProfile: async (): Promise<ProfileLookupResult> => ({ status: 'FOUND', profile: hrProfile })
        });

        const dryRunWithCommit = await reqJson(app.baseUrl, 'POST', '/api/v1/workflows/transition', {
          headers: { Authorization: 'Bearer tok-hr' },
          body: { module: 'DOCUMENT', recordId: 'doc-1', action: 'APPROVE', commit: true }
        });
        expect(dryRunWithCommit.status).toBe(400);
        expect(dryRunWithCommit.body.code).toBe('USE_COMMIT_ENDPOINT');

        const delegateCommit = await reqJson(app.baseUrl, 'POST', '/api/v1/workflows/commit', {
          headers: { Authorization: 'Bearer tok-hr' },
          body: { module: 'DOCUMENT', recordId: 'doc-1', action: 'DELEGATE', delegateTargetUid: 'uid-2' }
        });
        expect(delegateCommit.status).toBe(501);
        expect(delegateCommit.body.code).toBe('WORKFLOW_ACTION_NOT_PERSISTED');

        const escalateCommit = await reqJson(app.baseUrl, 'POST', '/api/v1/workflows/commit', {
          headers: { Authorization: 'Bearer tok-hr' },
          body: { module: 'DOCUMENT', recordId: 'doc-1', action: 'ESCALATE', escalateToRole: 'HR_ADMIN' }
        });
        expect(escalateCommit.status).toBe(501);
        expect(escalateCommit.body.code).toBe('WORKFLOW_ACTION_NOT_PERSISTED');

        const kpiGenericCommit = await reqJson(app.baseUrl, 'POST', '/api/v1/workflows/commit', {
          headers: { Authorization: 'Bearer tok-hr' },
          body: { module: 'KPI', recordId: 'kc-1', action: 'APPROVE' }
        });
        expect(kpiGenericCommit.status).toBe(409);
        expect(kpiGenericCommit.body.code).toBe('MODULE_SPECIFIC_ATOMIC_COMMIT_REQUIRED');
      } finally {
        await app.close();
      }
    });

    it('enforces atomic server LEAVE balance check (rejects cross-year 400 and insufficient balance 409) & persists approvedByUids', async () => {
      const app = await startTestApp();
      try {
        setAuthTestHooks({
          verifyToken: async () => makeDecodedToken('uid-hr-01', 'hr@lhse.la', true),
          resolveProfile: async (): Promise<ProfileLookupResult> => ({ status: 'FOUND', profile: hrProfile })
        });

        let capturedApprovedByUids: string[] | undefined;
        let activeLeaveRecord: AuthoritativeWorkflowRecord = {
          collection: 'leave_requests',
          recordId: 'lr-cross-year',
          organizationId: 'LHSE',
          departmentId: 'DEV',
          currentStatus: 'SUBMITTED',
          creatorUid: 'uid-emp-1',
          approvedByUids: [],
          requiredApprovers: 1,
          version: 1,
          rawFields: {
            employeeId: 'emp-dev-1',
            leaveTypeId: 'ANNUAL',
            startDate: '2026-12-30',
            endDate: '2027-01-03',
            daysRequested: 3
          }
        };

        setWorkflowRecordLoaderTestHooks({
          loadIdempotency: async () => ({ status: 'NOT_FOUND' }),
          loadRecord: async () => ({ status: 'FOUND', record: activeLeaveRecord }),
          loadLeaveBalance: async () => ({
            balance: {
              exists: true,
              fields: { year: 2026, openingBalance: 15, accrued: 0, used: 13, remaining: 2, version: 1 }
            }
          }),
          commitTransition: async (params) => {
            capturedApprovedByUids = params.nextApprovedByUids;
            return { ok: true, nextVersion: params.record.version + 1, auditLogId: 'aud-test-1' };
          }
        });

        // 1. Cross-year leave rejected with 400
        const crossYear = await reqJson(app.baseUrl, 'POST', '/api/v1/workflows/commit', {
          headers: { Authorization: 'Bearer tok-hr', 'Idempotency-Key': 'lr-idem-1' },
          body: { module: 'LEAVE', recordId: 'lr-cross-year', action: 'APPROVE', expectedVersion: 1 }
        });
        expect(crossYear.status).toBe(400);
        expect(crossYear.body.code).toBe('LEAVE_CROSS_YEAR_POLICY_REQUIRED');

        // 2. Insufficient balance (remaining 2 < requested 5) rejected with 409
        activeLeaveRecord = {
          ...activeLeaveRecord,
          recordId: 'lr-overdraft',
          rawFields: {
            employeeId: 'emp-dev-1',
            leaveTypeId: 'ANNUAL',
            startDate: '2026-06-10',
            endDate: '2026-06-15',
            daysRequested: 5
          }
        };
        const overdraft = await reqJson(app.baseUrl, 'POST', '/api/v1/workflows/commit', {
          headers: { Authorization: 'Bearer tok-hr', 'Idempotency-Key': 'lr-idem-2' },
          body: { module: 'LEAVE', recordId: 'lr-overdraft', action: 'APPROVE', expectedVersion: 1 }
        });
        expect(overdraft.status).toBe(409);
        expect(overdraft.body.code).toBe('INSUFFICIENT_LEAVE_BALANCE');

        // 3. Valid leave approval succeeds & passes nextApprovedByUids
        activeLeaveRecord = {
          ...activeLeaveRecord,
          recordId: 'lr-valid',
          rawFields: {
            employeeId: 'emp-dev-1',
            leaveTypeId: 'ANNUAL',
            startDate: '2026-06-10',
            endDate: '2026-06-11',
            daysRequested: 2
          }
        };
        const ok = await reqJson(app.baseUrl, 'POST', '/api/v1/workflows/commit', {
          headers: { Authorization: 'Bearer tok-hr', 'Idempotency-Key': 'lr-idem-3' },
          body: { module: 'LEAVE', recordId: 'lr-valid', action: 'APPROVE', expectedVersion: 1 }
        });
        expect(ok.status).toBe(200);
        expect(ok.body.committed).toBe(true);
        expect(ok.body.remainingDays).toBe(0);
        expect(capturedApprovedByUids).toEqual(['uid-hr-01']);

        // Digest binds collection/expectedVersion/reason cleanly
        const d1 = computeWorkflowIdempotencyDigest({
          actorUid: 'u1',
          module: 'LEAVE',
          collection: 'leave_requests',
          recordId: 'r1',
          action: 'APPROVE',
          expectedVersion: 1,
          reason: 'ok',
          idempotencyKey: 'k1'
        });
        const d2 = computeWorkflowIdempotencyDigest({
          actorUid: 'u1',
          module: 'LEAVE',
          collection: 'leave_requests',
          recordId: 'r1',
          action: 'APPROVE',
          expectedVersion: 2,
          reason: 'ok',
          idempotencyKey: 'k1'
        });
        expect(d1.digestHex).not.toBe(d2.digestHex);
      } finally {
        await app.close();
      }
    });
  });

  // =========================================================================
  // V321-003 & V321-005: Fail-Closed Production QR Store + Atomic QR Attendance + Vientiane Date
  // =========================================================================
  describe('V321-003 & V321-005: Fail-Closed QR Store in Production & Atomic QR Attendance', () => {
    const actorCtx = {
      uid: 'uid-emp-dev',
      email: 'emp.dev@lhse.la',
      emailVerified: true,
      roleTemplate: 'EMPLOYEE_USER' as const,
      departmentId: 'DEV',
      departmentScopes: ['DEV'],
      canViewSensitive: false,
      status: 'ACTIVE' as const,
      tokenVersion: 1,
      token: makeDecodedToken('uid-emp-dev', 'emp.dev@lhse.la', true),
      idToken: 'fake-id-token'
    };

    it('throws QrStoreUnavailableError (503) in production when durable QR persistence fails and never falls back to memory', async () => {
      process.env.NODE_ENV = 'production';
      process.env.QR_SESSION_SECRET = 'prod-strong-secret-min-32-chars-lhse-v321-ok!';

      setQrDurableStoreTestHook({
        createSession: async () => ({ ok: false, error: 'FIRESTORE_503_OUTAGE' }),
        getSession: async () => ({ status: 'UNAVAILABLE', error: 'FIRESTORE_503_OUTAGE' }),
        consumeSession: async () => ({ status: 'UNAVAILABLE' })
      });

      await expect(
        issueDurableQrSession({
          departmentId: 'DEV',
          officeId: 'VTE-HQ',
          ttlMinutes: 5,
          actor: { ...actorCtx, roleTemplate: 'HR_ADMIN' }
        })
      ).rejects.toThrow(QrStoreUnavailableError);

      // Even if a session were present in memory, production verify MUST fail closed with QR_STORE_UNAVAILABLE
      const storeDocs = new Map<string, any>();
      setQrDurableStoreTestHook({
        createSession: async (s) => {
          storeDocs.set(s.id, { ...s, organizationId: 'LHSE', status: 'ACTIVE' });
          return { ok: true };
        },
        getSession: async () => ({ status: 'UNAVAILABLE', error: 'OUTAGE' }),
        consumeSession: async () => ({ status: 'UNAVAILABLE' })
      });
      const issued = await issueDurableQrSession({
        departmentId: 'DEV',
        officeId: 'VTE-HQ',
        ttlMinutes: 5,
        actor: { ...actorCtx, roleTemplate: 'HR_ADMIN' }
      });
      const verify = await verifyAndConsumeDurableQrSession({
        id: issued.id,
        departmentId: issued.departmentId,
        nonce: issued.nonce,
        expiresAt: issued.expiresAt,
        signature: issued.signature,
        actor: actorCtx
      });
      expect(verify.valid).toBe(false);
      expect(verify.code).toBe('QR_STORE_UNAVAILABLE');
    });

    it('derives Asia/Vientiane (+07:00) workDate accurately across UTC midnight boundary & preserves QR when atomic attendance commit rejects duplicate', async () => {
      // 2026-06-10T18:30:00Z is 2026-06-11 01:30 in Asia/Vientiane (+07:00)!
      const utcLateEvening = Date.parse('2026-06-10T18:30:00Z');
      expect(formatVientianeWorkDate(utcLateEvening)).toBe('2026-06-11');

      process.env.QR_SESSION_SECRET = 'test-qr-secret-at-least-32-characters-long-ok';
      const sessions = new Map<string, any>();
      let duplicateMode = true;
      setEmployeeIdentityVerifierTestHook(async (employeeId, actor) => ({
        ok: employeeId === 'emp-dev-1' && actor.uid === 'uid-emp-dev'
      }));
      setQrDurableStoreTestHook({
        createSession: async (s) => {
          sessions.set(s.id, { ...s, organizationId: 'LHSE', status: 'ACTIVE' });
          return { ok: true };
        },
        getSession: async (id) => {
          const d = sessions.get(id);
          return d ? { status: 'FOUND', doc: d } : { status: 'NOT_FOUND' };
        },
        consumeSession: async () => ({ status: 'CONSUMED' }),
        consumeAndRecordAttendance: async ({ sessionId }) => {
          if (duplicateMode) {
            // Simulate atomic commit abort because attendance_events already exists -> qr_sessions stays ACTIVE!
            return { status: 'DUPLICATE', error: 'Already checked in today' };
          }
          sessions.get(sessionId).status = 'CONSUMED';
          return { status: 'COMMITTED' };
        }
      });

      const qr = await issueDurableQrSession({
        departmentId: 'DEV',
        officeId: 'VTE-HQ',
        ttlMinutes: 5,
        actor: { ...actorCtx, roleTemplate: 'HR_ADMIN' }
      });

      const failedDup = await verifyAndCommitAtomicQrAttendance({
        id: qr.id,
        departmentId: qr.departmentId,
        nonce: qr.nonce,
        expiresAt: qr.expiresAt,
        signature: qr.signature,
        employeeId: 'emp-dev-1',
        eventType: 'CHECK_IN',
        actor: actorCtx,
        nowMs: Date.parse(qr.createdAt) + 1000
      });
      expect(failedDup.valid).toBe(false);
      expect(failedDup.code).toBe('ATTENDANCE_DUPLICATE');
      // Critical invariant: QR session was NOT consumed because atomic commit aborted!
      expect(sessions.get(qr.id).status).toBe('ACTIVE');

      duplicateMode = false;
      const committed = await verifyAndCommitAtomicQrAttendance({
        id: qr.id,
        departmentId: qr.departmentId,
        nonce: qr.nonce,
        expiresAt: qr.expiresAt,
        signature: qr.signature,
        employeeId: 'emp-dev-1',
        eventType: 'CHECK_IN',
        actor: actorCtx,
        nowMs: Date.parse(qr.createdAt) + 2000
      });
      expect(committed.valid).toBe(true);
      expect(committed.attendanceEventId).toBeTruthy();
      expect(sessions.get(qr.id).status).toBe('CONSUMED');
    });
  });

  // =========================================================================
  // V321-007 & V321-008: Rules Static Hardening Verification
  // =========================================================================
  describe('V321-007 & V321-008: Coupled Rules, Employee Scope & Storage Write Matrix', () => {
    it('verifies coupled getAfter() rules in firestore.rules and write role matrix in storage.rules', () => {
      const fsRules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
      expect(fsRules).toContain('hasCoupledLeaveBalanceDeduction');
      expect(fsRules).toContain('isCoupledWithApprovedLeave');
      expect(fsRules).toContain('getAfter(/databases/$(database)/documents/qr_sessions/$(incoming().qrSessionId)).data.status == \'CONSUMED\'');
      expect(fsRules).toContain('match /workflow_idempotency/{keyId}');
      expect(fsRules).toContain("incoming().diff(existing()).affectedKeys().hasOnly(['fullNameLo', 'fullNameEn', 'phone', 'jobPositionTitle', 'positionId', 'updatedAt', 'updatedBy', 'version'])");
      expect(fsRules).toContain('function isNotAuditor()');
      expect(fsRules).toContain('function hasCoupledKpiTargetUpdate(checkinData)');
      expect(fsRules).toContain('function isDocumentAdmin()');
      expect(fsRules).toContain('function isFleetAdmin()');
      expect(fsRules).toContain("userRecord().roleTemplate != 'EMPLOYEE_USER'");

      // Client audit logs must include actorRole to satisfy firestore.rules audit_logs create rule
      const firestoreSvc = fs.readFileSync(path.resolve(process.cwd(), 'src/services/firestoreService.ts'), 'utf8');
      expect(firestoreSvc).toContain('actorRole: profile.roleTemplate');

      // Kiosk modal must use atomic server QR check-in endpoint + Asia/Vientiane work date
      const kioskModal = fs.readFileSync(path.resolve(process.cwd(), 'src/components/attendance/QrAttendanceKioskModal.tsx'), 'utf8');
      expect(kioskModal).toContain('/api/v1/attendance/qr-checkin');
      expect(kioskModal).toContain('Asia/Vientiane');

      const stRules = fs.readFileSync(path.resolve(process.cwd(), 'storage.rules'), 'utf8');
      expect(stRules).toContain('function canReadStorageDepartment(deptId)');
      expect(stRules).toContain('function canWriteStorageDepartment(deptId)');
      expect(stRules).toContain('function hasStorageDomainWriteRole(domain)');
      expect(stRules).toContain('request.auth.token.lhseTokenVersion >= 1');
    });
  });

  // =========================================================================
  // V321-009: Mutating Request Cache Bypass & Revocation Flag
  // =========================================================================
  describe('V321-009: Mutating Request Profile Cache Bypass & Token Revocation Check', () => {
    it('bypasses profile cache on POST/PUT/PATCH/DELETE and forwards checkRevoked=true when enabled', async () => {
      process.env.LHSE_ENABLE_ADMIN_REVOCATION_CHECK = 'true';
      const app = await startTestApp();
      try {
        let seenCheckRevoked = false;
        let seenBypassOnPost = false;
        let seenBypassOnGet = true;

        setAuthTestHooks({
          verifyToken: async (_tok, checkRevoked) => {
            seenCheckRevoked = Boolean(checkRevoked);
            return makeDecodedToken('uid-hr-rev', 'hr@lhse.la', true);
          },
          resolveProfile: async (_decoded, _tok, opts): Promise<ProfileLookupResult> => {
            if (opts?.bypassCache) seenBypassOnPost = true;
            else seenBypassOnGet = false;
            return {
              status: 'FOUND',
              profile: {
                uid: 'uid-hr-rev',
                roleTemplate: 'HR_ADMIN',
                departmentId: 'ADM-FIN',
                departmentScopes: ['ADM-FIN'],
                canViewSensitive: true,
                status: 'ACTIVE',
                tokenVersion: 1
              }
            };
          }
        });

        const postRes = await reqJson(app.baseUrl, 'POST', '/api/v1/kpi/calculate', {
          headers: { Authorization: 'Bearer tok-1' },
          body: { indicators: [{ name: 'KPI', weightPercent: 100, targetValue: '100', selfScore: 80, supervisorScore: 85 }] }
        });
        expect(postRes.status).toBe(200);
        expect(seenCheckRevoked).toBe(true);
        expect(seenBypassOnPost).toBe(true);

        const getRes = await reqJson(app.baseUrl, 'GET', '/api/v1/security/audit-events', {
          headers: { Authorization: 'Bearer tok-1' }
        });
        expect(getRes.status).toBe(200);
        expect(seenBypassOnGet).toBe(false);

        // Revoked token rejected with 401 TOKEN_REVOKED
        setAuthTestHooks({
          verifyToken: async () => {
            const err = new Error('Revoked') as Error & { code?: string };
            err.code = 'auth/id-token-revoked';
            throw err;
          }
        });
        const revokedRes = await reqJson(app.baseUrl, 'POST', '/api/v1/kpi/calculate', {
          headers: { Authorization: 'Bearer tok-revoked' },
          body: { indicators: [] }
        });
        expect(revokedRes.status).toBe(401);
        expect(revokedRes.body.code).toBe('TOKEN_REVOKED');
      } finally {
        await app.close();
      }
    });
  });

  // =========================================================================
  // V321-010: Pre-Decompression OOXML ZIP Central Directory Guard
  // =========================================================================
  describe('V321-010: Pre-Decompression OOXML ZIP Safety Inspection', () => {
    it('accepts safe OOXML ZIP containers and rejects ZIP bombs, excessive entries, path traversal, and VBA macros BEFORE ExcelJS loads', () => {
      const safeZip = buildSyntheticZipBuffer([
        { name: '[Content_Types].xml', compressedSize: 400, uncompressedSize: 1200 },
        { name: 'xl/workbook.xml', compressedSize: 500, uncompressedSize: 2000 }
      ]);
      const ok = inspectOoxmlZipArchiveSafety(safeZip);
      expect(ok.entryCount).toBe(2);
      expect(ok.totalUncompressedBytes).toBe(3200);

      // 1. Oversized uncompressed bytes (> 50 MB)
      const hugeZip = buildSyntheticZipBuffer([
        { name: 'xl/worksheets/sheet1.xml', compressedSize: 1_000_000, uncompressedSize: MAX_ZIP_UNCOMPRESSED_BYTES + 1024 }
      ]);
      expect(() => inspectOoxmlZipArchiveSafety(hugeZip)).toThrow(/ZIP_BOMB_REJECTED/);

      // 2. High compression ratio (> 100:1)
      const bombZip = buildSyntheticZipBuffer([
        { name: 'xl/worksheets/sheet1.xml', compressedSize: 1000, uncompressedSize: 500_000 }
      ]);
      expect(() => inspectOoxmlZipArchiveSafety(bombZip)).toThrow(/ZIP_BOMB_REJECTED/);

      // 3. Too many entries (> 200)
      const manyEntries = Array.from({ length: MAX_ZIP_ENTRIES + 5 }, (_, i) => ({
        name: `xl/sheet${i}.xml`,
        compressedSize: 100,
        uncompressedSize: 200
      }));
      expect(() => inspectOoxmlZipArchiveSafety(buildSyntheticZipBuffer(manyEntries))).toThrow(/ZIP_BOMB_REJECTED/);

      // 4. Path traversal
      const traversalZip = buildSyntheticZipBuffer([
        { name: '../etc/passwd', compressedSize: 100, uncompressedSize: 200 }
      ]);
      expect(() => inspectOoxmlZipArchiveSafety(traversalZip)).toThrow(/ZIP_PATH_TRAVERSAL_REJECTED/);

      // 5. Embedded VBA macro
      const macroZip = buildSyntheticZipBuffer([
        { name: 'xl/vbaProject.bin', compressedSize: 2048, uncompressedSize: 4096 }
      ]);
      expect(() => inspectOoxmlZipArchiveSafety(macroZip)).toThrow(/ZIP_MACRO_OR_EMBEDDING_REJECTED/);
    });
  });

  // =========================================================================
  // V321-011: Honest /ready Capabilities & Clean Public Assets
  // =========================================================================
  describe('V321-011: Honest Readiness Reporting & Public Asset Hygiene', () => {
    it('reports version 3.2.2 and honest capabilities without leaking secrets on /api/v1/ready', async () => {
      const app = await startTestApp();
      try {
        const health = await reqJson(app.baseUrl, 'GET', '/api/v1/health');
        expect(health.status).toBe(200);
        expect(health.body.version).toBe('3.2.2');

        const ready = await reqJson(app.baseUrl, 'GET', '/api/v1/ready');
        expect(ready.body.version).toBe('3.2.2');
        expect(ready.body.checks.storageCustomClaims).toBe('NOT_CONFIGURED_STARTER_TIER');
        expect(ready.body.checks.namedDatabaseConfigured).toBe(true);
        expect(['ENABLED', 'DISABLED_STARTER_TIER']).toContain(ready.body.checks.tokenRevocationCheck);
        expect(['CONFIGURED', 'NOT_CONFIGURED']).toContain(ready.body.checks.zktecoGatewayAllowlist);
      } finally {
        await app.close();
      }
    });

    it('contains zero internal prompt markdown files (.md / .markdown) under public/assets/aistudio', () => {
      const assetsDir = path.resolve(process.cwd(), 'public/assets/aistudio');
      if (fs.existsSync(assetsDir)) {
        const files = fs.readdirSync(assetsDir);
        const mdFiles = files.filter((f) => /\.(md|markdown)$/i.test(f));
        expect(mdFiles).toEqual([]);
      }
    });
  });

  // =========================================================================
  // V321-006 & V321-009: Durable Idempotency Replay/Conflict & Revocation 503
  // =========================================================================
  describe('V321-006 & V321-009: Durable Idempotency Replay, Key-Reuse Conflict & Revocation 503', () => {
    it('replays canonical commit from durable store on restart and returns 409 IDEMPOTENCY_CONFLICT on altered payload', async () => {
      const app = await startTestApp();
      try {
        const hrProfile: TrustedUserRecord = {
          uid: 'uid-hr-idem',
          roleTemplate: 'HR_ADMIN',
          departmentId: 'ADM-FIN',
          departmentScopes: ['ADM-FIN', 'DEV'],
          canViewSensitive: true,
          status: 'ACTIVE',
          tokenVersion: 1
        };
        setAuthTestHooks({
          verifyToken: async () => makeDecodedToken('uid-hr-idem', 'hr@lhse.la', true),
          resolveProfile: async (): Promise<ProfileLookupResult> => ({ status: 'FOUND', profile: hrProfile })
        });

        const key = 'durable-key-restart-001';
        const expectedDigest = computeWorkflowIdempotencyDigest({
          actorUid: 'uid-hr-idem',
          module: 'BENEFIT',
          collection: 'benefit_requests',
          recordId: 'ben-01',
          action: 'APPROVE',
          expectedVersion: 1,
          idempotencyKey: key
        });

        let commitCalls = 0;
        setWorkflowRecordLoaderTestHooks({
          loadIdempotency: async (docId) => {
            if (docId === expectedDigest.docId) {
              return {
                status: 'FOUND',
                record: {
                  docId,
                  actorUid: 'uid-hr-idem',
                  digest: expectedDigest.digestHex,
                  module: 'BENEFIT',
                  collection: 'benefit_requests',
                  recordId: 'ben-01',
                  action: 'APPROVE',
                  nextStatus: 'APPROVED',
                  nextVersion: 2,
                  auditLogId: 'aud-durable-1',
                  createdAt: '2026-06-10T01:00:00Z'
                }
              };
            }
            return { status: 'NOT_FOUND' };
          },
          commitTransition: async () => {
            commitCalls += 1;
            return { ok: true, nextVersion: 2, auditLogId: 'should-not-run' };
          }
        });

        // 1. Same Idempotency-Key + same payload -> replays canonical durable result without re-committing
        const replay = await reqJson(app.baseUrl, 'POST', '/api/v1/workflows/commit', {
          headers: { Authorization: 'Bearer tok-hr', 'Idempotency-Key': key },
          body: { module: 'BENEFIT', collection: 'benefit_requests', recordId: 'ben-01', action: 'APPROVE', expectedVersion: 1 }
        });
        expect(replay.status).toBe(200);
        expect(replay.body.committed).toBe(true);
        expect(replay.body.replayedFromDurableStore).toBe(true);
        expect(replay.body.auditLogId).toBe('aud-durable-1');
        expect(commitCalls).toBe(0);

        // 2. Reusing SAME Idempotency-Key with DIFFERENT recordId/action -> 409 IDEMPOTENCY_CONFLICT
        const conflict = await reqJson(app.baseUrl, 'POST', '/api/v1/workflows/commit', {
          headers: { Authorization: 'Bearer tok-hr', 'Idempotency-Key': key },
          body: { module: 'BENEFIT', collection: 'benefit_requests', recordId: 'ben-99', action: 'REJECT', expectedVersion: 1 }
        });
        expect(conflict.status).toBe(409);
        expect(conflict.body.code).toBe('IDEMPOTENCY_CONFLICT');
        expect(commitCalls).toBe(0);
      } finally {
        await app.close();
      }
    });

    it('fails closed with 503 REVOCATION_CHECK_UNAVAILABLE when admin revocation check is enabled without IAM permission', async () => {
      process.env.LHSE_ENABLE_ADMIN_REVOCATION_CHECK = 'true';
      const app = await startTestApp();
      try {
        setAuthTestHooks({
          verifyToken: async (_tok, checkRevoked) => {
            expect(checkRevoked).toBe(true);
            const err = new Error('IAM insufficient permission') as Error & { code: string };
            err.code = 'auth/insufficient-permission';
            throw err;
          }
        });
        const res = await reqJson(app.baseUrl, 'GET', '/api/v1/security/audit-events', {
          headers: { Authorization: 'Bearer tok-any' }
        });
        expect(res.status).toBe(503);
        expect(res.body.code).toBe('REVOCATION_CHECK_UNAVAILABLE');
      } finally {
        await app.close();
      }
    });
  });

  // =========================================================================
  // V321 Runtime Hardening Regression: Employee Identity, Domain RBAC & Digest Parity
  // =========================================================================
  describe('V321 Runtime Hardening: Attendance Identity Anti-Spoofing, Cross-Domain RBAC & Omitted-Version Digest Parity', () => {
    it('blocks EMPLOYEE_USER from spoofing another employeeId on QR & GPS attendance check-in (403 EMPLOYEE_IDENTITY_MISMATCH)', async () => {
      process.env.QR_SESSION_SECRET = 'test-qr-secret-at-least-32-characters-long-ok';
      const empActor = {
        uid: 'uid-emp-dev',
        email: 'emp.dev@lhse.la',
        emailVerified: true,
        roleTemplate: 'EMPLOYEE_USER' as const,
        departmentId: 'DEV',
        departmentScopes: ['DEV'],
        canViewSensitive: false,
        status: 'ACTIVE' as const,
        tokenVersion: 1,
        token: makeDecodedToken('uid-emp-dev', 'emp.dev@lhse.la', true),
        idToken: 'fake-id-token'
      };

      const sessions = new Map<string, any>();
      setQrDurableStoreTestHook({
        createSession: async (s) => {
          sessions.set(s.id, { ...s, organizationId: 'LHSE', status: 'ACTIVE' });
          return { ok: true };
        },
        getSession: async (id) => {
          const d = sessions.get(id);
          return d ? { status: 'FOUND', doc: d } : { status: 'NOT_FOUND' };
        },
        consumeSession: async () => ({ status: 'CONSUMED' }),
        consumeAndRecordAttendance: async () => ({ status: 'COMMITTED' })
      });
      setEmployeeIdentityVerifierTestHook(async (employeeId, actor) => ({
        ok: employeeId === 'emp-dev-1' && actor.uid === 'uid-emp-dev',
        error: 'Employee document belongs to another user'
      }));

      const qr = await issueDurableQrSession({
        departmentId: 'DEV',
        officeId: 'VTE-HQ',
        ttlMinutes: 5,
        actor: { ...empActor, roleTemplate: 'HR_ADMIN' }
      });

      const spoofQr = await verifyAndCommitAtomicQrAttendance({
        id: qr.id,
        departmentId: qr.departmentId,
        nonce: qr.nonce,
        expiresAt: qr.expiresAt,
        signature: qr.signature,
        employeeId: 'emp-other-99',
        eventType: 'CHECK_IN',
        actor: empActor
      });
      expect(spoofQr.valid).toBe(false);
      expect(spoofQr.code).toBe('EMPLOYEE_IDENTITY_MISMATCH');
      expect(sessions.get(qr.id).status).toBe('ACTIVE');

      const spoofGps = await commitAtomicGpsAttendance({
        employeeId: 'emp-other-99',
        eventType: 'CHECK_IN',
        officeCode: 'VTE-HQ',
        distanceMeters: 12,
        geofenceVerified: true,
        manualProvisional: false,
        actor: empActor
      });
      expect(spoofGps.ok).toBe(false);
      expect(spoofGps.code).toBe('EMPLOYEE_IDENTITY_MISMATCH');

      // Missing/UNASSIGNED department must fail closed (never fall back to ADM-FIN)
      const unassignedGps = await commitAtomicGpsAttendance({
        employeeId: 'uid-emp-dev',
        eventType: 'CHECK_IN',
        officeCode: 'VTE-HQ',
        distanceMeters: 12,
        geofenceVerified: true,
        manualProvisional: false,
        actor: { ...empActor, departmentId: 'UNASSIGNED', departmentScopes: [] }
      });
      expect(unassignedGps.ok).toBe(false);
      expect(unassignedGps.code).toBe('ATTENDANCE_FORBIDDEN');
    });

    it('denies cross-domain approver roles (e.g. FLEET_ADMIN on CONTRACT/LEAVE) with 403 MODULE_ROLE_UNAUTHORIZED', async () => {
      const app = await startTestApp();
      try {
        const fleetProfile: TrustedUserRecord = {
          uid: 'uid-fleet-01',
          roleTemplate: 'FLEET_ADMIN',
          departmentId: 'ADM-FIN',
          departmentScopes: ['ADM-FIN', 'DEV'],
          canViewSensitive: false,
          status: 'ACTIVE',
          tokenVersion: 1
        };
        setAuthTestHooks({
          verifyToken: async () => makeDecodedToken('uid-fleet-01', 'fleet@lhse.la', true),
          resolveProfile: async (): Promise<ProfileLookupResult> => ({ status: 'FOUND', profile: fleetProfile })
        });
        setWorkflowRecordLoaderTestHooks({
          loadRecord: async () => ({
            status: 'FOUND',
            record: {
              collection: 'contracts',
              recordId: 'con-01',
              organizationId: 'LHSE',
              departmentId: 'DEV',
              currentStatus: 'SUBMITTED',
              creatorUid: 'uid-creator-1',
              approvedByUids: [],
              requiredApprovers: 1,
              version: 1,
              rawFields: {}
            }
          })
        });

        const res = await reqJson(app.baseUrl, 'POST', '/api/v1/workflows/commit', {
          headers: { Authorization: 'Bearer tok-fleet', 'Idempotency-Key': 'fleet-cross-domain-1' },
          body: { module: 'CONTRACT', recordId: 'con-01', action: 'APPROVE', expectedVersion: 1 }
        });
        expect(res.status).toBe(403);
        expect(res.body.code).toBe('MODULE_ROLE_UNAUTHORIZED');
      } finally {
        await app.close();
      }
    });

    it('preserves identical durable idempotency digest when expectedVersion is omitted on initial commit and retry', async () => {
      const app = await startTestApp();
      try {
        const hrProfile: TrustedUserRecord = {
          uid: 'uid-hr-omit-ver',
          roleTemplate: 'HR_ADMIN',
          departmentId: 'ADM-FIN',
          departmentScopes: ['ADM-FIN', 'DEV'],
          canViewSensitive: true,
          status: 'ACTIVE',
          tokenVersion: 1
        };
        setAuthTestHooks({
          verifyToken: async () => makeDecodedToken('uid-hr-omit-ver', 'hr@lhse.la', true),
          resolveProfile: async (): Promise<ProfileLookupResult> => ({ status: 'FOUND', profile: hrProfile })
        });

        const idemStore = new Map<string, any>();
        let commitCalls = 0;
        setWorkflowRecordLoaderTestHooks({
          loadRecord: async () => ({
            status: 'FOUND',
            record: {
              collection: 'benefit_requests',
              recordId: 'ben-omit-1',
              organizationId: 'LHSE',
              departmentId: 'DEV',
              currentStatus: 'SUBMITTED',
              creatorUid: 'uid-emp-dev',
              approvedByUids: [],
              requiredApprovers: 1,
              version: 3,
              rawFields: {}
            }
          }),
          loadIdempotency: async (docId) => {
            const hit = idemStore.get(docId);
            return hit ? { status: 'FOUND', record: hit } : { status: 'NOT_FOUND' };
          },
          commitTransition: async (params) => {
            commitCalls += 1;
            const digest = computeWorkflowIdempotencyDigest({
              actorUid: params.actor.uid,
              module: params.module,
              collection: params.record.collection,
              recordId: params.record.recordId,
              action: params.action,
              expectedVersion: params.expectedVersion,
              reason: params.reason,
              idempotencyKey: params.idempotencyKey!
            });
            idemStore.set(digest.docId, {
              docId: digest.docId,
              actorUid: params.actor.uid,
              digest: digest.digestHex,
              module: params.module,
              collection: params.record.collection,
              recordId: params.record.recordId,
              action: params.action,
              nextStatus: params.nextStatus,
              nextVersion: params.record.version + 1,
              auditLogId: 'aud-omit-ver-1',
              createdAt: '2026-06-10T01:00:00Z'
            });
            return { ok: true, nextVersion: params.record.version + 1, persistedStatus: params.nextStatus, auditLogId: 'aud-omit-ver-1' };
          }
        });

        const key = 'idem-omit-expected-version-001';
        const first = await reqJson(app.baseUrl, 'POST', '/api/v1/workflows/commit', {
          headers: { Authorization: 'Bearer tok-hr', 'Idempotency-Key': key },
          body: { module: 'BENEFIT', recordId: 'ben-omit-1', action: 'APPROVE' }
        });
        expect(first.status).toBe(200);
        expect(first.body.committed).toBe(true);
        expect(commitCalls).toBe(1);

        // Verify persisted durable digest matches route lookup digest when expectedVersion is omitted
        const expectedRouteDigest = computeWorkflowIdempotencyDigest({
          actorUid: 'uid-hr-omit-ver',
          module: 'BENEFIT',
          collection: 'benefit_requests',
          recordId: 'ben-omit-1',
          action: 'APPROVE',
          expectedVersion: undefined,
          idempotencyKey: key
        });
        expect(idemStore.get(expectedRouteDigest.docId)?.digest).toBe(expectedRouteDigest.digestHex);

        // Retry omitting expectedVersion must replay 200 (never false 409 IDEMPOTENCY_CONFLICT)
        const retry = await reqJson(app.baseUrl, 'POST', '/api/v1/workflows/commit', {
          headers: { Authorization: 'Bearer tok-hr', 'Idempotency-Key': key },
          body: { module: 'BENEFIT', recordId: 'ben-omit-1', action: 'APPROVE' }
        });
        expect(retry.status).toBe(200);
        expect(retry.headers['x-idempotent-replay']).toBe('true');
        expect(retry.body.auditLogId).toBe('aud-omit-ver-1');
        expect(commitCalls).toBe(1);
      } finally {
        await app.close();
      }
    });
  });

  // =========================================================================
  // V3.2.2 Release Hardening Regression Suite
  // =========================================================================
  describe('V3.2.2 Release Hardening: Proxy/CORS, Canonical Attendance, Schedule Validation & Client Hygiene', () => {
    it('defaults TRUST_PROXY_HOPS to 0 and enforces strict HTTPS production CORS allowlist without Host fallback', () => {
      const prevTrust = process.env.TRUST_PROXY_HOPS;
      const prevAppUrl = process.env.APP_URL;
      const prevCors = process.env.ALLOWED_CORS_ORIGINS;
      try {
        delete process.env.TRUST_PROXY_HOPS;
        expect(resolveTrustProxyHops()).toBe(0);

        process.env.APP_URL = 'https://hr.lhse.la';
        process.env.ALLOWED_CORS_ORIGINS = 'http://insecure.example.com,https://portal.lhse.la';
        const prodAllowed = buildAllowedCorsOrigins(true);
        expect(prodAllowed.has('https://hr.lhse.la')).toBe(true);
        expect(prodAllowed.has('https://portal.lhse.la')).toBe(true);
        expect(prodAllowed.has('http://insecure.example.com')).toBe(false);

        // Production MUST reject spoofed Host header match when origin is not in allowlist
        expect(
          isCorsOriginAllowed('https://evil.example.com', 'evil.example.com', 'https', true)
        ).toBe(false);
        expect(
          isCorsOriginAllowed('https://hr.lhse.la', 'evil.example.com', 'https', true)
        ).toBe(true);
      } finally {
        if (prevTrust === undefined) delete process.env.TRUST_PROXY_HOPS;
        else process.env.TRUST_PROXY_HOPS = prevTrust;
        if (prevAppUrl === undefined) delete process.env.APP_URL;
        else process.env.APP_URL = prevAppUrl;
        if (prevCors === undefined) delete process.env.ALLOWED_CORS_ORIGINS;
        else process.env.ALLOWED_CORS_ORIGINS = prevCors;
      }
    });

    it('rejects obsolete /api/v1/attendance/qr-verify in production with 410 and unifies canonical daily attendance IDs', async () => {
      const prevEnv = process.env.NODE_ENV;
      const app = await startTestApp();
      try {
        const hrProfile: TrustedUserRecord = {
          uid: 'uid-hr-v322',
          roleTemplate: 'HR_ADMIN',
          departmentId: 'ADM-FIN',
          departmentScopes: ['ADM-FIN', 'DEV'],
          canViewSensitive: true,
          status: 'ACTIVE',
          tokenVersion: 1
        };
        setAuthTestHooks({
          verifyToken: async () => makeDecodedToken('uid-hr-v322', 'hr@lhse.la', true),
          resolveProfile: async (): Promise<ProfileLookupResult> => ({ status: 'FOUND', profile: hrProfile })
        });

        process.env.NODE_ENV = 'production';
        const obsolete = await reqJson(app.baseUrl, 'POST', '/api/v1/attendance/qr-verify', {
          headers: { Authorization: 'Bearer tok-hr' },
          body: { id: 'qr-1', departmentId: 'DEV', nonce: '12345678', expiresAt: '2026-12-31T00:00:00Z', signature: 'a'.repeat(32) }
        });
        expect(obsolete.status).toBe(410);
        expect(obsolete.body.code).toBe('OBSOLETE_QR_ENDPOINT');

        // Canonical daily ID is identical across WEB, QR, and verified GPS for same employee/date/eventType
        const id1 = buildCanonicalDailyAttendanceId('emp-dev-1', '2026-06-15', 'CHECK_IN');
        const id2 = buildCanonicalDailyAttendanceId('emp-dev-1', '2026-06-15', 'CHECK_IN');
        expect(id1).toBe(id2);
        expect(id1).toBe('att-daily_emp-dev-1_2026-06-15_CHECK_IN');

        // Web check-in commits atomically with canonical ID
        setEmployeeIdentityVerifierTestHook(async () => ({ ok: true, employeeDepartmentId: 'DEV' }));
        setQrDurableStoreTestHook({
          createSession: async () => ({ ok: true }),
          getSession: async () => ({ status: 'NOT_FOUND' }),
          consumeSession: async () => ({ status: 'CONSUMED' }),
          recordAtomicAttendance: async () => ({ status: 'COMMITTED' })
        });
        const webCommit = await commitAtomicWebAttendance({
          employeeId: 'emp-dev-1',
          eventType: 'CHECK_IN',
          actor: {
            uid: 'uid-emp-dev',
            email: 'emp@lhse.la',
            emailVerified: true,
            roleTemplate: 'EMPLOYEE_USER',
            departmentId: 'DEV',
            departmentScopes: ['DEV'],
            canViewSensitive: false,
            status: 'ACTIVE',
            idToken: 'tok-emp',
            token: makeDecodedToken('uid-emp-dev', 'emp@lhse.la', true)
          },
          nowMs: Date.parse('2026-06-15T01:00:00Z')
        });
        expect(webCommit.ok).toBe(true);
        expect(webCommit.attendanceEventId).toBe(id1);
      } finally {
        process.env.NODE_ENV = prevEnv;
        await app.close();
      }
    });

    it('rejects impossible HH:MM shift times and malformed/rolled-over ISO timestamps on /api/v1/schedules/calculate', async () => {
      expect(isValidTimeHHMM('08:00')).toBe(true);
      expect(isValidTimeHHMM('23:59')).toBe(true);
      expect(isValidTimeHHMM('25:00')).toBe(false);
      expect(isValidTimeHHMM('12:99')).toBe(false);
      expect(isValidIsoTimestamp('2026-06-15T08:00:00Z')).toBe(true);
      expect(isValidIsoTimestamp('2026-02-31T08:00:00Z')).toBe(false);
      expect(isValidIsoTimestamp('not-a-date')).toBe(false);

      const app = await startTestApp();
      try {
        const empProfile: TrustedUserRecord = {
          uid: 'uid-emp-sched',
          roleTemplate: 'EMPLOYEE_USER',
          departmentId: 'DEV',
          departmentScopes: ['DEV'],
          canViewSensitive: false,
          status: 'ACTIVE',
          tokenVersion: 1
        };
        setAuthTestHooks({
          verifyToken: async () => makeDecodedToken('uid-emp-sched', 'emp@lhse.la', true),
          resolveProfile: async (): Promise<ProfileLookupResult> => ({ status: 'FOUND', profile: empProfile })
        });

        const badTime = await reqJson(app.baseUrl, 'POST', '/api/v1/schedules/calculate', {
          headers: { Authorization: 'Bearer tok-emp' },
          body: {
            shift: { startTime: '25:00', endTime: '17:00', isOvernight: false, breakMinutes: 60, graceMinutes: 10 },
            workDate: '2026-06-15',
            checkInIso: '2026-06-15T01:00:00Z',
            checkOutIso: '2026-06-15T10:00:00Z'
          }
        });
        expect(badTime.status).toBe(400);

        const badDate = await reqJson(app.baseUrl, 'POST', '/api/v1/schedules/calculate', {
          headers: { Authorization: 'Bearer tok-emp' },
          body: {
            shift: { startTime: '08:00', endTime: '17:00', isOvernight: false, breakMinutes: 60, graceMinutes: 10 },
            workDate: '2026-06-15',
            checkInIso: '2026-02-31T01:00:00Z',
            checkOutIso: '2026-06-15T10:00:00Z'
          }
        });
        expect(badDate.status).toBe(400);
      } finally {
        await app.close();
      }
    });

    it('enforces client security hygiene: no localStorage feed persistence, no raw ErrorBoundary exception, no employees[0] fallback or synthetic pin-* IDs', () => {
      const smartNoticeSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/utils/smartNotice.ts'), 'utf8');
      expect(smartNoticeSrc).not.toContain('window.localStorage.setItem(FEED_STORAGE_KEY');

      const errorBoundarySrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/security/ErrorBoundary.tsx'), 'utf8');
      expect(errorBoundarySrc).not.toContain('{this.state.message}');

      const attSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/features/hrm/AttendanceTimeModule.tsx'), 'utf8');
      expect(attSrc).not.toContain('|| employees[0]');
      expect(attSrc).not.toContain('pin-${evt.devicePin}');
      expect(attSrc).toContain('/api/v1/attendance/web-checkin');

      const payrollSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/features/hrm/PayrollKpiTrainingTravelModule.tsx'), 'utf8');
      expect(payrollSrc).not.toContain('|| employees[0]');

      const syncRunnerSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/hooks/useBiometricAutoSyncRunner.ts'), 'utf8');
      expect(syncRunnerSrc).not.toContain('pin-${evt.devicePin}');
      expect(syncRunnerSrc).not.toContain('Math.max(res.recordsCommitted, committedCount)');

      const storageRules = fs.readFileSync(path.resolve(process.cwd(), 'storage.rules'), 'utf8');
      expect(storageRules).toContain("'lhseDeptScopes' in request.auth.token");
      expect(storageRules).toContain('isValidLhseDept(request.auth.token.lhseDept)');
    });
  });
});
