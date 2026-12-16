import React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Pencil,
  Plus,
  Wallet
} from 'lucide-react';
import { Button, EmptyState, Input, Modal, Select, StatusBadge } from '../ui';
import { useToast } from '../../hooks/useToast';
import {
  exportRowsToCsv,
  formatLak,
  saveScopedDoc,
  writeAuditLog
} from '../../services/firestoreService';
import {
  buildDepartmentBudgetTracking,
  formatCompactLak,
  type BudgetTrackingStatus,
  type DepartmentBudgetRow
} from '../../utils/budgetTracking';
import type {
  AssetRecord,
  BenefitRequestRecord,
  BusinessTripRecord,
  ContractRecord,
  DepartmentBudgetRecord,
  LanguageCode,
  OrganizationalUnit,
  PayrollRecordItem,
  PurchaseRequestRecord,
  TrainingEnrollmentRecord,
  UserProfile
} from '../../types/enterprise';

interface BudgetTooltipPayloadEntry {
  payload?: DepartmentBudgetRow;
}

const BudgetChartTooltip: React.FC<{
  active?: boolean;
  payload?: BudgetTooltipPayloadEntry[];
  allowPayroll: boolean;
  includeCommitted: boolean;
  lang: LanguageCode;
}> = ({ active, payload, allowPayroll, includeCommitted, lang }) => {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload;
  if (!row) return null;

  const isOver = row.varianceLak < 0;

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md shadow-lg p-3 text-xs min-w-[260px] space-y-2">
      <div className="flex items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-1.5">
        <div>
          <div className="font-bold text-[#0B2447] dark:text-slate-100">
            {row.departmentCode} — {row.departmentName}
          </div>
          <div className="text-xs font-mono-tabular text-slate-700 dark:text-slate-300">
            {lang === 'lo' ? 'ອັດຕາການເບີກຈ່າຍ' : 'Execution'}:{' '}
            <strong>{row.utilizationPct}%</strong>
          </div>
        </div>
        <StatusBadge
          status={
            row.status === 'OVER_BUDGET'
              ? 'FAILED'
              : row.status === 'NEAR_LIMIT'
              ? 'WARNING'
              : row.status === 'ON_TRACK'
              ? 'ACTIVE'
              : 'NOT_CONFIGURED'
          }
          label={row.status}
        />
      </div>

      <div className="space-y-1 font-mono-tabular">
        <div className="flex justify-between gap-4">
          <span className="text-slate-600 dark:text-slate-300">
            {lang === 'lo' ? 'ງົບປະມານທີ່ຈັດສັນ' : 'Allocated Budget'}
          </span>
          <span className="font-bold text-[#0755AD] dark:text-[#2196D3]">
            {formatLak(row.allocatedBudgetLak)}
          </span>
        </div>
        <div className="flex justify-between gap-4">
          <span className="text-slate-600 dark:text-slate-300">
            {lang === 'lo' ? 'ຈັດຊື້ (ໃບສັ່ງຊື້ / ຮັບສິນຄ້າ)' : 'Procurement Actual'}
          </span>
          <span>{formatLak(row.procurementActualLak)}</span>
        </div>
        <div className="flex justify-between gap-4">
          <span className="text-slate-600 dark:text-slate-300">
            {lang === 'lo' ? 'ເດີນທາງ / ຝຶກອົບຮົມ / ຊັບສິນ' : 'Travel, Ops & Assets'}
          </span>
          <span>{formatLak(row.travelOpsAssetsActualLak)}</span>
        </div>
        {allowPayroll && (
          <div className="flex justify-between gap-4">
            <span className="text-slate-600 dark:text-slate-300">
              {lang === 'lo' ? 'ເງິນເດືອນລວມ' : 'Payroll (Gross)'}
            </span>
            <span>{formatLak(row.payrollActualLak)}</span>
          </div>
        )}
        {includeCommitted && (
          <div className="flex justify-between gap-4">
            <span className="text-slate-600 dark:text-slate-300">
              {lang === 'lo' ? 'ງົບຜູກພັນ (ໃບສະເໜີຊື້ / ສັນຍາ)' : 'Committed (PR / Contracts)'}
            </span>
            <span>{formatLak(row.committedLak)}</span>
          </div>
        )}
        <div className="flex justify-between gap-4 pt-1 border-t border-slate-100 dark:border-slate-800">
          <span className="font-semibold text-slate-700 dark:text-slate-200">
            {isOver
              ? lang === 'lo'
                ? 'ເກີນງົບປະມານ'
                : 'Over Budget'
              : lang === 'lo'
              ? 'ງົບຄົງເຫຼືອ'
              : 'Remaining Variance'}
          </span>
          <span
            className={`font-bold ${
              isOver
                ? 'text-[#D64545] dark:text-rose-400'
                : 'text-[#15966B] dark:text-emerald-400'
            }`}
          >
            {formatLak(row.varianceLak)}
          </span>
        </div>
      </div>
    </div>
  );
};

