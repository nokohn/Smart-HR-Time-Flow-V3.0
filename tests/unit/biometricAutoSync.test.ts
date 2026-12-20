import { describe, expect, it } from 'vitest';
import {
  buildFingerprintPunchIdempotencyKey,
  computeDeviceAutoSyncTiming,
  computeFailureBackoffMs,
  formatAutoSyncCountdown,
  isDeviceEligibleForAutoSync,
  parseSyncScheduleMinutes
} from '../../src/utils/biometricAutoSync';
import { getLhseLogoSvgString } from '../../src/utils/lhseLogoSvg';
import type { AttendanceDeviceRecord } from '../../src/types/enterprise';

const baseDevice: AttendanceDeviceRecord = {
  id: 'dev-zk-fp-01',
  organizationId: 'LHSE',
  departmentId: 'ADM-FIN',
  deviceIdentifier: 'ZK-FP-LHSE-01',
  model: 'ZKTeco K50',
  modality: 'FINGERPRINT',
  gatewayEndpoint: 'https://zk.lhse.la/attlog',
  protocol: 'ADMS Push / LAN Gateway (TCP 4370)',
  connectionStatus: 'ONLINE',
  syncSchedule: 'Every 5m',
  autoSyncEnabled: true,
  createdAt: '2026-12-19T00:00:00.000Z',
  createdBy: 'uid-admin',
  version: 1
};

describe('Fingerprint Scanner Automatic Synchronization Engine', () => {
  it('parses English and Lao sync schedule intervals accurately', () => {
    expect(parseSyncScheduleMinutes('Every 1m')).toBe(1);
    expect(parseSyncScheduleMinutes('Every 5m')).toBe(5);
    expect(parseSyncScheduleMinutes('Every 15m')).toBe(15);
    expect(parseSyncScheduleMinutes('Every 60m')).toBe(60);
    expect(parseSyncScheduleMinutes('Every 2h')).toBe(120);
    expect(parseSyncScheduleMinutes('ທຸກໆ 15 ນາທີ')).toBe(15);
    expect(parseSyncScheduleMinutes('ທຸກ 1 ຊົ່ວໂມງ')).toBe(60);
    expect(parseSyncScheduleMinutes('Manual')).toBeNull();
    expect(parseSyncScheduleMinutes('Not configured')).toBeNull();
    expect(parseSyncScheduleMinutes('ຊິງຄ໌ດ້ວຍມື')).toBeNull();
    expect(parseSyncScheduleMinutes('')).toBeNull();
  });

  it('determines device eligibility strictly from ONLINE status, autoSyncEnabled, and schedule', () => {
    expect(isDeviceEligibleForAutoSync(baseDevice)).toBe(true);
    expect(isDeviceEligibleForAutoSync({ ...baseDevice, autoSyncEnabled: false })).toBe(false);
    expect(isDeviceEligibleForAutoSync({ ...baseDevice, connectionStatus: 'DISCONNECTED' })).toBe(false);
    expect(isDeviceEligibleForAutoSync({ ...baseDevice, connectionStatus: 'NOT_CONFIGURED' })).toBe(false);
    expect(isDeviceEligibleForAutoSync({ ...baseDevice, syncSchedule: 'Manual' })).toBe(false);
  });

  it('computes immediate due state, remaining countdown, and exponential failure backoff', () => {
    const now = Date.parse('2026-12-19T08:10:00.000Z');

    // Never synced -> due immediately
    const initial = computeDeviceAutoSyncTiming(baseDevice, now);
    expect(initial.eligible).toBe(true);
    expect(initial.dueNow).toBe(true);
    expect(initial.remainingMs).toBe(0);

    // Synced 2 minutes ago on a 5-minute schedule -> 3 minutes remaining
    const recent = computeDeviceAutoSyncTiming(
      { ...baseDevice, lastSyncAt: '2026-12-19T08:08:00.000Z' },
      now
    );
    expect(recent.dueNow).toBe(false);
    expect(recent.remainingMs).toBe(3 * 60_000);

    // Consecutive failures increase backoff up to 30m cap
    expect(computeFailureBackoffMs(0, 5)).toBe(0);
    expect(computeFailureBackoffMs(1, 5)).toBe(5 * 60_000);
    expect(computeFailureBackoffMs(2, 5)).toBe(10 * 60_000);
    expect(computeFailureBackoffMs(6, 5)).toBe(30 * 60_000);

    // Cooldown override defers execution
    const cooled = computeDeviceAutoSyncTiming(baseDevice, now, {
      cooldownUntilMs: now + 600_000
    });
    expect(cooled.dueNow).toBe(false);
    expect(cooled.remainingMs).toBe(600_000);
  });

  it('formats countdown timers and deterministic idempotency keys', () => {
    expect(formatAutoSyncCountdown(185_000, 'en')).toBe('03:05');
    expect(formatAutoSyncCountdown(3_900_000, 'lo')).toBe('1h 05m');
    expect(formatAutoSyncCountdown(50_000, 'lo', true)).toBe('ກຳລັງຊິງຄ໌...');
    expect(formatAutoSyncCountdown(50_000, 'en', true)).toBe('Syncing...');

    expect(
      buildFingerprintPunchIdempotencyKey('101', '2026-12-19', 'CHECK_IN', '2026-12-19T01:00:00.000Z')
    ).toBe('101_2026-12-19_CHECK_IN_2026-12-19T01:00:00.000Z');
  });
});

describe('Official LHSE Brand Logo SVG Generator', () => {
  it('generates emblem and lockup SVGs with official Lao & English identity', () => {
    const emblem = getLhseLogoSvgString({ sizePx: 64, idPrefix: 'testEmb' });
    expect(emblem).toContain('width="64" height="64"');
    expect(emblem).toContain('ລັດວິສາຫະກິດຖືຮຸ້ນລາວ');
    expect(emblem).toContain('LAO HOLDING STATE ENTERPRISE');
    expect(emblem).toContain('LAO STATE ENTERPRISE HOLDING');
    expect(emblem).toContain('testEmb_ringRed');
    expect(emblem).toContain('>ຮ<');

    const lockup = getLhseLogoSvgString({ sizePx: 100, includeLockup: true, idPrefix: 'testLock' });
    expect(lockup).toContain('viewBox="0 0 400 496"');
    expect(lockup).toContain('LAO HOLDING STATE ENTERPRISE</text>');
  });
});
