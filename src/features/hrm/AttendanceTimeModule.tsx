import React from 'react';
import { useTranslation } from 'react-i18next';
import { Building2, CalendarCheck, CalendarDays, CalendarRange, CheckCircle2, Clock, Cpu, Eye, FileCheck, Lock, LogIn, LogOut, MapPin, Moon, Plus, QrCode, RotateCcw, ScanLine, ShieldCheck, Timer, Upload } from 'lucide-react';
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
import { CARD_GRID_TONES } from '../../config/moduleIcons';
import { LeaveCalendarView } from '../../components/charts/LeaveCalendarView';
import { LeaveUtilizationChart } from '../../components/charts/LeaveUtilizationChart';
import { DeviceSyncLogViewer } from '../../components/charts/DeviceSyncLogViewer';
import { BiometricSyncMonitorWidget } from '../../components/charts/BiometricSyncMonitorWidget';
import { OfficeGeofenceLiveMap } from '../../components/charts/OfficeGeofenceLiveMap';
import { QrAttendanceKioskModal } from '../../components/attendance/QrAttendanceKioskModal';
import { LeavePolicyMatrix } from './LeavePolicyMatrix';
import { LeaveApprovalProgressStepper } from '../../components/hrm/LeaveApprovalProgressStepper';
import {
  LiveAttendanceBadge,
  LiveAttendanceStatusStrip
} from '../../components/hrm/LiveAttendanceBadge';
import {
  buildLiveAttendanceRosterSummary,
  resolveEmployeeLiveAttendanceStatus
} from '../../utils/liveAttendanceStatus';
import { evaluateLeaveApprovalGuard } from '../../utils/leaveApprovalWorkflow';
import { AttendancePunctualityChart } from '../../components/charts/AttendancePunctualityChart';
import { AttendanceNormalHoursChart } from '../../components/charts/AttendanceNormalHoursChart';
import {
  buildAttendancePunctualitySummary,
  type PunctualityFilter
} from '../../utils/attendancePunctuality';
import {
  buildAttendanceWorkingHoursSummary,
  type WorkingHoursTrendWindow
} from '../../utils/attendanceWorkingHours';
import {
  computeAttendanceDatePreset,
  filterAttendanceEventsByDateRange,
  isInvalidDateRange,
  type AttendanceDatePreset
} from '../../utils/attendanceDateFilter';
import { buildSanitizedLeaveTypePayload } from '../../utils/leavePolicyMatrix';
import { calculateLeaveRequestDays } from '../../utils/leaveCalendar';
import { encodeSignedOfficeQrToken, parseQrScanPayload } from '../../utils/qrAttendance';
import { approveOrRejectLeaveAtomic, LeaveTransactionError } from '../../utils/leaveTransaction';
import { useToast } from '../../hooks/useToast';
import {
  apiFetch,
  fetchMyWorkDateAttendanceEvents,
  formatDepartmentCode,
  formatVientianeDate,
  formatVientianeDateTime,
  saveScopedDoc,
  updateScopedDoc,
  writeAuditLog
} from '../../services/firestoreService';
import {
  LHSE_HONGSA_FLYASH_GEOFENCE_DEFAULT,
  LHSE_HQ_GEOFENCE_DEFAULT,
  findNearestOfficeGeofence,
  formatDecimalToDms,
  parseDmsPair,
  resolveOfficeGeofences
} from '../../utils/geofence';
import {
  formatDays,
  translateDomainEnum,
  translateStatus
} from '../../utils/laoLabels';
import {
  executeBulkStatusUpdate,
  formatBulkStatusResultMessage
} from '../../utils/bulkStatusUpdate';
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
  QrSessionRecord,
  ReportingRelationship,
  ShiftTemplateRecord,
  UserProfile
} from '../../types/enterprise';

