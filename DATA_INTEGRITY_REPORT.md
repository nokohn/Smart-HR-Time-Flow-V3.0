# DATA INTEGRITY REPORT — Smart-HR-Time Flow V3.0 → V3.1

**Database:** Cloud Firestore (`ai-studio-4708e5cc-40e8-4052-8fc4-ec9d528d2d10`)  
**Policy:** Non-destructive remediation — zero historical records deleted.

## 1. Collection-by-Collection Integrity Assessment

| Collection | Status | Key Integrity Controls & V3.1 Hardening |
| :--- | :---: | :--- |
| `users` | **PASS** | Strict `hasAll`/`hasOnly` keys, `uid == userId`, self-escalation blocked, immutable `createdAt`/`uid`, `delete: if false`. Server API now reads `users/{uid}` as single source of truth. |
| `employees` | **PASS** | `hasNoRestrictedKeys` blocks mandatory Lao restricted fields (`ຊາວໜຸ່ມ`, `ກຳມະບານ`, `ພັກສຳຮອງ`, `ພັກສົມບູນ`, `ຊົນເຜົ່າ`, `ສາສະໜາ`, etc.); department isolation enforced; `employeeCode`/`organizationId`/`createdAt` immutable; soft-archive only (`delete: if false`). |
| `attendance_events` | **PASS** | Deterministic idempotency key (`employeeId_workDate_sourceMethod`), append-only (`update, delete: if false`), `createdBy == request.auth.uid`. |
| `qr_sessions` | **HARDENED** | Server-side atomic nonce consumption in `server/security/qrSessionStore.ts` + Firestore record immutability (`createdAt`, `nonce`, `signature` locked). |
| `overtime_requests` | **HARDENED (ARCHIVED)** | Historical documents preserved read-only (`allow get, list` scoped by department/owner); **all new writes blocked** (`allow create, update, delete: if false;`) per LHSE No-Overtime Policy. |
| `leave_requests` & `leave_balances` | **HARDENED** | Immutable `createdAt`/`createdBy`, maker-checker approval (`existing().createdBy != request.auth.uid`), terminal-state lock on `APPROVED`/`CANCELLED`/`REJECTED` (except governed cancellation/return-to-work transition), `delete: if false`. |
| `payroll_policies` & `payroll_records` | **HARDENED** | `approvedOtLak` forced to `0` (`== 0` enforced in server engine & Firestore rules for new payroll records); maker-checker enforced; `LOCKED`/`PAID` terminal states immutable; strict `isPayrollAuthorized()` / `linkedUserId` isolation. |
| `documents`, `purchase_requests`, `contracts`, `assets`, `vehicles`, `vehicle_bookings` | **HARDENED** | Immutable `organizationId`/`createdAt`/`createdBy`, terminal-state protection (`ARCHIVED`/`CLOSED`/`CANCELLED`/`DISPOSED`), strict department isolation, `delete: if false`. |
| `audit_logs` | **PASS** | Append-only (`update, delete: if false`), `actorUid == request.auth.uid`, restricted to `SUPER_ADMIN`, `HR_ADMIN`, and `AUDITOR`; zero passwords/tokens logged. |
| `import_jobs` & `import_jobs/{jobId}/rows` | **PASS** | Master Gate parent `exists()` check on subcollection rows, `hasNoRestrictedKeys`, restricted strictly to `HR_ADMIN`/`SUPER_ADMIN`. |

## 2. Composite Indexes (`firestore.indexes.json`)
Baseline had only 3 composite indexes (`employees`, `attendance_events`, `audit_logs`). V3.1 adds composite indexes for:
- `leave_requests` (`departmentId` ASC, `status` ASC, `createdAt` DESC)
- `payroll_records` (`departmentId` ASC, `periodCode` DESC, `createdAt` DESC)
- `documents` (`departmentId` ASC, `status` ASC, `createdAt` DESC)
- `purchase_requests` (`departmentId` ASC, `status` ASC, `createdAt` DESC)
- `contracts` (`departmentId` ASC, `status` ASC, `expiryDate` ASC)
- `vehicle_bookings` (`vehicleId` ASC, `status` ASC, `startDate` ASC)
- `notifications` (`recipientUid` ASC, `isRead` ASC, `createdAt` DESC)
- `device_sync_logs` (`deviceId` ASC, `startedAt` DESC)
