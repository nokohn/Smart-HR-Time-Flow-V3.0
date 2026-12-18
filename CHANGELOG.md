# Changelog — Smart-HR-Time Flow (LHSE)

## [3.1.1] - 2026-12-17 — Security Hardened Release
### Security & Authentication
- Updated unknown verified Google account onboarding in `firestoreService.ts`, `auth.ts`, `SystemAdminModule.tsx`, and `firestore.rules` to auto-create read-only `'UNASSIGNED'` `EMPLOYEE_USER` profiles (`departmentScopes: []`, `canViewSensitive: false`) until assigned an official LHSE department by `SUPER_ADMIN`.
- Reduced server Firestore REST profile cache TTL to `5_000ms` and added real-time client `onSnapshot` listeners on `users/{uid}` (status/`tokenVersion`) and `user_access_logs/{sessionId}` for immediate session revocation and suspension enforcement on AI Studio Starter Tier.
- Configured explicit Helmet Content Security Policy headers in `server.ts` compatible with AI Studio iframe (`frame-ancestors`, `xFrameOptions: false`), Firebase Auth popups, Google Fonts, and Google Maps; scoped `16mb` JSON body limit exclusively to `/api/v1/imports/parse` (`2mb` default elsewhere) and added stackless `/api` error handling.
- Hardened and deployed `firestore.rules` (`isAssignedActiveUser()`, `isExecutiveUser()` inbox parity, `'UNASSIGNED'` onboarding clamp, delegation self-target block, maker-checker & terminal state locks, and numeric `leave_balances` validation) and tightened `storage.rules` with department/domain/filename allowlists and `ownerUid` metadata binding.
- Enforced `authorizeAction('CREATE')` on `/api/v1/attendance/qr-verify` and `/api/v1/attendance/gps-verify`, bumped API health version to `3.1.1`.

### Fixed
- Fixed `UnifiedPortalAndInbox.tsx` `/api/v1/workflows/transition` request payload mismatch (`module`, `recordId`, `departmentId`, `currentStatus`, `creatorUid`, `action`) and wired `LEAVE` decisions to atomic server-validated balance deduction.
- Implemented `src/utils/leaveTransaction.ts` (`approveOrRejectLeaveAtomic`) using Firestore `runTransaction` to atomically deduct `leave_balances` and update `leave_requests`, preventing overdrafts and duplicate approvals.
- Updated `AttendanceTimeModule.tsx` and `QrAttendanceKioskModal.tsx` to record `serverTimestampUtc` from verification responses and disable mutating controls for `UNASSIGNED` onboarding accounts.

## [3.1.0] - 2026-12-17
- Full V3.0 → V3.1 remediation across authentication (zero header trust), SSRF protection, anti-replay QR, 10m Vientiane HQ GPS policy, LHSE No-Overtime policy lock, server-side workflow transition engine, User Access Tracking, Security System console, System Settings, and Executive KPI reports (detailed in `V3.1_CHANGELOG.md`).

## [3.0.0] - 2026-12-03
### Added
- Full 20-phase enterprise implementation across 10 modules, 20 HRM submodules, Unified Approval Inbox, and Employee Self-Service Portal.
- Deployed hardened `firestore.rules` with default-deny baseline, department isolation, restricted field key guards, and maker-checker payroll approval enforcement.
- Built server-side ExcelJS workbook parser with Unicode NFC normalization, invisible character stripping, mandatory restricted column exclusion (`ຊາວໜຸ່ມ`, `ກຳມະບານ`, `ພັກສຳຮອງ`, `ພັກສົມບູນ`, `ຊົນເຜົ່າ`, aliases), and spreadsheet formula injection sanitizer.
- Added automated unit & security test suites (`tests/unit/enterprise.test.ts`, `tests/security/restrictedAndAuth.test.ts`).

### Fixed During Audit & Error Recovery
- Extracted RBAC matrices into `/src/types/rbac.ts` to maintain a clean client/server bundle boundary so `firebase-admin` never enters browser bundles.
- Fixed `authorizeRecord` / `authorizeDepartment` in `/server/middleware/auth.ts` so non-admin `EMPLOYEE_USER` accounts cannot access peer employee records within the same department.
- Fixed ESM relative import depths in `/server/api/v1/routes.ts` and converted server imports to `.ts` extensions so both `tsc --noEmit` and Node v22 `node server.ts` succeed cleanly.
- Added required `where('organizationId', '==', 'LHSE')` filter to the initial `organizational_units` query in `ensureUserProfileAndSeedOrg()` so Firestore security rules allow initial organization seeding for authenticated administrators.
