import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Link2,
  LockKeyhole,
  Mail,
  Moon,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sun
} from 'lucide-react';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  RecaptchaVerifier,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPhoneNumber,
  signInWithPopup,
  type ConfirmationResult
} from 'firebase/auth';
import { auth, googleProvider } from '../../firebase';
import { resolveApiUrl } from '../../services/firestoreService';
import { Button, Input } from '../../components/ui';
import { LhseLogo } from '../../components/brand/LhseLogo';
import {
  isValidNormalizedPhone,
  isValidReferenceEmail,
  normalizeLaoPhone
} from '../../utils/employeeCredentials';
import {
  buildLoginTestUrl,
  parseLoginLinkFromLocation,
  type LoginTestMethod
} from '../../utils/loginLinks';
import type { LanguageCode, ThemeMode } from '../../types/enterprise';

type LoginMethodTab = LoginTestMethod;

export type LoginSessionNotice = 'IDLE_TIMEOUT' | 'REVOKED' | 'TOKEN_ROTATED' | 'SIGNED_OUT' | null;

interface PreCheckChallenge {
  token: string;
  a: number;
  b: number;
  expiresAt: string;
}

interface AuthPreCheckResponse {
  allowed: boolean;
  locked: boolean;
  lockedUntil: string | null;
  retryAfterSeconds: number;
  failedAttempts: number;
  remainingAttempts: number;
  requiresChallenge: boolean;
  challenge?: PreCheckChallenge;
  error?: string;
}

function formatCountdown(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

const NON_BRUTE_FORCE_AUTH_ERROR_CODES = new Set([
  'auth/popup-closed-by-user',
  'auth/cancelled-popup-request',
  'auth/popup-blocked',
  'auth/operation-not-allowed',
  'auth/network-request-failed',
  'auth/configuration-not-found',
  'auth/unauthorized-domain'
]);

function mapFirebaseAuthError(err: unknown, lang: LanguageCode): string {
  const isLo = lang === 'lo';
  const code = (err as { code?: string })?.code || '';
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return isLo
      ? 'ທ່ານໄດ້ປິດໜ້າຕ່າງເຂົ້າລະບົບ Google ກ່ອນສຳເລັດ — ກະລຸນາກົດລອງໃໝ່'
      : 'Google sign-in window was closed before completing — please try again';
  }
  if (code === 'auth/popup-blocked') {
    return isLo
      ? 'ບຣາວເຊີບລັອກໜ້າຕ່າງ Popup — ກະລຸນາອະນຸຍາດ Popup ແລ້ວລອງໃໝ່'
      : 'Browser blocked the sign-in popup — please allow popups for this site and retry';
  }
  if (code === 'auth/operation-not-allowed' || code === 'auth/configuration-not-found') {
    return isLo
      ? 'ວິທີການເຂົ້າລະບົບນີ້ຍັງບໍ່ທັນໄດ້ເປີດໃຊ້ງານໃນ Firebase Console (Authentication → Sign-in method). ກະລຸນາຕິດຕໍ່ຜູ້ດູແລລະບົບ ຫຼື ໃຊ້ບັນຊີ Google.'
      : 'This sign-in provider is not yet enabled in Firebase Console (Authentication → Sign-in method). Contact your administrator or sign in with Google.';
  }
  if (code === 'auth/unauthorized-domain') {
    return isLo
      ? 'ໂດເມນນີ້ຍັງບໍ່ໄດ້ຮັບອະນຸຍາດໃນ Firebase Console (Authentication → Settings → Authorized domains).'
      : 'This domain is not authorized in Firebase Console (Authentication → Settings → Authorized domains).';
  }
  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found'
  ) {
    return isLo
      ? 'ຊື່ຜູ້ໃຊ້ ຫຼື ລະຫັດຜ່ານບໍ່ຖືກຕ້ອງ ຫຼື ບັນຊີຍັງບໍ່ທັນໄດ້ເປີດໃຊ້ງານ'
      : 'Invalid credentials or account not yet provisioned';
  }
  if (code === 'auth/user-disabled') {
    return isLo
      ? 'ບັນຊີນີ້ຖືກລະງັບການໃຊ້ງານໂດຍຜູ້ດູແລລະບົບ'
      : 'This account has been disabled by a system administrator';
  }
  if (code === 'auth/too-many-requests') {
    return isLo
      ? 'ມີການພະຍາຍາມເຂົ້າລະບົບຫຼາຍເກີນໄປ — ກະລຸນາລໍຖ້າສັກຄູ່ແລ້ວລອງໃໝ່'
      : 'Too many sign-in attempts — please wait before trying again';
  }
  if (code === 'auth/invalid-verification-code') {
    return isLo
      ? 'ລະຫັດຢືນຢັນ SMS 6 ຫຼັກບໍ່ຖືກຕ້ອງ — ກະລຸນາກວດສອບແລ້ວລອງໃໝ່'
      : 'Invalid 6-digit SMS verification code — please check and try again';
  }
  if (code === 'auth/code-expired') {
    return isLo
      ? 'ລະຫັດຢືນຢັນ SMS ໝົດອາຍຸແລ້ວ — ກະລຸນາຂໍລະຫັດໃໝ່'
      : 'SMS verification code has expired — please request a new code';
  }
  if (code === 'auth/network-request-failed') {
    return isLo
      ? 'ບໍ່ສາມາດເຊື່ອມຕໍ່ເຄືອຂ່າຍຢືນຢັນຕົວຕົນໄດ້ — ກະລຸນາກວດສອບອິນເຕີເນັດ'
      : 'Network error reaching authentication service — please check your connection';
  }
  return err instanceof Error
    ? err.message
    : isLo
    ? 'ການເຂົ້າສູ່ລະບົບຖືກຍົກເລີກ ຫຼື ລົ້ມເຫຼວ'
    : 'Sign-in cancelled or failed';
}

