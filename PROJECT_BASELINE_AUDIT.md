# PROJECT BASELINE AUDIT — Smart-HR-Time Flow V3.0 → V3.1

**Organization:** Lao State Enterprise Holding (LHSE / ລັດວິສາຫະກິດຖືຮຸ້ນລາວ)  
**Baseline Version:** Smart-HR-Time Flow V3.0  
**Target Version:** Smart-HR-Time Flow V3.1  
**Audit Date:** 2026-12-17 (Asia/Vientiane)  
**Verified Backup Artifact:** `backups/v3.0-baseline-20261217/smart-hr-time-flow-v3.0-baseline.tar.gz`  
**Backup SHA-256:** `1535ef22436bcbfe118c3153c18b58d26e770044eacd4f882e1300539466bb08` (178 entries, 1.3 MB, `.env` secrets excluded)

---

## 1. Executive Baseline Verdict

| Domain | Baseline Status | Critical/High Issues | Summary |
| :--- | :---: | :---: | :--- |
| Authentication & Authorization | **FAIL** | 2 Critical, 1 High | `server/middleware/auth.ts` trusted client-supplied `x-lhse-role`, `x-lhse-dept`, and `x-lhse-status` headers; `SUPER_ADMIN` lacked `DOWNLOAD`/`APPROVE`/`VIEW_SENSITIVE` in `ROLE_ACTION_MATRIX`. |
| Gateway Device Sync Security | **FAIL** | 1 Critical | `server/api/v1/routes.ts` performed unvalidated `fetch(ep)` against arbitrary client-supplied `gatewayEndpoint` URLs without allowlist, private-IP blocking, redirect blocking, or response-size caps. |
| QR Attendance Security | **PARTIAL** | 1 High | HMAC-SHA256 verification existed, but `/api/v1/attendance/qr-verify` lacked atomic one-time nonce consumption, replay rejection, dedicated rate limiting, and audit tracking. |
| GPS Attendance Validation | **FAIL** | 1 High | `/api/v1/attendance/gps-verify` trusted client-supplied `geofenceLat`, `geofenceLon`, and `radiusMeters` (up to 5000m) instead of authoritative server-side LHSE office coordinates (`17.967233, 102.615733`) and strict geofence policy. |
| LHSE No-Overtime Policy | **FAIL** | 1 High | Active overtime menus, forms, approval inbox rows, payroll `approvedOtLak` / `overtimeMultiplier` calculation, dashboard KPI metrics, and writable `overtime_requests` Firestore rules existed across V3.0. |
| API Contract & Workflow Engine | **PARTIAL** | 4 Medium | Client/server contract mismatches on `/api/v1/schedules/calculate` vs `/attendance/schedule-calc`, `/api/v1/payroll/calculate`, `/api/v1/assets/depreciation`, and `/api/v1/fleet/check-conflict`; unified inbox lacked server-side transition guard. |
| Firestore Rules & Data Integrity | **PARTIAL** | 2 Medium | `overtime_requests` still allowed create/update; `device_sync_logs` and several collections needed tighter immutability/terminal-state checks and composite indexes in `firestore.indexes.json`. |
| Build, Lint & Unit Tests (Baseline) | **PASS** | 0 | Baseline `vite build`, `tsc --noEmit`, `eslint firestore.rules`, and `vitest run` (55/55 tests) passed prior to remediation. |

---

## 2. Verified Baseline Technology Stack (`package.json`)

- **Frontend:** React `^19.0.1`, TypeScript `^7.0.2`, Tailwind CSS `^4.3.3` (`@tailwindcss/vite`), Recharts `^3.11.3`, i18next `^27.2.10` / `react-i18next ^18.0.3`, Lucide icons `^0.546.0`, QRCode `^1.5.4`, jsQR `^1.4.0`.
- **Backend:** Node.js v22, Express `^4.21.2`, Firebase Admin SDK `^14.5.1`, Zod `^4.6.7`, Helmet `^8.3.0`, Express Rate Limit `^8.7.5`, ExcelJS `^4.4.0`.
- **Database & Auth:** Firebase `^13.4.0` (Cloud Firestore database `ai-studio-4708e5cc-40e8-4052-8fc4-ec9d528d2d10`, Firebase Authentication, `firestore.rules`, `firestore.indexes.json`).
- **Build & QA:** Vite `^8.3.0`, Vitest `^5.1.2`, ESLint `^10.16.0` + `@firebase/eslint-plugin-security-rules ^0.0.2`.

---

## 3. Baseline Findings Register (All Verified From Source)

