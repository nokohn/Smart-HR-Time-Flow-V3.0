import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  UserCheck,
  Contact,
  Bell,
  BellRing,
  Volume2,
  VolumeX,
  CheckCheck,
  Trash2,
  Sun,
  Moon,
  Globe,
  Menu,
  X,
  ChevronDown,
  ChevronRight,
  LogOut,
  Building2,
  PanelLeftClose,
  PanelLeftOpen,
  SlidersHorizontal
} from 'lucide-react';
import type {
  HrmSubmoduleId,
  LanguageCode,
  MainModuleId,
  NotificationRecord,
  OrganizationalUnit,
  ThemeMode,
  UserProfile
} from '../types/enterprise';
import { Drawer, SearchBox, StatusBadge } from '../components/ui';
import { LhseLogo } from '../components/brand/LhseLogo';
import { SmartNoticeAudioSettingsPanel } from '../components/ui/SmartNoticeAudioSettingsPanel';
import { HRM_SUBMODULE_ICONS, MAIN_MODULE_ICONS } from '../config/moduleIcons';
import { formatDepartmentCode, formatVientianeDateTime } from '../services/firestoreService';
import { translateDomainEnum, translateRole } from '../utils/laoLabels';
import { DepartmentQuickSelect } from './DepartmentQuickSelect';
import {
  clearSmartNoticeFeed,
  dispatchSmartNotice,
  getSmartNoticeFeedSnapshot,
  getSmartNoticeSettingsSnapshot,
  markAllSmartNoticesRead,
  markSmartNoticeRead,
  playSmartNoticeSound,
  subscribeSmartNoticeStore,
  updateSmartNoticeSettings,
  type SmartNoticeItem,
  type SmartNoticeSettings
} from '../utils/smartNotice';

export const HRM_SUBMODULES: Array<{ id: HrmSubmoduleId }> = [
  { id: 'hr-overview' },
  { id: 'employees' },
  { id: 'personal-profile' },
  { id: 'employee-import' },
  { id: 'departments' },
  { id: 'org-chart' },
  { id: 'positions' },
  { id: 'employment-contracts' },
  { id: 'transfers-appointments' },
  { id: 'attendance' },
  { id: 'work-shifts' },
  { id: 'holidays' },
  { id: 'leave' },
  { id: 'payroll' },
  { id: 'payslips' },
  { id: 'kpi' },
  { id: 'training' },
  { id: 'welfare' },
  { id: 'business-travel' },
  { id: 'hrm-reports' }
];

const MODULE_IDS: MainModuleId[] = [
  'hub',
  'dashboard',
  'hrm',
  'documents',
  'procurement',
  'contracts',
  'assets',
  'fleet',
  'it-office',
  'meetings',
  'lhse-meetings',
  'new-year-events',
  'imports',
  'reports',
  'access-permissions',
  'user-access',
  'security-system',
  'system-settings',
  'admin',
  'audit',
  'approvals',
  'portal'
];

