import { isMonthlyCycleLabel } from './employeeKpiTargets';
import type {
  EmployeeKpiTargetRecord,
  EmployeeRecord,
  LanguageCode,
  SystemSettingRecord
} from '../types/enterprise';

export const DEFAULT_MILESTONE_ALERT_DAYS = 3;
export const MIN_MILESTONE_ALERT_DAYS = 1;
export const MAX_MILESTONE_ALERT_DAYS = 14;
export const DEFAULT_MAX_OVERDUE_DAYS = 30;
export const KPI_MILESTONE_ALERT_DAYS_KEY = 'kpi_milestone_alert_days';
export const KPI_MILESTONE_ALERTS_ENABLED_KEY = 'kpi_milestone_alerts_enabled';

export type MilestoneDeadlineSeverity = 'OVERDUE' | 'DUE_TODAY' | 'APPROACHING';

export interface MonthlyKpiMilestoneAlert {
  alertKey: string;
  planId: string;
  cycleLabel: string;
  employeeId: string;
  linkedUserId?: string;
  employeeCode: string;
  employeeNameLo: string;
  employeeNameEn: string;
  employeeEmail?: string;
  departmentId: string;
  milestoneId: string;
  milestoneTitleLo: string;
  milestoneTitleEn: string;
  dueDate: string;
  daysUntilDue: number;
  severity: MilestoneDeadlineSeverity;
  completionPercent: number;
  weightPercent: number;
  plan: EmployeeKpiTargetRecord;
}

export interface KpiMilestoneAlertConfig {
  enabled: boolean;
  leadDays: number;
}

export function resolveKpiMilestoneAlertConfig(
  systemSettings?: ReadonlyArray<SystemSettingRecord>
): KpiMilestoneAlertConfig {
  const list = systemSettings || [];
  const enabledRaw = list.find((s) => s.key === KPI_MILESTONE_ALERTS_ENABLED_KEY)?.value;
  const daysRaw = list.find((s) => s.key === KPI_MILESTONE_ALERT_DAYS_KEY)?.value;

  const enabled = enabledRaw === undefined ? true : enabledRaw.trim().toLowerCase() !== 'false';
  const parsedDays = Number(daysRaw);
  const leadDays = Number.isFinite(parsedDays)
    ? Math.max(MIN_MILESTONE_ALERT_DAYS, Math.min(MAX_MILESTONE_ALERT_DAYS, Math.trunc(parsedDays)))
    : DEFAULT_MILESTONE_ALERT_DAYS;

  return { enabled, leadDays };
}

/**
 * Returns today's date as YYYY-MM-DD in Asia/Vientiane (UTC+7) by default so
 * LHSE deadline reminders align with local business days.
 */
export function getVientianeTodayIso(now: Date = new Date()): string {
  const utcMs = now.getTime() + 7 * 60 * 60 * 1000;
  return new Date(utcMs).toISOString().slice(0, 10);
}

/**
 * Computes whole calendar days from `fromIsoDate` to `toIsoDate` (YYYY-MM-DD).
 * Positive => due in the future; 0 => due today; negative => overdue.
 */
export function computeCalendarDaysBetween(fromIsoDate: string, toIsoDate: string): number | null {
  const fromMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec((fromIsoDate || '').trim());
  const toMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec((toIsoDate || '').trim());
  if (!fromMatch || !toMatch) return null;

  const fromUtc = Date.UTC(Number(fromMatch[1]), Number(fromMatch[2]) - 1, Number(fromMatch[3]));
  const toUtc = Date.UTC(Number(toMatch[1]), Number(toMatch[2]) - 1, Number(toMatch[3]));
  if (!Number.isFinite(fromUtc) || !Number.isFinite(toUtc)) return null;

  return Math.round((toUtc - fromUtc) / 86_400_000);
}

