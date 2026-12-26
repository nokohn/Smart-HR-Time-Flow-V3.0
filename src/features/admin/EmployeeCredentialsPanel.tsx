import React from 'react';
import {
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Link2,
  Mail,
  Phone,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  UserCheck,
  AlertTriangle
} from 'lucide-react';
import {
  Button,
  DataTable,
  Input,
  Modal,
  SearchBox,
  Select,
  StatusBadge,
  type ColumnDef
} from '../../components/ui';
import { useToast } from '../../hooks/useToast';
import {
  apiFetch,
  formatDepartmentCode,
  formatVientianeDateTime,
  saveScopedDoc,
  updateScopedDoc,
  writeAuditLog
} from '../../services/firestoreService';
import {
  buildEmployeeCredentialDirectory,
  generateStrongTemporaryPassword,
  isValidNormalizedPhone,
  isValidReferenceEmail,
  normalizeLaoPhone,
  type EmployeeCredentialDirectoryRow
} from '../../utils/employeeCredentials';
import { filterRecordsByDepartment } from '../../utils/departmentScope';
import { translateRole } from '../../utils/laoLabels';
import { buildLoginTestUrl, type LoginTestMethod } from '../../utils/loginLinks';
import type {
  CredentialAccountStatus,
  EmployeeAccessPermissionRecord,
  EmployeeCredentialRecord,
  EmployeePersonalProfileRecord,
  EmployeeRecord,
  EmploymentContract,
  EmploymentCredentialCategory,
  LanguageCode,
  OrganizationalUnit,
  PhoneVerificationStatus,
  UserProfile
} from '../../types/enterprise';

function stripUndefined<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  Object.entries(obj).forEach(([k, v]) => {
    if (v !== undefined) {
      out[k] = v;
    }
  });
  return out;
}

interface HashPasswordResponse {
  passwordHash: string;
  algorithm: 'scrypt-v1';
  hashedAt: string;
}

interface PhoneOtpIssueResponse {
  challengeId: string;
  normalizedPhone: string;
  maskedPhone: string;
  expiresAt: string;
  verificationCode: string;
}

interface PhoneOtpVerifyResponse {
  verified: boolean;
  normalizedPhone?: string;
  verifiedAt?: string;
  error?: string;
}

