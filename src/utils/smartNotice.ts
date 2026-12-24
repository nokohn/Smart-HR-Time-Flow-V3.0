import type { LanguageCode } from '../types/enterprise';

export type SmartNoticeKind = 'success' | 'error' | 'info' | 'incoming';
export type SmartNoticeSoundStyle =
  | 'SMART_CHIME'
  | 'BELL_LOUD'
  | 'EXECUTIVE_PING'
  | 'DIGITAL_PULSE'
  | 'GENTLE_MARIMBA';
export type SmartNoticeSpeechLang = 'AUTO' | 'lo-LA' | 'th-TH' | 'en-US';

export interface SmartNoticeSettings {
  soundEnabled: boolean;
  volume: number; // 0.0 .. 1.0 (local/general alert volume)
  remoteVolume: number; // 0.0 .. 1.0 (incoming remote colleague activity volume)
  soundStyle: SmartNoticeSoundStyle;
  remoteSoundStyle: SmartNoticeSoundStyle;
  watchRemoteUpdates: boolean;
  showPopup: boolean;
  // Speech synthesis preferences (Web Speech API)
  speechEnabled: boolean;
  speechRemoteOnly: boolean;
  speechVolume: number; // 0.1 .. 1.0
  speechRate: number; // 0.7 .. 1.5
  speechPitch: number; // 0.7 .. 1.4
  speechLang: SmartNoticeSpeechLang;
  speechVoiceURI: string; // '' = auto/system default
}

export interface SmartNoticeItem {
  id: string;
  kind: SmartNoticeKind;
  source: 'LOCAL' | 'REMOTE';
  category: string;
  message: string;
  createdAt: string;
  isRead: boolean;
}

export const SMART_NOTICE_SOUND_STYLE_OPTIONS: ReadonlyArray<{
  id: SmartNoticeSoundStyle;
  labelLo: string;
  labelEn: string;
}> = [
  { id: 'SMART_CHIME', labelLo: 'Smart Chime (ດັງຊັດເຈນ)', labelEn: 'Smart Chime (Crisp Triad)' },
  { id: 'BELL_LOUD', labelLo: 'Bell Loud (ສຽງລະຄັງດັງ)', labelEn: 'Bell Loud (Resonant)' },
  { id: 'EXECUTIVE_PING', labelLo: 'Executive Ping (ສັ້ນກະຊັບ)', labelEn: 'Executive Ping' },
  { id: 'DIGITAL_PULSE', labelLo: 'Digital Pulse (ສັນຍານດິຈິຕອລ)', labelEn: 'Digital Pulse' },
  { id: 'GENTLE_MARIMBA', labelLo: 'Gentle Marimba (ສຽງອ່ອນໂຍນ)', labelEn: 'Gentle Marimba' }
];

const SETTINGS_STORAGE_KEY = 'lhse_smart_notice_settings_v1';
const FEED_STORAGE_KEY = 'lhse_smart_notice_feed_v1';
const MAX_FEED_ITEMS = 60;
const SOUND_COOLDOWN_MS = 380;

export const DEFAULT_SMART_NOTICE_SETTINGS: SmartNoticeSettings = {
  soundEnabled: true,
  volume: 0.9,
  remoteVolume: 1.0,
  soundStyle: 'SMART_CHIME',
  remoteSoundStyle: 'BELL_LOUD',
  watchRemoteUpdates: true,
  showPopup: true,
  speechEnabled: false,
  speechRemoteOnly: true,
  speechVolume: 0.95,
  speechRate: 1.0,
  speechPitch: 1.0,
  speechLang: 'AUTO',
  speechVoiceURI: ''
};

