import React from 'react';
import { MxModelSelector } from '../../core/models/MxModelSelector';
import { useTranslation } from '../../i18n/LanguageContext';
import { checkVisionTargetWarning } from '../../utils/modelHealth';
import { saveWorkbenchAgentSettings } from '../../modules/workbench/workbenchAgent';
import type { EnabledModulesState } from '../../modules/moduleRegistry';
import type { VisionTargetConfig } from '../../constants/visionRouter';
import type {
  AppSettings,
  CloudProvidersHealth,
  EngineProfile,
  ThinkingMode,
} from '../../types/chat';

export interface SettingsAiRoleAssignmentsCardProps {
  settings: AppSettings;
  onUpdateSettings: (partial: Partial<AppSettings>) => void;
  profiles: EngineProfile[];
  cloudHealth: CloudProvidersHealth;
  visionTarget: VisionTargetConfig;
  onUpdateVisionTarget: (provider: string, model: string) => void;
  enabledModules: EnabledModulesState;
  activeProfile: EngineProfile;
  renderModelDefaultsEditor: (inputIdPrefix: string, attachRef: boolean) => React.ReactNode;
}

export const SettingsAiRoleAssignmentsCard: React.FC<SettingsAiRoleAssignmentsCardProps> = ({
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
    const onSpot = (ev: Event) =>
      setHebammeActiveSpot((ev as CustomEvent<string | null>).detail ?? null);
    window.addEventListener('matrixel:hebamme-active-spot', onSpot);
    return () => window.removeEventListener('matrixel:hebamme-active-spot', onSpot);
  }, []);

  return (
    <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white/60 dark:bg-white/[0.04] p-4 sm:p-5 space-y-5">
      <div>
        <div className="text-sm font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
          🧠 KI-Rollen, Denktiefe (Thinking) & Spezial-KIs
        </div>
        <p className="text-xs text-[#5F6368] dark:text-[#9AA0A6] mt-0.5">
          Lege fest, wie tief deine Haupt-KI nachdenkt und welche Modelle Hintergrund-, Bild-, Index- und Werkbank-Aufgaben übernehmen.
        </p>
      </div>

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

      <div data-hebamme-spot="set-beh-prompt" className="space-y-1.5">
        <label
          htmlFor="system-prompt-input"
          className="block text-xs font-medium text-[#5F6368] dark:text-[#9AA0A6]"
        >
          {t('settings.behavior.systemPromptLabel')}
        </label>
        <textarea
          id="system-prompt-input"
          rows={3}
          value={settings.systemPrompt}
          onChange={(e) => onUpdateSettings({ systemPrompt: e.target.value })}
          placeholder={t('settings.behavior.systemPromptPlaceholder')}
          className="w-full rounded-2xl bg-white/60 dark:bg-white/[0.04] border border-black/12 dark:border-white/12 p-3 text-sm text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none focus:border-[var(--lumina-accent)]"
        />
      </div>

      <div className="space-y-4 pt-1 border-t border-black/8 dark:border-white/8">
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
            <p className="text-[11px] opacity-75">Standard-Vorgabe für neue Chats.</p>
          </div>
        )}
      </div>

      {activeProfile.provider !== 'gemini' && renderModelDefaultsEditor('behavior-default', false)}
    </div>
  );
};
