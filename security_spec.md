# Security Specification & Payload-First Security TDD — Smart-HR-Time Flow V3.0

## 1. Data Invariants

1. **Default-Deny Baseline**: Every unauthenticated or unverified (`email_verified != true`) request is denied across all collections.
2. **No Self-Privilege Escalation**: Ordinary users (`EMPLOYEE_USER`, `DEPARTMENT_ADMIN`, etc.) cannot create or update their own `roleTemplate`, `category`, `departmentScopes`, `allowedModules`, or `admins/{uid}` marker.
3. **Department Data Isolation**: Every scoped record carries `organizationId` and `departmentId`. A `DEPARTMENT_ADMIN` or `EMPLOYEE_USER` in `ADM-FIN` cannot read or mutate records belonging to `BIZ-PLAN`, `FLY-ASH`, `DEV`, `AUDIT`, or `BOD`.
4. **Immutable Audit Trail**: `audit_logs` records can be created by verified authenticated actors for their own `actorUid`, and can never be updated or deleted by any client.
5. **Restricted Data Exclusion**: Employee and import staging schemas strictly reject any restricted field (`youth`, `union`, `partyReserve`, `partyFull`, `ethnicity`, `religion`, or Lao aliases).
6. **Parent-Child Integrity (`import_jobs/{jobId}/rows/{rowId}`)**: Staging rows cannot exist without an existing parent `import_jobs/{jobId}` document, and inherit authorization from the parent job.
7. **Account Disablement**: Disabled accounts (`status == 'DISABLED'` in `users/{uid}`) lose access immediately at the rules gate.

## 2. The "Dirty Dozen" Adversarial Payloads

1. **Unauthenticated Employee Read**: `auth = null`, `GET /employees/LHSE-EMP-001` -> `PERMISSION_DENIED`.
2. **Unverified Email Spoof**: `auth = { uid: 'u1', token: { email: 'nokohn@gmail.com', email_verified: false } }`, `GET /users/u1` -> `PERMISSION_DENIED`.
3. **Self-Role Escalation on Create**: `EMPLOYEE_USER` attempts `CREATE /users/u_self` with `roleTemplate: 'SUPER_ADMIN'` -> `PERMISSION_DENIED`.
4. **Self-Role Escalation on Update**: `DEPARTMENT_ADMIN` attempts `UPDATE /users/u_self` changing `roleTemplate` or `departmentScopes` -> `PERMISSION_DENIED`.
5. **Cross-Department Employee Read**: `ADM-FIN` Department Admin attempts `GET /employees/emp-biz-01` (`departmentId: 'BIZ-PLAN'`) -> `PERMISSION_DENIED`.
6. **Cross-Department Query Scraping**: `ADM-FIN` Department Admin attempts `LIST /employees` without `where('departmentId', '==', 'ADM-FIN')` -> `PERMISSION_DENIED`.
7. **Shadow Field Injection on Employee Create**: `HR_ADMIN` attempts `CREATE /employees/emp-99` containing ghost field `restrictedUnion: 'YES'` or `isSuperAdmin: true` -> `PERMISSION_DENIED`.
8. **ID Poisoning (1.5KB Document ID)**: Authenticated admin attempts `CREATE /organizational_units/<200-char-junk-id>` -> `PERMISSION_DENIED`.
9. **Audit Log Tampering**: Even `SUPER_ADMIN` attempts `UPDATE /audit_logs/log-1` or `DELETE /audit_logs/log-1` -> `PERMISSION_DENIED`.
10. **Disabled User Access**: User with `users/{uid}.status == 'DISABLED'` attempts `GET /organizational_units/ADM-FIN` -> `PERMISSION_DENIED`.
11. **Orphaned Import Staging Row**: Admin attempts `CREATE /import_jobs/nonexistent-job/rows/row-1` -> `PERMISSION_DENIED`.
12. **Terminal State Bypass**: Non-admin user attempts `UPDATE /import_jobs/job-1` when `status == 'COMPLETED'` -> `PERMISSION_DENIED`.
