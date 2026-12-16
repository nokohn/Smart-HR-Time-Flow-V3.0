# Threat Model — Smart-HR-Time Flow V3.0
1. **Cross-Department Scraping / IDOR:** Mitigated via Firestore `allow get/list` department checks and `authorizeRecord` blocking non-admin peer reads.
2. **Restricted Column Leakage:** Mitigated via NFC + ZWSP normalization, allowlist-only candidate projection, and `hasNoRestrictedKeys()` database rule guard.
3. **Self-Approval of Payroll:** Enforced in both client logic and `firestore.rules` (`existing().createdBy != request.auth.uid`).
4. **Disabled User Token Reuse:** Blocked by `isActiveUser()` checking `userRecord().status == 'ACTIVE'` on every Firestore operation.
