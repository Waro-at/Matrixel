import React, { useEffect, useMemo, useState } from 'react';
import { Check, Cpu, RotateCcw, SlidersHorizontal } from 'lucide-react';
import { isSameDefaultAi } from '../../constants/defaultAi';
import {
  defaultKiAuswahlSpeicher,
  KI_ORT_AUTO_SENTINEL,
} from '../../core/models/KiAuswahlSpeicher';
import { modelRegistry } from '../../core/models/ModelRegistry';
import { MxModelUnifiedList } from '../../core/models/MxModelUnifiedList';
import { MxInput } from '../../core/ui/MxInput';
import { MxPortalPopover } from '../../core/ui/MxPortalPopover';
import { MxSelect } from '../../core/ui/MxSelect';
import { CONTEXT_WINDOW_OPTIONS } from '../../services/llmClient';
import type {
  AppSettings,
  CloudProvidersHealth,
  Conversation,
  EngineProfile,
} from '../../types/chat';

export interface HeaderModelPickerPopoverProps {
  anchorRef?: React.RefObject<HTMLElement | null>;
  activeConversation: Conversation | null | undefined;
  activeProfile: EngineProfile;
  activeThinkingMode: any;
  baseDefaultProfile: any;
  chatParamSnapshot: any;
  chatParamsHighlightTimerRef: any;
  chatParamsHighlighted: any;
  chatParamsSectionRef: any;
  cloudCategoryFilter: any;
  cloudHealth: CloudProvidersHealth;
  defaultAi: any;
  defaultAiToast: any;
  fetchingGeminiLive: any;
  formatCtxShortLocalized: any;
  formatProfileDisplayName: any;
  geminiConfigured: any;
  geminiLiveError: any;
  handleActivateLiveOrManualGeminiModel: any;
  handleChangeChatNumCtx: any;
  handleChangeChatTemperature: any;
  handleChangeThinkingMode: any;
  handleClearDefaultAi: any;
  handleLoadLiveGeminiModels: any;
  handleResetChatParamsToDefault: any;
  handleSaveCurrentAsModelDefault: any;
  handleSelectEngineProfile: any;
  handleSelectModel: (profileId: string, modelId: string) => void;
  handleSelectNoAiMode: () => void;
  handleSetDefaultAi: (profileId: string, modelId: string) => void;
  isNoAiMode: boolean;
  language: any;
  liveGeminiModels: Array<{
    id: string;
    name: string;
    contextLength?: number;
    description?: string;
  }>;
  localRouteVersion: any;
  locale: any;
  manualGeminiId: any;
  openSettings: (tab?: any) => void;
  profiles: EngineProfile[];
  savedDefaultToast: any;
  setChatParamsHighlighted: any;
  setCloudCategoryFilter: any;
  setLiveGeminiModels: any;
  setManualGeminiId: any;
  setModelPickerOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setShowManualGeminiInput: React.Dispatch<React.SetStateAction<boolean>>;
  settings: AppSettings;
  showManualGeminiInput: any;
  t: any;
}

