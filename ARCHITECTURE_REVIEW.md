# ARCHITECTURE REVIEW — Smart-HR-Time Flow V3.0 → V3.1

**Organization:** Lao State Enterprise Holding (LHSE / ລັດວິສາຫະກິດຖືຮຸ້ນລາວ)

## 1. Preserved Target Architecture
Per remediation governance, the existing production stack is preserved without disruptive platform rewrites:
- **SPA Frontend:** React 19 + TypeScript + Tailwind CSS v4 + Recharts + i18next (`lo` default, `en` secondary).
- **Backend API Server:** Express 4 on Node.js 22 (`server.ts`, port `3000`) with Helmet, `express-rate-limit`, Zod validation, and Vite 8 middleware in development.
- **Database & Identity:** Cloud Firestore (`ai-studio-4708e5cc-40e8-4052-8fc4-ec9d528d2d10`) + Firebase Authentication (Google Sign-In / verified email accounts) + `firestore.rules` + `firestore.indexes.json`.

## 2. Trust Boundary Analysis & V3.1 Architectural Upgrades

### 2.1 Zero-Trust Server Profile Resolution (Starter-Tier & Enterprise Compatible)
- **V3.0 Flaw:** `server/middleware/auth.ts` verified the Firebase ID token via `firebase-admin/auth` (`verifyIdToken`), which needs no IAM, but then accepted client headers `x-lhse-role`, `x-lhse-dept`, and `x-lhse-status` as role/scope assertions.
- **V3.1 Architecture:** After `verifyIdToken(idToken)` succeeds, the server resolves the caller's authoritative `users/{uid}` document directly from Cloud Firestore REST API using the caller's own verified Bearer ID token (`https://firestore.googleapis.com/v1/projects/{projectId}/databases/{databaseId}/documents/users/{uid}`). Because `firestore.rules` permits `request.auth.uid == userId` to read their own profile while blocking self-escalation of `roleTemplate`, `departmentId`, `departmentScopes`, `canViewSensitive`, and `status`, this guarantees:
  1. Zero trust in client HTTP headers (`x-lhse-*` stripped completely).
  2. Works reliably on both Google-hosted Starter Tier projects (no service-account IAM needed) and user-owned GCP projects.
  3. Immediate server-side enforcement of `DISABLED`, `SUSPENDED`, or `INVITED` account states.

### 2.2 Dedicated Server Security Guards (`server/security/`)
- `server/security/gatewaySsrfGuard.ts`: Enforces strict hostname allowlist (`LHSE_GATEWAY_ALLOWLIST`), DNS/IP private/loopback/metadata blocking, zero redirects, timeout, and 1MB streaming response cap on biometric gateway syncs.
- `server/security/qrSessionStore.ts`: Atomic server-side QR session registry with 32-byte nonces, HMAC-SHA256 verification, TTL expiry, one-time consumption, replay detection (`409`), and per-endpoint rate limiting.
- `server/security/gpsGeofenceGuard.ts`: Server-authoritative LHSE office coordinate registry anchored to Vientiane HQ (`17.967233, 102.615733`) with configurable 10-meter strict policy enforcement and zero trust in client-supplied geofence targets.
- `server/services/workflowEngine.ts`: Deterministic server-side approval state machine validating sequential/parallel transitions, maker-checker isolation, role/department authorization, delegation, escalation, and terminal-state locking.

### 2.3 Policy & Compliance Boundaries
- **LHSE No-Overtime Policy:** All overtime workflows, UI menus, approval queues, and payroll OT multipliers/payouts are removed from active V3.1 operations, while historical `overtime_requests` documents remain preserved read-only in Firestore for audit continuity.
- **AI Governance:** No automated AI mutations of official HR, payroll, leave, or permission records exist; all consequential decisions require authenticated human approval.
- **Dependency Posture (`bun audit`):** Baseline `bun audit` identified transitive advisories inside `firebase` (`@grpc/grpc-js`) and `exceljs` (`unzipper`, `glob`, `uuid`). Workbook parsing mitigates zip-slip risk via in-memory Buffer parsing (zero filesystem extraction), 10MB file size cap, PKZIP magic validation, max 25 sheets, max 3000 rows/sheet, and formula neutralization.
