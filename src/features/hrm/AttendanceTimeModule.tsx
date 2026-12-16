import React from 'react';
import { useTranslation } from 'react-i18next';
import { Building2, CalendarCheck, CalendarDays, CheckCircle2, Clock, Cpu, FileCheck, Flame, MapPin, Moon, Plus, QrCode, Timer, Upload } from 'lucide-react';
import {
  Button,
  DataTable,
  DatePicker,
  FileUploader,
  Input,
  KpiCard,
  Modal,
  ModuleBanner,
  Select,
  StatusBadge,
  Tabs,
  type ColumnDef
} from '../../components/ui';
import {
  ModuleBarChartCard,
  ModulePieChartCard,
  aggregateCounts,
  aggregateSums
} from '../../components/charts/ModuleAnalyticsSection';
import { LeaveCalendarView } from '../../components/charts/LeaveCalendarView';
import { LeaveUtilizationChart } from '../../components/charts/LeaveUtilizationChart';
import { DeviceSyncLogViewer } from '../../components/charts/DeviceSyncLogViewer';
import { useToast } from '../../hooks/useToast';
import {
  apiFetch,
  formatVientianeDate,
  formatVientianeDateTime,
  saveScopedDoc,
  updateScopedDoc,
  writeAuditLog
} from '../../services/firestoreService';
import {
  LHSE_HQ_GEOFENCE_DEFAULT,
  formatDecimalToDms,
  parseDmsPair
} from '../../utils/geofence';
import type {
  AttendanceCorrectionRecord,
  AttendanceDeviceRecord,
  AttendanceEventRecord,
  DeviceSyncLogRecord,
  EmployeeRecord,
  GeofenceRecord,
  HolidayRecord,
  LanguageCode,
  LeaveBalanceRecord,
  LeaveRequestRecord,
  LeaveTypeRecord,
  OrganizationalUnit,
  OvertimeRequestRecord,
  QrSessionRecord,
  ShiftTemplateRecord,
  UserProfile
} from '../../types/enterprise';

