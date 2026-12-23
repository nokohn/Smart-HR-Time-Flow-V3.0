import React from 'react';
import QRCode from 'qrcode';
import jsQR from 'jsqr';
import {
  Camera,
  CameraOff,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  LogIn,
  LogOut,
  MapPin,
  Maximize2,
  Minimize2,
  QrCode,
  RefreshCw,
  ScanLine,
  Search,
  ShieldCheck,
  SwitchCamera,
  UserCheck,
  X,
  AlertTriangle
} from 'lucide-react';
import { Button } from '../ui';
import { LiveAttendanceBadge, LivePulseBeacon } from '../hrm/LiveAttendanceBadge';
import type {
  AttendanceEventRecord,
  EmployeeRecord,
  QrSessionRecord,
  UserProfile
} from '../../types/enterprise';
import type { ResolvedOfficeGeofence } from '../../utils/geofence';
import {
  buildQrKioskAttendanceIds,
  encodeEmployeeBadgeQr,
  encodeSignedOfficeQrToken,
  formatCountdownMmSs,
  getQrSessionRemainingSeconds,
  parseQrScanPayload,
  resolveEmployeeForBadge,
  type QrKioskEventType
} from '../../utils/qrAttendance';
import { playSmartNoticeSound } from '../../utils/smartNotice';
import { apiFetch } from '../../services/firestoreService';

function formatVientianeWorkDateClient(nowMs: number): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Vientiane',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(new Date(nowMs));
  } catch {
    return new Date(nowMs).toISOString().slice(0, 10);
  }
}

function formatVientianeTime(isoTimestamp?: string): string {
  if (!isoTimestamp) return '—';
  const d = new Date(isoTimestamp);
  if (Number.isNaN(d.getTime())) return '—';
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Vientiane',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false
    }).format(d);
  } catch {
    return d.toISOString().slice(11, 19);
  }
}

type KioskModeTab = 'SCAN_KIOSK' | 'OFFICE_QR_DISPLAY';

interface KioskFeedbackState {
  tone: 'success' | 'warning' | 'error';
  title: string;
  subtitle: string;
  employeeName?: string;
  employeeCode?: string;
  officeCode: string;
  eventType: QrKioskEventType;
  timestampIso: string;
}

export interface QrAttendanceKioskModalProps {
  open: boolean;
  onClose: () => void;
  lang: 'lo' | 'en';
  profile: UserProfile;
  canManageHr: boolean;
  selfEmployee?: EmployeeRecord;
  employees: EmployeeRecord[];
  attendanceEvents: AttendanceEventRecord[];
  availableGeofences: ResolvedOfficeGeofence[];
  activeGeofence: ResolvedOfficeGeofence;
  onSelectGeofence: (geofenceId: string) => void;
  activeQr: QrSessionRecord | null;
  onQrSessionIssued: (session: QrSessionRecord) => void;
  resolveSafeDepartmentId: (preferredDeptId?: string) => string;
  onNotify: (tone: 'success' | 'error' | 'info', message: string) => void;
}

