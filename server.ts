import crypto from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import express from 'express';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { apiV1Router } from './server/api/v1/routes.ts';
import { createWorkerSafeRateLimitStore } from './server/security/lazyRateLimitStore.ts';
import { recordSecurityEvent } from './server/security/securityAuditTrail.ts';

const PORT = (() => {
  const parsed = Number(process.env.PORT);
  return Number.isInteger(parsed) && parsed > 0 && parsed <= 65535 ? parsed : 3000;
})();

function normalizeOrigin(raw: string | undefined): string | null {
  if (!raw) return null;
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    return u.origin;
  } catch {
    return null;
  }
}

export function resolveTrustProxyHops(): number {
  const raw = Number(process.env.TRUST_PROXY_HOPS ?? '0');
  if (!Number.isInteger(raw)) return 0;
  return Math.max(0, Math.min(5, raw));
}

function resolvePrimaryAppOrigin(): string | null {
  return normalizeOrigin(process.env.APP_URL) || normalizeOrigin(process.env.RENDER_EXTERNAL_URL);
}

export function buildAllowedCorsOrigins(isProduction: boolean): Set<string> {
  const allowed = new Set<string>();
  const appOrigin = resolvePrimaryAppOrigin();
  if (appOrigin && (!isProduction || appOrigin.startsWith('https://'))) {
    allowed.add(appOrigin);
  }

  const extra = (process.env.ALLOWED_CORS_ORIGINS || '')
    .split(',')
    .map((s) => normalizeOrigin(s))
    .filter((s): s is string => typeof s === 'string' && (!isProduction || s.startsWith('https://')));
  for (const origin of extra) allowed.add(origin);

  if (!isProduction) {
    allowed.add('http://localhost:3000');
    allowed.add('http://127.0.0.1:3000');
  }
  return allowed;
}

export function isCorsOriginAllowed(
  origin: string | undefined,
  reqHost: string | undefined,
  reqProto: string | undefined,
  isProduction: boolean
): boolean {
  if (!origin) return true; // Non-CORS / same-origin requests without Origin header
  const normalized = normalizeOrigin(origin);
  if (!normalized) return false;

  const allowedSet = buildAllowedCorsOrigins(isProduction);
  if (allowedSet.has(normalized)) return true;

  // In production, enforce exact configured HTTPS origin allowlist only — never trust arbitrary Host / X-Forwarded-Host headers
  if (isProduction) {
    return false;
  }

  // In non-production dev/preview environments, allow exact same-origin requests matching the active host header
  if (reqHost) {
    const cleanHost = reqHost.split(',')[0].trim();
    const proto = (reqProto || 'http').split(',')[0].trim();
    const sameOriginHttps = normalizeOrigin(`https://${cleanHost}`);
    const sameOriginProto = normalizeOrigin(`${proto}://${cleanHost}`);
    if (normalized === sameOriginHttps || normalized === sameOriginProto) {
      return true;
    }
  }
  return false;
}

export function buildCspDirectives(isProduction: boolean): Record<string, string[]> {
  const appOrigin = resolvePrimaryAppOrigin();
  const extraOrigins = (process.env.ALLOWED_CORS_ORIGINS || '')
    .split(',')
    .map((s) => normalizeOrigin(s))
    .filter((s): s is string => Boolean(s));

  const explicitOrigins = Array.from(new Set([appOrigin, ...extraOrigins].filter(Boolean) as string[]));

  return {
    defaultSrc: ["'self'"],
    baseUri: ["'self'"],
    objectSrc: ["'none'"],
    formAction: ["'self'"],
    scriptSrc: [
      "'self'",
      ...(isProduction ? [] : ["'unsafe-inline'", "'unsafe-eval'"]),
      'https://apis.google.com',
      'https://maps.googleapis.com',
      'https://www.google.com',
      'https://www.gstatic.com'
    ],
    styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
    fontSrc: ["'self'", 'data:', 'https://fonts.gstatic.com'],
    imgSrc: [
      "'self'",
      'data:',
      'blob:',
      'https://*.googleusercontent.com',
      'https://maps.gstatic.com',
      'https://maps.googleapis.com',
      'https://*.gstatic.com'
    ],
    connectSrc: [
      "'self'",
      ...explicitOrigins,
      'https://*.googleapis.com',
      'https://firestore.googleapis.com',
      'https://identitytoolkit.googleapis.com',
      'https://securetoken.googleapis.com',
      'https://*.firebaseio.com',
      'wss://*.firebaseio.com',
      ...(isProduction ? [] : ['ws:', 'wss:'])
    ],
    frameSrc: [
      "'self'",
      'https://*.firebaseapp.com',
      'https://accounts.google.com',
      'https://www.google.com',
      'https://recaptcha.google.com'
    ],
    frameAncestors: [
      "'self'",
      'https://aistudio.google.com',
      'https://*.googleusercontent.com',
      ...explicitOrigins
    ]
  };
}

