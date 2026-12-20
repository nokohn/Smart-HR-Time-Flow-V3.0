import React from 'react';
import {
  apiFetch,
  saveScopedDoc,
  updateScopedDoc,
  writeAuditLog
} from '../services/firestoreService';
import type {
  AttendanceDeviceRecord,
  AttendanceEventRecord,
  BiometricModality,
  EmployeeRecord,
  LanguageCode,
  UserProfile
} from '../types/enterprise';
import {
  buildFingerprintPunchIdempotencyKey,
  computeDeviceAutoSyncTiming,
  isDeviceEligibleForAutoSync
} from '../utils/biometricAutoSync';
import {
  getBiometricAutoSyncSnapshot,
  registerAutoSyncTriggerHandler,
  updateBiometricAutoSyncState,
  useBiometricAutoSyncState
} from '../utils/biometricAutoSyncStore';
import { dispatchSmartNotice } from '../utils/smartNotice';
import { isLocalBridgeUrl, pullLocalK50AttLog } from '../utils/zktecoLanBridge';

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

function canProfileSyncDevice(profile: UserProfile, device: AttendanceDeviceRecord): boolean {
  if (profile.roleTemplate === 'SUPER_ADMIN' || profile.roleTemplate === 'HR_ADMIN') {
    return true;
  }
  if (profile.roleTemplate === 'DEPARTMENT_ADMIN') {
    if (device.departmentId === profile.departmentId) return true;
    if (Array.isArray(profile.departmentScopes) && profile.departmentScopes.includes(device.departmentId)) {
      return true;
    }
  }
  return false;
}

/**
 * Single centralized automatic synchronization engine for fingerprint/biometric scanners.
 * Mounted once at the App root so scheduled background syncs run reliably without duplication
 * across dashboard and HRM widgets.
 */
