import React from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Download,
  Pencil,
  Plus,
  ShieldCheck,
  Trash2
} from 'lucide-react';
import {
  Button,
  DatePicker,
  EmptyState,
  Input,
  Modal,
  SearchBox,
  Select,
  StatusBadge
} from '../ui';
import { useToast } from '../../hooks/useToast';
import {
  exportRowsToCsv,
  formatDepartmentCode,
  formatVientianeDate,
  saveScopedDoc,
  updateScopedDoc,
  writeAuditLog
} from '../../services/firestoreService';
import {
  SKILL_CATEGORIES,
  buildSkillsMatrixData,
  getProficiencyLabel,
  getSkillCategoryLabel,
  type CertFilterMode,
  type CertificationHealthStatus,
  type UnifiedCertificationItem
} from '../../utils/skillsMatrix';
import type {
  EmployeeRecord,
  EmployeeSkillRecord,
  LanguageCode,
  SkillCategory,
  TrainingEnrollmentRecord,
  UserProfile
} from '../../types/enterprise';

type MatrixViewMode = 'matrix' | 'certifications';

function mapCertHealthToBadge(
  health: CertificationHealthStatus,
  daysRemaining: number | null,
  lang: LanguageCode
): { status: string; label: string } {
  switch (health) {
    case 'EXPIRED':
      return {
        status: 'FAILED',
        label: lang === 'lo' ? 'ໝົດອາຍຸແລ້ວ' : 'EXPIRED'
      };
    case 'EXPIRING_SOON':
      return {
        status: 'WARNING',
        label:
          lang === 'lo'
            ? `ໃກ້ໝົດອາຍຸ (${daysRemaining ?? 0} ມື້)`
            : `EXPIRING (${daysRemaining ?? 0}d)`
      };
    case 'VALID':
      return {
        status: 'ACTIVE',
        label:
          lang === 'lo'
            ? `ໃຊ້ງານໄດ້ (${daysRemaining ?? 0} ມື້)`
            : `VALID (${daysRemaining ?? 0}d)`
      };
    default:
      return {
        status: 'ACTIVE',
        label: lang === 'lo' ? 'ບໍ່ມີກຳນົດໝົດອາຍຸ' : 'NO_EXPIRY'
      };
  }
}

function getLevelCellStyle(
  level: number,
  meetsTarget: boolean,
  certHealth: CertificationHealthStatus | null
): string {
  if (certHealth === 'EXPIRED') {
    return 'bg-rose-50 dark:bg-rose-950/40 border-rose-300 dark:border-rose-700 text-[#D64545] dark:text-rose-300';
  }
  if (!meetsTarget || certHealth === 'EXPIRING_SOON') {
    return 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-300';
  }
  if (level >= 4) {
    return 'bg-teal-50 dark:bg-teal-950/45 border-teal-300 dark:border-teal-700 text-[#0F766E] dark:text-teal-300';
  }
  if (level === 3) {
    return 'bg-blue-50 dark:bg-blue-950/40 border-blue-200 dark:border-blue-800 text-[#0755AD] dark:text-sky-300';
  }
  return 'bg-slate-50 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200';
}