function mapBudgetStatusToBadge(status: BudgetTrackingStatus, lang: LanguageCode) {
  switch (status) {
    case 'OVER_BUDGET':
      return {
        badgeStatus: 'FAILED',
        label: lang === 'lo' ? 'ເກີນງົບ' : 'OVER_BUDGET'
      };
    case 'NEAR_LIMIT':
      return {
        badgeStatus: 'WARNING',
        label: lang === 'lo' ? 'ໃກ້ເຕັມງົບ' : 'NEAR_LIMIT'
      };
    case 'ON_TRACK':
      return {
        badgeStatus: 'ACTIVE',
        label: lang === 'lo' ? 'ໃນແຜນ' : 'ON_TRACK'
      };
    default:
      return {
        badgeStatus: 'NOT_CONFIGURED',
        label: lang === 'lo' ? 'ຍັງບໍ່ໄດ້ຕັ້ງງົບ' : 'NO_BUDGET'
      };
  }
}

export const DepartmentBudgetChart: React.FC<{
  profile: UserProfile;
  lang: LanguageCode;
  units: OrganizationalUnit[];
  departmentBudgets: DepartmentBudgetRecord[];
  purchaseRequests: PurchaseRequestRecord[];
  contracts: ContractRecord[];
  businessTrips: BusinessTripRecord[];
  trainingEnrollments: TrainingEnrollmentRecord[];
  benefitRequests: BenefitRequestRecord[];
  assets: AssetRecord[];
  payrollRecords: PayrollRecordItem[];
  selectedDepartment: string;
}> = ({
  profile,
  lang,
  units,
  departmentBudgets,
  purchaseRequests,
  contracts,
  businessTrips,
  trainingEnrollments,
  benefitRequests,
  assets,
  payrollRecords,
  selectedDepartment
}) => {
  const { pushToast } = useToast();
  const canConfigureBudget = [
    'SUPER_ADMIN',
    'HR_ADMIN',
    'FINANCE_REVIEWER',
    'PAYROLL_ADMIN'
  ].includes(profile.roleTemplate);

  const currentYear = React.useMemo(() => {
    try {
      return Number(
        new Intl.DateTimeFormat('en-CA', {
          timeZone: 'Asia/Vientiane',
          year: 'numeric'
        }).format(new Date())
      );
    } catch {
      return new Date().getFullYear();
    }
  }, []);

  const [fiscalYear, setFiscalYear] = React.useState<number>(currentYear);
  const [includePayroll, setIncludePayroll] = React.useState<boolean>(
    Boolean(profile.canViewSensitive)
  );
  const [includeCommitted, setIncludeCommitted] = React.useState<boolean>(true);

  // Modal state for configuring departmental budget
  const [modalOpen, setModalOpen] = React.useState<boolean>(false);
  const [editDeptId, setEditDeptId] = React.useState<string>('');
  const [editProcLak, setEditProcLak] = React.useState<string>('0');
  const [editOpsLak, setEditOpsLak] = React.useState<string>('0');
  const [editPayLak, setEditPayLak] = React.useState<string>('0');
  const [editNotes, setEditNotes] = React.useState<string>('');
  const [saving, setSaving] = React.useState<boolean>(false);

  const tracking = React.useMemo(
    () =>
      buildDepartmentBudgetTracking({
        units,
        departmentBudgets,
        purchaseRequests,
        contracts,
        businessTrips,
        trainingEnrollments,
        benefitRequests,
        assets,
        payrollRecords,
        canViewSensitive: profile.canViewSensitive,
        includePayroll,
        includeCommitted,
        selectedDepartment,
        fiscalYear,
        lang
      }),
    [
      units,
      departmentBudgets,
      purchaseRequests,
      contracts,
      businessTrips,
      trainingEnrollments,
      benefitRequests,
      assets,
      payrollRecords,
      profile.canViewSensitive,
      includePayroll,
      includeCommitted,
      selectedDepartment,
      fiscalYear,
      lang
    ]
  );

  const openBudgetModal = (row?: DepartmentBudgetRow) => {
    const targetDept =
      row?.departmentId ||
      (selectedDepartment !== 'ALL'
        ? selectedDepartment
        : tracking.rows[0]?.departmentId || units[0]?.departmentId || 'ADM-FIN');
    const existing =
      row?.budgetRecord ||
      departmentBudgets.find(
        (b) =>
          b.departmentId === targetDept &&
          b.fiscalYear === fiscalYear &&
          b.status !== 'ARCHIVED'
      ) ||
      null;

    setEditDeptId(targetDept);
    setEditProcLak(String(existing?.procurementBudgetLak ?? 0));
    setEditOpsLak(String(existing?.travelAndOpsBudgetLak ?? 0));
    setEditPayLak(String(existing?.payrollBudgetLak ?? 0));
    setEditNotes(existing?.notes || '');
    setModalOpen(true);
  };

  const handleSaveBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canConfigureBudget || !editDeptId) return;

    const proc = Math.max(0, Math.round(Number(editProcLak) || 0));
    const ops = Math.max(0, Math.round(Number(editOpsLak) || 0));
    const pay = Math.max(0, Math.round(Number(editPayLak) || 0));
    const total = proc + ops + pay;

    const existing = departmentBudgets.find(
      (b) =>
        b.departmentId === editDeptId &&
        b.fiscalYear === fiscalYear &&
        b.status !== 'ARCHIVED'
    );
    const budgetId = existing?.id || `dbud-${editDeptId}-${fiscalYear}`;
    const now = new Date().toISOString();

    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        id: budgetId,
        organizationId: 'LHSE',
        departmentId: editDeptId,
        fiscalYear,
        procurementBudgetLak: proc,
        travelAndOpsBudgetLak: ops,
        payrollBudgetLak: pay,
        totalBudgetLak: total,
        status: 'ACTIVE',
        approvedBy: profile.uid,
        createdAt: existing?.createdAt || now,
        updatedAt: now,
        createdBy: existing?.createdBy || profile.uid,
        version: (existing?.version || 0) + 1
      };
      if (editNotes.trim()) {
        payload.notes = editNotes.trim().slice(0, 500);
      }
      await saveScopedDoc('department_budgets', budgetId, payload);
      await writeAuditLog(
        profile,
        existing ? 'DEPARTMENT_BUDGET_UPDATED' : 'DEPARTMENT_BUDGET_CREATED',
        'DEPARTMENT_BUDGET',
        budgetId,
        'SUCCESS',
        `${editDeptId} FY${fiscalYear}: ${formatLak(total)}`,
        editDeptId
      );
      pushToast(
        'success',
        lang === 'lo'
          ? `ບັນທຶກງົບປະມານ ${editDeptId} (${fiscalYear}) ແລ້ວ`
          : `Saved ${editDeptId} FY${fiscalYear} budget`
      );
      setModalOpen(false);
    } catch (err) {
      pushToast(
        'error',
        err instanceof Error
          ? err.message
          : lang === 'lo'
          ? 'ບໍ່ສາມາດບັນທຶກງົບປະມານພະແນກໄດ້'
          : 'Failed to save department budget'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'FiscalYear',
      'DepartmentCode',
      'DepartmentName',
      'AllocatedBudgetLAK',
      'ProcurementActualLAK',
      'TravelOpsAssetsActualLAK',
      ...(profile.canViewSensitive && includePayroll ? ['PayrollActualLAK'] : []),
      'CommittedLAK',
      'TrackedSpendLAK',
      'VarianceLAK',
      'UtilizationPct',
      'Status'
    ];

    const rows = tracking.rows.map((r) => [
      fiscalYear,
      r.departmentCode,
      r.departmentName,
      r.allocatedBudgetLak,
      r.procurementActualLak,
      r.travelOpsAssetsActualLak,
      ...(profile.canViewSensitive && includePayroll ? [r.payrollActualLak] : []),
      r.committedLak,
      r.trackedSpendLak,
      r.varianceLak,
      r.utilizationPct,
      r.status
    ]);

    exportRowsToCsv(`lhse-budget-vs-actual-${fiscalYear}.csv`, headers, rows);
  };

  const allowPayroll = Boolean(profile.canViewSensitive && includePayroll);
  const netOverBudget = tracking.summary.netVarianceLak < 0;

  return (
    <section
      aria-label={
        lang === 'lo'
          ? 'ການຕິດຕາມງົບປະມານທຽບກັບລາຍຈ່າຍຕົວຈິງຕາມພະແນກ'
          : 'Departmental Budget vs. Actual Expenditure'
      }
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 border-t-2 border-t-[#0755AD] dark:border-t-[#2196D3] rounded-lg p-5 space-y-4"
    >
      {/* Header & Controls */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2">
            <Wallet className="w-4 h-4 text-[#0755AD] dark:text-[#2196D3] shrink-0" />
            <h3 className="text-sm font-semibold text-[#0B2447] dark:text-slate-100">
              {lang === 'lo'
                ? `ງົບປະມານທຽບກັບລາຍຈ່າຍຕົວຈິງຕາມພະແນກ (ປີງົບປະມານ ${fiscalYear})`
                : `Departmental Budget vs. Actual Expenditure (FY ${fiscalYear})`}
            </h3>
          </div>
          <p className="text-xs text-slate-700 dark:text-slate-300">
            {lang === 'lo'
              ? 'ສັງລວມຈາກງົບປະມານພະແນກ, ການຈັດຊື້ (PO), ການເດີນທາງ, ຝຶກອົບຮົມ, ສະຫວັດດີການ ແລະ ຊັບສິນ'
              : 'Aggregated from departmental budget allocations, procurement POs, business travel, training, welfare, and assets'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="w-28">
            <Select
              aria-label={lang === 'lo' ? 'ປີງົບປະມານ' : 'Fiscal Year'}
              value={String(fiscalYear)}
              onChange={(e) => setFiscalYear(Number(e.target.value))}
              options={tracking.availableYears.map((y) => ({
                value: String(y),
                label: lang === 'lo' ? `ປີ ${y}` : `FY ${y}`
              }))}
              className="min-h-[34px] py-1 text-xs"
            />
          </div>

          <button
            type="button"
            onClick={() => setIncludeCommitted((prev) => !prev)}
            aria-pressed={includeCommitted}
            className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 min-h-[34px] ${
              includeCommitted
                ? 'bg-sky-50 dark:bg-sky-950/40 border-sky-300 dark:border-sky-700 text-[#0755AD] dark:text-sky-300'
                : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            {includeCommitted
              ? lang === 'lo'
                ? 'ລວມງົບຜູກພັນ'
                : 'Actual + Committed'
              : lang === 'lo'
              ? 'ສະເພາະຈ່າຍຈິງ'
              : 'Actual Only'}
          </button>

          {profile.canViewSensitive && (
            <button
              type="button"
              onClick={() => setIncludePayroll((prev) => !prev)}
              aria-pressed={includePayroll}
              className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 min-h-[34px] ${
                includePayroll
                  ? 'bg-indigo-50 dark:bg-indigo-950/40 border-indigo-300 dark:border-indigo-700 text-[#4338CA] dark:text-indigo-300'
                  : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              {includePayroll
                ? lang === 'lo'
                  ? 'ລວມເງິນເດືອນ'
                  : '+ Payroll'
                : lang === 'lo'
                ? 'ງົບດຳເນີນງານເທົ່ານັ້ນ'
                : 'Ops & Procurement'}
            </button>
          )}

          {tracking.rows.length > 0 && (
            <Button size="sm" variant="outline" onClick={handleExportCsv}>
              <Download className="w-3.5 h-3.5" />
              <span>{lang === 'lo' ? 'ສົ່ງອອກ CSV' : 'CSV'}</span>
            </Button>
          )}

          {canConfigureBudget && (
            <Button size="sm" onClick={() => openBudgetModal()}>
              <Plus className="w-3.5 h-3.5" />
              <span>{lang === 'lo' ? 'ກຳນົດງົບພະແນກ' : 'Set Budget'}</span>
            </Button>
          )}
        </div>
      </div>

      {/* Inline 4-Column Executive Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 py-3 border-y border-slate-100 dark:border-slate-800">
        <div className="space-y-0.5">
          <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            {lang === 'lo' ? 'ງົບປະມານລວມທີ່ຈັດສັນ' : 'Total Allocated Budget'}
          </div>
          <div className="text-base sm:text-lg font-bold font-mono-tabular text-[#0755AD] dark:text-[#2196D3]">
            {formatLak(tracking.summary.totalAllocatedLak)}
          </div>
          <div className="text-xs text-slate-700 dark:text-slate-300 font-mono-tabular">
            {tracking.summary.configuredDeptCount} / {tracking.rows.length}{' '}
            {lang === 'lo' ? 'ພະແນກຕັ້ງງົບແລ້ວ' : 'depts configured'}
          </div>
        </div>

        <div className="space-y-0.5">
          <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            {includeCommitted
              ? lang === 'lo'
                ? 'ລາຍຈ່າຍຕົວຈິງ + ຜູກພັນ'
                : 'Actual + Committed Spend'
              : lang === 'lo'
              ? 'ລາຍຈ່າຍຕົວຈິງລວມ'
              : 'Total Actual Expenditure'}
          </div>
          <div className="text-base sm:text-lg font-bold font-mono-tabular text-[#0B2447] dark:text-slate-100">
            {formatLak(tracking.summary.totalTrackedSpendLak)}
          </div>
          <div className="text-xs text-slate-700 dark:text-slate-300 font-mono-tabular">
            {lang === 'lo' ? 'ຈ່າຍຈິງ' : 'Actual'}:{' '}
            {formatCompactLak(tracking.summary.totalActualLak)} ·{' '}
            {lang === 'lo' ? 'ຜູກພັນ' : 'Committed'}:{' '}
            {formatCompactLak(tracking.summary.totalCommittedLak)}
          </div>
        </div>

        <div className="space-y-0.5">
          <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            {lang === 'lo' ? 'ຜົນຕ່າງງົບປະມານ' : 'Net Budget Variance'}
          </div>
          <div
            className={`text-base sm:text-lg font-bold font-mono-tabular ${
              netOverBudget
                ? 'text-[#D64545] dark:text-rose-400'
                : 'text-[#15966B] dark:text-emerald-400'
            }`}
          >
            {formatLak(tracking.summary.netVarianceLak)}
          </div>
          <div className="text-xs flex items-center gap-1 text-slate-600 dark:text-slate-300">
            {netOverBudget ? (
              <>
                <AlertTriangle className="w-3.5 h-3.5 text-[#D64545] shrink-0" />
                <span>
                  {tracking.summary.overBudgetCount}{' '}
                  {lang === 'lo' ? 'ພະແນກເກີນງົບ' : 'dept(s) over budget'}
                </span>
              </>
            ) : (
              <>
                <CheckCircle2 className="w-3.5 h-3.5 text-[#15966B] shrink-0" />
                <span>
                  {lang === 'lo' ? 'ຍັງຢູ່ໃນກອບງົບປະມານ' : 'Within allocated ceiling'}
                </span>
              </>
            )}
          </div>
        </div>

        <div className="space-y-0.5">
          <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            {lang === 'lo' ? 'ອັດຕາການໃຊ້ງົບປະມານ' : 'Overall Budget Execution'}
          </div>
          <div className="text-base sm:text-lg font-bold font-mono-tabular text-[#4F46E5] dark:text-indigo-400">
            {tracking.summary.overallUtilizationPct}%
          </div>
          <div className="w-full max-w-[160px] h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden mt-1">
            <div
              className={`h-full rounded-full ${
                tracking.summary.overallUtilizationPct > 100
                  ? 'bg-[#D64545]'
                  : tracking.summary.overallUtilizationPct >= 85
                  ? 'bg-[#D97706]'
                  : 'bg-[#15966B]'
              }`}
              style={{
                width: `${Math.min(100, Math.max(0, tracking.summary.overallUtilizationPct))}%`
              }}
            />
          </div>
        </div>
      </div>

      {/* Recharts Grouped BarChart or Empty State */}
      {tracking.rows.length === 0 ? (
        <EmptyState
          title={
            lang === 'lo'
              ? 'ຍັງບໍ່ມີຂໍ້ມູນງົບປະມານ ຫຼື ລາຍຈ່າຍພະແນກ'
              : 'No departmental budget or expenditure records'
          }
          description={
            lang === 'lo'
              ? 'ກຳນົດງົບປະມານປະຈຳປີໃຫ້ແຕ່ລະພະແນກ ເພື່ອຕິດຕາມທຽບກັບລາຍຈ່າຍຈັດຊື້, ການເດີນທາງ ແລະ ຊັບສິນ.'
              : 'Configure annual department budgets to track against procurement, business travel, training, and asset expenditures.'
          }
          action={
            canConfigureBudget ? (
              <Button size="sm" onClick={() => openBudgetModal()}>
                {lang === 'lo' ? 'ກຳນົດງົບປະມານພະແນກທຳອິດ' : 'Configure First Department Budget'}
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          {/* Series Legend */}
          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-slate-300">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-[#0755AD] inline-block shrink-0" />
              <span>{lang === 'lo' ? 'ງົບປະມານທີ່ຈັດສັນ' : 'Allocated Budget'}</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-[#15966B] inline-block shrink-0" />
              <span>
                {lang === 'lo' ? 'ລາຍຈ່າຍ (ໃນແຜນ <85%)' : 'Spend (On Track <85%)'}
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-[#D97706] inline-block shrink-0" />
              <span>
                {lang === 'lo' ? 'ໃກ້ເຕັມງົບ (≥85%)' : 'Near Limit (≥85%)'}
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-[#D64545] inline-block shrink-0" />
              <span>{lang === 'lo' ? 'ເກີນງົບປະມານ (>100%)' : 'Over Budget (>100%)'}</span>
            </span>
          </div>

          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={tracking.rows}
                margin={{ top: 10, right: 16, left: 4, bottom: 8 }}
                barGap={6}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="departmentCode" tick={{ fontSize: 12 }} interval={0} />
                <YAxis
                  tick={{ fontSize: 12 }}
                  tickFormatter={(v) => formatCompactLak(Number(v))}
                />
                <Tooltip
                  content={
                    <BudgetChartTooltip
                      allowPayroll={allowPayroll}
                      includeCommitted={includeCommitted}
                      lang={lang}
                    />
                  }
                />
                <Bar
                  dataKey="allocatedBudgetLak"
                  name={lang === 'lo' ? 'ງົບປະມານ' : 'Allocated Budget'}
                  fill="#0755AD"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={34}
                />
                <Bar
                  dataKey="trackedSpendLak"
                  name={lang === 'lo' ? 'ລາຍຈ່າຍ' : 'Expenditure'}
                  radius={[4, 4, 0, 0]}
                  maxBarSize={34}
                >
                  {tracking.rows.map((row) => (
                    <Cell
                      key={row.departmentId}
                      fill={
                        row.status === 'OVER_BUDGET'
                          ? '#D64545'
                          : row.status === 'NEAR_LIMIT'
                          ? '#D97706'
                          : '#15966B'
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          {/* Departmental Budget Variance Table */}
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 overflow-x-auto">
            <table className="w-full text-xs border-collapse min-w-[760px]">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300">
                  <th className="text-left py-2 pr-3 font-semibold">
                    {lang === 'lo' ? 'ພະແນກ' : 'Department'}
                  </th>
                  <th className="text-right py-2 px-3 font-semibold">
                    {lang === 'lo' ? 'ງົບປະມານ' : 'Allocated'}
                  </th>
                  <th className="text-right py-2 px-3 font-semibold">
                    {lang === 'lo' ? 'ຈັດຊື້ (PO)' : 'Procurement'}
                  </th>
                  <th className="text-right py-2 px-3 font-semibold">
                    {lang === 'lo' ? 'ເດີນທາງ/ຊັບສິນ' : 'Travel & Ops'}
                  </th>
                  {allowPayroll && (
                    <th className="text-right py-2 px-3 font-semibold">
                      {lang === 'lo' ? 'ເງິນເດືອນ' : 'Payroll'}
                    </th>
                  )}
                  <th className="text-right py-2 px-3 font-semibold">
                    {lang === 'lo' ? 'ລວມລາຍຈ່າຍ' : 'Tracked Spend'}
                  </th>
                  <th className="text-right py-2 px-3 font-semibold">
                    {lang === 'lo' ? 'ຜົນຕ່າງ' : 'Variance'}
                  </th>
                  <th className="text-right py-2 px-3 font-semibold">
                    {lang === 'lo' ? 'ສະຖານະ' : 'Status'}
                  </th>
                  {canConfigureBudget && (
                    <th className="text-right py-2 pl-2 font-semibold">
                      {lang === 'lo' ? 'ຈັດການ' : 'Action'}
                    </th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {tracking.rows.map((row) => {
                  const statusMeta = mapBudgetStatusToBadge(row.status, lang);
                  return (
                    <tr
                      key={row.departmentId}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                    >
                      <td className="py-2 pr-3">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {row.departmentCode}
                        </div>
                        <div className="text-xs text-slate-700 dark:text-slate-300 truncate max-w-[180px]">
                          {row.departmentName}
                        </div>
                      </td>
                      <td className="py-2 px-3 text-right font-mono-tabular font-semibold text-[#0755AD] dark:text-sky-300">
                        {formatLak(row.allocatedBudgetLak)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono-tabular text-slate-700 dark:text-slate-300">
                        {formatLak(row.procurementActualLak)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono-tabular text-slate-700 dark:text-slate-300">
                        {formatLak(row.travelOpsAssetsActualLak)}
                      </td>
                      {allowPayroll && (
                        <td className="py-2 px-3 text-right font-mono-tabular text-slate-700 dark:text-slate-300">
                          {formatLak(row.payrollActualLak)}
                        </td>
                      )}
                      <td className="py-2 px-3 text-right font-mono-tabular font-semibold text-slate-900 dark:text-slate-100">
                        <div>{formatLak(row.trackedSpendLak)}</div>
                        <div className="text-xs text-slate-700 dark:text-slate-300">
                          {row.utilizationPct}%
                        </div>
                      </td>
                      <td
                        className={`py-2 px-3 text-right font-mono-tabular font-bold ${
                          row.varianceLak < 0
                            ? 'text-[#D64545] dark:text-rose-400'
                            : 'text-[#15966B] dark:text-emerald-400'
                        }`}
                      >
                        {formatLak(row.varianceLak)}
                      </td>
                      <td className="py-2 px-3 text-right">
                        <StatusBadge
                          status={statusMeta.badgeStatus}
                          label={statusMeta.label}
                        />
                      </td>
                      {canConfigureBudget && (
                        <td className="py-2 pl-2 text-right">
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => openBudgetModal(row)}
                            aria-label={`Edit budget for ${row.departmentCode}`}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </Button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* Configure Department Budget Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={
          lang === 'lo'
            ? `ກຳນົດງົບປະມານພະແນກ (ປີ ${fiscalYear})`
            : `Configure Department Budget (FY ${fiscalYear})`
        }
      >
        <form onSubmit={handleSaveBudget} className="space-y-3">
          <Select
            label={lang === 'lo' ? 'ພະແນກ' : 'Department'}
            value={editDeptId}
            onChange={(e) => {
              const nextDept = e.target.value;
              setEditDeptId(nextDept);
              const found = departmentBudgets.find(
                (b) =>
                  b.departmentId === nextDept &&
                  b.fiscalYear === fiscalYear &&
                  b.status !== 'ARCHIVED'
              );
              setEditProcLak(String(found?.procurementBudgetLak ?? 0));
              setEditOpsLak(String(found?.travelAndOpsBudgetLak ?? 0));
              setEditPayLak(String(found?.payrollBudgetLak ?? 0));
              setEditNotes(found?.notes || '');
            }}
            options={
              tracking.rows.length > 0
                ? tracking.rows.map((r) => ({
                    value: r.departmentId,
                    label: `${r.departmentCode} — ${r.departmentName}`
                  }))
                : units.map((u) => ({
                    value: u.departmentId || u.id,
                    label: `${u.code} — ${lang === 'en' ? u.nameEn || u.nameLo : u.nameLo}`
                  }))
            }
          />

          <Input
            label={lang === 'lo' ? 'ງົບຈັດຊື້ພັດສະດຸ (ກີບ)' : 'Procurement Budget (LAK)'}
            type="number"
            min="0"
            step="1000"
            value={editProcLak}
            onChange={(e) => setEditProcLak(e.target.value)}
            required
          />

          <Input
            label={
              lang === 'lo'
                ? 'ງົບເດີນທາງ, ຝຶກອົບຮົມ, ສະຫວັດດີການ & ຊັບສິນ (ກີບ)'
                : 'Travel, Training, Welfare & Assets Budget (LAK)'
            }
            type="number"
            min="0"
            step="1000"
            value={editOpsLak}
            onChange={(e) => setEditOpsLak(e.target.value)}
            required
          />

          <Input
            label={lang === 'lo' ? 'ງົບເງິນເດືອນພະນັກງານ (ກີບ)' : 'Payroll Budget (LAK)'}
            type="number"
            min="0"
            step="1000"
            value={editPayLak}
            onChange={(e) => setEditPayLak(e.target.value)}
            required
          />

          <div className="p-2.5 rounded-md bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex items-center justify-between text-xs font-mono-tabular">
            <span className="font-semibold text-slate-600 dark:text-slate-300">
              {lang === 'lo' ? 'ງົບປະມານລວມທັງໝົດ' : 'Total Allocated Ceiling'}
            </span>
            <span className="font-bold text-[#0755AD] dark:text-[#2196D3]">
              {formatLak(
                (Number(editProcLak) || 0) +
                  (Number(editOpsLak) || 0) +
                  (Number(editPayLak) || 0)
              )}
            </span>
          </div>

          <Input
            label={lang === 'lo' ? 'ໝາຍເຫດ (ທາງເລືອກ)' : 'Notes (Optional)'}
            value={editNotes}
            onChange={(e) => setEditNotes(e.target.value)}
            placeholder={
              lang === 'lo'
                ? 'ເລກທີມະຕິອະນຸມັດງົບປະມານ...'
                : 'Budget board approval reference...'
            }
          />

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setModalOpen(false)}>
              {lang === 'lo' ? 'ຍົກເລີກ' : 'Cancel'}
            </Button>
            <Button type="submit" disabled={saving || !editDeptId}>
              {saving
                ? lang === 'lo'
                  ? 'ກຳລັງບັນທຶກ...'
                  : 'Saving...'
                : lang === 'lo'
                ? 'ບັນທຶກງົບປະມານ'
                : 'Save Budget'}
            </Button>
          </div>
        </form>
      </Modal>
    </section>
  );
};
