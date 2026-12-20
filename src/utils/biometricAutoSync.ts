import type {
  AttendanceDeviceRecord,
  BiometricModality,
  LanguageCode
} from '../types/enterprise';

export interface AutoSyncScheduleOption {
  value: string;
  minutes: number | null;
  labelLo: string;
  labelEn: string;
}

export const AUTO_SYNC_SCHEDULE_OPTIONS: AutoSyncScheduleOption[] = [
  { value: 'Every 1m', minutes: 1, labelLo: 'ອັດຕະໂນມັດ ທຸກໆ 1 ນາທີ', labelEn: 'Auto · Every 1 min' },
  { value: 'Every 5m', minutes: 5, labelLo: 'ອັດຕະໂນມັດ ທຸກໆ 5 ນາທີ', labelEn: 'Auto · Every 5 mins' },
  { value: 'Every 15m', minutes: 15, labelLo: 'ອັດຕະໂນມັດ ທຸກໆ 15 ນາທີ', labelEn: 'Auto · Every 15 mins' },
  { value: 'Every 30m', minutes: 30, labelLo: 'ອັດຕະໂນມັດ ທຸກໆ 30 ນາທີ', labelEn: 'Auto · Every 30 mins' },
  { value: 'Every 60m', minutes: 60, labelLo: 'ອັດຕະໂນມັດ ທຸກໆ 1 ຊົ່ວໂມງ', labelEn: 'Auto · Every 60 mins' },
  { value: 'Manual', minutes: null, labelLo: 'ຊິງຄ໌ດ້ວຍມືເທົ່ານັ້ນ (ປິດອັດຕະໂນມັດ)', labelEn: 'Manual Only (Auto-Sync Off)' }
];

export interface FingerprintDevicePreset {
  id: string;
  labelLo: string;
  labelEn: string;
  model: string;
  modality: BiometricModality;
  protocol: string;
  defaultIdentifierPrefix: string;
  defaultSchedule: string;
}

export const FINGERPRINT_DEVICE_PRESETS: FingerprintDevicePreset[] = [
  {
    id: 'zkteco-k50',
    labelLo: 'ZKTeco K50 (ສະແກນລາຍນິ້ວມື)',
    labelEn: 'ZKTeco K50 (Fingerprint)',
    model: 'ZKTeco K50',
    modality: 'FINGERPRINT',
    protocol: 'ADMS Push / LAN Gateway (TCP 4370)',
    defaultIdentifierPrefix: 'ZK-FP-LHSE',
    defaultSchedule: 'Every 5m'
  },
  {
    id: 'zkteco-f18',
    labelLo: 'ZKTeco F18 / iClock (ສະແກນລາຍນິ້ວມື)',
    labelEn: 'ZKTeco F18 / iClock (Fingerprint)',
    model: 'ZKTeco F18 / iClock',
    modality: 'FINGERPRINT',
    protocol: 'ADMS Push / LAN Gateway',
    defaultIdentifierPrefix: 'ZK-F18-LHSE',
    defaultSchedule: 'Every 5m'
  },
  {
    id: 'zkteco-speedface-v5l',
    labelLo: 'ZKTeco SpeedFace V5L (ນິ້ວມື + ໃບໜ້າ)',
    labelEn: 'ZKTeco SpeedFace V5L (Multi-Biometric)',
    model: 'ZKTeco SpeedFace V5L',
    modality: 'MULTI_BIOMETRIC',
    protocol: 'ADMS Push / LAN Gateway',
    defaultIdentifierPrefix: 'ZK-MULTI-LHSE',
    defaultSchedule: 'Every 5m'
  },
  {
    id: 'zkteco-mb460',
    labelLo: 'ZKTeco MB460 (ນິ້ວມື + ໃບໜ້າ)',
    labelEn: 'ZKTeco MB460 (Fingerprint + Face)',
    model: 'ZKTeco MB460',
    modality: 'MULTI_BIOMETRIC',
    protocol: 'ADMS Push / LAN Gateway',
    defaultIdentifierPrefix: 'ZK-MB460-LHSE',
    defaultSchedule: 'Every 15m'
  }
];

/**
 * Parses human-readable sync schedule strings (English or Lao) into interval minutes.
 * Returns null when automatic synchronization is disabled (Manual / Not configured / empty).
 */
export function parseSyncScheduleMinutes(syncSchedule?: string | null): number | null {
  const raw = (syncSchedule || '').trim();
  if (!raw) return null;
  const lower = raw.toLowerCase();

  if (
    lower === 'manual' ||
    lower === 'off' ||
    lower === 'disabled' ||
    lower === 'none' ||
    lower.includes('not configured') ||
    lower.includes('manual only') ||
    raw.includes('ດ້ວຍມື') ||
    raw.includes('ປິດ')
  ) {
    return null;
  }

  // Match hours first (e.g., "Every 1h", "2 hours", "ທຸກໆ 1 ຊົ່ວໂມງ")
  const hourMatch = lower.match(/(\d+)\s*(h|hr|hrs|hour|hours)\b/) || raw.match(/(\d+)\s*ຊົ່ວໂມງ/);
  if (hourMatch) {
    const hrs = Number(hourMatch[1]);
    if (Number.isFinite(hrs) && hrs > 0) {
      return Math.min(1440, Math.max(1, Math.round(hrs * 60)));
    }
  }

  // Match minutes (e.g., "Every 5m", "15 min", "ທຸກໆ 15 ນາທີ")
  const minMatch = lower.match(/(\d+)\s*(m|min|mins|minute|minutes)\b/) || raw.match(/(\d+)\s*ນາທີ/);
  if (minMatch) {
    const mins = Number(minMatch[1]);
    if (Number.isFinite(mins) && mins > 0) {
      return Math.min(1440, Math.max(1, Math.round(mins)));
    }
  }

  return null;
}

