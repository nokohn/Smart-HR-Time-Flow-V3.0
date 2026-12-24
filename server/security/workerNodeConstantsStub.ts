// Lightweight Workers-safe shim for legacy `node:constants` (used by graceful-fs / archiver).
// Combines native `node:fs`, `node:os`, `node:crypto`, and `node:zlib` constants so zero
// unsupported `node:constants` external import is emitted into the Cloudflare Worker bundle.
import { constants as fsConstants } from 'node:fs';
import { constants as osConstants } from 'node:os';
import { constants as cryptoConstants } from 'node:crypto';
import { constants as zlibConstants } from 'node:zlib';

export const mergedConstants: Record<string, unknown> = {
  ...(osConstants?.errno || {}),
  ...(osConstants?.signals || {}),
  ...(osConstants?.priority || {}),
  ...(fsConstants || {}),
  ...(cryptoConstants || {}),
  ...(zlibConstants || {})
};

export default mergedConstants;
