import { MxModelSelector } from '../../core/models/MxModelSelector';
import { SettingsZoomCard } from './SettingsZoomCard';
import React, { useState } from 'react';
import {
  loadComposerWarnerPrefs,
  subscribeComposerWarnerPrefs,
  updateComposerWarnerPrefs,
  type ComposerWarnerPrefs,
} from '../../utils/composerWarners';
import { useTranslation } from '../../i18n/LanguageContext';
import {
  buildAllAssistantModelGroups,
  pickFirstAvailableAssistantModel,
  checkVisionTargetWarning,
} from '../../utils/modelHealth';
import { saveWorkbenchAgentSettings } from '../../modules/workbench/workbenchAgent';
import type { EnabledModulesState } from '../../modules/moduleRegistry';
import type { VisionTargetConfig } from '../../constants/visionRouter';
import type {
  AppSettings,
  CloudProvidersHealth,
  EngineProfile,
  ThinkingMode,
  UiMode,
} from '../../types/chat';

export interface SettingsBehaviorTabProps {
  settings: AppSettings;
  onUpdateSettings: (partial: Partial<AppSettings>) => void;
  profiles: EngineProfile[];
  cloudHealth: CloudProvidersHealth;
  visionTarget: VisionTargetConfig;
  onUpdateVisionTarget: (provider: string, model: string) => void;
  enabledModules: EnabledModulesState;
  activeProfile: EngineProfile;
  renderModelDefaultsEditor: (
    contextKey: 'cloud-inline' | 'local-default' | 'behavior-default',
    isCloudContext: boolean
  ) => React.ReactNode;
}