export function createEnterpriseApp(options?: { isProduction?: boolean; disableRateLimit?: boolean }) {
  const isProduction = options?.isProduction ?? process.env.NODE_ENV === 'production';
  const trustProxyHops = resolveTrustProxyHops();
  const app = express();
  app.set('trust proxy', trustProxyHops);
  app.disable('x-powered-by');

  // Correlation ID middleware for traceability across API responses and security logs
  app.use((req, res, next) => {
    const incoming = req.headers['x-correlation-id'];
    const safeId =
      typeof incoming === 'string' && /^[a-zA-Z0-9_\-]{8,64}$/.test(incoming.trim())
        ? incoming.trim()
        : `req-${crypto.randomUUID()}`;
    (req as express.Request & { correlationId?: string }).correlationId = safeId;
    res.setHeader('X-Correlation-Id', safeId);
    next();
  });

  // Strict security headers & CSP (no wildcard *.run.app)
  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: buildCspDirectives(isProduction)
      },
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
      xFrameOptions: false,
      crossOriginEmbedderPolicy: false,
      crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' }
    })
  );

  // V3.2.2 (322-05): Exact CORS allowlist, no-store API caching, and 403 rejection on ALL disallowed API requests
  app.use('/api', (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');

    const origin = req.headers.origin;
    const reqHost =
      trustProxyHops > 0
        ? (req.headers['x-forwarded-host'] as string | undefined) || req.headers.host
        : req.headers.host;
    const reqProto =
      trustProxyHops > 0
        ? (req.headers['x-forwarded-proto'] as string | undefined) || req.protocol
        : req.protocol;
    const allowed = isCorsOriginAllowed(origin, reqHost, reqProto, isProduction);

    if (origin && allowed) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, Idempotency-Key, X-Correlation-Id');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    } else if (origin && !allowed) {
      res.setHeader('Vary', 'Origin');
      recordSecurityEvent({
        category: 'POLICY',
        action: 'CORS_ORIGIN_DENIED',
        outcome: 'BLOCKED',
        reasonCode: 'CORS_ORIGIN_DENIED',
        correlationId: (req as express.Request & { correlationId?: string }).correlationId,
        detail: `Rejected disallowed CORS origin on ${req.method} ${req.path}`
      });
      res.status(403).json({ error: 'CORS origin not allowed', code: 'CORS_ORIGIN_DENIED' });
      return;
    }

    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  // Rate limiting on /api endpoints
  if (!options?.disableRateLimit) {
    const apiLimiter = rateLimit({
      windowMs: 60 * 1000,
      max: 120,
      store: createWorkerSafeRateLimitStore(),
      standardHeaders: true,
      legacyHeaders: false,
      validate: {
        forwardedHeader: false,
        xForwardedForHeader: false
      }
    });
    app.use('/api', apiLimiter);
  }

  // Scoped JSON payload limits: 16MB only for Excel imports, 2MB default for all other routes
  // Note: Cloudflare Worker builds map body-parser to server/security/workerBodyParserStub.ts (zero raw-body / iconv-lite)
  app.use('/api/v1/imports/parse', express.json({ limit: '16mb' }));
  app.use(express.json({ limit: '2mb' }));
  app.use('/api/v1', apiV1Router);

  // Explicit JSON 404 for unknown /api/* paths (never fall through to SPA index.html)
  app.use('/api', (req, res) => {
    const correlationId = (req as express.Request & { correlationId?: string }).correlationId;
    res.status(404).json({
      error: 'API endpoint not found',
      code: 'NOT_FOUND',
      correlationId
    });
  });

  app.use('/api', (err: unknown, req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const errObj = err as { status?: number; statusCode?: number; type?: string };
    const rawStatus = typeof errObj?.status === 'number' ? errObj.status : errObj?.statusCode;
    const status = typeof rawStatus === 'number' && rawStatus >= 400 && rawStatus < 600 ? rawStatus : 500;
    const message =
      errObj?.type === 'entity.too.large'
        ? 'Request payload exceeds allowed size limit'
        : errObj?.type === 'entity.parse.failed'
        ? 'Malformed JSON payload'
        : status >= 500
        ? 'Internal API server error'
        : 'API request error';
    res.status(status).json({
      error: message,
      code: status >= 500 ? 'INTERNAL_SERVER_ERROR' : 'API_REQUEST_ERROR',
      correlationId: (req as express.Request & { correlationId?: string }).correlationId
    });
  });

  return app;
}

async function startServer() {
  const dotenvSpecifier = 'dotenv/config';
  await import(dotenvSpecifier);
  const isProduction = process.env.NODE_ENV === 'production';
  if (isProduction) {
    const appOrigin = resolvePrimaryAppOrigin();
    if (!appOrigin || !appOrigin.startsWith('https://')) {
      throw new Error('PRODUCTION_CONFIG_ERROR: APP_URL must be configured as an exact HTTPS origin in production');
    }
  }
  const app = createEnterpriseApp({ isProduction });
  const httpServer = http.createServer(app);

  if (!isProduction) {
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const viteSpecifier = 'vite';
    const { createServer: createViteServer } = (await import(viteSpecifier)) as typeof import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        ws: { server: httpServer },
        hmr: hmrDisabled ? false : true,
        watch: hmrDisabled ? null : undefined
      },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Smart-HR-Time Flow V3.2.2 listening on http://0.0.0.0:${PORT} (env=${isProduction ? 'production' : 'development'})`);
  });

  const shutdown = (signal: string) => {
    console.log(`Received ${signal}; shutting down Smart-HR-Time Flow V3.2.2 gracefully...`);
    httpServer.close(() => process.exit(0));
    setTimeout(() => process.exit(1), 5000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

const isMainEntry =
  !process.env.VITEST &&
  Array.isArray(process.argv) &&
  Boolean(process.argv[1]) &&
  typeof import.meta.url === 'string' &&
  pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isMainEntry) {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}
