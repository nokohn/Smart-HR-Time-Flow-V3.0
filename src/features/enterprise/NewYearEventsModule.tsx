import React from 'react';
import {
  Banknote,
  CalendarHeart,
  CheckCircle2,
  ClipboardList,
  Download,
  PartyPopper,
  Plus,
  Search,
  Sparkles,
  Users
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
  saveScopedDoc,
  updateScopedDoc,
  writeAuditLog
} from '../../services/firestoreService';
import { filterRecordsByDepartment } from '../../utils/departmentScope';
import { formatCurrencyLak } from '../../utils/laoLabels';
import type {
  EmployeeRecord,
  LanguageCode,
  NewYearEventRecord,
  NewYearEventStatus,
  NewYearFestivalType,
  NewYearGuestRecord,
  NewYearGuestType,
  NewYearRsvpStatus,
  NewYearTaskCategory,
  NewYearTaskRecord,
  NewYearTaskStatus,
  OrganizationalUnit,
  UserProfile
} from '../../types/enterprise';

const FESTIVAL_LABELS: Record<NewYearFestivalType, { lo: string; en: string; badgeClass: string }> = {
  LAO_NEW_YEAR: {
    lo: 'ບຸນປີໃໝ່ລາວ (Pi Mai Lao)',
    en: 'Lao New Year (Pi Mai Lao)',
    badgeClass: 'text-[#B45309] dark:text-amber-400'
  },
  INTL_NEW_YEAR: {
    lo: 'ປີໃໝ່ສາກົນ (International New Year)',
    en: 'International New Year',
    badgeClass: 'text-[#0755AD] dark:text-sky-400'
  }
};

const EVENT_STATUS_LABELS: Record<NewYearEventStatus, { lo: string; en: string }> = {
  PLANNING: { lo: 'ກຳລັງວາງແຜນ', en: 'Planning' },
  APPROVED: { lo: 'ອະນຸມັດແຜນແລ້ວ', en: 'Approved' },
  IN_PROGRESS: { lo: 'ກຳລັງຈັດງານ', en: 'In Progress' },
  COMPLETED: { lo: 'ຈັດງານສຳເລັດ', en: 'Completed' },
  CANCELLED: { lo: 'ຍົກເລີກ', en: 'Cancelled' }
};

const TASK_CATEGORY_LABELS: Record<NewYearTaskCategory, { lo: string; en: string }> = {
  BACI_CEREMONY: { lo: 'ພິທີບາສີສູ່ຂວັນ & ຫົດນ້ຳພະ', en: 'Baci Ceremony & Blessing' },
  CATERING_BANQUET: { lo: 'ອາຫານ & ເຄື່ອງດື່ມງານລ້ຽງ', en: 'Catering & Banquet' },
  STAGE_SOUND: { lo: 'ເວທີ, ເຄື່ອງສຽງ & ການສະແດງ', en: 'Stage, Sound & Program' },
  GIFTS_LUCKY_DRAW: { lo: 'ຂອງຂວັນ & ຈັບສະຫຼາກປີໃໝ່', en: 'Gifts & Lucky Draw' },
  INVITATION_DECOR: { lo: 'ບັດເຊີນ & ປະດັບປະດາສະຖານທີ່', en: 'Invitations & Decor' },
  VENUE_SECURITY: { lo: 'ສະຖານທີ່, ຈອດລົດ & ຄວາມປອດໄພ', en: 'Venue & Security' }
};

const TASK_STATUS_LABELS: Record<NewYearTaskStatus, { lo: string; en: string }> = {
  PENDING: { lo: 'ລໍຖ້າກະກຽມ', en: 'Pending' },
  IN_PROGRESS: { lo: 'ກຳລັງກະກຽມ', en: 'In Progress' },
  COMPLETED: { lo: 'ກະກຽມສຳເລັດ', en: 'Completed' },
  CANCELLED: { lo: 'ຍົກເລີກ', en: 'Cancelled' }
};

const GUEST_TYPE_LABELS: Record<NewYearGuestType, { lo: string; en: string }> = {
  VIP_EXECUTIVE: { lo: 'ແຂກ VIP / ຄະນະນຳ', en: 'VIP / Executive' },
  STAFF: { lo: 'ພະນັກງານ LHSE', en: 'LHSE Staff' },
  PARTNER_ORG: { lo: 'ຄູ່ຮ່ວມງານ / ພາກສ່ວນກ່ຽວຂ້ອງ', en: 'Partner Organization' },
  RETIRED_SENIOR: { lo: 'ພະນັກງານບຳນານ / ຜູ້ອາວຸໂສ', en: 'Retired Senior' }
};

const RSVP_STATUS_LABELS: Record<NewYearRsvpStatus, { lo: string; en: string }> = {
  INVITED: { lo: 'ສົ່ງບັດເຊີນແລ້ວ', en: 'Invited' },
  CONFIRMED: { lo: 'ຢືນຢັນເຂົ້າຮ່ວມ', en: 'Confirmed' },
  ATTENDED: { lo: 'ເຂົ້າຮ່ວມງານແລ້ວ', en: 'Attended' },
  DECLINED: { lo: 'ບໍ່ສະດວກເຂົ້າຮ່ວມ', en: 'Declined' }
};

export interface NewYearEventsModuleProps {
  profile: UserProfile;
  lang: LanguageCode;
  selectedDepartment?: string;
  units: OrganizationalUnit[];
  employees: EmployeeRecord[];
  newYearEvents: NewYearEventRecord[];
  newYearTasks: NewYearTaskRecord[];
  newYearGuests: NewYearGuestRecord[];
}

