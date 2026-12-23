import React from 'react';
import { BellRing, CalendarClock, Check, Mail, Send, Target } from 'lucide-react';
import { Button } from '../ui';
import {
  buildMilestoneEmailMailtoHref,
  formatMilestoneDeadlineCountdown,
  type MonthlyKpiMilestoneAlert
} from '../../utils/kpiMilestoneAlerts';
import { formatDepartmentCode } from '../../services/firestoreService';
import type { EmployeeKpiTargetRecord, LanguageCode } from '../../types/enterprise';

export interface MonthlyKpiDeadlineAlertsPanelProps {
  alerts: ReadonlyArray<MonthlyKpiMilestoneAlert>;
  leadDays: number;
  onChangeLeadDays: (days: number) => void;
  lang: LanguageCode;
  canManageHr: boolean;
  sendingAlertKeys?: ReadonlySet<string>;
  sentAlertKeys?: ReadonlySet<string>;
  bulkSending?: boolean;
  onSendInAppAlert: (alert: MonthlyKpiMilestoneAlert) => void;
  onSendAllInAppAlerts: () => void;
  onUpdatePlan: (plan: EmployeeKpiTargetRecord) => void;
}

const LEAD_DAY_OPTIONS = [1, 3, 5, 7, 14];

export const MonthlyKpiDeadlineAlertsPanel: React.FC<MonthlyKpiDeadlineAlertsPanelProps> = ({
  alerts,
  leadDays,
  onChangeLeadDays,
  lang,
  canManageHr,
  sendingAlertKeys = new Set(),
  sentAlertKeys = new Set(),
  bulkSending = false,
  onSendInAppAlert,
  onSendAllInAppAlerts,
  onUpdatePlan
}) => {
  const isLo = lang === 'lo';
  const [expanded, setExpanded] = React.useState(false);

  const overdueCount = alerts.filter((a) => a.severity === 'OVERDUE').length;
  const dueTodayCount = alerts.filter((a) => a.severity === 'DUE_TODAY').length;
  const approachingCount = alerts.filter((a) => a.severity === 'APPROACHING').length;
  const dispatchableCount = alerts.filter(
    (a) => Boolean(a.linkedUserId) && !sentAlertKeys.has(a.alertKey)
  ).length;

  const visibleAlerts = expanded ? alerts : alerts.slice(0, 5);

  if (alerts.length === 0) {
    return null;
  }

  return (
    <section
      aria-label={isLo ? 'ແຈ້ງເຕືອນກຳນົດ Milestone KPI ປະຈຳເດືອນ' : 'Monthly KPI Milestone Deadline Alerts'}
      className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3"
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2">
            <BellRing
              className={`w-4 h-4 shrink-0 ${
                overdueCount > 0
                  ? 'text-[#DC2626] dark:text-rose-400'
                  : 'text-[#D97706] dark:text-amber-400'
              }`}
              aria-hidden="true"
            />
            <h3 className="text-sm font-bold text-[#0B2447] dark:text-white">
              {isLo
                ? 'ແຈ້ງເຕືອນກຳນົດ Milestone KPI ປະຈຳເດືອນທີ່ໃກ້ຄົບກຳນົດ'
                : 'Approaching Monthly KPI Milestone Deadlines'}
            </h3>
            <span className="text-xs font-mono-tabular tabular-nums font-semibold text-slate-500 dark:text-slate-400">
              ({alerts.length})
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs font-mono-tabular tabular-nums text-slate-600 dark:text-slate-400">
            {overdueCount > 0 && (
              <span className="font-semibold text-[#DC2626] dark:text-rose-400">
                {overdueCount} {isLo ? 'ເກີນກຳນົດ' : 'overdue'}
              </span>
            )}
            {overdueCount > 0 && (dueTodayCount > 0 || approachingCount > 0) && (
              <span aria-hidden="true">·</span>
            )}
            {dueTodayCount > 0 && (
              <span className="font-semibold text-[#D97706] dark:text-amber-400">
                {dueTodayCount} {isLo ? 'ຄົບກຳນົດມື້ນີ້' : 'due today'}
              </span>
            )}
            {dueTodayCount > 0 && approachingCount > 0 && <span aria-hidden="true">·</span>}
            {approachingCount > 0 && (
              <span>
                {approachingCount}{' '}
                {isLo ? `ໃກ້ຄົບກຳນົດພາຍໃນ ${leadDays} ວັນ` : `due within ${leadDays}d`}
              </span>
            )}
            <span aria-hidden="true">·</span>
            <span className="text-slate-500 dark:text-slate-400">
              {isLo
                ? 'ແຈ້ງເຕືອນອັດຕະໂນມັດໃນແອັບເປີດນຳໃຊ້ຢູ່'
                : 'Automated in-app alerts active'}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="flex items-center gap-1.5">
            <label
              htmlFor="kpi-milestone-lead-days"
              className="text-xs font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap"
            >
              {isLo ? 'ແຈ້ງເຕືອນລ່ວງໜ້າ:' : 'Window:'}
            </label>
            <select
              id="kpi-milestone-lead-days"
              value={leadDays}
              onChange={(e) => onChangeLeadDays(Number(e.target.value) || 3)}
              className="h-8 px-2 text-xs font-mono-tabular tabular-nums rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0755AD]/30"
            >
              {LEAD_DAY_OPTIONS.map((days) => (
                <option key={days} value={days}>
                  {isLo ? `${days} ວັນ` : `${days}d`}
                </option>
              ))}
            </select>
          </div>

          {canManageHr && dispatchableCount > 0 && (
            <Button
              size="sm"
              variant="outline"
              disabled={bulkSending}
              onClick={onSendAllInAppAlerts}
              className="whitespace-nowrap"
            >
              <Send className="w-3.5 h-3.5" />
              {bulkSending
                ? isLo
                  ? 'ກຳລັງສົ່ງ...'
                  : 'Sending...'
                : isLo
                ? `ແຈ້ງເຕືອນພະນັກງານ (${dispatchableCount})`
                : `Notify Employees (${dispatchableCount})`}
            </Button>
          )}
        </div>
      </div>

      {/* Hairline-Divided Alert Rows */}
      <div className="divide-y divide-slate-100 dark:divide-slate-800 border-t border-slate-100 dark:border-slate-800">
        {visibleAlerts.map((alert) => {
          const employeeName = isLo ? alert.employeeNameLo : alert.employeeNameEn;
          const milestoneTitle = isLo ? alert.milestoneTitleLo : alert.milestoneTitleEn;
          const countdown = formatMilestoneDeadlineCountdown(alert.daysUntilDue, lang);
          const mailtoHref = buildMilestoneEmailMailtoHref(alert, lang);
          const isSending = sendingAlertKeys.has(alert.alertKey);
          const isSent = sentAlertKeys.has(alert.alertKey);

          const severityTextClass =
            alert.severity === 'OVERDUE'
              ? 'text-[#DC2626] dark:text-rose-400 font-semibold'
              : alert.severity === 'DUE_TODAY'
              ? 'text-[#D97706] dark:text-amber-400 font-semibold'
              : 'text-[#B45309] dark:text-amber-300 font-medium';

          return (
            <div
              key={alert.alertKey}
              className="py-2.5 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
            >
              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {employeeName}
                  </span>
                  <span aria-hidden="true" className="text-slate-400">·</span>
                  <span className="font-mono-tabular tabular-nums font-bold text-[#0F766E] dark:text-emerald-400">
                    {alert.cycleLabel}
                  </span>
                  <span aria-hidden="true" className="text-slate-400">·</span>
                  <span className="text-slate-700 dark:text-slate-300 truncate max-w-[360px]">
                    {milestoneTitle}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono-tabular tabular-nums text-slate-600 dark:text-slate-400">
                  <span className="inline-flex items-center gap-1">
                    <CalendarClock className="w-3 h-3 shrink-0" aria-hidden="true" />
                    {isLo ? 'ກຳນົດ:' : 'Due'} {alert.dueDate}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className={severityTextClass}>{countdown}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {isLo ? 'ຄືບໜ້າ' : 'Progress'}{' '}
                    <strong className="text-slate-900 dark:text-slate-100">
                      {Math.round(alert.completionPercent)}%
                    </strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {isLo ? 'ນ້ຳໜັກ' : 'Weight'} {alert.weightPercent}%
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{formatDepartmentCode(alert.departmentId)}</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                {canManageHr && alert.linkedUserId && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={isSending || isSent}
                    onClick={() => onSendInAppAlert(alert)}
                    className="whitespace-nowrap"
                  >
                    {isSent ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[#15966B]" />
                        {isLo ? 'ສົ່ງແລ້ວ' : 'Notified'}
                      </>
                    ) : (
                      <>
                        <Send className="w-3.5 h-3.5" />
                        {isSending
                          ? isLo
                            ? 'ກຳລັງສົ່ງ...'
                            : 'Sending...'
                          : isLo
                          ? 'ແຈ້ງເຕືອນ'
                          : 'Send Alert'}
                      </>
                    )}
                  </Button>
                )}

                {mailtoHref && (
                  <a
                    href={mailtoHref}
                    className="inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-semibold rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                  >
                    <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                    {isLo ? 'ອີເມວ' : 'Email'}
                  </a>
                )}

                {canManageHr && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => onUpdatePlan(alert.plan)}
                    className="whitespace-nowrap"
                  >
                    <Target className="w-3.5 h-3.5" />
                    {isLo ? 'ອັບເດດ' : 'Update'}
                  </Button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {alerts.length > 5 && (
        <div className="pt-1">
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="text-xs font-semibold text-[#0755AD] dark:text-sky-400 hover:underline"
          >
            {expanded
              ? isLo
                ? 'ຫຍໍ້ລາຍການແຈ້ງເຕືອນ'
                : 'Show fewer deadline alerts'
              : isLo
              ? `ສະແດງທັງໝົດ ${alerts.length} ລາຍການ`
              : `Show all ${alerts.length} approaching milestones`}
          </button>
        </div>
      )}
    </section>
  );
};