| Finding ID | Severity | File Path | Evidence | Root Cause | Business Impact | Proposed Correction | Test Case |
| :--- | :---: | :--- | :--- | :--- | :--- | :--- | :--- |
| **AUD-001** | **CRITICAL** | `server/middleware/auth.ts:75-100`, `server.ts:37`, `src/services/firestoreService.ts:199-203` | `requestedRole = req.headers['x-lhse-role']`, `requestedDept = req.headers['x-lhse-dept']`, `status = req.headers['x-lhse-status']` | Client-supplied HTTP headers used directly to build `req.authContext` | Any authenticated employee can impersonate `HR_ADMIN`/`PAYROLL_ADMIN`, cross department boundaries, or bypass `DISABLED` status on `/api/v1/*` | Ignore all `x-lhse-*` headers; remove from CORS and client `apiFetch`; fetch authoritative `users/{uid}` profile from Cloud Firestore REST API using verified Bearer ID token; fail-closed on `DISABLED`/`SUSPENDED`/`INVITED` | `tests/security/restrictedAndAuth.test.ts`: forged header escalation & disabled account tests |
| **AUD-002** | **CRITICAL** | `server/api/v1/routes.ts:270-300` | `await fetch(ep, { method: 'GET' })` on client-supplied `gatewayEndpoint` | No allowlist, private IP block, redirect policy, or response size cap | Unauthorized internal network scanning / cloud metadata access from Express server | Add `server/security/gatewaySsrfGuard.ts` with `LHSE_GATEWAY_ALLOWLIST`, DNS + IPv4/IPv6 private/loopback/metadata blocking, `redirect: 'error'`, timeout, 1MB stream cap, and security audit logging | `tests/security/v31Remediation.test.ts`: blocks metadata IP, localhost, RFC1918, non-allowlisted hosts, and redirects |
| **AUD-003** | **HIGH** | `server/api/v1/routes.ts:110-169`, `server/services/domainEngines.ts:56-77` | `/attendance/qr-verify` checks HMAC + expiry only; no nonce registry or consumption | Stateless verification allows unlimited replays until TTL expiry | Replayed QR check-in tokens enable attendance fraud across employees or sessions | Add `server/security/qrSessionStore.ts` with 32-byte nonce, session registration, atomic one-time consumption, replay detection (`409`), dedicated QR rate limiter, and audit trail | `tests/security/v31Remediation.test.ts`: first verify succeeds, replay returns `QR_REPLAY_DETECTED` |
| **AUD-004** | **HIGH** | `server/api/v1/routes.ts:171-204`, `src/utils/geofence.ts:23-25` | `gps-verify` accepts client-supplied `geofenceLat`, `geofenceLon`, `radiusMeters` (up to 5000m) | Trusting client geofence definition instead of server-side office coordinates | Staff can pass their own coordinates as `geofenceLat`/`geofenceLon` to fake office presence | Add `server/security/gpsGeofenceGuard.ts` enforcing authoritative LHSE HQ (`17.967233, 102.615733`) with 10m strict policy option and registered LHSE sites; ignore arbitrary client fence coordinates | `tests/security/v31Remediation.test.ts`: enforces 17.967233, 102.615733 within 10m and rejects out-of-range/spoofed fence params |
| **AUD-005** | **HIGH** | `firestore.rules:522-528`, `server/services/domainEngines.ts:379-400`, `src/features/hrm/AttendanceTimeModule.tsx`, `src/features/hrm/PayrollKpiTrainingTravelModule.tsx`, `src/features/portal/UnifiedPortalAndInbox.tsx`, `src/features/dashboard/ExecutiveDashboard.tsx` | Active `overtime_requests` create/update, OT tab/forms, `approvedOtLak` / `overtimeMultiplier` payroll pay, OT approval inbox items | V3.0 implemented overtime despite LHSE No-Overtime policy | Policy breach and unauthorized overtime payroll payouts | Remove all active OT menus, forms, approval workflows, payroll OT multipliers/payouts, and dashboard OT metrics; lock `overtime_requests` in `firestore.rules` to read-only historical archive (`create/update/delete: false`) without deleting historical records | `tests/security/v31Remediation.test.ts`: verifies payroll rejects/zeroes OT pay, schedule calc decouples duration from OT pay, rules block OT writes |
| **AUD-006** | **HIGH** | `src/types/rbac.ts:59` | `SUPER_ADMIN` action list missing `SUBMIT`, `REVIEW`, `APPROVE`, `REJECT`, `DOWNLOAD`, `VIEW_SENSITIVE` | Incomplete action matrix definition | `SUPER_ADMIN` blocked (`403`) on `/api/v1/imports/synthetic-fixture` (`authorizeAction('DOWNLOAD')`) and action-gated endpoints | Grant `SUPER_ADMIN` complete governed action set while preserving maker-checker guards | `tests/security/v31Remediation.test.ts`: verifies all 13 RBAC roles & default-deny |
| **AUD-007** | **MEDIUM** | `src/features/hrm/AttendanceTimeModule.tsx:798`, `src/features/hrm/PayrollKpiTrainingTravelModule.tsx:327`, `src/features/enterprise/OpsModules.tsx:354,396` | Path `/api/v1/schedules/calculate` missing on server; request/response schema mismatches on payroll, depreciation, and fleet conflict endpoints | Frontend evolved out of sync with Express Zod schemas | Runtime `400`/`404` failures on schedule test, payroll run, asset depreciation preview, and fleet conflict checks | Align client payloads & server routes cleanly (with backward-compatible alias where helpful) and test every endpoint | `tests/security/v31Remediation.test.ts`: verifies schedule, payroll, depreciation, and fleet conflict engines |
| **AUD-008** | **MEDIUM** | `src/features/portal/UnifiedPortalAndInbox.tsx:187-196` | Direct Firestore `updateScopedDoc` without server-side transition/delegation/self-approval validation | No unified server workflow state machine | Potential state skipping, duplicate approvals, self-approval, or post-completion edits | Implement `server/services/workflowEngine.ts` + `POST /api/v1/workflows/transition` enforcing sequential/parallel states, maker-checker, terminal locks, delegation, escalation, and audit logging; wire Unified Approval Inbox | `tests/security/v31Remediation.test.ts`: tests submit/review/approve/reject/return/resubmit/cancel/delegate/escalate/complete/archive & self-approval block |
