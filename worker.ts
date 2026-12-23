import { Buffer } from 'node:buffer';
import http from 'node:http';
import { httpServerHandler } from 'cloudflare:node';
import firebaseAppletConfig from './firebase-applet-config.json';
import { configureServerFirebaseConfig } from './server/middleware/auth.ts';
import { createEnterpriseApp } from './server.ts';

interface CloudflareAssetsBinding {
  fetch(request: Request): Promise<Response>;
}

interface WorkerEnv {
  ASSETS: CloudflareAssetsBinding;
  NODE_ENV?: string;
  APP_URL?: string;
  ALLOWED_CORS_ORIGINS?: string;
  TRUST_PROXY_HOPS?: string;
  LHSE_ENABLE_ADMIN_REVOCATION_CHECK?: string;
  LHSE_STRUCTURED_SECURITY_LOGS?: string;
  QR_SESSION_SECRET?: string;
  LHSE_AUTH_GUARD_SECRET?: string;
  LHSE_GATEWAY_ALLOWLIST?: string;
  [key: string]: unknown;
}

const WORKER_ENV_KEYS = [
  'APP_URL',
  'ALLOWED_CORS_ORIGINS',
  'TRUST_PROXY_HOPS',
  'LHSE_ENABLE_ADMIN_REVOCATION_CHECK',
  'LHSE_STRUCTURED_SECURITY_LOGS',
  'QR_SESSION_SECRET',
  'LHSE_AUTH_GUARD_SECRET',
  'LHSE_GATEWAY_ALLOWLIST'
] as const;

const DEFAULT_API_BODY_LIMIT_BYTES = 2 * 1024 * 1024;
const EXCEL_IMPORT_BODY_LIMIT_BYTES = 16 * 1024 * 1024;

configureServerFirebaseConfig(
  firebaseAppletConfig.projectId,
  firebaseAppletConfig.firestoreDatabaseId
);

let initialized = false;
let apiHandler: ReturnType<typeof httpServerHandler<WorkerEnv>> | null = null;

function ensureWorkerNodeGlobals(): void {
  const g = globalThis as typeof globalThis & { Buffer?: typeof Buffer };
  if (typeof g.Buffer === 'undefined') {
    g.Buffer = Buffer;
  }
}

function syncWorkerEnv(env: WorkerEnv, authoritativeOrigin: string): void {
  ensureWorkerNodeGlobals();
  for (const key of WORKER_ENV_KEYS) {
    const val = env[key];
    if (typeof val === 'string' && val.length > 0) {
      process.env[key] = val;
    }
  }
  if (!process.env.TRUST_PROXY_HOPS) {
    process.env.TRUST_PROXY_HOPS = '1';
  }
  if (!process.env.LHSE_ENABLE_ADMIN_REVOCATION_CHECK) {
    process.env.LHSE_ENABLE_ADMIN_REVOCATION_CHECK = 'false';
  }
  // Cloudflare edge TLS router authoritatively sets request.url to the Worker's bound origin
  if (!process.env.APP_URL && authoritativeOrigin.startsWith('https://')) {
    process.env.APP_URL = authoritativeOrigin;
  }
}

function getApiHandler(): ReturnType<typeof httpServerHandler<WorkerEnv>> {
  ensureWorkerNodeGlobals();
  if (!initialized || !apiHandler) {
    const app = createEnterpriseApp({ isProduction: true });
    const server = http.createServer(app);
    server.listen(8080);
    apiHandler = httpServerHandler<WorkerEnv>({ port: 8080 });
    initialized = true;
  }
  return apiHandler;
}

/**
 * Edge-level Web Streams body guard for Cloudflare Workers.
 * Enforces strict byte budgets using standard Fetch Web APIs before bridging
 * to Express (which uses our zero-dependency safeJsonBodyParser without
 * iconv-lite / raw-body / body-parser Node stream chains).
 */
async function prepareWorkerApiRequest(
  request: Request,
  pathname: string
): Promise<{ request: Request } | { errorResponse: Response }> {
  const method = request.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return { request };
  }

  const maxBytes =
    pathname === '/api/v1/imports/parse'
      ? EXCEL_IMPORT_BODY_LIMIT_BYTES
      : DEFAULT_API_BODY_LIMIT_BYTES;

  const declaredRaw = request.headers.get('content-length');
  if (declaredRaw !== null && declaredRaw.trim() !== '') {
    const declared = Number(declaredRaw);
    if (Number.isFinite(declared) && declared > maxBytes) {
      return {
        errorResponse: new Response(
          JSON.stringify({
            error: 'Request payload exceeds allowed size limit',
            code: 'API_REQUEST_ERROR'
          }),
          {
            status: 413,
            headers: {
              'Content-Type': 'application/json; charset=utf-8',
              'Cache-Control': 'no-store'
            }
          }
        )
      };
    }
  }

  if (!request.body) {
    return { request };
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => {});
        return {
          errorResponse: new Response(
            JSON.stringify({
              error: 'Request payload exceeds allowed size limit',
              code: 'API_REQUEST_ERROR'
            }),
            {
              status: 413,
              headers: {
                'Content-Type': 'application/json; charset=utf-8',
                'Cache-Control': 'no-store'
              }
            }
          )
        };
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const merged = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }

  const headers = new Headers(request.headers);
  headers.set('content-length', String(totalBytes));

  return {
    request: new Request(request.url, {
      method,
      headers,
      body: totalBytes > 0 ? merged : undefined
    })
  };
}

export default {
  async fetch(request: Request, env: WorkerEnv, ctx: unknown): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
      syncWorkerEnv(env, url.origin);
      const prepared = await prepareWorkerApiRequest(request, url.pathname);
      if ('errorResponse' in prepared) {
        return prepared.errorResponse;
      }
      return getApiHandler().fetch(prepared.request, env, ctx);
    }
    return env.ASSETS.fetch(request);
  }
};
