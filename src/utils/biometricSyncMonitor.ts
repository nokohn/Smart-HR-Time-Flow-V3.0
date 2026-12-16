import type {
  AttendanceDeviceRecord,
  BiometricModality,
  DeviceSyncLogRecord,
  LanguageCode
} from '../types/enterprise';

export type BiometricMonitorModalityFilter = 'ALL' | 'FINGERPRINT' | 'FACE_RECOGNITION';
export type DeviceHealthState = 'HEALTHY' | 'WARNING' | 'ERROR' | 'IDLE';

export interface DailyPullEntry {
  logId: string;
  timestampIso: string;
  timeLabel: string;
  status: DeviceSyncLogRecord['status'];
  recordsFetched: number;
  recordsCommitted: number;
  duplicatesSkipped: number;
  latencyMs: number;
  syncTrigger: DeviceSyncLogRecord['syncTrigger'];
  errorCode?: string;
  errorMessage?: string;
}

export interface DeviceSyncMonitorItem {
  device: AttendanceDeviceRecord;
  modality: BiometricModality;
  healthState: DeviceHealthState;
  lastPullIso: string | null;
  lastSuccessIso: string | null;
  firstPullTodayIso: string | null;
  todayPullCount: number;
  todaySuccessCount: number;
  todayErrorCount: number;
  todayPunchesCommitted: number;
  lastLatencyMs: number | null;
  avgLatencyMsToday: number | null;
  lastErrorCode: string | null;
  lastErrorMessage: string | null;
  todayPulls: DailyPullEntry[];
}

export interface HourlyPullBucket {
  hour: number;
  label: string;
  successCount: number;
  errorCount: number;
  totalCount: number;
  punchesCommitted: number;
}

export interface BiometricSyncMonitorSnapshot {
  todayDateKey: string;
  nowIso: string;
  summary: {
    totalDevices: number;
    onlineDevices: number;
    disconnectedDevices: number;
    notConfiguredDevices: number;
    fingerprintDevices: number;
    faceRecognitionDevices: number;
    multiBiometricDevices: number;
    todayTotalPulls: number;
    todaySuccessPulls: number;
    todayErrorPulls: number;
    todaySuccessRatePct: number | null;
    todayPunchesCommitted: number;
    avgLatencyMsToday: number | null;
    lastPullAcrossFleetIso: string | null;
    unresolvedErrorCount: number;
  };
  devices: DeviceSyncMonitorItem[];
  hourlyBuckets: HourlyPullBucket[];
  recentErrors: DeviceSyncLogRecord[];
}

export function resolveDeviceModality(
  device: Pick<AttendanceDeviceRecord, 'modality' | 'model' | 'deviceIdentifier'>
): BiometricModality {
  if (device.modality) return device.modality;
  const probe = `${device.model || ''} ${device.deviceIdentifier || ''}`.toLowerCase();
  const hasFace = probe.includes('face') || probe.includes('speedface') || probe.includes('vision');
  const hasFinger = probe.includes('finger') || probe.includes('k50') || probe.includes('fp') || probe.includes('bio');
  if (hasFace && hasFinger) return 'MULTI_BIOMETRIC';
  if (hasFace) return 'FACE_RECOGNITION';
  return 'FINGERPRINT';
}

export function matchesModalityFilter(
  modality: BiometricModality,
  filter: BiometricMonitorModalityFilter
): boolean {
  if (filter === 'ALL') return true;
  if (filter === 'FINGERPRINT') {
    return modality === 'FINGERPRINT' || modality === 'MULTI_BIOMETRIC';
  }
  if (filter === 'FACE_RECOGNITION') {
    return modality === 'FACE_RECOGNITION' || modality === 'MULTI_BIOMETRIC';
  }
  return true;
}

export function getVientianeDateKey(isoString: string): string {
  try {
    const dt = new Date(isoString);
    if (Number.isNaN(dt.getTime())) return isoString.slice(0, 10);
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Vientiane',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(dt);
  } catch {
    return isoString.slice(0, 10);
  }
}

