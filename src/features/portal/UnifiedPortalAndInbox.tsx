import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  Banknote,
  CalendarCheck,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  Clock,
  FileCheck,
  Flag,
  Inbox,
  Laptop,
  Lock,
  RotateCcw,
  Send,
  ShieldAlert,
  Target,
  UserCheck,
  XCircle
} from 'lucide-react';
import { Button, DataTable, KpiCard, ModuleBanner, StatusBadge, Tabs, type ColumnDef } from '../../components/ui';
import {
  ModuleBarChartCard,
  ModulePieChartCard,
  aggregateCounts
} from '../../components/charts/ModuleAnalyticsSection';
import { CARD_GRID_TONES, getCardGridTone } from '../../config/moduleIcons';
import { KpiCheckinModal } from './KpiCheckinModal';
import { KpiCheckinReviewModal } from './KpiCheckinReviewModal';
import { QuickLeaveRequestModal } from './QuickLeaveRequestModal';
import { LeaveApprovalProgressStepper } from '../../components/hrm/LeaveApprovalProgressStepper';
import { evaluateLeaveApprovalGuard, isOwnLeaveRequest } from '../../utils/leaveApprovalWorkflow';
import { useToast } from '../../hooks/useToast';
import { apiFetch, formatDepartmentCode, formatVientianeDate, updateScopedDoc, writeAuditLog } from '../../services/firestoreService';
import {
  computeAgeYears,
  formatEmployeeEducation,
  formatGenderLabel
} from '../../utils/demographics';
import { formatCurrencyLak, formatDays, translateStatus } from '../../utils/laoLabels';
import { filterRecordsByDepartment, matchesDepartmentScope } from '../../utils/departmentScope';
import {
  approveOrRejectLeaveAtomic,
  buildWorkflowTransitionPayload,
  LeaveTransactionError
} from '../../utils/leaveTransaction';
import { isMonthlyCycleLabel } from '../../utils/employeeKpiTargets';
import {
  findApproachingMonthlyKpiMilestones,
  formatMilestoneDeadlineCountdown
} from '../../utils/kpiMilestoneAlerts';
import type {
  AssetRecord,
  AttendanceEventRecord,
  BusinessTripRecord,
  ContractRecord,
  DocumentRecord,
  EmployeeKpiTargetRecord,
  EmployeeRecord,
  EmployeeTransfer,
  HolidayRecord,
  KpiEvaluationRecord,
  KpiProgressCheckinRecord,
  LanguageCode,
  LeaveBalanceRecord,
  LeaveRequestRecord,
  LeaveTypeRecord,
  MainModuleId,
  OrganizationalUnit,
  PayrollRecordItem,
  PurchaseRequestRecord,
  ReportingRelationship,
  UserProfile,
  VehicleBookingRecord
} from '../../types/enterprise';

interface UnifiedApprovalItem {
  id: string;
  collection: string;
  moduleKey: string;
  moduleLabel: string;
  title: string;
  departmentId: string;
  status: string;
  createdBy: string;
  createdAt: string;
  version: number;
}

