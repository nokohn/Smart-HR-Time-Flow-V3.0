import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  configureServerFirebaseConfig,
  fetchTrustedUserProfileFromFirestore,
  invalidateUserProfileCache,
  type DecodedIdToken
} from '../../server/middleware/auth.ts';

const UID = 'phase02-user-001';

function firestoreString(value: string) {
  return { stringValue: value };
}

function profileFields(overrides: Record<string, unknown> = {}) {
  return {
    uid: firestoreString(UID),
    organizationId: firestoreString('LHSE'),
    departmentId: firestoreString('ADM-FIN'),
    roleTemplate: firestoreString('HR_ADMIN'),
    status: firestoreString('ACTIVE'),
    tokenVersion: { integerValue: '2' },
    departmentScopes: { arrayValue: { values: [firestoreString('ADM-FIN')] } },
    canViewSensitive: { booleanValue: true },
    ...overrides
  };
}

function decodedToken(uid = UID): DecodedIdToken {
  return {
    uid,
    sub: uid,
    aud: 'demo-lhse-rules',
    iss: 'https://securetoken.google.com/demo-lhse-rules',
    iat: 1_800_000_000,
    exp: 1_800_003_600,
    auth_time: 1_800_000_000,
    firebase: { sign_in_provider: 'google.com', identities: {} }
  } as DecodedIdToken;
}

async function resolve(fields: Record<string, unknown>) {
  configureServerFirebaseConfig('demo-lhse-rules', '(default)');
  invalidateUserProfileCache();
  const fetchMock = async () =>
    new Response(JSON.stringify({ fields }), {
      status: 200,
      headers: { 'content-type': 'application/json' }
    });
  return fetchTrustedUserProfileFromFirestore(decodedToken(), 'test-id-token', fetchMock as typeof fetch, {
    bypassCache: true
  });
}

afterEach(() => invalidateUserProfileCache());