export function getVientianeTimeParts(isoString: string): { hour: number; timeLabel: string } {
  try {
    const dt = new Date(isoString);
    if (Number.isNaN(dt.getTime())) {
      return { hour: 0, timeLabel: '--:--:--' };
    }
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Vientiane',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false
    }).formatToParts(dt);
    const h = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
    const m = parts.find((p) => p.type === 'minute')?.value ?? '00';
    const s = parts.find((p) => p.type === 'second')?.value ?? '00';
    const normalizedHour = h === 24 ? 0 : h;
    return {
      hour: normalizedHour,
      timeLabel: `${String(normalizedHour).padStart(2, '0')}:${m}:${s}`
    };
  } catch {
    return { hour: 0, timeLabel: isoString.slice(11, 19) || '--:--:--' };
  }
}

export function formatRelativeAge(
  isoString: string | null | undefined,
  nowMs: number,
  lang: LanguageCode
): string {
  const isLo = lang === 'lo';
  if (!isoString) {
    return isLo ? 'ຍັງບໍ່ເຄີຍດຶງຂໍ້ມູນ' : 'Never pulled';
  }
  const ts = Date.parse(isoString);
  if (Number.isNaN(ts)) {
    return isLo ? 'ບໍ່ຮູ້ເວລາ' : 'Unknown';
  }
  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (diffSec < 45) return isLo ? 'ຫາກໍ່ດຶງຂໍ້ມູນ' : 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) {
    return isLo ? `${diffMin} ນາທີກ່ອນ` : `${diffMin}m ago`;
  }
  const diffHours = Math.floor(diffMin / 60);
  const remMin = diffMin % 60;
  if (diffHours < 24) {
    return isLo
      ? remMin > 0
        ? `${diffHours} ຊມ ${remMin} ນາທີກ່ອນ`
        : `${diffHours} ຊົ່ວໂມງກ່ອນ`
      : remMin > 0
      ? `${diffHours}h ${remMin}m ago`
      : `${diffHours}h ago`;
  }
  const diffDays = Math.floor(diffHours / 24);
  return isLo ? `${diffDays} ມື້ກ່ອນ` : `${diffDays}d ago`;
}

