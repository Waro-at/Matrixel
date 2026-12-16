import React from 'react';
import { Check, Cloud, RotateCcw } from 'lucide-react';
import { useTranslation } from '../../i18n/LanguageContext';
import { type AppSettings, type ThinkingMode } from '../../types/chat';
import { type GeminiCloudModelOption } from '../../services/llmClient';

export interface SettingsCloudModelDefaultsCardProps {
  baselineCloudThinking: ThinkingMode;
  currentModelId: string;
  draftDefaults: { temperature: number; numCtx: number; thinkingMode?: ThinkingMode };
  editingModelId: string | null;
  effectiveCloudThinking: ThinkingMode;
  handleResetModelDefaultToBaseline: () => void;
  handleSaveModelDefaults: () => void;
  isDefaultsDirty: boolean;
  modelDefaultsEditorRef: React.RefObject<HTMLDivElement | null>;
  savedCustomEntry: { temperature: number; numCtx: number; thinkingMode?: ThinkingMode } | undefined;
  savedDefaultsToast: boolean;
  savedModelDefaults: { temperature: number; numCtx: number; thinkingMode?: ThinkingMode };
  setDraftDefaults: React.Dispatch<React.SetStateAction<{ temperature: number; numCtx: number; thinkingMode?: ThinkingMode }>>;
  setEditingModelId: React.Dispatch<React.SetStateAction<string | null>>;
  settings: AppSettings;
  targetCloudMeta: GeminiCloudModelOption | undefined;
}

