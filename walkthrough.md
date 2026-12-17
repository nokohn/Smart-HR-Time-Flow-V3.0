# Smart-HR-Time Flow V3.1 — Remediation Walkthrough

# Security Summary

During the upgrade of Smart-HR-Time Flow from V3.0 to V3.1 for Lao State Enterprise Holding (LHSE), the following security controls were engineered and verified end-to-end across the Express backend, React frontend, and Cloud Firestore Security Rules:

- **Server-Authoritative Authentication & Zero Header Trust**: Eliminated all reliance on client-spoofable headers (`x-lhse-role`, `x-lhse-dept`, `x-lhse-status`) in `server/middleware/auth.ts`. Caller identity, role template, department scopes, sensitive-data clearance, and account status (`ACTIVE`, `DISABLED`, `SUSPENDED`, `INVITED`) are resolved strictly from verified Firebase ID tokens and authoritative `users/{uid}` Firestore records. Non-active accounts are blocked immediately with HTTP `403`.
- **13-Role Default-Deny RBAC & Department Isolation**: Preserved all 13 LHSE enterprise roles (`SUPER_ADMIN` through `EMPLOYEE_USER`) and enforced `authorizeModule`, `authorizeAction`, and `authorizeDepartment` across backend operational routes and deployed `firestore.rules`.
- **Biometric Gateway SSRF Protection**: Implemented `server/security/gatewaySsrfGuard.ts` enforcing a strict `LHSE_GATEWAY_ALLOWLIST`, IPv4/IPv6 private/loopback/link-local/metadata IP rejection, DNS-rebinding validation, `redirect: 'error'`, timeout limits, a 1 MB response cap, and security audit logging.
- **QR Attendance Anti-Replay & Cryptographic Integrity**: Implemented `server/security/qrSessionStore.ts` with 32-byte cryptographic nonces, HMAC-SHA256 signatures, TTL expiration, dedicated rate limiting, atomic one-time consumption (`409 QR_REPLAY_DETECTED`), immutable Firestore `qr_sessions` transition rules, and automatic kiosk QR rotation.
- **Server-Authoritative GPS Geofence (LHSE 10m Policy)**: Implemented `server/security/gpsGeofenceGuard.ts` validating coordinates on the server against authoritative LHSE HQ coordinates (`17.967233, 102.615733`, `10m` max radius) and Hongsa (`HGS-FA`, `300m`). Client-supplied geofence coordinates/radii are ignored, and low-accuracy (`>100m`) or `(0,0)` readings are flagged suspicious.
- **LHSE No-Overtime Policy & Non-Destructive Archival**: Removed all active overtime menus, forms, approvals, notifications, reports, and payroll overtime calculations (`approvedOtLak = 0`, `overtimeMultiplier = 0`). Historical `overtime_requests` remain read-only in Firestore (`allow create, update, delete: if false`).
- **Server-Side Workflow Engine & Firestore Hardening**: Implemented `server/services/workflowEngine.ts` + `POST /api/v1/workflows/transition` covering all 11 lifecycle actions (`SUBMIT`, `REVIEW`, `APPROVE`, `REJECT`, `RETURN`, `RESUBMIT`, `CANCEL`, `DELEGATE`, `ESCALATE`, `COMPLETE`, `ARCHIVE`) with maker-checker self-approval prevention, duplicate approval blocking, parallel quorum, time-bounded delegation checks, and terminal-state locks in both Express and deployed `firestore.rules`.

## PoC Verification

All automated security, policy, build, lint, and runtime verification checks executed cleanly:

1. **Baseline Backup Verification**:
   - Archive: `backups/v3.0-baseline-20261217/smart-hr-time-flow-v3.0-baseline.tar.gz` (178 entries, `.env` secrets excluded)
   - `sha256sum -c backups/v3.0-baseline-20261217/SHA256SUMS.txt` → **OK** (`1535ef22436bcbfe118c3153c18b58d26e770044eacd4f882e1300539466bb08`)
2. **Firestore Security Rules Lint & Live Deployment**:
   - `npx eslint firestore.rules` → Exit `0` (**0 errors, 0 warnings**)
   - `DeployRules` RPC on `algebraic-lambda-2szp9` → **Succeeded**
3. **Automated Security & Unit Test Suite (`npm test`)**:
   - **5/5** test files passed, **73/73** tests passed (`tests/security/v31Remediation.test.ts`: 18/18, `tests/security/restrictedAndAuth.test.ts`: 7/7, `tests/unit/enterprise.test.ts`: 41/41, `tests/unit/leavePolicyMatrix.test.ts`: 5/5, `tests/unit/executiveExcelExport.test.ts`: 2/2).
4. **TypeScript & Production Build**:
   - `tsc --noEmit` (`lint_applet`) → **0 errors**
   - `vite build` (`compile_applet`) → **Succeeded**
5. **Live Runtime Smoke Checks (Port 3000)**:
   - `GET /api/v1/health` → `{"status":"OK","service":"smart-hr-time-flow-api","version":"3.1.0","timezone":"Asia/Vientiane","noOvertimePolicy":true}`
   - Unauthenticated `POST /api/v1/workflows/transition` → `HTTP 401`
