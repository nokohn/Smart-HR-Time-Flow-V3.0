/**
 * Zero-dependency Web Crypto Firebase ID Token (RS256) verifier.
 *
 * Works identically in Cloudflare Workers (V8 isolate) and Node.js 22+ without
 * bundling firebase-admin or gRPC native modules. Verifies RS256 JWT signatures
 * against Google's official Firebase Auth JWKS endpoint with Cache-Control aware
 * public key caching and strict RFC-7519 + Firebase claim checks.
 */

const GOOGLE_FIREBASE_JWKS_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const MIN_CACHE_TTL_MS = 60_000;
const DEFAULT_CACHE_TTL_MS = 3_600_000;
const MAX_CACHE_TTL_MS = 6 * 3_600_000;
const MIN_REFRESH_COOLDOWN_MS = 10_000;

export interface VerifiedFirebaseIdToken {
  uid: string;
  sub: string;
  aud: string;
  iss: string;
  iat: number;
  exp: number;
  auth_time: number;
  email?: string;
  email_verified?: boolean;
  phone_number?: string;
  firebase: {
    identities: { [key: string]: unknown };
    sign_in_provider: string;
    sign_in_second_factor?: string;
    second_factor_identifier?: string;
    tenant?: string;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

interface JwkKeyEntry extends JsonWebKey {
  kid?: string;
  alg?: string;
  use?: string;
}

interface JwksCacheState {
  keys: Map<string, CryptoKey>;
  expiresAtMs: number;
  lastFetchedMs: number;
}

const jwksCache: JwksCacheState = {
  keys: new Map(),
  expiresAtMs: 0,
  lastFetchedMs: 0
};

class FirebaseJwtVerificationError extends Error {
  public readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'FirebaseJwtVerificationError';
    this.code = code;
  }
}

function decodeBase64UrlToUint8Array(input: string): Uint8Array {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (normalized.length % 4)) % 4;
  const padded = normalized + '='.repeat(padLen);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function decodeBase64UrlJson<T>(segment: string): T {
  const bytes = decodeBase64UrlToUint8Array(segment);
  const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  return JSON.parse(text) as T;
}

function parseMaxAgeMs(cacheControlHeader: string | null): number {
  if (!cacheControlHeader) return DEFAULT_CACHE_TTL_MS;
  const match = /max-age=(\d+)/i.exec(cacheControlHeader);
  if (!match) return DEFAULT_CACHE_TTL_MS;
  const seconds = Number(match[1]);
  if (!Number.isFinite(seconds) || seconds <= 0) return DEFAULT_CACHE_TTL_MS;
  return Math.max(MIN_CACHE_TTL_MS, Math.min(MAX_CACHE_TTL_MS, seconds * 1000));
}

async function fetchAndCacheGoogleJwks(forceRefresh: boolean): Promise<Map<string, CryptoKey>> {
  const now = Date.now();
  if (!forceRefresh && jwksCache.keys.size > 0 && now < jwksCache.expiresAtMs) {
    return jwksCache.keys;
  }
  if (forceRefresh && now - jwksCache.lastFetchedMs < MIN_REFRESH_COOLDOWN_MS && jwksCache.keys.size > 0) {
    return jwksCache.keys;
  }

  const resp = await fetch(GOOGLE_FIREBASE_JWKS_URL, {
    method: 'GET',
    headers: { Accept: 'application/json' }
  });
  if (!resp.ok) {
    throw new FirebaseJwtVerificationError(
      'auth/jwks-fetch-failed',
      `Failed to fetch Firebase public JWKS (${resp.status})`
    );
  }
  const body = (await resp.json()) as { keys?: JwkKeyEntry[] };
  if (!Array.isArray(body?.keys) || body.keys.length === 0) {
    throw new FirebaseJwtVerificationError('auth/jwks-invalid', 'Firebase public JWKS response was empty');
  }

  const nextKeys = new Map<string, CryptoKey>();
  for (const jwk of body.keys) {
    if (!jwk || typeof jwk.kid !== 'string' || !jwk.kid.trim() || jwk.kty !== 'RSA') continue;
    try {
      const imported = await crypto.subtle.importKey(
        'jwk',
        jwk,
        { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
        false,
        ['verify']
      );
      nextKeys.set(jwk.kid, imported);
    } catch {
      // Skip malformed key entry and continue importing valid entries
    }
  }

  if (nextKeys.size === 0) {
    throw new FirebaseJwtVerificationError('auth/jwks-invalid', 'No usable RS256 public keys in Firebase JWKS');
  }

  jwksCache.keys = nextKeys;
  jwksCache.lastFetchedMs = now;
  jwksCache.expiresAtMs = now + parseMaxAgeMs(resp.headers.get('cache-control'));
  return nextKeys;
}

export async function verifySignedFirebaseJwtWithKey(
  idToken: string,
  projectId: string,
  resolvePublicKey: (kid: string) => Promise<CryptoKey | null>,
  nowEpochSeconds = Math.floor(Date.now() / 1000)
): Promise<VerifiedFirebaseIdToken> {
  if (!idToken || typeof idToken !== 'string') {
    throw new FirebaseJwtVerificationError('auth/argument-error', 'Missing Firebase ID token');
  }
  if (!projectId || typeof projectId !== 'string') {
    throw new FirebaseJwtVerificationError('auth/argument-error', 'Missing Firebase projectId');
  }

  const parts = idToken.split('.');
  if (parts.length !== 3 || parts.some((p) => !p)) {
    throw new FirebaseJwtVerificationError('auth/argument-error', 'Malformed JWT structure');
  }

  const [headerB64, payloadB64, sigB64] = parts;
  let header: { alg?: unknown; kid?: unknown; typ?: unknown };
  let payload: Record<string, unknown>;
  try {
    header = decodeBase64UrlJson(headerB64);
    payload = decodeBase64UrlJson(payloadB64);
  } catch {
    throw new FirebaseJwtVerificationError('auth/argument-error', 'Malformed JWT header or payload encoding');
  }

  if (header.alg !== 'RS256') {
    throw new FirebaseJwtVerificationError('auth/invalid-id-token', 'Unsupported JWT signature algorithm');
  }
  if (typeof header.kid !== 'string' || !header.kid.trim()) {
    throw new FirebaseJwtVerificationError('auth/invalid-id-token', 'JWT header missing key identifier (kid)');
  }

  const exp = payload.exp;
  const iat = payload.iat;
  const authTime = payload.auth_time;
  const aud = payload.aud;
  const iss = payload.iss;
  const sub = payload.sub;

  if (typeof exp !== 'number' || !Number.isFinite(exp) || exp <= nowEpochSeconds) {
    throw new FirebaseJwtVerificationError('auth/id-token-expired', 'Firebase ID token has expired');
  }
  if (typeof iat !== 'number' || !Number.isFinite(iat) || iat > nowEpochSeconds + 300) {
    throw new FirebaseJwtVerificationError('auth/invalid-id-token', 'Firebase ID token issued-at time is invalid');
  }
  if (authTime !== undefined && (typeof authTime !== 'number' || !Number.isFinite(authTime) || authTime > nowEpochSeconds + 300)) {
    throw new FirebaseJwtVerificationError('auth/invalid-id-token', 'Firebase ID token auth_time is invalid');
  }
  if (aud !== projectId) {
    throw new FirebaseJwtVerificationError('auth/invalid-id-token', 'Firebase ID token audience mismatch');
  }
  const expectedIss = `https://securetoken.google.com/${projectId}`;
  if (iss !== expectedIss) {
    throw new FirebaseJwtVerificationError('auth/invalid-id-token', 'Firebase ID token issuer mismatch');
  }
  if (typeof sub !== 'string' || !sub.trim() || sub.length > 128) {
    throw new FirebaseJwtVerificationError('auth/invalid-id-token', 'Firebase ID token subject (sub) is invalid');
  }

  const publicKey = await resolvePublicKey(header.kid);
  if (!publicKey) {
    throw new FirebaseJwtVerificationError('auth/invalid-id-token', 'No matching Firebase public signing key');
  }

  let signatureBytes: Uint8Array;
  try {
    signatureBytes = decodeBase64UrlToUint8Array(sigB64);
  } catch {
    throw new FirebaseJwtVerificationError('auth/invalid-id-token', 'Malformed JWT signature encoding');
  }

  const signingInput = new TextEncoder().encode(`${headerB64}.${payloadB64}`);
  const signatureBuffer = new Uint8Array(signatureBytes).buffer;
  const signingInputBuffer = new Uint8Array(signingInput).buffer;
  const valid = await crypto.subtle.verify(
    { name: 'RSASSA-PKCS1-v1_5' },
    publicKey,
    signatureBuffer,
    signingInputBuffer
  );
  if (!valid) {
    throw new FirebaseJwtVerificationError('auth/invalid-id-token', 'Firebase ID token cryptographic signature invalid');
  }

  const rawFirebase =
    payload.firebase && typeof payload.firebase === 'object'
      ? (payload.firebase as Record<string, unknown>)
      : {};
  const normalizedFirebase = {
    ...rawFirebase,
    identities:
      rawFirebase.identities && typeof rawFirebase.identities === 'object'
        ? (rawFirebase.identities as { [key: string]: unknown })
        : {},
    sign_in_provider:
      typeof rawFirebase.sign_in_provider === 'string' ? rawFirebase.sign_in_provider : 'custom'
  };

  return {
    ...payload,
    uid: sub,
    sub,
    aud,
    iss,
    iat,
    exp,
    auth_time: typeof authTime === 'number' ? authTime : iat,
    firebase: normalizedFirebase
  } as VerifiedFirebaseIdToken;
}

export async function verifyFirebaseIdTokenWithJwks(
  idToken: string,
  projectId: string
): Promise<VerifiedFirebaseIdToken> {
  return verifySignedFirebaseJwtWithKey(idToken, projectId, async (kid) => {
    const keys = await fetchAndCacheGoogleJwks(false);
    const cached = keys.get(kid);
    if (cached) return cached;
    const refreshed = await fetchAndCacheGoogleJwks(true);
    return refreshed.get(kid) ?? null;
  });
}
