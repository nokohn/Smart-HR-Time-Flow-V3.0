# Smart-HR-Time Flow V3.1.1 — Security Hardened Walkthrough

# Security Summary

During the upgrade of Smart-HR-Time Flow from V3.1.0 to **V3.1.1 Security Hardened** for Lao State Enterprise Holding (LHSE · ລັດວິສາຫະກິດຖືຮຸ້ນລາວ) on Firebase AI Studio Starter Tier (`algebraic-lambda-2szp9`), all remaining authentication, workflow, API header, storage, and atomic transaction gaps were resolved while preserving all bilingual Lao/English UI modules and the LHSE No-Overtime policy:

- **Read-Only Onboarding & Real-Time Revocation Without IAM**: Unknown verified Google logins auto-onboard strictly as read-only `'UNASSIGNED'` `EMPLOYEE_USER` profiles (`departmentScopes: []`, `canViewSensitive: false`) across `src/services/firestoreService.ts`, `server/middleware/auth.ts`, `src/features/admin/SystemAdminModule.tsx`, and `firestore.rules`. Server Firestore REST profile caching was tightened to `5,000 ms`, paired with real-time client `onSnapshot` listeners in `src/App.tsx` on `users/{uid}` (account status & `tokenVersion`) and `user_access_logs/{sessionId}` for instant suspension and session revocation.
- **Hardened Firestore Rules & Department-Scoped Storage Rules**: Updated and deployed `firestore.rules` with `isAssignedActiveUser()`, `isExecutiveUser()` inbox parity, `'UNASSIGNED'` onboarding clamps on self-creation, delegation self-target guards (`delegatorUid != delegateUid`), maker-checker & terminal state locks, and numeric `leave_balances` bounds. Hardened `storage.rules` to restrict reads/writes to `/lhse/{departmentId}/{domain}/{fileName}` with official department/domain allowlists, safe filenames, allowed MIME/10 MB upload limits, and strict `ownerUid`/`departmentId` metadata bindings.
- **Strict Content Security Policy & Scoped API Protections**: Enabled explicit Helmet CSP headers in `server.ts` compatible with AI Studio preview (`frame-ancestors`, `xFrameOptions: false`), Firebase Auth popups, Google Fonts, and Google Maps; narrowed the `16 MB` JSON parser limit strictly to `/api/v1/imports/parse` (`2 MB` global default); added stackless `/api` error handling; and enforced `authorizeAction('CREATE')` on `/api/v1/attendance/qr-verify` and `/api/v1/attendance/gps-verify`.
- **Unified Approval Inbox Fix & Atomic Leave Transactions**: Fixed `src/features/portal/UnifiedPortalAndInbox.tsx` to send the exact Zod schema (`module`, `recordId`, `departmentId`, `currentStatus`, `creatorUid`, `action`) to `/api/v1/workflows/transition` and routed `LEAVE` decisions in both Unified Inbox and `AttendanceTimeModule.tsx` through `src/utils/leaveTransaction.ts` (`approveOrRejectLeaveAtomic`), executing a server workflow check followed by an atomic Firestore `runTransaction` deducting `leave_balances` and updating `leave_requests`. Attendance verification flows now propagate `serverTimestampUtc` and disable mutating controls for `'UNASSIGNED'` users.

## PoC Verification

All automated security, regression, typecheck, lint, build, and runtime smoke checks executed and passed after the final code modifications:

1. **Firestore Security Rules Lint & Live Deployment**:
   - `npx eslint firestore.rules` → Exit `0` (**0 errors, 0 warnings**)
   - `rpc_action` (`fax.DeployRules` on `algebraic-lambda-2szp9`) → **Succeeded**
2. **Automated Security & Unit Test Suite (`npm test`)**:
   - **7/7** test files passed, **86/86** tests passed (`tests/security/v31Remediation.test.ts`: 22/22, `tests/security/restrictedAndAuth.test.ts`: 7/7, `tests/unit/enterprise.test.ts`: 41/41, `tests/unit/leavePolicyMatrix.test.ts`: 5/5, `tests/unit/governanceModules.test.ts`: 5/5, `tests/unit/kpiReportAnalytics.test.ts`: 4/4, `tests/unit/executiveExcelExport.test.ts`: 2/2).
3. **TypeScript & Production Bundle Verification**:
   - `npx tsc --noEmit` (`lint_applet`) → **0 errors**
   - `vite build` (`compile_applet`) → **Succeeded** (`2,826` modules transformed; `dist/index.html` verified free of inline scripts)
4. **Live Server Runtime & Header Smoke Checks (`127.0.0.1:3000`)**:
   - `GET /api/v1/health` → `{"status":"OK","service":"smart-hr-time-flow-api","version":"3.1.1","timezone":"Asia/Vientiane","noOvertimePolicy":true}`
   - Unauthenticated `POST /api/v1/workflows/transition` → `HTTP 401`
   - `GET /` response headers confirmed active `Content-Security-Policy` (`frame-ancestors 'self' https://aistudio.google.com https://*.googleusercontent.com https://*.run.app`), `Cross-Origin-Opener-Policy: same-origin-allow-popups`, `Referrer-Policy: strict-origin-when-cross-origin`, and no blocking `X-Frame-Options: SAMEORIGIN`.
5. **Release Status**:
   - Marked **Staging Ready — Pending Staging UAT Sign-Off** (`DEPLOYMENT_GUIDE.md` & `KNOWN_ISSUES.md`).
