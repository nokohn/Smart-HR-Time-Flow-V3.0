# SMART-HR-TIME FLOW V3.1.1 — KNOWN ISSUES & RESIDUAL LIMITATIONS

**Release:** V3.1.1 Security Hardened  
**Date:** 2026-12-17  
**Baseline Reference:** `V3.1_KNOWN_ISSUES.md`

---

## 1. Environment, Architectural & Operational Limitations

| ID | Category | Description | Mitigation / Recommended Action | Status |
|---|---|---|---|---|
| **KI-001** | Scaling (QR Store) | `server/security/qrSessionStore.ts` maintains the atomic one-time consumption registry in Node process memory (`Map`), complemented by Firestore `qr_sessions` one-way transition rules (`ACTIVE -> CONSUMED \| EXPIRED`). In a single container instance this is strictly atomic; multi-replica horizontal scaling does not share in-memory nonces. | Run single replica or back `verifyAndConsumeQrSession` with a Firestore transaction on `qr_sessions/{id}` before scaling beyond 1 Express instance. | **PARTIAL** |
| **KI-002** | Testing (Emulator) | Firebase Local Emulator Suite is not installed in the Google AI Studio sandbox container, so interactive local rules-unit-testing could not run inside the sandbox. | Validated via `@firebase/eslint-plugin-security-rules` (`0` errors), live `DeployRules` compilation on `algebraic-lambda-2szp9`, and static/unit test assertions in `tests/security/v31Remediation.test.ts`. Execute `firebase emulators:exec` in staging CI before production cutover. | **NOT_TESTED** |
| **KI-003** | Hardware (ZKTeco) | No physical ZKTeco fingerprint/face terminal is attached to the sandbox network. | Verified SSRF allowlist/private-IP/redirect/size-cap guards and `attlog.dat` USB/buffered parser via Vitest. Keep devices in `NOT_CONFIGURED` until UAT on LHSE LAN. | **NOT_TESTED** |
| **KI-004** | Firestore Indexes & Storage Rules | AI Studio `DeployRules` RPC deploys `firestore.rules` only; `firestore.indexes.json` and hardened `storage.rules` require Firebase CLI deployment. | Run `firebase deploy --only firestore:indexes,storage --project algebraic-lambda-2szp9` during staging/production cutover. | **NEEDS_APPROVAL** |
| **KI-005** | Dependencies | `bun audit` reported 5 transitive upstream advisories inside `firebase`/`firebase-admin` (`@grpc/grpc-js` `GHSA-m9gg-hp2v-232j`, `GHSA-f596-whhp-79r4`) and `exceljs` (`glob` `GHSA-c6wh-w8c3-cv3g`, `unzipper` `GHSA-2756-j7rr-9464`, `uuid` `GHSA-w5hq-g745-h8pq`). | Mitigated by avoiding Admin SDK gRPC paths in favor of caller-authenticated Firestore REST lookups, parsing uploaded `.xlsx` workbooks strictly from in-memory `Buffer` with scoped payload limits (`/api/v1/imports/parse`), and enforcing Zod validation. Upgrade upstream libraries when non-breaking releases publish. | **PARTIAL** |
| **KI-006** | Security Audit Ring Buffer | `server/security/securityAuditTrail.ts` retains the last 500 backend security events in process memory; business compliance logs persist in Firestore `audit_logs`. | Forward structured backend logs to Google Cloud Logging / SIEM during production hosting. | **PARTIAL** |
| **KI-007** | Starter Tier Storage Rules Constraint | On Firebase Starter Tier without cross-service IAM claims, `storage.rules` validates verified email, official department/domain allowlists, safe filenames, allowed MIME/size caps (`< 10MB`), and immutable `ownerUid`/`departmentId` metadata bindings without querying Firestore `users/{uid}`. | Upgrade to Blaze / Cloud IAM custom claims if server-minted per-user department claims are required in `storage.rules`. | **ACCEPTED_RISK** |
