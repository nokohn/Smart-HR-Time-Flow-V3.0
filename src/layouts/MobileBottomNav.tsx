import React from 'react';
import { useTranslation } from 'react-i18next';
import { Menu } from 'lucide-react';
import { MAIN_MODULE_ICONS } from '../config/moduleIcons';
import type { HrmSubmoduleId, LanguageCode, MainModuleId, UserProfile } from '../types/enterprise';

interface MobileBottomNavProps {
  profile: UserProfile;
  activeModule: MainModuleId;
  activeHrmSub: HrmSubmoduleId;
  lang: LanguageCode;
  unreadCount: number;
  isPreviewFrame?: boolean;
  onNavigate: (moduleId: MainModuleId, hrmSub?: HrmSubmoduleId) => void;
  onOpenMenu: () => void;
}

const SHORT_TAB_LABELS: Record<string, { lo: string; en: string }> = {
  hub: { lo: 'ໜ້າຫຼັກ', en: 'Hub' },
  hrm: { lo: 'ບຸກຄະລາກອນ', en: 'HRM' },
  'personal-profile': { lo: 'ຂໍ້ມູນຕົນ', en: 'Profile' },
  approvals: { lo: 'ອະນຸມັດ', en: 'Approve' },
  portal: { lo: 'ບໍລິການ', en: 'Portal' },
  dashboard: { lo: 'ພາບລວມ', en: 'Dashboard' },
  reports: { lo: 'ລາຍງານ', en: 'Reports' }
};

export function resolveMobileBottomTabs(allowedModules: MainModuleId[]): MainModuleId[] {
  const tabs: MainModuleId[] = ['hub'];
  const pushUnique = (id: MainModuleId) => {
    if (!tabs.includes(id)) tabs.push(id);
  };

  if (allowedModules.includes('hrm')) {
    pushUnique('hrm');
  } else if (allowedModules.includes('personal-profile')) {
    pushUnique('personal-profile');
  }

  if (allowedModules.includes('approvals')) {
    pushUnique('approvals');
  } else if (allowedModules.includes('portal')) {
    pushUnique('portal');
  }

  if (allowedModules.includes('dashboard')) {
    pushUnique('dashboard');
  } else if (allowedModules.includes('reports')) {
    pushUnique('reports');
  } else if (allowedModules.includes('portal')) {
    pushUnique('portal');
  }

  return tabs.slice(0, 4);
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  profile,
  activeModule,
  activeHrmSub,
  lang,
  isPreviewFrame = false,
  onNavigate,
  onOpenMenu
}) => {
  const { t } = useTranslation();
  const isLo = lang === 'lo';

  const tabs = React.useMemo(
    () => resolveMobileBottomTabs(profile.allowedModules),
    [profile.allowedModules]
  );

  const gridColsClass =
    tabs.length === 4
      ? 'grid-cols-5'
      : tabs.length === 3
      ? 'grid-cols-4'
      : tabs.length === 2
      ? 'grid-cols-3'
      : 'grid-cols-2';

  return (
    <nav
      aria-label={isLo ? 'ແຖບນຳທາງມືຖື' : 'Mobile quick navigation'}
      className={`${
        isPreviewFrame ? 'sticky bottom-0' : 'fixed bottom-0 left-0 right-0'
      } z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 safe-pb no-print shadow-[0_-2px_10px_rgba(15,23,42,0.06)]`}
    >
      <div className={`grid ${gridColsClass} h-[60px] items-stretch`}>
        {tabs.map((modId) => {
          const meta = MAIN_MODULE_ICONS[modId];
          const Icon = meta.icon;
          const isActive = activeModule === modId;
          const label =
            SHORT_TAB_LABELS[modId]?.[isLo ? 'lo' : 'en'] || t(`modules.${modId}`);

          return (
            <button
              key={modId}
              type="button"
              onClick={() => onNavigate(modId, modId === 'hrm' ? activeHrmSub : undefined)}
              aria-current={isActive ? 'page' : undefined}
              className={`relative min-h-[44px] px-1 flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0755AD] ${
                isActive
                  ? 'text-[#0755AD] dark:text-sky-300 font-semibold'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 left-3 right-3 h-0.5 rounded-b-full bg-[#0755AD] dark:bg-sky-400"
                />
              )}
              <Icon className="w-5 h-5 shrink-0" />
              <span className="text-[10px] leading-tight truncate max-w-full px-0.5">
                {label}
              </span>
            </button>
          );
        })}

        {/* Menu Drawer Trigger */}
        <button
          type="button"
          onClick={onOpenMenu}
          aria-label={isLo ? 'ເປີດເມນູທັງໝົດ' : 'Open all modules menu'}
          className="relative min-h-[44px] px-1 flex flex-col items-center justify-center gap-0.5 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0755AD]"
        >
          <Menu className="w-5 h-5 shrink-0" />
          <span className="text-[10px] leading-tight truncate max-w-full px-0.5">
            {isLo ? 'ເມນູທັງໝົດ' : 'Menu'}
          </span>
        </button>
      </div>
    </nav>
  );
};
