# SOURCE CODE INVENTORY — Smart-HR-Time Flow V3.0 Baseline

**Backup Manifest Reference:** `backups/v3.0-baseline-20261217/MANIFEST.txt` (178 archived entries)  
**Archive SHA-256:** `1535ef22436bcbfe118c3153c18b58d26e770044eacd4f882e1300539466bb08`

## 1. Root Configuration & Governance Files
- `package.json` — Dependencies & scripts (`dev`, `start`, `build`, `lint`, `test`)
- `tsconfig.json`, `vite.config.ts`, `eslint.config.mjs` — Compiler, bundler, and Firestore security rules ESLint config
- `firebase-applet-config.json` — Provisioned Firebase web config (`algebraic-lambda-2szp9`, DB `ai-studio-4708e5cc-40e8-4052-8fc4-ec9d528d2d10`)
- `firebase-blueprint.json` — Firestore schema Intermediate Representation (IR)
- `firestore.rules`, `firestore.indexes.json`, `storage.rules` — Security rules & composite indexes
- `server.ts` — Express 4 + Vite 8 hybrid entry point (port 3000)
- `index.html`, `metadata.json`, `.env.example`, `security_spec.md`

## 2. Backend (`server/` & `gateway/`)
- `server/middleware/auth.ts` — Firebase ID token verification & RBAC middleware
- `server/api/v1/routes.ts` — REST API v1 routes (`/health`, `/imports/*`, `/attendance/*`, `/payroll/*`, `/organization/*`, `/kpi/*`, `/assets/*`, `/fleet/*`, `/exports/*`)
- `server/services/domainEngines.ts` — Reporting cycle check, lifecycle transitions, QR HMAC, Haversine, ZKTeco USB parser, device sync evaluator, schedule calculator, payroll engine, KPI calculator, depreciation, fleet booking conflict
- `server/services/executiveExcelExport.ts` — Executive 4-sheet ExcelJS export with Phetsarath OT styling & formula sanitization
- `server/imports/excelParser.ts` — 8-sheet LHSE workbook parser with restricted-column scrubbing
- `server/security/restrictedFilter.ts` — Lao Unicode header normalization & restricted-column exclusion
- `gateway/zkteco-k50/README.md` — On-premise ZKTeco ADMS gateway documentation

## 3. Frontend Application (`src/`)
- **Core:** `src/main.tsx`, `src/App.tsx`, `src/firebase.ts`, `src/i18n.ts`, `src/index.css`, `src/types/enterprise.ts`, `src/types/rbac.ts`, `src/repositories/interfaces.ts`, `src/services/firestoreService.ts`
- **Localization:** `src/locales/lo.json` (Lao default), `src/locales/en.json` (English secondary)
- **Layouts & UI:** `src/layouts/AppShell.tsx`, `src/layouts/DepartmentQuickSelect.tsx`, `src/components/ui/EnterpriseUI.tsx`, `DataTable.tsx`, `Overlays.tsx`, `SmartNoticeAudioSettingsPanel.tsx`, `src/components/security/ErrorBoundary.tsx`, `src/hooks/useToast.tsx`, `src/config/moduleIcons.ts`
- **Feature Modules:**
  - `src/features/auth/LoginPage.tsx`
  - `src/features/hub/UnifiedModuleHub.tsx`
  - `src/features/dashboard/ExecutiveDashboard.tsx`, `ExecutiveExportGenerator.tsx`
  - `src/features/hrm/HrmModule.tsx`, `EmployeeLifecycleModule.tsx`, `AttendanceTimeModule.tsx`, `PayrollKpiTrainingTravelModule.tsx`, `LeavePolicyMatrix.tsx`, `KpiWeightConfigModal.tsx`
  - `src/features/organization/OrganizationModule.tsx`
  - `src/features/enterprise/OpsModules.tsx` (Documents, Procurement, Contracts, Assets, Fleet)
  - `src/features/imports/DataImportCenter.tsx`
  - `src/features/reports/ReportsModule.tsx`, `DepartmentSummaryPdfModal.tsx`
  - `src/features/portal/UnifiedPortalAndInbox.tsx`
  - `src/features/admin/SystemAdminModule.tsx`
  - `src/features/audit/AuditLogModule.tsx`
- **Charts & Attendance Components (`src/components/charts/`, `src/components/attendance/`, `src/components/hrm/`):** 17 modular Recharts, Leaflet/Google Maps, QR Kiosk, Skills Matrix, and Sync Monitor components
- **Pure Domain Utilities (`src/utils/`):** 22 pure TypeScript utilities (`geofence.ts`, `qrAttendance.ts`, `kpiSparklines.ts`, `kpiLeaderboard.ts`, `kpiScorecards.ts`, `kpiTrends.ts`, `kpiWeightConfig.ts`, `kpiExport.ts`, `budgetTracking.ts`, `leaveCalendar.ts`, `leavePolicyMatrix.ts`, `leaveUtilization.ts`, `departmentalLeaveTrends.ts`, `attendanceHeatmap.ts`, `biometricSyncMonitor.ts`, `departmentScope.ts`, `departmentSummaryReport.ts`, `demographics.ts`, `executiveCsvExport.ts`, `laoLabels.ts`, `moduleHubCatalog.ts`, `orgTree.ts`, `remoteColleagueActivity.ts`, `skillsMatrix.ts`, `smartNotice.ts`)

## 4. Automated Test Suite (`tests/`)
- `tests/security/restrictedAndAuth.test.ts` (7 tests)
- `tests/unit/enterprise.test.ts` (41 tests)
- `tests/unit/executiveExcelExport.test.ts` (2 tests)
- `tests/unit/leavePolicyMatrix.test.ts` (5 tests)
