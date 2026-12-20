import fs from 'node:fs';
import path from 'node:path';
import type { Request, Response } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { afterEach, describe, expect, it } from 'vitest';
import {
  authenticate,
  authorizeAction,
  authorizeDepartment,
  authorizeField,
  authorizeModule,
  authorizeRecord,
  setAuthTestHooks,
  type AuthenticatedContext,
  type AuthenticatedRequest
} from '../../server/middleware/auth.ts';
import {
  isPrivateOrReservedIp,
  safeFetchGatewayBatch,
  validateGatewayEndpointUrl
} from '../../server/security/gatewaySsrfGuard.ts';
import {
  issueAtomicQrSession,
  resetQrSessionStoreForTest,
  verifyAndConsumeQrSession
} from '../../server/security/qrSessionStore.ts';
import {
  AUTHORITATIVE_LHSE_OFFICES,
  verifyServerGpsAttendance
} from '../../server/security/gpsGeofenceGuard.ts';
import {
  clearSecurityEventsForTest,
  getRecentSecurityEvents
} from '../../server/security/securityAuditTrail.ts';
import {
  calculateDecimalSafePayroll,
  calculateScheduleAttendance
} from '../../server/services/domainEngines.ts';
import {
  evaluateWorkflowTransition,
  type ActiveDelegation
} from '../../server/services/workflowEngine.ts';
import { ROLE_ACTION_MATRIX, ROLE_MODULE_MATRIX } from '../../src/types/rbac.ts';
import {
  buildWorkflowTransitionPayload,
  computeAtomicLeaveBalanceUpdate,
  LeaveTransactionError
} from '../../src/utils/leaveTransaction.ts';

function createMockRes() {
  const res = {
    statusCode: 200,
    body: null as unknown,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: unknown) {
      this.body = payload;
      return this;
    }
  };
  return res as unknown as Response & { statusCode: number; body: unknown };
}

function makeDecodedToken(overrides: Partial<DecodedIdToken> = {}): DecodedIdToken {
  return {
    uid: 'uid-emp-01',
    email: 'staff@lhse.la',
    email_verified: true,
    exp: Math.floor(Date.now() / 1000) + 3600,
    iat: Math.floor(Date.now() / 1000),
    aud: 'algebraic-lambda-2szp9',
    auth_time: Math.floor(Date.now() / 1000),
    iss: 'https://securetoken.google.com/algebraic-lambda-2szp9',
    sub: 'uid-emp-01',
    firebase: { identities: {}, sign_in_provider: 'google.com' },
    ...overrides
  };
}

function makeActor(overrides: Partial<AuthenticatedContext> = {}): AuthenticatedContext {
  return {
    uid: 'uid-approver-1',
    email: 'approver@lhse.la',
    emailVerified: true,
    roleTemplate: 'DEPARTMENT_ADMIN',
    departmentId: 'ADM-FIN',
    departmentScopes: ['ADM-FIN'],
    canViewSensitive: false,
    status: 'ACTIVE',
    token: makeDecodedToken({ uid: 'uid-approver-1' }),
    ...overrides
  };
}

afterEach(() => {
  setAuthTestHooks({ verifyToken: null, resolveProfile: null });
  resetQrSessionStoreForTest();
  clearSecurityEventsForTest();
});

