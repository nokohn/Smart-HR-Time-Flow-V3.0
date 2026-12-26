import fs from 'node:fs';
import path from 'node:path';
import { builtinModules } from 'node:module';
import * as esbuild from 'esbuild';

const rootDir = process.cwd();
const outFile = path.resolve(rootDir, 'dist-worker/worker.mjs');
const bodyParserShimPath = path.resolve(rootDir, 'server/security/workerBodyParserStub.ts');
const rawBodyShimPath = path.resolve(rootDir, 'server/security/workerRawBody.ts');
const iconvShimPath = path.resolve(rootDir, 'server/security/workerIconvLite.ts');
const ttyShimPath = path.resolve(rootDir, 'server/security/workerNodeTtyStub.ts');
const constantsShimPath = path.resolve(rootDir, 'server/security/workerNodeConstantsStub.ts');
const emptyStubPath = path.resolve(rootDir, 'server/security/workerModuleStub.ts');

// Verified native modules exposed directly by Cloudflare `workerd` under `nodejs_compat`
// (compatibility_date >= 2026-01-01) when `no_bundle: true` is active.
const WORKERD_NATIVE_EXTERNALS = new Set([
  'cloudflare:node',
  'node:assert',
  'node:assert/strict',
  'node:async_hooks',
  'node:buffer',
  'node:crypto',
  'node:diagnostics_channel',
  'node:dns',
  'node:dns/promises',
  'node:events',
  'node:fs',
  'node:fs/promises',
  'node:http',
  'node:https',
  'node:net',
  'node:os',
  'node:path',
  'node:path/posix',
  'node:path/win32',
  'node:process',
  'node:querystring',
  'node:stream',
  'node:stream/consumers',
  'node:stream/promises',
  'node:stream/web',
  'node:string_decoder',
  'node:timers',
  'node:timers/promises',
  'node:tls',
  'node:url',
  'node:util',
  'node:util/types',
  'node:zlib'
]);

const nodeBuiltinSet = new Set(
  builtinModules.flatMap((m) => (m.startsWith('node:') ? [m, m.slice(5)] : [m, `node:${m}`]))
);

const cloudflareWorkerPlugin = {
  name: 'lhse-cloudflare-worker-shims',
  setup(build) {
    // Replace Express's internal body-parser, raw-body, and iconv-lite with our
    // Workers-safe node:stream + WHATWG TextDecoder/TextEncoder polyfills so
    // legacy require_streams chains never enter the Cloudflare Worker bundle.
    build.onResolve({ filter: /^body-parser(\/.*)?$/ }, () => ({
      path: bodyParserShimPath
    }));

    build.onResolve({ filter: /^raw-body(\/.*)?$/ }, () => ({
      path: rawBodyShimPath
    }));

    build.onResolve({ filter: /^iconv-lite(\/.*)?$/ }, () => ({
      path: iconvShimPath
    }));

    // Replace Node-only modules not natively built into workerd on 2026-01-01 (`node:tty`, `node:constants`)
    // so `wrangler deploy` with `no_bundle: true` never throws Error 10021 ("No such module").
    // Bridge CJS `require('constants')` / `require('tty')` via module.exports = default so
    // callers like `graceful-fs` (`require('constants').ENOENT`) work identically to Node.js.
    build.onResolve({ filter: /^(node:)?tty$/ }, (args) =>
      args.kind === 'require-call'
        ? { path: ttyShimPath, namespace: 'lhse-cjs-default-shim' }
        : { path: ttyShimPath }
    );

    build.onResolve({ filter: /^(node:)?constants$/ }, (args) =>
      args.kind === 'require-call'
        ? { path: constantsShimPath, namespace: 'lhse-cjs-default-shim' }
        : { path: constantsShimPath }
    );

    build.onLoad({ filter: /.*/, namespace: 'lhse-cjs-default-shim' }, (args) => ({
      contents: `import __shim from ${JSON.stringify(args.path)}; module.exports = __shim;`,
      loader: 'js',
      resolveDir: rootDir
    }));

    // Stub unused optional Node-only modules (unzipper optional S3 reader, dev vite, dotenv, firebase-admin, debug optional supports-color)
    build.onResolve({ filter: /^(@aws-sdk\/client-s3|vite|dotenv(\/.*)?|firebase-admin(\/.*)?|supports-color(\/.*)?)$/ }, () => ({
      path: emptyStubPath
    }));

    // Preserve Cloudflare virtual modules
    build.onResolve({ filter: /^cloudflare:/ }, (args) => ({
      path: args.path,
      external: true
    }));

    // Bridge CJS require('stream'|'buffer'|'fs'|'http'|'events'|...) to static ESM imports of node:* so zero dynamic require() exists in workerd
    build.onResolve({ filter: /.*/ }, (args) => {
      if (args.namespace === 'node-builtin-cjs-bridge') {
        return { path: args.path, external: true };
      }
      if (nodeBuiltinSet.has(args.path)) {
        const normalized = args.path.startsWith('node:') ? args.path : `node:${args.path}`;
        if (args.kind === 'require-call') {
          return { path: normalized, namespace: 'node-builtin-cjs-bridge' };
        }
        return { path: normalized, external: true };
      }
      return null;
    });

    build.onLoad({ filter: /.*/, namespace: 'node-builtin-cjs-bridge' }, (args) => ({
      contents: [
        `import * as __mod from ${JSON.stringify(args.path)};`,
        `const __def = __mod.default;`,
        `module.exports = typeof __def === 'function' ? __def : (__def && typeof __def === 'object' ? Object.assign({}, __mod, __def) : __mod);`
      ].join(' '),
      loader: 'js'
    }));
  }
};

