import React from 'react';
import {
  Building2,
  CheckCircle2,
  Download,
  Edit3,
  KeyRound,
  Loader2,
  Lock,
  RefreshCw,
  Search,
  Shield,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Users
} from 'lucide-react';
import {
  Button,
  ConfirmationDialog,
  Drawer,
  KpiCard,
  ModuleBanner,
  Select,
  StatusBadge,
  Tabs
} from '../../components/ui';
import { useToast } from '../../hooks/useToast';
import { ROLE_MODULE_MATRIX } from '../../types/rbac';
import {
  apiFetch,
  formatDepartmentCode,
  formatVientianeDate,
  saveScopedDoc,
  updateScopedDoc,
  writeAuditLog
} from '../../services/firestoreService';
import {
  filterRecordsByDepartment,
  matchesDepartmentScope,
  normalizeDepartmentKey
} from '../../utils/departmentScope';
import {
  formatDays,
  translateModuleId,
  translateRole,
  translateStatus
} from '../../utils/laoLabels';
import {
  approveOrRejectLeaveAtomic,
  buildWorkflowTransitionPayload,
  LeaveTransactionError
} from '../../utils/leaveTransaction';
import { LeaveApprovalProgressStepper } from '../../components/hrm/LeaveApprovalProgressStepper';
import { evaluateLeaveApprovalGuard, isOwnLeaveRequest } from '../../utils/leaveApprovalWorkflow';
import {
  ADMIN_ROLE_TEMPLATES,
  buildUnifiedEmployeeAccessRows,
  canRoleViewSensitive,
  computeAccessCoverageSummary,
  DEFAULT_HR_WORKFLOW_SCOPE,
  HR_WORKFLOW_GOVERNANCE_CATALOG,
  isHrVerifierRole,
  POSITION_CLASSIFICATION_RULES,
  resolveCategoryForRole,
  USER_ROLE_TEMPLATES,
  type UnifiedEmployeeAccessRow
} from '../../utils/accessPermissions';
import type {
  BusinessTripRecord,
  EmployeeAccessPermissionRecord,
  EmployeeCredentialRecord,
  EmployeePersonalProfileRecord,
  EmployeeRecord,
  EmployeeTransfer,
  EmploymentContract,
  JobPosition,
  KpiProgressCheckinRecord,
  LanguageCode,
  LeaveBalanceRecord,
  LeaveRequestRecord,
  LeaveTypeRecord,
  MainModuleId,
  OrganizationalUnit,
  ReportingRelationship,
  RoleTemplate,
  UserCategory,
  UserProfile
} from '../../types/enterprise';
import { EmployeeCredentialsPanel } from '../admin/EmployeeCredentialsPanel';

const ALL_ASSIGNABLE_MODULES: MainModuleId[] = [
  'hub',
  'dashboard',
  'hrm',
  'personal-profile',
  'documents',
  'procurement',
  'contracts',
  'assets',
  'fleet',
  'it-office',
  'meetings',
  'lhse-meetings',
  'new-year-events',
  'imports',
  'reports',
  'approvals',
  'portal',
  'access-permissions',
  'user-access',
  'audit',
  'security-system',
  'system-settings',
  'admin'
];

interface PendingHrQueueItem {
  id: string;
  moduleKey: 'LEAVE' | 'TRANSFER' | 'BUSINESS_TRIP' | 'KPI';
  collection: string;
  categoryLabel: string;
  employeeName: string;
  employeeCode: string;
  departmentId: string;
  summary: string;
  status: string;
  createdBy: string;
  createdAt: string;
  version: number;
  leaveRequest?: LeaveRequestRecord;
}

