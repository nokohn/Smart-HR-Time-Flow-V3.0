import React from 'react';
import { useTranslation } from 'react-i18next';
import { APP_VERSION_LABEL } from '../../config/appVersion';
import {
  CheckCircle2,
  ClipboardCheck,
  Download,
  KeyRound,
  Lock,
  RefreshCw,
  Save,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  UserX
} from 'lucide-react';
import {
  Button,
  ConfirmationDialog,
  DataTable,
  ErrorState,
  FilterPanel,
  Input,
  KpiCard,
  ModuleBanner,
  SearchBox,
  Select,
  StatusBadge,
  Tabs,
  type ColumnDef
} from '../../components/ui';
import { useToast } from '../../hooks/useToast';
import { CARD_GRID_TONES, getCardGridTone } from '../../config/moduleIcons';
import {
  apiFetch,
  exportRowsToCsv,
  formatDepartmentCode,
  formatVientianeDate,
  formatVientianeDateTime,
  saveScopedDoc,
  updateScopedDoc,
  writeAuditLog
} from '../../services/firestoreService';
import { translateRole, translateStatus } from '../../utils/laoLabels';
import type {
  AttendanceEventRecord,
  AuditLogRecord,
  EmployeeRecord,
  LanguageCode,
  SystemSettingRecord,
  UserProfile
} from '../../types/enterprise';

interface BackendSecurityEvent {
  id: string;
  sequence?: number;
  timestampUtc: string;
  category: string;
  action: string;
  outcome: 'ALLOWED' | 'DENIED' | 'BLOCKED' | 'ERROR' | 'FAILED';
  actorUid?: string;
  departmentId?: string;
  detail: string;
  entryHash?: string;
}

interface SecurityChainIntegrity {
  valid: boolean;
  checkedCount: number;
  totalSequence: number;
  headHash: string;
  brokenAtSequence?: number;
  structuredLoggingEnabled: boolean;
}

interface AttendanceReconcileReport {
  generatedAtUtc: string;
  timezone: string;
  totalEventsScanned: number;
  formatBreakdown: {
    CANONICAL_V322: number;
    LEGACY_QR_GPS_WEB: number;
    PROVISIONAL_GPS: number;
    DEVICE_IMPORT_OR_CORRECTION: number;
  };
  provisionalGpsCount: number;
  duplicateGroups: Array<{
    employeeId: string;
    vientianeWorkDate: string;
    eventType: 'CHECK_IN' | 'CHECK_OUT';
    canonicalId: string;
    eventIds: string[];
    recommendedPrimaryId: string;
    legacyIdsToArchiveReference: string[];
  }>;
  dateDriftAnomalies: Array<{
    eventId: string;
    employeeId: string;
    storedWorkDate: string;
    vientianeWorkDate: string;
    eventTimestamp: string;
    sourceMethod: string;
  }>;
  unmatchedEmployeeAnomalies: Array<{
    eventId: string;
    employeeId: string;
    departmentId: string;
    reason: string;
  }>;
  shiftPairing: {
    pairedStandardDays: number;
    pairedOvernightShifts: number;
    unpairedCheckIns: Array<{ eventId: string; employeeId: string; vientianeWorkDate: string; eventTimestamp: string }>;
    unpairedCheckOuts: Array<{ eventId: string; employeeId: string; vientianeWorkDate: string; eventTimestamp: string }>;
  };
  migrationReady: boolean;
  summaryNotes: string[];
}

interface UnifiedSecurityEvent {
  id: string;
  source: 'BACKEND' | 'FIRESTORE';
  timestamp: string;
  category: string;
  action: string;
  outcome: string;
  actor: string;
  departmentCode: string;
  detail: string;
}

interface SecurityControlItem {
  id: string;
  titleLo: string;
  titleEn: string;
  detailLo: string;
  detailEn: string;
  scope: string;
}

