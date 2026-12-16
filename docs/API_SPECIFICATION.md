# API v1 Specification (`/api/v1/*`)
All endpoints (except `/api/v1/health`) require `Authorization: Bearer <Firebase_ID_Token>` (`email_verified == true`).
- `GET /api/v1/health`: Service health metadata.
- `POST /api/v1/imports/parse`: Multipart/base64 `.xlsx` upload scrubbed server-side (`restrictedFilter.ts`).
- `GET /api/v1/imports/synthetic-fixture`: Generates 8-sheet synthetic test workbook for QA.
- `POST /api/v1/attendance/qr-sessions` & `POST /api/v1/attendance/qr-verify`: HMAC-SHA256 dynamic QR issuance and verification.
- `POST /api/v1/attendance/gps-verify`: One-shot Haversine geofence verification.
- `POST /api/v1/attendance/usb-parse`: ZKTeco `.dat/.txt/.csv` offline attendance parser.
- `POST /api/v1/schedules/calculate`: Reproducible shift & overnight attendance calculator.
- `POST /api/v1/payroll/calculate`: Decimal-safe LAK payroll calculator.
- `POST /api/v1/org/check-cycle`: Reporting relationship cycle detector.
- `POST /api/v1/kpi/calculate`: Weighted KPI 100% validator.
- `POST /api/v1/assets/depreciation`: Straight-line depreciation calculator.
- `POST /api/v1/fleet/check-conflict`: Vehicle overlap & capacity guard.
