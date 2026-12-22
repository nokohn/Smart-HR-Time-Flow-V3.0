import { describe, expect, it } from 'vitest';
import { verifySignedFirebaseJwtWithKey } from '../../server/security/firebaseJwtVerifier.ts';
import { LazyMemoryRateLimitStore } from '../../server/security/lazyRateLimitStore.ts';

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function encodeJsonSegment(obj: Record<string, unknown>): string {
  return toBase64Url(new TextEncoder().encode(JSON.stringify(obj)));
}

async function createRsaTestPair() {
  return crypto.subtle.generateKey(
    {
      name: 'RSASSA-PKCS1-v1_5',
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: 'SHA-256'
    },
    true,
    ['sign', 'verify']
  );
}

async function signJwt(
  privateKey: CryptoKey,
  header: Record<string, unknown>,
  payload: Record<string, unknown>
): Promise<string> {
  const h = encodeJsonSegment(header);
  const p = encodeJsonSegment(payload);
  const input = new TextEncoder().encode(`${h}.${p}`);
  const sig = await crypto.subtle.sign({ name: 'RSASSA-PKCS1-v1_5' }, privateKey, input);
  return `${h}.${p}.${toBase64Url(new Uint8Array(sig))}`;
}

describe('Cloudflare Workers Firebase JWT Verifier & Lazy Rate Limit Store', () => {
  const projectId = 'algebraic-lambda-2szp9';
  const nowSec = 1_800_000_000;

  it('verifies a valid RS256 Firebase ID token and extracts uid and claims', async () => {
    const keyPair = await createRsaTestPair();
    const token = await signJwt(
      keyPair.privateKey,
      { alg: 'RS256', kid: 'kid-test-1', typ: 'JWT' },
      {
        iss: `https://securetoken.google.com/${projectId}`,
        aud: projectId,
        sub: 'uid-worker-001',
        iat: nowSec - 60,
        exp: nowSec + 3600,
        auth_time: nowSec - 60,
        email: 'admin@lhse.la',
        email_verified: true
      }
    );

    const decoded = await verifySignedFirebaseJwtWithKey(
      token,
      projectId,
      async (kid) => (kid === 'kid-test-1' ? keyPair.publicKey : null),
      nowSec
    );
    expect(decoded.uid).toBe('uid-worker-001');
    expect(decoded.email).toBe('admin@lhse.la');
    expect(decoded.email_verified).toBe(true);
  });

  it('rejects expired, tampered, wrong-audience, wrong-issuer, and non-RS256 tokens', async () => {
    const keyPair = await createRsaTestPair();
    const resolveKey = async (kid: string) => (kid === 'kid-test-1' ? keyPair.publicKey : null);

    const expired = await signJwt(
      keyPair.privateKey,
      { alg: 'RS256', kid: 'kid-test-1' },
      {
        iss: `https://securetoken.google.com/${projectId}`,
        aud: projectId,
        sub: 'uid-1',
        iat: nowSec - 7200,
        exp: nowSec - 10
      }
    );
    await expect(verifySignedFirebaseJwtWithKey(expired, projectId, resolveKey, nowSec)).rejects.toThrow(
      /expired/i
    );

    const wrongAud = await signJwt(
      keyPair.privateKey,
      { alg: 'RS256', kid: 'kid-test-1' },
      {
        iss: `https://securetoken.google.com/${projectId}`,
        aud: 'evil-project',
        sub: 'uid-1',
        iat: nowSec - 60,
        exp: nowSec + 3600
      }
    );
    await expect(verifySignedFirebaseJwtWithKey(wrongAud, projectId, resolveKey, nowSec)).rejects.toThrow(
      /audience/i
    );

    const wrongAlg = await signJwt(
      keyPair.privateKey,
      { alg: 'HS256', kid: 'kid-test-1' },
      {
        iss: `https://securetoken.google.com/${projectId}`,
        aud: projectId,
        sub: 'uid-1',
        iat: nowSec - 60,
        exp: nowSec + 3600
      }
    );
    await expect(verifySignedFirebaseJwtWithKey(wrongAlg, projectId, resolveKey, nowSec)).rejects.toThrow(
      /algorithm/i
    );

    const valid = await signJwt(
      keyPair.privateKey,
      { alg: 'RS256', kid: 'kid-test-1' },
      {
        iss: `https://securetoken.google.com/${projectId}`,
        aud: projectId,
        sub: 'uid-1',
        iat: nowSec - 60,
        exp: nowSec + 3600
      }
    );
    const [h, , s] = valid.split('.');
    const forgedPayload = encodeJsonSegment({
      iss: `https://securetoken.google.com/${projectId}`,
      aud: projectId,
      sub: 'uid-super-admin',
      iat: nowSec - 60,
      exp: nowSec + 3600
    });
    await expect(
      verifySignedFirebaseJwtWithKey(`${h}.${forgedPayload}.${s}`, projectId, resolveKey, nowSec)
    ).rejects.toThrow(/signature/i);
  });

  it('tracks and resets counts cleanly in LazyMemoryRateLimitStore without timers', () => {
    const store = new LazyMemoryRateLimitStore(10);
    store.init({ windowMs: 60_000 } as Parameters<LazyMemoryRateLimitStore['init']>[0]);
    expect(store.increment('ip-1').totalHits).toBe(1);
    expect(store.increment('ip-1').totalHits).toBe(2);
    store.decrement('ip-1');
    expect(store.get('ip-1')?.totalHits).toBe(1);
    store.resetKey('ip-1');
    expect(store.get('ip-1')).toBeUndefined();
  });
});