export function findApproachingMonthlyKpiMilestones(params: {
  targetPlans: ReadonlyArray<EmployeeKpiTargetRecord>;
  employees?: ReadonlyArray<EmployeeRecord>;
  todayIso?: string;
  leadDays?: number;
  maxOverdueDays?: number;
  departmentFilter?: string;
  employeeIdFilter?: string;
}): MonthlyKpiMilestoneAlert[] {
  const todayIso = params.todayIso || getVientianeTodayIso();
  const leadDays = Math.max(
    MIN_MILESTONE_ALERT_DAYS,
    Math.min(MAX_MILESTONE_ALERT_DAYS, Math.trunc(params.leadDays ?? DEFAULT_MILESTONE_ALERT_DAYS))
  );
  const maxOverdueDays = Math.max(1, Math.trunc(params.maxOverdueDays ?? DEFAULT_MAX_OVERDUE_DAYS));

  const employeeById = new Map<string, EmployeeRecord>();
  (params.employees || []).forEach((emp) => {
    employeeById.set(emp.id, emp);
  });

  const alerts: MonthlyKpiMilestoneAlert[] = [];

  for (const plan of params.targetPlans) {
    if (!plan || plan.status === 'COMPLETED' || plan.status === 'ARCHIVED') continue;
    if (!isMonthlyCycleLabel(plan.cycleLabel)) continue;
    if (params.departmentFilter && params.departmentFilter !== 'ALL' && plan.departmentId !== params.departmentFilter) {
      continue;
    }
    if (params.employeeIdFilter && plan.employeeId !== params.employeeIdFilter) {
      continue;
    }

    const emp = employeeById.get(plan.employeeId);
    const employeeCode = emp?.employeeCode || plan.employeeId;
    const employeeNameLo = emp?.fullNameLo || plan.employeeId;
    const employeeNameEn = emp?.fullNameEn || emp?.fullNameLo || plan.employeeId;
    const linkedUserId = plan.linkedUserId || emp?.linkedUserId;
    const employeeEmail = emp?.email?.trim() || undefined;

    for (const ms of plan.milestones || []) {
      const completion = Math.max(0, Math.min(100, Number(ms.completionPercent) || 0));
      if (ms.status === 'ACHIEVED' || completion >= 100) continue;

      const daysUntilDue = computeCalendarDaysBetween(todayIso, ms.dueDate);
      if (daysUntilDue === null) continue;
      if (daysUntilDue > leadDays) continue;
      if (daysUntilDue < -maxOverdueDays) continue;

      const severity: MilestoneDeadlineSeverity =
        daysUntilDue < 0 ? 'OVERDUE' : daysUntilDue === 0 ? 'DUE_TODAY' : 'APPROACHING';

      alerts.push({
        alertKey: `${plan.id}__${ms.id}__${severity}`,
        planId: plan.id,
        cycleLabel: plan.cycleLabel,
        employeeId: plan.employeeId,
        linkedUserId,
        employeeCode,
        employeeNameLo,
        employeeNameEn,
        employeeEmail,
        departmentId: plan.departmentId,
        milestoneId: ms.id,
        milestoneTitleLo: ms.titleLo || ms.titleEn || ms.id,
        milestoneTitleEn: ms.titleEn || ms.titleLo || ms.id,
        dueDate: ms.dueDate,
        daysUntilDue,
        severity,
        completionPercent: completion,
        weightPercent: Number(ms.weightPercent) || 0,
        plan
      });
    }
  }

  return alerts.sort((a, b) => {
    if (a.daysUntilDue !== b.daysUntilDue) return a.daysUntilDue - b.daysUntilDue;
    if (b.weightPercent !== a.weightPercent) return b.weightPercent - a.weightPercent;
    return a.dueDate.localeCompare(b.dueDate);
  });
}

export function formatMilestoneDeadlineCountdown(
  daysUntilDue: number,
  lang: LanguageCode
): string {
  const isLo = lang === 'lo';
  if (daysUntilDue < 0) {
    const overdue = Math.abs(daysUntilDue);
    return isLo ? `ເກີນກຳນົດ ${overdue} ວັນ` : `Overdue ${overdue}d`;
  }
  if (daysUntilDue === 0) {
    return isLo ? 'ຄົບກຳນົດມື້ນີ້' : 'Due today';
  }
  return isLo ? `ອີກ ${daysUntilDue} ວັນຄົບກຳນົດ` : `Due in ${daysUntilDue}d`;
}

export function buildMilestoneAlertNotificationCopy(
  alert: MonthlyKpiMilestoneAlert,
  isSelfRecipient: boolean
): { titleLo: string; titleEn: string } {
  const countdownLo = formatMilestoneDeadlineCountdown(alert.daysUntilDue, 'lo');
  const countdownEn = formatMilestoneDeadlineCountdown(alert.daysUntilDue, 'en');
  const pct = Math.round(alert.completionPercent);

  if (isSelfRecipient) {
    const titleLo = `ແຈ້ງເຕືອນ Milestone KPI (${alert.cycleLabel} · ${countdownLo}): ${alert.milestoneTitleLo} — ກຳນົດ ${alert.dueDate} (ຄືບໜ້າ ${pct}%)`;
    const titleEn = `Monthly KPI Milestone (${alert.cycleLabel} · ${countdownEn}): ${alert.milestoneTitleEn} — Due ${alert.dueDate} (${pct}% complete)`;
    return { titleLo: titleLo.slice(0, 260), titleEn: titleEn.slice(0, 260) };
  }

  const titleLo = `ເຕືອນ Milestone KPI (${alert.cycleLabel} · ${countdownLo}): ${alert.employeeNameLo} — ${alert.milestoneTitleLo} (ກຳນົດ ${alert.dueDate}, ຄືບໜ້າ ${pct}%)`;
  const titleEn = `KPI Milestone ${countdownEn} (${alert.cycleLabel}): ${alert.employeeNameEn} — ${alert.milestoneTitleEn} (Due ${alert.dueDate}, ${pct}% done)`;
  return { titleLo: titleLo.slice(0, 260), titleEn: titleEn.slice(0, 260) };
}

