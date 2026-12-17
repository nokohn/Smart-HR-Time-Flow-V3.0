import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  Activity,
  Ban,
  CheckCircle2,
  Clock,
  Download,
  Laptop,
  ShieldAlert,
  Smartphone,
  Tablet,
  Users
} from 'lucide-react';
import {
  Button,
  ConfirmationDialog,
  DataTable,
  ErrorState,
  FilterPanel,
  KpiCard,
  ModuleBanner,
  SearchBox,
  Select,
  StatusBadge,
  Tabs,
  type ColumnDef
} from '../../components/ui';
import {
  ModuleBarChartCard,
  ModulePieChartCard,
  aggregateCounts
} from '../../components/charts/ModuleAnalyticsSection';
import { useToast } from '../../hooks/useToast';
import {
  exportRowsToCsv,
  formatDepartmentCode,
  formatVientianeDate,
  formatVientianeDateTime,
  updateScopedDoc,
  writeAuditLog
} from '../../services/firestoreService';
import { translateRole, translateStatus } from '../../utils/laoLabels';
import { filterRecordsByDepartment } from '../../utils/departmentScope';
import type {
  AuditLogRecord,
  LanguageCode,
  OrganizationalUnit,
  UserAccessLogRecord,
  UserProfile
} from '../../types/enterprise';

interface UserDirectorySummaryRow {
  uid: string;
  displayName: string;
  email: string;
  departmentId: string;
  roleTemplate: UserProfile['roleTemplate'];
  status: UserProfile['status'];
  mfaEnforced: boolean;
  tokenVersion: number;
  totalSessions: number;
  activeSessions: number;
  lastLoginAt: string;
  lastDevice: string;
}

