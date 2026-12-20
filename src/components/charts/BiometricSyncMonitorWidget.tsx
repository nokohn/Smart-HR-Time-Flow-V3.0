import React from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Cpu,
  Fingerprint,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  ScanFace,
  Wifi,
  WifiOff,
  Zap
} from 'lucide-react';
import { Button, StatusBadge } from '../ui';
import { useToast } from '../../hooks/useToast';
import {
  apiFetch,
  formatVientianeDateTime,
  saveScopedDoc,
  updateScopedDoc,
  writeAuditLog
} from '../../services/firestoreService';
import {
  buildBiometricSyncMonitorSnapshot,
  formatRelativeAge,
  getVientianeTimeParts,
  resolveDeviceModality,
  type BiometricMonitorModalityFilter,
  type DeviceHealthState
} from '../../utils/biometricSyncMonitor';
import {
  computeDeviceAutoSyncTiming,
  formatAutoSyncCountdown,
  isDeviceEligibleForAutoSync
} from '../../utils/biometricAutoSync';
import {
  setBiometricAutoSyncEnabled,
  triggerImmediateAutoSyncCycle,
  useBiometricAutoSyncState
} from '../../utils/biometricAutoSyncStore';
import type {
  AttendanceDeviceRecord,
  AttendanceEventRecord,
  BiometricModality,
  DeviceSyncLogRecord,
  EmployeeRecord,
  LanguageCode,
  UserProfile
} from '../../types/enterprise';

interface SyncApiResponse {
  status: 'SUCCESS' | 'PARTIAL' | 'FAILED';
  recordsFetched: number;
  recordsCommitted: number;
  duplicatesSkipped: number;
  nextRetryCount: number;
  biometricTemplatesCollected: number;
  errorCode?: string;
  errorMessage?: string;
  parsedEvents: Array<{
    devicePin: string;
    timestampIso: string;
    workDate: string;
    eventType: 'CHECK_IN' | 'CHECK_OUT';
  }>;
  startedAt: string;
  completedAt: string;
  latencyMs: number;
}

const MODALITY_TEXT: Record<BiometricModality, { lo: string; en: string }> = {
  FINGERPRINT: { lo: 'ລາຍນິ້ວມື', en: 'Fingerprint' },
  FACE_RECOGNITION: { lo: 'ໃບໜ້າ', en: 'Face Recognition' },
  MULTI_BIOMETRIC: { lo: 'ນິ້ວມື + ໃບໜ້າ', en: 'Multi-Biometric' },
  USB_FALLBACK: { lo: 'USB', en: 'USB Fallback' }
};

function ModalityGlyph({ modality }: { modality: BiometricModality }) {
  switch (modality) {
    case 'FACE_RECOGNITION':
      return <ScanFace className="w-4 h-4 text-[#4338CA] dark:text-indigo-400 shrink-0" />;
    case 'MULTI_BIOMETRIC':
      return <Cpu className="w-4 h-4 text-[#0F766E] dark:text-teal-400 shrink-0" />;
    case 'FINGERPRINT':
    default:
      return <Fingerprint className="w-4 h-4 text-[#0755AD] dark:text-sky-400 shrink-0" />;
  }
}

function HealthTextBadge({ state, lang }: { state: DeviceHealthState; lang: LanguageCode }) {
  const isLo = lang === 'lo';
  if (state === 'HEALTHY') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#15966B] dark:text-emerald-400 whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        <span>{isLo ? 'ປົກກະຕິ' : 'Healthy'}</span>
      </span>
    );
  }
  if (state === 'ERROR') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#D64545] dark:text-rose-400 whitespace-nowrap">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
        <span>{isLo ? 'ຂໍ້ຜິດພາດ' : 'Sync Error'}</span>
      </span>
    );
  }
  if (state === 'WARNING') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#B45309] dark:text-amber-400 whitespace-nowrap">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
        <span>{isLo ? 'ຕ້ອງກວດສອບ' : 'Attention'}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap">
      <Clock className="w-3.5 h-3.5 shrink-0" />
      <span>{isLo ? 'ລໍຖ້າດຶງຂໍ້ມູນ' : 'Idle Today'}</span>
    </span>
  );
}

export interface BiometricSyncMonitorWidgetProps {
  profile: UserProfile;
  lang: LanguageCode;
  devices: AttendanceDeviceRecord[];
  deviceSyncLogs: DeviceSyncLogRecord[];
  attendanceEvents?: AttendanceEventRecord[];
  employees?: EmployeeRecord[];
  canManageHr: boolean;
  compact?: boolean;
  onOpenFullLogs?: () => void;
}

