import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  BellRing,
  Building2,
  CheckSquare,
  Clock,
  Lock,
  MapPin,
  Save,
  ShieldCheck,
  SlidersHorizontal
} from 'lucide-react';
import {
  Button,
  ErrorState,
  Input,
  KpiCard,
  ModuleBanner,
  Select,
  StatusBadge,
  Tabs
} from '../../components/ui';
import { SmartNoticeAudioSettingsPanel } from '../../components/ui/SmartNoticeAudioSettingsPanel';
import { APP_VERSION_LABEL } from '../../config/appVersion';
import { CARD_GRID_TONES } from '../../config/moduleIcons';
import { useToast } from '../../hooks/useToast';
import {
  formatVientianeDateTime,
  saveScopedDoc,
  writeAuditLog
} from '../../services/firestoreService';
import {
  getSmartNoticeSettingsSnapshot,
  subscribeSmartNoticeStore,
  type SmartNoticeSettings
} from '../../utils/smartNotice';
import type {
  GeofenceRecord,
  LanguageCode,
  OfficeRecord,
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

export const SystemSettingsModule: React.FC<{
  profile: UserProfile;
  lang: LanguageCode;
  offices: OfficeRecord[];
  geofences: GeofenceRecord[];
  systemSettings: SystemSettingRecord[];
}> = ({ profile, lang, offices, geofences, systemSettings }) => {
  const { t } = useTranslation();
  const { pushToast } = useToast();
  const isLo = lang === 'lo';

  const isSuper = profile.roleTemplate === 'SUPER_ADMIN';
  const [tab, setTab] = React.useState<'general' | 'attendance-policy' | 'notifications' | 'checklist'>('general');

  const getSetting = React.useCallback(
    (key: string, fallback: string) => systemSettings.find((s) => s.key === key)?.value || fallback,
    [systemSettings]
  );

  // General Organization Profile fields
  const [orgNameLo, setOrgNameLo] = React.useState(() => getSetting('org_name_lo', 'ລັດວິສາຫະກິດຖືຮຸ້ນລາວ (LHSE)'));
  const [orgNameEn, setOrgNameEn] = React.useState(() => getSetting('org_name_en', 'Lao State Enterprise Holding (LHSE)'));
  const [orgTimezone, setOrgTimezone] = React.useState(() => getSetting('org_timezone', 'Asia/Vientiane'));
  const [orgCurrency, setOrgCurrency] = React.useState(() => getSetting('org_currency', 'LAK'));
  const [orgDefaultLang, setOrgDefaultLang] = React.useState(() => getSetting('org_default_lang', 'lo'));
  const [orgFiscalYear, setOrgFiscalYear] = React.useState(() => getSetting('org_fiscal_year', '2026'));
  const [orgHqAddress, setOrgHqAddress] = React.useState(() =>
    getSetting('org_hq_address', 'ນະຄອນຫຼວງວຽງຈັນ, ສປປ ລາວ')
  );

  // Attendance & Workday Defaults
  const [workStartTime, setWorkStartTime] = React.useState(() => getSetting('work_start_time', '08:00'));
  const [workEndTime, setWorkEndTime] = React.useState(() => getSetting('work_end_time', '16:30'));
  const [workGraceMinutes, setWorkGraceMinutes] = React.useState(() => getSetting('work_grace_minutes', '15'));
  const [workBreakMinutes, setWorkBreakMinutes] = React.useState(() => getSetting('work_break_minutes', '60'));
  const [qrDefaultTtl, setQrDefaultTtl] = React.useState(() => getSetting('qr_default_ttl_minutes', '5'));

  // Org-wide Notification Preferences
  const [notifRetentionDays, setNotifRetentionDays] = React.useState(() => getSetting('notif_retention_days', '90'));
  const [notifDigestMode, setNotifDigestMode] = React.useState(() => getSetting('notif_digest_mode', 'REALTIME'));
  const [notifBannerLo, setNotifBannerLo] = React.useState(() =>
    getSetting('notif_banner_lo', `ລະບົບບໍລິຫານບຸກຄະລາກອນ ແລະ ເວລາເຮັດວຽກ LHSE ${APP_VERSION_LABEL}`)
  );
  const [notifBannerEn, setNotifBannerEn] = React.useState(() =>
    getSetting('notif_banner_en', `LHSE Smart-HR-Time Flow ${APP_VERSION_LABEL} Enterprise Platform`)
  );
  const [kpiMilestoneAlertsEnabled, setKpiMilestoneAlertsEnabled] = React.useState(
    () => getSetting('kpi_milestone_alerts_enabled', 'true') !== 'false'
  );
  const [kpiMilestoneAlertDays, setKpiMilestoneAlertDays] = React.useState(() =>
    getSetting('kpi_milestone_alert_days', '3')
  );

  const [savingSection, setSavingSection] = React.useState<string | null>(null);

  // Live Smart Notice audio/speech settings subscription
  const [smartSettings, setSmartSettings] = React.useState<SmartNoticeSettings>(() =>
    getSmartNoticeSettingsSnapshot()
  );

  React.useEffect(() => {
    const sync = () => setSmartSettings(getSmartNoticeSettingsSnapshot());
    const unsub = subscribeSmartNoticeStore(sync);
    return () => unsub();
  }, []);

  React.useEffect(() => {
    setOrgNameLo(getSetting('org_name_lo', 'ລັດວິສາຫະກິດຖືຮຸ້ນລາວ (LHSE)'));
    setOrgNameEn(getSetting('org_name_en', 'Lao State Enterprise Holding (LHSE)'));
    setOrgTimezone(getSetting('org_timezone', 'Asia/Vientiane'));
    setOrgCurrency(getSetting('org_currency', 'LAK'));
    setOrgDefaultLang(getSetting('org_default_lang', 'lo'));
    setOrgFiscalYear(getSetting('org_fiscal_year', '2026'));
    setOrgHqAddress(getSetting('org_hq_address', 'ນະຄອນຫຼວງວຽງຈັນ, ສປປ ລາວ'));
    setWorkStartTime(getSetting('work_start_time', '08:00'));
    setWorkEndTime(getSetting('work_end_time', '16:30'));
    setWorkGraceMinutes(getSetting('work_grace_minutes', '15'));
    setWorkBreakMinutes(getSetting('work_break_minutes', '60'));
    setQrDefaultTtl(getSetting('qr_default_ttl_minutes', '5'));
    setNotifRetentionDays(getSetting('notif_retention_days', '90'));
    setNotifDigestMode(getSetting('notif_digest_mode', 'REALTIME'));
    setNotifBannerLo(getSetting('notif_banner_lo', `ລະບົບບໍລິຫານບຸກຄະລາກອນ ແລະ ເວລາເຮັດວຽກ LHSE ${APP_VERSION_LABEL}`));
    setNotifBannerEn(getSetting('notif_banner_en', `LHSE Smart-HR-Time Flow ${APP_VERSION_LABEL} Enterprise Platform`));
    setKpiMilestoneAlertsEnabled(getSetting('kpi_milestone_alerts_enabled', 'true') !== 'false');
    setKpiMilestoneAlertDays(getSetting('kpi_milestone_alert_days', '3'));
  }, [getSetting]);

  const checklistState = React.useMemo(() => {
    const map: Record<string, boolean> = {};
    PRODUCTION_ACCEPTANCE_ITEMS.forEach((item) => {
      const rec = systemSettings.find((s) => s.key === item.key);
      map[item.key] = rec?.value === 'PASSED';
    });
    return map;
  }, [systemSettings]);

  const passedCount = Object.values(checklistState).filter(Boolean).length;
  const activeSettingsCount = systemSettings.filter((s) => s.status === 'ACTIVE').length;
  const latestUpdateAt = React.useMemo(() => {
    const sorted = [...systemSettings].sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
    return sorted[0]?.updatedAt || '';
  }, [systemSettings]);

  if (!isSuper) {
    return (
      <ErrorState
        title={isLo ? 'ບໍ່ມີສິດເຂົ້າເຖິງການຕັ້ງຄ່າລະບົບ' : 'Access Restricted'}
        message={
          isLo
            ? 'ສະເພາະຜູ້ດູແລລະບົບສູງສຸດ (SUPER_ADMIN) ເທົ່ານັ້ນທີ່ສາມາດແກ້ໄຂການຕັ້ງຄ່າລະບົບອົງກອນໄດ້.'
            : 'Only SUPER_ADMIN can configure enterprise-wide LHSE system settings.'
        }
      />
    );
  }

  const persistBatchSettings = async (
    sectionKey: string,
    auditAction: string,
    entries: Array<{ key: string; value: string }>,
    successMsgLo: string,
    successMsgEn: string
  ) => {
    setSavingSection(sectionKey);
    try {
      const now = new Date().toISOString();
      for (const item of entries) {
        await saveScopedDoc('system_settings', item.key, {
          id: item.key,
          organizationId: 'LHSE',
          key: item.key,
          value: String(item.value).trim().slice(0, 500),
          status: 'ACTIVE',
          updatedAt: now,
          updatedBy: profile.uid
        });
      }
      await writeAuditLog(
        profile,
        auditAction,
        'SYSTEM_SETTING',
        sectionKey,
        'SUCCESS',
        entries.map((e) => `${e.key}=${e.value}`).join(', ')
      );
      pushToast('success', isLo ? successMsgLo : successMsgEn);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Unable to save settings');
    } finally {
      setSavingSection(null);
    }
  };

  const handleSaveGeneral = async (e: React.FormEvent) => {
    e.preventDefault();
    await persistBatchSettings(
      'general',
      'SYSTEM_SETTINGS_GENERAL_UPDATED',
      [
        { key: 'org_name_lo', value: orgNameLo || 'ລັດວິສາຫະກິດຖືຮຸ້ນລາວ (LHSE)' },
        { key: 'org_name_en', value: orgNameEn || 'Lao State Enterprise Holding (LHSE)' },
        { key: 'org_timezone', value: orgTimezone || 'Asia/Vientiane' },
        { key: 'org_currency', value: orgCurrency || 'LAK' },
        { key: 'org_default_lang', value: orgDefaultLang || 'lo' },
        { key: 'org_fiscal_year', value: orgFiscalYear || '2026' },
        { key: 'org_hq_address', value: orgHqAddress || 'ນະຄອນຫຼວງວຽງຈັນ, ສປປ ລາວ' }
      ],
      'ບັນທຶກຂໍ້ມູນອົງກອນ ແລະ ການຕັ້ງຄ່າທົ່ວໄປສຳເລັດ',
      'Saved organization & general system settings'
    );
  };

  const handleSaveAttendancePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    const grace = Math.max(0, Math.min(60, Number(workGraceMinutes) || 15));
    const brk = Math.max(0, Math.min(180, Number(workBreakMinutes) || 60));
    const qrTtl = Math.max(1, Math.min(30, Number(qrDefaultTtl) || 5));
    setWorkGraceMinutes(String(grace));
    setWorkBreakMinutes(String(brk));
    setQrDefaultTtl(String(qrTtl));

    await persistBatchSettings(
      'attendance-policy',
      'SYSTEM_SETTINGS_ATTENDANCE_UPDATED',
      [
        { key: 'work_start_time', value: workStartTime || '08:00' },
        { key: 'work_end_time', value: workEndTime || '16:30' },
        { key: 'work_grace_minutes', value: String(grace) },
        { key: 'work_break_minutes', value: String(brk) },
        { key: 'qr_default_ttl_minutes', value: String(qrTtl) },
        { key: 'lhse_no_overtime_policy', value: 'ENFORCED' }
      ],
      'ບັນທຶກການຕັ້ງຄ່າເວລາເຮັດວຽກ ແລະ ນະໂຍບາຍສຳເລັດ',
      'Saved attendance & workday policy defaults'
    );
  };

  const handleSaveOrgNotifications = async (e: React.FormEvent) => {
    e.preventDefault();
    const retention = Math.max(7, Math.min(365, Number(notifRetentionDays) || 90));
    const milestoneDays = Math.max(1, Math.min(14, Math.trunc(Number(kpiMilestoneAlertDays) || 3)));
    setNotifRetentionDays(String(retention));
    setKpiMilestoneAlertDays(String(milestoneDays));

    await persistBatchSettings(
      'notifications',
      'SYSTEM_SETTINGS_NOTIFICATIONS_UPDATED',
      [
        { key: 'notif_retention_days', value: String(retention) },
        { key: 'notif_digest_mode', value: notifDigestMode },
        { key: 'notif_banner_lo', value: notifBannerLo },
        { key: 'notif_banner_en', value: notifBannerEn },
        { key: 'kpi_milestone_alerts_enabled', value: kpiMilestoneAlertsEnabled ? 'true' : 'false' },
        { key: 'kpi_milestone_alert_days', value: String(milestoneDays) }
      ],
      'ບັນທຶກການຕັ້ງຄ່າການແຈ້ງເຕືອນອົງກອນສຳເລັດ',
      'Saved organization notification preferences'
    );
  };

  const handleToggleChecklist = async (key: string) => {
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

  return (
    <div className="space-y-6">
      <ModuleBanner
        tone="navy"
        icon={<SlidersHorizontal className="w-5 h-5" />}
        title={t('modules.system-settings')}
        subtitle={
          isLo
            ? 'ຕັ້ງຄ່າຂໍ້ມູນອົງກອນ LHSE, ໂມງເຮັດວຽກ, ນະໂຍບາຍບໍ່ມີ OT, ລະບົບແຈ້ງເຕືອນ Smart Notice ແລະ ການກວດຮັບກ່ອນເປີດໃຊ້'
            : 'Enterprise Configuration for LHSE Organization, Workday & GPS Policy, Smart Notice & Release Readiness'
        }
        rightContent={
          <div className="px-3 py-1.5 rounded-md bg-white/95 dark:bg-slate-900/95 border border-white/40 dark:border-slate-700 shadow-xs">
            <StatusBadge
              status="ENFORCED"
              label={
                isLo
                  ? `Smart-HR-Time Flow ${APP_VERSION_LABEL} · ບໍ່ມີ OT`
                  : `Smart-HR-Time Flow ${APP_VERSION_LABEL} · No-OT`
              }
            />
          </div>
        }
      />

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          title={isLo ? 'ການຕັ້ງຄ່າທີ່ບັນທຶກໄວ້' : 'Stored Configurations'}
          value={systemSettings.length}
          subtitle={
            latestUpdateAt
              ? `${isLo ? 'ອັບເດດ' : 'Updated'} ${formatVientianeDateTime(latestUpdateAt)}`
              : isLo
              ? 'Cloud Firestore system_settings'
              : 'Persisted in Cloud Firestore'
          }
          tone="primary"
          icon={<SlidersHorizontal className="w-4 h-4" />}
        />
        <KpiCard
          title={isLo ? 'ການຕັ້ງຄ່າທີ່ເປີດໃຊ້ງານ' : 'Active Settings'}
          value={activeSettingsCount}
          subtitle={isLo ? `${offices.length} ສຳນັກງານ · ${geofences.length} ຈຸດ GPS` : `${offices.length} offices · ${geofences.length} geofences`}
          tone="info"
          icon={<Building2 className="w-4 h-4" />}
        />
        <KpiCard
          title={isLo ? 'ຄວາມພ້ອມເປີດໃຊ້ງານ' : 'Acceptance Checklist'}
          value={`${passedCount} / 20`}
          subtitle={isLo ? 'ລາຍການກວດຮັບກ່ອນເປີດໃຊ້ຈິງ' : 'Pre-production verification'}
          tone={passedCount === 20 ? 'success' : 'warning'}
          icon={<CheckSquare className="w-4 h-4" />}
        />
        <KpiCard
          title={isLo ? 'ນະໂຍບາຍລ່ວງເວລາ (OT)' : 'LHSE Overtime Policy'}
          value={isLo ? 'ບໍ່ອະນຸຍາດ' : 'DISABLED'}
          subtitle={isLo ? 'ລັອກຖາວອນຕາມລະບຽບ LHSE' : 'Permanently locked by policy'}
          tone="teal"
          icon={<Lock className="w-4 h-4" />}
        />
      </div>

      <Tabs
        activeId={tab}
        onChange={(id) => setTab(id as 'general' | 'attendance-policy' | 'notifications' | 'checklist')}
        items={[
          { id: 'general', label: isLo ? 'ຂໍ້ມູນອົງກອນ & ທົ່ວໄປ' : 'Organization & General' },
          { id: 'attendance-policy', label: isLo ? 'ໂມງເຮັດວຽກ, GPS & ນະໂຍບາຍ' : 'Attendance, GPS & Policy' },
          { id: 'notifications', label: isLo ? 'Smart Notice & ການແຈ້ງເຕືອນ' : 'Smart Notice & Notifications' },
          { id: 'checklist', label: isLo ? `ຂໍ້ມູນລະບົບ & ກວດຮັບ (${passedCount}/20)` : `System Info & Checklist (${passedCount}/20)` }
        ]}
      />

      {tab === 'general' && (
        <form
          onSubmit={handleSaveGeneral}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-5"
        >
          <div className="border-b border-slate-200 dark:border-slate-800 pb-3">
            <h3 className="text-base font-bold text-[#0B2447] dark:text-white flex items-center gap-2">
              <Building2 className="w-4 h-4 text-[#0755AD]" />
              {isLo ? 'ຂໍ້ມູນຫຼັກຂອງອົງກອນ (LHSE)' : 'Organization Master Profile (LHSE)'}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
              {isLo
                ? 'ກຳນົດຊື່ອົງກອນສອງພາສາ, ເຂດເວລາ, ສະກຸນເງິນ ແລະ ປີງົບປະມານສຳລັບລາຍງານທັງໝົດ'
                : 'Configure bilingual entity names, timezone, currency, and fiscal year across reports'}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Input
              label={isLo ? 'ຊື່ອົງກອນ (ພາສາລາວ)' : 'Organization Name (Lao)'}
              value={orgNameLo}
              onChange={(e) => setOrgNameLo(e.target.value)}
              required
            />
            <Input
              label={isLo ? 'ຊື່ອົງກອນ (ພາສາອັງກິດ)' : 'Organization Name (English)'}
              value={orgNameEn}
              onChange={(e) => setOrgNameEn(e.target.value)}
              required
            />
            <Select
              label={isLo ? 'ເຂດເວລາລະບົບ' : 'System Timezone'}
              value={orgTimezone}
              onChange={(e) => setOrgTimezone(e.target.value)}
              options={[{ value: 'Asia/Vientiane', label: 'Asia/Vientiane (UTC+07:00)' }]}
            />
            <Select
              label={isLo ? 'ສະກຸນເງິນຫຼັກ' : 'Primary Currency'}
              value={orgCurrency}
              onChange={(e) => setOrgCurrency(e.target.value)}
              options={[
                { value: 'LAK', label: isLo ? 'ກີບລາວ (LAK)' : 'Lao Kip (LAK)' },
                { value: 'USD', label: 'US Dollar (USD)' }
              ]}
            />
            <Select
              label={isLo ? 'ພາສາເລີ່ມຕົ້ນຂອງລະບົບ' : 'Default Platform Language'}
              value={orgDefaultLang}
              onChange={(e) => setOrgDefaultLang(e.target.value)}
              options={[
                { value: 'lo', label: 'ພາສາລາວ (Lao — Primary)' },
                { value: 'en', label: 'English (Secondary)' }
              ]}
            />
            <Input
              label={isLo ? 'ປີງົບປະມານປັດຈຸບັນ' : 'Active Fiscal Year'}
              value={orgFiscalYear}
              onChange={(e) => setOrgFiscalYear(e.target.value)}
            />
            <div className="md:col-span-2">
              <Input
                label={isLo ? 'ທີ່ຢູ່ສຳນັກງານໃຫຍ່ LHSE' : 'LHSE Headquarters Address'}
                value={orgHqAddress}
                onChange={(e) => setOrgHqAddress(e.target.value)}
              />
            </div>
          </div>

          <div className="flex justify-end pt-2 border-t border-slate-200 dark:border-slate-800">
            <Button type="submit" disabled={savingSection === 'general'}>
              <Save className="w-4 h-4" />
              {savingSection === 'general'
                ? isLo
                  ? 'ກຳລັງບັນທຶກ...'
                  : 'Saving...'
                : isLo
                ? 'ບັນທຶກຂໍ້ມູນອົງກອນ'
                : 'Save Organization Settings'}
            </Button>
          </div>
        </form>
      )}

      {tab === 'attendance-policy' && (
        <div className="space-y-6">
          {/* Immutable No-Overtime Policy Lock Banner */}
          <div className="bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-lg p-4 flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1 max-w-3xl">
              <div className="text-sm font-bold text-[#0F5C44] dark:text-emerald-200 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                {isLo
                  ? 'ນະໂຍບາຍ LHSE ບໍ່ອະນຸຍາດການເຮັດວຽກລ່ວງເວລາ (No-Overtime Policy)'
                  : 'LHSE No-Overtime Policy — Permanently Enforced'}
              </div>
              <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                {isLo
                  ? 'ລະບົບປິດການສ້າງຄຳຮ້ອງ OT, ການອະນຸມັດ OT ແລະ ການຄິດໄລ່ຄ່າລ່ວງເວລາໃນເງິນເດືອນທຸກພາກສ່ວນ. ໄລຍະເວລາເຮັດວຽກຖືກບັນທຶກແຍກຕ່າງຫາກຈາກຄ່າຕອບແທນ ແລະ ຂໍ້ມູນປະຫວັດເກົ່າຖືກຮັກສາໄວ້ແບບອ່ານຢ່າງດຽວ.'
                  : 'Overtime requests, approvals, and overtime payroll payouts are permanently disabled across LHSE. Attendance duration remains independent from overtime compensation while historical records stay preserved.'}
              </p>
            </div>
            <StatusBadge status="ENFORCED" label={isLo ? 'ລັອກຖາວອນ' : 'LOCKED'} />
          </div>

          <form
            onSubmit={handleSaveAttendancePolicy}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-5"
          >
            <div className="border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-base font-bold text-[#0B2447] dark:text-white flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#0755AD]" />
                {isLo ? 'ຄ່າເລີ່ມຕົ້ນໂມງເຮັດວຽກ & ການລົງເວລາ' : 'Standard Workday & Attendance Defaults'}
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <Input
                label={isLo ? 'ເວລາເຂົ້າວຽກມາດຕະຖານ' : 'Standard Start Time'}
                type="time"
                value={workStartTime}
                onChange={(e) => setWorkStartTime(e.target.value)}
              />
              <Input
                label={isLo ? 'ເວລາເລີກວຽກມາດຕະຖານ' : 'Standard End Time'}
                type="time"
                value={workEndTime}
                onChange={(e) => setWorkEndTime(e.target.value)}
              />
              <Input
                label={isLo ? 'ເວລາຜ່ອນຜັນມາຊ້າ (ນາທີ)' : 'Late Grace Period (minutes)'}
                type="number"
                min={0}
                max={60}
                value={workGraceMinutes}
                onChange={(e) => setWorkGraceMinutes(e.target.value)}
              />
              <Input
                label={isLo ? 'ເວລາພັກທ່ຽງ (ນາທີ)' : 'Lunch Break Duration (minutes)'}
                type="number"
                min={0}
                max={180}
                value={workBreakMinutes}
                onChange={(e) => setWorkBreakMinutes(e.target.value)}
              />
              <Input
                label={isLo ? 'ອາຍຸ QR ລົງເວລາເລີ່ມຕົ້ນ (ນາທີ)' : 'Default QR Session TTL (minutes)'}
                type="number"
                min={1}
                max={30}
                value={qrDefaultTtl}
                onChange={(e) => setQrDefaultTtl(e.target.value)}
              />
            </div>

            <div className="flex justify-end pt-2 border-t border-slate-200 dark:border-slate-800">
              <Button type="submit" disabled={savingSection === 'attendance-policy'}>
                <Save className="w-4 h-4" />
                {savingSection === 'attendance-policy'
                  ? isLo
                    ? 'ກຳລັງບັນທຶກ...'
                    : 'Saving...'
                  : isLo
                  ? 'ບັນທຶກນະໂຍບາຍເວລາເຮັດວຽກ'
                  : 'Save Attendance Defaults'}
              </Button>
            </div>
          </form>

          {/* Configured LHSE GPS Geofences Reference */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-3">
            <h3 className="text-sm font-bold text-[#0B2447] dark:text-white flex items-center gap-2">
              <MapPin className="w-4 h-4 text-[#0755AD]" />
              {isLo ? 'ພິກັດ GPS ສຳນັກງານ LHSE ທີ່ລົງທະບຽນ' : 'Registered LHSE GPS Office Geofences'}
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              {geofences.length > 0 ? (
                geofences.map((g) => (
                  <div
                    key={g.id}
                    className="p-3.5 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900 dark:text-white">
                        {isLo ? g.nameLo : g.nameEn}
                      </span>
                      <StatusBadge status={g.status} />
                    </div>
                    <div className="font-mono-tabular text-slate-600 dark:text-slate-300">
                      {g.latitude.toFixed(6)}, {g.longitude.toFixed(6)} · {g.radiusMeters}m
                    </div>
                  </div>
                ))
              ) : (
                <div className="text-slate-600 dark:text-slate-400">
                  VTE-HQ: 17.967233, 102.615733 · 10m strict policy
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {tab === 'notifications' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Embedded Smart Notice Audio & Speech Settings Panel */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
            <div className="border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-base font-bold text-[#0B2447] dark:text-white flex items-center gap-2">
                <BellRing className="w-4 h-4 text-[#0755AD]" />
                {isLo ? 'ຕັ້ງຄ່າສຽງ & ການອ່ານ Smart Notice' : 'Smart Notice Audio & Speech Preferences'}
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                {isLo
                  ? 'ປັບແຕ່ງໂທນສຽງ, ລະດັບຄວາມດັງ, Pop-Up ແລະ ສຽງອ່ານອັດຕະໂນມັດສຳລັບອຸປະກອນນີ້'
                  : 'Customize alert chimes, remote colleague volumes, pop-ups, and spoken announcements'}
              </p>
            </div>
            <SmartNoticeAudioSettingsPanel settings={smartSettings} lang={lang} />
          </div>

          {/* Organization-wide Notification Governance */}
          <form
            onSubmit={handleSaveOrgNotifications}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4 h-fit"
          >
            <div className="border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-base font-bold text-[#0B2447] dark:text-white">
                {isLo ? 'ນະໂຍບາຍການແຈ້ງເຕືອນລະດັບອົງກອນ' : 'Organization Notification Policy'}
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                {isLo
                  ? 'ກຳນົດໄລຍະເກັບຮັກສາການແຈ້ງເຕືອນ ແລະ ຂໍ້ຄວາມປະກາດລະບົບ'
                  : 'Configure notification retention and enterprise broadcast text'}
              </p>
            </div>

            <Input
              label={isLo ? 'ໄລຍະເກັບຮັກສາປະຫວັດແຈ້ງເຕືອນ (ວັນ · 7–365)' : 'Notification Retention Period (days · 7–365)'}
              type="number"
              min={7}
              max={365}
              value={notifRetentionDays}
              onChange={(e) => setNotifRetentionDays(e.target.value)}
            />
            <Select
              label={isLo ? 'ຮູບແບບການສົ່ງແຈ້ງເຕືອນ' : 'Delivery Mode'}
              value={notifDigestMode}
              onChange={(e) => setNotifDigestMode(e.target.value)}
              options={[
                { value: 'REALTIME', label: isLo ? 'ແບບສົດທັນທີ (Real-time Smart Notice)' : 'Real-Time Smart Notice' },
                { value: 'HOURLY', label: isLo ? 'ສະຫຼຸບທຸກຊົ່ວໂມງ' : 'Hourly Digest' },
                { value: 'DAILY', label: isLo ? 'ສະຫຼຸບປະຈຳວັນ' : 'Daily Digest' }
              ]}
            />
            <Input
              label={isLo ? 'ຂໍ້ຄວາມປະກາດອົງກອນ (ພາສາລາວ)' : 'System Announcement Text (Lao)'}
              value={notifBannerLo}
              onChange={(e) => setNotifBannerLo(e.target.value)}
            />
            <Input
              label={isLo ? 'ຂໍ້ຄວາມປະກາດອົງກອນ (ພາສາອັງກິດ)' : 'System Announcement Text (English)'}
              value={notifBannerEn}
              onChange={(e) => setNotifBannerEn(e.target.value)}
            />

            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3">
              <div className="text-xs font-semibold text-[#0B2447] dark:text-slate-200">
                {isLo
                  ? 'ແຈ້ງເຕືອນກຳນົດ Milestone KPI ປະຈຳເດືອນອັດຕະໂນມັດ'
                  : 'Automated Monthly KPI Milestone Deadline Alerts'}
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={kpiMilestoneAlertsEnabled}
                  onChange={(e) => setKpiMilestoneAlertsEnabled(e.target.checked)}
                  className="rounded border-slate-300 dark:border-slate-700 text-[#0755AD] focus:ring-[#0755AD]/30"
                />
                <span>
                  {isLo
                    ? 'ເປີດການແຈ້ງເຕືອນອັດຕະໂນມັດໃນແອັບ ເມື່ອ Milestone ປະຈຳເດືອນໃກ້ຄົບກຳນົດ'
                    : 'Automatically send in-app alerts when monthly KPI milestones approach their deadline'}
                </span>
              </label>
              <Input
                label={
                  isLo
                    ? 'ແຈ້ງເຕືອນລ່ວງໜ້າກ່ອນຄົບກຳນົດ (ວັນ · 1–14)'
                    : 'Milestone Deadline Lead Time (days · 1–14)'
                }
                type="number"
                min={1}
                max={14}
                value={kpiMilestoneAlertDays}
                onChange={(e) => setKpiMilestoneAlertDays(e.target.value)}
                disabled={!kpiMilestoneAlertsEnabled}
              />
            </div>

            <div className="flex justify-end pt-2 border-t border-slate-200 dark:border-slate-800">
              <Button type="submit" disabled={savingSection === 'notifications'}>
                <Save className="w-4 h-4" />
                {savingSection === 'notifications'
                  ? isLo
                    ? 'ກຳລັງບັນທຶກ...'
                    : 'Saving...'
                  : isLo
                  ? 'ບັນທຶກການຕັ້ງຄ່າແຈ້ງເຕືອນ'
                  : 'Save Notification Policy'}
              </Button>
            </div>
          </form>
        </div>
      )}

      {tab === 'checklist' && (
        <div className="space-y-6">
          {/* Platform Info Strip */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5">
            <h3 className="text-sm font-bold text-[#0B2447] dark:text-white mb-3">
              {isLo ? 'ຂໍ້ມູນສະພາບແວດລ້ອມລະບົບ' : 'Platform Environment Summary'}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
              <div>
                <div className="text-slate-500 dark:text-slate-400">{isLo ? 'ລຸ້ນລະບົບ' : 'Platform Version'}</div>
                <div className="font-mono-tabular font-bold text-slate-900 dark:text-white mt-0.5">
                  Smart-HR-Time Flow {APP_VERSION_LABEL}
                </div>
              </div>
              <div>
                <div className="text-slate-500 dark:text-slate-400">{isLo ? 'ອົງກອນ' : 'Tenant Organization'}</div>
                <div className="font-semibold text-slate-900 dark:text-white mt-0.5">LHSE · ລັດວິສາຫະກິດຖືຮຸ້ນລາວ</div>
              </div>
              <div>
                <div className="text-slate-500 dark:text-slate-400">{isLo ? 'ຖານຂໍ້ມູນ' : 'Database Engine'}</div>
                <div className="font-mono-tabular font-semibold text-slate-900 dark:text-white mt-0.5">
                  Cloud Firestore (Default-Deny)
                </div>
              </div>
              <div>
                <div className="text-slate-500 dark:text-slate-400">{isLo ? 'ຜູ້ດູແລລະບົບປັດຈຸບັນ' : 'Active Administrator'}</div>
                <div className="font-semibold text-slate-900 dark:text-white mt-0.5 truncate">{profile.email}</div>
              </div>
            </div>
          </div>

          {/* 20-Point Production Acceptance Checklist */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-bold flex items-center gap-2 text-[#0B2447] dark:text-white">
                  <CheckSquare className="w-4 h-4 text-[#0755AD]" />
                  {isLo ? 'ລາຍການກວດຮັບກ່ອນເປີດໃຊ້ງານຈິງ (20 ຂໍ້)' : 'Production Acceptance Checklist (20 Points)'}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                  {isLo
                    ? `ຄວາມຄືບໜ້າການກວດຮັບ: ${passedCount}/20 · ບັນທຶກລົງ system_settings ພ້ອມ Audit Log`
                    : `Verification progress: ${passedCount}/20 · Saved to system_settings with audit trail`}
                </p>
              </div>
              <StatusBadge
                status={passedCount === 20 ? 'PASS' : 'NEEDS_APPROVAL'}
                label={passedCount === 20 ? (isLo ? 'ພ້ອມເປີດໃຊ້ 100%' : 'READY 100%') : `${passedCount} / 20`}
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
                      onChange={() => void handleToggleChecklist(item.key)}
                      className="w-4 h-4 accent-[#0755AD]"
                    />
                    <span className="flex-1 text-slate-800 dark:text-slate-200">
                      {isLo ? item.labelLo : item.labelEn}
                    </span>
                    <StatusBadge
                      status={checked ? 'PASS' : 'NEEDS_TESTING'}
                      label={checked ? (isLo ? 'ຜ່ານ' : 'PASS') : isLo ? 'ລໍຖ້າ' : 'PENDING'}
                    />
                  </label>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
