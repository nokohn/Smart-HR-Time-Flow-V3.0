import React from 'react';
import { CheckCircle2, Clock, LogIn, LogOut, Radio } from 'lucide-react';
import { Button, StatusBadge } from '../ui';
import {
  classifyAttendanceEventLiveState,
  formatLiveElapsedDuration,
  formatVientianeClockShort,
  type EmployeeLiveAttendanceStatus,
  type LiveAttendanceRosterSummary
} from '../../utils/liveAttendanceStatus';
import { translateDomainEnum, translateStatus } from '../../utils/laoLabels';
import type { AttendanceEventRecord, LanguageCode } from '../../types/enterprise';

export type LiveBeaconTone = 'emerald' | 'amber' | 'sky' | 'rose' | 'slate';

const BEACON_COLORS: Record<LiveBeaconTone, { core: string; ring: string }> = {
  emerald: {
    core: 'bg-[#15966B] dark:bg-emerald-400',
    ring: 'bg-[#15966B]/55 dark:bg-emerald-400/50'
  },
  amber: {
    core: 'bg-[#D97706] dark:bg-amber-400',
    ring: 'bg-[#D97706]/55 dark:bg-amber-400/50'
  },
  sky: {
    core: 'bg-[#0755AD] dark:bg-sky-400',
    ring: 'bg-[#0755AD]/50 dark:bg-sky-400/45'
  },
  rose: {
    core: 'bg-[#C52828] dark:bg-rose-400',
    ring: 'bg-[#C52828]/50 dark:bg-rose-400/45'
  },
  slate: {
    core: 'bg-slate-400 dark:bg-slate-500',
    ring: 'bg-slate-400/40 dark:bg-slate-500/40'
  }
};

export const LivePulseBeacon: React.FC<{
  tone?: LiveBeaconTone;
  pulse?: boolean;
  className?: string;
}> = ({ tone = 'emerald', pulse = true, className = '' }) => {
  const palette = BEACON_COLORS[tone];
  return (
    <span
      aria-hidden="true"
      className={`att-live-beacon ${pulse ? '' : 'att-live-beacon-static'} ${className}`}
    >
      {pulse && <span className={`att-live-beacon-ring ${palette.ring}`} />}
      <span className={`att-live-beacon-core ${palette.core}`} />
    </span>
  );
};

/**
 * Renders a real-time check-in status indicator for an individual AttendanceEventRecord.
 * Subtle pulse animation activates ONLY for live, active today check-ins (not yet checked out);
 * historical or completed shift records render cleanly without pulsing distraction.
 */
