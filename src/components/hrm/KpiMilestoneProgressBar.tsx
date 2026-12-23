import React from 'react';
import { Check, Clock, X } from 'lucide-react';
import type { LanguageCode } from '../../types/enterprise';
import type {
  KpiMilestoneMarkerState,
  KpiProgressMilestoneMarker
} from '../../utils/kpiEvaluationProgress';

export interface KpiMilestoneProgressBarProps {
  lang: LanguageCode;
  valuePercent: number;
  barColor: string;
  markers: ReadonlyArray<KpiProgressMilestoneMarker>;
  label?: string;
  compact?: boolean;
}

function getMarkerStatusText(state: KpiMilestoneMarkerState, isLo: boolean): string {
  switch (state) {
    case 'ACHIEVED':
      return isLo ? 'ສຳເລັດ' : 'Achieved';
    case 'IN_PROGRESS':
      return isLo ? 'ກຳລັງດຳເນີນ' : 'In Progress';
    case 'MISSED':
      return isLo ? 'ບໍ່ບັນລຸ' : 'Missed';
    default:
      return isLo ? 'ລໍຖ້າ' : 'Pending';
  }
}

export const KpiMilestoneProgressBar: React.FC<KpiMilestoneProgressBarProps> = ({
  lang,
  valuePercent,
  barColor,
  markers,
  label,
  compact = false
}) => {
  const isLo = lang === 'lo';
  const clamped = Math.max(0, Math.min(100, Number.isFinite(valuePercent) ? valuePercent : 0));

  return (
    <div className={compact ? 'space-y-2' : 'space-y-2.5'}>
      {/* Track + Positioned Milestone Markers */}
      <div className="relative pt-2 pb-1">
        <div
          role="progressbar"
          aria-valuenow={Math.round(clamped * 10) / 10}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={
            label ||
            (isLo
              ? `ຄວາມຄືບໜ້າຜົນງານ KPI ${clamped.toFixed(1)}%`
              : `KPI evaluation progress ${clamped.toFixed(1)}%`)
          }
          className={`relative w-full ${compact ? 'h-2' : 'h-2.5'} rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden`}
        >
          <div
            className="h-full rounded-full transition-all duration-200 ease-out"
            style={{
              width: `${clamped}%`,
              backgroundColor: barColor
            }}
          />
        </div>

        {/* Milestone Marker Nodes Overlaid on Track */}
        {markers.map((marker) => {
          const leftPct = Math.max(2, Math.min(98, marker.positionPercent));
          const isAchieved = marker.state === 'ACHIEVED';
          const isInProgress = marker.state === 'IN_PROGRESS';
          const isMissed = marker.state === 'MISSED';

          const markerTooltip = [
            `${marker.shortLabel} · ${marker.title}`,
            marker.weightPercent !== undefined
              ? `${isLo ? 'ນ້ຳໜັກ' : 'Weight'}: ${marker.weightPercent}% (${marker.positionPercent.toFixed(0)}%)`
              : `${marker.positionPercent.toFixed(0)}%`,
            `${isLo ? 'ສະຖານະ' : 'Status'}: ${getMarkerStatusText(marker.state, isLo)}`,
            marker.dueDate ? `${isLo ? 'ກຳນົດ' : 'Due'}: ${marker.dueDate}` : ''
          ]
            .filter(Boolean)
            .join(' | ');

          return (
            <div
              key={marker.id}
              style={{ left: `${leftPct}%` }}
              title={markerTooltip}
              className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 flex flex-col items-center group"
            >
              <span
                aria-hidden="true"
                className={`flex items-center justify-center rounded-full border-2 shadow-xs transition-transform duration-150 group-hover:scale-115 ${
                  compact ? 'w-3.5 h-3.5' : 'w-4 h-4'
                } ${
                  isAchieved
                    ? 'bg-[#15966B] border-white dark:border-slate-900 text-white'
                    : isInProgress
                    ? 'bg-white dark:bg-slate-900 border-[#D97706] text-[#D97706] dark:text-amber-400'
                    : isMissed
                    ? 'bg-[#DC2626] border-white dark:border-slate-900 text-white'
                    : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-600 text-slate-400 dark:text-slate-500'
                }`}
              >
                {isAchieved ? (
                  <Check className={compact ? 'w-2 h-2 stroke-[3]' : 'w-2.5 h-2.5 stroke-[3]'} />
                ) : isMissed ? (
                  <X className={compact ? 'w-2 h-2 stroke-[3]' : 'w-2.5 h-2.5 stroke-[3]'} />
                ) : isInProgress ? (
                  <Clock className={compact ? 'w-2 h-2 stroke-[2.5]' : 'w-2.5 h-2.5 stroke-[2.5]'} />
                ) : (
                  <span className="w-1 h-1 rounded-full bg-slate-400 dark:bg-slate-500" />
                )}
              </span>
            </div>
          );
        })}
      </div>

      {/* Clean Unboxed Milestone Marker Legend (Accessible Text + Numerals) */}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px]">
        {markers.map((marker) => {
          const isAchieved = marker.state === 'ACHIEVED';
          const isInProgress = marker.state === 'IN_PROGRESS';
          const isMissed = marker.state === 'MISSED';
          return (
            <div
              key={marker.id}
              className="flex items-center gap-1 min-w-0 text-slate-600 dark:text-slate-400"
              title={`${marker.title} (${getMarkerStatusText(marker.state, isLo)})`}
            >
              <span
                className={`font-mono-tabular tabular-nums font-bold ${
                  isAchieved
                    ? 'text-[#15966B] dark:text-emerald-400'
                    : isInProgress
                    ? 'text-[#B45309] dark:text-amber-400'
                    : isMissed
                    ? 'text-[#DC2626] dark:text-rose-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {marker.shortLabel}
              </span>
              {!compact && (
                <span className="truncate max-w-[130px] text-slate-700 dark:text-slate-300">
                  {marker.title}
                </span>
              )}
              <span className="font-mono-tabular tabular-nums text-slate-500 dark:text-slate-400">
                · {getMarkerStatusText(marker.state, isLo)}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};
