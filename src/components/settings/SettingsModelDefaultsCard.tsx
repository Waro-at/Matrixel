import React from 'react';
import { Check, RotateCcw } from 'lucide-react';
import { useTranslation } from '../../i18n/LanguageContext';
import { CONTEXT_WINDOW_OPTIONS, formatNumCtxShort } from '../../services/llmClient';
import { MxSelect } from '../../core/ui';
import type { EngineProfile } from '../../types/chat';
import type { ModelDefaultsDraft } from '../../core/settings/ModelDefaultsDomain';

export interface ModelDefaultsEditorController {
  activeProfile: EngineProfile;
  currentModelId: string;
  editingModelId: string | null;
  targetEditModelId: string;
  draftDefaults: ModelDefaultsDraft;
  savedModelDefaults: ModelDefaultsDraft;
  hasSavedCustomEntry: boolean;
  isTempDirty: boolean;
  isNumCtxDirty: boolean;
  isDefaultsDirty: boolean;
  savedDefaultsToast: boolean;
  onSelectActiveModel: () => void;
  onChangeDraft: (next: ModelDefaultsDraft) => void;
  onResetToBaseline: () => void;
  onSave: () => void;
}

export interface SettingsModelDefaultsCardProps {
  inputIdPrefix: string;
  editorRef?: React.RefObject<HTMLDivElement | null>;
  controller: ModelDefaultsEditorController;
}

