import React from 'react';
import { CheckCircle2, Flag, RotateCcw, ShieldAlert, Target, XCircle } from 'lucide-react';
import { Button, Modal, StatusBadge } from '../../components/ui';
import { useToast } from '../../hooks/useToast';
import { formatDepartmentCode, formatVientianeDateTime } from '../../services/firestoreService';
import { approveOrRejectKpiCheckinAtomic, KpiCheckinTransactionError } from '../../utils/kpiCheckins';
import { translateStatus } from '../../utils/laoLabels';
import type { KpiProgressCheckinRecord, LanguageCode, UserProfile } from '../../types/enterprise';

interface KpiCheckinReviewModalProps {
  open: boolean;
  onClose: () => void;
  checkin: KpiProgressCheckinRecord | null;
  employeeName?: string;
  employeeCode?: string;
  profile: UserProfile;
  lang: LanguageCode;
}

export const KpiCheckinReviewModal: React.FC<KpiCheckinReviewModalProps> = ({
  open,
  onClose,
  checkin,
  employeeName,
  employeeCode,
  profile,
  lang
}) => {
  const { pushToast } = useToast();
  const isLo = lang === 'lo';

  const [reviewerNotes, setReviewerNotes] = React.useState('');
  const [processing, setProcessing] = React.useState(false);

  React.useEffect(() => {
    if (open) {
      setReviewerNotes(checkin?.reviewerNotes || '');
    }
  }, [open, checkin]);

  if (!checkin) return null;

  const isMakerCheckerBlocked = checkin.createdBy === profile.uid;
  const isPending = checkin.status === 'SUBMITTED' || checkin.status === 'RETURNED';

  const handleDecision = async (decision: 'APPROVED' | 'RETURNED' | 'REJECTED') => {
    if (isMakerCheckerBlocked || !isPending) return;
    if ((decision === 'RETURNED' || decision === 'REJECTED') && reviewerNotes.trim().length < 3) {
      pushToast(
        'error',
        isLo
          ? 'ກະລຸນາລະບຸເຫດຜົນການສົ່ງຄືນ ຫຼື ປະຕິເສດ (ຢ່າງໜ້ອຍ 3 ຕົວອັກສອນ)'
          : 'Please enter reviewer notes explaining why this check-in is returned or rejected'
      );
      return;
    }

    setProcessing(true);
    try {
      const { nextStatus } = await approveOrRejectKpiCheckinAtomic({
        profile,
        checkin,
        decision,
        reviewerNotes
      });
      pushToast(
        'success',
        isLo
          ? `ດຳເນີນການລາຍງານ KPI ສຳເລັດ: ${translateStatus(nextStatus, lang)}`
          : `KPI check-in ${translateStatus(nextStatus, lang)}`
      );
      onClose();
    } catch (err) {
      if (err instanceof KpiCheckinTransactionError) {
        const msg =
          err.code === 'VERSION_CONFLICT'
            ? isLo
              ? 'ຂໍ້ມູນຖືກອັບເດດຈາກຜູ້ອື່ນແລ້ວ — ກະລຸນາໂຫຼດຄືນແລ້ວລອງໃໝ່'
              : 'Record was updated concurrently — please refresh and retry'
            : err.code === 'SELF_APPROVAL_PROHIBITED' || err.code === 'MAKER_CHECKER_VIOLATION'
            ? isLo
              ? 'ຫຼັກການ Maker-Checker: ບໍ່ສາມາດອະນຸມັດລາຍງານ KPI ຂອງຕົນເອງໄດ້'
              : 'Maker-checker violation: you cannot approve your own KPI check-in'
            : err.code === 'KPI_CHECKIN_ALREADY_FINALIZED' || err.code === 'ALREADY_FINALIZED'
            ? isLo
              ? 'ລາຍງານຄວາມຄືບໜ້າ KPI ນີ້ຖືກດຳເນີນການສຳເລັດແລ້ວ'
              : 'This KPI check-in has already been finalized'
            : err.message;
        pushToast('error', msg);
      } else {
        pushToast(
          'error',
          err instanceof Error
            ? err.message
            : isLo
            ? 'ບໍ່ສາມາດອະນຸມັດລາຍງານຄວາມຄືບໜ້າ KPI ໄດ້'
            : 'Failed to process KPI check-in decision'
        );
      }
    } finally {
      setProcessing(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      maxWidth="max-w-3xl"
      title={
        isLo
          ? `ກວດສອບ ແລະ ອະນຸມັດຄວາມຄືບໜ້າ KPI · ${checkin.cycleLabel}`
          : `Review & Approve KPI Check-In · ${checkin.cycleLabel}`
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 text-xs">
          <div className="space-y-0.5">
            <div className="font-semibold text-slate-900 dark:text-slate-100">
              {employeeName || checkin.employeeId}{' '}
              <span className="font-mono-tabular text-slate-500 dark:text-slate-400">
                ({employeeCode || checkin.employeeId} · {formatDepartmentCode(checkin.departmentId)})
              </span>
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-tabular">
              {isLo ? 'ສົ່ງເມື່ອ:' : 'Submitted:'} {formatVientianeDateTime(checkin.createdAt)}
            </div>
          </div>
          <StatusBadge status={checkin.status} />
        </div>

        {isMakerCheckerBlocked && isPending && (
          <div className="p-3 rounded-lg border border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/30 text-xs text-amber-900 dark:text-amber-200 flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>
              {isLo
                ? 'ຫຼັກການ Maker-Checker ຢ່າງເຂັ້ມງວດ: ທ່ານບໍ່ສາມາດອະນຸມັດລາຍງານຄວາມຄືບໜ້າ KPI ທີ່ທ່ານສົ່ງເອງໄດ້.'
                : 'Strict Maker-Checker: You cannot review or approve your own KPI progress check-in.'}
            </span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="p-3 rounded-lg border border-blue-200 dark:border-blue-800/70 bg-blue-50/70 dark:bg-blue-950/30">
            <div className="text-[11px] text-slate-600 dark:text-slate-300">
              {isLo ? 'ຄ່າບັນລຸເປົ້າໝາຍ KPI ທີ່ສະເໜີ' : 'Proposed Overall Target Attainment'}
            </div>
            <div className="text-lg font-bold font-mono-tabular text-[#0755AD] dark:text-sky-300">
              {checkin.proposedAttainmentPercent.toFixed(1)}%
            </div>
          </div>
          <div className="p-3 rounded-lg border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/30">
            <div className="text-[11px] text-slate-600 dark:text-slate-300">
              {isLo ? 'ຄວາມຄືບໜ້າ Milestone ທີ່ສະເໜີ' : 'Proposed Milestone Progress'}
            </div>
            <div className="text-lg font-bold font-mono-tabular text-[#0D7A56] dark:text-emerald-300">
              {checkin.proposedMilestoneProgressPercent.toFixed(1)}%
            </div>
          </div>
        </div>

        {/* Proposed Targets Delta Table */}
        <div className="space-y-1.5">
          <div className="flex items-center gap-1.5 text-xs font-bold text-[#0B2447] dark:text-slate-100">
            <Target className="w-3.5 h-3.5 text-[#0755AD]" />
            <span>{isLo ? 'ຕົວຊີ້ວັດເປົ້າໝາຍ (ຄ່າເກົ່າ → ຄ່າທີ່ສະເໜີ)' : 'Quantitative Targets (Previous → Proposed)'}</span>
          </div>
          <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300">
                <tr>
                  <th className="px-3 py-2 font-semibold">{isLo ? 'ຕົວຊີ້ວັດ' : 'KPI Target'}</th>
                  <th className="px-3 py-2 font-semibold text-right">{isLo ? 'ນ້ຳໜັກ' : 'Weight'}</th>
                  <th className="px-3 py-2 font-semibold text-right">{isLo ? 'ເປົ້າໝາຍ' : 'Target'}</th>
                  <th className="px-3 py-2 font-semibold text-right">{isLo ? 'ຄ່າເກົ່າ' : 'Previous'}</th>
                  <th className="px-3 py-2 font-semibold text-right">{isLo ? 'ຄ່າສະເໜີໃໝ່' : 'Proposed'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {checkin.proposedTargets.map((t) => (
                  <tr key={t.targetId}>
                    <td className="px-3 py-2 font-medium text-slate-900 dark:text-slate-100">
                      {isLo ? t.titleLo : t.titleEn || t.titleLo}
                    </td>
                    <td className="px-3 py-2 text-right font-mono-tabular">{t.weightPercent}%</td>
                    <td className="px-3 py-2 text-right font-mono-tabular">
                      {t.targetNumeric} {t.unit}
                    </td>
                    <td className="px-3 py-2 text-right font-mono-tabular text-slate-500">
                      {t.previousActual} {t.unit}
                    </td>
                    <td className="px-3 py-2 text-right font-mono-tabular font-bold text-[#0755AD] dark:text-sky-400">
                      {t.proposedActual} {t.unit}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Proposed Milestones */}
        <div className="space-y-1.5">
          <div className="flex items-center gap-1.5 text-xs font-bold text-[#0B2447] dark:text-slate-100">
            <Flag className="w-3.5 h-3.5 text-[#15966B]" />
            <span>{isLo ? 'ຄວາມຄືບໜ້າ Milestone' : 'Milestones Delta'}</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {checkin.proposedMilestones.map((ms) => (
              <div
                key={ms.milestoneId}
                className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="font-semibold truncate text-slate-900 dark:text-slate-100">
                    M{ms.quarterMonth} · {isLo ? ms.titleLo : ms.titleEn || ms.titleLo}
                  </div>
                  <div className="text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400">
                    {isLo ? 'ນ້ຳໜັກ' : 'Wt'} {ms.weightPercent}% · {ms.previousCompletionPercent}% →{' '}
                    <strong className="text-[#0D7A56] dark:text-emerald-400">{ms.proposedCompletionPercent}%</strong>
                  </div>
                </div>
                <StatusBadge status={ms.proposedStatus} />
              </div>
            ))}
          </div>
        </div>

        {/* Employee Notes */}
        <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 space-y-1">
          <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
            {isLo ? 'ລາຍລະອຽດຜົນສຳເລັດຈາກພະນັກງານ:' : 'Employee Progress Notes:'}
          </div>
          <p className="text-xs text-slate-800 dark:text-slate-100 whitespace-pre-wrap">{checkin.employeeNotes}</p>
        </div>

        {/* Reviewer Notes */}
        {isPending && !isMakerCheckerBlocked && (
          <div className="space-y-1.5">
            <label
              htmlFor="kpi-reviewer-notes"
              className="block text-xs font-semibold text-slate-800 dark:text-slate-100"
            >
              {isLo
                ? 'ຄຳເຫັນຜູ້ກວດສອບ / ອະນຸມັດ (ຈຳເປັນຖ້າສົ່ງຄືນ ຫຼື ປະຕິເສດ)'
                : 'Reviewer / Approver Notes (Required when returning or rejecting)'}
            </label>
            <textarea
              id="kpi-reviewer-notes"
              rows={2}
              maxLength={500}
              value={reviewerNotes}
              onChange={(e) => setReviewerNotes(e.target.value)}
              placeholder={
                isLo
                  ? 'ລະບຸຄຳເຫັນ ຫຼື ຂໍ້ມູນທີ່ຕ້ອງແກ້ໄຂ...'
                  : 'Optional approval comment, or reason for returning/rejecting...'
              }
              className="w-full px-3 py-2 text-sm rounded-md bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-slate-950 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#2196D3]/30 focus:border-[#0755AD]"
            />
          </div>
        )}

        <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
          <Button type="button" variant="outline" onClick={onClose} disabled={processing}>
            {isLo ? 'ປິດ' : 'Close'}
          </Button>
          {isPending && !isMakerCheckerBlocked && (
            <>
              <Button
                type="button"
                variant="danger"
                onClick={() => handleDecision('REJECTED')}
                disabled={processing}
              >
                <XCircle className="w-4 h-4" />
                {isLo ? 'ປະຕິເສດ' : 'Reject'}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => handleDecision('RETURNED')}
                disabled={processing}
              >
                <RotateCcw className="w-4 h-4" />
                {isLo ? 'ສົ່ງຄືນແກ້ໄຂ' : 'Return for Revision'}
              </Button>
              <Button type="button" onClick={() => handleDecision('APPROVED')} disabled={processing}>
                <CheckCircle2 className="w-4 h-4" />
                {processing
                  ? isLo
                    ? 'ກຳລັງບັນທຶກ...'
                    : 'Finalizing...'
                  : isLo
                  ? 'ອະນຸມັດ ແລະ ອັບເດດເປົ້າໝາຍ KPI'
                  : 'Approve & Finalize KPI'}
              </Button>
            </>
          )}
        </div>
      </div>
    </Modal>
  );
};