export const LoginPage: React.FC<{
  lang: LanguageCode;
  onToggleLang: () => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  errorMsg?: string | null;
  sessionNotice?: LoginSessionNotice;
  unverifiedUserEmail?: string | null;
  onResendVerification?: () => Promise<void>;
  onSignOutUnverified?: () => Promise<void>;
}> = ({
  lang,
  onToggleLang,
  theme,
  onToggleTheme,
  errorMsg,
  sessionNotice = null,
  unverifiedUserEmail = null,
  onResendVerification,
  onSignOutUnverified
}) => {
  const { t } = useTranslation();
  const isLo = lang === 'lo';

  const initialLinkState = React.useMemo(() => parseLoginLinkFromLocation(), []);
  const [method, setMethod] = React.useState<LoginMethodTab>(initialLinkState.method);
  const [loading, setLoading] = React.useState(false);
  const [localError, setLocalError] = React.useState<string | null>(null);
  const [localErrorIsConfig, setLocalErrorIsConfig] = React.useState(false);
  const [infoMsg, setInfoMsg] = React.useState<string | null>(null);
  const [copiedTestLink, setCopiedTestLink] = React.useState(false);

  // Security posture controls: default to browserSessionPersistence (clears when tab closes)
  const [trustedDevice, setTrustedDevice] = React.useState(false);
  const [capsLockOn, setCapsLockOn] = React.useState(false);

  // Server brute-force lockout & anti-bot challenge state
  const [lockoutSeconds, setLockoutSeconds] = React.useState(0);
  const [remainingAttempts, setRemainingAttempts] = React.useState<number | null>(null);
  const [challenge, setChallenge] = React.useState<PreCheckChallenge | null>(null);
  const [challengeAnswer, setChallengeAnswer] = React.useState('');

  // Regular employee Email + Password & Reset state
  const [email, setEmail] = React.useState(initialLinkState.prefillEmail);
  const [password, setPassword] = React.useState('');
  const [showPassword, setShowPassword] = React.useState(false);
  const [resetMode, setResetMode] = React.useState(false);

  // Contract employee Phone OTP state
  const [phoneInput, setPhoneInput] = React.useState(initialLinkState.prefillPhone);
  const [smsCode, setSmsCode] = React.useState('');
  const [otpResendCooldown, setOtpResendCooldown] = React.useState(0);
  const [confirmationResult, setConfirmationResult] = React.useState<ConfirmationResult | null>(null);
  const recaptchaRef = React.useRef<RecaptchaVerifier | null>(null);

  // Unverified email resend cooldown
  const [resendBusy, setResendBusy] = React.useState(false);

  const handleCopyLoginTestLink = async () => {
    const testUrl = buildLoginTestUrl({
      method,
      email: method === 'employee_email' ? email : undefined,
      phone: method === 'contract_phone' ? phoneInput : undefined
    });
    try {
      await navigator.clipboard.writeText(testUrl);
      setCopiedTestLink(true);
      window.setTimeout(() => setCopiedTestLink(false), 2400);
    } catch {
      setInfoMsg(testUrl);
    }
  };

  React.useEffect(() => {
    if (lockoutSeconds <= 0) return;
    const timer = window.setInterval(() => {
      setLockoutSeconds((s) => (s > 1 ? s - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [lockoutSeconds]);

  React.useEffect(() => {
    if (otpResendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setOtpResendCooldown((s) => (s > 1 ? s - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [otpResendCooldown]);

  React.useEffect(() => {
    return () => {
      if (recaptchaRef.current) {
        try {
          recaptchaRef.current.clear();
        } catch {
          // ignore cleanup errors
        }
        recaptchaRef.current = null;
      }
    };
  }, []);

  const applySessionPersistence = async () => {
    await setPersistence(
      auth,
      trustedDevice ? browserLocalPersistence : browserSessionPersistence
    );
  };

  const runServerPreCheck = async (identifier?: string): Promise<boolean> => {
    setLocalErrorIsConfig(false);
    try {
      const resp = await fetch(resolveApiUrl('/api/v1/auth/pre-check'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: identifier || undefined,
          challengeToken: challenge?.token,
          challengeAnswer: challenge ? challengeAnswer.trim() : undefined
        })
      });
      const data = (await resp.json().catch(() => null)) as AuthPreCheckResponse | null;
      if (!data) return true;

      if (typeof data.remainingAttempts === 'number') {
        setRemainingAttempts(data.remainingAttempts);
      }

      if (data.locked) {
        setLockoutSeconds(Math.max(1, data.retryAfterSeconds || 300));
        setChallenge(null);
        setChallengeAnswer('');
        setLocalError(
          isLo
            ? `ບັນຊີ ຫຼື ເຄືອຂ່າຍນີ້ຖືກລັອກຊົ່ວຄາວເພື່ອຄວາມປອດໄພ — ກະລຸນາລໍຖ້າ ${formatCountdown(
                data.retryAfterSeconds || 300
              )}`
            : `Sign-in temporarily locked for security — please wait ${formatCountdown(
                data.retryAfterSeconds || 300
              )}`
        );
        return false;
      }

      if (data.requiresChallenge && data.challenge) {
        setChallenge(data.challenge);
        setChallengeAnswer('');
        setLocalError(
          isLo
            ? 'ກະລຸນາຢືນຢັນລະຫັດຄວາມປອດໄພດ້ານລຸ່ມກ່ອນດຳເນີນການຕໍ່'
            : 'Please complete the security verification challenge below before continuing'
        );
        return false;
      }

      setChallenge(null);
      setChallengeAnswer('');
      return data.allowed !== false;
    } catch {
      // If local pre-check API is momentarily unreachable, still allow Firebase Auth (which enforces its own rate limits)
      return true;
    }
  };

  const reportFailedAttemptToServer = async (
    authMethod: LoginMethodTab,
    identifier?: string,
    err?: unknown
  ) => {
    const errCode = (err as { code?: string })?.code || 'AUTH_FAILED';
    if (NON_BRUTE_FORCE_AUTH_ERROR_CODES.has(errCode)) {
      setLocalErrorIsConfig(true);
      return;
    }
    setLocalErrorIsConfig(false);
    try {
      const resp = await fetch(resolveApiUrl('/api/v1/auth/record-attempt'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          method: authMethod,
          identifier: identifier || undefined,
          errorCode: errCode
        })
      });
      const data = (await resp.json().catch(() => null)) as AuthPreCheckResponse | null;
      if (!data) return;
      if (typeof data.remainingAttempts === 'number') {
        setRemainingAttempts(data.remainingAttempts);
      }
      if (data.locked) {
        setLockoutSeconds(Math.max(1, data.retryAfterSeconds || 300));
        setChallenge(null);
        setChallengeAnswer('');
      } else if (data.requiresChallenge && data.challenge) {
        setChallenge(data.challenge);
        setChallengeAnswer('');
      }
    } catch {
      // Non-fatal telemetry fallback
    }
  };

  const handleGoogleSignIn = async () => {
    if (lockoutSeconds > 0) return;
    setLoading(true);
    setLocalError(null);
    setInfoMsg(null);
    try {
      const allowed = await runServerPreCheck();
      if (!allowed) return;
      await applySessionPersistence();
      googleProvider.setCustomParameters({ prompt: 'select_account' });
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setLocalError(mapFirebaseAuthError(err, lang));
      await reportFailedAttemptToServer('google', undefined, err);
    } finally {
      setLoading(false);
    }
  };

  const handleEmailPasswordSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (lockoutSeconds > 0) return;
    setLocalError(null);
    setInfoMsg(null);
    const cleanEmail = email.trim().toLowerCase();
    if (!isValidReferenceEmail(cleanEmail)) {
      setLocalError(
        isLo
          ? 'ກະລຸນາປ້ອນ Email ພະນັກງານທີ່ຖືກຕ້ອງ (ອ້າງອີງຈາກທະບຽນພະນັກງານ)'
          : 'Please enter a valid employee email address'
      );
      return;
    }
    if (!password) {
      setLocalError(isLo ? 'ກະລຸນາປ້ອນລະຫັດຜ່ານ' : 'Please enter your password');
      return;
    }
    setLoading(true);
    try {
      const allowed = await runServerPreCheck(cleanEmail);
      if (!allowed) return;
      await applySessionPersistence();
      await signInWithEmailAndPassword(auth, cleanEmail, password);
    } catch (err) {
      setLocalError(mapFirebaseAuthError(err, lang));
      await reportFailedAttemptToServer('employee_email', cleanEmail, err);
    } finally {
      setLoading(false);
    }
  };

  const handlePasswordResetRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setInfoMsg(null);
    const cleanEmail = email.trim().toLowerCase();
    if (!isValidReferenceEmail(cleanEmail)) {
      setLocalError(
        isLo
          ? 'ກະລຸນາປ້ອນ Email ພະນັກງານທີ່ຖືກຕ້ອງເພື່ອຮັບລິ້ງຕັ້ງລະຫັດຜ່ານໃໝ່'
          : 'Please enter a valid employee email address'
      );
      return;
    }
    setLoading(true);
    try {
      await sendPasswordResetEmail(auth, cleanEmail);
    } catch {
      // Zero user enumeration: always show identical generic notice regardless of whether the email exists
    } finally {
      setLoading(false);
      setInfoMsg(
        isLo
          ? 'ຫາກ Email ນີ້ລົງທະບຽນໃນລະບົບ LHSE ແລ້ວ ລິ້ງສຳລັບຕັ້ງລະຫັດຜ່ານໃໝ່ຈະຖືກສົ່ງໄປຍັງກ່ອງຈົດໝາຍຂອງທ່ານ.'
          : 'If this email is registered in the LHSE system, a password reset link has been sent to your inbox.'
      );
    }
  };

  const handleSendPhoneOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (lockoutSeconds > 0 || otpResendCooldown > 0) return;
    setLocalError(null);
    setInfoMsg(null);
    const normalized = normalizeLaoPhone(phoneInput);
    if (!isValidNormalizedPhone(normalized)) {
      setLocalError(
        isLo
          ? 'ກະລຸນາປ້ອນເບີໂທລະສັບທີ່ຖືກຕ້ອງ (ເຊັ່ນ 020 5555 1234 ຫຼື +8562055551234)'
          : 'Please enter a valid phone number (e.g. 020 5555 1234 or +8562055551234)'
      );
      return;
    }
    setLoading(true);
    try {
      const allowed = await runServerPreCheck(normalized);
      if (!allowed) return;
      await applySessionPersistence();
      if (!recaptchaRef.current) {
        recaptchaRef.current = new RecaptchaVerifier(auth, 'lhse-phone-recaptcha', {
          size: 'invisible'
        });
      }
      const result = await signInWithPhoneNumber(auth, normalized, recaptchaRef.current);
      setConfirmationResult(result);
      setSmsCode('');
      setOtpResendCooldown(60);
      setInfoMsg(
        isLo
          ? `ສົ່ງລະຫັດ OTP 6 ຫຼັກໄປຍັງ ${normalized} ແລ້ວ`
          : `Sent 6-digit SMS verification code to ${normalized}`
      );
    } catch (err) {
      if (recaptchaRef.current) {
        try {
          recaptchaRef.current.clear();
        } catch {
          // ignore
        }
        recaptchaRef.current = null;
      }
      setLocalError(mapFirebaseAuthError(err, lang));
      await reportFailedAttemptToServer('contract_phone', normalized, err);
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmPhoneOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmationResult || lockoutSeconds > 0) return;
    setLocalError(null);
    const cleanCode = smsCode.replace(/\D/g, '');
    if (cleanCode.length !== 6) {
      setLocalError(isLo ? 'ກະລຸນາປ້ອນລະຫັດ OTP 6 ຫຼັກ' : 'Please enter the 6-digit verification code');
      return;
    }
    const normalized = normalizeLaoPhone(phoneInput);
    setLoading(true);
    try {
      await confirmationResult.confirm(cleanCode);
    } catch (err) {
      setLocalError(mapFirebaseAuthError(err, lang));
      await reportFailedAttemptToServer('contract_phone', normalized, err);
    } finally {
      setLoading(false);
    }
  };

  const handleResendVerificationClick = async () => {
    if (!onResendVerification || resendBusy) return;
    setResendBusy(true);
    setLocalError(null);
    setInfoMsg(null);
    try {
      await onResendVerification();
      setInfoMsg(
        isLo
          ? 'ສົ່ງອີເມວຢືນຢັນໃໝ່ແລ້ວ — ກະລຸນາກວດສອບກ່ອງຈົດໝາຍແລ້ວເຂົ້າລະບົບໃໝ່'
          : 'Verification email sent — please confirm your inbox link and sign in again'
      );
    } catch (err) {
      setLocalError(mapFirebaseAuthError(err, lang));
    } finally {
      setResendBusy(false);
    }
  };

  const activeError = errorMsg || localError;
  const isLocked = lockoutSeconds > 0;

  const sessionBannerText = React.useMemo(() => {
    if (sessionNotice === 'IDLE_TIMEOUT') {
      return isLo
        ? 'ລະບົບອອກຈາກການເຊື່ອມຕໍ່ອັດຕະໂນມັດເນື່ອງຈາກບໍ່ມີການເຄື່ອນໄຫວຕາມນະໂຍບາຍ Session Timeout. ກະລຸນາຢືນຢັນຕົວຕົນໃໝ່.'
        : 'Your session expired automatically due to inactivity under LHSE session timeout policy. Please sign in again.';
    }
    if (sessionNotice === 'REVOKED') {
      return isLo
        ? 'Session ກ່ອນໜ້າຖືກຍົກເລີກໂດຍຜູ້ດູແລລະບົບ — ກະລຸນາເຂົ້າສູ່ລະບົບໃໝ່.'
        : 'Your previous session was revoked by an administrator — please sign in again.';
    }
    if (sessionNotice === 'TOKEN_ROTATED') {
      return isLo
        ? 'ຜູ້ດູແລລະບົບໄດ້ຣີເຊັດ Token ຄວາມປອດໄພສຳລັບບັນຊີຂອງທ່ານ — ກະລຸນາເຂົ້າສູ່ລະບົບໃໝ່.'
        : 'Your security token was rotated by an administrator — please sign in again.';
    }
    return null;
  }, [sessionNotice, isLo]);

  return (
    <div className="min-h-[100dvh] bg-[#F3F6FA] dark:bg-slate-950 flex flex-col">
      {/* Top Institutional Utility Bar */}
      <header className="w-full border-b border-slate-200/80 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 backdrop-blur-sm safe-pt">
        <div className="max-w-7xl mx-auto px-3 sm:px-8 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 text-[#0B2447] dark:text-slate-100">
            <LhseLogo size={32} className="rounded-full bg-white shadow-xs shrink-0" />
            <div className="min-w-0">
              <div className="font-bold text-sm sm:text-base tracking-tight truncate">
                {t('app.name')}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {t('app.orgName')}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <Button variant="outline" size="sm" onClick={onToggleLang}>
              <Globe className="w-4 h-4" />
              <span className="hidden sm:inline">{isLo ? 'ພາສາລາວ' : 'English'}</span>
              <span className="sm:hidden">{isLo ? 'ລາວ' : 'EN'}</span>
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
      </header>

      {/* Main Full-Viewport Split Institutional Container */}
      <main className="flex-1 flex items-start sm:items-center justify-center px-3 sm:px-8 py-4 sm:py-8 lg:py-12 safe-pb">
        <div className="max-w-6xl w-full grid grid-cols-1 lg:grid-cols-12 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-sm">
          {/* Left Panel on Notebook/PC (moves below Sign-In on Smartphone/Tablet for immediate access) */}
          <aside className="order-2 lg:order-1 lg:col-span-5 bg-[#0B2447] text-white p-5 sm:p-8 lg:p-10 flex flex-col justify-between gap-6 sm:gap-8 relative overflow-hidden">
            <div className="space-y-6 relative z-10">
              <div className="flex items-center gap-3.5">
                <div className="p-2 rounded-lg bg-white shrink-0">
                  <LhseLogo size={52} />
                </div>
                <div>
                  <p className="text-xs font-medium text-sky-200/90">
                    {isLo ? 'ປະຕູເຂົ້າລະບົບອົງກອນ LHSE' : 'LHSE Enterprise Access Gateway'}
                  </p>
                  <h2 className="text-lg font-bold tracking-tight text-white leading-snug">
                    {isLo ? 'ລັດວິສາຫະກິດຖືຮຸ້ນລາວ' : 'Lao State Enterprise Holding'}
                  </h2>
                </div>
              </div>

              <div className="space-y-2.5 pt-1">
                <h1 className="text-2xl sm:text-[26px] font-bold tracking-tight leading-snug text-white">
                  {isLo
                    ? 'ການຢືນຢັນຕົວຕົນຄວາມປອດໄພສູງ ເຊື່ອມໂຍງທຸກຂໍ້ມູນລະບົບ'
                    : 'Zero-Trust Identity Linked Across Every Enterprise Module'}
                </h1>
                <p className="text-sm text-slate-300 leading-relaxed">
                  {isLo
                    ? 'ທຸກການເຂົ້າສູ່ລະບົບຖືກກວດສອບສິດຕາມທະບຽນພະນັກງານ, ຜັງອົງກອນ, ກົດຄວາມປອດໄພ Firestore ແລະ ບັນທຶກການກວດສອບແບບ Real-Time.'
                    : 'Every sign-in is verified against the Employee Registry, Organizational Units, RBAC policy matrix, Cloud Firestore rules, and immutable audit trails.'}
                </p>
              </div>

              {/* 3 System-Linked Identity Rails */}
              <div className="border-t border-white/12 pt-5 space-y-4">
                <div className="text-xs font-semibold text-sky-200">
                  {isLo ? 'ຊ່ອງທາງຢືນຢັນຕົວຕົນທີ່ເຊື່ອມໂຍງກັບຖານຂໍ້ມູນ' : 'System-Linked Authentication Rails'}
                </div>

                <div className="space-y-3.5 text-xs">
                  <div className="flex items-start gap-3">
                    <span className="font-mono-tabular text-sky-300 font-semibold pt-0.5">01.</span>
                    <div className="space-y-0.5">
                      <div className="font-semibold text-white">
                        {isLo ? 'ບັນຊີ Google ອົງກອນ (Enterprise SSO)' : 'Google Enterprise SSO'}
                      </div>
                      <p className="text-slate-300 leading-relaxed">
                        {isLo
                          ? 'ຢືນຢັນ Firebase ID Token ຝັ່ງ Server, ກວດສອບ Token Version ແລະ ຜູກສິດ 13 ບົດບາດອັດຕະໂນມັດ.'
                          : 'Server-verified Firebase ID Token, token-version rotation guard, and authoritative 13-role RBAC.'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3 border-t border-white/10 pt-3">
                    <span className="font-mono-tabular text-sky-300 font-semibold pt-0.5">02.</span>
                    <div className="space-y-0.5">
                      <div className="font-semibold text-white">
                        {isLo ? 'ພະນັກງານປະຈຳ (Email & Password)' : 'Regular Staff (Email & Password)'}
                      </div>
                      <p className="text-slate-300 leading-relaxed">
                        {isLo
                          ? 'ອ້າງອີງອີເມວໂດຍກົງຈາກທະບຽນພະນັກງານ ພ້ອມການເຂົ້າລະຫັດ Scrypt ແລະ ລັອກອັດຕະໂນມັດເມື່ອປ້ອນຜິດ.'
                          : 'Referenced directly from the Employee Registry with scrypt credential security and progressive brute-force lockout.'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3 border-t border-white/10 pt-3">
                    <span className="font-mono-tabular text-sky-300 font-semibold pt-0.5">03.</span>
                    <div className="space-y-0.5">
                      <div className="font-semibold text-white">
                        {isLo ? 'ພະນັກງານສັນຍາຈ້າງ (SMS OTP +856)' : 'Contract Staff (Phone SMS OTP)'}
                      </div>
                      <p className="text-slate-300 leading-relaxed">
                        {isLo
                          ? 'ອ້າງອີງສັນຍາຈ້າງ ແລະ ເບີໂທລະສັບໃນທະບຽນພະນັກງານ ຢືນຢັນດ້ວຍລະຫັດ OTP 6 ຫຼັກ ແລະ reCAPTCHA.'
                          : 'Linked to Employment Contracts and normalized +856 registry phone numbers with 6-digit SMS OTP.'}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Linked System Scope Footer inside Left Panel */}
            <div className="border-t border-white/12 pt-5 space-y-2 relative z-10">
              <div className="text-[11px] font-semibold text-sky-200/90">
                {isLo ? 'ຂອບເຂດລະບົບທີ່ເຊື່ອມໂຍງທັງໝົດ' : 'Connected Enterprise Data Domains'}
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                {isLo
                  ? 'ທະບຽນພະນັກງານ · ຜັງອົງກອນ · ລົງເວລາ GPS/QR/Biometric · ລາພັກ & ເງິນເດືອນ · KPI · ຈັດຊື້ & ຊັບສິນ · ພາຫະນະ · ບັນທຶກກວດສອບ & ຕິດຕາມ Session'
                  : 'Employee Registry · Org Hierarchy · GPS/QR/Biometric Time · Leave & Payroll · KPI · Procurement & Assets · Fleet · Immutable Audit & Session Tracking'}
              </p>
              <div className="text-[11px] font-mono-tabular text-slate-400 pt-1">
                {t('app.timezone')} · {t('app.currency')} · Zero-Trust RBAC
              </div>
            </div>
          </aside>

          {/* Right Panel on Notebook/PC (first above-the-fold panel on Smartphone/Tablet) */}
          <section className="order-1 lg:order-2 lg:col-span-7 p-5 sm:p-8 lg:p-10 flex flex-col justify-center">
            <div className="max-w-lg w-full mx-auto space-y-5 sm:space-y-6">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-xl sm:text-2xl font-bold text-[#0B2447] dark:text-white tracking-tight">
                    {resetMode
                      ? isLo
                        ? 'ຂໍຕັ້ງລະຫັດຜ່ານໃໝ່'
                        : 'Reset Staff Password'
                      : t('auth.signInTitle')}
                  </h2>
                  {!resetMode && (
                    <button
                      type="button"
                      onClick={() => void handleCopyLoginTestLink()}
                      className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                      title={isLo ? 'ກັອບປີ້ລິ້ງທົດສອບໜ້າ Login ນີ້' : 'Copy direct Login Test Link'}
                    >
                      {copiedTestLink ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                          <span className="text-emerald-700 dark:text-emerald-300">
                            {isLo ? 'ກັອບປີ້ລິ້ງແລ້ວ' : 'Test Link Copied'}
                          </span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5 text-[#0755AD] dark:text-sky-400" />
                          <span>{isLo ? 'ກັອບປີ້ລິ້ງທົດສອບ Login' : 'Copy Login Test Link'}</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  {resetMode
                    ? isLo
                      ? 'ປ້ອນ Email ພະນັກງານທີ່ລົງທະບຽນໄວ້ເພື່ອຮັບລິ້ງຕັ້ງລະຫັດຜ່ານໃໝ່'
                      : 'Enter your registered employee email to receive a password reset link'
                    : t('auth.signInSubtitle')}
                </p>
              </div>

              {initialLinkState.isTestMode && (
                <div className="p-3 rounded-lg bg-sky-50/90 dark:bg-sky-950/35 border border-sky-200 dark:border-sky-800/80 text-xs text-[#0B2447] dark:text-sky-100 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Link2 className="w-4 h-4 text-[#0755AD] dark:text-sky-400 shrink-0" />
                    <span className="truncate">
                      {isLo
                        ? 'ເປີດຜ່ານລິ້ງທົດສອບເຂົ້າລະບົບ (Login Test Link — ລະບົບຄວາມປອດໄພຈິງ)'
                        : 'Opened via Login Test Link (full live authentication & security checks active)'}
                    </span>
                  </div>
                </div>
              )}

              {/* Session Expiry / Revocation Notice */}
              {sessionBannerText && (
                <div
                  role="status"
                  className="p-3.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-950 dark:text-amber-200 flex items-start gap-2.5"
                >
                  <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <span className="leading-relaxed">{sessionBannerText}</span>
                </div>
              )}

              {/* Unverified Email Gate Action Card */}
              {unverifiedUserEmail && (
                <div className="p-4 rounded-lg bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800 space-y-3">
                  <div className="flex items-start gap-2.5">
                    <ShieldAlert className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                    <div className="space-y-1 text-xs">
                      <div className="font-semibold text-amber-950 dark:text-amber-100">
                        {isLo ? 'ຕ້ອງຢືນຢັນອີເມວກ່ອນເຂົ້າໃຊ້ລະບົບ' : 'Email Verification Required'}
                      </div>
                      <p className="text-amber-900/90 dark:text-amber-200/90 leading-relaxed">
                        {isLo
                          ? `ບັນຊີ ${unverifiedUserEmail} ຍັງບໍ່ທັນໄດ້ຢືນຢັນອີເມວ. ກະລຸນາກົດລິ້ງຢືນຢັນໃນກ່ອງຈົດໝາຍຂອງທ່ານ ຫຼື ສົ່ງອີເມວຢືນຢັນໃໝ່.`
                          : `Account ${unverifiedUserEmail} has not verified its email yet. Confirm the link in your inbox or resend the verification email below.`}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {onResendVerification && (
                      <Button
                        size="sm"
                        variant="primary"
                        disabled={resendBusy}
                        onClick={handleResendVerificationClick}
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${resendBusy ? 'animate-spin' : ''}`} />
                        <span>
                          {resendBusy
                            ? isLo
                              ? 'ກຳລັງສົ່ງ...'
                              : 'Sending...'
                            : isLo
                            ? 'ສົ່ງອີເມວຢືນຢັນໃໝ່'
                            : 'Resend Verification Email'}
                        </span>
                      </Button>
                    )}
                    {onSignOutUnverified && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void onSignOutUnverified()}
                      >
                        {isLo ? 'ປ່ຽນບັນຊີ' : 'Switch Account'}
                      </Button>
                    )}
                  </div>
                </div>
              )}

              {/* Progressive Brute-Force Lockout Countdown Banner */}
              {isLocked && (
                <div
                  role="alert"
                  className="p-4 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 flex items-center justify-between gap-3"
                >
                  <div className="flex items-start gap-2.5 text-xs text-[#B91C1C] dark:text-rose-200">
                    <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                    <div className="space-y-0.5">
                      <div className="font-semibold">
                        {isLo ? 'ລະບົບປ້ອງກັນການເດົາລະຫັດຜ່ານເຮັດວຽກ' : 'Brute-Force Protection Active'}
                      </div>
                      <div>
                        {isLo
                          ? 'ກະລຸນາລໍຖ້າໃຫ້ໝົດເວລາກ່ອນພະຍາຍາມເຂົ້າລະບົບໃໝ່.'
                          : 'Too many failed attempts. Wait until the cooldown completes.'}
                      </div>
                    </div>
                  </div>
                  <div className="font-mono-tabular text-base font-bold text-[#B91C1C] dark:text-rose-200 shrink-0">
                    {formatCountdown(lockoutSeconds)}
                  </div>
                </div>
              )}

              {/* 3-Mode Sign-In Selector (hidden while in password reset mode) */}
              {!resetMode && (
                <div
                  role="tablist"
                  aria-label={isLo ? 'ເລືອກວິທີເຂົ້າສູ່ລະບົບ' : 'Authentication methods'}
                  className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={method === 'google'}
                    onClick={() => {
                      setMethod('google');
                      setLocalError(null);
                      setInfoMsg(null);
                    }}
                    className={`px-2 sm:px-2.5 py-2.5 rounded-md text-xs font-semibold transition-colors cursor-pointer flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[40px] ${
                      method === 'google'
                        ? 'bg-white dark:bg-slate-900 text-[#0755AD] dark:text-sky-300 shadow-xs'
                        : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                    }`}
                  >
                    <LockKeyhole className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">Google SSO</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={method === 'employee_email'}
                    onClick={() => {
                      setMethod('employee_email');
                      setLocalError(null);
                      setInfoMsg(null);
                    }}
                    className={`px-2 sm:px-2.5 py-2.5 rounded-md text-xs font-semibold transition-colors cursor-pointer flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[40px] ${
                      method === 'employee_email'
                        ? 'bg-white dark:bg-slate-900 text-[#0755AD] dark:text-sky-300 shadow-xs'
                        : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                    }`}
                  >
                    <Mail className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{isLo ? 'ພະນັກງານ' : 'Staff Email'}</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={method === 'contract_phone'}
                    onClick={() => {
                      setMethod('contract_phone');
                      setLocalError(null);
                      setInfoMsg(null);
                    }}
                    className={`px-2 sm:px-2.5 py-2.5 rounded-md text-xs font-semibold transition-colors cursor-pointer flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[40px] ${
                      method === 'contract_phone'
                        ? 'bg-white dark:bg-slate-900 text-[#0F766E] dark:text-teal-300 shadow-xs'
                        : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                    }`}
                  >
                    <Smartphone className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{isLo ? 'ສັນຍາຈ້າງ' : 'Contract OTP'}</span>
                  </button>
                </div>
              )}

              {/* Error & Info Messages */}
              {activeError && !isLocked && (
                <div
                  role="alert"
                  className="p-3.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs font-medium text-[#C52828] dark:text-rose-200 flex items-start gap-2"
                >
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div className="space-y-2 flex-1 min-w-0">
                    <div>{activeError}</div>
                    {localErrorIsConfig && method !== 'google' && !resetMode && (
                      <div className="pt-0.5">
                        <button
                          type="button"
                          onClick={() => {
                            setMethod('google');
                            setLocalError(null);
                            setLocalErrorIsConfig(false);
                            setInfoMsg(null);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#0755AD] hover:bg-[#06458F] text-white text-xs font-semibold transition-colors cursor-pointer"
                        >
                          <LockKeyhole className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {isLo
                              ? 'ສະຫຼັບໄປໃຊ້ Google SSO ແທນ'
                              : 'Switch to Google SSO instead'}
                          </span>
                        </button>
                      </div>
                    )}
                    {!localErrorIsConfig &&
                      remainingAttempts !== null &&
                      remainingAttempts > 0 &&
                      remainingAttempts < 5 && (
                        <div className="font-mono-tabular text-[11px] opacity-90">
                          {isLo
                            ? `ເຫຼືອໂອກາດລອງໃໝ່ ${remainingAttempts} ຄັ້ງກ່ອນລະບົບລັອກຊົ່ວຄາວ`
                            : `${remainingAttempts} attempt(s) remaining before temporary lockout`}
                        </div>
                      )}
                  </div>
                </div>
              )}

              {infoMsg && (
                <div
                  role="status"
                  className="p-3.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-900 text-xs font-medium text-[#0D7A56] dark:text-emerald-200 flex items-start gap-2"
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{infoMsg}</span>
                </div>
              )}

              {/* Server-Issued Anti-Bot Verification Challenge (Triggered after 3 failed attempts) */}
              {challenge && !isLocked && !resetMode && (
                <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[#0B2447] dark:text-slate-100">
                    <span>
                      {isLo ? 'ການຢືນຢັນຄວາມປອດໄພເພີ່ມເຕີມ (Anti-Bot)' : 'Security Verification Challenge'}
                    </span>
                    <span className="font-mono-tabular text-[#0755AD] dark:text-sky-300">
                      {challenge.a} + {challenge.b} = ?
                    </span>
                  </div>
                  <Input
                    type="text"
                    inputMode="numeric"
                    value={challengeAnswer}
                    onChange={(e) => setChallengeAnswer(e.target.value.replace(/\D/g, '').slice(0, 3))}
                    placeholder={
                      isLo
                        ? `ປ້ອນຜົນບວກຂອງ ${challenge.a} + ${challenge.b}`
                        : `Enter sum of ${challenge.a} + ${challenge.b}`
                    }
                  />
                </div>
              )}

              {/* Form Body */}
              {resetMode ? (
                <form onSubmit={handlePasswordResetRequest} className="space-y-4">
                  <Input
                    label={isLo ? 'Email ພະນັກງານ' : 'Employee Email'}
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@lhse.la"
                    autoComplete="username"
                  />
                  <div className="flex items-center gap-2.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="lg"
                      onClick={() => {
                        setResetMode(false);
                        setLocalError(null);
                        setInfoMsg(null);
                      }}
                    >
                      <ArrowLeft className="w-4 h-4" />
                      <span>{isLo ? 'ກັບຄືນ' : 'Back'}</span>
                    </Button>
                    <Button type="submit" variant="primary" size="lg" className="flex-1" disabled={loading}>
                      <KeyRound className="w-4 h-4" />
                      <span>
                        {loading
                          ? isLo
                            ? 'ກຳລັງສົ່ງ...'
                            : 'Sending...'
                          : isLo
                          ? 'ສົ່ງລິ້ງຕັ້ງລະຫັດຜ່ານໃໝ່'
                          : 'Send Reset Link'}
                      </span>
                    </Button>
                  </div>
                </form>
              ) : (
                <>
                  {method === 'google' && (
                    <div className="space-y-4">
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        {isLo
                          ? 'ເຂົ້າສູ່ລະບົບຜ່ານບັນຊີ Google ທີ່ຢືນຢັນແລ້ວ ເພື່ອເຊື່ອມໂຍງກັບສິດພະແນກ, ຂໍ້ມູນພະນັກງານ ແລະ ບັນທຶກການກວດສອບຂອງອົງກອນ.'
                          : 'Sign in with your verified Google account to bind your session to your LHSE department scope, employee profile, and audit trail.'}
                      </p>
                      <Button
                        variant="primary"
                        size="lg"
                        className="w-full"
                        disabled={loading || isLocked}
                        onClick={handleGoogleSignIn}
                      >
                        <LockKeyhole className="w-4 h-4" />
                        <span>{loading ? t('auth.signingIn') : t('auth.signInGoogle')}</span>
                      </Button>
                    </div>
                  )}

                  {method === 'employee_email' && (
                    <form onSubmit={handleEmailPasswordSignIn} className="space-y-4">
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        {isLo
                          ? 'ສຳລັບພະນັກງານປະຈຳ: ໃຊ້ Email ທີ່ອ້າງອີງຈາກທະບຽນພະນັກງານ ແລະ ລະຫັດຜ່ານທີ່ກຳນົດໃນລະບົບຄຸ້ມຄອງຜູ້ໃຊ້.'
                          : 'For Regular Staff: Sign in with your Employee Registry Email and assigned Password.'}
                      </p>
                      <Input
                        label={isLo ? 'Username (Email ພະນັກງານ)' : 'Username (Employee Email)'}
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="name@lhse.la"
                        autoComplete="username"
                        disabled={isLocked}
                      />
                      <div className="space-y-1.5">
                        <div className="relative">
                          <Input
                            label={isLo ? 'ລະຫັດຜ່ານ (Password)' : 'Password'}
                            type={showPassword ? 'text' : 'password'}
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            onKeyUp={(e) => setCapsLockOn(e.getModifierState('CapsLock'))}
                            onKeyDown={(e) => setCapsLockOn(e.getModifierState('CapsLock'))}
                            placeholder="••••••••"
                            autoComplete="current-password"
                            disabled={isLocked}
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword((v) => !v)}
                            aria-label={showPassword ? 'Hide password' : 'Show password'}
                            className="absolute right-2.5 top-[34px] text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white cursor-pointer"
                          >
                            {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                          </button>
                        </div>
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          {capsLockOn ? (
                            <span className="text-amber-700 dark:text-amber-300 font-medium">
                              {isLo ? 'ແຈ້ງເຕືອນ: ປຸ່ມ Caps Lock ເປີດຢູ່' : 'Warning: Caps Lock is ON'}
                            </span>
                          ) : (
                            <span className="text-slate-500 dark:text-slate-400">
                              {isLo ? 'ຢ່າງໜ້ອຍ 8 ຕົວອັກສອນ (ຕົວອັກສອນ + ຕົວເລກ)' : 'Min. 8 chars with letters & numbers'}
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setResetMode(true);
                              setLocalError(null);
                              setInfoMsg(null);
                            }}
                            className="text-[#0755AD] dark:text-sky-400 hover:underline font-medium cursor-pointer"
                          >
                            {isLo ? 'ລືມລະຫັດຜ່ານ?' : 'Forgot password?'}
                          </button>
                        </div>
                      </div>
                      <Button
                        type="submit"
                        variant="primary"
                        size="lg"
                        className="w-full"
                        disabled={loading || isLocked}
                      >
                        <Mail className="w-4 h-4" />
                        <span>
                          {loading
                            ? t('auth.signingIn')
                            : isLo
                            ? 'ເຂົ້າສູ່ລະບົບດ້ວຍ Email & Password'
                            : 'Sign In with Email & Password'}
                        </span>
                      </Button>
                    </form>
                  )}

                  {method === 'contract_phone' && (
                    <div className="space-y-4">
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        {isLo
                          ? 'ສຳລັບພະນັກງານສັນຍາຈ້າງ: ຢືນຢັນຕົວຕົນດ້ວຍເບີໂທລະສັບທີ່ອ້າງອີງຈາກທະບຽນພະນັກງານ ແລະ ສັນຍາຈ້າງ.'
                          : 'For Contract Staff: Verify your identity with your Employee Registry phone number.'}
                      </p>
                      {!confirmationResult ? (
                        <form onSubmit={handleSendPhoneOtp} className="space-y-3.5">
                          <Input
                            label={isLo ? 'ເບີໂທລະສັບ (+856 / 020...)' : 'Phone Number (+856 / 020...)'}
                            type="tel"
                            value={phoneInput}
                            onChange={(e) => setPhoneInput(e.target.value)}
                            placeholder="020 5555 1234"
                            autoComplete="tel"
                            disabled={isLocked}
                          />
                          {phoneInput && (
                            <div className="text-[11px] font-mono-tabular text-slate-600 dark:text-slate-400">
                              {isLo ? 'ຮູບແບບສາກົນ E.164:' : 'Normalized E.164:'}{' '}
                              {normalizeLaoPhone(phoneInput)}
                            </div>
                          )}
                          <Button
                            type="submit"
                            variant="primary"
                            size="lg"
                            className="w-full"
                            disabled={loading || isLocked || otpResendCooldown > 0}
                          >
                            <Smartphone className="w-4 h-4" />
                            <span>
                              {loading
                                ? isLo
                                  ? 'ກຳລັງສົ່ງລະຫັດ OTP...'
                                  : 'Sending OTP...'
                                : otpResendCooldown > 0
                                ? isLo
                                  ? `ສົ່ງໃໝ່ໄດ້ໃນ ${otpResendCooldown}s`
                                  : `Resend available in ${otpResendCooldown}s`
                                : isLo
                                ? 'ສົ່ງລະຫັດຢືນຢັນ OTP ທາງ SMS'
                                : 'Send SMS Verification Code'}
                            </span>
                          </Button>
                        </form>
                      ) : (
                        <form onSubmit={handleConfirmPhoneOtp} className="space-y-3.5">
                          <Input
                            label={isLo ? 'ປ້ອນລະຫັດຢືນຢັນ 6 ຫຼັກຈາກ SMS' : 'Enter 6-Digit SMS Code'}
                            inputMode="numeric"
                            autoComplete="one-time-code"
                            value={smsCode}
                            onChange={(e) => setSmsCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                            placeholder="000000"
                            maxLength={6}
                            disabled={isLocked}
                          />
                          <div className="flex items-center gap-2">
                            <Button
                              type="button"
                              variant="outline"
                              size="lg"
                              disabled={loading}
                              onClick={() => {
                                setConfirmationResult(null);
                                setSmsCode('');
                                setInfoMsg(null);
                              }}
                            >
                              {isLo ? 'ປ່ຽນເບີໂທ' : 'Change Phone'}
                            </Button>
                            <Button
                              type="submit"
                              variant="primary"
                              size="lg"
                              className="flex-1"
                              disabled={loading || isLocked}
                            >
                              <ShieldCheck className="w-4 h-4" />
                              <span>
                                {loading
                                  ? t('auth.signingIn')
                                  : isLo
                                  ? 'ຢືນຢັນ ແລະ ເຂົ້າສູ່ລະບົບ'
                                  : 'Verify & Sign In'}
                              </span>
                            </Button>
                          </div>
                        </form>
                      )}
                      <div id="lhse-phone-recaptcha" />
                    </div>
                  )}

                  {/* Session Persistence Scope Control (Defaults to Strict Tab-Only Session) */}
                  <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                    <label className="flex items-start gap-2.5 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={trustedDevice}
                        onChange={(e) => setTrustedDevice(e.target.checked)}
                        className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#0755AD] focus:ring-[#0755AD]"
                      />
                      <span className="text-xs text-slate-700 dark:text-slate-300 leading-snug">
                        <strong className="font-semibold text-slate-900 dark:text-slate-100">
                          {isLo
                            ? 'ຈົດຈຳການເຂົ້າລະບົບໃນອຸປະກອນສ່ວນຕົວນີ້'
                            : 'Keep me signed in on this trusted device'}
                        </strong>
                        <span className="block text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {trustedDevice
                            ? isLo
                              ? 'ຫ້າມເປີດໃຊ້ງານໃນຄອມພິວເຕີສາທາລະນະ ຫຼື ຄອມພິວເຕີທີ່ໃຊ້ຮ່ວມກັນ.'
                              : 'Do not enable on shared office workstations.'
                            : isLo
                            ? 'ຄ່າເລີ່ມຕົ້ນຄວາມປອດໄພສູງ: Session ຈະຖືກລ້າງອັດຕະໂນມັດທັນທີເມື່ອປິດແທັບບຣາວເຊີ.'
                            : 'Highest-security default: session clears automatically when this browser tab closes.'}
                        </span>
                      </span>
                    </label>

                    <div className="flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-400">
                      <ShieldCheck className="w-4 h-4 text-[#0D7A56] dark:text-emerald-400 shrink-0 mt-0.5" />
                      <span className="leading-relaxed">{t('auth.securityNotice')}</span>
                    </div>
                  </div>
                </>
              )}
            </div>
          </section>
        </div>
      </main>

      <footer className="max-w-7xl w-full mx-auto px-4 sm:px-8 pb-6 text-center text-xs text-slate-600 dark:text-slate-400">
        {t('app.orgName')} · {t('app.timezone')} · {t('app.currency')}
      </footer>
    </div>
  );
};