export const QrAttendanceKioskModal: React.FC<QrAttendanceKioskModalProps> = ({
  open,
  onClose,
  lang,
  profile,
  canManageHr,
  selfEmployee,
  employees,
  attendanceEvents,
  availableGeofences,
  activeGeofence,
  onSelectGeofence,
  activeQr,
  onQrSessionIssued,
  resolveSafeDepartmentId,
  onNotify
}) => {
  const isLo = lang === 'lo';
  const isReadOnlyUnassigned = profile.departmentId === 'UNASSIGNED' && profile.roleTemplate === 'EMPLOYEE_USER';

  const [modeTab, setModeTab] = React.useState<KioskModeTab>('SCAN_KIOSK');
  const [eventType, setEventType] = React.useState<QrKioskEventType>('CHECK_IN');
  const [isFullscreen, setIsFullscreen] = React.useState(false);
  const [nowMs, setNowMs] = React.useState<number>(() => Date.now());

  // Dynamic Office QR Display state
  const [qrDataUrl, setQrDataUrl] = React.useState<string>('');
  const [issuingQr, setIssuingQr] = React.useState(false);
  const [autoRotate, setAutoRotate] = React.useState(true);

  // Camera Scanner state
  const [cameraActive, setCameraActive] = React.useState(false);
  const [cameraStarting, setCameraStarting] = React.useState(false);
  const [cameraError, setCameraError] = React.useState<string>('');
  const [facingMode, setFacingMode] = React.useState<'environment' | 'user'>('environment');
  const videoRef = React.useRef<HTMLVideoElement | null>(null);
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const streamRef = React.useRef<MediaStream | null>(null);
  const scanTimerRef = React.useRef<number | null>(null);
  const lastScanRef = React.useRef<{ value: string; at: number }>({ value: '', at: 0 });
  const processingScanRef = React.useRef<boolean>(false);
  const recordedIdsRef = React.useRef<Set<string>>(new Set());

  // Hardware USB / Manual scanner input & quick lookup
  const [scannerInput, setScannerInput] = React.useState('');
  const [employeeSearch, setEmployeeSearch] = React.useState('');
  const [badgePreviewEmployee, setBadgePreviewEmployee] = React.useState<EmployeeRecord | null>(null);
  const [badgePreviewDataUrl, setBadgePreviewDataUrl] = React.useState<string>('');
  const [submitting, setSubmitting] = React.useState(false);
  const [feedback, setFeedback] = React.useState<KioskFeedbackState | null>(null);
  const feedbackTimerRef = React.useRef<number | null>(null);
  const scannerInputRef = React.useRef<HTMLInputElement | null>(null);
  const containerRef = React.useRef<HTMLDivElement | null>(null);

  const isHongsa =
    (activeGeofence.officeCode || '').toUpperCase() === 'HGS-FA' ||
    activeGeofence.id.includes('hongsa');
  const officeAccentBg = isHongsa ? 'bg-[#15966B]' : 'bg-[#0755AD]';
  const officeAccentBorder = isHongsa ? 'border-[#15966B]' : 'border-[#0755AD]';
  const officeAccentText = isHongsa ? 'text-[#0F7654] dark:text-emerald-300' : 'text-[#0755AD] dark:text-sky-300';

  const todayWorkDate = formatVientianeWorkDateClient(nowMs);

  // Live 1-second clock & QR countdown ticker
  React.useEffect(() => {
    if (!open) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [open]);

  // Escape key closes kiosk cleanly
  React.useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (badgePreviewEmployee) {
          setBadgePreviewEmployee(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, badgePreviewEmployee, onClose]);

  // Track browser fullscreen state
  React.useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const stopCamera = React.useCallback(() => {
    if (scanTimerRef.current !== null) {
      window.clearInterval(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
    setCameraStarting(false);
  }, []);

  // Stop camera when modal closes or switches away from SCAN_KIOSK
  React.useEffect(() => {
    if (!open || modeTab !== 'SCAN_KIOSK') {
      stopCamera();
    }
  }, [open, modeTab, stopCamera]);

  // Cleanup timers on unmount
  React.useEffect(() => {
    return () => {
      stopCamera();
      if (feedbackTimerRef.current !== null) {
        window.clearTimeout(feedbackTimerRef.current);
      }
    };
  }, [stopCamera]);

  const showFeedback = React.useCallback((next: KioskFeedbackState) => {
    setFeedback(next);
    if (feedbackTimerRef.current !== null) {
      window.clearTimeout(feedbackTimerRef.current);
    }
    feedbackTimerRef.current = window.setTimeout(() => {
      setFeedback(null);
    }, 6500);
  }, []);

  const issueOfficeQrSession = React.useCallback(async (): Promise<QrSessionRecord | null> => {
    if (!canManageHr || issuingQr) return null;
    setIssuingQr(true);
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
      onQrSessionIssued(session);
      return session;
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? err.message
          : isLo
            ? 'ສ້າງລະຫັດ QR ສຳນັກງານບໍ່ສຳເລັດ'
            : 'Failed to generate office QR session'
      );
      return null;
    } finally {
      setIssuingQr(false);
    }
  }, [canManageHr, issuingQr, resolveSafeDepartmentId, activeGeofence, profile, onQrSessionIssued, onNotify, isLo]);

  const remainingSeconds = React.useMemo(
    () => getQrSessionRemainingSeconds(activeQr?.expiresAt, nowMs),
    [activeQr?.expiresAt, nowMs]
  );

  // Auto-issue an office QR session when entering OFFICE_QR_DISPLAY or when expired (if autoRotate is on)
  React.useEffect(() => {
    if (!open || !canManageHr) return;
    const isMismatchOffice = activeQr && activeQr.officeId && activeQr.officeId !== activeGeofence.officeCode;
    if (modeTab === 'OFFICE_QR_DISPLAY' && (!activeQr || isMismatchOffice || (autoRotate && remainingSeconds === 0))) {
      void issueOfficeQrSession();
    }
  }, [open, modeTab, canManageHr, activeQr, activeGeofence.officeCode, autoRotate, remainingSeconds, issueOfficeQrSession]);

  // Render high-contrast scannable QR image for the active office session
  const activeOfficeQrToken = React.useMemo(() => {
    if (!activeQr) return '';
    return encodeSignedOfficeQrToken(activeQr, activeGeofence.officeCode);
  }, [activeQr, activeGeofence.officeCode]);

  React.useEffect(() => {
    if (!activeOfficeQrToken) {
      setQrDataUrl('');
      return;
    }
    let cancelled = false;
    QRCode.toDataURL(activeOfficeQrToken, {
      errorCorrectionLevel: 'M',
      width: 320,
      margin: 2,
      color: {
        dark: isHongsa ? '#064E3B' : '#0B2447',
        light: '#FFFFFF'
      }
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [activeOfficeQrToken, isHongsa]);

  // Render scannable Employee Personal QR Badge when previewing
  React.useEffect(() => {
    if (!badgePreviewEmployee) {
      setBadgePreviewDataUrl('');
      return;
    }
    let cancelled = false;
    const payload = encodeEmployeeBadgeQr(badgePreviewEmployee);
    QRCode.toDataURL(payload, {
      errorCorrectionLevel: 'M',
      width: 260,
      margin: 2,
      color: {
        dark: '#0B2447',
        light: '#FFFFFF'
      }
    })
      .then((url) => {
        if (!cancelled) setBadgePreviewDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setBadgePreviewDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [badgePreviewEmployee]);

  /**
   * V3.2.1 (V321-003): Atomic server-authoritative QR Kiosk Attendance Recorder.
   * Always routes through POST /api/v1/attendance/qr-checkin so qr_sessions consumption,
   * attendance_events creation, and audit_logs stay coupled in ONE Firestore transaction.
   */
  const recordKioskAttendance = React.useCallback(
    async (
      targetEmp: EmployeeRecord | undefined,
      overrideOfficeCode?: string
    ) => {
      if (isReadOnlyUnassigned) {
        onNotify(
          'error',
          isLo
            ? 'ບັນຊີລໍຖ້າກຳນົດພະແນກ (Read-Only): ບໍ່ສາມາດບັນທຶກການລົງເວລາໄດ້ຈົນກວ່າຈະໄດ້ຮັບພະແນກ'
            : 'Read-only onboarding account: administrator must assign a department before recording attendance'
        );
        return;
      }
      const empId = targetEmp?.id || selfEmployee?.id || profile.uid;
      const empName =
        (isLo ? targetEmp?.fullNameLo : targetEmp?.fullNameEn || targetEmp?.fullNameLo) ||
        selfEmployee?.fullNameLo ||
        profile.displayName ||
        profile.email;
      const empCode = targetEmp?.employeeCode || selfEmployee?.employeeCode || profile.uid.slice(0, 8).toUpperCase();
      const officeCode = overrideOfficeCode || activeGeofence.officeCode || 'VTE-HQ';
      const workDate = formatVientianeWorkDateClient(Date.now());
      const { docId } = buildQrKioskAttendanceIds(empId, workDate, eventType, officeCode);

      let sessionToConsume = activeQr;
      const isExpired = !sessionToConsume || getQrSessionRemainingSeconds(sessionToConsume.expiresAt, Date.now()) <= 0;
      if (isExpired) {
        if (!canManageHr) {
          playSmartNoticeSound('error');
          showFeedback({
            tone: 'error',
            title: isLo ? 'ຍັງບໍ່ມີລະຫັດ QR ສຳນັກງານທີ່ໃຊ້ໄດ້' : 'No Active Office QR Session',
            subtitle: isLo
              ? 'ກະລຸນາສະແກນລະຫັດ QR ສຳນັກງານທີ່ເປີດຢູ່ຈໍ Kiosk'
              : 'Please scan an active signed Office QR code from the kiosk display',
            officeCode,
            eventType,
            timestampIso: new Date().toISOString()
          });
          return;
        }
        sessionToConsume = await issueOfficeQrSession();
      }
      if (!sessionToConsume) return;

      const res = await apiFetch<{
        valid: boolean;
        code?: string;
        error?: string;
        serverTimestampUtc?: string;
        workDate?: string;
        attendanceEventId?: string;
      }>('/api/v1/attendance/qr-checkin', profile, {
        method: 'POST',
        body: JSON.stringify({
          id: sessionToConsume.id,
          departmentId: sessionToConsume.departmentId,
          nonce: sessionToConsume.nonce,
          expiresAt: sessionToConsume.expiresAt,
          signature: sessionToConsume.signature,
          employeeId: empId,
          eventType,
          kioskDelegation: Boolean(canManageHr && targetEmp && targetEmp.id !== selfEmployee?.id)
        })
      });

      const tsIso = res.serverTimestampUtc || new Date().toISOString();
      if (!res.valid) {
        const isDup = res.code === 'ATTENDANCE_DUPLICATE';
        playSmartNoticeSound(isDup ? 'info' : 'error');
        showFeedback({
          tone: isDup ? 'warning' : 'error',
          title: isDup
            ? isLo
              ? `ບັນທຶກ ${eventType === 'CHECK_OUT' ? 'ອອກວຽກ' : 'ເຂົ້າວຽກ'} QR ໄປແລ້ວມື້ນີ້`
              : `Already ${eventType === 'CHECK_OUT' ? 'Checked Out' : 'Checked In'} via QR today`
            : isLo
            ? 'ບັນທຶກການລົງເວລາ QR ບໍ່ສຳເລັດ'
            : 'QR Check-In Rejected',
          subtitle: res.error || `${empName} (${empCode}) · ${officeCode}`,
          employeeName: empName,
          employeeCode: empCode,
          officeCode,
          eventType,
          timestampIso: tsIso
        });
        return;
      }

      recordedIdsRef.current.add(res.attendanceEventId || docId);
      playSmartNoticeSound('success');
      const actionText =
        eventType === 'CHECK_OUT'
          ? isLo
            ? 'ລົງເວລາອອກວຽກ QR ສຳເລັດ'
            : 'QR Check-Out Recorded'
          : isLo
            ? 'ລົງເວລາເຂົ້າວຽກ QR ສຳເລັດ'
            : 'QR Check-In Recorded';

      showFeedback({
        tone: 'success',
        title: actionText,
        subtitle: `${empName} (${empCode}) · ${officeCode} · ${formatVientianeTime(tsIso)}`,
        employeeName: empName,
        employeeCode: empCode,
        officeCode,
        eventType,
        timestampIso: tsIso
      });
      onNotify('success', `${actionText}: ${empName} (${officeCode})`);
      if (canManageHr) {
        void issueOfficeQrSession();
      }
    },
    [
      isReadOnlyUnassigned,
      selfEmployee,
      profile,
      isLo,
      activeGeofence,
      eventType,
      activeQr,
      canManageHr,
      issueOfficeQrSession,
      showFeedback,
      onNotify
    ]
  );

  /**
   * Processes any decoded QR string (from live camera, USB scanner, paste, or test button)
   */
  const handleDecodedPayload = React.useCallback(
    async (rawText: string) => {
      const trimmed = rawText.trim();
      if (!trimmed || processingScanRef.current) return;

      processingScanRef.current = true;
      setSubmitting(true);
      try {
        const parsed = parseQrScanPayload(trimmed);

        if (parsed.kind === 'OFFICE_QR') {
          // V3.2.1 (V321-003): Atomic server verification + QR consumption + attendance_events commit
          const res = await apiFetch<{
            valid: boolean;
            code?: string;
            error?: string;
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
              employeeId: selfEmployee?.id || profile.uid,
              eventType
            })
          });
          if (!res.valid) {
            playSmartNoticeSound(res.code === 'ATTENDANCE_DUPLICATE' ? 'info' : 'error');
            showFeedback({
              tone: res.code === 'ATTENDANCE_DUPLICATE' ? 'warning' : 'error',
              title:
                res.code === 'ATTENDANCE_DUPLICATE'
                  ? isLo ? 'ລົງເວລາ QR ແລ້ວໃນມື້ນີ້' : 'Already Checked In via QR Today'
                  : isLo ? 'ລະຫັດ QR ບໍ່ຖືກຕ້ອງ ຫຼື ໝົດອາຍຸ' : 'Invalid or Expired Office QR',
              subtitle: res.error || (isLo ? 'ກະລຸນາສະແກນລະຫັດ QR ໃໝ່' : 'Please scan a fresh office QR code'),
              officeCode: parsed.officeCode || activeGeofence.officeCode,
              eventType,
              timestampIso: res.serverTimestampUtc || new Date().toISOString()
            });
            return;
          }
          playSmartNoticeSound('success');
          const displayName = selfEmployee
            ? isLo ? selfEmployee.fullNameLo : selfEmployee.fullNameEn || selfEmployee.fullNameLo
            : profile.displayName;
          showFeedback({
            tone: 'success',
            title: isLo ? `ບັນທຶກ ${eventType === 'CHECK_IN' ? 'ເຂົ້າວຽກ' : 'ອອກວຽກ'} QR ສຳເລັດ` : `QR ${eventType} Atomically Recorded`,
            subtitle: `${displayName} · ${res.workDate || ''}`,
            officeCode: parsed.officeCode || activeGeofence.officeCode,
            eventType,
            timestampIso: res.serverTimestampUtc || new Date().toISOString()
          });
          if (canManageHr) {
            void issueOfficeQrSession();
          }
          return;
        }

        if (parsed.kind === 'EMPLOYEE_BADGE') {
          const matchedEmp = resolveEmployeeForBadge(parsed, employees);
          if (!matchedEmp) {
            playSmartNoticeSound('error');
            showFeedback({
              tone: 'error',
              title: isLo ? 'ບໍ່ພົບຂໍ້ມູນພະນັກງານໃນລະບົບ' : 'Employee Badge Not Found',
              subtitle: isLo
                ? `ລະຫັດ "${parsed.employeeCode}" ບໍ່ກົງກັບພະນັກງານໃນສາຂາ`
                : `Code "${parsed.employeeCode}" did not match any active LHSE employee`,
              officeCode: activeGeofence.officeCode,
              eventType,
              timestampIso: new Date().toISOString()
            });
            return;
          }

          // RBAC enforcement: standard employees can only scan their own badge
          if (!canManageHr && matchedEmp.id !== selfEmployee?.id && matchedEmp.linkedUserId !== profile.uid) {
            playSmartNoticeSound('error');
            showFeedback({
              tone: 'error',
              title: isLo ? 'ບໍ່ມີສິດລົງເວລາແທນພະນັກງານອື່ນ' : 'Not Authorized for Proxy Check-In',
              subtitle: isLo
                ? 'ສະເພາະ HR ຫຼື ຜູ້ດູແລຕູ້ Kiosk ເທົ່ານັ້ນທີ່ສາມາດສະແກນບັດພະນັກງານຄົນອື່ນໄດ້'
                : 'Only HR / Kiosk operators can check in other employees',
              officeCode: activeGeofence.officeCode,
              eventType,
              timestampIso: new Date().toISOString()
            });
            return;
          }

          await recordKioskAttendance(matchedEmp, activeGeofence.officeCode);
          return;
        }

        playSmartNoticeSound('error');
        showFeedback({
          tone: 'error',
          title: isLo ? 'ຮູບແບບ QR ບໍ່ຮອງຮັບ' : 'Unrecognized QR Code Format',
          subtitle: isLo
            ? 'ກະລຸນາສະແກນບັດ QR ພະນັກງານ LHSE ຫຼື ລະຫັດ QR ສຳນັກງານ'
            : 'Scan an LHSE Employee Badge QR or Signed LHSE Office QR',
          officeCode: activeGeofence.officeCode,
          eventType,
          timestampIso: new Date().toISOString()
        });
      } catch (err) {
        playSmartNoticeSound('error');
        showFeedback({
          tone: 'error',
          title: isLo ? 'ການຢືນຢັນ QR ຜິດພາດ' : 'QR Verification Error',
          subtitle: err instanceof Error ? err.message : isLo ? 'ກະລຸນາລອງໃໝ່ອີກຄັ້ງ' : 'Please try scanning again',
          officeCode: activeGeofence.officeCode,
          eventType,
          timestampIso: new Date().toISOString()
        });
      } finally {
        setSubmitting(false);
        window.setTimeout(() => {
          processingScanRef.current = false;
        }, 600);
      }
    },
    [
      profile,
      isLo,
      activeGeofence,
      eventType,
      selfEmployee,
      employees,
      canManageHr,
      activeQr,
      issueOfficeQrSession,
      recordKioskAttendance,
      showFeedback
    ]
  );

  // Start live webcam QR scanning via jsQR
  const startCamera = React.useCallback(
    async (preferredFacing: 'environment' | 'user' = facingMode) => {
      stopCamera();
      setCameraError('');

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError(
          isLo
            ? 'ອຸປະກອນ ຫຼື ບຣາວເຊີນີ້ບໍ່ຮອງຮັບກ້ອງ — ກະລຸນາໃຊ້ເຄື່ອງສະແກນ USB ຫຼື ເລືອກພະນັກງານດ້ານລຸ່ມ'
            : 'Camera not supported in this browser — use the USB QR scanner input or quick employee lookup below.'
        );
        return;
      }

      setCameraStarting(true);
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: preferredFacing },
            width: { ideal: 960 },
            height: { ideal: 720 }
          },
          audio: false
        });
        streamRef.current = stream;
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          video.setAttribute('playsinline', 'true');
          await video.play();
        }
        setCameraActive(true);
        setCameraStarting(false);

        // Decode frames at ~6 FPS via offscreen canvas + jsQR
        scanTimerRef.current = window.setInterval(() => {
          const vid = videoRef.current;
          const canvas = canvasRef.current;
          if (!vid || !canvas || vid.readyState < 2 || vid.videoWidth === 0) return;

          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (!ctx) return;

          canvas.width = vid.videoWidth;
          canvas.height = vid.videoHeight;
          ctx.drawImage(vid, 0, 0, canvas.width, canvas.height);
          const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const decoded = jsQR(imageData.data, imageData.width, imageData.height, {
            inversionAttempts: 'dontInvert'
          });
          if (decoded?.data) {
            const now = Date.now();
            if (
              decoded.data === lastScanRef.current.value &&
              now - lastScanRef.current.at < 3000
            ) {
              return;
            }
            lastScanRef.current = { value: decoded.data, at: now };
            void handleDecodedPayload(decoded.data);
          }
        }, 160);
      } catch (err) {
        stopCamera();
        const msg = err instanceof Error ? err.message : '';
        setCameraError(
          isLo
            ? `ບໍ່ສາມາດເປີດກ້ອງໄດ້ (${msg || 'ບໍ່ໄດ້ຮັບອະນຸຍາດ'}). ທ່ານສາມາດໃຊ້ເຄື່ອງສະແກນ USB QR ຫຼື ກົດລົງເວລາດ່ວນດ້ານລຸ່ມໄດ້ທັນທີ.`
            : `Camera unavailable (${msg || 'permission denied'}). You can still use a USB QR scanner gun or quick employee check-in below.`
        );
      }
    },
    [facingMode, stopCamera, isLo, handleDecodedPayload]
  );

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement && containerRef.current) {
        await containerRef.current.requestFullscreen();
      } else if (document.fullscreenElement) {
        await document.exitFullscreen();
      }
    } catch {
      // Fullscreen may be blocked in embedded iframes; modal already fills viewport cleanly
    }
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = scannerInput.trim();
    if (!val) return;
    setScannerInput('');
    await handleDecodedPayload(val);
    scannerInputRef.current?.focus();
  };

  const handleCopyToken = async () => {
    if (!activeOfficeQrToken) return;
    try {
      await navigator.clipboard.writeText(activeOfficeQrToken);
      onNotify('success', isLo ? 'ສຳເນົາລະຫັດ QR ສຳນັກງານແລ້ວ' : 'Signed Office QR token copied');
    } catch {
      onNotify('info', activeOfficeQrToken);
    }
  };

  const handleDownloadBadge = () => {
    if (!badgePreviewDataUrl || !badgePreviewEmployee) return;
    const link = document.createElement('a');
    link.href = badgePreviewDataUrl;
    link.download = `LHSE-QR-${badgePreviewEmployee.employeeCode}.png`;
    link.click();
  };

  // Filtered employees for fast kiosk quick-lookup / badge QR preview
  const filteredEmployees = React.useMemo(() => {
    const base = canManageHr
      ? employees
      : employees.filter((e) => e.id === selfEmployee?.id || e.linkedUserId === profile.uid);
    const q = employeeSearch.trim().toLowerCase();
    if (!q) return base.slice(0, 8);
    return base
      .filter(
        (e) =>
          (e.employeeCode || '').toLowerCase().includes(q) ||
          (e.fullNameLo || '').toLowerCase().includes(q) ||
          (e.fullNameEn || '').toLowerCase().includes(q) ||
          (e.departmentId || '').toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [employees, canManageHr, selfEmployee, profile.uid, employeeSearch]);

  // Today's live QR attendance feed
  const todayQrEvents = React.useMemo(() => {
    return attendanceEvents
      .filter((a) => a.workDate === todayWorkDate && a.sourceMethod === 'QR')
      .sort((a, b) => (b.eventTimestamp || '').localeCompare(a.eventTimestamp || ''));
  }, [attendanceEvents, todayWorkDate]);

  const todayQrCheckIns = React.useMemo(
    () => todayQrEvents.filter((e) => e.eventType === 'CHECK_IN').length,
    [todayQrEvents]
  );
  const todayQrCheckOuts = React.useMemo(
    () => todayQrEvents.filter((e) => e.eventType === 'CHECK_OUT').length,
    [todayQrEvents]
  );

  const employeeById = React.useMemo(() => {
    const map = new Map<string, EmployeeRecord>();
    employees.forEach((e) => map.set(e.id, e));
    return map;
  }, [employees]);

  const vientianeTimeLabel = React.useMemo(() => {
    try {
      return new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Vientiane',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false
      }).format(new Date(nowMs));
    } catch {
      return new Date(nowMs).toTimeString().slice(0, 8);
    }
  }, [nowMs]);

  const vientianeDateLabel = React.useMemo(() => {
    try {
      return new Intl.DateTimeFormat(isLo ? 'lo-LA' : 'en-GB', {
        timeZone: 'Asia/Vientiane',
        weekday: 'short',
        day: '2-digit',
        month: 'short',
        year: 'numeric'
      }).format(new Date(nowMs));
    } catch {
      return todayWorkDate;
    }
  }, [nowMs, isLo, todayWorkDate]);

  if (!open) return null;

  return (
    <div
      ref={containerRef}
      role="dialog"
      aria-modal="true"
      aria-label={isLo ? 'ຕູ້ສະແກນ QR ລົງເວລາ LHSE' : 'LHSE QR Attendance Kiosk Mode'}
      className="fixed inset-0 z-[70] bg-[#F3F6FA] dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col overflow-hidden"
    >
      {/* Top Kiosk Header Bar (3-zone layout) */}
      <header className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-4 shrink-0">
        {/* Zone 1: Brand & Office Site Selector */}
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          <div className={`w-9 h-9 rounded-lg ${officeAccentBg} text-white flex items-center justify-center shrink-0`}>
            <QrCode className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-[#0B2447] dark:text-white leading-tight truncate">
              {isLo ? 'ໂໝດຕູ້ສະແກນ QR ລົງເວລາ LHSE' : 'LHSE QR Attendance Kiosk'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {activeGeofence.officeCode} · {isLo ? activeGeofence.nameLo : activeGeofence.nameEn} · {activeGeofence.radiusMeters}m
            </p>
          </div>
        </div>

        {/* Zone 2: Live Vientiane Clock */}
        <div className="flex items-center gap-4">
          <div className="text-right sm:text-center">
            <div className="font-mono-tabular text-xl sm:text-2xl font-bold tracking-tight text-[#0B2447] dark:text-white leading-none">
              {vientianeTimeLabel}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              {vientianeDateLabel} · ICT (UTC+7)
            </div>
          </div>
        </div>

        {/* Zone 3: Fullscreen & Exit */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={toggleFullscreen}
            className="px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">
              {isFullscreen ? (isLo ? 'ອອກເຕັມຈໍ' : 'Exit Fullscreen') : isLo ? 'ເຕັມຈໍ' : 'Fullscreen'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            className="px-3 py-2 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 transition-opacity flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            <span>{isLo ? 'ປິດໂໝດ Kiosk' : 'Exit Kiosk'}</span>
          </button>
        </div>
      </header>

      {/* Secondary Office Site & Mode Control Strip */}
      <div className="bg-slate-100/80 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
        {/* Office Site Switcher (Color-coded VTE-HQ & HGS-FA) */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
            <MapPin className="w-3.5 h-3.5 text-[#0755AD] dark:text-sky-400" />
            {isLo ? 'ສຳນັກງານ:' : 'Office:'}
          </span>
          {availableGeofences.map((g) => {
            const selected = g.id === activeGeofence.id;
            const gHongsa = (g.officeCode || '').toUpperCase() === 'HGS-FA' || g.id.includes('hongsa');
            const toneClass = gHongsa
              ? selected
                ? 'bg-[#15966B] text-white border-[#0F7654]'
                : 'bg-[#D1FAE5] dark:bg-emerald-950/70 text-[#064E3B] dark:text-emerald-100 border-[#6EE7B7] dark:border-emerald-800 hover:bg-[#A7F3D0]'
              : selected
                ? 'bg-[#0755AD] text-white border-[#053E82]'
                : 'bg-[#DBEAFE] dark:bg-sky-950/70 text-[#0B2447] dark:text-sky-100 border-[#93C5FD] dark:border-sky-800 hover:bg-[#BFDBFE]';
            return (
              <button
                key={g.id}
                type="button"
                onClick={() => onSelectGeofence(g.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5 ${toneClass}`}
              >
                <span className="font-mono-tabular font-bold">{g.officeCode}</span>
                <span className="hidden md:inline max-w-[240px] truncate">{isLo ? g.nameLo : g.nameEn}</span>
              </button>
            );
          })}
        </div>

        {/* Kiosk Mode Switcher */}
        <div className="flex items-center gap-1 p-1 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg">
          <button
            type="button"
            onClick={() => setModeTab('SCAN_KIOSK')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5 ${
              modeTab === 'SCAN_KIOSK'
                ? `${officeAccentBg} text-white`
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <ScanLine className="w-3.5 h-3.5" />
            {isLo ? 'ກ້ອງສະແກນ QR / ບັດພະນັກງານ' : 'QR Scanner Kiosk'}
          </button>
          <button
            type="button"
            onClick={() => setModeTab('OFFICE_QR_DISPLAY')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5 ${
              modeTab === 'OFFICE_QR_DISPLAY'
                ? `${officeAccentBg} text-white`
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <QrCode className="w-3.5 h-3.5" />
            {isLo ? 'ຈໍສະແດງ QR ສຳນັກງານ (ໝຸນວຽນ)' : 'Office QR Wall Display'}
          </button>
        </div>
      </div>

      {/* Main 2-Column Kiosk Body */}
      <main className="flex-1 overflow-y-auto p-4 sm:p-6">
        <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* LEFT COLUMN (7 cols): Primary Kiosk Station */}
          <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
            {/* Check-In / Check-Out Action Toggle */}
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h3 className="text-sm font-bold text-[#0B2447] dark:text-white">
                  {modeTab === 'SCAN_KIOSK'
                    ? isLo
                      ? 'ສະແກນ QR ລົງເວລາດ່ວນ'
                      : 'Fast QR Attendance Scanner'
                    : isLo
                      ? 'ລະຫັດ QR ປະຈຳສຳນັກງານ (ປ່ຽນອັດຕະໂນມັດ)'
                      : 'Dynamic Signed Office QR Code'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {modeTab === 'SCAN_KIOSK'
                    ? isLo
                      ? 'ສະແກນບັດ QR ພະນັກງານ ຫຼື ລະຫັດ QR ສຳນັກງານຜ່ານກ້ອງ ຫຼື ເຄື່ອງຍິງບາໂຄ້ດ USB'
                      : 'Scan an employee QR badge or signed office QR via webcam or USB barcode scanner'
                    : isLo
                      ? 'ໃຫ້ພະນັກງານສະແກນ QR ນີ້ເພື່ອຢືນຢັນການມາວຽກທີ່ສຳນັກງານ'
                      : 'Display at the lobby entrance for staff check-ins with HMAC signature verification'}
                </p>
              </div>

              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                <button
                  type="button"
                  onClick={() => setEventType('CHECK_IN')}
                  className={`px-3.5 py-2 rounded-md text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5 ${
                    eventType === 'CHECK_IN'
                      ? 'bg-[#15966B] text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <LogIn className="w-3.5 h-3.5" />
                  {isLo ? 'ເຂົ້າວຽກ (Check-In)' : 'Check-In'}
                </button>
                <button
                  type="button"
                  onClick={() => setEventType('CHECK_OUT')}
                  className={`px-3.5 py-2 rounded-md text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5 ${
                    eventType === 'CHECK_OUT'
                      ? 'bg-[#0755AD] text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <LogOut className="w-3.5 h-3.5" />
                  {isLo ? 'ອອກວຽກ (Check-Out)' : 'Check-Out'}
                </button>
              </div>
            </div>

            {modeTab === 'SCAN_KIOSK' ? (
              <div className="space-y-5">
                {/* Live Camera Viewfinder */}
                <div className="relative rounded-xl overflow-hidden bg-slate-950 border border-slate-800 aspect-[16/10] flex items-center justify-center">
                  <video
                    ref={videoRef}
                    muted
                    playsInline
                    className={`w-full h-full object-cover ${cameraActive ? 'block' : 'hidden'}`}
                  />
                  <canvas ref={canvasRef} className="hidden" />

                  {cameraActive ? (
                    <>
                      {/* Crisp QR Targeting Reticle */}
                      <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                        <div className="w-52 h-52 sm:w-60 sm:h-60 relative">
                          <span className="absolute top-0 left-0 w-8 h-8 border-t-4 border-l-4 border-emerald-400 rounded-tl-md" />
                          <span className="absolute top-0 right-0 w-8 h-8 border-t-4 border-r-4 border-emerald-400 rounded-tr-md" />
                          <span className="absolute bottom-0 left-0 w-8 h-8 border-b-4 border-l-4 border-emerald-400 rounded-bl-md" />
                          <span className="absolute bottom-0 right-0 w-8 h-8 border-b-4 border-r-4 border-emerald-400 rounded-br-md" />
                        </div>
                      </div>
                      <div className="absolute bottom-3 inset-x-3 flex items-center justify-between gap-2 bg-slate-950/75 text-white px-3 py-2 rounded-lg text-xs">
                        <span>
                          {submitting
                            ? isLo
                              ? 'ກຳລັງບັນທຶກການລົງເວລາ...'
                              : 'Recording attendance...'
                            : isLo
                              ? 'ວາງ QR ພາຍໃນກອບສີຂຽວເພື່ອສະແກນອັດຕະໂນມັດ'
                              : 'Align QR code inside frame for instant check-in'}
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              const nextFacing = facingMode === 'environment' ? 'user' : 'environment';
                              setFacingMode(nextFacing);
                              void startCamera(nextFacing);
                            }}
                            className="px-2.5 py-1 rounded bg-white/15 hover:bg-white/25 transition-colors cursor-pointer flex items-center gap-1"
                            title={isLo ? 'ສະຫຼັບກ້ອງ' : 'Switch camera'}
                          >
                            <SwitchCamera className="w-3.5 h-3.5" />
                            <span>{isLo ? 'ສະຫຼັບ' : 'Flip'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={stopCamera}
                            className="px-2.5 py-1 rounded bg-rose-600 hover:bg-rose-700 transition-colors cursor-pointer flex items-center gap-1"
                          >
                            <CameraOff className="w-3.5 h-3.5" />
                            <span>{isLo ? 'ປິດກ້ອງ' : 'Stop'}</span>
                          </button>
                        </div>
                      </div>
                    </>
                  ) : (
                    <div className="text-center px-6 py-8 max-w-md space-y-3">
                      <div className="w-14 h-14 rounded-xl bg-slate-900 border border-slate-800 text-sky-400 flex items-center justify-center mx-auto">
                        <Camera className="w-7 h-7" />
                      </div>
                      <div className="space-y-1">
                        <p className="text-sm font-semibold text-white">
                          {isLo ? 'ກ້ອງສະແກນ QR ພ້ອມໃຊ້ງານ' : 'QR Camera Scanner Ready'}
                        </p>
                        <p className="text-xs text-slate-400">
                          {cameraError ||
                            (isLo
                              ? 'ກົດປຸ່ມດ້ານລຸ່ມເພື່ອເປີດກ້ອງສະແກນບັດ QR ພະນັກງານ ຫຼື ໃຊ້ຊ່ອງຍິງ USB Scanner ດ້ານລຸ່ມໄດ້ທັນທີ'
                              : 'Start webcam scanning for employee QR badges or use the USB scanner field directly below')}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                        <Button
                          size="sm"
                          onClick={() => void startCamera(facingMode)}
                          disabled={cameraStarting}
                        >
                          <Camera className="w-4 h-4 mr-1.5" />
                          {cameraStarting
                            ? isLo
                              ? 'ກຳລັງເປີດກ້ອງ...'
                              : 'Starting Camera...'
                            : isLo
                              ? 'ເປີດກ້ອງສະແກນ QR'
                              : 'Start QR Camera'}
                        </Button>
                        {activeOfficeQrToken && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => void handleDecodedPayload(activeOfficeQrToken)}
                            disabled={submitting}
                          >
                            <ShieldCheck className="w-4 h-4 mr-1.5" />
                            {isLo ? 'ລົງເວລາດ້ວຍ QR ສຳນັກງານປັດຈຸບັນ' : 'Check-In with Active Office QR'}
                          </Button>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* USB Hardware Barcode / QR Gun Keyboard-Wedge Input */}
                <form onSubmit={handleManualSubmit} className="space-y-1.5">
                  <label
                    htmlFor="lhse-kiosk-usb-input"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    {isLo
                      ? 'ຊ່ອງເຄື່ອງສະແກນ USB QR / ປ້ອນລະຫັດພະນັກງານ ຫຼື Token QR:'
                      : 'USB QR Scanner Input / Employee Code or Signed QR Token:'}
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="lhse-kiosk-usb-input"
                      ref={scannerInputRef}
                      type="text"
                      value={scannerInput}
                      onChange={(e) => setScannerInput(e.target.value)}
                      placeholder={
                        isLo
                          ? 'ຍິງສະແກນບັດ QR ຫຼື ພິມລະຫັດພະນັກງານ (ເຊັ່ນ LHSE-001) ແລ້ວກົດ Enter...'
                          : 'Scan QR badge or type employee code (e.g. LHSE-001) and press Enter...'
                      }
                      className="flex-1 h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono-tabular focus:outline-none focus:ring-2 focus:ring-[#0755AD]"
                      autoComplete="off"
                    />
                    <Button type="submit" disabled={submitting || !scannerInput.trim()}>
                      <UserCheck className="w-4 h-4 mr-1.5" />
                      {isLo ? 'ຢືນຢັນ' : 'Record'}
                    </Button>
                  </div>
                </form>

                {/* Fast Lobby Employee Directory Check-In & Personal QR Badge Printer */}
                <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#0B2447] dark:text-slate-200">
                      {canManageHr
                        ? isLo
                          ? 'ລົງເວລາດ່ວນ & ພິມບັດ QR ພະນັກງານ'
                          : 'Quick Employee Check-In & Personal QR Badges'
                        : isLo
                          ? 'ບັດ QR ປະຈຳຕົວພະນັກງານຂອງທ່ານ'
                          : 'Your Personal LHSE QR Badge'}
                    </span>
                    {canManageHr && (
                      <div className="relative w-full sm:w-64">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={employeeSearch}
                          onChange={(e) => setEmployeeSearch(e.target.value)}
                          placeholder={isLo ? 'ຄົ້ນຫາຊື່ ຫຼື ລະຫັດພະນັກງານ...' : 'Search name or code...'}
                          className="w-full h-8 pl-8 pr-2.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0755AD]"
                        />
                      </div>
                    )}
                  </div>

                  {filteredEmployees.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400 py-3">
                      {isLo ? 'ບໍ່ພົບລາຍຊື່ພະນັກງານທີ່ຄົ້ນຫາ' : 'No matching employees found'}
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {filteredEmployees.map((emp) => (
                        <div
                          key={emp.id}
                          className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                              {isLo ? emp.fullNameLo : emp.fullNameEn || emp.fullNameLo}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-tabular truncate">
                              {emp.employeeCode} · {emp.departmentId}
                            </p>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => setBadgePreviewEmployee(emp)}
                              className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer"
                              title={isLo ? 'ເບິ່ງບັດ QR ພະນັກງານ' : 'Show Employee QR Badge'}
                            >
                              <QrCode className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={submitting}
                              onClick={() => void handleDecodedPayload(encodeEmployeeBadgeQr(emp))}
                              className={`px-2.5 py-1.5 rounded-md text-[11px] font-semibold text-white transition-opacity hover:opacity-90 cursor-pointer whitespace-nowrap ${
                                eventType === 'CHECK_OUT' ? 'bg-[#0755AD]' : 'bg-[#15966B]'
                              }`}
                            >
                              {eventType === 'CHECK_OUT'
                                ? isLo
                                  ? 'ອອກວຽກ'
                                  : 'Out'
                                : isLo
                                  ? 'ເຂົ້າວຽກ'
                                  : 'In'}
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              /* MODE 2: Dynamic Office QR Wall Display */
              <div className="flex flex-col items-center text-center py-4 space-y-5">
                <div className={`p-5 rounded-2xl bg-white border-2 ${officeAccentBorder} shadow-sm`}>
                  {qrDataUrl ? (
                    <img
                      src={qrDataUrl}
                      alt={`LHSE ${activeGeofence.officeCode} Dynamic Attendance QR`}
                      className="w-64 h-64 sm:w-72 sm:h-72 object-contain"
                    />
                  ) : (
                    <div className="w-64 h-64 sm:w-72 sm:h-72 flex flex-col items-center justify-center text-slate-500 text-xs gap-2">
                      <QrCode className="w-10 h-10 text-slate-400" />
                      <span>
                        {issuingQr
                          ? isLo
                            ? 'ກຳລັງສ້າງລະຫັດ QR ທີ່ລົງລາຍເຊັນ...'
                            : 'Generating signed QR code...'
                          : canManageHr
                            ? isLo
                              ? 'ກົດສ້າງລະຫັດ QR ໃໝ່'
                              : 'Click Rotate QR to issue session'
                            : isLo
                              ? 'ລໍຖ້າ HR ສ້າງລະຫັດ QR ສຳນັກງານ'
                              : 'Waiting for HR admin to issue office QR session'}
                      </span>
                    </div>
                  )}
                </div>

                {/* Countdown & Session Metadata (clean unboxed tabular text) */}
                <div className="space-y-1.5">
                  <div className={`text-sm font-bold ${officeAccentText}`}>
                    {activeGeofence.officeCode} · {isLo ? activeGeofence.nameLo : activeGeofence.nameEn}
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2 text-xs text-slate-600 dark:text-slate-300 font-mono-tabular">
                    <span className="flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" />
                      {isLo ? 'ໝົດອາຍຸໃນ:' : 'Expires in:'}{' '}
                      <strong className={remainingSeconds <= 30 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-900 dark:text-white'}>
                        {formatCountdownMmSs(remainingSeconds)}
                      </strong>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{activeQr?.id || '—'}</span>
                    <span aria-hidden="true">·</span>
                    <span>HMAC-SHA256</span>
                  </div>
                </div>

                {/* Wall Display Controls */}
                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  {canManageHr && (
                    <Button
                      size="sm"
                      onClick={() => void issueOfficeQrSession()}
                      disabled={issuingQr}
                    >
                      <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${issuingQr ? 'animate-spin' : ''}`} />
                      {isLo ? 'ສ້າງ QR ໃໝ່ທັນທີ' : 'Rotate QR Now'}
                    </Button>
                  )}
                  {activeOfficeQrToken && (
                    <>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void handleDecodedPayload(activeOfficeQrToken)}
                        disabled={submitting}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" />
                        {eventType === 'CHECK_OUT'
                          ? isLo
                            ? 'ລົງເວລາອອກວຽກຕົນເອງດຽວນີ້'
                            : 'Self Check-Out Now'
                          : isLo
                            ? 'ລົງເວລາເຂົ້າວຽກຕົນເອງດຽວນີ້'
                            : 'Self Check-In Now'}
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => void handleCopyToken()}>
                        <Copy className="w-3.5 h-3.5 mr-1.5" />
                        {isLo ? 'ສຳເນົາ Token' : 'Copy Token'}
                      </Button>
                    </>
                  )}
                </div>

                {canManageHr && (
                  <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoRotate}
                      onChange={(e) => setAutoRotate(e.target.checked)}
                      className="rounded border-slate-300"
                    />
                    <span>
                      {isLo
                        ? 'ປ່ຽນລະຫັດ QR ອັດຕະໂນມັດເມື່ອໝົດອາຍຸ (ທຸກ 5 ນາທີ)'
                        : 'Auto-rotate signed QR session on expiry (every 5 min)'}
                    </span>
                  </label>
                )}
              </div>
            )}
          </section>

          {/* RIGHT COLUMN (5 cols): Instant Feedback + Live Today's QR Feed */}
          <aside className="lg:col-span-5 space-y-5">
            {/* Instant Scan Confirmation Card */}
            {feedback && (
              <div
                role="status"
                className={`rounded-xl border p-4 space-y-2 transition-all ${
                  feedback.tone === 'success'
                    ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-800 text-emerald-950 dark:text-emerald-100'
                    : feedback.tone === 'warning'
                      ? 'bg-amber-50 dark:bg-amber-950/60 border-amber-300 dark:border-amber-800 text-amber-950 dark:text-amber-100'
                      : 'bg-rose-50 dark:bg-rose-950/60 border-rose-300 dark:border-rose-800 text-rose-950 dark:text-rose-100'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5">
                    {feedback.tone === 'success' ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    ) : (
                      <AlertTriangle
                        className={`w-5 h-5 shrink-0 mt-0.5 ${
                          feedback.tone === 'warning' ? 'text-amber-600 dark:text-amber-400' : 'text-rose-600 dark:text-rose-400'
                        }`}
                      />
                    )}
                    <div>
                      <p className="text-sm font-bold leading-snug">{feedback.title}</p>
                      <p className="text-xs opacity-90 mt-0.5">{feedback.subtitle}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setFeedback(null)}
                    className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                    aria-label={isLo ? 'ປິດແຈ້ງເຕືອນ' : 'Dismiss'}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            {/* Today's QR Kiosk Summary & Live Log */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-bold text-[#0B2447] dark:text-white">
                      {isLo ? 'ບັນທຶກສະແກນ QR ມື້ນີ້' : "Today's QR Check-In Feed"}
                    </h3>
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#0D7A56] dark:text-emerald-300">
                      <LivePulseBeacon tone="emerald" pulse />
                      <span>{isLo ? 'ສົດ' : 'Live'}</span>
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular mt-0.5">
                    {todayWorkDate} · {todayQrCheckIns} {isLo ? 'ເຂົ້າ' : 'In'} / {todayQrCheckOuts}{' '}
                    {isLo ? 'ອອກ' : 'Out'}
                  </p>
                </div>
                <span className={`font-mono-tabular text-xs font-bold ${officeAccentText}`}>
                  {activeGeofence.officeCode}
                </span>
              </div>

              {todayQrEvents.length === 0 ? (
                <div className="py-10 text-center space-y-2">
                  <ScanLine className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
                  <p className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    {isLo
                      ? 'ຍັງບໍ່ມີການລົງເວລາຜ່ານ QR ສຳລັບມື້ນີ້'
                      : 'No QR check-ins recorded yet today'}
                  </p>
                  <p className="text-[11px] text-slate-400 dark:text-slate-500">
                    {isLo
                      ? 'ສະແກນບັດ QR ຫຼື ກົດເຂົ້າວຽກດ້ານຊ້າຍເພື່ອບັນທຶກທັນທີ'
                      : 'Scan an employee QR badge or use quick check-in to log the first entry'}
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[420px] overflow-y-auto">
                  {todayQrEvents.slice(0, 25).map((ev) => {
                    const emp = employeeById.get(ev.employeeId);
                    const name =
                      (isLo ? emp?.fullNameLo : emp?.fullNameEn || emp?.fullNameLo) || ev.employeeId;
                    const code = emp?.employeeCode || ev.employeeId;
                    const isOut = ev.eventType === 'CHECK_OUT';
                    return (
                      <div key={ev.id} className="py-2.5 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {name}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-tabular truncate">
                            {code} · {ev.departmentId} ·{' '}
                            <span className={isOut ? 'text-[#0755AD] dark:text-sky-400 font-semibold' : 'text-[#15966B] dark:text-emerald-400 font-semibold'}>
                              {isOut ? (isLo ? 'ອອກວຽກ' : 'Check-Out') : isLo ? 'ເຂົ້າວຽກ' : 'Check-In'}
                            </span>
                          </p>
                        </div>
                        <div className="text-right shrink-0 space-y-0.5">
                          <div className="text-xs font-mono-tabular font-semibold text-slate-800 dark:text-slate-200">
                            {formatVientianeTime(ev.eventTimestamp)}
                          </div>
                          <div className="flex justify-end">
                            <LiveAttendanceBadge
                              event={ev}
                              allEvents={attendanceEvents}
                              lang={lang}
                              nowMs={nowMs}
                              showElapsed={false}
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </aside>
        </div>
      </main>

      {/* Personal Employee QR Badge Preview & Print Modal */}
      {badgePreviewEmployee && (
        <div
          className="fixed inset-0 z-[80] bg-slate-950/60 flex items-center justify-center p-4"
          onClick={() => setBadgePreviewEmployee(null)}
        >
          <div
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-sm w-full p-6 text-center space-y-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold text-[#0B2447] dark:text-white">
                {isLo ? 'ບັດ QR ປະຈຳຕົວພະນັກງານ LHSE' : 'LHSE Employee QR Badge'}
              </h4>
              <button
                type="button"
                onClick={() => setBadgePreviewEmployee(null)}
                className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 rounded-xl bg-white border border-slate-200 inline-block">
              {badgePreviewDataUrl ? (
                <img
                  src={badgePreviewDataUrl}
                  alt={`QR Badge ${badgePreviewEmployee.employeeCode}`}
                  className="w-52 h-52 object-contain"
                />
              ) : (
                <div className="w-52 h-52 flex items-center justify-center text-xs text-slate-400">
                  {isLo ? 'ກຳລັງສ້າງ QR...' : 'Generating QR...'}
                </div>
              )}
            </div>

            <div className="space-y-0.5">
              <p className="text-sm font-bold text-slate-900 dark:text-white">
                {isLo
                  ? badgePreviewEmployee.fullNameLo
                  : badgePreviewEmployee.fullNameEn || badgePreviewEmployee.fullNameLo}
              </p>
              <p className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400">
                {badgePreviewEmployee.employeeCode} · {badgePreviewEmployee.departmentId}
              </p>
            </div>

            <div className="flex items-center justify-center gap-2 pt-1">
              <Button size="sm" variant="outline" onClick={handleDownloadBadge} disabled={!badgePreviewDataUrl}>
                <Download className="w-3.5 h-3.5 mr-1.5" />
                {isLo ? 'ດາວໂຫຼດ PNG' : 'Download PNG'}
              </Button>
              <Button
                size="sm"
                onClick={async () => {
                  const emp = badgePreviewEmployee;
                  setBadgePreviewEmployee(null);
                  await handleDecodedPayload(encodeEmployeeBadgeQr(emp));
                }}
              >
                <ScanLine className="w-3.5 h-3.5 mr-1.5" />
                {isLo ? 'ທົດສອບສະແກນດຽວນີ້' : 'Scan Check-In Now'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