export const UserAccessTrackingModule: React.FC<{
  profile: UserProfile;
  lang: LanguageCode;
  units: OrganizationalUnit[];
  users: UserProfile[];
  userAccessLogs: UserAccessLogRecord[];
  auditLogs: AuditLogRecord[];
  selectedDepartment: string;
  currentSessionId: string | null;
}> = ({
  profile,
  lang,
  units,
  users,
  userAccessLogs,
  auditLogs,
  selectedDepartment,
  currentSessionId
}) => {
  const { t } = useTranslation();
  const { pushToast } = useToast();
  const isLo = lang === 'lo';

  const canViewModule = ['SUPER_ADMIN', 'HR_ADMIN', 'AUDITOR'].includes(profile.roleTemplate);
  const isSuper = profile.roleTemplate === 'SUPER_ADMIN';

  const [tab, setTab] = React.useState<'sessions' | 'directory' | 'auth-trail'>('sessions');
  const [search, setSearch] = React.useState('');
  const [deptFilter, setDeptFilter] = React.useState<string>('ALL');
  const [statusFilter, setStatusFilter] = React.useState<'ALL' | 'ACTIVE' | 'ENDED' | 'REVOKED'>('ALL');
  const [revokeTarget, setRevokeTarget] = React.useState<UserAccessLogRecord | null>(null);
  const [revoking, setRevoking] = React.useState(false);

  const effectiveDept = deptFilter !== 'ALL' ? deptFilter : selectedDepartment;
  const todayVte = React.useMemo(() => formatVientianeDate(new Date().toISOString()), []);

  const scopedSessions = React.useMemo(() => {
    const base = filterRecordsByDepartment(userAccessLogs, effectiveDept);
    const q = search.trim().toLowerCase();
    return [...base]
      .sort((a, b) => (b.loginAt || b.createdAt || '').localeCompare(a.loginAt || a.createdAt || ''))
      .filter((s) => {
        if (statusFilter !== 'ALL' && s.status !== statusFilter) return false;
        if (!q) return true;
        const hay = [
          s.displayName,
          s.actorEmail,
          s.actorUid,
          s.roleTemplate,
          s.departmentId,
          formatDepartmentCode(s.departmentId),
          s.browser,
          s.platform,
          s.deviceType,
          s.status
        ]
          .join(' ')
          .toLowerCase();
        return hay.includes(q);
      });
  }, [userAccessLogs, effectiveDept, statusFilter, search]);

  const scopedUsers = React.useMemo(
    () => filterRecordsByDepartment(users, effectiveDept),
    [users, effectiveDept]
  );

  const directoryRows = React.useMemo<UserDirectorySummaryRow[]>(() => {
    const q = search.trim().toLowerCase();
    return scopedUsers
      .map((u) => {
        const userSessions = userAccessLogs
          .filter((s) => s.actorUid === u.uid)
          .sort((a, b) => (b.loginAt || b.createdAt).localeCompare(a.loginAt || a.createdAt));
        const latest = userSessions[0];
        return {
          uid: u.uid,
          displayName: u.displayName,
          email: u.email,
          departmentId: u.departmentId,
          roleTemplate: u.roleTemplate,
          status: u.status,
          mfaEnforced: Boolean(u.mfaEnforced),
          tokenVersion: u.tokenVersion || 1,
          totalSessions: userSessions.length,
          activeSessions: userSessions.filter((s) => s.status === 'ACTIVE').length,
          lastLoginAt: latest?.loginAt || latest?.createdAt || '',
          lastDevice: latest ? `${latest.browser} · ${latest.platform}` : '—'
        };
      })
      .filter((row) => {
        if (!q) return true;
        const hay = `${row.displayName} ${row.email} ${row.departmentId} ${row.roleTemplate} ${row.lastDevice}`.toLowerCase();
        return hay.includes(q);
      })
      .sort((a, b) => (b.lastLoginAt || '').localeCompare(a.lastLoginAt || ''));
  }, [scopedUsers, userAccessLogs, search]);

  const authTrailLogs = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return filterRecordsByDepartment(auditLogs, effectiveDept)
      .filter((log) => {
        const act = (log.action || '').toUpperCase();
        const res = (log.resourceType || '').toUpperCase();
        return (
          act.startsWith('AUTH_') ||
          act.includes('SESSION') ||
          act.startsWith('USER_') ||
          res === 'SESSION' ||
          res === 'USER' ||
          res === 'USER_ACCESS_LOG'
        );
      })
      .filter((log) => {
        if (!q) return true;
        const hay = `${log.actorEmail || ''} ${log.actorUid} ${log.action} ${log.resourceType} ${log.summary || ''}`.toLowerCase();
        return hay.includes(q);
      })
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  }, [auditLogs, effectiveDept, search]);

  if (!canViewModule) {
    return (
      <ErrorState
        title={isLo ? 'ບໍ່ມີສິດເຂົ້າເຖິງໂມດູນຕິດຕາມຜູ້ເຂົ້າໃຊ້ລະບົບ' : 'Access Restricted'}
        message={
          isLo
            ? 'ສະເພາະຜູ້ດູແລລະບົບສູງສຸດ, ຜູ້ດູແລຊັບພະຍາກອນມະນຸດ ຫຼື ຜູ້ກວດສອບພາຍໃນເທົ່ານັ້ນທີ່ສາມາດຕິດຕາມປະຫວັດການເຂົ້າໃຊ້ລະບົບໄດ້.'
            : 'Only SUPER_ADMIN, HR_ADMIN, or AUDITOR can inspect system user access sessions.'
        }
      />
    );
  }

  const activeSessionCount = scopedSessions.filter((s) => s.status === 'ACTIVE').length;
  const todaySignInsCount = scopedSessions.filter((s) => {
    const d = s.loginAt || s.createdAt;
    if (!d) return false;
    return formatVientianeDate(d) === todayVte;
  }).length;
  const revokedOrLockedCount =
    scopedSessions.filter((s) => s.status === 'REVOKED').length +
    scopedUsers.filter((u) => u.status === 'SUSPENDED' || u.status === 'DISABLED').length;

  const handleConfirmRevoke = async () => {
    if (!isSuper || !revokeTarget) return;
    setRevoking(true);
    try {
      const now = new Date().toISOString();
      await updateScopedDoc('user_access_logs', revokeTarget.id, {
        eventType: 'LOGOUT',
        status: 'REVOKED',
        logoutAt: now,
        revokedBy: profile.uid,
        updatedAt: now
      });
      await writeAuditLog(
        profile,
        'SESSION_REVOKED',
        'USER_ACCESS_LOG',
        revokeTarget.id,
        'SUCCESS',
        `Revoked active session for ${revokeTarget.actorEmail || revokeTarget.actorUid} (${revokeTarget.browser} / ${revokeTarget.platform})`,
        revokeTarget.departmentId
      );
      pushToast(
        'success',
        isLo
          ? `ຍົກເລີກ Session ຂອງ ${revokeTarget.displayName || revokeTarget.actorEmail} ສຳເລັດ`
          : `Revoked session for ${revokeTarget.displayName || revokeTarget.actorEmail}`
      );
      setRevokeTarget(null);
    } catch (err) {
      pushToast(
        'error',
        err instanceof Error
          ? err.message
          : isLo
          ? 'ບໍ່ສາມາດຍົກເລີກ Session ໄດ້'
          : 'Failed to revoke session'
      );
    } finally {
      setRevoking(false);
    }
  };

  const handleExportSessionsCsv = async () => {
    const filename = `lhse-user-access-${todayVte}.csv`;
    exportRowsToCsv(
      filename,
      [
        'Session ID',
        'Login Time (Asia/Vientiane)',
        'Logout Time (Asia/Vientiane)',
        'User Name',
        'Email',
        'Role',
        'Department',
        'Status',
        'Browser',
        'Platform',
        'Device Type',
        'Language'
      ],
      scopedSessions.map((s) => [
        s.id,
        formatVientianeDateTime(s.loginAt || s.createdAt),
        s.logoutAt ? formatVientianeDateTime(s.logoutAt) : '',
        s.displayName,
        s.actorEmail,
        s.roleTemplate,
        formatDepartmentCode(s.departmentId),
        s.status,
        s.browser,
        s.platform,
        s.deviceType,
        s.language
      ])
    );
    await writeAuditLog(
      profile,
      'USER_ACCESS_EXPORTED_CSV',
      'USER_ACCESS_LOG',
      filename,
      'SUCCESS',
      `Exported ${scopedSessions.length} user access sessions (dept=${effectiveDept}, status=${statusFilter})`
    ).catch(() => {});
    pushToast(
      'success',
      isLo ? `ສົ່ງອອກ CSV ແລ້ວ (${scopedSessions.length} ລາຍການ)` : `Exported ${scopedSessions.length} sessions to CSV`
    );
  };

  const renderDeviceIcon = (deviceType: UserAccessLogRecord['deviceType']) => {
    if (deviceType === 'MOBILE') return <Smartphone className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />;
    if (deviceType === 'TABLET') return <Tablet className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />;
    return <Laptop className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300 shrink-0" />;
  };

  const sessionColumns: Array<ColumnDef<UserAccessLogRecord>> = [
    {
      key: 'user',
      header: isLo ? 'ຜູ້ໃຊ້ງານ' : 'User Account',
      sortValue: (r) => r.displayName || r.actorEmail,
      render: (r) => (
        <div className="min-w-0">
          <div className="font-semibold text-xs text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
            <span className="truncate">{r.displayName || r.actorEmail}</span>
            {currentSessionId === r.id && (
              <span className="text-[10px] font-semibold text-[#0755AD] dark:text-sky-400 whitespace-nowrap">
                · {isLo ? 'ປັດຈຸບັນ' : 'Current'}
              </span>
            )}
          </div>
          <div className="text-[11px] text-slate-600 dark:text-slate-400 truncate">{r.actorEmail}</div>
        </div>
      )
    },
    {
      key: 'role',
      header: isLo ? 'ບົດບາດ / ພະແນກ' : 'Role & Dept',
      sortValue: (r) => `${r.roleTemplate}-${r.departmentId}`,
      render: (r) => (
        <div className="text-xs">
          <div className="font-medium text-slate-800 dark:text-slate-200">{translateRole(r.roleTemplate, lang)}</div>
          <div className="text-[11px] font-mono-tabular text-slate-600 dark:text-slate-400">
            {formatDepartmentCode(r.departmentId)}
          </div>
        </div>
      )
    },
    {
      key: 'device',
      header: isLo ? 'ອຸປະກອນ & ບຣາວເຊີ' : 'Browser & Device',
      sortValue: (r) => `${r.browser} ${r.platform}`,
      render: (r) => (
        <div className="flex items-center gap-2 text-xs">
          {renderDeviceIcon(r.deviceType)}
          <div>
            <div className="font-medium text-slate-800 dark:text-slate-200">{r.browser}</div>
            <div className="text-[11px] text-slate-600 dark:text-slate-400">
              {r.platform} · {r.deviceType} · {r.language.toUpperCase()}
            </div>
          </div>
        </div>
      )
    },
    {
      key: 'loginAt',
      header: isLo ? 'ເວລາເຂົ້າລະບົບ' : 'Sign-In Time',
      sortValue: (r) => r.loginAt || r.createdAt,
      render: (r) => (
        <span className="font-mono-tabular text-xs whitespace-nowrap">
          {formatVientianeDateTime(r.loginAt || r.createdAt)}
        </span>
      )
    },
    {
      key: 'logoutAt',
      header: isLo ? 'ເວລາອອກລະບົບ' : 'Sign-Out / Ended',
      sortValue: (r) => r.logoutAt || '',
      render: (r) => (
        <span className="font-mono-tabular text-xs whitespace-nowrap text-slate-600 dark:text-slate-300">
          {r.logoutAt ? formatVientianeDateTime(r.logoutAt) : '—'}
        </span>
      )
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
        if (!isSuper || r.status !== 'ACTIVE') return <span className="text-xs text-slate-400">—</span>;
        if (r.id === currentSessionId) {
          return (
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
              {isLo ? 'Session ນີ້' : 'This session'}
            </span>
          );
        }
        return (
          <Button
            size="sm"
            variant="danger"
            onClick={() => setRevokeTarget(r)}
          >
            <Ban className="w-3.5 h-3.5" />
            {isLo ? 'ຍົກເລີກ' : 'Revoke'}
          </Button>
        );
      }
    }
  ];

  const directoryColumns: Array<ColumnDef<UserDirectorySummaryRow>> = [
    {
      key: 'user',
      header: isLo ? 'ບັນຊີຜູ້ໃຊ້' : 'User Account',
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
      header: isLo ? 'ບົດບາດ' : 'Role',
      sortValue: (r) => r.roleTemplate,
      render: (r) => <span className="text-xs font-medium">{translateRole(r.roleTemplate, lang)}</span>
    },
    {
      key: 'dept',
      header: t('common.department'),
      sortValue: (r) => r.departmentId,
      render: (r) => <span className="font-mono-tabular text-xs">{formatDepartmentCode(r.departmentId)}</span>
    },
    {
      key: 'sessions',
      header: isLo ? 'Session (ໃຊ້ງານ / ທັງໝົດ)' : 'Sessions (Active / Total)',
      sortValue: (r) => r.activeSessions * 1000 + r.totalSessions,
      render: (r) => (
        <span className="font-mono-tabular text-xs font-semibold">
          <span className={r.activeSessions > 0 ? 'text-[#0D7A56] dark:text-emerald-300' : 'text-slate-600 dark:text-slate-400'}>
            {r.activeSessions}
          </span>
          <span className="text-slate-400"> / </span>
          <span>{r.totalSessions}</span>
        </span>
      )
    },
    {
      key: 'lastLogin',
      header: isLo ? 'ເຂົ້າລະບົບຫຼ້າສຸດ' : 'Last Access',
      sortValue: (r) => r.lastLoginAt,
      render: (r) => (
        <div className="text-xs">
          <div className="font-mono-tabular">{r.lastLoginAt ? formatVientianeDateTime(r.lastLoginAt) : '—'}</div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">{r.lastDevice}</div>
        </div>
      )
    },
    {
      key: 'mfa',
      header: 'MFA / Token',
      sortValue: (r) => (r.mfaEnforced ? 1 : 0),
      render: (r) => (
        <div className="text-xs font-mono-tabular">
          <StatusBadge
            status={r.mfaEnforced ? 'ENFORCED' : 'WARNING'}
            label={r.mfaEnforced ? (isLo ? 'ເປີດ MFA' : 'MFA On') : isLo ? 'ຍັງບໍ່ເປີດ' : 'Standard'}
          />
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">v{r.tokenVersion}</div>
        </div>
      )
    },
    {
      key: 'status',
      header: t('common.status'),
      sortValue: (r) => r.status,
      render: (r) => <StatusBadge status={r.status} />
    }
  ];

  const authTrailColumns: Array<ColumnDef<AuditLogRecord>> = [
    {
      key: 'time',
      header: isLo ? 'ວັນທີ / ເວລາ' : 'Timestamp',
      sortValue: (r) => r.createdAt,
      render: (r) => <span className="font-mono-tabular text-xs whitespace-nowrap">{formatVientianeDateTime(r.createdAt)}</span>
    },
    {
      key: 'actor',
      header: isLo ? 'ຜູ້ດຳເນີນການ' : 'Actor',
      sortValue: (r) => r.actorEmail || r.actorUid,
      render: (r) => <span className="text-xs font-medium">{r.actorEmail || r.actorUid}</span>
    },
    {
      key: 'action',
      header: isLo ? 'ເຫດການ' : 'Auth / Access Action',
      sortValue: (r) => r.action,
      render: (r) => <span className="font-mono-tabular text-xs font-semibold text-[#0B2447] dark:text-sky-300">{r.action}</span>
    },
    {
      key: 'dept',
      header: t('common.department'),
      sortValue: (r) => r.departmentId || '',
      render: (r) => <span className="font-mono-tabular text-xs">{r.departmentId ? formatDepartmentCode(r.departmentId) : 'LHSE'}</span>
    },
    {
      key: 'outcome',
      header: isLo ? 'ຜົນລັບ' : 'Outcome',
      sortValue: (r) => r.outcome,
      render: (r) => (
        <StatusBadge
          status={r.outcome === 'SUCCESS' ? 'APPROVED' : r.outcome === 'DENIED' ? 'DENIED' : 'FAILED'}
          label={translateStatus(r.outcome, lang)}
        />
      )
    },
    {
      key: 'summary',
      header: isLo ? 'ລາຍລະອຽດ' : 'Details',
      render: (r) => <span className="text-xs text-slate-600 dark:text-slate-300">{r.summary || '—'}</span>
    }
  ];

  return (
    <div className="space-y-6">
      <ModuleBanner
        tone="blue"
        icon={<Activity className="w-5 h-5" />}
        title={t('modules.user-access')}
        subtitle={
          isLo
            ? 'ຕິດຕາມ Session ການເຂົ້າ-ອອກລະບົບ, ອຸປະກອນ, ບຣາວເຊີ ແລະ ຄວບຄຸມການເຂົ້າເຖິງແບບສົດ'
            : 'Live User Sign-In Sessions, Device Telemetry, Access Directory & Session Revocation'
        }
        rightContent={
          <Button
            size="sm"
            variant="outline"
            className="bg-white/95 dark:bg-slate-900"
            onClick={handleExportSessionsCsv}
            disabled={scopedSessions.length === 0}
          >
            <Download className="w-4 h-4" />
            {isLo ? 'ສົ່ງອອກ CSV' : 'Export CSV'}
          </Button>
        }
      />

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          title={isLo ? 'ບັນຊີຜູ້ໃຊ້ທັງໝົດ' : 'Registered Accounts'}
          value={scopedUsers.length}
          subtitle={
            isLo
              ? `${scopedUsers.filter((u) => u.status === 'ACTIVE').length} ບັນຊີເປີດໃຊ້ງານ`
              : `${scopedUsers.filter((u) => u.status === 'ACTIVE').length} active accounts`
          }
          tone="primary"
          icon={<Users className="w-4 h-4" />}
        />
        <KpiCard
          title={isLo ? 'Session ທີ່ກຳລັງໃຊ້ງານ' : 'Active Sessions'}
          value={activeSessionCount}
          subtitle={isLo ? `ຈາກ ${scopedSessions.length} ບັນທຶກລ່າສຸດ` : `Out of ${scopedSessions.length} recent logs`}
          tone="success"
          icon={<CheckCircle2 className="w-4 h-4" />}
        />
        <KpiCard
          title={isLo ? 'ການເຂົ້າລະບົບມື້ນີ້' : "Today's Sign-Ins"}
          value={todaySignInsCount}
          subtitle={isLo ? `ວັນທີ ${todayVte} (ເວລາວຽງຈັນ)` : `${todayVte} (Asia/Vientiane)`}
          tone="info"
          icon={<Clock className="w-4 h-4" />}
        />
        <KpiCard
          title={isLo ? 'ຖືກຍົກເລີກ / ລະງັບບັນຊີ' : 'Revoked & Restricted'}
          value={revokedOrLockedCount}
          subtitle={isLo ? 'Session ຖືກຍົກເລີກ ແລະ ບັນຊີຖືກລະງັບ' : 'Revoked sessions & suspended accounts'}
          tone={revokedOrLockedCount > 0 ? 'danger' : 'teal'}
          icon={<ShieldAlert className="w-4 h-4" />}
        />
      </div>

      {/* Analytics Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ModuleBarChartCard
          title={isLo ? 'ການເຂົ້າໃຊ້ລະບົບຕາມພະແນກ' : 'Access Sessions by Department'}
          subtitle={isLo ? 'ຈຳນວນ Session ໃນຂອບເຂດທີ່ເລືອກ' : 'Recorded sessions per LHSE department'}
          data={aggregateCounts(scopedSessions, (s) => formatDepartmentCode(s.departmentId))}
          color="#0755AD"
          accent="blue"
        />
        <ModulePieChartCard
          title={isLo ? 'ສັດສ່ວນບຣາວເຊີ ແລະ ແພລັດຟອມ' : 'Browser & Platform Distribution'}
          subtitle={isLo ? 'ຂໍ້ມູນອຸປະກອນຈິງຈາກຜູ້ເຂົ້າໃຊ້' : 'Actual client browser breakdown'}
          data={aggregateCounts(scopedSessions, (s) => `${s.browser} (${s.platform})`)}
          accent="teal"
        />
      </div>

      {/* Filters */}
      <FilterPanel
        onReset={() => {
          setSearch('');
          setDeptFilter('ALL');
          setStatusFilter('ALL');
        }}
      >
        <SearchBox
          value={search}
          onChange={setSearch}
          placeholder={isLo ? 'ຄົ້ນຫາຊື່, ອີເມວ, ບຣາວເຊີ, ພະແນກ...' : 'Search user, email, browser, department...'}
          className="w-64"
        />
        <Select
          label={t('common.department')}
          value={deptFilter}
          onChange={(e) => setDeptFilter(e.target.value)}
          options={[
            { value: 'ALL', label: t('common.allDepartments') },
            ...units.map((u) => ({ value: u.departmentId, label: `${u.code} · ${isLo ? u.nameLo : u.nameEn}` }))
          ]}
        />
        {tab === 'sessions' && (
          <Select
            label={t('common.status')}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'ACTIVE' | 'ENDED' | 'REVOKED')}
            options={[
              { value: 'ALL', label: isLo ? 'ທຸກສະຖານະ' : 'All Statuses' },
              { value: 'ACTIVE', label: translateStatus('ACTIVE', lang) },
              { value: 'ENDED', label: translateStatus('ENDED', lang) },
              { value: 'REVOKED', label: translateStatus('REVOKED', lang) }
            ]}
          />
        )}
      </FilterPanel>

      {/* Tabs */}
      <Tabs
        activeId={tab}
        onChange={(id) => setTab(id as 'sessions' | 'directory' | 'auth-trail')}
        items={[
          {
            id: 'sessions',
            label: isLo ? `ບັນທຶກ Session (${scopedSessions.length})` : `Access Sessions (${scopedSessions.length})`
          },
          {
            id: 'directory',
            label: isLo ? `ສະຫຼຸບຕາມຜູ້ໃຊ້ (${directoryRows.length})` : `User Access Summary (${directoryRows.length})`
          },
          {
            id: 'auth-trail',
            label: isLo ? `ປະຫວັດການຢືນຢັນຕົວຕົນ (${authTrailLogs.length})` : `Auth Activity Trail (${authTrailLogs.length})`
          }
        ]}
      />

      {tab === 'sessions' && (
        <DataTable
          data={scopedSessions}
          columns={sessionColumns}
          keyExtractor={(r) => r.id}
          emptyTitle={isLo ? 'ຍັງບໍ່ມີບັນທຶກ Session ໃນເງື່ອນໄຂນີ້' : 'No access sessions match the current filters'}
        />
      )}

      {tab === 'directory' && (
        <DataTable
          data={directoryRows}
          columns={directoryColumns}
          keyExtractor={(r) => r.uid}
          emptyTitle={isLo ? 'ບໍ່ພົບບັນຊີຜູ້ໃຊ້ໃນຂອບເຂດນີ້' : 'No user accounts in this scope'}
        />
      )}

      {tab === 'auth-trail' && (
        <DataTable
          data={authTrailLogs}
          columns={authTrailColumns}
          keyExtractor={(r) => r.id}
          emptyTitle={isLo ? 'ຍັງບໍ່ມີບັນທຶກການຢືນຢັນຕົວຕົນ' : 'No authentication audit events found'}
        />
      )}

      <ConfirmationDialog
        open={Boolean(revokeTarget)}
        title={isLo ? 'ຢືນຢັນການຍົກເລີກ Session' : 'Revoke Active Session'}
        message={
          revokeTarget
            ? isLo
              ? `ຕ້ອງການໝາຍ Session ຂອງ ${revokeTarget.displayName || revokeTarget.actorEmail} (${revokeTarget.browser} · ${revokeTarget.platform}) ເປັນ "ຖືກຍົກເລີກ" ແລະ ບັນທຶກລົງ Audit Log ແທ້ບໍ່?`
              : `Mark the active session for ${revokeTarget.displayName || revokeTarget.actorEmail} (${revokeTarget.browser} · ${revokeTarget.platform}) as REVOKED and record an audit trail entry?`
            : ''
        }
        confirmLabel={revoking ? (isLo ? 'ກຳລັງດຳເນີນການ...' : 'Revoking...') : isLo ? 'ຢືນຢັນຍົກເລີກ' : 'Revoke Session'}
        variant="danger"
        onConfirm={() => void handleConfirmRevoke()}
        onCancel={() => !revoking && setRevokeTarget(null)}
      />
    </div>
  );
};
