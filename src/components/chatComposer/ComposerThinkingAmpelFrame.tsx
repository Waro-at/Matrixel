import React, { useMemo, useState } from 'react';
import type { Conversation, ThinkingMode } from '../../types/chat';
import type { ComposerThinkingSelection } from './ChatComposerTypes';
import { defaultThinkingAmpelEngine, type ThinkingAmpelColor } from './ThinkingAmpelEngine';

export interface ComposerThinkingAmpelFrameProps {
  activeConversation?: Conversation | null;
  effectiveThinkingSelection: ComposerThinkingSelection;
  onChangeThinkingMode: (mode: ThinkingMode) => void;
  onChangeThinkingSelection?: (selection: ComposerThinkingSelection) => void;
  attachmentCount?: number;
}

const PALETTE: Record<
  ThinkingAmpelColor,
  {
    bg: string;
    border: string;
    badgeBg: string;
    badgeText: string;
    btnBg: string;
    btnText: string;
    dot: string;
  }
> = {
  green: {
    bg: 'rgba(16, 185, 129, 0.19)',
    border: 'rgba(16, 185, 129, 0.68)',
    badgeBg: 'rgba(5, 150, 105, 0.92)',
    badgeText: '#ffffff',
    btnBg: 'rgba(5, 150, 105, 0.95)',
    btnText: '#ffffff',
    dot: '#10b981',
  },
  yellow: {
    bg: 'rgba(245, 158, 11, 0.21)',
    border: 'rgba(245, 158, 11, 0.75)',
    badgeBg: 'rgba(217, 119, 6, 0.95)',
    badgeText: '#ffffff',
    btnBg: 'rgba(217, 119, 6, 0.95)',
    btnText: '#ffffff',
    dot: '#f59e0b',
  },
  red: {
    bg: 'rgba(239, 68, 68, 0.22)',
    border: 'rgba(239, 68, 68, 0.76)',
    badgeBg: 'rgba(220, 38, 38, 0.95)',
    badgeText: '#ffffff',
    btnBg: 'rgba(220, 38, 38, 0.95)',
    btnText: '#ffffff',
    dot: '#ef4444',
  },
};

export const ComposerThinkingAmpelFrame: React.FC<ComposerThinkingAmpelFrameProps> = ({
  activeConversation,
  effectiveThinkingSelection,
  onChangeThinkingMode,
  onChangeThinkingSelection,
  attachmentCount = 0,
}) => {
  const [compact, setCompact] = useState<boolean>(() => {
    try {
      return localStorage.getItem('mx.thinkingAmpel.compact') === '1';
    } catch {
      return false;
    }
  });

  const advice = useMemo(
    () =>
      defaultThinkingAmpelEngine.evaluate({
        conversation: activeConversation,
        effectiveSelection: effectiveThinkingSelection,
        attachmentCount,
      }),
    [activeConversation, effectiveThinkingSelection, attachmentCount]
  );

  const pal = PALETTE[advice.color];

  const applyRecommended = () => {
    if (onChangeThinkingSelection) {
      onChangeThinkingSelection(advice.targetSelection);
    }
    onChangeThinkingMode(advice.targetMode);
  };

  const toggleCompact = () => {
    const next = !compact;
    setCompact(next);
    try {
      localStorage.setItem('mx.thinkingAmpel.compact', next ? '1' : '0');
    } catch {
      /* ignore */
    }
  };

  return (
    <div
      className="mt-2 rounded-xl px-3 py-2 transition-all duration-200 shadow-sm"
      style={{
        backgroundColor: pal.bg,
        border: `2px solid ${pal.border}`,
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <span
            className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-extrabold tracking-wide shrink-0 shadow-sm"
            style={{ backgroundColor: pal.badgeBg, color: pal.badgeText }}
          >
            {advice.badgeLabel}
          </span>
          <span className="text-xs font-semibold truncate">
            {advice.nextReason}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {!advice.alreadyOptimal ? (
            <button
              type="button"
              onClick={applyRecommended}
              className="px-2.5 py-1 rounded-lg text-[11px] font-bold shadow-sm transition-transform active:scale-95 hover:opacity-95"
              style={{ backgroundColor: pal.btnBg, color: pal.btnText }}
              title={`Aktuell aktiv: ${advice.currentSelectionLabel} – per Klick sofort umschalten`}
            >
              Auf {advice.targetSelection === 'low' ? 'Niedrig' : advice.targetSelection === 'high' ? 'Maximal' : 'Mittel'} stellen (aktuell: {advice.currentSelectionLabel})
            </button>
          ) : (
            <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold opacity-85 border border-current/25">
              ✓ {advice.currentSelectionLabel} aktiv
            </span>
          )}
          <button
            type="button"
            onClick={toggleCompact}
            className="px-1.5 py-0.5 rounded text-[11px] font-bold opacity-70 hover:opacity-100"
            title={compact ? 'Token-Spartipp aufklappen' : 'Kompakt einklappen'}
          >
            {compact ? '▾' : '▴'}
          </button>
        </div>
      </div>

      {!compact && (
        <div className="mt-1 text-[11px] leading-snug opacity-90 flex items-center gap-1.5">
          <span className="font-bold shrink-0">💡 Token-Wächter:</span>
          <span>{advice.tokenSaveTip}</span>
        </div>
      )}
    </div>
  );
};