const COLLECTION_ACTIVITY_LABELS: Record<string, { lo: string; en: string; category: string }> = {
  attendance_events: { lo: 'ການລົງເວລາເຮັດວຽກ', en: 'Attendance Check-In', category: 'ATTENDANCE' },
  leave_requests: { lo: 'ຄຳຮ້ອງລາພັກ', en: 'Leave Request', category: 'LEAVE' },
  leave_balances: { lo: 'ຍອດວັນລາຄົງເຫຼືອ', en: 'Leave Balance', category: 'LEAVE' },
  leave_types: { lo: 'ນະໂຍບາຍປະເພດການລາ', en: 'Leave Policy', category: 'LEAVE' },
  payroll_records: { lo: 'ບັນຊີເງິນເດືອນ', en: 'Payroll Record', category: 'PAYROLL' },
  payroll_policies: { lo: 'ນະໂຍບາຍເງິນເດືອນ', en: 'Payroll Policy', category: 'PAYROLL' },
  kpi_evaluations: { lo: 'ການປະເມີນຜົນງານ KPI', en: 'KPI Evaluation', category: 'KPI' },
  kpi_weight_configs: { lo: 'ນ້ຳໜັກຄະແນນ KPI', en: 'KPI Weight Config', category: 'KPI' },
  training_enrollments: { lo: 'ການຝຶກອົບຮົມ', en: 'Training Enrollment', category: 'TRAINING' },
  employee_skills: { lo: 'ທັກສະ ແລະ ໃບຢັ້ງຢືນ', en: 'Employee Skill', category: 'TRAINING' },
  benefit_requests: { lo: 'ຄຳຮ້ອງສະຫວັດດີການ', en: 'Welfare Benefit', category: 'BENEFITS' },
  business_trips: { lo: 'ການເດີນທາງໄປວຽກ', en: 'Business Trip', category: 'TRAVEL' },
  documents: { lo: 'ເອກະສານຂາເຂົ້າ-ຂາອອກ', en: 'Official Document', category: 'DOCUMENTS' },
  purchase_requests: { lo: 'ຄຳຮ້ອງຈັດຊື້', en: 'Purchase Request', category: 'PROCUREMENT' },
  department_budgets: { lo: 'ງົບປະມານພະແນກ', en: 'Department Budget', category: 'BUDGET' },
  suppliers: { lo: 'ຂໍ້ມູນຜູ້ສະໜອງ', en: 'Supplier', category: 'PROCUREMENT' },
  contracts: { lo: 'ສັນຍາການຄ້າ', en: 'Commercial Contract', category: 'CONTRACTS' },
  assets: { lo: 'ຊັບສິນອົງກອນ', en: 'Enterprise Asset', category: 'ASSETS' },
  vehicles: { lo: 'ພາຫະນະອົງກອນ', en: 'Fleet Vehicle', category: 'FLEET' },
  vehicle_bookings: { lo: 'ການຈອງພາຫະນະ', en: 'Vehicle Booking', category: 'FLEET' },
  employees: { lo: 'ທະບຽນພະນັກງານ', en: 'Employee Record', category: 'HRM' },
  employment_contracts: { lo: 'ສັນຍາແຮງງານ', en: 'Employment Contract', category: 'HRM' },
  employee_transfers: { lo: 'ການຍົກຍ້າຍພະນັກງານ', en: 'Employee Transfer', category: 'HRM' },
  employee_appointments: { lo: 'ການແຕ່ງຕັ້ງຕຳແໜ່ງ', en: 'Employee Appointment', category: 'HRM' },
  organizational_units: { lo: 'ໂຄງສ້າງໜ່ວຍງານ', en: 'Organizational Unit', category: 'ORGANIZATION' },
  offices: { lo: 'ສຳນັກງານ LHSE', en: 'LHSE Office', category: 'ORGANIZATION' },
  job_positions: { lo: 'ຕຳແໜ່ງງານ', en: 'Job Position', category: 'ORGANIZATION' },
  reporting_relationships: { lo: 'ສາຍລາຍງານ', en: 'Reporting Line', category: 'ORGANIZATION' },
  geofences: { lo: 'ພິກັດ GPS ສຳນັກງານ', en: 'GPS Geofence', category: 'ATTENDANCE' },
  devices: { lo: 'ອຸປະກອນສະແກນເວລາ', en: 'Biometric Device', category: 'ATTENDANCE' },
  shift_templates: { lo: 'ກະເຮັດວຽກ', en: 'Shift Template', category: 'ATTENDANCE' },
  holidays: { lo: 'ປະຕິທິນວັນພັກ', en: 'Holiday Calendar', category: 'ATTENDANCE' },
  users: { lo: 'ບັນຊີຜູ້ໃຊ້ລະບົບ', en: 'User Account', category: 'ADMIN' },
  system_settings: { lo: 'ການຕັ້ງຄ່າລະບົບ', en: 'System Setting', category: 'ADMIN' },
  import_jobs: { lo: 'ການນຳເຂົ້າຂໍ້ມູນ', en: 'Data Import', category: 'IMPORTS' }
};

export const SILENT_INTERNAL_COLLECTIONS = new Set<string>([
  'audit_logs',
  'integration_events',
  'notifications',
  'device_sync_logs',
  'user_access_logs'
]);

export function formatCollectionActivityMessage(
  collectionName: string,
  operation: 'SAVE' | 'UPDATE',
  lang: LanguageCode
): { category: string; message: string } {
  const meta = COLLECTION_ACTIVITY_LABELS[collectionName] || {
    lo: collectionName,
    en: collectionName,
    category: 'SYSTEM'
  };
  if (lang === 'lo') {
    const verb = operation === 'UPDATE' ? 'ອັບເດດ' : 'ບັນທຶກ';
    return {
      category: meta.category,
      message: `${verb}${meta.lo}ສຳເລັດ`
    };
  }
  const verb = operation === 'UPDATE' ? 'Updated' : 'Saved';
  return {
    category: meta.category,
    message: `${verb} ${meta.en}`
  };
}

