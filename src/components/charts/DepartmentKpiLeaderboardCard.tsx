import React from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Award,
  Building2,
  Download,
  Layers,
  Minus,
  RotateCcw,
  Trophy
} from 'lucide-react';
import { exportRowsToCsv } from '../../services/firestoreService';
import {
  buildDepartmentalKpiLeaderboard,
  type KpiLeaderboardQuarterFilter,
  type KpiLeaderboardSortKey,
  type KpiLeaderboardTier
} from '../../utils/kpiLeaderboard';
import type {
  EmployeeRecord,
  KpiEvaluationRecord,
  LanguageCode,
  OfficeRecord,
  OrganizationalUnit
} from '../../types/enterprise';

function getTierMeta(tier: KpiLeaderboardTier, lang: LanguageCode): {
  label: string;
  textClass: string;
  barColor: string;
} {
  const isLo = lang === 'lo';
  switch (tier) {
    case 'TOP_PERFORMER':
      return {
        label: isLo ? 'ອັນດັບ 1 ດີເດັ່ນ' : 'Top Performer',
        textClass: 'text-[#0755AD] dark:text-sky-300',
        barColor: '#0755AD'
      };
    case 'EXCELLENT':
      return {
        label: isLo ? 'ດີເລີດ (≥85)' : 'Excellent (≥85)',
        textClass: 'text-[#15966B] dark:text-emerald-400',
        barColor: '#15966B'
      };
    case 'ON_TARGET':
      return {
        label: isLo ? 'ຕາມເປົ້າໝາຍ (75–84)' : 'On Target (75–84)',
        textClass: 'text-teal-700 dark:text-teal-300',
        barColor: '#0D9488'
      };
    case 'NEEDS_ATTENTION':
      return {
        label: isLo ? 'ຄວນຕິດຕາມ (60–74)' : 'Needs Attention (60–74)',
        textClass: 'text-amber-700 dark:text-amber-300',
        barColor: '#D97706'
      };
    case 'CRITICAL':
      return {
        label: isLo ? 'ຕ່ຳກວ່າເກນ (<60)' : 'Below Target (<60)',
        textClass: 'text-[#C52828] dark:text-rose-400',
        barColor: '#C52828'
      };
    default:
      return {
        label: isLo ? 'ຍັງບໍ່ມີຜົນປະເມີນ' : 'Unrated',
        textClass: 'text-slate-500 dark:text-slate-400',
        barColor: '#94A3B8'
      };
  }
}