export const EmployeeSkillsMatrix: React.FC<{
  profile: UserProfile;
  lang: LanguageCode;
  employees: EmployeeRecord[];
  employeeSkills: EmployeeSkillRecord[];
  trainingEnrollments: TrainingEnrollmentRecord[];
  onInspectEmployee?: (emp: EmployeeRecord) => void;
}> = ({
  profile,
  lang,
  employees,
  employeeSkills,
  trainingEnrollments,
  onInspectEmployee
}) => {
  const { pushToast } = useToast();
  const canManageHr = ['SUPER_ADMIN', 'HR_ADMIN', 'DEPARTMENT_ADMIN'].includes(
    profile.roleTemplate
  );

  const [viewMode, setViewMode] = React.useState<MatrixViewMode>('matrix');
  const [search, setSearch] = React.useState<string>('');
  const [categoryFilter, setCategoryFilter] = React.useState<SkillCategory | 'ALL'>('ALL');
  const [certFilter, setCertFilter] = React.useState<CertFilterMode>('ALL');

  // Add / Edit Skill & Certification Modal State
  const [modalOpen, setModalOpen] = React.useState<boolean>(false);
  const [editingSkill, setEditingSkill] = React.useState<EmployeeSkillRecord | null>(null);
  const [formEmpId, setFormEmpId] = React.useState<string>('');
  const [formSkillName, setFormSkillName] = React.useState<string>('');
  const [formCategory, setFormCategory] = React.useState<SkillCategory>('TECHNICAL');
  const [formLevel, setFormLevel] = React.useState<1 | 2 | 3 | 4>(3);
  const [formTargetLevel, setFormTargetLevel] = React.useState<1 | 2 | 3 | 4>(3);
  const [formCertified, setFormCertified] = React.useState<boolean>(false);
  const [formCertName, setFormCertName] = React.useState<string>('');
  const [formCertNumber, setFormCertNumber] = React.useState<string>('');
  const [formIssuedDate, setFormIssuedDate] = React.useState<string>('');
  const [formExpiryDate, setFormExpiryDate] = React.useState<string>('');
  const [saving, setSaving] = React.useState<boolean>(false);

  const matrix = React.useMemo(
    () =>
      buildSkillsMatrixData({
        employees,
        skills: employeeSkills,
        trainingEnrollments,
        categoryFilter,
        certFilter,
        search
      }),
    [employees, employeeSkills, trainingEnrollments, categoryFilter, certFilter, search]
  );

  const canEditEmployeeRecord = React.useCallback(
    (emp: EmployeeRecord) =>
      canManageHr || (emp.linkedUserId !== undefined && emp.linkedUserId === profile.uid),
    [canManageHr, profile.uid]
  );

  const openSkillModal = (opts?: {
    skill?: EmployeeSkillRecord | null;
    employeeId?: string;
    skillName?: string;
    category?: SkillCategory;
  }) => {
    const existing = opts?.skill || null;
    setEditingSkill(existing);
    setFormEmpId(
      existing?.employeeId ||
        opts?.employeeId ||
        employees.find((e) => e.linkedUserId === profile.uid)?.id ||
        employees[0]?.id ||
        ''
    );
    setFormSkillName(existing?.skillName || opts?.skillName || '');
    setFormCategory(existing?.category || opts?.category || 'TECHNICAL');
    setFormLevel(existing?.proficiencyLevel || 3);
    setFormTargetLevel(existing?.targetLevel || 3);
    setFormCertified(Boolean(existing?.certified));
    setFormCertName(existing?.certificationName || '');
    setFormCertNumber(existing?.certificateNumber || '');
    setFormIssuedDate(existing?.issuedDate || '');
    setFormExpiryDate(existing?.expiryDate || '');
    setModalOpen(true);
  };

  const handleSaveSkill = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetEmp = employees.find((emp) => emp.id === formEmpId);
    const cleanSkill = formSkillName.trim().slice(0, 120);
    if (!targetEmp || !cleanSkill) {
      pushToast(
        'error',
        lang === 'lo'
          ? 'ກະລຸນາເລືອກພະນັກງານ ແລະ ລະບຸຊື່ທັກສະ'
          : 'Employee and skill name are required'
      );
      return;
    }

    const skillId =
      editingSkill?.id ||
      `sk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const now = new Date().toISOString();

    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        id: skillId,
        organizationId: 'LHSE',
        departmentId: targetEmp.departmentId,
        employeeId: targetEmp.id,
        skillName: cleanSkill,
        category: formCategory,
        proficiencyLevel: formLevel,
        targetLevel: formTargetLevel,
        certified: formCertified,
        status: 'ACTIVE',
        createdAt: editingSkill?.createdAt || now,
        updatedAt: now,
        createdBy: editingSkill?.createdBy || profile.uid,
        version: (editingSkill?.version || 0) + 1
      };

      const linkedUid =
        editingSkill?.linkedUserId ||
        targetEmp.linkedUserId ||
        (!canManageHr ? profile.uid : '');
      if (linkedUid) {
        payload.linkedUserId = linkedUid;
      }
      if (editingSkill?.verifiedBy) {
        payload.verifiedBy = editingSkill.verifiedBy;
      } else if (canManageHr && formCertified) {
        payload.verifiedBy = profile.uid;
      }

      if (formCertified) {
        if (formCertName.trim()) {
          payload.certificationName = formCertName.trim().slice(0, 160);
        }
        if (formCertNumber.trim()) {
          payload.certificateNumber = formCertNumber.trim().slice(0, 64);
        }
        if (formIssuedDate.trim()) {
          payload.issuedDate = formIssuedDate.trim().slice(0, 32);
        }
        if (formExpiryDate.trim()) {
          payload.expiryDate = formExpiryDate.trim().slice(0, 32);
        }
      }

      await saveScopedDoc('employee_skills', skillId, payload);
      await writeAuditLog(
        profile,
        editingSkill ? 'EMPLOYEE_SKILL_UPDATED' : 'EMPLOYEE_SKILL_CREATED',
        'EMPLOYEE_SKILL',
        skillId,
        'SUCCESS',
        `${targetEmp.employeeCode}: ${cleanSkill} (L${formLevel})`,
        targetEmp.departmentId
      );
      pushToast(
        'success',
        lang === 'lo'
          ? `ບັນທຶກທັກສະ ${cleanSkill} ສຳລັບ ${targetEmp.employeeCode} ແລ້ວ`
          : `Saved ${cleanSkill} for ${targetEmp.employeeCode}`
      );
      setModalOpen(false);
    } catch (err) {
      pushToast(
        'error',
        err instanceof Error
          ? err.message
          : lang === 'lo'
          ? 'ບໍ່ສາມາດບັນທຶກທັກສະພະນັກງານໄດ້'
          : 'Failed to save employee skill'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleArchiveSkill = async () => {
    if (!editingSkill) return;
    setSaving(true);
    try {
      await updateScopedDoc('employee_skills', editingSkill.id, {
        status: 'ARCHIVED',
        updatedAt: new Date().toISOString(),
        version: (editingSkill.version || 1) + 1
      });
      await writeAuditLog(
        profile,
        'EMPLOYEE_SKILL_ARCHIVED',
        'EMPLOYEE_SKILL',
        editingSkill.id,
        'SUCCESS',
        editingSkill.skillName,
        editingSkill.departmentId
      );
      pushToast('success', lang === 'lo' ? 'ຈັດເກັບລາຍການທັກສະແລ້ວ' : 'Skill archived');
      setModalOpen(false);
    } catch (err) {
      pushToast(
        'error',
        err instanceof Error
          ? err.message
          : lang === 'lo'
          ? 'ບໍ່ສາມາດຈັດເກັບທັກສະໄດ້'
          : 'Failed to archive skill'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleVerifyCertification = async (item: UnifiedCertificationItem) => {
    if (!canManageHr || !item.skillRecord) return;
    try {
      await updateScopedDoc('employee_skills', item.skillRecord.id, {
        verifiedBy: profile.uid,
        updatedAt: new Date().toISOString(),
        version: (item.skillRecord.version || 1) + 1
      });
      await writeAuditLog(
        profile,
        'CERTIFICATION_VERIFIED',
        'EMPLOYEE_SKILL',
        item.skillRecord.id,
        'SUCCESS',
        `${item.employeeCode}: ${item.title}`,
        item.departmentId
      );
      pushToast(
        'success',
        lang === 'lo' ? 'ຢືນຢັນໃບຢັ້ງຢືນແລ້ວ' : 'Certification verified'
      );
    } catch (err) {
      pushToast(
        'error',
        err instanceof Error
          ? err.message
          : lang === 'lo'
          ? 'ການຢືນຢັນລົ້ມເຫຼວ'
          : 'Verification failed'
      );
    }
  };

  const handleExportCsv = () => {
    if (viewMode === 'certifications') {
      const headers = [
        'EmployeeCode',
        'EmployeeName',
        'DepartmentId',
        'Source',
        'CertificationTitle',
        'CertificateNumber',
        'IssuedDate',
        'ExpiryDate',
        'HealthStatus',
        'DaysRemaining',
        'Verified'
      ];
      const rows = matrix.certifications.map((c) => [
        c.employeeCode,
        c.employeeName,
        formatDepartmentCode(c.departmentId),
        c.source,
        c.title,
        c.certificateNumber,
        c.issuedDate,
        c.expiryDate,
        c.health,
        c.daysRemaining ?? '',
        c.verified ? 'YES' : 'NO'
      ]);
      exportRowsToCsv('lhse-employee-certifications.csv', headers, rows);
      return;
    }

    const headers = [
      'EmployeeCode',
      'EmployeeName',
      'DepartmentId',
      'SkillCount',
      'AvgProficiency',
      'CertCount',
      ...matrix.skillColumns.map((col) => col.skillName)
    ];
    const rows = matrix.rows.map((r) => [
      r.employee.employeeCode,
      r.employee.fullNameLo,
      formatDepartmentCode(r.employee.departmentId),
      r.skillCount,
      r.avgProficiency ?? '',
      r.certCount,
      ...matrix.skillColumns.map((col) => {
        const cell = r.cells[col.skillKey];
        if (!cell) return '';
        return `L${cell.skillRecord.proficiencyLevel}${
          cell.skillRecord.certified ? ' (CERT)' : ''
        }`;
      })
    ]);
    exportRowsToCsv('lhse-employee-skills-matrix.csv', headers, rows);
  };

  const renewalAlerts =
    matrix.summary.expiringSoonCertsCount + matrix.summary.expiredCertsCount;

  return (
    <section
      aria-label={
        lang === 'lo'
          ? 'ຕາຕະລາງທັກສະ ແລະ ການຕິດຕາມໃບຢັ້ງຢືນພະນັກງານ'
          : 'Employee Skills Matrix & Certification Tracking'
      }
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 border-t-2 border-t-[#0D9488] dark:border-t-teal-400 rounded-lg p-5 space-y-4"
    >
      {/* Header & Controls */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2">
            <Award className="w-4 h-4 text-[#0D9488] dark:text-teal-400 shrink-0" />
            <h3 className="text-sm font-semibold text-[#0B2447] dark:text-slate-100">
              {lang === 'lo'
                ? 'ຕາຕະລາງທັກສະຄວາມສາມາດ & ການຕິດຕາມໃບຢັ້ງຢືນ'
                : 'Employee Skills Matrix & Certification Tracking'}
            </h3>
          </div>
          <p className="text-xs text-slate-700 dark:text-slate-300 font-mono-tabular flex flex-wrap items-center gap-2">
            <span>
              {lang === 'lo'
                ? 'ປະເມີນລະດັບຄວາມຊຳນານ (L1–L4), ຊ່ອງວ່າງທັກສະ ແລະ ວັນໝົດອາຍຸໃບຢັ້ງຢືນ'
                : 'Competency proficiency levels (L1–L4), target gaps, and certification renewal dates'}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label={lang === 'lo' ? 'ສະຫຼັບມຸມມອງທັກສະ' : 'Skills view mode'}
            className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-md"
          >
            <button
              type="button"
              onClick={() => setViewMode('matrix')}
              className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors ${
                viewMode === 'matrix'
                  ? 'bg-white dark:bg-slate-900 text-[#0B2447] dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {lang === 'lo' ? 'ຕາຕະລາງທັກສະ' : 'Skills Matrix'}
            </button>
            <button
              type="button"
              onClick={() => setViewMode('certifications')}
              className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors ${
                viewMode === 'certifications'
                  ? 'bg-white dark:bg-slate-900 text-[#0B2447] dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {lang === 'lo'
                ? `ໃບຢັ້ງຢືນ (${matrix.certifications.length})`
                : `Certifications (${matrix.certifications.length})`}
            </button>
          </div>

          <Button size="sm" variant="outline" onClick={handleExportCsv}>
            <Download className="w-3.5 h-3.5" />
            {lang === 'lo' ? 'ສົ່ງອອກ CSV' : 'CSV'}
          </Button>

          {(canManageHr || employees.some((e) => e.linkedUserId === profile.uid)) && (
            <Button size="sm" onClick={() => openSkillModal()}>
              <Plus className="w-3.5 h-3.5" />
              {lang === 'lo' ? 'ເພີ່ມທັກສະ / ໃບຢັ້ງຢືນ' : 'Add Skill / Cert'}
            </Button>
          )}
        </div>
      </div>

      {/* 4-column summary strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border-y border-slate-200 dark:border-slate-800 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
        <div className="py-2.5 px-3">
          <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
            {lang === 'lo' ? 'ພະນັກງານທີ່ມີຂໍ້ມູນທັກສະ' : 'Mapped Personnel'}
          </div>
          <div className="text-base font-bold text-[#0B2447] dark:text-slate-100 font-mono-tabular mt-0.5">
            {matrix.summary.mappedEmployeesCount} / {matrix.summary.totalEmployeesCount}
          </div>
        </div>

        <div className="py-2.5 px-3">
          <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
            {lang === 'lo' ? 'ທັກສະທີ່ຕິດຕາມ / ລະດັບສະເລ່ຍ' : 'Tracked Skills / Avg Level'}
          </div>
          <div className="text-base font-bold text-[#0755AD] dark:text-[#2196D3] font-mono-tabular mt-0.5">
            {matrix.summary.uniqueSkillsCount}{' '}
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
              · {matrix.summary.avgProficiency !== null ? `L${matrix.summary.avgProficiency}` : '—'}
            </span>
          </div>
        </div>

        <div className="py-2.5 px-3">
          <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
            {lang === 'lo' ? 'ໃບຢັ້ງຢືນທີ່ຍັງມີຜົນ' : 'Active Certifications'}
          </div>
          <div className="inline-flex items-center gap-1.5 text-base font-bold text-[#15966B] dark:text-emerald-400 font-mono-tabular mt-0.5">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{matrix.summary.activeCertsCount}</span>
          </div>
        </div>

        <div className="py-2.5 px-3">
          <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
            {lang === 'lo' ? 'ແຈ້ງເຕືອນຕໍ່ອາຍຸ & ຊ່ອງວ່າງ' : 'Renewals & Skill Gaps'}
          </div>
          <div
            className={`inline-flex items-center gap-1.5 text-base font-bold font-mono-tabular mt-0.5 ${
              matrix.summary.expiredCertsCount > 0
                ? 'text-[#D64545] dark:text-rose-400'
                : renewalAlerts > 0 || matrix.summary.skillGapCount > 0
                ? 'text-amber-600 dark:text-amber-400'
                : 'text-slate-700 dark:text-slate-200'
            }`}
          >
            {(renewalAlerts > 0 || matrix.summary.skillGapCount > 0) && (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span>
              {renewalAlerts} {lang === 'lo' ? 'ໃບ' : 'certs'} · {matrix.summary.skillGapCount}{' '}
              {lang === 'lo' ? 'ຊ່ອງວ່າງ' : 'gaps'}
            </span>
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-end gap-3">
        <SearchBox
          value={search}
          onChange={setSearch}
          placeholder={
            lang === 'lo'
              ? 'ຄົ້ນຫາຊື່ພະນັກງານ, ທັກສະ, ເລກໃບຢັ້ງຢືນ...'
              : 'Search employee, skill, cert number...'
          }
          className="w-64"
        />
        <div className="w-48">
          <Select
            label={lang === 'lo' ? 'ໝວດໝູ່ທັກສະ' : 'Skill Category'}
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as SkillCategory | 'ALL')}
            options={[
              { value: 'ALL', label: lang === 'lo' ? 'ທຸກໝວດໝູ່' : 'All Categories' },
              ...SKILL_CATEGORIES.map((c) => ({
                value: c,
                label: getSkillCategoryLabel(c, lang)
              }))
            ]}
          />
        </div>
        <div className="w-48">
          <Select
            label={lang === 'lo' ? 'ສະຖານະໃບຢັ້ງຢືນ / ເປົ້າໝາຍ' : 'Cert & Gap Filter'}
            value={certFilter}
            onChange={(e) => setCertFilter(e.target.value as CertFilterMode)}
            options={[
              { value: 'ALL', label: lang === 'lo' ? 'ທັງໝົດ' : 'All Records' },
              {
                value: 'EXPIRING_SOON',
                label: lang === 'lo' ? 'ໃກ້ໝົດອາຍຸ (<= 60 ວັນ)' : 'Expiring <= 60d'
              },
              { value: 'EXPIRED', label: lang === 'lo' ? 'ໝົດອາຍຸແລ້ວ' : 'Expired' },
              { value: 'VALID', label: lang === 'lo' ? 'ຍັງມີຜົນບັງຄັບໃຊ້' : 'Valid Only' },
              { value: 'GAP', label: lang === 'lo' ? 'ຕ່ຳກວ່າລະດັບເປົ້າໝາຍ' : 'Below Target Level' }
            ]}
          />
        </div>
      </div>

      {/* Interactive Views */}
      {viewMode === 'matrix' ? (
        matrix.skillColumns.length === 0 || matrix.rows.length === 0 ? (
          <EmptyState
            title={
              lang === 'lo'
                ? 'ຍັງບໍ່ມີຂໍ້ມູນທັກສະໃນຂອບເຂດນີ້'
                : 'No Skills Recorded Yet'
            }
            description={
              lang === 'lo'
                ? 'ກົດປຸ່ມ "ເພີ່ມທັກສະ / ໃບຢັ້ງຢືນ" ເພື່ອບັນທຶກລະດັບຄວາມສາມາດ (L1–L4) ແລະ ໃບຢັ້ງຢືນຂອງພະນັກງານ.'
                : 'Use "Add Skill / Cert" to map employee competency levels (L1–L4) and track certification expirations.'
            }
          />
        ) : (
          <div className="space-y-3">
            {/* Proficiency legend */}
            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700 dark:text-slate-300">
              <span>
                <strong className="text-slate-700 dark:text-slate-200">L1–L4:</strong>{' '}
                {lang === 'lo'
                  ? '1 ພື້ນຖານ · 2 ປະຕິບັດໄດ້ · 3 ຊຳນານ · 4 ຊ່ຽວຊານ'
                  : '1 Basic · 2 Working · 3 Proficient · 4 Expert'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-[#0D9488]" />
                {lang === 'lo' ? 'ມີໃບຢັ້ງຢືນ' : 'Certified'}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {lang === 'lo'
                  ? 'ຄລິກຊ່ອງໃດກໍໄດ້ເພື່ອແກ້ໄຂ ຫຼື ເພີ່ມທັກສະ'
                  : 'Click any cell to edit or assign skill'}
              </span>
            </div>

            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-md">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
                    <th className="py-2.5 px-3 text-left font-semibold min-w-[210px] sticky left-0 bg-slate-50 dark:bg-slate-900 z-10 border-r border-slate-200 dark:border-slate-800">
                      {lang === 'lo' ? 'ພະນັກງານ' : 'Employee'}
                    </th>
                    <th className="py-2.5 px-2.5 text-right font-semibold whitespace-nowrap">
                      {lang === 'lo' ? 'ສະເລ່ຍ' : 'Avg'}
                    </th>
                    {matrix.skillColumns.map((col) => (
                      <th
                        key={col.skillKey}
                        className="py-2 px-2.5 text-center font-semibold min-w-[118px] border-l border-slate-200/70 dark:border-slate-800"
                      >
                        <div className="text-slate-900 dark:text-slate-100 truncate max-w-[140px] mx-auto">
                          {col.skillName}
                        </div>
                        <div className="text-xs font-normal text-slate-700 dark:text-slate-300 font-mono-tabular">
                          L{col.avgLevel} · {col.assignedCount}{' '}
                          {lang === 'lo' ? 'ຄົນ' : 'staff'}
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {matrix.rows.map((row) => {
                    const editable = canEditEmployeeRecord(row.employee);
                    return (
                      <tr
                        key={row.employee.id}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                      >
                        <td className="py-2 px-3 sticky left-0 bg-white dark:bg-slate-900 z-10 border-r border-slate-200 dark:border-slate-800">
                          <div className="flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => onInspectEmployee?.(row.employee)}
                              className="text-left group min-w-0"
                            >
                              <div className="font-semibold text-slate-900 dark:text-slate-100 group-hover:text-[#0755AD] dark:group-hover:text-[#2196D3] truncate">
                                {row.employee.fullNameLo}
                              </div>
                              <div className="text-xs font-mono-tabular text-slate-700 dark:text-slate-300">
                                {row.employee.employeeCode} · {formatDepartmentCode(row.employee.departmentId)}
                              </div>
                            </button>
                            {row.expiredCount > 0 && (
                              <span
                                title={
                                  lang === 'lo' ? 'ມີໃບຢັ້ງຢືນໝົດອາຍຸ' : 'Expired certification'
                                }
                                className="text-xs font-mono-tabular font-bold text-[#D64545] shrink-0"
                              >
                                !{row.expiredCount}
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="py-2 px-2.5 text-right font-mono-tabular font-semibold text-slate-700 dark:text-slate-200">
                          {row.avgProficiency !== null ? `L${row.avgProficiency}` : '—'}
                        </td>

                        {matrix.skillColumns.map((col) => {
                          const cell = row.cells[col.skillKey];
                          return (
                            <td
                              key={col.skillKey}
                              className="p-1.5 text-center border-l border-slate-200/70 dark:border-slate-800"
                            >
                              {cell ? (
                                <button
                                  type="button"
                                  disabled={!editable}
                                  onClick={() =>
                                    editable &&
                                    openSkillModal({ skill: cell.skillRecord })
                                  }
                                  className={`w-full px-2 py-1.5 rounded border text-xs font-mono-tabular font-semibold flex items-center justify-center gap-1 transition-colors ${getLevelCellStyle(
                                    cell.skillRecord.proficiencyLevel,
                                    cell.meetsTarget,
                                    cell.certHealth
                                  )} ${
                                    editable
                                      ? 'hover:brightness-95 cursor-pointer'
                                      : 'cursor-default'
                                  }`}
                                  title={`${col.skillName}: ${getProficiencyLabel(
                                    cell.skillRecord.proficiencyLevel,
                                    lang
                                  )}${
                                    cell.skillRecord.targetLevel
                                      ? ` (${lang === 'lo' ? 'ເປົ້າໝາຍ' : 'Target'} L${cell.skillRecord.targetLevel})`
                                      : ''
                                  }`}
                                >
                                  <span>L{cell.skillRecord.proficiencyLevel}</span>
                                  {cell.skillRecord.targetLevel &&
                                    cell.skillRecord.proficiencyLevel <
                                      cell.skillRecord.targetLevel && (
                                      <span className="text-xs opacity-80">
                                        /L{cell.skillRecord.targetLevel}
                                      </span>
                                    )}
                                  {cell.skillRecord.certified && (
                                    <ShieldCheck className="w-3 h-3 shrink-0" />
                                  )}
                                </button>
                              ) : editable ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    openSkillModal({
                                      employeeId: row.employee.id,
                                      skillName: col.skillName,
                                      category: col.category
                                    })
                                  }
                                  aria-label={`Assign ${col.skillName} to ${row.employee.employeeCode}`}
                                  className="w-full py-1.5 rounded border border-dashed border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-[#0755AD] hover:border-[#0755AD] dark:hover:text-teal-300 dark:hover:border-teal-500 transition-colors"
                                >
                                  +
                                </button>
                              ) : (
                                <span className="text-slate-300 dark:text-slate-700">—</span>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )
      ) : matrix.certifications.length === 0 ? (
        <EmptyState
          title={
            lang === 'lo'
              ? 'ບໍ່ພົບໃບຢັ້ງຢືນທີ່ກົງກັບເງື່ອນໄຂ'
              : 'No Certifications Matching Filter'
          }
          description={
            lang === 'lo'
              ? 'ໃບຢັ້ງຢືນຈາກຕາຕະລາງທັກສະ ແລະ ການຝຶກອົບຮົມທີ່ບັນທຶກແລ້ວຈະສະແດງຢູ່ບ່ອນນີ້.'
              : 'Certifications logged via Employee Skills or Training Enrollments appear here with automated expiry alerts.'
          }
        />
      ) : (
        <div className="overflow-x-auto border-t border-slate-200 dark:border-slate-800 pt-2">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300">
                <th className="py-2 pr-3 text-left font-semibold">
                  {lang === 'lo' ? 'ພະນັກງານ' : 'Employee'}
                </th>
                <th className="py-2 px-2.5 text-left font-semibold">
                  {lang === 'lo' ? 'ໃບຢັ້ງຢືນ / ຫຼັກສູດ' : 'Certification'}
                </th>
                <th className="py-2 px-2.5 text-left font-semibold">
                  {lang === 'lo' ? 'ເລກທີໃບຢັ້ງຢືນ' : 'Certificate No.'}
                </th>
                <th className="py-2 px-2.5 text-left font-semibold whitespace-nowrap">
                  {lang === 'lo' ? 'ວັນອອກ' : 'Issued'}
                </th>
                <th className="py-2 px-2.5 text-left font-semibold whitespace-nowrap">
                  {lang === 'lo' ? 'ວັນໝົດອາຍຸ' : 'Expiry'}
                </th>
                <th className="py-2 px-2.5 text-right font-semibold">
                  {lang === 'lo' ? 'ສະຖານະ' : 'Health'}
                </th>
                <th className="py-2 pl-2.5 text-right font-semibold">
                  {lang === 'lo' ? 'ຈັດການ' : 'Actions'}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {matrix.certifications.map((item) => {
                const badge = mapCertHealthToBadge(item.health, item.daysRemaining, lang);
                const emp = employees.find((e) => e.id === item.employeeId);
                return (
                  <tr
                    key={item.id}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-2 pr-3">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        {item.employeeName}
                      </div>
                      <div className="text-xs font-mono-tabular text-slate-700 dark:text-slate-300">
                        {item.employeeCode} · {formatDepartmentCode(item.departmentId)}
                      </div>
                    </td>
                    <td className="py-2 px-2.5">
                      <div className="font-medium text-slate-800 dark:text-slate-200">
                        {item.title}
                      </div>
                      <div className="text-xs text-slate-700 dark:text-slate-300">
                        {getSkillCategoryLabel(item.category, lang)} ·{' '}
                        {item.verified
                          ? lang === 'lo'
                            ? 'ຢືນຢັນແລ້ວ'
                            : 'Verified'
                          : lang === 'lo'
                          ? 'ລໍຖ້າຢືນຢັນ'
                          : 'Unverified'}
                      </div>
                    </td>
                    <td className="py-2 px-2.5 font-mono-tabular text-slate-700 dark:text-slate-300">
                      {item.certificateNumber}
                    </td>
                    <td className="py-2 px-2.5 font-mono-tabular text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {item.issuedDate ? formatVientianeDate(item.issuedDate) : '—'}
                    </td>
                    <td className="py-2 px-2.5 font-mono-tabular text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {item.expiryDate ? formatVientianeDate(item.expiryDate) : '—'}
                    </td>
                    <td className="py-2 px-2.5 text-right">
                      <StatusBadge status={badge.status} label={badge.label} />
                    </td>
                    <td className="py-2 pl-2.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {canManageHr && item.skillRecord && !item.verified && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleVerifyCertification(item)}
                          >
                            {lang === 'lo' ? 'ຢືນຢັນ' : 'Verify'}
                          </Button>
                        )}
                        {item.skillRecord && emp && canEditEmployeeRecord(emp) && (
                          <Button
                            size="sm"
                            variant="ghost"
                            aria-label={`Edit certification ${item.title}`}
                            onClick={() => openSkillModal({ skill: item.skillRecord })}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Add / Edit Skill & Certification Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={
          editingSkill
            ? lang === 'lo'
              ? 'ແກ້ໄຂທັກສະ ແລະ ໃບຢັ້ງຢືນ'
              : 'Update Skill & Certification'
            : lang === 'lo'
            ? 'ເພີ່ມທັກສະ ແລະ ໃບຢັ້ງຢືນພະນັກງານ'
            : 'Add Employee Skill & Certification'
        }
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleSaveSkill} className="space-y-3">
          <Select
            label={lang === 'lo' ? 'ພະນັກງານ' : 'Employee'}
            value={formEmpId}
            disabled={Boolean(editingSkill)}
            onChange={(e) => setFormEmpId(e.target.value)}
            options={employees
              .filter((e) => canEditEmployeeRecord(e))
              .map((e) => ({
                value: e.id,
                label: `${e.employeeCode} · ${e.fullNameLo} (${formatDepartmentCode(e.departmentId)})`
              }))}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Input
                label={lang === 'lo' ? 'ຊື່ທັກສະ / ຄວາມຊຳນານ' : 'Skill / Competency Name'}
                list="lhse-skill-suggestions"
                value={formSkillName}
                onChange={(e) => setFormSkillName(e.target.value)}
                placeholder={
                  lang === 'lo'
                    ? 'ຕົວຢ່າງ: ບັນຊີ IFRS, ວິສະວະກຳໄຟຟ້າ, AutoCAD'
                    : 'e.g. IFRS Accounting, SCADA, AutoCAD'
                }
                required
              />
              <datalist id="lhse-skill-suggestions">
                {matrix.suggestedSkillNames.map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
            </div>

            <Select
              label={lang === 'lo' ? 'ໝວດໝູ່' : 'Category'}
              value={formCategory}
              onChange={(e) => setFormCategory(e.target.value as SkillCategory)}
              options={SKILL_CATEGORIES.map((c) => ({
                value: c,
                label: getSkillCategoryLabel(c, lang)
              }))}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select
              label={lang === 'lo' ? 'ລະດັບຄວາມສາມາດປັດຈຸບັນ' : 'Current Proficiency Level'}
              value={String(formLevel)}
              onChange={(e) => setFormLevel(Number(e.target.value) as 1 | 2 | 3 | 4)}
              options={[1, 2, 3, 4].map((lvl) => ({
                value: String(lvl),
                label: getProficiencyLabel(lvl, lang)
              }))}
            />
            <Select
              label={lang === 'lo' ? 'ລະດັບເປົ້າໝາຍຕຳແໜ່ງ' : 'Target Role Level'}
              value={String(formTargetLevel)}
              onChange={(e) => setFormTargetLevel(Number(e.target.value) as 1 | 2 | 3 | 4)}
              options={[1, 2, 3, 4].map((lvl) => ({
                value: String(lvl),
                label: getProficiencyLabel(lvl, lang)
              }))}
            />
          </div>

          <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200 pt-1 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={formCertified}
              onChange={(e) => setFormCertified(e.target.checked)}
              className="rounded border-slate-300 dark:border-slate-700"
            />
            <span>
              {lang === 'lo'
                ? 'ມີໃບຢັ້ງຢືນ / ໃບອະນຸຍາດວິຊາຊີບ (ຕິດຕາມວັນໝົດອາຍຸ)'
                : 'Has Formal Certification / License (Track Expiry)'}
            </span>
          </label>

          {formCertified && (
            <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Input
                  label={lang === 'lo' ? 'ຊື່ໃບຢັ້ງຢືນ' : 'Certification Name'}
                  value={formCertName}
                  onChange={(e) => setFormCertName(e.target.value)}
                  placeholder={lang === 'lo' ? 'ຕົວຢ່າງ: CPA / ຜູ້ກວດສອບ ISO' : 'e.g. CPA / ISO Lead Auditor'}
                />
                <Input
                  label={lang === 'lo' ? 'ເລກທີໃບຢັ້ງຢືນ' : 'Certificate Number'}
                  value={formCertNumber}
                  onChange={(e) => setFormCertNumber(e.target.value)}
                  placeholder={lang === 'lo' ? 'ຕົວຢ່າງ: CERT-2026-042' : 'e.g. CERT-2026-042'}
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <DatePicker
                  label={lang === 'lo' ? 'ວັນທີ່ອອກ' : 'Issued Date'}
                  value={formIssuedDate}
                  onChange={(e) => setFormIssuedDate(e.target.value)}
                />
                <DatePicker
                  label={lang === 'lo' ? 'ວັນໝົດອາຍຸ' : 'Expiry Date'}
                  value={formExpiryDate}
                  onChange={(e) => setFormExpiryDate(e.target.value)}
                />
              </div>
            </div>
          )}

          <div className="flex items-center justify-between gap-2 pt-3">
            <div>
              {editingSkill && (
                <Button
                  type="button"
                  variant="ghost"
                  disabled={saving}
                  onClick={handleArchiveSkill}
                  className="text-[#D64545] hover:text-rose-700"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {lang === 'lo' ? 'ຈັດເກັບ' : 'Archive'}
                </Button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Button variant="outline" onClick={() => setModalOpen(false)}>
                {lang === 'lo' ? 'ຍົກເລີກ' : 'Cancel'}
              </Button>
              <Button type="submit" disabled={saving || !formEmpId || !formSkillName.trim()}>
                {saving
                  ? lang === 'lo'
                    ? 'ກຳລັງບັນທຶກ...'
                    : 'Saving...'
                  : lang === 'lo'
                  ? 'ບັນທຶກ'
                  : 'Save'}
              </Button>
            </div>
          </div>
        </form>
      </Modal>
    </section>
  );
};