function clampRounded(value: unknown, min: number, max: number, fallback: number): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(min, Math.min(max, Math.round(parsed * 100) / 100));
}

export function sanitizeSmartNoticeSettings(
  raw: Partial<SmartNoticeSettings> | null | undefined
): SmartNoticeSettings {
  const validStyles: SmartNoticeSoundStyle[] = [
    'SMART_CHIME',
    'BELL_LOUD',
    'EXECUTIVE_PING',
    'DIGITAL_PULSE',
    'GENTLE_MARIMBA'
  ];
  const validSpeechLangs: SmartNoticeSpeechLang[] = ['AUTO', 'lo-LA', 'th-TH', 'en-US'];

  const soundEnabled =
    typeof raw?.soundEnabled === 'boolean'
      ? raw.soundEnabled
      : DEFAULT_SMART_NOTICE_SETTINGS.soundEnabled;
  const volume = clampRounded(raw?.volume, 0, 1, DEFAULT_SMART_NOTICE_SETTINGS.volume);
  const remoteVolume = clampRounded(
    raw?.remoteVolume,
    0,
    1,
    DEFAULT_SMART_NOTICE_SETTINGS.remoteVolume
  );
  const soundStyle = validStyles.includes(raw?.soundStyle as SmartNoticeSoundStyle)
    ? (raw!.soundStyle as SmartNoticeSoundStyle)
    : DEFAULT_SMART_NOTICE_SETTINGS.soundStyle;
  const remoteSoundStyle = validStyles.includes(raw?.remoteSoundStyle as SmartNoticeSoundStyle)
    ? (raw!.remoteSoundStyle as SmartNoticeSoundStyle)
    : DEFAULT_SMART_NOTICE_SETTINGS.remoteSoundStyle;
  const watchRemoteUpdates =
    typeof raw?.watchRemoteUpdates === 'boolean'
      ? raw.watchRemoteUpdates
      : DEFAULT_SMART_NOTICE_SETTINGS.watchRemoteUpdates;
  const showPopup =
    typeof raw?.showPopup === 'boolean'
      ? raw.showPopup
      : DEFAULT_SMART_NOTICE_SETTINGS.showPopup;

  const speechEnabled =
    typeof raw?.speechEnabled === 'boolean'
      ? raw.speechEnabled
      : DEFAULT_SMART_NOTICE_SETTINGS.speechEnabled;
  const speechRemoteOnly =
    typeof raw?.speechRemoteOnly === 'boolean'
      ? raw.speechRemoteOnly
      : DEFAULT_SMART_NOTICE_SETTINGS.speechRemoteOnly;
  const speechVolume = clampRounded(
    raw?.speechVolume,
    0.1,
    1,
    DEFAULT_SMART_NOTICE_SETTINGS.speechVolume
  );
  const speechRate = clampRounded(
    raw?.speechRate,
    0.7,
    1.5,
    DEFAULT_SMART_NOTICE_SETTINGS.speechRate
  );
  const speechPitch = clampRounded(
    raw?.speechPitch,
    0.7,
    1.4,
    DEFAULT_SMART_NOTICE_SETTINGS.speechPitch
  );
  const speechLang = validSpeechLangs.includes(raw?.speechLang as SmartNoticeSpeechLang)
    ? (raw!.speechLang as SmartNoticeSpeechLang)
    : DEFAULT_SMART_NOTICE_SETTINGS.speechLang;
  const speechVoiceURI =
    typeof raw?.speechVoiceURI === 'string'
      ? raw.speechVoiceURI.slice(0, 200)
      : DEFAULT_SMART_NOTICE_SETTINGS.speechVoiceURI;

  return {
    soundEnabled,
    volume,
    remoteVolume,
    soundStyle,
    remoteSoundStyle,
    watchRemoteUpdates,
    showPopup,
    speechEnabled,
    speechRemoteOnly,
    speechVolume,
    speechRate,
    speechPitch,
    speechLang,
    speechVoiceURI
  };
}

export function loadSmartNoticeSettings(): SmartNoticeSettings {
  if (typeof window === 'undefined') return { ...DEFAULT_SMART_NOTICE_SETTINGS };
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SMART_NOTICE_SETTINGS };
    return sanitizeSmartNoticeSettings(JSON.parse(raw) as Partial<SmartNoticeSettings>);
  } catch {
    return { ...DEFAULT_SMART_NOTICE_SETTINGS };
  }
}

