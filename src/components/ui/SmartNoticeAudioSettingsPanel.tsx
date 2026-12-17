import React from 'react';
import {
  BellRing,
  Play,
  RotateCcw,
  Square,
  Volume2,
  VolumeX,
  MessageSquareText
} from 'lucide-react';
import type { LanguageCode } from '../../types/enterprise';
import {
  SMART_NOTICE_SOUND_STYLE_OPTIONS,
  dispatchSmartNotice,
  getAvailableSpeechVoices,
  isSpeechSynthesisSupported,
  playSmartNoticeSound,
  resetSmartNoticeSettings,
  speakSmartNotice,
  stopSmartNoticeSpeech,
  updateSmartNoticeSettings,
  type SmartNoticeSettings,
  type SmartNoticeSoundStyle,
  type SmartNoticeSpeechLang
} from '../../utils/smartNotice';

export interface SmartNoticeAudioSettingsPanelProps {
  settings: SmartNoticeSettings;
  lang: LanguageCode;
}

export const SmartNoticeAudioSettingsPanel: React.FC<SmartNoticeAudioSettingsPanelProps> = ({
  settings,
  lang
}) => {
  const isLo = lang === 'lo';
  const speechSupported = React.useMemo(() => isSpeechSynthesisSupported(), []);
  const [voices, setVoices] = React.useState<SpeechSynthesisVoice[]>(() =>
    getAvailableSpeechVoices()
  );

  // Sync browser SpeechSynthesis voices (Chrome/Edge load voices asynchronously via voiceschanged)
  React.useEffect(() => {
    if (!speechSupported || typeof window === 'undefined') return;
    const refreshVoices = () => {
      setVoices(getAvailableSpeechVoices());
    };
    refreshVoices();
    const synth = window.speechSynthesis;
    if (typeof synth.addEventListener === 'function') {
      synth.addEventListener('voiceschanged', refreshVoices);
      return () => synth.removeEventListener('voiceschanged', refreshVoices);
    }
    const prevHandler = synth.onvoiceschanged;
    synth.onvoiceschanged = refreshVoices;
    return () => {
      synth.onvoiceschanged = prevHandler;
    };
  }, [speechSupported]);

  // Prioritize Lao, Thai, and English voices first in the dropdown for quick LHSE selection
  const sortedVoices = React.useMemo(() => {
    const rank = (v: SpeechSynthesisVoice): number => {
      const l = (v.lang || '').toLowerCase();
      if (l.startsWith('lo')) return 0;
      if (l.startsWith('th')) return 1;
      if (l.startsWith('en')) return 2;
      return 3;
    };
    return [...voices].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
  }, [voices]);

  const sampleRemoteMessage = isLo
    ? 'ການເຄື່ອນໄຫວໃໝ່ຈາກເພື່ອນຮ່ວມງານ: ສົມຊາຍ ໄດ້ລົງເວລາ GPS ທີ່ສຳນັກງານຫົງສາ LHSE'
    : 'Incoming colleague activity: Somchai checked in via GPS at LHSE Hongsa Office';

  const handleTestRemoteAlert = () => {
    playSmartNoticeSound('incoming', { force: true, source: 'REMOTE' });
    dispatchSmartNotice({
      kind: 'incoming',
      category: 'ATTENDANCE',
      message: sampleRemoteMessage,
      source: 'REMOTE',
      showBanner: true,
      playSound: false,
      speakAnnouncement: false
    });
    if (settings.speechEnabled) {
      speakSmartNotice(sampleRemoteMessage, {
        force: true,
        source: 'REMOTE',
        kind: 'incoming',
        delayMs: 380
      });
    }
  };

  const handlePreviewVoice = () => {
    speakSmartNotice(sampleRemoteMessage, {
      force: true,
      source: 'REMOTE',
      kind: 'incoming',
      delayMs: 0
    });
  };

  return (
    <div className="space-y-5 text-xs">
      {/* Section 1: Master Controls & Live Test */}
      <section className="space-y-3 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              const nextEnabled = !settings.soundEnabled;
              updateSmartNoticeSettings({ soundEnabled: nextEnabled });
              if (nextEnabled) {
                playSmartNoticeSound('incoming', { force: true, source: 'REMOTE' });
              }
            }}
            className={`h-8 px-3 inline-flex items-center gap-1.5 rounded-md border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              settings.soundEnabled
                ? 'bg-[#0755AD] text-white border-[#0755AD]'
                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-600'
            }`}
          >
            {settings.soundEnabled ? (
              <Volume2 className="w-3.5 h-3.5" />
            ) : (
              <VolumeX className="w-3.5 h-3.5" />
            )}
            <span>
              {isLo
                ? settings.soundEnabled
                  ? 'ສຽງແຈ້ງເຕືອນ: ເປີດ'
                  : 'ສຽງແຈ້ງເຕືອນ: ປິດ'
                : settings.soundEnabled
                  ? 'Audio Alerts: On'
                  : 'Audio Alerts: Muted'}
            </span>
          </button>

          <button
            type="button"
            onClick={handleTestRemoteAlert}
            className="h-8 px-3 inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <BellRing className="w-3.5 h-3.5 text-[#0755AD] dark:text-sky-400" />
            <span>{isLo ? 'ທົດສອບແຈ້ງເຕືອນເພື່ອນຮ່ວມງານ' : 'Test Colleague Alert'}</span>
          </button>
        </div>

        <div className="space-y-2 pt-1">
          <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={settings.showPopup}
              onChange={(e) => updateSmartNoticeSettings({ showPopup: e.target.checked })}
              className="rounded border-slate-300 text-[#0755AD] focus:ring-[#0755AD]"
            />
            <span>
              {isLo
                ? 'ສະແດງ Pop-Up ຕົວໜັງສືແຈ້ງເຕືອນກິດຈະກຳທີ່ດຳເນີນການ'
                : 'Show floating Smart Notice activity pop-up banner'}
            </span>
          </label>

          <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={settings.watchRemoteUpdates}
              onChange={(e) => updateSmartNoticeSettings({ watchRemoteUpdates: e.target.checked })}
              className="rounded border-slate-300 text-[#0755AD] focus:ring-[#0755AD]"
            />
            <span>
              {isLo
                ? 'ແຈ້ງເຕືອນອັດຕະໂນມັດ ເມື່ອມີການເຄື່ອນໄຫວໃໝ່ຈາກເພື່ອນຮ່ວມງານ'
                : 'Alert automatically on incoming real-time colleague activities'}
            </span>
          </label>
        </div>
      </section>

      {/* Section 2: Alert Tones & Volume Levels (Local vs. Incoming Remote Colleagues) */}
      <section className="space-y-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h4 className="text-xs font-bold text-[#0B2447] dark:text-white">
            {isLo ? 'ໂທນສຽງ & ລະດັບຄວາມດັງ' : 'Alert Tones & Volume Levels'}
          </h4>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            {isLo
              ? 'ແຍກສຽງ ແລະ ຄວາມດັງລະຫວ່າງກິດຈະກຳຂອງທ່ານ ກັບ ການເຄື່ອນໄຫວຈາກເພື່ອນຮ່ວມງານ'
              : 'Configure separate tones and volumes for your actions vs. incoming colleague updates'}
          </p>
        </div>

        {/* Incoming Remote Colleague Tone & Volume */}
        <div className="space-y-2.5">
          <div className="text-[11px] font-semibold text-[#0755AD] dark:text-sky-400">
            {isLo ? 'ກິດຈະກຳຈາກເພື່ອນຮ່ວມງານ (Remote Incoming)' : 'Incoming Colleague Activities (Remote)'}
          </div>

          <div className="flex items-center gap-2">
            <select
              aria-label={isLo ? 'ໂທນສຽງກິດຈະກຳເພື່ອນຮ່ວມງານ' : 'Remote colleague alert tone'}
              value={settings.remoteSoundStyle}
              onChange={(e) => {
                const nextStyle = e.target.value as SmartNoticeSoundStyle;
                updateSmartNoticeSettings({ remoteSoundStyle: nextStyle });
                playSmartNoticeSound('incoming', {
                  force: true,
                  source: 'REMOTE',
                  settingsOverride: { remoteSoundStyle: nextStyle }
                });
              }}
              className="flex-1 h-8 px-2 text-xs rounded-md bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-slate-900 dark:text-slate-100"
            >
              {SMART_NOTICE_SOUND_STYLE_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {isLo ? opt.labelLo : opt.labelEn}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => playSmartNoticeSound('incoming', { force: true, source: 'REMOTE' })}
              className="h-8 px-2.5 inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-medium whitespace-nowrap shrink-0 cursor-pointer"
              title={isLo ? 'ຟັງຕົວຢ່າງສຽງ' : 'Preview tone'}
            >
              <Play className="w-3 h-3" />
              <span>{isLo ? 'ຟັງ' : 'Play'}</span>
            </button>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-slate-700 dark:text-slate-300">
              <span>{isLo ? 'ຄວາມດັງສຽງເພື່ອນຮ່ວມງານ' : 'Remote Alert Volume'}</span>
              <span className="font-mono-tabular font-semibold">
                {Math.round(settings.remoteVolume * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={Math.round(settings.remoteVolume * 100)}
              onChange={(e) =>
                updateSmartNoticeSettings({ remoteVolume: Number(e.target.value) / 100 })
              }
              aria-label={isLo ? 'ຄວາມດັງສຽງເພື່ອນຮ່ວມງານ' : 'Remote colleague alert volume'}
              className="w-full accent-[#0755AD] cursor-pointer"
            />
          </div>
        </div>

        {/* Local Activity Tone & Volume */}
        <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800/80">
          <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            {isLo ? 'ກິດຈະກຳທົ່ວໄປຂອງທ່ານ (Local Actions)' : 'Your Local Actions & Confirmations'}
          </div>

          <div className="flex items-center gap-2">
            <select
              aria-label={isLo ? 'ໂທນສຽງທົ່ວໄປ' : 'Local alert tone'}
              value={settings.soundStyle}
              onChange={(e) => {
                const nextStyle = e.target.value as SmartNoticeSoundStyle;
                updateSmartNoticeSettings({ soundStyle: nextStyle });
                playSmartNoticeSound('success', {
                  force: true,
                  source: 'LOCAL',
                  settingsOverride: { soundStyle: nextStyle }
                });
              }}
              className="flex-1 h-8 px-2 text-xs rounded-md bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-slate-900 dark:text-slate-100"
            >
              {SMART_NOTICE_SOUND_STYLE_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {isLo ? opt.labelLo : opt.labelEn}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => playSmartNoticeSound('success', { force: true, source: 'LOCAL' })}
              className="h-8 px-2.5 inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-medium whitespace-nowrap shrink-0 cursor-pointer"
              title={isLo ? 'ຟັງຕົວຢ່າງສຽງ' : 'Preview tone'}
            >
              <Play className="w-3 h-3" />
              <span>{isLo ? 'ຟັງ' : 'Play'}</span>
            </button>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-slate-700 dark:text-slate-300">
              <span>{isLo ? 'ຄວາມດັງສຽງທົ່ວໄປ' : 'General Alert Volume'}</span>
              <span className="font-mono-tabular font-semibold">
                {Math.round(settings.volume * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={Math.round(settings.volume * 100)}
              onChange={(e) => updateSmartNoticeSettings({ volume: Number(e.target.value) / 100 })}
              aria-label={isLo ? 'ຄວາມດັງສຽງທົ່ວໄປ' : 'General alert volume'}
              className="w-full accent-[#0755AD] cursor-pointer"
            />
          </div>
        </div>
      </section>

      {/* Section 3: Speech Synthesis (Voice Announcements) */}
      <section className="space-y-3 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h4 className="text-xs font-bold text-[#0B2447] dark:text-white flex items-center gap-1.5">
              <MessageSquareText className="w-3.5 h-3.5 text-[#15966B] dark:text-emerald-400" />
              <span>{isLo ? 'ສຽງອ່ານອັດຕະໂນມັດ (Speech Synthesis)' : 'Speech Synthesis Announcements'}</span>
            </h4>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              {isLo
                ? 'ອ່ານຂໍ້ຄວາມການເຄື່ອນໄຫວຂອງເພື່ອນຮ່ວມງານອອກສຽງອັດຕະໂນມັດ'
                : 'Read incoming remote colleague activity notices aloud using browser speech synthesis'}
            </p>
          </div>
        </div>

        {!speechSupported ? (
          <p className="text-[11px] text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 rounded-md px-3 py-2">
            {isLo
              ? 'ບຣາວເຊີນີ້ບໍ່ຮອງຮັບ Web Speech Synthesis API — ທ່ານຍັງສາມາດໃຊ້ໂທນສຽງແຈ້ງເຕືອນ ແລະ Pop-Up ໄດ້ຕາມປົກກະຕິ.'
              : 'Web Speech Synthesis is not available in this browser — alert chimes and pop-ups remain active.'}
          </p>
        ) : (
          <div className="space-y-3">
            <div className="space-y-1.5">
              <label className="flex items-center gap-2 text-slate-800 dark:text-slate-200 font-medium cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={settings.speechEnabled}
                  onChange={(e) => {
                    const enabled = e.target.checked;
                    updateSmartNoticeSettings({ speechEnabled: enabled });
                    if (!enabled) stopSmartNoticeSpeech();
                  }}
                  className="rounded border-slate-300 text-[#15966B] focus:ring-[#15966B]"
                />
                <span>
                  {isLo ? 'ເປີດສຽງອ່ານຂໍ້ຄວາມແຈ້ງເຕືອນ' : 'Enable spoken voice announcements'}
                </span>
              </label>

              <label
                className={`flex items-center gap-2 cursor-pointer select-none pl-5 ${
                  settings.speechEnabled
                    ? 'text-slate-700 dark:text-slate-300'
                    : 'text-slate-400 dark:text-slate-500'
                }`}
              >
                <input
                  type="checkbox"
                  disabled={!settings.speechEnabled}
                  checked={settings.speechRemoteOnly}
                  onChange={(e) =>
                    updateSmartNoticeSettings({ speechRemoteOnly: e.target.checked })
                  }
                  className="rounded border-slate-300 text-[#15966B] focus:ring-[#15966B]"
                />
                <span>
                  {isLo
                    ? 'ອ່ານສະເພາະການເຄື່ອນໄຫວຈາກເພື່ອນຮ່ວມງານ (Remote Only)'
                    : 'Speak incoming remote colleague activities only'}
                </span>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="block font-medium text-slate-700 dark:text-slate-300">
                  {isLo ? 'ພາສາສຽງອ່ານ' : 'Speech Language'}
                </label>
                <select
                  value={settings.speechLang}
                  disabled={!settings.speechEnabled}
                  onChange={(e) =>
                    updateSmartNoticeSettings({
                      speechLang: e.target.value as SmartNoticeSpeechLang,
                      speechVoiceURI: ''
                    })
                  }
                  className="w-full h-8 px-2 text-xs rounded-md bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-slate-900 dark:text-slate-100 disabled:opacity-50"
                >
                  <option value="AUTO">{isLo ? 'ອັດຕະໂນມັດ (Auto Detect)' : 'Auto Detect'}</option>
                  <option value="lo-LA">{isLo ? 'ພາສາລາວ (lo-LA)' : 'Lao (lo-LA)'}</option>
                  <option value="th-TH">{isLo ? 'ພາສາໄທ (th-TH)' : 'Thai (th-TH)'}</option>
                  <option value="en-US">{isLo ? 'ພາສາອັງກິດ (en-US)' : 'English (en-US)'}</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="block font-medium text-slate-700 dark:text-slate-300">
                  {isLo ? 'ສຽງຜູ້ອ່ານ (Voice)' : 'Voice Profile'}
                </label>
                <select
                  value={settings.speechVoiceURI}
                  disabled={!settings.speechEnabled}
                  onChange={(e) => updateSmartNoticeSettings({ speechVoiceURI: e.target.value })}
                  className="w-full h-8 px-2 text-xs rounded-md bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-slate-900 dark:text-slate-100 disabled:opacity-50"
                >
                  <option value="">
                    {isLo ? 'ຄ່າເລີ່ມຕົ້ນອັດຕະໂນມັດ (Best Match)' : 'Automatic (Best Match)'}
                  </option>
                  {sortedVoices.map((v) => (
                    <option key={v.voiceURI} value={v.voiceURI}>
                      {v.name} ({v.lang})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Speech Volume, Rate, Pitch sliders */}
            <div className="space-y-2.5 pt-1">
              <div className="space-y-1">
                <div className="flex items-center justify-between text-slate-700 dark:text-slate-300">
                  <span>{isLo ? 'ຄວາມດັງສຽງອ່ານ' : 'Speech Volume'}</span>
                  <span className="font-mono-tabular font-semibold">
                    {Math.round(settings.speechVolume * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={100}
                  step={5}
                  disabled={!settings.speechEnabled}
                  value={Math.round(settings.speechVolume * 100)}
                  onChange={(e) =>
                    updateSmartNoticeSettings({ speechVolume: Number(e.target.value) / 100 })
                  }
                  className="w-full accent-[#15966B] cursor-pointer disabled:opacity-50"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-slate-700 dark:text-slate-300">
                    <span>{isLo ? 'ຄວາມໄວການອ່ານ' : 'Speech Rate'}</span>
                    <span className="font-mono-tabular font-semibold">
                      {settings.speechRate.toFixed(2)}x
                    </span>
                  </div>
                  <input
                    type="range"
                    min={70}
                    max={150}
                    step={5}
                    disabled={!settings.speechEnabled}
                    value={Math.round(settings.speechRate * 100)}
                    onChange={(e) =>
                      updateSmartNoticeSettings({ speechRate: Number(e.target.value) / 100 })
                    }
                    className="w-full accent-[#15966B] cursor-pointer disabled:opacity-50"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-slate-700 dark:text-slate-300">
                    <span>{isLo ? 'ລະດັບໂທນສຽງ' : 'Voice Pitch'}</span>
                    <span className="font-mono-tabular font-semibold">
                      {settings.speechPitch.toFixed(2)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={70}
                    max={140}
                    step={5}
                    disabled={!settings.speechEnabled}
                    value={Math.round(settings.speechPitch * 100)}
                    onChange={(e) =>
                      updateSmartNoticeSettings({ speechPitch: Number(e.target.value) / 100 })
                    }
                    className="w-full accent-[#15966B] cursor-pointer disabled:opacity-50"
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={handlePreviewVoice}
                className="h-8 px-3 inline-flex items-center gap-1.5 rounded-md border border-[#15966B] bg-[#15966B] text-white hover:opacity-95 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Play className="w-3 h-3" />
                <span>{isLo ? 'ທົດສອບສຽງອ່ານ' : 'Preview Voice'}</span>
              </button>
              <button
                type="button"
                onClick={() => stopSmartNoticeSpeech()}
                className="h-8 px-3 inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Square className="w-3 h-3" />
                <span>{isLo ? 'ຢຸດສຽງ' : 'Stop'}</span>
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Footer: Reset Defaults */}
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] text-slate-500 dark:text-slate-400">
          {isLo ? 'ການຕັ້ງຄ່າຖືກບັນທຶກອັດຕະໂນມັດ' : 'Preferences saved automatically'}
        </span>
        <button
          type="button"
          onClick={() => resetSmartNoticeSettings()}
          className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>{isLo ? 'ຄືນຄ່າເລີ່ມຕົ້ນ' : 'Reset Defaults'}</span>
        </button>
      </div>
    </div>
  );
};
