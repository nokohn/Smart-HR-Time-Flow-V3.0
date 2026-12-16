import React from 'react';
import { useTranslation } from 'react-i18next';
import { CheckSquare, Shield, Settings, Users, Activity } from 'lucide-react';
import { Button, DataTable, KpiCard, ModuleBanner, Select, StatusBadge, Tabs, type ColumnDef } from '../../components/ui';
import {
  ModuleBarChartCard,
  ModulePieChartCard,
  aggregateCounts
} from '../../components/charts/ModuleAnalyticsSection';
import { useToast } from '../../hooks/useToast';
import { ROLE_ACTION_MATRIX, ROLE_MODULE_MATRIX } from '../../types/rbac';
import { formatVientianeDateTime, saveScopedDoc, updateScopedDoc, writeAuditLog } from '../../services/firestoreService';
import type {
  AuditLogRecord,
  IntegrationEventRecord,
  LanguageCode,
  OrganizationalUnit,
  RoleTemplate,
  SystemSettingRecord,
  UserProfile
} from '../../types/enterprise';

const PRODUCTION_ACCEPTANCE_ITEMS: Array<{ key: string; labelLo: string }> = [
  { key: 'chk_depts', labelLo: 'ຊື່ ແລະ ລະຫັດ 5 ພະແນກຖືກຕ້ອງ' },
  { key: 'chk_bod', labelLo: 'ຢືນຢັນລະຫັດຄະນະອຳນວຍການ' },
  { key: 'chk_excel', labelLo: 'HR ກວດສອບ Excel ແລະ ຍອດພະນັກງານ' },
  { key: 'chk_restricted', labelLo: 'Restricted Data Filter ຜ່ານການທົດສອບ' },
  { key: 'chk_auth', labelLo: 'Authentication ແລະ Admin/User ໃຊ້ງານໄດ້' },
  { key: 'chk_isolation', labelLo: 'Department Data Isolation ຜ່ານ Security Test' },
  { key: 'chk_zkteco', labelLo: 'ZKTeco K50 ທົດສອບກັບເຄື່ອງຈິງ' },
  { key: 'chk_leave_ot', labelLo: 'ລະບຽບການລາພັກ ແລະ OT ຖືກອະນຸມັດ' },
  { key: 'chk_payroll', labelLo: 'ສູດຄິດໄລ່ Payroll ຖືກອະນຸມັດ' },
  { key: 'chk_kpi', labelLo: 'KPI ແລະ ເກນປະເມີນຖືກອະນຸມັດ' },
  { key: 'chk_docs', labelLo: 'Document Management ໃຊ້ງານໄດ້' },
  { key: 'chk_proc', labelLo: 'Procurement Workflow ຜ່ານການກວດຮັບ' },
  { key: 'chk_contracts', labelLo: 'Contract Management ຜ່ານການກວດຮັບ' },
  { key: 'chk_assets', labelLo: 'Asset Management ຜ່ານການກວດຮັບ' },
  { key: 'chk_fleet', labelLo: 'Fleet Management ຜ່ານການກວດຮັບ' },
  { key: 'chk_dashboard', labelLo: 'Dashboard & Reports ຖືກຕ້ອງຕາມສິດ' },
  { key: 'chk_audit', labelLo: 'Audit Logs ບັນທຶກຄົບຖ້ວນ' },
  { key: 'chk_backup', labelLo: 'Backup & Restore ທົດສອບຈິງແລ້ວ' },
  { key: 'chk_security', labelLo: 'Security Checklist ຜ່ານ 100%' },
  { key: 'chk_signoff', labelLo: 'HR ແລະ IT ອະນຸມັດເປີດໃຊ້ງານ' }
];

