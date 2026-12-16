# Backup & Restore Runbook
1. **Export:** `gcloud firestore export gs://<LHSE_BACKUP_BUCKET>/$(date +%Y%m%d-%H%M%S) --database=ai-studio-4708e5cc-40e8-4052-8fc4-ec9d528d2d10`
2. **Restore Test (Staging):** `gcloud firestore import gs://<LHSE_BACKUP_BUCKET>/<TIMESTAMP> --database=<STAGING_DB>`
3. **Verification:** Reconcile employee, payroll policy, document registration, and asset counts after restore and record sign-off in checklist item #18 (`chk_backup`).