export const DepartmentKpiLeaderboardCard: React.FC<{
  lang: LanguageCode;
  units: OrganizationalUnit[];
  offices?: OfficeRecord[];
  employees: EmployeeRecord[];
  kpiEvaluations: KpiEvaluationRecord[];
  selectedDepartment: string;
}> = ({ lang, units, offices = [], employees, kpiEvaluations, selectedDepartment }) => {
  const isLo = lang === 'lo';
  const [selectedOffice, setSelectedOffice] = React.useState<string>('ALL');
  const [selectedSubsidiary, setSelectedSubsidiary] = React.useState<string>('ALL');
  const [selectedYear, setSelectedYear] = React.useState<string>('ALL');
  const [selectedQuarter, setSelectedQuarter] = React.useState<KpiLeaderboardQuarterFilter>('ALL');
  const [selectedCycle, setSelectedCycle] = React.useState<string>('LATEST');
  const [sortBy, setSortBy] = React.useState<KpiLeaderboardSortKey>('RANK');
  const [finalApprovedOnly, setFinalApprovedOnly] = React.useState<boolean>(false);

  const leaderboard = React.useMemo(
    () =>
      buildDepartmentalKpiLeaderboard({
        units,
        offices,
        employees,
        kpiEvaluations,
        selectedDepartment,
        selectedOffice,
        selectedSubsidiary,
        selectedYear,
        selectedQuarter,
        selectedCycle,
        finalApprovedOnly,
        sortBy,
        lang
      }),
    [
      units,
      offices,
      employees,
      kpiEvaluations,
      selectedDepartment,
      selectedOffice,
      selectedSubsidiary,
      selectedYear,
      selectedQuarter,
      selectedCycle,
      finalApprovedOnly,
      sortBy,
      lang
    ]
  );

  const hasAdvancedFilters =
    leaderboard.activeOffice !== 'ALL' ||
    leaderboard.activeSubsidiary !== 'ALL' ||
    leaderboard.activeYear !== 'ALL' ||
    leaderboard.activeQuarter !== 'ALL' ||
    leaderboard.activeCycle !== 'LATEST' ||
    finalApprovedOnly ||
    sortBy !== 'RANK';

  const handleResetFilters = () => {
    setSelectedOffice('ALL');
    setSelectedSubsidiary('ALL');
    setSelectedYear('ALL');
    setSelectedQuarter('ALL');
    setSelectedCycle('LATEST');
    setFinalApprovedOnly(false);
    setSortBy('RANK');
  };

  const handleQuarterSelect = (q: KpiLeaderboardQuarterFilter) => {
    setSelectedQuarter(q);
    // Reset explicit cycle so the chosen quarter takes effect immediately
    if (selectedCycle !== 'ALL_AVG') {
      setSelectedCycle('LATEST');
    }
  };

  const handleYearChange = (yr: string) => {
    setSelectedYear(yr);
    if (selectedCycle !== 'ALL_AVG') {
      setSelectedCycle('LATEST');
    }
  };

  const handleExportCsv = () => {
    const scopeSlug = [
      leaderboard.activeOffice !== 'ALL' ? leaderboard.activeOffice.toLowerCase() : null,
      leaderboard.activeSubsidiary !== 'ALL' ? leaderboard.activeSubsidiary.toLowerCase() : null,
      leaderboard.activeQuarter !== 'ALL' ? leaderboard.activeQuarter.toLowerCase() : null,
      leaderboard.activeCycle.toLowerCase().replace(/\s+/g, '-')
    ]
      .filter(Boolean)
      .join('-');

    exportRowsToCsv(
      `lhse-kpi-leaderboard-${scopeSlug}.csv`,
      [
        'Rank',
        'RankChange',
        'DivisionCode',
        'DivisionName',
        'BranchOfficeCode',
        'BranchOffice',
        'SubsidiaryCode',
        'SubsidiaryEntity',
        'KpiScore',
        'PriorScore',
        'Delta',
        'VsOrgAvg',
        'Evaluations',
        'Approved',
        'ApprovedRatePct',
        'ActiveStaff',
        'CoveragePct',
        'Cycle',
        'Standing'
      ],
      leaderboard.rows.map((r) => [
        r.rank ?? '—',
        r.rankChange === null ? '—' : r.rankChange > 0 ? `+${r.rankChange}` : r.rankChange,
        r.departmentCode,
        r.departmentName,
        r.officeCode,
        r.officeName,
        r.subsidiaryCode,
        r.subsidiaryName,
        r.score !== null ? r.score.toFixed(1) : '—',
        r.previousScore !== null ? r.previousScore.toFixed(1) : '—',
        r.delta !== null ? (r.delta > 0 ? `+${r.delta.toFixed(1)}` : r.delta.toFixed(1)) : '—',
        r.vsOrgAvg !== null ? (r.vsOrgAvg > 0 ? `+${r.vsOrgAvg.toFixed(1)}` : r.vsOrgAvg.toFixed(1)) : '—',
        r.evalCount,
        r.approvedCount,
        `${r.approvedRatePct.toFixed(1)}%`,
        r.activeHeadcount,
        `${r.coveragePct.toFixed(1)}%`,
        r.latestCycleLabel || '—',
        getTierMeta(r.tier, lang).label
      ])
    );
  };

  const activeOfficeOption = leaderboard.officeOptions.find(
    (o) => o.officeId === leaderboard.activeOffice
  );
  const activeSubsidiaryOption = leaderboard.subsidiaryOptions.find(
    (s) => s.subsidiaryId === leaderboard.activeSubsidiary
  );

  return (
    <section
      aria-label={isLo ? 'ຕາຕະລາງຈັດອັນດັບຜົນງານ KPI ຕາມພະແນກ' : 'Departmental KPI Performance Ranking Leaderboard'}
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden"
    >
      {/* Header Row */}
      <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-amber-500/15 dark:bg-amber-400/15 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0 mt-0.5">
            <Trophy className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-[#0B2447] dark:text-slate-100 leading-snug">
              {isLo
                ? 'ຕາຕະລາງຈັດອັນດັບຜົນງານ KPI ຕາມພະແນກ'
                : 'Departmental KPI Performance Ranking Leaderboard'}
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              {leaderboard.activeCycleDisplay}
              {activeOfficeOption ? ` · ${activeOfficeOption.officeCode}` : ''}
              {activeSubsidiaryOption ? ` · ${activeSubsidiaryOption.subsidiaryName}` : ''}
              {' · '}
              {isLo
                ? `ປະເມີນແລ້ວ ${leaderboard.summary.ratedDivisionCount}/${leaderboard.summary.totalDivisionCount} ໜ່ວຍງານ`
                : `${leaderboard.summary.ratedDivisionCount}/${leaderboard.summary.totalDivisionCount} divisions rated`}
            </p>
          </div>
        </div>

        {/* Primary Right Actions */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Final Approved Filter Toggle */}
          <button
            type="button"
            onClick={() => setFinalApprovedOnly((v) => !v)}
            className={`h-8 px-2.5 text-xs font-semibold rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              finalApprovedOnly
                ? 'border-[#15966B]/60 dark:border-emerald-500/60 bg-emerald-50/80 dark:bg-emerald-950/50 text-[#15966B] dark:text-emerald-300'
                : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            {finalApprovedOnly
              ? isLo
                ? 'ສະເພາະອະນຸມັດສຸດທ້າຍ'
                : 'Approved Only'
              : isLo
              ? 'ທຸກສະຖານະ'
              : 'All Statuses'}
          </button>

          {hasAdvancedFilters && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="h-8 px-2.5 inline-flex items-center gap-1.5 text-xs font-semibold rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5 text-slate-500" />
              <span>{isLo ? 'ລ້າງຕົວກັ່ນຕອງ' : 'Reset'}</span>
            </button>
          )}

          {/* CSV Export */}
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={leaderboard.rows.length === 0}
            className="h-8 px-2.5 inline-flex items-center gap-1.5 text-xs font-semibold rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-[#0755AD] dark:text-sky-400" />
            <span>CSV</span>
          </button>
        </div>
      </div>

      {/* Advanced Filter & Sort Bar (Branch Office · Subsidiary · Year/Quarter · Cycle · Sort) */}
      <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900/60 flex flex-wrap items-center justify-between gap-3">
        {/* Left: Organizational Scope Filters (Branch Office & Subsidiary) */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Branch Office Filter */}
          <div className="inline-flex items-center gap-1.5">
            <Building2 className="w-3.5 h-3.5 text-[#0755AD] dark:text-sky-400 shrink-0" aria-hidden="true" />
            <select
              aria-label={isLo ? 'ກັ່ນຕອງຕາມສາຂາ / ສຳນັກງານ' : 'Filter by branch office'}
              value={leaderboard.activeOffice}
              onChange={(e) => setSelectedOffice(e.target.value)}
              className="h-8 px-2.5 text-xs font-medium rounded-md bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-slate-800 dark:text-slate-100 max-w-[230px] truncate cursor-pointer"
            >
              <option value="ALL">
                {isLo ? 'ທຸກສຳນັກງານ / ສາຂາ' : 'All Branch Offices'}
              </option>
              {leaderboard.officeOptions.map((off) => (
                <option key={off.officeId} value={off.officeId}>
                  {off.officeCode} · {off.officeName} ({off.divisionCount})
                </option>
              ))}
            </select>
          </div>

          {/* Subsidiary / Entity Filter */}
          <div className="inline-flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-[#0755AD] dark:text-sky-400 shrink-0" aria-hidden="true" />
            <select
              aria-label={isLo ? 'ກັ່ນຕອງຕາມບໍລິສັດລູກ / ກຸ່ມໜ່ວຍງານ' : 'Filter by subsidiary or entity'}
              value={leaderboard.activeSubsidiary}
              onChange={(e) => setSelectedSubsidiary(e.target.value)}
              className="h-8 px-2.5 text-xs font-medium rounded-md bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-slate-800 dark:text-slate-100 max-w-[240px] truncate cursor-pointer"
            >
              <option value="ALL">
                {isLo ? 'ທຸກກຸ່ມໜ່ວຍງານ / ບໍລິສັດລູກ' : 'All Entities & Subsidiaries'}
              </option>
              {leaderboard.subsidiaryOptions.map((sub) => (
                <option key={sub.subsidiaryId} value={sub.subsidiaryId}>
                  {sub.subsidiaryName} ({sub.divisionCount})
                </option>
              ))}
            </select>
          </div>

          {/* Fiscal Year Filter */}
          {leaderboard.availableYears.length > 0 && (
            <select
              aria-label={isLo ? 'ກັ່ນຕອງຕາມປີງົບປະມານ' : 'Filter by fiscal year'}
              value={leaderboard.activeYear}
              onChange={(e) => handleYearChange(e.target.value)}
              className="h-8 px-2 text-xs font-mono-tabular font-semibold rounded-md bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-slate-800 dark:text-slate-100 cursor-pointer"
            >
              <option value="ALL">{isLo ? 'ທຸກປີ' : 'All Years'}</option>
              {leaderboard.availableYears.map((yr) => (
                <option key={yr} value={String(yr)}>
                  {isLo ? `ປີ ${yr}` : `FY ${yr}`}
                </option>
              ))}
            </select>
          )}

          {/* Quarter Quick-Filter Buttons (All | Q1 | Q2 | Q3 | Q4) */}
          <div
            role="group"
            aria-label={isLo ? 'ກັ່ນຕອງຕາມໄຕມາດ' : 'Filter by quarter'}
            className="inline-flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 rounded-md border border-slate-200/80 dark:border-slate-700"
          >
            {(['ALL', 'Q1', 'Q2', 'Q3', 'Q4'] as KpiLeaderboardQuarterFilter[]).map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => handleQuarterSelect(q)}
                className={`px-2 py-1 text-xs font-mono-tabular font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  leaderboard.activeQuarter === q
                    ? 'bg-white dark:bg-slate-900 text-[#0755AD] dark:text-sky-300 font-semibold shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {q === 'ALL' ? (isLo ? 'ທຸກໄຕມາດ' : 'All Q') : q}
              </button>
            ))}
          </div>

          {/* Exact Cycle Select */}
          <select
            aria-label={isLo ? 'ເລືອກຮອບປະເມີນ KPI' : 'Select KPI evaluation cycle'}
            value={leaderboard.activeCycle}
            onChange={(e) => setSelectedCycle(e.target.value)}
            className="h-8 px-2.5 text-xs font-semibold rounded-md bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-slate-800 dark:text-slate-100 cursor-pointer"
          >
            <option value="LATEST">{isLo ? 'ຮອບຫຼ້າສຸດ' : 'Latest Cycle'}</option>
            <option value="ALL_AVG">{isLo ? 'ສະເລ່ຍທຸກຮອບ' : 'All-Time Avg'}</option>
            {leaderboard.availableCycles.map((cycle) => (
              <option key={cycle} value={cycle}>
                {cycle}
              </option>
            ))}
          </select>
        </div>

        {/* Right: Sort Mode Segmented Control */}
        <div
          role="group"
          aria-label={isLo ? 'ຈັດລຽງຕາມ' : 'Sort leaderboard by'}
          className="inline-flex flex-wrap items-center p-0.5 bg-slate-100 dark:bg-slate-800 rounded-md border border-slate-200/80 dark:border-slate-700"
        >
          {(
            [
              { id: 'RANK', lo: 'ຄະແນນສູງສຸດ', en: 'Top Score' },
              { id: 'IMPROVEMENT', lo: 'ພັດທະນາດີສຸດ', en: 'Most Improved' },
              { id: 'COVERAGE', lo: 'ຄວາມຄອບຄຸມ', en: 'Coverage' },
              { id: 'OFFICE', lo: 'ສາຂາ', en: 'Branch Office' },
              { id: 'SUBSIDIARY', lo: 'ບໍລິສັດລູກ', en: 'Subsidiary' }
            ] as Array<{ id: KpiLeaderboardSortKey; lo: string; en: string }>
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setSortBy(opt.id)}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                sortBy === opt.id
                  ? 'bg-white dark:bg-slate-900 text-[#0755AD] dark:text-sky-300 font-semibold shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {isLo ? opt.lo : opt.en}
            </button>
          ))}
        </div>
      </div>

      {/* Inline 4-Metric Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200/80 dark:divide-slate-800 bg-slate-50/60 dark:bg-slate-800/30 border-b border-slate-200 dark:border-slate-800">
        <div className="px-5 py-3">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {isLo ? 'ພະແນກອັນດັບ 1' : '#1 Top Division'}
          </div>
          <div className="mt-0.5 flex items-baseline gap-2 font-mono-tabular">
            <span className="text-lg font-bold text-[#0755AD] dark:text-sky-300">
              {leaderboard.summary.topDivisionCode || '—'}
            </span>
            {leaderboard.summary.topDivisionScore !== null && (
              <span className="text-xs font-semibold text-[#15966B] dark:text-emerald-400">
                {leaderboard.summary.topDivisionScore.toFixed(1)} / 100
              </span>
            )}
          </div>
        </div>

        <div className="px-5 py-3">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {isLo ? 'ພະແນກພັດທະນາສູງສຸດ' : 'Most Improved Division'}
          </div>
          <div className="mt-0.5 flex items-baseline gap-2 font-mono-tabular">
            <span className="text-lg font-bold text-slate-900 dark:text-slate-100">
              {leaderboard.summary.mostImprovedCode || '—'}
            </span>
            {leaderboard.summary.mostImprovedDelta !== null && (
              <span className="text-xs font-semibold text-[#15966B] dark:text-emerald-400">
                +{leaderboard.summary.mostImprovedDelta.toFixed(1)} pts
              </span>
            )}
          </div>
        </div>

        <div className="px-5 py-3">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {isLo ? 'ຄ່າສະເລ່ຍຂອບເຂດ & ຜ່ານເກນ' : 'Scope Avg · Meeting Target'}
          </div>
          <div className="mt-0.5 flex items-baseline gap-2 font-mono-tabular">
            <span className="text-lg font-bold text-slate-900 dark:text-slate-100">
              {leaderboard.summary.orgAverageScore !== null
                ? leaderboard.summary.orgAverageScore.toFixed(1)
                : '—'}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {leaderboard.summary.aboveTargetCount}/{leaderboard.summary.ratedDivisionCount}{' '}
              {isLo ? '≥75 ຄະແນນ' : '≥75 pts'}
            </span>
          </div>
        </div>

        <div className="px-5 py-3">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {isLo ? 'ອັດຕາອະນຸມັດຜົນປະເມີນ' : 'Final Approval Rate'}
          </div>
          <div className="mt-0.5 flex items-baseline gap-2 font-mono-tabular">
            <span className="text-lg font-bold text-slate-900 dark:text-slate-100">
              {leaderboard.summary.totalEvaluations > 0
                ? `${leaderboard.summary.overallApprovalRatePct.toFixed(1)}%`
                : '—'}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {leaderboard.summary.approvedEvaluations}/{leaderboard.summary.totalEvaluations}{' '}
              {isLo ? 'ລາຍການ' : 'evals'}
            </span>
          </div>
        </div>
      </div>

      {/* Top 3 Performing Divisions Hairline Spotlight Strip (Zero Nested Cards) */}
      {leaderboard.topThree.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-200 dark:divide-slate-800 border-b border-slate-200 dark:border-slate-800">
          {leaderboard.topThree.map((item) => {
            const tierMeta = getTierMeta(item.tier, lang);
            const medalTone =
              item.rank === 1
                ? 'text-amber-600 dark:text-amber-400'
                : item.rank === 2
                ? 'text-slate-500 dark:text-slate-300'
                : 'text-orange-700 dark:text-orange-400';
            return (
              <div
                key={item.departmentCode}
                className={`px-5 py-3.5 ${
                  item.rank === 1 ? 'bg-sky-50/40 dark:bg-sky-950/20' : 'bg-white dark:bg-slate-900'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className={`inline-flex items-center gap-1.5 font-mono-tabular font-bold ${medalTone}`}>
                    <Award className="w-3.5 h-3.5" />
                    <span>
                      #{item.rank} · {item.departmentCode}
                    </span>
                  </span>
                  <span className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400">
                    {item.officeCode} · {item.latestCycleLabel || '—'}
                  </span>
                </div>
                <div className="mt-1 text-xs font-medium text-slate-700 dark:text-slate-300 truncate">
                  {item.departmentName}
                </div>
                <div className="mt-2 flex items-baseline justify-between gap-2 font-mono-tabular">
                  <div className="flex items-baseline gap-1.5">
                    <span className="text-xl font-bold text-[#0B2447] dark:text-slate-100">
                      {item.score?.toFixed(1)}
                    </span>
                    <span className="text-[11px] text-slate-400">/100</span>
                  </div>
                  <div className="flex items-center gap-2 text-[11px]">
                    {item.delta !== null && (
                      <span
                        className={`font-semibold ${
                          item.delta > 0
                            ? 'text-[#15966B] dark:text-emerald-400'
                            : item.delta < 0
                            ? 'text-[#C52828] dark:text-rose-400'
                            : 'text-slate-500'
                        }`}
                      >
                        {item.delta > 0 ? `+${item.delta.toFixed(1)}` : item.delta.toFixed(1)}
                      </span>
                    )}
                    <span className={`font-semibold ${tierMeta.textClass}`}>{tierMeta.label}</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Full High-Density Division Ranking Table */}
      <div className="overflow-x-auto">
        {leaderboard.rows.length === 0 ? (
          <div className="py-12 px-5 text-center space-y-2">
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {isLo
                ? 'ບໍ່ພົບຂໍ້ມູນການປະເມີນ KPI ຕາມເງື່ອນໄຂການກັ່ນຕອງທີ່ເລືອກ'
                : 'No departmental KPI evaluations match the selected branch office, subsidiary, or quarter filters.'}
            </p>
            {hasAdvancedFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="text-xs font-semibold text-[#0755AD] dark:text-sky-300 hover:underline cursor-pointer"
              >
                {isLo ? 'ລ້າງຕົວກັ່ນຕອງທັງໝົດ' : 'Clear all filters'}
              </button>
            )}
          </div>
        ) : (
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
                <th className="px-4 py-2.5 font-semibold w-20">{isLo ? 'ອັນດັບ' : 'Rank'}</th>
                <th className="px-4 py-2.5 font-semibold">{isLo ? 'ພະແນກ / ໜ່ວຍງານ' : 'Division'}</th>
                <th className="px-4 py-2.5 font-semibold">{isLo ? 'ສາຂາ / ກຸ່ມໜ່ວຍງານ' : 'Office / Entity'}</th>
                <th className="px-4 py-2.5 font-semibold">{isLo ? 'ຄະແນນ KPI' : 'KPI Score'}</th>
                <th className="px-4 py-2.5 font-semibold text-right">{isLo ? 'ທຽບຮອບກ່ອນ' : 'QoQ Delta'}</th>
                <th className="px-4 py-2.5 font-semibold text-right">{isLo ? 'ທຽບສະເລ່ຍ' : 'vs Avg'}</th>
                <th className="px-4 py-2.5 font-semibold text-right">{isLo ? 'ຄວາມຄອບຄຸມ' : 'Coverage'}</th>
                <th className="px-4 py-2.5 font-semibold text-right">{isLo ? 'ອະນຸມັດ' : 'Approved'}</th>
                <th className="px-4 py-2.5 font-semibold text-right">{isLo ? 'ລະດັບຜົນງານ' : 'Standing'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {leaderboard.rows.map((row) => {
                const tierMeta = getTierMeta(row.tier, lang);
                const barWidth = row.score !== null ? Math.min(100, Math.max(0, row.score)) : 0;
                return (
                  <tr
                    key={row.departmentCode}
                    className={`transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/40 ${
                      row.rank === 1 ? 'bg-sky-50/25 dark:bg-sky-950/15' : ''
                    }`}
                  >
                    {/* Rank + Movement */}
                    <td className="px-4 py-2.5 font-mono-tabular whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`font-bold ${
                            row.rank === 1
                              ? 'text-amber-600 dark:text-amber-400'
                              : row.rank === 2 || row.rank === 3
                              ? 'text-[#0755AD] dark:text-sky-400'
                              : 'text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          {row.rank !== null ? `#${row.rank}` : '—'}
                        </span>
                        {row.rankChange !== null && row.rankChange !== 0 && (
                          <span
                            title={
                              isLo
                                ? `ປ່ຽນແປງອັນດັບ ${row.rankChange > 0 ? `+${row.rankChange}` : row.rankChange}`
                                : `Rank change ${row.rankChange > 0 ? `+${row.rankChange}` : row.rankChange}`
                            }
                            className={`inline-flex items-center text-[10px] font-semibold ${
                              row.rankChange > 0
                                ? 'text-[#15966B] dark:text-emerald-400'
                                : 'text-[#C52828] dark:text-rose-400'
                            }`}
                          >
                            {row.rankChange > 0 ? (
                              <ArrowUpRight className="w-3 h-3" />
                            ) : (
                              <ArrowDownRight className="w-3 h-3" />
                            )}
                            {Math.abs(row.rankChange)}
                          </span>
                        )}
                      </div>
                    </td>

                    {/* Division */}
                    <td className="px-4 py-2.5 max-w-[240px]">
                      <div className="flex items-baseline gap-2 min-w-0">
                        <span className="font-mono-tabular font-bold text-[#0755AD] dark:text-sky-400 shrink-0">
                          {row.departmentCode}
                        </span>
                        <span className="text-slate-800 dark:text-slate-200 font-medium truncate">
                          {row.departmentName}
                        </span>
                      </div>
                    </td>

                    {/* Branch Office & Subsidiary Entity (Clean Unboxed Metadata) */}
                    <td className="px-4 py-2.5 max-w-[200px] whitespace-nowrap">
                      <div className="text-[11px] text-slate-700 dark:text-slate-300 font-mono-tabular truncate">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {row.officeCode}
                        </span>
                        <span className="mx-1.5 text-slate-400" aria-hidden="true">·</span>
                        <span className="text-slate-500 dark:text-slate-400">
                          {row.subsidiaryCode}
                        </span>
                      </div>
                    </td>

                    {/* KPI Score + Horizontal Benchmark Bar */}
                    <td className="px-4 py-2.5 min-w-[155px]">
                      <div className="flex items-center gap-2.5 font-mono-tabular">
                        <span className="font-bold text-slate-900 dark:text-slate-100 w-10 text-right shrink-0">
                          {row.score !== null ? row.score.toFixed(1) : '—'}
                        </span>
                        <div className="relative flex-1 h-2 rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all duration-300"
                            style={{ width: `${barWidth}%`, backgroundColor: tierMeta.barColor }}
                          />
                          <div
                            aria-hidden="true"
                            className="absolute top-0 bottom-0 w-px bg-slate-500/60 dark:bg-slate-300/60"
                            style={{ left: '75%' }}
                          />
                        </div>
                      </div>
                    </td>

                    {/* QoQ Delta */}
                    <td className="px-4 py-2.5 text-right font-mono-tabular whitespace-nowrap">
                      {row.delta === null ? (
                        <span className="text-slate-400">—</span>
                      ) : row.delta > 0 ? (
                        <span className="text-[#15966B] dark:text-emerald-400 font-semibold">
                          +{row.delta.toFixed(1)}
                        </span>
                      ) : row.delta < 0 ? (
                        <span className="text-[#C52828] dark:text-rose-400 font-semibold">
                          {row.delta.toFixed(1)}
                        </span>
                      ) : (
                        <span className="inline-flex items-center justify-end text-slate-500">
                          <Minus className="w-3 h-3 mr-0.5" />
                          0.0
                        </span>
                      )}
                    </td>

                    {/* vs Scope Average */}
                    <td className="px-4 py-2.5 text-right font-mono-tabular whitespace-nowrap">
                      {row.vsOrgAvg === null ? (
                        <span className="text-slate-400">—</span>
                      ) : (
                        <span
                          className={
                            row.vsOrgAvg >= 0
                              ? 'text-slate-800 dark:text-slate-200 font-semibold'
                              : 'text-slate-500 dark:text-slate-400'
                          }
                        >
                          {row.vsOrgAvg > 0 ? `+${row.vsOrgAvg.toFixed(1)}` : row.vsOrgAvg.toFixed(1)}
                        </span>
                      )}
                    </td>

                    {/* Staff Coverage */}
                    <td className="px-4 py-2.5 text-right font-mono-tabular whitespace-nowrap text-slate-700 dark:text-slate-300">
                      {row.evalCount > 0 ? (
                        <span>
                          {row.coveragePct.toFixed(0)}%{' '}
                          <span className="text-[11px] text-slate-400">
                            ({row.evaluatedStaffCount}/{row.activeHeadcount || row.evaluatedStaffCount})
                          </span>
                        </span>
                      ) : (
                        <span className="text-slate-400">0/{row.activeHeadcount}</span>
                      )}
                    </td>

                    {/* Approved Rate */}
                    <td className="px-4 py-2.5 text-right font-mono-tabular whitespace-nowrap text-slate-700 dark:text-slate-300">
                      {row.evalCount > 0 ? `${row.approvedRatePct.toFixed(0)}%` : '—'}
                    </td>

                    {/* Explicit Text Standing */}
                    <td className={`px-4 py-2.5 text-right font-semibold whitespace-nowrap ${tierMeta.textClass}`}>
                      {tierMeta.label}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Footer Benchmark Note */}
      <div className="px-5 py-2.5 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
        <span>
          {isLo
            ? 'ເສັ້ນຂີດແນວຕັ້ງໃນແຖບຄະແນນ = ເກນມາດຕະຖານ 75 ຄະແນນ · ກັ່ນຕອງຕາມສາຂາ, ບໍລິສັດລູກ ແລະ ໄຕມາດໄດ້ທັນທີ'
            : 'Vertical bar marker indicates 75-point target benchmark · Filter by branch office, subsidiary entity, fiscal year, or quarter'}
        </span>
        <span className="font-mono-tabular">
          {isLo
            ? `ດີເລີດ (≥85): ${leaderboard.summary.excellentCount} ໜ່ວຍງານ`
            : `Excellent (≥85): ${leaderboard.summary.excellentCount} divisions`}
        </span>
      </div>
    </section>
  );
};
