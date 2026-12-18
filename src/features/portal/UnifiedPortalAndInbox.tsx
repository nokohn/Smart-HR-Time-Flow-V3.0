import React from 'react';
import { useTranslation } from 'react-i18next';
import { Banknote, CheckCircle2, Clock, FileCheck, Inbox, Laptop, Send, UserCheck } from 'lucide-react';
import { Button, DataTable, KpiCard, ModuleBanner, StatusBadge, Tabs, type ColumnDef } from '../../components/ui';
import {
  ModuleBarChartCard,
  ModulePieChartCard,
  aggregateCounts
} from '../../components/charts/ModuleAnalyticsSection';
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
import type {
  AssetRecord,
  AttendanceEventRecord,
  BusinessTripRecord,
  ContractRecord,
  DocumentRecord,
  EmployeeRecord,
  EmployeeTransfer,
  KpiEvaluationRecord,
  LanguageCode,
  LeaveBalanceRecord,
  LeaveRequestRecord,
  LeaveTypeRecord,
  MainModuleId,
  PayrollRecordItem,
  PurchaseRequestRecord,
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
}

export const UnifiedPortalAndInbox: React.FC<{
  mode: 'approvals' | 'portal';
  profile: UserProfile;
  lang: LanguageCode;
  selectedDepartment?: string;
  onNavigate: (mod: MainModuleId) => void;
  employees: EmployeeRecord[];
  transfers: EmployeeTransfer[];
  leaveRequests: LeaveRequestRecord[];
  leaveTypes?: LeaveTypeRecord[];
  leaveBalances?: LeaveBalanceRecord[];
  payrollRecords: PayrollRecordItem[];
  kpiEvaluations: KpiEvaluationRecord[];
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
  employees,
  transfers,
  leaveRequests,
  leaveTypes = [],
  leaveBalances = [],
  payrollRecords,
  kpiEvaluations,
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

  const isReadOnlyUnassigned = profile.departmentId === 'UNASSIGNED' && profile.roleTemplate === 'EMPLOYEE_USER';
  const isApprover =
    !isReadOnlyUnassigned &&
    (profile.category === 'ADMIN' ||
      profile.roleTemplate === 'EXECUTIVE_USER' ||
      profile.roleTemplate === 'FINANCE_REVIEWER');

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
        createdAt: tr.createdAt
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
        createdAt: lr.createdAt
      })
    );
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
        createdAt: d.createdAt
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
        createdAt: p.createdAt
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
        createdAt: v.createdAt
      })
    );
    return items
      .filter((item) => matchesDepartmentScope(item.departmentId, selectedDepartment))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [transfers, leaveRequests, documents, purchaseRequests, vehicleBookings, isLo, lang, selectedDepartment]);

  const pendingItems = unifiedItems.filter((i) =>
    ['SUBMITTED', 'REGISTERED', 'IN_REVIEW', 'DEPARTMENT_REVIEW', 'HR_REVIEW', 'BUDGET_REVIEW', 'FLEET_REVIEW'].includes(i.status)
  );
  const mySubmitted = unifiedItems.filter((i) => i.createdBy === profile.uid);
  const completedItems = unifiedItems.filter((i) => ['APPROVED', 'COMPLETED', 'RELEASED', 'CLOSED'].includes(i.status));

  const handleDecision = async (item: UnifiedApprovalItem, decision: 'APPROVED' | 'REJECTED' | 'RETURNED') => {
    if (!isApprover) return;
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
          leaveBalances
        });
        pushToast('success', `${item.moduleLabel}: ${translateStatus(nextStatus, lang)}`);
        return;
      }

      const payload = buildWorkflowTransitionPayload({
        moduleKey: item.moduleKey,
        recordId: item.id,
        departmentId: item.departmentId,
        currentStatus: item.status,
        creatorUid: item.createdBy,
        decision
      });

      const validation = await apiFetch<{ allowed: boolean; nextStatus?: string; error?: string; reason?: string; serverTimestampUtc?: string }>(
        '/api/v1/workflows/transition',
        profile,
        {
          method: 'POST',
          body: JSON.stringify(payload)
        }
      );
      if (!validation.allowed) {
        pushToast('error', validation.error || validation.reason || (isLo ? 'ບໍ່ສາມາດອະນຸມັດລາຍການນີ້ໄດ້' : 'Workflow transition denied'));
        return;
      }
      const nextStatus = validation.nextStatus || decision;
      await updateScopedDoc(item.collection, item.id, {
        status: nextStatus,
        approvedBy: profile.uid,
        updatedAt: validation.serverTimestampUtc || new Date().toISOString()
      });
      await writeAuditLog(profile, `INBOX_${nextStatus}`, item.moduleKey, item.id, 'SUCCESS', item.title, item.departmentId);
      pushToast('success', `${item.moduleLabel}: ${translateStatus(nextStatus, lang)}`);
    } catch (err) {
      if (err instanceof LeaveTransactionError && err.code === 'INSUFFICIENT_LEAVE_BALANCE') {
        pushToast(
          'error',
          isLo
            ? `ວັນລາຄົງເຫຼືອບໍ່ພຽງພໍ (ເຫຼືອ ${err.availableDays ?? 0} ມື້ < ຂໍ ${err.requestedDays ?? 0} ມື້)`
            : err.message
        );
        return;
      }
      pushToast(
        'error',
        err instanceof Error
          ? err.message
          : isLo
          ? 'ການກວດສອບຂັ້ນຕອນອະນຸມັດບໍ່ຜ່ານ'
          : 'Workflow transition validation failed'
      );
    }
  };

  if (mode === 'approvals') {
    const displayed = inboxTab === 'pending' ? pendingItems : inboxTab === 'mine' ? mySubmitted : completedItems;
    const cols: Array<ColumnDef<UnifiedApprovalItem>> = [
      { key: 'mod', header: isLo ? 'ໂມດູນ' : 'Module', render: (r) => <span className="font-semibold">{r.moduleLabel}</span> },
      { key: 'title', header: isLo ? 'ລາຍລະອຽດຄຳຮ້ອງ' : 'Request Summary', render: (r) => r.title },
      { key: 'dept', header: t('common.department'), render: (r) => <span className="font-mono-tabular">{formatDepartmentCode(r.departmentId)}</span> },
      { key: 'date', header: isLo ? 'ວັນທີສົ່ງ' : 'Submitted', render: (r) => formatVientianeDate(r.createdAt) },
      { key: 'status', header: t('common.status'), render: (r) => <StatusBadge status={r.status} /> },
      {
        key: 'act',
        header: t('common.actions'),
        render: (r) =>
          isApprover && pendingItems.some((p) => p.id === r.id) ? (
            <div className="flex gap-1">
              <Button size="sm" onClick={() => handleDecision(r, 'APPROVED')}>{t('common.approve')}</Button>
              <Button size="sm" variant="outline" onClick={() => handleDecision(r, 'RETURNED')}>{isLo ? 'ສົ່ງຄືນແກ້ໄຂ' : 'Return'}</Button>
              <Button size="sm" variant="ghost" onClick={() => handleDecision(r, 'REJECTED')}>{t('common.reject')}</Button>
            </div>
          ) : (
            '—'
          )
      }
    ];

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
      </div>
    );
  }

  // Self-Service Portal
  const selfEmp = employees.find((e) => e.linkedUserId === profile.uid || e.email === profile.email);
  const myPayslips = payrollRecords.filter((p) => p.linkedUserId === profile.uid || p.createdBy === profile.uid);
  const myAssets = assets.filter((a) => selfEmp && a.assignedEmployeeId === selfEmp.id);
  const myAttendance = attendanceEvents.filter((a) => a.createdBy === profile.uid || (selfEmp && a.employeeId === selfEmp.id));
  const scopedContracts = filterRecordsByDepartment(contracts, selectedDepartment);

  return (
    <div className="space-y-6">
      <ModuleBanner
        tone="teal"
        icon={<UserCheck className="w-5 h-5" />}
        title={t('modules.portal')}
        subtitle={`${profile.displayName} · ${profile.email} · ${formatDepartmentCode(profile.departmentId)}`}
        rightContent={
          <Button size="sm" variant="outline" className="bg-white/90 dark:bg-slate-900" onClick={() => onNavigate('approvals')}>
            <CheckCircle2 className="w-4 h-4" /> {isLo ? `ກ່ອງອະນຸມັດຂອງຂ້ອຍ (${mySubmitted.length})` : `My Approval Inbox (${mySubmitted.length})`}
          </Button>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard title={isLo ? 'ບັນທຶກເຂົ້າ-ອອກວຽກຂອງຂ້ອຍ' : 'My Attendance Logs'} value={myAttendance.length} tone="success" icon={<Clock className="w-4 h-4" />} />
        <KpiCard title={isLo ? 'ຄຳຮ້ອງທີ່ຂ້ອຍສົ່ງ' : 'My Submitted Requests'} value={mySubmitted.length} tone="info" icon={<Send className="w-4 h-4" />} />
        <KpiCard
          title={isLo ? 'ໃບເງິນເດືອນຂອງຂ້ອຍ' : 'My Payslips'}
          value={myPayslips.length}
          subtitle={myPayslips[0] ? formatCurrencyLak(myPayslips[0].netSalaryLak, lang) : '—'}
          tone="teal"
          icon={<Banknote className="w-4 h-4" />}
        />
        <KpiCard title={isLo ? 'ຊັບສິນທີ່ມອບໝາຍໃຫ້ຂ້ອຍ' : 'My Assigned Assets'} value={myAssets.length} tone="indigo" icon={<Laptop className="w-4 h-4" />} />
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
            { name: isLo ? 'ໃບເງິນເດືອນ' : 'Payslips', value: myPayslips.length },
            { name: isLo ? 'ປະເມີນ KPI' : 'KPI', value: kpiEvaluations.filter((k) => k.createdBy === profile.uid || (selfEmp && k.employeeId === selfEmp.id)).length },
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
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-3">
          <h3 className="text-sm font-semibold">{isLo ? 'ໃບເງິນເດືອນຫຼ້າສຸດຂອງຂ້ອຍ' : 'My Recent Payslips'}</h3>
          {myPayslips.length === 0 ? (
            <p className="text-xs text-slate-700 dark:text-slate-300">
              {isLo ? 'ຍັງບໍ່ມີໃບເງິນເດືອນທີ່ອອກໃຫ້ບັນຊີຂອງທ່ານເທື່ອ.' : 'No payslips released to your account yet.'}
            </p>
          ) : (
            myPayslips.slice(0, 5).map((p) => (
              <div key={p.id} className="flex justify-between text-xs border-b border-slate-100 dark:border-slate-800 pb-2">
                <span className="font-mono-tabular">{p.periodCode}</span>
                <span className="font-mono-tabular font-semibold">{formatCurrencyLak(p.netSalaryLak, lang)}</span>
                <StatusBadge status={p.status} />
              </div>
            ))
          )}
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-3">
          <h3 className="text-sm font-semibold">{isLo ? 'ສະຫຼຸບ KPI ແລະ ການເດີນທາງໄປວຽກຂອງຂ້ອຍ' : 'My KPI & Travel Summary'}</h3>
          <p className="text-xs text-slate-700 dark:text-slate-300">
            {isLo
              ? `ການປະເມີນ KPI: ${kpiEvaluations.filter((k) => k.createdBy === profile.uid || (selfEmp && k.employeeId === selfEmp.id)).length} · ການເດີນທາງໄປວຽກ: ${businessTrips.filter((tItem) => tItem.createdBy === profile.uid).length}`
              : `KPI Evaluations: ${kpiEvaluations.filter((k) => k.createdBy === profile.uid || (selfEmp && k.employeeId === selfEmp.id)).length} · Business Trips: ${businessTrips.filter((tItem) => tItem.createdBy === profile.uid).length}`}
          </p>
          <p className="text-xs text-slate-700 dark:text-slate-300">
            {isLo ? `ສັນຍາທີ່ມີຜົນບັງຄັບໃຊ້ໃນພະແນກ: ${scopedContracts.length}` : `Active Contracts in Department: ${scopedContracts.length}`}
          </p>
        </div>
      </div>
    </div>
  );
};
