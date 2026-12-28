import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { Buffer } from 'node:buffer';
import { Readable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import type { Request, Response } from 'express';
import iconvShim from '../../server/security/workerIconvLite.ts';
import getRawBody from '../../server/security/workerRawBody.ts';
import bodyParserShim from '../../server/security/workerBodyParserStub.ts';
import ttyShim from '../../server/security/workerNodeTtyStub.ts';
import constantsShim from '../../server/security/workerNodeConstantsStub.ts';

function collectStreamToString(stream: Readable): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: string[] = [];
    stream.on('data', (c) => chunks.push(typeof c === 'string' ? c : Buffer.from(c).toString('utf8')));
    stream.on('end', () => resolve(chunks.join('')));
    stream.on('error', reject);
  });
}

describe('Cloudflare Workers esbuild bundle & Node stream polyfills', () => {
  it('builds dist-worker/worker.mjs cleanly with zero iconv-lite/raw-body/body-parser/require_streams leaks and only node:/cloudflare: externals', () => {
    const rootDir = process.cwd();
    const buildOutput = execFileSync(process.execPath, [path.resolve(rootDir, 'scripts/build-worker.mjs')], {
      cwd: rootDir,
      encoding: 'utf8'
    });

    expect(buildOutput).toContain('Built Cloudflare Worker bundle: dist-worker/worker.mjs');

    const bundlePath = path.resolve(rootDir, 'dist-worker/worker.mjs');
    expect(fs.existsSync(bundlePath)).toBe(true);

    const code = fs.readFileSync(bundlePath, 'utf8');
    expect(code).not.toContain('require_streams');
    expect(code).not.toContain('iconv-lite');
    expect(code).not.toContain('raw-body');
    expect(code).not.toContain('body-parser');
    expect(code).not.toContain('supports-color');
    expect(code).not.toContain('"node:tty"');
    expect(code).not.toContain("'node:tty'");
    expect(code).not.toContain('"node:constants"');
    expect(code).not.toContain("'node:constants'");
    expect(code).not.toContain('redirect:"error"');
    expect(code).not.toContain("redirect:'error'");
    expect(code).toContain('cloudflare:node');

    const wranglerCfg = fs.readFileSync(path.resolve(rootDir, 'wrangler.jsonc'), 'utf8');
    expect(wranglerCfg).toContain('"main": "dist-worker/worker.mjs"');
    expect(wranglerCfg).toContain('"no_bundle": true');
    expect(wranglerCfg).toContain('"command": "npm run build"');
    expect(wranglerCfg).toContain('"/api"');
    expect(wranglerCfg).toContain('"/api/*"');
    expect(wranglerCfg).toContain('"nodejs_compat"');
    expect(wranglerCfg).toContain('"previews"');
  });

  it('supports iconv-lite decode, encode, and node:stream Transform decodeStream/encodeStream', async () => {
    const sample = 'ລັດວິສາຫະກິດຖືຮຸ້ນລາວ (LHSE) — Smart-HR-Time Flow';
    expect(iconvShim.encodingExists('utf-8')).toBe(true);
    expect(iconvShim.encodingExists('latin1')).toBe(true);

    const encoded = iconvShim.encode(sample, 'utf-8');
    expect(Buffer.isBuffer(encoded)).toBe(true);
    expect(iconvShim.decode(encoded, 'utf-8')).toBe(sample);

    const decStream = iconvShim.decodeStream('utf-8');
    const encStream = iconvShim.encodeStream('utf-8');
    const piped = Readable.from([sample.slice(0, 12), sample.slice(12)]).pipe(encStream).pipe(decStream);
    const roundtripped = await collectStreamToString(piped);
    expect(roundtripped).toBe(sample);
  });

  it('reads streams via workerRawBody polyfill and enforces 413 payload limits', async () => {
    const textResult = await getRawBody(Readable.from([Buffer.from('hello '), Buffer.from('worker')]), {
      encoding: 'utf-8',
      limit: '1kb'
    });
    expect(textResult).toBe('hello worker');

    const bufResult = await getRawBody(Readable.from([Buffer.from([1, 2, 3, 4])]), { limit: 16 });
    expect(Buffer.isBuffer(bufResult)).toBe(true);
    expect((bufResult as Buffer).length).toBe(4);

    await expect(
      getRawBody(Readable.from([Buffer.alloc(2048, 65)]), { limit: 1024, encoding: 'utf-8' })
    ).rejects.toMatchObject({ status: 413, type: 'entity.too.large' });
  });

  it('parses text, raw, and urlencoded payloads via workerBodyParserStub', async () => {
    const runMiddleware = (
      mw: (req: Request, res: Response, next: (err?: unknown) => void) => void,
      contentType: string,
      payload: Buffer
    ) =>
      new Promise<{ body: unknown; err?: unknown }>((resolve) => {
        const stream = Readable.from([payload]) as unknown as Request;
        stream.headers = { 'content-type': contentType, 'content-length': String(payload.byteLength) };
        stream.method = 'POST';
        mw(stream, {} as Response, (err?: unknown) => resolve({ body: stream.body, err }));
      });

    const textRes = await runMiddleware(bodyParserShim.text({ limit: '1kb' }), 'text/plain', Buffer.from('LHSE OK'));
    expect(textRes.err).toBeUndefined();
    expect(textRes.body).toBe('LHSE OK');

    const rawRes = await runMiddleware(
      bodyParserShim.raw({ limit: '1kb' }),
      'application/octet-stream',
      Buffer.from([9, 8, 7])
    );
    expect(rawRes.err).toBeUndefined();
    expect(Buffer.isBuffer(rawRes.body)).toBe(true);
    expect((rawRes.body as Buffer).length).toBe(3);

    const formRes = await runMiddleware(
      bodyParserShim.urlencoded({ limit: '1kb' }),
      'application/x-www-form-urlencoded',
      Buffer.from('dept=HR&action=sync')
    );
    expect(formRes.err).toBeUndefined();
    expect(formRes.body).toEqual({ dept: 'HR', action: 'sync' });
  });

  it('provides Workers-safe node:tty and node:constants shims with direct POSIX constants and non-TTY streams', () => {
    expect(ttyShim.isatty()).toBe(false);
    const rs = new ttyShim.ReadStream();
    const ws = new ttyShim.WriteStream();
    expect(rs.isTTY).toBe(false);
    expect(ws.isTTY).toBe(false);
    expect(ws.hasColors()).toBe(false);

    expect(typeof constantsShim.O_RDONLY).toBe('number');
    expect(typeof constantsShim.ENOENT).toBe('number');
  });
});
