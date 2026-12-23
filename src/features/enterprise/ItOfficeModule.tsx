import React from 'react';
import {
  CheckCircle2,
  Download,
  HardDrive,
  Laptop,
  LifeBuoy,
  Monitor,
  Plus,
  Search,
  Server,
  ShieldCheck,
  Wrench
} from 'lucide-react';
import {
  Button,
  DataTable,
  Input,
  KpiCard,
  Modal,
  ModuleBanner,
  MultiSelectStatusFilter,
  Select,
  StatusBadge,
  Tabs,
  Textarea,
  type ColumnDef
} from '../../components/ui';
import { buildDynamicStatusOptions } from '../../utils/multiSelectStatusFilter';
import {
  executeBulkStatusUpdate,
  formatBulkStatusResultMessage
} from '../../utils/bulkStatusUpdate';
import { useToast } from '../../hooks/useToast';
import {
  exportRowsToCsv,
  formatDepartmentCode,
  formatVientianeDate,
  saveScopedDoc,
  updateScopedDoc,
  writeAuditLog
} from '../../services/firestoreService';
import { filterRecordsByDepartment } from '../../utils/departmentScope';
import type {
  EmployeeRecord,
  ItEquipmentRecord,
  ItEquipmentStatus,
  ItEquipmentType,
  ItMaintenanceLogRecord,
  ItMaintenanceStatus,
  ItMaintenanceTaskType,
  ItTicketCategory,
  ItTicketPriority,
  ItTicketRecord,
  ItTicketStatus,
  LanguageCode,
  OrganizationalUnit,
  UserProfile
} from '../../types/enterprise';

const TICKET_CATEGORY_LABELS: Record<ItTicketCategory, { lo: string; en: string }> = {
  HARDWARE: { lo: 'ຄອມພິວເຕີ & ຮາດແວ', en: 'Computer & Hardware' },
  SOFTWARE: { lo: 'ຊອບແວ & ໂປຣແກຣມ', en: 'Software & Apps' },
  NETWORK_WIFI: { lo: 'ເຄືອຂ່າຍ LAN / Wi-Fi', en: 'Network & Wi-Fi' },
  EMAIL_ACCOUNT: { lo: 'ອີເມວ & ບັນຊີຜູ້ໃຊ້', en: 'Email & Accounts' },
  PRINTER_SCANNER: { lo: 'ເຄື່ອງພິມ & ເຄື່ອງສະແກນ', en: 'Printer & Scanner' },
  BIOMETRIC_ZKTECO: { lo: 'ເຄື່ອງສະແກນລົງເວລາ (ZKTeco)', en: 'Biometric Terminal (ZKTeco)' },
  ACCESS_SECURITY: { lo: 'ສິດເຂົ້າເຖິງ & ຄວາມປອດໄພ', en: 'Access & Security' },
  OTHER: { lo: 'ວຽກໄອທີອື່ນໆ', en: 'Other IT Support' }
};

const TICKET_PRIORITY_LABELS: Record<ItTicketPriority, { lo: string; en: string; textClass: string }> = {
  LOW: { lo: 'ຕ່ຳ', en: 'Low', textClass: 'text-slate-600 dark:text-slate-400' },
  MEDIUM: { lo: 'ປານກາງ', en: 'Medium', textClass: 'text-[#0755AD] dark:text-sky-400' },
  HIGH: { lo: 'ສູງ', en: 'High', textClass: 'text-[#D97706] dark:text-amber-400' },
  CRITICAL: { lo: 'ດ່ວນທີ່ສຸດ', en: 'Critical', textClass: 'text-[#D64545] dark:text-rose-400' }
};

const TICKET_STATUS_LABELS: Record<ItTicketStatus, { lo: string; en: string }> = {
  OPEN: { lo: 'ເປີດໃບແຈ້ງ', en: 'Open' },
  IN_PROGRESS: { lo: 'ກຳລັງດຳເນີນການ', en: 'In Progress' },
  WAITING_PARTS: { lo: 'ລໍຖ້າອາໄຫຼ່/ອຸປະກອນ', en: 'Waiting Parts' },
  RESOLVED: { lo: 'ແກ້ໄຂສຳເລັດ', en: 'Resolved' },
  CLOSED: { lo: 'ປິດງານແລ້ວ', en: 'Closed' }
};

const EQUIPMENT_TYPE_LABELS: Record<ItEquipmentType, { lo: string; en: string }> = {
  DESKTOP: { lo: 'ຄອມພິວເຕີຕັ້ງໂຕະ', en: 'Desktop PC' },
  LAPTOP: { lo: 'ຄອມພິວເຕີໂນດບຸກ', en: 'Laptop' },
  PRINTER: { lo: 'ເຄື່ອງພິມ / ຖ່າຍເອກະສານ', en: 'Printer / Copier' },
  ROUTER_SWITCH: { lo: 'Router / Switch', en: 'Router / Switch' },
  WIFI_AP: { lo: 'ຈຸດກະຈາຍ Wi-Fi (AP)', en: 'Wi-Fi Access Point' },
  SERVER_NAS: { lo: 'Server / NAS Backup', en: 'Server / NAS' },
  PROJECTOR: { lo: 'ໂປຣເຈັກເຕີ / ຈໍຫ້ອງປະຊຸມ', en: 'Projector / Display' },
  UPS: { lo: 'ເຄື່ອງສຳຮອງໄຟ (UPS)', en: 'UPS Backup Power' },
  SOFTWARE_LICENSE: { lo: 'ລິຂະສິດຊອບແວ', en: 'Software License' },
  BIOMETRIC_TERMINAL: { lo: 'ເຄື່ອງສະແກນລົງເວລາ', en: 'Biometric Terminal' }
};

const EQUIPMENT_STATUS_LABELS: Record<ItEquipmentStatus, { lo: string; en: string }> = {
  OPERATIONAL: { lo: 'ພ້ອມໃຊ້ງານ', en: 'Operational' },
  ASSIGNED: { lo: 'ມອບໝາຍໃຊ້ງານແລ້ວ', en: 'Assigned' },
  IN_REPAIR: { lo: 'ກຳລັງສ້ອມແປງ', en: 'In Repair' },
  SPARE: { lo: 'ສຳຮອງໃນສາງໄອທີ', en: 'Spare Stock' },
  RETIRED: { lo: 'ປົດລະວາງແລ້ວ', en: 'Retired' }
};

const MAINTENANCE_TYPE_LABELS: Record<ItMaintenanceTaskType, { lo: string; en: string }> = {
  NETWORK_CHECK: { lo: 'ກວດສອບລະບົບເຄືອຂ່າຍ & Wi-Fi', en: 'Network & Wi-Fi Check' },
  SERVER_BACKUP: { lo: 'ສຳຮອງຂໍ້ມູນ Server / NAS', en: 'Server & NAS Backup' },
  ANTIVIRUS_PATCH: { lo: 'ອັບເດດຄວາມປອດໄພ & Antivirus', en: 'Security Patch & Antivirus' },
  PRINTER_SERVICE: { lo: 'ບຳລຸງຮັກສາເຄື່ອງພິມ & ນ້ຳໝຶກ', en: 'Printer & Toner Service' },
  CCTV_ACCESS: { lo: 'ກວດສອບກ້ອງວົງຈອນປິດ & ປະຕູ', en: 'CCTV & Door Access' },
  ZKTECO_SYNC_CHECK: { lo: 'ກວດສອບເຄື່ອງສະແກນ ZKTeco', en: 'ZKTeco Terminal Sync' },
  PREVENTIVE_CLEANING: { lo: 'ບຳລຸງຮັກສາເຄື່ອງຄອມພິວເຕີ', en: 'Workstation Maintenance' }
};

const MAINTENANCE_STATUS_LABELS: Record<ItMaintenanceStatus, { lo: string; en: string }> = {
  SCHEDULED: { lo: 'ກຳນົດແຜນໄວ້', en: 'Scheduled' },
  IN_PROGRESS: { lo: 'ກຳລັງປະຕິບັດ', en: 'In Progress' },
  COMPLETED: { lo: 'ສຳເລັດແລ້ວ', en: 'Completed' },
  ISSUE_FOUND: { lo: 'ພົບບັນຫາຕ້ອງແກ້ໄຂ', en: 'Issue Found' }
};

export interface ItOfficeModuleProps {
  profile: UserProfile;
  lang: LanguageCode;
  selectedDepartment?: string;
  units: OrganizationalUnit[];
  employees: EmployeeRecord[];
  itTickets: ItTicketRecord[];
  itEquipment: ItEquipmentRecord[];
  itMaintenanceLogs: ItMaintenanceLogRecord[];
}

