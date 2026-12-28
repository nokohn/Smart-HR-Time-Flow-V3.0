/**
 * Smart-HR-Time Flow V3.2.1 — Real Firebase Emulator Security Rules Suite (V321-004)
 *
 * Uses @firebase/rules-unit-testing against live Firestore & Storage Local Emulators.
 *
 * Execution command (requires Java 17+ JRE + Firebase CLI in CI / Staging):
 *   firebase emulators:exec --only firestore,storage "npm run test:emulator:strict"
 *
 * Honest Release Gate Behavior:
 * - When `REQUIRE_EMULATOR=true` (used by `npm run test:emulator:strict` in CI/release gate)
 *   and `FIRESTORE_EMULATOR_HOST` is missing, this suite FAILS HARD (never silent skip!).
 * - When `npm test` runs in a Java-less container without `REQUIRE_EMULATOR=true`,
 *   live emulator tests are cleanly skipped and clearly marked as BLOCKED / NOT_TESTED.
 */
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment
} from '@firebase/rules-unit-testing';
import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  writeBatch
} from 'firebase/firestore';
import { ref, uploadString, getBytes, deleteObject } from 'firebase/storage';

const PROJECT_ID = process.env.GCLOUD_PROJECT || 'demo-lhse-rules';
const FIRESTORE_EMULATOR_HOST = process.env.FIRESTORE_EMULATOR_HOST || '';
const STORAGE_EMULATOR_HOST = process.env.FIREBASE_STORAGE_EMULATOR_HOST || '';
const REQUIRE_EMULATOR = process.env.REQUIRE_EMULATOR === 'true';

function parseHostPort(hostPort: string, defaultPort: number): { host: string; port: number } {
  const [host, portRaw] = hostPort.split(':');
  return {
    host: host || '127.0.0.1',
    port: Number(portRaw) || defaultPort
  };
}