describe('Phase 02 — Authoritative Firebase Profile & Rules Integrity Hardening', () => {
  it('accepts a correctly bound active LHSE profile', async () => {
    const result = await resolve(profileFields());
    expect(result.status).toBe('FOUND');
    if (result.status === 'FOUND') {
      expect(result.profile.uid).toBe(UID);
      expect(result.profile.departmentId).toBe('ADM-FIN');
      expect(result.profile.departmentScopes).toEqual(['ADM-FIN']);
      expect(result.profile.tokenVersion).toBe(2);
    }
  });

  it('accepts UNASSIGNED EMPLOYEE_USER with Firestore REST empty array { arrayValue: {} } without lockout', async () => {
    const restEmptyArray = await resolve(
      profileFields({
        roleTemplate: firestoreString('EMPLOYEE_USER'),
        departmentId: firestoreString('UNASSIGNED'),
        departmentScopes: { arrayValue: {} },
        canViewSensitive: { booleanValue: false }
      })
    );
    expect(restEmptyArray.status).toBe('FOUND');
    if (restEmptyArray.status === 'FOUND') {
      expect(restEmptyArray.profile.departmentId).toBe('UNASSIGNED');
      expect(restEmptyArray.profile.departmentScopes).toEqual([]);
      expect(restEmptyArray.profile.canViewSensitive).toBe(false);
    }

    const explicitEmptyValues = await resolve(
      profileFields({
        roleTemplate: firestoreString('EMPLOYEE_USER'),
        departmentId: firestoreString('UNASSIGNED'),
        departmentScopes: { arrayValue: { values: [] } },
        canViewSensitive: { booleanValue: false }
      })
    );
    expect(explicitEmptyValues.status).toBe('FOUND');
  });

  it('rejects missing or mismatched profile UID', async () => {
    const missingUid = Object.fromEntries(
      Object.entries(profileFields()).filter(([key]) => key !== 'uid')
    );
    expect(await resolve(missingUid)).toMatchObject({ status: 'INVALID', reason: 'PROFILE_UID_MISMATCH' });
    expect(await resolve(profileFields({ uid: firestoreString('another-user') }))).toMatchObject({
      status: 'INVALID',
      reason: 'PROFILE_UID_MISMATCH'
    });
  });

  it('rejects profiles missing or outside the LHSE organization', async () => {
    const missingOrg = Object.fromEntries(
      Object.entries(profileFields()).filter(([key]) => key !== 'organizationId')
    );
    expect(await resolve(missingOrg)).toMatchObject({ status: 'INVALID', reason: 'PROFILE_ORGANIZATION_MISMATCH' });
    expect(await resolve(profileFields({ organizationId: firestoreString('OTHER') }))).toMatchObject({
      status: 'INVALID',
      reason: 'PROFILE_ORGANIZATION_MISMATCH'
    });
  });

  it('rejects invalid or wildcard department identifiers and department scopes', async () => {
    for (const badDept of ['DEV/../BOD', 'ALL', '*', '']) {
      expect(await resolve(profileFields({ departmentId: firestoreString(badDept) }))).toMatchObject({
        status: 'INVALID',
        reason: 'INVALID_PROFILE_DEPARTMENT'
      });
    }

    for (const badScope of ['*', 'ALL', 'UNASSIGNED', '../BOD']) {
      expect(
        await resolve(
          profileFields({
            departmentScopes: { arrayValue: { values: [firestoreString(badScope)] } }
          })
        )
      ).toMatchObject({
        status: 'INVALID',
        reason: 'INVALID_PROFILE_DEPARTMENT_SCOPES'
      });
    }

    // Malformed non-arrayValue shape
    expect(await resolve(profileFields({ departmentScopes: { stringValue: 'ADM-FIN' } }))).toMatchObject({
      status: 'INVALID',
      reason: 'INVALID_PROFILE_DEPARTMENT_SCOPES'
    });

    // Over-limit scopes (>32)
    const tooManyScopes = Array.from({ length: 33 }, (_, i) => firestoreString(`DEPT-${i}`));
    expect(
      await resolve(profileFields({ departmentScopes: { arrayValue: { values: tooManyScopes } } }))
    ).toMatchObject({
      status: 'INVALID',
      reason: 'INVALID_PROFILE_DEPARTMENT_SCOPES'
    });
  });

  it('rejects privileged roles on UNASSIGNED and UNASSIGNED employees with non-empty scopes', async () => {
    for (const role of ['SUPER_ADMIN', 'HR_ADMIN', 'DEPARTMENT_ADMIN', 'PAYROLL_ADMIN', 'AUDITOR']) {
      expect(
        await resolve(
          profileFields({
            roleTemplate: firestoreString(role),
            departmentId: firestoreString('UNASSIGNED'),
            departmentScopes: { arrayValue: {} }
          })
        )
      ).toMatchObject({
        status: 'INVALID',
        reason: 'UNASSIGNED_PROFILE_PRIVILEGE_MISMATCH'
      });
    }

    expect(
      await resolve(
        profileFields({
          roleTemplate: firestoreString('EMPLOYEE_USER'),
          departmentId: firestoreString('UNASSIGNED'),
          departmentScopes: { arrayValue: { values: [firestoreString('ADM-FIN')] } }
        })
      )
    ).toMatchObject({
      status: 'INVALID',
      reason: 'UNASSIGNED_PROFILE_PRIVILEGE_MISMATCH'
    });
  });

  it('rejects zero, negative, fractional, unsafe integer, and wrong-type tokenVersion values', async () => {
    const badTokenVersions: Record<string, unknown>[] = [
      { integerValue: '0' },
      { integerValue: '-1' },
      { doubleValue: 1.5 },
      { integerValue: '9007199254740992' },
      { stringValue: 'corrupted' },
      { booleanValue: true }
    ];
    for (const bad of badTokenVersions) {
      expect(await resolve(profileFields({ tokenVersion: bad }))).toMatchObject({
        status: 'INVALID',
        reason: 'INVALID_PROFILE_TOKEN_VERSION'
      });
    }
  });

  it('verifies Firebase config alignment, blueprint completeness, default-deny, zero deletes, and fail-closed Storage rules', () => {
    const root = process.cwd();
    const firebaseJson = JSON.parse(fs.readFileSync(path.join(root, 'firebase.json'), 'utf8'));
    const appletConfig = JSON.parse(fs.readFileSync(path.join(root, 'firebase-applet-config.json'), 'utf8'));
    const blueprint = JSON.parse(fs.readFileSync(path.join(root, 'firebase-blueprint.json'), 'utf8'));
    const firestoreRules = fs.readFileSync(path.join(root, 'firestore.rules'), 'utf8');
    const storageRules = fs.readFileSync(path.join(root, 'storage.rules'), 'utf8');

    // Named Firestore database alignment
    expect(firebaseJson.firestore.database).toBe('ai-studio-4708e5cc-40e8-4052-8fc4-ec9d528d2d10');
    expect(appletConfig.firestoreDatabaseId).toBe(firebaseJson.firestore.database);

    // Every blueprint collection must have a match block in firestore.rules
    const blueprintTopCollections = Array.from(
      new Set(Object.keys(blueprint.firestore ?? {}).map((p) => p.replace(/^\//, '').split('/')[0]))
    );
    const ruleMatches = new Set(
      Array.from(firestoreRules.matchAll(/match\s+\/([a-zA-Z0-9_-]+)\//g)).map((m) => m[1])
    );
    const missingInRules = blueprintTopCollections.filter((c) => !ruleMatches.has(c));
    expect(missingInRules).toEqual([]);

    // Global default-deny in both rulesets
    expect(firestoreRules).toContain('match /{document=**}');
    expect(firestoreRules).toContain('allow read, write: if false;');
    expect(storageRules).toContain('match /{allPaths=**}');
    expect(storageRules).toContain('allow read, write: if false;');

    // Zero client deletes permitted in Firestore
    const deleteRules = Array.from(firestoreRules.matchAll(/allow\s+delete:\s*if\s+([^;]+);/g)).map((m) =>
      m[1].trim()
    );
    expect(deleteRules.length).toBeGreaterThanOrEqual(50);
    expect(deleteRules.every((cond) => cond === 'false')).toBe(true);

    // Phase 02 profile integrity helper enforced in firestore.rules
    expect(firestoreRules).toContain('function isValidUserProfileIntegrity(data)');
    expect(firestoreRules).toContain("!(departmentId in ['ALL', '*'])");
    expect(firestoreRules).toContain("data.departmentId != 'UNASSIGNED'");

    // Storage rules remain strictly fail-closed on active custom claims
    expect(storageRules).toContain("'lhseStatus' in request.auth.token");
    expect(storageRules).toContain("'lhseRole' in request.auth.token");
    expect(storageRules).toContain("'lhseDept' in request.auth.token");
    expect(storageRules).toContain("'lhseTokenVersion' in request.auth.token");
  });
});