export const AttendanceTimeModule: React.FC<{
  subTab: 'attendance' | 'work-shifts' | 'holidays' | 'leave';
  profile: UserProfile;
  lang: LanguageCode;
  units?: OrganizationalUnit[];
  relationships?: ReportingRelationship[];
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
}> = ({
  subTab,
  profile,
  lang,
  units = [],
  relationships = [],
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
  leaveBalances
}) => {
  const { t } = useTranslation();
  const { pushToast } = useToast();
  const isLo = lang === 'lo';

  const isReadOnlyUnassigned = profile.departmentId === 'UNASSIGNED' && profile.roleTemplate === 'EMPLOYEE_USER';
  const canManageHr = !isReadOnlyUnassigned && ['SUPER_ADMIN', 'HR_ADMIN', 'DEPARTMENT_ADMIN'].includes(profile.roleTemplate);
  const canApproveHr = !isReadOnlyUnassigned && ['SUPER_ADMIN', 'HR_ADMIN'].includes(profile.roleTemplate);

  // QR Session + Kiosk + GPS state
  const [activeQr, setActiveQr] = React.useState<QrSessionRecord | null>(null);
  const [qrInputToken, setQrInputToken] = React.useState('');
  const [qrKioskOpen, setQrKioskOpen] = React.useState(false);
  const [gpsStatus, setGpsStatus] = React.useState<string>('');
  const [gpsBlocked, setGpsBlocked] = React.useState<boolean>(false);
  const [manualGpsOpen, setManualGpsOpen] = React.useState<boolean>(false);
  const [manualCoordInput, setManualCoordInput] = React.useState<string>('');
  const [usbSummary, setUsbSummary] = React.useState<{ totalParsed: number; sampleCount: number } | null>(null);
  const [geoModalOpen, setGeoModalOpen] = React.useState(false);
  const [geoNameLo, setGeoNameLo] = React.useState<string>(LHSE_HQ_GEOFENCE_DEFAULT.nameLo);
  const [geoCoordInput, setGeoCoordInput] = React.useState<string>(LHSE_HQ_GEOFENCE_DEFAULT.dmsLabel);
  const [geoRadius, setGeoRadius] = React.useState<string>(String(LHSE_HQ_GEOFENCE_DEFAULT.radiusMeters));

  // Attendance sub-view, history date range, punctuality & normal working hours filter state
  const [attViewTab, setAttViewTab] = React.useState<'summary' | 'records' | 'devices'>('summary');
  const [hoursTrendWindow, setHoursTrendWindow] = React.useState<WorkingHoursTrendWindow>('6M');
  const [attDatePreset, setAttDatePreset] = React.useState<AttendanceDatePreset>('ALL');
  const [attFromDate, setAttFromDate] = React.useState<string>('');
  const [attToDate, setAttToDate] = React.useState<string>('');
  const [attPunctualityFilter, setAttPunctualityFilter] = React.useState<PunctualityFilter>('ALL');
  const [liveNowMs, setLiveNowMs] = React.useState<number>(() => Date.now());

  // Tick real-time attendance clock every 1s while viewing the live Attendance tab
  React.useEffect(() => {
    if (subTab !== 'attendance') return;
    setLiveNowMs(Date.now());
    const timer = window.setInterval(() => setLiveNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [subTab]);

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
  const [lExcludeNonWorking, setLExcludeNonWorking] = React.useState(true);
  const [lHalfDay, setLHalfDay] = React.useState(false);
  const [lDaysReq, setLDaysReq] = React.useState('1');
  const [lReason, setLReason] = React.useState('');
  const [busyLeaveIds, setBusyLeaveIds] = React.useState<Set<string>>(() => new Set());
  const [inspectingLeaveId, setInspectingLeaveId] = React.useState<string | null>(null);

  const selectedLeaveType = React.useMemo(
    () => leaveTypes.find((lt) => lt.id === lTypeId) || null,
    [leaveTypes, lTypeId]
  );

  const leaveDuration = React.useMemo(
    () =>
      calculateLeaveRequestDays({
        startDate: lStart,
        endDate: lEnd,
        holidays,
        excludeNonWorkingDays: lExcludeNonWorking,
        isHalfDay: lHalfDay
      }),
    [lStart, lEnd, holidays, lExcludeNonWorking, lHalfDay]
  );

  React.useEffect(() => {
    setLDaysReq(leaveDuration.isValidRange ? String(leaveDuration.requestedDays) : '0');
  }, [leaveDuration.isValidRange, leaveDuration.requestedDays]);

  const handleLeaveTypeChange = (nextTypeId: string) => {
    setLTypeId(nextTypeId);
    const nextLt = leaveTypes.find((lt) => lt.id === nextTypeId);
    const isMaternity = nextLt?.code?.toUpperCase().includes('MATERNITY') ?? false;
    setLExcludeNonWorking(!isMaternity);
    if (nextLt && nextLt.allowPartialDay === false) {
      setLHalfDay(false);
    }
  };

  const handleLeaveStartChange = (nextStart: string) => {
    setLStart(nextStart);
    if (nextStart && (!lEnd || lEnd < nextStart)) {
      setLEnd(nextStart);
    } else if (nextStart !== lEnd) {
      setLHalfDay(false);
    }
  };

  const handleLeaveEndChange = (nextEnd: string) => {
    setLEnd(nextEnd);
    if (nextEnd !== lStart) {
      setLHalfDay(false);
    }
  };

  const selfEmp = employees.find(
    (e) =>
      e.linkedUserId === profile.uid ||
      (Boolean(profile.email) && Boolean(e.email) && e.email!.toLowerCase() === profile.email.toLowerCase())
  );
  const recordedAttendanceIdsRef = React.useRef<Set<string>>(new Set());

  const liveAttendanceRoster = React.useMemo(
    () => buildLiveAttendanceRosterSummary(employees, attendanceEvents, liveNowMs, lang),
    [employees, attendanceEvents, liveNowMs, lang]
  );

  const selfLivePresence = React.useMemo(
    () => resolveEmployeeLiveAttendanceStatus(selfEmp?.id || profile.uid, attendanceEvents, liveNowMs),
    [selfEmp?.id, profile.uid, attendanceEvents, liveNowMs]
  );

  const resolveSafeDepartmentId = (deptId?: string) => {
    const candidate = (deptId || selfEmp?.departmentId || profile.departmentId || 'ADM-FIN').trim();
    return candidate.length >= 2 ? candidate : 'ADM-FIN';
  };

  const getVientianeWorkDate = (now = new Date()) =>
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Vientiane',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(now);

  const attDateRangeInvalid = React.useMemo(
    () => isInvalidDateRange({ fromDate: attFromDate, toDate: attToDate }),
    [attFromDate, attToDate]
  );

  const hasActiveAttDateFilter = Boolean(attFromDate || attToDate);

  const filteredAttendanceEvents = React.useMemo(
    () => filterAttendanceEventsByDateRange(attendanceEvents, { fromDate: attFromDate, toDate: attToDate }),
    [attendanceEvents, attFromDate, attToDate]
  );

  const attendancePunctualitySummary = React.useMemo(
    () => buildAttendancePunctualitySummary(filteredAttendanceEvents, shifts),
    [filteredAttendanceEvents, shifts]
  );

  const attendanceWorkingHoursSummary = React.useMemo(
    () =>
      buildAttendanceWorkingHoursSummary({
        events: filteredAttendanceEvents,
        shifts,
        units,
        trendWindow: hoursTrendWindow,
        anchorDate: attToDate || getVientianeWorkDate()
      }),
    [filteredAttendanceEvents, shifts, units, hoursTrendWindow, attToDate]
  );

  const attDateRangeLabel =
    hasActiveAttDateFilter && !attDateRangeInvalid
      ? `${attFromDate ? formatVientianeDate(attFromDate) : '...'} → ${attToDate ? formatVientianeDate(attToDate) : '...'}`
      : undefined;

  const displayedAttendanceEvents = React.useMemo(() => {
    if (attPunctualityFilter === 'ALL') return filteredAttendanceEvents;
    return filteredAttendanceEvents.filter(
      (ev) =>
        ev.eventType === 'CHECK_IN' &&
        attendancePunctualitySummary.classifiedByEventId[ev.id] === attPunctualityFilter
    );
  }, [filteredAttendanceEvents, attPunctualityFilter, attendancePunctualitySummary.classifiedByEventId]);

  const handleSelectAttDatePreset = (preset: Exclude<AttendanceDatePreset, 'CUSTOM'>) => {
    const range = computeAttendanceDatePreset(preset);
    setAttDatePreset(preset);
    setAttFromDate(range.fromDate);
    setAttToDate(range.toDate);
  };

  const handleAttFromDateChange = (nextFrom: string) => {
    setAttFromDate(nextFrom);
    setAttDatePreset(nextFrom || attToDate ? 'CUSTOM' : 'ALL');
  };

  const handleAttToDateChange = (nextTo: string) => {
    setAttToDate(nextTo);
    setAttDatePreset(attFromDate || nextTo ? 'CUSTOM' : 'ALL');
  };

  const handleResetAttDateFilter = () => {
    setAttDatePreset('ALL');
    setAttFromDate('');
    setAttToDate('');
    setAttPunctualityFilter('ALL');
  };

  const handleWebClock = async (eventType: 'CHECK_IN' | 'CHECK_OUT') => {
    if (isReadOnlyUnassigned) {
      pushToast('error', isLo ? 'ບັນຊີລໍຖ້າກຳນົດພະແນກ (Read-Only): ບໍ່ສາມາດລົງເວລາໄດ້ເທື່ອ' : 'Read-only onboarding account: administrator must assign an LHSE department first');
      return;
    }
    const workDate = getVientianeWorkDate();
    const empId = selfEmp?.id || profile.uid;
    const canonicalDocId = `att-daily_${empId.replace(/[^a-zA-Z0-9_\-]/g, '_')}_${workDate}_${eventType}`;
    let existing = attendanceEvents.some(
      (a) => a.id === canonicalDocId || (a.employeeId === empId && a.workDate === workDate && a.eventType === eventType)
    ) || recordedAttendanceIdsRef.current.has(canonicalDocId);
    if (!existing) {
      const serverToday = await fetchMyWorkDateAttendanceEvents(profile.uid, workDate);
      existing = serverToday.some(
        (a) => a.id === canonicalDocId || (a.employeeId === empId && a.workDate === workDate && a.eventType === eventType)
      );
    }
    const eventLabel = isLo
      ? eventType === 'CHECK_IN'
        ? 'ເຂົ້າວຽກ Check In'
        : 'ອອກວຽກ Check Out'
      : eventType === 'CHECK_IN'
        ? 'Check In'
        : 'Check Out';
    if (existing) {
      recordedAttendanceIdsRef.current.add(canonicalDocId);
      pushToast('info', isLo ? `ມີການບັນທຶກ ${eventLabel} ຊ້ຳສຳລັບວັນທີ ${workDate} ແລ້ວ` : `Duplicate ${eventLabel} already recorded for ${workDate}`);
      return;
    }
    recordedAttendanceIdsRef.current.add(canonicalDocId);
    try {
      const res = await apiFetch<{
        ok?: boolean;
        valid?: boolean;
        code?: string;
        error?: string;
        workDate?: string;
        attendanceEventId?: string;
      }>('/api/v1/attendance/web-checkin', profile, {
        method: 'POST',
        body: JSON.stringify({
          employeeId: empId,
          eventType
        })
      });
      if (!res.ok && !res.valid) {
        recordedAttendanceIdsRef.current.delete(canonicalDocId);
        if (res.code === 'ATTENDANCE_DUPLICATE') {
          recordedAttendanceIdsRef.current.add(canonicalDocId);
          pushToast('info', isLo ? `ມີການບັນທຶກ ${eventLabel} ຊ້ຳສຳລັບວັນທີ ${res.workDate || workDate} ແລ້ວ` : res.error || `Duplicate ${eventLabel} already recorded`);
          return;
        }
        pushToast('error', res.error || (isLo ? 'ບັນທຶກການລົງເວລາບໍ່ສຳເລັດ' : 'Failed to record attendance'));
        return;
      }
      if (res.attendanceEventId) {
        recordedAttendanceIdsRef.current.add(res.attendanceEventId);
      }
      pushToast('success', isLo ? `ບັນທຶກ ${eventLabel} ສຳເລັດແລ້ວ` : `${eventLabel} recorded`);
    } catch (err) {
      recordedAttendanceIdsRef.current.delete(canonicalDocId);
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('ATTENDANCE_DUPLICATE') || msg.toLowerCase().includes('already recorded')) {
        recordedAttendanceIdsRef.current.add(canonicalDocId);
        pushToast('info', isLo ? `ມີການບັນທຶກ ${translateDomainEnum(eventType, lang)} ຊ້ຳສຳລັບວັນທີ ${workDate} ແລ້ວ` : msg);
        return;
      }
      pushToast('error', msg || (isLo ? 'ບັນທຶກການລົງເວລາບໍ່ສຳເລັດ' : 'Failed to record attendance'));
    }
  };

  const handleCreateQrSession = async () => {
    try {
      const deptId = resolveSafeDepartmentId(activeGeofence.departmentId);
      const session = await apiFetch<QrSessionRecord>('/api/v1/attendance/qr-sessions', profile, {
        method: 'POST',
        body: JSON.stringify({
          departmentId: deptId,
          officeId: activeGeofence.officeCode || 'VTE-HQ',
          ttlMinutes: 5
        })
      });
      setActiveQr(session);
      setQrInputToken(encodeSignedOfficeQrToken(session, activeGeofence.officeCode));
      pushToast(
        'success',
        isLo
          ? `ສ້າງລະຫັດ QR ລົງເວລາ (${activeGeofence.officeCode}) ສຳເລັດແລ້ວ (ອາຍຸ 5 ນາທີ)`
          : `Signed QR attendance session generated for ${activeGeofence.officeCode} (5 min TTL)`
      );
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : isLo ? 'ສ້າງລະຫັດ QR ບໍ່ສຳເລັດ' : 'Failed to issue QR session');
    }
  };

  const handleVerifyQrCheckIn = async () => {
    if (isReadOnlyUnassigned) {
      pushToast('error', isLo ? 'ບັນຊີລໍຖ້າກຳນົດພະແນກ (Read-Only): ບໍ່ສາມາດລົງເວລາໄດ້ເທື່ອ' : 'Read-only onboarding account: administrator must assign an LHSE department first');
      return;
    }
    const parsed = parseQrScanPayload(qrInputToken);
    if (parsed.kind !== 'OFFICE_QR') {
      pushToast('error', isLo ? 'ຮູບແບບລະຫັດ QR ບໍ່ຖືກຕ້ອງ' : 'Invalid QR token format');
      return;
    }
    const empId = selfEmp?.id || profile.uid;
    try {
      // V3.2.1 (V321-003): Single atomic server commit (consumes qr_sessions + writes attendance_events + audit_logs)
      const res = await apiFetch<{
        valid: boolean;
        code?: string;
        error?: string;
        reason?: string;
        serverTimestampUtc?: string;
        workDate?: string;
        attendanceEventId?: string;
      }>('/api/v1/attendance/qr-checkin', profile, {
        method: 'POST',
        body: JSON.stringify({
          id: parsed.id,
          departmentId: parsed.departmentId,
          nonce: parsed.nonce,
          expiresAt: parsed.expiresAt,
          signature: parsed.signature,
          employeeId: empId,
          eventType: 'CHECK_IN'
        })
      });
      if (!res.valid) {
        if (res.code === 'ATTENDANCE_DUPLICATE') {
          pushToast(
            'info',
            isLo
              ? `ມີການລົງເວລາຜ່ານ QR ສຳລັບວັນທີ ${res.workDate || ''} ແລ້ວ`
              : res.error || 'QR check-in already recorded for today'
          );
          return;
        }
        pushToast('error', isLo ? `ການລົງເວລາ QR ຖືກປະຕິເສດ: ${res.error || res.reason || ''}` : `QR check-in rejected: ${res.error || res.reason || ''}`);
        return;
      }
      if (res.attendanceEventId) {
        recordedAttendanceIdsRef.current.add(res.attendanceEventId);
      }
      pushToast('success', isLo ? 'ບັນທຶກການລົງເວລາຜ່ານ QR ສຳເລັດແລ້ວ (Atomic)' : 'Signed QR check-in atomically recorded');
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('ATTENDANCE_DUPLICATE') || msg.toLowerCase().includes('already recorded')) {
        pushToast('info', isLo ? 'ມີການລົງເວລາຜ່ານ QR ສຳລັບມື້ນີ້ແລ້ວ' : msg);
        return;
      }
      pushToast('error', msg || (isLo ? 'ຢືນຢັນ QR ບໍ່ສຳເລັດ' : 'QR verification failed'));
    }
  };

  const availableGeofences = React.useMemo(
    () => resolveOfficeGeofences(geofences),
    [geofences]
  );

  const [selectedGeofenceId, setSelectedGeofenceId] = React.useState<string>(() =>
    selectedDepartment === 'FLY-ASH' || selfEmp?.departmentId === 'FLY-ASH'
      ? LHSE_HONGSA_FLYASH_GEOFENCE_DEFAULT.id
      : LHSE_HQ_GEOFENCE_DEFAULT.id
  );

  React.useEffect(() => {
    if (selectedDepartment === 'FLY-ASH') {
      setSelectedGeofenceId(LHSE_HONGSA_FLYASH_GEOFENCE_DEFAULT.id);
    }
  }, [selectedDepartment]);

  const activeGeofence = React.useMemo(
    () =>
      availableGeofences.find((g) => g.id === selectedGeofenceId) ||
      availableGeofences[0] ||
      LHSE_HQ_GEOFENCE_DEFAULT,
    [availableGeofences, selectedGeofenceId]
  );

  const openEditGeofence = () => {
    setGeoNameLo(activeGeofence.nameLo || LHSE_HQ_GEOFENCE_DEFAULT.nameLo);
    setGeoCoordInput(formatDecimalToDms(activeGeofence.latitude, activeGeofence.longitude));
    setGeoRadius(String(activeGeofence.radiusMeters || 200));
    setGeoModalOpen(true);
  };

  const handlePickGeofenceFromMap = (latitude: number, longitude: number) => {
    setGeoNameLo(activeGeofence.nameLo || LHSE_HQ_GEOFENCE_DEFAULT.nameLo);
    setGeoCoordInput(formatDecimalToDms(latitude, longitude));
    setGeoRadius(String(activeGeofence.radiusMeters || 200));
    setGeoModalOpen(true);
  };

  const handleSaveGeofence = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canApproveHr) return;
    const parsedCoords = parseDmsPair(geoCoordInput);
    if (!parsedCoords) {
      pushToast('error', isLo ? 'ພິກັດບໍ່ຖືກຕ້ອງ ກະລຸນາປ້ອນແບບ DMS ຫຼື ທົດສະນິຍົມ lat, lon' : 'Invalid coordinates. Enter DMS (e.g. 17°58\'02.29"N 102°36\'56.93"E) or decimal lat, lon.');
      return;
    }
    const radiusMeters = Math.min(5000, Math.max(10, Math.round(Number(geoRadius) || 200)));
    const now = new Date().toISOString();
    const geoId = activeGeofence.id || LHSE_HQ_GEOFENCE_DEFAULT.id;
    const existingDoc = geofences.find((g) => g.id === geoId);
    await saveScopedDoc('geofences', geoId, {
      id: geoId,
      organizationId: 'LHSE',
      departmentId: existingDoc?.departmentId || activeGeofence.departmentId || profile.departmentId || 'ADM-FIN',
      nameLo: geoNameLo.trim() || activeGeofence.nameLo,
      nameEn: existingDoc?.nameEn || activeGeofence.nameEn || geoNameLo.trim(),
      latitude: parsedCoords.latitude,
      longitude: parsedCoords.longitude,
      radiusMeters,
      status: 'ACTIVE',
      createdAt: existingDoc?.createdAt || now,
      createdBy: existingDoc?.createdBy || profile.uid,
      updatedAt: now,
      version: (existingDoc?.version || 0) + 1
    });
    await writeAuditLog(profile, 'GEOFENCE_UPDATED', 'GEOFENCE', geoId, 'SUCCESS', `${activeGeofence.officeCode}: ${formatDecimalToDms(parsedCoords.latitude, parsedCoords.longitude)} (${radiusMeters}m)`);
    pushToast('success', isLo ? 'ບັນທຶກຕຳແໜ່ງພິກັດ GPS ສຳເລັດແລ້ວ' : 'GPS Geofence location saved');
    setGeoModalOpen(false);
  };

  const verifyAndRecordGps = async (
    userLat: number,
    userLon: number,
    accuracyMeters: number,
    manualProvisional = false
  ) => {
    if (isReadOnlyUnassigned) {
      pushToast('error', isLo ? 'ບັນຊີລໍຖ້າກຳນົດພະແນກ (Read-Only): ບໍ່ສາມາດລົງເວລາ GPS ໄດ້ເທື່ອ' : 'Read-only onboarding account: administrator must assign an LHSE department first');
      return;
    }
    // Check selected office geofence; if user is physically inside another active LHSE office geofence (e.g. Hongsa), match that site automatically
    let targetGeo = activeGeofence;
    if (!manualProvisional) {
      const nearest = findNearestOfficeGeofence(userLat, userLon, availableGeofences);
      if (nearest && nearest.withinFence && nearest.geofence.id !== targetGeo.id) {
        targetGeo = nearest.geofence;
        setSelectedGeofenceId(targetGeo.id);
      }
    }

    // V3.2.1 (V321-003): Single authoritative server GPS verify + atomic Firestore attendance_events commit
    const empId = selfEmp?.id || profile.uid;
    const result = await apiFetch<{
      ok?: boolean;
      code?: string;
      error?: string;
      distanceMeters: number;
      geofenceVerified: boolean;
      flaggedSuspicious: boolean;
      policyMaxRadiusMeters?: number;
      officeCode?: string;
      serverTimestampUtc?: string;
      workDate?: string;
      attendanceEventId?: string;
      attendanceStatus?: 'PRESENT' | 'PENDING_REVIEW';
      isProvisional?: boolean;
    }>('/api/v1/attendance/gps-checkin', profile, {
      method: 'POST',
      body: JSON.stringify({
        userLat,
        userLon,
        accuracyMeters,
        officeId: targetGeo.officeCode || targetGeo.id,
        employeeId: empId,
        eventType: 'CHECK_IN',
        manualProvisional
      })
    });
    const withinFence = !manualProvisional && Boolean(result.geofenceVerified);
    const geoDisplayName = isLo ? targetGeo.nameLo : targetGeo.nameEn;
    const resolvedOfficeCode = result.officeCode || targetGeo.officeCode;
    setGpsBlocked(false);
    setGpsStatus(
      isLo
        ? `${resolvedOfficeCode} · ໄລຍະຫ່າງ: ${result.distanceMeters} ແມັດ ຈາກ ${geoDisplayName} (${withinFence ? 'ຢູ່ໃນຂອບເຂດ' : 'ຊົ່ວຄາວ'})`
        : `${resolvedOfficeCode} · Distance: ${result.distanceMeters}m from ${geoDisplayName} (${withinFence ? 'INSIDE' : 'PROVISIONAL'})`
    );
    if (result.attendanceEventId) {
      recordedAttendanceIdsRef.current.add(result.attendanceEventId);
    }
    pushToast(
      withinFence ? 'success' : 'info',
      withinFence
        ? isLo ? 'ຢືນຢັນການລົງເວລາ GPS ພາຍໃນຂອບເຂດສຳນັກງານແລ້ວ' : 'GPS Check-In verified inside LHSE geofence'
        : manualProvisional
        ? isLo ? 'ສົ່ງພິກັດຊົ່ວຄາວເພື່ອໃຫ້ຝ່າຍບຸກຄະລາກອນກວດສອບແລ້ວ' : 'Manual GPS coordinate submitted as PROVISIONAL for HR review'
        : isLo ? 'ຢູ່ນອກຂອບເຂດ — ບັນທຶກເປັນຊົ່ວຄາວເພື່ອລໍຖ້າຝ່າຍບຸກຄະລາກອນກວດສອບ' : 'Outside geofence — recorded as PROVISIONAL for HR review'
    );
  };

  const handleGpsCheckIn = () => {
    if (!navigator.geolocation) {
      setGpsBlocked(true);
      setGpsStatus(
        isLo
          ? 'ບຣາວເຊີນີ້ບໍ່ຮອງຮັບ GPS — ກະລຸນາໃຊ້ລົງເວລາຜ່ານເວັບ, QR ຫຼື ແຈ້ງພິກັດຊົ່ວຄາວ'
          : 'Geolocation not supported by browser — use Web Check-In, QR, or Provisional Manual GPS'
      );
      pushToast('error', isLo ? 'ບຣາວເຊີບໍ່ຮອງຮັບ GPS' : 'Geolocation not supported by browser');
      return;
    }

    setGpsBlocked(false);
    setGpsStatus(isLo ? 'ກຳລັງດຶງພິກັດ GPS...' : 'Acquiring single GPS coordinate...');

    const onError = (err: GeolocationPositionError, allowRetry: boolean) => {
      if (allowRetry && (err.code === 2 || err.code === 3)) {
        setGpsStatus(isLo ? 'ກຳລັງລອງດຶງພິກັດຜ່ານເຄືອຂ່າຍ...' : 'High-accuracy GPS unavailable, retrying network location...');
        navigator.geolocation.getCurrentPosition(
          async (pos) => {
            try {
              await verifyAndRecordGps(pos.coords.latitude, pos.coords.longitude, Math.round(pos.coords.accuracy || 50));
            } catch (apiErr) {
              setGpsStatus('');
              pushToast('error', apiErr instanceof Error ? apiErr.message : isLo ? 'ຢືນຢັນ GPS ບໍ່ສຳເລັດ' : 'GPS verify failed');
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
          ? isLo
            ? `ບໍ່ໄດ້ຮັບອະນຸຍາດເຂົ້າເຖິງຕຳແໜ່ງ (${err.message}). ກະລຸນາອະນຸຍາດຕຳແໜ່ງໃນບຣາວເຊີ ຫຼື ເປີດໃນແທັບໃໝ່ / ສົ່ງພິກັດຊົ່ວຄາວ.`
            : `Location permission denied (${err.message}). Allow Location in browser settings, open in a new tab, or submit Provisional GPS.`
          : isLo
          ? `ບໍ່ສາມາດລະບຸຕຳແໜ່ງໄດ້ (${err.message})`
          : `Location unavailable (${err.message})`
      );
      pushToast(
        'error',
        isDenied
          ? isLo ? 'ບໍ່ໄດ້ຮັບອະນຸຍາດຕຳແໜ່ງ — ເບິ່ງທາງເລືອກດ້ານລຸ່ມ' : 'Location access denied — see fallback options below'
          : isLo ? 'ບໍ່ສາມາດລະບຸຕຳແໜ່ງໄດ້ — ເບິ່ງທາງເລືອກດ້ານລຸ່ມ' : 'Location unavailable — see fallback options below'
      );
    };

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          await verifyAndRecordGps(pos.coords.latitude, pos.coords.longitude, Math.round(pos.coords.accuracy || 25));
        } catch (err) {
          setGpsStatus('');
          pushToast('error', err instanceof Error ? err.message : isLo ? 'ຢືນຢັນ GPS ບໍ່ສຳເລັດ' : 'GPS verify failed');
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
      pushToast('error', isLo ? 'ກະລຸນາປ້ອນພິກັດ DMS ຫຼື ທົດສະນິຍົມທີ່ຖືກຕ້ອງ' : 'Enter valid DMS or decimal lat, lon coordinates');
      return;
    }
    try {
      await verifyAndRecordGps(parsedCoords.latitude, parsedCoords.longitude, 50, true);
      setManualGpsOpen(false);
      setManualCoordInput('');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : isLo ? 'ສົ່ງພິກັດຊົ່ວຄາວບໍ່ສຳເລັດ' : 'Failed to submit provisional GPS');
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
      const existingAttIds = new Set(attendanceEvents.map((e) => e.id));
      let committed = 0;
      let dupSkipped = 0;
      let unmatchedSkipped = 0;

      for (const evt of parsed.events) {
        const key = `${evt.devicePin}_${evt.workDate}_${evt.eventType}_${evt.timestampIso}`;
        const attId = `att-${key.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 56)}`;
        if (existingKeys.has(key) || existingAttIds.has(attId) || recordedAttendanceIdsRef.current.has(attId)) {
          dupSkipped++;
          continue;
        }
        const matchedEmp = employees.find(
          (e) => e.employeeCode === evt.devicePin || e.sourceRefNo === evt.devicePin || e.id === evt.devicePin
        );
        if (!matchedEmp) {
          unmatchedSkipped++;
          continue;
        }
        existingKeys.add(key);
        existingAttIds.add(attId);
        recordedAttendanceIdsRef.current.add(attId);
        await saveScopedDoc('attendance_events', attId, {
          id: attId,
          organizationId: 'LHSE',
          departmentId: matchedEmp.departmentId,
          employeeId: matchedEmp.id,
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
      const usbSyncStatus =
        parsed.events.length === 0 || (committed === 0 && dupSkipped === 0 && unmatchedSkipped > 0)
          ? 'FAILED'
          : unmatchedSkipped > 0
            ? 'PARTIAL'
            : 'SUCCESS';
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
          status: usbSyncStatus,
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
        } else if (unmatchedSkipped > 0) {
          usbSyncPayload.errorCode = 'UNMATCHED_DEVICE_PINS';
          usbSyncPayload.errorMessage = `${unmatchedSkipped} punch row(s) skipped because device PIN did not match an active LHSE employee record.`;
        }
        await saveScopedDoc('device_sync_logs', syncId, usbSyncPayload);
      }

      setUsbSummary({ totalParsed: parsed.totalParsed ?? parsed.count, sampleCount: committed });
      pushToast(
        unmatchedSkipped > 0 ? 'info' : 'success',
        isLo
          ? `ອ່ານຂໍ້ມູນ USB ສຳເລັດ ${parsed.events.length} ແຖວ (ບັນທຶກໃໝ່ ${committed}, ຂ້າມຊ້ຳ ${dupSkipped}, PIN ບໍ່ກົງທະບຽນ ${unmatchedSkipped})`
          : `Parsed ${parsed.events.length} ZKTeco USB rows (${committed} committed, ${dupSkipped} duplicates, ${unmatchedSkipped} unmatched PINs skipped)`
      );
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : isLo ? 'ອ່ານໄຟລ໌ USB ບໍ່ສຳເລັດ' : 'USB log parse failed');
    }
  };

  const handleSubmitCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnlyUnassigned) {
      pushToast('error', isLo ? 'ບັນຊີລໍຖ້າກຳນົດພະແນກ (Read-Only): ບໍ່ສາມາດສົ່ງຄຳຮ້ອງໄດ້' : 'Read-only onboarding account cannot submit corrections');
      return;
    }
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
    pushToast('success', isLo ? 'ສົ່ງຄຳຮ້ອງແກ້ໄຂເວລາເຮັດວຽກສຳເລັດແລ້ວ' : 'Attendance correction submitted');
    setCorrOpen(false);
  };

  const handleSaveShift = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageHr) return;
    const hhmmRegex = /^([01]\d|2[0-3]):[0-5]\d$/;
    if (!hhmmRegex.test(sStart.trim()) || !hhmmRegex.test(sEnd.trim())) {
      pushToast(
        'error',
        isLo
          ? 'ເວລາເຂົ້າ/ອອກກະບໍ່ຖືກຕ້ອງ (ຕ້ອງເປັນຮູບແບບ 00:00 ຫາ 23:59)'
          : 'Invalid shift start/end time (must be valid HH:MM from 00:00 to 23:59)'
      );
      return;
    }
    const id = `sh-${Date.now()}`;
    await saveScopedDoc('shift_templates', id, {
      id,
      organizationId: 'LHSE',
      departmentId: profile.departmentId,
      code: sCode.trim(),
      nameLo: sNameLo.trim(),
      nameEn: sNameLo.trim(),
      startTime: sStart.trim(),
      endTime: sEnd.trim(),
      isOvernight: sOvernight,
      breakMinutes: Number(sBreak) || 0,
      graceMinutes: Number(sGrace) || 0,
      status: 'NEEDS_APPROVAL',
      createdAt: new Date().toISOString(),
      createdBy: profile.uid,
      version: 1
    });
    pushToast('success', isLo ? 'ບັນທຶກກະເຮັດວຽກແລ້ວ (ລໍຖ້າຝ່າຍບຸກຄະລາກອນອະນຸມັດ)' : 'Shift template saved (marked NEEDS_APPROVAL until HR confirms)');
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
      pushToast('error', err instanceof Error ? err.message : isLo ? 'ການຄິດໄລ່ຜິດພາດ' : 'Calculation error');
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
    pushToast('success', isLo ? 'ບັນທຶກວັນພັກລົງປະຕິທິນສຳເລັດແລ້ວ' : 'Holiday saved to verified calendar');
    setHolOpen(false);
  };

  const handleSaveLeaveType = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canApproveHr) return;
    const now = new Date().toISOString();
    const id = `lt-${Date.now()}`;
    const payload = buildSanitizedLeaveTypePayload({
      id,
      departmentId: profile.departmentId || 'ADM-FIN',
      code: ltCode.trim().toUpperCase(),
      nameLo: ltNameLo.trim(),
      nameEn: ltCode.trim(),
      annualEntitlementDays: Number(ltDays) || 0,
      allowPartialDay: true,
      isPaid: true,
      accrualFrequency: 'ANNUAL_UPFRONT',
      prorateOnHire: false,
      probationWaitingDays: 0,
      maxCarryOverDays: 0,
      carryOverExpiryMonth: 0,
      maxConsecutiveDays: Number(ltDays) || 0,
      requiresDocumentAfterDays: 0,
      genderScope: 'ALL',
      tenureBonusTiers: [],
      effectiveDate: now.slice(0, 10),
      approvalStatus: 'NEEDS_APPROVAL',
      status: 'ACTIVE',
      createdAt: now,
      createdBy: profile.uid,
      version: 1
    });
    await saveScopedDoc('leave_types', payload.id, { ...payload });
    await writeAuditLog(profile, 'LEAVE_POLICY_CREATED', 'LEAVE_TYPE', payload.id, 'SUCCESS', `${payload.code} (${payload.annualEntitlementDays}d)`).catch(() => {});
    pushToast('success', isLo ? 'ສ້າງປະເພດການລາພັກແລ້ວ (ລໍຖ້າອະນຸມັດນະໂຍບາຍ)' : 'Leave type created (pending HR policy approval)');
    setLeaveTypeOpen(false);
    setLeaveSubTab('policies');
  };

  const handleSubmitLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnlyUnassigned) {
      pushToast('error', isLo ? 'ບັນຊີລໍຖ້າກຳນົດພະແນກ (Read-Only): ບໍ່ສາມາດຍື່ນຂໍລາພັກໄດ້' : 'Read-only onboarding account cannot submit leave requests');
      return;
    }
    if (!lTypeId || !lReason.trim()) return;
    if (!leaveDuration.isValidRange) {
      pushToast('error', isLo ? 'ວັນທີສິ້ນສຸດຕ້ອງບໍ່ນ້ອຍກວ່າວັນທີເລີ່ມ' : 'End date must be on or after start date');
      return;
    }
    if (lStart && lEnd && lStart.slice(0, 4) !== lEnd.slice(0, 4)) {
      pushToast(
        'error',
        isLo
          ? 'ບໍ່ສາມາດຍື່ນລາພັກຂ້າມປີປະຕິທິນໄດ້ — ກະລຸນາແຍກໃບຄຳຮ້ອງຕາມແຕ່ລະປີ'
          : 'Cross-year leave requests are not allowed — please split into separate requests per calendar year'
      );
      return;
    }
    const parsedDays = Number(lDaysReq);
    if (!Number.isFinite(parsedDays) || parsedDays <= 0) {
      pushToast(
        'error',
        isLo
          ? 'ຈຳນວນມື້ທີ່ຂໍລາຕ້ອງຫຼາຍກວ່າ 0 (ກະລຸນາເລືອກວັນເຮັດວຽກ ຫຼື ປິດຕົວເລືອກຕັດວັນພັກ)'
          : 'Days requested must be greater than 0 (pick working days or include non-working days)'
      );
      return;
    }
    const id = `lr-${Date.now()}`;
    await saveScopedDoc('leave_requests', id, {
      id,
      organizationId: 'LHSE',
      departmentId: selfEmp?.departmentId || profile.departmentId,
      employeeId: selfEmp?.id || profile.uid,
      leaveTypeId: lTypeId,
      startDate: lStart,
      endDate: lEnd,
      daysRequested: parsedDays,
      isPartialDay: parsedDays < 1,
      reason: lReason.trim(),
      status: 'SUBMITTED',
      createdAt: new Date().toISOString(),
      createdBy: profile.uid,
      version: 1
    });
    pushToast('success', isLo ? 'ສົ່ງຄຳຮ້ອງລາພັກສຳເລັດແລ້ວ' : 'Leave request submitted');
    setLReason('');
    setLHalfDay(false);
    setLeaveOpen(false);
  };

  const handleApproveLeave = async (req: LeaveRequestRecord, decision: 'APPROVED' | 'REJECTED' | 'RETURNED') => {
    if (busyLeaveIds.has(req.id)) return;
    setBusyLeaveIds((prev) => {
      const next = new Set(prev);
      next.add(req.id);
      return next;
    });
    try {
      const { nextStatus } = await approveOrRejectLeaveAtomic({
        profile,
        request: req,
        decision,
        leaveTypes,
        leaveBalances,
        employees
      });
      pushToast('success', isLo ? `ອັບເດດຄຳຮ້ອງລາພັກເປັນ: ${translateStatus(nextStatus, lang)}` : `Leave request ${nextStatus}`);
    } catch (err) {
      if (err instanceof LeaveTransactionError) {
        if (err.code === 'INSUFFICIENT_LEAVE_BALANCE') {
          pushToast(
            'error',
            isLo
              ? `ວັນລາຄົງເຫຼືອບໍ່ພຽງພໍ (ເຫຼືອ ${err.availableDays ?? 0} ມື້ < ຂໍ ${err.requestedDays ?? 0} ມື້)`
              : err.message
          );
          return;
        }
        if (err.code === 'LEAVE_CROSS_YEAR_POLICY_REQUIRED') {
          pushToast(
            'error',
            isLo
              ? 'ຄຳຮ້ອງລາພັກຂ້າມປີປະຕິທິນບໍ່ສາມາດອະນຸມັດໄດ້ — ກະລຸນາສົ່ງຄືນໃຫ້ແຍກໃບຄຳຮ້ອງຕາມປີ'
              : 'Cross-year leave requests cannot be approved — please return for splitting by calendar year'
          );
          return;
        }
        if (err.code === 'VERSION_CONFLICT' || err.code === 'CLIENT_PAYLOAD_MISMATCH') {
          pushToast(
            'error',
            isLo
              ? 'ຂໍ້ມູນຄຳຮ້ອງຖືກປ່ຽນແປງຈາກຜູ້ອື່ນແລ້ວ — ກະລຸນາໂຫຼດຄືນແລ້ວລອງໃໝ່'
              : 'Leave record was updated concurrently — please refresh and retry'
          );
          return;
        }
        if (err.code === 'MAKER_CHECKER_VIOLATION') {
          pushToast(
            'error',
            isLo
              ? 'ຫຼັກການ Maker-Checker: ບໍ່ສາມາດອະນຸມັດຄຳຮ້ອງລາພັກຂອງຕົນເອງໄດ້'
              : 'Maker-checker violation: you cannot approve your own leave request'
          );
          return;
        }
        if (err.code === 'ALREADY_FINALIZED') {
          pushToast(
            'error',
            isLo ? 'ຄຳຮ້ອງລາພັກນີ້ຖືກດຳເນີນການສຳເລັດແລ້ວ' : 'This leave request has already been finalized'
          );
          return;
        }
      }
      pushToast(
        'error',
        err instanceof Error
          ? err.message
          : isLo
          ? 'ການອະນຸມັດຄຳຮ້ອງລາພັກບໍ່ຜ່ານ'
          : 'Leave workflow approval failed'
      );
    } finally {
      setBusyLeaveIds((prev) => {
        const next = new Set(prev);
        next.delete(req.id);
        return next;
      });
    }
  };

  const attCols: Array<ColumnDef<AttendanceEventRecord>> = [
    { key: 'date', header: isLo ? 'ວັນທີເຮັດວຽກ' : 'Work Date', sortValue: (r) => r.workDate, render: (r) => <span className="font-mono-tabular">{r.workDate}</span> },
    { key: 'emp', header: isLo ? 'ພະນັກງານ' : 'Employee', render: (r) => employees.find((e) => e.id === r.employeeId)?.fullNameLo || (r.employeeId === profile.uid ? profile.displayName : r.employeeId) },
    { key: 'type', header: isLo ? 'ປະເພດ' : 'Event', render: (r) => translateDomainEnum(r.eventType, lang) },
    { key: 'src', header: isLo ? 'ຊ່ອງທາງ' : 'Method', render: (r) => translateDomainEnum(r.sourceMethod, lang) },
    { key: 'time', header: isLo ? 'ເວລາບັນທຶກ' : 'Timestamp', render: (r) => <span className="font-mono-tabular">{formatVientianeDateTime(r.eventTimestamp)}</span> },
    {
      key: 'status',
      header: t('common.status'),
      render: (r) => (
        <LiveAttendanceBadge
          event={r}
          allEvents={attendanceEvents}
          lang={lang}
          nowMs={liveNowMs}
        />
      )
    }
  ];

  return (
    <div className="space-y-6">
      {subTab === 'attendance' && (
        <>
          <ModuleBanner
            tone="emerald"
            icon={<Clock className="w-5 h-5" />}
            title={t('hrmSub.attendance')}
            subtitle={
              isLo
                ? 'ລົງເວລາຜ່ານເວັບ, QR ແບບປ່ຽນລະຫັດ, ພິກັດ GPS, ໄຟລ໌ USB ແລະ ເຄື່ອງສະແກນຊີວະມິຕິ'
                : 'Web, Signed Dynamic QR, Single-shot GPS Geofence, ZKTeco USB & Gateway Adapter'
            }
            rightContent={
              <div className="flex flex-wrap gap-2">
                <Button size="sm" disabled={isReadOnlyUnassigned} onClick={() => handleWebClock('CHECK_IN')}>
                  <LogIn className="w-4 h-4" />
                  {isLo ? 'ເຂົ້າວຽກ Check In' : 'Check In'}
                </Button>
                <Button size="sm" variant="outline" className="bg-white/90 dark:bg-slate-900" disabled={isReadOnlyUnassigned} onClick={() => handleWebClock('CHECK_OUT')}>
                  <LogOut className="w-4 h-4" />
                  {isLo ? 'ອອກວຽກ Check Out' : 'Check Out'}
                </Button>
                <Button size="sm" variant="secondary" disabled={isReadOnlyUnassigned} onClick={handleGpsCheckIn}>
                  <MapPin className="w-4 h-4" />
                  {isLo ? 'ລົງເວລາດ້ວຍ GPS' : 'GPS Geofence'}
                </Button>
                <Button size="sm" variant="secondary" disabled={isReadOnlyUnassigned} onClick={() => setQrKioskOpen(true)}>
                  <ScanLine className="w-4 h-4" />
                  {isLo ? 'ໂໝດຕູ້ສະແກນ QR' : 'QR Kiosk Mode'}
                </Button>
                <Button size="sm" variant="outline" className="bg-white/90 dark:bg-slate-900" disabled={isReadOnlyUnassigned} onClick={() => setCorrOpen(true)}>
                  {isLo ? 'ຂໍແກ້ໄຂເວລາ' : 'Request Correction'}
                </Button>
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
                    {isLo ? 'ເປີດໃນແທັບໃໝ່ (GPS)' : 'Open in New Tab'}
                  </a>
                  <Button size="sm" variant="outline" onClick={() => setManualGpsOpen(true)}>
                    {isLo ? 'ສົ່ງພິກັດຊົ່ວຄາວ' : 'Submit Provisional GPS'}
                  </Button>
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard
              title={isLo ? 'ບັນທຶກເຂົ້າ-ອອກທັງໝົດ' : 'Total Attendance Logs'}
              value={hasActiveAttDateFilter ? filteredAttendanceEvents.length : attendanceEvents.length}
              subtitle={
                hasActiveAttDateFilter
                  ? isLo
                    ? `ຈາກທັງໝົດ ${attendanceEvents.length} ລາຍການ`
                    : `Filtered from ${attendanceEvents.length} total`
                  : undefined
              }
              tone="primary"
              icon={<Clock className="w-4 h-4" />}
            />
            <KpiCard
              title={isLo ? 'ລົງເວລາມື້ນີ້' : "Today's Logs"}
              value={attendanceEvents.filter((a) => a.workDate === getVientianeWorkDate()).length}
              tone="success"
              icon={<CheckCircle2 className="w-4 h-4" />}
            />
            <KpiCard title={isLo ? 'ຄຳຮ້ອງແກ້ໄຂເວລາ' : 'Pending Corrections'} value={corrections.filter((c) => c.status === 'SUBMITTED').length} tone="warning" icon={<FileCheck className="w-4 h-4" />} />
            <KpiCard title={isLo ? 'ອຸປະກອນສະແກນທີ່ລົງທະບຽນ' : 'Registered Devices'} value={devices.length} tone="teal" icon={<Cpu className="w-4 h-4" />} />
          </div>

          <LiveAttendanceStatusStrip
            lang={lang}
            summary={liveAttendanceRoster}
            selfPresence={selfLivePresence}
            nowMs={liveNowMs}
            allEvents={attendanceEvents}
            onQuickCheckIn={() => handleWebClock('CHECK_IN')}
            disableQuickCheckIn={isReadOnlyUnassigned}
            onViewAllRecords={() => setAttViewTab('records')}
          />

          <Tabs
            activeId={attViewTab}
            onChange={(id) => setAttViewTab(id as 'summary' | 'records' | 'devices')}
            items={[
              {
                id: 'summary',
                label: isLo ? 'ສະຫຼຸບການເຂົ້າ-ອອກ (Summary)' : 'Attendance Summary',
                accent: 'blue'
              },
              {
                id: 'records',
                label: isLo
                  ? `ປະຫວັດການລົງເວລາ (${displayedAttendanceEvents.length})`
                  : `Attendance Records (${displayedAttendanceEvents.length})`,
                accent: 'emerald'
              },
              {
                id: 'devices',
                label: isLo
                  ? `GPS, QR & ເຄື່ອງສະແກນ (${devices.length})`
                  : `Clock-In, GPS & Biometric (${devices.length})`,
                accent: 'teal'
              }
            ]}
          />

          {/* Synchronized Date Range Picker Filter (shared across Attendance Summary & Records) */}
          {(attViewTab === 'summary' || attViewTab === 'records') && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3.5 shadow-xs">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-[#0755AD]/10 dark:bg-sky-400/15 text-[#0755AD] dark:text-sky-300 shrink-0">
                    <CalendarRange className="w-4 h-4" />
                  </span>
                  <div>
                    <h3 className="text-sm font-bold text-[#0B2447] dark:text-slate-100">
                      {attViewTab === 'summary'
                        ? isLo
                          ? 'ກອງຊ່ວງເວລາສະຫຼຸບການເຂົ້າ-ອອກ ແລະ ຊົ່ວໂມງເຮັດວຽກປົກກະຕິ'
                          : 'Attendance & Normal Working Hours Period'
                        : isLo
                        ? 'ປະຫວັດການລົງເວລາເຂົ້າ-ອອກວຽກ'
                        : 'Attendance Check-In History'}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
                      {isLo
                        ? `ສະແດງ ${displayedAttendanceEvents.length} ຈາກທັງໝົດ ${attendanceEvents.length} ລາຍການ`
                        : `Showing ${displayedAttendanceEvents.length} of ${attendanceEvents.length} records`}
                      {attDateRangeLabel && <span>{' · '}{attDateRangeLabel}</span>}
                      {attPunctualityFilter !== 'ALL' && (
                        <span>
                          {' · '}
                          {attPunctualityFilter === 'ON_TIME'
                            ? isLo
                              ? 'ສະເພາະມາຕົງເວລາ'
                              : 'On-Time only'
                            : isLo
                            ? 'ສະເພາະມາຊ້າ'
                            : 'Late only'}
                        </span>
                      )}
                    </p>
                  </div>
                </div>

                {/* Quick Date Range Presets */}
                <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={isLo ? 'ເລືອກຊ່ວງເວລາດ່ວນ' : 'Quick date range presets'}>
                  {(
                    [
                      { id: 'ALL', lo: 'ທັງໝົດ', en: 'All' },
                      { id: 'TODAY', lo: 'ມື້ນີ້', en: 'Today' },
                      { id: 'LAST_7_DAYS', lo: '7 ວັນຜ່ານມາ', en: 'Last 7 Days' },
                      { id: 'LAST_30_DAYS', lo: '30 ວັນຜ່ານມາ', en: 'Last 30 Days' },
                      { id: 'THIS_MONTH', lo: 'ເດືອນນີ້', en: 'This Month' }
                    ] as const
                  ).map((p) => {
                    const active = attDatePreset === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => handleSelectAttDatePreset(p.id)}
                        aria-pressed={active}
                        className={`px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#0755AD] text-white border-[#0755AD] shadow-xs'
                            : 'bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        {isLo ? p.lo : p.en}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Custom From / To Date Pickers + Reset */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_auto] gap-3 items-end pt-2 border-t border-slate-100 dark:border-slate-800">
                <DatePicker
                  label={isLo ? 'ຈາກວັນທີ (From)' : 'From Date'}
                  value={attFromDate}
                  max={attToDate || undefined}
                  onChange={(e) => handleAttFromDateChange(e.target.value)}
                />
                <DatePicker
                  label={isLo ? 'ຫາວັນທີ (To)' : 'To Date'}
                  value={attToDate}
                  min={attFromDate || undefined}
                  onChange={(e) => handleAttToDateChange(e.target.value)}
                />
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!hasActiveAttDateFilter && attPunctualityFilter === 'ALL'}
                    onClick={handleResetAttDateFilter}
                    className="min-h-[40px]"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    {isLo ? 'ລ້າງຕົວກອງ' : 'Reset'}
                  </Button>
                </div>
              </div>

              {attDateRangeInvalid && (
                <p className="text-xs font-medium text-[#C52828] dark:text-rose-300">
                  {isLo
                    ? 'ຊ່ວງວັນທີບໍ່ຖືກຕ້ອງ: ວັນທີເລີ່ມຕົ້ນ (From) ຕ້ອງບໍ່ຫຼາຍກວ່າວັນທີສິ້ນສຸດ (To)'
                    : 'Invalid date range: From Date must be on or before To Date'}
                </p>
              )}
            </div>
          )}

          {attViewTab === 'summary' && (
            <div className="space-y-6">
              {/* Normal Working Hours & Monthly Compliance Visualization (LHSE No-Overtime Policy) */}
              <AttendanceNormalHoursChart
                lang={lang}
                summary={attendanceWorkingHoursSummary}
                trendWindow={hoursTrendWindow}
                onChangeTrendWindow={setHoursTrendWindow}
                hasDateFilter={hasActiveAttDateFilter}
                dateRangeLabel={attDateRangeLabel}
                onResetDateFilter={handleResetAttDateFilter}
              />

              {/* On-Time vs. Late Check-In Summary Chart */}
              <AttendancePunctualityChart
                lang={lang}
                summary={attendancePunctualitySummary}
                activeFilter={attPunctualityFilter}
                onChangeFilter={setAttPunctualityFilter}
                hasDateFilter={hasActiveAttDateFilter}
                dateRangeLabel={attDateRangeLabel}
                onResetDateFilter={handleResetAttDateFilter}
                onQuickCheckIn={() => handleWebClock('CHECK_IN')}
                disableQuickCheckIn={isReadOnlyUnassigned}
              />

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <ModulePieChartCard
                  title={isLo ? 'ການລົງເວລາຕາມຊ່ອງທາງ' : 'Attendance by Source Method'}
                  subtitle={
                    hasActiveAttDateFilter
                      ? isLo
                        ? `ກອງຕາມຊ່ວງວັນທີ (${attFromDate || '...'} → ${attToDate || '...'})`
                        : `Filtered (${attFromDate || '...'} → ${attToDate || '...'})`
                      : isLo
                      ? 'ເວັບ / ລະຫັດ QR / ພິກັດ GPS / USB / ເຄື່ອງສະແກນ'
                      : 'Live DB method distribution'
                  }
                  data={aggregateCounts(filteredAttendanceEvents, (a) => a.sourceMethod)}
                  accent="emerald"
                />
                <ModuleBarChartCard
                  title={isLo ? 'ສະຖານະການມາວຽກ' : 'Attendance by Status'}
                  subtitle={
                    hasActiveAttDateFilter
                      ? isLo
                        ? `ກອງຕາມຊ່ວງວັນທີ (${filteredAttendanceEvents.length} ລາຍການ)`
                        : `Filtered (${filteredAttendanceEvents.length} records)`
                      : isLo
                      ? 'ຈາກບັນທຶກຕົວຈິງ'
                      : 'Live DB status counts'
                  }
                  data={aggregateCounts(filteredAttendanceEvents, (a) => a.attendanceStatus)}
                  color="#0755AD"
                  accent="blue"
                />
              </div>
            </div>
          )}

          {attViewTab === 'records' && (
            <div className="space-y-6">
              <div className="space-y-3">
                {/* Graphical On-Time vs. Late Check-In Summary Chart above Records Table */}
                <AttendancePunctualityChart
                  lang={lang}
                  summary={attendancePunctualitySummary}
                  activeFilter={attPunctualityFilter}
                  onChangeFilter={setAttPunctualityFilter}
                  hasDateFilter={hasActiveAttDateFilter}
                  dateRangeLabel={attDateRangeLabel}
                  onResetDateFilter={handleResetAttDateFilter}
                  onQuickCheckIn={() => handleWebClock('CHECK_IN')}
                  disableQuickCheckIn={isReadOnlyUnassigned}
                />

                <DataTable data={displayedAttendanceEvents} columns={attCols} keyExtractor={(r) => r.id} />
              </div>

              {corrections.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-sm font-semibold">{isLo ? 'ຄຳຮ້ອງແກ້ໄຂເວລາເຮັດວຽກ' : 'Attendance Corrections'}</h3>
                  <DataTable
                    data={corrections}
                    keyExtractor={(r) => r.id}
                    bulkStatusAction={{
                      enabled: canApproveHr,
                      isRowSelectable: (r) => r.status === 'SUBMITTED' && r.createdBy !== profile.uid,
                      disabledReason: isLo
                        ? 'ເລືອກໄດ້ສະເພາະຄຳຮ້ອງທີ່ລໍຖ້າອະນຸມັດຈາກພະນັກງານຄົນອື່ນ'
                        : 'Only pending corrections submitted by another employee can be bulk updated',
                      options: [
                        { value: 'APPROVED', label: translateStatus('APPROVED', lang) },
                        { value: 'REJECTED', label: translateStatus('REJECTED', lang) }
                      ],
                      getRowStatus: (r) => r.status,
                      onApplyStatus: async (selectedRows, nextStatus) => {
                        const nowIso = new Date().toISOString();
                        const result = await executeBulkStatusUpdate({
                          records: selectedRows,
                          targetStatus: nextStatus,
                          getId: (r) => r.id,
                          getCurrentStatus: (r) => r.status,
                          updateRecord: async (corr) => {
                            await updateScopedDoc('attendance_corrections', corr.id, {
                              status: nextStatus,
                              approvedBy: profile.uid,
                              updatedAt: nowIso
                            });
                          }
                        });
                        if (result.updatedIds.length > 0) {
                          await writeAuditLog(
                            profile,
                            `ATTENDANCE_CORRECTION_BULK_${nextStatus}`,
                            'ATTENDANCE_CORRECTION',
                            result.updatedIds.slice(0, 8).join(','),
                            'SUCCESS',
                            `Bulk ${nextStatus.toLowerCase()} ${result.updatedIds.length} attendance corrections`
                          );
                        }
                        const feedback = formatBulkStatusResultMessage(
                          result,
                          translateStatus(nextStatus, lang),
                          lang
                        );
                        pushToast(feedback.tone, feedback.message);
                      }
                    }}
                    columns={[
                      { key: 'date', header: isLo ? 'ວັນທີ' : 'Date', render: (r) => r.workDate },
                      { key: 'type', header: isLo ? 'ປະເພດ' : 'Type', render: (r) => `${translateDomainEnum(r.requestedEventType, lang)} (${r.requestedTime})` },
                      { key: 'reason', header: isLo ? 'ເຫດຜົນ' : 'Reason', render: (r) => r.reason },
                      { key: 'status', header: t('common.status'), render: (r) => <StatusBadge status={r.status} /> },
                      {
                        key: 'act',
                        header: t('common.actions'),
                        render: (r) =>
                          canApproveHr && r.status === 'SUBMITTED' && r.createdBy !== profile.uid ? (
                            <div className="flex gap-1">
                              <Button size="sm" onClick={() => updateScopedDoc('attendance_corrections', r.id, { status: 'APPROVED', approvedBy: profile.uid, updatedAt: new Date().toISOString() })}>
                                {t('common.approve')}
                              </Button>
                              <Button size="sm" variant="ghost" onClick={() => updateScopedDoc('attendance_corrections', r.id, { status: 'REJECTED', approvedBy: profile.uid, updatedAt: new Date().toISOString() })}>
                                {t('common.reject')}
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
            </div>
          )}

          {attViewTab === 'devices' && (
            <div className="space-y-6">
              {/* Dedicated Real-Time Biometric (Fingerprint & Face Recognition) Sync Monitor */}
              <BiometricSyncMonitorWidget
                profile={profile}
                lang={lang}
                devices={devices}
                deviceSyncLogs={deviceSyncLogs}
                attendanceEvents={attendanceEvents}
                employees={employees}
                canManageHr={canManageHr}
                onOpenFullLogs={() =>
                  document.getElementById('biometric-sync-viewer')?.scrollIntoView({ behavior: 'smooth' })
                }
              />

              {/* Multi-Office LHSE GPS Check-In Location Selector */}
              <div className="bg-gradient-to-r from-[#EFF6FF] via-[#F4F9FF] to-[#ECFDF5] dark:from-[#0B2447]/80 dark:via-slate-900 dark:to-emerald-950/50 border border-[#0755AD]/25 dark:border-sky-800/70 rounded-xl px-4 py-3.5 flex flex-col xl:flex-row xl:items-center justify-between gap-3 shadow-xs">
                <div className="flex items-center gap-2 text-xs font-bold text-[#0B2447] dark:text-sky-100 shrink-0">
                  <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-[#0755AD]/12 dark:bg-sky-400/15 text-[#0755AD] dark:text-sky-300 shrink-0">
                    <MapPin className="w-4 h-4" />
                  </span>
                  <span>{isLo ? 'ເລືອກຈຸດລົງເວລາ GPS ຕາມສຳນັກງານ LHSE:' : 'LHSE GPS Check-In Office Site:'}</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {availableGeofences.map((g) => {
                    const isSelected = g.id === activeGeofence.id;
                    const codeUpper = (g.officeCode || '').toUpperCase();
                    const isHongsa = codeUpper === 'HGS-FA' || g.id.includes('hongsa');
                    const isVientiane = codeUpper === 'VTE-HQ' || g.id.includes('vientiane');

                    const buttonToneClass = isHongsa
                      ? isSelected
                        ? 'bg-[#15966B] text-white border-[#0F7654] ring-2 ring-[#15966B]/30 shadow-sm'
                        : 'bg-[#D1FAE5] dark:bg-emerald-950/75 text-[#064E3B] dark:text-emerald-100 border-[#6EE7B7] dark:border-emerald-800 hover:bg-[#A7F3D0] dark:hover:bg-emerald-900/80'
                      : isVientiane
                        ? isSelected
                          ? 'bg-[#0755AD] text-white border-[#053E82] ring-2 ring-[#0755AD]/30 shadow-sm'
                          : 'bg-[#DBEAFE] dark:bg-sky-950/75 text-[#0B2447] dark:text-sky-100 border-[#93C5FD] dark:border-sky-800 hover:bg-[#BFDBFE] dark:hover:bg-sky-900/80'
                        : isSelected
                          ? 'bg-amber-600 text-white border-amber-700 ring-2 ring-amber-600/30 shadow-sm'
                          : 'bg-amber-100 dark:bg-amber-950/70 text-amber-950 dark:text-amber-100 border-amber-300 dark:border-amber-800 hover:bg-amber-200/80 dark:hover:bg-amber-900/80';

                    const codeBadgeClass = isSelected
                      ? 'bg-white/20 text-white border-white/25'
                      : isHongsa
                        ? 'bg-[#15966B]/15 text-[#065F46] dark:bg-emerald-400/20 dark:text-emerald-200 border-[#15966B]/25'
                        : isVientiane
                          ? 'bg-[#0755AD]/15 text-[#0755AD] dark:bg-sky-400/20 dark:text-sky-200 border-[#0755AD]/25'
                          : 'bg-amber-600/15 text-amber-900 dark:bg-amber-400/20 dark:text-amber-200 border-amber-600/25';

                    const radiusBadgeClass = isSelected
                      ? 'bg-black/20 text-white/95'
                      : isHongsa
                        ? 'bg-white/70 dark:bg-emerald-900/70 text-[#065F46] dark:text-emerald-200'
                        : isVientiane
                          ? 'bg-white/70 dark:bg-sky-900/70 text-[#0755AD] dark:text-sky-200'
                          : 'bg-white/70 dark:bg-amber-900/70 text-amber-900 dark:text-amber-200';

                    return (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => setSelectedGeofenceId(g.id)}
                        aria-pressed={isSelected}
                        className={`px-3 py-2 rounded-lg text-xs font-medium border transition-all cursor-pointer flex items-center gap-2 text-left ${buttonToneClass}`}
                      >
                        {isSelected && <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-white" />}
                        <span className={`font-mono-tabular font-bold px-1.5 py-0.5 rounded border text-[11px] shrink-0 ${codeBadgeClass}`}>
                          {g.officeCode}
                        </span>
                        <span className="font-semibold leading-snug">{isLo ? g.nameLo : g.nameEn}</span>
                        <span className={`font-mono-tabular text-[11px] font-semibold px-1.5 py-0.5 rounded shrink-0 ${radiusBadgeClass}`}>
                          {g.radiusMeters}m
                        </span>
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => setQrKioskOpen(true)}
                    className="px-3 py-2 rounded-lg text-xs font-bold border border-[#0B2447] dark:border-sky-500/50 bg-[#0B2447] dark:bg-sky-600 text-white hover:opacity-95 transition-opacity cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 shadow-xs"
                  >
                    <ScanLine className="w-3.5 h-3.5 shrink-0" />
                    <span>{isLo ? 'ເປີດຕູ້ສະແກນ QR' : 'Open QR Kiosk'}</span>
                  </button>
                </div>
              </div>

              {/* Real-Time Online Office GPS Geofence Map */}
              <OfficeGeofenceLiveMap
                lang={lang}
                geofence={activeGeofence}
                canEditGeofence={canApproveHr}
                onEditGeofence={openEditGeofence}
                onPickOfficeCoordinates={canApproveHr ? handlePickGeofenceFromMap : undefined}
                onCheckInFromLiveGps={(lat, lng, accuracy) => verifyAndRecordGps(lat, lng, accuracy)}
              />

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {/* Biometric & Face Gateway Adapter Card */}
                <div className={`border rounded-xl p-4 space-y-2.5 flex flex-col justify-between shadow-[0_1px_2px_rgba(11,36,71,0.04)] ${CARD_GRID_TONES.blue.surface}`}>
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className={`flex items-center gap-2 text-sm font-semibold ${CARD_GRID_TONES.blue.valueText}`}>
                        <Cpu className="w-4 h-4 text-[#0755AD] dark:text-sky-400" />
                        <span>{isLo ? 'ເກດເວເຄື່ອງສະແກນຊີວະມິຕິ' : 'Biometric & Face Gateway'}</span>
                      </div>
                      <StatusBadge status={devices[0]?.connectionStatus || 'NOT_CONFIGURED'} />
                    </div>
                    <p className="text-xs text-slate-700 dark:text-slate-300">
                      {devices[0]?.deviceIdentifier || 'ZK-K50-LHSE-01'} · {devices.length} {isLo ? 'ອຸປະກອນ' : 'terminal(s)'} · {deviceSyncLogs.filter((l) => l.status === 'FAILED').length} {isLo ? 'ລໍຖ້າລອງໃໝ່' : 'failed sync(s)'}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => document.getElementById('biometric-sync-viewer')?.scrollIntoView({ behavior: 'smooth' })}
                  >
                    {isLo ? 'ເປີດບັນທຶກການຊິງ ແລະ ລອງໃໝ່' : 'Open Sync Logs & Retry'}
                  </Button>
                </div>

                {/* Signed Dynamic QR Attendance */}
                <div className={`border rounded-xl p-4 space-y-2.5 shadow-[0_1px_2px_rgba(11,36,71,0.04)] ${CARD_GRID_TONES.emerald.surface}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className={`text-sm font-semibold flex items-center gap-1.5 ${CARD_GRID_TONES.emerald.valueText}`}>
                      <QrCode className="w-4 h-4 text-[#15966B] dark:text-emerald-400" /> {isLo ? 'ລົງເວລາດ້ວຍລະຫັດ QR' : 'Dynamic QR Attendance'}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <Button size="sm" variant="secondary" onClick={() => setQrKioskOpen(true)}>
                        <ScanLine className="w-3.5 h-3.5" />
                        {isLo ? 'ຕູ້ QR' : 'Kiosk'}
                      </Button>
                      {canManageHr && (
                        <Button size="sm" variant="outline" onClick={handleCreateQrSession}>{isLo ? 'ສ້າງ QR' : 'Issue QR'}</Button>
                      )}
                    </div>
                  </div>
                  {activeQr && (
                    <div className="text-xs font-mono-tabular break-all bg-white/80 dark:bg-slate-800/80 border border-emerald-200/60 dark:border-emerald-800/40 p-2 rounded">
                      {isLo ? `ຊຸດ ${activeQr.id} · ໝົດອາຍຸ ${formatVientianeDateTime(activeQr.expiresAt)}` : `Session ${activeQr.id} · Expires ${formatVientianeDateTime(activeQr.expiresAt)}`}
                    </div>
                  )}
                  <div className="flex gap-2">
                    <Input value={qrInputToken} onChange={(e) => setQrInputToken(e.target.value)} placeholder={isLo ? 'ວາງລະຫັດ QR...' : 'Paste QR token...'} />
                    <Button size="sm" onClick={handleVerifyQrCheckIn}>{isLo ? 'ຢືນຢັນ' : 'Verify'}</Button>
                  </div>
                </div>

                {/* ZKTeco USB Fallback Upload */}
                <div className={`border rounded-xl p-4 space-y-2 shadow-[0_1px_2px_rgba(11,36,71,0.04)] ${CARD_GRID_TONES.indigo.surface}`}>
                  <div className={`flex items-center gap-2 text-sm font-semibold ${CARD_GRID_TONES.indigo.valueText}`}>
                    <Upload className="w-4 h-4 text-[#4338CA] dark:text-indigo-400" />
                    <span>{isLo ? 'ນຳເຂົ້າໄຟລ໌ USB ສຳຮອງ' : 'ZKTeco USB Log Fallback'}</span>
                  </div>
                  <FileUploader accept=".dat,.txt,.csv" label={isLo ? 'ເລືອກໄຟລ໌ USB (.dat/.txt)' : 'Parse USB .dat/.txt'} onFileSelected={handleUsbFile} />
                  {usbSummary && (
                    <p className="text-xs font-mono-tabular text-[#15966B] dark:text-emerald-400">
                      {isLo
                        ? `ອ່ານແລ້ວ ${usbSummary.totalParsed} ແຖວ (ບັນທຶກໃໝ່ ${usbSummary.sampleCount}).`
                        : `Parsed ${usbSummary.totalParsed} rows (${usbSummary.sampleCount} new saved).`}
                    </p>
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
            subtitle={isLo ? 'ກຳນົດກະເຮັດວຽກ, ເວລາພັກ ແລະ ກະກາງຄືນ' : 'Shift Templates, Overnight Windows & Grace Rules'}
            rightContent={
              <div className="flex gap-2">
                <Button size="sm" variant="outline" className="bg-white/90 dark:bg-slate-900" onClick={handleTestOvernightCalc}>
                  {isLo ? 'ທົດສອບຄິດໄລ່ຕາຕະລາງກະ' : 'Run Server Schedule Calculator'}
                </Button>
                {canManageHr && (
                  <Button size="sm" onClick={() => setShiftOpen(true)}>
                    <Plus className="w-4 h-4" /> {isLo ? 'ສ້າງແບບກະເຮັດວຽກ' : 'Create Shift Template'}
                  </Button>
                )}
              </div>
            }
          />
          {calcResult && (
            <div className="p-3 rounded-lg bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800 text-xs font-mono-tabular flex flex-wrap gap-4">
              <span>{isLo ? `ຕາມຕາຕະລາງ: ${calcResult.scheduledMinutes} ນາທີ` : `Scheduled: ${calcResult.scheduledMinutes}m`}</span>
              <span>{isLo ? `ເຮັດວຽກຈິງ: ${calcResult.workedMinutes} ນາທີ` : `Worked: ${calcResult.workedMinutes}m`}</span>
              <span>{isLo ? `ມາຊ້າ: ${calcResult.lateMinutes} ນາທີ` : `Late: ${calcResult.lateMinutes}m`}</span>
              <StatusBadge status={calcResult.status} />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard title={isLo ? 'ກະເຮັດວຽກທັງໝົດ' : 'Total Shift Templates'} value={shifts.length} tone="primary" icon={<Timer className="w-4 h-4" />} />
            <KpiCard title={isLo ? 'ອະນຸມັດແລ້ວ' : 'Approved Shifts'} value={shifts.filter((s) => s.status === 'ACTIVE').length} tone="success" icon={<CheckCircle2 className="w-4 h-4" />} />
            <KpiCard title={isLo ? 'ລໍຖ້າອະນຸມັດ' : 'Needs Approval'} value={shifts.filter((s) => s.status === 'NEEDS_APPROVAL').length} tone="warning" icon={<Clock className="w-4 h-4" />} />
            <KpiCard title={isLo ? 'ກະກາງຄືນ' : 'Overnight Shifts'} value={shifts.filter((s) => s.isOvernight).length} tone="indigo" icon={<Moon className="w-4 h-4" />} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <ModulePieChartCard
              title={isLo ? 'ສະຖານະກະເຮັດວຽກ' : 'Shift Templates by Status'}
              data={aggregateCounts(shifts, (s) => s.status)}
              accent="blue"
            />
            <ModuleBarChartCard
              title={isLo ? 'ເວລາຜ່ອນຜັນຕາມກະ (ນາທີ)' : 'Grace Window by Shift (min)'}
              data={shifts.map((s) => ({ name: s.code, value: s.graceMinutes || 0 }))}
              color="#2196D3"
              accent="indigo"
            />
          </div>

          <DataTable
            data={shifts}
            keyExtractor={(r) => r.id}
            columns={[
              { key: 'code', header: isLo ? 'ລະຫັດ' : 'Code', render: (r) => <span className="font-mono-tabular">{r.code}</span> },
              { key: 'name', header: isLo ? 'ຊື່ກະເຮັດວຽກ' : 'Shift Name', render: (r) => r.nameLo },
              { key: 'window', header: isLo ? 'ຊ່ວງເວລາ' : 'Hours', render: (r) => `${r.startTime} - ${r.endTime} ${r.isOvernight ? (isLo ? '(ຂ້າມຄືນ)' : '(Overnight)') : ''}` },
              { key: 'break', header: isLo ? 'ເວລາພັກ / ຜ່ອນຜັນ' : 'Break / Grace', render: (r) => isLo ? `${r.breakMinutes} ນາທີ / ${r.graceMinutes} ນາທີ` : `${r.breakMinutes}m / ${r.graceMinutes}m` },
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
            subtitle={isLo ? 'ບັນທຶກສະເພາະວັນພັກທີ່ໄດ້ຮັບການຢືນຢັນຈາກຝ່າຍບຸກຄະລາກອນເທົ່ານັ້ນ' : 'Only HR-verified holidays are stored — no fabricated public holidays'}
            rightContent={
              canManageHr ? (
                <Button size="sm" onClick={() => setHolOpen(true)}>
                  <Plus className="w-4 h-4" /> {isLo ? 'ເພີ່ມວັນພັກທາງການ' : 'Add Verified Holiday'}
                </Button>
              ) : undefined
            }
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard title={isLo ? 'ວັນພັກທັງໝົດ' : 'Total Holidays'} value={holidays.length} tone="primary" icon={<CalendarDays className="w-4 h-4" />} />
            <KpiCard title={isLo ? 'ຢືນຢັນແລ້ວ' : 'HR Verified'} value={holidays.filter((h) => h.verifiedByHr).length} tone="success" icon={<CheckCircle2 className="w-4 h-4" />} />
            <KpiCard title={isLo ? 'ລໍຖ້າຢືນຢັນ' : 'Pending Verification'} value={holidays.filter((h) => !h.verifiedByHr).length} tone="warning" icon={<Clock className="w-4 h-4" />} />
            <KpiCard title={isLo ? 'ປະຕິທິນອົງກອນ' : 'Org Calendar'} value={holidays.filter((h) => h.calendarScope === 'ORGANIZATION').length} tone="teal" icon={<Building2 className="w-4 h-4" />} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <ModulePieChartCard
              title={isLo ? 'ສະຖານະການຢືນຢັນວັນພັກ' : 'Holiday Verification Status'}
              data={aggregateCounts(holidays, (h) => (h.verifiedByHr ? 'VERIFIED' : 'NEEDS_APPROVAL'))}
              accent="teal"
            />
            <ModuleBarChartCard
              title={isLo ? 'ວັນພັກຕາມເດືອນ' : 'Holidays by Month'}
              data={aggregateCounts(holidays, (h) => (h.holidayDate || '').slice(0, 7))}
              color="#15966B"
              accent="emerald"
            />
          </div>

          <DataTable
            data={holidays}
            keyExtractor={(r) => r.id}
            columns={[
              { key: 'date', header: isLo ? 'ວັນທີ' : 'Date', sortValue: (r) => r.holidayDate, render: (r) => formatVientianeDate(r.holidayDate) },
              { key: 'nameLo', header: isLo ? 'ຊື່ວັນພັກ (ພາສາລາວ)' : 'Lao Name', render: (r) => r.nameLo },
              { key: 'nameEn', header: isLo ? 'ຊື່ວັນພັກ (ພາສາອັງກິດ)' : 'English Name', render: (r) => r.nameEn },
              { key: 'verified', header: isLo ? 'ການຢືນຢັນ' : 'HR Verified', render: (r) => <StatusBadge status={r.verifiedByHr ? 'APPROVED' : 'NEEDS_APPROVAL'} /> }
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
            subtitle={isLo ? 'ນະໂຍບາຍວັນລາພັກ, ຍອດວັນລາຄົງເຫຼືອ ແລະ ການອະນຸມັດ' : 'Leave Entitlements, Balances & Approval Workflow'}
            rightContent={
              <div className="flex gap-2">
                {canApproveHr && (
                  <Button size="sm" variant="outline" className="bg-white/90 dark:bg-slate-900" onClick={() => setLeaveTypeOpen(true)}>
                    {isLo ? 'ເພີ່ມປະເພດການລາ' : 'Add Leave Type'}
                  </Button>
                )}
                <Button
                  size="sm"
                  disabled={isReadOnlyUnassigned}
                  onClick={() => {
                    setLTypeId(leaveTypes[0]?.id || '');
                    setLeaveOpen(true);
                  }}
                >
                  <Plus className="w-4 h-4" /> {isLo ? 'ຍື່ນຂໍລາພັກ' : 'Request Leave'}
                </Button>
              </div>
            }
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard title={isLo ? 'ນະໂຍບາຍວັນລາ' : 'Leave Policies'} value={leaveTypes.length} tone="indigo" icon={<FileCheck className="w-4 h-4" />} />
            <KpiCard title={isLo ? 'ຄຳຮ້ອງລໍຖ້າອະນຸມັດ' : 'Pending Requests'} value={leaveRequests.filter((l) => ['SUBMITTED', 'DEPARTMENT_REVIEW', 'HR_REVIEW'].includes(l.status)).length} tone="warning" icon={<Clock className="w-4 h-4" />} />
            <KpiCard title={isLo ? 'ຄຳຮ້ອງທີ່ອະນຸມັດແລ້ວ' : 'Approved Requests'} value={leaveRequests.filter((l) => l.status === 'APPROVED').length} tone="success" icon={<CheckCircle2 className="w-4 h-4" />} />
            <KpiCard title={isLo ? 'ຈຳນວນມື້ລາພັກລວມ' : 'Total Days Requested'} value={formatDays(leaveRequests.reduce((s, l) => s + (l.daysRequested || 0), 0), lang)} tone="teal" icon={<CalendarCheck className="w-4 h-4" />} />
          </div>

          <Tabs
            activeId={leaveSubTab}
            onChange={(id) => setLeaveSubTab(id as 'calendar' | 'requests' | 'policies')}
            items={[
              { id: 'calendar', label: isLo ? 'ປະຕິທິນການລາພັກ ແລະ ວັນພັກ' : 'Leave & Holiday Calendar' },
              { id: 'requests', label: isLo ? `ຄຳຮ້ອງລາພັກ (${leaveRequests.length})` : `Leave Requests (${leaveRequests.length})` },
              { id: 'policies', label: isLo ? `ຕັ້ງຄ່ານະໂຍບາຍ ແລະ ກົດເກນສະສົມ (${leaveTypes.length})` : `Policy & Accrual Settings (${leaveTypes.length})` }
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
                handleLeaveTypeChange(leaveTypes[0]?.id || '');
                setLStart(isoDate);
                setLEnd(isoDate);
                setLHalfDay(false);
                setLeaveOpen(true);
              }}
              onOpenRequestsTab={() => setLeaveSubTab('requests')}
            />
          )}

          {leaveSubTab === 'requests' && (
            <div className="space-y-4">
              {/* Step-by-Step Leave Approval Governance Strip */}
              <div className="p-3.5 rounded-xl border border-[#0755AD]/20 dark:border-sky-800/60 bg-[#EFF6FF]/60 dark:bg-sky-950/25 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="flex items-start sm:items-center gap-2.5 text-xs text-[#0B2447] dark:text-sky-100">
                  <ShieldCheck className="w-4 h-4 text-[#0755AD] dark:text-sky-400 shrink-0 mt-0.5 sm:mt-0" />
                  <div>
                    <div className="font-bold">
                      {isLo
                        ? 'ຂັ້ນຕອນການອະນຸມັດການລາພັກຕາມສາຍງານ (Progress Step by Step)'
                        : 'Line-of-Command Leave Approval Workflow (Step by Step)'}
                    </div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                      {isLo
                        ? 'ຂັ້ນ 1: ຍື່ນຄຳຮ້ອງ → ຂັ້ນ 2: ຫົວໜ້າຕາມສາຍງານອະນຸມັດ → ຂັ້ນ 3: ຝ່າຍ HR ຢັ້ງຢືນ → ຂັ້ນ 4: ອະນຸມັດສົມບູນ & ຫັກຍອດວັນພັກ'
                        : 'Step 1: Submit → Step 2: Line Supervisor Approval → Step 3: HR Verification → Step 4: Final Approval & Balance Deduction'}
                    </div>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-800 dark:text-amber-300 bg-amber-100/90 dark:bg-amber-950/70 border border-amber-300/80 dark:border-amber-800 px-2.5 py-1 rounded-md shrink-0">
                  <Lock className="w-3.5 h-3.5" />
                  {isLo ? 'ທຸກຄົນບໍ່ສາມາດກົດອະນຸມັດໃຫ້ຕົນເອງໄດ້' : 'Self-approval strictly prohibited for all roles'}
                </span>
              </div>

              <DataTable
                data={leaveRequests}
                keyExtractor={(r) => r.id}
                columns={[
                  {
                    key: 'emp',
                    header: isLo ? 'ພະນັກງານ' : 'Employee',
                    render: (r) => (
                      <div>
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {employees.find((e) => e.id === r.employeeId)?.fullNameLo || (r.employeeId === profile.uid ? profile.displayName : r.employeeId)}
                        </div>
                        <div className="text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400">
                          {units.find((u) => (u.departmentId || u.id) === r.departmentId)?.code || formatDepartmentCode(r.departmentId)}
                        </div>
                      </div>
                    )
                  },
                  {
                    key: 'type',
                    header: isLo ? 'ປະເພດ & ວັນທີລາ' : 'Leave & Dates',
                    render: (r) => (
                      <div>
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {leaveTypes.find((lt) => lt.id === r.leaveTypeId)?.nameLo || r.leaveTypeId} ·{' '}
                          <span className="font-mono-tabular text-[#0755AD] dark:text-sky-400">
                            {formatDays(r.daysRequested, lang)}
                          </span>
                        </div>
                        <div className="text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400">
                          {formatVientianeDate(r.startDate)} — {formatVientianeDate(r.endDate)}
                        </div>
                      </div>
                    )
                  },
                  {
                    key: 'progress',
                    header: isLo ? 'ຂັ້ນຕອນອະນຸມັດ (Progress)' : 'Approval Progress',
                    render: (r) => (
                      <LeaveApprovalProgressStepper
                        request={r}
                        lang={lang}
                        employees={employees}
                        units={units}
                        relationships={relationships}
                        variant="compact"
                      />
                    )
                  },
                  { key: 'status', header: t('common.status'), render: (r) => <StatusBadge status={r.status} /> },
                  {
                    key: 'actions',
                    header: t('common.actions'),
                    render: (r) => {
                      const guard = evaluateLeaveApprovalGuard({
                        request: r,
                        profile,
                        employees,
                        units,
                        relationships
                      });
                      const isBusy = busyLeaveIds.has(r.id);

                      return (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setInspectingLeaveId(r.id)}
                            title={isLo ? 'ເບິ່ງຂັ້ນຕອນອະນຸມັດ' : 'View approval progress'}
                          >
                            <Eye className="w-3.5 h-3.5" />
                            {isLo ? 'ຂັ້ນຕອນ' : 'Steps'}
                          </Button>
                          {guard.isSelfRequest ? (
                            <span
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-800 dark:text-amber-300 bg-amber-100/80 dark:bg-amber-950/60 border border-amber-300/70 dark:border-amber-800 px-2 py-0.5 rounded-md"
                              title={isLo ? guard.blockedReasonLo : guard.blockedReasonEn}
                            >
                              <Lock className="w-3 h-3" />
                              {isLo ? 'ບໍ່ສາມາດອະນຸມັດເອງ' : 'No Self-Approve'}
                            </span>
                          ) : guard.canApprove ? (
                            <>
                              <Button size="sm" disabled={isBusy} onClick={() => handleApproveLeave(r, 'APPROVED')}>
                                {isLo ? guard.actionLabelLo : guard.actionLabelEn}
                              </Button>
                              <Button size="sm" variant="outline" disabled={isBusy} onClick={() => handleApproveLeave(r, 'RETURNED')}>
                                {t('common.return')}
                              </Button>
                              <Button size="sm" variant="ghost" disabled={isBusy} onClick={() => handleApproveLeave(r, 'REJECTED')}>
                                {t('common.reject')}
                              </Button>
                            </>
                          ) : guard.blockedReasonLo ? (
                            <span
                              className="text-[11px] font-medium text-amber-700 dark:text-amber-400"
                              title={isLo ? guard.blockedReasonLo : guard.blockedReasonEn}
                            >
                              {isLo ? guard.actionLabelLo : guard.actionLabelEn}
                            </span>
                          ) : null}
                        </div>
                      );
                    }
                  }
                ]}
              />
            </div>
          )}

          {leaveSubTab === 'policies' && (
            <LeavePolicyMatrix
              profile={profile}
              lang={lang}
              leaveTypes={leaveTypes}
              canApproveHr={canApproveHr}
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
              title={isLo ? 'ຄຳຮ້ອງລາພັກຕາມສະຖານະ' : 'Leave Requests by Status'}
              data={aggregateCounts(leaveRequests, (l) => l.status)}
              accent="indigo"
            />
            <ModuleBarChartCard
              title={isLo ? 'ຈຳນວນມື້ລາພັກຕາມປະເພດ' : 'Requested Days by Leave Type'}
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

      {/* Modals */}
      <Modal open={corrOpen} onClose={() => setCorrOpen(false)} title={isLo ? 'ສົ່ງຄຳຮ້ອງແກ້ໄຂເວລາເຮັດວຽກ' : 'Submit Attendance Correction'}>
        <form onSubmit={handleSubmitCorrection} className="space-y-3">
          <DatePicker label={isLo ? 'ວັນທີເຮັດວຽກ' : 'Work Date'} value={corrDate} onChange={(e) => setCorrDate(e.target.value)} required />
          <Select
            label={isLo ? 'ປະເພດການລົງເວລາ' : 'Event Type'}
            value={corrType}
            onChange={(e) => setCorrType(e.target.value as 'CHECK_IN' | 'CHECK_OUT')}
            options={[
              { value: 'CHECK_IN', label: translateDomainEnum('CHECK_IN', lang) },
              { value: 'CHECK_OUT', label: translateDomainEnum('CHECK_OUT', lang) }
            ]}
          />
          <Input label={isLo ? 'ເວລາທີ່ຂໍແກ້ໄຂ (ຊມ:ນາທີ)' : 'Requested Time (HH:MM)'} value={corrTime} onChange={(e) => setCorrTime(e.target.value)} required />
          <Input label={isLo ? 'ເຫດຜົນ' : 'Reason'} value={corrReason} onChange={(e) => setCorrReason(e.target.value)} required />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setCorrOpen(false)}>{t('common.cancel')}</Button>
            <Button type="submit">{t('common.submit')}</Button>
          </div>
        </form>
      </Modal>

      <Modal open={shiftOpen} onClose={() => setShiftOpen(false)} title={isLo ? 'ສ້າງແບບກະເຮັດວຽກ' : 'Create Shift Template'}>
        <form onSubmit={handleSaveShift} className="space-y-3">
          <Input label={isLo ? 'ລະຫັດກະ' : 'Shift Code'} value={sCode} onChange={(e) => setSCode(e.target.value)} required />
          <Input label={isLo ? 'ຊື່ກະເຮັດວຽກ (ພາສາລາວ)' : 'Shift Name (Lao)'} value={sNameLo} onChange={(e) => setSNameLo(e.target.value)} required />
          <div className="grid grid-cols-2 gap-3">
            <Input label={isLo ? 'ເວລາເລີ່ມ' : 'Start Time'} value={sStart} onChange={(e) => setSStart(e.target.value)} required />
            <Input label={isLo ? 'ເວລາສິ້ນສຸດ' : 'End Time'} value={sEnd} onChange={(e) => setSEnd(e.target.value)} required />
          </div>
          <label className="flex items-center gap-2 text-xs">
            <input type="checkbox" checked={sOvernight} onChange={(e) => setSOvernight(e.target.checked)} />
            {isLo ? 'ກະກາງຄືນ (ຂ້າມທ່ຽງຄືນ)' : 'Overnight Shift (end crosses midnight)'}
          </label>
          <div className="grid grid-cols-2 gap-3">
            <Input label={isLo ? 'ເວລາພັກ (ນາທີ)' : 'Break Minutes'} type="number" value={sBreak} onChange={(e) => setSBreak(e.target.value)} />
            <Input label={isLo ? 'ເວລາຜ່ອນຜັນ (ນາທີ)' : 'Grace Minutes'} type="number" value={sGrace} onChange={(e) => setSGrace(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setShiftOpen(false)}>{t('common.cancel')}</Button>
            <Button type="submit">{t('common.save')}</Button>
          </div>
        </form>
      </Modal>

      <Modal open={holOpen} onClose={() => setHolOpen(false)} title={isLo ? 'ເພີ່ມວັນພັກທາງການ' : 'Add Verified Holiday'}>
        <form onSubmit={handleSaveHoliday} className="space-y-3">
          <DatePicker label={isLo ? 'ວັນທີ' : 'Date'} value={hDate} onChange={(e) => setHDate(e.target.value)} required />
          <Input label={isLo ? 'ຊື່ວັນພັກ (ພາສາລາວ)' : 'Name (Lao)'} value={hNameLo} onChange={(e) => setHNameLo(e.target.value)} required />
          <Input label={isLo ? 'ຊື່ວັນພັກ (ພາສາອັງກິດ)' : 'Name (English)'} value={hNameEn} onChange={(e) => setHNameEn(e.target.value)} />
          <label className="flex items-center gap-2 text-xs">
            <input type="checkbox" checked={hVerified} onChange={(e) => setHVerified(e.target.checked)} />
            {isLo ? 'ຢືນຢັນຕາມນະໂຍບາຍຝ່າຍບຸກຄະລາກອນ' : 'Verified by LHSE HR Policy'}
          </label>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setHolOpen(false)}>{t('common.cancel')}</Button>
            <Button type="submit">{t('common.save')}</Button>
          </div>
        </form>
      </Modal>

      <Modal open={leaveTypeOpen} onClose={() => setLeaveTypeOpen(false)} title={isLo ? 'ເພີ່ມປະເພດການລາພັກ' : 'Add Leave Type'}>
        <form onSubmit={handleSaveLeaveType} className="space-y-3">
          <Input label={isLo ? 'ລະຫັດ' : 'Code'} value={ltCode} onChange={(e) => setLtCode(e.target.value)} required />
          <Input label={isLo ? 'ຊື່ປະເພດການລາ (ພາສາລາວ)' : 'Name (Lao)'} value={ltNameLo} onChange={(e) => setLtNameLo(e.target.value)} required />
          <Input label={isLo ? 'ສິດວັນລາປະຈຳປີ (ມື້)' : 'Annual Entitlement (Days)'} type="number" value={ltDays} onChange={(e) => setLtDays(e.target.value)} required />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setLeaveTypeOpen(false)}>{t('common.cancel')}</Button>
            <Button type="submit">{t('common.save')}</Button>
          </div>
        </form>
      </Modal>

      <Modal open={leaveOpen} onClose={() => setLeaveOpen(false)} title={isLo ? 'ຍື່ນຄຳຮ້ອງລາພັກ' : 'Submit Leave Request'}>
        <form onSubmit={handleSubmitLeave} className="space-y-3">
          <Select
            label={isLo ? 'ປະເພດການລາ' : 'Leave Type'}
            value={lTypeId}
            onChange={(e) => handleLeaveTypeChange(e.target.value)}
            options={
              leaveTypes.length
                ? leaveTypes.map((lt) => ({ value: lt.id, label: `${lt.nameLo} (${formatDays(lt.annualEntitlementDays, lang)})` }))
                : [{ value: '', label: isLo ? 'ກະລຸນາໃຫ້ຝ່າຍບຸກຄະລາກອນຕັ້ງຄ່າປະເພດການລາກ່ອນ' : 'Ask HR to configure leave types first' }]
            }
          />
          <div className="grid grid-cols-2 gap-3">
            <DatePicker
              label={isLo ? 'ວັນທີເລີ່ມ' : 'Start Date'}
              value={lStart}
              onChange={(e) => handleLeaveStartChange(e.target.value)}
              required
            />
            <DatePicker
              label={isLo ? 'ວັນທີສິ້ນສຸດ' : 'End Date'}
              value={lEnd}
              min={lStart}
              onChange={(e) => handleLeaveEndChange(e.target.value)}
              error={
                !leaveDuration.isValidRange && lStart && lEnd
                  ? isLo
                    ? 'ວັນທີສິ້ນສຸດຕ້ອງ ≥ ວັນທີເລີ່ມ'
                    : 'End date must be ≥ start date'
                  : lStart && lEnd && lStart.slice(0, 4) !== lEnd.slice(0, 4)
                  ? isLo
                    ? 'ບໍ່ອະນຸຍາດໃຫ້ລາພັກຂ້າມປີ — ກະລຸນາແຍກຄຳຮ້ອງຕາມປີ'
                    : 'Cross-year leave not allowed — split per year'
                  : undefined
              }
              required
            />
          </div>
          <div className="space-y-2">
            <Input
              label={isLo ? 'ຈຳນວນມື້ທີ່ຂໍລາ (ຄຳນວນອັດຕະໂນມັດ)' : 'Days Requested (Auto-Calculated)'}
              type="number"
              step="0.5"
              min="0.5"
              value={lDaysReq}
              onChange={(e) => setLDaysReq(e.target.value)}
              className="font-mono-tabular font-semibold"
              required
            />
            <div className="rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 px-3 py-2 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                {leaveDuration.isValidRange ? (
                  leaveDuration.requestedDays > 0 ? (
                    <span className="text-slate-700 dark:text-slate-200 font-medium">
                      {isLo
                        ? `ຄຳນວນອັດຕະໂນມັດ: ${leaveDuration.requestedDays} ມື້ (ລວມທັງໝົດ ${leaveDuration.calendarDays} ມື້ປະຕິທິນ${
                            lExcludeNonWorking && leaveDuration.weekendDays > 0
                              ? `, ຕັດເສົາ-ອາທິດ ${leaveDuration.weekendDays} ມື້`
                              : ''
                          }${
                            lExcludeNonWorking && leaveDuration.holidayDays > 0
                              ? `, ຕັດວັນພັກລັດ ${leaveDuration.holidayDays} ມື້`
                              : ''
                          })`
                        : `Auto-calculated: ${leaveDuration.requestedDays} day(s) (${leaveDuration.calendarDays} calendar day(s)${
                            lExcludeNonWorking && leaveDuration.weekendDays > 0
                              ? `, −${leaveDuration.weekendDays} weekend`
                              : ''
                          }${
                            lExcludeNonWorking && leaveDuration.holidayDays > 0
                              ? `, −${leaveDuration.holidayDays} holiday`
                              : ''
                          })`}
                    </span>
                  ) : (
                    <span className="text-amber-700 dark:text-amber-300 font-medium">
                      {isLo
                        ? 'ວັນທີທີ່ເລືອກກົງກັບວັນເສົາ-ອາທິດ ຫຼື ວັນພັກລັດຖະການ (0 ມື້ເຮັດວຽກ)'
                        : 'Selected dates fall on weekends or public holidays (0 working days)'}
                    </span>
                  )
                ) : (
                  <span className="text-[#C52828] dark:text-rose-300 font-medium">
                    {isLo ? 'ກະລຸນາເລືອກຊ່ວງວັນທີທີ່ຖືກຕ້ອງ' : 'Please select a valid date range'}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700 dark:text-slate-300">
                <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={lExcludeNonWorking}
                    onChange={(e) => setLExcludeNonWorking(e.target.checked)}
                    className="rounded border-slate-300 text-[#0755AD] focus:ring-[#0755AD]"
                  />
                  <span>
                    {isLo
                      ? 'ບໍ່ນັບວັນເສົາ-ອາທິດ ແລະ ວັນພັກລັດຖະການ'
                      : 'Exclude weekends & public holidays'}
                  </span>
                </label>
                {lStart && lStart === lEnd && selectedLeaveType?.allowPartialDay !== false && (
                  <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={lHalfDay}
                      onChange={(e) => setLHalfDay(e.target.checked)}
                      className="rounded border-slate-300 text-[#0755AD] focus:ring-[#0755AD]"
                    />
                    <span>{isLo ? 'ລາເຄິ່ງມື້ (0.5 ມື້)' : 'Half-day (0.5 day)'}</span>
                  </label>
                )}
              </div>
            </div>
          </div>
          <Input label={isLo ? 'ເຫດຜົນ' : 'Reason'} value={lReason} onChange={(e) => setLReason(e.target.value)} required />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setLeaveOpen(false)}>{t('common.cancel')}</Button>
            <Button
              type="submit"
              disabled={!lTypeId || !leaveDuration.isValidRange || (Number(lDaysReq) || 0) <= 0}
            >
              {t('common.submit')}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={geoModalOpen} onClose={() => setGeoModalOpen(false)} title={isLo ? 'ຕັ້ງຄ່າພິກັດ GPS ສຳນັກງານ' : 'Configure GPS Geofence Location'}>
        <form onSubmit={handleSaveGeofence} className="space-y-3">
          <Input label={isLo ? 'ຊື່ສະຖານທີ່ (ພາສາລາວ)' : 'Location Name (Lao)'} value={geoNameLo} onChange={(e) => setGeoNameLo(e.target.value)} required />
          <Input
            label={isLo ? 'ພິກັດ (DMS ຫຼື ທົດສະນິຍົມ Lat, Lon)' : 'Coordinates (DMS or Decimal Lat, Lon)'}
            value={geoCoordInput}
            onChange={(e) => setGeoCoordInput(e.target.value)}
            placeholder={`17°58'02.04"N 102°36'56.64"E`}
            required
          />
          <Input label={isLo ? 'ລັດສະໝີ (ແມັດ, 10–5000)' : 'Radius (meters, 10–5000)'} type="number" min="10" max="5000" value={geoRadius} onChange={(e) => setGeoRadius(e.target.value)} required />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setGeoModalOpen(false)}>{t('common.cancel')}</Button>
            <Button type="submit">{isLo ? 'ບັນທຶກພິກັດ' : 'Save Geofence'}</Button>
          </div>
        </form>
      </Modal>

      <Modal open={manualGpsOpen} onClose={() => setManualGpsOpen(false)} title={isLo ? 'ລົງເວລາດ້ວຍພິກັດຊົ່ວຄາວ' : 'Provisional Manual GPS Check-In'}>
        <form onSubmit={handleManualProvisionalGps} className="space-y-3">
          <p className="text-xs text-slate-700 dark:text-slate-300">
            {isLo
              ? 'ເມື່ອບຣາວເຊີບລັອກສິດ GPS ອັດຕະໂນມັດ, ທ່ານສາມາດແຈ້ງພິກັດປັດຈຸບັນເປັນການລົງເວລາຊົ່ວຄາວເພື່ອລໍຖ້າຝ່າຍບຸກຄະລາກອນກວດສອບ.'
              : 'When browser/iframe blocks automatic geolocation, submit your current coordinates as PROVISIONAL for HR review.'}
          </p>
          <Input
            label={isLo ? 'ພິກັດປັດຈຸບັນຂອງທ່ານ (DMS ຫຼື Lat, Lon)' : 'Your Current Coordinates (DMS or Decimal Lat, Lon)'}
            value={manualCoordInput}
            onChange={(e) => setManualCoordInput(e.target.value)}
            placeholder={`17°58'02.04"N 102°36'56.64"E`}
            required
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setManualGpsOpen(false)}>{t('common.cancel')}</Button>
            <Button type="submit">{isLo ? 'ສົ່ງພິກັດຊົ່ວຄາວ' : 'Submit Provisional Check-In'}</Button>
          </div>
        </form>
      </Modal>

      <QrAttendanceKioskModal
        open={qrKioskOpen}
        onClose={() => setQrKioskOpen(false)}
        lang={lang}
        profile={profile}
        canManageHr={canManageHr}
        selfEmployee={selfEmp}
        employees={employees}
        attendanceEvents={attendanceEvents}
        availableGeofences={availableGeofences}
        activeGeofence={activeGeofence}
        onSelectGeofence={setSelectedGeofenceId}
        activeQr={activeQr}
        onQrSessionIssued={(session) => {
          setActiveQr(session);
          setQrInputToken(encodeSignedOfficeQrToken(session, activeGeofence.officeCode));
        }}
        resolveSafeDepartmentId={resolveSafeDepartmentId}
        onNotify={(tone, message) => pushToast(tone, message)}
      />
      {(() => {
        const inspectingLeave = inspectingLeaveId
          ? leaveRequests.find((lr) => lr.id === inspectingLeaveId) || null
          : null;
        if (!inspectingLeave) return null;
        const emp = employees.find((e) => e.id === inspectingLeave.employeeId);
        const lt = leaveTypes.find((tItem) => tItem.id === inspectingLeave.leaveTypeId);
        const guard = evaluateLeaveApprovalGuard({
          request: inspectingLeave,
          profile,
          employees,
          units,
          relationships
        });
        const isBusy = busyLeaveIds.has(inspectingLeave.id);
        return (
          <Modal
            open={true}
            onClose={() => setInspectingLeaveId(null)}
            maxWidth="max-w-3xl"
            title={
              isLo
                ? `ຂັ້ນຕອນອະນຸມັດການລາພັກ · ${emp?.fullNameLo || inspectingLeave.employeeId}`
                : `Leave Approval Progress · ${emp?.fullNameEn || emp?.fullNameLo || inspectingLeave.employeeId}`
            }
          >
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 text-xs">
                <div>
                  <div className="text-slate-500 dark:text-slate-400">{isLo ? 'ປະເພດການລາພັກ' : 'Leave Type'}</div>
                  <div className="font-bold text-slate-900 dark:text-white mt-0.5">
                    {lt ? (isLo ? lt.nameLo : lt.nameEn || lt.nameLo) : inspectingLeave.leaveTypeId}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 dark:text-slate-400">{isLo ? 'ຊ່ວງວັນທີ' : 'Dates'}</div>
                  <div className="font-bold font-mono-tabular text-[#0755AD] dark:text-sky-400 mt-0.5">
                    {formatVientianeDate(inspectingLeave.startDate)} — {formatVientianeDate(inspectingLeave.endDate)} ({formatDays(inspectingLeave.daysRequested, lang)})
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 dark:text-slate-400">{isLo ? 'ສະຖານະປັດຈຸບັນ' : 'Current Status'}</div>
                  <div className="mt-1">
                    <StatusBadge status={inspectingLeave.status} />
                  </div>
                </div>
                {inspectingLeave.reason && (
                  <div className="sm:col-span-3 pt-2 border-t border-slate-200 dark:border-slate-700">
                    <span className="text-slate-500 dark:text-slate-400">{isLo ? 'ເຫດຜົນ: ' : 'Reason: '}</span>
                    <span className="text-slate-800 dark:text-slate-200">{inspectingLeave.reason}</span>
                  </div>
                )}
              </div>

              <LeaveApprovalProgressStepper
                request={inspectingLeave}
                lang={lang}
                employees={employees}
                units={units}
                relationships={relationships}
                variant="detailed"
                isSelfRequest={guard.isSelfRequest}
              />

              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <div className="text-xs text-slate-600 dark:text-slate-300">
                  {guard.blockedReasonLo && (
                    <span className="inline-flex items-center gap-1.5 text-amber-800 dark:text-amber-300 font-medium">
                      <Lock className="w-3.5 h-3.5 shrink-0" />
                      {isLo ? guard.blockedReasonLo : guard.blockedReasonEn}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {guard.canApprove && (
                    <>
                      <Button
                        size="sm"
                        disabled={isBusy}
                        onClick={async () => {
                          await handleApproveLeave(inspectingLeave, 'APPROVED');
                          setInspectingLeaveId(null);
                        }}
                      >
                        {isLo ? guard.actionLabelLo : guard.actionLabelEn}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={isBusy}
                        onClick={async () => {
                          await handleApproveLeave(inspectingLeave, 'RETURNED');
                          setInspectingLeaveId(null);
                        }}
                      >
                        {t('common.return')}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={isBusy}
                        onClick={async () => {
                          await handleApproveLeave(inspectingLeave, 'REJECTED');
                          setInspectingLeaveId(null);
                        }}
                      >
                        {t('common.reject')}
                      </Button>
                    </>
                  )}
                  <Button size="sm" variant="outline" onClick={() => setInspectingLeaveId(null)}>
                    {isLo ? 'ປິດ' : 'Close'}
                  </Button>
                </div>
              </div>
            </div>
          </Modal>
        );
      })()}
    </div>
  );
};