export const ItOfficeModule: React.FC<ItOfficeModuleProps> = ({
  profile,
  lang,
  selectedDepartment = 'ALL',
  units,
  employees,
  itTickets,
  itEquipment,
  itMaintenanceLogs
}) => {
  const isLo = lang === 'lo';
  const { pushToast } = useToast();

  const isAuditor = profile.roleTemplate === 'AUDITOR';
  const canSubmitTicket = !isAuditor && profile.departmentId !== 'UNASSIGNED';
  const canManageIt =
    !isAuditor &&
    ['SUPER_ADMIN', 'DEPARTMENT_ADMIN', 'ASSET_ADMIN', 'HR_ADMIN', 'FLEET_ADMIN'].includes(
      profile.roleTemplate
    );

  const [activeTab, setActiveTab] = React.useState<'tickets' | 'equipment' | 'maintenance'>('tickets');

  // Filters
  const [ticketSearch, setTicketSearch] = React.useState('');
  const [ticketStatusFilter, setTicketStatusFilter] = React.useState<ItTicketStatus[]>([]);
  const [ticketPriorityFilter, setTicketPriorityFilter] = React.useState<'ALL' | ItTicketPriority>('ALL');

  const [eqSearch, setEqSearch] = React.useState('');
  const [eqTypeFilter, setEqTypeFilter] = React.useState<'ALL' | ItEquipmentType>('ALL');
  const [eqStatusFilter, setEqStatusFilter] = React.useState<ItEquipmentStatus[]>([]);

  const [maintSearch, setMaintSearch] = React.useState('');
  const [maintStatusFilter, setMaintStatusFilter] = React.useState<ItMaintenanceStatus[]>([]);

  // Modals
  const [ticketModalOpen, setTicketModalOpen] = React.useState(false);
  const [resolveTicketTarget, setResolveTicketTarget] = React.useState<ItTicketRecord | null>(null);
  const [resolutionInput, setResolutionInput] = React.useState('');
  const [equipmentModalOpen, setEquipmentModalOpen] = React.useState(false);
  const [editingEquipment, setEditingEquipment] = React.useState<ItEquipmentRecord | null>(null);
  const [maintModalOpen, setMaintModalOpen] = React.useState(false);
  const [saving, setSaving] = React.useState(false);

  // Ticket Form State
  const [tkTitle, setTkTitle] = React.useState('');
  const [tkCategory, setTkCategory] = React.useState<ItTicketCategory>('HARDWARE');
  const [tkPriority, setTkPriority] = React.useState<ItTicketPriority>('MEDIUM');
  const [tkDeptId, setTkDeptId] = React.useState(profile.departmentId || 'DEPT-ADM');
  const [tkRequesterEmpId, setTkRequesterEmpId] = React.useState('');
  const [tkRoom, setTkRoom] = React.useState('');
  const [tkDeviceTag, setTkDeviceTag] = React.useState('');
  const [tkDescription, setTkDescription] = React.useState('');

  // Equipment Form State
  const [eqAssetTag, setEqAssetTag] = React.useState('');
  const [eqName, setEqName] = React.useState('');
  const [eqType, setEqType] = React.useState<ItEquipmentType>('LAPTOP');
  const [eqBrandModel, setEqBrandModel] = React.useState('');
  const [eqSerial, setEqSerial] = React.useState('');
  const [eqIp, setEqIp] = React.useState('');
  const [eqRoom, setEqRoom] = React.useState('');
  const [eqDeptId, setEqDeptId] = React.useState(profile.departmentId || 'DEPT-ADM');
  const [eqAssignedEmpId, setEqAssignedEmpId] = React.useState('');
  const [eqWarranty, setEqWarranty] = React.useState('');
  const [eqSeats, setEqSeats] = React.useState('');
  const [eqStatus, setEqStatus] = React.useState<ItEquipmentStatus>('OPERATIONAL');
  const [eqNotes, setEqNotes] = React.useState('');

  // Maintenance Form State
  const [mtTitle, setMtTitle] = React.useState('');
  const [mtType, setMtType] = React.useState<ItMaintenanceTaskType>('NETWORK_CHECK');
  const [mtTargetSystem, setMtTargetSystem] = React.useState('');
  const [mtDeptId, setMtDeptId] = React.useState(profile.departmentId || 'DEPT-ADM');
  const [mtScheduledDate, setMtScheduledDate] = React.useState(() => new Date().toISOString().slice(0, 10));
  const [mtPerformedBy, setMtPerformedBy] = React.useState(profile.displayName || '');
  const [mtDowntime, setMtDowntime] = React.useState('0');
  const [mtStatus, setMtStatus] = React.useState<ItMaintenanceStatus>('SCHEDULED');
  const [mtFindings, setMtFindings] = React.useState('');

  const scopedTickets = React.useMemo(
    () => filterRecordsByDepartment(itTickets, selectedDepartment),
    [itTickets, selectedDepartment]
  );
  const scopedEquipment = React.useMemo(
    () => filterRecordsByDepartment(itEquipment, selectedDepartment),
    [itEquipment, selectedDepartment]
  );
  const scopedMaintenance = React.useMemo(
    () => filterRecordsByDepartment(itMaintenanceLogs, selectedDepartment),
    [itMaintenanceLogs, selectedDepartment]
  );
  const activeEmployees = React.useMemo(
    () =>
      employees.filter(
        (e) => e.status === 'ACTIVE' && e.employmentStatus !== 'TERMINATED' && e.employmentStatus !== 'RESIGNED'
      ),
    [employees]
  );

  // KPI metrics
  const openTicketsCount = scopedTickets.filter((t) =>
    ['OPEN', 'IN_PROGRESS', 'WAITING_PARTS'].includes(t.status)
  ).length;
  const urgentTicketsCount = scopedTickets.filter(
    (t) => ['OPEN', 'IN_PROGRESS'].includes(t.status) && ['HIGH', 'CRITICAL'].includes(t.priority)
  ).length;
  const resolvedTicketsCount = scopedTickets.filter((t) =>
    ['RESOLVED', 'CLOSED'].includes(t.status)
  ).length;
  const resolutionRatePct =
    scopedTickets.length > 0 ? Math.round((resolvedTicketsCount / scopedTickets.length) * 100) : 0;
  const healthyEquipmentCount = scopedEquipment.filter((e) =>
    ['OPERATIONAL', 'ASSIGNED', 'SPARE'].includes(e.status)
  ).length;
  const completedMaintCount = scopedMaintenance.filter((m) => m.status === 'COMPLETED').length;

  const ticketStatusOptions = React.useMemo(
    () =>
      buildDynamicStatusOptions(scopedTickets, {
        getStatus: (t) => t.status,
        knownStatuses: (Object.keys(TICKET_STATUS_LABELS) as ItTicketStatus[]).map((st) => ({
          value: st,
          label: isLo ? TICKET_STATUS_LABELS[st].lo : TICKET_STATUS_LABELS[st].en
        })),
        includeZeroCountKnown: true,
        selectedValues: ticketStatusFilter
      }),
    [scopedTickets, isLo, ticketStatusFilter]
  );

  const equipmentStatusOptions = React.useMemo(
    () =>
      buildDynamicStatusOptions(scopedEquipment, {
        getStatus: (e) => e.status,
        knownStatuses: (Object.keys(EQUIPMENT_STATUS_LABELS) as ItEquipmentStatus[]).map((st) => ({
          value: st,
          label: isLo ? EQUIPMENT_STATUS_LABELS[st].lo : EQUIPMENT_STATUS_LABELS[st].en
        })),
        includeZeroCountKnown: true,
        selectedValues: eqStatusFilter
      }),
    [scopedEquipment, isLo, eqStatusFilter]
  );

  const maintenanceStatusOptions = React.useMemo(
    () =>
      buildDynamicStatusOptions(scopedMaintenance, {
        getStatus: (m) => m.status,
        knownStatuses: (Object.keys(MAINTENANCE_STATUS_LABELS) as ItMaintenanceStatus[]).map((st) => ({
          value: st,
          label: isLo ? MAINTENANCE_STATUS_LABELS[st].lo : MAINTENANCE_STATUS_LABELS[st].en
        })),
        includeZeroCountKnown: true,
        selectedValues: maintStatusFilter
      }),
    [scopedMaintenance, isLo, maintStatusFilter]
  );

  // Filtered lists
  const filteredTickets = React.useMemo(() => {
    const q = ticketSearch.trim().toLowerCase();
    return scopedTickets
      .filter((t) => {
        if (ticketStatusFilter.length > 0 && !ticketStatusFilter.includes(t.status)) return false;
        if (ticketPriorityFilter !== 'ALL' && t.priority !== ticketPriorityFilter) return false;
        if (!q) return true;
        return (
          t.ticketCode.toLowerCase().includes(q) ||
          t.title.toLowerCase().includes(q) ||
          t.requesterName.toLowerCase().includes(q) ||
          (t.deviceTag || '').toLowerCase().includes(q) ||
          (t.locationRoom || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  }, [scopedTickets, ticketSearch, ticketStatusFilter, ticketPriorityFilter]);

  const filteredEquipment = React.useMemo(() => {
    const q = eqSearch.trim().toLowerCase();
    return scopedEquipment
      .filter((e) => {
        if (eqTypeFilter !== 'ALL' && e.deviceType !== eqTypeFilter) return false;
        if (eqStatusFilter.length > 0 && !eqStatusFilter.includes(e.status)) return false;
        if (!q) return true;
        return (
          e.assetTag.toLowerCase().includes(q) ||
          e.deviceName.toLowerCase().includes(q) ||
          e.brandModel.toLowerCase().includes(q) ||
          (e.serialNumber || '').toLowerCase().includes(q) ||
          (e.ipAddress || '').toLowerCase().includes(q) ||
          (e.assignedEmployeeName || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.assetTag.localeCompare(b.assetTag));
  }, [scopedEquipment, eqSearch, eqTypeFilter, eqStatusFilter]);

  const filteredMaintenance = React.useMemo(() => {
    const q = maintSearch.trim().toLowerCase();
    return scopedMaintenance
      .filter((m) => {
        if (maintStatusFilter.length > 0 && !maintStatusFilter.includes(m.status)) return false;
        if (!q) return true;
        return (
          m.taskCode.toLowerCase().includes(q) ||
          m.title.toLowerCase().includes(q) ||
          m.targetSystem.toLowerCase().includes(q) ||
          m.performedByName.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (b.scheduledDate || '').localeCompare(a.scheduledDate || ''));
  }, [scopedMaintenance, maintSearch, maintStatusFilter]);

  const openNewTicketModal = () => {
    setTkTitle('');
    setTkCategory('HARDWARE');
    setTkPriority('MEDIUM');
    setTkDeptId(profile.departmentId && profile.departmentId !== 'UNASSIGNED' ? profile.departmentId : units[0]?.departmentId || 'DEPT-ADM');
    setTkRequesterEmpId('');
    setTkRoom('');
    setTkDeviceTag('');
    setTkDescription('');
    setTicketModalOpen(true);
  };

  const handleSaveTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tkTitle.trim() || !tkDescription.trim()) {
      pushToast('error', isLo ? 'ກະລຸນາປ້ອນຫົວຂໍ້ ແລະ ລາຍລະອຽດບັນຫາໄອທີ' : 'Please enter ticket title and description');
      return;
    }
    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      const id = `itk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const code = `IT-${nowIso.slice(2, 7).replace('-', '')}-${String(itTickets.length + 1).padStart(3, '0')}`;
      const matchedEmp = activeEmployees.find((emp) => emp.id === tkRequesterEmpId);
      const requesterName = matchedEmp
        ? isLo
          ? matchedEmp.fullNameLo
          : matchedEmp.fullNameEn || matchedEmp.fullNameLo
        : profile.displayName || profile.email;
      const effectiveDept = canManageIt ? tkDeptId || profile.departmentId : profile.departmentId;

      const payload: ItTicketRecord = {
        id,
        organizationId: 'LHSE',
        departmentId: effectiveDept,
        ticketCode: code,
        title: tkTitle.trim().slice(0, 160),
        category: tkCategory,
        priority: tkPriority,
        requesterName: requesterName.slice(0, 120),
        ...(matchedEmp ? { requesterEmployeeId: matchedEmp.id } : {}),
        ...(tkRoom.trim() ? { locationRoom: tkRoom.trim().slice(0, 80) } : {}),
        ...(tkDeviceTag.trim() ? { deviceTag: tkDeviceTag.trim().slice(0, 60) } : {}),
        description: tkDescription.trim().slice(0, 1000),
        status: 'OPEN',
        createdAt: nowIso,
        createdBy: profile.uid,
        version: 1
      };

      await saveScopedDoc('it_tickets', id, payload as unknown as Record<string, unknown>);
      await writeAuditLog(profile, 'IT_TICKET_CREATED', 'IT_TICKET', id, 'SUCCESS', `${code}: ${payload.title}`);
      pushToast('success', isLo ? `ສ້າງໃບແຈ້ງບັນຫາໄອທີ ${code} ສຳເລັດ` : `IT Ticket ${code} submitted`);
      setTicketModalOpen(false);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : isLo ? 'ບໍ່ສາມາດບັນທຶກໄດ້' : 'Failed to save ticket');
    } finally {
      setSaving(false);
    }
  };

  const handleTransitionTicket = async (ticket: ItTicketRecord, nextStatus: ItTicketStatus, notes?: string) => {
    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      const patch: Record<string, unknown> = {
        status: nextStatus,
        updatedAt: nowIso,
        version: (ticket.version || 1) + 1
      };
      if (nextStatus === 'IN_PROGRESS' && !ticket.assignedToUid) {
        patch.assignedToUid = profile.uid;
        patch.assignedToName = (profile.displayName || profile.email).slice(0, 120);
      }
      if (nextStatus === 'RESOLVED' || nextStatus === 'CLOSED') {
        patch.resolvedAt = ticket.resolvedAt || nowIso;
        if (notes && notes.trim()) {
          patch.resolutionNotes = notes.trim().slice(0, 1000);
        }
      }
      await updateScopedDoc('it_tickets', ticket.id, patch);
      await writeAuditLog(profile, `IT_TICKET_${nextStatus}`, 'IT_TICKET', ticket.id, 'SUCCESS', ticket.ticketCode);
      pushToast(
        'success',
        isLo
          ? `ອັບເດດສະຖານະ ${ticket.ticketCode} ເປັນ "${TICKET_STATUS_LABELS[nextStatus].lo}"`
          : `Updated ${ticket.ticketCode} to ${TICKET_STATUS_LABELS[nextStatus].en}`
      );
      setResolveTicketTarget(null);
      setResolutionInput('');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : isLo ? 'ບໍ່ສາມາດອັບເດດໄດ້' : 'Update failed');
    } finally {
      setSaving(false);
    }
  };

  const openEquipmentModal = (existing?: ItEquipmentRecord) => {
    if (existing) {
      setEditingEquipment(existing);
      setEqAssetTag(existing.assetTag);
      setEqName(existing.deviceName);
      setEqType(existing.deviceType);
      setEqBrandModel(existing.brandModel);
      setEqSerial(existing.serialNumber || '');
      setEqIp(existing.ipAddress || '');
      setEqRoom(existing.locationRoom || '');
      setEqDeptId(existing.departmentId);
      setEqAssignedEmpId(existing.assignedEmployeeId || '');
      setEqWarranty(existing.warrantyExpiryDate || '');
      setEqSeats(existing.licenseSeats ? String(existing.licenseSeats) : '');
      setEqStatus(existing.status);
      setEqNotes(existing.notes || '');
    } else {
      setEditingEquipment(null);
      setEqAssetTag(`IT-EQ-${String(itEquipment.length + 1).padStart(3, '0')}`);
      setEqName('');
      setEqType('LAPTOP');
      setEqBrandModel('');
      setEqSerial('');
      setEqIp('');
      setEqRoom('');
      setEqDeptId(profile.departmentId && profile.departmentId !== 'UNASSIGNED' ? profile.departmentId : units[0]?.departmentId || 'DEPT-ADM');
      setEqAssignedEmpId('');
      setEqWarranty('');
      setEqSeats('');
      setEqStatus('OPERATIONAL');
      setEqNotes('');
    }
    setEquipmentModalOpen(true);
  };

  const handleSaveEquipment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!eqAssetTag.trim() || !eqName.trim() || !eqBrandModel.trim()) {
      pushToast('error', isLo ? 'ກະລຸນາປ້ອນລະຫັດອຸປະກອນ, ຊື່ ແລະ ຍີ່ຫໍ້/ລຸ້ນ' : 'Please enter asset tag, device name, and brand/model');
      return;
    }
    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      const matchedEmp = activeEmployees.find((emp) => emp.id === eqAssignedEmpId);
      const parsedSeats = eqSeats.trim() ? Math.max(0, Math.min(10000, Number(eqSeats) || 0)) : undefined;

      if (editingEquipment) {
        const patch: Record<string, unknown> = {
          assetTag: eqAssetTag.trim().slice(0, 48),
          deviceName: eqName.trim().slice(0, 140),
          deviceType: eqType,
          brandModel: eqBrandModel.trim().slice(0, 120),
          serialNumber: eqSerial.trim().slice(0, 80),
          ipAddress: eqIp.trim().slice(0, 48),
          locationRoom: eqRoom.trim().slice(0, 80),
          assignedEmployeeId: matchedEmp ? matchedEmp.id : '',
          assignedEmployeeName: matchedEmp ? (matchedEmp.fullNameLo || matchedEmp.fullNameEn || '').slice(0, 120) : '',
          warrantyExpiryDate: eqWarranty.trim().slice(0, 32),
          status: eqStatus,
          notes: eqNotes.trim().slice(0, 500),
          updatedAt: nowIso,
          version: (editingEquipment.version || 1) + 1
        };
        if (parsedSeats !== undefined) {
          patch.licenseSeats = parsedSeats;
        }
        await updateScopedDoc('it_equipment', editingEquipment.id, patch);
        await writeAuditLog(profile, 'IT_EQUIPMENT_UPDATED', 'IT_EQUIPMENT', editingEquipment.id, 'SUCCESS', eqAssetTag.trim());
        pushToast('success', isLo ? `ອັບເດດອຸປະກອນ ${eqAssetTag.trim()} ສຳເລັດ` : `Updated ${eqAssetTag.trim()}`);
      } else {
        const id = `iteq-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const payload: ItEquipmentRecord = {
          id,
          organizationId: 'LHSE',
          departmentId: eqDeptId || profile.departmentId,
          assetTag: eqAssetTag.trim().slice(0, 48),
          deviceName: eqName.trim().slice(0, 140),
          deviceType: eqType,
          brandModel: eqBrandModel.trim().slice(0, 120),
          ...(eqSerial.trim() ? { serialNumber: eqSerial.trim().slice(0, 80) } : {}),
          ...(eqIp.trim() ? { ipAddress: eqIp.trim().slice(0, 48) } : {}),
          ...(eqRoom.trim() ? { locationRoom: eqRoom.trim().slice(0, 80) } : {}),
          ...(matchedEmp
            ? {
                assignedEmployeeId: matchedEmp.id,
                assignedEmployeeName: (matchedEmp.fullNameLo || matchedEmp.fullNameEn || '').slice(0, 120)
              }
            : {}),
          ...(eqWarranty.trim() ? { warrantyExpiryDate: eqWarranty.trim().slice(0, 32) } : {}),
          ...(parsedSeats !== undefined ? { licenseSeats: parsedSeats } : {}),
          status: eqStatus,
          ...(eqNotes.trim() ? { notes: eqNotes.trim().slice(0, 500) } : {}),
          createdAt: nowIso,
          createdBy: profile.uid,
          version: 1
        };
        await saveScopedDoc('it_equipment', id, payload as unknown as Record<string, unknown>);
        await writeAuditLog(profile, 'IT_EQUIPMENT_CREATED', 'IT_EQUIPMENT', id, 'SUCCESS', payload.assetTag);
        pushToast('success', isLo ? `ບັນທຶກອຸປະກອນໄອທີ ${payload.assetTag} ສຳເລັດ` : `Registered ${payload.assetTag}`);
      }
      setEquipmentModalOpen(false);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : isLo ? 'ບໍ່ສາມາດບັນທຶກອຸປະກອນໄດ້' : 'Failed to save equipment');
    } finally {
      setSaving(false);
    }
  };

  const openNewMaintenanceModal = () => {
    setMtTitle('');
    setMtType('NETWORK_CHECK');
    setMtTargetSystem('');
    setMtDeptId(profile.departmentId && profile.departmentId !== 'UNASSIGNED' ? profile.departmentId : units[0]?.departmentId || 'DEPT-ADM');
    setMtScheduledDate(new Date().toISOString().slice(0, 10));
    setMtPerformedBy(profile.displayName || profile.email);
    setMtDowntime('0');
    setMtStatus('SCHEDULED');
    setMtFindings('');
    setMaintModalOpen(true);
  };

  const handleSaveMaintenance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mtTitle.trim() || !mtTargetSystem.trim()) {
      pushToast('error', isLo ? 'ກະລຸນາປ້ອນຊື່ວຽກ ແລະ ລະບົບ/ອຸປະກອນເປົ້າໝາຍ' : 'Please enter task title and target system');
      return;
    }
    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      const id = `itmt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const taskCode = `MT-${nowIso.slice(2, 7).replace('-', '')}-${String(itMaintenanceLogs.length + 1).padStart(3, '0')}`;
      const payload: ItMaintenanceLogRecord = {
        id,
        organizationId: 'LHSE',
        departmentId: mtDeptId || profile.departmentId,
        taskCode,
        title: mtTitle.trim().slice(0, 160),
        taskType: mtType,
        targetSystem: mtTargetSystem.trim().slice(0, 120),
        scheduledDate: mtScheduledDate || nowIso.slice(0, 10),
        ...(mtStatus === 'COMPLETED' ? { completedDate: nowIso.slice(0, 10) } : {}),
        performedByName: (mtPerformedBy.trim() || profile.displayName || profile.email).slice(0, 120),
        downtimeMinutes: Math.max(0, Math.min(10080, Number(mtDowntime) || 0)),
        status: mtStatus,
        ...(mtFindings.trim() ? { findings: mtFindings.trim().slice(0, 1000) } : {}),
        createdAt: nowIso,
        createdBy: profile.uid,
        version: 1
      };
      await saveScopedDoc('it_maintenance_logs', id, payload as unknown as Record<string, unknown>);
      await writeAuditLog(profile, 'IT_MAINTENANCE_CREATED', 'IT_MAINTENANCE', id, 'SUCCESS', taskCode);
      pushToast('success', isLo ? `ບັນທຶກແຜນບຳລຸງຮັກສາ ${taskCode} ສຳເລັດ` : `Maintenance task ${taskCode} saved`);
      setMaintModalOpen(false);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : isLo ? 'ບໍ່ສາມາດບັນທຶກໄດ້' : 'Failed to save maintenance log');
    } finally {
      setSaving(false);
    }
  };

  const handleCompleteMaintenance = async (log: ItMaintenanceLogRecord, nextStatus: ItMaintenanceStatus) => {
    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      await updateScopedDoc('it_maintenance_logs', log.id, {
        status: nextStatus,
        ...(nextStatus === 'COMPLETED' ? { completedDate: nowIso.slice(0, 10) } : {}),
        updatedAt: nowIso,
        version: (log.version || 1) + 1
      });
      await writeAuditLog(profile, `IT_MAINTENANCE_${nextStatus}`, 'IT_MAINTENANCE', log.id, 'SUCCESS', log.taskCode);
      pushToast('success', isLo ? `ອັບເດດ ${log.taskCode} ສຳເລັດ` : `Updated ${log.taskCode}`);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : isLo ? 'ບໍ່ສາມາດອັບເດດໄດ້' : 'Update failed');
    } finally {
      setSaving(false);
    }
  };

  const handleBulkTicketStatus = async (selected: ItTicketRecord[], nextStatusRaw: string) => {
    const nextStatus = nextStatusRaw as ItTicketStatus;
    const nowIso = new Date().toISOString();
    const result = await executeBulkStatusUpdate({
      records: selected,
      targetStatus: nextStatus,
      getId: (r) => r.id,
      getCurrentStatus: (r) => r.status,
      updateRecord: async (ticket) => {
        const patch: Record<string, unknown> = {
          status: nextStatus,
          updatedAt: nowIso,
          version: (ticket.version || 1) + 1
        };
        if (nextStatus === 'IN_PROGRESS' && !ticket.assignedToUid) {
          patch.assignedToUid = profile.uid;
          patch.assignedToName = (profile.displayName || profile.email).slice(0, 120);
        }
        if (nextStatus === 'RESOLVED' || nextStatus === 'CLOSED') {
          patch.resolvedAt = ticket.resolvedAt || nowIso;
        }
        await updateScopedDoc('it_tickets', ticket.id, patch);
      }
    });
    if (result.updatedIds.length > 0) {
      await writeAuditLog(
        profile,
        `IT_TICKET_BULK_${nextStatus}`,
        'IT_TICKET',
        result.updatedIds.slice(0, 8).join(','),
        'SUCCESS',
        `Bulk updated ${result.updatedIds.length} IT tickets to ${nextStatus}`
      );
    }
    const label = isLo ? TICKET_STATUS_LABELS[nextStatus]?.lo : TICKET_STATUS_LABELS[nextStatus]?.en;
    const feedback = formatBulkStatusResultMessage(result, label || nextStatus, lang);
    pushToast(feedback.tone, feedback.message);
  };

  const handleBulkEquipmentStatus = async (selected: ItEquipmentRecord[], nextStatusRaw: string) => {
    const nextStatus = nextStatusRaw as ItEquipmentStatus;
    const nowIso = new Date().toISOString();
    const result = await executeBulkStatusUpdate({
      records: selected,
      targetStatus: nextStatus,
      getId: (r) => r.id,
      getCurrentStatus: (r) => r.status,
      updateRecord: async (eq) => {
        await updateScopedDoc('it_equipment', eq.id, {
          status: nextStatus,
          updatedAt: nowIso,
          version: (eq.version || 1) + 1
        });
      }
    });
    if (result.updatedIds.length > 0) {
      await writeAuditLog(
        profile,
        `IT_EQUIPMENT_BULK_${nextStatus}`,
        'IT_EQUIPMENT',
        result.updatedIds.slice(0, 8).join(','),
        'SUCCESS',
        `Bulk updated ${result.updatedIds.length} IT equipment items to ${nextStatus}`
      );
    }
    const label = isLo ? EQUIPMENT_STATUS_LABELS[nextStatus]?.lo : EQUIPMENT_STATUS_LABELS[nextStatus]?.en;
    const feedback = formatBulkStatusResultMessage(result, label || nextStatus, lang);
    pushToast(feedback.tone, feedback.message);
  };

  const handleBulkMaintenanceStatus = async (selected: ItMaintenanceLogRecord[], nextStatusRaw: string) => {
    const nextStatus = nextStatusRaw as ItMaintenanceStatus;
    const nowIso = new Date().toISOString();
    const result = await executeBulkStatusUpdate({
      records: selected,
      targetStatus: nextStatus,
      getId: (r) => r.id,
      getCurrentStatus: (r) => r.status,
      updateRecord: async (log) => {
        await updateScopedDoc('it_maintenance_logs', log.id, {
          status: nextStatus,
          ...(nextStatus === 'COMPLETED' ? { completedDate: log.completedDate || nowIso.slice(0, 10) } : {}),
          updatedAt: nowIso,
          version: (log.version || 1) + 1
        });
      }
    });
    if (result.updatedIds.length > 0) {
      await writeAuditLog(
        profile,
        `IT_MAINTENANCE_BULK_${nextStatus}`,
        'IT_MAINTENANCE',
        result.updatedIds.slice(0, 8).join(','),
        'SUCCESS',
        `Bulk updated ${result.updatedIds.length} IT maintenance logs to ${nextStatus}`
      );
    }
    const label = isLo ? MAINTENANCE_STATUS_LABELS[nextStatus]?.lo : MAINTENANCE_STATUS_LABELS[nextStatus]?.en;
    const feedback = formatBulkStatusResultMessage(result, label || nextStatus, lang);
    pushToast(feedback.tone, feedback.message);
  };

  const ticketColumns: Array<ColumnDef<ItTicketRecord>> = [
    {
      key: 'code',
      header: isLo ? 'ລະຫັດໃບແຈ້ງ' : 'Ticket',
      sortValue: (r) => r.ticketCode,
      render: (r) => (
        <div className="space-y-0.5">
          <div className="font-mono-tabular text-xs font-bold text-[#0755AD] dark:text-sky-400">
            {r.ticketCode}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-tabular">
            {formatVientianeDate(r.createdAt)}
          </div>
        </div>
      )
    },
    {
      key: 'title',
      header: isLo ? 'ຫົວຂໍ້ບັນຫາ & ໝວດໝູ່' : 'Issue & Category',
      sortValue: (r) => r.title,
      render: (r) => (
        <div className="space-y-0.5 max-w-md">
          <div className="text-xs font-semibold text-slate-900 dark:text-white">{r.title}</div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-1.5">
            <span>{isLo ? TICKET_CATEGORY_LABELS[r.category]?.lo : TICKET_CATEGORY_LABELS[r.category]?.en}</span>
            {r.locationRoom && (
              <>
                <span aria-hidden="true">·</span>
                <span>{r.locationRoom}</span>
              </>
            )}
            {r.deviceTag && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular">{r.deviceTag}</span>
              </>
            )}
          </div>
          {r.resolutionNotes && (
            <div className="text-[11px] text-[#15966B] dark:text-emerald-400 truncate">
              {isLo ? 'ຜົນການແກ້ໄຂ:' : 'Resolution:'} {r.resolutionNotes}
            </div>
          )}
        </div>
      )
    },
    {
      key: 'requester',
      header: isLo ? 'ຜູ້ແຈ້ງ / ພະແນກ' : 'Requester / Dept',
      sortValue: (r) => r.requesterName,
      render: (r) => (
        <div className="space-y-0.5">
          <div className="text-xs font-medium text-slate-900 dark:text-slate-100">{r.requesterName}</div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-tabular">
            {formatDepartmentCode(r.departmentId)}
          </div>
        </div>
      )
    },
    {
      key: 'priority',
      header: isLo ? 'ລະດັບຄວາມດ່ວນ' : 'Priority',
      sortValue: (r) => r.priority,
      render: (r) => (
        <span className={`text-xs font-bold ${TICKET_PRIORITY_LABELS[r.priority]?.textClass || ''}`}>
          {isLo ? TICKET_PRIORITY_LABELS[r.priority]?.lo : TICKET_PRIORITY_LABELS[r.priority]?.en}
        </span>
      )
    },
    {
      key: 'status',
      header: isLo ? 'ສະຖານະ' : 'Status',
      sortValue: (r) => r.status,
      render: (r) => (
        <div className="space-y-0.5">
          <StatusBadge
            status={r.status === 'RESOLVED' || r.status === 'CLOSED' ? 'APPROVED' : r.status === 'IN_PROGRESS' ? 'ACTIVE' : 'PENDING'}
            label={isLo ? TICKET_STATUS_LABELS[r.status]?.lo : TICKET_STATUS_LABELS[r.status]?.en}
          />
          {r.assignedToName && (
            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[140px]">
              {r.assignedToName}
            </div>
          )}
        </div>
      )
    },
    {
      key: 'actions',
      header: isLo ? 'ດຳເນີນການ' : 'Actions',
      render: (r) =>
        canManageIt ? (
          <div className="flex flex-wrap items-center gap-1.5">
            {r.status === 'OPEN' && (
              <Button
                size="sm"
                variant="outline"
                disabled={saving}
                onClick={() => void handleTransitionTicket(r, 'IN_PROGRESS')}
              >
                {isLo ? 'ຮັບວຽກ' : 'Start'}
              </Button>
            )}
            {(r.status === 'OPEN' || r.status === 'IN_PROGRESS' || r.status === 'WAITING_PARTS') && (
              <Button
                size="sm"
                variant="primary"
                disabled={saving}
                onClick={() => {
                  setResolveTicketTarget(r);
                  setResolutionInput(r.resolutionNotes || '');
                }}
              >
                {isLo ? 'ແກ້ໄຂແລ້ວ' : 'Resolve'}
              </Button>
            )}
            {r.status === 'RESOLVED' && (
              <Button
                size="sm"
                variant="outline"
                disabled={saving}
                onClick={() => void handleTransitionTicket(r, 'CLOSED')}
              >
                {isLo ? 'ປິດງານ' : 'Close'}
              </Button>
            )}
          </div>
        ) : (
          <span className="text-xs text-slate-400">—</span>
        )
    }
  ];

  const equipmentColumns: Array<ColumnDef<ItEquipmentRecord>> = [
    {
      key: 'assetTag',
      header: isLo ? 'ລະຫັດອຸປະກອນ' : 'Asset Tag',
      sortValue: (r) => r.assetTag,
      render: (r) => (
        <div className="space-y-0.5">
          <div className="font-mono-tabular text-xs font-bold text-[#0755AD] dark:text-sky-400">
            {r.assetTag}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-tabular">
            {formatDepartmentCode(r.departmentId)}
          </div>
        </div>
      )
    },
    {
      key: 'device',
      header: isLo ? 'ຊື່ອຸປະກອນ / ຍີ່ຫໍ້-ລຸ້ນ' : 'Device & Model',
      sortValue: (r) => r.deviceName,
      render: (r) => (
        <div className="space-y-0.5">
          <div className="text-xs font-semibold text-slate-900 dark:text-white">{r.deviceName}</div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            {r.brandModel} · {isLo ? EQUIPMENT_TYPE_LABELS[r.deviceType]?.lo : EQUIPMENT_TYPE_LABELS[r.deviceType]?.en}
          </div>
        </div>
      )
    },
    {
      key: 'network',
      header: isLo ? 'IP / Serial / ຫ້ອງ' : 'IP / Serial / Room',
      render: (r) => (
        <div className="text-[11px] font-mono-tabular text-slate-600 dark:text-slate-300 space-y-0.5">
          <div>{r.ipAddress || r.serialNumber || '—'}</div>
          {r.locationRoom && <div className="font-sans text-slate-500 dark:text-slate-400">{r.locationRoom}</div>}
        </div>
      )
    },
    {
      key: 'assigned',
      header: isLo ? 'ຜູ້ຮັບຜິດຊອບ / ປະກັນ' : 'Assigned / Warranty',
      sortValue: (r) => r.assignedEmployeeName || '',
      render: (r) => (
        <div className="space-y-0.5 text-xs">
          <div className="font-medium text-slate-900 dark:text-slate-100">
            {r.assignedEmployeeName || (isLo ? 'ໃຊ້ງານຮ່ວມສຳນັກງານ' : 'Shared Office Unit')}
          </div>
          {r.warrantyExpiryDate && (
            <div className="text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400">
              {isLo ? 'ໝົດປະກັນ:' : 'Warranty:'} {r.warrantyExpiryDate}
            </div>
          )}
        </div>
      )
    },
    {
      key: 'status',
      header: isLo ? 'ສະຖານະ' : 'Status',
      sortValue: (r) => r.status,
      render: (r) => (
        <StatusBadge
          status={r.status === 'IN_REPAIR' ? 'PENDING' : r.status === 'RETIRED' ? 'ARCHIVED' : 'ACTIVE'}
          label={isLo ? EQUIPMENT_STATUS_LABELS[r.status]?.lo : EQUIPMENT_STATUS_LABELS[r.status]?.en}
        />
      )
    },
    {
      key: 'actions',
      header: isLo ? 'ຈັດການ' : 'Actions',
      render: (r) =>
        canManageIt ? (
          <Button size="sm" variant="outline" onClick={() => openEquipmentModal(r)}>
            {isLo ? 'ແກ້ໄຂ' : 'Edit'}
          </Button>
        ) : (
          <span className="text-xs text-slate-400">—</span>
        )
    }
  ];

  const maintenanceColumns: Array<ColumnDef<ItMaintenanceLogRecord>> = [
    {
      key: 'code',
      header: isLo ? 'ລະຫັດວຽກ' : 'Task Code',
      sortValue: (r) => r.taskCode,
      render: (r) => (
        <div className="space-y-0.5">
          <div className="font-mono-tabular text-xs font-bold text-[#0755AD] dark:text-sky-400">
            {r.taskCode}
          </div>
          <div className="text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400">
            {r.scheduledDate}
          </div>
        </div>
      )
    },
    {
      key: 'title',
      header: isLo ? 'ລາຍການບຳລຸງຮັກສາ & ລະບົບ' : 'Maintenance Task & Target',
      sortValue: (r) => r.title,
      render: (r) => (
        <div className="space-y-0.5 max-w-md">
          <div className="text-xs font-semibold text-slate-900 dark:text-white">{r.title}</div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            {isLo ? MAINTENANCE_TYPE_LABELS[r.taskType]?.lo : MAINTENANCE_TYPE_LABELS[r.taskType]?.en} · {r.targetSystem}
          </div>
          {r.findings && (
            <div className="text-[11px] text-slate-600 dark:text-slate-300 truncate">{r.findings}</div>
          )}
        </div>
      )
    },
    {
      key: 'performer',
      header: isLo ? 'ຜູ້ດຳເນີນການ' : 'Performed By',
      sortValue: (r) => r.performedByName,
      render: (r) => (
        <div className="space-y-0.5 text-xs">
          <div className="font-medium text-slate-900 dark:text-slate-100">{r.performedByName}</div>
          <div className="text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400">
            {isLo ? `ຢຸດລະບົບ ${r.downtimeMinutes} ນາທີ` : `${r.downtimeMinutes}m downtime`}
          </div>
        </div>
      )
    },
    {
      key: 'status',
      header: isLo ? 'ສະຖານະ' : 'Status',
      sortValue: (r) => r.status,
      render: (r) => (
        <StatusBadge
          status={r.status === 'COMPLETED' ? 'APPROVED' : r.status === 'ISSUE_FOUND' ? 'REJECTED' : 'PENDING'}
          label={isLo ? MAINTENANCE_STATUS_LABELS[r.status]?.lo : MAINTENANCE_STATUS_LABELS[r.status]?.en}
        />
      )
    },
    {
      key: 'actions',
      header: isLo ? 'ດຳເນີນການ' : 'Actions',
      render: (r) =>
        canManageIt && r.status !== 'COMPLETED' ? (
          <div className="flex items-center gap-1.5">
            <Button
              size="sm"
              variant="primary"
              disabled={saving}
              onClick={() => void handleCompleteMaintenance(r, 'COMPLETED')}
            >
              {isLo ? 'ສຳເລັດ' : 'Complete'}
            </Button>
            {r.status !== 'ISSUE_FOUND' && (
              <Button
                size="sm"
                variant="outline"
                disabled={saving}
                onClick={() => void handleCompleteMaintenance(r, 'ISSUE_FOUND')}
              >
                {isLo ? 'ພົບບັນຫາ' : 'Flag Issue'}
              </Button>
            )}
          </div>
        ) : (
          <span className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400">
            {r.completedDate || '—'}
          </span>
        )
    }
  ];

  const handleExportCurrentTab = () => {
    if (activeTab === 'tickets') {
      exportRowsToCsv(
        'lhse-it-helpdesk-tickets.csv',
        ['Ticket Code', 'Title', 'Category', 'Priority', 'Requester', 'Department', 'Room', 'Device Tag', 'Status', 'Created At'],
        filteredTickets.map((t) => [
          t.ticketCode,
          t.title,
          t.category,
          t.priority,
          t.requesterName,
          t.departmentId,
          t.locationRoom || '',
          t.deviceTag || '',
          t.status,
          t.createdAt
        ])
      );
    } else if (activeTab === 'equipment') {
      exportRowsToCsv(
        'lhse-it-office-equipment.csv',
        ['Asset Tag', 'Device Name', 'Type', 'Brand/Model', 'Serial', 'IP Address', 'Department', 'Room', 'Assigned Employee', 'Warranty', 'Status'],
        filteredEquipment.map((e) => [
          e.assetTag,
          e.deviceName,
          e.deviceType,
          e.brandModel,
          e.serialNumber || '',
          e.ipAddress || '',
          e.departmentId,
          e.locationRoom || '',
          e.assignedEmployeeName || '',
          e.warrantyExpiryDate || '',
          e.status
        ])
      );
    } else {
      exportRowsToCsv(
        'lhse-it-maintenance-logs.csv',
        ['Task Code', 'Title', 'Type', 'Target System', 'Scheduled Date', 'Completed Date', 'Performed By', 'Downtime (min)', 'Status'],
        filteredMaintenance.map((m) => [
          m.taskCode,
          m.title,
          m.taskType,
          m.targetSystem,
          m.scheduledDate,
          m.completedDate || '',
          m.performedByName,
          String(m.downtimeMinutes),
          m.status
        ])
      );
    }
    pushToast('success', isLo ? 'ສົ່ງອອກໄຟລ໌ CSV ສຳເລັດ' : 'CSV exported');
  };

  return (
    <div className="space-y-6">
      <ModuleBanner
        title={isLo ? 'ວຽກໄອທີພາຍໃນສຳນັກງານ' : 'Internal Office IT Operations'}
        subtitle={
          isLo
            ? 'ຄຸ້ມຄອງການແຈ້ງບັນຫາໄອທີ (Helpdesk), ທະບຽນອຸປະກອນຄອມພິວເຕີ-ເຄືອຂ່າຍ-ຊອບແວ ແລະ ບັນທຶກບຳລຸງຮັກສາລະບົບປະຈຳສຳນັກງານ'
            : 'Manage internal IT helpdesk tickets, office hardware/software/network inventory, and preventive system maintenance'
        }
        icon={<Monitor className="w-5 h-5" />}
        tone="blue"
        rightContent={
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" onClick={handleExportCurrentTab} className="whitespace-nowrap">
              <Download className="w-4 h-4" />
              {isLo ? 'ສົ່ງອອກ CSV' : 'Export CSV'}
            </Button>
            {canManageIt && (
              <>
                <Button size="sm" variant="outline" onClick={() => openEquipmentModal()} className="whitespace-nowrap">
                  <Laptop className="w-4 h-4" />
                  {isLo ? 'ເພີ່ມອຸປະກອນໄອທີ' : 'Add IT Device'}
                </Button>
                <Button size="sm" variant="outline" onClick={openNewMaintenanceModal} className="whitespace-nowrap">
                  <Wrench className="w-4 h-4" />
                  {isLo ? 'ບັນທຶກບຳລຸງຮັກສາ' : 'Log Maintenance'}
                </Button>
              </>
            )}
            {canSubmitTicket && (
              <Button size="sm" variant="primary" onClick={openNewTicketModal} className="whitespace-nowrap">
                <Plus className="w-4 h-4" />
                {isLo ? 'ແຈ້ງບັນຫາໄອທີ' : 'New IT Ticket'}
              </Button>
            )}
          </div>
        }
      />

      {/* Top KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          title={isLo ? 'ບັນຫາໄອທີທີ່ເປີດຢູ່' : 'Open IT Tickets'}
          value={openTicketsCount}
          subtitle={
            isLo
              ? `ດ່ວນ/ສູງ ${urgentTicketsCount} · ທັງໝົດ ${scopedTickets.length}`
              : `${urgentTicketsCount} urgent/high · ${scopedTickets.length} total`
          }
          tone={urgentTicketsCount > 0 ? 'warning' : 'primary'}
          icon={<LifeBuoy className="w-4 h-4" />}
        />
        <KpiCard
          title={isLo ? 'ອັດຕາແກ້ໄຂສຳເລັດ' : 'Resolution Rate'}
          value={`${resolutionRatePct}%`}
          subtitle={
            isLo
              ? `ແກ້ໄຂແລ້ວ ${resolvedTicketsCount} / ${scopedTickets.length} ລາຍການ`
              : `${resolvedTicketsCount} of ${scopedTickets.length} resolved`
          }
          tone="success"
          icon={<CheckCircle2 className="w-4 h-4" />}
        />
        <KpiCard
          title={isLo ? 'ອຸປະກອນໄອທີ & ຊອບແວ' : 'IT Equipment & Licenses'}
          value={scopedEquipment.length}
          subtitle={
            isLo
              ? `ພ້ອມໃຊ້ງານ ${healthyEquipmentCount} · ສ້ອມແປງ ${scopedEquipment.filter((e) => e.status === 'IN_REPAIR').length}`
              : `${healthyEquipmentCount} healthy · ${scopedEquipment.filter((e) => e.status === 'IN_REPAIR').length} in repair`
          }
          tone="indigo"
          icon={<HardDrive className="w-4 h-4" />}
        />
        <KpiCard
          title={isLo ? 'ບຳລຸງຮັກສາລະບົບ & ເຄືອຂ່າຍ' : 'System Maintenance'}
          value={scopedMaintenance.length}
          subtitle={
            isLo
              ? `ສຳເລັດແລ້ວ ${completedMaintCount} ລາຍການ`
              : `${completedMaintCount} completed checks`
          }
          tone="teal"
          icon={<Server className="w-4 h-4" />}
        />
      </div>

      {/* Sub-Section Tabs */}
      <Tabs
        activeId={activeTab}
        onChange={(id) => setActiveTab(id as 'tickets' | 'equipment' | 'maintenance')}
        items={[
          {
            id: 'tickets',
            label: isLo
              ? `ແຈ້ງບັນຫາ & ຊ່ວຍເຫຼືອໄອທີ (${scopedTickets.length})`
              : `IT Helpdesk Tickets (${scopedTickets.length})`
          },
          {
            id: 'equipment',
            label: isLo
              ? `ອຸປະກອນໄອທີ & ຊອບແວ (${scopedEquipment.length})`
              : `IT Equipment & Software (${scopedEquipment.length})`
          },
          {
            id: 'maintenance',
            label: isLo
              ? `ບຳລຸງຮັກສາລະບົບ & ເຄືອຂ່າຍ (${scopedMaintenance.length})`
              : `Network & Maintenance Logs (${scopedMaintenance.length})`
          }
        ]}
      />

      {/* TAB 1: IT HELPDESK TICKETS */}
      {activeTab === 'tickets' && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={ticketSearch}
                onChange={(e) => setTicketSearch(e.target.value)}
                placeholder={isLo ? 'ຄົ້ນຫາລະຫັດ, ຫົວຂໍ້, ຜູ້ແຈ້ງ ຫຼື ຫ້ອງ...' : 'Search ticket code, title, requester, room...'}
                className="w-full h-9 pl-9 pr-3 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0755AD]/30"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <MultiSelectStatusFilter
                size="sm"
                align="right"
                options={ticketStatusOptions}
                selectedValues={ticketStatusFilter}
                onChange={(vals) => setTicketStatusFilter(vals as ItTicketStatus[])}
                allLabel={isLo ? 'ທຸກສະຖານະ' : 'All Statuses'}
              />
              <select
                value={ticketPriorityFilter}
                onChange={(e) => setTicketPriorityFilter(e.target.value as 'ALL' | ItTicketPriority)}
                className="h-9 px-2.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                <option value="ALL">{isLo ? 'ທຸກລະດັບຄວາມດ່ວນ' : 'All Priorities'}</option>
                {(Object.keys(TICKET_PRIORITY_LABELS) as ItTicketPriority[]).map((pr) => (
                  <option key={pr} value={pr}>
                    {isLo ? TICKET_PRIORITY_LABELS[pr].lo : TICKET_PRIORITY_LABELS[pr].en}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <DataTable
            data={filteredTickets}
            columns={ticketColumns}
            keyExtractor={(r) => r.id}
            hideAutoStatusFilter
            bulkStatusAction={{
              enabled: canManageIt,
              options: (Object.keys(TICKET_STATUS_LABELS) as ItTicketStatus[]).map((k) => ({
                value: k,
                label: isLo ? TICKET_STATUS_LABELS[k].lo : TICKET_STATUS_LABELS[k].en
              })),
              getRowStatus: (r) => r.status,
              onApplyStatus: handleBulkTicketStatus
            }}
            emptyTitle={isLo ? 'ຍັງບໍ່ມີລາຍການແຈ້ງບັນຫາໄອທີ' : 'No IT support tickets yet'}
            emptyDescription={
              isLo
                ? 'ກົດປຸ່ມ "ແຈ້ງບັນຫາໄອທີ" ເພື່ອສົ່ງຄຳຮ້ອງຊ່ວຍເຫຼືອດ້ານຄອມພິວເຕີ, ເຄືອຂ່າຍ, ເຄື່ອງພິມ ຫຼື ອີເມວ'
                : 'Click "New IT Ticket" to report a computer, network, printer, or account issue'
            }
          />
        </section>
      )}

      {/* TAB 2: IT EQUIPMENT & SOFTWARE INVENTORY */}
      {activeTab === 'equipment' && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={eqSearch}
                onChange={(e) => setEqSearch(e.target.value)}
                placeholder={isLo ? 'ຄົ້ນຫາລະຫັດ, ຊື່ອຸປະກອນ, IP, Serial ຫຼື ຜູ້ໃຊ້...' : 'Search asset tag, device, IP, serial, assignee...'}
                className="w-full h-9 pl-9 pr-3 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0755AD]/30"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={eqTypeFilter}
                onChange={(e) => setEqTypeFilter(e.target.value as 'ALL' | ItEquipmentType)}
                className="h-9 px-2.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                <option value="ALL">{isLo ? 'ທຸກປະເພດອຸປະກອນ' : 'All Device Types'}</option>
                {(Object.keys(EQUIPMENT_TYPE_LABELS) as ItEquipmentType[]).map((tp) => (
                  <option key={tp} value={tp}>
                    {isLo ? EQUIPMENT_TYPE_LABELS[tp].lo : EQUIPMENT_TYPE_LABELS[tp].en}
                  </option>
                ))}
              </select>
              <MultiSelectStatusFilter
                size="sm"
                align="right"
                options={equipmentStatusOptions}
                selectedValues={eqStatusFilter}
                onChange={(vals) => setEqStatusFilter(vals as ItEquipmentStatus[])}
                allLabel={isLo ? 'ທຸກສະຖານະ' : 'All Statuses'}
              />
            </div>
          </div>

          <DataTable
            data={filteredEquipment}
            columns={equipmentColumns}
            keyExtractor={(r) => r.id}
            hideAutoStatusFilter
            bulkStatusAction={{
              enabled: canManageIt,
              options: (Object.keys(EQUIPMENT_STATUS_LABELS) as ItEquipmentStatus[]).map((k) => ({
                value: k,
                label: isLo ? EQUIPMENT_STATUS_LABELS[k].lo : EQUIPMENT_STATUS_LABELS[k].en
              })),
              getRowStatus: (r) => r.status,
              onApplyStatus: handleBulkEquipmentStatus
            }}
            emptyTitle={isLo ? 'ຍັງບໍ່ມີທະບຽນອຸປະກອນໄອທີ' : 'No IT equipment registered yet'}
            emptyDescription={
              isLo
                ? 'ເພີ່ມລາຍການຄອມພິວເຕີ, ເຄື່ອງພິມ, Router, Wi-Fi AP, UPS ຫຼື ລິຂະສິດຊອບແວພາຍໃນສຳນັກງານ'
                : 'Register office workstations, printers, routers, Wi-Fi APs, UPS units, or software licenses'
            }
          />
        </section>
      )}

      {/* TAB 3: NETWORK, SERVER & PREVENTIVE MAINTENANCE LOGS */}
      {activeTab === 'maintenance' && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={maintSearch}
                onChange={(e) => setMaintSearch(e.target.value)}
                placeholder={isLo ? 'ຄົ້ນຫາລະຫັດ, ລາຍການກວດກາ, ລະບົບ ຫຼື ຜູ້ດຳເນີນການ...' : 'Search task code, system, technician...'}
                className="w-full h-9 pl-9 pr-3 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0755AD]/30"
              />
            </div>
            <MultiSelectStatusFilter
              size="sm"
              align="right"
              options={maintenanceStatusOptions}
              selectedValues={maintStatusFilter}
              onChange={(vals) => setMaintStatusFilter(vals as ItMaintenanceStatus[])}
              allLabel={isLo ? 'ທຸກສະຖານະ' : 'All Statuses'}
            />
          </div>

          <DataTable
            data={filteredMaintenance}
            columns={maintenanceColumns}
            keyExtractor={(r) => r.id}
            hideAutoStatusFilter
            bulkStatusAction={{
              enabled: canManageIt,
              options: (Object.keys(MAINTENANCE_STATUS_LABELS) as ItMaintenanceStatus[]).map((k) => ({
                value: k,
                label: isLo ? MAINTENANCE_STATUS_LABELS[k].lo : MAINTENANCE_STATUS_LABELS[k].en
              })),
              getRowStatus: (r) => r.status,
              onApplyStatus: handleBulkMaintenanceStatus
            }}
            emptyTitle={isLo ? 'ຍັງບໍ່ມີບັນທຶກບຳລຸງຮັກສາລະບົບໄອທີ' : 'No IT maintenance logs yet'}
            emptyDescription={
              isLo
                ? 'ບັນທຶກການສຳຮອງຂໍ້ມູນ (Backup), ກວດສອບ Wi-Fi/LAN, ອັບເດດ Antivirus ແລະ ກວດເຄື່ອງສະແກນ ZKTeco'
                : 'Log routine backups, network/Wi-Fi checks, security patches, and ZKTeco terminal inspections'
            }
          />
        </section>
      )}

      {/* MODAL: NEW IT SUPPORT TICKET */}
      <Modal
        open={ticketModalOpen}
        onClose={() => setTicketModalOpen(false)}
        title={isLo ? 'ແຈ້ງບັນຫາໄອທີໃໝ່ (IT Helpdesk)' : 'Submit IT Support Ticket'}
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSaveTicket} className="space-y-4">
          <Input
            label={isLo ? 'ຫົວຂໍ້ບັນຫາ *' : 'Issue Summary *'}
            value={tkTitle}
            onChange={(e) => setTkTitle(e.target.value)}
            placeholder={isLo ? 'ເຊັ່ນ: ເຄື່ອງພິມຊັ້ນ 2 ບໍ່ສາມາດພິມຜ່ານ LAN ໄດ້' : 'e.g. 2nd floor network printer offline'}
            required
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select
              label={isLo ? 'ໝວດໝູ່ບັນຫາ' : 'Category'}
              value={tkCategory}
              onChange={(e) => setTkCategory(e.target.value as ItTicketCategory)}
              options={(Object.keys(TICKET_CATEGORY_LABELS) as ItTicketCategory[]).map((k) => ({
                value: k,
                label: isLo ? TICKET_CATEGORY_LABELS[k].lo : TICKET_CATEGORY_LABELS[k].en
              }))}
            />
            <Select
              label={isLo ? 'ລະດັບຄວາມດ່ວນ' : 'Priority'}
              value={tkPriority}
              onChange={(e) => setTkPriority(e.target.value as ItTicketPriority)}
              options={(Object.keys(TICKET_PRIORITY_LABELS) as ItTicketPriority[]).map((k) => ({
                value: k,
                label: isLo ? TICKET_PRIORITY_LABELS[k].lo : TICKET_PRIORITY_LABELS[k].en
              }))}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select
              label={isLo ? 'ພະແນກ' : 'Department'}
              value={tkDeptId}
              disabled={!canManageIt}
              onChange={(e) => setTkDeptId(e.target.value)}
              options={units
                .filter((u) => u.status === 'ACTIVE')
                .map((u) => ({
                  value: u.departmentId,
                  label: `${formatDepartmentCode(u.code || u.departmentId)} — ${isLo ? u.nameLo : u.nameEn}`
                }))}
            />
            <Select
              label={isLo ? 'ພະນັກງານຜູ້ແຈ້ງ (ທາງເລືອກ)' : 'Requester Employee (Optional)'}
              value={tkRequesterEmpId}
              onChange={(e) => setTkRequesterEmpId(e.target.value)}
              options={[
                { value: '', label: `${profile.displayName || profile.email} (${isLo ? 'ບັນຊີປັດຈຸບັນ' : 'Current User'})` },
                ...activeEmployees.map((emp) => ({
                  value: emp.id,
                  label: `${emp.employeeCode} — ${isLo ? emp.fullNameLo : emp.fullNameEn || emp.fullNameLo}`
                }))
              ]}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label={isLo ? 'ຫ້ອງ / ສະຖານທີ່' : 'Office / Room Location'}
              value={tkRoom}
              onChange={(e) => setTkRoom(e.target.value)}
              placeholder={isLo ? 'ເຊັ່ນ: ຫ້ອງບັນຊີ ຊັ້ນ 3' : 'e.g. Finance Room, 3F'}
            />
            <Input
              label={isLo ? 'ລະຫັດອຸປະກອນ (ຖ້າມີ)' : 'Device / Asset Tag (Optional)'}
              value={tkDeviceTag}
              onChange={(e) => setTkDeviceTag(e.target.value)}
              placeholder="IT-EQ-001"
            />
          </div>
          <Textarea
            label={isLo ? 'ລາຍລະອຽດບັນຫາ *' : 'Detailed Description *'}
            rows={4}
            value={tkDescription}
            onChange={(e) => setTkDescription(e.target.value)}
            placeholder={isLo ? 'ອະທິບາຍອາການ ຫຼື ຂໍ້ຄວາມແຈ້ງເຕືອນທີ່ພົບ...' : 'Describe symptoms or error messages observed...'}
            required
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setTicketModalOpen(false)}>
              {isLo ? 'ຍົກເລີກ' : 'Cancel'}
            </Button>
            <Button type="submit" variant="primary" disabled={saving}>
              {saving ? (isLo ? 'ກຳລັງບັນທຶກ...' : 'Submitting...') : isLo ? 'ສົ່ງໃບແຈ້ງບັນຫາ' : 'Submit Ticket'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* MODAL: RESOLVE TICKET */}
      <Modal
        open={Boolean(resolveTicketTarget)}
        onClose={() => setResolveTicketTarget(null)}
        title={
          resolveTicketTarget
            ? isLo
              ? `ບັນທຶກຜົນການແກ້ໄຂ (${resolveTicketTarget.ticketCode})`
              : `Resolve Ticket (${resolveTicketTarget.ticketCode})`
            : ''
        }
      >
        {resolveTicketTarget && (
          <div className="space-y-4">
            <div className="text-xs text-slate-600 dark:text-slate-300 space-y-1">
              <div className="font-semibold text-slate-900 dark:text-white">{resolveTicketTarget.title}</div>
              <p>{resolveTicketTarget.description}</p>
            </div>
            <Textarea
              label={isLo ? 'ລາຍລະອຽດການແກ້ໄຂ' : 'Resolution Notes'}
              rows={3}
              value={resolutionInput}
              onChange={(e) => setResolutionInput(e.target.value)}
              placeholder={isLo ? 'ບັນທຶກສາເຫດ ແລະ ວິທີການແກ້ໄຂ...' : 'Record root cause and actions taken...'}
            />
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setResolveTicketTarget(null)}>
                {isLo ? 'ຍົກເລີກ' : 'Cancel'}
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={saving}
                onClick={() => void handleTransitionTicket(resolveTicketTarget, 'WAITING_PARTS', resolutionInput)}
              >
                {isLo ? 'ລໍຖ້າອາໄຫຼ່' : 'Waiting Parts'}
              </Button>
              <Button
                type="button"
                variant="primary"
                disabled={saving}
                onClick={() => void handleTransitionTicket(resolveTicketTarget, 'RESOLVED', resolutionInput)}
              >
                <ShieldCheck className="w-4 h-4" />
                {isLo ? 'ຢືນຢັນແກ້ໄຂສຳເລັດ' : 'Mark Resolved'}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* MODAL: ADD / EDIT IT EQUIPMENT */}
      <Modal
        open={equipmentModalOpen}
        onClose={() => setEquipmentModalOpen(false)}
        title={
          editingEquipment
            ? isLo
              ? `ແກ້ໄຂອຸປະກອນໄອທີ (${editingEquipment.assetTag})`
              : `Edit IT Device (${editingEquipment.assetTag})`
            : isLo
            ? 'ເພີ່ມອຸປະກອນໄອທີ / ຊອບແວໃໝ່'
            : 'Register IT Equipment / License'
        }
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSaveEquipment} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label={isLo ? 'ລະຫັດອຸປະກອນ *' : 'Asset Tag *'}
              value={eqAssetTag}
              onChange={(e) => setEqAssetTag(e.target.value)}
              required
            />
            <Select
              label={isLo ? 'ປະເພດອຸປະກອນ' : 'Device Type'}
              value={eqType}
              onChange={(e) => setEqType(e.target.value as ItEquipmentType)}
              options={(Object.keys(EQUIPMENT_TYPE_LABELS) as ItEquipmentType[]).map((k) => ({
                value: k,
                label: isLo ? EQUIPMENT_TYPE_LABELS[k].lo : EQUIPMENT_TYPE_LABELS[k].en
              }))}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label={isLo ? 'ຊື່ອຸປະກອນ *' : 'Device Name *'}
              value={eqName}
              onChange={(e) => setEqName(e.target.value)}
              placeholder={isLo ? 'ເຊັ່ນ: ໂນດບຸກພະແນກບັນຊີ #04' : 'e.g. Finance Laptop #04'}
              required
            />
            <Input
              label={isLo ? 'ຍີ່ຫໍ້ / ລຸ້ນ *' : 'Brand / Model *'}
              value={eqBrandModel}
              onChange={(e) => setEqBrandModel(e.target.value)}
              placeholder="Lenovo ThinkPad T14 / Canon MF455"
              required
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Input
              label={isLo ? 'Serial Number' : 'Serial Number'}
              value={eqSerial}
              onChange={(e) => setEqSerial(e.target.value)}
            />
            <Input
              label={isLo ? 'IP Address (ຖ້າມີ)' : 'IP Address'}
              value={eqIp}
              onChange={(e) => setEqIp(e.target.value)}
              placeholder="192.168.10.25"
            />
            <Input
              label={isLo ? 'ຫ້ອງ / ຈຸດຕິດຕັ້ງ' : 'Room / Location'}
              value={eqRoom}
              onChange={(e) => setEqRoom(e.target.value)}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select
              label={isLo ? 'ພະແນກ' : 'Department'}
              value={eqDeptId}
              onChange={(e) => setEqDeptId(e.target.value)}
              options={units
                .filter((u) => u.status === 'ACTIVE')
                .map((u) => ({
                  value: u.departmentId,
                  label: `${formatDepartmentCode(u.code || u.departmentId)} — ${isLo ? u.nameLo : u.nameEn}`
                }))}
            />
            <Select
              label={isLo ? 'ພະນັກງານຜູ້ຮັບຜິດຊອບ' : 'Assigned Employee'}
              value={eqAssignedEmpId}
              onChange={(e) => setEqAssignedEmpId(e.target.value)}
              options={[
                { value: '', label: isLo ? '— ໃຊ້ງານຮ່ວມສຳນັກງານ —' : '— Shared Office Unit —' },
                ...activeEmployees.map((emp) => ({
                  value: emp.id,
                  label: `${emp.employeeCode} — ${isLo ? emp.fullNameLo : emp.fullNameEn || emp.fullNameLo}`
                }))
              ]}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Select
              label={isLo ? 'ສະຖານະ' : 'Status'}
              value={eqStatus}
              onChange={(e) => setEqStatus(e.target.value as ItEquipmentStatus)}
              options={(Object.keys(EQUIPMENT_STATUS_LABELS) as ItEquipmentStatus[]).map((k) => ({
                value: k,
                label: isLo ? EQUIPMENT_STATUS_LABELS[k].lo : EQUIPMENT_STATUS_LABELS[k].en
              }))}
            />
            <Input
              label={isLo ? 'ວັນໝົດປະກັນ' : 'Warranty Expiry'}
              type="date"
              value={eqWarranty}
              onChange={(e) => setEqWarranty(e.target.value)}
            />
            <Input
              label={isLo ? 'ຈຳນວນ License (ຖ້າເປັນຊອບແວ)' : 'License Seats'}
              type="number"
              min={0}
              value={eqSeats}
              onChange={(e) => setEqSeats(e.target.value)}
            />
          </div>
          <Textarea
            label={isLo ? 'ໝາຍເຫດ' : 'Notes'}
            rows={2}
            value={eqNotes}
            onChange={(e) => setEqNotes(e.target.value)}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setEquipmentModalOpen(false)}>
              {isLo ? 'ຍົກເລີກ' : 'Cancel'}
            </Button>
            <Button type="submit" variant="primary" disabled={saving}>
              {saving ? (isLo ? 'ກຳລັງບັນທຶກ...' : 'Saving...') : isLo ? 'ບັນທຶກອຸປະກອນ' : 'Save Device'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* MODAL: LOG MAINTENANCE */}
      <Modal
        open={maintModalOpen}
        onClose={() => setMaintModalOpen(false)}
        title={isLo ? 'ບັນທຶກວຽກບຳລຸງຮັກສາລະບົບໄອທີ' : 'Log IT Maintenance / System Check'}
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSaveMaintenance} className="space-y-4">
          <Input
            label={isLo ? 'ຊື່ວຽກບຳລຸງຮັກສາ *' : 'Maintenance Task *'}
            value={mtTitle}
            onChange={(e) => setMtTitle(e.target.value)}
            placeholder={isLo ? 'ເຊັ່ນ: ສຳຮອງຂໍ້ມູນ NAS ປະຈຳອາທິດ ແລະ ກວດສອບ UPS' : 'e.g. Weekly NAS Backup & UPS Battery Check'}
            required
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select
              label={isLo ? 'ປະເພດວຽກ' : 'Task Type'}
              value={mtType}
              onChange={(e) => setMtType(e.target.value as ItMaintenanceTaskType)}
              options={(Object.keys(MAINTENANCE_TYPE_LABELS) as ItMaintenanceTaskType[]).map((k) => ({
                value: k,
                label: isLo ? MAINTENANCE_TYPE_LABELS[k].lo : MAINTENANCE_TYPE_LABELS[k].en
              }))}
            />
            <Input
              label={isLo ? 'ລະບົບ / ອຸປະກອນເປົ້າໝາຍ *' : 'Target System / Device *'}
              value={mtTargetSystem}
              onChange={(e) => setMtTargetSystem(e.target.value)}
              placeholder="Core Switch 2F / NAS-HQ / ZKTeco K50"
              required
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Input
              label={isLo ? 'ວັນທີກຳນົດ' : 'Scheduled Date'}
              type="date"
              value={mtScheduledDate}
              onChange={(e) => setMtScheduledDate(e.target.value)}
            />
            <Input
              label={isLo ? 'ຜູ້ດຳເນີນການ' : 'Technician / Staff'}
              value={mtPerformedBy}
              onChange={(e) => setMtPerformedBy(e.target.value)}
            />
            <Input
              label={isLo ? 'ເວລາຢຸດລະບົບ (ນາທີ)' : 'Downtime (minutes)'}
              type="number"
              min={0}
              value={mtDowntime}
              onChange={(e) => setMtDowntime(e.target.value)}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select
              label={isLo ? 'ພະແນກ' : 'Department'}
              value={mtDeptId}
              onChange={(e) => setMtDeptId(e.target.value)}
              options={units
                .filter((u) => u.status === 'ACTIVE')
                .map((u) => ({
                  value: u.departmentId,
                  label: `${formatDepartmentCode(u.code || u.departmentId)} — ${isLo ? u.nameLo : u.nameEn}`
                }))}
            />
            <Select
              label={isLo ? 'ສະຖານະ' : 'Status'}
              value={mtStatus}
              onChange={(e) => setMtStatus(e.target.value as ItMaintenanceStatus)}
              options={(Object.keys(MAINTENANCE_STATUS_LABELS) as ItMaintenanceStatus[]).map((k) => ({
                value: k,
                label: isLo ? MAINTENANCE_STATUS_LABELS[k].lo : MAINTENANCE_STATUS_LABELS[k].en
              }))}
            />
          </div>
          <Textarea
            label={isLo ? 'ຜົນການກວດສອບ / ໝາຍເຫດ' : 'Findings / Notes'}
            rows={3}
            value={mtFindings}
            onChange={(e) => setMtFindings(e.target.value)}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setMaintModalOpen(false)}>
              {isLo ? 'ຍົກເລີກ' : 'Cancel'}
            </Button>
            <Button type="submit" variant="primary" disabled={saving}>
              {saving ? (isLo ? 'ກຳລັງບັນທຶກ...' : 'Saving...') : isLo ? 'ບັນທຶກວຽກບຳລຸງຮັກສາ' : 'Save Log'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
