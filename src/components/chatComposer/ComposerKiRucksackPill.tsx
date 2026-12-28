import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Backpack } from 'lucide-react';
import type { Conversation, EngineProfile } from '../../types/chat';
import { defaultKiOrchesterRegistry } from '../../core/orchester/KiOrchesterRegistry';
import {
  defaultModelCapabilityRegistry,
  type CapabilityProviderId,
} from '../../core/models/ModelCapabilityRegistry';

export interface ComposerKiRucksackPillProps {
  activeProfile: EngineProfile;
  activeModel: string;
  activeConversation?: Conversation | null;
  draftLength: number;
  attachmentCount: number;
  webEnabled: boolean;
  allowArchiveAccess: boolean;
  label: string;
  tooltip: string;
}

interface TurnBarPoint {
  id: string;
  turnLabel: string;
  tokens: number;
  ctxPct: number;
  isLiveDraft?: boolean;
  isEmptySlot?: boolean;
}

const MINI_TRACK_SLOTS = 12;

function formatTok(n: number): string {
  if (n >= 995_000) return `${(n / 1_048_576).toFixed(1)}M`;
  if (n >= 10_000) return `${Math.round(n / 1000)}k`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(Math.max(0, Math.round(n)));
}

function resolveEffectiveContextWindow(profile: EngineProfile, activeModel: string): number {
  const provider = (profile.provider || 'ollama') as CapabilityProviderId;
  if (provider === 'ollama' || provider === 'openai-compatible') {
    return Math.max(4096, Number(profile.numCtx) || 32768);
  }
  const rawId = (activeModel || profile.selectedModel || '').trim();
  const colonIdx = rawId.indexOf(':');
  const cleanId =
    colonIdx > 0 && /^(gemini|openrouter|openai|anthropic|mistral)$/.test(rawId.slice(0, colonIdx))
      ? rawId.slice(colonIdx + 1)
      : rawId;
  const resolved = defaultModelCapabilityRegistry.resolve(provider, cleanId || rawId);
  if (resolved?.contextLength && resolved.contextLength >= 4096) {
    return resolved.contextLength;
  }
  if (provider === 'gemini' || cleanId.includes('gemini')) return 1_048_576;
  return Math.max(32768, Number(profile.numCtx) || 128_000);
}

/**
 * Aufrechte Laufband-Graph-Pille "🎒 KI-Rucksack" neben der Prompt-Cache-Perlenpille:
 * - 12 feste Spurplätze: Jede neue Antwort rückt rechts ein und schiebt ältere Säulen nach links!
 * - Kein doppelter Endbalken: Ein eigener Entwurfs-Balken erscheint rechts NUR, wenn aktiv getippt/angehängt wird.
 * - Klappt nach OBEN auf (bottom-full), damit unten am Bildschirmrand nie etwas abgeschnitten wird.
 */