const V31_SECURITY_CONTROLS: SecurityControlItem[] = [
  {
    id: 'zero-header-trust',
    titleLo: 'ຢືນຢັນຕົວຕົນແບບບໍ່ເຊື່ອ Header ຈາກ Client',
    titleEn: 'Zero Header-Trust Firebase Authentication',
    detailLo: 'ກວດສອບ Firebase ID Token ຝັ່ງ Server ສະເໝີ ແລະ ບໍ່ຍອມຮັບ x-lhse-role / x-lhse-dept / x-lhse-status ຈາກຜູ້ໃຊ້.',
    detailEn: 'Verifies Firebase ID Tokens server-side and rejects untrusted x-lhse-role, x-lhse-dept, and x-lhse-status headers.',
    scope: 'AUTH · RBAC'
  },
  {
    id: 'hardened-login-guard',
    titleLo: 'ລະບົບ Login ປ້ອງກັນ Brute-Force, Anti-Bot ແລະ Idle Auto-Lock',
    titleEn: 'Hardened Login Guard, Anti-Bot Challenge & Idle Auto-Lock',
    detailLo: 'ລັອກອັດຕະໂນມັດເມື່ອປ້ອນຜິດຊ້ຳ (Zero-Enumeration), ຕັ້ງ Session ແບບປິດແທັບລ້າງອັດຕະໂນມັດ, ບັງຄັບ Idle Timeout ຈາກ system_settings ແລະ ບັນທຶກ Audit ທຸກການເຂົ້າລະບົບ.',
    detailEn: 'Zero-enumeration progressive lockout, HMAC anti-bot challenge, strict tab-only session default, live system_settings idle auto-lock, and immutable login audit trail.',
    scope: 'LOGIN · SESSION'
  },
  {
    id: 'ssrf-gateway-allowlist',
    titleLo: 'ປ້ອງກັນ SSRF ສຳລັບເຄື່ອງສະແກນ ZKTeco',
    titleEn: 'Biometric Gateway SSRF Allowlist',
    detailLo: 'ປະຕິເສດ URL ພາຍນອກ ຫຼື IP ເຄືອຂ່າຍພາຍໃນທີ່ບໍ່ໄດ້ອະນຸຍາດ ພ້ອມຈຳກັດເວລາ ແລະ ຂະໜາດການຕອບກັບ.',
    detailEn: 'Blocks arbitrary client URLs and private network ranges with strict allowlist, timeout, and payload limits.',
    scope: 'GATEWAY · SSRF'
  },
  {
    id: 'qr-hmac-replay',
    titleLo: 'QR ລົງເວລາ HMAC-SHA256 ໃຊ້ຄັ້ງດຽວ',
    titleEn: 'Single-Use Anti-Replay QR Attendance',
    detailLo: 'ລົງລາຍເຊັນ HMAC-SHA256 ພ້ອມ Nonce, ກຳນົດເວລາໝົດອາຍຸ ແລະ ປ້ອງກັນການສະແກນຊ້ຳແບບ Atomic.',
    detailEn: 'Cryptographic HMAC-SHA256 verification with secure nonce, TTL expiry, and atomic single-use consumption.',
    scope: 'QR · ANTI-REPLAY'
  },
  {
    id: 'gps-server-10m',
    titleLo: 'ກວດສອບພິກັດ GPS ສຳນັກງານໃຫຍ່ 10 ແມັດ ຝັ່ງ Server',
    titleEn: 'Server-Verified 10m LHSE HQ Geofence',
    detailLo: 'ຄິດໄລ່ໄລຍະຫ່າງຈາກພິກັດ 17.967233, 102.615733 ຝັ່ງ Server ໂດຍບໍ່ເຊື່ອຄ່າໄລຍະຈາກບຣາວເຊີ.',
    detailEn: 'Server-side Haversine validation against LHSE HQ (17.967233, 102.615733 · 10m policy) without trusting client distance.',
    scope: 'GPS · GEOFENCE'
  },
  {
    id: 'no-overtime-lock',
    titleLo: 'ລັອກນະໂຍບາຍ LHSE ບໍ່ອະນຸຍາດ OT',
    titleEn: 'LHSE No-Overtime Policy Enforcement',
    detailLo: 'ປິດການສ້າງຄຳຮ້ອງ OT, ການອະນຸມັດ OT ແລະ ການຄິດໄລ່ເງິນ OT ໃນເງິນເດືອນທັງໝົດ ພ້ອມເກັບປະຫວັດເກົ່າໄວ້.',
    detailEn: 'Blocks new OT creation, approvals, and payroll OT pay across API, UI, and Firestore while preserving legacy history.',
    scope: 'POLICY · PAYROLL'
  },
  {
    id: 'restricted-scrubber',
    titleLo: 'ກັ່ນຕອງຄໍລຳຂໍ້ມູນຈຳກັດອັດຕະໂນມັດ',
    titleEn: 'Restricted Data Field Scrubber',
    detailLo: 'ກັ່ນຕອງຂໍ້ມູນລະອຽດອ່ອນ (ເງິນເດືອນ, ເລກບັນຊີ, ຂໍ້ມູນສ່ວນຕົວ) ໃນການນຳເຂົ້າ ແລະ ສົ່ງອອກຕາມສິດ.',
    detailEn: 'Scrubs sensitive financial and personal columns on import and export according to role permissions.',
    scope: 'DATA · PRIVACY'
  },
  {
    id: 'firestore-default-deny',
    titleLo: 'ກົດຄວາມປອດໄພ Firestore ແບບ Default-Deny & Payroll Lock',
    titleEn: 'Default-Deny Firestore Rules, Payroll Locking & Strict Idempotency',
    detailLo: 'ແຍກຂໍ້ມູນຕາມພະແນກ, ຫ້າມແກ້ໄຂຍອດເງິນເດືອນຫຼັງຄິດໄລ່, ບັງຄັບ Maker-Checker ກ່ອນ Lock/Paid ແລະ ກວດສອບ Schema ຂອງ workflow_idempotency ຢ່າງເຂັ້ມງວດ.',
    detailEn: 'Department isolation, immutable payroll financial fields with APPROVED->LOCKED/PAID maker-checker gate, and strict key/digest allowlist on workflow_idempotency.',
    scope: 'DATABASE · RULES'
  },
  {
    id: 'tamper-evident-audit-chain',
    titleLo: 'ລະບົບ Audit Chain ປ້ອງກັນການແກ້ໄຂ & Structured Cloud Logs',
    titleEn: 'SHA-256 Hash-Chained Security Audit & Cloud Logging Sink',
    detailLo: 'ຜູກໂຍງທຸກເຫດການຄວາມປອດໄພດ້ວຍ SHA-256 Hash Chain ເພື່ອກວດຈັບການປອມແປງ ພ້ອມສົ່ງ Structured JSON Log ສຳລັບລະບົບເກັບ Log ພາຍນອກ.',
    detailEn: 'Links server security events in a verifiable SHA-256 hash chain and emits redacted Cloud Logging JSON lines for external retention & alerting.',
    scope: 'AUDIT · OPS'
  }
];

