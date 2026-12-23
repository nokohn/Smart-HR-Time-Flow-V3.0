import React from 'react';
import { useTranslation } from 'react-i18next';
import { Building2, GitBranch, MapPin, Briefcase, Plus, CheckCircle2, Users } from 'lucide-react';
import {
  Button,
  DataTable,
  Input,
  KpiCard,
  Modal,
  ModuleBanner,
  Select,
  StatusBadge,
  Tabs
} from '../../components/ui';
import {
  ModuleBarChartCard,
  ModulePieChartCard,
  aggregateCounts
} from '../../components/charts/ModuleAnalyticsSection';
import { OrgHierarchyTree, getOrgNodeTheme } from '../../components/charts/OrgHierarchyTree';
import { CARD_GRID_TONES } from '../../config/moduleIcons';
import {
  apiFetch,
  formatDepartmentCode,
  saveScopedDoc,
  updateScopedDoc,
  writeAuditLog
} from '../../services/firestoreService';
import { useToast } from '../../hooks/useToast';
import { filterRecordsByDepartment, matchesDepartmentScope } from '../../utils/departmentScope';
import type {
  EmployeeRecord,
  JobPosition,
  LanguageCode,
  OfficeRecord,
  OrganizationalUnit,
  ReportingRelationship,
  UserProfile
} from '../../types/enterprise';