export const LiveAttendanceBadge: React.FC<{
  event: AttendanceEventRecord;
  allEvents: AttendanceEventRecord[];
  lang: LanguageCode;
  nowMs?: number;
  showElapsed?: boolean;
}> = ({ event, allEvents, lang, nowMs = Date.now(), showElapsed = true }) => {
  const isLo = lang === 'lo';
  const classification = React.useMemo(
    () => classifyAttendanceEventLiveState(event, allEvents, nowMs),
    [event, allEvents, nowMs]
  );

  // Historical records stay crisp and static via standard StatusBadge
  if (classification.liveState === 'HISTORICAL') {
    return <StatusBadge status={event.attendanceStatus} />;
  }

  // Today's completed shift / check-out record: calm non-pulsing live metadata
  if (classification.liveState === 'SHIFT_COMPLETED') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap">
        {event.eventType === 'CHECK_OUT' ? (
          <span className="inline-flex items-center gap-1.5 text-[#0755AD] dark:text-sky-300">
            <LogOut className="w-3.5 h-3.5 shrink-0" />
            <span>{isLo ? 'ອອກວຽກແລ້ວ' : 'Checked Out'}</span>
          </span>
        ) : (
          <StatusBadge status={event.attendanceStatus} />
        )}
        {classification.isJustRecorded && (
          <>
            <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
              ·
            </span>
            <span className="font-mono-tabular text-[11px] font-medium text-slate-600 dark:text-slate-400">
              {formatLiveElapsedDuration(classification.elapsedMinutes, lang)}
            </span>
          </>
        )}
      </span>
    );
  }

  // Active live check-in today (ON_DUTY / LATE / PROVISIONAL): subtle pulsing beacon + explicit text
  const textTone =
    classification.tone === 'amber'
      ? 'text-[#9A5B06] dark:text-amber-300'
      : 'text-[#0D7A56] dark:text-emerald-300';

  const statusText = translateStatus(event.attendanceStatus, lang);
  const liveTag =
    classification.isJustRecorded
      ? isLo
        ? 'ຫາກໍເຂົ້າວຽກ'
        : 'Live · Just In'
      : isLo
        ? 'ກຳລັງເຮັດວຽກ'
        : 'Live · On Shift';

  const elapsedLabel =
    showElapsed && classification.elapsedMinutes !== null && !classification.isJustRecorded
      ? formatLiveElapsedDuration(classification.elapsedMinutes, lang)
      : '';

  return (
    <span
      className={`inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap ${textTone}`}
      title={`${statusText} · ${liveTag}${elapsedLabel ? ` (${elapsedLabel})` : ''}`}
    >
      <LivePulseBeacon tone={classification.tone} pulse />
      <span>{statusText}</span>
      <span aria-hidden="true" className="opacity-45 font-normal">
        ·
      </span>
      <span className="text-[11px] font-medium">
        {liveTag}
      </span>
      {elapsedLabel && (
        <>
          <span aria-hidden="true" className="opacity-45 font-normal">
            ·
          </span>
          <span className="font-mono-tabular text-[11px] font-medium opacity-85">
            {elapsedLabel}
          </span>
        </>
      )}
    </span>
  );
};

/**
 * Displays an employee's current real-time shift presence for today
 * (used in headers, employee detail drawers, and live attendance cards).
 */
