# Smart-HR-Time Flow V3.2.0 — Security & Production-Readiness Walkthrough

# Security Summary

During the controlled upgrade of Smart-HR-Time Flow from V3.1.1 to **V3.2.0** for Lao State Enterprise Holding (LHSE · ລັດວິສາຫະກິດຖືຮຸ້ນລາວ), all 8 critical, high, and medium architectural security gaps (`V32-001` through `V32-008`) were remediated without recreating the application or altering LHSE's 17 enterprise modules, 13 RBAC role templates, Lao/English bilingual UI, No-Overtime policy, or 96 employee records:

- **Server-Authoritative Workflows & Atomic Commits (`V32-001`)**: Added `server/services/workflowRecordLoader.ts` so `POST /api/v1/workflows/transition` and `POST /api/v1/workflows/commit` fetch authoritative record state and active delegations directly from Firestore instead of trusting client payloads. Client payload mismatches return HTTP `409 CLIENT_PAYLOAD_MISMATCH`, stale versions return `409 VERSION_CONFLICT`, and commits apply `updateTime` preconditions with atomic `audit_logs` recording.
- **Fail-Closed Authentication, Onboarding Isolation & Clean Logout (`V32-003`, `V32-007`)**: Refactored `server/middleware/auth.ts` to use a discriminated `ProfileLookupResult` (`FOUND` | `CONFIRMED_NOT_FOUND` | `UNAVAILABLE` | `FORBIDDEN` | `INVALID`) that fails closed with HTTP `503`/`403` on backend errors, disables production bootstrap admin unless `LHSE_ALLOW_BOOTSTRAP_ADMIN=true` and `404` is confirmed, and guards test hooks against production invocation. Restricted `UNASSIGNED` users to `['hub', 'portal']`, gated 15 org-wide Firestore directories behind `isAssignedActiveUser()`, added `clearAllEnterpriseState()` on logout/suspension/revocation in `src/App.tsx`, and added honest Firestore connection classification (`HEALTHY` | `ACCESS_DENIED` | `NOT_CONFIGURED` | `UNAVAILABLE`) with email PII stripped from logs.
- **Fail-Closed Storage Rules & Hardened Firestore Rules (`V32-002`, `V32-004`)**: Rewrote `storage.rules` to require verified active custom claims (`lhseStatus == 'ACTIVE'`, valid role, assigned department), disabled directory listing and metadata overwrites, and removed legacy `resource == null`, missing-metadata, and hardcoded email bypasses. Extended `firestore.rules` with `isValidLeaveRequest`, `isValidLeaveBalance` (accounting invariant `opening + accrued - used == remaining` and `version` increment), `isValidAttendanceEvent`, `isValidQrSession`, and department immutability. Both rule files and 3 new composite indexes (`firestore.indexes.json`) remain **staged locally and NOT live-deployed** pending explicit LHSE approval.
- **Atomic Leave & KPI Check-In Transactions (`V32-004`)**: Added `resolveLeaveYearStrict()` in `src/utils/leaveTransaction.ts` to reject cross-year leave spans (`LEAVE_CROSS_YEAR_POLICY_REQUIRED`), enforced balance invariants, version guards, maker-checker checks, and moved `audit_logs` inside Firestore `runTransaction` for both Leave (`leaveTransaction.ts`) and KPI Check-Ins (`kpiCheckins.ts`), paired with `busyItemIds` double-submit locking in `UnifiedPortalAndInbox.tsx`.
- **Durable QR Attendance Replay Defense, Strict CORS/CSP & Hardened Excel Parsing (`V32-005`, `V32-006`, `V32-008`)**: Enforced `QR_SESSION_SECRET >= 32` chars in production (`503` fail-closed), added Firestore-backed `qr_sessions` consumption surviving restarts with department/shared `VTE-HQ` kiosk eligibility (`server/security/qrSessionStore.ts`), removed `*.run.app` wildcards from CORS and production CSP (`403 CORS_ORIGIN_DENIED` on disallowed `OPTIONS`), switched `npm start` to `node --experimental-strip-types server.ts`, added `/api/v1/ready`, JSON `404`, and `X-Correlation-Id`, and hardened `server/imports/excelParser.ts` with column/cell/timeout bounds and formula-injection neutralization.

## PoC Verification

All automated security, regression, static lint, typecheck, production build, and live production server smoke checks executed and passed on `2026-12-18 (UTC)`:

1. **Firestore Security Rules Static Lint**:
   - `npx eslint firestore.rules` -> Exit `0` (**0 errors, 0 warnings**).
2. **TypeScript Compilation**:
   - `npm run lint` (`tsc --noEmit`) -> Exit `0` (**0 errors**).
3. **Automated Security & Unit Suite (`npm test`)**:
   - **114 passed | 0 failed | 1 skipped** across 12 files in `12.81s`, including **15/15** V3.2 security hardening proofs (`tests/security/v32SecurityHardening.test.ts`) and **4/4** full **13-role RBAC matrix**, anti-header-spoofing, `SUSPENDED`/`INVITED` denial, Executive Excel formula-injection sanitization & payroll redaction, and bilingual Lao/English coverage proofs (`tests/security/rbac13RolesMatrix.test.ts`).
4. **Production Frontend Build**:
   - `npm run build` (`vite build`) -> Exit `0` (`2.84s`, 2,832 modules transformed).
5. **Live Production Server Smoke Test (`NODE_ENV=production PORT=3199 node --experimental-strip-types server.ts`)**:
   - `GET /api/v1/health` -> HTTP `200` (`version: "3.2.0"`, `noOvertimePolicy: true`)
   - `GET /api/v1/ready` -> HTTP `200` (`status: "READY"`)
   - `GET /api/unknown` -> HTTP `404` JSON (`code: "NOT_FOUND"` + `X-Correlation-Id`)
   - `OPTIONS /api/v1/health` (`Origin: https://evil.run.app`) -> HTTP `403` (`code: "CORS_ORIGIN_DENIED"`)
   - `GET /` -> HTTP `200` `text/html`
6. **Honest `BLOCKED / NOT_TESTED` Disclosure**:
   - **Firestore Local Emulator Suite** (`tests/security/firestoreRules.emulator.test.ts`): `BLOCKED` (`java: not found` in container; must execute in Java 17+ CI/staging).
   - **Storage Custom Claims & Emulator**: `NOT_TESTED` (Starter Tier lacks IAM `setCustomUserClaims`; `storage.rules` fails closed by design).
   - **Physical ZKTeco K50 Device Sync**: `NOT_TESTED` (no physical hardware in container).
   - **Live Firebase Rules/Indexes Deployment**: **HOLD — AWAITING EXPLICIT LHSE APPROVAL**.
