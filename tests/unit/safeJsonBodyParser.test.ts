import http from 'node:http';
import express from 'express';
import { describe, expect, it } from 'vitest';
import { createSafeJsonBodyParser } from '../../server/security/safeJsonBodyParser.ts';
import bodyParserShim from '../../server/security/workerBodyParserStub.ts';

async function startTestApp(limit = '1kb') {
  const app = express();
  app.use(createSafeJsonBodyParser({ limit }));
  app.post('/echo', (req, res) => {
    res.json({ received: req.body });
  });
  app.use((err: { status?: number; type?: string; message?: string }, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    res.status(err.status || 500).json({ type: err.type, error: err.message });
  });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve()))
  };
}

describe('Workers-Safe JSON Body Parser & Body-Parser Shim', () => {
  it('parses valid UTF-8 and Lao JSON payloads cleanly without body-parser/iconv-lite', async () => {
    const srv = await startTestApp('10kb');
    try {
      const resp = await fetch(`${srv.baseUrl}/echo`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify({ title: 'ກອງປະຊຸມ ລຮລ', amount: 1500000 })
      });
      expect(resp.status).toBe(200);
      const body = (await resp.json()) as { received: { title: string; amount: number } };
      expect(body.received.title).toBe('ກອງປະຊຸມ ລຮລ');
      expect(body.received.amount).toBe(1500000);
    } finally {
      await srv.close();
    }
  });

  it('returns 400 entity.parse.failed for malformed JSON and 413 entity.too.large for oversized payloads', async () => {
    const srv = await startTestApp('128b');
    try {
      const badResp = await fetch(`${srv.baseUrl}/echo`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{"broken":'
      });
      expect(badResp.status).toBe(400);
      const badJson = (await badResp.json()) as { type: string };
      expect(badJson.type).toBe('entity.parse.failed');

      const bigResp = await fetch(`${srv.baseUrl}/echo`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: 'x'.repeat(512) })
      });
      expect(bigResp.status).toBe(413);
      const bigJson = (await bigResp.json()) as { type: string };
      expect(bigJson.type).toBe('entity.too.large');
    } finally {
      await srv.close();
    }
  });

  it('rejects unsupported charsets with 415 and exposes full body-parser shim interface', async () => {
    const srv = await startTestApp('10kb');
    try {
      const resp = await fetch(`${srv.baseUrl}/echo`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=iso-8859-1' },
        body: '{"ok":true}'
      });
      expect(resp.status).toBe(415);
      expect(typeof bodyParserShim.json).toBe('function');
      expect(typeof bodyParserShim.text).toBe('function');
      expect(typeof bodyParserShim.raw).toBe('function');
      expect(typeof bodyParserShim.urlencoded).toBe('function');
    } finally {
      await srv.close();
    }
  });
});