/**
 * Checks whether a biometric terminal is eligible for background automatic synchronization.
 * Requires ONLINE status, autoSyncEnabled !== false, and a valid numeric schedule interval.
 */
export function isDeviceEligibleForAutoSync(device: AttendanceDeviceRecord): boolean {
  if (device.connectionStatus !== 'ONLINE') return false;
  if (device.autoSyncEnabled === false) return false;
  return parseSyncScheduleMinutes(device.syncSchedule) !== null;
}

/**
 * Calculates exponential backoff delay (ms) after consecutive automatic sync failures
 * so unreachable or blocked gateways do not spam API endpoints or Firestore quota.
 */
export function computeFailureBackoffMs(
  consecutiveFailures: number,
  baseIntervalMinutes: number
): number {
  if (consecutiveFailures <= 0) return 0;
  const baseMs = Math.max(1, baseIntervalMinutes) * 60_000;
  const multiplier = Math.pow(2, Math.min(consecutiveFailures - 1, 4));
  const scaled = Math.max(60_000, baseMs) * multiplier;
  return Math.min(30 * 60_000, scaled);
}

export interface DeviceAutoSyncTiming {
  eligible: boolean;
  intervalMinutes: number | null;
  lastRunMs: number | null;
  nextRunAtMs: number | null;
  remainingMs: number;
  dueNow: boolean;
}

/**
 * Computes when a device's next automatic sync should run relative to nowMs.
 */
export function computeDeviceAutoSyncTiming(
  device: AttendanceDeviceRecord,
  nowMs: number = Date.now(),
  opts?: {
    lastAttemptMs?: number;
    consecutiveFailures?: number;
    cooldownUntilMs?: number;
  }
): DeviceAutoSyncTiming {
  const intervalMinutes = parseSyncScheduleMinutes(device.syncSchedule);
  const eligible = isDeviceEligibleForAutoSync(device);

  if (!eligible || intervalMinutes === null) {
    return {
      eligible: false,
      intervalMinutes,
      lastRunMs: null,
      nextRunAtMs: null,
      remainingMs: 0,
      dueNow: false
    };
  }

  const parsedLastSync = device.lastSyncAt ? Date.parse(device.lastSyncAt) : Number.NaN;
  const persistedLastMs = Number.isFinite(parsedLastSync) ? parsedLastSync : null;
  const memoryLastMs =
    typeof opts?.lastAttemptMs === 'number' && Number.isFinite(opts.lastAttemptMs)
      ? opts.lastAttemptMs
      : null;

  const lastRunMs =
    persistedLastMs !== null && memoryLastMs !== null
      ? Math.max(persistedLastMs, memoryLastMs)
      : persistedLastMs ?? memoryLastMs;

  const baseIntervalMs = intervalMinutes * 60_000;
  const failures = opts?.consecutiveFailures || 0;
  const effectiveIntervalMs =
    failures > 0 ? computeFailureBackoffMs(failures, intervalMinutes) : baseIntervalMs;

  let nextRunAtMs = lastRunMs !== null ? lastRunMs + effectiveIntervalMs : nowMs;
  if (opts?.cooldownUntilMs && opts.cooldownUntilMs > nextRunAtMs) {
    nextRunAtMs = opts.cooldownUntilMs;
  }

  const remainingMs = Math.max(0, nextRunAtMs - nowMs);
  return {
    eligible: true,
    intervalMinutes,
    lastRunMs,
    nextRunAtMs,
    remainingMs,
    dueNow: remainingMs === 0
  };
}

/**
 * Formats remaining milliseconds until next automatic sync for tabular UI display.
 */
export function formatAutoSyncCountdown(
  remainingMs: number,
  lang: LanguageCode,
  isSyncing = false
): string {
  if (isSyncing) {
    return lang === 'lo' ? 'ກຳລັງຊິງຄ໌...' : 'Syncing...';
  }
  const safeMs = Math.max(0, Math.floor(remainingMs));
  const totalSec = Math.ceil(safeMs / 1000);
  if (totalSec <= 0) {
    return lang === 'lo' ? 'ກຳລັງເລີ່ມ...' : 'Due now';
  }
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hours > 0) {
    return `${hours}h ${String(mins).padStart(2, '0')}m`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Builds deterministic attendance event idempotency key for ZKTeco / fingerprint punches.
 */
export function buildFingerprintPunchIdempotencyKey(
  devicePin: string,
  workDate: string,
  eventType: 'CHECK_IN' | 'CHECK_OUT',
  timestampIso: string
): string {
  return `${devicePin}_${workDate}_${eventType}_${timestampIso}`;
}
