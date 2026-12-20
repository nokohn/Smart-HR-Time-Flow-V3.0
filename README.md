# Smart-HR-Time Flow V3.2.1 Enterprise Edition

Integrated Enterprise Management System for **Lao State Enterprise Holding (LHSE / ລັດວິສາຫະກິດຖືຮຸ້ນລາວ)**.

## Architecture Summary
- **Frontend:** React 19, TypeScript, Tailwind CSS v4, Recharts, i18next (Lao primary `lo`, English `en`), Light & Dark theme, 17 Enterprise Modules, 19 HRM Submodules, and 13 RBAC Role Templates.
- **Backend API:** Node.js v22 + Express (`server.ts`, port `3000`), Helmet strict CSP & security headers, bounded proxy trust, explicit CORS allowlist (`403` preflight rejection), rate limiting, correlation IDs (`X-Correlation-Id`), Firebase ID token verification (`firebase-admin/auth`, mutation cache bypass, opt-in revocation check), zero hardcoded bootstrap admin emails, server-authoritative atomic workflow & leave commits, atomic QR/GPS attendance (`Asia/Vientiane` workDate) with fail-closed production QR persistence, Zod request validation, and pre-decompression ZIP-inspected ExcelJS parsing.
- **Persistence & Rules:** Cloud Firestore (`firestore.rules` with coupled `getAfter()` leave/QR rules and `workflow_idempotency`, validated via `@firebase/eslint-plugin-security-rules`), fail-closed `storage.rules` with separated read/write department scopes and per-domain write matrix, `firestore.indexes.json`, and `firebase.json` emulator configuration. All rules/indexes remain **staged locally and NOT live-deployed** pending explicit LHSE approval.

## Running & Testing
- Development: `npm run dev` (`tsx server.ts`)
- Production Start: `npm start` (`node --experimental-strip-types server.ts`)
- Type Check: `npm run lint` (`tsc --noEmit`)
- Rules Lint: `npx eslint firestore.rules`
- Build SPA: `npm run build` (`vite build`)
- Automated Tests: `npm test` (`vitest run`)
- Strict Emulator Release Gate (Java 17+ CI/Staging): `firebase emulators:exec --only firestore,storage "npm run test:emulator:strict"`

## V3.2.1 Security Integrity & Release Gate Reports
- `V3.2.1_FINAL_REPORT.md` — Executive summary & honest release verdict (`NOT READY FOR PRODUCTION` until Java 17+ CI emulator gate, LHSE rules approval, and UAT sign-off)
- `V3.2.1_CHANGELOG.md` — Complete V3.2.0 -> V3.2.1 remediation changelog
- `V3.2.1_SECURITY_FINDINGS.md` — Finding-by-finding remediation register (`V321-001`..`V321-011`)
- `V3.2.1_ROUTE_PERMISSION_MATRIX.md` — API routes, RBAC/scope guards, and Storage write matrix
- `V3.2.1_TEST_RESULTS.md` — Exact executed verification results & `BLOCKED / NOT_TESTED` disclosure
- `V3.2.1_RELEASE_CHECKLIST.md` — Release gates (`PASS` / `BLOCKED` / `NOT_TESTED` / `HOLD`)
- `V3.2.1_MIGRATION_AND_ROLLBACK.md` — Out-of-band `SUPER_ADMIN` bootstrap, staged cutover & rollback plan
- `V3.2.1_UAT_CHECKLIST_LO.md` — Lao-language Staging UAT sign-off checklist

*(Historical V3.2.0 reports remain preserved in repository root as `V3.2_*.md`.)*
