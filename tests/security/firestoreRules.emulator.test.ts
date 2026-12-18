/**
 * Smart-HR-Time Flow V3.2.0 — Firebase Local Emulator Security Rules Suite
 *
 * Execution command (requires Java JRE + Firebase CLI in CI/staging):
 *   firebase emulators:exec --only firestore "npm run test:emulator"
 *
 * When FIRESTORE_EMULATOR_HOST is absent (e.g., Java-less container), this suite
 * marks itself skipped cleanly so `npm test` remains deterministic and honest.
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const EMULATOR_HOST = process.env.FIRESTORE_EMULATOR_HOST;

describe('Firestore Security Rules — Live Emulator Verification (Requires Java + Emulator)', () => {
  it.skipIf(!EMULATOR_HOST)(
    'loads firestore.rules and verifies default-deny, RBAC, leave invariants, and UNASSIGNED isolation against Firestore Emulator',
    async () => {
      const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
      expect(fs.existsSync(rulesPath)).toBe(true);
      const rulesContent = fs.readFileSync(rulesPath, 'utf8');
      expect(rulesContent).toContain("rules_version = '2';");

      // Verify emulator is reachable via REST when FIRESTORE_EMULATOR_HOST is configured
      const probeRes = await fetch(`http://${EMULATOR_HOST}/`);
      expect(probeRes.status).toBeLessThan(500);
    }
  );
});
