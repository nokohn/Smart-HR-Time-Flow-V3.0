import React, { Suspense } from 'react';
import { onAuthStateChanged, sendEmailVerification, signOut } from 'firebase/auth';
import { doc, limit, onSnapshot, where } from 'firebase/firestore';
import { useTranslation } from 'react-i18next';
import { auth, db, testFirestoreConnection } from './firebase';
import {
  apiFetch,
  buildDeptConstraints,
  endUserAccessSession,
  ensureUserProfileAndSeedOrg,
  formatDepartmentCode,
  parseClientDeviceMeta,
  recordUserAccessLogin,
  subscribeScopedCollection,
  updateScopedDoc,
  writeAuditLog
} from './services/firestoreService';
import { AppShell } from './layouts/AppShell';
import { LoginPage, type LoginSessionNotice } from './features/auth/LoginPage';
import { Button, ErrorState, LoadingSkeleton, Modal } from './components/ui';
import { computeDepartmentHeadcounts, normalizeDepartmentKey } from './utils/departmentScope';
import {
  clearSmartNoticeFeed,
  dispatchSmartNotice,
  getSmartNoticeSettingsSnapshot
} from './utils/smartNotice';
import { useBiometricAutoSyncRunner } from './hooks/useBiometricAutoSyncRunner';
import type {
  AssetRecord,
  AttendanceCorrectionRecord,
  AttendanceDeviceRecord,
  AttendanceEventRecord,
  AuditLogRecord,
  BenefitRequestRecord,
  BusinessTripRecord,
  ContractRecord,
  DepartmentBudgetRecord,
  DeviceSyncLogRecord,
  DocumentRecord,
  EmployeeAccessPermissionRecord,
  EmployeeAppointment,
  EmployeeCredentialRecord,
  EmployeeKpiTargetRecord,
  EmployeePersonalProfileRecord,
  EmployeeRecord,
  EmployeeSkillRecord,
  EmployeeStatusHistory,
  EmployeeTransfer,
  EmploymentContract,
  GeofenceRecord,
  HolidayRecord,
  HrmSubmoduleId,
  ImportJobRecord,
  IntegrationEventRecord,
  JobPosition,
  KpiEvaluationRecord,
  KpiProgressCheckinRecord,
  KpiWeightConfigRecord,
  LanguageCode,
  LeaveBalanceRecord,
  LeaveRequestRecord,
  LeaveTypeRecord,
  MainModuleId,
  NotificationRecord,
  OfficeRecord,
  OrganizationalUnit,
  PayrollPolicyRecord,
  PayrollRecordItem,
  PurchaseRequestRecord,
  ReportingRelationship,
  ShiftTemplateRecord,
  SupplierRecord,
  SystemSettingRecord,
  ThemeMode,
  TrainingEnrollmentRecord,
  UserAccessLogRecord,
  UserProfile,
  VehicleBookingRecord,
  VehicleRecord
} from './types/enterprise';

// Lazy-loaded enterprise modules for fast initial paint & clean bundle splitting
const UnifiedModuleHub = React.lazy(() =>
  import('./features/hub/UnifiedModuleHub').then((m) => ({ default: m.UnifiedModuleHub }))
);
const ExecutiveDashboard = React.lazy(() =>
  import('./features/dashboard/ExecutiveDashboard').then((m) => ({ default: m.ExecutiveDashboard }))
);
const HrmModule = React.lazy(() => import('./features/hrm/HrmModule').then((m) => ({ default: m.HrmModule })));
const OpsModules = React.lazy(() => import('./features/enterprise/OpsModules').then((m) => ({ default: m.OpsModules })));
const DataImportCenter = React.lazy(() =>
  import('./features/imports/DataImportCenter').then((m) => ({ default: m.DataImportCenter }))
);
const ReportsModule = React.lazy(() =>
  import('./features/reports/ReportsModule').then((m) => ({ default: m.ReportsModule }))
);
const SystemAdminModule = React.lazy(() =>
  import('./features/admin/SystemAdminModule').then((m) => ({ default: m.SystemAdminModule }))
);
const AuditLogModule = React.lazy(() =>
  import('./features/audit/AuditLogModule').then((m) => ({ default: m.AuditLogModule }))
);
const UnifiedPortalAndInbox = React.lazy(() =>
  import('./features/portal/UnifiedPortalAndInbox').then((m) => ({ default: m.UnifiedPortalAndInbox }))
);
const EmployeePersonalProfileModule = React.lazy(() =>
  import('./features/personal/EmployeePersonalProfileModule').then((m) => ({
    default: m.EmployeePersonalProfileModule
  }))
);
const UserAccessTrackingModule = React.lazy(() =>
  import('./features/governance/UserAccessTrackingModule').then((m) => ({
    default: m.UserAccessTrackingModule
  }))
);
const SecuritySystemModule = React.lazy(() =>
  import('./features/governance/SecuritySystemModule').then((m) => ({
    default: m.SecuritySystemModule
  }))
);
const SystemSettingsModule = React.lazy(() =>
  import('./features/governance/SystemSettingsModule').then((m) => ({
    default: m.SystemSettingsModule
  }))
);
const AccessPermissionsModule = React.lazy(() =>
  import('./features/governance/AccessPermissionsModule').then((m) => ({
    default: m.AccessPermissionsModule
  }))
);