export const BiometricSyncMonitorWidget: React.FC<BiometricSyncMonitorWidgetProps> = ({
  profile,
  lang,
  devices,
  deviceSyncLogs,
  attendanceEvents = [],
  employees = [],
  canManageHr,
  compact = false,
  onOpenFullLogs
}) => {
  const { pushToast } = useToast();
  const isLo = lang === 'lo';

  const [modalityFilter, setModalityFilter] = React.useState<BiometricMonitorModalityFilter>('ALL');
  const [nowMs, setNowMs] = React.useState<number>(() => Date.now());
  const [busyKey, setBusyKey] = React.useState<string | null>(null);
  const [pullingAll, setPullingAll] = React.useState(false);
  const [togglingDevId, setTogglingDevId] = React.useState<string | null>(null);

  const autoSyncState = useBiometricAutoSyncState();

  const eligibleAutoSyncDevices = React.useMemo(
    () => devices.filter((d) => isDeviceEligibleForAutoSync(d)),
    [devices]
  );

  // Tick every 1s when auto-sync countdown is active so timer stays crisp; otherwise 15s
  React.useEffect(() => {
    const tickMs = autoSyncState.enabled && eligibleAutoSyncDevices.length > 0 ? 1000 : 15000;
    const id = window.setInterval(() => setNowMs(Date.now()), tickMs);
    return () => window.clearInterval(id);
  }, [autoSyncState.enabled, eligibleAutoSyncDevices.length]);

  const nextFleetAutoSync = React.useMemo(() => {
    if (!autoSyncState.enabled || eligibleAutoSyncDevices.length === 0) return null;
    let soonest: { device: AttendanceDeviceRecord; remainingMs: number; syncing: boolean } | null = null;
    for (const dev of eligibleAutoSyncDevices) {
      const rt = autoSyncState.byDevice[dev.id];
      const timing = computeDeviceAutoSyncTiming(dev, nowMs, {
        lastAttemptMs: rt?.lastAttemptMs,
        consecutiveFailures: rt?.consecutiveFailures,
        cooldownUntilMs: rt?.cooldownUntilMs
      });
      if (!timing.eligible) continue;
      if (!soonest || timing.remainingMs < soonest.remainingMs) {
        soonest = { device: dev, remainingMs: timing.remainingMs, syncing: Boolean(rt?.syncing) };
      }
    }
    return soonest;
  }, [autoSyncState, eligibleAutoSyncDevices, nowMs]);

  const handleToggleDeviceAutoSync = async (device: AttendanceDeviceRecord) => {
    if (!canManageHr) return;
    const nextEnabled = device.autoSyncEnabled === false ? true : false;
    setTogglingDevId(device.id);
    try {
      await updateScopedDoc('devices', device.id, {
        autoSyncEnabled: nextEnabled,
        syncSchedule: nextEnabled && (!device.syncSchedule || device.syncSchedule.toLowerCase() === 'manual')
          ? 'Every 5m'
          : device.syncSchedule || 'Every 5m'
      });
      await writeAuditLog(
        profile,
        'DEVICE_AUTO_SYNC_TOGGLED',
        'ATTENDANCE_DEVICE',
        device.id,
        'SUCCESS',
        `${device.deviceIdentifier} autoSync=${nextEnabled ? 'ON' : 'OFF'}`,
        device.departmentId || profile.departmentId
      );
      pushToast(
        'success',
        nextEnabled
          ? isLo
            ? `ເປີດຊິງຄ໌ອັດຕະໂນມັດສຳລັບ ${device.deviceIdentifier} ແລ້ວ`
            : `Auto-sync enabled for ${device.deviceIdentifier}`
          : isLo
          ? `ປິດຊິງຄ໌ອັດຕະໂນມັດສຳລັບ ${device.deviceIdentifier} ແລ້ວ`
          : `Auto-sync paused for ${device.deviceIdentifier}`
      );
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Unable to update auto-sync setting');
    } finally {
      setTogglingDevId(null);
    }
  };

  const nowIso = React.useMemo(() => new Date(nowMs).toISOString(), [nowMs]);
  const liveClock = React.useMemo(() => getVientianeTimeParts(nowIso).timeLabel, [nowIso]);

  const snapshot = React.useMemo(
    () =>
      buildBiometricSyncMonitorSnapshot({
        devices,
        deviceSyncLogs,
        modalityFilter,
        nowIso
      }),
    [devices, deviceSyncLogs, modalityFilter, nowIso]
  );

  const existingEventKeys = React.useMemo(
    () => attendanceEvents.map((e) => e.idempotencyKey).filter(Boolean),
    [attendanceEvents]
  );

  const runLivePull = async (opts: {
    device: AttendanceDeviceRecord;
    syncTrigger: 'MANUAL_SYNC' | 'MANUAL_RETRY';
    parentLog?: DeviceSyncLogRecord;
  }) => {
    const { device, syncTrigger, parentLog } = opts;
    const key = parentLog ? `retry-${parentLog.id}` : `pull-${device.id}`;
    setBusyKey(key);

    try {
      const modality = resolveDeviceModality(device);
      const res = await apiFetch<SyncApiResponse>('/api/v1/attendance/devices/sync', profile, {
        method: 'POST',
        body: JSON.stringify({
          deviceId: device.id,
          departmentId: device.departmentId || profile.departmentId || 'ADM-FIN',
          deviceIdentifier: device.deviceIdentifier,
          deviceModel: device.model,
          modality,
          connectionStatus: device.connectionStatus,
          gatewayEndpoint: device.gatewayEndpoint || '',
          syncTrigger,
          retryCount: parentLog?.retryCount || 0,
          maxRetries: parentLog?.maxRetries || 3,
          forceOverride: Boolean(parentLog && parentLog.retryCount >= parentLog.maxRetries),
          existingIdempotencyKeys: existingEventKeys.slice(0, 2000)
        })
      });

      const now = new Date().toISOString();

      let committedCount = 0;
      let unmatchedSkipped = 0;
      if (res.parsedEvents && res.parsedEvents.length > 0) {
        for (const evt of res.parsedEvents) {
          const matchedEmp = employees.find(
            (e) =>
              e.employeeCode === evt.devicePin ||
              e.sourceRefNo === evt.devicePin ||
              e.id === evt.devicePin
          );
          if (!matchedEmp) {
            unmatchedSkipped += 1;
            continue;
          }
          const idempKey = `${evt.devicePin}_${evt.workDate}_${evt.eventType}_${evt.timestampIso}`;
          const attId = `att-${idempKey.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 56)}`;
          await saveScopedDoc('attendance_events', attId, {
            id: attId,
            organizationId: 'LHSE',
            departmentId: matchedEmp.departmentId,
            employeeId: matchedEmp.id,
            eventType: evt.eventType,
            sourceMethod: 'ZKTECO_K50',
            eventTimestamp: evt.timestampIso,
            workDate: evt.workDate,
            attendanceStatus: 'PRESENT',
            deviceId: device.id,
            idempotencyKey: idempKey,
            createdAt: now,
            createdBy: profile.uid
          });
          committedCount += 1;
        }
      }

      const effectiveStatus =
        res.status === 'FAILED'
          ? 'FAILED'
          : unmatchedSkipped > 0 && committedCount === 0 && res.duplicatesSkipped === 0
            ? 'FAILED'
            : unmatchedSkipped > 0
              ? 'PARTIAL'
              : res.status;
      const effectiveErrorCode =
        res.errorCode || (unmatchedSkipped > 0 ? 'UNMATCHED_DEVICE_PINS' : undefined);
      const effectiveErrorMessage =
        res.errorMessage ||
        (unmatchedSkipped > 0
          ? `${unmatchedSkipped} punch row(s) skipped because device PIN did not match an active LHSE employee record.`
          : undefined);

      const newLogId = `dsync-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const newLog: Record<string, unknown> = {
        id: newLogId,
        organizationId: 'LHSE',
        departmentId: device.departmentId || profile.departmentId || 'ADM-FIN',
        deviceId: device.id,
        deviceIdentifier: device.deviceIdentifier,
        deviceModel: device.model,
        modality,
        syncTrigger,
        status: effectiveStatus,
        recordsFetched: res.recordsFetched,
        recordsCommitted: committedCount,
        duplicatesSkipped: res.duplicatesSkipped,
        retryCount: res.nextRetryCount,
        maxRetries: parentLog?.maxRetries || 3,
        latencyMs: res.latencyMs,
        biometricTemplatesCollected: 0,
        startedAt: res.startedAt,
        completedAt: res.completedAt,
        createdAt: now,
        createdBy: profile.uid
      };
      if (effectiveErrorCode) newLog.errorCode = effectiveErrorCode;
      if (effectiveErrorMessage) newLog.errorMessage = effectiveErrorMessage.slice(0, 480);
      if (parentLog) {
        newLog.parentLogId = parentLog.id;
        newLog.retriedByUid = profile.uid;
        newLog.retriedAt = now;
      }

      await saveScopedDoc('device_sync_logs', newLogId, newLog);

      if (parentLog) {
        const parentUpdate: Record<string, unknown> = {
          status: effectiveStatus,
          retryCount: res.nextRetryCount,
          retriedByUid: profile.uid,
          retriedAt: now,
          completedAt: res.completedAt,
          latencyMs: res.latencyMs
        };
        if (effectiveStatus === 'SUCCESS' || effectiveStatus === 'PARTIAL') {
          parentUpdate.recordsFetched = Math.max(parentLog.recordsFetched || 0, res.recordsFetched);
          parentUpdate.recordsCommitted = (parentLog.recordsCommitted || 0) + committedCount;
          parentUpdate.duplicatesSkipped = (parentLog.duplicatesSkipped || 0) + res.duplicatesSkipped;
        } else if (effectiveErrorCode) {
          parentUpdate.errorCode = effectiveErrorCode;
          parentUpdate.errorMessage = effectiveErrorMessage || '';
        }
        await updateScopedDoc('device_sync_logs', parentLog.id, parentUpdate);
      }

      await updateScopedDoc('devices', device.id, {
        lastSyncAt: now,
        lastSyncStatus: effectiveStatus === 'FAILED' ? 'FAILED' : 'SUCCESS',
        lastSyncError: effectiveErrorMessage ? effectiveErrorMessage.slice(0, 480) : '',
        version: (device.version || 1) + 1
      });

      await writeAuditLog(
        profile,
        syncTrigger === 'MANUAL_RETRY' ? 'DEVICE_SYNC_RETRY' : 'DEVICE_MANUAL_SYNC',
        'DEVICE_SYNC_LOG',
        newLogId,
        res.status === 'FAILED' ? 'FAILED' : 'SUCCESS',
        `${device.deviceIdentifier} (${modality}) -> ${res.status} (${res.recordsCommitted} committed, ${res.latencyMs}ms)`,
        device.departmentId
      ).catch(() => {});

      setNowMs(Date.now());

      if (res.status === 'FAILED') {
        pushToast(
          'error',
          isLo
            ? `${device.deviceIdentifier}: ຊິງຄ໌ລົ້ມເຫຼວ (${res.errorCode || 'ERROR'})`
            : `${device.deviceIdentifier}: Sync failed (${res.errorCode || 'ERROR'})`
        );
      } else {
        pushToast(
          'success',
          isLo
            ? `${device.deviceIdentifier}: ດຶງຂໍ້ມູນສຳເລັດ (${res.recordsCommitted} ລາຍການ, ${res.latencyMs}ms)`
            : `${device.deviceIdentifier}: Pulled ${res.recordsCommitted} punch(es) in ${res.latencyMs}ms`
        );
      }
    } catch (err) {
      pushToast(
        'error',
        err instanceof Error
          ? err.message
          : isLo
          ? 'ການດຶງຂໍ້ມູນອຸປະກອນລົ້ມເຫຼວ'
          : 'Biometric pull failed'
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handlePullAllDevices = async () => {
    if (!canManageHr || pullingAll || snapshot.devices.length === 0) return;
    setPullingAll(true);
    try {
      for (const item of snapshot.devices) {
        await runLivePull({ device: item.device, syncTrigger: 'MANUAL_SYNC' });
      }
    } finally {
      setPullingAll(false);
    }
  };

  const resolveDeviceForError = (log: DeviceSyncLogRecord): AttendanceDeviceRecord => {
    const found = devices.find(
      (d) => d.id === log.deviceId || d.deviceIdentifier === log.deviceIdentifier
    );
    if (found) return found;
    return {
      id: log.deviceId,
      organizationId: 'LHSE',
      departmentId: log.departmentId,
      deviceIdentifier: log.deviceIdentifier,
      model: log.deviceModel,
      modality: log.modality,
      connectionStatus: 'NOT_CONFIGURED',
      createdAt: log.createdAt,
      createdBy: log.createdBy,
      version: 1
    };
  };

  const maxHourlyCount = Math.max(1, ...snapshot.hourlyBuckets.map((b) => b.totalCount));
  const visibleDevices = compact ? snapshot.devices.slice(0, 4) : snapshot.devices;
  const visibleErrors = compact ? snapshot.recentErrors.slice(0, 4) : snapshot.recentErrors.slice(0, 8);

  return (
    <section
      aria-label={
        isLo
          ? 'ຕິດຕາມການຊິງຄ໌ອຸປະກອນສະແກນນິ້ວມື ແລະ ໃບໜ້າແບບ Real-Time'
          : 'Real-Time Biometric Device Sync Monitor'
      }
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-5"
    >
      {/* Top Bar: Title, Live Firestore Telemetry Status, Modality Segmented Filter & Actions */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <Activity className="w-5 h-5 text-[#0755AD] dark:text-sky-400 shrink-0" />
            <h3 className="text-base font-bold text-[#0B2447] dark:text-slate-100">
              {isLo
                ? 'ຕິດຕາມການຊິງຄ໌ອຸປະກອນສະແກນນິ້ວມື & ໃບໜ້າ (Real-Time)'
                : 'Real-Time Biometric Attendance Sync Monitor'}
            </h3>
            <span className="inline-flex items-center gap-1.5 text-xs font-mono-tabular font-medium text-[#15966B] dark:text-emerald-400">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" aria-hidden="true" />
              <span>{isLo ? 'ສົດ' : 'Live'}</span>
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600 dark:text-slate-400">
            <span>
              {isLo
                ? 'ຕິດຕາມເວລາດຶງຂໍ້ມູນປະຈຳວັນ ແລະ ຂໍ້ຜິດພາດການຊິງຄ໌ຈາກ Firestore'
                : 'Daily pull timestamps & sync error monitor via live Firestore stream'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular">
              {snapshot.todayDateKey} {liveClock} (UTC+7)
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Interactive Modality Filter Control */}
          <div
            role="group"
            aria-label={isLo ? 'ກັ່ນຕອງປະເພດອຸປະກອນ' : 'Filter device modality'}
            className="inline-flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700"
          >
            {(
              [
                ['ALL', isLo ? 'ທັງໝົດ' : 'All'],
                ['FINGERPRINT', isLo ? 'ລາຍນິ້ວມື' : 'Fingerprint'],
                ['FACE_RECOGNITION', isLo ? 'ໃບໜ້າ' : 'Face Rec']
              ] as Array<[BiometricMonitorModalityFilter, string]>
            ).map(([val, label]) => {
              const active = modalityFilter === val;
              return (
                <button
                  key={val}
                  type="button"
                  onClick={() => setModalityFilter(val)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-white dark:bg-slate-900 text-[#0B2447] dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          {canManageHr && snapshot.devices.length > 0 && (
            <Button
              size="sm"
              disabled={pullingAll || busyKey !== null}
              onClick={handlePullAllDevices}
              className="whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${pullingAll ? 'animate-spin' : ''}`} />
              <span>
                {pullingAll
                  ? isLo
                    ? 'ກຳລັງດຶງຂໍ້ມູນ...'
                    : 'Pulling...'
                  : isLo
                  ? 'ດຶງຂໍ້ມູນທຸກເຄື່ອງ'
                  : 'Pull All Now'}
              </span>
            </Button>
          )}

          {onOpenFullLogs && (
            <Button
              size="sm"
              variant="outline"
              onClick={onOpenFullLogs}
              className="whitespace-nowrap shrink-0"
            >
              <span>{isLo ? 'ເບິ່ງປະຫວັດເຕັມ' : 'Full Sync Logs'}</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </Button>
          )}
        </div>
      </div>

      {/* Automatic Fingerprint Synchronize Control Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs min-w-0">
          <span
            className={`inline-flex items-center gap-1.5 font-semibold whitespace-nowrap ${
              autoSyncState.enabled && eligibleAutoSyncDevices.length > 0
                ? 'text-[#15966B] dark:text-emerald-400'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Zap className="w-3.5 h-3.5 shrink-0" />
            <span>
              {autoSyncState.enabled
                ? isLo
                  ? 'ຊິງຄ໌ອັດຕະໂນມັດ: ເປີດໃຊ້ງານ'
                  : 'Automatic Synchronize: Active'
                : isLo
                ? 'ຊິງຄ໌ອັດຕະໂນມັດ: ພັກໄວ້ຊົ່ວຄາວ'
                : 'Automatic Synchronize: Paused'}
            </span>
          </span>
          <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">|</span>
          <span className="text-slate-700 dark:text-slate-300 font-mono-tabular">
            {eligibleAutoSyncDevices.length > 0
              ? isLo
                ? `${eligibleAutoSyncDevices.length} ເຄື່ອງອອນລາຍພ້ອມຊິງຄ໌`
                : `${eligibleAutoSyncDevices.length} terminal(s) scheduled`
              : isLo
              ? 'ຍັງບໍ່ມີເຄື່ອງສະແກນ ONLINE ທີ່ຕັ້ງຮອບອັດຕະໂນມັດ'
              : 'No ONLINE terminals with auto-schedule yet'}
          </span>
          {nextFleetAutoSync && (
            <>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
              <span className="font-mono-tabular font-semibold text-[#0755AD] dark:text-sky-400 whitespace-nowrap">
                {isLo ? 'ຮອບຕໍ່ໄປ:' : 'Next auto-sync:'}{' '}
                {formatAutoSyncCountdown(
                  nextFleetAutoSync.remainingMs,
                  lang,
                  autoSyncState.runningNow || nextFleetAutoSync.syncing
                )}
              </span>
            </>
          )}
          {autoSyncState.lastCycleSummary && (
            <>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-700 hidden md:inline">·</span>
              <span className="text-slate-600 dark:text-slate-400 font-mono-tabular truncate max-w-[260px] hidden md:inline">
                {autoSyncState.lastCycleSummary}
              </span>
            </>
          )}
        </div>

        {canManageHr && (
          <div className="flex items-center gap-2 shrink-0">
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                const next = !autoSyncState.enabled;
                setBiometricAutoSyncEnabled(next);
                pushToast(
                  'info',
                  next
                    ? isLo
                      ? 'ເປີດການຊິງຄ໌ຂໍ້ມູນເຄື່ອງສະແກນນິ້ວມືອັດຕະໂນມັດແລ້ວ'
                      : 'Automatic fingerprint synchronization enabled'
                    : isLo
                    ? 'ພັກການຊິງຄ໌ອັດຕະໂນມັດໄວ້ຊົ່ວຄາວແລ້ວ'
                    : 'Automatic fingerprint synchronization paused'
                );
              }}
              className="whitespace-nowrap shrink-0"
            >
              {autoSyncState.enabled ? (
                <>
                  <Pause className="w-3 h-3" />
                  <span>{isLo ? 'ພັກອັດຕະໂນມັດ' : 'Pause Auto'}</span>
                </>
              ) : (
                <>
                  <Play className="w-3 h-3" />
                  <span>{isLo ? 'ເປີດອັດຕະໂນມັດ' : 'Resume Auto'}</span>
                </>
              )}
            </Button>
            {eligibleAutoSyncDevices.length > 0 && (
              <Button
                size="sm"
                variant="outline"
                disabled={autoSyncState.runningNow}
                onClick={() => void triggerImmediateAutoSyncCycle()}
                className="whitespace-nowrap shrink-0"
              >
                <RefreshCw className={`w-3 h-3 ${autoSyncState.runningNow ? 'animate-spin' : ''}`} />
                <span>{isLo ? 'ຊິງຄ໌ຮອບນີ້' : 'Run Auto Cycle'}</span>
              </Button>
            )}
          </div>
        )}
      </div>

      {/* 4-Column Daily Telemetry Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40">
          <div className="text-xs font-semibold text-slate-600 dark:text-slate-400">
            {isLo ? 'ອຸປະກອນອອນລາຍ' : 'Terminals Online'}
          </div>
          <div className="mt-1 flex items-baseline gap-1.5 font-mono-tabular">
            <span className="text-xl font-bold text-[#0B2447] dark:text-white">
              {snapshot.summary.onlineDevices}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              / {snapshot.summary.totalDevices}
            </span>
          </div>
          <div className="mt-1 text-xs text-slate-600 dark:text-slate-400 font-mono-tabular">
            {isLo
              ? `ນິ້ວມື ${snapshot.summary.fingerprintDevices} · ໃບໜ້າ ${snapshot.summary.faceRecognitionDevices} · ປະສົມ ${snapshot.summary.multiBiometricDevices}`
              : `FP ${snapshot.summary.fingerprintDevices} · Face ${snapshot.summary.faceRecognitionDevices} · Multi ${snapshot.summary.multiBiometricDevices}`}
          </div>
        </div>

        <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40">
          <div className="text-xs font-semibold text-slate-600 dark:text-slate-400">
            {isLo ? 'ການດຶງຂໍ້ມູນມື້ນີ້' : "Today's Daily Pulls"}
          </div>
          <div className="mt-1 flex items-baseline gap-2 font-mono-tabular">
            <span className="text-xl font-bold text-[#15966B] dark:text-emerald-400">
              {snapshot.summary.todaySuccessPulls}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              / {snapshot.summary.todayTotalPulls}
              {snapshot.summary.todaySuccessRatePct !== null
                ? ` (${snapshot.summary.todaySuccessRatePct}%)`
                : ''}
            </span>
          </div>
          <div className="mt-1 text-xs text-slate-600 dark:text-slate-400 font-mono-tabular truncate">
            {isLo ? 'ລ່າສຸດ:' : 'Last:'}{' '}
            {formatRelativeAge(snapshot.summary.lastPullAcrossFleetIso, nowMs, lang)}
          </div>
        </div>

        <div
          className={`p-3.5 rounded-lg border ${
            snapshot.summary.todayErrorPulls > 0 || snapshot.summary.unresolvedErrorCount > 0
              ? 'border-rose-200 dark:border-rose-900/70 bg-rose-50/40 dark:bg-rose-950/20'
              : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40'
          }`}
        >
          <div className="text-xs font-semibold text-slate-600 dark:text-slate-400">
            {isLo ? 'ຂໍ້ຜິດພາດການຊິງຄ໌ມື້ນີ້' : 'Sync Errors Today'}
          </div>
          <div className="mt-1 flex items-baseline gap-2 font-mono-tabular">
            <span
              className={`text-xl font-bold ${
                snapshot.summary.todayErrorPulls > 0
                  ? 'text-[#D64545] dark:text-rose-400'
                  : 'text-[#0B2447] dark:text-white'
              }`}
            >
              {snapshot.summary.todayErrorPulls}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {isLo
                ? `(${snapshot.summary.unresolvedErrorCount} ສະສົມ)`
                : `(${snapshot.summary.unresolvedErrorCount} total logged)`}
            </span>
          </div>
          <div className="mt-1 text-xs text-slate-600 dark:text-slate-400">
            {snapshot.summary.disconnectedDevices > 0
              ? isLo
                ? `${snapshot.summary.disconnectedDevices} ເຄື່ອງຂາດການເຊື່ອມຕໍ່`
                : `${snapshot.summary.disconnectedDevices} terminal(s) offline`
              : isLo
              ? 'ບໍ່ມີເຄື່ອງຂາດການເຊື່ອມຕໍ່'
              : '0 terminals disconnected'}
          </div>
        </div>

        <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40">
          <div className="text-xs font-semibold text-slate-600 dark:text-slate-400">
            {isLo ? 'ບັນທຶກເວລາທີ່ດຶງມື້ນີ້' : 'Punches Pulled Today'}
          </div>
          <div className="mt-1 flex items-baseline gap-2 font-mono-tabular">
            <span className="text-xl font-bold text-[#0755AD] dark:text-sky-400">
              {snapshot.summary.todayPunchesCommitted}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {isLo ? 'ລາຍການ' : 'records'}
            </span>
          </div>
          <div className="mt-1 text-xs text-slate-600 dark:text-slate-400 font-mono-tabular">
            {isLo ? 'ຄວາມໄວສະເລ່ຍ:' : 'Avg latency:'}{' '}
            {snapshot.summary.avgLatencyMsToday !== null
              ? `${snapshot.summary.avgLatencyMsToday} ms`
              : '—'}
          </div>
        </div>
      </div>

      {/* Main Two-Column Live Monitor Body */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Per-Terminal Daily Pull Timestamp Tracker */}
        <div className="lg:col-span-7 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-bold text-[#0B2447] dark:text-slate-200">
              {isLo
                ? `ຕາຕະລາງເວລາດຶງຂໍ້ມູນປະຈຳວັນຕາມອຸປະກອນ (${snapshot.devices.length})`
                : `Device Daily Pull Timestamps (${snapshot.devices.length})`}
            </h4>
            <span className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
              {isLo ? 'ເຂດເວລາ: Asia/Vientiane' : 'TZ: Asia/Vientiane'}
            </span>
          </div>

          {visibleDevices.length === 0 ? (
            <div className="border border-dashed border-slate-300 dark:border-slate-700 rounded-lg p-6 text-center space-y-1.5">
              <div className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                {isLo
                  ? 'ຍັງບໍ່ມີເຄື່ອງສະແກນລາຍນິ້ວມື ຫຼື ໃບໜ້າໃນຕົວກອງນີ້'
                  : 'No fingerprint or facial recognition devices match this filter'}
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {isLo
                  ? 'ລົງທະບຽນເຄື່ອງສະແກນຢູ່ໃນພາກບັນທຶກການຊິງຄ໌ດ້ານລຸ່ມ ເພື່ອເລີ່ມຕິດຕາມເວລາດຶງຂໍ້ມູນ.'
                  : 'Register a biometric terminal in the Device Sync Log Viewer to start tracking live daily pulls.'}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
              {visibleDevices.map((item) => {
                const { device, modality } = item;
                const isBusy = busyKey === `pull-${device.id}`;
                const devRuntime = autoSyncState.byDevice[device.id];
                const devTiming = computeDeviceAutoSyncTiming(device, nowMs, {
                  lastAttemptMs: devRuntime?.lastAttemptMs,
                  consecutiveFailures: devRuntime?.consecutiveFailures,
                  cooldownUntilMs: devRuntime?.cooldownUntilMs
                });
                const isAutoSyncActive = autoSyncState.enabled && devTiming.eligible;
                return (
                  <div
                    key={device.id}
                    className="p-3.5 bg-white dark:bg-slate-900 hover:bg-slate-50/70 dark:hover:bg-slate-800/35 transition-colors space-y-2.5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <div className="mt-0.5">
                          <ModalityGlyph modality={modality} />
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-bold font-mono-tabular text-slate-950 dark:text-white">
                              {device.deviceIdentifier}
                            </span>
                            <span className="text-xs text-slate-600 dark:text-slate-400">
                              {device.model} · {MODALITY_TEXT[modality][lang]}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600 dark:text-slate-400 mt-0.5 font-mono-tabular">
                            <span className="inline-flex items-center gap-1">
                              {device.connectionStatus === 'ONLINE' ? (
                                <Wifi className="w-3 h-3 text-[#15966B]" />
                              ) : (
                                <WifiOff className="w-3 h-3 text-slate-400" />
                              )}
                              <span>{device.connectionStatus}</span>
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {isLo ? 'ຮອບ:' : 'Sched:'} {device.syncSchedule || (isLo ? 'ດ້ວຍມື' : 'Manual')}
                            </span>
                            {isAutoSyncActive && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-[#0755AD] dark:text-sky-400 font-semibold">
                                  {isLo ? 'ອັດຕະໂນມັດ:' : 'Auto:'}{' '}
                                  {formatAutoSyncCountdown(
                                    devTiming.remainingMs,
                                    lang,
                                    Boolean(devRuntime?.syncing)
                                  )}
                                </span>
                              </>
                            )}
                            {item.lastLatencyMs !== null && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{item.lastLatencyMs}ms</span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <HealthTextBadge state={item.healthState} lang={lang} />
                        {canManageHr && device.connectionStatus === 'ONLINE' && (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={togglingDevId === device.id}
                            onClick={() => void handleToggleDeviceAutoSync(device)}
                            className="whitespace-nowrap shrink-0"
                            title={
                              device.autoSyncEnabled === false
                                ? isLo
                                  ? 'ເປີດຊິງຄ໌ອັດຕະໂນມັດ'
                                  : 'Enable auto-sync'
                                : isLo
                                ? 'ປິດຊິງຄ໌ອັດຕະໂນມັດ'
                                : 'Disable auto-sync'
                            }
                          >
                            <Zap
                              className={`w-3 h-3 ${
                                device.autoSyncEnabled !== false && devTiming.intervalMinutes !== null
                                  ? 'text-[#15966B]'
                                  : 'text-slate-400'
                              }`}
                            />
                            <span>
                              {device.autoSyncEnabled !== false && devTiming.intervalMinutes !== null
                                ? isLo
                                  ? 'Auto: ON'
                                  : 'Auto: ON'
                                : isLo
                                ? 'Auto: OFF'
                                : 'Auto: OFF'}
                            </span>
                          </Button>
                        )}
                        {canManageHr && (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={isBusy || pullingAll || Boolean(devRuntime?.syncing)}
                            onClick={() =>
                              runLivePull({ device, syncTrigger: 'MANUAL_SYNC' })
                            }
                            className="whitespace-nowrap shrink-0"
                          >
                            <RefreshCw
                              className={`w-3 h-3 ${isBusy || devRuntime?.syncing ? 'animate-spin' : ''}`}
                            />
                            <span>{isLo ? 'ດຶງຂໍ້ມູນ' : 'Pull'}</span>
                          </Button>
                        )}
                      </div>
                    </div>

                    {/* Daily Pull Timestamp Telemetry Row */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs font-mono-tabular bg-slate-50/70 dark:bg-slate-950/50 border border-slate-200/80 dark:border-slate-800 rounded px-3 py-2">
                      <div>
                        <span className="text-slate-500 dark:text-slate-400 block text-[11px]">
                          {isLo ? 'ດຶງຂໍ້ມູນລ່າສຸດ' : 'Last Pull Timestamp'}
                        </span>
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {item.lastPullIso ? formatVientianeDateTime(item.lastPullIso) : '—'}
                        </span>
                        <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                          {formatRelativeAge(item.lastPullIso, nowMs, lang)}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 dark:text-slate-400 block text-[11px]">
                          {isLo ? 'ດຶງມື້ນີ້ (ສຳເລັດ/ທັງໝົດ)' : 'Daily Pulls (OK / Total)'}
                        </span>
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {item.todaySuccessCount} / {item.todayPullCount}
                        </span>
                        {item.todayErrorCount > 0 && (
                          <span className="block text-[11px] text-[#D64545] dark:text-rose-400">
                            {item.todayErrorCount} {isLo ? 'ຂໍ້ຜິດພາດມື້ນີ້' : 'error(s) today'}
                          </span>
                        )}
                      </div>
                      <div>
                        <span className="text-slate-500 dark:text-slate-400 block text-[11px]">
                          {isLo ? 'ບັນທຶກເວລາມື້ນີ້' : 'Punches Committed'}
                        </span>
                        <span className="font-semibold text-[#0755AD] dark:text-sky-400">
                          {item.todayPunchesCommitted}
                        </span>
                        {item.firstPullTodayIso && (
                          <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                            {isLo ? 'ເລີ່ມ:' : 'First:'}{' '}
                            {getVientianeTimeParts(item.firstPullTodayIso).timeLabel}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Today's Pull Timestamps Strip */}
                    {item.todayPulls.length > 0 && (
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono-tabular text-slate-700 dark:text-slate-300">
                        <span className="font-sans font-semibold text-slate-500 dark:text-slate-400">
                          {isLo ? 'ເວລາດຶງມື້ນີ້:' : "Today's pulls:"}
                        </span>
                        {item.todayPulls.slice(0, 6).map((pull) => {
                          const isErr = pull.status === 'FAILED' || pull.status === 'PARTIAL';
                          return (
                            <span
                              key={pull.logId}
                              title={`${pull.timeLabel} · ${pull.status} · ${pull.recordsCommitted} saved · ${pull.latencyMs}ms${
                                pull.errorMessage ? ` · ${pull.errorMessage}` : ''
                              }`}
                              className={
                                isErr
                                  ? 'text-[#D64545] dark:text-rose-400 font-semibold'
                                  : 'text-[#15966B] dark:text-emerald-400 font-medium'
                              }
                            >
                              {pull.timeLabel} ({isErr ? 'ERR' : `+${pull.recordsCommitted}`})
                            </span>
                          );
                        })}
                        {item.todayPulls.length > 6 && (
                          <span className="text-slate-500 dark:text-slate-400">
                            +{item.todayPulls.length - 6} {isLo ? 'ຄັ້ງ' : 'more'}
                          </span>
                        )}
                      </div>
                    )}

                    {/* Active Error Line for Device */}
                    {item.lastErrorMessage && (
                      <div className="flex items-start gap-2 text-xs text-[#B91C1C] dark:text-rose-300 bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/60 rounded px-2.5 py-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span className="break-words">
                          {item.lastErrorCode ? `${item.lastErrorCode}: ` : ''}
                          {item.lastErrorMessage}
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Today's Hourly Pull Cadence + Active Sync Errors Feed */}
        <div className="lg:col-span-5 space-y-4">
          {/* Today's Hourly Pull Cadence Visual Bar Strip */}
          <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3.5 space-y-3 bg-slate-50/40 dark:bg-slate-950/40">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-xs font-bold text-[#0B2447] dark:text-slate-200">
                {isLo ? 'ຄວາມຖີ່ການດຶງຂໍ້ມູນລາຍຊົ່ວໂມງ (ມື້ນີ້)' : "Today's Hourly Pull Activity"}
              </h4>
              <div className="flex items-center gap-3 text-[11px] text-slate-600 dark:text-slate-400">
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-xs bg-[#15966B]" />
                  {isLo ? 'ສຳເລັດ' : 'OK'}
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-xs bg-[#D64545]" />
                  {isLo ? 'ຜິດພາດ' : 'Error'}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-16 gap-1 items-end h-16 pt-2">
              {snapshot.hourlyBuckets.slice(0, 16).map((b) => {
                const okHeightPct = b.successCount > 0 ? Math.max(18, Math.round((b.successCount / maxHourlyCount) * 100)) : 0;
                const errHeightPct = b.errorCount > 0 ? Math.max(18, Math.round((b.errorCount / maxHourlyCount) * 100)) : 0;
                return (
                  <div
                    key={b.hour}
                    title={`${b.label} · ${b.successCount} OK / ${b.errorCount} Err · ${b.punchesCommitted} punches`}
                    className="flex flex-col items-center justify-end h-full gap-0.5"
                  >
                    <div className="w-full flex-1 flex flex-col justify-end gap-0.5">
                      {errHeightPct > 0 && (
                        <div
                          className="w-full rounded-t-xs bg-[#D64545] dark:bg-rose-500 transition-all"
                          style={{ height: `${Math.min(50, errHeightPct)}%` }}
                        />
                      )}
                      {okHeightPct > 0 && (
                        <div
                          className="w-full rounded-t-xs bg-[#15966B] dark:bg-emerald-500 transition-all"
                          style={{ height: `${Math.min(100, okHeightPct)}%` }}
                        />
                      )}
                      {b.totalCount === 0 && (
                        <div className="w-full h-1 rounded-xs bg-slate-200 dark:bg-slate-800" />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="flex justify-between text-[10px] font-mono-tabular text-slate-500 dark:text-slate-400">
              <span>{snapshot.hourlyBuckets[0]?.label || '06:00'}</span>
              <span>12:00</span>
              <span>17:00</span>
              <span>{snapshot.hourlyBuckets[Math.min(15, snapshot.hourlyBuckets.length - 1)]?.label || '21:00'}</span>
            </div>
          </div>

          {/* Sync Errors Queue */}
          <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <div className="px-3.5 py-2.5 bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <h4 className="text-xs font-bold text-[#0B2447] dark:text-slate-200 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 text-[#D64545] dark:text-rose-400" />
                <span>
                  {isLo
                    ? `ລາຍການຂໍ້ຜິດພາດການຊິງຄ໌ (${snapshot.summary.unresolvedErrorCount})`
                    : `Sync Error Stream (${snapshot.summary.unresolvedErrorCount})`}
                </span>
              </h4>
            </div>

            {visibleErrors.length === 0 ? (
              <div className="p-5 text-center space-y-1 bg-white dark:bg-slate-900">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#15966B] dark:text-emerald-400">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    {isLo
                      ? 'ບໍ່ພົບຂໍ້ຜິດພາດການຊິງຄ໌ໃນຂອບເຂດນີ້'
                      : 'Zero sync errors detected in current scope'}
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  {isLo
                    ? 'ທຸກເຄື່ອງສະແກນນິ້ວມື ແລະ ໃບໜ້າພ້ອມເຮັດວຽກປົກກະຕິ.'
                    : 'All fingerprint and facial recognition pulls are clean.'}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800 bg-white dark:bg-slate-900">
                {visibleErrors.map((errLog) => {
                  const isRetrying = busyKey === `retry-${errLog.id}`;
                  return (
                    <div key={errLog.id} className="p-3 space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-bold font-mono-tabular text-slate-950 dark:text-white">
                              {errLog.deviceIdentifier}
                            </span>
                            <StatusBadge status={errLog.status} />
                          </div>
                          <div className="text-[11px] font-mono-tabular text-slate-600 dark:text-slate-400 mt-0.5">
                            {formatVientianeDateTime(errLog.startedAt)} · {MODALITY_TEXT[errLog.modality]?.[lang] || errLog.modality} · {errLog.retryCount}/{errLog.maxRetries} {isLo ? 'ຄັ້ງ' : 'retries'}
                          </div>
                        </div>

                        {canManageHr && (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={isRetrying || pullingAll}
                            onClick={() =>
                              runLivePull({
                                device: resolveDeviceForError(errLog),
                                syncTrigger: 'MANUAL_RETRY',
                                parentLog: errLog
                              })
                            }
                            className="whitespace-nowrap shrink-0"
                          >
                            <RotateCcw className={`w-3 h-3 ${isRetrying ? 'animate-spin' : ''}`} />
                            <span>{isLo ? 'ລອງຄືນ' : 'Retry'}</span>
                          </Button>
                        )}
                      </div>

                      <div className="text-xs text-[#B91C1C] dark:text-rose-300 break-words">
                        <span className="font-mono-tabular font-semibold">
                          {errLog.errorCode || 'SYNC_ERROR'}:
                        </span>{' '}
                        {errLog.errorMessage || (isLo ? 'ບໍ່ສາມາດເຊື່ອມຕໍ່ອຸປະກອນໄດ້' : 'Unable to pull attendance batch')}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
