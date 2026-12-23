import React from 'react';
import { useTranslation } from 'react-i18next';
import { CheckSquare, Settings, Users, Activity, KeyRound } from 'lucide-react';
import { Button, DataTable, KpiCard, ModuleBanner, Select, StatusBadge, Tabs, type ColumnDef } from '../../components/ui';
import {
  ModuleBarChartCard,
  ModulePieChartCard,
  aggregateCounts
} from '../../components/charts/ModuleAnalyticsSection';
import { EmployeeCredentialsPanel } from './EmployeeCredentialsPanel';
import { CARD_GRID_TONES } from '../../config/moduleIcons';
import { useToast } from '../../hooks/useToast';
import { ROLE_ACTION_MATRIX, ROLE_MODULE_MATRIX } from '../../types/rbac';
import { formatDepartmentCode, formatVientianeDateTime, saveScopedDoc, updateScopedDoc, writeAuditLog } from '../../services/firestoreService';
import { translateDomainEnum, translateModuleId, translateRole, translateStatus } from '../../utils/laoLabels';
import { filterRecordsByDepartment } from '../../utils/departmentScope';
import { buildEmployeeCredentialDirectory } from '../../utils/employeeCredentials';
import type {
  AuditLogRecord,
  EmployeeAccessPermissionRecord,
  EmployeeCredentialRecord,
  EmployeePersonalProfileRecord,
  EmployeeRecord,
  EmploymentContract,
  IntegrationEventRecord,
  LanguageCode,
  OrganizationalUnit,
  RoleTemplate,
  SystemSettingRecord,
  UserProfile
} from '../../types/enterprise';

const PRODUCTION_ACCEPTANCE_ITEMS: Array<{ key: string; labelLo: string; labelEn: string }> = [
  { key: 'chk_depts', labelLo: 'ຊື່ ແລະ ລະຫັດ 5 ພະແນກຖືກຕ້ອງ', labelEn: 'All 5 department names and codes verified' },
  { key: 'chk_bod', labelLo: 'ຢືນຢັນລະຫັດຄະນະອຳນວຍການ', labelEn: 'Executive Board (BOD) unit code confirmed' },
  { key: 'chk_excel', labelLo: 'ຝ່າຍບຸກຄະລາກອນກວດສອບໄຟລ໌ Excel ແລະ ຍອດພະນັກງານ', labelEn: 'HR verified Excel workbook and headcount totals' },
  { key: 'chk_restricted', labelLo: 'ລະບົບກັ່ນຕອງຂໍ້ມູນຈຳກັດຜ່ານການທົດສອບ', labelEn: 'Restricted data filter passed testing' },
  { key: 'chk_auth', labelLo: 'ລະບົບຢືນຢັນຕົວຕົນ ແລະ ສິດຜູ້ດູແລ/ຜູ້ໃຊ້ໃຊ້ງານໄດ້', labelEn: 'Authentication and Admin/User roles operational' },
  { key: 'chk_isolation', labelLo: 'ການແຍກຂໍ້ມູນຕາມພະແນກຜ່ານການທົດສອບຄວາມປອດໄພ', labelEn: 'Department data isolation passed security test' },
  { key: 'chk_zkteco', labelLo: 'ເຄື່ອງສະແກນ ZKTeco K50 ທົດສອບກັບເຄື່ອງຈິງ', labelEn: 'ZKTeco K50 tested with physical device' },
  { key: 'chk_leave_ot', labelLo: 'ລະບຽບການລາພັກ ແລະ ນະໂຍບາຍບໍ່ມີ OT ຖືກອະນຸມັດ', labelEn: 'Leave policy approved & LHSE No-Overtime policy enforced' },
  { key: 'chk_payroll', labelLo: 'ສູດຄິດໄລ່ເງິນເດືອນຖືກອະນຸມັດ', labelEn: 'Payroll calculation formulas approved' },
  { key: 'chk_kpi', labelLo: 'KPI ແລະ ເກນປະເມີນຖືກອະນຸມັດ', labelEn: 'KPI framework and evaluation criteria approved' },
  { key: 'chk_docs', labelLo: 'ລະບົບຈັດການເອກະສານໃຊ້ງານໄດ້', labelEn: 'Document management operational' },
  { key: 'chk_proc', labelLo: 'ຂັ້ນຕອນການຈັດຊື້ຜ່ານການກວດຮັບ', labelEn: 'Procurement workflow accepted' },
  { key: 'chk_contracts', labelLo: 'ລະບົບຈັດການສັນຍາຜ່ານການກວດຮັບ', labelEn: 'Contract management accepted' },
  { key: 'chk_assets', labelLo: 'ລະບົບຄຸ້ມຄອງຊັບສິນຜ່ານການກວດຮັບ', labelEn: 'Asset management accepted' },
  { key: 'chk_fleet', labelLo: 'ລະບົບຄຸ້ມຄອງພາຫະນະຜ່ານການກວດຮັບ', labelEn: 'Fleet management accepted' },
  { key: 'chk_dashboard', labelLo: 'ໜ້າຫຼັກ ແລະ ລາຍງານຖືກຕ້ອງຕາມສິດ', labelEn: 'Dashboard and reports match role permissions' },
  { key: 'chk_audit', labelLo: 'ບັນທຶກການກວດສອບຄົບຖ້ວນ', labelEn: 'Audit logs recorded completely' },
  { key: 'chk_backup', labelLo: 'ການສຳຮອງ ແລະ ກູ້ຄືນຂໍ້ມູນທົດສອບຈິງແລ້ວ', labelEn: 'Backup and restore tested in practice' },
  { key: 'chk_security', labelLo: 'ລາຍການກວດສອບຄວາມປອດໄພຜ່ານ 100%', labelEn: 'Security checklist passed 100%' },
  { key: 'chk_signoff', labelLo: 'ຝ່າຍບຸກຄະລາກອນ ແລະ ໄອທີອະນຸມັດເປີດໃຊ້ງານ', labelEn: 'HR and IT approved production launch' }
];