export const SystemAdminModule: React.FC<{
  profile: UserProfile;
  lang: LanguageCode;
  units: OrganizationalUnit[];
  users: UserProfile[];
  auditLogs: AuditLogRecord[];
  integrationEvents: IntegrationEventRecord[];
  systemSettings: SystemSettingRecord[];
}> = ({ profile, lang, units, users, auditLogs, integrationEvents, systemSettings }) => {
  const { t } = useTranslation();
  const { pushToast } = useToast();
  const [tab, setTab] = React.useState('users');

  const isSuper = profile.roleTemplate === 'SUPER_ADMIN';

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
      pushToast('error', 'Only SUPER_ADMIN can record verification sign-off');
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
      pushToast('error', 'Cannot downgrade your own active SUPER_ADMIN session');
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
    pushToast('success', `Updated role for ${target.email}`);
  };

  const handleToggleUserStatus = async (target: UserProfile) => {
    if (!isSuper) return;
    if (target.uid === profile.uid) {
      pushToast('error', 'Cannot disable your own active admin account');
      return;
    }
    const nextStatus = target.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE';
    await updateScopedDoc('users', target.uid, {
      status: nextStatus,
      updatedAt: new Date().toISOString(),
      version: (target.version || 1) + 1
    });
    await writeAuditLog(profile, `USER_${nextStatus}`, 'USER', target.uid, 'SUCCESS', target.email);
    pushToast('success', `User ${target.email} is now ${nextStatus}`);
  };

  const userColumns: Array<ColumnDef<UserProfile>> = [
    { key: 'name', header: 'User', render: (r) => <div><div className="font-semibold">{r.displayName}</div><div className="text-[11px] text-slate-500">{r.email}</div></div> },
    {
      key: 'dept',
      header: t('common.department'),
      render: (r) =>
        isSuper ? (
          <Select
            value={r.departmentId}
            onChange={async (e) => {
              const dept = e.target.value;
              await updateScopedDoc('users', r.uid, { departmentId: dept, departmentScopes: [dept] });
              await writeAuditLog(profile, 'USER_DEPT_CHANGED', 'USER', r.uid, 'SUCCESS', dept);
            }}
            options={units.map((u) => ({ value: u.departmentId, label: u.code }))}
          />
        ) : (
          r.departmentId
        )
    },
    {
      key: 'role',
      header: 'Role Template',
      render: (r) =>
        isSuper ? (
          <Select
            value={r.roleTemplate}
            onChange={(e) => handleChangeUserRole(r, e.target.value as RoleTemplate)}
            options={Object.keys(ROLE_MODULE_MATRIX).map((role) => ({ value: role, label: role }))}
          />
        ) : (
          r.roleTemplate
        )
    },
    { key: 'status', header: t('common.status'), render: (r) => <StatusBadge status={r.status} /> },
    {
      key: 'act',
      header: t('common.actions'),
      render: (r) =>
        isSuper && r.uid !== profile.uid ? (
          <Button size="sm" variant={r.status === 'ACTIVE' ? 'danger' : 'outline'} onClick={() => handleToggleUserStatus(r)}>
            {r.status === 'ACTIVE' ? 'Disable' : 'Activate'}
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
        subtitle="RBAC, User Access, Audit Ledger, Integration Events & Production Readiness Sign-Off"
        rightContent={<StatusBadge status={passedCount === 20 ? 'ACTIVE' : 'NEEDS_APPROVAL'} label={`Production Readiness: ${passedCount}/20`} />}
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard title={lang === 'lo' ? 'ຜູ້ໃຊ້ລະບົບທັງໝົດ' : 'Total Users'} value={users.length} tone="primary" icon={<Users className="w-4 h-4" />} />
        <KpiCard title={lang === 'lo' ? 'ບັນຊີທີ່ເປີດໃຊ້ງານ' : 'Active Users'} value={users.filter((u) => u.status === 'ACTIVE').length} tone="success" icon={<Shield className="w-4 h-4" />} />
        <KpiCard title={lang === 'lo' ? 'ບັນທຶກ Audit Logs' : 'Audit Events'} value={auditLogs.length} subtitle={`${integrationEvents.length} integration events`} tone="indigo" icon={<Activity className="w-4 h-4" />} />
        <KpiCard title={lang === 'lo' ? 'ຄວາມພ້ອມ Production' : 'Production Readiness'} value={`${passedCount}/20`} tone={passedCount === 20 ? 'success' : 'warning'} icon={<CheckSquare className="w-4 h-4" />} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ModuleBarChartCard
          title={lang === 'lo' ? 'ຜູ້ໃຊ້ລະບົບຕາມບົດບາດ (RBAC)' : 'Users by Role Template'}
          data={aggregateCounts(users, (u) => u.roleTemplate)}
          color="#0755AD"
          accent="indigo"
        />
        <ModulePieChartCard
          title={lang === 'lo' ? 'ສະຖານະ Production Checklist (20 ຂໍ້)' : 'Production Readiness Breakdown'}
          data={[
            { name: 'PASS', value: passedCount },
            { name: 'PENDING', value: Math.max(0, 20 - passedCount) }
          ].filter((d) => d.value > 0)}
          accent="emerald"
        />
      </div>

      <Tabs
        activeId={tab}
        onChange={setTab}
        items={[
          { id: 'users', label: `Users & Scopes (${users.length})` },
          { id: 'rbac', label: 'Role Permission Matrix (13)' },
          { id: 'audit', label: `Audit Logs (${auditLogs.length})` },
          { id: 'events', label: `Integration Events (${integrationEvents.length})` },
          { id: 'checklist', label: `12. Production Checklist (${passedCount}/20)` }
        ]}
      />

      {tab === 'users' && <DataTable data={users} columns={userColumns} keyExtractor={(r) => r.uid} />}

      {tab === 'rbac' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60">
                <th className="px-4 py-2.5 font-semibold">Role Template</th>
                <th className="px-4 py-2.5 font-semibold">Allowed Modules</th>
                <th className="px-4 py-2.5 font-semibold">Allowed Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {(Object.keys(ROLE_MODULE_MATRIX) as RoleTemplate[]).map((role) => (
                <tr key={role}>
                  <td className="px-4 py-2.5 font-mono-tabular font-semibold whitespace-nowrap">{role}</td>
                  <td className="px-4 py-2.5">{ROLE_MODULE_MATRIX[role].join(', ')}</td>
                  <td className="px-4 py-2.5">{ROLE_ACTION_MATRIX[role].join(', ')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'audit' && (
        <DataTable
          data={auditLogs}
          keyExtractor={(r) => r.id}
          columns={[
            { key: 'time', header: 'Timestamp', sortValue: (r) => r.createdAt, render: (r) => <span className="font-mono-tabular">{formatVientianeDateTime(r.createdAt)}</span> },
            { key: 'actor', header: 'Actor', render: (r) => r.actorEmail || r.actorUid },
            { key: 'action', header: 'Action', render: (r) => <span className="font-mono-tabular font-semibold">{r.action}</span> },
            { key: 'dept', header: 'Dept', render: (r) => r.departmentId },
            { key: 'res', header: 'Resource', render: (r) => `${r.resourceType}:${r.resourceId || '—'}` },
            { key: 'outcome', header: 'Outcome', render: (r) => <StatusBadge status={r.outcome === 'SUCCESS' ? 'APPROVED' : 'REJECTED'} label={r.outcome} /> }
          ]}
        />
      )}

      {tab === 'events' && (
        <DataTable
          data={integrationEvents}
          keyExtractor={(r) => r.id}
          columns={[
            { key: 'evt', header: 'Event Type', render: (r) => <span className="font-mono-tabular font-semibold">{r.eventType}</span> },
            { key: 'flow', header: 'Source -> Target', render: (r) => `${r.sourceModule} → ${r.targetModule}` },
            { key: 'key', header: 'Idempotency Key', render: (r) => <span className="font-mono-tabular text-[11px]">{r.idempotencyKey}</span> },
            { key: 'status', header: t('common.status'), render: (r) => <StatusBadge status={r.status} /> }
          ]}
        />
      )}

      {tab === 'checklist' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
            <div>
              <h2 className="text-base font-bold flex items-center gap-2">
                <CheckSquare className="w-4 h-4 text-[#0755AD]" /> 12. Production Acceptance Checklist
              </h2>
              <p className="text-xs text-slate-500">Production Readiness: {passedCount}/20 (Honest pre-release tracking — items require real LHSE verification)</p>
            </div>
            <StatusBadge status={passedCount === 20 ? 'PASS' : 'BLOCKED'} label={passedCount === 20 ? 'READY' : 'BLOCKED'} />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {PRODUCTION_ACCEPTANCE_ITEMS.map((item) => {
              const checked = checklistState[item.key];
              return (
                <label
                  key={item.key}
                  className="flex items-center gap-3 p-3 rounded-md border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer text-xs"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={!isSuper}
                    onChange={() => handleToggleChecklist(item.key)}
                    className="w-4 h-4 accent-[#0755AD]"
                  />
                  <span className="flex-1">{item.labelLo}</span>
                  <StatusBadge status={checked ? 'PASS' : 'NEEDS_TESTING'} label={checked ? 'PASS' : 'PENDING'} />
                </label>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
