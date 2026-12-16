import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  UserCheck,
  Bell,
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
  PanelLeftOpen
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
import { HRM_SUBMODULE_ICONS, MAIN_MODULE_ICONS } from '../config/moduleIcons';
import { formatDepartmentCode, formatVientianeDateTime } from '../services/firestoreService';
import { translateDomainEnum, translateRole } from '../utils/laoLabels';

export const HRM_SUBMODULES: Array<{ id: HrmSubmoduleId }> = [
  { id: 'hr-overview' },
  { id: 'employees' },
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
  { id: 'overtime' },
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
  'imports',
  'reports',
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
  const [profileMenuOpen, setProfileMenuOpen] = React.useState(false);

  const visibleModules = MODULE_IDS.filter((id) => id === 'hub' || profile.allowedModules.includes(id));
  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const isCrossDept = ['SUPER_ADMIN', 'HR_ADMIN', 'EXECUTIVE_USER', 'AUDITOR'].includes(profile.roleTemplate);
  const authorizedUnits = isCrossDept
    ? units
    : units.filter((u) => u.departmentId === profile.departmentId || profile.departmentScopes.includes(u.departmentId));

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
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#2196D3] to-[#0755AD] ring-1 ring-white/25 shadow-sm flex items-center justify-center shrink-0">
              <Building2 className="w-4 h-4 text-white shrink-0" />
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
                <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#2196D3] to-[#0755AD] ring-1 ring-white/25 flex items-center justify-center shrink-0">
                  <Building2 className="w-4 h-4 text-white" />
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

            <select
              aria-label={t('common.department')}
              value={selectedDepartment}
              onChange={(e) => onDepartmentChange(e.target.value)}
              className="hidden sm:block h-9 px-2.5 text-xs font-medium rounded-md bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-slate-900 dark:text-slate-100 max-w-[200px]"
            >
              {isCrossDept && <option value="ALL">{t('common.allDepartments')}</option>}
              {authorizedUnits.map((u) => (
                <option key={u.id} value={u.departmentId}>
                  {u.code} · {lang === 'lo' ? u.nameLo : u.nameEn}
                </option>
              ))}
            </select>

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
              aria-label={t('common.notifications')}
              className="relative h-9 px-2.5 inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-600 text-slate-900 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-mono-tabular shrink-0"
            >
              <Bell className="w-4 h-4" />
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
          <select
            aria-label={t('common.department')}
            value={selectedDepartment}
            onChange={(e) => onDepartmentChange(e.target.value)}
            className="sm:hidden h-10 px-2.5 text-xs font-medium rounded-md bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-slate-900 dark:text-slate-100"
          >
            {isCrossDept && <option value="ALL">{t('common.allDepartments')}</option>}
            {authorizedUnits.map((u) => (
              <option key={u.id} value={u.departmentId}>
                {u.code}
              </option>
            ))}
          </select>
        </div>

        {/* Main Viewport */}
        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto overflow-x-hidden">
          {children}
        </main>
      </div>

      {/* Notification Center Drawer */}
      <Drawer open={notifOpen} onClose={() => setNotifOpen(false)} title={t('common.notifications')}>
        <div className="space-y-3">
          {notifications.length === 0 ? (
            <p className="text-xs font-medium text-slate-600 dark:text-slate-300">{t('common.noNotifications')}</p>
          ) : (
            notifications.map((n) => (
              <div
                key={n.id}
                className={`p-3 rounded-md border text-xs space-y-1.5 ${
                  n.isRead
                    ? 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900'
                    : 'border-[#2196D3]/50 bg-blue-50/60 dark:bg-slate-800/80'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-950 dark:text-white">
                    {lang === 'lo' ? n.titleLo : n.titleEn}
                  </span>
                  <StatusBadge
                    status={n.isRead ? 'COMPLETED' : 'SUBMITTED'}
                    label={n.isRead ? t('common.read') : t('common.new')}
                  />
                </div>
                <div className="text-xs text-slate-700 dark:text-slate-300 font-mono-tabular">
                  {translateDomainEnum(n.category, lang)} · {formatVientianeDateTime(n.createdAt)}
                </div>
                {!n.isRead && (
                  <button
                    type="button"
                    onClick={() => onMarkNotificationRead(n.id)}
                    className="text-xs font-semibold text-[#0755AD] dark:text-sky-300 hover:underline"
                  >
                    {t('common.markAsRead')}
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </Drawer>
    </div>
  );
};
