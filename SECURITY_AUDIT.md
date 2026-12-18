# SMART-HR-TIME FLOW V3.1.1 — CONSOLIDATED SECURITY AUDIT REPORT

**Organization:** Lao State Enterprise Holding (LHSE · ລັດວິສາຫະກິດຖືຮຸ້ນລາວ)
**Target Version:** V3.1.1 Security Hardened
**Firebase Project:** `algebraic-lambda-2szp9` (Google AI Studio Starter Tier — No IAM Control)
**Firestore Database:** `ai-studio-4708e5cc-40e8-4052-8fc4-ec9d528d2d10`
**Audit Baseline Reference:** `SECURITY_FINDINGS.md`, `V3.1_SECURITY_AUDIT.md`, `V3.1.1_SECURITY_REVIEW.md`
**Verification Date:** 2026-12-17
**Release Gate:** Staging Ready — Pending Staging UAT Sign-Off

---

## 1. V3.1.1 Remediation & Hardening Matrix

| Finding ID | Severity | Vulnerability / Defect | V3.1.1 Remediation & File Evidence | Verification | Status |
|---|---|---|---|---|---|
| **V311-001** | **CRITICAL** | Unified Approvals Inbox sent `{ entityType, entityId, createdBy }` failing `/api/v1/workflows/transition` (`400`), and bypassed atomic leave deduction | Updated `UnifiedPortalAndInbox.tsx` via `buildWorkflowTransitionPayload()` (`module`, `recordId`, `departmentId`, `currentStatus`, `creatorUid`, `action`) and routed `LEAVE` through `approveOrRejectLeaveAtomic()`. Passed `leaveTypes`/`leaveBalances` from `App.tsx`. | `v31Remediation.test.ts` Section 8 + `tsc --noEmit` | **PASS** |
| **V311-002** | **HIGH** | Sequential non-atomic `leave_balances` + `leave_requests` writes lacked server workflow gate and risked overdraft/race conditions | Implemented `src/utils/leaveTransaction.ts` (`approveOrRejectLeaveAtomic` + `computeAtomicLeaveBalanceUpdate`) executing server `/api/v1/workflows/transition` validation followed by Firestore `runTransaction` (read-before-write, terminal check, overdraft prevention, `createdAt`/`createdBy` rules compliance). | `v31Remediation.test.ts` Section 8 (atomic & overdraft tests) | **PASS** |
| **V311-003** | **HIGH** | Unknown verified logins defaulted to `ADM-FIN`; active browser sessions lacked real-time suspension/revocation enforcement | Onboarded unknown non-bootstrap verified accounts as read-only `'UNASSIGNED'` `EMPLOYEE_USER` (`departmentScopes: []`, `canViewSensitive: false`) across `auth.ts`, `firestoreService.ts`, and `firestore.rules`; added `SystemAdminModule.tsx` assignment restoration; reduced REST cache TTL to `5_000ms`; added real-time `onSnapshot` listeners in `App.tsx` on `users/{uid}` (`status` & `tokenVersion`) and `user_access_logs/{sessionId}`. | `v31Remediation.test.ts` Section 8 + `tsc --noEmit` | **PASS** |
| **V311-004** | **HIGH** | Helmet CSP was disabled (`contentSecurityPolicy: false`) and global `express.json({ limit: '16mb' })` applied to all routes | Configured explicit Helmet CSP (`default-src 'self'`, strict `script-src`, Google Fonts/Maps, Firebase Auth, `frame-ancestors`, `xFrameOptions: false`) in `server.ts`; capped global JSON to `2mb`, scoping `16mb` only to `/api/v1/imports/parse`; added stackless `/api` error handler. | Live HTTP header check + `v31Remediation.test.ts` | **PASS** |
| **V311-005** | **HIGH** | Broad `storage.rules` allowed cross-department reads/overwrites without owner binding or domain/filename constraints | Hardened `storage.rules` to `/lhse/{departmentId}/{domain}/{fileName}` with official department allowlist (`ADM-FIN\|B-PLAN\|FLY-ASH\|DEV\|AUDIT\|BOD`), domain allowlist, safe filename pattern, `< 10MB` allowed MIME types, strict `ownerUid` & `departmentId` metadata binding, and owner/bootstrap-only update/delete. | `storage.rules` inspection + test assertions | **PASS** (CLI deploy required) |
| **V311-006** | **MEDIUM** | Firestore rules gaps for `'UNASSIGNED'` blocking, maker-checker, terminal locks, numeric bounds, and `EXECUTIVE_USER` inbox parity | Hardened and deployed `firestore.rules` with `isAssignedActiveUser()`, `isExecutiveUser()`, `departmentId == 'UNASSIGNED'` onboarding clamp, `delegatorUid != delegateUid`, maker-checker `existing().createdBy != request.auth.uid`, immutable metadata, and `leave_balances` numeric bounds. | `npx eslint firestore.rules` (`0` errors) + live `DeployRules` RPC | **PASS** |
| **V311-007** | **LOW** | Missing `authorizeAction('CREATE')` on `/attendance/qr-verify` & `/attendance/gps-verify`; `serverTimestampUtc` propagation; dependency advisories | Added `authorizeAction('CREATE')` to both endpoints in `server/api/v1/routes.ts`; updated `AttendanceTimeModule.tsx` and `QrAttendanceKioskModal.tsx` to use server UTC timestamps and UI `UNASSIGNED` guards; ran `bun audit`. | `v31Remediation.test.ts` + `bun audit` | **PASS** (5 upstream advisories documented in `KNOWN_ISSUES.md`) |

---

## 2. Preserved V3.1 Security Controls (`SEC-001` through `SEC-010`)

All baseline V3.1 controls documented in `V3.1_SECURITY_AUDIT.md` remain active and verified:
- **Zero Header Trust (`SEC-001`, `SEC-002`)**: Spoofed `x-lhse-role`, `x-lhse-dept`, `x-lhse-status` headers are ignored and logged; `DISABLED`, `SUSPENDED`, and `INVITED` accounts are rejected (`403`).
- **Biometric Gateway SSRF Guard (`SEC-003`)**: Allowlist-only (`LHSE_GATEWAY_ALLOWLIST`), private/loopback/metadata IP blocking, DNS rebinding protection, `redirect: 'error'`, and 1 MB size cap.
- **QR & GPS Anti-Spoof / Anti-Replay (`SEC-004`, `SEC-005`)**: 32-byte HMAC-SHA256 nonces, one-time consumption (`409`), server-authoritative `VTE-HQ` (`17.967233, 102.615733`, `10m`) and `HGS-FA` coordinates.
- **LHSE No-Overtime Policy (`SEC-007`)**: Zero active overtime UI/routes, `approvedOtLak == 0` / `overtimeMultiplier == 0` enforced in domain engine, API, and `firestore.rules` (read-only historical `overtime_requests`).
- **Starter Tier Architecture Compliance**: Authentication uses `adminAuth.verifyIdToken(idToken)` + caller-authenticated Firestore REST lookups (`users/{uid}`) + client real-time `onSnapshot` listeners without IAM-restricted Admin SDK calls.
