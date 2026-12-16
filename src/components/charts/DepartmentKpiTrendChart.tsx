import React from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import {
  ArrowDownRight,
  ArrowUpRight,
  Download,
  Minus,
  TrendingUp
} from 'lucide-react';
import { Button, EmptyState, Select, StatusBadge } from '../ui';
import { exportRowsToCsv } from '../../services/firestoreService';
import {
  buildDepartmentalKpiTrends,
  type DepartmentKpiSeriesMeta,
  type KpiTrendQuarterPoint
} from '../../utils/kpiTrends';
import type {
  KpiEvaluationRecord,
  LanguageCode,
  OrganizationalUnit
} from '../../types/enterprise';

interface KpiTrendTooltipPayloadEntry {
  payload?: KpiTrendQuarterPoint;
}

const KpiTrendTooltip: React.FC<{
  active?: boolean;
  payload?: KpiTrendTooltipPayloadEntry[];
  series: DepartmentKpiSeriesMeta[];
  showOrgAvg: boolean;
  lang: LanguageCode;
}> = ({ active, payload, series, showOrgAvg, lang }) => {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0]?.payload;
  if (!point) return null;

  const ranked = series
    .map((s) => ({
      meta: s,
      score: point[s.departmentId],
      count: point[`count_${s.departmentId}`]
    }))
    .filter(
      (item): item is { meta: DepartmentKpiSeriesMeta; score: number; count: number } =>
        typeof item.score === 'number'
    )
    .sort((a, b) => b.score - a.score);

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md shadow-lg p-3 text-xs min-w-[240px] space-y-2">
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-1.5">
        <div>
          <div className="font-bold text-[#0B2447] dark:text-slate-100">
            {point.quarterLabel}
          </div>
          <div className="text-xs font-mono-tabular text-slate-700 dark:text-slate-300">
            {point.evalCount}{' '}
            {lang === 'lo' ? 'ການປະເມີນ' : 'evaluations'}
          </div>
        </div>
        {showOrgAvg && point.orgAvg !== null && (
          <div className="text-right font-mono-tabular">
            <div className="text-xs text-slate-700 dark:text-slate-300">
              {lang === 'lo' ? 'ສະເລ່ຍອົງກອນ' : 'Org Avg'}
            </div>
            <div className="font-bold text-[#0B2447] dark:text-slate-100">
              {point.orgAvg} {lang === 'lo' ? 'ຄະແນນ' : 'pts'}
            </div>
          </div>
        )}
      </div>

      {ranked.length === 0 ? (
        <div className="text-slate-700 dark:text-slate-300">
          {lang === 'lo' ? 'ບໍ່ມີຄະແນນໃນຮອບນີ້' : 'No scores recorded in this cycle'}
        </div>
      ) : (
        <div className="space-y-1.5">
          {ranked.map(({ meta, score, count }) => (
            <div key={meta.departmentId} className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="w-3 h-0.5 shrink-0"
                  style={{ backgroundColor: meta.color }}
                />
                <span className="font-medium text-slate-700 dark:text-slate-200 truncate">
                  {meta.code}
                </span>
              </div>
              <div className="font-mono-tabular text-right shrink-0">
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  {score} {lang === 'lo' ? 'ຄະແນນ' : 'pts'}
                </span>
                <span className="text-slate-700 dark:text-slate-300 ml-1.5">
                  ({count})
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export const DepartmentKpiTrendChart: React.FC<{
  lang: LanguageCode;
  units: OrganizationalUnit[];
  kpiEvaluations: KpiEvaluationRecord[];
  selectedDepartment: string;
}> = ({ lang, units, kpiEvaluations, selectedDepartment }) => {
  const [selectedYear, setSelectedYear] = React.useState<number | 'ALL'>('ALL');
  const [finalApprovedOnly, setFinalApprovedOnly] = React.useState<boolean>(false);
  const [showOrgAvg, setShowOrgAvg] = React.useState<boolean>(true);
  const [connectGaps, setConnectGaps] = React.useState<boolean>(true);
  const [hiddenDeptIds, setHiddenDeptIds] = React.useState<string[]>([]);

  const trend = React.useMemo(
    () =>
      buildDepartmentalKpiTrends({
        units,
        kpiEvaluations,
        selectedDepartment,
        selectedYear,
        finalApprovedOnly,
        lang
      }),
    [units, kpiEvaluations, selectedDepartment, selectedYear, finalApprovedOnly, lang]
  );

  const visibleSeries = React.useMemo(
    () => trend.departmentSeries.filter((s) => !hiddenDeptIds.includes(s.departmentId)),
    [trend.departmentSeries, hiddenDeptIds]
  );

  const toggleDepartmentLine = (deptId: string) => {
    setHiddenDeptIds((prev) => {
      if (prev.includes(deptId)) {
        return prev.filter((id) => id !== deptId);
      }
      if (prev.length + 1 >= trend.departmentSeries.length) {
        return prev;
      }
      return [...prev, deptId];
    });
  };

  const yearOptions = React.useMemo(
    () => [
      { value: 'ALL', label: lang === 'lo' ? 'ທຸກປີ (ປະຫວັດລວມ)' : 'All Years (History)' },
      ...trend.availableYears.map((y) => ({
        value: String(y),
        label: lang === 'lo' ? `ປີ ${y}` : `FY ${y}`
      }))
    ],
    [trend.availableYears, lang]
  );

  const handleExportCsv = () => {
    const headers = [
      'DepartmentCode',
      'DepartmentName',
      ...trend.points.map((p) => p.quarterKey),
      'Evaluations',
      'LatestScore',
      'QoQDelta',
      'HistoricalAvg'
    ];

    const rows = trend.departmentSeries.map((s) => [
      s.code,
      s.name,
      ...trend.points.map((p) => (typeof p[s.departmentId] === 'number' ? p[s.departmentId] : '')),
      s.evalCount,
      s.latestScore ?? '',
      s.delta ?? '',
      s.avgScore ?? ''
    ]);

    exportRowsToCsv('lhse-departmental-kpi-quarterly-trends.csv', headers, rows);
  };

  const hasChartableData =
    trend.points.length > 0 && trend.departmentSeries.length > 0;

  return (
    <section
      aria-label={
        lang === 'lo'
          ? 'ແນວໂນ້ມຄະແນນ KPI ຕາມໄຕມາດແຍກຕາມພະແນກ'
          : 'Historical Quarterly KPI Trend by Department'
      }
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 border-t-2 border-t-[#4F46E5] dark:border-t-indigo-400 rounded-lg p-5 space-y-4"
    >
      {/* Header & Controls */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-[#4F46E5] dark:text-indigo-400 shrink-0" />
            <h3 className="text-sm font-semibold text-[#0B2447] dark:text-slate-100">
              {lang === 'lo'
                ? 'ແນວໂນ້ມຄະແນນ KPI ຕາມໄຕມາດ (ແຍກຕາມພະແນກ)'
                : 'Historical Quarterly KPI Performance Trends'}
            </h3>
          </div>
          <p className="text-xs text-slate-700 dark:text-slate-300 font-mono-tabular flex flex-wrap items-center gap-2">
            <span>
              {lang === 'lo'
                ? 'ຄຳນວນຈາກຄະແນນ KPI ຖ່ວງນ້ຳໜັກຕາມຮອບປະເມີນຈິງ'
                : 'Weighted KPI averages across quarterly evaluation cycles'}
            </span>
            {trend.summary.quarterCount > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  {trend.summary.quarterCount}{' '}
                  {lang === 'lo' ? 'ໄຕມາດ' : 'quarters'}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {trend.summary.totalEvaluations}{' '}
                  {lang === 'lo' ? 'ລາຍການ' : 'evaluations'}
                </span>
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="w-40">
            <Select
              aria-label={lang === 'lo' ? 'ເລືອກປີ KPI' : 'Select KPI Year'}
              value={String(selectedYear)}
              onChange={(e) => {
                const v = e.target.value;
                setSelectedYear(v === 'ALL' ? 'ALL' : Number(v));
              }}
              options={yearOptions}
            />
          </div>

          <div
            role="group"
            aria-label={lang === 'lo' ? 'ຂອບເຂດສະຖານະການປະເມີນ' : 'Evaluation status filter'}
            className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-md"
          >
            <button
              type="button"
              onClick={() => setFinalApprovedOnly(false)}
              className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors ${
                !finalApprovedOnly
                  ? 'bg-white dark:bg-slate-900 text-[#0B2447] dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {lang === 'lo' ? 'ທຸກຮອບທີ່ສົ່ງແລ້ວ' : 'All Active'}
            </button>
            <button
              type="button"
              onClick={() => setFinalApprovedOnly(true)}
              className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors ${
                finalApprovedOnly
                  ? 'bg-white dark:bg-slate-900 text-[#0B2447] dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {lang === 'lo' ? 'ອະນຸມັດສົມບູນ' : 'Final Approved'}
            </button>
          </div>

          {selectedDepartment === 'ALL' && (
            <button
              type="button"
              onClick={() => setShowOrgAvg((prev) => !prev)}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md border whitespace-nowrap shrink-0 transition-colors ${
                showOrgAvg
                  ? 'bg-indigo-50 dark:bg-indigo-950/40 border-indigo-200 dark:border-indigo-800 text-[#4F46E5] dark:text-indigo-300'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              {lang === 'lo' ? 'ສະແດງຄ່າສະເລ່ຍອົງກອນ' : 'Org Benchmark'}
            </button>
          )}

          <button
            type="button"
            onClick={() => setConnectGaps((prev) => !prev)}
            className={`px-2.5 py-1.5 text-xs font-medium rounded-md border whitespace-nowrap shrink-0 transition-colors ${
              connectGaps
                ? 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-600 text-slate-900 dark:text-slate-100'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
            }`}
          >
            {lang === 'lo' ? 'ເຊື່ອມຕໍ່ຊ່ວງວ່າງ' : 'Connect Gaps'}
          </button>

          <Button
            size="sm"
            variant="outline"
            onClick={handleExportCsv}
            disabled={!hasChartableData}
          >
            <Download className="w-3.5 h-3.5" />
            {lang === 'lo' ? 'ສົ່ງອອກ CSV' : 'CSV'}
          </Button>
        </div>
      </div>

      {/* 4-column summary strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border-y border-slate-200 dark:border-slate-800 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
        <div className="py-2.5 px-3">
          <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
            {lang === 'lo' ? 'ຄະແນນສະເລ່ຍໄຕມາດຫຼ້າສຸດ' : 'Latest Quarter Org Avg'}
          </div>
          <div className="flex items-baseline gap-2 mt-0.5 font-mono-tabular">
            <span className="text-base font-bold text-[#0B2447] dark:text-slate-100">
              {trend.summary.latestOrgAvg !== null
                ? `${trend.summary.latestOrgAvg} ${lang === 'lo' ? 'ຄະແນນ' : 'pts'}`
                : '—'}
            </span>
            {trend.summary.orgQuarterDelta !== null && (
              <span
                className={`inline-flex items-center gap-0.5 text-xs font-semibold ${
                  trend.summary.orgQuarterDelta > 0
                    ? 'text-[#15966B] dark:text-emerald-400'
                    : trend.summary.orgQuarterDelta < 0
                    ? 'text-[#D64545] dark:text-rose-400'
                    : 'text-slate-700 dark:text-slate-300'
                }`}
              >
                {trend.summary.orgQuarterDelta > 0 ? (
                  <ArrowUpRight className="w-3 h-3" />
                ) : trend.summary.orgQuarterDelta < 0 ? (
                  <ArrowDownRight className="w-3 h-3" />
                ) : (
                  <Minus className="w-3 h-3" />
                )}
                {trend.summary.orgQuarterDelta > 0 ? '+' : ''}
                {trend.summary.orgQuarterDelta} {lang === 'lo' ? 'ທຽບໄຕມາດກ່ອນ' : 'QoQ'}
              </span>
            )}
          </div>
        </div>

        <div className="py-2.5 px-3">
          <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
            {lang === 'lo' ? 'ໄຕມາດຫຼ້າສຸດ / ຈຳນວນຮອບ' : 'Latest Cycle / Quarters'}
          </div>
          <div className="text-base font-bold text-[#4F46E5] dark:text-indigo-400 font-mono-tabular mt-0.5">
            {trend.summary.latestQuarterLabel || '—'}{' '}
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
              ({trend.summary.quarterCount})
            </span>
          </div>
        </div>

        <div className="py-2.5 px-3">
          <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
            {lang === 'lo' ? 'ພະແນກຄະແນນສູງສຸດ (ຫຼ້າສຸດ)' : 'Top Performing Unit'}
          </div>
          <div className="text-base font-bold text-[#15966B] dark:text-emerald-400 font-mono-tabular mt-0.5">
            {trend.summary.topDepartmentCode
              ? `${trend.summary.topDepartmentCode} · ${trend.summary.topDepartmentScore} ${lang === 'lo' ? 'ຄະແນນ' : 'pts'}`
              : '—'}
          </div>
        </div>

        <div className="py-2.5 px-3">
          <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
            {lang === 'lo' ? 'ອະນຸມັດສົມບູນ / ທັງໝົດ' : 'Final Approved Rate'}
          </div>
          <div className="text-base font-bold text-[#0755AD] dark:text-[#2196D3] font-mono-tabular mt-0.5">
            {trend.summary.finalApprovedCount} / {trend.summary.totalEvaluations}
          </div>
        </div>
      </div>

      {/* Interactive Department Series Filter */}
      {trend.departmentSeries.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-slate-700 dark:text-slate-300 mr-1">
            {lang === 'lo' ? 'ພະແນກທີ່ສະແດງ:' : 'Departments:'}
          </span>
          {trend.departmentSeries.map((s) => {
            const active = !hiddenDeptIds.includes(s.departmentId);
            return (
              <button
                key={s.departmentId}
                type="button"
                onClick={() => toggleDepartmentLine(s.departmentId)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100'
                    : 'bg-slate-50 dark:bg-slate-800/40 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 line-through'
                }`}
              >
                <span
                  className="w-3 h-0.5 shrink-0"
                  style={{ backgroundColor: s.color }}
                />
                <span>{s.code}</span>
              </button>
            );
          })}
          {showOrgAvg && selectedDepartment === 'ALL' && (
            <span className="inline-flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-300 ml-2">
              <span className="w-3 border-t-2 border-dashed border-slate-600 dark:border-slate-300" />
              <span>{lang === 'lo' ? 'ສະເລ່ຍອົງກອນ' : 'Org Avg'}</span>
            </span>
          )}
        </div>
      )}

      {/* Recharts Multi-Department Line Chart */}
      {!hasChartableData ? (
        <EmptyState
          title={
            lang === 'lo'
              ? 'ຍັງບໍ່ມີຂໍ້ມູນການປະເມີນ KPI ຕາມໄຕມາດ'
              : 'No Quarterly KPI Evaluation History Yet'
          }
          description={
            lang === 'lo'
              ? 'ເມື່ອມີການບັນທຶກການປະເມີນ KPI ໃນໂມດູນ HRM -> KPI & ການປະເມີນຜົນ ແນວໂນ້ມຄະແນນຕາມໄຕມາດຂອງແຕ່ລະພະແນກຈະສະແດງຢູ່ບ່ອນນີ້ໂດຍອັດຕະໂນມັດ'
              : 'Once KPI evaluations are recorded in HRM -> KPI & Performance, quarterly departmental performance trend lines will populate automatically here.'
          }
        />
      ) : (
        <>
          <div className="h-80 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={trend.points}
                margin={{ top: 12, right: 20, left: 4, bottom: 8 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="#E2E8F0"
                  className="dark:opacity-20"
                />
                <XAxis
                  dataKey="quarterLabel"
                  tick={{ fontSize: 12, fill: '#64748B' }}
                  tickLine={false}
                />
                <YAxis
                  domain={[0, 100]}
                  ticks={[0, 20, 40, 60, 80, 100]}
                  tick={{ fontSize: 12, fill: '#64748B' }}
                  tickFormatter={(v) => `${v}`}
                  width={36}
                />
                <ReferenceLine
                  y={80}
                  stroke="#15966B"
                  strokeDasharray="4 4"
                  label={{
                    value: lang === 'lo' ? 'ເປົ້າໝາຍ 80' : 'Target 80',
                    position: 'insideTopRight',
                    fill: '#15966B',
                    fontSize: 12
                  }}
                />
                <Tooltip
                  content={
                    <KpiTrendTooltip
                      series={visibleSeries}
                      showOrgAvg={showOrgAvg && selectedDepartment === 'ALL'}
                      lang={lang}
                    />
                  }
                />
                {visibleSeries.map((s) => (
                  <Line
                    key={s.departmentId}
                    type="monotone"
                    dataKey={s.departmentId}
                    name={s.code}
                    stroke={s.color}
                    strokeWidth={2.5}
                    dot={{ r: 4, strokeWidth: 2, fill: '#FFFFFF' }}
                    activeDot={{ r: 6 }}
                    connectNulls={connectGaps}
                  />
                ))}
                {showOrgAvg && selectedDepartment === 'ALL' && (
                  <Line
                    type="monotone"
                    dataKey="orgAvg"
                    name={lang === 'lo' ? 'ສະເລ່ຍອົງກອນ' : 'Org Avg'}
                    stroke="#0F172A"
                    strokeDasharray="5 5"
                    strokeWidth={2}
                    dot={false}
                    connectNulls
                  />
                )}
              </LineChart>
            </ResponsiveContainer>
          </div>

          {/* Departmental Historical Breakdown Table */}
          <div className="overflow-x-auto border-t border-slate-200 dark:border-slate-800 pt-3">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300">
                  <th className="py-2 pr-3 text-left font-semibold">
                    {lang === 'lo' ? 'ພະແນກ / ໜ່ວຍງານ' : 'Department'}
                  </th>
                  {trend.points.map((p) => (
                    <th
                      key={p.quarterKey}
                      className="py-2 px-2.5 text-right font-semibold whitespace-nowrap font-mono-tabular"
                    >
                      {p.quarterLabel}
                    </th>
                  ))}
                  <th className="py-2 px-2.5 text-right font-semibold whitespace-nowrap">
                    {lang === 'lo' ? 'ຈຳນວນ' : 'Evals'}
                  </th>
                  <th className="py-2 px-2.5 text-right font-semibold whitespace-nowrap">
                    {lang === 'lo' ? 'ປ່ຽນແປງທຽບໄຕມາດກ່ອນ' : 'QoQ Change'}
                  </th>
                  <th className="py-2 pl-2.5 text-right font-semibold whitespace-nowrap">
                    {lang === 'lo' ? 'ສະເລ່ຍລວມ' : 'Overall Avg'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {trend.departmentSeries.map((s) => (
                  <tr
                    key={s.departmentId}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-2 pr-3">
                      <div className="flex items-center gap-2">
                        <span
                          className="w-3 h-0.5 shrink-0"
                          style={{ backgroundColor: s.color }}
                        />
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            {s.code}
                          </div>
                          <div className="text-xs text-slate-700 dark:text-slate-300 truncate max-w-[200px]">
                            {s.name}
                          </div>
                        </div>
                      </div>
                    </td>

                    {trend.points.map((p) => {
                      const val = p[s.departmentId];
                      return (
                        <td
                          key={p.quarterKey}
                          className="py-2 px-2.5 text-right font-mono-tabular text-slate-700 dark:text-slate-300"
                        >
                          {typeof val === 'number' ? val.toFixed(1) : '—'}
                        </td>
                      );
                    })}

                    <td className="py-2 px-2.5 text-right font-mono-tabular text-slate-700 dark:text-slate-300">
                      {s.evalCount}
                    </td>

                    <td className="py-2 px-2.5 text-right font-mono-tabular font-semibold">
                      {s.delta === null ? (
                        <span className="text-slate-600 dark:text-slate-300">—</span>
                      ) : (
                        <span
                          className={`inline-flex items-center gap-0.5 ${
                            s.delta > 0
                              ? 'text-[#15966B] dark:text-emerald-400'
                              : s.delta < 0
                              ? 'text-[#D64545] dark:text-rose-400'
                              : 'text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {s.delta > 0 ? (
                            <ArrowUpRight className="w-3 h-3" />
                          ) : s.delta < 0 ? (
                            <ArrowDownRight className="w-3 h-3" />
                          ) : (
                            <Minus className="w-3 h-3" />
                          )}
                          {s.delta > 0 ? '+' : ''}
                          {s.delta}
                        </span>
                      )}
                    </td>

                    <td className="py-2 pl-2.5 text-right font-mono-tabular">
                      {s.avgScore !== null ? (
                        <StatusBadge
                          status={
                            s.avgScore >= 80
                              ? 'ACTIVE'
                              : s.avgScore >= 65
                              ? 'WARNING'
                              : 'FAILED'
                          }
                          label={`${s.avgScore} ${lang === 'lo' ? 'ຄະແນນ' : 'pts'}`}
                        />
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
};
