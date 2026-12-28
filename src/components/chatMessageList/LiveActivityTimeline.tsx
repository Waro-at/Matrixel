import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2, Music2, Zap } from 'lucide-react';
import type { ActivityStep, ChatMessage } from '../../types/chat';
import { LuminaMark, type MarkAnimationState } from '../LuminaMark';
import { useTranslation } from '../../i18n/LanguageContext';
import type { TranslationKey } from '../../i18n/translations';

export type ActiveGenerationPhase = Exclude<MarkAnimationState, 'idle'>;

const LANGSAM_SCHWELLE_SEK = 9.0;

function istOrchesterSchritt(step: ActivityStep): boolean {
  return (
    (step.id ?? '').startsWith('orchester-') ||
    (step.id ?? '').startsWith('zoellner-') ||
    (step.id ?? '').startsWith('bibliothekar-') ||
    step.id === 'auto-route' ||
    /^[🎻🛡️📚🛠️🧠⚡]/.test(step.label)
  );
}

export function deriveGenerationState(
  msg: ChatMessage,
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string
): {
  phase: ActiveGenerationPhase;
  phaseLabel: string;
  thoughtPreview?: string;
} {
  const steps = msg.activitySteps ?? [];
  const activeStep = [...steps].reverse().find((s) => s.status === 'active');
  const statusLower = (msg.statusText || '').toLowerCase();

  const openThinkIdx = msg.content.lastIndexOf('<think>');
  const closeThinkIdx = msg.content.lastIndexOf('</think>');
  const isInThinkBlock =
    openThinkIdx !== -1 && (closeThinkIdx === -1 || closeThinkIdx < openThinkIdx);

  let thoughtPreview: string | undefined;
  if (isInThinkBlock) {
    const rawThought = msg.content.slice(openThinkIdx + 7).trim();
    const lines = rawThought
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    const lastLine = lines[lines.length - 1];
    if (lastLine) {
      thoughtPreview = lastLine.length > 110 ? '…' + lastLine.slice(-110) : lastLine;
    }
  }

  if (activeStep?.id === 'image-gen' || statusLower.includes('bild wird generiert')) {
    return { phase: 'image', phaseLabel: t('messageList.phaseImage'), thoughtPreview };
  }

  if (
    isInThinkBlock ||
    activeStep?.id === 'thinking' ||
    activeStep?.id === 'local-think' ||
    statusLower.includes('denkt nach')
  ) {
    return { phase: 'thinking', phaseLabel: t('messageList.phaseThinking'), thoughtPreview };
  }

  const hasVisibleOutput =
    msg.content
      .replace(/<think>[\s\S]*?<\/think>/g, '')
      .replace(/<think>[\s\S]*$/, '')
      .trim().length > 0;

  if (
    activeStep?.id === 'writing' ||
    activeStep?.id === 'local-write' ||
    statusLower.includes('schreibt') ||
    statusLower.includes('geschrieben') ||
    hasVisibleOutput
  ) {
    return { phase: 'writing', phaseLabel: t('messageList.phaseWriting') };
  }

  return { phase: 'connecting', phaseLabel: t('messageList.phaseConnecting') };
}

export const LiveActivityTimeline: React.FC<{
  phase: ActiveGenerationPhase;
  phaseLabel: string;
  thoughtPreview?: string;
  statusText?: string;
  steps?: ActivityStep[];
  modelLabel?: string;
  startedAt?: number;
  compact?: boolean;
  onSwitchToFastGemini: () => void;
}> = ({
  phase,
  phaseLabel,
  thoughtPreview,
  statusText,
  steps,
  modelLabel,
  startedAt,
  compact,
  onSwitchToFastGemini,
}) => {
  const { t } = useTranslation();
  const [elapsedMs, setElapsedMs] = useState(() =>
    startedAt ? Math.max(0, Date.now() - startedAt) : 0
  );

  useEffect(() => {
    const base = startedAt ?? Date.now();
    setElapsedMs(Math.max(0, Date.now() - base));
    const timer = window.setInterval(() => {
      setElapsedMs(Math.max(0, Date.now() - base));
    }, 100);
    return () => window.clearInterval(timer);
  }, [startedAt]);

  const elapsedSec = elapsedMs / 1000;
  const visibleSteps = steps && steps.length > 0 ? steps : [];
  const istSchweresDenkModell = Boolean(
    modelLabel && /pro|carbon|opus|reasoner|thinking/i.test(modelLabel) && !/lite|flash/i.test(modelLabel)
  );
  const showFastSwitchHint =
    !compact && phase !== 'writing' && istSchweresDenkModell && elapsedSec >= LANGSAM_SCHWELLE_SEK;

  return (
    <div className="mx-card px-4 py-3 space-y-2.5 text-[var(--mx-card-fg)]">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <LuminaMark size={16} state={phase} className="shrink-0" />
          <span className="text-xs sm:text-sm font-medium truncate">
            {statusText || t('messageList.connectingDefault')}
          </span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0 text-[11px] font-mono tabular-nums opacity-75">
          <span className="text-[var(--lumina-accent-text)] font-sans font-semibold">
            {phaseLabel}
          </span>
          {modelLabel && (
            <>
              <span aria-hidden="true">·</span>
              <span className="hidden sm:inline">{modelLabel}</span>
            </>
          )}
          <span aria-hidden="true">·</span>
          <span>{elapsedSec.toFixed(1)} s</span>
        </div>
      </div>

      {thoughtPreview && (
        <div className="text-xs opacity-75 italic truncate border-t border-[var(--mx-card-border,rgba(128,128,128,0.18))] pt-2">
          {thoughtPreview}
        </div>
      )}

      {visibleSteps.length > 0 && (
        <ul className="space-y-1.5 border-t border-[var(--mx-card-border,rgba(128,128,128,0.18))] pt-2">
          {visibleSteps.map((step) => {
            const orchester = istOrchesterSchritt(step);
            return (
              <li
                key={step.id}
                className="flex items-center justify-between gap-2 text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  {step.status === 'done' ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-[var(--lumina-accent-text)] shrink-0" />
                  ) : step.status === 'error' ? (
                    <AlertCircle className="w-3.5 h-3.5 opacity-80 shrink-0" />
                  ) : (
                    <Loader2 className="w-3.5 h-3.5 text-[var(--lumina-accent-text)] animate-spin shrink-0" />
                  )}
                  <span
                    className={
                      'truncate ' + (step.status === 'active' ? 'font-semibold' : 'opacity-80')
                    }
                  >
                    {step.label}
                  </span>
                </div>
                {step.detail && (
                  <span
                    className={
                      orchester
                        ? 'mx-pill inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-mono tabular-nums shrink-0'
                        : 'text-[11px] font-mono tabular-nums opacity-70 shrink-0'
                    }
                  >
                    {orchester && <Music2 className="w-2.5 h-2.5 text-[var(--lumina-accent-text)]" />}
                    <span>{step.detail}</span>
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};
