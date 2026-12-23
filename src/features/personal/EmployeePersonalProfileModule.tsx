import React from 'react';
import {
  AlertCircle,
  Archive,
  Award,
  Briefcase,
  Building2,
  CalendarDays,
  Camera,
  CheckCircle2,
  Clock,
  Contact,
  Download,
  Edit3,
  FileDown,
  FileText,
  GraduationCap,
  HeartPulse,
  ImagePlus,
  LayoutGrid,
  Link2,
  Loader2,
  Mail,
  MapPin,
  Phone,
  Plus,
  Printer,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
  X
} from 'lucide-react';
import {
  Button,
  ConfirmationDialog,
  Input,
  ModuleBanner,
  Select,
  StatusBadge,
  Tabs
} from '../../components/ui';
import { CARD_GRID_TONES, type CardGridTone } from '../../config/moduleIcons';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../../firebase';
import { useToast } from '../../hooks/useToast';
import { PersonalProfileA4Form } from './PersonalProfileA4Form';
import { printHtmlDocument } from '../../utils/departmentSummaryReport';
import {
  buildPersonalProfileA4Html,
  buildPersonalProfileCsvFilename,
  exportPersonalProfileA4Pdf,
  triggerBrowserFileDownload,
  type PersonalProfileA4Data
} from '../../utils/personalProfileA4';
import {
  formatDepartmentCode,
  saveScopedDoc,
  updateScopedDoc,
  writeAuditLog
} from '../../services/firestoreService';
import {
  computeAgeYears,
  formatEmployeeEducation,
  formatGenderLabel
} from '../../utils/demographics';
import {
  formatCurrencyLak,
  formatDays,
  translateDomainEnum,
  translateRole,
  translateStatus
} from '../../utils/laoLabels';
import {
  calculateProfileCompleteness,
  calculateServiceTenure,
  compressImageFileToDataUrl,
  formatResidentialAddress,
  resolveReferencedEmployee,
  translateBloodGroup,
  translateMaritalStatus,
  validatePersonalProfileInput,
  type PersonalProfileFormInput
} from '../../utils/personalProfile';
import {
  filterRecordsByDepartment,
  matchesDepartmentScope,
  normalizeDepartmentKey
} from '../../utils/departmentScope';
import type {
  AttendanceEventRecord,
  BloodGroup,
  EmployeeAppointment,
  EmployeeKpiTargetRecord,
  EmployeePersonalProfileRecord,
  EmployeeRecord,
  EmployeeSkillRecord,
  EmployeeStatusHistory,
  EmployeeTransfer,
  EmploymentContract,
  HrmSubmoduleId,
  JobPosition,
  KpiEvaluationRecord,
  LanguageCode,
  LeaveBalanceRecord,
  LeaveRequestRecord,
  LeaveTypeRecord,
  MainModuleId,
  MaritalStatus,
  OfficeRecord,
  OrganizationalUnit,
  TrainingEnrollmentRecord,
  UserProfile
} from '../../types/enterprise';

type PersonalProfileTab = 'overview' | 'employment' | 'qualifications' | 'snapshot';
type DetailViewMode = 'a4' | 'tabs';
type DrawerMode = 'CREATE' | 'EDIT';
type CreateProfileSource = 'REGISTRY' | 'NEW_EMPLOYEE';
type EditorSectionId = 'photo' | 'identity' | 'personal' | 'contact' | 'address' | 'emergency';

const EDITOR_FIELD_TO_SECTION: Record<string, EditorSectionId> = {
  photoDataUrl: 'photo',
  employeeId: 'identity',
  employeeCode: 'identity',
  fullNameLo: 'identity',
  fullNameEn: 'identity',
  nickname: 'personal',
  nationality: 'personal',
  maritalStatus: 'personal',
  bloodGroup: 'personal',
  phone: 'contact',
  secondaryPhone: 'contact',
  personalEmail: 'contact',
  currentVillage: 'address',
  currentDistrict: 'address',
  currentProvince: 'address',
  permanentAddress: 'address',
  emergencyContactName: 'emergency',
  emergencyContactRelation: 'emergency',
  emergencyContactPhone: 'emergency',
  emergencyContactAddress: 'emergency',
  preferredLanguage: 'emergency',
  shortBio: 'emergency'
};

function serializeEditorSnapshot(
  state: PersonalProfileFormInput,
  departmentId: string,
  linkedEmpId: string,
  source: CreateProfileSource
): string {
  return JSON.stringify({
    employeeCode: state.employeeCode || '',
    fullNameLo: state.fullNameLo || '',
    fullNameEn: state.fullNameEn || '',
    photoDataUrl: state.photoDataUrl || '',
    nickname: state.nickname || '',
    personalEmail: state.personalEmail || '',
    phone: state.phone || '',
    secondaryPhone: state.secondaryPhone || '',
    nationality: state.nationality || '',
    maritalStatus: state.maritalStatus || '',
    bloodGroup: state.bloodGroup || '',
    currentVillage: state.currentVillage || '',
    currentDistrict: state.currentDistrict || '',
    currentProvince: state.currentProvince || '',
    permanentAddress: state.permanentAddress || '',
    emergencyContactName: state.emergencyContactName || '',
    emergencyContactRelation: state.emergencyContactRelation || '',
    emergencyContactPhone: state.emergencyContactPhone || '',
    emergencyContactAddress: state.emergencyContactAddress || '',
    preferredLanguage: state.preferredLanguage || 'lo',
    shortBio: state.shortBio || '',
    departmentId: departmentId || '',
    linkedEmpId: linkedEmpId || '',
    source
  });
}

interface UnifiedProfileRow {
  rowKey: string;
  personalProfile: EmployeePersonalProfileRecord | null;
  employee: EmployeeRecord | null;
  isSelf: boolean;
  photoDataUrl: string;
  employeeCode: string;
  fullNameLo: string;
  fullNameEn: string;
  departmentId: string;
  phone: string;
  email: string;
  positionTitle: string;
  status: string;
  isArchived: boolean;
  hasPersonalDoc: boolean;
  completenessPercent: number;
}

export interface EmployeePersonalProfileModuleProps {
  profile: UserProfile;
  lang: LanguageCode;
  selectedDepartment: string;
  initialEmployeeId?: string;
  onNavigate: (mod: MainModuleId, hrmSub?: HrmSubmoduleId) => void;
  onOpenEmployeeRegistry?: (employeeId?: string, employeeCode?: string) => void;
  units: OrganizationalUnit[];
  offices: OfficeRecord[];
  positions: JobPosition[];
  employees: EmployeeRecord[];
  personalProfiles: EmployeePersonalProfileRecord[];
  employmentContracts: EmploymentContract[];
  transfers: EmployeeTransfer[];
  appointments: EmployeeAppointment[];
  statusHistory: EmployeeStatusHistory[];
  employeeSkills: EmployeeSkillRecord[];
  trainingEnrollments: TrainingEnrollmentRecord[];
  leaveTypes: LeaveTypeRecord[];
  leaveBalances: LeaveBalanceRecord[];
  leaveRequests: LeaveRequestRecord[];
  kpiEvaluations: KpiEvaluationRecord[];
  employeeKpiTargets: EmployeeKpiTargetRecord[];
  attendanceEvents: AttendanceEventRecord[];
}

function getInitials(name?: string): string {
  const cleaned = (name || '').trim();
  if (!cleaned) return 'LH';
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0].slice(0, 1)}${parts[1].slice(0, 1)}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

function escapeCsvCell(value: string | number | undefined | null): string {
  const raw = value === undefined || value === null ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

function generateSafeProfileDocId(): string {
  const ts = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 7);
  return `pp-${ts}-${rand}`;
}

function sanitizeFirestoreId(raw: string | undefined | null): string {
  const cleaned = (raw || '').trim().replace(/[^a-zA-Z0-9_-]/g, '-');
  return cleaned.slice(0, 128) || generateSafeProfileDocId();
}

function cleanPlaceholder(value?: string | null): string {
  const trimmed = (value || '').trim();
  return trimmed === '—' || trimmed === '-' ? '' : trimmed;
}

function createEmptyFormState(lang: LanguageCode, isLo: boolean): PersonalProfileFormInput {
  return {
    employeeCode: '',
    fullNameLo: '',
    fullNameEn: '',
    photoDataUrl: '',
    nickname: '',
    personalEmail: '',
    phone: '',
    secondaryPhone: '',
    nationality: isLo ? 'ລາວ' : 'Lao',
    maritalStatus: '',
    bloodGroup: '',
    currentVillage: '',
    currentDistrict: '',
    currentProvince: '',
    permanentAddress: '',
    emergencyContactName: '',
    emergencyContactRelation: '',
    emergencyContactPhone: '',
    emergencyContactAddress: '',
    preferredLanguage: lang,
    shortBio: ''
  };
}