export function saveSmartNoticeSettings(next: SmartNoticeSettings): SmartNoticeSettings {
  const sanitized = sanitizeSmartNoticeSettings(next);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(sanitized));
    } catch {
      // Ignore storage quota errors
    }
  }
  return sanitized;
}

function purgeLegacyFeedStorage(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(FEED_STORAGE_KEY);
  } catch {
    // Ignore storage removal errors
  }
}

function loadInitialFeed(): SmartNoticeItem[] {
  // V3.2.2: Never persist sensitive enterprise activity notices in localStorage;
  // purge any legacy browser storage key and maintain the feed in-memory only.
  purgeLegacyFeedStorage();
  return [];
}

function persistFeed(_items: SmartNoticeItem[]): void {
  purgeLegacyFeedStorage();
}

// --- Web Audio API Synthesizer (Loud, Crisp, Zero-Dependency Smart Notice Chimes) ---

let sharedAudioCtx: AudioContext | null = null;
let lastSoundPlayedAt = 0;
let unlockRegistered = false;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx) {
    try {
      sharedAudioCtx = new AudioCtx();
    } catch {
      return null;
    }
  }
  if (sharedAudioCtx.state === 'suspended') {
    void sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

export function registerSmartNoticeAudioUnlock(): void {
  if (typeof window === 'undefined' || unlockRegistered) return;
  unlockRegistered = true;
  const unlock = () => {
    const ctx = getAudioContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
  };
  window.addEventListener('pointerdown', unlock, { passive: true });
  window.addEventListener('keydown', unlock, { passive: true });
}

interface ToneNote {
  freq: number;
  startOffsetSec: number;
  durationSec: number;
  wave: OscillatorType;
  gainScale: number;
  harmonicFreq?: number;
}

export function getSmartNoticeTonePattern(
  kind: SmartNoticeKind,
  style: SmartNoticeSoundStyle
): ToneNote[] {
  if (kind === 'error') {
    return [
      { freq: 440, startOffsetSec: 0, durationSec: 0.16, wave: 'triangle', gainScale: 0.95, harmonicFreq: 880 },
      { freq: 330, startOffsetSec: 0.14, durationSec: 0.24, wave: 'triangle', gainScale: 1.0, harmonicFreq: 660 }
    ];
  }

  if (style === 'BELL_LOUD') {
    if (kind === 'incoming') {
      return [
        { freq: 1046.5, startOffsetSec: 0, durationSec: 0.24, wave: 'sine', gainScale: 1.0, harmonicFreq: 2093 },
        { freq: 1318.5, startOffsetSec: 0.13, durationSec: 0.26, wave: 'sine', gainScale: 1.0, harmonicFreq: 2637 },
        { freq: 1568.0, startOffsetSec: 0.26, durationSec: 0.42, wave: 'sine', gainScale: 1.0, harmonicFreq: 3136 }
      ];
    }
    return [
      { freq: 1174.7, startOffsetSec: 0, durationSec: 0.24, wave: 'sine', gainScale: 1.0, harmonicFreq: 2349.3 },
      { freq: 1568.0, startOffsetSec: 0.14, durationSec: 0.38, wave: 'sine', gainScale: 1.0, harmonicFreq: 3136 }
    ];
  }

  if (style === 'EXECUTIVE_PING') {
    return [
      { freq: 880, startOffsetSec: 0, durationSec: 0.16, wave: 'sine', gainScale: 0.9, harmonicFreq: 1760 },
      { freq: 1318.5, startOffsetSec: 0.1, durationSec: 0.3, wave: 'sine', gainScale: 0.95, harmonicFreq: 2637 }
    ];
  }

  if (style === 'DIGITAL_PULSE') {
    if (kind === 'incoming') {
      return [
        { freq: 987.77, startOffsetSec: 0, durationSec: 0.1, wave: 'square', gainScale: 0.45 },
        { freq: 1318.51, startOffsetSec: 0.11, durationSec: 0.1, wave: 'square', gainScale: 0.5 },
        { freq: 1567.98, startOffsetSec: 0.22, durationSec: 0.22, wave: 'triangle', gainScale: 0.85, harmonicFreq: 3135.96 }
      ];
    }
    return [
      { freq: 1046.5, startOffsetSec: 0, durationSec: 0.1, wave: 'square', gainScale: 0.45 },
      { freq: 1396.91, startOffsetSec: 0.12, durationSec: 0.18, wave: 'triangle', gainScale: 0.8 }
    ];
  }

  if (style === 'GENTLE_MARIMBA') {
    if (kind === 'incoming') {
      return [
        { freq: 523.25, startOffsetSec: 0, durationSec: 0.22, wave: 'sine', gainScale: 0.85, harmonicFreq: 1046.5 },
        { freq: 659.25, startOffsetSec: 0.12, durationSec: 0.24, wave: 'sine', gainScale: 0.9, harmonicFreq: 1318.5 },
        { freq: 783.99, startOffsetSec: 0.24, durationSec: 0.36, wave: 'sine', gainScale: 0.95, harmonicFreq: 1567.98 }
      ];
    }
    return [
      { freq: 587.33, startOffsetSec: 0, durationSec: 0.2, wave: 'sine', gainScale: 0.85 },
      { freq: 880.0, startOffsetSec: 0.13, durationSec: 0.32, wave: 'sine', gainScale: 0.9 }
    ];
  }

  // Default: SMART_CHIME — bright, unmistakably loud & pleasant enterprise chime
  if (kind === 'incoming') {
    return [
      { freq: 783.99, startOffsetSec: 0, durationSec: 0.18, wave: 'triangle', gainScale: 0.9, harmonicFreq: 1567.98 },
      { freq: 987.77, startOffsetSec: 0.11, durationSec: 0.18, wave: 'triangle', gainScale: 0.95, harmonicFreq: 1975.53 },
      { freq: 1174.66, startOffsetSec: 0.22, durationSec: 0.2, wave: 'sine', gainScale: 1.0, harmonicFreq: 2349.32 },
      { freq: 1567.98, startOffsetSec: 0.33, durationSec: 0.4, wave: 'sine', gainScale: 1.0, harmonicFreq: 3135.96 }
    ];
  }

  if (kind === 'info') {
    return [
      { freq: 880, startOffsetSec: 0, durationSec: 0.15, wave: 'sine', gainScale: 0.85, harmonicFreq: 1760 },
      { freq: 1174.66, startOffsetSec: 0.11, durationSec: 0.26, wave: 'sine', gainScale: 0.95, harmonicFreq: 2349.32 }
    ];
  }

  // success / activity
  return [
    { freq: 1046.5, startOffsetSec: 0, durationSec: 0.15, wave: 'triangle', gainScale: 0.9, harmonicFreq: 2093 },
    { freq: 1318.51, startOffsetSec: 0.1, durationSec: 0.17, wave: 'sine', gainScale: 0.95, harmonicFreq: 2637.02 },
    { freq: 1567.98, startOffsetSec: 0.2, durationSec: 0.34, wave: 'sine', gainScale: 1.0, harmonicFreq: 3135.96 }
  ];
}

export function playSmartNoticeSound(
  kind: SmartNoticeKind = 'success',
  options?: {
    force?: boolean;
    source?: 'LOCAL' | 'REMOTE';
    settingsOverride?: Partial<SmartNoticeSettings>;
  }
): boolean {
  const settings = options?.settingsOverride
    ? sanitizeSmartNoticeSettings({ ...currentSettings, ...options.settingsOverride })
    : currentSettings;

  if (!options?.force && !settings.soundEnabled) {
    return false;
  }

  const isRemote = options?.source === 'REMOTE' || kind === 'incoming';
  const effectiveVolume = isRemote ? settings.remoteVolume : settings.volume;
  const effectiveStyle = isRemote ? settings.remoteSoundStyle : settings.soundStyle;

  if (!options?.force && effectiveVolume <= 0.01) {
    return false;
  }

  const nowMs = Date.now();
  if (!options?.force && nowMs - lastSoundPlayedAt < SOUND_COOLDOWN_MS) {
    return false;
  }
  lastSoundPlayedAt = nowMs;

  const ctx = getAudioContext();
  if (!ctx) return false;

  try {
    const startAt = ctx.currentTime + 0.015;
    const masterGain = ctx.createGain();
    // Keep loudness crisp and clear without clipping via DynamicsCompressor
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-12, startAt);
    compressor.knee.setValueAtTime(12, startAt);
    compressor.ratio.setValueAtTime(6, startAt);
    compressor.attack.setValueAtTime(0.003, startAt);
    compressor.release.setValueAtTime(0.15, startAt);

    // Master peak gain scaled generously (up to ~0.72) for clear audibility in office environments
    const scaledVolume = Math.max(0.05, effectiveVolume);
    const masterLevel = Math.max(0.05, Math.min(0.75, scaledVolume * 0.72));
    masterGain.gain.setValueAtTime(masterLevel, startAt);
    masterGain.connect(compressor);
    compressor.connect(ctx.destination);

    const pattern = getSmartNoticeTonePattern(kind, effectiveStyle);
    for (const note of pattern) {
      const noteStart = startAt + note.startOffsetSec;
      const noteEnd = noteStart + note.durationSec;

      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = note.wave;
      osc.frequency.setValueAtTime(note.freq, noteStart);

      env.gain.setValueAtTime(0.0001, noteStart);
      env.gain.exponentialRampToValueAtTime(Math.max(0.05, note.gainScale), noteStart + 0.012);
      env.gain.exponentialRampToValueAtTime(0.0001, noteEnd);

      osc.connect(env);
      env.connect(masterGain);
      osc.start(noteStart);
      osc.stop(noteEnd + 0.02);

      // Subtle bell overtone for crisp presence on laptop/phone speakers
      if (note.harmonicFreq) {
        const overOsc = ctx.createOscillator();
        const overEnv = ctx.createGain();
        overOsc.type = 'sine';
        overOsc.frequency.setValueAtTime(note.harmonicFreq, noteStart);
        overEnv.gain.setValueAtTime(0.0001, noteStart);
        overEnv.gain.exponentialRampToValueAtTime(note.gainScale * 0.35, noteStart + 0.008);
        overEnv.gain.exponentialRampToValueAtTime(0.0001, noteStart + note.durationSec * 0.7);

        overOsc.connect(overEnv);
        overEnv.connect(masterGain);
        overOsc.start(noteStart);
        overOsc.stop(noteStart + note.durationSec * 0.72);
      }
    }
    return true;
  } catch {
    return false;
  }
}