export const NewYearEventsModule: React.FC<NewYearEventsModuleProps> = ({
  profile,
  lang,
  selectedDepartment = 'ALL',
  units,
  employees,
  newYearEvents,
  newYearTasks,
  newYearGuests
}) => {
  const isLo = lang === 'lo';
  const { pushToast } = useToast();

  const isAuditor = profile.roleTemplate === 'AUDITOR';
  const canContribute = !isAuditor && profile.departmentId !== 'UNASSIGNED';
  const canManageCommittee =
    !isAuditor &&
    ['SUPER_ADMIN', 'HR_ADMIN', 'DEPARTMENT_ADMIN', 'DOCUMENT_ADMIN', 'ASSET_ADMIN', 'FLEET_ADMIN'].includes(
      profile.roleTemplate
    );

  const [activeTab, setActiveTab] = React.useState<'events' | 'tasks' | 'guests'>('events');
  const [festivalFilter, setFestivalFilter] = React.useState<'ALL' | NewYearFestivalType>('ALL');

  // Search & status filters
  const [evSearch, setEvSearch] = React.useState('');
  const [evStatusFilter, setEvStatusFilter] = React.useState<NewYearEventStatus[]>([]);
  const [tkSearch, setTkSearch] = React.useState('');
  const [tkStatusFilter, setTkStatusFilter] = React.useState<NewYearTaskStatus[]>([]);
  const [gsSearch, setGsSearch] = React.useState('');
  const [gsRsvpFilter, setGsRsvpFilter] = React.useState<NewYearRsvpStatus[]>([]);

  // Modals
  const [eventModalOpen, setEventModalOpen] = React.useState(false);
  const [taskModalOpen, setTaskModalOpen] = React.useState(false);
  const [guestModalOpen, setGuestModalOpen] = React.useState(false);
  const [saving, setSaving] = React.useState(false);

  // Event Form
  const currentYear = new Date().getFullYear();
  const [evTitle, setEvTitle] = React.useState('');
  const [evFestival, setEvFestival] = React.useState<NewYearFestivalType>('LAO_NEW_YEAR');
  const [evYear, setEvYear] = React.useState(String(currentYear));
  const [evDate, setEvDate] = React.useState(() => `${currentYear}-04-12`);
  const [evStart, setEvStart] = React.useState('08:30');
  const [evEnd, setEvEnd] = React.useState('16:00');
  const [evVenue, setEvVenue] = React.useState('');
  const [evDeptId, setEvDeptId] = React.useState(profile.departmentId || 'DEPT-ADM');
  const [evLeadEmpId, setEvLeadEmpId] = React.useState('');
  const [evGuests, setEvGuests] = React.useState('120');
  const [evBudgetPlanned, setEvBudgetPlanned] = React.useState('25000000');
  const [evHighlights, setEvHighlights] = React.useState('');

  // Task Form
  const [tkEventId, setTkEventId] = React.useState('');
  const [tkFestival, setTkFestival] = React.useState<NewYearFestivalType>('LAO_NEW_YEAR');
  const [tkCategory, setTkCategory] = React.useState<NewYearTaskCategory>('BACI_CEREMONY');
  const [tkTitle, setTkTitle] = React.useState('');
  const [tkAssigneeEmpId, setTkAssigneeEmpId] = React.useState('');
  const [tkDeptId, setTkDeptId] = React.useState(profile.departmentId || 'DEPT-ADM');
  const [tkDueDate, setTkDueDate] = React.useState(() => new Date().toISOString().slice(0, 10));
  const [tkEstCost, setTkEstCost] = React.useState('0');
  const [tkActualCost, setTkActualCost] = React.useState('0');
  const [tkNotes, setTkNotes] = React.useState('');

  // Guest Form
  const [gsEventId, setGsEventId] = React.useState('');
  const [gsFestival, setGsFestival] = React.useState<NewYearFestivalType>('LAO_NEW_YEAR');
  const [gsName, setGsName] = React.useState('');
  const [gsOrg, setGsOrg] = React.useState('');
  const [gsType, setGsType] = React.useState<NewYearGuestType>('STAFF');
  const [gsPhone, setGsPhone] = React.useState('');
  const [gsTable, setGsTable] = React.useState('');
  const [gsNotes, setGsNotes] = React.useState('');

  const scopedEvents = React.useMemo(
    () =>
      filterRecordsByDepartment(newYearEvents, selectedDepartment).filter(
        (e) => festivalFilter === 'ALL' || e.festivalType === festivalFilter
      ),
    [newYearEvents, selectedDepartment, festivalFilter]
  );
  const scopedTasks = React.useMemo(
    () =>
      filterRecordsByDepartment(newYearTasks, selectedDepartment).filter(
        (t) => festivalFilter === 'ALL' || t.festivalType === festivalFilter
      ),
    [newYearTasks, selectedDepartment, festivalFilter]
  );
  const scopedGuests = React.useMemo(
    () =>
      filterRecordsByDepartment(newYearGuests, selectedDepartment).filter(
        (g) => festivalFilter === 'ALL' || g.festivalType === festivalFilter
      ),
    [newYearGuests, selectedDepartment, festivalFilter]
  );
  const activeEmployees = React.useMemo(
    () =>
      employees.filter(
        (e) => e.status === 'ACTIVE' && e.employmentStatus !== 'TERMINATED' && e.employmentStatus !== 'RESIGNED'
      ),
    [employees]
  );

  // KPI metrics
  const laoEventsCount = scopedEvents.filter((e) => e.festivalType === 'LAO_NEW_YEAR').length;
  const intlEventsCount = scopedEvents.filter((e) => e.festivalType === 'INTL_NEW_YEAR').length;
  const totalBudgetPlanned = scopedEvents.reduce((sum, e) => sum + (e.budgetPlannedLak || 0), 0);
  const totalTaskActual = scopedTasks.reduce((sum, t) => sum + (t.actualCostLak || 0), 0);
  const completedTasksCount = scopedTasks.filter((t) => t.status === 'COMPLETED').length;
  const taskReadinessPct =
    scopedTasks.length > 0 ? Math.round((completedTasksCount / scopedTasks.length) * 100) : 0;
  const confirmedGuestsCount = scopedGuests.filter(
    (g) => g.rsvpStatus === 'CONFIRMED' || g.rsvpStatus === 'ATTENDED'
  ).length;

  const eventStatusOptions = React.useMemo(
    () =>
      buildDynamicStatusOptions(scopedEvents, {
        getStatus: (e) => e.status,
        knownStatuses: (Object.keys(EVENT_STATUS_LABELS) as NewYearEventStatus[]).map((k) => ({
          value: k,
          label: isLo ? EVENT_STATUS_LABELS[k].lo : EVENT_STATUS_LABELS[k].en
        })),
        includeZeroCountKnown: true,
        selectedValues: evStatusFilter
      }),
    [scopedEvents, isLo, evStatusFilter]
  );

  const taskStatusOptions = React.useMemo(
    () =>
      buildDynamicStatusOptions(scopedTasks, {
        getStatus: (t) => t.status,
        knownStatuses: (Object.keys(TASK_STATUS_LABELS) as NewYearTaskStatus[]).map((k) => ({
          value: k,
          label: isLo ? TASK_STATUS_LABELS[k].lo : TASK_STATUS_LABELS[k].en
        })),
        includeZeroCountKnown: true,
        selectedValues: tkStatusFilter
      }),
    [scopedTasks, isLo, tkStatusFilter]
  );

  const guestRsvpOptions = React.useMemo(
    () =>
      buildDynamicStatusOptions(scopedGuests, {
        getStatus: (g) => g.rsvpStatus,
        knownStatuses: (Object.keys(RSVP_STATUS_LABELS) as NewYearRsvpStatus[]).map((k) => ({
          value: k,
          label: isLo ? RSVP_STATUS_LABELS[k].lo : RSVP_STATUS_LABELS[k].en
        })),
        includeZeroCountKnown: true,
        selectedValues: gsRsvpFilter
      }),
    [scopedGuests, isLo, gsRsvpFilter]
  );

  // Filtered lists
  const filteredEvents = React.useMemo(() => {
    const q = evSearch.trim().toLowerCase();
    return scopedEvents
      .filter((e) => {
        if (evStatusFilter.length > 0 && !evStatusFilter.includes(e.status)) return false;
        if (!q) return true;
        return (
          e.eventCode.toLowerCase().includes(q) ||
          e.title.toLowerCase().includes(q) ||
          e.venue.toLowerCase().includes(q) ||
          e.leadOrganizerName.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (b.eventDate || '').localeCompare(a.eventDate || ''));
  }, [scopedEvents, evSearch, evStatusFilter]);

  const filteredTasks = React.useMemo(() => {
    const q = tkSearch.trim().toLowerCase();
    return scopedTasks
      .filter((t) => {
        if (tkStatusFilter.length > 0 && !tkStatusFilter.includes(t.status)) return false;
        if (!q) return true;
        return (
          t.taskCode.toLowerCase().includes(q) ||
          t.title.toLowerCase().includes(q) ||
          t.eventTitle.toLowerCase().includes(q) ||
          t.assigneeName.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (a.dueDate || '').localeCompare(b.dueDate || ''));
  }, [scopedTasks, tkSearch, tkStatusFilter]);

  const filteredGuests = React.useMemo(() => {
    const q = gsSearch.trim().toLowerCase();
    return scopedGuests
      .filter((g) => {
        if (gsRsvpFilter.length > 0 && !gsRsvpFilter.includes(g.rsvpStatus)) return false;
        if (!q) return true;
        return (
          g.guestCode.toLowerCase().includes(q) ||
          g.guestName.toLowerCase().includes(q) ||
          g.organizationOrDept.toLowerCase().includes(q) ||
          (g.tableAssignment || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.guestName.localeCompare(b.guestName));
  }, [scopedGuests, gsSearch, gsRsvpFilter]);

  const openNewEventModal = () => {
    const defaultFestival: NewYearFestivalType = festivalFilter === 'INTL_NEW_YEAR' ? 'INTL_NEW_YEAR' : 'LAO_NEW_YEAR';
    setEvFestival(defaultFestival);
    setEvTitle('');
    setEvYear(String(currentYear));
    setEvDate(defaultFestival === 'LAO_NEW_YEAR' ? `${currentYear}-04-12` : `${currentYear}-12-28`);
    setEvStart('08:30');
    setEvEnd('16:00');
    setEvVenue('');
    setEvDeptId(profile.departmentId && profile.departmentId !== 'UNASSIGNED' ? profile.departmentId : units[0]?.departmentId || 'DEPT-ADM');
    setEvLeadEmpId('');
    setEvGuests('120');
    setEvBudgetPlanned('25000000');
    setEvHighlights('');
    setEventModalOpen(true);
  };

  const handleSaveEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!evTitle.trim() || !evVenue.trim()) {
      pushToast('error', isLo ? 'ກະລຸນາປ້ອນຊື່ງານ ແລະ ສະຖານທີ່ຈັດງານ' : 'Please enter event title and venue');
      return;
    }
    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      const id = `nyev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const prefix = evFestival === 'LAO_NEW_YEAR' ? 'PML' : 'INY';
      const eventCode = `${prefix}-${evYear || currentYear}-${String(newYearEvents.length + 1).padStart(2, '0')}`;
      const matchedEmp = activeEmployees.find((emp) => emp.id === evLeadEmpId);
      const leadName = matchedEmp
        ? isLo
          ? matchedEmp.fullNameLo
          : matchedEmp.fullNameEn || matchedEmp.fullNameLo
        : profile.displayName || profile.email;
      const effectiveDept = canManageCommittee ? evDeptId || profile.departmentId : profile.departmentId;

      const payload: NewYearEventRecord = {
        id,
        organizationId: 'LHSE',
        departmentId: effectiveDept,
        eventCode,
        title: evTitle.trim().slice(0, 180),
        festivalType: evFestival,
        eventYear: Math.max(2020, Math.min(2100, Number(evYear) || currentYear)),
        eventDate: evDate || nowIso.slice(0, 10),
        startTime: evStart.slice(0, 10) || '08:30',
        endTime: evEnd.slice(0, 10) || '16:00',
        venue: evVenue.trim().slice(0, 160),
        leadOrganizerName: leadName.slice(0, 120),
        ...(matchedEmp ? { leadEmployeeId: matchedEmp.id } : {}),
        expectedGuests: Math.max(1, Math.min(5000, Number(evGuests) || 50)),
        budgetPlannedLak: Math.max(0, Number(evBudgetPlanned) || 0),
        budgetActualLak: 0,
        ...(evHighlights.trim() ? { programHighlights: evHighlights.trim().slice(0, 1000) } : {}),
        status: 'PLANNING',
        createdAt: nowIso,
        createdBy: profile.uid,
        version: 1
      };

      await saveScopedDoc('new_year_events', id, payload as unknown as Record<string, unknown>);
      await writeAuditLog(profile, 'NEW_YEAR_EVENT_CREATED', 'NEW_YEAR_EVENT', id, 'SUCCESS', `${eventCode}: ${payload.title}`);
      pushToast('success', isLo ? `ສ້າງແຜນງານ ${eventCode} ສຳເລັດ` : `Event plan ${eventCode} created`);
      setEventModalOpen(false);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : isLo ? 'ບໍ່ສາມາດບັນທຶກໄດ້' : 'Failed to save event');
    } finally {
      setSaving(false);
    }
  };

  const handleTransitionEvent = async (ev: NewYearEventRecord, nextStatus: NewYearEventStatus) => {
    setSaving(true);
    try {
      await updateScopedDoc('new_year_events', ev.id, {
        status: nextStatus,
        updatedAt: new Date().toISOString(),
        version: (ev.version || 1) + 1
      });
      await writeAuditLog(profile, `NEW_YEAR_EVENT_${nextStatus}`, 'NEW_YEAR_EVENT', ev.id, 'SUCCESS', ev.eventCode);
      pushToast(
        'success',
        isLo
          ? `ອັບເດດ ${ev.eventCode} ເປັນ "${EVENT_STATUS_LABELS[nextStatus].lo}"`
          : `Updated ${ev.eventCode} to ${EVENT_STATUS_LABELS[nextStatus].en}`
      );
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : isLo ? 'ບໍ່ສາມາດອັບເດດໄດ້' : 'Update failed');
    } finally {
      setSaving(false);
    }
  };

  const openNewTaskModal = () => {
    const firstEv = scopedEvents[0];
    setTkEventId(firstEv?.id || '');
    setTkFestival(firstEv?.festivalType || (festivalFilter === 'INTL_NEW_YEAR' ? 'INTL_NEW_YEAR' : 'LAO_NEW_YEAR'));
    setTkCategory('BACI_CEREMONY');
    setTkTitle('');
    setTkAssigneeEmpId('');
    setTkDeptId(profile.departmentId && profile.departmentId !== 'UNASSIGNED' ? profile.departmentId : units[0]?.departmentId || 'DEPT-ADM');
    setTkDueDate(new Date().toISOString().slice(0, 10));
    setTkEstCost('0');
    setTkActualCost('0');
    setTkNotes('');
    setTaskModalOpen(true);
  };

  const handleSaveTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tkTitle.trim()) {
      pushToast('error', isLo ? 'ກະລຸນາປ້ອນຊື່ໜ້າວຽກກະກຽມ' : 'Please enter preparation task title');
      return;
    }
    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      const id = `nytk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const taskCode = `NYT-${String(newYearTasks.length + 1).padStart(3, '0')}`;
      const matchedEvent = newYearEvents.find((ev) => ev.id === tkEventId);
      const matchedEmp = activeEmployees.find((emp) => emp.id === tkAssigneeEmpId);
      const assigneeName = matchedEmp
        ? isLo
          ? matchedEmp.fullNameLo
          : matchedEmp.fullNameEn || matchedEmp.fullNameLo
        : profile.displayName || profile.email;
      const effectiveDept = canManageCommittee ? tkDeptId || profile.departmentId : profile.departmentId;

      const payload: NewYearTaskRecord = {
        id,
        organizationId: 'LHSE',
        departmentId: effectiveDept,
        taskCode,
        eventId: matchedEvent ? matchedEvent.id : 'GENERAL',
        eventTitle: (matchedEvent?.title || (isLo ? 'ງານປີໃໝ່ອົງກອນ' : 'Annual New Year Event')).slice(0, 180),
        festivalType: matchedEvent?.festivalType || tkFestival,
        category: tkCategory,
        title: tkTitle.trim().slice(0, 180),
        assigneeName: assigneeName.slice(0, 120),
        ...(matchedEmp ? { assigneeEmployeeId: matchedEmp.id } : {}),
        dueDate: tkDueDate || nowIso.slice(0, 10),
        estimatedCostLak: Math.max(0, Number(tkEstCost) || 0),
        actualCostLak: Math.max(0, Number(tkActualCost) || 0),
        status: 'PENDING',
        ...(tkNotes.trim() ? { notes: tkNotes.trim().slice(0, 600) } : {}),
        createdAt: nowIso,
        createdBy: profile.uid,
        version: 1
      };

      await saveScopedDoc('new_year_tasks', id, payload as unknown as Record<string, unknown>);
      await writeAuditLog(profile, 'NEW_YEAR_TASK_CREATED', 'NEW_YEAR_TASK', id, 'SUCCESS', taskCode);
      pushToast('success', isLo ? `ບັນທຶກໜ້າວຽກ ${taskCode} ສຳເລັດ` : `Task ${taskCode} saved`);
      setTaskModalOpen(false);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : isLo ? 'ບໍ່ສາມາດບັນທຶກໄດ້' : 'Failed to save task');
    } finally {
      setSaving(false);
    }
  };

  const handleTransitionTask = async (task: NewYearTaskRecord, nextStatus: NewYearTaskStatus) => {
    setSaving(true);
    try {
      await updateScopedDoc('new_year_tasks', task.id, {
        status: nextStatus,
        updatedAt: new Date().toISOString(),
        version: (task.version || 1) + 1
      });
      await writeAuditLog(profile, `NEW_YEAR_TASK_${nextStatus}`, 'NEW_YEAR_TASK', task.id, 'SUCCESS', task.taskCode);
      pushToast('success', isLo ? `ອັບເດດ ${task.taskCode} ສຳເລັດ` : `Updated ${task.taskCode}`);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : isLo ? 'ບໍ່ສາມາດອັບເດດໄດ້' : 'Update failed');
    } finally {
      setSaving(false);
    }
  };

  const openNewGuestModal = () => {
    const firstEv = scopedEvents[0];
    setGsEventId(firstEv?.id || '');
    setGsFestival(firstEv?.festivalType || (festivalFilter === 'INTL_NEW_YEAR' ? 'INTL_NEW_YEAR' : 'LAO_NEW_YEAR'));
    setGsName('');
    setGsOrg('');
    setGsType('VIP_EXECUTIVE');
    setGsPhone('');
    setGsTable('');
    setGsNotes('');
    setGuestModalOpen(true);
  };

  const handleSaveGuest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!gsName.trim() || !gsOrg.trim()) {
      pushToast('error', isLo ? 'ກະລຸນາປ້ອນຊື່ແຂກ ແລະ ພາກສ່ວນ/ພະແນກ' : 'Please enter guest name and organization/department');
      return;
    }
    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      const id = `nygs-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const guestCode = `GST-${String(newYearGuests.length + 1).padStart(3, '0')}`;
      const matchedEvent = newYearEvents.find((ev) => ev.id === gsEventId);

      const payload: NewYearGuestRecord = {
        id,
        organizationId: 'LHSE',
        departmentId: profile.departmentId && profile.departmentId !== 'UNASSIGNED' ? profile.departmentId : 'DEPT-ADM',
        guestCode,
        eventId: matchedEvent ? matchedEvent.id : 'GENERAL',
        eventTitle: (matchedEvent?.title || (isLo ? 'ງານປີໃໝ່ອົງກອນ' : 'Annual New Year Event')).slice(0, 180),
        festivalType: matchedEvent?.festivalType || gsFestival,
        guestName: gsName.trim().slice(0, 120),
        organizationOrDept: gsOrg.trim().slice(0, 140),
        guestType: gsType,
        ...(gsPhone.trim() ? { phone: gsPhone.trim().slice(0, 32) } : {}),
        rsvpStatus: 'INVITED',
        ...(gsTable.trim() ? { tableAssignment: gsTable.trim().slice(0, 40) } : {}),
        ...(gsNotes.trim() ? { notes: gsNotes.trim().slice(0, 400) } : {}),
        createdAt: nowIso,
        createdBy: profile.uid,
        version: 1
      };

      await saveScopedDoc('new_year_guests', id, payload as unknown as Record<string, unknown>);
      await writeAuditLog(profile, 'NEW_YEAR_GUEST_ADDED', 'NEW_YEAR_GUEST', id, 'SUCCESS', `${guestCode}: ${payload.guestName}`);
      pushToast('success', isLo ? `ເພີ່ມລາຍຊື່ແຂກ ${payload.guestName} ສຳເລັດ` : `Guest ${payload.guestName} added`);
      setGuestModalOpen(false);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : isLo ? 'ບໍ່ສາມາດບັນທຶກໄດ້' : 'Failed to save guest');
    } finally {
      setSaving(false);
    }
  };

  const handleTransitionGuest = async (guest: NewYearGuestRecord, nextRsvp: NewYearRsvpStatus) => {
    setSaving(true);
    try {
      await updateScopedDoc('new_year_guests', guest.id, {
        rsvpStatus: nextRsvp,
        updatedAt: new Date().toISOString(),
        version: (guest.version || 1) + 1
      });
      await writeAuditLog(profile, `NEW_YEAR_GUEST_${nextRsvp}`, 'NEW_YEAR_GUEST', guest.id, 'SUCCESS', guest.guestCode);
      pushToast('success', isLo ? `ອັບເດດສະຖານະ ${guest.guestName} ສຳເລັດ` : `Updated ${guest.guestName}`);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : isLo ? 'ບໍ່ສາມາດອັບເດດໄດ້' : 'Update failed');
    } finally {
      setSaving(false);
    }
  };

  const handleBulkEventStatus = async (selected: NewYearEventRecord[], nextStatusRaw: string) => {
    const nextStatus = nextStatusRaw as NewYearEventStatus;
    const nowIso = new Date().toISOString();
    const result = await executeBulkStatusUpdate({
      records: selected,
      targetStatus: nextStatus,
      getId: (r) => r.id,
      getCurrentStatus: (r) => r.status,
      updateRecord: async (ev) => {
        await updateScopedDoc('new_year_events', ev.id, {
          status: nextStatus,
          updatedAt: nowIso,
          version: (ev.version || 1) + 1
        });
      }
    });
    if (result.updatedIds.length > 0) {
      await writeAuditLog(
        profile,
        `NEW_YEAR_EVENT_BULK_${nextStatus}`,
        'NEW_YEAR_EVENT',
        result.updatedIds.slice(0, 8).join(','),
        'SUCCESS',
        `Bulk updated ${result.updatedIds.length} New Year events to ${nextStatus}`
      );
    }
    const label = isLo ? EVENT_STATUS_LABELS[nextStatus]?.lo : EVENT_STATUS_LABELS[nextStatus]?.en;
    const feedback = formatBulkStatusResultMessage(result, label || nextStatus, lang);
    pushToast(feedback.tone, feedback.message);
  };

  const handleBulkTaskStatus = async (selected: NewYearTaskRecord[], nextStatusRaw: string) => {
    const nextStatus = nextStatusRaw as NewYearTaskStatus;
    const nowIso = new Date().toISOString();
    const result = await executeBulkStatusUpdate({
      records: selected,
      targetStatus: nextStatus,
      getId: (r) => r.id,
      getCurrentStatus: (r) => r.status,
      updateRecord: async (task) => {
        await updateScopedDoc('new_year_tasks', task.id, {
          status: nextStatus,
          updatedAt: nowIso,
          version: (task.version || 1) + 1
        });
      }
    });
    if (result.updatedIds.length > 0) {
      await writeAuditLog(
        profile,
        `NEW_YEAR_TASK_BULK_${nextStatus}`,
        'NEW_YEAR_TASK',
        result.updatedIds.slice(0, 8).join(','),
        'SUCCESS',
        `Bulk updated ${result.updatedIds.length} New Year tasks to ${nextStatus}`
      );
    }
    const label = isLo ? TASK_STATUS_LABELS[nextStatus]?.lo : TASK_STATUS_LABELS[nextStatus]?.en;
    const feedback = formatBulkStatusResultMessage(result, label || nextStatus, lang);
    pushToast(feedback.tone, feedback.message);
  };

  const handleBulkGuestRsvp = async (selected: NewYearGuestRecord[], nextRsvpRaw: string) => {
    const nextRsvp = nextRsvpRaw as NewYearRsvpStatus;
    const nowIso = new Date().toISOString();
    const result = await executeBulkStatusUpdate({
      records: selected,
      targetStatus: nextRsvp,
      getId: (r) => r.id,
      getCurrentStatus: (r) => r.rsvpStatus,
      updateRecord: async (guest) => {
        await updateScopedDoc('new_year_guests', guest.id, {
          rsvpStatus: nextRsvp,
          updatedAt: nowIso,
          version: (guest.version || 1) + 1
        });
      }
    });
    if (result.updatedIds.length > 0) {
      await writeAuditLog(
        profile,
        `NEW_YEAR_GUEST_BULK_${nextRsvp}`,
        'NEW_YEAR_GUEST',
        result.updatedIds.slice(0, 8).join(','),
        'SUCCESS',
        `Bulk updated ${result.updatedIds.length} New Year guests RSVP to ${nextRsvp}`
      );
    }
    const label = isLo ? RSVP_STATUS_LABELS[nextRsvp]?.lo : RSVP_STATUS_LABELS[nextRsvp]?.en;
    const feedback = formatBulkStatusResultMessage(result, label || nextRsvp, lang);
    pushToast(feedback.tone, feedback.message);
  };

  const eventColumns: Array<ColumnDef<NewYearEventRecord>> = [
    {
      key: 'code',
      header: isLo ? 'ລະຫັດ & ວັນຈັດງານ' : 'Code & Date',
      sortValue: (r) => r.eventDate,
      render: (r) => (
        <div className="space-y-0.5">
          <div className="font-mono-tabular text-xs font-bold text-[#C2410C] dark:text-amber-400">{r.eventCode}</div>
          <div className="font-mono-tabular text-[11px] text-slate-600 dark:text-slate-300">
            {r.eventDate} · {r.startTime}–{r.endTime}
          </div>
        </div>
      )
    },
    {
      key: 'title',
      header: isLo ? 'ຊື່ງານ & ປະເພດບຸນປີໃໝ່' : 'Event & Festival',
      sortValue: (r) => r.title,
      render: (r) => {
        const fest = FESTIVAL_LABELS[r.festivalType];
        return (
          <div className="space-y-0.5 max-w-md">
            <div className="text-xs font-semibold text-slate-900 dark:text-white">{r.title}</div>
            <div className={`text-[11px] font-semibold ${fest?.badgeClass || ''}`}>
              {isLo ? fest?.lo : fest?.en} · {r.venue}
            </div>
            {r.programHighlights && (
              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{r.programHighlights}</div>
            )}
          </div>
        );
      }
    },
    {
      key: 'lead',
      header: isLo ? 'ຜູ້ຮັບຜິດຊອບ & ຈຳນວນແຂກ' : 'Lead & Guests',
      sortValue: (r) => r.leadOrganizerName,
      render: (r) => (
        <div className="space-y-0.5">
          <div className="text-xs font-medium text-slate-800 dark:text-slate-200">{r.leadOrganizerName}</div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            {formatDepartmentCode(r.departmentId)} · {r.expectedGuests} {isLo ? 'ທ່ານ' : 'guests'}
          </div>
        </div>
      )
    },
    {
      key: 'budget',
      header: isLo ? 'ງົບປະມານແຜນ' : 'Planned Budget',
      sortValue: (r) => r.budgetPlannedLak,
      render: (r) => (
        <span className="font-mono-tabular text-xs font-semibold text-slate-900 dark:text-white">
          {formatCurrencyLak(r.budgetPlannedLak, lang)}
        </span>
      )
    },
    {
      key: 'status',
      header: isLo ? 'ສະຖານະ' : 'Status',
      sortValue: (r) => r.status,
      render: (r) => (
        <StatusBadge
          status={r.status}
          label={isLo ? EVENT_STATUS_LABELS[r.status]?.lo : EVENT_STATUS_LABELS[r.status]?.en}
        />
      )
    },
    {
      key: 'actions',
      header: isLo ? 'ດຳເນີນການ' : 'Actions',
      render: (r) => {
        if (!canManageCommittee || r.status === 'COMPLETED' || r.status === 'CANCELLED') {
          return <span className="text-[11px] text-slate-400">—</span>;
        }
        return (
          <div className="flex flex-wrap items-center gap-1.5">
            {r.status === 'PLANNING' && (
              <Button size="sm" variant="secondary" disabled={saving} onClick={() => void handleTransitionEvent(r, 'APPROVED')}>
                {isLo ? 'ອະນຸມັດ' : 'Approve'}
              </Button>
            )}
            {r.status === 'APPROVED' && (
              <Button size="sm" variant="secondary" disabled={saving} onClick={() => void handleTransitionEvent(r, 'IN_PROGRESS')}>
                {isLo ? 'ເລີ່ມຈັດງານ' : 'Start'}
              </Button>
            )}
            <Button size="sm" variant="primary" disabled={saving} onClick={() => void handleTransitionEvent(r, 'COMPLETED')}>
              {isLo ? 'ສຳເລັດ' : 'Complete'}
            </Button>
          </div>
        );
      }
    }
  ];

  const taskColumns: Array<ColumnDef<NewYearTaskRecord>> = [
    {
      key: 'code',
      header: isLo ? 'ລະຫັດ & ກຳນົດ' : 'Code & Due',
      sortValue: (r) => r.dueDate,
      render: (r) => (
        <div className="space-y-0.5">
          <div className="font-mono-tabular text-xs font-bold text-[#0755AD] dark:text-sky-400">{r.taskCode}</div>
          <div className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400">{r.dueDate}</div>
        </div>
      )
    },
    {
      key: 'title',
      header: isLo ? 'ລາຍການກະກຽມ & ໝວດວຽກ' : 'Task & Category',
      sortValue: (r) => r.title,
      render: (r) => (
        <div className="space-y-0.5 max-w-md">
          <div className="text-xs font-semibold text-slate-900 dark:text-white">{r.title}</div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            {isLo ? TASK_CATEGORY_LABELS[r.category]?.lo : TASK_CATEGORY_LABELS[r.category]?.en} · {r.eventTitle}
          </div>
        </div>
      )
    },
    {
      key: 'assignee',
      header: isLo ? 'ຜູ້ຮັບຜິດຊອບ' : 'Assignee',
      sortValue: (r) => r.assigneeName,
      render: (r) => (
        <div className="space-y-0.5">
          <div className="text-xs font-medium text-slate-800 dark:text-slate-200">{r.assigneeName}</div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">{formatDepartmentCode(r.departmentId)}</div>
        </div>
      )
    },
    {
      key: 'cost',
      header: isLo ? 'ຄາດຄະເນ / ຈ່າຍຕົວຈິງ' : 'Est. / Actual Cost',
      sortValue: (r) => r.estimatedCostLak,
      render: (r) => (
        <div className="space-y-0.5 font-mono-tabular text-xs">
          <div className="font-semibold text-slate-900 dark:text-white">{formatCurrencyLak(r.estimatedCostLak, lang)}</div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            {isLo ? 'ຕົວຈິງ:' : 'Actual:'} {formatCurrencyLak(r.actualCostLak, lang)}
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
          status={r.status}
          label={isLo ? TASK_STATUS_LABELS[r.status]?.lo : TASK_STATUS_LABELS[r.status]?.en}
        />
      )
    },
    {
      key: 'actions',
      header: isLo ? 'ອັບເດດ' : 'Update',
      render: (r) => {
        const canEdit = canManageCommittee || r.createdBy === profile.uid;
        if (!canEdit || r.status === 'COMPLETED' || r.status === 'CANCELLED') {
          return <span className="text-[11px] text-slate-400">—</span>;
        }
        return (
          <div className="flex flex-wrap items-center gap-1.5">
            {r.status === 'PENDING' && (
              <Button size="sm" variant="secondary" disabled={saving} onClick={() => void handleTransitionTask(r, 'IN_PROGRESS')}>
                {isLo ? 'ກຳລັງເຮັດ' : 'Start'}
              </Button>
            )}
            <Button size="sm" variant="primary" disabled={saving} onClick={() => void handleTransitionTask(r, 'COMPLETED')}>
              {isLo ? 'ສຳເລັດ' : 'Done'}
            </Button>
          </div>
        );
      }
    }
  ];

  const guestColumns: Array<ColumnDef<NewYearGuestRecord>> = [
    {
      key: 'code',
      header: isLo ? 'ລະຫັດ' : 'Code',
      sortValue: (r) => r.guestCode,
      render: (r) => (
        <span className="font-mono-tabular text-xs font-bold text-[#0755AD] dark:text-sky-400">{r.guestCode}</span>
      )
    },
    {
      key: 'name',
      header: isLo ? 'ຊື່ແຂກ & ພາກສ່ວນ' : 'Guest & Organization',
      sortValue: (r) => r.guestName,
      render: (r) => (
        <div className="space-y-0.5">
          <div className="text-xs font-semibold text-slate-900 dark:text-white">{r.guestName}</div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            {r.organizationOrDept} · {isLo ? GUEST_TYPE_LABELS[r.guestType]?.lo : GUEST_TYPE_LABELS[r.guestType]?.en}
          </div>
        </div>
      )
    },
    {
      key: 'event',
      header: isLo ? 'ງານ & ໂຕະນັ່ງ' : 'Event & Table',
      sortValue: (r) => r.eventTitle,
      render: (r) => (
        <div className="space-y-0.5">
          <div className="text-xs text-slate-800 dark:text-slate-200">{r.eventTitle}</div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            {r.tableAssignment ? `${isLo ? 'ໂຕະ' : 'Table'} ${r.tableAssignment}` : '—'}
          </div>
        </div>
      )
    },
    {
      key: 'rsvp',
      header: isLo ? 'ສະຖານະເຂົ້າຮ່ວມ' : 'RSVP Status',
      sortValue: (r) => r.rsvpStatus,
      render: (r) => (
        <StatusBadge
          status={r.rsvpStatus}
          label={isLo ? RSVP_STATUS_LABELS[r.rsvpStatus]?.lo : RSVP_STATUS_LABELS[r.rsvpStatus]?.en}
        />
      )
    },
    {
      key: 'actions',
      header: isLo ? 'ເຊັກອິນ / ຢືນຢັນ' : 'Check-in',
      render: (r) => {
        const canEdit = canManageCommittee || r.createdBy === profile.uid;
        if (!canEdit || r.rsvpStatus === 'ATTENDED') {
          return <span className="text-[11px] text-slate-400">—</span>;
        }
        return (
          <div className="flex flex-wrap items-center gap-1.5">
            {r.rsvpStatus === 'INVITED' && (
              <Button size="sm" variant="secondary" disabled={saving} onClick={() => void handleTransitionGuest(r, 'CONFIRMED')}>
                {isLo ? 'ຢືນຢັນ' : 'Confirm'}
              </Button>
            )}
            <Button size="sm" variant="primary" disabled={saving} onClick={() => void handleTransitionGuest(r, 'ATTENDED')}>
              {isLo ? 'ເຂົ້າຮ່ວມແລ້ວ' : 'Checked In'}
            </Button>
          </div>
        );
      }
    }
  ];

  const handleExportCurrentTab = () => {
    if (activeTab === 'events') {
      exportRowsToCsv(
        'lhse_new_year_events.csv',
        ['EventCode', 'Festival', 'Title', 'Date', 'Time', 'Venue', 'Lead', 'ExpectedGuests', 'PlannedBudgetLak', 'Status'],
        filteredEvents.map((e) => [
          e.eventCode,
          e.festivalType,
          e.title,
          e.eventDate,
          `${e.startTime}-${e.endTime}`,
          e.venue,
          e.leadOrganizerName,
          e.expectedGuests,
          e.budgetPlannedLak,
          e.status
        ])
      );
    } else if (activeTab === 'tasks') {
      exportRowsToCsv(
        'lhse_new_year_tasks.csv',
        ['TaskCode', 'Festival', 'Event', 'Category', 'Title', 'Assignee', 'DueDate', 'EstimatedCostLak', 'ActualCostLak', 'Status'],
        filteredTasks.map((t) => [
          t.taskCode,
          t.festivalType,
          t.eventTitle,
          t.category,
          t.title,
          t.assigneeName,
          t.dueDate,
          t.estimatedCostLak,
          t.actualCostLak,
          t.status
        ])
      );
    } else {
      exportRowsToCsv(
        'lhse_new_year_guests.csv',
        ['GuestCode', 'Event', 'GuestName', 'Organization', 'GuestType', 'Table', 'RSVP'],
        filteredGuests.map((g) => [
          g.guestCode,
          g.eventTitle,
          g.guestName,
          g.organizationOrDept,
          g.guestType,
          g.tableAssignment || '',
          g.rsvpStatus
        ])
      );
    }
  };

  return (
    <div className="space-y-5">
      <ModuleBanner
        icon={<PartyPopper className="w-5 h-5" />}
        tone="amber"
        title={isLo ? 'ວຽກຈັດງານປີໃໝ່ລາວ ແລະ ປີໃໝ່ສາກົນ' : 'Lao & International New Year Events'}
        subtitle={
          isLo
            ? 'ວາງແຜນຈັດງານບຸນປີໃໝ່ລາວ (ບາສີສູ່ຂວັນ, ຫົດນ້ຳພະ, ງານລ້ຽງ) ແລະ ປີໃໝ່ສາກົນ, ຄຸ້ມຄອງງົບປະມານ, ການກະກຽມ ແລະ ລາຍຊື່ແຂກ'
            : 'Coordinate Pi Mai Lao (Baci & blessing ceremonies) and International New Year celebrations, budgets, committee tasks, and guest RSVP lists'
        }
        rightContent={
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={festivalFilter}
              onChange={(e) => setFestivalFilter(e.target.value as 'ALL' | NewYearFestivalType)}
              options={[
                { value: 'ALL', label: isLo ? 'ທັງປີໃໝ່ລາວ & ສາກົນ' : 'Both Festivals' },
                { value: 'LAO_NEW_YEAR', label: isLo ? 'ສະເພາະ ປີໃໝ່ລາວ' : 'Lao New Year Only' },
                { value: 'INTL_NEW_YEAR', label: isLo ? 'ສະເພາະ ປີໃໝ່ສາກົນ' : 'International New Year Only' }
              ]}
            />
            <Button variant="secondary" size="sm" onClick={handleExportCurrentTab}>
              <Download className="w-4 h-4 mr-1.5" />
              {isLo ? 'ສົ່ງອອກ CSV' : 'Export CSV'}
            </Button>
            {activeTab === 'events' && canContribute && (
              <Button variant="primary" size="sm" onClick={openNewEventModal}>
                <Plus className="w-4 h-4 mr-1.5" />
                {isLo ? 'ສ້າງແຜນງານປີໃໝ່' : 'New Event Plan'}
              </Button>
            )}
            {activeTab === 'tasks' && canContribute && (
              <Button variant="primary" size="sm" onClick={openNewTaskModal}>
                <Plus className="w-4 h-4 mr-1.5" />
                {isLo ? 'ເພີ່ມໜ້າວຽກກະກຽມ' : 'Add Checklist Task'}
              </Button>
            )}
            {activeTab === 'guests' && canContribute && (
              <Button variant="primary" size="sm" onClick={openNewGuestModal}>
                <Plus className="w-4 h-4 mr-1.5" />
                {isLo ? 'ເພີ່ມລາຍຊື່ແຂກ' : 'Add Guest'}
              </Button>
            )}
          </div>
        }
      />

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <KpiCard
          title={isLo ? 'ແຜນງານປີໃໝ່ທັງໝົດ' : 'Planned Events'}
          value={scopedEvents.length}
          subtitle={
            isLo
              ? `ປີໃໝ່ລາວ ${laoEventsCount} · ປີໃໝ່ສາກົນ ${intlEventsCount}`
              : `${laoEventsCount} Lao NY · ${intlEventsCount} Intl NY`
          }
          icon={<CalendarHeart className="w-4 h-4" />}
          tone="warning"
        />
        <KpiCard
          title={isLo ? 'ງົບປະມານແຜນລວມ' : 'Total Planned Budget'}
          value={formatCurrencyLak(totalBudgetPlanned, lang)}
          subtitle={
            isLo
              ? `ຈ່າຍຕົວຈິງຕາມໜ້າວຽກ ${formatCurrencyLak(totalTaskActual, lang)}`
              : `Task spend ${formatCurrencyLak(totalTaskActual, lang)}`
          }
          icon={<Banknote className="w-4 h-4" />}
          tone="primary"
        />
        <KpiCard
          title={isLo ? 'ຄວາມພ້ອມການກະກຽມ' : 'Preparation Readiness'}
          value={`${taskReadinessPct}%`}
          subtitle={
            isLo
              ? `ສຳເລັດ ${completedTasksCount} / ${scopedTasks.length} ໜ້າວຽກ`
              : `${completedTasksCount} of ${scopedTasks.length} tasks done`
          }
          icon={<ClipboardList className="w-4 h-4" />}
          tone="success"
        />
        <KpiCard
          title={isLo ? 'ແຂກຢືນຢັນ / ເຂົ້າຮ່ວມ' : 'Confirmed Guests'}
          value={`${confirmedGuestsCount}/${scopedGuests.length}`}
          subtitle={isLo ? 'ລາຍຊື່ແຂກຖືກເຊີນທັງໝົດ' : 'Across all invited guests'}
          icon={<Users className="w-4 h-4" />}
          tone="teal"
        />
      </div>

      {/* Tabs & Tables */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 space-y-4">
        <Tabs
          activeId={activeTab}
          onChange={(id) => setActiveTab(id as 'events' | 'tasks' | 'guests')}
          items={[
            {
              id: 'events',
              label: isLo
                ? `ແຜນງານ & ກຳນົດການ (${scopedEvents.length})`
                : `Event Plans & Programs (${scopedEvents.length})`
            },
            {
              id: 'tasks',
              label: isLo
                ? `ງົບປະມານ & ການກະກຽມ (${scopedTasks.length})`
                : `Budget & Preparation (${scopedTasks.length})`
            },
            {
              id: 'guests',
              label: isLo
                ? `ແຂກຖືກເຊີນ & ເຊັກອິນ (${scopedGuests.length})`
                : `Guest List & RSVP (${scopedGuests.length})`
            }
          ]}
        />

        {activeTab === 'events' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={evSearch}
                  onChange={(e) => setEvSearch(e.target.value)}
                  placeholder={isLo ? 'ຄົ້ນຫາຊື່ງານ, ສະຖານທີ່, ຜູ້ຮັບຜິດຊອບ...' : 'Search event title, venue, organizer...'}
                  className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>
              <MultiSelectStatusFilter
                align="right"
                options={eventStatusOptions}
                selectedValues={evStatusFilter}
                onChange={(vals) => setEvStatusFilter(vals as NewYearEventStatus[])}
                allLabel={isLo ? 'ທຸກສະຖານະ' : 'All Statuses'}
              />
            </div>

            <DataTable
              columns={eventColumns}
              data={filteredEvents}
              keyExtractor={(r) => r.id}
              hideAutoStatusFilter
              bulkStatusAction={{
                enabled: canManageCommittee,
                options: (Object.keys(EVENT_STATUS_LABELS) as NewYearEventStatus[]).map((k) => ({
                  value: k,
                  label: isLo ? EVENT_STATUS_LABELS[k].lo : EVENT_STATUS_LABELS[k].en
                })),
                getRowStatus: (r) => r.status,
                onApplyStatus: handleBulkEventStatus
              }}
              emptyTitle={
                isLo
                  ? 'ຍັງບໍ່ມີແຜນຈັດງານປີໃໝ່ — ກົດ "ສ້າງແຜນງານປີໃໝ່" ເພື່ອເລີ່ມວາງແຜນປີໃໝ່ລາວ ຫຼື ປີໃໝ່ສາກົນ'
                  : 'No New Year event plans yet — click "New Event Plan" to start planning.'
              }
            />
          </div>
        )}

        {activeTab === 'tasks' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={tkSearch}
                  onChange={(e) => setTkSearch(e.target.value)}
                  placeholder={isLo ? 'ຄົ້ນຫາລາຍການກະກຽມ, ຜູ້ຮັບຜິດຊອບ...' : 'Search preparation task, assignee...'}
                  className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>
              <MultiSelectStatusFilter
                align="right"
                options={taskStatusOptions}
                selectedValues={tkStatusFilter}
                onChange={(vals) => setTkStatusFilter(vals as NewYearTaskStatus[])}
                allLabel={isLo ? 'ທຸກສະຖານະ' : 'All Statuses'}
              />
            </div>

            <DataTable
              columns={taskColumns}
              data={filteredTasks}
              keyExtractor={(r) => r.id}
              hideAutoStatusFilter
              bulkStatusAction={{
                enabled: canContribute,
                isRowSelectable: (r) => canManageCommittee || r.createdBy === profile.uid,
                options: (Object.keys(TASK_STATUS_LABELS) as NewYearTaskStatus[]).map((k) => ({
                  value: k,
                  label: isLo ? TASK_STATUS_LABELS[k].lo : TASK_STATUS_LABELS[k].en
                })),
                getRowStatus: (r) => r.status,
                onApplyStatus: handleBulkTaskStatus
              }}
              emptyTitle={
                isLo
                  ? 'ຍັງບໍ່ມີລາຍການກະກຽມ — ກົດ "ເພີ່ມໜ້າວຽກກະກຽມ" (ພາຂວັນບາສີ, ອາຫານ, ຂອງຂວັນ, ເວທີ)'
                  : 'No preparation tasks yet — add Baci ceremony, banquet, stage, or gift items.'
              }
            />
          </div>
        )}

        {activeTab === 'guests' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={gsSearch}
                  onChange={(e) => setGsSearch(e.target.value)}
                  placeholder={isLo ? 'ຄົ້ນຫາຊື່ແຂກ, ພາກສ່ວນ, ໂຕະນັ່ງ...' : 'Search guest name, org, table...'}
                  className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>
              <MultiSelectStatusFilter
                align="right"
                options={guestRsvpOptions}
                selectedValues={gsRsvpFilter}
                onChange={(vals) => setGsRsvpFilter(vals as NewYearRsvpStatus[])}
                allLabel={isLo ? 'ທຸກສະຖານະ RSVP' : 'All RSVP Statuses'}
              />
            </div>

            <DataTable
              columns={guestColumns}
              data={filteredGuests}
              keyExtractor={(r) => r.id}
              hideAutoStatusFilter
              bulkStatusAction={{
                enabled: canContribute,
                isRowSelectable: (r) => canManageCommittee || r.createdBy === profile.uid,
                options: (Object.keys(RSVP_STATUS_LABELS) as NewYearRsvpStatus[]).map((k) => ({
                  value: k,
                  label: isLo ? RSVP_STATUS_LABELS[k].lo : RSVP_STATUS_LABELS[k].en
                })),
                getRowStatus: (r) => r.rsvpStatus,
                onApplyStatus: handleBulkGuestRsvp
              }}
              emptyTitle={
                isLo
                  ? 'ຍັງບໍ່ມີລາຍຊື່ແຂກຖືກເຊີນ — ກົດ "ເພີ່ມລາຍຊື່ແຂກ" ເພື່ອບັນທຶກແຂກ VIP ແລະ ພະນັກງານ'
                  : 'No guests listed yet — click "Add Guest" to build the invitation list.'
              }
            />
          </div>
        )}
      </div>

      {/* Modal: New Event Plan */}
      <Modal
        open={eventModalOpen}
        onClose={() => setEventModalOpen(false)}
        title={isLo ? 'ສ້າງແຜນຈັດງານປີໃໝ່ລາວ / ປີໃໝ່ສາກົນ' : 'Create New Year Event Plan'}
        maxWidth="max-w-2xl"
      >
        <form onSubmit={(e) => void handleSaveEvent(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select
              label={isLo ? 'ປະເພດບຸນປີໃໝ່ *' : 'Festival Type *'}
              value={evFestival}
              onChange={(e) => setEvFestival(e.target.value as NewYearFestivalType)}
              options={[
                { value: 'LAO_NEW_YEAR', label: isLo ? FESTIVAL_LABELS.LAO_NEW_YEAR.lo : FESTIVAL_LABELS.LAO_NEW_YEAR.en },
                { value: 'INTL_NEW_YEAR', label: isLo ? FESTIVAL_LABELS.INTL_NEW_YEAR.lo : FESTIVAL_LABELS.INTL_NEW_YEAR.en }
              ]}
            />
            <Input
              type="number"
              min={2020}
              max={2100}
              label={isLo ? 'ປີຈັດງານ' : 'Event Year'}
              value={evYear}
              onChange={(e) => setEvYear(e.target.value)}
            />
          </div>
          <Input
            label={isLo ? 'ຊື່ງານ / ຫົວຂໍ້ *' : 'Event Title *'}
            value={evTitle}
            onChange={(e) => setEvTitle(e.target.value)}
            placeholder={
              evFestival === 'LAO_NEW_YEAR'
                ? isLo
                  ? 'ພິທີບາສີສູ່ຂວັນ ແລະ ສະເຫຼີມສະຫຼອງບຸນປີໃໝ່ລາວ ປະຈຳປີ'
                  : 'Annual Pi Mai Lao Baci Ceremony & Staff Celebration'
                : isLo
                ? 'ງານລ້ຽງສົ່ງທ້າຍປີເກົ່າ ຕ້ອນຮັບປີໃໝ່ສາກົນ LHSE'
                : 'LHSE International New Year Gala Dinner'
            }
            maxLength={180}
            required
          />
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Input
              type="date"
              label={isLo ? 'ວັນທີຈັດງານ *' : 'Event Date *'}
              value={evDate}
              onChange={(e) => setEvDate(e.target.value)}
              required
            />
            <Input
              type="time"
              label={isLo ? 'ເວລາເລີ່ມ' : 'Start Time'}
              value={evStart}
              onChange={(e) => setEvStart(e.target.value)}
            />
            <Input
              type="time"
              label={isLo ? 'ເວລາສິ້ນສຸດ' : 'End Time'}
              value={evEnd}
              onChange={(e) => setEvEnd(e.target.value)}
            />
          </div>
          <Input
            label={isLo ? 'ສະຖານທີ່ຈັດງານ *' : 'Venue *'}
            value={evVenue}
            onChange={(e) => setEvVenue(e.target.value)}
            placeholder={isLo ? 'ຫ້ອງປະຊຸມໃຫຍ່ ສຳນັກງານ LHSE ຫຼື ໂຮງແຮມ...' : 'LHSE Main Hall or Hotel Ballroom'}
            maxLength={160}
            required
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select
              label={isLo ? 'ຫົວໜ້າຄະນະຈັດງານ' : 'Lead Organizer'}
              value={evLeadEmpId}
              onChange={(e) => setEvLeadEmpId(e.target.value)}
              options={[
                { value: '', label: `${profile.displayName || profile.email} (${isLo ? 'ຕົນເອງ' : 'Self'})` },
                ...activeEmployees.map((emp) => ({
                  value: emp.id,
                  label: `${emp.employeeCode} · ${isLo ? emp.fullNameLo : emp.fullNameEn || emp.fullNameLo}`
                }))
              ]}
            />
            {canManageCommittee && (
              <Select
                label={isLo ? 'ພະແນກຮັບຜິດຊອບຫຼັກ' : 'Lead Department'}
                value={evDeptId}
                onChange={(e) => setEvDeptId(e.target.value)}
                options={units.map((u) => ({
                  value: u.departmentId,
                  label: `${formatDepartmentCode(u.code)} — ${isLo ? u.nameLo : u.nameEn}`
                }))}
              />
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              type="number"
              min={1}
              max={5000}
              label={isLo ? 'ຈຳນວນແຂກຄາດຄະເນ (ທ່ານ)' : 'Expected Guests'}
              value={evGuests}
              onChange={(e) => setEvGuests(e.target.value)}
            />
            <Input
              type="number"
              min={0}
              label={isLo ? 'ງົບປະມານແຜນ (ກີບ)' : 'Planned Budget (LAK)'}
              value={evBudgetPlanned}
              onChange={(e) => setEvBudgetPlanned(e.target.value)}
            />
          </div>
          <Textarea
            label={isLo ? 'ລາຍລະອຽດກິດຈະກຳສຳຄັນ' : 'Program Highlights'}
            value={evHighlights}
            onChange={(e) => setEvHighlights(e.target.value)}
            rows={3}
            maxLength={1000}
            placeholder={isLo ? 'ບາສີສູ່ຂວັນ, ຫົດນ້ຳພະ, ອວຍພອນຄະນະນຳ, ງານລ້ຽງສາມັກຄີ, ຈັບສະຫຼາກ...' : 'Baci blessing, leadership remarks, banquet, lucky draw...'}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setEventModalOpen(false)}>
              {isLo ? 'ຍົກເລີກ' : 'Cancel'}
            </Button>
            <Button type="submit" variant="primary" disabled={saving}>
              {saving ? (isLo ? 'ກຳລັງບັນທຶກ...' : 'Saving...') : isLo ? 'ບັນທຶກແຜນງານ' : 'Save Plan'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal: New Preparation Task */}
      <Modal
        open={taskModalOpen}
        onClose={() => setTaskModalOpen(false)}
        title={isLo ? 'ເພີ່ມໜ້າວຽກກະກຽມ & ລາຍຈ່າຍງານປີໃໝ່' : 'Add Preparation Task & Expense'}
      >
        <form onSubmit={(e) => void handleSaveTask(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select
              label={isLo ? 'ງານປີໃໝ່ອ້າງອີງ' : 'Related Event'}
              value={tkEventId}
              onChange={(e) => {
                setTkEventId(e.target.value);
                const found = newYearEvents.find((ev) => ev.id === e.target.value);
                if (found) setTkFestival(found.festivalType);
              }}
              options={[
                { value: '', label: isLo ? '— ທົ່ວໄປ —' : '— General —' },
                ...newYearEvents.map((ev) => ({
                  value: ev.id,
                  label: `${ev.eventCode} · ${ev.title}`
                }))
              ]}
            />
            <Select
              label={isLo ? 'ໝວດວຽກກະກຽມ' : 'Category'}
              value={tkCategory}
              onChange={(e) => setTkCategory(e.target.value as NewYearTaskCategory)}
              options={(Object.keys(TASK_CATEGORY_LABELS) as NewYearTaskCategory[]).map((k) => ({
                value: k,
                label: isLo ? TASK_CATEGORY_LABELS[k].lo : TASK_CATEGORY_LABELS[k].en
              }))}
            />
          </div>
          <Input
            label={isLo ? 'ຊື່ໜ້າວຽກ / ລາຍການ *' : 'Task / Expense Item *'}
            value={tkTitle}
            onChange={(e) => setTkTitle(e.target.value)}
            placeholder={isLo ? 'ສັ່ງພາຂວັນບາສີ & ດອກໄມ້, ຈອງໂຕະອາຫານ...' : 'Order Baci trays, confirm banquet menu...'}
            maxLength={180}
            required
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select
              label={isLo ? 'ຜູ້ຮັບຜິດຊອບ' : 'Assignee'}
              value={tkAssigneeEmpId}
              onChange={(e) => setTkAssigneeEmpId(e.target.value)}
              options={[
                { value: '', label: `${profile.displayName || profile.email} (${isLo ? 'ຕົນເອງ' : 'Self'})` },
                ...activeEmployees.map((emp) => ({
                  value: emp.id,
                  label: `${emp.employeeCode} · ${isLo ? emp.fullNameLo : emp.fullNameEn || emp.fullNameLo}`
                }))
              ]}
            />
            <Input
              type="date"
              label={isLo ? 'ກຳນົດສຳເລັດ *' : 'Due Date *'}
              value={tkDueDate}
              onChange={(e) => setTkDueDate(e.target.value)}
              required
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              type="number"
              min={0}
              label={isLo ? 'ຄ່າໃຊ້ຈ່າຍຄາດຄະເນ (ກີບ)' : 'Estimated Cost (LAK)'}
              value={tkEstCost}
              onChange={(e) => setTkEstCost(e.target.value)}
            />
            <Input
              type="number"
              min={0}
              label={isLo ? 'ຈ່າຍຕົວຈິງ (ກີບ)' : 'Actual Cost (LAK)'}
              value={tkActualCost}
              onChange={(e) => setTkActualCost(e.target.value)}
            />
          </div>
          <Textarea
            label={isLo ? 'ໝາຍເຫດ' : 'Notes'}
            value={tkNotes}
            onChange={(e) => setTkNotes(e.target.value)}
            rows={2}
            maxLength={600}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setTaskModalOpen(false)}>
              {isLo ? 'ຍົກເລີກ' : 'Cancel'}
            </Button>
            <Button type="submit" variant="primary" disabled={saving}>
              {saving ? (isLo ? 'ກຳລັງບັນທຶກ...' : 'Saving...') : isLo ? 'ບັນທຶກໜ້າວຽກ' : 'Save Task'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal: New Guest */}
      <Modal
        open={guestModalOpen}
        onClose={() => setGuestModalOpen(false)}
        title={isLo ? 'ເພີ່ມລາຍຊື່ແຂກຖືກເຊີນ' : 'Add Invited Guest'}
      >
        <form onSubmit={(e) => void handleSaveGuest(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select
              label={isLo ? 'ງານປີໃໝ່ອ້າງອີງ' : 'Event'}
              value={gsEventId}
              onChange={(e) => {
                setGsEventId(e.target.value);
                const found = newYearEvents.find((ev) => ev.id === e.target.value);
                if (found) setGsFestival(found.festivalType);
              }}
              options={[
                { value: '', label: isLo ? '— ທົ່ວໄປ —' : '— General —' },
                ...newYearEvents.map((ev) => ({
                  value: ev.id,
                  label: `${ev.eventCode} · ${ev.title}`
                }))
              ]}
            />
            <Select
              label={isLo ? 'ປະເພດແຂກ' : 'Guest Type'}
              value={gsType}
              onChange={(e) => setGsType(e.target.value as NewYearGuestType)}
              options={(Object.keys(GUEST_TYPE_LABELS) as NewYearGuestType[]).map((k) => ({
                value: k,
                label: isLo ? GUEST_TYPE_LABELS[k].lo : GUEST_TYPE_LABELS[k].en
              }))}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label={isLo ? 'ຊື່ ແລະ ນາມສະກຸນແຂກ *' : 'Guest Full Name *'}
              value={gsName}
              onChange={(e) => setGsName(e.target.value)}
              maxLength={120}
              required
            />
            <Input
              label={isLo ? 'ພາກສ່ວນ / ອົງກອນ / ພະແນກ *' : 'Organization / Dept *'}
              value={gsOrg}
              onChange={(e) => setGsOrg(e.target.value)}
              maxLength={140}
              required
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label={isLo ? 'ເບີໂທຕິດຕໍ່' : 'Phone'}
              value={gsPhone}
              onChange={(e) => setGsPhone(e.target.value)}
              maxLength={32}
            />
            <Input
              label={isLo ? 'ເລກໂຕະ / ໂຊນນັ່ງ' : 'Table / Zone'}
              value={gsTable}
              onChange={(e) => setGsTable(e.target.value)}
              placeholder="VIP-01"
              maxLength={40}
            />
          </div>
          <Textarea
            label={isLo ? 'ໝາຍເຫດ (ອາຫານພິເສດ, ຜູ້ຕິດຕາມ...)' : 'Notes'}
            value={gsNotes}
            onChange={(e) => setGsNotes(e.target.value)}
            rows={2}
            maxLength={400}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setGuestModalOpen(false)}>
              {isLo ? 'ຍົກເລີກ' : 'Cancel'}
            </Button>
            <Button type="submit" variant="primary" disabled={saving}>
              {saving ? (isLo ? 'ກຳລັງບັນທຶກ...' : 'Saving...') : isLo ? 'ບັນທຶກແຂກ' : 'Save Guest'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
