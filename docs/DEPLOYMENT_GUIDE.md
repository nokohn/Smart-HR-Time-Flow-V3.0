# Deployment Guide
1. Run `npm run lint` (`tsc --noEmit`), `npm test` (`vitest run`), and `npm run build` (`vite build`).
2. Validate and deploy `firestore.rules` cleanly (`npx eslint firestore.rules`).
3. Set `NODE_ENV=production` and `APP_URL=<HTTPS_ORIGIN>` on runtime host; start via `npm run start` (`node server.ts` on port `3000`).
4. Confirm `/api/v1/health` returns `200 OK` and unauthenticated `/api/v1/imports/parse` returns `401`.