// --- Web Speech Synthesis Engine (Spoken Announcements for Remote Colleague Activities) ---

export interface SpeechVoiceDescriptor {
  voiceURI: string;
  name: string;
  lang: string;
  default?: boolean;
}

export function isSpeechSynthesisSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.speechSynthesis !== 'undefined' &&
    typeof window.SpeechSynthesisUtterance !== 'undefined'
  );
}

export function getAvailableSpeechVoices(): SpeechSynthesisVoice[] {
  if (!isSpeechSynthesisSupported()) return [];
  try {
    return window.speechSynthesis.getVoices() || [];
  } catch {
    return [];
  }
}

export function inferSpeechLangForText(
  text: string,
  preferred: SmartNoticeSpeechLang
): string {
  if (preferred !== 'AUTO') return preferred;
  if (/[\u0E80-\u0EFF]/.test(text)) return 'lo-LA';
  if (/[\u0E00-\u0E7F]/.test(text)) return 'th-TH';
  return 'en-US';
}

export function resolveSpeechVoice<T extends SpeechVoiceDescriptor>(
  voices: ReadonlyArray<T>,
  settings: Pick<SmartNoticeSettings, 'speechVoiceURI' | 'speechLang'>,
  text: string
): T | null {
  if (!voices.length) return null;

  // 1. Explicit user-chosen voice
  if (settings.speechVoiceURI) {
    const exact = voices.find((v) => v.voiceURI === settings.speechVoiceURI);
    if (exact) return exact;
  }

  // 2. Language-matched voice (exact tag -> prefix -> Thai fallback for Lao if no lo-LA voice installed)
  const targetLang = inferSpeechLangForText(text, settings.speechLang).toLowerCase();
  const targetPrefix = targetLang.split('-')[0];

  const exactLang = voices.find((v) => v.lang.toLowerCase() === targetLang);
  if (exactLang) return exactLang;

  const prefixLang = voices.find((v) => v.lang.toLowerCase().startsWith(`${targetPrefix}-`) || v.lang.toLowerCase() === targetPrefix);
  if (prefixLang) return prefixLang;

  if (targetPrefix === 'lo') {
    const thaiVoice = voices.find((v) => v.lang.toLowerCase().startsWith('th'));
    if (thaiVoice) return thaiVoice;
  }

  // 3. System default or English fallback
  return (
    voices.find((v) => v.default) ||
    voices.find((v) => v.lang.toLowerCase().startsWith('en')) ||
    voices[0]
  );
}