export function buildBiometricSyncMonitorSnapshot(params: {
  devices: AttendanceDeviceRecord[];
  deviceSyncLogs: DeviceSyncLogRecord[];
  modalityFilter?: BiometricMonitorModalityFilter;
  nowIso?: string;
}): BiometricSyncMonitorSnapshot {
  const { devices, deviceSyncLogs, modalityFilter = 'ALL' } = params;
  const nowIso = params.nowIso || new Date().toISOString();
  const todayDateKey = getVientianeDateKey(nowIso);

  // Filter devices by modality
  const scopedDevices = devices.filter((dev) =>
    matchesModalityFilter(resolveDeviceModality(dev), modalityFilter)
  );

  // Sort all logs newest-first
  const sortedLogs = [...deviceSyncLogs]
    .filter((log) => matchesModalityFilter(log.modality, modalityFilter))
    .sort((a, b) => (b.startedAt || b.createdAt).localeCompare(a.startedAt || a.createdAt));

  // Build per-device telemetry
  const deviceItems: DeviceSyncMonitorItem[] = scopedDevices.map((dev) => {
    const modality = resolveDeviceModality(dev);
    const devLogs = sortedLogs.filter(
      (l) => l.deviceId === dev.id || l.deviceIdentifier === dev.deviceIdentifier
    );

    const todayLogs = devLogs.filter(
      (l) => getVientianeDateKey(l.startedAt || l.createdAt) === todayDateKey
    );

    const todayPulls: DailyPullEntry[] = todayLogs.map((l) => {
      const ts = l.startedAt || l.createdAt;
      const { timeLabel } = getVientianeTimeParts(ts);
      return {
        logId: l.id,
        timestampIso: ts,
        timeLabel,
        status: l.status,
        recordsFetched: l.recordsFetched || 0,
        recordsCommitted: l.recordsCommitted || 0,
        duplicatesSkipped: l.duplicatesSkipped || 0,
        latencyMs: l.latencyMs || 0,
        syncTrigger: l.syncTrigger,
        errorCode: l.errorCode,
        errorMessage: l.errorMessage
      };
    });

    const todaySuccessCount = todayLogs.filter((l) => l.status === 'SUCCESS').length;
    const todayErrorCount = todayLogs.filter(
      (l) => l.status === 'FAILED' || l.status === 'PARTIAL'
    ).length;
    const todayPunchesCommitted = todayLogs.reduce((sum, l) => sum + (l.recordsCommitted || 0), 0);

    const latestLog = devLogs[0] || null;
    const latestSuccessLog = devLogs.find((l) => l.status === 'SUCCESS') || null;
    const latestErrorLog =
      devLogs.find((l) => l.status === 'FAILED' || l.status === 'PARTIAL') || null;

    const lastPullIso = latestLog?.startedAt || dev.lastSyncAt || null;
    const lastSuccessIso = latestSuccessLog?.startedAt || (dev.lastSyncStatus === 'SUCCESS' ? dev.lastSyncAt || null : null);
    const firstPullTodayIso =
      todayLogs.length > 0 ? todayLogs[todayLogs.length - 1].startedAt || todayLogs[todayLogs.length - 1].createdAt : null;

    const latenciesToday = todayLogs
      .map((l) => l.latencyMs)
      .filter((ms): ms is number => typeof ms === 'number' && ms >= 0);
    const avgLatencyMsToday =
      latenciesToday.length > 0
        ? Math.round(latenciesToday.reduce((a, b) => a + b, 0) / latenciesToday.length)
        : null;

    const lastErrorCode =
      latestLog && (latestLog.status === 'FAILED' || latestLog.status === 'PARTIAL')
        ? latestLog.errorCode || 'SYNC_ERROR'
        : dev.lastSyncStatus === 'FAILED'
        ? latestErrorLog?.errorCode || 'SYNC_FAILED'
        : null;

    const lastErrorMessage =
      latestLog && (latestLog.status === 'FAILED' || latestLog.status === 'PARTIAL')
        ? latestLog.errorMessage || dev.lastSyncError || null
        : dev.lastSyncStatus === 'FAILED'
        ? dev.lastSyncError || latestErrorLog?.errorMessage || null
        : null;

    let healthState: DeviceHealthState = 'IDLE';
    if (
      dev.connectionStatus === 'DISCONNECTED' ||
      dev.lastSyncStatus === 'FAILED' ||
      latestLog?.status === 'FAILED'
    ) {
      healthState = 'ERROR';
    } else if (
      dev.connectionStatus === 'NOT_CONFIGURED' ||
      latestLog?.status === 'PARTIAL' ||
      todayErrorCount > 0
    ) {
      healthState = 'WARNING';
    } else if (dev.connectionStatus === 'ONLINE' && (todaySuccessCount > 0 || latestLog?.status === 'SUCCESS')) {
      healthState = 'HEALTHY';
    } else if (dev.connectionStatus === 'ONLINE') {
      healthState = 'IDLE';
    }

    return {
      device: dev,
      modality,
      healthState,
      lastPullIso,
      lastSuccessIso,
      firstPullTodayIso,
      todayPullCount: todayLogs.length,
      todaySuccessCount,
      todayErrorCount,
      todayPunchesCommitted,
      lastLatencyMs: latestLog ? latestLog.latencyMs : null,
      avgLatencyMsToday,
      lastErrorCode,
      lastErrorMessage,
      todayPulls
    };
  });

  // Sort devices: ERROR first, then WARNING, then HEALTHY, then IDLE
  const stateRank: Record<DeviceHealthState, number> = {
    ERROR: 0,
    WARNING: 1,
    HEALTHY: 2,
    IDLE: 3
  };
  deviceItems.sort((a, b) => {
    const rankDiff = stateRank[a.healthState] - stateRank[b.healthState];
    if (rankDiff !== 0) return rankDiff;
    return (b.lastPullIso || '').localeCompare(a.lastPullIso || '');
  });

  // Hourly pull cadence for today (06:00 - 21:00 Asia/Vientiane work window + any out-of-window hours)
  const todayAllLogs = sortedLogs.filter(
    (l) => getVientianeDateKey(l.startedAt || l.createdAt) === todayDateKey
  );

  const bucketMap = new Map<number, HourlyPullBucket>();
  for (let h = 6; h <= 21; h++) {
    bucketMap.set(h, {
      hour: h,
      label: `${String(h).padStart(2, '0')}:00`,
      successCount: 0,
      errorCount: 0,
      totalCount: 0,
      punchesCommitted: 0
    });
  }

  for (const log of todayAllLogs) {
    const { hour } = getVientianeTimeParts(log.startedAt || log.createdAt);
    if (!bucketMap.has(hour)) {
      bucketMap.set(hour, {
        hour,
        label: `${String(hour).padStart(2, '0')}:00`,
        successCount: 0,
        errorCount: 0,
        totalCount: 0,
        punchesCommitted: 0
      });
    }
    const bucket = bucketMap.get(hour)!;
    bucket.totalCount += 1;
    bucket.punchesCommitted += log.recordsCommitted || 0;
    if (log.status === 'FAILED' || log.status === 'PARTIAL') {
      bucket.errorCount += 1;
    } else if (log.status === 'SUCCESS') {
      bucket.successCount += 1;
    }
  }

  const hourlyBuckets = Array.from(bucketMap.values()).sort((a, b) => a.hour - b.hour);

  // Recent / active sync errors
  const recentErrors = sortedLogs
    .filter((l) => l.status === 'FAILED' || l.status === 'PARTIAL')
    .slice(0, 12);

  // Fleet summary stats
  let onlineDevices = 0;
  let disconnectedDevices = 0;
  let notConfiguredDevices = 0;
  let fingerprintDevices = 0;
  let faceRecognitionDevices = 0;
  let multiBiometricDevices = 0;

  for (const item of deviceItems) {
    if (item.device.connectionStatus === 'ONLINE') onlineDevices += 1;
    else if (item.device.connectionStatus === 'DISCONNECTED') disconnectedDevices += 1;
    else notConfiguredDevices += 1;

    if (item.modality === 'FINGERPRINT') fingerprintDevices += 1;
    else if (item.modality === 'FACE_RECOGNITION') faceRecognitionDevices += 1;
    else if (item.modality === 'MULTI_BIOMETRIC') multiBiometricDevices += 1;
  }

  const todayTotalPulls = todayAllLogs.length;
  const todaySuccessPulls = todayAllLogs.filter((l) => l.status === 'SUCCESS').length;
  const todayErrorPulls = todayAllLogs.filter(
    (l) => l.status === 'FAILED' || l.status === 'PARTIAL'
  ).length;
  const todaySuccessRatePct =
    todayTotalPulls > 0 ? Math.round((todaySuccessPulls / todayTotalPulls) * 1000) / 10 : null;
  const todayPunchesCommitted = todayAllLogs.reduce(
    (sum, l) => sum + (l.recordsCommitted || 0),
    0
  );
  const allTodayLatencies = todayAllLogs
    .map((l) => l.latencyMs)
    .filter((ms): ms is number => typeof ms === 'number' && ms >= 0);
  const avgLatencyMsToday =
    allTodayLatencies.length > 0
      ? Math.round(allTodayLatencies.reduce((a, b) => a + b, 0) / allTodayLatencies.length)
      : null;

  const lastPullAcrossFleetIso =
    sortedLogs[0]?.startedAt ||
    deviceItems.find((d) => d.lastPullIso)?.lastPullIso ||
    null;

  return {
    todayDateKey,
    nowIso,
    summary: {
      totalDevices: deviceItems.length,
      onlineDevices,
      disconnectedDevices,
      notConfiguredDevices,
      fingerprintDevices,
      faceRecognitionDevices,
      multiBiometricDevices,
      todayTotalPulls,
      todaySuccessPulls,
      todayErrorPulls,
      todaySuccessRatePct,
      todayPunchesCommitted,
      avgLatencyMsToday,
      lastPullAcrossFleetIso,
      unresolvedErrorCount: sortedLogs.filter(
        (l) => l.status === 'FAILED' || l.status === 'PARTIAL'
      ).length
    },
    devices: deviceItems,
    hourlyBuckets,
    recentErrors
  };
}