export const EmployeeLivePresenceBadge: React.FC<{
  presence: EmployeeLiveAttendanceStatus;
  lang: LanguageCode;
  showTime?: boolean;
  compact?: boolean;
}> = ({ presence, lang, showTime = true, compact = false }) => {
  const isLo = lang === 'lo';

  if (presence.state === 'NOT_CHECKED_IN') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap">
        <Clock className="w-3.5 h-3.5 shrink-0 opacity-75" />
        <span>{isLo ? 'ຍັງບໍ່ໄດ້ລົງເວລາວັນນີ້' : 'Not Checked In'}</span>
      </span>
    );
  }

  if (presence.state === 'CHECKED_OUT') {
    const outClock = formatVientianeClockShort(presence.checkOutEvent?.eventTimestamp);
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0755AD] dark:text-sky-300 whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        <span>{isLo ? 'ອອກວຽກແລ້ວ' : 'Checked Out'}</span>
        {showTime && outClock !== '—' && (
          <>
            <span aria-hidden="true" className="opacity-45 font-normal">
              ·
            </span>
            <span className="font-mono-tabular text-[11px] font-medium opacity-90">
              {outClock}
            </span>
          </>
        )}
      </span>
    );
  }

  const isAmber =
    presence.state === 'ON_DUTY_LATE' || presence.state === 'ON_DUTY_PROVISIONAL';
  const tone: LiveBeaconTone = isAmber ? 'amber' : 'emerald';
  const textTone = isAmber
    ? 'text-[#9A5B06] dark:text-amber-300'
    : 'text-[#0D7A56] dark:text-emerald-300';

  const label =
    presence.state === 'ON_DUTY_PROVISIONAL'
      ? isLo
        ? 'ລົງເວລາຊົ່ວຄາວ (ສົດ)'
        : 'Provisional · Live'
      : presence.state === 'ON_DUTY_LATE'
        ? isLo
          ? 'ກຳລັງເຮັດວຽກ (ມາຊ້າ)'
          : 'On Shift · Late'
        : presence.isJustCheckedIn
          ? isLo
            ? 'ຫາກໍເຂົ້າວຽກ (ສົດ)'
            : 'Checked In · Live'
          : isLo
            ? 'ກຳລັງເຮັດວຽກ (ສົດ)'
            : 'On Shift · Live';

  const inClock = formatVientianeClockShort(presence.checkInEvent?.eventTimestamp);
  const elapsed = formatLiveElapsedDuration(presence.elapsedMinutes, lang);

  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap ${textTone}`}>
      <LivePulseBeacon tone={tone} pulse />
      <span>{label}</span>
      {showTime && inClock !== '—' && (
        <>
          <span aria-hidden="true" className="opacity-45 font-normal">
            ·
          </span>
          <span className="font-mono-tabular text-[11px] font-medium opacity-90">
            {inClock}
            {!compact && elapsed ? ` (${elapsed})` : ''}
          </span>
        </>
      )}
    </span>
  );
};

/**
 * Single-elevation live attendance check-in status panel for the HRM Attendance module.
 * Streams real-time on-duty headcount, active shift badges, and recent check-ins today.
 */
export const LiveAttendanceStatusStrip: React.FC<{
  lang: LanguageCode;
  summary: LiveAttendanceRosterSummary;
  selfPresence?: EmployeeLiveAttendanceStatus;
  nowMs: number;
  allEvents: AttendanceEventRecord[];
  onQuickCheckIn?: () => void;
  disableQuickCheckIn?: boolean;
  onViewAllRecords?: () => void;
}> = ({
  lang,
  summary,
  selfPresence,
  nowMs,
  allEvents,
  onQuickCheckIn,
  disableQuickCheckIn = false,
  onViewAllRecords
}) => {
  const isLo = lang === 'lo';

  const liveClockLabel = React.useMemo(() => {
    try {
      return new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Vientiane',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false
      }).format(new Date(nowMs));
    } catch {
      return new Date(nowMs).toISOString().slice(11, 19);
    }
  }, [nowMs]);

  const displayedEntries =
    summary.activeCheckIns.length > 0
      ? summary.activeCheckIns.slice(0, 6)
      : summary.recentTodayEvents.slice(0, 4);

  return (
    <section
      aria-label={
        isLo
          ? 'ສະຖານະການລົງເວລາເຂົ້າວຽກແບບ Real-Time'
          : 'Real-Time Live Attendance Check-In Status'
      }
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 space-y-4"
    >
      {/* Header Row: Live Stream Indicator + Ticking Clock + Current User Live Presence */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3.5 border-b border-slate-200 dark:border-slate-800">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <Radio className="w-4 h-4 text-[#0D7A56] dark:text-emerald-400 shrink-0" />
            <h3 className="text-sm font-bold text-[#0B2447] dark:text-slate-100">
              {isLo
                ? 'ສະຖານະການເຂົ້າວຽກແບບ Real-Time ມື້ນີ້'
                : "Today's Live Attendance Check-In Status"}
            </h3>
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0D7A56] dark:text-emerald-300 whitespace-nowrap">
              <LivePulseBeacon tone="emerald" pulse />
              <span>{isLo ? 'ກຳລັງອັບເດດສົດ' : 'Live Stream'}</span>
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600 dark:text-slate-400 font-mono-tabular">
            <span>
              {summary.todayWorkDate} {liveClockLabel} (UTC+7)
            </span>
            {summary.lastEventIso && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  {isLo ? 'ລົງເວລາລ່າສຸດ:' : 'Last punch:'}{' '}
                  {formatVientianeClockShort(summary.lastEventIso)}
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {selfPresence && (
            <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
              <span className="font-medium text-slate-500 dark:text-slate-400">
                {isLo ? 'ສະຖານະຂອງທ່ານ:' : 'Your status:'}
              </span>
              <EmployeeLivePresenceBadge presence={selfPresence} lang={lang} />
            </div>
          )}
          {onViewAllRecords && summary.recentTodayEvents.length > 0 && (
            <button
              type="button"
              onClick={onViewAllRecords}
              className="text-xs font-semibold text-[#0755AD] dark:text-sky-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isLo ? 'ເບິ່ງປະຫວັດທັງໝົດ →' : 'View all records →'}
            </button>
          )}
        </div>
      </div>

      {/* Real-Time Summary Counters (Clean hairline grid, tabular figures, zero nested cards) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-6 gap-y-3 pb-3.5 border-b border-slate-100 dark:border-slate-800/80">
        <div className="space-y-0.5">
          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400">
            <LivePulseBeacon tone="emerald" pulse={summary.activeOnDutyCount > 0} />
            <span>{isLo ? 'ກຳລັງເຮັດວຽກດຽວນີ້' : 'On Shift Now'}</span>
          </div>
          <div className="text-lg font-bold font-mono-tabular text-[#0D7A56] dark:text-emerald-300">
            {summary.activeOnDutyCount}
            <span className="text-xs font-normal text-slate-500 dark:text-slate-400 ml-1">
              / {summary.totalScopedEmployees}
            </span>
          </div>
        </div>

        <div className="space-y-0.5">
          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400">
            <LivePulseBeacon
              tone="amber"
              pulse={summary.lateActiveCount + summary.provisionalActiveCount > 0}
            />
            <span>{isLo ? 'ມາຊ້າ / ຊົ່ວຄາວ (ສົດ)' : 'Late / Provisional'}</span>
          </div>
          <div className="text-lg font-bold font-mono-tabular text-[#9A5B06] dark:text-amber-300">
            {summary.lateActiveCount + summary.provisionalActiveCount}
          </div>
        </div>

        <div className="space-y-0.5">
          <div className="text-xs font-medium text-slate-600 dark:text-slate-400">
            {isLo ? 'ອອກວຽກແລ້ວມື້ນີ້' : 'Checked Out Today'}
          </div>
          <div className="text-lg font-bold font-mono-tabular text-[#0755AD] dark:text-sky-300">
            {summary.checkedOutCount}
          </div>
        </div>

        <div className="space-y-0.5">
          <div className="text-xs font-medium text-slate-600 dark:text-slate-400">
            {isLo ? 'ຍັງບໍ່ໄດ້ລົງເວລາ' : 'Not Checked In'}
          </div>
          <div className="text-lg font-bold font-mono-tabular text-slate-700 dark:text-slate-200">
            {summary.notCheckedInCount}
          </div>
        </div>
      </div>

      {/* Live Check-In Roster Feed */}
      {displayedEntries.length === 0 ? (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-2 text-xs text-slate-600 dark:text-slate-400">
          <span>
            {isLo
              ? 'ຍັງບໍ່ມີພະນັກງານລົງເວລາເຂົ້າວຽກສຳລັບມື້ນີ້ — ສະຖານະສົດຈະສະແດງທັນທີເມື່ອມີການລົງເວລາຜ່ານເວັບ, QR, GPS ຫຼື ເຄື່ອງສະແກນ.'
              : 'No live check-ins recorded yet today — active shift badges appear automatically as staff clock in via Web, QR, GPS, or Biometric.'}
          </span>
          {onQuickCheckIn && (
            <Button
              size="sm"
              disabled={disableQuickCheckIn}
              onClick={onQuickCheckIn}
              className="whitespace-nowrap shrink-0"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>{isLo ? 'ເຂົ້າວຽກດຽວນີ້' : 'Check In Now'}</span>
            </Button>
          )}
        </div>
      ) : (
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {displayedEntries.map((entry) => {
            const latest = entry.status.latestEvent;
            if (!latest) return null;
            return (
              <div
                key={entry.employeeId}
                className="py-2 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
                  <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {entry.displayName}
                  </span>
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                    ·
                  </span>
                  <span className="font-mono-tabular text-slate-600 dark:text-slate-400">
                    {entry.employeeCode}
                  </span>
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                    ·
                  </span>
                  <span className="text-slate-600 dark:text-slate-400">
                    {translateDomainEnum(latest.sourceMethod, lang)}
                  </span>
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                    ·
                  </span>
                  <span className="font-mono-tabular text-slate-700 dark:text-slate-300">
                    {formatVientianeClockShort(latest.eventTimestamp)}
                  </span>
                </div>

                <div className="shrink-0">
                  <LiveAttendanceBadge
                    event={latest}
                    allEvents={allEvents}
                    lang={lang}
                    nowMs={nowMs}
                    showElapsed
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
