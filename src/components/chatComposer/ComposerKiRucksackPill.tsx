import React, { useEffect, useRef, useState } from 'react';
import { Backpack, Info } from 'lucide-react';
import type { EngineProfile } from '../../types/chat';
import { defaultKiOrchesterRegistry } from '../../core/orchester/KiOrchesterRegistry';

export interface ComposerKiRucksackPillProps {
  activeProfile: EngineProfile;
  activeModel: string;
  draftLength: number;
  attachmentCount: number;
  webEnabled: boolean;
  allowArchiveAccess: boolean;
  label: string;
  tooltip: string;
}

/**
 * Kompakte Grafen-Pille "ℹ️ KI-Rucksack":
 * Zeigt mit 3 farbigen Mini-Segmenten (Basis/Index, Entwurf & freier Platz im Kontextfenster)
 * auf einen Blick, was die KI im aktuellen Turn mitschleppt.
 */
export const ComposerKiRucksackPill: React.FC<ComposerKiRucksackPillProps> = ({
  activeProfile,
  activeModel,
  draftLength,
  attachmentCount,
  webEnabled,
  allowArchiveAccess,
  label,
  tooltip,
}) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDocDown = (ev: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(ev.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocDown);
    return () => document.removeEventListener('mousedown', onDocDown);
  }, [open]);

  const maxCtxTokens = Math.max(4096, Number(activeProfile.numCtx) || 32768);
  // Schlanker Spar-Index (Ü-DB + To-Do-Index + Systemkern ~ 1.650 Tokens statt früher > 13.000!)
  const systemIndexTokens = 1650;
  const draftTokens = Math.ceil((draftLength || 0) / 3.8) + attachmentCount * 420;
  const toolOverheadTokens = (webEnabled ? 320 : 0) + (allowArchiveAccess ? 260 : 0) + 280;
  const totalEstimatedTokens = systemIndexTokens + draftTokens + toolOverheadTokens;
  const fillPct = Math.min(100, Math.max(4, Math.round((totalEstimatedTokens / maxCtxTokens) * 100)));

  const sysPct = Math.min(70, Math.max(3, Math.round((systemIndexTokens / maxCtxTokens) * 100)));
  const draftPct = Math.min(100 - sysPct, Math.max(1, Math.round(((draftTokens + toolOverheadTokens) / maxCtxTokens) * 100)));

  const activeMusicians = defaultKiOrchesterRegistry
    .gibHauptberufe()
    .filter((hb) => hb.id !== 'hb.dirigent' && Boolean(hb.gibEffektivesModell().trim())).length;

  const formatK = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : String(n));

  return (
    <div ref={rootRef} className="relative inline-flex items-center shrink-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title={tooltip}
        className="mx-pill inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10.5px] font-medium hover:opacity-95 transition-opacity cursor-pointer"
      >
        <Backpack className="w-3 h-3 text-[var(--lumina-accent-text)] shrink-0" />
        <span className="hidden sm:inline">{label}</span>
        <span className="w-11 h-1.5 rounded-full overflow-hidden bg-black/10 dark:bg-white/15 inline-flex">
          <span
            style={{ width: `${sysPct}%` }}
            className="h-full bg-[var(--lumina-accent)] opacity-85"
          />
          <span
            style={{ width: `${draftPct}%` }}
            className="h-full bg-amber-500/85"
          />
        </span>
        <span className="font-mono tabular-nums opacity-80">{fillPct}%</span>
        <Info className="w-2.5 h-2.5 opacity-65 shrink-0" />
      </button>

      {open && (
        <div
          className="mx-card absolute bottom-full mb-2 right-0 z-50 w-72 rounded-2xl p-3 text-left text-xs shadow-xl border border-[var(--mx-card-border,rgba(128,128,128,0.22))]"
        >
          <div className="flex items-center justify-between gap-2 pb-1.5 mb-2 border-b border-[var(--mx-card-border,rgba(128,128,128,0.16))]">
            <span className="font-semibold flex items-center gap-1.5">
              <Backpack className="w-3.5 h-3.5 text-[var(--lumina-accent-text)]" />
              <span>{label}</span>
            </span>
            <span className="font-mono text-[11px] opacity-75">
              ~{formatK(totalEstimatedTokens)} / {formatK(maxCtxTokens)} Tok.
            </span>
          </div>

          <div className="w-full h-2 rounded-full overflow-hidden bg-black/10 dark:bg-white/12 flex mb-2.5">
            <div style={{ width: `${sysPct}%` }} className="h-full bg-[var(--lumina-accent)]" />
            <div style={{ width: `${draftPct}%` }} className="h-full bg-amber-500" />
          </div>

          <ul className="space-y-1 text-[11px]">
            <li className="flex items-center justify-between">
              <span className="opacity-80">📚 Spar-Index (Ü-DB & To-Dos)</span>
              <span className="font-mono">~{formatK(systemIndexTokens)}</span>
            </li>
            <li className="flex items-center justify-between">
              <span className="opacity-80">✍️ Aktueller Entwurf & Anhänge ({attachmentCount})</span>
              <span className="font-mono">~{formatK(draftTokens)}</span>
            </li>
            <li className="flex items-center justify-between">
              <span className="opacity-80">🧰 Werkzeuge (Bibliothekar/Orchester)</span>
              <span className="font-mono">~{formatK(toolOverheadTokens)}</span>
            </li>
            <li className="flex items-center justify-between pt-1 border-t border-[var(--mx-card-border,rgba(128,128,128,0.14))]">
              <span className="opacity-80">🎻 Bereite 0-€-Orchester-Musiker</span>
              <span className="font-mono font-semibold">{activeMusicians}</span>
            </li>
            <li className="flex items-center justify-between">
              <span className="opacity-80">🎯 Aktives Modell</span>
              <span className="font-mono truncate max-w-[140px]">{activeModel}</span>
            </li>
          </ul>
        </div>
      )}
    </div>
  );
};
