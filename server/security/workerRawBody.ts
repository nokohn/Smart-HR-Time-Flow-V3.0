import { Buffer } from 'node:buffer';
import type { Readable } from 'node:stream';
import { decode as decodeBuffer, encodingExists } from './workerIconvLite.ts';
import { parseByteLimit } from './safeJsonBodyParser.ts';

export interface WorkerRawBodyOptions {
  length?: number | string | null;
  limit?: number | string | null;
  encoding?: string | boolean | null;
}

type RawBodyCallback = (err: Error | null, result?: Buffer | string) => void;

interface RawBodyHttpError extends Error {
  status: number;
  statusCode: number;
  type: string;
  limit?: number;
  expected?: number;
  received?: number;
}

function createRawBodyError(
  status: number,
  type: string,
  message: string,
  extra?: Partial<RawBodyHttpError>
): RawBodyHttpError {
  const err = new Error(message) as RawBodyHttpError;
  err.status = status;
  err.statusCode = status;
  err.type = type;
  if (extra) {
    Object.assign(err, extra);
  }
  return err;
}

function normalizeOptions(
  options?: WorkerRawBodyOptions | string | boolean | null
): { limit: number | null; expectedLength: number | null; encoding: string | null } {
  if (options === true) {
    return { limit: null, expectedLength: null, encoding: 'utf-8' };
  }
  if (typeof options === 'string') {
    return { limit: null, expectedLength: null, encoding: options };
  }
  const opts = options && typeof options === 'object' ? options : {};
  const limit =
    opts.limit === null || opts.limit === undefined
      ? null
      : parseByteLimit(opts.limit, 100 * 1024);
  const parsedLen =
    opts.length === null || opts.length === undefined || opts.length === ''
      ? null
      : Number(opts.length);
  const expectedLength =
    parsedLen !== null && Number.isFinite(parsedLen) && parsedLen >= 0
      ? Math.floor(parsedLen)
      : null;
  const encoding =
    opts.encoding === true
      ? 'utf-8'
      : typeof opts.encoding === 'string' && opts.encoding.trim() !== ''
      ? opts.encoding.trim()
      : null;
  return { limit, expectedLength, encoding };
}

function readStreamRawBody(
  stream: Readable,
  options?: WorkerRawBodyOptions | string | boolean | null
): Promise<Buffer | string> {
  const { limit, expectedLength, encoding } = normalizeOptions(options);

  if (encoding && !encodingExists(encoding)) {
    return Promise.reject(
      createRawBodyError(415, 'encoding.unsupported', `Specified encoding "${encoding}" is not supported`)
    );
  }

  if (limit !== null && expectedLength !== null && expectedLength > limit) {
    if (typeof stream.resume === 'function') {
      stream.resume();
    }
    return Promise.reject(
      createRawBodyError(413, 'entity.too.large', 'Request payload exceeds allowed size limit', {
        limit,
        expected: expectedLength
      })
    );
  }

  return new Promise<Buffer | string>((resolve, reject) => {
    const chunks: Uint8Array[] = [];
    let received = 0;
    let settled = false;

    const cleanup = () => {
      stream.removeListener('data', onData);
      stream.removeListener('end', onEnd);
      stream.removeListener('error', onError);
      stream.removeListener('aborted', onAborted);
    };

    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    };

    const onData = (chunk: Uint8Array | Buffer | string) => {
      if (settled) return;
      const bytes =
        typeof chunk === 'string'
          ? new TextEncoder().encode(chunk)
          : new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength);
      received += bytes.byteLength;
      if (limit !== null && received > limit) {
        chunks.length = 0;
        if (typeof stream.resume === 'function') {
          stream.resume();
        }
        fail(
          createRawBodyError(413, 'entity.too.large', 'Request payload exceeds allowed size limit', {
            limit,
            received
          })
        );
        return;
      }
      chunks.push(bytes);
    };

    const onEnd = () => {
      if (settled) return;
      settled = true;
      cleanup();
      if (expectedLength !== null && received !== expectedLength) {
        reject(
          createRawBodyError(400, 'request.size.invalid', 'Request size did not match content length', {
            expected: expectedLength,
            received
          })
        );
        return;
      }
      const merged = Buffer.allocUnsafe(received);
      let offset = 0;
      for (const part of chunks) {
        merged.set(part, offset);
        offset += part.byteLength;
      }
      chunks.length = 0;

      if (!encoding) {
        resolve(merged);
        return;
      }
      try {
        resolve(decodeBuffer(merged, encoding));
      } catch {
        reject(
          createRawBodyError(415, 'encoding.unsupported', `Specified encoding "${encoding}" is not supported`)
        );
      }
    };

    const onError = (err: Error) => {
      fail(err instanceof Error ? err : createRawBodyError(400, 'request.aborted', 'Stream read failed'));
    };

    const onAborted = () => {
      fail(createRawBodyError(400, 'request.aborted', 'Request aborted'));
    };

    stream.on('data', onData);
    stream.on('end', onEnd);
    stream.on('error', onError);
    stream.on('aborted', onAborted);
  });
}

/**
 * Cloudflare Workers (`workerd` + `nodejs_compat`) drop-in polyfill for `raw-body`.
 * Uses native `node:stream` events + `node:buffer` + Web TextDecoder without
 * loading legacy `iconv-lite` stream wrappers.
 */
export function getRawBody(
  stream: Readable,
  options?: WorkerRawBodyOptions | string | boolean | RawBodyCallback | null,
  callback?: RawBodyCallback
): Promise<Buffer | string> | void {
  let opts: WorkerRawBodyOptions | string | boolean | null | undefined;
  let done: RawBodyCallback | undefined;

  if (typeof options === 'function') {
    done = options;
    opts = undefined;
  } else {
    opts = options;
    done = callback;
  }

  const promise = readStreamRawBody(stream, opts);
  if (done) {
    promise.then(
      (result) => done!(null, result),
      (err) => done!(err instanceof Error ? err : new Error(String(err)))
    );
    return;
  }
  return promise;
}

export default getRawBody;
