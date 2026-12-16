import React from 'react';
import {
  Archive,
  Calculator,
  Check,
  CheckCircle2,
  Plus,
  RotateCcw,
  Save,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2
} from 'lucide-react';
import { Button, Input, Modal, Select, StatusBadge } from '../../components/ui';
import { useToast } from '../../hooks/useToast';
import { saveScopedDoc, updateScopedDoc, writeAuditLog } from '../../services/firestoreService';
import { formatDays } from '../../utils/laoLabels';
import {
  LHSE_LEAVE_POLICY_PRESETS,
  buildSanitizedLeaveTypePayload,
  computeAccrualRatePerPeriod,
  formatExpiryMonth,
  normalizeLeavePolicy,
  simulateLeaveAccrual,
  translateAccrualFrequency,
  translateGenderScope,
  type NormalizedLeavePolicy
} from '../../utils/leavePolicyMatrix';
import type {
  LanguageCode,
  LeaveAccrualFrequency,
  LeaveGenderScope,
  LeaveTenureBonusTier,
  LeaveTypeRecord,
  UserProfile
} from '../../types/enterprise';

type MatrixFilter = 'ALL' | 'APPROVED' | 'NEEDS_APPROVAL' | 'CARRY_OVER' | 'ARCHIVED';

interface RowDraft {
  annualEntitlementDays: number;
  accrualFrequency: LeaveAccrualFrequency;
  maxCarryOverDays: number;
  carryOverExpiryMonth: number;
  probationWaitingDays: number;
  prorateOnHire: boolean;
  maxConsecutiveDays: number;
  requiresDocumentAfterDays: number;
  allowPartialDay: boolean;
  isPaid: boolean;
}

interface PolicyFormState {
  id: string | null;
  code: string;
  nameLo: string;
  nameEn: string;
  annualEntitlementDays: string;
  isPaid: boolean;
  allowPartialDay: boolean;
  accrualFrequency: LeaveAccrualFrequency;
  prorateOnHire: boolean;
  probationWaitingDays: string;
  maxCarryOverDays: string;
  carryOverExpiryMonth: string;
  maxConsecutiveDays: string;
  requiresDocumentAfterDays: string;
  genderScope: LeaveGenderScope;
  effectiveDate: string;
  notes: string;
  tenureBonusTiers: LeaveTenureBonusTier[];
}

const EMPTY_FORM: PolicyFormState = {
  id: null,
  code: '',
  nameLo: '',
  nameEn: '',
  annualEntitlementDays: '15',
  isPaid: true,
  allowPartialDay: true,
  accrualFrequency: 'MONTHLY',
  prorateOnHire: true,
  probationWaitingDays: '90',
  maxCarryOverDays: '5',
  carryOverExpiryMonth: '3',
  maxConsecutiveDays: '15',
  requiresDocumentAfterDays: '0',
  genderScope: 'ALL',
  effectiveDate: new Date().toISOString().slice(0, 10),
  notes: '',
  tenureBonusTiers: []
};