export const AttendanceTimeModule: React.FC<{
  subTab: 'attendance' | 'work-shifts' | 'holidays' | 'leave' | 'overtime';
  profile: UserProfile;
  lang: LanguageCode;
  units?: OrganizationalUnit[];
  selectedDepartment?: string;
  employees: EmployeeRecord[];
  attendanceEvents: AttendanceEventRecord[];
  corrections: AttendanceCorrectionRecord[];
  devices: AttendanceDeviceRecord[];
  deviceSyncLogs?: DeviceSyncLogRecord[];
  geofences: GeofenceRecord[];
  shifts: ShiftTemplateRecord[];
  holidays: HolidayRecord[];
  leaveTypes: LeaveTypeRecord[];
  leaveRequests: LeaveRequestRecord[];
  leaveBalances: LeaveBalanceRecord[];
  overtimeRequests: OvertimeRequestRecord[];
}> = ({
  subTab,
  profile,
  lang,
  units = [],
  selectedDepartment = 'ALL',
  employees,
  attendanceEvents,
  corrections,
  devices,
  deviceSyncLogs = [],
  geofences,
  shifts,
  holidays,
  leaveTypes,
  leaveRequests,
  leaveBalances,
  overtimeRequests
}) => {
  const { t } = useTranslation();
  const { pushToast } = useToast();

  const canManageHr = ['SUPER_ADMIN', 'HR_ADMIN', 'DEPARTMENT_ADMIN'].includes(profile.roleTemplate);
  const canApproveHr = ['SUPER_ADMIN', 'HR_ADMIN'].includes(profile.roleTemplate);

  // QR Session + GPS state
  const [activeQr, setActiveQr] = React.useState<QrSessionRecord | null>(null);
  const [qrInputToken, setQrInputToken] = React.useState('');
  const [gpsStatus, setGpsStatus] = React.useState<string>('');
  const [gpsBlocked, setGpsBlocked] = React.useState<boolean>(false);
  const [manualGpsOpen, setManualGpsOpen] = React.useState<boolean>(false);
  const [manualCoordInput, setManualCoordInput] = React.useState<string>('');
  const [usbSummary, setUsbSummary] = React.useState<{ totalParsed: number; sampleCount: number } | null>(null);
  const [geoModalOpen, setGeoModalOpen] = React.useState(false);
  const [geoNameLo, setGeoNameLo] = React.useState<string>(LHSE_HQ_GEOFENCE_DEFAULT.nameLo);
  const [geoCoordInput, setGeoCoordInput] = React.useState<string>(LHSE_HQ_GEOFENCE_DEFAULT.dmsLabel);
  const [geoRadius, setGeoRadius] = React.useState<string>(String(LHSE_HQ_GEOFENCE_DEFAULT.radiusMeters));

  // Attendance Correction modal
  const [corrOpen, setCorrOpen] = React.useState(false);
  const [corrDate, setCorrDate] = React.useState(new Date().toISOString().slice(0, 10));
  const [corrType, setCorrType] = React.useState<'CHECK_IN' | 'CHECK_OUT'>('CHECK_OUT');
  const [corrTime, setCorrTime] = React.useState('17:00');
  const [corrReason, setCorrReason] = React.useState('');

  // Shift modal & calculator
  const [shiftOpen, setShiftOpen] = React.useState(false);
  const [sCode, setSCode] = React.useState('DAY-STD');
  const [sNameLo, setSNameLo] = React.useState('ກະປົກກະຕິ 08:00-17:00');
  const [sStart, setSStart] = React.useState('08:00');
  const [sEnd, setSEnd] = React.useState('17:00');
  const [sOvernight, setSOvernight] = React.useState(false);
  const [sBreak, setSBreak] = React.useState('60');
  const [sGrace, setSGrace] = React.useState('15');
  const [calcResult, setCalcResult] = React.useState<{ scheduledMinutes: number; workedMinutes: number; lateMinutes: number; status: string } | null>(null);

  // Holiday form
  const [holOpen, setHolOpen] = React.useState(false);
  const [hDate, setHDate] = React.useState('');
  const [hNameLo, setHNameLo] = React.useState('');
  const [hNameEn, setHNameEn] = React.useState('');
  const [hVerified, setHVerified] = React.useState(false);

  // Leave form & calendar view state
  const [leaveSubTab, setLeaveSubTab] = React.useState<'calendar' | 'requests' | 'policies'>('calendar');
  const [leaveOpen, setLeaveOpen] = React.useState(false);
  const [leaveTypeOpen, setLeaveTypeOpen] = React.useState(false);
  const [ltCode, setLtCode] = React.useState('ANNUAL');
  const [ltNameLo, setLtNameLo] = React.useState('ລາພັກປະຈຳປີ');
  const [ltDays, setLtDays] = React.useState('15');
  const [lTypeId, setLTypeId] = React.useState('');
  const [lStart, setLStart] = React.useState(new Date().toISOString().slice(0, 10));
  const [lEnd, setLEnd] = React.useState(new Date().toISOString().slice(0, 10));
  const [lDaysReq, setLDaysReq] = React.useState('1');
  const [lReason, setLReason] = React.useState('');

  // Overtime form
  const [otOpen, setOtOpen] = React.useState(false);
  const [otDate, setOtDate] = React.useState(new Date().toISOString().slice(0, 10));
  const [otHours, setOtHours] = React.useState('2');
  const [otReason, setOtReason] = React.useState('');

  const selfEmp = employees.find((e) => e.linkedUserId === profile.uid || e.email === profile.email) || employees[0];

  const handleWebClock = async (eventType: 'CHECK_IN' | 'CHECK_OUT') => {
    const workDate = new Date().toISOString().slice(0, 10);
    const empId = selfEmp?.id || profile.uid;
    const idempotencyKey = `${empId}_${workDate}_${eventType}`;
    const docId = `att-${idempotencyKey}`;
    const existing = attendanceEvents.find((a) => a.id === docId);
    if (existing) {
      pushToast('info', `Duplicate ${eventType} already recorded for ${workDate}`);
      return;
    }
    const now = new Date().toISOString();
    await saveScopedDoc('attendance_events', docId, {
      id: docId,
      organizationId: 'LHSE',
      departmentId: selfEmp?.departmentId || profile.departmentId,
      employeeId: empId,
      eventType,
      sourceMethod: 'WEB',
      eventTimestamp: now,
      workDate,
      attendanceStatus: 'PRESENT',
      idempotencyKey,
      createdAt: now,
      createdBy: profile.uid
    });
    await writeAuditLog(profile, `WEB_${eventType}`, 'ATTENDANCE', docId, 'SUCCESS', workDate);
    pushToast('success', `${eventType} recorded`);
  };

  const handleCreateQrSession = async () => {
    try {
      const session = await apiFetch<QrSessionRecord>('/api/v1/attendance/qr-sessions', profile, {
        method: 'POST',
        body: JSON.stringify({ officeId: 'LHSE-HQ' })
      });
      setActiveQr(session);
      setQrInputToken(`${session.id}.${session.nonce}.${session.expiresAt}.${session.signature}`);
      pushToast('success', 'Signed QR attendance session generated (3 min TTL)');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Failed to issue QR session');
    }
  };

  const handleVerifyQrCheckIn = async () => {
    const parts = qrInputToken.trim().split('.');
    if (parts.length !== 4) {
      pushToast('error', 'Invalid QR token format');
      return;
    }
    const [sessionId, nonce, expiresAt, signature] = parts;
    try {
      const res = await apiFetch<{ valid: boolean; reason?: string }>('/api/v1/attendance/qr-verify', profile, {
        method: 'POST',
        body: JSON.stringify({ sessionId, nonce, expiresAt, signature })
      });
      if (!res.valid) {
        pushToast('error', `QR check-in rejected: ${res.reason}`);
        return;
      }
      const workDate = new Date().toISOString().slice(0, 10);
      const empId = selfEmp?.id || profile.uid;
      const docId = `att-${empId}_${workDate}_QR`;
      await saveScopedDoc('attendance_events', docId, {
        id: docId,
        organizationId: 'LHSE',
        departmentId: selfEmp?.departmentId || profile.departmentId,
        employeeId: empId,
        eventType: 'CHECK_IN',
        sourceMethod: 'QR',
        eventTimestamp: new Date().toISOString(),
        workDate,
        attendanceStatus: 'PRESENT',
        qrSessionId: sessionId,
        idempotencyKey: `${empId}_${workDate}_QR`,
        createdAt: new Date().toISOString(),
        createdBy: profile.uid
      });
      pushToast('success', 'Signed QR check-in recorded');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'QR verification failed');
    }
  };

  const activeGeofence = geofences[0] || LHSE_HQ_GEOFENCE_DEFAULT;

  const openEditGeofence = () => {
    setGeoNameLo(activeGeofence.nameLo || LHSE_HQ_GEOFENCE_DEFAULT.nameLo);
    setGeoCoordInput(formatDecimalToDms(activeGeofence.latitude, activeGeofence.longitude));
    setGeoRadius(String(activeGeofence.radiusMeters || 200));
    setGeoModalOpen(true);
  };

  const handleSaveGeofence = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canApproveHr) return;
    const parsedCoords = parseDmsPair(geoCoordInput);
    if (!parsedCoords) {
      pushToast('error', 'Invalid coordinates. Enter DMS (e.g. 17°58\'02.29"N 102°36\'56.93"E) or decimal lat, lon.');
      return;
    }
    const radiusMeters = Math.min(5000, Math.max(10, Math.round(Number(geoRadius) || 200)));
    const now = new Date().toISOString();
    const geoId = activeGeofence.id || LHSE_HQ_GEOFENCE_DEFAULT.id;
    await saveScopedDoc('geofences', geoId, {
      id: geoId,
      organizationId: 'LHSE',
      departmentId: profile.departmentId || 'ADM-FIN',
      nameLo: geoNameLo.trim() || LHSE_HQ_GEOFENCE_DEFAULT.nameLo,
      nameEn: LHSE_HQ_GEOFENCE_DEFAULT.nameEn,
      latitude: parsedCoords.latitude,
      longitude: parsedCoords.longitude,
      radiusMeters,
      status: 'ACTIVE',
      createdAt: (geofences[0]?.createdAt) || now,
      createdBy: (geofences[0]?.createdBy) || profile.uid,
      updatedAt: now,
      version: ((geofences[0]?.version) || 0) + 1
    });
    await writeAuditLog(
      profile,
      'GEOFENCE_UPDATED',
      'GEOFENCE',
      geoId,
      'SUCCESS',
      `${formatDecimalToDms(parsedCoords.latitude, parsedCoords.longitude)} (${radiusMeters}m)`
    );
    pushToast('success', 'GPS Geofence location saved');
    setGeoModalOpen(false);
  };

  const verifyAndRecordGps = async (
    userLat: number,
    userLon: number,
    accuracyMeters: number,
    manualProvisional = false
  ) => {
    const geo = activeGeofence;
    const result = await apiFetch<{
      distanceMeters: number;
      geofenceVerified: boolean;
      flaggedSuspicious: boolean;
    }>('/api/v1/attendance/gps-verify', profile, {
      method: 'POST',
      body: JSON.stringify({
        userLat,
        userLon,
        accuracyMeters,
        geofenceLat: geo.latitude,
        geofenceLon: geo.longitude,
        radiusMeters: geo.radiusMeters
      })
    });
    const withinFence = !manualProvisional && Boolean(result.geofenceVerified);
    setGpsBlocked(false);
    setGpsStatus(
      `Distance: ${result.distanceMeters}m from ${formatDecimalToDms(geo.latitude, geo.longitude)} (${withinFence ? 'INSIDE' : 'PROVISIONAL'})`
    );
    const workDate = new Date().toISOString().slice(0, 10);
    const empId = selfEmp?.id || profile.uid;
    const docId = `att-${empId}_${workDate}_GPS`;
    await saveScopedDoc('attendance_events', docId, {
      id: docId,
      organizationId: 'LHSE',
      departmentId: selfEmp?.departmentId || profile.departmentId,
      employeeId: empId,
      eventType: 'CHECK_IN',
      sourceMethod: 'GPS',
      eventTimestamp: new Date().toISOString(),
      workDate,
      attendanceStatus: withinFence ? 'PRESENT' : 'PENDING_REVIEW',
      isProvisional: !withinFence,
      geofenceVerified: withinFence,
      geofenceDistanceMeters: result.distanceMeters,
      idempotencyKey: `${empId}_${workDate}_GPS`,
      createdAt: new Date().toISOString(),
      createdBy: profile.uid
    });
    pushToast(
      withinFence ? 'success' : 'info',
      withinFence
        ? 'GPS Check-In verified inside LHSE geofence'
        : manualProvisional
        ? 'Manual GPS coordinate submitted as PROVISIONAL for HR review'
        : 'Outside geofence — recorded as PROVISIONAL for HR review'
    );
  };

  const handleGpsCheckIn = () => {
    if (!navigator.geolocation) {
      setGpsBlocked(true);
      setGpsStatus(
        lang === 'lo'
          ? 'ບຣາວເຊີນີ້ບໍ່ຮອງຮັບ GPS — ກະລຸນາໃຊ້ Check In (Web), QR ຫຼື ແຈ້ງພິກັດ PROVISIONAL'
          : 'Geolocation not supported by browser — use Web Check-In, QR, or Provisional Manual GPS'
      );
      pushToast('error', 'Geolocation not supported by browser');
      return;
    }

    setGpsBlocked(false);
    setGpsStatus(lang === 'lo' ? 'ກຳລັງດຶງພິກັດ GPS...' : 'Acquiring single GPS coordinate...');

    const onError = (err: GeolocationPositionError, allowRetry: boolean) => {
      if (allowRetry && (err.code === 2 || err.code === 3)) {
        setGpsStatus(lang === 'lo' ? 'ກຳລັງລອງດຶງພິກັດຜ່ານ Wi-Fi/Network...' : 'High-accuracy GPS unavailable, retrying network location...');
        navigator.geolocation.getCurrentPosition(
          async (pos) => {
            try {
              await verifyAndRecordGps(pos.coords.latitude, pos.coords.longitude, Math.round(pos.coords.accuracy || 50));
            } catch (apiErr) {
              setGpsStatus('');
              pushToast('error', apiErr instanceof Error ? apiErr.message : 'GPS verify failed');
            }
          },
          (fallbackErr) => onError(fallbackErr, false),
          { enableHighAccuracy: false, timeout: 12000, maximumAge: 60000 }
        );
        return;
      }

      setGpsBlocked(true);
      const isDenied = err.code === 1;
      setGpsStatus(
        isDenied
          ? lang === 'lo'
            ? `ບໍ່ໄດ້ຮັບອະນຸຍາດເຂົ້າເຖິງຕຳແໜ່ງ (${err.message}). ກະລຸນາອະນຸຍາດ Location ໃນບຣາວເຊີ ຫຼື ເປີດໃນແທັບໃໝ່ / ໃຊ້ PROVISIONAL GPS.`
            : `Location permission denied (${err.message}). Allow Location in browser settings, open in a new tab, or submit Provisional GPS.`
          : lang === 'lo'
          ? `ບໍ່ສາມາດລະບຸຕຳແໜ່ງໄດ້ (${err.message})`
          : `Location unavailable (${err.message})`
      );
      pushToast('error', isDenied ? 'Location access denied — see fallback options below' : 'Location unavailable — see fallback options below');
    };

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          await verifyAndRecordGps(pos.coords.latitude, pos.coords.longitude, Math.round(pos.coords.accuracy || 25));
        } catch (err) {
          setGpsStatus('');
          pushToast('error', err instanceof Error ? err.message : 'GPS verify failed');
        }
      },
      (err) => onError(err, true),
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 0 }
    );
  };

  const handleManualProvisionalGps = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedCoords = parseDmsPair(manualCoordInput);
    if (!parsedCoords) {
      pushToast('error', 'Enter valid DMS or decimal lat, lon coordinates');
      return;
    }
    try {
      await verifyAndRecordGps(parsedCoords.latitude, parsedCoords.longitude, 50, true);
      setManualGpsOpen(false);
      setManualCoordInput('');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Failed to submit provisional GPS');
    }
  };

  const handleUsbFile = async (file: File) => {
    const startedAt = new Date().toISOString();
    const startedMs = Date.now();
    try {
      const content = await file.text();
      const parsed = await apiFetch<{
        count: number;
        totalParsed: number;
        events: Array<{ devicePin: string; timestampIso: string; workDate: string; eventType: 'CHECK_IN' | 'CHECK_OUT' }>;
      }>(
        '/api/v1/attendance/usb-parse',
        profile,
        {
          method: 'POST',
          body: JSON.stringify({ rawText: content })
        }
      );

      const existingKeys = new Set(attendanceEvents.map((e) => e.idempotencyKey));
      let committed = 0;
      let dupSkipped = 0;

      for (const evt of parsed.events) {
        const key = `${evt.devicePin}_${evt.workDate}_${evt.eventType}_${evt.timestampIso}`;
        if (existingKeys.has(key)) {
          dupSkipped++;
          continue;
        }
        existingKeys.add(key);
        const matchedEmp = employees.find(
          (e) => e.employeeCode === evt.devicePin || e.sourceRefNo === evt.devicePin || e.id === evt.devicePin
        );
        const attId = `att-${key.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 56)}`;
        await saveScopedDoc('attendance_events', attId, {
          id: attId,
          organizationId: 'LHSE',
          departmentId: matchedEmp?.departmentId || profile.departmentId,
          employeeId: matchedEmp?.id || `pin-${evt.devicePin}`,
          eventType: evt.eventType,
          sourceMethod: 'USB_IMPORT',
          eventTimestamp: evt.timestampIso,
          workDate: evt.workDate,
          attendanceStatus: 'PRESENT',
          deviceId: devices[0]?.id || 'zkteco-k50-hq',
          idempotencyKey: key,
          createdAt: new Date().toISOString(),
          createdBy: profile.uid
        });
        committed++;
      }

      const now = new Date().toISOString();
      const syncId = `dsync-usb-${Date.now()}`;
      if (canManageHr) {
        const usbSyncPayload: Record<string, unknown> = {
          id: syncId,
          organizationId: 'LHSE',
          departmentId: devices[0]?.departmentId || profile.departmentId || 'ADM-FIN',
          deviceId: devices[0]?.id || 'zkteco-k50-hq',
          deviceIdentifier: devices[0]?.deviceIdentifier || 'ZK-K50-LHSE-01',
          deviceModel: devices[0]?.model || 'ZKTeco K50',
          modality: 'USB_FALLBACK',
          syncTrigger: 'USB_FALLBACK',
          status: parsed.events.length > 0 ? 'SUCCESS' : 'FAILED',
          recordsFetched: parsed.events.length,
          recordsCommitted: committed,
          duplicatesSkipped: dupSkipped,
          retryCount: 0,
          maxRetries: 3,
          latencyMs: Math.max(1, Date.now() - startedMs),
          biometricTemplatesCollected: 0,
          startedAt,
          completedAt: now,
          createdAt: now,
          createdBy: profile.uid
        };
        if (parsed.events.length === 0) {
          usbSyncPayload.errorCode = 'EMPTY_USB_FILE';
          usbSyncPayload.errorMessage = `No valid attendance rows found in ${file.name}`;
        }
        await saveScopedDoc('device_sync_logs', syncId, usbSyncPayload);
      }

      setUsbSummary({ totalParsed: parsed.totalParsed ?? parsed.count, sampleCount: committed });
      pushToast('success', `Parsed ${parsed.events.length} ZKTeco USB rows (${committed} committed, ${dupSkipped} duplicates skipped)`);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'USB log parse failed');
    }
  };

  const handleSubmitCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = `corr-${Date.now()}`;
    await saveScopedDoc('attendance_corrections', id, {
      id,
      organizationId: 'LHSE',
      departmentId: profile.departmentId,
      employeeId: selfEmp?.id || profile.uid,
      workDate: corrDate,
      requestedEventType: corrType,
      requestedTime: corrTime,
      reason: corrReason.trim(),
      status: 'SUBMITTED',
      createdAt: new Date().toISOString(),
      createdBy: profile.uid,
      version: 1
    });
    pushToast('success', 'Attendance correction submitted');
    setCorrOpen(false);
  };

  const handleSaveShift = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageHr) return;
    const id = `sh-${Date.now()}`;
    await saveScopedDoc('shift_templates', id, {
      id,
      organizationId: 'LHSE',
      departmentId: profile.departmentId,
      code: sCode.trim(),
      nameLo: sNameLo.trim(),
      nameEn: sNameLo.trim(),
      startTime: sStart,
      endTime: sEnd,
      isOvernight: sOvernight,
      breakMinutes: Number(sBreak) || 0,
      graceMinutes: Number(sGrace) || 0,
      status: 'NEEDS_APPROVAL',
      createdAt: new Date().toISOString(),
      createdBy: profile.uid,
      version: 1
    });
    pushToast('success', 'Shift template saved (marked NEEDS_APPROVAL until HR confirms)');
    setShiftOpen(false);
  };

  const handleTestOvernightCalc = async () => {
    try {
      const res = await apiFetch<{ scheduledMinutes: number; workedMinutes: number; lateMinutes: number; status: string }>(
        '/api/v1/schedules/calculate',
        profile,
        {
          method: 'POST',
          body: JSON.stringify({
            startTime: sStart,
            endTime: sEnd,
            isOvernight: sOvernight,
            breakMinutes: Number(sBreak) || 0,
            graceMinutes: Number(sGrace) || 0,
            checkInIso: '2026-06-01T08:20:00Z',
            checkOutIso: sOvernight ? '2026-06-02T06:00:00Z' : '2026-06-01T17:10:00Z'
          })
        }
      );
      setCalcResult(res);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Calculation error');
    }
  };

  const handleSaveHoliday = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageHr || !hDate || !hNameLo.trim()) return;
    const id = `hol-${hDate}`;
    await saveScopedDoc('holidays', id, {
      id,
      organizationId: 'LHSE',
      departmentId: profile.departmentId,
      holidayDate: hDate,
      nameLo: hNameLo.trim(),
      nameEn: hNameEn.trim() || hNameLo.trim(),
      calendarScope: 'ORGANIZATION',
      verifiedByHr: hVerified,
      status: 'ACTIVE',
      createdAt: new Date().toISOString(),
      createdBy: profile.uid
    });
    pushToast('success', 'Holiday saved to verified calendar');
    setHolOpen(false);
  };

  const handleSaveLeaveType = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canApproveHr) return;
    const id = `lt-${Date.now()}`;
    await saveScopedDoc('leave_types', id, {
      id,
      organizationId: 'LHSE',
      departmentId: profile.departmentId,
      code: ltCode.trim().toUpperCase(),
      nameLo: ltNameLo.trim(),
      nameEn: ltCode.trim(),
      annualEntitlementDays: Number(ltDays) || 0,
      allowPartialDay: true,
      approvalStatus: 'NEEDS_APPROVAL',
      status: 'ACTIVE',
      createdAt: new Date().toISOString(),
      createdBy: profile.uid,
      version: 1
    });
    pushToast('success', 'Leave type created (pending HR policy approval)');
    setLeaveTypeOpen(false);
  };

  const handleSubmitLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lTypeId || !lReason.trim()) return;
    const id = `lr-${Date.now()}`;
    await saveScopedDoc('leave_requests', id, {
      id,
      organizationId: 'LHSE',
      departmentId: selfEmp?.departmentId || profile.departmentId,
      employeeId: selfEmp?.id || profile.uid,
      leaveTypeId: lTypeId,
      startDate: lStart,
      endDate: lEnd,
      daysRequested: Number(lDaysReq) || 1,
      isPartialDay: Number(lDaysReq) < 1,
      reason: lReason.trim(),
      status: 'SUBMITTED',
      createdAt: new Date().toISOString(),
      createdBy: profile.uid,
      version: 1
    });
    pushToast('success', 'Leave request submitted');
    setLeaveOpen(false);
  };

  const handleApproveLeave = async (req: LeaveRequestRecord, decision: 'APPROVED' | 'REJECTED' | 'RETURNED') => {
    if (decision === 'APPROVED') {
      const bal = leaveBalances.find((b) => b.employeeId === req.employeeId && b.leaveTypeId === req.leaveTypeId);
      const lt = leaveTypes.find((tItem) => tItem.id === req.leaveTypeId);
      const remaining = bal ? bal.remaining : lt?.annualEntitlementDays ?? 0;
      if (remaining < req.daysRequested) {
        pushToast('error', `Insufficient leave balance (${remaining}d available < ${req.daysRequested}d requested)`);
        return;
      }
      const nextBalId = bal?.id || `lb-${req.employeeId}-${req.leaveTypeId}-${new Date().getFullYear()}`;
      await saveScopedDoc('leave_balances', nextBalId, {
        id: nextBalId,
        organizationId: 'LHSE',
        departmentId: req.departmentId,
        employeeId: req.employeeId,
        leaveTypeId: req.leaveTypeId,
        year: new Date().getFullYear(),
        openingBalance: bal?.openingBalance ?? (lt?.annualEntitlementDays || 0),
        accrued: bal?.accrued ?? 0,
        used: (bal?.used ?? 0) + req.daysRequested,
        remaining: Math.max(0, remaining - req.daysRequested),
        updatedAt: new Date().toISOString(),
        createdBy: profile.uid,
        version: (bal?.version || 0) + 1
      });
    }
    await updateScopedDoc('leave_requests', req.id, {
      status: decision,
      approvedBy: profile.uid,
      updatedAt: new Date().toISOString(),
      version: (req.version || 1) + 1
    });
    await writeAuditLog(profile, `LEAVE_${decision}`, 'LEAVE_REQUEST', req.id, 'SUCCESS', `${req.daysRequested}d`, req.departmentId);
    pushToast('success', `Leave request ${decision}`);
  };

  const handleSubmitOt = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = `ot-${Date.now()}`;
    await saveScopedDoc('overtime_requests', id, {
      id,
      organizationId: 'LHSE',
      departmentId: selfEmp?.departmentId || profile.departmentId,
      employeeId: selfEmp?.id || profile.uid,
      otDate,
      requestedHours: Number(otHours) || 1,
      reason: otReason.trim() || 'Operational OT',
      status: 'SUBMITTED',
      createdAt: new Date().toISOString(),
      createdBy: profile.uid,
      version: 1
    });
    pushToast('success', 'OT request submitted');
    setOtOpen(false);
  };

  const handleAdvanceOt = async (ot: OvertimeRequestRecord, nextStatus: OvertimeRequestRecord['status']) => {
    await updateScopedDoc('overtime_requests', ot.id, {
      status: nextStatus,
      actualConfirmedHours: nextStatus === 'ACTUAL_CONFIRMED' || nextStatus === 'APPROVED' ? ot.requestedHours : ot.actualConfirmedHours ?? 0,
      approvedPayableHours: nextStatus === 'APPROVED' ? ot.actualConfirmedHours ?? ot.requestedHours : ot.approvedPayableHours ?? 0,
      approvedBy: nextStatus === 'APPROVED' ? profile.uid : ot.approvedBy || '',
      updatedAt: new Date().toISOString(),
      version: (ot.version || 1) + 1
    });
    pushToast('success', `OT request updated to ${nextStatus}`);
  };

  const attCols: Array<ColumnDef<AttendanceEventRecord>> = [
    { key: 'date', header: 'Work Date', sortValue: (r) => r.workDate, render: (r) => <span className="font-mono-tabular">{r.workDate}</span> },
    { key: 'emp', header: 'Employee', render: (r) => employees.find((e) => e.id === r.employeeId)?.fullNameLo || r.employeeId },
    { key: 'type', header: 'Event', render: (r) => r.eventType },
    { key: 'src', header: 'Method', render: (r) => r.sourceMethod },
    { key: 'time', header: 'Timestamp', render: (r) => <span className="font-mono-tabular">{formatVientianeDateTime(r.eventTimestamp)}</span> },
    { key: 'status', header: t('common.status'), render: (r) => <StatusBadge status={r.attendanceStatus} /> }
  ];

  return (
    <div className="space-y-6">
      {subTab === 'attendance' && (
        <>
          <ModuleBanner
            tone="emerald"
            icon={<Clock className="w-5 h-5" />}
            title={t('hrmSub.attendance')}
            subtitle="Web, Signed Dynamic QR, Single-shot GPS Geofence, ZKTeco USB & Gateway Adapter"
            rightContent={
              <div className="flex flex-wrap gap-2">
                <Button size="sm" onClick={() => handleWebClock('CHECK_IN')}>Check In (Web)</Button>
                <Button size="sm" variant="outline" className="bg-white/90 dark:bg-slate-900" onClick={() => handleWebClock('CHECK_OUT')}>Check Out (Web)</Button>
                <Button size="sm" variant="secondary" onClick={handleGpsCheckIn}>
                  <MapPin className="w-4 h-4" />
                  GPS Geofence
                </Button>
                <Button size="sm" variant="outline" className="bg-white/90 dark:bg-slate-900" onClick={() => setCorrOpen(true)}>Request Correction</Button>
              </div>
            }
          />

          {(gpsStatus || gpsBlocked) && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
              <span className={`font-mono-tabular ${gpsBlocked ? 'text-[#B7791F]' : 'text-[#0755AD]'}`}>
                {gpsStatus}
              </span>
              {gpsBlocked && (
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={typeof window !== 'undefined' ? window.location.href : '#'}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium"
                  >
                    {lang === 'lo' ? 'ເປີດໃນແທັບໃໝ່ (GPS)' : 'Open in New Tab'}
                  </a>
                  <Button size="sm" variant="outline" onClick={() => setManualGpsOpen(true)}>
                    {lang === 'lo' ? 'ສົ່ງພິກັດຊົ່ວຄາວ (Provisional)' : 'Submit Provisional GPS'}
                  </Button>
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard title={lang === 'lo' ? 'ບັນທຶກເຂົ້າ-ອອກທັງໝົດ' : 'Total Attendance Logs'} value={attendanceEvents.length} tone="primary" icon={<Clock className="w-4 h-4" />} />
            <KpiCard
              title={lang === 'lo' ? 'ລົງເວລາມື້ນີ້' : "Today's Logs"}
              value={attendanceEvents.filter((a) => a.workDate === new Date().toISOString().slice(0, 10)).length}
              tone="success"
              icon={<CheckCircle2 className="w-4 h-4" />}
            />
            <KpiCard title={lang === 'lo' ? 'ຄຳຮ້ອງແກ້ໄຂເວລາ' : 'Pending Corrections'} value={corrections.filter((c) => c.status === 'SUBMITTED').length} tone="warning" icon={<FileCheck className="w-4 h-4" />} />
            <KpiCard title={lang === 'lo' ? 'ອຸປະກອນ ZKTeco K50' : 'Registered Devices'} value={devices.length} tone="teal" icon={<Cpu className="w-4 h-4" />} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <ModulePieChartCard
              title={lang === 'lo' ? 'ການລົງເວລາຕາມຊ່ອງທາງ' : 'Attendance by Source Method'}
              subtitle={lang === 'lo' ? 'WEB / QR / GPS / USB / GATEWAY' : 'Live DB method distribution'}
              data={aggregateCounts(attendanceEvents, (a) => a.sourceMethod)}
              accent="emerald"
            />
            <ModuleBarChartCard
              title={lang === 'lo' ? 'ສະຖານະການມາວຽກ' : 'Attendance by Status'}
              subtitle={lang === 'lo' ? 'ຈາກບັນທຶກຕົວຈິງ' : 'Live DB status counts'}
              data={aggregateCounts(attendanceEvents, (a) => a.attendanceStatus)}
              color="#0755AD"
              accent="blue"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
            {/* GPS Geofence Location Card */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <MapPin className="w-4 h-4 text-[#0755AD]" />
                  <span>GPS Geofence Location</span>
                </div>
                {canApproveHr && (
                  <Button size="sm" variant="outline" onClick={openEditGeofence}>
                    {t('common.edit')}
                  </Button>
                )}
              </div>
              <div className="text-xs font-medium text-slate-800 dark:text-slate-200">{activeGeofence.nameLo}</div>
              <div className="text-xs font-mono-tabular font-semibold text-[#0755AD] dark:text-[#2196D3]">
                {formatDecimalToDms(activeGeofence.latitude, activeGeofence.longitude)}
              </div>
              <div className="text-[11px] font-mono-tabular text-slate-500">
                {activeGeofence.latitude.toFixed(6)}, {activeGeofence.longitude.toFixed(6)} · {activeGeofence.radiusMeters}m
              </div>
            </div>

            {/* Biometric & Face Gateway Adapter Card */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-2.5 flex flex-col justify-between">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-semibold">
                    <Cpu className="w-4 h-4 text-[#0755AD]" />
                    <span>{lang === 'lo' ? 'ເກດເວ ZKTeco / ໃບໜ້າ' : 'Biometric & Face Gateway'}</span>
                  </div>
                  <StatusBadge status={devices[0]?.connectionStatus || 'NOT_CONFIGURED'} />
                </div>
                <p className="text-xs text-slate-500">
                  {devices[0]?.deviceIdentifier || 'ZK-K50-LHSE-01'} · {devices.length} {lang === 'lo' ? 'ອຸປະກອນ' : 'terminal(s)'} · {deviceSyncLogs.filter((l) => l.status === 'FAILED').length} {lang === 'lo' ? 'ລໍຖ້າ Retry' : 'failed sync(s)'}
                </p>
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() => document.getElementById('biometric-sync-viewer')?.scrollIntoView({ behavior: 'smooth' })}
              >
                {lang === 'lo' ? 'ເປີດບັນທຶກ Sync & Retry' : 'Open Sync Logs & Retry'}
              </Button>
            </div>

            {/* Signed Dynamic QR Attendance */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold flex items-center gap-1.5">
                  <QrCode className="w-4 h-4 text-[#0755AD]" /> Dynamic QR Attendance
                </span>
                {canManageHr && (
                  <Button size="sm" variant="outline" onClick={handleCreateQrSession}>Issue QR</Button>
                )}
              </div>
              {activeQr && (
                <div className="text-[11px] font-mono-tabular break-all bg-slate-50 dark:bg-slate-800 p-2 rounded">
                  Session {activeQr.id} · Expires {formatVientianeDateTime(activeQr.expiresAt)}
                </div>
              )}
              <div className="flex gap-2">
                <Input value={qrInputToken} onChange={(e) => setQrInputToken(e.target.value)} placeholder="Paste QR token..." />
                <Button size="sm" onClick={handleVerifyQrCheckIn}>Verify</Button>
              </div>
            </div>

            {/* ZKTeco USB Fallback Upload */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-2">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Upload className="w-4 h-4 text-[#0755AD]" />
                <span>ZKTeco USB Log Fallback</span>
              </div>
              <FileUploader accept=".dat,.txt,.csv" label="Parse USB .dat/.txt" onFileSelected={handleUsbFile} />
              {usbSummary && (
                <p className="text-xs font-mono-tabular text-[#15966B]">Parsed {usbSummary.totalParsed} rows ({usbSummary.sampleCount} new saved).</p>
              )}
            </div>
          </div>

          <DeviceSyncLogViewer
            id="biometric-sync-viewer"
            profile={profile}
            lang={lang}
            devices={devices}
            deviceSyncLogs={deviceSyncLogs}
            attendanceEvents={attendanceEvents}
            employees={employees}
            units={units}
            canManageHr={canManageHr}
          />

          <DataTable data={attendanceEvents} columns={attCols} keyExtractor={(r) => r.id} />

          {corrections.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-sm font-semibold">Attendance Corrections</h3>
              <DataTable
                data={corrections}
                keyExtractor={(r) => r.id}
                columns={[
                  { key: 'date', header: 'Date', render: (r) => r.workDate },
                  { key: 'type', header: 'Type', render: (r) => `${r.requestedEventType} (${r.requestedTime})` },
                  { key: 'reason', header: 'Reason', render: (r) => r.reason },
                  { key: 'status', header: t('common.status'), render: (r) => <StatusBadge status={r.status} /> },
                  {
                    key: 'act',
                    header: t('common.actions'),
                    render: (r) =>
                      canApproveHr && r.status === 'SUBMITTED' ? (
                        <div className="flex gap-1">
                          <Button size="sm" onClick={() => updateScopedDoc('attendance_corrections', r.id, { status: 'APPROVED', approvedBy: profile.uid })}>
                            Approve
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => updateScopedDoc('attendance_corrections', r.id, { status: 'REJECTED', approvedBy: profile.uid })}>
                            Reject
                          </Button>
                        </div>
                      ) : (
                        '—'
                      )
                  }
                ]}
              />
            </div>
          )}
        </>
      )}

      {subTab === 'work-shifts' && (
        <>
          <ModuleBanner
            tone="blue"
            icon={<Timer className="w-5 h-5" />}
            title={t('hrmSub.work-shifts')}
            subtitle={lang === 'lo' ? 'ກຳນົດກະເຮັດວຽກ, ເວລາພັກ ແລະ ກະກາງຄືນ' : 'Shift Templates, Overnight Windows & Grace Rules'}
            rightContent={
              <div className="flex gap-2">
                <Button size="sm" variant="outline" className="bg-white/90 dark:bg-slate-900" onClick={handleTestOvernightCalc}>Run Server Schedule Calculator</Button>
                {canManageHr && (
                  <Button size="sm" onClick={() => setShiftOpen(true)}>
                    <Plus className="w-4 h-4" /> Create Shift Template
                  </Button>
                )}
              </div>
            }
          />
          {calcResult && (
            <div className="p-3 rounded-lg bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800 text-xs font-mono-tabular flex flex-wrap gap-4">
              <span>Scheduled: {calcResult.scheduledMinutes}m</span>
              <span>Worked: {calcResult.workedMinutes}m</span>
              <span>Late: {calcResult.lateMinutes}m</span>
              <StatusBadge status={calcResult.status} />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard title={lang === 'lo' ? 'ກະເຮັດວຽກທັງໝົດ' : 'Total Shift Templates'} value={shifts.length} tone="primary" icon={<Timer className="w-4 h-4" />} />
            <KpiCard title={lang === 'lo' ? 'ອະນຸມັດແລ້ວ' : 'Approved Shifts'} value={shifts.filter((s) => s.status === 'ACTIVE').length} tone="success" icon={<CheckCircle2 className="w-4 h-4" />} />
            <KpiCard title={lang === 'lo' ? 'ລໍຖ້າອະນຸມັດ' : 'Needs Approval'} value={shifts.filter((s) => s.status === 'NEEDS_APPROVAL').length} tone="warning" icon={<Clock className="w-4 h-4" />} />
            <KpiCard title={lang === 'lo' ? 'ກະກາງຄືນ (Overnight)' : 'Overnight Shifts'} value={shifts.filter((s) => s.isOvernight).length} tone="indigo" icon={<Moon className="w-4 h-4" />} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <ModulePieChartCard
              title={lang === 'lo' ? 'ສະຖານະກະເຮັດວຽກ' : 'Shift Templates by Status'}
              data={aggregateCounts(shifts, (s) => s.status)}
              accent="blue"
            />
            <ModuleBarChartCard
              title={lang === 'lo' ? 'ເວລາຜ່ອນຜັນຕາມກະ (ນາທີ)' : 'Grace Window by Shift (min)'}
              data={shifts.map((s) => ({ name: s.code, value: s.graceMinutes || 0 }))}
              color="#2196D3"
              accent="indigo"
            />
          </div>

          <DataTable
            data={shifts}
            keyExtractor={(r) => r.id}
            columns={[
              { key: 'code', header: 'Code', render: (r) => <span className="font-mono-tabular">{r.code}</span> },
              { key: 'name', header: 'Shift Name', render: (r) => r.nameLo },
              { key: 'window', header: 'Hours', render: (r) => `${r.startTime} - ${r.endTime} ${r.isOvernight ? '(Overnight)' : ''}` },
              { key: 'break', header: 'Break / Grace', render: (r) => `${r.breakMinutes}m / ${r.graceMinutes}m` },
              { key: 'status', header: t('common.status'), render: (r) => <StatusBadge status={r.status} /> }
            ]}
          />
        </>
      )}

      {subTab === 'holidays' && (
        <>
          <ModuleBanner
            tone="teal"
            icon={<CalendarDays className="w-5 h-5" />}
            title={t('hrmSub.holidays')}
            subtitle="Only HR-verified holidays are stored — no fabricated public holidays"
            rightContent={
              canManageHr ? (
                <Button size="sm" onClick={() => setHolOpen(true)}>
                  <Plus className="w-4 h-4" /> Add Verified Holiday
                </Button>
              ) : undefined
            }
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard title={lang === 'lo' ? 'ວັນພັກທັງໝົດ' : 'Total Holidays'} value={holidays.length} tone="primary" icon={<CalendarDays className="w-4 h-4" />} />
            <KpiCard title={lang === 'lo' ? 'ຢືນຢັນໂດຍ HR ແລ້ວ' : 'HR Verified'} value={holidays.filter((h) => h.verifiedByHr).length} tone="success" icon={<CheckCircle2 className="w-4 h-4" />} />
            <KpiCard title={lang === 'lo' ? 'ລໍຖ້າ HR ຢືນຢັນ' : 'Pending Verification'} value={holidays.filter((h) => !h.verifiedByHr).length} tone="warning" icon={<Clock className="w-4 h-4" />} />
            <KpiCard title={lang === 'lo' ? 'ປະຕິທິນອົງກອນ' : 'Org Calendar'} value={holidays.filter((h) => h.calendarScope === 'ORGANIZATION').length} tone="teal" icon={<Building2 className="w-4 h-4" />} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <ModulePieChartCard
              title={lang === 'lo' ? 'ສະຖານະການຢືນຢັນວັນພັກ' : 'Holiday Verification Status'}
              data={aggregateCounts(holidays, (h) => (h.verifiedByHr ? 'VERIFIED' : 'NEEDS_APPROVAL'))}
              accent="teal"
            />
            <ModuleBarChartCard
              title={lang === 'lo' ? 'ວັນພັກຕາມເດືອນ' : 'Holidays by Month'}
              data={aggregateCounts(holidays, (h) => (h.holidayDate || '').slice(0, 7))}
              color="#15966B"
              accent="emerald"
            />
          </div>

          <DataTable
            data={holidays}
            keyExtractor={(r) => r.id}
            columns={[
              { key: 'date', header: 'Date', sortValue: (r) => r.holidayDate, render: (r) => formatVientianeDate(r.holidayDate) },
              { key: 'nameLo', header: 'Lao Name', render: (r) => r.nameLo },
              { key: 'nameEn', header: 'English Name', render: (r) => r.nameEn },
              { key: 'verified', header: 'HR Verified', render: (r) => <StatusBadge status={r.verifiedByHr ? 'APPROVED' : 'NEEDS_APPROVAL'} /> }
            ]}
          />
        </>
      )}

      {subTab === 'leave' && (
        <>
          <ModuleBanner
            tone="indigo"
            icon={<CalendarCheck className="w-5 h-5" />}
            title={t('hrmSub.leave')}
            subtitle={lang === 'lo' ? 'ນະໂຍບາຍວັນລາພັກ, ຍອດວັນລາຄົງເຫຼືອ ແລະ ການອະນຸມັດ' : 'Leave Entitlements, Balances & Approval Workflow'}
            rightContent={
              <div className="flex gap-2">
                {canApproveHr && (
                  <Button size="sm" variant="outline" className="bg-white/90 dark:bg-slate-900" onClick={() => setLeaveTypeOpen(true)}>Add Leave Type</Button>
                )}
                <Button
                  size="sm"
                  onClick={() => {
                    setLTypeId(leaveTypes[0]?.id || '');
                    setLeaveOpen(true);
                  }}
                >
                  <Plus className="w-4 h-4" /> Request Leave
                </Button>
              </div>
            }
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard title="Leave Policies" value={leaveTypes.length} tone="indigo" icon={<FileCheck className="w-4 h-4" />} />
            <KpiCard title="Pending Requests" value={leaveRequests.filter((l) => l.status === 'SUBMITTED').length} tone="warning" icon={<Clock className="w-4 h-4" />} />
            <KpiCard title="Approved Requests" value={leaveRequests.filter((l) => l.status === 'APPROVED').length} tone="success" icon={<CheckCircle2 className="w-4 h-4" />} />
            <KpiCard title={lang === 'lo' ? 'ຈຳນວນມື້ລາພັກລວມ' : 'Total Days Requested'} value={leaveRequests.reduce((s, l) => s + (l.daysRequested || 0), 0)} tone="teal" icon={<CalendarCheck className="w-4 h-4" />} />
          </div>

          <Tabs
            activeId={leaveSubTab}
            onChange={(id) => setLeaveSubTab(id as 'calendar' | 'requests' | 'policies')}
            items={[
              {
                id: 'calendar',
                label: lang === 'lo' ? 'ປະຕິທິນການລາພັກ ແລະ ວັນພັກ' : 'Leave & Holiday Calendar'
              },
              {
                id: 'requests',
                label:
                  lang === 'lo'
                    ? `ຄຳຮ້ອງລາພັກ (${leaveRequests.length})`
                    : `Leave Requests (${leaveRequests.length})`
              },
              {
                id: 'policies',
                label:
                  lang === 'lo'
                    ? `ນະໂຍບາຍວັນລາ (${leaveTypes.length})`
                    : `Leave Policies (${leaveTypes.length})`
              }
            ]}
          />

          {leaveSubTab === 'calendar' && (
            <LeaveCalendarView
              lang={lang}
              leaveRequests={leaveRequests}
              holidays={holidays}
              employees={employees}
              leaveTypes={leaveTypes}
              units={units}
              selectedDepartment={selectedDepartment}
              onRequestLeaveForDate={(isoDate) => {
                setLTypeId(leaveTypes[0]?.id || '');
                setLStart(isoDate);
                setLEnd(isoDate);
                setLDaysReq('1');
                setLeaveOpen(true);
              }}
              onOpenRequestsTab={() => setLeaveSubTab('requests')}
            />
          )}

          {leaveSubTab === 'requests' && (
            <DataTable
              data={leaveRequests}
              keyExtractor={(r) => r.id}
              columns={[
                { key: 'emp', header: 'Employee', render: (r) => employees.find((e) => e.id === r.employeeId)?.fullNameLo || r.employeeId },
                { key: 'dept', header: lang === 'lo' ? 'ພະແນກ' : 'Department', render: (r) => units.find((u) => (u.departmentId || u.id) === r.departmentId)?.code || r.departmentId },
                { key: 'type', header: 'Leave Type', render: (r) => leaveTypes.find((lt) => lt.id === r.leaveTypeId)?.nameLo || r.leaveTypeId },
                { key: 'range', header: 'Dates', render: (r) => `${formatVientianeDate(r.startDate)} — ${formatVientianeDate(r.endDate)} (${r.daysRequested}d)` },
                { key: 'reason', header: 'Reason', render: (r) => r.reason },
                { key: 'status', header: t('common.status'), render: (r) => <StatusBadge status={r.status} /> },
                {
                  key: 'actions',
                  header: t('common.actions'),
                  render: (r) =>
                    canManageHr && ['SUBMITTED', 'DEPARTMENT_REVIEW', 'HR_REVIEW'].includes(r.status) ? (
                      <div className="flex gap-1">
                        <Button size="sm" onClick={() => handleApproveLeave(r, 'APPROVED')}>Approve</Button>
                        <Button size="sm" variant="outline" onClick={() => handleApproveLeave(r, 'RETURNED')}>Return</Button>
                        <Button size="sm" variant="ghost" onClick={() => handleApproveLeave(r, 'REJECTED')}>Reject</Button>
                      </div>
                    ) : (
                      '—'
                    )
                }
              ]}
            />
          )}

          {leaveSubTab === 'policies' && (
            <DataTable
              data={leaveTypes}
              keyExtractor={(r) => r.id}
              columns={[
                { key: 'code', header: lang === 'lo' ? 'ລະຫັດ' : 'Code', render: (r) => <span className="font-mono-tabular font-semibold">{r.code}</span> },
                { key: 'nameLo', header: lang === 'lo' ? 'ຊື່ປະເພດການລາ' : 'Policy Name', render: (r) => (lang === 'en' ? r.nameEn || r.nameLo : r.nameLo) },
                { key: 'days', header: lang === 'lo' ? 'ສິດຕໍ່ປີ' : 'Annual Days', render: (r) => <span className="font-mono-tabular">{r.annualEntitlementDays}d</span> },
                { key: 'partial', header: lang === 'lo' ? 'ລາເຄິ່ງມື້' : 'Partial Day', render: (r) => (r.allowPartialDay ? 'Yes' : 'No') },
                { key: 'status', header: t('common.status'), render: (r) => <StatusBadge status={r.approvalStatus} /> }
              ]}
            />
          )}

          <LeaveUtilizationChart
            lang={lang}
            units={units}
            employees={employees}
            leaveTypes={leaveTypes}
            leaveRequests={leaveRequests}
            leaveBalances={leaveBalances}
            selectedDepartment={selectedDepartment}
            onOpenPoliciesTab={() => setLeaveSubTab('policies')}
            onOpenRequestModal={() => {
              setLTypeId(leaveTypes[0]?.id || '');
              setLeaveOpen(true);
            }}
          />

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <ModulePieChartCard
              title={lang === 'lo' ? 'ຄຳຮ້ອງລາພັກຕາມສະຖານະ' : 'Leave Requests by Status'}
              data={aggregateCounts(leaveRequests, (l) => l.status)}
              accent="indigo"
            />
            <ModuleBarChartCard
              title={lang === 'lo' ? 'ຈຳນວນມື້ລາພັກຕາມປະເພດ' : 'Requested Days by Leave Type'}
              data={aggregateSums(
                leaveRequests,
                (l) => leaveTypes.find((lt) => lt.id === l.leaveTypeId)?.nameLo || l.leaveTypeId,
                (l) => l.daysRequested || 0
              )}
              color="#0755AD"
              allowDecimals
              accent="blue"
            />
          </div>
        </>
      )}

      {subTab === 'overtime' && (
        <>
          <ModuleBanner
            tone="amber"
            icon={<Flame className="w-5 h-5" />}
            title={t('hrmSub.overtime')}
            subtitle={lang === 'lo' ? 'ການຂໍ OT, ການຢືນຢັນຊົ່ວໂມງຕົວຈິງ ແລະ ຊົ່ວໂມງທີ່ອະນຸມັດຈ່າຍ' : 'Overtime Requests, Actual Confirmation & Payable Approval'}
            rightContent={
              <Button size="sm" onClick={() => setOtOpen(true)}>
                <Plus className="w-4 h-4" /> Request Overtime
              </Button>
            }
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard title={lang === 'lo' ? 'ຄຳຮ້ອງ OT ທັງໝົດ' : 'Total OT Requests'} value={overtimeRequests.length} tone="primary" icon={<Flame className="w-4 h-4" />} />
            <KpiCard title={lang === 'lo' ? 'ລໍຖ້າກວດສອບ/ອະນຸມັດ' : 'Pending Review'} value={overtimeRequests.filter((o) => !['APPROVED', 'REJECTED'].includes(o.status)).length} tone="warning" icon={<Clock className="w-4 h-4" />} />
            <KpiCard title={lang === 'lo' ? 'ຊົ່ວໂມງທີ່ຂໍ OT' : 'Requested Hours'} value={`${overtimeRequests.reduce((s, o) => s + (o.requestedHours || 0), 0)}h`} tone="info" icon={<Timer className="w-4 h-4" />} />
            <KpiCard
              title={lang === 'lo' ? 'ຊົ່ວໂມງ OT ທີ່ອະນຸມັດຈ່າຍ' : 'Approved Payable Hours'}
              value={`${overtimeRequests.filter((o) => o.status === 'APPROVED').reduce((s, o) => s + (o.approvedPayableHours ?? 0), 0)}h`}
              tone="success"
              icon={<CheckCircle2 className="w-4 h-4" />}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <ModulePieChartCard
              title={lang === 'lo' ? 'ຄຳຮ້ອງ OT ຕາມສະຖານະ' : 'Overtime Requests by Status'}
              data={aggregateCounts(overtimeRequests, (o) => o.status)}
              accent="amber"
            />
            <ModuleBarChartCard
              title={lang === 'lo' ? 'ຊົ່ວໂມງ OT ຕາມພະແນກ' : 'Requested OT Hours by Department'}
              data={aggregateSums(overtimeRequests, (o) => o.departmentId, (o) => o.requestedHours || 0)}
              color="#E6A126"
              allowDecimals
              accent="emerald"
            />
          </div>

          <DataTable
            data={overtimeRequests}
            keyExtractor={(r) => r.id}
            columns={[
              { key: 'emp', header: 'Employee', render: (r) => employees.find((e) => e.id === r.employeeId)?.fullNameLo || r.employeeId },
              { key: 'date', header: 'OT Date', render: (r) => formatVientianeDate(r.otDate) },
              { key: 'hrs', header: 'Req / Actual / Paid (h)', render: (r) => `${r.requestedHours} / ${r.actualConfirmedHours ?? 0} / ${r.approvedPayableHours ?? 0}` },
              { key: 'reason', header: 'Reason', render: (r) => r.reason },
              { key: 'status', header: t('common.status'), render: (r) => <StatusBadge status={r.status} /> },
              {
                key: 'actions',
                header: t('common.actions'),
                render: (r) =>
                  canManageHr && !['APPROVED', 'REJECTED'].includes(r.status) ? (
                    <div className="flex gap-1">
                      {r.status === 'SUBMITTED' && (
                        <Button size="sm" variant="outline" onClick={() => handleAdvanceOt(r, 'ACTUAL_CONFIRMED')}>
                          Confirm Actual
                        </Button>
                      )}
                      {r.status === 'ACTUAL_CONFIRMED' && (
                        <Button size="sm" onClick={() => handleAdvanceOt(r, 'APPROVED')}>
                          Final Approve
                        </Button>
                      )}
                      <Button size="sm" variant="ghost" onClick={() => handleAdvanceOt(r, 'REJECTED')}>Reject</Button>
                    </div>
                  ) : (
                    '—'
                  )
              }
            ]}
          />
        </>
      )}

      {/* Modals */}
      <Modal open={corrOpen} onClose={() => setCorrOpen(false)} title="Submit Attendance Correction">
        <form onSubmit={handleSubmitCorrection} className="space-y-3">
          <DatePicker label="Work Date" value={corrDate} onChange={(e) => setCorrDate(e.target.value)} required />
          <Select label="Event Type" value={corrType} onChange={(e) => setCorrType(e.target.value as 'CHECK_IN' | 'CHECK_OUT')} options={[{ value: 'CHECK_IN', label: 'CHECK_IN' }, { value: 'CHECK_OUT', label: 'CHECK_OUT' }]} />
          <Input label="Requested Time (HH:MM)" value={corrTime} onChange={(e) => setCorrTime(e.target.value)} required />
          <Input label="Reason" value={corrReason} onChange={(e) => setCorrReason(e.target.value)} required />
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setCorrOpen(false)}>Cancel</Button><Button type="submit">Submit</Button></div>
        </form>
      </Modal>

      <Modal open={shiftOpen} onClose={() => setShiftOpen(false)} title="Create Shift Template">
        <form onSubmit={handleSaveShift} className="space-y-3">
          <Input label="Shift Code" value={sCode} onChange={(e) => setSCode(e.target.value)} required />
          <Input label="Shift Name (Lao)" value={sNameLo} onChange={(e) => setSNameLo(e.target.value)} required />
          <div className="grid grid-cols-2 gap-3">
            <Input label="Start Time" value={sStart} onChange={(e) => setSStart(e.target.value)} required />
            <Input label="End Time" value={sEnd} onChange={(e) => setSEnd(e.target.value)} required />
          </div>
          <label className="flex items-center gap-2 text-xs">
            <input type="checkbox" checked={sOvernight} onChange={(e) => setSOvernight(e.target.checked)} />
            Overnight Shift (end crosses midnight)
          </label>
          <div className="grid grid-cols-2 gap-3">
            <Input label="Break Minutes" type="number" value={sBreak} onChange={(e) => setSBreak(e.target.value)} />
            <Input label="Grace Minutes" type="number" value={sGrace} onChange={(e) => setSGrace(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setShiftOpen(false)}>Cancel</Button><Button type="submit">Save</Button></div>
        </form>
      </Modal>

      <Modal open={holOpen} onClose={() => setHolOpen(false)} title="Add Verified Holiday">
        <form onSubmit={handleSaveHoliday} className="space-y-3">
          <DatePicker label="Date" value={hDate} onChange={(e) => setHDate(e.target.value)} required />
          <Input label="Name (Lao)" value={hNameLo} onChange={(e) => setHNameLo(e.target.value)} required />
          <Input label="Name (English)" value={hNameEn} onChange={(e) => setHNameEn(e.target.value)} />
          <label className="flex items-center gap-2 text-xs">
            <input type="checkbox" checked={hVerified} onChange={(e) => setHVerified(e.target.checked)} />
            Verified by LHSE HR Policy
          </label>
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setHolOpen(false)}>Cancel</Button><Button type="submit">Save</Button></div>
        </form>
      </Modal>

      <Modal open={leaveTypeOpen} onClose={() => setLeaveTypeOpen(false)} title="Add Leave Type">
        <form onSubmit={handleSaveLeaveType} className="space-y-3">
          <Input label="Code" value={ltCode} onChange={(e) => setLtCode(e.target.value)} required />
          <Input label="Name (Lao)" value={ltNameLo} onChange={(e) => setLtNameLo(e.target.value)} required />
          <Input label="Annual Entitlement (Days)" type="number" value={ltDays} onChange={(e) => setLtDays(e.target.value)} required />
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setLeaveTypeOpen(false)}>Cancel</Button><Button type="submit">Save</Button></div>
        </form>
      </Modal>

      <Modal open={leaveOpen} onClose={() => setLeaveOpen(false)} title="Submit Leave Request">
        <form onSubmit={handleSubmitLeave} className="space-y-3">
          <Select
            label="Leave Type"
            value={lTypeId}
            onChange={(e) => setLTypeId(e.target.value)}
            options={leaveTypes.length ? leaveTypes.map((lt) => ({ value: lt.id, label: `${lt.nameLo} (${lt.annualEntitlementDays}d)` })) : [{ value: '', label: 'Ask HR to configure leave types first' }]}
          />
          <div className="grid grid-cols-2 gap-3">
            <DatePicker label="Start Date" value={lStart} onChange={(e) => setLStart(e.target.value)} required />
            <DatePicker label="End Date" value={lEnd} onChange={(e) => setLEnd(e.target.value)} required />
          </div>
          <Input label="Days Requested" type="number" step="0.5" min="0.5" value={lDaysReq} onChange={(e) => setLDaysReq(e.target.value)} required />
          <Input label="Reason" value={lReason} onChange={(e) => setLReason(e.target.value)} required />
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setLeaveOpen(false)}>Cancel</Button><Button type="submit" disabled={!lTypeId}>Submit</Button></div>
        </form>
      </Modal>

      <Modal open={otOpen} onClose={() => setOtOpen(false)} title="Request Overtime">
        <form onSubmit={handleSubmitOt} className="space-y-3">
          <DatePicker label="OT Date" value={otDate} onChange={(e) => setOtDate(e.target.value)} required />
          <Input label="Requested Hours" type="number" step="0.5" min="0.5" value={otHours} onChange={(e) => setOtHours(e.target.value)} required />
          <Input label="Reason" value={otReason} onChange={(e) => setOtReason(e.target.value)} required />
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setOtOpen(false)}>Cancel</Button><Button type="submit">Submit</Button></div>
        </form>
      </Modal>

      <Modal open={geoModalOpen} onClose={() => setGeoModalOpen(false)} title="Configure GPS Geofence Location">
        <form onSubmit={handleSaveGeofence} className="space-y-3">
          <Input label="Location Name (Lao)" value={geoNameLo} onChange={(e) => setGeoNameLo(e.target.value)} required />
          <Input
            label="Coordinates (DMS or Decimal Lat, Lon)"
            value={geoCoordInput}
            onChange={(e) => setGeoCoordInput(e.target.value)}
            placeholder={`17°58'02.29"N 102°36'56.93"E`}
            required
          />
          <Input label="Radius (meters, 10–5000)" type="number" min="10" max="5000" value={geoRadius} onChange={(e) => setGeoRadius(e.target.value)} required />
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setGeoModalOpen(false)}>Cancel</Button><Button type="submit">Save Geofence</Button></div>
        </form>
      </Modal>

      <Modal open={manualGpsOpen} onClose={() => setManualGpsOpen(false)} title="Provisional Manual GPS Check-In">
        <form onSubmit={handleManualProvisionalGps} className="space-y-3">
          <p className="text-xs text-slate-500">
            {lang === 'lo'
              ? 'ເມື່ອບຣາວເຊີ/Iframe ບລັອກສິດ GPS ອັດຕະໂນມັດ, ທ່ານສາມາດແຈ້ງພິກັດປັດຈຸບັນເປັນ PROVISIONAL (ລໍຖ້າ HR ກວດສອບ).'
              : 'When browser/iframe blocks automatic geolocation, submit your current coordinates as PROVISIONAL for HR review.'}
          </p>
          <Input
            label="Your Current Coordinates (DMS or Decimal Lat, Lon)"
            value={manualCoordInput}
            onChange={(e) => setManualCoordInput(e.target.value)}
            placeholder={`17°58'02.29"N 102°36'56.93"E or 17.967303, 102.615814`}
            required
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setManualGpsOpen(false)}>Cancel</Button>
            <Button type="submit">Submit Provisional Check-In</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