export const OrganizationModule: React.FC<{
  profile: UserProfile;
  lang: LanguageCode;
  units: OrganizationalUnit[];
  offices: OfficeRecord[];
  positions: JobPosition[];
  relationships: ReportingRelationship[];
  employees: EmployeeRecord[];
  initialTab?: 'departments' | 'org-chart' | 'positions';
  selectedDepartment?: string;
}> = ({
  profile,
  lang,
  units,
  offices,
  positions,
  relationships,
  employees,
  initialTab = 'departments',
  selectedDepartment = 'ALL'
}) => {
  const { t } = useTranslation();
  const { pushToast } = useToast();
  const [activeTab, setActiveTab] = React.useState<string>(initialTab);
  const [posModalOpen, setPosModalOpen] = React.useState(false);
  const [officeModalOpen, setOfficeModalOpen] = React.useState(false);
  const [relModalOpen, setRelModalOpen] = React.useState(false);

  const [posForm, setPosForm] = React.useState({
    departmentId: 'ADM-FIN',
    code: '',
    titleLo: '',
    titleEn: '',
    levelCode: 'L3',
    headcountCap: '5'
  });

  const [officeForm, setOfficeForm] = React.useState({
    departmentId: 'ADM-FIN',
    code: '',
    nameLo: '',
    nameEn: '',
    address: 'Vientiane Capital'
  });

  const [relForm, setRelForm] = React.useState({
    unitId: 'ADM-FIN',
    reportsToUnitId: 'BOD',
    effectiveDate: new Date().toISOString().slice(0, 10)
  });

  React.useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  React.useEffect(() => {
    if (selectedDepartment && selectedDepartment !== 'ALL') {
      setPosForm((prev) => ({ ...prev, departmentId: selectedDepartment }));
      setOfficeForm((prev) => ({ ...prev, departmentId: selectedDepartment }));
      setRelForm((prev) => ({ ...prev, unitId: selectedDepartment }));
    }
  }, [selectedDepartment]);

  const canManageOrg = ['SUPER_ADMIN', 'HR_ADMIN'].includes(profile.roleTemplate);

  const handleApproveProvisionalBod = async (unit: OrganizationalUnit) => {
    if (!canManageOrg) return;
    await updateScopedDoc('organizational_units', unit.id, {
      approvalStatus: 'APPROVED',
      isProvisionalCode: false,
      updatedAt: new Date().toISOString(),
      updatedBy: profile.uid,
      version: (unit.version || 1) + 1
    });
    await writeAuditLog(
      profile,
      'APPROVE_PROVISIONAL_UNIT',
      'organizational_units',
      unit.id,
      'SUCCESS',
      `Approved production status for unit ${unit.code}`,
      unit.departmentId
    );
    pushToast('success', lang === 'lo' ? `ອະນຸມັດໜ່ວຍງານ ${unit.code} ແລ້ວ` : `${unit.code} approved`);
  };

  const handleCreatePosition = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!posForm.code.trim() || !posForm.titleLo.trim()) return;
    const id = `pos-${posForm.code.trim().toLowerCase().replace(/[^a-z0-9\-]/g, '-')}`;
    const record: JobPosition = {
      id,
      organizationId: 'LHSE',
      departmentId: posForm.departmentId,
      code: posForm.code.trim().toUpperCase(),
      titleLo: posForm.titleLo.trim(),
      titleEn: posForm.titleEn.trim() || posForm.titleLo.trim(),
      levelCode: posForm.levelCode,
      headcountCap: Number(posForm.headcountCap) || 1,
      status: 'ACTIVE',
      createdAt: new Date().toISOString(),
      createdBy: profile.uid,
      version: 1
    };
    await saveScopedDoc('job_positions', id, record as unknown as Record<string, unknown>);
    await writeAuditLog(profile, 'CREATE_JOB_POSITION', 'job_positions', id, 'SUCCESS', `Created position ${record.code}`, record.departmentId);
    setPosModalOpen(false);
    setPosForm({ departmentId: 'ADM-FIN', code: '', titleLo: '', titleEn: '', levelCode: 'L3', headcountCap: '5' });
    pushToast('success', lang === 'lo' ? 'ບັນທຶກຕຳແໜ່ງງານແລ້ວ' : 'Job position saved');
  };

  const handleCreateOffice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!officeForm.code.trim() || !officeForm.nameLo.trim()) return;
    const id = `off-${officeForm.code.trim().toLowerCase().replace(/[^a-z0-9\-]/g, '-')}`;
    const record: OfficeRecord = {
      id,
      organizationId: 'LHSE',
      departmentId: officeForm.departmentId,
      code: officeForm.code.trim().toUpperCase(),
      nameLo: officeForm.nameLo.trim(),
      nameEn: officeForm.nameEn.trim() || officeForm.nameLo.trim(),
      address: officeForm.address.trim(),
      status: 'ACTIVE',
      createdAt: new Date().toISOString(),
      createdBy: profile.uid,
      version: 1
    };
    await saveScopedDoc('offices', id, record as unknown as Record<string, unknown>);
    await writeAuditLog(profile, 'CREATE_OFFICE', 'offices', id, 'SUCCESS', `Created office ${record.code}`, record.departmentId);
    setOfficeModalOpen(false);
    setOfficeForm({ departmentId: 'ADM-FIN', code: '', nameLo: '', nameEn: '', address: 'ນະຄອນຫຼວງວຽງຈັນ' });
    pushToast('success', lang === 'lo' ? 'ບັນທຶກຫ້ອງການແລ້ວ' : 'Office saved');
  };

  const handleCreateRelationship = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const check = await apiFetch<{ valid: boolean; hasCycle: boolean }>(
        '/api/v1/organization/validate-reporting',
        profile,
        {
          method: 'POST',
          body: JSON.stringify({
            existingEdges: relationships,
            unitId: relForm.unitId,
            reportsToUnitId: relForm.reportsToUnitId
          })
        }
      );
      if (!check.valid || check.hasCycle) {
        pushToast('error', lang === 'lo' ? 'ບໍ່ອະນຸຍາດໃຫ້ກຳນົດສາຍລາຍງານວົນກັບ!' : 'Circular reporting relationship rejected!');
        return;
      }
      const id = `rel-${relForm.unitId}-${Date.now()}`;
      const record: ReportingRelationship = {
        id,
        organizationId: 'LHSE',
        departmentId: relForm.unitId,
        unitId: relForm.unitId,
        reportsToUnitId: relForm.reportsToUnitId,
        effectiveDate: relForm.effectiveDate,
        approvalStatus: 'APPROVED',
        status: 'ACTIVE',
        createdAt: new Date().toISOString(),
        createdBy: profile.uid,
        version: 1
      };
      await saveScopedDoc('reporting_relationships', id, record as unknown as Record<string, unknown>);
      await writeAuditLog(profile, 'CONFIGURE_REPORTING_LINE', 'reporting_relationships', id, 'SUCCESS', `${relForm.unitId} -> ${relForm.reportsToUnitId}`, relForm.unitId);
      setRelModalOpen(false);
      pushToast('success', lang === 'lo' ? 'ບັນທຶກສາຍລາຍງານແລ້ວ' : 'Reporting line configured');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : lang === 'lo' ? 'ກວດສອບສາຍລາຍງານບໍ່ສຳເລັດ' : 'Failed to validate reporting line');
    }
  };

  const scopedUnits = React.useMemo(
    () => filterRecordsByDepartment(units, selectedDepartment),
    [units, selectedDepartment]
  );
  const scopedOffices = React.useMemo(
    () => filterRecordsByDepartment(offices, selectedDepartment),
    [offices, selectedDepartment]
  );
  const scopedPositions = React.useMemo(
    () => filterRecordsByDepartment(positions, selectedDepartment),
    [positions, selectedDepartment]
  );
  const scopedRelationships = React.useMemo(
    () =>
      !selectedDepartment || selectedDepartment === 'ALL'
        ? relationships
        : relationships.filter(
            (r) =>
              matchesDepartmentScope(r.unitId, selectedDepartment) ||
              matchesDepartmentScope(r.departmentId, selectedDepartment) ||
              matchesDepartmentScope(r.reportsToUnitId, selectedDepartment)
          ),
    [relationships, selectedDepartment]
  );

  const executiveUnit = scopedUnits.find((u) => u.unitType === 'EXECUTIVE_MANAGEMENT');
  const departments = scopedUnits.filter((u) => u.unitType === 'DEPARTMENT');

  const unitHeadcountData = scopedUnits
    .map((u) => ({
      name: u.code,
      value: employees.filter((e) => matchesDepartmentScope(e.departmentId, u.departmentId)).length
    }))
    .filter((d) => d.value > 0);
  const positionsByDeptData = aggregateCounts(scopedPositions, (p) => formatDepartmentCode(p.departmentId));

  return (
    <div className="space-y-6">
      <ModuleBanner
        tone="teal"
        icon={<Building2 className="w-5 h-5" />}
        title={lang === 'lo' ? 'ໂຄງສ້າງອົງກອນ ແລະ ໜ່ວຍງານ' : 'LHSE Organization Master Data'}
        subtitle={
          lang === 'lo'
            ? '5 ພະແນກທາງການ ແລະ ຄະນະອຳນວຍການ · ນັບພະນັກງານແບບສົດຈາກຖານຂໍ້ມູນ'
            : '5 Official Departments + Separate Executive Management Unit (Provisional BOD) · Live DB Employee Counts'
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          title={lang === 'lo' ? 'ໜ່ວຍງານທັງໝົດ' : 'Organizational Units'}
          value={scopedUnits.length}
          subtitle={
            lang === 'lo'
              ? `${departments.length} ພະແນກ · ${executiveUnit ? 1 : 0} ຄະນະບໍລິຫານ`
              : `${departments.length} Depts · ${executiveUnit ? 1 : 0} Exec`
          }
          tone="teal"
          icon={<Building2 className="w-4 h-4" />}
        />
        <KpiCard title={lang === 'lo' ? 'ພະນັກງານໃນໂຄງສ້າງ' : 'Mapped Employees'} value={employees.length} tone="success" icon={<Users className="w-4 h-4" />} />
        <KpiCard title={lang === 'lo' ? 'ຫ້ອງການ' : 'Registered Offices'} value={scopedOffices.length} tone="primary" icon={<MapPin className="w-4 h-4" />} />
        <KpiCard
          title={lang === 'lo' ? 'ຕຳແໜ່ງງານ' : 'Job Positions'}
          value={scopedPositions.length}
          subtitle={`${scopedRelationships.length} ${lang === 'lo' ? 'ສາຍລາຍງານ' : 'reporting lines'}`}
          tone="indigo"
          icon={<Briefcase className="w-4 h-4" />}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ModuleBarChartCard
          title={lang === 'lo' ? 'ຈຳນວນພະນັກງານຕາມໜ່ວຍງານ (ຈາກຖານຂໍ້ມູນຈິງ)' : 'Employees by Organizational Unit'}
          subtitle={lang === 'lo' ? 'ຄຳນວນແບບສົດຈາກຖານຂໍ້ມູນ' : 'Live DB headcount per unit'}
          data={unitHeadcountData}
          color="#0755AD"
          accent="teal"
        />
        <ModulePieChartCard
          title={lang === 'lo' ? 'ຕຳແໜ່ງງານຕາມພະແນກ' : 'Job Positions by Department'}
          subtitle={lang === 'lo' ? 'ທະບຽນຕຳແໜ່ງງານໃນລະບົບ' : 'Position distribution'}
          data={positionsByDeptData}
          accent="indigo"
        />
      </div>

      <Tabs
        activeId={activeTab}
        onChange={setActiveTab}
        items={[
          { id: 'departments', label: lang === 'lo' ? 'ພະແນກ & ຫ້ອງການ' : 'Departments & Offices', accent: 'teal' },
          { id: 'org-chart', label: lang === 'lo' ? 'ຜັງອົງກອນ & ສາຍລາຍງານ' : 'Organization Chart & Hierarchy', accent: 'blue' },
          { id: 'positions', label: lang === 'lo' ? 'ທະບຽນຕຳແໜ່ງງານ' : 'Job Position Registry', accent: 'amber' }
        ]}
      />

      {activeTab === 'departments' && (
        <div className="space-y-6">
          {/* Executive Management separate classification card */}
          {executiveUnit && (
            <div className={`border rounded-xl p-5 flex flex-wrap items-center justify-between gap-4 shadow-[0_1px_2px_rgba(11,36,71,0.04)] ${CARD_GRID_TONES.blue.surface}`}>
              <div className="space-y-1">
                <div className={`flex items-center gap-2 text-xs font-medium ${CARD_GRID_TONES.blue.accentText}`}>
                  <Building2 className="w-4 h-4 text-[#0755AD] dark:text-sky-400" />
                  <span>{lang === 'lo' ? 'ໜ່ວຍງານບໍລິຫານລະດັບສູງ (ແຍກອອກຈາກ 5 ພະແນກ)' : 'Executive Management Unit (Separate Classification)'}</span>
                </div>
                <div className={`text-lg font-bold ${CARD_GRID_TONES.blue.valueText}`}>
                  {executiveUnit.nameLo} <span className="font-mono-tabular text-sm text-[#0755AD] dark:text-sky-400">({executiveUnit.code})</span>
                </div>
                <div className="text-xs text-slate-700 dark:text-slate-300">
                  {executiveUnit.nameEn} · {employees.filter((e) => e.departmentId === executiveUnit.departmentId).length}{' '}
                  {lang === 'lo' ? 'ລາຍການໃນຖານຂໍ້ມູນ' : 'active DB records'}
                </div>
              </div>
              <div className="flex items-center gap-3">
                <StatusBadge status={executiveUnit.approvalStatus} />
                {canManageOrg && executiveUnit.approvalStatus === 'NEEDS_APPROVAL' && (
                  <Button size="sm" onClick={() => handleApproveProvisionalBod(executiveUnit)}>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{lang === 'lo' ? 'ອະນຸມັດລະຫັດ BOD' : 'Approve BOD Code'}</span>
                  </Button>
                )}
              </div>
            </div>
          )}

          <DataTable
            data={departments}
            keyExtractor={(u) => u.id}
            columns={[
              {
                key: 'code',
                header: lang === 'lo' ? 'ລະຫັດ' : 'Code',
                sortValue: (u) => u.code,
                render: (u) => <span className="font-mono-tabular font-semibold text-[#0755AD]">{u.code}</span>
              },
              {
                key: 'nameLo',
                header: lang === 'lo' ? 'ຊື່ພະແນກ (ພາສາລາວ)' : 'Department (Lao)',
                render: (u) => <span className="font-lao font-medium">{u.nameLo}</span>
              },
              {
                key: 'nameEn',
                header: lang === 'lo' ? 'ຊື່ພະແນກ (ພາສາອັງກິດ)' : 'Department (English)',
                render: (u) => u.nameEn
              },
              {
                key: 'count',
                header: lang === 'lo' ? 'ຈຳນວນພະນັກງານ' : 'Employees (DB)',
                align: 'right',
                sortValue: (u) => employees.filter((e) => e.departmentId === u.departmentId).length,
                render: (u) => employees.filter((e) => e.departmentId === u.departmentId).length
              },
              {
                key: 'status',
                header: t('common.status'),
                render: (u) => <StatusBadge status={u.approvalStatus} />
              }
            ]}
          />

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold flex items-center gap-2">
                <MapPin className="w-4 h-4 text-[#0755AD]" />
                <span>{lang === 'lo' ? 'ທະບຽນຫ້ອງການ' : 'Offices Registry'}</span>
              </h2>
              {canManageOrg && (
                <Button size="sm" variant="outline" onClick={() => setOfficeModalOpen(true)}>
                  <Plus className="w-4 h-4" />
                  <span>{t('common.create')}</span>
                </Button>
              )}
            </div>
            <DataTable
              data={scopedOffices}
              keyExtractor={(o) => o.id}
              emptyTitle={t('common.noData')}
              columns={[
                { key: 'code', header: lang === 'lo' ? 'ລະຫັດ' : 'Code', render: (o) => <span className="font-mono-tabular font-semibold">{o.code}</span> },
                { key: 'name', header: lang === 'lo' ? 'ຫ້ອງການ' : 'Office', render: (o) => (lang === 'lo' ? o.nameLo : o.nameEn) },
                { key: 'dept', header: t('common.department'), render: (o) => formatDepartmentCode(o.departmentId) },
                { key: 'addr', header: lang === 'lo' ? 'ທີ່ຢູ່' : 'Address', render: (o) => o.address },
                { key: 'status', header: t('common.status'), render: (o) => <StatusBadge status={o.status} /> }
              ]}
            />
          </div>
        </div>
      )}

      {activeTab === 'org-chart' && (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <div className="text-xs text-slate-700 dark:text-slate-300">
              {lang === 'lo'
                ? 'ຜັງອົງກອນແບບໂຕ້ຕອບ — ປ້ອງກັນການລາຍງານວົນກັບອັດຕະໂນມັດ'
                : 'Interactive Organization Chart — Circular reporting relationships are blocked automatically'}
            </div>
            {canManageOrg && (
              <Button size="sm" onClick={() => setRelModalOpen(true)}>
                <GitBranch className="w-4 h-4" />
                <span>{lang === 'lo' ? 'ກຳນົດສາຍລາຍງານ' : 'Configure Reporting Line'}</span>
              </Button>
            )}
          </div>

          {/* Interactive Visual Organizational Hierarchy Tree Diagram */}
          <OrgHierarchyTree
            lang={lang}
            units={scopedUnits}
            relationships={scopedRelationships}
            employees={employees}
            positions={scopedPositions}
            offices={scopedOffices}
            canManageOrg={canManageOrg}
            onConfigureReporting={(unitId) => {
              setRelForm((prev) => ({ ...prev, unitId }));
              setRelModalOpen(true);
            }}
            onApproveUnit={handleApproveProvisionalBod}
          />

          <DataTable
            data={scopedRelationships}
            keyExtractor={(r) => r.id}
            emptyTitle={t('common.noData')}
            columns={[
              {
                key: 'unit',
                header: lang === 'lo' ? 'ໜ່ວຍງານ' : 'Unit',
                render: (r) => {
                  const code = formatDepartmentCode(r.unitId);
                  const unitRec = units.find((u) => u.id === r.unitId || u.code === code);
                  const theme = getOrgNodeTheme(code, unitRec?.unitType);
                  return (
                    <span className="inline-flex items-center gap-2 font-mono-tabular font-semibold text-slate-900 dark:text-slate-100">
                      <span aria-hidden="true" className="w-2.5 h-2.5 rounded-xs shrink-0" style={{ backgroundColor: theme.swatchHex }} />
                      <span>{code}</span>
                    </span>
                  );
                }
              },
              {
                key: 'parent',
                header: lang === 'lo' ? 'ລາຍງານຕໍ່' : 'Reports To',
                render: (r) => {
                  const code = formatDepartmentCode(r.reportsToUnitId);
                  const unitRec = units.find((u) => u.id === r.reportsToUnitId || u.code === code);
                  const theme = getOrgNodeTheme(code, unitRec?.unitType);
                  return (
                    <span className="inline-flex items-center gap-2 font-mono-tabular font-medium text-slate-800 dark:text-slate-200">
                      <span aria-hidden="true" className="w-2.5 h-2.5 rounded-xs shrink-0" style={{ backgroundColor: theme.swatchHex }} />
                      <span>{code}</span>
                    </span>
                  );
                }
              },
              { key: 'date', header: t('common.effectiveDate'), render: (r) => <span className="font-mono-tabular">{r.effectiveDate}</span> },
              { key: 'status', header: t('common.status'), render: (r) => <StatusBadge status={r.approvalStatus} /> }
            ]}
          />
        </div>
      )}

      {activeTab === 'positions' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold flex items-center gap-2">
              <Briefcase className="w-4 h-4 text-[#0755AD]" />
              <span>{t('hrmSub.positions')}</span>
            </h2>
            {canManageOrg && (
              <Button size="sm" onClick={() => setPosModalOpen(true)}>
                <Plus className="w-4 h-4" />
                <span>{t('common.create')}</span>
              </Button>
            )}
          </div>
          <DataTable
            data={scopedPositions}
            keyExtractor={(p) => p.id}
            emptyTitle={t('common.noData')}
            columns={[
              { key: 'code', header: lang === 'lo' ? 'ລະຫັດ' : 'Code', sortValue: (p) => p.code, render: (p) => <span className="font-mono-tabular font-semibold">{p.code}</span> },
              { key: 'dept', header: t('common.department'), render: (p) => formatDepartmentCode(p.departmentId) },
              { key: 'title', header: lang === 'lo' ? 'ຊື່ຕຳແໜ່ງ' : 'Title', render: (p) => (lang === 'lo' ? p.titleLo : p.titleEn) },
              { key: 'level', header: lang === 'lo' ? 'ລະດັບ' : 'Level', render: (p) => <span className="font-mono-tabular">{p.levelCode}</span> },
              { key: 'cap', header: lang === 'lo' ? 'ອັດຕາກຳລັງ' : 'Cap', align: 'right', render: (p) => p.headcountCap ?? '—' },
              { key: 'status', header: t('common.status'), render: (p) => <StatusBadge status={p.status} /> }
            ]}
          />
        </div>
      )}

      {/* Modals */}
      <Modal
        open={posModalOpen}
        onClose={() => setPosModalOpen(false)}
        title={lang === 'lo' ? 'ສ້າງຕຳແໜ່ງງານໃໝ່' : 'Create Job Position'}
      >
        <form onSubmit={handleCreatePosition} className="space-y-4">
          <Select
            label={t('common.department')}
            value={posForm.departmentId}
            onChange={(e) => setPosForm({ ...posForm, departmentId: e.target.value })}
            options={units.map((u) => ({ value: u.departmentId, label: `${u.code} · ${lang === 'lo' ? u.nameLo : u.nameEn}` }))}
          />
          <Input label={lang === 'lo' ? 'ລະຫັດຕຳແໜ່ງ' : 'Position Code'} required value={posForm.code} onChange={(e) => setPosForm({ ...posForm, code: e.target.value })} placeholder="FIN-MGR" />
          <Input label={lang === 'lo' ? 'ຊື່ຕຳແໜ່ງ (ພາສາລາວ)' : 'Title (Lao)'} required value={posForm.titleLo} onChange={(e) => setPosForm({ ...posForm, titleLo: e.target.value })} />
          <Input label={lang === 'lo' ? 'ຊື່ຕຳແໜ່ງ (ພາສາອັງກິດ)' : 'Title (English)'} value={posForm.titleEn} onChange={(e) => setPosForm({ ...posForm, titleEn: e.target.value })} />
          <div className="grid grid-cols-2 gap-3">
            <Input label={lang === 'lo' ? 'ລະດັບຕຳແໜ່ງ' : 'Level'} value={posForm.levelCode} onChange={(e) => setPosForm({ ...posForm, levelCode: e.target.value })} />
            <Input label={lang === 'lo' ? 'ອັດຕາກຳລັງສູງສຸດ' : 'Headcount Cap'} type="number" value={posForm.headcountCap} onChange={(e) => setPosForm({ ...posForm, headcountCap: e.target.value })} />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setPosModalOpen(false)}>{t('common.cancel')}</Button>
            <Button type="submit">{t('common.save')}</Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={officeModalOpen}
        onClose={() => setOfficeModalOpen(false)}
        title={lang === 'lo' ? 'ເພີ່ມຫ້ອງການໃໝ່' : 'Create Office'}
      >
        <form onSubmit={handleCreateOffice} className="space-y-4">
          <Select
            label={t('common.department')}
            value={officeForm.departmentId}
            onChange={(e) => setOfficeForm({ ...officeForm, departmentId: e.target.value })}
            options={units.map((u) => ({ value: u.departmentId, label: `${u.code} · ${lang === 'lo' ? u.nameLo : u.nameEn}` }))}
          />
          <Input label={lang === 'lo' ? 'ລະຫັດຫ້ອງການ' : 'Office Code'} required value={officeForm.code} onChange={(e) => setOfficeForm({ ...officeForm, code: e.target.value })} placeholder="VTE-HQ-01" />
          <Input label={lang === 'lo' ? 'ຊື່ຫ້ອງການ (ພາສາລາວ)' : 'Name (Lao)'} required value={officeForm.nameLo} onChange={(e) => setOfficeForm({ ...officeForm, nameLo: e.target.value })} />
          <Input label={lang === 'lo' ? 'ຊື່ຫ້ອງການ (ພາສາອັງກິດ)' : 'Name (English)'} value={officeForm.nameEn} onChange={(e) => setOfficeForm({ ...officeForm, nameEn: e.target.value })} />
          <Input label={lang === 'lo' ? 'ທີ່ຢູ່' : 'Address'} value={officeForm.address} onChange={(e) => setOfficeForm({ ...officeForm, address: e.target.value })} />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setOfficeModalOpen(false)}>{t('common.cancel')}</Button>
            <Button type="submit">{t('common.save')}</Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={relModalOpen}
        onClose={() => setRelModalOpen(false)}
        title={lang === 'lo' ? 'ກຳນົດສາຍລາຍງານ' : 'Configure Reporting Line'}
      >
        <form onSubmit={handleCreateRelationship} className="space-y-4">
          <Select
            label={lang === 'lo' ? 'ໜ່ວຍງານສັງກັດ' : 'Subordinate Unit'}
            value={relForm.unitId}
            onChange={(e) => setRelForm({ ...relForm, unitId: e.target.value })}
            options={units.map((u) => ({ value: u.id, label: `${u.code} · ${lang === 'lo' ? u.nameLo : u.nameEn}` }))}
          />
          <Select
            label={lang === 'lo' ? 'ລາຍງານຕໍ່ໜ່ວຍງານ' : 'Reports To Unit'}
            value={relForm.reportsToUnitId}
            onChange={(e) => setRelForm({ ...relForm, reportsToUnitId: e.target.value })}
            options={units.map((u) => ({ value: u.id, label: `${u.code} · ${lang === 'lo' ? u.nameLo : u.nameEn}` }))}
          />
          <Input label={t('common.effectiveDate')} type="date" value={relForm.effectiveDate} onChange={(e) => setRelForm({ ...relForm, effectiveDate: e.target.value })} />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setRelModalOpen(false)}>{t('common.cancel')}</Button>
            <Button type="submit">{t('common.save')}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