export const SettingsCloudModelDefaultsCard: React.FC<SettingsCloudModelDefaultsCardProps> = ({
  baselineCloudThinking,
  currentModelId,
  draftDefaults,
  editingModelId,
  effectiveCloudThinking,
  handleResetModelDefaultToBaseline,
  handleSaveModelDefaults,
  isDefaultsDirty,
  modelDefaultsEditorRef,
  savedCustomEntry,
  savedDefaultsToast,
  savedModelDefaults,
  setDraftDefaults,
  setEditingModelId,
  settings,
  targetCloudMeta,
}) => {
  const { t } = useTranslation();
  return (
    <>
                    {/* Inline Cloud Model Default Editor (Thinking and/or Temperature) */}
                    {targetCloudMeta &&
                      targetCloudMeta.category !== 'image' &&
                      (targetCloudMeta.supportsThinking || targetCloudMeta.supportsTemperature) && (
                        <div
                          ref={modelDefaultsEditorRef}
                          data-hebamme-spot="set-cloud-defaults"
                          className="rounded-xl border border-black/10 dark:border-white/10 bg-white/80 dark:bg-black/28 p-3.5 space-y-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="min-w-0 flex items-center gap-2">
                              <span className="text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] truncate">
                                {t('settings.engines.defaultsFor')}{' '}
                                <span className="text-[var(--lumina-accent-text)]">
                                  {targetCloudMeta.name}
                                </span>
                              </span>
                              {editingModelId && editingModelId !== currentModelId && (
                                <button
                                  type="button"
                                  onClick={() => setEditingModelId(null)}
                                  className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6] hover:text-[#1F1F1F] dark:hover:text-[#E3E3E3] underline underline-offset-2 shrink-0"
                                >
                                  {t('settings.engines.activeModelLink')}
                                </button>
                              )}
                            </div>
                            <span className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6]">
                              {t('settings.engines.appliesForNewChats')}
                            </span>
                          </div>

                          {targetCloudMeta.supportsThinking && (
                            <div className="space-y-1.5">
                              <div className="flex items-center justify-between gap-2 text-xs">
                                <span className="font-medium text-[#5F6368] dark:text-[#9AA0A6]">
                                  {t('settings.engines.defaultThinking')}
                                </span>
                                <span className="font-mono text-[#1F1F1F] dark:text-[#E3E3E3]">
                                  {([
                                    { id: 'auto', label: t('composer.thinkingShortAuto') },
                                    { id: 'off_min', label: t('composer.thinkingShortOff') },
                                    { id: 'medium', label: t('composer.thinkingShortMedium') },
                                    { id: 'high', label: t('composer.thinkingShortHigh') },
                                  ].find((o) => o.id === (draftDefaults.thinkingMode ?? baselineCloudThinking))?.label) ?? t('composer.thinkingShortAuto')}
                                </span>
                              </div>
                              <p className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6] leading-snug">
                                {t('settings.engines.thinkingHint')}
                              </p>
                            <div className="grid grid-cols-4 gap-1.5">
                              {(
                                [
                                  { id: 'auto', label: t('composer.thinkingShortAuto') },
                                  { id: 'off_min', label: t('composer.thinkingShortOff') },
                                  { id: 'medium', label: t('composer.thinkingShortMedium') },
                                  { id: 'high', label: t('composer.thinkingShortHigh') },
                                ] as Array<{ id: ThinkingMode; label: string }>
                              ).map((opt) => {
                                const currentVal =
                                  draftDefaults.thinkingMode ?? baselineCloudThinking;
                                return (
                                  <button
                                    key={opt.id}
                                    type="button"
                                    onClick={() =>
                                      setDraftDefaults((prev) => ({
                                        ...prev,
                                        thinkingMode: opt.id,
                                      }))
                                    }
                                    className={`min-h-[38px] rounded-xl border px-2 py-1.5 text-xs font-medium transition-colors ${
                                      currentVal === opt.id
                                        ? 'border-[var(--lumina-accent)] bg-[var(--lumina-accent-soft)]/50 text-[#1F1F1F] dark:text-[#E3E3E3]'
                                        : 'border-black/10 dark:border-white/10 text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/4 dark:hover:bg-white/4'
                                    }`}
                                  >
                                    {opt.label}
                                  </button>
                                );
                              })}
                            </div>
                            </div>
                          )}

                          {targetCloudMeta.supportsTemperature && (
                            <div className="space-y-1.5">
                              <div className="flex items-center justify-between gap-2 text-xs">
                                <span className="font-medium text-[#5F6368] dark:text-[#9AA0A6]">
                                  {t('settings.engines.defaultTemp')}
                                </span>
                                <span className="font-mono tabular-nums text-[#1F1F1F] dark:text-[#E3E3E3]">
                                  {draftDefaults.temperature.toFixed(1)}
                                </span>
                              </div>
                              <input
                                type="range"
                                min={0}
                                max={targetCloudMeta.provider === 'anthropic' ? 1 : 1.5}
                                step={0.1}
                                value={
                                  targetCloudMeta.provider === 'anthropic'
                                    ? Math.min(1, draftDefaults.temperature)
                                    : draftDefaults.temperature
                                }
                                onChange={(e) =>
                                  setDraftDefaults((prev) => ({
                                    ...prev,
                                    temperature: Number(e.target.value),
                                  }))
                                }
                                className="w-full accent-[var(--lumina-accent)] cursor-pointer"
                              />
                            </div>
                          )}

                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-black/6 dark:border-white/6">
                            <div className="flex items-center gap-2">
                              {savedCustomEntry && (
                                <button
                                  type="button"
                                  onClick={handleResetModelDefaultToBaseline}
                                  className="min-h-[34px] rounded-lg px-2.5 py-1 text-[11px] font-medium border border-black/10 dark:border-white/10 text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/5 dark:hover:bg-white/6 transition-colors"
                                >
                                  {t('settings.engines.resetToBaseline')}
                                </button>
                              )}
                              {isDefaultsDirty && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setDraftDefaults({
                                      temperature: savedModelDefaults.temperature,
                                      numCtx: savedModelDefaults.numCtx,
                                      thinkingMode: effectiveCloudThinking,
                                    })
                                  }
                                  className="min-h-[34px] inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/5 dark:hover:bg-white/6 transition-colors"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  <span>{t('common.undo')}</span>
                                </button>
                              )}
                            </div>

                            <button
                              type="button"
                              disabled={!isDefaultsDirty && Boolean(savedCustomEntry) && !savedDefaultsToast}
                              onClick={handleSaveModelDefaults}
                              className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)] px-3.5 py-1.5 text-xs font-medium hover:opacity-90 disabled:opacity-45 disabled:pointer-events-none transition-opacity"
                            >
                              {savedDefaultsToast ? (
                                <>
                                  <Check className="w-3.5 h-3.5" />
                                  <span>{t('common.saved')}</span>
                                </>
                              ) : (
                                <span>{t('settings.engines.saveAsDefault')}</span>
                              )}
                            </button>
                          </div>
                        </div>
                      )}
    </>
  );
};