describe('Smart-HR-Time Flow V3.1 — Critical Security, Policy & Workflow Remediation Suite', () => {
  // =========================================================================
  // 1. AUTHENTICATION & ZERO HEADER TRUST
  // =========================================================================
  describe('1. Authentication & Header Spoofing Protection', () => {
    it('rejects missing or empty Bearer token with 401', async () => {
      const req = { headers: {}, method: 'POST', path: '/api/v1/payroll/calculate' } as AuthenticatedRequest;
      const res = createMockRes();
      let nextCalled = false;
      await authenticate(req, res, () => {
        nextCalled = true;
      });
      expect(nextCalled).toBe(false);
      expect(res.statusCode).toBe(401);
    });

    it('rejects invalid or expired Firebase ID tokens with 401', async () => {
      setAuthTestHooks({
        verifyToken: async () => {
          throw new Error('ID token has expired');
        }
      });
      const req = {
        headers: { authorization: 'Bearer invalid.token.value' },
        method: 'POST',
        path: '/api/v1/qr/issue'
      } as AuthenticatedRequest;
      const res = createMockRes();
      let nextCalled = false;
      await authenticate(req, res, () => {
        nextCalled = true;
      });
      expect(nextCalled).toBe(false);
      expect(res.statusCode).toBe(401);

      // Expired exp claim even if verifier returned a decoded payload
      setAuthTestHooks({
        verifyToken: async () => makeDecodedToken({ exp: Math.floor(Date.now() / 1000) - 60 })
      });
      const resExp = createMockRes();
      await authenticate(req, resExp, () => {
        nextCalled = true;
      });
      expect(nextCalled).toBe(false);
      expect(resExp.statusCode).toBe(401);
    });

    it('rejects unverified email accounts with 403', async () => {
      setAuthTestHooks({
        verifyToken: async () => makeDecodedToken({ email_verified: false })
      });
      const req = {
        headers: { authorization: 'Bearer valid.unverified.token' },
        method: 'POST',
        path: '/api/v1/gps/verify'
      } as AuthenticatedRequest;
      const res = createMockRes();
      let nextCalled = false;
      await authenticate(req, res, () => {
        nextCalled = true;
      });
      expect(nextCalled).toBe(false);
      expect(res.statusCode).toBe(403);
    });

    it('strictly ignores forged x-lhse-role, x-lhse-dept, and x-lhse-status headers and enforces Firestore profile', async () => {
      setAuthTestHooks({
        verifyToken: async () => makeDecodedToken({ uid: 'uid-emp-99', email: 'emp99@lhse.la' }),
        resolveProfile: async () => ({
          uid: 'uid-emp-99',
          roleTemplate: 'EMPLOYEE_USER',
          departmentId: 'DEV',
          departmentScopes: ['DEV'],
          canViewSensitive: false,
          status: 'ACTIVE'
        })
      });

      const req = {
        headers: {
          authorization: 'Bearer valid.token',
          'x-lhse-role': 'SUPER_ADMIN',
          'x-lhse-dept': 'ADM-FIN',
          'x-lhse-status': 'ACTIVE'
        },
        method: 'POST',
        path: '/api/v1/payroll/calculate'
      } as unknown as AuthenticatedRequest;
      const res = createMockRes();
      let nextCalled = false;

      await authenticate(req, res, () => {
        nextCalled = true;
      });

      expect(nextCalled).toBe(true);
      expect(req.authContext?.roleTemplate).toBe('EMPLOYEE_USER');
      expect(req.authContext?.departmentId).toBe('DEV');
      expect(req.authContext?.canViewSensitive).toBe(false);

      // Audit trail recorded the forged header attempt
      expect(getRecentSecurityEvents(10).some((e) => e.action === 'UNTRUSTED_AUTH_HEADERS_IGNORED')).toBe(true);

      // Downstream RBAC module/action middleware blocks EMPLOYEE_USER from admin/import/approve
      const resAdmin = createMockRes();
      let adminAllowed = false;
      authorizeModule('admin')(req, resAdmin, () => {
        adminAllowed = true;
      });
      expect(adminAllowed).toBe(false);
      expect(resAdmin.statusCode).toBe(403);

      const resApprove = createMockRes();
      let approveAllowed = false;
      authorizeAction('APPROVE')(req, resApprove, () => {
        approveAllowed = true;
      });
      expect(approveAllowed).toBe(false);
      expect(resApprove.statusCode).toBe(403);
    });

    it('blocks DISABLED, SUSPENDED, and INVITED accounts even when spoofed headers claim ACTIVE', async () => {
      for (const blockedStatus of ['DISABLED', 'SUSPENDED', 'INVITED'] as const) {
        setAuthTestHooks({
          verifyToken: async () => makeDecodedToken({ uid: `uid-${blockedStatus}` }),
          resolveProfile: async () => ({
            uid: `uid-${blockedStatus}`,
            roleTemplate: 'HR_ADMIN',
            departmentId: 'ADM-FIN',
            departmentScopes: ['ADM-FIN'],
            canViewSensitive: true,
            status: blockedStatus
          })
        });

        const req = {
          headers: {
            authorization: 'Bearer valid.token',
            'x-lhse-status': 'ACTIVE',
            'x-lhse-role': 'SUPER_ADMIN'
          },
          method: 'POST',
          path: '/api/v1/qr/issue'
        } as unknown as AuthenticatedRequest;
        const res = createMockRes();
        let nextCalled = false;

        await authenticate(req, res, () => {
          nextCalled = true;
        });

        expect(nextCalled).toBe(false);
        expect(res.statusCode).toBe(403);
      }
    });
  });

  // =========================================================================
  // 2. 13-ROLE RBAC MATRIX & DEPARTMENT ISOLATION
  // =========================================================================
  describe('2. 13-Role RBAC Matrix & Department Isolation', () => {
    it('preserves all 13 enterprise roles with default-deny least privilege', () => {
      const expectedRoles = [
        'SUPER_ADMIN',
        'HR_ADMIN',
        'DEPARTMENT_ADMIN',
        'PAYROLL_ADMIN',
        'DOCUMENT_ADMIN',
        'PROCUREMENT_ADMIN',
        'CONTRACT_ADMIN',
        'ASSET_ADMIN',
        'FLEET_ADMIN',
        'FINANCE_REVIEWER',
        'EXECUTIVE_USER',
        'AUDITOR',
        'EMPLOYEE_USER'
      ] as const;

      expect(Object.keys(ROLE_MODULE_MATRIX).sort()).toEqual([...expectedRoles].sort());
      expect(Object.keys(ROLE_ACTION_MATRIX).sort()).toEqual([...expectedRoles].sort());

      // Auditor is strictly read/export only
      expect(ROLE_ACTION_MATRIX.AUDITOR).not.toContain('APPROVE');
      expect(ROLE_ACTION_MATRIX.AUDITOR).not.toContain('CREATE');
      // Employee cannot access admin, imports, audit, or approve
      expect(ROLE_MODULE_MATRIX.EMPLOYEE_USER).not.toContain('admin');
      expect(ROLE_ACTION_MATRIX.EMPLOYEE_USER).not.toContain('APPROVE');
      expect(ROLE_ACTION_MATRIX.EMPLOYEE_USER).not.toContain('VIEW_SENSITIVE');
    });

    it('enforces cross-department isolation and sensitive-field restriction', () => {
      const admAdmin = makeActor({
        uid: 'u-adm',
        roleTemplate: 'DEPARTMENT_ADMIN',
        departmentId: 'ADM-FIN',
        departmentScopes: ['ADM-FIN'],
        canViewSensitive: false
      });

      expect(authorizeDepartment('ADM-FIN', admAdmin)).toBe(true);
      expect(authorizeDepartment('DEV', admAdmin)).toBe(false);
      expect(authorizeDepartment('B-PLAN', admAdmin)).toBe(false);
      expect(authorizeRecord('u-other', 'DEV', admAdmin)).toBe(false);
      expect(authorizeRecord('u-adm', 'DEV', admAdmin)).toBe(true); // own record
      expect(authorizeField('SENSITIVE_SALARY', admAdmin)).toBe(false);

      const payrollAdmin = makeActor({
        uid: 'u-pay',
        roleTemplate: 'PAYROLL_ADMIN',
        departmentId: 'ADM-FIN',
        departmentScopes: ['ADM-FIN'],
        canViewSensitive: true
      });
      expect(authorizeField('SENSITIVE_SALARY', payrollAdmin)).toBe(true);
    });
  });

  // =========================================================================
  // 3. GATEWAY SSRF GUARD
  // =========================================================================
  describe('3. Biometric Gateway SSRF Guard', () => {
    it('identifies private, loopback, link-local, metadata, and IPv6 reserved addresses', () => {
      expect(isPrivateOrReservedIp('127.0.0.1')).toBe(true);
      expect(isPrivateOrReservedIp('169.254.169.254')).toBe(true);
      expect(isPrivateOrReservedIp('10.0.0.5')).toBe(true);
      expect(isPrivateOrReservedIp('172.16.12.1')).toBe(true);
      expect(isPrivateOrReservedIp('192.168.1.100')).toBe(true);
      expect(isPrivateOrReservedIp('100.64.0.1')).toBe(true);
      expect(isPrivateOrReservedIp('::1')).toBe(true);
      expect(isPrivateOrReservedIp('::ffff:169.254.169.254')).toBe(true);
      expect(isPrivateOrReservedIp('fe80::1')).toBe(true);
      expect(isPrivateOrReservedIp('fc00::1')).toBe(true);
      expect(isPrivateOrReservedIp('203.0.113.10')).toBe(false);
    });

    it('blocks cloud metadata, loopback, RFC1918, non-allowlisted hosts, and DNS-rebinding private IPs', async () => {
      const blockedUrls = [
        'http://169.254.169.254/latest/meta-data/',
        'http://metadata.google.internal/computeMetadata/v1/',
        'http://127.0.0.1:4370/attlog',
        'http://localhost:3000/api/v1/health',
        'http://10.0.0.5:4370/logs',
        'http://192.168.1.25/logs',
        'http://[::1]:4370/logs',
        'file:///etc/passwd',
        'https://user:pass@zk.lhse.la/logs',
        'https://evil.example.com/exfil'
      ];

      for (const url of blockedUrls) {
        const res = await validateGatewayEndpointUrl(url, {
          allowlistRaw: 'zk.lhse.la:443',
          dnsLookup: async () => [{ address: '203.0.113.50', family: 4 }]
        });
        expect(res.allowed).toBe(false);
      }

      // DNS-rebinding: allowlisted hostname resolves to internal metadata IP
      const rebind = await validateGatewayEndpointUrl('https://zk.lhse.la/logs', {
        allowlistRaw: 'zk.lhse.la:443',
        dnsLookup: async () => [{ address: '169.254.169.254', family: 4 }]
      });
      expect(rebind.allowed).toBe(false);
      expect(rebind.code).toBe('GATEWAY_DNS_PRIVATE_IP_BLOCKED');

      // Empty allowlist fails closed
      const noAllowlist = await validateGatewayEndpointUrl('https://zk.lhse.la/logs', {
        allowlistRaw: ''
      });
      expect(noAllowlist.allowed).toBe(false);
      expect(noAllowlist.code).toBe('GATEWAY_ALLOWLIST_EMPTY');
    });

    it('allows verified allowlisted public gateway, blocks redirects, and caps oversized responses', async () => {
      const valid = await validateGatewayEndpointUrl('https://zk.lhse.la/attlog', {
        allowlistRaw: 'zk.lhse.la:443',
        dnsLookup: async () => [{ address: '203.0.113.50', family: 4 }]
      });
      expect(valid.allowed).toBe(true);

      // Redirect response must be rejected
      const redirectFetch = async () =>
        new Response(null, { status: 302, headers: { location: 'http://169.254.169.254/' } });
      const redirectRes = await safeFetchGatewayBatch('https://zk.lhse.la/attlog', {
        allowlistRaw: 'zk.lhse.la:443',
        dnsLookup: async () => [{ address: '203.0.113.50', family: 4 }],
        fetchImpl: redirectFetch as typeof fetch
      });
      expect(redirectRes.ok).toBe(false);
      if (!redirectRes.ok) {
        expect(redirectRes.code).toBe('GATEWAY_REDIRECT_BLOCKED');
      }

      // Oversized payload rejected
      const bigFetch = async () =>
        new Response('A'.repeat(2048), {
          status: 200,
          headers: { 'content-type': 'text/plain', 'content-length': '2048' }
        });
      const bigRes = await safeFetchGatewayBatch('https://zk.lhse.la/attlog', {
        allowlistRaw: 'zk.lhse.la:443',
        dnsLookup: async () => [{ address: '203.0.113.50', family: 4 }],
        maxBytes: 1024,
        fetchImpl: bigFetch as typeof fetch
      });
      expect(bigRes.ok).toBe(false);
      if (!bigRes.ok) {
        expect(bigRes.code).toBe('GATEWAY_RESPONSE_TOO_LARGE');
      }

      // Valid small payload succeeds
      const okFetch = async () =>
        new Response('101\t2026-12-17 08:00:00\t1\t0\n', {
          status: 200,
          headers: { 'content-type': 'text/plain' }
        });
      const okRes = await safeFetchGatewayBatch('https://zk.lhse.la/attlog', {
        allowlistRaw: 'zk.lhse.la:443',
        dnsLookup: async () => [{ address: '203.0.113.50', family: 4 }],
        fetchImpl: okFetch as typeof fetch
      });
      expect(okRes.ok).toBe(true);
    });
  });

  // =========================================================================
  // 4. QR SECURITY: 32-BYTE NONCE, HMAC-SHA256, ONE-TIME CONSUMPTION, ANTI-REPLAY
  // =========================================================================
  describe('4. QR Attendance Anti-Replay & Cryptographic Integrity', () => {
    it('issues 32-byte nonce HMAC session, accepts first verification, and blocks replay', () => {
      const now = Date.parse('2026-12-17T01:00:00.000Z');
      const session = issueAtomicQrSession({
        departmentId: 'ADM-FIN',
        officeId: 'VTE-HQ',
        ttlMinutes: 5,
        createdBy: 'uid-hr-1',
        nowMs: now
      });

      expect(session.nonce).toMatch(/^[a-f0-9]{64}$/); // 32 bytes hex

      // First scan succeeds
      const first = verifyAndConsumeQrSession({
        id: session.id,
        departmentId: session.departmentId,
        nonce: session.nonce,
        expiresAt: session.expiresAt,
        signature: session.signature,
        actorUid: 'uid-emp-1',
        nowMs: now + 10_000
      });
      expect(first.valid).toBe(true);
      expect(first.code).toBe('VERIFIED');

      // Second scan (replay) MUST be blocked
      const replay = verifyAndConsumeQrSession({
        id: session.id,
        departmentId: session.departmentId,
        nonce: session.nonce,
        expiresAt: session.expiresAt,
        signature: session.signature,
        actorUid: 'uid-emp-2',
        nowMs: now + 12_000
      });
      expect(replay.valid).toBe(false);
      expect(replay.code).toBe('QR_REPLAY_DETECTED');
    });

    it('rejects expired sessions, tampered signatures, and unregistered sessions', () => {
      const now = Date.parse('2026-12-17T01:00:00.000Z');
      const session = issueAtomicQrSession({
        departmentId: 'ADM-FIN',
        ttlMinutes: 2,
        createdBy: 'uid-hr-1',
        nowMs: now
      });

      const expired = verifyAndConsumeQrSession({
        ...session,
        actorUid: 'uid-emp-1',
        nowMs: now + 5 * 60_000
      });
      expect(expired.valid).toBe(false);
      expect(expired.code).toBe('QR_EXPIRED');

      const tampered = verifyAndConsumeQrSession({
        ...session,
        signature: '0'.repeat(64),
        actorUid: 'uid-emp-1',
        nowMs: now + 5_000
      });
      expect(tampered.valid).toBe(false);
      expect(tampered.code).toBe('QR_INVALID_SIGNATURE');
    });
  });

  // =========================================================================
  // 5. SERVER-AUTHORITATIVE GPS GEOFENCE (LHSE HQ 17.967233, 102.615733 — 10m MAX)
  // =========================================================================
  describe('5. Server-Authoritative GPS Geofence (LHSE HQ 10m Policy)', () => {
    it('enforces exact LHSE HQ coordinates (17.967233, 102.615733) and 10m maximum radius', () => {
      const hq = AUTHORITATIVE_LHSE_OFFICES.find((o) => o.officeCode === 'VTE-HQ')!;
      expect(hq.latitude).toBe(17.967233);
      expect(hq.longitude).toBe(102.615733);
      expect(hq.strictMaxRadiusMeters).toBe(10);

      // Inside 10m (~4.4m north) -> VERIFIED
      const inside = verifyServerGpsAttendance({
        userLat: 17.967273,
        userLon: 102.615733,
        accuracyMeters: 8,
        officeId: 'VTE-HQ',
        actorUid: 'uid-emp-1'
      });
      expect(inside.geofenceVerified).toBe(true);
      expect(inside.policyMaxRadiusMeters).toBe(10);
      expect(inside.distanceMeters).toBeLessThanOrEqual(10);

      // Outside 10m (~25m north) -> REJECTED even if client previously thought 200m was ok
      const outside25m = verifyServerGpsAttendance({
        userLat: 17.967458,
        userLon: 102.615733,
        accuracyMeters: 10,
        officeId: 'VTE-HQ',
        actorUid: 'uid-emp-1'
      });
      expect(outside25m.geofenceVerified).toBe(false);
      expect(outside25m.distanceMeters).toBeGreaterThan(10);

      // Low GPS accuracy (>100m) -> FLAGGED SUSPICIOUS & NOT VERIFIED
      const lowAcc = verifyServerGpsAttendance({
        userLat: 17.967233,
        userLon: 102.615733,
        accuracyMeters: 150,
        officeId: 'VTE-HQ',
        actorUid: 'uid-emp-1'
      });
      expect(lowAcc.flaggedSuspicious).toBe(true);
      expect(lowAcc.geofenceVerified).toBe(false);

      // Null-island (0,0) spoof -> FLAGGED SUSPICIOUS
      const nullIsland = verifyServerGpsAttendance({
        userLat: 0,
        userLon: 0,
        accuracyMeters: 5,
        officeId: 'VTE-HQ',
        actorUid: 'uid-emp-1'
      });
      expect(nullIsland.flaggedSuspicious).toBe(true);
      expect(nullIsland.suspiciousReason).toBe('NULL_ISLAND_COORDINATES');
      expect(nullIsland.geofenceVerified).toBe(false);
    });
  });

  // =========================================================================
  // 6. LHSE NO-OVERTIME POLICY
  // =========================================================================
  describe('6. LHSE No-Overtime Policy Enforcement', () => {
    it('forces approvedOtLak = 0 in payroll calculation and keeps attendance duration independent of overtime pay', () => {
      const payroll = calculateDecimalSafePayroll({
        baseSalaryLak: 8_000_000,
        allowancesLak: 1_000_000,
        approvedOtLak: 2_500_000,
        bonusesLak: 0,
        deductionsLak: 0,
        taxRatePercent: 5,
        socialSecurityRatePercent: 5.5
      });
      expect(payroll.approvedOtLak).toBe(0);
      expect(payroll.grossEarningsLak).toBe(9_000_000);

      const att = calculateScheduleAttendance(
        { startTime: '08:00', endTime: '17:00', isOvernight: false, breakMinutes: 60, graceMinutes: 15 },
        '2026-12-17T01:00:00.000Z', // 08:00 ICT
        '2026-12-17T12:00:00.000Z' // 19:00 ICT (+2h beyond shift)
      );
      expect(att.actualWorkedMinutes).toBe(600);
      expect(att.excessDurationMinutes).toBe(120);
      expect(att.potentialOvertimeMinutes).toBe(0);
    });

    it('rejects OVERTIME workflow transitions and locks overtime_requests to read-only in firestore.rules', () => {
      const wf = evaluateWorkflowTransition({
        module: 'OVERTIME',
        recordId: 'ot-legacy-1',
        departmentId: 'ADM-FIN',
        currentStatus: 'SUBMITTED',
        action: 'APPROVE',
        creatorUid: 'uid-emp-1',
        actor: makeActor({ roleTemplate: 'HR_ADMIN' })
      });
      expect(wf.allowed).toBe(false);
      expect(wf.code).toBe('LHSE_NO_OVERTIME_POLICY');

      const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
      expect(rules).toMatch(/match \/overtime_requests\/\{otRequestId\}[\s\S]*allow create, update, delete: if false;/);
      expect(rules).toContain("(!('approvedOtLak' in incoming()) || incoming().approvedOtLak == 0)");
      expect(rules).toContain("(!('overtimeMultiplier' in incoming()) || incoming().overtimeMultiplier == 0)");
    });
  });

  // =========================================================================
  // 7. SERVER-SIDE WORKFLOW ENGINE (ALL 11 ACTIONS + MAKER-CHECKER + QUORUM)
  // =========================================================================
  describe('7. Server-Side Workflow Engine (Sequential, Parallel & Governance)', () => {
    it('supports full sequential lifecycle: SUBMIT -> REVIEW -> RETURN -> RESUBMIT -> APPROVE -> COMPLETE -> ARCHIVE', () => {
      const creator = makeActor({ uid: 'u-creator', roleTemplate: 'EMPLOYEE_USER' });
      const reviewer = makeActor({ uid: 'u-rev', roleTemplate: 'DEPARTMENT_ADMIN' });
      const hr = makeActor({ uid: 'u-hr', roleTemplate: 'HR_ADMIN' });

      const sub = evaluateWorkflowTransition({
        module: 'LEAVE',
        recordId: 'lr-1',
        departmentId: 'ADM-FIN',
        currentStatus: 'DRAFT',
        action: 'SUBMIT',
        creatorUid: 'u-creator',
        actor: creator
      });
      expect(sub.allowed).toBe(true);
      expect(sub.nextStatus).toBe('SUBMITTED');

      const rev = evaluateWorkflowTransition({
        module: 'LEAVE',
        recordId: 'lr-1',
        departmentId: 'ADM-FIN',
        currentStatus: 'SUBMITTED',
        action: 'REVIEW',
        creatorUid: 'u-creator',
        actor: reviewer
      });
      expect(rev.allowed).toBe(true);
      expect(rev.nextStatus).toBe('IN_REVIEW');

      const ret = evaluateWorkflowTransition({
        module: 'LEAVE',
        recordId: 'lr-1',
        departmentId: 'ADM-FIN',
        currentStatus: 'IN_REVIEW',
        action: 'RETURN',
        creatorUid: 'u-creator',
        actor: reviewer
      });
      expect(ret.allowed).toBe(true);
      expect(ret.nextStatus).toBe('RETURNED');

      const resub = evaluateWorkflowTransition({
        module: 'LEAVE',
        recordId: 'lr-1',
        departmentId: 'ADM-FIN',
        currentStatus: 'RETURNED',
        action: 'RESUBMIT',
        creatorUid: 'u-creator',
        actor: creator
      });
      expect(resub.allowed).toBe(true);
      expect(resub.nextStatus).toBe('SUBMITTED');

      const app = evaluateWorkflowTransition({
        module: 'LEAVE',
        recordId: 'lr-1',
        departmentId: 'ADM-FIN',
        currentStatus: 'SUBMITTED',
        action: 'APPROVE',
        creatorUid: 'u-creator',
        actor: hr
      });
      expect(app.allowed).toBe(true);
      expect(app.nextStatus).toBe('APPROVED');

      const comp = evaluateWorkflowTransition({
        module: 'LEAVE',
        recordId: 'lr-1',
        departmentId: 'ADM-FIN',
        currentStatus: 'APPROVED',
        action: 'COMPLETE',
        creatorUid: 'u-creator',
        actor: hr
      });
      expect(comp.allowed).toBe(true);
      expect(comp.nextStatus).toBe('COMPLETED');

      const arch = evaluateWorkflowTransition({
        module: 'LEAVE',
        recordId: 'lr-1',
        departmentId: 'ADM-FIN',
        currentStatus: 'COMPLETED',
        action: 'ARCHIVE',
        creatorUid: 'u-creator',
        actor: hr
      });
      expect(arch.allowed).toBe(true);
      expect(arch.nextStatus).toBe('ARCHIVED');
    });

    it('blocks self-approval, duplicate approval, skipping states, cross-department approval, and terminal state mutations', () => {
      const selfApprover = makeActor({ uid: 'u-maker', roleTemplate: 'HR_ADMIN' });
      const selfRes = evaluateWorkflowTransition({
        module: 'LEAVE',
        recordId: 'lr-self',
        departmentId: 'ADM-FIN',
        currentStatus: 'SUBMITTED',
        action: 'APPROVE',
        creatorUid: 'u-maker',
        actor: selfApprover
      });
      expect(selfRes.allowed).toBe(false);
      expect(selfRes.code).toBe('SELF_APPROVAL_PROHIBITED');

      // Parallel quorum (2 approvers required) + duplicate approval blocked
      const approverA = makeActor({ uid: 'u-a', roleTemplate: 'DEPARTMENT_ADMIN' });
      const approverB = makeActor({ uid: 'u-b', roleTemplate: 'HR_ADMIN' });

      const firstParallel = evaluateWorkflowTransition({
        module: 'PROCUREMENT',
        recordId: 'pr-quorum',
        departmentId: 'ADM-FIN',
        currentStatus: 'SUBMITTED',
        action: 'APPROVE',
        creatorUid: 'u-req',
        actor: approverA,
        requiredApprovers: 2
      });
      expect(firstParallel.allowed).toBe(true);
      expect(firstParallel.nextStatus).toBe('IN_REVIEW');

      const dupAttempt = evaluateWorkflowTransition({
        module: 'PROCUREMENT',
        recordId: 'pr-quorum',
        departmentId: 'ADM-FIN',
        currentStatus: 'IN_REVIEW',
        action: 'APPROVE',
        creatorUid: 'u-req',
        actor: approverA,
        approvedByUids: firstParallel.nextApprovedByUids,
        requiredApprovers: 2
      });
      expect(dupAttempt.allowed).toBe(false);
      expect(dupAttempt.code).toBe('DUPLICATE_APPROVAL_BLOCKED');

      const secondParallel = evaluateWorkflowTransition({
        module: 'PROCUREMENT',
        recordId: 'pr-quorum',
        departmentId: 'ADM-FIN',
        currentStatus: 'IN_REVIEW',
        action: 'APPROVE',
        creatorUid: 'u-req',
        actor: approverB,
        approvedByUids: firstParallel.nextApprovedByUids,
        requiredApprovers: 2
      });
      expect(secondParallel.allowed).toBe(true);
      expect(secondParallel.nextStatus).toBe('APPROVED');

      // Skipping DRAFT -> COMPLETE blocked
      const skip = evaluateWorkflowTransition({
        module: 'LEAVE',
        recordId: 'lr-skip',
        departmentId: 'ADM-FIN',
        currentStatus: 'DRAFT',
        action: 'COMPLETE',
        creatorUid: 'u-req',
        actor: approverB
      });
      expect(skip.allowed).toBe(false);
      expect(skip.code).toBe('INVALID_STATE_TRANSITION');

      // Terminal state PAID cannot be mutated
      const terminal = evaluateWorkflowTransition({
        module: 'PAYROLL',
        recordId: 'pay-paid',
        departmentId: 'ADM-FIN',
        currentStatus: 'PAID',
        action: 'REJECT',
        creatorUid: 'u-req',
        actor: makeActor({ uid: 'u-pay', roleTemplate: 'PAYROLL_ADMIN' })
      });
      expect(terminal.allowed).toBe(false);
      expect(terminal.code).toBe('TERMINAL_STATE_LOCKED');

      // Cross-department approval blocked
      const wrongDept = evaluateWorkflowTransition({
        module: 'LEAVE',
        recordId: 'lr-xdept',
        departmentId: 'DEV',
        currentStatus: 'SUBMITTED',
        action: 'APPROVE',
        creatorUid: 'u-req',
        actor: approverA // ADM-FIN only
      });
      expect(wrongDept.allowed).toBe(false);
      expect(wrongDept.code).toBe('APPROVAL_UNAUTHORIZED');
    });

    it('supports CANCEL, ESCALATE, and time-bounded DELEGATE approval while rejecting expired delegation', () => {
      const now = Date.parse('2026-12-17T06:00:00.000Z');
      const creator = makeActor({ uid: 'u-c', roleTemplate: 'EMPLOYEE_USER' });
      const delegateUser = makeActor({ uid: 'u-del', roleTemplate: 'EMPLOYEE_USER', departmentId: 'ADM-FIN' });
      const deptAdmin = makeActor({ uid: 'u-adm', roleTemplate: 'DEPARTMENT_ADMIN', departmentId: 'ADM-FIN' });

      const cancel = evaluateWorkflowTransition({
        module: 'LEAVE',
        recordId: 'lr-cancel',
        departmentId: 'ADM-FIN',
        currentStatus: 'SUBMITTED',
        action: 'CANCEL',
        creatorUid: 'u-c',
        actor: creator
      });
      expect(cancel.allowed).toBe(true);
      expect(cancel.nextStatus).toBe('CANCELLED');

      const escalate = evaluateWorkflowTransition({
        module: 'PROCUREMENT',
        recordId: 'pr-esc',
        departmentId: 'ADM-FIN',
        currentStatus: 'SUBMITTED',
        action: 'ESCALATE',
        creatorUid: 'u-c',
        actor: deptAdmin,
        escalateToRole: 'EXECUTIVE_USER'
      });
      expect(escalate.allowed).toBe(true);
      expect(escalate.escalatedToRole).toBe('EXECUTIVE_USER');

      const delegateAction = evaluateWorkflowTransition({
        module: 'LEAVE',
        recordId: 'lr-del',
        departmentId: 'ADM-FIN',
        currentStatus: 'SUBMITTED',
        action: 'DELEGATE',
        creatorUid: 'u-c',
        actor: deptAdmin,
        delegateTargetUid: 'u-del'
      });
      expect(delegateAction.allowed).toBe(true);

      const activeDelegation: ActiveDelegation = {
        id: 'del-1',
        delegatorUid: 'u-adm',
        delegateUid: 'u-del',
        departmentId: 'ADM-FIN',
        startsAt: '2026-12-16T00:00:00.000Z',
        endsAt: '2026-12-20T00:00:00.000Z',
        status: 'ACTIVE'
      };
      const delegatedApprove = evaluateWorkflowTransition({
        module: 'LEAVE',
        recordId: 'lr-del',
        departmentId: 'ADM-FIN',
        currentStatus: 'SUBMITTED',
        action: 'APPROVE',
        creatorUid: 'u-c',
        actor: delegateUser,
        delegation: activeDelegation,
        nowMs: now
      });
      expect(delegatedApprove.allowed).toBe(true);
      expect(delegatedApprove.delegatedByUid).toBe('u-adm');

      const expiredDelegation: ActiveDelegation = {
        ...activeDelegation,
        endsAt: '2026-12-16T23:59:59.000Z'
      };
      const expiredApprove = evaluateWorkflowTransition({
        module: 'LEAVE',
        recordId: 'lr-del',
        departmentId: 'ADM-FIN',
        currentStatus: 'SUBMITTED',
        action: 'APPROVE',
        creatorUid: 'u-c',
        actor: delegateUser,
        delegation: expiredDelegation,
        nowMs: now
      });
      expect(expiredApprove.allowed).toBe(false);
      expect(expiredApprove.code).toBe('APPROVAL_UNAUTHORIZED');
    });
  });

  // =========================================================================
  // 8. V3.1.1 SECURITY HARDENING: ONBOARDING LOCK, LEAVE ATOMICITY, CSP & RULES
  // =========================================================================
  describe('8. V3.1.1 Security Hardening (Read-Only Onboarding, 13 Roles, Atomic Leave, CSP & Rules)', () => {
    it('auto-onboards unknown verified logins as UNASSIGNED read-only EMPLOYEE_USER and blocks mutating APIs', async () => {
      setAuthTestHooks({
        verifyToken: async () => makeDecodedToken({ uid: 'uid-new-staff', email: 'newstaff@lhse.la' }),
        resolveProfile: async () => null
      });

      const req = {
        headers: { authorization: 'Bearer valid.new.token' },
        method: 'POST',
        path: '/api/v1/attendance/gps-verify'
      } as unknown as AuthenticatedRequest;
      const res = createMockRes();
      let authed = false;
      await authenticate(req, res, () => {
        authed = true;
      });

      expect(authed).toBe(true);
      expect(req.authContext?.roleTemplate).toBe('EMPLOYEE_USER');
      expect(req.authContext?.departmentId).toBe('UNASSIGNED');
      expect(req.authContext?.departmentScopes).toEqual([]);
      expect(req.authContext?.canViewSensitive).toBe(false);

      // Read/view modules & actions allowed; approvals & CREATE mutating actions denied
      let viewAllowed = false;
      authorizeAction('VIEW')(req, createMockRes(), () => {
        viewAllowed = true;
      });
      expect(viewAllowed).toBe(true);

      const resCreate = createMockRes();
      let createAllowed = false;
      authorizeAction('CREATE')(req, resCreate, () => {
        createAllowed = true;
      });
      expect(createAllowed).toBe(false);
      expect(resCreate.statusCode).toBe(403);

      const resApprovals = createMockRes();
      let approvalsAllowed = false;
      authorizeModule('approvals')(req, resApprovals, () => {
        approvalsAllowed = true;
      });
      expect(approvalsAllowed).toBe(false);
      expect(resApprovals.statusCode).toBe(403);

      expect(authorizeDepartment('ADM-FIN', req.authContext!)).toBe(false);
    });

    it('verifies authorizeModule and authorizeAction enforcement across all 13 LHSE role templates', () => {
      const roles = Object.keys(ROLE_MODULE_MATRIX) as Array<keyof typeof ROLE_MODULE_MATRIX>;
      expect(roles.length).toBe(13);

      for (const role of roles) {
        const actor = makeActor({
          uid: `uid-${role}`,
          roleTemplate: role,
          departmentId: 'ADM-FIN',
          departmentScopes: ['ADM-FIN'],
          canViewSensitive: ['SUPER_ADMIN', 'HR_ADMIN', 'PAYROLL_ADMIN', 'FINANCE_REVIEWER'].includes(role)
        });
        const req = { authContext: actor, method: 'POST', path: '/api/v1/test' } as unknown as AuthenticatedRequest;

        let allowedModulePassed = false;
        authorizeModule(ROLE_MODULE_MATRIX[role][0])(req, createMockRes(), () => {
          allowedModulePassed = true;
        });
        expect(allowedModulePassed).toBe(true);

        if (role !== 'SUPER_ADMIN') {
          let blockedAdmin = false;
          const res = createMockRes();
          authorizeModule('system-settings')(req, res, () => {
            blockedAdmin = true;
          });
          expect(blockedAdmin).toBe(false);
          expect(res.statusCode).toBe(403);
        }

        if (role === 'AUDITOR') {
          let auditorCreate = false;
          const res = createMockRes();
          authorizeAction('CREATE')(req, res, () => {
            auditorCreate = true;
          });
          expect(auditorCreate).toBe(false);
          expect(res.statusCode).toBe(403);
        }
      }
    });

    it('builds Zod-compliant /api/v1/workflows/transition payloads and enforces atomic leave balance deductions & overdraft rejection', () => {
      const payload = buildWorkflowTransitionPayload({
        moduleKey: 'LEAVE',
        recordId: 'lr-atomic-1',
        departmentId: 'ADM-FIN',
        currentStatus: 'SUBMITTED',
        creatorUid: 'uid-emp-1',
        decision: 'APPROVED'
      });
      expect(payload).toEqual({
        module: 'LEAVE',
        recordId: 'lr-atomic-1',
        departmentId: 'ADM-FIN',
        currentStatus: 'SUBMITTED',
        creatorUid: 'uid-emp-1',
        action: 'APPROVE'
      });

      const wfCheck = evaluateWorkflowTransition({
        module: payload.module as 'LEAVE',
        recordId: payload.recordId,
        departmentId: payload.departmentId,
        currentStatus: payload.currentStatus,
        action: payload.action,
        creatorUid: payload.creatorUid,
        actor: makeActor({ uid: 'uid-exec-1', roleTemplate: 'EXECUTIVE_USER', departmentId: 'BOD' })
      });
      expect(wfCheck.allowed).toBe(true);
      expect(wfCheck.nextStatus).toBe('HR_REVIEW');
      expect(wfCheck.hrVerificationPending).toBe(true);

      const hrFinalCheck = evaluateWorkflowTransition({
        module: payload.module as 'LEAVE',
        recordId: payload.recordId,
        departmentId: payload.departmentId,
        currentStatus: wfCheck.nextStatus!,
        action: payload.action,
        creatorUid: payload.creatorUid,
        approvedByUids: wfCheck.nextApprovedByUids,
        actor: makeActor({ uid: 'uid-hr-final', roleTemplate: 'HR_ADMIN', departmentId: 'HR' })
      });
      expect(hrFinalCheck.allowed).toBe(true);
      expect(hrFinalCheck.nextStatus).toBe('APPROVED');
      expect(hrFinalCheck.hrVerificationPending).toBe(false);

      const nextBal = computeAtomicLeaveBalanceUpdate({
        request: {
          id: 'lr-atomic-1',
          organizationId: 'LHSE',
          departmentId: 'ADM-FIN',
          employeeId: 'emp-1',
          leaveTypeId: 'lt-annual',
          startDate: '2026-12-20',
          endDate: '2026-12-21',
          daysRequested: 2,
          isPartialDay: false,
          reason: 'Family event',
          status: 'SUBMITTED',
          createdAt: '2026-12-17T00:00:00.000Z',
          createdBy: 'uid-emp-1',
          version: 1
        },
        existingBalance: {
          id: 'lb-emp-1-lt-annual-2026',
          openingBalance: 15,
          accrued: 0,
          used: 3,
          remaining: 12,
          createdAt: '2026-01-01T00:00:00.000Z',
          createdBy: 'uid-hr-1',
          version: 2
        },
        balanceDocId: 'lb-emp-1-lt-annual-2026',
        actorUid: 'uid-hr-1',
        year: 2026,
        nowIso: '2026-12-17T08:00:00.000Z'
      });
      expect(nextBal.used).toBe(5);
      expect(nextBal.remaining).toBe(10);
      expect(nextBal.version).toBe(3);

      expect(() =>
        computeAtomicLeaveBalanceUpdate({
          request: {
            id: 'lr-overdraft',
            organizationId: 'LHSE',
            departmentId: 'ADM-FIN',
            employeeId: 'emp-1',
            leaveTypeId: 'lt-annual',
            startDate: '2026-12-20',
            endDate: '2026-12-25',
            daysRequested: 6,
            isPartialDay: false,
            reason: 'Extended leave',
            status: 'SUBMITTED',
            createdAt: '2026-12-17T00:00:00.000Z',
            createdBy: 'uid-emp-1',
            version: 1
          },
          existingBalance: { openingBalance: 15, used: 12, remaining: 3, version: 1 },
          balanceDocId: 'lb-emp-1-lt-annual-2026',
          actorUid: 'uid-hr-1',
          year: 2026,
          nowIso: '2026-12-17T08:00:00.000Z'
        })
      ).toThrowError(LeaveTransactionError);
    });

    it('enforces strict CSP, scoped body limits, CREATE guard on QR/GPS routes, and hardened Firestore/Storage rules', () => {
      const serverCode = fs.readFileSync(path.resolve(process.cwd(), 'server.ts'), 'utf8');
      expect(serverCode).not.toContain('contentSecurityPolicy: false');
      expect(serverCode).toContain('frameAncestors:');
      expect(serverCode).toContain("app.use('/api/v1/imports/parse', express.json({ limit: '16mb' }))");
      expect(serverCode).toContain("app.use(express.json({ limit: '2mb' }))");

      const routesCode = fs.readFileSync(path.resolve(process.cwd(), 'server/api/v1/routes.ts'), 'utf8');
      expect(routesCode).toMatch(/\/attendance\/qr-verify[\s\S]*?authorizeAction\('CREATE'\)/);
      expect(routesCode).toMatch(/\/attendance\/gps-verify[\s\S]*?authorizeAction\('CREATE'\)/);

      const firestoreRules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
      expect(firestoreRules).toContain('function isAssignedActiveUser()');
      expect(firestoreRules).toContain("incoming().departmentId == 'UNASSIGNED'");
      expect(firestoreRules).toContain('incoming().delegatorUid != incoming().delegateUid');

      const storageRules = fs.readFileSync(path.resolve(process.cwd(), 'storage.rules'), 'utf8');
      expect(storageRules).toContain('match /lhse/{departmentId}/{domain}/{fileName}');
      expect(storageRules).toContain("request.resource.metadata.ownerUid == request.auth.uid");
      expect(storageRules).toContain("request.resource.size < 10 * 1024 * 1024");
    });
  });
});
