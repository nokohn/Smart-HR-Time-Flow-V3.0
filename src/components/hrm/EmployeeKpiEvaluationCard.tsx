import React from 'react';
import { Calendar, CalendarClock, CheckCircle2, Flag, Plus, Target } from 'lucide-react';
import { Button, StatusBadge } from '../ui';
import { formatDepartmentCode } from '../../services/firestoreService';
import { buildKpiEvaluationProgressModel } from '../../utils/kpiEvaluationProgress';
import { isMonthlyCycleLabel } from '../../utils/employeeKpiTargets';
import {
  DEFAULT_MILESTONE_ALERT_DAYS,
  findApproachingMonthlyKpiMilestones,
  formatMilestoneDeadlineCountdown
} from '../../utils/kpiMilestoneAlerts';
import { translateStatus } from '../../utils/laoLabels';
import { KpiMilestoneProgressBar } from './KpiMilestoneProgressBar';
import { CARD_GRID_TONES } from '../../config/moduleIcons';
import type {
  EmployeeKpiTargetRecord,
  EmployeeRecord,
  KpiEvaluationRecord,
  LanguageCode
} from '../../types/enterprise';

export interface EmployeeKpiEvaluationCardProps {
  evaluation: KpiEvaluationRecord;
  employee?: EmployeeRecord | null;
  linkedPlan?: EmployeeKpiTargetRecord | null;
  monthlyPlans?: ReadonlyArray<EmployeeKpiTargetRecord>;
  milestoneAlertLeadDays?: number;
  lang: LanguageCode;
  canManageHr?: boolean;
  onFinalApprove?: (evaluation: KpiEvaluationRecord) => void;
  onAssignMonthlyTarget?: (employeeId: string, preferredCycle?: string) => void;
  onEditMonthlyPlan?: (plan: EmployeeKpiTargetRecord) => void;
}

