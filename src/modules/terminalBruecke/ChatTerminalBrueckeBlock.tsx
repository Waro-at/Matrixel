import React, { useEffect, useState } from 'react';
import { Lock, Play, Send, Terminal, Unlock } from 'lucide-react';
import {
  terminalBrueckeClient,
  type TerminalLaufErgebnis,
} from './TerminalBrueckeClient';

const SHELL_SPRACHEN = new Set(['bash', 'sh', 'shell', 'zsh', 'console']);

export function istAusfuehrbareShellSprache(lang?: string): boolean {
  if (!lang) return false;
  return SHELL_SPRACHEN.has(lang.trim().toLowerCase());
}

interface BlockZustand {
  zeigeBestaetigung: boolean;
  laeuft: boolean;
  ergebnis: TerminalLaufErgebnis | null;
  fehler: string | null;
}

declare global {
  interface Window {
    __mxTermBridgeStore?: Map<string, BlockZustand>;
    __mxIsAiGenerating?: boolean;
  }
}

function holeStore(): Map<string, BlockZustand> {
  if (typeof window === 'undefined') return new Map();
  if (!window.__mxTermBridgeStore) {
    window.__mxTermBridgeStore = new Map<string, BlockZustand>();
  }
  return window.__mxTermBridgeStore;
}

function baueKey(lang: string | undefined, code: string): string {
  return `mx.tb.${lang || 'sh'}::${code.length}::${code.slice(0, 80)}::${code.slice(-60)}`;
}

function leseZustand(key: string): BlockZustand {
  const store = holeStore();
  const mem = store.get(key);
  if (mem) return mem;
  try {
    const raw = sessionStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw) as TerminalLaufErgebnis;
      return { zeigeBestaetigung: false, laeuft: false, ergebnis: parsed, fehler: null };
    }
  } catch {}
  return { zeigeBestaetigung: false, laeuft: false, ergebnis: null, fehler: null };
}

function schreibeZustand(key: string, patch: Partial<BlockZustand>): void {
  const next = { ...leseZustand(key), ...patch };
  holeStore().set(key, next);
  if (next.ergebnis) {
    try {
      sessionStorage.setItem(key, JSON.stringify(next.ergebnis));
    } catch {}
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('mx-term-bridge-update'));
  }
}

