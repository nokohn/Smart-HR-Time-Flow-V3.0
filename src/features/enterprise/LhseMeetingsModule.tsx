import React from 'react';
import {
  CalendarCheck2,
  CheckCircle2,
  Download,
  FileCheck2,
  Landmark,
  MailCheck,
  Plus,
  ScrollText,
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
  formatVientianeDate,
  saveScopedDoc,
  updateScopedDoc,
  writeAuditLog
} from '../../services/firestoreService';
import { filterRecordsByDepartment } from '../../utils/departmentScope';
import {
  addCalendarDaysIso,
  computeResolutionSummary,
  endOfMonthIso,
  getVientianeTodayIso
} from '../../utils/lhseResolutions';
import {
  LhseResolutionTrackerView,
  type ResolutionUpdateInput
} from './LhseResolutionTrackerView';
import type {
  EmployeeRecord,
  LanguageCode,
  LhseDelegateAttendance,
  LhseDelegateRole,
  LhseMeetingCategory,
  LhseMeetingDelegateRecord,
  LhseMeetingRecord,
  LhseMeetingResolutionRecord,
  LhseMeetingStatus,
  LhseResolutionPriority,
  LhseResolutionStatus,
  OrganizationalUnit,
  UserProfile
} from '../../types/enterprise';

const CATEGORY_LABELS: Record<LhseMeetingCategory, { lo: string; en: string }> = {
  BOARD_OF_DIRECTORS: { lo: 'ສະພາບໍລິຫານ ລຮລ', en: 'LHSE Board of Directors' },
  EXECUTIVE_COMMITTEE: { lo: 'ຄະນະອຳນວຍການ ລຮລ', en: 'LHSE Executive Management' },
  SHAREHOLDER_AGM: { lo: 'ຜູ້ຖືຮຸ້ນ / ບໍລິສັດຮ່ວມທຶນ', en: 'Shareholders & JV Projects' },
  PARTY_COMMITTEE: { lo: 'ຄະນະພັກ / ອົງການມະຫາຊົນ', en: 'Party & Mass Organizations' },
  ANNUAL_REVIEW: { lo: 'ສະຫຼຸບວຽກ 6 ເດືອນ / ປະຈຳປີ', en: 'Semi-Annual / Annual Review' },
  MINISTRY_COORD: { lo: 'ປະສານງານກະຊວງການເງິນ / ພາກລັດ', en: 'Ministry & State Coordination' }
};

const MEETING_STATUS_LABELS: Record<LhseMeetingStatus, { lo: string; en: string }> = {
  SCHEDULED: { lo: 'ກຳນົດການແລ້ວ', en: 'Scheduled' },
  IN_PROGRESS: { lo: 'ກຳລັງດຳເນີນກອງປະຊຸມ', en: 'In Session' },
  COMPLETED: { lo: 'ສຳເລັດແລ້ວ', en: 'Completed' },
  POSTPONED: { lo: 'ເລື່ອນກຳນົດ', en: 'Postponed' },
  CANCELLED: { lo: 'ຍົກເລີກ', en: 'Cancelled' }
};

const RESOLUTION_PRIORITY_LABELS: Record<LhseResolutionPriority, { lo: string; en: string }> = {
  NORMAL: { lo: 'ປົກກະຕິ', en: 'Normal' },
  HIGH: { lo: 'ສຳຄັນສູງ', en: 'High' },
  URGENT: { lo: 'ດ່ວນພິເສດ', en: 'Urgent' }
};

const RESOLUTION_STATUS_LABELS: Record<LhseResolutionStatus, { lo: string; en: string }> = {
  OPEN: { lo: 'ລໍຖ້າຈັດຕັ້ງປະຕິບັດ', en: 'Open' },
  IN_PROGRESS: { lo: 'ກຳລັງຈັດຕັ້ງປະຕິບັດ', en: 'In Progress' },
  IMPLEMENTED: { lo: 'ຈັດຕັ້ງປະຕິບັດສຳເລັດ', en: 'Implemented' },
  DEFERRED: { lo: 'ເລື່ອນພິຈາລະນາ', en: 'Deferred' }
};

const DELEGATE_ROLE_LABELS: Record<LhseDelegateRole, { lo: string; en: string }> = {
  CHAIRPERSON: { lo: 'ປະທານກອງປະຊຸມ', en: 'Chairperson' },
  BOARD_MEMBER: { lo: 'ກຳມະການສະພາບໍລິຫານ', en: 'Board Member' },
  EXECUTIVE: { lo: 'ຄະນະອຳນວຍການ ລຮລ', en: 'LHSE Executive' },
  MINISTRY_REP: { lo: 'ຜູ້ແທນກະຊວງ / ພາກລັດ', en: 'Ministry Representative' },
  JV_PARTNER: { lo: 'ຜູ້ແທນໂຄງການ / ບໍລິສັດຮ່ວມທຶນ', en: 'JV Partner Representative' },
  SECRETARY: { lo: 'ເລຂານຸການກອງປະຊຸມ', en: 'Session Secretary' },
  OBSERVER: { lo: 'ຜູ້ເຂົ້າຮ່ວມ / ສັງເກດການ', en: 'Observer' }
};

const ATTENDANCE_LABELS: Record<LhseDelegateAttendance, { lo: string; en: string }> = {
  INVITED: { lo: 'ສົ່ງໜັງສືເຊີນແລ້ວ', en: 'Invited' },
  CONFIRMED: { lo: 'ຢືນຢັນເຂົ້າຮ່ວມ', en: 'Confirmed' },
  ATTENDED: { lo: 'ເຂົ້າຮ່ວມຕົວຈິງ', en: 'Attended' },
  EXCUSED: { lo: 'ຂໍອະນຸຍາດຂາດ', en: 'Excused' }
};

export interface LhseMeetingsModuleProps {
  profile: UserProfile;
  lang: LanguageCode;
  selectedDepartment: string;
  units: OrganizationalUnit[];
  employees: EmployeeRecord[];
  lhseMeetings: LhseMeetingRecord[];
  lhseResolutions: LhseMeetingResolutionRecord[];
  lhseDelegates: LhseMeetingDelegateRecord[];
}

