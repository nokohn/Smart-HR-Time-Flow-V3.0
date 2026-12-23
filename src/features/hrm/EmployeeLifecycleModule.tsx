import React from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowRightLeft, Banknote, Briefcase, Calendar, CheckCircle2, Clock, Download, FileSignature, FileText, Plus, ShieldCheck, Target, UserCheck, Users } from 'lucide-react';
import {
  Button,
  DataTable,
  DatePicker,
  FilterPanel,
  Input,
  KpiCard,
  Modal,
  ModuleBanner,
  MultiSelectStatusFilter,
  SearchBox,
  Select,
  StatusBadge,
  Tabs,
  type ColumnDef
} from '../../components/ui';
import { buildDynamicStatusOptions } from '../../utils/multiSelectStatusFilter';
import {
  ModuleBarChartCard,
  ModulePieChartCard,
  aggregateCounts
} from '../../components/charts/ModuleAnalyticsSection';
import { EmployeeSkillsMatrix } from '../../components/hrm/EmployeeSkillsMatrix';
import { KpiMilestoneProgressBar } from '../../components/hrm/KpiMilestoneProgressBar';
import {
  EmployeeLivePresenceBadge,
  LiveAttendanceBadge
} from '../../components/hrm/LiveAttendanceBadge';
import { resolveEmployeeLiveAttendanceStatus } from '../../utils/liveAttendanceStatus';
import { EmployeeKpiTargetModal } from './EmployeeKpiTargetModal';
import {
  buildKpiEvaluationProgressModel,
  findLinkedTargetPlanForEvaluation
} from '../../utils/kpiEvaluationProgress';
import {
  getCurrentFiscalMonth,
  isMonthlyCycleLabel,
  parseMonthlyCycleLabel,
  type KpiTargetPeriodMode
} from '../../utils/employeeKpiTargets';
import { useToast } from '../../hooks/useToast';
import {
  exportRowsToCsv,
  formatDepartmentCode,
  formatLak,
  formatVientianeDate,
  saveScopedDoc,
  updateScopedDoc,
  writeAuditLog
} from '../../services/firestoreService';
import {
  categorizeEducationLevel,
  computeAgeYears,
  formatEmployeeEducation,
  formatGenderLabel
} from '../../utils/demographics';
import {
  formatCurrencyLak,
  formatDays,
  translateDomainEnum,
  translateStatus
} from '../../utils/laoLabels';
import { getMoneyParseErrorMessage, parseWholeKipLak } from '../../utils/moneyInput';
import {
  executeBulkStatusUpdate,
  formatBulkStatusResultMessage
} from '../../utils/bulkStatusUpdate';
import type {
  AttendanceEventRecord,
  BenefitRequestRecord,
  EmployeeAppointment,
  EmployeeKpiTargetRecord,
  EmployeeRecord,
  EmployeeSkillRecord,
  EmployeeStatusHistory,
  EmployeeTransfer,
  EmploymentContract,
  EmploymentStatus,
  JobPosition,
  KpiEvaluationRecord,
  KpiWeightConfigRecord,
  LanguageCode,
  LeaveRequestRecord,
  OrganizationalUnit,
  PayrollRecordItem,
  TrainingEnrollmentRecord,
  UserProfile
} from '../../types/enterprise';

const EMPLOYMENT_STATUS_VALUES: EmploymentStatus[] = [
  'ACTIVE',
  'ON_LEAVE',
  'SUSPENDED',
  'RESIGNED',
  'RETIRED',
  'TERMINATED'
];

