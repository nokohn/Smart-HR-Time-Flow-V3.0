# Smart-HR-Time Flow V3.2.0 Enterprise Edition

Integrated Enterprise Management System for **Lao State Enterprise Holding (LHSE / ລັດວິສາຫະກິດຖືຮຸ້ນລາວ)**.

## Architecture Summary
- **Frontend:** React 19, TypeScript, Tailwind CSS v4, Recharts, i18next (Lao primary `lo`, English `en`), Light & Dark theme, 17 Enterprise Modules, 19 HRM Submodules, and 13 RBAC Role Templates.
- **Backend API:** Node.js v22 + Express (`server.ts`, port `3000`), Helmet strict CSP & security headers, bounded proxy trust, explicit CORS allowlist (`403` preflight rejection), rate limiting, correlation IDs (`X-Correlation-Id`), Firebase ID token verification (`firebase-admin/auth`), server-authoritative Firestore workflow verification & commits, durable QR replay protection, Zod request validation, and ExcelJS zero-formula / formula-injection-scrubbed parsing.
- **Persistence & Rules:** Cloud Firestore (`firestore.rules` validated via `@firebase/eslint-plugin-security-rules`), fail-closed `storage.rules`, and `firestore.indexes.json` (V3.2.0 updates staged locally pending LHSE deployment approval).

## Running & Testing
- Development: `npm run dev` (`tsx server.ts`)
- Production Start: `npm start` (`node --experimental-strip-types server.ts`)
- Type Check: `npm run lint` (`tsc --noEmit`)
- Rules Lint: `npx eslint firestore.rules`
- Build SPA: `npm run build` (`vite build`)
- Automated Tests: `npm test` (`vitest run`)
- Firestore Emulator Tests (Java 17+ CI/Staging): `firebase emulators:exec --only firestore "npm run test:emulator"`

## V3.2.0 Documentation & Audit Reports
- `V3.2_FINAL_AUDIT_REPORT.md` — Executive security & engineering audit verdict
- `V3.2_CHANGELOG.md` — Detailed V3.1.1 -> V3.2.0 changes
- `V3.2_SECURITY_AUDIT.md` — Finding-by-finding remediation (`V32-001`..`V32-008`)
- `V3.2_ROUTE_PERMISSION_MATRIX.md` — API & RBAC permission matrix
- `V3.2_DATA_MODEL.md` — Firestore collections, invariants, and indexes
- `V3.2_TEST_RESULTS.md` — Executed test & production smoke verification evidence
- `V3.2_RELEASE_CHECKLIST.md` — Release gates (`PASS` / `BLOCKED` / `NOT_TESTED` / `HOLD`)
- `V3.2_MIGRATION_PLAN.md` — Safe staged cutover plan
- `V3.2_DEPLOYMENT_GUIDE.md` — Environment variables, production runtime, and gated Firebase deployment
- `V3.2_ROLLBACK_GUIDE.md` — Rapid rollback & SHA-256 baseline verification
- `V3.2_KNOWN_ISSUES.md` — Known environment limits & transitive advisories
- `V3.2_UAT_CHECKLIST_LO.md` — Lao-language Staging UAT sign-off checklist