export const LhseMeetingsModule: React.FC<LhseMeetingsModuleProps> = ({
  profile,
  lang,
  selectedDepartment,
  units,
  employees,
  lhseMeetings,
  lhseResolutions,
  lhseDelegates
}) => {
  const isLo = lang === 'lo';
  const { pushToast } = useToast();

  const [activeTab, setActiveTab] = React.useState<'sessions' | 'resolutions' | 'delegates'>('sessions');
  const [saving, setSaving] = React.useState(false);

  const isReadOnlyAuditor = profile.roleTemplate === 'AUDITOR';
  const canGovern =
    !isReadOnlyAuditor &&
    ['SUPER_ADMIN', 'HR_ADMIN', 'DEPARTMENT_ADMIN', 'DOCUMENT_ADMIN', 'EXECUTIVE_USER'].includes(
      profile.roleTemplate
    );
  const canContribute = !isReadOnlyAuditor && profile.departmentId !== 'UNASSIGNED';

  // Filters
  const [sessionSearch, setSessionSearch] = React.useState('');
  const [sessionCatFilter, setSessionCatFilter] = React.useState<'ALL' | LhseMeetingCategory>('ALL');
  const [sessionStatusFilter, setSessionStatusFilter] = React.useState<LhseMeetingStatus[]>([]);

  const [selectedResolutionSessionId, setSelectedResolutionSessionId] = React.useState<string>('ALL');
  const filteredResolutionsRef = React.useRef<LhseMeetingResolutionRecord[]>([]);

  const [delSearch, setDelSearch] = React.useState('');
  const [delAttendanceFilter, setDelAttendanceFilter] = React.useState<LhseDelegateAttendance[]>([]);

  // Session Modal State
  const [sessionModalOpen, setSessionModalOpen] = React.useState(false);
  const [sNumber, setSNumber] = React.useState('');
  const [sTitle, setSTitle] = React.useState('');
  const [sCategory, setSCategory] = React.useState<LhseMeetingCategory>('BOARD_OF_DIRECTORS');
  const [sDeptId, setSDeptId] = React.useState(
    profile.departmentId && profile.departmentId !== 'UNASSIGNED'
      ? profile.departmentId
      : units[0]?.departmentId || 'BOD'
  );
  const [sDate, setSDate] = React.useState(new Date().toISOString().slice(0, 10));
  const [sStart, setSStart] = React.useState('08:30');
  const [sEnd, setSEnd] = React.useState('12:00');
  const [sVenue, setSVenue] = React.useState('');
  const [sChair, setSChair] = React.useState('');
  const [sSecretary, setSSecretary] = React.useState('');
  const [sQuorumReq, setSQuorumReq] = React.useState('7');
  const [sAgenda, setSAgenda] = React.useState('');

  // Complete Session & Minutes Modal
  const [completeTarget, setCompleteTarget] = React.useState<LhseMeetingRecord | null>(null);
  const [minutesRefInput, setMinutesRefInput] = React.useState('');
  const [quorumPresentInput, setQuorumPresentInput] = React.useState('7');
  const [minutesSummaryInput, setMinutesSummaryInput] = React.useState('');

  // Resolution Modal State
  const [resModalOpen, setResModalOpen] = React.useState(false);
  const [rMeetingId, setRMeetingId] = React.useState('');
  const [rNumber, setRNumber] = React.useState('');
  const [rSubject, setRSubject] = React.useState('');
  const [rDecision, setRDecision] = React.useState('');
  const [rDeptId, setRDeptId] = React.useState(
    profile.departmentId && profile.departmentId !== 'UNASSIGNED'
      ? profile.departmentId
      : units[0]?.departmentId || 'ADM-FIN'
  );
  const [rEmpId, setREmpId] = React.useState('');
  const [rDeadline, setRDeadline] = React.useState(new Date().toISOString().slice(0, 10));
  const [rPriority, setRPriority] = React.useState<LhseResolutionPriority>('HIGH');
  const [rNotes, setRNotes] = React.useState('');

  // Delegate Modal State
  const [delModalOpen, setDelModalOpen] = React.useState(false);
  const [dMeetingId, setDMeetingId] = React.useState('');
  const [dName, setDName] = React.useState('');
  const [dPosition, setDPosition] = React.useState('');
  const [dOrg, setDOrg] = React.useState('');
  const [dRole, setDRole] = React.useState<LhseDelegateRole>('BOARD_MEMBER');
  const [dBriefingSent, setDBriefingSent] = React.useState<'YES' | 'NO'>('YES');
  const [dNotes, setDNotes] = React.useState('');

  // Scoped datasets
  const scopedSessions = React.useMemo(
    () => filterRecordsByDepartment(lhseMeetings, selectedDepartment),
    [lhseMeetings, selectedDepartment]
  );
  const scopedResolutions = React.useMemo(
    () => filterRecordsByDepartment(lhseResolutions, selectedDepartment),
    [lhseResolutions, selectedDepartment]
  );
  const scopedDelegates = React.useMemo(
    () => filterRecordsByDepartment(lhseDelegates, selectedDepartment),
    [lhseDelegates, selectedDepartment]
  );
  const activeEmployees = React.useMemo(
    () =>
      employees.filter(
        (e) => e.status === 'ACTIVE' && e.employmentStatus !== 'TERMINATED' && e.employmentStatus !== 'RESIGNED'
      ),
    [employees]
  );

  // KPIs
  const todayIso = React.useMemo(() => getVientianeTodayIso(), []);
  const resolutionSummary = React.useMemo(
    () => computeResolutionSummary(scopedResolutions, todayIso),
    [scopedResolutions, todayIso]
  );
  const upcomingSessionsCount = scopedSessions.filter((s) =>
    ['SCHEDULED', 'IN_PROGRESS'].includes(s.status)
  ).length;
  const completedSessionsCount = scopedSessions.filter((s) => s.status === 'COMPLETED').length;
  const openResolutionsCount = resolutionSummary.active;
  const implementedResolutionsCount = resolutionSummary.implemented;
  const implementationRatePct = resolutionSummary.implementationRatePct;
  const confirmedDelegatesCount = scopedDelegates.filter(
    (d) => d.attendanceStatus === 'CONFIRMED' || d.attendanceStatus === 'ATTENDED'
  ).length;
  const briefingSentCount = scopedDelegates.filter((d) => d.briefingPackSent).length;
  const resolutionCountBySession = React.useMemo(() => {
    const counts = new Map<string, { total: number; open: number }>();
    for (const r of scopedResolutions) {
      const cur = counts.get(r.meetingId) || { total: 0, open: 0 };
      cur.total += 1;
      if (r.status === 'OPEN' || r.status === 'IN_PROGRESS') cur.open += 1;
      counts.set(r.meetingId, cur);
    }
    return counts;
  }, [scopedResolutions]);

  const sessionStatusOptions = React.useMemo(
    () =>
      buildDynamicStatusOptions(scopedSessions, {
        getStatus: (s) => s.status,
        knownStatuses: (Object.keys(MEETING_STATUS_LABELS) as LhseMeetingStatus[]).map((k) => ({
          value: k,
          label: isLo ? MEETING_STATUS_LABELS[k].lo : MEETING_STATUS_LABELS[k].en
        })),
        includeZeroCountKnown: true,
        selectedValues: sessionStatusFilter
      }),
    [scopedSessions, isLo, sessionStatusFilter]
  );

  const delegateStatusOptions = React.useMemo(
    () =>
      buildDynamicStatusOptions(scopedDelegates, {
        getStatus: (d) => d.attendanceStatus,
        knownStatuses: (Object.keys(ATTENDANCE_LABELS) as LhseDelegateAttendance[]).map((k) => ({
          value: k,
          label: isLo ? ATTENDANCE_LABELS[k].lo : ATTENDANCE_LABELS[k].en
        })),
        includeZeroCountKnown: true,
        selectedValues: delAttendanceFilter
      }),
    [scopedDelegates, isLo, delAttendanceFilter]
  );

  // Filtered lists
  const filteredSessions = React.useMemo(() => {
    const q = sessionSearch.trim().toLowerCase();
    return scopedSessions
      .filter((s) => {
        if (sessionCatFilter !== 'ALL' && s.category !== sessionCatFilter) return false;
        if (sessionStatusFilter.length > 0 && !sessionStatusFilter.includes(s.status)) return false;
        if (!q) return true;
        return (
          s.sessionCode.toLowerCase().includes(q) ||
          s.sessionNumber.toLowerCase().includes(q) ||
          s.title.toLowerCase().includes(q) ||
          s.venue.toLowerCase().includes(q) ||
          s.chairpersonName.toLowerCase().includes(q) ||
          (s.minutesRefNumber || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => `${b.meetingDate} ${b.startTime}`.localeCompare(`${a.meetingDate} ${a.startTime}`));
  }, [scopedSessions, sessionSearch, sessionCatFilter, sessionStatusFilter]);

  const handleFilteredResolutionsChange = React.useCallback((rows: LhseMeetingResolutionRecord[]) => {
    filteredResolutionsRef.current = rows;
  }, []);

  const filteredDelegates = React.useMemo(() => {
    const q = delSearch.trim().toLowerCase();
    return scopedDelegates
      .filter((d) => {
        if (delAttendanceFilter.length > 0 && !delAttendanceFilter.includes(d.attendanceStatus)) return false;
        if (!q) return true;
        return (
          d.delegateCode.toLowerCase().includes(q) ||
          d.fullName.toLowerCase().includes(q) ||
          d.positionTitle.toLowerCase().includes(q) ||
          d.organizationName.toLowerCase().includes(q) ||
          d.meetingTitle.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.fullName.localeCompare(b.fullName));
  }, [scopedDelegates, delSearch, delAttendanceFilter]);

  // Handlers
  const openNewSessionModal = () => {
    const yr = new Date().getFullYear();
    setSNumber(isLo ? `ຄັ້ງທີ ${lhseMeetings.length + 1} / ${yr}` : `Session #${lhseMeetings.length + 1} / ${yr}`);
    setSTitle('');
    setSCategory('BOARD_OF_DIRECTORS');
    setSDeptId(
      profile.departmentId && profile.departmentId !== 'UNASSIGNED'
        ? profile.departmentId
        : units[0]?.departmentId || 'BOD'
    );
    setSDate(new Date().toISOString().slice(0, 10));
    setSStart('08:30');
    setSEnd('12:00');
    setSVenue(isLo ? 'ຫ້ອງປະຊຸມໃຫຍ່ ສຳນັກງານໃຫຍ່ ລຮລ' : 'LHSE Headquarters Boardroom');
    setSChair('');
    setSSecretary(profile.displayName || '');
    setSQuorumReq('7');
    setSAgenda('');
    setSessionModalOpen(true);
  };

  const handleSaveSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sTitle.trim() || !sNumber.trim() || !sChair.trim() || !sAgenda.trim()) {
      pushToast(
        'error',
        isLo
          ? 'ກະລຸນາປ້ອນຄັ້ງທີ, ຫົວຂໍ້ກອງປະຊຸມ ລຮລ, ປະທານ ແລະ ວາລະສຳຄັນ'
          : 'Please enter session number, title, chairperson, and agenda'
      );
      return;
    }
    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      const id = `lhsemtg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const sessionCode = `LHSE-${nowIso.slice(2, 4)}-${String(lhseMeetings.length + 1).padStart(3, '0')}`;
      const effectiveDept = canGovern ? sDeptId || profile.departmentId : profile.departmentId;

      const payload: LhseMeetingRecord = {
        id,
        organizationId: 'LHSE',
        departmentId: effectiveDept,
        sessionCode,
        sessionNumber: sNumber.trim().slice(0, 64),
        title: sTitle.trim().slice(0, 180),
        category: sCategory,
        meetingDate: sDate || nowIso.slice(0, 10),
        startTime: sStart.slice(0, 10) || '08:30',
        endTime: sEnd.slice(0, 10) || '12:00',
        venue: (sVenue.trim() || (isLo ? 'ສຳນັກງານໃຫຍ່ ລຮລ' : 'LHSE HQ')).slice(0, 160),
        chairpersonName: sChair.trim().slice(0, 120),
        ...(sSecretary.trim() ? { secretaryName: sSecretary.trim().slice(0, 120) } : {}),
        quorumRequired: Math.max(1, Math.min(500, Number(sQuorumReq) || 1)),
        quorumPresent: 0,
        agendaOverview: sAgenda.trim().slice(0, 1200),
        status: 'SCHEDULED',
        createdAt: nowIso,
        createdBy: profile.uid,
        version: 1
      };

      await saveScopedDoc('lhse_meetings', id, payload as unknown as Record<string, unknown>);
      await writeAuditLog(
        profile,
        'LHSE_MEETING_CREATED',
        'LHSE_MEETING',
        id,
        'SUCCESS',
        `${sessionCode}: ${payload.title}`
      );
      pushToast(
        'success',
        isLo ? `ບັນທຶກກອງປະຊຸມ ລຮລ ${sessionCode} ສຳເລັດ` : `LHSE Meeting ${sessionCode} scheduled`
      );
      setSessionModalOpen(false);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : isLo ? 'ບໍ່ສາມາດບັນທຶກໄດ້' : 'Failed to save session');
    } finally {
      setSaving(false);
    }
  };

  const handleTransitionSession = async (
    session: LhseMeetingRecord,
    nextStatus: LhseMeetingStatus,
    extra?: { minutesRefNumber?: string; quorumPresent?: number; minutesSummary?: string }
  ) => {
    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      const patch: Record<string, unknown> = {
        status: nextStatus,
        updatedAt: nowIso,
        version: (session.version || 1) + 1
      };
      if (extra?.minutesRefNumber && extra.minutesRefNumber.trim()) {
        patch.minutesRefNumber = extra.minutesRefNumber.trim().slice(0, 64);
      }
      if (typeof extra?.quorumPresent === 'number' && Number.isFinite(extra.quorumPresent)) {
        patch.quorumPresent = Math.max(0, Math.min(500, Math.round(extra.quorumPresent)));
      }
      if (extra?.minutesSummary && extra.minutesSummary.trim()) {
        patch.minutesSummary = extra.minutesSummary.trim().slice(0, 1500);
      }
      await updateScopedDoc('lhse_meetings', session.id, patch);
      await writeAuditLog(
        profile,
        `LHSE_MEETING_${nextStatus}`,
        'LHSE_MEETING',
        session.id,
        'SUCCESS',
        session.sessionCode
      );
      pushToast(
        'success',
        isLo
          ? `ອັບເດດ ${session.sessionCode} ເປັນ "${MEETING_STATUS_LABELS[nextStatus].lo}"`
          : `Updated ${session.sessionCode} to ${MEETING_STATUS_LABELS[nextStatus].en}`
      );
      setCompleteTarget(null);
      setMinutesRefInput('');
      setMinutesSummaryInput('');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : isLo ? 'ບໍ່ສາມາດອັບເດດໄດ້' : 'Update failed');
    } finally {
      setSaving(false);
    }
  };

  const openNewResolutionModal = (presetSessionId?: string) => {
    const targetSessionId =
      presetSessionId ||
      (selectedResolutionSessionId !== 'ALL' ? selectedResolutionSessionId : scopedSessions[0]?.id || '');
    setRMeetingId(targetSessionId);
    const yr = new Date().getFullYear();
    setRNumber(`${String(lhseResolutions.length + 1).padStart(3, '0')}/ລຮລ.${yr}`);
    setRSubject('');
    setRDecision('');
    setRDeptId(
      profile.departmentId && profile.departmentId !== 'UNASSIGNED'
        ? profile.departmentId
        : units[0]?.departmentId || 'ADM-FIN'
    );
    setREmpId('');
    setRDeadline(addCalendarDaysIso(todayIso, 14));
    setRPriority('HIGH');
    setRNotes('');
    setResModalOpen(true);
  };

  const handleSaveResolution = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rNumber.trim() || !rSubject.trim() || !rDecision.trim()) {
      pushToast(
        'error',
        isLo ? 'ກະລຸນາປ້ອນເລກທີມະຕິ, ຫົວຂໍ້ ແລະ ເນື້ອໃນມະຕິຕົກລົງ' : 'Please enter resolution number, subject, and decision'
      );
      return;
    }
    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      const id = `lhseres-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const resolutionCode = `RES-${nowIso.slice(2, 4)}-${String(lhseResolutions.length + 1).padStart(3, '0')}`;
      const matchedSession = lhseMeetings.find((m) => m.id === rMeetingId);
      const matchedEmp = activeEmployees.find((emp) => emp.id === rEmpId);
      const responsibleName = matchedEmp
        ? isLo
          ? matchedEmp.fullNameLo
          : matchedEmp.fullNameEn || matchedEmp.fullNameLo
        : profile.displayName || profile.email;
      const effectiveDept = canGovern ? rDeptId || profile.departmentId : profile.departmentId;

      const payload: LhseMeetingResolutionRecord = {
        id,
        organizationId: 'LHSE',
        departmentId: effectiveDept,
        resolutionCode,
        resolutionNumber: rNumber.trim().slice(0, 64),
        meetingId: matchedSession ? matchedSession.id : 'GENERAL',
        meetingTitle: (matchedSession?.title || (isLo ? 'ກອງປະຊຸມ ລຮລ' : 'LHSE Corporate Session')).slice(0, 180),
        subject: rSubject.trim().slice(0, 200),
        decisionText: rDecision.trim().slice(0, 1200),
        responsiblePersonName: responsibleName.slice(0, 120),
        ...(matchedEmp ? { responsibleEmployeeId: matchedEmp.id } : {}),
        targetDeadline: rDeadline || nowIso.slice(0, 10),
        priority: rPriority,
        status: 'OPEN',
        ...(rNotes.trim() ? { progressNotes: rNotes.trim().slice(0, 800) } : {}),
        createdAt: nowIso,
        createdBy: profile.uid,
        version: 1
      };

      await saveScopedDoc('lhse_meeting_resolutions', id, payload as unknown as Record<string, unknown>);
      await writeAuditLog(
        profile,
        'LHSE_RESOLUTION_CREATED',
        'LHSE_RESOLUTION',
        id,
        'SUCCESS',
        `${payload.resolutionNumber}: ${payload.subject}`
      );
      pushToast(
        'success',
        isLo ? `ບັນທຶກມະຕິ ${payload.resolutionNumber} ສຳເລັດ` : `Resolution ${payload.resolutionNumber} recorded`
      );
      setResModalOpen(false);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : isLo ? 'ບໍ່ສາມາດບັນທຶກໄດ້' : 'Failed to save resolution');
    } finally {
      setSaving(false);
    }
  };

  const handleTransitionResolution = async (
    res: LhseMeetingResolutionRecord,
    nextStatus: LhseResolutionStatus
  ) => {
    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      await updateScopedDoc('lhse_meeting_resolutions', res.id, {
        status: nextStatus,
        ...(nextStatus === 'IMPLEMENTED' ? { completedDate: nowIso.slice(0, 10) } : {}),
        updatedAt: nowIso,
        version: (res.version || 1) + 1
      });
      await writeAuditLog(
        profile,
        `LHSE_RESOLUTION_${nextStatus}`,
        'LHSE_RESOLUTION',
        res.id,
        'SUCCESS',
        res.resolutionNumber
      );
      pushToast(
        'success',
        isLo
          ? `ອັບເດດມະຕິ ${res.resolutionNumber} ເປັນ "${RESOLUTION_STATUS_LABELS[nextStatus].lo}"`
          : `Updated resolution ${res.resolutionNumber}`
      );
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : isLo ? 'ບໍ່ສາມາດອັບເດດໄດ້' : 'Update failed');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveResolutionUpdate = async (
    res: LhseMeetingResolutionRecord,
    input: ResolutionUpdateInput,
    mode: 'FULL_GOVERN' | 'CREATOR_ASSIGN' | 'PROGRESS_ONLY'
  ): Promise<boolean> => {
    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      const patch: Record<string, unknown> = {
        status: input.status,
        progressNotes: input.progressNotes.slice(0, 800),
        updatedAt: nowIso,
        version: (res.version || 1) + 1
      };
      if (input.status === 'IMPLEMENTED') {
        patch.completedDate = res.completedDate || nowIso.slice(0, 10);
      } else if (res.completedDate) {
        patch.completedDate = '';
      }
      if (mode !== 'PROGRESS_ONLY') {
        if (input.responsiblePersonName && input.responsiblePersonName.trim()) {
          patch.responsiblePersonName = input.responsiblePersonName.trim().slice(0, 120);
        }
        if (input.responsibleEmployeeId !== undefined) {
          patch.responsibleEmployeeId = input.responsibleEmployeeId.slice(0, 128);
        }
        if (input.targetDeadline) {
          patch.targetDeadline = input.targetDeadline.slice(0, 16);
        }
        if (input.priority) {
          patch.priority = input.priority;
        }
      }
      if (mode === 'FULL_GOVERN' && input.departmentId && input.departmentId !== 'UNASSIGNED') {
        patch.departmentId = input.departmentId;
      }

      await updateScopedDoc('lhse_meeting_resolutions', res.id, patch);
      await writeAuditLog(
        profile,
        mode === 'PROGRESS_ONLY' ? 'LHSE_RESOLUTION_PROGRESS_UPDATED' : 'LHSE_RESOLUTION_ASSIGNED',
        'LHSE_RESOLUTION',
        res.id,
        'SUCCESS',
        `${res.resolutionNumber} · ${input.responsiblePersonName || res.responsiblePersonName} · ${input.targetDeadline || res.targetDeadline}`
      );
      pushToast(
        'success',
        isLo
          ? `ບັນທຶກການມອບໝາຍ & ກຳນົດສຳເລັດ ${res.resolutionNumber} ສຳເລັດ`
          : `Updated assignment & deadline for ${res.resolutionNumber}`
      );
      return true;
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : isLo ? 'ບໍ່ສາມາດບັນທຶກໄດ້' : 'Update failed');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const openNewDelegateModal = () => {
    setDMeetingId(scopedSessions[0]?.id || '');
    setDName('');
    setDPosition('');
    setDOrg(isLo ? 'ລັດວິສາຫະກິດຖືຮຸ້ນລາວ (ລຮລ)' : 'Lao State Enterprise Holding (LHSE)');
    setDRole('BOARD_MEMBER');
    setDBriefingSent('YES');
    setDNotes('');
    setDelModalOpen(true);
  };

  const handleSaveDelegate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dName.trim() || !dPosition.trim() || !dOrg.trim()) {
      pushToast(
        'error',
        isLo ? 'ກະລຸນາປ້ອນຊື່ຜູ້ແທນ, ຕຳແໜ່ງ ແລະ ພາກສ່ວນສັງກັດ' : 'Please enter delegate name, title, and organization'
      );
      return;
    }
    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      const id = `lhsedel-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const delegateCode = `DLG-${String(lhseDelegates.length + 1).padStart(3, '0')}`;
      const matchedSession = lhseMeetings.find((m) => m.id === dMeetingId);
      const effectiveDept =
        matchedSession?.departmentId ||
        (profile.departmentId && profile.departmentId !== 'UNASSIGNED' ? profile.departmentId : 'BOD');

      const payload: LhseMeetingDelegateRecord = {
        id,
        organizationId: 'LHSE',
        departmentId: effectiveDept,
        delegateCode,
        meetingId: matchedSession ? matchedSession.id : 'GENERAL',
        meetingTitle: (matchedSession?.title || (isLo ? 'ກອງປະຊຸມ ລຮລ' : 'LHSE Corporate Session')).slice(0, 180),
        fullName: dName.trim().slice(0, 120),
        positionTitle: dPosition.trim().slice(0, 140),
        organizationName: dOrg.trim().slice(0, 140),
        delegateRole: dRole,
        attendanceStatus: 'INVITED',
        briefingPackSent: dBriefingSent === 'YES',
        ...(dNotes.trim() ? { notes: dNotes.trim().slice(0, 500) } : {}),
        createdAt: nowIso,
        createdBy: profile.uid,
        version: 1
      };

      await saveScopedDoc('lhse_meeting_delegates', id, payload as unknown as Record<string, unknown>);
      await writeAuditLog(
        profile,
        'LHSE_DELEGATE_ADDED',
        'LHSE_DELEGATE',
        id,
        'SUCCESS',
        `${delegateCode}: ${payload.fullName}`
      );
      pushToast(
        'success',
        isLo ? `ເພີ່ມຜູ້ແທນ ${payload.fullName} ສຳເລັດ` : `Delegate ${payload.fullName} added`
      );
      setDelModalOpen(false);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : isLo ? 'ບໍ່ສາມາດບັນທຶກໄດ້' : 'Failed to save delegate');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateDelegate = async (
    delegate: LhseMeetingDelegateRecord,
    patch: { attendanceStatus?: LhseDelegateAttendance; briefingPackSent?: boolean }
  ) => {
    setSaving(true);
    try {
      await updateScopedDoc('lhse_meeting_delegates', delegate.id, {
        ...patch,
        updatedAt: new Date().toISOString(),
        version: (delegate.version || 1) + 1
      });
      await writeAuditLog(
        profile,
        'LHSE_DELEGATE_UPDATED',
        'LHSE_DELEGATE',
        delegate.id,
        'SUCCESS',
        delegate.delegateCode
      );
      pushToast('success', isLo ? `ອັບເດດຜູ້ແທນ ${delegate.fullName} ສຳເລັດ` : `Updated ${delegate.fullName}`);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : isLo ? 'ບໍ່ສາມາດອັບເດດໄດ້' : 'Update failed');
    } finally {
      setSaving(false);
    }
  };

  const handleBulkSessionStatus = async (selected: LhseMeetingRecord[], nextStatusRaw: string) => {
    const nextStatus = nextStatusRaw as LhseMeetingStatus;
    const nowIso = new Date().toISOString();
    const result = await executeBulkStatusUpdate({
      records: selected,
      targetStatus: nextStatus,
      getId: (r) => r.id,
      getCurrentStatus: (r) => r.status,
      updateRecord: async (session) => {
        await updateScopedDoc('lhse_meetings', session.id, {
          status: nextStatus,
          updatedAt: nowIso,
          version: (session.version || 1) + 1
        });
      }
    });
    if (result.updatedIds.length > 0) {
      await writeAuditLog(
        profile,
        `LHSE_MEETING_BULK_${nextStatus}`,
        'LHSE_MEETING',
        result.updatedIds.slice(0, 8).join(','),
        'SUCCESS',
        `Bulk updated ${result.updatedIds.length} LHSE sessions to ${nextStatus}`
      );
    }
    const label = isLo ? MEETING_STATUS_LABELS[nextStatus]?.lo : MEETING_STATUS_LABELS[nextStatus]?.en;
    const feedback = formatBulkStatusResultMessage(result, label || nextStatus, lang);
    pushToast(feedback.tone, feedback.message);
  };

  const handleBulkResolutionStatus = async (
    selected: LhseMeetingResolutionRecord[],
    nextStatus: LhseResolutionStatus
  ) => {
    const nowIso = new Date().toISOString();
    const result = await executeBulkStatusUpdate({
      records: selected,
      targetStatus: nextStatus,
      getId: (r) => r.id,
      getCurrentStatus: (r) => r.status,
      updateRecord: async (res) => {
        await updateScopedDoc('lhse_meeting_resolutions', res.id, {
          status: nextStatus,
          ...(nextStatus === 'IMPLEMENTED'
            ? { completedDate: res.completedDate || nowIso.slice(0, 10) }
            : {}),
          updatedAt: nowIso,
          version: (res.version || 1) + 1
        });
      }
    });
    if (result.updatedIds.length > 0) {
      await writeAuditLog(
        profile,
        `LHSE_RESOLUTION_BULK_${nextStatus}`,
        'LHSE_RESOLUTION',
        result.updatedIds.slice(0, 8).join(','),
        'SUCCESS',
        `Bulk updated ${result.updatedIds.length} LHSE resolutions to ${nextStatus}`
      );
    }
    const label = isLo ? RESOLUTION_STATUS_LABELS[nextStatus]?.lo : RESOLUTION_STATUS_LABELS[nextStatus]?.en;
    const feedback = formatBulkStatusResultMessage(result, label || nextStatus, lang);
    pushToast(feedback.tone, feedback.message);
  };

  const handleBulkDelegateStatus = async (selected: LhseMeetingDelegateRecord[], nextStatusRaw: string) => {
    const nextStatus = nextStatusRaw as LhseDelegateAttendance;
    const nowIso = new Date().toISOString();
    const result = await executeBulkStatusUpdate({
      records: selected,
      targetStatus: nextStatus,
      getId: (r) => r.id,
      getCurrentStatus: (r) => r.attendanceStatus,
      updateRecord: async (delegate) => {
        await updateScopedDoc('lhse_meeting_delegates', delegate.id, {
          attendanceStatus: nextStatus,
          updatedAt: nowIso,
          version: (delegate.version || 1) + 1
        });
      }
    });
    if (result.updatedIds.length > 0) {
      await writeAuditLog(
        profile,
        `LHSE_DELEGATE_BULK_${nextStatus}`,
        'LHSE_DELEGATE',
        result.updatedIds.slice(0, 8).join(','),
        'SUCCESS',
        `Bulk updated ${result.updatedIds.length} LHSE delegates to ${nextStatus}`
      );
    }
    const label = isLo ? ATTENDANCE_LABELS[nextStatus]?.lo : ATTENDANCE_LABELS[nextStatus]?.en;
    const feedback = formatBulkStatusResultMessage(result, label || nextStatus, lang);
    pushToast(feedback.tone, feedback.message);
  };

  // Columns
  const sessionColumns: ColumnDef<LhseMeetingRecord>[] = [
    {
      key: 'session',
      header: isLo ? 'ລະຫັດ / ກອງປະຊຸມ ລຮລ' : 'Code & Session',
      sortValue: (r) => r.sessionCode,
      render: (r) => (
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            <span className="font-semibold text-[#0755AD] dark:text-sky-400">{r.sessionCode}</span>
            <span aria-hidden="true">·</span>
            <span>{r.sessionNumber}</span>
          </div>
          <div className="font-semibold text-slate-900 dark:text-white text-sm truncate max-w-[300px]">
            {r.title}
          </div>
          <div className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
            {isLo ? CATEGORY_LABELS[r.category]?.lo : CATEGORY_LABELS[r.category]?.en}
            <span aria-hidden="true"> · </span>
            {formatDepartmentCode(r.departmentId)}
          </div>
        </div>
      )
    },
    {
      key: 'schedule',
      header: isLo ? 'ວັນທີ / ເວລາ / ສະຖານທີ່' : 'Date, Time & Venue',
      sortValue: (r) => `${r.meetingDate} ${r.startTime}`,
      render: (r) => (
        <div className="text-xs space-y-0.5">
          <div className="font-semibold text-slate-900 dark:text-slate-100 font-mono tabular-nums">
            {formatVientianeDate(r.meetingDate)} · {r.startTime}–{r.endTime}
          </div>
          <div className="text-slate-600 dark:text-slate-300 truncate max-w-[220px]">{r.venue}</div>
        </div>
      )
    },
    {
      key: 'chair',
      header: isLo ? 'ປະທານ / ອົງປະຊຸມ' : 'Chair & Quorum',
      sortValue: (r) => r.chairpersonName,
      render: (r) => (
        <div className="text-xs space-y-0.5">
          <div className="font-medium text-slate-900 dark:text-slate-100">{r.chairpersonName}</div>
          <div className="text-slate-600 dark:text-slate-400 font-mono tabular-nums">
            {isLo
              ? `ອົງປະຊຸມ ${r.quorumPresent}/${r.quorumRequired} ທ່ານ`
              : `Quorum ${r.quorumPresent}/${r.quorumRequired}`}
            {r.minutesRefNumber ? ` · ${r.minutesRefNumber}` : ''}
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
        const canEdit = canGovern || r.createdBy === profile.uid;
        const counts = resolutionCountBySession.get(r.id);
        return (
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setSelectedResolutionSessionId(r.id);
                setActiveTab('resolutions');
              }}
            >
              <ScrollText className="w-3.5 h-3.5" />
              <span className="font-mono tabular-nums">
                {isLo ? `ມະຕິ (${counts?.total || 0})` : `Resolutions (${counts?.total || 0})`}
              </span>
            </Button>
            {canEdit && r.status !== 'COMPLETED' && r.status !== 'CANCELLED' && (
              <>
                {r.status === 'SCHEDULED' && (
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={saving}
                    onClick={() => void handleTransitionSession(r, 'IN_PROGRESS')}
                  >
                    {isLo ? 'ເປີດປະຊຸມ' : 'Open Session'}
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="primary"
                  disabled={saving}
                  onClick={() => {
                    setCompleteTarget(r);
                    setMinutesRefInput(r.minutesRefNumber || '');
                    setQuorumPresentInput(String(r.quorumPresent || r.quorumRequired));
                    setMinutesSummaryInput(r.minutesSummary || '');
                  }}
                >
                  {isLo ? 'ປິດ & ບັນທຶກບົດສະຫຼຸບ' : 'Close & Minutes'}
                </Button>
              </>
            )}
          </div>
        );
      }
    }
  ];

  const delegateColumns: ColumnDef<LhseMeetingDelegateRecord>[] = [
    {
      key: 'delegate',
      header: isLo ? 'ຜູ້ແທນ / ຕຳແໜ່ງ' : 'Delegate & Title',
      sortValue: (r) => r.fullName,
      render: (r) => (
        <div className="min-w-0">
          <div className="font-semibold text-slate-900 dark:text-white text-sm">{r.fullName}</div>
          <div className="text-xs text-slate-600 dark:text-slate-300">
            {r.positionTitle} · {r.organizationName}
          </div>
        </div>
      )
    },
    {
      key: 'session',
      header: isLo ? 'ກອງປະຊຸມ / ບົດບາດ' : 'Session & Role',
      sortValue: (r) => r.meetingTitle,
      render: (r) => (
        <div className="text-xs space-y-0.5">
          <div className="font-medium text-slate-900 dark:text-slate-100 truncate max-w-[240px]">
            {r.meetingTitle}
          </div>
          <div className="text-slate-600 dark:text-slate-400">
            {isLo ? DELEGATE_ROLE_LABELS[r.delegateRole]?.lo : DELEGATE_ROLE_LABELS[r.delegateRole]?.en}
          </div>
        </div>
      )
    },
    {
      key: 'pack',
      header: isLo ? 'ເອກະສານປະກອບ' : 'Briefing Pack',
      sortValue: (r) => (r.briefingPackSent ? '1' : '0'),
      render: (r) => (
        <span
          className={`text-xs font-semibold ${
            r.briefingPackSent
              ? 'text-[#0D7A56] dark:text-emerald-300'
              : 'text-[#9A5B06] dark:text-amber-300'
          }`}
        >
          {r.briefingPackSent
            ? isLo
              ? 'ສົ່ງເອກະສານແລ້ວ'
              : 'Pack Sent'
            : isLo
            ? 'ລໍຖ້າສົ່ງເອກະສານ'
            : 'Pending'}
        </span>
      )
    },
    {
      key: 'attendance',
      header: isLo ? 'ການເຂົ້າຮ່ວມ' : 'Attendance',
      sortValue: (r) => r.attendanceStatus,
      render: (r) => (
        <StatusBadge
          status={r.attendanceStatus === 'ATTENDED' || r.attendanceStatus === 'CONFIRMED' ? 'APPROVED' : r.attendanceStatus}
          label={isLo ? ATTENDANCE_LABELS[r.attendanceStatus]?.lo : ATTENDANCE_LABELS[r.attendanceStatus]?.en}
        />
      )
    },
    {
      key: 'actions',
      header: isLo ? 'ຈັດການ' : 'Manage',
      render: (r) => {
        const canEdit = canGovern || r.createdBy === profile.uid;
        if (!canEdit) return <span className="text-xs text-slate-400">—</span>;
        return (
          <div className="flex flex-wrap items-center gap-1.5">
            {!r.briefingPackSent && (
              <Button
                size="sm"
                variant="outline"
                disabled={saving}
                onClick={() => void handleUpdateDelegate(r, { briefingPackSent: true })}
              >
                <MailCheck className="w-3.5 h-3.5" />
                {isLo ? 'ສົ່ງເອກະສານ' : 'Mark Sent'}
              </Button>
            )}
            {r.attendanceStatus === 'INVITED' && (
              <Button
                size="sm"
                variant="secondary"
                disabled={saving}
                onClick={() => void handleUpdateDelegate(r, { attendanceStatus: 'CONFIRMED' })}
              >
                {isLo ? 'ຢືນຢັນ' : 'Confirm'}
              </Button>
            )}
            {r.attendanceStatus !== 'ATTENDED' && (
              <Button
                size="sm"
                variant="primary"
                disabled={saving}
                onClick={() => void handleUpdateDelegate(r, { attendanceStatus: 'ATTENDED' })}
              >
                {isLo ? 'ເຊັກຊື່ເຂົ້າຮ່ວມ' : 'Check In'}
              </Button>
            )}
          </div>
        );
      }
    }
  ];

  const handleExportCsv = () => {
    if (activeTab === 'sessions') {
      exportRowsToCsv(
        'lhse_corporate_meetings.csv',
        ['Code', 'SessionNumber', 'Title', 'Category', 'Date', 'Time', 'Venue', 'Chair', 'Quorum', 'MinutesRef', 'Status'],
        filteredSessions.map((s) => [
          s.sessionCode,
          s.sessionNumber,
          s.title,
          s.category,
          s.meetingDate,
          `${s.startTime}-${s.endTime}`,
          s.venue,
          s.chairpersonName,
          `${s.quorumPresent}/${s.quorumRequired}`,
          s.minutesRefNumber || '',
          s.status
        ])
      );
    } else if (activeTab === 'resolutions') {
      const rowsToExport =
        filteredResolutionsRef.current.length > 0 || scopedResolutions.length === 0
          ? filteredResolutionsRef.current
          : scopedResolutions;
      exportRowsToCsv(
        'lhse_meeting_resolutions.csv',
        ['Code', 'ResolutionNumber', 'Meeting', 'Subject', 'Department', 'Responsible', 'Deadline', 'CompletedDate', 'Priority', 'Status', 'ProgressNotes'],
        rowsToExport.map((r) => [
          r.resolutionCode,
          r.resolutionNumber,
          r.meetingTitle,
          r.subject,
          formatDepartmentCode(r.departmentId),
          r.responsiblePersonName,
          r.targetDeadline,
          r.completedDate || '',
          r.priority,
          r.status,
          r.progressNotes || ''
        ])
      );
    } else {
      exportRowsToCsv(
        'lhse_meeting_delegates.csv',
        ['Code', 'Meeting', 'FullName', 'Position', 'Organization', 'Role', 'BriefingPackSent', 'Attendance'],
        filteredDelegates.map((d) => [
          d.delegateCode,
          d.meetingTitle,
          d.fullName,
          d.positionTitle,
          d.organizationName,
          d.delegateRole,
          d.briefingPackSent ? 'YES' : 'NO',
          d.attendanceStatus
        ])
      );
    }
    pushToast('success', isLo ? 'ສົ່ງອອກໄຟລ໌ CSV ສຳເລັດ' : 'CSV exported');
  };

  return (
    <div className="space-y-5">
      <ModuleBanner
        icon={<Landmark className="w-5 h-5" />}
        tone="navy"
        title={isLo ? 'ວຽກກອງປະຊຸມ ລຮລ' : 'LHSE Corporate & Board Meetings'}
        subtitle={
          isLo
            ? 'ຄຸ້ມຄອງກອງປະຊຸມສະພາບໍລິຫານ, ຄະນະອຳນວຍການ ລຮລ, ຜູ້ຖືຮຸ້ນ/ບໍລິສັດຮ່ວມທຶນ, ມະຕິກອງປະຊຸມ ແລະ ຄະນະຜູ້ແທນ'
            : 'Manage LHSE Board of Directors, Executive Committee, Shareholder/JV sessions, official resolutions, and delegate attendance'
        }
        rightContent={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" onClick={handleExportCsv}>
              <Download className="w-4 h-4" />
              {isLo ? 'ສົ່ງອອກ CSV' : 'Export CSV'}
            </Button>
            {activeTab === 'sessions' && canContribute && (
              <Button variant="primary" size="sm" onClick={openNewSessionModal}>
                <Plus className="w-4 h-4" />
                {isLo ? 'ສ້າງກອງປະຊຸມ ລຮລ' : 'New LHSE Session'}
              </Button>
            )}
            {activeTab === 'resolutions' && canContribute && (
              <Button variant="primary" size="sm" onClick={() => openNewResolutionModal()}>
                <Plus className="w-4 h-4" />
                {isLo ? 'ບັນທຶກມະຕິ ລຮລ' : 'Add Resolution'}
              </Button>
            )}
            {activeTab === 'delegates' && canContribute && (
              <Button variant="primary" size="sm" onClick={openNewDelegateModal}>
                <Plus className="w-4 h-4" />
                {isLo ? 'ເພີ່ມຜູ້ແທນເຂົ້າຮ່ວມ' : 'Add Delegate'}
              </Button>
            )}
          </div>
        }
      />

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <KpiCard
          title={isLo ? 'ກອງປະຊຸມ ລຮລ ກຳລັງຈະມາ' : 'Upcoming LHSE Sessions'}
          value={upcomingSessionsCount}
          subtitle={
            isLo
              ? `ສຳເລັດແລ້ວ ${completedSessionsCount} / ${scopedSessions.length} ຄັ້ງ`
              : `${completedSessionsCount} of ${scopedSessions.length} completed`
          }
          icon={<CalendarCheck2 className="w-4 h-4" />}
          tone="primary"
        />
        <KpiCard
          title={isLo ? 'ມະຕິລໍຖ້າຈັດຕັ້ງປະຕິບັດ' : 'Active Resolutions'}
          value={openResolutionsCount}
          subtitle={
            isLo
              ? `ກາຍກຳນົດ ${resolutionSummary.overdue} · ໃກ້ກຳນົດ ${resolutionSummary.dueSoon} · ລວມ ${scopedResolutions.length}`
              : `${resolutionSummary.overdue} overdue · ${resolutionSummary.dueSoon} due ≤7d · ${scopedResolutions.length} total`
          }
          icon={<ScrollText className="w-4 h-4" />}
          tone={resolutionSummary.overdue > 0 ? 'warning' : openResolutionsCount > 0 ? 'primary' : 'default'}
        />
        <KpiCard
          title={isLo ? 'ອັດຕາຈັດຕັ້ງປະຕິບັດມະຕິ' : 'Resolution Implementation'}
          value={`${implementationRatePct}%`}
          subtitle={
            isLo
              ? `ສຳເລັດ ${implementedResolutionsCount} ມະຕິ`
              : `${implementedResolutionsCount} implemented`
          }
          icon={<CheckCircle2 className="w-4 h-4" />}
          tone="success"
        />
        <KpiCard
          title={isLo ? 'ຜູ້ແທນຢືນຢັນ / ເອກະສານ' : 'Confirmed Delegates'}
          value={`${confirmedDelegatesCount}/${scopedDelegates.length}`}
          subtitle={
            isLo
              ? `ສົ່ງເອກະສານປະກອບແລ້ວ ${briefingSentCount} ທ່ານ`
              : `Briefing pack sent to ${briefingSentCount}`
          }
          icon={<Users className="w-4 h-4" />}
          tone="teal"
        />
      </div>

      {/* Main Workspace */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 space-y-4">
        <Tabs
          activeId={activeTab}
          onChange={(id) => setActiveTab(id as 'sessions' | 'resolutions' | 'delegates')}
          items={[
            {
              id: 'sessions',
              label: isLo
                ? `ຕາຕະລາງກອງປະຊຸມ ລຮລ (${scopedSessions.length})`
                : `LHSE Sessions (${scopedSessions.length})`
            },
            {
              id: 'resolutions',
              label: isLo
                ? `ມະຕິກອງປະຊຸມ ລຮລ (${scopedResolutions.length})`
                : `Official Resolutions (${scopedResolutions.length})`
            },
            {
              id: 'delegates',
              label: isLo
                ? `ຄະນະຜູ້ແທນ & ເອກະສານ (${scopedDelegates.length})`
                : `Delegates & Papers (${scopedDelegates.length})`
            }
          ]}
        />

        {activeTab === 'sessions' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={sessionSearch}
                  onChange={(e) => setSessionSearch(e.target.value)}
                  placeholder={isLo ? 'ຄົ້ນຫາລະຫັດ, ຄັ້ງທີ, ຫົວຂໍ້, ປະທານ, ເລກທີບົດບັນທຶກ...' : 'Search code, session, title, chair...'}
                  className="w-full min-h-[40px] pl-9 pr-3 py-2 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>
              <Select
                value={sessionCatFilter}
                onChange={(e) => setSessionCatFilter(e.target.value as 'ALL' | LhseMeetingCategory)}
                options={[
                  { value: 'ALL', label: isLo ? 'ທຸກປະເພດກອງປະຊຸມ ລຮລ' : 'All Session Categories' },
                  ...(Object.keys(CATEGORY_LABELS) as LhseMeetingCategory[]).map((k) => ({
                    value: k,
                    label: isLo ? CATEGORY_LABELS[k].lo : CATEGORY_LABELS[k].en
                  }))
                ]}
              />
              <MultiSelectStatusFilter
                align="right"
                options={sessionStatusOptions}
                selectedValues={sessionStatusFilter}
                onChange={(vals) => setSessionStatusFilter(vals as LhseMeetingStatus[])}
                allLabel={isLo ? 'ທຸກສະຖານະ' : 'All Statuses'}
              />
            </div>

            <DataTable
              columns={sessionColumns}
              data={filteredSessions}
              keyExtractor={(r) => r.id}
              hideAutoStatusFilter
              bulkStatusAction={{
                enabled: canContribute,
                isRowSelectable: (r) => canGovern || r.createdBy === profile.uid,
                options: (Object.keys(MEETING_STATUS_LABELS) as LhseMeetingStatus[]).map((k) => ({
                  value: k,
                  label: isLo ? MEETING_STATUS_LABELS[k].lo : MEETING_STATUS_LABELS[k].en
                })),
                getRowStatus: (r) => r.status,
                onApplyStatus: handleBulkSessionStatus
              }}
              emptyTitle={isLo ? 'ຍັງບໍ່ມີລາຍການກອງປະຊຸມ ລຮລ' : 'No LHSE sessions scheduled yet'}
              emptyDescription={
                isLo
                  ? 'ກົດປຸ່ມ "ສ້າງກອງປະຊຸມ ລຮລ" ເພື່ອບັນທຶກກອງປະຊຸມສະພາບໍລິຫານ, ຄະນະອຳນວຍການ ຫຼື ຜູ້ຖືຮຸ້ນ'
                  : 'Click "New LHSE Session" to schedule a Board, Executive, or Shareholder/JV meeting'
              }
            />
          </div>
        )}

        {activeTab === 'resolutions' && (
          <LhseResolutionTrackerView
            profile={profile}
            lang={lang}
            units={units}
            activeEmployees={activeEmployees}
            sessions={scopedSessions}
            resolutions={scopedResolutions}
            selectedSessionId={selectedResolutionSessionId}
            onSelectSessionId={setSelectedResolutionSessionId}
            canGovern={canGovern}
            canContribute={canContribute}
            saving={saving}
            onOpenCreateResolution={(presetSessionId) => openNewResolutionModal(presetSessionId)}
            onQuickTransition={handleTransitionResolution}
            onBulkTransition={handleBulkResolutionStatus}
            onSaveResolutionUpdate={handleSaveResolutionUpdate}
            onFilteredChange={handleFilteredResolutionsChange}
          />
        )}

        {activeTab === 'delegates' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={delSearch}
                  onChange={(e) => setDelSearch(e.target.value)}
                  placeholder={isLo ? 'ຄົ້ນຫາຊື່ຜູ້ແທນ, ຕຳແໜ່ງ, ອົງກອນ, ກອງປະຊຸມ...' : 'Search delegate name, title, organization...'}
                  className="w-full min-h-[40px] pl-9 pr-3 py-2 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>
              <MultiSelectStatusFilter
                align="right"
                options={delegateStatusOptions}
                selectedValues={delAttendanceFilter}
                onChange={(vals) => setDelAttendanceFilter(vals as LhseDelegateAttendance[])}
                allLabel={isLo ? 'ທຸກສະຖານະການເຂົ້າຮ່ວມ' : 'All Attendance Statuses'}
              />
            </div>

            <DataTable
              columns={delegateColumns}
              data={filteredDelegates}
              keyExtractor={(r) => r.id}
              hideAutoStatusFilter
              bulkStatusAction={{
                enabled: canContribute,
                isRowSelectable: (r) => canGovern || r.createdBy === profile.uid,
                options: (Object.keys(ATTENDANCE_LABELS) as LhseDelegateAttendance[]).map((k) => ({
                  value: k,
                  label: isLo ? ATTENDANCE_LABELS[k].lo : ATTENDANCE_LABELS[k].en
                })),
                getRowStatus: (r) => r.attendanceStatus,
                onApplyStatus: handleBulkDelegateStatus
              }}
              emptyTitle={isLo ? 'ຍັງບໍ່ມີລາຍຊື່ຄະນະຜູ້ແທນ' : 'No meeting delegates registered yet'}
              emptyDescription={
                isLo
                  ? 'ເພີ່ມລາຍຊື່ກຳມະການສະພາບໍລິຫານ, ຄະນະອຳນວຍການ, ຜູ້ແທນກະຊວງ ແລະ ຄູ່ຮ່ວມທຶນພ້ອມສະຖານະສົ່ງເອກະສານ'
                  : 'Add Board members, executives, ministry delegates, and JV representatives along with briefing pack delivery status'
              }
            />
          </div>
        )}
      </div>

      {/* Modal: New LHSE Session */}
      <Modal
        open={sessionModalOpen}
        onClose={() => setSessionModalOpen(false)}
        title={isLo ? 'ສ້າງກອງປະຊຸມ ລຮລ ໃໝ່' : 'Schedule LHSE Corporate Session'}
        maxWidth="max-w-2xl"
      >
        <form onSubmit={(e) => void handleSaveSession(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label={isLo ? 'ຄັ້ງທີ / ສະໄໝປະຊຸມ *' : 'Session Number *'}
              value={sNumber}
              onChange={(e) => setSNumber(e.target.value)}
              placeholder={isLo ? 'ຄັ້ງທີ I / 2026' : 'Session I / 2026'}
              maxLength={64}
              required
            />
            <Select
              label={isLo ? 'ປະເພດກອງປະຊຸມ ລຮລ' : 'Session Category'}
              value={sCategory}
              onChange={(e) => setSCategory(e.target.value as LhseMeetingCategory)}
              options={(Object.keys(CATEGORY_LABELS) as LhseMeetingCategory[]).map((k) => ({
                value: k,
                label: isLo ? CATEGORY_LABELS[k].lo : CATEGORY_LABELS[k].en
              }))}
            />
          </div>
          <Input
            label={isLo ? 'ຫົວຂໍ້ກອງປະຊຸມ ລຮລ *' : 'Session Title *'}
            value={sTitle}
            onChange={(e) => setSTitle(e.target.value)}
            placeholder={isLo ? 'ກອງປະຊຸມສະພາບໍລິຫານ ລຮລ ສະໄໝສາມັນ ຄັ້ງທີ I ປະຈຳປີ 2026' : 'LHSE Regular Board of Directors Meeting'}
            maxLength={180}
            required
          />
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Input
              type="date"
              label={isLo ? 'ວັນທີປະຊຸມ *' : 'Date *'}
              value={sDate}
              onChange={(e) => setSDate(e.target.value)}
              required
            />
            <Input
              type="time"
              label={isLo ? 'ເວລາເລີ່ມ' : 'Start Time'}
              value={sStart}
              onChange={(e) => setSStart(e.target.value)}
              required
            />
            <Input
              type="time"
              label={isLo ? 'ເວລາສິ້ນສຸດ' : 'End Time'}
              value={sEnd}
              onChange={(e) => setSEnd(e.target.value)}
              required
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label={isLo ? 'ສະຖານທີ່ຈັດກອງປະຊຸມ *' : 'Venue *'}
              value={sVenue}
              onChange={(e) => setSVenue(e.target.value)}
              maxLength={160}
              required
            />
            {canGovern && (
              <Select
                label={isLo ? 'ພາກສ່ວນເຈົ້າພາບ' : 'Host Department'}
                value={sDeptId}
                onChange={(e) => setSDeptId(e.target.value)}
                options={units
                  .filter((u) => u.status === 'ACTIVE')
                  .map((u) => ({
                    value: u.departmentId,
                    label: `${formatDepartmentCode(u.code || u.departmentId)} — ${isLo ? u.nameLo : u.nameEn}`
                  }))}
              />
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Input
              label={isLo ? 'ປະທານກອງປະຊຸມ *' : 'Chairperson *'}
              value={sChair}
              onChange={(e) => setSChair(e.target.value)}
              maxLength={120}
              required
            />
            <Input
              label={isLo ? 'ເລຂານຸການກອງປະຊຸມ' : 'Session Secretary'}
              value={sSecretary}
              onChange={(e) => setSSecretary(e.target.value)}
              maxLength={120}
            />
            <Input
              type="number"
              min={1}
              max={500}
              label={isLo ? 'ອົງປະຊຸມຂັ້ນຕ່ຳ (ທ່ານ)' : 'Required Quorum'}
              value={sQuorumReq}
              onChange={(e) => setSQuorumReq(e.target.value)}
            />
          </div>
          <Textarea
            label={isLo ? 'ວາລະກອງປະຊຸມສຳຄັນ *' : 'Agenda Overview *'}
            value={sAgenda}
            onChange={(e) => setSAgenda(e.target.value)}
            rows={3}
            maxLength={1200}
            placeholder={isLo ? '1. ລາຍງານຜົນການດຳເນີນທຸລະກິດ ລຮລ\n2. ແຜນການລົງທຶນ ແລະ ເງິນປັນຜົນ...' : '1. LHSE performance report\n2. Investment & dividend plan...'}
            required
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setSessionModalOpen(false)}>
              {isLo ? 'ຍົກເລີກ' : 'Cancel'}
            </Button>
            <Button type="submit" variant="primary" disabled={saving}>
              {saving ? (isLo ? 'ກຳລັງບັນທຶກ...' : 'Saving...') : isLo ? 'ບັນທຶກກອງປະຊຸມ ລຮລ' : 'Save Session'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal: Close Session & Record Official Minutes */}
      <Modal
        open={Boolean(completeTarget)}
        onClose={() => setCompleteTarget(null)}
        title={
          isLo
            ? `ປິດກອງປະຊຸມ & ບັນທຶກບົດສະຫຼຸບ · ${completeTarget?.sessionCode || ''}`
            : `Close Session & Record Minutes · ${completeTarget?.sessionCode || ''}`
        }
        maxWidth="max-w-xl"
      >
        <div className="space-y-4">
          <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
            {completeTarget?.title}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label={isLo ? 'ເລກທີບົດບັນທຶກກອງປະຊຸມ' : 'Minutes Reference No.'}
              value={minutesRefInput}
              onChange={(e) => setMinutesRefInput(e.target.value)}
              placeholder="012/ບບ.ລຮລ"
              maxLength={64}
            />
            <Input
              type="number"
              min={0}
              max={500}
              label={isLo ? 'ຈຳນວນຜູ້ແທນເຂົ້າຮ່ວມຕົວຈິງ' : 'Quorum Present'}
              value={quorumPresentInput}
              onChange={(e) => setQuorumPresentInput(e.target.value)}
            />
          </div>
          <Textarea
            label={isLo ? 'ສະຫຼຸບຜົນກອງປະຊຸມ ແລະ ທິດຊີ້ນຳສຳຄັນ' : 'Official Minutes Summary'}
            value={minutesSummaryInput}
            onChange={(e) => setMinutesSummaryInput(e.target.value)}
            rows={4}
            maxLength={1500}
            placeholder={isLo ? 'ບັນທຶກເນື້ອໃນມະຕິຕົກລົງສຳຄັນ ແລະ ທິດທາງຈັດຕັ້ງປະຕິບັດ...' : 'Summarize official decisions and directives...'}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setCompleteTarget(null)}>
              {isLo ? 'ຍົກເລີກ' : 'Cancel'}
            </Button>
            <Button
              type="button"
              variant="primary"
              disabled={saving}
              onClick={() =>
                completeTarget &&
                void handleTransitionSession(completeTarget, 'COMPLETED', {
                  minutesRefNumber: minutesRefInput,
                  quorumPresent: Number(quorumPresentInput) || 0,
                  minutesSummary: minutesSummaryInput
                })
              }
            >
              <FileCheck2 className="w-4 h-4" />
              {isLo ? 'ຢືນຢັນປິດກອງປະຊຸມ' : 'Confirm Complete'}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Modal: Add Official Resolution */}
      <Modal
        open={resModalOpen}
        onClose={() => setResModalOpen(false)}
        title={isLo ? 'ບັນທຶກມະຕິກອງປະຊຸມ ລຮລ' : 'Record Official LHSE Resolution'}
        maxWidth="max-w-2xl"
      >
        <form onSubmit={(e) => void handleSaveResolution(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select
              label={isLo ? 'ກອງປະຊຸມ ລຮລ ອ້າງອີງ' : 'Reference LHSE Session'}
              value={rMeetingId}
              onChange={(e) => setRMeetingId(e.target.value)}
              options={[
                { value: '', label: isLo ? '— ກອງປະຊຸມ ລຮລ ທົ່ວໄປ —' : '— General LHSE Session —' },
                ...scopedSessions.map((s) => ({
                  value: s.id,
                  label: `${s.sessionCode} · ${s.title}`
                }))
              ]}
            />
            <Input
              label={isLo ? 'ເລກທີມະຕິ *' : 'Resolution Number *'}
              value={rNumber}
              onChange={(e) => setRNumber(e.target.value)}
              placeholder="001/ລຮລ.2026"
              maxLength={64}
              required
            />
          </div>
          <Input
            label={isLo ? 'ຫົວຂໍ້ມະຕິຕົກລົງ *' : 'Resolution Subject *'}
            value={rSubject}
            onChange={(e) => setRSubject(e.target.value)}
            maxLength={200}
            required
          />
          <Textarea
            label={isLo ? 'ເນື້ອໃນມະຕິ / ຄຳຊີ້ນຳ *' : 'Decision / Directive Text *'}
            value={rDecision}
            onChange={(e) => setRDecision(e.target.value)}
            rows={3}
            maxLength={1200}
            required
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select
              label={isLo ? 'ຜູ້ຮັບຜິດຊອບຫຼັກ (ທະບຽນພະນັກງານ)' : 'Lead Responsible Officer'}
              value={rEmpId}
              onChange={(e) => setREmpId(e.target.value)}
              options={[
                { value: '', label: `${profile.displayName || profile.email} (${isLo ? 'ຕົນເອງ' : 'Self'})` },
                ...activeEmployees.map((emp) => ({
                  value: emp.id,
                  label: `${emp.employeeCode} · ${isLo ? emp.fullNameLo : emp.fullNameEn || emp.fullNameLo}`
                }))
              ]}
            />
            {canGovern && (
              <Select
                label={isLo ? 'ພະແນກຈັດຕັ້ງປະຕິບັດ' : 'Responsible Department'}
                value={rDeptId}
                onChange={(e) => setRDeptId(e.target.value)}
                options={units
                  .filter((u) => u.status === 'ACTIVE')
                  .map((u) => ({
                    value: u.departmentId,
                    label: `${formatDepartmentCode(u.code || u.departmentId)} — ${isLo ? u.nameLo : u.nameEn}`
                  }))}
              />
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Input
                type="date"
                label={isLo ? 'ກຳນົດສຳເລັດ *' : 'Target Deadline *'}
                value={rDeadline}
                onChange={(e) => setRDeadline(e.target.value)}
                required
              />
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { label: '+7d', value: addCalendarDaysIso(todayIso, 7) },
                  { label: '+14d', value: addCalendarDaysIso(todayIso, 14) },
                  { label: '+30d', value: addCalendarDaysIso(todayIso, 30) },
                  { label: isLo ? 'ທ້າຍເດືອນ' : 'End of Month', value: endOfMonthIso(todayIso) }
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => setRDeadline(preset.value)}
                    className="px-2 py-1 text-[11px] font-medium font-mono tabular-nums rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
            <Select
              label={isLo ? 'ລະດັບຄວາມສຳຄັນ' : 'Priority'}
              value={rPriority}
              onChange={(e) => setRPriority(e.target.value as LhseResolutionPriority)}
              options={(Object.keys(RESOLUTION_PRIORITY_LABELS) as LhseResolutionPriority[]).map((k) => ({
                value: k,
                label: isLo ? RESOLUTION_PRIORITY_LABELS[k].lo : RESOLUTION_PRIORITY_LABELS[k].en
              }))}
            />
          </div>
          <Textarea
            label={isLo ? 'ໝາຍເຫດ / ຄວາມຄືບໜ້າເບື້ອງຕົ້ນ' : 'Initial Progress Notes'}
            value={rNotes}
            onChange={(e) => setRNotes(e.target.value)}
            rows={2}
            maxLength={800}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setResModalOpen(false)}>
              {isLo ? 'ຍົກເລີກ' : 'Cancel'}
            </Button>
            <Button type="submit" variant="primary" disabled={saving}>
              {saving ? (isLo ? 'ກຳລັງບັນທຶກ...' : 'Saving...') : isLo ? 'ບັນທຶກມະຕິ' : 'Save Resolution'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal: Add Delegate */}
      <Modal
        open={delModalOpen}
        onClose={() => setDelModalOpen(false)}
        title={isLo ? 'ເພີ່ມຜູ້ແທນເຂົ້າຮ່ວມກອງປະຊຸມ ລຮລ' : 'Add LHSE Meeting Delegate'}
        maxWidth="max-w-xl"
      >
        <form onSubmit={(e) => void handleSaveDelegate(e)} className="space-y-4">
          <Select
            label={isLo ? 'ກອງປະຊຸມ ລຮລ ອ້າງອີງ' : 'LHSE Session'}
            value={dMeetingId}
            onChange={(e) => setDMeetingId(e.target.value)}
            options={[
              { value: '', label: isLo ? '— ກອງປະຊຸມ ລຮລ ທົ່ວໄປ —' : '— General LHSE Session —' },
              ...scopedSessions.map((s) => ({
                value: s.id,
                label: `${s.sessionCode} · ${s.title}`
              }))
            ]}
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label={isLo ? 'ຊື່ ແລະ ນາມສະກຸນຜູ້ແທນ *' : 'Delegate Full Name *'}
              value={dName}
              onChange={(e) => setDName(e.target.value)}
              maxLength={120}
              required
            />
            <Input
              label={isLo ? 'ຕຳແໜ່ງ *' : 'Position / Title *'}
              value={dPosition}
              onChange={(e) => setDPosition(e.target.value)}
              maxLength={140}
              required
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label={isLo ? 'ພາກສ່ວນ / ອົງກອນສັງກັດ *' : 'Organization *'}
              value={dOrg}
              onChange={(e) => setDOrg(e.target.value)}
              maxLength={140}
              required
            />
            <Select
              label={isLo ? 'ບົດບາດໃນກອງປະຊຸມ' : 'Delegate Role'}
              value={dRole}
              onChange={(e) => setDRole(e.target.value as LhseDelegateRole)}
              options={(Object.keys(DELEGATE_ROLE_LABELS) as LhseDelegateRole[]).map((k) => ({
                value: k,
                label: isLo ? DELEGATE_ROLE_LABELS[k].lo : DELEGATE_ROLE_LABELS[k].en
              }))}
            />
          </div>
          <Select
            label={isLo ? 'ສະຖານະສົ່ງເອກະສານປະກອບກອງປະຊຸມ' : 'Briefing Pack Sent'}
            value={dBriefingSent}
            onChange={(e) => setDBriefingSent(e.target.value as 'YES' | 'NO')}
            options={[
              { value: 'YES', label: isLo ? 'ສົ່ງເອກະສານປະກອບແລ້ວ' : 'Yes — Sent' },
              { value: 'NO', label: isLo ? 'ຍັງບໍ່ທັນສົ່ງ' : 'No — Pending' }
            ]}
          />
          <Textarea
            label={isLo ? 'ໝາຍເຫດ' : 'Notes'}
            value={dNotes}
            onChange={(e) => setDNotes(e.target.value)}
            rows={2}
            maxLength={500}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setDelModalOpen(false)}>
              {isLo ? 'ຍົກເລີກ' : 'Cancel'}
            </Button>
            <Button type="submit" variant="primary" disabled={saving}>
              {saving ? (isLo ? 'ກຳລັງບັນທຶກ...' : 'Saving...') : isLo ? 'ບັນທຶກຜູ້ແທນ' : 'Save Delegate'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
