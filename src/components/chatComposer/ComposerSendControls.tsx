import type { ComposerTranslateFn } from './ChatComposerTypes';
import React from 'react';
import { ArrowUp, Square } from 'lucide-react';

export interface ComposerSendControlsProps {
  showVisionButton: boolean;
  visionTarget?: { model?: string } | null;
  visionWarning?: string | null;
  hebammeActiveSpot?: string | null;
  handleVisionSubmit: () => void;
  handleSubmit: () => void;
  canSend: boolean;
  isGenerating: boolean;
  t: ComposerTranslateFn;
}

export const ComposerSendControls: React.FC<ComposerSendControlsProps> = ({
  showVisionButton,
  visionTarget,
  visionWarning,
  hebammeActiveSpot,
  handleVisionSubmit,
  handleSubmit,
  canSend,
  isGenerating,
  t,
}) => {
  return (
          <div className="flex items-center gap-1 shrink-0 pl-0.5">
            {((showVisionButton && visionTarget) || hebammeActiveSpot === 'main-cmp-vision') && (
              <button
                data-hebamme-spot="main-cmp-vision"
                type="button"
                onClick={showVisionButton && visionTarget ? handleVisionSubmit : undefined}
                className={`mx-cmp-send relative min-h-[44px] min-w-[44px] flex items-center justify-center shadow-sm active:scale-95 transition-all ${
                  visionWarning
                    ? 'bg-rose-500/18 text-rose-600 dark:text-rose-400 border-2 border-rose-500 ring-2 ring-rose-500/40 animate-pulse'
                    : 'bg-[var(--lumina-accent-soft)] hover:bg-[var(--lumina-accent-soft-hover)] text-[var(--lumina-accent-soft-fg)] border border-[var(--lumina-accent)]/45'
                }`}
                title={visionWarning || t('composer.visionButtonOnceTitle', { model: visionTarget?.model || 'Vision-KI' })}
                aria-label={t('composer.visionButtonOnceTitle', { model: visionTarget?.model || 'Vision-KI' })}
              >
                <svg
                  viewBox="0 0 36 36"
                  className="w-6 h-6"
                  stroke="currentColor"
                  strokeWidth="2"
                  fill="none"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  {/* Strichmännchen links */}
                  <circle cx="8" cy="10" r="3.5" />
                  <path d="M8 13.5 L8 23" />
                  <path d="M8 23 L4 31" />
                  <path d="M8 23 L12 31" />
                  <path d="M8 16.5 L16 15.5" />
                  {/* Staffelei rechts */}
                  <rect x="17" y="8" width="14" height="13" rx="2" />
                  <path d="M20 21 L17 31" />
                  <path d="M28 21 L31 31" />
                  {/* Sendepfeil nach oben aus/über Staffelei */}
                  <path d="M24 18 L24 3" />
                  <path d="M20 7 L24 3 L28 7" />
                </svg>
              </button>
            )}

            <button data-hebamme-spot="main-cmp-send"
              type="button"
              onClick={handleSubmit}
              disabled={!canSend}
              className={`mx-cmp-send min-h-[44px] min-w-[44px] flex items-center justify-center transition-all ${
                isGenerating
                  ? 'bg-[#1F1F1F] dark:bg-[#E3E3E3] text-white dark:text-[#131314]'
                  : canSend
                  ? 'bg-[var(--lumina-accent)] text-[var(--lumina-accent-fg)] hover:opacity-90 active:scale-95'
                  : 'bg-black/6 dark:bg-white/6 text-[#9AA0A6] dark:text-[#5F6368] cursor-not-allowed'
              }`}
              title={isGenerating ? t('composer.stopAria') : t('composer.sendAria')}
              aria-label={isGenerating ? t('composer.stopAria') : t('composer.sendAria')}
            >
              {isGenerating ? (
                <Square className="w-4 h-4 fill-current" />
              ) : (
                <ArrowUp className="w-5 h-5" />
              )}
            </button>
          </div>
  );
};
