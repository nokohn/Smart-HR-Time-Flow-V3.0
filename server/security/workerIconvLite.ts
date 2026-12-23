import { Buffer } from 'node:buffer';
import { Transform } from 'node:stream';

/**
 * Lightweight Web-standard + `node:stream` Transform polyfill for `iconv-lite`
 * inside Cloudflare Workers (`workerd` + `nodejs_compat`).
 *
 * Avoids `iconv-lite`'s legacy `require("./streams")(iconv)` (`require_streams`)
 * crash during esbuild/Wrangler bundling while providing full decode, encode,
 * getDecoder, getEncoder, decodeStream, and encodeStream compatibility.
 */

function resolveTextDecoderLabel(encoding: string): string | null {
  const normalized = String(encoding || '')
    .trim()
    .toLowerCase()
    .replace(/[_\s]+/g, '-');
  if (!normalized) return null;
  if (normalized === 'utf8' || normalized === 'utf-8') return 'utf-8';
  if (normalized === 'ascii' || normalized === 'us-ascii') return 'windows-1252';
  if (
    normalized === 'latin1' ||
    normalized === 'latin-1' ||
    normalized === 'iso-8859-1' ||
    normalized === 'iso88591' ||
    normalized === 'binary'
  ) {
    return 'windows-1252';
  }
  if (
    normalized === 'utf16le' ||
    normalized === 'utf-16le' ||
    normalized === 'ucs2' ||
    normalized === 'ucs-2'
  ) {
    return 'utf-16le';
  }
  if (normalized === 'utf16be' || normalized === 'utf-16be') {
    return 'utf-16be';
  }
  try {
    new TextDecoder(normalized);
    return normalized;
  } catch {
    return null;
  }
}

export function encodingExists(encoding: string): boolean {
  return resolveTextDecoderLabel(encoding) !== null;
}

export function getDecoder(encoding: string): { write(buf: Uint8Array): string; end(): string } {
  const label = resolveTextDecoderLabel(encoding);
  if (!label) {
    throw new Error(`Encoding not recognized: '${encoding}' (searched as: '${encoding}')`);
  }
  const decoder = new TextDecoder(label, { fatal: false });
  return {
    write(buf: Uint8Array): string {
      return decoder.decode(buf, { stream: true });
    },
    end(): string {
      return decoder.decode();
    }
  };
}

export function getEncoder(_encoding = 'utf-8'): { write(str: string): Buffer; end(): Buffer | undefined } {
  const encoder = new TextEncoder();
  return {
    write(str: string): Buffer {
      return Buffer.from(encoder.encode(String(str ?? '')));
    },
    end(): Buffer | undefined {
      return undefined;
    }
  };
}

export function decode(buf: Uint8Array | string, encoding: string): string {
  if (typeof buf === 'string') return buf;
  const label = resolveTextDecoderLabel(encoding);
  if (!label) {
    throw new Error(`Encoding not recognized: '${encoding}' (searched as: '${encoding}')`);
  }
  return new TextDecoder(label, { fatal: false }).decode(buf);
}

export function encode(str: string, _encoding = 'utf-8'): Buffer {
  return Buffer.from(new TextEncoder().encode(String(str ?? '')));
}

export function decodeStream(encoding: string): Transform {
  const decoder = getDecoder(encoding);
  return new Transform({
    decodeStrings: true,
    encoding: 'utf8',
    transform(chunk, _enc, callback) {
      try {
        const bytes =
          typeof chunk === 'string'
            ? new TextEncoder().encode(chunk)
            : new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength);
        const out = decoder.write(bytes);
        if (out.length > 0) {
          this.push(out);
        }
        callback();
      } catch (err) {
        callback(err instanceof Error ? err : new Error(String(err)));
      }
    },
    flush(callback) {
      try {
        const tail = decoder.end();
        if (tail.length > 0) {
          this.push(tail);
        }
        callback();
      } catch (err) {
        callback(err instanceof Error ? err : new Error(String(err)));
      }
    }
  });
}

export function encodeStream(encoding = 'utf-8'): Transform {
  const encoder = getEncoder(encoding);
  return new Transform({
    decodeStrings: false,
    transform(chunk, _enc, callback) {
      try {
        const text = typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8');
        const out = encoder.write(text);
        if (out.byteLength > 0) {
          this.push(out);
        }
        callback();
      } catch (err) {
        callback(err instanceof Error ? err : new Error(String(err)));
      }
    },
    flush(callback) {
      const tail = encoder.end();
      if (tail && tail.byteLength > 0) {
        this.push(tail);
      }
      callback();
    }
  });
}

export function enableStreamingAPI(): void {
  // Streaming API (decodeStream / encodeStream) is natively enabled via node:stream Transform
}

export const skipDecodeWarning = true;

const iconvShim = {
  encodingExists,
  getDecoder,
  getEncoder,
  decode,
  encode,
  decodeStream,
  encodeStream,
  enableStreamingAPI,
  skipDecodeWarning
};

export default iconvShim;
