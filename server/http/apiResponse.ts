import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { logError, logWarn } from '../logging/logger.ts';

export interface ApiErrorEnvelope {
  error: string;
  code: string;
  correlationId?: string;
  issues?: unknown[];
}

export class ApiError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly expose: boolean;
  public readonly issues?: unknown[];

  constructor(options: {
    statusCode: number;
    code: string;
    message: string;
    expose?: boolean;
    issues?: unknown[];
  }) {
    super(options.message);
    this.name = 'ApiError';
    this.statusCode = options.statusCode;
    this.code = options.code;
    this.expose = options.expose ?? options.statusCode < 500;
    this.issues = options.issues;
  }
}

export function getRequestCorrelationId(req: Request): string | undefined {
  return (req as Request & { correlationId?: string }).correlationId;
}

export function sendApiError(
  req: Request,
  res: Response,
  options: {
    status: number;
    code: string;
    error: string;
    issues?: unknown[];
  }
): void {
  const correlationId = getRequestCorrelationId(req);
  const body: ApiErrorEnvelope = {
    error: options.error,
    code: options.code,
    ...(correlationId ? { correlationId } : {}),
    ...(options.issues && options.issues.length > 0 ? { issues: options.issues } : {})
  };
  res.setHeader('Cache-Control', 'no-store');
  res.status(options.status).json(body);
}

export function createApiNotFoundMiddleware() {
  return (req: Request, res: Response): void => {
    sendApiError(req, res, {
      status: 404,
      code: 'NOT_FOUND',
      error: 'API endpoint not found'
    });
  };
}

/**
 * Centralized stackless API error middleware.
 * Maps ApiError, ZodError, Express body-parser limits/syntax errors, and unexpected failures
 * into a uniform JSON error contract while logging sanitized operational context.
 */
export function createApiErrorMiddleware() {
  return (err: unknown, req: Request, res: Response, _next: NextFunction): void => {
    if (res.headersSent) {
      return;
    }

    const correlationId = getRequestCorrelationId(req);
    const reqPath = (req.originalUrl || req.path).split('?')[0];

    if (err instanceof ApiError) {
      const safeMessage = err.expose ? err.message : 'Internal API server error';
      if (err.statusCode >= 500) {
        logError('API_ERROR_5XX', err.message, {
          correlationId,
          method: req.method,
          path: reqPath,
          statusCode: err.statusCode,
          code: err.code
        });
      } else {
        logWarn('API_ERROR_4XX', err.message, {
          correlationId,
          method: req.method,
          path: reqPath,
          statusCode: err.statusCode,
          code: err.code
        });
      }
      sendApiError(req, res, {
        status: err.statusCode,
        code: err.code,
        error: safeMessage,
        issues: err.issues
      });
      return;
    }

    if (err instanceof ZodError) {
      logWarn('API_VALIDATION_ERROR', 'Zod request validation failed', {
        correlationId,
        method: req.method,
        path: reqPath,
        statusCode: 400,
        code: 'VALIDATION_ERROR'
      });
      sendApiError(req, res, {
        status: 400,
        code: 'VALIDATION_ERROR',
        error: 'Request validation failed',
        issues: err.issues
      });
      return;
    }

    const errObj = err as { status?: number; statusCode?: number; type?: string; message?: string };
    const rawStatus = typeof errObj?.status === 'number' ? errObj.status : errObj?.statusCode;
    const status = typeof rawStatus === 'number' && rawStatus >= 400 && rawStatus < 600 ? rawStatus : 500;
    const isTooLarge = errObj?.type === 'entity.too.large';
    const isParseFailed = errObj?.type === 'entity.parse.failed';

    const message = isTooLarge
      ? 'Request payload exceeds allowed size limit'
      : isParseFailed
      ? 'Malformed JSON payload'
      : status >= 500
      ? 'Internal API server error'
      : 'API request error';

    const code = status >= 500 ? 'INTERNAL_SERVER_ERROR' : 'API_REQUEST_ERROR';

    if (status >= 500) {
      logError('API_UNHANDLED_ERROR', err instanceof Error ? err.message : 'Unhandled API error', {
        correlationId,
        method: req.method,
        path: reqPath,
        statusCode: status,
        code
      });
    } else {
      logWarn('API_CLIENT_ERROR', message, {
        correlationId,
        method: req.method,
        path: reqPath,
        statusCode: status,
        code
      });
    }

    sendApiError(req, res, {
      status,
      code,
      error: message
    });
  };
}
