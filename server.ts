import 'dotenv/config';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { createServer as createViteServer } from 'vite';
import { apiV1Router } from './server/api/v1/routes.ts';

const PORT = 3000;

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  app.set('trust proxy', 1);

  const isProduction = process.env.NODE_ENV === 'production';

  // Strict security headers & CSP compatible with AI Studio iframe, Vite, Firebase Auth, Google Fonts & Maps
  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: {
          defaultSrc: ["'self'"],
          baseUri: ["'self'"],
          objectSrc: ["'none'"],
          formAction: ["'self'"],
          scriptSrc: [
            "'self'",
            ...(isProduction ? [] : ["'unsafe-inline'", "'unsafe-eval'"]),
            'https://apis.google.com',
            'https://maps.googleapis.com'
          ],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'data:', 'https://fonts.gstatic.com'],
          imgSrc: [
            "'self'",
            'data:',
            'blob:',
            'https://*.googleusercontent.com',
            'https://maps.gstatic.com',
            'https://maps.googleapis.com',
            'https://*.gstatic.com'
          ],
          connectSrc: [
            "'self'",
            'https://*.googleapis.com',
            'https://firestore.googleapis.com',
            'https://identitytoolkit.googleapis.com',
            'https://securetoken.googleapis.com',
            'https://*.firebaseio.com',
            'https://*.run.app',
            'wss://*.firebaseio.com',
            ...(isProduction ? [] : ['ws:', 'wss:'])
          ],
          frameSrc: ["'self'", 'https://*.firebaseapp.com', 'https://accounts.google.com'],
          frameAncestors: ["'self'", 'https://aistudio.google.com', 'https://*.googleusercontent.com', 'https://*.run.app']
        }
      },
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
      xFrameOptions: false,
      crossOriginEmbedderPolicy: false,
      crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' }
    })
  );

  // Strict CORS allowlist (never wildcard * on authenticated APIs)
  app.use('/api', (req, res, next) => {
    const origin = req.headers.origin;
    const allowedOrigins = [
      'http://localhost:3000',
      'http://127.0.0.1:3000',
      process.env.APP_URL
    ].filter(Boolean) as string[];

    if (origin && (allowedOrigins.includes(origin) || origin.endsWith('.run.app'))) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  // Rate limiting on /api endpoints
  const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 120,
    standardHeaders: true,
    legacyHeaders: false
  });
  app.use('/api', apiLimiter);

  // Scoped JSON payload limits: 16MB only for Excel imports, 2MB default for all other routes
  app.use('/api/v1/imports/parse', express.json({ limit: '16mb' }));
  app.use(express.json({ limit: '2mb' }));
  app.use('/api/v1', apiV1Router);

  app.use('/api', (err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const errObj = err as { status?: number; type?: string };
    const status = typeof errObj?.status === 'number' ? errObj.status : 400;
    const message =
      errObj?.type === 'entity.too.large'
        ? 'Request payload exceeds allowed size limit'
        : errObj?.type === 'entity.parse.failed'
        ? 'Malformed JSON payload'
        : 'API request error';
    res.status(status >= 400 && status < 600 ? status : 500).json({ error: message });
  });

  if (!isProduction) {
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        ws: { server: httpServer },
        hmr: hmrDisabled ? false : true,
        watch: hmrDisabled ? null : undefined
      },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Smart-HR-Time Flow V3.1.1 listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
