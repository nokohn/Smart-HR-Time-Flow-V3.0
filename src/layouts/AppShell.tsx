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
  PanelLeftClose,
  PanelLeftOpen,
  SlidersHorizontal,
  Search,
  Smartphone,
  Tablet,
  Laptop,
  Monitor,
  MonitorSmartphone,
  RotateCcw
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
import { MobileBottomNav } from './MobileBottomNav';
import {
  PREVIEW_FRAME_WIDTHS,
  useDeviceViewport,
  type DisplayLayoutMode
} from '../hooks/useDeviceViewport';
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
  const viewport = useDeviceViewport();
  const { effectiveDevice, detectedDevice, layoutMode, setLayoutMode } = viewport;
  const isSmartphone = effectiveDevice === 'smartphone';
  const isTablet = effectiveDevice === 'tablet';
  const isNotebook = effectiveDevice === 'notebook';
  const isDesktop = effectiveDevice === 'desktop';

  const [sidebarCollapsed, setSidebarCollapsed] = React.useState(() => effectiveDevice === 'tablet');
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = React.useState(false);
  const [hrmExpanded, setHrmExpanded] = React.useState(true);
  const [notifOpen, setNotifOpen] = React.useState(false);
  const [notifDrawerView, setNotifDrawerView] = React.useState<'FEED' | 'AUDIO_SETTINGS'>('FEED');
  const [notifTab, setNotifTab] = React.useState<'ALL' | 'ACTIVITY' | 'SYSTEM'>('ALL');
  const [profileMenuOpen, setProfileMenuOpen] = React.useState(false);
  const profileMenuRef = React.useRef<HTMLDivElement>(null);
  const [smartSettings, setSmartSettings] = React.useState<SmartNoticeSettings>(() =>
    getSmartNoticeSettingsSnapshot()
  );
  const [smartFeed, setSmartFeed] = React.useState<SmartNoticeItem[]>(() =>
    getSmartNoticeFeedSnapshot()
  );

  // Adapt default sidebar density automatically when switching between Tablet, Notebook, and Desktop PC
  React.useEffect(() => {
    if (effectiveDevice === 'tablet') {
      setSidebarCollapsed(true);
    } else if (effectiveDevice === 'notebook' || effectiveDevice === 'desktop') {
      setSidebarCollapsed(false);
      setMobileMenuOpen(false);
    }
  }, [effectiveDevice]);

  React.useEffect(() => {
    if (!profileMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (profileMenuRef.current && !profileMenuRef.current.contains(e.target as Node)) {
        setProfileMenuOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setProfileMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [profileMenuOpen]);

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

  const previewTargetWidth = layoutMode !== 'auto' ? PREVIEW_FRAME_WIDTHS[layoutMode] : null;
  const isPreviewFramed =
    previewTargetWidth !== null && viewport.width > previewTargetWidth + 24;

  const deviceOptions: Array<{
    id: DisplayLayoutMode;
    labelLo: string;
    labelEn: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'auto', labelLo: 'ອັດຕະໂນມັດ', labelEn: 'Auto', icon: MonitorSmartphone },
    { id: 'smartphone', labelLo: 'ໂທລະສັບ', labelEn: 'Phone', icon: Smartphone },
    { id: 'tablet', labelLo: 'ແທັບເລັດ', labelEn: 'Tablet', icon: Tablet },
    { id: 'notebook', labelLo: 'ໂນດບຸກ', labelEn: 'Notebook', icon: Laptop },
    { id: 'desktop', labelLo: 'ຄອມ PC', labelEn: 'PC', icon: Monitor }
  ];

  const deviceLabel = (dev: DisplayLayoutMode) => {
    const found = deviceOptions.find((d) => d.id === dev);
    return found ? (lang === 'lo' ? found.labelLo : found.labelEn) : dev;
  };

  const userInitials = React.useMemo(() => {
    const raw = (profile.displayName || profile.email || 'U').trim();
    const parts = raw.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    return raw.slice(0, 2).toUpperCase();
  }, [profile.displayName, profile.email]);

  const sidebarExpandedWidth = isDesktop
    ? 'w-[284px]'
    : isNotebook
    ? 'w-[248px]'
    : 'w-[260px]';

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
              } ${
                isMobile ? 'min-h-[44px] py-2.5 text-sm' : 'py-2 text-[13px]'
              } rounded-lg font-medium transition-all text-left cursor-pointer ${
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
                  {isHrm &&
                    (hrmExpanded ? (
                      <ChevronDown className="w-4 h-4 shrink-0 text-white/90" />
                    ) : (
                      <ChevronRight className="w-4 h-4 shrink-0 text-white/90" />
                    ))}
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
                      className={`group w-full flex items-center gap-2 text-left px-2 ${
                        isMobile ? 'min-h-[40px] py-2 text-[13px]' : 'py-1.5 text-xs'
                      } rounded-md transition-colors cursor-pointer ${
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

  const showInlineSearch = isNotebook || isDesktop;
  const showHeaderDeptSelect = !isSmartphone;
  const showCollapsibleFilterBar = !showInlineSearch && (mobileSearchOpen || Boolean(globalSearch.trim()));

  return (
    <div
      data-device-class={effectiveDevice}
      className={`min-h-[100dvh] flex flex-col bg-[#F3F6FA] dark:bg-slate-950 text-slate-900 dark:text-slate-50 ${
        isPreviewFramed ? 'items-center bg-slate-200/80 dark:bg-slate-950 sm:py-4 sm:px-4' : ''
      }`}
    >
      {/* Active Device Layout Preview Strip (only shown when user manually selected a non-Auto preview mode) */}
      {layoutMode !== 'auto' && (
        <div
          className={`w-full ${
            isPreviewFramed ? 'max-w-[1240px] rounded-lg mb-3 border border-slate-300 dark:border-slate-700' : 'border-b border-slate-200 dark:border-slate-800'
          } bg-[#0B2447] text-white px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs no-print`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <MonitorSmartphone className="w-4 h-4 text-sky-300 shrink-0" />
            <span className="font-semibold truncate">
              {lang === 'lo'
                ? `ໂໝດສະແດງຜົນ: ${deviceLabel(layoutMode)}`
                : `Display Mode: ${deviceLabel(layoutMode)}`}
            </span>
            <span className="text-sky-200/80 hidden sm:inline font-mono-tabular">
              · {lang === 'lo' ? `ໜ້າຈໍຈິງ: ${deviceLabel(detectedDevice)}` : `Detected: ${deviceLabel(detectedDevice)}`}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {deviceOptions
              .filter((d) => d.id !== 'auto')
              .map((opt) => {
                const OptIcon = opt.icon;
                const active = layoutMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setLayoutMode(opt.id)}
                    className={`h-7 px-2 inline-flex items-center gap-1 rounded text-[11px] font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'bg-white text-[#0B2447]'
                        : 'bg-white/10 text-slate-100 hover:bg-white/20'
                    }`}
                  >
                    <OptIcon className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">{lang === 'lo' ? opt.labelLo : opt.labelEn}</span>
                  </button>
                );
              })}
            <button
              type="button"
              onClick={() => setLayoutMode('auto')}
              className="h-7 px-2.5 inline-flex items-center gap-1 rounded bg-sky-500/30 hover:bg-sky-500/45 border border-sky-300/40 text-white text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>{lang === 'lo' ? 'ກັບສູ່ອັດຕະໂນມັດ' : 'Auto'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Responsive App Shell Frame */}
      <div
        style={isPreviewFramed && previewTargetWidth ? { maxWidth: `${previewTargetWidth}px` } : undefined}
        className={`flex-1 flex w-full min-w-0 bg-[#F3F6FA] dark:bg-slate-950 ${
          isPreviewFramed
            ? 'rounded-2xl border border-slate-300 dark:border-slate-700 shadow-2xl overflow-hidden min-h-[calc(100dvh-5.5rem)]'
            : 'min-h-[100dvh]'
        }`}
      >
        {/* Tablet / Notebook / Desktop PC Sidebar */}
        {!isSmartphone && (
          <aside
            className={`flex flex-col bg-gradient-to-b from-[#091D3A] via-[#0B2447] to-[#081A33] text-white shrink-0 transition-all duration-200 border-r border-slate-800/90 ${
              sidebarCollapsed ? 'w-[72px]' : sidebarExpandedWidth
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
                className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-md hover:bg-white/15 text-slate-100 transition-colors cursor-pointer"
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
        )}

        {/* Smartphone Slide-Over Navigation Drawer */}
        {isSmartphone && mobileMenuOpen && (
          <div
            className="fixed inset-0 z-50 flex bg-slate-950/60 backdrop-blur-[2px]"
            role="dialog"
            aria-modal="true"
            aria-label={lang === 'lo' ? 'ເມນູຫຼັກ' : 'Main Navigation'}
          >
            <aside className="w-[min(86vw,320px)] bg-gradient-to-b from-[#091D3A] via-[#0B2447] to-[#081A33] text-white flex flex-col h-full shadow-2xl safe-pt safe-pb">
              <div className="h-14 px-4 flex items-center justify-between border-b border-white/15">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-full bg-white ring-1 ring-white/40 shadow-sm flex items-center justify-center shrink-0 p-0.5">
                    <LhseLogo size={32} />
                  </div>
                  <div className="min-w-0">
                    <span className="block font-bold text-sm truncate leading-tight">{t('app.name')}</span>
                    <span className="block text-[11px] text-sky-200 truncate">{t('app.orgShort')}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close navigation menu"
                  className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-md hover:bg-white/10 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {renderNavContent(true)}

              <div className="p-3.5 border-t border-white/15 bg-black/20 space-y-2.5">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white truncate">{profile.displayName}</div>
                  <div className="text-[11px] text-sky-200 truncate">
                    {translateRole(profile.roleTemplate, lang)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onSignOut();
                  }}
                  className="w-full min-h-[42px] px-3 rounded-lg bg-white/10 hover:bg-rose-600/80 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  <span>{t('auth.signOut')}</span>
                </button>
              </div>
            </aside>
            <div className="flex-1" onClick={() => setMobileMenuOpen(false)} />
          </div>
        )}

        {/* Main Content Area */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* Top Navigation Bar */}
          <header
            className={`sticky top-0 z-30 ${
              isSmartphone ? 'h-[52px] px-2.5 gap-2' : 'h-14 px-4 lg:px-6 gap-3'
            } bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm border-b border-slate-200 dark:border-slate-800 flex items-center justify-between safe-pt`}
          >
            {/* Left: Menu Trigger (Smartphone) + Breadcrumbs */}
            <div className="flex items-center gap-2 min-w-0 flex-1">
              {isSmartphone && (
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(true)}
                  aria-label="Open navigation menu"
                  className="min-h-[44px] min-w-[44px] -ml-1 inline-flex items-center justify-center rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0 cursor-pointer"
                >
                  <Menu className="w-5 h-5" />
                </button>
              )}

              <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 sm:gap-2 text-xs min-w-0">
                {!isSmartphone && (
                  <>
                    <span className="font-bold text-[#0B2447] dark:text-slate-100 whitespace-nowrap">
                      {t('app.orgShort')}
                    </span>
                    <span className="text-slate-300 dark:text-slate-600">/</span>
                  </>
                )}
                <span className="inline-flex items-center gap-1.5 min-w-0">
                  <span
                    className={`w-6 h-6 rounded-md flex items-center justify-center shrink-0 ${activeModuleMeta.surfaceBadge}`}
                  >
                    <ActiveModuleIcon className="w-3.5 h-3.5 shrink-0" />
                  </span>
                  <span className="text-slate-900 dark:text-slate-100 truncate font-semibold">
                    {isSmartphone && activeModule === 'hrm'
                      ? t(`hrmSub.${activeHrmSub}`)
                      : t(`modules.${activeModule}`)}
                  </span>
                </span>
                {activeModule === 'hrm' && !isSmartphone && (
                  <>
                    <span className="text-slate-300 dark:text-slate-600">/</span>
                    <span className={`inline-flex items-center gap-1.5 min-w-0 font-semibold ${activeSubMeta.accentText}`}>
                      <ActiveSubIcon className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{t(`hrmSub.${activeHrmSub}`)}</span>
                    </span>
                  </>
                )}
              </nav>
            </div>

            {/* Right: Search + Department Scope + Compact Utility Controls */}
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              {showInlineSearch ? (
                <div className={isDesktop ? 'w-60' : 'w-48'}>
                  <SearchBox
                    value={globalSearch}
                    onChange={onGlobalSearchChange}
                    placeholder={t('common.searchPlaceholder')}
                  />
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setMobileSearchOpen((o) => !o)}
                  aria-label={lang === 'lo' ? 'ຄົ້ນຫາ ແລະ ກັ່ນຕອງພະແນກ' : 'Toggle search and department filter'}
                  aria-expanded={showCollapsibleFilterBar}
                  className={`relative min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-md border transition-colors shrink-0 cursor-pointer ${
                    showCollapsibleFilterBar || globalSearch.trim() || selectedDepartment !== 'ALL'
                      ? 'border-[#0755AD] bg-sky-50 dark:bg-sky-950/50 text-[#0755AD] dark:text-sky-300'
                      : 'border-slate-300 dark:border-slate-600 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <Search className="w-4 h-4" />
                </button>
              )}

              {showHeaderDeptSelect && (
                <DepartmentQuickSelect
                  profile={profile}
                  units={units}
                  selectedDepartment={selectedDepartment}
                  onDepartmentChange={onDepartmentChange}
                  lang={lang}
                  departmentHeadcounts={departmentHeadcounts}
                  moduleCount={authorizedModuleCount}
                  compact={isTablet}
                />
              )}

              <button
                type="button"
                onClick={onToggleLang}
                aria-label={lang === 'lo' ? 'ປ່ຽນພາສາເປັນອັງກິດ' : 'Switch language to Lao'}
                className={`${
                  isSmartphone ? 'min-h-[40px] px-2' : 'h-9 px-2.5'
                } inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100 rounded-md border border-slate-300 dark:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer`}
              >
                <Globe className="w-3.5 h-3.5 text-[#0755AD] dark:text-sky-400" />
                <span>{lang === 'lo' ? 'ລາວ' : 'EN'}</span>
              </button>

              <button
                type="button"
                onClick={onToggleTheme}
                aria-label="Toggle light/dark theme"
                className={`${
                  isSmartphone ? 'min-h-[40px] min-w-[40px]' : 'h-9 w-9'
                } inline-flex items-center justify-center rounded-md border border-slate-300 dark:border-slate-600 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0 cursor-pointer`}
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
                className={`relative ${
                  isSmartphone ? 'min-h-[40px] min-w-[40px] px-2' : 'h-9 px-2.5'
                } inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-600 text-slate-900 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-mono-tabular shrink-0 cursor-pointer`}
              >
                {smartSettings.soundEnabled ? (
                  <BellRing className="w-4 h-4 text-[#0755AD] dark:text-sky-400" />
                ) : (
                  <Bell className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                )}
                {unreadCount > 0 && (
                  <span className="text-[#C52828] dark:text-rose-300 font-bold">{unreadCount}</span>
                )}
              </button>

              {/* Profile & Display Mode Dropdown */}
              <div ref={profileMenuRef} className="relative">
                <button
                  type="button"
                  onClick={() => setProfileMenuOpen((p) => !p)}
                  aria-label={profile.displayName}
                  className={`${
                    isSmartphone ? 'min-h-[40px] px-2' : 'h-9 px-2.5'
                  } inline-flex items-center gap-1.5 sm:gap-2 rounded-md border border-slate-300 dark:border-slate-600 text-slate-900 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs whitespace-nowrap shrink-0 cursor-pointer`}
                >
                  {isSmartphone ? (
                    <span className="w-6 h-6 rounded-full bg-[#0755AD] text-white text-[10px] font-bold inline-flex items-center justify-center">
                      {userInitials}
                    </span>
                  ) : (
                    <span className="font-semibold max-w-[120px] truncate">{profile.displayName}</span>
                  )}
                  <ChevronDown className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300" />
                </button>

                {profileMenuOpen && (
                  <div className="absolute right-0 mt-1.5 w-[min(92vw,304px)] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg p-3 z-50 space-y-2.5 shadow-lg">
                    <div className="space-y-0.5 border-b border-slate-200 dark:border-slate-800 pb-2.5">
                      <div className="text-xs font-bold text-slate-950 dark:text-white truncate">
                        {profile.displayName}
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-300 truncate">
                        {profile.email}
                      </div>
                      <div className="flex items-center gap-2 pt-1 text-xs font-medium text-slate-700 dark:text-slate-200">
                        <span className="truncate">{translateRole(profile.roleTemplate, lang)}</span>
                        <span>·</span>
                        <span className="truncate">
                          {units.find((u) => u.departmentId === profile.departmentId)?.[
                            lang === 'lo' ? 'nameLo' : 'nameEn'
                          ] || formatDepartmentCode(profile.departmentId)}
                        </span>
                      </div>
                    </div>

                    {/* Multi-Device Screen Layout Mode Switcher */}
                    <div className="border-b border-slate-200 dark:border-slate-800 pb-2.5 space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                        <span>{t('display.screenMode')}</span>
                        <span className="font-mono-tabular text-[#0755AD] dark:text-sky-400">
                          {deviceLabel(effectiveDevice)}
                        </span>
                      </div>
                      <div className="grid grid-cols-5 gap-1 p-1 rounded-md bg-slate-100 dark:bg-slate-800/90">
                        {deviceOptions.map((opt) => {
                          const OptIcon = opt.icon;
                          const active = layoutMode === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => setLayoutMode(opt.id)}
                              title={lang === 'lo' ? opt.labelLo : opt.labelEn}
                              className={`min-h-[38px] px-1 py-1 rounded flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold transition-colors cursor-pointer ${
                                active
                                  ? 'bg-white dark:bg-slate-900 text-[#0755AD] dark:text-sky-300 shadow-xs'
                                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                              }`}
                            >
                              <OptIcon className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate max-w-full leading-none">
                                {lang === 'lo' ? opt.labelLo : opt.labelEn}
                              </span>
                            </button>
                          );
                        })}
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
                      className="w-full min-h-[40px] text-left px-2.5 py-2 text-xs font-medium text-slate-900 dark:text-slate-100 rounded hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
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
                      className="w-full min-h-[40px] text-left px-2.5 py-2 text-xs font-medium text-slate-900 dark:text-slate-100 rounded hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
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
                      className="w-full min-h-[40px] text-left px-2.5 py-2 text-xs font-semibold rounded text-[#C52828] dark:text-rose-300 hover:bg-red-50 dark:hover:bg-red-950/40 flex items-center gap-2 cursor-pointer"
                    >
                      <LogOut className="w-4 h-4" />
                      <span>{t('auth.signOut')}</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </header>

          {/* Collapsible Mobile / Tablet Search & Dept Filter Strip */}
          {showCollapsibleFilterBar && (
            <div className="px-3 py-2 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2 no-print">
              <div className="flex-1 min-w-[160px]">
                <SearchBox
                  value={globalSearch}
                  onChange={onGlobalSearchChange}
                  placeholder={t('common.searchPlaceholder')}
                />
              </div>
              {isSmartphone && (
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
              )}
              <button
                type="button"
                onClick={() => {
                  onGlobalSearchChange('');
                  setMobileSearchOpen(false);
                }}
                aria-label={t('common.close')}
                className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Main Responsive Viewport (Smartphone -> Tablet -> Notebook -> Wide PC) */}
          <main
            className={`flex-1 w-full mx-auto overflow-x-hidden ${
              isSmartphone
                ? 'px-3 pt-3 pb-24'
                : isTablet
                ? 'p-4 sm:p-5 max-w-[1024px]'
                : isNotebook
                ? 'p-5 max-w-[1360px]'
                : 'p-6 max-w-[1600px] 2xl:max-w-[1720px]'
            }`}
          >
            {children}
          </main>

          {/* Smartphone Thumb-Zone Bottom Tab Bar */}
          {isSmartphone && (
            <MobileBottomNav
              profile={profile}
              activeModule={activeModule}
              activeHrmSub={activeHrmSub}
              lang={lang}
              unreadCount={unreadCount}
              isPreviewFrame={isPreviewFramed}
              onNavigate={onNavigate}
              onOpenMenu={() => setMobileMenuOpen(true)}
            />
          )}
        </div>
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
