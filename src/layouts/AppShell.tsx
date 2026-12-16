import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  LayoutDashboard,
  Users,
  FileText,
  ShoppingCart,
  FileSignature,
  Package,
  Truck,
  FileSpreadsheet,
  BarChart3,
  Settings,
  Inbox,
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
  PanelLeftOpen,
  ShieldCheck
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
import { formatVientianeDateTime } from '../services/firestoreService';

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

const MODULE_ITEMS: Array<{ id: MainModuleId; icon: React.FC<{ className?: string }> }> = [
  { id: 'dashboard', icon: LayoutDashboard },
  { id: 'hrm', icon: Users },
  { id: 'documents', icon: FileText },
  { id: 'procurement', icon: ShoppingCart },
  { id: 'contracts', icon: FileSignature },
  { id: 'assets', icon: Package },
  { id: 'fleet', icon: Truck },
  { id: 'imports', icon: FileSpreadsheet },
  { id: 'reports', icon: BarChart3 },
  { id: 'admin', icon: Settings },
  { id: 'audit', icon: ShieldCheck },
  { id: 'approvals', icon: Inbox },
  { id: 'portal', icon: UserCheck }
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

  const visibleModules = MODULE_ITEMS.filter((m) => profile.allowedModules.includes(m.id));
  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const isCrossDept = ['SUPER_ADMIN', 'HR_ADMIN', 'EXECUTIVE_USER', 'AUDITOR'].includes(profile.roleTemplate);
  const authorizedUnits = isCrossDept
    ? units
    : units.filter((u) => u.departmentId === profile.departmentId || profile.departmentScopes.includes(u.departmentId));

  const renderNavContent = (isMobile: boolean) => (
    <nav aria-label="Primary Navigation" className="flex-1 overflow-y-auto px-2.5 py-3 space-y-1">
      {visibleModules.map((mod) => {
        const Icon = mod.icon;
        const isActive = activeModule === mod.id;
        const isHrm = mod.id === 'hrm';
        return (
          <div key={mod.id} className="space-y-0.5">
            <button
              type="button"
              onClick={() => {
                if (isHrm) {
                  setHrmExpanded((e) => !e);
                  onNavigate('hrm', activeHrmSub);
                } else {
                  onNavigate(mod.id);
                  if (isMobile) setMobileMenuOpen(false);
                }
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-md text-xs font-medium transition-colors text-left ${
                isActive
                  ? 'bg-[#0755AD] text-white'
                  : 'text-slate-200 hover:bg-white/10 hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              {(!sidebarCollapsed || isMobile) && (
                <>
                  <span className="flex-1 truncate">{t(`modules.${mod.id}`)}</span>
                  {isHrm && (
                    hrmExpanded ? <ChevronDown className="w-3.5 h-3.5 shrink-0" /> : <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                  )}
                </>
              )}
            </button>

            {isHrm && hrmExpanded && (!sidebarCollapsed || isMobile) && (
              <div className="pl-4 space-y-0.5 pt-0.5">
                {HRM_SUBMODULES.map((sub) => {
                  const subActive = activeModule === 'hrm' && activeHrmSub === sub.id;
                  return (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => {
                        onNavigate('hrm', sub.id);
                        if (isMobile) setMobileMenuOpen(false);
                      }}
                      className={`w-full text-left px-3 py-1.5 rounded text-[11px] transition-colors truncate ${
                        subActive
                          ? 'bg-[#2196D3]/25 text-white font-semibold'
                          : 'text-slate-300 hover:text-white hover:bg-white/5'
                      }`}
                    >
                      {t(`hrmSub.${sub.id}`)}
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
    <div className="min-h-screen flex bg-[#F3F6FA] dark:bg-slate-950 text-[#172B4D] dark:text-slate-100">
      {/* Desktop / Tablet Sidebar */}
      <aside
        className={`hidden md:flex flex-col bg-[#0B2447] text-white shrink-0 transition-all duration-200 border-r border-slate-800 ${
          sidebarCollapsed ? 'w-16' : 'w-[272px]'
        }`}
      >
        <div className="h-14 px-3.5 flex items-center justify-between border-b border-white/10">
          <div className="flex items-center gap-2.5 min-w-0">
            <Building2 className="w-5 h-5 text-[#2196D3] shrink-0" />
            {!sidebarCollapsed && (
              <span className="font-bold text-sm tracking-tight truncate">
                {t('app.name')}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            aria-label="Toggle sidebar"
            className="p-1.5 rounded hover:bg-white/10 text-slate-300"
          >
            {sidebarCollapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
          </button>
        </div>

        {renderNavContent(false)}

        {!sidebarCollapsed && (
          <div className="p-3 border-t border-white/10 text-[11px] text-slate-300 space-y-0.5">
            <div className="font-semibold text-white truncate">{t('app.orgShort')}</div>
            <div className="truncate">{profile.roleTemplate}</div>
          </div>
        )}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden bg-slate-950/60" role="dialog" aria-modal="true">
          <aside className="w-72 bg-[#0B2447] text-white flex flex-col h-full">
            <div className="h-14 px-4 flex items-center justify-between border-b border-white/10">
              <div className="flex items-center gap-2">
                <Building2 className="w-5 h-5 text-[#2196D3]" />
                <span className="font-bold text-sm">{t('app.name')}</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="p-1.5 rounded hover:bg-white/10"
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
        <header className="sticky top-0 z-30 h-14 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-3 sm:px-6 flex items-center justify-between gap-3">
          {/* Left: Mobile Menu Trigger + Breadcrumbs */}
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="md:hidden p-2 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Menu className="w-5 h-5" />
            </button>

            <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs min-w-0">
              <span className="font-semibold text-[#0B2447] dark:text-slate-100 whitespace-nowrap">
                LHSE
              </span>
              <span className="text-slate-400">/</span>
              <span className="text-slate-700 dark:text-slate-300 truncate font-medium">
                {t(`modules.${activeModule}`)}
              </span>
              {activeModule === 'hrm' && (
                <>
                  <span className="text-slate-400 hidden sm:inline">/</span>
                  <span className="text-[#0755AD] dark:text-[#2196D3] truncate hidden sm:inline font-semibold">
                    {t(`hrmSub.${activeHrmSub}`)}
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
              className="hidden sm:block h-9 px-2.5 text-xs rounded-md bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 max-w-[180px]"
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
              className="h-9 px-2.5 inline-flex items-center gap-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <Globe className="w-3.5 h-3.5 text-[#0755AD]" />
              <span>{lang.toUpperCase()}</span>
            </button>

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label="Toggle light/dark theme"
              className="h-9 w-9 inline-flex items-center justify-center rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0"
            >
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => setNotifOpen(true)}
              aria-label={t('common.notifications')}
              className="relative h-9 px-2.5 inline-flex items-center gap-1.5 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-mono-tabular shrink-0"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && <span className="text-[#D64545] font-bold">{unreadCount}</span>}
            </button>

            {/* Profile Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setProfileMenuOpen((p) => !p)}
                className="h-9 px-2.5 inline-flex items-center gap-2 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs whitespace-nowrap shrink-0"
              >
                <span className="font-semibold max-w-[110px] truncate">{profile.displayName}</span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
              </button>

              {profileMenuOpen && (
                <div className="absolute right-0 mt-1.5 w-64 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-3 z-50 space-y-2.5">
                  <div className="space-y-0.5 border-b border-slate-100 dark:border-slate-800 pb-2.5">
                    <div className="text-xs font-semibold truncate">{profile.displayName}</div>
                    <div className="text-[11px] text-slate-500 truncate">{profile.email}</div>
                    <div className="flex items-center gap-2 pt-1 text-[11px] text-slate-600 dark:text-slate-300">
                      <span>{profile.roleTemplate}</span>
                      <span>·</span>
                      <span>{profile.departmentId}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      onNavigate('portal');
                    }}
                    className="w-full text-left px-2.5 py-1.5 text-xs rounded hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                  >
                    <UserCheck className="w-3.5 h-3.5" />
                    <span>{t('modules.portal')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      onSignOut();
                    }}
                    className="w-full text-left px-2.5 py-1.5 text-xs rounded text-[#D64545] hover:bg-red-50 dark:hover:bg-red-950/30 flex items-center gap-2"
                  >
                    <LogOut className="w-3.5 h-3.5" />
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
            className="sm:hidden h-10 px-2.5 text-xs rounded-md bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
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
            <p className="text-xs text-slate-500">{t('common.noNotifications')}</p>
          ) : (
            notifications.map((n) => (
              <div
                key={n.id}
                className={`p-3 rounded-md border text-xs space-y-1.5 ${
                  n.isRead
                    ? 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900'
                    : 'border-[#2196D3]/40 bg-blue-50/40 dark:bg-slate-800/60'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {lang === 'lo' ? n.titleLo : n.titleEn}
                  </span>
                  <StatusBadge status={n.isRead ? 'COMPLETED' : 'SUBMITTED'} label={n.isRead ? 'Read' : 'New'} />
                </div>
                <div className="text-[11px] text-slate-500 font-mono-tabular">
                  {n.category} · {formatVientianeDateTime(n.createdAt)}
                </div>
                {!n.isRead && (
                  <button
                    type="button"
                    onClick={() => onMarkNotificationRead(n.id)}
                    className="text-[11px] font-semibold text-[#0755AD] hover:underline"
                  >
                    Mark as read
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
