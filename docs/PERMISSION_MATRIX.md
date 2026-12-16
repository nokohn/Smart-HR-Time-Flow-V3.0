# RBAC Permission Matrix
Source of truth: `/src/types/rbac.ts` and `/firestore.rules`.
13 Role Templates: `SUPER_ADMIN`, `HR_ADMIN`, `DEPARTMENT_ADMIN`, `PAYROLL_ADMIN`, `DOCUMENT_ADMIN`, `PROCUREMENT_ADMIN`, `CONTRACT_ADMIN`, `ASSET_ADMIN`, `FLEET_ADMIN`, `FINANCE_REVIEWER`, `EXECUTIVE_USER`, `AUDITOR`, `EMPLOYEE_USER`.
Salary & payslip fields require `VIEW_SENSITIVE` (granted only to `SUPER_ADMIN`, `HR_ADMIN`, `PAYROLL_ADMIN`, `FINANCE_REVIEWER`) or strict self-record ownership (`linkedUserId == request.auth.uid`).
