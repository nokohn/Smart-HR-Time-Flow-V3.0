import React from 'react';
import { CheckCircle2, Flag, RotateCcw, Send, Target } from 'lucide-react';
import { Button, Input, Modal, Select } from '../../components/ui';
import { useToast } from '../../hooks/useToast';
import { saveScopedDoc, updateScopedDoc, writeAuditLog } from '../../services/firestoreService';
import { computeSingleTargetAttainment } from '../../utils/employeeKpiTargets';
import {
  buildKpiCheckinProposals,
  sanitizeKpiCheckinPayload,
  validateKpiCheckinInput
} from '../../utils/kpiCheckins';
import type {
  EmployeeKpiTargetRecord,
  KpiMilestoneStatus,
  KpiProgressCheckinRecord,
  LanguageCode,
  UserProfile
} from '../../types/enterprise';

interface KpiCheckinModalProps {
  open: boolean;
  onClose: () => void;
  profile: UserProfile;
  lang: LanguageCode;
  plans: EmployeeKpiTargetRecord[];
  initialPlanId?: string;
  editingCheckin?: KpiProgressCheckinRecord | null;
}

export const KpiCheckinModal: React.FC<KpiCheckinModalProps> = ({
  open,
  onClose,
  profile,
  lang,
  plans,
  initialPlanId,
  editingCheckin
}) => {
  const { pushToast } = useToast();
  const isLo = lang === 'lo';

  const activePlans = React.useMemo(
    () => plans.filter((p) => p.status !== 'ARCHIVED'),
    [plans]
  );

  const [selectedPlanId, setSelectedPlanId] = React.useState('');
  const [actuals, setActuals] = React.useState<Record<string, number>>({});
  const [milestonePct, setMilestonePct] = React.useState<Record<string, number>>({});
  const [milestoneStatus, setMilestoneStatus] = React.useState<Record<string, KpiMilestoneStatus>>({});
  const [employeeNotes, setEmployeeNotes] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);

  const selectedPlan = React.useMemo(
    () => activePlans.find((p) => p.id === selectedPlanId) || activePlans[0] || null,
    [activePlans, selectedPlanId]
  );

  const populateFromPlan = React.useCallback(
    (plan: EmployeeKpiTargetRecord | null, checkin?: KpiProgressCheckinRecord | null) => {
      if (!plan) {
        setActuals({});
        setMilestonePct({});
        setMilestoneStatus({});
        setEmployeeNotes('');
        return;
      }

      const nextActuals: Record<string, number> = {};
      const targetPropMap = new Map(checkin?.proposedTargets.map((t) => [t.targetId, t]) || []);
      plan.targets.forEach((t) => {
        const proposed = targetPropMap.get(t.id);
        nextActuals[t.id] = proposed ? Number(proposed.proposedActual ?? 0) : Number(t.actualNumeric ?? 0);
      });

      const nextPct: Record<string, number> = {};
      const nextStatus: Record<string, KpiMilestoneStatus> = {};
      const msPropMap = new Map(checkin?.proposedMilestones.map((m) => [m.milestoneId, m]) || []);
      plan.milestones.forEach((ms) => {
        const proposed = msPropMap.get(ms.id);
        nextPct[ms.id] = proposed
          ? Number(proposed.proposedCompletionPercent ?? 0)
          : Number(ms.completionPercent ?? 0);
        nextStatus[ms.id] = proposed ? proposed.proposedStatus : ms.status;
      });

      setActuals(nextActuals);
      setMilestonePct(nextPct);
      setMilestoneStatus(nextStatus);
      setEmployeeNotes(checkin?.employeeNotes || '');
    },
    []
  );

  React.useEffect(() => {
    if (!open) return;
    const targetPlan =
      (editingCheckin && activePlans.find((p) => p.id === editingCheckin.targetPlanId)) ||
      (initialPlanId && activePlans.find((p) => p.id === initialPlanId)) ||
      activePlans[0] ||
      null;
    setSelectedPlanId(targetPlan?.id || '');
    populateFromPlan(targetPlan, editingCheckin);
  }, [open, editingCheckin, initialPlanId, activePlans, populateFromPlan]);

  const proposals = React.useMemo(() => {
    if (!selectedPlan) return null;
    return buildKpiCheckinProposals({
      plan: selectedPlan,
      actualOverrides: actuals,
      milestoneCompletionOverrides: milestonePct,
      milestoneStatusOverrides: milestoneStatus
    });
  }, [selectedPlan, actuals, milestonePct, milestoneStatus]);

  const handlePlanChange = (nextPlanId: string) => {
    setSelectedPlanId(nextPlanId);
    const nextPlan = activePlans.find((p) => p.id === nextPlanId) || null;
    populateFromPlan(nextPlan, null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPlan || !proposals) {
      pushToast('error', isLo ? 'ຍັງບໍ່ມີແຜນ KPI ທີ່ມອບໝາຍໃຫ້ທ່ານ' : 'No active quarterly KPI plan selected');
      return;
    }

    const validation = validateKpiCheckinInput({
      plan: selectedPlan,
      proposedTargets: proposals.proposedTargets,
      proposedMilestones: proposals.proposedMilestones,
      employeeNotes,
      lang
    });
    if (!validation.valid) {
      pushToast('error', validation.errors[0]);
      return;
    }

    setSubmitting(true);
    try {
      const nowIso = new Date().toISOString();
      if (editingCheckin) {
        const sanitized = sanitizeKpiCheckinPayload({
          id: editingCheckin.id,
          plan: selectedPlan,
          actorUid: profile.uid,
          proposedTargets: proposals.proposedTargets,
          proposedMilestones: proposals.proposedMilestones,
          proposedAttainmentPercent: proposals.proposedAttainmentPercent,
          proposedMilestoneProgressPercent: proposals.proposedMilestoneProgressPercent,
          employeeNotes,
          existing: editingCheckin,
          nowIso
        });

        await updateScopedDoc('kpi_checkins', editingCheckin.id, {
          proposedTargets: sanitized.proposedTargets,
          proposedMilestones: sanitized.proposedMilestones,
          proposedAttainmentPercent: sanitized.proposedAttainmentPercent,
          proposedMilestoneProgressPercent: sanitized.proposedMilestoneProgressPercent,
          employeeNotes: sanitized.employeeNotes,
          status: 'SUBMITTED',
          updatedAt: sanitized.updatedAt || nowIso,
          version: sanitized.version
        });

        await writeAuditLog(
          profile,
          'KPI_CHECKIN_RESUBMITTED',
          'KPI_CHECKIN',
          editingCheckin.id,
          'SUCCESS',
          `${selectedPlan.cycleLabel} · ${sanitized.proposedAttainmentPercent}% attainment`,
          selectedPlan.departmentId
        ).catch(() => {});

        pushToast(
          'success',
          isLo
            ? 'ສົ່ງຄືນລາຍງານຄວາມຄືບໜ້າ KPI ເພື່ອລໍຖ້າການອະນຸມັດແລ້ວ'
            : 'KPI progress check-in resubmitted for HR/Manager approval'
        );
      } else {
        const checkinId = `kpic-${Date.now()}`;
        const payload = sanitizeKpiCheckinPayload({
          id: checkinId,
          plan: selectedPlan,
          actorUid: profile.uid,
          proposedTargets: proposals.proposedTargets,
          proposedMilestones: proposals.proposedMilestones,
          proposedAttainmentPercent: proposals.proposedAttainmentPercent,
          proposedMilestoneProgressPercent: proposals.proposedMilestoneProgressPercent,
          employeeNotes,
          nowIso
        });

        await saveScopedDoc('kpi_checkins', checkinId, { ...payload });
        await writeAuditLog(
          profile,
          'KPI_CHECKIN_SUBMITTED',
          'KPI_CHECKIN',
          checkinId,
          'SUCCESS',
          `${selectedPlan.cycleLabel} · ${payload.proposedAttainmentPercent}% attainment / ${payload.proposedMilestoneProgressPercent}% milestones`,
          selectedPlan.departmentId
        ).catch(() => {});

        pushToast(
          'success',
          isLo
            ? 'ສົ່ງລາຍງານຄວາມຄືບໜ້າ KPI ສຳເລັດແລ້ວ (ລໍຖ້າຫົວໜ້າພະແນກ/HR ອະນຸມັດ)'
            : 'KPI self-progress check-in submitted (pending Manager/HR approval)'
        );
      }

      onClose();
    } catch (err) {
      pushToast(
        'error',
        err instanceof Error
          ? err.message
          : isLo
          ? 'ບໍ່ສາມາດສົ່ງລາຍງານຄວາມຄືບໜ້າ KPI ໄດ້'
          : 'Failed to submit KPI progress check-in'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      maxWidth="max-w-3xl"
      title={
        editingCheckin
          ? isLo
            ? 'ແກ້ໄຂ ແລະ ສົ່ງຄືນລາຍງານຄວາມຄືບໜ້າ KPI'
            : 'Revise & Resubmit KPI Progress Check-In'
          : isLo
          ? 'ລາຍງານຄວາມຄືບໜ້າ KPI ປະຈຳໄຕມາດ (ຕົນເອງ)'
          : 'Log Quarterly KPI Self-Progress Check-In'
      }
    >
      {!selectedPlan || !proposals ? (
        <div className="p-4 text-sm text-slate-600 dark:text-slate-300">
          {isLo
            ? 'ຍັງບໍ່ພົບແຜນເປົ້າໝາຍ KPI ປະຈຳໄຕມາດທີ່ມອບໝາຍໃຫ້ທ່ານ.'
            : 'No assigned quarterly KPI target plans found for your account.'}
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-5">
          {editingCheckin?.status === 'RETURNED' && editingCheckin.reviewerNotes && (
            <div className="p-3 rounded-lg border border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/30 text-xs text-amber-900 dark:text-amber-200 space-y-1">
              <div className="font-semibold flex items-center gap-1.5">
                <RotateCcw className="w-3.5 h-3.5" />
                {isLo ? 'ຄຳເຫັນຈາກຜູ້ກວດສອບ (ສົ່ງຄືນແກ້ໄຂ):' : 'Reviewer Feedback (Returned for Revision):'}
              </div>
              <p>{editingCheckin.reviewerNotes}</p>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
            <div className="md:col-span-1">
              <Select
                label={isLo ? 'ແຜນ KPI ປະຈຳໄຕມາດ' : 'Quarterly KPI Plan'}
                value={selectedPlan.id}
                disabled={Boolean(editingCheckin) || activePlans.length <= 1}
                onChange={(e) => handlePlanChange(e.target.value)}
                options={activePlans.map((p) => ({
                  value: p.id,
                  label: `${p.cycleLabel} (${p.overallAttainmentPercent.toFixed(0)}%)`
                }))}
              />
            </div>

            <div className="p-3 rounded-lg border border-blue-200 dark:border-blue-800/70 bg-blue-50/70 dark:bg-blue-950/30">
              <div className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                {isLo ? 'ຄ່າບັນລຸເປົ້າໝາຍ (ເກົ່າ → ສະເໜີໃໝ່)' : 'Target Attainment (Current → Proposed)'}
              </div>
              <div className="text-sm font-bold font-mono-tabular text-[#0755AD] dark:text-sky-300 mt-0.5">
                {selectedPlan.overallAttainmentPercent.toFixed(1)}% → {proposals.proposedAttainmentPercent.toFixed(1)}%
              </div>
            </div>

            <div className="p-3 rounded-lg border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/30">
              <div className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                {isLo ? 'ຄວາມຄືບໜ້າ Milestone (ເກົ່າ → ສະເໜີໃໝ່)' : 'Milestone Progress (Current → Proposed)'}
              </div>
              <div className="text-sm font-bold font-mono-tabular text-[#0D7A56] dark:text-emerald-300 mt-0.5">
                {selectedPlan.milestoneProgressPercent.toFixed(1)}% → {proposals.proposedMilestoneProgressPercent.toFixed(1)}%
              </div>
            </div>
          </div>

          {/* Quantitative Targets Section */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-bold text-[#0B2447] dark:text-slate-100">
              <Target className="w-4 h-4 text-[#0755AD]" />
              <span>
                {isLo
                  ? '1. ອັບເດດຄ່າຜົນສຳເລັດຕົວຈິງຂອງເປົ້າໝາຍ KPI'
                  : '1. Update Actual Results for Quantitative KPI Targets'}
              </span>
            </div>

            <div className="space-y-2">
              {selectedPlan.targets.map((t) => {
                const currentVal = Number(t.actualNumeric ?? 0);
                const nextVal = actuals[t.id] ?? currentVal;
                const nextAttainment = computeSingleTargetAttainment({ ...t, actualNumeric: nextVal });
                return (
                  <div
                    key={t.id}
                    className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/60 grid grid-cols-1 sm:grid-cols-12 gap-3 items-center"
                  >
                    <div className="sm:col-span-6 space-y-0.5">
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {isLo ? t.titleLo : t.titleEn || t.titleLo}
                      </div>
                      <div className="text-[11px] font-mono-tabular text-slate-600 dark:text-slate-400">
                        {isLo ? 'ເປົ້າໝາຍ:' : 'Target:'} {t.targetNumeric} {t.unit} ·{' '}
                        {isLo ? 'ນ້ຳໜັກ:' : 'Weight:'} {t.weightPercent}% ·{' '}
                        {isLo ? 'ປັດຈຸບັນ:' : 'Current:'} {currentVal} {t.unit}
                      </div>
                    </div>
                    <div className="sm:col-span-4">
                      <Input
                        type="number"
                        step="any"
                        min={0}
                        label={isLo ? `ຜົນງານທີ່ສະເໜີ (${t.unit})` : `Proposed Actual (${t.unit})`}
                        value={String(nextVal)}
                        onChange={(e) => {
                          const parsed = Number(e.target.value);
                          setActuals((prev) => ({
                            ...prev,
                            [t.id]: Number.isFinite(parsed) ? Math.max(0, parsed) : 0
                          }));
                        }}
                        required
                      />
                    </div>
                    <div className="sm:col-span-2 text-right">
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">
                        {isLo ? 'ອັດຕາບັນລຸ' : 'Attainment'}
                      </div>
                      <div className="text-sm font-bold font-mono-tabular text-[#0755AD] dark:text-sky-400">
                        {nextAttainment.toFixed(1)}%
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Weighted Milestones Section */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-bold text-[#0B2447] dark:text-slate-100">
              <Flag className="w-4 h-4 text-[#15966B]" />
              <span>
                {isLo
                  ? '2. ອັບເດດຄວາມຄືບໜ້າ Milestone ປະຈຳໄຕມາດ'
                  : '2. Update Quarterly Milestone Progress'}
              </span>
            </div>

            <div className="space-y-2">
              {selectedPlan.milestones.map((ms) => {
                const pct = milestonePct[ms.id] ?? ms.completionPercent;
                const st = milestoneStatus[ms.id] || ms.status;
                return (
                  <div
                    key={ms.id}
                    className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/60 grid grid-cols-1 sm:grid-cols-12 gap-3 items-center"
                  >
                    <div className="sm:col-span-5 space-y-0.5">
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        <span className="font-mono-tabular text-[#0F766E] dark:text-emerald-400 mr-1.5">
                          M{ms.quarterMonth}
                        </span>
                        {isLo ? ms.titleLo : ms.titleEn || ms.titleLo}
                      </div>
                      <div className="text-[11px] font-mono-tabular text-slate-600 dark:text-slate-400">
                        {isLo ? 'ນ້ຳໜັກ:' : 'Weight:'} {ms.weightPercent}% · {isLo ? 'ກຳນົດສົ່ງ:' : 'Due:'}{' '}
                        {ms.dueDate}
                      </div>
                    </div>
                    <div className="sm:col-span-4">
                      <Select
                        label={isLo ? 'ສະຖານະ Milestone' : 'Milestone Status'}
                        value={st}
                        onChange={(e) => {
                          const nextSt = e.target.value as KpiMilestoneStatus;
                          setMilestoneStatus((prev) => ({ ...prev, [ms.id]: nextSt }));
                          if (nextSt === 'ACHIEVED') {
                            setMilestonePct((prev) => ({ ...prev, [ms.id]: 100 }));
                          } else if (nextSt === 'PENDING') {
                            setMilestonePct((prev) => ({ ...prev, [ms.id]: 0 }));
                          } else if ((milestonePct[ms.id] ?? 0) === 0 || (milestonePct[ms.id] ?? 0) === 100) {
                            setMilestonePct((prev) => ({ ...prev, [ms.id]: 50 }));
                          }
                        }}
                        options={[
                          { value: 'PENDING', label: isLo ? 'ຍັງບໍ່ເລີ່ມ (Pending)' : 'Pending (0%)' },
                          { value: 'IN_PROGRESS', label: isLo ? 'ກຳລັງດຳເນີນ (In Progress)' : 'In Progress' },
                          { value: 'ACHIEVED', label: isLo ? 'ສຳເລັດແລ້ວ (Achieved)' : 'Achieved (100%)' }
                        ]}
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <Input
                        type="number"
                        min={0}
                        max={100}
                        step={5}
                        label={isLo ? 'ຄວາມຄືບໜ້າ (%)' : 'Completion (%)'}
                        value={String(pct)}
                        onChange={(e) => {
                          const v = Math.max(0, Math.min(100, Number(e.target.value) || 0));
                          setMilestonePct((prev) => ({ ...prev, [ms.id]: v }));
                          setMilestoneStatus((prev) => ({
                            ...prev,
                            [ms.id]: v >= 100 ? 'ACHIEVED' : v > 0 ? 'IN_PROGRESS' : 'PENDING'
                          }));
                        }}
                        required
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Evidence & Progress Notes */}
          <div className="space-y-1.5">
            <label
              htmlFor="kpi-checkin-notes"
              className="block text-xs font-semibold text-slate-800 dark:text-slate-100"
            >
              {isLo
                ? '3. ລາຍລະອຽດຜົນສຳເລັດ ແລະ ຫຼັກຖານອ້າງອີງ (ຕ້ອງລະບຸ)*'
                : '3. Progress Summary & Supporting Evidence (Required)*'}
            </label>
            <textarea
              id="kpi-checkin-notes"
              rows={3}
              maxLength={500}
              value={employeeNotes}
              onChange={(e) => setEmployeeNotes(e.target.value)}
              placeholder={
                isLo
                  ? 'ຕົວຢ່າງ: ສຳເລັດການກວດສອບ 12/15 ຊຸດ, ອອກບົດລາຍງານໄຕມາດ Q1 ແລ້ວ (ອ້າງອີງ DOC-2026-041)...'
                  : 'Example: Completed 12/15 audits, submitted quarterly operations report (Ref: DOC-2026-041)...'
              }
              className="w-full px-3 py-2 text-sm rounded-md bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-slate-950 dark:text-white placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2196D3]/30 focus:border-[#0755AD]"
              required
            />
            <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
              <span>
                {isLo
                  ? 'ຂໍ້ມູນເປົ້າໝາຍຈະຖືກປັບປຸງຢ່າງເປັນທາງການພາຍຫຼັງຫົວໜ້າພະແນກ ຫຼື HR ອະນຸມັດເທົ່ານັ້ນ.'
                  : 'Official KPI target scores update only after Manager/HR approval (strict maker-checker).'}
              </span>
              <span className="font-mono-tabular">{employeeNotes.trim().length}/500</span>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <Button type="button" variant="outline" onClick={onClose} disabled={submitting}>
              {isLo ? 'ຍົກເລີກ' : 'Cancel'}
            </Button>
            <Button type="submit" disabled={submitting}>
              {editingCheckin ? <CheckCircle2 className="w-4 h-4" /> : <Send className="w-4 h-4" />}
              {submitting
                ? isLo
                  ? 'ກຳລັງສົ່ງ...'
                  : 'Submitting...'
                : editingCheckin
                ? isLo
                  ? 'ສົ່ງຄືນເພື່ອອະນຸມັດ'
                  : 'Resubmit Check-In'
                : isLo
                ? 'ສົ່ງລາຍງານຄວາມຄືບໜ້າ'
                : 'Submit KPI Check-In'}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
};