export const ChatTerminalBrueckeBlock: React.FC<{ language?: string; code: string }> = ({
  language,
  code,
}) => {
  const blockKey = baueKey(language, code);
  const [, setTick] = useState(0);
  const [angehaengtHinweis, setAngehaengtHinweis] = useState(false);
  const [kiSchreibt, setKiSchreibt] = useState<boolean>(
    () => typeof window !== 'undefined' && Boolean(window.__mxIsAiGenerating)
  );

  useEffect(() => {
    const rerender = () => setTick((n) => n + 1);
    const onGenChange = () => setKiSchreibt(Boolean(window.__mxIsAiGenerating));
    window.addEventListener('mx-term-bridge-update', rerender);
    window.addEventListener('mx-ai-generating-change', onGenChange);
    const unsubClient = terminalBrueckeClient.abonniere(rerender);
    return () => {
      window.removeEventListener('mx-term-bridge-update', rerender);
      window.removeEventListener('mx-ai-generating-change', onGenChange);
      unsubClient();
    };
  }, []);

  // Holt laufende oder während eines Vite-Reloads fertiggestellte Jobs automatisch vom Server ab
  useEffect(() => {
    if (!istAusfuehrbareShellSprache(language)) return;
    let aktiv = true;
    let timer: number | undefined;

    const pruefeServerJob = async () => {
      const lokal = leseZustand(blockKey);
      if (lokal.ergebnis && !lokal.laeuft) return;
      const job = await terminalBrueckeClient.frageJobAb(blockKey);
      if (!aktiv || !job) return;
      if (job.status === 'running') {
        schreibeZustand(blockKey, { laeuft: true, fehler: null });
        timer = window.setTimeout(() => void pruefeServerJob(), 650);
      } else if (job.status === 'done' && job.ergebnis) {
        schreibeZustand(blockKey, { laeuft: false, ergebnis: job.ergebnis, fehler: null });
      }
    };

    void pruefeServerJob();
    return () => {
      aktiv = false;
      if (timer) window.clearTimeout(timer);
    };
  }, [blockKey, language]);

  if (!istAusfuehrbareShellSprache(language)) return null;

  const { zeigeBestaetigung, laeuft, ergebnis, fehler } = leseZustand(blockKey);
  const ziel = terminalBrueckeClient.ziel;
  const piSsh = terminalBrueckeClient.piSsh;
  const schlossOffen = terminalBrueckeClient.schlossOffen;
  const diagnose = terminalBrueckeClient.pruefeBefehl(code);

  const starteAusfuehrung = async () => {
    schreibeZustand(blockKey, { zeigeBestaetigung: false, laeuft: true, fehler: null });
    try {
      const erg = await terminalBrueckeClient.fuehreAus(code, { jobKey: blockKey });
      schreibeZustand(blockKey, { laeuft: false, ergebnis: erg });
    } catch (err) {
      const nachPruefung = await terminalBrueckeClient.frageJobAb(blockKey);
      if (nachPruefung?.status === 'done' && nachPruefung.ergebnis) {
        schreibeZustand(blockKey, { laeuft: false, ergebnis: nachPruefung.ergebnis, fehler: null });
        return;
      }
      schreibeZustand(blockKey, {
        laeuft: false,
        fehler: err instanceof Error ? err.message : 'Verbindung kurz unterbrochen (bitte 1s warten)',
      });
    }
  };

  const klickAusfuehren = () => {
    if (kiSchreibt || laeuft) return;
    if (!schlossOffen || diagnose.kritisch) {
      schreibeZustand(blockKey, { zeigeBestaetigung: true });
      return;
    }
    void starteAusfuehrung();
  };

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      className="border-t border-black/8 dark:border-white/10 bg-black/[0.03] dark:bg-white/[0.03] px-3.5 py-2 text-xs space-y-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 font-semibold text-[#444746] dark:text-[#C4C7C5]">
            <Terminal className="w-3.5 h-3.5" />
            <span>Terminal-Brücke:</span>
          </span>
          <button
            type="button"
            onClick={() => {
              terminalBrueckeClient.ziel = 'local';
            }}
            className={`rounded-lg px-2 py-1 font-medium transition-colors ${
              ziel === 'local'
                ? 'bg-[var(--lumina-accent)] text-white'
                : 'bg-black/5 dark:bg-white/8 text-[#444746] dark:text-[#C4C7C5]'
            }`}
          >
            💻 PC
          </button>
          <button
            type="button"
            onClick={() => {
              terminalBrueckeClient.ziel = 'pi-ssh';
            }}
            className={`rounded-lg px-2 py-1 font-medium transition-colors ${
              ziel === 'pi-ssh'
                ? 'bg-rose-600 text-white'
                : 'bg-black/5 dark:bg-white/8 text-[#444746] dark:text-[#C4C7C5]'
            }`}
          >
            🍓 Raspberry Pi
          </button>
          {ziel === 'pi-ssh' && (
            <input
              type="text"
              value={piSsh}
              onChange={(e) => {
                terminalBrueckeClient.piSsh = e.target.value;
              }}
              placeholder="pi@192.168.0.145"
              className="rounded-lg border border-black/15 dark:border-white/15 bg-white dark:bg-[#161718] px-2 py-0.5 font-mono text-[11px] w-36 text-[#1F1F1F] dark:text-[#E3E3E3]"
            />
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              terminalBrueckeClient.schlossOffen = !schlossOffen;
            }}
            className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 font-medium border ${
              schlossOffen
                ? 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                : 'border-emerald-600/35 bg-emerald-600/10 text-emerald-800 dark:text-emerald-300'
            }`}
          >
            {schlossOffen ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
            <span>{schlossOffen ? '🔓 1-Klick' : '🔒 Schloss'}</span>
          </button>

          <button
            type="button"
            disabled={laeuft || kiSchreibt}
            onClick={klickAusfuehren}
            title={
              kiSchreibt
                ? 'Wartet, bis die KI ihre Antwort fertiggeschrieben hat'
                : 'Befehl jetzt ausführen'
            }
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 disabled:cursor-not-allowed px-2.5 py-1 font-semibold text-white shadow-xs transition-colors"
          >
            <Play className="w-3.5 h-3.5" />
            <span>{kiSchreibt ? '⏳ KI schreibt…' : laeuft ? 'Läuft…' : 'Ausführen'}</span>
          </button>
        </div>
      </div>

      {zeigeBestaetigung && (
        <div
          className={`rounded-xl p-2.5 border space-y-1.5 ${
            diagnose.kritisch
              ? 'border-red-500/50 bg-red-500/10 text-red-700 dark:text-red-300'
              : 'border-amber-500/40 bg-amber-500/10 text-[#1F1F1F] dark:text-[#E3E3E3]'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold">
              {diagnose.kritisch
                ? `⚠️ Kritischer Systembefehl „${diagnose.trefferWort}“ in Zeile ${diagnose.zeileNr} erkannt!`
                : `🔒 Befehl auf ${ziel === 'pi-ssh' ? `🍓 ${piSsh}` : '💻 lokalem PC (~/Matrixel)'} ausführen?`}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => schreibeZustand(blockKey, { zeigeBestaetigung: false })}
                className="rounded-lg px-2.5 py-1 bg-black/10 dark:bg-white/10 font-medium"
              >
                Abbrechen
              </button>
              <button
                type="button"
                onClick={() => void starteAusfuehrung()}
                className="rounded-lg px-2.5 py-1 bg-emerald-600 text-white font-semibold"
              >
                ✅ Ja, jetzt starten
              </button>
            </div>
          </div>
          <div className="rounded-lg bg-black/10 dark:bg-black/35 px-2.5 py-1 font-mono text-[11px] break-all">
            $ {diagnose.kritisch ? diagnose.zeilenVorschau : diagnose.kurzBefehl}
          </div>
        </div>
      )}

      {fehler && (
        <div className="rounded-xl border border-red-500/35 bg-red-500/10 px-3 py-2 text-red-600 dark:text-red-300">
          ⚠️ {fehler}
        </div>
      )}

      {ergebnis && (
        <div className="rounded-xl border border-black/12 dark:border-white/12 bg-[#111315] text-[#E3E3E3] p-2.5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-1.5">
            <span className="font-mono text-[11px]">
              {ergebnis.ok ? '🟢' : '🔴'} EXIT {ergebnis.exitCode ?? '?'} · {ergebnis.durationMs}ms ·{' '}
              {ergebnis.cwd}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  const ok = terminalBrueckeClient.haengeAnChatAn(
                    terminalBrueckeClient.formatiereFuerChat(ergebnis),
                    false
                  );
                  if (ok) {
                    setAngehaengtHinweis(true);
                    window.setTimeout(() => setAngehaengtHinweis(false), 1400);
                  }
                }}
                className="rounded-lg bg-white/10 hover:bg-white/20 px-2 py-0.5 text-[11px] font-medium transition-colors"
              >
                {angehaengtHinweis ? '✅ Im Chat-Feld!' : '📥 An Chat anhängen'}
              </button>
              <button
                type="button"
                onClick={() =>
                  terminalBrueckeClient.haengeAnChatAn(
                    terminalBrueckeClient.formatiereFuerChat(ergebnis),
                    true
                  )
                }
                className="inline-flex items-center gap-1 rounded-lg bg-[var(--lumina-accent)] px-2.5 py-0.5 text-[11px] font-semibold text-white"
              >
                <Send className="w-3 h-3" />
                <span>Anhängen & Senden</span>
              </button>
            </div>
          </div>
          <pre className="max-h-60 overflow-y-auto whitespace-pre-wrap font-mono text-[11px] leading-relaxed">
            {[ergebnis.stdout, ergebnis.stderr ? `[STDERR]\n${ergebnis.stderr}` : '']
              .filter(Boolean)
              .join('\n') || '(Befehl ohne Textausgabe beendet)'}
          </pre>
        </div>
      )}
    </div>
  );
};
