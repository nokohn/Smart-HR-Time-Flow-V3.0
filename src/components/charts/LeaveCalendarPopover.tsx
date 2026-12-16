import React from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  CalendarCheck,
  CalendarDays,
  CheckCircle2,
  Clock,
  Eye,
  Plus,
  Users
} from 'lucide-react';
import { formatVientianeDate } from '../../services/firestoreService';
import type { EnrichedApprovedLeave } from '../../utils/leaveCalendar';
import type { HolidayRecord, LanguageCode } from '../../types/enterprise';

export interface AnchorBox {
  top: number;
  left: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export type CalendarPopoverState =
  | {
      kind: 'day';
      id: string;
      isoDate: string;
      holidays: HolidayRecord[];
      leaves: EnrichedApprovedLeave[];
      anchorRect: AnchorBox;
    }
  | {
      kind: 'matrix-leave';
      id: string;
      isoDate: string;
      item: EnrichedApprovedLeave;
      anchorRect: AnchorBox;
    }
  | {
      kind: 'matrix-holiday';
      id: string;
      isoDate: string;
      holidays: HolidayRecord[];
      anchorRect: AnchorBox;
    }
  | {
      kind: 'matrix-summary';
      id: string;
      isoDate: string;
      leaves: EnrichedApprovedLeave[];
      holidays: HolidayRecord[];
      anchorRect: AnchorBox;
    };

export function captureAnchorBox(el: HTMLElement): AnchorBox {
  const r = el.getBoundingClientRect();
  return {
    top: r.top,
    left: r.left,
    right: r.right,
    bottom: r.bottom,
    width: r.width,
    height: r.height
  };
}

interface LeaveCalendarPopoverProps {
  popover: CalendarPopoverState | null;
  lang: LanguageCode;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
  onInspectDay: (isoDate: string) => void;
  onRequestLeaveForDate?: (isoDate: string) => void;
}

const POPOVER_WIDTH = 328;
const VIEWPORT_MARGIN = 12;
const ANCHOR_GAP = 10;

const EASE_OUT_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];

const computePopoverPosition = (anchorRect: AnchorBox, measuredHeight: number) => {
  if (typeof window === 'undefined') {
    return { top: 0, left: 0, arrowLeft: POPOVER_WIDTH / 2, placement: 'top' as const };
  }
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const width = Math.min(POPOVER_WIDTH, vw - VIEWPORT_MARGIN * 2);

  const anchorCenterX = anchorRect.left + anchorRect.width / 2;
  const rawLeft = anchorCenterX - width / 2;
  const clampedLeft = Math.max(
    VIEWPORT_MARGIN,
    Math.min(rawLeft, vw - width - VIEWPORT_MARGIN)
  );
  const arrowLeft = Math.max(20, Math.min(anchorCenterX - clampedLeft, width - 20));

  const spaceAbove = anchorRect.top - VIEWPORT_MARGIN;
  const spaceBelow = vh - anchorRect.bottom - VIEWPORT_MARGIN;
  const preferTop = spaceAbove >= measuredHeight + ANCHOR_GAP || spaceAbove >= spaceBelow;

  let placement: 'top' | 'bottom' = preferTop ? 'top' : 'bottom';
  let top = preferTop
    ? anchorRect.top - measuredHeight - ANCHOR_GAP
    : anchorRect.bottom + ANCHOR_GAP;

  if (top < VIEWPORT_MARGIN) {
    top = VIEWPORT_MARGIN;
    placement = 'bottom';
  } else if (top + measuredHeight > vh - VIEWPORT_MARGIN) {
    top = Math.max(VIEWPORT_MARGIN, vh - measuredHeight - VIEWPORT_MARGIN);
  }

  return { top, left: clampedLeft, arrowLeft, placement };
};

