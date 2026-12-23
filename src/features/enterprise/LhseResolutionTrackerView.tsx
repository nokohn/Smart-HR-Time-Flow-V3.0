import React from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Clock,
  Eye,
  LayoutList,
  Plus,
  Search,
  UserCheck,
  Users,
  X
} from 'lucide-react';
import {
  Button,
  DataTable,
  Input,
  Modal,
  MultiSelectStatusFilter,
  Select,
  StatusBadge,
  Textarea,
  type ColumnDef
} from '../../components/ui';
import { buildDynamicStatusOptions } from '../../utils/multiSelectStatusFilter';
import { formatDepartmentCode, formatVientianeDate } from '../../services/firestoreService';
import { CARD_GRID_TONES } from '../../config/moduleIcons';
import {
  addCalendarDaysIso,
  classifyResolutionDeadline,
  computeResolutionSummary,
  endOfMonthIso,
  filterAndSortResolutions,
  getVientianeTodayIso,
  groupResolutionsByOwner,
  type ResolutionDeadlineFilter,
  type ResolutionDeadlineInfo,
  type ResolutionSortKey
} from '../../utils/lhseResolutions';
import type {
  EmployeeRecord,
  LanguageCode,
  LhseMeetingRecord,
  LhseMeetingResolutionRecord,
  LhseResolutionPriority,
  LhseResolutionStatus,
  OrganizationalUnit,
  UserProfile
} from '../../types/enterprise';

const PRIORITY_LABELS: Record<LhseResolutionPriority, { lo: string; en: string }> = {
  URGENT: { lo: 'ດ່ວນພິເສດ', en: 'Urgent' },
  HIGH: { lo: 'ສຳຄັນສູງ', en: 'High' },
  NORMAL: { lo: 'ປົກກະຕິ', en: 'Normal' }
};

const STATUS_LABELS: Record<LhseResolutionStatus, { lo: string; en: string }> = {
  OPEN: { lo: 'ລໍຖ້າຈັດຕັ້ງປະຕິບັດ', en: 'Open' },
  IN_PROGRESS: { lo: 'ກຳລັງຈັດຕັ້ງປະຕິບັດ', en: 'In Progress' },
  IMPLEMENTED: { lo: 'ຈັດຕັ້ງປະຕິບັດສຳເລັດ', en: 'Implemented' },
  DEFERRED: { lo: 'ເລື່ອນພິຈາລະນາ', en: 'Deferred' }
};

export interface ResolutionUpdateInput {
  status: LhseResolutionStatus;
  progressNotes: string;
  responsibleEmployeeId?: string;
  responsiblePersonName?: string;
  departmentId?: string;
  targetDeadline?: string;
  priority?: LhseResolutionPriority;
}

export interface LhseResolutionTrackerViewProps {
  profile: UserProfile;
  lang: LanguageCode;
  units: OrganizationalUnit[];
  activeEmployees: EmployeeRecord[];
  sessions: LhseMeetingRecord[];
  resolutions: LhseMeetingResolutionRecord[];
  selectedSessionId: string;
  onSelectSessionId: (sessionId: string) => void;
  canGovern: boolean;
  canContribute: boolean;
  saving: boolean;
  onOpenCreateResolution: (presetSessionId?: string) => void;
  onQuickTransition: (res: LhseMeetingResolutionRecord, nextStatus: LhseResolutionStatus) => Promise<void>;
  onBulkTransition?: (
    resolutions: LhseMeetingResolutionRecord[],
    nextStatus: LhseResolutionStatus
  ) => Promise<void>;
  onSaveResolutionUpdate: (
    res: LhseMeetingResolutionRecord,
    input: ResolutionUpdateInput,
    mode: 'FULL_GOVERN' | 'CREATOR_ASSIGN' | 'PROGRESS_ONLY'
  ) => Promise<boolean>;
  onFilteredChange?: (rows: LhseMeetingResolutionRecord[]) => void;
}

