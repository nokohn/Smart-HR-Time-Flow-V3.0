import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Plus,
  RotateCcw,
  Save,
  Scale,
  Sliders,
  Sparkles,
  Trash2
} from 'lucide-react';
import { Button, Input, Modal, Select } from '../../components/ui';
import { useToast } from '../../hooks/useToast';
import {
  formatDepartmentCode,
  saveScopedDoc,
  updateScopedDoc,
  writeAuditLog
} from '../../services/firestoreService';
import {
  KPI_METRIC_CATEGORIES,
  KPI_WEIGHT_PRESETS,
  MAX_KPI_METRICS,
  autoBalanceWeights,
  computeWeightedKpiScore,
  getCategoryMeta,
  getDefaultKpiMetrics,
  getKpiWeightConfigDocId,
  getMetricDisplayName,
  resolveActiveKpiWeightConfig,
  sanitizeKpiWeightConfigPayload,
  validateKpiWeightConfig
} from '../../utils/kpiWeightConfig';
import type {
  KpiMetricCategory,
  KpiMetricDefinition,
  KpiWeightConfigRecord,
  LanguageCode,
  OrganizationalUnit,
  UserProfile
} from '../../types/enterprise';

interface KpiWeightConfigModalProps {
  open: boolean;
  onClose: () => void;
  profile: UserProfile;
  lang: LanguageCode;
  units: OrganizationalUnit[];
  kpiWeightConfigs: KpiWeightConfigRecord[];
  initialDepartmentId?: string;
}

