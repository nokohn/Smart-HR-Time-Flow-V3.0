import React from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Cpu,
  Download,
  Eye,
  Fingerprint,
  Laptop,
  Plus,
  RefreshCw,
  RotateCcw,
  ScanFace,
  Settings2,
  ShieldCheck,
  Terminal,
  Upload,
  Wifi
} from 'lucide-react';
import {
  Button,
  EmptyState,
  Input,
  Modal,
  SearchBox,
  Select,
  StatusBadge
} from '../ui';
import {
  apiFetch,
  formatDepartmentCode,
  formatVientianeDateTime,
  saveScopedDoc,
  updateScopedDoc,
  writeAuditLog
} from '../../services/firestoreService';
import type {
  AttendanceDeviceRecord,
  AttendanceEventRecord,
  BiometricModality,
  DeviceSyncLogRecord,
  EmployeeRecord,
  LanguageCode,
  OrganizationalUnit,
  UserProfile
} from '../../types/enterprise';
import { useToast } from '../../hooks/useToast';
import {
  AUTO_SYNC_SCHEDULE_OPTIONS,
  FINGERPRINT_DEVICE_PRESETS,
  parseSyncScheduleMinutes
} from '../../utils/biometricAutoSync';
import {
  buildK50DiagnosticCommand,
  buildLocalBridgeEndpoint,
  buildWindowsK50BridgeScript,
  isLocalBridgeUrl,
  isValidBridgeLoopbackPort,
  isValidIpv4Address,
  isValidTcpPort,
  probeLocalK50Bridge,
  pullLocalK50AttLog,
  sanitizeDeviceIdentifier,
  triggerScriptDownload,
  type LocalBridgeHealthResult
} from '../../utils/zktecoLanBridge';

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

const MODALITY_LABELS: Record<BiometricModality, { lo: string; en: string }> = {
  FINGERPRINT: { lo: 'ສະແກນລາຍນິ້ວມື', en: 'Fingerprint' },
  FACE_RECOGNITION: { lo: 'ສະແກນໃບໜ້າ', en: 'Face Recognition' },
  MULTI_BIOMETRIC: { lo: 'ນິ້ວມື + ໃບໜ້າ', en: 'Multi-Biometric' },
  USB_FALLBACK: { lo: 'USB Fallback', en: 'USB Fallback' }
};

function ModalityIcon({ modality }: { modality?: BiometricModality }) {
  switch (modality) {
    case 'FACE_RECOGNITION':
      return <ScanFace className="w-4 h-4 text-[#4338CA] dark:text-indigo-400 shrink-0" />;
    case 'MULTI_BIOMETRIC':
      return <Cpu className="w-4 h-4 text-[#0F766E] dark:text-teal-400 shrink-0" />;
    case 'USB_FALLBACK':
      return <Upload className="w-4 h-4 text-[#D97706] dark:text-amber-400 shrink-0" />;
    case 'FINGERPRINT':
    default:
      return <Fingerprint className="w-4 h-4 text-[#0755AD] dark:text-sky-400 shrink-0" />;
  }
}

