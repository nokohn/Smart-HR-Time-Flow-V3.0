import React from 'react';
import { useTranslation } from 'react-i18next';
import { Award, Banknote, Briefcase, Calendar, CalendarCheck, CheckCircle2, Clock, Download, Edit3, FileCheck, Flag, GraduationCap, HeartHandshake, LayoutGrid, List, Plus, Printer, Receipt, ShieldAlert, Sliders, Target, TrendingUp } from 'lucide-react';
import {
  Button,
  DataTable,
  DatePicker,
  Input,
  KpiCard,
  Modal,
  ModuleBanner,
  MultiSelectStatusFilter,
  Select,
  StatusBadge,
  type ColumnDef
} from '../../components/ui';
import { buildDynamicStatusOptions } from '../../utils/multiSelectStatusFilter';
import {
  ModuleBarChartCard,
  ModulePieChartCard,
  aggregateCounts,
  aggregateSums
} from '../../components/charts/ModuleAnalyticsSection';
import { KpiWeightConfigModal } from './KpiWeightConfigModal';
import { getCardGridTone } from '../../config/moduleIcons';
import { EmployeeKpiTargetModal } from './EmployeeKpiTargetModal';
import { KpiCheckinReviewModal } from '../portal/KpiCheckinReviewModal';
import { KpiEvaluationSummaryWidget } from '../../components/hrm/KpiEvaluationSummaryWidget';
import { EmployeeKpiEvaluationCard } from '../../components/hrm/EmployeeKpiEvaluationCard';
import { KpiMilestoneProgressBar } from '../../components/hrm/KpiMilestoneProgressBar';
import { MonthlyKpiDeadlineAlertsPanel } from '../../components/hrm/MonthlyKpiDeadlineAlertsPanel';
import { useToast } from '../../hooks/useToast';
import {
  apiFetch,
  createNotification,
  emitIntegrationEvent,
  exportRowsToCsv,
  formatDepartmentCode,
  formatVientianeDate,
  saveScopedDoc,
  updateScopedDoc,
  writeAuditLog
} from '../../services/firestoreService';
import {
  formatCurrencyLak,
  translateDomainEnum,
  translateStatus
} from '../../utils/laoLabels';
import {
  computeWeightedKpiScore,
  getCategoryMeta,
  getMetricDisplayName,
  resolveActiveKpiWeightConfig
} from '../../utils/kpiWeightConfig';
import { buildKpiEvaluationsCsvExport } from '../../utils/kpiExport';
import {
  computeSingleTargetAttainment,
  formatCycleLabel,
  formatMonthlyCycleLabel,
  getCurrentFiscalMonth,
  getCurrentFiscalQuarter,
  getEmployeeMonthlyTargetPlans,
  isMonthlyCycleLabel,
  parseMonthlyCycleLabel,
  type KpiTargetPeriodMode
} from '../../utils/employeeKpiTargets';
import {
  buildKpiEvaluationProgressModel,
  findLinkedTargetPlanForEvaluation
} from '../../utils/kpiEvaluationProgress';
import {
  buildMilestoneAlertIdempotencyKey,
  buildMilestoneAlertNotificationCopy,
  findApproachingMonthlyKpiMilestones,
  resolveKpiMilestoneAlertConfig,
  type MonthlyKpiMilestoneAlert
} from '../../utils/kpiMilestoneAlerts';
import { formatLakDisplay, getMoneyParseErrorMessage, parseWholeKipLak } from '../../utils/moneyInput';
import { getPercentParseErrorMessage, parsePercentRate } from '../../utils/percentInput';
import {
  executeBulkStatusUpdate,
  formatBulkStatusResultMessage
} from '../../utils/bulkStatusUpdate';
import { LHSE_PENDING_CONFIRMATIONS } from '../../config/lhseConfig';
import type {
  BenefitRequestRecord,
  BusinessTripRecord,
  EmployeeKpiTargetRecord,
  EmployeeRecord,
  EmploymentContract,
  KpiEvaluationRecord,
  KpiProgressCheckinRecord,
  KpiWeightConfigRecord,
  LanguageCode,
  OrganizationalUnit,
  PayrollPolicyRecord,
  PayrollRecordItem,
  SystemSettingRecord,
  TrainingEnrollmentRecord,
  UserProfile
} from '../../types/enterprise';

