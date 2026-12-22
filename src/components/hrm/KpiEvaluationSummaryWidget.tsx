import React from 'react';
import { Plus, Sliders } from 'lucide-react';
import { Button } from '../ui';
import { buildKpiEvaluationSummaryWidgetData } from '../../utils/kpiSummaryWidget';
import type {
  EmployeeRecord,
  KpiEvaluationRecord,
  KpiMetricDefinition,
  LanguageCode
} from '../../types/enterprise';

export interface KpiEvaluationSummaryWidgetProps {
  lang: LanguageCode;
  metrics: ReadonlyArray<KpiMetricDefinition>;
  templateName: string;
  isCustomTemplate: boolean;
  evaluations: ReadonlyArray<KpiEvaluationRecord>;
  employees: ReadonlyArray<EmployeeRecord>;
  activeCycleLabel?: string;
  canManageHr?: boolean;
  onEditWeights?: () => void;
  onNewEvaluation?: () => void;
}

export const KpiEvaluationSummaryWidget: React.FC<KpiEvaluationSummaryWidgetProps> = ({
  lang,
  metrics,
  templateName,
  isCustomTemplate,
  evaluations,
  employees,
  activeCycleLabel,
  canManageHr = false,
  onEditWeights,
  onNewEvaluation
}) => {
  const isLo = lang === 'lo';

  const { weighting, distribution } = React.useMemo(
    () =>
      buildKpiEvaluationSummaryWidgetData({
        metrics,
        evaluations,
        employees,
        lang
      }),
    [metrics, evaluations, employees, lang]
  );

  return (
    <section
      aria-label={
        isLo
          ? 'ສະຫຼຸບໂຄງສ້າງນ້ຳໜັກ KPI ແລະ ການກະຈາຍຜົນງານພະນັກງານ'
          : 'KPI Weighting Breakdown and Performance Distribution Summary'
      }
      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
    >
      <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
        {/* Left Half: Total Weighting Breakdown by Category */}
        <div className="p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <h3 className="text-sm font-bold text-[#0B2447] dark:text-white">
                {isLo ? 'ສະຫຼຸບສັດສ່ວນນ້ຳໜັກ KPI ລວມ' : 'Total Weighting Breakdown'}
              </h3>
              <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400">
                <span className="truncate">{templateName}</span>
                <span aria-hidden="true">·</span>
                <span>
                  {isCustomTemplate
                    ? isLo
                      ? 'ກຳນົດສະເພາະພະແນກ'
                      : 'Department Custom'
                    : isLo
                    ? 'ມາດຕະຖານ LHSE'
                    : 'LHSE Default'}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular tabular-nums">
                  {weighting.metricCount} {isLo ? 'ຕົວຊີ້ວັດ' : 'metrics'}
                </span>
              </div>
            </div>

            <div className="text-right shrink-0">
              <div
                className={`text-xl font-bold font-mono-tabular tabular-nums leading-none ${
                  weighting.isBalanced
                    ? 'text-[#0B2447] dark:text-white'
                    : 'text-[#D97706] dark:text-amber-400'
                }`}
              >
                {weighting.totalWeightPercent}%
              </div>
              <div
                className={`text-[11px] font-semibold mt-1 ${
                  weighting.isBalanced
                    ? 'text-[#15966B] dark:text-emerald-400'
                    : 'text-[#D97706] dark:text-amber-400'
                }`}
              >
                {weighting.isBalanced
                  ? isLo
                    ? 'ຄົບ 100% ສົມດຸນ'
                    : 'Balanced (100%)'
                  : isLo
                  ? `ຕ່າງ ${weighting.deltaFrom100 > 0 ? '+' : ''}${weighting.deltaFrom100}%`
                  : `${weighting.deltaFrom100 > 0 ? '+' : ''}${weighting.deltaFrom100}% variance`}
              </div>
            </div>
          </div>

          {/* Stacked Proportional Category Bar */}
          <div
            className="w-full h-3 rounded-md overflow-hidden bg-slate-100 dark:bg-slate-800 flex"
            role="img"
            aria-label={
              isLo
                ? `ແຖບສັດສ່ວນນ້ຳໜັກ KPI ລວມ ${weighting.totalWeightPercent}%`
                : `Stacked KPI weighting bar totaling ${weighting.totalWeightPercent}%`
            }
          >
            {weighting.categories.map((cat) => (
              <div
                key={cat.category}
                style={{
                  width: `${Math.max(0, cat.shareOfTotalPct)}%`,
                  backgroundColor: cat.color
                }}
                title={`${isLo ? cat.labelLo : cat.labelEn}: ${cat.weightPercent}%`}
                className="h-full border-r border-white/60 dark:border-slate-900/60 last:border-r-0"
              />
            ))}
          </div>

          {/* Clean Unboxed Tabular Category List */}
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {weighting.categories.map((cat) => (
              <div
                key={cat.category}
                className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span
                      className="w-2.5 h-2.5 rounded-xs shrink-0"
                      style={{ backgroundColor: cat.color }}
                      aria-hidden="true"
                    />
                    <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {isLo ? cat.labelLo : cat.labelEn}
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-tabular tabular-nums shrink-0">
                      ({cat.metricCount})
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate pl-4.5 mt-0.5">
                    {cat.metricNames.join(' · ')}
                  </div>
                </div>
                <div className="text-right shrink-0 font-mono-tabular tabular-nums">
                  <span className="text-sm font-bold text-slate-900 dark:text-white">
                    {cat.weightPercent}%
                  </span>
                </div>
              </div>
            ))}
          </div>

          {canManageHr && onEditWeights && (
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                {isLo
                  ? 'ປັບນ້ຳໜັກຕົວຊີ້ວັດຕາມພະແນກໃຫ້ລວມເທົ່າກັບ 100%'
                  : 'Adjust departmental indicator weights to total 100%'}
              </span>
              <Button size="sm" variant="outline" onClick={onEditWeights} className="whitespace-nowrap">
                <Sliders className="w-3.5 h-3.5" />
                {isLo ? 'ປັບນ້ຳໜັກ' : 'Configure Weights'}
              </Button>
            </div>
          )}
        </div>

        {/* Right Half: Employee Performance Distribution Percentages */}
        <div className="p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <h3 className="text-sm font-bold text-[#0B2447] dark:text-white">
                {isLo ? 'ການກະຈາຍລະດັບຜົນງານພະນັກງານ (%)' : 'Employee Performance Distribution'}
              </h3>
              <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400">
                <span>
                  {activeCycleLabel && activeCycleLabel !== 'ALL'
                    ? activeCycleLabel
                    : isLo
                    ? 'ທຸກຮອບປະເມີນ'
                    : 'All Cycles'}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular tabular-nums">
                  {distribution.uniqueEvaluatedEmployees}
                  {distribution.activeEmployeeCount > 0 ? ` / ${distribution.activeEmployeeCount}` : ''}{' '}
                  {isLo ? 'ຄົນປະເມີນແລ້ວ' : 'evaluated'}
                </span>
                {distribution.activeEmployeeCount > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular tabular-nums">
                      {distribution.coveragePct}% {isLo ? 'ຄອບຄຸມ' : 'coverage'}
                    </span>
                  </>
                )}
              </div>
            </div>

            <div className="text-right shrink-0">
              <div className="text-xl font-bold font-mono-tabular tabular-nums text-[#0B2447] dark:text-white leading-none">
                {distribution.uniqueEvaluatedEmployees > 0 ? `${distribution.targetAttainmentPct}%` : '—'}
              </div>
              <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 mt-1">
                {isLo ? 'ໄດ້ຕາມເປົ້າ (≥75)' : 'On Target (≥75)'}
              </div>
            </div>
          </div>

          {distribution.uniqueEvaluatedEmployees === 0 ? (
            <div className="py-6 text-center space-y-3">
              <p className="text-xs text-slate-600 dark:text-slate-400 max-w-sm mx-auto leading-relaxed">
                {isLo
                  ? 'ຍັງບໍ່ມີຂໍ້ມູນຜົນການປະເມີນ KPI ສຳລັບຕົວກັ່ນຕອງນີ້. ອັດຕາສ່ວນການກະຈາຍຜົນງານຈະຄິດໄລ່ອັດຕະໂນມັດເມື່ອມີການບັນທຶກການປະເມີນ.'
                  : 'No KPI evaluations match the current filter yet. Employee performance tier percentages will appear automatically once evaluations are recorded.'}
              </p>
              {canManageHr && onNewEvaluation && (
                <Button size="sm" variant="primary" onClick={onNewEvaluation} className="whitespace-nowrap">
                  <Plus className="w-3.5 h-3.5" />
                  {isLo ? 'ສ້າງການປະເມີນໃໝ່' : 'New KPI Evaluation'}
                </Button>
              )}
            </div>
          ) : (
            <>
              {/* Stacked 4-Band Performance Bar */}
              <div
                className="w-full h-3 rounded-md overflow-hidden bg-slate-100 dark:bg-slate-800 flex"
                role="img"
                aria-label={
                  isLo
                    ? 'ແຖບສັດສ່ວນການກະຈາຍຜົນງານພະນັກງານ 4 ລະດັບ'
                    : 'Stacked employee performance distribution across 4 rating tiers'
                }
              >
                {distribution.bands
                  .filter((b) => b.percentage > 0)
                  .map((b) => (
                    <div
                      key={b.band}
                      style={{
                        width: `${b.percentage}%`,
                        backgroundColor: b.color
                      }}
                      title={`${isLo ? b.labelLo : b.labelEn} (${b.rangeLabel}): ${b.employeeCount} (${b.percentage}%)`}
                      className="h-full border-r border-white/60 dark:border-slate-900/60 last:border-r-0"
                    />
                  ))}
              </div>

              {/* 4 Performance Band Percentage Rows */}
              <div className="space-y-2.5">
                {distribution.bands.map((b) => (
                  <div key={b.band} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-xs shrink-0"
                          style={{ backgroundColor: b.color }}
                          aria-hidden="true"
                        />
                        <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {isLo ? b.labelLo : b.labelEn}
                        </span>
                        <span className="text-[11px] font-mono-tabular tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                          ({b.rangeLabel})
                        </span>
                      </div>
                      <div className="flex items-center gap-2 font-mono-tabular tabular-nums shrink-0">
                        <span className="text-[11px] text-slate-600 dark:text-slate-400">
                          {b.employeeCount} {isLo ? 'ຄົນ' : 'staff'}
                        </span>
                        <span className={`text-xs font-bold w-12 text-right ${b.textClass}`}>
                          {b.percentage.toFixed(1)}%
                        </span>
                      </div>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${Math.min(100, Math.max(0, b.percentage))}%`,
                          backgroundColor: b.color
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              {/* Quiet Inline Footer Metrics */}
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-400">
                <div className="flex flex-wrap items-center gap-2">
                  <span>
                    {isLo ? 'ຄະແນນສະເລ່ຍພະນັກງານ:' : 'Staff Average:'}{' '}
                    <strong className="font-mono-tabular tabular-nums text-slate-900 dark:text-white">
                      {distribution.averageScore !== null ? `${distribution.averageScore}` : '—'}
                    </strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {isLo ? 'ຈຳນວນໃບປະເມີນ:' : 'Evaluations:'}{' '}
                    <strong className="font-mono-tabular tabular-nums text-slate-900 dark:text-white">
                      {distribution.totalEvaluations}
                    </strong>
                  </span>
                </div>
                <span className="font-mono-tabular tabular-nums">
                  {isLo ? 'ເກນມາດຕະຖານ ≥ 75.0' : 'Benchmark ≥ 75.0'}
                </span>
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
};
