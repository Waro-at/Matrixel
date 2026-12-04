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
              <div data-hebamme="ansicht" data-hebamme-spot="set-beh-view" className="rounded-2xl border border-black/10 dark:border-white/10 bg-[#F8F9FA] dark:bg-[#131314] p-4 space-y-3">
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

              <div data-hebamme-spot="set-beh-warners" className="rounded-2xl border border-black/10 dark:border-white/10 bg-[#F8F9FA] dark:bg-[#131314] p-4 space-y-3">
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
                  className="w-full rounded-2xl bg-[#F8F9FA] dark:bg-[#131314] border border-black/12 dark:border-white/12 p-3 text-sm text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none focus:border-[var(--lumina-accent)]"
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
                  {(() => {
                    const allGroups = buildAllAssistantModelGroups({ profiles, settings, cloudHealth, currentValue: settings.utilityModel });
                    const isAuto = !settings.utilityModel || settings.utilityModel === 'auto';
                    return (
                      <>
                        <div className="flex items-center justify-between gap-2">
                          <label htmlFor="utility-model-select" className="block text-xs font-medium text-[#5F6368] dark:text-[#9AA0A6]">
                            {t('settings.behavior.utilityModelLabel')}
                          </label>
                          <label className="inline-flex items-center gap-1.5 cursor-pointer text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3] select-none">
                            <input
                              type="checkbox"
                              checked={isAuto}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  onUpdateSettings({ lastCustomUtilityModel: (!isAuto && settings.utilityModel) ? settings.utilityModel : settings.lastCustomUtilityModel, utilityModel: 'auto' });
                                } else {
                                  const next = pickFirstAvailableAssistantModel(allGroups, settings.lastCustomUtilityModel);
                                  onUpdateSettings({ utilityModel: next, lastCustomUtilityModel: next });
                                }
                              }}
                              className="h-3.5 w-3.5 rounded accent-[var(--lumina-accent)] cursor-pointer"
                            />
                            <span>Aktive KI verwenden</span>
                          </label>
                        </div>
                        <select
                          id="utility-model-select"
                          disabled={isAuto}
                          value={isAuto ? 'auto' : (settings.utilityModel ?? 'auto')}
                          onChange={(e) => onUpdateSettings({ utilityModel: e.target.value, lastCustomUtilityModel: e.target.value })}
                          className={`w-full min-h-[44px] rounded-xl bg-[#F8F9FA] dark:bg-[#131314] border border-black/12 dark:border-white/12 px-3 text-xs sm:text-sm text-[#1F1F1F] dark:text-[#E3E3E3] transition-opacity ${isAuto ? 'opacity-50 cursor-not-allowed' : ''}`}
                        >
                          {isAuto && <option value="auto">Aktive KI wird automatisch verwendet</option>}
                          {!isAuto && allGroups.length === 0 && <option value="auto">Bitte zuerst unter „Anbieter & Modelle“ Modelle ins Menü aufnehmen</option>}
                          {allGroups.map((grp) => (
                            <optgroup key={grp.groupLabel} label={grp.groupLabel}>
                              {grp.items.map((it) => (<option key={it.value} value={it.value}>{it.label}</option>))}
                            </optgroup>
                          ))}
                        </select>
                      </>
                    );
                  })()}
                  <p className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6]">{t('settings.behavior.utilityModelHint')}</p>
                </div>

                {(() => {
                  const visionGroups = buildAllAssistantModelGroups({
                    profiles, settings, cloudHealth,
                    currentValue: visionTarget.model ? (visionTarget.provider === 'gemini' ? visionTarget.model : `${visionTarget.provider}::${visionTarget.model}`) : undefined,
                  });
                  const currentVisionKey = !visionTarget.provider || !visionTarget.model ? 'auto' : (visionTarget.provider === 'gemini' ? visionTarget.model : `${visionTarget.provider}::${visionTarget.model}`);
                  const isVisionAuto = currentVisionKey === 'auto';
                  const applyVisionKey = (rawVal: string) => {
                    if (!rawVal || rawVal === 'auto') { onUpdateVisionTarget('', ''); return; }
                    if (rawVal.startsWith('ollama::')) onUpdateVisionTarget('ollama', rawVal.slice('ollama::'.length));
                    else if (rawVal.startsWith('lmstudio::')) onUpdateVisionTarget('lmstudio', rawVal.slice('lmstudio::'.length));
                    else onUpdateVisionTarget('gemini', rawVal);
                  };
                  return (
                    <>
                    <div data-hebamme-spot="set-beh-vision" className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <label htmlFor="vision-router-select" className="block text-xs font-medium text-[#5F6368] dark:text-[#9AA0A6]">{t('settings.behavior.visionRouterLabel')}</label>
                        <label className="inline-flex items-center gap-1.5 cursor-pointer text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3] select-none">
                          <input
                            type="checkbox"
                            checked={isVisionAuto}
                            onChange={(e) => {
                              if (e.target.checked) {
                                if (!isVisionAuto) onUpdateSettings({ lastCustomVisionValue: currentVisionKey });
                                applyVisionKey('auto');
                              } else {
                                const next = pickFirstAvailableAssistantModel(visionGroups, settings.lastCustomVisionValue);
                                onUpdateSettings({ lastCustomVisionValue: next });
                                applyVisionKey(next);
                              }
                            }}
                            className="h-3.5 w-3.5 rounded accent-[var(--lumina-accent)] cursor-pointer"
                          />
                          <span>Aktive KI verwenden</span>
                        </label>
                      </div>
                      <select
                        id="vision-router-select"
                        disabled={isVisionAuto}
                        value={isVisionAuto ? 'auto' : currentVisionKey}
                        onChange={(e) => { onUpdateSettings({ lastCustomVisionValue: e.target.value }); applyVisionKey(e.target.value); }}
                        className={`w-full min-h-[44px] rounded-xl bg-[#F8F9FA] dark:bg-[#131314] border border-black/12 dark:border-white/12 px-3 text-xs sm:text-sm text-[#1F1F1F] dark:text-[#E3E3E3] transition-opacity ${isVisionAuto ? 'opacity-50 cursor-not-allowed' : ''}`}
                      >
                        {isVisionAuto && <option value="auto">Aktive KI wird automatisch verwendet</option>}
                        {visionGroups.map((grp) => (
                          <optgroup key={grp.groupLabel} label={grp.groupLabel}>
                            {grp.items.map((it) => (<option key={it.value} value={it.value}>{it.label}</option>))}
                          </optgroup>
                        ))}
                      </select>
                      {(() => {
                        const vWarn = checkVisionTargetWarning(visionTarget, profiles, cloudHealth);
                        return vWarn ? (<div className="rounded-xl bg-rose-500/12 border border-rose-500/30 px-3 py-2 text-xs text-rose-700 dark:text-rose-300 font-medium">{vWarn}</div>) : null;
                      })()}
                      <p className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6]">{t('settings.behavior.visionRouterHint')}</p>
                    </div>

                    {(() => {
                      const searchGroups = buildAllAssistantModelGroups({ profiles, settings, cloudHealth, includeEmbeddingsOnly: true, currentValue: settings.searchGuardModel });
                      const isSearchAuto = !settings.searchGuardModel || settings.searchGuardModel === 'auto';
                      return (
                        <div data-hebamme-spot="set-beh-searchguard" className="space-y-1.5 pt-2">
                          <div className="flex items-center justify-between gap-2">
                            <label htmlFor="search-guard-select" className="block text-xs font-medium text-[#5F6368] dark:text-[#9AA0A6]">🔍 Suchbegriff-Schutz & Lokale Index-KI (Web-Anonymisierung / Embeddings)</label>
                            <label className="inline-flex items-center gap-1.5 cursor-pointer text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3] select-none shrink-0">
                              <input
                                type="checkbox"
                                checked={isSearchAuto}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    onUpdateSettings({ lastCustomSearchGuardModel: (!isSearchAuto && settings.searchGuardModel) ? settings.searchGuardModel : settings.lastCustomSearchGuardModel, searchGuardModel: 'auto' });
                                  } else {
                                    const next = pickFirstAvailableAssistantModel(searchGroups, settings.lastCustomSearchGuardModel);
                                    onUpdateSettings({ searchGuardModel: next, lastCustomSearchGuardModel: next });
                                  }
                                }}
                                className="h-3.5 w-3.5 rounded accent-[var(--lumina-accent)] cursor-pointer"
                              />
                              <span>Aktive KI verwenden</span>
                            </label>
                          </div>
                          <select
                            id="search-guard-select"
                            disabled={isSearchAuto}
                            value={isSearchAuto ? 'auto' : (settings.searchGuardModel ?? 'auto')}
                            onChange={(e) => onUpdateSettings({ searchGuardModel: e.target.value, lastCustomSearchGuardModel: e.target.value })}
                            className={`w-full min-h-[44px] rounded-xl bg-[#F8F9FA] dark:bg-[#131314] border border-black/12 dark:border-white/12 px-3 text-xs sm:text-sm text-[#1F1F1F] dark:text-[#E3E3E3] transition-opacity ${isSearchAuto ? 'opacity-50 cursor-not-allowed' : ''}`}
                          >
                            {isSearchAuto && <option value="auto">Aktive KI wird automatisch verwendet</option>}
                            {searchGroups.map((grp) => (
                              <optgroup key={grp.groupLabel} label={grp.groupLabel}>
                                {grp.items.map((it) => (<option key={it.value} value={it.value}>{it.label}</option>))}
                              </optgroup>
                            ))}
                          </select>
                          <p className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6]">Neutralisiert private Angaben vor Web-Suchen und ordnet lokale Such-/Index-Modelle (wie nomic-embed-text) sauber ein.</p>
                        </div>
                      );
                    })()}

                    {(enabledModules.workbench || hebammeActiveSpot === 'set-beh-wbmaint') && (() => {
                      const maintGroups = buildAllAssistantModelGroups({ profiles, settings, cloudHealth, currentValue: settings.workbenchMaintenanceModel });
                      const currentMaint = settings.workbenchMaintenanceModel ?? 'auto';
                      const isMaintAuto = !currentMaint || currentMaint === 'auto';
                      return (
                        <div data-hebamme-spot="set-beh-wbmaint" className="space-y-1.5 pt-2">
                          <div className="flex items-center justify-between gap-2">
                            <label htmlFor="wb-maint-select" className="block text-xs font-medium text-[#5F6368] dark:text-[#9AA0A6]">🛠️ Werkbank-Wartung & Verdichter-Block-KI (Standard für neue Chats)</label>
                            <label className="inline-flex items-center gap-1.5 cursor-pointer text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3] select-none shrink-0">
                              <input
                                type="checkbox"
                                checked={isMaintAuto}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    saveWorkbenchAgentSettings({ maintenanceModel: 'auto' });
                                    onUpdateSettings({ lastCustomWbMaintModel: (!isMaintAuto && currentMaint) ? currentMaint : settings.lastCustomWbMaintModel, workbenchMaintenanceModel: 'auto' });
                                  } else {
                                    const next = pickFirstAvailableAssistantModel(maintGroups, settings.lastCustomWbMaintModel);
                                    saveWorkbenchAgentSettings({ maintenanceModel: next });
                                    onUpdateSettings({ workbenchMaintenanceModel: next, lastCustomWbMaintModel: next });
                                  }
                                }}
                                className="h-3.5 w-3.5 rounded accent-[var(--lumina-accent)] cursor-pointer"
                              />
                              <span>Aktive KI verwenden</span>
                            </label>
                          </div>
                          <select
                            id="wb-maint-select"
                            disabled={isMaintAuto}
                            value={isMaintAuto ? 'auto' : currentMaint}
                            onChange={(e) => { const val = e.target.value; saveWorkbenchAgentSettings({ maintenanceModel: val }); onUpdateSettings({ workbenchMaintenanceModel: val, lastCustomWbMaintModel: val }); }}
                            className={`w-full min-h-[44px] rounded-xl bg-[#F8F9FA] dark:bg-[#131314] border border-black/12 dark:border-white/12 px-3 text-xs sm:text-sm text-[#1F1F1F] dark:text-[#E3E3E3] transition-opacity ${isMaintAuto ? 'opacity-50 cursor-not-allowed' : ''}`}
                          >
                            {isMaintAuto && <option value="auto">Aktive KI wird automatisch verwendet</option>}
                            {maintGroups.map((grp) => (
                              <optgroup key={grp.groupLabel} label={grp.groupLabel}>
                                {grp.items.map((it) => (<option key={it.value} value={it.value}>{it.label}</option>))}
                              </optgroup>
                            ))}
                          </select>
                          <p className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6]">Standard-Vorgabe für neue Chats. Im Werkbank-⚙️ jedes Chats kannst du jederzeit eine eigene Einstellung für genau diesen Chat wählen.</p>
                        </div>
                      );
                    })()}
                    </>
                  );
                })()}
              </div>

              {activeProfile.provider !== 'gemini' && renderModelDefaultsEditor('behavior-default', false)}

              <div data-hebamme="vorlesen" data-hebamme-spot="set-beh-voice" className="rounded-2xl border border-black/10 dark:border-white/10 bg-[#F8F9FA] dark:bg-[#131314] p-4 space-y-3">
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
