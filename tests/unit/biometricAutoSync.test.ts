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
import {
  buildK50DiagnosticCommand,
  buildLocalBridgeEndpoint,
  buildWindowsK50BridgeScript,
  isLocalBridgeUrl,
  isValidBridgeLoopbackPort,
  isValidIpv4Address,
  isValidTcpPort,
  sanitizeAllowedOrigin,
  sanitizeDeviceIdentifier
} from '../../src/utils/zktecoLanBridge';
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

describe('ZKTeco K50 Office PC Local LAN Bridge Utilities', () => {
  it('validates IPv4 addresses, TCP ports, loopback bridge URLs, and blocks injection payloads', () => {
    expect(isValidIpv4Address('192.168.1.201')).toBe(true);
    expect(isValidIpv4Address('10.0.0.55')).toBe(true);
    expect(isValidIpv4Address('192.168.1.999')).toBe(false);
    expect(isValidIpv4Address('192.168.1.1; calc.exe')).toBe(false);
    expect(isValidIpv4Address('192.168.01.1')).toBe(false);

    expect(isValidTcpPort(4370)).toBe(true);
    expect(isValidTcpPort(0)).toBe(false);
    expect(isValidTcpPort(70000)).toBe(false);
    expect(isValidBridgeLoopbackPort(4371)).toBe(true);
    expect(isValidBridgeLoopbackPort(80)).toBe(false);

    expect(isLocalBridgeUrl('http://127.0.0.1:4371/attlog')).toBe(true);
    expect(isLocalBridgeUrl('http://localhost:4371/health')).toBe(true);
    expect(isLocalBridgeUrl('http://192.168.1.201:4370/attlog')).toBe(false);
    expect(isLocalBridgeUrl('https://zk-gateway.lhse.la/attlog')).toBe(false);
    expect(isLocalBridgeUrl('http://169.254.169.254:4371/latest')).toBe(false);

    expect(sanitizeDeviceIdentifier('ZK-K50; whoami "test"')).toBe('ZK-K50-whoami-test-');
    expect(sanitizeAllowedOrigin('https://hr.lhse.la/some/path?x=1')).toBe('https://hr.lhse.la');
    expect(sanitizeAllowedOrigin('http://evil.example.com')).toBe('http://localhost:3000');
    expect(buildLocalBridgeEndpoint(4371)).toBe('http://127.0.0.1:4371/attlog');
    expect(buildK50DiagnosticCommand('192.168.1.201', 4370)).toBe(
      'ping 192.168.1.201; Test-NetConnection -ComputerName 192.168.1.201 -Port 4370'
    );
    expect(buildK50DiagnosticCommand('192.168.1.201; calc', 4370)).toBe('');
  });

  it('generates a strictly loopback-bound Windows PowerShell K50 bridge script without wildcards or secrets', () => {
    const ps1 = buildWindowsK50BridgeScript({
      ip: '192.168.1.201',
      port: 4370,
      bridgePort: 4371,
      deviceIdentifier: 'ZK-K50-LHSE-01',
      allowedOrigin: 'https://ais-dev.example.run.app/dashboard'
    });

    expect(ps1).toContain('$K50Ip         = "192.168.1.201"');
    expect(ps1).toContain('$K50Port       = 4370');
    expect(ps1).toContain('$BridgePort    = 4371');
    expect(ps1).toContain('$AllowedOrigin = "https://ais-dev.example.run.app"');
    expect(ps1).toContain('http://127.0.0.1:$BridgePort/');
    expect(ps1).toContain('Access-Control-Allow-Private-Network');
    expect(ps1).not.toContain('Access-Control-Allow-Origin"] = "*"');
    expect(ps1).toContain('"$pinRaw`t$ts`t0`t$punchState"');
    expect(ps1).toContain('($pull.Lines -join "`n")');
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
