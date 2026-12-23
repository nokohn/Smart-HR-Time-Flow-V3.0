import React from 'react';
import {
  Building2,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Plus,
  Presentation,
  Search,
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
import type {
  EmployeeRecord,
  LanguageCode,
  MeetingActionItemRecord,
  MeetingActionPriority,
  MeetingActionStatus,
  MeetingRecord,
  MeetingRoomRecord,
  MeetingRoomStatus,
  MeetingStatus,
  MeetingType,
  OrganizationalUnit,
  UserProfile
} from '../../types/enterprise';

const MEETING_TYPE_LABELS: Record<MeetingType, { lo: string; en: string }> = {
  EXECUTIVE: { lo: 'ກອງປະຊຸມຄະນະບໍລິຫານ', en: 'Executive Board' },
  DEPARTMENT: { lo: 'ກອງປະຊຸມພະແນກ', en: 'Department Meeting' },
  COMMITTEE: { lo: 'ກອງປະຊຸມຄະນະກຳມະການ', en: 'Committee Review' },
  EXTERNAL: { lo: 'ກອງປະຊຸມຮ່ວມພາຍນອກ', en: 'External / Partner' },
  ONLINE: { lo: 'ກອງປະຊຸມອອນລາຍ', en: 'Online Conference' }
};

const MEETING_STATUS_LABELS: Record<MeetingStatus, { lo: string; en: string }> = {
  SCHEDULED: { lo: 'ກຳນົດເວລາແລ້ວ', en: 'Scheduled' },
  IN_PROGRESS: { lo: 'ກຳລັງປະຊຸມ', en: 'In Progress' },
  COMPLETED: { lo: 'ສຳເລັດແລ້ວ', en: 'Completed' },
  CANCELLED: { lo: 'ຍົກເລີກ', en: 'Cancelled' }
};

const ROOM_STATUS_LABELS: Record<MeetingRoomStatus, { lo: string; en: string }> = {
  AVAILABLE: { lo: 'ຫວ່າງພ້ອມໃຊ້', en: 'Available' },
  IN_USE: { lo: 'ກຳລັງໃຊ້ງານ', en: 'In Use' },
  MAINTENANCE: { lo: 'ປັບປຸງ/ບຳລຸງຮັກສາ', en: 'Maintenance' }
};

const ACTION_PRIORITY_LABELS: Record<MeetingActionPriority, { lo: string; en: string; textClass: string }> = {
  LOW: { lo: 'ຕ່ຳ', en: 'Low', textClass: 'text-slate-600 dark:text-slate-400' },
  MEDIUM: { lo: 'ປານກາງ', en: 'Medium', textClass: 'text-[#0755AD] dark:text-sky-400' },
  HIGH: { lo: 'ສູງ', en: 'High', textClass: 'text-[#D64545] dark:text-rose-400' }
};

const ACTION_STATUS_LABELS: Record<MeetingActionStatus, { lo: string; en: string }> = {
  PENDING: { lo: 'ລໍຖ້າດຳເນີນການ', en: 'Pending' },
  IN_PROGRESS: { lo: 'ກຳລັງປະຕິບັດ', en: 'In Progress' },
  COMPLETED: { lo: 'ສຳເລັດແລ້ວ', en: 'Completed' },
  OVERDUE: { lo: 'ກາຍກຳນົດ', en: 'Overdue' }
};

export interface MeetingsModuleProps {
  profile: UserProfile;
  lang: LanguageCode;
  selectedDepartment?: string;
  units: OrganizationalUnit[];
  employees: EmployeeRecord[];
  meetings: MeetingRecord[];
  meetingRooms: MeetingRoomRecord[];
  meetingActionItems: MeetingActionItemRecord[];
}

export const MeetingsModule: React.FC<MeetingsModuleProps> = ({
  profile,
  lang,
  selectedDepartment = 'ALL',
  units,
  employees,
  meetings,
  meetingRooms,
  meetingActionItems
}) => {
  const isLo = lang === 'lo';
  const { pushToast } = useToast();

  const isAuditor = profile.roleTemplate === 'AUDITOR';
  const canCreateMeeting = !isAuditor && profile.departmentId !== 'UNASSIGNED';
  const canManageRooms =
    !isAuditor &&
    ['SUPER_ADMIN', 'HR_ADMIN', 'DEPARTMENT_ADMIN', 'DOCUMENT_ADMIN', 'ASSET_ADMIN', 'FLEET_ADMIN'].includes(
      profile.roleTemplate
    );

  const [activeTab, setActiveTab] = React.useState<'schedule' | 'rooms' | 'actions'>('schedule');

  // Filters
  const [mtSearch, setMtSearch] = React.useState('');
  const [mtStatusFilter, setMtStatusFilter] = React.useState<MeetingStatus[]>([]);
  const [mtTypeFilter, setMtTypeFilter] = React.useState<'ALL' | MeetingType>('ALL');

  const [rmSearch, setRmSearch] = React.useState('');
  const [rmStatusFilter, setRmStatusFilter] = React.useState<MeetingRoomStatus[]>([]);

  const [actSearch, setActSearch] = React.useState('');
  const [actStatusFilter, setActStatusFilter] = React.useState<MeetingActionStatus[]>([]);

  // Modals
  const [meetingModalOpen, setMeetingModalOpen] = React.useState(false);
  const [completeMeetingTarget, setCompleteMeetingTarget] = React.useState<MeetingRecord | null>(null);
  const [minutesInput, setMinutesInput] = React.useState('');
  const [roomModalOpen, setRoomModalOpen] = React.useState(false);
  const [editingRoom, setEditingRoom] = React.useState<MeetingRoomRecord | null>(null);
  const [actionModalOpen, setActionModalOpen] = React.useState(false);
  const [saving, setSaving] = React.useState(false);

  // Meeting Form
  const [mtTitle, setMtTitle] = React.useState('');
  const [mtType, setMtType] = React.useState<MeetingType>('DEPARTMENT');
  const [mtDeptId, setMtDeptId] = React.useState(profile.departmentId || 'DEPT-ADM');
  const [mtDate, setMtDate] = React.useState(() => new Date().toISOString().slice(0, 10));
  const [mtStart, setMtStart] = React.useState('09:00');
  const [mtEnd, setMtEnd] = React.useState('11:00');
  const [mtRoomName, setMtRoomName] = React.useState('');
  const [mtRoomId, setMtRoomId] = React.useState('');
  const [mtOnlineLink, setMtOnlineLink] = React.useState('');
  const [mtChair, setMtChair] = React.useState('');
  const [mtSecretary, setMtSecretary] = React.useState('');
  const [mtAttendees, setMtAttendees] = React.useState('10');
  const [mtAgenda, setMtAgenda] = React.useState('');

  // Room Form
  const [rmCode, setRmCode] = React.useState('');
  const [rmName, setRmName] = React.useState('');
  const [rmFloor, setRmFloor] = React.useState('');
  const [rmCapacity, setRmCapacity] = React.useState('16');
  const [rmEquipment, setRmEquipment] = React.useState('');
  const [rmStatus, setRmStatus] = React.useState<MeetingRoomStatus>('AVAILABLE');
  const [rmNotes, setRmNotes] = React.useState('');

  // Action Item Form
  const [actMeetingId, setActMeetingId] = React.useState('');
  const [actTitle, setActTitle] = React.useState('');
  const [actAssigneeEmpId, setActAssigneeEmpId] = React.useState('');
  const [actDeptId, setActDeptId] = React.useState(profile.departmentId || 'DEPT-ADM');
  const [actDueDate, setActDueDate] = React.useState(() => new Date().toISOString().slice(0, 10));
  const [actPriority, setActPriority] = React.useState<MeetingActionPriority>('MEDIUM');
  const [actNotes, setActNotes] = React.useState('');

  const scopedMeetings = React.useMemo(
    () => filterRecordsByDepartment(meetings, selectedDepartment),
    [meetings, selectedDepartment]
  );
  const scopedRooms = React.useMemo(
    () => filterRecordsByDepartment(meetingRooms, selectedDepartment),
    [meetingRooms, selectedDepartment]
  );
  const scopedActions = React.useMemo(
    () => filterRecordsByDepartment(meetingActionItems, selectedDepartment),
    [meetingActionItems, selectedDepartment]
  );
  const activeEmployees = React.useMemo(
    () =>
      employees.filter(
        (e) => e.status === 'ACTIVE' && e.employmentStatus !== 'TERMINATED' && e.employmentStatus !== 'RESIGNED'
      ),
    [employees]
  );

  // KPI metrics
  const upcomingCount = scopedMeetings.filter((m) => ['SCHEDULED', 'IN_PROGRESS'].includes(m.status)).length;
  const completedMeetingsCount = scopedMeetings.filter((m) => m.status === 'COMPLETED').length;
  const availableRoomsCount = scopedRooms.filter((r) => r.status === 'AVAILABLE').length;
  const openActionsCount = scopedActions.filter((a) => ['PENDING', 'IN_PROGRESS', 'OVERDUE'].includes(a.status)).length;
  const completedActionsCount = scopedActions.filter((a) => a.status === 'COMPLETED').length;
  const actionCompletionPct =
    scopedActions.length > 0 ? Math.round((completedActionsCount / scopedActions.length) * 100) : 0;

  const meetingStatusOptions = React.useMemo(
    () =>
      buildDynamicStatusOptions(scopedMeetings, {
        getStatus: (m) => m.status,
        knownStatuses: (Object.keys(MEETING_STATUS_LABELS) as MeetingStatus[]).map((k) => ({
          value: k,
          label: isLo ? MEETING_STATUS_LABELS[k].lo : MEETING_STATUS_LABELS[k].en
        })),
        includeZeroCountKnown: true,
        selectedValues: mtStatusFilter
      }),
    [scopedMeetings, isLo, mtStatusFilter]
  );

  const roomStatusOptions = React.useMemo(
    () =>
      buildDynamicStatusOptions(scopedRooms, {
        getStatus: (r) => r.status,
        knownStatuses: (Object.keys(ROOM_STATUS_LABELS) as MeetingRoomStatus[]).map((k) => ({
          value: k,
          label: isLo ? ROOM_STATUS_LABELS[k].lo : ROOM_STATUS_LABELS[k].en
        })),
        includeZeroCountKnown: true,
        selectedValues: rmStatusFilter
      }),
    [scopedRooms, isLo, rmStatusFilter]
  );

  const actionStatusOptions = React.useMemo(
    () =>
      buildDynamicStatusOptions(scopedActions, {
        getStatus: (a) => a.status,
        knownStatuses: (Object.keys(ACTION_STATUS_LABELS) as MeetingActionStatus[]).map((k) => ({
          value: k,
          label: isLo ? ACTION_STATUS_LABELS[k].lo : ACTION_STATUS_LABELS[k].en
        })),
        includeZeroCountKnown: true,
        selectedValues: actStatusFilter
      }),
    [scopedActions, isLo, actStatusFilter]
  );

  // Filtered lists
  const filteredMeetings = React.useMemo(() => {
    const q = mtSearch.trim().toLowerCase();
    return scopedMeetings
      .filter((m) => {
        if (mtStatusFilter.length > 0 && !mtStatusFilter.includes(m.status)) return false;
        if (mtTypeFilter !== 'ALL' && m.meetingType !== mtTypeFilter) return false;
        if (!q) return true;
        return (
          m.meetingCode.toLowerCase().includes(q) ||
          m.title.toLowerCase().includes(q) ||
          m.roomName.toLowerCase().includes(q) ||
          m.chairpersonName.toLowerCase().includes(q) ||
          m.agendaSummary.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => `${b.meetingDate} ${b.startTime}`.localeCompare(`${a.meetingDate} ${a.startTime}`));
  }, [scopedMeetings, mtSearch, mtStatusFilter, mtTypeFilter]);

  const filteredRooms = React.useMemo(() => {
    const q = rmSearch.trim().toLowerCase();
    return scopedRooms
      .filter((r) => {
        if (rmStatusFilter.length > 0 && !rmStatusFilter.includes(r.status)) return false;
        if (!q) return true;
        return (
          r.roomCode.toLowerCase().includes(q) ||
          r.roomName.toLowerCase().includes(q) ||
          r.floorLocation.toLowerCase().includes(q) ||
          (r.equipmentList || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.roomCode.localeCompare(b.roomCode));
  }, [scopedRooms, rmSearch, rmStatusFilter]);

  const filteredActions = React.useMemo(() => {
    const q = actSearch.trim().toLowerCase();
    return scopedActions
      .filter((a) => {
        if (actStatusFilter.length > 0 && !actStatusFilter.includes(a.status)) return false;
        if (!q) return true;
        return (
          a.actionCode.toLowerCase().includes(q) ||
          a.title.toLowerCase().includes(q) ||
          a.meetingTitle.toLowerCase().includes(q) ||
          a.assigneeName.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (a.dueDate || '').localeCompare(b.dueDate || ''));
  }, [scopedActions, actSearch, actStatusFilter]);

  const openNewMeetingModal = () => {
    setMtTitle('');
    setMtType('DEPARTMENT');
    setMtDeptId(profile.departmentId && profile.departmentId !== 'UNASSIGNED' ? profile.departmentId : units[0]?.departmentId || 'DEPT-ADM');
    setMtDate(new Date().toISOString().slice(0, 10));
    setMtStart('09:00');
    setMtEnd('11:00');
    setMtRoomId('');
    setMtRoomName(meetingRooms[0]?.roomName || '');
    setMtOnlineLink('');
    setMtChair(profile.displayName || '');
    setMtSecretary('');
    setMtAttendees('12');
    setMtAgenda('');
    setMeetingModalOpen(true);
  };

  const handleSaveMeeting = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mtTitle.trim() || !mtAgenda.trim() || !mtChair.trim()) {
      pushToast(
        'error',
        isLo ? 'ກະລຸນາປ້ອນຫົວຂໍ້ກອງປະຊຸມ, ປະທານ ແລະ ວາລະກອງປະຊຸມ' : 'Please enter meeting title, chairperson, and agenda'
      );
      return;
    }
    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      const id = `mtg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const meetingCode = `MTG-${nowIso.slice(2, 7).replace('-', '')}-${String(meetings.length + 1).padStart(3, '0')}`;
      const selectedRoom = meetingRooms.find((r) => r.id === mtRoomId);
      const resolvedRoomName = (selectedRoom?.roomName || mtRoomName.trim() || (isLo ? 'ຫ້ອງປະຊຸມຫຼັກ' : 'Main Conference Room')).slice(0, 120);
      const effectiveDept = canManageRooms ? mtDeptId || profile.departmentId : profile.departmentId;

      const payload: MeetingRecord = {
        id,
        organizationId: 'LHSE',
        departmentId: effectiveDept,
        meetingCode,
        title: mtTitle.trim().slice(0, 180),
        meetingType: mtType,
        meetingDate: mtDate || nowIso.slice(0, 10),
        startTime: mtStart.slice(0, 10) || '09:00',
        endTime: mtEnd.slice(0, 10) || '11:00',
        roomName: resolvedRoomName,
        ...(selectedRoom ? { roomId: selectedRoom.id } : {}),
        ...(mtOnlineLink.trim() ? { onlineLink: mtOnlineLink.trim().slice(0, 240) } : {}),
        chairpersonName: mtChair.trim().slice(0, 120),
        ...(mtSecretary.trim() ? { secretaryName: mtSecretary.trim().slice(0, 120) } : {}),
        expectedAttendees: Math.max(1, Math.min(500, Number(mtAttendees) || 1)),
        agendaSummary: mtAgenda.trim().slice(0, 1000),
        status: 'SCHEDULED',
        createdAt: nowIso,
        createdBy: profile.uid,
        version: 1
      };

      await saveScopedDoc('meetings', id, payload as unknown as Record<string, unknown>);
      await writeAuditLog(profile, 'MEETING_CREATED', 'MEETING', id, 'SUCCESS', `${meetingCode}: ${payload.title}`);
      pushToast('success', isLo ? `ສ້າງກອງປະຊຸມ ${meetingCode} ສຳເລັດ` : `Meeting ${meetingCode} scheduled`);
      setMeetingModalOpen(false);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : isLo ? 'ບໍ່ສາມາດບັນທຶກໄດ້' : 'Failed to save meeting');
    } finally {
      setSaving(false);
    }
  };

  const handleTransitionMeeting = async (meeting: MeetingRecord, nextStatus: MeetingStatus, minutes?: string) => {
    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      const patch: Record<string, unknown> = {
        status: nextStatus,
        updatedAt: nowIso,
        version: (meeting.version || 1) + 1
      };
      if (minutes && minutes.trim()) {
        patch.minutesSummary = minutes.trim().slice(0, 1500);
      }
      await updateScopedDoc('meetings', meeting.id, patch);
      await writeAuditLog(profile, `MEETING_${nextStatus}`, 'MEETING', meeting.id, 'SUCCESS', meeting.meetingCode);
      pushToast(
        'success',
        isLo
          ? `ອັບເດດ ${meeting.meetingCode} ເປັນ "${MEETING_STATUS_LABELS[nextStatus].lo}"`
          : `Updated ${meeting.meetingCode} to ${MEETING_STATUS_LABELS[nextStatus].en}`
      );
      setCompleteMeetingTarget(null);
      setMinutesInput('');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : isLo ? 'ບໍ່ສາມາດອັບເດດໄດ້' : 'Update failed');
    } finally {
      setSaving(false);
    }
  };

  const openRoomModal = (existing?: MeetingRoomRecord) => {
    if (existing) {
      setEditingRoom(existing);
      setRmCode(existing.roomCode);
      setRmName(existing.roomName);
      setRmFloor(existing.floorLocation);
      setRmCapacity(String(existing.capacity));
      setRmEquipment(existing.equipmentList || '');
      setRmStatus(existing.status);
      setRmNotes(existing.notes || '');
    } else {
      setEditingRoom(null);
      setRmCode(`RM-${String(meetingRooms.length + 1).padStart(2, '0')}`);
      setRmName('');
      setRmFloor('');
      setRmCapacity('16');
      setRmEquipment('');
      setRmStatus('AVAILABLE');
      setRmNotes('');
    }
    setRoomModalOpen(true);
  };

  const handleSaveRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rmCode.trim() || !rmName.trim() || !rmFloor.trim()) {
      pushToast('error', isLo ? 'ກະລຸນາປ້ອນລະຫັດຫ້ອງ, ຊື່ຫ້ອງປະຊຸມ ແລະ ຊັ້ນ/ສະຖານທີ່' : 'Please enter room code, name, and floor/location');
      return;
    }
    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      const cap = Math.max(2, Math.min(500, Number(rmCapacity) || 10));
      if (editingRoom) {
        await updateScopedDoc('meeting_rooms', editingRoom.id, {
          roomCode: rmCode.trim().slice(0, 32),
          roomName: rmName.trim().slice(0, 120),
          floorLocation: rmFloor.trim().slice(0, 80),
          capacity: cap,
          equipmentList: rmEquipment.trim().slice(0, 300),
          status: rmStatus,
          notes: rmNotes.trim().slice(0, 500),
          updatedAt: nowIso,
          version: (editingRoom.version || 1) + 1
        });
        await writeAuditLog(profile, 'MEETING_ROOM_UPDATED', 'MEETING_ROOM', editingRoom.id, 'SUCCESS', rmCode.trim());
        pushToast('success', isLo ? `ອັບເດດຫ້ອງປະຊຸມ ${rmCode.trim()} ສຳເລັດ` : `Updated room ${rmCode.trim()}`);
      } else {
        const id = `mrm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const payload: MeetingRoomRecord = {
          id,
          organizationId: 'LHSE',
          departmentId: profile.departmentId && profile.departmentId !== 'UNASSIGNED' ? profile.departmentId : 'DEPT-ADM',
          roomCode: rmCode.trim().slice(0, 32),
          roomName: rmName.trim().slice(0, 120),
          floorLocation: rmFloor.trim().slice(0, 80),
          capacity: cap,
          ...(rmEquipment.trim() ? { equipmentList: rmEquipment.trim().slice(0, 300) } : {}),
          status: rmStatus,
          ...(rmNotes.trim() ? { notes: rmNotes.trim().slice(0, 500) } : {}),
          createdAt: nowIso,
          createdBy: profile.uid,
          version: 1
        };
        await saveScopedDoc('meeting_rooms', id, payload as unknown as Record<string, unknown>);
        await writeAuditLog(profile, 'MEETING_ROOM_CREATED', 'MEETING_ROOM', id, 'SUCCESS', payload.roomCode);
        pushToast('success', isLo ? `ເພີ່ມຫ້ອງປະຊຸມ ${payload.roomCode} ສຳເລັດ` : `Added room ${payload.roomCode}`);
      }
      setRoomModalOpen(false);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : isLo ? 'ບໍ່ສາມາດບັນທຶກໄດ້' : 'Failed to save room');
    } finally {
      setSaving(false);
    }
  };

  const openNewActionModal = () => {
    setActMeetingId(scopedMeetings[0]?.id || '');
    setActTitle('');
    setActAssigneeEmpId('');
    setActDeptId(profile.departmentId && profile.departmentId !== 'UNASSIGNED' ? profile.departmentId : units[0]?.departmentId || 'DEPT-ADM');
    setActDueDate(new Date().toISOString().slice(0, 10));
    setActPriority('MEDIUM');
    setActNotes('');
    setActionModalOpen(true);
  };

  const handleSaveAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actTitle.trim()) {
      pushToast('error', isLo ? 'ກະລຸນາປ້ອນລາຍການມະຕິ / ວຽກມອບໝາຍ' : 'Please enter action item description');
      return;
    }
    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      const id = `mact-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const actionCode = `ACT-${nowIso.slice(2, 7).replace('-', '')}-${String(meetingActionItems.length + 1).padStart(3, '0')}`;
      const matchedMeeting = meetings.find((m) => m.id === actMeetingId);
      const matchedEmp = activeEmployees.find((emp) => emp.id === actAssigneeEmpId);
      const assigneeName = matchedEmp
        ? isLo
          ? matchedEmp.fullNameLo
          : matchedEmp.fullNameEn || matchedEmp.fullNameLo
        : profile.displayName || profile.email;
      const effectiveDept = canManageRooms ? actDeptId || profile.departmentId : profile.departmentId;

      const payload: MeetingActionItemRecord = {
        id,
        organizationId: 'LHSE',
        departmentId: effectiveDept,
        actionCode,
        meetingId: matchedMeeting ? matchedMeeting.id : 'GENERAL',
        meetingTitle: (matchedMeeting?.title || (isLo ? 'ກອງປະຊຸມທົ່ວໄປ' : 'General Meeting')).slice(0, 180),
        title: actTitle.trim().slice(0, 200),
        assigneeName: assigneeName.slice(0, 120),
        ...(matchedEmp ? { assigneeEmployeeId: matchedEmp.id } : {}),
        dueDate: actDueDate || nowIso.slice(0, 10),
        priority: actPriority,
        status: 'PENDING',
        ...(actNotes.trim() ? { notes: actNotes.trim().slice(0, 600) } : {}),
        createdAt: nowIso,
        createdBy: profile.uid,
        version: 1
      };

      await saveScopedDoc('meeting_action_items', id, payload as unknown as Record<string, unknown>);
      await writeAuditLog(profile, 'MEETING_ACTION_CREATED', 'MEETING_ACTION', id, 'SUCCESS', actionCode);
      pushToast('success', isLo ? `ບັນທຶກມະຕິຕິດຕາມ ${actionCode} ສຳເລັດ` : `Action item ${actionCode} created`);
      setActionModalOpen(false);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : isLo ? 'ບໍ່ສາມາດບັນທຶກໄດ້' : 'Failed to save action item');
    } finally {
      setSaving(false);
    }
  };

  const handleTransitionAction = async (item: MeetingActionItemRecord, nextStatus: MeetingActionStatus) => {
    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      await updateScopedDoc('meeting_action_items', item.id, {
        status: nextStatus,
        ...(nextStatus === 'COMPLETED' ? { completedDate: nowIso.slice(0, 10) } : {}),
        updatedAt: nowIso,
        version: (item.version || 1) + 1
      });
      await writeAuditLog(profile, `MEETING_ACTION_${nextStatus}`, 'MEETING_ACTION', item.id, 'SUCCESS', item.actionCode);
      pushToast('success', isLo ? `ອັບເດດ ${item.actionCode} ສຳເລັດ` : `Updated ${item.actionCode}`);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : isLo ? 'ບໍ່ສາມາດອັບເດດໄດ້' : 'Update failed');
    } finally {
      setSaving(false);
    }
  };

  const handleBulkMeetingStatus = async (selected: MeetingRecord[], nextStatusRaw: string) => {
    const nextStatus = nextStatusRaw as MeetingStatus;
    const nowIso = new Date().toISOString();
    const result = await executeBulkStatusUpdate({
      records: selected,
      targetStatus: nextStatus,
      getId: (r) => r.id,
      getCurrentStatus: (r) => r.status,
      updateRecord: async (meeting) => {
        await updateScopedDoc('meetings', meeting.id, {
          status: nextStatus,
          updatedAt: nowIso,
          version: (meeting.version || 1) + 1
        });
      }
    });
    if (result.updatedIds.length > 0) {
      await writeAuditLog(
        profile,
        `MEETING_BULK_${nextStatus}`,
        'MEETING',
        result.updatedIds.slice(0, 8).join(','),
        'SUCCESS',
        `Bulk updated ${result.updatedIds.length} meetings to ${nextStatus}`
      );
    }
    const label = isLo ? MEETING_STATUS_LABELS[nextStatus]?.lo : MEETING_STATUS_LABELS[nextStatus]?.en;
    const feedback = formatBulkStatusResultMessage(result, label || nextStatus, lang);
    pushToast(feedback.tone, feedback.message);
  };

  const handleBulkRoomStatus = async (selected: MeetingRoomRecord[], nextStatusRaw: string) => {
    const nextStatus = nextStatusRaw as MeetingRoomStatus;
    const nowIso = new Date().toISOString();
    const result = await executeBulkStatusUpdate({
      records: selected,
      targetStatus: nextStatus,
      getId: (r) => r.id,
      getCurrentStatus: (r) => r.status,
      updateRecord: async (room) => {
        await updateScopedDoc('meeting_rooms', room.id, {
          status: nextStatus,
          updatedAt: nowIso,
          version: (room.version || 1) + 1
        });
      }
    });
    if (result.updatedIds.length > 0) {
      await writeAuditLog(
        profile,
        `MEETING_ROOM_BULK_${nextStatus}`,
        'MEETING_ROOM',
        result.updatedIds.slice(0, 8).join(','),
        'SUCCESS',
        `Bulk updated ${result.updatedIds.length} meeting rooms to ${nextStatus}`
      );
    }
    const label = isLo ? ROOM_STATUS_LABELS[nextStatus]?.lo : ROOM_STATUS_LABELS[nextStatus]?.en;
    const feedback = formatBulkStatusResultMessage(result, label || nextStatus, lang);
    pushToast(feedback.tone, feedback.message);
  };

  const handleBulkActionStatus = async (selected: MeetingActionItemRecord[], nextStatusRaw: string) => {
    const nextStatus = nextStatusRaw as MeetingActionStatus;
    const nowIso = new Date().toISOString();
    const result = await executeBulkStatusUpdate({
      records: selected,
      targetStatus: nextStatus,
      getId: (r) => r.id,
      getCurrentStatus: (r) => r.status,
      updateRecord: async (item) => {
        await updateScopedDoc('meeting_action_items', item.id, {
          status: nextStatus,
          ...(nextStatus === 'COMPLETED' ? { completedDate: item.completedDate || nowIso.slice(0, 10) } : {}),
          updatedAt: nowIso,
          version: (item.version || 1) + 1
        });
      }
    });
    if (result.updatedIds.length > 0) {
      await writeAuditLog(
        profile,
        `MEETING_ACTION_BULK_${nextStatus}`,
        'MEETING_ACTION',
        result.updatedIds.slice(0, 8).join(','),
        'SUCCESS',
        `Bulk updated ${result.updatedIds.length} meeting action items to ${nextStatus}`
      );
    }
    const label = isLo ? ACTION_STATUS_LABELS[nextStatus]?.lo : ACTION_STATUS_LABELS[nextStatus]?.en;
    const feedback = formatBulkStatusResultMessage(result, label || nextStatus, lang);
    pushToast(feedback.tone, feedback.message);
  };

  const meetingColumns: Array<ColumnDef<MeetingRecord>> = [
    {
      key: 'code',
      header: isLo ? 'ລະຫັດ & ວັນເວລາ' : 'Meeting & Schedule',
      sortValue: (r) => `${r.meetingDate} ${r.startTime}`,
      render: (r) => (
        <div className="space-y-0.5">
          <div className="font-mono-tabular text-xs font-bold text-[#4F46E5] dark:text-violet-400">
            {r.meetingCode}
          </div>
          <div className="text-[11px] font-mono-tabular text-slate-600 dark:text-slate-300">
            {r.meetingDate} · {r.startTime}–{r.endTime}
          </div>
        </div>
      )
    },
    {
      key: 'title',
      header: isLo ? 'ຫົວຂໍ້ & ວາລະກອງປະຊຸມ' : 'Title & Agenda',
      sortValue: (r) => r.title,
      render: (r) => (
        <div className="space-y-0.5 max-w-md">
          <div className="text-xs font-semibold text-slate-900 dark:text-white">{r.title}</div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            {isLo ? MEETING_TYPE_LABELS[r.meetingType]?.lo : MEETING_TYPE_LABELS[r.meetingType]?.en} · {r.roomName}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{r.agendaSummary}</div>
          {r.minutesSummary && (
            <div className="text-[11px] text-[#15966B] dark:text-emerald-400 truncate">
              {isLo ? 'ສະຫຼຸບມະຕິ:' : 'Minutes:'} {r.minutesSummary}
            </div>
          )}
        </div>
      )
    },
    {
      key: 'chair',
      header: isLo ? 'ປະທານ & ຜູ້ເຂົ້າຮ່ວມ' : 'Chair & Attendance',
      sortValue: (r) => r.chairpersonName,
      render: (r) => (
        <div className="space-y-0.5">
          <div className="text-xs font-medium text-slate-800 dark:text-slate-200">{r.chairpersonName}</div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            {formatDepartmentCode(r.departmentId)} · {r.expectedAttendees} {isLo ? 'ຄົນ' : 'pax'}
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
          label={isLo ? MEETING_STATUS_LABELS[r.status]?.lo : MEETING_STATUS_LABELS[r.status]?.en}
        />
      )
    },
    {
      key: 'actions',
      header: isLo ? 'ດຳເນີນການ' : 'Actions',
      render: (r) => {
        const canEdit = canManageRooms || r.createdBy === profile.uid;
        if (!canEdit || r.status === 'COMPLETED' || r.status === 'CANCELLED') {
          return <span className="text-[11px] text-slate-400">—</span>;
        }
        return (
          <div className="flex flex-wrap items-center gap-1.5">
            {r.status === 'SCHEDULED' && (
              <Button
                size="sm"
                variant="secondary"
                disabled={saving}
                onClick={() => void handleTransitionMeeting(r, 'IN_PROGRESS')}
              >
                {isLo ? 'ເລີ່ມປະຊຸມ' : 'Start'}
              </Button>
            )}
            <Button
              size="sm"
              variant="primary"
              disabled={saving}
              onClick={() => {
                setCompleteMeetingTarget(r);
                setMinutesInput(r.minutesSummary || '');
              }}
            >
              {isLo ? 'ສະຫຼຸບ & ປິດ' : 'Complete'}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={saving}
              onClick={() => void handleTransitionMeeting(r, 'CANCELLED')}
            >
              {isLo ? 'ຍົກເລີກ' : 'Cancel'}
            </Button>
          </div>
        );
      }
    }
  ];

  const roomColumns: Array<ColumnDef<MeetingRoomRecord>> = [
    {
      key: 'code',
      header: isLo ? 'ລະຫັດຫ້ອງ' : 'Room Code',
      sortValue: (r) => r.roomCode,
      render: (r) => (
        <span className="font-mono-tabular text-xs font-bold text-[#0755AD] dark:text-sky-400">{r.roomCode}</span>
      )
    },
    {
      key: 'name',
      header: isLo ? 'ຊື່ຫ້ອງປະຊຸມ & ສະຖານທີ່' : 'Room & Location',
      sortValue: (r) => r.roomName,
      render: (r) => (
        <div className="space-y-0.5">
          <div className="text-xs font-semibold text-slate-900 dark:text-white">{r.roomName}</div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">{r.floorLocation}</div>
        </div>
      )
    },
    {
      key: 'capacity',
      header: isLo ? 'ຄວາມຈຸ' : 'Capacity',
      sortValue: (r) => r.capacity,
      render: (r) => (
        <span className="font-mono-tabular text-xs font-semibold text-slate-800 dark:text-slate-200">
          {r.capacity} {isLo ? 'ບ່ອນນັ່ງ' : 'seats'}
        </span>
      )
    },
    {
      key: 'equipment',
      header: isLo ? 'ອຸປະກອນໃນຫ້ອງ' : 'AV & Equipment',
      render: (r) => (
        <span className="text-xs text-slate-600 dark:text-slate-300">{r.equipmentList || '—'}</span>
      )
    },
    {
      key: 'status',
      header: isLo ? 'ສະຖານະ' : 'Status',
      sortValue: (r) => r.status,
      render: (r) => (
        <StatusBadge
          status={r.status}
          label={isLo ? ROOM_STATUS_LABELS[r.status]?.lo : ROOM_STATUS_LABELS[r.status]?.en}
        />
      )
    },
    {
      key: 'actions',
      header: isLo ? 'ແກ້ໄຂ' : 'Edit',
      render: (r) =>
        canManageRooms ? (
          <Button size="sm" variant="secondary" onClick={() => openRoomModal(r)}>
            {isLo ? 'ແກ້ໄຂ' : 'Edit'}
          </Button>
        ) : (
          <span className="text-[11px] text-slate-400">—</span>
        )
    }
  ];

  const actionColumns: Array<ColumnDef<MeetingActionItemRecord>> = [
    {
      key: 'code',
      header: isLo ? 'ລະຫັດ & ກຳນົດສົ່ງ' : 'Code & Due Date',
      sortValue: (r) => r.dueDate,
      render: (r) => (
        <div className="space-y-0.5">
          <div className="font-mono-tabular text-xs font-bold text-[#0755AD] dark:text-sky-400">{r.actionCode}</div>
          <div className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400">{r.dueDate}</div>
        </div>
      )
    },
    {
      key: 'title',
      header: isLo ? 'ມະຕິ / ວຽກມອບໝາຍ' : 'Action Item & Meeting',
      sortValue: (r) => r.title,
      render: (r) => (
        <div className="space-y-0.5 max-w-md">
          <div className="text-xs font-semibold text-slate-900 dark:text-white">{r.title}</div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{r.meetingTitle}</div>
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
      key: 'priority',
      header: isLo ? 'ຄວາມສຳຄັນ' : 'Priority',
      sortValue: (r) => r.priority,
      render: (r) => {
        const meta = ACTION_PRIORITY_LABELS[r.priority];
        return <span className={`text-xs font-bold ${meta?.textClass || ''}`}>{isLo ? meta?.lo : meta?.en}</span>;
      }
    },
    {
      key: 'status',
      header: isLo ? 'ສະຖານະ' : 'Status',
      sortValue: (r) => r.status,
      render: (r) => (
        <StatusBadge
          status={r.status}
          label={isLo ? ACTION_STATUS_LABELS[r.status]?.lo : ACTION_STATUS_LABELS[r.status]?.en}
        />
      )
    },
    {
      key: 'ops',
      header: isLo ? 'ອັບເດດ' : 'Update',
      render: (r) => {
        const canUpdate = canManageRooms || r.createdBy === profile.uid;
        if (!canUpdate || r.status === 'COMPLETED') {
          return <span className="text-[11px] text-slate-400">{r.completedDate || '—'}</span>;
        }
        return (
          <div className="flex flex-wrap items-center gap-1.5">
            {r.status === 'PENDING' && (
              <Button
                size="sm"
                variant="secondary"
                disabled={saving}
                onClick={() => void handleTransitionAction(r, 'IN_PROGRESS')}
              >
                {isLo ? 'ກຳລັງເຮັດ' : 'Start'}
              </Button>
            )}
            <Button
              size="sm"
              variant="primary"
              disabled={saving}
              onClick={() => void handleTransitionAction(r, 'COMPLETED')}
            >
              {isLo ? 'ສຳເລັດ' : 'Done'}
            </Button>
          </div>
        );
      }
    }
  ];

  const handleExportCurrentTab = () => {
    if (activeTab === 'schedule') {
      exportRowsToCsv(
        'lhse_meetings_schedule.csv',
        ['Code', 'Title', 'Type', 'Date', 'Time', 'Room', 'Department', 'Chairperson', 'Attendees', 'Status'],
        filteredMeetings.map((m) => [
          m.meetingCode,
          m.title,
          m.meetingType,
          m.meetingDate,
          `${m.startTime}-${m.endTime}`,
          m.roomName,
          formatDepartmentCode(m.departmentId),
          m.chairpersonName,
          m.expectedAttendees,
          m.status
        ])
      );
    } else if (activeTab === 'rooms') {
      exportRowsToCsv(
        'lhse_meeting_rooms.csv',
        ['RoomCode', 'RoomName', 'Floor', 'Capacity', 'Equipment', 'Status'],
        filteredRooms.map((r) => [
          r.roomCode,
          r.roomName,
          r.floorLocation,
          r.capacity,
          r.equipmentList || '',
          r.status
        ])
      );
    } else {
      exportRowsToCsv(
        'lhse_meeting_action_items.csv',
        ['ActionCode', 'Meeting', 'Title', 'Assignee', 'Department', 'DueDate', 'Priority', 'Status'],
        filteredActions.map((a) => [
          a.actionCode,
          a.meetingTitle,
          a.title,
          a.assigneeName,
          formatDepartmentCode(a.departmentId),
          a.dueDate,
          a.priority,
          a.status
        ])
      );
    }
  };

  return (
    <div className="space-y-5">
      <ModuleBanner
        icon={<Presentation className="w-5 h-5" />}
        tone="indigo"
        title={isLo ? 'ວຽກກອງປະຊຸມ' : 'Meetings Management'}
        subtitle={
          isLo
            ? 'ຈັດຕາຕະລາງກອງປະຊຸມ, ຄຸ້ມຄອງຫ້ອງປະຊຸມສຳນັກງານ, ບັນທຶກບົດສະຫຼຸບ ແລະ ຕິດຕາມມະຕິກອງປະຊຸມ'
            : 'Coordinate executive & department meetings, conference rooms, minutes, and action item follow-ups'
        }
        rightContent={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" onClick={handleExportCurrentTab}>
              <Download className="w-4 h-4 mr-1.5" />
              {isLo ? 'ສົ່ງອອກ CSV' : 'Export CSV'}
            </Button>
            {activeTab === 'schedule' && canCreateMeeting && (
              <Button variant="primary" size="sm" onClick={openNewMeetingModal}>
                <Plus className="w-4 h-4 mr-1.5" />
                {isLo ? 'ສ້າງກອງປະຊຸມໃໝ່' : 'Schedule Meeting'}
              </Button>
            )}
            {activeTab === 'rooms' && canManageRooms && (
              <Button variant="primary" size="sm" onClick={() => openRoomModal()}>
                <Plus className="w-4 h-4 mr-1.5" />
                {isLo ? 'ເພີ່ມຫ້ອງປະຊຸມ' : 'Add Room'}
              </Button>
            )}
            {activeTab === 'actions' && canCreateMeeting && (
              <Button variant="primary" size="sm" onClick={openNewActionModal}>
                <Plus className="w-4 h-4 mr-1.5" />
                {isLo ? 'ເພີ່ມມະຕິຕິດຕາມ' : 'Add Action Item'}
              </Button>
            )}
          </div>
        }
      />

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <KpiCard
          title={isLo ? 'ກອງປະຊຸມກຳລັງຈະມາ' : 'Upcoming Meetings'}
          value={upcomingCount}
          subtitle={
            isLo
              ? `ສຳເລັດແລ້ວ ${completedMeetingsCount} / ${scopedMeetings.length} ຄັ້ງ`
              : `${completedMeetingsCount} of ${scopedMeetings.length} completed`
          }
          icon={<CalendarClock className="w-4 h-4" />}
          tone="primary"
        />
        <KpiCard
          title={isLo ? 'ຫ້ອງປະຊຸມພ້ອມໃຊ້' : 'Available Rooms'}
          value={`${availableRoomsCount}/${scopedRooms.length}`}
          subtitle={isLo ? 'ຫ້ອງປະຊຸມສຳນັກງານ LHSE' : 'LHSE office conference rooms'}
          icon={<Building2 className="w-4 h-4" />}
          tone="success"
        />
        <KpiCard
          title={isLo ? 'ມະຕິ/ວຽກຕິດຕາມຄ້າງ' : 'Open Action Items'}
          value={openActionsCount}
          subtitle={isLo ? `ທັງໝົດ ${scopedActions.length} ລາຍການ` : `${scopedActions.length} total action items`}
          icon={<ClipboardCheck className="w-4 h-4" />}
          tone={openActionsCount > 0 ? 'warning' : 'default'}
        />
        <KpiCard
          title={isLo ? 'ອັດຕາສຳເລັດມະຕິ' : 'Action Completion'}
          value={`${actionCompletionPct}%`}
          subtitle={isLo ? `ສຳເລັດ ${completedActionsCount} ລາຍການ` : `${completedActionsCount} completed`}
          icon={<CheckCircle2 className="w-4 h-4" />}
          tone="teal"
        />
      </div>

      {/* Tabs & Content */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 space-y-4">
        <Tabs
          activeId={activeTab}
          onChange={(id) => setActiveTab(id as 'schedule' | 'rooms' | 'actions')}
          items={[
            {
              id: 'schedule',
              label: isLo
                ? `ຕາຕະລາງກອງປະຊຸມ (${scopedMeetings.length})`
                : `Meeting Schedule (${scopedMeetings.length})`
            },
            {
              id: 'rooms',
              label: isLo
                ? `ຫ້ອງປະຊຸມສຳນັກງານ (${scopedRooms.length})`
                : `Meeting Rooms (${scopedRooms.length})`
            },
            {
              id: 'actions',
              label: isLo
                ? `ມະຕິ & ວຽກຕິດຕາມ (${scopedActions.length})`
                : `Minutes & Action Items (${scopedActions.length})`
            }
          ]}
        />

        {activeTab === 'schedule' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={mtSearch}
                  onChange={(e) => setMtSearch(e.target.value)}
                  placeholder={isLo ? 'ຄົ້ນຫາລະຫັດ, ຫົວຂໍ້, ຫ້ອງ, ປະທານ...' : 'Search code, title, room, chair...'}
                  className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>
              <Select
                value={mtTypeFilter}
                onChange={(e) => setMtTypeFilter(e.target.value as 'ALL' | MeetingType)}
                options={[
                  { value: 'ALL', label: isLo ? 'ທຸກປະເພດກອງປະຊຸມ' : 'All Meeting Types' },
                  ...(Object.keys(MEETING_TYPE_LABELS) as MeetingType[]).map((k) => ({
                    value: k,
                    label: isLo ? MEETING_TYPE_LABELS[k].lo : MEETING_TYPE_LABELS[k].en
                  }))
                ]}
              />
              <MultiSelectStatusFilter
                align="right"
                options={meetingStatusOptions}
                selectedValues={mtStatusFilter}
                onChange={(vals) => setMtStatusFilter(vals as MeetingStatus[])}
                allLabel={isLo ? 'ທຸກສະຖານະ' : 'All Statuses'}
              />
            </div>

            <DataTable
              columns={meetingColumns}
              data={filteredMeetings}
              keyExtractor={(r) => r.id}
              hideAutoStatusFilter
              bulkStatusAction={{
                enabled: canCreateMeeting,
                isRowSelectable: (r) => canManageRooms || r.createdBy === profile.uid,
                options: (Object.keys(MEETING_STATUS_LABELS) as MeetingStatus[]).map((k) => ({
                  value: k,
                  label: isLo ? MEETING_STATUS_LABELS[k].lo : MEETING_STATUS_LABELS[k].en
                })),
                getRowStatus: (r) => r.status,
                onApplyStatus: handleBulkMeetingStatus
              }}
              emptyTitle={
                isLo
                  ? 'ຍັງບໍ່ມີຕາຕະລາງກອງປະຊຸມ — ກົດ "ສ້າງກອງປະຊຸມໃໝ່" ເພື່ອເລີ່ມຈັດຕາຕະລາງ'
                  : 'No meetings scheduled yet — click "Schedule Meeting" to add one.'
              }
            />
          </div>
        )}

        {activeTab === 'rooms' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={rmSearch}
                  onChange={(e) => setRmSearch(e.target.value)}
                  placeholder={isLo ? 'ຄົ້ນຫາຊື່ຫ້ອງ, ຊັ້ນ, ອຸປະກອນ...' : 'Search room name, floor, equipment...'}
                  className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>
              <MultiSelectStatusFilter
                align="right"
                options={roomStatusOptions}
                selectedValues={rmStatusFilter}
                onChange={(vals) => setRmStatusFilter(vals as MeetingRoomStatus[])}
                allLabel={isLo ? 'ທຸກສະຖານະຫ້ອງ' : 'All Room Statuses'}
              />
            </div>

            <DataTable
              columns={roomColumns}
              data={filteredRooms}
              keyExtractor={(r) => r.id}
              hideAutoStatusFilter
              bulkStatusAction={{
                enabled: canManageRooms,
                options: (Object.keys(ROOM_STATUS_LABELS) as MeetingRoomStatus[]).map((k) => ({
                  value: k,
                  label: isLo ? ROOM_STATUS_LABELS[k].lo : ROOM_STATUS_LABELS[k].en
                })),
                getRowStatus: (r) => r.status,
                onApplyStatus: handleBulkRoomStatus
              }}
              emptyTitle={
                isLo
                  ? 'ຍັງບໍ່ມີຂໍ້ມູນຫ້ອງປະຊຸມ — ຜູ້ດູແລສາມາດກົດ "ເພີ່ມຫ້ອງປະຊຸມ" ເພື່ອລົງທະບຽນຫ້ອງ'
                  : 'No meeting rooms registered yet — admins can add office rooms.'
              }
            />
          </div>
        )}

        {activeTab === 'actions' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={actSearch}
                  onChange={(e) => setActSearch(e.target.value)}
                  placeholder={isLo ? 'ຄົ້ນຫາມະຕິ, ກອງປະຊຸມ, ຜູ້ຮັບຜິດຊອບ...' : 'Search action item, meeting, assignee...'}
                  className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>
              <MultiSelectStatusFilter
                align="right"
                options={actionStatusOptions}
                selectedValues={actStatusFilter}
                onChange={(vals) => setActStatusFilter(vals as MeetingActionStatus[])}
                allLabel={isLo ? 'ທຸກສະຖານະ' : 'All Statuses'}
              />
            </div>

            <DataTable
              columns={actionColumns}
              data={filteredActions}
              keyExtractor={(r) => r.id}
              hideAutoStatusFilter
              bulkStatusAction={{
                enabled: canCreateMeeting,
                isRowSelectable: (r) => canManageRooms || r.createdBy === profile.uid,
                options: (Object.keys(ACTION_STATUS_LABELS) as MeetingActionStatus[]).map((k) => ({
                  value: k,
                  label: isLo ? ACTION_STATUS_LABELS[k].lo : ACTION_STATUS_LABELS[k].en
                })),
                getRowStatus: (r) => r.status,
                onApplyStatus: handleBulkActionStatus
              }}
              emptyTitle={
                isLo
                  ? 'ຍັງບໍ່ມີລາຍການມະຕິຕິດຕາມ — ກົດ "ເພີ່ມມະຕິຕິດຕາມ" ເພື່ອມອບໝາຍວຽກຫຼັງກອງປະຊຸມ'
                  : 'No meeting action items recorded yet.'
              }
            />
          </div>
        )}
      </div>

      {/* Modal: Schedule Meeting */}
      <Modal
        open={meetingModalOpen}
        onClose={() => setMeetingModalOpen(false)}
        title={isLo ? 'ສ້າງຕາຕະລາງກອງປະຊຸມໃໝ່' : 'Schedule New Meeting'}
        maxWidth="max-w-2xl"
      >
        <form onSubmit={(e) => void handleSaveMeeting(e)} className="space-y-4">
          <Input
            label={isLo ? 'ຫົວຂໍ້ກອງປະຊຸມ *' : 'Meeting Title *'}
            value={mtTitle}
            onChange={(e) => setMtTitle(e.target.value)}
            placeholder={isLo ? 'ຕົວຢ່າງ: ກອງປະຊຸມສະຫຼຸບວຽກປະຈຳເດືອນ' : 'e.g. Monthly Operations Review'}
            maxLength={180}
            required
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select
              label={isLo ? 'ປະເພດກອງປະຊຸມ' : 'Meeting Type'}
              value={mtType}
              onChange={(e) => setMtType(e.target.value as MeetingType)}
              options={(Object.keys(MEETING_TYPE_LABELS) as MeetingType[]).map((k) => ({
                value: k,
                label: isLo ? MEETING_TYPE_LABELS[k].lo : MEETING_TYPE_LABELS[k].en
              }))}
            />
            {canManageRooms && (
              <Select
                label={isLo ? 'ພະແນກເຈົ້າພາບ' : 'Host Department'}
                value={mtDeptId}
                onChange={(e) => setMtDeptId(e.target.value)}
                options={units.map((u) => ({
                  value: u.departmentId,
                  label: `${formatDepartmentCode(u.code)} — ${isLo ? u.nameLo : u.nameEn}`
                }))}
              />
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Input
              type="date"
              label={isLo ? 'ວັນທີປະຊຸມ *' : 'Date *'}
              value={mtDate}
              onChange={(e) => setMtDate(e.target.value)}
              required
            />
            <Input
              type="time"
              label={isLo ? 'ເວລາເລີ່ມ' : 'Start Time'}
              value={mtStart}
              onChange={(e) => setMtStart(e.target.value)}
              required
            />
            <Input
              type="time"
              label={isLo ? 'ເວລາສິ້ນສຸດ' : 'End Time'}
              value={mtEnd}
              onChange={(e) => setMtEnd(e.target.value)}
              required
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {meetingRooms.length > 0 ? (
              <Select
                label={isLo ? 'ເລືອກຫ້ອງປະຊຸມ' : 'Select Room'}
                value={mtRoomId}
                onChange={(e) => {
                  setMtRoomId(e.target.value);
                  const found = meetingRooms.find((r) => r.id === e.target.value);
                  if (found) setMtRoomName(found.roomName);
                }}
                options={[
                  { value: '', label: isLo ? '— ປ້ອນຊື່ຫ້ອງ/ສະຖານທີ່ເອງ —' : '— Custom room / location —' },
                  ...meetingRooms.map((r) => ({
                    value: r.id,
                    label: `${r.roomCode} · ${r.roomName} (${r.capacity})`
                  }))
                ]}
              />
            ) : null}
            <Input
              label={isLo ? 'ຊື່ຫ້ອງປະຊຸມ / ສະຖານທີ່' : 'Room / Venue Name'}
              value={mtRoomName}
              onChange={(e) => setMtRoomName(e.target.value)}
              placeholder={isLo ? 'ຫ້ອງປະຊຸມຊັ້ນ 3 ຫຼື Zoom' : '3F Conference Room or Online'}
              maxLength={120}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Input
              label={isLo ? 'ປະທານກອງປະຊຸມ *' : 'Chairperson *'}
              value={mtChair}
              onChange={(e) => setMtChair(e.target.value)}
              maxLength={120}
              required
            />
            <Input
              label={isLo ? 'ເລຂາບັນທຶກ' : 'Secretary / Note-taker'}
              value={mtSecretary}
              onChange={(e) => setMtSecretary(e.target.value)}
              maxLength={120}
            />
            <Input
              type="number"
              min={1}
              max={500}
              label={isLo ? 'ຈຳນວນຜູ້ເຂົ້າຮ່ວມ (ຄົນ)' : 'Expected Attendees'}
              value={mtAttendees}
              onChange={(e) => setMtAttendees(e.target.value)}
            />
          </div>
          <Input
            label={isLo ? 'ລິ້ງກອງປະຊຸມອອນລາຍ (ຖ້າມີ)' : 'Online Meeting Link (optional)'}
            value={mtOnlineLink}
            onChange={(e) => setMtOnlineLink(e.target.value)}
            placeholder="https://meet.google.com/..."
            maxLength={240}
          />
          <Textarea
            label={isLo ? 'ວາລະກອງປະຊຸມ *' : 'Agenda Summary *'}
            value={mtAgenda}
            onChange={(e) => setMtAgenda(e.target.value)}
            rows={3}
            maxLength={1000}
            required
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setMeetingModalOpen(false)}>
              {isLo ? 'ຍົກເລີກ' : 'Cancel'}
            </Button>
            <Button type="submit" variant="primary" disabled={saving}>
              {saving ? (isLo ? 'ກຳລັງບັນທຶກ...' : 'Saving...') : isLo ? 'ບັນທຶກກອງປະຊຸມ' : 'Save Meeting'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal: Complete Meeting & Record Minutes */}
      <Modal
        open={Boolean(completeMeetingTarget)}
        onClose={() => setCompleteMeetingTarget(null)}
        title={
          isLo
            ? `ບັນທຶກຜົນສະຫຼຸບກອງປະຊຸມ · ${completeMeetingTarget?.meetingCode || ''}`
            : `Complete Meeting & Record Minutes · ${completeMeetingTarget?.meetingCode || ''}`
        }
      >
        <div className="space-y-4">
          <div className="text-xs text-slate-600 dark:text-slate-300">{completeMeetingTarget?.title}</div>
          <Textarea
            label={isLo ? 'ສະຫຼຸບມະຕິ & ເນື້ອໃນສຳຄັນ' : 'Minutes & Key Decisions'}
            value={minutesInput}
            onChange={(e) => setMinutesInput(e.target.value)}
            rows={4}
            maxLength={1500}
            placeholder={isLo ? 'ບັນທຶກມະຕິຕົກລົງ ແລະ ທິດທາງຕໍ່ໄປ...' : 'Summarize key decisions and next steps...'}
          />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setCompleteMeetingTarget(null)}>
              {isLo ? 'ຍົກເລີກ' : 'Cancel'}
            </Button>
            <Button
              variant="primary"
              disabled={saving}
              onClick={() =>
                completeMeetingTarget && void handleTransitionMeeting(completeMeetingTarget, 'COMPLETED', minutesInput)
              }
            >
              {isLo ? 'ຢືນຢັນປິດກອງປະຊຸມ' : 'Confirm Complete'}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Modal: Add / Edit Room */}
      <Modal
        open={roomModalOpen}
        onClose={() => setRoomModalOpen(false)}
        title={
          editingRoom
            ? isLo
              ? `ແກ້ໄຂຫ້ອງປະຊຸມ · ${editingRoom.roomCode}`
              : `Edit Room · ${editingRoom.roomCode}`
            : isLo
            ? 'ເພີ່ມຫ້ອງປະຊຸມໃໝ່'
            : 'Add Meeting Room'
        }
      >
        <form onSubmit={(e) => void handleSaveRoom(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label={isLo ? 'ລະຫັດຫ້ອງ *' : 'Room Code *'}
              value={rmCode}
              onChange={(e) => setRmCode(e.target.value)}
              maxLength={32}
              required
            />
            <Input
              label={isLo ? 'ຊື່ຫ້ອງປະຊຸມ *' : 'Room Name *'}
              value={rmName}
              onChange={(e) => setRmName(e.target.value)}
              placeholder={isLo ? 'ຫ້ອງປະຊຸມໃຫຍ່ ຊັ້ນ 4' : 'Executive Conference Hall 4F'}
              maxLength={120}
              required
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Input
              label={isLo ? 'ຊັ້ນ / ຕຶກ *' : 'Floor / Building *'}
              value={rmFloor}
              onChange={(e) => setRmFloor(e.target.value)}
              maxLength={80}
              required
            />
            <Input
              type="number"
              min={2}
              max={500}
              label={isLo ? 'ຄວາມຈຸ (ບ່ອນນັ່ງ)' : 'Capacity (Seats)'}
              value={rmCapacity}
              onChange={(e) => setRmCapacity(e.target.value)}
            />
            <Select
              label={isLo ? 'ສະຖານະຫ້ອງ' : 'Room Status'}
              value={rmStatus}
              onChange={(e) => setRmStatus(e.target.value as MeetingRoomStatus)}
              options={(Object.keys(ROOM_STATUS_LABELS) as MeetingRoomStatus[]).map((k) => ({
                value: k,
                label: isLo ? ROOM_STATUS_LABELS[k].lo : ROOM_STATUS_LABELS[k].en
              }))}
            />
          </div>
          <Input
            label={isLo ? 'ອຸປະກອນ AV ໃນຫ້ອງ' : 'AV Equipment'}
            value={rmEquipment}
            onChange={(e) => setRmEquipment(e.target.value)}
            placeholder={isLo ? 'ໂປຣເຈັກເຕີ, ໄມໂຄຣໂຟນ, ກ້ອງ Video Conf, ກະດານຂາວ' : 'Projector, Microphones, Video Conf, Whiteboard'}
            maxLength={300}
          />
          <Textarea
            label={isLo ? 'ໝາຍເຫດ' : 'Notes'}
            value={rmNotes}
            onChange={(e) => setRmNotes(e.target.value)}
            rows={2}
            maxLength={500}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setRoomModalOpen(false)}>
              {isLo ? 'ຍົກເລີກ' : 'Cancel'}
            </Button>
            <Button type="submit" variant="primary" disabled={saving}>
              {saving ? (isLo ? 'ກຳລັງບັນທຶກ...' : 'Saving...') : isLo ? 'ບັນທຶກ' : 'Save Room'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal: New Action Item */}
      <Modal
        open={actionModalOpen}
        onClose={() => setActionModalOpen(false)}
        title={isLo ? 'ເພີ່ມມະຕິ / ວຽກຕິດຕາມຫຼັງກອງປະຊຸມ' : 'Add Meeting Action Item'}
      >
        <form onSubmit={(e) => void handleSaveAction(e)} className="space-y-4">
          <Select
            label={isLo ? 'ກອງປະຊຸມອ້າງອີງ' : 'Related Meeting'}
            value={actMeetingId}
            onChange={(e) => setActMeetingId(e.target.value)}
            options={[
              { value: '', label: isLo ? '— ກອງປະຊຸມທົ່ວໄປ —' : '— General Meeting —' },
              ...scopedMeetings.map((m) => ({
                value: m.id,
                label: `${m.meetingCode} · ${m.title}`
              }))
            ]}
          />
          <Input
            label={isLo ? 'ລາຍລະອຽດມະຕິ / ວຽກມອບໝາຍ *' : 'Action Item Title *'}
            value={actTitle}
            onChange={(e) => setActTitle(e.target.value)}
            maxLength={200}
            required
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select
              label={isLo ? 'ຜູ້ຮັບຜິດຊອບ (ທະບຽນພະນັກງານ)' : 'Assignee (Employee Registry)'}
              value={actAssigneeEmpId}
              onChange={(e) => setActAssigneeEmpId(e.target.value)}
              options={[
                { value: '', label: `${profile.displayName || profile.email} (${isLo ? 'ຕົນເອງ' : 'Self'})` },
                ...activeEmployees.map((emp) => ({
                  value: emp.id,
                  label: `${emp.employeeCode} · ${isLo ? emp.fullNameLo : emp.fullNameEn || emp.fullNameLo}`
                }))
              ]}
            />
            {canManageRooms && (
              <Select
                label={isLo ? 'ພະແນກຮັບຜິດຊອບ' : 'Department'}
                value={actDeptId}
                onChange={(e) => setActDeptId(e.target.value)}
                options={units.map((u) => ({
                  value: u.departmentId,
                  label: `${formatDepartmentCode(u.code)} — ${isLo ? u.nameLo : u.nameEn}`
                }))}
              />
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              type="date"
              label={isLo ? 'ກຳນົດສົ່ງ *' : 'Due Date *'}
              value={actDueDate}
              onChange={(e) => setActDueDate(e.target.value)}
              required
            />
            <Select
              label={isLo ? 'ລະດັບຄວາມສຳຄັນ' : 'Priority'}
              value={actPriority}
              onChange={(e) => setActPriority(e.target.value as MeetingActionPriority)}
              options={(Object.keys(ACTION_PRIORITY_LABELS) as MeetingActionPriority[]).map((k) => ({
                value: k,
                label: isLo ? ACTION_PRIORITY_LABELS[k].lo : ACTION_PRIORITY_LABELS[k].en
              }))}
            />
          </div>
          <Textarea
            label={isLo ? 'ໝາຍເຫດເພີ່ມເຕີມ' : 'Notes'}
            value={actNotes}
            onChange={(e) => setActNotes(e.target.value)}
            rows={2}
            maxLength={600}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setActionModalOpen(false)}>
              {isLo ? 'ຍົກເລີກ' : 'Cancel'}
            </Button>
            <Button type="submit" variant="primary" disabled={saving}>
              {saving ? (isLo ? 'ກຳລັງບັນທຶກ...' : 'Saving...') : isLo ? 'ບັນທຶກມະຕິ' : 'Save Action'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
