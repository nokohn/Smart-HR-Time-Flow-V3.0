import type { NextFunction, Request, Response } from 'express';

export interface SafeJsonParserOptions {
  /** Maximum allowed request body size in bytes (or string like '2mb', '16mb', '100kb'). */
  limit?: number | string;
}

interface HttpBodyError extends Error {
  status: number;
  statusCode: number;
  type: string;
}

function createBodyError(status: number, type: string, message: string): HttpBodyError {
  const err = new Error(message) as HttpBodyError;
  err.status = status;
  err.statusCode = status;
  err.type = type;
  return err;
}

export function parseByteLimit(limit: number | string | undefined, defaultBytes = 2 * 1024 * 1024): number {
  if (typeof limit === 'number' && Number.isFinite(limit) && limit > 0) {
    return Math.floor(limit);
  }
  if (typeof limit === 'string') {
    const m = /^\s*(\d+(?:\.\d+)?)\s*(b|kb|mb|gb)?\s*$/i.exec(limit);
    if (m) {
      const value = Number(m[1]);
      const unit = (m[2] || 'b').toLowerCase();
      const mult =
        unit === 'gb'
          ? 1024 * 1024 * 1024
          : unit === 'mb'
          ? 1024 * 1024
          : unit === 'kb'
          ? 1024
          : 1;
      return Math.max(1, Math.floor(value * mult));
    }
  }
  return defaultBytes;
}

function isJsonContentType(contentTypeHeader: string | undefined): { isJson: boolean; charset: string } {
  if (!contentTypeHeader) return { isJson: false, charset: 'utf-8' };
  const parts = contentTypeHeader.split(';').map((p) => p.trim());
  const mime = (parts[0] || '').toLowerCase();
  const isJson = mime === 'application/json' || mime.endsWith('+json');
  let charset = 'utf-8';
  for (let i = 1; i < parts.length; i += 1) {
    const kv = /^charset\s*=\s*"?([^";\s]+)"?$/i.exec(parts[i]);
    if (kv) {
      charset = kv[1].toLowerCase();
    }
  }
  return { isJson, charset };
}

function isSupportedUtf8Charset(charset: string): boolean {
  const c = charset.trim().toLowerCase().replace(/[_\s]+/g, '-');
  return c === 'utf-8' || c === 'utf8' || c === 'ascii' || c === 'us-ascii';
}

/**
 * Zero-dependency, Workers-safe JSON body parser for Express.
 * Replaces `body-parser` / `raw-body` / `iconv-lite` stream chains with native
 * Uint8Array chunk aggregation + WHATWG TextDecoder('utf-8') and strict byte caps.
 */
export function createSafeJsonBodyParser(options: SafeJsonParserOptions = {}) {
  const maxBytes = parseByteLimit(options.limit, 2 * 1024 * 1024);

  return (req: Request, _res: Response, next: NextFunction): void => {
    const reqAny = req as Request & { _body?: boolean; readableEnded?: boolean };
    if (reqAny._body) {
      next();
      return;
    }

    const { isJson, charset } = isJsonContentType(req.headers['content-type']);
    if (!isJson) {
      next();
      return;
    }

    if (!isSupportedUtf8Charset(charset)) {
      next(createBodyError(415, 'charset.unsupported', `Unsupported charset "${charset}"`));
      return;
    }

    const declaredLengthRaw = req.headers['content-length'];
    if (typeof declaredLengthRaw === 'string' && declaredLengthRaw.trim() !== '') {
      const declared = Number(declaredLengthRaw);
      if (Number.isFinite(declared) && declared > maxBytes) {
        reqAny._body = true;
        req.resume();
        next(createBodyError(413, 'entity.too.large', 'Request payload exceeds allowed size limit'));
        return;
      }
    }

    if (req.method === 'GET' || req.method === 'HEAD') {
      reqAny._body = true;
      req.body = {};
      next();
      return;
    }

    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    let settled = false;

    const finish = (err?: unknown) => {
      if (settled) return;
      settled = true;
      req.removeListener('data', onData);
      req.removeListener('end', onEnd);
      req.removeListener('error', onError);
      req.removeListener('aborted', onAborted);
      if (err) {
        next(err);
      } else {
        next();
      }
    };

    const onData = (chunk: Uint8Array | string) => {
      if (settled) return;
      const bytes = typeof chunk === 'string' ? new TextEncoder().encode(chunk) : new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength);
      totalBytes += bytes.byteLength;
      if (totalBytes > maxBytes) {
        reqAny._body = true;
        chunks.length = 0;
        req.resume();
        finish(createBodyError(413, 'entity.too.large', 'Request payload exceeds allowed size limit'));
        return;
      }
      chunks.push(bytes);
    };

    const onEnd = () => {
      if (settled) return;
      reqAny._body = true;
      if (totalBytes === 0) {
        req.body = {};
        finish();
        return;
      }
      const combined = new Uint8Array(totalBytes);
      let offset = 0;
      for (const c of chunks) {
        combined.set(c, offset);
        offset += c.byteLength;
      }
      chunks.length = 0;

      let text: string;
      try {
        text = new TextDecoder('utf-8', { fatal: false }).decode(combined).replace(/^\uFEFF/, '');
      } catch {
        finish(createBodyError(400, 'entity.parse.failed', 'Malformed UTF-8 JSON payload'));
        return;
      }

      if (!text.trim()) {
        req.body = {};
        finish();
        return;
      }

      try {
        req.body = JSON.parse(text);
        finish();
      } catch {
        finish(createBodyError(400, 'entity.parse.failed', 'Malformed JSON payload'));
      }
    };

    const onError = () => {
      finish(createBodyError(400, 'request.aborted', 'Failed to read request body'));
    };

    const onAborted = () => {
      finish(createBodyError(400, 'request.aborted', 'Request body stream aborted'));
    };

    req.on('data', onData);
    req.on('end', onEnd);
    req.on('error', onError);
    req.on('aborted', onAborted);
  };
}