export const EmployeeKpiEvaluationCard: React.FC<EmployeeKpiEvaluationCardProps> = ({
  evaluation,
  employee,
  linkedPlan = null,
  monthlyPlans = [],
  milestoneAlertLeadDays = DEFAULT_MILESTONE_ALERT_DAYS,
  lang,
  canManageHr = false,
  onFinalApprove,
  onAssignMonthlyTarget,
  onEditMonthlyPlan
}) => {
  const isLo = lang === 'lo';
  const [showAllMonthly, setShowAllMonthly] = React.useState(false);

  const progress = React.useMemo(
    () =>
      buildKpiEvaluationProgressModel({
        evaluation,
        linkedPlan,
        lang
      }),
    [evaluation, linkedPlan, lang]
  );

  const employeeName = employee
    ? isLo
      ? employee.fullNameLo
      : employee.fullNameEn || employee.fullNameLo
    : evaluation.employeeId;

  const indicators = evaluation.indicators || [];
  const linkedPlanIsMonthly = Boolean(linkedPlan && isMonthlyCycleLabel(linkedPlan.cycleLabel));
  const visibleMonthlyPlans = showAllMonthly ? monthlyPlans : monthlyPlans.slice(0, 3);

  const cardTone =
    progress.scorePercent >= 90
      ? CARD_GRID_TONES.emerald
      : progress.scorePercent >= 75
      ? CARD_GRID_TONES.blue
      : progress.scorePercent >= 60
      ? CARD_GRID_TONES.amber
      : CARD_GRID_TONES.rose;

  return (
    <article className={`p-4 sm:p-5 rounded-xl border space-y-4 shadow-[0_1px_2px_rgba(11,36,71,0.04)] ${cardTone.surface}`}>
      {/* Header Row: Employee Identity + Unboxed Metadata | Weighted Score */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h4 className="text-sm font-bold text-[#0B2447] dark:text-white truncate">
            {employeeName}
          </h4>
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400">
            <span className="font-mono-tabular tabular-nums font-semibold text-[#0755AD] dark:text-sky-400">
              {evaluation.cycleLabel}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular tabular-nums">
              {employee?.employeeCode || evaluation.employeeId}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular tabular-nums">
              {formatDepartmentCode(evaluation.departmentId)}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular tabular-nums">
              {indicators.length} {isLo ? 'ຕົວຊີ້ວັດ' : 'metrics'}
            </span>
          </div>
        </div>

        <div className="text-right shrink-0 space-y-1">
          <div className="flex items-baseline justify-end gap-1 font-mono-tabular tabular-nums">
            <span className="text-xl font-bold text-[#0B2447] dark:text-white leading-none">
              {progress.scorePercent.toFixed(1)}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">/ 100</span>
          </div>
          <div className={`text-[11px] font-semibold ${progress.tier.textClass}`}>
            {isLo ? progress.tier.labelLo : progress.tier.labelEn}
          </div>
        </div>
      </div>

      {/* Primary Visual Progress Bar with Milestone Markers */}
      <div className="pt-3 border-t border-slate-100 dark:border-slate-800/80 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200">
            <Flag className="w-3.5 h-3.5 text-[#0755AD] dark:text-sky-400 shrink-0" aria-hidden="true" />
            <span>
              {progress.usesLinkedPlanMilestones
                ? linkedPlanIsMonthly
                  ? isLo
                    ? 'ຄວາມຄືບໜ້າຄະແນນ KPI & ຈຸດ Milestone ປະຈຳເດືອນ'
                    : 'KPI Score Progress & Monthly Milestones'
                  : isLo
                  ? 'ຄວາມຄືບໜ້າຄະແນນ KPI & ຈຸດ Milestone ປະຈຳໄຕມາດ'
                  : 'KPI Score Progress & Quarterly Milestones'
                : isLo
                ? 'ຄວາມຄືບໜ້າຄະແນນ KPI & ເກນມາດຕະຖານ (60 / 75 / 90)'
                : 'KPI Score Progress & Benchmark Milestones'}
            </span>
          </div>
          <span className="font-mono-tabular tabular-nums text-[11px] text-slate-600 dark:text-slate-400">
            {progress.achievedCount}/{progress.totalMilestones}{' '}
            {isLo ? 'ຈຸດບັນລຸແລ້ວ' : 'milestones met'}
          </span>
        </div>

        <KpiMilestoneProgressBar
          lang={lang}
          valuePercent={progress.scorePercent}
          barColor={progress.tier.barColor}
          markers={progress.markers}
          label={
            isLo
              ? `ຄວາມຄືບໜ້າ KPI ຂອງ ${employeeName}: ${progress.scorePercent.toFixed(1)}%`
              : `${employeeName} KPI progress: ${progress.scorePercent.toFixed(1)}%`
          }
        />

        {progress.usesLinkedPlanMilestones && progress.linkedPlanAttainmentPercent !== null && (
          <div className="pt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-600 dark:text-slate-400 font-mono-tabular tabular-nums">
            <span>
              {isLo ? 'ບັນລຸເປົ້າໝາຍປະລິມານ:' : 'Quantitative Attainment:'}{' '}
              <strong className="text-slate-900 dark:text-slate-100">
                {progress.linkedPlanAttainmentPercent.toFixed(1)}%
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {isLo ? 'ນ້ຳໜັກ Milestone ທີ່ສຳເລັດ:' : 'Milestone Weight Completed:'}{' '}
              <strong className="text-slate-900 dark:text-slate-100">
                {(progress.linkedMilestoneProgressPercent ?? 0).toFixed(1)}%
              </strong>
            </span>
          </div>
        )}
      </div>

      {/* Weighted Indicators Breakdown (Clean Hairline Rows, No Nested Cards) */}
      {indicators.length > 0 && (
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800/80 space-y-2">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-2">
            {indicators.slice(0, 6).map((ind, idx) => {
              const rawIndScore =
                Number.isFinite(ind.supervisorScore) && ind.supervisorScore > 0
                  ? ind.supervisorScore
                  : Number(ind.selfScore) || 0;
              const indScore = Math.max(0, Math.min(100, rawIndScore));
              return (
                <div key={`${ind.name}-${idx}`} className="space-y-1 min-w-0">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-slate-700 dark:text-slate-300 truncate font-medium">
                      {ind.name}
                    </span>
                    <span className="font-mono-tabular tabular-nums text-slate-600 dark:text-slate-400 shrink-0">
                      <strong className="text-slate-900 dark:text-slate-100">{indScore}</strong>
                      /100 · {ind.weightPercent}%
                    </span>
                  </div>
                  <div className="w-full h-1 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#0755AD]/80 dark:bg-sky-500/80"
                      style={{ width: `${indScore}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
          {indicators.length > 6 && (
            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-tabular tabular-nums">
              +{indicators.length - 6} {isLo ? 'ຕົວຊີ້ວັດເພີ່ມເຕີມ' : 'more indicators'}
            </div>
          )}
        </div>
      )}

      {/* Monthly KPI Targets Tracking Section (Hairline Divided, Unboxed Metadata) */}
      {(monthlyPlans.length > 0 || (canManageHr && Boolean(onAssignMonthlyTarget))) && (
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800/80 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
              <Calendar className="w-3.5 h-3.5 text-[#0F766E] dark:text-emerald-400 shrink-0" aria-hidden="true" />
              <span>{isLo ? 'ເປົ້າໝາຍ KPI ປະຈຳເດືອນ' : 'Monthly KPI Targets'}</span>
              <span className="font-mono-tabular tabular-nums text-[11px] font-medium text-slate-500 dark:text-slate-400">
                ({monthlyPlans.length})
              </span>
            </div>

            {canManageHr && onAssignMonthlyTarget && (
              <button
                type="button"
                onClick={() => onAssignMonthlyTarget(evaluation.employeeId, evaluation.cycleLabel)}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0755AD] dark:text-sky-400 hover:underline whitespace-nowrap"
              >
                <Plus className="w-3 h-3" aria-hidden="true" />
                {isLo ? 'ມອບໝາຍເປົ້າໝາຍເດືອນ' : 'Monthly Target'}
              </button>
            )}
          </div>

          {monthlyPlans.length === 0 ? (
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {isLo
                ? 'ຍັງບໍ່ທັນໄດ້ມອບໝາຍເປົ້າໝາຍ KPI ປະຈຳເດືອນໃຫ້ພະນັກງານນີ້'
                : 'No monthly KPI targets assigned yet for this employee.'}
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {visibleMonthlyPlans.map((plan) => {
                const attainment = Math.max(0, Math.min(100, Number(plan.overallAttainmentPercent) || 0));
                const urgentAlert = findApproachingMonthlyKpiMilestones({
                  targetPlans: [plan],
                  leadDays: milestoneAlertLeadDays
                })[0];
                const barClass =
                  attainment >= 85
                    ? 'bg-[#15966B] dark:bg-emerald-500'
                    : attainment >= 60
                    ? 'bg-[#0755AD] dark:bg-sky-500'
                    : 'bg-[#D97706] dark:bg-amber-500';
                const targetPreview = plan.targets
                  .slice(0, 2)
                  .map(
                    (item) =>
                      `${isLo ? item.titleLo : item.titleEn || item.titleLo}: ${item.actualNumeric ?? 0}/${item.targetNumeric}${item.unit}`
                  )
                  .join(' · ');

                return (
                  <div key={plan.id} className="py-2 first:pt-0 last:pb-0 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                        <span className="font-mono-tabular tabular-nums font-bold text-[#0F766E] dark:text-emerald-400">
                          {plan.cycleLabel}
                        </span>
                        <span aria-hidden="true" className="text-slate-400">·</span>
                        <span className="font-mono-tabular tabular-nums text-slate-700 dark:text-slate-300">
                          <strong className="text-slate-900 dark:text-slate-100">
                            {attainment.toFixed(1)}%
                          </strong>{' '}
                          {isLo ? 'ບັນລຸ' : 'attained'}
                        </span>
                        <span aria-hidden="true" className="text-slate-400">·</span>
                        <span className="font-mono-tabular tabular-nums text-slate-600 dark:text-slate-400">
                          {isLo ? 'Milestone' : 'Milestones'}{' '}
                          <strong className="text-slate-800 dark:text-slate-200">
                            {Number(plan.milestoneProgressPercent || 0).toFixed(0)}%
                          </strong>
                        </span>
                        <span aria-hidden="true" className="text-slate-400">·</span>
                        <span className="text-slate-600 dark:text-slate-400 font-medium">
                          {translateStatus(plan.status, lang)}
                        </span>
                        {urgentAlert && (
                          <>
                            <span aria-hidden="true" className="text-slate-400">·</span>
                            <span
                              className={`inline-flex items-center gap-1 font-mono-tabular tabular-nums font-semibold ${
                                urgentAlert.severity === 'OVERDUE'
                                  ? 'text-[#DC2626] dark:text-rose-400'
                                  : 'text-[#D97706] dark:text-amber-400'
                              }`}
                            >
                              <CalendarClock className="w-3 h-3 shrink-0" aria-hidden="true" />
                              {formatMilestoneDeadlineCountdown(urgentAlert.daysUntilDue, lang)}
                            </span>
                          </>
                        )}
                      </div>

                      {canManageHr && onEditMonthlyPlan && (
                        <button
                          type="button"
                          onClick={() => onEditMonthlyPlan(plan)}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0755AD] dark:text-sky-400 hover:underline shrink-0 whitespace-nowrap"
                        >
                          <Target className="w-3 h-3" aria-hidden="true" />
                          {isLo ? 'ຕິດຕາມ / ອັບເດດ' : 'Track / Update'}
                        </button>
                      )}
                    </div>

                    <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${barClass}`}
                        style={{ width: `${attainment}%` }}
                      />
                    </div>

                    {targetPreview && (
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate font-mono-tabular tabular-nums">
                        {targetPreview}
                        {plan.targets.length > 2 ? ` · +${plan.targets.length - 2}` : ''}
                      </div>
                    )}
                  </div>
                );
              })}

              {monthlyPlans.length > 3 && (
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => setShowAllMonthly((prev) => !prev)}
                    className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 hover:text-[#0755AD] dark:hover:text-sky-400"
                  >
                    {showAllMonthly
                      ? isLo
                        ? 'ຫຍໍ້ລາຍການເປົ້າໝາຍປະຈຳເດືອນ'
                        : 'Show fewer monthly targets'
                      : isLo
                      ? `ສະແດງທັງໝົດ ${monthlyPlans.length} ເດືອນ`
                      : `Show all ${monthlyPlans.length} monthly plans`}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Footer: Status & Final Approval Action */}
      <div className="pt-3 border-t border-slate-100 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <StatusBadge status={evaluation.status} />
        </div>

        {canManageHr && evaluation.status !== 'FINAL_APPROVED' && onFinalApprove && (
          <Button
            size="sm"
            onClick={() => onFinalApprove(evaluation)}
            className="whitespace-nowrap"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            {isLo ? 'ອະນຸມັດຂັ້ນສຸດທ້າຍ' : 'Final Approve'}
          </Button>
        )}
      </div>
    </article>
  );
};
