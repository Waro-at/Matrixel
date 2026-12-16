import React, { useState } from 'react';
import { ChevronDown, ChevronRight, CornerDownRight } from 'lucide-react';
import type { TresorNachrichtenTreffer } from './ChatSprungBus';

interface SeitenleisteSuchtrefferProps {
  hits: TresorNachrichtenTreffer[];
  query: string;
  onJumpToHit: (hit: TresorNachrichtenTreffer) => void;
}

export const SeitenleisteSuchtreffer: React.FC<SeitenleisteSuchtrefferProps> = ({
  hits,
  query,
  onJumpToHit,
}) => {
  const [expanded, setExpanded] = useState(true);
  if (!hits || hits.length === 0) return null;

  const renderHighlighted = (text: string) => {
    const q = query.trim();
    if (!q) return text;
    const idx = text.toLowerCase().indexOf(q.toLowerCase());
    if (idx === -1) return text;
    return (
      <>
        {text.slice(0, idx)}
        <mark className="rounded px-0.5 bg-amber-300/80 dark:bg-amber-400/35 text-inherit font-bold">
          {text.slice(idx, idx + q.length)}
        </mark>
        {text.slice(idx + q.length)}
      </>
    );
  };

  return (
    <div className="ml-7 mr-2 mb-1.5 mt-0.5">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setExpanded((v) => !v);
        }}
        className="inline-flex items-center gap-1 text-[10px] font-semibold text-[var(--lumina-accent-text)] hover:underline px-1.5 py-0.5 rounded-md"
      >
        {expanded ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
        <span>
          {hits.length === 1 ? '1 Fundstelle im Verlauf' : `${hits.length} Fundstellen im Verlauf`}
        </span>
      </button>

      {expanded && (
        <div className="mt-1 space-y-1 border-l-2 border-[var(--lumina-accent)]/30 pl-2">
          {hits.slice(0, 8).map((hit) => (
            <button
              key={`${hit.msgId}-${hit.msgIndex}`}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onJumpToHit(hit);
              }}
              className="w-full text-left rounded-lg px-2 py-1 text-[11px] leading-snug bg-black/[0.035] dark:bg-white/[0.045] hover:bg-[var(--lumina-accent-soft)]/55 transition flex items-start gap-1.5"
              title={`Direkt zu Nachricht #${hit.msgIndex + 1} springen`}
            >
              <CornerDownRight className="w-3 h-3 mt-0.5 shrink-0 text-[var(--lumina-accent-text)]" />
              <div className="min-w-0 flex-1">
                <span className="font-mono text-[10px] opacity-65 mr-1">#{hit.msgIndex + 1}</span>
                <span className="line-clamp-2 break-words">{renderHighlighted(hit.snippet)}</span>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
