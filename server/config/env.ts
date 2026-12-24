import { z } from 'zod';

export const APP_VERSION = '3.3.0' as const;
export const APP_VERSION_LABEL = `V${APP_VERSION}` as const;

export function normalizeOrigin(raw: string | undefined): string | null {
  if (!raw) return null;
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    return u.origin;
  } catch {
    return null;
  }
}

const optionalOriginSchema = z
  .string()
  .optional()
  .transform((val) => {
    const trimmed = (val || '').trim();
    if (!trimmed) return undefined;
    return normalizeOrigin(trimmed) ?? undefined;
  });

const optionalBoolFlagSchema = z
  .string()
  .optional()
  .transform((val) => {
    const normalized = (val || '').trim().toLowerCase();
    if (normalized === 'true') return true;
    if (normalized === 'false') return false;
    return undefined;
  });

export const serverEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).catch('development'),
  PORT: z
    .string()
    .optional()
    .transform((raw) => {
      const parsed = Number(raw);
      return Number.isInteger(parsed) && parsed > 0 && parsed <= 65535 ? parsed : 3000;
    }),
  APP_URL: optionalOriginSchema,
  RENDER_EXTERNAL_URL: optionalOriginSchema,
  ALLOWED_CORS_ORIGINS: z
    .string()
    .optional()
    .transform((raw) =>
      (raw || '')
        .split(',')
        .map((s) => normalizeOrigin(s))
        .filter((s): s is string => typeof s === 'string')
    ),
  TRUST_PROXY_HOPS: z
    .string()
    .optional()
    .transform((raw) => {
      const parsed = Number(raw ?? '0');
      if (!Number.isInteger(parsed)) return 0;
      return Math.max(0, Math.min(5, parsed));
    }),
  QR_SESSION_SECRET: z
    .string()
    .optional()
    .transform((v) => (v || '').trim()),
  LHSE_QR_SIGNING_SECRET: z
    .string()
    .optional()
    .transform((v) => (v || '').trim()),
  LHSE_AUTH_GUARD_SECRET: z
    .string()
    .optional()
    .transform((v) => (v || '').trim()),
  LHSE_GATEWAY_ALLOWLIST: z
    .string()
    .optional()
    .transform((raw) =>
      (raw || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    ),
  LHSE_ENABLE_ADMIN_REVOCATION_CHECK: optionalBoolFlagSchema,
  LHSE_STRUCTURED_SECURITY_LOGS: optionalBoolFlagSchema,
  DISABLE_HMR: optionalBoolFlagSchema
});

export type ValidatedServerEnv = z.infer<typeof serverEnvSchema>;

export function parseServerEnv(
  rawEnv: Record<string, string | undefined> = process.env
): ValidatedServerEnv {
  return serverEnvSchema.parse(rawEnv);
}

export function resolveTrustProxyHops(
  rawEnv: Record<string, string | undefined> = process.env
): number {
  return parseServerEnv(rawEnv).TRUST_PROXY_HOPS;
}

export function resolvePrimaryAppOrigin(
  rawEnv: Record<string, string | undefined> = process.env
): string | null {
  const parsed = parseServerEnv(rawEnv);
  return parsed.APP_URL || parsed.RENDER_EXTERNAL_URL || null;
}

export interface ProductionEnvValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  env: ValidatedServerEnv;
}

/**
 * Strict production configuration validator powered by Zod.
 * Checks required HTTPS APP_URL and cryptographic QR signing secret length
 * without mutating environment state or exposing secret values in error messages.
 */
export function validateProductionEnvironment(
  rawEnv: Record<string, string | undefined> = process.env
): ProductionEnvValidationResult {
  const env = parseServerEnv(rawEnv);
  const errors: string[] = [];
  const warnings: string[] = [];

  const primaryOrigin = env.APP_URL || env.RENDER_EXTERNAL_URL || null;
  if (!primaryOrigin || !primaryOrigin.startsWith('https://')) {
    errors.push('APP_URL (or RENDER_EXTERNAL_URL) must be configured as an exact HTTPS origin in production');
  }

  const effectiveQrSecret = env.QR_SESSION_SECRET || env.LHSE_QR_SIGNING_SECRET;
  if (effectiveQrSecret.length < 32) {
    warnings.push('QR_SESSION_SECRET should be at least 32 random characters for production QR attendance endpoints');
  }

  if (rawEnv.ALLOWED_CORS_ORIGINS) {
    const rawList = rawEnv.ALLOWED_CORS_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean);
    for (const candidate of rawList) {
      const normalized = normalizeOrigin(candidate);
      if (!normalized || !normalized.startsWith('https://')) {
        warnings.push(`Ignored non-HTTPS or malformed ALLOWED_CORS_ORIGINS entry: "${candidate.slice(0, 64)}"`);
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    env
  };
}
