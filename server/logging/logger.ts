import type { NextFunction, Request, Response } from 'express';
import { APP_VERSION } from '../config/env.ts';

export type LogSeverity = 'INFO' | 'WARNING' | 'ERROR';

export interface StructuredLogEntry {
  severity: LogSeverity;
  timestampUtc: string;
  service: string;
  version: string;
  event: string;
  message: string;
  correlationId?: string;
  actorUid?: string;
  method?: string;
  path?: string;
  statusCode?: number;
  durationMs?: number;
  code?: string;
  meta?: Record<string, string | number | boolean | null>;
}

const LOG_REDACT_PATTERNS: ReadonlyArray<RegExp> = [
  /Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi,
  /eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
  /(password|secret|token|authorization|apikey|api_key|private_key)\s*[:=]\s*\S+/gi,
  /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi
];

export function redactSensitiveLogText(raw: string): string {
  let clean = raw || '';
  for (const pattern of LOG_REDACT_PATTERNS) {
    clean = clean.replace(pattern, '[REDACTED]');
  }
  return clean.slice(0, 400);
}

type LogWriter = (line: string) => void;
let customLogWriter: LogWriter | null = null;

export function setLoggerWriterForTest(writer: LogWriter | null): void {
  if (process.env.NODE_ENV !== 'test' && !process.env.VITEST) {
    throw new Error('SECURITY_VIOLATION: setLoggerWriterForTest is prohibited outside test runtimes');
  }
  customLogWriter = writer;
}

export function isOperationalLoggingEnabled(): boolean {
  if (customLogWriter) return true;
  if (process.env.LHSE_STRUCTURED_SECURITY_LOGS === 'false') return false;
  if (process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST)) return false;
  return true;
}

function sanitizeMeta(
  meta?: Record<string, unknown>
): Record<string, string | number | boolean | null> | undefined {
  if (!meta) return undefined;
  const out: Record<string, string | number | boolean | null> = {};
  for (const [k, v] of Object.entries(meta)) {
    if (/(password|secret|token|authorization|apikey|privatekey)/i.test(k)) {
      out[k] = '[REDACTED]';
    } else if (typeof v === 'string') {
      out[k] = redactSensitiveLogText(v);
    } else if (typeof v === 'number' && Number.isFinite(v)) {
      out[k] = v;
    } else if (typeof v === 'boolean' || v === null) {
      out[k] = v;
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

export function writeStructuredLog(
  severity: LogSeverity,
  event: string,
  message: string,
  fields?: {
    correlationId?: string;
    actorUid?: string;
    method?: string;
    path?: string;
    statusCode?: number;
    durationMs?: number;
    code?: string;
    meta?: Record<string, unknown>;
  }
): StructuredLogEntry {
  const entry: StructuredLogEntry = {
    severity,
    timestampUtc: new Date().toISOString(),
    service: 'smart-hr-time-flow-api',
    version: APP_VERSION,
    event,
    message: redactSensitiveLogText(message),
    ...(fields?.correlationId ? { correlationId: fields.correlationId } : {}),
    ...(fields?.actorUid ? { actorUid: fields.actorUid } : {}),
    ...(fields?.method ? { method: fields.method } : {}),
    ...(fields?.path ? { path: redactSensitiveLogText(fields.path) } : {}),
    ...(typeof fields?.statusCode === 'number' ? { statusCode: fields.statusCode } : {}),
    ...(typeof fields?.durationMs === 'number' ? { durationMs: fields.durationMs } : {}),
    ...(fields?.code ? { code: fields.code } : {}),
    ...(fields?.meta ? { meta: sanitizeMeta(fields.meta) } : {})
  };

  if (isOperationalLoggingEnabled()) {
    const serialized = `${JSON.stringify(entry)}\n`;
    if (customLogWriter) {
      customLogWriter(serialized);
    } else {
      try {
        process.stdout.write(serialized);
      } catch {
        // Non-fatal if stdout stream is closed
      }
    }
  }

  return entry;
}

export function logInfo(
  event: string,
  message: string,
  fields?: Parameters<typeof writeStructuredLog>[3]
): StructuredLogEntry {
  return writeStructuredLog('INFO', event, message, fields);
}

export function logWarn(
  event: string,
  message: string,
  fields?: Parameters<typeof writeStructuredLog>[3]
): StructuredLogEntry {
  return writeStructuredLog('WARNING', event, message, fields);
}

export function logError(
  event: string,
  message: string,
  fields?: Parameters<typeof writeStructuredLog>[3]
): StructuredLogEntry {
  return writeStructuredLog('ERROR', event, message, fields);
}

/**
 * Structured HTTP request completion telemetry middleware for /api/* routes.
 * Emits latency, HTTP status, method, sanitized path, and correlationId (never logs tokens or bodies).
 */
export function createApiRequestLoggerMiddleware() {
  return (req: Request, res: Response, next: NextFunction): void => {
    const startMs = Date.now();
    res.on('finish', () => {
      const durationMs = Math.max(0, Date.now() - startMs);
      const reqMeta = req as Request & {
        correlationId?: string;
        authContext?: { uid?: string };
      };
      const severity: LogSeverity =
        res.statusCode >= 500 ? 'ERROR' : res.statusCode >= 400 ? 'WARNING' : 'INFO';
      writeStructuredLog(severity, 'API_HTTP_REQUEST', `${req.method} ${req.originalUrl || req.path} -> ${res.statusCode}`, {
        correlationId: reqMeta.correlationId,
        actorUid: reqMeta.authContext?.uid,
        method: req.method,
        path: (req.originalUrl || req.path).split('?')[0],
        statusCode: res.statusCode,
        durationMs
      });
    });
    next();
  };
}
