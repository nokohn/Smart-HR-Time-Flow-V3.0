# SMART-HR-TIME FLOW V3.1.1 — DEPLOYMENT & ROLLBACK GUIDE

**Target Stack:** Node.js 22 · Express 4 · React 19 (Vite 8) · Cloud Firestore (`ai-studio-4708e5cc-40e8-4052-8fc4-ec9d528d2d10`) · Firebase Auth (`algebraic-lambda-2szp9`, Starter Tier)  
**Release Gate Status:** **Staging Ready — Pending Staging UAT Sign-Off**

---

## 1. Required Environment Variables

Configure via your hosting secret manager (never commit `.env` to version control; reference `.env.example`):

- `APP_URL`: Public HTTPS origin of the application (e.g., Cloud Run / AI Studio preview URL).
- `QR_SESSION_SECRET`: Cryptographically random 32+ byte secret for HMAC-SHA256 QR attendance signing.
- `LHSE_GATEWAY_ALLOWLIST`: Comma-separated list of trusted on-premise ZKTeco gateway `host:port` endpoints (leave empty `""` to keep SSRF fail-closed mode enabled).
- `VITE_GOOGLE_MAPS_API_KEY`: Client-side Google Maps JavaScript API key for Live Office Geofence map.
- `GEMINI_API_KEY`: Optional server-side Gemini API secret.
- `PORT`: `3000` (required for AI Studio / Cloud Run preview).

---

## 2. Pre-Deployment Verification Commands

```bash
npm install
npx eslint firestore.rules
npm run lint
npm test
npm run build
```

Verified V3.1.1 baselines:
- `npx eslint firestore.rules` → Exit `0` (`0` errors, `0` warnings)
- `npm run lint` (`tsc --noEmit`) → Exit `0` (`0` errors)
- `npm test` → **7 passed (7)** test files, **86 passed (86)** assertions
- `npm run build` → `dist/` compiled cleanly without inline scripts in `dist/index.html`

---

## 3. Firebase Rules, Storage Rules & Indexes Deployment

1. **Firestore Security Rules** (deployed in AI Studio via `DeployRules` RPC):
   ```bash
   firebase deploy --only firestore:rules --project algebraic-lambda-2szp9
   ```
2. **Storage Security Rules & Composite Indexes** (must be run via Firebase CLI during staging/production cutover):
   ```bash
   firebase deploy --only storage,firestore:indexes --project algebraic-lambda-2szp9
   ```

---

## 4. Application Startup & Live Smoke Verification

```bash
npm start
# Or in AI Studio: managed dev/prod process listens on 0.0.0.0:3000
```

Verify live API & strict security headers:
```bash
curl -s http://127.0.0.1:3000/api/v1/health
# Expect: {"status":"OK","service":"smart-hr-time-flow-api","version":"3.1.1","timezone":"Asia/Vientiane","noOvertimePolicy":true,...}

curl -s -o /dev/null -w "%{http_code}\n" -X POST -H "Content-Type: application/json" -d '{}' http://127.0.0.1:3000/api/v1/workflows/transition
# Expect: 401

curl -sI http://127.0.0.1:3000/ | grep -i content-security-policy
# Expect: Content-Security-Policy header with frame-ancestors 'self' https://aistudio.google.com https://*.googleusercontent.com https://*.run.app
```

---

## 5. Staging UAT Acceptance Checklist (Required Before Production Ready)

1. Sign in with `nokohn@gmail.com` (`SUPER_ADMIN`) and test onboarding a new non-bootstrap verified Google user: verify auto-creation as read-only `'UNASSIGNED'` `EMPLOYEE_USER`, blocked approvals/attendance submission, and immediate unlock once `SUPER_ADMIN` assigns an LHSE department in System Admin.
2. Verify real-time session revocation in `User Access Tracking` (`REVOKED` status locks active browser tab immediately).
3. Test Unified Approvals Inbox + Leave atomic transaction (approval deducts `leave_balances`, overdraft returns `INSUFFICIENT_LEAVE_BALANCE`, self-approval is rejected).
4. Verify Vientiane HQ GPS (`17.967233, 102.615733`, `10m`) and dynamic QR Kiosk single-use rotation.

---

## 6. Rollback Guide

**Baseline Archive:** `backups/v3.0-baseline-20261217/smart-hr-time-flow-v3.0-baseline.tar.gz`  
**SHA-256 Checksum:** `1535ef22436bcbfe118c3153c18b58d26e770044eacd4f882e1300539466bb08`

1. Verify archive integrity first:
   ```bash
   sha256sum -c backups/v3.0-baseline-20261217/SHA256SUMS.txt
   # Must output: OK
   ```
2. Restore baseline files cleanly without overwriting `.env` or `backups/`:
   ```bash
   tar -xzf backups/v3.0-baseline-20261217/smart-hr-time-flow-v3.0-baseline.tar.gz -C .
   npm install && npm run lint && npm test && npm run build
   ```
3. Restart the server (`npm start` or AI Studio `restart_dev_server`) and confirm `GET /api/v1/health`. Note that V3.1/V3.1.1 Firestore changes are non-destructive; retain hardened `firestore.rules` unless explicitly instructed by LHSE security leadership.
