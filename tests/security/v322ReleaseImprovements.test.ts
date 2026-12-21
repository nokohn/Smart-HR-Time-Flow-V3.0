/**
 * Smart-HR-Time Flow V3.2.2 — Release Review Remediation Regression Suite
 * Covers:
 * - Tamper-evident SHA-256 security audit hash chain & verification
 * - Non-destructive Attendance ID & Shift Reconciliation (canonical/legacy, duplicates, UTC+7 drift, overnight shifts, provisional GPS, employee linkage)
 * - API v1 readiness honesty, audit-chain reporting, and RBAC/department-scoped reconciliation endpoint
 * - Firestore Rules hardening invariants (payroll locking/maker-checker, idempotency validation, self-approval blocks)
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
  clearSecurityEventsForTest,
  getRecentSecurityEvents,
  recordSecurityEvent,
  verifySecurityAuditChain
} from '../../server/security/securityAuditTrail.ts';
import {
  buildCanonicalVerifiedAttendanceId,
  classifyAttendanceIdFormat,
  deriveVientianeDateAndMinutes,
  reconcileAttendanceRecords,
  type ReconcileAttendanceInput,
  type ReconcileEmployeeRef
} from '../../server/services/attendanceReconciler.ts';

function makeDecodedToken(uid: string, email: string): DecodedIdToken {
  const now = Math.floor(Date.now() / 1000);
  const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  const projectId = fs.existsSync(cfgPath)
    ? (JSON.parse(fs.readFileSync(cfgPath, 'utf8')).projectId as string) || 'algebraic-lambda-2szp9'
    : 'algebraic-lambda-2szp9';
  return {
    uid,
    sub: uid,
    email,
    email_verified: true,
    aud: projectId,
    iss: `https://securetoken.google.com/${projectId}`,
    iat: now - 30,
    auth_time: now - 30,
    exp: now + 3600,
    firebase: { identities: { email: [email] }, sign_in_provider: 'password' }
  };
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
  urlPath: string,
  token?: string,
  body?: unknown
): Promise<{ status: number; data: Record<string, unknown> }> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { status: res.status, data };
}

describe('V3.2.2 Tamper-Evident Security Audit Hash Chain', () => {
  beforeEach(() => {
    clearSecurityEventsForTest();
  });

  it('links sequential events with SHA-256 prevHash -> entryHash and verifies cleanly', () => {
    const e1 = recordSecurityEvent({
      category: 'AUTH',
      action: 'LOGIN_VERIFIED',
      outcome: 'ALLOWED',
      actorUid: 'u-hr-01',
      departmentId: 'DEPT-ADM',
      detail: 'Authenticated via password + verified token'
    });
    const e2 = recordSecurityEvent({
      category: 'POLICY',
      action: 'ATTENDANCE_RECONCILE_REPORT',
      outcome: 'ALLOWED',
      actorUid: 'u-hr-01',
      departmentId: 'DEPT-ADM',
      detail: 'Bearer secret-token-should-be-redacted'
    });

    expect(e1.sequence).toBe(1);
    expect(e2.sequence).toBe(2);
    expect(e1.prevHash).toBe('0'.repeat(64));
    expect(e2.prevHash).toBe(e1.entryHash);
    expect(e1.entryHash).toMatch(/^[a-f0-9]{64}$/);
    expect(e2.entryHash).toMatch(/^[a-f0-9]{64}$/);
    expect(e2.detail).toContain('[REDACTED]');
    expect(e2.detail).not.toContain('secret-token-should-be-redacted');

    const verification = verifySecurityAuditChain();
    expect(verification.valid).toBe(true);
    expect(verification.checkedCount).toBe(2);
    expect(verification.totalSequence).toBe(2);
    expect(verification.headHash).toBe(e2.entryHash);
  });

  it('detects in-place tampering of an audit event', () => {
    recordSecurityEvent({
      category: 'PAYROLL',
      action: 'PAYROLL_LOCK',
      outcome: 'ALLOWED',
      actorUid: 'u-fin-01',
      detail: 'Locked payroll run 2026-06'
    });
    recordSecurityEvent({
      category: 'EXPORT',
      action: 'PAYROLL_EXPORT',
      outcome: 'ALLOWED',
      actorUid: 'u-fin-01',
      detail: 'Exported payroll summary'
    });

    expect(verifySecurityAuditChain().valid).toBe(true);

    // Simulate tampering on the oldest recorded event in memory
    const events = getRecentSecurityEvents(10);
    const oldest = events[events.length - 1];
    oldest.detail = 'Tampered payroll record';

    const broken = verifySecurityAuditChain();
    expect(broken.valid).toBe(false);
    expect(broken.brokenAtSequence).toBe(1);
  });
});

describe('V3.2.2 Non-Destructive Attendance ID & Shift Reconciliation', () => {
  const sampleEmployees: ReconcileEmployeeRef[] = [
    { id: 'emp-001', linkedUserId: 'uid-001', departmentId: 'DEPT-OP', employmentStatus: 'ACTIVE', accountStatus: 'ACTIVE' },
    { id: 'emp-002', linkedUserId: 'uid-002', departmentId: 'DEPT-OP', employmentStatus: 'ACTIVE', accountStatus: 'ACTIVE' },
    { id: 'emp-inactive', linkedUserId: 'uid-003', departmentId: 'DEPT-ADM', employmentStatus: 'TERMINATED', accountStatus: 'DISABLED' }
  ];

  it('classifies canonical, legacy, provisional GPS, and device import IDs accurately', () => {
    const canonicalId = buildCanonicalVerifiedAttendanceId('emp-001', '2026-06-10', 'CHECK_IN');
    expect(canonicalId).toBe('att-emp-001-2026-06-10-CHECK_IN');

    expect(
      classifyAttendanceIdFormat({
        id: canonicalId,
        employeeId: 'emp-001',
        departmentId: 'DEPT-OP',
        workDate: '2026-06-10',
        eventType: 'CHECK_IN',
        eventTimestamp: '2026-06-10T01:00:00Z',
        sourceMethod: 'QR'
      })
    ).toBe('CANONICAL_V322');

    expect(
      classifyAttendanceIdFormat({
        id: 'att-legacy-99123',
        employeeId: 'emp-001',
        departmentId: 'DEPT-OP',
        workDate: '2026-06-10',
        eventType: 'CHECK_IN',
        eventTimestamp: '2026-06-10T01:00:00Z',
        sourceMethod: 'WEB'
      })
    ).toBe('LEGACY_QR_GPS_WEB');

    expect(
      classifyAttendanceIdFormat({
        id: 'att-gps-prov-1',
        employeeId: 'emp-001',
        departmentId: 'DEPT-OP',
        workDate: '2026-06-10',
        eventType: 'CHECK_IN',
        eventTimestamp: '2026-06-10T01:00:00Z',
        sourceMethod: 'GPS',
        isProvisional: true,
        geofenceVerified: false
      })
    ).toBe('PROVISIONAL_GPS');

    expect(
      classifyAttendanceIdFormat({
        id: 'k50-001-20260610',
        employeeId: 'emp-001',
        departmentId: 'DEPT-OP',
        workDate: '2026-06-10',
        eventType: 'CHECK_IN',
        eventTimestamp: '2026-06-10T01:00:00Z',
        sourceMethod: 'ZKTECO_K50'
      })
    ).toBe('DEVICE_IMPORT_OR_CORRECTION');
  });

  it('derives Asia/Vientiane (UTC+7) date across midnight boundary correctly', () => {
    // 2026-06-10T18:30:00Z is 2026-06-11 01:30 in Asia/Vientiane
    const derived = deriveVientianeDateAndMinutes('2026-06-10T18:30:00Z');
    expect(derived).not.toBeNull();
    expect(derived?.workDate).toBe('2026-06-11');
    expect(derived?.minutesOfDay).toBe(90);
  });

  it('detects duplicates, UTC+7 drift, overnight shifts, provisional GPS separation, and employee anomalies without mutating inputs', () => {
    const events: ReconcileAttendanceInput[] = [
      // Standard day with legacy + canonical duplicate CHECK_IN
      {
        id: 'att-legacy-dup-in',
        employeeId: 'emp-001',
        departmentId: 'DEPT-OP',
        workDate: '2026-06-10',
        eventType: 'CHECK_IN',
        eventTimestamp: '2026-06-10T01:02:00Z', // 08:02 ICT
        sourceMethod: 'WEB'
      },
      {
        id: 'att-emp-001-2026-06-10-CHECK_IN',
        employeeId: 'emp-001',
        departmentId: 'DEPT-OP',
        workDate: '2026-06-10',
        eventType: 'CHECK_IN',
        eventTimestamp: '2026-06-10T01:05:00Z', // 08:05 ICT
        sourceMethod: 'QR'
      },
      {
        id: 'att-emp-001-2026-06-10-CHECK_OUT',
        employeeId: 'emp-001',
        departmentId: 'DEPT-OP',
        workDate: '2026-06-10',
        eventType: 'CHECK_OUT',
        eventTimestamp: '2026-06-10T09:30:00Z', // 16:30 ICT
        sourceMethod: 'QR'
      },
      // Provisional GPS event — must stay separate and NOT create a duplicate group or unpaired check-in
      {
        id: 'att-gps-prov-22',
        employeeId: 'emp-001',
        departmentId: 'DEPT-OP',
        workDate: '2026-06-10',
        eventType: 'CHECK_IN',
        eventTimestamp: '2026-06-10T01:10:00Z',
        sourceMethod: 'GPS',
        isProvisional: true,
        geofenceVerified: false
      },
      // Overnight shift crossing Vientiane midnight + UTC date drift on check-out
      {
        id: 'att-emp-002-2026-06-10-CHECK_IN',
        employeeId: 'emp-002',
        departmentId: 'DEPT-OP',
        workDate: '2026-06-10',
        eventType: 'CHECK_IN',
        eventTimestamp: '2026-06-10T14:00:00Z', // 21:00 ICT on 2026-06-10
        sourceMethod: 'QR'
      },
      {
        id: 'att-emp-002-2026-06-11-CHECK_OUT',
        employeeId: 'emp-002',
        departmentId: 'DEPT-OP',
        workDate: '2026-06-10', // Wrong UTC date — Vientiane date is 2026-06-11 (06:30 ICT)
        eventType: 'CHECK_OUT',
        eventTimestamp: '2026-06-10T23:30:00Z',
        sourceMethod: 'QR'
      },
      // Inactive employee anomaly
      {
        id: 'att-emp-inactive-2026-06-10-CHECK_IN',
        employeeId: 'emp-inactive',
        departmentId: 'DEPT-ADM',
        workDate: '2026-06-10',
        eventType: 'CHECK_IN',
        eventTimestamp: '2026-06-10T01:00:00Z',
        sourceMethod: 'WEB'
      },
      // Missing employee anomaly
      {
        id: 'att-ghost-2026-06-10-CHECK_IN',
        employeeId: 'emp-does-not-exist',
        departmentId: 'DEPT-ADM',
        workDate: '2026-06-10',
        eventType: 'CHECK_IN',
        eventTimestamp: '2026-06-10T01:00:00Z',
        sourceMethod: 'WEB'
      },
      // Department mismatch anomaly
      {
        id: 'att-emp-001-2026-06-12-CHECK_IN',
        employeeId: 'emp-001',
        departmentId: 'DEPT-FIN',
        workDate: '2026-06-12',
        eventType: 'CHECK_IN',
        eventTimestamp: '2026-06-12T01:00:00Z',
        sourceMethod: 'WEB'
      }
    ];

    const snapshotBefore = JSON.stringify(events);
    const report = reconcileAttendanceRecords(events, sampleEmployees);

    // Strictly non-destructive
    expect(JSON.stringify(events)).toBe(snapshotBefore);
    expect(report.timezone).toBe('Asia/Vientiane');
    expect(report.totalEventsScanned).toBe(events.length);
    expect(report.provisionalGpsCount).toBe(1);
    expect(report.migrationReady).toBe(false);

    // Duplicate group prefers canonical ID and lists legacy ID as archive reference
    expect(report.duplicateGroups).toHaveLength(1);
    expect(report.duplicateGroups[0].recommendedPrimaryId).toBe('att-emp-001-2026-06-10-CHECK_IN');
    expect(report.duplicateGroups[0].legacyIdsToArchiveReference).toEqual(['att-legacy-dup-in']);

    // UTC vs Asia/Vientiane drift caught
    expect(report.dateDriftAnomalies).toHaveLength(1);
    expect(report.dateDriftAnomalies[0].eventId).toBe('att-emp-002-2026-06-11-CHECK_OUT');
    expect(report.dateDriftAnomalies[0].storedWorkDate).toBe('2026-06-10');
    expect(report.dateDriftAnomalies[0].vientianeWorkDate).toBe('2026-06-11');

    // Shift pairing reconciled both standard day AND overnight shift
    expect(report.shiftPairing.pairedStandardDays).toBe(1);
    expect(report.shiftPairing.pairedOvernightShifts).toBe(1);

    // Unmatched / inactive / department-mismatched employee checks
    const reasons = report.unmatchedEmployeeAnomalies.map((a) => a.reason).sort();
    expect(reasons).toEqual(['DEPARTMENT_MISMATCH', 'EMPLOYEE_INACTIVE', 'EMPLOYEE_NOT_FOUND']);
  });
});

describe('V3.2.2 API v1 Readiness, Audit Chain & Reconciliation RBAC', () => {
  let appHandle: { baseUrl: string; close: () => Promise<void> };

  const users: Record<string, { token: DecodedIdToken; profile: TrustedUserRecord }> = {
    'tok-emp-verified-token-001': {
      token: makeDecodedToken('uid-emp', 'emp@lhse.la'),
      profile: {
        uid: 'uid-emp',
        roleTemplate: 'EMPLOYEE_USER',
        departmentId: 'DEPT-OP',
        departmentScopes: ['DEPT-OP'],
        canViewSensitive: false,
        status: 'ACTIVE',
        tokenVersion: 1
      }
    },
    'tok-dept-verified-token-002': {
      token: makeDecodedToken('uid-dept', 'dept@lhse.la'),
      profile: {
        uid: 'uid-dept',
        roleTemplate: 'DEPARTMENT_ADMIN',
        departmentId: 'DEPT-OP',
        departmentScopes: ['DEPT-OP'],
        canViewSensitive: false,
        status: 'ACTIVE',
        tokenVersion: 1
      }
    },
    'tok-hr-verified-token-003': {
      token: makeDecodedToken('uid-hr', 'hr@lhse.la'),
      profile: {
        uid: 'uid-hr',
        roleTemplate: 'HR_ADMIN',
        departmentId: 'DEPT-ADM',
        departmentScopes: ['DEPT-ADM'],
        canViewSensitive: true,
        status: 'ACTIVE',
        tokenVersion: 1
      }
    },
    'tok-auditor-verified-token-004': {
      token: makeDecodedToken('uid-auditor', 'auditor@lhse.la'),
      profile: {
        uid: 'uid-auditor',
        roleTemplate: 'AUDITOR',
        departmentId: 'DEPT-AUDIT',
        departmentScopes: ['DEPT-AUDIT'],
        canViewSensitive: false,
        status: 'ACTIVE',
        tokenVersion: 1
      }
    }
  };

  beforeEach(async () => {
    clearSecurityEventsForTest();
    invalidateUserProfileCache();
    setAuthTestHooks({
      verifyToken: async (rawToken: string) => {
        const match = users[rawToken];
        if (!match) throw new Error('Invalid test token');
        return match.token;
      },
      resolveProfile: async (decoded: DecodedIdToken): Promise<ProfileLookupResult> => {
        const found = Object.values(users).find((u) => u.token.uid === decoded.uid);
        return found ? { status: 'FOUND', profile: found.profile } : { status: 'CONFIRMED_NOT_FOUND' };
      }
    });
    appHandle = await startTestApp();
  });

  afterEach(async () => {
    setAuthTestHooks({});
    invalidateUserProfileCache();
    await appHandle.close();
  });

  it('reports configLevelOnly readiness and auditChainIntegrity on GET /api/v1/ready', async () => {
    const res = await reqJson(appHandle.baseUrl, 'GET', '/api/v1/ready');
    expect([200, 503]).toContain(res.status);
    expect(res.data.configLevelOnly).toBe(true);
    const checks = res.data.checks as Record<string, unknown>;
    expect(checks.auditChainIntegrity).toBe('VERIFIED');
  });

  it('returns chainIntegrity on GET /api/v1/security/audit-events for AUDITOR and blocks EMPLOYEE_USER', async () => {
    const denied = await reqJson(appHandle.baseUrl, 'GET', '/api/v1/security/audit-events', 'tok-emp-verified-token-001');
    expect(denied.status).toBe(403);

    const ok = await reqJson(appHandle.baseUrl, 'GET', '/api/v1/security/audit-events', 'tok-auditor-verified-token-004');
    expect(ok.status).toBe(200);
    const chain = ok.data.chainIntegrity as { valid?: boolean } | undefined;
    expect(chain?.valid).toBe(true);
  });

  it('enforces RBAC and department scoping on POST /api/v1/attendance/reconcile-report', async () => {
    const payload = {
      events: [
        {
          id: 'att-emp-001-2026-06-10-CHECK_IN',
          employeeId: 'emp-001',
          departmentId: 'DEPT-OP',
          workDate: '2026-06-10',
          eventType: 'CHECK_IN',
          eventTimestamp: '2026-06-10T01:00:00Z',
          sourceMethod: 'QR'
        },
        {
          id: 'att-emp-009-2026-06-10-CHECK_IN',
          employeeId: 'emp-009',
          departmentId: 'DEPT-FIN',
          workDate: '2026-06-10',
          eventType: 'CHECK_IN',
          eventTimestamp: '2026-06-10T01:05:00Z',
          sourceMethod: 'WEB'
        }
      ],
      employees: [
        { id: 'emp-001', departmentId: 'DEPT-OP', employmentStatus: 'ACTIVE', accountStatus: 'ACTIVE' },
        { id: 'emp-009', departmentId: 'DEPT-FIN', employmentStatus: 'ACTIVE', accountStatus: 'ACTIVE' }
      ]
    };

    // EMPLOYEE_USER blocked
    const empRes = await reqJson(appHandle.baseUrl, 'POST', '/api/v1/attendance/reconcile-report', 'tok-emp-verified-token-001', payload);
    expect(empRes.status).toBe(403);

    // DEPARTMENT_ADMIN strictly scoped to DEPT-OP (only 1 of the 2 events scanned)
    const deptRes = await reqJson(appHandle.baseUrl, 'POST', '/api/v1/attendance/reconcile-report', 'tok-dept-verified-token-002', payload);
    expect(deptRes.status).toBe(200);
    expect(deptRes.data.totalEventsScanned).toBe(1);
    expect(deptRes.data.timezone).toBe('Asia/Vientiane');

    // HR_ADMIN scans across all departments
    const hrRes = await reqJson(appHandle.baseUrl, 'POST', '/api/v1/attendance/reconcile-report', 'tok-hr-verified-token-003', payload);
    expect(hrRes.status).toBe(200);
    expect(hrRes.data.totalEventsScanned).toBe(2);
    expect(hrRes.data.migrationReady).toBe(true);
  });
});

describe('V3.2.2 Firestore Rules Hardening Invariants', () => {
  const rulesText = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');

  it('enforces payroll financial field immutability, version increment, and APPROVED prerequisite before LOCKED/PAID', () => {
    expect(rulesText).toContain('function isValidPayrollRecord(data)');
    expect(rulesText).toMatch(
      /affectedKeys\(\)\.hasOnly\(\[\s*'status',\s*'approvedBy',\s*'approvedByUids',\s*'reviewerNotes',\s*'updatedAt',\s*'version'\s*\]\)/
    );
    expect(rulesText).toContain("existing().status == 'APPROVED'");
    expect(rulesText).toContain('incoming().version == existing().version + 1');
  });

  it('enforces strict workflow_idempotency key & SHA-256 digest schema', () => {
    expect(rulesText).toContain('function isValidWorkflowIdempotency(data, keyId)');
    expect(rulesText).toContain("data.digest.matches('^[a-f0-9]{64}$')");
    expect(rulesText).toContain('isValidWorkflowIdempotency(incoming(), keyId)');
  });

  it('blocks self-approval by employeeId on benefit_requests and business_trips', () => {
    const matches = rulesText.match(/existing\(\)\.employeeId != request\.auth\.uid/g) || [];
    expect(matches.length).toBeGreaterThanOrEqual(2);
  });
});
