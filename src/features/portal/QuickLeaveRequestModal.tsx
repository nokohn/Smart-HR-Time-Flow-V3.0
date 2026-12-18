import React from 'react';
import { AlertTriangle, CalendarDays, Send } from 'lucide-react';
import { Button, DatePicker, Input, Modal, Select } from '../../components/ui';
import { useToast } from '../../hooks/useToast';
import { saveScopedDoc, updateScopedDoc, writeAuditLog } from '../../services/firestoreService';
import { calculateLeaveRequestDays, getVientianeTodayIso } from '../../utils/leaveCalendar';
import { formatDays } from '../../utils/laoLabels';
import type {
  EmployeeRecord,
  HolidayRecord,
  LanguageCode,
  LeaveBalanceRecord,
  LeaveRequestRecord,
  LeaveTypeRecord,
  UserProfile
} from '../../types/enterprise';

interface QuickLeaveRequestModalProps {
  open: boolean;
  onClose: () => void;
  profile: UserProfile;
  lang: LanguageCode;
  selfEmp?: EmployeeRecord;
  leaveTypes: LeaveTypeRecord[];
  leaveBalances: LeaveBalanceRecord[];
  leaveRequests: LeaveRequestRecord[];
  holidays: HolidayRecord[];
  editingRequest?: LeaveRequestRecord | null;
}

