# Changelog — Smart-HR-Time Flow V3.0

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
