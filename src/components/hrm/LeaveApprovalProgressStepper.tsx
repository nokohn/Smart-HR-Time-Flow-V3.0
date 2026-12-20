import React from 'react';
import {
  Check,
  Clock,
  Lock,
  RotateCcw,
  ShieldCheck,
  UserCheck,
  XCircle
} from 'lucide-react';
import type {
  EmployeeRecord,
  LanguageCode,
  LeaveRequestRecord,
  OrganizationalUnit,
  ReportingRelationship
} from '../../types/enterprise';
import {
  buildLeaveProgressSteps,
  type LeaveStepState
} from '../../utils/leaveApprovalWorkflow';

export interface LeaveApprovalProgressStepperProps {
  request: LeaveRequestRecord;
  lang: LanguageCode;
  employees?: ReadonlyArray<EmployeeRecord>;
  units?: ReadonlyArray<OrganizationalUnit>;
  relationships?: ReadonlyArray<ReportingRelationship>;
  variant?: 'compact' | 'detailed';
  isSelfRequest?: boolean;
}

function getStepCircleClass(state: LeaveStepState): string {
  switch (state) {
    case 'done':
      return 'bg-[#15966B] text-white border-[#15966B]';
    case 'current':
      return 'bg-[#0755AD] text-white border-[#0755AD] ring-4 ring-[#0755AD]/20 dark:ring-sky-400/25';
    case 'returned':
      return 'bg-amber-500 text-white border-amber-500 ring-4 ring-amber-500/20';
    case 'rejected':
    case 'cancelled':
      return 'bg-rose-600 text-white border-rose-600';
    default:
      return 'bg-white dark:bg-slate-900 text-slate-400 dark:text-slate-500 border-slate-300 dark:border-slate-700';
  }
}

function getConnectorClass(prevState: LeaveStepState, nextState: LeaveStepState): string {
  if (prevState === 'done' && (nextState === 'done' || nextState === 'current')) {
    return 'bg-[#15966B]';
  }
  if (nextState === 'returned') return 'bg-amber-400';
  if (nextState === 'rejected') return 'bg-rose-500';
  return 'bg-slate-200 dark:bg-slate-700';
}

function renderStepIcon(state: LeaveStepState, stepNumber: number, size: 'sm' | 'md') {
  const iconCls = size === 'sm' ? 'w-3 h-3' : 'w-3.5 h-3.5';
  if (state === 'done') return <Check className={iconCls} strokeWidth={2.75} />;
  if (state === 'returned') return <RotateCcw className={iconCls} />;
  if (state === 'rejected' || state === 'cancelled') return <XCircle className={iconCls} />;
  if (state === 'current') return <Clock className={iconCls} />;
  return <span className="text-[10px] font-bold font-mono-tabular">{stepNumber}</span>;
}

