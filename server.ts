import crypto from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import express from 'express';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { apiV1Router } from './server/api/v1/routes.ts';
import {
  APP_VERSION_LABEL,
  normalizeOrigin,
  parseServerEnv,
  resolvePrimaryAppOrigin,
  resolveTrustProxyHops,
  validateProductionEnvironment
} from './server/config/env.ts';
import { createApiErrorMiddleware, createApiNotFoundMiddleware, sendApiError } from './server/http/apiResponse.ts';
import { createApiRequestLoggerMiddleware, logError, logInfo, logWarn } from './server/logging/logger.ts';
import { createWorkerSafeRateLimitStore } from './server/security/lazyRateLimitStore.ts';
import { recordSecurityEvent } from './server/security/securityAuditTrail.ts';

export { resolveTrustProxyHops };

export function buildAllowedCorsOrigins(isProduction: boolean): Set<string> {
  const allowed = new Set<string>();
  const env = parseServerEnv();
  const appOrigin = resolvePrimaryAppOrigin();
  if (appOrigin && (!isProduction || appOrigin.startsWith('https://'))) {
    allowed.add(appOrigin);
  }

  for (const origin of env.ALLOWED_CORS_ORIGINS) {
    if (!isProduction || origin.startsWith('https://')) {
      allowed.add(origin);
    }
  }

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
      sendApiError(req, res, {
        status: 403,
        code: 'CORS_ORIGIN_DENIED',
        error: 'CORS origin not allowed'
      });
      return;
    }

    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  // Structured operational HTTP telemetry for /api/* requests (zero PII/tokens logged)
  app.use('/api', createApiRequestLoggerMiddleware());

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
  app.use('/api', createApiNotFoundMiddleware());

  // Centralized stackless JSON error contract for /api/*
  app.use('/api', createApiErrorMiddleware());

  return app;
}

async function startServer() {
  const dotenvSpecifier = 'dotenv/config';
  await import(dotenvSpecifier);
  const validatedEnv = parseServerEnv();
  const isProduction = validatedEnv.NODE_ENV === 'production';
  if (isProduction) {
    const prodCheck = validateProductionEnvironment();
    for (const warning of prodCheck.warnings) {
      logWarn('SERVER_ENV_WARNING', warning);
    }
    if (!prodCheck.valid) {
      throw new Error(`PRODUCTION_CONFIG_ERROR: ${prodCheck.errors.join('; ')}`);
    }
  }
  const app = createEnterpriseApp({ isProduction });
  const httpServer = http.createServer(app);

  if (!isProduction) {
    const hmrDisabled = validatedEnv.DISABLE_HMR === true;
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

  httpServer.listen(validatedEnv.PORT, '0.0.0.0', () => {
    logInfo(
      'SERVER_STARTED',
      `Smart-HR-Time Flow ${APP_VERSION_LABEL} listening on http://0.0.0.0:${validatedEnv.PORT} (env=${isProduction ? 'production' : 'development'})`
    );
  });

  const shutdown = (signal: string) => {
    logInfo('SERVER_SHUTDOWN', `Received ${signal}; shutting down Smart-HR-Time Flow ${APP_VERSION_LABEL} gracefully...`);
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
    logError('SERVER_START_FAILED', err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