export const ComposerKiRucksackPill: React.FC<ComposerKiRucksackPillProps> = ({
  activeProfile,
  activeModel,
  activeConversation,
  draftLength,
  attachmentCount,
  webEnabled,
  allowArchiveAccess,
  label,
  tooltip,
}) => {
  const [open, setOpen] = useState(false);
  const [capRev, setCapRev] = useState(() => defaultModelCapabilityRegistry.getRevision());
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(
    () =>
      defaultModelCapabilityRegistry.subscribe(() => {
        setCapRev(defaultModelCapabilityRegistry.getRevision());
      }),
    []
  );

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

  const maxCtxTokens = useMemo(
    () => resolveEffectiveContextWindow(activeProfile, activeModel),
    [activeProfile, activeModel, capRev]
  );

  const systemIndexTokens = 1650;
  const hasActiveDraft = draftLength > 0 || attachmentCount > 0;
  const draftTokens = Math.ceil((draftLength || 0) / 3.8) + attachmentCount * 420;
  const toolOverheadTokens = (webEnabled ? 320 : 0) + (allowArchiveAccess ? 260 : 0) + 280;

  const { historyPoints, conversationTokens } = useMemo(() => {
    const rawMsgs = (activeConversation?.messages ?? []).filter(
      (m) => m.type !== 'system_notice' && !m.isError
    );
    const mem = activeConversation?.memory;
    const winSize = mem?.enabled === false ? rawMsgs.length : Math.max(4, mem?.windowSize || 20);
    const blocksChars =
      mem?.enabled === false
        ? 0
        : (mem?.styleAndFacts?.length ?? 0) +
          (mem?.summaryBlocks ?? []).slice(-8).reduce((s, b) => s + (b.text?.length ?? 0), 0);
    const memSummaryTok = Math.ceil(blocksChars / 3.8);

    const points: TurnBarPoint[] = [];
    const msgCharsList: number[] = [];
    let lastAnchorTotalTok = 0;
    let deltaCharsSinceAnchor = 0;
    let turnNr = 0;

    for (let i = 0; i < rawMsgs.length; i++) {
      const m = rawMsgs[i]!;
      const attChars = (m.attachments ?? []).reduce((s, a) => s + (a.textContent?.length ?? 0), 0);
      const mChars = (m.content?.length ?? 0) + attChars + 80;
      msgCharsList.push(mChars);

      if (m.role !== 'assistant') {
        deltaCharsSinceAnchor += mChars;
        continue;
      }

      turnNr += 1;
      const measuredIn = m.metrics?.inputTokens;
      const outTok = m.metrics?.outputTokens ?? Math.ceil((m.content?.length ?? 0) / 3.8);

      // Fenster-Schätzung nur über die letzten `winSize` Nachrichten bis i (statt über 380 Alt-Nachrichten!)
      const winStart = Math.max(0, i - winSize + 1);
      let winChars = 0;
      for (let w = winStart; w <= i; w++) winChars += msgCharsList[w] ?? 0;
      const windowedEstTok =
        systemIndexTokens + toolOverheadTokens + memSummaryTok + Math.ceil(winChars / 3.8);

      let turnTok: number;
      if (measuredIn && measuredIn > 0) {
        turnTok = measuredIn;
        lastAnchorTotalTok = measuredIn + outTok;
        deltaCharsSinceAnchor = 0;
      } else if (lastAnchorTotalTok > 0) {
        // Provider hat bei diesem Zug kein inputTokens geliefert -> letzten echten Messwert + Zug-Delta fortführen!
        turnTok = lastAnchorTotalTok + Math.ceil(deltaCharsSinceAnchor / 3.8);
        lastAnchorTotalTok = turnTok + outTok;
        deltaCharsSinceAnchor = 0;
      } else {
        turnTok = windowedEstTok;
        lastAnchorTotalTok = turnTok + outTok;
        deltaCharsSinceAnchor = 0;
      }

      points.push({
        id: m.id,
        turnLabel: `Zug #${turnNr}`,
        tokens: turnTok,
        ctxPct: (turnTok / maxCtxTokens) * 100,
      });
    }

    let trailingUserTok = 0;
    for (let i = rawMsgs.length - 1; i >= 0; i--) {
      if (rawMsgs[i]?.role === 'assistant') break;
      trailingUserTok += Math.ceil((msgCharsList[i] ?? 0) / 3.8);
    }

    const recentSlice = msgCharsList.slice(-Math.max(1, winSize));
    const dietedWinChars = recentSlice.reduce((s, c, idx) => {
      const isRecentTail = idx >= recentSlice.length - 4;
      const eff = !isRecentTail && c > 3800 ? 1880 : c;
      return s + eff;
    }, 0);
    const fallbackWinChars = Math.min(88_000, dietedWinChars);
    const realisticCeilingTok =
      systemIndexTokens + toolOverheadTokens + memSummaryTok + Math.ceil(fallbackWinChars / 3.8) + trailingUserTok;
    const effectiveAnchorTok =
      lastAnchorTotalTok > 0 && lastAnchorTotalTok <= realisticCeilingTok * 1.85
        ? lastAnchorTotalTok
        : 0;
    const baseConvTok =
      effectiveAnchorTok > 0
        ? Math.max(0, effectiveAnchorTok + trailingUserTok - systemIndexTokens - toolOverheadTokens)
        : memSummaryTok + Math.ceil(fallbackWinChars / 3.8);

    return { historyPoints: points, conversationTokens: baseConvTok };
  }, [activeConversation?.messages, activeConversation?.memory, maxCtxTokens, toolOverheadTokens]);

  const totalEstimatedTokens =
    systemIndexTokens + toolOverheadTokens + conversationTokens + draftTokens;
  const exactPct = (totalEstimatedTokens / maxCtxTokens) * 100;
  const displayPct =
    exactPct > 0 && exactPct < 1 ? '<1' : String(Math.min(100, Math.round(exactPct)));

  // NUR echte Züge + optionaler Live-Entwurf (wenn wirklich Text/Anhang im Eingabefeld liegt -> 0 Dopplung!)
  const activeSeries: TurnBarPoint[] = useMemo(() => {
    if (hasActiveDraft) {
      return [
        ...historyPoints,
        {
          id: '__draft__',
          turnLabel: 'Entwurf',
          tokens: totalEstimatedTokens,
          ctxPct: exactPct,
          isLiveDraft: true,
        },
      ];
    }
    if (historyPoints.length > 0) {
      return historyPoints;
    }
    return [
      {
        id: '__base__',
        turnLabel: 'Start',
        tokens: totalEstimatedTokens,
        ctxPct: exactPct,
        isLiveDraft: true,
      },
    ];
  }, [historyPoints, hasActiveDraft, totalEstimatedTokens, exactPct]);

  // 12 feste Laufband-Plätze: Neue Balken kommen rechts rein und schieben ältere nach links!
  const miniTrackBars: TurnBarPoint[] = useMemo(() => {
    const tail = activeSeries.slice(-MINI_TRACK_SLOTS);
    const padCount = Math.max(0, MINI_TRACK_SLOTS - tail.length);
    const pads: TurnBarPoint[] = Array.from({ length: padCount }, (_, i) => ({
      id: `__empty_${i}`,
      turnLabel: '',
      tokens: 0,
      ctxPct: 0,
      isEmptySlot: true,
    }));
    return [...pads, ...tail];
  }, [activeSeries]);

  const popoverBars = activeSeries.slice(-24);

  const miniPeakTokens = useMemo(
    () => Math.max(6_000, ...activeSeries.slice(-MINI_TRACK_SLOTS).map((b) => b.tokens)),
    [activeSeries]
  );
  const popPeakTokens = useMemo(
    () => Math.max(6_000, ...popoverBars.map((b) => b.tokens)),
    [popoverBars]
  );

  const calcBarPx = (tokens: number, peak: number, minPx: number, maxPx: number): number => {
    const ratio = Math.max(0, Math.min(1, tokens / (peak * 1.05)));
    return Math.round(minPx + ratio * (maxPx - minPx));
  };

  const barColorClass = (b: TurnBarPoint, isLastReal: boolean) => {
    if (b.isEmptySlot) return 'bg-black/15 dark:bg-white/18 opacity-45';
    if (b.ctxPct >= 85) return 'bg-rose-500';
    if (b.ctxPct >= 60) return 'bg-amber-500';
    if (b.isLiveDraft) return 'bg-amber-400 dark:bg-amber-300';
    if (isLastReal) return 'bg-[var(--lumina-accent)] opacity-100';
    return 'bg-[var(--lumina-accent)] opacity-70';
  };

  const activeMusicians = defaultKiOrchesterRegistry
    .gibHauptberufe()
    .filter((hb) => hb.id !== 'hb.dirigent' && Boolean(hb.gibEffektivesModell().trim())).length;

  return (
    <div ref={rootRef} className="relative inline-flex items-center shrink-0">
      <button
        type="button"
        data-shape="pill"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        title={`${tooltip} (~${formatTok(totalEstimatedTokens)} / ${formatTok(maxCtxTokens)} Tok.)`}
        className="mx-btn whitespace-nowrap h-6 inline-flex items-center gap-1.5 px-2.5 py-0.5 transition-all active:scale-95 cursor-pointer"
      >
        <Backpack className="w-3 h-3 text-[var(--lumina-accent-text)] shrink-0" />
        <span
          className="inline-flex items-end gap-[2px] h-[13px] px-0.5 border-b border-black/15 dark:border-white/20"
          aria-hidden="true"
        >
          {miniTrackBars.map((b, idx) => {
            const isLast = idx === miniTrackBars.length - 1;
            const hPx = b.isEmptySlot ? 2 : calcBarPx(b.tokens, miniPeakTokens, 3, 12);
            return (
              <span
                key={b.id}
                style={{ height: `${hPx}px` }}
                className={`w-[2.5px] rounded-t-[1px] transition-all duration-300 ${barColorClass(
                  b,
                  isLast
                )}`}
              />
            );
          })}
        </span>
        <span
          className={`text-[10px] font-mono font-bold tabular-nums leading-none ${
            exactPct >= 85
              ? 'text-rose-500'
              : exactPct >= 60
              ? 'text-amber-500'
              : 'opacity-85'
          }`}
        >
          {displayPct}%
        </span>
      </button>

      {open && (
        <div className="mx-card absolute bottom-full mb-2 right-0 z-50 w-80 sm:w-96 rounded-2xl p-3 text-left text-xs shadow-xl border border-[var(--mx-card-border,rgba(128,128,128,0.22))]">
          <div className="flex items-center justify-between gap-2 pb-1.5 mb-2 border-b border-[var(--mx-card-border,rgba(128,128,128,0.16))]">
            <span className="font-semibold flex items-center gap-1.5">
              <Backpack className="w-3.5 h-3.5 text-[var(--lumina-accent-text)]" />
              <span>{label}</span>
            </span>
            <span className="font-mono text-[11px] opacity-80">
              ~{formatTok(totalEstimatedTokens)} / {formatTok(maxCtxTokens)} Tok.
            </span>
          </div>

          <div className="mb-2.5 rounded-xl bg-black/[0.04] dark:bg-white/[0.05] px-2.5 pt-2 pb-1.5">
            <div className="flex items-center justify-between text-[9.5px] opacity-60 font-mono mb-1">
              <span>← älter · Spitze ~{formatTok(popPeakTokens)} · neuer →</span>
              <span>Max {formatTok(maxCtxTokens)}</span>
            </div>
            <div className="h-[54px] flex items-end justify-end gap-[3px] border-b border-black/15 dark:border-white/15 pb-[1px]">
              {popoverBars.map((b, idx) => {
                const isLast = idx === popoverBars.length - 1;
                return (
                  <div
                    key={b.id}
                    title={`${b.turnLabel}: ~${formatTok(b.tokens)} Tok. (${Math.max(
                      1,
                      Math.round(b.ctxPct)
                    )}% von ${formatTok(maxCtxTokens)})`}
                    style={{ height: `${calcBarPx(b.tokens, popPeakTokens, 5, 52)}px` }}
                    className={`flex-1 min-w-[4px] max-w-[10px] rounded-t-[2px] transition-all ${barColorClass(
                      b,
                      isLast
                    )}`}
                  />
                );
              })}
            </div>
            <div className="mt-1 flex items-center justify-between text-[9.5px] opacity-65 font-mono">
              <span>
                {historyPoints.length > 0
                  ? `${historyPoints.length} Antworten${hasActiveDraft ? ' + Entwurf' : ''}`
                  : 'Neuer Chat'}
              </span>
              <span>Belegt: {displayPct}%</span>
            </div>
          </div>

          <ul className="space-y-1 text-[11px]">
            <li className="flex items-center justify-between">
              <span className="opacity-80">💬 Gespräch & Gedächtnis</span>
              <span className="font-mono font-semibold">~{formatTok(conversationTokens)}</span>
            </li>
            <li className="flex items-center justify-between">
              <span className="opacity-80">📚 Spar-Index (Ü-DB & To-Dos)</span>
              <span className="font-mono">~{formatTok(systemIndexTokens)}</span>
            </li>
            <li className="flex items-center justify-between">
              <span className="opacity-80">✍️ Entwurf & Anhänge ({attachmentCount})</span>
              <span className="font-mono">~{formatTok(draftTokens)}</span>
            </li>
            <li className="flex items-center justify-between">
              <span className="opacity-80">🧰 Werkzeuge (Bibliothekar/Orchester)</span>
              <span className="font-mono">~{formatTok(toolOverheadTokens)}</span>
            </li>
            <li className="flex items-center justify-between pt-1 border-t border-[var(--mx-card-border,rgba(128,128,128,0.14))]">
              <span className="opacity-80">🎻 Bereite 0-€-Orchester-Musiker</span>
              <span className="font-mono font-semibold">{activeMusicians}</span>
            </li>
            <li className="pt-1 border-t border-[var(--mx-card-border,rgba(128,128,128,0.14))] space-y-0.5">
              <div className="opacity-75 text-[10px]">🎯 Aktives Modell</div>
              <div className="font-mono text-[11px] font-semibold break-all leading-snug">{activeModel}</div>
            </li>
          </ul>
        </div>
      )}
    </div>
  );
};
