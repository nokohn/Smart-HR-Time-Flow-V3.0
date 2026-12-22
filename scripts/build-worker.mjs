import fs from 'node:fs';
import path from 'node:path';
import { builtinModules } from 'node:module';
import * as esbuild from 'esbuild';

const rootDir = process.cwd();
const outFile = path.resolve(rootDir, 'dist-worker/worker.mjs');
const iconvShimPath = path.resolve(rootDir, 'server/security/workerIconvLite.ts');
const emptyStubPath = path.resolve(rootDir, 'server/security/workerModuleStub.ts');

const nodeBuiltinSet = new Set(
  builtinModules.flatMap((m) => (m.startsWith('node:') ? [m, m.slice(5)] : [m, `node:${m}`]))
);

const cloudflareWorkerPlugin = {
  name: 'lhse-cloudflare-worker-shims',
  setup(build) {
    // Intercept iconv-lite everywhere (including transitive CJS require inside raw-body & body-parser)
    build.onResolve({ filter: /^iconv-lite(\/.*)?$/ }, () => ({
      path: iconvShimPath
    }));

    // Stub unused optional Node-only modules (unzipper optional S3 reader, dev vite, dotenv, firebase-admin)
    build.onResolve({ filter: /^(@aws-sdk\/client-s3|vite|dotenv(\/.*)?|firebase-admin(\/.*)?)$/ }, () => ({
      path: emptyStubPath
    }));

    // Preserve Cloudflare virtual modules
    build.onResolve({ filter: /^cloudflare:/ }, (args) => ({
      path: args.path,
      external: true
    }));

    // Bridge CJS require('fs'|'http'|'events'|...) to static ESM imports of node:* so zero dynamic require() exists in workerd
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
      contents: `import * as __mod from ${JSON.stringify(args.path)}; module.exports = __mod.default !== undefined ? __mod.default : __mod;`,
      loader: 'js'
    }));
  }
};

fs.mkdirSync(path.dirname(outFile), { recursive: true });

await esbuild.build({
  entryPoints: [path.resolve(rootDir, 'worker.ts')],
  bundle: true,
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

const builtCode = fs.readFileSync(outFile, 'utf8');
if (builtCode.includes('require_streams') || builtCode.includes('iconv-lite/lib/index')) {
  throw new Error('WORKER_BUILD_ERROR: Unexpected iconv-lite reference leaked into dist-worker/worker.mjs');
}

const kb = (Buffer.byteLength(builtCode, 'utf8') / 1024).toFixed(1);
console.log(`Built Cloudflare Worker bundle: dist-worker/worker.mjs (${kb} KiB)`);