export const SettingsModelDefaultsCard: React.FC<SettingsModelDefaultsCardProps> = ({
  inputIdPrefix,
  editorRef,
  controller,
}) => {
  const { t } = useTranslation();
  const {
    activeProfile,
    currentModelId,
    editingModelId,
    targetEditModelId,
    draftDefaults,
    savedModelDefaults,
    hasSavedCustomEntry,
    isTempDirty,
    isNumCtxDirty,
    isDefaultsDirty,
    savedDefaultsToast,
    onSelectActiveModel,
    onChangeDraft,
    onResetToBaseline,
    onSave,
  } = controller;

  const formatCtxShort = (numCtx: number): string =>
    !numCtx || numCtx <= 0 ? t('modal.ctx.stdShort') : formatNumCtxShort(numCtx);

  const isEditingNonActiveModel = Boolean(editingModelId && editingModelId !== currentModelId);

  return (
    <div
      ref={editorRef}
      data-hebamme-spot={
        inputIdPrefix === 'behavior-default' ? 'set-beh-localdef' : 'set-local-defaults'
      }
      style={{
        backgroundColor: 'var(--mx-card-bg)',
        color: 'var(--mx-card-fg)',
        borderColor: isEditingNonActiveModel ? undefined : 'var(--mx-card-border)',
      }}
      className={`mt-3 rounded-xl border p-3.5 space-y-3 transition-colors ${
        isEditingNonActiveModel ? 'border-[var(--lumina-accent)]/60' : ''
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 flex items-center gap-2">
          <span className="text-xs font-semibold text-[var(--mx-card-fg)] truncate">
            {t('settings.engines.defaultsFor')}{' '}
            <span className="font-mono text-[var(--lumina-accent-text)]">
              {targetEditModelId ||
                (activeProfile.provider === 'ollama'
                  ? t('common.ollamaLocal')
                  : activeProfile.name)}
            </span>
          </span>
          {isEditingNonActiveModel && (
            <button
              type="button"
              onClick={onSelectActiveModel}
              className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6] hover:text-[var(--mx-card-fg)] underline underline-offset-2 shrink-0"
            >
              {t('modal.set.activeModelWithId', {
                model: currentModelId || t('common.standard'),
              })}
            </button>
          )}
        </div>
        <span className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6]">
          {t('settings.engines.appliesForNewChats')}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-medium text-[#5F6368] dark:text-[#9AA0A6]">
              {t('settings.engines.defaultTemp')}
            </span>
            <div className="flex items-center gap-1.5">
              {isTempDirty && (
                <button
                  type="button"
                  onClick={() =>
                    onChangeDraft({
                      ...draftDefaults,
                      temperature: savedModelDefaults.temperature,
                    })
                  }
                  className="p-1 rounded-lg text-[var(--lumina-accent-text)] hover:bg-black/6 dark:hover:bg-white/8 transition-colors"
                  title={t('app.restoreSavedValue', {
                    value: savedModelDefaults.temperature.toFixed(1),
                  })}
                  aria-label={t('modal.set.restoreSavedTempAria')}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              )}
              <span className="font-mono tabular-nums text-[var(--mx-card-fg)]">
                {draftDefaults.temperature.toFixed(1)}
              </span>
            </div>
          </div>
          <input
            type="range"
            min={0}
            max={1.5}
            step={0.1}
            value={draftDefaults.temperature}
            onChange={(e) =>
              onChangeDraft({
                ...draftDefaults,
                temperature: Number(e.target.value),
              })
            }
            className="w-full accent-[var(--lumina-accent)] cursor-pointer"
          />
        </div>

        {activeProfile.provider === 'ollama' ? (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <label
                htmlFor={`${inputIdPrefix}-num-ctx`}
                className="font-medium text-[#5F6368] dark:text-[#9AA0A6]"
              >
                {t('settings.engines.defaultNumCtx')}
              </label>
              {isNumCtxDirty && (
                <button
                  type="button"
                  onClick={() =>
                    onChangeDraft({
                      ...draftDefaults,
                      numCtx: savedModelDefaults.numCtx,
                    })
                  }
                  className="p-1 rounded-lg text-[var(--lumina-accent-text)] hover:bg-black/6 dark:hover:bg-white/8 transition-colors"
                  title={t('app.restoreSavedValue', {
                    value: formatCtxShort(savedModelDefaults.numCtx),
                  })}
                  aria-label={t('modal.set.restoreSavedCtxAria')}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <MxSelect
              value={String(draftDefaults.numCtx)}
              onChange={(next) =>
                onChangeDraft({
                  ...draftDefaults,
                  numCtx: Number(next),
                })
              }
              options={CONTEXT_WINDOW_OPTIONS.map((opt) => ({
                value: String(opt.value),
                label:
                  opt.value === 0
                    ? t('modal.ctx.modelDefault')
                    : t('modal.ctx.tokensCount', { count: opt.shortLabel }),
              }))}
              compact={false}
              className="w-full"
            />
          </div>
        ) : (
          <div className="flex items-center text-[11px] text-[#5F6368] dark:text-[#9AA0A6] leading-relaxed">
            {t('settings.engines.numCtxServerNote')}
          </div>
        )}
      </div>

      <div
        style={{ borderColor: 'var(--mx-card-border)' }}
        className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t"
      >
        <div className="flex items-center gap-2">
          {hasSavedCustomEntry && (
            <button
              type="button"
              onClick={onResetToBaseline}
              style={{ borderColor: 'var(--mx-card-border)' }}
              className="min-h-[34px] rounded-lg px-2.5 py-1 text-[11px] font-medium border text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/5 dark:hover:bg-white/6 transition-colors"
            >
              {t('modal.set.resetProfileBaseline', {
                value: `${activeProfile.temperature.toFixed(1)}${
                  activeProfile.provider === 'ollama'
                    ? ` · ${formatCtxShort(activeProfile.numCtx)}`
                    : ''
                }`,
              })}
            </button>
          )}
          {isDefaultsDirty && (
            <button
              type="button"
              onClick={() =>
                onChangeDraft({
                  ...draftDefaults,
                  temperature: savedModelDefaults.temperature,
                  numCtx: savedModelDefaults.numCtx,
                })
              }
              className="min-h-[34px] inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6] hover:bg-black/5 dark:hover:bg-white/6 transition-colors"
              title={t('modal.set.discardChangesTitle')}
            >
              <RotateCcw className="w-3 h-3" />
              <span>{t('common.undo')}</span>
            </button>
          )}
        </div>

        <button
          type="button"
          disabled={
            !targetEditModelId ||
            (!isDefaultsDirty && hasSavedCustomEntry && !savedDefaultsToast)
          }
          onClick={onSave}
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

      <div className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6] leading-relaxed">
        {t('settings.engines.defaultsHint')}
      </div>
    </div>
  );
};