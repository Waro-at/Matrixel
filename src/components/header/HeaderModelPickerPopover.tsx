import React, { useEffect, useMemo, useState } from 'react';
import {
  Ban,
  Brain,
  Check,
  Cpu,
  Eye,
  Image as ImageIcon,
  RotateCcw,
  SlidersHorizontal,
  Star,
} from 'lucide-react';
import type { AppSettings, CloudProvidersHealth, Conversation, EngineProfile } from '../../types/chat';
import { CONTEXT_WINDOW_OPTIONS } from '../../services/llmClient';
import { isSameDefaultAi } from '../../constants/defaultAi';
import { modelRegistry, type MxModelEntry } from '../../core/models/ModelRegistry';
import { MxPortalPopover } from '../../core/ui/MxPortalPopover';
import { MxInput } from '../../core/ui/MxInput';
import { MxSelect } from '../../core/ui/MxSelect';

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
  liveGeminiModels: Array<{ id: string; name: string; contextLength?: number; description?: string }>;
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

function renderTraits(entry: MxModelEntry): React.ReactNode {
  return (
    <span className="inline-flex items-center gap-1 opacity-75 shrink-0">
      {entry.capability === 'image' && (
        <span title="Bild-Generierung" className="p-0.5 rounded bg-black/5 dark:bg-white/8">
          <ImageIcon className="w-3 h-3" />
        </span>
      )}
      {entry.supportsVision && (
        <span title="Bilderkennung (Vision)" className="p-0.5 rounded bg-black/5 dark:bg-white/8">
          <Eye className="w-3 h-3" />
        </span>
      )}
      {entry.supportsThinking && (
        <span title="Tiefes Nachdenken (Reasoning)" className="p-0.5 rounded bg-black/5 dark:bg-white/8">
          <Brain className="w-3 h-3" />
        </span>
      )}
    </span>
  );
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

  useEffect(() => modelRegistry.subscribe(() => setTick((n) => n + 1)), []);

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

  const body = (
    <div className="space-y-2 flex flex-col min-h-0 text-xs">
      {/* 1. Suche mit ✕-Schnell-Leeren */}
      <MxInput
        value={search}
        onChange={setSearch}
        withSearchIcon
        clearable
        autoFocus={false}
        placeholder="Modell oder Anbieter suchen…"
      />

      {/* 2. Schlanke Filter-Reiter */}
      <div
        className="grid grid-cols-4 gap-1 p-1 rounded-xl border"
        style={{
          backgroundColor: 'var(--mx-surface-bg, var(--mx-card-bg))',
          borderColor: 'var(--mx-card-border)',
        }}
      >
        {(
          [
            ['all', 'Alle'],
            ['local', '🏠 Lokal'],
            ['cloud', '☁️ Cloud'],
            ['image', '🎨 Bild'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`py-1 rounded-lg text-[11px] font-semibold transition-colors ${
              tab === key
                ? 'bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-text)]'
                : 'opacity-75 hover:opacity-100'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* 3. Kompakter "🚫 Keine KI"-Schalter */}
      <button
        type="button"
        onClick={() => {
          handleSelectNoAiMode();
          setModelPickerOpen(false);
        }}
        className={`w-full px-2.5 py-1.5 rounded-xl border flex items-center justify-between gap-2 text-left transition-colors ${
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

      {/* 4. Einheitliche Modell-Liste (Goldene Mitte) */}
      <div className="overflow-y-auto max-h-64 space-y-1 pr-0.5">
        {entries.length === 0 ? (
          <div className="px-3 py-5 text-center opacity-70">
            Keine passenden Modelle freigeschaltet.
          </div>
        ) : (
          entries.map((entry) => {
            const isSelected =
              !isNoAiMode &&
              activeProfile.id === entry.profileId &&
              activeProfile.selectedModel === entry.selectModelId;
            const isStd = isSameDefaultAi(defaultAi, entry.profileId, entry.selectModelId);

            return (
              <div
                key={entry.key}
                className={`w-full flex items-center justify-between gap-1 rounded-xl transition-colors ${
                  isSelected
                    ? 'bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-soft-fg)]'
                    : 'hover:bg-black/5 dark:hover:bg-white/6'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    handleSelectModel(entry.profileId, entry.selectModelId);
                    setModelPickerOpen(false);
                  }}
                  className="flex-1 min-w-0 flex items-center justify-between gap-2 px-2.5 py-1.5 text-left"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold truncate">{entry.displayName}</div>
                    <div className="text-[10.5px] opacity-70 truncate">
                      {entry.source === 'local' ? '🏠 ' : '☁️ '}
                      {entry.providerLabel}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {renderTraits(entry)}
                    {isSelected && <Check className="w-4 h-4 shrink-0" />}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (isStd) handleClearDefaultAi();
                    else handleSetDefaultAi(entry.profileId, entry.selectModelId);
                  }}
                  className={`h-8 w-8 mr-1 flex items-center justify-center rounded-lg shrink-0 transition-colors ${
                    isStd ? 'text-amber-500 bg-amber-500/12' : 'opacity-50 hover:opacity-100'
                  }`}
                  title={isStd ? 'Standard-KI aufheben' : 'Als Standard-KI festlegen'}
                >
                  <Star className={`w-3.5 h-3.5 ${isStd ? 'fill-current' : ''}`} />
                </button>
              </div>
            );
          })
        )}
      </div>

      {/* 5. Einklappbares Parameter-Schublädchen (statt Überladung in der Liste!) */}
      {!isNoAiMode && (
        <div className="pt-1.5 border-t" style={{ borderColor: 'var(--mx-card-border)' }}>
          <button
            type="button"
            onClick={() => setParamsOpen((v) => !v)}
            className="w-full py-1 px-2 rounded-lg flex items-center justify-between text-[11px] font-medium opacity-80 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/6"
          >
            <span className="flex items-center gap-1.5">
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Chat-Parameter (T {activeProfile.temperature.toFixed(1)})</span>
            </span>
            <span>{paramsOpen ? '▴' : '▾'}</span>
          </button>

          {paramsOpen && (
            <div className="mt-1.5 px-2 py-2 rounded-xl border space-y-2" style={{ borderColor: 'var(--mx-card-border)' }}>
              <div className="flex items-center justify-between text-[11px]">
                <span className="opacity-75">Temperatur</span>
                <span className="font-mono font-semibold">{activeProfile.temperature.toFixed(1)}</span>
              </div>
              <input
                type="range"
                min={0}
                max={2}
                step={0.1}
                value={activeProfile.temperature}
                onChange={(e) => handleChangeChatTemperature(parseFloat(e.target.value))}
                className="w-full accent-[var(--lumina-accent)]"
              />
              {activeProfile.provider === 'ollama' && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] opacity-75">Kontextfenster</span>
                  <MxSelect
                    value={String(activeProfile.numCtx)}
                    onChange={(next) => handleChangeChatNumCtx(Number(next))}
                    options={CONTEXT_WINDOW_OPTIONS.map((opt) => ({
                      value: String(opt.value),
                      label: formatCtxShortLocalized ? formatCtxShortLocalized(opt.value) : opt.label,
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
                className="inline-flex items-center gap-1 text-[11px] opacity-75 hover:opacity-100"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Auf Modell-Standard zurücksetzen</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* 6. Fuß: Modelle verwalten */}
      <div className="pt-1.5 border-t" style={{ borderColor: 'var(--mx-card-border)' }}>
        <button
          type="button"
          onClick={() => {
            setModelPickerOpen(false);
            openSettings('engines');
          }}
          className="w-full py-1.5 px-2 rounded-xl flex items-center gap-2 text-xs font-semibold text-[var(--lumina-accent-text)] hover:bg-black/5 dark:hover:bg-white/6"
        >
          <Cpu className="w-4 h-4" />
          <span>Anbieter & Modelle verwalten…</span>
        </button>
      </div>
    </div>
  );

  return (
    <MxPortalPopover
      isOpen={true}
      onClose={() => setModelPickerOpen(false)}
      anchorRef={anchorRef ?? fallbackRef}
      width={360}
    >
      {body}
    </MxPortalPopover>
  );
}
