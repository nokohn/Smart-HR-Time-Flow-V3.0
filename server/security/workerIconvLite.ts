/**
 * Lightweight Web-standard TextDecoder/TextEncoder shim for `iconv-lite` inside
 * Cloudflare Workers (`workerd` + `nodejs_compat`).
 *
 * Avoids `iconv-lite`'s browser-field `require("./streams")(iconv)` crash under
 * Wrangler's `--platform=browser` esbuild bundling while supporting UTF-8, UTF-16,
 * Latin-1/ISO-8859-1, Windows-1252, and ASCII used by Express `body-parser`/`raw-body`.
 */

function resolveTextDecoderLabel(encoding: string): string | null {
  const normalized = String(encoding || '')
    .trim()
    .toLowerCase()
    .replace(/[_\s]+/g, '-');
  if (!normalized) return null;
  if (normalized === 'utf8' || normalized === 'utf-8') return 'utf-8';
  if (normalized === 'ascii' || normalized === 'us-ascii') return 'windows-1252';
  if (normalized === 'latin1' || normalized === 'latin-1' || normalized === 'iso-8859-1' || normalized === 'iso88591' || normalized === 'binary') {
    return 'windows-1252';
  }
  if (normalized === 'utf16le' || normalized === 'utf-16le' || normalized === 'ucs2' || normalized === 'ucs-2') {
    return 'utf-16le';
  }
  if (normalized === 'utf16be' || normalized === 'utf-16be') {
    return 'utf-16be';
  }
  try {
    // Let the runtime's WHATWG TextDecoder validate any other standard encoding label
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

export function decode(buf: Uint8Array | string, encoding: string): string {
  if (typeof buf === 'string') return buf;
  const label = resolveTextDecoderLabel(encoding);
  if (!label) {
    throw new Error(`Encoding not recognized: '${encoding}' (searched as: '${encoding}')`);
  }
  return new TextDecoder(label, { fatal: false }).decode(buf);
}

export function encode(str: string, _encoding = 'utf-8'): Uint8Array {
  return new TextEncoder().encode(String(str ?? ''));
}

const iconvShim = {
  encodingExists,
  getDecoder,
  decode,
  encode
};

export default iconvShim;
