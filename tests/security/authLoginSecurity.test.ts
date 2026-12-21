import http from 'node:http';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { createEnterpriseApp } from '../../server.ts';
import { setAuthTestHooks } from '../../server/middleware/auth.ts';
import {
  clearLoginLockout,
  evaluateLoginPreCheck,
  hashLoginKey,
  issueSignedHumanChallenge,
  issueStepUpChallenge,
  recordFailedLoginAttempt,
  resetAuthLoginGuardForTests,
  verifySignedHumanChallenge,
  verifyStepUpChallenge
} from '../../server/security/authLoginGuard.ts';

async function startTestServer() {
  const app = createEnterpriseApp({ isProduction: false, disableRateLimit: true });
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  if (!addr || typeof addr === 'string') throw new Error('Failed to bind test server');
  return {
    baseUrl: `http://127.0.0.1:${addr.port}`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve()))
  };
}

async function reqJson(
  baseUrl: string,
  method: string,
  path: string,
  options?: { body?: unknown; headers?: Record<string, string> }
) {
  const resp = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(options?.headers || {})
    },
    body: options?.body !== undefined ? JSON.stringify(options.body) : undefined
  });
  const text = await resp.text();
  let json: Record<string, unknown> = {};
  try {
    json = JSON.parse(text) as Record<string, unknown>;
  } catch {
    json = { raw: text };
  }
  return { status: resp.status, headers: resp.headers, json };
}