export function shouldSpeakSmartNotice(
  settings: Pick<SmartNoticeSettings, 'speechEnabled' | 'speechRemoteOnly'>,
  source: 'LOCAL' | 'REMOTE',
  kind: SmartNoticeKind
): boolean {
  if (!settings.speechEnabled) return false;
  if (settings.speechRemoteOnly) {
    return source === 'REMOTE' || kind === 'incoming';
  }
  return true;
}

let pendingSpeechTimer: ReturnType<typeof setTimeout> | null = null;

export function stopSmartNoticeSpeech(): void {
  if (pendingSpeechTimer) {
    clearTimeout(pendingSpeechTimer);
    pendingSpeechTimer = null;
  }
  if (!isSpeechSynthesisSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // Ignore browser speech cancel errors
  }
}

export function speakSmartNotice(
  message: string,
  options?: {
    force?: boolean;
    source?: 'LOCAL' | 'REMOTE';
    kind?: SmartNoticeKind;
    delayMs?: number;
    settingsOverride?: Partial<SmartNoticeSettings>;
  }
): boolean {
  const trimmed = (message || '').trim();
  if (!trimmed || !isSpeechSynthesisSupported()) return false;

  const settings = options?.settingsOverride
    ? sanitizeSmartNoticeSettings({ ...currentSettings, ...options.settingsOverride })
    : currentSettings;

  const source = options?.source || 'REMOTE';
  const kind = options?.kind || 'incoming';

  if (!options?.force && !shouldSpeakSmartNotice(settings, source, kind)) {
    return false;
  }

  const runSpeak = () => {
    pendingSpeechTimer = null;
    try {
      const synth = window.speechSynthesis;
      synth.cancel();
      const utterance = new window.SpeechSynthesisUtterance(trimmed);
      utterance.volume = settings.speechVolume;
      utterance.rate = settings.speechRate;
      utterance.pitch = settings.speechPitch;
      utterance.lang = inferSpeechLangForText(trimmed, settings.speechLang);

      const voices = getAvailableSpeechVoices();
      const matchedVoice = resolveSpeechVoice(voices, settings, trimmed);
      if (matchedVoice) {
        utterance.voice = matchedVoice;
        utterance.lang = matchedVoice.lang || utterance.lang;
      }

      synth.speak(utterance);
    } catch {
      // Ignore browser autoplay or speech synthesis runtime errors
    }
  };

  if (pendingSpeechTimer) {
    clearTimeout(pendingSpeechTimer);
    pendingSpeechTimer = null;
  }

  const delayMs = Math.max(0, options?.delayMs ?? 0);
  if (delayMs > 0) {
    pendingSpeechTimer = setTimeout(runSpeak, delayMs);
  } else {
    runSpeak();
  }
  return true;
}