export const DeviceSyncLogViewer: React.FC<{
  id?: string;
  profile: UserProfile;
  lang: LanguageCode;
  devices: AttendanceDeviceRecord[];
  deviceSyncLogs: DeviceSyncLogRecord[];
  attendanceEvents: AttendanceEventRecord[];
  employees: EmployeeRecord[];
  units: OrganizationalUnit[];
  canManageHr: boolean;
}> = ({
  id = 'biometric-sync-viewer',
  profile,
  lang,
  devices,
  deviceSyncLogs,
  attendanceEvents,
  employees,
  units,
  canManageHr
}) => {
  const { pushToast } = useToast();

  // Filter state
  const [search, setSearch] = React.useState('');
  const [modalityFilter, setModalityFilter] = React.useState<string>('ALL');
  const [statusFilter, setStatusFilter] = React.useState<string>('ALL');
  const [deviceFilter, setDeviceFilter] = React.useState<string>('ALL');

  // Active async operation IDs
  const [busyKey, setBusyKey] = React.useState<string | null>(null);
  const [batchRetrying, setBatchRetrying] = React.useState(false);

  // Inspect / Manual Batch Retry Modal
  const [inspectedLog, setInspectedLog] = React.useState<DeviceSyncLogRecord | null>(null);
  const [retryBatchText, setRetryBatchText] = React.useState('');

  // Terminal Register / Configure Modal
  const [devModalOpen, setDevModalOpen] = React.useState(false);
  const [editingDevice, setEditingDevice] = React.useState<AttendanceDeviceRecord | null>(null);
  const [devIdentifier, setDevIdentifier] = React.useState('');
  const [devModel, setDevModel] = React.useState('ZKTeco K50');
  const [devModality, setDevModality] = React.useState<BiometricModality>('FINGERPRINT');
  const [devDeptId, setDevDeptId] = React.useState(profile.departmentId || 'ADM-FIN');
  const [devProtocol, setDevProtocol] = React.useState('ADMS Push / LAN Gateway (TCP 4370)');
  const [devEndpoint, setDevEndpoint] = React.useState('');
  const [devStatus, setDevStatus] = React.useState<AttendanceDeviceRecord['connectionStatus']>('ONLINE');
  const [devSchedule, setDevSchedule] = React.useState('Every 5m');
  const [devAutoSyncEnabled, setDevAutoSyncEnabled] = React.useState(true);

  // Office PC Local LAN Bridge (ZKTeco K50) Setup & Connect Modal
  const [k50WizardOpen, setK50WizardOpen] = React.useState(false);
  const [k50Ip, setK50Ip] = React.useState('192.168.1.201');
  const [k50Port, setK50Port] = React.useState('4370');
  const [k50BridgePort, setK50BridgePort] = React.useState('4371');
  const [k50DeviceId, setK50DeviceId] = React.useState('ZK-K50-LHSE-01');
  const [k50DeptId, setK50DeptId] = React.useState(profile.departmentId || 'ADM-FIN');
  const [k50Schedule, setK50Schedule] = React.useState('Every 5m');
  const [k50Probing, setK50Probing] = React.useState(false);
  const [k50Saving, setK50Saving] = React.useState(false);
  const [k50Health, setK50Health] = React.useState<LocalBridgeHealthResult | null>(null);
  const [copiedCmdKey, setCopiedCmdKey] = React.useState<string | null>(null);

  const sortedLogs = React.useMemo(
    () =>
      [...deviceSyncLogs].sort((a, b) =>
        (b.startedAt || b.createdAt).localeCompare(a.startedAt || a.createdAt)
      ),
    [deviceSyncLogs]
  );

  const filteredLogs = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return sortedLogs.filter((log) => {
      if (modalityFilter !== 'ALL' && log.modality !== modalityFilter) return false;
      if (statusFilter !== 'ALL' && log.status !== statusFilter) return false;
      if (deviceFilter !== 'ALL' && log.deviceId !== deviceFilter) return false;
      if (!q) return true;
      return (
        (log.deviceIdentifier || '').toLowerCase().includes(q) ||
        (log.deviceModel || '').toLowerCase().includes(q) ||
        (log.errorCode || '').toLowerCase().includes(q) ||
        (log.errorMessage || '').toLowerCase().includes(q) ||
        (log.syncTrigger || '').toLowerCase().includes(q)
      );
    });
  }, [sortedLogs, modalityFilter, statusFilter, deviceFilter, search]);

  const metrics = React.useMemo(() => {
    const total = sortedLogs.length;
    const success = sortedLogs.filter((l) => l.status === 'SUCCESS').length;
    const failed = sortedLogs.filter((l) => l.status === 'FAILED' || l.status === 'PARTIAL').length;
    const committed = sortedLogs.reduce((sum, l) => sum + (l.recordsCommitted || 0), 0);
    return { total, success, failed, committed };
  }, [sortedLogs]);

  const failedLogs = React.useMemo(
    () => sortedLogs.filter((l) => l.status === 'FAILED' || l.status === 'PARTIAL'),
    [sortedLogs]
  );

  const existingEventKeys = React.useMemo(
    () => attendanceEvents.map((e) => e.idempotencyKey).filter(Boolean),
    [attendanceEvents]
  );

  const openRegisterDevice = (dev?: AttendanceDeviceRecord) => {
    if (dev) {
      setEditingDevice(dev);
      setDevIdentifier(dev.deviceIdentifier);
      setDevModel(dev.model);
      setDevModality(dev.modality || (dev.model.toLowerCase().includes('face') ? 'FACE_RECOGNITION' : 'FINGERPRINT'));
      setDevDeptId(dev.departmentId || profile.departmentId || 'ADM-FIN');
      setDevProtocol(dev.protocol || 'ADMS Push / LAN Gateway');
      setDevEndpoint(dev.gatewayEndpoint || '');
      setDevStatus(dev.connectionStatus);
      const parsedMins = parseSyncScheduleMinutes(dev.syncSchedule);
      const matchedOpt = AUTO_SYNC_SCHEDULE_OPTIONS.find((o) => o.minutes === parsedMins);
      setDevSchedule(matchedOpt ? matchedOpt.value : dev.syncSchedule || 'Every 5m');
      setDevAutoSyncEnabled(dev.autoSyncEnabled !== false && parsedMins !== null);
    } else {
      setEditingDevice(null);
      setDevIdentifier(`ZK-FP-LHSE-${String(devices.length + 1).padStart(2, '0')}`);
      setDevModel('ZKTeco K50');
      setDevModality('FINGERPRINT');
      setDevDeptId(profile.departmentId || 'ADM-FIN');
      setDevProtocol('ADMS Push / LAN Gateway (TCP 4370)');
      setDevEndpoint('');
      setDevStatus('ONLINE');
      setDevSchedule('Every 5m');
      setDevAutoSyncEnabled(true);
    }
    setDevModalOpen(true);
  };

  const applyFingerprintPreset = (presetId: string) => {
    const preset = FINGERPRINT_DEVICE_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    if (!editingDevice) {
      setDevIdentifier(`${preset.defaultIdentifierPrefix}-${String(devices.length + 1).padStart(2, '0')}`);
    }
    setDevModel(preset.model);
    setDevModality(preset.modality);
    setDevProtocol(preset.protocol);
    setDevSchedule(preset.defaultSchedule);
    setDevAutoSyncEnabled(true);
  };

  const handleSaveDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageHr || !devIdentifier.trim() || !devModel.trim()) return;
    const now = new Date().toISOString();
    const idSlug =
      editingDevice?.id ||
      `dev-${devIdentifier.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 48)}-${Date.now().toString().slice(-4)}`;

    const effectiveSchedule = devAutoSyncEnabled
      ? devSchedule.trim() && devSchedule !== 'Manual'
        ? devSchedule.trim()
        : 'Every 5m'
      : 'Manual';

    const payload: Record<string, unknown> = {
      id: idSlug,
      organizationId: 'LHSE',
      departmentId: devDeptId,
      deviceIdentifier: devIdentifier.trim(),
      model: devModel.trim(),
      modality: devModality,
      gatewayEndpoint: devEndpoint.trim(),
      firmwareVersion: editingDevice?.firmwareVersion || 'ZKTeco Push SDK v2.4',
      protocol: devProtocol.trim() || 'ADMS Push / LAN Gateway',
      connectionStatus: devStatus,
      syncSchedule: effectiveSchedule,
      autoSyncEnabled: devAutoSyncEnabled && effectiveSchedule !== 'Manual',
      lastSyncStatus: editingDevice?.lastSyncStatus || (devStatus === 'NOT_CONFIGURED' ? 'NOT_CONFIGURED' : 'PENDING'),
      createdAt: editingDevice?.createdAt || now,
      createdBy: editingDevice?.createdBy || profile.uid,
      version: (editingDevice?.version || 0) + 1
    };
    if (editingDevice?.lastSyncAt) payload.lastSyncAt = editingDevice.lastSyncAt;
    if (editingDevice?.lastSyncError) payload.lastSyncError = editingDevice.lastSyncError;

    await saveScopedDoc('devices', idSlug, payload);
    await writeAuditLog(
      profile,
      editingDevice ? 'DEVICE_UPDATED' : 'DEVICE_REGISTERED',
      'ATTENDANCE_DEVICE',
      idSlug,
      'SUCCESS',
      `${devIdentifier.trim()} (${devModality}) — ${devStatus}`,
      devDeptId
    );
    pushToast(
      'success',
      editingDevice
        ? lang === 'lo'
          ? 'ອັບເດດຂໍ້ມູນອຸປະກອນແລ້ວ'
          : 'Terminal configuration updated'
        : lang === 'lo'
        ? 'ລົງທະບຽນອຸປະກອນໃໝ່ແລ້ວ'
        : 'Biometric terminal registered'
    );
    setDevModalOpen(false);
  };

  const executeDeviceSync = async (opts: {
    device: AttendanceDeviceRecord;
    syncTrigger: 'MANUAL_SYNC' | 'MANUAL_RETRY';
    parentLog?: DeviceSyncLogRecord;
    rawBatchText?: string;
    forceOverride?: boolean;
  }) => {
    const { device, syncTrigger, parentLog, rawBatchText, forceOverride } = opts;
    const key = parentLog ? `retry-${parentLog.id}` : `sync-${device.id}`;
    setBusyKey(key);

    try {
      const modality: BiometricModality =
        device.modality ||
        parentLog?.modality ||
        (device.model.toLowerCase().includes('face') ? 'FACE_RECOGNITION' : 'FINGERPRINT');

      let res: SyncApiResponse;
      if (!rawBatchText?.trim() && isLocalBridgeUrl(device.gatewayEndpoint)) {
        const bridgeStartedAt = new Date().toISOString();
        const pull = await pullLocalK50AttLog(device.gatewayEndpoint || '');
        const bridgeCompletedAt = new Date().toISOString();
        if (!pull.ok) {
          res = {
            status: 'FAILED',
            recordsFetched: 0,
            recordsCommitted: 0,
            duplicatesSkipped: 0,
            nextRetryCount: syncTrigger === 'MANUAL_RETRY' ? (parentLog?.retryCount || 0) + 1 : 0,
            biometricTemplatesCollected: 0,
            errorCode: 'LOCAL_BRIDGE_UNREACHABLE',
            errorMessage:
              pull.error ||
              (lang === 'lo'
                ? 'ບໍ່ສາມາດເຊື່ອມຕໍ່ຕົວເຊື່ອມຕໍ່ K50 ໃນຄອມຫ້ອງການ (127.0.0.1) ໄດ້ ກະລຸນາເປີດ LHSE-K50-Bridge.ps1 ກ່ອນ.'
                : 'Cannot reach Office PC K50 bridge (127.0.0.1). Please run LHSE-K50-Bridge.ps1 first.'),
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
            nextRetryCount: parentLog?.retryCount || 0,
            biometricTemplatesCollected: 0,
            parsedEvents: [],
            startedAt: bridgeStartedAt,
            completedAt: bridgeCompletedAt,
            latencyMs: pull.latencyMs
          };
        } else {
          res = await apiFetch<SyncApiResponse>('/api/v1/attendance/devices/sync', profile, {
            method: 'POST',
            body: JSON.stringify({
              deviceId: device.id,
              departmentId: device.departmentId || profile.departmentId || 'ADM-FIN',
              deviceIdentifier: device.deviceIdentifier,
              deviceModel: device.model,
              modality,
              connectionStatus: device.connectionStatus,
              gatewayEndpoint: '',
              syncTrigger,
              retryCount: parentLog?.retryCount || 0,
              maxRetries: parentLog?.maxRetries || 3,
              forceOverride: Boolean(forceOverride),
              rawBatchText: pull.rawBatchText,
              existingIdempotencyKeys: existingEventKeys.slice(0, 2000)
            })
          });
        }
      } else {
        res = await apiFetch<SyncApiResponse>('/api/v1/attendance/devices/sync', profile, {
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
            forceOverride: Boolean(forceOverride),
            rawBatchText: rawBatchText?.trim() || undefined,
            existingIdempotencyKeys: existingEventKeys.slice(0, 2000)
          })
        });
      }

      const now = new Date().toISOString();

      // Commit any newly parsed punch events from gateway/buffered batch (zero biometric templates!)
      let committedCount = 0;
      let unmatchedSkipped = 0;
      if (res.parsedEvents && res.parsedEvents.length > 0) {
        for (const evt of res.parsedEvents) {
          const matchedEmp =
            employees.find((e) => e.employeeCode === evt.devicePin || e.sourceRefNo === evt.devicePin || e.id === evt.devicePin);
          if (!matchedEmp) {
            unmatchedSkipped += 1;
            continue;
          }
          const idempKey = `${evt.devicePin}_${evt.workDate}_${evt.eventType}_${evt.timestampIso}`;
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

      // Create new real-time sync log document in Firestore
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

      // Update parent log retry metadata if this was a retry of an existing failed log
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
        } else if (res.errorCode) {
          parentUpdate.errorCode = res.errorCode;
          parentUpdate.errorMessage = res.errorMessage || '';
        }
        await updateScopedDoc('device_sync_logs', parentLog.id, parentUpdate);
      }

      // Update terminal heartbeat & last sync telemetry
      await updateScopedDoc('devices', device.id, {
        lastSyncAt: now,
        lastSyncStatus: res.status === 'FAILED' ? 'FAILED' : 'SUCCESS',
        lastSyncError: res.errorMessage || '',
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
      );

      if (res.status === 'FAILED') {
        pushToast('error', res.errorMessage || `Sync failed (${res.errorCode})`);
      } else {
        pushToast(
          'success',
          `${device.deviceIdentifier}: ${res.status} (${res.recordsCommitted} committed, ${res.latencyMs}ms)`
        );
      }

      if (inspectedLog && parentLog?.id === inspectedLog.id) {
        setInspectedLog(null);
        setRetryBatchText('');
      }
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Device sync request failed');
    } finally {
      setBusyKey(null);
    }
  };

  const resolveDeviceForLog = (log: DeviceSyncLogRecord): AttendanceDeviceRecord => {
    const found = devices.find((d) => d.id === log.deviceId || d.deviceIdentifier === log.deviceIdentifier);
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

  const handleBatchRetryFailed = async () => {
    if (!canManageHr || failedLogs.length === 0) return;
    setBatchRetrying(true);
    try {
      for (const log of failedLogs.slice(0, 10)) {
        const dev = resolveDeviceForLog(log);
        await executeDeviceSync({
          device: dev,
          syncTrigger: 'MANUAL_RETRY',
          parentLog: log,
          forceOverride: log.retryCount >= log.maxRetries
        });
      }
    } finally {
      setBatchRetrying(false);
    }
  };

  const openK50OfficeWizard = () => {
    const existingK50 = devices.find(
      (d) =>
        d.model.toLowerCase().includes('k50') ||
        isLocalBridgeUrl(d.gatewayEndpoint)
    );
    if (existingK50) {
      setK50DeviceId(existingK50.deviceIdentifier || 'ZK-K50-LHSE-01');
      setK50DeptId(existingK50.departmentId || profile.departmentId || 'ADM-FIN');
      if (existingK50.gatewayEndpoint && isLocalBridgeUrl(existingK50.gatewayEndpoint)) {
        try {
          const u = new URL(existingK50.gatewayEndpoint);
          if (u.port) setK50BridgePort(u.port);
        } catch {
          // keep default bridge port
        }
      }
    } else {
      setK50DeviceId(`ZK-K50-LHSE-${String(devices.length + 1).padStart(2, '0')}`);
      setK50DeptId(profile.departmentId || 'ADM-FIN');
    }
    setK50Health(null);
    setK50WizardOpen(true);
  };

  const parsedK50Port = Number(k50Port);
  const parsedBridgePort = Number(k50BridgePort);
  const k50IpValid = isValidIpv4Address(k50Ip);
  const k50PortValid = isValidTcpPort(parsedK50Port);
  const k50BridgePortValid = isValidBridgeLoopbackPort(parsedBridgePort);
  const k50ConfigValid = k50IpValid && k50PortValid && k50BridgePortValid;
  const k50BridgeEndpoint = buildLocalBridgeEndpoint(k50BridgePortValid ? parsedBridgePort : 4371);
  const k50RunCommand = 'powershell -ExecutionPolicy Bypass -File "$HOME\\Downloads\\LHSE-K50-Bridge.ps1"';
  const k50DiagCommand = k50IpValid && k50PortValid ? buildK50DiagnosticCommand(k50Ip, parsedK50Port) : '';

  const handleCopySnippet = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCmdKey(key);
      window.setTimeout(() => setCopiedCmdKey((prev) => (prev === key ? null : prev)), 2000);
      pushToast('success', lang === 'lo' ? 'ຄັດລອກຄຳສັ່ງແລ້ວ' : 'Command copied');
    } catch {
      pushToast('error', lang === 'lo' ? 'ບໍ່ສາມາດຄັດລອກອັດຕະໂນມັດໄດ້' : 'Unable to copy to clipboard');
    }
  };

  const handleSaveK50AndDownloadBridge = async () => {
    if (!canManageHr || !k50ConfigValid) return;
    setK50Saving(true);
    try {
      const safeDevId = sanitizeDeviceIdentifier(k50DeviceId);
      const existing = devices.find(
        (d) =>
          d.deviceIdentifier.toLowerCase() === safeDevId.toLowerCase() ||
          isLocalBridgeUrl(d.gatewayEndpoint)
      );
      const now = new Date().toISOString();
      const idSlug =
        existing?.id ||
        `dev-${safeDevId.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 48)}-${Date.now().toString().slice(-4)}`;

      const payload: Record<string, unknown> = {
        id: idSlug,
        organizationId: 'LHSE',
        departmentId: k50DeptId,
        deviceIdentifier: safeDevId,
        model: 'ZKTeco K50',
        modality: 'FINGERPRINT',
        gatewayEndpoint: k50BridgeEndpoint,
        firmwareVersion: existing?.firmwareVersion || 'ZKTeco K50 TCP 4370 (Office LAN Bridge)',
        protocol: `Office PC LAN Bridge (${k50Ip.trim()}:${parsedK50Port})`,
        connectionStatus: 'ONLINE',
        syncSchedule: k50Schedule,
        autoSyncEnabled: k50Schedule !== 'Manual',
        lastSyncStatus: existing?.lastSyncStatus || 'PENDING',
        createdAt: existing?.createdAt || now,
        createdBy: existing?.createdBy || profile.uid,
        version: (existing?.version || 0) + 1
      };
      if (existing?.lastSyncAt) payload.lastSyncAt = existing.lastSyncAt;
      if (existing?.lastSyncError) payload.lastSyncError = existing.lastSyncError;

      await saveScopedDoc('devices', idSlug, payload);
      await writeAuditLog(
        profile,
        existing ? 'DEVICE_UPDATED' : 'DEVICE_REGISTERED',
        'ATTENDANCE_DEVICE',
        idSlug,
        'SUCCESS',
        `${safeDevId} (ZKTeco K50 Office LAN Bridge ${k50Ip.trim()}:${parsedK50Port})`,
        k50DeptId
      );

      const script = buildWindowsK50BridgeScript({
        ip: k50Ip.trim(),
        port: parsedK50Port,
        bridgePort: parsedBridgePort,
        deviceIdentifier: safeDevId,
        allowedOrigin: window.location.origin
      });
      triggerScriptDownload('LHSE-K50-Bridge.ps1', script);
      pushToast(
        'success',
        lang === 'lo'
          ? 'ບັນທຶກເຄື່ອງ ZKTeco K50 ແລະ ດາວໂຫຼດຕົວເຊື່ອມຕໍ່ LHSE-K50-Bridge.ps1 ສຳເລັດແລ້ວ'
          : 'Saved ZKTeco K50 terminal and downloaded LHSE-K50-Bridge.ps1'
      );
    } catch (err) {
      pushToast(
        'error',
        err instanceof Error
          ? err.message
          : lang === 'lo'
          ? 'ບໍ່ສາມາດບັນທຶກການຕັ້ງຄ່າເຄື່ອງ K50 ໄດ້'
          : 'Failed to save ZKTeco K50 terminal'
      );
    } finally {
      setK50Saving(false);
    }
  };

  const handleProbeK50Bridge = async () => {
    if (!k50BridgePortValid) return;
    setK50Probing(true);
    try {
      const result = await probeLocalK50Bridge(k50BridgeEndpoint);
      setK50Health(result);
      if (result.reachable && result.tcpOk) {
        pushToast(
          'success',
          lang === 'lo'
            ? `ເຊື່ອມຕໍ່ K50 (${result.ip}:${result.port}) ສຳເລັດ (${result.latencyMs ?? 0}ms)`
            : `Connected to K50 (${result.ip}:${result.port}) in ${result.latencyMs ?? 0}ms`
        );
      } else if (result.reachable && !result.tcpOk) {
        pushToast(
          'error',
          lang === 'lo'
            ? `ຕົວເຊື່ອມຕໍ່ໃນຄອມພ້ອມແລ້ວ ແຕ່ຍັງຕິດຕໍ່ TCP ${result.ip}:${result.port} ບໍ່ໄດ້`
            : `Office bridge is running, but K50 TCP ${result.ip}:${result.port} did not respond`
        );
      } else {
        pushToast(
          'error',
          lang === 'lo'
            ? 'ຍັງບໍ່ພົບ LHSE-K50-Bridge.ps1 ເປີດຢູ່ໃນຄອມພິວເຕີນີ້'
            : 'LHSE-K50-Bridge.ps1 is not running on this PC yet'
        );
      }
    } finally {
      setK50Probing(false);
    }
  };

  const handleSyncFromK50BridgeNow = async () => {
    const safeDevId = sanitizeDeviceIdentifier(k50DeviceId);
    const targetDevice: AttendanceDeviceRecord =
      devices.find(
        (d) =>
          d.deviceIdentifier.toLowerCase() === safeDevId.toLowerCase() ||
          isLocalBridgeUrl(d.gatewayEndpoint)
      ) || {
        id: `dev-${safeDevId.toLowerCase()}`,
        organizationId: 'LHSE',
        departmentId: k50DeptId,
        deviceIdentifier: safeDevId,
        model: 'ZKTeco K50',
        modality: 'FINGERPRINT',
        gatewayEndpoint: k50BridgeEndpoint,
        connectionStatus: 'ONLINE',
        syncSchedule: k50Schedule,
        autoSyncEnabled: k50Schedule !== 'Manual',
        createdAt: new Date().toISOString(),
        createdBy: profile.uid,
        version: 1
      };
    await executeDeviceSync({
      device: targetDevice,
      syncTrigger: 'MANUAL_SYNC'
    });
  };

  return (
    <section
      id={id}
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 border-t-2 border-t-[#0F766E] dark:border-t-teal-400 rounded-lg p-5 space-y-5"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <ScanFace className="w-5 h-5 text-[#0F766E] dark:text-teal-400" />
            <h3 className="text-base font-bold text-[#0B2447] dark:text-slate-100">
              {lang === 'lo'
                ? 'ບັນທຶກການຊິງຄ໌ເຄື່ອງສະແກນນິ້ວມື ແລະ ໃບໜ້າແບບ Real-Time'
                : 'Biometric & Face-Recognition Device Sync Log Viewer'}
            </h3>
          </div>
          <p className="text-xs text-slate-700 dark:text-slate-300 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 text-[#15966B] dark:text-emerald-400 font-medium">
              <ShieldCheck className="w-3.5 h-3.5" />
              {lang === 'lo'
                ? 'ເຊື່ອມຕໍ່ Firestore Real-Time · ບໍ່ເກັບຂໍ້ມູນຊີວະມິຕິ/ຮູບໃບໜ້າ (0 templates)'
                : 'Live Firestore stream · Metadata-only (0 biometric/face templates stored)'}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canManageHr && failedLogs.length > 0 && (
            <Button
              size="sm"
              variant="outline"
              disabled={batchRetrying || busyKey !== null}
              onClick={handleBatchRetryFailed}
            >
              <RotateCcw className={`w-3.5 h-3.5 ${batchRetrying ? 'animate-spin' : ''}`} />
              <span>
                {lang === 'lo'
                  ? `ລອງຊິງຄ໌ທີ່ຜິດພາດຄືນ (${failedLogs.length})`
                  : `Retry Failed (${failedLogs.length})`}
              </span>
            </Button>
          )}
          {canManageHr && (
            <Button size="sm" variant="outline" onClick={openK50OfficeWizard}>
              <Laptop className="w-3.5 h-3.5" />
              <span>
                {lang === 'lo' ? 'ເຊື່ອມຕໍ່ K50 ຈາກຄອມຫ້ອງການ' : 'Connect Office K50'}
              </span>
            </Button>
          )}
          {canManageHr && (
            <Button size="sm" onClick={() => openRegisterDevice()}>
              <Plus className="w-3.5 h-3.5" />
              <span>
                {lang === 'lo' ? 'ເພີ່ມເຄື່ອງສະແກນ' : 'Register Terminal'}
              </span>
            </Button>
          )}
        </div>
      </div>

      {/* Registered Biometric & Face-Recognition Terminals */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between text-xs font-semibold text-slate-600 dark:text-slate-300">
          <span>
            {lang === 'lo'
              ? `ອຸປະກອນທີ່ລົງທະບຽນ (${devices.length})`
              : `Registered Biometric & Face Terminals (${devices.length})`}
          </span>
        </div>

        {devices.length === 0 ? (
          <div className="p-4 rounded-md border border-dashed border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-300 flex flex-wrap items-center justify-between gap-2">
            <span>
              {lang === 'lo'
                ? 'ຍັງບໍ່ມີອຸປະກອນສະແກນລາຍນິ້ວມື ຫຼື ໃບໜ້າທີ່ລົງທະບຽນ.'
                : 'No biometric or face-recognition terminals registered yet.'}
            </span>
            {canManageHr && (
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" onClick={openK50OfficeWizard}>
                  <Laptop className="w-3.5 h-3.5" />{' '}
                  {lang === 'lo' ? 'ເຊື່ອມຕໍ່ K50 ຈາກຄອມຫ້ອງການ' : 'Connect Office K50'}
                </Button>
                <Button size="sm" variant="outline" onClick={() => openRegisterDevice()}>
                  <Plus className="w-3.5 h-3.5" /> {lang === 'lo' ? 'ລົງທະບຽນອຸປະກອນ' : 'Register Terminal'}
                </Button>
              </div>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {devices.map((dev) => {
              const modality: BiometricModality =
                dev.modality ||
                (dev.model.toLowerCase().includes('face') ? 'FACE_RECOGNITION' : 'FINGERPRINT');
              const isBusy = busyKey === `sync-${dev.id}`;
              return (
                <div
                  key={dev.id}
                  className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/35 p-3.5 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <ModalityIcon modality={modality} />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate font-mono-tabular">
                          {dev.deviceIdentifier}
                        </div>
                        <div className="text-xs text-slate-700 dark:text-slate-300 truncate">
                          {dev.model} · {MODALITY_LABELS[modality][lang]}
                        </div>
                      </div>
                    </div>
                    <StatusBadge status={dev.connectionStatus} />
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs text-slate-700 dark:text-slate-300 font-mono-tabular">
                    <div className="truncate" title={dev.gatewayEndpoint || (lang === 'lo' ? 'ຍັງບໍ່ໄດ້ຕັ້ງຄ່າ' : 'Not configured')}>
                      {lang === 'lo' ? 'ເຊື່ອມຕໍ່:' : 'GW:'} {dev.gatewayEndpoint || (lang === 'lo' ? 'ຍັງບໍ່ໄດ້ຕັ້ງຄ່າ' : 'Not configured')}
                    </div>
                    <div className="text-right truncate">
                      {dev.lastSyncAt
                        ? `${lang === 'lo' ? 'ຊິງຄ໌:' : 'Sync:'} ${formatVientianeDateTime(dev.lastSyncAt)}`
                        : `${lang === 'lo' ? 'ຮອບ:' : 'Sched:'} ${dev.syncSchedule || (lang === 'lo' ? 'ດ້ວຍມື' : 'Manual')}`}
                    </div>
                  </div>

                  {dev.lastSyncError && (
                    <div className="text-xs text-[#D64545] dark:text-rose-400 bg-rose-50/80 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/60 rounded px-2 py-1 truncate" title={dev.lastSyncError}>
                      {dev.lastSyncError}
                    </div>
                  )}

                  {canManageHr && (
                    <div className="flex items-center justify-end gap-1.5 pt-1 border-t border-slate-200/70 dark:border-slate-700/70">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => openRegisterDevice(dev)}
                      >
                        <Settings2 className="w-3.5 h-3.5" />
                        <span>{lang === 'lo' ? 'ຕັ້ງຄ່າ' : 'Configure'}</span>
                      </Button>
                      <Button
                        size="sm"
                        disabled={isBusy || batchRetrying}
                        onClick={() =>
                          executeDeviceSync({
                            device: dev,
                            syncTrigger: 'MANUAL_SYNC'
                          })
                        }
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${isBusy ? 'animate-spin' : ''}`} />
                        <span>{lang === 'lo' ? 'ຊິງຄ໌ດຽວນີ້' : 'Sync Now'}</span>
                      </Button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Sync Stream Metrics & Filters */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
        <div className="p-3 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/30">
          <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            {lang === 'lo' ? 'ບັນທຶກ Sync ທັງໝົດ' : 'Total Sync Runs'}
          </div>
          <div className="text-lg font-bold font-mono-tabular text-[#0B2447] dark:text-slate-100">
            {metrics.total}
          </div>
        </div>
        <div className="p-3 rounded-md border border-emerald-200/80 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20">
          <div className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">
            {lang === 'lo' ? 'ສຳເລັດ' : 'Succeeded'}
          </div>
          <div className="text-lg font-bold font-mono-tabular text-[#15966B] dark:text-emerald-300">
            {metrics.success}
          </div>
        </div>
        <div className="p-3 rounded-md border border-rose-200/80 dark:border-rose-900/60 bg-rose-50/40 dark:bg-rose-950/20">
          <div className="text-xs font-semibold text-rose-800 dark:text-rose-300">
            {lang === 'lo' ? 'ຜິດພາດ / ລໍຖ້າ Retry' : 'Failed / Needs Retry'}
          </div>
          <div className="text-lg font-bold font-mono-tabular text-[#D64545] dark:text-rose-300">
            {metrics.failed}
          </div>
        </div>
        <div className="p-3 rounded-md border border-blue-200/80 dark:border-blue-900/60 bg-blue-50/40 dark:bg-blue-950/20">
          <div className="text-xs font-semibold text-blue-800 dark:text-blue-300">
            {lang === 'lo' ? 'ບັນທຶກເວລາທີ່ Sync ແລ້ວ' : 'Punches Committed'}
          </div>
          <div className="text-lg font-bold font-mono-tabular text-[#0755AD] dark:text-sky-300">
            {metrics.committed}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
        <div className="md:col-span-4">
          <SearchBox
            value={search}
            onChange={setSearch}
            placeholder={
              lang === 'lo'
                ? 'ຄົ້ນຫາລະຫັດອຸປະກອນ, Error code...'
                : 'Search terminal ID, error code...'
            }
          />
        </div>
        <div className="md:col-span-3">
          <Select
            label={lang === 'lo' ? 'ອຸປະກອນ' : 'Terminal'}
            value={deviceFilter}
            onChange={(e) => setDeviceFilter(e.target.value)}
            options={[
              { value: 'ALL', label: lang === 'lo' ? 'ທຸກອຸປະກອນ' : 'All Terminals' },
              ...devices.map((d) => ({
                value: d.id,
                label: `${d.deviceIdentifier} (${d.model})`
              }))
            ]}
          />
        </div>
        <div className="md:col-span-3">
          <Select
            label={lang === 'lo' ? 'ປະເພດຊີວະມິຕິ' : 'Modality'}
            value={modalityFilter}
            onChange={(e) => setModalityFilter(e.target.value)}
            options={[
              { value: 'ALL', label: lang === 'lo' ? 'ທຸກປະເພດ' : 'All Modalities' },
              { value: 'FINGERPRINT', label: MODALITY_LABELS.FINGERPRINT[lang] },
              { value: 'FACE_RECOGNITION', label: MODALITY_LABELS.FACE_RECOGNITION[lang] },
              { value: 'MULTI_BIOMETRIC', label: MODALITY_LABELS.MULTI_BIOMETRIC[lang] },
              { value: 'USB_FALLBACK', label: MODALITY_LABELS.USB_FALLBACK[lang] }
            ]}
          />
        </div>
        <div className="md:col-span-2">
          <Select
            label={lang === 'lo' ? 'ສະຖານະ' : 'Status'}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            options={[
              { value: 'ALL', label: lang === 'lo' ? 'ທຸກສະຖານະ' : 'All Statuses' },
              { value: 'SUCCESS', label: lang === 'lo' ? 'ສຳເລັດ' : 'SUCCESS' },
              { value: 'PARTIAL', label: lang === 'lo' ? 'ສຳເລັດບາງສ່ວນ' : 'PARTIAL' },
              { value: 'FAILED', label: lang === 'lo' ? 'ລົ້ມເຫຼວ' : 'FAILED' },
              { value: 'RETRYING', label: lang === 'lo' ? 'ກຳລັງລອງໃໝ່' : 'RETRYING' }
            ]}
          />
        </div>
      </div>

      {/* Real-Time Sync Logs Table */}
      {filteredLogs.length === 0 ? (
        <EmptyState
          title={
            lang === 'lo'
              ? 'ຍັງບໍ່ມີປະຫວັດການຊິງຄ໌ອຸປະກອນ'
              : 'No device synchronization logs recorded yet'
          }
          description={
            lang === 'lo'
              ? 'ກົດ "ຊິງຄ໌ດຽວນີ້" ຢູ່ອຸປະກອນຂ້າງເທິງ ຫຼື ນຳເຂົ້າໄຟລ໌ USB ZKTeco ເພື່ອບັນທຶກ ແລະ ຕິດຕາມສະຖານະ Real-Time.'
              : 'Trigger "Sync Now" on any terminal above or upload a ZKTeco USB attendance log to stream real-time sync diagnostics and retry history.'
          }
        />
      ) : (
        <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
                  <th className="px-3 py-2.5 font-semibold">{lang === 'lo' ? 'ເວລາ' : 'Timestamp'}</th>
                  <th className="px-3 py-2.5 font-semibold">{lang === 'lo' ? 'ອຸປະກອນ / ປະເພດ' : 'Terminal & Modality'}</th>
                  <th className="px-3 py-2.5 font-semibold">{lang === 'lo' ? 'ທຣິກເກີ' : 'Trigger'}</th>
                  <th className="px-3 py-2.5 font-semibold text-right">{lang === 'lo' ? 'ດຶງ / ບັນທຶກ / ຊ້ຳ' : 'Fetched / Saved / Dup'}</th>
                  <th className="px-3 py-2.5 font-semibold text-right">{lang === 'lo' ? 'ຄວາມໄວ / Retry' : 'Latency / Retries'}</th>
                  <th className="px-3 py-2.5 font-semibold">{lang === 'lo' ? 'ສະຖານະ ແລະ ຂໍ້ຜິດພາດ' : 'Status & Diagnostics'}</th>
                  <th className="px-3 py-2.5 font-semibold text-right">{lang === 'lo' ? 'ຈັດການ' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredLogs.map((log) => {
                  const isRetryable = log.status === 'FAILED' || log.status === 'PARTIAL';
                  const isBusy = busyKey === `retry-${log.id}`;
                  const hitMax = log.retryCount >= log.maxRetries;

                  return (
                    <tr
                      key={log.id}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/35 transition-colors"
                    >
                      <td className="px-3 py-2.5 font-mono-tabular whitespace-nowrap text-slate-700 dark:text-slate-300">
                        {formatVientianeDateTime(log.startedAt)}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-2">
                          <ModalityIcon modality={log.modality} />
                          <div>
                            <div className="font-mono-tabular font-semibold text-slate-900 dark:text-slate-100">
                              {log.deviceIdentifier}
                            </div>
                            <div className="text-xs text-slate-700 dark:text-slate-300">
                              {log.deviceModel} · {MODALITY_LABELS[log.modality]?.[lang] || log.modality}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <div className="font-mono-tabular font-medium text-slate-700 dark:text-slate-300">
                          {lang === 'lo'
                            ? log.syncTrigger === 'MANUAL_RETRY'
                              ? 'ລອງຊິງຄ໌ຄືນດ້ວຍມື'
                              : log.syncTrigger === 'MANUAL_SYNC'
                              ? 'ສັ່ງຊິງຄ໌ດ້ວຍມື'
                              : log.syncTrigger === 'SCHEDULED'
                              ? 'ຊິງຄ໌ຕາມຕາຕະລາງ'
                              : log.syncTrigger === 'WEBHOOK'
                              ? 'ຊິງຄ໌ອັດຕະໂນມັດ'
                              : log.syncTrigger === 'USB_FALLBACK'
                              ? 'ນຳເຂົ້າຜ່ານ USB'
                              : log.syncTrigger
                            : log.syncTrigger}
                        </div>
                        {log.parentLogId && (
                          <div className="text-xs font-mono-tabular text-slate-600 dark:text-slate-300">
                            ↳ {log.parentLogId.slice(0, 14)}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono-tabular whitespace-nowrap">
                        <span className="text-slate-800 dark:text-slate-200 font-semibold">
                          {log.recordsFetched}
                        </span>
                        {' / '}
                        <span className="text-[#15966B] dark:text-emerald-400 font-semibold">
                          {log.recordsCommitted}
                        </span>
                        {' / '}
                        <span className="text-slate-700 dark:text-slate-300">{log.duplicatesSkipped}</span>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono-tabular whitespace-nowrap text-slate-600 dark:text-slate-300">
                        <div>{log.latencyMs}ms</div>
                        <div className="text-xs text-slate-700 dark:text-slate-300">
                          {log.retryCount}/{log.maxRetries} {lang === 'lo' ? 'ຄັ້ງ' : 'retries'}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 max-w-[260px]">
                        <div className="space-y-0.5">
                          <StatusBadge status={log.status} />
                          {(log.errorCode || log.errorMessage) && (
                            <div
                              className="text-xs text-slate-700 dark:text-slate-300 truncate"
                              title={log.errorMessage || log.errorCode}
                            >
                              {log.errorCode ? `${log.errorCode}: ` : ''}
                              {log.errorMessage || ''}
                            </div>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {canManageHr && isRetryable && (
                            <Button
                              size="sm"
                              variant={hitMax ? 'outline' : 'primary'}
                              disabled={isBusy || batchRetrying}
                              onClick={() =>
                                executeDeviceSync({
                                  device: resolveDeviceForLog(log),
                                  syncTrigger: 'MANUAL_RETRY',
                                  parentLog: log,
                                  forceOverride: hitMax
                                })
                              }
                            >
                              <RotateCcw className={`w-3 h-3 ${isBusy ? 'animate-spin' : ''}`} />
                              <span>
                                {hitMax
                                  ? lang === 'lo'
                                    ? 'ບັງຄັບ Retry'
                                    : 'Force Retry'
                                  : lang === 'lo'
                                  ? 'ລອງຄືນ'
                                  : 'Retry'}
                              </span>
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              setInspectedLog(log);
                              setRetryBatchText('');
                            }}
                            aria-label="Inspect sync log"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Register / Configure Biometric or Face-Recognition Terminal Modal */}
      <Modal
        open={devModalOpen}
        onClose={() => setDevModalOpen(false)}
        title={
          editingDevice
            ? lang === 'lo'
              ? 'ຕັ້ງຄ່າອຸປະກອນສະແກນ'
              : 'Configure Biometric / Face Terminal'
            : lang === 'lo'
            ? 'ລົງທະບຽນອຸປະກອນສະແກນໃໝ່'
            : 'Register Biometric / Face Terminal'
        }
      >
        <form onSubmit={handleSaveDevice} className="space-y-3">
          {/* Quick Fingerprint Scanner Hardware Presets */}
          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              {lang === 'lo' ? 'ເລືອກລຸ້ນເຄື່ອງສະແກນນິ້ວມືດ່ວນ' : 'Quick Fingerprint Scanner Presets'}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {FINGERPRINT_DEVICE_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyFingerprintPreset(preset.id)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                    devModel === preset.model
                      ? 'bg-[#0755AD] text-white border-[#0755AD]'
                      : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-[#0755AD]'
                  }`}
                >
                  {lang === 'lo' ? preset.labelLo : preset.labelEn}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label={lang === 'lo' ? 'ລະຫັດອຸປະກອນ' : 'Device Identifier'}
              value={devIdentifier}
              onChange={(e) => setDevIdentifier(e.target.value)}
              placeholder="ZK-FP-LHSE-01"
              required
            />
            <Input
              label={lang === 'lo' ? 'ລຸ້ນອຸປະກອນ' : 'Hardware Model'}
              value={devModel}
              onChange={(e) => setDevModel(e.target.value)}
              placeholder="ZKTeco K50"
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select
              label={lang === 'lo' ? 'ປະເພດຊີວະມິຕິ' : 'Biometric Modality'}
              value={devModality}
              onChange={(e) => setDevModality(e.target.value as BiometricModality)}
              options={[
                { value: 'FINGERPRINT', label: MODALITY_LABELS.FINGERPRINT[lang] },
                { value: 'MULTI_BIOMETRIC', label: MODALITY_LABELS.MULTI_BIOMETRIC[lang] },
                { value: 'FACE_RECOGNITION', label: MODALITY_LABELS.FACE_RECOGNITION[lang] }
              ]}
            />
            <Select
              label={lang === 'lo' ? 'ພະແນກຮັບຜິດຊອບ' : 'Department Scope'}
              value={devDeptId}
              onChange={(e) => setDevDeptId(e.target.value)}
              options={
                units.length > 0
                  ? units.map((u) => ({
                      value: u.departmentId || u.id,
                      label: `${u.code} — ${lang === 'en' ? u.nameEn || u.nameLo : u.nameLo}`
                    }))
                  : [{ value: profile.departmentId || 'ADM-FIN', label: formatDepartmentCode(profile.departmentId || 'ADM-FIN') }]
              }
            />
          </div>

          <Input
            label={lang === 'lo' ? 'Gateway Endpoint / ລິ້ງເຊື່ອມຕໍ່ເຄື່ອງສະແກນ (LAN Bridge HTTPS)' : 'Gateway Endpoint / LAN Bridge (HTTPS)'}
            value={devEndpoint}
            onChange={(e) => setDevEndpoint(e.target.value)}
            placeholder="https://zk-gateway.lhse.la/attlog"
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select
              label={lang === 'lo' ? 'ສະຖານະການເຊື່ອມຕໍ່' : 'Connection Status'}
              value={devStatus}
              onChange={(e) =>
                setDevStatus(e.target.value as AttendanceDeviceRecord['connectionStatus'])
              }
              options={[
                { value: 'ONLINE', label: lang === 'lo' ? 'ອອນລາຍ (ONLINE — ພ້ອມຊິງຄ໌ອັດຕະໂນມັດ)' : 'ONLINE (Ready for Auto-Sync)' },
                { value: 'DISCONNECTED', label: lang === 'lo' ? 'ຂາດການເຊື່ອມຕໍ່ (DISCONNECTED)' : 'DISCONNECTED' },
                { value: 'NOT_CONFIGURED', label: lang === 'lo' ? 'ຍັງບໍ່ໄດ້ຕັ້ງຄ່າ (NOT_CONFIGURED)' : 'NOT_CONFIGURED' }
              ]}
            />
            <Select
              label={lang === 'lo' ? 'ຮອບການຊິງຄ໌ອັດຕະໂນມັດ' : 'Automatic Sync Interval'}
              value={
                AUTO_SYNC_SCHEDULE_OPTIONS.some((o) => o.value === devSchedule)
                  ? devSchedule
                  : 'Every 5m'
              }
              onChange={(e) => {
                const val = e.target.value;
                setDevSchedule(val);
                setDevAutoSyncEnabled(val !== 'Manual');
              }}
              options={AUTO_SYNC_SCHEDULE_OPTIONS.map((o) => ({
                value: o.value,
                label: lang === 'lo' ? o.labelLo : o.labelEn
              }))}
            />
          </div>

          <label className="flex items-start gap-2.5 p-2.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/60 cursor-pointer">
            <input
              type="checkbox"
              checked={devAutoSyncEnabled}
              onChange={(e) => {
                const checked = e.target.checked;
                setDevAutoSyncEnabled(checked);
                if (checked && devSchedule === 'Manual') {
                  setDevSchedule('Every 5m');
                } else if (!checked) {
                  setDevSchedule('Manual');
                }
              }}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#0755AD] focus:ring-[#2196D3]"
            />
            <span className="text-xs text-slate-800 dark:text-slate-200">
              <strong className="block font-semibold">
                {lang === 'lo'
                  ? 'ເປີດການຊິງຄ໌ຂໍ້ມູນອັດຕະໂນມັດ (Automatic Synchronize)'
                  : 'Enable Automatic Synchronize'}
              </strong>
              <span className="text-slate-600 dark:text-slate-400">
                {lang === 'lo'
                  ? 'ລະບົບຈະດຶງຂໍ້ມູນເວລາເຂົ້າ-ອອກຈາກເຄື່ອງສະແກນນິ້ວມືອັດຕະໂນມັດຕາມຮອບທີ່ກຳນົດ ເມື່ອສະຖານະເປັນ ONLINE ພ້ອມກັ່ນຕອງຂໍ້ມູນຊ້ຳ.'
                  : 'Automatically pulls punch timestamps from the fingerprint scanner on schedule while ONLINE, with idempotent duplicate filtering.'}
              </span>
            </span>
          </label>

          <Input
            label={lang === 'lo' ? 'ໂປຣໂຕຄໍ' : 'Protocol'}
            value={devProtocol}
            onChange={(e) => setDevProtocol(e.target.value)}
            placeholder="ADMS Push / LAN Gateway (TCP 4370)"
          />

          <div className="p-2.5 rounded bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/60 text-xs text-emerald-900 dark:text-emerald-200 flex items-start gap-2">
            <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-[#15966B]" />
            <span>
              {lang === 'lo'
                ? 'ມາດຕະການຄວາມປອດໄພ: ອຸປະກອນຈະສົ່ງສະເພາະ PIN ແລະ ເວລາເຂົ້າ-ອອກວຽກຜ່ານ Gateway ທີ່ໄດ້ຮັບອະນຸຍາດເທົ່ານັ້ນ (ບໍ່ເກັບລາຍນິ້ວມື ຫຼື ຮູບໃບໜ້າ).'
                : 'Privacy & SSRF guard: Only employee PINs and punch timestamps are pulled via allowlisted HTTPS gateways; raw fingerprint templates are never collected or stored.'}
            </span>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setDevModalOpen(false)}>
              {lang === 'lo' ? 'ຍົກເລີກ' : 'Cancel'}
            </Button>
            <Button type="submit">{lang === 'lo' ? 'ບັນທຶກ' : 'Save Terminal'}</Button>
          </div>
        </form>
      </Modal>

      {/* Office PC ZKTeco K50 Local LAN Bridge Setup & Live Connect Modal */}
      <Modal
        open={k50WizardOpen}
        onClose={() => setK50WizardOpen(false)}
        title={
          lang === 'lo'
            ? 'ເຊື່ອມຕໍ່ເຄື່ອງສະແກນ ZKTeco K50 ຈາກຄອມພິວເຕີຫ້ອງການ'
            : 'Connect Office ZKTeco K50 via Local LAN Bridge'
        }
      >
        <div className="space-y-5">
          {/* Step 1: Configure K50 LAN IP & Register Device */}
          <div className="space-y-3">
            <div className="space-y-0.5">
              <h4 className="text-sm font-bold text-slate-950 dark:text-white">
                <span className="font-mono-tabular text-[#0755AD] dark:text-sky-400 mr-1.5">01.</span>
                {lang === 'lo' ? 'ປ້ອນ IP ເຄື່ອງ K50 ແລະ ດາວໂຫຼດຕົວເຊື່ອມຕໍ່' : 'Enter K50 LAN IP & Download Bridge'}
              </h4>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {lang === 'lo'
                  ? 'ລະບົບຈະລົງທະບຽນເຄື່ອງ ZKTeco K50 ໄວ້ໃນແອັບ ແລະ ສ້າງໄຟລ໌ PowerShell ສຳລັບເປີດເທິງຄອມຫ້ອງການໂດຍບໍ່ຕ້ອງຕິດຕັ້ງໂປຣແກຣມເພີ່ມ.'
                  : 'Registers the ZKTeco K50 terminal and downloads a zero-install Windows PowerShell bridge scoped strictly to this office PC (127.0.0.1).'}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Input
                label={lang === 'lo' ? 'IP ຂອງເຄື່ອງ K50 *' : 'K50 LAN IP Address *'}
                value={k50Ip}
                onChange={(e) => setK50Ip(e.target.value)}
                placeholder="192.168.1.201"
                error={
                  k50Ip && !k50IpValid
                    ? lang === 'lo'
                      ? 'ຮູບແບບ IPv4 ບໍ່ຖືກຕ້ອງ (ເຊັ່ນ 192.168.1.201)'
                      : 'Enter a valid IPv4 address (e.g. 192.168.1.201)'
                    : undefined
                }
              />
              <Input
                label={lang === 'lo' ? 'TCP Port ຂອງ K50 *' : 'K50 TCP Port *'}
                value={k50Port}
                onChange={(e) => setK50Port(e.target.value.replace(/[^0-9]/g, ''))}
                placeholder="4370"
                error={
                  k50Port && !k50PortValid
                    ? lang === 'lo'
                      ? 'Port ຕ້ອງຢູ່ລະຫວ່າງ 1–65535'
                      : 'Port must be 1–65535'
                    : undefined
                }
              />
              <Input
                label={lang === 'lo' ? 'Local Bridge Port' : 'Local Bridge Port'}
                value={k50BridgePort}
                onChange={(e) => setK50BridgePort(e.target.value.replace(/[^0-9]/g, ''))}
                placeholder="4371"
                error={
                  k50BridgePort && !k50BridgePortValid
                    ? lang === 'lo'
                      ? 'ຕ້ອງຢູ່ລະຫວ່າງ 1024–65535'
                      : 'Must be 1024–65535'
                    : undefined
                }
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Input
                label={lang === 'lo' ? 'ລະຫັດອຸປະກອນ' : 'Device ID'}
                value={k50DeviceId}
                onChange={(e) => setK50DeviceId(e.target.value)}
                placeholder="ZK-K50-LHSE-01"
              />
              <Select
                label={lang === 'lo' ? 'ພະແນກຮັບຜິດຊອບ' : 'Department'}
                value={k50DeptId}
                onChange={(e) => setK50DeptId(e.target.value)}
                options={
                  units.length > 0
                    ? units.map((u) => ({
                        value: u.departmentId || u.id,
                        label: `${u.code} — ${lang === 'en' ? u.nameEn || u.nameLo : u.nameLo}`
                      }))
                    : [{ value: profile.departmentId || 'ADM-FIN', label: formatDepartmentCode(profile.departmentId || 'ADM-FIN') }]
                }
              />
              <Select
                label={lang === 'lo' ? 'ຮອບຊິງຄ໌ອັດຕະໂນມັດ' : 'Auto-Sync Interval'}
                value={k50Schedule}
                onChange={(e) => setK50Schedule(e.target.value)}
                options={AUTO_SYNC_SCHEDULE_OPTIONS.map((o) => ({
                  value: o.value,
                  label: lang === 'lo' ? o.labelLo : o.labelEn
                }))}
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Button
                type="button"
                disabled={!k50ConfigValid || k50Saving}
                onClick={handleSaveK50AndDownloadBridge}
              >
                <Download className="w-3.5 h-3.5" />
                <span>
                  {k50Saving
                    ? lang === 'lo'
                      ? 'ກຳລັງບັນທຶກ...'
                      : 'Saving...'
                    : lang === 'lo'
                    ? 'ບັນທຶກອຸປະກອນ & ດາວໂຫຼດ LHSE-K50-Bridge.ps1'
                    : 'Save Device & Download LHSE-K50-Bridge.ps1'}
                </span>
              </Button>
            </div>
          </div>

          {/* Step 2: Run on Office PC PowerShell */}
          <div className="space-y-2.5 border-t border-slate-200 dark:border-slate-800 pt-4">
            <h4 className="text-sm font-bold text-slate-950 dark:text-white">
              <span className="font-mono-tabular text-[#0755AD] dark:text-sky-400 mr-1.5">02.</span>
              {lang === 'lo' ? 'ເປີດ PowerShell ເທິງຄອມຫ້ອງການແລ້ວວາງຄຳສັ່ງນີ້' : 'Run in Windows PowerShell on this Office PC'}
            </h4>
            <div className="flex items-center justify-between gap-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2">
              <code className="text-xs font-mono-tabular text-slate-800 dark:text-slate-200 break-all">
                {k50RunCommand}
              </code>
              <button
                type="button"
                onClick={() => handleCopySnippet('run', k50RunCommand)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-semibold text-[#0755AD] dark:text-sky-400 hover:bg-slate-200/70 dark:hover:bg-slate-800 shrink-0 cursor-pointer"
              >
                {copiedCmdKey === 'run' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedCmdKey === 'run' ? (lang === 'lo' ? 'ແລ້ວ' : 'Copied') : (lang === 'lo' ? 'ຄັດລອກ' : 'Copy')}</span>
              </button>
            </div>

            {k50DiagCommand && (
              <div className="flex items-center justify-between gap-2 rounded-md border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 px-3 py-1.5">
                <div className="min-w-0 flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-400">
                  <Terminal className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate font-mono-tabular">{k50DiagCommand}</span>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopySnippet('diag', k50DiagCommand)}
                  className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:text-[#0755AD] dark:hover:text-sky-400 shrink-0 cursor-pointer"
                >
                  {copiedCmdKey === 'diag' ? (lang === 'lo' ? 'ຄັດລອກແລ້ວ' : 'Copied') : (lang === 'lo' ? 'ຄັດລອກ Ping/TCP' : 'Copy Ping/TCP')}
                </button>
              </div>
            )}
          </div>

          {/* Step 3: Live Connection Test & Sync Now */}
          <div className="space-y-3 border-t border-slate-200 dark:border-slate-800 pt-4">
            <h4 className="text-sm font-bold text-slate-950 dark:text-white">
              <span className="font-mono-tabular text-[#0755AD] dark:text-sky-400 mr-1.5">03.</span>
              {lang === 'lo' ? 'ທົດສອບການເຊື່ອມຕໍ່ & ດຶງຂໍ້ມູນເຂົ້າລະບົບ' : 'Test Connection & Pull Attendance Data'}
            </h4>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={!k50BridgePortValid || k50Probing}
                onClick={handleProbeK50Bridge}
              >
                <Wifi className={`w-3.5 h-3.5 ${k50Probing ? 'animate-pulse' : ''}`} />
                <span>
                  {k50Probing
                    ? lang === 'lo'
                      ? 'ກຳລັງທົດສອບ...'
                      : 'Testing...'
                    : lang === 'lo'
                    ? 'ທົດສອບ Ping & TCP 4370'
                    : 'Test Ping & TCP Connection'}
                </span>
              </Button>
              <Button
                type="button"
                disabled={!k50ConfigValid || busyKey !== null}
                onClick={handleSyncFromK50BridgeNow}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${busyKey !== null ? 'animate-spin' : ''}`} />
                <span>
                  {lang === 'lo' ? 'ດຶງຂໍ້ມູນຈາກ K50 ດຽວນີ້' : 'Pull & Sync K50 Now'}
                </span>
              </Button>
            </div>

            {k50Health && (
              <div
                className={`p-3 rounded-md border text-xs space-y-1.5 ${
                  k50Health.reachable && k50Health.tcpOk
                    ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50/60 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200'
                    : 'border-amber-200 dark:border-amber-800 bg-amber-50/60 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200'
                }`}
              >
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono-tabular font-semibold">
                  <span>
                    {lang === 'lo' ? 'Bridge ຄອມຫ້ອງການ:' : 'PC Bridge:'}{' '}
                    {k50Health.reachable ? 'OK (127.0.0.1)' : 'OFFLINE'}
                  </span>
                  <span>·</span>
                  <span>Ping: {k50Health.pingOk ? 'OK' : 'NO REPLY'}</span>
                  <span>·</span>
                  <span>
                    TCP {k50Health.port ?? parsedK50Port}: {k50Health.tcpOk ? 'OPEN' : 'UNREACHABLE'}
                  </span>
                  {typeof k50Health.latencyMs === 'number' && (
                    <>
                      <span>·</span>
                      <span>{k50Health.latencyMs}ms</span>
                    </>
                  )}
                </div>
                {k50Health.error && <p className="text-xs">{k50Health.error}</p>}
              </div>
            )}

            <div className="text-xs text-slate-600 dark:text-slate-400 flex items-start gap-2 pt-1">
              <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-[#15966B]" />
              <span>
                {lang === 'lo'
                  ? 'ຄວາມປອດໄພ: ຕົວເຊື່ອມຕໍ່ເປີດສະເພາະ 127.0.0.1 ໃນຄອມນີ້ເທົ່ານັ້ນ, ບໍ່ເກັບລະຫັດຜ່ານ/Token ໃນໄຟລ໌ ແລະ ດຶງສະເພາະ PIN + ເວລາເຂົ້າ-ອອກວຽກ.'
                  : 'Security: The bridge listens strictly on 127.0.0.1, requires no stored credentials or API keys, and reads only employee PINs and punch timestamps.'}
              </span>
            </div>
          </div>

          <div className="flex justify-end pt-2 border-t border-slate-200 dark:border-slate-800">
            <Button variant="outline" type="button" onClick={() => setK50WizardOpen(false)}>
              {lang === 'lo' ? 'ປິດ' : 'Close'}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Diagnostic & Buffered Retry Inspection Modal */}
      <Modal
        open={Boolean(inspectedLog)}
        onClose={() => setInspectedLog(null)}
        title={
          inspectedLog
            ? `${inspectedLog.deviceIdentifier} — ${lang === 'lo' ? 'ລາຍລະອຽດການຊິງຄ໌' : 'Sync Log Diagnostics'}`
            : ''
        }
        maxWidth="max-w-2xl"
      >
        {inspectedLog && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 bg-slate-50 dark:bg-slate-800/50 p-3 rounded-md border border-slate-200 dark:border-slate-700 font-mono-tabular">
              <div>
                <div className="text-xs text-slate-700 dark:text-slate-300">{lang === 'lo' ? 'ສະຖານະ' : 'Status'}</div>
                <StatusBadge status={inspectedLog.status} />
              </div>
              <div>
                <div className="text-xs text-slate-700 dark:text-slate-300">{lang === 'lo' ? 'ປະເພດຊີວະມິຕິ' : 'Modality'}</div>
                <div className="font-semibold">{MODALITY_LABELS[inspectedLog.modality]?.[lang] || inspectedLog.modality}</div>
              </div>
              <div>
                <div className="text-xs text-slate-700 dark:text-slate-300">{lang === 'lo' ? 'ຂໍ້ມູນຊີວະມິຕິທີ່ເກັບ' : 'Biometric Templates'}</div>
                <div className="font-semibold text-[#15966B] flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{inspectedLog.biometricTemplatesCollected} {lang === 'lo' ? 'ລາຍການ' : 'stored'}</span>
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-700 dark:text-slate-300">{lang === 'lo' ? 'ເວລາເລີ່ມ' : 'Started'}</div>
                <div>{formatVientianeDateTime(inspectedLog.startedAt)}</div>
              </div>
              <div>
                <div className="text-xs text-slate-700 dark:text-slate-300">{lang === 'lo' ? 'ຄວາມໄວຕອບສະໜອງ' : 'Latency'}</div>
                <div>{inspectedLog.latencyMs} ms</div>
              </div>
              <div>
                <div className="text-xs text-slate-700 dark:text-slate-300">{lang === 'lo' ? 'ຈຳນວນລອງຄືນ' : 'Retries'}</div>
                <div>
                  {inspectedLog.retryCount} / {inspectedLog.maxRetries}
                </div>
              </div>
            </div>

            {(inspectedLog.errorCode || inspectedLog.errorMessage) && (
              <div className="p-3 rounded-md border border-rose-200 dark:border-rose-900 bg-rose-50/70 dark:bg-rose-950/30 text-rose-900 dark:text-rose-200 space-y-1">
                <div className="font-bold flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-[#D64545]" />
                  <span>{inspectedLog.errorCode || 'SYNC_ERROR'}</span>
                </div>
                <p>{inspectedLog.errorMessage}</p>
              </div>
            )}

            {canManageHr && (
              <div className="space-y-2">
                <label className="block font-semibold text-slate-700 dark:text-slate-300">
                  {lang === 'lo'
                    ? 'ແນບຂໍ້ມູນເຂົ້າ-ອອກສຳຮອງຈາກເຄື່ອງເພື່ອ Retry (ທາງເລືອກ: PIN, YYYY-MM-DD HH:MM:SS, 0/1)'
                    : 'Optional Buffered Punch Batch for Manual Retry (PIN<tab>YYYY-MM-DD HH:MM:SS<tab>1<tab>0/1)'}
                </label>
                <textarea
                  rows={4}
                  value={retryBatchText}
                  onChange={(e) => setRetryBatchText(e.target.value)}
                  placeholder={'101\t2026-12-10 07:58:12\t1\t0\n101\t2026-12-10 17:02:40\t1\t1'}
                  className="w-full p-2.5 text-xs font-mono-tabular rounded-md bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#2196D3]/30 focus:border-[#0755AD]"
                />
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <Button variant="outline" onClick={() => setInspectedLog(null)}>
                {lang === 'lo' ? 'ປິດ' : 'Close'}
              </Button>
              {canManageHr && (
                <Button
                  disabled={busyKey !== null}
                  onClick={() =>
                    executeDeviceSync({
                      device: resolveDeviceForLog(inspectedLog),
                      syncTrigger: 'MANUAL_RETRY',
                      parentLog: inspectedLog,
                      rawBatchText: retryBatchText,
                      forceOverride: inspectedLog.retryCount >= inspectedLog.maxRetries
                    })
                  }
                >
                  <RotateCcw className={`w-3.5 h-3.5 ${busyKey ? 'animate-spin' : ''}`} />
                  <span>
                    {lang === 'lo' ? 'ດຳເນີນການ Retry ດຽວນີ້' : 'Execute Manual Retry'}
                  </span>
                </Button>
              )}
            </div>
          </div>
        )}
      </Modal>
    </section>
  );
};