describe('Hardened Login Guard & System-Linked Session Verification', () => {
  beforeEach(() => {
    resetAuthLoginGuardForTests();
  });

  afterEach(() => {
    setAuthTestHooks({ verifyToken: null, resolveProfile: null });
    resetAuthLoginGuardForTests();
  });

  it('hashes identifiers irreversibly, triggers HMAC challenge after 3 failures, and locks out at 5 failures', () => {
    const email = 'staff.member@lhse.la';
    const hashed = hashLoginKey('id', email);
    expect(hashed.startsWith('id:')).toBe(true);
    expect(hashed).not.toContain('staff');
    expect(hashed).not.toContain('lhse.la');

    const ip = '203.0.113.10';
    const t0 = 1_750_000_000_000;

    // Initial check allowed
    expect(evaluateLoginPreCheck({ clientIp: ip, identifier: email, nowMs: t0 }).allowed).toBe(true);

    // Failures 1 and 2: allowed without challenge
    recordFailedLoginAttempt({ clientIp: ip, identifier: email, method: 'employee_email', nowMs: t0 + 1000 });
    recordFailedLoginAttempt({ clientIp: ip, identifier: email, method: 'employee_email', nowMs: t0 + 2000 });
    expect(evaluateLoginPreCheck({ clientIp: ip, identifier: email, nowMs: t0 + 2500 }).requiresChallenge).toBe(false);

    // Failure 3: requires HMAC anti-bot challenge
    const third = recordFailedLoginAttempt({
      clientIp: ip,
      identifier: email,
      method: 'employee_email',
      nowMs: t0 + 3000
    });
    expect(third.requiresChallenge).toBe(true);
    expect(third.locked).toBe(false);
    expect(third.challenge).toBeDefined();

    // Wrong answer rejected
    const wrongCheck = evaluateLoginPreCheck({
      clientIp: ip,
      identifier: email,
      challengeToken: third.challenge!.token,
      challengeAnswer: third.challenge!.a + third.challenge!.b + 1,
      nowMs: t0 + 3500
    });
    expect(wrongCheck.allowed).toBe(false);
    expect(wrongCheck.requiresChallenge).toBe(true);

    // Correct answer accepted
    const validCheck = evaluateLoginPreCheck({
      clientIp: ip,
      identifier: email,
      challengeToken: third.challenge!.token,
      challengeAnswer: third.challenge!.a + third.challenge!.b,
      nowMs: t0 + 3600
    });
    expect(validCheck.allowed).toBe(true);

    // Tampered or expired challenge token rejected
    const freshChallenge = issueSignedHumanChallenge(t0);
    expect(
      verifySignedHumanChallenge(`${freshChallenge.token.slice(0, -4)}ffff`, freshChallenge.a + freshChallenge.b, t0 + 1000)
    ).toBe(false);
    expect(
      verifySignedHumanChallenge(freshChallenge.token, freshChallenge.a + freshChallenge.b, t0 + 10 * 60_000)
    ).toBe(false);

    // Failures 4 and 5 trigger 5-minute lockout
    recordFailedLoginAttempt({ clientIp: ip, identifier: email, method: 'employee_email', nowMs: t0 + 4000 });
    const fifth = recordFailedLoginAttempt({
      clientIp: ip,
      identifier: email,
      method: 'employee_email',
      nowMs: t0 + 5000
    });
    expect(fifth.locked).toBe(true);
    expect(fifth.retryAfterSeconds).toBeGreaterThanOrEqual(295);

    // Clear lockout on verified login
    clearLoginLockout({ clientIp: ip, identifier: email });
    expect(evaluateLoginPreCheck({ clientIp: ip, identifier: email, nowMs: t0 + 6000 }).allowed).toBe(true);
  });

  it('issues and verifies single-use scrypt step-up challenges bound to uid and tokenVersion', async () => {
    const t0 = 1_750_000_000_000;
    const ch = await issueStepUpChallenge({ uid: 'uid-admin-1', tokenVersion: 3, nowMs: t0 });
    expect(ch.verificationCode).toMatch(/^\d{6}$/);

    // Wrong UID or tokenVersion rejected
    const wrongUid = await verifyStepUpChallenge({
      challengeId: ch.challengeId,
      uid: 'uid-other',
      tokenVersion: 3,
      code: ch.verificationCode,
      nowMs: t0 + 1000
    });
    expect(wrongUid.verified).toBe(false);

    const wrongVersion = await verifyStepUpChallenge({
      challengeId: ch.challengeId,
      uid: 'uid-admin-1',
      tokenVersion: 2,
      code: ch.verificationCode,
      nowMs: t0 + 1000
    });
    expect(wrongVersion.verified).toBe(false);

    // Correct verification succeeds once and cannot be replayed
    const ok = await verifyStepUpChallenge({
      challengeId: ch.challengeId,
      uid: 'uid-admin-1',
      tokenVersion: 3,
      code: ch.verificationCode,
      nowMs: t0 + 2000
    });
    expect(ok.verified).toBe(true);

    const replay = await verifyStepUpChallenge({
      challengeId: ch.challengeId,
      uid: 'uid-admin-1',
      tokenVersion: 3,
      code: ch.verificationCode,
      nowMs: t0 + 3000
    });
    expect(replay.verified).toBe(false);
  });

  it('enforces pre-auth brute-force lockout over HTTP and clears it upon verified /api/v1/auth/verify-session', async () => {
    const srv = await startTestServer();
    try {
      const email = 'officer@lhse.la';

      // 5 failed attempts trigger HTTP 429 lockout with Cache-Control: no-store
      let lastRes = await reqJson(srv.baseUrl, 'POST', '/api/v1/auth/record-attempt', {
        body: { method: 'employee_email', identifier: email, errorCode: 'auth/invalid-credential' }
      });
      for (let i = 0; i < 4; i += 1) {
        lastRes = await reqJson(srv.baseUrl, 'POST', '/api/v1/auth/record-attempt', {
          body: { method: 'employee_email', identifier: email, errorCode: 'auth/invalid-credential' }
        });
      }
      expect(lastRes.status).toBe(429);
      expect(lastRes.headers.get('cache-control')).toContain('no-store');
      expect(lastRes.json.locked).toBe(true);

      const blockedPre = await reqJson(srv.baseUrl, 'POST', '/api/v1/auth/pre-check', {
        body: { identifier: email }
      });
      expect(blockedPre.status).toBe(429);
      expect(blockedPre.json.allowed).toBe(false);

      // Unauthenticated verify-session fails closed (401)
      const unauthVerify = await reqJson(srv.baseUrl, 'POST', '/api/v1/auth/verify-session', { body: {} });
      expect(unauthVerify.status).toBe(401);

      // Authenticated verify-session verifies identity, returns policy, and clears lockout
      setAuthTestHooks({
        verifyToken: async () =>
          ({
            uid: 'uid-officer-1',
            email,
            email_verified: true,
            exp: Math.floor(Date.now() / 1000) + 3600,
            firebase: { sign_in_provider: 'password' }
          }) as unknown as DecodedIdToken,
        resolveProfile: async () => ({
          uid: 'uid-officer-1',
          roleTemplate: 'HR_ADMIN',
          departmentId: 'ADM-FIN',
          departmentScopes: ['ADM-FIN'],
          canViewSensitive: true,
          status: 'ACTIVE',
          tokenVersion: 2
        })
      });

      const verified = await reqJson(srv.baseUrl, 'POST', '/api/v1/auth/verify-session', {
        headers: { Authorization: 'Bearer valid-test-token' },
        body: {}
      });
      expect(verified.status).toBe(200);
      expect(verified.json.verified).toBe(true);
      expect((verified.json.principal as { roleTemplate?: string })?.roleTemplate).toBe('HR_ADMIN');
      expect((verified.json.policy as { stepUpRecommended?: boolean })?.stepUpRecommended).toBe(true);

      // Lockout cleared for verified account
      const afterClear = await reqJson(srv.baseUrl, 'POST', '/api/v1/auth/pre-check', {
        body: { identifier: email }
      });
      expect(afterClear.status).toBe(200);
      expect(afterClear.json.allowed).toBe(true);

      // Step-up issue & verify round-trip over HTTP
      const issued = await reqJson(srv.baseUrl, 'POST', '/api/v1/auth/step-up/issue', {
        headers: { Authorization: 'Bearer valid-test-token' },
        body: {}
      });
      expect(issued.status).toBe(200);
      const challengeId = String(issued.json.challengeId || '');
      const code = String(issued.json.verificationCode || '');
      expect(code).toMatch(/^\d{6}$/);

      const verifiedStepUp = await reqJson(srv.baseUrl, 'POST', '/api/v1/auth/step-up/verify', {
        headers: { Authorization: 'Bearer valid-test-token' },
        body: { challengeId, code }
      });
      expect(verifiedStepUp.status).toBe(200);
      expect(verifiedStepUp.json.verified).toBe(true);
    } finally {
      await srv.close();
    }
  });
});
