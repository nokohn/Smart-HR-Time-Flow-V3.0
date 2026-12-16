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
import { formatLak, formatVientianeDate, updateScopedDoc, writeAuditLog } from '../../services/firestoreService';
import {
  computeAgeYears,
  formatEmployeeEducation,
  formatGenderLabel
} from '../../utils/demographics';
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
  LeaveRequestRecord,
  MainModuleId,
  OvertimeRequestRecord,
  PayrollRecordItem,
  PurchaseRequestRecord,
  UserProfile,
  VehicleBookingRecord
} from '../../types/enterprise';

interface UnifiedApprovalItem {
  id: string;
  collection: string;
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
  onNavigate: (mod: MainModuleId) => void;
  employees: EmployeeRecord[];
  transfers: EmployeeTransfer[];
  leaveRequests: LeaveRequestRecord[];
  overtimeRequests: OvertimeRequestRecord[];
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
  onNavigate,
  employees,
  transfers,
  leaveRequests,
  overtimeRequests,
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
  const [inboxTab, setInboxTab] = React.useState('pending');

  const isApprover = profile.category === 'ADMIN' || profile.roleTemplate === 'EXECUTIVE_USER' || profile.roleTemplate === 'FINANCE_REVIEWER';

  const unifiedItems = React.useMemo<UnifiedApprovalItem[]>(() => {
    const items: UnifiedApprovalItem[] = [];
    transfers.forEach((tr) =>
      items.push({ id: tr.id, collection: 'employee_transfers', moduleLabel: 'Transfer', title: `${tr.fromDepartmentId} → ${tr.toDepartmentId}`, departmentId: tr.departmentId, status: tr.status, createdBy: tr.createdBy, createdAt: tr.createdAt })
    );
    leaveRequests.forEach((lr) =>
      items.push({ id: lr.id, collection: 'leave_requests', moduleLabel: 'Leave', title: `${lr.daysRequested}d · ${lr.reason}`, departmentId: lr.departmentId, status: lr.status, createdBy: lr.createdBy, createdAt: lr.createdAt })
    );
    overtimeRequests.forEach((ot) =>
      items.push({ id: ot.id, collection: 'overtime_requests', moduleLabel: 'Overtime', title: `${ot.otDate} (${ot.requestedHours}h)`, departmentId: ot.departmentId, status: ot.status, createdBy: ot.createdBy, createdAt: ot.createdAt })
    );
    documents.forEach((d) =>
      items.push({ id: d.id, collection: 'documents', moduleLabel: 'Document', title: `${d.registrationNumber} · ${d.title}`, departmentId: d.departmentId, status: d.status, createdBy: d.createdBy, createdAt: d.createdAt })
    );
    purchaseRequests.forEach((p) =>
      items.push({ id: p.id, collection: 'purchase_requests', moduleLabel: 'Procurement', title: `${p.prNumber} · ${p.purpose}`, departmentId: p.departmentId, status: p.status, createdBy: p.createdBy, createdAt: p.createdAt })
    );
    vehicleBookings.forEach((v) =>
      items.push({ id: v.id, collection: 'vehicle_bookings', moduleLabel: 'Fleet', title: v.purpose || v.vehicleId, departmentId: v.departmentId, status: v.status, createdBy: v.createdBy, createdAt: v.createdAt })
    );
    return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [transfers, leaveRequests, overtimeRequests, documents, purchaseRequests, vehicleBookings]);

  const pendingItems = unifiedItems.filter((i) =>
    ['SUBMITTED', 'REGISTERED', 'IN_REVIEW', 'DEPARTMENT_REVIEW', 'HR_REVIEW', 'ACTUAL_CONFIRMED', 'BUDGET_REVIEW', 'FLEET_REVIEW'].includes(i.status)
  );
  const mySubmitted = unifiedItems.filter((i) => i.createdBy === profile.uid);
  const completedItems = unifiedItems.filter((i) => ['APPROVED', 'COMPLETED', 'RELEASED', 'CLOSED'].includes(i.status));

  const handleDecision = async (item: UnifiedApprovalItem, decision: 'APPROVED' | 'REJECTED' | 'RETURNED') => {
    if (!isApprover) return;
    await updateScopedDoc(item.collection, item.id, {
      status: decision,
      approvedBy: profile.uid,
      updatedAt: new Date().toISOString()
    });
    await writeAuditLog(profile, `INBOX_${decision}`, item.moduleLabel.toUpperCase(), item.id, 'SUCCESS', item.title, item.departmentId);
    pushToast('success', `${item.moduleLabel} ${decision}`);
  };

  if (mode === 'approvals') {
    const displayed = inboxTab === 'pending' ? pendingItems : inboxTab === 'mine' ? mySubmitted : completedItems;
    const cols: Array<ColumnDef<UnifiedApprovalItem>> = [
      { key: 'mod', header: 'Module', render: (r) => <span className="font-semibold">{r.moduleLabel}</span> },
      { key: 'title', header: 'Request Summary', render: (r) => r.title },
      { key: 'dept', header: t('common.department'), render: (r) => <span className="font-mono-tabular">{r.departmentId}</span> },
      { key: 'date', header: 'Submitted', render: (r) => formatVientianeDate(r.createdAt) },
      { key: 'status', header: t('common.status'), render: (r) => <StatusBadge status={r.status} /> },
      {
        key: 'act',
        header: t('common.actions'),
        render: (r) =>
          isApprover && pendingItems.some((p) => p.id === r.id) ? (
            <div className="flex gap-1">
              <Button size="sm" onClick={() => handleDecision(r, 'APPROVED')}>Approve</Button>
              <Button size="sm" variant="outline" onClick={() => handleDecision(r, 'RETURNED')}>Return</Button>
              <Button size="sm" variant="ghost" onClick={() => handleDecision(r, 'REJECTED')}>Reject</Button>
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
          subtitle="Centralized cross-module workflow queue scoped by department and role"
          rightContent={<StatusBadge status="ACTIVE" label={`${pendingItems.length} Pending`} />}
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <KpiCard title={lang === 'lo' ? 'ຄຳຮ້ອງທັງໝົດໃນຄິວ' : 'Total Queue Items'} value={unifiedItems.length} tone="primary" icon={<Inbox className="w-4 h-4" />} />
          <KpiCard title={lang === 'lo' ? 'ລໍຖ້າກວດສອບ/ອະນຸມັດ' : 'Pending Review'} value={pendingItems.length} tone="warning" icon={<Clock className="w-4 h-4" />} />
          <KpiCard title={lang === 'lo' ? 'ອະນຸມັດ/ສຳເລັດແລ້ວ' : 'Approved / Completed'} value={completedItems.length} tone="success" icon={<FileCheck className="w-4 h-4" />} />
          <KpiCard title={lang === 'lo' ? 'ສົ່ງໂດຍຂ້ອຍ' : 'Submitted By Me'} value={mySubmitted.length} tone="indigo" icon={<Send className="w-4 h-4" />} />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <ModuleBarChartCard
            title={lang === 'lo' ? 'ຄຳຮ້ອງຕາມໂມດູນ' : 'Workflow Queue by Module'}
            data={aggregateCounts(unifiedItems, (i) => i.moduleLabel)}
            color="#0755AD"
            accent="amber"
          />
          <ModulePieChartCard
            title={lang === 'lo' ? 'ຄຳຮ້ອງຕາມສະຖານະ' : 'Workflow Queue by Status'}
            data={aggregateCounts(unifiedItems, (i) => i.status)}
            accent="blue"
          />
        </div>

        <Tabs
          activeId={inboxTab}
          onChange={setInboxTab}
          items={[
            { id: 'pending', label: `Pending My Review (${pendingItems.length})` },
            { id: 'mine', label: `Submitted By Me (${mySubmitted.length})` },
            { id: 'completed', label: `Approved / Completed (${completedItems.length})` }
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

  return (
    <div className="space-y-6">
      <ModuleBanner
        tone="teal"
        icon={<UserCheck className="w-5 h-5" />}
        title={t('modules.portal')}
        subtitle={`${profile.displayName} · ${profile.email} · ${profile.departmentId}`}
        rightContent={
          <Button size="sm" variant="outline" className="bg-white/90 dark:bg-slate-900" onClick={() => onNavigate('approvals')}>
            <CheckCircle2 className="w-4 h-4" /> My Approval Inbox ({mySubmitted.length})
          </Button>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard title="My Attendance Logs" value={myAttendance.length} tone="success" icon={<Clock className="w-4 h-4" />} />
        <KpiCard title="My Submitted Requests" value={mySubmitted.length} tone="info" icon={<Send className="w-4 h-4" />} />
        <KpiCard title="My Payslips" value={myPayslips.length} subtitle={myPayslips[0] ? formatLak(myPayslips[0].netSalaryLak) : '—'} tone="teal" icon={<Banknote className="w-4 h-4" />} />
        <KpiCard title="My Assigned Assets" value={myAssets.length} tone="indigo" icon={<Laptop className="w-4 h-4" />} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ModulePieChartCard
          title={lang === 'lo' ? 'ການລົງເວລາຂອງຂ້ອຍຕາມຊ່ອງທາງ' : 'My Attendance by Method'}
          data={aggregateCounts(myAttendance, (a) => a.sourceMethod)}
          accent="teal"
        />
        <ModuleBarChartCard
          title={lang === 'lo' ? 'ກິດຈະກຳຂອງຂ້ອຍຕາມໂມດູນ' : 'My Activity Summary'}
          data={[
            { name: 'Attendance', value: myAttendance.length },
            { name: 'Requests', value: mySubmitted.length },
            { name: 'Payslips', value: myPayslips.length },
            { name: 'KPI', value: kpiEvaluations.filter((k) => k.createdBy === profile.uid || (selfEmp && k.employeeId === selfEmp.id)).length },
            { name: 'Travel', value: businessTrips.filter((tItem) => tItem.createdBy === profile.uid).length },
            { name: 'Assets', value: myAssets.length }
          ].filter((d) => d.value > 0)}
          color="#15966B"
          accent="emerald"
        />
      </div>

      {/* Employee Profile Card from EmployeeRecord */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-[#0B2447] dark:text-slate-100">
            {lang === 'lo' ? 'ຂໍ້ມູນປະຫວັດພະນັກງານ (Employee Profile)' : 'My Employee Profile'}
          </h3>
          {selfEmp && <StatusBadge status={selfEmp.employmentStatus} />}
        </div>
        {!selfEmp ? (
          <p className="text-xs text-slate-500">
            {lang === 'lo'
              ? 'ຍັງບໍ່ພົບຂໍ້ມູນ EmployeeRecord ທີ່ເຊື່ອມໂຍງກັບບັນຊີນີ້'
              : 'No linked EmployeeRecord found for this account yet.'}
          </p>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div>
              <span className="text-slate-500">{lang === 'lo' ? 'ລະຫັດພະນັກງານ:' : 'Employee Code:'}</span>{' '}
              <strong className="font-mono-tabular">{selfEmp.employeeCode}</strong>
            </div>
            <div>
              <span className="text-slate-500">{lang === 'lo' ? 'ຊື່ ແລະ ນາມສະກຸນ:' : 'Full Name:'}</span>{' '}
              <strong>{selfEmp.fullNameLo}</strong>
            </div>
            <div>
              <span className="text-slate-500">{lang === 'lo' ? 'ເພດ (Gender):' : 'Gender:'}</span>{' '}
              <strong>{formatGenderLabel(selfEmp.gender, lang)}</strong>
            </div>
            <div>
              <span className="text-slate-500">{lang === 'lo' ? 'ອາຍຸ (Age):' : 'Calculated Age:'}</span>{' '}
              <strong className="font-mono-tabular">
                {(() => {
                  const calculatedAge = computeAgeYears(selfEmp.birthDate, selfEmp.ageYears);
                  if (calculatedAge === null) return '—';
                  const unit = lang === 'lo' ? 'ປີ' : 'yrs';
                  return `${calculatedAge} ${unit}${selfEmp.birthDate ? ` (${formatVientianeDate(selfEmp.birthDate)})` : ''}`;
                })()}
              </strong>
            </div>
            <div>
              <span className="text-slate-500">{lang === 'lo' ? 'ພະແນກ:' : 'Department:'}</span>{' '}
              <strong className="font-mono-tabular">{selfEmp.departmentId}</strong>
            </div>
            <div>
              <span className="text-slate-500">{lang === 'lo' ? 'ຕຳແໜ່ງ:' : 'Position:'}</span>{' '}
              <strong>{selfEmp.jobPositionTitle || '—'}</strong>
            </div>
            <div className="col-span-2">
              <span className="text-slate-500">{lang === 'lo' ? 'ການສຶກສາ (Education):' : 'Education:'}</span>{' '}
              <strong>{formatEmployeeEducation(selfEmp.educationLevel, selfEmp.generalEducation)}</strong>
            </div>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-3">
          <h3 className="text-sm font-semibold">My Recent Payslips</h3>
          {myPayslips.length === 0 ? (
            <p className="text-xs text-slate-500">No payslips released to your account yet.</p>
          ) : (
            myPayslips.slice(0, 5).map((p) => (
              <div key={p.id} className="flex justify-between text-xs border-b border-slate-100 dark:border-slate-800 pb-2">
                <span className="font-mono-tabular">{p.periodCode}</span>
                <span className="font-mono-tabular font-semibold">{formatLak(p.netSalaryLak)}</span>
                <StatusBadge status={p.status} />
              </div>
            ))
          )}
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-3">
          <h3 className="text-sm font-semibold">My KPI & Travel Summary</h3>
          <p className="text-xs text-slate-500">
            KPI Evaluations: {kpiEvaluations.filter((k) => k.createdBy === profile.uid || (selfEmp && k.employeeId === selfEmp.id)).length} · Business Trips: {businessTrips.filter((tItem) => tItem.createdBy === profile.uid).length}
          </p>
          <p className="text-xs text-slate-500">Active Contracts in Department: {contracts.length}</p>
        </div>
      </div>
    </div>
  );
};