export const UnifiedPortalAndInbox: React.FC<{
  mode: 'approvals' | 'portal';
  profile: UserProfile;
  lang: LanguageCode;
  selectedDepartment?: string;
  onNavigate: (mod: MainModuleId) => void;
  units?: OrganizationalUnit[];
  relationships?: ReportingRelationship[];
  employees: EmployeeRecord[];
  transfers: EmployeeTransfer[];
  leaveRequests: LeaveRequestRecord[];
  leaveTypes?: LeaveTypeRecord[];
  leaveBalances?: LeaveBalanceRecord[];
  holidays?: HolidayRecord[];
  payrollRecords: PayrollRecordItem[];
  kpiEvaluations: KpiEvaluationRecord[];
  employeeKpiTargets?: EmployeeKpiTargetRecord[];
  kpiCheckins?: KpiProgressCheckinRecord[];
  businessTrips: BusinessTripRecord[];
  documents: DocumentRecord[];
  purchaseRequests: PurchaseRequestRecord[];
  contracts: ContractRecord[];
  assets: AssetRecord[];
  vehicleBookings: VehicleBookingRecord[];
  attendanceEvents: AttendanceEventRecord[];
}> = ({
  mode,
  profile,
  lang,
  selectedDepartment = 'ALL',
  onNavigate,
  units = [],
  relationships = [],
  employees,
  transfers,
  leaveRequests,
  leaveTypes = [],
  leaveBalances = [],
  holidays = [],
  payrollRecords,
  kpiEvaluations,
  employeeKpiTargets = [],
  kpiCheckins = [],
  businessTrips,
  documents,
  purchaseRequests,
  contracts,
  assets,
  vehicleBookings,
  attendanceEvents
}) => {
  const { t } = useTranslation();
  const { pushToast } = useToast();
  const isLo = lang === 'lo';
  const [inboxTab, setInboxTab] = React.useState('pending');
  const [busyItemIds, setBusyItemIds] = React.useState<Record<string, boolean>>({});

  // Self-service & review modals
  const [leaveModalOpen, setLeaveModalOpen] = React.useState(false);
  const [editingLeaveReq, setEditingLeaveReq] = React.useState<LeaveRequestRecord | null>(null);
  const [checkinModalOpen, setCheckinModalOpen] = React.useState(false);
  const [checkinInitialPlanId, setCheckinInitialPlanId] = React.useState<string | undefined>(undefined);
  const [editingCheckin, setEditingCheckin] = React.useState<KpiProgressCheckinRecord | null>(null);
  const [reviewingCheckin, setReviewingCheckin] = React.useState<KpiProgressCheckinRecord | null>(null);

  // V3.3 Phase 04 (V33-P04-003): Block any UNASSIGNED account and strictly exclude read-only AUDITOR from approval mutations
  const isReadOnlyUnassigned = profile.departmentId === 'UNASSIGNED';
  const isApprover =
    !isReadOnlyUnassigned &&
    profile.roleTemplate !== 'AUDITOR' &&
    (profile.category === 'ADMIN' ||
      profile.roleTemplate === 'EXECUTIVE_USER' ||
      profile.roleTemplate === 'FINANCE_REVIEWER');

  const empMap = React.useMemo(() => new Map(employees.map((e) => [e.id, e])), [employees]);

  const unifiedItems = React.useMemo<UnifiedApprovalItem[]>(() => {
    const items: UnifiedApprovalItem[] = [];
    transfers.forEach((tr) =>
      items.push({
        id: tr.id,
        collection: 'employee_transfers',
        moduleKey: 'TRANSFER',
        moduleLabel: isLo ? 'ການຍົກຍ້າຍ' : 'Transfer',
        title: `${formatDepartmentCode(tr.fromDepartmentId)} → ${formatDepartmentCode(tr.toDepartmentId)}`,
        departmentId: tr.departmentId,
        status: tr.status,
        createdBy: tr.createdBy,
        createdAt: tr.createdAt,
        version: tr.version || 1
      })
    );
    leaveRequests.forEach((lr) =>
      items.push({
        id: lr.id,
        collection: 'leave_requests',
        moduleKey: 'LEAVE',
        moduleLabel: isLo ? 'ການລາພັກ' : 'Leave',
        title: `${formatDays(lr.daysRequested, lang)} · ${lr.reason}`,
        departmentId: lr.departmentId,
        status: lr.status,
        createdBy: lr.createdBy,
        createdAt: lr.createdAt,
        version: lr.version || 1
      })
    );
    kpiCheckins.forEach((kc) => {
      const emp = empMap.get(kc.employeeId);
      const empName = emp ? (isLo ? emp.fullNameLo : emp.fullNameEn || emp.fullNameLo) : kc.employeeId;
      items.push({
        id: kc.id,
        collection: 'kpi_checkins',
        moduleKey: 'KPI',
        moduleLabel: isLo ? 'ຄວາມຄືບໜ້າ KPI' : 'KPI Check-In',
        title: `${kc.cycleLabel} · ${empName} · ${kc.proposedAttainmentPercent.toFixed(1)}% / ${kc.proposedMilestoneProgressPercent.toFixed(1)}%`,
        departmentId: kc.departmentId,
        status: kc.status,
        createdBy: kc.createdBy,
        createdAt: kc.createdAt,
        version: kc.version || 1
      });
    });
    documents.forEach((d) =>
      items.push({
        id: d.id,
        collection: 'documents',
        moduleKey: 'DOCUMENT',
        moduleLabel: isLo ? 'ເອກະສານ' : 'Document',
        title: `${d.registrationNumber} · ${d.title}`,
        departmentId: d.departmentId,
        status: d.status,
        createdBy: d.createdBy,
        createdAt: d.createdAt,
        version: d.version || 1
      })
    );
    purchaseRequests.forEach((p) =>
      items.push({
        id: p.id,
        collection: 'purchase_requests',
        moduleKey: 'PROCUREMENT',
        moduleLabel: isLo ? 'ການຈັດຊື້' : 'Procurement',
        title: `${p.prNumber} · ${p.purpose}`,
        departmentId: p.departmentId,
        status: p.status,
        createdBy: p.createdBy,
        createdAt: p.createdAt,
        version: p.version || 1
      })
    );
    vehicleBookings.forEach((v) =>
      items.push({
        id: v.id,
        collection: 'vehicle_bookings',
        moduleKey: 'FLEET',
        moduleLabel: isLo ? 'ພາຫະນະ' : 'Fleet',
        title: v.purpose || v.vehicleId,
        departmentId: v.departmentId,
        status: v.status,
        createdBy: v.createdBy,
        createdAt: v.createdAt,
        version: v.version || 1
      })
    );
    return items
      .filter((item) => matchesDepartmentScope(item.departmentId, selectedDepartment))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [transfers, leaveRequests, kpiCheckins, empMap, documents, purchaseRequests, vehicleBookings, isLo, lang, selectedDepartment]);

  const pendingItems = unifiedItems.filter((i) =>
    ['SUBMITTED', 'REGISTERED', 'IN_REVIEW', 'DEPARTMENT_REVIEW', 'HR_REVIEW', 'BUDGET_REVIEW', 'FLEET_REVIEW'].includes(i.status)
  );
  const mySubmitted = unifiedItems.filter((i) => i.createdBy === profile.uid);
  const completedItems = unifiedItems.filter((i) => ['APPROVED', 'COMPLETED', 'RELEASED', 'CLOSED'].includes(i.status));

  const handleDecision = async (item: UnifiedApprovalItem, decision: 'APPROVED' | 'REJECTED' | 'RETURNED') => {
    if (!isApprover) return;
    if (busyItemIds[item.id]) return;

    if (item.moduleKey === 'KPI') {
      const targetCheckin = kpiCheckins.find((kc) => kc.id === item.id);
      if (!targetCheckin) {
        pushToast('error', isLo ? 'ບໍ່ພົບຂໍ້ມູນລາຍງານຄວາມຄືບໜ້າ KPI' : 'KPI check-in record not found');
        return;
      }
      setReviewingCheckin(targetCheckin);
      return;
    }

    setBusyItemIds((prev) => ({ ...prev, [item.id]: true }));
    try {
      if (item.moduleKey === 'LEAVE') {
        const leaveReq = leaveRequests.find((lr) => lr.id === item.id);
        if (!leaveReq) {
          pushToast('error', isLo ? 'ບໍ່ພົບຂໍ້ມູນຄຳຮ້ອງລາພັກ' : 'Leave request record not found');
          return;
        }
        const { nextStatus } = await approveOrRejectLeaveAtomic({
          profile,
          request: leaveReq,
          decision,
          leaveTypes,
          leaveBalances,
          employees
        });
        pushToast('success', `${item.moduleLabel}: ${translateStatus(nextStatus, lang)}`);
        return;
      }

      const expectedVersion = item.version || 1;
      const idempotencyKey = `inbox-${item.moduleKey}-${item.id}-v${expectedVersion}-${decision}`;
      const payload = buildWorkflowTransitionPayload({
        moduleKey: item.moduleKey,
        recordId: item.id,
        collection: item.collection,
        departmentId: item.departmentId,
        currentStatus: item.status,
        creatorUid: item.createdBy,
        decision,
        expectedVersion,
        idempotencyKey
      });

      const committed = await apiFetch<{
        allowed: boolean;
        committed?: boolean;
        nextStatus?: string;
        error?: string;
        reason?: string;
        code?: string;
      }>(
        '/api/v1/workflows/commit',
        profile,
        {
          method: 'POST',
          headers: { 'Idempotency-Key': idempotencyKey },
          body: JSON.stringify(payload)
        }
      );
      if (!committed.allowed) {
        pushToast('error', committed.error || committed.reason || (isLo ? 'ບໍ່ສາມາດອະນຸມັດລາຍການນີ້ໄດ້' : 'Workflow commit denied'));
        return;
      }
      const nextStatus = committed.nextStatus || decision;
      pushToast('success', `${item.moduleLabel}: ${translateStatus(nextStatus, lang)}`);
    } catch (err) {
      if (err instanceof LeaveTransactionError) {
        if (err.code === 'INSUFFICIENT_LEAVE_BALANCE') {
          pushToast(
            'error',
            isLo
              ? `ວັນລາຄົງເຫຼືອບໍ່ພຽງພໍ (ເຫຼືອ ${err.availableDays ?? 0} ມື້ < ຂໍ ${err.requestedDays ?? 0} ມື້)`
              : err.message
          );
          return;
        }
        if (err.code === 'LEAVE_CROSS_YEAR_POLICY_REQUIRED') {
          pushToast(
            'error',
            isLo
              ? 'ຄຳຮ້ອງລາພັກຂ້າມປີປະຕິທິນ ຕ້ອງແຍກສົ່ງເປັນ 2 ຄຳຮ້ອງຕາມປີ'
              : err.message
          );
          return;
        }
        if (err.code === 'VERSION_CONFLICT') {
          pushToast(
            'error',
            isLo
              ? 'ຂໍ້ມູນຖືກປັບປຸງໂດຍຜູ້ໃຊ້ອື່ນແລ້ວ — ກະລຸນາໂຫຼດຄືນໃໝ່'
              : err.message
          );
          return;
        }
      }
      pushToast(
        'error',
        err instanceof Error
          ? err.message
          : isLo
          ? 'ການກວດສອບຂັ້ນຕອນອະນຸມັດບໍ່ຜ່ານ'
          : 'Workflow transition validation failed'
      );
    } finally {
      setBusyItemIds((prev) => {
        const next = { ...prev };
        delete next[item.id];
        return next;
      });
    }
  };

  if (mode === 'approvals') {
    const displayed = inboxTab === 'pending' ? pendingItems : inboxTab === 'mine' ? mySubmitted : completedItems;
    const cols: Array<ColumnDef<UnifiedApprovalItem>> = [
      { key: 'mod', header: isLo ? 'ໂມດູນ' : 'Module', render: (r) => <span className="font-semibold">{r.moduleLabel}</span> },
      {
        key: 'title',
        header: isLo ? 'ລາຍລະອຽດຄຳຮ້ອງ' : 'Request Summary',
        render: (r) => {
          const leaveReq = r.moduleKey === 'LEAVE' ? leaveRequests.find((lr) => lr.id === r.id) : undefined;
          return (
            <div className="space-y-1.5">
              <div>{r.title}</div>
              {leaveReq && (
                <LeaveApprovalProgressStepper
                  request={leaveReq}
                  lang={lang}
                  employees={employees}
                  units={units}
                  relationships={relationships}
                  variant="compact"
                />
              )}
            </div>
          );
        }
      },
      { key: 'dept', header: t('common.department'), render: (r) => <span className="font-mono-tabular">{formatDepartmentCode(r.departmentId)}</span> },
      { key: 'date', header: isLo ? 'ວັນທີສົ່ງ' : 'Submitted', render: (r) => formatVientianeDate(r.createdAt) },
      { key: 'status', header: t('common.status'), render: (r) => <StatusBadge status={r.status} /> },
      {
        key: 'act',
        header: t('common.actions'),
        render: (r) => {
          if (!isApprover || !pendingItems.some((p) => p.id === r.id)) {
            if (r.moduleKey === 'KPI') {
              const targetCheckin = kpiCheckins.find((kc) => kc.id === r.id);
              if (targetCheckin) {
                return (
                  <Button size="sm" variant="ghost" onClick={() => setReviewingCheckin(targetCheckin)}>
                    {isLo ? 'ເບິ່ງລາຍລະອຽດ' : 'Details'}
                  </Button>
                );
              }
            }
            return '—';
          }
          const isBusy = Boolean(busyItemIds[r.id]);
          if (r.moduleKey === 'LEAVE') {
            const leaveReq = leaveRequests.find((lr) => lr.id === r.id);
            if (leaveReq) {
              const guard = evaluateLeaveApprovalGuard({
                request: leaveReq,
                profile,
                employees,
                units,
                relationships
              });
              if (guard.isSelfRequest) {
                return (
                  <span
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-800 dark:text-amber-300 bg-amber-100/80 dark:bg-amber-950/60 border border-amber-300/70 dark:border-amber-800 px-2 py-0.5 rounded-md"
                    title={isLo ? guard.blockedReasonLo : guard.blockedReasonEn}
                  >
                    <Lock className="w-3 h-3" />
                    {isLo ? 'ບໍ່ສາມາດອະນຸມັດເອງ' : 'No Self-Approve'}
                  </span>
                );
              }
              if (!guard.canApprove) {
                return (
                  <span
                    className="text-[11px] font-medium text-amber-700 dark:text-amber-400"
                    title={isLo ? guard.blockedReasonLo : guard.blockedReasonEn}
                  >
                    {isLo ? guard.actionLabelLo : guard.actionLabelEn}
                  </span>
                );
              }
              return (
                <div className="flex flex-wrap gap-1">
                  <Button size="sm" disabled={isBusy} onClick={() => handleDecision(r, 'APPROVED')}>
                    {isLo ? guard.actionLabelLo : guard.actionLabelEn}
                  </Button>
                  <Button size="sm" variant="outline" disabled={isBusy} onClick={() => handleDecision(r, 'RETURNED')}>
                    {isLo ? 'ສົ່ງຄືນແກ້ໄຂ' : 'Return'}
                  </Button>
                  <Button size="sm" variant="ghost" disabled={isBusy} onClick={() => handleDecision(r, 'REJECTED')}>
                    {t('common.reject')}
                  </Button>
                </div>
              );
            }
          }
          if (r.createdBy === profile.uid) {
            return (
              <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400 italic">
                <Lock className="w-3 h-3" />
                {isLo ? 'ບໍ່ສາມາດອະນຸມັດໃຫ້ຕົນເອງ' : 'Self (Maker-Checker)'}
              </span>
            );
          }
          if (r.moduleKey === 'KPI') {
            return (
              <Button size="sm" onClick={() => handleDecision(r, 'APPROVED')}>
                {isLo ? 'ກວດສອບ / ອະນຸມັດ' : 'Review & Decide'}
              </Button>
            );
          }
          const isHrWorkflow = ['LEAVE', 'TRANSFER'].includes(r.moduleKey);
          const isHrVerifier = profile.roleTemplate === 'SUPER_ADMIN' || profile.roleTemplate === 'HR_ADMIN';
          if (isHrWorkflow && r.status === 'HR_REVIEW' && !isHrVerifier) {
            return (
              <span className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
                {isLo ? 'ລໍຖ້າ HR ຢັ້ງຢືນຂັ້ນສຸດທ້າຍ' : 'Awaiting final HR confirmation'}
              </span>
            );
          }
          const approveLabel = isHrWorkflow
            ? isHrVerifier
              ? isLo
                ? 'HR ຢັ້ງຢືນ & ອະນຸມັດ'
                : 'HR Verify & Approve'
              : isLo
              ? 'ເຫັນດີ → ສົ່ງ HR ຢັ້ງຢືນ'
              : 'Endorse → HR Verify'
            : t('common.approve');
          return (
            <div className="flex gap-1">
              <Button size="sm" disabled={isBusy} onClick={() => handleDecision(r, 'APPROVED')}>{approveLabel}</Button>
              <Button size="sm" variant="outline" disabled={isBusy} onClick={() => handleDecision(r, 'RETURNED')}>{isLo ? 'ສົ່ງຄືນແກ້ໄຂ' : 'Return'}</Button>
              <Button size="sm" variant="ghost" disabled={isBusy} onClick={() => handleDecision(r, 'REJECTED')}>{t('common.reject')}</Button>
            </div>
          );
        }
      }
    ];

    const reviewedEmp = reviewingCheckin ? empMap.get(reviewingCheckin.employeeId) : undefined;

    return (
      <div className="space-y-6">
        <ModuleBanner
          tone="amber"
          icon={<Inbox className="w-5 h-5" />}
          title={t('modules.approvals')}
          subtitle={
            isLo
              ? 'ຄິວອະນຸມັດລວມທຸກໂມດູນ ຄວບຄຸມຕາມຂອບເຂດພະແນກ ແລະ ບົດບາດ'
              : 'Centralized cross-module workflow queue scoped by department and role'
          }
          rightContent={
            <div className="px-3 py-1.5 rounded-md bg-white/95 dark:bg-slate-900/95 border border-white/40 dark:border-slate-700 shadow-xs">
              <StatusBadge status="ACTIVE" label={isLo ? `ລໍຖ້າ ${pendingItems.length} ລາຍການ` : `${pendingItems.length} Pending`} />
            </div>
          }
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <KpiCard title={isLo ? 'ຄຳຮ້ອງທັງໝົດໃນຄິວ' : 'Total Queue Items'} value={unifiedItems.length} tone="primary" icon={<Inbox className="w-4 h-4" />} />
          <KpiCard title={isLo ? 'ລໍຖ້າກວດສອບ/ອະນຸມັດ' : 'Pending Review'} value={pendingItems.length} tone="warning" icon={<Clock className="w-4 h-4" />} />
          <KpiCard title={isLo ? 'ອະນຸມັດ/ສຳເລັດແລ້ວ' : 'Approved / Completed'} value={completedItems.length} tone="success" icon={<FileCheck className="w-4 h-4" />} />
          <KpiCard title={isLo ? 'ສົ່ງໂດຍຂ້ອຍ' : 'Submitted By Me'} value={mySubmitted.length} tone="indigo" icon={<Send className="w-4 h-4" />} />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <ModuleBarChartCard
            title={isLo ? 'ຄຳຮ້ອງຕາມໂມດູນ' : 'Workflow Queue by Module'}
            data={aggregateCounts(unifiedItems, (i) => i.moduleLabel)}
            color="#0755AD"
            accent="amber"
          />
          <ModulePieChartCard
            title={isLo ? 'ຄຳຮ້ອງຕາມສະຖານະ' : 'Workflow Queue by Status'}
            data={aggregateCounts(unifiedItems, (i) => i.status)}
            accent="blue"
          />
        </div>

        <Tabs
          activeId={inboxTab}
          onChange={setInboxTab}
          items={[
            { id: 'pending', label: isLo ? `ລໍຖ້າຂ້ອຍກວດສອບ (${pendingItems.length})` : `Pending My Review (${pendingItems.length})` },
            { id: 'mine', label: isLo ? `ສົ່ງໂດຍຂ້ອຍ (${mySubmitted.length})` : `Submitted By Me (${mySubmitted.length})` },
            { id: 'completed', label: isLo ? `ອະນຸມັດ / ສຳເລັດແລ້ວ (${completedItems.length})` : `Approved / Completed (${completedItems.length})` }
          ]}
        />

        <DataTable data={displayed} columns={cols} keyExtractor={(r) => `${r.collection}-${r.id}`} />

        <KpiCheckinReviewModal
          open={Boolean(reviewingCheckin)}
          onClose={() => setReviewingCheckin(null)}
          checkin={reviewingCheckin}
          employeeName={reviewedEmp ? (isLo ? reviewedEmp.fullNameLo : reviewedEmp.fullNameEn || reviewedEmp.fullNameLo) : undefined}
          employeeCode={reviewedEmp?.employeeCode}
          profile={profile}
          lang={lang}
        />
      </div>
    );
  }

  // Self-Service Portal
  const selfEmp = employees.find((e) => e.linkedUserId === profile.uid || e.email === profile.email);
  const myPayslips = payrollRecords.filter((p) => p.linkedUserId === profile.uid || p.createdBy === profile.uid);
  const myAssets = assets.filter((a) => selfEmp && a.assignedEmployeeId === selfEmp.id);
  const myAttendance = attendanceEvents.filter((a) => a.createdBy === profile.uid || (selfEmp && a.employeeId === selfEmp.id));
  const scopedContracts = filterRecordsByDepartment(contracts, selectedDepartment);

  const myTargets = React.useMemo(
    () =>
      employeeKpiTargets
        .filter((tItem) => tItem.status !== 'ARCHIVED' && ((selfEmp && tItem.employeeId === selfEmp.id) || tItem.linkedUserId === profile.uid))
        .sort((a, b) => b.cycleLabel.localeCompare(a.cycleLabel)),
    [employeeKpiTargets, selfEmp, profile.uid]
  );

  const myKpiCheckins = React.useMemo(
    () =>
      kpiCheckins
        .filter((kc) => kc.createdBy === profile.uid || kc.linkedUserId === profile.uid || (selfEmp && kc.employeeId === selfEmp.id))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [kpiCheckins, profile.uid, selfEmp]
  );

  const myLeaveRequests = React.useMemo(
    () =>
      leaveRequests
        .filter((lr) => lr.createdBy === profile.uid || (selfEmp && lr.employeeId === selfEmp.id))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [leaveRequests, profile.uid, selfEmp]
  );

  const currentYear = new Date().getUTCFullYear();
  const activeLeaveTypes = React.useMemo(() => {
    const approved = leaveTypes.filter((lt) => lt.status === 'ACTIVE' && lt.approvalStatus === 'APPROVED');
    return approved.length > 0 ? approved : leaveTypes.filter((lt) => lt.status !== 'ARCHIVED');
  }, [leaveTypes]);

  const leaveTypeMap = React.useMemo(() => new Map(leaveTypes.map((lt) => [lt.id, lt])), [leaveTypes]);

  const myLeaveBalanceSummary = React.useMemo(() => {
    const empId = selfEmp?.id || profile.uid;
    return activeLeaveTypes.slice(0, 4).map((lt) => {
      const explicitBal = leaveBalances.find(
        (b) => b.leaveTypeId === lt.id && b.year === currentYear && (b.employeeId === empId || b.createdBy === profile.uid)
      );
      if (explicitBal) {
        return {
          leaveType: lt,
          entitlement: explicitBal.openingBalance,
          used: explicitBal.used,
          remaining: explicitBal.remaining
        };
      }
      const usedApproved = myLeaveRequests
        .filter((r) => r.status === 'APPROVED' && r.leaveTypeId === lt.id && (r.startDate || '').startsWith(String(currentYear)))
        .reduce((acc, r) => acc + (r.daysRequested || 0), 0);
      const remaining = Math.max(0, Math.round((lt.annualEntitlementDays - usedApproved) * 10) / 10);
      return {
        leaveType: lt,
        entitlement: lt.annualEntitlementDays,
        used: usedApproved,
        remaining
      };
    });
  }, [activeLeaveTypes, leaveBalances, myLeaveRequests, selfEmp?.id, profile.uid, currentYear]);

  const handleCancelLeaveRequest = async (req: LeaveRequestRecord) => {
    if (req.createdBy !== profile.uid || !['SUBMITTED', 'RETURNED'].includes(req.status)) return;
    try {
      await updateScopedDoc('leave_requests', req.id, {
        status: 'CANCELLED',
        updatedAt: new Date().toISOString(),
        version: (req.version || 1) + 1
      });
      await writeAuditLog(profile, 'LEAVE_REQUEST_CANCELLED', 'LEAVE', req.id, 'SUCCESS', `${req.daysRequested}d cancelled by requester`, req.departmentId).catch(() => {});
      pushToast('success', isLo ? 'ຍົກເລີກຄຳຮ້ອງລາພັກແລ້ວ' : 'Leave request cancelled');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : isLo ? 'ຍົກເລີກບໍ່ສຳເລັດ' : 'Failed to cancel leave request');
    }
  };

  const handleCancelKpiCheckin = async (kc: KpiProgressCheckinRecord) => {
    if (kc.createdBy !== profile.uid || !['SUBMITTED', 'RETURNED'].includes(kc.status)) return;
    try {
      await updateScopedDoc('kpi_checkins', kc.id, {
        status: 'CANCELLED',
        updatedAt: new Date().toISOString(),
        version: (kc.version || 1) + 1
      });
      await writeAuditLog(profile, 'KPI_CHECKIN_CANCELLED', 'KPI_CHECKIN', kc.id, 'SUCCESS', `${kc.cycleLabel} cancelled by employee`, kc.departmentId).catch(() => {});
      pushToast('success', isLo ? 'ຍົກເລີກລາຍງານຄວາມຄືບໜ້າ KPI ແລ້ວ' : 'KPI check-in cancelled');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : isLo ? 'ຍົກເລີກບໍ່ສຳເລັດ' : 'Failed to cancel KPI check-in');
    }
  };

  return (
    <div className="space-y-6">
      <ModuleBanner
        tone="teal"
        icon={<UserCheck className="w-5 h-5" />}
        title={t('modules.portal')}
        subtitle={`${profile.displayName} · ${profile.email} · ${formatDepartmentCode(profile.departmentId)}`}
        rightContent={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              className="bg-white/95 dark:bg-slate-900"
              disabled={isReadOnlyUnassigned || activeLeaveTypes.length === 0}
              onClick={() => {
                setEditingLeaveReq(null);
                setLeaveModalOpen(true);
              }}
            >
              <CalendarDays className="w-4 h-4" />
              {isLo ? 'ຂໍລາພັກດ່ວນ' : 'Request Leave'}
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="bg-white/95 dark:bg-slate-900"
              disabled={isReadOnlyUnassigned || myTargets.length === 0}
              onClick={() => {
                setEditingCheckin(null);
                setCheckinInitialPlanId(myTargets[0]?.id);
                setCheckinModalOpen(true);
              }}
            >
              <Target className="w-4 h-4" />
              {isLo ? 'ອັບເດດຄວາມຄືບໜ້າ KPI' : 'KPI Self Check-In'}
            </Button>
            <Button size="sm" variant="outline" className="bg-white/90 dark:bg-slate-900" onClick={() => onNavigate('approvals')}>
              <CheckCircle2 className="w-4 h-4" /> {isLo ? `ກ່ອງອະນຸມັດຂອງຂ້ອຍ (${mySubmitted.length})` : `My Inbox (${mySubmitted.length})`}
            </Button>
          </div>
        }
      />

      {isReadOnlyUnassigned && (
        <div className="p-3.5 rounded-lg border border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/30 text-xs text-amber-900 dark:text-amber-200 flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>
            {isLo
              ? 'ບັນຊີຂອງທ່ານຢູ່ໃນສະຖານະລໍຖ້າກຳນົດພະແນກ (UNASSIGNED · Read-Only). ກະລຸນາຕິດຕໍ່ HR ຫຼື Admin ເພື່ອກຳນົດພະແນກກ່ອນສົ່ງຄຳຮ້ອງລາພັກ ຫຼື ລາຍງານ KPI.'
              : 'Your account is currently UNASSIGNED (Read-Only onboarding). Contact HR/Admin to assign your department before submitting leave requests or KPI check-ins.'}
          </span>
        </div>
      )}

      {/* Quick Actions Strip */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <h3 className="text-sm font-bold text-[#0B2447] dark:text-white">
            {isLo ? 'ການດຳເນີນການດ່ວນສຳລັບພະນັກງານ' : 'Employee Self-Service Quick Actions'}
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            {isLo
              ? 'ສົ່ງຄຳຮ້ອງລາພັກ ແລະ ລາຍງານຄວາມຄືບໜ້າ KPI ປະຈຳໄຕມາດ (ຕ້ອງຜ່ານການອະນຸມັດຈາກຫົວໜ້າພະແນກ/HR)'
              : 'Submit leave requests and quarterly KPI progress check-ins with strict Manager/HR approval governance'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            disabled={isReadOnlyUnassigned || activeLeaveTypes.length === 0}
            onClick={() => {
              setEditingLeaveReq(null);
              setLeaveModalOpen(true);
            }}
          >
            <CalendarDays className="w-4 h-4" />
            {isLo ? 'ຍື່ນຂໍລາພັກໃໝ່' : 'Submit Leave Request'}
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={isReadOnlyUnassigned || myTargets.length === 0}
            onClick={() => {
              setEditingCheckin(null);
              setCheckinInitialPlanId(myTargets[0]?.id);
              setCheckinModalOpen(true);
            }}
          >
            <Target className="w-4 h-4" />
            {isLo ? 'ລາຍງານຄວາມຄືບໜ້າ KPI' : 'Log KPI Self Check-In'}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => onNavigate('approvals')}>
            <Inbox className="w-4 h-4" />
            {isLo ? 'ຕິດຕາມຄຳຮ້ອງທັງໝົດ' : 'View Approval Queue'}
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard title={isLo ? 'ບັນທຶກເຂົ້າ-ອອກວຽກຂອງຂ້ອຍ' : 'My Attendance Logs'} value={myAttendance.length} tone="success" icon={<Clock className="w-4 h-4" />} />
        <KpiCard title={isLo ? 'ຄຳຮ້ອງທີ່ຂ້ອຍສົ່ງ' : 'My Submitted Requests'} value={mySubmitted.length} tone="info" icon={<Send className="w-4 h-4" />} />
        <KpiCard
          title={isLo ? 'ເປົ້າໝາຍ KPI ໄຕມາດຂອງຂ້ອຍ' : 'My Quarterly KPI Plans'}
          value={myTargets.length}
          subtitle={
            myTargets[0]
              ? `${myTargets[0].cycleLabel} · ${myTargets[0].overallAttainmentPercent.toFixed(1)}%`
              : isLo
              ? 'ຍັງບໍ່ມີເປົ້າໝາຍ'
              : 'No active targets'
          }
          tone="teal"
          icon={<Target className="w-4 h-4" />}
        />
        <KpiCard
          title={isLo ? 'ໃບເງິນເດືອນຂອງຂ້ອຍ' : 'My Payslips'}
          value={myPayslips.length}
          subtitle={myPayslips[0] ? formatCurrencyLak(myPayslips[0].netSalaryLak, lang) : '—'}
          tone="indigo"
          icon={<Banknote className="w-4 h-4" />}
        />
      </div>

      {/* Quarterly KPI Targets & Check-In History + Leave Balances & Requests */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* Quarterly KPI Targets & Check-Ins Panel */}
        <div className="bg-white dark:bg-slate-900 border border-indigo-200/80 dark:border-indigo-800/50 border-t-2 border-t-[#4338CA] dark:border-t-indigo-400 rounded-xl p-5 space-y-4 shadow-[0_1px_2px_rgba(11,36,71,0.04)]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Target className="w-4 h-4 text-[#0755AD] dark:text-sky-400" />
              <h3 className="text-sm font-bold text-[#0B2447] dark:text-slate-100">
                {isLo ? 'ເປົ້າໝາຍ KPI (ປະຈຳເດືອນ & ໄຕມາດ) ແລະ ປະຫວັດລາຍງານຄວາມຄືບໜ້າ' : 'My Monthly & Quarterly KPI Targets & Check-Ins'}
              </h3>
            </div>
            <Button
              size="sm"
              variant="outline"
              disabled={isReadOnlyUnassigned || myTargets.length === 0}
              onClick={() => {
                setEditingCheckin(null);
                setCheckinInitialPlanId(myTargets[0]?.id);
                setCheckinModalOpen(true);
              }}
            >
              <Send className="w-3.5 h-3.5" />
              {isLo ? 'ລາຍງານໃໝ່' : 'New Check-In'}
            </Button>
          </div>

          {myTargets.length === 0 ? (
            <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-800/40 text-xs text-slate-600 dark:text-slate-300">
              {isLo
                ? 'ຍັງບໍ່ມີແຜນເປົ້າໝາຍ KPI ປະຈຳເດືອນ ຫຼື ປະຈຳໄຕມາດທີ່ HR ຫຼື ຫົວໜ້າພະແນກມອບໝາຍໃຫ້ບັນຊີນີ້.'
                : 'No monthly or quarterly KPI target plans have been assigned to your profile yet.'}
            </div>
          ) : (
            <div className="space-y-3">
              {myTargets.map((plan) => {
                const isMonthly = isMonthlyCycleLabel(plan.cycleLabel);
                const urgentAlert = isMonthly
                  ? findApproachingMonthlyKpiMilestones({ targetPlans: [plan] })[0]
                  : undefined;

                return (
                <div
                  key={plan.id}
                  className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/60 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      <span
                        className={`font-mono-tabular tabular-nums font-bold ${
                          isMonthly
                            ? 'text-[#0F766E] dark:text-emerald-400'
                            : 'text-[#0755AD] dark:text-sky-400'
                        }`}
                      >
                        {plan.cycleLabel}
                      </span>
                      <span aria-hidden="true" className="text-slate-400">·</span>
                      <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                        {isMonthly
                          ? isLo
                            ? 'ປະຈຳເດືອນ'
                            : 'Monthly'
                          : isLo
                          ? 'ປະຈຳໄຕມາດ'
                          : 'Quarterly'}
                      </span>
                      <StatusBadge status={plan.status} />
                    </div>
                    <Button
                      size="sm"
                      disabled={isReadOnlyUnassigned}
                      onClick={() => {
                        setEditingCheckin(null);
                        setCheckinInitialPlanId(plan.id);
                        setCheckinModalOpen(true);
                      }}
                    >
                      <Target className="w-3.5 h-3.5" />
                      {isLo ? 'ອັບເດດຄວາມຄືບໜ້າ' : 'Log Check-In'}
                    </Button>
                  </div>

                  {urgentAlert && (
                    <div
                      className={`pt-1.5 border-t border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center gap-1.5 text-[11px] font-mono-tabular tabular-nums ${
                        urgentAlert.severity === 'OVERDUE'
                          ? 'text-[#DC2626] dark:text-rose-400'
                          : 'text-[#D97706] dark:text-amber-400'
                      }`}
                    >
                      <CalendarClock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <strong className="font-semibold">
                        {formatMilestoneDeadlineCountdown(urgentAlert.daysUntilDue, lang)}
                      </strong>
                      <span aria-hidden="true" className="text-slate-400">·</span>
                      <span className="text-slate-700 dark:text-slate-300 font-sans">
                        {isLo ? urgentAlert.milestoneTitleLo : urgentAlert.milestoneTitleEn}
                      </span>
                      <span aria-hidden="true" className="text-slate-400">·</span>
                      <span className="text-slate-600 dark:text-slate-400">
                        {isLo ? 'ກຳນົດ' : 'Due'} {urgentAlert.dueDate}
                      </span>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div className="space-y-1">
                      <div className="flex justify-between">
                        <span className="text-slate-600 dark:text-slate-300">
                          {isLo ? 'ເປົ້າໝາຍຕົວເລກ' : 'Quantitative Attainment'} ({plan.targets.length})
                        </span>
                        <span className="font-mono-tabular font-bold text-[#0755AD] dark:text-sky-400">
                          {plan.overallAttainmentPercent.toFixed(1)}%
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full bg-[#0755AD] dark:bg-sky-500 rounded-full"
                          style={{ width: `${Math.min(100, Math.max(0, plan.overallAttainmentPercent))}%` }}
                        />
                      </div>
                    </div>
                    <div className="space-y-1">
                      <div className="flex justify-between">
                        <span className="text-slate-600 dark:text-slate-300">
                          {isLo ? 'ຄວາມຄືບໜ້າ Milestone' : 'Milestones'} ({plan.milestones.filter((m) => m.status === 'ACHIEVED').length}/{plan.milestones.length})
                        </span>
                        <span className="font-mono-tabular font-bold text-[#15966B] dark:text-emerald-400">
                          {plan.milestoneProgressPercent.toFixed(1)}%
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full bg-[#15966B] dark:bg-emerald-500 rounded-full"
                          style={{ width: `${Math.min(100, Math.max(0, plan.milestoneProgressPercent))}%` }}
                        />
                      </div>
                    </div>
                  </div>
                </div>
                );
              })}
            </div>
          )}

          {/* Check-in submission history */}
          <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
              <Flag className="w-3.5 h-3.5 text-[#15966B]" />
              <span>{isLo ? `ປະຫວັດການລາຍງານຄວາມຄືບໜ້າ (${myKpiCheckins.length})` : `My KPI Check-In History (${myKpiCheckins.length})`}</span>
            </div>
            {myKpiCheckins.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isLo ? 'ຍັງບໍ່ມີປະຫວັດການສົ່ງລາຍງານຄວາມຄືບໜ້າ KPI ເທື່ອ.' : 'No KPI self-progress check-ins submitted yet.'}
              </p>
            ) : (
              <div className="space-y-2">
                {myKpiCheckins.slice(0, 5).map((kc) => (
                  <div
                    key={kc.id}
                    className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 text-xs space-y-1.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono-tabular font-bold text-slate-900 dark:text-slate-100">{kc.cycleLabel}</span>
                        <span className="font-mono-tabular text-[#0755AD] dark:text-sky-400">
                          {kc.proposedAttainmentPercent.toFixed(1)}% / {kc.proposedMilestoneProgressPercent.toFixed(1)}%
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <StatusBadge status={kc.status} />
                        <span className="text-[11px] font-mono-tabular text-slate-500">{formatVientianeDate(kc.createdAt)}</span>
                      </div>
                    </div>
                    <p className="text-slate-700 dark:text-slate-300 line-clamp-2">{kc.employeeNotes}</p>
                    {kc.reviewerNotes && (
                      <div className="text-[11px] px-2.5 py-1.5 rounded bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200 border border-amber-200 dark:border-amber-800">
                        <strong>{isLo ? 'ຄຳເຫັນຜູ້ກວດສອບ:' : 'Reviewer:'}</strong> {kc.reviewerNotes}
                      </div>
                    )}
                    {kc.createdBy === profile.uid && (kc.status === 'RETURNED' || kc.status === 'SUBMITTED') && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {kc.status === 'RETURNED' && (
                          <Button
                            size="sm"
                            onClick={() => {
                              setEditingCheckin(kc);
                              setCheckinInitialPlanId(kc.targetPlanId);
                              setCheckinModalOpen(true);
                            }}
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            {isLo ? 'ແກ້ໄຂ ແລະ ສົ່ງຄືນ' : 'Revise & Resubmit'}
                          </Button>
                        )}
                        <Button size="sm" variant="ghost" onClick={() => handleCancelKpiCheckin(kc)}>
                          <XCircle className="w-3.5 h-3.5" />
                          {isLo ? 'ຍົກເລີກ' : 'Cancel'}
                        </Button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Leave Balances & Recent Requests Panel */}
        <div className="bg-white dark:bg-slate-900 border border-teal-200/80 dark:border-teal-800/50 border-t-2 border-t-[#0F766E] dark:border-t-teal-400 rounded-xl p-5 space-y-4 shadow-[0_1px_2px_rgba(11,36,71,0.04)]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CalendarCheck className="w-4 h-4 text-[#0F766E] dark:text-emerald-400" />
              <h3 className="text-sm font-bold text-[#0B2447] dark:text-slate-100">
                {isLo ? `ສິດວັນລາພັກຄົງເຫຼືອ (${currentYear}) ແລະ ຄຳຮ້ອງຂອງຂ້ອຍ` : `My Leave Balances (${currentYear}) & Requests`}
              </h3>
            </div>
            <Button
              size="sm"
              variant="outline"
              disabled={isReadOnlyUnassigned || activeLeaveTypes.length === 0}
              onClick={() => {
                setEditingLeaveReq(null);
                setLeaveModalOpen(true);
              }}
            >
              <CalendarDays className="w-3.5 h-3.5" />
              {isLo ? 'ຂໍລາພັກ' : 'New Request'}
            </Button>
          </div>

          {myLeaveBalanceSummary.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {myLeaveBalanceSummary.map((item, idx) => {
                const tileTone = getCardGridTone(idx);
                return (
                  <div
                    key={item.leaveType.id}
                    className={`p-2.5 rounded-xl border space-y-0.5 shadow-[0_1px_2px_rgba(11,36,71,0.04)] ${tileTone.surface}`}
                  >
                    <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-200 truncate">
                      {isLo ? item.leaveType.nameLo : item.leaveType.nameEn || item.leaveType.nameLo}
                    </div>
                    <div className={`text-base font-bold font-mono-tabular ${tileTone.valueText}`}>
                      {formatDays(item.remaining, lang)}
                    </div>
                    <div className="text-[10px] font-mono-tabular text-slate-600 dark:text-slate-400">
                      {isLo ? 'ໃຊ້ແລ້ວ' : 'Used'} {item.used} / {item.entitlement}d
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="space-y-2 pt-1">
            <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              {isLo ? `ຄຳຮ້ອງຂໍລາພັກຂອງຂ້ອຍ (${myLeaveRequests.length})` : `My Recent Leave Requests (${myLeaveRequests.length})`}
            </div>
            {myLeaveRequests.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isLo ? 'ທ່ານຍັງບໍ່ໄດ້ສົ່ງຄຳຮ້ອງຂໍລາພັກເທື່ອ.' : 'You have not submitted any leave requests yet.'}
              </p>
            ) : (
              <div className="space-y-2">
                {myLeaveRequests.slice(0, 6).map((lr) => {
                  const lt = leaveTypeMap.get(lr.leaveTypeId);
                  return (
                    <div
                      key={lr.id}
                      className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 text-xs space-y-1.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {lt ? (isLo ? lt.nameLo : lt.nameEn || lt.nameLo) : lr.leaveTypeId} ·{' '}
                          <span className="font-mono-tabular text-[#0755AD] dark:text-sky-400">
                            {formatDays(lr.daysRequested, lang)}
                          </span>
                        </div>
                        <StatusBadge status={lr.status} />
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 font-mono-tabular">
                        <span>{formatVientianeDate(lr.startDate)} → {formatVientianeDate(lr.endDate)}</span>
                        <span>{lr.reason}</span>
                      </div>
                      <div className="pt-1.5 border-t border-slate-100 dark:border-slate-800/80">
                        <LeaveApprovalProgressStepper
                          request={lr}
                          lang={lang}
                          employees={employees}
                          units={units}
                          relationships={relationships}
                          variant="compact"
                          isSelfRequest={isOwnLeaveRequest(lr, profile, employees)}
                        />
                      </div>
                      {lr.createdBy === profile.uid && (lr.status === 'RETURNED' || lr.status === 'SUBMITTED') && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {lr.status === 'RETURNED' && (
                            <Button
                              size="sm"
                              onClick={() => {
                                setEditingLeaveReq(lr);
                                setLeaveModalOpen(true);
                              }}
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              {isLo ? 'ແກ້ໄຂ ແລະ ສົ່ງຄືນ' : 'Revise & Resubmit'}
                            </Button>
                          )}
                          <Button size="sm" variant="ghost" onClick={() => handleCancelLeaveRequest(lr)}>
                            <XCircle className="w-3.5 h-3.5" />
                            {isLo ? 'ຍົກເລີກ' : 'Cancel'}
                          </Button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ModulePieChartCard
          title={isLo ? 'ການລົງເວລາຂອງຂ້ອຍຕາມຊ່ອງທາງ' : 'My Attendance by Method'}
          data={aggregateCounts(myAttendance, (a) => a.sourceMethod)}
          accent="teal"
        />
        <ModuleBarChartCard
          title={isLo ? 'ກິດຈະກຳຂອງຂ້ອຍຕາມໂມດູນ' : 'My Activity Summary'}
          data={[
            { name: isLo ? 'ເຂົ້າ-ອອກວຽກ' : 'Attendance', value: myAttendance.length },
            { name: isLo ? 'ຄຳຮ້ອງ' : 'Requests', value: mySubmitted.length },
            { name: isLo ? 'ລາຍງານ KPI' : 'KPI Check-Ins', value: myKpiCheckins.length },
            { name: isLo ? 'ໃບເງິນເດືອນ' : 'Payslips', value: myPayslips.length },
            { name: isLo ? 'ປະເມີນ KPI' : 'KPI Eval', value: kpiEvaluations.filter((k) => k.createdBy === profile.uid || (selfEmp && k.employeeId === selfEmp.id)).length },
            { name: isLo ? 'ເດີນທາງວຽກ' : 'Travel', value: businessTrips.filter((tItem) => tItem.createdBy === profile.uid).length },
            { name: isLo ? 'ຊັບສິນ' : 'Assets', value: myAssets.length }
          ].filter((d) => d.value > 0)}
          color="#15966B"
          accent="emerald"
        />
      </div>

      {/* Employee Profile Card from EmployeeRecord */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-[#0B2447] dark:text-slate-100">
            {isLo ? 'ຂໍ້ມູນປະຫວັດພະນັກງານ' : 'My Employee Profile'}
          </h3>
          {selfEmp && <StatusBadge status={selfEmp.employmentStatus} />}
        </div>
        {!selfEmp ? (
          <p className="text-xs text-slate-700 dark:text-slate-300">
            {isLo
              ? 'ຍັງບໍ່ພົບຂໍ້ມູນທະບຽນພະນັກງານທີ່ເຊື່ອມໂຍງກັບບັນຊີນີ້ເທື່ອ.'
              : 'No linked EmployeeRecord found for this account yet.'}
          </p>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div>
              <span className="text-slate-700 dark:text-slate-300">{isLo ? 'ລະຫັດພະນັກງານ:' : 'Employee Code:'}</span>{' '}
              <strong className="font-mono-tabular">{selfEmp.employeeCode}</strong>
            </div>
            <div>
              <span className="text-slate-700 dark:text-slate-300">{isLo ? 'ຊື່ ແລະ ນາມສະກຸນ:' : 'Full Name:'}</span>{' '}
              <strong>{selfEmp.fullNameLo}</strong>
            </div>
            <div>
              <span className="text-slate-700 dark:text-slate-300">{isLo ? 'ເພດ:' : 'Gender:'}</span>{' '}
              <strong>{formatGenderLabel(selfEmp.gender, lang)}</strong>
            </div>
            <div>
              <span className="text-slate-700 dark:text-slate-300">{isLo ? 'ອາຍຸ:' : 'Calculated Age:'}</span>{' '}
              <strong className="font-mono-tabular">
                {(() => {
                  const calculatedAge = computeAgeYears(selfEmp.birthDate, selfEmp.ageYears);
                  if (calculatedAge === null) return '—';
                  const unit = isLo ? 'ປີ' : 'yrs';
                  return `${calculatedAge} ${unit}${selfEmp.birthDate ? ` (${formatVientianeDate(selfEmp.birthDate)})` : ''}`;
                })()}
              </strong>
            </div>
            <div>
              <span className="text-slate-700 dark:text-slate-300">{isLo ? 'ພະແນກ:' : 'Department:'}</span>{' '}
              <strong className="font-mono-tabular">{formatDepartmentCode(selfEmp.departmentId)}</strong>
            </div>
            <div>
              <span className="text-slate-700 dark:text-slate-300">{isLo ? 'ຕຳແໜ່ງ:' : 'Position:'}</span>{' '}
              <strong>{selfEmp.jobPositionTitle || '—'}</strong>
            </div>
            <div className="col-span-2">
              <span className="text-slate-700 dark:text-slate-300">{isLo ? 'ການສຶກສາ:' : 'Education:'}</span>{' '}
              <strong>{formatEmployeeEducation(selfEmp.educationLevel, selfEmp.generalEducation)}</strong>
            </div>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className={`border rounded-xl p-5 space-y-3 shadow-[0_1px_2px_rgba(11,36,71,0.04)] ${CARD_GRID_TONES.emerald.surface}`}>
          <h3 className={`text-sm font-semibold ${CARD_GRID_TONES.emerald.valueText}`}>{isLo ? 'ໃບເງິນເດືອນຫຼ້າສຸດຂອງຂ້ອຍ' : 'My Recent Payslips'}</h3>
          {myPayslips.length === 0 ? (
            <p className="text-xs text-slate-700 dark:text-slate-300">
              {isLo ? 'ຍັງບໍ່ມີໃບເງິນເດືອນທີ່ອອກໃຫ້ບັນຊີຂອງທ່ານເທື່ອ.' : 'No payslips released to your account yet.'}
            </p>
          ) : (
            myPayslips.slice(0, 5).map((p) => (
              <div key={p.id} className="flex justify-between text-xs border-b border-emerald-200/50 dark:border-emerald-800/40 pb-2">
                <span className="font-mono-tabular">{p.periodCode}</span>
                <span className="font-mono-tabular font-semibold">{formatCurrencyLak(p.netSalaryLak, lang)}</span>
                <StatusBadge status={p.status} />
              </div>
            ))
          )}
        </div>

        <div className={`border rounded-xl p-5 space-y-3 shadow-[0_1px_2px_rgba(11,36,71,0.04)] ${CARD_GRID_TONES.blue.surface}`}>
          <h3 className={`text-sm font-semibold ${CARD_GRID_TONES.blue.valueText}`}>{isLo ? 'ສະຫຼຸບ KPI, ຊັບສິນ ແລະ ການເດີນທາງໄປວຽກ' : 'My KPI, Assets & Travel Summary'}</h3>
          <p className="text-xs text-slate-700 dark:text-slate-300">
            {isLo
              ? `ການປະເມີນ KPI: ${kpiEvaluations.filter((k) => k.createdBy === profile.uid || (selfEmp && k.employeeId === selfEmp.id)).length} · ການເດີນທາງໄປວຽກ: ${businessTrips.filter((tItem) => tItem.createdBy === profile.uid).length} · ຊັບສິນມອບໝາຍ: ${myAssets.length}`
              : `KPI Evaluations: ${kpiEvaluations.filter((k) => k.createdBy === profile.uid || (selfEmp && k.employeeId === selfEmp.id)).length} · Business Trips: ${businessTrips.filter((tItem) => tItem.createdBy === profile.uid).length} · Assigned Assets: ${myAssets.length}`}
          </p>
          <p className="text-xs text-slate-700 dark:text-slate-300">
            {isLo ? `ສັນຍາທີ່ມີຜົນບັງຄັບໃຊ້ໃນພະແນກ: ${scopedContracts.length}` : `Active Contracts in Department: ${scopedContracts.length}`}
          </p>
        </div>
      </div>

      {/* Self-Service Modals */}
      <QuickLeaveRequestModal
        open={leaveModalOpen}
        onClose={() => {
          setLeaveModalOpen(false);
          setEditingLeaveReq(null);
        }}
        profile={profile}
        lang={lang}
        selfEmp={selfEmp}
        leaveTypes={leaveTypes}
        leaveBalances={leaveBalances}
        leaveRequests={leaveRequests}
        holidays={holidays}
        editingRequest={editingLeaveReq}
      />

      <KpiCheckinModal
        open={checkinModalOpen}
        onClose={() => {
          setCheckinModalOpen(false);
          setEditingCheckin(null);
        }}
        profile={profile}
        lang={lang}
        plans={myTargets}
        initialPlanId={checkinInitialPlanId}
        editingCheckin={editingCheckin}
      />
    </div>
  );
};