export const LeavePolicyMatrix: React.FC<{
  profile: UserProfile;
  lang: LanguageCode;
  leaveTypes: LeaveTypeRecord[];
  canApproveHr: boolean;
}> = ({ profile, lang, leaveTypes, canApproveHr }) => {
  const { pushToast } = useToast();
  const isLo = lang === 'lo';

  const normalizedPolicies = React.useMemo(
    () =>
      leaveTypes
        .map(normalizeLeavePolicy)
        .sort((a, b) => {
          if (a.status !== b.status) return a.status === 'ACTIVE' ? -1 : 1;
          return a.code.localeCompare(b.code);
        }),
    [leaveTypes]
  );

  const [search, setSearch] = React.useState('');
  const [filter, setFilter] = React.useState<MatrixFilter>('ALL');
  const [drafts, setDrafts] = React.useState<Record<string, RowDraft>>({});
  const [savingIds, setSavingIds] = React.useState<Record<string, boolean>>({});
  const [loadingPresets, setLoadingPresets] = React.useState(false);

  // Simulator state
  const [simOpen, setSimOpen] = React.useState(true);
  const [simPolicyId, setSimPolicyId] = React.useState<string>('');
  const [simTenureYears, setSimTenureYears] = React.useState<number>(3);
  const [simHireMonth, setSimHireMonth] = React.useState<number>(0); // 0 = prior year
  const [simPriorUnused, setSimPriorUnused] = React.useState<number>(7);

  // Full Policy Editor modal state
  const [editorOpen, setEditorOpen] = React.useState(false);
  const [form, setForm] = React.useState<PolicyFormState>(EMPTY_FORM);
  const [savingForm, setSavingForm] = React.useState(false);

  // Keep selected simulation policy valid
  React.useEffect(() => {
    const active = normalizedPolicies.filter((p) => p.status === 'ACTIVE');
    if (active.length === 0) {
      setSimPolicyId('');
      return;
    }
    if (!simPolicyId || !active.some((p) => p.id === simPolicyId)) {
      const annual = active.find((p) => p.code === 'ANNUAL') || active[0];
      setSimPolicyId(annual.id);
    }
  }, [normalizedPolicies, simPolicyId]);

  const getEffectiveRow = React.useCallback(
    (policy: NormalizedLeavePolicy): NormalizedLeavePolicy => {
      const d = drafts[policy.id];
      if (!d) return policy;
      const rate = computeAccrualRatePerPeriod(d.annualEntitlementDays, d.accrualFrequency);
      return {
        ...policy,
        annualEntitlementDays: d.annualEntitlementDays,
        accrualFrequency: d.accrualFrequency,
        accrualRatePerPeriod: rate,
        maxCarryOverDays: d.maxCarryOverDays,
        carryOverExpiryMonth: d.carryOverExpiryMonth,
        probationWaitingDays: d.probationWaitingDays,
        prorateOnHire: d.prorateOnHire,
        maxConsecutiveDays: d.maxConsecutiveDays,
        requiresDocumentAfterDays: d.requiresDocumentAfterDays,
        allowPartialDay: d.allowPartialDay,
        isPaid: d.isPaid
      };
    },
    [drafts]
  );

  const patchDraft = (policy: NormalizedLeavePolicy, patch: Partial<RowDraft>) => {
    setDrafts((prev) => {
      const base: RowDraft = prev[policy.id] || {
        annualEntitlementDays: policy.annualEntitlementDays,
        accrualFrequency: policy.accrualFrequency,
        maxCarryOverDays: policy.maxCarryOverDays,
        carryOverExpiryMonth: policy.carryOverExpiryMonth,
        probationWaitingDays: policy.probationWaitingDays,
        prorateOnHire: policy.prorateOnHire,
        maxConsecutiveDays: policy.maxConsecutiveDays,
        requiresDocumentAfterDays: policy.requiresDocumentAfterDays,
        allowPartialDay: policy.allowPartialDay,
        isPaid: policy.isPaid
      };
      return { ...prev, [policy.id]: { ...base, ...patch } };
    });
  };

  const dirtyIds = Object.keys(drafts);

  const filteredPolicies = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return normalizedPolicies.filter((p) => {
      if (filter === 'ARCHIVED') {
        if (p.status !== 'ARCHIVED') return false;
      } else {
        if (p.status === 'ARCHIVED') return false;
        if (filter === 'APPROVED' && p.approvalStatus !== 'APPROVED') return false;
        if (filter === 'NEEDS_APPROVAL' && p.approvalStatus !== 'NEEDS_APPROVAL') return false;
        if (filter === 'CARRY_OVER' && p.maxCarryOverDays <= 0) return false;
      }
      if (q) {
        const hay = `${p.code} ${p.nameLo} ${p.nameEn} ${p.notes}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [normalizedPolicies, filter, search]);

  const activePolicies = React.useMemo(
    () => normalizedPolicies.filter((p) => p.status === 'ACTIVE'),
    [normalizedPolicies]
  );

  const metrics = React.useMemo(() => {
    const approvedCount = activePolicies.filter((p) => p.approvalStatus === 'APPROVED').length;
    const pendingCount = activePolicies.filter((p) => p.approvalStatus === 'NEEDS_APPROVAL').length;
    const paidAnnualTotal = activePolicies
      .filter((p) => p.isPaid && p.accrualFrequency !== 'PER_EVENT')
      .reduce((acc, p) => acc + p.annualEntitlementDays, 0);
    const carryOverEnabled = activePolicies.filter((p) => p.maxCarryOverDays > 0).length;
    const tenureBonusCount = activePolicies.filter((p) => p.tenureBonusTiers.length > 0).length;
    return {
      activeCount: activePolicies.length,
      approvedCount,
      pendingCount,
      paidAnnualTotal,
      carryOverEnabled,
      tenureBonusCount
    };
  }, [activePolicies]);

  const selectedSimPolicy = React.useMemo(() => {
    const base = activePolicies.find((p) => p.id === simPolicyId) || activePolicies[0] || null;
    return base ? getEffectiveRow(base) : null;
  }, [activePolicies, simPolicyId, getEffectiveRow]);

  const simulation = React.useMemo(() => {
    if (!selectedSimPolicy) return null;
    return simulateLeaveAccrual({
      policy: selectedSimPolicy,
      tenureYears: simTenureYears,
      hireMonthInYear: simHireMonth,
      priorYearUnusedDays: simPriorUnused,
      lang
    });
  }, [selectedSimPolicy, simTenureYears, simHireMonth, simPriorUnused, lang]);

  const saveRowDraft = async (policy: NormalizedLeavePolicy) => {
    if (!canApproveHr) return;
    const draft = drafts[policy.id];
    if (!draft) return;

    const rawRecord = leaveTypes.find((r) => r.id === policy.id);
    if (!rawRecord) return;

    setSavingIds((prev) => ({ ...prev, [policy.id]: true }));
    try {
      const now = new Date().toISOString();
      const sanitized = buildSanitizedLeaveTypePayload({
        ...policy,
        ...draft,
        id: rawRecord.id,
        departmentId: rawRecord.departmentId || profile.departmentId || 'ADM-FIN',
        createdAt: rawRecord.createdAt,
        createdBy: rawRecord.createdBy,
        updatedAt: now,
        version: (rawRecord.version || 1) + 1
      });

      const {
        id: _id,
        organizationId: _org,
        departmentId: _dept,
        createdAt: _createdAt,
        createdBy: _createdBy,
        ...updateFields
      } = sanitized;

      await updateScopedDoc('leave_types', rawRecord.id, updateFields);
      await writeAuditLog(
        profile,
        'LEAVE_POLICY_UPDATED',
        'LEAVE_TYPE',
        rawRecord.id,
        'SUCCESS',
        `${sanitized.code}: ${sanitized.annualEntitlementDays}d (${sanitized.accrualFrequency}), carryOver=${sanitized.maxCarryOverDays}d`
      ).catch(() => {});

      setDrafts((prev) => {
        const next = { ...prev };
        delete next[policy.id];
        return next;
      });
      pushToast(
        'success',
        isLo
          ? `ບັນທຶກກົດເກນນະໂຍບາຍ ${sanitized.code} ສຳເລັດແລ້ວ`
          : `Saved leave policy rules for ${sanitized.code}`
      );
    } catch (err) {
      pushToast(
        'error',
        err instanceof Error
          ? err.message
          : isLo
          ? 'ບໍ່ສາມາດບັນທຶກນະໂຍບາຍໄດ້'
          : 'Failed to save leave policy'
      );
    } finally {
      setSavingIds((prev) => ({ ...prev, [policy.id]: false }));
    }
  };

  const handleSaveAllDirty = async () => {
    for (const id of dirtyIds) {
      const pol = normalizedPolicies.find((p) => p.id === id);
      if (pol) {
        await saveRowDraft(pol);
      }
    }
  };

  const handleToggleApproval = async (policy: NormalizedLeavePolicy) => {
    if (!canApproveHr) return;
    const rawRecord = leaveTypes.find((r) => r.id === policy.id);
    if (!rawRecord) return;

    const nextApproval: 'APPROVED' | 'NEEDS_APPROVAL' =
      policy.approvalStatus === 'APPROVED' ? 'NEEDS_APPROVAL' : 'APPROVED';
    setSavingIds((prev) => ({ ...prev, [policy.id]: true }));
    try {
      const now = new Date().toISOString();
      const effective = getEffectiveRow(policy);
      const sanitized = buildSanitizedLeaveTypePayload({
        ...effective,
        id: rawRecord.id,
        departmentId: rawRecord.departmentId || profile.departmentId || 'ADM-FIN',
        approvalStatus: nextApproval,
        approvedBy: nextApproval === 'APPROVED' ? profile.uid : rawRecord.approvedBy,
        createdAt: rawRecord.createdAt,
        createdBy: rawRecord.createdBy,
        updatedAt: now,
        version: (rawRecord.version || 1) + 1
      });
      const {
        id: _id,
        organizationId: _org,
        departmentId: _dept,
        createdAt: _createdAt,
        createdBy: _createdBy,
        ...updateFields
      } = sanitized;
      await updateScopedDoc('leave_types', rawRecord.id, updateFields);
      await writeAuditLog(
        profile,
        nextApproval === 'APPROVED' ? 'LEAVE_POLICY_APPROVED' : 'LEAVE_POLICY_REVERTED',
        'LEAVE_TYPE',
        rawRecord.id,
        'SUCCESS',
        `${policy.code} -> ${nextApproval}`
      ).catch(() => {});
      pushToast(
        'success',
        nextApproval === 'APPROVED'
          ? isLo
            ? `ອະນຸມັດນະໂຍບາຍ ${policy.code} ແລ້ວ`
            : `Approved leave policy ${policy.code}`
          : isLo
          ? `ປ່ຽນສະຖານະ ${policy.code} ເປັນລໍຖ້າອະນຸມັດ`
          : `Reverted ${policy.code} to pending approval`
      );
    } catch (err) {
      pushToast(
        'error',
        err instanceof Error
          ? err.message
          : isLo
          ? 'ອັບເດດສະຖານະບໍ່ສຳເລັດ'
          : 'Failed to update approval status'
      );
    } finally {
      setSavingIds((prev) => ({ ...prev, [policy.id]: false }));
    }
  };

  const handleToggleArchive = async (policy: NormalizedLeavePolicy) => {
    if (!canApproveHr) return;
    const rawRecord = leaveTypes.find((r) => r.id === policy.id);
    if (!rawRecord) return;
    const nextStatus: 'ACTIVE' | 'ARCHIVED' = policy.status === 'ACTIVE' ? 'ARCHIVED' : 'ACTIVE';
    setSavingIds((prev) => ({ ...prev, [policy.id]: true }));
    try {
      const now = new Date().toISOString();
      const sanitized = buildSanitizedLeaveTypePayload({
        ...policy,
        id: rawRecord.id,
        departmentId: rawRecord.departmentId || profile.departmentId || 'ADM-FIN',
        status: nextStatus,
        createdAt: rawRecord.createdAt,
        createdBy: rawRecord.createdBy,
        updatedAt: now,
        version: (rawRecord.version || 1) + 1
      });
      const {
        id: _id,
        organizationId: _org,
        departmentId: _dept,
        createdAt: _createdAt,
        createdBy: _createdBy,
        ...updateFields
      } = sanitized;
      await updateScopedDoc('leave_types', rawRecord.id, updateFields);
      await writeAuditLog(
        profile,
        nextStatus === 'ARCHIVED' ? 'LEAVE_POLICY_ARCHIVED' : 'LEAVE_POLICY_RESTORED',
        'LEAVE_TYPE',
        rawRecord.id,
        'SUCCESS',
        `${policy.code} -> ${nextStatus}`
      ).catch(() => {});
      pushToast(
        'success',
        nextStatus === 'ARCHIVED'
          ? isLo
            ? `ເກັບເຂົ້າຄັງນະໂຍບາຍ ${policy.code} ແລ້ວ`
            : `Archived policy ${policy.code}`
          : isLo
          ? `ກູ້ຄືນນະໂຍບາຍ ${policy.code} ແລ້ວ`
          : `Restored policy ${policy.code}`
      );
    } catch (err) {
      pushToast(
        'error',
        err instanceof Error ? err.message : isLo ? 'ດຳເນີນການບໍ່ສຳເລັດ' : 'Action failed'
      );
    } finally {
      setSavingIds((prev) => ({ ...prev, [policy.id]: false }));
    }
  };

  const handleLoadPresets = async () => {
    if (!canApproveHr || loadingPresets) return;
    const existingCodes = new Set(leaveTypes.map((lt) => (lt.code || '').trim().toUpperCase()));
    const missingPresets = LHSE_LEAVE_POLICY_PRESETS.filter((p) => !existingCodes.has(p.code));
    if (missingPresets.length === 0) {
      pushToast(
        'info',
        isLo
          ? 'ນະໂຍບາຍມາດຕະຖານທັງໝົດມີຢູ່ໃນລະບົບແລ້ວ'
          : 'All standard LHSE leave policy templates are already configured'
      );
      return;
    }

    setLoadingPresets(true);
    try {
      const now = new Date().toISOString();
      for (const preset of missingPresets) {
        const docId = `lt-${preset.code.toLowerCase()}-${Date.now().toString(36)}`;
        const payload = buildSanitizedLeaveTypePayload({
          id: docId,
          departmentId: profile.departmentId || 'ADM-FIN',
          code: preset.code,
          nameLo: preset.nameLo,
          nameEn: preset.nameEn,
          annualEntitlementDays: preset.annualEntitlementDays,
          allowPartialDay: preset.allowPartialDay,
          isPaid: preset.isPaid,
          accrualFrequency: preset.accrualFrequency,
          prorateOnHire: preset.prorateOnHire,
          probationWaitingDays: preset.probationWaitingDays,
          maxCarryOverDays: preset.maxCarryOverDays,
          carryOverExpiryMonth: preset.carryOverExpiryMonth,
          maxConsecutiveDays: preset.maxConsecutiveDays,
          requiresDocumentAfterDays: preset.requiresDocumentAfterDays,
          genderScope: preset.genderScope,
          tenureBonusTiers: preset.tenureBonusTiers,
          effectiveDate: now.slice(0, 10),
          notes: preset.notes,
          approvalStatus: 'NEEDS_APPROVAL',
          status: 'ACTIVE',
          createdAt: now,
          createdBy: profile.uid,
          version: 1
        });
        await saveScopedDoc('leave_types', payload.id, { ...payload });
      }
      await writeAuditLog(
        profile,
        'LEAVE_POLICY_PRESETS_LOADED',
        'LEAVE_TYPE',
        'presets',
        'SUCCESS',
        `Loaded ${missingPresets.length} standard Lao enterprise leave policies (${missingPresets.map((p) => p.code).join(', ')})`
      ).catch(() => {});
      pushToast(
        'success',
        isLo
          ? `ເພີ່ມນະໂຍບາຍມາດຕະຖານ ${missingPresets.length} ລາຍການສຳເລັດແລ້ວ (ລໍຖ້າອະນຸມັດ)`
          : `Added ${missingPresets.length} standard leave policy templates (pending HR approval)`
      );
    } catch (err) {
      pushToast(
        'error',
        err instanceof Error
          ? err.message
          : isLo
          ? 'ບໍ່ສາມາດໂຫຼດນະໂຍບາຍມາດຕະຖານໄດ້'
          : 'Failed to load standard policies'
      );
    } finally {
      setLoadingPresets(false);
    }
  };

  const openCreateModal = () => {
    setForm({
      ...EMPTY_FORM,
      effectiveDate: new Date().toISOString().slice(0, 10)
    });
    setEditorOpen(true);
  };

  const openEditModal = (policy: NormalizedLeavePolicy) => {
    const eff = getEffectiveRow(policy);
    setForm({
      id: eff.id,
      code: eff.code,
      nameLo: eff.nameLo,
      nameEn: eff.nameEn,
      annualEntitlementDays: String(eff.annualEntitlementDays),
      isPaid: eff.isPaid,
      allowPartialDay: eff.allowPartialDay,
      accrualFrequency: eff.accrualFrequency,
      prorateOnHire: eff.prorateOnHire,
      probationWaitingDays: String(eff.probationWaitingDays),
      maxCarryOverDays: String(eff.maxCarryOverDays),
      carryOverExpiryMonth: String(eff.carryOverExpiryMonth),
      maxConsecutiveDays: String(eff.maxConsecutiveDays),
      requiresDocumentAfterDays: String(eff.requiresDocumentAfterDays),
      genderScope: eff.genderScope,
      effectiveDate: eff.effectiveDate,
      notes: eff.notes,
      tenureBonusTiers: eff.tenureBonusTiers.map((t) => ({ ...t }))
    });
    setEditorOpen(true);
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canApproveHr || savingForm) return;
    if (!form.code.trim() || !form.nameLo.trim()) return;

    setSavingForm(true);
    try {
      const now = new Date().toISOString();
      const existingRaw = form.id ? leaveTypes.find((lt) => lt.id === form.id) : null;
      const docId = existingRaw
        ? existingRaw.id
        : `lt-${form.code.trim().toLowerCase().replace(/[^a-z0-9]/g, '') || 'pol'}-${Date.now().toString(36)}`;

      const payload = buildSanitizedLeaveTypePayload({
        id: docId,
        departmentId: existingRaw?.departmentId || profile.departmentId || 'ADM-FIN',
        code: form.code,
        nameLo: form.nameLo,
        nameEn: form.nameEn || form.nameLo,
        annualEntitlementDays: Number(form.annualEntitlementDays) || 0,
        allowPartialDay: form.allowPartialDay,
        isPaid: form.isPaid,
        accrualFrequency: form.accrualFrequency,
        prorateOnHire: form.prorateOnHire,
        probationWaitingDays: Number(form.probationWaitingDays) || 0,
        maxCarryOverDays: Number(form.maxCarryOverDays) || 0,
        carryOverExpiryMonth: Number(form.carryOverExpiryMonth) || 0,
        maxConsecutiveDays: Number(form.maxConsecutiveDays) || 0,
        requiresDocumentAfterDays: Number(form.requiresDocumentAfterDays) || 0,
        genderScope: form.genderScope,
        tenureBonusTiers: form.tenureBonusTiers,
        effectiveDate: form.effectiveDate,
        notes: form.notes,
        approvalStatus: existingRaw ? existingRaw.approvalStatus : 'NEEDS_APPROVAL',
        approvedBy: existingRaw?.approvedBy,
        status: existingRaw?.status || 'ACTIVE',
        createdAt: existingRaw?.createdAt || now,
        updatedAt: existingRaw ? now : undefined,
        createdBy: existingRaw?.createdBy || profile.uid,
        version: existingRaw ? (existingRaw.version || 1) + 1 : 1
      });

      if (existingRaw) {
        const {
          id: _id,
          organizationId: _org,
          departmentId: _dept,
          createdAt: _createdAt,
          createdBy: _createdBy,
          ...updateFields
        } = payload;
        await updateScopedDoc('leave_types', existingRaw.id, updateFields);
        await writeAuditLog(
          profile,
          'LEAVE_POLICY_UPDATED',
          'LEAVE_TYPE',
          existingRaw.id,
          'SUCCESS',
          `Updated full rule config for ${payload.code} (${payload.annualEntitlementDays}d, ${payload.tenureBonusTiers?.length || 0} tenure tiers)`
        ).catch(() => {});
        setDrafts((prev) => {
          const next = { ...prev };
          delete next[existingRaw.id];
          return next;
        });
        pushToast(
          'success',
          isLo
            ? `ອັບເດດນະໂຍບາຍ ${payload.code} ສຳເລັດແລ້ວ`
            : `Updated leave policy ${payload.code}`
        );
      } else {
        await saveScopedDoc('leave_types', payload.id, { ...payload });
        await writeAuditLog(
          profile,
          'LEAVE_POLICY_CREATED',
          'LEAVE_TYPE',
          payload.id,
          'SUCCESS',
          `Created leave policy ${payload.code} (${payload.annualEntitlementDays}d, ${payload.accrualFrequency})`
        ).catch(() => {});
        pushToast(
          'success',
          isLo
            ? `ສ້າງນະໂຍບາຍການລາ ${payload.code} ສຳເລັດແລ້ວ`
            : `Created leave policy ${payload.code}`
        );
      }
      setEditorOpen(false);
    } catch (err) {
      pushToast(
        'error',
        err instanceof Error
          ? err.message
          : isLo
          ? 'ບັນທຶກນະໂຍບາຍບໍ່ສຳເລັດ'
          : 'Failed to save leave policy'
      );
    } finally {
      setSavingForm(false);
    }
  };

  const monthExpiryOptions = React.useMemo(() => {
    const opts = [{ value: '0', label: isLo ? 'ບໍ່ໝົດອາຍຸ' : 'No Expiry' }];
    for (let m = 1; m <= 12; m += 1) {
      opts.push({ value: String(m), label: formatExpiryMonth(m, lang) });
    }
    return opts;
  }, [isLo, lang]);

  return (
    <div className="space-y-5">
      {/* 1. Policy Matrix Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
        <div className="space-y-0.5">
          <div className="text-xs font-medium text-slate-600 dark:text-slate-400">
            {isLo ? 'ນະໂຍບາຍທີ່ໃຊ້ງານຢູ່' : 'Active Leave Policies'}
          </div>
          <div className="text-xl font-bold text-[#0B2447] dark:text-white tabular-nums">
            {metrics.activeCount}
          </div>
          <div className="text-xs text-slate-600 dark:text-slate-400">
            {isLo
              ? `ອະນຸມັດແລ້ວ ${metrics.approvedCount} · ລໍຖ້າ ${metrics.pendingCount}`
              : `${metrics.approvedCount} approved · ${metrics.pendingCount} pending`}
          </div>
        </div>

        <div className="space-y-0.5 border-l border-slate-200 dark:border-slate-800 pl-4">
          <div className="text-xs font-medium text-slate-600 dark:text-slate-400">
            {isLo ? 'ສິດລາພັກຮັບເງິນເດືອນລວມ/ປີ' : 'Annual Paid Entitlement Pool'}
          </div>
          <div className="text-xl font-bold text-[#0755AD] dark:text-sky-400 tabular-nums">
            {formatDays(metrics.paidAnnualTotal, lang)}
          </div>
          <div className="text-xs text-slate-600 dark:text-slate-400">
            {isLo ? 'ບໍ່ລວມປະເພດລາຕາມເຫດການ' : 'Excludes per-event leave types'}
          </div>
        </div>

        <div className="space-y-0.5 lg:border-l border-slate-200 dark:border-slate-800 lg:pl-4">
          <div className="text-xs font-medium text-slate-600 dark:text-slate-400">
            {isLo ? 'ນະໂຍບາຍທີ່ອະນຸຍາດໂອນຍອດຂ້າມປີ' : 'Carry-Over Enabled'}
          </div>
          <div className="text-xl font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
            {metrics.carryOverEnabled}
          </div>
          <div className="text-xs text-slate-600 dark:text-slate-400">
            {isLo
              ? `ໂບນັດອາຍຸການ ${metrics.tenureBonusCount} ນະໂຍບາຍ`
              : `${metrics.tenureBonusCount} with tenure bonus tiers`}
          </div>
        </div>

        <div className="space-y-0.5 border-l border-slate-200 dark:border-slate-800 pl-4">
          <div className="text-xs font-medium text-slate-600 dark:text-slate-400">
            {isLo ? 'ການແກ້ໄຂທີ່ຍັງບໍ່ໄດ້ບັນທຶກ' : 'Pending Matrix Edits'}
          </div>
          <div className="text-xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
            {dirtyIds.length}
          </div>
          <div className="text-xs text-slate-600 dark:text-slate-400">
            {canApproveHr
              ? isLo
                ? 'ປັບຄ່າໃນຕາຕະລາງແລ້ວກົດບັນທຶກ'
                : 'Edit inline cells and click Save'
              : isLo
              ? 'ໂໝດເບິ່ງຢ່າງດຽວ (ສະເພາະຝ່າຍ HR ແກ້ໄຂ)'
              : 'Read-only (HR Admin required to edit)'}
          </div>
        </div>
      </div>

      {/* 2. Matrix Control Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-56">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={isLo ? 'ຄົ້ນຫາລະຫັດ ຫຼື ຊື່ນະໂຍບາຍ...' : 'Search code or policy...'}
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0755AD]/30"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              {(
                [
                  { id: 'ALL', label: isLo ? 'ທັງໝົດ' : 'All' },
                  { id: 'APPROVED', label: isLo ? 'ອະນຸມັດແລ້ວ' : 'Approved' },
                  { id: 'NEEDS_APPROVAL', label: isLo ? 'ລໍຖ້າອະນຸມັດ' : 'Pending' },
                  { id: 'CARRY_OVER', label: isLo ? 'ໂອນຍອດໄດ້' : 'Carry-Over' },
                  { id: 'ARCHIVED', label: isLo ? 'ເກັບເຂົ້າຄັງ' : 'Archived' }
                ] as Array<{ id: MatrixFilter; label: string }>
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    filter === tab.id
                      ? 'bg-white dark:bg-slate-900 text-[#0B2447] dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => setSimOpen((v) => !v)}
            >
              <Calculator className="w-3.5 h-3.5" />
              {simOpen
                ? isLo
                  ? 'ເຊື່ອງເຄື່ອງຈຳລອງການສະສົມ'
                  : 'Hide Accrual Simulator'
                : isLo
                ? 'ເປີດເຄື່ອງຈຳລອງການສະສົມ'
                : 'Open Accrual Simulator'}
            </Button>

            {canApproveHr && (
              <>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={handleLoadPresets}
                  disabled={loadingPresets}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  {loadingPresets
                    ? isLo
                      ? 'ກຳລັງໂຫຼດ...'
                      : 'Loading...'
                    : isLo
                    ? 'ໂຫຼດນະໂຍບາຍມາດຕະຖານລາວ'
                    : 'Load Standard Policies'}
                </Button>

                {dirtyIds.length > 0 && (
                  <Button size="sm" variant="secondary" onClick={handleSaveAllDirty}>
                    <Save className="w-3.5 h-3.5" />
                    {isLo
                      ? `ບັນທຶກທັງໝົດ (${dirtyIds.length})`
                      : `Save All (${dirtyIds.length})`}
                  </Button>
                )}

                <Button size="sm" onClick={openCreateModal}>
                  <Plus className="w-3.5 h-3.5" />
                  {isLo ? 'ເພີ່ມນະໂຍບາຍໃໝ່' : 'Add Leave Policy'}
                </Button>
              </>
            )}
          </div>
        </div>

        {/* 3. Interactive Matrix Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200">
                <th className="px-3 py-2.5 text-left font-semibold whitespace-nowrap">
                  {isLo ? 'ນະໂຍບາຍ / ລະຫັດ' : 'Policy & Code'}
                </th>
                <th className="px-2.5 py-2.5 text-right font-semibold whitespace-nowrap">
                  {isLo ? 'ສິດຕໍ່ປີ (ມື້)' : 'Annual (d)'}
                </th>
                <th className="px-2.5 py-2.5 text-left font-semibold whitespace-nowrap">
                  {isLo ? 'ຮູບແບບການສະສົມ' : 'Accrual Rule'}
                </th>
                <th className="px-2.5 py-2.5 text-left font-semibold whitespace-nowrap">
                  {isLo ? 'ໂອນຍອດຂ້າມປີ / ໝົດອາຍຸ' : 'Carry-Over & Expiry'}
                </th>
                <th className="px-2.5 py-2.5 text-left font-semibold whitespace-nowrap">
                  {isLo ? 'ທົດລອງງານ / ຄິດໄລ່ຕາມສັດສ່ວນ' : 'Probation & Prorate'}
                </th>
                <th className="px-2.5 py-2.5 text-left font-semibold whitespace-nowrap">
                  {isLo ? 'ສູງສຸດຕິດຕໍ່ກັນ / ໃບຢັ້ງຢືນ' : 'Max Run & Proof'}
                </th>
                <th className="px-2.5 py-2.5 text-center font-semibold whitespace-nowrap">
                  {isLo ? 'ຮັບເງິນ / ເຄິ່ງມື້' : 'Paid / Half'}
                </th>
                <th className="px-2.5 py-2.5 text-left font-semibold whitespace-nowrap">
                  {isLo ? 'ສະຖານະ' : 'Status'}
                </th>
                <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">
                  {isLo ? 'ຈັດການ' : 'Actions'}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {filteredPolicies.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-6 py-10 text-center">
                    <div className="max-w-md mx-auto space-y-2.5">
                      <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                        {isLo
                          ? 'ຍັງບໍ່ມີນະໂຍບາຍການລາພັກໃນໝວດນີ້'
                          : 'No leave policies match this filter'}
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-400">
                        {isLo
                          ? 'ເພີ່ມນະໂຍບາຍໃໝ່ ຫຼື ໂຫຼດຊຸດນະໂຍບາຍມາດຕະຖານກົດໝາຍແຮງງານລາວ ເພື່ອຕັ້ງຄ່າອັດຕາສະສົມ ແລະ ການໂອນຍອດ.'
                          : 'Create a custom leave policy or load the standard Lao Labor Law presets to configure accrual and carry-over rules.'}
                      </p>
                      {canApproveHr && leaveTypes.length === 0 && (
                        <div className="flex justify-center gap-2 pt-1">
                          <Button size="sm" variant="outline" onClick={handleLoadPresets} disabled={loadingPresets}>
                            <Sparkles className="w-3.5 h-3.5" />
                            {isLo ? 'ໂຫຼດນະໂຍບາຍມາດຕະຖານລາວ' : 'Load Standard Policies'}
                          </Button>
                          <Button size="sm" onClick={openCreateModal}>
                            <Plus className="w-3.5 h-3.5" />
                            {isLo ? 'ເພີ່ມນະໂຍບາຍໃໝ່' : 'Add Leave Policy'}
                          </Button>
                        </div>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                filteredPolicies.map((policy) => {
                  const row = getEffectiveRow(policy);
                  const isDirty = Boolean(drafts[policy.id]);
                  const isSaving = Boolean(savingIds[policy.id]);
                  const isSelectedForSim = simPolicyId === policy.id;
                  const editable = canApproveHr && policy.status === 'ACTIVE';

                  const periodUnit =
                    row.accrualFrequency === 'MONTHLY'
                      ? isLo
                        ? 'ມື້/ເດືອນ'
                        : 'd/mo'
                      : row.accrualFrequency === 'QUARTERLY'
                      ? isLo
                        ? 'ມື້/ໄຕມາດ'
                        : 'd/qtr'
                      : row.accrualFrequency === 'PER_EVENT'
                      ? isLo
                        ? 'ມື້/ຄັ້ງ'
                        : 'd/event'
                      : isLo
                      ? 'ມື້/ປີ'
                      : 'd/yr';

                  return (
                    <tr
                      key={policy.id}
                      className={`transition-colors ${
                        isDirty
                          ? 'bg-amber-50/50 dark:bg-amber-950/20'
                          : isSelectedForSim && simOpen
                          ? 'bg-blue-50/40 dark:bg-blue-950/20'
                          : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      {/* Col 1: Policy Name & Metadata */}
                      <td className="px-3 py-2.5 align-top min-w-[185px]">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {isLo ? row.nameLo : row.nameEn || row.nameLo}
                        </div>
                        <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-1.5">
                          <span className="font-mono font-semibold text-[#0755AD] dark:text-sky-400">
                            {row.code}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{translateGenderScope(row.genderScope, lang)}</span>
                          {row.tenureBonusTiers.length > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                                {isLo
                                  ? `ໂບນັດອາຍຸການ ${row.tenureBonusTiers.length} ຂັ້ນ`
                                  : `${row.tenureBonusTiers.length} tenure tier(s)`}
                              </span>
                            </>
                          )}
                        </div>
                      </td>

                      {/* Col 2: Annual Days */}
                      <td className="px-2.5 py-2.5 align-top text-right">
                        {editable ? (
                          <input
                            type="number"
                            min={0}
                            max={365}
                            step={0.5}
                            value={row.annualEntitlementDays}
                            onChange={(e) =>
                              patchDraft(policy, {
                                annualEntitlementDays: Math.max(0, Math.min(365, Number(e.target.value) || 0))
                              })
                            }
                            aria-label={`${row.code} annual entitlement days`}
                            className="w-16 px-2 py-1 text-right font-mono tabular-nums rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                          />
                        ) : (
                          <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                            {row.annualEntitlementDays}
                          </span>
                        )}
                      </td>

                      {/* Col 3: Accrual Method + Computed Rate */}
                      <td className="px-2.5 py-2.5 align-top min-w-[155px]">
                        {editable ? (
                          <select
                            value={row.accrualFrequency}
                            onChange={(e) =>
                              patchDraft(policy, {
                                accrualFrequency: e.target.value as LeaveAccrualFrequency
                              })
                            }
                            aria-label={`${row.code} accrual frequency`}
                            className="w-full px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 text-xs"
                          >
                            <option value="MONTHLY">{translateAccrualFrequency('MONTHLY', lang)}</option>
                            <option value="QUARTERLY">{translateAccrualFrequency('QUARTERLY', lang)}</option>
                            <option value="ANNUAL_UPFRONT">{translateAccrualFrequency('ANNUAL_UPFRONT', lang)}</option>
                            <option value="PER_EVENT">{translateAccrualFrequency('PER_EVENT', lang)}</option>
                          </select>
                        ) : (
                          <div className="font-medium text-slate-800 dark:text-slate-200">
                            {translateAccrualFrequency(row.accrualFrequency, lang)}
                          </div>
                        )}
                        <div className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-400 mt-1">
                          {row.accrualRatePerPeriod} {periodUnit}
                        </div>
                      </td>

                      {/* Col 4: Carry-Over Cap & Expiry */}
                      <td className="px-2.5 py-2.5 align-top min-w-[160px]">
                        {editable ? (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              min={0}
                              max={180}
                              step={0.5}
                              value={row.maxCarryOverDays}
                              onChange={(e) =>
                                patchDraft(policy, {
                                  maxCarryOverDays: Math.max(0, Math.min(180, Number(e.target.value) || 0))
                                })
                              }
                              aria-label={`${row.code} max carry-over days`}
                              title={isLo ? 'ຈຳນວນມື້ໂອນຍອດສູງສຸດ' : 'Max carry-over days'}
                              className="w-14 px-1.5 py-1 text-right font-mono tabular-nums rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                            />
                            <select
                              value={String(row.carryOverExpiryMonth)}
                              disabled={row.maxCarryOverDays <= 0}
                              onChange={(e) =>
                                patchDraft(policy, {
                                  carryOverExpiryMonth: Number(e.target.value) || 0
                                })
                              }
                              aria-label={`${row.code} carry-over expiry month`}
                              className="flex-1 min-w-[90px] px-1.5 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 text-[11px] disabled:opacity-50"
                            >
                              {monthExpiryOptions.map((o) => (
                                <option key={o.value} value={o.value}>
                                  {o.label}
                                </option>
                              ))}
                            </select>
                          </div>
                        ) : (
                          <div className="tabular-nums text-slate-800 dark:text-slate-200">
                            {row.maxCarryOverDays > 0
                              ? `${formatDays(row.maxCarryOverDays, lang)} · ${formatExpiryMonth(row.carryOverExpiryMonth, lang)}`
                              : isLo
                              ? 'ບໍ່ອະນຸຍາດໂອນຍອດ'
                              : 'No carry-over'}
                          </div>
                        )}
                      </td>

                      {/* Col 5: Probation Wait & Prorate */}
                      <td className="px-2.5 py-2.5 align-top min-w-[130px]">
                        {editable ? (
                          <div className="space-y-1">
                            <div className="flex items-center gap-1">
                              <input
                                type="number"
                                min={0}
                                max={730}
                                value={row.probationWaitingDays}
                                onChange={(e) =>
                                  patchDraft(policy, {
                                    probationWaitingDays: Math.max(0, Math.min(730, Math.round(Number(e.target.value) || 0)))
                                  })
                                }
                                aria-label={`${row.code} probation waiting days`}
                                className="w-16 px-1.5 py-1 text-right font-mono tabular-nums rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                              />
                              <span className="text-[11px] text-slate-600 dark:text-slate-400">
                                {isLo ? 'ມື້' : 'd'}
                              </span>
                            </div>
                            <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-700 dark:text-slate-300 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={row.prorateOnHire}
                                onChange={(e) => patchDraft(policy, { prorateOnHire: e.target.checked })}
                                className="rounded border-slate-300"
                              />
                              <span>{isLo ? 'ຄິດໄລ່ຕາມສັດສ່ວນ' : 'Prorate'}</span>
                            </label>
                          </div>
                        ) : (
                          <div className="text-slate-800 dark:text-slate-200 tabular-nums">
                            {row.probationWaitingDays > 0
                              ? `${row.probationWaitingDays} ${isLo ? 'ມື້' : 'days'}`
                              : isLo
                              ? 'ທັນທີ (0 ມື້)'
                              : 'Immediate (0d)'}
                            <div className="text-[11px] text-slate-600 dark:text-slate-400">
                              {row.prorateOnHire
                                ? isLo
                                  ? 'ຄິດໄລ່ຕາມສັດສ່ວນວັນເຂົ້າວຽກ'
                                  : 'Prorated on hire'
                                : isLo
                                ? 'ໃຫ້ສິດເຕັມ'
                                : 'Full grant'}
                            </div>
                          </div>
                        )}
                      </td>

                      {/* Col 6: Max Consecutive & Doc Proof Threshold */}
                      <td className="px-2.5 py-2.5 align-top min-w-[130px]">
                        {editable ? (
                          <div className="space-y-1">
                            <div className="flex items-center gap-1">
                              <span className="text-[11px] text-slate-600 dark:text-slate-400 w-10">
                                {isLo ? 'ສູງສຸດ:' : 'Max:'}
                              </span>
                              <input
                                type="number"
                                min={0}
                                max={365}
                                step={0.5}
                                value={row.maxConsecutiveDays}
                                onChange={(e) =>
                                  patchDraft(policy, {
                                    maxConsecutiveDays: Math.max(0, Math.min(365, Number(e.target.value) || 0))
                                  })
                                }
                                aria-label={`${row.code} max consecutive days`}
                                className="w-14 px-1.5 py-0.5 text-right font-mono tabular-nums rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                              />
                            </div>
                            <div className="flex items-center gap-1">
                              <span className="text-[11px] text-slate-600 dark:text-slate-400 w-10">
                                {isLo ? 'ແນບ >' : 'Doc >'}
                              </span>
                              <input
                                type="number"
                                min={0}
                                max={60}
                                step={1}
                                value={row.requiresDocumentAfterDays}
                                onChange={(e) =>
                                  patchDraft(policy, {
                                    requiresDocumentAfterDays: Math.max(0, Math.min(60, Number(e.target.value) || 0))
                                  })
                                }
                                aria-label={`${row.code} document required after days`}
                                className="w-14 px-1.5 py-0.5 text-right font-mono tabular-nums rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                              />
                            </div>
                          </div>
                        ) : (
                          <div className="text-slate-800 dark:text-slate-200 tabular-nums">
                            <div>
                              {isLo ? 'ສູງສຸດ' : 'Max'} {row.maxConsecutiveDays} {isLo ? 'ມື້' : 'd'}
                            </div>
                            <div className="text-[11px] text-slate-600 dark:text-slate-400">
                              {row.requiresDocumentAfterDays > 0
                                ? isLo
                                  ? `ແນບເອກະສານ > ${row.requiresDocumentAfterDays} ມື້`
                                  : `Doc proof > ${row.requiresDocumentAfterDays}d`
                                : isLo
                                ? 'ບໍ່ບັງຄັບແນບໃບຢັ້ງຢືນ'
                                : 'No doc required'}
                            </div>
                          </div>
                        )}
                      </td>

                      {/* Col 7: Paid & Partial Day Flags */}
                      <td className="px-2.5 py-2.5 align-top text-center">
                        {editable ? (
                          <div className="flex flex-col items-start gap-1 text-[11px]">
                            <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-700 dark:text-slate-300">
                              <input
                                type="checkbox"
                                checked={row.isPaid}
                                onChange={(e) => patchDraft(policy, { isPaid: e.target.checked })}
                                className="rounded border-slate-300"
                              />
                              <span>{isLo ? 'ຮັບເງິນ' : 'Paid'}</span>
                            </label>
                            <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-700 dark:text-slate-300">
                              <input
                                type="checkbox"
                                checked={row.allowPartialDay}
                                onChange={(e) => patchDraft(policy, { allowPartialDay: e.target.checked })}
                                className="rounded border-slate-300"
                              />
                              <span>{isLo ? 'ເຄິ່ງມື້' : 'Half-day'}</span>
                            </label>
                          </div>
                        ) : (
                          <div className="text-[11px] text-slate-700 dark:text-slate-300">
                            <div>{row.isPaid ? (isLo ? 'ຮັບເງິນເດືອນ' : 'Paid') : isLo ? 'ບໍ່ຮັບເງິນ' : 'Unpaid'}</div>
                            <div className="text-slate-500">
                              {row.allowPartialDay
                                ? isLo
                                  ? 'ລາເຄິ່ງມື້ໄດ້'
                                  : 'Half-day OK'
                                : isLo
                                ? 'ເຕັມມື້ເທົ່ານັ້ນ'
                                : 'Full-day only'}
                            </div>
                          </div>
                        )}
                      </td>

                      {/* Col 8: Status */}
                      <td className="px-2.5 py-2.5 align-top whitespace-nowrap">
                        <div className="space-y-1">
                          <StatusBadge status={policy.status === 'ARCHIVED' ? 'ARCHIVED' : policy.approvalStatus} />
                          <div className="text-[10px] text-slate-500 font-mono tabular-nums">
                            v{policy.version} · {policy.effectiveDate}
                          </div>
                        </div>
                      </td>

                      {/* Col 9: Row Actions */}
                      <td className="px-3 py-2.5 align-top text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1">
                          {isDirty && editable && (
                            <>
                              <button
                                type="button"
                                disabled={isSaving}
                                onClick={() => saveRowDraft(policy)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#0755AD] hover:bg-[#064590] text-white text-[11px] font-semibold cursor-pointer disabled:opacity-60"
                                title={isLo ? 'ບັນທຶກແຖວນີ້' : 'Save row changes'}
                              >
                                <Save className="w-3 h-3" />
                                <span>{isLo ? 'ບັນທຶກ' : 'Save'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setDrafts((prev) => {
                                    const next = { ...prev };
                                    delete next[policy.id];
                                    return next;
                                  })
                                }
                                className="p-1 rounded text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                                title={isLo ? 'ຍົກເລີກການແກ້ໄຂ' : 'Discard edits'}
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}

                          {policy.status === 'ACTIVE' && (
                            <button
                              type="button"
                              onClick={() => {
                                setSimPolicyId(policy.id);
                                setSimOpen(true);
                              }}
                              className={`p-1.5 rounded transition-colors cursor-pointer ${
                                isSelectedForSim && simOpen
                                  ? 'bg-blue-100 dark:bg-blue-900/50 text-[#0755AD] dark:text-sky-300'
                                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                              }`}
                              title={isLo ? 'ຈຳລອງການສະສົມ 12 ເດືອນ' : 'Simulate 12-month accrual'}
                            >
                              <Calculator className="w-3.5 h-3.5" />
                            </button>
                          )}

                          {canApproveHr && policy.status === 'ACTIVE' && (
                            <>
                              <button
                                type="button"
                                disabled={isSaving}
                                onClick={() => handleToggleApproval(policy)}
                                className={`p-1.5 rounded transition-colors cursor-pointer ${
                                  policy.approvalStatus === 'APPROVED'
                                    ? 'text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                                    : 'text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40'
                                }`}
                                title={
                                  policy.approvalStatus === 'APPROVED'
                                    ? isLo
                                      ? 'ອະນຸມັດແລ້ວ (ຄລິກເພື່ອກັບຄືນລໍຖ້າກວດສອບ)'
                                      : 'Approved (click to revert)'
                                    : isLo
                                    ? 'ອະນຸມັດນະໂຍບາຍນີ້'
                                    : 'Approve policy'
                                }
                              >
                                {policy.approvalStatus === 'APPROVED' ? (
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                ) : (
                                  <Check className="w-3.5 h-3.5" />
                                )}
                              </button>

                              <button
                                type="button"
                                onClick={() => openEditModal(policy)}
                                className="p-1.5 rounded text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                title={isLo ? 'ຕັ້ງຄ່າລະອຽດ & ໂບນັດອາຍຸການ' : 'Full settings & tenure bonuses'}
                              >
                                <SlidersHorizontal className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}

                          {canApproveHr && (
                            <button
                              type="button"
                              disabled={isSaving}
                              onClick={() => handleToggleArchive(policy)}
                              className="p-1.5 rounded text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                              title={
                                policy.status === 'ACTIVE'
                                  ? isLo
                                    ? 'ເກັບເຂົ້າຄັງ'
                                    : 'Archive policy'
                                  : isLo
                                  ? 'ກູ້ຄືນນະໂຍບາຍ'
                                  : 'Restore policy'
                              }
                            >
                              <Archive className="w-3.5 h-3.5" />
                            </button>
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
      </div>

      {/* 4. Interactive 12-Month Accrual & Carry-Over Simulator */}
      {simOpen && selectedSimPolicy && simulation && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
            <div>
              <h3 className="text-sm font-bold text-[#0B2447] dark:text-white flex items-center gap-2">
                <Calculator className="w-4 h-4 text-[#0755AD]" />
                <span>
                  {isLo
                    ? 'ເຄື່ອງຈຳລອງການສະສົມ ແລະ ໂອນຍອດວັນລາພັກ (12 ເດືອນ)'
                    : 'Interactive 12-Month Accrual & Carry-Over Simulator'}
                </span>
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                {isLo
                  ? 'ທົດສອບຜົນກະທົບຂອງກົດເກນທີ່ຕັ້ງຄ່າໄວ້ (ລວມທັງຄ່າທີ່ກຳລັງແກ້ໄຂ) ກ່ອນບັນທຶກໃຊ້ງານຈິງ'
                  : 'Preview monthly balance accrual, tenure bonuses, probation lockouts, and carry-over expiry using live matrix rules'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <select
                value={selectedSimPolicy.id}
                onChange={(e) => setSimPolicyId(e.target.value)}
                aria-label={isLo ? 'ເລືອກນະໂຍບາຍຈຳລອງ' : 'Select policy to simulate'}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 font-medium"
              >
                {activePolicies.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.code} — {isLo ? p.nameLo : p.nameEn || p.nameLo}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Scenario Controls */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300 flex justify-between">
                <span>{isLo ? 'ອາຍຸການເຮັດວຽກ (ປີ)' : 'Employee Tenure (Years)'}</span>
                <span className="font-mono font-bold text-[#0755AD] dark:text-sky-400 tabular-nums">
                  {simTenureYears} {isLo ? 'ປີ' : 'yrs'}
                </span>
              </label>
              <input
                type="range"
                min={0}
                max={20}
                step={1}
                value={simTenureYears}
                onChange={(e) => setSimTenureYears(Number(e.target.value))}
                className="w-full accent-[#0755AD]"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300 flex justify-between">
                <span>{isLo ? 'ຍອດຄົງເຫຼືອຈາກປີກ່ອນ (ມື້)' : 'Prior Year Unused Days'}</span>
                <span className="font-mono font-bold text-[#0755AD] dark:text-sky-400 tabular-nums">
                  {simPriorUnused} {isLo ? 'ມື້' : 'd'}
                </span>
              </label>
              <input
                type="range"
                min={0}
                max={30}
                step={1}
                value={simPriorUnused}
                onChange={(e) => setSimPriorUnused(Number(e.target.value))}
                className="w-full accent-[#0755AD]"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300 block">
                {isLo ? 'ຊ່ວງເວລາເຂົ້າເຮັດວຽກ' : 'Hire Timing'}
              </label>
              <select
                value={String(simHireMonth)}
                onChange={(e) => setSimHireMonth(Number(e.target.value))}
                className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              >
                <option value="0">{isLo ? 'ພະນັກງານປະຈຳ (ເຂົ້າກ່ອນປີນີ້)' : 'Existing Employee (Full Year)'}</option>
                {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((m) => (
                  <option key={m} value={String(m)}>
                    {isLo ? `ພະນັກງານໃໝ່ ເຂົ້າເດືອນ ${m}` : `New Hire — Month ${m}`}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Simulation Key Metrics */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
              <div className="text-[11px] text-slate-600 dark:text-slate-400">
                {isLo ? 'ສິດພື້ນຖານ + ໂບນັດອາຍຸການ' : 'Base + Tenure Bonus'}
              </div>
              <div className="text-sm font-bold text-slate-900 dark:text-white font-mono tabular-nums mt-0.5">
                {simulation.baseAnnualDays} + {simulation.tenureBonusDays} = {simulation.effectiveAnnualDays}{' '}
                {isLo ? 'ມື້' : 'd'}
              </div>
            </div>

            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
              <div className="text-[11px] text-slate-600 dark:text-slate-400">
                {isLo ? 'ໂອນຍອດໄດ້ຈິງ' : 'Applied Carry-Over'}
              </div>
              <div className="text-sm font-bold text-emerald-700 dark:text-emerald-400 font-mono tabular-nums mt-0.5">
                {formatDays(simulation.appliedCarryOverDays, lang)}
              </div>
            </div>

            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
              <div className="text-[11px] text-slate-600 dark:text-slate-400">
                {isLo ? 'ຍອດທີ່ເກີນເພດານ (ຕັດອອກ)' : 'Forfeited Over Cap'}
              </div>
              <div className="text-sm font-bold text-amber-700 dark:text-amber-400 font-mono tabular-nums mt-0.5">
                {formatDays(simulation.forfeitedCarryOverDays, lang)}
              </div>
            </div>

            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
              <div className="text-[11px] text-slate-600 dark:text-slate-400">
                {isLo ? 'ຍອດຄົງເຫຼືອທ້າຍປີ (ຖ້າບໍ່ລາ)' : 'Year-End Balance (Unused)'}
              </div>
              <div className="text-sm font-bold text-[#0755AD] dark:text-sky-400 font-mono tabular-nums mt-0.5">
                {formatDays(simulation.yearEndAvailableDays, lang)}
              </div>
            </div>
          </div>

          {/* 12-Month Breakdown Strip */}
          <div className="overflow-x-auto">
            <table className="w-full text-[11px] border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400">
                  <th className="py-1.5 pr-2 text-left font-semibold">{isLo ? 'ລາຍການ' : 'Metric'}</th>
                  {simulation.months.map((m) => (
                    <th key={m.month} className="py-1.5 px-1.5 text-right font-semibold tabular-nums">
                      {m.monthLabel}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                <tr>
                  <td className="py-1.5 pr-2 font-sans text-slate-700 dark:text-slate-300">
                    {isLo ? '+ ສະສົມປະຈຳເດືອນ' : '+ Monthly Grant'}
                  </td>
                  {simulation.months.map((m) => (
                    <td key={m.month} className="py-1.5 px-1.5 text-right text-emerald-700 dark:text-emerald-400">
                      {m.accruedThisMonth > 0 ? `+${m.accruedThisMonth}` : '—'}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-1.5 pr-2 font-sans text-slate-700 dark:text-slate-300">
                    {isLo ? 'ຍອດໂອນຂ້າມປີທີ່ໃຊ້ໄດ້' : 'Carry-Over Active'}
                  </td>
                  {simulation.months.map((m) => (
                    <td
                      key={m.month}
                      className={`py-1.5 px-1.5 text-right ${
                        m.carryOverExpired > 0
                          ? 'text-rose-600 dark:text-rose-400 line-through'
                          : 'text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {m.carryOverAvailable > 0 ? m.carryOverAvailable : m.carryOverExpired > 0 ? '0' : '—'}
                    </td>
                  ))}
                </tr>
                <tr className="bg-slate-50/70 dark:bg-slate-800/50 font-semibold">
                  <td className="py-1.5 pr-2 font-sans text-slate-900 dark:text-white">
                    {isLo ? 'ລວມສິດທີ່ໃຊ້ໄດ້' : 'Total Available'}
                  </td>
                  {simulation.months.map((m) => (
                    <td
                      key={m.month}
                      className={`py-1.5 px-1.5 text-right ${
                        m.eligibleForUse
                          ? 'text-[#0B2447] dark:text-white'
                          : 'text-slate-400 dark:text-slate-500'
                      }`}
                      title={
                        m.eligibleForUse
                          ? isLo
                            ? 'ມີສິດນຳໃຊ້'
                            : 'Eligible'
                          : isLo
                          ? 'ຢູ່ໃນໄລຍະທົດລອງງານ'
                          : 'In probation waiting period'
                      }
                    >
                      {m.totalAvailable}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
          {selectedSimPolicy.probationWaitingDays > 0 && (
            <p className="text-[11px] text-slate-600 dark:text-slate-400">
              {isLo
                ? `* ຕົວເລກສີຈາງໝາຍເຖິງເດືອນທີ່ຍັງຢູ່ໃນໄລຍະລໍຖ້າທົດລອງງານ (${selectedSimPolicy.probationWaitingDays} ມື້) · ຍອດໂອນຂ້າມປີໝົດອາຍຸ: ${formatExpiryMonth(selectedSimPolicy.carryOverExpiryMonth, lang)}`
                : `* Dimmed totals indicate months locked during probation (${selectedSimPolicy.probationWaitingDays}d) · Carry-over expiry: ${formatExpiryMonth(selectedSimPolicy.carryOverExpiryMonth, lang)}`}
            </p>
          )}
        </div>
      )}

      {/* 5. Full Policy & Tenure Bonus Configuration Modal */}
      <Modal
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        title={
          form.id
            ? isLo
              ? `ຕັ້ງຄ່ານະໂຍບາຍ ແລະ ກົດເກນສະສົມ: ${form.code}`
              : `Configure Leave Policy & Accrual Rules: ${form.code}`
            : isLo
            ? 'ສ້າງນະໂຍບາຍການລາພັກໃໝ່'
            : 'Create Leave Policy & Accrual Rule'
        }
      >
        <form onSubmit={handleSubmitForm} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Input
              label={isLo ? 'ລະຫັດນະໂຍບາຍ' : 'Policy Code'}
              value={form.code}
              onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
              placeholder="ANNUAL"
              required
            />
            <Input
              label={isLo ? 'ຊື່ພາສາລາວ' : 'Lao Name'}
              value={form.nameLo}
              onChange={(e) => setForm({ ...form, nameLo: e.target.value })}
              placeholder="ລາພັກປະຈຳປີ"
              required
            />
            <Input
              label={isLo ? 'ຊື່ພາສາອັງກິດ' : 'English Name'}
              value={form.nameEn}
              onChange={(e) => setForm({ ...form, nameEn: e.target.value })}
              placeholder="Annual Leave"
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Input
              label={isLo ? 'ສິດຕໍ່ປີ (ມື້)' : 'Annual Days'}
              type="number"
              min="0"
              max="365"
              step="0.5"
              value={form.annualEntitlementDays}
              onChange={(e) => setForm({ ...form, annualEntitlementDays: e.target.value })}
              required
            />
            <Select
              label={isLo ? 'ຮູບແບບການສະສົມ' : 'Accrual Frequency'}
              value={form.accrualFrequency}
              onChange={(e) => setForm({ ...form, accrualFrequency: e.target.value as LeaveAccrualFrequency })}
              options={[
                { value: 'MONTHLY', label: translateAccrualFrequency('MONTHLY', lang) },
                { value: 'QUARTERLY', label: translateAccrualFrequency('QUARTERLY', lang) },
                { value: 'ANNUAL_UPFRONT', label: translateAccrualFrequency('ANNUAL_UPFRONT', lang) },
                { value: 'PER_EVENT', label: translateAccrualFrequency('PER_EVENT', lang) }
              ]}
            />
            <Input
              label={isLo ? 'ໂອນຍອດສູງສຸດ (ມື້)' : 'Max Carry-Over (d)'}
              type="number"
              min="0"
              max="180"
              step="0.5"
              value={form.maxCarryOverDays}
              onChange={(e) => setForm({ ...form, maxCarryOverDays: e.target.value })}
            />
            <Select
              label={isLo ? 'ເດືອນໝົດອາຍຸຍອດໂອນ' : 'Carry-Over Expiry'}
              value={form.carryOverExpiryMonth}
              onChange={(e) => setForm({ ...form, carryOverExpiryMonth: e.target.value })}
              options={monthExpiryOptions}
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Input
              label={isLo ? 'ລໍຖ້າທົດລອງງານ (ມື້)' : 'Probation Wait (d)'}
              type="number"
              min="0"
              max="730"
              value={form.probationWaitingDays}
              onChange={(e) => setForm({ ...form, probationWaitingDays: e.target.value })}
            />
            <Input
              label={isLo ? 'ລາຕິດຕໍ່ກັນສູງສຸດ (ມື້)' : 'Max Consecutive (d)'}
              type="number"
              min="0"
              max="365"
              step="0.5"
              value={form.maxConsecutiveDays}
              onChange={(e) => setForm({ ...form, maxConsecutiveDays: e.target.value })}
            />
            <Input
              label={isLo ? 'ແນບໃບຢັ້ງຢືນເກີນ (ມື້)' : 'Doc Proof After (d)'}
              type="number"
              min="0"
              max="60"
              value={form.requiresDocumentAfterDays}
              onChange={(e) => setForm({ ...form, requiresDocumentAfterDays: e.target.value })}
            />
            <Select
              label={isLo ? 'ເງື່ອນໄຂເພດ' : 'Gender Scope'}
              value={form.genderScope}
              onChange={(e) => setForm({ ...form, genderScope: e.target.value as LeaveGenderScope })}
              options={[
                { value: 'ALL', label: translateGenderScope('ALL', lang) },
                { value: 'FEMALE', label: translateGenderScope('FEMALE', lang) },
                { value: 'MALE', label: translateGenderScope('MALE', lang) }
              ]}
            />
          </div>

          <div className="flex flex-wrap gap-5 pt-1 text-xs">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={form.isPaid}
                onChange={(e) => setForm({ ...form, isPaid: e.target.checked })}
              />
              <span>{isLo ? 'ໄດ້ຮັບເງິນເດືອນ (Paid)' : 'Paid Leave'}</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={form.allowPartialDay}
                onChange={(e) => setForm({ ...form, allowPartialDay: e.target.checked })}
              />
              <span>{isLo ? 'ອະນຸຍາດລາເຄິ່ງມື້ (0.5 ມື້)' : 'Allow Half-Day (0.5d)'}</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={form.prorateOnHire}
                onChange={(e) => setForm({ ...form, prorateOnHire: e.target.checked })}
              />
              <span>{isLo ? 'ຄິດໄລ່ຕາມສັດສ່ວນພະນັກງານໃໝ່' : 'Prorate for Mid-Year Hires'}</span>
            </label>
          </div>

          {/* Tenure Bonus Tiers */}
          <div className="border-t border-slate-200 dark:border-slate-700 pt-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                {isLo ? 'ໂບນັດວັນລາຕາມອາຍຸການເຮັດວຽກ (ສູງສຸດ 10 ຂັ້ນ)' : 'Tenure Bonus Tiers (max 10)'}
              </span>
              <Button
                size="sm"
                variant="outline"
                type="button"
                disabled={form.tenureBonusTiers.length >= 10}
                onClick={() =>
                  setForm((prev) => ({
                    ...prev,
                    tenureBonusTiers: [
                      ...prev.tenureBonusTiers,
                      {
                        minYears:
                          prev.tenureBonusTiers.length > 0
                            ? prev.tenureBonusTiers[prev.tenureBonusTiers.length - 1].minYears + 2
                            : 3,
                        bonusDays: prev.tenureBonusTiers.length + 1
                      }
                    ]
                  }))
                }
              >
                <Plus className="w-3 h-3" />
                {isLo ? 'ເພີ່ມຂັ້ນໂບນັດ' : 'Add Tier'}
              </Button>
            </div>

            {form.tenureBonusTiers.length === 0 ? (
              <p className="text-[11px] text-slate-500">
                {isLo ? 'ຍັງບໍ່ໄດ້ຕັ້ງຄ່າໂບນັດອາຍຸການ' : 'No tenure bonus tiers configured'}
              </p>
            ) : (
              <div className="space-y-2">
                {form.tenureBonusTiers.map((tier, idx) => (
                  <div key={idx} className="flex items-center gap-2 text-xs">
                    <span className="text-slate-600 dark:text-slate-400">
                      {isLo ? 'ອາຍຸການ ≥' : 'Tenure ≥'}
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={50}
                      value={tier.minYears}
                      onChange={(e) => {
                        const val = Math.max(1, Math.min(50, Math.round(Number(e.target.value) || 1)));
                        setForm((prev) => ({
                          ...prev,
                          tenureBonusTiers: prev.tenureBonusTiers.map((t, i) =>
                            i === idx ? { ...t, minYears: val } : t
                          )
                        }));
                      }}
                      className="w-16 px-2 py-1 text-right font-mono tabular-nums rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                    />
                    <span className="text-slate-600 dark:text-slate-400">{isLo ? 'ປີ → ບວກເພີ່ມ' : 'yrs → +'}</span>
                    <input
                      type="number"
                      min={0}
                      max={60}
                      step={0.5}
                      value={tier.bonusDays}
                      onChange={(e) => {
                        const val = Math.max(0, Math.min(60, Number(e.target.value) || 0));
                        setForm((prev) => ({
                          ...prev,
                          tenureBonusTiers: prev.tenureBonusTiers.map((t, i) =>
                            i === idx ? { ...t, bonusDays: val } : t
                          )
                        }));
                      }}
                      className="w-16 px-2 py-1 text-right font-mono tabular-nums rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                    />
                    <span className="text-slate-600 dark:text-slate-400">{isLo ? 'ມື້/ປີ' : 'days/yr'}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setForm((prev) => ({
                          ...prev,
                          tenureBonusTiers: prev.tenureBonusTiers.filter((_, i) => i !== idx)
                        }))
                      }
                      className="p-1 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded cursor-pointer"
                      aria-label="Remove tier"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Input
              label={isLo ? 'ວັນທີມີຜົນບັງຄັບໃຊ້' : 'Effective Date'}
              type="date"
              value={form.effectiveDate}
              onChange={(e) => setForm({ ...form, effectiveDate: e.target.value })}
            />
            <div className="sm:col-span-2">
              <Input
                label={isLo ? 'ໝາຍເຫດ / ລະບຽບອ້າງອີງ' : 'Policy Notes / Reference'}
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                placeholder={isLo ? 'ອ້າງອີງກົດໝາຍແຮງງານ ຫຼື ລະບຽບພາຍໃນ LHSE...' : 'Lao Labor Law or internal LHSE reference...'}
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <Button type="button" variant="outline" onClick={() => setEditorOpen(false)}>
              {isLo ? 'ຍົກເລີກ' : 'Cancel'}
            </Button>
            <Button type="submit" disabled={savingForm}>
              {savingForm
                ? isLo
                  ? 'ກຳລັງບັນທຶກ...'
                  : 'Saving...'
                : isLo
                ? 'ບັນທຶກນະໂຍບາຍ'
                : 'Save Policy'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