export const LhseResolutionTrackerView: React.FC<LhseResolutionTrackerViewProps> = ({
  profile,
  lang,
  units,
  activeEmployees,
  sessions,
  resolutions,
  selectedSessionId,
  onSelectSessionId,
  canGovern,
  canContribute,
  saving,
  onOpenCreateResolution,
  onQuickTransition,
  onBulkTransition,
  onSaveResolutionUpdate,
  onFilteredChange
}) => {
  const isLo = lang === 'lo';
  const todayIso = React.useMemo(() => getVientianeTodayIso(), []);
  const isSuperAdmin = profile.roleTemplate === 'SUPER_ADMIN';

  // Local employee link for "Assigned to Me" filter
  const myEmployee = React.useMemo(
    () => activeEmployees.find((e) => e.linkedUserId === profile.uid),
    [activeEmployees, profile.uid]
  );

  // Sub-view UI controls
  const [viewMode, setViewMode] = React.useState<'table' | 'owners'>('table');
  const [search, setSearch] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState<LhseResolutionStatus[]>([]);
  const [priorityFilter, setPriorityFilter] = React.useState<'ALL' | LhseResolutionPriority>('ALL');
  const [deadlineFilter, setDeadlineFilter] = React.useState<ResolutionDeadlineFilter>('ALL');
  const [ownerFilter, setOwnerFilter] = React.useState<string>('ALL');
  const [sortKey, setSortKey] = React.useState<ResolutionSortKey>('OVERDUE_FIRST');

  // Detail modal
  const [detailTarget, setDetailTarget] = React.useState<LhseMeetingResolutionRecord | null>(null);

  // Assign / Edit Deadline & Progress modal
  const [editTarget, setEditTarget] = React.useState<LhseMeetingResolutionRecord | null>(null);
  const [editEmpId, setEditEmpId] = React.useState('');
  const [editCustomOwner, setEditCustomOwner] = React.useState('');
  const [editDeptId, setEditDeptId] = React.useState('');
  const [editDeadline, setEditDeadline] = React.useState('');
  const [editPriority, setEditPriority] = React.useState<LhseResolutionPriority>('HIGH');
  const [editStatus, setEditStatus] = React.useState<LhseResolutionStatus>('OPEN');
  const [editNotes, setEditNotes] = React.useState('');

  // Active session context (if filtered to a specific LHSE meeting)
  const activeSession = React.useMemo(
    () => (selectedSessionId !== 'ALL' ? sessions.find((s) => s.id === selectedSessionId) || null : null),
    [sessions, selectedSessionId]
  );

  // Session-scoped base list (for summary strip counters)
  const sessionScopedResolutions = React.useMemo(
    () =>
      selectedSessionId === 'ALL'
        ? resolutions
        : resolutions.filter((r) => r.meetingId === selectedSessionId),
    [resolutions, selectedSessionId]
  );

  const summary = React.useMemo(
    () => computeResolutionSummary(sessionScopedResolutions, todayIso),
    [sessionScopedResolutions, todayIso]
  );

  const resolutionStatusOptions = React.useMemo(
    () =>
      buildDynamicStatusOptions(sessionScopedResolutions, {
        getStatus: (r) => r.status,
        knownStatuses: (Object.keys(STATUS_LABELS) as LhseResolutionStatus[]).map((k) => ({
          value: k,
          label: isLo ? STATUS_LABELS[k].lo : STATUS_LABELS[k].en
        })),
        includeZeroCountKnown: true,
        selectedValues: statusFilter
      }),
    [sessionScopedResolutions, isLo, statusFilter]
  );

  const filteredResolutions = React.useMemo(
    () =>
      filterAndSortResolutions(resolutions, {
        search,
        sessionId: selectedSessionId,
        status: statusFilter,
        priority: priorityFilter,
        deadlineFilter,
        ownerFilter,
        sortKey,
        currentUserUid: profile.uid,
        currentEmployeeId: myEmployee?.id,
        currentDisplayName: profile.displayName,
        todayIso
      }),
    [
      resolutions,
      search,
      selectedSessionId,
      statusFilter,
      priorityFilter,
      deadlineFilter,
      ownerFilter,
      sortKey,
      profile.uid,
      myEmployee?.id,
      profile.displayName,
      todayIso
    ]
  );

  React.useEffect(() => {
    onFilteredChange?.(filteredResolutions);
  }, [filteredResolutions, onFilteredChange]);

  const ownerGroups = React.useMemo(
    () => groupResolutionsByOwner(filteredResolutions, todayIso),
    [filteredResolutions, todayIso]
  );

  const allOwnerOptions = React.useMemo(() => {
    const groups = groupResolutionsByOwner(sessionScopedResolutions, todayIso);
    return groups.map((g) => ({
      value: g.ownerKey,
      label: `${g.ownerName} (${g.active}/${g.total})`
    }));
  }, [sessionScopedResolutions, todayIso]);

  const getEditMode = (
    res: LhseMeetingResolutionRecord
  ): 'FULL_GOVERN' | 'CREATOR_ASSIGN' | 'PROGRESS_ONLY' | null => {
    if (!canContribute) return null;
    if (res.status === 'IMPLEMENTED' && !isSuperAdmin) return null;
    if (canGovern) return 'FULL_GOVERN';
    if (res.createdBy === profile.uid) return 'CREATOR_ASSIGN';
    if (res.departmentId === profile.departmentId) return 'PROGRESS_ONLY';
    return null;
  };

  const openEditModal = (res: LhseMeetingResolutionRecord) => {
    setEditTarget(res);
    setEditEmpId(res.responsibleEmployeeId || '');
    setEditCustomOwner(res.responsiblePersonName || '');
    setEditDeptId(res.departmentId);
    setEditDeadline(res.targetDeadline || todayIso);
    setEditPriority(res.priority);
    setEditStatus(res.status);
    setEditNotes(res.progressNotes || '');
  };

  const handleEmployeePickerChange = (nextEmpId: string) => {
    setEditEmpId(nextEmpId);
    const matched = activeEmployees.find((emp) => emp.id === nextEmpId);
    if (matched) {
      setEditCustomOwner(isLo ? matched.fullNameLo : matched.fullNameEn || matched.fullNameLo);
      if (canGovern && matched.departmentId && matched.departmentId !== 'UNASSIGNED') {
        setEditDeptId(matched.departmentId);
      }
    }
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    const mode = getEditMode(editTarget);
    if (!mode) return;

    const matchedEmp = activeEmployees.find((emp) => emp.id === editEmpId);
    const resolvedOwnerName =
      editCustomOwner.trim() ||
      (matchedEmp
        ? isLo
          ? matchedEmp.fullNameLo
          : matchedEmp.fullNameEn || matchedEmp.fullNameLo
        : editTarget.responsiblePersonName);

    const ok = await onSaveResolutionUpdate(
      editTarget,
      {
        status: editStatus,
        progressNotes: editNotes.trim(),
        ...(mode !== 'PROGRESS_ONLY'
          ? {
              responsibleEmployeeId: matchedEmp ? matchedEmp.id : '',
              responsiblePersonName: resolvedOwnerName,
              targetDeadline: editDeadline || editTarget.targetDeadline,
              priority: editPriority
            }
          : {}),
        ...(mode === 'FULL_GOVERN' && editDeptId ? { departmentId: editDeptId } : {})
      },
      mode
    );

    if (ok) {
      setEditTarget(null);
      if (detailTarget?.id === editTarget.id) {
        setDetailTarget(null);
      }
    }
  };

  const renderDeadlineText = (info: ResolutionDeadlineInfo) => {
    const label = isLo ? info.labelLo : info.labelEn;
    if (info.state === 'OVERDUE') {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#DC2626] dark:text-rose-400">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          <span>{label}</span>
        </span>
      );
    }
    if (info.state === 'DUE_SOON') {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#D97706] dark:text-amber-400">
          <Clock className="w-3.5 h-3.5 shrink-0" />
          <span>{label}</span>
        </span>
      );
    }
    if (info.state === 'COMPLETED_ON_TIME') {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-[#16A34A] dark:text-emerald-400">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>{label}</span>
        </span>
      );
    }
    if (info.state === 'COMPLETED_LATE') {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-400">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>{label}</span>
        </span>
      );
    }
    return <span className="text-xs text-slate-500 dark:text-slate-400">{label}</span>;
  };

  const renderPriorityText = (priority: LhseResolutionPriority) => {
    const label = isLo ? PRIORITY_LABELS[priority].lo : PRIORITY_LABELS[priority].en;
    if (priority === 'URGENT') {
      return <span className="text-xs font-semibold text-[#DC2626] dark:text-rose-400">{label}</span>;
    }
    if (priority === 'HIGH') {
      return <span className="text-xs font-semibold text-[#D97706] dark:text-amber-400">{label}</span>;
    }
    return <span className="text-xs text-slate-600 dark:text-slate-400">{label}</span>;
  };

  const columns: ColumnDef<LhseMeetingResolutionRecord>[] = [
    {
      key: 'resolution',
      header: isLo ? 'ເລກທີມະຕິ / ເນື້ອໃນມອບໝາຍ' : 'Resolution & Action Item',
      sortValue: (r) => r.resolutionNumber,
      render: (r) => (
        <div className="min-w-0 space-y-0.5">
          <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            <span className="font-semibold text-[#0755AD] dark:text-sky-400">{r.resolutionNumber}</span>
            <span aria-hidden="true">·</span>
            <span>{r.resolutionCode}</span>
            <span aria-hidden="true">·</span>
            {renderPriorityText(r.priority)}
          </div>
          <button
            type="button"
            onClick={() => setDetailTarget(r)}
            className="text-left font-semibold text-slate-900 dark:text-white hover:text-[#0755AD] dark:hover:text-sky-400 text-sm truncate max-w-[320px] block transition-colors"
            title={r.subject}
          >
            {r.subject}
          </button>
          <div className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-[340px]">
            {r.meetingTitle}
            {r.progressNotes ? ` · ${r.progressNotes}` : ''}
          </div>
        </div>
      )
    },
    {
      key: 'assignee',
      header: isLo ? 'ຜູ້ຮັບຜິດຊອບ / ພະແນກ' : 'Assigned Owner & Dept',
      sortValue: (r) => r.responsiblePersonName,
      render: (r) => (
        <div className="text-xs space-y-0.5">
          <div className="font-semibold text-slate-900 dark:text-slate-100">{r.responsiblePersonName}</div>
          <div className="text-slate-500 dark:text-slate-400">{formatDepartmentCode(r.departmentId)}</div>
        </div>
      )
    },
    {
      key: 'deadline',
      header: isLo ? 'ກຳນົດສຳເລັດ / ສະຖານະເວລາ' : 'Completion Deadline',
      sortValue: (r) => r.targetDeadline,
      render: (r) => {
        const info = classifyResolutionDeadline(r, todayIso);
        return (
          <div className="text-xs space-y-0.5">
            <div className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
              {formatVientianeDate(r.targetDeadline)}
            </div>
            <div>{renderDeadlineText(info)}</div>
          </div>
        );
      }
    },
    {
      key: 'status',
      header: isLo ? 'ສະຖານະ' : 'Status',
      sortValue: (r) => r.status,
      render: (r) => (
        <div className="space-y-1">
          <StatusBadge
            status={r.status}
            label={isLo ? STATUS_LABELS[r.status]?.lo : STATUS_LABELS[r.status]?.en}
          />
          {r.completedDate && (
            <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {formatVientianeDate(r.completedDate)}
            </div>
          )}
        </div>
      )
    },
    {
      key: 'actions',
      header: isLo ? 'ມອບໝາຍ & ອັບເດດ' : 'Assign & Update',
      render: (r) => {
        const mode = getEditMode(r);
        return (
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setDetailTarget(r)}
              title={isLo ? 'ເບິ່ງລາຍລະອຽດມະຕິ' : 'View details'}
            >
              <Eye className="w-3.5 h-3.5" />
            </Button>
            {mode && (
              <Button
                size="sm"
                variant="outline"
                disabled={saving}
                onClick={() => openEditModal(r)}
              >
                <UserCheck className="w-3.5 h-3.5" />
                {mode === 'PROGRESS_ONLY'
                  ? isLo
                    ? 'ອັບເດດ'
                    : 'Progress'
                  : isLo
                  ? 'ມອບໝາຍ/ກຳນົດ'
                  : 'Assign / Date'}
              </Button>
            )}
            {mode && r.status === 'OPEN' && (
              <Button
                size="sm"
                variant="secondary"
                disabled={saving}
                onClick={() => void onQuickTransition(r, 'IN_PROGRESS')}
              >
                {isLo ? 'ເລີ່ມປະຕິບັດ' : 'Start'}
              </Button>
            )}
            {mode && r.status !== 'IMPLEMENTED' && (
              <Button
                size="sm"
                variant="primary"
                disabled={saving}
                onClick={() => void onQuickTransition(r, 'IMPLEMENTED')}
              >
                {isLo ? 'ສຳເລັດ' : 'Complete'}
              </Button>
            )}
          </div>
        );
      }
    }
  ];

  const hasActiveFilters =
    search.trim() !== '' ||
    selectedSessionId !== 'ALL' ||
    statusFilter.length > 0 ||
    priorityFilter !== 'ALL' ||
    deadlineFilter !== 'ALL' ||
    ownerFilter !== 'ALL';

  const resetAllFilters = () => {
    setSearch('');
    onSelectSessionId('ALL');
    setStatusFilter([]);
    setPriorityFilter('ALL');
    setDeadlineFilter('ALL');
    setOwnerFilter('ALL');
  };

  const editMode = editTarget ? getEditMode(editTarget) : null;

  return (
    <div className="space-y-5">
      {/* Sub-view Header & Mode Switcher */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div className="space-y-1">
          <h3 className="text-base font-semibold text-slate-900 dark:text-white tracking-tight">
            {isLo
              ? 'ສູນຕິດຕາມ ແລະ ມອບໝາຍມະຕິກອງປະຊຸມ ລຮລ ພ້ອມກຳນົດສຳເລັດ'
              : 'LHSE Actionable Resolutions & Completion Deadlines'}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {isLo
              ? 'ມອບໝາຍຜູ້ຮັບຜິດຊອບ, ຕິດຕາມກຳນົດເວລາສຳເລັດ, ແຈ້ງເຕືອນລາຍການກາຍກຳນົດ ແລະ ບັນທຶກຄວາມຄືບໜ້າການຈັດຕັ້ງປະຕິບັດ'
              : 'Assign responsible officers, manage completion deadlines, surface overdue commitments, and record execution progress'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Segmented View Toggle */}
          <div
            role="tablist"
            aria-label={isLo ? 'ຮູບແບບການສະແດງຜົນ' : 'Sub-view display mode'}
            className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700"
          >
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'table'}
              onClick={() => setViewMode('table')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                viewMode === 'table'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <LayoutList className="w-3.5 h-3.5" />
              <span>{isLo ? 'ຕາຕະລາງກຳນົດສຳເລັດ' : 'Deadlines Table'}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'owners'}
              onClick={() => setViewMode('owners')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                viewMode === 'owners'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>{isLo ? 'ມອບໝາຍຕາມຜູ້ຮັບຜິດຊອບ' : 'By Assignee'}</span>
            </button>
          </div>

          {canContribute && (
            <Button
              size="sm"
              variant="primary"
              onClick={() =>
                onOpenCreateResolution(selectedSessionId !== 'ALL' ? selectedSessionId : undefined)
              }
            >
              <Plus className="w-4 h-4" />
              <span>{isLo ? 'ມອບໝາຍມະຕິໃໝ່' : 'Assign Resolution'}</span>
            </Button>
          )}
        </div>
      </div>

      {/* Active Session Context Strip (when drilling down from a specific LHSE Session) */}
      {activeSession && (
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 px-4 py-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
          <div className="min-w-0">
            <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {isLo ? 'ກຳລັງກັ່ນຕອງຕາມກອງປະຊຸມ ລຮລ:' : 'Scoped to LHSE Session:'}{' '}
              <span className="font-semibold text-[#0755AD] dark:text-sky-400">
                {activeSession.sessionCode}
              </span>
              <span aria-hidden="true"> · </span>
              <span>{activeSession.sessionNumber}</span>
              <span aria-hidden="true"> · </span>
              <span>{formatVientianeDate(activeSession.meetingDate)}</span>
            </div>
            <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
              {activeSession.title}
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button
              size="sm"
              variant="outline"
              onClick={() => onSelectSessionId('ALL')}
            >
              <X className="w-3.5 h-3.5" />
              <span>{isLo ? 'ສະແດງທຸກກອງປະຊຸມ' : 'All Sessions'}</span>
            </Button>
          </div>
        </div>
      )}

      {/* Deadline Health Summary Strip (Colorized clickable quick-filter cards) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => setDeadlineFilter(deadlineFilter === 'OVERDUE' ? 'ALL' : 'OVERDUE')}
          className={`text-left p-4 rounded-xl border transition-all shadow-[0_1px_2px_rgba(11,36,71,0.04)] ${
            deadlineFilter === 'OVERDUE' ? CARD_GRID_TONES.rose.selected : CARD_GRID_TONES.rose.surface
          }`}
        >
          <div className="text-xs font-medium text-slate-600 dark:text-slate-300">
            {isLo ? 'ກາຍກຳນົດສຳເລັດ' : 'Overdue Deadlines'}
          </div>
          <div
            className={`mt-1 text-2xl font-bold font-mono tabular-nums ${
              summary.overdue > 0
                ? 'text-[#DC2626] dark:text-rose-400'
                : CARD_GRID_TONES.rose.valueText
            }`}
          >
            {summary.overdue}
          </div>
          <div className="mt-1 text-xs text-slate-600 dark:text-slate-400">
            {summary.overdue > 0
              ? isLo
                ? 'ຕ້ອງຕິດຕາມເລັ່ງດ່ວນ'
                : 'Requires immediate follow-up'
              : isLo
              ? 'ບໍ່ມີລາຍການກາຍກຳນົດ'
              : 'All commitments current'}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setDeadlineFilter(deadlineFilter === 'DUE_SOON' ? 'ALL' : 'DUE_SOON')}
          className={`text-left p-4 rounded-xl border transition-all shadow-[0_1px_2px_rgba(11,36,71,0.04)] ${
            deadlineFilter === 'DUE_SOON' ? CARD_GRID_TONES.amber.selected : CARD_GRID_TONES.amber.surface
          }`}
        >
          <div className="text-xs font-medium text-slate-600 dark:text-slate-300">
            {isLo ? 'ໃກ້ຄົບກຳນົດ (≤ 7 ມື້)' : 'Due Within 7 Days'}
          </div>
          <div
            className={`mt-1 text-2xl font-bold font-mono tabular-nums ${
              summary.dueSoon > 0
                ? 'text-[#D97706] dark:text-amber-400'
                : CARD_GRID_TONES.amber.valueText
            }`}
          >
            {summary.dueSoon}
          </div>
          <div className="mt-1 text-xs text-slate-600 dark:text-slate-400">
            {isLo ? `ດ່ວນພິເສດຄ້າງ ${summary.urgentOpen} ລາຍການ` : `${summary.urgentOpen} urgent open`}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setDeadlineFilter(deadlineFilter === 'ACTIVE' ? 'ALL' : 'ACTIVE')}
          className={`text-left p-4 rounded-xl border transition-all shadow-[0_1px_2px_rgba(11,36,71,0.04)] ${
            deadlineFilter === 'ACTIVE' ? CARD_GRID_TONES.blue.selected : CARD_GRID_TONES.blue.surface
          }`}
        >
          <div className="text-xs font-medium text-slate-600 dark:text-slate-300">
            {isLo ? 'ມະຕິທີ່ກຳລັງດຳເນີນການ' : 'Active Actionable Items'}
          </div>
          <div className={`mt-1 text-2xl font-bold font-mono tabular-nums ${CARD_GRID_TONES.blue.valueText}`}>
            {summary.active}
          </div>
          <div className="mt-1 text-xs text-slate-600 dark:text-slate-400 font-mono tabular-nums">
            {isLo
              ? `ລໍຖ້າ ${summary.open} · ກຳລັງເຮັດ ${summary.inProgress}`
              : `${summary.open} open · ${summary.inProgress} in progress`}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setDeadlineFilter(deadlineFilter === 'COMPLETED' ? 'ALL' : 'COMPLETED')}
          className={`text-left p-4 rounded-xl border transition-all shadow-[0_1px_2px_rgba(11,36,71,0.04)] ${
            deadlineFilter === 'COMPLETED' ? CARD_GRID_TONES.emerald.selected : CARD_GRID_TONES.emerald.surface
          }`}
        >
          <div className="text-xs font-medium text-slate-600 dark:text-slate-300">
            {isLo ? 'ສຳເລັດຕາມກຳນົດເວລາ' : 'On-Time Completion'}
          </div>
          <div className={`mt-1 text-2xl font-bold font-mono tabular-nums ${CARD_GRID_TONES.emerald.valueText}`}>
            {summary.implemented > 0 ? `${summary.onTimeRatePct}%` : '—'}
          </div>
          <div className="mt-1 text-xs text-slate-600 dark:text-slate-400 font-mono tabular-nums">
            {isLo
              ? `ຕາມກຳນົດ ${summary.completedOnTime}/${summary.implemented} · ລວມ ${summary.implementationRatePct}%`
              : `${summary.completedOnTime}/${summary.implemented} on time · ${summary.implementationRatePct}% done`}
          </div>
        </button>
      </div>

      {/* Interactive Segmented Deadline Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80">
          {(
            [
              { id: 'ALL', lo: 'ທັງໝົດ', en: 'All', count: summary.total },
              { id: 'OVERDUE', lo: 'ກາຍກຳນົດ', en: 'Overdue', count: summary.overdue },
              { id: 'DUE_SOON', lo: 'ໃກ້ກຳນົດ ≤ 7 ມື້', en: 'Due ≤ 7d', count: summary.dueSoon },
              { id: 'ACTIVE', lo: 'ກຳລັງປະຕິບັດ', en: 'Active', count: summary.active },
              { id: 'URGENT', lo: 'ດ່ວນພິເສດ', en: 'Urgent', count: summary.urgentOpen },
              { id: 'MINE', lo: 'ມອບໝາຍໃຫ້ຂ້ອຍ', en: 'Assigned to Me', count: null },
              { id: 'COMPLETED', lo: 'ສຳເລັດແລ້ວ', en: 'Implemented', count: summary.implemented }
            ] as Array<{ id: ResolutionDeadlineFilter; lo: string; en: string; count: number | null }>
          ).map((item) => {
            const active = deadlineFilter === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setDeadlineFilter(item.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <span>{isLo ? item.lo : item.en}</span>
                {item.count !== null && (
                  <span className="ml-1.5 font-mono tabular-nums text-[11px] opacity-75">
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {hasActiveFilters && (
          <Button size="sm" variant="ghost" onClick={resetAllFilters}>
            <X className="w-3.5 h-3.5" />
            <span>{isLo ? 'ລ້າງຕົວກອງ' : 'Reset Filters'}</span>
          </Button>
        )}
      </div>

      {/* Filter Toolbar */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-3">
        <div className="relative xl:col-span-2">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              isLo
                ? 'ຄົ້ນຫາເລກທີມະຕິ, ຫົວຂໍ້, ເນື້ອໃນຄຳຊີ້ນຳ, ຜູ້ຮັບຜິດຊອບ...'
                : 'Search resolution number, subject, directive, owner...'
            }
            className="w-full min-h-[40px] pl-9 pr-3 py-2 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
          />
        </div>

        <Select
          value={selectedSessionId}
          onChange={(e) => onSelectSessionId(e.target.value)}
          options={[
            { value: 'ALL', label: isLo ? 'ທຸກກອງປະຊຸມ ລຮລ' : 'All LHSE Sessions' },
            ...sessions.map((s) => ({
              value: s.id,
              label: `${s.sessionCode} · ${s.title}`
            }))
          ]}
        />

        <Select
          value={ownerFilter}
          onChange={(e) => setOwnerFilter(e.target.value)}
          options={[
            { value: 'ALL', label: isLo ? 'ທຸກຜູ້ຮັບຜິດຊອບ' : 'All Assignees' },
            ...allOwnerOptions
          ]}
        />

        <Select
          value={sortKey}
          onChange={(e) => setSortKey(e.target.value as ResolutionSortKey)}
          options={[
            { value: 'OVERDUE_FIRST', label: isLo ? 'ລຽງ: ກາຍກຳນົດ/ໃກ້ສຸດກ່ອນ' : 'Sort: Overdue / Nearest First' },
            { value: 'DEADLINE_ASC', label: isLo ? 'ລຽງ: ວັນກຳນົດສຳເລັດ' : 'Sort: Completion Deadline' },
            { value: 'PRIORITY_DESC', label: isLo ? 'ລຽງ: ຄວາມດ່ວນສູງສຸດ' : 'Sort: Priority (Urgent First)' },
            { value: 'NEWEST', label: isLo ? 'ລຽງ: ບັນທຶກຫຼ້າສຸດ' : 'Sort: Most Recently Added' }
          ]}
        />
      </div>

      {/* Secondary Status & Priority Row (compact, only when needed) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <MultiSelectStatusFilter
          options={resolutionStatusOptions}
          selectedValues={statusFilter}
          onChange={(vals) => setStatusFilter(vals as LhseResolutionStatus[])}
          allLabel={isLo ? 'ທຸກສະຖານະມະຕິ' : 'All Statuses'}
        />
        <Select
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value as 'ALL' | LhseResolutionPriority)}
          options={[
            { value: 'ALL', label: isLo ? 'ທຸກລະດັບຄວາມສຳຄັນ' : 'All Priorities' },
            ...(Object.keys(PRIORITY_LABELS) as LhseResolutionPriority[]).map((k) => ({
              value: k,
              label: isLo ? PRIORITY_LABELS[k].lo : PRIORITY_LABELS[k].en
            }))
          ]}
        />
      </div>

      {/* View Mode 1: Deadlines Data Table */}
      {viewMode === 'table' && (
        <DataTable
          columns={columns}
          data={filteredResolutions}
          keyExtractor={(r) => r.id}
          hideAutoStatusFilter
          bulkStatusAction={
            onBulkTransition
              ? {
                  enabled: canContribute,
                  isRowSelectable: (r) =>
                    canGovern ||
                    r.createdBy === profile.uid ||
                    Boolean(myEmployee && r.responsibleEmployeeId === myEmployee.id),
                  options: (Object.keys(STATUS_LABELS) as LhseResolutionStatus[]).map((k) => ({
                    value: k,
                    label: isLo ? STATUS_LABELS[k].lo : STATUS_LABELS[k].en
                  })),
                  getRowStatus: (r) => r.status,
                  onApplyStatus: (rows, nextStatus) =>
                    onBulkTransition(rows, nextStatus as LhseResolutionStatus)
                }
              : undefined
          }
          emptyTitle={
            hasActiveFilters
              ? isLo
                ? 'ບໍ່ພົບມະຕິທີ່ຕົງກັບຕົວກອງ'
                : 'No resolutions match the active filters'
              : isLo
              ? 'ຍັງບໍ່ມີມະຕິກອງປະຊຸມ ລຮລ'
              : 'No actionable LHSE resolutions recorded yet'
          }
          emptyDescription={
            hasActiveFilters
              ? isLo
                ? 'ລອງລ້າງຕົວກອງ ຫຼື ປ່ຽນເງື່ອນໄຂການຄົ້ນຫາເພື່ອເບິ່ງລາຍການທັງໝົດ'
                : 'Reset the active filters or broaden your search to view all resolutions'
              : isLo
              ? 'ກົດປຸ່ມ "ມອບໝາຍມະຕິໃໝ່" ເພື່ອບັນທຶກມະຕິຕົກລົງ, ມອບໝາຍຜູ້ຮັບຜິດຊອບ ແລະ ກຳນົດວັນສຳເລັດ'
              : 'Click "Assign Resolution" to record an LHSE directive with an owner and completion deadline'
          }
        />
      )}

      {/* View Mode 2: Grouped by Responsible Officer / Assignee */}
      {viewMode === 'owners' && (
        <div className="border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-200 dark:divide-slate-800">
          {ownerGroups.length === 0 ? (
            <div className="py-12 px-6 text-center space-y-2">
              <div className="text-sm font-semibold text-slate-900 dark:text-white">
                {isLo ? 'ບໍ່ພົບລາຍການມອບໝາຍຕາມຜູ້ຮັບຜິດຊອບ' : 'No assigned resolutions found'}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {isLo
                  ? 'ເພີ່ມມະຕິໃໝ່ ຫຼື ປັບຕົວກອງເພື່ອກວດສອບພາລະວຽກ ແລະ ກຳນົດເວລາຂອງແຕ່ລະຜູ້ຮັບຜິດຊອບ'
                  : 'Create a resolution or adjust filters to inspect owner assignments and completion deadlines'}
              </div>
            </div>
          ) : (
            ownerGroups.map((group) => (
              <div key={group.ownerKey} className="p-4 space-y-3">
                {/* Owner Header Row */}
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900 dark:text-white">
                        {group.ownerName}
                      </span>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        · {formatDepartmentCode(group.departmentId)}
                      </span>
                      {group.nearestDeadline && (
                        <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          · {isLo ? 'ກຳນົດໃກ້ສຸດ' : 'Next due'} {formatVientianeDate(group.nearestDeadline)}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums shrink-0">
                    {group.overdue > 0 && (
                      <span className="font-semibold text-[#DC2626] dark:text-rose-400">
                        {group.overdue} {isLo ? 'ກາຍກຳນົດ' : 'overdue'}
                      </span>
                    )}
                    {group.dueSoon > 0 && (
                      <span className="font-semibold text-[#D97706] dark:text-amber-400">
                        {group.dueSoon} {isLo ? 'ໃກ້ກຳນົດ' : 'due ≤7d'}
                      </span>
                    )}
                    <span className="text-slate-600 dark:text-slate-300">
                      {group.active} {isLo ? 'ຄ້າງປະຕິບັດ' : 'active'}
                    </span>
                    <span className="text-[#16A34A] dark:text-emerald-400">
                      {group.implemented}/{group.total} {isLo ? 'ສຳເລັດ' : 'done'}
                    </span>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setOwnerFilter(group.ownerKey);
                        setViewMode('table');
                      }}
                    >
                      {isLo ? 'ເບິ່ງໃນຕາຕະລາງ' : 'Filter Table'}
                    </Button>
                  </div>
                </div>

                {/* Owner's Resolution Rows */}
                <div className="divide-y divide-slate-100 dark:divide-slate-800/80 border-t border-slate-100 dark:border-slate-800">
                  {group.items.map((res) => {
                    const info = classifyResolutionDeadline(res, todayIso);
                    const rowMode = getEditMode(res);
                    return (
                      <div
                        key={res.id}
                        className="py-2.5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                            <span className="font-semibold text-[#0755AD] dark:text-sky-400">
                              {res.resolutionNumber}
                            </span>
                            <span aria-hidden="true">·</span>
                            {renderPriorityText(res.priority)}
                            <span aria-hidden="true">·</span>
                            <span className="truncate max-w-[260px] font-sans">{res.meetingTitle}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setDetailTarget(res)}
                            className="text-left text-sm font-medium text-slate-900 dark:text-slate-100 hover:text-[#0755AD] dark:hover:text-sky-400 transition-colors"
                          >
                            {res.subject}
                          </button>
                        </div>

                        <div className="flex flex-wrap items-center gap-3 shrink-0">
                          <div className="text-right">
                            <div className="text-xs font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                              {formatVientianeDate(res.targetDeadline)}
                            </div>
                            <div>{renderDeadlineText(info)}</div>
                          </div>
                          <StatusBadge
                            status={res.status}
                            label={isLo ? STATUS_LABELS[res.status]?.lo : STATUS_LABELS[res.status]?.en}
                          />
                          {rowMode && (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={saving}
                              onClick={() => openEditModal(res)}
                            >
                              <CalendarClock className="w-3.5 h-3.5" />
                              {isLo ? 'ປັບມອບໝາຍ' : 'Reassign'}
                            </Button>
                          )}
                          {rowMode && res.status !== 'IMPLEMENTED' && (
                            <Button
                              size="sm"
                              variant="primary"
                              disabled={saving}
                              onClick={() => void onQuickTransition(res, 'IMPLEMENTED')}
                            >
                              {isLo ? 'ສຳເລັດ' : 'Complete'}
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Modal: Resolution Full Details */}
      <Modal
        open={Boolean(detailTarget)}
        onClose={() => setDetailTarget(null)}
        title={
          detailTarget
            ? `${isLo ? 'ລາຍລະອຽດມະຕິ ລຮລ' : 'LHSE Resolution Details'} · ${detailTarget.resolutionNumber}`
            : ''
        }
        maxWidth="max-w-2xl"
      >
        {detailTarget && (() => {
          const info = classifyResolutionDeadline(detailTarget, todayIso);
          const detailMode = getEditMode(detailTarget);
          return (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
                <div className="space-y-0.5">
                  <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    {detailTarget.resolutionCode} · {detailTarget.meetingTitle}
                  </div>
                  <h4 className="text-base font-semibold text-slate-900 dark:text-white">
                    {detailTarget.subject}
                  </h4>
                </div>
                <StatusBadge
                  status={detailTarget.status}
                  label={
                    isLo ? STATUS_LABELS[detailTarget.status]?.lo : STATUS_LABELS[detailTarget.status]?.en
                  }
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 py-2 text-xs border-b border-slate-200 dark:border-slate-800">
                <div>
                  <div className="text-slate-500 dark:text-slate-400">
                    {isLo ? 'ຜູ້ຮັບຜິດຊອບຫຼັກ' : 'Assigned Owner'}
                  </div>
                  <div className="mt-0.5 font-semibold text-slate-900 dark:text-white">
                    {detailTarget.responsiblePersonName}
                  </div>
                  <div className="text-slate-500 dark:text-slate-400">
                    {formatDepartmentCode(detailTarget.departmentId)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 dark:text-slate-400">
                    {isLo ? 'ກຳນົດສຳເລັດ' : 'Completion Deadline'}
                  </div>
                  <div className="mt-0.5 font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                    {formatVientianeDate(detailTarget.targetDeadline)}
                  </div>
                  <div className="mt-0.5">{renderDeadlineText(info)}</div>
                </div>
                <div>
                  <div className="text-slate-500 dark:text-slate-400">
                    {isLo ? 'ລະດັບຄວາມສຳຄັນ' : 'Priority'}
                  </div>
                  <div className="mt-0.5">{renderPriorityText(detailTarget.priority)}</div>
                  {detailTarget.completedDate && (
                    <div className="text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
                      {isLo ? 'ສຳເລັດວັນທີ:' : 'Completed:'} {formatVientianeDate(detailTarget.completedDate)}
                    </div>
                  )}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {isLo ? 'ເນື້ອໃນມະຕິ / ຄຳຊີ້ນຳທາງການ' : 'Official Decision & Directive'}
                </div>
                <p className="text-sm text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-md p-3">
                  {detailTarget.decisionText}
                </p>
              </div>

              {detailTarget.progressNotes && (
                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {isLo ? 'ບັນທຶກຄວາມຄືບໜ້າການຈັດຕັ້ງປະຕິບັດ' : 'Execution Progress Notes'}
                  </div>
                  <p className="text-xs text-slate-700 dark:text-slate-300 whitespace-pre-wrap leading-relaxed bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-md p-3">
                    {detailTarget.progressNotes}
                  </p>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                <Button variant="outline" onClick={() => setDetailTarget(null)}>
                  {isLo ? 'ປິດ' : 'Close'}
                </Button>
                {detailMode && (
                  <Button
                    variant="secondary"
                    onClick={() => {
                      const target = detailTarget;
                      setDetailTarget(null);
                      openEditModal(target);
                    }}
                  >
                    <UserCheck className="w-4 h-4" />
                    <span>{isLo ? 'ມອບໝາຍ & ອັບເດດກຳນົດ' : 'Assign & Update Deadline'}</span>
                  </Button>
                )}
                {detailMode && detailTarget.status !== 'IMPLEMENTED' && (
                  <Button
                    variant="primary"
                    disabled={saving}
                    onClick={async () => {
                      await onQuickTransition(detailTarget, 'IMPLEMENTED');
                      setDetailTarget(null);
                    }}
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{isLo ? 'ຢືນຢັນສຳເລັດແລ້ວ' : 'Mark Implemented'}</span>
                  </Button>
                )}
              </div>
            </div>
          );
        })()}
      </Modal>

      {/* Modal: Assign / Reassign Owner, Completion Deadline & Progress Update */}
      <Modal
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title={
          editTarget
            ? `${
                editMode === 'PROGRESS_ONLY'
                  ? isLo
                    ? 'ອັບເດດຄວາມຄືບໜ້າມະຕິ'
                    : 'Update Resolution Progress'
                  : isLo
                  ? 'ມອບໝາຍຜູ້ຮັບຜິດຊອບ & ກຳນົດສຳເລັດ'
                  : 'Assign Resolution & Completion Deadline'
              } · ${editTarget.resolutionNumber}`
            : ''
        }
        maxWidth="max-w-2xl"
      >
        {editTarget && editMode && (
          <form onSubmit={(e) => void handleEditSubmit(e)} className="space-y-4">
            <div className="text-xs text-slate-600 dark:text-slate-300 pb-2 border-b border-slate-200 dark:border-slate-800">
              <span className="font-semibold text-slate-900 dark:text-white">{editTarget.subject}</span>
              <span aria-hidden="true"> · </span>
              <span>{editTarget.meetingTitle}</span>
            </div>

            {editMode !== 'PROGRESS_ONLY' && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Select
                    label={isLo ? 'ເລືອກຜູ້ຮັບຜິດຊອບ (ທະບຽນພະນັກງານ)' : 'Assign Employee from Registry'}
                    value={editEmpId}
                    onChange={(e) => handleEmployeePickerChange(e.target.value)}
                    options={[
                      { value: '', label: isLo ? '— ລະບຸຊື່ຜູ້ຮັບຜິດຊອບເອງ —' : '— Custom / External Owner —' },
                      ...activeEmployees.map((emp) => ({
                        value: emp.id,
                        label: `${emp.employeeCode} · ${isLo ? emp.fullNameLo : emp.fullNameEn || emp.fullNameLo}`
                      }))
                    ]}
                  />
                  <Input
                    label={isLo ? 'ຊື່ຜູ້ຮັບຜິດຊອບທີ່ສະແດງ *' : 'Responsible Officer Name *'}
                    value={editCustomOwner}
                    onChange={(e) => setEditCustomOwner(e.target.value)}
                    maxLength={120}
                    required
                  />
                </div>

                {editMode === 'FULL_GOVERN' && (
                  <Select
                    label={isLo ? 'ພະແນກຈັດຕັ້ງປະຕິບັດ' : 'Responsible Department'}
                    value={editDeptId}
                    onChange={(e) => setEditDeptId(e.target.value)}
                    options={units
                      .filter((u) => u.status === 'ACTIVE')
                      .map((u) => ({
                        value: u.departmentId,
                        label: `${formatDepartmentCode(u.code || u.departmentId)} — ${isLo ? u.nameLo : u.nameEn}`
                      }))}
                  />
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Input
                      type="date"
                      label={isLo ? 'ກຳນົດວັນສຳເລັດ *' : 'Completion Deadline *'}
                      value={editDeadline}
                      onChange={(e) => setEditDeadline(e.target.value)}
                      required
                    />
                    <div className="flex flex-wrap items-center gap-1.5">
                      {[
                        { label: '+7d', value: addCalendarDaysIso(todayIso, 7) },
                        { label: '+14d', value: addCalendarDaysIso(todayIso, 14) },
                        { label: '+30d', value: addCalendarDaysIso(todayIso, 30) },
                        { label: isLo ? 'ທ້າຍເດືອນ' : 'End of Month', value: endOfMonthIso(todayIso) }
                      ].map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => setEditDeadline(preset.value)}
                          className="px-2 py-1 text-[11px] font-medium font-mono tabular-nums rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <Select
                    label={isLo ? 'ລະດັບຄວາມສຳຄັນ' : 'Priority'}
                    value={editPriority}
                    onChange={(e) => setEditPriority(e.target.value as LhseResolutionPriority)}
                    options={(Object.keys(PRIORITY_LABELS) as LhseResolutionPriority[]).map((k) => ({
                      value: k,
                      label: isLo ? PRIORITY_LABELS[k].lo : PRIORITY_LABELS[k].en
                    }))}
                  />
                </div>
              </>
            )}

            <Select
              label={isLo ? 'ສະຖານະການຈັດຕັ້ງປະຕິບັດ' : 'Execution Status'}
              value={editStatus}
              onChange={(e) => setEditStatus(e.target.value as LhseResolutionStatus)}
              options={(Object.keys(STATUS_LABELS) as LhseResolutionStatus[]).map((k) => ({
                value: k,
                label: isLo ? STATUS_LABELS[k].lo : STATUS_LABELS[k].en
              }))}
            />

            <Textarea
              label={isLo ? 'ບັນທຶກຄວາມຄືບໜ້າ / ຜົນການຈັດຕັ້ງປະຕິບັດ' : 'Progress & Implementation Notes'}
              value={editNotes}
              onChange={(e) => setEditNotes(e.target.value)}
              rows={3}
              maxLength={800}
              placeholder={
                isLo
                  ? 'ລະບຸຜົນການຈັດຕັ້ງປະຕິບັດ, ຂໍ້ຫຍຸ້ງຍາກ ຫຼື ຫຼັກຖານອ້າງອີງ...'
                  : 'Record milestones achieved, blockers, or official deliverables...'
              }
            />

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setEditTarget(null)}>
                {isLo ? 'ຍົກເລີກ' : 'Cancel'}
              </Button>
              <Button type="submit" variant="primary" disabled={saving}>
                {saving
                  ? isLo
                    ? 'ກຳລັງບັນທຶກ...'
                    : 'Saving...'
                  : isLo
                  ? 'ບັນທຶກການມອບໝາຍ & ອັບເດດ'
                  : 'Save Assignment & Deadline'}
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
};
