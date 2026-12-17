import React from 'react';
import { CheckCircle2, AlertTriangle, Info, BellRing, Volume2, VolumeX, X } from 'lucide-react';
import {
  dispatchSmartNotice,
  getSmartNoticeSettingsSnapshot,
  registerSmartNoticeAudioUnlock,
  subscribeSmartNoticeStore,
  subscribeSmartNoticeToasts,
  type SmartNoticeItem,
  type SmartNoticeKind
} from '../utils/smartNotice';
import { translateDomainEnum } from '../utils/laoLabels';
import type { LanguageCode } from '../types/enterprise';

export interface ToastItem {
  id: string;
  type: SmartNoticeKind;
  category: string;
  message: string;
  createdAt: string;
  source: 'LOCAL' | 'REMOTE';
}

const ToastContext = React.createContext<{
  pushToast: (type: 'success' | 'error' | 'info', message: string) => void;
}>({
  pushToast: () => {}
});

function formatShortTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString('en-GB', {
      timeZone: 'Asia/Vientiane',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    });
  } catch {
    return '';
  }
}

function getActiveLang(): LanguageCode {
  if (typeof document !== 'undefined' && document.documentElement.lang === 'en') {
    return 'en';
  }
  return 'lo';
}

function getPopupTone(type: SmartNoticeKind): {
  ringClass: string;
  iconBgClass: string;
  labelLo: string;
  labelEn: string;
} {
  switch (type) {
    case 'error':
      return {
        ringClass: 'border-[#C52828]/60 dark:border-rose-500/60',
        iconBgClass: 'bg-rose-50 dark:bg-rose-950/60 text-[#C52828] dark:text-rose-300',
        labelLo: 'ແຈ້ງເຕືອນຂໍ້ຜິດພາດ',
        labelEn: 'Alert'
      };
    case 'incoming':
      return {
        ringClass: 'border-[#0755AD]/60 dark:border-sky-400/60',
        iconBgClass: 'bg-sky-50 dark:bg-sky-950/60 text-[#0755AD] dark:text-sky-300',
        labelLo: 'ການເຄື່ອນໄຫວໃໝ່',
        labelEn: 'Live Activity'
      };
    case 'info':
      return {
        ringClass: 'border-[#0755AD]/50 dark:border-sky-500/50',
        iconBgClass: 'bg-sky-50 dark:bg-sky-950/60 text-[#0755AD] dark:text-sky-300',
        labelLo: 'ຂໍ້ມູນແຈ້ງເຕືອນ',
        labelEn: 'Notice'
      };
    default:
      return {
        ringClass: 'border-[#15966B]/60 dark:border-emerald-500/60',
        iconBgClass: 'bg-emerald-50 dark:bg-emerald-950/60 text-[#15966B] dark:text-emerald-300',
        labelLo: 'ດຳເນີນການສຳເລັດ',
        labelEn: 'Activity Recorded'
      };
  }
}

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = React.useState<ToastItem[]>([]);
  const [soundEnabled, setSoundEnabled] = React.useState<boolean>(
    () => getSmartNoticeSettingsSnapshot().soundEnabled
  );

  React.useEffect(() => {
    registerSmartNoticeAudioUnlock();
    const unsubStore = subscribeSmartNoticeStore(() => {
      setSoundEnabled(getSmartNoticeSettingsSnapshot().soundEnabled);
    });
    const unsubToasts = subscribeSmartNoticeToasts((notice: SmartNoticeItem) => {
      const next: ToastItem = {
        id: notice.id,
        type: notice.kind,
        category: notice.category,
        message: notice.message,
        createdAt: notice.createdAt,
        source: notice.source
      };
      setToasts((prev) => [next, ...prev.slice(0, 2)]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== notice.id));
      }, 6000);
    });
    return () => {
      unsubStore();
      unsubToasts();
    };
  }, []);

  const pushToast = React.useCallback((type: 'success' | 'error' | 'info', message: string) => {
    dispatchSmartNotice({
      kind: type,
      message,
      source: 'LOCAL',
      showBanner: true,
      playSound: true
    });
  }, []);

  const lang = getActiveLang();

  return (
    <ToastContext.Provider value={{ pushToast }}>
      {children}
      {/* Prominent Top-Center Smart Notice Activity Pop-Up Stack */}
      <div
        aria-live="assertive"
        className="fixed top-16 left-1/2 -translate-x-1/2 z-[75] flex flex-col gap-2.5 w-[min(92vw,34rem)] pointer-events-none no-print"
      >
        {toasts.map((t) => {
          const tone = getPopupTone(t.type);
          const categoryText =
            t.category && t.category !== 'ACTIVITY'
              ? translateDomainEnum(t.category, lang)
              : lang === 'lo'
              ? tone.labelLo
              : tone.labelEn;
          return (
            <div
              key={t.id}
              role="alert"
              className={`pointer-events-auto flex items-start gap-3.5 bg-white dark:bg-slate-900 border ${tone.ringClass} rounded-xl px-4 py-3.5 text-slate-900 dark:text-slate-100 shadow-xl transition-all duration-200`}
            >
              <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${tone.iconBgClass}`}>
                {t.type === 'success' && <CheckCircle2 className="w-5 h-5" />}
                {t.type === 'error' && <AlertTriangle className="w-5 h-5" />}
                {t.type === 'info' && <Info className="w-5 h-5" />}
                {t.type === 'incoming' && <BellRing className="w-5 h-5" />}
              </div>

              <div className="flex-1 min-w-0 space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                  <span className="font-semibold text-[#0755AD] dark:text-sky-300 inline-flex items-center gap-1.5">
                    <span>Smart Notice</span>
                    <span aria-hidden="true" className="text-slate-400">·</span>
                    <span className="text-slate-700 dark:text-slate-200">{categoryText}</span>
                    {soundEnabled ? (
                      <Volume2 className="w-3.5 h-3.5 text-[#15966B] dark:text-emerald-400" aria-hidden="true" />
                    ) : (
                      <VolumeX className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                    )}
                  </span>
                  <span className="font-mono-tabular">{formatShortTime(t.createdAt)}</span>
                </div>
                <p className="text-sm sm:text-[15px] font-bold leading-snug text-slate-950 dark:text-white break-words">
                  {t.message}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setToasts((prev) => prev.filter((item) => item.id !== t.id))}
                aria-label={lang === 'lo' ? 'ປິດການແຈ້ງເຕືອນ' : 'Dismiss Smart Notice'}
                className="h-7 w-7 inline-flex items-center justify-center rounded-md text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
};

export function useToast() {
  return React.useContext(ToastContext);
}
