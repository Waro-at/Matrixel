import React from 'react';
import { ArrowRight, Check, ExternalLink, Headphones, Sparkles } from 'lucide-react';
import { parseHebammeActions, triggerChoicePrompt, triggerHebammeDoor, type HebammeDoorId } from './hebammeService';

const DOOR_LABELS: Record<HebammeDoorId, string> = {
  modelle: '⚙️ Modelle & Anbieter öffnen',
  'lokale-ki': '🖥️ Lokale Heim-KI (Ollama) öffnen',
  verhalten: '⚙️ Einstellungen → Verhalten öffnen',
  vorlesen: '⚙️ Sprachausgabe-Schalter im Menü zeigen',
  'audio-begruessung': '⚙️ Audio-Begrüßung im Menü zeigen',
  zoom: '🔍 Schrift- & Ansichtsgröße zeigen',
  ansicht: '✨ Einfach- / Voll-Modus zeigen',
  daten: '🛡️ App & Daten öffnen',
  tresor: '🔐 E2EE-Tresor zeigen',
  sync: '☁️ Geräte-Synchronisation zeigen',
  konferenz: '👥 Konferenz-Einstellungen öffnen',
  werkbank: '🔧 Code-Werkbank rechts aufklappen',
  gedächtnis: '🧠 Gedächtnis-Inspektor öffnen',
  profil: '👤 Mein Profil öffnen',
};

export const HebammeMessageActions: React.FC<{ rawContent: string; isStreaming?: boolean }> = ({ rawContent, isStreaming }) => {
  if (isStreaming || !rawContent) return null;
  const low = rawContent.toLowerCase();
  const hasActionTag = low.includes('[tür:') || low.includes('[tuer:') || low.includes('[wahl:') || low.includes('[ip:');
  if (!hasActionTag) return null;

  const { doors, choices, ollamaUrl } = parseHebammeActions(rawContent);
  if (doors.length === 0 && choices.length === 0 && !ollamaUrl) return null;

  return (
    <div className="mt-3.5 pt-3 border-t border-black/8 dark:border-white/10 space-y-3.5">
      {(doors.length > 0 || ollamaUrl) && (
        <div className="flex flex-wrap items-center gap-2">
          {ollamaUrl && (
            <button type="button" onClick={() => triggerHebammeDoor({ door: 'lokale-ki', ollamaUrlToApply: ollamaUrl, bannerText: '✓ Server-Adresse ' + ollamaUrl + ' wurde eingetragen!' })} className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--lumina-accent)] text-white px-3 py-1.5 text-xs font-semibold hover:opacity-90 active:scale-95 transition-all cursor-pointer shadow-xs">
              <Check className="w-3.5 h-3.5 shrink-0" />
              <span>{ollamaUrl} eintragen & zeigen</span>
            </button>
          )}
          {doors.map((door) => door === 'gedächtnis' ? (
            <React.Fragment key={door}>
              <button type="button" onClick={() => triggerHebammeDoor({ door: 'gedächtnis', startTour: true })} className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--lumina-accent)]/45 bg-[var(--lumina-accent-soft)]/45 hover:bg-[var(--lumina-accent-soft)]/75 text-[#1F1F1F] dark:text-[#E3E3E3] px-3 py-1.5 text-xs font-semibold transition-all active:scale-95 cursor-pointer">
                <Headphones className="w-3.5 h-3.5 text-[var(--lumina-accent-text)] shrink-0" />
                <span>Gedächtnis-Inspektor mit Führung öffnen</span>
              </button>
              <button type="button" onClick={() => triggerHebammeDoor({ door: 'gedächtnis' })} className="inline-flex items-center gap-1 rounded-xl border border-black/12 dark:border-white/14 bg-white/70 dark:bg-white/5 hover:bg-black/5 dark:hover:bg-white/10 text-[#4B5563] dark:text-[#C4C7C5] px-2.5 py-1.5 text-xs font-medium transition-all cursor-pointer">
                <span>Nur öffnen</span><ExternalLink className="w-3 h-3 opacity-70 shrink-0" />
              </button>
            </React.Fragment>
          ) : (
            <button key={door} type="button" onClick={() => triggerHebammeDoor({ door })} className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--lumina-accent)]/40 bg-[var(--lumina-accent-soft)]/35 hover:bg-[var(--lumina-accent-soft)]/65 text-[#1F1F1F] dark:text-[#E3E3E3] px-3 py-1.5 text-xs font-semibold transition-all active:scale-95 cursor-pointer">
              <span>{DOOR_LABELS[door] || door}</span><ExternalLink className="w-3 h-3 opacity-75 shrink-0" />
            </button>
          ))}
        </div>
      )}
      {choices.length > 0 && (
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1 text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6]">
            <Sparkles className="w-3 h-3 text-[var(--lumina-accent-text)]" />
            <span>Wähle ein Thema per Klick – oder frag einfach frei im Chat:</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {choices.map((c) => (
              <button key={c} type="button" onClick={() => triggerChoicePrompt(c)} className="inline-flex items-center gap-1.5 rounded-full border border-black/12 dark:border-white/14 bg-white/80 dark:bg-[#1E1F20]/90 hover:border-[var(--lumina-accent)] hover:bg-[var(--lumina-accent-soft)]/30 px-3 py-1.5 text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3] transition-all active:scale-95 cursor-pointer">
                <span>{c}</span><ArrowRight className="w-3 h-3 opacity-65 shrink-0" />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
