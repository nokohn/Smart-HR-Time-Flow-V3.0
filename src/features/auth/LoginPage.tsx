import React from 'react';
import { useTranslation } from 'react-i18next';
import { ShieldCheck, Globe, Sun, Moon, LockKeyhole } from 'lucide-react';
import { signInWithPopup } from 'firebase/auth';
import { auth, googleProvider } from '../../firebase';
import { Button } from '../../components/ui';
import { LhseLogo } from '../../components/brand/LhseLogo';
import type { LanguageCode, ThemeMode } from '../../types/enterprise';

export const LoginPage: React.FC<{
  lang: LanguageCode;
  onToggleLang: () => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  errorMsg?: string | null;
}> = ({ lang, onToggleLang, theme, onToggleTheme, errorMsg }) => {
  const { t } = useTranslation();
  const [loading, setLoading] = React.useState(false);
  const [localError, setLocalError] = React.useState<string | null>(null);

  const handleGoogleSignIn = async () => {
    setLoading(true);
    setLocalError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setLocalError(
        err instanceof Error
          ? err.message
          : lang === 'lo'
          ? 'ການເຂົ້າສູ່ລະບົບຖືກຍົກເລີກ ຫຼື ລົ້ມເຫຼວ'
          : 'Sign-in cancelled or failed'
      );
    } finally {
      setLoading(false);
    }
  };

  const activeError = errorMsg || localError;

  return (
    <div className="min-h-screen bg-[#F3F6FA] dark:bg-slate-950 flex flex-col justify-between p-4 sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3 max-w-5xl w-full mx-auto">
        <div className="flex items-center gap-2.5 min-w-0 text-[#0B2447] dark:text-slate-100">
          <LhseLogo size={34} className="rounded-full bg-white shadow-xs shrink-0" />
          <span className="font-bold text-sm sm:text-base tracking-tight leading-tight break-words">
            {t('app.name')}
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Button variant="outline" size="sm" onClick={onToggleLang}>
            <Globe className="w-4 h-4" />
            <span>{lang === 'lo' ? 'ພາສາລາວ' : 'English'}</span>
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={onToggleTheme}
            aria-label={theme === 'light' ? t('common.darkTheme') : t('common.lightTheme')}
          >
            {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
          </Button>
        </div>
      </div>

      <main className="max-w-lg w-full mx-auto my-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-6 sm:p-8 space-y-6">
        <div className="flex flex-col items-center text-center space-y-4">
          <LhseLogo size={96} variant="lockup" />
          <div className="space-y-1.5 pt-1">
            <h1 className="text-xl sm:text-2xl font-bold text-[#0B2447] dark:text-slate-100 leading-snug">
              {t('auth.signInTitle')}
            </h1>
            <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
              {t('auth.signInSubtitle')}
            </p>
          </div>
        </div>

        <div className="border-t border-slate-200 dark:border-slate-800 pt-5 space-y-4">
          {activeError && (
            <div className="p-3.5 rounded-md bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs font-medium text-[#C52828] dark:text-rose-200">
              {activeError}
            </div>
          )}

          <Button
            variant="primary"
            size="lg"
            className="w-full"
            disabled={loading}
            onClick={handleGoogleSignIn}
          >
            <LockKeyhole className="w-4 h-4" />
            <span>{loading ? t('auth.signingIn') : t('auth.signInGoogle')}</span>
          </Button>

          <div className="flex items-start gap-2.5 text-xs font-medium text-slate-700 dark:text-slate-300 pt-2">
            <ShieldCheck className="w-4 h-4 text-[#0D7A56] dark:text-emerald-400 shrink-0 mt-0.5" />
            <span>{t('auth.securityNotice')}</span>
          </div>
        </div>
      </main>

      <footer className="max-w-5xl w-full mx-auto text-center text-xs font-medium text-slate-700 dark:text-slate-300">
        {t('app.orgName')} · {t('app.timezone')} · {t('app.currency')}
      </footer>
    </div>
  );
};