export const KpiWeightConfigModal: React.FC<KpiWeightConfigModalProps> = ({
  open,
  onClose,
  profile,
  lang,
  units,
  kpiWeightConfigs,
  initialDepartmentId
}) => {
  const { pushToast } = useToast();
  const isLo = lang === 'lo';

  const isGlobalManager = ['SUPER_ADMIN', 'HR_ADMIN'].includes(profile.roleTemplate);

  const manageableUnits = React.useMemo(() => {
    const activeUnits = units.filter((u) => u.status === 'ACTIVE');
    if (isGlobalManager) {
      return activeUnits;
    }
    const allowedSet = new Set([profile.departmentId, ...(profile.departmentScopes || [])].filter(Boolean));
    const filtered = activeUnits.filter((u) => allowedSet.has(u.id) || allowedSet.has(u.departmentId));
    if (filtered.length > 0) return filtered;
    return [
      {
        id: profile.departmentId,
        organizationId: 'LHSE',
        departmentId: profile.departmentId,
        code: formatDepartmentCode(profile.departmentId),
        unitType: 'DEPARTMENT' as const,
        nameLo: formatDepartmentCode(profile.departmentId),
        nameEn: formatDepartmentCode(profile.departmentId),
        status: 'ACTIVE' as const,
        createdAt: '',
        createdBy: '',
        version: 1
      }
    ];
  }, [units, isGlobalManager, profile.departmentId, profile.departmentScopes]);

  const resolveInitialDept = React.useCallback(() => {
    if (initialDepartmentId && initialDepartmentId !== 'ALL') {
      const match = manageableUnits.find((u) => u.id === initialDepartmentId || u.departmentId === initialDepartmentId);
      if (match) return match.id;
    }
    if (profile.departmentId && manageableUnits.some((u) => u.id === profile.departmentId)) {
      return profile.departmentId;
    }
    return manageableUnits[0]?.id || profile.departmentId;
  }, [initialDepartmentId, manageableUnits, profile.departmentId]);

  const [selectedDeptId, setSelectedDeptId] = React.useState<string>(() => resolveInitialDept());
  const [templateNameLo, setTemplateNameLo] = React.useState('');
  const [templateNameEn, setTemplateNameEn] = React.useState('');
  const [notes, setNotes] = React.useState('');
  const [metrics, setMetrics] = React.useState<KpiMetricDefinition[]>(() => getDefaultKpiMetrics());
  const [saving, setSaving] = React.useState(false);

  // Live Score Simulator state
  const [simulatorOpen, setSimulatorOpen] = React.useState(false);
  const [sampleScores, setSampleScores] = React.useState<Record<string, number>>({});

  // Sync department selection when modal opens
  React.useEffect(() => {
    if (!open) return;
    setSelectedDeptId(resolveInitialDept());
  }, [open, resolveInitialDept]);

  // Load existing saved config (or default LHSE template) whenever department changes while open
  const existingDeptConfig = React.useMemo(
    () =>
      kpiWeightConfigs
        .filter((c) => c.departmentId === selectedDeptId && c.status === 'ACTIVE')
        .sort((a, b) => (b.version || 0) - (a.version || 0))[0],
    [kpiWeightConfigs, selectedDeptId]
  );

  React.useEffect(() => {
    if (!open || !selectedDeptId) return;
    const resolved = resolveActiveKpiWeightConfig(kpiWeightConfigs, selectedDeptId);
    const deptUnit = manageableUnits.find((u) => u.id === selectedDeptId);
    const deptCode = deptUnit ? formatDepartmentCode(deptUnit.code || deptUnit.id) : formatDepartmentCode(selectedDeptId);

    setTemplateNameLo(
      resolved.isCustom ? resolved.nameLo : `ໂຄງສ້າງນ້ຳໜັກ KPI — ${deptCode}`
    );
    setTemplateNameEn(
      resolved.isCustom ? resolved.nameEn : `KPI Weighting Matrix — ${deptCode}`
    );
    setNotes(existingDeptConfig?.notes || '');
    setMetrics(resolved.metrics.map((m) => ({ ...m })));

    const initialSim: Record<string, number> = {};
    resolved.metrics.forEach((m, idx) => {
      initialSim[m.id] = Math.max(72, 92 - idx * 4);
    });
    setSampleScores(initialSim);
  }, [open, selectedDeptId, kpiWeightConfigs, manageableUnits, existingDeptConfig]);

  const validation = React.useMemo(() => validateKpiWeightConfig(metrics, lang), [metrics, lang]);

  const simulation = React.useMemo(
    () => computeWeightedKpiScore(metrics, sampleScores),
    [metrics, sampleScores]
  );

  const handleMetricChange = <K extends keyof KpiMetricDefinition>(
    id: string,
    field: K,
    value: KpiMetricDefinition[K]
  ) => {
    setMetrics((prev) =>
      prev.map((m) => (m.id === id ? { ...m, [field]: value } : m))
    );
  };

  const handleAddMetric = () => {
    if (metrics.length >= MAX_KPI_METRICS) {
      pushToast(
        'info',
        isLo ? `ກຳນົດໄດ້ສູງສຸດ ${MAX_KPI_METRICS} ຕົວຊີ້ວັດ` : `Maximum ${MAX_KPI_METRICS} metrics reached`
      );
      return;
    }
    const remaining = Math.max(0, Math.round(100 - validation.totalWeight));
    const newId = `m-${Date.now().toString(36)}-${metrics.length + 1}`;
    const usedCategories = new Set(metrics.map((m) => m.category));
    const nextCategory =
      KPI_METRIC_CATEGORIES.find((c) => !usedCategories.has(c.code))?.code || 'OPERATIONS';

    const newMetric: KpiMetricDefinition = {
      id: newId,
      nameLo: isLo ? `ຕົວຊີ້ວັດໃໝ່ #${metrics.length + 1}` : `New Metric #${metrics.length + 1}`,
      nameEn: `Custom Metric #${metrics.length + 1}`,
      category: nextCategory,
      weightPercent: remaining > 0 ? remaining : 10,
      targetValue: '100%'
    };
    setMetrics((prev) => [...prev, newMetric]);
    setSampleScores((prev) => ({ ...prev, [newId]: 85 }));
  };

  const handleRemoveMetric = (id: string) => {
    if (metrics.length <= 1) return;
    setMetrics((prev) => prev.filter((m) => m.id !== id));
  };

  const handleApplyPreset = (presetId: string) => {
    const preset = KPI_WEIGHT_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    const cloned = preset.metrics.map((m) => ({ ...m }));
    setMetrics(cloned);
    const deptUnit = manageableUnits.find((u) => u.id === selectedDeptId);
    const deptCode = deptUnit ? formatDepartmentCode(deptUnit.code || deptUnit.id) : formatDepartmentCode(selectedDeptId);
    setTemplateNameLo(`${preset.nameLo} (${deptCode})`);
    setTemplateNameEn(`${preset.nameEn} (${deptCode})`);

    const nextScores: Record<string, number> = {};
    cloned.forEach((m, idx) => {
      nextScores[m.id] = Math.max(74, 92 - idx * 4);
    });
    setSampleScores(nextScores);
  };

  const handleAutoBalance = (mode: 'PROPORTIONAL' | 'EQUAL') => {
    setMetrics((prev) => autoBalanceWeights(prev, mode));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validation.valid) {
      pushToast('error', validation.errors[0] || (isLo ? 'ນ້ຳໜັກລວມຕ້ອງເທົ່າກັບ 100%' : 'Total weight must equal 100%'));
      return;
    }

    setSaving(true);
    try {
      const docId = existingDeptConfig?.id || getKpiWeightConfigDocId(selectedDeptId);
      const nowIso = new Date().toISOString();
      const sanitized = sanitizeKpiWeightConfigPayload({
        id: docId,
        departmentId: selectedDeptId,
        nameLo: templateNameLo,
        nameEn: templateNameEn,
        metrics,
        notes,
        actorUid: profile.uid,
        existing: existingDeptConfig,
        nowIso
      });

      if (existingDeptConfig) {
        await updateScopedDoc('kpi_weight_configs', existingDeptConfig.id, {
          nameLo: sanitized.nameLo,
          nameEn: sanitized.nameEn,
          metrics: sanitized.metrics,
          totalWeightPercent: sanitized.totalWeightPercent,
          notes: sanitized.notes ?? '',
          status: 'ACTIVE',
          updatedAt: nowIso,
          updatedBy: profile.uid,
          version: sanitized.version
        });
      } else {
        await saveScopedDoc('kpi_weight_configs', docId, sanitized as unknown as Record<string, unknown>);
      }

      await writeAuditLog(
        profile,
        'KPI_WEIGHT_CONFIG_SAVED',
        'KPI_WEIGHT_CONFIG',
        docId,
        'SUCCESS',
        `${formatDepartmentCode(selectedDeptId)} · ${sanitized.metrics.length} metrics (${sanitized.totalWeightPercent}%) · v${sanitized.version}`,
        selectedDeptId
      );

      pushToast(
        'success',
        isLo
          ? `ບັນທຶກໂຄງສ້າງນ້ຳໜັກ KPI ສຳລັບພະແນກ ${formatDepartmentCode(selectedDeptId)} ສຳເລັດແລ້ວ (v${sanitized.version})`
          : `Saved KPI weighted scoring matrix for ${formatDepartmentCode(selectedDeptId)} (v${sanitized.version})`
      );
      onClose();
    } catch (err) {
      pushToast(
        'error',
        err instanceof Error
          ? err.message
          : isLo
          ? 'ບໍ່ສາມາດບັນທຶກໂຄງສ້າງນ້ຳໜັກ KPI ໄດ້'
          : 'Failed to save KPI weighted scoring configuration'
      );
    } finally {
      setSaving(false);
    }
  };

  const gradeStyle: Record<typeof simulation.grade, { labelLo: string; labelEn: string; textClass: string }> = {
    EXCELLENT: { labelLo: 'ດີເລີດ (A)', labelEn: 'Excellent (A)', textClass: 'text-[#15966B] dark:text-emerald-400' },
    GOOD: { labelLo: 'ດີ (B)', labelEn: 'Good (B)', textClass: 'text-[#0755AD] dark:text-sky-400' },
    SATISFACTORY: { labelLo: 'ຜ່ານເກນ (C)', labelEn: 'Satisfactory (C)', textClass: 'text-[#D97706] dark:text-amber-400' },
    NEEDS_IMPROVEMENT: { labelLo: 'ຕ້ອງປັບປຸງ (D)', labelEn: 'Needs Improvement (D)', textClass: 'text-[#D64545] dark:text-rose-400' }
  };

  const isExact100 = Math.abs(validation.totalWeight - 100) <= 0.01;
  const isOver100 = validation.totalWeight > 100.01;

  return (
    <Modal
      open={open}
      onClose={onClose}
      maxWidth="max-w-4xl"
      title={
        isLo
          ? 'ຕັ້ງຄ່ານ້ຳໜັກຄະແນນການປະເມີນ KPI ປະຈຳພະແນກ'
          : 'Configure Departmental KPI Weighted Scoring'
      }
    >
      <form onSubmit={handleSave} className="space-y-5">
        {/* Top Row: Department Scope + Template Name */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <Select
            label={isLo ? 'ພະແນກ / ໜ່ວຍງານເປົ້າໝາຍ' : 'Target Department'}
            value={selectedDeptId}
            disabled={!isGlobalManager && manageableUnits.length <= 1}
            onChange={(e) => setSelectedDeptId(e.target.value)}
            options={manageableUnits.map((u) => ({
              value: u.id,
              label: `${formatDepartmentCode(u.code || u.id)} — ${isLo ? u.nameLo : u.nameEn || u.nameLo}`
            }))}
          />
          <Input
            label={isLo ? 'ຊື່ໂຄງສ້າງນ້ຳໜັກ (ພາສາລາວ)' : 'Matrix Title (Lao)'}
            value={templateNameLo}
            onChange={(e) => setTemplateNameLo(e.target.value)}
            required
          />
          <Input
            label={isLo ? 'ຊື່ໂຄງສ້າງນ້ຳໜັກ (ພາສາອັງກິດ)' : 'Matrix Title (English)'}
            value={templateNameEn}
            onChange={(e) => setTemplateNameEn(e.target.value)}
            required
          />
        </div>

        {/* Presets Bar */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[#0755AD] dark:text-sky-400" />
              {isLo ? 'ແມ່ແບບມາດຕະຖານ LHSE (ຄລິກເພື່ອນຳໃຊ້)' : 'LHSE Departmental Presets'}
            </span>
            {existingDeptConfig && (
              <span className="text-xs font-mono-tabular text-slate-600 dark:text-slate-400">
                {isLo
                  ? `ບັນທຶກແລ້ວ v${existingDeptConfig.version}`
                  : `Saved revision v${existingDeptConfig.version}`}
              </span>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
            {KPI_WEIGHT_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleApplyPreset(preset.id)}
                className="text-left p-2.5 rounded-lg border border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-800/50 hover:border-[#0755AD] dark:hover:border-sky-500 hover:bg-blue-50/40 dark:hover:bg-slate-800 transition-colors"
              >
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {isLo ? preset.nameLo : preset.nameEn}
                </div>
                <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5 line-clamp-2 leading-snug">
                  {isLo ? preset.descriptionLo : preset.descriptionEn}
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Live Allocation Bar + Summary Metrics */}
        <div
          className={`p-3.5 rounded-lg border transition-colors ${
            isExact100
              ? 'border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/50 dark:bg-emerald-950/20'
              : isOver100
              ? 'border-rose-200 dark:border-rose-800/70 bg-rose-50/60 dark:bg-rose-950/20'
              : 'border-amber-200 dark:border-amber-800/70 bg-amber-50/60 dark:bg-amber-950/20'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
            <div className="flex items-center gap-2">
              {isExact100 ? (
                <CheckCircle2 className="w-4 h-4 text-[#15966B] dark:text-emerald-400 shrink-0" />
              ) : (
                <AlertTriangle
                  className={`w-4 h-4 shrink-0 ${
                    isOver100 ? 'text-[#D64545] dark:text-rose-400' : 'text-[#D97706] dark:text-amber-400'
                  }`}
                />
              )}
              <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                {isLo ? 'ຜົນລວມນ້ຳໜັກທັງໝົດ:' : 'Total Allocated Weight:'}
              </span>
              <span
                className={`text-sm font-bold font-mono-tabular ${
                  isExact100
                    ? 'text-[#15966B] dark:text-emerald-400'
                    : isOver100
                    ? 'text-[#D64545] dark:text-rose-400'
                    : 'text-[#D97706] dark:text-amber-400'
                }`}
              >
                {validation.totalWeight}% / 100%
              </span>
              {!isExact100 && (
                <span className="text-xs font-mono-tabular text-slate-700 dark:text-slate-300">
                  (
                  {validation.remainingWeight > 0
                    ? isLo
                      ? `ຂາດອີກ +${validation.remainingWeight}%`
                      : `+${validation.remainingWeight}% remaining`
                    : isLo
                    ? `ເກີນ ${Math.abs(validation.remainingWeight)}%`
                    : `${Math.abs(validation.remainingWeight)}% over limit`}
                  )
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => handleAutoBalance('PROPORTIONAL')}
                className="bg-white dark:bg-slate-900 whitespace-nowrap"
              >
                <Scale className="w-3.5 h-3.5" />
                {isLo ? 'ປັບສົມດຸນ 100%' : 'Auto-Balance 100%'}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => handleAutoBalance('EQUAL')}
                className="bg-white dark:bg-slate-900 whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {isLo ? 'ແບ່ງເທົ່າກັນ' : 'Equal Split'}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleAddMetric}
                disabled={metrics.length >= MAX_KPI_METRICS}
                className="bg-white dark:bg-slate-900 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                {isLo ? 'ເພີ່ມຕົວຊີ້ວັດ' : 'Add Metric'}
              </Button>
            </div>
          </div>

          {/* Segmented Proportional Bar */}
          <div className="w-full h-3 rounded-md overflow-hidden bg-slate-200/80 dark:bg-slate-800 flex">
            {metrics.map((m) => {
              const meta = getCategoryMeta(m.category);
              const widthPct =
                validation.totalWeight > 100
                  ? (Math.max(0, m.weightPercent) / validation.totalWeight) * 100
                  : Math.max(0, Math.min(100, m.weightPercent));
              return (
                <div
                  key={m.id}
                  style={{ width: `${widthPct}%`, backgroundColor: meta.color }}
                  title={`${getMetricDisplayName(m, lang)}: ${m.weightPercent}%`}
                  className="h-full transition-all duration-200 border-r border-white/40 dark:border-slate-900/50 last:border-r-0"
                />
              );
            })}
          </div>

          {/* Legend */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-2">
            {metrics.map((m) => {
              const meta = getCategoryMeta(m.category);
              return (
                <div key={m.id} className="flex items-center gap-1.5 text-[11px] text-slate-700 dark:text-slate-300">
                  <span
                    className="w-2 h-2 rounded-xs shrink-0"
                    style={{ backgroundColor: meta.color }}
                  />
                  <span className="truncate max-w-[160px]">{getMetricDisplayName(m, lang)}</span>
                  <span className="font-mono-tabular font-semibold">{m.weightPercent}%</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Performance Metrics Editor */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
              {isLo
                ? `ລາຍການຕົວຊີ້ວັດຜົນງານ (${metrics.length}/${MAX_KPI_METRICS})`
                : `Performance Metrics (${metrics.length}/${MAX_KPI_METRICS})`}
            </h4>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {isLo ? 'ປັບເປີເຊັນດ້ວຍຕົວເລກ ຫຼື ແຖບເລື່ອນ' : 'Adjust percentage via input or slider'}
            </span>
          </div>

          <div className="space-y-2.5">
            {metrics.map((m, index) => {
              const meta = getCategoryMeta(m.category);
              return (
                <div
                  key={m.id}
                  className="p-3 rounded-lg border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900/80 space-y-2.5"
                >
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
                    {/* Index + Category */}
                    <div className="md:col-span-3">
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        <span
                          className="inline-block w-2 h-2 rounded-xs mr-1.5 align-middle"
                          style={{ backgroundColor: meta.color }}
                        />
                        {isLo ? `ໝວດໝູ່ #${index + 1}` : `Category #${index + 1}`}
                      </label>
                      <select
                        value={m.category}
                        onChange={(e) =>
                          handleMetricChange(m.id, 'category', e.target.value as KpiMetricCategory)
                        }
                        className="w-full h-9 px-2.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0755AD]/30"
                      >
                        {KPI_METRIC_CATEGORIES.map((cat) => (
                          <option key={cat.code} value={cat.code}>
                            {isLo ? cat.labelLo : cat.labelEn}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Metric Name (Lao) */}
                    <div className="md:col-span-3">
                      <Input
                        label={isLo ? 'ຊື່ຕົວຊີ້ວັດ (ລາວ)' : 'Metric Name (Lao)'}
                        value={m.nameLo}
                        onChange={(e) => handleMetricChange(m.id, 'nameLo', e.target.value)}
                        required
                      />
                    </div>

                    {/* Metric Name (English) */}
                    <div className="md:col-span-3">
                      <Input
                        label={isLo ? 'ຊື່ຕົວຊີ້ວັດ (ອັງກິດ)' : 'Metric Name (English)'}
                        value={m.nameEn}
                        onChange={(e) => handleMetricChange(m.id, 'nameEn', e.target.value)}
                        required
                      />
                    </div>

                    {/* Target Value */}
                    <div className="md:col-span-2">
                      <Input
                        label={isLo ? 'ເປົ້າໝາຍ' : 'Target'}
                        value={m.targetValue}
                        onChange={(e) => handleMetricChange(m.id, 'targetValue', e.target.value)}
                        placeholder="≥ 95%"
                      />
                    </div>

                    {/* Remove Button */}
                    <div className="md:col-span-1 flex justify-end">
                      <button
                        type="button"
                        onClick={() => handleRemoveMetric(m.id)}
                        disabled={metrics.length <= 1}
                        title={isLo ? 'ລຶບຕົວຊີ້ວັດ' : 'Remove metric'}
                        className="h-9 w-9 inline-flex items-center justify-center rounded-md border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-[#D64545] hover:border-rose-300 dark:hover:border-rose-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Weight Slider + Numeric Input Row */}
                  <div className="flex items-center gap-3 pt-1 border-t border-slate-100 dark:border-slate-800">
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 w-24 shrink-0">
                      {isLo ? 'ນ້ຳໜັກ (%):' : 'Weight (%):'}
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={Number.isFinite(m.weightPercent) ? m.weightPercent : 0}
                      onChange={(e) =>
                        handleMetricChange(m.id, 'weightPercent', Number(e.target.value))
                      }
                      aria-label={`${getMetricDisplayName(m, lang)} weight slider`}
                      className="flex-1 accent-[#0755AD] cursor-pointer"
                    />
                    <div className="flex items-center gap-1 shrink-0">
                      <input
                        type="number"
                        min={1}
                        max={100}
                        step={0.5}
                        value={m.weightPercent}
                        onChange={(e) =>
                          handleMetricChange(m.id, 'weightPercent', Number(e.target.value))
                        }
                        aria-label={`${getMetricDisplayName(m, lang)} weight percent`}
                        className="w-20 h-8 px-2 text-right font-mono-tabular text-xs font-bold rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0755AD]/30"
                      />
                      <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">%</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Governance Notes */}
        <Input
          label={isLo ? 'ໝາຍເຫດ / ຄຳອະທິບາຍເກນປະເມີນ (ທາງເລືອກ)' : 'Scoring Guidance Notes (Optional)'}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder={
            isLo
              ? 'ເຊັ່ນ: ນຳໃຊ້ສຳລັບຮອບປະເມີນ Q2–Q4 2026 ພາຍຫຼັງຫົວໜ້າພະແນກຢືນຢັນ'
              : 'e.g., Effective for Q2–Q4 2026 review cycles upon department manager confirmation'
          }
        />

        {/* Collapsible Live Weighted Score Simulator */}
        <div className="rounded-lg border border-slate-200 dark:border-slate-700/80 overflow-hidden">
          <button
            type="button"
            onClick={() => setSimulatorOpen((v) => !v)}
            className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800/70 flex items-center justify-between text-left hover:bg-slate-100/80 dark:hover:bg-slate-800 transition-colors"
          >
            <div className="flex items-center gap-2">
              <Sliders className="w-4 h-4 text-[#0755AD] dark:text-sky-400" />
              <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                {isLo ? 'ຈຳລອງການຄິດໄລ່ຄະແນນຖ່ວງນ້ຳໜັກແບບສົດ' : 'Live Weighted Score Simulator'}
              </span>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-xs font-mono-tabular font-bold text-[#0755AD] dark:text-sky-400">
                {simulation.weightedScore.toFixed(2)} / 100
              </span>
              <span className={`text-xs font-semibold ${gradeStyle[simulation.grade].textClass}`}>
                {isLo ? gradeStyle[simulation.grade].labelLo : gradeStyle[simulation.grade].labelEn}
              </span>
              {simulatorOpen ? (
                <ChevronUp className="w-4 h-4 text-slate-500" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-500" />
              )}
            </div>
          </button>

          {simulatorOpen && (
            <div className="p-3.5 bg-white dark:bg-slate-900 space-y-2.5 border-t border-slate-200 dark:border-slate-800">
              {simulation.breakdown.map((item) => (
                <div key={item.id} className="grid grid-cols-12 gap-2 items-center text-xs">
                  <div className="col-span-5 truncate font-medium text-slate-800 dark:text-slate-200">
                    {isLo ? item.nameLo : item.nameEn}
                    <span className="ml-1.5 font-mono-tabular text-slate-500 dark:text-slate-400">
                      ({item.weightPercent}%)
                    </span>
                  </div>
                  <div className="col-span-4 flex items-center gap-2">
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={item.rawScore}
                      onChange={(e) =>
                        setSampleScores((prev) => ({ ...prev, [item.id]: Number(e.target.value) }))
                      }
                      className="flex-1 accent-[#15966B] cursor-pointer"
                    />
                    <span className="w-8 text-right font-mono-tabular font-semibold text-slate-800 dark:text-slate-200">
                      {item.rawScore}
                    </span>
                  </div>
                  <div className="col-span-3 text-right font-mono-tabular text-slate-700 dark:text-slate-300">
                    +{item.weightedContribution.toFixed(2)} {isLo ? 'ຄະແນນ' : 'pts'}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Validation Errors */}
        {!validation.valid && (
          <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/70 space-y-1">
            {validation.errors.map((err, i) => (
              <div key={i} className="text-xs text-[#D64545] dark:text-rose-300 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>{err}</span>
              </div>
            ))}
          </div>
        )}

        {/* Footer Actions */}
        <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
          <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
            {isLo ? 'ຍົກເລີກ' : 'Cancel'}
          </Button>
          <Button type="submit" disabled={!validation.valid || saving}>
            <Save className="w-4 h-4" />
            {saving
              ? isLo
                ? 'ກຳລັງບັນທຶກ...'
                : 'Saving...'
              : isLo
              ? 'ບັນທຶກໂຄງສ້າງນ້ຳໜັກ KPI'
              : 'Save Weighting Configuration'}
          </Button>
        </div>
      </form>
    </Modal>
  );
};
