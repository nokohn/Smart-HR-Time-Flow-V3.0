import React from 'react';
import { Building2, Check, ChevronDown, Layers, RotateCcw, Search, X } from 'lucide-react';
import type { LanguageCode, OrganizationalUnit, UserProfile } from '../types/enterprise';
import {
  filterDepartmentOptions,
  formatSelectedDepartmentTrigger,
  matchesDepartmentScope,
  normalizeDepartmentKey,
  resolveAuthorizedDepartments
} from '../utils/departmentScope';
import { useToast } from '../hooks/useToast';

interface DepartmentQuickSelectProps {
  profile: UserProfile;
  units: OrganizationalUnit[];
  selectedDepartment: string;
  onDepartmentChange: (deptId: string) => void;
  lang: LanguageCode;
  departmentHeadcounts?: Record<string, number>;
  moduleCount?: number;
  compact?: boolean;
}

interface SelectOptionItem {
  id: string;
  code: string;
  label: string;
  sublabel?: string;
  isAll?: boolean;
  isExec?: boolean;
  headcount?: number;
}

export const DepartmentQuickSelect: React.FC<DepartmentQuickSelectProps> = ({
  profile,
  units,
  selectedDepartment,
  onDepartmentChange,
  lang,
  departmentHeadcounts,
  moduleCount = 13,
  compact = false
}) => {
  const { pushToast } = useToast();
  const isLo = lang === 'lo';

  const [open, setOpen] = React.useState(false);
  const [searchQuery, setSearchQuery] = React.useState('');
  const [highlightedIndex, setHighlightedIndex] = React.useState(0);

  const containerRef = React.useRef<HTMLDivElement>(null);
  const searchInputRef = React.useRef<HTMLInputElement>(null);

  const scope = React.useMemo(() => resolveAuthorizedDepartments(profile, units), [profile, units]);
  const trigger = React.useMemo(
    () => formatSelectedDepartmentTrigger(selectedDepartment, scope.units, lang),
    [selectedDepartment, scope.units, lang]
  );

  const totalHeadcount = React.useMemo(() => {
    if (!departmentHeadcounts) return undefined;
    const keys = Object.keys(departmentHeadcounts);
    if (keys.length === 0) return undefined;
    return scope.units.reduce((sum, u) => {
      const key = normalizeDepartmentKey(u.departmentId);
      return sum + (departmentHeadcounts[key] ?? 0);
    }, 0);
  }, [departmentHeadcounts, scope.units]);

  const options = React.useMemo<SelectOptionItem[]>(() => {
    const filteredUnits = filterDepartmentOptions(scope.units, searchQuery);
    const list: SelectOptionItem[] = [];

    const queryLower = searchQuery.trim().toLowerCase();
    const showAllOption =
      scope.canSelectAll &&
      (!queryLower ||
        'all'.includes(queryLower) ||
        'all departments'.includes(queryLower) ||
        'ທຸກພະແນກ'.includes(queryLower));

    if (showAllOption) {
      list.push({
        id: 'ALL',
        code: 'ALL',
        label: isLo ? 'ທຸກພະແນກໃນຂອບເຂດສິດ' : 'All Authorized Departments',
        sublabel: isLo ? `${scope.units.length} ໜ່ວຍງານ · ທັງ ${moduleCount} ໂມດູນ` : `${scope.units.length} units · All ${moduleCount} modules`,
        isAll: true,
        headcount: totalHeadcount
      });
    }

    filteredUnits.forEach((u) => {
      const key = normalizeDepartmentKey(u.departmentId);
      const count = departmentHeadcounts && key in departmentHeadcounts ? departmentHeadcounts[key] : undefined;
      list.push({
        id: u.departmentId,
        code: u.code,
        label: isLo ? u.nameLo : u.nameEn,
        sublabel: isLo ? u.nameEn : u.nameLo,
        isExec: u.unitType === 'EXECUTIVE_MANAGEMENT',
        headcount: count
      });
    });

    return list;
  }, [scope.units, scope.canSelectAll, searchQuery, isLo, moduleCount, totalHeadcount, departmentHeadcounts]);

  React.useEffect(() => {
    if (!open) {
      setSearchQuery('');
      return;
    }
    const activeIdx = options.findIndex((o) =>
      o.id === 'ALL' ? selectedDepartment === 'ALL' : matchesDepartmentScope(o.id, selectedDepartment)
    );
    setHighlightedIndex(activeIdx >= 0 ? activeIdx : 0);
    const frame = requestAnimationFrame(() => {
      searchInputRef.current?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [open]);

  React.useEffect(() => {
    setHighlightedIndex(0);
  }, [searchQuery]);

  React.useEffect(() => {
    if (!open) return;
    const handleOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [open]);

  const handleSelect = (targetId: string) => {
    setOpen(false);
    if (
      (targetId === 'ALL' && selectedDepartment === 'ALL') ||
      (targetId !== 'ALL' && matchesDepartmentScope(targetId, selectedDepartment))
    ) {
      return;
    }
    onDepartmentChange(targetId);
    const nextSummary = formatSelectedDepartmentTrigger(targetId, scope.units, lang);
    pushToast(
      'info',
      targetId === 'ALL'
        ? isLo
          ? `ສະຫຼັບຂອບເຂດເປັນທຸກພະແນກແລ້ວ (ທັງ ${moduleCount} ໂມດູນ)`
          : `Switched context to All Departments across all ${moduleCount} modules`
        : isLo
        ? `ສະຫຼັບຂອບເຂດເປັນ ${nextSummary.shortCode} ແລ້ວ (ທັງ ${moduleCount} ໂມດູນ)`
        : `Switched context to ${nextSummary.shortCode} across all ${moduleCount} modules`
    );
  };

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (!open || options.length === 0) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setHighlightedIndex((prev) => (prev + 1) % options.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setHighlightedIndex((prev) => (prev - 1 + options.length) % options.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const target = options[highlightedIndex];
      if (target) handleSelect(target.id);
    }
  };

  // Single-department read-only badge when user cannot switch contexts
  if (!scope.canSwitchContext) {
    return (
      <div
        title={trigger.fullLabel}
        className={`${
          compact ? 'h-10' : 'h-9'
        } px-2.5 inline-flex items-center gap-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-xs font-medium text-slate-800 dark:text-slate-200 whitespace-nowrap shrink-0`}
      >
        <Building2 className="w-3.5 h-3.5 text-[#0755AD] dark:text-sky-400 shrink-0" />
        <span className="font-mono-tabular font-semibold">{trigger.shortCode}</span>
      </div>
    );
  }

  return (
    <div ref={containerRef} className="relative shrink-0">
      <div
        className={`inline-flex items-center rounded-md border transition-colors ${
          trigger.isFiltered
            ? 'border-[#0755AD]/60 dark:border-sky-500/60 bg-sky-50/80 dark:bg-sky-950/50 text-[#0B2447] dark:text-sky-100'
            : 'border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 hover:bg-slate-100/80 dark:hover:bg-slate-700/70'
        }`}
      >
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-label={isLo ? 'ຕົວກອງພະແນກດ່ວນ' : 'Quick-select department filter'}
          title={trigger.fullLabel}
          className={`${
            compact ? 'h-10 px-2.5' : 'h-9 px-2.5'
          } inline-flex items-center gap-2 text-xs font-medium whitespace-nowrap focus:outline-none focus:ring-2 focus:ring-[#0755AD]/40 rounded-md cursor-pointer`}
        >
          {trigger.isFiltered ? (
            <Building2 className="w-3.5 h-3.5 text-[#0755AD] dark:text-sky-400 shrink-0" />
          ) : (
            <Layers className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
          )}

          <span className="flex items-center gap-1.5 min-w-0">
            <span
              className={`font-semibold ${
                trigger.isFiltered ? 'font-mono-tabular text-[#0755AD] dark:text-sky-300' : ''
              }`}
            >
              {trigger.shortCode}
            </span>
            {!compact && trigger.isFiltered && trigger.label !== trigger.shortCode && (
              <span className="hidden xl:inline text-slate-600 dark:text-slate-300 truncate max-w-[140px]">
                · {trigger.label}
              </span>
            )}
            {!trigger.isFiltered && scope.units.length > 0 && (
              <span className="hidden xl:inline font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400">
                ({scope.units.length})
              </span>
            )}
          </span>

          <ChevronDown
            className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${
              open ? 'rotate-180' : ''
            } ${trigger.isFiltered ? 'text-[#0755AD] dark:text-sky-400' : 'text-slate-500 dark:text-slate-400'}`}
          />
        </button>

        {scope.canSelectAll && trigger.isFiltered && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleSelect('ALL');
            }}
            aria-label={isLo ? 'ກັບຄືນທຸກພະແນກ' : 'Reset to all departments'}
            title={isLo ? 'ກັບຄືນທຸກພະແນກ' : 'Reset to all departments'}
            className={`${
              compact ? 'h-10 w-8' : 'h-9 w-7'
            } inline-flex items-center justify-center border-l border-[#0755AD]/25 dark:border-sky-500/30 text-[#0755AD] dark:text-sky-300 hover:bg-sky-100/90 dark:hover:bg-sky-900/60 rounded-r-md focus:outline-none focus:ring-2 focus:ring-[#0755AD]/40 cursor-pointer`}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {open && (
        <div
          role="dialog"
          aria-label={isLo ? 'ເລືອກພະແນກສຳລັບທຸກໂມດູນ' : 'Switch department context'}
          onKeyDown={handleKeyDown}
          className="absolute right-0 mt-1.5 w-[310px] sm:w-[360px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg shadow-xl z-50 overflow-hidden"
        >
          {/* Dropdown Header */}
          <div className="px-3.5 py-2.5 bg-slate-50/90 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700/80 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-bold text-[#0B2447] dark:text-white truncate">
                {isLo ? 'ສະຫຼັບຂອບເຂດພະແນກດ່ວນ' : 'Quick Department Context'}
              </div>
              <div className="text-[11px] text-slate-600 dark:text-slate-400 truncate">
                {isLo
                  ? `ນຳໃຊ້ທັນທີທົ່ວທັງ ${moduleCount} ໂມດູນ`
                  : `Applies instantly across all ${moduleCount} modules`}
              </div>
            </div>
            {scope.canSelectAll && trigger.isFiltered && (
              <button
                type="button"
                onClick={() => handleSelect('ALL')}
                className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold text-[#0755AD] dark:text-sky-300 hover:bg-sky-100/70 dark:hover:bg-sky-900/50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>{isLo ? 'ທັງໝົດ' : 'Reset'}</span>
              </button>
            )}
          </div>

          {/* Search Input */}
          <div className="p-2.5 border-b border-slate-100 dark:border-slate-800">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={isLo ? 'ຄົ້ນຫາລະຫັດ ຫຼື ຊື່ພະແນກ...' : 'Search department code or name...'}
                className="w-full h-8 pl-8 pr-7 text-xs rounded-md bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0755AD]/35 focus:border-[#0755AD]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label={isLo ? 'ລ້າງຄຳຄົ້ນຫາ' : 'Clear search'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Options List */}
          <div role="listbox" className="max-h-72 overflow-y-auto py-1 divide-y divide-slate-100/80 dark:divide-slate-800/80">
            {options.length === 0 ? (
              <div className="px-4 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                {isLo ? 'ບໍ່ພົບພະແນກທີ່ຕົງກັບຄຳຄົ້ນຫາ' : 'No matching departments found'}
              </div>
            ) : (
              options.map((opt, idx) => {
                const isSelected = opt.isAll
                  ? selectedDepartment === 'ALL'
                  : matchesDepartmentScope(opt.id, selectedDepartment);
                const isHighlighted = idx === highlightedIndex;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onMouseEnter={() => setHighlightedIndex(idx)}
                    onClick={() => handleSelect(opt.id)}
                    className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-sky-50/90 dark:bg-sky-950/50'
                        : isHighlighted
                        ? 'bg-slate-50 dark:bg-slate-800/80'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`font-mono-tabular text-[11px] font-bold shrink-0 ${
                            opt.isAll
                              ? 'text-slate-700 dark:text-slate-200'
                              : isSelected
                              ? 'text-[#0755AD] dark:text-sky-300'
                              : 'text-[#0B2447] dark:text-slate-100'
                          }`}
                        >
                          {opt.code}
                        </span>
                        {opt.isExec && (
                          <span className="text-[10px] font-medium text-amber-700 dark:text-amber-300 shrink-0">
                            · {isLo ? 'ບໍລິຫານ' : 'Exec'}
                          </span>
                        )}
                        <span
                          className={`text-xs truncate ${
                            isSelected
                              ? 'font-semibold text-[#0B2447] dark:text-white'
                              : 'font-medium text-slate-800 dark:text-slate-200'
                          }`}
                        >
                          {opt.label}
                        </span>
                      </div>
                      {opt.sublabel && (
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                          {opt.sublabel}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {typeof opt.headcount === 'number' && (
                        <span className="text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400">
                          {opt.headcount} {isLo ? 'ຄົນ' : 'staff'}
                        </span>
                      )}
                      <span className="w-4 h-4 flex items-center justify-center">
                        {isSelected && <Check className="w-4 h-4 text-[#0755AD] dark:text-sky-400" />}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {/* Footer Hint */}
          <div className="px-3.5 py-2 bg-slate-50/70 dark:bg-slate-800/50 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span className="truncate">
              {trigger.isFiltered
                ? isLo
                  ? `ກຳລັງກອງ: ${trigger.shortCode}`
                  : `Active scope: ${trigger.shortCode}`
                : isLo
                ? `ສະແດງຂໍ້ມູນທຸກພະແນກ (${scope.units.length})`
                : `Viewing all ${scope.units.length} units`}
            </span>
            <span className="font-mono-tabular hidden sm:inline shrink-0">↑↓ ↵ Esc</span>
          </div>
        </div>
      )}
    </div>
  );
};
