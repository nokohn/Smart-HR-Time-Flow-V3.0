# ZKTeco K50 Integration Guide
- **Current Hardware Status:** `NOT_CONFIGURED` until physical device gateway verification at LHSE HQ.
- **Supported Attendance Methods Today:** Web Check-In/Out, Signed Dynamic QR (`/api/v1/attendance/qr-sessions`), Single-shot GPS Geofence (`/api/v1/attendance/gps-verify`), and ZKTeco USB offline `.dat/.txt` log upload (`/api/v1/attendance/usb-parse`).
- **On-Premise Gateway (`gateway/zkteco-k50/README.md`):** Configure LAN terminal IP/port, verify push/pull sync against staging, then update `devices/zkteco-k50-hq` status in System Administration.