export const SecuritySystemModule: React.FC<{
  profile: UserProfile;
  lang: LanguageCode;
  users: UserProfile[];
  auditLogs: AuditLogRecord[];
  systemSettings: SystemSettingRecord[];
  attendanceEvents?: AttendanceEventRecord[];
  employees?: EmployeeRecord[];
}> = ({ profile, lang, users, auditLogs, systemSettings, attendanceEvents = [], employees = [] }) => {
  const { t } = useTranslation();
  const { pushToast } = useToast();
  const isLo = lang === 'lo';

  const canViewModule = ['SUPER_ADMIN', 'AUDITOR'].includes(profile.roleTemplate);
  const isSuper = profile.roleTemplate === 'SUPER_ADMIN';

  const [tab, setTab] = React.useState<'posture' | 'events' | 'reconcile' | 'accounts' | 'policies'>('posture');
  const [backendEvents, setBackendEvents] = React.useState<BackendSecurityEvent[]>([]);
  const [chainIntegrity, setChainIntegrity] = React.useState<SecurityChainIntegrity | null>(null);
  const [loadingFeed, setLoadingFeed] = React.useState(false);
  const [feedError, setFeedError] = React.useState<string | null>(null);
  const [lastRefreshedAt, setLastRefreshedAt] = React.useState<string>('');
  const [reconcileReport, setReconcileReport] = React.useState<AttendanceReconcileReport | null>(null);
  const [runningReconcile, setRunningReconcile] = React.useState(false);

  const [eventSearch, setEventSearch] = React.useState('');
  const [categoryFilter, setCategoryFilter] = React.useState('ALL');
  const [accountSearch, setAccountSearch] = React.useState('');
  const [pendingAction, setPendingAction] = React.useState<{
    type: 'STATUS' | 'TOKEN_BUMP';
    user: UserProfile;
    nextStatus?: UserProfile['status'];
  } | null>(null);

  // Editable Security Policies persisted in system_settings
  const getSettingValue = React.useCallback(
    (key: string, fallback: string) => systemSettings.find((s) => s.key === key)?.value || fallback,
    [systemSettings]
  );

  const [sessionTimeoutMin, setSessionTimeoutMin] = React.useState(() =>
    getSettingValue('sec_session_timeout_min', '480')
  );
  const [requireMfaAdmins, setRequireMfaAdmins] = React.useState(() =>
    getSettingValue('sec_require_mfa_admins', 'ENABLED')
  );
  const [qrTtlMinutes, setQrTtlMinutes] = React.useState(() =>
    getSettingValue('sec_qr_ttl_minutes', '5')
  );
  const [gpsHqStrictMeters, setGpsHqStrictMeters] = React.useState(() =>
    getSettingValue('sec_gps_hq_strict_meters', '10')
  );
  const [ssrfGatewayMode, setSsrfGatewayMode] = React.useState(() =>
    getSettingValue('sec_ssrf_gateway_mode', 'STRICT_ALLOWLIST')
  );
  const [savingPolicies, setSavingPolicies] = React.useState(false);

  React.useEffect(() => {
    setSessionTimeoutMin(getSettingValue('sec_session_timeout_min', '480'));
    setRequireMfaAdmins(getSettingValue('sec_require_mfa_admins', 'ENABLED'));
    setQrTtlMinutes(getSettingValue('sec_qr_ttl_minutes', '5'));
    setGpsHqStrictMeters(getSettingValue('sec_gps_hq_strict_meters', '10'));
    setSsrfGatewayMode(getSettingValue('sec_ssrf_gateway_mode', 'STRICT_ALLOWLIST'));
  }, [getSettingValue]);

  const fetchSecurityFeed = React.useCallback(async () => {
    if (!canViewModule) return;
    setLoadingFeed(true);
    setFeedError(null);
    try {
      const res = await apiFetch<{ events: BackendSecurityEvent[]; chainIntegrity?: SecurityChainIntegrity }>(
        '/api/v1/security/audit-events?limit=100',
        profile
      );
      setBackendEvents(Array.isArray(res.events) ? res.events : []);
      setChainIntegrity(res.chainIntegrity || null);
      setLastRefreshedAt(new Date().toISOString());
    } catch (err) {
      setFeedError(
        err instanceof Error
          ? err.message
          : isLo
          ? 'ບໍ່ສາມາດໂຫຼດເຫດການຄວາມປອດໄພຈາກ Server ໄດ້'
          : 'Unable to load backend security events'
      );
    } finally {
      setLoadingFeed(false);
    }
  }, [canViewModule, profile, isLo]);

  const handleRunAttendanceReconcile = React.useCallback(async () => {
    if (!canViewModule) return;
    setRunningReconcile(true);
    try {
      const payload = {
        events: attendanceEvents.map((ev) => ({
          id: ev.id,
          employeeId: ev.employeeId,
          departmentId: ev.departmentId,
          workDate: ev.workDate,
          eventType: ev.eventType,
          eventTimestamp: ev.eventTimestamp,
          sourceMethod: ev.sourceMethod,
          attendanceStatus: ev.attendanceStatus,
          isProvisional: ev.isProvisional,
          geofenceVerified: ev.geofenceVerified
        })),
        employees: employees.map((emp) => ({
          id: emp.id,
          employeeCode: emp.employeeCode,
          linkedUserId: emp.linkedUserId,
          departmentId: emp.departmentId,
          employmentStatus: emp.employmentStatus,
          accountStatus: emp.accountStatus
        }))
      };
      const report = await apiFetch<AttendanceReconcileReport>(
        '/api/v1/attendance/reconcile-report',
        profile,
        {
          method: 'POST',
          body: JSON.stringify(payload)
        }
      );
      setReconcileReport(report);
      pushToast(
        'success',
        isLo
          ? `ກວດສອບຂໍ້ມູນລົງເວລາ ${report.totalEventsScanned} ລາຍການສຳເລັດ`
          : `Reconciled ${report.totalEventsScanned} attendance events (read-only)`
      );
    } catch (err) {
      pushToast(
        'error',
        err instanceof Error
          ? err.message
          : isLo
          ? 'ບໍ່ສາມາດກວດສອບການກົງກັນຂອງ ID ລົງເວລາໄດ້'
          : 'Attendance reconciliation check failed'
      );
    } finally {
      setRunningReconcile(false);
    }
  }, [canViewModule, attendanceEvents, employees, profile, pushToast, isLo]);

  React.useEffect(() => {
    void fetchSecurityFeed();
  }, [fetchSecurityFeed]);

  const combinedEvents = React.useMemo<UnifiedSecurityEvent[]>(() => {
    const serverMapped: UnifiedSecurityEvent[] = backendEvents.map((e) => ({
      id: `srv-${e.id}`,
      source: 'BACKEND',
      timestamp: e.timestampUtc,
      category: e.category || 'SECURITY',
      action: e.action,
      outcome: e.outcome,
      actor: e.actorUid || 'system',
      departmentCode: e.departmentId ? formatDepartmentCode(e.departmentId) : 'LHSE',
      detail: e.detail || '—'
    }));

    const firestoreSecurityLogs: UnifiedSecurityEvent[] = auditLogs
      .filter((l) => {
        const act = (l.action || '').toUpperCase();
        return (
          l.outcome === 'DENIED' ||
          l.outcome === 'FAILED' ||
          act.includes('SECURITY') ||
          act.includes('REVOKED') ||
          act.includes('USER_ROLE') ||
          act.includes('USER_DISABLED') ||
          act.includes('USER_SUSPENDED') ||
          act.includes('MFA') ||
          act.includes('TOKEN')
        );
      })
      .map((l) => ({
        id: `fs-${l.id}`,
        source: 'FIRESTORE',
        timestamp: l.createdAt,
        category: l.outcome === 'DENIED' ? 'RBAC' : l.resourceType || 'AUDIT',
        action: l.action,
        outcome: l.outcome,
        actor: l.actorEmail || l.actorUid,
        departmentCode: l.departmentId ? formatDepartmentCode(l.departmentId) : 'LHSE',
        detail: l.summary || '—'
      }));

    return [...serverMapped, ...firestoreSecurityLogs].sort((a, b) =>
      (b.timestamp || '').localeCompare(a.timestamp || '')
    );
  }, [backendEvents, auditLogs]);

  const filteredEvents = React.useMemo(() => {
    const q = eventSearch.trim().toLowerCase();
    return combinedEvents.filter((ev) => {
      if (categoryFilter !== 'ALL' && ev.category.toUpperCase() !== categoryFilter) return false;
      if (!q) return true;
      const hay = `${ev.category} ${ev.action} ${ev.outcome} ${ev.actor} ${ev.departmentCode} ${ev.detail}`.toLowerCase();
      return hay.includes(q);
    });
  }, [combinedEvents, categoryFilter, eventSearch]);

  const filteredAccounts = React.useMemo(() => {
    const q = accountSearch.trim().toLowerCase();
    return users
      .filter((u) => {
        if (!q) return true;
        return `${u.displayName} ${u.email} ${u.roleTemplate} ${u.departmentId} ${u.status}`
          .toLowerCase()
          .includes(q);
      })
      .sort((a, b) => a.email.localeCompare(b.email));
  }, [users, accountSearch]);

  if (!canViewModule) {
    return (
      <ErrorState
        title={isLo ? 'ບໍ່ມີສິດເຂົ້າເຖິງລະບົບຄວາມປອດໄພ' : 'Access Denied'}
        message={
          isLo
            ? 'ສະເພາະຜູ້ດູແລລະບົບສູງສຸດ ຫຼື ຜູ້ກວດສອບພາຍໃນເທົ່ານັ້ນທີ່ສາມາດເຂົ້າເຖິງໂມດູນ Security System.'
            : 'Only SUPER_ADMIN or AUDITOR can access the Security System governance module.'
        }
      />
    );
  }

  const deniedOrBlockedCount = combinedEvents.filter((e) =>
    ['DENIED', 'BLOCKED', 'FAILED', 'ERROR'].includes(e.outcome.toUpperCase())
  ).length;
  const mfaCount = users.filter((u) => u.mfaEnforced).length;
  const restrictedAccountsCount = users.filter(
    (u) => u.status === 'SUSPENDED' || u.status === 'DISABLED'
  ).length;

  const handleToggleMfa = async (target: UserProfile) => {
    if (!isSuper) return;
    const nextMfa = !target.mfaEnforced;
    await updateScopedDoc('users', target.uid, {
      mfaEnforced: nextMfa,
      updatedAt: new Date().toISOString(),
      version: (target.version || 1) + 1
    });
    await writeAuditLog(
      profile,
      nextMfa ? 'SECURITY_MFA_ENABLED' : 'SECURITY_MFA_DISABLED',
      'USER',
      target.uid,
      'SUCCESS',
      `${target.email} -> mfaEnforced=${nextMfa}`,
      target.departmentId
    );
    pushToast(
      'success',
      isLo
        ? `ອັບເດດສະຖານະ MFA ສຳລັບ ${target.email} ສຳເລັດ`
        : `Updated MFA enforcement for ${target.email}`
    );
  };

  const handleConfirmAccountAction = async () => {
    if (!isSuper || !pendingAction) return;
    const { type, user, nextStatus } = pendingAction;
    if (user.uid === profile.uid && type === 'STATUS' && nextStatus !== 'ACTIVE') {
      pushToast(
        'error',
        isLo ? 'ບໍ່ສາມາດລະງັບບັນຊີຜູ້ດູແລລະບົບຂອງຕົນເອງໄດ້' : 'Cannot suspend or disable your own active admin account'
      );
      setPendingAction(null);
      return;
    }

    try {
      const now = new Date().toISOString();
      if (type === 'STATUS' && nextStatus) {
        await updateScopedDoc('users', user.uid, {
          status: nextStatus,
          tokenVersion: (user.tokenVersion || 1) + 1,
          updatedAt: now,
          version: (user.version || 1) + 1
        });
        await writeAuditLog(
          profile,
          `USER_${nextStatus}`,
          'USER',
          user.uid,
          'SUCCESS',
          `Security status updated for ${user.email} -> ${nextStatus}`,
          user.departmentId
        );
        pushToast(
          'success',
          isLo
            ? `ປ່ຽນສະຖານະບັນຊີ ${user.email} ເປັນ ${translateStatus(nextStatus, lang)}`
            : `Account ${user.email} status set to ${nextStatus}`
        );
      } else if (type === 'TOKEN_BUMP') {
        const nextTokenVer = (user.tokenVersion || 1) + 1;
        await updateScopedDoc('users', user.uid, {
          tokenVersion: nextTokenVer,
          updatedAt: now,
          version: (user.version || 1) + 1
        });
        await writeAuditLog(
          profile,
          'SECURITY_TOKEN_VERSION_BUMPED',
          'USER',
          user.uid,
          'SUCCESS',
          `Incremented tokenVersion to v${nextTokenVer} for ${user.email}`,
          user.departmentId
        );
        pushToast(
          'success',
          isLo
            ? `ຣີເຊັດ Token ຂອງ ${user.email} ເປັນ v${nextTokenVer} ສຳເລັດ`
            : `Bumped tokenVersion to v${nextTokenVer} for ${user.email}`
        );
      }
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Security update failed');
    } finally {
      setPendingAction(null);
    }
  };

  const handleSavePolicies = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSuper) return;

    const timeoutNum = Math.max(15, Math.min(1440, Number(sessionTimeoutMin) || 480));
    const qrNum = Math.max(1, Math.min(30, Number(qrTtlMinutes) || 5));
    const gpsNum = Math.max(5, Math.min(10, Number(gpsHqStrictMeters) || 10));

    setSavingPolicies(true);
    try {
      const now = new Date().toISOString();
      const entries: Array<{ key: string; value: string }> = [
        { key: 'sec_session_timeout_min', value: String(timeoutNum) },
        { key: 'sec_require_mfa_admins', value: requireMfaAdmins },
        { key: 'sec_qr_ttl_minutes', value: String(qrNum) },
        { key: 'sec_gps_hq_strict_meters', value: String(gpsNum) },
        { key: 'sec_ssrf_gateway_mode', value: ssrfGatewayMode }
      ];

      for (const item of entries) {
        await saveScopedDoc('system_settings', item.key, {
          id: item.key,
          organizationId: 'LHSE',
          key: item.key,
          value: item.value,
          status: 'ACTIVE',
          updatedAt: now,
          updatedBy: profile.uid
        });
      }

      await writeAuditLog(
        profile,
        'SECURITY_POLICY_UPDATED',
        'SYSTEM_SETTING',
        'security-policies',
        'SUCCESS',
        `timeout=${timeoutNum}m, mfaAdmins=${requireMfaAdmins}, qrTtl=${qrNum}m, hqGps=${gpsNum}m, ssrf=${ssrfGatewayMode}`
      );

      setSessionTimeoutMin(String(timeoutNum));
      setQrTtlMinutes(String(qrNum));
      setGpsHqStrictMeters(String(gpsNum));

      pushToast(
        'success',
        isLo ? 'ບັນທຶກນະໂຍບາຍຄວາມປອດໄພສຳເລັດແລ້ວ' : 'Security policies saved successfully'
      );
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Unable to save security policies');
    } finally {
      setSavingPolicies(false);
    }
  };

  const handleExportSecurityCsv = async () => {
    const today = formatVientianeDate(new Date().toISOString());
    const filename = `lhse-security-events-${today}.csv`;
    exportRowsToCsv(
      filename,
      ['Timestamp (Asia/Vientiane)', 'Source', 'Category', 'Action', 'Outcome', 'Actor', 'Department', 'Detail'],
      filteredEvents.map((e) => [
        formatVientianeDateTime(e.timestamp),
        e.source,
        e.category,
        e.action,
        e.outcome,
        e.actor,
        e.departmentCode,
        e.detail
      ])
    );
    await writeAuditLog(
      profile,
      'SECURITY_EVENTS_EXPORTED_CSV',
      'SECURITY',
      filename,
      'SUCCESS',
      `Exported ${filteredEvents.length} security events`
    ).catch(() => {});
    pushToast(
      'success',
      isLo ? `ສົ່ງອອກ CSV ແລ້ວ (${filteredEvents.length} ລາຍການ)` : `Exported ${filteredEvents.length} security events`
    );
  };

  const eventColumns: Array<ColumnDef<UnifiedSecurityEvent>> = [
    {
      key: 'time',
      header: isLo ? 'ວັນທີ / ເວລາ' : 'Timestamp',
      sortValue: (r) => r.timestamp,
      render: (r) => <span className="font-mono-tabular text-xs whitespace-nowrap">{formatVientianeDateTime(r.timestamp)}</span>
    },
    {
      key: 'cat',
      header: isLo ? 'ໝວດໝູ່ / ແຫຼ່ງຂໍ້ມູນ' : 'Category & Source',
      sortValue: (r) => `${r.category}-${r.source}`,
      render: (r) => (
        <div className="text-xs">
          <div className="font-mono-tabular font-semibold text-[#0B2447] dark:text-sky-300">{r.category}</div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">{r.source}</div>
        </div>
      )
    },
    {
      key: 'action',
      header: isLo ? 'ເຫດການ' : 'Security Action',
      sortValue: (r) => r.action,
      render: (r) => <span className="font-mono-tabular text-xs font-semibold">{r.action}</span>
    },
    {
      key: 'actor',
      header: isLo ? 'ຜູ້ດຳເນີນການ' : 'Actor / Dept',
      sortValue: (r) => r.actor,
      render: (r) => (
        <div className="text-xs">
          <div className="font-medium truncate max-w-[180px]">{r.actor}</div>
          <div className="text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400">{r.departmentCode}</div>
        </div>
      )
    },
    {
      key: 'outcome',
      header: isLo ? 'ຜົນລັບ' : 'Outcome',
      sortValue: (r) => r.outcome,
      render: (r) => <StatusBadge status={r.outcome} />
    },
    {
      key: 'detail',
      header: isLo ? 'ລາຍລະອຽດ' : 'Detail',
      render: (r) => <span className="text-xs text-slate-600 dark:text-slate-300">{r.detail}</span>
    }
  ];

  const accountColumns: Array<ColumnDef<UserProfile>> = [
    {
      key: 'user',
      header: isLo ? 'ບັນຊີຜູ້ໃຊ້' : 'Account',
      sortValue: (r) => r.displayName,
      render: (r) => (
        <div>
          <div className="font-semibold text-xs">{r.displayName}</div>
          <div className="text-[11px] text-slate-600 dark:text-slate-400">{r.email}</div>
        </div>
      )
    },
    {
      key: 'role',
      header: isLo ? 'ບົດບາດ / ພະແນກ' : 'Role & Dept',
      sortValue: (r) => r.roleTemplate,
      render: (r) => (
        <div className="text-xs">
          <div className="font-medium">{translateRole(r.roleTemplate, lang)}</div>
          <div className="text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400">
            {formatDepartmentCode(r.departmentId)}
          </div>
        </div>
      )
    },
    {
      key: 'mfa',
      header: 'MFA',
      sortValue: (r) => (r.mfaEnforced ? 1 : 0),
      render: (r) => (
        <div className="flex items-center gap-2">
          <StatusBadge
            status={r.mfaEnforced ? 'ENFORCED' : 'WARNING'}
            label={r.mfaEnforced ? (isLo ? 'ບັງຄັບໃຊ້' : 'Enforced') : isLo ? 'ທົ່ວໄປ' : 'Optional'}
          />
          {isSuper && (
            <Button size="sm" variant="ghost" onClick={() => void handleToggleMfa(r)}>
              {r.mfaEnforced ? (isLo ? 'ປິດ' : 'Off') : isLo ? 'ເປີດ' : 'On'}
            </Button>
          )}
        </div>
      )
    },
    {
      key: 'token',
      header: isLo ? 'ລຸ້ນ Token' : 'Token Ver.',
      sortValue: (r) => r.tokenVersion || 1,
      render: (r) => <span className="font-mono-tabular text-xs font-semibold">v{r.tokenVersion || 1}</span>
    },
    {
      key: 'status',
      header: t('common.status'),
      sortValue: (r) => r.status,
      render: (r) => <StatusBadge status={r.status} />
    },
    {
      key: 'actions',
      header: t('common.actions'),
      render: (r) => {
        if (!isSuper) return <span className="text-xs text-slate-400">{isLo ? 'ອ່ານຢ່າງດຽວ' : 'Read-only'}</span>;
        const isSelf = r.uid === profile.uid;
        return (
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              size="sm"
              variant="outline"
              onClick={() => setPendingAction({ type: 'TOKEN_BUMP', user: r })}
              title={isLo ? 'ເພີ່ມ Token Version ເພື່ອບັງຄັບຢືນຢັນໃໝ່' : 'Increment tokenVersion'}
            >
              <KeyRound className="w-3.5 h-3.5" />
              {isLo ? 'ຣີເຊັດ Token' : 'Rotate Token'}
            </Button>
            {!isSelf && r.status === 'ACTIVE' && (
              <Button
                size="sm"
                variant="danger"
                onClick={() => setPendingAction({ type: 'STATUS', user: r, nextStatus: 'SUSPENDED' })}
              >
                <UserX className="w-3.5 h-3.5" />
                {isLo ? 'ພັກບັນຊີ' : 'Suspend'}
              </Button>
            )}
            {!isSelf && r.status !== 'ACTIVE' && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setPendingAction({ type: 'STATUS', user: r, nextStatus: 'ACTIVE' })}
              >
                <UserCheck className="w-3.5 h-3.5" />
                {isLo ? 'ເປີດຄືນ' : 'Reactivate'}
              </Button>
            )}
          </div>
        );
      }
    }
  ];

  return (
    <div className="space-y-6">
      <ModuleBanner
        tone="rose"
        icon={<ShieldAlert className="w-5 h-5" />}
        title={t('modules.security-system')}
        subtitle={
          isLo
            ? `ສູນຄວບຄຸມຄວາມປອດໄພ ${APP_VERSION_LABEL}, ຕິດຕາມເຫດການປະຕິເສດສິດ, ຈັດການ MFA/Token ແລະ ນະໂຍບາຍຄວາມປອດໄພອົງກອນ`
            : `${APP_VERSION_LABEL} Security Posture, Live Threat & Denial Feed, Account Hardening & Policy Controls`
        }
        rightContent={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              className="bg-white/95 dark:bg-slate-900"
              onClick={() => void fetchSecurityFeed()}
              disabled={loadingFeed}
            >
              <RefreshCw className={`w-4 h-4 ${loadingFeed ? 'animate-spin' : ''}`} />
              {isLo ? 'ໂຫຼດຂໍ້ມູນສົດ' : 'Refresh Feed'}
            </Button>
            <Button
              size="sm"
              className="bg-white text-[#881337] hover:bg-rose-50 border border-white/40"
              onClick={() => void handleExportSecurityCsv()}
              disabled={filteredEvents.length === 0}
            >
              <Download className="w-4 h-4" />
              {isLo ? 'ສົ່ງອອກ CSV' : 'Export CSV'}
            </Button>
          </div>
        }
      />

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          title={isLo ? `ມາດຕະການປ້ອງກັນ ${APP_VERSION_LABEL}` : `Active ${APP_VERSION_LABEL} Guards`}
          value={`${V31_SECURITY_CONTROLS.length} / ${V31_SECURITY_CONTROLS.length}`}
          subtitle={isLo ? 'ບັງຄັບໃຊ້ຄົບທຸກຊັ້ນຄວາມປອດໄພ' : 'All enterprise controls enforced'}
          tone="success"
          icon={<ShieldCheck className="w-4 h-4" />}
        />
        <KpiCard
          title={isLo ? 'ເຫດການປະຕິເສດ / ແຈ້ງເຕືອນ' : 'Denied & Blocked Events'}
          value={deniedOrBlockedCount}
          subtitle={
            lastRefreshedAt
              ? `${isLo ? 'ອັບເດດ' : 'Synced'} ${formatVientianeDateTime(lastRefreshedAt)}`
              : isLo
              ? 'ຂໍ້ມູນຈາກ Server & Firestore'
              : 'Live backend & Firestore feed'
          }
          tone={deniedOrBlockedCount > 0 ? 'danger' : 'teal'}
          icon={<ShieldAlert className="w-4 h-4" />}
        />
        <KpiCard
          title={isLo ? 'ບັນຊີເປີດໃຊ້ MFA' : 'MFA-Enforced Accounts'}
          value={`${mfaCount} / ${users.length}`}
          subtitle={
            users.length
              ? `${Math.round((mfaCount / users.length) * 100)}% ${isLo ? 'ຂອງບັນຊີທັງໝົດ' : 'coverage'}`
              : '0%'
          }
          tone="primary"
          icon={<KeyRound className="w-4 h-4" />}
        />
        <KpiCard
          title={isLo ? 'ບັນຊີຖືກພັກ / ປິດໃຊ້ງານ' : 'Suspended / Disabled'}
          value={restrictedAccountsCount}
          subtitle={isLo ? 'ບໍ່ສາມາດເຂົ້າເຖິງ API & ຖານຂໍ້ມູນ' : 'Blocked from API & Firestore'}
          tone={restrictedAccountsCount > 0 ? 'warning' : 'default'}
          icon={<Lock className="w-4 h-4" />}
        />
      </div>

      {feedError && (
        <ErrorState
          title={isLo ? 'ແຈ້ງເຕືອນການເຊື່ອມຕໍ່ Security Feed' : 'Backend Security Feed Unavailable'}
          message={feedError}
          onRetry={() => void fetchSecurityFeed()}
        />
      )}

      <Tabs
        activeId={tab}
        onChange={(id) => setTab(id as 'posture' | 'events' | 'reconcile' | 'accounts' | 'policies')}
        items={[
          {
            id: 'posture',
            label: isLo
              ? `ສະຖານະການປ້ອງກັນ ${APP_VERSION_LABEL} (${V31_SECURITY_CONTROLS.length})`
              : `${APP_VERSION_LABEL} Security Posture (${V31_SECURITY_CONTROLS.length})`
          },
          { id: 'events', label: isLo ? `ເຫດການຄວາມປອດໄພ (${combinedEvents.length})` : `Security Events (${combinedEvents.length})` },
          { id: 'reconcile', label: isLo ? 'ກວດສອບ ID ລົງເວລາ & Pre-Migration' : 'Attendance ID Reconciliation' },
          { id: 'accounts', label: isLo ? `ຄວບຄຸມບັນຊີ & MFA (${users.length})` : `Account Hardening (${users.length})` },
          { id: 'policies', label: isLo ? 'ນະໂຍບາຍຄວາມປອດໄພ' : 'Security Policies' }
        ]}
      />

      {tab === 'posture' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {V31_SECURITY_CONTROLS.map((ctrl, idx) => {
            const ctrlTone = getCardGridTone(idx);
            return (
              <div
                key={ctrl.id}
                className={`border rounded-xl p-4 space-y-2 shadow-[0_1px_2px_rgba(11,36,71,0.04)] ${ctrlTone.surface}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className={`text-sm font-bold ${ctrlTone.valueText}`}>
                      {isLo ? ctrl.titleLo : ctrl.titleEn}
                    </div>
                    <div className={`text-[11px] font-mono-tabular font-medium mt-0.5 ${ctrlTone.accentText}`}>
                      {ctrl.scope}
                    </div>
                  </div>
                  <StatusBadge status="ENFORCED" />
                </div>
                <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                  {isLo ? ctrl.detailLo : ctrl.detailEn}
                </p>
              </div>
            );
          })}
        </div>
      )}

      {tab === 'events' && (
        <div className="space-y-4">
          {chainIntegrity && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <CheckCircle2
                  className={`w-5 h-5 shrink-0 ${
                    chainIntegrity.valid ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                  }`}
                />
                <div>
                  <div className="text-sm font-bold text-[#0B2447] dark:text-white">
                    {isLo ? 'ຄວາມສົມບູນຂອງ SHA-256 Security Audit Chain' : 'SHA-256 Security Audit Chain Integrity'}
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-400 font-mono-tabular">
                    {isLo ? 'ກວດສອບແລ້ວ' : 'Verified'}: {chainIntegrity.checkedCount} · Head: {chainIntegrity.headHash.slice(0, 16)}… ·{' '}
                    {chainIntegrity.structuredLoggingEnabled
                      ? isLo
                        ? 'Cloud Structured Log: ເປີດໃຊ້ງານ'
                        : 'Cloud Structured Log: ENABLED'
                      : isLo
                      ? 'Cloud Structured Log: ປິດ'
                      : 'Cloud Structured Log: OFF'}
                  </div>
                </div>
              </div>
              <StatusBadge status={chainIntegrity.valid ? 'VERIFIED' : 'DENIED'} />
            </div>
          )}

          <FilterPanel
            onReset={() => {
              setEventSearch('');
              setCategoryFilter('ALL');
            }}
          >
            <SearchBox
              value={eventSearch}
              onChange={setEventSearch}
              placeholder={isLo ? 'ຄົ້ນຫາເຫດການ, ຜູ້ໃຊ້, ລາຍລະອຽດ...' : 'Search action, actor, detail...'}
              className="w-64"
            />
            <Select
              label={isLo ? 'ໝວດໝູ່ຄວາມປອດໄພ' : 'Security Category'}
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              options={[
                { value: 'ALL', label: isLo ? 'ທຸກໝວດໝູ່' : 'All Categories' },
                { value: 'AUTH', label: 'AUTH' },
                { value: 'RBAC', label: 'RBAC' },
                { value: 'SSRF', label: 'SSRF' },
                { value: 'QR', label: 'QR' },
                { value: 'GPS', label: 'GPS' },
                { value: 'WORKFLOW', label: 'WORKFLOW' },
                { value: 'PAYROLL', label: 'PAYROLL' },
                { value: 'POLICY', label: 'POLICY' },
                { value: 'EXPORT', label: 'EXPORT' }
              ]}
            />
          </FilterPanel>

          <DataTable
            data={filteredEvents}
            columns={eventColumns}
            keyExtractor={(r) => r.id}
            emptyTitle={
              isLo
                ? 'ຍັງບໍ່ມີເຫດການແຈ້ງເຕືອນຄວາມປອດໄພໃນຊ່ວງນີ້'
                : 'No security events recorded in the current filter'
            }
          />
        </div>
      )}

      {tab === 'reconcile' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-bold text-[#0B2447] dark:text-white flex items-center gap-2">
                  <ClipboardCheck className="w-4 h-4 text-[#0B2447] dark:text-sky-400" />
                  {isLo
                    ? 'ກວດສອບຄວາມສອດຄ່ອງຂອງ ID ລົງເວລາ & ກະກາງຄືນ (Read-Only)'
                    : 'Non-Destructive Attendance ID & Shift Reconciliation'}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                  {isLo
                    ? 'ກວດຫາລາຍການຊ້ຳລະຫວ່າງ Legacy ID ກັບ Canonical V3.2.2 ID, ວັນທີຄາດເຄື່ອນ UTC/Vientiane, ການຈັບຄູ່ກະກາງຄືນ ແລະ ລະຫັດພະນັກງານທີ່ບໍ່ກົງກັນ ໂດຍບໍ່ລຶບປະຫວັດເກົ່າ.'
                    : 'Scans scoped attendance events for legacy vs canonical ID duplicates, UTC vs Asia/Vientiane date drift, overnight shift pairing, provisional GPS review queue, and employee link mismatches without deleting history.'}
                </p>
              </div>
              <Button
                size="sm"
                onClick={() => void handleRunAttendanceReconcile()}
                disabled={runningReconcile}
              >
                <RefreshCw className={`w-4 h-4 ${runningReconcile ? 'animate-spin' : ''}`} />
                {runningReconcile
                  ? isLo
                    ? 'ກຳລັງວິເຄາະ...'
                    : 'Scanning...'
                  : isLo
                  ? `ເລີ່ມກວດສອບ (${attendanceEvents.length} ລາຍການ)`
                  : `Run Reconciliation (${attendanceEvents.length} events)`}
              </Button>
            </div>

            {reconcileReport ? (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <KpiCard
                    title={isLo ? 'ກຸ່ມລາຍການຊ້ຳ (Duplicate)' : 'Duplicate Day/Type Groups'}
                    value={reconcileReport.duplicateGroups.length}
                    subtitle={
                      reconcileReport.duplicateGroups.length === 0
                        ? isLo
                          ? 'ບໍ່ພົບລາຍການຊ້ຳ'
                          : 'No duplicates detected'
                        : isLo
                        ? 'ຕ້ອງອ້າງອີງ Archive ກ່ອນ Migration'
                        : 'Archive references needed before migration'
                    }
                    tone={reconcileReport.duplicateGroups.length > 0 ? 'warning' : 'success'}
                  />
                  <KpiCard
                    title={isLo ? 'ວັນທີຄາດເຄື່ອນ UTC/Vientiane' : 'UTC / Vientiane Date Drift'}
                    value={reconcileReport.dateDriftAnomalies.length}
                    subtitle={isLo ? 'ກວດຕາມເຂດເວລາ Asia/Vientiane' : 'Verified against Asia/Vientiane (+7)'}
                    tone={reconcileReport.dateDriftAnomalies.length > 0 ? 'danger' : 'success'}
                  />
                  <KpiCard
                    title={isLo ? 'ຈັບຄູ່ເຂົ້າ-ອອກສຳເລັດ' : 'Paired Shifts (Std / Night)'}
                    value={`${reconcileReport.shiftPairing.pairedStandardDays} / ${reconcileReport.shiftPairing.pairedOvernightShifts}`}
                    subtitle={
                      isLo
                        ? `ຍັງບໍ່ຄົບຄູ່: ເຂົ້າ ${reconcileReport.shiftPairing.unpairedCheckIns.length} · ອອກ ${reconcileReport.shiftPairing.unpairedCheckOuts.length}`
                        : `Unpaired: IN ${reconcileReport.shiftPairing.unpairedCheckIns.length} · OUT ${reconcileReport.shiftPairing.unpairedCheckOuts.length}`
                    }
                    tone="primary"
                  />
                  <KpiCard
                    title={isLo ? 'ລະຫັດພະນັກງານບໍ່ກົງ / GPS ຊົ່ວຄາວ' : 'Unmatched Emp / Provisional GPS'}
                    value={`${reconcileReport.unmatchedEmployeeAnomalies.length} / ${reconcileReport.provisionalGpsCount}`}
                    subtitle={
                      reconcileReport.migrationReady
                        ? isLo
                          ? 'ພ້ອມສຳລັບ Staging Migration'
                          : 'Clean for Staging Migration'
                        : isLo
                        ? 'ຕ້ອງກວດສອບກ່ອນ Migration'
                        : 'Review findings before Staging Migration'
                    }
                    tone={reconcileReport.unmatchedEmployeeAnomalies.length > 0 ? 'warning' : 'teal'}
                  />
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono-tabular">
                  <div className={`p-3 rounded-xl border shadow-[0_1px_2px_rgba(11,36,71,0.04)] ${CARD_GRID_TONES.blue.surface}`}>
                    <div className={`font-semibold ${CARD_GRID_TONES.blue.accentText}`}>CANONICAL_V322</div>
                    <div className={`text-base font-bold mt-0.5 ${CARD_GRID_TONES.blue.valueText}`}>
                      {reconcileReport.formatBreakdown.CANONICAL_V322}
                    </div>
                  </div>
                  <div className={`p-3 rounded-xl border shadow-[0_1px_2px_rgba(11,36,71,0.04)] ${CARD_GRID_TONES.indigo.surface}`}>
                    <div className={`font-semibold ${CARD_GRID_TONES.indigo.accentText}`}>LEGACY_QR_GPS_WEB</div>
                    <div className={`text-base font-bold mt-0.5 ${CARD_GRID_TONES.indigo.valueText}`}>
                      {reconcileReport.formatBreakdown.LEGACY_QR_GPS_WEB}
                    </div>
                  </div>
                  <div className={`p-3 rounded-xl border shadow-[0_1px_2px_rgba(11,36,71,0.04)] ${CARD_GRID_TONES.amber.surface}`}>
                    <div className={`font-semibold ${CARD_GRID_TONES.amber.accentText}`}>PROVISIONAL_GPS</div>
                    <div className={`text-base font-bold mt-0.5 ${CARD_GRID_TONES.amber.valueText}`}>
                      {reconcileReport.formatBreakdown.PROVISIONAL_GPS}
                    </div>
                  </div>
                  <div className={`p-3 rounded-xl border shadow-[0_1px_2px_rgba(11,36,71,0.04)] ${CARD_GRID_TONES.teal.surface}`}>
                    <div className={`font-semibold ${CARD_GRID_TONES.teal.accentText}`}>USB / K50 / CORR</div>
                    <div className={`text-base font-bold mt-0.5 ${CARD_GRID_TONES.teal.valueText}`}>
                      {reconcileReport.formatBreakdown.DEVICE_IMPORT_OR_CORRECTION}
                    </div>
                  </div>
                </div>

                <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300 list-disc pl-5">
                  {reconcileReport.summaryNotes.map((note, idx) => (
                    <li key={idx}>{note}</li>
                  ))}
                </ul>
              </div>
            ) : (
              <div className="text-xs text-slate-500 dark:text-slate-400 py-6 text-center border border-dashed border-slate-300 dark:border-slate-700 rounded-lg">
                {isLo
                  ? 'ກົດປຸ່ມ "ເລີ່ມກວດສອບ" ເພື່ອວິເຄາະຂໍ້ມູນການລົງເວລາໃນຂອບເຂດປັດຈຸບັນ (ບໍ່ມີການແກ້ໄຂ ຫຼື ລຶບຂໍ້ມູນ)'
                  : 'Click "Run Reconciliation" to analyze scoped attendance records (100% non-destructive read-only scan).'}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'accounts' && (
        <div className="space-y-4">
          <FilterPanel onReset={() => setAccountSearch('')}>
            <SearchBox
              value={accountSearch}
              onChange={setAccountSearch}
              placeholder={isLo ? 'ຄົ້ນຫາບັນຊີ, ອີເມວ, ບົດບາດ...' : 'Search account, email, role...'}
              className="w-72"
            />
          </FilterPanel>

          <DataTable
            data={filteredAccounts}
            columns={accountColumns}
            keyExtractor={(r) => r.uid}
            emptyTitle={isLo ? 'ບໍ່ພົບບັນຊີຜູ້ໃຊ້' : 'No accounts found'}
          />
        </div>
      )}

      {tab === 'policies' && (
        <form
          onSubmit={handleSavePolicies}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
            <div>
              <h3 className="text-base font-bold text-[#0B2447] dark:text-white">
                {isLo ? 'ພາຣາມິເຕີນະໂຍບາຍຄວາມປອດໄພ LHSE' : 'LHSE Security Policy Parameters'}
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                {isLo
                  ? 'ບັນທຶກລົງຖານຂໍ້ມູນ system_settings ພ້ອມບັນທຶກ Audit Log ທຸກຄັ້ງທີ່ມີການປ່ຽນແປງ'
                  : 'Persisted in Cloud Firestore system_settings with full audit trail on every update'}
              </p>
            </div>
            {!isSuper && (
              <StatusBadge status="WARNING" label={isLo ? 'ໂໝດອ່ານຢ່າງດຽວ' : 'Read-only (Auditor)'} />
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Input
              label={isLo ? 'ອາຍຸ Session ສູງສຸດ (ນາທີ · 15–1440)' : 'Max Session Timeout (minutes · 15–1440)'}
              type="number"
              min={15}
              max={1440}
              disabled={!isSuper}
              value={sessionTimeoutMin}
              onChange={(e) => setSessionTimeoutMin(e.target.value)}
            />
            <Select
              label={isLo ? 'ບັງຄັບ MFA ສຳລັບບັນຊີ Admin' : 'Require MFA for Admin Accounts'}
              disabled={!isSuper}
              value={requireMfaAdmins}
              onChange={(e) => setRequireMfaAdmins(e.target.value)}
              options={[
                { value: 'ENABLED', label: isLo ? 'ບັງຄັບໃຊ້ (ແນະນຳ)' : 'Enforced (Recommended)' },
                { value: 'OPTIONAL', label: isLo ? 'ຕາມຄວາມສະໝັກໃຈ' : 'Optional' }
              ]}
            />
            <Input
              label={isLo ? 'ອາຍຸ QR ລົງເວລາ (ນາທີ · 1–30)' : 'QR Attendance Token TTL (minutes · 1–30)'}
              type="number"
              min={1}
              max={30}
              disabled={!isSuper}
              value={qrTtlMinutes}
              onChange={(e) => setQrTtlMinutes(e.target.value)}
            />
            <Input
              label={isLo ? 'ລັດສະໝີ GPS ສຳນັກງານໃຫຍ່ VTE-HQ (ສູງສຸດ 10 ແມັດ)' : 'Strict VTE-HQ GPS Geofence Cap (5–10m)'}
              type="number"
              min={5}
              max={10}
              disabled={!isSuper}
              value={gpsHqStrictMeters}
              onChange={(e) => setGpsHqStrictMeters(e.target.value)}
            />
            <Select
              label={isLo ? 'ໂໝດປ້ອງກັນ SSRF ຂອງ Gateway ເຄື່ອງສະແກນ' : 'Biometric Gateway SSRF Protection Mode'}
              disabled={!isSuper}
              value={ssrfGatewayMode}
              onChange={(e) => setSsrfGatewayMode(e.target.value)}
              options={[
                { value: 'STRICT_ALLOWLIST', label: isLo ? 'ເຂັ້ມງວດ · Allowlist ເທົ່ານັ້ນ' : 'Strict Allowlist Only' },
                { value: 'USB_OFFLINE_ONLY', label: isLo ? 'ອະນຸຍາດສະເພາະ USB ອອບໄລນ໌' : 'USB Offline Import Only' }
              ]}
            />
          </div>

          {isSuper && (
            <div className="flex justify-end pt-2 border-t border-slate-200 dark:border-slate-800">
              <Button type="submit" disabled={savingPolicies}>
                <Save className="w-4 h-4" />
                {savingPolicies
                  ? isLo
                    ? 'ກຳລັງບັນທຶກ...'
                    : 'Saving...'
                  : isLo
                  ? 'ບັນທຶກນະໂຍບາຍຄວາມປອດໄພ'
                  : 'Save Security Policies'}
              </Button>
            </div>
          )}
        </form>
      )}

      <ConfirmationDialog
        open={Boolean(pendingAction)}
        title={
          pendingAction?.type === 'TOKEN_BUMP'
            ? isLo
              ? 'ຢືນຢັນການຣີເຊັດ Token ຜູ້ໃຊ້'
              : 'Confirm Token Rotation'
            : isLo
            ? 'ຢືນຢັນການປ່ຽນສະຖານະບັນຊີ'
            : 'Confirm Account Status Change'
        }
        message={
          pendingAction
            ? pendingAction.type === 'TOKEN_BUMP'
              ? isLo
                ? `ຕ້ອງການເພີ່ມ Token Version ຂອງ ${pendingAction.user.email} ເພື່ອບັງຄັບໃຫ້ຢືນຢັນຕົວຕົນໃໝ່ແທ້ບໍ່?`
                : `Increment tokenVersion for ${pendingAction.user.email} to require fresh credential validation?`
              : isLo
              ? `ຕ້ອງການປ່ຽນສະຖານະບັນຊີ ${pendingAction.user.email} ເປັນ ${translateStatus(pendingAction.nextStatus || '', lang)} ແທ້ບໍ່?`
              : `Change account status of ${pendingAction.user.email} to ${pendingAction.nextStatus}?`
            : ''
        }
        variant={pendingAction?.nextStatus === 'SUSPENDED' ? 'danger' : 'primary'}
        onConfirm={() => void handleConfirmAccountAction()}
        onCancel={() => setPendingAction(null)}
      />
    </div>
  );
};