export const QuickLeaveRequestModal: React.FC<QuickLeaveRequestModalProps> = ({
  open,
  onClose,
  profile,
  lang,
  selfEmp,
  leaveTypes,
  leaveBalances,
  leaveRequests,
  holidays,
  editingRequest
}) => {
  const { pushToast } = useToast();
  const isLo = lang === 'lo';
  const isReadOnlyUnassigned =
    profile.departmentId === 'UNASSIGNED' && profile.roleTemplate === 'EMPLOYEE_USER';

  const activeLeaveTypes = React.useMemo(() => {
    const approved = leaveTypes.filter((lt) => lt.status === 'ACTIVE' && lt.approvalStatus === 'APPROVED');
    return approved.length > 0 ? approved : leaveTypes.filter((lt) => lt.status !== 'ARCHIVED');
  }, [leaveTypes]);

  const todayIso = React.useMemo(() => getVientianeTodayIso(), []);
  const [leaveTypeId, setLeaveTypeId] = React.useState('');
  const [startDate, setStartDate] = React.useState(todayIso);
  const [endDate, setEndDate] = React.useState(todayIso);
  const [excludeNonWorkingDays, setExcludeNonWorkingDays] = React.useState(true);
  const [isHalfDay, setIsHalfDay] = React.useState(false);
  const [reason, setReason] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    if (editingRequest) {
      setLeaveTypeId(editingRequest.leaveTypeId);
      setStartDate(editingRequest.startDate);
      setEndDate(editingRequest.endDate);
      setIsHalfDay(Boolean(editingRequest.isPartialDay));
      setExcludeNonWorkingDays(true);
      setReason(editingRequest.reason || '');
      return;
    }
    setLeaveTypeId(activeLeaveTypes[0]?.id || '');
    setStartDate(todayIso);
    setEndDate(todayIso);
    setExcludeNonWorkingDays(true);
    setIsHalfDay(false);
    setReason('');
  }, [open, editingRequest, activeLeaveTypes, todayIso]);

  const selectedLeaveType = React.useMemo(
    () => activeLeaveTypes.find((lt) => lt.id === leaveTypeId) || activeLeaveTypes[0] || null,
    [activeLeaveTypes, leaveTypeId]
  );

  const duration = React.useMemo(
    () =>
      calculateLeaveRequestDays({
        startDate,
        endDate,
        holidays,
        excludeNonWorkingDays,
        isHalfDay: Boolean(selectedLeaveType?.allowPartialDay && isHalfDay)
      }),
    [startDate, endDate, holidays, excludeNonWorkingDays, selectedLeaveType?.allowPartialDay, isHalfDay]
  );

  const currentYear = React.useMemo(() => {
    const parsedYear = Number((startDate || todayIso).slice(0, 4));
    return Number.isFinite(parsedYear) ? parsedYear : new Date().getUTCFullYear();
  }, [startDate, todayIso]);

  const estimatedRemaining = React.useMemo(() => {
    if (!selectedLeaveType) return null;
    const empId = selfEmp?.id || profile.uid;
    const bal = leaveBalances.find(
      (b) =>
        b.leaveTypeId === selectedLeaveType.id &&
        b.year === currentYear &&
        (b.employeeId === empId || b.createdBy === profile.uid)
    );
    if (bal) return bal.remaining;
    const usedApproved = leaveRequests
      .filter(
        (r) =>
          r.status === 'APPROVED' &&
          r.leaveTypeId === selectedLeaveType.id &&
          (r.employeeId === empId || r.createdBy === profile.uid) &&
          (r.startDate || '').startsWith(String(currentYear))
      )
      .reduce((acc, r) => acc + (r.daysRequested || 0), 0);
    return Math.max(0, Math.round((selectedLeaveType.annualEntitlementDays - usedApproved) * 10) / 10);
  }, [selectedLeaveType, leaveBalances, leaveRequests, selfEmp?.id, profile.uid, currentYear]);

  const isCrossYearRange = Boolean(
    startDate && endDate && startDate.length >= 4 && endDate.length >= 4 && startDate.slice(0, 4) !== endDate.slice(0, 4)
  );

  const exceedsBalance =
    estimatedRemaining !== null && duration.isValidRange && duration.requestedDays > estimatedRemaining;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnlyUnassigned) {
      pushToast(
        'error',
        isLo
          ? 'ບັນຊີລໍຖ້າກຳນົດພະແນກ (Read-Only): ກະລຸນາລໍຖ້າຜູ້ຄຸ້ມຄອງລະບົບອະນຸມັດພະແນກກ່ອນ'
          : 'Read-only onboarding account: administrator must assign an LHSE department first'
      );
      return;
    }
    if (!selectedLeaveType) {
      pushToast('error', isLo ? 'ກະລຸນາເລືອກປະເພດການລາພັກ' : 'Please select a leave type');
      return;
    }
    if (isCrossYearRange) {
      pushToast(
        'error',
        isLo
          ? 'ບໍ່ສາມາດຍື່ນລາພັກຂ້າມປີປະຕິທິນໄດ້ — ກະລຸນາແຍກໃບຄຳຮ້ອງຕາມແຕ່ລະປີ'
          : 'Cross-year leave requests are not allowed — please split into separate requests per calendar year'
      );
      return;
    }
    if (!duration.isValidRange || duration.requestedDays <= 0) {
      pushToast(
        'error',
        isLo
          ? 'ວັນທີບໍ່ຖືກຕ້ອງ ຫຼື ຈຳນວນມື້ລາພັກຕ້ອງຫຼາຍກວ່າ 0'
          : 'Invalid date range or requested days must be greater than 0'
      );
      return;
    }
    const cleanReason = reason.trim();
    if (cleanReason.length < 3) {
      pushToast('error', isLo ? 'ກະລຸນາລະບຸເຫດຜົນການລາພັກ (ຢ່າງໜ້ອຍ 3 ຕົວອັກສອນ)' : 'Please enter a leave reason (at least 3 characters)');
      return;
    }

    setSubmitting(true);
    try {
      const deptId = selfEmp?.departmentId || profile.departmentId;
      const empId = selfEmp?.id || profile.uid;
      const nowIso = new Date().toISOString();

      if (editingRequest) {
        await updateScopedDoc('leave_requests', editingRequest.id, {
          leaveTypeId: selectedLeaveType.id,
          startDate,
          endDate,
          daysRequested: duration.requestedDays,
          isPartialDay: duration.requestedDays < 1,
          reason: cleanReason.slice(0, 500),
          status: 'SUBMITTED',
          updatedAt: nowIso,
          version: (editingRequest.version || 1) + 1
        });
        await writeAuditLog(
          profile,
          'LEAVE_REQUEST_RESUBMITTED',
          'LEAVE',
          editingRequest.id,
          'SUCCESS',
          `${selectedLeaveType.code} · ${duration.requestedDays}d (${startDate} → ${endDate})`,
          deptId
        ).catch(() => {});
        pushToast('success', isLo ? 'ສົ່ງຄືນຄຳຮ້ອງລາພັກສຳເລັດແລ້ວ' : 'Leave request resubmitted for approval');
      } else {
        const id = `lr-${Date.now()}`;
        await saveScopedDoc('leave_requests', id, {
          id,
          organizationId: 'LHSE',
          departmentId: deptId,
          employeeId: empId,
          leaveTypeId: selectedLeaveType.id,
          startDate,
          endDate,
          daysRequested: duration.requestedDays,
          isPartialDay: duration.requestedDays < 1,
          reason: cleanReason.slice(0, 500),
          status: 'SUBMITTED',
          createdAt: nowIso,
          createdBy: profile.uid,
          version: 1
        });
        await writeAuditLog(
          profile,
          'LEAVE_REQUEST_SUBMITTED',
          'LEAVE',
          id,
          'SUCCESS',
          `${selectedLeaveType.code} · ${duration.requestedDays}d (${startDate} → ${endDate})`,
          deptId
        ).catch(() => {});
        pushToast('success', isLo ? 'ສົ່ງຄຳຮ້ອງລາພັກສຳເລັດແລ້ວ (ລໍຖ້າອະນຸມັດ)' : 'Leave request submitted (pending approval)');
      }

      onClose();
    } catch (err) {
      pushToast(
        'error',
        err instanceof Error ? err.message : isLo ? 'ບໍ່ສາມາດສົ່ງຄຳຮ້ອງລາພັກໄດ້' : 'Failed to submit leave request'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      maxWidth="max-w-xl"
      title={
        editingRequest
          ? isLo
            ? 'ແກ້ໄຂ ແລະ ສົ່ງຄືນຄຳຮ້ອງລາພັກ'
            : 'Revise & Resubmit Leave Request'
          : isLo
          ? 'ຍື່ນຄຳຮ້ອງຂໍລາພັກດ່ວນ'
          : 'Quick Leave Request'
      }
    >
      {activeLeaveTypes.length === 0 ? (
        <div className="p-4 text-sm text-slate-600 dark:text-slate-300">
          {isLo
            ? 'ຍັງບໍ່ມີປະເພດການລາພັກທີ່ອະນຸມັດໃນລະບົບ. ກະລຸນາຕິດຕໍ່ຝ່າຍ HR.'
            : 'No approved leave types configured yet. Please contact HR.'}
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <Select
            label={isLo ? 'ປະເພດການລາພັກ*' : 'Leave Type*'}
            value={selectedLeaveType?.id || ''}
            onChange={(e) => setLeaveTypeId(e.target.value)}
            options={activeLeaveTypes.map((lt) => ({
              value: lt.id,
              label: `${isLo ? lt.nameLo : lt.nameEn || lt.nameLo} (${lt.code} · ${lt.annualEntitlementDays}d)`
            }))}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <DatePicker
              label={isLo ? 'ວັນທີເລີ່ມ*' : 'Start Date*'}
              value={startDate}
              onChange={(e) => {
                const v = e.target.value;
                setStartDate(v);
                if (v > endDate) setEndDate(v);
              }}
              required
            />
            <DatePicker
              label={isLo ? 'ວັນທີສິ້ນສຸດ*' : 'End Date*'}
              value={endDate}
              min={startDate}
              onChange={(e) => setEndDate(e.target.value)}
              required
            />
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700 dark:text-slate-200">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={excludeNonWorkingDays}
                onChange={(e) => setExcludeNonWorkingDays(e.target.checked)}
                className="rounded border-slate-300 text-[#0755AD] focus:ring-[#0755AD]"
              />
              <span>{isLo ? 'ບໍ່ນັບວັນເສົາ-ອາທິດ ແລະ ວັນພັກລັດຖະການ' : 'Exclude weekends & official holidays'}</span>
            </label>

            {selectedLeaveType?.allowPartialDay && startDate === endDate && (
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isHalfDay}
                  onChange={(e) => setIsHalfDay(e.target.checked)}
                  className="rounded border-slate-300 text-[#0755AD] focus:ring-[#0755AD]"
                />
                <span>{isLo ? 'ລາເຄິ່ງມື້ (0.5 ມື້)' : 'Half-day (0.5 day)'}</span>
              </label>
            )}
          </div>

          <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <CalendarDays className="w-4 h-4 text-[#0755AD]" />
              <span>
                {isLo ? 'ຈຳນວນມື້ທີ່ຂໍລາ:' : 'Calculated Leave Days:'}{' '}
                <strong className="font-mono-tabular text-[#0755AD] dark:text-sky-400">
                  {duration.isValidRange ? formatDays(duration.requestedDays, lang) : '—'}
                </strong>
              </span>
            </div>
            {estimatedRemaining !== null && (
              <span className="font-mono-tabular text-slate-600 dark:text-slate-300">
                {isLo ? 'ສິດຄົງເຫຼືອ:' : 'Est. Remaining:'}{' '}
                <strong className={exceedsBalance ? 'text-[#C52828] dark:text-rose-400' : 'text-[#0D7A56] dark:text-emerald-400'}>
                  {formatDays(estimatedRemaining, lang)}
                </strong>
              </span>
            )}
          </div>

          {isCrossYearRange && (
            <div className="p-3 rounded-lg border border-rose-300 bg-rose-50 dark:border-rose-800 dark:bg-rose-950/30 text-xs text-rose-900 dark:text-rose-200 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>
                {isLo
                  ? 'ນະໂຍບາຍຍອດມື້ພັກປະຈຳປີ: ວັນທີເລີ່ມ ແລະ ວັນທີສິ້ນສຸດຕ້ອງຢູ່ພາຍໃນປີປະຕິທິນດຽວກັນ (ກະລຸນາແຍກເປັນ 2 ຄຳຮ້ອງ).'
                  : 'Annual leave ledger policy: Start and end dates must fall within the same calendar year (please split into two requests).'}
              </span>
            </div>
          )}

          {exceedsBalance && (
            <div className="p-3 rounded-lg border border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/30 text-xs text-amber-900 dark:text-amber-200 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>
                {isLo
                  ? `ໝາຍເຫດ: ຈຳນວນມື້ທີ່ຂໍ (${duration.requestedDays} ມື້) ເກີນຍອດຄົງເຫຼືອປະມານ (${estimatedRemaining} ມື້) — ການອະນຸມັດຕົວຈິງຈະກວດສອບຍອດຄົງເຫຼືອແບບ Atomic.`
                  : `Note: Requested days (${duration.requestedDays}) exceed estimated balance (${estimatedRemaining}); final approval enforces atomic balance validation.`}
              </span>
            </div>
          )}

          <Input
            label={isLo ? 'ເຫດຜົນການລາພັກ*' : 'Reason for Leave*'}
            value={reason}
            maxLength={500}
            onChange={(e) => setReason(e.target.value)}
            placeholder={isLo ? 'ຕົວຢ່າງ: ລາພັກປະຈຳປີ / ກວດສຸຂະພາບ...' : 'e.g. Annual family leave / medical appointment...'}
            required
          />

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <Button type="button" variant="outline" onClick={onClose} disabled={submitting}>
              {isLo ? 'ຍົກເລີກ' : 'Cancel'}
            </Button>
            <Button
              type="submit"
              disabled={submitting || isReadOnlyUnassigned || isCrossYearRange || !duration.isValidRange || duration.requestedDays <= 0}
            >
              <Send className="w-4 h-4" />
              {submitting
                ? isLo
                  ? 'ກຳລັງສົ່ງ...'
                  : 'Submitting...'
                : editingRequest
                ? isLo
                  ? 'ສົ່ງຄືນຄຳຮ້ອງ'
                  : 'Resubmit Leave'
                : isLo
                ? 'ສົ່ງຄຳຮ້ອງລາພັກ'
                : 'Submit Leave Request'}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
};