export const LeaveCalendarPopover: React.FC<LeaveCalendarPopoverProps> = ({
  popover,
  lang,
  onMouseEnter,
  onMouseLeave,
  onInspectDay,
  onRequestLeaveForDate
}) => {
  const shouldReduceMotion = useReducedMotion();
  const popoverRef = React.useRef<HTMLDivElement | null>(null);
  const [measuredCoords, setMeasuredCoords] = React.useState<{
    id: string;
    top: number;
    left: number;
    arrowLeft: number;
    placement: 'top' | 'bottom';
  } | null>(null);

  const estimatedCoords = React.useMemo(() => {
    if (!popover) return null;
    return computePopoverPosition(popover.anchorRect, 220);
  }, [popover]);

  React.useLayoutEffect(() => {
    if (!popover || typeof window === 'undefined') {
      setMeasuredCoords(null);
      return;
    }
    const measuredHeight = popoverRef.current?.offsetHeight || 220;
    setMeasuredCoords({
      id: popover.id,
      ...computePopoverPosition(popover.anchorRect, measuredHeight)
    });
  }, [popover]);

  const coords =
    popover && measuredCoords && measuredCoords.id === popover.id
      ? measuredCoords
      : estimatedCoords;

  if (typeof document === 'undefined') return null;

  const isHolidayFocus =
    popover?.kind === 'matrix-holiday' ||
    (popover?.kind === 'day' && popover.holidays.length > 0 && popover.leaves.length === 0);

  const scopeLabel = (scope?: string) => {
    if (lang === 'lo') {
      if (scope === 'PUBLIC') return 'ວັນພັກລັດຖະການແຫ່ງຊາດ';
      if (scope === 'ORGANIZATION') return 'ວັນພັກສະເພາະອົງກອນ';
      return scope || '—';
    }
    return scope || '—';
  };

  return createPortal(
    <AnimatePresence>
      {popover && (
        <motion.div
          key={popover.id}
          ref={popoverRef}
          role="tooltip"
          onMouseEnter={onMouseEnter}
          onMouseLeave={onMouseLeave}
          initial={
            shouldReduceMotion
              ? { opacity: 0 }
              : {
                  opacity: 0,
                  scale: 0.96,
                  y: coords?.placement === 'bottom' ? -6 : 6
                }
          }
          animate={
            shouldReduceMotion
              ? { opacity: 1 }
              : {
                  opacity: 1,
                  scale: 1,
                  y: 0
                }
          }
          exit={
            shouldReduceMotion
              ? { opacity: 0 }
              : {
                  opacity: 0,
                  scale: 0.97,
                  y: coords?.placement === 'bottom' ? -4 : 4
                }
          }
          transition={{
            duration: shouldReduceMotion ? 0.08 : 0.16,
            ease: EASE_OUT_EXPO
          }}
          style={{
            position: 'fixed',
            top: coords ? coords.top : -9999,
            left: coords ? coords.left : -9999,
            width: Math.min(
              POPOVER_WIDTH,
              typeof window !== 'undefined' ? window.innerWidth - VIEWPORT_MARGIN * 2 : POPOVER_WIDTH
            ),
            zIndex: 70
          }}
          className={`pointer-events-auto rounded-lg bg-white/98 dark:bg-slate-900/98 backdrop-blur-md border border-slate-200/95 dark:border-slate-700/90 shadow-xl shadow-slate-900/12 dark:shadow-black/45 border-t-2 ${
            isHolidayFocus
              ? 'border-t-[#15966B] dark:border-t-emerald-400'
              : 'border-t-[#0755AD] dark:border-t-[#2196D3]'
          }`}
        >
          {/* Directional Pointer Arrow */}
          {coords && (
            <span
              aria-hidden="true"
              style={{ left: coords.arrowLeft }}
              className={`absolute -translate-x-1/2 w-2.5 h-2.5 rotate-45 bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 ${
                coords.placement === 'top'
                  ? '-bottom-[6px] border-r border-b'
                  : '-top-[7px] border-l border-t'
              }`}
            />
          )}

          {/* Header */}
          <div className="px-3.5 py-2.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {popover.kind === 'matrix-leave'
                  ? lang === 'lo'
                    ? 'ລາຍລະອຽດການລາພັກ'
                    : 'Leave Entry'
                  : popover.kind === 'matrix-holiday'
                  ? lang === 'lo'
                    ? 'ວັນພັກລັດຖະການ / ອົງກອນ'
                    : 'Holiday Record'
                  : popover.kind === 'matrix-summary'
                  ? lang === 'lo'
                    ? 'ສະຫຼຸບພະນັກງານລາພັກປະຈຳວັນ'
                    : 'Daily Away Summary'
                  : lang === 'lo'
                  ? 'ພາບລວມປະຈຳວັນ'
                  : 'Day Overview'}
              </div>
              <div className="text-sm font-bold text-[#0B2447] dark:text-slate-100 font-mono-tabular">
                {formatVientianeDate(popover.isoDate)}
              </div>
            </div>

            {popover.kind === 'matrix-leave' ? (
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-xs font-bold shrink-0 ${popover.item.tone.badgeClass}`}
              >
                <span className={`w-1.5 h-1.5 rounded-sm ${popover.item.tone.dotClass}`} />
                <span>{popover.item.departmentCode}</span>
              </span>
            ) : popover.kind === 'matrix-holiday' ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border text-xs font-semibold shrink-0 bg-emerald-50 text-[#0F5C44] border-emerald-200 dark:bg-emerald-950/70 dark:text-emerald-300 dark:border-emerald-800">
                <CalendarDays className="w-3 h-3" />
                <span className="font-mono-tabular">{popover.holidays.length}</span>
              </span>
            ) : (
              <div className="flex items-center gap-1.5 shrink-0 font-mono-tabular text-xs">
                {popover.holidays.length > 0 && (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-50 text-[#0F5C44] border border-emerald-200 dark:bg-emerald-950/70 dark:text-emerald-300 dark:border-emerald-800 font-semibold">
                    <CalendarDays className="w-3 h-3" />
                    <span>{popover.holidays.length}</span>
                  </span>
                )}
                {popover.leaves.length > 0 && (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-blue-50 text-[#0755AD] border border-blue-200 dark:bg-blue-950/70 dark:text-sky-300 dark:border-blue-800 font-semibold">
                    <Users className="w-3 h-3" />
                    <span>{popover.leaves.length}</span>
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Body */}
          <div className="px-3.5 py-2.5 space-y-2.5 max-h-[280px] overflow-y-auto">
            {/* Case 1: Single Matrix Leave Entry */}
            {popover.kind === 'matrix-leave' && (
              <div className="space-y-2">
                <div>
                  <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                    {popover.item.employeeName}
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-300 flex items-center gap-1.5 font-mono-tabular">
                    <span>{popover.item.employeeCode}</span>
                    <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                      •
                    </span>
                    <span className="truncate font-sans">{popover.item.departmentName}</span>
                  </div>
                </div>

                <div className="p-2 rounded-md bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80 space-y-1 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#0B2447] dark:text-slate-100">
                      {popover.item.leaveTypeName}
                    </span>
                    <span className="font-mono-tabular font-bold text-[#0755AD] dark:text-sky-300">
                      {popover.item.request.daysRequested}
                      {lang === 'lo' ? ' ມື້' : 'd'}
                      {popover.item.request.isPartialDay
                        ? lang === 'lo'
                          ? ' · ເຄິ່ງມື້'
                          : ' · Half'
                        : ''}
                    </span>
                  </div>
                  <div className="text-xs font-mono-tabular text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                    <Clock className="w-3 h-3 text-slate-400 shrink-0" />
                    <span>
                      {formatVientianeDate(popover.item.request.startDate)} —{' '}
                      {formatVientianeDate(popover.item.request.endDate)}
                    </span>
                  </div>
                </div>

                {popover.item.request.reason && (
                  <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed line-clamp-2">
                    “{popover.item.request.reason}”
                  </p>
                )}
              </div>
            )}

            {/* Case 2: Holiday Only (Matrix Holiday) */}
            {popover.kind === 'matrix-holiday' && (
              <div className="space-y-2">
                {popover.holidays.map((hol) => (
                  <div
                    key={hol.id}
                    className="p-2 rounded-md border border-emerald-200/90 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/35 space-y-1"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900 dark:text-slate-100 leading-snug">
                        {lang === 'en' ? hol.nameEn || hol.nameLo : hol.nameLo || hol.nameEn}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 text-[11px] font-semibold shrink-0 ${
                          hol.verifiedByHr
                            ? 'text-[#15966B] dark:text-emerald-300'
                            : 'text-[#B45309] dark:text-amber-300'
                        }`}
                      >
                        {hol.verifiedByHr ? (
                          <CheckCircle2 className="w-3 h-3" />
                        ) : (
                          <Clock className="w-3 h-3" />
                        )}
                        <span>
                          {hol.verifiedByHr
                            ? lang === 'lo'
                              ? 'HR ຢືນຢັນ'
                              : 'Verified'
                            : lang === 'lo'
                            ? 'ລໍຖ້າ'
                            : 'Pending'}
                        </span>
                      </span>
                    </div>
                    {hol.nameEn && hol.nameLo && hol.nameEn !== hol.nameLo && (
                      <div className="text-xs text-slate-600 dark:text-slate-300">
                        {lang === 'en' ? hol.nameLo : hol.nameEn}
                      </div>
                    )}
                    <div className="text-[11px] text-slate-600 dark:text-slate-400">
                      {lang === 'lo' ? 'ຂອບເຂດ:' : 'Scope:'} {scopeLabel(hol.calendarScope)}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Case 3: Day Cell Overview or Matrix Daily Summary */}
            {(popover.kind === 'day' || popover.kind === 'matrix-summary') && (
              <>
                {popover.holidays.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-[#15966B] dark:text-emerald-400 flex items-center gap-1">
                      <CalendarDays className="w-3 h-3" />
                      <span>{lang === 'lo' ? 'ວັນພັກ' : 'Holidays'}</span>
                    </div>
                    {popover.holidays.map((hol) => (
                      <div
                        key={hol.id}
                        className={`px-2.5 py-1.5 rounded-md border text-xs flex items-center justify-between gap-2 ${
                          hol.verifiedByHr
                            ? 'bg-emerald-50/80 border-emerald-200 text-[#0F5C44] dark:bg-emerald-950/45 dark:border-emerald-800/80 dark:text-emerald-200'
                            : 'bg-amber-50/80 border-amber-200 text-[#92400E] dark:bg-amber-950/45 dark:border-amber-800/80 dark:text-amber-200'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="font-bold truncate">
                            {lang === 'en' ? hol.nameEn || hol.nameLo : hol.nameLo || hol.nameEn}
                          </div>
                          {hol.nameEn && hol.nameLo && hol.nameEn !== hol.nameLo && (
                            <div className="text-[11px] opacity-80 truncate">
                              {lang === 'en' ? hol.nameLo : hol.nameEn}
                            </div>
                          )}
                        </div>
                        {hol.verifiedByHr ? (
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-[#15966B] dark:text-emerald-400" />
                        ) : (
                          <Clock className="w-3.5 h-3.5 shrink-0 text-[#D97706] dark:text-amber-400" />
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {popover.leaves.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-[#0755AD] dark:text-sky-400 flex items-center justify-between">
                      <span className="inline-flex items-center gap-1">
                        <CalendarCheck className="w-3 h-3" />
                        <span>
                          {lang === 'lo' ? 'ພະນັກງານທີ່ລາພັກ' : 'Approved Leaves'}
                        </span>
                      </span>
                      <span className="font-mono-tabular text-slate-600 dark:text-slate-300">
                        {popover.leaves.length} {lang === 'lo' ? 'ຄົນ' : 'away'}
                      </span>
                    </div>

                    <div className="space-y-1.5">
                      {popover.leaves.slice(0, 4).map((item) => (
                        <div
                          key={item.request.id}
                          className="p-2 rounded-md border border-slate-200/80 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-800/45 space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                              {item.employeeName}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[11px] font-bold shrink-0 ${item.tone.badgeClass}`}
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-sm ${item.tone.dotClass}`}
                              />
                              <span>{item.departmentCode}</span>
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-300">
                            <span className="truncate font-medium">{item.leaveTypeName}</span>
                            <span className="font-mono-tabular shrink-0 font-semibold text-slate-700 dark:text-slate-200">
                              {item.request.daysRequested}
                              {lang === 'lo' ? ' ມື້' : 'd'}
                              {item.request.isPartialDay
                                ? lang === 'lo'
                                  ? ' · ½'
                                  : ' · ½'
                                : ''}
                            </span>
                          </div>
                        </div>
                      ))}

                      {popover.leaves.length > 4 && (
                        <div className="text-xs font-semibold text-[#0755AD] dark:text-sky-300 font-mono-tabular text-center pt-0.5">
                          +{popover.leaves.length - 4}{' '}
                          {lang === 'lo' ? 'ລາຍການເພີ່ມເຕີມ' : 'more employees'}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Interactive Footer Actions */}
          <div className="px-3 py-2 bg-slate-50/90 dark:bg-slate-800/70 border-t border-slate-100 dark:border-slate-800 rounded-b-lg flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => onInspectDay(popover.isoDate)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0755AD] dark:text-sky-300 hover:text-[#053D7A] dark:hover:text-sky-200 transition-colors cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>{lang === 'lo' ? 'ເບິ່ງລາຍລະອຽດມື້ນີ້' : 'Inspect Day'}</span>
            </button>

            {onRequestLeaveForDate && (
              <button
                type="button"
                onClick={() => onRequestLeaveForDate(popover.isoDate)}
                className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-[#0755AD] hover:text-[#0755AD] dark:hover:border-sky-400 dark:hover:text-sky-300 transition-colors cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                <span>{lang === 'lo' ? 'ຂໍລາພັກ' : 'Request'}</span>
              </button>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
};