export function useBiometricAutoSyncRunner(params: {
  profile: UserProfile | null;
  lang: LanguageCode;
  devices: AttendanceDeviceRecord[];
  attendanceEvents: AttendanceEventRecord[];
  employees: EmployeeRecord[];
  suspended?: boolean;
}): void {
  const { profile, lang, devices, attendanceEvents, employees, suspended = false } = params;
  const autoSyncState = useBiometricAutoSyncState();

  const devicesRef = React.useRef(devices);
  const eventsRef = React.useRef(attendanceEvents);
  const employeesRef = React.useRef(employees);
  const profileRef = React.useRef(profile);
  const langRef = React.useRef(lang);
  const inFlightRef = React.useRef<Set<string>>(new Set());

  devicesRef.current = devices;
  eventsRef.current = attendanceEvents;
  employeesRef.current = employees;
  profileRef.current = profile;
  langRef.current = lang;

  const isAuthorizedAdmin = Boolean(
    profile &&
      !suspended &&
      profile.status === 'ACTIVE' &&
      profile.departmentId !== 'UNASSIGNED' &&
      ['SUPER_ADMIN', 'HR_ADMIN', 'DEPARTMENT_ADMIN'].includes(profile.roleTemplate)
  );

  const syncSingleDevice = React.useCallback(async (device: AttendanceDeviceRecord): Promise<number> => {
    const activeProfile = profileRef.current;
    if (!activeProfile) return 0;
    if (inFlightRef.current.has(device.id)) return 0;

    inFlightRef.current.add(device.id);
    const attemptStartedMs = Date.now();

    updateBiometricAutoSyncState((prev) => ({
      ...prev,
      runningNow: true,
      byDevice: {
        ...prev.byDevice,
        [device.id]: {
          ...(prev.byDevice[device.id] || { consecutiveFailures: 0 }),
          syncing: true,
          lastAttemptMs: attemptStartedMs
        }
      }
    }));

    try {
      const modality: BiometricModality =
        device.modality ||
        (device.model.toLowerCase().includes('face') ? 'FACE_RECOGNITION' : 'FINGERPRINT');

      const existingKeys = eventsRef.current
        .map((e) => e.idempotencyKey)
        .filter(Boolean)
        .slice(0, 2000);

      let res: SyncApiResponse;
      if (isLocalBridgeUrl(device.gatewayEndpoint)) {
        const bridgeStartedAt = new Date().toISOString();
        const pull = await pullLocalK50AttLog(device.gatewayEndpoint || '');
        const bridgeCompletedAt = new Date().toISOString();
        if (!pull.ok) {
          res = {
            status: 'FAILED',
            recordsFetched: 0,
            recordsCommitted: 0,
            duplicatesSkipped: 0,
            nextRetryCount: 0,
            biometricTemplatesCollected: 0,
            errorCode: 'LOCAL_BRIDGE_UNREACHABLE',
            errorMessage: pull.error || 'Office PC K50 bridge (127.0.0.1) is not running.',
            parsedEvents: [],
            startedAt: bridgeStartedAt,
            completedAt: bridgeCompletedAt,
            latencyMs: pull.latencyMs
          };
        } else if (!pull.rawBatchText.trim()) {
          res = {
            status: 'SUCCESS',
            recordsFetched: 0,
            recordsCommitted: 0,
            duplicatesSkipped: 0,
            nextRetryCount: 0,
            biometricTemplatesCollected: 0,
            parsedEvents: [],
            startedAt: bridgeStartedAt,
            completedAt: bridgeCompletedAt,
            latencyMs: pull.latencyMs
          };
        } else {
          res = await apiFetch<SyncApiResponse>('/api/v1/attendance/devices/sync', activeProfile, {
            method: 'POST',
            body: JSON.stringify({
              deviceId: device.id,
              departmentId: device.departmentId || activeProfile.departmentId || 'ADM-FIN',
              deviceIdentifier: device.deviceIdentifier,
              deviceModel: device.model,
              modality,
              connectionStatus: device.connectionStatus,
              gatewayEndpoint: '',
              syncTrigger: 'SCHEDULED',
              retryCount: 0,
              maxRetries: 3,
              forceOverride: false,
              rawBatchText: pull.rawBatchText,
              existingIdempotencyKeys: existingKeys
            })
          });
        }
      } else {
        res = await apiFetch<SyncApiResponse>('/api/v1/attendance/devices/sync', activeProfile, {
          method: 'POST',
          body: JSON.stringify({
            deviceId: device.id,
            departmentId: device.departmentId || activeProfile.departmentId || 'ADM-FIN',
            deviceIdentifier: device.deviceIdentifier,
            deviceModel: device.model,
            modality,
            connectionStatus: device.connectionStatus,
            gatewayEndpoint: device.gatewayEndpoint || '',
            syncTrigger: 'SCHEDULED',
            retryCount: 0,
            maxRetries: 3,
            forceOverride: false,
            existingIdempotencyKeys: existingKeys
          })
        });
      }

      const nowIso = new Date().toISOString();
      const existingKeySet = new Set(existingKeys);
      let committedCount = 0;
      let unmatchedSkipped = 0;

      if (res.parsedEvents && res.parsedEvents.length > 0) {
        const emps = employeesRef.current;
        for (const evt of res.parsedEvents) {
          const idempKey = buildFingerprintPunchIdempotencyKey(
            evt.devicePin,
            evt.workDate,
            evt.eventType,
            evt.timestampIso
          );
          if (existingKeySet.has(idempKey)) continue;

          const matchedEmp = emps.find(
            (e) =>
              e.employeeCode === evt.devicePin ||
              e.sourceRefNo === evt.devicePin ||
              e.id === evt.devicePin
          );
          if (!matchedEmp) {
            unmatchedSkipped += 1;
            continue;
          }
          existingKeySet.add(idempKey);
          const attId = `att-${idempKey.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 56)}`;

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
            createdAt: nowIso,
            createdBy: activeProfile.uid,
            version: 1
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
          ? `${unmatchedSkipped} device punch(es) skipped: PIN did not match any active LHSE employee record.`
          : undefined);

      const logId = `synclog-auto-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const logPayload: Record<string, unknown> = {
        id: logId,
        organizationId: 'LHSE',
        departmentId: device.departmentId || activeProfile.departmentId || 'ADM-FIN',
        deviceId: device.id,
        deviceIdentifier: device.deviceIdentifier,
        deviceModel: device.model,
        modality,
        syncTrigger: 'SCHEDULED',
        status: effectiveStatus,
        recordsFetched: res.recordsFetched,
        recordsCommitted: committedCount,
        duplicatesSkipped: res.duplicatesSkipped,
        retryCount: res.nextRetryCount,
        maxRetries: 3,
        latencyMs: res.latencyMs,
        biometricTemplatesCollected: 0,
        startedAt: res.startedAt || nowIso,
        completedAt: res.completedAt || nowIso,
        createdAt: nowIso,
        createdBy: activeProfile.uid
      };
      if (effectiveErrorCode) logPayload.errorCode = effectiveErrorCode;
      if (effectiveErrorMessage) logPayload.errorMessage = effectiveErrorMessage.slice(0, 480);

      await saveScopedDoc('device_sync_logs', logId, logPayload);

      await updateScopedDoc('devices', device.id, {
        lastSyncAt: res.completedAt || nowIso,
        lastSyncStatus: effectiveStatus === 'FAILED' ? 'FAILED' : 'SUCCESS',
        lastSyncError: effectiveErrorMessage ? effectiveErrorMessage.slice(0, 480) : ''
      });

      const finalCommitted = committedCount;
      await writeAuditLog(
        activeProfile,
        'DEVICE_AUTO_SYNC',
        'DEVICE_SYNC_LOG',
        logId,
        effectiveStatus === 'FAILED' ? 'FAILED' : 'SUCCESS',
        `${device.deviceIdentifier} (${modality}) AUTO -> ${effectiveStatus} (${finalCommitted} committed, ${unmatchedSkipped} unmatched skipped)`,
        device.departmentId || activeProfile.departmentId
      );

      updateBiometricAutoSyncState((prev) => {
        const prevDev = prev.byDevice[device.id] || { consecutiveFailures: 0 };
        const succeeded = effectiveStatus === 'SUCCESS' || effectiveStatus === 'PARTIAL';
        return {
          ...prev,
          lastCycleAt: res.completedAt || nowIso,
          lastCycleSummary: `${device.deviceIdentifier}: ${effectiveStatus} (+${finalCommitted})`,
          totalAutoCycles: prev.totalAutoCycles + 1,
          totalAutoCommitted: prev.totalAutoCommitted + finalCommitted,
          byDevice: {
            ...prev.byDevice,
            [device.id]: {
              syncing: false,
              lastAttemptMs: Date.now(),
              lastOutcome: effectiveStatus,
              lastCommitted: finalCommitted,
              lastError: succeeded ? undefined : effectiveErrorMessage || effectiveErrorCode,
              consecutiveFailures: succeeded ? 0 : prevDev.consecutiveFailures + 1,
              cooldownUntilMs: undefined
            }
          }
        };
      });

      if (finalCommitted > 0) {
        const isLo = langRef.current === 'lo';
        dispatchSmartNotice({
          kind: 'incoming',
          category: 'ATTENDANCE',
          message: isLo
            ? `ຊິງຄ໌ເຄື່ອງສະແກນ ${device.deviceIdentifier} ອັດຕະໂນມັດສຳເລັດ (+${finalCommitted} ລາຍການ)`
            : `Auto-synced ${device.deviceIdentifier} (+${finalCommitted} punches)`,
          source: 'REMOTE',
          showBanner: true,
          playSound: false
        });
      }

      return finalCommitted;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Auto-sync error';
      const isPolicyBlock =
        msg.includes('403') ||
        msg.toLowerCase().includes('allowlist') ||
        msg.toLowerCase().includes('blocked') ||
        msg.toLowerCase().includes('denied');

      updateBiometricAutoSyncState((prev) => {
        const prevDev = prev.byDevice[device.id] || { consecutiveFailures: 0 };
        return {
          ...prev,
          lastCycleAt: new Date().toISOString(),
          lastCycleSummary: `${device.deviceIdentifier}: ${msg.slice(0, 80)}`,
          byDevice: {
            ...prev.byDevice,
            [device.id]: {
              syncing: false,
              lastAttemptMs: Date.now(),
              lastOutcome: 'FAILED',
              lastError: msg.slice(0, 240),
              consecutiveFailures: prevDev.consecutiveFailures + 1,
              cooldownUntilMs: isPolicyBlock ? Date.now() + 10 * 60_000 : undefined
            }
          }
        };
      });
      return 0;
    } finally {
      inFlightRef.current.delete(device.id);
      if (inFlightRef.current.size === 0) {
        updateBiometricAutoSyncState((prev) => ({ ...prev, runningNow: false }));
      }
    }
  }, []);

  const runCycle = React.useCallback(
    async (forceAllEligible = false) => {
      const activeProfile = profileRef.current;
      if (!activeProfile) return;
      const snap = getBiometricAutoSyncSnapshot();
      if (!forceAllEligible && !snap.enabled) return;
      if (!forceAllEligible && typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return;
      }

      const nowMs = Date.now();
      const eligible = devicesRef.current.filter(
        (d) => isDeviceEligibleForAutoSync(d) && canProfileSyncDevice(activeProfile, d)
      );

      for (const dev of eligible) {
        if (inFlightRef.current.has(dev.id)) continue;
        const devRuntime = getBiometricAutoSyncSnapshot().byDevice[dev.id];
        if (!forceAllEligible) {
          const timing = computeDeviceAutoSyncTiming(dev, nowMs, {
            lastAttemptMs: devRuntime?.lastAttemptMs,
            consecutiveFailures: devRuntime?.consecutiveFailures,
            cooldownUntilMs: devRuntime?.cooldownUntilMs
          });
          if (!timing.dueNow) continue;
        }
        await syncSingleDevice(dev);
      }
    },
    [syncSingleDevice]
  );

  // Register immediate trigger handler for UI widgets
  React.useEffect(() => {
    if (!isAuthorizedAdmin) {
      registerAutoSyncTriggerHandler(null);
      return;
    }
    registerAutoSyncTriggerHandler(() => runCycle(true));
    return () => {
      registerAutoSyncTriggerHandler(null);
    };
  }, [isAuthorizedAdmin, runCycle]);

  // Background polling loop (checks due schedules every 5 seconds)
  React.useEffect(() => {
    if (!isAuthorizedAdmin || !autoSyncState.enabled) return;

    const initialTimer = window.setTimeout(() => {
      void runCycle(false);
    }, 3500);

    const intervalId = window.setInterval(() => {
      void runCycle(false);
    }, 5000);

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void runCycle(false);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [isAuthorizedAdmin, autoSyncState.enabled, runCycle]);
}