export const SystemAdminModule: React.FC<{
  profile: UserProfile;
  lang: LanguageCode;
  units: OrganizationalUnit[];
  users: UserProfile[];
  employees?: EmployeeRecord[];
  employmentContracts?: EmploymentContract[];
  personalProfiles?: EmployeePersonalProfileRecord[];
  accessPermissions?: EmployeeAccessPermissionRecord[];
  employeeCredentials?: EmployeeCredentialRecord[];
  auditLogs: AuditLogRecord[];
  integrationEvents: IntegrationEventRecord[];
  systemSettings: SystemSettingRecord[];
  selectedDepartment?: string;
}> = ({
  profile,
  lang,
  units,
  users,
  employees = [],
  employmentContracts = [],
  personalProfiles = [],
  accessPermissions = [],
  employeeCredentials = [],
  auditLogs,
  integrationEvents,
  systemSettings,
  selectedDepartment = 'ALL'
}) => {
  const { t } = useTranslation();
  const { pushToast } = useToast();
  const isLo = lang === 'lo';
  const [tab, setTab] = React.useState('credentials');

  const isSuper = profile.roleTemplate === 'SUPER_ADMIN';

  const scopedUsers = React.useMemo(
    () => filterRecordsByDepartment(users, selectedDepartment),
    [users, selectedDepartment]
  );
  const scopedEmployees = React.useMemo(
    () => filterRecordsByDepartment(employees, selectedDepartment),
    [employees, selectedDepartment]
  );
  const credentialDirectory = React.useMemo(
    () =>
      buildEmployeeCredentialDirectory({
        employees: scopedEmployees,
        contracts: employmentContracts,
        personalProfiles,
        credentials: employeeCredentials,
        permissions: accessPermissions,
        users
      }),
    [scopedEmployees, employmentContracts, personalProfiles, employeeCredentials, accessPermissions, users]
  );
  const provisionedCredentialCount = React.useMemo(
    () => credentialDirectory.filter((r) => r.isProvisioned).length,
    [credentialDirectory]
  );
  const scopedAuditLogs = React.useMemo(
    () => filterRecordsByDepartment(auditLogs, selectedDepartment),
    [auditLogs, selectedDepartment]
  );
  const scopedIntegrationEvents = React.useMemo(
    () => filterRecordsByDepartment(integrationEvents, selectedDepartment),
    [integrationEvents, selectedDepartment]
  );

  const checklistState = React.useMemo(() => {
    const map: Record<string, boolean> = {};
    PRODUCTION_ACCEPTANCE_ITEMS.forEach((item) => {
      const rec = systemSettings.find((s) => s.key === item.key);
      map[item.key] = rec?.value === 'PASSED';
    });
    return map;
  }, [systemSettings]);

  const passedCount = Object.values(checklistState).filter(Boolean).length;

  const handleToggleChecklist = async (key: string) => {
    if (!isSuper) {
      pushToast('error', isLo ? 'ສະເພາະຜູ້ດູແລລະບົບສູງສຸດເທົ່ານັ້ນທີ່ສາມາດບັນທຶກການກວດຮັບໄດ້' : 'Only SUPER_ADMIN can record verification sign-off');
      return;
    }
    const nextVal = checklistState[key] ? 'PENDING' : 'PASSED';
    await saveScopedDoc('system_settings', key, {
      id: key,
      organizationId: 'LHSE',
      key,
      value: nextVal,
      status: nextVal === 'PASSED' ? 'ACTIVE' : 'NEEDS_APPROVAL',
      updatedAt: new Date().toISOString(),
      updatedBy: profile.uid
    });
    await writeAuditLog(profile, 'PRODUCTION_CHECKLIST_UPDATED', 'SYSTEM_SETTING', key, 'SUCCESS', nextVal);
  };

  const handleChangeUserRole = async (target: UserProfile, roleTemplate: RoleTemplate) => {
    if (!isSuper) return;
    if (target.uid === profile.uid && roleTemplate !== 'SUPER_ADMIN') {
      pushToast('error', isLo ? 'ບໍ່ສາມາດຫຼຸດສິດບັນຊີຜູ້ດູແລລະບົບສູງສຸດທີ່ກຳລັງໃຊ້ງານຢູ່ໄດ້' : 'Cannot downgrade your own active SUPER_ADMIN session');
      return;
    }
    const allowedModules = ROLE_MODULE_MATRIX[roleTemplate] || ['dashboard', 'portal'];
    const category = roleTemplate === 'EMPLOYEE_USER' || roleTemplate === 'EXECUTIVE_USER' || roleTemplate === 'AUDITOR' ? 'USER' : 'ADMIN';
    const canViewSensitive = ['SUPER_ADMIN', 'HR_ADMIN', 'PAYROLL_ADMIN', 'FINANCE_REVIEWER'].includes(roleTemplate);
    await updateScopedDoc('users', target.uid, {
      roleTemplate,
      category,
      allowedModules,
      canViewSensitive,
      updatedAt: new Date().toISOString(),
      version: (target.version || 1) + 1
    });
    await writeAuditLog(profile, 'USER_ROLE_CHANGED', 'USER', target.uid, 'SUCCESS', `${target.email} -> ${roleTemplate}`);
    pushToast('success', isLo ? `ອັບເດດບົດບາດສຳລັບ ${target.email} ສຳເລັດ` : `Updated role for ${target.email}`);
  };

  const handleToggleUserStatus = async (target: UserProfile) => {
    if (!isSuper) return;
    if (target.uid === profile.uid) {
      pushToast('error', isLo ? 'ບໍ່ສາມາດປິດໃຊ້ງານບັນຊີຜູ້ດູແລລະບົບຂອງຕົນເອງທີ່ກຳລັງໃຊ້ຢູ່ໄດ້' : 'Cannot disable your own active admin account');
      return;
    }
    const nextStatus = target.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE';
    await updateScopedDoc('users', target.uid, {
      status: nextStatus,
      updatedAt: new Date().toISOString(),
      version: (target.version || 1) + 1
    });
    await writeAuditLog(profile, `USER_${nextStatus}`, 'USER', target.uid, 'SUCCESS', target.email);
    pushToast(
      'success',
      isLo
        ? `ສະຖານະບັນຊີ ${target.email} ຖືກປ່ຽນເປັນ ${translateStatus(nextStatus, lang)}`
        : `User ${target.email} is now ${nextStatus}`
    );
  };

  const userColumns: Array<ColumnDef<UserProfile>> = [
    { key: 'name', header: isLo ? 'ຜູ້ໃຊ້ງານ' : 'User', render: (r) => <div><div className="font-semibold">{r.displayName}</div><div className="text-xs text-slate-700 dark:text-slate-300">{r.email}</div></div> },
    {
      key: 'dept',
      header: t('common.department'),
      render: (r) =>
        isSuper ? (
          <Select
            value={r.departmentId}
            onChange={async (e) => {
              const dept = e.target.value;
              const nextAllowedModules =
                dept === 'UNASSIGNED' && r.roleTemplate === 'EMPLOYEE_USER'
                  ? (['hub', 'dashboard', 'hrm', 'documents', 'portal'] as UserProfile['allowedModules'])
                  : ROLE_MODULE_MATRIX[r.roleTemplate];
              await updateScopedDoc('users', r.uid, {
                departmentId: dept,
                departmentScopes: dept === 'UNASSIGNED' ? [] : [dept],
                allowedModules: nextAllowedModules,
                updatedAt: new Date().toISOString(),
                version: (r.version || 1) + 1
              });
              await writeAuditLog(profile, 'USER_DEPT_CHANGED', 'USER', r.uid, 'SUCCESS', dept);
              pushToast(
                'success',
                isLo
                  ? `ປ່ຽນພະແນກຂອງ ${r.email} ເປັນ ${dept}`
                  : `Assigned department ${dept} to ${r.email}`
              );
            }}
            options={[
              ...(r.departmentId === 'UNASSIGNED'
                ? [{ value: 'UNASSIGNED', label: isLo ? 'UNASSIGNED (ອ່ານຢ່າງດຽວ)' : 'UNASSIGNED (Read-Only)' }]
                : []),
              ...units.map((u) => ({ value: u.departmentId, label: u.code }))
            ]}
          />
        ) : (
          formatDepartmentCode(r.departmentId)
        )
    },
    {
      key: 'role',
      header: isLo ? 'ບົດບາດຜູ້ໃຊ້' : 'Role Template',
      render: (r) =>
        isSuper ? (
          <Select
            value={r.roleTemplate}
            onChange={(e) => handleChangeUserRole(r, e.target.value as RoleTemplate)}
            options={(Object.keys(ROLE_MODULE_MATRIX) as RoleTemplate[]).map((role) => ({
              value: role,
              label: translateRole(role, lang)
            }))}
          />
        ) : (
          translateRole(r.roleTemplate, lang)
        )
    },
    { key: 'status', header: t('common.status'), render: (r) => <StatusBadge status={r.status} /> },
    {
      key: 'act',
      header: t('common.actions'),
      render: (r) =>
        isSuper && r.uid !== profile.uid ? (
          <Button size="sm" variant={r.status === 'ACTIVE' ? 'danger' : 'outline'} onClick={() => handleToggleUserStatus(r)}>
            {r.status === 'ACTIVE' ? (isLo ? 'ປິດໃຊ້ງານ' : 'Disable') : isLo ? 'ເປີດໃຊ້ງານ' : 'Activate'}
          </Button>
        ) : (
          '—'
        )
    }
  ];

  return (
    <div className="space-y-6">
      <ModuleBanner
        tone="indigo"
        icon={<Settings className="w-5 h-5" />}
        title={t('modules.admin')}
        subtitle={
          isLo
            ? 'ການຄວບຄຸມສິດຕາມບົດບາດ, ຜູ້ໃຊ້ງານ, ບັນທຶກການກວດສອບ, ເຫດການເຊື່ອມໂຍງ ແລະ ການກວດຮັບກ່ອນເປີດໃຊ້'
            : 'RBAC, User Access, Audit Ledger, Integration Events & Production Readiness Sign-Off'
        }
        rightContent={
          <div className="px-3 py-1.5 rounded-md bg-white/95 dark:bg-slate-900/95 border border-white/40 dark:border-slate-700 shadow-xs">
            <StatusBadge
              status={passedCount === 20 ? 'ACTIVE' : 'NEEDS_APPROVAL'}
              label={isLo ? `ຄວາມພ້ອມເປີດໃຊ້: ${passedCount}/20` : `Production Readiness: ${passedCount}/20`}
            />
          </div>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          title={isLo ? 'ບັນຊີພະນັກງານ (Reference ທະບຽນ)' : 'Employee Credentials'}
          value={`${provisionedCredentialCount}/${credentialDirectory.length}`}
          subtitle={
            isLo
              ? `ປະຈຳ ${credentialDirectory.filter((r) => r.employmentCategory === 'REGULAR_EMPLOYEE').length} · ສັນຍາຈ້າງ ${credentialDirectory.filter((r) => r.employmentCategory === 'CONTRACT_EMPLOYEE').length}`
              : `Regular ${credentialDirectory.filter((r) => r.employmentCategory === 'REGULAR_EMPLOYEE').length} · Contract ${credentialDirectory.filter((r) => r.employmentCategory === 'CONTRACT_EMPLOYEE').length}`
          }
          tone="teal"
          icon={<KeyRound className="w-4 h-4" />}
        />
        <KpiCard
          title={isLo ? 'ຜູ້ໃຊ້ລະບົບທີ່ເຊື່ອມຕໍ່ແລ້ວ' : 'Active System Users'}
          value={scopedUsers.filter((u) => u.status === 'ACTIVE').length}
          subtitle={isLo ? `ທັງໝົດ ${scopedUsers.length} ບັນຊີ` : `${scopedUsers.length} total accounts`}
          tone="primary"
          icon={<Users className="w-4 h-4" />}
        />
        <KpiCard
          title={isLo ? 'ບັນທຶກການກວດສອບ' : 'Audit Events'}
          value={scopedAuditLogs.length}
          subtitle={isLo ? `${scopedIntegrationEvents.length} ເຫດການເຊື່ອມໂຍງ` : `${scopedIntegrationEvents.length} integration events`}
          tone="indigo"
          icon={<Activity className="w-4 h-4" />}
        />
        <KpiCard title={isLo ? 'ຄວາມພ້ອມກ່ອນເປີດໃຊ້' : 'Production Readiness'} value={`${passedCount}/20`} tone={passedCount === 20 ? 'success' : 'warning'} icon={<CheckSquare className="w-4 h-4" />} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ModuleBarChartCard
          title={isLo ? 'ຜູ້ໃຊ້ລະບົບຕາມບົດບາດ' : 'Users by Role Template'}
          data={aggregateCounts(scopedUsers, (u) => translateRole(u.roleTemplate, lang))}
          color="#0755AD"
          accent="indigo"
        />
        <ModulePieChartCard
          title={isLo ? 'ສະຖານະບັນຊີພະນັກງານ (Email ທຽບກັບ ເບີໂທສັນຍາຈ້າງ)' : 'Employee Credential Coverage'}
          data={[
            {
              name: isLo ? 'ພະນັກງານ (ຕັ້ງ Email + Pass ແລ້ວ)' : 'Regular (Email + Pass Ready)',
              value: credentialDirectory.filter((r) => r.employmentCategory === 'REGULAR_EMPLOYEE' && r.isProvisioned).length
            },
            {
              name: isLo ? 'ສັນຍາຈ້າງ (ຢືນຢັນເບີໂທແລ້ວ)' : 'Contract (Phone Verified)',
              value: credentialDirectory.filter((r) => r.employmentCategory === 'CONTRACT_EMPLOYEE' && r.isProvisioned).length
            },
            {
              name: isLo ? 'ລໍຖ້າກຳນົດ / ຢືນຢັນ' : 'Pending Configuration',
              value: credentialDirectory.filter((r) => !r.isProvisioned).length
            }
          ].filter((d) => d.value > 0)}
          accent="emerald"
        />
      </div>

      <Tabs
        activeId={tab}
        onChange={setTab}
        items={[
          {
            id: 'credentials',
            label: isLo
              ? `Username & Password ພະນັກງານ (${provisionedCredentialCount}/${credentialDirectory.length})`
              : `Employee Credentials (${provisionedCredentialCount}/${credentialDirectory.length})`,
            accent: 'teal'
          },
          {
            id: 'users',
            label: isLo ? `ຜູ້ໃຊ້ ແລະ ຂອບເຂດ (${scopedUsers.length})` : `Users & Scopes (${scopedUsers.length})`,
            accent: 'blue'
          },
          {
            id: 'rbac',
            label: isLo ? 'ຕາຕະລາງສິດຕາມບົດບາດ (13)' : 'Role Permission Matrix (13)',
            accent: 'indigo'
          },
          {
            id: 'audit',
            label: isLo ? `ບັນທຶກການກວດສອບ (${scopedAuditLogs.length})` : `Audit Logs (${scopedAuditLogs.length})`,
            accent: 'amber'
          },
          {
            id: 'events',
            label: isLo ? `ເຫດການເຊື່ອມໂຍງ (${scopedIntegrationEvents.length})` : `Integration Events (${scopedIntegrationEvents.length})`,
            accent: 'violet'
          },
          {
            id: 'checklist',
            label: isLo ? `ລາຍການກວດຮັບລະບົບ (${passedCount}/20)` : `Production Checklist (${passedCount}/20)`,
            accent: 'emerald'
          }
        ]}
      />

      {tab === 'credentials' && (
        <EmployeeCredentialsPanel
          profile={profile}
          lang={lang}
          units={units}
          users={users}
          employees={employees}
          employmentContracts={employmentContracts}
          personalProfiles={personalProfiles}
          accessPermissions={accessPermissions}
          employeeCredentials={employeeCredentials}
          selectedDepartment={selectedDepartment}
        />
      )}

      {tab === 'users' && <DataTable data={scopedUsers} columns={userColumns} keyExtractor={(r) => r.uid} />}

      {tab === 'rbac' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60">
                <th className="px-4 py-2.5 font-semibold">{isLo ? 'ບົດບາດຜູ້ໃຊ້' : 'Role Template'}</th>
                <th className="px-4 py-2.5 font-semibold">{isLo ? 'ໂມດູນທີ່ອະນຸຍາດ' : 'Allowed Modules'}</th>
                <th className="px-4 py-2.5 font-semibold">{isLo ? 'ການກະທຳທີ່ອະນຸຍາດ' : 'Allowed Actions'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {(Object.keys(ROLE_MODULE_MATRIX) as RoleTemplate[]).map((role) => (
                <tr key={role}>
                  <td className="px-4 py-2.5 font-semibold whitespace-nowrap">{translateRole(role, lang)}</td>
                  <td className="px-4 py-2.5">{ROLE_MODULE_MATRIX[role].map((m) => translateModuleId(m, lang)).join(', ')}</td>
                  <td className="px-4 py-2.5">{ROLE_ACTION_MATRIX[role].map((a) => translateDomainEnum(a, lang)).join(', ')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'audit' && (
        <DataTable
          data={scopedAuditLogs}
          keyExtractor={(r) => r.id}
          columns={[
            { key: 'time', header: isLo ? 'ວັນທີ / ເວລາ' : 'Timestamp', sortValue: (r) => r.createdAt, render: (r) => <span className="font-mono-tabular">{formatVientianeDateTime(r.createdAt)}</span> },
            { key: 'actor', header: isLo ? 'ຜູ້ດຳເນີນການ' : 'Actor', render: (r) => r.actorEmail || r.actorUid },
            { key: 'action', header: isLo ? 'ກິດຈະກຳ' : 'Action', render: (r) => <span className="font-mono-tabular font-semibold">{r.action}</span> },
            { key: 'dept', header: t('common.department'), render: (r) => formatDepartmentCode(r.departmentId) },
            { key: 'res', header: isLo ? 'ຊັບພະຍາກອນ' : 'Resource', render: (r) => `${r.resourceType}:${r.resourceId || '—'}` },
            { key: 'outcome', header: isLo ? 'ຜົນລັບ' : 'Outcome', render: (r) => <StatusBadge status={r.outcome === 'SUCCESS' ? 'APPROVED' : 'REJECTED'} label={translateStatus(r.outcome, lang)} /> }
          ]}
        />
      )}

      {tab === 'events' && (
        <DataTable
          data={scopedIntegrationEvents}
          keyExtractor={(r) => r.id}
          columns={[
            { key: 'evt', header: isLo ? 'ປະເພດເຫດການ' : 'Event Type', render: (r) => <span className="font-mono-tabular font-semibold">{r.eventType}</span> },
            { key: 'flow', header: isLo ? 'ຕົ້ນທາງ → ປາຍທາງ' : 'Source → Target', render: (r) => `${translateModuleId(r.sourceModule, lang)} → ${translateModuleId(r.targetModule, lang)}` },
            { key: 'key', header: isLo ? 'ລະຫັດກັນຊ້ຳ' : 'Idempotency Key', render: (r) => <span className="font-mono-tabular text-xs">{r.idempotencyKey}</span> },
            { key: 'status', header: t('common.status'), render: (r) => <StatusBadge status={r.status} /> }
          ]}
        />
      )}

      {tab === 'checklist' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
            <div>
              <h2 className="text-base font-bold flex items-center gap-2">
                <CheckSquare className="w-4 h-4 text-[#0755AD]" /> {isLo ? 'ລາຍການກວດຮັບກ່ອນເປີດໃຊ້ງານຈິງ' : 'Production Acceptance Checklist'}
              </h2>
              <p className="text-xs text-slate-700 dark:text-slate-300">
                {isLo
                  ? `ຄວາມພ້ອມເປີດໃຊ້ງານ: ${passedCount}/20 (ຕິດຕາມຕາມຄວາມຈິງ — ແຕ່ລະລາຍການຕ້ອງຜ່ານການກວດສອບຈິງຈາກ LHSE)`
                  : `Production Readiness: ${passedCount}/20 (Honest pre-release tracking — items require real LHSE verification)`}
              </p>
            </div>
            <StatusBadge
              status={passedCount === 20 ? 'PASS' : 'BLOCKED'}
              label={passedCount === 20 ? (isLo ? 'ພ້ອມເປີດໃຊ້' : 'READY') : isLo ? 'ຍັງບໍ່ພ້ອມ' : 'BLOCKED'}
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {PRODUCTION_ACCEPTANCE_ITEMS.map((item) => {
              const checked = checklistState[item.key];
              const itemTone = checked ? CARD_GRID_TONES.emerald : CARD_GRID_TONES.amber;
              return (
                <label
                  key={item.key}
                  className={`flex items-center gap-3 p-3 rounded-xl border transition-all cursor-pointer text-xs shadow-[0_1px_2px_rgba(11,36,71,0.04)] ${itemTone.surface}`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={!isSuper}
                    onChange={() => handleToggleChecklist(item.key)}
                    className="w-4 h-4 accent-[#0755AD]"
                  />
                  <span className="flex-1 text-slate-800 dark:text-slate-200">{isLo ? item.labelLo : item.labelEn}</span>
                  <StatusBadge
                    status={checked ? 'PASS' : 'NEEDS_TESTING'}
                    label={checked ? (isLo ? 'ຜ່ານ' : 'PASS') : isLo ? 'ລໍຖ້າ' : 'PENDING'}
                  />
                </label>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