export const AppShell: React.FC<{
  profile: UserProfile;
  units: OrganizationalUnit[];
  activeModule: MainModuleId;
  activeHrmSub: HrmSubmoduleId;
  onNavigate: (moduleId: MainModuleId, hrmSub?: HrmSubmoduleId) => void;
  selectedDepartment: string;
  onDepartmentChange: (deptId: string) => void;
  departmentHeadcounts?: Record<string, number>;
  globalSearch: string;
  onGlobalSearchChange: (q: string) => void;
  lang: LanguageCode;
  onToggleLang: () => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  notifications: NotificationRecord[];
  onMarkNotificationRead: (id: string) => void;
  onSignOut: () => void;
  children: React.ReactNode;
}> = ({
  profile,
  units,
  activeModule,
  activeHrmSub,
  onNavigate,
  selectedDepartment,
  onDepartmentChange,
  departmentHeadcounts,
  globalSearch,
  onGlobalSearchChange,
  lang,
  onToggleLang,
  theme,
  onToggleTheme,
  notifications,
  onMarkNotificationRead,
  onSignOut,
  children
}) => {
  const { t } = useTranslation();
  const [sidebarCollapsed, setSidebarCollapsed] = React.useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);
  const [hrmExpanded, setHrmExpanded] = React.useState(true);
  const [notifOpen, setNotifOpen] = React.useState(false);
  const [notifDrawerView, setNotifDrawerView] = React.useState<'FEED' | 'AUDIO_SETTINGS'>('FEED');
  const [notifTab, setNotifTab] = React.useState<'ALL' | 'ACTIVITY' | 'SYSTEM'>('ALL');
  const [profileMenuOpen, setProfileMenuOpen] = React.useState(false);
  const [smartSettings, setSmartSettings] = React.useState<SmartNoticeSettings>(() =>
    getSmartNoticeSettingsSnapshot()
  );
  const [smartFeed, setSmartFeed] = React.useState<SmartNoticeItem[]>(() =>
    getSmartNoticeFeedSnapshot()
  );

  React.useEffect(() => {
    return subscribeSmartNoticeStore(() => {
      setSmartSettings(getSmartNoticeSettingsSnapshot());
      setSmartFeed(getSmartNoticeFeedSnapshot());
    });
  }, []);

  const visibleModules = MODULE_IDS.filter(
    (id) => id === 'hub' || profile.allowedModules.includes(id)
  );
  const systemUnreadCount = notifications.filter((n) => !n.isRead).length;
  const activityUnreadCount = smartFeed.filter((item) => !item.isRead).length;
  const unreadCount = systemUnreadCount + activityUnreadCount;
  const authorizedModuleCount = visibleModules.filter((id) => id !== 'hub').length;

  const activeModuleMeta = MAIN_MODULE_ICONS[activeModule];
  const ActiveModuleIcon = activeModuleMeta.icon;
  const activeSubMeta = HRM_SUBMODULE_ICONS[activeHrmSub];
  const ActiveSubIcon = activeSubMeta.icon;

  const renderNavContent = (isMobile: boolean) => (
    <nav aria-label="Primary Navigation" className="flex-1 overflow-y-auto px-2.5 py-3 space-y-1">
      {visibleModules.map((modId) => {
        const meta = MAIN_MODULE_ICONS[modId];
        const Icon = meta.icon;
        const isActive = activeModule === modId;
        const isHrm = modId === 'hrm';
        const showLabels = !sidebarCollapsed || isMobile;
        return (
          <div key={modId} className="space-y-0.5">
            <button
              type="button"
              title={!showLabels ? t(`modules.${modId}`) : undefined}
              onClick={() => {
                if (isHrm) {
                  setHrmExpanded((e) => !e);
                  onNavigate('hrm', activeHrmSub);
                } else {
                  onNavigate(modId);
                  if (isMobile) setMobileMenuOpen(false);
                }
              }}
              className={`group w-full flex items-center ${
                showLabels ? 'gap-2.5 px-2.5' : 'justify-center px-1.5'
              } py-2 rounded-lg text-[13px] font-medium transition-all text-left ${
                isActive
                  ? 'bg-gradient-to-r from-[#0755AD] to-[#136BC9] text-white font-semibold shadow-sm ring-1 ring-white/20'
                  : 'text-slate-100 hover:bg-white/10 hover:text-white'
              }`}
            >
              <span
                className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-transform duration-150 group-hover:scale-105 ${
                  isActive ? meta.sidebarActiveBadge : meta.sidebarBadge
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
              </span>
              {showLabels && (
                <>
                  <span className="flex-1 truncate">{t(`modules.${modId}`)}</span>
                  {isHrm && (
                    hrmExpanded ? (
                      <ChevronDown className="w-4 h-4 shrink-0 text-white/90" />
                    ) : (
                      <ChevronRight className="w-4 h-4 shrink-0 text-white/90" />
                    )
                  )}
                </>
              )}
            </button>

            {isHrm && hrmExpanded && showLabels && (
              <div className="ml-4 pl-2.5 border-l border-white/15 space-y-0.5 pt-1 pb-1">
                {HRM_SUBMODULES.map((sub) => {
                  const subMeta = HRM_SUBMODULE_ICONS[sub.id];
                  const SubIcon = subMeta.icon;
                  const subActive = activeModule === 'hrm' && activeHrmSub === sub.id;
                  return (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => {
                        onNavigate('hrm', sub.id);
                        if (isMobile) setMobileMenuOpen(false);
                      }}
                      className={`group w-full flex items-center gap-2 text-left px-2 py-1.5 rounded-md text-xs transition-colors ${
                        subActive
                          ? 'bg-[#2196D3]/30 text-white font-semibold ring-1 ring-[#2196D3]/45'
                          : 'text-slate-100/95 hover:text-white hover:bg-white/10'
                      }`}
                    >
                      <span
                        className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 ${
                          subActive ? subMeta.sidebarActiveBadge : subMeta.sidebarBadge
                        }`}
                      >
                        <SubIcon className="w-3.5 h-3.5 shrink-0" />
                      </span>
                      <span className="truncate">{t(`hrmSub.${sub.id}`)}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen flex bg-[#F3F6FA] dark:bg-slate-950 text-slate-900 dark:text-slate-50">
      {/* Desktop / Tablet Sidebar */}
      <aside
        className={`hidden md:flex flex-col bg-gradient-to-b from-[#091D3A] via-[#0B2447] to-[#081A33] text-white shrink-0 transition-all duration-200 border-r border-slate-800/90 ${
          sidebarCollapsed ? 'w-[72px]' : 'w-[284px]'
        }`}
      >
        <div className="h-14 px-3 flex items-center justify-between border-b border-white/15">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-full bg-white ring-1 ring-white/40 shadow-sm flex items-center justify-center shrink-0 p-0.5">
              <LhseLogo size={32} />
            </div>
            {!sidebarCollapsed && (
              <div className="min-w-0">
                <span className="block font-bold text-sm text-white tracking-tight truncate leading-tight">
                  {t('app.name')}
                </span>
                <span className="block text-xs text-sky-200 font-medium truncate">
                  {t('app.orgShort')}
                </span>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            aria-label="Toggle sidebar"
            className="p-1.5 rounded-md hover:bg-white/15 text-slate-100 transition-colors"
          >
            {sidebarCollapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
          </button>
        </div>

        {renderNavContent(false)}

        {!sidebarCollapsed && (
          <div className="p-3 border-t border-white/15 text-xs text-slate-100 space-y-0.5 bg-black/15">
            <div className="font-semibold text-white truncate">{t('app.orgShort')}</div>
            <div className="truncate text-sky-200 text-xs">{translateRole(profile.roleTemplate, lang)}</div>
          </div>
        )}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden bg-slate-950/60" role="dialog" aria-modal="true">
          <aside className="w-72 bg-gradient-to-b from-[#091D3A] via-[#0B2447] to-[#081A33] text-white flex flex-col h-full">
            <div className="h-14 px-4 flex items-center justify-between border-b border-white/10">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-full bg-white ring-1 ring-white/40 shadow-sm flex items-center justify-center shrink-0 p-0.5">
                  <LhseLogo size={32} />
                </div>
                <span className="font-bold text-sm">{t('app.name')}</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="p-1.5 rounded-md hover:bg-white/10"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {renderNavContent(true)}
          </aside>
          <div className="flex-1" onClick={() => setMobileMenuOpen(false)} />
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Navigation Bar */}
        <header className="sticky top-0 z-30 h-14 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xs border-b border-slate-200 dark:border-slate-800 px-3 sm:px-6 flex items-center justify-between gap-3">
          {/* Left: Mobile Menu Trigger + Breadcrumbs with Active Module Icon */}
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="md:hidden p-2 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Menu className="w-5 h-5" />
            </button>

            <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs min-w-0">
              <span className="font-bold text-[#0B2447] dark:text-slate-100 whitespace-nowrap">
                {t('app.orgShort')}
              </span>
              <span className="text-slate-300 dark:text-slate-600">/</span>
              <span className="inline-flex items-center gap-1.5 min-w-0">
                <span
                  className={`w-6 h-6 rounded-md flex items-center justify-center shrink-0 ${activeModuleMeta.surfaceBadge}`}
                >
                  <ActiveModuleIcon className="w-3.5 h-3.5 shrink-0" />
                </span>
                <span className="text-slate-800 dark:text-slate-200 truncate font-semibold">
                  {t(`modules.${activeModule}`)}
                </span>
              </span>
              {activeModule === 'hrm' && (
                <>
                  <span className="text-slate-300 dark:text-slate-600 hidden sm:inline">/</span>
                  <span className={`hidden sm:inline-flex items-center gap-1.5 min-w-0 font-semibold ${activeSubMeta.accentText}`}>
                    <ActiveSubIcon className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{t(`hrmSub.${activeHrmSub}`)}</span>
                  </span>
                </>
              )}
            </nav>
          </div>

          {/* Right: Department Scope + Search + Controls */}
          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden lg:block w-52">
              <SearchBox
                value={globalSearch}
                onChange={onGlobalSearchChange}
                placeholder={t('common.searchPlaceholder')}
              />
            </div>

            <div className="hidden sm:block">
              <DepartmentQuickSelect
                profile={profile}
                units={units}
                selectedDepartment={selectedDepartment}
                onDepartmentChange={onDepartmentChange}
                lang={lang}
                departmentHeadcounts={departmentHeadcounts}
                moduleCount={authorizedModuleCount}
              />
            </div>

            <button
              type="button"
              onClick={onToggleLang}
              className="h-9 px-2.5 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100 rounded-md border border-slate-300 dark:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <Globe className="w-3.5 h-3.5 text-[#0755AD] dark:text-sky-400" />
              <span>{lang === 'lo' ? 'ລາວ' : 'EN'}</span>
            </button>

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label="Toggle light/dark theme"
              className="h-9 w-9 inline-flex items-center justify-center rounded-md border border-slate-300 dark:border-slate-600 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0"
            >
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => setNotifOpen(true)}
              aria-label={`Smart Notice — ${t('common.notifications')}`}
              title={
                lang === 'lo'
                  ? `Smart Notice (${smartSettings.soundEnabled ? 'ເປີດສຽງແລ້ວ' : 'ປິດສຽງ'})`
                  : `Smart Notice (${smartSettings.soundEnabled ? 'Sound On' : 'Muted'})`
              }
              className="relative h-9 px-2.5 inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-600 text-slate-900 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-mono-tabular shrink-0 cursor-pointer"
            >
              {smartSettings.soundEnabled ? (
                <BellRing className="w-4 h-4 text-[#0755AD] dark:text-sky-400" />
              ) : (
                <Bell className="w-4 h-4 text-slate-500 dark:text-slate-400" />
              )}
              {unreadCount > 0 && <span className="text-[#C52828] dark:text-rose-300 font-bold">{unreadCount}</span>}
            </button>

            {/* Profile Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setProfileMenuOpen((p) => !p)}
                className="h-9 px-2.5 inline-flex items-center gap-2 rounded-md border border-slate-300 dark:border-slate-600 text-slate-900 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs whitespace-nowrap shrink-0"
              >
                <span className="font-semibold max-w-[120px] truncate">{profile.displayName}</span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300" />
              </button>

              {profileMenuOpen && (
                <div className="absolute right-0 mt-1.5 w-68 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg p-3 z-50 space-y-2.5 shadow-md">
                  <div className="space-y-0.5 border-b border-slate-200 dark:border-slate-800 pb-2.5">
                    <div className="text-xs font-bold text-slate-950 dark:text-white truncate">{profile.displayName}</div>
                    <div className="text-xs text-slate-600 dark:text-slate-300 truncate">{profile.email}</div>
                    <div className="flex items-center gap-2 pt-1 text-xs font-medium text-slate-700 dark:text-slate-200">
                      <span>{translateRole(profile.roleTemplate, lang)}</span>
                      <span>·</span>
                      <span>{units.find((u) => u.departmentId === profile.departmentId)?.[lang === 'lo' ? 'nameLo' : 'nameEn'] || formatDepartmentCode(profile.departmentId)}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      if (profile.allowedModules.includes('hrm')) {
                        onNavigate('hrm', 'personal-profile');
                      } else {
                        onNavigate('personal-profile');
                      }
                    }}
                    className="w-full text-left px-2.5 py-2 text-xs font-medium text-slate-900 dark:text-slate-100 rounded hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                  >
                    <Contact className="w-4 h-4 text-[#0755AD] dark:text-sky-400" />
                    <span>{t('modules.personal-profile')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      onNavigate('portal');
                    }}
                    className="w-full text-left px-2.5 py-2 text-xs font-medium text-slate-900 dark:text-slate-100 rounded hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                  >
                    <UserCheck className="w-4 h-4" />
                    <span>{t('modules.portal')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      onSignOut();
                    }}
                    className="w-full text-left px-2.5 py-2 text-xs font-semibold rounded text-[#C52828] dark:text-rose-300 hover:bg-red-50 dark:hover:bg-red-950/40 flex items-center gap-2"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>{t('auth.signOut')}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Mobile Search & Dept Filter Strip */}
        <div className="lg:hidden px-3 py-2 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex flex-wrap gap-2 no-print">
          <div className="flex-1 min-w-[180px]">
            <SearchBox
              value={globalSearch}
              onChange={onGlobalSearchChange}
              placeholder={t('common.searchPlaceholder')}
            />
          </div>
          <div className="sm:hidden">
            <DepartmentQuickSelect
              profile={profile}
              units={units}
              selectedDepartment={selectedDepartment}
              onDepartmentChange={onDepartmentChange}
              lang={lang}
              departmentHeadcounts={departmentHeadcounts}
              moduleCount={authorizedModuleCount}
              compact
            />
          </div>
        </div>

        {/* Main Viewport */}
        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto overflow-x-hidden">
          {children}
        </main>
      </div>

      {/* Smart Notice Center Drawer */}
      <Drawer
        open={notifOpen}
        onClose={() => setNotifOpen(false)}
        title={lang === 'lo' ? `Smart Notice · ${t('common.notifications')}` : `Smart Notice · ${t('common.notifications')}`}
      >
        <div className="space-y-4">
          {/* Primary Smart Notice Drawer View Switcher: Activity Feed vs. Audio & Speech Preferences */}
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700/80">
            <button
              type="button"
              onClick={() => setNotifDrawerView('FEED')}
              className={`flex-1 h-8 px-3 inline-flex items-center justify-center gap-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                notifDrawerView === 'FEED'
                  ? 'bg-white dark:bg-slate-900 text-[#0B2447] dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <BellRing className="w-3.5 h-3.5" />
              <span>
                {lang === 'lo' ? 'ລາຍການແຈ້ງເຕືອນ' : 'Activity Feed'}
                {unreadCount > 0 ? ` (${unreadCount})` : ''}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setNotifDrawerView('AUDIO_SETTINGS')}
              className={`flex-1 h-8 px-3 inline-flex items-center justify-center gap-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                notifDrawerView === 'AUDIO_SETTINGS'
                  ? 'bg-white dark:bg-slate-900 text-[#0B2447] dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>{lang === 'lo' ? 'ຕັ້ງຄ່າສຽງ & ສຽງອ່ານ' : 'Audio & Speech'}</span>
            </button>
          </div>

          {notifDrawerView === 'AUDIO_SETTINGS' ? (
            <SmartNoticeAudioSettingsPanel settings={smartSettings} lang={lang} />
          ) : (
            <>
              {/* Compact Quick Audio Action Bar */}
              <div className="pb-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const nextEnabled = !smartSettings.soundEnabled;
                    updateSmartNoticeSettings({ soundEnabled: nextEnabled });
                    if (nextEnabled) {
                      playSmartNoticeSound('incoming', { force: true, source: 'REMOTE' });
                    }
                  }}
                  className={`h-8 px-3 inline-flex items-center gap-1.5 rounded-md border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    smartSettings.soundEnabled
                      ? 'bg-[#0755AD] text-white border-[#0755AD]'
                      : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-600'
                  }`}
                >
                  {smartSettings.soundEnabled ? (
                    <Volume2 className="w-3.5 h-3.5" />
                  ) : (
                    <VolumeX className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {lang === 'lo'
                      ? smartSettings.soundEnabled
                        ? `ສຽງ: ${Math.round(smartSettings.remoteVolume * 100)}%`
                        : 'ສຽງ: ປິດ'
                      : smartSettings.soundEnabled
                        ? `Sound: ${Math.round(smartSettings.remoteVolume * 100)}%`
                        : 'Sound: Muted'}
                  </span>
                </button>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      playSmartNoticeSound('incoming', { force: true, source: 'REMOTE' });
                      dispatchSmartNotice({
                        kind: 'incoming',
                        category: 'SYSTEM',
                        message:
                          lang === 'lo'
                            ? 'ທົດສອບ Smart Notice — ປັອບອັບຂໍ້ຄວາມ ແລະ ສຽງແຈ້ງເຕືອນພ້ອມໃຊ້ງານແລ້ວ'
                            : 'Smart Notice Test — Activity pop-up banner and audible chime are active',
                        source: 'REMOTE',
                        showBanner: true,
                        playSound: false
                      });
                    }}
                    className="h-8 px-2.5 inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <BellRing className="w-3.5 h-3.5 text-[#0755AD] dark:text-sky-400" />
                    <span>{lang === 'lo' ? 'ທົດສອບ' : 'Test'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setNotifDrawerView('AUDIO_SETTINGS')}
                    className="h-8 px-2.5 inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    <span>{lang === 'lo' ? 'ປັບແຕ່ງສຽງ' : 'Customize'}</span>
                  </button>
                </div>
              </div>

              {/* Filter Tabs & Bulk Actions */}
              <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
              {(
                [
                  { id: 'ALL', label: lang === 'lo' ? 'ທັງໝົດ' : 'All' },
                  { id: 'ACTIVITY', label: lang === 'lo' ? `ການເຄື່ອນໄຫວ (${smartFeed.length})` : `Activity (${smartFeed.length})` },
                  { id: 'SYSTEM', label: lang === 'lo' ? `ລະບົບ (${notifications.length})` : `System (${notifications.length})` }
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setNotifTab(tab.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    notifTab === tab.id
                      ? 'bg-white dark:bg-slate-900 text-slate-950 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    markAllSmartNoticesRead();
                    notifications.filter((n) => !n.isRead).forEach((n) => onMarkNotificationRead(n.id));
                  }}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#0755AD] dark:text-sky-300 hover:underline cursor-pointer"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  <span>{lang === 'lo' ? 'ອ່ານທັງໝົດ' : 'Mark all read'}</span>
                </button>
              )}
              {smartFeed.length > 0 && (
                <button
                  type="button"
                  onClick={() => clearSmartNoticeFeed()}
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-[#C52828] dark:hover:text-rose-300 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{lang === 'lo' ? 'ລ້າງປະຫວັດ' : 'Clear'}</span>
                </button>
              )}
            </div>
          </div>

          {/* Combined Feed */}
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {(() => {
              const showSystem = notifTab === 'ALL' || notifTab === 'SYSTEM';
              const showActivity = notifTab === 'ALL' || notifTab === 'ACTIVITY';
              const combined = [
                ...(showSystem
                  ? notifications.map((n) => ({
                      id: `sys-${n.id}`,
                      rawId: n.id,
                      origin: 'SYSTEM' as const,
                      title: lang === 'lo' ? n.titleLo : n.titleEn,
                      category: translateDomainEnum(n.category, lang),
                      targetRoute: n.targetRoute,
                      createdAt: n.createdAt,
                      isRead: n.isRead,
                      kind: 'incoming' as const
                    }))
                  : []),
                ...(showActivity
                  ? smartFeed.map((item) => ({
                      id: item.id,
                      rawId: item.id,
                      origin: 'ACTIVITY' as const,
                      title: item.message,
                      category:
                        item.source === 'REMOTE'
                          ? lang === 'lo'
                            ? 'ເຄື່ອນໄຫວສົດ (Realtime)'
                            : 'Live Remote'
                          : translateDomainEnum(item.category, lang),
                      targetRoute: undefined as string | undefined,
                      createdAt: item.createdAt,
                      isRead: item.isRead,
                      kind: item.kind
                    }))
                  : [])
              ].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

              if (combined.length === 0) {
                return (
                  <p className="py-6 text-xs font-medium text-slate-600 dark:text-slate-300 text-center">
                    {t('common.noNotifications')}
                  </p>
                );
              }

              const openNotificationTarget = (targetRoute?: string) => {
                if (!targetRoute) return;
                const [rawMod, rawSub] = targetRoute.split(':');
                const validModules = new Set<MainModuleId>([
                  'hub',
                  'dashboard',
                  'hrm',
                  'documents',
                  'procurement',
                  'contracts',
                  'assets',
                  'fleet',
                  'it-office',
                  'meetings',
                  'lhse-meetings',
                  'new-year-events',
                  'imports',
                  'reports',
                  'admin',
                  'audit',
                  'access-permissions',
                  'user-access',
                  'security-system',
                  'system-settings',
                  'approvals',
                  'personal-profile',
                  'portal'
                ]);
                const validHrmSubs = new Set<HrmSubmoduleId>([
                  'hr-overview',
                  'employees',
                  'personal-profile',
                  'employee-import',
                  'departments',
                  'org-chart',
                  'positions',
                  'employment-contracts',
                  'transfers-appointments',
                  'attendance',
                  'work-shifts',
                  'holidays',
                  'leave',
                  'payroll',
                  'payslips',
                  'kpi',
                  'training',
                  'welfare',
                  'business-travel',
                  'hrm-reports'
                ]);
                const mod = validModules.has(rawMod as MainModuleId)
                  ? (rawMod as MainModuleId)
                  : 'portal';
                const sub =
                  mod === 'hrm' && rawSub && validHrmSubs.has(rawSub as HrmSubmoduleId)
                    ? (rawSub as HrmSubmoduleId)
                    : undefined;
                onNavigate(mod, sub);
                setNotifOpen(false);
              };

              return combined.map((entry) => (
                <div
                  key={entry.id}
                  className={`py-3 text-xs space-y-1 ${
                    entry.isRead ? 'opacity-80' : ''
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-semibold text-slate-950 dark:text-white leading-snug">
                      {entry.title}
                    </span>
                    <StatusBadge
                      status={
                        entry.kind === 'error'
                          ? 'REJECTED'
                          : entry.isRead
                          ? 'COMPLETED'
                          : 'SUBMITTED'
                      }
                      label={entry.isRead ? t('common.read') : t('common.new')}
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2 text-slate-600 dark:text-slate-400">
                    <span className="font-mono-tabular">
                      {entry.category} · {formatVientianeDateTime(entry.createdAt)}
                    </span>
                    <div className="flex items-center gap-2.5 shrink-0">
                      {entry.origin === 'SYSTEM' && entry.targetRoute && (
                        <button
                          type="button"
                          onClick={() => {
                            if (!entry.isRead) {
                              onMarkNotificationRead(entry.rawId);
                            }
                            openNotificationTarget(entry.targetRoute);
                          }}
                          className="font-semibold text-[#0F766E] dark:text-emerald-400 hover:underline whitespace-nowrap cursor-pointer"
                        >
                          {lang === 'lo' ? 'ເປີດ' : 'Open'}
                        </button>
                      )}
                      {!entry.isRead && (
                        <button
                          type="button"
                          onClick={() => {
                            if (entry.origin === 'SYSTEM') {
                              onMarkNotificationRead(entry.rawId);
                            } else {
                              markSmartNoticeRead(entry.rawId);
                            }
                          }}
                          className="font-semibold text-[#0755AD] dark:text-sky-300 hover:underline whitespace-nowrap cursor-pointer"
                        >
                          {t('common.markAsRead')}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ));
            })()}
          </div>
            </>
          )}
        </div>
      </Drawer>
    </div>
  );
};