export const EmployeeLifecycleModule: React.FC<{
  subTab: 'employees' | 'employment-contracts' | 'transfers-appointments';
  profile: UserProfile;
  lang: LanguageCode;
  units: OrganizationalUnit[];
  positions: JobPosition[];
  employees: EmployeeRecord[];
  contracts: EmploymentContract[];
  transfers: EmployeeTransfer[];
  appointments: EmployeeAppointment[];
  statusHistory: EmployeeStatusHistory[];
  attendanceEvents: AttendanceEventRecord[];
  leaveRequests: LeaveRequestRecord[];
  payrollRecords: PayrollRecordItem[];
  kpiEvaluations: KpiEvaluationRecord[];
  kpiWeightConfigs?: KpiWeightConfigRecord[];
  employeeKpiTargets?: EmployeeKpiTargetRecord[];
  trainingEnrollments: TrainingEnrollmentRecord[];
  employeeSkills?: EmployeeSkillRecord[];
  benefitRequests: BenefitRequestRecord[];
  selectedDepartment: string;
  initialEmployeeId?: string;
  initialEmployeeCode?: string;
  focusNonce?: number;
  onOpenPersonalProfile?: (employeeId: string) => void;
}> = ({
  subTab,
  profile,
  lang,
  units,
  positions,
  employees,
  contracts,
  transfers,
  appointments,
  statusHistory,
  attendanceEvents,
  leaveRequests,
  payrollRecords,
  kpiEvaluations,
  kpiWeightConfigs = [],
  employeeKpiTargets = [],
  trainingEnrollments,
  employeeSkills = [],
  benefitRequests,
  selectedDepartment,
  initialEmployeeId,
  initialEmployeeCode,
  focusNonce,
  onOpenPersonalProfile
}) => {
  const { t } = useTranslation();
  const { pushToast } = useToast();
  const isLo = lang === 'lo';

  const employmentStatusOptions = React.useMemo(
    () => EMPLOYMENT_STATUS_VALUES.map((value) => ({ value, label: translateStatus(value, lang) })),
    [lang]
  );

  const canManageHr = ['SUPER_ADMIN', 'HR_ADMIN', 'DEPARTMENT_ADMIN'].includes(profile.roleTemplate);
  const canApproveHr = ['SUPER_ADMIN', 'HR_ADMIN'].includes(profile.roleTemplate);

  const [search, setSearch] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState<string[]>([]);
  const [genderFilter, setGenderFilter] = React.useState('ALL');
  const [empModalOpen, setEmpModalOpen] = React.useState(false);
  const [editingEmp, setEditingEmp] = React.useState<EmployeeRecord | null>(null);
  const [detailEmp, setDetailEmp] = React.useState<EmployeeRecord | null>(null);
  const [detailTab, setDetailTab] = React.useState('overview');
  const [kpiTargetModalOpen, setKpiTargetModalOpen] = React.useState(false);
  const [editingKpiTarget, setEditingKpiTarget] = React.useState<EmployeeKpiTargetRecord | null>(null);
  const [kpiTargetModalPeriodMode, setKpiTargetModalPeriodMode] = React.useState<KpiTargetPeriodMode>('MONTHLY');
  const [kpiTargetModalYear, setKpiTargetModalYear] = React.useState<number | undefined>(undefined);
  const [kpiTargetModalMonth, setKpiTargetModalMonth] = React.useState<number | undefined>(undefined);

  const openDetailKpiTargetModal = (existingPlan?: EmployeeKpiTargetRecord | null) => {
    if (existingPlan) {
      const parsed = parseMonthlyCycleLabel(existingPlan.cycleLabel);
      setEditingKpiTarget(existingPlan);
      setKpiTargetModalPeriodMode(parsed ? 'MONTHLY' : 'QUARTERLY');
      setKpiTargetModalYear(existingPlan.fiscalYear);
      setKpiTargetModalMonth(parsed?.month);
      setKpiTargetModalOpen(true);
      return;
    }
    const cur = getCurrentFiscalMonth();
    setEditingKpiTarget(null);
    setKpiTargetModalPeriodMode('MONTHLY');
    setKpiTargetModalYear(cur.fiscalYear);
    setKpiTargetModalMonth(cur.month);
    setKpiTargetModalOpen(true);
  };

  const lastHandledFocusRef = React.useRef<string>('');
  React.useEffect(() => {
    if (subTab !== 'employees') return;
    if (!initialEmployeeId && !initialEmployeeCode) return;
    const focusKey = `${focusNonce ?? 0}:${initialEmployeeId || ''}:${initialEmployeeCode || ''}`;
    if (lastHandledFocusRef.current === focusKey) return;

    const codeLower = (initialEmployeeCode || '').trim().toLowerCase();
    const matched =
      (initialEmployeeId ? employees.find((e) => e.id === initialEmployeeId) : undefined) ||
      (codeLower
        ? employees.find((e) => (e.employeeCode || '').trim().toLowerCase() === codeLower)
        : undefined) ||
      null;

    if (matched) {
      lastHandledFocusRef.current = focusKey;
      setDetailEmp(matched);
      setDetailTab('overview');
    } else if (initialEmployeeCode) {
      lastHandledFocusRef.current = focusKey;
      setSearch(initialEmployeeCode);
    }
  }, [subTab, initialEmployeeId, initialEmployeeCode, focusNonce, employees]);

  // Employee Form
  const [empCode, setEmpCode] = React.useState('');
  const [fullNameLo, setFullNameLo] = React.useState('');
  const [fullNameEn, setFullNameEn] = React.useState('');
  const [gender, setGender] = React.useState<'MALE' | 'FEMALE' | 'OTHER' | ''>('');
  const [birthDate, setBirthDate] = React.useState('');
  const [educationLevel, setEducationLevel] = React.useState('');
  const [generalEducation, setGeneralEducation] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [phone, setPhone] = React.useState('');
  const [deptId, setDeptId] = React.useState(profile.departmentId || 'ADM-FIN');
  const [jobTitle, setJobTitle] = React.useState('');
  const [hireDate, setHireDate] = React.useState(new Date().toISOString().slice(0, 10));
  const [empStatus, setEmpStatus] = React.useState<EmploymentStatus>('ACTIVE');
  const [statusReason, setStatusReason] = React.useState('');

  // Contract Form
  const [contractModalOpen, setContractModalOpen] = React.useState(false);
  const [cEmployeeId, setCEmployeeId] = React.useState('');
  const [cNumber, setCNumber] = React.useState('');
  const [cType, setCType] = React.useState<EmploymentContract['contractType']>('PERMANENT');
  const [cStartDate, setCStartDate] = React.useState(new Date().toISOString().slice(0, 10));
  const [cEndDate, setCEndDate] = React.useState('');
  const [cPositionTitle, setCPositionTitle] = React.useState('');
  const [cSalaryLak, setCSalaryLak] = React.useState('0');

  // Transfer Form
  const [transferModalOpen, setTransferModalOpen] = React.useState(false);
  const [tEmpId, setTEmpId] = React.useState('');
  const [tToDept, setTToDept] = React.useState('B-PLAN');
  const [tEffectiveDate, setTEffectiveDate] = React.useState(new Date().toISOString().slice(0, 10));
  const [tReason, setTReason] = React.useState('');

  // Appointment Form
  const [apptModalOpen, setApptModalOpen] = React.useState(false);
  const [aEmpId, setAEmpId] = React.useState('');
  const [aPositionId, setAPositionId] = React.useState('');
  const [aPositionTitle, setAPositionTitle] = React.useState('');
  const [aEffectiveDate, setAEffectiveDate] = React.useState(new Date().toISOString().slice(0, 10));
  const [aDocRef, setADocRef] = React.useState('');

  const employeeStatusFilterOptions = React.useMemo(() => {
    const deptEmployees =
      selectedDepartment === 'ALL'
        ? employees
        : employees.filter((e) => e.departmentId === selectedDepartment);
    return buildDynamicStatusOptions(deptEmployees, {
      getStatus: (e) => e.employmentStatus,
      lang,
      knownStatuses: employmentStatusOptions,
      includeZeroCountKnown: true,
      selectedValues: statusFilter
    });
  }, [employees, selectedDepartment, lang, employmentStatusOptions, statusFilter]);

  const scopedEmployees = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return employees.filter((e) => {
      if (selectedDepartment !== 'ALL' && e.departmentId !== selectedDepartment) return false;
      if (statusFilter.length > 0 && !statusFilter.includes(e.employmentStatus)) return false;
      if (genderFilter !== 'ALL' && (e.gender || 'UNSPECIFIED') !== genderFilter) return false;
      if (q) {
        return (
          e.fullNameLo.toLowerCase().includes(q) ||
          (e.fullNameEn || '').toLowerCase().includes(q) ||
          e.employeeCode.toLowerCase().includes(q) ||
          (e.email || '').toLowerCase().includes(q) ||
          (e.educationLevel || '').toLowerCase().includes(q) ||
          (e.generalEducation || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [employees, selectedDepartment, statusFilter, genderFilter, search]);

  const openCreateEmployee = () => {
    setEditingEmp(null);
    setEmpCode(`LHSE-${String(employees.length + 1).padStart(4, '0')}`);
    setFullNameLo('');
    setFullNameEn('');
    setGender('');
    setBirthDate('');
    setEducationLevel('');
    setGeneralEducation('');
    setEmail('');
    setPhone('');
    setDeptId(selectedDepartment !== 'ALL' ? selectedDepartment : profile.departmentId || 'ADM-FIN');
    setJobTitle('');
    setHireDate(new Date().toISOString().slice(0, 10));
    setEmpStatus('ACTIVE');
    setStatusReason('');
    setEmpModalOpen(true);
  };

  const openEditEmployee = (emp: EmployeeRecord) => {
    setEditingEmp(emp);
    setEmpCode(emp.employeeCode);
    setFullNameLo(emp.fullNameLo);
    setFullNameEn(emp.fullNameEn || '');
    setGender(emp.gender || '');
    setBirthDate(emp.birthDate || '');
    setEducationLevel(emp.educationLevel || '');
    setGeneralEducation(emp.generalEducation || '');
    setEmail(emp.email || '');
    setPhone(emp.phone || '');
    setDeptId(emp.departmentId);
    setJobTitle(emp.jobPositionTitle || '');
    setHireDate(emp.hireDate || new Date().toISOString().slice(0, 10));
    setEmpStatus(emp.employmentStatus);
    setStatusReason('');
    setEmpModalOpen(true);
  };

  const handleSaveEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageHr) return;
    if (!empCode.trim() || !fullNameLo.trim()) {
      pushToast('error', isLo ? 'ກະລຸນາປ້ອນລະຫັດພະນັກງານ ແລະ ຊື່ພາສາລາວ' : 'Employee code and Lao name are required');
      return;
    }

    const now = new Date().toISOString();
    const unit = units.find((u) => u.departmentId === deptId);
    const unitType = unit?.unitType || 'DEPARTMENT';
    const computedAge = computeAgeYears(birthDate.trim(), editingEmp?.ageYears);

    try {
      if (editingEmp) {
        const statusChanged = editingEmp.employmentStatus !== empStatus;
        await updateScopedDoc('employees', editingEmp.id, {
          employeeCode: empCode.trim(),
          fullNameLo: fullNameLo.trim(),
          fullNameEn: fullNameEn.trim(),
          gender,
          birthDate: birthDate.trim(),
          ...(computedAge !== null ? { ageYears: computedAge } : {}),
          educationLevel: educationLevel.trim(),
          generalEducation: generalEducation.trim(),
          email: email.trim(),
          phone: phone.trim(),
          departmentId: deptId,
          unitType,
          jobPositionTitle: jobTitle.trim(),
          hireDate,
          employmentStatus: empStatus,
          updatedAt: now,
          updatedBy: profile.uid,
          version: (editingEmp.version || 1) + 1
        });
        if (statusChanged) {
          const histId = `esh-${Date.now()}`;
          await saveScopedDoc('employee_status_history', histId, {
            id: histId,
            organizationId: 'LHSE',
            departmentId: deptId,
            employeeId: editingEmp.id,
            eventType: 'STATUS_CHANGE',
            previousValue: editingEmp.employmentStatus,
            newValue: empStatus,
            effectiveDate: now.slice(0, 10),
            reason: statusReason.trim() || 'HR status update',
            createdAt: now,
            createdBy: profile.uid
          });
        }
        await writeAuditLog(profile, 'EMPLOYEE_UPDATED', 'EMPLOYEE', editingEmp.id, 'SUCCESS', `Updated ${empCode}`, deptId);
        pushToast('success', isLo ? 'ອັບເດດຂໍ້ມູນພະນັກງານສຳເລັດແລ້ວ' : 'Employee record updated');
      } else {
        const id = `emp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const payload: EmployeeRecord = {
          id,
          employeeCode: empCode.trim(),
          organizationId: 'LHSE',
          departmentId: deptId,
          unitType,
          fullNameLo: fullNameLo.trim(),
          fullNameEn: fullNameEn.trim(),
          gender,
          birthDate: birthDate.trim(),
          ...(computedAge !== null ? { ageYears: computedAge } : {}),
          educationLevel: educationLevel.trim(),
          generalEducation: generalEducation.trim(),
          email: email.trim(),
          phone: phone.trim(),
          jobPositionTitle: jobTitle.trim(),
          hireDate,
          employmentStatus: empStatus,
          accountStatus: email.trim() ? 'ACCOUNT_PENDING' : 'ACCOUNT_PENDING',
          status: 'ACTIVE',
          createdAt: now,
          updatedAt: now,
          createdBy: profile.uid,
          updatedBy: profile.uid,
          version: 1
        };
        await saveScopedDoc('employees', id, payload as unknown as Record<string, unknown>);
        const histId = `esh-${Date.now()}`;
        await saveScopedDoc('employee_status_history', histId, {
          id: histId,
          organizationId: 'LHSE',
          departmentId: deptId,
          employeeId: id,
          eventType: 'INITIAL_HIRE',
          newValue: empStatus,
          effectiveDate: hireDate,
          reason: 'Initial employee registration',
          createdAt: now,
          createdBy: profile.uid
        });
        await writeAuditLog(profile, 'EMPLOYEE_CREATED', 'EMPLOYEE', id, 'SUCCESS', `Created ${empCode}`, deptId);
        pushToast('success', isLo ? 'ເພີ່ມພະນັກງານໃໝ່ໃນທະບຽນສຳເລັດແລ້ວ' : 'Employee created in registry');
      }
      setEmpModalOpen(false);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : isLo ? 'ບັນທຶກຂໍ້ມູນພະນັກງານບໍ່ສຳເລັດ' : 'Failed to save employee');
    }
  };

  const handleSaveContract = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageHr || !cEmployeeId || !cNumber.trim()) {
      pushToast('error', isLo ? 'ກະລຸນາເລືອກພະນັກງານ ແລະ ປ້ອນເລກທີສັນຍາ' : 'Employee and contract number required');
      return;
    }
    const targetEmp = employees.find((emp) => emp.id === cEmployeeId);
    if (!targetEmp) return;
    const salaryRes = parseWholeKipLak(cSalaryLak, { requirePositive: true });
    if (!salaryRes.ok || salaryRes.value === null) {
      pushToast('error', getMoneyParseErrorMessage(salaryRes.errorCode, isLo ? 'ເງິນເດືອນພື້ນຖານ (ກີບ)' : 'Base Salary (LAK)', lang));
      return;
    }
    const now = new Date().toISOString();
    const id = `ec-${Date.now()}`;
    const salaryNum = salaryRes.value;
    await saveScopedDoc('employment_contracts', id, {
      id,
      organizationId: 'LHSE',
      departmentId: targetEmp.departmentId,
      employeeId: targetEmp.id,
      contractNumber: cNumber.trim(),
      contractType: cType,
      startDate: cStartDate,
      endDate: cEndDate || '',
      positionTitle: cPositionTitle.trim() || targetEmp.jobPositionTitle || 'Staff',
      baseSalaryLak: salaryNum,
      status: 'ACTIVE',
      createdAt: now,
      updatedAt: now,
      createdBy: profile.uid,
      version: 1
    });
    await writeAuditLog(profile, 'EMPLOYMENT_CONTRACT_CREATED', 'EMPLOYMENT_CONTRACT', id, 'SUCCESS', cNumber.trim(), targetEmp.departmentId);
    pushToast('success', isLo ? 'ບັນທຶກສັນຍາຈ້າງງານສຳເລັດແລ້ວ' : 'Employment contract saved');
    setContractModalOpen(false);
  };

  const handleCreateTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tEmpId || !tToDept) return;
    const emp = employees.find((x) => x.id === tEmpId);
    if (!emp) return;
    if (emp.departmentId === tToDept) {
      pushToast('error', isLo ? 'ພະແນກປາຍທາງຕ້ອງແຕກຕ່າງຈາກພະແນກປັດຈຸບັນ' : 'Target department must differ from current department');
      return;
    }
    const now = new Date().toISOString();
    const id = `trf-${Date.now()}`;
    await saveScopedDoc('employee_transfers', id, {
      id,
      organizationId: 'LHSE',
      departmentId: emp.departmentId,
      employeeId: emp.id,
      fromDepartmentId: emp.departmentId,
      toDepartmentId: tToDept,
      effectiveDate: tEffectiveDate,
      reason: tReason.trim() || 'Inter-department transfer',
      status: 'SUBMITTED',
      createdAt: now,
      createdBy: profile.uid,
      version: 1
    });
    await writeAuditLog(profile, 'TRANSFER_SUBMITTED', 'EMPLOYEE_TRANSFER', id, 'SUCCESS', `${emp.departmentId} -> ${tToDept}`, emp.departmentId);
    pushToast('success', isLo ? 'ສົ່ງຄຳຮ້ອງຍົກຍ້າຍເພື່ອກວດສອບຫຼາຍຂັ້ນຕອນແລ້ວ' : 'Transfer submitted for multi-stage review');
    setTransferModalOpen(false);
  };

  const handleAdvanceTransfer = async (tr: EmployeeTransfer, nextStatus: EmployeeTransfer['status']) => {
    const now = new Date().toISOString();
    await updateScopedDoc('employee_transfers', tr.id, {
      status: nextStatus,
      approvedBy: nextStatus === 'APPROVED' || nextStatus === 'COMPLETED' ? profile.uid : tr.approvedBy || '',
      updatedAt: now,
      version: (tr.version || 1) + 1
    });
    if (nextStatus === 'COMPLETED') {
      const emp = employees.find((e) => e.id === tr.employeeId);
      if (emp) {
        const unit = units.find((u) => u.departmentId === tr.toDepartmentId);
        await updateScopedDoc('employees', emp.id, {
          departmentId: tr.toDepartmentId,
          unitType: unit?.unitType || 'DEPARTMENT',
          updatedAt: now,
          updatedBy: profile.uid,
          version: (emp.version || 1) + 1
        });
        const histId = `esh-${Date.now()}`;
        await saveScopedDoc('employee_status_history', histId, {
          id: histId,
          organizationId: 'LHSE',
          departmentId: tr.toDepartmentId,
          employeeId: emp.id,
          eventType: 'TRANSFER_APPLIED',
          previousValue: tr.fromDepartmentId,
          newValue: tr.toDepartmentId,
          effectiveDate: tr.effectiveDate,
          reason: tr.reason,
          createdAt: now,
          createdBy: profile.uid
        });
      }
    }
    await writeAuditLog(profile, 'TRANSFER_TRANSITION', 'EMPLOYEE_TRANSFER', tr.id, 'SUCCESS', nextStatus, tr.departmentId);
    pushToast('success', isLo ? `ອັບເດດສະຖານະການຍົກຍ້າຍເປັນ: ${translateStatus(nextStatus, lang)}` : `Transfer moved to ${nextStatus}`);
  };

  const handleCreateAppointment = async (e: React.FormEvent) => {
    e.preventDefault();
    const emp = employees.find((x) => x.id === aEmpId);
    if (!emp || !aPositionTitle.trim()) return;
    const now = new Date().toISOString();
    const id = `apt-${Date.now()}`;
    await saveScopedDoc('employee_appointments', id, {
      id,
      organizationId: 'LHSE',
      departmentId: emp.departmentId,
      employeeId: emp.id,
      targetPositionId: aPositionId,
      targetPositionTitle: aPositionTitle.trim(),
      effectiveDate: aEffectiveDate,
      documentRef: aDocRef.trim(),
      status: 'SUBMITTED',
      createdAt: now,
      createdBy: profile.uid,
      version: 1
    });
    await writeAuditLog(profile, 'APPOINTMENT_SUBMITTED', 'EMPLOYEE_APPOINTMENT', id, 'SUCCESS', aPositionTitle.trim(), emp.departmentId);
    pushToast('success', isLo ? 'ສົ່ງຄຳຮ້ອງແຕ່ງຕັ້ງຕຳແໜ່ງໃຫ້ຝ່າຍບຸກຄະລາກອນກວດສອບແລ້ວ' : 'Appointment submitted for HR review (admin roles are never auto-granted)');
    setApptModalOpen(false);
  };

  const handleAdvanceAppointment = async (apt: EmployeeAppointment, nextStatus: EmployeeAppointment['status']) => {
    const now = new Date().toISOString();
    await updateScopedDoc('employee_appointments', apt.id, {
      status: nextStatus,
      approvedBy: nextStatus === 'COMPLETED' ? profile.uid : apt.approvedBy || '',
      updatedAt: now,
      version: (apt.version || 1) + 1
    });
    if (nextStatus === 'COMPLETED') {
      const emp = employees.find((e) => e.id === apt.employeeId);
      if (emp) {
        await updateScopedDoc('employees', emp.id, {
          jobPositionTitle: apt.targetPositionTitle,
          positionId: apt.targetPositionId || emp.positionId || '',
          updatedAt: now,
          updatedBy: profile.uid,
          version: (emp.version || 1) + 1
        });
        const histId = `esh-${Date.now()}`;
        await saveScopedDoc('employee_status_history', histId, {
          id: histId,
          organizationId: 'LHSE',
          departmentId: emp.departmentId,
          employeeId: emp.id,
          eventType: 'APPOINTMENT_APPLIED',
          previousValue: emp.jobPositionTitle || '—',
          newValue: apt.targetPositionTitle,
          effectiveDate: apt.effectiveDate,
          reason: apt.documentRef || 'Position appointment',
          createdAt: now,
          createdBy: profile.uid
        });
      }
    }
    await writeAuditLog(profile, 'APPOINTMENT_TRANSITION', 'EMPLOYEE_APPOINTMENT', apt.id, 'SUCCESS', nextStatus, apt.departmentId);
    pushToast('success', isLo ? `ອັບເດດສະຖານະການແຕ່ງຕັ້ງເປັນ: ${translateStatus(nextStatus, lang)}` : `Appointment moved to ${nextStatus}`);
  };

  const empColumns: Array<ColumnDef<EmployeeRecord>> = [
    { key: 'code', header: isLo ? 'ລະຫັດ' : 'Code', sortValue: (r) => r.employeeCode, render: (r) => <span className="font-mono-tabular font-semibold whitespace-nowrap">{r.employeeCode}</span> },
    {
      key: 'name',
      header: isLo ? 'ຊື່ ແລະ ນາມສະກຸນ' : 'Full Name',
      sortValue: (r) => r.fullNameLo,
      render: (r) => (
        <div>
          <div className="font-medium">{r.fullNameLo}</div>
          {r.fullNameEn && <div className="text-xs text-slate-700 dark:text-slate-300">{r.fullNameEn}</div>}
        </div>
      )
    },
    {
      key: 'gender',
      header: isLo ? 'ເພດ' : 'Gender',
      sortValue: (r) => r.gender || '',
      render: (r) => <span className="whitespace-nowrap">{formatGenderLabel(r.gender, lang)}</span>
    },
    {
      key: 'age',
      header: isLo ? 'ອາຍຸ' : 'Age',
      align: 'right',
      sortValue: (r) => computeAgeYears(r.birthDate, r.ageYears) ?? -1,
      render: (r) => {
        const age = computeAgeYears(r.birthDate, r.ageYears);
        return <span className="font-mono-tabular">{age !== null ? age : '—'}</span>;
      }
    },
    {
      key: 'education',
      header: isLo ? 'ການສຶກສາ' : 'Education',
      sortValue: (r) => categorizeEducationLevel(r.educationLevel, r.generalEducation, lang),
      render: (r) => <span>{formatEmployeeEducation(r.educationLevel, r.generalEducation)}</span>
    },
    { key: 'dept', header: t('common.department'), sortValue: (r) => formatDepartmentCode(r.departmentId), render: (r) => <span className="font-mono-tabular whitespace-nowrap">{formatDepartmentCode(r.departmentId)}</span> },
    { key: 'pos', header: isLo ? 'ຕຳແໜ່ງ' : 'Position', render: (r) => r.jobPositionTitle || '—' },
    { key: 'email', header: isLo ? 'ອີເມວ' : 'Email', render: (r) => r.email || '—' },
    { key: 'status', header: t('common.status'), render: (r) => <StatusBadge status={r.employmentStatus} /> },
    { key: 'acc', header: isLo ? 'ບັນຊີລະບົບ' : 'Account', render: (r) => <StatusBadge status={r.accountStatus} /> },
    {
      key: 'actions',
      header: t('common.actions'),
      render: (r) => (
        <div className="flex items-center gap-1.5 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
          <Button size="sm" variant="ghost" onClick={() => setDetailEmp(r)}>
            {t('common.view')}
          </Button>
          {onOpenPersonalProfile && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => onOpenPersonalProfile(r.id)}
              title={isLo ? 'ເປີດຟອມຂໍ້ມູນສ່ວນຕົວພະນັກງານ (A4)' : 'Open Employee Personal Profile (A4)'}
            >
              <FileText className="w-3.5 h-3.5 text-[#0755AD] dark:text-sky-400" />
              <span>{isLo ? 'ຂໍ້ມູນສ່ວນຕົວ' : 'Personal A4'}</span>
            </Button>
          )}
          {canManageHr && (
            <Button size="sm" variant="outline" onClick={() => openEditEmployee(r)}>
              {t('common.edit')}
            </Button>
          )}
        </div>
      )
    }
  ];

  const contractColumns: Array<ColumnDef<EmploymentContract>> = [
    { key: 'num', header: isLo ? 'ເລກທີສັນຍາ' : 'Contract No', sortValue: (r) => r.contractNumber, render: (r) => <span className="font-mono-tabular font-semibold">{r.contractNumber}</span> },
    {
      key: 'emp',
      header: isLo ? 'ພະນັກງານ' : 'Employee',
      render: (r) => employees.find((e) => e.id === r.employeeId)?.fullNameLo || r.employeeId
    },
    { key: 'dept', header: t('common.department'), render: (r) => formatDepartmentCode(r.departmentId) },
    { key: 'type', header: isLo ? 'ປະເພດສັນຍາ' : 'Type', render: (r) => translateDomainEnum(r.contractType, lang) },
    {
      key: 'salary',
      header: isLo ? 'ເງິນເດືອນພື້ນຖານ (ກີບ)' : 'Base Salary (LAK)',
      align: 'right',
      render: (r) => (profile.canViewSensitive ? formatCurrencyLak(r.baseSalaryLak, lang) : t('common.unauthorizedField'))
    },
    {
      key: 'dates',
      header: isLo ? 'ໄລຍະເວລາ' : 'Term',
      render: (r) => `${formatVientianeDate(r.startDate)} — ${r.endDate ? formatVientianeDate(r.endDate) : isLo ? 'ບໍ່ມີກຳນົດ' : 'Open'}`
    },
    { key: 'status', header: t('common.status'), render: (r) => <StatusBadge status={r.status} /> }
  ];

  const transferColumns: Array<ColumnDef<EmployeeTransfer>> = [
    { key: 'emp', header: isLo ? 'ພະນັກງານ' : 'Employee', render: (r) => employees.find((e) => e.id === r.employeeId)?.fullNameLo || r.employeeId },
    { key: 'route', header: isLo ? 'ຈາກພະແນກ → ໄປພະແນກ' : 'From -> To', render: (r) => <span className="font-mono-tabular">{r.fromDepartmentId} → {r.toDepartmentId}</span> },
    { key: 'eff', header: isLo ? 'ວັນທີມີຜົນ' : 'Effective Date', render: (r) => formatVientianeDate(r.effectiveDate) },
    { key: 'status', header: t('common.status'), render: (r) => <StatusBadge status={r.status} /> },
    {
      key: 'actions',
      header: t('common.actions'),
      render: (r) =>
        canApproveHr && r.status !== 'COMPLETED' && r.status !== 'REJECTED' ? (
          <div className="flex gap-1.5">
            {r.status === 'SUBMITTED' && (
              <Button size="sm" variant="outline" onClick={() => handleAdvanceTransfer(r, 'HR_REVIEW')}>
                {isLo ? 'ກວດສອບໂດຍ HR' : 'HR Review'}
              </Button>
            )}
            {(r.status === 'HR_REVIEW' || r.status === 'TO_DEPT_REVIEW' || r.status === 'FROM_DEPT_REVIEW') && (
              <Button size="sm" onClick={() => handleAdvanceTransfer(r, 'COMPLETED')}>
                {isLo ? 'ອະນຸມັດ ແລະ ນຳໃຊ້' : 'Approve & Apply'}
              </Button>
            )}
            <Button size="sm" variant="ghost" onClick={() => handleAdvanceTransfer(r, 'REJECTED')}>
              {t('common.reject')}
            </Button>
          </div>
        ) : (
          '—'
        )
    }
  ];

  const appointmentColumns: Array<ColumnDef<EmployeeAppointment>> = [
    { key: 'emp', header: isLo ? 'ພະນັກງານ' : 'Employee', render: (r) => employees.find((e) => e.id === r.employeeId)?.fullNameLo || r.employeeId },
    { key: 'pos', header: isLo ? 'ຕຳແໜ່ງປາຍທາງ' : 'Target Position', render: (r) => r.targetPositionTitle },
    { key: 'ref', header: isLo ? 'ເລກທີຂໍ້ຕົກລົງ' : 'Decision Ref', render: (r) => r.documentRef || '—' },
    { key: 'eff', header: isLo ? 'ວັນທີມີຜົນ' : 'Effective Date', render: (r) => formatVientianeDate(r.effectiveDate) },
    { key: 'status', header: t('common.status'), render: (r) => <StatusBadge status={r.status} /> },
    {
      key: 'actions',
      header: t('common.actions'),
      render: (r) =>
        canApproveHr && r.status === 'SUBMITTED' ? (
          <div className="flex gap-1.5">
            <Button size="sm" onClick={() => handleAdvanceAppointment(r, 'COMPLETED')}>
              {isLo ? 'ອະນຸມັດ ແລະ ແຕ່ງຕັ້ງ' : 'Approve & Appoint'}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => handleAdvanceAppointment(r, 'REJECTED')}>
              {t('common.reject')}
            </Button>
          </div>
        ) : (
          '—'
        )
    }
  ];

  return (
    <div className="space-y-6">
      {subTab === 'employees' && (
        <>
          <ModuleBanner
            tone="blue"
            icon={<Users className="w-5 h-5" />}
            title={t('hrmSub.employees')}
            subtitle={
              lang === 'lo'
                ? 'ຂໍ້ມູນແມ່ນຈຳກັດຕາມຂອບເຂດພະແນກ ແລະ ສິດບຸກຄົນ'
                : 'Strictly scoped by RBAC and Department Data Isolation'
            }
            rightContent={
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="bg-white/90 dark:bg-slate-900"
                  onClick={() =>
                    exportRowsToCsv(
                      'lhse-employees.csv',
                      ['Code', 'FullNameLo', 'FullNameEn', 'Gender', 'BirthDate', 'Age', 'EducationLevel', 'GeneralEducation', 'Department', 'Position', 'Email', 'EmploymentStatus'],
                      scopedEmployees.map((e) => [
                        e.employeeCode,
                        e.fullNameLo,
                        e.fullNameEn || '',
                        formatGenderLabel(e.gender, lang),
                        e.birthDate || '',
                        computeAgeYears(e.birthDate, e.ageYears) ?? '',
                        e.educationLevel || '',
                        e.generalEducation || '',
                        e.departmentId,
                        e.jobPositionTitle || '',
                        e.email || '',
                        e.employmentStatus
                      ])
                    )
                  }
                >
                  <Download className="w-4 h-4" />
                  {t('common.exportCsv')}
                </Button>
                {canManageHr && (
                  <Button size="sm" onClick={openCreateEmployee}>
                    <Plus className="w-4 h-4" />
                    {t('common.create')}
                  </Button>
                )}
              </div>
            }
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard title={lang === 'lo' ? 'ພະນັກງານໃນຂອບເຂດ' : 'Scoped Employees'} value={scopedEmployees.length} tone="primary" icon={<Users className="w-4 h-4" />} />
            <KpiCard title={lang === 'lo' ? 'ຊາຍ / ຍິງ (ຈາກຖານຂໍ້ມູນຈິງ)' : 'Male / Female (Live DB)'} value={`${scopedEmployees.filter((e) => e.gender === 'MALE').length} / ${scopedEmployees.filter((e) => e.gender === 'FEMALE').length}`} tone="success" icon={<UserCheck className="w-4 h-4" />} />
            <KpiCard
              title={lang === 'lo' ? 'ອາຍຸສະເລ່ຍ (ຈາກຖານຂໍ້ມູນຈິງ)' : 'Average Age (Live DB)'}
              value={(() => {
                const ages = scopedEmployees
                  .map((e) => computeAgeYears(e.birthDate, e.ageYears))
                  .filter((a): a is number => a !== null);
                if (ages.length === 0) return '—';
                const avg = Math.round((ages.reduce((s, a) => s + a, 0) / ages.length) * 10) / 10;
                return lang === 'lo' ? `${avg} ປີ` : `${avg} yrs`;
              })()}
              tone="teal"
              icon={<Clock className="w-4 h-4" />}
            />
            <KpiCard title={isLo ? 'ລໍຖ້າເຊື່ອມບັນຊີຜູ້ໃຊ້' : 'Account Pending'} value={scopedEmployees.filter((e) => e.accountStatus !== 'ACTIVE').length} tone="warning" icon={<ShieldCheck className="w-4 h-4" />} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <ModuleBarChartCard
              title={isLo ? 'ພະນັກງານຕາມພະແນກ' : 'Employees by Department'}
              subtitle={isLo ? 'ຕາມຂອບເຂດທີ່ເລືອກ' : 'Filtered live DB'}
              data={aggregateCounts(scopedEmployees, (e) => formatDepartmentCode(e.departmentId))}
              color="#0755AD"
              accent="blue"
            />
            <ModulePieChartCard
              title={isLo ? 'ສັດສ່ວນເພດ (ຈາກຖານຂໍ້ມູນຈິງ)' : 'Gender Breakdown (Live DB)'}
              data={aggregateCounts(scopedEmployees, (e) => formatGenderLabel(e.gender, lang))}
              accent="indigo"
            />
            <ModuleBarChartCard
              title={isLo ? 'ລະດັບການສຶກສາ (ຈາກຖານຂໍ້ມູນຈິງ)' : 'Education Breakdown (Live DB)'}
              data={aggregateCounts(scopedEmployees, (e) => categorizeEducationLevel(e.educationLevel, e.generalEducation, lang))}
              color="#15966B"
              accent="emerald"
            />
          </div>

          <FilterPanel
            onReset={() => {
              setSearch('');
              setStatusFilter([]);
              setGenderFilter('ALL');
            }}
          >
            <SearchBox
              value={search}
              onChange={setSearch}
              placeholder={isLo ? 'ຄົ້ນຫາລະຫັດ, ຊື່, ອີເມວ, ການສຶກສາ...' : 'Search code, name, email, education...'}
              className="w-64"
            />
            <MultiSelectStatusFilter
              label={t('common.status')}
              options={employeeStatusFilterOptions}
              selectedValues={statusFilter}
              onChange={setStatusFilter}
              allLabel={isLo ? 'ທຸກສະຖານະ' : 'All Statuses'}
              className="min-w-[210px]"
            />
            <Select
              label={isLo ? 'ເພດ' : 'Gender'}
              value={genderFilter}
              onChange={(e) => setGenderFilter(e.target.value)}
              options={[
                { value: 'ALL', label: isLo ? 'ທຸກເພດ' : 'All Genders' },
                { value: 'MALE', label: isLo ? 'ຊາຍ' : 'Male' },
                { value: 'FEMALE', label: isLo ? 'ຍິງ' : 'Female' },
                { value: 'OTHER', label: isLo ? 'ອື່ນໆ' : 'Other' },
                { value: 'UNSPECIFIED', label: isLo ? 'ຍັງບໍ່ໄດ້ລະບຸ' : 'Unspecified' }
              ]}
            />
          </FilterPanel>

          <DataTable
            data={scopedEmployees}
            columns={empColumns}
            keyExtractor={(r) => r.id}
            hideAutoStatusFilter
            bulkStatusAction={{
              enabled: canApproveHr,
              options: employmentStatusOptions,
              getRowStatus: (r) => r.employmentStatus,
              onApplyStatus: async (selectedRows, nextStatusRaw) => {
                const nextStatus = nextStatusRaw as EmploymentStatus;
                const nowIso = new Date().toISOString();
                const result = await executeBulkStatusUpdate({
                  records: selectedRows,
                  targetStatus: nextStatus,
                  getId: (r) => r.id,
                  getCurrentStatus: (r) => r.employmentStatus,
                  updateRecord: async (emp) => {
                    await updateScopedDoc('employees', emp.id, {
                      employmentStatus: nextStatus,
                      updatedAt: nowIso,
                      updatedBy: profile.uid,
                      version: (emp.version || 1) + 1
                    });
                    const histId = `esh-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
                    await saveScopedDoc('employee_status_history', histId, {
                      id: histId,
                      organizationId: 'LHSE',
                      departmentId: emp.departmentId,
                      employeeId: emp.id,
                      eventType: 'STATUS_CHANGE',
                      previousValue: emp.employmentStatus,
                      newValue: nextStatus,
                      effectiveDate: nowIso.slice(0, 10),
                      reason: 'Bulk HR status update',
                      createdAt: nowIso,
                      createdBy: profile.uid
                    });
                  }
                });
                if (result.updatedIds.length > 0) {
                  await writeAuditLog(
                    profile,
                    `EMPLOYEE_BULK_STATUS_${nextStatus}`,
                    'EMPLOYEE',
                    result.updatedIds.slice(0, 8).join(','),
                    'SUCCESS',
                    `Bulk updated ${result.updatedIds.length} employees to ${nextStatus}`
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
            onRowClick={(r) => {
              setDetailTab('overview');
              setDetailEmp(r);
            }}
          />

          <EmployeeSkillsMatrix
            profile={profile}
            lang={lang}
            employees={scopedEmployees}
            employeeSkills={employeeSkills}
            trainingEnrollments={trainingEnrollments}
            onInspectEmployee={(emp) => {
              setDetailTab('training');
              setDetailEmp(emp);
            }}
          />
        </>
      )}

      {subTab === 'employment-contracts' && (
        <>
          <ModuleBanner
            tone="teal"
            icon={<FileSignature className="w-5 h-5" />}
            title={t('hrmSub.employment-contracts')}
            subtitle={
              profile.canViewSensitive
                ? isLo
                  ? 'ໄດ້ຮັບສິດເບິ່ງຂໍ້ມູນລະອຽດອ່ອນ: ສະແດງເງິນເດືອນພື້ນຖານ'
                  : 'VIEW_SENSITIVE active: base salaries displayed'
                : isLo
                ? 'ປິດບັງເງິນເດືອນພື້ນຖານ ຍົກເວັ້ນຜູ້ມີສິດເບິ່ງຂໍ້ມູນລະອຽດອ່ອນ'
                : 'Base salaries masked unless VIEW_SENSITIVE granted'
            }
            rightContent={
              canManageHr ? (
                <Button
                  size="sm"
                  onClick={() => {
                    setCEmployeeId(employees[0]?.id || '');
                    setCNumber(`EC-${new Date().getFullYear()}-${String(contracts.length + 1).padStart(3, '0')}`);
                    setContractModalOpen(true);
                  }}
                >
                  <Plus className="w-4 h-4" />
                  {t('common.create')}
                </Button>
              ) : undefined
            }
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard title={isLo ? 'ສັນຍາຈ້າງງານທັງໝົດ' : 'Total Contracts'} value={contracts.length} tone="primary" icon={<FileSignature className="w-4 h-4" />} />
            <KpiCard title={isLo ? 'ກຳລັງມີຜົນບັງຄັບໃຊ້' : 'Active Contracts'} value={contracts.filter((c) => c.status === 'ACTIVE').length} tone="success" icon={<CheckCircle2 className="w-4 h-4" />} />
            <KpiCard title={isLo ? 'ສັນຍາຖາວອນ' : 'Permanent'} value={contracts.filter((c) => c.contractType === 'PERMANENT').length} tone="indigo" icon={<Briefcase className="w-4 h-4" />} />
            <KpiCard
              title={isLo ? 'ຍອດເງິນເດືອນພື້ນຖານລວມ' : 'Base Salary Total'}
              value={profile.canViewSensitive ? formatCurrencyLak(contracts.reduce((s, c) => s + (c.baseSalaryLak || 0), 0), lang) : t('common.unauthorizedField')}
              tone="teal"
              icon={<Banknote className="w-4 h-4" />}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <ModulePieChartCard
              title={lang === 'lo' ? 'ສັນຍາຈ້າງຕາມປະເພດ' : 'Contracts by Type'}
              data={aggregateCounts(contracts, (c) => c.contractType)}
              accent="teal"
            />
            <ModuleBarChartCard
              title={lang === 'lo' ? 'ສັນຍາຈ້າງຕາມພະແນກ' : 'Contracts by Department'}
              data={aggregateCounts(contracts, (c) => formatDepartmentCode(c.departmentId))}
              color="#0755AD"
              accent="blue"
            />
          </div>

          <DataTable data={contracts} columns={contractColumns} keyExtractor={(r) => r.id} />
        </>
      )}

      {subTab === 'transfers-appointments' && (
        <div className="space-y-6">
          <ModuleBanner
            tone="indigo"
            icon={<ArrowRightLeft className="w-5 h-5" />}
            title={t('hrmSub.transfers-appointments')}
            subtitle={lang === 'lo' ? 'ການຍົກຍ້າຍລະຫວ່າງພະແນກ ແລະ ການແຕ່ງຕັ້ງຕຳແໜ່ງງານ' : 'Inter-department Transfers & Position Appointments'}
            rightContent={
              canManageHr ? (
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    className="bg-white/90 dark:bg-slate-900"
                    onClick={() => {
                      setTEmpId(employees[0]?.id || '');
                      setTransferModalOpen(true);
                    }}
                  >
                    <Plus className="w-4 h-4" />
                    {isLo ? 'ສ້າງຄຳຮ້ອງຍົກຍ້າຍ' : 'New Transfer'}
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => {
                      setAEmpId(employees[0]?.id || '');
                      setApptModalOpen(true);
                    }}
                  >
                    <UserCheck className="w-4 h-4" />
                    {isLo ? 'ສ້າງຄຳຮ້ອງແຕ່ງຕັ້ງ' : 'New Appointment'}
                  </Button>
                </div>
              ) : undefined
            }
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard title={isLo ? 'ຄຳຮ້ອງຍົກຍ້າຍທັງໝົດ' : 'Total Transfers'} value={transfers.length} tone="primary" icon={<ArrowRightLeft className="w-4 h-4" />} />
            <KpiCard title={isLo ? 'ຍົກຍ້າຍລໍຖ້າອະນຸມັດ' : 'Pending Transfers'} value={transfers.filter((tr) => !['COMPLETED', 'REJECTED'].includes(tr.status)).length} tone="warning" icon={<Clock className="w-4 h-4" />} />
            <KpiCard title={isLo ? 'ການແຕ່ງຕັ້ງທັງໝົດ' : 'Total Appointments'} value={appointments.length} tone="indigo" icon={<UserCheck className="w-4 h-4" />} />
            <KpiCard title={isLo ? 'ແຕ່ງຕັ້ງສຳເລັດແລ້ວ' : 'Completed Appointments'} value={appointments.filter((a) => a.status === 'COMPLETED').length} tone="success" icon={<CheckCircle2 className="w-4 h-4" />} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <ModuleBarChartCard
              title={isLo ? 'ສະຖານະການຍົກຍ້າຍພະແນກ' : 'Transfers by Status'}
              data={aggregateCounts(transfers, (tr) => tr.status)}
              color="#0755AD"
              accent="indigo"
            />
            <ModulePieChartCard
              title={isLo ? 'ສະຖານະການແຕ່ງຕັ້ງຕຳແໜ່ງ' : 'Appointments by Status'}
              data={aggregateCounts(appointments, (ap) => ap.status)}
              accent="emerald"
            />
          </div>

          <div className="space-y-2">
            <h3 className="text-sm font-semibold">{isLo ? 'ການຍົກຍ້າຍລະຫວ່າງພະແນກ' : 'Department Transfers'}</h3>
            <DataTable data={transfers} columns={transferColumns} keyExtractor={(r) => r.id} />
          </div>
          <div className="space-y-2">
            <h3 className="text-sm font-semibold">
              {isLo ? 'ການແຕ່ງຕັ້ງຕຳແໜ່ງ (ສິດຜູ້ດູແລລະບົບຍັງຄວບຄຸມໂດຍຜູ້ບໍລິຫານລະບົບ)' : 'Position Appointments (Role changes remain Admin-controlled)'}
            </h3>
            <DataTable data={appointments} columns={appointmentColumns} keyExtractor={(r) => r.id} />
          </div>
        </div>
      )}

      {/* Employee Create / Edit Modal */}
      <Modal
        open={empModalOpen}
        onClose={() => setEmpModalOpen(false)}
        title={editingEmp ? (isLo ? 'ແກ້ໄຂຂໍ້ມູນພະນັກງານ' : 'Edit Employee') : isLo ? 'ເພີ່ມພະນັກງານໃໝ່' : 'Add Employee'}
      >
        <form onSubmit={handleSaveEmployee} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input label={isLo ? 'ລະຫັດພະນັກງານ' : 'Employee Code'} value={empCode} onChange={(e) => setEmpCode(e.target.value)} required />
            <Select
              label={t('common.department')}
              value={deptId}
              onChange={(e) => setDeptId(e.target.value)}
              options={units.map((u) => ({ value: u.departmentId, label: `${u.code} · ${isLo ? u.nameLo : u.nameEn || u.nameLo}` }))}
            />
          </div>
          <Input label={isLo ? 'ຊື່ ແລະ ນາມສະກຸນ (ພາສາລາວ)' : 'Full Name (Lao)'} value={fullNameLo} onChange={(e) => setFullNameLo(e.target.value)} required />
          <Input label={isLo ? 'ຊື່ ແລະ ນາມສະກຸນ (ພາສາອັງກິດ)' : 'Full Name (English)'} value={fullNameEn} onChange={(e) => setFullNameEn(e.target.value)} />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select
              label={isLo ? 'ເພດ' : 'Gender'}
              value={gender}
              onChange={(e) => setGender(e.target.value as 'MALE' | 'FEMALE' | 'OTHER' | '')}
              options={[
                { value: '', label: isLo ? '— ຍັງບໍ່ໄດ້ລະບຸ —' : '— Unspecified —' },
                { value: 'MALE', label: isLo ? 'ຊາຍ' : 'Male' },
                { value: 'FEMALE', label: isLo ? 'ຍິງ' : 'Female' },
                { value: 'OTHER', label: isLo ? 'ອື່ນໆ' : 'Other' }
              ]}
            />
            <DatePicker
              label={`${isLo ? 'ວັນເດືອນປີເກີດ' : 'Birth Date'}${(() => {
                const a = computeAgeYears(birthDate, editingEmp?.ageYears);
                return a !== null ? ` · ${isLo ? 'ອາຍຸ' : 'Age'} ${a}` : '';
              })()}`}
              value={birthDate}
              onChange={(e) => setBirthDate(e.target.value)}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label={isLo ? 'ລະດັບການສຶກສາ / ວິຊາສະເພາະ' : 'Education / Professional Degree'}
              placeholder={isLo ? 'ຕົວຢ່າງ: ປະລິນຍາຕີ, ປະລິນຍາໂທ, ຊັ້ນສູງ...' : 'e.g. Bachelor, Master, Diploma...'}
              value={educationLevel}
              onChange={(e) => setEducationLevel(e.target.value)}
            />
            <Input
              label={isLo ? 'ສາຍສາມັນ' : 'General Education'}
              placeholder={isLo ? 'ຕົວຢ່າງ: ມ.7 / ມ.ປາຍ...' : 'e.g. High School...'}
              value={generalEducation}
              onChange={(e) => setGeneralEducation(e.target.value)}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input label={isLo ? 'ອີເມວ' : 'Email'} type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            <Input label={isLo ? 'ເບີໂທລະສັບ' : 'Phone'} value={phone} onChange={(e) => setPhone(e.target.value)} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input label={isLo ? 'ຕຳແໜ່ງງານ' : 'Job Position'} value={jobTitle} onChange={(e) => setJobTitle(e.target.value)} />
            <DatePicker label={isLo ? 'ວັນທີເຂົ້າເຮັດວຽກ' : 'Hire Date'} value={hireDate} onChange={(e) => setHireDate(e.target.value)} />
          </div>
          <Select
            label={isLo ? 'ສະຖານະການເຮັດວຽກ' : 'Employment Status'}
            value={empStatus}
            onChange={(e) => setEmpStatus(e.target.value as EmploymentStatus)}
            options={employmentStatusOptions}
          />
          {editingEmp && editingEmp.employmentStatus !== empStatus && (
            <Input label={isLo ? 'ເຫດຜົນການປ່ຽນສະຖານະ' : 'Reason for Status Change'} value={statusReason} onChange={(e) => setStatusReason(e.target.value)} required />
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setEmpModalOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit">{t('common.save')}</Button>
          </div>
        </form>
      </Modal>

      {/* Permission-Gated 13-Tab Employee Detail Modal */}
      <Modal
        open={Boolean(detailEmp)}
        onClose={() => setDetailEmp(null)}
        title={detailEmp ? `${detailEmp.employeeCode} · ${detailEmp.fullNameLo}` : ''}
        maxWidth="max-w-4xl"
      >
        {detailEmp && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                <span className="text-xs text-slate-600 dark:text-slate-300">
                  {isLo
                    ? `ຂໍ້ມູນທະບຽນພະນັກງານຫຼັກ · ${detailEmp.employeeCode}`
                    : `Employee Registry Master Record · ${detailEmp.employeeCode}`}
                </span>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                  ·
                </span>
                <EmployeeLivePresenceBadge
                  presence={resolveEmployeeLiveAttendanceStatus(detailEmp.id, attendanceEvents)}
                  lang={lang}
                />
              </div>
              {onOpenPersonalProfile && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    const targetId = detailEmp.id;
                    setDetailEmp(null);
                    onOpenPersonalProfile(targetId);
                  }}
                >
                  <FileText className="w-3.5 h-3.5 text-[#0755AD] dark:text-sky-400" />
                  <span>{isLo ? 'ເປີດຟອມຂໍ້ມູນສ່ວນຕົວ (A4)' : 'Open Personal Profile (A4)'}</span>
                </Button>
              )}
            </div>
            <Tabs
              activeId={detailTab}
              onChange={setDetailTab}
              items={[
                { id: 'overview', label: isLo ? 'ພາບລວມ' : 'Overview' },
                { id: 'org', label: isLo ? 'ໂຄງສ້າງພະແນກ' : 'Organization' },
                { id: 'contract', label: isLo ? 'ສັນຍາຈ້າງ' : 'Contracts' },
                { id: 'transfers', label: isLo ? 'ການຍົກຍ້າຍ' : 'Transfers' },
                { id: 'appointments', label: isLo ? 'ການແຕ່ງຕັ້ງ' : 'Appointments' },
                { id: 'attendance', label: isLo ? 'ການເຂົ້າ-ອອກວຽກ' : 'Attendance' },
                { id: 'leave', label: isLo ? 'ການລາພັກ' : 'Leave' },
                { id: 'payroll', label: isLo ? 'ເງິນເດືອນ' : 'Payroll' },
                { id: 'kpi', label: isLo ? 'ປະເມີນຜົນງານ' : 'KPI' },
                { id: 'training', label: isLo ? 'ຝຶກອົບຮົມ' : 'Training' },
                { id: 'welfare', label: isLo ? 'ສະຫວັດດີການ' : 'Welfare' },
                { id: 'history', label: isLo ? 'ປະຫວັດສະຖານະ' : 'Status History' }
              ]}
            />

            {detailTab === 'overview' && (
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div><span className="text-slate-700 dark:text-slate-300">{isLo ? 'ລະຫັດພະນັກງານ:' : 'Employee Code:'}</span> <strong className="font-mono-tabular">{detailEmp.employeeCode}</strong></div>
                <div><span className="text-slate-700 dark:text-slate-300">{isLo ? 'ສະຖານະ:' : 'Status:'}</span> <StatusBadge status={detailEmp.employmentStatus} /></div>
                <div><span className="text-slate-700 dark:text-slate-300">{isLo ? 'ຊື່ (ພາສາລາວ):' : 'Name (Lao):'}</span> <strong>{detailEmp.fullNameLo}</strong></div>
                <div><span className="text-slate-700 dark:text-slate-300">{isLo ? 'ຊື່ (ພາສາອັງກິດ):' : 'Name (English):'}</span> {detailEmp.fullNameEn || '—'}</div>
                <div><span className="text-slate-700 dark:text-slate-300">{isLo ? 'ເພດ:' : 'Gender:'}</span> <strong>{formatGenderLabel(detailEmp.gender, lang)}</strong></div>
                <div>
                  <span className="text-slate-700 dark:text-slate-300">{isLo ? 'ອາຍຸ:' : 'Age:'}</span>{' '}
                  <strong className="font-mono-tabular">
                    {(() => {
                      const a = computeAgeYears(detailEmp.birthDate, detailEmp.ageYears);
                      if (a === null) return '—';
                      const unit = isLo ? 'ປີ' : 'yrs';
                      return `${a} ${unit}${detailEmp.birthDate ? ` (${formatVientianeDate(detailEmp.birthDate)})` : ''}`;
                    })()}
                  </strong>
                </div>
                <div><span className="text-slate-700 dark:text-slate-300">{isLo ? 'ການສຶກສາ / ວິຊາສະເພາະ:' : 'Education / Degree:'}</span> <strong>{detailEmp.educationLevel || '—'}</strong></div>
                <div><span className="text-slate-700 dark:text-slate-300">{isLo ? 'ສາຍສາມັນ:' : 'General Education:'}</span> {detailEmp.generalEducation || '—'}</div>
                <div><span className="text-slate-700 dark:text-slate-300">{isLo ? 'ອີເມວ:' : 'Email:'}</span> {detailEmp.email || '—'}</div>
                <div><span className="text-slate-700 dark:text-slate-300">{isLo ? 'ສະຖານະບັນຊີ:' : 'Account Status:'}</span> <StatusBadge status={detailEmp.accountStatus} /></div>
              </div>
            )}

            {detailTab === 'org' && (
              <div className="text-xs space-y-2">
                <div>{isLo ? 'ລະຫັດພະແນກ:' : 'Department ID:'} <strong className="font-mono-tabular">{formatDepartmentCode(detailEmp.departmentId)}</strong></div>
                <div>{isLo ? 'ປະເພດໜ່ວຍງານ:' : 'Unit Type:'} <strong>{translateDomainEnum(detailEmp.unitType, lang)}</strong></div>
                <div>{isLo ? 'ຕຳແໜ່ງງານ:' : 'Position Title:'} <strong>{detailEmp.jobPositionTitle || '—'}</strong></div>
              </div>
            )}

            {detailTab === 'contract' && (
              <div className="text-xs space-y-2">
                {contracts.filter((c) => c.employeeId === detailEmp.id).length === 0 ? (
                  <p className="text-slate-700 dark:text-slate-300">{isLo ? 'ຍັງບໍ່ມີບັນທຶກສັນຍາຈ້າງງານ.' : 'No employment contracts recorded.'}</p>
                ) : (
                  contracts
                    .filter((c) => c.employeeId === detailEmp.id)
                    .map((c) => (
                      <div key={c.id} className="p-3 rounded border border-slate-200 dark:border-slate-800 flex justify-between">
                        <span>{c.contractNumber} ({translateDomainEnum(c.contractType, lang)})</span>
                        <span className="font-mono-tabular">
                          {profile.canViewSensitive || detailEmp.linkedUserId === profile.uid
                            ? formatCurrencyLak(c.baseSalaryLak, lang)
                            : t('common.unauthorizedField')}
                        </span>
                      </div>
                    ))
                )}
              </div>
            )}

            {detailTab === 'transfers' && (
              <div className="text-xs space-y-2">
                {transfers.filter((tr) => tr.employeeId === detailEmp.id).length === 0 ? (
                  <p className="text-slate-700 dark:text-slate-300">{t('common.noData')}</p>
                ) : (
                  transfers.filter((tr) => tr.employeeId === detailEmp.id).map((tr) => (
                    <div key={tr.id} className="p-2.5 rounded border border-slate-200 dark:border-slate-800 flex justify-between">
                      <span>{formatDepartmentCode(tr.fromDepartmentId)} → {formatDepartmentCode(tr.toDepartmentId)} ({formatVientianeDate(tr.effectiveDate)})</span>
                      <StatusBadge status={tr.status} />
                    </div>
                  ))
                )}
              </div>
            )}

            {detailTab === 'appointments' && (
              <div className="text-xs space-y-2">
                {appointments.filter((ap) => ap.employeeId === detailEmp.id).length === 0 ? (
                  <p className="text-slate-700 dark:text-slate-300">{t('common.noData')}</p>
                ) : (
                  appointments.filter((ap) => ap.employeeId === detailEmp.id).map((ap) => (
                    <div key={ap.id} className="p-2.5 rounded border border-slate-200 dark:border-slate-800 flex justify-between">
                      <span>{ap.targetPositionTitle} ({formatVientianeDate(ap.effectiveDate)})</span>
                      <StatusBadge status={ap.status} />
                    </div>
                  ))
                )}
              </div>
            )}

            {detailTab === 'attendance' && (
              <div className="text-xs space-y-1.5">
                {attendanceEvents.filter((a) => a.employeeId === detailEmp.id).length === 0 ? (
                  <p className="text-slate-700 dark:text-slate-300">{t('common.noData')}</p>
                ) : (
                  attendanceEvents.filter((a) => a.employeeId === detailEmp.id).slice(0, 10).map((a) => (
                    <div key={a.id} className="p-2 rounded border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono-tabular">{a.workDate} · {translateDomainEnum(a.eventType, lang)} ({translateDomainEnum(a.sourceMethod, lang)})</span>
                      <LiveAttendanceBadge event={a} allEvents={attendanceEvents} lang={lang} />
                    </div>
                  ))
                )}
              </div>
            )}

            {detailTab === 'leave' && (
              <div className="text-xs space-y-1.5">
                {leaveRequests.filter((l) => l.employeeId === detailEmp.id).length === 0 ? (
                  <p className="text-slate-700 dark:text-slate-300">{t('common.noData')}</p>
                ) : (
                  leaveRequests.filter((l) => l.employeeId === detailEmp.id).map((l) => (
                    <div key={l.id} className="p-2 rounded border border-slate-200 dark:border-slate-800 flex justify-between">
                      <span>{formatVientianeDate(l.startDate)} → {formatVientianeDate(l.endDate)} ({formatDays(l.daysRequested, lang)})</span>
                      <StatusBadge status={l.status} />
                    </div>
                  ))
                )}
              </div>
            )}

            {detailTab === 'payroll' && (
              <div className="text-xs space-y-2">
                {!(profile.canViewSensitive || detailEmp.linkedUserId === profile.uid) ? (
                  <div className="flex items-center gap-2 text-[#D64545] p-3 border border-red-200 rounded">
                    <ShieldCheck className="w-4 h-4" />
                    <span>{t('common.unauthorizedField')}</span>
                  </div>
                ) : (
                  payrollRecords.filter((p) => p.employeeId === detailEmp.id).map((p) => (
                    <div key={p.id} className="p-2.5 rounded border border-slate-200 dark:border-slate-800 flex justify-between">
                      <span>{p.periodCode}</span>
                      <span className="font-mono-tabular font-semibold">{formatCurrencyLak(p.netSalaryLak, lang)}</span>
                      <StatusBadge status={p.status} />
                    </div>
                  ))
                )}
              </div>
            )}

            {detailTab === 'kpi' && (
              <div className="text-xs space-y-4">
                {(() => {
                  const empTargets = employeeKpiTargets
                    .filter((kt) => kt.employeeId === detailEmp.id && kt.status !== 'ARCHIVED')
                    .sort((a, b) => b.cycleLabel.localeCompare(a.cycleLabel));
                  const empMonthlyTargets = empTargets.filter((kt) => isMonthlyCycleLabel(kt.cycleLabel));
                  const empQuarterlyTargets = empTargets.filter((kt) => !isMonthlyCycleLabel(kt.cycleLabel));
                  const empEvals = kpiEvaluations.filter((k) => k.employeeId === detailEmp.id);

                  return (
                    <>
                      {/* Monthly KPI Targets & Tracking Section */}
                      <div className="space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 font-semibold text-[#0B2447] dark:text-slate-200">
                            <Calendar className="w-3.5 h-3.5 text-[#0F766E] dark:text-emerald-400 shrink-0" />
                            <span>
                              {isLo ? 'ເປົ້າໝາຍ KPI ປະຈຳເດືອນ (ຕິດຕາມລາຍເດືອນ)' : 'Monthly KPI Targets & Tracking'}
                            </span>
                            <span className="font-mono-tabular tabular-nums text-slate-500 dark:text-slate-400 font-normal">
                              ({empMonthlyTargets.length})
                            </span>
                          </div>
                          {canManageHr && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => openDetailKpiTargetModal(null)}
                              className="whitespace-nowrap"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              {isLo ? 'ມອບໝາຍເປົ້າໝາຍເດືອນ' : 'Assign Monthly Target'}
                            </Button>
                          )}
                        </div>

                        {empMonthlyTargets.length === 0 ? (
                          <p className="text-slate-600 dark:text-slate-400">
                            {isLo
                              ? 'ຍັງບໍ່ທັນໄດ້ມອບໝາຍເປົ້າໝາຍ KPI ປະຈຳເດືອນໃຫ້ພະນັກງານນີ້.'
                              : 'No monthly KPI targets assigned yet for this employee.'}
                          </p>
                        ) : (
                          <div className="space-y-2.5">
                            {empMonthlyTargets.map((plan) => {
                              const attainment = Math.max(0, Math.min(100, Number(plan.overallAttainmentPercent) || 0));
                              const barClass =
                                attainment >= 85
                                  ? 'bg-[#15966B] dark:bg-emerald-500'
                                  : attainment >= 60
                                  ? 'bg-[#0755AD] dark:bg-sky-500'
                                  : 'bg-[#D97706] dark:bg-amber-500';
                              return (
                                <div
                                  key={plan.id}
                                  className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2 bg-white dark:bg-slate-900"
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span className="font-mono-tabular tabular-nums font-bold text-[#0F766E] dark:text-emerald-400">
                                        {plan.cycleLabel}
                                      </span>
                                      <span aria-hidden="true" className="text-slate-400">·</span>
                                      <span className="font-mono-tabular tabular-nums text-slate-600 dark:text-slate-400">
                                        {isLo ? 'ບັນລຸ:' : 'Attainment:'}{' '}
                                        <strong className="text-slate-900 dark:text-slate-100">
                                          {attainment.toFixed(1)}%
                                        </strong>
                                      </span>
                                      <span aria-hidden="true" className="text-slate-400">·</span>
                                      <span className="font-mono-tabular tabular-nums text-slate-600 dark:text-slate-400">
                                        Milestone:{' '}
                                        <strong className="text-slate-900 dark:text-slate-100">
                                          {Number(plan.milestoneProgressPercent || 0).toFixed(1)}%
                                        </strong>
                                      </span>
                                    </div>
                                    <div className="flex items-center gap-2">
                                      <StatusBadge status={plan.status} />
                                      {canManageHr && (
                                        <button
                                          type="button"
                                          onClick={() => openDetailKpiTargetModal(plan)}
                                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0755AD] dark:text-sky-400 hover:underline whitespace-nowrap"
                                        >
                                          <Target className="w-3 h-3" />
                                          {isLo ? 'ອັບເດດຄວາມຄືບໜ້າ' : 'Update Progress'}
                                        </button>
                                      )}
                                    </div>
                                  </div>

                                  <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                                    <div
                                      className={`h-full rounded-full transition-all duration-300 ${barClass}`}
                                      style={{ width: `${attainment}%` }}
                                    />
                                  </div>

                                  <div className="space-y-1 pt-0.5">
                                    {plan.targets.map((tgt) => (
                                      <div
                                        key={tgt.id}
                                        className="flex items-center justify-between text-[11px] text-slate-700 dark:text-slate-300"
                                      >
                                        <span className="truncate pr-2">
                                          {isLo ? tgt.titleLo : tgt.titleEn || tgt.titleLo}
                                        </span>
                                        <span className="font-mono-tabular tabular-nums shrink-0">
                                          {tgt.actualNumeric ?? 0} / {tgt.targetNumeric} {tgt.unit} ({tgt.weightPercent}%)
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      {empQuarterlyTargets.length > 0 && (
                        <div className="space-y-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                          <div className="font-semibold text-[#0B2447] dark:text-slate-200">
                            {isLo ? 'ເປົ້າໝາຍ KPI ເຊີງປະລິມານ & Milestone ປະຈຳໄຕມາດ' : 'Quarterly Quantitative KPI Targets & Milestones'}
                          </div>
                          {empQuarterlyTargets.map((plan) => (
                            <div key={plan.id} className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2 bg-slate-50/60 dark:bg-slate-800/30">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2">
                                  <span className="font-mono-tabular font-bold text-[#0755AD] dark:text-sky-400">
                                    {plan.cycleLabel}
                                  </span>
                                  <span className="font-mono-tabular text-slate-600 dark:text-slate-400">
                                    {isLo ? 'ບັນລຸ:' : 'Attainment:'} <strong>{plan.overallAttainmentPercent.toFixed(1)}%</strong> · Milestone: <strong>{plan.milestoneProgressPercent.toFixed(1)}%</strong>
                                  </span>
                                </div>
                                <div className="flex items-center gap-2">
                                  <StatusBadge status={plan.status} />
                                  {canManageHr && (
                                    <button
                                      type="button"
                                      onClick={() => openDetailKpiTargetModal(plan)}
                                      className="text-[11px] font-semibold text-[#0755AD] dark:text-sky-400 hover:underline whitespace-nowrap"
                                    >
                                      {isLo ? 'ອັບເດດ' : 'Update'}
                                    </button>
                                  )}
                                </div>
                              </div>
                              <div className="space-y-1">
                                {plan.targets.map((tgt) => (
                                  <div key={tgt.id} className="flex items-center justify-between text-[11px] text-slate-700 dark:text-slate-300">
                                    <span className="truncate pr-2">
                                      {isLo ? tgt.titleLo : tgt.titleEn || tgt.titleLo}
                                    </span>
                                    <span className="font-mono-tabular shrink-0">
                                      {tgt.actualNumeric ?? 0} / {tgt.targetNumeric} {tgt.unit} ({tgt.weightPercent}%)
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {empEvals.length > 0 ? (
                        <div className="space-y-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                          <div className="font-semibold text-[#0B2447] dark:text-slate-200">
                            {isLo ? 'ປະຫວັດການປະເມີນຜົນງານ' : 'KPI Evaluations'}
                          </div>
                          {empEvals.map((k) => {
                            const linkedPlan = findLinkedTargetPlanForEvaluation(k, empTargets);
                            const model = buildKpiEvaluationProgressModel({
                              evaluation: k,
                              linkedPlan,
                              lang
                            });
                            return (
                              <div
                                key={k.id}
                                className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2.5"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                                    <span className="font-mono-tabular tabular-nums font-bold text-[#0755AD] dark:text-sky-400">
                                      {k.cycleLabel}
                                    </span>
                                    <span aria-hidden="true">·</span>
                                    <span className="font-mono-tabular tabular-nums font-semibold text-slate-900 dark:text-white">
                                      {isLo ? 'ຄະແນນ:' : 'Score:'} {model.scorePercent.toFixed(1)} / 100
                                    </span>
                                    <span aria-hidden="true">·</span>
                                    <span className={`font-semibold ${model.tier.textClass}`}>
                                      {isLo ? model.tier.labelLo : model.tier.labelEn}
                                    </span>
                                  </div>
                                  <StatusBadge status={k.status} />
                                </div>
                                <KpiMilestoneProgressBar
                                  lang={lang}
                                  valuePercent={model.scorePercent}
                                  barColor={model.tier.barColor}
                                  markers={model.markers}
                                  compact
                                />
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        empTargets.length === 0 && (
                          <p className="text-slate-700 dark:text-slate-300">{t('common.noData')}</p>
                        )
                      )}
                    </>
                  );
                })()}
              </div>
            )}

            {detailTab === 'training' && (
              <div className="text-xs space-y-3">
                {employeeSkills.filter((sk) => sk.employeeId === detailEmp.id && sk.status !== 'ARCHIVED').length > 0 && (
                  <div className="space-y-1.5">
                    <div className="font-semibold text-[#0B2447] dark:text-slate-200">
                      {isLo ? 'ທັກສະ & ໃບຢັ້ງຢືນ' : 'Skills & Certifications'}
                    </div>
                    {employeeSkills
                      .filter((sk) => sk.employeeId === detailEmp.id && sk.status !== 'ARCHIVED')
                      .map((sk) => (
                        <div key={sk.id} className="p-2 rounded border border-slate-200 dark:border-slate-800 flex justify-between items-center">
                          <span>
                            <strong>{sk.skillName}</strong> · <span className="font-mono-tabular">{isLo ? `ລະດັບ ${sk.proficiencyLevel}` : `L${sk.proficiencyLevel}`}</span>
                            {sk.certificateNumber ? ` · ${sk.certificateNumber}` : ''}
                          </span>
                          <StatusBadge
                            status={sk.certified ? 'ACTIVE' : 'REGISTERED'}
                            label={
                              sk.certified
                                ? sk.expiryDate
                                  ? `${isLo ? 'ໃບຢັ້ງຢືນ' : 'Cert'} · ${formatVientianeDate(sk.expiryDate)}`
                                  : isLo
                                  ? 'ມີໃບຢັ້ງຢືນ'
                                  : 'Certified'
                                : isLo
                                ? `ລະດັບ ${sk.proficiencyLevel}`
                                : `Level ${sk.proficiencyLevel}`
                            }
                          />
                        </div>
                      ))}
                  </div>
                )}
                <div className="space-y-1.5">
                  <div className="font-semibold text-[#0B2447] dark:text-slate-200">
                    {isLo ? 'ປະຫວັດການຝຶກອົບຮົມ' : 'Training Enrollments'}
                  </div>
                  {trainingEnrollments.filter((tr) => tr.employeeId === detailEmp.id).length === 0 ? (
                    <p className="text-slate-700 dark:text-slate-300">{isLo ? 'ຍັງບໍ່ມີບັນທຶກການຝຶກອົບຮົມ.' : 'No training enrollments recorded.'}</p>
                  ) : (
                    trainingEnrollments.filter((tr) => tr.employeeId === detailEmp.id).map((tr) => (
                      <div key={tr.id} className="p-2 rounded border border-slate-200 dark:border-slate-800 flex justify-between">
                        <span>{tr.courseTitleLo}</span>
                        <StatusBadge status={tr.status} />
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {detailTab === 'welfare' && (
              <div className="text-xs space-y-1.5">
                {benefitRequests.filter((b) => b.employeeId === detailEmp.id).length === 0 ? (
                  <p className="text-slate-700 dark:text-slate-300">{t('common.noData')}</p>
                ) : (
                  benefitRequests.filter((b) => b.employeeId === detailEmp.id).map((b) => (
                    <div key={b.id} className="p-2 rounded border border-slate-200 dark:border-slate-800 flex justify-between">
                      <span>{b.titleLo} · {formatCurrencyLak(b.amountLak, lang)}</span>
                      <StatusBadge status={b.status} />
                    </div>
                  ))
                )}
              </div>
            )}

            {detailTab === 'history' && (
              <div className="text-xs space-y-1.5">
                {statusHistory.filter((h) => h.employeeId === detailEmp.id).length === 0 ? (
                  <p className="text-slate-700 dark:text-slate-300">{t('common.noData')}</p>
                ) : (
                  statusHistory.filter((h) => h.employeeId === detailEmp.id).map((h) => (
                    <div key={h.id} className="p-2 rounded border border-slate-200 dark:border-slate-800 flex justify-between">
                      <span>
                        {translateDomainEnum(h.eventType, lang)}: {h.previousValue ? translateStatus(h.previousValue, lang) : '—'} → {translateStatus(h.newValue, lang)}
                      </span>
                      <span className="font-mono-tabular text-slate-700 dark:text-slate-300">{formatVientianeDate(h.effectiveDate)}</span>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Contract Modal */}
      <Modal open={contractModalOpen} onClose={() => setContractModalOpen(false)} title={isLo ? 'ສ້າງສັນຍາຈ້າງງານ' : 'Create Employment Contract'}>
        <form onSubmit={handleSaveContract} className="space-y-4">
          <Select
            label={isLo ? 'ພະນັກງານ' : 'Employee'}
            value={cEmployeeId}
            onChange={(e) => setCEmployeeId(e.target.value)}
            options={employees.map((e) => ({ value: e.id, label: `${e.employeeCode} · ${e.fullNameLo}` }))}
          />
          <div className="grid grid-cols-2 gap-3">
            <Input label={isLo ? 'ເລກທີສັນຍາ' : 'Contract Number'} value={cNumber} onChange={(e) => setCNumber(e.target.value)} required />
            <Select
              label={isLo ? 'ປະເພດສັນຍາ' : 'Contract Type'}
              value={cType}
              onChange={(e) => setCType(e.target.value as EmploymentContract['contractType'])}
              options={[
                { value: 'PERMANENT', label: translateDomainEnum('PERMANENT', lang) },
                { value: 'FIXED_TERM', label: translateDomainEnum('FIXED_TERM', lang) },
                { value: 'PROBATION', label: translateDomainEnum('PROBATION', lang) },
                { value: 'CONSULTANT', label: translateDomainEnum('CONSULTANT', lang) }
              ]}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <DatePicker label={isLo ? 'ວັນທີເລີ່ມຕົ້ນ' : 'Start Date'} value={cStartDate} onChange={(e) => setCStartDate(e.target.value)} required />
            <DatePicker label={isLo ? 'ວັນທີສິ້ນສຸດ' : 'End Date'} value={cEndDate} onChange={(e) => setCEndDate(e.target.value)} />
          </div>
          <Input label={isLo ? 'ຕຳແໜ່ງງານ' : 'Position Title'} value={cPositionTitle} onChange={(e) => setCPositionTitle(e.target.value)} />
          <Input label={isLo ? 'ເງິນເດືອນພື້ນຖານ (ກີບ)' : 'Base Salary (LAK)'} type="number" min="0" value={cSalaryLak} onChange={(e) => setCSalaryLak(e.target.value)} />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setContractModalOpen(false)}>{t('common.cancel')}</Button>
            <Button type="submit">{t('common.save')}</Button>
          </div>
        </form>
      </Modal>

      {/* Transfer Modal */}
      <Modal open={transferModalOpen} onClose={() => setTransferModalOpen(false)} title={isLo ? 'ສົ່ງຄຳຮ້ອງຍົກຍ້າຍລະຫວ່າງພະແນກ' : 'Submit Inter-Department Transfer'}>
        <form onSubmit={handleCreateTransfer} className="space-y-4">
          <Select
            label={isLo ? 'ພະນັກງານ' : 'Employee'}
            value={tEmpId}
            onChange={(e) => setTEmpId(e.target.value)}
            options={employees.map((e) => ({ value: e.id, label: `${e.employeeCode} · ${e.fullNameLo} (${formatDepartmentCode(e.departmentId)})` }))}
          />
          <Select
            label={isLo ? 'ພະແນກປາຍທາງ' : 'Target Department'}
            value={tToDept}
            onChange={(e) => setTToDept(e.target.value)}
            options={units.map((u) => ({ value: u.departmentId, label: `${u.code} · ${isLo ? u.nameLo : u.nameEn || u.nameLo}` }))}
          />
          <DatePicker label={isLo ? 'ວັນທີມີຜົນ' : 'Effective Date'} value={tEffectiveDate} onChange={(e) => setTEffectiveDate(e.target.value)} required />
          <Input label={isLo ? 'ເຫດຜົນ' : 'Reason'} value={tReason} onChange={(e) => setTReason(e.target.value)} required />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setTransferModalOpen(false)}>{t('common.cancel')}</Button>
            <Button type="submit">{t('common.submit')}</Button>
          </div>
        </form>
      </Modal>

      {/* Appointment Modal */}
      <Modal open={apptModalOpen} onClose={() => setApptModalOpen(false)} title={isLo ? 'ສົ່ງຄຳຮ້ອງແຕ່ງຕັ້ງຕຳແໜ່ງ' : 'Submit Position Appointment'}>
        <form onSubmit={handleCreateAppointment} className="space-y-4">
          <Select
            label={isLo ? 'ພະນັກງານ' : 'Employee'}
            value={aEmpId}
            onChange={(e) => setAEmpId(e.target.value)}
            options={employees.map((e) => ({ value: e.id, label: `${e.employeeCode} · ${e.fullNameLo}` }))}
          />
          <Select
            label={isLo ? 'ບັນຊີຕຳແໜ່ງງານ (ທາງເລືອກ)' : 'Position Catalog (Optional)'}
            value={aPositionId}
            onChange={(e) => {
              setAPositionId(e.target.value);
              const pos = positions.find((p) => p.id === e.target.value);
              if (pos) setAPositionTitle(pos.titleLo);
            }}
            options={[{ value: '', label: isLo ? 'ກຳນົດຊື່ຕຳແໜ່ງເອງ' : 'Custom Title' }, ...positions.map((p) => ({ value: p.id, label: `${p.code} · ${p.titleLo}` }))]}
          />
          <Input label={isLo ? 'ຊື່ຕຳແໜ່ງປາຍທາງ' : 'Target Position Title'} value={aPositionTitle} onChange={(e) => setAPositionTitle(e.target.value)} required />
          <DatePicker label={isLo ? 'ວັນທີມີຜົນ' : 'Effective Date'} value={aEffectiveDate} onChange={(e) => setAEffectiveDate(e.target.value)} required />
          <Input label={isLo ? 'ເລກທີເອກະສານຂໍ້ຕົກລົງ' : 'Decision Document Reference'} value={aDocRef} onChange={(e) => setADocRef(e.target.value)} />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setApptModalOpen(false)}>{t('common.cancel')}</Button>
            <Button type="submit">{t('common.submit')}</Button>
          </div>
        </form>
      </Modal>

      <EmployeeKpiTargetModal
        open={kpiTargetModalOpen}
        onClose={() => {
          setKpiTargetModalOpen(false);
          setEditingKpiTarget(null);
          setKpiTargetModalYear(undefined);
          setKpiTargetModalMonth(undefined);
        }}
        profile={profile}
        lang={lang}
        employees={employees}
        kpiWeightConfigs={kpiWeightConfigs}
        existingTargets={employeeKpiTargets}
        initialEmployeeId={detailEmp?.id}
        initialPeriodMode={kpiTargetModalPeriodMode}
        initialFiscalYear={kpiTargetModalYear}
        initialMonth={kpiTargetModalMonth}
        editingRecord={editingKpiTarget}
      />
    </div>
  );
};