export const EmployeePersonalProfileModule: React.FC<EmployeePersonalProfileModuleProps> = ({
  profile,
  lang,
  selectedDepartment,
  initialEmployeeId,
  onNavigate,
  onOpenEmployeeRegistry,
  units,
  offices,
  positions,
  employees,
  personalProfiles,
  employmentContracts,
  transfers,
  appointments,
  statusHistory,
  employeeSkills,
  trainingEnrollments,
  leaveTypes,
  leaveBalances,
  leaveRequests,
  kpiEvaluations,
  employeeKpiTargets,
  attendanceEvents
}) => {
  const isLo = lang === 'lo';
  const { pushToast } = useToast();

  const isHrOrSuper = profile.roleTemplate === 'SUPER_ADMIN' || profile.roleTemplate === 'HR_ADMIN';
  const isDeptAdmin = profile.roleTemplate === 'DEPARTMENT_ADMIN';
  const isAdminManager = isHrOrSuper || isDeptAdmin;
  const isAuditor = profile.roleTemplate === 'AUDITOR';
  const isUnassigned = profile.departmentId === 'UNASSIGNED';
  const canBrowseDirectory = [
    'SUPER_ADMIN',
    'HR_ADMIN',
    'DEPARTMENT_ADMIN',
    'EXECUTIVE_USER',
    'AUDITOR'
  ].includes(profile.roleTemplate);

  // Resolve the signed-in user's own EmployeeRecord & PersonalProfileRecord
  const ownEmployee = React.useMemo(() => {
    const emailLower = (profile.email || '').trim().toLowerCase();
    return (
      employees.find((e) => e.linkedUserId === profile.uid) ||
      (emailLower
        ? employees.find((e) => (e.email || '').trim().toLowerCase() === emailLower)
        : undefined) ||
      null
    );
  }, [employees, profile.uid, profile.email]);

  const ownPersonalProfile = React.useMemo(
    () =>
      personalProfiles.find((p) => p.id === profile.uid || p.linkedUserId === profile.uid) ||
      (ownEmployee
        ? personalProfiles.find(
            (p) =>
              p.employeeId === ownEmployee.id ||
              (ownEmployee.linkedUserId && p.linkedUserId === ownEmployee.linkedUserId)
          )
        : undefined) ||
      null,
    [personalProfiles, profile.uid, ownEmployee]
  );

  // Synchronize department scope 1:1 with Employee Registry (ທະບຽນພະນັກງານ)
  const scopedEmployees = React.useMemo(
    () => filterRecordsByDepartment(employees, selectedDepartment),
    [employees, selectedDepartment]
  );

  const scopedEmployeeIdSet = React.useMemo(
    () => new Set(scopedEmployees.map((e) => e.id)),
    [scopedEmployees]
  );

  const scopedPersonalProfiles = React.useMemo(() => {
    if (!selectedDepartment || selectedDepartment === 'ALL') return personalProfiles;
    return personalProfiles.filter((pp) => {
      const refEmp = resolveReferencedEmployee(pp, employees);
      if (refEmp) return scopedEmployeeIdSet.has(refEmp.id);
      return pp.departmentId === selectedDepartment;
    });
  }, [personalProfiles, employees, scopedEmployeeIdSet, selectedDepartment]);

  // Build unified directory rows anchored to Employee Registry (ທະບຽນພະນັກງານ) as master reference
  const allUnifiedRows: UnifiedProfileRow[] = React.useMemo(() => {
    const rows: UnifiedProfileRow[] = [];
    const matchedEmployeeIds = new Set<string>();

    const findPositionTitle = (emp: EmployeeRecord | null, isSelf: boolean): string => {
      if (emp?.jobPositionTitle) return emp.jobPositionTitle;
      if (emp?.positionId) {
        const pos = positions.find((p) => p.id === emp.positionId);
        if (pos) return isLo ? pos.titleLo : pos.titleEn;
      }
      return isSelf ? translateRole(profile.roleTemplate, lang) : '—';
    };

    // 1. Add every persisted EmployeePersonalProfileRecord referencing its master EmployeeRecord
    for (const pp of scopedPersonalProfiles) {
      const linkedEmp = resolveReferencedEmployee(pp, employees);
      if (linkedEmp) matchedEmployeeIds.add(linkedEmp.id);

      const isSelf =
        pp.id === profile.uid ||
        pp.linkedUserId === profile.uid ||
        (ownEmployee !== null && linkedEmp?.id === ownEmployee.id);

      const comp = calculateProfileCompleteness(linkedEmp, pp);
      rows.push({
        rowKey: `pp:${pp.id}`,
        personalProfile: pp,
        employee: linkedEmp,
        isSelf,
        photoDataUrl: pp.photoDataUrl || '',
        // Authoritative identity fields always prioritize Employee Registry (ທະບຽນພະນັກງານ)
        employeeCode: linkedEmp?.employeeCode || pp.employeeCode || '—',
        fullNameLo:
          linkedEmp?.fullNameLo ||
          pp.fullNameLo ||
          (isSelf ? profile.displayName || profile.email : '—'),
        fullNameEn: linkedEmp?.fullNameEn || pp.fullNameEn || '',
        departmentId: linkedEmp?.departmentId || pp.departmentId || profile.departmentId,
        phone: pp.phone || linkedEmp?.phone || '—',
        email: linkedEmp?.email || pp.personalEmail || (isSelf ? profile.email : '—'),
        positionTitle: findPositionTitle(linkedEmp, isSelf),
        status: pp.status === 'ARCHIVED' ? 'ARCHIVED' : linkedEmp?.employmentStatus || pp.status,
        isArchived: pp.status === 'ARCHIVED',
        hasPersonalDoc: true,
        completenessPercent: comp.percent
      });
    }

    // 2. Add remaining Employees from Employee Registry (ທະບຽນພະນັກງານ) without a personal profile doc yet
    for (const emp of scopedEmployees) {
      if (matchedEmployeeIds.has(emp.id)) continue;
      const isSelf =
        emp.linkedUserId === profile.uid || (ownEmployee !== null && emp.id === ownEmployee.id);
      const comp = calculateProfileCompleteness(emp, null);
      rows.push({
        rowKey: `emp:${emp.id}`,
        personalProfile: null,
        employee: emp,
        isSelf,
        photoDataUrl: '',
        employeeCode: emp.employeeCode || '—',
        fullNameLo: emp.fullNameLo || '—',
        fullNameEn: emp.fullNameEn || '',
        departmentId: emp.departmentId || profile.departmentId,
        phone: emp.phone || '—',
        email: emp.email || '—',
        positionTitle: findPositionTitle(emp, isSelf),
        status: emp.employmentStatus || 'ACTIVE',
        isArchived: false,
        hasPersonalDoc: false,
        completenessPercent: comp.percent
      });
    }

    return rows.sort((a, b) => {
      if (a.isArchived !== b.isArchived) return a.isArchived ? 1 : -1;
      const codeCmp = (a.employeeCode || '').localeCompare(b.employeeCode || '');
      if (codeCmp !== 0) return codeCmp;
      return (a.fullNameLo || '').localeCompare(b.fullNameLo || '');
    });
  }, [scopedPersonalProfiles, scopedEmployees, employees, positions, ownEmployee, profile, isLo, lang]);

  const archivedCount = React.useMemo(
    () => allUnifiedRows.filter((r) => r.isArchived).length,
    [allUnifiedRows]
  );

  // State
  const [selectedRowKey, setSelectedRowKey] = React.useState<string>('SELF');
  const [directoryDepartmentFilter, setDirectoryDepartmentFilter] = React.useState<string>('ALL');
  const [directorySearch, setDirectorySearch] = React.useState('');
  const [showArchived, setShowArchived] = React.useState(false);
  const [detailViewMode, setDetailViewMode] = React.useState<DetailViewMode>('a4');
  const [activeTab, setActiveTab] = React.useState<PersonalProfileTab>('overview');
  const [drawerOpen, setDrawerOpen] = React.useState(false);
  const [drawerMode, setDrawerMode] = React.useState<DrawerMode>('EDIT');
  const [createSource, setCreateSource] = React.useState<CreateProfileSource>('REGISTRY');
  const [editingRow, setEditingRow] = React.useState<UnifiedProfileRow | null>(null);
  const [linkedEmployeeSelection, setLinkedEmployeeSelection] = React.useState<string>('');
  const [formDepartmentId, setFormDepartmentId] = React.useState<string>(profile.departmentId);
  const [formState, setFormState] = React.useState<PersonalProfileFormInput>(() =>
    createEmptyFormState(lang, isLo)
  );
  const [formErrors, setFormErrors] = React.useState<Record<string, string>>({});
  const [saveError, setSaveError] = React.useState<string | null>(null);
  const [photoProcessing, setPhotoProcessing] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [downloadingPdf, setDownloadingPdf] = React.useState(false);
  const [printingA4, setPrintingA4] = React.useState(false);
  const [archiveTarget, setArchiveTarget] = React.useState<UnifiedProfileRow | null>(null);
  const [activeEditorSection, setActiveEditorSection] = React.useState<EditorSectionId>('photo');
  const [initialEditorSnapshot, setInitialEditorSnapshot] = React.useState<string>('');
  const [confirmDiscardOpen, setConfirmDiscardOpen] = React.useState(false);

  const detailSectionRef = React.useRef<HTMLDivElement | null>(null);
  const photoInputRef = React.useRef<HTMLInputElement | null>(null);
  const pendingScrollSectionRef = React.useRef<EditorSectionId | null>(null);
  const editorScrollContainerRef = React.useRef<HTMLDivElement | null>(null);
  const editorSectionRefs = React.useRef<Record<EditorSectionId, HTMLElement | null>>({
    photo: null,
    identity: null,
    personal: null,
    contact: null,
    address: null,
    emergency: null
  });

  const editorSections = React.useMemo<
    Array<{ id: EditorSectionId; num: string; label: string; shortLabel: string }>
  >(
    () => [
      {
        id: 'photo',
        num: '01',
        label: isLo ? 'ຮູບພະນັກງານ' : 'Employee Photo',
        shortLabel: isLo ? 'ຮູບພາບ' : 'Photo'
      },
      {
        id: 'identity',
        num: '02',
        label: isLo ? 'ຂໍ້ມູນຫຼັກ & ທະບຽນ' : 'Core Identity & Registry',
        shortLabel: isLo ? 'ຂໍ້ມູນຫຼັກ' : 'Identity'
      },
      {
        id: 'personal',
        num: '03',
        label: isLo ? 'ຂໍ້ມູນສ່ວນຕົວພື້ນຖານ' : 'Basic Personal Details',
        shortLabel: isLo ? 'ສ່ວນຕົວ' : 'Personal'
      },
      {
        id: 'contact',
        num: '04',
        label: isLo ? 'ຂໍ້ມູນການຕິດຕໍ່' : 'Contact Details',
        shortLabel: isLo ? 'ຕິດຕໍ່' : 'Contact'
      },
      {
        id: 'address',
        num: '05',
        label: isLo ? 'ທີ່ຢູ່ປັດຈຸບັນ & ຖາວອນ' : 'Residential Address',
        shortLabel: isLo ? 'ທີ່ຢູ່' : 'Address'
      },
      {
        id: 'emergency',
        num: '06',
        label: isLo ? 'ຜູ້ຕິດຕໍ່ສຸກເສີນ & ໝາຍເຫດ' : 'Emergency & Notes',
        shortLabel: isLo ? 'ສຸກເສີນ' : 'Emergency'
      }
    ],
    [isLo]
  );

  const currentEditorSnapshot = React.useMemo(
    () =>
      serializeEditorSnapshot(
        formState,
        formDepartmentId,
        linkedEmployeeSelection,
        createSource
      ),
    [formState, formDepartmentId, linkedEmployeeSelection, createSource]
  );

  const isFormDirty =
    drawerOpen &&
    initialEditorSnapshot !== '' &&
    currentEditorSnapshot !== initialEditorSnapshot;

  const sectionErrorCounts = React.useMemo(() => {
    const counts: Record<EditorSectionId, number> = {
      photo: 0,
      identity: 0,
      personal: 0,
      contact: 0,
      address: 0,
      emergency: 0
    };
    Object.keys(formErrors).forEach((field) => {
      const sec = EDITOR_FIELD_TO_SECTION[field] || 'identity';
      counts[sec] += 1;
    });
    return counts;
  }, [formErrors]);

  const totalFormErrors = React.useMemo(
    () => Object.keys(formErrors).length,
    [formErrors]
  );

  const firstErrorSection = React.useMemo<EditorSectionId | null>(() => {
    const firstField = Object.keys(formErrors)[0];
    if (!firstField) return null;
    return EDITOR_FIELD_TO_SECTION[firstField] || 'identity';
  }, [formErrors]);

  const scrollToEditorSection = React.useCallback((sectionId: EditorSectionId) => {
    setActiveEditorSection(sectionId);
    const container = editorScrollContainerRef.current;
    const target = editorSectionRefs.current[sectionId];
    if (container && target) {
      const containerRect = container.getBoundingClientRect();
      const targetRect = target.getBoundingClientRect();
      const offsetTop = targetRect.top - containerRect.top + container.scrollTop - 20;
      container.scrollTo({
        top: Math.max(0, offsetTop),
        behavior: 'smooth'
      });
    }
  }, []);

  const closeEditorImmediately = React.useCallback(() => {
    setConfirmDiscardOpen(false);
    setDrawerOpen(false);
    setInitialEditorSnapshot('');
    setFormErrors({});
    setSaveError(null);
  }, []);

  const handleRequestCloseEditor = React.useCallback(() => {
    if (saving) return;
    if (isFormDirty) {
      setConfirmDiscardOpen(true);
      return;
    }
    closeEditorImmediately();
  }, [saving, isFormDirty, closeEditorImmediately]);

  // Lock background page scroll & bind Escape key while full-screen editor pop-up is open
  React.useEffect(() => {
    if (!drawerOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      if (confirmDiscardOpen) {
        if (!saving) setConfirmDiscardOpen(false);
        return;
      }
      handleRequestCloseEditor();
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [drawerOpen, confirmDiscardOpen, saving, handleRequestCloseEditor]);

  // Auto-scroll to targeted section (or top) when full-screen editor opens
  React.useEffect(() => {
    if (!drawerOpen) return;
    const targetSection = pendingScrollSectionRef.current;
    pendingScrollSectionRef.current = null;
    const frame = window.requestAnimationFrame(() => {
      if (targetSection) {
        scrollToEditorSection(targetSection);
      } else {
        setActiveEditorSection('photo');
        editorScrollContainerRef.current?.scrollTo({ top: 0 });
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [drawerOpen, scrollToEditorSection]);

  const handleEditorScroll = React.useCallback(() => {
    const container = editorScrollContainerRef.current;
    if (!container) return;
    const containerTop = container.getBoundingClientRect().top;
    const orderedIds: EditorSectionId[] = [
      'photo',
      'identity',
      'personal',
      'contact',
      'address',
      'emergency'
    ];
    let current: EditorSectionId = 'photo';
    for (const id of orderedIds) {
      const el = editorSectionRefs.current[id];
      if (!el) continue;
      if (el.getBoundingClientRect().top - containerTop <= 110) {
        current = id;
      }
    }
    setActiveEditorSection((prev) => (prev === current ? prev : current));
  }, []);

  // Reset local directory department filter when global department scope changes
  React.useEffect(() => {
    setDirectoryDepartmentFilter('ALL');
  }, [selectedDepartment]);

  // Department filter options for the personal profiles directory (deduplicated by normalized department code)
  const directoryDepartmentOptions = React.useMemo(() => {
    const visibleRows = allUnifiedRows.filter((row) => showArchived || !row.isArchived);
    const countsByKey = new Map<string, number>();
    const rawIdByKey = new Map<string, string>();

    for (const row of visibleRows) {
      const key = normalizeDepartmentKey(row.departmentId);
      if (!key || key === 'ALL') continue;
      countsByKey.set(key, (countsByKey.get(key) || 0) + 1);
      if (!rawIdByKey.has(key)) {
        rawIdByKey.set(key, row.departmentId);
      }
    }

    const optionMap = new Map<string, { value: string; code: string; name: string; count: number; isExecutive: boolean }>();

    for (const unit of units) {
      if (!unit.departmentId || unit.departmentId === 'UNASSIGNED') continue;
      if (selectedDepartment && selectedDepartment !== 'ALL' && !matchesDepartmentScope(unit.departmentId, selectedDepartment)) {
        continue;
      }
      const key = normalizeDepartmentKey(unit.departmentId);
      if (!key || key === 'ALL') continue;
      if (!optionMap.has(key)) {
        optionMap.set(key, {
          value: unit.departmentId,
          code: formatDepartmentCode(unit.code || unit.departmentId),
          name: isLo ? unit.nameLo : unit.nameEn,
          count: countsByKey.get(key) || 0,
          isExecutive: unit.unitType === 'EXECUTIVE_MANAGEMENT'
        });
      }
    }

    // Include any department present on rows that is not listed in organizational units
    for (const [key, count] of countsByKey.entries()) {
      if (!optionMap.has(key)) {
        const rawId = rawIdByKey.get(key) || key;
        const code = formatDepartmentCode(rawId);
        optionMap.set(key, {
          value: rawId,
          code,
          name: '',
          count,
          isExecutive: false
        });
      }
    }

    const sortedItems = Array.from(optionMap.values()).sort((a, b) => {
      if (a.isExecutive !== b.isExecutive) return a.isExecutive ? -1 : 1;
      return a.code.localeCompare(b.code);
    });

    return [
      {
        value: 'ALL',
        label: isLo
          ? `ທຸກພະແນກ (${visibleRows.length})`
          : `All Departments (${visibleRows.length})`
      },
      ...sortedItems.map((item) => ({
        value: item.value,
        label: item.name
          ? `${item.code} · ${item.name} (${item.count})`
          : `${item.code} (${item.count})`
      }))
    ];
  }, [allUnifiedRows, showArchived, units, selectedDepartment, isLo]);

  // Filtered directory rows for the table
  const filteredRows = React.useMemo(() => {
    const q = directorySearch.trim().toLowerCase();
    return allUnifiedRows.filter((row) => {
      if (!showArchived && row.isArchived) return false;
      if (
        directoryDepartmentFilter !== 'ALL' &&
        !matchesDepartmentScope(row.departmentId, directoryDepartmentFilter)
      ) {
        return false;
      }
      if (!q) return true;
      const hay = [
        row.employeeCode,
        row.fullNameLo,
        row.fullNameEn,
        row.phone,
        row.email,
        row.positionTitle,
        row.departmentId,
        formatDepartmentCode(row.departmentId)
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [allUnifiedRows, directoryDepartmentFilter, directorySearch, showArchived]);

  // Auto-select employee when navigated directly from Employee Registry (ທະບຽນພະນັກງານ)
  React.useEffect(() => {
    if (!initialEmployeeId) return;
    const match = allUnifiedRows.find(
      (r) =>
        r.employee?.id === initialEmployeeId ||
        r.personalProfile?.employeeId === initialEmployeeId
    );
    if (match) {
      setSelectedRowKey(match.rowKey);
      setDetailViewMode('a4');
    }
  }, [initialEmployeeId, allUnifiedRows]);

  // Employees in Employee Registry (ທະບຽນພະນັກງານ) without a personal profile yet
  const unlinkedEmployees = React.useMemo(() => {
    const linkedIds = new Set<string>();
    const linkedUids = new Set<string>();
    personalProfiles.forEach((p) => {
      const refEmp = resolveReferencedEmployee(p, employees);
      if (refEmp) linkedIds.add(refEmp.id);
      if (p.employeeId) linkedIds.add(p.employeeId);
      if (p.linkedUserId) linkedUids.add(p.linkedUserId);
      linkedIds.add(p.id);
    });
    return scopedEmployees
      .filter((e) => {
        if (linkedIds.has(e.id)) return false;
        if (e.linkedUserId && linkedUids.has(e.linkedUserId)) return false;
        if (isDeptAdmin && e.departmentId !== profile.departmentId) return false;
        return true;
      })
      .sort((a, b) => (a.employeeCode || '').localeCompare(b.employeeCode || ''));
  }, [scopedEmployees, employees, personalProfiles, isDeptAdmin, profile.departmentId]);

  // Resolve currently selected row for Detail Panel
  const selfRow: UnifiedProfileRow | null = React.useMemo(
    () => allUnifiedRows.find((r) => r.isSelf) || null,
    [allUnifiedRows]
  );

  const activeRow: UnifiedProfileRow | null = React.useMemo(() => {
    if (selectedRowKey === 'SELF') {
      return selfRow || allUnifiedRows.find((r) => !r.isArchived) || allUnifiedRows[0] || null;
    }
    return (
      allUnifiedRows.find((r) => r.rowKey === selectedRowKey) ||
      selfRow ||
      allUnifiedRows.find((r) => !r.isArchived) ||
      allUnifiedRows[0] ||
      null
    );
  }, [selectedRowKey, allUnifiedRows, selfRow]);

  const activeEmployee: EmployeeRecord | null = activeRow?.employee || (selectedRowKey === 'SELF' ? ownEmployee : null);
  const activePersonalProfile: EmployeePersonalProfileRecord | null =
    activeRow?.personalProfile || (selectedRowKey === 'SELF' ? ownPersonalProfile : null);
  const isViewingSelf = activeRow ? activeRow.isSelf : true;

  // Permission helpers per row
  const canManageRow = (row: UnifiedProfileRow | null): boolean => {
    if (isAuditor || isUnassigned) return false;
    if (isHrOrSuper) return true;
    const dept = row?.departmentId || profile.departmentId;
    if (!dept || dept === 'UNASSIGNED') return false;
    if (isDeptAdmin) return dept === profile.departmentId;
    return false;
  };

  const canEditRow = (row: UnifiedProfileRow | null): boolean => {
    if (isAuditor || isUnassigned) return false;
    if (canManageRow(row)) return true;
    const dept = row?.departmentId || profile.departmentId;
    if (!dept || dept === 'UNASSIGNED') return false;
    // Self-owner can edit their own active profile
    if (row ? row.isSelf && !row.isArchived : true) return true;
    return false;
  };

  const canCreateNew =
    !isAuditor && !isUnassigned && (isHrOrSuper || isDeptAdmin || !ownPersonalProfile);
  const canEditCurrentProfile = canEditRow(activeRow);
  const canArchiveCurrentProfile =
    Boolean(activeRow?.hasPersonalDoc) && !activeRow?.isArchived && canManageRow(activeRow);
  const canRestoreCurrentProfile =
    Boolean(activeRow?.hasPersonalDoc) && Boolean(activeRow?.isArchived) && canManageRow(activeRow);

  // Derived display metadata for Detail Panel & A4 Form (Employee Registry takes precedence)
  const targetDepartmentId =
    activeEmployee?.departmentId || activePersonalProfile?.departmentId || profile.departmentId;
  const activePhotoDataUrl = activePersonalProfile?.photoDataUrl || '';
  const displayNameLo =
    activeEmployee?.fullNameLo ||
    activePersonalProfile?.fullNameLo ||
    (isViewingSelf ? profile.displayName || profile.email : '—');
  const displayNameEn = activeEmployee?.fullNameEn || activePersonalProfile?.fullNameEn || '';
  const employeeCode = activeEmployee?.employeeCode || activePersonalProfile?.employeeCode || '—';
  const unitRecord = units.find(
    (u) => u.departmentId === targetDepartmentId || u.id === targetDepartmentId
  );
  const departmentLabel = unitRecord
    ? isLo
      ? unitRecord.nameLo
      : unitRecord.nameEn
    : formatDepartmentCode(targetDepartmentId);
  const departmentCode = formatDepartmentCode(unitRecord?.code || targetDepartmentId);
  const officeRecord = offices.find((o) => o.departmentId === targetDepartmentId);
  const positionRecord = activeEmployee?.positionId
    ? positions.find((p) => p.id === activeEmployee.positionId)
    : undefined;
  const positionTitle =
    activeEmployee?.jobPositionTitle ||
    (positionRecord ? (isLo ? positionRecord.titleLo : positionRecord.titleEn) : '') ||
    (isViewingSelf ? translateRole(profile.roleTemplate, lang) : '—');
  const computedAge = computeAgeYears(activeEmployee?.birthDate, activeEmployee?.ageYears);
  const tenure = React.useMemo(
    () => calculateServiceTenure(activeEmployee?.hireDate),
    [activeEmployee?.hireDate]
  );
  const completeness = React.useMemo(
    () => calculateProfileCompleteness(activeEmployee, activePersonalProfile),
    [activeEmployee, activePersonalProfile]
  );

  // Scoped related records for the active employee
  const targetEmployeeId = activeEmployee?.id || activePersonalProfile?.employeeId || '';
  const targetUid = isViewingSelf
    ? profile.uid
    : activePersonalProfile?.linkedUserId || activeEmployee?.linkedUserId || '';

  const employeeContracts = React.useMemo(
    () =>
      targetEmployeeId
        ? employmentContracts
            .filter((c) => c.employeeId === targetEmployeeId)
            .sort((a, b) => (b.startDate || '').localeCompare(a.startDate || ''))
        : [],
    [employmentContracts, targetEmployeeId]
  );

  const careerTimeline = React.useMemo(() => {
    if (!targetEmployeeId) return [];
    const items: Array<{
      id: string;
      date: string;
      kind: 'TRANSFER' | 'APPOINTMENT' | 'STATUS';
      title: string;
      detail: string;
      status: string;
    }> = [];

    transfers
      .filter((t) => t.employeeId === targetEmployeeId)
      .forEach((t) => {
        items.push({
          id: `tr-${t.id}`,
          date: t.effectiveDate || (t.createdAt || '').slice(0, 10),
          kind: 'TRANSFER',
          title: isLo
            ? `ການໂອນຍ້າຍພະແນກ: ${formatDepartmentCode(t.fromDepartmentId)} → ${formatDepartmentCode(t.toDepartmentId)}`
            : `Department Transfer: ${formatDepartmentCode(t.fromDepartmentId)} → ${formatDepartmentCode(t.toDepartmentId)}`,
          detail: t.reason || '—',
          status: t.status
        });
      });

    appointments
      .filter((a) => a.employeeId === targetEmployeeId)
      .forEach((a) => {
        items.push({
          id: `ap-${a.id}`,
          date: a.effectiveDate || (a.createdAt || '').slice(0, 10),
          kind: 'APPOINTMENT',
          title: isLo
            ? `ແຕ່ງຕັ້ງຕຳແໜ່ງ: ${a.targetPositionTitle}`
            : `Position Appointment: ${a.targetPositionTitle}`,
          detail: a.documentRef ? `${isLo ? 'ເລກທີເອກະສານ' : 'Ref'}: ${a.documentRef}` : '—',
          status: a.status
        });
      });

    statusHistory
      .filter((h) => h.employeeId === targetEmployeeId)
      .forEach((h) => {
        items.push({
          id: `sh-${h.id}`,
          date: h.effectiveDate || (h.createdAt || '').slice(0, 10),
          kind: 'STATUS',
          title: translateDomainEnum(h.eventType, lang),
          detail: [
            h.previousValue ? `${h.previousValue} → ${h.newValue}` : h.newValue,
            h.reason
          ]
            .filter(Boolean)
            .join(' · '),
          status: 'COMPLETED'
        });
      });

    return items.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }, [targetEmployeeId, transfers, appointments, statusHistory, isLo, lang]);

  const scopedSkills = React.useMemo(
    () =>
      employeeSkills.filter(
        (s) =>
          s.status !== 'ARCHIVED' &&
          ((targetEmployeeId && s.employeeId === targetEmployeeId) ||
            (targetUid && s.linkedUserId === targetUid))
      ),
    [employeeSkills, targetEmployeeId, targetUid]
  );

  const scopedTrainings = React.useMemo(
    () =>
      trainingEnrollments
        .filter((tr) => targetEmployeeId && tr.employeeId === targetEmployeeId)
        .sort((a, b) =>
          (b.completionDate || b.createdAt || '').localeCompare(a.completionDate || a.createdAt || '')
        ),
    [trainingEnrollments, targetEmployeeId]
  );

  const currentYear = new Date().getFullYear();
  const scopedLeaveBalances = React.useMemo(
    () =>
      leaveBalances.filter(
        (b) =>
          targetEmployeeId &&
          b.employeeId === targetEmployeeId &&
          (!b.year || b.year === currentYear)
      ),
    [leaveBalances, targetEmployeeId, currentYear]
  );

  const scopedLeaveRequests = React.useMemo(
    () =>
      leaveRequests
        .filter(
          (l) =>
            (targetEmployeeId && l.employeeId === targetEmployeeId) ||
            (isViewingSelf && l.createdBy === profile.uid)
        )
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
    [leaveRequests, targetEmployeeId, isViewingSelf, profile.uid]
  );

  const scopedKpiEvals = React.useMemo(
    () =>
      kpiEvaluations
        .filter(
          (k) =>
            (targetEmployeeId && k.employeeId === targetEmployeeId) ||
            (targetUid && k.linkedUserId === targetUid)
        )
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
    [kpiEvaluations, targetEmployeeId, targetUid]
  );

  const scopedKpiTargets = React.useMemo(
    () =>
      employeeKpiTargets
        .filter(
          (k) =>
            (targetEmployeeId && k.employeeId === targetEmployeeId) ||
            (targetUid && k.linkedUserId === targetUid)
        )
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
    [employeeKpiTargets, targetEmployeeId, targetUid]
  );

  const scopedAttendance = React.useMemo(
    () =>
      attendanceEvents
        .filter(
          (ev) =>
            (targetEmployeeId && ev.employeeId === targetEmployeeId) ||
            (isViewingSelf && ev.createdBy === profile.uid)
        )
        .sort((a, b) => (b.eventTimestamp || '').localeCompare(a.eventTimestamp || '')),
    [attendanceEvents, targetEmployeeId, isViewingSelf, profile.uid]
  );

  const totalRemainingLeave = scopedLeaveBalances.reduce(
    (sum, b) => sum + (Number(b.remaining) || 0),
    0
  );
  const latestKpiScore = scopedKpiEvals[0]?.weightedScore;

  // Department options for Create / Edit drawer
  const departmentSelectOptions = React.useMemo(() => {
    const activeUnits = units.filter((u) => u.departmentId && u.departmentId !== 'UNASSIGNED');
    const baseOptions =
      activeUnits.length > 0
        ? activeUnits.map((u) => ({
            value: u.departmentId,
            label: `${formatDepartmentCode(u.code || u.departmentId)} · ${isLo ? u.nameLo : u.nameEn}`
          }))
        : [
            {
              value: profile.departmentId,
              label: formatDepartmentCode(profile.departmentId)
            }
          ];
    if (
      formDepartmentId &&
      formDepartmentId !== 'UNASSIGNED' &&
      !baseOptions.some((o) => o.value === formDepartmentId)
    ) {
      return [
        {
          value: formDepartmentId,
          label: formatDepartmentCode(formDepartmentId)
        },
        ...baseOptions
      ];
    }
    return baseOptions;
  }, [units, isLo, profile.departmentId, formDepartmentId]);

  // Helper to suggest the next LHSE employee code when creating a brand-new employee + personal profile
  const suggestNextEmployeeCode = React.useCallback((): string => {
    let maxNum = employees.length;
    employees.forEach((emp) => {
      const m = (emp.employeeCode || '').match(/(\d+)$/);
      if (m) {
        const parsed = parseInt(m[1], 10);
        if (!Number.isNaN(parsed) && parsed > maxNum) maxNum = parsed;
      }
    });
    return `LHSE-${String(maxNum + 1).padStart(4, '0')}`;
  }, [employees]);

  // Selectable Employee Registry list for admins (unlinked first, followed by linked)
  const selectableRegistryEmployees = React.useMemo(() => {
    const unlinkedSet = new Set(unlinkedEmployees.map((e) => e.id));
    const basePool = isHrOrSuper
      ? employees
      : employees.filter((e) => e.departmentId === profile.departmentId);
    const sorted = [...basePool].sort((a, b) => {
      const aUnlinked = unlinkedSet.has(a.id) ? 0 : 1;
      const bUnlinked = unlinkedSet.has(b.id) ? 0 : 1;
      if (aUnlinked !== bUnlinked) return aUnlinked - bUnlinked;
      return (a.employeeCode || '').localeCompare(b.employeeCode || '');
    });
    return sorted.map((emp) => ({
      emp,
      isUnlinked: unlinkedSet.has(emp.id)
    }));
  }, [employees, unlinkedEmployees, isHrOrSuper, profile.departmentId]);

  // Open CREATE full-screen editor pop-up
  const openCreateDrawer = () => {
    if (!canCreateNew) return;
    setFormErrors({});
    setSaveError(null);
    setConfirmDiscardOpen(false);
    setDrawerMode('CREATE');
    setEditingRow(null);

    const defaultDept = isHrOrSuper
      ? (selectedDepartment && selectedDepartment !== 'ALL'
          ? selectedDepartment
          : departmentSelectOptions[0]?.value || profile.departmentId)
      : profile.departmentId;

    let nextSource: CreateProfileSource = 'REGISTRY';
    let nextLinked = '';
    let nextDept = defaultDept;
    let nextFormState: PersonalProfileFormInput = createEmptyFormState(lang, isLo);

    if (!isAdminManager) {
      // Self-service initial creation for own profile
      nextSource = 'REGISTRY';
      nextLinked = ownEmployee?.id || '';
      nextDept = ownEmployee?.departmentId || profile.departmentId;
      nextFormState = {
        ...createEmptyFormState(lang, isLo),
        employeeCode: cleanPlaceholder(ownEmployee?.employeeCode),
        fullNameLo: cleanPlaceholder(ownEmployee?.fullNameLo || profile.displayName || profile.email),
        fullNameEn: cleanPlaceholder(ownEmployee?.fullNameEn),
        phone: cleanPlaceholder(ownEmployee?.phone)
      };
    } else if (unlinkedEmployees.length > 0) {
      // Auto-select the first unlinked employee from Employee Registry so the form is immediately ready
      const firstEmp = unlinkedEmployees[0];
      nextSource = 'REGISTRY';
      nextLinked = firstEmp.id;
      nextDept = firstEmp.departmentId || defaultDept;
      nextFormState = {
        ...createEmptyFormState(lang, isLo),
        employeeCode: cleanPlaceholder(firstEmp.employeeCode),
        fullNameLo: cleanPlaceholder(firstEmp.fullNameLo),
        fullNameEn: cleanPlaceholder(firstEmp.fullNameEn),
        phone: cleanPlaceholder(firstEmp.phone)
      };
    } else {
      // No unlinked employees left -> open directly in NEW_EMPLOYEE mode with editable identity fields
      nextSource = 'NEW_EMPLOYEE';
      nextLinked = '';
      nextDept = defaultDept;
      nextFormState = {
        ...createEmptyFormState(lang, isLo),
        employeeCode: suggestNextEmployeeCode()
      };
    }

    setCreateSource(nextSource);
    setLinkedEmployeeSelection(nextLinked);
    setFormDepartmentId(nextDept);
    setFormState(nextFormState);
    setInitialEditorSnapshot(
      serializeEditorSnapshot(nextFormState, nextDept, nextLinked, nextSource)
    );
    pendingScrollSectionRef.current = null;
    setActiveEditorSection('photo');
    setDrawerOpen(true);
  };

  // Switch between referencing an existing Employee Registry record vs creating a new employee + profile
  const handleSwitchCreateSource = (nextSource: CreateProfileSource) => {
    setCreateSource(nextSource);
    setFormErrors({});
    setSaveError(null);
    if (nextSource === 'NEW_EMPLOYEE') {
      setLinkedEmployeeSelection('');
      setFormState((prev) => ({
        ...prev,
        employeeCode: suggestNextEmployeeCode(),
        fullNameLo: '',
        fullNameEn: ''
      }));
      const defaultDept = isHrOrSuper
        ? (selectedDepartment && selectedDepartment !== 'ALL'
            ? selectedDepartment
            : departmentSelectOptions[0]?.value || profile.departmentId)
        : profile.departmentId;
      setFormDepartmentId(defaultDept);
    } else {
      const candidate = unlinkedEmployees[0] || selectableRegistryEmployees[0]?.emp || null;
      if (candidate) {
        handleSelectLinkedEmployee(candidate.id);
      } else {
        setLinkedEmployeeSelection('');
      }
    }
  };

  // Open EDIT full-screen editor pop-up for a specific row (or active row), optionally scrolling to a target section
  const openEditDrawerForRow = (
    row: UnifiedProfileRow | null,
    targetSection?: EditorSectionId
  ) => {
    if (!canEditRow(row)) return;
    const pp = row?.personalProfile || (row === null ? activePersonalProfile : null);
    const emp = row?.employee || (row === null ? activeEmployee : null);
    const rowIsSelf = row ? row.isSelf : isViewingSelf;

    const nextLinked = emp?.id || pp?.employeeId || '';
    const nextDept = emp?.departmentId || pp?.departmentId || profile.departmentId;
    const nextFormState: PersonalProfileFormInput = {
      employeeCode: cleanPlaceholder(emp?.employeeCode || pp?.employeeCode),
      fullNameLo:
        cleanPlaceholder(emp?.fullNameLo || pp?.fullNameLo) ||
        (rowIsSelf ? cleanPlaceholder(profile.displayName || profile.email) : ''),
      fullNameEn: cleanPlaceholder(emp?.fullNameEn || pp?.fullNameEn),
      photoDataUrl: pp?.photoDataUrl || '',
      nickname: cleanPlaceholder(pp?.nickname),
      personalEmail: cleanPlaceholder(pp?.personalEmail),
      phone: cleanPlaceholder(pp?.phone || emp?.phone),
      secondaryPhone: cleanPlaceholder(pp?.secondaryPhone),
      nationality: cleanPlaceholder(pp?.nationality) || (isLo ? 'ລາວ' : 'Lao'),
      maritalStatus: (pp?.maritalStatus as MaritalStatus) || '',
      bloodGroup: (pp?.bloodGroup as BloodGroup) || '',
      currentVillage: cleanPlaceholder(pp?.currentVillage),
      currentDistrict: cleanPlaceholder(pp?.currentDistrict),
      currentProvince: cleanPlaceholder(pp?.currentProvince),
      permanentAddress: cleanPlaceholder(pp?.permanentAddress),
      emergencyContactName: cleanPlaceholder(pp?.emergencyContactName),
      emergencyContactRelation: cleanPlaceholder(pp?.emergencyContactRelation),
      emergencyContactPhone: cleanPlaceholder(pp?.emergencyContactPhone),
      emergencyContactAddress: cleanPlaceholder(pp?.emergencyContactAddress),
      preferredLanguage: pp?.preferredLanguage || lang,
      shortBio: pp?.shortBio || ''
    };

    setFormErrors({});
    setSaveError(null);
    setConfirmDiscardOpen(false);
    setDrawerMode('EDIT');
    setCreateSource('REGISTRY');
    setEditingRow(row);
    setLinkedEmployeeSelection(nextLinked);
    setFormDepartmentId(nextDept);
    setFormState(nextFormState);
    setInitialEditorSnapshot(
      serializeEditorSnapshot(nextFormState, nextDept, nextLinked, 'REGISTRY')
    );
    pendingScrollSectionRef.current = targetSection || null;
    setActiveEditorSection(targetSection || 'photo');
    setDrawerOpen(true);
  };

  // Handle selecting an employee from Employee Registry (ທະບຽນພະນັກງານ)
  const handleSelectLinkedEmployee = (empId: string) => {
    setLinkedEmployeeSelection(empId);
    setSaveError(null);
    setFormErrors((prev) => {
      if (!prev.employeeId) return prev;
      const next = { ...prev };
      delete next.employeeId;
      return next;
    });
    if (!empId) {
      setFormState((prev) => ({
        ...prev,
        employeeCode: '',
        fullNameLo: '',
        fullNameEn: ''
      }));
      return;
    }
    const emp = employees.find((e) => e.id === empId);
    if (!emp) return;
    // If this employee already has a personal profile, pre-populate existing personal fields cleanly
    const existingPp =
      personalProfiles.find(
        (p) =>
          p.employeeId === emp.id ||
          (emp.linkedUserId && p.linkedUserId === emp.linkedUserId) ||
          p.id === emp.id
      ) || null;
    setFormDepartmentId(emp.departmentId || formDepartmentId);
    setFormState((prev) => ({
      ...prev,
      employeeCode: cleanPlaceholder(emp.employeeCode),
      fullNameLo: cleanPlaceholder(emp.fullNameLo),
      fullNameEn: cleanPlaceholder(emp.fullNameEn),
      photoDataUrl: existingPp?.photoDataUrl ?? prev.photoDataUrl ?? '',
      nickname: existingPp?.nickname ?? prev.nickname ?? '',
      personalEmail: existingPp?.personalEmail ?? prev.personalEmail ?? '',
      phone: cleanPlaceholder(existingPp?.phone || emp.phone || prev.phone),
      secondaryPhone: existingPp?.secondaryPhone ?? prev.secondaryPhone ?? '',
      nationality: existingPp?.nationality || prev.nationality || (isLo ? 'ລາວ' : 'Lao'),
      maritalStatus: (existingPp?.maritalStatus as MaritalStatus) ?? prev.maritalStatus ?? '',
      bloodGroup: (existingPp?.bloodGroup as BloodGroup) ?? prev.bloodGroup ?? '',
      currentVillage: existingPp?.currentVillage ?? prev.currentVillage ?? '',
      currentDistrict: existingPp?.currentDistrict ?? prev.currentDistrict ?? '',
      currentProvince: existingPp?.currentProvince ?? prev.currentProvince ?? '',
      permanentAddress: existingPp?.permanentAddress ?? prev.permanentAddress ?? '',
      emergencyContactName: existingPp?.emergencyContactName ?? prev.emergencyContactName ?? '',
      emergencyContactRelation:
        existingPp?.emergencyContactRelation ?? prev.emergencyContactRelation ?? '',
      emergencyContactPhone: existingPp?.emergencyContactPhone ?? prev.emergencyContactPhone ?? '',
      emergencyContactAddress:
        existingPp?.emergencyContactAddress ?? prev.emergencyContactAddress ?? '',
      preferredLanguage: existingPp?.preferredLanguage ?? prev.preferredLanguage ?? lang,
      shortBio: existingPp?.shortBio ?? prev.shortBio ?? ''
    }));
  };

  const drawerReferencedEmployee: EmployeeRecord | null = React.useMemo(() => {
    if (drawerMode === 'CREATE' && createSource === 'NEW_EMPLOYEE') {
      return null;
    }
    if (linkedEmployeeSelection) {
      const found = employees.find((e) => e.id === linkedEmployeeSelection);
      if (found) return found;
    }
    if (drawerMode === 'EDIT') {
      return editingRow?.employee || (editingRow === null ? activeEmployee : null);
    }
    return !isAdminManager ? ownEmployee : null;
  }, [
    linkedEmployeeSelection,
    employees,
    drawerMode,
    createSource,
    editingRow,
    activeEmployee,
    isAdminManager,
    ownEmployee
  ]);

  // Handle photo file upload & client-side compression
  const handlePhotoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    setPhotoProcessing(true);
    try {
      const compressed = await compressImageFileToDataUrl(file, 240, 0.78);
      setFormState((prev) => ({ ...prev, photoDataUrl: compressed }));
      setFormErrors((prev) => {
        const next = { ...prev };
        delete next.photoDataUrl;
        return next;
      });
      pushToast(
        'success',
        isLo ? 'ອັບໂຫຼດ ແລະ ປັບຂະໜາດຮູບພາບສຳເລັດ' : 'Photo uploaded and optimized'
      );
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      pushToast(
        'error',
        code === 'UNSUPPORTED_IMAGE_TYPE'
          ? isLo
            ? 'ຮອງຮັບສະເພາະໄຟລ໌ຮູບ JPG, PNG ຫຼື WebP ເທົ່ານັ້ນ'
            : 'Only JPG, PNG, or WebP images are supported'
          : isLo
          ? 'ບໍ່ສາມາດປະມວນຜົນຮູບພາບໄດ້ ກະລຸນາລອງໃຊ້ໄຟລ໌ອື່ນ'
          : 'Unable to process this image. Please try another photo.'
      );
    } finally {
      setPhotoProcessing(false);
    }
  };

  // Save handler for both CREATE and EDIT
  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveError(null);

    const isCreating = drawerMode === 'CREATE';
    const isCreatingNewEmployee = isCreating && isAdminManager && createSource === 'NEW_EMPLOYEE';
    const canEditIdentityInForm = isAdminManager || isCreating;

    const linkedEmpForCreate =
      isCreating && !isCreatingNewEmployee
        ? linkedEmployeeSelection
          ? employees.find((emp) => emp.id === linkedEmployeeSelection) || null
          : !isAdminManager
          ? ownEmployee
          : null
        : null;

    if (isCreating && isAdminManager && !isCreatingNewEmployee && !linkedEmpForCreate) {
      const msg = isLo
        ? 'ກະລຸນາເລືອກພະນັກງານຈາກທະບຽນພະນັກງານ ຫຼື ປ່ຽນໄປໂໝດ "ເພີ່ມພະນັກງານໃໝ່"'
        : 'Please select an employee from the Registry or switch to "Add New Employee" mode';
      setFormErrors({ employeeId: msg });
      setSaveError(msg);
      scrollToEditorSection('identity');
      pushToast('error', msg);
      return;
    }

    const editingSelf = !isCreating && (editingRow ? editingRow.isSelf : isViewingSelf);

    // Preserve user-typed edits in formState (especially fullNameLo, fullNameEn, employeeCode)
    const effectiveFormState: PersonalProfileFormInput = {
      ...formState,
      employeeCode: cleanPlaceholder(
        formState.employeeCode || drawerReferencedEmployee?.employeeCode
      ),
      fullNameLo: cleanPlaceholder(
        formState.fullNameLo || drawerReferencedEmployee?.fullNameLo
      ),
      fullNameEn: cleanPlaceholder(
        formState.fullNameEn || drawerReferencedEmployee?.fullNameEn
      ),
      phone: cleanPlaceholder(formState.phone),
      secondaryPhone: cleanPlaceholder(formState.secondaryPhone),
      emergencyContactPhone: cleanPlaceholder(formState.emergencyContactPhone),
      personalEmail: cleanPlaceholder(formState.personalEmail)
    };

    const validation = validatePersonalProfileInput(
      effectiveFormState as unknown as Record<string, unknown>,
      {
        requireIdentityFields:
          isAdminManager && (isCreating || (!editingSelf && Boolean(drawerReferencedEmployee)))
      }
    );

    if (!validation.valid) {
      const errMap: Record<string, string> = {};
      validation.errors.forEach((err) => {
        errMap[err.field] = isLo ? err.messageLo : err.messageEn;
      });
      setFormErrors(errMap);
      const firstErr = validation.errors[0];
      const summary = firstErr
        ? isLo
          ? firstErr.messageLo
          : firstErr.messageEn
        : isLo
        ? 'ກະລຸນາກວດສອບຂໍ້ມູນທີ່ປ້ອນຄືນໃໝ່'
        : 'Please review the highlighted fields';
      setSaveError(summary);
      if (firstErr) {
        scrollToEditorSection(EDITOR_FIELD_TO_SECTION[firstErr.field] || 'identity');
      }
      pushToast('error', summary);
      return;
    }

    const resolvedDept = isHrOrSuper
      ? formDepartmentId || drawerReferencedEmployee?.departmentId || profile.departmentId
      : drawerReferencedEmployee?.departmentId || profile.departmentId;
    if (!resolvedDept || resolvedDept === 'UNASSIGNED') {
      const deptMsg = isLo ? 'ກະລຸນາເລືອກພະແນກ / ໜ່ວຍງານ' : 'Please select a valid department';
      setSaveError(deptMsg);
      scrollToEditorSection('identity');
      pushToast('error', deptMsg);
      return;
    }

    setFormErrors({});
    setSaving(true);
    try {
      const now = new Date().toISOString();
      const safe = validation.sanitized;

      const buildBaseUpdatePayload = (nextVersion: number): Record<string, unknown> => ({
        photoDataUrl: safe.photoDataUrl || '',
        nickname: safe.nickname || '',
        personalEmail: safe.personalEmail || '',
        phone: safe.phone || '',
        secondaryPhone: safe.secondaryPhone || '',
        nationality: safe.nationality || '',
        maritalStatus: safe.maritalStatus || '',
        bloodGroup: safe.bloodGroup || '',
        currentVillage: safe.currentVillage || '',
        currentDistrict: safe.currentDistrict || '',
        currentProvince: safe.currentProvince || '',
        permanentAddress: safe.permanentAddress || '',
        emergencyContactName: safe.emergencyContactName || '',
        emergencyContactRelation: safe.emergencyContactRelation || '',
        emergencyContactPhone: safe.emergencyContactPhone || '',
        emergencyContactAddress: safe.emergencyContactAddress || '',
        preferredLanguage: safe.preferredLanguage || 'lo',
        shortBio: safe.shortBio || '',
        updatedAt: now,
        updatedBy: profile.uid,
        version: nextVersion
      });

      const persistCreateOrUpdate = async (
        targetDocIdRaw: string,
        linkedUidRaw: string,
        targetEmp: EmployeeRecord | null,
        createDept: string,
        existingLocal: EmployeePersonalProfileRecord | null,
        auditAction: 'PERSONAL_PROFILE_CREATE' | 'PERSONAL_PROFILE_UPDATE'
      ): Promise<string> => {
        const targetDocId = sanitizeFirestoreId(targetDocIdRaw);
        const linkedUidForDoc = sanitizeFirestoreId(linkedUidRaw);

        // Always verify live Firestore doc existence & version to avoid stale version / setDoc mismatch
        let liveDoc: EmployeePersonalProfileRecord | null = existingLocal;
        try {
          const snap = await getDoc(doc(db, 'employee_personal_profiles', targetDocId));
          if (snap.exists()) {
            liveDoc = {
              ...(snap.data() as EmployeePersonalProfileRecord),
              id: snap.id
            };
          } else {
            liveDoc = null;
          }
        } catch {
          // Keep existingLocal fallback if pre-read cannot complete
        }

        if (liveDoc) {
          const updatePayload = buildBaseUpdatePayload((Number(liveDoc.version) || 1) + 1);
          const nextNameLo = cleanPlaceholder(safe.fullNameLo || targetEmp?.fullNameLo);
          const nextNameEn = cleanPlaceholder(safe.fullNameEn || targetEmp?.fullNameEn);
          const nextCode = cleanPlaceholder(targetEmp?.employeeCode || safe.employeeCode);

          if (canEditIdentityInForm && isAdminManager) {
            if (targetEmp?.id) {
              updatePayload.employeeId = targetEmp.id;
            }
            if (nextCode || liveDoc.employeeCode) {
              updatePayload.employeeCode = nextCode;
            }
            if (nextNameLo || liveDoc.fullNameLo) {
              updatePayload.fullNameLo = nextNameLo;
            }
            if (nextNameEn || liveDoc.fullNameEn) {
              updatePayload.fullNameEn = nextNameEn;
            }
            const syncedDept = isHrOrSuper
              ? sanitizeFirestoreId(createDept)
              : liveDoc.departmentId;
            if (isHrOrSuper && syncedDept && syncedDept !== liveDoc.departmentId) {
              updatePayload.departmentId = syncedDept;
            }
          }

          await updateScopedDoc('employee_personal_profiles', liveDoc.id, updatePayload);

          await writeAuditLog(
            profile,
            'PERSONAL_PROFILE_UPDATE',
            'EMPLOYEE_PERSONAL_PROFILE',
            liveDoc.id,
            'SUCCESS',
            `${nextNameLo || liveDoc.fullNameLo || displayNameLo} (${nextCode || liveDoc.employeeCode || employeeCode})`
          ).catch(() => {});

          return liveDoc.id;
        }

        const newRecord: EmployeePersonalProfileRecord = {
          id: targetDocId,
          organizationId: 'LHSE',
          departmentId: sanitizeFirestoreId(createDept),
          employeeId: targetEmp?.id || '',
          linkedUserId: linkedUidForDoc,
          employeeCode: cleanPlaceholder(safe.employeeCode || targetEmp?.employeeCode),
          fullNameLo:
            cleanPlaceholder(safe.fullNameLo || targetEmp?.fullNameLo) ||
            cleanPlaceholder(displayNameLo) ||
            profile.displayName ||
            profile.email ||
            '',
          fullNameEn: cleanPlaceholder(safe.fullNameEn || targetEmp?.fullNameEn),
          photoDataUrl: safe.photoDataUrl || '',
          nickname: safe.nickname || '',
          personalEmail: safe.personalEmail || '',
          phone: safe.phone || '',
          secondaryPhone: safe.secondaryPhone || '',
          nationality: safe.nationality || '',
          maritalStatus: safe.maritalStatus || '',
          bloodGroup: safe.bloodGroup || '',
          currentVillage: safe.currentVillage || '',
          currentDistrict: safe.currentDistrict || '',
          currentProvince: safe.currentProvince || '',
          permanentAddress: safe.permanentAddress || '',
          emergencyContactName: safe.emergencyContactName || '',
          emergencyContactRelation: safe.emergencyContactRelation || '',
          emergencyContactPhone: safe.emergencyContactPhone || '',
          emergencyContactAddress: safe.emergencyContactAddress || '',
          preferredLanguage: safe.preferredLanguage || 'lo',
          shortBio: safe.shortBio || '',
          status: 'ACTIVE',
          createdAt: now,
          updatedAt: now,
          createdBy: profile.uid,
          updatedBy: profile.uid,
          version: 1
        };

        await saveScopedDoc(
          'employee_personal_profiles',
          targetDocId,
          newRecord as unknown as Record<string, unknown>
        );

        await writeAuditLog(
          profile,
          auditAction,
          'EMPLOYEE_PERSONAL_PROFILE',
          targetDocId,
          'SUCCESS',
          `${newRecord.fullNameLo || targetDocId} (${newRecord.employeeCode || '—'}) [Ref: ${newRecord.employeeId || 'SELF'}]`
        ).catch(() => {});

        return targetDocId;
      };

      // Sync editable master identity fields back to Employee Registry when Admin edits a linked employee
      const syncLinkedEmployeeRegistry = async (targetEmp: EmployeeRecord | null) => {
        if (!targetEmp || !isAdminManager) return;
        const canDeptAdminEdit =
          isDeptAdmin && targetEmp.departmentId === profile.departmentId;
        if (!isHrOrSuper && !canDeptAdminEdit) return;

        const nextNameLo = cleanPlaceholder(safe.fullNameLo) || targetEmp.fullNameLo;
        const nextNameEn = cleanPlaceholder(safe.fullNameEn);
        const nextPhone = cleanPlaceholder(safe.phone);
        const nextDept = isHrOrSuper
          ? sanitizeFirestoreId(resolvedDept)
          : targetEmp.departmentId;

        const nameLoChanged = Boolean(nextNameLo && nextNameLo !== targetEmp.fullNameLo);
        const nameEnChanged = nextNameEn !== (targetEmp.fullNameEn || '');
        const phoneChanged = nextPhone !== (targetEmp.phone || '');
        const deptChanged = isHrOrSuper && nextDept !== targetEmp.departmentId;

        if (!nameLoChanged && !nameEnChanged && !phoneChanged && !deptChanged) {
          return;
        }

        const empPatch: Record<string, unknown> = {
          fullNameLo: nextNameLo,
          fullNameEn: nextNameEn,
          phone: nextPhone,
          updatedAt: now,
          updatedBy: profile.uid,
          version: (Number(targetEmp.version) || 1) + 1
        };

        if (isHrOrSuper && deptChanged) {
          const matchedUnit = units.find(
            (u) => u.departmentId === nextDept || u.id === nextDept
          );
          empPatch.departmentId = nextDept;
          empPatch.unitType = matchedUnit?.unitType || targetEmp.unitType || 'DEPARTMENT';
        }

        try {
          await updateScopedDoc('employees', targetEmp.id, empPatch);
        } catch (syncErr) {
          console.warn('Personal profile saved; employee registry sync skipped:', syncErr);
        }
      };

      if (isCreating) {
        let linkedEmp = linkedEmpForCreate;

        // If HR/Super Admin is adding a brand-new employee directly here, create the Employee Registry record too
        if (isCreatingNewEmployee && isHrOrSuper) {
          const safeDept = sanitizeFirestoreId(resolvedDept);
          const matchedUnit = units.find(
            (u) => u.departmentId === safeDept || u.id === safeDept
          );
          const newEmpId = `emp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
          const newEmpRecord: EmployeeRecord = {
            id: newEmpId,
            employeeCode: cleanPlaceholder(safe.employeeCode) || suggestNextEmployeeCode(),
            organizationId: 'LHSE',
            departmentId: safeDept,
            unitType: matchedUnit?.unitType || 'DEPARTMENT',
            fullNameLo: cleanPlaceholder(safe.fullNameLo),
            fullNameEn: cleanPlaceholder(safe.fullNameEn),
            email: cleanPlaceholder(safe.personalEmail),
            phone: cleanPlaceholder(safe.phone),
            hireDate: now.slice(0, 10),
            employmentStatus: 'ACTIVE',
            accountStatus: 'ACTIVE',
            status: 'ACTIVE',
            createdAt: now,
            updatedAt: now,
            createdBy: profile.uid,
            updatedBy: profile.uid,
            version: 1
          };
          await saveScopedDoc(
            'employees',
            newEmpId,
            newEmpRecord as unknown as Record<string, unknown>
          );
          linkedEmp = newEmpRecord;
        }

        // Check if an existing personal profile doc already exists for this selected employee
        const existingForLinked = linkedEmp
          ? personalProfiles.find(
              (p) =>
                p.employeeId === linkedEmp.id ||
                (linkedEmp.linkedUserId && p.linkedUserId === linkedEmp.linkedUserId) ||
                p.id === linkedEmp.id
            ) || null
          : null;

        const targetDocId = !isAdminManager
          ? profile.uid
          : existingForLinked?.id ||
            linkedEmp?.linkedUserId ||
            linkedEmp?.id ||
            generateSafeProfileDocId();
        const linkedUidForDoc = !isAdminManager
          ? profile.uid
          : existingForLinked?.linkedUserId || linkedEmp?.linkedUserId || targetDocId;

        const savedId = await persistCreateOrUpdate(
          targetDocId,
          linkedUidForDoc,
          linkedEmp,
          linkedEmp?.departmentId || resolvedDept,
          existingForLinked,
          'PERSONAL_PROFILE_CREATE'
        );

        setSelectedRowKey(`pp:${savedId}`);
        setDetailViewMode('a4');
        pushToast(
          'success',
          isLo
            ? isCreatingNewEmployee && isHrOrSuper
              ? 'ເພີ່ມທະບຽນພະນັກງານ ແລະ ຂໍ້ມູນສ່ວນຕົວສຳເລັດແລ້ວ'
              : 'ເພີ່ມຂໍ້ມູນສ່ວນຕົວພະນັກງານສຳເລັດແລ້ວ'
            : isCreatingNewEmployee && isHrOrSuper
            ? 'Employee registry record and personal profile created successfully'
            : 'Personal profile created successfully'
        );
        closeEditorImmediately();
      } else {
        // EDIT mode
        const existingDoc =
          editingRow?.personalProfile || (editingRow === null ? activePersonalProfile : null);
        const targetEmp =
          drawerReferencedEmployee ||
          editingRow?.employee ||
          (editingRow === null ? activeEmployee : null);

        const targetDocId = existingDoc
          ? existingDoc.id
          : editingSelf
          ? profile.uid
          : targetEmp?.linkedUserId || targetEmp?.id || generateSafeProfileDocId();
        const linkedUidForDoc = existingDoc
          ? existingDoc.linkedUserId
          : editingSelf
          ? profile.uid
          : targetEmp?.linkedUserId || targetDocId;

        const savedId = await persistCreateOrUpdate(
          targetDocId,
          linkedUidForDoc,
          targetEmp,
          resolvedDept,
          existingDoc,
          'PERSONAL_PROFILE_UPDATE'
        );

        await syncLinkedEmployeeRegistry(targetEmp);

        setSelectedRowKey(`pp:${savedId}`);
        pushToast(
          'success',
          isLo ? 'ບັນທຶກການແກ້ໄຂຂໍ້ມູນສ່ວນຕົວສຳເລັດແລ້ວ' : 'Personal information updated successfully'
        );
        closeEditorImmediately();
      }
    } catch (err) {
      console.error('Failed to save employee personal profile:', err);
      const msg = err instanceof Error ? err.message : '';
      const isPermErr = /permission|insufficient|denied/i.test(msg);
      const errText = isPermErr
        ? isLo
          ? 'ບໍ່ມີສິດບັນທຶກຂໍ້ມູນລາຍການນີ້ ຫຼື ຂໍ້ມູນບໍ່ກົງຕາມເງື່ອນໄຂຄວາມປອດໄພ'
          : 'Permission denied or validation rule mismatch while saving personal profile'
        : isLo
        ? `ເກີດຂໍ້ຜິດພາດໃນການບັນທຶກຂໍ້ມູນສ່ວນຕົວ${msg ? `: ${msg}` : ''}`
        : `Failed to save personal information${msg ? `: ${msg}` : ''}`;
      setSaveError(errText);
      pushToast('error', errText);
    } finally {
      setSaving(false);
    }
  };

  // Soft-Delete / Archive handler (LHSE non-destructive governance)
  const handleConfirmArchive = async () => {
    if (!archiveTarget?.personalProfile) {
      setArchiveTarget(null);
      return;
    }
    const doc = archiveTarget.personalProfile;
    setSaving(true);
    try {
      const now = new Date().toISOString();
      await updateScopedDoc('employee_personal_profiles', doc.id, {
        status: 'ARCHIVED',
        updatedAt: now,
        updatedBy: profile.uid,
        version: (Number(doc.version) || 1) + 1
      });
      await writeAuditLog(
        profile,
        'PERSONAL_PROFILE_DELETE',
        'EMPLOYEE_PERSONAL_PROFILE',
        doc.id,
        'SUCCESS',
        `${archiveTarget.fullNameLo} (${archiveTarget.employeeCode})`
      ).catch(() => {});

      pushToast(
        'success',
        isLo ? 'ລຶບ (ເກັບຖາວອນ) ຂໍ້ມູນສ່ວນຕົວສຳເລັດແລ້ວ' : 'Personal profile deleted (archived) successfully'
      );
      if (activeRow?.rowKey === archiveTarget.rowKey && !showArchived) {
        setSelectedRowKey('SELF');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      const isPermErr = /permission|insufficient|denied/i.test(msg);
      pushToast(
        'error',
        isPermErr
          ? isLo
            ? 'ບໍ່ສາມາດລຶບໄດ້: ກະລຸນາ Deploy Firestore Rules ສະບັບໃໝ່ກ່ອນໃຊ້ງານ'
            : 'Unable to delete: please deploy updated Firestore Rules first'
          : isLo
          ? 'ເກີດຂໍ້ຜິດພາດໃນການລຶບຂໍ້ມູນສ່ວນຕົວ'
          : 'Failed to delete personal profile'
      );
    } finally {
      setSaving(false);
      setArchiveTarget(null);
    }
  };

  // Restore archived personal profile handler
  const handleRestoreProfile = async (row: UnifiedProfileRow) => {
    if (!row.personalProfile || !canManageRow(row)) return;
    const doc = row.personalProfile;
    setSaving(true);
    try {
      const now = new Date().toISOString();
      await updateScopedDoc('employee_personal_profiles', doc.id, {
        status: 'ACTIVE',
        updatedAt: now,
        updatedBy: profile.uid,
        version: (Number(doc.version) || 1) + 1
      });
      await writeAuditLog(
        profile,
        'PERSONAL_PROFILE_RESTORE',
        'EMPLOYEE_PERSONAL_PROFILE',
        doc.id,
        'SUCCESS',
        `${row.fullNameLo} (${row.employeeCode})`
      ).catch(() => {});
      pushToast(
        'success',
        isLo ? 'ກູ້ຄືນຂໍ້ມູນສ່ວນຕົວສຳເລັດແລ້ວ' : 'Personal profile restored successfully'
      );
    } catch {
      pushToast(
        'error',
        isLo ? 'ບໍ່ສາມາດກູ້ຄືນຂໍ້ມູນໄດ້' : 'Failed to restore personal profile'
      );
    } finally {
      setSaving(false);
    }
  };

  // CSV Export of the currently viewed Personal Data Sheet
  const handleExportCsv = () => {
    const rows: Array<[string, string]> = [
      [isLo ? 'ລະຫັດພະນັກງານ' : 'Employee Code', employeeCode],
      [isLo ? 'ຊື່ ແລະ ນາມສະກຸນ (ລາວ)' : 'Full Name (Lao)', displayNameLo],
      [isLo ? 'ຊື່ ແລະ ນາມສະກຸນ (ອັງກິດ)' : 'Full Name (English)', displayNameEn || '—'],
      [isLo ? 'ຊື່ຫຼິ້ນ' : 'Nickname', activePersonalProfile?.nickname || '—'],
      [isLo ? 'ພະແນກ / ໜ່ວຍງານ' : 'Department / Unit', `${departmentLabel} (${departmentCode})`],
      [isLo ? 'ຕຳແໜ່ງງານ' : 'Job Position', positionTitle],
      [
        isLo ? 'ສະຖານະການເຮັດວຽກ' : 'Employment Status',
        translateStatus(activeEmployee?.employmentStatus || activePersonalProfile?.status || profile.status, lang)
      ],
      [isLo ? 'ວັນເຂົ້າເຮັດວຽກ' : 'Hire Date', activeEmployee?.hireDate || '—'],
      [isLo ? 'ອາຍຸການເຮັດວຽກ' : 'Tenure', tenure ? (isLo ? tenure.labelLo : tenure.labelEn) : '—'],
      [isLo ? 'ເພດ' : 'Gender', formatGenderLabel(activeEmployee?.gender, lang)],
      [isLo ? 'ວັນເດືອນປີເກີດ' : 'Date of Birth', activeEmployee?.birthDate || '—'],
      [isLo ? 'ສັນຊາດ' : 'Nationality', activePersonalProfile?.nationality || '—'],
      [
        isLo ? 'ສະຖານະພາບສົມລົດ' : 'Marital Status',
        translateMaritalStatus(activePersonalProfile?.maritalStatus, lang)
      ],
      [
        isLo ? 'ກຸ່ມເລືອດ' : 'Blood Group',
        translateBloodGroup(activePersonalProfile?.bloodGroup, lang)
      ],
      [
        isLo ? 'ອີເມວອົງກອນ' : 'Work Email',
        activeEmployee?.email || (isViewingSelf ? profile.email : '—')
      ],
      [isLo ? 'ອີເມວສ່ວນຕົວ' : 'Personal Email', activePersonalProfile?.personalEmail || '—'],
      [
        isLo ? 'ເບີໂທລະສັບຫຼັກ' : 'Primary Phone',
        activePersonalProfile?.phone || activeEmployee?.phone || '—'
      ],
      [isLo ? 'ເບີໂທສຳຮອງ' : 'Secondary Phone', activePersonalProfile?.secondaryPhone || '—'],
      [
        isLo ? 'ທີ່ຢູ່ປັດຈຸບັນ' : 'Current Address',
        formatResidentialAddress(activePersonalProfile, lang)
      ],
      [
        isLo ? 'ທີ່ຢູ່ຖາວອນ' : 'Permanent Address',
        activePersonalProfile?.permanentAddress || '—'
      ],
      [
        isLo ? 'ຜູ້ຕິດຕໍ່ສຸກເສີນ' : 'Emergency Contact',
        activePersonalProfile?.emergencyContactName || '—'
      ],
      [
        isLo ? 'ຄວາມສຳພັນ' : 'Emergency Relation',
        activePersonalProfile?.emergencyContactRelation || '—'
      ],
      [
        isLo ? 'ເບີໂທສຸກເສີນ' : 'Emergency Phone',
        activePersonalProfile?.emergencyContactPhone || '—'
      ],
      [
        isLo ? 'ລະດັບການສຶກສາ' : 'Education',
        formatEmployeeEducation(activeEmployee?.educationLevel, activeEmployee?.generalEducation)
      ]
    ];

    try {
      const header = `${escapeCsvCell(isLo ? 'ລາຍການຂໍ້ມູນ' : 'Field')},${escapeCsvCell(isLo ? 'ລາຍລະອຽດ' : 'Value')}`;
      const body = rows.map(([k, v]) => `${escapeCsvCell(k)},${escapeCsvCell(v)}`).join('\n');
      const blob = new Blob([`\uFEFF${header}\n${body}`], { type: 'text/csv;charset=utf-8;' });
      const csvFilename = buildPersonalProfileCsvFilename(
        employeeCode === '—' ? profile.uid : employeeCode
      );
      triggerBrowserFileDownload(blob, csvFilename);
      void writeAuditLog(
        profile,
        'PERSONAL_PROFILE_EXPORT_CSV',
        'EMPLOYEE_PERSONAL_PROFILE',
        targetEmployeeId || activePersonalProfile?.id || profile.uid,
        'SUCCESS',
        `${displayNameLo} (${employeeCode}) · ${csvFilename}`
      ).catch(() => {});
      pushToast(
        'success',
        isLo
          ? `ສົ່ງອອກໄຟລ໌ CSV ສຳເລັດແລ້ວ (${csvFilename})`
          : `Exported CSV successfully (${csvFilename})`
      );
    } catch (err) {
      console.error('Failed to export personal profile CSV:', err);
      pushToast(
        'error',
        isLo ? 'ບໍ່ສາມາດສົ່ງອອກໄຟລ໌ CSV ໄດ້ ກະລຸນາລອງໃໝ່' : 'Failed to export CSV file. Please try again.'
      );
    }
  };

  const historyTotal = careerTimeline.length + employeeContracts.length;
  const qualTotal = scopedSkills.length + scopedTrainings.length;
  const tabItems = [
    {
      id: 'overview',
      label: isLo ? 'ຂໍ້ມູນສ່ວນຕົວ & ການຕິດຕໍ່' : 'Personal & Contact'
    },
    {
      id: 'employment',
      label: `${isLo ? 'ການເຮັດວຽກ & ປະຫວັດສັງກັດ' : 'Employment & History'}${historyTotal > 0 ? ` (${historyTotal})` : ''}`
    },
    {
      id: 'qualifications',
      label: `${isLo ? 'ການສຶກສາ, ທັກສະ & ການອົບຮົມ' : 'Education, Skills & Training'}${qualTotal > 0 ? ` (${qualTotal})` : ''}`
    },
    {
      id: 'snapshot',
      label: isLo ? 'ສະຫຼຸບລາພັກ, KPI & ເວລາເຮັດວຽກ' : 'Leave, KPI & Attendance'
    },
    ...(canEditCurrentProfile
      ? [
          {
            id: 'edit',
            label: isLo ? 'ແກ້ໄຂ' : 'Edit'
          }
        ]
      : [])
  ];

  const primaryPhoneDisplay = activePersonalProfile?.phone || activeEmployee?.phone || '—';
  const workEmailDisplay = activeEmployee?.email || (isViewingSelf ? profile.email : '—');
  const currentAddressDisplay = formatResidentialAddress(activePersonalProfile, lang);

  const resolvedOfficeName = officeRecord
    ? isLo
      ? officeRecord.nameLo
      : officeRecord.nameEn
    : unitRecord?.officeLocation || '—';

  const resolvedEmploymentStatus =
    activePersonalProfile?.status === 'ARCHIVED'
      ? 'ARCHIVED'
      : activeEmployee?.employmentStatus || activePersonalProfile?.status || profile.status;

  const a4FormData: PersonalProfileA4Data = React.useMemo(
    () => ({
      lang,
      employeeCode,
      fullNameLo: displayNameLo,
      fullNameEn: displayNameEn,
      photoDataUrl: activePhotoDataUrl,
      departmentLabel,
      departmentCode,
      officeName: resolvedOfficeName,
      positionTitle,
      workEmail: workEmailDisplay,
      primaryPhone: primaryPhoneDisplay,
      employmentStatus: resolvedEmploymentStatus,
      computedAge,
      tenure,
      employee: activeEmployee,
      personalProfile: activePersonalProfile,
      contracts: employeeContracts,
      skills: scopedSkills,
      trainings: scopedTrainings
    }),
    [
      lang,
      employeeCode,
      displayNameLo,
      displayNameEn,
      activePhotoDataUrl,
      departmentLabel,
      departmentCode,
      resolvedOfficeName,
      positionTitle,
      workEmailDisplay,
      primaryPhoneDisplay,
      resolvedEmploymentStatus,
      computedAge,
      tenure,
      activeEmployee,
      activePersonalProfile,
      employeeContracts,
      scopedSkills,
      scopedTrainings
    ]
  );

  const canOpenRegistry =
    profile.allowedModules.includes('hrm') || isHrOrSuper || isDeptAdmin;

  const handleOpenEmployeeRegistry = () => {
    const empId = activeEmployee?.id || activePersonalProfile?.employeeId || undefined;
    const empCode = employeeCode && employeeCode !== '—' ? employeeCode : undefined;
    if (onOpenEmployeeRegistry) {
      onOpenEmployeeRegistry(empId, empCode);
    } else {
      onNavigate('hrm', 'employees');
    }
  };

  const handlePrintA4 = async () => {
    if (printingA4) return;
    setPrintingA4(true);
    try {
      const html = buildPersonalProfileA4Html(a4FormData);
      await printHtmlDocument(html);
      void writeAuditLog(
        profile,
        'PERSONAL_PROFILE_PRINT_A4',
        'EMPLOYEE_PERSONAL_PROFILE',
        targetEmployeeId || activePersonalProfile?.id || profile.uid,
        'SUCCESS',
        `${displayNameLo} (${employeeCode})`
      ).catch(() => {});
      pushToast(
        'info',
        isLo
          ? 'ເປີດໜ້າຕ່າງພິມຟອມເຈ້ຍ A4 ແລ້ວ'
          : 'Opened official A4 print dialog'
      );
    } catch (err) {
      console.error('Iframe A4 print failed, attempting direct window.print fallback:', err);
      try {
        window.print();
      } catch {
        pushToast(
          'error',
          isLo ? 'ບໍ່ສາມາດເປີດໜ້າພິມຟອມ A4 ໄດ້' : 'Unable to open A4 print preview'
        );
      }
    } finally {
      setPrintingA4(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (downloadingPdf) return;
    setDownloadingPdf(true);
    try {
      const filename = await exportPersonalProfileA4Pdf(a4FormData);
      await writeAuditLog(
        profile,
        'PERSONAL_PROFILE_EXPORT_PDF',
        'EMPLOYEE_PERSONAL_PROFILE',
        targetEmployeeId || activePersonalProfile?.id || profile.uid,
        'SUCCESS',
        `${displayNameLo} (${employeeCode}) · ${filename}`
      ).catch(() => {});
      pushToast(
        'success',
        isLo
          ? `ດາວໂຫຼດຟອມ PDF ຂະໜາດ A4 ສຳເລັດແລ້ວ (${filename})`
          : `Downloaded official A4 PDF (${filename})`
      );
    } catch (err) {
      console.error('Failed to generate A4 PDF:', err);
      pushToast(
        'error',
        isLo
          ? 'ບໍ່ສາມາດສ້າງໄຟລ໌ PDF ໄດ້ ກະລຸນາລອງໃໝ່ອີກຄັ້ງ'
          : 'Unable to generate A4 PDF file. Please try again.'
      );
    } finally {
      setDownloadingPdf(false);
    }
  };

  const selectRowAndOpenA4 = (rowKey: string) => {
    setSelectedRowKey(rowKey);
    setDetailViewMode('a4');
    requestAnimationFrame(() => {
      detailSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  return (
    <div className="space-y-6">
      {/* Top Module Banner */}
      <ModuleBanner
        icon={<Contact className="w-5 h-5" />}
        tone="navy"
        title={isLo ? 'ຂໍ້ມູນສ່ວນຕົວພະນັກງານ' : 'Employee Personal Information'}
        subtitle={
          isLo
            ? 'ອ້າງອີງຂໍ້ມູນຫຼັກຈາກທະບຽນພະນັກງານ · ຈັດການຮູບ, ຂໍ້ມູນຕິດຕໍ່, ທີ່ຢູ່, ຜູ້ຕິດຕໍ່ສຸກເສີນ ແລະ ຟອມເຈ້ຍ A4 (CRUD)'
            : 'Referenced directly to Employee Registry · Manage photos, contacts, addresses, emergency contacts & A4 forms (CRUD)'
        }
        rightContent={
          <div className="flex flex-wrap items-center gap-2 no-print">
            {canOpenRegistry && (
              <Button
                variant="outline"
                size="md"
                onClick={handleOpenEmployeeRegistry}
              >
                <Link2 className="w-4 h-4" />
                <span>{isLo ? 'ທະບຽນພະນັກງານ' : 'Employee Registry'}</span>
              </Button>
            )}
            {canCreateNew && (
              <Button variant="primary" size="md" onClick={openCreateDrawer}>
                <Plus className="w-4 h-4" />
                <span>{isLo ? 'ເພີ່ມຂໍ້ມູນສ່ວນຕົວ' : 'Add Profile'}</span>
              </Button>
            )}
            {canEditCurrentProfile && (
              <Button
                variant="secondary"
                size="md"
                onClick={() => openEditDrawerForRow(activeRow)}
              >
                <Edit3 className="w-4 h-4" />
                <span>{isLo ? 'ແກ້ໄຂ' : 'Edit'}</span>
              </Button>
            )}
            <Button variant="outline" size="md" onClick={handleExportCsv}>
              <Download className="w-4 h-4" />
              <span>{isLo ? 'ສົ່ງອອກ CSV' : 'Export CSV'}</span>
            </Button>
            <Button
              variant="outline"
              size="md"
              disabled={downloadingPdf}
              onClick={handleDownloadPdf}
            >
              {downloadingPdf ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <FileDown className="w-4 h-4" />
              )}
              <span>
                {downloadingPdf
                  ? isLo
                    ? 'ກຳລັງສ້າງ PDF...'
                    : 'Generating PDF...'
                  : isLo
                  ? 'ດາວໂຫຼດ PDF'
                  : 'Download PDF'}
              </span>
            </Button>
            <Button variant="outline" size="md" disabled={printingA4} onClick={handlePrintA4}>
              {printingA4 ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Printer className="w-4 h-4" />
              )}
              <span>
                {printingA4
                  ? isLo
                    ? 'ກຳລັງເປີດພິມ...'
                    : 'Preparing Print...'
                  : isLo
                  ? 'ພິມຟອມ A4'
                  : 'Print A4'}
              </span>
            </Button>
          </div>
        }
      />

      {/* AUTHORIZED PERSONAL PROFILES DIRECTORY TABLE (CRUD LIST VIEW) */}
      {canBrowseDirectory && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden no-print">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-950 dark:text-white">
                {isLo ? 'ລາຍການຂໍ້ມູນສ່ວນຕົວພະນັກງານ' : 'Employee Personal Profiles Directory'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {isLo
                  ? `ສະແດງ ${filteredRows.length} ລາຍການ · ກົດປຸ່ມ "ລາຍລະອຽດ" ຫຼື ແຖວ ເພື່ອເບິ່ງຂໍ້ມູນໃນຟອມເຈ້ຍ A4`
                  : `Showing ${filteredRows.length} profiles · Click "Details" or any row to open the A4 form`}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative min-w-[200px] sm:w-60">
                <Building2 className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <select
                  aria-label={isLo ? 'ກອງຕາມພະແນກ' : 'Filter by department'}
                  value={directoryDepartmentFilter}
                  onChange={(e) => setDirectoryDepartmentFilter(e.target.value)}
                  className="w-full h-9 pl-9 pr-7 text-xs rounded-md bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-slate-950 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#2196D3]/30 focus:border-[#0755AD] truncate"
                >
                  {directoryDepartmentOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="relative min-w-[220px] sm:w-72">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={directorySearch}
                  onChange={(e) => setDirectorySearch(e.target.value)}
                  placeholder={
                    isLo
                      ? 'ຄົ້ນຫາລະຫັດ, ຊື່-ນາມສະກຸນ, ເບີໂທ...'
                      : 'Search code, name, phone, dept...'
                  }
                  className="w-full h-9 pl-9 pr-3 text-xs rounded-md bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-slate-950 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2196D3]/30 focus:border-[#0755AD]"
                />
              </div>

              {archivedCount > 0 && isAdminManager && (
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none px-2.5 h-9 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50">
                  <input
                    type="checkbox"
                    checked={showArchived}
                    onChange={(e) => setShowArchived(e.target.checked)}
                    className="rounded border-slate-300 text-[#0755AD] focus:ring-[#0755AD]"
                  />
                  <span>
                    {isLo
                      ? `ສະແດງທີ່ລຶບ/ເກັບຖາວອນ (${archivedCount})`
                      : `Show Archived (${archivedCount})`}
                  </span>
                </label>
              )}

              {!isViewingSelf && selfRow && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => selectRowAndOpenA4(selfRow.rowKey)}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{isLo ? 'ຂໍ້ມູນຂອງຂ້ອຍ' : 'My Profile'}</span>
                </Button>
              )}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 text-xs text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 pl-4 pr-3 font-semibold">
                    {isLo ? 'ຮູບ · ລະຫັດ · ຊື່ ແລະ ນາມສະກຸນ' : 'Photo · Code · Full Name'}
                  </th>
                  <th className="py-2.5 px-3 font-semibold">{isLo ? 'ພະແນກ' : 'Department'}</th>
                  <th className="py-2.5 px-3 font-semibold">{isLo ? 'ເບີໂທລະສັບ' : 'Phone'}</th>
                  <th className="py-2.5 px-3 font-semibold">{isLo ? 'ຄວາມສົມບູນ' : 'Completeness'}</th>
                  <th className="py-2.5 px-3 font-semibold">{isLo ? 'ສະຖານະ' : 'Status'}</th>
                  <th className="py-2.5 pl-3 pr-4 font-semibold text-right">
                    {isLo ? 'ຈັດການ (CRUD)' : 'Actions'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="py-8 text-center text-sm text-slate-500 dark:text-slate-400"
                    >
                      {isLo
                        ? 'ບໍ່ພົບຂໍ້ມູນສ່ວນຕົວພະນັກງານທີ່ກົງກັບການຄົ້ນຫາ'
                        : 'No matching personal profiles found'}
                    </td>
                  </tr>
                ) : (
                  filteredRows.map((row) => {
                    const isSelected = activeRow?.rowKey === row.rowKey;
                    const rowCanEdit = canEditRow(row);
                    const rowCanArchive = row.hasPersonalDoc && !row.isArchived && canManageRow(row);
                    const rowCanRestore = row.hasPersonalDoc && row.isArchived && canManageRow(row);

                    return (
                      <tr
                        key={row.rowKey}
                        onClick={() => selectRowAndOpenA4(row.rowKey)}
                        className={`cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-sky-50/80 dark:bg-sky-950/30'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <td className="py-2.5 pl-4 pr-3">
                          <div className="flex items-center gap-3 min-w-[220px]">
                            <EmployeeAvatar
                              photoDataUrl={row.photoDataUrl}
                              name={row.fullNameLo}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                <span className="font-mono-tabular text-xs font-bold text-[#0755AD] dark:text-sky-400">
                                  {row.employeeCode}
                                </span>
                                {row.employee ? (
                                  <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                                    · {isLo ? 'ອ້າງອີງທະບຽນ' : 'Registry Ref'}
                                  </span>
                                ) : (
                                  <span className="text-[10px] font-medium text-amber-700 dark:text-amber-400">
                                    · {isLo ? 'ຍັງບໍ່ເຊື່ອມທະບຽນ' : 'Unlinked'}
                                  </span>
                                )}
                                {row.isSelf && (
                                  <span className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                                    · {isLo ? 'ຂອງຂ້ອຍ' : 'You'}
                                  </span>
                                )}
                              </div>
                              <div className="font-semibold text-slate-950 dark:text-white truncate">
                                {row.fullNameLo}
                              </div>
                              {row.fullNameEn && (
                                <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                                  {row.fullNameEn}
                                </div>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          <span className="font-mono-tabular font-semibold">
                            {formatDepartmentCode(row.departmentId)}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-xs font-mono-tabular text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {row.phone}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <div className="w-16 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                              <div
                                className={`h-full ${
                                  row.completenessPercent >= 80
                                    ? 'bg-[#15966B]'
                                    : row.completenessPercent >= 50
                                    ? 'bg-[#0755AD]'
                                    : 'bg-[#D97706]'
                                }`}
                                style={{ width: `${row.completenessPercent}%` }}
                              />
                            </div>
                            <span className="text-xs font-mono-tabular font-medium text-slate-700 dark:text-slate-300">
                              {row.completenessPercent}%
                            </span>
                          </div>
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <StatusBadge
                            status={row.status}
                            label={translateStatus(row.status, lang)}
                          />
                        </td>
                        <td
                          className="py-2.5 pl-3 pr-4 text-right whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => selectRowAndOpenA4(row.rowKey)}
                              title={isLo ? 'ເປີດລາຍລະອຽດໃນຟອມ A4' : 'Open Details in A4 Form'}
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                                isSelected && detailViewMode === 'a4'
                                  ? 'bg-[#0755AD] text-white'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-[#0755AD] hover:text-white'
                              }`}
                            >
                              <FileText className="w-3.5 h-3.5" />
                              <span>{isLo ? 'ລາຍລະອຽດ' : 'Details'}</span>
                            </button>
                            {rowCanEdit && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedRowKey(row.rowKey);
                                  openEditDrawerForRow(row);
                                }}
                                title={isLo ? 'ແກ້ໄຂຂໍ້ມູນ' : 'Edit Profile'}
                                className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-[#0755AD] cursor-pointer"
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>
                            )}
                            {rowCanArchive && (
                              <button
                                type="button"
                                onClick={() => setArchiveTarget(row)}
                                title={isLo ? 'ລຶບ (ເກັບຖາວອນ)' : 'Delete (Archive)'}
                                className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:text-[#C52828] cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                            {rowCanRestore && (
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => handleRestoreProfile(row)}
                                title={isLo ? 'ກູ້ຄືນ' : 'Restore'}
                                className="p-1.5 rounded-md text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 cursor-pointer"
                              >
                                <RotateCcw className="w-4 h-4" />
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
        </section>
      )}

      {/* DETAIL DISPLAY AREA: VIEW MODE SWITCHER (A4 PAPER FORM vs DETAILED TABS) */}
      <div ref={detailSectionRef} className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg px-4 py-3 no-print">
          <div className="min-w-0">
            <div className="text-xs font-bold text-slate-950 dark:text-white truncate">
              {isLo ? 'ລາຍລະອຽດຂໍ້ມູນສ່ວນຕົວພະນັກງານ:' : 'Employee Personal Detail:'}{' '}
              <span className="font-mono-tabular text-[#0755AD] dark:text-sky-400">
                {employeeCode}
              </span>{' '}
              · {displayNameLo}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              {detailViewMode === 'a4'
                ? isLo
                  ? 'ກຳລັງສະແດງໃນຮູບແບບຟອມເຈ້ຍ A4 ມາດຕະຖານ (210 × 297 ມມ)'
                  : 'Viewing in standard A4 portrait paper form layout (210 × 297 mm)'
                : isLo
                ? 'ກຳລັງສະແດງລາຍລະອຽດແຍກໝວດໝູ່ແບບແທັບ (ປະຫວັດ, ທັກສະ, ລາພັກ & KPI)'
                : 'Viewing structured tabs (Overview, History, Qualifications, Leave & KPI)'}
            </div>
          </div>

          <div className="inline-flex flex-wrap items-center p-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shrink-0 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setDetailViewMode('a4')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                detailViewMode === 'a4'
                  ? 'bg-white dark:bg-slate-900 text-[#0755AD] dark:text-sky-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>{isLo ? 'ຟອມເຈ້ຍ A4' : 'A4 Paper Form'}</span>
            </button>
            <button
              type="button"
              onClick={() => setDetailViewMode('tabs')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                detailViewMode === 'tabs'
                  ? 'bg-white dark:bg-slate-900 text-[#0755AD] dark:text-sky-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>{isLo ? 'ລາຍລະອຽດແບບແທັບ' : 'Detailed Tabs'}</span>
            </button>
            {canEditCurrentProfile && (
              <button
                type="button"
                onClick={() => openEditDrawerForRow(activeRow)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  drawerOpen && drawerMode === 'EDIT'
                    ? 'bg-[#0755AD] text-white shadow-xs'
                    : 'text-[#0755AD] dark:text-sky-400 hover:bg-white/80 dark:hover:bg-slate-900/70'
                }`}
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>{isLo ? 'ແກ້ໄຂ' : 'Edit'}</span>
              </button>
            )}
          </div>
        </div>

        {/* MODE A: OFFICIAL A4 PAPER FORM VIEW */}
        {detailViewMode === 'a4' && (
          <PersonalProfileA4Form
            data={a4FormData}
            isArchived={activePersonalProfile?.status === 'ARCHIVED'}
            canEdit={canEditCurrentProfile}
            canArchive={canArchiveCurrentProfile}
            canRestore={canRestoreCurrentProfile}
            saving={saving}
            downloadingPdf={downloadingPdf}
            printingA4={printingA4}
            onDownloadPdf={handleDownloadPdf}
            onPrintA4={handlePrintA4}
            onExportCsv={handleExportCsv}
            onEdit={() => openEditDrawerForRow(activeRow)}
            onArchive={() => activeRow && setArchiveTarget(activeRow)}
            onRestore={() => activeRow && handleRestoreProfile(activeRow)}
            onOpenRegistry={canOpenRegistry ? handleOpenEmployeeRegistry : undefined}
          />
        )}

        {/* MODE B: DETAILED TABS VIEW (IDENTITY CARD + 4 INTERACTIVE TABS) */}
        {detailViewMode === 'tabs' && (
          <div className="space-y-6">
      {/* DETAIL VIEW: PROMINENT PHOTO, EMPLOYEE CODE & FULL NAME IDENTITY HEADER */}
      <section
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 sm:p-6"
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-5 min-w-0">
            {/* Employee Photo with quick upload trigger for authorized editors */}
            <div className="relative group shrink-0">
              <EmployeeAvatar
                photoDataUrl={activePhotoDataUrl}
                name={displayNameLo}
                size="lg"
              />
              {canEditCurrentProfile && (
                <button
                  type="button"
                  onClick={() => openEditDrawerForRow(activeRow, 'photo')}
                  title={isLo ? 'ປ່ຽນຮູບພະນັກງານ' : 'Update Photo'}
                  className="absolute -bottom-1.5 -right-1.5 w-8 h-8 rounded-full bg-[#0755AD] text-white border-2 border-white dark:border-slate-900 flex items-center justify-center hover:bg-[#0B2447] transition-colors cursor-pointer no-print"
                >
                  <Camera className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Identity Details: Employee Code + Full Name (Lao & En) + Metadata */}
            <div className="min-w-0 space-y-1.5">
              {/* Explicit Employee Code Line */}
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {isLo ? 'ລະຫັດພະນັກງານ:' : 'Employee Code:'}
                </span>
                <span className="font-mono-tabular text-sm font-bold text-[#0755AD] dark:text-sky-400">
                  {employeeCode}
                </span>
                <StatusBadge
                  status={
                    activePersonalProfile?.status === 'ARCHIVED'
                      ? 'ARCHIVED'
                      : activeEmployee?.employmentStatus || activePersonalProfile?.status || profile.status
                  }
                  label={translateStatus(
                    activePersonalProfile?.status === 'ARCHIVED'
                      ? 'ARCHIVED'
                      : activeEmployee?.employmentStatus || activePersonalProfile?.status || profile.status,
                    lang
                  )}
                />
              </div>

              {/* Explicit Full Name (Lao) */}
              <div>
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {isLo ? 'ຊື່ ແລະ ນາມສະກຸນ' : 'Full Name'}
                </div>
                <h2 className="text-xl sm:text-2xl font-bold text-slate-950 dark:text-white tracking-tight break-words">
                  {displayNameLo}
                </h2>
              </div>

              {/* English Full Name & Nickname */}
              {(displayNameEn || activePersonalProfile?.nickname) && (
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  {[
                    displayNameEn,
                    activePersonalProfile?.nickname
                      ? `${isLo ? 'ຊື່ຫຼິ້ນ' : 'Nickname'}: ${activePersonalProfile.nickname}`
                      : ''
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              )}

              {/* Unboxed crisp metadata row separated by · */}
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-600 dark:text-slate-300 pt-0.5">
                <span className="font-medium text-slate-800 dark:text-slate-200">{positionTitle}</span>
                <span className="text-slate-300 dark:text-slate-600">·</span>
                <span>
                  {departmentLabel} ({departmentCode})
                </span>
                {tenure && (
                  <>
                    <span className="text-slate-300 dark:text-slate-600">·</span>
                    <span className="font-mono-tabular">
                      {isLo ? `ອາຍຸງານ ${tenure.labelLo}` : `Tenure ${tenure.labelEn}`}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Right Column: Profile Completeness + Detail CRUD Actions */}
          <div className="w-full lg:w-76 shrink-0 lg:border-l lg:border-slate-200 dark:lg:border-slate-800 lg:pl-6 space-y-3">
            <div className="space-y-1.5">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {isLo ? 'ຄວາມສົມບູນຂອງຂໍ້ມູນສ່ວນຕົວ' : 'Profile Completeness'}
                </span>
                <span className="text-sm font-bold font-mono-tabular text-[#0755AD] dark:text-sky-400">
                  {completeness.percent}%{' '}
                  <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                    ({completeness.completedCount}/{completeness.totalCount})
                  </span>
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    completeness.percent >= 80
                      ? 'bg-[#15966B]'
                      : completeness.percent >= 50
                      ? 'bg-[#0755AD]'
                      : 'bg-[#D97706]'
                  }`}
                  style={{ width: `${completeness.percent}%` }}
                />
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {completeness.missingFields.length === 0
                  ? isLo
                    ? 'ຂໍ້ມູນພື້ນຖານຄົບຖ້ວນແລ້ວ'
                    : 'All core fields complete'
                  : isLo
                  ? `ຍັງຂາດ ${completeness.missingFields.length} ລາຍການ`
                  : `${completeness.missingFields.length} fields remaining`}
              </div>
            </div>

            {/* Inline Detail CRUD Buttons */}
            <div className="flex flex-wrap items-center gap-2 pt-1 no-print">
              {canEditCurrentProfile && (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => openEditDrawerForRow(activeRow)}
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>{isLo ? 'ແກ້ໄຂຂໍ້ມູນ' : 'Edit'}</span>
                </Button>
              )}
              {canArchiveCurrentProfile && activeRow && (
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => setArchiveTarget(activeRow)}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{isLo ? 'ລຶບ' : 'Delete'}</span>
                </Button>
              )}
              {canRestoreCurrentProfile && activeRow && (
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={saving}
                  onClick={() => handleRestoreProfile(activeRow)}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{isLo ? 'ກູ້ຄືນ' : 'Restore'}</span>
                </Button>
              )}
            </div>
          </div>
        </div>

        {/* Notice if viewing an archived profile */}
        {activePersonalProfile?.status === 'ARCHIVED' && (
          <div className="mt-4 pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2 text-xs text-amber-700 dark:text-amber-400">
            <Archive className="w-4 h-4 shrink-0" />
            <span>
              {isLo
                ? 'ຂໍ້ມູນສ່ວນຕົວລາຍການນີ້ຖືກລຶບ (ເກັບຖາວອນ) ແລ້ວ — ຝ່າຍບຸກຄະລາກອນ ຫຼື ຜູ້ບໍລິຫານສາມາດກູ້ຄືນໄດ້ທຸກເວລາ.'
                : 'This personal profile has been archived (soft-deleted). HR or Administrators can restore it at any time.'}
            </span>
          </div>
        )}

        {/* Notice if account is not yet linked to an HR Employee Master record */}
        {!activeEmployee && !activePersonalProfile && (
          <div className="mt-5 pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
            <span>
              {isLo
                ? 'ບັນຊີນີ້ຍັງບໍ່ທັນໄດ້ເຊື່ອມໂຍງກັບທະບຽນພະນັກງານຫຼັກ — ທ່ານສາມາດກົດ "ເພີ່ມຂໍ້ມູນສ່ວນຕົວ" ເພື່ອບັນທຶກຮູບ ແລະ ຂໍ້ມູນຕິດຕໍ່ໄດ້.'
                : 'This account is not yet linked to an HR Master Employee record. You can add your photo and contact details now.'}
            </span>
          </div>
        )}
      </section>

      {/* Section Tabs */}
      <Tabs
        items={tabItems}
        activeId={activeTab}
        onChange={(id) => {
          if (id === 'edit') {
            openEditDrawerForRow(activeRow);
            return;
          }
          setActiveTab(id as PersonalProfileTab);
        }}
      />

      {/* TAB 1: PERSONAL & CONTACT */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Core Identity Card */}
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
                <div className="flex items-center gap-2">
                  <UserCheck className="w-4 h-4 text-[#0755AD] dark:text-sky-400" />
                  <h3 className="text-sm font-bold text-slate-950 dark:text-white">
                    {isLo ? 'ຂໍ້ມູນປະຈຳຕົວພື້ນຖານ' : 'Core Identity Details'}
                  </h3>
                </div>
                {canEditCurrentProfile && (
                  <button
                    type="button"
                    onClick={() => openEditDrawerForRow(activeRow, 'identity')}
                    className="text-xs font-semibold text-[#0755AD] dark:text-sky-400 hover:underline cursor-pointer"
                  >
                    {isLo ? 'ແກ້ໄຂ' : 'Edit'}
                  </button>
                )}
              </div>

              <dl className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                <DetailRow
                  label={isLo ? 'ລະຫັດພະນັກງານ' : 'Employee Code'}
                  value={employeeCode}
                  mono
                />
                <DetailRow
                  label={isLo ? 'ຊື່ ແລະ ນາມສະກຸນ (ລາວ)' : 'Full Name (Lao)'}
                  value={displayNameLo}
                />
                <DetailRow
                  label={isLo ? 'ຊື່ ແລະ ນາມສະກຸນ (ອັງກິດ)' : 'Full Name (English)'}
                  value={displayNameEn || '—'}
                />
                <DetailRow
                  label={isLo ? 'ຊື່ຫຼິ້ນ' : 'Nickname'}
                  value={activePersonalProfile?.nickname || '—'}
                />
                <DetailRow
                  label={isLo ? 'ເພດ' : 'Gender'}
                  value={formatGenderLabel(activeEmployee?.gender, lang)}
                />
                <DetailRow
                  label={isLo ? 'ວັນເດືອນປີເກີດ / ອາຍຸ' : 'Date of Birth / Age'}
                  value={
                    activeEmployee?.birthDate
                      ? `${activeEmployee.birthDate}${
                          computedAge !== null
                            ? isLo
                              ? ` (${computedAge} ປີ)`
                              : ` (${computedAge} yrs)`
                            : ''
                        }`
                      : computedAge !== null
                      ? isLo
                        ? `${computedAge} ປີ`
                        : `${computedAge} yrs`
                      : '—'
                  }
                  mono
                />
                <DetailRow
                  label={isLo ? 'ສັນຊາດ' : 'Nationality'}
                  value={activePersonalProfile?.nationality || '—'}
                />
                <DetailRow
                  label={isLo ? 'ສະຖານະພາບສົມລົດ' : 'Marital Status'}
                  value={translateMaritalStatus(activePersonalProfile?.maritalStatus, lang)}
                />
                <DetailRow
                  label={isLo ? 'ກຸ່ມເລືອດ' : 'Blood Group'}
                  value={translateBloodGroup(activePersonalProfile?.bloodGroup, lang)}
                  mono
                />
              </dl>
            </section>

            {/* Contact & Residential Address Card */}
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
                <div className="flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-[#0755AD] dark:text-sky-400" />
                  <h3 className="text-sm font-bold text-slate-950 dark:text-white">
                    {isLo ? 'ຂໍ້ມູນການຕິດຕໍ່ & ທີ່ຢູ່ປັດຈຸບັນ' : 'Contact & Residential Address'}
                  </h3>
                </div>
                {canEditCurrentProfile && (
                  <button
                    type="button"
                    onClick={() => openEditDrawerForRow(activeRow, 'contact')}
                    className="text-xs font-semibold text-[#0755AD] dark:text-sky-400 hover:underline cursor-pointer"
                  >
                    {isLo ? 'ແກ້ໄຂ' : 'Edit'}
                  </button>
                )}
              </div>

              <dl className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                <DetailRow
                  label={isLo ? 'ອີເມວອົງກອນ' : 'Work Email'}
                  value={workEmailDisplay}
                  icon={<Mail className="w-3.5 h-3.5 text-slate-400" />}
                />
                <DetailRow
                  label={isLo ? 'ອີເມວສ່ວນຕົວ' : 'Personal Email'}
                  value={activePersonalProfile?.personalEmail || '—'}
                />
                <DetailRow
                  label={isLo ? 'ເບີໂທລະສັບຫຼັກ' : 'Primary Phone'}
                  value={primaryPhoneDisplay}
                  mono
                  icon={<Phone className="w-3.5 h-3.5 text-slate-400" />}
                />
                <DetailRow
                  label={isLo ? 'ເບີໂທສຳຮອງ' : 'Secondary Phone'}
                  value={activePersonalProfile?.secondaryPhone || '—'}
                  mono
                />
                <DetailRow
                  label={isLo ? 'ທີ່ຢູ່ປັດຈຸບັນ (ບ້ານ/ເມືອງ/ແຂວງ)' : 'Current Address'}
                  value={currentAddressDisplay}
                />
                <DetailRow
                  label={isLo ? 'ທີ່ຢູ່ຖາວອນ / ລາຍລະອຽດເພີ່ມເຕີມ' : 'Permanent Address'}
                  value={activePersonalProfile?.permanentAddress || '—'}
                />
                <DetailRow
                  label={isLo ? 'ພາສາທີ່ຕ້ອງການໃຊ້ງານ' : 'Preferred Language'}
                  value={
                    activePersonalProfile?.preferredLanguage === 'en'
                      ? 'English'
                      : isLo
                      ? 'ພາສາລາວ (Lao)'
                      : 'Lao (ພາສາລາວ)'
                  }
                />
                <DetailRow
                  label={isLo ? 'ແນະນຳຕົວ / ໝາຍເຫດ' : 'Short Bio / Notes'}
                  value={activePersonalProfile?.shortBio || '—'}
                />
              </dl>
            </section>
          </div>

          {/* Emergency Contact Card */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <HeartPulse className="w-4 h-4 text-[#C52828] dark:text-rose-400" />
                <h3 className="text-sm font-bold text-slate-950 dark:text-white">
                  {isLo ? 'ຂໍ້ມູນຜູ້ຕິດຕໍ່ກໍລະນີສຸກເສີນ' : 'Emergency Contact Information'}
                </h3>
              </div>
              {canEditCurrentProfile && (
                <button
                  type="button"
                  onClick={() => openEditDrawerForRow(activeRow, 'emergency')}
                  className="text-xs font-semibold text-[#0755AD] dark:text-sky-400 hover:underline cursor-pointer"
                >
                  {activePersonalProfile?.emergencyContactName
                    ? isLo
                      ? 'ອັບເດດ'
                      : 'Update'
                    : isLo
                    ? '+ ເພີ່ມຜູ້ຕິດຕໍ່ສຸກເສີນ'
                    : '+ Add Emergency Contact'}
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 text-sm">
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {isLo ? 'ຊື່ຜູ້ຕິດຕໍ່ສຸກເສີນ' : 'Contact Name'}
                </div>
                <div className="mt-1 font-semibold text-slate-950 dark:text-white">
                  {activePersonalProfile?.emergencyContactName || '—'}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {isLo ? 'ຄວາມສຳພັນ' : 'Relationship'}
                </div>
                <div className="mt-1 font-medium text-slate-800 dark:text-slate-200">
                  {activePersonalProfile?.emergencyContactRelation || '—'}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {isLo ? 'ເບີໂທລະສັບສຸກເສີນ' : 'Emergency Phone'}
                </div>
                <div className="mt-1 font-semibold font-mono-tabular text-slate-950 dark:text-white">
                  {activePersonalProfile?.emergencyContactPhone || '—'}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {isLo ? 'ທີ່ຢູ່ຜູ້ຕິດຕໍ່ສຸກເສີນ' : 'Emergency Address'}
                </div>
                <div className="mt-1 text-slate-800 dark:text-slate-200">
                  {activePersonalProfile?.emergencyContactAddress || '—'}
                </div>
              </div>
            </div>
          </section>

          {/* Profile Completeness Checklist & LHSE Privacy Compliance */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#15966B] dark:text-emerald-400" />
                <h3 className="text-sm font-bold text-slate-950 dark:text-white">
                  {isLo
                    ? 'ລາຍການກວດສອບຄວາມສົມບູນ & ນະໂຍບາຍຄວາມເປັນສ່ວນຕົວ LHSE'
                    : 'Completeness Checklist & LHSE Privacy Governance'}
                </h3>
              </div>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {isLo
                  ? 'ບໍ່ເກັບກຳຂໍ້ມູນສ່ວນຕົວທີ່ຖືກຈຳກັດຕາມນະໂຍບາຍອົງກອນ'
                  : 'Strictly excludes restricted political, ethnic & religious attributes'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              {completeness.fields.map((field) => (
                <div
                  key={field.key}
                  className="flex items-center gap-2 py-2 px-3 rounded-md border border-slate-200 dark:border-slate-800 text-xs"
                >
                  <CheckCircle2
                    className={`w-4 h-4 shrink-0 ${
                      field.filled
                        ? 'text-[#15966B] dark:text-emerald-400'
                        : 'text-slate-300 dark:text-slate-600'
                    }`}
                  />
                  <span
                    className={
                      field.filled
                        ? 'text-slate-900 dark:text-slate-100 font-medium'
                        : 'text-slate-500 dark:text-slate-400'
                    }
                  >
                    {isLo ? field.labelLo : field.labelEn}
                  </span>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: EMPLOYMENT & CAREER HISTORY */}
      {activeTab === 'employment' && (
        <div className="space-y-6">
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
              <Building2 className="w-4 h-4 text-[#0755AD] dark:text-sky-400" />
              <h3 className="text-sm font-bold text-slate-950 dark:text-white">
                {isLo ? 'ຂໍ້ມູນສັງກັດ & ຕຳແໜ່ງປັດຈຸບັນ' : 'Current Organizational Assignment'}
              </h3>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-4 text-sm">
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {isLo ? 'ອົງກອນ' : 'Organization'}
                </div>
                <div className="mt-1 font-semibold text-slate-950 dark:text-white">
                  {isLo ? 'ລັດວິສາຫະກິດຖືຮຸ້ນລາວ (LHSE)' : 'Lao State Enterprise Holding (LHSE)'}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {isLo ? 'ພະແນກ / ໜ່ວຍງານ' : 'Department / Unit'}
                </div>
                <div className="mt-1 font-semibold text-slate-950 dark:text-white">
                  {departmentLabel}{' '}
                  <span className="font-mono-tabular text-xs font-normal text-slate-500 dark:text-slate-400">
                    ({departmentCode})
                  </span>
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {isLo ? 'ສະຖານທີ່ຫ້ອງການ' : 'Office Location'}
                </div>
                <div className="mt-1 font-medium text-slate-800 dark:text-slate-200">
                  {officeRecord
                    ? isLo
                      ? officeRecord.nameLo
                      : officeRecord.nameEn
                    : unitRecord?.officeLocation || '—'}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {isLo ? 'ຕຳແໜ່ງງານ' : 'Job Position'}
                </div>
                <div className="mt-1 font-semibold text-slate-950 dark:text-white">
                  {positionTitle}
                  {positionRecord?.levelCode ? ` · ${positionRecord.levelCode}` : ''}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {isLo ? 'ວັນເລີ່ມເຂົ້າເຮັດວຽກ / ອາຍຸງານ' : 'Hire Date / Tenure'}
                </div>
                <div className="mt-1 font-mono-tabular font-medium text-slate-900 dark:text-slate-100">
                  {activeEmployee?.hireDate || '—'}
                  {tenure ? ` · ${isLo ? tenure.labelLo : tenure.labelEn}` : ''}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {isLo ? 'ສະຖານະບັນຊີລະບົບ' : 'System Account Status'}
                </div>
                <div className="mt-1 font-medium text-slate-900 dark:text-slate-100">
                  {translateStatus(activeEmployee?.accountStatus || profile.status, lang)}
                  {isViewingSelf ? ` · ${translateRole(profile.roleTemplate, lang)}` : ''}
                </div>
              </div>
            </div>
          </section>

          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <Briefcase className="w-4 h-4 text-[#0755AD] dark:text-sky-400" />
                <h3 className="text-sm font-bold text-slate-950 dark:text-white">
                  {isLo ? 'ສັນຍາຈ້າງງານ' : 'Employment Contracts'}
                </h3>
              </div>
              <span className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400">
                {employeeContracts.length} {isLo ? 'ສະບັບ' : 'records'}
              </span>
            </div>

            {employeeContracts.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400 py-3">
                {isLo
                  ? 'ຍັງບໍ່ມີຂໍ້ມູນສັນຍາຈ້າງງານທີ່ເຊື່ອມໂຍງໃນຂອບເຂດສິດນີ້.'
                  : 'No employment contracts available in your authorized view.'}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 pr-4 font-semibold">{isLo ? 'ເລກທີສັນຍາ' : 'Contract No.'}</th>
                      <th className="py-2.5 pr-4 font-semibold">{isLo ? 'ປະເພດ' : 'Type'}</th>
                      <th className="py-2.5 pr-4 font-semibold">{isLo ? 'ຕຳແໜ່ງ' : 'Position'}</th>
                      <th className="py-2.5 pr-4 font-semibold">{isLo ? 'ໄລຍະເວລາ' : 'Effective Period'}</th>
                      <th className="py-2.5 pr-4 font-semibold text-right">
                        {isLo ? 'ເງິນເດືອນພື້ນຖານ' : 'Base Salary'}
                      </th>
                      <th className="py-2.5 font-semibold">{isLo ? 'ສະຖານະ' : 'Status'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {employeeContracts.map((c) => (
                      <tr key={c.id}>
                        <td className="py-3 pr-4 font-mono-tabular font-semibold text-slate-900 dark:text-slate-100">
                          {c.contractNumber}
                        </td>
                        <td className="py-3 pr-4 text-slate-700 dark:text-slate-300">
                          {translateDomainEnum(c.contractType, lang)}
                        </td>
                        <td className="py-3 pr-4 text-slate-800 dark:text-slate-200">
                          {c.positionTitle}
                        </td>
                        <td className="py-3 pr-4 font-mono-tabular text-xs text-slate-600 dark:text-slate-300">
                          {c.startDate} → {c.endDate || (isLo ? 'ບໍ່ມີກຳນົດ' : 'Open-ended')}
                        </td>
                        <td className="py-3 pr-4 font-mono-tabular text-right text-slate-800 dark:text-slate-200">
                          {profile.canViewSensitive
                            ? formatCurrencyLak(c.baseSalaryLak, lang)
                            : isLo
                            ? 'ຖືກປິດບັງ (ຈຳກັດສິດ)'
                            : 'Masked'}
                        </td>
                        <td className="py-3">
                          <StatusBadge status={c.status} label={translateStatus(c.status, lang)} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-[#0755AD] dark:text-sky-400" />
                <h3 className="text-sm font-bold text-slate-950 dark:text-white">
                  {isLo
                    ? 'ປະຫວັດການໂອນຍ້າຍ, ແຕ່ງຕັ້ງ ແລະ ການປ່ຽນແປງສະຖານະ'
                    : 'Transfers, Appointments & Career Timeline'}
                </h3>
              </div>
              <span className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400">
                {careerTimeline.length} {isLo ? 'ລາຍການ' : 'events'}
              </span>
            </div>

            {careerTimeline.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400 py-3">
                {isLo
                  ? 'ຍັງບໍ່ມີປະຫວັດການໂອນຍ້າຍ ຫຼື ແຕ່ງຕັ້ງທີ່ບັນທຶກໄວ້.'
                  : 'No transfers, appointments, or status history entries recorded yet.'}
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {careerTimeline.map((item) => (
                  <li
                    key={item.id}
                    className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="space-y-0.5">
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {item.title}
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-300">{item.detail}</div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400">
                        {item.date || '—'}
                      </span>
                      <StatusBadge
                        status={item.status}
                        label={translateStatus(item.status, lang)}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {/* TAB 3: EDUCATION, SKILLS & TRAINING */}
      {activeTab === 'qualifications' && (
        <div className="space-y-6">
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
              <GraduationCap className="w-4 h-4 text-[#0755AD] dark:text-sky-400" />
              <h3 className="text-sm font-bold text-slate-950 dark:text-white">
                {isLo ? 'ວຸດທິການສຶກສາ' : 'Educational Background'}
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 text-sm">
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {isLo ? 'ລະດັບວິຊາສະເພາະ' : 'Education / Degree Level'}
                </div>
                <div className="mt-1 font-semibold text-slate-950 dark:text-white">
                  {activeEmployee?.educationLevel || '—'}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {isLo ? 'ລະດັບສາມັນສຶກສາ' : 'General Education'}
                </div>
                <div className="mt-1 font-medium text-slate-800 dark:text-slate-200">
                  {activeEmployee?.generalEducation || '—'}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {isLo ? 'ສະຫຼຸບວຸດທິ' : 'Summary'}
                </div>
                <div className="mt-1 text-slate-800 dark:text-slate-200">
                  {formatEmployeeEducation(
                    activeEmployee?.educationLevel,
                    activeEmployee?.generalEducation
                  )}
                </div>
              </div>
            </div>
          </section>

          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <Award className="w-4 h-4 text-[#0755AD] dark:text-sky-400" />
                <h3 className="text-sm font-bold text-slate-950 dark:text-white">
                  {isLo ? 'ທັກສະຄວາມສາມາດ & ໃບຢັ້ງຢືນວິຊາຊີບ' : 'Skills & Certifications'}
                </h3>
              </div>
              <span className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400">
                {scopedSkills.length} {isLo ? 'ລາຍການ' : 'skills'}
              </span>
            </div>

            {scopedSkills.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400 py-3">
                {isLo
                  ? 'ຍັງບໍ່ມີຂໍ້ມູນທັກສະ ຫຼື ໃບຢັ້ງຢືນທີ່ບັນທຶກໄວ້.'
                  : 'No skills or professional certifications recorded yet.'}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 pr-4 font-semibold">{isLo ? 'ທັກສະ' : 'Skill'}</th>
                      <th className="py-2.5 pr-4 font-semibold">{isLo ? 'ໝວດໝູ່' : 'Category'}</th>
                      <th className="py-2.5 pr-4 font-semibold">
                        {isLo ? 'ລະດັບຄວາມຊຳນານ' : 'Proficiency'}
                      </th>
                      <th className="py-2.5 pr-4 font-semibold">
                        {isLo ? 'ໃບຢັ້ງຢືນ' : 'Certification'}
                      </th>
                      <th className="py-2.5 font-semibold">{isLo ? 'ວັນໝົດອາຍຸ' : 'Expiry'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {scopedSkills.map((sk) => (
                      <tr key={sk.id}>
                        <td className="py-3 pr-4 font-semibold text-slate-900 dark:text-slate-100">
                          {sk.skillName}
                        </td>
                        <td className="py-3 pr-4 text-xs text-slate-600 dark:text-slate-300">
                          {translateDomainEnum(sk.category, lang)}
                        </td>
                        <td className="py-3 pr-4">
                          <div className="flex items-center gap-2">
                            <div className="w-20 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                              <div
                                className="h-full bg-[#0755AD] dark:bg-sky-400"
                                style={{
                                  width: `${Math.min(100, (sk.proficiencyLevel / 4) * 100)}%`
                                }}
                              />
                            </div>
                            <span className="text-xs font-mono-tabular text-slate-700 dark:text-slate-300">
                              L{sk.proficiencyLevel}/4
                            </span>
                          </div>
                        </td>
                        <td className="py-3 pr-4 text-slate-700 dark:text-slate-300">
                          {sk.certified
                            ? sk.certificationName || (isLo ? 'ມີໃບຢັ້ງຢືນ' : 'Certified')
                            : '—'}
                        </td>
                        <td className="py-3 font-mono-tabular text-xs text-slate-600 dark:text-slate-300">
                          {sk.expiryDate || '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <CalendarDays className="w-4 h-4 text-[#0755AD] dark:text-sky-400" />
                <h3 className="text-sm font-bold text-slate-950 dark:text-white">
                  {isLo ? 'ປະຫວັດການຝຶກອົບຮົມ' : 'Training & Development History'}
                </h3>
              </div>
              <span className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400">
                {scopedTrainings.length} {isLo ? 'ຫຼັກສູດ' : 'courses'}
              </span>
            </div>

            {scopedTrainings.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400 py-3">
                {isLo ? 'ຍັງບໍ່ມີປະຫວັດການຝຶກອົບຮົມ.' : 'No training enrollments recorded yet.'}
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {scopedTrainings.map((tr) => (
                  <li
                    key={tr.id}
                    className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="space-y-0.5">
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {isLo
                          ? tr.courseTitleLo || tr.courseTitleEn
                          : tr.courseTitleEn || tr.courseTitleLo}
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-300">
                        {[
                          tr.providerName,
                          tr.completionDate
                            ? `${isLo ? 'ສຳເລັດ' : 'Completed'}: ${tr.completionDate}`
                            : '',
                          tr.certificateNumber
                            ? `${isLo ? 'ໃບຢັ້ງຢືນ' : 'Cert'}: ${tr.certificateNumber}`
                            : '',
                          tr.certificateExpiry
                            ? `${isLo ? 'ໝົດອາຍຸ' : 'Expires'}: ${tr.certificateExpiry}`
                            : ''
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </div>
                    </div>
                    <StatusBadge status={tr.status} label={translateStatus(tr.status, lang)} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {/* TAB 4: LEAVE, KPI & ATTENDANCE SNAPSHOT */}
      {activeTab === 'snapshot' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <MetricTile
              tone="teal"
              label={isLo ? `ວັນລາຄົງເຫຼືອ (${currentYear})` : `Remaining Leave (${currentYear})`}
              value={formatDays(Number(totalRemainingLeave.toFixed(1)), lang)}
              sub={
                isLo
                  ? `${scopedLeaveBalances.length} ປະເພດລາພັກ`
                  : `${scopedLeaveBalances.length} leave types`
              }
            />
            <MetricTile
              tone="blue"
              label={isLo ? 'ຄຳຮ້ອງລາພັກທັງໝົດ' : 'Leave Requests'}
              value={String(scopedLeaveRequests.length)}
              sub={
                isLo
                  ? `ອະນຸມັດແລ້ວ ${scopedLeaveRequests.filter((l) => l.status === 'APPROVED').length}`
                  : `${scopedLeaveRequests.filter((l) => l.status === 'APPROVED').length} approved`
              }
            />
            <MetricTile
              tone="indigo"
              label={isLo ? 'ຄະແນນ KPI ລ່າສຸດ' : 'Latest KPI Score'}
              value={
                latestKpiScore !== undefined && latestKpiScore !== null
                  ? `${Number(latestKpiScore).toFixed(1)}%`
                  : '—'
              }
              sub={
                scopedKpiEvals[0]?.cycleLabel ||
                (isLo ? `${scopedKpiTargets.length} ເປົ້າໝາຍໄຕມາດ` : `${scopedKpiTargets.length} targets`)
              }
            />
            <MetricTile
              tone="emerald"
              label={isLo ? 'ການລົງເວລາເຮັດວຽກ' : 'Attendance Events'}
              value={String(scopedAttendance.length)}
              sub={
                scopedAttendance[0]?.workDate
                  ? `${isLo ? 'ລ່າສຸດ' : 'Latest'} ${scopedAttendance[0].workDate}`
                  : '—'
              }
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
                <div className="flex items-center gap-2">
                  <CalendarDays className="w-4 h-4 text-[#0755AD] dark:text-sky-400" />
                  <h3 className="text-sm font-bold text-slate-950 dark:text-white">
                    {isLo ? 'ຍອດວັນລາພັກ & ຄຳຮ້ອງລ່າສຸດ' : 'Leave Balances & Recent Requests'}
                  </h3>
                </div>
                {isViewingSelf && (
                  <button
                    type="button"
                    onClick={() => onNavigate('portal')}
                    className="text-xs font-semibold text-[#0755AD] dark:text-sky-400 hover:underline cursor-pointer"
                  >
                    {isLo ? 'ໄປໜ້າບໍລິການຕົນເອງ →' : 'Open Self-Service →'}
                  </button>
                )}
              </div>

              {scopedLeaveBalances.length > 0 && (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {scopedLeaveBalances.map((bal) => {
                    const lt = leaveTypes.find((t) => t.id === bal.leaveTypeId);
                    return (
                      <div key={bal.id} className="py-2.5 flex items-center justify-between text-sm">
                        <span className="font-medium text-slate-800 dark:text-slate-200">
                          {lt ? (isLo ? lt.nameLo : lt.nameEn) : bal.leaveTypeId}
                        </span>
                        <span className="font-mono-tabular text-xs text-slate-600 dark:text-slate-300">
                          {isLo ? 'ໃຊ້ແລ້ວ' : 'Used'} {bal.used} ·{' '}
                          <strong className="text-slate-950 dark:text-white">
                            {isLo ? 'ເຫຼືອ' : 'Rem'} {bal.remaining}
                          </strong>
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2">
                  {isLo ? 'ຄຳຮ້ອງລາພັກ 5 ລາຍການລ່າສຸດ' : 'Last 5 Leave Requests'}
                </div>
                {scopedLeaveRequests.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
                    {isLo ? 'ຍັງບໍ່ມີຄຳຮ້ອງລາພັກ.' : 'No leave requests found.'}
                  </p>
                ) : (
                  <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                    {scopedLeaveRequests.slice(0, 5).map((req) => (
                      <li
                        key={req.id}
                        className="py-2.5 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-mono-tabular font-semibold text-slate-900 dark:text-slate-100">
                            {req.startDate} → {req.endDate} ({formatDays(req.daysRequested, lang)})
                          </div>
                          <div className="text-slate-500 dark:text-slate-400 truncate">
                            {req.reason || '—'}
                          </div>
                        </div>
                        <StatusBadge
                          status={req.status}
                          label={translateStatus(req.status, lang)}
                        />
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>

            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
                <div className="flex items-center gap-2">
                  <Clock className="w-4 h-4 text-[#0755AD] dark:text-sky-400" />
                  <h3 className="text-sm font-bold text-slate-950 dark:text-white">
                    {isLo ? 'ຜົນ KPI & ການລົງເວລາລ່າສຸດ' : 'KPI Evaluations & Recent Attendance'}
                  </h3>
                </div>
                {profile.allowedModules.includes('hrm') && (
                  <button
                    type="button"
                    onClick={() => onNavigate('hrm', 'kpi')}
                    className="text-xs font-semibold text-[#0755AD] dark:text-sky-400 hover:underline cursor-pointer"
                  >
                    {isLo ? 'ເບິ່ງໃນ HRM →' : 'View in HRM →'}
                  </button>
                )}
              </div>

              <div>
                <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2">
                  {isLo ? 'ການປະເມີນ KPI ລ່າສຸດ' : 'Recent KPI Evaluations'}
                </div>
                {scopedKpiEvals.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
                    {isLo ? 'ຍັງບໍ່ມີຜົນການປະເມີນ KPI.' : 'No KPI evaluations recorded yet.'}
                  </p>
                ) : (
                  <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                    {scopedKpiEvals.slice(0, 4).map((ev) => (
                      <li key={ev.id} className="py-2.5 flex items-center justify-between text-xs">
                        <div>
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {ev.cycleLabel}
                          </span>
                          <span className="text-slate-400 mx-1.5">·</span>
                          <span className="font-mono-tabular font-bold text-[#0755AD] dark:text-sky-400">
                            {Number(ev.weightedScore || 0).toFixed(1)}%
                          </span>
                        </div>
                        <StatusBadge status={ev.status} label={translateStatus(ev.status, lang)} />
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2">
                  {isLo ? 'ການລົງເວລາ 6 ຄັ້ງລ່າສຸດ' : 'Last 6 Attendance Events'}
                </div>
                {scopedAttendance.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
                    {isLo ? 'ຍັງບໍ່ມີປະຫວັດການລົງເວລາ.' : 'No attendance events recorded yet.'}
                  </p>
                ) : (
                  <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                    {scopedAttendance.slice(0, 6).map((att) => (
                      <li key={att.id} className="py-2 flex items-center justify-between text-xs">
                        <div className="flex items-center gap-2 font-mono-tabular">
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {att.workDate}
                          </span>
                          <span className="text-slate-400">·</span>
                          <span className="text-slate-600 dark:text-slate-300">
                            {translateDomainEnum(att.eventType, lang)}
                          </span>
                          <span className="text-slate-400">·</span>
                          <span className="text-slate-500 dark:text-slate-400">
                            {(att.eventTimestamp || '').slice(11, 16) || '—'}
                          </span>
                        </div>
                        <StatusBadge
                          status={att.attendanceStatus}
                          label={translateStatus(att.attendanceStatus, lang)}
                        />
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>
          </div>
        </div>
      )}
          </div>
        )}
      </div>

      {/* FULL-SCREEN CREATE / EDIT PERSONAL PROFILE POP-UP WORKSPACE */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-[2px] md:p-4 lg:p-6 no-print"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) {
              handleRequestCloseEditor();
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="personal-profile-editor-title"
            className="w-full h-full md:w-[96vw] md:max-w-[1440px] md:h-[94vh] md:rounded-xl bg-white dark:bg-slate-900 border-0 md:border md:border-slate-200 dark:md:border-slate-800 shadow-2xl flex flex-col overflow-hidden"
          >
            {/* Top Modal Header */}
            <header className="shrink-0 flex items-center justify-between gap-4 px-5 sm:px-7 py-4 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <div className="min-w-0 space-y-0.5">
                <h2
                  id="personal-profile-editor-title"
                  className="text-base sm:text-lg font-bold text-slate-950 dark:text-white tracking-tight truncate"
                >
                  {drawerMode === 'CREATE'
                    ? isLo
                      ? 'ເພີ່ມຂໍ້ມູນສ່ວນຕົວພະນັກງານໃໝ່'
                      : 'Add Employee Personal Profile'
                    : isLo
                    ? 'ແກ້ໄຂຂໍ້ມູນສ່ວນຕົວພະນັກງານ'
                    : 'Edit Employee Personal Profile'}
                </h2>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-mono-tabular font-semibold text-[#0755AD] dark:text-sky-400">
                    {formState.employeeCode ||
                      drawerReferencedEmployee?.employeeCode ||
                      (isLo ? 'ລາຍການໃໝ່' : 'New Record')}
                  </span>
                  {(formState.fullNameLo || drawerReferencedEmployee?.fullNameLo) && (
                    <>
                      <span className="text-slate-300 dark:text-slate-600">·</span>
                      <span className="font-medium text-slate-800 dark:text-slate-200 truncate max-w-[260px] sm:max-w-[380px]">
                        {formState.fullNameLo || drawerReferencedEmployee?.fullNameLo}
                      </span>
                    </>
                  )}
                  {(formDepartmentId || drawerReferencedEmployee?.departmentId) && (
                    <>
                      <span className="text-slate-300 dark:text-slate-600">·</span>
                      <span className="font-mono-tabular">
                        {formatDepartmentCode(
                          formDepartmentId || drawerReferencedEmployee?.departmentId || ''
                        )}
                      </span>
                    </>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                {isFormDirty && (
                  <span className="hidden sm:inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                    <span>
                      {isLo ? 'ມີການປ່ຽນແປງທີ່ຍັງບໍ່ບັນທຶກ' : 'Unsaved changes'}
                    </span>
                  </span>
                )}
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleRequestCloseEditor}
                  aria-label={isLo ? 'ປິດໜ້າຕ່າງແກ້ໄຂ' : 'Close editor'}
                  className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </header>

            {/* Mobile & Tablet Horizontal Section-Jump Strip */}
            <nav
              aria-label={isLo ? 'ໝວດຂໍ້ມູນຟອມ' : 'Form sections'}
              className="lg:hidden shrink-0 flex items-center gap-1.5 overflow-x-auto px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/50"
            >
              {editorSections.map((sec) => {
                const isActive = activeEditorSection === sec.id;
                const errCount = sectionErrorCounts[sec.id];
                return (
                  <button
                    key={sec.id}
                    type="button"
                    onClick={() => scrollToEditorSection(sec.id)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs whitespace-nowrap transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-white dark:bg-slate-900 text-[#0755AD] dark:text-sky-400 font-semibold border border-slate-200 dark:border-slate-700 shadow-2xs'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                    }`}
                  >
                    <span className="font-mono-tabular text-[11px] opacity-75">{sec.num}.</span>
                    <span>{sec.shortLabel}</span>
                    {errCount > 0 && (
                      <span className="font-mono-tabular text-[11px] font-bold text-[#C52828] dark:text-rose-400">
                        ({errCount})
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            {/* Desktop Two-Pane Workspace: Left Section-Jump Sidebar + Main Scrollable 2-Column Form */}
            <div className="flex-1 min-h-0 flex overflow-hidden">
              {/* Left Section-Jump Sidebar */}
              <aside className="hidden lg:flex w-64 shrink-0 flex-col border-r border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40">
                <div className="px-4 pt-5 pb-2">
                  <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    {isLo ? 'ຂ້າມໄປໝວດຂໍ້ມູນ' : 'Jump to section'}
                  </p>
                </div>
                <nav
                  aria-label={isLo ? 'ເມນູຂ້າມໝວດຂໍ້ມູນ' : 'Section navigation'}
                  className="flex-1 overflow-y-auto px-3 pb-4 space-y-1"
                >
                  {editorSections.map((sec) => {
                    const isActive = activeEditorSection === sec.id;
                    const errCount = sectionErrorCounts[sec.id];
                    return (
                      <button
                        key={sec.id}
                        type="button"
                        onClick={() => scrollToEditorSection(sec.id)}
                        className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-left text-xs transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-white dark:bg-slate-900 text-[#0755AD] dark:text-sky-400 font-semibold border border-slate-200 dark:border-slate-800 shadow-2xs'
                            : 'text-slate-600 dark:text-slate-300 border border-transparent hover:bg-slate-100/80 dark:hover:bg-slate-800/60 hover:text-slate-950 dark:hover:text-white'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <span className="font-mono-tabular text-[11px] opacity-70 shrink-0">
                            {sec.num}.
                          </span>
                          <span className="truncate">{sec.label}</span>
                        </span>
                        {errCount > 0 && (
                          <span className="font-mono-tabular text-[11px] font-bold text-[#C52828] dark:text-rose-400 shrink-0">
                            {errCount}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </nav>

                {/* Sidebar Bottom Utility */}
                <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                  {canOpenRegistry && (
                    <button
                      type="button"
                      onClick={() => {
                        if (isFormDirty) {
                          setConfirmDiscardOpen(true);
                          return;
                        }
                        closeEditorImmediately();
                        handleOpenEmployeeRegistry();
                      }}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0755AD] dark:text-sky-400 hover:underline cursor-pointer"
                    >
                      <Link2 className="w-3.5 h-3.5 shrink-0" />
                      <span>{isLo ? 'ໄປທະບຽນພະນັກງານ' : 'Open Registry'}</span>
                    </button>
                  )}
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {isLo ? 'ກົດ Esc ເພື່ອປິດໜ້າຕ່າງ' : 'Press Esc to close'}
                  </p>
                </div>
              </aside>

              {/* Main Scrollable 2-Column Form Canvas */}
              <div
                ref={editorScrollContainerRef}
                onScroll={handleEditorScroll}
                className="flex-1 min-h-0 overflow-y-auto px-5 py-6 sm:px-8 lg:px-10 bg-white dark:bg-slate-900"
              >
                <form
                  id="personal-profile-editor-form"
                  onSubmit={handleSaveProfile}
                  noValidate
                  className="max-w-4xl mx-auto space-y-8 pb-8"
                >
                  {/* 01. Employee Photo */}
                  <section
                    ref={(el) => {
                      editorSectionRefs.current.photo = el;
                    }}
                    data-section-id="photo"
                    className="space-y-4 scroll-mt-5"
                  >
                    <div className="space-y-0.5">
                      <h3 className="text-sm font-bold text-slate-950 dark:text-white">
                        <span className="font-mono-tabular text-[#0755AD] dark:text-sky-400 mr-1.5">
                          01.
                        </span>
                        {isLo ? 'ຮູບພະນັກງານ' : 'Employee Photo'}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {isLo
                          ? 'ໃຊ້ສະແດງໃນບັດຂໍ້ມູນສ່ວນຕົວ ແລະ ຟອມເຈ້ຍ A4 ທາງການ'
                          : 'Displayed on the employee profile header and official A4 paper form'}
                      </p>
                    </div>
                    <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                      <EmployeeAvatar
                        photoDataUrl={formState.photoDataUrl || ''}
                        name={formState.fullNameLo || displayNameLo}
                        size="lg"
                      />
                      <div className="space-y-2">
                        <input
                          ref={photoInputRef}
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          onChange={handlePhotoFileChange}
                          className="hidden"
                        />
                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={photoProcessing || saving}
                            onClick={() => photoInputRef.current?.click()}
                          >
                            <ImagePlus className="w-3.5 h-3.5" />
                            <span>
                              {photoProcessing
                                ? isLo
                                  ? 'ກຳລັງປັບຂະໜາດ...'
                                  : 'Processing...'
                                : formState.photoDataUrl
                                ? isLo
                                  ? 'ປ່ຽນຮູບ'
                                  : 'Change Photo'
                                : isLo
                                ? 'ອັບໂຫຼດຮູບ'
                                : 'Upload Photo'}
                            </span>
                          </Button>
                          {formState.photoDataUrl && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              disabled={saving}
                              onClick={() => setFormState((s) => ({ ...s, photoDataUrl: '' }))}
                            >
                              <Trash2 className="w-3.5 h-3.5 text-[#C52828]" />
                              <span className="text-[#C52828]">{isLo ? 'ລຶບຮູບ' : 'Remove'}</span>
                            </Button>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {isLo
                            ? 'ຮອງຮັບໄຟລ໌ JPG, PNG, WebP (ປັບຂະໜາດອັດຕະໂນມັດ 240×240px)'
                            : 'Supports JPG, PNG, WebP (auto-cropped to 240×240px)'}
                        </p>
                        {formErrors.photoDataUrl && (
                          <p className="text-xs font-medium text-[#C52828] dark:text-rose-300">
                            {formErrors.photoDataUrl}
                          </p>
                        )}
                      </div>
                    </div>
                  </section>

                  {/* 02. Core Identity & Registry Reference */}
                  <section
                    ref={(el) => {
                      editorSectionRefs.current.identity = el;
                    }}
                    data-section-id="identity"
                    className="space-y-4 border-t border-slate-200 dark:border-slate-800 pt-7 scroll-mt-5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="space-y-0.5">
                        <h3 className="text-sm font-bold text-slate-950 dark:text-white">
                          <span className="font-mono-tabular text-[#0755AD] dark:text-sky-400 mr-1.5">
                            02.
                          </span>
                          {isLo
                            ? 'ຂໍ້ມູນຫຼັກ & ອ້າງອີງທະບຽນພະນັກງານ'
                            : 'Core Identity & Registry Reference'}
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {isLo
                            ? 'ລະຫັດພະນັກງານ, ພະແນກ ແລະ ຊື່-ນາມສະກຸນ ທີ່ເຊື່ອມໂຍງກັບທະບຽນຫຼັກ'
                            : 'Employee code, department, and legal names linked to the HR Employee Registry'}
                        </p>
                      </div>
                      {canOpenRegistry && (
                        <button
                          type="button"
                          onClick={() => {
                            if (isFormDirty) {
                              setConfirmDiscardOpen(true);
                              return;
                            }
                            closeEditorImmediately();
                            handleOpenEmployeeRegistry();
                          }}
                          className="lg:hidden inline-flex items-center gap-1 text-xs font-semibold text-[#0755AD] dark:text-sky-400 hover:underline cursor-pointer"
                        >
                          <Link2 className="w-3.5 h-3.5" />
                          <span>{isLo ? 'ໄປທະບຽນພະນັກງານ' : 'Open Registry'}</span>
                        </button>
                      )}
                    </div>

                    {/* CREATE mode source switcher for Admins */}
                    {isAdminManager && drawerMode === 'CREATE' && (
                      <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 max-w-md">
                        <button
                          type="button"
                          onClick={() => handleSwitchCreateSource('REGISTRY')}
                          className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                            createSource === 'REGISTRY'
                              ? 'bg-white dark:bg-slate-900 text-[#0755AD] dark:text-sky-400 shadow-xs'
                              : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                          }`}
                        >
                          {isLo ? 'ເລືອກຈາກທະບຽນພະນັກງານ' : 'Select from Registry'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSwitchCreateSource('NEW_EMPLOYEE')}
                          className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                            createSource === 'NEW_EMPLOYEE'
                              ? 'bg-white dark:bg-slate-900 text-[#0755AD] dark:text-sky-400 shadow-xs'
                              : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                          }`}
                        >
                          {isLo ? '+ ເພີ່ມພະນັກງານໃໝ່' : '+ Add New Employee'}
                        </button>
                      </div>
                    )}

                    {/* Registry selector (CREATE-REGISTRY mode OR unlinked EDIT mode) */}
                    {isAdminManager &&
                      ((drawerMode === 'CREATE' && createSource === 'REGISTRY') ||
                        (drawerMode === 'EDIT' && !editingRow?.employee)) && (
                        <div>
                          {selectableRegistryEmployees.length > 0 ? (
                            <Select
                              label={`${
                                isLo
                                  ? 'ເລືອກພະນັກງານຈາກທະບຽນພະນັກງານ'
                                  : 'Select Employee from Registry'
                              }${drawerMode === 'CREATE' && createSource === 'REGISTRY' ? ' *' : ''}`}
                              value={linkedEmployeeSelection}
                              error={formErrors.employeeId}
                              onChange={(e) => handleSelectLinkedEmployee(e.target.value)}
                              options={[
                                {
                                  value: '',
                                  label: isLo
                                    ? '— ເລືອກພະນັກງານຈາກທະບຽນພະນັກງານ —'
                                    : '— Select an employee from Registry —'
                                },
                                ...selectableRegistryEmployees.map(({ emp, isUnlinked }) => ({
                                  value: emp.id,
                                  label: `${emp.employeeCode} · ${emp.fullNameLo} (${formatDepartmentCode(
                                    emp.departmentId
                                  )})${
                                    !isUnlinked
                                      ? isLo
                                        ? ' [ມີຂໍ້ມູນແລ້ວ]'
                                        : ' [Has Profile]'
                                      : ''
                                  }`
                                }))
                              ]}
                            />
                          ) : (
                            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 text-xs text-slate-700 dark:text-slate-300">
                              {isLo
                                ? 'ຍັງບໍ່ມີລາຍຊື່ໃນທະບຽນພະນັກງານ — ກະລຸນາປ່ຽນໄປແຖບ "+ ເພີ່ມພະນັກງານໃໝ່" ເພື່ອປ້ອນຂໍ້ມູນ ແລະ ສ້າງໄດ້ທັນທີ.'
                                : 'No employees in the Registry yet — switch to "+ Add New Employee" to create both records right here.'}
                            </div>
                          )}
                        </div>
                      )}

                    {/* Referenced Employee Master Summary */}
                    {drawerReferencedEmployee && (
                      <div className="p-3.5 rounded-lg border border-sky-200 dark:border-sky-800/60 bg-sky-50/60 dark:bg-sky-950/30 space-y-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                          <span className="font-semibold text-[#0B2447] dark:text-sky-200">
                            {isLo ? 'ອ້າງອີງທະບຽນພະນັກງານ:' : 'Linked to Employee Registry:'}
                          </span>
                          <span className="font-mono-tabular font-bold text-[#0755AD] dark:text-sky-400">
                            {drawerReferencedEmployee.employeeCode}
                          </span>
                          <span className="text-slate-400">·</span>
                          <span className="font-semibold text-slate-900 dark:text-white">
                            {formState.fullNameLo || drawerReferencedEmployee.fullNameLo}
                          </span>
                          <span className="text-slate-400">·</span>
                          <span className="font-mono-tabular text-slate-600 dark:text-slate-300">
                            {formatDepartmentCode(
                              formDepartmentId || drawerReferencedEmployee.departmentId
                            )}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-400">
                          {isAdminManager
                            ? isLo
                              ? 'ການແກ້ໄຂຊື່-ນາມສະກຸນ, ເບີໂທ ແລະ ພະແນກ ຈະຖືກອັບເດດເຊື່ອມໂຍງໄປທະບຽນພະນັກງານອັດຕະໂນມັດ.'
                              : 'Updates to full name, phone, and department automatically sync back to the Employee Registry.'
                            : isLo
                            ? 'ລະຫັດພະນັກງານ, ຊື່-ນາມສະກຸນ ແລະ ພະແນກ ຖືກຄວບຄຸມໂດຍຝ່າຍບຸກຄະລາກອນ.'
                            : 'Employee code, full name, and department are managed by HR.'}
                        </p>
                      </div>
                    )}

                    {/* Core Identity 2-Column Grid */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <Input
                        label={`${isLo ? 'ລະຫັດພະນັກງານ' : 'Employee Code'}${isAdminManager ? ' *' : ''}`}
                        value={formState.employeeCode || ''}
                        maxLength={32}
                        disabled={
                          !isAdminManager ||
                          Boolean(drawerReferencedEmployee) ||
                          (drawerMode === 'CREATE' && createSource === 'REGISTRY')
                        }
                        error={formErrors.employeeCode}
                        placeholder="LHSE-0001"
                        onChange={(e) =>
                          setFormState((s) => ({ ...s, employeeCode: e.target.value }))
                        }
                      />
                      <Select
                        label={`${isLo ? 'ພະແນກ / ໜ່ວຍງານ' : 'Department'}${isAdminManager ? ' *' : ''}`}
                        value={formDepartmentId}
                        disabled={
                          !isHrOrSuper || (drawerMode === 'CREATE' && createSource === 'REGISTRY')
                        }
                        onChange={(e) => setFormDepartmentId(e.target.value)}
                        options={departmentSelectOptions}
                      />
                      <Input
                        label={`${isLo ? 'ຊື່ ແລະ ນາມສະກຸນ (ພາສາລາວ)' : 'Full Name (Lao)'}${isAdminManager ? ' *' : ''}`}
                        value={formState.fullNameLo || ''}
                        maxLength={200}
                        disabled={
                          !isAdminManager || (drawerMode === 'CREATE' && createSource === 'REGISTRY')
                        }
                        error={formErrors.fullNameLo}
                        placeholder={isLo ? 'ເຊັ່ນ: ທ້າວ ສົມຊາຍ ພົມມະວົງ' : 'Lao full name'}
                        onChange={(e) =>
                          setFormState((s) => ({ ...s, fullNameLo: e.target.value }))
                        }
                      />
                      <Input
                        label={isLo ? 'ຊື່ ແລະ ນາມສະກຸນ (ພາສາອັງກິດ)' : 'Full Name (English)'}
                        value={formState.fullNameEn || ''}
                        maxLength={200}
                        disabled={
                          !isAdminManager || (drawerMode === 'CREATE' && createSource === 'REGISTRY')
                        }
                        error={formErrors.fullNameEn}
                        placeholder="Somchai Phommavong"
                        onChange={(e) =>
                          setFormState((s) => ({ ...s, fullNameEn: e.target.value }))
                        }
                      />
                    </div>
                    {!isAdminManager && !drawerReferencedEmployee && (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {isLo
                          ? 'ລະຫັດພະນັກງານ, ຊື່-ນາມສະກຸນ ແລະ ພະແນກ ຖືກຄວບຄຸມໂດຍຝ່າຍບຸກຄະລາກອນ. ທ່ານສາມາດອັບເດດຮູບ, ຂໍ້ມູນຕິດຕໍ່, ທີ່ຢູ່ ແລະ ຜູ້ຕິດຕໍ່ສຸກເສີນໄດ້.'
                          : 'Code, full name, and department are HR-governed. You may update your photo, contact details, address, and emergency contact.'}
                      </p>
                    )}
                  </section>

                  {/* 03. Basic Personal Details */}
                  <section
                    ref={(el) => {
                      editorSectionRefs.current.personal = el;
                    }}
                    data-section-id="personal"
                    className="space-y-4 border-t border-slate-200 dark:border-slate-800 pt-7 scroll-mt-5"
                  >
                    <h3 className="text-sm font-bold text-slate-950 dark:text-white">
                      <span className="font-mono-tabular text-[#0755AD] dark:text-sky-400 mr-1.5">
                        03.
                      </span>
                      {isLo ? 'ຂໍ້ມູນສ່ວນຕົວພື້ນຖານ' : 'Basic Personal Details'}
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <Input
                        label={isLo ? 'ຊື່ຫຼິ້ນ' : 'Nickname'}
                        value={formState.nickname || ''}
                        maxLength={80}
                        error={formErrors.nickname}
                        onChange={(e) => setFormState((s) => ({ ...s, nickname: e.target.value }))}
                      />
                      <Input
                        label={isLo ? 'ສັນຊາດ' : 'Nationality'}
                        value={formState.nationality || ''}
                        maxLength={80}
                        error={formErrors.nationality}
                        placeholder={isLo ? 'ເຊັ່ນ: ລາວ' : 'e.g. Lao'}
                        onChange={(e) =>
                          setFormState((s) => ({ ...s, nationality: e.target.value }))
                        }
                      />
                      <Select
                        label={isLo ? 'ສະຖານະພາບສົມລົດ' : 'Marital Status'}
                        value={formState.maritalStatus || ''}
                        error={formErrors.maritalStatus}
                        onChange={(e) =>
                          setFormState((s) => ({
                            ...s,
                            maritalStatus: e.target.value as MaritalStatus
                          }))
                        }
                        options={[
                          { value: '', label: isLo ? '— ເລືອກ —' : '— Select —' },
                          { value: 'SINGLE', label: isLo ? 'ໂສດ' : 'Single' },
                          { value: 'MARRIED', label: isLo ? 'ສົມລົດແລ້ວ' : 'Married' },
                          { value: 'DIVORCED', label: isLo ? 'ຢ່າຮ້າງ' : 'Divorced' },
                          { value: 'WIDOWED', label: isLo ? 'ໝ້າຍ' : 'Widowed' },
                          {
                            value: 'PREFER_NOT_TO_SAY',
                            label: isLo ? 'ບໍ່ປະສົງລະບຸ' : 'Prefer not to say'
                          }
                        ]}
                      />
                      <Select
                        label={isLo ? 'ກຸ່ມເລືອດ' : 'Blood Group'}
                        value={formState.bloodGroup || ''}
                        error={formErrors.bloodGroup}
                        onChange={(e) =>
                          setFormState((s) => ({ ...s, bloodGroup: e.target.value as BloodGroup }))
                        }
                        options={[
                          { value: '', label: isLo ? '— ເລືອກ —' : '— Select —' },
                          { value: 'A+', label: 'A+' },
                          { value: 'A-', label: 'A-' },
                          { value: 'B+', label: 'B+' },
                          { value: 'B-', label: 'B-' },
                          { value: 'AB+', label: 'AB+' },
                          { value: 'AB-', label: 'AB-' },
                          { value: 'O+', label: 'O+' },
                          { value: 'O-', label: 'O-' },
                          { value: 'UNKNOWN', label: isLo ? 'ບໍ່ຊາບ' : 'Unknown' }
                        ]}
                      />
                    </div>
                  </section>

                  {/* 04. Contact Details */}
                  <section
                    ref={(el) => {
                      editorSectionRefs.current.contact = el;
                    }}
                    data-section-id="contact"
                    className="space-y-4 border-t border-slate-200 dark:border-slate-800 pt-7 scroll-mt-5"
                  >
                    <h3 className="text-sm font-bold text-slate-950 dark:text-white">
                      <span className="font-mono-tabular text-[#0755AD] dark:text-sky-400 mr-1.5">
                        04.
                      </span>
                      {isLo ? 'ຂໍ້ມູນການຕິດຕໍ່' : 'Contact Details'}
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <Input
                        label={isLo ? 'ເບີໂທລະສັບຫຼັກ' : 'Primary Phone'}
                        value={formState.phone || ''}
                        maxLength={40}
                        error={formErrors.phone}
                        placeholder="+856 20 ..."
                        onChange={(e) => setFormState((s) => ({ ...s, phone: e.target.value }))}
                      />
                      <Input
                        label={isLo ? 'ເບີໂທສຳຮອງ' : 'Secondary Phone'}
                        value={formState.secondaryPhone || ''}
                        maxLength={40}
                        error={formErrors.secondaryPhone}
                        placeholder="+856 20 ..."
                        onChange={(e) =>
                          setFormState((s) => ({ ...s, secondaryPhone: e.target.value }))
                        }
                      />
                      <div className="md:col-span-2">
                        <Input
                          label={isLo ? 'ອີເມວສ່ວນຕົວ' : 'Personal Email'}
                          type="email"
                          value={formState.personalEmail || ''}
                          maxLength={200}
                          error={formErrors.personalEmail}
                          placeholder="name@example.com"
                          onChange={(e) =>
                            setFormState((s) => ({ ...s, personalEmail: e.target.value }))
                          }
                        />
                      </div>
                    </div>
                  </section>

                  {/* 05. Residential Address */}
                  <section
                    ref={(el) => {
                      editorSectionRefs.current.address = el;
                    }}
                    data-section-id="address"
                    className="space-y-4 border-t border-slate-200 dark:border-slate-800 pt-7 scroll-mt-5"
                  >
                    <h3 className="text-sm font-bold text-slate-950 dark:text-white">
                      <span className="font-mono-tabular text-[#0755AD] dark:text-sky-400 mr-1.5">
                        05.
                      </span>
                      {isLo ? 'ທີ່ຢູ່ປັດຈຸບັນ & ທີ່ຢູ່ຖາວອນ' : 'Residential Address'}
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <Input
                        label={isLo ? 'ບ້ານ' : 'Village'}
                        value={formState.currentVillage || ''}
                        maxLength={120}
                        error={formErrors.currentVillage}
                        onChange={(e) =>
                          setFormState((s) => ({ ...s, currentVillage: e.target.value }))
                        }
                      />
                      <Input
                        label={isLo ? 'ເມືອງ' : 'District'}
                        value={formState.currentDistrict || ''}
                        maxLength={120}
                        error={formErrors.currentDistrict}
                        onChange={(e) =>
                          setFormState((s) => ({ ...s, currentDistrict: e.target.value }))
                        }
                      />
                      <Input
                        label={isLo ? 'ແຂວງ / ນະຄອນຫຼວງ' : 'Province'}
                        value={formState.currentProvince || ''}
                        maxLength={120}
                        error={formErrors.currentProvince}
                        onChange={(e) =>
                          setFormState((s) => ({ ...s, currentProvince: e.target.value }))
                        }
                      />
                    </div>
                    <Input
                      label={isLo ? 'ທີ່ຢູ່ຖາວອນ / ລາຍລະອຽດເພີ່ມເຕີມ' : 'Permanent Address'}
                      value={formState.permanentAddress || ''}
                      maxLength={300}
                      error={formErrors.permanentAddress}
                      onChange={(e) =>
                        setFormState((s) => ({ ...s, permanentAddress: e.target.value }))
                      }
                    />
                  </section>

                  {/* 06. Emergency Contact, Preferred Language & Notes */}
                  <section
                    ref={(el) => {
                      editorSectionRefs.current.emergency = el;
                    }}
                    data-section-id="emergency"
                    className="space-y-4 border-t border-slate-200 dark:border-slate-800 pt-7 scroll-mt-5"
                  >
                    <h3 className="text-sm font-bold text-slate-950 dark:text-white">
                      <span className="font-mono-tabular text-[#0755AD] dark:text-sky-400 mr-1.5">
                        06.
                      </span>
                      {isLo
                        ? 'ຜູ້ຕິດຕໍ່ກໍລະນີສຸກເສີນ & ໝາຍເຫດສ່ວນຕົວ'
                        : 'Emergency Contact & Personal Notes'}
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <Input
                        label={isLo ? 'ຊື່ຜູ້ຕິດຕໍ່ສຸກເສີນ' : 'Emergency Contact Name'}
                        value={formState.emergencyContactName || ''}
                        maxLength={160}
                        error={formErrors.emergencyContactName}
                        onChange={(e) =>
                          setFormState((s) => ({ ...s, emergencyContactName: e.target.value }))
                        }
                      />
                      <Input
                        label={isLo ? 'ຄວາມສຳພັນ' : 'Relationship'}
                        value={formState.emergencyContactRelation || ''}
                        maxLength={80}
                        error={formErrors.emergencyContactRelation}
                        placeholder={isLo ? 'ເຊັ່ນ: ຄູ່ສົມລົດ, ພໍ່/ແມ່, ພີ່ນ້ອງ' : 'e.g. Spouse, Parent'}
                        onChange={(e) =>
                          setFormState((s) => ({ ...s, emergencyContactRelation: e.target.value }))
                        }
                      />
                      <Input
                        label={isLo ? 'ເບີໂທສຸກເສີນ' : 'Emergency Phone'}
                        value={formState.emergencyContactPhone || ''}
                        maxLength={40}
                        error={formErrors.emergencyContactPhone}
                        placeholder="+856 20 ..."
                        onChange={(e) =>
                          setFormState((s) => ({ ...s, emergencyContactPhone: e.target.value }))
                        }
                      />
                      <Input
                        label={isLo ? 'ທີ່ຢູ່ຜູ້ຕິດຕໍ່ສຸກເສີນ' : 'Emergency Address'}
                        value={formState.emergencyContactAddress || ''}
                        maxLength={240}
                        error={formErrors.emergencyContactAddress}
                        onChange={(e) =>
                          setFormState((s) => ({ ...s, emergencyContactAddress: e.target.value }))
                        }
                      />
                      <Select
                        label={isLo ? 'ພາສາທີ່ຕ້ອງການໃຊ້ງານ' : 'Preferred Language'}
                        value={formState.preferredLanguage || 'lo'}
                        onChange={(e) =>
                          setFormState((s) => ({
                            ...s,
                            preferredLanguage: e.target.value === 'en' ? 'en' : 'lo'
                          }))
                        }
                        options={[
                          { value: 'lo', label: 'ພາສາລາວ (Lao)' },
                          { value: 'en', label: 'English' }
                        ]}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label
                        htmlFor="personal-short-bio"
                        className="block text-xs font-semibold text-slate-800 dark:text-slate-100"
                      >
                        {isLo ? 'ແນະນຳຕົວ / ໝາຍເຫດສ່ວນຕົວ' : 'Short Bio / Notes'}
                      </label>
                      <textarea
                        id="personal-short-bio"
                        rows={3}
                        maxLength={500}
                        value={formState.shortBio || ''}
                        onChange={(e) => setFormState((s) => ({ ...s, shortBio: e.target.value }))}
                        className="w-full px-3 py-2 text-sm rounded-md bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-slate-950 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#2196D3]/30 focus:border-[#0755AD]"
                      />
                      {formErrors.shortBio && (
                        <p className="text-xs font-medium text-[#C52828] dark:text-rose-300">
                          {formErrors.shortBio}
                        </p>
                      )}
                    </div>
                  </section>
                </form>
              </div>
            </div>

            {/* Sticky Bottom Action Bar */}
            <footer className="shrink-0 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 sm:px-7 py-3.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  {saveError || totalFormErrors > 0 ? (
                    <button
                      type="button"
                      onClick={() => {
                        if (firstErrorSection) scrollToEditorSection(firstErrorSection);
                      }}
                      className="inline-flex items-center gap-2 text-left text-xs font-medium text-[#C52828] dark:text-rose-300 hover:underline cursor-pointer"
                    >
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span className="truncate">
                        {saveError || Object.values(formErrors)[0]}
                      </span>
                    </button>
                  ) : isFormDirty ? (
                    <span className="inline-flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-400">
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
                      <span>
                        {isLo
                          ? 'ມີການປ່ຽນແປງທີ່ຍັງບໍ່ທັນບັນທຶກ — ກົດບັນທຶກເພື່ອຢືນຢັນຂໍ້ມູນ'
                          : 'You have unsaved changes — click Save to confirm'}
                      </span>
                    </span>
                  ) : (
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      {isLo
                        ? 'ຂໍ້ມູນທີ່ບັນທຶກຈະອັບເດດເຂົ້າຟອມ A4 ແລະ ທະບຽນອັດຕະໂນມັດ'
                        : 'Saved updates reflect immediately on the A4 form and linked registry'}
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-end gap-2.5 shrink-0">
                  <Button
                    variant="outline"
                    type="button"
                    disabled={saving}
                    onClick={handleRequestCloseEditor}
                  >
                    {isLo ? 'ຍົກເລີກ' : 'Cancel'}
                  </Button>
                  <Button
                    variant="primary"
                    type="submit"
                    form="personal-profile-editor-form"
                    disabled={saving || photoProcessing}
                  >
                    {saving
                      ? isLo
                        ? 'ກຳລັງບັນທຶກ...'
                        : 'Saving...'
                      : drawerMode === 'CREATE'
                      ? isLo
                        ? 'ສ້າງຂໍ້ມູນສ່ວນຕົວ'
                        : 'Create Profile'
                      : isLo
                      ? 'ບັນທຶກການແກ້ໄຂ'
                      : 'Save Changes'}
                  </Button>
                </div>
              </div>
            </footer>
          </div>
        </div>
      )}

      {/* CONFIRM DISCARD UNSAVED CHANGES DIALOG (rendered after full-screen modal so it layers on top) */}
      <ConfirmationDialog
        open={confirmDiscardOpen}
        title={isLo ? 'ມີຂໍ້ມູນທີ່ຍັງບໍ່ທັນບັນທຶກ' : 'Unsaved Changes'}
        message={
          isLo
            ? 'ທ່ານໄດ້ແກ້ໄຂຂໍ້ມູນບາງສ່ວນແລ້ວແຕ່ຍັງບໍ່ທັນກົດບັນທຶກ. ຕ້ອງການປິດໜ້າຕ່າງ ແລະ ຍົກເລີກການປ່ຽນແປງນີ້ແທ້ບໍ່?'
            : 'You have unsaved changes in this form. Are you sure you want to close and discard your edits?'
        }
        confirmLabel={isLo ? 'ປິດໂດຍບໍ່ບັນທຶກ' : 'Discard & Close'}
        cancelLabel={isLo ? 'ແກ້ໄຂຕໍ່' : 'Keep Editing'}
        variant="danger"
        onConfirm={closeEditorImmediately}
        onCancel={() => !saving && setConfirmDiscardOpen(false)}
      />

      {/* CONFIRM DELETE (SOFT-DELETE / ARCHIVE) DIALOG */}
      <ConfirmationDialog
        open={Boolean(archiveTarget)}
        title={isLo ? 'ຢືນຢັນການລຶບຂໍ້ມູນສ່ວນຕົວ' : 'Confirm Delete Personal Profile'}
        message={
          archiveTarget
            ? isLo
              ? `ທ່ານຕ້ອງການລຶບຂໍ້ມູນສ່ວນຕົວຂອງ "${archiveTarget.fullNameLo}" (ລະຫັດ: ${archiveTarget.employeeCode}) ແທ້ບໍ່? ຕາມນະໂຍບາຍ LHSE ລະບົບຈະເກັບຖາວອນ (Archive) ໄວ້ຢ່າງປອດໄພ ແລະ ສາມາດກູ້ຄືນໄດ້.`
              : `Delete personal profile for "${archiveTarget.fullNameLo}" (${archiveTarget.employeeCode})? Per LHSE governance, the record will be safely archived and can be restored later.`
            : ''
        }
        confirmLabel={isLo ? 'ຢືນຢັນການລຶບ' : 'Confirm Delete'}
        cancelLabel={isLo ? 'ຍົກເລີກ' : 'Cancel'}
        variant="danger"
        onConfirm={handleConfirmArchive}
        onCancel={() => !saving && setArchiveTarget(null)}
      />
    </div>
  );
};

const EmployeeAvatar: React.FC<{
  photoDataUrl: string;
  name: string;
  size: 'sm' | 'md' | 'lg';
}> = ({ photoDataUrl, name, size }) => {
  const sizeClass =
    size === 'sm'
      ? 'w-10 h-10 text-xs rounded-lg'
      : size === 'md'
      ? 'w-16 h-16 text-base rounded-xl'
      : 'w-20 h-20 sm:w-24 sm:h-24 text-xl rounded-xl';

  if (photoDataUrl) {
    return (
      <img
        src={photoDataUrl}
        alt={name}
        className={`${sizeClass} object-cover border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 shrink-0`}
      />
    );
  }

  return (
    <div
      className={`${sizeClass} bg-[#0B2447] dark:bg-[#0755AD] text-white flex items-center justify-center font-bold shrink-0 border border-slate-200/40 dark:border-slate-700`}
    >
      {getInitials(name)}
    </div>
  );
};

const DetailRow: React.FC<{
  label: string;
  value: string;
  mono?: boolean;
  icon?: React.ReactNode;
}> = ({ label, value, mono = false, icon }) => (
  <div className="py-2.5 flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1">
    <dt className="text-xs font-medium text-slate-500 dark:text-slate-400 shrink-0">{label}</dt>
    <dd
      className={`text-sm font-medium text-slate-950 dark:text-slate-100 sm:text-right break-words inline-flex items-center gap-1.5 sm:justify-end ${
        mono ? 'font-mono-tabular' : ''
      }`}
    >
      {icon}
      <span>{value}</span>
    </dd>
  </div>
);

const MetricTile: React.FC<{ label: string; value: string; sub: string; tone?: CardGridTone }> = ({
  label,
  value,
  sub,
  tone = 'blue'
}) => {
  const palette = CARD_GRID_TONES[tone];
  return (
    <div className={`border rounded-xl p-4 shadow-[0_1px_2px_rgba(11,36,71,0.04)] ${palette.surface}`}>
      <div className="text-xs font-medium text-slate-600 dark:text-slate-300">{label}</div>
      <div className={`mt-1.5 text-2xl font-bold font-mono-tabular tracking-tight ${palette.valueText}`}>
        {value}
      </div>
      <div className="mt-1 text-xs text-slate-600 dark:text-slate-400 truncate">{sub}</div>
    </div>
  );
};

export default EmployeePersonalProfileModule;
