import React from 'react';
import {
  Award,
  Building2,
  CheckCircle2,
  Minus,
  RotateCw,
  TrendingDown,
  TrendingUp
} from 'lucide-react';
import {
  buildKpiEvaluationScorecards,
  type KpiScoreStatus
} from '../../utils/kpiScorecards';
import type {
  KpiEvaluationRecord,
  LanguageCode,
  OrganizationalUnit
} from '../../types/enterprise';

interface StatusVisualConfig {
  labelLo: string;
  labelEn: string;
  orbClass: string;
  textClass: string;
  barGradient: string;
  cardSurface: string;
  iconBox: string;
}

const STATUS_VISUALS: Record<KpiScoreStatus, StatusVisualConfig> = {
  EXCELLENT: {
    labelLo: 'ດີເລີດ (≥85%)',
    labelEn: 'Excellent (≥85%)',
    orbClass: 'kpi-glow-emerald',
    textClass: 'text-[#0D7A56] dark:text-emerald-300',
    barGradient: 'bg-gradient-to-r from-[#0F5C44] via-[#15966B] to-[#10B981]',
    cardSurface:
      'bg-gradient-to-br from-emerald-50/75 via-white to-white dark:from-emerald-950/30 dark:via-slate-900 dark:to-slate-900 border-emerald-200/80 dark:border-emerald-800/50',
    iconBox: 'bg-emerald-500/12 text-[#0D7A56] dark:bg-emerald-900/50 dark:text-emerald-300'
  },
  ON_TARGET: {
    labelLo: 'ຕາມເປົ້າໝາຍ (75–84%)',
    labelEn: 'On Target (75–84%)',
    orbClass: 'kpi-glow-blue',
    textClass: 'text-[#064A96] dark:text-sky-300',
    barGradient: 'bg-gradient-to-r from-[#0755AD] via-[#1D74C8] to-[#2196D3]',
    cardSurface:
      'bg-gradient-to-br from-sky-50/75 via-white to-white dark:from-sky-950/30 dark:via-slate-900 dark:to-slate-900 border-sky-200/80 dark:border-sky-800/50',
    iconBox: 'bg-blue-500/12 text-[#0755AD] dark:bg-sky-900/50 dark:text-sky-300'
  },
  NEEDS_ATTENTION: {
    labelLo: 'ຕ້ອງຕິດຕາມ (60–74%)',
    labelEn: 'Needs Attention (60–74%)',
    orbClass: 'kpi-glow-amber',
    textClass: 'text-[#9A4B06] dark:text-amber-300',
    barGradient: 'bg-gradient-to-r from-[#B45309] via-[#D97706] to-[#F59E0B]',
    cardSurface:
      'bg-gradient-to-br from-amber-50/75 via-white to-white dark:from-amber-950/25 dark:via-slate-900 dark:to-slate-900 border-amber-200/80 dark:border-amber-800/50',
    iconBox: 'bg-amber-500/12 text-[#B45309] dark:bg-amber-900/50 dark:text-amber-300'
  },
  CRITICAL: {
    labelLo: 'ຕໍ່າກວ່າເກນ (<60%)',
    labelEn: 'Below Target (<60%)',
    orbClass: 'kpi-glow-rose',
    textClass: 'text-[#B91C1C] dark:text-rose-300',
    barGradient: 'bg-gradient-to-r from-[#9F1239] via-[#D64545] to-[#F43F5E]',
    cardSurface:
      'bg-gradient-to-br from-rose-50/75 via-white to-white dark:from-rose-950/25 dark:via-slate-900 dark:to-slate-900 border-rose-200/80 dark:border-rose-800/50',
    iconBox: 'bg-rose-500/12 text-[#C52828] dark:bg-rose-900/50 dark:text-rose-300'
  },
  NO_DATA: {
    labelLo: 'ຍັງບໍ່ມີຄະແນນ',
    labelEn: 'No Score Recorded',
    orbClass: 'kpi-glow-slate',
    textClass: 'text-slate-700 dark:text-slate-300',
    barGradient: 'bg-slate-300 dark:bg-slate-700',
    cardSurface:
      'bg-slate-50/70 dark:bg-slate-900 border-slate-200 dark:border-slate-800',
    iconBox: 'bg-slate-200/70 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
  }
};

