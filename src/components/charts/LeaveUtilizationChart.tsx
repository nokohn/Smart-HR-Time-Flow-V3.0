import React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import { BarChart3, Download, Percent, CalendarDays } from 'lucide-react';
import { Button, EmptyState, Select } from '../ui';
import { exportRowsToCsv } from '../../services/firestoreService';
import {
  buildDepartmentLeaveUtilization,
  type DepartmentLeaveUtilizationRow,
  type LeaveTypeSeriesMeta,
  type LeaveUtilizationMetricMode
} from '../../utils/leaveUtilization';
import type {
  EmployeeRecord,
  LanguageCode,
  LeaveBalanceRecord,
  LeaveRequestRecord,
  LeaveTypeRecord,
  OrganizationalUnit
} from '../../types/enterprise';

interface CustomTooltipPayloadEntry {
  dataKey?: string;
  payload?: DepartmentLeaveUtilizationRow;
}

const LeaveUtilizationTooltip: React.FC<{
  active?: boolean;
  payload?: CustomTooltipPayloadEntry[];
  series: LeaveTypeSeriesMeta[];
  metricMode: LeaveUtilizationMetricMode;
  lang: LanguageCode;
}> = ({ active, payload, series, metricMode, lang }) => {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload;
  if (!row) return null;

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md shadow-lg p-3 text-xs min-w-[240px] space-y-2">
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-1.5">
        <div>
          <div className="font-bold text-[#0B2447] dark:text-slate-100">
            {row.departmentCode} — {row.departmentName}
          </div>
          <div className="text-xs text-slate-700 dark:text-slate-300 font-mono-tabular">
            {row.headcount} {lang === 'lo' ? 'ພະນັກງານ' : 'staff'}
          </div>
        </div>
        <div className="text-right font-mono-tabular">
          <div className="font-bold text-[#4F46E5] dark:text-indigo-400">
            {row.overallUtilizationRate}%
          </div>
          <div className="text-xs text-slate-700 dark:text-slate-300">
            {row.totalUsedDays}/{row.totalEntitledDays} {lang === 'lo' ? 'ມື້' : 'd'}
          </div>
        </div>
      </div>

      <div className="space-y-1.5">
        {series.map((s) => {
          const cell = row.byType[s.id];
          if (!cell) return null;
          return (
            <div key={s.id} className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-1.5 min-w-0">
                <span
                  className="w-2.5 h-2.5 rounded-xs shrink-0"
                  style={{ backgroundColor: s.color }}
                />
                <span className="text-slate-700 dark:text-slate-200 truncate">
                  {s.name}
                </span>
              </div>
              <div className="font-mono-tabular text-right shrink-0">
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  {metricMode === 'rate'
                    ? `${cell.utilizationRatePct}%`
                    : `${cell.usedDays} ${lang === 'lo' ? 'ມື້' : 'd'}`}
                </span>
                <span className="text-slate-700 dark:text-slate-300 ml-1.5">
                  ({cell.usedDays}/{cell.entitledDays}{lang === 'lo' ? ' ມື້' : 'd'})
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const LeaveUtilizationChart: React.FC<{
  lang: LanguageCode;
  units: OrganizationalUnit[];
  employees: EmployeeRecord[];
  leaveTypes: LeaveTypeRecord[];
  leaveRequests: LeaveRequestRecord[];
  leaveBalances: LeaveBalanceRecord[];
  selectedDepartment?: string;
  onOpenPoliciesTab?: () => void;
  onOpenRequestModal?: () => void;
}> = ({
  lang,
  units,
  employees,
  leaveTypes,
  leaveRequests,
  leaveBalances,
  selectedDepartment = 'ALL',
  onOpenPoliciesTab,
  onOpenRequestModal
}) => {
  const [metricMode, setMetricMode] = React.useState<LeaveUtilizationMetricMode>('rate');
  const [includePending, setIncludePending] = React.useState<boolean>(false);
  const [selectedYear, setSelectedYear] = React.useState<number | 'ALL'>('ALL');
  const [hiddenTypeIds, setHiddenTypeIds] = React.useState<string[]>([]);

  const utilization = React.useMemo(
    () =>
      buildDepartmentLeaveUtilization({
        units,
        employees,
        leaveTypes,
        leaveRequests,
        leaveBalances,
        selectedDepartment,
        selectedYear,
        includePending,
        lang
      }),
    [
      units,
      employees,
      leaveTypes,
      leaveRequests,
      leaveBalances,
      selectedDepartment,
      selectedYear,
      includePending,
      lang
    ]
  );

  const visibleSeries = React.useMemo(
    () => utilization.leaveTypeSeries.filter((s) => !hiddenTypeIds.includes(s.id)),
    [utilization.leaveTypeSeries, hiddenTypeIds]
  );

  const toggleLeaveType = (id: string) => {
    setHiddenTypeIds((prev) => {
      if (prev.includes(id)) {
        return prev.filter((item) => item !== id);
      }
      if (prev.length + 1 >= utilization.leaveTypeSeries.length) {
        return prev;
      }
      return [...prev, id];
    });
  };

  const yearOptions = React.useMemo(
    () => [
      { value: 'ALL', label: lang === 'lo' ? 'ທຸກປີ (ລວມ)' : 'All Years' },
      ...utilization.availableYears.map((y) => ({
        value: String(y),
        label: String(y)
      }))
    ],
    [utilization.availableYears, lang]
  );

  const handleExportCsv = () => {
    const headers = [
      'DepartmentCode',
      'DepartmentName',
      'Headcount',
      ...utilization.leaveTypeSeries.flatMap((s) => [
        `${s.code}_UsedDays`,
        `${s.code}_EntitledDays`,
        `${s.code}_UtilizationPct`
      ]),
      'TotalUsedDays',
      'TotalEntitledDays',
      'OverallUtilizationPct'
    ];

    const csvRows = utilization.rows.map((r) => [
      r.departmentCode,
      r.departmentName,
      r.headcount,
      ...utilization.leaveTypeSeries.flatMap((s) => {
        const cell = r.byType[s.id];
        return [
          cell?.usedDays ?? 0,
          cell?.entitledDays ?? 0,
          cell?.utilizationRatePct ?? 0
        ];
      }),
      r.totalUsedDays,
      r.totalEntitledDays,
      r.overallUtilizationRate
    ]);

    exportRowsToCsv('lhse-departmental-leave-utilization.csv', headers, csvRows);
  };

  const hasChartableData =
    utilization.rows.length > 0 && utilization.leaveTypeSeries.length > 0;

  return (
    <section
      aria-label={
        lang === 'lo'
          ? 'ອັດຕາການໃຊ້ສິດລາພັກຕາມພະແນກ ແລະ ປະເພດການລາ'
          : 'Departmental Leave Utilization Breakdown'
      }
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 border-t-2 border-t-[#4F46E5] dark:border-t-indigo-400 rounded-lg p-5 space-y-4"
    >
      {/* Header & Controls */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-[#4F46E5] dark:text-indigo-400 shrink-0" />
            <h3 className="text-sm font-semibold text-[#0B2447] dark:text-slate-100">
              {lang === 'lo'
                ? 'ອັດຕາການໃຊ້ສິດລາພັກຕາມພະແນກ ແລະ ປະເພດການລາ'
                : 'Departmental Leave Utilization Rate by Leave Type'}
            </h3>
          </div>
          <p className="text-xs text-slate-700 dark:text-slate-300 font-mono-tabular flex flex-wrap items-center gap-2">
            <span>
              {lang === 'lo' ? 'ອັດຕາສະເລ່ຍອົງກອນ' : 'Org Rate'}:{' '}
              <strong className="text-[#0B2447] dark:text-slate-100">
                {utilization.summary.overallRatePct}%
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {utilization.summary.totalUsedDays} / {utilization.summary.totalEntitledDays}{' '}
              {lang === 'lo' ? 'ມື້ທີ່ໃຊ້ໄປ' : 'days utilized'}
            </span>
            {utilization.summary.highestDeptCode && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  {lang === 'lo' ? 'ພະແນກສູງສຸດ' : 'Peak'}:{' '}
                  <strong className="text-[#4F46E5] dark:text-indigo-400">
                    {utilization.summary.highestDeptCode} ({utilization.summary.highestRatePct}%)
                  </strong>
                </span>
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Metric Mode Segmented Control */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-md border border-slate-200 dark:border-slate-700">
            <button
              type="button"
              onClick={() => setMetricMode('rate')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                metricMode === 'rate'
                  ? 'bg-white dark:bg-slate-900 text-[#0755AD] dark:text-[#2196D3] shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Percent className="w-3.5 h-3.5" />
              <span>{lang === 'lo' ? 'ອັດຕາ (%)' : 'Utilization (%)'}</span>
            </button>
            <button
              type="button"
              onClick={() => setMetricMode('days')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                metricMode === 'days'
                  ? 'bg-white dark:bg-slate-900 text-[#0755AD] dark:text-[#2196D3] shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <CalendarDays className="w-3.5 h-3.5" />
              <span>{lang === 'lo' ? 'ຈຳນວນມື້' : 'Days Used (d)'}</span>
            </button>
          </div>

          {/* Pending Projection Toggle */}
          <button
            type="button"
            onClick={() => setIncludePending((prev) => !prev)}
            aria-pressed={includePending}
            className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 min-h-[34px] ${
              includePending
                ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-700 text-[#B45309] dark:text-amber-300'
                : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            {includePending
              ? lang === 'lo'
                ? 'ລວມຄຳຮ້ອງລໍຖ້າ'
                : 'Including Pending'
              : lang === 'lo'
              ? 'ສະເພາະທີ່ອະນຸມັດ'
              : 'Approved Only'}
          </button>

          {/* Year Filter */}
          {utilization.availableYears.length > 0 && (
            <div className="w-32">
              <Select
                aria-label={lang === 'lo' ? 'ກັ່ນຕອງປີ' : 'Filter by Year'}
                value={String(selectedYear)}
                onChange={(e) => {
                  const val = e.target.value;
                  setSelectedYear(val === 'ALL' ? 'ALL' : Number(val));
                }}
                options={yearOptions}
                className="min-h-[34px] py-1 text-xs"
              />
            </div>
          )}

          {/* CSV Export */}
          {hasChartableData && (
            <Button size="sm" variant="outline" onClick={handleExportCsv}>
              <Download className="w-3.5 h-3.5" />
              <span>{lang === 'lo' ? 'ສົ່ງອອກ CSV' : 'Export CSV'}</span>
            </Button>
          )}
        </div>
      </div>

      {/* Interactive Leave Type Series Filter Bar */}
      {utilization.leaveTypeSeries.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
          <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 mr-1">
            {lang === 'lo' ? 'ປະເພດການລາພັກ:' : 'Leave Types:'}
          </span>
          {utilization.leaveTypeSeries.map((s) => {
            const isHidden = hiddenTypeIds.includes(s.id);
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => toggleLeaveType(s.id)}
                aria-pressed={!isHidden}
                title={
                  lang === 'lo'
                    ? `ຄລິກເພື່ອສະແດງ/ເຊື່ອງ ${s.name} (ສິດ ${s.annualEntitlementDays} ມື້/ປີ)`
                    : `Toggle ${s.name} (${s.annualEntitlementDays}d/yr quota)`
                }
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-medium transition-opacity whitespace-nowrap shrink-0 ${
                  isHidden
                    ? 'opacity-45 bg-slate-50 dark:bg-slate-800/40 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 line-through'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <span
                  className="w-2.5 h-2.5 rounded-xs shrink-0"
                  style={{ backgroundColor: s.color }}
                />
                <span>{s.name}</span>
                <span className="text-xs font-mono-tabular text-slate-700 dark:text-slate-300">
                  {s.annualEntitlementDays}{lang === 'lo' ? ' ມື້' : 'd'}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Recharts Canvas or Complete Empty State */}
      {!hasChartableData ? (
        <EmptyState
          title={
            lang === 'lo'
              ? 'ຍັງບໍ່ມີຂໍ້ມູນການໃຊ້ສິດລາພັກຕາມພະແນກ'
              : 'No departmental leave utilization data yet'
          }
          description={
            lang === 'lo'
              ? 'ເພີ່ມນະໂຍບາຍປະເພດການລາພັກ ແລະ ບັນທຶກຄຳຮ້ອງລາພັກ ເພື່ອວິເຄາະອັດຕາການໃຊ້ສິດແຍກຕາມພະແນກ.'
              : 'Configure leave policy types and record employee leave requests to visualize departmental utilization rates.'
          }
          action={
            <div className="flex flex-wrap justify-center gap-2">
              {onOpenPoliciesTab && (
                <Button size="sm" variant="outline" onClick={onOpenPoliciesTab}>
                  {lang === 'lo' ? 'ຕັ້ງຄ່ານະໂຍບາຍວັນລາ' : 'Configure Leave Policies'}
                </Button>
              )}
              {onOpenRequestModal && (
                <Button size="sm" onClick={onOpenRequestModal}>
                  {lang === 'lo' ? 'ຍື່ນຄຳຮ້ອງລາພັກ' : 'Request Leave'}
                </Button>
              )}
            </div>
          }
        />
      ) : (
        <>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={utilization.rows}
                margin={{ top: 12, right: 16, left: 4, bottom: 8 }}
                barGap={4}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis
                  dataKey="departmentCode"
                  tick={{ fontSize: 12 }}
                  interval={0}
                />
                <YAxis
                  tick={{ fontSize: 12 }}
                  allowDecimals={metricMode === 'days'}
                  domain={metricMode === 'rate' ? [0, 'auto'] : [0, 'auto']}
                  tickFormatter={(v) =>
                    metricMode === 'rate' ? `${v}%` : `${v}${lang === 'lo' ? ' ມື້' : 'd'}`
                  }
                />
                <Tooltip
                  content={
                    <LeaveUtilizationTooltip
                      series={visibleSeries}
                      metricMode={metricMode}
                      lang={lang}
                    />
                  }
                />
                {metricMode === 'rate' && utilization.summary.overallRatePct > 0 && (
                  <ReferenceLine
                    y={utilization.summary.overallRatePct}
                    stroke="#64748B"
                    strokeDasharray="4 4"
                    label={{
                      value: `${lang === 'lo' ? 'ສະເລ່ຍ' : 'Avg'} ${utilization.summary.overallRatePct}%`,
                      position: 'insideTopRight',
                      fill: '#64748B',
                      fontSize: 12
                    }}
                  />
                )}
                {visibleSeries.map((s) => (
                  <Bar
                    key={s.id}
                    dataKey={metricMode === 'rate' ? s.rateKey : s.daysKey}
                    name={s.name}
                    fill={s.color}
                    radius={[4, 4, 0, 0]}
                    maxBarSize={32}
                  />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>

          {/* Departmental Utilization Matrix Breakdown Table */}
          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 overflow-x-auto">
            <table className="w-full text-xs border-collapse min-w-[640px]">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300">
                  <th className="text-left py-2 pr-3 font-semibold">
                    {lang === 'lo' ? 'ພະແນກ' : 'Department'}
                  </th>
                  <th className="text-right py-2 px-3 font-semibold">
                    {lang === 'lo' ? 'ພະນັກງານ' : 'Staff'}
                  </th>
                  {visibleSeries.map((s) => (
                    <th key={s.id} className="text-right py-2 px-3 font-semibold">
                      <span className="inline-flex items-center justify-end gap-1.5">
                        <span
                          className="w-2 h-2 rounded-xs shrink-0"
                          style={{ backgroundColor: s.color }}
                        />
                        <span>{s.code}</span>
                      </span>
                    </th>
                  ))}
                  <th className="text-right py-2 pl-3 font-semibold text-[#0B2447] dark:text-slate-200">
                    {lang === 'lo' ? 'ອັດຕາລວມ' : 'Overall Rate'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {utilization.rows.map((row) => (
                  <tr
                    key={row.departmentId}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                  >
                    <td className="py-2 pr-3">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        {row.departmentCode}
                      </div>
                      <div className="text-xs text-slate-700 dark:text-slate-300 truncate max-w-[200px]">
                        {row.departmentName}
                      </div>
                    </td>
                    <td className="py-2 px-3 text-right font-mono-tabular text-slate-700 dark:text-slate-300">
                      {row.headcount}
                    </td>
                    {visibleSeries.map((s) => {
                      const cell = row.byType[s.id];
                      return (
                        <td
                          key={s.id}
                          className="py-2 px-3 text-right font-mono-tabular"
                        >
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            {cell ? `${cell.utilizationRatePct}%` : '0%'}
                          </div>
                          <div className="text-xs text-slate-700 dark:text-slate-300">
                            {cell ? `${cell.usedDays}/${cell.entitledDays}${lang === 'lo' ? ' ມື້' : 'd'}` : `0/0${lang === 'lo' ? ' ມື້' : 'd'}`}
                          </div>
                        </td>
                      );
                    })}
                    <td className="py-2 pl-3 text-right font-mono-tabular">
                      <div className="inline-flex items-center justify-end gap-2">
                        <div className="w-16 h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden hidden sm:block">
                          <div
                            className={`h-full rounded-full ${
                              row.overallUtilizationRate >= 80
                                ? 'bg-[#D64545]'
                                : row.overallUtilizationRate >= 50
                                ? 'bg-[#D97706]'
                                : 'bg-[#15966B]'
                            }`}
                            style={{
                              width: `${Math.min(100, Math.max(0, row.overallUtilizationRate))}%`
                            }}
                          />
                        </div>
                        <span className="font-bold text-[#0B2447] dark:text-slate-100">
                          {row.overallUtilizationRate}%
                        </span>
                      </div>
                      <div className="text-xs text-slate-700 dark:text-slate-300">
                        {row.totalUsedDays}/{row.totalEntitledDays}{lang === 'lo' ? ' ມື້' : 'd'}
                      </div>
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
