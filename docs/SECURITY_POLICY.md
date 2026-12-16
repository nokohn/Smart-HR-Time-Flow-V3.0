# Security Policy & Threat Model Summary
- **Default-Deny Firestore Rules:** Root match denies all reads/writes (`allow read, write: if false`).
- **Restricted Data Scrubbing:** Server-side exclusion (`MANDATORY_EXCLUSION`, `PRIVACY_SAFEGUARD_DEFAULT`, `PENDING_HR_POLICY`, `UNKNOWN_COLUMN`) enforced before preview and reinforced by `hasNoRestrictedKeys()` in `firestore.rules`.
- **CSV Formula Injection Mitigation:** Leading `=`, `+`, `-`, `@`, `\t`, `\r` characters escaped with `'`.
- **Threat Mitigations (`/docs/THREAT_MODEL.md` merged reference):** Covers broken access control (IDOR/BOLA), privilege escalation (`roleTemplate` locked in Firestore create/update), formula injection, replay QR tokens (nonce + 3m TTL + HMAC), and maker-checker payroll bypass.