function escapeCsvCell(value: string | number | boolean | undefined | null): string {
  const raw = value === undefined || value === null ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

export interface AccessPermissionsModuleProps {
  profile: UserProfile;
  lang: LanguageCode;
  selectedDepartment?: string;
  units: OrganizationalUnit[];
  positions: JobPosition[];
  relationships?: ReportingRelationship[];
  employees: EmployeeRecord[];
  employmentContracts?: EmploymentContract[];
  personalProfiles?: EmployeePersonalProfileRecord[];
  employeeCredentials?: EmployeeCredentialRecord[];
  users: UserProfile[];
  accessPermissions: EmployeeAccessPermissionRecord[];
  leaveRequests: LeaveRequestRecord[];
  leaveTypes: LeaveTypeRecord[];
  leaveBalances: LeaveBalanceRecord[];
  transfers: EmployeeTransfer[];
  businessTrips: BusinessTripRecord[];
  kpiCheckins: KpiProgressCheckinRecord[];
  onNavigate?: (mod: MainModuleId) => void;
}

export const AccessPermissionsModule: React.FC<AccessPermissionsModuleProps> = ({
  profile,
  lang,
  selectedDepartment = 'ALL',
  units,
  positions,
  relationships = [],
  employees,
  employmentContracts = [],
  personalProfiles = [],
  employeeCredentials = [],
  users,
  accessPermissions,
  leaveRequests,
  leaveTypes,
  leaveBalances,
  transfers,
  businessTrips,
  kpiCheckins,
  onNavigate
}) => {
  const isLo = lang === 'lo';
  const { pushToast } = useToast();

  const isSuperAdmin = profile.roleTemplate === 'SUPER_ADMIN';
  const isHrAdmin = profile.roleTemplate === 'HR_ADMIN';
  const canManagePermissions = isSuperAdmin || isHrAdmin;
  const canVerifyHr = isHrVerifierRole(profile.roleTemplate);

  const [activeTab, setActiveTab] = React.useState<'registry' | 'credentials' | 'hr-queue' | 'rules'>('registry');
  const [deptFilter, setDeptFilter] = React.useState<string>('ALL');
  const [tierFilter, setTierFilter] = React.useState<'ALL' | 'ADMIN' | 'USER'>('ALL');
  const [configFilter, setConfigFilter] = React.useState<'ALL' | 'CONFIGURED' | 'UNCONFIGURED' | 'OUT_OF_SYNC'>('ALL');
  const [searchQuery, setSearchQuery] = React.useState('');

  // Auto-assign batch modal state
  const [autoAssignConfirmOpen, setAutoAssignConfirmOpen] = React.useState(false);
  const [batchProcessing, setBatchProcessing] = React.useState(false);
  const [batchProgress, setBatchProgress] = React.useState<{ done: number; total: number } | null>(null);

  // Per-employee permission editor drawer state
  const [editingRow, setEditingRow] = React.useState<UnifiedEmployeeAccessRow | null>(null);
  const [editTier, setEditTier] = React.useState<UserCategory>('USER');
  const [editRole, setEditRole] = React.useState<RoleTemplate>('EMPLOYEE_USER');
  const [editModules, setEditModules] = React.useState<MainModuleId[]>([]);
  const [editDeptScopeAll, setEditDeptScopeAll] = React.useState(false);
  const [editCanViewSensitive, setEditCanViewSensitive] = React.useState(false);
  const [editHrVerified, setEditHrVerified] = React.useState(true);
  const [editSyncAccount, setEditSyncAccount] = React.useState(true);
  const [editNotes, setEditNotes] = React.useState('');
  const [savingRow, setSavingRow] = React.useState(false);

  // HR verification queue action state
  const [busyQueueIds, setBusyQueueIds] = React.useState<Record<string, boolean>>({});
  const [hrQueueFilter, setHrQueueFilter] = React.useState<'ALL' | 'HR_REVIEW' | 'LEAVE' | 'TRANSFER' | 'OTHER'>('ALL');

  React.useEffect(() => {
    setDeptFilter('ALL');
  }, [selectedDepartment]);

  const scopedEmployees = React.useMemo(
    () => filterRecordsByDepartment(employees, selectedDepartment),
    [employees, selectedDepartment]
  );

  const allRows = React.useMemo(
    () =>
      buildUnifiedEmployeeAccessRows({
        employees: scopedEmployees,
        accessPermissions,
        users,
        positions,
        units
      }),
    [scopedEmployees, accessPermissions, users, positions, units]
  );

  const coverage = React.useMemo(() => computeAccessCoverageSummary(allRows), [allRows]);

  const departmentFilterOptions = React.useMemo(() => {
    const counts = new Map<string, number>();
    const rawIdByKey = new Map<string, string>();
    for (const row of allRows) {
      const key = normalizeDepartmentKey(row.employee.departmentId);
      if (!key || key === 'ALL') continue;
      counts.set(key, (counts.get(key) || 0) + 1);
      if (!rawIdByKey.has(key)) rawIdByKey.set(key, row.employee.departmentId);
    }

    const optMap = new Map<string, { value: string; code: string; name: string; count: number; isExec: boolean }>();
    for (const unit of units) {
      if (!unit.departmentId || unit.departmentId === 'UNASSIGNED') continue;
      if (selectedDepartment !== 'ALL' && !matchesDepartmentScope(unit.departmentId, selectedDepartment)) continue;
      const key = normalizeDepartmentKey(unit.departmentId);
      if (!key || key === 'ALL' || optMap.has(key)) continue;
      optMap.set(key, {
        value: unit.departmentId,
        code: formatDepartmentCode(unit.code || unit.departmentId),
        name: isLo ? unit.nameLo : unit.nameEn,
        count: counts.get(key) || 0,
        isExec: unit.unitType === 'EXECUTIVE_MANAGEMENT'
      });
    }
    for (const [key, count] of counts.entries()) {
      if (!optMap.has(key)) {
        const raw = rawIdByKey.get(key) || key;
        optMap.set(key, {
          value: raw,
          code: formatDepartmentCode(raw),
          name: '',
          count,
          isExec: false
        });
      }
    }
    const sorted = Array.from(optMap.values()).sort((a, b) => {
      if (a.isExec !== b.isExec) return a.isExec ? -1 : 1;
      return a.code.localeCompare(b.code);
    });
    return [
      {
        value: 'ALL',
        label: isLo ? `ທຸກພະແນກ (${allRows.length})` : `All Departments (${allRows.length})`
      },
      ...sorted.map((s) => ({
        value: s.value,
        label: s.name ? `${s.code} · ${s.name} (${s.count})` : `${s.code} (${s.count})`
      }))
    ];
  }, [allRows, units, selectedDepartment, isLo]);

  const filteredRows = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allRows.filter((row) => {
      if (deptFilter !== 'ALL' && !matchesDepartmentScope(row.employee.departmentId, deptFilter)) {
        return false;
      }
      if (tierFilter !== 'ALL' && row.effectiveTier !== tierFilter) {
        return false;
      }
      if (configFilter === 'CONFIGURED' && !row.isConfigured) return false;
      if (configFilter === 'UNCONFIGURED' && row.isConfigured) return false;
      if (configFilter === 'OUT_OF_SYNC' && row.accountSyncStatus !== 'OUT_OF_SYNC') return false;
      if (!q) return true;
      const hay = [
        row.employee.employeeCode,
        row.employee.fullNameLo,
        row.employee.fullNameEn,
        row.employee.email,
        row.resolvedPositionTitle,
        row.employee.departmentId,
        formatDepartmentCode(row.employee.departmentId),
        row.effectiveRole,
        translateRole(row.effectiveRole, lang)
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [allRows, deptFilter, tierFilter, configFilter, searchQuery, lang]);

  // Build unified HR Verification Queue (Leave Requests, Transfers, Business Trips, KPI Check-ins)
  const empById = React.useMemo(() => new Map(employees.map((e) => [e.id, e])), [employees]);
  const leaveTypeById = React.useMemo(() => new Map(leaveTypes.map((lt) => [lt.id, lt])), [leaveTypes]);

  const hrQueueItems = React.useMemo<PendingHrQueueItem[]>(() => {
    const items: PendingHrQueueItem[] = [];
    const pendingStatuses = new Set([
      'SUBMITTED',
      'IN_REVIEW',
      'DEPARTMENT_REVIEW',
      'HR_REVIEW',
      'FROM_DEPT_REVIEW',
      'TO_DEPT_REVIEW',
      'SUPERVISOR_REVIEW'
    ]);

    for (const lr of leaveRequests) {
      if (!pendingStatuses.has(lr.status)) continue;
      if (!matchesDepartmentScope(lr.departmentId, selectedDepartment)) continue;
      const emp = empById.get(lr.employeeId);
      const lt = leaveTypeById.get(lr.leaveTypeId);
      const typeName = lt ? (isLo ? lt.nameLo : lt.nameEn) : lr.leaveTypeId;
      items.push({
        id: lr.id,
        moduleKey: 'LEAVE',
        collection: 'leave_requests',
        categoryLabel: isLo ? 'ການລາພັກ' : 'Leave Request',
        employeeName: emp ? (isLo ? emp.fullNameLo : emp.fullNameEn || emp.fullNameLo) : lr.employeeId,
        employeeCode: emp?.employeeCode || '—',
        departmentId: lr.departmentId,
        summary: `${typeName} · ${formatVientianeDate(lr.startDate)} – ${formatVientianeDate(lr.endDate)} (${formatDays(lr.daysRequested, lang)}) · ${lr.reason}`,
        status: lr.status,
        createdBy: lr.createdBy,
        createdAt: lr.createdAt,
        version: lr.version || 1,
        leaveRequest: lr
      });
    }

    for (const tr of transfers) {
      if (!pendingStatuses.has(tr.status)) continue;
      if (!matchesDepartmentScope(tr.departmentId, selectedDepartment)) continue;
      const emp = empById.get(tr.employeeId);
      items.push({
        id: tr.id,
        moduleKey: 'TRANSFER',
        collection: 'employee_transfers',
        categoryLabel: isLo ? 'ການໂອນຍ້າຍ' : 'Transfer',
        employeeName: emp ? (isLo ? emp.fullNameLo : emp.fullNameEn || emp.fullNameLo) : tr.employeeId,
        employeeCode: emp?.employeeCode || '—',
        departmentId: tr.departmentId,
        summary: `${formatDepartmentCode(tr.fromDepartmentId)} → ${formatDepartmentCode(tr.toDepartmentId)} · ${tr.reason || formatVientianeDate(tr.effectiveDate)}`,
        status: tr.status,
        createdBy: tr.createdBy,
        createdAt: tr.createdAt,
        version: tr.version || 1
      });
    }

    for (const bt of businessTrips) {
      if (!pendingStatuses.has(bt.status)) continue;
      if (!matchesDepartmentScope(bt.departmentId, selectedDepartment)) continue;
      const emp = empById.get(bt.leadEmployeeId);
      items.push({
        id: bt.id,
        moduleKey: 'BUSINESS_TRIP',
        collection: 'business_trips',
        categoryLabel: isLo ? 'ໄປວຽກທາງການ' : 'Business Trip',
        employeeName: emp ? (isLo ? emp.fullNameLo : emp.fullNameEn || emp.fullNameLo) : bt.leadEmployeeId,
        employeeCode: emp?.employeeCode || '—',
        departmentId: bt.departmentId,
        summary: `${bt.destination} · ${formatVientianeDate(bt.departureDate)} – ${formatVientianeDate(bt.returnDate)}`,
        status: bt.status,
        createdBy: bt.createdBy,
        createdAt: bt.createdAt,
        version: bt.version || 1
      });
    }

    for (const kc of kpiCheckins) {
      if (!pendingStatuses.has(kc.status)) continue;
      if (!matchesDepartmentScope(kc.departmentId, selectedDepartment)) continue;
      const emp = empById.get(kc.employeeId);
      items.push({
        id: kc.id,
        moduleKey: 'KPI',
        collection: 'kpi_checkins',
        categoryLabel: isLo ? 'ປະເມີນ KPI' : 'KPI Check-In',
        employeeName: emp ? (isLo ? emp.fullNameLo : emp.fullNameEn || emp.fullNameLo) : kc.employeeId,
        employeeCode: emp?.employeeCode || '—',
        departmentId: kc.departmentId,
        summary: `${kc.cycleLabel} · ${kc.proposedAttainmentPercent.toFixed(1)}% / ${kc.proposedMilestoneProgressPercent.toFixed(1)}%`,
        status: kc.status,
        createdBy: kc.createdBy,
        createdAt: kc.createdAt,
        version: kc.version || 1
      });
    }

    return items.sort((a, b) => {
      const aHr = a.status === 'HR_REVIEW' ? 0 : 1;
      const bHr = b.status === 'HR_REVIEW' ? 0 : 1;
      if (aHr !== bHr) return aHr - bHr;
      return b.createdAt.localeCompare(a.createdAt);
    });
  }, [leaveRequests, transfers, businessTrips, kpiCheckins, selectedDepartment, empById, leaveTypeById, isLo, lang]);

  const filteredHrQueue = React.useMemo(() => {
    return hrQueueItems.filter((item) => {
      if (hrQueueFilter === 'HR_REVIEW') return item.status === 'HR_REVIEW';
      if (hrQueueFilter === 'LEAVE') return item.moduleKey === 'LEAVE';
      if (hrQueueFilter === 'TRANSFER') return item.moduleKey === 'TRANSFER';
      if (hrQueueFilter === 'OTHER') return item.moduleKey === 'BUSINESS_TRIP' || item.moduleKey === 'KPI';
      return true;
    });
  }, [hrQueueItems, hrQueueFilter]);

  const hrReviewAwaitingCount = React.useMemo(
    () => hrQueueItems.filter((i) => i.status === 'HR_REVIEW').length,
    [hrQueueItems]
  );

  // Open permission editor drawer for a single employee
  const openEditDrawer = (row: UnifiedEmployeeAccessRow) => {
    setEditingRow(row);
    setEditTier(row.effectiveTier);
    setEditRole(row.effectiveRole);
    setEditModules([...row.effectiveModules]);
    setEditDeptScopeAll(
      row.effectiveDepartmentScopes.includes('ALL') ||
        ['SUPER_ADMIN', 'HR_ADMIN', 'EXECUTIVE_USER', 'AUDITOR'].includes(row.effectiveRole)
    );
    setEditCanViewSensitive(row.effectiveCanViewSensitive);
    setEditHrVerified(row.hrVerifiedStatus === 'HR_VERIFIED' || canVerifyHr);
    setEditSyncAccount(Boolean(row.linkedUser && isSuperAdmin));
    setEditNotes(row.savedPermission?.notes || '');
  };

  const handleEditTierChange = (nextTier: UserCategory) => {
    setEditTier(nextTier);
    const allowedRoles = (nextTier === 'ADMIN' ? ADMIN_ROLE_TEMPLATES : USER_ROLE_TEMPLATES).filter(
      (r) => isSuperAdmin || r !== 'SUPER_ADMIN'
    );
    if (!allowedRoles.includes(editRole)) {
      const fallbackRole: RoleTemplate =
        nextTier === 'ADMIN' ? 'DEPARTMENT_ADMIN' : 'EMPLOYEE_USER';
      setEditRole(fallbackRole);
      setEditModules([...(ROLE_MODULE_MATRIX[fallbackRole] || ['hub', 'dashboard', 'portal'])]);
      setEditCanViewSensitive(canRoleViewSensitive(fallbackRole));
      setEditDeptScopeAll(['SUPER_ADMIN', 'HR_ADMIN', 'EXECUTIVE_USER', 'AUDITOR'].includes(fallbackRole));
    }
  };

  const handleEditRoleChange = (nextRole: RoleTemplate) => {
    setEditRole(nextRole);
    setEditTier(resolveCategoryForRole(nextRole));
    setEditModules([...(ROLE_MODULE_MATRIX[nextRole] || ['hub', 'dashboard', 'portal'])]);
    setEditCanViewSensitive(canRoleViewSensitive(nextRole));
    setEditDeptScopeAll(['SUPER_ADMIN', 'HR_ADMIN', 'EXECUTIVE_USER', 'AUDITOR'].includes(nextRole));
  };

  const toggleEditModule = (modId: MainModuleId) => {
    setEditModules((prev) =>
      prev.includes(modId) ? prev.filter((m) => m !== modId) : [...prev, modId]
    );
  };

  const persistEmployeePermission = async (params: {
    row: UnifiedEmployeeAccessRow;
    accessTier: UserCategory;
    roleTemplate: RoleTemplate;
    allowedModules: MainModuleId[];
    departmentScopes: string[];
    canViewSensitive: boolean;
    assignmentSource: 'POSITION_AUTO' | 'MANUAL_OVERRIDE';
    markHrVerified: boolean;
    syncLinkedUser: boolean;
    notes?: string;
  }) => {
    const {
      row,
      accessTier,
      roleTemplate,
      allowedModules,
      departmentScopes,
      canViewSensitive,
      assignmentSource,
      markHrVerified,
      syncLinkedUser,
      notes
    } = params;

    if (!isSuperAdmin && roleTemplate === 'SUPER_ADMIN') {
      throw new Error(
        isLo
          ? 'ສະເພາະ SUPER_ADMIN ເທົ່ານັ້ນທີ່ສາມາດກຳນົດສິດ SUPER_ADMIN ໄດ້'
          : 'Only SUPER_ADMIN can assign the SUPER_ADMIN role'
      );
    }

    const now = new Date().toISOString();
    const emp = row.employee;
    const linked = row.linkedUser;
    const isSelfSuperSession = linked?.uid === profile.uid && profile.roleTemplate === 'SUPER_ADMIN';

    let syncedAccount = false;
    if (linked && syncLinkedUser && isSuperAdmin && !(isSelfSuperSession && roleTemplate !== 'SUPER_ADMIN')) {
      const targetDept = emp.departmentId && emp.departmentId !== 'UNASSIGNED' ? emp.departmentId : linked.departmentId;
      const sanitizedScopes = (departmentScopes.includes('ALL') ? [targetDept] : departmentScopes)
        .filter((s) => Boolean(s) && s !== 'ALL' && s !== '*' && s !== 'UNASSIGNED')
        .slice(0, 32);
      await updateScopedDoc('users', linked.uid, {
        departmentId: targetDept,
        category: accessTier,
        roleTemplate,
        departmentScopes: targetDept === 'UNASSIGNED' ? [] : sanitizedScopes,
        allowedModules: allowedModules.length > 0 ? allowedModules : ROLE_MODULE_MATRIX[roleTemplate],
        canViewSensitive,
        updatedAt: now,
        version: (linked.version || 1) + 1
      });
      syncedAccount = true;
    }

    const accountSyncStatus: EmployeeAccessPermissionRecord['accountSyncStatus'] = !linked
      ? 'PENDING_ACCOUNT_LINK'
      : syncedAccount ||
        (linked.roleTemplate === roleTemplate &&
          linked.category === accessTier &&
          normalizeDepartmentKey(linked.departmentId) === normalizeDepartmentKey(emp.departmentId))
      ? 'SYNCED'
      : 'OUT_OF_SYNC';

    const hrVerifiedStatus: EmployeeAccessPermissionRecord['hrVerifiedStatus'] =
      markHrVerified && canVerifyHr
        ? 'HR_VERIFIED'
        : row.savedPermission?.hrVerifiedStatus || 'PENDING_HR';

    const nextVersion = row.savedPermission ? (row.savedPermission.version || 1) + 1 : 1;
    const payload: EmployeeAccessPermissionRecord = {
      id: emp.id,
      organizationId: 'LHSE',
      employeeId: emp.id,
      employeeCode: emp.employeeCode || emp.id,
      fullNameLo: emp.fullNameLo || emp.employeeCode,
      ...(emp.fullNameEn ? { fullNameEn: emp.fullNameEn } : {}),
      departmentId: emp.departmentId || profile.departmentId,
      ...(row.resolvedPositionTitle && row.resolvedPositionTitle !== '—'
        ? { jobPositionTitle: row.resolvedPositionTitle }
        : {}),
      ...(emp.positionId ? { positionId: emp.positionId } : {}),
      ...(linked?.uid || emp.linkedUserId ? { linkedUserId: linked?.uid || emp.linkedUserId } : {}),
      ...(emp.email || linked?.email ? { email: emp.email || linked?.email } : {}),
      accessTier,
      roleTemplate,
      allowedModules: allowedModules.length > 0 ? allowedModules : ROLE_MODULE_MATRIX[roleTemplate],
      departmentScopes,
      canViewSensitive,
      hrVerificationRequired: true,
      hrWorkflowScope: [...DEFAULT_HR_WORKFLOW_SCOPE],
      assignmentSource,
      hrVerifiedStatus,
      ...(hrVerifiedStatus === 'HR_VERIFIED'
        ? {
            hrVerifiedBy: markHrVerified && canVerifyHr ? profile.uid : row.savedPermission?.hrVerifiedBy || profile.uid,
            hrVerifiedAt: markHrVerified && canVerifyHr ? now : row.savedPermission?.hrVerifiedAt || now
          }
        : {}),
      accountSyncStatus,
      ...(notes && notes.trim() ? { notes: notes.trim().slice(0, 500) } : {}),
      status: 'ACTIVE',
      createdAt: row.savedPermission?.createdAt || now,
      updatedAt: now,
      createdBy: row.savedPermission?.createdBy || profile.uid,
      updatedBy: profile.uid,
      version: nextVersion
    };

    if (row.savedPermission) {
      const { id: _id, organizationId: _org, employeeId: _empId, createdAt: _cAt, createdBy: _cBy, ...updateFields } =
        payload;
      await updateScopedDoc('employee_access_permissions', emp.id, updateFields);
    } else {
      await saveScopedDoc('employee_access_permissions', emp.id, payload as unknown as Record<string, unknown>);
    }

    return { syncedAccount };
  };

  const handleSaveEditedPermission = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRow || !canManagePermissions) return;
    setSavingRow(true);
    try {
      const scopes = editDeptScopeAll
        ? ['ALL']
        : editingRow.employee.departmentId && editingRow.employee.departmentId !== 'UNASSIGNED'
        ? [editingRow.employee.departmentId]
        : [];
      const { syncedAccount } = await persistEmployeePermission({
        row: editingRow,
        accessTier: editTier,
        roleTemplate: editRole,
        allowedModules: editModules,
        departmentScopes: scopes,
        canViewSensitive: editCanViewSensitive,
        assignmentSource: 'MANUAL_OVERRIDE',
        markHrVerified: editHrVerified,
        syncLinkedUser: editSyncAccount,
        notes: editNotes
      });
      await writeAuditLog(
        profile,
        'EMPLOYEE_ACCESS_PERMISSION_SAVED',
        'EMPLOYEE_ACCESS_PERMISSION',
        editingRow.employee.id,
        'SUCCESS',
        `${editingRow.employee.employeeCode} -> ${editTier}/${editRole}${syncedAccount ? ' (account synced)' : ''}`
      );
      pushToast(
        'success',
        isLo
          ? `ບັນທຶກສິດນຳໃຊ້ໃຫ້ ${editingRow.employee.fullNameLo} (${editTier} · ${translateRole(editRole, lang)}) ສຳເລັດ`
          : `Saved access permissions for ${editingRow.employee.fullNameLo} (${editTier} · ${translateRole(editRole, lang)})`
      );
      setEditingRow(null);
    } catch (err) {
      pushToast(
        'error',
        err instanceof Error
          ? err.message
          : isLo
          ? 'ບໍ່ສາມາດບັນທຶກສິດນຳໃຊ້ໄດ້'
          : 'Failed to save access permission'
      );
    } finally {
      setSavingRow(false);
    }
  };

  const handleAutoAssignAllByPosition = async () => {
    if (!canManagePermissions || batchProcessing) return;
    setAutoAssignConfirmOpen(false);
    const targets = allRows.filter(
      (row) => isSuperAdmin || row.recommendation.roleTemplate !== 'SUPER_ADMIN'
    );
    if (targets.length === 0) {
      pushToast('info', isLo ? 'ບໍ່ມີຂໍ້ມູນພະນັກງານໃນທະບຽນ' : 'No employees found in registry');
      return;
    }

    setBatchProcessing(true);
    setBatchProgress({ done: 0, total: targets.length });
    let savedCount = 0;
    let syncedCount = 0;
    let failedCount = 0;

    try {
      for (let i = 0; i < targets.length; i++) {
        const row = targets[i];
        try {
          const rec = row.recommendation;
          // Preserve manual overrides if already explicitly set; only auto-populate unconfigured or POSITION_AUTO rows
          const useExistingManual = row.savedPermission?.assignmentSource === 'MANUAL_OVERRIDE';
          const roleToApply = useExistingManual
            ? row.savedPermission!.roleTemplate
            : rec.roleTemplate;
          const tierToApply = useExistingManual
            ? row.savedPermission!.accessTier
            : rec.accessTier;
          const modulesToApply = useExistingManual
            ? row.savedPermission!.allowedModules
            : rec.allowedModules;
          const scopesToApply = useExistingManual
            ? row.savedPermission!.departmentScopes
            : rec.departmentScopes;

          const { syncedAccount } = await persistEmployeePermission({
            row,
            accessTier: tierToApply,
            roleTemplate: roleToApply,
            allowedModules: modulesToApply,
            departmentScopes: scopesToApply,
            canViewSensitive: canRoleViewSensitive(roleToApply),
            assignmentSource: useExistingManual ? 'MANUAL_OVERRIDE' : 'POSITION_AUTO',
            markHrVerified: canVerifyHr,
            syncLinkedUser: isSuperAdmin,
            notes: row.savedPermission?.notes || (isLo ? rec.reasonLo : rec.reasonEn)
          });
          savedCount++;
          if (syncedAccount) syncedCount++;
        } catch {
          failedCount++;
        }
        setBatchProgress({ done: i + 1, total: targets.length });
      }

      await writeAuditLog(
        profile,
        'EMPLOYEE_ACCESS_BATCH_AUTO_ASSIGNED',
        'EMPLOYEE_ACCESS_PERMISSION',
        selectedDepartment,
        failedCount === 0 ? 'SUCCESS' : 'FAILED',
        `saved=${savedCount}, synced=${syncedCount}, failed=${failedCount}`
      );

      pushToast(
        failedCount === 0 ? 'success' : 'error',
        isLo
          ? `ກຳນົດສິດຕາມຕຳແໜ່ງສຳເລັດ ${savedCount}/${targets.length} ຄົນ (ຊິ້ງບັນຊີ ${syncedCount} ຄົນ)`
          : `Auto-assigned permissions for ${savedCount}/${targets.length} employees (${syncedCount} accounts synced)`
      );
    } finally {
      setBatchProcessing(false);
      setBatchProgress(null);
    }
  };

  const handleQuickHrVerifyPermission = async (row: UnifiedEmployeeAccessRow) => {
    if (!canVerifyHr) return;
    try {
      await persistEmployeePermission({
        row,
        accessTier: row.effectiveTier,
        roleTemplate: row.effectiveRole,
        allowedModules: row.effectiveModules,
        departmentScopes: row.effectiveDepartmentScopes,
        canViewSensitive: row.effectiveCanViewSensitive,
        assignmentSource: row.savedPermission?.assignmentSource || 'POSITION_AUTO',
        markHrVerified: true,
        syncLinkedUser: isSuperAdmin,
        notes: row.savedPermission?.notes
      });
      await writeAuditLog(
        profile,
        'EMPLOYEE_ACCESS_HR_VERIFIED',
        'EMPLOYEE_ACCESS_PERMISSION',
        row.employee.id,
        'SUCCESS',
        `${row.employee.employeeCode} (${row.effectiveTier}/${row.effectiveRole})`
      );
      pushToast(
        'success',
        isLo
          ? `HR ຢັ້ງຢືນສິດນຳໃຊ້ຂອງ ${row.employee.fullNameLo} ແລ້ວ`
          : `HR verified access permissions for ${row.employee.fullNameLo}`
      );
    } catch (err) {
      pushToast(
        'error',
        err instanceof Error ? err.message : isLo ? 'ຢັ້ງຢືນສິດບໍ່ສຳເລັດ' : 'Verification failed'
      );
    }
  };

  const handleHrQueueDecision = async (
    item: PendingHrQueueItem,
    decision: 'APPROVED' | 'RETURNED' | 'REJECTED'
  ) => {
    if (!canVerifyHr) {
      pushToast(
        'error',
        isLo
          ? 'ສະເພາະຝ່າຍ HR (HR_ADMIN) ຫຼື SUPER_ADMIN ເທົ່ານັ້ນທີ່ສາມາດຢັ້ງຢືນວຽກ HR ໄດ້'
          : 'Only HR_ADMIN or SUPER_ADMIN can finalize HR verifications'
      );
      return;
    }
    const isSelfTarget =
      item.createdBy === profile.uid ||
      (item.leaveRequest ? isOwnLeaveRequest(item.leaveRequest, profile, employees) : false);
    if (isSelfTarget) {
      pushToast(
        'error',
        isLo
          ? 'ບໍ່ສາມາດຢັ້ງຢືນຄຳຮ້ອງຂອງຕົນເອງໄດ້ (ຫຼັກການ Maker-Checker)'
          : 'Cannot verify your own request (Maker-Checker policy)'
      );
      return;
    }
    if (item.moduleKey === 'KPI') {
      if (onNavigate) onNavigate('approvals');
      pushToast(
        'info',
        isLo
          ? 'ກະລຸນາກວດສອບລາຍລະອຽດຕົວຊີ້ວັດ KPI ໃນກ່ອງອະນຸມັດລວມ'
          : 'Open the Unified Approval Inbox to review KPI target metrics'
      );
      return;
    }

    setBusyQueueIds((prev) => ({ ...prev, [item.id]: true }));
    try {
      if (item.moduleKey === 'LEAVE' && item.leaveRequest) {
        const { nextStatus } = await approveOrRejectLeaveAtomic({
          profile,
          request: item.leaveRequest,
          decision,
          leaveTypes,
          leaveBalances,
          employees
        });
        pushToast(
          'success',
          isLo
            ? `HR ຢັ້ງຢືນການລາພັກ (${item.employeeName}): ${translateStatus(nextStatus, lang)}`
            : `HR confirmed leave (${item.employeeName}): ${translateStatus(nextStatus, lang)}`
        );
        return;
      }

      const idempotencyKey = `hr-verify-${item.moduleKey}-${item.id}-v${item.version}-${decision}`;
      const payload = buildWorkflowTransitionPayload({
        moduleKey: item.moduleKey,
        recordId: item.id,
        collection: item.collection,
        departmentId: item.departmentId,
        currentStatus: item.status,
        creatorUid: item.createdBy,
        decision,
        expectedVersion: item.version,
        idempotencyKey
      });
      const res = await apiFetch<{ allowed: boolean; nextStatus?: string; error?: string }>(
        '/api/v1/workflows/commit',
        profile,
        {
          method: 'POST',
          headers: { 'Idempotency-Key': idempotencyKey },
          body: JSON.stringify(payload)
        }
      );
      if (!res.allowed) {
        pushToast('error', res.error || (isLo ? 'ບໍ່ສາມາດຢັ້ງຢືນລາຍການໄດ້' : 'Workflow confirmation denied'));
        return;
      }
      pushToast(
        'success',
        isLo
          ? `HR ຢັ້ງຢືນ ${item.categoryLabel} (${item.employeeName}): ${translateStatus(res.nextStatus || decision, lang)}`
          : `HR confirmed ${item.categoryLabel} (${item.employeeName}): ${translateStatus(res.nextStatus || decision, lang)}`
      );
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
        err instanceof Error ? err.message : isLo ? 'ການຢັ້ງຢືນວຽກ HR ບໍ່ສຳເລັດ' : 'HR confirmation failed'
      );
    } finally {
      setBusyQueueIds((prev) => {
        const next = { ...prev };
        delete next[item.id];
        return next;
      });
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'Employee Code',
      'Full Name (LO)',
      'Full Name (EN)',
      'Department',
      'Position',
      'Access Tier',
      'Role Template',
      'Account Sync',
      'HR Verification',
      'HR Mandatory Workflows',
      'Email'
    ];
    const lines = [
      headers.map(escapeCsvCell).join(','),
      ...filteredRows.map((row) =>
        [
          row.employee.employeeCode,
          row.employee.fullNameLo,
          row.employee.fullNameEn || '',
          formatDepartmentCode(row.employee.departmentId),
          row.resolvedPositionTitle,
          row.effectiveTier,
          row.effectiveRole,
          row.accountSyncStatus,
          row.hrVerifiedStatus,
          DEFAULT_HR_WORKFLOW_SCOPE.join('; '),
          row.employee.email || row.linkedUser?.email || ''
        ]
          .map(escapeCsvCell)
          .join(',')
      )
    ];
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lhse-access-permissions-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    pushToast(
      'success',
      isLo
        ? `ສົ່ງອອກຕາຕະລາງສິດນຳໃຊ້ ${filteredRows.length} ລາຍການສຳເລັດ`
        : `Exported ${filteredRows.length} employee access records to CSV`
    );
  };

  const roleOptionsForDrawer = React.useMemo(() => {
    const pool = editTier === 'ADMIN' ? ADMIN_ROLE_TEMPLATES : USER_ROLE_TEMPLATES;
    return pool
      .filter((r) => isSuperAdmin || r !== 'SUPER_ADMIN')
      .map((role) => ({
        value: role,
        label: `${role} · ${translateRole(role, lang)}`
      }));
  }, [editTier, isSuperAdmin, lang]);

  return (
    <div className="space-y-6">
      <ModuleBanner
        tone="indigo"
        icon={<KeyRound className="w-5 h-5" />}
        title={isLo ? 'ກຳນົດສິດນຳໃຊ້ລະບົບ (ອ້າງອີງທະບຽນພະນັກງານ)' : 'Access & Role Permissions'}
        subtitle={
          isLo
            ? 'ອ້າງອີງພະນັກງານທຸກຄົນຈາກທະບຽນພະນັກງານ · ແຍກສິດ User ແລະ Admin ຕາມຕຳແໜ່ງ · ບັງຄັບ HR ຢັ້ງຢືນທຸກວຽກ HR (ການລາພັກ, ໂອນຍ້າຍ, ແກ້ໄຂເວລາ, KPI)'
            : 'Employee Registry-backed RBAC separating User & Admin tiers by position with mandatory HR verification for Leave & HR workflows'
        }
        rightContent={
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" onClick={handleExportCsv} className="bg-white/95 dark:bg-slate-900/95">
              <Download className="w-4 h-4" />
              <span className="whitespace-nowrap">{isLo ? 'ສົ່ງອອກ CSV' : 'Export CSV'}</span>
            </Button>
            {canManagePermissions && (
              <Button
                size="sm"
                disabled={batchProcessing || allRows.length === 0}
                onClick={() => setAutoAssignConfirmOpen(true)}
              >
                {batchProcessing ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Sparkles className="w-4 h-4" />
                )}
                <span className="whitespace-nowrap">
                  {batchProgress
                    ? isLo
                      ? `ກຳລັງກຳນົດ ${batchProgress.done}/${batchProgress.total}...`
                      : `Assigning ${batchProgress.done}/${batchProgress.total}...`
                    : isLo
                    ? 'ກຳນົດສິດອັດຕະໂນມັດໃຫ້ຄົບທຸກຄົນ'
                    : 'Auto-Assign All by Position'}
                </span>
              </Button>
            )}
          </div>
        }
      />

      {/* 4-Column KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          title={isLo ? 'ຄອບຄຸມທະບຽນພະນັກງານ' : 'Registry Coverage'}
          value={`${coverage.configuredCount}/${coverage.totalEmployees}`}
          subtitle={
            isLo
              ? `${coverage.coveragePercent}% ກຳນົດສິດແລ້ວ · ຍັງ ${coverage.unconfiguredCount} ຄົນ`
              : `${coverage.coveragePercent}% configured · ${coverage.unconfiguredCount} remaining`
          }
          tone={coverage.coveragePercent === 100 && coverage.totalEmployees > 0 ? 'success' : 'primary'}
          icon={<Users className="w-4 h-4" />}
        />
        <KpiCard
          title={isLo ? 'ກຸ່ມ Admin (ຜູ້ບໍລິຫານ / HR)' : 'Admin Tier'}
          value={coverage.adminCount}
          subtitle={
            isLo
              ? `ມີຜູ້ຢັ້ງຢືນ HR ຈຳນວນ ${coverage.hrVerifierCount} ຄົນ`
              : `${coverage.hrVerifierCount} authorized HR verifiers`
          }
          tone="indigo"
          icon={<Shield className="w-4 h-4" />}
        />
        <KpiCard
          title={isLo ? 'ກຸ່ມ User (ພະນັກງານທົ່ວໄປ)' : 'User Tier'}
          value={coverage.userCount}
          subtitle={
            isLo
              ? `ເຊື່ອມບັນຊີແລ້ວ ${coverage.linkedAccountCount} · ຊິ້ງແລ້ວ ${coverage.syncedAccountCount}`
              : `${coverage.linkedAccountCount} linked accounts · ${coverage.syncedAccountCount} synced`
          }
          tone="info"
          icon={<UserCheck className="w-4 h-4" />}
        />
        <KpiCard
          title={isLo ? 'ວຽກ HR ລໍຖ້າ HR ຢັ້ງຢືນ' : 'Pending HR Confirmations'}
          value={hrQueueItems.length}
          subtitle={
            isLo
              ? `${hrReviewAwaitingCount} ລາຍການຜ່ານພະແນກແລ້ວ (ລໍຖ້າ HR ປິດ)`
              : `${hrReviewAwaitingCount} awaiting final HR sign-off`
          }
          tone={hrQueueItems.length > 0 ? 'warning' : 'success'}
          icon={<ShieldCheck className="w-4 h-4" />}
        />
      </div>

      {/* Primary Workspace Tabs */}
      <Tabs
        activeId={activeTab}
        onChange={(id) => setActiveTab(id as 'registry' | 'credentials' | 'hr-queue' | 'rules')}
        items={[
          {
            id: 'registry',
            label: isLo
              ? `ກຳນົດສິດຕາມທະບຽນພະນັກງານ (${allRows.length})`
              : `Employee Access Registry (${allRows.length})`
          },
          {
            id: 'credentials',
            label: isLo
              ? `Username & Password (${allRows.length})`
              : `Username & Password (${allRows.length})`
          },
          {
            id: 'hr-queue',
            label: isLo
              ? `ຄິວຢັ້ງຢືນວຽກ HR (${hrQueueItems.length})`
              : `HR Verification Queue (${hrQueueItems.length})`
          },
          {
            id: 'rules',
            label: isLo ? 'ກົດການແຍກສິດ User/Admin & ນະໂຍບາຍ HR' : 'Position Rules & HR Policy'
          }
        ]}
      />

      {/* TAB: USERNAME & PASSWORD LIST (REFERENCED FROM EMPLOYEE REGISTRY) */}
      {activeTab === 'credentials' && (
        <EmployeeCredentialsPanel
          profile={profile}
          lang={lang}
          units={units}
          users={users}
          employees={employees}
          employmentContracts={employmentContracts}
          personalProfiles={personalProfiles}
          accessPermissions={accessPermissions}
          employeeCredentials={employeeCredentials}
          selectedDepartment={selectedDepartment}
        />
      )}

      {/* TAB 1: EMPLOYEE ACCESS REGISTRY (ALL EMPLOYEES FROM ທະບຽນພະນັກງານ) */}
      {activeTab === 'registry' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          {/* Toolbar */}
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-950 dark:text-white">
                {isLo
                  ? 'ບັນຊີກຳນົດສິດພະນັກງານຄົບທຸກຄົນ (ອ້າງອີງຈາກທະບຽນພະນັກງານ)'
                  : 'Complete Employee Access Matrix (Referenced from Employee Registry)'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
                {isLo
                  ? `ສະແດງ ${filteredRows.length} / ${allRows.length} ຄົນ · ກົດ "ກຳນົດສິດ" ເພື່ອປັບ User/Admin ຫຼື ຊິ້ງບັນຊີ`
                  : `Showing ${filteredRows.length} of ${allRows.length} employees · Click "Configure" to adjust User/Admin role`}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Department Filter */}
              <div className="relative min-w-[190px] sm:w-56">
                <Building2 className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <select
                  aria-label={isLo ? 'ກອງຕາມພະແນກ' : 'Filter by department'}
                  value={deptFilter}
                  onChange={(e) => setDeptFilter(e.target.value)}
                  className="w-full h-9 pl-9 pr-7 text-xs rounded-md bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-slate-950 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#2196D3]/30 focus:border-[#0755AD] truncate"
                >
                  {departmentFilterOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Search Input */}
              <div className="relative min-w-[200px] sm:w-64">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={isLo ? 'ຄົ້ນຫາລະຫັດ, ຊື່, ຕຳແໜ່ງ...' : 'Search code, name, position...'}
                  className="w-full h-9 pl-9 pr-3 text-xs rounded-md bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-slate-950 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2196D3]/30 focus:border-[#0755AD]"
                />
              </div>

              {/* User vs Admin Segmented Filter */}
              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-md">
                {(['ALL', 'ADMIN', 'USER'] as const).map((tier) => (
                  <button
                    key={tier}
                    type="button"
                    onClick={() => setTierFilter(tier)}
                    className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                      tierFilter === tier
                        ? 'bg-white dark:bg-slate-900 text-slate-950 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                    }`}
                  >
                    {tier === 'ALL'
                      ? isLo
                        ? 'ທັງໝົດ'
                        : 'All'
                      : tier === 'ADMIN'
                      ? 'Admin'
                      : 'User'}
                  </button>
                ))}
              </div>

              {/* Config Status Filter */}
              <select
                aria-label={isLo ? 'ກອງຕາມສະຖານະການກຳນົດສິດ' : 'Filter by configuration status'}
                value={configFilter}
                onChange={(e) => setConfigFilter(e.target.value as typeof configFilter)}
                className="h-9 px-2.5 text-xs rounded-md bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-slate-950 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#2196D3]/30 focus:border-[#0755AD]"
              >
                <option value="ALL">{isLo ? 'ທຸກສະຖານະ' : 'All Statuses'}</option>
                <option value="CONFIGURED">{isLo ? 'ກຳນົດແລ້ວ' : 'Configured'}</option>
                <option value="UNCONFIGURED">{isLo ? 'ຍັງບໍ່ທັນກຳນົດ' : 'Not Configured'}</option>
                <option value="OUT_OF_SYNC">{isLo ? 'ຕ້ອງຊິ້ງບັນຊີ' : 'Needs Account Sync'}</option>
              </select>
            </div>
          </div>

          {/* Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 text-xs text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 pl-4 pr-3 font-semibold">{isLo ? 'ລະຫັດ · ຊື່ພະນັກງານ' : 'Code · Employee'}</th>
                  <th className="py-2.5 px-3 font-semibold">{isLo ? 'ພະແນກ · ຕຳແໜ່ງ' : 'Dept · Position'}</th>
                  <th className="py-2.5 px-3 font-semibold">{isLo ? 'ລະດັບສິດ (User / Admin)' : 'Access Tier & Role'}</th>
                  <th className="py-2.5 px-3 font-semibold">{isLo ? 'ການເຊື່ອມບັນຊີ' : 'Account Link'}</th>
                  <th className="py-2.5 px-3 font-semibold">{isLo ? 'HR ຢັ້ງຢືນ' : 'HR Sign-Off'}</th>
                  <th className="py-2.5 pl-3 pr-4 font-semibold text-right">{isLo ? 'ຈັດການ' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredRows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                      {allRows.length === 0
                        ? isLo
                          ? 'ຍັງບໍ່ມີຂໍ້ມູນພະນັກງານໃນທະບຽນພະນັກງານ — ກະລຸນາເພີ່ມ ຫຼື ນຳເຂົ້າພະນັກງານກ່ອນ'
                          : 'No employees found in the Employee Registry yet.'
                        : isLo
                        ? 'ບໍ່ພົບພະນັກງານທີ່ກົງກັບຕົວກອງ'
                        : 'No employees match the active filters.'}
                    </td>
                  </tr>
                ) : (
                  filteredRows.map((row) => {
                    const isHrRole = isHrVerifierRole(row.effectiveRole);
                    return (
                      <tr
                        key={row.employee.id}
                        className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="py-3 pl-4 pr-3 align-top">
                          <div className="flex items-center gap-2 text-xs">
                            <span className="font-mono tabular-nums font-bold text-[#0755AD] dark:text-sky-400">
                              {row.employee.employeeCode}
                            </span>
                            {!row.isConfigured && (
                              <span className="text-amber-700 dark:text-amber-400 font-medium">
                                · {isLo ? 'ແນະນຳຕາມຕຳແໜ່ງ' : 'Suggested'}
                              </span>
                            )}
                          </div>
                          <div className="font-semibold text-slate-950 dark:text-white mt-0.5">
                            {row.employee.fullNameLo}
                          </div>
                          {(row.employee.email || row.linkedUser?.email) && (
                            <div className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-[240px]">
                              {row.employee.email || row.linkedUser?.email}
                            </div>
                          )}
                        </td>

                        <td className="py-3 px-3 align-top">
                          <div className="text-xs font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200">
                            {formatDepartmentCode(row.employee.departmentId)}
                          </div>
                          <div className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 max-w-[220px]">
                            {row.resolvedPositionTitle}
                          </div>
                        </td>

                        <td className="py-3 px-3 align-top">
                          <div className="flex items-center gap-2">
                            <StatusBadge
                              status={row.effectiveTier === 'ADMIN' ? 'ACTIVE' : 'APPROVED'}
                              label={row.effectiveTier === 'ADMIN' ? 'ADMIN' : 'USER'}
                            />
                            <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                              {translateRole(row.effectiveRole, lang)}
                            </span>
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                            {isHrRole
                              ? isLo
                                ? 'ສິດຢັ້ງຢືນວຽກ HR (ລາພັກ & HR ທັງໝົດ)'
                                : 'HR Verifier authority (Leave & HR workflows)'
                              : isLo
                              ? 'ວຽກ HR ຕ້ອງຜ່ານ HR ຢັ້ງຢືນ'
                              : 'HR workflows require HR confirmation'}
                          </div>
                        </td>

                        <td className="py-3 px-3 align-top whitespace-nowrap">
                          {row.accountSyncStatus === 'SYNCED' ? (
                            <div className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                              {isLo ? 'ຊິ້ງບັນຊີແລ້ວ' : 'Synced'}
                            </div>
                          ) : row.accountSyncStatus === 'OUT_OF_SYNC' ? (
                            <div className="text-xs font-medium text-amber-700 dark:text-amber-400">
                              {isLo ? 'ບໍ່ກົງກັນ · ຕ້ອງຊິ້ງ' : 'Out of Sync'}
                            </div>
                          ) : (
                            <div className="text-xs text-slate-500 dark:text-slate-400">
                              {isLo ? 'ລໍຖ້າເຂົ້າລະບົບ' : 'Pending Sign-In'}
                            </div>
                          )}
                          <div className="text-[11px] text-slate-400 dark:text-slate-500 font-mono tabular-nums mt-0.5">
                            {row.effectiveModules.length} {isLo ? 'ໂມດູນ' : 'modules'}
                          </div>
                        </td>

                        <td className="py-3 px-3 align-top whitespace-nowrap">
                          <StatusBadge
                            status={row.hrVerifiedStatus === 'HR_VERIFIED' ? 'APPROVED' : 'HR_REVIEW'}
                            label={
                              row.hrVerifiedStatus === 'HR_VERIFIED'
                                ? isLo
                                  ? 'HR ຢັ້ງຢືນແລ້ວ'
                                  : 'HR Verified'
                                : isLo
                                ? 'ລໍຖ້າ HR ຢັ້ງຢືນ'
                                : 'Pending HR'
                            }
                          />
                        </td>

                        <td className="py-3 pl-3 pr-4 align-top text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {canVerifyHr && row.hrVerifiedStatus !== 'HR_VERIFIED' && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => handleQuickHrVerifyPermission(row)}
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>{isLo ? 'HR ຢັ້ງຢືນ' : 'HR Verify'}</span>
                              </Button>
                            )}
                            {canManagePermissions && (
                              <Button size="sm" variant="primary" onClick={() => openEditDrawer(row)}>
                                <Edit3 className="w-3.5 h-3.5" />
                                <span>{isLo ? 'ກຳນົດສິດ' : 'Configure'}</span>
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 2: HR VERIFICATION QUEUE (LEAVE & OTHER HR WORKFLOWS) */}
      {activeTab === 'hr-queue' && (
        <div className="space-y-6">
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-950 dark:text-white">
                  {isLo
                    ? 'ຄິວຢັ້ງຢືນວຽກ HR (ການລາພັກ, ໂອນຍ້າຍ, ໄປວຽກທາງການ, KPI)'
                    : 'Mandatory HR Verification Queue (Leave, Transfers, Travel, KPI)'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {isLo
                    ? 'ເມື່ອຫົວໜ້າພະແນກ/Admin ອະນຸມັດຂັ້ນທີ 1 ລາຍການຈະສົ່ງເຂົ້າສະຖານະ "ລໍຖ້າ HR ຢັ້ງຢືນ" ແລະ ຕ້ອງໃຫ້ HR ຢັ້ງຢືນຂັ້ນສຸດທ້າຍ'
                    : 'Department/Admin approvals automatically route HR requests to "HR Review" until confirmed by HR_ADMIN or SUPER_ADMIN'}
                </p>
              </div>

              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-md self-start">
                {(
                  [
                    { id: 'ALL', lo: 'ທັງໝົດ', en: 'All' },
                    { id: 'HR_REVIEW', lo: 'ລໍຖ້າ HR ປິດ', en: 'HR Review' },
                    { id: 'LEAVE', lo: 'ການລາພັກ', en: 'Leave' },
                    { id: 'TRANSFER', lo: 'ໂອນຍ້າຍ', en: 'Transfer' },
                    { id: 'OTHER', lo: 'ອື່ນໆ', en: 'Other HR' }
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setHrQueueFilter(f.id)}
                    className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                      hrQueueFilter === f.id
                        ? 'bg-white dark:bg-slate-900 text-slate-950 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                    }`}
                  >
                    {isLo ? f.lo : f.en}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 text-xs text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 pl-4 pr-3 font-semibold">{isLo ? 'ປະເພດວຽກ HR' : 'HR Workflow'}</th>
                    <th className="py-2.5 px-3 font-semibold">{isLo ? 'ພະນັກງານ · ພະແນກ' : 'Employee · Dept'}</th>
                    <th className="py-2.5 px-3 font-semibold">{isLo ? 'ລາຍລະອຽດ' : 'Details'}</th>
                    <th className="py-2.5 px-3 font-semibold">{isLo ? 'ສະຖານະ' : 'Status'}</th>
                    <th className="py-2.5 pl-3 pr-4 font-semibold text-right">{isLo ? 'ການຢັ້ງຢືນໂດຍ HR' : 'HR Confirmation'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredHrQueue.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                        {isLo
                          ? 'ບໍ່ມີລາຍການວຽກ HR ຄ້າງຢັ້ງຢືນໃນຂະນະນີ້'
                          : 'No pending HR verification items right now.'}
                      </td>
                    </tr>
                  ) : (
                    filteredHrQueue.map((item) => {
                      const leaveGuard = item.leaveRequest
                        ? evaluateLeaveApprovalGuard({
                            request: item.leaveRequest,
                            profile,
                            employees,
                            units,
                            relationships
                          })
                        : null;
                      const isSelf =
                        item.createdBy === profile.uid || Boolean(leaveGuard?.isSelfRequest);
                      const canApproveItem = leaveGuard ? leaveGuard.canApprove : canVerifyHr && !isSelf;
                      const isBusy = Boolean(busyQueueIds[item.id]);
                      return (
                        <tr key={`${item.moduleKey}-${item.id}`} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                          <td className="py-3 pl-4 pr-3 whitespace-nowrap">
                            <div className="text-xs font-semibold text-slate-900 dark:text-white">
                              {item.categoryLabel}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                              {formatVientianeDate(item.createdAt)}
                            </div>
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <div className="text-xs font-semibold text-slate-950 dark:text-white">
                              {item.employeeName}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                              {item.employeeCode} · {formatDepartmentCode(item.departmentId)}
                            </div>
                          </td>
                          <td className="py-3 px-3 text-xs text-slate-700 dark:text-slate-300 max-w-md space-y-1.5">
                            <div>{item.summary}</div>
                            {item.leaveRequest && (
                              <LeaveApprovalProgressStepper
                                request={item.leaveRequest}
                                lang={lang}
                                employees={employees}
                                units={units}
                                relationships={relationships}
                                variant="compact"
                              />
                            )}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <StatusBadge status={item.status} />
                          </td>
                          <td className="py-3 pl-3 pr-4 text-right whitespace-nowrap">
                            {canApproveItem ? (
                              <div className="inline-flex items-center gap-1.5">
                                <Button
                                  size="sm"
                                  disabled={isBusy}
                                  onClick={() => handleHrQueueDecision(item, 'APPROVED')}
                                >
                                  {isBusy ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <ShieldCheck className="w-3.5 h-3.5" />
                                  )}
                                  <span>
                                    {leaveGuard
                                      ? isLo
                                        ? leaveGuard.actionLabelLo
                                        : leaveGuard.actionLabelEn
                                      : isLo
                                      ? 'HR ຢັ້ງຢືນ & ອະນຸມັດ'
                                      : 'HR Verify & Approve'}
                                  </span>
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={isBusy}
                                  onClick={() => handleHrQueueDecision(item, 'RETURNED')}
                                >
                                  {isLo ? 'ສົ່ງກັບ' : 'Return'}
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  disabled={isBusy}
                                  onClick={() => handleHrQueueDecision(item, 'REJECTED')}
                                >
                                  {isLo ? 'ປະຕິເສດ' : 'Reject'}
                                </Button>
                              </div>
                            ) : isSelf ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-800 dark:text-amber-300 bg-amber-100/80 dark:bg-amber-950/60 border border-amber-300/70 dark:border-amber-800 px-2 py-0.5 rounded-md">
                                <Lock className="w-3 h-3" />
                                {isLo ? 'ບໍ່ສາມາດອະນຸມັດເອງ' : 'No Self-Approve'}
                              </span>
                            ) : (
                              <span className="text-xs font-medium text-amber-700 dark:text-amber-400">
                                {leaveGuard?.blockedReasonLo
                                  ? isLo
                                    ? leaveGuard.actionLabelLo
                                    : leaveGuard.actionLabelEn
                                  : isLo
                                  ? 'ສະເພາະ HR ຢັ້ງຢືນ'
                                  : 'HR_ADMIN only'}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* TAB 3: POSITION CLASSIFICATION RULES & HR VERIFICATION POLICY */}
      {activeTab === 'rules' && (
        <div className="space-y-6">
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <div className="p-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-950 dark:text-white">
                {isLo
                  ? 'ຫຼັກເກນການແຍກສິດ User ແລະ Admin ຕາມຕຳແໜ່ງໃນທະບຽນພະນັກງານ'
                  : 'Position-Based User vs. Admin Classification Rules'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {isLo
                  ? 'ລະບົບອ່ານຕຳແໜ່ງງານ ແລະ ພະແນກຈາກທະບຽນພະນັກງານ ເພື່ອກຳນົດລະດັບສິດໃຫ້ຄົບທຸກຄົນອັດຕະໂນມັດ'
                  : 'Automatically derives recommended User/Admin tier and RoleTemplate from each employee’s registry position and department'}
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 text-xs text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 pl-4 pr-3 font-semibold">{isLo ? 'ກຸ່ມສິດ' : 'Tier'}</th>
                    <th className="py-2.5 px-3 font-semibold">{isLo ? 'ບົດບາດຫຼັກ' : 'Role Template'}</th>
                    <th className="py-2.5 px-3 font-semibold">{isLo ? 'ຕຳແໜ່ງໃນທະບຽນພະນັກງານ' : 'Registry Positions'}</th>
                    <th className="py-2.5 px-3 font-semibold">{isLo ? 'ຂອບເຂດສິດນຳໃຊ້' : 'Scope'}</th>
                    <th className="py-2.5 pl-3 pr-4 font-semibold">{isLo ? 'ເງື່ອນໄຂ HR ຢັ້ງຢືນ' : 'HR Verification Gate'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {POSITION_CLASSIFICATION_RULES.map((rule) => (
                    <tr key={rule.id}>
                      <td className="py-3 pl-4 pr-3 whitespace-nowrap">
                        <StatusBadge
                          status={rule.tier === 'ADMIN' ? 'ACTIVE' : 'APPROVED'}
                          label={rule.tier}
                        />
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap text-xs font-semibold text-slate-900 dark:text-white">
                        {translateRole(rule.roleTemplate, lang)}
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-700 dark:text-slate-300">
                        {isLo ? rule.positionPatternLo : rule.positionPatternEn}
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-600 dark:text-slate-400">
                        {isLo ? rule.scopeSummaryLo : rule.scopeSummaryEn}
                      </td>
                      <td className="py-3 pl-3 pr-4 text-xs text-slate-700 dark:text-slate-300">
                        {isLo ? rule.hrRuleLo : rule.hrRuleEn}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <div className="p-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-950 dark:text-white">
                {isLo
                  ? 'ລາຍການວຽກ HR ທີ່ບັງຄັບໃຫ້ຝ່າຍ HR ຢັ້ງຢືນຂັ້ນສຸດທ້າຍ'
                  : 'HR Workflows Enforcing Mandatory HR Final Verification'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {isLo
                  ? 'ບັງຄັບໃຊ້ທັງໃນ Server Workflow Engine ແລະ Firestore Security Rules — ໝາຍເຫດ: ການ ເຂົ້າວຽກ Check In / ອອກວຽກ Check Out ປົກກະຕິບັນທຶກທັນທີໂດຍບໍ່ຕ້ອງຢັ້ງຢືນຈາກ HR'
                  : 'Enforced across backend workflow engine and Firestore rules — Note: standard daily Check In / Check Out is recorded immediately without HR verification'}
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 text-xs text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 pl-4 pr-3 font-semibold">{isLo ? 'ວຽກ HR' : 'HR Workflow'}</th>
                    <th className="py-2.5 px-3 font-semibold">{isLo ? 'ສິດ User' : 'User Permission'}</th>
                    <th className="py-2.5 px-3 font-semibold">{isLo ? 'ສິດ Admin ພະແນກ (ຂັ້ນທີ 1)' : 'Dept Admin (Step 1)'}</th>
                    <th className="py-2.5 pl-3 pr-4 font-semibold">{isLo ? 'ການຢັ້ງຢືນໂດຍ HR (ຂັ້ນສຸດທ້າຍ)' : 'Mandatory HR Confirmation'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {HR_WORKFLOW_GOVERNANCE_CATALOG.map((item) => (
                    <tr key={item.key}>
                      <td className="py-3 pl-4 pr-3">
                        <div className="text-xs font-semibold text-slate-950 dark:text-white">
                          {isLo ? item.titleLo : item.titleEn}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {isLo ? item.descriptionLo : item.descriptionEn}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-600 dark:text-slate-300">
                        {isLo ? item.userRoleLo : item.userRoleEn}
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-600 dark:text-slate-300">
                        {isLo ? item.deptAdminRoleLo : item.deptAdminRoleEn}
                      </td>
                      <td className="py-3 pl-3 pr-4 text-xs font-medium text-[#0755AD] dark:text-sky-400">
                        {isLo ? item.hrRequirementLo : item.hrRequirementEn}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* PER-EMPLOYEE PERMISSION EDITOR DRAWER */}
      <Drawer
        open={Boolean(editingRow)}
        onClose={() => setEditingRow(null)}
        title={
          editingRow
            ? isLo
              ? `ກຳນົດສິດນຳໃຊ້ · ${editingRow.employee.fullNameLo}`
              : `Configure Access · ${editingRow.employee.fullNameLo}`
            : ''
        }
        side="right"
      >
        {editingRow && (
          <form onSubmit={handleSaveEditedPermission} className="space-y-5">
            {/* Employee Registry Reference Header */}
            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono tabular-nums text-xs font-bold text-[#0755AD] dark:text-sky-400">
                  {editingRow.employee.employeeCode} · {formatDepartmentCode(editingRow.employee.departmentId)}
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {editingRow.linkedUser
                    ? isLo
                      ? `ເຊື່ອມບັນຊີແລ້ວ (${editingRow.linkedUser.email})`
                      : `Linked (${editingRow.linkedUser.email})`
                    : isLo
                    ? 'ຍັງບໍ່ທັນເຂົ້າສູ່ລະບົບ (ບັນທຶກສິດລ່ວງໜ້າ)'
                    : 'Not signed in yet (pre-configured)'}
                </span>
              </div>
              <div className="text-sm font-bold text-slate-950 dark:text-white">
                {editingRow.employee.fullNameLo}
                {editingRow.employee.fullNameEn ? ` (${editingRow.employee.fullNameEn})` : ''}
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-300">
                {isLo ? 'ຕຳແໜ່ງໃນທະບຽນ:' : 'Registry Position:'}{' '}
                <span className="font-semibold">{editingRow.resolvedPositionTitle}</span>
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {isLo ? 'ລະບົບແນະນຳ:' : 'Auto-classification:'}{' '}
                {isLo ? editingRow.recommendation.reasonLo : editingRow.recommendation.reasonEn}
              </div>
            </div>

            {/* Step 1: Select Access Tier (User vs Admin) */}
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {isLo ? '1. ແຍກປະເພດສິດນຳໃຊ້ (User ຫຼື Admin)' : '1. Access Tier (User vs. Admin)'}
              </label>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => handleEditTierChange('USER')}
                  className={`p-3 rounded-lg border text-left transition-colors ${
                    editTier === 'USER'
                      ? 'border-[#0755AD] bg-sky-50/80 dark:bg-sky-950/40 dark:border-sky-500'
                      : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                  }`}
                >
                  <div className="text-sm font-bold text-slate-950 dark:text-white">
                    USER · {isLo ? 'ຜູ້ໃຊ້ງານທົ່ວໄປ' : 'Standard User'}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    {isLo
                      ? 'ພະນັກງານທົ່ວໄປ, ຄະນະອຳນວຍການ (ຕິດຕາມ), ຜູ້ກວດສອບ'
                      : 'General staff self-service, Executive observer, or Auditor'}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => handleEditTierChange('ADMIN')}
                  className={`p-3 rounded-lg border text-left transition-colors ${
                    editTier === 'ADMIN'
                      ? 'border-[#0755AD] bg-sky-50/80 dark:bg-sky-950/40 dark:border-sky-500'
                      : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                  }`}
                >
                  <div className="text-sm font-bold text-slate-950 dark:text-white">
                    ADMIN · {isLo ? 'ຜູ້ບໍລິຫານ / ຜູ້ດູແລ' : 'Administrator'}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    {isLo
                      ? 'ຫົວໜ້າພະແນກ, ຝ່າຍ HR, ການເງິນ-ເງິນເດືອນ, ຜູ້ດູແລລະບົບ'
                      : 'Department heads, HR Admin, Payroll, Domain & System Admins'}
                  </div>
                </button>
              </div>
            </div>

            {/* Step 2: Specific Role Template */}
            <div>
              <Select
                label={isLo ? '2. ບົດບາດສະເພາະຕາມຕຳແໜ່ງ (Role Template)' : '2. Position Role Template'}
                value={editRole}
                onChange={(e) => handleEditRoleChange(e.target.value as RoleTemplate)}
                options={roleOptionsForDrawer}
              />
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
                {isHrVerifierRole(editRole)
                  ? isLo
                    ? 'ບົດບາດນີ້ມີສິດ "HR ຢັ້ງຢືນ" ຂັ້ນສຸດທ້າຍສຳລັບການລາພັກ ແລະ ວຽກ HR ທຸກພະແນກ'
                    : 'This role holds final HR verification authority for Leave and all HR workflows'
                  : isLo
                  ? 'ບົດບາດນີ້ບໍ່ສາມາດອະນຸມັດວຽກ HR ຂັ້ນສຸດທ້າຍແທນ HR ໄດ້ (ລະບົບບັງຄັບສົ່ງ HR ຢັ້ງຢືນ)'
                  : 'All HR requests handled by this role still require final HR verification'}
              </p>
            </div>

            {/* Step 3: Allowed Modules Matrix */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {isLo ? '3. ໂມດູນທີ່ອະນຸຍາດໃຫ້ເຂົ້າເຖິງ' : '3. Allowed System Modules'}
                </label>
                <button
                  type="button"
                  onClick={() => setEditModules([...(ROLE_MODULE_MATRIX[editRole] || ['hub', 'portal'])])}
                  className="text-xs text-[#0755AD] dark:text-sky-400 hover:underline inline-flex items-center gap-1"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>{isLo ? 'ຄືນຄ່າຕາມບົດບາດ' : 'Reset to Role Defaults'}</span>
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/30 max-h-56 overflow-y-auto">
                {ALL_ASSIGNABLE_MODULES.map((modId) => {
                  const checked = editModules.includes(modId);
                  return (
                    <label
                      key={modId}
                      className="flex items-center gap-2 text-xs text-slate-800 dark:text-slate-200 cursor-pointer select-none py-0.5"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleEditModule(modId)}
                        className="rounded border-slate-300 text-[#0755AD] focus:ring-[#0755AD]"
                      />
                      <span className="truncate">{translateModuleId(modId, lang)}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            {/* Step 4: Scope, Sensitive Data, HR Verification & Account Sync */}
            <div className="space-y-2.5 p-3.5 rounded-lg border border-slate-200 dark:border-slate-700">
              <label className="flex items-start gap-2.5 text-xs text-slate-800 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editDeptScopeAll}
                  onChange={(e) => setEditDeptScopeAll(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-[#0755AD] focus:ring-[#0755AD]"
                />
                <span>
                  <span className="font-semibold block">
                    {isLo ? 'ຂອບເຂດທຸກພະແນກ (Cross-Department Scope)' : 'All-Department Scope'}
                  </span>
                  <span className="text-slate-500 dark:text-slate-400">
                    {isLo
                      ? `ຖ້າບໍ່ເລືອກ ຈະຈຳກັດສະເພາະພະແນກ ${formatDepartmentCode(editingRow.employee.departmentId)}`
                      : `When unchecked, restricted strictly to ${formatDepartmentCode(editingRow.employee.departmentId)}`}
                  </span>
                </span>
              </label>

              <label className="flex items-start gap-2.5 text-xs text-slate-800 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editCanViewSensitive}
                  onChange={(e) => setEditCanViewSensitive(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-[#0755AD] focus:ring-[#0755AD]"
                />
                <span>
                  <span className="font-semibold block">
                    {isLo ? 'ສິດເບິ່ງຂໍ້ມູນເງິນເດືອນ / ຂໍ້ມູນລະອຽດອ່ອນ' : 'View Sensitive Payroll / HR Data'}
                  </span>
                </span>
              </label>

              {canVerifyHr && (
                <label className="flex items-start gap-2.5 text-xs text-slate-800 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editHrVerified}
                    onChange={(e) => setEditHrVerified(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-[#0755AD] focus:ring-[#0755AD]"
                  />
                  <span>
                    <span className="font-semibold block">
                      {isLo ? 'ບັນທຶກການຢັ້ງຢືນໂດຍຝ່າຍ HR (HR Verified)' : 'Mark as HR Verified'}
                    </span>
                  </span>
                </label>
              )}

              {editingRow.linkedUser && isSuperAdmin && (
                <label className="flex items-start gap-2.5 text-xs text-slate-800 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editSyncAccount}
                    onChange={(e) => setEditSyncAccount(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-[#0755AD] focus:ring-[#0755AD]"
                  />
                  <span>
                    <span className="font-semibold block">
                      {isLo
                        ? 'ຊິ້ງສິດເຂົ້າບັນຊີຜູ້ໃຊ້ Firebase ທັນທີ'
                        : 'Sync immediately to active Firebase user account'}
                    </span>
                  </span>
                </label>
              )}
            </div>

            {/* Notes */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {isLo ? 'ໝາຍເຫດການກຳນົດສິດ (ທາງເລືອກ)' : 'Assignment Notes (Optional)'}
              </label>
              <textarea
                rows={2}
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                maxLength={500}
                placeholder={isLo ? 'ລະບຸເຫດຜົນ ຫຼື ຂໍ້ຕົກລົງແຕ່ງຕັ້ງ...' : 'Reason or authorization note...'}
                className="w-full rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-950 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#2196D3]/30 focus:border-[#0755AD]"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
              <Button type="button" variant="outline" onClick={() => setEditingRow(null)}>
                {isLo ? 'ຍົກເລີກ' : 'Cancel'}
              </Button>
              <Button type="submit" disabled={savingRow}>
                {savingRow && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{isLo ? 'ບັນທຶກການກຳນົດສິດ' : 'Save Permissions'}</span>
              </Button>
            </div>
          </form>
        )}
      </Drawer>

      {/* BATCH AUTO-ASSIGN CONFIRMATION DIALOG */}
      <ConfirmationDialog
        open={autoAssignConfirmOpen}
        onCancel={() => setAutoAssignConfirmOpen(false)}
        onConfirm={handleAutoAssignAllByPosition}
        title={
          isLo
            ? 'ກຳນົດສິດອັດຕະໂນມັດຕາມຕຳແໜ່ງໃຫ້ຄົບທຸກຄົນ?'
            : 'Auto-Assign Permissions for All Registry Employees?'
        }
        message={
          isLo
            ? `ລະບົບຈະອ້າງອີງພະນັກງານທັງໝົດ ${allRows.length} ຄົນຈາກທະບຽນພະນັກງານ ເພື່ອແຍກສິດ User (${coverage.userCount} ຄົນ) ແລະ Admin (${coverage.adminCount} ຄົນ) ຕາມຕຳແໜ່ງງານ ພ້ອມເປີດໃຊ້ເງື່ອນໄຂ HR ຢັ້ງຢືນສຳລັບວຽກ HR ທັງໝົດ. ລາຍການທີ່ທ່ານແກ້ໄຂດ້ວຍຕົນເອງຈະຖືກຮັກສາໄວ້.`
            : `This will classify all ${allRows.length} employees from the Employee Registry into User (${coverage.userCount}) and Admin (${coverage.adminCount}) tiers by position, while preserving manual overrides and enforcing HR verification for HR workflows.`
        }
        confirmLabel={isLo ? 'ຢືນຢັນກຳນົດສິດທັງໝົດ' : 'Confirm Auto-Assign'}
      />
    </div>
  );
};
