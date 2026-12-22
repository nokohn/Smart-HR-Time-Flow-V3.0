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
  'NODE_ENV',
  'APP_URL',
  'ALLOWED_CORS_ORIGINS',
  'TRUST_PROXY_HOPS',
  'LHSE_ENABLE_ADMIN_REVOCATION_CHECK',
  'LHSE_STRUCTURED_SECURITY_LOGS',
  'QR_SESSION_SECRET',
  'LHSE_AUTH_GUARD_SECRET',
  'LHSE_GATEWAY_ALLOWLIST'
] as const;

configureServerFirebaseConfig(
  firebaseAppletConfig.projectId,
  firebaseAppletConfig.firestoreDatabaseId
);

let initialized = false;
let apiHandler: ReturnType<typeof httpServerHandler<WorkerEnv>> | null = null;

function syncWorkerEnv(env: WorkerEnv, authoritativeOrigin: string): void {
  for (const key of WORKER_ENV_KEYS) {
    const val = env[key];
    if (typeof val === 'string' && val.length > 0) {
      process.env[key] = val;
    }
  }
  if (!process.env.NODE_ENV) {
    process.env.NODE_ENV = 'production';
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
  if (!initialized || !apiHandler) {
    const app = createEnterpriseApp({ isProduction: true });
    const server = http.createServer(app);
    server.listen(8080);
    apiHandler = httpServerHandler<WorkerEnv>({ port: 8080 });
    initialized = true;
  }
  return apiHandler;
}

export default {
  async fetch(request: Request, env: WorkerEnv, ctx: unknown): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
      syncWorkerEnv(env, url.origin);
      return getApiHandler().fetch(request, env, ctx);
    }
    return env.ASSETS.fetch(request);
  }
};
