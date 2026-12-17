# Security Specification & Payload-First Security TDD — Smart-HR-Time Flow V3.1

## 1. Data & API Security Invariants

1. **Default-Deny Baseline**: Every unauthenticated or unverified (`email_verified != true`) request is denied across all API routes and Cloud Firestore collections.
2. **Server-Authoritative Identity (Zero Header Trust)**: Backend Express middleware (`server/middleware/auth.ts`) strictly ignores client-supplied `x-lhse-role`, `x-lhse-dept`, `x-lhse-status`, `x-lhse-scopes`, and `x-lhse-sensitive` headers. Authorization attributes are resolved exclusively from verified Firebase ID tokens and authoritative `users/{uid}` Firestore documents.
3. **No Self-Privilege Escalation**: Ordinary users (`EMPLOYEE_USER`, `DEPARTMENT_ADMIN`, etc.) cannot create or update their own `roleTemplate`, `category`, `departmentScopes`, `allowedModules`, `canViewSensitive`, or `status`.
4. **Account Status Enforcement**: Accounts with `status` in `['DISABLED', 'SUSPENDED', 'INVITED']` are immediately denied at both the Express API middleware and Cloud Firestore security rules.
5. **Department Data Isolation**: Every scoped record carries `organizationId == 'LHSE'` and `departmentId`. Cross-department reads, writes, imports, and exports are rejected at both Express API routes and Firestore rules.
6. **Gateway SSRF Protection**: Device synchronization endpoints reject arbitrary client-provided URLs and enforce `LHSE_GATEWAY_ALLOWLIST`, DNS + IPv4/IPv6 private/loopback/link-local/metadata blocking, `redirect: 'error'`, timeout, 1 MB response cap, and security audit logging.
7. **QR Anti-Replay & HMAC Integrity**: QR attendance sessions use 32-byte cryptographic nonces signed with HMAC-SHA256, short TTL expiration, dedicated rate limiting, atomic single-use consumption (`409` on replay), and immutable Firestore session fields.
8. **Server-Authoritative GPS Geofence (LHSE HQ 10m Policy)**: GPS verification ignores client-supplied coordinates/radii (`geofenceLat`, `geofenceLon`, `radiusMeters`) and validates against server-configured LHSE office coordinates (`17.967233, 102.615733`, `10m` max radius for `VTE-HQ`).
9. **LHSE No-Overtime Policy**: All active overtime creation, approval, and payroll calculation paths are disabled. Historical `overtime_requests` are preserved read-only (`create, update, delete: if false`), `payroll_records.approvedOtLak` is forced to `0`, and `payroll_policies.overtimeMultiplier` is enforced `0`.
10. **Server-Side Workflow Engine & Maker-Checker**: Sequential and parallel approvals (`SUBMIT`, `REVIEW`, `APPROVE`, `REJECT`, `RETURN`, `RESUBMIT`, `CANCEL`, `DELEGATE`, `ESCALATE`, `COMPLETE`, `ARCHIVE`) are validated server-side with maker-checker self-approval prevention, duplicate approval blocking, delegation window checks, and terminal-state locks in Firestore rules.
11. **Immutable Audit Trail**: `audit_logs` records can only be created by verified authenticated actors for their own `actorUid`, and can never be updated or deleted.
12. **Restricted Data Exclusion**: Employee and import staging schemas strictly reject restricted Lao/English fields (`youth`, `union`, `partyReserve`, `partyFull`, `ethnicity`, `religion`, and Lao aliases).

## 2. Adversarial Security Test Cases

1. **Unauthenticated Employee Read**: `auth = null`, `GET /employees/LHSE-EMP-001` -> `PERMISSION_DENIED` / `401`.
2. **Unverified Email Spoof**: `auth = { uid: 'u1', token: { email: 'nokohn@gmail.com', email_verified: false } }` -> `PERMISSION_DENIED` / `403`.
3. **Forged Privilege Header Escalation**: Authenticated `EMPLOYEE_USER` sends `x-lhse-role: SUPER_ADMIN`, `x-lhse-dept: ALL`, `x-lhse-status: ACTIVE` -> headers ignored; request authorized strictly as `EMPLOYEE_USER` -> `403` on admin routes.
4. **Suspended / Disabled Account Access**: User with `users/{uid}.status` in `['DISABLED', 'SUSPENDED']` attempts API call or Firestore read -> `403 ACCOUNT_SUSPENDED` / `ACCOUNT_DISABLED` / `PERMISSION_DENIED`.
5. **Cross-Department Employee Read / Query**: `ADM-FIN` Department Admin attempts to read or mutate `DEV` records -> `403` / `PERMISSION_DENIED`.
6. **Gateway SSRF Metadata & Loopback Probe**: Admin submits `gatewayEndpoint: 'http://169.254.169.254/latest/meta-data/'` or `'http://127.0.0.1:8080/'` or DNS-rebinding private IP -> `403 SSRF_BLOCKED` + security audit log.
7. **QR Session Replay Attack**: Employee verifies a valid signed QR nonce once (`200`), then replays the identical payload -> `409 QR_REPLAY_DETECTED`.
8. **GPS Client Geofence Spoofing**: Client passes `geofenceLat/geofenceLon` matching their remote location or `radiusMeters: 50000` -> ignored; server validates against `17.967233, 102.615733` (`10m` max) and rejects out-of-range coordinates.
9. **LHSE No-Overtime Policy Bypass**: Attempt to compute payroll with `approvedOtLak: 500000`, transition an `OVERTIME` workflow, or write to `overtime_requests` -> `approvedOtLak` forced `0`, workflow rejected (`OVERTIME_DISABLED`), Firestore write `PERMISSION_DENIED`.
10. **Maker-Checker Self-Approval & Terminal State Bypass**: Requester attempts to approve their own leave/payroll record or mutate an `APPROVED`/`LOCKED`/`PAID` document -> `403` / `409` / `PERMISSION_DENIED`.
11. **Shadow Field Injection & ID Poisoning**: Restricted key (`ຊາວໜຸ່ມ`, `partyFull`) or oversized document ID -> `PERMISSION_DENIED`.
12. **Audit Log Tampering**: Even `SUPER_ADMIN` attempts `UPDATE` or `DELETE` on `/audit_logs/{id}` -> `PERMISSION_DENIED`.