export const LeaveApprovalProgressStepper: React.FC<LeaveApprovalProgressStepperProps> = ({
  request,
  lang,
  employees = [],
  units = [],
  relationships = [],
  variant = 'compact',
  isSelfRequest = false
}) => {
  const isLo = lang === 'lo';
  const model = React.useMemo(
    () =>
      buildLeaveProgressSteps({
        request,
        employees,
        units,
        relationships,
        lang
      }),
    [request, employees, units, relationships, lang]
  );

  if (variant === 'compact') {
    return (
      <div className="min-w-[235px] space-y-1.5 py-0.5">
        <div className="flex items-center">
          {model.steps.map((step, idx) => {
            const nextStep = model.steps[idx + 1];
            return (
              <React.Fragment key={step.key}>
                <div
                  className="flex flex-col items-center shrink-0"
                  title={`${step.stepNumber}. ${isLo ? step.titleLo : step.titleEn} — ${isLo ? step.actorLabelLo : step.actorLabelEn}`}
                >
                  <div
                    className={`w-5 h-5 rounded-full border flex items-center justify-center transition-colors ${getStepCircleClass(step.state)}`}
                  >
                    {renderStepIcon(step.state, step.stepNumber, 'sm')}
                  </div>
                </div>
                {nextStep && (
                  <div
                    className={`h-0.5 flex-1 mx-1 rounded-full transition-colors ${getConnectorClass(step.state, nextStep.state)}`}
                  />
                )}
              </React.Fragment>
            );
          })}
          <span className="ml-2 text-[10px] font-mono-tabular font-semibold text-slate-500 dark:text-slate-400 shrink-0">
            {model.completedCount}/4
          </span>
        </div>
        <div className="flex items-center justify-between gap-2 text-[11px] leading-tight">
          <span className="text-slate-600 dark:text-slate-300 truncate max-w-[220px]">
            {isLo ? model.currentStageSummaryLo : model.currentStageSummaryEn}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Progress Header & Bar */}
      <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/40 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-[#0B2447] dark:text-slate-100">
            <ShieldCheck className="w-4 h-4 text-[#0755AD] dark:text-sky-400" />
            <span>
              {isLo ? 'ຄວາມຄືບໜ້າການອະນຸມັດຕາມຂັ້ນຕອນ (Step-by-Step)' : 'Step-by-Step Approval Progress'}
            </span>
          </div>
          <span className="text-xs font-mono-tabular font-bold text-[#0755AD] dark:text-sky-400">
            {model.completedCount}/4 ({model.percentComplete}%)
          </span>
        </div>
        <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-300 ${
              request.status === 'REJECTED' || request.status === 'CANCELLED'
                ? 'bg-rose-600'
                : request.status === 'RETURNED'
                ? 'bg-amber-500'
                : request.status === 'APPROVED'
                ? 'bg-[#15966B]'
                : 'bg-[#0755AD]'
            }`}
            style={{ width: `${Math.max(12, model.percentComplete)}%` }}
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-medium text-slate-700 dark:text-slate-200">
            {isLo ? model.currentStageSummaryLo : model.currentStageSummaryEn}
          </span>
          {isSelfRequest && (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-800 dark:text-amber-300 bg-amber-100/80 dark:bg-amber-950/60 border border-amber-300/70 dark:border-amber-800 px-2 py-0.5 rounded-md">
              <Lock className="w-3 h-3" />
              {isLo ? 'ບໍ່ສາມາດອະນຸມັດໃຫ້ຕົນເອງໄດ້' : 'Self-approval disabled'}
            </span>
          )}
        </div>
      </div>

      {/* 4-Step Visual Chain */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
        {model.steps.map((step) => {
          const isCurrent = step.state === 'current';
          const isDone = step.state === 'done';
          const isReturned = step.state === 'returned';
          const isRejected = step.state === 'rejected' || step.state === 'cancelled';

          const cardCls = isCurrent
            ? 'border-[#0755AD] bg-[#EFF6FF]/70 dark:bg-sky-950/35 dark:border-sky-500 shadow-xs'
            : isDone
            ? 'border-[#15966B]/40 bg-emerald-50/50 dark:bg-emerald-950/20 dark:border-emerald-800'
            : isReturned
            ? 'border-amber-400 bg-amber-50/70 dark:bg-amber-950/25 dark:border-amber-700'
            : isRejected
            ? 'border-rose-400 bg-rose-50/70 dark:bg-rose-950/25 dark:border-rose-800'
            : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60';

          return (
            <div key={step.key} className={`p-3 rounded-xl border space-y-2 transition-colors ${cardCls}`}>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div
                    className={`w-6 h-6 rounded-full border flex items-center justify-center shrink-0 ${getStepCircleClass(step.state)}`}
                  >
                    {renderStepIcon(step.state, step.stepNumber, 'md')}
                  </div>
                  <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 font-mono-tabular">
                    {isLo ? `ຂັ້ນ ${step.stepNumber}` : `Step ${step.stepNumber}`}
                  </span>
                </div>
                <span
                  className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                    isDone
                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200'
                      : isCurrent
                      ? 'bg-sky-100 text-[#0755AD] dark:bg-sky-900/60 dark:text-sky-200'
                      : isReturned
                      ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-200'
                      : isRejected
                      ? 'bg-rose-100 text-rose-800 dark:bg-rose-900/60 dark:text-rose-200'
                      : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                  }`}
                >
                  {isDone
                    ? isLo
                      ? 'ສຳເລັດ'
                      : 'Done'
                    : isCurrent
                    ? isLo
                      ? 'ກຳລັງດຳເນີນການ'
                      : 'Active'
                    : isReturned
                    ? isLo
                      ? 'ສົ່ງຄືນ'
                      : 'Returned'
                    : isRejected
                    ? isLo
                      ? 'ປະຕິເສດ'
                      : 'Rejected'
                    : isLo
                    ? 'ລໍຖ້າ'
                    : 'Waiting'}
                </span>
              </div>

              <div>
                <div className="text-xs font-bold text-slate-900 dark:text-white">
                  {isLo ? step.titleLo : step.titleEn}
                </div>
                <div className="flex items-center gap-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 mt-0.5">
                  <UserCheck className="w-3 h-3 shrink-0 text-slate-400" />
                  <span className="truncate">{isLo ? step.actorLabelLo : step.actorLabelEn}</span>
                </div>
                {(step.detailLo || step.detailEn) && (
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-2">
                    {isLo ? step.detailLo : step.detailEn}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Reviewer Notes (if any) */}
      {request.reviewerNotes && (
        <div className="p-3 rounded-lg bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/70 text-xs text-amber-900 dark:text-amber-200">
          <span className="font-semibold">{isLo ? 'ໝາຍເຫດຜູ້ພິຈາລະນາ: ' : 'Reviewer Notes: '}</span>
          <span>{request.reviewerNotes}</span>
        </div>
      )}
    </div>
  );
};
