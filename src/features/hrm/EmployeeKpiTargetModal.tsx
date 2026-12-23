import React from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Flag,
  Plus,
  RotateCcw,
  Save,
  Scale,
  Sparkles,
  Target,
  Trash2
} from 'lucide-react';
import { Button, Input, Modal, Select } from '../../components/ui';
import { useToast } from '../../hooks/useToast';
import {
  createNotification,
  formatDepartmentCode,
  saveScopedDoc,
  updateScopedDoc,
  writeAuditLog
} from '../../services/firestoreService';
import { KPI_METRIC_CATEGORIES, computeTotalWeight, getCategoryMeta } from '../../utils/kpiWeightConfig';
import {
  KPI_MONTH_OPTIONS,
  KPI_QUARTERS,
  KPI_UNIT_PRESETS,
  MAX_KPI_MILESTONES,
  MAX_KPI_TARGET_ITEMS,
  autoBalanceWeightedItems,
  buildDefaultMonthlyMilestones,
  buildDefaultQuarterlyMilestones,
  buildDefaultTargetsFromDeptMatrix,
  computeEmployeeKpiProgress,
  computeSingleTargetAttainment,
  formatCycleLabel,
  formatMonthlyCycleLabel,
  getCurrentFiscalMonth,
  getCurrentFiscalQuarter,
  getEmployeeKpiTargetDocId,
  getEmployeeMonthlyKpiTargetDocId,
  getMonthDateBounds,
  getQuarterDateBounds,
  isMonthlyCycleLabel,
  monthToFiscalQuarter,
  parseMonthlyCycleLabel,
  sanitizeEmployeeKpiTargetPayload,
  validateEmployeeKpiTargets,
  type KpiTargetPeriodMode
} from '../../utils/employeeKpiTargets';
import { translateStatus } from '../../utils/laoLabels';
import type {
  EmployeeKpiTargetRecord,
  EmployeeKpiTargetStatus,
  EmployeeRecord,
  KpiMetricCategory,
  KpiMilestoneItem,
  KpiMilestoneStatus,
  KpiQuarter,
  KpiWeightConfigRecord,
  LanguageCode,
  QuantitativeKpiTargetItem,
  UserProfile
} from '../../types/enterprise';

interface EmployeeKpiTargetModalProps {
  open: boolean;
  onClose: () => void;
  profile: UserProfile;
  lang: LanguageCode;
  employees: EmployeeRecord[];
  kpiWeightConfigs: KpiWeightConfigRecord[];
  existingTargets: EmployeeKpiTargetRecord[];
  initialEmployeeId?: string;
  initialFiscalYear?: number;
  initialQuarter?: KpiQuarter;
  initialPeriodMode?: KpiTargetPeriodMode;
  initialMonth?: number;
  editingRecord?: EmployeeKpiTargetRecord | null;
}

const MILESTONE_COLORS = ['#0755AD', '#0F766E', '#6366F1', '#D97706', '#15966B', '#0284C7'];