export function HeaderModelPickerPopover({
  anchorRef,
  activeProfile,
  defaultAi,
  formatCtxShortLocalized,
  handleChangeChatNumCtx,
  handleChangeChatTemperature,
  handleClearDefaultAi,
  handleResetChatParamsToDefault,
  handleSelectModel,
  handleSelectNoAiMode,
  handleSetDefaultAi,
  isNoAiMode,
  openSettings,
  setModelPickerOpen,
  t,
}: HeaderModelPickerPopoverProps) {
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<'all' | 'local' | 'cloud' | 'image'>('all');
  const [paramsOpen, setParamsOpen] = useState(false);
  const [, setTick] = useState(0);
  const fallbackRef = React.useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const unsubReg = modelRegistry.subscribe(() => setTick((n) => n + 1));
    const unsubMem = defaultKiAuswahlSpeicher.subscribe(() => setTick((n) => n + 1));
    return () => {
      unsubReg();
      unsubMem();
    };
  }, []);

  const entries = useMemo(() => {
    if (tab === 'image') {
      return modelRegistry.query({ source: 'all', capability: 'image', search });
    }
    return modelRegistry.query({
      source: tab === 'all' ? 'all' : tab,
      capability: 'all',
      search,
    });
  }, [tab, search, modelRegistry.getVersion()]);

  const gemerktHauptChat = defaultKiAuswahlSpeicher.gibOrtAuswahl('haupt-chat');

  const body = (
    <div className="space-y-2 flex flex-col min-h-0 text-xs">
      <MxInput
        value={search}
        onChange={setSearch}
        withSearchIcon
        clearable
        autoFocus={false}
        placeholder={t('mxModelSelector.searchPlaceholder')}
      />

      <div
        className="grid grid-cols-4 gap-1 p-1 rounded-xl border"
        style={{
          backgroundColor: 'var(--mx-surface-bg, var(--mx-card-bg))',
          borderColor: 'var(--mx-card-border)',
        }}
      >
        {(
          [
            ['all', t('mxModelSelector.tabAll')],
            ['local', t('mxModelSelector.tabLocal')],
            ['cloud', t('mxModelSelector.tabCloud')],
            ['image', t('mxModelSelector.tabImage')],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
              tab === key
                ? 'bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-text)]'
                : 'opacity-75 hover:opacity-100'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <button
        type="button"
        onClick={() => {
          handleSelectNoAiMode();
          setModelPickerOpen(false);
        }}
        className={`w-full px-2.5 py-1.5 rounded-xl border flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
          isNoAiMode
            ? 'border-rose-500/60 bg-rose-500/15 text-rose-700 dark:text-rose-300 font-semibold'
            : 'border-rose-500/30 bg-rose-500/6 hover:bg-rose-500/12 text-rose-600 dark:text-rose-400'
        }`}
      >
        <span className="flex items-center gap-2 min-w-0">
          <span className="truncate">{t('common.noAiBadge')}</span>
        </span>
        {isNoAiMode && <Check className="w-4 h-4 shrink-0" />}
      </button>

      <MxModelUnifiedList
        entries={entries}
        maxHeightStyle="16rem"
        isSelected={(entry) =>
          !isNoAiMode &&
          activeProfile.id === entry.profileId &&
          activeProfile.selectedModel === entry.selectModelId
        }
        isStandard={(entry) => isSameDefaultAi(defaultAi, entry.profileId, entry.selectModelId)}
        onSelect={(entry) => {
          defaultKiAuswahlSpeicher.merkeOrtAuswahl('haupt-chat', entry.key);
          handleSelectModel(entry.profileId, entry.selectModelId);
          setModelPickerOpen(false);
        }}
        onToggleStandard={(entry, istStd) => {
          if (istStd) handleClearDefaultAi();
          else handleSetDefaultAi(entry.profileId, entry.selectModelId);
        }}
        lastUsedKey={
          gemerktHauptChat && gemerktHauptChat !== KI_ORT_AUTO_SENTINEL ? gemerktHauptChat : null
        }
      />

      {!isNoAiMode && (
        <div className="pt-1.5 border-t" style={{ borderColor: 'var(--mx-card-border)' }}>
          <button
            type="button"
            onClick={() => setParamsOpen((v) => !v)}
            className="w-full py-1 px-2 rounded-lg flex items-center justify-between text-[11px] font-medium opacity-80 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/6 cursor-pointer"
          >
            <span className="flex items-center gap-1.5">
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>
                {t('mxModelSelector.chatParamsTitle')} (T {activeProfile.temperature.toFixed(1)})
              </span>
            </span>
            <span>{paramsOpen ? '▴' : '▾'}</span>
          </button>

          {paramsOpen && (
            <div
              className="mt-1.5 px-2 py-2 rounded-xl border space-y-2"
              style={{ borderColor: 'var(--mx-card-border)' }}
            >
              <div className="flex items-center justify-between text-[11px]">
                <span className="opacity-75">{t('mxModelSelector.temperature')}</span>
                <span className="font-mono font-semibold">
                  {activeProfile.temperature.toFixed(1)}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={2}
                step={0.1}
                value={activeProfile.temperature}
                onChange={(e) => handleChangeChatTemperature(parseFloat(e.target.value))}
                className="w-full accent-[var(--lumina-accent)] cursor-pointer"
              />
              {activeProfile.provider === 'ollama' && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] opacity-75">
                    {t('mxModelSelector.contextWindow')}
                  </span>
                  <MxSelect
                    value={String(activeProfile.numCtx)}
                    onChange={(next) => handleChangeChatNumCtx(Number(next))}
                    options={CONTEXT_WINDOW_OPTIONS.map((opt) => ({
                      value: String(opt.value),
                      label: formatCtxShortLocalized
                        ? formatCtxShortLocalized(opt.value)
                        : opt.label,
                    }))}
                    compact
                    width={190}
                    align="right"
                  />
                </div>
              )}
              <button
                type="button"
                onClick={handleResetChatParamsToDefault}
                className="inline-flex items-center gap-1 text-[11px] opacity-75 hover:opacity-100 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>{t('mxModelSelector.resetModelDefaults')}</span>
              </button>
            </div>
          )}
        </div>
      )}

      <div className="pt-1.5 border-t" style={{ borderColor: 'var(--mx-card-border)' }}>
        <button
          type="button"
          onClick={() => {
            setModelPickerOpen(false);
            openSettings('engines');
          }}
          className="w-full py-1.5 px-2 rounded-xl flex items-center gap-2 text-xs font-semibold text-[var(--lumina-accent-text)] hover:bg-black/5 dark:hover:bg-white/6 cursor-pointer"
        >
          <Cpu className="w-4 h-4" />
          <span>{t('mxModelSelector.manageModels')}</span>
        </button>
      </div>
    </div>
  );

  return (
    <MxPortalPopover
      isOpen={true}
      onClose={() => setModelPickerOpen(false)}
      anchorRef={anchorRef ?? fallbackRef}
      width={370}
    >
      {body}
    </MxPortalPopover>
  );
}