fs.mkdirSync(path.dirname(outFile), { recursive: true });

const buildResult = await esbuild.build({
  entryPoints: [path.resolve(rootDir, 'worker.ts')],
  bundle: true,
  metafile: true,
  format: 'esm',
  platform: 'node',
  target: 'es2022',
  conditions: ['workerd', 'worker'],
  minify: true,
  define: {
    'process.env.NODE_ENV': '"production"'
  },
  plugins: [cloudflareWorkerPlugin],
  outfile: outFile
});

const metaInputs = Object.keys(buildResult.metafile.inputs);
const forbiddenInputPattern = /node_modules\/(iconv-lite|raw-body|body-parser)\//;
const leakedInputs = metaInputs.filter((inputPath) => forbiddenInputPattern.test(inputPath));
if (leakedInputs.length > 0) {
  throw new Error(
    `WORKER_BUILD_ERROR: Forbidden legacy parser/iconv inputs leaked into bundle: ${leakedInputs.join(', ')}`
  );
}

const metaOutputs = Object.values(buildResult.metafile.outputs);
const externalImports = metaOutputs.flatMap((o) => o.imports.filter((imp) => imp.external));
const invalidExternals = externalImports.filter(
  (imp) => !WORKERD_NATIVE_EXTERNALS.has(imp.path)
);
if (invalidExternals.length > 0) {
  throw new Error(
    `WORKER_BUILD_ERROR: Unsupported Cloudflare workerd external imports found in Worker bundle: ${[...new Set(invalidExternals.map((i) => i.path))].join(', ')}`
  );
}

const builtCode = fs.readFileSync(outFile, 'utf8');
const forbiddenMarkers = [
  'require_streams',
  'iconv-lite/lib/index',
  'node_modules/raw-body',
  'node_modules/body-parser',
  '"node:tty"',
  '"node:constants"',
  'redirect:"error"',
  "redirect:'error'"
];
for (const marker of forbiddenMarkers) {
  if (builtCode.includes(marker)) {
    throw new Error(`WORKER_BUILD_ERROR: Forbidden legacy/unsupported dependency "${marker}" leaked into dist-worker/worker.mjs`);
  }
}

const uniqueExternals = [...new Set(externalImports.map((i) => i.path))].sort();
const kb = (Buffer.byteLength(builtCode, 'utf8') / 1024).toFixed(1);
console.log(
  `Built Cloudflare Worker bundle: dist-worker/worker.mjs (${kb} KiB, ${uniqueExternals.length} verified node:/cloudflare: externals)`
);