function compactHash(input: string): string {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36).padStart(7, '0');
}

/**
 * Generates a Firestore-safe idempotency key (<= 52 chars) so `ntf-${key}` stays
 * strictly within Firestore's 64-char `isValidId` rule.
 */
export function buildMilestoneAlertIdempotencyKey(
  alert: MonthlyKpiMilestoneAlert,
  recipientUid: string,
  uniqueNonce?: string
): string {
  const sevCode = alert.severity === 'OVERDUE' ? 'ov' : alert.severity === 'DUE_TODAY' ? 'td' : 'ap';
  const digest = compactHash(`${alert.planId}|${alert.milestoneId}|${alert.severity}|${recipientUid}`);
  const cycleSafe = alert.cycleLabel.replace(/[^0-9]/g, '').slice(0, 6);
  const base = `kmd_${cycleSafe}_${sevCode}_${digest}`;
  if (!uniqueNonce) return base;
  const nonceSafe = uniqueNonce.replace(/[^a-zA-Z0-9]/g, '').slice(-10);
  return `${base}_${nonceSafe}`.slice(0, 52);
}

export function buildMilestoneNotificationDocId(idempotencyKey: string): string {
  return `ntf-${idempotencyKey.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 56)}`;
}

/**
 * Builds a mailto: URL allowing HR managers to launch an email reminder directly
 * to the employee's corporate address.
 */
export function buildMilestoneEmailMailtoHref(
  alert: MonthlyKpiMilestoneAlert,
  lang: LanguageCode
): string | null {
  const email = (alert.employeeEmail || '').trim();
  if (!email || !email.includes('@')) return null;

  const isLo = lang === 'lo';
  const countdown = formatMilestoneDeadlineCountdown(alert.daysUntilDue, lang);
  const subject = isLo
    ? `[LHSE KPI] ແຈ້ງເຕືອນກຳນົດ Milestone ເດືອນ ${alert.cycleLabel} (${countdown})`
    : `[LHSE KPI] Monthly KPI Milestone Reminder — ${alert.cycleLabel} (${countdown})`;

  const body = isLo
    ? [
        `ສະບາຍດີ ${alert.employeeNameLo},`,
        '',
        `ນີ້ແມ່ນການແຈ້ງເຕືອນສຳລັບຈຸດ Milestone ໃນແຜນເປົ້າໝາຍ KPI ປະຈຳເດືອນ ${alert.cycleLabel}:`,
        `- ຫົວຂໍ້ Milestone: ${alert.milestoneTitleLo}`,
        `- ວັນກຳນົດສົ່ງ: ${alert.dueDate} (${countdown})`,
        `- ນ້ຳໜັກ: ${alert.weightPercent}% | ຄວາມຄືບໜ້າປັດຈຸບັນ: ${Math.round(alert.completionPercent)}%`,
        '',
        'ກະລຸນາອັບເດດຄວາມຄືບໜ້າ ແລະ ສົ່ງລາຍງານ KPI Check-in ໃນລະບົບ Smart-HR-Time Flow.',
        '',
        'ຂອບໃຈ.'
      ].join('\n')
    : [
        `Hello ${alert.employeeNameEn},`,
        '',
        `This is a reminder for an upcoming milestone in your ${alert.cycleLabel} monthly KPI target plan:`,
        `- Milestone: ${alert.milestoneTitleEn}`,
        `- Due Date: ${alert.dueDate} (${countdown})`,
        `- Weight: ${alert.weightPercent}% | Current Progress: ${Math.round(alert.completionPercent)}%`,
        '',
        'Please update your progress and submit a KPI check-in in Smart-HR-Time Flow before the deadline.',
        '',
        'Best regards.'
      ].join('\n');

  return `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