export const KpiEvaluationScorecards: React.FC<{
  lang: LanguageCode;
  units: OrganizationalUnit[];
  kpiEvaluations: KpiEvaluationRecord[];
  selectedDepartment: string;
}> = ({ lang, units, kpiEvaluations, selectedDepartment }) => {
  const [finalApprovedOnly, setFinalApprovedOnly] = React.useState(false);
  const [animGeneration, setAnimGeneration] = React.useState(0);

  const data = React.useMemo(
    () =>
      buildKpiEvaluationScorecards({
        units,
        kpiEvaluations,
        selectedDepartment,
        finalApprovedOnly,
        includeUnratedUnits: false,
        lang
      }),
    [units, kpiEvaluations, selectedDepartment, finalApprovedOnly, lang]
  );

  const replayKey = `${animGeneration}-${selectedDepartment}-${finalApprovedOnly ? 'approved' : 'all'}`;
  const overallVisual = STATUS_VISUALS[data.summary.status];

  const renderDelta = (delta: number | null) => {
    if (delta === null) {
      return (
        <span className="inline-flex items-center gap-0.5 text-xs font-mono-tabular text-slate-600 dark:text-slate-300">
          <Minus className="w-3 h-3" />
          <span>—</span>
        </span>
      );
    }
    if (delta > 0) {
      return (
        <span className="inline-flex items-center gap-0.5 text-xs font-semibold font-mono-tabular text-[#0D7A56] dark:text-emerald-300">
          <TrendingUp className="w-3.5 h-3.5" />
          <span>+{delta.toFixed(1)}</span>
        </span>
      );
    }
    if (delta < 0) {
      return (
        <span className="inline-flex items-center gap-0.5 text-xs font-semibold font-mono-tabular text-[#C52828] dark:text-rose-300">
          <TrendingDown className="w-3.5 h-3.5" />
          <span>{delta.toFixed(1)}</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-0.5 text-xs font-mono-tabular text-slate-700 dark:text-slate-300">
        <Minus className="w-3 h-3" />
        <span>0.0</span>
      </span>
    );
  };

  return (
    <section
      aria-label={lang === 'lo' ? 'ບັດຄະແນນການປະເມີນຜົນ KPI ຕາມພະແນກ' : 'KPI Evaluation Scorecards'}
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 border-t-2 border-t-[#15966B] dark:border-t-emerald-400 rounded-lg p-5 space-y-5"
    >
      {/* Header & Controls */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-[#0F5C44] to-[#15966B] text-white flex items-center justify-center shrink-0 shadow-xs">
            <Award className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-[15px] font-bold text-[#0B2447] dark:text-white">
              {lang === 'lo'
                ? 'ບັດຄະແນນການປະເມີນ KPI ຕາມພະແນກ (ຈາກຖານຂໍ້ມູນຈິງ)'
                : 'Departmental KPI Evaluation Scorecards (Live DB)'}
            </h3>
            <p className="text-xs font-medium text-slate-600 dark:text-slate-300 mt-0.5">
              {lang === 'lo'
                ? 'ສະແດງອັດຕາຄະແນນ KPI ແບບແຖບເຕີມເຄື່ອນໄຫວ ແລະ ສັນຍານສະຖານະແບບເປັ່ງແສງ (ເປົ້າໝາຍ 80%)'
                : 'Animated percentage fill bars and glowing status indicators against the 80% institutional benchmark'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div
            role="group"
            aria-label={lang === 'lo' ? 'ຕົວກອງສະຖານະ KPI' : 'KPI scope filter'}
            className="inline-flex rounded-md border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800/80 p-0.5 text-xs"
          >
            <button
              type="button"
              onClick={() => setFinalApprovedOnly(false)}
              className={`px-2.5 py-1 rounded font-semibold transition-colors ${
                !finalApprovedOnly
                  ? 'bg-[#0755AD] text-white'
                  : 'text-slate-700 dark:text-slate-200 hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              {lang === 'lo' ? 'ທັງໝົດທີ່ສົ່ງປະເມີນ' : 'All Active'}
            </button>
            <button
              type="button"
              onClick={() => setFinalApprovedOnly(true)}
              className={`px-2.5 py-1 rounded font-semibold transition-colors ${
                finalApprovedOnly
                  ? 'bg-[#0D7A56] text-white'
                  : 'text-slate-700 dark:text-slate-200 hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              {lang === 'lo' ? 'ອະນຸມັດສົມບູນ' : 'Final Approved'}
            </button>
          </div>

          <button
            type="button"
            onClick={() => setAnimGeneration((g) => g + 1)}
            title={lang === 'lo' ? 'ຫຼິ້ນພາບເຄື່ອນໄຫວຄືນໃໝ່' : 'Replay fill animations'}
            aria-label={lang === 'lo' ? 'ຫຼິ້ນພາບເຄື່ອນໄຫວຄືນໃໝ່' : 'Replay fill animations'}
            className="h-8 w-8 inline-flex items-center justify-center rounded-md border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
          >
            <RotateCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {data.scorecards.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center space-y-2">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
            <span className="kpi-status-orb kpi-glow-slate" aria-hidden="true" />
            <span>{lang === 'lo' ? 'ຍັງບໍ່ມີຜົນການປະເມີນຜົນງານ' : 'No KPI Evaluations Recorded'}</span>
          </div>
          <p className="text-xs font-medium text-slate-600 dark:text-slate-300 max-w-md mx-auto">
            {lang === 'lo'
              ? 'ເມື່ອມີການບັນທຶກ ຫຼື ອະນຸມັດການປະເມີນຜົນງານໃນໂມດູນບຸກຄະລາກອນ, ບັດຄະແນນພ້ອມແຖບເຕີມ ແລະ ສະຖານະຈະອັບເດດອັດຕະໂນມັດ.'
              : 'Submit or approve KPI evaluations in the HRM KPI module to populate live departmental scorecards.'}
          </p>
        </div>
      ) : (
        <div key={replayKey} className="space-y-5">
          {/* Organization-wide KPI Evaluation Scorecard Summary Strip */}
          <div className={`rounded-lg border p-4 space-y-3 ${overallVisual.cardSurface}`}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  {lang === 'lo' ? 'ຄະແນນສະເລ່ຍລວມທົ່ວອົງກອນ (ຮອບຫຼ້າສຸດ)' : 'Organization Overall KPI Score (Latest Cycle)'}
                </div>
                <div className="flex flex-wrap items-center gap-3 text-xs font-medium text-slate-700 dark:text-slate-300 font-mono-tabular">
                  {data.summary.latestCycleLabel && <span>{data.summary.latestCycleLabel}</span>}
                  <span>·</span>
                  <span>
                    {data.summary.totalEvaluations} {lang === 'lo' ? 'ລາຍການປະເມີນ' : 'evaluations'}
                  </span>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#0D7A56] dark:text-emerald-300" />
                    {data.summary.approvedCount} ({data.summary.approvedRatePct}%) {lang === 'lo' ? 'ອະນຸມັດແລ້ວ' : 'approved'}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-4">
                <div className="inline-flex items-center gap-2">
                  <span className={`kpi-status-orb ${overallVisual.orbClass}`} aria-hidden="true" />
                  <span className={`text-xs font-bold ${overallVisual.textClass}`}>
                    {lang === 'lo' ? overallVisual.labelLo : overallVisual.labelEn}
                  </span>
                </div>
                <div className="flex items-baseline gap-2">
                  <span className={`text-2xl font-bold font-mono-tabular ${overallVisual.textClass}`}>
                    {data.summary.overallScore !== null ? `${data.summary.overallScore.toFixed(1)}%` : '—'}
                  </span>
                  {renderDelta(data.summary.delta)}
                </div>
              </div>
            </div>

            {/* Animated Percentage Fill Track with 80% Target Marker */}
            <div className="space-y-1.5">
              <div
                role="progressbar"
                aria-label={lang === 'lo' ? 'ຄະແນນ KPI ລວມ' : 'Overall KPI Score'}
                aria-valuenow={data.summary.fillPercent}
                aria-valuemin={0}
                aria-valuemax={100}
                className="relative h-3.5 w-full rounded-full bg-slate-200/90 dark:bg-slate-800 overflow-hidden"
              >
                <div
                  className={`kpi-fill-bar relative h-full rounded-full overflow-hidden ${overallVisual.barGradient}`}
                  style={
                    {
                      width: `${data.summary.fillPercent}%`,
                      '--kpi-delay': '40ms'
                    } as React.CSSProperties
                  }
                >
                  <span className="kpi-fill-sheen" aria-hidden="true" />
                </div>
                <div
                  aria-hidden="true"
                  title={lang === 'lo' ? 'ເກນເປົ້າໝາຍ 80%' : '80% Target Benchmark'}
                  className="absolute top-0 bottom-0 w-0.5 bg-slate-900/55 dark:bg-white/70"
                  style={{ left: '80%' }}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                <div className="flex flex-wrap items-center gap-3 font-mono-tabular">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#0D7A56]" />
                    {lang === 'lo' ? 'ດີເລີດ' : 'Excellent'}: <strong className="text-slate-900 dark:text-white">{data.summary.excellentCount}</strong>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#0755AD]" />
                    {lang === 'lo' ? 'ຕາມເປົ້າໝາຍ' : 'On Target'}: <strong className="text-slate-900 dark:text-white">{data.summary.onTargetCount}</strong>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#D97706]" />
                    {lang === 'lo' ? 'ຕ້ອງຕິດຕາມ' : 'Attention'}: <strong className="text-slate-900 dark:text-white">{data.summary.attentionCount}</strong>
                  </span>
                </div>
                <span className="font-mono-tabular text-slate-700 dark:text-slate-200">
                  {lang === 'lo' ? 'ເສັ້ນເປົ້າໝາຍ: 80%' : 'Benchmark line: 80%'}
                </span>
              </div>
            </div>
          </div>

          {/* Per-Department Animated KPI Scorecards Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {data.scorecards.map((card, idx) => {
              const visual = STATUS_VISUALS[card.status];
              return (
                <article
                  key={card.departmentId}
                  className={`rounded-lg border p-4 space-y-3 transition-colors hover:border-slate-300 dark:hover:border-slate-600 ${visual.cardSurface}`}
                >
                  {/* Card Top Row: Department Emblem + Glowing Status Indicator */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${visual.iconBox}`}
                      >
                        <Building2 className="w-4 h-4" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[#0B2447] dark:text-white truncate">
                          {card.code}
                        </div>
                        <div className="text-xs font-medium text-slate-700 dark:text-slate-300 truncate">
                          {card.name}
                        </div>
                      </div>
                    </div>

                    <div className="inline-flex items-center gap-2 shrink-0 pt-0.5">
                      <span className={`kpi-status-orb ${visual.orbClass}`} aria-hidden="true" />
                      <span className={`text-xs font-bold whitespace-nowrap ${visual.textClass}`}>
                        {lang === 'lo' ? visual.labelLo.split(' ')[0] : visual.labelEn.split(' (')[0]}
                      </span>
                    </div>
                  </div>

                  {/* Numeric Score + QoQ Delta */}
                  <div className="flex items-baseline justify-between gap-2">
                    <div className="flex items-baseline gap-2">
                      <span className={`text-2xl font-bold font-mono-tabular ${visual.textClass}`}>
                        {card.latestScore !== null ? `${card.latestScore.toFixed(1)}%` : '—'}
                      </span>
                      {card.avgScore !== null && card.avgScore !== card.latestScore && (
                        <span className="text-xs font-medium text-slate-700 dark:text-slate-300 font-mono-tabular">
                          {lang === 'lo' ? 'ສະເລ່ຍ' : 'avg'} {card.avgScore.toFixed(1)}%
                        </span>
                      )}
                    </div>
                    {renderDelta(card.delta)}
                  </div>

                  {/* Smooth Animated Percentage Fill Bar */}
                  <div className="space-y-1">
                    <div
                      role="progressbar"
                      aria-label={`${card.code} KPI score`}
                      aria-valuenow={card.fillPercent}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      className="relative h-2.5 w-full rounded-full bg-slate-200/90 dark:bg-slate-800 overflow-hidden"
                    >
                      <div
                        className={`kpi-fill-bar relative h-full rounded-full overflow-hidden ${visual.barGradient}`}
                        style={
                          {
                            width: `${card.fillPercent}%`,
                            '--kpi-delay': `${Math.min(idx * 75 + 90, 600)}ms`
                          } as React.CSSProperties
                        }
                      >
                        <span className="kpi-fill-sheen" aria-hidden="true" />
                      </div>
                      <div
                        aria-hidden="true"
                        className="absolute top-0 bottom-0 w-px bg-slate-900/50 dark:bg-white/65"
                        style={{ left: '80%' }}
                      />
                    </div>
                  </div>

                  {/* Unboxed Footer Metadata */}
                  <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 font-mono-tabular pt-0.5">
                    <span>
                      {card.evalCount} {lang === 'lo' ? 'ລາຍການ' : 'evals'} · {card.approvedCount}/{card.evalCount}{' '}
                      {lang === 'lo' ? 'ອະນຸມັດ' : 'approved'}
                    </span>
                    <span>{card.latestCycleLabel || '—'}</span>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
};