// --- Central Smart Notice Store & Event Bus ---

type Listener = () => void;

let currentSettings: SmartNoticeSettings = loadSmartNoticeSettings();
let currentFeed: SmartNoticeItem[] = loadInitialFeed();
const listeners = new Set<Listener>();
const toastSubscribers = new Set<(item: SmartNoticeItem) => void>();
let pendingWriteFallbackTimer: ReturnType<typeof setTimeout> | null = null;
let lastDirectNoticeAt = 0;

function emitStoreChange(): void {
  listeners.forEach((fn) => fn());
}

export function subscribeSmartNoticeStore(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function subscribeSmartNoticeToasts(handler: (item: SmartNoticeItem) => void): () => void {
  toastSubscribers.add(handler);
  return () => toastSubscribers.delete(handler);
}

export function getSmartNoticeSettingsSnapshot(): SmartNoticeSettings {
  return currentSettings;
}

export function getSmartNoticeFeedSnapshot(): SmartNoticeItem[] {
  return currentFeed;
}

export function updateSmartNoticeSettings(patch: Partial<SmartNoticeSettings>): SmartNoticeSettings {
  currentSettings = saveSmartNoticeSettings({ ...currentSettings, ...patch });
  emitStoreChange();
  return currentSettings;
}

export function resetSmartNoticeSettings(): SmartNoticeSettings {
  stopSmartNoticeSpeech();
  currentSettings = saveSmartNoticeSettings({ ...DEFAULT_SMART_NOTICE_SETTINGS });
  emitStoreChange();
  return currentSettings;
}

export function markSmartNoticeRead(id: string): void {
  let changed = false;
  currentFeed = currentFeed.map((item) => {
    if (item.id === id && !item.isRead) {
      changed = true;
      return { ...item, isRead: true };
    }
    return item;
  });
  if (changed) {
    persistFeed(currentFeed);
    emitStoreChange();
  }
}

export function markAllSmartNoticesRead(): void {
  if (currentFeed.every((item) => item.isRead)) return;
  currentFeed = currentFeed.map((item) => ({ ...item, isRead: true }));
  persistFeed(currentFeed);
  emitStoreChange();
}

const DEFAULT_SMART_NOTICE_DEDUPE_WINDOW_MS = 3_000;
const MAX_SMART_NOTICE_DEDUPE_CACHE = 100;
const recentNoticeTimestamps = new Map<string, number>();

function pruneRecentNoticeCache(nowMs: number, maxWindowMs: number): void {
  for (const [key, seenAt] of recentNoticeTimestamps.entries()) {
    if (nowMs - seenAt >= maxWindowMs) {
      recentNoticeTimestamps.delete(key);
    }
  }
  while (recentNoticeTimestamps.size > MAX_SMART_NOTICE_DEDUPE_CACHE) {
    const oldestKey = recentNoticeTimestamps.keys().next().value;
    if (!oldestKey) break;
    recentNoticeTimestamps.delete(oldestKey);
  }
}

export function resetSmartNoticeDedupeCache(): void {
  recentNoticeTimestamps.clear();
}

export function clearSmartNoticeFeed(): void {
  const hadItems = currentFeed.length > 0;
  currentFeed = [];
  recentNoticeTimestamps.clear();
  purgeLegacyFeedStorage();
  if (hadItems) {
    emitStoreChange();
  }
}

export function dispatchSmartNotice(params: {
  kind: SmartNoticeKind;
  message: string;
  category?: string;
  source?: 'LOCAL' | 'REMOTE';
  showBanner?: boolean;
  playSound?: boolean;
  speakAnnouncement?: boolean;
  dedupeKey?: string;
  dedupeWindowMs?: number;
}): SmartNoticeItem {
  const {
    kind,
    message,
    category = 'ACTIVITY',
    source = 'LOCAL',
    showBanner = true,
    playSound = true,
    speakAnnouncement = true,
    dedupeKey,
    dedupeWindowMs = DEFAULT_SMART_NOTICE_DEDUPE_WINDOW_MS
  } = params;

  const trimmed = message.trim();
  const nowMs = Date.now();
  // Cancel any pending generic Firestore write fallback because an explicit message arrived
  if (pendingWriteFallbackTimer) {
    clearTimeout(pendingWriteFallbackTimer);
    pendingWriteFallbackTimer = null;
  }
  lastDirectNoticeAt = nowMs;

  const item: SmartNoticeItem = {
    id: `sn-${nowMs}-${Math.random().toString(36).slice(2, 6)}`,
    kind,
    source,
    category,
    message: trimmed,
    createdAt: new Date(nowMs).toISOString(),
    isRead: false
  };

  // V3.3 Phase 04 (V33-P04-002): Multi-key bounded deduplication (catches interleaved A -> B -> A bursts)
  const effectiveWindowMs = Math.max(0, dedupeWindowMs);
  const resolvedDedupeKey = (dedupeKey && dedupeKey.trim()) || `${source}:${category}:${kind}:${trimmed}`;
  pruneRecentNoticeCache(nowMs, Math.max(effectiveWindowMs, DEFAULT_SMART_NOTICE_DEDUPE_WINDOW_MS));
  const lastSeenAt = recentNoticeTimestamps.get(resolvedDedupeKey);
  const isDuplicate =
    effectiveWindowMs > 0 &&
    lastSeenAt !== undefined &&
    nowMs - lastSeenAt < effectiveWindowMs;

  if (!isDuplicate) {
    recentNoticeTimestamps.set(resolvedDedupeKey, nowMs);
    currentFeed = [item, ...currentFeed].slice(0, MAX_FEED_ITEMS);
    persistFeed(currentFeed);
    emitStoreChange();
  }

  let soundPlayed = false;
  if (playSound && !isDuplicate) {
    soundPlayed = playSmartNoticeSound(kind, { source });
  }

  if (speakAnnouncement && !isDuplicate && shouldSpeakSmartNotice(currentSettings, source, kind)) {
    speakSmartNotice(trimmed, {
      source,
      kind,
      delayMs: soundPlayed ? 380 : 0
    });
  }

  if (showBanner && currentSettings.showPopup && !isDuplicate) {
    toastSubscribers.forEach((fn) => fn(item));
  }

  return item;
}

/**
 * Fallback activity hook invoked on Firestore writes so even modules that write
 * directly without calling pushToast still produce an audible Smart Notice.
 * If the caller invokes pushToast within 320ms, this fallback is cleanly suppressed.
 */
export function notifyScopedWriteActivity(
  collectionName: string,
  operation: 'SAVE' | 'UPDATE'
): void {
  if (SILENT_INTERNAL_COLLECTIONS.has(collectionName)) return;
  if (Date.now() - lastDirectNoticeAt < 350) return;

  if (pendingWriteFallbackTimer) {
    clearTimeout(pendingWriteFallbackTimer);
  }
  pendingWriteFallbackTimer = setTimeout(() => {
    pendingWriteFallbackTimer = null;
    if (Date.now() - lastDirectNoticeAt < 400) return;
    const activeLang: LanguageCode =
      typeof document !== 'undefined' && document.documentElement.lang === 'en' ? 'en' : 'lo';
    const { category, message } = formatCollectionActivityMessage(collectionName, operation, activeLang);
    dispatchSmartNotice({
      kind: 'success',
      category,
      message,
      source: 'LOCAL',
      showBanner: true,
      playSound: true
    });
  }, 320);
}