export const PayrollKpiTrainingTravelModule: React.FC<{
  subTab: 'payroll' | 'payslips' | 'kpi' | 'training' | 'welfare' | 'business-travel';
  profile: UserProfile;
  lang: LanguageCode;
  units?: OrganizationalUnit[];
  selectedDepartment?: string;
  employees: EmployeeRecord[];
  employmentContracts: EmploymentContract[];
  payrollPolicies: PayrollPolicyRecord[];
  payrollRecords: PayrollRecordItem[];
  kpiEvaluations: KpiEvaluationRecord[];
  kpiWeightConfigs?: KpiWeightConfigRecord[];
  employeeKpiTargets?: EmployeeKpiTargetRecord[];
  kpiCheckins?: KpiProgressCheckinRecord[];
  systemSettings?: SystemSettingRecord[];
  trainingEnrollments: TrainingEnrollmentRecord[];
  benefitRequests: BenefitRequestRecord[];
  businessTrips: BusinessTripRecord[];
}> = ({
  subTab,
  profile,
  lang,
  units = [],
  selectedDepartment = 'ALL',
  employees,
  employmentContracts,
  payrollPolicies,
  payrollRecords,
  kpiEvaluations,
  kpiWeightConfigs = [],
  employeeKpiTargets = [],
  kpiCheckins = [],
  systemSettings = [],
  trainingEnrollments,
  benefitRequests,
  businessTrips
}) => {
  const { t } = useTranslation();
  const { pushToast } = useToast();
  const isLo = lang === 'lo';

  const canManagePayroll = ['SUPER_ADMIN', 'PAYROLL_ADMIN'].includes(profile.roleTemplate);
  const canApprovePayroll = ['SUPER_ADMIN', 'PAYROLL_ADMIN', 'FINANCE_REVIEWER'].includes(profile.roleTemplate);
  const canManageHr =
    profile.departmentId !== 'UNASSIGNED' &&
    ['SUPER_ADMIN', 'HR_ADMIN', 'DEPARTMENT_ADMIN'].includes(profile.roleTemplate);

  // Payroll Policy modal — no guessed default tax or social security rates
  const [policyOpen, setPolicyOpen] = React.useState(false);
  const [pNameLo, setPNameLo] = React.useState('');
  const [pNameEn, setPNameEn] = React.useState('');
  const [pTax, setPTax] = React.useState('');
  const [pSso, setPSso] = React.useState('');
  const [runPeriod, setRunPeriod] = React.useState(new Date().toISOString().slice(0, 7));
  const [selectedPayslip, setSelectedPayslip] = React.useState<PayrollRecordItem | null>(null);

  // KPI Evaluation & Weighted Scoring Config modals
  const [kpiOpen, setKpiOpen] = React.useState(false);
  const [weightModalOpen, setWeightModalOpen] = React.useState(false);
  const [weightModalDeptId, setWeightModalDeptId] = React.useState<string | undefined>(undefined);
  const [matrixPreviewDeptId, setMatrixPreviewDeptId] = React.useState<string>(
    selectedDepartment !== 'ALL' ? selectedDepartment : profile.departmentId
  );
  const [kEmpId, setKEmpId] = React.useState('');
  const [kCycleType, setKCycleType] = React.useState<KpiEvaluationRecord['cycleType']>('QUARTERLY');
  const [kCycle, setKCycle] = React.useState('2026-Q2');
  const [kMetricScores, setKMetricScores] = React.useState<Record<string, string>>({});
  const [kpiCycleFilter, setKpiCycleFilter] = React.useState<string>('ALL');
  const [kpiStatusFilter, setKpiStatusFilter] = React.useState<string[]>([]);
  const [kpiViewMode, setKpiViewMode] = React.useState<'CARDS' | 'TABLE'>('CARDS');

  // Quarterly & Monthly Employee Quantitative KPI Targets & Milestone modal/filter state
  const [targetModalOpen, setTargetModalOpen] = React.useState(false);
  const [editingTargetRecord, setEditingTargetRecord] = React.useState<EmployeeKpiTargetRecord | null>(null);
  const [targetModalEmpId, setTargetModalEmpId] = React.useState<string | undefined>(undefined);
  const [targetModalPeriodMode, setTargetModalPeriodMode] = React.useState<KpiTargetPeriodMode>('QUARTERLY');
  const [targetModalYear, setTargetModalYear] = React.useState<number | undefined>(undefined);
  const [targetModalMonth, setTargetModalMonth] = React.useState<number | undefined>(undefined);
  const [targetPeriodFilter, setTargetPeriodFilter] = React.useState<'ALL' | 'MONTHLY' | 'QUARTERLY'>('ALL');
  const [targetCycleFilter, setTargetCycleFilter] = React.useState<string>('ALL');
  const [targetStatusFilter, setTargetStatusFilter] = React.useState<string[]>([]);
  const [reviewingCheckin, setReviewingCheckin] = React.useState<KpiProgressCheckinRecord | null>(null);
  const orgMilestoneAlertConfig = React.useMemo(
    () => resolveKpiMilestoneAlertConfig(systemSettings),
    [systemSettings]
  );
  const [milestoneAlertLeadDays, setMilestoneAlertLeadDays] = React.useState<number>(
    orgMilestoneAlertConfig.leadDays
  );
  const [sendingAlertKeys, setSendingAlertKeys] = React.useState<Set<string>>(() => new Set());
  const [sentAlertKeys, setSentAlertKeys] = React.useState<Set<string>>(() => new Set());
  const [bulkSendingAlerts, setBulkSendingAlerts] = React.useState(false);

  React.useEffect(() => {
    setMilestoneAlertLeadDays(orgMilestoneAlertConfig.leadDays);
  }, [orgMilestoneAlertConfig.leadDays]);

  // Training modal
  const [trnOpen, setTrnOpen] = React.useState(false);
  const [trnEmpId, setTrnEmpId] = React.useState('');
  const [trnTitleLo, setTrnTitleLo] = React.useState('');
  const [trnTitleEn, setTrnTitleEn] = React.useState('');
  const [trnProvider, setTrnProvider] = React.useState('');
  const [trnCost, setTrnCost] = React.useState('');
  const [trnExpiry, setTrnExpiry] = React.useState('');

  // Welfare modal
  const [welOpen, setWelOpen] = React.useState(false);
  const [welType, setWelType] = React.useState('MEDICAL');
  const [welTitleLo, setWelTitleLo] = React.useState('');
  const [welTitleEn, setWelTitleEn] = React.useState('');
  const [welAmount, setWelAmount] = React.useState('');

  // Business Travel modal
  const [tripOpen, setTripOpen] = React.useState(false);
  const [tripPurpose, setTripPurpose] = React.useState('');
  const [tripDest, setTripDest] = React.useState('');
  const [tripDep, setTripDep] = React.useState(new Date().toISOString().slice(0, 10));
  const [tripRet, setTripRet] = React.useState(new Date().toISOString().slice(0, 10));
  const [tripBudget, setTripBudget] = React.useState('');
  const [tripNeedVehicle, setTripNeedVehicle] = React.useState(false);

  const selfEmp = employees.find(
    (e) =>
      e.linkedUserId === profile.uid ||
      (Boolean(profile.email) && Boolean(e.email) && e.email!.toLowerCase() === profile.email.toLowerCase())
  );
  const approvedPolicy = payrollPolicies.find((p) => p.approvalStatus === 'APPROVED');

  // Keep matrix preview department aligned with global department filter
  React.useEffect(() => {
    if (selectedDepartment && selectedDepartment !== 'ALL') {
      setMatrixPreviewDeptId(selectedDepartment);
    } else if (!matrixPreviewDeptId) {
      setMatrixPreviewDeptId(units[0]?.id || profile.departmentId);
    }
  }, [selectedDepartment, units, profile.departmentId, matrixPreviewDeptId]);

  const activeMatrixTemplate = React.useMemo(
    () => resolveActiveKpiWeightConfig(kpiWeightConfigs, matrixPreviewDeptId || profile.departmentId),
    [kpiWeightConfigs, matrixPreviewDeptId, profile.departmentId]
  );

  const selectedEvalEmployee = React.useMemo(
    () => employees.find((emp) => emp.id === kEmpId) || selfEmp,
    [employees, kEmpId, selfEmp]
  );

  const activeEvalTemplate = React.useMemo(
    () => resolveActiveKpiWeightConfig(kpiWeightConfigs, selectedEvalEmployee?.departmentId || profile.departmentId),
    [kpiWeightConfigs, selectedEvalEmployee?.departmentId, profile.departmentId]
  );

  // Initialize score map whenever the KPI evaluation modal opens or target employee's template changes
  React.useEffect(() => {
    if (!kpiOpen) return;
    setKMetricScores((prev) => {
      const next: Record<string, string> = {};
      activeEvalTemplate.metrics.forEach((m) => {
        next[m.id] = prev[m.id] !== undefined ? prev[m.id] : '85';
      });
      return next;
    });
  }, [kpiOpen, activeEvalTemplate]);

  const liveEvalPreview = React.useMemo(() => {
    const numericMap: Record<string, number> = {};
    activeEvalTemplate.metrics.forEach((m) => {
      numericMap[m.id] = Number(kMetricScores[m.id] ?? 0) || 0;
    });
    return computeWeightedKpiScore(activeEvalTemplate.metrics, numericMap);
  }, [activeEvalTemplate, kMetricScores]);

  const openWeightConfigForDept = (deptId?: string) => {
    setWeightModalDeptId(deptId || (selectedDepartment !== 'ALL' ? selectedDepartment : matrixPreviewDeptId || profile.departmentId));
    setWeightModalOpen(true);
  };

  const availableKpiCycles = React.useMemo(() => {
    const unique = new Set<string>();
    kpiEvaluations.forEach((rec) => {
      if (rec.cycleLabel && rec.cycleLabel.trim()) {
        unique.add(rec.cycleLabel.trim());
      }
    });
    return Array.from(unique).sort((a, b) => b.localeCompare(a));
  }, [kpiEvaluations]);

  const kpiEvalStatusOptions = React.useMemo(() => {
    const cycleScoped =
      kpiCycleFilter === 'ALL'
        ? kpiEvaluations
        : kpiEvaluations.filter((rec) => rec.cycleLabel === kpiCycleFilter);
    return buildDynamicStatusOptions(cycleScoped, {
      getStatus: (rec) => rec.status,
      lang,
      knownStatuses: (
        ['FINAL_APPROVED', 'SUPERVISOR_REVIEW', 'HR_REVIEW', 'SELF_ASSESSED', 'DRAFT', 'APPEALED'] as const
      ).map((st) => ({ value: st, label: translateStatus(st, lang) })),
      includeZeroCountKnown: true,
      selectedValues: kpiStatusFilter
    });
  }, [kpiEvaluations, kpiCycleFilter, lang, kpiStatusFilter]);

  const filteredKpiEvaluations = React.useMemo(() => {
    return kpiEvaluations.filter((rec) => {
      if (kpiCycleFilter !== 'ALL' && rec.cycleLabel !== kpiCycleFilter) return false;
      if (kpiStatusFilter.length > 0 && !kpiStatusFilter.includes(rec.status)) return false;
      return true;
    });
  }, [kpiEvaluations, kpiCycleFilter, kpiStatusFilter]);

  const handleExportKpiCsv = async () => {
    const exported = buildKpiEvaluationsCsvExport({
      evaluations: kpiEvaluations,
      employees,
      units,
      lang,
      cycleFilter: kpiCycleFilter,
      statusFilter: kpiStatusFilter,
      selectedDepartment
    });

    if (exported.exportedCount === 0) {
      pushToast(
        'info',
        isLo ? 'ບໍ່ມີຂໍ້ມູນການປະເມີນ KPI ທີ່ຕົງກັບຕົວກອງເພື່ອສົ່ງອອກ' : 'No KPI evaluations match the current filter to export'
      );
      return;
    }

    exportRowsToCsv(exported.filename, exported.headers, exported.rows);

    try {
      await writeAuditLog(
        profile,
        'KPI_EVALUATIONS_EXPORTED_CSV',
        'KPI_EVALUATION',
        exported.filename,
        'SUCCESS',
        `Exported ${exported.exportedCount} KPI records (cycle=${kpiCycleFilter}, status=${kpiStatusFilter.length > 0 ? kpiStatusFilter.join(',') : 'ALL'})`,
        selectedDepartment !== 'ALL' ? selectedDepartment : profile.departmentId
      );
    } catch {
      // Non-blocking audit log fallback if offline
    }

    pushToast(
      'success',
      isLo
        ? `ສົ່ງອອກຂໍ້ມູນການປະເມີນ KPI ສຳເລັດ ${exported.exportedCount} ລາຍການ (${exported.filename})`
        : `Exported ${exported.exportedCount} KPI evaluations to ${exported.filename}`
    );
  };

  const availableTargetCycles = React.useMemo(() => {
    const unique = new Set<string>();
    employeeKpiTargets.forEach((plan) => {
      if (plan.cycleLabel && plan.cycleLabel.trim()) {
        unique.add(plan.cycleLabel.trim());
      }
    });
    return Array.from(unique).sort((a, b) => b.localeCompare(a));
  }, [employeeKpiTargets]);

  const openMonthlyTargetModal = React.useCallback(
    (empId?: string, preferredCycle?: string, existingPlan?: EmployeeKpiTargetRecord | null) => {
      if (existingPlan) {
        const parsed = parseMonthlyCycleLabel(existingPlan.cycleLabel);
        setEditingTargetRecord(existingPlan);
        setTargetModalEmpId(existingPlan.employeeId);
        setTargetModalPeriodMode(parsed ? 'MONTHLY' : 'QUARTERLY');
        setTargetModalYear(existingPlan.fiscalYear);
        setTargetModalMonth(parsed?.month);
        setTargetModalOpen(true);
        return;
      }

      const parsedPreferred = preferredCycle ? parseMonthlyCycleLabel(preferredCycle) : null;
      const fallback = getCurrentFiscalMonth();
      setEditingTargetRecord(null);
      setTargetModalEmpId(empId);
      setTargetModalPeriodMode('MONTHLY');
      setTargetModalYear(parsedPreferred?.fiscalYear ?? fallback.fiscalYear);
      setTargetModalMonth(parsedPreferred?.month ?? fallback.month);
      setTargetModalOpen(true);
    },
    []
  );

  const targetStatusOptions = React.useMemo(() => {
    const baseTargets = employeeKpiTargets
      .filter((plan) => plan.status !== 'ARCHIVED')
      .filter((plan) => {
        if (selectedDepartment !== 'ALL' && plan.departmentId !== selectedDepartment) return false;
        const planIsMonthly = isMonthlyCycleLabel(plan.cycleLabel);
        if (targetPeriodFilter === 'MONTHLY' && !planIsMonthly) return false;
        if (targetPeriodFilter === 'QUARTERLY' && planIsMonthly) return false;
        if (targetCycleFilter !== 'ALL' && plan.cycleLabel !== targetCycleFilter) return false;
        return true;
      });
    return buildDynamicStatusOptions(baseTargets, {
      getStatus: (plan) => plan.status,
      lang,
      knownStatuses: (['DRAFT', 'ASSIGNED', 'IN_PROGRESS', 'COMPLETED'] as const).map((st) => ({
        value: st,
        label: translateStatus(st, lang)
      })),
      includeZeroCountKnown: true,
      selectedValues: targetStatusFilter
    });
  }, [employeeKpiTargets, selectedDepartment, targetPeriodFilter, targetCycleFilter, lang, targetStatusFilter]);

  const filteredEmployeeKpiTargets = React.useMemo(() => {
    return employeeKpiTargets
      .filter((plan) => plan.status !== 'ARCHIVED')
      .filter((plan) => {
        if (selectedDepartment !== 'ALL' && plan.departmentId !== selectedDepartment) return false;
        const planIsMonthly = isMonthlyCycleLabel(plan.cycleLabel);
        if (targetPeriodFilter === 'MONTHLY' && !planIsMonthly) return false;
        if (targetPeriodFilter === 'QUARTERLY' && planIsMonthly) return false;
        if (targetCycleFilter !== 'ALL' && plan.cycleLabel !== targetCycleFilter) return false;
        if (targetStatusFilter.length > 0 && !targetStatusFilter.includes(plan.status)) return false;
        return true;
      })
      .sort((a, b) => b.cycleLabel.localeCompare(a.cycleLabel));
  }, [employeeKpiTargets, selectedDepartment, targetPeriodFilter, targetCycleFilter, targetStatusFilter]);

  const scopedPendingKpiCheckins = React.useMemo(() => {
    return kpiCheckins
      .filter((kc) => kc.status === 'SUBMITTED')
      .filter((kc) => selectedDepartment === 'ALL' || kc.departmentId === selectedDepartment)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [kpiCheckins, selectedDepartment]);

  const approachingMonthlyMilestones = React.useMemo(
    () =>
      findApproachingMonthlyKpiMilestones({
        targetPlans: employeeKpiTargets,
        employees,
        leadDays: milestoneAlertLeadDays,
        departmentFilter: selectedDepartment
      }),
    [employeeKpiTargets, employees, milestoneAlertLeadDays, selectedDepartment]
  );

  const handleSendMilestoneAlert = async (alert: MonthlyKpiMilestoneAlert) => {
    if (!canManageHr || !alert.linkedUserId) return;
    setSendingAlertKeys((prev) => new Set(prev).add(alert.alertKey));
    try {
      const copy = buildMilestoneAlertNotificationCopy(alert, true);
      const idempotencyKey = buildMilestoneAlertIdempotencyKey(
        alert,
        alert.linkedUserId,
        String(Date.now())
      );
      await createNotification(
        profile,
        alert.linkedUserId,
        alert.departmentId || profile.departmentId,
        'KPI_MILESTONE_DEADLINE',
        copy.titleLo,
        copy.titleEn,
        'portal',
        idempotencyKey
      );
      await writeAuditLog(
        profile,
        'KPI_MILESTONE_DEADLINE_ALERT_SENT',
        'EMPLOYEE_KPI_TARGET',
        alert.planId,
        'SUCCESS',
        `Sent deadline reminder for ${alert.cycleLabel} milestone "${alert.milestoneTitleEn}" (due ${alert.dueDate}) to ${alert.employeeCode}`,
        alert.departmentId
      );
      setSentAlertKeys((prev) => new Set(prev).add(alert.alertKey));
      pushToast(
        'success',
        isLo
          ? `ສົ່ງການແຈ້ງເຕືອນກຳນົດ Milestone ໄປຫາ ${alert.employeeNameLo} ສຳເລັດ`
          : `Sent milestone deadline alert to ${alert.employeeNameEn}`
      );
    } catch {
      pushToast(
        'error',
        isLo ? 'ບໍ່ສາມາດສົ່ງການແຈ້ງເຕືອນໄດ້' : 'Unable to send milestone deadline alert'
      );
    } finally {
      setSendingAlertKeys((prev) => {
        const next = new Set(prev);
        next.delete(alert.alertKey);
        return next;
      });
    }
  };

  const handleSendAllMilestoneAlerts = async () => {
    if (!canManageHr || bulkSendingAlerts) return;
    const targets = approachingMonthlyMilestones.filter(
      (a) => Boolean(a.linkedUserId) && !sentAlertKeys.has(a.alertKey)
    );
    if (targets.length === 0) return;
    setBulkSendingAlerts(true);
    let sentCount = 0;
    try {
      for (const alert of targets.slice(0, 15)) {
        if (!alert.linkedUserId) continue;
        const copy = buildMilestoneAlertNotificationCopy(alert, true);
        const idempotencyKey = buildMilestoneAlertIdempotencyKey(
          alert,
          alert.linkedUserId,
          `${Date.now()}${sentCount}`
        );
        try {
          await createNotification(
            profile,
            alert.linkedUserId,
            alert.departmentId || profile.departmentId,
            'KPI_MILESTONE_DEADLINE',
            copy.titleLo,
            copy.titleEn,
            'portal',
            idempotencyKey
          );
          setSentAlertKeys((prev) => new Set(prev).add(alert.alertKey));
          sentCount += 1;
        } catch {
          // Continue dispatching remaining alerts
        }
      }
      if (sentCount > 0) {
        await writeAuditLog(
          profile,
          'KPI_MILESTONE_DEADLINE_BULK_ALERTS_SENT',
          'EMPLOYEE_KPI_TARGET',
          `bulk-${Date.now()}`,
          'SUCCESS',
          `Dispatched ${sentCount} monthly KPI milestone deadline reminders (window=${milestoneAlertLeadDays}d)`,
          selectedDepartment !== 'ALL' ? selectedDepartment : profile.departmentId
        );
        pushToast(
          'success',
          isLo
            ? `ສົ່ງການແຈ້ງເຕືອນກຳນົດ Milestone ໃຫ້ພະນັກງານ ${sentCount} ລາຍການສຳເລັດ`
            : `Sent ${sentCount} monthly KPI milestone deadline alerts`
        );
      }
    } finally {
      setBulkSendingAlerts(false);
    }
  };

  const matchingEvalTargetPlan = React.useMemo(() => {
    const targetEmpId = selectedEvalEmployee?.id;
    if (!targetEmpId) return undefined;
    return employeeKpiTargets.find(
      (p) =>
        p.employeeId === targetEmpId &&
        p.status !== 'ARCHIVED' &&
        p.cycleLabel.toUpperCase() === kCycle.trim().toUpperCase()
    );
  }, [employeeKpiTargets, selectedEvalEmployee?.id, kCycle]);

  const applyQuantitativePlanToEvaluation = (plan: EmployeeKpiTargetRecord) => {
    const next: Record<string, string> = {};
    activeEvalTemplate.metrics.forEach((m) => {
      const catTargets = plan.targets.filter((t) => t.category === m.category);
      if (catTargets.length > 0) {
        const wSum = catTargets.reduce((acc, t) => acc + (t.weightPercent || 0), 0);
        const weightedPct =
          wSum > 0
            ? catTargets.reduce(
                (acc, t) => acc + Math.min(100, computeSingleTargetAttainment(t)) * (t.weightPercent || 0),
                0
              ) / wSum
            : plan.overallAttainmentPercent;
        next[m.id] = String(Math.round(Math.min(100, weightedPct) * 10) / 10);
      } else {
        next[m.id] = String(Math.round(Math.min(100, plan.overallAttainmentPercent) * 10) / 10);
      }
    });
    setKMetricScores(next);
    pushToast(
      'info',
      isLo
        ? `ດຶງຄະແນນຜົນສຳເລັດຈາກເປົ້າໝາຍ ${plan.cycleLabel} ແລ້ວ`
        : `Imported quantitative attainment from ${plan.cycleLabel} target plan`
    );
  };

  const handleExportEmployeeTargetsCsv = async () => {
    if (filteredEmployeeKpiTargets.length === 0) return;
    const filename = `lhse-quarterly-kpi-targets-${new Date().toISOString().slice(0, 10)}.csv`;
    const headers = [
      'Cycle',
      'EmployeeCode',
      'EmployeeName',
      'Department',
      'Status',
      'QuantitativeTargetsCount',
      'TargetWeightTotalPct',
      'WeightedAttainmentPct',
      'MilestonesCount',
      'MilestoneWeightTotalPct',
      'MilestoneProgressPct',
      'QuantitativeTargetsSummary',
      'MilestonesSummary'
    ];
    const rows = filteredEmployeeKpiTargets.map((plan) => {
      const emp = employees.find((e) => e.id === plan.employeeId);
      const empName = isLo ? emp?.fullNameLo || plan.employeeId : emp?.fullNameEn || emp?.fullNameLo || plan.employeeId;
      const targetSummary = plan.targets
        .map((t) => `${isLo ? t.titleLo : t.titleEn}: ${t.actualNumeric ?? 0}/${t.targetNumeric} ${t.unit} (${t.weightPercent}%)`)
        .join(' | ');
      const milestoneSummary = plan.milestones
        .map((m) => `M${m.quarterMonth} (${m.dueDate}): ${m.completionPercent}% [${m.weightPercent}%]`)
        .join(' | ');
      return [
        plan.cycleLabel,
        emp?.employeeCode || plan.employeeId,
        empName,
        formatDepartmentCode(plan.departmentId),
        plan.status,
        plan.targets.length,
        plan.totalTargetWeightPercent,
        plan.overallAttainmentPercent,
        plan.milestones.length,
        plan.totalMilestoneWeightPercent,
        plan.milestoneProgressPercent,
        targetSummary,
        milestoneSummary
      ];
    });

    exportRowsToCsv(filename, headers, rows);
    try {
      await writeAuditLog(
        profile,
        'EMPLOYEE_KPI_TARGETS_EXPORTED_CSV',
        'EMPLOYEE_KPI_TARGET',
        filename,
        'SUCCESS',
        `Exported ${filteredEmployeeKpiTargets.length} quarterly employee KPI target plans`,
        selectedDepartment !== 'ALL' ? selectedDepartment : profile.departmentId
      );
    } catch {
      // Non-blocking audit log fallback
    }
    pushToast(
      'success',
      isLo
        ? `ສົ່ງອອກເປົ້າໝາຍ KPI ປະຈຳໄຕມາດ ${filteredEmployeeKpiTargets.length} ລາຍການແລ້ວ`
        : `Exported ${filteredEmployeeKpiTargets.length} quarterly KPI target plans`
    );
  };

  const handleCreatePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManagePayroll) return;
    if (!pNameLo.trim() || !pNameEn.trim()) {
      pushToast(
        'error',
        isLo
          ? 'ກະລຸນາປ້ອນຊື່ນະໂຍບາຍທັງພາສາລາວ ແລະ ພາສາອັງກິດແຍກກັນ'
          : 'Both Lao and English policy names are required'
      );
      return;
    }
    const taxRes = parsePercentRate(pTax);
    if (!taxRes.ok || taxRes.value === null) {
      pushToast('error', getPercentParseErrorMessage(taxRes.errorCode, isLo ? 'ອັດຕາອາກອນ (%)' : 'Tax Rate (%)', lang));
      return;
    }
    const ssoRes = parsePercentRate(pSso);
    if (!ssoRes.ok || ssoRes.value === null) {
      pushToast('error', getPercentParseErrorMessage(ssoRes.errorCode, isLo ? 'ອັດຕາປະກັນສັງຄົມ (%)' : 'Social Security Rate (%)', lang));
      return;
    }

    const id = `pol-${Date.now()}`;
    await saveScopedDoc('payroll_policies', id, {
      id,
      organizationId: 'LHSE',
      departmentId: profile.departmentId,
      nameLo: pNameLo.trim(),
      nameEn: pNameEn.trim(),
      taxRatePercent: taxRes.value,
      socialSecurityRatePercent: ssoRes.value,
      overtimeMultiplier: 0,
      effectiveDate: new Date().toISOString().slice(0, 10),
      approvalStatus: 'NEEDS_APPROVAL',
      createdAt: new Date().toISOString(),
      createdBy: profile.uid,
      version: 1
    });
    await writeAuditLog(profile, 'PAYROLL_POLICY_CREATED', 'PAYROLL_POLICY', id, 'SUCCESS', pNameLo.trim());
    pushToast('info', isLo ? 'ບັນທຶກນະໂຍບາຍເງິນເດືອນແລ້ວ (ລໍຖ້າການກວດສອບ ແລະ ອະນຸມັດ)' : 'Payroll policy saved as NEEDS_APPROVAL until authorized review');
    setPNameLo('');
    setPNameEn('');
    setPTax('');
    setPSso('');
    setPolicyOpen(false);
  };

  const handleApprovePolicy = async (pol: PayrollPolicyRecord) => {
    if (!canApprovePayroll) return;
    if (pol.createdBy === profile.uid && profile.roleTemplate !== 'SUPER_ADMIN') {
      pushToast('error', isLo ? 'ຫຼັກການກວດສອບສອງຂັ້ນ: ຜູ້ສ້າງນະໂຍບາຍບໍ່ສາມາດອະນຸມັດດ້ວຍຕົນເອງໄດ້' : 'Maker-checker enforcement: policy creator cannot self-approve');
      return;
    }
    await updateScopedDoc('payroll_policies', pol.id, {
      approvalStatus: 'APPROVED',
      approvedBy: profile.uid,
      version: (pol.version || 1) + 1
    });
    await writeAuditLog(profile, 'PAYROLL_POLICY_APPROVED', 'PAYROLL_POLICY', pol.id, 'SUCCESS', pol.nameLo);
    pushToast('success', isLo ? 'ອະນຸມັດນະໂຍບາຍເງິນເດືອນເພື່ອນຳໃຊ້ຄິດໄລ່ແລ້ວ' : 'Payroll policy approved for calculation');
  };

  const handleRunPayrollForEmployees = async () => {
    if (!canManagePayroll) return;
    if (!approvedPolicy) {
      pushToast('error', isLo ? 'ຕ້ອງມີນະໂຍບາຍເງິນເດືອນທີ່ອະນຸມັດແລ້ວກ່ອນຄິດໄລ່ເງິນເດືອນ' : 'Approved payroll policy required before calculating payroll');
      return;
    }
    const activeEmps = employees.filter((e) => e.employmentStatus === 'ACTIVE');
    if (activeEmps.length === 0) {
      pushToast('info', isLo ? 'ບໍ່ມີພະນັກງານທີ່ກຳລັງປະຕິບັດງານໃນຂອບເຂດເພື່ອຄິດໄລ່' : 'No active employees in scoped registry to calculate');
      return;
    }
    let created = 0;
    const missingSalaryNames: string[] = [];
    for (const emp of activeEmps) {
      const contract = employmentContracts.find((c) => c.employeeId === emp.id && c.status === 'ACTIVE');
      const baseSalaryLak = contract?.baseSalaryLak ?? 0;
      if (!contract || baseSalaryLak <= 0) {
        missingSalaryNames.push(emp.employeeCode || emp.fullNameLo);
        continue;
      }

      const idempotencyKey = `pay-calc-${runPeriod}-${emp.id}-${approvedPolicy.id}`;
      // LHSE No-Overtime Policy: overtime pay is permanently excluded (0 LAK)
      const calc = await apiFetch<{
        grossEarningsLak: number;
        taxLak: number;
        socialSecurityLak: number;
        netSalaryLak: number;
      }>('/api/v1/payroll/calculate', profile, {
        method: 'POST',
        headers: { 'Idempotency-Key': idempotencyKey },
        body: JSON.stringify({
          departmentId: emp.departmentId,
          policyId: approvedPolicy.id,
          policyApproved: approvedPolicy.approvalStatus === 'APPROVED',
          baseSalaryLak,
          allowancesLak: 0,
          approvedOtLak: 0,
          bonusesLak: 0,
          deductionsLak: 0,
          taxRatePercent: approvedPolicy.taxRatePercent,
          socialSecurityRatePercent: approvedPolicy.socialSecurityRatePercent
        })
      });

      const docId = `pay-${runPeriod}-${emp.id}`;
      await saveScopedDoc('payroll_records', docId, {
        id: docId,
        organizationId: 'LHSE',
        departmentId: emp.departmentId,
        employeeId: emp.id,
        linkedUserId: emp.linkedUserId || '',
        periodCode: runPeriod,
        policyId: approvedPolicy.id,
        baseSalaryLak,
        allowancesLak: 0,
        approvedOtLak: 0,
        bonusesLak: 0,
        grossEarningsLak: calc.grossEarningsLak,
        deductionsLak: 0,
        taxLak: calc.taxLak,
        socialSecurityLak: calc.socialSecurityLak,
        netSalaryLak: calc.netSalaryLak,
        status: 'CALCULATED',
        createdAt: new Date().toISOString(),
        createdBy: profile.uid,
        version: 1
      });
      created++;
    }
    await writeAuditLog(
      profile,
      'PAYROLL_CALCULATED',
      'PAYROLL',
      runPeriod,
      'SUCCESS',
      `Calculated ${created} payslips (policy=${approvedPolicy.id}; skipped missing salary=${missingSalaryNames.length})`
    );
    if (missingSalaryNames.length > 0) {
      pushToast(
        'info',
        isLo
          ? `ຄິດໄລ່ສຳເລັດ ${created} ຄົນ — ຂ້າມ ${missingSalaryNames.length} ຄົນທີ່ຍັງບໍ່ມີສັນຍາເງິນເດືອນ (>0 ₭): ${missingSalaryNames.slice(0, 5).join(', ')}`
          : `Calculated ${created} payslip(s) — skipped ${missingSalaryNames.length} employee(s) missing active salary > 0 LAK: ${missingSalaryNames.slice(0, 5).join(', ')}`
      );
    } else {
      pushToast('success', isLo ? `ຄິດໄລ່ເງິນເດືອນສຳເລັດ ${created} ລາຍການ ສຳລັບງວດ ${runPeriod}` : `Calculated ${created} payroll records for ${runPeriod}`);
    }
  };

  const commitHrmWorkflowApproval = async (params: {
    module: 'PAYROLL' | 'KPI' | 'BENEFIT';
    collection: 'payroll_records' | 'kpi_evaluations' | 'benefit_requests';
    recordId: string;
    expectedVersion: number;
    successMessage: string;
  }) => {
    const idempotencyKey = `hrm-${params.module}-${params.recordId}-APPROVE-v${params.expectedVersion}-${Date.now()}`;
    try {
      await apiFetch<{ allowed: boolean; committed?: boolean; nextStatus?: string }>(
        '/api/v1/workflows/commit',
        profile,
        {
          method: 'POST',
          headers: { 'Idempotency-Key': idempotencyKey },
          body: JSON.stringify({
            module: params.module,
            collection: params.collection,
            recordId: params.recordId,
            action: 'APPROVE',
            expectedVersion: params.expectedVersion,
            idempotencyKey
          })
        }
      );
      pushToast('success', params.successMessage);
    } catch (err) {
      pushToast(
        'error',
        err instanceof Error
          ? err.message
          : isLo
          ? 'ບໍ່ສາມາດຢືນຢັນການອະນຸມັດໄດ້'
          : 'Workflow approval commit failed'
      );
    }
  };

  const handlePayrollTransition = async (rec: PayrollRecordItem, nextStatus: PayrollRecordItem['status']) => {
    if (nextStatus === 'APPROVED') {
      await commitHrmWorkflowApproval({
        module: 'PAYROLL',
        collection: 'payroll_records',
        recordId: rec.id,
        expectedVersion: rec.version || 1,
        successMessage: isLo
          ? `ອະນຸມັດລາຍການເງິນເດືອນງວດ ${rec.periodCode} ສຳເລັດ`
          : `Payroll record ${rec.periodCode} approved`
      });
      return;
    }
    await updateScopedDoc('payroll_records', rec.id, {
      status: nextStatus,
      approvedBy: rec.approvedBy || '',
      updatedAt: new Date().toISOString(),
      version: (rec.version || 1) + 1
    });
    await writeAuditLog(profile, `PAYROLL_${nextStatus}`, 'PAYROLL', rec.id, 'SUCCESS', rec.periodCode, rec.departmentId);
    pushToast('success', isLo ? `ອັບເດດສະຖານະເງິນເດືອນເປັນ: ${translateStatus(nextStatus, lang)}` : `Payroll record updated to ${nextStatus}`);
  };

  const handleSaveKpi = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetEmp = selectedEvalEmployee;
    const indicators = activeEvalTemplate.metrics.map((m) => {
      const scoreNum = Math.max(0, Math.min(100, Number(kMetricScores[m.id] ?? 0) || 0));
      return {
        metricId: m.id,
        name: getMetricDisplayName(m, lang),
        category: m.category,
        weightPercent: m.weightPercent,
        targetValue: m.targetValue || '100%',
        selfScore: scoreNum,
        supervisorScore: scoreNum
      };
    });
    try {
      const calc = await apiFetch<{ weightedScore: number }>('/api/v1/kpi/calculate', profile, {
        method: 'POST',
        body: JSON.stringify({
          indicators: indicators.map((i) => ({ name: i.name, weightPercent: i.weightPercent, score: i.supervisorScore }))
        })
      });
      const id = `kpi-${Date.now()}`;
      const payload: Record<string, unknown> = {
        id,
        organizationId: 'LHSE',
        departmentId: targetEmp?.departmentId || profile.departmentId,
        employeeId: targetEmp?.id || profile.uid,
        linkedUserId: targetEmp?.linkedUserId || profile.uid,
        cycleType: kCycleType,
        cycleLabel: kCycle.trim(),
        indicators,
        weightedScore: calc.weightedScore,
        status: 'SUPERVISOR_REVIEW',
        createdAt: new Date().toISOString(),
        createdBy: profile.uid,
        version: 1
      };
      if (activeEvalTemplate.configId) {
        payload.weightConfigId = activeEvalTemplate.configId;
        payload.weightConfigVersion = activeEvalTemplate.version || 1;
      }
      await saveScopedDoc('kpi_evaluations', id, payload);
      await writeAuditLog(
        profile,
        'KPI_EVALUATION_CREATED',
        'KPI_EVALUATION',
        id,
        'SUCCESS',
        `${kCycle.trim()} · ${indicators.length} metrics · weighted ${calc.weightedScore}`,
        targetEmp?.departmentId || profile.departmentId
      );
      pushToast('success', isLo ? `ບັນທຶກການປະເມີນຜົນງານສຳເລັດ (ຄະແນນຖ່ວງນ້ຳໜັກ: ${calc.weightedScore})` : `KPI Evaluation recorded (weighted score: ${calc.weightedScore})`);
      setKpiOpen(false);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : isLo ? 'ການຄິດໄລ່ຄະແນນປະເມີນຜິດພາດ' : 'KPI calculation failed');
    }
  };

  const handleSaveTraining = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!trnTitleLo.trim() || !trnTitleEn.trim()) {
      pushToast('error', isLo ? 'ກະລຸນາປ້ອນຊື່ຫຼັກສູດທັງພາສາລາວ ແລະ ພາສາອັງກິດ' : 'Both Lao and English course titles are required');
      return;
    }
    const costRes = parseWholeKipLak(trnCost, { allowZero: true });
    if (!costRes.ok || costRes.value === null) {
      pushToast('error', getMoneyParseErrorMessage(costRes.errorCode, isLo ? 'ຄ່າໃຊ້ຈ່າຍຝຶກອົບຮົມ (ກີບ)' : 'Training Cost (LAK)', lang));
      return;
    }
    const targetEmp = employees.find((emp) => emp.id === trnEmpId) || selfEmp;
    const id = `trn-${Date.now()}`;
    await saveScopedDoc('training_enrollments', id, {
      id,
      organizationId: 'LHSE',
      departmentId: targetEmp?.departmentId || profile.departmentId,
      employeeId: targetEmp?.id || profile.uid,
      courseTitleLo: trnTitleLo.trim(),
      courseTitleEn: trnTitleEn.trim(),
      providerName: trnProvider.trim(),
      costLak: costRes.value,
      certificateExpiry: trnExpiry || '',
      status: 'NOMINATED',
      createdAt: new Date().toISOString(),
      createdBy: profile.uid,
      version: 1
    });
    pushToast('success', isLo ? 'ບັນທຶກການສະເໜີຊື່ຝຶກອົບຮົມສຳເລັດແລ້ວ' : 'Training nomination recorded');
    setTrnTitleLo('');
    setTrnTitleEn('');
    setTrnCost('');
    setTrnOpen(false);
  };

  const handleSaveWelfare = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!welTitleLo.trim() || !welTitleEn.trim()) {
      pushToast('error', isLo ? 'ກະລຸນາປ້ອນຫົວຂໍ້ຄຳຮ້ອງທັງພາສາລາວ ແລະ ພາສາອັງກິດ' : 'Both Lao and English claim titles are required');
      return;
    }
    const amountRes = parseWholeKipLak(welAmount, { requirePositive: true });
    if (!amountRes.ok || amountRes.value === null) {
      pushToast('error', getMoneyParseErrorMessage(amountRes.errorCode, isLo ? 'ຈຳນວນເງິນສະຫວັດດີການ (ກີບ)' : 'Welfare Claim Amount (LAK)', lang));
      return;
    }
    const id = `ben-${Date.now()}`;
    await saveScopedDoc('benefit_requests', id, {
      id,
      organizationId: 'LHSE',
      departmentId: selfEmp?.departmentId || profile.departmentId,
      employeeId: selfEmp?.id || profile.uid,
      benefitTypeCode: welType,
      titleLo: welTitleLo.trim(),
      titleEn: welTitleEn.trim(),
      amountLak: amountRes.value,
      status: 'SUBMITTED',
      createdAt: new Date().toISOString(),
      createdBy: profile.uid,
      version: 1
    });
    pushToast('success', isLo ? 'ສົ່ງຄຳຮ້ອງເບີກສະຫວັດດີການສຳເລັດແລ້ວ' : 'Welfare benefit claim submitted');
    setWelTitleLo('');
    setWelTitleEn('');
    setWelAmount('');
    setWelOpen(false);
  };

  const handleSaveTrip = async (e: React.FormEvent) => {
    e.preventDefault();
    const budgetRes = parseWholeKipLak(tripBudget, { requirePositive: true });
    if (!budgetRes.ok || budgetRes.value === null) {
      pushToast('error', getMoneyParseErrorMessage(budgetRes.errorCode, isLo ? 'ງົບປະມານເດີນທາງ (ກີບ)' : 'Travel Budget (LAK)', lang));
      return;
    }
    const id = `trp-${Date.now()}`;
    const dept = selfEmp?.departmentId || profile.departmentId;
    await saveScopedDoc('business_trips', id, {
      id,
      organizationId: 'LHSE',
      departmentId: dept,
      leadEmployeeId: selfEmp?.id || profile.uid,
      purpose: tripPurpose.trim(),
      destination: tripDest.trim(),
      departureDate: tripDep,
      returnDate: tripRet,
      estimatedBudgetLak: budgetRes.value,
      fleetRequestStatus: tripNeedVehicle ? 'PENDING_FLEET_MODULE' : 'NOT_NEEDED',
      status: 'SUBMITTED',
      createdAt: new Date().toISOString(),
      createdBy: profile.uid,
      version: 1
    });
    if (tripNeedVehicle) {
      await emitIntegrationEvent(profile, 'business-travel', 'fleet', 'TRIP_REQUIRES_VEHICLE', id, 'pending-booking', dept);
    }
    pushToast('success', isLo ? 'ສົ່ງຄຳຮ້ອງເດີນທາງໄປວຽກສຳເລັດແລ້ວ' : 'Business travel request submitted');
    setTripBudget('');
    setTripOpen(false);
  };

  const payrollCols: Array<ColumnDef<PayrollRecordItem>> = [
    { key: 'period', header: isLo ? 'ງວດເດືອນ' : 'Period', sortValue: (r) => r.periodCode, render: (r) => <span className="font-mono-tabular font-semibold">{r.periodCode}</span> },
    { key: 'emp', header: isLo ? 'ພະນັກງານ' : 'Employee', render: (r) => employees.find((e) => e.id === r.employeeId)?.fullNameLo || r.employeeId },
    {
      key: 'gross',
      header: isLo ? 'ລາຍຮັບລວມ (ກີບ)' : 'Gross (LAK)',
      align: 'right',
      render: (r) => (profile.canViewSensitive || r.linkedUserId === profile.uid ? formatCurrencyLak(r.grossEarningsLak, lang) : t('common.unauthorizedField'))
    },
    {
      key: 'net',
      header: isLo ? 'ເງິນເດືອນສຸດທິ (ກີບ)' : 'Net Salary (LAK)',
      align: 'right',
      render: (r) => (profile.canViewSensitive || r.linkedUserId === profile.uid ? formatCurrencyLak(r.netSalaryLak, lang) : t('common.unauthorizedField'))
    },
    { key: 'status', header: t('common.status'), render: (r) => <StatusBadge status={r.status} /> },
    {
      key: 'actions',
      header: t('common.actions'),
      render: (r) => (
        <div className="flex gap-1.5">
          <Button size="sm" variant="ghost" onClick={() => setSelectedPayslip(r)}>{isLo ? 'ໃບແຈ້ງເງິນເດືອນ' : 'Payslip'}</Button>
          {canApprovePayroll && r.status === 'CALCULATED' && (
            <Button size="sm" onClick={() => handlePayrollTransition(r, 'APPROVED')}>{t('common.approve')}</Button>
          )}
          {canManagePayroll && r.status === 'APPROVED' && (
            <Button size="sm" variant="outline" onClick={() => handlePayrollTransition(r, 'RELEASED')}>{isLo ? 'ປ່ອຍໃບແຈ້ງ' : 'Release'}</Button>
          )}
        </div>
      )
    }
  ];

  const myPayslips = payrollRecords.filter((p) => p.linkedUserId === profile.uid || p.createdBy === profile.uid || profile.canViewSensitive);

  return (
    <div className="space-y-6">
      {subTab === 'payroll' && (
        <>
          <ModuleBanner
            tone="emerald"
            icon={<Banknote className="w-5 h-5" />}
            title={t('hrmSub.payroll')}
            subtitle={isLo ? 'ສູດຄິດໄລ່ອາກອນ ແລະ ປະກັນສັງຄົມ ຕ້ອງອ້າງອີງນະໂຍບາຍເງິນເດືອນທີ່ອະນຸມັດແລ້ວ' : 'Tax & SSO formulas require approved LHSE Payroll Policy (no hardcoded tax rates)'}
            rightContent={
              <div className="flex flex-wrap items-center gap-2">
                <Input type="month" value={runPeriod} onChange={(e) => setRunPeriod(e.target.value)} className="w-40 bg-white dark:bg-slate-900" />
                {canManagePayroll && (
                  <Button size="sm" variant="outline" className="bg-white/90 dark:bg-slate-900" onClick={() => setPolicyOpen(true)}>
                    {isLo ? 'ຕັ້ງຄ່ານະໂຍບາຍ' : 'Configure Policy'}
                  </Button>
                )}
                {canManagePayroll && (
                  <Button size="sm" onClick={handleRunPayrollForEmployees} disabled={!approvedPolicy}>
                    {isLo ? 'ຄິດໄລ່ເງິນເດືອນ' : 'Calculate Payroll'}
                  </Button>
                )}
              </div>
            }
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard title={isLo ? 'ລາຍການເງິນເດືອນທັງໝົດ' : 'Payroll Records'} value={payrollRecords.length} tone="primary" icon={<Receipt className="w-4 h-4" />} />
            <KpiCard title={isLo ? 'ນະໂຍບາຍທີ່ອະນຸມັດ' : 'Approved Policies'} value={payrollPolicies.filter((p) => p.approvalStatus === 'APPROVED').length} tone="success" icon={<CheckCircle2 className="w-4 h-4" />} />
            <KpiCard title={isLo ? 'ລໍຖ້າອະນຸມັດ' : 'Pending Approval'} value={payrollRecords.filter((p) => p.status === 'CALCULATED').length} tone="warning" icon={<Clock className="w-4 h-4" />} />
            <KpiCard
              title={isLo ? 'ຍອດສຸດທິລວມ (ຕາມສິດ)' : 'Authorized Net Total'}
              value={profile.canViewSensitive ? formatCurrencyLak(payrollRecords.reduce((s, p) => s + (p.netSalaryLak || 0), 0), lang) : t('common.unauthorizedField')}
              tone="teal"
              icon={<Banknote className="w-4 h-4" />}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <ModulePieChartCard
              title={isLo ? 'ສະຖານະບັນທຶກເງິນເດືອນ' : 'Payroll Records by Status'}
              data={aggregateCounts(payrollRecords, (p) => p.status)}
              accent="emerald"
            />
            {profile.canViewSensitive ? (
              <ModuleBarChartCard
                title={isLo ? 'ຍອດເງິນເດືອນສຸດທິຕາມງວດ (ກີບ)' : 'Net Payroll by Period (LAK)'}
                data={aggregateSums(payrollRecords, (p) => p.periodCode, (p) => p.netSalaryLak || 0)}
                valueFormatter={(v) => formatCurrencyLak(v, lang)}
                color="#0755AD"
                accent="teal"
              />
            ) : (
              <ModuleBarChartCard
                title={isLo ? 'ຈຳນວນລາຍການຕາມງວດ (ປິດບັງຈຳນວນເງິນ)' : 'Payroll Record Count by Period (Amounts Masked)'}
                data={aggregateCounts(payrollRecords, (p) => p.periodCode)}
                color="#64748B"
                accent="blue"
              />
            )}
          </div>

          {!approvedPolicy && (
            <div className="p-4 rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-800 text-xs flex items-center gap-2 text-amber-800 dark:text-amber-300">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>
                {isLo
                  ? 'ນະໂຍບາຍເງິນເດືອນຍັງລໍຖ້າການອະນຸມັດ. ກະລຸນາຕັ້ງຄ່າ ແລະ ອະນຸມັດນະໂຍບາຍເງິນເດືອນທາງການກ່ອນສ້າງງວດເງິນເດືອນ.'
                  : 'Payroll policy status is NEEDS_APPROVAL. Configure and approve an official LHSE payroll policy before generating runs.'}
              </span>
            </div>
          )}

          {payrollPolicies.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-sm font-semibold">{isLo ? 'ສະບັບນະໂຍບາຍເງິນເດືອນ' : 'Payroll Policy Versions'}</h3>
              <DataTable
                data={payrollPolicies}
                keyExtractor={(r) => r.id}
                columns={[
                  { key: 'name', header: isLo ? 'ນະໂຍບາຍ' : 'Policy', render: (r) => r.nameLo },
                  { key: 'rates', header: isLo ? 'ອາກອນ / ປະກັນສັງຄົມ' : 'Tax / SSO', render: (r) => `${r.taxRatePercent}% / ${r.socialSecurityRatePercent}%` },
                  { key: 'status', header: t('common.status'), render: (r) => <StatusBadge status={r.approvalStatus} /> },
                  {
                    key: 'act',
                    header: t('common.actions'),
                    render: (r) =>
                      canApprovePayroll && r.approvalStatus === 'NEEDS_APPROVAL' ? (
                        <Button size="sm" onClick={() => handleApprovePolicy(r)}>{isLo ? 'ອະນຸມັດນະໂຍບາຍ' : 'Approve Policy'}</Button>
                      ) : (
                        '—'
                      )
                  }
                ]}
              />
            </div>
          )}

          <DataTable data={payrollRecords} columns={payrollCols} keyExtractor={(r) => r.id} />
        </>
      )}

      {subTab === 'payslips' && (
        <>
          <ModuleBanner
            tone="teal"
            icon={<Receipt className="w-5 h-5" />}
            title={t('hrmSub.payslips')}
            subtitle={isLo ? 'ໃບແຈ້ງເງິນເດືອນທີ່ອະນຸມັດ ແລະ ປ່ອຍໃຫ້ພະນັກງານ' : 'Released & Scoped Employee Payslip Statements'}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard title={isLo ? 'ໃບແຈ້ງເງິນເດືອນທັງໝົດ' : 'Scoped Payslips'} value={myPayslips.length} tone="primary" icon={<Receipt className="w-4 h-4" />} />
            <KpiCard title={isLo ? 'ປ່ອຍໃບແຈ້ງແລ້ວ' : 'Released'} value={myPayslips.filter((p) => p.status === 'RELEASED').length} tone="success" icon={<CheckCircle2 className="w-4 h-4" />} />
            <KpiCard title={isLo ? 'ງວດລ່າສຸດ' : 'Latest Period'} value={myPayslips[0]?.periodCode || '—'} tone="indigo" icon={<CalendarCheck className="w-4 h-4" />} />
            <KpiCard
              title={isLo ? 'ຍອດສຸດທິສະສົມ' : 'Authorized Net Total'}
              value={formatCurrencyLak(
                myPayslips.reduce(
                  (s, p) => s + (profile.canViewSensitive || p.linkedUserId === profile.uid ? p.netSalaryLak || 0 : 0),
                  0
                ),
                lang
              )}
              tone="teal"
              icon={<Banknote className="w-4 h-4" />}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <ModulePieChartCard
              title={isLo ? 'ສະຖານະໃບແຈ້ງເງິນເດືອນ' : 'Payslips by Status'}
              data={aggregateCounts(myPayslips, (p) => p.status)}
              accent="teal"
            />
            <ModuleBarChartCard
              title={isLo ? 'ຍອດເງິນເດືອນສຸດທິຕາມງວດ (ກີບ)' : 'Net Pay by Period (LAK)'}
              data={aggregateSums(
                myPayslips.filter((p) => profile.canViewSensitive || p.linkedUserId === profile.uid),
                (p) => p.periodCode,
                (p) => p.netSalaryLak || 0
              )}
              valueFormatter={(v) => formatCurrencyLak(v, lang)}
              color="#15966B"
              accent="emerald"
            />
          </div>

          <DataTable data={myPayslips} columns={payrollCols} keyExtractor={(r) => r.id} />
        </>
      )}

      {subTab === 'kpi' && (
        <>
          <ModuleBanner
            tone="indigo"
            icon={<Award className="w-5 h-5" />}
            title={t('hrmSub.kpi')}
            subtitle={isLo ? 'ກຳນົດນ້ຳໜັກຕົວຊີ້ວັດຜົນງານປະຈຳພະແນກ (ລວມເທົ່າກັບ 100%) ແລະ ຜ່ານການກວດສອບໂດຍຜູ້ບັງຄັບບັນຊາ' : 'Department-customizable indicator weights (must sum to 100%) — human review always required'}
            rightContent={
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  className="bg-white/95 dark:bg-slate-900 whitespace-nowrap"
                  disabled={filteredKpiEvaluations.length === 0}
                  onClick={handleExportKpiCsv}
                >
                  <Download className="w-4 h-4" />
                  {isLo ? 'ສົ່ງອອກ CSV' : 'Export CSV'}
                </Button>
                {canManageHr && (
                  <>
                    <Button
                      size="sm"
                      variant="outline"
                      className="bg-white/95 dark:bg-slate-900 whitespace-nowrap"
                      onClick={() => openWeightConfigForDept()}
                    >
                      <Sliders className="w-4 h-4" />
                      {isLo ? 'ຕັ້ງຄ່ານ້ຳໜັກ KPI' : 'Configure Weights'}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="bg-white/95 dark:bg-slate-900 whitespace-nowrap"
                      onClick={() => {
                        setEditingTargetRecord(null);
                        setTargetModalEmpId(employees[0]?.id);
                        setTargetModalOpen(true);
                      }}
                    >
                      <Target className="w-4 h-4" />
                      {isLo ? 'ກຳນົດເປົ້າໝາຍ KPI ໄຕມາດ' : 'Assign Quarterly Targets'}
                    </Button>
                    <Button
                      size="sm"
                      className="whitespace-nowrap"
                      onClick={() => {
                        setKEmpId(employees[0]?.id || '');
                        setKpiOpen(true);
                      }}
                    >
                      <Plus className="w-4 h-4" />
                      {isLo ? 'ສ້າງການປະເມີນໃໝ່' : 'New KPI Evaluation'}
                    </Button>
                  </>
                )}
              </div>
            }
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard title={isLo ? 'ການປະເມີນທັງໝົດ' : 'Total Evaluations'} value={kpiEvaluations.length} tone="indigo" icon={<Award className="w-4 h-4" />} />
            <KpiCard
              title={isLo ? 'ຄະແນນສະເລ່ຍ' : 'Average Score'}
              value={
                kpiEvaluations.length > 0
                  ? (kpiEvaluations.reduce((s, k) => s + (k.weightedScore || 0), 0) / kpiEvaluations.length).toFixed(1)
                  : '—'
              }
              tone="success"
              icon={<TrendingUp className="w-4 h-4" />}
            />
            <KpiCard title={isLo ? 'ອະນຸມັດສົມບູນແລ້ວ' : 'Final Approved'} value={kpiEvaluations.filter((k) => k.status === 'FINAL_APPROVED').length} tone="teal" icon={<CheckCircle2 className="w-4 h-4" />} />
            <KpiCard
              title={isLo ? 'ພະແນກທີ່ຕັ້ງຄ່ານ້ຳໜັກແລ້ວ' : 'Configured Dept Weights'}
              value={kpiWeightConfigs.filter((c) => c.status === 'ACTIVE').length}
              tone="primary"
              icon={<Sliders className="w-4 h-4" />}
            />
          </div>

          <KpiEvaluationSummaryWidget
            lang={lang}
            metrics={activeMatrixTemplate.metrics}
            templateName={isLo ? activeMatrixTemplate.nameLo : activeMatrixTemplate.nameEn}
            isCustomTemplate={activeMatrixTemplate.isCustom}
            evaluations={filteredKpiEvaluations}
            employees={employees}
            activeCycleLabel={kpiCycleFilter}
            canManageHr={canManageHr}
            onEditWeights={canManageHr ? () => openWeightConfigForDept(matrixPreviewDeptId) : undefined}
            onNewEvaluation={
              canManageHr
                ? () => {
                    setKEmpId(employees[0]?.id || '');
                    setKpiOpen(true);
                  }
                : undefined
            }
          />

          {/* Active Departmental Weighted Scoring Matrix Card */}
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <Sliders className="w-4 h-4 text-[#0755AD] dark:text-sky-400 shrink-0" />
                  <h3 className="text-sm font-bold text-[#0B2447] dark:text-white">
                    {isLo ? 'ໂຄງສ້າງນ້ຳໜັກຄະແນນ KPI ທີ່ນຳໃຊ້ຢູ່' : 'Active Departmental KPI Weighting Matrix'}
                  </h3>
                  <span className="text-xs font-mono-tabular font-semibold text-slate-500 dark:text-slate-400">
                    ·{' '}
                    {activeMatrixTemplate.isCustom
                      ? isLo
                        ? `ຕັ້ງຄ່າສະເພາະພະແນກ (v${activeMatrixTemplate.version})`
                        : `Custom Dept Config (v${activeMatrixTemplate.version})`
                      : isLo
                      ? 'ຄ່າມາດຕະຖານ LHSE'
                      : 'LHSE Standard Default'}
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  {isLo ? activeMatrixTemplate.nameLo : activeMatrixTemplate.nameEn}
                  {' · '}
                  <span className="font-mono-tabular">
                    {activeMatrixTemplate.metrics.length} {isLo ? 'ຕົວຊີ້ວັດ (ລວມ 100%)' : 'metrics (100% total)'}
                  </span>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {units.length > 0 && ['SUPER_ADMIN', 'HR_ADMIN', 'EXECUTIVE_USER', 'AUDITOR'].includes(profile.roleTemplate) && (
                  <select
                    value={matrixPreviewDeptId}
                    onChange={(e) => setMatrixPreviewDeptId(e.target.value)}
                    aria-label={isLo ? 'ເລືອກພະແນກເພື່ອເບິ່ງນ້ຳໜັກ KPI' : 'Select department weighting matrix'}
                    className="h-8 px-2.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0755AD]/30"
                  >
                    {units
                      .filter((u) => u.status === 'ACTIVE')
                      .map((u) => {
                        const hasCustom = kpiWeightConfigs.some((c) => c.departmentId === u.id && c.status === 'ACTIVE');
                        return (
                          <option key={u.id} value={u.id}>
                            {formatDepartmentCode(u.code || u.id)} — {isLo ? u.nameLo : u.nameEn || u.nameLo}
                            {hasCustom ? ' ★' : ''}
                          </option>
                        );
                      })}
                  </select>
                )}
                {canManageHr && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => openWeightConfigForDept(matrixPreviewDeptId)}
                    className="whitespace-nowrap"
                  >
                    <Sliders className="w-3.5 h-3.5" />
                    {isLo ? 'ແກ້ໄຂນ້ຳໜັກພະແນກນີ້' : 'Edit Dept Weights'}
                  </Button>
                )}
              </div>
            </div>

            {/* Proportional Bar */}
            <div className="w-full h-2.5 rounded-md overflow-hidden bg-slate-100 dark:bg-slate-800 flex">
              {activeMatrixTemplate.metrics.map((m) => {
                const meta = getCategoryMeta(m.category);
                return (
                  <div
                    key={m.id}
                    style={{ width: `${m.weightPercent}%`, backgroundColor: meta.color }}
                    title={`${getMetricDisplayName(m, lang)}: ${m.weightPercent}%`}
                    className="h-full border-r border-white/50 dark:border-slate-900/50 last:border-r-0"
                  />
                );
              })}
            </div>

            {/* Metric Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {activeMatrixTemplate.metrics.map((m, idx) => {
                const meta = getCategoryMeta(m.category);
                const metricTone = getCardGridTone(idx);
                return (
                  <div
                    key={m.id}
                    className={`p-2.5 rounded-xl border flex items-start justify-between gap-2 shadow-[0_1px_2px_rgba(11,36,71,0.04)] ${metricTone.surface}`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          className="w-2 h-2 rounded-xs shrink-0"
                          style={{ backgroundColor: meta.color }}
                        />
                        <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {getMetricDisplayName(m, lang)}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5 truncate">
                        {isLo ? 'ເປົ້າໝາຍ:' : 'Target:'} {m.targetValue || '100%'}
                      </div>
                    </div>
                    <span className={`font-mono-tabular text-sm font-bold shrink-0 ${metricTone.valueText}`}>
                      {m.weightPercent}%
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Employee Self-Progress KPI Check-Ins Awaiting Approval */}
          {scopedPendingKpiCheckins.length > 0 && (
            <div className="p-4 rounded-xl border border-amber-300 dark:border-amber-800/80 bg-amber-50/70 dark:bg-amber-950/20 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Clock className="w-4 h-4 text-[#B45309] dark:text-amber-400 shrink-0" />
                  <h3 className="text-sm font-bold text-amber-950 dark:text-amber-200">
                    {isLo
                      ? `ລາຍງານຄວາມຄືບໜ້າ KPI ຈາກພະນັກງານທີ່ລໍຖ້າອະນຸມັດ (${scopedPendingKpiCheckins.length})`
                      : `Employee KPI Progress Check-Ins Awaiting Review (${scopedPendingKpiCheckins.length})`}
                  </h3>
                </div>
                <span className="text-xs text-amber-800 dark:text-amber-300">
                  {isLo ? 'ຕ້ອງຜ່ານການກວດສອບ Maker-Checker ກ່ອນປັບຄ່າເປົ້າໝາຍ' : 'Requires Maker-Checker approval before finalizing target scores'}
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {scopedPendingKpiCheckins.slice(0, 6).map((kc) => {
                  const emp = employees.find((e) => e.id === kc.employeeId);
                  const isOwn = kc.createdBy === profile.uid;
                  return (
                    <div
                      key={kc.id}
                      className="p-3 rounded-lg border border-amber-200 dark:border-amber-800/60 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {emp ? (isLo ? emp.fullNameLo : emp.fullNameEn || emp.fullNameLo) : kc.employeeId} ·{' '}
                          <span className="font-mono-tabular text-[#0755AD] dark:text-sky-400">{kc.cycleLabel}</span>
                        </div>
                        <div className="text-[11px] font-mono-tabular text-slate-600 dark:text-slate-400">
                          {kc.proposedAttainmentPercent.toFixed(1)}% {isLo ? 'ບັນລຸ' : 'attained'} ·{' '}
                          {kc.proposedMilestoneProgressPercent.toFixed(1)}% {isLo ? 'Milestone' : 'milestones'}
                        </div>
                        <div className="text-[11px] text-slate-600 dark:text-slate-300 truncate max-w-[320px]">
                          {kc.employeeNotes}
                        </div>
                      </div>
                      <div className="shrink-0">
                        {canManageHr && !isOwn ? (
                          <Button size="sm" onClick={() => setReviewingCheckin(kc)}>
                            {isLo ? 'ກວດສອບ / ອະນຸມັດ' : 'Review & Decide'}
                          </Button>
                        ) : (
                          <Button size="sm" variant="outline" onClick={() => setReviewingCheckin(kc)}>
                            {isLo ? 'ເບິ່ງລາຍລະອຽດ' : 'View'}
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Approaching Monthly KPI Target Milestone Deadline Alerts Panel */}
          <MonthlyKpiDeadlineAlertsPanel
            alerts={approachingMonthlyMilestones}
            leadDays={milestoneAlertLeadDays}
            onChangeLeadDays={setMilestoneAlertLeadDays}
            lang={lang}
            canManageHr={canManageHr}
            sendingAlertKeys={sendingAlertKeys}
            sentAlertKeys={sentAlertKeys}
            bulkSending={bulkSendingAlerts}
            onSendInAppAlert={(alert) => void handleSendMilestoneAlert(alert)}
            onSendAllInAppAlerts={() => void handleSendAllMilestoneAlerts()}
            onUpdatePlan={(plan) => openMonthlyTargetModal(plan.employeeId, plan.cycleLabel, plan)}
          />

          {/* Employee Monthly & Quarterly Quantitative KPI Targets & Weighted Milestones Section */}
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <Target className="w-4 h-4 text-[#0F766E] dark:text-emerald-400 shrink-0" />
                  <h3 className="text-sm font-bold text-[#0B2447] dark:text-white">
                    {isLo
                      ? 'ແຜນເປົ້າໝາຍ KPI ເຊີງປະລິມານ ແລະ Milestone ລາຍບຸກຄົນ (ປະຈຳເດືອນ & ໄຕມາດ)'
                      : 'Employee Quantitative KPI Targets & Milestones (Monthly & Quarterly)'}
                  </h3>
                  <span className="text-xs font-mono-tabular font-semibold text-slate-500 dark:text-slate-400">
                    ({filteredEmployeeKpiTargets.length})
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  {isLo
                    ? 'ກຳນົດເປົ້າໝາຍຕົວເລກ (100%) ພ້ອມນ້ຳໜັກ Milestone ລາຍເດືອນ ຫຼື ລາຍໄຕມາດ ໃຫ້ພະນັກງານແຕ່ລະຄົນ ແລະ ຕິດຕາມໂດຍກົງໃນການປະເມີນ'
                    : 'Assign per-employee monthly or quarterly numeric targets (100% weight) and weighted milestones linked directly to employee evaluations'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={targetPeriodFilter}
                  onChange={(e) => setTargetPeriodFilter(e.target.value as 'ALL' | 'MONTHLY' | 'QUARTERLY')}
                  aria-label={isLo ? 'ກອງຕາມຮອບໄລຍະ' : 'Filter by target cadence'}
                  className="h-8 px-2.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0755AD]/30"
                >
                  <option value="ALL">{isLo ? 'ທຸກໄລຍະ (ເດືອນ & ໄຕມາດ)' : 'All Cadences'}</option>
                  <option value="MONTHLY">{isLo ? 'ປະຈຳເດືອນ (YYYY-MM)' : 'Monthly (YYYY-MM)'}</option>
                  <option value="QUARTERLY">{isLo ? 'ປະຈຳໄຕມາດ (Q1–Q4)' : 'Quarterly (Q1–Q4)'}</option>
                </select>
                <select
                  value={targetCycleFilter}
                  onChange={(e) => setTargetCycleFilter(e.target.value)}
                  aria-label={isLo ? 'ກອງຕາມຮອບເປົ້າໝາຍ' : 'Filter by target cycle'}
                  className="h-8 px-2.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0755AD]/30"
                >
                  <option value="ALL">{isLo ? 'ທຸກຮອບເປົ້າໝາຍ' : 'All Cycles'}</option>
                  {availableTargetCycles.map((cyc) => (
                    <option key={cyc} value={cyc}>
                      {cyc}
                    </option>
                  ))}
                </select>
                <MultiSelectStatusFilter
                  size="sm"
                  options={targetStatusOptions}
                  selectedValues={targetStatusFilter}
                  onChange={setTargetStatusFilter}
                  allLabel={isLo ? 'ທຸກສະຖານະ' : 'All Statuses'}
                />
                <Button
                  size="sm"
                  variant="outline"
                  disabled={filteredEmployeeKpiTargets.length === 0}
                  onClick={handleExportEmployeeTargetsCsv}
                  className="whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  {isLo ? 'CSV ເປົ້າໝາຍ' : 'Export Targets'}
                </Button>
                {canManageHr && (
                  <>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => openMonthlyTargetModal(employees[0]?.id)}
                      className="whitespace-nowrap"
                    >
                      <Calendar className="w-3.5 h-3.5" />
                      {isLo ? 'ເປົ້າໝາຍປະຈຳເດືອນ' : 'Monthly Target'}
                    </Button>
                    <Button
                      size="sm"
                      onClick={() => {
                        setEditingTargetRecord(null);
                        setTargetModalEmpId(employees[0]?.id);
                        setTargetModalPeriodMode('QUARTERLY');
                        setTargetModalYear(undefined);
                        setTargetModalMonth(undefined);
                        setTargetModalOpen(true);
                      }}
                      className="whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      {isLo ? 'ມອບໝາຍເປົ້າໝາຍ' : 'Assign Targets'}
                    </Button>
                  </>
                )}
              </div>
            </div>

            <DataTable
              data={filteredEmployeeKpiTargets}
              keyExtractor={(r) => r.id}
              hideAutoStatusFilter
              bulkStatusAction={{
                enabled: canManageHr,
                isRowSelectable: (r) => r.status !== 'ARCHIVED',
                disabledReason: isLo
                  ? 'ແຜນເປົ້າໝາຍທີ່ເກັບຮັກສາແລ້ວ (Archived) ບໍ່ສາມາດແກ້ໄຂໄດ້'
                  : 'Archived target plans cannot be modified',
                options: [
                  { value: 'DRAFT', label: translateStatus('DRAFT', lang) },
                  { value: 'ACTIVE', label: translateStatus('ACTIVE', lang) },
                  { value: 'COMPLETED', label: translateStatus('COMPLETED', lang) },
                  { value: 'ARCHIVED', label: translateStatus('ARCHIVED', lang) }
                ],
                getRowStatus: (r) => r.status,
                onApplyStatus: async (selectedRows, nextStatusRaw) => {
                  const nextStatus = nextStatusRaw as EmployeeKpiTargetRecord['status'];
                  const nowIso = new Date().toISOString();
                  const result = await executeBulkStatusUpdate({
                    records: selectedRows,
                    targetStatus: nextStatus,
                    getId: (r) => r.id,
                    getCurrentStatus: (r) => r.status,
                    updateRecord: async (target) => {
                      await updateScopedDoc('employee_kpi_targets', target.id, {
                        status: nextStatus,
                        updatedAt: nowIso,
                        updatedBy: profile.uid,
                        version: (target.version || 1) + 1
                      });
                    }
                  });
                  if (result.updatedIds.length > 0) {
                    await writeAuditLog(
                      profile,
                      `KPI_TARGET_BULK_${nextStatus}`,
                      'EMPLOYEE_KPI_TARGET',
                      result.updatedIds.slice(0, 8).join(','),
                      'SUCCESS',
                      `Bulk updated ${result.updatedIds.length} KPI target plans to ${nextStatus}`
                    );
                  }
                  const feedback = formatBulkStatusResultMessage(
                    result,
                    translateStatus(nextStatus, lang),
                    lang
                  );
                  pushToast(feedback.tone, feedback.message);
                }
              }}
              columns={[
                {
                  key: 'cycle',
                  header: isLo ? 'ຮອບເປົ້າໝາຍ' : 'Target Cycle',
                  render: (r) => {
                    const monthly = isMonthlyCycleLabel(r.cycleLabel);
                    return (
                      <div className="space-y-0.5">
                        <span
                          className={`font-mono-tabular tabular-nums font-bold ${
                            monthly
                              ? 'text-[#0F766E] dark:text-emerald-400'
                              : 'text-[#0755AD] dark:text-sky-400'
                          }`}
                        >
                          {r.cycleLabel}
                        </span>
                        <div className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                          {monthly
                            ? isLo
                              ? 'ປະຈຳເດືອນ'
                              : 'Monthly'
                            : isLo
                            ? 'ປະຈຳໄຕມາດ'
                            : 'Quarterly'}
                        </div>
                      </div>
                    );
                  }
                },
                {
                  key: 'emp',
                  header: isLo ? 'ພະນັກງານ' : 'Employee',
                  render: (r) => {
                    const emp = employees.find((e) => e.id === r.employeeId);
                    return (
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {emp ? (isLo ? emp.fullNameLo : emp.fullNameEn || emp.fullNameLo) : r.employeeId}
                        </div>
                        <div className="text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400">
                          {emp?.employeeCode || r.employeeId} · {formatDepartmentCode(r.departmentId)}
                        </div>
                      </div>
                    );
                  }
                },
                {
                  key: 'targets',
                  header: isLo ? 'ເປົ້າໝາຍເຊີງປະລິມານ (100%)' : 'Quantitative Targets (100%)',
                  render: (r) => (
                    <div className="space-y-1 max-w-[260px]">
                      <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 font-mono-tabular">
                        {r.targets.length} {isLo ? 'ເປົ້າໝາຍ' : 'targets'} · {r.overallAttainmentPercent.toFixed(1)}% {isLo ? 'ບັນລຸ' : 'attained'}
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full bg-[#0755AD] dark:bg-sky-500 rounded-full"
                          style={{ width: `${Math.min(100, Math.max(0, r.overallAttainmentPercent))}%` }}
                        />
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {r.targets
                          .slice(0, 3)
                          .map((t) => `${isLo ? t.titleLo : t.titleEn}: ${t.targetNumeric}${t.unit} (${t.weightPercent}%)`)
                          .join(' · ')}
                      </div>
                    </div>
                  )
                },
                {
                  key: 'milestones',
                  header: isLo ? 'ນ້ຳໜັກ Milestone (100%)' : 'Milestones (100%)',
                  render: (r) => {
                    const progressModel = buildKpiEvaluationProgressModel({
                      evaluation: { weightedScore: r.milestoneProgressPercent },
                      linkedPlan: r,
                      lang
                    });
                    return (
                      <div className="space-y-1 min-w-[200px] max-w-[260px]">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200 font-mono-tabular tabular-nums">
                          <Flag className="w-3 h-3 text-[#15966B]" />
                          {progressModel.achievedCount}/{progressModel.totalMilestones} · {r.milestoneProgressPercent.toFixed(1)}%
                        </div>
                        <KpiMilestoneProgressBar
                          lang={lang}
                          valuePercent={r.milestoneProgressPercent}
                          barColor="#15966B"
                          markers={progressModel.markers}
                          compact
                        />
                      </div>
                    );
                  }
                },
                {
                  key: 'status',
                  header: t('common.status'),
                  render: (r) => <StatusBadge status={r.status} />
                },
                {
                  key: 'actions',
                  header: t('common.actions'),
                  render: (r) =>
                    canManageHr ? (
                      <div className="flex flex-wrap gap-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => openMonthlyTargetModal(r.employeeId, r.cycleLabel, r)}
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          {isLo ? 'ແກ້ໄຂ/ອັບເດດ' : 'Edit'}
                        </Button>
                        <Button
                          size="sm"
                          onClick={() => {
                            setKEmpId(r.employeeId);
                            setKCycleType(isMonthlyCycleLabel(r.cycleLabel) ? 'MONTHLY' : 'QUARTERLY');
                            setKCycle(r.cycleLabel);
                            setKpiOpen(true);
                          }}
                        >
                          {isLo ? 'ປະເມີນ' : 'Evaluate'}
                        </Button>
                      </div>
                    ) : (
                      '—'
                    )
                }
              ]}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <ModulePieChartCard
              title={isLo ? 'ສະຖານະການປະເມີນຜົນງານ' : 'KPI Evaluations by Status'}
              data={aggregateCounts(kpiEvaluations, (k) => k.status)}
              accent="indigo"
            />
            <ModuleBarChartCard
              title={isLo ? 'ຄະແນນປະເມີນສະເລ່ຍຕາມຮອບ' : 'Average Weighted Score by Cycle'}
              data={(() => {
                const groups = new Map<string, { sum: number; count: number }>();
                kpiEvaluations.forEach((k) => {
                  const key = k.cycleLabel || 'UNSPECIFIED';
                  const cur = groups.get(key) || { sum: 0, count: 0 };
                  cur.sum += k.weightedScore || 0;
                  cur.count += 1;
                  groups.set(key, cur);
                });
                return Array.from(groups.entries()).map(([name, g]) => ({
                  name,
                  value: Math.round((g.sum / g.count) * 10) / 10
                }));
              })()}
              color="#0755AD"
              allowDecimals
              accent="blue"
            />
          </div>

          {/* KPI Evaluations Table Filter & CSV Archive Toolbar */}
          <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-center gap-1.5">
                <label
                  htmlFor="kpi-cycle-filter"
                  className="text-xs font-semibold text-slate-600 dark:text-slate-400 whitespace-nowrap"
                >
                  {isLo ? 'ຮອບປະເມີນ:' : 'Cycle:'}
                </label>
                <select
                  id="kpi-cycle-filter"
                  value={kpiCycleFilter}
                  onChange={(e) => setKpiCycleFilter(e.target.value)}
                  className="h-8 px-2.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0755AD]/30"
                >
                  <option value="ALL">{isLo ? 'ທຸກຮອບການປະເມີນ' : 'All Cycles'}</option>
                  {availableKpiCycles.map((cycle) => (
                    <option key={cycle} value={cycle}>
                      {cycle}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-1.5">
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-400 whitespace-nowrap">
                  {isLo ? 'ສະຖານະ:' : 'Status:'}
                </span>
                <MultiSelectStatusFilter
                  size="sm"
                  options={kpiEvalStatusOptions}
                  selectedValues={kpiStatusFilter}
                  onChange={setKpiStatusFilter}
                  allLabel={isLo ? 'ທຸກສະຖານະ' : 'All Statuses'}
                />
              </div>

              <span className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400">
                {isLo
                  ? `ສະແດງ ${filteredKpiEvaluations.length} / ${kpiEvaluations.length} ລາຍການ`
                  : `Showing ${filteredKpiEvaluations.length} of ${kpiEvaluations.length} records`}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div
                role="group"
                aria-label={isLo ? 'ຮູບແບບການສະແດງຜົນ KPI' : 'KPI Evaluation View Mode'}
                className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800"
              >
                <button
                  type="button"
                  onClick={() => setKpiViewMode('CARDS')}
                  className={`flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    kpiViewMode === 'CARDS'
                      ? 'bg-white dark:bg-slate-900 text-[#0B2447] dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  {isLo ? 'ກາດຜົນງານ' : 'Cards'}
                </button>
                <button
                  type="button"
                  onClick={() => setKpiViewMode('TABLE')}
                  className={`flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    kpiViewMode === 'TABLE'
                      ? 'bg-white dark:bg-slate-900 text-[#0B2447] dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <List className="w-3.5 h-3.5" />
                  {isLo ? 'ຕາຕະລາງ' : 'Table'}
                </button>
              </div>

              {canManageHr && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => openMonthlyTargetModal(employees[0]?.id, kpiCycleFilter !== 'ALL' ? kpiCycleFilter : undefined)}
                  className="whitespace-nowrap"
                >
                  <Calendar className="w-3.5 h-3.5" />
                  {isLo ? '+ ເປົ້າໝາຍເດືອນ' : '+ Monthly Target'}
                </Button>
              )}

              <Button
                size="sm"
                variant="outline"
                disabled={filteredKpiEvaluations.length === 0}
                onClick={handleExportKpiCsv}
                className="whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                {isLo
                  ? `ສົ່ງອອກລາຍງານ CSV (${filteredKpiEvaluations.length})`
                  : `Export Archive CSV (${filteredKpiEvaluations.length})`}
              </Button>
            </div>
          </div>

          {kpiViewMode === 'CARDS' ? (
            filteredKpiEvaluations.length === 0 ? (
              <div className="p-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-center space-y-3">
                <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
                  {isLo
                    ? 'ຍັງບໍ່ມີກາດການປະເມີນຜົນງານ KPI ທີ່ຕົງກັບຕົວກັ່ນຕອງນີ້. ສ້າງການປະເມີນໃໝ່ເພື່ອຕິດຕາມແຖບຄວາມຄືບໜ້າ ແລະ ຈຸດ Milestone ຂອງພະນັກງານ.'
                    : 'No employee KPI evaluation cards match the current filter. Create an evaluation to track weighted score progress bars and milestone markers.'}
                </p>
                {canManageHr && (
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => openMonthlyTargetModal(employees[0]?.id)}
                      className="whitespace-nowrap"
                    >
                      <Calendar className="w-3.5 h-3.5" />
                      {isLo ? 'ມອບໝາຍເປົ້າໝາຍປະຈຳເດືອນ' : 'Assign Monthly Target'}
                    </Button>
                    <Button
                      size="sm"
                      onClick={() => {
                        setKEmpId(employees[0]?.id || '');
                        setKpiOpen(true);
                      }}
                      className="whitespace-nowrap"
                    >
                      <Plus className="w-4 h-4" />
                      {isLo ? 'ສ້າງການປະເມີນໃໝ່' : 'New KPI Evaluation'}
                    </Button>
                  </div>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                {filteredKpiEvaluations.map((rec) => {
                  const emp = employees.find((e) => e.id === rec.employeeId) || null;
                  const linkedPlan = findLinkedTargetPlanForEvaluation(rec, employeeKpiTargets);
                  const empMonthlyPlans = getEmployeeMonthlyTargetPlans(rec.employeeId, employeeKpiTargets);
                  return (
                    <EmployeeKpiEvaluationCard
                      key={rec.id}
                      evaluation={rec}
                      employee={emp}
                      linkedPlan={linkedPlan}
                      monthlyPlans={empMonthlyPlans}
                      milestoneAlertLeadDays={milestoneAlertLeadDays}
                      lang={lang}
                      canManageHr={canManageHr}
                      onAssignMonthlyTarget={(empId, preferredCycle) =>
                        openMonthlyTargetModal(empId, preferredCycle)
                      }
                      onEditMonthlyPlan={(plan) =>
                        openMonthlyTargetModal(plan.employeeId, plan.cycleLabel, plan)
                      }
                      onFinalApprove={(targetEval) =>
                        void commitHrmWorkflowApproval({
                          module: 'KPI',
                          collection: 'kpi_evaluations',
                          recordId: targetEval.id,
                          expectedVersion: targetEval.version || 1,
                          successMessage: isLo
                            ? 'ອະນຸມັດການປະເມີນ KPI ຂັ້ນສຸດທ້າຍສຳເລັດ'
                            : 'KPI evaluation final approved'
                        })
                      }
                    />
                  );
                })}
              </div>
            )
          ) : (
            <DataTable
              data={filteredKpiEvaluations}
              keyExtractor={(r) => r.id}
              hideAutoStatusFilter
              columns={[
                { key: 'cycle', header: isLo ? 'ຮອບການປະເມີນ' : 'Cycle', render: (r) => <span className="font-mono-tabular font-medium">{r.cycleLabel}</span> },
                { key: 'emp', header: isLo ? 'ພະນັກງານ' : 'Employee', render: (r) => employees.find((e) => e.id === r.employeeId)?.fullNameLo || r.employeeId },
                {
                  key: 'metrics',
                  header: isLo ? 'ໂຄງສ້າງຕົວຊີ້ວັດ' : 'Weighted Metrics',
                  render: (r) => (
                    <div className="text-xs text-slate-700 dark:text-slate-300">
                      <span className="font-mono-tabular font-semibold">{r.indicators?.length || 0}</span>{' '}
                      {isLo ? 'ຕົວຊີ້ວັດ' : 'metrics'}
                      {r.indicators && r.indicators.length > 0 && (
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[240px]">
                          {r.indicators.map((ind) => `${ind.name} (${ind.weightPercent}%)`).join(' · ')}
                        </div>
                      )}
                    </div>
                  )
                },
                {
                  key: 'progress',
                  header: isLo ? 'ຄວາມຄືບໜ້າ & Milestone' : 'Progress & Milestones',
                  render: (r) => {
                    const linkedPlan = findLinkedTargetPlanForEvaluation(r, employeeKpiTargets);
                    const model = buildKpiEvaluationProgressModel({
                      evaluation: r,
                      linkedPlan,
                      lang
                    });
                    return (
                      <div className="min-w-[210px] max-w-[260px]">
                        <KpiMilestoneProgressBar
                          lang={lang}
                          valuePercent={model.scorePercent}
                          barColor={model.tier.barColor}
                          markers={model.markers}
                          compact
                        />
                      </div>
                    );
                  }
                },
                { key: 'score', header: isLo ? 'ຄະແນນຖ່ວງນ້ຳໜັກ' : 'Weighted Score', align: 'right', render: (r) => <span className="font-mono-tabular tabular-nums font-bold">{r.weightedScore}</span> },
                { key: 'status', header: t('common.status'), render: (r) => <StatusBadge status={r.status} /> },
                {
                  key: 'act',
                  header: t('common.actions'),
                  render: (r) => {
                    if (!canManageHr) return '—';
                    const empMonthlyPlans = getEmployeeMonthlyTargetPlans(r.employeeId, employeeKpiTargets);
                    const latestMonthly = empMonthlyPlans[0] || null;
                    return (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            latestMonthly
                              ? openMonthlyTargetModal(r.employeeId, latestMonthly.cycleLabel, latestMonthly)
                              : openMonthlyTargetModal(r.employeeId, r.cycleLabel)
                          }
                          className="whitespace-nowrap"
                        >
                          <Calendar className="w-3.5 h-3.5" />
                          {latestMonthly
                            ? isLo
                              ? `ເປົ້າໝາຍ ${latestMonthly.cycleLabel}`
                              : `Track ${latestMonthly.cycleLabel}`
                            : isLo
                            ? '+ ເປົ້າໝາຍເດືອນ'
                            : '+ Monthly'}
                        </Button>
                        {r.status !== 'FINAL_APPROVED' && (
                          <Button
                            size="sm"
                            onClick={() =>
                              void commitHrmWorkflowApproval({
                                module: 'KPI',
                                collection: 'kpi_evaluations',
                                recordId: r.id,
                                expectedVersion: r.version || 1,
                                successMessage: isLo ? 'ອະນຸມັດການປະເມີນ KPI ຂັ້ນສຸດທ້າຍສຳເລັດ' : 'KPI evaluation final approved'
                              })
                            }
                          >
                            {isLo ? 'ອະນຸມັດຂັ້ນສຸດທ້າຍ' : 'Final Approve'}
                          </Button>
                        )}
                      </div>
                    );
                  }
                }
              ]}
            />
          )}
        </>
      )}

      {subTab === 'training' && (
        <>
          <ModuleBanner
            tone="blue"
            icon={<GraduationCap className="w-5 h-5" />}
            title={t('hrmSub.training')}
            subtitle={isLo ? 'ການພັດທະນາບຸກຄະລາກອນ, ຫຼັກສູດຝຶກອົບຮົມ ແລະ ໃບຢັ້ງຢືນ' : 'Staff Training Nominations, Budgets & Certificates'}
            rightContent={
              <Button size="sm" onClick={() => { setTrnEmpId(employees[0]?.id || ''); setTrnOpen(true); }}>
                <Plus className="w-4 h-4" /> {isLo ? 'ສະເໜີຊື່ຝຶກອົບຮົມ' : 'Nominate Training'}
              </Button>
            }
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard title={isLo ? 'ການຝຶກອົບຮົມທັງໝົດ' : 'Total Enrollments'} value={trainingEnrollments.length} tone="primary" icon={<GraduationCap className="w-4 h-4" />} />
            <KpiCard title={isLo ? 'ສະເໜີຊື່ແລ້ວ' : 'Nominated'} value={trainingEnrollments.filter((tr) => tr.status === 'NOMINATED').length} tone="warning" icon={<Clock className="w-4 h-4" />} />
            <KpiCard title={isLo ? 'ສຳເລັດການອົບຮົມ' : 'Completed'} value={trainingEnrollments.filter((tr) => tr.status === 'COMPLETED').length} tone="success" icon={<CheckCircle2 className="w-4 h-4" />} />
            <KpiCard title={isLo ? 'ງົບປະມານຝຶກອົບຮົມລວມ' : 'Total Training Cost'} value={formatCurrencyLak(trainingEnrollments.reduce((s, tr) => s + (tr.costLak || 0), 0), lang)} tone="indigo" icon={<Banknote className="w-4 h-4" />} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <ModulePieChartCard
              title={isLo ? 'ການຝຶກອົບຮົມຕາມສະຖານະ' : 'Training Enrollments by Status'}
              data={aggregateCounts(trainingEnrollments, (tr) => tr.status)}
              accent="blue"
            />
            <ModuleBarChartCard
              title={isLo ? 'ຄ່າໃຊ້ຈ່າຍຝຶກອົບຮົມຕາມພະແນກ (ກີບ)' : 'Training Cost by Department (LAK)'}
              data={aggregateSums(trainingEnrollments, (tr) => formatDepartmentCode(tr.departmentId), (tr) => tr.costLak || 0)}
              valueFormatter={(v) => formatCurrencyLak(v, lang)}
              color="#2196D3"
              accent="indigo"
            />
          </div>

          <DataTable
            data={trainingEnrollments}
            keyExtractor={(r) => r.id}
            columns={[
              { key: 'course', header: isLo ? 'ຫຼັກສູດ' : 'Course', render: (r) => r.courseTitleLo },
              { key: 'emp', header: isLo ? 'ພະນັກງານ' : 'Employee', render: (r) => employees.find((e) => e.id === r.employeeId)?.fullNameLo || r.employeeId },
              { key: 'cost', header: isLo ? 'ຄ່າໃຊ້ຈ່າຍ (ກີບ)' : 'Cost (LAK)', align: 'right', render: (r) => formatCurrencyLak(r.costLak, lang) },
              { key: 'exp', header: isLo ? 'ວັນໝົດອາຍຸໃບຢັ້ງຢືນ' : 'Cert Expiry', render: (r) => formatVientianeDate(r.certificateExpiry) },
              { key: 'status', header: t('common.status'), render: (r) => <StatusBadge status={r.status} /> }
            ]}
          />
        </>
      )}

      {subTab === 'welfare' && (
        <>
          <ModuleBanner
            tone="rose"
            icon={<HeartHandshake className="w-5 h-5" />}
            title={t('hrmSub.welfare')}
            subtitle={isLo ? 'ຄຳຮ້ອງເບີກຈ່າຍສະຫວັດດີການ ແລະ ເງິນຊ່ວຍເຫຼືອພະນັກງານ' : 'Employee Benefit Claims, Medical & Welfare Support'}
            rightContent={
              <Button size="sm" onClick={() => setWelOpen(true)}>
                <Plus className="w-4 h-4" /> {isLo ? 'ຍື່ນຂໍເບີກສະຫວັດດີການ' : 'Submit Benefit Claim'}
              </Button>
            }
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard title={isLo ? 'ຄຳຮ້ອງສະຫວັດດີການ' : 'Benefit Claims'} value={benefitRequests.length} tone="primary" icon={<HeartHandshake className="w-4 h-4" />} />
            <KpiCard title={isLo ? 'ລໍຖ້າອະນຸມັດ' : 'Pending Review'} value={benefitRequests.filter((b) => b.status === 'SUBMITTED').length} tone="warning" icon={<Clock className="w-4 h-4" />} />
            <KpiCard title={isLo ? 'ອະນຸມັດແລ້ວ' : 'Approved'} value={benefitRequests.filter((b) => b.status === 'APPROVED').length} tone="success" icon={<CheckCircle2 className="w-4 h-4" />} />
            <KpiCard title={isLo ? 'ມູນຄ່າສະຫວັດດີການລວມ' : 'Total Claim Value'} value={formatCurrencyLak(benefitRequests.reduce((s, b) => s + (b.amountLak || 0), 0), lang)} tone="danger" icon={<Banknote className="w-4 h-4" />} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <ModulePieChartCard
              title={isLo ? 'ຄຳຮ້ອງຕາມປະເພດສະຫວັດດີການ' : 'Claims by Benefit Type'}
              data={aggregateCounts(benefitRequests, (b) => b.benefitTypeCode)}
              accent="rose"
            />
            <ModuleBarChartCard
              title={isLo ? 'ມູນຄ່າຄຳຮ້ອງຕາມສະຖານະ (ກີບ)' : 'Claim Amount by Status (LAK)'}
              data={aggregateSums(benefitRequests, (b) => b.status, (b) => b.amountLak || 0)}
              valueFormatter={(v) => formatCurrencyLak(v, lang)}
              color="#15966B"
              accent="emerald"
            />
          </div>

          <DataTable
            data={benefitRequests}
            keyExtractor={(r) => r.id}
            columns={[
              { key: 'type', header: isLo ? 'ປະເພດສະຫວັດດີການ' : 'Benefit Type', render: (r) => translateDomainEnum(r.benefitTypeCode, lang) },
              { key: 'title', header: isLo ? 'ຫົວຂໍ້ຄຳຮ້ອງ' : 'Claim Title', render: (r) => r.titleLo },
              { key: 'amount', header: isLo ? 'ຈຳນວນເງິນ (ກີບ)' : 'Amount (LAK)', align: 'right', render: (r) => formatCurrencyLak(r.amountLak, lang) },
              { key: 'status', header: t('common.status'), render: (r) => <StatusBadge status={r.status} /> },
              {
                key: 'act',
                header: t('common.actions'),
                render: (r) =>
                  canManageHr && r.status === 'SUBMITTED' ? (
                    <Button
                      size="sm"
                      onClick={() =>
                        void commitHrmWorkflowApproval({
                          module: 'BENEFIT',
                          collection: 'benefit_requests',
                          recordId: r.id,
                          expectedVersion: r.version || 1,
                          successMessage: isLo ? 'ອະນຸມັດຄຳຮ້ອງສະຫວັດດີການສຳເລັດ' : 'Benefit request approved'
                        })
                      }
                    >
                      {t('common.approve')}
                    </Button>
                  ) : (
                    '—'
                  )
              }
            ]}
          />
        </>
      )}

      {subTab === 'business-travel' && (
        <>
          <ModuleBanner
            tone="amber"
            icon={<Briefcase className="w-5 h-5" />}
            title={t('hrmSub.business-travel')}
            subtitle={isLo ? 'ແຜນເດີນທາງໄປວຽກ, ງົບປະມານ ແລະ ການຂໍລົດສຳນັກງານ' : 'Business Trip Authorizations, Budgets & Fleet Dispatch Links'}
            rightContent={
              <Button size="sm" onClick={() => setTripOpen(true)}>
                <Plus className="w-4 h-4" /> {isLo ? 'ຍື່ນຂໍເດີນທາງໄປວຽກ' : 'Request Business Trip'}
              </Button>
            }
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard title={isLo ? 'ແຜນເດີນທາງທັງໝົດ' : 'Business Trips'} value={businessTrips.length} tone="primary" icon={<Briefcase className="w-4 h-4" />} />
            <KpiCard title={isLo ? 'ລໍຖ້າອະນຸມັດ' : 'Pending'} value={businessTrips.filter((b) => b.status === 'SUBMITTED').length} tone="warning" icon={<Clock className="w-4 h-4" />} />
            <KpiCard title={isLo ? 'ຕ້ອງການລົດສຳນັກງານ' : 'Fleet Requested'} value={businessTrips.filter((b) => b.fleetRequestStatus && b.fleetRequestStatus !== 'NOT_NEEDED').length} tone="teal" icon={<FileCheck className="w-4 h-4" />} />
            <KpiCard title={isLo ? 'ງົບປະມານເດີນທາງລວມ' : 'Total Est. Budget'} value={formatCurrencyLak(businessTrips.reduce((s, b) => s + (b.estimatedBudgetLak || 0), 0), lang)} tone="indigo" icon={<Banknote className="w-4 h-4" />} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <ModulePieChartCard
              title={isLo ? 'ສະຖານະການໄປວຽກຕ່າງແຂວງ/ປະເທດ' : 'Business Trips by Status'}
              data={aggregateCounts(businessTrips, (b) => b.status)}
              accent="amber"
            />
            <ModuleBarChartCard
              title={isLo ? 'ງົບປະມານຄາດຄະເນຕາມພະແນກ (ກີບ)' : 'Estimated Trip Budget by Dept (LAK)'}
              data={aggregateSums(businessTrips, (b) => formatDepartmentCode(b.departmentId), (b) => b.estimatedBudgetLak || 0)}
              valueFormatter={(v) => formatCurrencyLak(v, lang)}
              color="#E6A126"
              accent="blue"
            />
          </div>

          <DataTable
            data={businessTrips}
            keyExtractor={(r) => r.id}
            columns={[
              { key: 'dest', header: isLo ? 'ປາຍທາງ' : 'Destination', render: (r) => r.destination },
              { key: 'purpose', header: isLo ? 'ຈຸດປະສົງ' : 'Purpose', render: (r) => r.purpose },
              { key: 'dates', header: isLo ? 'ວັນທີເດີນທາງ' : 'Dates', render: (r) => `${formatVientianeDate(r.departureDate)} — ${formatVientianeDate(r.returnDate)}` },
              { key: 'budget', header: isLo ? 'ງົບປະມານ (ກີບ)' : 'Budget (LAK)', align: 'right', render: (r) => formatCurrencyLak(r.estimatedBudgetLak, lang) },
              { key: 'fleet', header: isLo ? 'ການຂໍລົດ' : 'Fleet Link', render: (r) => translateDomainEnum(r.fleetRequestStatus || 'NOT_NEEDED', lang) },
              { key: 'status', header: t('common.status'), render: (r) => <StatusBadge status={r.status} /> }
            ]}
          />
        </>
      )}

      {/* Printable Payslip Modal — LHSE Memorable Large Net-Pay Block + Quiet Step Breakdown */}
      <Modal
        open={Boolean(selectedPayslip)}
        onClose={() => setSelectedPayslip(null)}
        title={`${isLo ? 'ໃບແຈ້ງເງິນເດືອນ' : 'Personal Payslip'} (${selectedPayslip?.periodCode || ''})`}
      >
        {selectedPayslip && (() => {
          const appliedPol = payrollPolicies.find((p) => p.id === selectedPayslip.policyId);
          const empRec = employees.find((e) => e.id === selectedPayslip.employeeId);
          return (
            <div className="space-y-5 text-sm">
              <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
                <div>
                  <div className="font-bold text-[#000055] dark:text-white">
                    {isLo ? 'ລັດວິສາຫະກິດຖືຮຸ້ນລາວ (ລຖລ)' : 'Lao Holding State Enterprise (LHSE)'}
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-400">
                    {empRec
                      ? `${empRec.employeeCode} — ${isLo ? empRec.fullNameLo : empRec.fullNameEn || empRec.fullNameLo}`
                      : selectedPayslip.employeeId}
                  </div>
                </div>
                <div className="text-right text-xs font-mono-tabular text-slate-600 dark:text-slate-300">
                  <div>{selectedPayslip.periodCode}</div>
                  <div>{selectedPayslip.status}</div>
                </div>
              </div>

              {/* Memorable Net-Pay Focal Block */}
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-[#F4F6F9] dark:bg-slate-900/70 px-5 py-5 text-center space-y-1">
                <div className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  {isLo ? 'ເງິນເດືອນສຸດທິທີ່ໄດ້ຮັບ (ກີບ)' : 'Net Pay Payable (LAK)'}
                </div>
                <div className="text-3xl sm:text-4xl font-bold font-mono-tabular text-[#000055] dark:text-white tracking-tight">
                  {formatLakDisplay(selectedPayslip.netSalaryLak)}
                </div>
                <div className="text-[11px] text-slate-600 dark:text-slate-400 pt-1">
                  {isLo ? 'ນະໂຍບາຍອ້າງອີງ:' : 'Applied Policy:'}{' '}
                  <span className="font-medium text-slate-800 dark:text-slate-200">
                    {appliedPol
                      ? `${isLo ? appliedPol.nameLo : appliedPol.nameEn || appliedPol.nameLo} (${appliedPol.id})`
                      : selectedPayslip.policyId || '—'}
                  </span>
                </div>
              </div>

              {/* Quiet Step-by-Step Calculation Breakdown */}
              <div className="space-y-2 text-xs text-slate-700 dark:text-slate-300">
                <div className="flex justify-between py-1">
                  <span>{isLo ? '1. ເງິນເດືອນພື້ນຖານ' : '1. Base Salary'}</span>
                  <span className="font-mono-tabular">{formatLakDisplay(selectedPayslip.baseSalaryLak)}</span>
                </div>
                <div className="flex justify-between py-1">
                  <span>{isLo ? '2. ເງິນອຸດໜູນ ແລະ ໂບນັດ' : '2. Allowances & Bonuses'}</span>
                  <span className="font-mono-tabular">
                    {formatLakDisplay((selectedPayslip.allowancesLak || 0) + (selectedPayslip.bonusesLak || 0))}
                  </span>
                </div>
                <div className="flex justify-between py-1 text-slate-500 dark:text-slate-400">
                  <span>{isLo ? '3. ຄ່າລ່ວງເວລາ (ນະໂຍບາຍ LHSE = 0 ₭)' : '3. Overtime Pay (LHSE Policy = 0 LAK)'}</span>
                  <span className="font-mono-tabular">{formatLakDisplay(0)}</span>
                </div>
                <div className="flex justify-between font-semibold border-t border-slate-200 dark:border-slate-800 pt-2 text-slate-900 dark:text-white">
                  <span>{isLo ? 'ລາຍຮັບລວມກ່ອນຫັກ (Gross)' : 'Gross Earnings'}</span>
                  <span className="font-mono-tabular">{formatLakDisplay(selectedPayslip.grossEarningsLak)}</span>
                </div>
                <div className="flex justify-between py-1 text-[#C90808] dark:text-red-400">
                  <span>{isLo ? 'ຫັກ: ປະກັນສັງຄົມ' : 'Less: Social Security'}</span>
                  <span className="font-mono-tabular">{formatLakDisplay(-(selectedPayslip.socialSecurityLak || 0))}</span>
                </div>
                <div className="flex justify-between py-1 text-[#C90808] dark:text-red-400">
                  <span>{isLo ? 'ຫັກ: ອາກອນລາຍໄດ້ສ່ວນບຸກຄົນ' : 'Less: Personal Income Tax'}</span>
                  <span className="font-mono-tabular">{formatLakDisplay(-(selectedPayslip.taxLak || 0))}</span>
                </div>
                <div className="flex justify-between py-1 text-[#C90808] dark:text-red-400">
                  <span>{isLo ? 'ຫັກ: ລາຍການຫັກອື່ນໆ' : 'Less: Other Deductions'}</span>
                  <span className="font-mono-tabular">{formatLakDisplay(-(selectedPayslip.deductionsLak || 0))}</span>
                </div>
                <div className="flex justify-between text-sm font-bold border-t border-slate-200 dark:border-slate-800 pt-2.5 text-[#4F8F34] dark:text-emerald-400">
                  <span>{isLo ? 'ຍອດສຸດທິໂອນເຂົ້າບັນຊີ' : 'Net Pay (Whole LAK)'}</span>
                  <span className="font-mono-tabular">{formatLakDisplay(selectedPayslip.netSalaryLak)}</span>
                </div>
              </div>

              <div className="flex justify-end gap-2 no-print pt-1">
                <Button variant="outline" onClick={() => window.print()}>
                  <Printer className="w-4 h-4" /> {isLo ? 'ພິມໃບແຈ້ງເງິນເດືອນ' : 'Print Payslip'}
                </Button>
              </div>
            </div>
          );
        })()}
      </Modal>

      <Modal open={policyOpen} onClose={() => setPolicyOpen(false)} title={isLo ? 'ຕັ້ງຄ່ານະໂຍບາຍເງິນເດືອນ' : 'Configure LHSE Payroll Policy'}>
        <form onSubmit={handleCreatePolicy} className="space-y-3">
          <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800 text-xs text-amber-950 dark:text-amber-200 space-y-1">
            <div className="font-semibold">
              {isLo ? 'ຕ້ອງຢືນຢັນ (To Verify) — ບໍ່ໃຊ້ອັດຕາເລີ່ມຕົ້ນອັດຕະໂນມັດ' : 'To Verify — No Default Regulatory Rates'}
            </div>
            <p className="leading-relaxed">
              {isLo
                ? 'ອັດຕາພາສີລາຍໄດ້ສ່ວນບຸກຄົນ, ອັດຕາປະກັນສັງຄົມ ແລະ ໜ່ວຍປັດເສດຕ້ອງປ້ອນຕາມແຈ້ງການທາງການ ແລະ ອະນຸມັດກ່ອນຄິດໄລ່.'
                : 'Personal income tax rates, social security rates, and rounding units must be explicitly entered from verified official notices and approved before calculation.'}
            </p>
            <div className="text-[11px] text-amber-900/80 dark:text-amber-300/80">
              {LHSE_PENDING_CONFIRMATIONS.filter((c) => c.category === 'PAYROLL_TAX' || c.category === 'SOCIAL_SECURITY')
                .map((c) => (isLo ? c.labelLo : c.labelEn))
                .join(' · ')}
            </div>
          </div>
          <Input label={isLo ? 'ຊື່ນະໂຍບາຍ (ພາສາລາວ)' : 'Policy Name (Lao)'} value={pNameLo} onChange={(e) => setPNameLo(e.target.value)} required />
          <Input label={isLo ? 'ຊື່ນະໂຍບາຍ (ພາສາອັງກິດ)' : 'Policy Name (English)'} value={pNameEn} onChange={(e) => setPNameEn(e.target.value)} required />
          <div className="grid grid-cols-2 gap-2">
            <Input
              label={isLo ? 'ອາກອນ (%) — ຕ້ອງປ້ອນ' : 'Tax Rate (%) — Required'}
              type="text"
              inputMode="decimal"
              placeholder={isLo ? 'ເຊັ່ນ 5 ຫຼື 10' : 'e.g. 5 or 10'}
              value={pTax}
              onChange={(e) => setPTax(e.target.value)}
              required
            />
            <Input
              label={isLo ? 'ປະກັນສັງຄົມ (%) — ຕ້ອງປ້ອນ' : 'Social Security (%) — Required'}
              type="text"
              inputMode="decimal"
              placeholder={isLo ? 'ເຊັ່ນ 5.5' : 'e.g. 5.5'}
              value={pSso}
              onChange={(e) => setPSso(e.target.value)}
              required
            />
          </div>
          <p className="text-[11px] text-slate-600 dark:text-slate-400">
            {isLo
              ? 'ນະໂຍບາຍ LHSE: ບໍ່ມີການຄິດໄລ່ຄ່າລ່ວງເວລາ (OT = 0%). ຕ້ອງຜ່ານການອະນຸມັດຈາກຜູ້ກວດສອບຄົນລະຄົນກ່ອນນຳໃຊ້.'
              : 'LHSE Policy: Overtime compensation is permanently disabled (0%). Maker-checker approval required before use.'}
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setPolicyOpen(false)}>{t('common.cancel')}</Button>
            <Button type="submit">{isLo ? 'ບັນທຶກເພື່ອຂໍອະນຸມັດ' : 'Save for Approval'}</Button>
          </div>
        </form>
      </Modal>

      <Modal open={kpiOpen} onClose={() => setKpiOpen(false)} maxWidth="max-w-2xl" title={isLo ? 'ສ້າງການປະເມີນຜົນງານ (ນ້ຳໜັກ 100%)' : 'Create KPI Evaluation (100% Weight)'}>
        <form onSubmit={handleSaveKpi} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <Select
                label={isLo ? 'ພະນັກງານ' : 'Employee'}
                value={kEmpId}
                onChange={(e) => setKEmpId(e.target.value)}
                options={employees.map((e) => ({
                  value: e.id,
                  label: `${e.employeeCode} · ${e.fullNameLo} (${formatDepartmentCode(e.departmentId)})`
                }))}
              />
            </div>
            <Select
              label={isLo ? 'ປະເພດຮອບ' : 'Cycle Type'}
              value={kCycleType}
              onChange={(e) => {
                const nextType = e.target.value as KpiEvaluationRecord['cycleType'];
                setKCycleType(nextType);
                if (nextType === 'MONTHLY' && !isMonthlyCycleLabel(kCycle)) {
                  const cur = getCurrentFiscalMonth();
                  setKCycle(formatMonthlyCycleLabel(cur.fiscalYear, cur.month));
                } else if (nextType === 'QUARTERLY' && isMonthlyCycleLabel(kCycle)) {
                  const cur = getCurrentFiscalQuarter();
                  setKCycle(formatCycleLabel(cur.fiscalYear, cur.quarter));
                }
              }}
              options={[
                { value: 'MONTHLY', label: isLo ? 'ປະຈຳເດືອນ' : 'Monthly' },
                { value: 'QUARTERLY', label: isLo ? 'ປະຈຳໄຕມາດ' : 'Quarterly' },
                { value: 'SEMIANNUAL', label: isLo ? '6 ເດືອນ' : 'Semi-Annual' },
                { value: 'ANNUAL', label: isLo ? 'ປະຈຳປີ' : 'Annual' }
              ]}
            />
          </div>

          <Input
            label={isLo ? 'ຮອບການປະເມີນ' : 'Cycle Label'}
            placeholder={kCycleType === 'MONTHLY' ? '2026-04' : '2026-Q2'}
            value={kCycle}
            onChange={(e) => setKCycle(e.target.value)}
            required
          />

          {/* Active Weighting Template Context */}
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs">
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                {isLo ? 'ນຳໃຊ້ໂຄງສ້າງນ້ຳໜັກ:' : 'Using Weighting Matrix:'}
              </span>{' '}
              <span className="text-slate-700 dark:text-slate-300">
                {isLo ? activeEvalTemplate.nameLo : activeEvalTemplate.nameEn}
              </span>
              <span className="ml-1.5 font-mono-tabular text-slate-500 dark:text-slate-400">
                ({formatDepartmentCode(activeEvalTemplate.departmentId)}
                {activeEvalTemplate.isCustom ? ` · v${activeEvalTemplate.version}` : ''})
              </span>
            </div>
            {canManageHr && (
              <button
                type="button"
                onClick={() => {
                  setKpiOpen(false);
                  openWeightConfigForDept(activeEvalTemplate.departmentId);
                }}
                className="text-xs font-semibold text-[#0755AD] dark:text-sky-400 hover:underline inline-flex items-center gap-1"
              >
                <Sliders className="w-3.5 h-3.5" />
                {isLo ? 'ປັບນ້ຳໜັກພະແນກ' : 'Edit Dept Weights'}
              </button>
            )}
          </div>

          {matchingEvalTargetPlan ? (
            <div className="p-3 rounded-lg bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs text-emerald-900 dark:text-emerald-200">
                <span className="font-semibold">
                  {isMonthlyCycleLabel(matchingEvalTargetPlan.cycleLabel)
                    ? isLo
                      ? `ພົບແຜນເປົ້າໝາຍປະຈຳເດືອນ ${matchingEvalTargetPlan.cycleLabel}:`
                      : `Matched Monthly Target Plan (${matchingEvalTargetPlan.cycleLabel}):`
                    : isLo
                    ? `ພົບແຜນເປົ້າໝາຍປະຈຳໄຕມາດ ${matchingEvalTargetPlan.cycleLabel}:`
                    : `Matched Quarterly Target Plan (${matchingEvalTargetPlan.cycleLabel}):`}
                </span>{' '}
                <span className="font-mono-tabular">
                  {matchingEvalTargetPlan.targets.length} {isLo ? 'ເປົ້າໝາຍ' : 'targets'} · {matchingEvalTargetPlan.overallAttainmentPercent.toFixed(1)}% {isLo ? 'ບັນລຸ' : 'attained'} · Milestone {matchingEvalTargetPlan.milestoneProgressPercent.toFixed(1)}%
                </span>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => applyQuantitativePlanToEvaluation(matchingEvalTargetPlan)}
              >
                <Target className="w-3.5 h-3.5" />
                {isLo ? 'ດຶງຜົນສຳເລັດຕາມເປົ້າໝາຍ' : 'Import Quantitative Attainment'}
              </Button>
            </div>
          ) : (
            kCycleType === 'MONTHLY' &&
            canManageHr &&
            selectedEvalEmployee && (
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700/80 flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs text-slate-700 dark:text-slate-300">
                  {isLo
                    ? `ຍັງບໍ່ມີແຜນເປົ້າໝາຍ KPI ປະຈຳເດືອນ (${kCycle}) ສຳລັບພະນັກງານນີ້`
                    : `No monthly KPI target plan assigned for ${kCycle} yet.`}
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setKpiOpen(false);
                    openMonthlyTargetModal(selectedEvalEmployee.id, kCycle);
                  }}
                >
                  <Calendar className="w-3.5 h-3.5" />
                  {isLo ? 'ມອບໝາຍເປົ້າໝາຍເດືອນນີ້' : 'Assign Monthly Target'}
                </Button>
              </div>
            )
          )}

          {/* Dynamic Weighted Metric Score Inputs */}
          <div className="space-y-2.5">
            {activeEvalTemplate.metrics.map((metric) => {
              const meta = getCategoryMeta(metric.category);
              const val = kMetricScores[metric.id] ?? '85';
              const contribution = ((Math.max(0, Math.min(100, Number(val) || 0)) * metric.weightPercent) / 100).toFixed(2);
              return (
                <div
                  key={metric.id}
                  className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span
                        className="w-2 h-2 rounded-xs shrink-0"
                        style={{ backgroundColor: meta.color }}
                      />
                      <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {getMetricDisplayName(metric, lang)}
                      </span>
                      <span className="text-xs font-mono-tabular font-bold text-[#0755AD] dark:text-sky-400">
                        ({metric.weightPercent}%)
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {isLo ? 'ເປົ້າໝາຍ:' : 'Target:'} {metric.targetValue || '100%'} ·{' '}
                      <span className="font-mono-tabular">
                        +{contribution} {isLo ? 'ຄະແນນຖ່ວງ' : 'weighted pts'}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step={0.5}
                      value={val}
                      onChange={(e) =>
                        setKMetricScores((prev) => ({ ...prev, [metric.id]: e.target.value }))
                      }
                      aria-label={getMetricDisplayName(metric, lang)}
                      className="w-24 h-9 px-2.5 text-right font-mono-tabular text-xs font-bold rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0755AD]/30"
                      required
                    />
                    <span className="text-xs text-slate-500 dark:text-slate-400">/ 100</span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Live Calculated Weighted Total */}
          <div className="p-3 rounded-lg bg-blue-50/60 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800/60 flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              {isLo ? 'ຄະແນນຖ່ວງນ້ຳໜັກລວມ (ຄິດໄລ່ສົດ):' : 'Live Weighted Score Preview:'}
            </span>
            <span className="text-base font-bold font-mono-tabular text-[#0755AD] dark:text-sky-400">
              {liveEvalPreview.weightedScore.toFixed(2)} / 100
            </span>
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setKpiOpen(false)}>{t('common.cancel')}</Button>
            <Button type="submit">{isLo ? 'ສົ່ງຜົນປະເມີນ' : 'Submit KPI'}</Button>
          </div>
        </form>
      </Modal>

      <KpiWeightConfigModal
        open={weightModalOpen}
        onClose={() => setWeightModalOpen(false)}
        profile={profile}
        lang={lang}
        units={units}
        kpiWeightConfigs={kpiWeightConfigs}
        initialDepartmentId={weightModalDeptId}
      />

      <EmployeeKpiTargetModal
        open={targetModalOpen}
        onClose={() => {
          setTargetModalOpen(false);
          setEditingTargetRecord(null);
          setTargetModalYear(undefined);
          setTargetModalMonth(undefined);
        }}
        profile={profile}
        lang={lang}
        employees={employees}
        kpiWeightConfigs={kpiWeightConfigs}
        existingTargets={employeeKpiTargets}
        initialEmployeeId={targetModalEmpId}
        initialPeriodMode={targetModalPeriodMode}
        initialFiscalYear={targetModalYear}
        initialMonth={targetModalMonth}
        editingRecord={editingTargetRecord}
      />

      <KpiCheckinReviewModal
        open={Boolean(reviewingCheckin)}
        onClose={() => setReviewingCheckin(null)}
        checkin={reviewingCheckin}
        employeeName={(() => {
          if (!reviewingCheckin) return undefined;
          const emp = employees.find((e) => e.id === reviewingCheckin.employeeId);
          return emp ? (isLo ? emp.fullNameLo : emp.fullNameEn || emp.fullNameLo) : reviewingCheckin.employeeId;
        })()}
        employeeCode={
          reviewingCheckin
            ? employees.find((e) => e.id === reviewingCheckin.employeeId)?.employeeCode
            : undefined
        }
        profile={profile}
        lang={lang}
      />

      <Modal open={trnOpen} onClose={() => setTrnOpen(false)} title={isLo ? 'ສະເໜີຊື່ຝຶກອົບຮົມ' : 'Training Nomination'}>
        <form onSubmit={handleSaveTraining} className="space-y-3">
          <Select label={isLo ? 'ພະນັກງານ' : 'Employee'} value={trnEmpId} onChange={(e) => setTrnEmpId(e.target.value)} options={employees.map((e) => ({ value: e.id, label: `${e.employeeCode} · ${e.fullNameLo}` }))} />
          <Input label={isLo ? 'ຊື່ຫຼັກສູດ (ພາສາລາວ)' : 'Course Title (Lao)'} value={trnTitleLo} onChange={(e) => setTrnTitleLo(e.target.value)} required />
          <Input label={isLo ? 'ຊື່ຫຼັກສູດ (ພາສາອັງກິດ)' : 'Course Title (English)'} value={trnTitleEn} onChange={(e) => setTrnTitleEn(e.target.value)} required />
          <Input label={isLo ? 'ສະຖາບັນ / ຜູ້ຈັດອົບຮົມ' : 'Provider'} value={trnProvider} onChange={(e) => setTrnProvider(e.target.value)} />
          <div className="grid grid-cols-2 gap-2">
            <Input
              label={isLo ? 'ຄ່າໃຊ້ຈ່າຍ (ຈຳນວນເຕັມກີບ — ປ້ອນ 0 ຖ້າຟຣີ)' : 'Cost (Whole LAK — enter 0 if free)'}
              type="text"
              inputMode="numeric"
              placeholder="0"
              value={trnCost}
              onChange={(e) => setTrnCost(e.target.value)}
              required
            />
            <DatePicker label={isLo ? 'ວັນໝົດອາຍຸໃບຢັ້ງຢືນ' : 'Certificate Expiry'} value={trnExpiry} onChange={(e) => setTrnExpiry(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setTrnOpen(false)}>{t('common.cancel')}</Button>
            <Button type="submit">{t('common.submit')}</Button>
          </div>
        </form>
      </Modal>

      <Modal open={welOpen} onClose={() => setWelOpen(false)} title={isLo ? 'ຍື່ນຄຳຮ້ອງເບີກສະຫວັດດີການ' : 'Submit Welfare Claim'}>
        <form onSubmit={handleSaveWelfare} className="space-y-3">
          <Select
            label={isLo ? 'ປະເພດສະຫວັດດີການ' : 'Benefit Type'}
            value={welType}
            onChange={(e) => setWelType(e.target.value)}
            options={[
              { value: 'MEDICAL', label: translateDomainEnum('MEDICAL', lang) },
              { value: 'BIRTH', label: translateDomainEnum('BIRTH', lang) },
              { value: 'FUNERAL', label: translateDomainEnum('FUNERAL', lang) },
              { value: 'EMERGENCY', label: translateDomainEnum('EMERGENCY', lang) }
            ]}
          />
          <Input label={isLo ? 'ຫົວຂໍ້ຄຳຮ້ອງ (ພາສາລາວ)' : 'Title (Lao)'} value={welTitleLo} onChange={(e) => setWelTitleLo(e.target.value)} required />
          <Input label={isLo ? 'ຫົວຂໍ້ຄຳຮ້ອງ (ພາສາອັງກິດ)' : 'Title (English)'} value={welTitleEn} onChange={(e) => setWelTitleEn(e.target.value)} required />
          <Input
            label={isLo ? 'ຈຳນວນເງິນທີ່ຂໍເບີກ (ຈຳນວນເຕັມກີບ, > 0)' : 'Requested Amount (Whole LAK, > 0)'}
            type="text"
            inputMode="numeric"
            placeholder="500,000"
            value={welAmount}
            onChange={(e) => setWelAmount(e.target.value)}
            required
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setWelOpen(false)}>{t('common.cancel')}</Button>
            <Button type="submit">{t('common.submit')}</Button>
          </div>
        </form>
      </Modal>

      <Modal open={tripOpen} onClose={() => setTripOpen(false)} title={isLo ? 'ຍື່ນຄຳຮ້ອງເດີນທາງໄປວຽກ' : 'Business Travel Request'}>
        <form onSubmit={handleSaveTrip} className="space-y-3">
          <Input label={isLo ? 'ປາຍທາງ' : 'Destination'} value={tripDest} onChange={(e) => setTripDest(e.target.value)} required />
          <Input label={isLo ? 'ຈຸດປະສົງ' : 'Purpose'} value={tripPurpose} onChange={(e) => setTripPurpose(e.target.value)} required />
          <div className="grid grid-cols-2 gap-2">
            <DatePicker label={isLo ? 'ວັນທີອອກເດີນທາງ' : 'Departure'} value={tripDep} onChange={(e) => setTripDep(e.target.value)} required />
            <DatePicker label={isLo ? 'ວັນທີກັບຄືນ' : 'Return'} value={tripRet} onChange={(e) => setTripRet(e.target.value)} required />
          </div>
          <Input
            label={isLo ? 'ງົບປະມານຄາດຄະເນ (ຈຳນວນເຕັມກີບ, > 0)' : 'Estimated Budget (Whole LAK, > 0)'}
            type="text"
            inputMode="numeric"
            placeholder="1,500,000"
            value={tripBudget}
            onChange={(e) => setTripBudget(e.target.value)}
            required
          />
          <label className="flex items-center gap-2 text-xs">
            <input type="checkbox" checked={tripNeedVehicle} onChange={(e) => setTripNeedVehicle(e.target.checked)} />
            {isLo ? 'ຕ້ອງການລົດສຳນັກງານ (ສົ່ງຕໍ່ໄປລະບົບຈອງລົດອັດຕະໂນມັດ)' : 'Requires Corporate Vehicle (triggers Fleet Booking workflow)'}
          </label>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setTripOpen(false)}>{t('common.cancel')}</Button>
            <Button type="submit">{t('common.submit')}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