describe('Firestore & Storage Security Rules — Real @firebase/rules-unit-testing Emulator Suite (V321-004)', () => {
  if (REQUIRE_EMULATOR && (!FIRESTORE_EMULATOR_HOST || !STORAGE_EMULATOR_HOST)) {
    it('FAILS RELEASE GATE when REQUIRE_EMULATOR=true but FIRESTORE_EMULATOR_HOST or FIREBASE_STORAGE_EMULATOR_HOST is unset', () => {
      throw new Error(
        'RELEASE_GATE_BLOCKED: Both FIRESTORE_EMULATOR_HOST and FIREBASE_STORAGE_EMULATOR_HOST are required when REQUIRE_EMULATOR=true. Run via: firebase emulators:exec --config firebase.emulator.json --only firestore,storage "npm run test:emulator:strict"'
      );
    });
    return;
  }

  let testEnv: RulesTestEnvironment | null = null;

  beforeAll(async () => {
    if (!FIRESTORE_EMULATOR_HOST) return;
    const firestoreRules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
    const storageRules = fs.readFileSync(path.resolve(process.cwd(), 'storage.rules'), 'utf8');
    const fsAddr = parseHostPort(FIRESTORE_EMULATOR_HOST, 8080);
    const stAddr = STORAGE_EMULATOR_HOST ? parseHostPort(STORAGE_EMULATOR_HOST, 9199) : null;

    testEnv = await initializeTestEnvironment({
      projectId: PROJECT_ID,
      firestore: {
        host: fsAddr.host,
        port: fsAddr.port,
        rules: firestoreRules
      },
      ...(stAddr
        ? {
            storage: {
              host: stAddr.host,
              port: stAddr.port,
              rules: storageRules
            }
          }
        : {})
    });
  });

  afterAll(async () => {
    if (testEnv) {
      await testEnv.cleanup();
      testEnv = null;
    }
  });

  beforeEach(async () => {
    if (!testEnv) return;
    await testEnv.clearFirestore();
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      // Seed authoritative users
      await setDoc(doc(db, 'users', 'uid-super'), {
        uid: 'uid-super',
        email: 'super@lhse.la',
        organizationId: 'LHSE',
        departmentId: 'BOD',
        departmentScopes: ['ADM-FIN', 'B-PLAN', 'FLY-ASH', 'DEV', 'AUDIT', 'BOD'],
        roleTemplate: 'SUPER_ADMIN',
        status: 'ACTIVE',
        canViewSensitive: true
      });
      await setDoc(doc(db, 'users', 'uid-hr'), {
        uid: 'uid-hr',
        email: 'hr@lhse.la',
        organizationId: 'LHSE',
        departmentId: 'ADM-FIN',
        departmentScopes: ['ADM-FIN', 'DEV'],
        roleTemplate: 'HR_ADMIN',
        status: 'ACTIVE',
        canViewSensitive: true
      });
      await setDoc(doc(db, 'users', 'uid-dept-dev'), {
        uid: 'uid-dept-dev',
        email: 'dept.dev@lhse.la',
        organizationId: 'LHSE',
        departmentId: 'DEV',
        departmentScopes: ['DEV'],
        roleTemplate: 'DEPARTMENT_ADMIN',
        status: 'ACTIVE',
        canViewSensitive: false
      });
      await setDoc(doc(db, 'users', 'uid-emp-dev'), {
        uid: 'uid-emp-dev',
        email: 'emp.dev@lhse.la',
        organizationId: 'LHSE',
        departmentId: 'DEV',
        departmentScopes: ['DEV'],
        roleTemplate: 'EMPLOYEE_USER',
        status: 'ACTIVE',
        canViewSensitive: false
      });
      await setDoc(doc(db, 'users', 'uid-unassigned'), {
        uid: 'uid-unassigned',
        email: 'newbie@lhse.la',
        organizationId: 'LHSE',
        departmentId: 'UNASSIGNED',
        departmentScopes: [],
        roleTemplate: 'EMPLOYEE_USER',
        status: 'ACTIVE',
        canViewSensitive: false
      });
      await setDoc(doc(db, 'users', 'uid-suspended-former-bootstrap'), {
        uid: 'uid-suspended-former-bootstrap',
        email: 'nokohn@gmail.com',
        organizationId: 'LHSE',
        departmentId: 'BOD',
        roleTemplate: 'SUPER_ADMIN',
        status: 'SUSPENDED',
        canViewSensitive: true
      });
      await setDoc(doc(db, 'employees', 'emp-dev-1'), {
        id: 'emp-dev-1',
        organizationId: 'LHSE',
        departmentId: 'DEV',
        unitType: 'DEPARTMENT',
        fullNameLo: 'ພະນັກງານ ພັດທະນາ 1',
        linkedUserId: 'uid-emp-dev',
        accountStatus: 'ACTIVE',
        employmentStatus: 'ACTIVE'
      });
    });
  });

  const itWithEmulator = it.skipIf(!FIRESTORE_EMULATOR_HOST);
  const itWithStorageEmulator = it.skipIf(!FIRESTORE_EMULATOR_HOST || !STORAGE_EMULATOR_HOST);

  itWithEmulator('V321-001: denies formerly privileged nokohn@gmail.com when SUSPENDED or missing users/{uid}', async () => {
    const suspendedDb = testEnv!
      .authenticatedContext('uid-suspended-former-bootstrap', { email: 'nokohn@gmail.com', email_verified: true })
      .firestore();
    await assertFails(getDoc(doc(suspendedDb, 'employees', 'emp-dev-1')));

    const missingDb = testEnv!
      .authenticatedContext('uid-nokohn-missing', { email: 'nokohn@gmail.com', email_verified: true })
      .firestore();
    await assertFails(getDoc(doc(missingDb, 'employees', 'emp-dev-1')));
    await assertFails(
      setDoc(doc(missingDb, 'users', 'uid-nokohn-missing'), {
        uid: 'uid-nokohn-missing',
        email: 'nokohn@gmail.com',
        organizationId: 'LHSE',
        departmentId: 'BOD',
        roleTemplate: 'SUPER_ADMIN',
        status: 'ACTIVE',
        canViewSensitive: true
      })
    );
  });

  itWithEmulator('V33-P02-001: rejects malformed roles, wildcard/ALL scopes, invalid tokenVersion, and privileged UNASSIGNED assignment', async () => {
    await testEnv!.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'users', 'uid-super-p02'), {
        uid: 'uid-super-p02',
        email: 'super.p02@lhse.la',
        organizationId: 'LHSE',
        departmentId: 'BOD',
        category: 'ADMIN',
        roleTemplate: 'SUPER_ADMIN',
        status: 'ACTIVE',
        tokenVersion: 1,
        createdAt: '2026-12-24T00:00:00.000Z',
        version: 1,
        departmentScopes: ['ADM-FIN', 'B-PLAN', 'FLY-ASH', 'DEV', 'AUDIT', 'BOD'],
        allowedModules: ['hub', 'dashboard'],
        canViewSensitive: true
      });
    });

    const adminDb = testEnv!
      .authenticatedContext('uid-super-p02', { email: 'super.p02@lhse.la', email_verified: true })
      .firestore();
    const profileRef = doc(adminDb, 'users', 'uid-super-p02');

    await assertFails(updateDoc(profileRef, { roleTemplate: 'ROOT', version: 2 }));
    await assertFails(updateDoc(profileRef, { departmentId: '../BOD', version: 2 }));
    await assertFails(updateDoc(profileRef, { departmentId: 'ALL', version: 2 }));
    await assertFails(updateDoc(profileRef, { departmentId: 'UNASSIGNED', version: 2 }));
    await assertFails(updateDoc(profileRef, { tokenVersion: 0, version: 2 }));
    await assertFails(updateDoc(profileRef, { departmentScopes: ['*'], version: 2 }));
    await assertFails(updateDoc(profileRef, { departmentScopes: ['ALL'], version: 2 }));
    await assertFails(updateDoc(profileRef, { departmentScopes: ['UNASSIGNED'], version: 2 }));
  });

  itWithEmulator('V33-P02-002: allows valid UNASSIGNED EMPLOYEE_USER with empty departmentScopes to update own displayName only', async () => {
    await testEnv!.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'users', 'uid-unassigned-emp'), {
        uid: 'uid-unassigned-emp',
        email: 'new.staff@lhse.la',
        organizationId: 'LHSE',
        departmentId: 'UNASSIGNED',
        category: 'USER',
        roleTemplate: 'EMPLOYEE_USER',
        status: 'ACTIVE',
        tokenVersion: 1,
        createdAt: '2026-12-24T00:00:00.000Z',
        version: 1,
        departmentScopes: [],
        allowedModules: ['hub', 'portal'],
        canViewSensitive: false
      });
    });

    const empDb = testEnv!
      .authenticatedContext('uid-unassigned-emp', { email: 'new.staff@lhse.la', email_verified: true })
      .firestore();
    const selfRef = doc(empDb, 'users', 'uid-unassigned-emp');

    await assertSucceeds(updateDoc(selfRef, { displayName: 'New LHSE Staff', updatedAt: '2026-12-24T00:05:00.000Z' }));
    await assertFails(updateDoc(selfRef, { roleTemplate: 'HR_ADMIN', updatedAt: '2026-12-24T00:06:00.000Z' }));
    await assertFails(updateDoc(selfRef, { departmentId: 'ADM-FIN', updatedAt: '2026-12-24T00:07:00.000Z' }));
  });

  itWithEmulator('V321-002: enforces HR verification gate and coupled getAfter() leave_requests + leave_balances atomic approval', async () => {
    await testEnv!.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'leave_requests', 'lr-dev-1'), {
        id: 'lr-dev-1',
        organizationId: 'LHSE',
        departmentId: 'DEV',
        employeeId: 'emp-dev-1',
        leaveTypeId: 'ANNUAL',
        startDate: '2026-06-10',
        endDate: '2026-06-12',
        daysRequested: 3,
        status: 'SUBMITTED',
        createdBy: 'uid-emp-dev',
        createdAt: '2026-06-01T01:00:00Z',
        version: 1
      });
      await setDoc(doc(db, 'leave_balances', 'lb-emp-dev-1-ANNUAL-2026'), {
        id: 'lb-emp-dev-1-ANNUAL-2026',
        organizationId: 'LHSE',
        departmentId: 'DEV',
        employeeId: 'emp-dev-1',
        leaveTypeId: 'ANNUAL',
        year: 2026,
        openingBalance: 15,
        accrued: 0,
        used: 2,
        remaining: 13,
        version: 1,
        createdBy: 'uid-hr',
        createdAt: '2026-01-01T00:00:00Z'
      });
    });

    const deptAdminDb = testEnv!.authenticatedContext('uid-dept-dev', { email_verified: true }).firestore();
    const hrDb = testEnv!.authenticatedContext('uid-hr', { email_verified: true }).firestore();

    // DEPARTMENT_ADMIN standalone approval MUST FAIL
    await assertFails(
      updateDoc(doc(deptAdminDb, 'leave_requests', 'lr-dev-1'), {
        status: 'APPROVED',
        approvedBy: 'uid-dept-dev',
        balanceDocId: 'lb-emp-dev-1-ANNUAL-2026',
        version: 2
      })
    );

    // DEPARTMENT_ADMIN coupled direct approval MUST FAIL (Mandatory HR Verification Gate — V3.3 policy)
    const deniedDeptBatch = writeBatch(deptAdminDb);
    deniedDeptBatch.update(doc(deptAdminDb, 'leave_requests', 'lr-dev-1'), {
      status: 'APPROVED',
      approvedBy: 'uid-dept-dev',
      balanceDocId: 'lb-emp-dev-1-ANNUAL-2026',
      version: 2
    });
    deniedDeptBatch.update(doc(deptAdminDb, 'leave_balances', 'lb-emp-dev-1-ANNUAL-2026'), {
      used: 5,
      remaining: 10,
      lastLeaveRequestId: 'lr-dev-1',
      version: 2
    });
    await assertFails(deniedDeptBatch.commit());

    // DEPARTMENT_ADMIN forwarding SUBMITTED -> HR_REVIEW MUST SUCCEED
    await assertSucceeds(
      updateDoc(doc(deptAdminDb, 'leave_requests', 'lr-dev-1'), {
        status: 'HR_REVIEW',
        approvedBy: 'uid-dept-dev',
        version: 2
      })
    );

    // HR_ADMIN standalone approval WITHOUT deducting leave_balances MUST FAIL
    await assertFails(
      updateDoc(doc(hrDb, 'leave_requests', 'lr-dev-1'), {
        status: 'APPROVED',
        approvedBy: 'uid-hr',
        balanceDocId: 'lb-emp-dev-1-ANNUAL-2026',
        version: 3
      })
    );

    // HR_ADMIN coupled atomic batch (HR_REVIEW -> APPROVED + leave_balances deduction) MUST SUCCEED
    const batch = writeBatch(hrDb);
    batch.update(doc(hrDb, 'leave_requests', 'lr-dev-1'), {
      status: 'APPROVED',
      approvedBy: 'uid-hr',
      balanceDocId: 'lb-emp-dev-1-ANNUAL-2026',
      version: 3
    });
    batch.update(doc(hrDb, 'leave_balances', 'lb-emp-dev-1-ANNUAL-2026'), {
      used: 5,
      remaining: 10,
      lastLeaveRequestId: 'lr-dev-1',
      version: 2
    });
    await assertSucceeds(batch.commit());
  });

  itWithEmulator('V321-003: blocks forged QR attendance_events without atomic ACTIVE->CONSUMED qr_sessions commit & blocks GPS outside PRESENT', async () => {
    const empDb = testEnv!.authenticatedContext('uid-emp-dev', { email_verified: true }).firestore();

    // Forged QR attendance without qr_sessions consumption MUST FAIL
    await assertFails(
      setDoc(doc(empDb, 'attendance_events', 'att-forged-qr-1'), {
        id: 'att-forged-qr-1',
        organizationId: 'LHSE',
        departmentId: 'DEV',
        employeeId: 'emp-dev-1',
        eventType: 'CHECK_IN',
        sourceMethod: 'QR',
        qrSessionId: 'qr-nonexistent',
        workDate: '2026-06-10',
        attendanceStatus: 'PRESENT',
        createdBy: 'uid-emp-dev',
        createdAt: '2026-06-10T01:00:00Z'
      })
    );

    // Forged GPS PRESENT with geofenceVerified=false MUST FAIL
    await assertFails(
      setDoc(doc(empDb, 'attendance_events', 'att-forged-gps-1'), {
        id: 'att-forged-gps-1',
        organizationId: 'LHSE',
        departmentId: 'DEV',
        employeeId: 'emp-dev-1',
        eventType: 'CHECK_IN',
        sourceMethod: 'GPS',
        geofenceVerified: false,
        isProvisional: true,
        workDate: '2026-06-10',
        attendanceStatus: 'PRESENT',
        createdBy: 'uid-emp-dev',
        createdAt: '2026-06-10T01:00:00Z'
      })
    );

    // Seed ACTIVE qr_session and commit coupled QR consumption + attendance_events atomically -> MUST SUCCEED
    await testEnv!.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'qr_sessions', 'qr-live-1'), {
        id: 'qr-live-1',
        organizationId: 'LHSE',
        departmentId: 'DEV',
        officeId: 'VTE-HQ',
        nonce: 'nonce-abc123456789',
        expiresAt: '2026-06-10T09:00:00Z',
        signature: 'sig-0123456789abcdef0123456789abcdef',
        status: 'ACTIVE',
        createdAt: '2026-06-10T01:00:00Z',
        createdBy: 'uid-hr'
      });
    });
    const batch = writeBatch(empDb);
    batch.update(doc(empDb, 'qr_sessions', 'qr-live-1'), {
      status: 'CONSUMED',
      consumedAt: '2026-06-10T01:05:00Z',
      consumedByUid: 'uid-emp-dev',
      updatedAt: '2026-06-10T01:05:00Z'
    });
    batch.set(doc(empDb, 'attendance_events', 'att-valid-qr-1'), {
      id: 'att-valid-qr-1',
      organizationId: 'LHSE',
      departmentId: 'DEV',
      employeeId: 'emp-dev-1',
      eventType: 'CHECK_IN',
      sourceMethod: 'QR',
      qrSessionId: 'qr-live-1',
      workDate: '2026-06-10',
      eventTimestamp: '2026-06-10T01:05:00Z',
      idempotencyKey: 'emp-dev-1_2026-06-10_CHECK_IN',
      attendanceStatus: 'PRESENT',
      createdBy: 'uid-emp-dev',
      createdAt: '2026-06-10T01:05:00Z'
    });
    await assertSucceeds(batch.commit());
  });

  itWithEmulator('V321-007: prevents DEPARTMENT_ADMIN from mutating employee departmentId/linkedUserId & prevents forged audit_logs actorUid', async () => {
    const deptDb = testEnv!.authenticatedContext('uid-dept-dev', { email_verified: true }).firestore();

    // DEPARTMENT_ADMIN cannot reassign employee departmentId or linkedUserId
    await assertFails(
      updateDoc(doc(deptDb, 'employees', 'emp-dev-1'), {
        departmentId: 'ADM-FIN'
      })
    );
    await assertFails(
      updateDoc(doc(deptDb, 'employees', 'emp-dev-1'), {
        linkedUserId: 'uid-other'
      })
    );

    // Forged audit_logs with mismatched actorUid or actorRole MUST FAIL
    await assertFails(
      setDoc(doc(deptDb, 'audit_logs', 'aud-forged-1'), {
        id: 'aud-forged-1',
        organizationId: 'LHSE',
        departmentId: 'DEV',
        actorUid: 'uid-super',
        actorRole: 'SUPER_ADMIN',
        action: 'FAKE_EVENT',
        outcome: 'SUCCESS',
        detail: 'forged',
        createdBy: 'uid-dept-dev',
        createdAt: '2026-06-10T01:00:00Z'
      })
    );
  });

  itWithEmulator('enforces default-deny on unknown collections, blocks UNASSIGNED writes, and enforces LHSE No-Overtime deny', async () => {
    const unauthDb = testEnv!.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(unauthDb, 'employees', 'emp-dev-1')));

    const hrDb = testEnv!.authenticatedContext('uid-hr', { email_verified: true }).firestore();
    await assertFails(setDoc(doc(hrDb, 'overtime_requests', 'ot-1'), { organizationId: 'LHSE' }));
    await assertFails(getDoc(doc(hrDb, 'unknown_collection', 'doc-1')));

    const unassignedDb = testEnv!.authenticatedContext('uid-unassigned', { email_verified: true }).firestore();
    await assertFails(
      setDoc(doc(unassignedDb, 'leave_requests', 'lr-unassigned-1'), {
        organizationId: 'LHSE',
        departmentId: 'UNASSIGNED',
        status: 'SUBMITTED',
        createdBy: 'uid-unassigned'
      })
    );
    await assertFails(deleteDoc(doc(hrDb, 'employees', 'emp-dev-1')));
  });

  itWithEmulator('V321-006/007: enforces AUDITOR & EXECUTIVE_USER read-only isolation and workflow_idempotency create-once immutability', async () => {
    await testEnv!.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'users', 'uid-auditor'), {
        uid: 'uid-auditor',
        email: 'auditor@lhse.la',
        organizationId: 'LHSE',
        departmentId: 'AUDIT',
        departmentScopes: ['AUDIT'],
        roleTemplate: 'AUDITOR',
        status: 'ACTIVE',
        canViewSensitive: false
      });
      await setDoc(doc(db, 'users', 'uid-exec'), {
        uid: 'uid-exec',
        email: 'exec@lhse.la',
        organizationId: 'LHSE',
        departmentId: 'BOD',
        departmentScopes: ['BOD'],
        roleTemplate: 'EXECUTIVE_USER',
        status: 'ACTIVE',
        canViewSensitive: false
      });
    });

    const auditorDb = testEnv!.authenticatedContext('uid-auditor', { email_verified: true }).firestore();
    await assertSucceeds(getDoc(doc(auditorDb, 'employees', 'emp-dev-1')));
    await assertFails(updateDoc(doc(auditorDb, 'employees', 'emp-dev-1'), { fullNameLo: 'Tampered' }));
    await assertFails(
      setDoc(doc(auditorDb, 'attendance_corrections', 'ac-auditor-1'), {
        id: 'ac-auditor-1',
        organizationId: 'LHSE',
        departmentId: 'AUDIT',
        status: 'SUBMITTED',
        createdBy: 'uid-auditor',
        createdAt: '2026-06-10T01:00:00Z'
      })
    );
    await assertFails(
      setDoc(doc(auditorDb, 'documents', 'doc-auditor-1'), {
        id: 'doc-auditor-1',
        organizationId: 'LHSE',
        departmentId: 'AUDIT',
        status: 'DRAFT',
        createdBy: 'uid-auditor',
        createdAt: '2026-06-10T01:00:00Z'
      })
    );

    const execDb = testEnv!.authenticatedContext('uid-exec', { email_verified: true }).firestore();
    await assertSucceeds(getDoc(doc(execDb, 'employees', 'emp-dev-1')));
    await assertFails(updateDoc(doc(execDb, 'employees', 'emp-dev-1'), { fullNameLo: 'Tampered' }));

    // EMPLOYEE_USER must NOT read a coworker's leave_requests even inside the same department
    await testEnv!.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'leave_requests', 'lr-coworker-dev'), {
        id: 'lr-coworker-dev',
        organizationId: 'LHSE',
        departmentId: 'DEV',
        employeeId: 'emp-dev-other',
        leaveTypeId: 'ANNUAL',
        startDate: '2026-06-20',
        endDate: '2026-06-21',
        daysRequested: 2,
        status: 'SUBMITTED',
        createdBy: 'uid-other-dev',
        createdAt: '2026-06-01T01:00:00Z',
        version: 1
      });
    });
    const empDevDb = testEnv!.authenticatedContext('uid-emp-dev', { email_verified: true }).firestore();
    await assertFails(getDoc(doc(empDevDb, 'leave_requests', 'lr-coworker-dev')));

    // workflow_idempotency: checking non-existent key succeeds (returns !exists()), create succeeds, update/delete fail
    const hrDb = testEnv!.authenticatedContext('uid-hr', { email_verified: true }).firestore();
    const idemRef = doc(hrDb, 'workflow_idempotency', 'wfi-test-key-001');
    const missingSnap = await assertSucceeds(getDoc(idemRef));
    expect(missingSnap.exists()).toBe(false);
    await assertSucceeds(
      setDoc(idemRef, {
        id: 'wfi-test-key-001',
        organizationId: 'LHSE',
        actorUid: 'uid-hr',
        digest: 'a'.repeat(64),
        createdAt: '2026-06-10T01:00:00Z'
      })
    );
    await assertFails(updateDoc(idemRef, { digest: 'b'.repeat(64) }));
    await assertFails(deleteDoc(idemRef));

    // Valid client audit_logs write with matching actorRole succeeds
    await assertSucceeds(
      setDoc(doc(hrDb, 'audit_logs', 'aud-valid-hr-1'), {
        id: 'aud-valid-hr-1',
        organizationId: 'LHSE',
        departmentId: 'ADM-FIN',
        actorUid: 'uid-hr',
        actorRole: 'HR_ADMIN',
        action: 'UPDATE',
        outcome: 'SUCCESS',
        detail: 'Updated record',
        createdBy: 'uid-hr',
        createdAt: '2026-06-10T01:00:00Z'
      })
    );
  });

  itWithStorageEmulator('V321-008: blocks AUDITOR/EXECUTIVE_USER/missing-claim/zero-version uploads and enforces Storage domain write matrix', async () => {
    const auditorStorage = testEnv!
      .authenticatedContext('uid-auditor', {
        email_verified: true,
        lhseStatus: 'ACTIVE',
        lhseRole: 'AUDITOR',
        lhseDept: 'AUDIT',
        lhseTokenVersion: 1
      })
      .storage();

    const targetRef = ref(auditorStorage, 'lhse/DEV/documents/audit-forged.pdf');
    await assertFails(
      uploadString(targetRef, '%PDF-1.4', 'raw', {
        contentType: 'application/pdf',
        customMetadata: {
          organizationId: 'LHSE',
          departmentId: 'DEV',
          ownerUid: 'uid-auditor',
          visibility: 'DEPARTMENT',
          purpose: 'documents'
        }
      })
    );
    await assertFails(deleteObject(targetRef));
    await assertFails(getBytes(targetRef));

    // Missing custom claims MUST FAIL
    const noClaimsStorage = testEnv!
      .authenticatedContext('uid-noclaims', { email_verified: true })
      .storage();
    await assertFails(
      uploadString(ref(noClaimsStorage, 'lhse/DEV/documents/noclaim.pdf'), '%PDF-1.4', 'raw', {
        contentType: 'application/pdf',
        customMetadata: {
          organizationId: 'LHSE',
          departmentId: 'DEV',
          ownerUid: 'uid-noclaims',
          visibility: 'DEPARTMENT',
          purpose: 'documents'
        }
      })
    );

    // Revoked / zero tokenVersion MUST FAIL
    const zeroVerStorage = testEnv!
      .authenticatedContext('uid-doc-admin', {
        email_verified: true,
        lhseStatus: 'ACTIVE',
        lhseRole: 'DOCUMENT_ADMIN',
        lhseDept: 'DEV',
        lhseTokenVersion: 0
      })
      .storage();
    await assertFails(
      uploadString(ref(zeroVerStorage, 'lhse/DEV/documents/revoked.pdf'), '%PDF-1.4', 'raw', {
        contentType: 'application/pdf',
        customMetadata: {
          organizationId: 'LHSE',
          departmentId: 'DEV',
          ownerUid: 'uid-doc-admin',
          visibility: 'DEPARTMENT',
          purpose: 'documents'
        }
      })
    );

    // Valid DOCUMENT_ADMIN with active claims & lhseTokenVersion >= 1 uploading to authorized dept MUST SUCCEED
    const docAdminStorage = testEnv!
      .authenticatedContext('uid-doc-admin', {
        email_verified: true,
        lhseStatus: 'ACTIVE',
        lhseRole: 'DOCUMENT_ADMIN',
        lhseDept: 'DEV',
        lhseTokenVersion: 1
      })
      .storage();
    await assertSucceeds(
      uploadString(ref(docAdminStorage, 'lhse/DEV/documents/official-memo.pdf'), '%PDF-1.4', 'raw', {
        contentType: 'application/pdf',
        customMetadata: {
          organizationId: 'LHSE',
          departmentId: 'DEV',
          ownerUid: 'uid-doc-admin',
          visibility: 'DEPARTMENT',
          purpose: 'documents'
        }
      })
    );
  });
});
