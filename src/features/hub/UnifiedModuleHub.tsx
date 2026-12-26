import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  ArrowRight,
  ArrowUpRight,
  ChevronRight,
  Clock,
  FolderOpen,
  Search,
  X
} from 'lucide-react';
import { Button, StatusBadge } from '../../components/ui';
import { HRM_SUBMODULE_ICONS, MAIN_MODULE_ICONS, getCardGridTone } from '../../config/moduleIcons';
import {
  buildHrmSubmenuPreviewRecords,
  buildModuleHubCatalog,
  type HubCategory,
  type ModuleHubInput,
  type SelectableModuleId
} from '../../utils/moduleHubCatalog';
import type { HrmSubmoduleId, MainModuleId } from '../../types/enterprise';

export interface UnifiedModuleHubProps extends ModuleHubInput {
  globalSearch?: string;
  onNavigate: (mod: MainModuleId, hrmSub?: HrmSubmoduleId) => void;
}

const CATEGORY_TABS: Array<{ id: HubCategory; labelLo: string; labelEn: string }> = [
  { id: 'ALL', labelLo: 'ທຸກໂມດູນ', labelEn: 'All Modules' },
  { id: 'CORE_HRM', labelLo: 'ພາບລວມ & ບຸກຄະລາກອນ', labelEn: 'Executive & HRM' },
  { id: 'OPERATIONS', labelLo: 'ປະຕິບັດງານອົງກອນ', labelEn: 'Operations' },
  { id: 'GOVERNANCE', labelLo: 'ລາຍງານ & ລະບົບ', labelEn: 'Reports & Governance' }
];

const LAO_WEEKDAYS = [
  'ວັນອາທິດ',
  'ວັນຈັນ',
  'ວັນອັງຄານ',
  'ວັນພຸດ',
  'ວັນພະຫັດ',
  'ວັນສຸກ',
  'ວັນເສົາ'
];

function formatVientianeLiveClock(date: Date, isLo: boolean): { timeText: string; dateText: string } {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Vientiane',
      weekday: 'short',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false
    }).formatToParts(date);

    const get = (type: string) => parts.find((p) => p.type === type)?.value || '';
    const day = get('day');
    const month = get('month');
    const year = get('year');
    const hour = get('hour');
    const minute = get('minute');
    const second = get('second');
    const weekdayShort = get('weekday');

    const weekdayMap: Record<string, number> = {
      Sun: 0,
      Mon: 1,
      Tue: 2,
      Wed: 3,
      Thu: 4,
      Fri: 5,
      Sat: 6
    };
    const wdIdx = weekdayMap[weekdayShort];
    const weekdayLabel = isLo && wdIdx !== undefined ? LAO_WEEKDAYS[wdIdx] : weekdayShort;

    return {
      timeText: `${hour}:${minute}:${second}`,
      dateText: `${weekdayLabel} ${day}/${month}/${year}`
    };
  } catch {
    const iso = date.toISOString();
    return {
      timeText: iso.slice(11, 19),
      dateText: iso.slice(0, 10)
    };
  }
}

