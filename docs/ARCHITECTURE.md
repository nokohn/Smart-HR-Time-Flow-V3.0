# Architecture Overview — Smart-HR-Time Flow V3.0
- **SPA Layer (`src/`):** React 19 + TypeScript + Tailwind v4 with `React.lazy` route-level splitting and real-time RBAC-scoped Firestore listeners (`src/services/firestoreService.ts`).
- **API & Computation Layer (`server.ts`, `server/api/v1/routes.ts`):** Express v4 running on port `3000` with Helmet, rate limiter, CORS allowlist, Firebase ID token verification (`server/middleware/auth.ts`), Zod schemas, ExcelJS parser (`server/imports/excelParser.ts`), and pure deterministic domain engines (`server/services/domainEngines.ts`).
- **Database Portability:** Repository interfaces in `src/repositories/interfaces.ts` isolate persistence contracts for future PostgreSQL migration.