export const EmployeeKpiTargetModal: React.FC<EmployeeKpiTargetModalProps> = ({
  open,
  onClose,
  profile,
  lang,
  employees,
  kpiWeightConfigs,
  existingTargets,
  initialEmployeeId,
  initialFiscalYear,
  initialQuarter,
  initialPeriodMode = 'QUARTERLY',
  initialMonth,
  editingRecord
}) => {
  const { pushToast } = useToast();
  const isLo = lang === 'lo';

  const isReadOnlyUnassigned =
    profile.departmentId === 'UNASSIGNED' && profile.roleTemplate === 'EMPLOYEE_USER';
  const canManageHr =
    !isReadOnlyUnassigned &&
    ['SUPER_ADMIN', 'HR_ADMIN', 'DEPARTMENT_ADMIN'].includes(profile.roleTemplate);
  const isGlobalManager = ['SUPER_ADMIN', 'HR_ADMIN'].includes(profile.roleTemplate);

  const manageableEmployees = React.useMemo(() => {
    const active = employees.filter((e) => e.employmentStatus !== 'TERMINATED' && e.employmentStatus !== 'RESIGNED');
    const source = active.length > 0 ? active : employees;
    if (isGlobalManager) return source;
    const allowedDepts = new Set([profile.departmentId, ...(profile.departmentScopes || [])].filter(Boolean));
    return source.filter((e) => allowedDepts.has(e.departmentId));
  }, [employees, isGlobalManager, profile.departmentId, profile.departmentScopes]);

  const currentQtr = React.useMemo(() => getCurrentFiscalQuarter(), []);
  const currentMonthInfo = React.useMemo(() => getCurrentFiscalMonth(), []);

  const [periodMode, setPeriodMode] = React.useState<KpiTargetPeriodMode>(initialPeriodMode);
  const [employeeId, setEmployeeId] = React.useState('');
  const [fiscalYear, setFiscalYear] = React.useState<number>(currentQtr.fiscalYear);
  const [quarter, setQuarter] = React.useState<KpiQuarter>(currentQtr.quarter);
  const [month, setMonth] = React.useState<number>(currentMonthInfo.month);
  const [status, setStatus] = React.useState<EmployeeKpiTargetStatus>('ASSIGNED');
  const [notes, setNotes] = React.useState('');
  const [targets, setTargets] = React.useState<QuantitativeKpiTargetItem[]>([]);
  const [milestones, setMilestones] = React.useState<KpiMilestoneItem[]>([]);
  const [saving, setSaving] = React.useState(false);

  const selectedEmployee = React.useMemo(
    () => manageableEmployees.find((e) => e.id === employeeId) || employees.find((e) => e.id === employeeId),
    [manageableEmployees, employees, employeeId]
  );

  // Sync initial selection when modal opens
  React.useEffect(() => {
    if (!open) return;
    if (editingRecord) {
      const parsedMonthly = parseMonthlyCycleLabel(editingRecord.cycleLabel);
      setPeriodMode(parsedMonthly ? 'MONTHLY' : 'QUARTERLY');
      setEmployeeId(editingRecord.employeeId);
      setFiscalYear(editingRecord.fiscalYear);
      setQuarter(editingRecord.quarter);
      setMonth(parsedMonthly ? parsedMonthly.month : currentMonthInfo.month);
      setStatus(editingRecord.status);
      setNotes(editingRecord.notes || '');
      setTargets(editingRecord.targets.map((t) => ({ ...t })));
      setMilestones(editingRecord.milestones.map((ms) => ({ ...ms })));
      return;
    }

    const nextEmpId =
      initialEmployeeId && manageableEmployees.some((e) => e.id === initialEmployeeId)
        ? initialEmployeeId
        : manageableEmployees[0]?.id || '';
    const nextYear = initialFiscalYear || currentQtr.fiscalYear;
    const nextMonth = initialMonth && initialMonth >= 1 && initialMonth <= 12 ? initialMonth : currentMonthInfo.month;
    const nextQtr =
      initialPeriodMode === 'MONTHLY'
        ? monthToFiscalQuarter(nextMonth)
        : initialQuarter || currentQtr.quarter;

    setPeriodMode(initialPeriodMode);
    setEmployeeId(nextEmpId);
    setFiscalYear(nextYear);
    setMonth(nextMonth);
    setQuarter(nextQtr);
  }, [
    open,
    editingRecord,
    initialEmployeeId,
    initialFiscalYear,
    initialQuarter,
    initialPeriodMode,
    initialMonth,
    manageableEmployees,
    currentQtr,
    currentMonthInfo
  ]);

  const effectiveQuarter: KpiQuarter =
    periodMode === 'MONTHLY' ? monthToFiscalQuarter(month) : quarter;
  const effectiveCycleLabel =
    periodMode === 'MONTHLY'
      ? formatMonthlyCycleLabel(fiscalYear, month)
      : formatCycleLabel(fiscalYear, effectiveQuarter);

  const matchedExistingPlan = React.useMemo(() => {
    if (editingRecord) return editingRecord;
    if (!employeeId) return undefined;
    const targetDocId =
      periodMode === 'MONTHLY'
        ? getEmployeeMonthlyKpiTargetDocId(employeeId, fiscalYear, month)
        : getEmployeeKpiTargetDocId(employeeId, fiscalYear, effectiveQuarter);
    return existingTargets.find(
      (r) =>
        r.status !== 'ARCHIVED' &&
        (r.id === targetDocId ||
          (r.employeeId === employeeId &&
            r.cycleLabel.trim().toUpperCase() === effectiveCycleLabel.toUpperCase()))
    );
  }, [editingRecord, existingTargets, employeeId, periodMode, fiscalYear, month, effectiveQuarter, effectiveCycleLabel]);

  const loadedFormKeyRef = React.useRef<string>('');
  React.useEffect(() => {
    if (!open) {
      loadedFormKeyRef.current = '';
    }
  }, [open]);

  // Populate fields once per selected (employee, period) so incoming live Firestore snapshots never wipe out unsaved user edits
  React.useEffect(() => {
    if (!open || editingRecord) return;
    const formKey = `${employeeId}|${periodMode}|${fiscalYear}|${month}|${effectiveQuarter}|${matchedExistingPlan?.id || 'fresh'}`;
    if (loadedFormKeyRef.current === formKey) return;
    loadedFormKeyRef.current = formKey;

    if (matchedExistingPlan) {
      setStatus(matchedExistingPlan.status);
      setNotes(matchedExistingPlan.notes || '');
      setTargets(matchedExistingPlan.targets.map((t) => ({ ...t })));
      setMilestones(matchedExistingPlan.milestones.map((ms) => ({ ...ms })));
    } else {
      const deptId = selectedEmployee?.departmentId || profile.departmentId;
      setStatus('ASSIGNED');
      setNotes('');
      setTargets(buildDefaultTargetsFromDeptMatrix(kpiWeightConfigs, deptId));
      setMilestones(
        periodMode === 'MONTHLY'
          ? buildDefaultMonthlyMilestones(fiscalYear, month)
          : buildDefaultQuarterlyMilestones(fiscalYear, effectiveQuarter)
      );
    }
  }, [
    open,
    editingRecord,
    employeeId,
    matchedExistingPlan,
    selectedEmployee?.departmentId,
    profile.departmentId,
    kpiWeightConfigs,
    periodMode,
    fiscalYear,
    month,
    effectiveQuarter
  ]);

  const validation = React.useMemo(
    () =>
      validateEmployeeKpiTargets({
        employeeId,
        fiscalYear,
        quarter: effectiveQuarter,
        targets,
        milestones,
        lang
      }),
    [employeeId, fiscalYear, effectiveQuarter, targets, milestones, lang]
  );

  const liveProgress = React.useMemo(
    () => computeEmployeeKpiProgress(targets, milestones),
    [targets, milestones]
  );

  const periodBounds = React.useMemo(() => {
    if (periodMode === 'MONTHLY') {
      const mb = getMonthDateBounds(fiscalYear, month);
      return {
        startDate: mb.startDate,
        endDate: mb.endDate,
        defaultDates: mb.checkpointDates
      };
    }
    const qb = getQuarterDateBounds(fiscalYear, effectiveQuarter);
    return {
      startDate: qb.startDate,
      endDate: qb.endDate,
      defaultDates: qb.monthEndDates
    };
  }, [periodMode, fiscalYear, month, effectiveQuarter]);

  const targetRemaining = Math.round((100 - validation.totalTargetWeight) * 100) / 100;
  const milestoneRemaining = Math.round((100 - validation.totalMilestoneWeight) * 100) / 100;

  // Target field handlers
  const handleAddTarget = () => {
    if (targets.length >= MAX_KPI_TARGET_ITEMS) return;
    const remainder = Math.max(0, 100 - computeTotalWeight(targets));
    const nextIdx = targets.length + 1;
    setTargets((prev) => [
      ...prev,
      {
        id: `tgt-${Date.now().toString(36)}-${nextIdx}`,
        titleLo: '',
        titleEn: '',
        category: 'OPERATIONS',
        baselineNumeric: 0,
        targetNumeric: 100,
        actualNumeric: 0,
        unit: '%',
        weightPercent: remainder > 0 ? remainder : 10
      }
    ]);
  };

  const handleUpdateTarget = <K extends keyof QuantitativeKpiTargetItem>(
    idx: number,
    field: K,
    value: QuantitativeKpiTargetItem[K]
  ) => {
    setTargets((prev) => prev.map((item, i) => (i === idx ? { ...item, [field]: value } : item)));
  };

  const handleRemoveTarget = (idx: number) => {
    if (targets.length <= 1) return;
    setTargets((prev) => prev.filter((_, i) => i !== idx));
  };

  // Milestone field handlers
  const handleAddMilestone = () => {
    if (milestones.length >= MAX_KPI_MILESTONES) return;
    const remainder = Math.max(0, 100 - computeTotalWeight(milestones));
    const nextIdx = milestones.length + 1;
    const nextMonth = ((milestones.length % 3) + 1) as 1 | 2 | 3;
    setMilestones((prev) => [
      ...prev,
      {
        id: `ms-${Date.now().toString(36)}-${nextIdx}`,
        titleLo: '',
        titleEn: '',
        quarterMonth: nextMonth,
        dueDate: periodBounds.defaultDates[nextMonth - 1],
        deliverableTarget: '',
        weightPercent: remainder > 0 ? remainder : 20,
        status: 'PENDING',
        completionPercent: 0
      }
    ]);
  };

  const handleUpdateMilestone = <K extends keyof KpiMilestoneItem>(
    idx: number,
    field: K,
    value: KpiMilestoneItem[K]
  ) => {
    setMilestones((prev) =>
      prev.map((item, i) => {
        if (i !== idx) return item;
        const updated = { ...item, [field]: value };
        if (field === 'status' && value === 'ACHIEVED') {
          updated.completionPercent = 100;
        }
        return updated;
      })
    );
  };

  const handleRemoveMilestone = (idx: number) => {
    if (milestones.length <= 1) return;
    setMilestones((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageHr) return;
    if (!validation.valid) {
      pushToast('error', validation.errors[0]);
      return;
    }
    if (!selectedEmployee) {
      pushToast('error', isLo ? 'ບໍ່ພົບຂໍ້ມູນພະນັກງານທີ່ເລືອກ' : 'Selected employee record not found');
      return;
    }

    const isMonthly = periodMode === 'MONTHLY' || isMonthlyCycleLabel(matchedExistingPlan?.cycleLabel);
    const baseDocId = isMonthly
      ? getEmployeeMonthlyKpiTargetDocId(selectedEmployee.id, fiscalYear, month)
      : getEmployeeKpiTargetDocId(selectedEmployee.id, fiscalYear, effectiveQuarter);
    const archivedCollision =
      !matchedExistingPlan &&
      existingTargets.some((r) => r.id === baseDocId && r.status === 'ARCHIVED');
    const docId =
      matchedExistingPlan?.id ||
      (archivedCollision
        ? `${baseDocId.slice(0, 56)}-${Date.now().toString(36).slice(-5)}`
        : baseDocId);
    const payload = sanitizeEmployeeKpiTargetPayload({
      id: docId,
      departmentId: selectedEmployee.departmentId,
      employeeId: selectedEmployee.id,
      linkedUserId: selectedEmployee.linkedUserId,
      fiscalYear,
      quarter: effectiveQuarter,
      cycleLabel: matchedExistingPlan?.cycleLabel || effectiveCycleLabel,
      targets,
      milestones,
      status,
      notes,
      actorUid: profile.uid,
      existing: matchedExistingPlan
    });

    setSaving(true);
    try {
      if (matchedExistingPlan) {
        const updatePayload: Record<string, unknown> = {
          targets: payload.targets,
          totalTargetWeightPercent: payload.totalTargetWeightPercent,
          milestones: payload.milestones,
          totalMilestoneWeightPercent: payload.totalMilestoneWeightPercent,
          overallAttainmentPercent: payload.overallAttainmentPercent,
          milestoneProgressPercent: payload.milestoneProgressPercent,
          notes: payload.notes ?? '',
          status: payload.status,
          updatedAt: payload.updatedAt,
          updatedBy: payload.updatedBy,
          version: payload.version
        };
        if (payload.linkedUserId) updatePayload.linkedUserId = payload.linkedUserId;
        if (payload.approvedBy) updatePayload.approvedBy = payload.approvedBy;

        await updateScopedDoc('employee_kpi_targets', docId, updatePayload);
      } else {
        await saveScopedDoc('employee_kpi_targets', docId, payload as unknown as Record<string, unknown>);
      }

      await writeAuditLog(
        profile,
        matchedExistingPlan ? 'EMPLOYEE_KPI_TARGET_UPDATED' : 'EMPLOYEE_KPI_TARGET_ASSIGNED',
        'EMPLOYEE_KPI_TARGET',
        docId,
        'SUCCESS',
        `${selectedEmployee.employeeCode} (${payload.cycleLabel}) · ${payload.targets.length} targets (100%) · ${payload.milestones.length} milestones (100%)`,
        selectedEmployee.departmentId
      );

      if (selectedEmployee.linkedUserId) {
        try {
          await createNotification(
            profile,
            selectedEmployee.linkedUserId,
            selectedEmployee.departmentId,
            'HR',
            isMonthly
              ? `ມອບໝາຍເປົ້າໝາຍ KPI ປະຈຳເດືອນ ${payload.cycleLabel}`
              : `ມອບໝາຍເປົ້າໝາຍ KPI ປະຈຳໄຕມາດ ${payload.cycleLabel}`,
            isMonthly
              ? `Monthly KPI Targets Assigned (${payload.cycleLabel})`
              : `Quarterly KPI Targets Assigned (${payload.cycleLabel})`,
            'hrm',
            `ekpi_${docId}_v${payload.version}`
          );
        } catch {
          // Non-blocking notification failure
        }
      }

      pushToast(
        'success',
        isLo
          ? `ບັນທຶກເປົ້າໝາຍ KPI ${isMonthly ? 'ປະຈຳເດືອນ' : 'ປະຈຳໄຕມາດ'} ${payload.cycleLabel} ສຳລັບ ${selectedEmployee.fullNameLo} ແລ້ວ`
          : `Saved ${payload.cycleLabel} ${isMonthly ? 'monthly' : 'quarterly'} KPI targets & milestones for ${selectedEmployee.fullNameEn || selectedEmployee.fullNameLo}`
      );
      onClose();
    } catch (err) {
      pushToast(
        'error',
        err instanceof Error
          ? err.message
          : isLo
          ? 'ບໍ່ສາມາດບັນທຶກເປົ້າໝາຍ KPI ໄດ້'
          : 'Failed to save employee KPI targets'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      maxWidth="max-w-5xl"
      title={
        periodMode === 'MONTHLY'
          ? isLo
            ? 'ມອບໝາຍ ແລະ ຕິດຕາມເປົ້າໝາຍ KPI ປະຈຳເດືອນ'
            : 'Assign & Track Monthly Quantitative KPI Targets'
          : isLo
          ? 'ກຳນົດເປົ້າໝາຍ KPI ເຊີງປະລິມານ ແລະ ນ້ຳໜັກ Milestone ປະຈຳໄຕມາດ'
          : 'Assign Quarterly Quantitative KPI Targets & Milestone Weights'
      }
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Top Context Banner */}
        <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/40 space-y-3">
          {/* Period Cadence Switcher (Monthly vs Quarterly) */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200/80 dark:border-slate-700/80">
            <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              {isLo ? 'ຮອບເວລາເປົ້າໝາຍ KPI:' : 'Target Tracking Cadence:'}
            </div>
            <div
              role="group"
              aria-label={isLo ? 'ເລືອກຮອບເປົ້າໝາຍ' : 'Select KPI Target Cadence'}
              className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-900"
            >
              <button
                type="button"
                disabled={Boolean(editingRecord)}
                onClick={() => setPeriodMode('MONTHLY')}
                className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap disabled:opacity-60 ${
                  periodMode === 'MONTHLY'
                    ? 'bg-white dark:bg-slate-800 text-[#0B2447] dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {isLo ? 'ປະຈຳເດືອນ (YYYY-MM)' : 'Monthly (YYYY-MM)'}
              </button>
              <button
                type="button"
                disabled={Boolean(editingRecord)}
                onClick={() => setPeriodMode('QUARTERLY')}
                className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap disabled:opacity-60 ${
                  periodMode === 'QUARTERLY'
                    ? 'bg-white dark:bg-slate-800 text-[#0B2447] dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {isLo ? 'ປະຈຳໄຕມາດ (Q1–Q4)' : 'Quarterly (Q1–Q4)'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <div className="md:col-span-5">
              <Select
                label={isLo ? 'ພະນັກງານທີ່ໄດ້ຮັບມອບໝາຍ' : 'Target Employee'}
                value={employeeId}
                disabled={Boolean(editingRecord)}
                onChange={(e) => setEmployeeId(e.target.value)}
                options={manageableEmployees.map((e) => ({
                  value: e.id,
                  label: `${e.employeeCode} · ${isLo ? e.fullNameLo : e.fullNameEn || e.fullNameLo} (${formatDepartmentCode(e.departmentId)})`
                }))}
              />
            </div>

            <div className="md:col-span-2">
              <Input
                label={isLo ? 'ປີ (Fiscal Year)' : 'Fiscal Year'}
                type="number"
                min={2020}
                max={2035}
                disabled={Boolean(editingRecord)}
                value={String(fiscalYear)}
                onChange={(e) => setFiscalYear(Number(e.target.value) || currentQtr.fiscalYear)}
                required
              />
            </div>

            <div className="md:col-span-2">
              {periodMode === 'MONTHLY' ? (
                <Select
                  label={isLo ? 'ເດືອນ' : 'Month'}
                  value={String(month)}
                  disabled={Boolean(editingRecord)}
                  onChange={(e) => {
                    const nextM = Number(e.target.value) || currentMonthInfo.month;
                    setMonth(nextM);
                    setQuarter(monthToFiscalQuarter(nextM));
                  }}
                  options={KPI_MONTH_OPTIONS.map((opt) => ({
                    value: String(opt.value),
                    label: isLo ? opt.labelLo : opt.labelEn
                  }))}
                />
              ) : (
                <Select
                  label={isLo ? 'ໄຕມາດ' : 'Quarter'}
                  value={quarter}
                  disabled={Boolean(editingRecord)}
                  onChange={(e) => setQuarter(e.target.value as KpiQuarter)}
                  options={KPI_QUARTERS.map((q) => ({
                    value: q,
                    label: isLo ? `ໄຕມາດ ${q}` : `Quarter ${q}`
                  }))}
                />
              )}
            </div>

            <div className="md:col-span-3">
              <Select
                label={isLo ? 'ສະຖານະແຜນ' : 'Plan Status'}
                value={status}
                onChange={(e) => setStatus(e.target.value as EmployeeKpiTargetStatus)}
                options={(['DRAFT', 'ASSIGNED', 'IN_PROGRESS', 'COMPLETED'] as const).map((st) => ({
                  value: st,
                  label: translateStatus(st, lang)
                }))}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400 pt-1 border-t border-slate-200/80 dark:border-slate-700/80">
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200 font-mono-tabular tabular-nums">
                <CalendarClock className="w-3.5 h-3.5 text-[#0755AD] dark:text-sky-400" />
                {effectiveCycleLabel} ({periodBounds.startDate} → {periodBounds.endDate})
              </span>
              {selectedEmployee && (
                <span className="font-mono-tabular">
                  {formatDepartmentCode(selectedEmployee.departmentId)} · {selectedEmployee.jobPositionTitle || 'Staff'}
                </span>
              )}
            </div>
            {matchedExistingPlan && (
              <span className="text-[11px] font-semibold text-[#0755AD] dark:text-sky-400 font-mono-tabular">
                {isLo ? `ກຳລັງອັບເດດແຜນເດີມ v${matchedExistingPlan.version}` : `Updating existing plan v${matchedExistingPlan.version}`}
              </span>
            )}
          </div>
        </div>

        {/* SECTION 1: QUANTITATIVE KPI TARGETS (SUM TO 100%) */}
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Target className="w-4 h-4 text-[#0755AD] dark:text-sky-400 shrink-0" />
              <h3 className="text-sm font-bold text-[#0B2447] dark:text-white">
                {periodMode === 'MONTHLY'
                  ? isLo
                    ? '1. ເປົ້າໝາຍ KPI ເຊີງປະລິມານປະຈຳເດືອນ'
                    : '1. Monthly Quantitative KPI Targets'
                  : isLo
                  ? '1. ເປົ້າໝາຍ KPI ເຊີງປະລິມານປະຈຳໄຕມາດ'
                  : '1. Quarterly Quantitative KPI Targets'}
              </h3>
              <span
                className={`text-xs font-mono-tabular font-bold px-2 py-0.5 rounded-md ${
                  Math.abs(targetRemaining) <= 0.01
                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                    : 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                }`}
              >
                {validation.totalTargetWeight}% / 100%
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  setTargets(
                    buildDefaultTargetsFromDeptMatrix(
                      kpiWeightConfigs,
                      selectedEmployee?.departmentId || profile.departmentId
                    )
                  )
                }
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {isLo ? 'ໂຫຼດຈາກນ້ຳໜັກພະແນກ' : 'Load Dept Matrix'}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setTargets((prev) => autoBalanceWeightedItems(prev, 'PROPORTIONAL'))}
              >
                <Sparkles className="w-3.5 h-3.5" />
                {isLo ? 'ປັບສົມດຸນ 100%' : 'Auto-Balance 100%'}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setTargets((prev) => autoBalanceWeightedItems(prev, 'EQUAL'))}
              >
                <Scale className="w-3.5 h-3.5" />
                {isLo ? 'ແບ່ງເທົ່າກັນ' : 'Equal Split'}
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={targets.length >= MAX_KPI_TARGET_ITEMS}
                onClick={handleAddTarget}
              >
                <Plus className="w-3.5 h-3.5" />
                {isLo ? 'ເພີ່ມເປົ້າໝາຍ' : 'Add Target'}
              </Button>
            </div>
          </div>

          {/* Target Weight Proportional Bar */}
          <div className="w-full h-2.5 rounded-md overflow-hidden bg-slate-100 dark:bg-slate-800 flex">
            {targets.map((t, idx) => {
              const meta = getCategoryMeta(t.category);
              const widthPct = Math.max(0, Math.min(100, Number(t.weightPercent) || 0));
              if (widthPct <= 0) return null;
              return (
                <div
                  key={t.id || idx}
                  style={{ width: `${widthPct}%`, backgroundColor: meta.color }}
                  title={`${isLo ? t.titleLo : t.titleEn}: ${t.weightPercent}%`}
                  className="h-full border-r border-white/50 dark:border-slate-900/50 last:border-r-0 transition-all"
                />
              );
            })}
          </div>

          <div className="space-y-2.5 max-h-[280px] overflow-y-auto pr-1">
            {targets.map((tgt, idx) => {
              const meta = getCategoryMeta(tgt.category);
              const attainment = computeSingleTargetAttainment(tgt);
              return (
                <div
                  key={tgt.id || idx}
                  className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-xs shrink-0" style={{ backgroundColor: meta.color }} />
                      <span className="text-xs font-bold font-mono-tabular text-slate-700 dark:text-slate-300">
                        KPI #{idx + 1}
                      </span>
                      <span className="text-[11px] font-mono-tabular px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-950/50 text-[#0755AD] dark:text-sky-300 font-semibold">
                        {isLo ? 'ບັນລຸ:' : 'Attainment:'} {attainment.toFixed(1)}%
                      </span>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={targets.length <= 1}
                      onClick={() => handleRemoveTarget(idx)}
                      aria-label={isLo ? 'ລຶບເປົ້າໝາຍ' : 'Remove target'}
                    >
                      <Trash2 className="w-3.5 h-3.5 text-[#D64545]" />
                    </Button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
                    <div className="md:col-span-4">
                      <Input
                        label={isLo ? 'ຊື່ຕົວຊີ້ວັດ (ລາວ)' : 'Metric Title (Lao)'}
                        value={tgt.titleLo}
                        onChange={(e) => handleUpdateTarget(idx, 'titleLo', e.target.value)}
                        placeholder={isLo ? 'ເຊັ່ນ: ອັດຕາປິດວຽກທັນກຳນົດ' : 'Lao title'}
                        required
                      />
                    </div>
                    <div className="md:col-span-4">
                      <Input
                        label={isLo ? 'ຊື່ຕົວຊີ້ວັດ (ອັງກິດ)' : 'Metric Title (English)'}
                        value={tgt.titleEn}
                        onChange={(e) => handleUpdateTarget(idx, 'titleEn', e.target.value)}
                        placeholder="e.g. On-time Report Delivery"
                        required
                      />
                    </div>
                    <div className="md:col-span-4">
                      <Select
                        label={isLo ? 'ໝວດໝູ່ KPI' : 'Category'}
                        value={tgt.category}
                        onChange={(e) => handleUpdateTarget(idx, 'category', e.target.value as KpiMetricCategory)}
                        options={KPI_METRIC_CATEGORIES.map((c) => ({
                          value: c.code,
                          label: isLo ? c.labelLo : c.labelEn
                        }))}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                    <Input
                      label={isLo ? 'ຄ່າເລີ່ມຕົ້ນ (Baseline)' : 'Baseline'}
                      type="number"
                      step="any"
                      value={String(tgt.baselineNumeric ?? 0)}
                      onChange={(e) => handleUpdateTarget(idx, 'baselineNumeric', Number(e.target.value) || 0)}
                    />
                    <Input
                      label={isLo ? 'ເປົ້າໝາຍ (Target)' : 'Numeric Target'}
                      type="number"
                      step="any"
                      min={0}
                      value={String(tgt.targetNumeric)}
                      onChange={(e) => handleUpdateTarget(idx, 'targetNumeric', Number(e.target.value) || 0)}
                      required
                    />
                    <Input
                      label={isLo ? 'ຜົນຕົວຈິງ (Actual)' : 'Current Actual'}
                      type="number"
                      step="any"
                      min={0}
                      value={String(tgt.actualNumeric ?? 0)}
                      onChange={(e) => handleUpdateTarget(idx, 'actualNumeric', Number(e.target.value) || 0)}
                    />
                    <Select
                      label={isLo ? 'ຫົວໜ່ວຍ' : 'Unit'}
                      value={KPI_UNIT_PRESETS.some((u) => u.value === tgt.unit) ? tgt.unit : 'Score'}
                      onChange={(e) => handleUpdateTarget(idx, 'unit', e.target.value)}
                      options={KPI_UNIT_PRESETS.map((u) => ({
                        value: u.value,
                        label: isLo ? u.labelLo : u.labelEn
                      }))}
                    />
                    <Input
                      label={isLo ? 'ນ້ຳໜັກ (%)' : 'Weight (%)'}
                      type="number"
                      min={1}
                      max={100}
                      step={1}
                      value={String(tgt.weightPercent)}
                      onChange={(e) => handleUpdateTarget(idx, 'weightPercent', Number(e.target.value) || 0)}
                      required
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* SECTION 2: QUARTERLY MILESTONES & WEIGHTS (SUM TO 100%) */}
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Flag className="w-4 h-4 text-[#0F766E] dark:text-emerald-400 shrink-0" />
              <h3 className="text-sm font-bold text-[#0B2447] dark:text-white">
                {periodMode === 'MONTHLY'
                  ? isLo
                    ? '2. ນ້ຳໜັກ Milestone ຕິດຕາມປະຈຳເດືອນ'
                    : '2. Monthly Checkpoint Milestones & Weights'
                  : isLo
                  ? '2. ນ້ຳໜັກ Milestone ຄວາມຄືບໜ້າປະຈຳໄຕມາດ'
                  : '2. Quarterly Milestone Schedule & Weights'}
              </h3>
              <span
                className={`text-xs font-mono-tabular font-bold px-2 py-0.5 rounded-md ${
                  Math.abs(milestoneRemaining) <= 0.01
                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                    : 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                }`}
              >
                {validation.totalMilestoneWeight}% / 100%
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  setMilestones(
                    periodMode === 'MONTHLY'
                      ? buildDefaultMonthlyMilestones(fiscalYear, month)
                      : buildDefaultQuarterlyMilestones(fiscalYear, effectiveQuarter)
                  )
                }
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {periodMode === 'MONTHLY'
                  ? isLo
                    ? 'ຕັ້ງຄ່າ 3 ໄລຍະເດືອນ'
                    : 'Reset Monthly Checkpoints'
                  : isLo
                  ? 'ຕັ້ງຄ່າ M1-M3 ເລີ່ມຕົ້ນ'
                  : 'Reset M1–M3'}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setMilestones((prev) => autoBalanceWeightedItems(prev, 'PROPORTIONAL'))}
              >
                <Sparkles className="w-3.5 h-3.5" />
                {isLo ? 'ປັບສົມດຸນ 100%' : 'Auto-Balance 100%'}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setMilestones((prev) => autoBalanceWeightedItems(prev, 'EQUAL'))}
              >
                <Scale className="w-3.5 h-3.5" />
                {isLo ? 'ແບ່ງເທົ່າກັນ' : 'Equal Split'}
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={milestones.length >= MAX_KPI_MILESTONES}
                onClick={handleAddMilestone}
              >
                <Plus className="w-3.5 h-3.5" />
                {isLo ? 'ເພີ່ມ Milestone' : 'Add Milestone'}
              </Button>
            </div>
          </div>

          {/* Milestone Weight Proportional Bar */}
          <div className="w-full h-2.5 rounded-md overflow-hidden bg-slate-100 dark:bg-slate-800 flex">
            {milestones.map((ms, idx) => {
              const color = MILESTONE_COLORS[idx % MILESTONE_COLORS.length];
              const widthPct = Math.max(0, Math.min(100, Number(ms.weightPercent) || 0));
              if (widthPct <= 0) return null;
              return (
                <div
                  key={ms.id || idx}
                  style={{ width: `${widthPct}%`, backgroundColor: color }}
                  title={`${isLo ? ms.titleLo : ms.titleEn}: ${ms.weightPercent}%`}
                  className="h-full border-r border-white/50 dark:border-slate-900/50 last:border-r-0 transition-all"
                />
              );
            })}
          </div>

          <div className="space-y-2.5 max-h-[250px] overflow-y-auto pr-1">
            {milestones.map((ms, idx) => {
              const color = MILESTONE_COLORS[idx % MILESTONE_COLORS.length];
              return (
                <div
                  key={ms.id || idx}
                  className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-xs shrink-0" style={{ backgroundColor: color }} />
                      <span className="text-xs font-bold font-mono-tabular text-slate-700 dark:text-slate-300">
                        M{ms.quarterMonth} · #{idx + 1}
                      </span>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={milestones.length <= 1}
                      onClick={() => handleRemoveMilestone(idx)}
                      aria-label={isLo ? 'ລຶບ Milestone' : 'Remove milestone'}
                    >
                      <Trash2 className="w-3.5 h-3.5 text-[#D64545]" />
                    </Button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
                    <div className="md:col-span-5">
                      <Input
                        label={isLo ? 'ລາຍການ Milestone (ລາວ)' : 'Milestone Title (Lao)'}
                        value={ms.titleLo}
                        onChange={(e) => handleUpdateMilestone(idx, 'titleLo', e.target.value)}
                        required
                      />
                    </div>
                    <div className="md:col-span-5">
                      <Input
                        label={isLo ? 'ລາຍການ Milestone (ອັງກິດ)' : 'Milestone Title (English)'}
                        value={ms.titleEn}
                        onChange={(e) => handleUpdateMilestone(idx, 'titleEn', e.target.value)}
                        required
                      />
                    </div>
                    <div className="md:col-span-2">
                      <Select
                        label={isLo ? 'ເດືອນໃນໄຕມາດ' : 'Qtr Month'}
                        value={String(ms.quarterMonth)}
                        onChange={(e) => {
                          const qm = (Number(e.target.value) || 1) as 1 | 2 | 3;
                          handleUpdateMilestone(idx, 'quarterMonth', qm);
                        }}
                        options={[
                          { value: '1', label: isLo ? 'ເດືອນ 1' : 'Month 1' },
                          { value: '2', label: isLo ? 'ເດືອນ 2' : 'Month 2' },
                          { value: '3', label: isLo ? 'ເດືອນ 3' : 'Month 3' }
                        ]}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                    <Input
                      label={isLo ? 'ວັນກຳນົດສົ່ງ' : 'Due Date'}
                      type="date"
                      value={ms.dueDate}
                      onChange={(e) => handleUpdateMilestone(idx, 'dueDate', e.target.value)}
                      required
                    />
                    <Input
                      label={isLo ? 'ເປົ້າໝາຍສົ່ງມອບ' : 'Deliverable'}
                      value={ms.deliverableTarget}
                      onChange={(e) => handleUpdateMilestone(idx, 'deliverableTarget', e.target.value)}
                      placeholder="e.g. 50% milestone"
                    />
                    <Select
                      label={isLo ? 'ສະຖານະ' : 'Status'}
                      value={ms.status}
                      onChange={(e) => handleUpdateMilestone(idx, 'status', e.target.value as KpiMilestoneStatus)}
                      options={(['PENDING', 'IN_PROGRESS', 'ACHIEVED', 'MISSED'] as const).map((st) => ({
                        value: st,
                        label: translateStatus(st, lang)
                      }))}
                    />
                    <Input
                      label={isLo ? 'ຄືບໜ້າ (%)' : 'Done (%)'}
                      type="number"
                      min={0}
                      max={100}
                      step={5}
                      value={String(ms.completionPercent)}
                      onChange={(e) => handleUpdateMilestone(idx, 'completionPercent', Number(e.target.value) || 0)}
                    />
                    <Input
                      label={isLo ? 'ນ້ຳໜັກ (%)' : 'Weight (%)'}
                      type="number"
                      min={1}
                      max={100}
                      step={1}
                      value={String(ms.weightPercent)}
                      onChange={(e) => handleUpdateMilestone(idx, 'weightPercent', Number(e.target.value) || 0)}
                      required
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Notes & Live Validation Summary */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <div className="lg:col-span-7">
            <Input
              label={isLo ? 'ໝາຍເຫດ / ຄຳແນະນຳຜູ້ບັງຄັບບັນຊາ' : 'Supervisor Notes & Guidance'}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={
                isLo
                  ? 'ລະບຸເກນວັດຜົນເພີ່ມເຕີມ ຫຼື ຫຼັກຖານທີ່ຕ້ອງແນບ...'
                  : 'Optional quantitative measurement methodology or evidence notes...'
              }
            />
          </div>
          <div className="lg:col-span-5 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-blue-50/50 dark:bg-blue-950/30 flex items-center justify-between gap-4">
            <div>
              <div className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                {isLo ? 'ຄະແນນບັນລຸເປົ້າໝາຍຖ່ວງນ້ຳໜັກ' : 'Weighted Target Attainment'}
              </div>
              <div className="text-lg font-bold font-mono-tabular text-[#0755AD] dark:text-sky-400">
                {liveProgress.overallAttainmentPercent.toFixed(1)}%
              </div>
            </div>
            <div className="text-right">
              <div className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                {isLo ? 'ຄວາມຄືບໜ້າ Milestone' : 'Weighted Milestones'}
              </div>
              <div className="text-lg font-bold font-mono-tabular text-[#15966B] dark:text-emerald-400">
                {liveProgress.milestoneProgressPercent.toFixed(1)}%
              </div>
            </div>
          </div>
        </div>

        {!validation.valid && (
          <div className="p-3 rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-950/40 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <ul className="space-y-0.5 list-disc list-inside">
              {validation.errors.slice(0, 4).map((err, i) => (
                <li key={i}>{err}</li>
              ))}
            </ul>
          </div>
        )}

        {validation.valid && (
          <div className="p-2.5 rounded-lg border border-emerald-200 bg-emerald-50/70 dark:bg-emerald-950/30 dark:border-emerald-800/60 text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>
              {isLo
                ? 'ຜົນລວມນ້ຳໜັກເປົ້າໝາຍ KPI = 100% ແລະ Milestone = 100% ຄົບຖ້ວນພ້ອມບັນທຶກ'
                : 'Both Quantitative KPI Targets (100%) and Milestone Weights (100%) are balanced and ready to save'}
            </span>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
          <Button type="button" variant="outline" onClick={onClose}>
            {isLo ? 'ຍົກເລີກ' : 'Cancel'}
          </Button>
          <Button type="submit" disabled={saving || !validation.valid || !canManageHr}>
            <Save className="w-4 h-4" />
            {saving
              ? isLo
                ? 'ກຳລັງບັນທຶກ...'
                : 'Saving...'
              : periodMode === 'MONTHLY'
              ? isLo
                ? 'ບັນທຶກເປົ້າໝາຍ KPI ປະຈຳເດືອນ'
                : 'Save Monthly KPI Targets'
              : isLo
              ? 'ບັນທຶກເປົ້າໝາຍ KPI ປະຈຳໄຕມາດ'
              : 'Save Quarterly KPI Targets'}
          </Button>
        </div>
      </form>
    </Modal>
  );
};
