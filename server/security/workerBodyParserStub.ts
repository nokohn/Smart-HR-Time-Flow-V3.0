import type { NextFunction, Request, Response } from 'express';
import { createSafeJsonBodyParser, parseByteLimit, type SafeJsonParserOptions } from './safeJsonBodyParser.ts';
import { getRawBody } from './workerRawBody.ts';

/**
 * Lightweight Cloudflare Workers replacement for Express's internal `body-parser`
 * dependency. Uses `safeJsonBodyParser` and our `node:stream`-backed `workerRawBody`
 * + `workerIconvLite` polyfills so legacy `body-parser` / `raw-body` / `iconv-lite`
 * `require_streams` chains never enter the Worker bundle.
 */

export function json(options?: SafeJsonParserOptions) {
  return createSafeJsonBodyParser(options);
}

export function text(options?: { limit?: number | string; defaultCharset?: string }) {
  const maxBytes = parseByteLimit(options?.limit, 100 * 1024);
  const encoding = options?.defaultCharset || 'utf-8';
  return (req: Request, _res: Response, next: NextFunction): void => {
    const reqAny = req as Request & { _body?: boolean };
    if (reqAny._body) return next();
    const ct = (req.headers['content-type'] || '').toLowerCase();
    if (!ct.startsWith('text/')) return next();

    getRawBody(
      req,
      {
        limit: maxBytes,
        length: req.headers['content-length'] ?? null,
        encoding
      },
      (err, body) => {
        if (err) {
          next(err);
          return;
        }
        reqAny._body = true;
        req.body = typeof body === 'string' ? body : '';
        next();
      }
    );
  };
}

export function raw(options?: { limit?: number | string }) {
  const maxBytes = parseByteLimit(options?.limit, 100 * 1024);
  return (req: Request, _res: Response, next: NextFunction): void => {
    const reqAny = req as Request & { _body?: boolean };
    if (reqAny._body) return next();
    const ct = (req.headers['content-type'] || '').toLowerCase();
    if (!ct.startsWith('application/octet-stream')) return next();

    getRawBody(
      req,
      {
        limit: maxBytes,
        length: req.headers['content-length'] ?? null,
        encoding: null
      },
      (err, body) => {
        if (err) {
          next(err);
          return;
        }
        reqAny._body = true;
        req.body = body;
        next();
      }
    );
  };
}

export function urlencoded(options?: { limit?: number | string }) {
  const maxBytes = parseByteLimit(options?.limit, 100 * 1024);
  return (req: Request, _res: Response, next: NextFunction): void => {
    const reqAny = req as Request & { _body?: boolean };
    if (reqAny._body) return next();
    const ct = (req.headers['content-type'] || '').toLowerCase();
    if (!ct.startsWith('application/x-www-form-urlencoded')) return next();

    getRawBody(
      req,
      {
        limit: maxBytes,
        length: req.headers['content-length'] ?? null,
        encoding: 'utf-8'
      },
      (err, body) => {
        if (err) {
          next(err);
          return;
        }
        reqAny._body = true;
        const params = new URLSearchParams(typeof body === 'string' ? body : '');
        const parsed: Record<string, string> = {};
        params.forEach((v, k) => {
          if (k !== '__proto__' && k !== 'constructor' && k !== 'prototype') {
            parsed[k] = v;
          }
        });
        req.body = parsed;
        next();
      }
    );
  };
}

const bodyParserShim = {
  json,
  text,
  raw,
  urlencoded
};

export default bodyParserShim;
