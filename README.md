# Smart-HR-Time Flow V3.3.0 Enterprise Edition

Integrated Enterprise Management System for **Lao State Enterprise Holding (LHSE / ລັດວິສາຫະກິດຖືຮຸ້ນລາວ)**.

## Architecture Summary
- **Frontend:** React 19, TypeScript, Tailwind CSS v4, Recharts, i18next (Lao primary `lo`, English `en`), Light & Dark theme, 17 Enterprise Modules, 19 HRM Submodules, and 13 RBAC Role Templates.
- **Backend API:** Node.js v22 + Express (`server.ts`, port `3000`) and Cloudflare Workers edge bridge (`worker.ts` -> `dist-worker/worker.mjs`), centralized Zod environment validation (`server/config/env.ts`), structured JSON logging (`server/logging/logger.ts`), centralized stackless `ApiError` contracts (`server/http/apiResponse.ts`), Helmet strict CSP & security headers, bounded proxy trust, explicit CORS allowlist (`403` preflight rejection), rate limiting, correlation IDs (`X-Correlation-Id`), Firebase ID token verification (JWKS + opt-in `firebase-admin/auth` revocation check), server-authoritative atomic workflow & leave commits, atomic QR/GPS attendance (`Asia/Vientiane` workDate), and pre-decompression ZIP-inspected ExcelJS parsing.
- **Persistence & Rules:** Cloud Firestore (`firestore.rules` with coupled `getAfter()` leave/QR rules and `workflow_idempotency`, validated via `@firebase/eslint-plugin-security-rules`), fail-closed `storage.rules` with separated read/write department scopes and per-domain write matrix, `firestore.indexes.json`, and `firebase.json` emulator configuration. All rules/indexes remain **staged locally and NOT live-deployed** pending explicit LHSE approval.

## Running & Testing
- Development: `npm run dev` (`tsx server.ts`)
- Production Start: `npm start` (`node --experimental-strip-types server.ts`)
- Type Check: `npm run lint` (`tsc --noEmit`)
- Rules Lint: `npm run lint:rules` (`eslint firestore.rules storage.rules`)
- Build SPA & Worker: `npm run build` (`vite build && npm run build:worker`)
- Automated Tests: `npm test` (`vitest run`)
- Strict Emulator Release Gate (Java 21 CI/Staging): `firebase emulators:exec --config firebase.emulator.json --project demo-lhse-rules --only firestore,storage "npm run test:emulator:strict"`

## V3.3.0 Enterprise Remediation Program Reports
- `V3.3_BACKUP_REPORT.md` — Verified timestamped backups & SHA-256 manifests (`backups/V3.3/PHASE_XX/`)
- `V3.3_BASELINE_AUDIT.md` — Full pre-modification baseline audit & classified findings register
- `V3.3_ARCHITECTURE_REVIEW.md` — System topology, trust boundaries & Phase 01 architecture remediation
- `V3.3_DEPENDENCY_AUDIT.md` — Dependency inventory & `bun audit` security posture
- `V3.3_PHASE_01_REPORT.md` — Phase 01 audit, test results, remaining risks & approval gate

*(Historical release documentation `V3.1_*.md`, `V3.2_*.md`, and `V3.2.1_*.md` remains preserved intact in repository root.)*