export const SettingsBehaviorTab: React.FC<SettingsBehaviorTabProps> = ({
  settings,
  onUpdateSettings,
  profiles,
  cloudHealth,
  visionTarget,
  onUpdateVisionTarget,
  enabledModules,
  activeProfile,
  renderModelDefaultsEditor,
}) => {
  const { t } = useTranslation();
  const [hebammeActiveSpot, setHebammeActiveSpot] = React.useState<string | null>(null);
  React.useEffect(() => {
    const onSpot = (ev: Event) => setHebammeActiveSpot((ev as CustomEvent<string | null>).detail ?? null);
    window.addEventListener('matrixel:hebamme-active-spot', onSpot);
    return () => window.removeEventListener('matrixel:hebamme-active-spot', onSpot);
  }, []);
  const [warnerPrefs, setWarnerPrefs] = useState<ComposerWarnerPrefs>(() =>
    loadComposerWarnerPrefs()
  );
  React.useEffect(() => subscribeComposerWarnerPrefs(setWarnerPrefs), []);

  return (
            <div className="space-y-5">
              {/* UI Complexity Switcher: Full vs Simple Mode */}
              <div data-hebamme="ansicht" data-hebamme-spot="set-beh-view" className="rounded-2xl border border-black/10 dark:border-white/10 bg-white/60 dark:bg-white/[0.04] p-4 space-y-3">
                <div>
                  <div className="text-sm font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                    {t('settings.behavior.uiModeTitle')}
                  </div>
                  <p className="text-xs text-[#5F6368] dark:text-[#9AA0A6] mt-0.5 leading-relaxed">
                    {t('settings.behavior.uiModeDesc')}
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {(
                    [
                      {
                        id: 'full' as UiMode,
                        title: t('settings.behavior.fullTitle'),
                        desc: t('settings.behavior.fullDesc'),
                      },
                      {
                        id: 'simple' as UiMode,
                        title: t('settings.behavior.simpleTitle'),
                        desc: t('settings.behavior.simpleDesc'),
                      },
                    ]
                  ).map((opt) => {
                    const currentUiMode: UiMode = settings.uiMode ?? 'full';
                    const isActive = currentUiMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onUpdateSettings({ uiMode: opt.id })}
                        className={`min-h-[54px] flex flex-col items-start justify-center rounded-xl border px-3 py-2 text-left transition-colors ${
                          isActive
                            ? 'border-[var(--lumina-accent)] bg-[var(--lumina-accent-soft)]/45 text-[#1F1F1F] dark:text-[#E3E3E3]'
                            : 'border-black/10 dark:border-white/10 text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/4 dark:hover:bg-white/4'
                        }`}
                      >
                        <span className="text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                          {opt.title}
                        </span>
                        <span className="text-[11px] opacity-80 leading-snug mt-0.5">
                          {opt.desc}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div data-hebamme="zoom" data-hebamme-spot="set-beh-zoom" className="rounded-2xl"><SettingsZoomCard settings={settings} onUpdateSettings={onUpdateSettings} /></div>

              <div data-hebamme-spot="set-beh-warners" className="rounded-2xl border border-black/10 dark:border-white/10 bg-white/60 dark:bg-white/[0.04] p-4 space-y-3">
                <div>
                  <div className="text-sm font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">{t('settings.behavior.warnersTitle')}</div>
                  <p className="text-xs text-[#5F6368] dark:text-[#9AA0A6] mt-0.5 leading-relaxed">{t('settings.behavior.warnersDesc')}</p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {([
                    { key: 'archive' as const, label: t('settings.behavior.warnerArchive') },
                    { key: 'web' as const, label: t('settings.behavior.warnerWeb') },
                    { key: 'workbench' as const, label: t('settings.behavior.warnerWorkbench') },
                    { key: 'thinking' as const, label: t('settings.behavior.warnerThinking') },
                  ]).map((item) => {
                    const enabled = warnerPrefs[item.key];
                    return (
                      <button
                        key={item.key}
                        type="button"
                        role="switch"
                        aria-checked={enabled}
                        onClick={() => setWarnerPrefs(updateComposerWarnerPrefs({ [item.key]: !enabled }))}
                        className={'min-h-[44px] flex items-center justify-between gap-2.5 rounded-xl border px-3 py-2 text-left transition-colors ' + (enabled ? 'border-[var(--lumina-accent)]/50 bg-[var(--lumina-accent-soft)]/35 text-[#1F1F1F] dark:text-[#E3E3E3]' : 'border-black/10 dark:border-white/10 text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/4 dark:hover:bg-white/4')}
                      >
                        <span className="text-xs font-medium truncate">{item.label}</span>
                        <span className={'relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ' + (enabled ? 'bg-[var(--lumina-accent)]' : 'bg-black/20 dark:bg-white/20')}>
                          <span className={'inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-xs transition-transform ' + (enabled ? 'translate-x-4.5' : 'translate-x-0.5')} />
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div data-hebamme-spot="set-beh-prompt" className="space-y-1.5">
                <label
                  htmlFor="system-prompt-input"
                  className="block text-xs font-medium text-[#5F6368] dark:text-[#9AA0A6]"
                >
                  {t('settings.behavior.systemPromptLabel')}
                </label>
                <textarea
                  id="system-prompt-input"
                  rows={4}
                  value={settings.systemPrompt}
                  onChange={(e) => onUpdateSettings({ systemPrompt: e.target.value })}
                  placeholder={t('settings.behavior.systemPromptPlaceholder')}
                  className="w-full rounded-2xl bg-white/60 dark:bg-white/[0.04] border border-black/12 dark:border-white/12 p-3 text-sm text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none focus:border-[var(--lumina-accent)]"
                />
              </div>

              <div className="space-y-4">
                <div data-hebamme-spot="set-beh-thinking" className="space-y-1.5">
                  <span className="block text-xs font-medium text-[#5F6368] dark:text-[#9AA0A6]">
                    {t('settings.behavior.thinkingDefaultLabel')}
                  </span>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {(
                      [
                        { id: 'auto', label: t('settings.behavior.thinkingAuto') },
                        { id: 'off_min', label: t('settings.behavior.thinkingOff') },
                        { id: 'medium', label: t('settings.behavior.thinkingMedium') },
                        { id: 'high', label: t('settings.behavior.thinkingHigh') },
                      ] as Array<{ id: ThinkingMode; label: string }>
                    ).map((opt) => {
                      const activeMode: ThinkingMode = settings.thinkingMode ?? 'auto';
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => onUpdateSettings({ thinkingMode: opt.id })}
                          className={`min-h-[44px] rounded-xl border px-2.5 text-xs font-medium transition-colors ${
                            activeMode === opt.id
                              ? 'border-[var(--lumina-accent)] bg-[var(--lumina-accent-soft)]/50 text-[#1F1F1F] dark:text-[#E3E3E3]'
                              : 'border-black/10 dark:border-white/10 text-[#5F6368] dark:text-[#9AA0A6]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6]">
                    {t('settings.behavior.thinkingHint')}
                  </p>
                </div>

                <div data-hebamme-spot="set-beh-utility" className="space-y-1.5">
                  <label className="block text-xs font-medium opacity-80">
                    {t('settings.behavior.utilityModelLabel')}
                  </label>
                  <MxModelSelector
                    compact={false}
                    fullWidth
                    value={!settings.utilityModel || settings.utilityModel === 'auto' ? 'auto' : settings.utilityModel}
                    autoOptionLabel="Aktive Hauptchat-KI automatisch verwenden"
                    autoOptionValue="auto"
                    onChange={(val) =>
                      onUpdateSettings({
                        utilityModel: val || 'auto',
                        lastCustomUtilityModel: val && val !== 'auto' ? val : settings.lastCustomUtilityModel,
                      })
                    }
                  />
                  <p className="text-[11px] opacity-75">{t('settings.behavior.utilityModelHint')}</p>
                </div>

                <div data-hebamme-spot="set-beh-vision" className="space-y-1.5">
                  <label className="block text-xs font-medium opacity-80">
                    {t('settings.behavior.visionRouterLabel')}
                  </label>
                  <MxModelSelector
                    compact={false}
                    fullWidth
                    value={
                      !visionTarget.provider || !visionTarget.model
                        ? 'auto'
                        : visionTarget.provider === 'gemini'
                        ? visionTarget.model
                        : `${visionTarget.provider}::${visionTarget.model}`
                    }
                    autoOptionLabel="Aktive Hauptchat-KI automatisch verwenden"
                    autoOptionValue="auto"
                    onChange={(rawVal) => {
                      if (!rawVal || rawVal === 'auto') {
                        onUpdateVisionTarget('', '');
                        return;
                      }
                      onUpdateSettings({ lastCustomVisionValue: rawVal });
                      if (rawVal.startsWith('ollama::')) onUpdateVisionTarget('ollama', rawVal.slice('ollama::'.length));
                      else if (rawVal.startsWith('lmstudio::')) onUpdateVisionTarget('lmstudio', rawVal.slice('lmstudio::'.length));
                      else onUpdateVisionTarget('gemini', rawVal);
                    }}
                  />
                  {(() => {
                    const vWarn = checkVisionTargetWarning(visionTarget, profiles, cloudHealth);
                    return vWarn ? (
                      <div className="rounded-xl bg-rose-500/12 border border-rose-500/30 px-3 py-2 text-xs text-rose-700 dark:text-rose-300 font-medium">
                        {vWarn}
                      </div>
                    ) : null;
                  })()}
                  <p className="text-[11px] opacity-75">{t('settings.behavior.visionRouterHint')}</p>
                </div>

                <div data-hebamme-spot="set-beh-searchguard" className="space-y-1.5 pt-1">
                  <label className="block text-xs font-medium opacity-80">
                    🔍 Suchbegriff-Schutz & Lokale Index-KI (Web-Anonymisierung / Embeddings)
                  </label>
                  <MxModelSelector
                    compact={false}
                    fullWidth
                    includeEmbeddings
                    value={!settings.searchGuardModel || settings.searchGuardModel === 'auto' ? 'auto' : settings.searchGuardModel}
                    autoOptionLabel="Aktive Hauptchat-KI automatisch verwenden"
                    autoOptionValue="auto"
                    onChange={(val) =>
                      onUpdateSettings({
                        searchGuardModel: val || 'auto',
                        lastCustomSearchGuardModel: val && val !== 'auto' ? val : settings.lastCustomSearchGuardModel,
                      })
                    }
                  />
                  <p className="text-[11px] opacity-75">
                    Neutralisiert private Angaben vor Web-Suchen und bindet lokale Index-Modelle (🔎 Embedding) sauber ein.
                  </p>
                </div>

                {(enabledModules.workbench || hebammeActiveSpot === 'set-beh-wbmaint') && (
                  <div data-hebamme-spot="set-beh-wbmaint" className="space-y-1.5 pt-1">
                    <label className="block text-xs font-medium opacity-80">
                      🛠️ Werkbank-Wartung & Verdichter-Block-KI (Standard für neue Chats)
                    </label>
                    <MxModelSelector
                      compact={false}
                      fullWidth
                      value={!settings.workbenchMaintenanceModel || settings.workbenchMaintenanceModel === 'auto' ? 'auto' : settings.workbenchMaintenanceModel}
                      autoOptionLabel="Aktive Hauptchat-KI automatisch verwenden"
                      autoOptionValue="auto"
                      onChange={(val) => {
                        const next = val || 'auto';
                        saveWorkbenchAgentSettings({ maintenanceModel: next });
                        onUpdateSettings({
                          workbenchMaintenanceModel: next,
                          lastCustomWbMaintModel: next !== 'auto' ? next : settings.lastCustomWbMaintModel,
                        });
                      }}
                    />
                    <p className="text-[11px] opacity-75">
                      Standard-Vorgabe für neue Chats.
                    </p>
                  </div>
                )}
              </div>

              {activeProfile.provider !== 'gemini' && renderModelDefaultsEditor('behavior-default', false)}

              <div data-hebamme="vorlesen" data-hebamme-spot="set-beh-voice" className="rounded-2xl border border-black/10 dark:border-white/10 bg-white/60 dark:bg-white/[0.04] p-4 space-y-3">
                <label className="flex items-center justify-between gap-4 cursor-pointer">
                  <div>
                    <div className="text-sm font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                      🔊 {t('settings.simple.autoSpeakTitle')}
                    </div>
                    <div className="text-xs text-[#5F6368] dark:text-[#9AA0A6]">
                      {t('settings.behavior.autoSpeakDesc')}
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.autoSpeak}
                    onChange={(e) => onUpdateSettings({ autoSpeak: e.target.checked })}
                    className="h-5 w-5 rounded accent-[var(--lumina-accent)] shrink-0"
                  />
                </label>

                <div className="pt-2.5 border-t border-black/8 dark:border-white/8 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <label className="flex items-center justify-between sm:justify-start gap-3 cursor-pointer flex-1">
                    <div>
                      <div className="text-sm font-medium text-[#1F1F1F] dark:text-[#E3E3E3]">
                        🎧 Gesprochene Audio-Begrüßung (Matrixel-Einführung)
                      </div>
                      <div className="text-xs text-[#5F6368] dark:text-[#9AA0A6]">
                        Stellt Matrixel nach dem Einrichten der ersten KI einmalig freundlich per Stimme vor.
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={settings.audioGreetingEnabled !== false}
                      onChange={(e) => onUpdateSettings({ audioGreetingEnabled: e.target.checked })}
                      className="h-5 w-5 rounded accent-[var(--lumina-accent)] shrink-0 ml-auto"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => window.dispatchEvent(new CustomEvent('matrixel:start-hebamme-intro'))}
                    className="min-h-[38px] rounded-xl border border-[var(--lumina-accent)]/40 bg-[var(--lumina-accent-soft)]/35 hover:bg-[var(--lumina-accent-soft)]/65 px-3 py-1.5 text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] transition-colors shrink-0 cursor-pointer"
                  >
                    🎧 Jetzt vorführen
                  </button>
                </div>
              </div>
            </div>
  );
};