export const UnifiedModuleHub: React.FC<UnifiedModuleHubProps> = (props) => {
  const { t } = useTranslation();
  const { lang, globalSearch = '', onNavigate } = props;
  const isLo = lang === 'lo';

  const [category, setCategory] = React.useState<HubCategory>('ALL');
  const [localSearch, setLocalSearch] = React.useState('');
  const [selectedModId, setSelectedModId] = React.useState<SelectableModuleId>('hrm');
  const [selectedHrmSub, setSelectedHrmSub] = React.useState<HrmSubmoduleId>('employees');
  const [now, setNow] = React.useState<Date>(() => new Date());

  React.useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const liveClock = React.useMemo(() => formatVientianeLiveClock(now, isLo), [now, isLo]);

  const combinedQuery = (localSearch.trim() || globalSearch.trim()).toLowerCase();

  const catalog = React.useMemo(() => buildModuleHubCatalog(props), [
    props.profile,
    props.lang,
    props.selectedDepartment,
    props.units,
    props.offices,
    props.positions,
    props.employees,
    props.employmentContracts,
    props.transfers,
    props.appointments,
    props.attendanceEvents,
    props.devices,
    props.shifts,
    props.holidays,
    props.leaveRequests,
    props.payrollRecords,
    props.kpiEvaluations,
    props.trainingEnrollments,
    props.benefitRequests,
    props.businessTrips,
    props.documents,
    props.purchaseRequests,
    props.suppliers,
    props.contracts,
    props.assets,
    props.vehicles,
    props.vehicleBookings,
    props.itTickets,
    props.itEquipment,
    props.itMaintenanceLogs,
    props.meetings,
    props.meetingRooms,
    props.meetingActionItems,
    props.lhseMeetings,
    props.lhseResolutions,
    props.lhseDelegates,
    props.newYearEvents,
    props.newYearTasks,
    props.newYearGuests,
    props.importJobs,
    props.users,
    props.auditLogs,
    props.systemSettings,
    props.userAccessLogs,
    props.personalProfiles,
    props.accessPermissions
  ]);

  const filteredModules = React.useMemo(() => {
    return catalog.filter((mod) => {
      if (category !== 'ALL' && mod.category !== category) return false;
      if (!combinedQuery) return true;
      const modTitle = t(`modules.${mod.id}`).toLowerCase();
      const desc = (isLo ? mod.descriptionLo : mod.descriptionEn).toLowerCase();
      const subMatch = mod.submenus.some((s) =>
        `${s.labelLo} ${s.labelEn} ${s.descriptionLo} ${s.descriptionEn}`.toLowerCase().includes(combinedQuery)
      );
      const recordMatch = mod.previewRecords.some((r) =>
        `${r.primary} ${r.secondary} ${r.departmentCode}`.toLowerCase().includes(combinedQuery)
      );
      return modTitle.includes(combinedQuery) || desc.includes(combinedQuery) || subMatch || recordMatch;
    });
  }, [catalog, category, combinedQuery, isLo, t]);

  // Keep selected module valid whenever filter or permissions change
  React.useEffect(() => {
    if (filteredModules.length === 0) return;
    if (!filteredModules.some((m) => m.id === selectedModId)) {
      setSelectedModId(filteredModules[0].id);
    }
  }, [filteredModules, selectedModId]);

  const activeModule = React.useMemo(
    () => filteredModules.find((m) => m.id === selectedModId) || filteredModules[0] || catalog[0] || null,
    [filteredModules, selectedModId, catalog]
  );

  const visibleSubmenus = React.useMemo(() => {
    if (!activeModule) return [];
    if (!combinedQuery) return activeModule.submenus;
    const matched = activeModule.submenus.filter((s) =>
      `${s.labelLo} ${s.labelEn} ${s.descriptionLo} ${s.descriptionEn}`.toLowerCase().includes(combinedQuery)
    );
    return matched.length > 0 ? matched : activeModule.submenus;
  }, [activeModule, combinedQuery]);

  const activePreviewRecords = React.useMemo(() => {
    if (!activeModule) return [];
    const baseRecords =
      activeModule.id === 'hrm'
        ? buildHrmSubmenuPreviewRecords(selectedHrmSub, props)
        : activeModule.previewRecords;
    if (!combinedQuery) return baseRecords;
    const matched = baseRecords.filter((r) =>
      `${r.primary} ${r.secondary} ${r.departmentCode} ${r.statusLabel}`.toLowerCase().includes(combinedQuery)
    );
    return matched.length > 0 ? matched : baseRecords;
  }, [activeModule, selectedHrmSub, props, combinedQuery]);

  const totalPendingAll = React.useMemo(
    () => catalog.reduce((acc, m) => acc + (m.id === 'approvals' ? 0 : m.pendingCount), 0),
    [catalog]
  );

  // Group HRM submenus for scannable navigation
  const groupedHrmSubmenus = React.useMemo(() => {
    if (!activeModule || activeModule.id !== 'hrm') return [];
    const groups = new Map<string, typeof visibleSubmenus>();
    visibleSubmenus.forEach((sub) => {
      const g = (isLo ? sub.groupLo : sub.groupEn) || (isLo ? 'ທົ່ວໄປ' : 'General');
      const existing = groups.get(g) || [];
      existing.push(sub);
      groups.set(g, existing);
    });
    return Array.from(groups.entries());
  }, [activeModule, visibleSubmenus, isLo]);

  const activeHrmSubMeta = activeModule?.id === 'hrm'
    ? activeModule.submenus.find((s) => s.targetHrmSub === selectedHrmSub)
    : undefined;

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Top Live Clock & Search Bar */}
      <div className="relative rounded-xl border border-[#0B2447]/30 dark:border-slate-700 bg-gradient-to-r from-[#091D3A] via-[#0B2447] to-[#0755AD] px-4 py-3.5 sm:px-5 sm:py-4 flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-3 sm:gap-4 shadow-xs">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden rounded-xl">
          <div className="absolute -right-12 -top-12 w-44 h-44 rounded-full bg-white/10 blur-2xl" />
        </div>

        <div
          aria-live="off"
          className="relative flex items-center gap-3 sm:gap-3.5 px-3.5 py-2.5 sm:px-4 rounded-lg bg-white/12 border border-white/25 text-white w-full sm:w-auto shrink-0"
          title={isLo ? 'ເວລາປະຈຸບັນ ນະຄອນຫຼວງວຽງຈັນ (UTC+7)' : 'Current Time — Asia/Vientiane (UTC+7)'}
        >
          <Clock className="w-5 h-5 sm:w-6 sm:h-6 text-sky-200 shrink-0" />
          <div className="leading-tight min-w-0">
            <div className="text-xl sm:text-3xl font-bold font-mono-tabular leading-none tracking-tight text-white whitespace-nowrap">
              {liveClock.timeText}
            </div>
            <div className="text-xs sm:text-sm font-semibold text-sky-100 font-mono-tabular whitespace-nowrap mt-1 truncate">
              {liveClock.dateText} · UTC+7
            </div>
          </div>
        </div>

        <div className="relative z-10 w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={localSearch}
            onChange={(e) => setLocalSearch(e.target.value)}
            placeholder={isLo ? 'ຄົ້ນຫາໂມດູນ, ເມນູ ຫຼື ຂໍ້ມູນ...' : 'Filter modules, menus, or records...'}
            className="w-full h-11 sm:h-10 pl-9 pr-8 text-base sm:text-xs rounded-md bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-white/40 dark:border-slate-700 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-400"
          />
          {localSearch && (
            <button
              type="button"
              onClick={() => setLocalSearch('')}
              aria-label={t('common.reset')}
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Category Filter Toolbar & Unboxed Organization Totals */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label={isLo ? 'ໝວດໝູ່ໂມດູນ' : 'Module categories'}
          className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto no-scrollbar touch-scroll-x sm:inline-flex sm:flex-wrap"
        >
          {CATEGORY_TABS.map((tab) => {
            const active = category === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setCategory(tab.id)}
                className={`min-h-[38px] sm:min-h-[32px] px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-white dark:bg-slate-800 text-[#0B2447] dark:text-white shadow-xs'
                    : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                }`}
              >
                {isLo ? tab.labelLo : tab.labelEn}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-300 font-mono-tabular">
          <span>
            {isLo ? 'ສະແດງ' : 'Showing'}{' '}
            <strong className="text-slate-900 dark:text-white">{filteredModules.length}</strong> / {catalog.length}{' '}
            {isLo ? 'ໂມດູນ' : 'modules'}
          </span>
          <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
            ·
          </span>
          <span>
            {isLo ? 'ພະນັກງານ' : 'Employees'}{' '}
            <strong className="text-slate-900 dark:text-white">{props.employees.length}</strong>
          </span>
          <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
            ·
          </span>
          <span>
            {isLo ? 'ລາຍການລໍຖ້າດຳເນີນການ' : 'Pending items'}{' '}
            <strong className={totalPendingAll > 0 ? 'text-amber-700 dark:text-amber-400' : 'text-slate-900 dark:text-white'}>
              {totalPendingAll}
            </strong>
          </span>
        </div>
      </div>

      {/* Section 1: Interactive Selectable Module Grid */}
      {filteredModules.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-10 text-center space-y-3">
          <FolderOpen className="w-8 h-8 mx-auto text-slate-400" />
          <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {isLo ? 'ບໍ່ພົບໂມດູນ ຫຼື ເມນູທີ່ກົງກັບຄຳຄົ້ນຫາ' : 'No modules or menus match your filter'}
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setLocalSearch('');
              setCategory('ALL');
            }}
          >
            {t('common.reset')}
          </Button>
        </div>
      ) : (
        <section aria-label={isLo ? 'ເລືອກໂມດູນ' : 'Select a module'}>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
            {filteredModules.map((mod) => {
              const meta = MAIN_MODULE_ICONS[mod.id];
              const IconComp = meta.icon;
              const isSelected = activeModule?.id === mod.id;

              return (
                <div
                  key={mod.id}
                  role="button"
                  tabIndex={0}
                  aria-pressed={isSelected}
                  onClick={() => setSelectedModId(mod.id)}
                  onDoubleClick={() => onNavigate(mod.id, mod.id === 'hrm' ? selectedHrmSub : undefined)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedModId(mod.id);
                    }
                  }}
                  className={`group rounded-lg p-4 border transition-all duration-150 cursor-pointer flex flex-col justify-between gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0755AD] ${
                    isSelected ? meta.cardSelectedSurface : meta.cardSurface
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${meta.surfaceBadge}`}
                      >
                        <IconComp className="w-4 h-4" />
                      </span>
                      <div className="min-w-0">
                        <h2 className="text-sm font-semibold text-slate-950 dark:text-white truncate">
                          {t(`modules.${mod.id}`)}
                        </h2>
                        <div className="text-xs text-slate-600 dark:text-slate-400 truncate">
                          {isLo ? mod.primaryMetricLabelLo : mod.primaryMetricLabelEn}
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div className={`text-lg font-bold font-mono-tabular leading-tight ${meta.cardValueText}`}>
                        {mod.totalCount.toLocaleString()}
                      </div>
                      {mod.pendingCount > 0 && (
                        <div className="text-[11px] font-semibold font-mono-tabular text-amber-700 dark:text-amber-400">
                          {mod.pendingCount} {isLo ? 'ລໍຖ້າ' : 'pending'}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className={`flex items-center justify-between gap-2 pt-2 border-t text-xs ${meta.cardDivider}`}>
                    <span className="text-slate-600 dark:text-slate-400 truncate">
                      {isLo ? mod.secondaryNoteLo : mod.secondaryNoteEn}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onNavigate(mod.id, mod.id === 'hrm' ? selectedHrmSub : undefined);
                      }}
                      className={`inline-flex items-center gap-1 font-semibold hover:underline whitespace-nowrap shrink-0 cursor-pointer ${meta.accentText}`}
                    >
                      <span>{isLo ? 'ເປີດໜ້າ' : 'Open'}</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Section 2: Selected Module Detail Workspace & Direct Menu Links */}
      {activeModule && (
        <section
          aria-label={isLo ? 'ລາຍລະອຽດໂມດູນທີ່ເລືອກ' : 'Selected module workspace'}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden"
        >
          {/* Workspace Header */}
          <div className="p-5 sm:p-6 border-b border-slate-200 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5 min-w-0">
              {(() => {
                const ActiveIcon = MAIN_MODULE_ICONS[activeModule.id].icon;
                return (
                  <span
                    className={`w-11 h-11 rounded-lg flex items-center justify-center shrink-0 ${MAIN_MODULE_ICONS[activeModule.id].surfaceBadge}`}
                  >
                    <ActiveIcon className="w-5 h-5" />
                  </span>
                );
              })()}
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-bold text-slate-950 dark:text-white leading-tight">
                    {t(`modules.${activeModule.id}`)}
                  </h2>
                  <span className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
                    · {activeModule.submenus.length} {isLo ? 'ເມນູເຊື່ອມຕໍ່' : 'linked views'}
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 max-w-3xl leading-relaxed">
                  {isLo ? activeModule.descriptionLo : activeModule.descriptionEn}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <Button
                variant="primary"
                onClick={() =>
                  onNavigate(activeModule.id, activeModule.id === 'hrm' ? selectedHrmSub : undefined)
                }
              >
                <span>
                  {isLo
                    ? `ເຂົ້າໄປໜ້າ ${t(`modules.${activeModule.id}`)}`
                    : `Open ${t(`modules.${activeModule.id}`)}`}
                </span>
                <ArrowRight className="w-4 h-4 ml-1.5" />
              </Button>
            </div>
          </div>

          {/* 4-Column Colorized Metric Strip */}
          <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/30 grid grid-cols-2 lg:grid-cols-4 gap-3">
            {activeModule.stats.map((stat, idx) => {
              const toneStyle = getCardGridTone(idx);
              return (
                <div key={idx} className={`rounded-lg border px-4 py-3 space-y-1 ${toneStyle.surface}`}>
                  <div className="text-xs font-semibold text-slate-700 dark:text-slate-200 truncate">
                    {stat.label}
                  </div>
                  <div className={`text-lg font-bold font-mono-tabular truncate ${toneStyle.valueText}`}>
                    {typeof stat.value === 'number' ? stat.value.toLocaleString() : stat.value}
                  </div>
                  {stat.detail && (
                    <div className="text-xs text-slate-600 dark:text-slate-400 font-mono-tabular truncate">
                      {stat.detail}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Sub-Menu Directory (All 20 HRM sub-menus grouped cleanly, or module sub-links) */}
          <div className="p-5 sm:p-6 border-b border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {activeModule.id === 'hrm'
                  ? isLo
                    ? 'ເລືອກເມນູຍ່ອຍ HRM ເພື່ອເບິ່ງຂໍ້ມູນ ຫຼື ກົດເຊື່ອມຕໍ່ເຂົ້າໃຊ້ງານ'
                    : 'Select an HRM sub-menu to preview data or jump directly in'
                  : isLo
                  ? 'ເມນູເຊື່ອມຕໍ່ພາຍໃນໂມດູນ'
                  : 'Direct Menu Links in This Module'}
              </h3>
              {activeModule.id === 'hrm' && (
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {isLo
                    ? 'ກົດ 1 ຄັ້ງເພື່ອເບິ່ງຂໍ້ມູນ · ກົດປຸ່ມ "ເປີດ" ເພື່ອໄປໜ້ານັ້ນທັນທີ'
                    : 'Click to preview records · Click "Open" to jump straight to that menu'}
                </span>
              )}
            </div>

            {activeModule.id === 'hrm' ? (
              <div className="space-y-5">
                {groupedHrmSubmenus.map(([groupLabel, items]) => (
                  <div key={groupLabel} className="space-y-2.5">
                    <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      {groupLabel}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5">
                      {items.map((sub) => {
                        const subKey = sub.targetHrmSub || 'hr-overview';
                        const subMeta = HRM_SUBMODULE_ICONS[subKey];
                        const SubIcon = subMeta.icon;
                        const isSubSelected = selectedHrmSub === subKey;
                        return (
                          <div
                            key={sub.id}
                            role="button"
                            tabIndex={0}
                            aria-pressed={isSubSelected}
                            onClick={() => setSelectedHrmSub(subKey)}
                            onDoubleClick={() => onNavigate('hrm', subKey)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                setSelectedHrmSub(subKey);
                              }
                            }}
                            className={`rounded-md p-3 border transition-all cursor-pointer flex items-center justify-between gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0755AD] ${
                              isSubSelected ? subMeta.cardSelectedSurface : subMeta.cardSurface
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span
                                className={`w-7 h-7 rounded-md flex items-center justify-center shrink-0 ${subMeta.surfaceBadge}`}
                              >
                                <SubIcon className="w-3.5 h-3.5" />
                              </span>
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                                  {isLo ? sub.labelLo : sub.labelEn}
                                </div>
                                <div className="text-[11px] text-slate-600 dark:text-slate-400 font-mono-tabular truncate">
                                  <span className={`font-semibold ${subMeta.cardValueText}`}>
                                    {sub.count.toLocaleString()}
                                  </span>{' '}
                                  {isLo ? 'ລາຍການ' : 'records'}
                                  {sub.pendingCount > 0 && (
                                    <span className="text-amber-700 dark:text-amber-400">
                                      {' '}
                                      · {sub.pendingCount} {isLo ? 'ລໍຖ້າ' : 'pending'}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onNavigate('hrm', subKey);
                              }}
                              title={isLo ? `ເປີດເມນູ ${sub.labelLo}` : `Open ${sub.labelEn}`}
                              className={`px-2 py-1 rounded text-[11px] font-semibold hover:bg-black/5 dark:hover:bg-white/10 whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-0.5 ${subMeta.accentText}`}
                            >
                              <span>{isLo ? 'ເປີດ' : 'Open'}</span>
                              <ArrowUpRight className="w-3 h-3" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {visibleSubmenus.map((sub, idx) => {
                  const toneStyle = getCardGridTone(idx);
                  return (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => onNavigate(sub.targetModule, sub.targetHrmSub)}
                      className={`group text-left rounded-md p-3.5 border transition-all flex items-center justify-between gap-3 cursor-pointer ${toneStyle.surface}`}
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {isLo ? sub.labelLo : sub.labelEn}
                        </div>
                        <div className="text-xs text-slate-600 dark:text-slate-400 truncate">
                          {isLo ? sub.descriptionLo : sub.descriptionEn}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className={`text-xs font-bold font-mono-tabular ${toneStyle.valueText}`}>
                          {sub.count.toLocaleString()}
                        </span>
                        <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-[#0755AD] dark:group-hover:text-sky-400" />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Live Data Preview Table — Clicking any row connects directly to that menu */}
          <div className="p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {activeModule.id === 'hrm' && activeHrmSubMeta
                    ? `${isLo ? 'ຂໍ້ມູນລ່າສຸດໃນເມນູ' : 'Live Records in'}: ${
                        isLo ? activeHrmSubMeta.labelLo : activeHrmSubMeta.labelEn
                      }`
                    : `${isLo ? 'ຂໍ້ມູນລ່າສຸດໃນໂມດູນ' : 'Live Records in'}: ${t(`modules.${activeModule.id}`)}`}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {isLo
                    ? 'ກົດແຖວຂໍ້ມູນໃດກໍໄດ້ ເພື່ອເຊື່ອມຕໍ່ໄປຍັງໜ້າຈັດການເມນູນັ້ນໂດຍກົງ'
                    : 'Click any row below to navigate directly to its management menu'}
                </p>
              </div>

              <button
                type="button"
                onClick={() =>
                  onNavigate(activeModule.id, activeModule.id === 'hrm' ? selectedHrmSub : undefined)
                }
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0755AD] dark:text-sky-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>
                  {isLo ? 'ເບິ່ງຂໍ້ມູນທັງໝົດໃນເມນູນີ້' : 'View all records in this menu'}
                </span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {activePreviewRecords.length === 0 ? (
              <div className="border border-dashed border-slate-300 dark:border-slate-700 rounded-lg py-10 px-4 text-center space-y-3">
                <div className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  {isLo
                    ? 'ຍັງບໍ່ມີລາຍການຂໍ້ມູນໃນເມນູນີ້ຕາມຂອບເຂດພະແນກທີ່ເລືອກ'
                    : 'No records found in this menu for the selected department scope'}
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    onNavigate(activeModule.id, activeModule.id === 'hrm' ? selectedHrmSub : undefined)
                  }
                >
                  {isLo ? 'ເປີດເມນູເພື່ອເພີ່ມຂໍ້ມູນ' : 'Open menu to add first entry'}
                </Button>
              </div>
            ) : (
              <>
                {/* Smartphone Touch Card List */}
                <div className="sm:hidden divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                  {activePreviewRecords.map((row) => (
                    <button
                      key={row.id}
                      type="button"
                      onClick={() => onNavigate(row.targetModule, row.targetHrmSub)}
                      className="w-full text-left p-3.5 bg-white dark:bg-slate-900 hover:bg-sky-50/50 dark:hover:bg-slate-800/60 transition-colors space-y-2 cursor-pointer"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {row.primary}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                            {row.secondary}
                          </div>
                        </div>
                        <ChevronRight className="w-4 h-4 text-[#0755AD] dark:text-sky-400 shrink-0 mt-0.5" />
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-100 dark:border-slate-800/80 text-xs">
                        <div className="flex items-center gap-2 min-w-0">
                          <StatusBadge status={row.status} label={row.statusLabel} />
                          {row.departmentCode && (
                            <span className="font-mono-tabular text-[11px] text-slate-600 dark:text-slate-400 truncate">
                              {row.departmentCode}
                            </span>
                          )}
                        </div>
                        <span className="font-mono-tabular text-[11px] text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {row.metaRight}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>

                {/* Tablet / Notebook / Desktop Table */}
                <div className="hidden sm:block overflow-x-auto touch-scroll-x border border-slate-200 dark:border-slate-800 rounded-lg">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                        <th className="py-2.5 px-3.5">{isLo ? 'ລາຍການຂໍ້ມູນ' : 'Record'}</th>
                        <th className="py-2.5 px-3.5 hidden md:table-cell">{t('common.department')}</th>
                        <th className="py-2.5 px-3.5">{t('common.status')}</th>
                        <th className="py-2.5 px-3.5 text-right">{isLo ? 'ລາຍລະອຽດ / ວັນທີ' : 'Value / Date'}</th>
                        <th className="py-2.5 px-3.5 text-right w-20">{t('common.actions')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                      {activePreviewRecords.map((row) => (
                        <tr
                          key={row.id}
                          onClick={() => onNavigate(row.targetModule, row.targetHrmSub)}
                          className="hover:bg-sky-50/50 dark:hover:bg-slate-800/60 transition-colors cursor-pointer"
                        >
                          <td className="py-2.5 px-3.5">
                            <div className="font-semibold text-slate-900 dark:text-slate-100 truncate max-w-md">
                              {row.primary}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-md">
                              {row.secondary}
                            </div>
                          </td>
                          <td className="py-2.5 px-3.5 hidden md:table-cell font-mono-tabular text-slate-700 dark:text-slate-300 whitespace-nowrap">
                            {row.departmentCode}
                          </td>
                          <td className="py-2.5 px-3.5 whitespace-nowrap">
                            <StatusBadge status={row.status} label={row.statusLabel} />
                          </td>
                          <td className="py-2.5 px-3.5 text-right font-mono-tabular text-slate-700 dark:text-slate-300 whitespace-nowrap">
                            {row.metaRight}
                          </td>
                          <td className="py-2.5 px-3.5 text-right whitespace-nowrap">
                            <span className="inline-flex items-center gap-1 font-semibold text-[#0755AD] dark:text-sky-400">
                              <span>{isLo ? 'ເປີດ' : 'Open'}</span>
                              <ChevronRight className="w-3.5 h-3.5" />
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </section>
      )}
    </div>
  );
};
