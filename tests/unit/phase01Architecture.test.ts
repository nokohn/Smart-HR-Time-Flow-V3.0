import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { z } from 'zod';
import { describe, expect, it } from 'vitest';
import {
  APP_VERSION,
  APP_VERSION_LABEL,
  parseServerEnv,
  validateProductionEnvironment
} from '../../server/config/env.ts';
import {
  ApiError,
  createApiErrorMiddleware,
  createApiNotFoundMiddleware
} from '../../server/http/apiResponse.ts';
import {
  logError,
  redactSensitiveLogText,
  setLoggerWriterForTest
} from '../../server/logging/logger.ts';
import {
  APP_VERSION as CLIENT_APP_VERSION,
  APP_VERSION_LABEL as CLIENT_APP_VERSION_LABEL
} from '../../src/config/appVersion.ts';

async function runExpressTest(
  setup: (app: express.Express) => void,
  method: string,
  reqPath: string,
  body?: string
): Promise<{ status: number; body: Record<string, unknown>; headers: http.IncomingHttpHeaders }> {
  const app = express();
  app.use((req, res, next) => {
    (req as express.Request & { correlationId?: string }).correlationId = 'req-phase01-test-0001';
    res.setHeader('X-Correlation-Id', 'req-phase01-test-0001');
    next();
  });
  setup(app);

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as { port: number };
  try {
    const resp = await fetch(`http://127.0.0.1:${addr.port}${reqPath}`, {
      method,
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body
    });
    const parsed = (await resp.json()) as Record<string, unknown>;
    const headers: http.IncomingHttpHeaders = {};
    resp.headers.forEach((v, k) => {
      headers[k.toLowerCase()] = v;
    });
    return { status: resp.status, body: parsed, headers };
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

describe('Phase 01 — Centralized Env Validation, API Contracts, Logging & Version Standardization (V3.3.0)', () => {
  it('keeps package.json, server APP_VERSION, and frontend APP_VERSION synchronized at 3.3.0', () => {
    const pkg = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'package.json'), 'utf8')) as {
      version: string;
    };
    expect(pkg.version).toBe('3.3.0');
    expect(APP_VERSION).toBe('3.3.0');
    expect(APP_VERSION_LABEL).toBe('V3.3.0');
    expect(CLIENT_APP_VERSION).toBe('3.3.0');
    expect(CLIENT_APP_VERSION_LABEL).toBe('V3.3.0');
  });

  it('parses and clamps server environment variables safely with Zod', () => {
    const defaults = parseServerEnv({});
    expect(defaults.PORT).toBe(3000);
    expect(defaults.TRUST_PROXY_HOPS).toBe(0);
    expect(defaults.NODE_ENV).toBe('development');
    expect(defaults.ALLOWED_CORS_ORIGINS).toEqual([]);

    const clamped = parseServerEnv({
      NODE_ENV: 'production',
      PORT: '999999',
      TRUST_PROXY_HOPS: '99',
      APP_URL: 'https://hr.lhse.la/dashboard?x=1',
      ALLOWED_CORS_ORIGINS: 'https://a.lhse.la/app, invalid-url, http://b.local:3000'
    });
    expect(clamped.NODE_ENV).toBe('production');
    expect(clamped.PORT).toBe(3000); // Out-of-range port falls back safely
    expect(clamped.TRUST_PROXY_HOPS).toBe(5); // Bounded to 0..5
    expect(clamped.APP_URL).toBe('https://hr.lhse.la');
    expect(clamped.ALLOWED_CORS_ORIGINS).toEqual(['https://a.lhse.la', 'http://b.local:3000']);
  });

  it('enforces strict HTTPS APP_URL and flags weak QR_SESSION_SECRET in validateProductionEnvironment()', () => {
    const badProd = validateProductionEnvironment({
      NODE_ENV: 'production',
      APP_URL: 'http://insecure.example.com',
      QR_SESSION_SECRET: 'too-short'
    });
    expect(badProd.valid).toBe(false);
    expect(badProd.errors.length).toBeGreaterThan(0);
    expect(badProd.warnings.some((w) => w.includes('QR_SESSION_SECRET'))).toBe(true);

    const goodProd = validateProductionEnvironment({
      NODE_ENV: 'production',
      APP_URL: 'https://hr.lhse.la',
      QR_SESSION_SECRET: 'a'.repeat(40)
    });
    expect(goodProd.valid).toBe(true);
    expect(goodProd.errors).toEqual([]);
    expect(goodProd.warnings).toEqual([]);
  });

  it('redacts Bearer tokens, JWTs, secrets, and email addresses in structured operational logs', () => {
    const raw =
      'Failed auth for user@lhse.la with Bearer super_secret_token_12345 and password=MySecret123 jwt=eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiJ1MSJ9.c2lnbmF0dXJlMTIz';
    const redacted = redactSensitiveLogText(raw);
    expect(redacted).not.toContain('user@lhse.la');
    expect(redacted).not.toContain('super_secret_token_12345');
    expect(redacted).not.toContain('MySecret123');
    expect(redacted).not.toContain('eyJhbGciOiJSUzI1NiJ9');

    const emitted: string[] = [];
    setLoggerWriterForTest((line) => emitted.push(line));
    try {
      logError('TEST_REDACTION', raw, {
        correlationId: 'req-redact-1',
        meta: { apiKey: 'should-be-masked', count: 3 }
      });
    } finally {
      setLoggerWriterForTest(null);
    }

    expect(emitted.length).toBe(1);
    const parsed = JSON.parse(emitted[0]) as Record<string, unknown>;
    expect(parsed.version).toBe('3.3.0');
    expect(parsed.severity).toBe('ERROR');
    expect((parsed.meta as Record<string, unknown>).apiKey).toBe('[REDACTED]');
    expect((parsed.meta as Record<string, unknown>).count).toBe(3);
  });

  it('produces uniform stackless JSON envelopes via ApiError, ZodError, 404, and 500 error middleware', async () => {
    const apiErrRes = await runExpressTest(
      (app) => {
        app.get('/api/boom', () => {
          throw new ApiError({ statusCode: 409, code: 'CONFLICT_TEST', message: 'Duplicate record' });
        });
        app.use('/api', createApiNotFoundMiddleware());
        app.use('/api', createApiErrorMiddleware());
      },
      'GET',
      '/api/boom'
    );
    expect(apiErrRes.status).toBe(409);
    expect(apiErrRes.body).toEqual({
      error: 'Duplicate record',
      code: 'CONFLICT_TEST',
      correlationId: 'req-phase01-test-0001'
    });
    expect(apiErrRes.headers['cache-control']).toBe('no-store');

    const zodRes = await runExpressTest(
      (app) => {
        app.post('/api/validate', () => {
          z.object({ count: z.number().int().positive() }).parse({ count: -1 });
        });
        app.use('/api', createApiErrorMiddleware());
      },
      'POST',
      '/api/validate'
    );
    expect(zodRes.status).toBe(400);
    expect(zodRes.body.code).toBe('VALIDATION_ERROR');
    expect(Array.isArray(zodRes.body.issues)).toBe(true);

    const internalRes = await runExpressTest(
      (app) => {
        app.get('/api/crash', () => {
          throw new Error('Sensitive internal stack details');
        });
        app.use('/api', createApiErrorMiddleware());
      },
      'GET',
      '/api/crash'
    );
    expect(internalRes.status).toBe(500);
    expect(internalRes.body.code).toBe('INTERNAL_SERVER_ERROR');
    expect(internalRes.body.error).toBe('Internal API server error');
    expect(JSON.stringify(internalRes.body)).not.toContain('Sensitive internal stack details');

    const notFoundRes = await runExpressTest(
      (app) => {
        app.use('/api', createApiNotFoundMiddleware());
      },
      'GET',
      '/api/missing'
    );
    expect(notFoundRes.status).toBe(404);
    expect(notFoundRes.body).toEqual({
      error: 'API endpoint not found',
      code: 'NOT_FOUND',
      correlationId: 'req-phase01-test-0001'
    });
  });
});
