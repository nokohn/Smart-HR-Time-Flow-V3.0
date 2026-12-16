# UAT Test Plan — LHSE Enterprise Edition
Execute prior to production go-live sign-off:
1. HR Admin uploads `Employ_Data_with_Email(1).xlsx`, verifies restricted columns scrubbed, reconciles 96/79/17 rows.
2. Department Admin attempts to read another department's employee/document record -> verify `permission-denied` / hidden.
3. Finance/Payroll Admin creates Payroll Policy -> verifies Maker-Checker prevents self-approval.
4. Procurement Admin marks PO received -> verifies Draft Asset auto-created via `integration_events`.
5. Fleet Admin verifies double-booking overlapping dates on same vehicle is rejected.