export const EmployeeCredentialsPanel: React.FC<{
  profile: UserProfile;
  lang: LanguageCode;
  units: OrganizationalUnit[];
  users: UserProfile[];
  employees: EmployeeRecord[];
  employmentContracts: EmploymentContract[];
  personalProfiles: EmployeePersonalProfileRecord[];
  accessPermissions: EmployeeAccessPermissionRecord[];
  employeeCredentials: EmployeeCredentialRecord[];
  selectedDepartment?: string;
}> = ({
  profile,
  lang,
  units,
  users,
  employees,
  employmentContracts,
  personalProfiles,
  accessPermissions,
  employeeCredentials,
  selectedDepartment = 'ALL'
}) => {
  const isLo = lang === 'lo';
  const { pushToast } = useToast();
  const canManage =
    profile.roleTemplate === 'SUPER_ADMIN' || profile.roleTemplate === 'HR_ADMIN';

  const [search, setSearch] = React.useState('');
  const [categoryFilter, setCategoryFilter] = React.useState<'ALL' | EmploymentCredentialCategory>('ALL');
  const [statusFilter, setStatusFilter] = React.useState<'ALL' | 'CONFIGURED' | 'PENDING' | 'MISSING_CONTACT'>('ALL');
  const [deptFilter, setDeptFilter] = React.useState<string>('ALL');
  const [syncingAll, setSyncingAll] = React.useState(false);

  // Modal state
  const [editingRow, setEditingRow] = React.useState<EmployeeCredentialDirectoryRow | null>(null);
  const [formCategory, setFormCategory] = React.useState<EmploymentCredentialCategory>('REGULAR_EMPLOYEE');
  const [formEmail, setFormEmail] = React.useState('');
  const [formPhone, setFormPhone] = React.useState('');
  const [syncToRegistry, setSyncToRegistry] = React.useState(true);
  const [newPassword, setNewPassword] = React.useState('');
  const [confirmPassword, setConfirmPassword] = React.useState('');
  const [showPassword, setShowPassword] = React.useState(false);
  const [mustChangePassword, setMustChangePassword] = React.useState(true);
  const [accountStatus, setAccountStatus] = React.useState<CredentialAccountStatus>('ACTIVE');
  const [notes, setNotes] = React.useState('');
  const [saving, setSaving] = React.useState(false);

  // Password test check state (for existing hashed credentials)
  const [verifyPwdInput, setVerifyPwdInput] = React.useState('');
  const [verifyPwdResult, setVerifyPwdResult] = React.useState<'IDLE' | 'VALID' | 'INVALID'>('IDLE');
  const [verifyingPwd, setVerifyingPwd] = React.useState(false);

  // Contract employee phone OTP verification state
  const [phoneVerificationStatus, setPhoneVerificationStatus] =
    React.useState<PhoneVerificationStatus>('NOT_REQUIRED');
  const [phoneVerifiedAt, setPhoneVerifiedAt] = React.useState<string | undefined>(undefined);
  const [phoneVerifiedBy, setPhoneVerifiedBy] = React.useState<string | undefined>(undefined);
  const [otpChallenge, setOtpChallenge] = React.useState<PhoneOtpIssueResponse | null>(null);
  const [otpInput, setOtpInput] = React.useState('');
  const [issuingOtp, setIssuingOtp] = React.useState(false);
  const [verifyingOtp, setVerifyingOtp] = React.useState(false);

  const scopedEmployees = React.useMemo(
    () => filterRecordsByDepartment(employees, selectedDepartment),
    [employees, selectedDepartment]
  );

  const directoryRows = React.useMemo(
    () =>
      buildEmployeeCredentialDirectory({
        employees: scopedEmployees,
        contracts: employmentContracts,
        personalProfiles,
        credentials: employeeCredentials,
        permissions: accessPermissions,
        users
      }),
    [
      scopedEmployees,
      employmentContracts,
      personalProfiles,
      employeeCredentials,
      accessPermissions,
      users
    ]
  );

  const filteredRows = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return directoryRows.filter((row) => {
      if (categoryFilter !== 'ALL' && row.employmentCategory !== categoryFilter) return false;
      if (deptFilter !== 'ALL' && row.employee.departmentId !== deptFilter) return false;
      if (statusFilter === 'CONFIGURED' && !row.isProvisioned) return false;
      if (statusFilter === 'PENDING' && row.isProvisioned) return false;
      if (statusFilter === 'MISSING_CONTACT' && !row.needsReferenceContact) return false;
      if (!q) return true;
      const hay = [
        row.employee.employeeCode,
        row.employee.fullNameLo,
        row.employee.fullNameEn || '',
        row.employee.jobPositionTitle || '',
        row.employee.departmentId,
        row.referenceEmail,
        row.referencePhone,
        row.normalizedPhone,
        row.effectiveUsername
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [directoryRows, search, categoryFilter, deptFilter, statusFilter]);

  const stats = React.useMemo(() => {
    let regularTotal = 0;
    let regularReady = 0;
    let contractTotal = 0;
    let contractVerified = 0;
    let missingContacts = 0;

    directoryRows.forEach((r) => {
      if (r.needsReferenceContact) missingContacts += 1;
      if (r.employmentCategory === 'REGULAR_EMPLOYEE') {
        regularTotal += 1;
        if (r.isPasswordSet && !r.needsReferenceContact) regularReady += 1;
      } else {
        contractTotal += 1;
        if (r.isPhoneVerified && !r.needsReferenceContact) contractVerified += 1;
      }
    });

    return {
      total: directoryRows.length,
      regularTotal,
      regularReady,
      contractTotal,
      contractVerified,
      missingContacts
    };
  }, [directoryRows]);

  const openConfigureModal = (row: EmployeeCredentialDirectoryRow) => {
    setEditingRow(row);
    setFormCategory(row.employmentCategory);
    setFormEmail(row.referenceEmail || '');
    setFormPhone(row.referencePhone || '');
    setSyncToRegistry(true);
    setNewPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setMustChangePassword(row.credential?.mustChangePassword ?? true);
    setAccountStatus(row.accountStatus);
    setNotes(row.credential?.notes || '');
    setVerifyPwdInput('');
    setVerifyPwdResult('IDLE');
    setPhoneVerificationStatus(
      row.credential?.phoneVerificationStatus ||
        (row.employmentCategory === 'CONTRACT_EMPLOYEE' ? 'PENDING' : 'NOT_REQUIRED')
    );
    setPhoneVerifiedAt(row.credential?.phoneVerifiedAt);
    setPhoneVerifiedBy(row.credential?.phoneVerifiedBy);
    setOtpChallenge(null);
    setOtpInput('');
  };

  const handleCategoryChange = (next: EmploymentCredentialCategory) => {
    setFormCategory(next);
    setOtpChallenge(null);
    setOtpInput('');
    if (next === 'CONTRACT_EMPLOYEE') {
      setPhoneVerificationStatus((prev) => (prev === 'VERIFIED' ? 'VERIFIED' : 'PENDING'));
    } else {
      setPhoneVerificationStatus('NOT_REQUIRED');
    }
  };

  const handleGeneratePassword = () => {
    const generated = generateStrongTemporaryPassword(12);
    setNewPassword(generated);
    setConfirmPassword(generated);
    setShowPassword(true);
    pushToast(
      'info',
      isLo
        ? 'ສ້າງລະຫັດຜ່ານທີ່ປອດໄພແລ້ວ — ກະລຸນາຄັດລອກສົ່ງໃຫ້ພະນັກງານກ່ອນກົດບັນທຶກ'
        : 'Generated strong password — copy and share securely before saving'
    );
  };

  const handleCopyValue = async (val: string, label: string) => {
    if (!val) return;
    try {
      await navigator.clipboard.writeText(val);
      pushToast('success', isLo ? `ຄັດລອກ ${label} ສຳເລັດ` : `Copied ${label}`);
    } catch {
      pushToast('error', isLo ? 'ບໍ່ສາມາດຄັດລອກໄດ້' : 'Unable to copy to clipboard');
    }
  };

  const handleIssuePhoneOtp = async () => {
    if (!editingRow) return;
    const normalized = normalizeLaoPhone(formPhone);
    if (!isValidNormalizedPhone(normalized)) {
      pushToast(
        'error',
        isLo
          ? 'ກະລຸນາປ້ອນເບີໂທລະສັບທີ່ຖືກຕ້ອງ (ເຊັ່ນ 020 5555 1234 ຫຼື +8562055551234)'
          : 'Please enter a valid phone number (e.g. 020 5555 1234 or +8562055551234)'
      );
      return;
    }
    setIssuingOtp(true);
    try {
      const challenge = await apiFetch<PhoneOtpIssueResponse>(
        '/api/v1/admin/credentials/phone-otp/issue',
        profile,
        {
          method: 'POST',
          body: JSON.stringify({
            employeeId: editingRow.employee.id,
            phone: normalized
          })
        }
      );
      setOtpChallenge(challenge);
      setOtpInput('');
      setPhoneVerificationStatus('PENDING');
      pushToast(
        'success',
        isLo
          ? `ອອກລະຫັດຢືນຢັນ OTP ສຳລັບເບີ ${challenge.maskedPhone} ແລ້ວ`
          : `Issued 6-digit OTP challenge for ${challenge.maskedPhone}`
      );
    } catch (err) {
      pushToast(
        'error',
        err instanceof Error
          ? err.message
          : isLo
          ? 'ບໍ່ສາມາດອອກລະຫັດ OTP ໄດ້'
          : 'Unable to issue phone OTP'
      );
    } finally {
      setIssuingOtp(false);
    }
  };

  const handleVerifyPhoneOtp = async () => {
    if (!editingRow || !otpChallenge) return;
    const cleanCode = otpInput.replace(/\D/g, '');
    if (cleanCode.length !== 6) {
      pushToast('error', isLo ? 'ກະລຸນາປ້ອນລະຫັດ OTP 6 ຫຼັກ' : 'Enter the 6-digit verification code');
      return;
    }
    setVerifyingOtp(true);
    try {
      const res = await apiFetch<PhoneOtpVerifyResponse>(
        '/api/v1/admin/credentials/phone-otp/verify',
        profile,
        {
          method: 'POST',
          body: JSON.stringify({
            challengeId: otpChallenge.challengeId,
            employeeId: editingRow.employee.id,
            phone: otpChallenge.normalizedPhone,
            code: cleanCode
          })
        }
      );
      if (res.verified) {
        setPhoneVerificationStatus('VERIFIED');
        setPhoneVerifiedAt(res.verifiedAt || new Date().toISOString());
        setPhoneVerifiedBy(profile.uid);
        setAccountStatus('ACTIVE');
        setOtpChallenge(null);
        setOtpInput('');
        pushToast(
          'success',
          isLo
            ? `ຢືນຢັນເບີໂທລະສັບ ${res.normalizedPhone || otpChallenge.normalizedPhone} ສຳເລັດ — ກົດບັນທຶກເພື່ອຢືນຢັນ`
            : `Verified phone ${res.normalizedPhone || otpChallenge.normalizedPhone} — click Save to persist`
        );
      }
    } catch (err) {
      pushToast(
        'error',
        err instanceof Error
          ? err.message
          : isLo
          ? 'ລະຫັດ OTP ບໍ່ຖືກຕ້ອງ ຫຼື ໝົດອາຍຸ'
          : 'Invalid or expired OTP code'
      );
    } finally {
      setVerifyingOtp(false);
    }
  };

  const handleVerifyExistingPassword = async () => {
    if (!editingRow?.credential?.passwordHash || !verifyPwdInput) return;
    setVerifyingPwd(true);
    setVerifyPwdResult('IDLE');
    try {
      const res = await apiFetch<{ valid: boolean }>(
        '/api/v1/admin/credentials/verify-password',
        profile,
        {
          method: 'POST',
          body: JSON.stringify({
            password: verifyPwdInput,
            passwordHash: editingRow.credential.passwordHash
          })
        }
      );
      setVerifyPwdResult(res.valid ? 'VALID' : 'INVALID');
    } catch (err) {
      pushToast(
        'error',
        err instanceof Error ? err.message : isLo ? 'ກວດສອບລະຫັດຜ່ານບໍ່ສຳເລັດ' : 'Verification failed'
      );
    } finally {
      setVerifyingPwd(false);
    }
  };

  const handleSaveCredential = async () => {
    if (!editingRow || !canManage) return;
    const emp = editingRow.employee;
    const trimmedEmail = formEmail.trim().toLowerCase();
    const trimmedPhone = formPhone.trim();
    const normalizedPhone = normalizeLaoPhone(trimmedPhone);

    if (formCategory === 'REGULAR_EMPLOYEE') {
      if (!isValidReferenceEmail(trimmedEmail)) {
        pushToast(
          'error',
          isLo
            ? 'ພະນັກງານຕ້ອງໃຊ້ອີເມວທີ່ຖືກຕ້ອງເປັນ Username (Reference ຈາກທະບຽນພະນັກງານ)'
            : 'Regular employees require a valid reference Email as Username'
        );
        return;
      }
    } else {
      if (!isValidNormalizedPhone(normalizedPhone)) {
        pushToast(
          'error',
          isLo
            ? 'ພະນັກງານສັນຍາຈ້າງຕ້ອງໃຊ້ເບີໂທລະສັບທີ່ຖືກຕ້ອງ (ເຊັ່ນ 020 xxxx xxxx)'
            : 'Contract employees require a valid reference phone number'
        );
        return;
      }
    }

    const isSettingNewPassword = newPassword.length > 0 || confirmPassword.length > 0;
    if (isSettingNewPassword) {
      if (newPassword !== confirmPassword) {
        pushToast('error', isLo ? 'ລະຫັດຜ່ານທັງສອງຊ່ອງບໍ່ກົງກັນ' : 'Passwords do not match');
        return;
      }
      if (newPassword.length < 8 || !/[A-Za-z]/.test(newPassword) || !/\d/.test(newPassword)) {
        pushToast(
          'error',
          isLo
            ? 'ລະຫັດຜ່ານຕ້ອງມີຢ່າງໜ້ອຍ 8 ຕົວອັກສອນ ປະກອບດ້ວຍຕົວອັກສອນ ແລະ ຕົວເລກ'
            : 'Password must be at least 8 characters and include letters and numbers'
        );
        return;
      }
    } else if (formCategory === 'REGULAR_EMPLOYEE' && !editingRow.credential?.passwordHash) {
      pushToast(
        'error',
        isLo
          ? 'ກະລຸນາກຳນົດລະຫັດຜ່ານ (Password) ສຳລັບພະນັກງານ'
          : 'Please set a Password for this regular employee'
      );
      return;
    }

    setSaving(true);
    try {
      let nextPasswordHash = editingRow.credential?.passwordHash;
      let nextPasswordAlgorithm = editingRow.credential?.passwordAlgorithm;
      let nextPasswordUpdatedAt = editingRow.credential?.passwordUpdatedAt;
      let nextPasswordSet = Boolean(editingRow.credential?.passwordSet && nextPasswordHash);

      if (isSettingNewPassword) {
        const hashed = await apiFetch<HashPasswordResponse>(
          '/api/v1/admin/credentials/hash-password',
          profile,
          {
            method: 'POST',
            body: JSON.stringify({
              employeeId: emp.id,
              password: newPassword
            })
          }
        );
        nextPasswordHash = hashed.passwordHash;
        nextPasswordAlgorithm = hashed.algorithm;
        nextPasswordUpdatedAt = hashed.hashedAt;
        nextPasswordSet = true;
      }

      const now = new Date().toISOString();
      const authMethod =
        formCategory === 'CONTRACT_EMPLOYEE' ? 'PHONE_VERIFICATION' : 'EMAIL_PASSWORD';
      const username =
        formCategory === 'CONTRACT_EMPLOYEE' ? normalizedPhone : trimmedEmail;

      const phoneChanged =
        formCategory === 'CONTRACT_EMPLOYEE' &&
        editingRow.credential?.normalizedPhone &&
        editingRow.credential.normalizedPhone !== normalizedPhone &&
        phoneVerifiedAt === editingRow.credential.phoneVerifiedAt;

      const effectivePhoneStatus: PhoneVerificationStatus =
        formCategory === 'REGULAR_EMPLOYEE'
          ? 'NOT_REQUIRED'
          : phoneChanged
          ? 'PENDING'
          : phoneVerificationStatus === 'VERIFIED'
          ? 'VERIFIED'
          : 'PENDING';

      const effectiveAccountStatus: CredentialAccountStatus =
        accountStatus === 'LOCKED' || accountStatus === 'DISABLED'
          ? accountStatus
          : formCategory === 'CONTRACT_EMPLOYEE'
          ? effectivePhoneStatus === 'VERIFIED'
            ? 'ACTIVE'
            : 'PENDING_VERIFICATION'
          : nextPasswordSet
          ? 'ACTIVE'
          : 'PENDING_VERIFICATION';

      const existingCred = editingRow.credential;
      const baseRecord: Record<string, unknown> = stripUndefined({
        employeeCode: emp.employeeCode,
        fullNameLo: emp.fullNameLo,
        fullNameEn: emp.fullNameEn || undefined,
        departmentId: emp.departmentId,
        jobPositionTitle: emp.jobPositionTitle || undefined,
        linkedUserId: editingRow.linkedUser?.uid || emp.linkedUserId || undefined,
        roleTemplate: editingRow.roleTemplate,
        employmentCategory: formCategory,
        authMethod,
        contractType: editingRow.contractType,
        contractNumber: editingRow.contractNumber || undefined,
        username,
        referenceEmail: trimmedEmail || undefined,
        referencePhone: trimmedPhone || undefined,
        normalizedPhone: normalizedPhone || undefined,
        passwordHash: nextPasswordHash || undefined,
        passwordAlgorithm: nextPasswordHash ? nextPasswordAlgorithm || 'scrypt-v1' : undefined,
        passwordSet: nextPasswordSet,
        passwordUpdatedAt: nextPasswordUpdatedAt || undefined,
        mustChangePassword,
        phoneVerificationStatus: effectivePhoneStatus,
        phoneVerifiedAt: effectivePhoneStatus === 'VERIFIED' ? phoneVerifiedAt || now : undefined,
        phoneVerifiedBy: effectivePhoneStatus === 'VERIFIED' ? phoneVerifiedBy || profile.uid : undefined,
        accountStatus: effectiveAccountStatus,
        notes: notes.trim() || undefined,
        updatedAt: now,
        updatedBy: profile.uid,
        version: existingCred ? (existingCred.version || 1) + 1 : 1
      });

      if (existingCred) {
        await updateScopedDoc('employee_credentials', emp.id, baseRecord);
      } else {
        await saveScopedDoc(
          'employee_credentials',
          emp.id,
          stripUndefined({
            ...baseRecord,
            id: emp.id,
            organizationId: 'LHSE',
            employeeId: emp.id,
            createdAt: now,
            createdBy: profile.uid,
            version: 1
          })
        );
      }

      // Keep Employee Registry (`employees`) synchronized as the single source of truth
      const empPatch: Record<string, unknown> = {
        accountStatus:
          effectiveAccountStatus === 'ACTIVE'
            ? 'ACTIVE'
            : effectiveAccountStatus === 'DISABLED' || effectiveAccountStatus === 'LOCKED'
            ? 'DISABLED'
            : 'ACCOUNT_PENDING',
        updatedAt: now,
        updatedBy: profile.uid,
        version: (emp.version || 1) + 1
      };
      if (syncToRegistry) {
        if (trimmedEmail && trimmedEmail !== (emp.email || '').trim().toLowerCase()) {
          empPatch.email = trimmedEmail;
        }
        if (trimmedPhone && trimmedPhone !== (emp.phone || '').trim()) {
          empPatch.phone = trimmedPhone;
        }
      }
      await updateScopedDoc('employees', emp.id, empPatch);

      await writeAuditLog(
        profile,
        'EMPLOYEE_CREDENTIAL_CONFIGURED',
        'EMPLOYEE_CREDENTIAL',
        emp.id,
        'SUCCESS',
        `${emp.employeeCode} (${formCategory} / ${authMethod}) username=${username} status=${effectiveAccountStatus}`,
        emp.departmentId
      );

      pushToast(
        'success',
        isLo
          ? `ບັນທຶກ Username & ການຢືນຢັນສຳລັບ ${emp.fullNameLo} (${emp.employeeCode}) ສຳເລັດ`
          : `Saved credentials for ${emp.fullNameLo} (${emp.employeeCode})`
      );
      setEditingRow(null);
    } catch (err) {
      pushToast(
        'error',
        err instanceof Error
          ? err.message
          : isLo
          ? 'ບໍ່ສາມາດບັນທຶກຂໍ້ມູນບັນຊີພະນັກງານໄດ້'
          : 'Failed to save employee credentials'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSyncAllFromRegistry = async () => {
    if (!canManage) return;
    if (directoryRows.length === 0) {
      pushToast('info', isLo ? 'ບໍ່ມີຂໍ້ມູນພະນັກງານໃນທະບຽນ' : 'No employees found in registry');
      return;
    }
    setSyncingAll(true);
    let created = 0;
    let updated = 0;
    const now = new Date().toISOString();
    try {
      for (const row of directoryRows) {
        const emp = row.employee;
        const existingCred = row.credential;
        const username =
          row.employmentCategory === 'CONTRACT_EMPLOYEE'
            ? row.normalizedPhone || row.referencePhone || ''
            : row.referenceEmail || '';

        if (!existingCred) {
          await saveScopedDoc(
            'employee_credentials',
            emp.id,
            stripUndefined({
              id: emp.id,
              organizationId: 'LHSE',
              departmentId: emp.departmentId,
              employeeId: emp.id,
              employeeCode: emp.employeeCode,
              fullNameLo: emp.fullNameLo,
              fullNameEn: emp.fullNameEn || undefined,
              jobPositionTitle: emp.jobPositionTitle || undefined,
              linkedUserId: row.linkedUser?.uid || emp.linkedUserId || undefined,
              roleTemplate: row.roleTemplate,
              employmentCategory: row.employmentCategory,
              authMethod: row.authMethod,
              contractType: row.contractType,
              contractNumber: row.contractNumber || undefined,
              username,
              referenceEmail: row.referenceEmail || undefined,
              referencePhone: row.referencePhone || undefined,
              normalizedPhone: row.normalizedPhone || undefined,
              passwordSet: false,
              mustChangePassword: true,
              phoneVerificationStatus:
                row.employmentCategory === 'CONTRACT_EMPLOYEE' ? 'PENDING' : 'NOT_REQUIRED',
              accountStatus: 'PENDING_VERIFICATION',
              createdAt: now,
              updatedAt: now,
              createdBy: profile.uid,
              updatedBy: profile.uid,
              version: 1
            })
          );
          created += 1;
        } else {
          const needsRefresh =
            existingCred.fullNameLo !== emp.fullNameLo ||
            existingCred.departmentId !== emp.departmentId ||
            (existingCred.jobPositionTitle || '') !== (emp.jobPositionTitle || '') ||
            (row.referenceEmail && !existingCred.referenceEmail) ||
            (row.referencePhone && !existingCred.referencePhone);
          if (needsRefresh) {
            await updateScopedDoc(
              'employee_credentials',
              emp.id,
              stripUndefined({
                employeeCode: emp.employeeCode,
                fullNameLo: emp.fullNameLo,
                fullNameEn: emp.fullNameEn || undefined,
                departmentId: emp.departmentId,
                jobPositionTitle: emp.jobPositionTitle || undefined,
                linkedUserId: row.linkedUser?.uid || emp.linkedUserId || existingCred.linkedUserId || undefined,
                referenceEmail: existingCred.referenceEmail || row.referenceEmail || undefined,
                referencePhone: existingCred.referencePhone || row.referencePhone || undefined,
                normalizedPhone: existingCred.normalizedPhone || row.normalizedPhone || undefined,
                username: existingCred.username || username,
                updatedAt: now,
                updatedBy: profile.uid,
                version: (existingCred.version || 1) + 1
              })
            );
            updated += 1;
          }
        }
      }

      await writeAuditLog(
        profile,
        'EMPLOYEE_CREDENTIALS_REGISTRY_SYNC',
        'EMPLOYEE_CREDENTIAL',
        'BATCH_SYNC',
        'SUCCESS',
        `Synced from Employee Registry: created=${created}, updated=${updated}, total=${directoryRows.length}`
      );
      pushToast(
        'success',
        isLo
          ? `ຊິງຂໍ້ມູນຈາກທະບຽນພະນັກງານສຳເລັດ: ສ້າງໃໝ່ ${created}, ອັບເດດ ${updated} ລາຍການ`
          : `Synced from Employee Registry: ${created} created, ${updated} updated`
      );
    } catch (err) {
      pushToast(
        'error',
        err instanceof Error
          ? err.message
          : isLo
          ? 'ເກີດຂໍ້ຜິດພາດລະຫວ່າງຊິງຂໍ້ມູນຈາກທະບຽນພະນັກງານ'
          : 'Failed to sync from Employee Registry'
      );
    } finally {
      setSyncingAll(false);
    }
  };

  const columns: Array<ColumnDef<EmployeeCredentialDirectoryRow>> = [
    {
      key: 'employee',
      header: isLo ? 'ພະນັກງານ (Reference ທະບຽນ)' : 'Employee (Registry Ref)',
      sortValue: (r) => r.employee.employeeCode,
      render: (r) => (
        <div className="min-w-[190px]">
          <div className="flex items-center gap-2">
            <span className="font-mono-tabular text-[11px] font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200">
              {r.employee.employeeCode}
            </span>
            <span className="font-semibold text-slate-900 dark:text-white">{r.employee.fullNameLo}</span>
          </div>
          <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5 flex flex-wrap items-center gap-1.5">
            <span>{formatDepartmentCode(r.employee.departmentId)}</span>
            {r.employee.jobPositionTitle && (
              <>
                <span aria-hidden="true">·</span>
                <span className="truncate max-w-[200px]">{r.employee.jobPositionTitle}</span>
              </>
            )}
          </div>
        </div>
      )
    },
    {
      key: 'category',
      header: isLo ? 'ປະເພດ & ວິທີຢືນຢັນ' : 'Category & Auth Method',
      sortValue: (r) => r.employmentCategory,
      render: (r) => {
        const isContract = r.employmentCategory === 'CONTRACT_EMPLOYEE';
        return (
          <div className="space-y-1">
            <div
              className={`inline-flex items-center gap-1.5 text-xs font-semibold px-2 py-0.5 rounded border ${
                isContract
                  ? 'bg-teal-50 dark:bg-teal-950/50 border-teal-200 dark:border-teal-800 text-[#0F766E] dark:text-teal-300'
                  : 'bg-blue-50 dark:bg-sky-950/50 border-blue-200 dark:border-sky-800 text-[#0755AD] dark:text-sky-300'
              }`}
            >
              {isContract ? <Smartphone className="w-3.5 h-3.5" /> : <Mail className="w-3.5 h-3.5" />}
              <span>
                {isContract
                  ? isLo
                    ? 'ພະນັກງານສັນຍາຈ້າງ (ເບີໂທ)'
                    : 'Contract Staff (Phone)'
                  : isLo
                  ? 'ພະນັກງານ (Email + Pass)'
                  : 'Regular Staff (Email + Pass)'}
              </span>
            </div>
            <div className="text-[11px] text-slate-600 dark:text-slate-400">
              {r.contractNumber
                ? `${r.contractType} · ${r.contractNumber}`
                : r.contractType === 'PERMANENT'
                ? isLo
                  ? 'ສັນຍາຖາວອນ / ພະນັກງານປະຈຳ'
                  : 'Permanent / Regular'
                : r.contractType}
            </div>
          </div>
        );
      }
    },
    {
      key: 'username',
      header: isLo ? 'Username (ອ້າງອີງຈາກທະບຽນ)' : 'Username (Registry Ref)',
      sortValue: (r) => r.effectiveUsername,
      render: (r) => {
        const isContract = r.employmentCategory === 'CONTRACT_EMPLOYEE';
        const sourceLabel = isContract
          ? r.phoneSource === 'EMPLOYEE_REGISTRY'
            ? isLo
              ? 'ອ້າງອີງ: ທະບຽນພະນັກງານ'
              : 'Ref: Employee Registry'
            : r.phoneSource === 'PERSONAL_PROFILE'
            ? isLo
              ? 'ອ້າງອີງ: ຂໍ້ມູນສ່ວນຕົວ'
              : 'Ref: Personal Profile'
            : isLo
            ? 'ຍັງບໍ່ມີເບີໂທໃນທະບຽນ'
            : 'Missing phone in registry'
          : r.emailSource === 'EMPLOYEE_REGISTRY'
          ? isLo
            ? 'ອ້າງອີງ: ທະບຽນພະນັກງານ'
            : 'Ref: Employee Registry'
          : r.emailSource === 'PERSONAL_PROFILE'
          ? isLo
            ? 'ອ້າງອີງ: ຂໍ້ມູນສ່ວນຕົວ'
            : 'Ref: Personal Profile'
          : r.emailSource === 'USER_ACCOUNT'
          ? isLo
            ? 'ອ້າງອີງ: ບັນຊີຜູ້ໃຊ້'
            : 'Ref: User Account'
          : isLo
          ? 'ຍັງບໍ່ມີ Email ໃນທະບຽນ'
          : 'Missing email in registry';

        return (
          <div className="space-y-0.5">
            {r.effectiveUsername ? (
              <div className="font-mono-tabular text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <span>{r.effectiveUsername}</span>
              </div>
            ) : (
              <div className="text-xs font-semibold text-amber-700 dark:text-amber-300 flex items-center gap-1">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>{isLo ? 'ຍັງບໍ່ທັນລະບຸ' : 'Not specified'}</span>
              </div>
            )}
            <div className="text-[11px] text-slate-600 dark:text-slate-400 flex items-center gap-1">
              <Link2 className="w-3 h-3 shrink-0" />
              <span>{sourceLabel}</span>
            </div>
          </div>
        );
      }
    },
    {
      key: 'verification',
      header: isLo ? 'ລະຫັດຜ່ານ / ການຢືນຢັນເບີໂທ' : 'Password / Phone Verify',
      render: (r) => {
        if (r.employmentCategory === 'CONTRACT_EMPLOYEE') {
          return (
            <div className="space-y-0.5">
              <StatusBadge
                status={r.isPhoneVerified ? 'VERIFIED' : 'PENDING'}
                label={
                  r.isPhoneVerified
                    ? isLo
                      ? 'ຢືນຢັນເບີໂທແລ້ວ'
                      : 'Phone Verified'
                    : isLo
                    ? 'ລໍຖ້າຢືນຢັນ OTP'
                    : 'Pending Phone OTP'
                }
              />
              {r.credential?.phoneVerifiedAt && (
                <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-tabular">
                  {formatVientianeDateTime(r.credential.phoneVerifiedAt)}
                </div>
              )}
              {r.isPasswordSet && (
                <div className="text-[11px] text-[#0755AD] dark:text-sky-300 font-medium">
                  {isLo ? '+ ຕັ້ງລະຫັດຜ່ານແລ້ວ (scrypt)' : '+ Password set (scrypt)'}
                </div>
              )}
            </div>
          );
        }
        return (
          <div className="space-y-0.5">
            <StatusBadge
              status={r.isPasswordSet ? 'VERIFIED' : 'PENDING'}
              label={
                r.isPasswordSet
                  ? isLo
                    ? 'ຕັ້ງລະຫັດແລ້ວ (scrypt)'
                    : 'Password Set (scrypt)'
                  : isLo
                  ? 'ຍັງບໍ່ໄດ້ຕັ້ງລະຫັດ'
                  : 'Password Not Set'
              }
            />
            {r.credential?.passwordUpdatedAt && (
              <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-tabular">
                {formatVientianeDateTime(r.credential.passwordUpdatedAt)}
              </div>
            )}
          </div>
        );
      }
    },
    {
      key: 'accountStatus',
      header: isLo ? 'ສະຖານະບັນຊີ' : 'Account Status',
      sortValue: (r) => r.accountStatus,
      render: (r) => (
        <div className="space-y-0.5">
          <StatusBadge status={r.accountStatus} />
          <div className="text-[11px] text-slate-600 dark:text-slate-400">
            {translateRole(r.roleTemplate, lang)}
          </div>
        </div>
      )
    },
    {
      key: 'actions',
      header: isLo ? 'ຈັດການ' : 'Actions',
      render: (r) =>
        canManage ? (
          <div className="flex items-center gap-1.5">
            <Button
              size="sm"
              variant={r.isProvisioned ? 'outline' : 'primary'}
              onClick={() => openConfigureModal(r)}
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>
                {r.employmentCategory === 'CONTRACT_EMPLOYEE'
                  ? isLo
                    ? 'ຢືນຢັນເບີໂທ'
                    : 'Verify Phone'
                  : r.isPasswordSet
                  ? isLo
                    ? 'ແກ້ໄຂບັນຊີ'
                    : 'Manage'
                  : isLo
                  ? 'ກຳນົດລະຫັດ'
                  : 'Set Password'}
              </span>
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                const isContract = r.employmentCategory === 'CONTRACT_EMPLOYEE';
                const url = buildLoginTestUrl({
                  method: isContract ? 'contract_phone' : 'employee_email',
                  email: !isContract ? r.referenceEmail : undefined,
                  phone: isContract ? r.normalizedPhone || r.referencePhone : undefined
                });
                void navigator.clipboard.writeText(url).then(
                  () =>
                    pushToast(
                      'success',
                      isLo
                        ? `ກັອບປີ້ລິ້ງທົດສອບ Login ສຳລັບ ${r.employee.fullNameLo} ແລ້ວ`
                        : `Copied Login Test Link for ${r.employee.fullNameEn || r.employee.fullNameLo}`
                    ),
                  () => pushToast('info', url)
                );
              }}
              title={isLo ? 'ກັອບປີ້ລິ້ງທົດສອບ Login ຂອງພະນັກງານນີ້' : 'Copy employee Login Test Link'}
            >
              <Link2 className="w-3.5 h-3.5 text-[#0755AD] dark:text-sky-400" />
            </Button>
          </div>
        ) : (
          <span className="text-xs text-slate-500">—</span>
        )
    }
  ];

  const copyMethodLoginLink = (method: LoginTestMethod, label: string) => {
    const url = buildLoginTestUrl({ method });
    void navigator.clipboard.writeText(url).then(
      () =>
        pushToast(
          'success',
          isLo ? `ກັອບປີ້ລິ້ງທົດສອບ (${label}) ແລ້ວ` : `Copied ${label} Login Test Link`
        ),
      () => pushToast('info', url)
    );
  };

  return (
    <div className="space-y-5">
      {/* Login Test Links Strip */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-[#0B2447]/10 dark:bg-sky-900/50 text-[#0755AD] dark:text-sky-300 flex items-center justify-center shrink-0">
              <Link2 className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#0B2447] dark:text-white">
                {isLo ? 'ລິ້ງສຳລັບທົດສອບລະບົບ Login (Login Test Links)' : 'Direct Login Test Links'}
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {isLo
                  ? 'ກັອບປີ້ລິ້ງເພື່ອທົດສອບການເຂົ້າລະບົບແຕ່ລະຊ່ອງທາງ (ໃຊ້ລະບົບຢືນຢັນຕົວຕົນຈິງ — ບໍ່ມີການເປີດເຜີຍລະຫັດຜ່ານໃນ URL)'
                  : 'Copy a direct URL to test each sign-in method (uses real authentication with zero secrets in the URL)'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => copyMethodLoginLink('google', 'Google Workspace')}
            >
              <Copy className="w-3.5 h-3.5" />
              <span>{isLo ? 'ລິ້ງ Google Login' : 'Google Login Link'}</span>
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => copyMethodLoginLink('employee_email', isLo ? 'Email + ລະຫັດຜ່ານ' : 'Employee Email')}
            >
              <Mail className="w-3.5 h-3.5" />
              <span>{isLo ? 'ລິ້ງ Email + Password' : 'Email + Password Link'}</span>
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => copyMethodLoginLink('contract_phone', isLo ? 'ເບີໂທສັນຍາຈ້າງ' : 'Contract Phone')}
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span>{isLo ? 'ລິ້ງເບີໂທສັນຍາຈ້າງ' : 'Contract Phone Link'}</span>
            </Button>
          </div>
        </div>
      </div>
      {/* Architecture Policy Reference Strip */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-lg border border-blue-200 dark:border-sky-800/70 bg-blue-50/70 dark:bg-sky-950/30 p-4 flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg bg-[#0755AD]/15 text-[#0755AD] dark:bg-sky-900/60 dark:text-sky-300 flex items-center justify-center shrink-0">
            <Mail className="w-4 h-4" />
          </div>
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[#0B2447] dark:text-white">
                {isLo ? 'ພະນັກງານປະຈຳ — Username (Email) & Password' : 'Regular Employees — Email & Password'}
              </h3>
              <span className="font-mono-tabular text-xs font-bold text-[#0755AD] dark:text-sky-300">
                {stats.regularReady}/{stats.regularTotal}
              </span>
            </div>
            <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
              {isLo
                ? 'ດຶງ Email ອ້າງອີງໂດຍກົງຈາກທະບຽນພະນັກງານເປັນ Username ແລະ ກຳນົດລະຫັດຜ່ານທີ່ເຂົ້າລະຫັດ scrypt ຜ່ານເຊີບເວີ.'
                : 'References Email directly from the Employee Registry as Username with server-derived scrypt password hashing.'}
            </p>
          </div>
        </div>

        <div className="rounded-lg border border-teal-200 dark:border-teal-800/70 bg-teal-50/70 dark:bg-teal-950/30 p-4 flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg bg-[#0F766E]/15 text-[#0F766E] dark:bg-teal-900/60 dark:text-teal-300 flex items-center justify-center shrink-0">
            <Smartphone className="w-4 h-4" />
          </div>
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[#0B2447] dark:text-white">
                {isLo ? 'ພະນັກງານສັນຍາຈ້າງ — ຢືນຢັນດ້ວຍເບີໂທລະສັບ' : 'Contract Staff — Phone Verification'}
              </h3>
              <span className="font-mono-tabular text-xs font-bold text-[#0F766E] dark:text-teal-300">
                {stats.contractVerified}/{stats.contractTotal}
              </span>
            </div>
            <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
              {isLo
                ? 'ອ້າງອີງປະເພດສັນຍາຈ້າງ ແລະ ເບີໂທລະສັບ (+856) ຈາກທະບຽນພະນັກງານ ພ້ອມລະບົບຢືນຢັນຕົວຕົນ OTP 6 ຫຼັກ.'
                : 'References contract records & normalized phone (+856) from Employee Registry with 6-digit OTP verification.'}
            </p>
          </div>
        </div>
      </div>

      {/* Filter & Registry Sync Toolbar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-end gap-3 flex-1 min-w-[260px]">
          <SearchBox
            value={search}
            onChange={setSearch}
            placeholder={
              isLo
                ? 'ຄົ້ນຫາລະຫັດ, ຊື່ພະນັກງານ, Email ຫຼື ເບີໂທ...'
                : 'Search code, name, email, or phone...'
            }
            className="w-full sm:w-64"
          />
          <Select
            label={isLo ? 'ປະເພດພະນັກງານ' : 'Staff Category'}
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'ALL' | EmploymentCredentialCategory)}
            options={[
              { value: 'ALL', label: isLo ? `ທັງໝົດ (${stats.total})` : `All (${stats.total})` },
              {
                value: 'REGULAR_EMPLOYEE',
                label: isLo
                  ? `ພະນັກງານ - Email (${stats.regularTotal})`
                  : `Regular - Email (${stats.regularTotal})`
              },
              {
                value: 'CONTRACT_EMPLOYEE',
                label: isLo
                  ? `ສັນຍາຈ້າງ - ເບີໂທ (${stats.contractTotal})`
                  : `Contract - Phone (${stats.contractTotal})`
              }
            ]}
          />
          <Select
            label={isLo ? 'ພະແນກ' : 'Department'}
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            options={[
              { value: 'ALL', label: isLo ? 'ທຸກພະແນກ' : 'All Departments' },
              ...units.map((u) => ({ value: u.departmentId, label: `${u.code} — ${isLo ? u.nameLo : u.nameEn}` }))
            ]}
          />
          <Select
            label={isLo ? 'ສະຖານະການຕັ້ງຄ່າ' : 'Setup Status'}
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as 'ALL' | 'CONFIGURED' | 'PENDING' | 'MISSING_CONTACT')
            }
            options={[
              { value: 'ALL', label: isLo ? 'ທັງໝົດ' : 'All Statuses' },
              { value: 'CONFIGURED', label: isLo ? 'ກຳນົດຄົບແລ້ວ' : 'Configured' },
              { value: 'PENDING', label: isLo ? 'ລໍຖ້າກຳນົດ' : 'Pending Setup' },
              {
                value: 'MISSING_CONTACT',
                label: isLo
                  ? `ຂາດ Email/ເບີໂທ (${stats.missingContacts})`
                  : `Missing Contact (${stats.missingContacts})`
              }
            ]}
          />
        </div>

        {canManage && (
          <Button
            variant="outline"
            size="md"
            disabled={syncingAll}
            onClick={handleSyncAllFromRegistry}
          >
            <RefreshCw className={`w-4 h-4 ${syncingAll ? 'animate-spin' : ''}`} />
            <span>
              {syncingAll
                ? isLo
                  ? 'ກຳລັງຊິງຂໍ້ມູນ...'
                  : 'Syncing...'
                : isLo
                ? 'ຊິງຂໍ້ມູນຈາກທະບຽນພະນັກງານ'
                : 'Sync From Employee Registry'}
            </span>
          </Button>
        )}
      </div>

      {/* Directory Table */}
      <DataTable
        data={filteredRows}
        columns={columns}
        keyExtractor={(r) => r.employee.id}
      />

      {/* Configure Credential Modal */}
      <Modal
        open={Boolean(editingRow)}
        onClose={() => !saving && setEditingRow(null)}
        maxWidth="max-w-2xl"
        title={
          editingRow
            ? isLo
              ? `ກຳນົດ Username & ການຢືນຢັນ — ${editingRow.employee.fullNameLo} (${editingRow.employee.employeeCode})`
              : `Configure Credentials — ${editingRow.employee.fullNameLo} (${editingRow.employee.employeeCode})`
            : ''
        }
      >
        {editingRow && (
          <div className="space-y-5">
            {/* Employee Registry Reference Header */}
            <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              <div>
                <div className="text-slate-500 dark:text-slate-400">
                  {isLo ? 'ອ້າງອີງຈາກທະບຽນພະນັກງານ' : 'Employee Registry Reference'}
                </div>
                <div className="font-bold text-slate-900 dark:text-white mt-0.5">
                  {editingRow.employee.employeeCode} · {editingRow.employee.fullNameLo}
                </div>
                <div className="text-slate-600 dark:text-slate-300">
                  {formatDepartmentCode(editingRow.employee.departmentId)} ·{' '}
                  {editingRow.employee.jobPositionTitle || '—'}
                </div>
              </div>
              <div>
                <div className="text-slate-500 dark:text-slate-400">
                  {isLo ? 'ສັນຍາຈ້າງ & ບົດບາດລະບົບ' : 'Contract & Role Template'}
                </div>
                <div className="font-semibold text-slate-900 dark:text-white mt-0.5">
                  {editingRow.contractType}
                  {editingRow.contractNumber ? ` (${editingRow.contractNumber})` : ''}
                </div>
                <div className="text-slate-600 dark:text-slate-300">
                  {translateRole(editingRow.roleTemplate, lang)}
                  {editingRow.linkedUser ? ` · UID: ${editingRow.linkedUser.uid.slice(0, 8)}…` : ''}
                </div>
              </div>
            </div>

            {/* Category / Auth Method Selector */}
            <div className="space-y-2">
              <label className="text-xs font-semibold text-slate-800 dark:text-slate-100 block">
                {isLo ? 'ປະເພດພະນັກງານ ແລະ ຮູບແບບການເຂົ້າລະບົບ' : 'Employment Category & Login Method'}
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => handleCategoryChange('REGULAR_EMPLOYEE')}
                  className={`text-left p-3 rounded-lg border transition-colors cursor-pointer ${
                    formCategory === 'REGULAR_EMPLOYEE'
                      ? 'border-[#0755AD] bg-blue-50/80 dark:border-sky-400 dark:bg-sky-950/40'
                      : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <div className="flex items-center gap-2 font-bold text-xs text-slate-900 dark:text-white">
                    <Mail className="w-4 h-4 text-[#0755AD] dark:text-sky-400" />
                    <span>{isLo ? 'ພະນັກງານ (Email + Password)' : 'Regular Staff (Email + Password)'}</span>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1">
                    {isLo
                      ? 'ໃຊ້ Email ຈາກທະບຽນພະນັກງານເປັນ Username ຄູ່ກັບ Password'
                      : 'Uses Employee Registry Email as Username with scrypt Password'}
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => handleCategoryChange('CONTRACT_EMPLOYEE')}
                  className={`text-left p-3 rounded-lg border transition-colors cursor-pointer ${
                    formCategory === 'CONTRACT_EMPLOYEE'
                      ? 'border-[#0F766E] bg-teal-50/80 dark:border-teal-400 dark:bg-teal-950/40'
                      : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <div className="flex items-center gap-2 font-bold text-xs text-slate-900 dark:text-white">
                    <Smartphone className="w-4 h-4 text-[#0F766E] dark:text-teal-400" />
                    <span>{isLo ? 'ພະນັກງານສັນຍາຈ້າງ (ຢືນຢັນເບີໂທ)' : 'Contract Staff (Phone Verification)'}</span>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1">
                    {isLo
                      ? 'ໃຊ້ເບີໂທລະສັບຈາກທະບຽນພະນັກງານ ແລະ ຢືນຢັນດ້ວຍລະຫັດ OTP'
                      : 'Uses Employee Registry Phone number with 6-digit OTP verification'}
                  </p>
                </button>
              </div>
            </div>

            {/* Reference Contact Fields (Linked to Employee Registry) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1">
                <Input
                  label={
                    formCategory === 'REGULAR_EMPLOYEE'
                      ? isLo
                        ? 'Username (Email ອ້າງອີງຈາກທະບຽນ) *'
                        : 'Username (Registry Email) *'
                      : isLo
                      ? 'Email ອ້າງອີງ (ຖ້າມີ)'
                      : 'Reference Email (Optional)'
                  }
                  type="email"
                  value={formEmail}
                  onChange={(e) => setFormEmail(e.target.value)}
                  placeholder="name@lhse.la"
                />
                {formCategory === 'REGULAR_EMPLOYEE' && formEmail && (
                  <div className="text-[11px] text-slate-600 dark:text-slate-400 flex items-center justify-between">
                    <span>
                      {isValidReferenceEmail(formEmail)
                        ? isLo
                          ? 'ຮູບແບບ Email ຖືກຕ້ອງ'
                          : 'Valid email format'
                        : isLo
                        ? 'ຮູບແບບ Email ບໍ່ຖືກຕ້ອງ'
                        : 'Invalid email format'}
                    </span>
                    <button
                      type="button"
                      className="text-[#0755AD] dark:text-sky-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
                      onClick={() => handleCopyValue(formEmail.trim().toLowerCase(), 'Username')}
                    >
                      <Copy className="w-3 h-3" /> {isLo ? 'ຄັດລອກ' : 'Copy'}
                    </button>
                  </div>
                )}
              </div>

              <div className="space-y-1">
                <Input
                  label={
                    formCategory === 'CONTRACT_EMPLOYEE'
                      ? isLo
                        ? 'ເບີໂທລະສັບຢືນຢັນ (Reference ຈາກທະບຽນ) *'
                        : 'Verification Phone (Registry Ref) *'
                      : isLo
                      ? 'ເບີໂທລະສັບອ້າງອີງ (ຖ້າມີ)'
                      : 'Reference Phone (Optional)'
                  }
                  type="tel"
                  value={formPhone}
                  onChange={(e) => setFormPhone(e.target.value)}
                  placeholder="020 5555 1234"
                />
                {formPhone && (
                  <div className="text-[11px] text-slate-600 dark:text-slate-400 flex items-center justify-between">
                    <span className="font-mono-tabular">
                      E.164: {normalizeLaoPhone(formPhone) || '—'}
                    </span>
                    {formCategory === 'CONTRACT_EMPLOYEE' && (
                      <button
                        type="button"
                        className="text-[#0F766E] dark:text-teal-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
                        onClick={() => handleCopyValue(normalizeLaoPhone(formPhone), 'Phone')}
                      >
                        <Copy className="w-3 h-3" /> {isLo ? 'ຄັດລອກ' : 'Copy'}
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={syncToRegistry}
                onChange={(e) => setSyncToRegistry(e.target.checked)}
                className="w-4 h-4 accent-[#0755AD]"
              />
              <span>
                {isLo
                  ? 'ອັບເດດ Email / ເບີໂທລະສັບ ກັບຄືນສູ່ທະບຽນພະນັກງານ (employees) ອັດຕະໂນມັດເມື່ອມີການປ່ຽນແປງ'
                  : 'Automatically sync updated Email / Phone back to the Employee Registry (employees)'}
              </span>
            </label>

            {/* Contract Employee Phone OTP Verification Panel */}
            {formCategory === 'CONTRACT_EMPLOYEE' && (
              <div className="rounded-lg border border-teal-200 dark:border-teal-800 bg-teal-50/60 dark:bg-teal-950/30 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-[#0F766E] dark:text-teal-300">
                    <Phone className="w-4 h-4" />
                    <span>
                      {isLo
                        ? 'ຂັ້ນຕອນຢືນຢັນເບີໂທລະສັບພະນັກງານສັນຍາຈ້າງ (OTP 6 ຫຼັກ)'
                        : 'Contract Employee Phone Verification (6-Digit OTP)'}
                    </span>
                  </div>
                  <StatusBadge
                    status={phoneVerificationStatus === 'VERIFIED' ? 'VERIFIED' : 'PENDING'}
                    label={
                      phoneVerificationStatus === 'VERIFIED'
                        ? isLo
                          ? 'ຢືນຢັນເບີໂທແລ້ວ'
                          : 'Phone Verified'
                        : isLo
                        ? 'ຍັງບໍ່ທັນຢືນຢັນ'
                        : 'Pending Verification'
                    }
                  />
                </div>

                {phoneVerificationStatus === 'VERIFIED' && phoneVerifiedAt && (
                  <div className="text-xs text-[#0D7A56] dark:text-emerald-300 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>
                      {isLo
                        ? `ຢືນຢັນເບີ ${normalizeLaoPhone(formPhone)} ສຳເລັດເມື່ອ ${formatVientianeDateTime(phoneVerifiedAt)}`
                        : `Verified ${normalizeLaoPhone(formPhone)} at ${formatVientianeDateTime(phoneVerifiedAt)}`}
                    </span>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={issuingOtp || !isValidNormalizedPhone(formPhone)}
                    onClick={handleIssuePhoneOtp}
                  >
                    <Smartphone className="w-3.5 h-3.5" />
                    <span>
                      {issuingOtp
                        ? isLo
                          ? 'ກຳລັງອອກລະຫັດ OTP...'
                          : 'Issuing OTP...'
                        : isLo
                        ? 'ສ້າງລະຫັດຢືນຢັນ OTP 6 ຫຼັກ'
                        : 'Issue 6-Digit OTP'}
                    </span>
                  </Button>
                </div>

                {otpChallenge && (
                  <div className="rounded-md bg-white dark:bg-slate-900 border border-teal-200 dark:border-teal-800 p-3 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="text-slate-700 dark:text-slate-300">
                        {isLo
                          ? `ລະຫັດ OTP ສຳລັບເບີ ${otpChallenge.maskedPhone} (ໝົດອາຍຸໃນ 5 ນາທີ):`
                          : `OTP Code for ${otpChallenge.maskedPhone} (expires in 5 min):`}
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="font-mono-tabular text-base font-bold tracking-widest px-2.5 py-0.5 rounded bg-teal-100 dark:bg-teal-900/60 text-[#0F766E] dark:text-teal-200">
                          {otpChallenge.verificationCode}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopyValue(otpChallenge.verificationCode, 'OTP')}
                          className="text-xs text-[#0F766E] dark:text-teal-300 hover:underline cursor-pointer"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-end gap-2">
                      <div className="flex-1 min-w-[160px]">
                        <Input
                          label={isLo ? 'ປ້ອນລະຫັດ OTP 6 ຫຼັກເພື່ອຢືນຢັນ' : 'Enter 6-Digit OTP to Verify'}
                          value={otpInput}
                          onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                          placeholder="000000"
                          maxLength={6}
                        />
                      </div>
                      <Button
                        type="button"
                        size="md"
                        variant="primary"
                        disabled={verifyingOtp || otpInput.length !== 6}
                        onClick={handleVerifyPhoneOtp}
                      >
                        <ShieldCheck className="w-4 h-4" />
                        <span>
                          {verifyingOtp
                            ? isLo
                              ? 'ກຳລັງກວດສອບ...'
                              : 'Verifying...'
                            : isLo
                            ? 'ຢືນຢັນເບີໂທລະສັບ'
                            : 'Verify Phone'}
                        </span>
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Password Setup Section (Required for Regular, Optional for Contract) */}
            <div className="rounded-lg border border-slate-200 dark:border-slate-700 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white">
                  <KeyRound className="w-4 h-4 text-[#0755AD] dark:text-sky-400" />
                  <span>
                    {formCategory === 'REGULAR_EMPLOYEE'
                      ? isLo
                        ? 'ກຳນົດລະຫັດຜ່ານ (Password) — ເຂົ້າລະຫັດ scrypt ຜ່ານເຊີບເວີ'
                        : 'Set Password — Server-Side scrypt Hash'
                      : isLo
                      ? 'ລະຫັດຜ່ານສຳຮອງ (ທາງເລືອກສຳລັບພະນັກງານສັນຍາຈ້າງ)'
                      : 'Optional Backup Password (Contract Staff)'}
                  </span>
                </div>
                <Button type="button" size="sm" variant="outline" onClick={handleGeneratePassword}>
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{isLo ? 'ສ້າງລະຫັດອັດຕະໂນມັດ' : 'Auto-Generate'}</span>
                </Button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="relative">
                  <Input
                    label={
                      editingRow.isPasswordSet
                        ? isLo
                          ? 'ລະຫັດຜ່ານໃໝ່ (ປະຫວ່າງໄວ້ຖ້າບໍ່ປ່ຽນ)'
                          : 'New Password (leave blank to keep)'
                        : isLo
                        ? 'ລະຫັດຜ່ານ (Password)'
                        : 'Password'
                    }
                    type={showPassword ? 'text' : 'password'}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder={isLo ? 'ຢ່າງໜ້ອຍ 8 ຕົວ (ອັກສອນ + ຕົວເລກ)' : 'Min 8 chars (letters + digits)'}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-[34px] text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>

                <Input
                  label={isLo ? 'ຢືນຢັນລະຫັດຜ່ານ (Confirm Password)' : 'Confirm Password'}
                  type={showPassword ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder={isLo ? 'ປ້ອນລະຫັດຜ່ານອີກຄັ້ງ' : 'Re-enter password'}
                />
              </div>

              {newPassword && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-slate-50 dark:bg-slate-800/60 px-3 py-2 rounded">
                  <span className="text-slate-700 dark:text-slate-300">
                    {isLo
                      ? 'ລະຫັດຜ່ານຈະຖືກເຂົ້າລະຫັດ scrypt ທັນທີກ່ອນບັນທຶກ (ບໍ່ເກັບເປັນຂໍ້ຄວາມທຳມະດາ).'
                      : 'Password is hashed with scrypt on the server before saving (never stored in plaintext).'}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopyValue(newPassword, 'Password')}
                    className="text-[#0755AD] dark:text-sky-400 font-semibold hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" /> {isLo ? 'ຄັດລອກລະຫັດ' : 'Copy Password'}
                  </button>
                </div>
              )}

              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={mustChangePassword}
                  onChange={(e) => setMustChangePassword(e.target.checked)}
                  className="w-4 h-4 accent-[#0755AD]"
                />
                <span>
                  {isLo
                    ? 'ບັງຄັບໃຫ້ປ່ຽນລະຫັດຜ່ານເມື່ອເຂົ້າລະບົບຄັ້ງທຳອິດ'
                    : 'Require password change on first sign-in'}
                </span>
              </label>

              <p className="text-[11px] leading-relaxed text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800/70 rounded px-3 py-2">
                {isLo
                  ? 'ໝາຍເຫດ: ການບັນທຶກນີ້ຈະເກັບລະຫັດຜ່ານແບບ scrypt ໄວ້ໃນຖານຂໍ້ມູນພາຍໃນ. ເພື່ອໃຫ້ພະນັກງານເຂົ້າລະບົບດ້ວຍ Email/Password ໄດ້ຈິງ ຜູ້ດູແລລະບົບຕ້ອງເປີດ Email/Password ແລະ ເພີ່ມບັນຊີດຽວກັນໃນ Firebase Console (Authentication → Sign-in method & Users) ຫຼື ໃຫ້ໃຊ້ Google SSO.'
                  : 'Note: Saving here stores the scrypt hash in the internal credential registry. For live Email/Password sign-in, also enable Email/Password and add the account in Firebase Console (Authentication → Sign-in method & Users), or use Google SSO.'}
              </p>

              {/* Verify existing password hash */}
              {editingRow.credential?.passwordHash && (
                <div className="pt-2 border-t border-slate-200 dark:border-slate-700 flex flex-wrap items-end gap-2">
                  <div className="flex-1 min-w-[180px]">
                    <Input
                      label={isLo ? 'ທົດສອບກວດສອບລະຫັດຜ່ານປັດຈຸບັນ (Verify Hash)' : 'Test Current Password Hash'}
                      type="password"
                      value={verifyPwdInput}
                      onChange={(e) => {
                        setVerifyPwdInput(e.target.value);
                        setVerifyPwdResult('IDLE');
                      }}
                      placeholder={isLo ? 'ປ້ອນລະຫັດຜ່ານເພື່ອທົດສອບ' : 'Enter password to test'}
                    />
                  </div>
                  <Button
                    type="button"
                    size="md"
                    variant="outline"
                    disabled={verifyingPwd || !verifyPwdInput}
                    onClick={handleVerifyExistingPassword}
                  >
                    <UserCheck className="w-4 h-4" />
                    <span>{isLo ? 'ທົດສອບ' : 'Test Verify'}</span>
                  </Button>
                  {verifyPwdResult !== 'IDLE' && (
                    <StatusBadge
                      status={verifyPwdResult === 'VALID' ? 'VERIFIED' : 'INVALID'}
                      label={
                        verifyPwdResult === 'VALID'
                          ? isLo
                            ? 'ລະຫັດຖືກຕ້ອງ'
                            : 'Matches'
                          : isLo
                          ? 'ລະຫັດບໍ່ກົງກັນ'
                          : 'Does Not Match'
                      }
                    />
                  )}
                </div>
              )}
            </div>

            {/* Account Status & Notes */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Select
                label={isLo ? 'ສະຖານະບັນຊີເຂົ້າລະບົບ' : 'Credential Account Status'}
                value={accountStatus}
                onChange={(e) => setAccountStatus(e.target.value as CredentialAccountStatus)}
                options={[
                  { value: 'ACTIVE', label: isLo ? 'ເປີດໃຊ້ງານ (ACTIVE)' : 'Active' },
                  {
                    value: 'PENDING_VERIFICATION',
                    label: isLo ? 'ລໍຖ້າຢືນຢັນ (PENDING)' : 'Pending Verification'
                  },
                  { value: 'LOCKED', label: isLo ? 'ລັອກຊົ່ວຄາວ (LOCKED)' : 'Locked' },
                  { value: 'DISABLED', label: isLo ? 'ປິດໃຊ້ງານ (DISABLED)' : 'Disabled' }
                ]}
              />
              <Input
                label={isLo ? 'ໝາຍເຫດ (ທາງເລືອກ)' : 'Notes (Optional)'}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                maxLength={500}
                placeholder={isLo ? 'ບັນທຶກການມອບບັນຊີ ຫຼື ໝາຍເຫດ...' : 'Provisioning notes...'}
              />
            </div>

            {/* Action Footer */}
            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
              <Button
                type="button"
                variant="outline"
                disabled={saving}
                onClick={() => setEditingRow(null)}
              >
                {isLo ? 'ຍົກເລີກ' : 'Cancel'}
              </Button>
              <Button type="button" variant="primary" disabled={saving} onClick={handleSaveCredential}>
                <ShieldCheck className="w-4 h-4" />
                <span>
                  {saving
                    ? isLo
                      ? 'ກຳລັງບັນທຶກ...'
                      : 'Saving...'
                    : isLo
                    ? 'ບັນທຶກ Username & ການຢືນຢັນ'
                    : 'Save Credentials'}
                </span>
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