export default function App() {
  const { i18n, t } = useTranslation();
  const [lang, setLang] = React.useState<LanguageCode>('lo');
  const [theme, setTheme] = React.useState<ThemeMode>('light');
  const [authReady, setAuthReady] = React.useState(false);
  const [profile, setProfile] = React.useState<UserProfile | null>(null);
  const [authError, setAuthError] = React.useState<string | null>(null);

  const [activeModule, setActiveModule] = React.useState<MainModuleId>('hub');
  const [activeHrmSub, setActiveHrmSub] = React.useState<HrmSubmoduleId>('hr-overview');
  const [focusedRegistryTarget, setFocusedRegistryTarget] = React.useState<{
    employeeId?: string;
    employeeCode?: string;
    nonce: number;
  } | null>(null);
  const [selectedDepartment, setSelectedDepartment] = React.useState<string>('ALL');
  const [globalSearch, setGlobalSearch] = React.useState('');
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = React.useState(false);

  React.useEffect(() => {
    const onQuotaExceeded = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  // Live Scoped Firestore Collections
  const [units, setUnits] = React.useState<OrganizationalUnit[]>([]);
  const [offices, setOffices] = React.useState<OfficeRecord[]>([]);
  const [positions, setPositions] = React.useState<JobPosition[]>([]);
  const [relationships, setRelationships] = React.useState<ReportingRelationship[]>([]);
  const [employees, setEmployees] = React.useState<EmployeeRecord[]>([]);
  const [personalProfiles, setPersonalProfiles] = React.useState<EmployeePersonalProfileRecord[]>([]);
  const [importJobs, setImportJobs] = React.useState<ImportJobRecord[]>([]);
  const [employmentContracts, setEmploymentContracts] = React.useState<EmploymentContract[]>([]);
  const [transfers, setTransfers] = React.useState<EmployeeTransfer[]>([]);
  const [appointments, setAppointments] = React.useState<EmployeeAppointment[]>([]);
  const [statusHistory, setStatusHistory] = React.useState<EmployeeStatusHistory[]>([]);
  const [attendanceEvents, setAttendanceEvents] = React.useState<AttendanceEventRecord[]>([]);
  const [corrections, setCorrections] = React.useState<AttendanceCorrectionRecord[]>([]);
  const [devices, setDevices] = React.useState<AttendanceDeviceRecord[]>([]);
  const [deviceSyncLogs, setDeviceSyncLogs] = React.useState<DeviceSyncLogRecord[]>([]);
  const [geofences, setGeofences] = React.useState<GeofenceRecord[]>([]);
  const [shifts, setShifts] = React.useState<ShiftTemplateRecord[]>([]);
  const [holidays, setHolidays] = React.useState<HolidayRecord[]>([]);
  const [leaveTypes, setLeaveTypes] = React.useState<LeaveTypeRecord[]>([]);
  const [leaveRequests, setLeaveRequests] = React.useState<LeaveRequestRecord[]>([]);
  const [leaveBalances, setLeaveBalances] = React.useState<LeaveBalanceRecord[]>([]);
  const [payrollPolicies, setPayrollPolicies] = React.useState<PayrollPolicyRecord[]>([]);
  const [payrollRecords, setPayrollRecords] = React.useState<PayrollRecordItem[]>([]);
  const [kpiEvaluations, setKpiEvaluations] = React.useState<KpiEvaluationRecord[]>([]);
  const [kpiWeightConfigs, setKpiWeightConfigs] = React.useState<KpiWeightConfigRecord[]>([]);
  const [employeeKpiTargets, setEmployeeKpiTargets] = React.useState<EmployeeKpiTargetRecord[]>([]);
  const [kpiCheckins, setKpiCheckins] = React.useState<KpiProgressCheckinRecord[]>([]);
  const [trainingEnrollments, setTrainingEnrollments] = React.useState<TrainingEnrollmentRecord[]>([]);
  const [employeeSkills, setEmployeeSkills] = React.useState<EmployeeSkillRecord[]>([]);
  const [benefitRequests, setBenefitRequests] = React.useState<BenefitRequestRecord[]>([]);
  const [businessTrips, setBusinessTrips] = React.useState<BusinessTripRecord[]>([]);
  const [documents, setDocuments] = React.useState<DocumentRecord[]>([]);
  const [purchaseRequests, setPurchaseRequests] = React.useState<PurchaseRequestRecord[]>([]);
  const [departmentBudgets, setDepartmentBudgets] = React.useState<DepartmentBudgetRecord[]>([]);
  const [suppliers, setSuppliers] = React.useState<SupplierRecord[]>([]);
  const [contracts, setContracts] = React.useState<ContractRecord[]>([]);
  const [assets, setAssets] = React.useState<AssetRecord[]>([]);
  const [vehicles, setVehicles] = React.useState<VehicleRecord[]>([]);
  const [vehicleBookings, setVehicleBookings] = React.useState<VehicleBookingRecord[]>([]);
  const [notifications, setNotifications] = React.useState<NotificationRecord[]>([]);
  const [users, setUsers] = React.useState<UserProfile[]>([]);
  const [auditLogs, setAuditLogs] = React.useState<AuditLogRecord[]>([]);
  const [integrationEvents, setIntegrationEvents] = React.useState<IntegrationEventRecord[]>([]);
  const [systemSettings, setSystemSettings] = React.useState<SystemSettingRecord[]>([]);
  const [userAccessLogs, setUserAccessLogs] = React.useState<UserAccessLogRecord[]>([]);
  const [accessPermissions, setAccessPermissions] = React.useState<EmployeeAccessPermissionRecord[]>([]);
  const [employeeCredentials, setEmployeeCredentials] = React.useState<EmployeeCredentialRecord[]>([]);
  const [currentSessionId, setCurrentSessionId] = React.useState<string | null>(null);
  const activeSessionRef = React.useRef<{ uid: string; sessionId: string } | null>(null);
  const baselineTokenVersionRef = React.useRef<number | null>(null);
  const authSeqRef = React.useRef<number>(0);
  const [sessionRevokedReason, setSessionRevokedReason] = React.useState<'REVOKED' | 'TOKEN_ROTATED' | null>(null);
  const [unverifiedUserEmail, setUnverifiedUserEmail] = React.useState<string | null>(null);
  const [loginSessionNotice, setLoginSessionNotice] = React.useState<LoginSessionNotice>(null);
  const [serverSessionTimeoutMin, setServerSessionTimeoutMin] = React.useState<number>(60);
  const [idleWarningSeconds, setIdleWarningSeconds] = React.useState<number | null>(null);
  const lastActivityAtRef = React.useRef<number>(Date.now());
  const idleExpiryTriggeredRef = React.useRef<boolean>(false);
  const [deptHeadcounts, setDeptHeadcounts] = React.useState<Record<string, number>>({});

  React.useEffect(() => {
    const live = computeDepartmentHeadcounts(employees);
    if (selectedDepartment === 'ALL') {
      const full: Record<string, number> = {};
      units.forEach((u) => {
        const key = normalizeDepartmentKey(u.departmentId);
        full[key] = live[key] ?? 0;
      });
      Object.entries(live).forEach(([key, count]) => {
        full[key] = count;
      });
      setDeptHeadcounts(full);
    } else {
      const activeKey = normalizeDepartmentKey(selectedDepartment);
      setDeptHeadcounts((prev) => ({ ...prev, [activeKey]: live[activeKey] ?? 0 }));
    }
  }, [employees, units, selectedDepartment]);

  React.useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  React.useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  // Centralized automatic synchronization runner for ONLINE fingerprint/biometric scanners
  useBiometricAutoSyncRunner({
    profile,
    lang,
    devices,
    attendanceEvents,
    employees,
    suspended: Boolean(sessionRevokedReason)
  });

  // Real-time Smart Notice watcher for incoming Firestore notifications & remote colleague activities
  const seenRemoteIdsRef = React.useRef<Set<string>>(new Set());
  const remoteWatcherReadyAtRef = React.useRef<number>(0);

  React.useEffect(() => {
    seenRemoteIdsRef.current.clear();
    remoteWatcherReadyAtRef.current = Date.now() + 2600;
  }, [profile?.uid, selectedDepartment]);

  React.useEffect(() => {
    if (!profile || profile.status !== 'ACTIVE') return;
    const isReady = Date.now() >= remoteWatcherReadyAtRef.current;
    const watchEnabled = getSmartNoticeSettingsSnapshot().watchRemoteUpdates;
    const isLo = lang === 'lo';

    const inspectStream = <T extends { id: string; createdBy?: string; createdAt?: string }>(
      prefix: string,
      items: T[],
      category: string,
      buildMessage: (item: T) => string,
      includeOwn = false
    ) => {
      for (const item of items) {
        const key = `${prefix}:${item.id}`;
        if (seenRemoteIdsRef.current.has(key)) continue;
        seenRemoteIdsRef.current.add(key);
        if (!isReady || !watchEnabled) continue;
        if (!includeOwn && item.createdBy === profile.uid) continue;
        dispatchSmartNotice({
          kind: 'incoming',
          category,
          message: buildMessage(item),
          source: 'REMOTE',
          showBanner: true,
          playSound: true
        });
      }
    };

    inspectStream(
      'ntf',
      notifications.filter((n) => !n.isRead),
      'NOTIFICATION',
      (n) => (isLo ? n.titleLo : n.titleEn),
      true
    );
    inspectStream(
      'leave',
      leaveRequests,
      'LEAVE',
      (r) =>
        isLo
          ? `ມີຄຳຮ້ອງລາພັກໃໝ່ (${r.daysRequested} ມື້ · ${r.startDate})`
          : `New leave request (${r.daysRequested}d · ${r.startDate})`
    );
    inspectStream(
      'att',
      attendanceEvents,
      'ATTENDANCE',
      (r) =>
        isLo
          ? `ມີການລົງເວລາໃໝ່ (${r.sourceMethod} · ${r.workDate})`
          : `New attendance check-in (${r.sourceMethod} · ${r.workDate})`
    );
    inspectStream(
      'pr',
      purchaseRequests,
      'PROCUREMENT',
      (r) =>
        isLo
          ? `ມີຄຳຮ້ອງຈັດຊື້ໃໝ່: ${r.prNumber || r.purpose}`
          : `New purchase request: ${r.prNumber || r.purpose}`
    );
    inspectStream(
      'doc',
      documents,
      'DOCUMENTS',
      (r) =>
        isLo
          ? `ມີເອກະສານລົງທະບຽນໃໝ່: ${r.title}`
          : `New document registered: ${r.title}`
    );
    inspectStream(
      'veh',
      vehicleBookings,
      'FLEET',
      (r) =>
        isLo
          ? `ມີການຈອງພາຫະນະໃໝ່: ${r.purpose || r.startDate}`
          : `New vehicle booking: ${r.purpose || r.startDate}`
    );
    inspectStream(
      'kpi',
      kpiEvaluations,
      'KPI',
      (r) =>
        isLo
          ? `ມີການປະເມີນຜົນງານ KPI ໃໝ່ (${r.cycleLabel})`
          : `New KPI evaluation (${r.cycleLabel})`
    );
  }, [
    profile,
    lang,
    notifications,
    leaveRequests,
    attendanceEvents,
    purchaseRequests,
    documents,
    vehicleBookings,
    kpiEvaluations
  ]);

  React.useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      const seq = ++authSeqRef.current;
      if (!fbUser) {
        baselineTokenVersionRef.current = null;
        setSessionRevokedReason(null);
        setUnverifiedUserEmail(null);
        setIdleWarningSeconds(null);
        setProfile(null);
        setAuthError(null);
        clearSmartNoticeFeed();
        setAuthReady(true);
        return;
      }
      const isPhoneVerified =
        Boolean(fbUser.phoneNumber) &&
        fbUser.providerData.some((p) => p.providerId === 'phone');
      if (!fbUser.emailVerified && !isPhoneVerified) {
        baselineTokenVersionRef.current = null;
        setSessionRevokedReason(null);
        setUnverifiedUserEmail(fbUser.email || null);
        setIdleWarningSeconds(null);
        setProfile(null);
        clearSmartNoticeFeed();
        setAuthError(
          i18n.language === 'en'
            ? 'Verified email or verified phone number is required to access LHSE Enterprise System.'
            : 'ຕ້ອງໃຊ້ບັນຊີອີເມວ ຫຼື ເບີໂທລະສັບທີ່ຢືນຢັນແລ້ວ ເພື່ອເຂົ້າໃຊ້ງານລະບົບອົງກອນ.'
        );
        setAuthReady(true);
        return;
      }
      setUnverifiedUserEmail(null);
      try {
        const conn = await testFirestoreConnection();
        if (seq !== authSeqRef.current) return;
        if (!conn.connected) {
          const isEn = i18n.language === 'en';
          const statusMsg =
            conn.status === 'ACCESS_DENIED'
              ? isEn
                ? 'Database access denied by Firestore security rules. Contact your LHSE Super Admin.'
                : 'ລະບົບຄວາມປອດໄພ Firestore ປະຕິເສດການເຂົ້າເຖິງ — ກະລຸນາຕິດຕໍ່ Super Admin.'
              : conn.status === 'NOT_CONFIGURED'
              ? isEn
                ? 'Firebase Firestore database is not configured for this environment.'
                : 'ຍັງບໍ່ໄດ້ຕັ້ງຄ່າຖານຂໍ້ມູນ Firebase Firestore ສຳລັບລະບົບນີ້.'
              : conn.message ||
                (isEn
                  ? 'Firestore database is currently unavailable. Please check your connection and retry.'
                  : 'ບໍ່ສາມາດເຊື່ອມຕໍ່ຖານຂໍ້ມູນ Firestore ໄດ້ໃນຂະນະນີ້ — ກະລຸນາກວດສອບອິນເຕີເນັດແລ້ວລອງໃໝ່.');
          setProfile(null);
          clearSmartNoticeFeed();
          setAuthError(statusMsg);
          setAuthReady(true);
          return;
        }
        const loadedProfile = await ensureUserProfileAndSeedOrg();
        if (seq !== authSeqRef.current) return;
        baselineTokenVersionRef.current = loadedProfile.tokenVersion || 1;
        setSessionRevokedReason(null);
        setLoginSessionNotice(null);
        lastActivityAtRef.current = Date.now();
        idleExpiryTriggeredRef.current = false;
        setProfile(loadedProfile);
        const isCross = ['SUPER_ADMIN', 'HR_ADMIN', 'EXECUTIVE_USER', 'AUDITOR'].includes(loadedProfile.roleTemplate);
        setSelectedDepartment(isCross ? 'ALL' : loadedProfile.departmentId);
        setAuthError(null);

        // Server-side zero-trust session handshake: clears lockout buckets, syncs policy & records AUTH_SESSION_VERIFIED
        void apiFetch<{
          verified?: boolean;
          policy?: { sessionTimeoutMinutes?: number };
        }>('/api/v1/auth/verify-session', loadedProfile, {
          method: 'POST',
          body: JSON.stringify({})
        })
          .then((res) => {
            const timeout = Number(res?.policy?.sessionTimeoutMinutes);
            if (Number.isFinite(timeout) && timeout >= 15 && timeout <= 1440) {
              setServerSessionTimeoutMin(Math.round(timeout));
            }
          })
          .catch(() => {
            // Non-blocking: live Firestore system_settings subscription also governs timeout
          });
      } catch (err) {
        if (seq !== authSeqRef.current) return;
        setProfile(null);
        clearSmartNoticeFeed();
        setAuthError(
          err instanceof Error
            ? err.message
            : i18n.language === 'en'
            ? 'Unable to load enterprise profile'
            : 'ບໍ່ສາມາດໂຫຼດຂໍ້ມູນບັນຊີຜູ້ໃຊ້ໄດ້'
        );
      } finally {
        if (seq === authSeqRef.current) {
          setAuthReady(true);
        }
      }
    });
    return () => unsub();
  }, []);

  // Real-time enforcement: immediately react to admin account suspension, role changes, or token rotation
  React.useEffect(() => {
    if (!profile?.uid) return;
    const unsubUser = onSnapshot(
      doc(db, 'users', profile.uid),
      (snap) => {
        if (!snap.exists()) return;
        const live = snap.data() as UserProfile;
        if (
          baselineTokenVersionRef.current !== null &&
          (live.tokenVersion || 1) !== baselineTokenVersionRef.current
        ) {
          setSessionRevokedReason('TOKEN_ROTATED');
          return;
        }
        setProfile((prev) => {
          if (!prev) return live;
          const isUnassignedEmp =
            live.departmentId === 'UNASSIGNED' && live.roleTemplate === 'EMPLOYEE_USER';
          let clampedModules: MainModuleId[] = isUnassignedEmp
            ? ['hub', 'personal-profile', 'portal']
            : [...live.allowedModules];
          if (!isUnassignedEmp) {
            if (!clampedModules.includes('personal-profile')) {
              clampedModules.push('personal-profile');
            }
            if (
              ['SUPER_ADMIN', 'HR_ADMIN', 'AUDITOR'].includes(live.roleTemplate) &&
              !clampedModules.includes('access-permissions')
            ) {
              clampedModules.push('access-permissions');
            }
          }
          return {
            ...live,
            allowedModules: clampedModules,
            departmentScopes: live.departmentId === 'UNASSIGNED' ? [] : live.departmentScopes
          };
        });
      },
      () => {}
    );
    return () => unsubUser();
  }, [profile?.uid]);

  // Real-time enforcement: immediately block active browser session if revoked in User Access Tracking
  React.useEffect(() => {
    if (!currentSessionId) return;
    const unsubSess = onSnapshot(
      doc(db, 'user_access_logs', currentSessionId),
      (snap) => {
        if (!snap.exists()) return;
        const data = snap.data() as Partial<UserAccessLogRecord>;
        if (data.status === 'REVOKED') {
          setSessionRevokedReason('REVOKED');
        }
      },
      () => {}
    );
    return () => unsubSess();
  }, [currentSessionId]);

  // Automatically update department filter once an onboarding user is assigned a real department
  React.useEffect(() => {
    if (!profile) return;
    if (selectedDepartment === 'UNASSIGNED' && profile.departmentId !== 'UNASSIGNED') {
      const isCross = ['SUPER_ADMIN', 'HR_ADMIN', 'EXECUTIVE_USER', 'AUDITOR'].includes(profile.roleTemplate);
      setSelectedDepartment(isCross ? 'ALL' : profile.departmentId);
    }
  }, [profile?.departmentId, profile?.roleTemplate, selectedDepartment]);

  // Record a single User Access session + immutable Audit Log entry upon verified active sign-in
  React.useEffect(() => {
    if (!profile || profile.status !== 'ACTIVE' || sessionRevokedReason) {
      activeSessionRef.current = null;
      setCurrentSessionId(null);
      return;
    }
    if (activeSessionRef.current?.uid === profile.uid) return;
    let cancelled = false;
    activeSessionRef.current = { uid: profile.uid, sessionId: '' };
    void recordUserAccessLogin(profile, lang)
      .then((sessionId) => {
        if (cancelled) return;
        activeSessionRef.current = { uid: profile.uid, sessionId };
        setCurrentSessionId(sessionId);
        const dev = parseClientDeviceMeta();
        const provider = auth.currentUser?.providerData?.[0]?.providerId || 'firebase';
        void writeAuditLog(
          profile,
          'AUTH_LOGIN_SUCCESS',
          'SESSION',
          sessionId,
          'SUCCESS',
          `${profile.email || profile.uid} signed in via ${provider} (${dev.browser} / ${dev.platform})`
        ).catch(() => {});
      })
      .catch(() => {
        if (!cancelled) {
          activeSessionRef.current = null;
        }
      });
    return () => {
      cancelled = true;
    };
  }, [profile?.uid, profile?.status, sessionRevokedReason]);

  // Enforce live idle session timeout configured in system_settings (SESSION_TIMEOUT_MINUTES)
  const effectiveSessionTimeoutMin = React.useMemo(() => {
    const setting = systemSettings.find((s) => s.key === 'SESSION_TIMEOUT_MINUTES');
    const parsed = Number(setting?.value);
    if (Number.isFinite(parsed) && parsed >= 15 && parsed <= 1440) {
      return Math.round(parsed);
    }
    return serverSessionTimeoutMin;
  }, [systemSettings, serverSessionTimeoutMin]);

  React.useEffect(() => {
    if (!profile || profile.status !== 'ACTIVE' || sessionRevokedReason) {
      setIdleWarningSeconds(null);
      return;
    }
    lastActivityAtRef.current = Date.now();
    idleExpiryTriggeredRef.current = false;

    const markActivity = () => {
      const now = Date.now();
      if (now - lastActivityAtRef.current >= 10_000) {
        lastActivityAtRef.current = now;
      }
      setIdleWarningSeconds((prev) => (prev !== null ? null : prev));
    };

    const events: Array<keyof WindowEventMap> = ['pointerdown', 'keydown', 'touchstart', 'wheel'];
    events.forEach((ev) => window.addEventListener(ev, markActivity, { passive: true }));

    const interval = window.setInterval(() => {
      const timeoutMs = effectiveSessionTimeoutMin * 60_000;
      const remainingMs = timeoutMs - (Date.now() - lastActivityAtRef.current);

      if (remainingMs <= 0) {
        if (idleExpiryTriggeredRef.current) return;
        idleExpiryTriggeredRef.current = true;
        setIdleWarningSeconds(null);
        const activeSessId = activeSessionRef.current?.sessionId;
        void (async () => {
          if (activeSessId) {
            await endUserAccessSession(activeSessId).catch(() => {});
            activeSessionRef.current = null;
            setCurrentSessionId(null);
          }
          await writeAuditLog(
            profile,
            'SESSION_IDLE_TIMEOUT',
            'SESSION',
            activeSessId || profile.uid,
            'SUCCESS',
            `Auto-signed out after ${effectiveSessionTimeoutMin}m inactivity policy`
          ).catch(() => {});
          setLoginSessionNotice('IDLE_TIMEOUT');
          clearAllEnterpriseState();
          await signOut(auth).catch(() => {});
        })();
        return;
      }

      if (remainingMs <= 120_000) {
        setIdleWarningSeconds(Math.max(1, Math.ceil(remainingMs / 1000)));
      } else {
        setIdleWarningSeconds((prev) => (prev !== null ? null : prev));
      }
    }, 5_000);

    return () => {
      events.forEach((ev) => window.removeEventListener(ev, markActivity));
      window.clearInterval(interval);
    };
  }, [profile, sessionRevokedReason, effectiveSessionTimeoutMin]);

  // Immediately clear all sensitive in-memory enterprise data on sign-out, account suspension, or session revocation
  const clearAllEnterpriseState = React.useCallback(() => {
    setUnits([]);
    setOffices([]);
    setPositions([]);
    setRelationships([]);
    setEmployees([]);
    setImportJobs([]);
    setEmploymentContracts([]);
    setTransfers([]);
    setAppointments([]);
    setStatusHistory([]);
    setAttendanceEvents([]);
    setCorrections([]);
    setDevices([]);
    setDeviceSyncLogs([]);
    setGeofences([]);
    setShifts([]);
    setHolidays([]);
    setLeaveTypes([]);
    setLeaveRequests([]);
    setLeaveBalances([]);
    setPayrollPolicies([]);
    setPayrollRecords([]);
    setKpiEvaluations([]);
    setKpiWeightConfigs([]);
    setEmployeeKpiTargets([]);
    setKpiCheckins([]);
    setTrainingEnrollments([]);
    setEmployeeSkills([]);
    setBenefitRequests([]);
    setBusinessTrips([]);
    setDocuments([]);
    setPurchaseRequests([]);
    setDepartmentBudgets([]);
    setSuppliers([]);
    setContracts([]);
    setAssets([]);
    setVehicles([]);
    setVehicleBookings([]);
    setNotifications([]);
    setUsers([]);
    setAuditLogs([]);
    setIntegrationEvents([]);
    setSystemSettings([]);
    setUserAccessLogs([]);
    setAccessPermissions([]);
    setEmployeeCredentials([]);
    setPersonalProfiles([]);
    setDeptHeadcounts({});
    setFocusedRegistryTarget(null);
    setGlobalSearch('');
    clearSmartNoticeFeed();
  }, []);

  // Real-time permission-scoped Firestore subscriptions
  React.useEffect(() => {
    if (!profile || profile.status !== 'ACTIVE' || sessionRevokedReason) {
      clearAllEnterpriseState();
      return;
    }

    // V3.2 UNASSIGNED onboarding isolation: never load organizational directories or department records before admin assignment
    if (profile.departmentId === 'UNASSIGNED' && profile.roleTemplate === 'EMPLOYEE_USER') {
      clearAllEnterpriseState();
      const unsubOwnNotif = subscribeScopedCollection<NotificationRecord>(
        'notifications',
        [where('recipientUid', '==', profile.uid)],
        setNotifications
      );
      return () => {
        unsubOwnNotif();
      };
    }

    const orgScope = [where('organizationId', '==', 'LHSE')];
    const deptScope = buildDeptConstraints(profile, selectedDepartment);
    const isSuper = profile.roleTemplate === 'SUPER_ADMIN';
    const isHr = isSuper || profile.roleTemplate === 'HR_ADMIN';
    const isCross = isHr || ['EXECUTIVE_USER', 'AUDITOR'].includes(profile.roleTemplate);
    const isPayrollAuth = isSuper || ['PAYROLL_ADMIN', 'FINANCE_REVIEWER'].includes(profile.roleTemplate);

    const unsubs: Array<() => void> = [
      subscribeScopedCollection<OrganizationalUnit>('organizational_units', orgScope, (rows) =>
        setUnits(rows.map((u) => ({ ...u, code: formatDepartmentCode(u.code) })))
      ),
      subscribeScopedCollection<OfficeRecord>('offices', orgScope, setOffices),
      subscribeScopedCollection<JobPosition>('job_positions', orgScope, setPositions),
      subscribeScopedCollection<ReportingRelationship>('reporting_relationships', orgScope, setRelationships),
      subscribeScopedCollection<AttendanceDeviceRecord>('devices', orgScope, setDevices),
      subscribeScopedCollection<GeofenceRecord>('geofences', orgScope, setGeofences),
      subscribeScopedCollection<ShiftTemplateRecord>('shift_templates', orgScope, setShifts),
      subscribeScopedCollection<HolidayRecord>('holidays', orgScope, setHolidays),
      subscribeScopedCollection<LeaveTypeRecord>('leave_types', orgScope, setLeaveTypes),
      subscribeScopedCollection<PayrollPolicyRecord>('payroll_policies', orgScope, setPayrollPolicies),
      subscribeScopedCollection<KpiWeightConfigRecord>('kpi_weight_configs', orgScope, setKpiWeightConfigs),
      subscribeScopedCollection<SupplierRecord>('suppliers', orgScope, setSuppliers),
      subscribeScopedCollection<VehicleRecord>('vehicles', orgScope, setVehicles),
      subscribeScopedCollection<SystemSettingRecord>('system_settings', orgScope, setSystemSettings),
      subscribeScopedCollection<NotificationRecord>('notifications', [where('recipientUid', '==', profile.uid)], setNotifications),

      // Employees scoped strictly by role & department
      subscribeScopedCollection<EmployeeRecord>(
        'employees',
        isCross
          ? selectedDepartment === 'ALL'
            ? orgScope
            : [where('departmentId', '==', selectedDepartment)]
          : profile.roleTemplate === 'DEPARTMENT_ADMIN'
          ? [where('departmentId', '==', profile.departmentId)]
          : [where('linkedUserId', '==', profile.uid)],
        setEmployees
      ),

      // Employee personal profile extensions (strictly scoped by owner/department/role & bounded)
      subscribeScopedCollection<EmployeePersonalProfileRecord>(
        'employee_personal_profiles',
        isCross
          ? selectedDepartment === 'ALL'
            ? [where('organizationId', '==', 'LHSE'), limit(200)]
            : [where('departmentId', '==', selectedDepartment), limit(200)]
          : profile.roleTemplate === 'DEPARTMENT_ADMIN'
          ? [where('departmentId', '==', profile.departmentId), limit(200)]
          : [where('linkedUserId', '==', profile.uid), limit(10)],
        setPersonalProfiles,
        () => setPersonalProfiles([])
      ),

      subscribeScopedCollection<EmploymentContract>(
        'employment_contracts',
        isHr ? orgScope : [where('createdBy', '==', profile.uid)],
        setEmploymentContracts
      ),
      subscribeScopedCollection<EmployeeTransfer>('employee_transfers', deptScope, setTransfers),
      subscribeScopedCollection<EmployeeAppointment>('employee_appointments', deptScope, setAppointments),
      subscribeScopedCollection<EmployeeStatusHistory>('employee_status_history', deptScope, setStatusHistory),
      subscribeScopedCollection<AttendanceEventRecord>('attendance_events', deptScope, setAttendanceEvents),
      subscribeScopedCollection<AttendanceCorrectionRecord>('attendance_corrections', deptScope, setCorrections),
      subscribeScopedCollection<DeviceSyncLogRecord>('device_sync_logs', deptScope, setDeviceSyncLogs),
      subscribeScopedCollection<LeaveRequestRecord>('leave_requests', deptScope, setLeaveRequests),
      subscribeScopedCollection<LeaveBalanceRecord>('leave_balances', deptScope, setLeaveBalances),

      subscribeScopedCollection<PayrollRecordItem>(
        'payroll_records',
        isPayrollAuth ? orgScope : [where('linkedUserId', '==', profile.uid)],
        setPayrollRecords
      ),
      subscribeScopedCollection<KpiEvaluationRecord>(
        'kpi_evaluations',
        isCross
          ? orgScope
          : profile.category === 'ADMIN'
          ? [where('departmentId', '==', profile.departmentId)]
          : [where('linkedUserId', '==', profile.uid)],
        setKpiEvaluations
      ),
      subscribeScopedCollection<EmployeeKpiTargetRecord>(
        'employee_kpi_targets',
        isCross
          ? selectedDepartment === 'ALL'
            ? orgScope
            : [where('departmentId', '==', selectedDepartment)]
          : profile.category === 'ADMIN'
          ? [where('departmentId', '==', profile.departmentId)]
          : [where('linkedUserId', '==', profile.uid)],
        setEmployeeKpiTargets
      ),
      subscribeScopedCollection<KpiProgressCheckinRecord>(
        'kpi_checkins',
        isCross
          ? selectedDepartment === 'ALL'
            ? orgScope
            : [where('departmentId', '==', selectedDepartment)]
          : profile.category === 'ADMIN'
          ? [where('departmentId', '==', profile.departmentId)]
          : [where('linkedUserId', '==', profile.uid)],
        setKpiCheckins
      ),
      subscribeScopedCollection<TrainingEnrollmentRecord>('training_enrollments', deptScope, setTrainingEnrollments),
      subscribeScopedCollection<EmployeeSkillRecord>(
        'employee_skills',
        isCross
          ? selectedDepartment === 'ALL'
            ? orgScope
            : [where('departmentId', '==', selectedDepartment)]
          : profile.category === 'ADMIN'
          ? [where('departmentId', '==', profile.departmentId)]
          : [where('linkedUserId', '==', profile.uid)],
        setEmployeeSkills
      ),
      subscribeScopedCollection<BenefitRequestRecord>('benefit_requests', deptScope, setBenefitRequests),
      subscribeScopedCollection<BusinessTripRecord>('business_trips', deptScope, setBusinessTrips),

      subscribeScopedCollection<DocumentRecord>(
        'documents',
        isCross || profile.roleTemplate === 'DOCUMENT_ADMIN'
          ? orgScope
          : profile.category === 'ADMIN'
          ? [where('departmentId', '==', profile.departmentId)]
          : [where('createdBy', '==', profile.uid)],
        setDocuments
      ),
      subscribeScopedCollection<PurchaseRequestRecord>(
        'purchase_requests',
        isCross || ['PROCUREMENT_ADMIN', 'FINANCE_REVIEWER'].includes(profile.roleTemplate) ? orgScope : deptScope,
        setPurchaseRequests
      ),
      subscribeScopedCollection<DepartmentBudgetRecord>(
        'department_budgets',
        isCross || ['FINANCE_REVIEWER', 'PAYROLL_ADMIN', 'PROCUREMENT_ADMIN'].includes(profile.roleTemplate)
          ? orgScope
          : deptScope,
        setDepartmentBudgets
      ),
      subscribeScopedCollection<ContractRecord>(
        'contracts',
        isCross || profile.roleTemplate === 'CONTRACT_ADMIN' ? orgScope : deptScope,
        setContracts
      ),
      subscribeScopedCollection<AssetRecord>(
        'assets',
        isCross || profile.roleTemplate === 'ASSET_ADMIN' ? orgScope : deptScope,
        setAssets
      ),
      subscribeScopedCollection<VehicleBookingRecord>(
        'vehicle_bookings',
        isCross || profile.roleTemplate === 'FLEET_ADMIN' ? orgScope : deptScope,
        setVehicleBookings
      )
    ];

    if (isHr) {
      unsubs.push(subscribeScopedCollection<ImportJobRecord>('import_jobs', orgScope, setImportJobs));
      unsubs.push(subscribeScopedCollection<UserProfile>('users', orgScope, setUsers));
      unsubs.push(
        subscribeScopedCollection<EmployeeCredentialRecord>(
          'employee_credentials',
          orgScope,
          setEmployeeCredentials,
          () => setEmployeeCredentials([])
        )
      );
    } else {
      unsubs.push(subscribeScopedCollection<UserProfile>('users', [where('uid', '==', profile.uid)], setUsers));
      setEmployeeCredentials([]);
    }

    if (isHr || profile.roleTemplate === 'AUDITOR') {
      unsubs.push(subscribeScopedCollection<AuditLogRecord>('audit_logs', orgScope, setAuditLogs));
      unsubs.push(
        subscribeScopedCollection<UserAccessLogRecord>(
          'user_access_logs',
          [where('organizationId', '==', 'LHSE'), limit(100)],
          setUserAccessLogs
        )
      );
      unsubs.push(
        subscribeScopedCollection<EmployeeAccessPermissionRecord>(
          'employee_access_permissions',
          orgScope,
          setAccessPermissions
        )
      );
    } else {
      unsubs.push(
        subscribeScopedCollection<UserAccessLogRecord>(
          'user_access_logs',
          [where('actorUid', '==', profile.uid), limit(50)],
          setUserAccessLogs
        )
      );
      if (profile.roleTemplate === 'DEPARTMENT_ADMIN') {
        unsubs.push(
          subscribeScopedCollection<EmployeeAccessPermissionRecord>(
            'employee_access_permissions',
            [where('departmentId', '==', profile.departmentId)],
            setAccessPermissions
          )
        );
      } else {
        unsubs.push(
          subscribeScopedCollection<EmployeeAccessPermissionRecord>(
            'employee_access_permissions',
            [where('linkedUserId', '==', profile.uid)],
            setAccessPermissions
          )
        );
      }
    }

    if (isHr || profile.category === 'ADMIN') {
      unsubs.push(subscribeScopedCollection<IntegrationEventRecord>('integration_events', orgScope, setIntegrationEvents));
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [profile, selectedDepartment]);

  const toggleLanguage = () => {
    const next: LanguageCode = lang === 'lo' ? 'en' : 'lo';
    setLang(next);
    void i18n.changeLanguage(next);
  };

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  };

  const handleNavigate = (mod: MainModuleId, sub?: HrmSubmoduleId) => {
    setActiveModule(mod);
    if (sub) setActiveHrmSub(sub);
  };

  const handleOpenEmployeeRegistry = (employeeId?: string, employeeCode?: string) => {
    setFocusedRegistryTarget({ employeeId, employeeCode, nonce: Date.now() });
    setActiveModule('hrm');
    setActiveHrmSub('employees');
  };

  const handleSignOut = async (notice: LoginSessionNotice = null) => {
    const activeSessId = activeSessionRef.current?.sessionId;
    if (activeSessId) {
      await endUserAccessSession(activeSessId).catch(() => {});
      activeSessionRef.current = null;
      setCurrentSessionId(null);
    }
    if (profile) {
      await writeAuditLog(profile, 'AUTH_SIGNOUT', 'SESSION', profile.uid, 'SUCCESS', profile.email).catch(() => {});
    }
    setIdleWarningSeconds(null);
    if (notice) {
      setLoginSessionNotice(notice);
    }
    clearAllEnterpriseState();
    await signOut(auth);
  };

  const handleExtendSession = async () => {
    lastActivityAtRef.current = Date.now();
    setIdleWarningSeconds(null);
    try {
      await auth.currentUser?.getIdToken(true);
    } catch {
      // ignore refresh errors; next API call will re-validate
    }
  };

  const handleResendVerificationEmail = async () => {
    const user = auth.currentUser;
    if (!user) return;
    await sendEmailVerification(user);
  };

  const handleSignOutUnverified = async () => {
    setUnverifiedUserEmail(null);
    setAuthError(null);
    await signOut(auth);
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F3F6FA] dark:bg-slate-950 p-8 max-w-4xl mx-auto">
        <LoadingSkeleton rows={6} />
      </div>
    );
  }

  if (!profile) {
    return (
      <LoginPage
        lang={lang}
        onToggleLang={toggleLanguage}
        theme={theme}
        onToggleTheme={toggleTheme}
        errorMsg={authError}
        sessionNotice={loginSessionNotice}
        unverifiedUserEmail={unverifiedUserEmail}
        onResendVerification={unverifiedUserEmail ? handleResendVerificationEmail : undefined}
        onSignOutUnverified={unverifiedUserEmail ? handleSignOutUnverified : undefined}
      />
    );
  }

  if (sessionRevokedReason) {
    return (
      <div className="min-h-screen bg-[#F3F6FA] dark:bg-slate-950 flex items-center justify-center p-6">
        <div className="max-w-md w-full space-y-4">
          <ErrorState
            title={
              sessionRevokedReason === 'TOKEN_ROTATED'
                ? lang === 'lo'
                  ? 'ກະລຸນາເຂົ້າສູ່ລະບົບໃໝ່ (Token ຖືກຣີເຊັດ)'
                  : 'Re-Authentication Required'
                : lang === 'lo'
                ? 'Session ຖືກຍົກເລີກໂດຍຜູ້ດູແລລະບົບ'
                : 'Session Revoked by Administrator'
            }
            message={
              sessionRevokedReason === 'TOKEN_ROTATED'
                ? lang === 'lo'
                  ? 'ຜູ້ດູແລລະບົບໄດ້ຣີເຊັດ Token ຄວາມປອດໄພສຳລັບບັນຊີຂອງທ່ານ. ກະລຸນາອອກຈາກລະບົບ ແລະ ເຂົ້າສູ່ລະບົບໃໝ່.'
                  : 'An administrator rotated the security token for your account. Please sign out and sign in again.'
                : lang === 'lo'
                ? 'Session ນີ້ຖືກຍົກເລີກຈາກໜ້າຕິດຕາມຜູ້ເຂົ້າໃຊ້ລະບົບ. ກະລຸນາອອກຈາກລະບົບ ແລະ ເຂົ້າໃໝ່.'
                : 'Your active session was revoked by a system administrator. Please sign out and sign in again.'
            }
          />
          <Button
            variant="outline"
            onClick={() => void handleSignOut(sessionRevokedReason === 'TOKEN_ROTATED' ? 'TOKEN_ROTATED' : 'REVOKED')}
          >
            {t('auth.signOut')}
          </Button>
        </div>
      </div>
    );
  }

  if (profile.status === 'DISABLED' || profile.status === 'SUSPENDED' || profile.status === 'INVITED') {
    return (
      <div className="min-h-screen bg-[#F3F6FA] dark:bg-slate-950 flex items-center justify-center p-6">
        <div className="max-w-md w-full space-y-4">
          <ErrorState
            title={
              profile.status === 'SUSPENDED'
                ? lang === 'lo'
                  ? 'ບັນຊີຖືກພັກການໃຊ້ງານຊົ່ວຄາວ'
                  : 'Account Suspended'
                : profile.status === 'INVITED'
                ? lang === 'lo'
                  ? 'ບັນຊີລໍຖ້າການເປີດໃຊ້ງານຈາກຜູ້ດູແລ'
                  : 'Account Pending Activation'
                : lang === 'lo'
                ? 'ບັນຊີຖືກລະງັບການໃຊ້ງານ'
                : 'Account Disabled'
            }
            message={t('auth.disabledNotice')}
          />
          <Button variant="outline" onClick={() => void handleSignOut(null)}>
            {t('auth.signOut')}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <>
      {gmpQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm flex items-center justify-center gap-3">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
          <button
            type="button"
            onClick={() => setGmpQuotaExceeded(false)}
            className="text-xs font-semibold text-amber-900 hover:text-amber-950 underline shrink-0 cursor-pointer"
          >
            {lang === 'lo' ? 'ປິດ' : 'Dismiss'}
          </button>
        </div>
      )}
      <AppShell
      profile={profile}
      units={units}
      activeModule={activeModule}
      activeHrmSub={activeHrmSub}
      onNavigate={handleNavigate}
      selectedDepartment={selectedDepartment}
      onDepartmentChange={setSelectedDepartment}
      departmentHeadcounts={deptHeadcounts}
      globalSearch={globalSearch}
      onGlobalSearchChange={setGlobalSearch}
      lang={lang}
      onToggleLang={toggleLanguage}
      theme={theme}
      onToggleTheme={toggleTheme}
      notifications={notifications}
      onMarkNotificationRead={(id) => void updateScopedDoc('notifications', id, { isRead: true })}
      onSignOut={() => void handleSignOut(null)}
    >
      {profile.departmentId === 'UNASSIGNED' && (
        <div className="mb-4 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 px-4 py-3 text-xs text-amber-900 dark:text-amber-100 flex flex-wrap items-center justify-between gap-2">
          <div>
            <strong className="font-semibold">
              {lang === 'lo'
                ? 'ບັນຊີພະນັກງານໃໝ່ (ໂໝດອ່ານຢ່າງດຽວ)'
                : 'New Employee Onboarding (Read-Only Mode)'}
            </strong>{' '}
            <span>
              {lang === 'lo'
                ? '— ກະລຸນາລໍຖ້າຜູ້ດູແລລະບົບຈັດສັນພະແນກໃຫ້ບັນຊີຂອງທ່ານ ກ່ອນຈະສາມາດສົ່ງຄຳຮ້ອງ ຫຼື ແກ້ໄຂຂໍ້ມູນໄດ້.'
                : '— Awaiting administrator department assignment before submitting requests or modifying records.'}
            </span>
          </div>
          <span className="font-mono-tabular text-[11px] font-semibold px-2 py-0.5 rounded bg-amber-200/70 dark:bg-amber-900/70">
            DEPT: UNASSIGNED · READ-ONLY
          </span>
        </div>
      )}
      <Suspense fallback={<LoadingSkeleton rows={6} />}>
        {activeModule === 'hub' && (
          <UnifiedModuleHub
            profile={profile}
            lang={lang}
            selectedDepartment={selectedDepartment}
            globalSearch={globalSearch}
            onNavigate={handleNavigate}
            units={units}
            offices={offices}
            positions={positions}
            employees={employees}
            employmentContracts={employmentContracts}
            transfers={transfers}
            appointments={appointments}
            attendanceEvents={attendanceEvents}
            devices={devices}
            shifts={shifts}
            holidays={holidays}
            leaveRequests={leaveRequests}
            payrollRecords={payrollRecords}
            kpiEvaluations={kpiEvaluations}
            trainingEnrollments={trainingEnrollments}
            benefitRequests={benefitRequests}
            businessTrips={businessTrips}
            documents={documents}
            purchaseRequests={purchaseRequests}
            suppliers={suppliers}
            contracts={contracts}
            assets={assets}
            vehicles={vehicles}
            vehicleBookings={vehicleBookings}
            importJobs={importJobs}
            users={users}
            auditLogs={auditLogs}
            systemSettings={systemSettings}
            userAccessLogs={userAccessLogs}
            personalProfiles={personalProfiles}
            accessPermissions={accessPermissions}
          />
        )}

        {activeModule === 'dashboard' && (
          <ExecutiveDashboard
            profile={profile}
            lang={lang}
            units={units}
            offices={offices}
            employees={employees}
            attendanceEvents={attendanceEvents}
            holidays={holidays}
            devices={devices}
            deviceSyncLogs={deviceSyncLogs}
            leaveTypes={leaveTypes}
            leaveRequests={leaveRequests}
            leaveBalances={leaveBalances}
            payrollRecords={payrollRecords}
            documents={documents}
            purchaseRequests={purchaseRequests}
            contracts={contracts}
            assets={assets}
            vehicles={vehicles}
            vehicleBookings={vehicleBookings}
            departmentBudgets={departmentBudgets}
            businessTrips={businessTrips}
            trainingEnrollments={trainingEnrollments}
            benefitRequests={benefitRequests}
            kpiEvaluations={kpiEvaluations}
            selectedDepartment={selectedDepartment}
            onOpenAttendanceMonitor={() => handleNavigate('hrm', 'attendance')}
          />
        )}

        {activeModule === 'hrm' && (
          <HrmModule
            subRoute={activeHrmSub}
            onNavigateHrm={(sub) => setActiveHrmSub(sub)}
            onNavigate={handleNavigate}
            initialRegistryFocus={focusedRegistryTarget}
            profile={profile}
            lang={lang}
            selectedDepartment={selectedDepartment}
            units={units}
            offices={offices}
            positions={positions}
            relationships={relationships}
            employees={employees}
            personalProfiles={personalProfiles}
            importJobs={importJobs}
            employmentContracts={employmentContracts}
            transfers={transfers}
            appointments={appointments}
            statusHistory={statusHistory}
            attendanceEvents={attendanceEvents}
            corrections={corrections}
            devices={devices}
            deviceSyncLogs={deviceSyncLogs}
            geofences={geofences}
            shifts={shifts}
            holidays={holidays}
            leaveTypes={leaveTypes}
            leaveRequests={leaveRequests}
            leaveBalances={leaveBalances}
            payrollPolicies={payrollPolicies}
            payrollRecords={payrollRecords}
            kpiEvaluations={kpiEvaluations}
            kpiWeightConfigs={kpiWeightConfigs}
            employeeKpiTargets={employeeKpiTargets}
            kpiCheckins={kpiCheckins}
            trainingEnrollments={trainingEnrollments}
            employeeSkills={employeeSkills}
            benefitRequests={benefitRequests}
            businessTrips={businessTrips}
          />
        )}

        {(activeModule === 'documents' ||
          activeModule === 'procurement' ||
          activeModule === 'contracts' ||
          activeModule === 'assets' ||
          activeModule === 'fleet') && (
          <OpsModules
            activeModule={activeModule}
            profile={profile}
            lang={lang}
            units={units}
            employees={employees}
            documents={documents}
            purchaseRequests={purchaseRequests}
            suppliers={suppliers}
            contracts={contracts}
            assets={assets}
            vehicles={vehicles}
            vehicleBookings={vehicleBookings}
            selectedDepartment={selectedDepartment}
          />
        )}

        {activeModule === 'imports' && (
          <DataImportCenter
            profile={profile}
            lang={lang}
            existingEmployees={employees}
            importJobs={importJobs}
            selectedDepartment={selectedDepartment}
          />
        )}

        {activeModule === 'reports' && (
          <ReportsModule
            profile={profile}
            lang={lang}
            selectedDepartment={selectedDepartment}
            units={units}
            employees={employees}
            attendanceEvents={attendanceEvents}
            leaveRequests={leaveRequests}
            payrollRecords={payrollRecords}
            kpiEvaluations={kpiEvaluations}
            documents={documents}
            purchaseRequests={purchaseRequests}
            contracts={contracts}
            assets={assets}
            vehicles={vehicles}
            departmentBudgets={departmentBudgets}
            businessTrips={businessTrips}
            trainingEnrollments={trainingEnrollments}
            benefitRequests={benefitRequests}
          />
        )}

        {activeModule === 'admin' && (
          <SystemAdminModule
            profile={profile}
            lang={lang}
            units={units}
            users={users}
            employees={employees}
            employmentContracts={employmentContracts}
            personalProfiles={personalProfiles}
            accessPermissions={accessPermissions}
            employeeCredentials={employeeCredentials}
            auditLogs={auditLogs}
            integrationEvents={integrationEvents}
            systemSettings={systemSettings}
            selectedDepartment={selectedDepartment}
          />
        )}

        {activeModule === 'audit' && (
          <AuditLogModule
            profile={profile}
            lang={lang}
            units={units}
            auditLogs={auditLogs}
            selectedDepartment={selectedDepartment}
          />
        )}

        {activeModule === 'access-permissions' && (
          <AccessPermissionsModule
            profile={profile}
            lang={lang}
            selectedDepartment={selectedDepartment}
            units={units}
            positions={positions}
            relationships={relationships}
            employees={employees}
            users={users}
            accessPermissions={accessPermissions}
            leaveRequests={leaveRequests}
            leaveTypes={leaveTypes}
            leaveBalances={leaveBalances}
            transfers={transfers}
            businessTrips={businessTrips}
            kpiCheckins={kpiCheckins}
            onNavigate={(mod) => setActiveModule(mod)}
          />
        )}

        {activeModule === 'user-access' && (
          <UserAccessTrackingModule
            profile={profile}
            lang={lang}
            units={units}
            users={users}
            userAccessLogs={userAccessLogs}
            auditLogs={auditLogs}
            selectedDepartment={selectedDepartment}
            currentSessionId={currentSessionId}
          />
        )}

        {activeModule === 'security-system' && (
          <SecuritySystemModule
            profile={profile}
            lang={lang}
            users={users}
            auditLogs={auditLogs}
            systemSettings={systemSettings}
          />
        )}

        {activeModule === 'system-settings' && (
          <SystemSettingsModule
            profile={profile}
            lang={lang}
            offices={offices}
            geofences={geofences}
            systemSettings={systemSettings}
          />
        )}

        {(activeModule === 'approvals' || activeModule === 'portal') && (
          <UnifiedPortalAndInbox
            mode={activeModule}
            profile={profile}
            lang={lang}
            selectedDepartment={selectedDepartment}
            onNavigate={(m) => setActiveModule(m)}
            units={units}
            relationships={relationships}
            employees={employees}
            transfers={transfers}
            leaveRequests={leaveRequests}
            leaveTypes={leaveTypes}
            leaveBalances={leaveBalances}
            holidays={holidays}
            payrollRecords={payrollRecords}
            kpiEvaluations={kpiEvaluations}
            employeeKpiTargets={employeeKpiTargets}
            kpiCheckins={kpiCheckins}
            businessTrips={businessTrips}
            documents={documents}
            purchaseRequests={purchaseRequests}
            contracts={contracts}
            assets={assets}
            vehicleBookings={vehicleBookings}
            attendanceEvents={attendanceEvents}
          />
        )}

        {activeModule === 'personal-profile' && (
          <EmployeePersonalProfileModule
            profile={profile}
            lang={lang}
            selectedDepartment={selectedDepartment}
            onNavigate={handleNavigate}
            onOpenEmployeeRegistry={handleOpenEmployeeRegistry}
            units={units}
            offices={offices}
            positions={positions}
            employees={employees}
            personalProfiles={personalProfiles}
            employmentContracts={employmentContracts}
            transfers={transfers}
            appointments={appointments}
            statusHistory={statusHistory}
            employeeSkills={employeeSkills}
            trainingEnrollments={trainingEnrollments}
            leaveTypes={leaveTypes}
            leaveBalances={leaveBalances}
            leaveRequests={leaveRequests}
            kpiEvaluations={kpiEvaluations}
            employeeKpiTargets={employeeKpiTargets}
            attendanceEvents={attendanceEvents}
          />
        )}
      </Suspense>
      </AppShell>

      <Modal
        open={idleWarningSeconds !== null}
        title={
          lang === 'lo'
            ? 'ແຈ້ງເຕືອນ Session ກຳລັງຈະໝົດອາຍຸ'
            : 'Session Expiring Due to Inactivity'
        }
        onClose={() => void handleExtendSession()}
      >
        <div className="space-y-4 text-sm text-slate-700 dark:text-slate-300">
          <p>
            {lang === 'lo'
              ? `ລະບົບຈະອອກຈາກການເຊື່ອມຕໍ່ອັດຕະໂນມັດຕາມນະໂຍບາຍຄວາມປອດໄພ (${effectiveSessionTimeoutMin} ນາທີ) ຫາກບໍ່ມີການເຄື່ອນໄຫວ.`
              : `Your session will automatically sign out under LHSE inactivity policy (${effectiveSessionTimeoutMin} min) to protect enterprise data.`}
          </p>
          <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 flex items-center justify-between text-xs font-semibold text-amber-900 dark:text-amber-200">
            <span>{lang === 'lo' ? 'ເວລາຄົງເຫຼືອ:' : 'Time remaining:'}</span>
            <span className="font-mono-tabular text-base">
              {idleWarningSeconds !== null
                ? `${String(Math.floor(idleWarningSeconds / 60)).padStart(2, '0')}:${String(
                    idleWarningSeconds % 60
                  ).padStart(2, '0')}`
                : '00:00'}
            </span>
          </div>
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => void handleSignOut('IDLE_TIMEOUT')}>
              {t('auth.signOut')}
            </Button>
            <Button variant="primary" size="sm" onClick={() => void handleExtendSession()}>
              {lang === 'lo' ? 'ສືບຕໍ່ການໃຊ້ງານ' : 'Continue Session'}
            </Button>
          </div>
        </div>
      </Modal>
    </>
  );
}
