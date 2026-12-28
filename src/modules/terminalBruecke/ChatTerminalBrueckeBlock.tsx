import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Clock, Loader2, Lock, Play, Send, Square, Terminal, Unlock } from 'lucide-react';
import { MxSelect, type MxSelectOption } from '../../core/ui/MxSelect';
import {
  terminalBrueckeClient,
  type TerminalLaufErgebnis,
} from './TerminalBrueckeClient';

const SHELL_SPRACHEN = new Set(['bash', 'sh', 'shell', 'zsh', 'console']);

const TERMINAL_TIMEOUT_OPTIONS: MxSelectOption[] = [
  { value: '300', label: '5 Minuten (300 s)', shortLabel: '5 Min' },
  { value: '900', label: '15 Minuten (900 s · Standard)', shortLabel: '15 Min' },
  { value: '1800', label: '30 Minuten (1800 s · Maximum)', shortLabel: '30 Min' },
];

const TOOL_ROUNDS_OPTIONS: MxSelectOption[] = [
  { value: '10', label: '10 KI-Runden (Sparsam)', shortLabel: '10 Rnd' },
  { value: '25', label: '25 KI-Runden (Standard)', shortLabel: '25 Rnd' },
  { value: '40', label: '40 KI-Runden (Maximum)', shortLabel: '40 Rnd' },
];

export function istAusfuehrbareShellSprache(lang?: string): boolean {
  if (!lang) return false;
  return SHELL_SPRACHEN.has(lang.trim().toLowerCase());
}

interface BlockZustand {
  zeigeBestaetigung: boolean;
  laeuft: boolean;
  startMs: number | null;
  liveText: string;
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
      return {
        zeigeBestaetigung: false,
        laeuft: false,
        startMs: null,
        liveText: '',
        ergebnis: parsed,
        fehler: null,
      };
    }
  } catch {}
  return {
    zeigeBestaetigung: false,
    laeuft: false,
    startMs: null,
    liveText: '',
    ergebnis: null,
    fehler: null,
  };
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
  const livePreRef = useRef<HTMLPreElement | null>(null);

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
      terminalBrueckeClient.widerrufeEinmalFreigabe(blockKey);
    };
  }, [blockKey]);

  const zustand = leseZustand(blockKey);
  const { zeigeBestaetigung, laeuft, startMs, liveText, ergebnis, fehler } = zustand;

  // Live-Ausgabe-Polling alle 400ms während der Befehl läuft (+ Job-Recovery nach Reload)
  useEffect(() => {
    if (!istAusfuehrbareShellSprache(language)) return;
    let aktiv = true;
    let timer: number | undefined;

    const holeLiveStatus = async () => {
      const lokal = leseZustand(blockKey);
      if (lokal.ergebnis && !lokal.laeuft) return;
      const job = await terminalBrueckeClient.frageJobAb(blockKey);
      if (!aktiv || !job) {
        if (lokal.laeuft) {
          timer = window.setTimeout(() => void holeLiveStatus(), 450);
        }
        return;
      }
      if (job.status === 'running') {
        const kombiniert = [
          job.liveStdout || '',
          job.liveStderr ? `[STDERR]\n${job.liveStderr}` : '',
        ]
          .filter(Boolean)
          .join('\n');
        schreibeZustand(blockKey, {
          laeuft: true,
          startMs: lokal.startMs ?? job.startedAt ?? Date.now(),
          liveText: kombiniert,
          fehler: null,
        });
        timer = window.setTimeout(() => void holeLiveStatus(), 400);
      } else if (job.status === 'done' && job.ergebnis) {
        schreibeZustand(blockKey, {
          laeuft: false,
          startMs: null,
          ergebnis: job.ergebnis,
          fehler: null,
        });
      }
    };

    void holeLiveStatus();
    return () => {
      aktiv = false;
      if (timer) window.clearTimeout(timer);
    };
  }, [blockKey, language, laeuft]);

  // Automatisches Mitscrollen ans untere Ende der Live-Ausgabe
  useEffect(() => {
    if (laeuft && livePreRef.current) {
      livePreRef.current.scrollTop = livePreRef.current.scrollHeight;
    }
  }, [laeuft, liveText]);

  // Live-Stoppuhr (alle 200ms)
  useEffect(() => {
    if (!laeuft) return;
    const iv = window.setInterval(() => setTick((n) => n + 1), 200);
    return () => window.clearInterval(iv);
  }, [laeuft]);

  if (!istAusfuehrbareShellSprache(language)) return null;

  const ziel = terminalBrueckeClient.ziel;
  const piSsh = terminalBrueckeClient.piSsh;
  const timeoutSek = terminalBrueckeClient.timeoutSekunden;
  const timeoutKurz = `${Math.max(1, Math.round((timeoutSek || 900) / 60))}m`;
  const chatDauerOffen = terminalBrueckeClient.istChatAutopilotFreigegeben(terminalBrueckeClient.aktiverChatId);
  const einmalOffen = terminalBrueckeClient.istBlockEinmalFrei(blockKey);
  const schlossOffen = chatDauerOffen || einmalOffen;
  const diagnose = terminalBrueckeClient.pruefeBefehl(code);
  const laufSekunden = startMs ? Math.max(0.1, (Date.now() - startMs) / 1000).toFixed(1) : '0.1';

  const starteAusfuehrung = async () => {
    terminalBrueckeClient.widerrufeEinmalFreigabe(blockKey);
    schreibeZustand(blockKey, {
      zeigeBestaetigung: false,
      laeuft: true,
      startMs: Date.now(),
      liveText: '',
      ergebnis: null,
      fehler: null,
    });
    try {
      const erg = await terminalBrueckeClient.fuehreAus(code, { jobKey: blockKey });
      schreibeZustand(blockKey, { laeuft: false, startMs: null, ergebnis: erg });
    } catch (err) {
      const nachPruefung = await terminalBrueckeClient.frageJobAb(blockKey);
      if (nachPruefung?.status === 'done' && nachPruefung.ergebnis) {
        schreibeZustand(blockKey, {
          laeuft: false,
          startMs: null,
          ergebnis: nachPruefung.ergebnis,
          fehler: null,
        });
        return;
      }
      schreibeZustand(blockKey, {
        laeuft: false,
        startMs: null,
        fehler:
          err instanceof Error ? err.message : 'Verbindung kurz unterbrochen (bitte 1s warten)',
      });
    }
  };

  const klickAusfuehren = () => {
    if (kiSchreibt || laeuft) return;
    const darfOhneRueckfrage = chatDauerOffen || terminalBrueckeClient.verbraucheEinmalFreigabe(blockKey);
    if (!darfOhneRueckfrage || diagnose.kritisch) {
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
            disabled={laeuft}
            onClick={() => {
              terminalBrueckeClient.ziel = 'local';
            }}
            className={`rounded-lg px-2 py-1 font-medium transition-colors disabled:opacity-50 ${
              ziel === 'local'
                ? 'bg-[var(--lumina-accent)] text-white'
                : 'bg-black/5 dark:bg-white/8 text-[#444746] dark:text-[#C4C7C5]'
            }`}
          >
            💻 PC
          </button>
          <button
            type="button"
            disabled={laeuft}
            onClick={() => {
              terminalBrueckeClient.ziel = 'pi-ssh';
            }}
            className={`rounded-lg px-2 py-1 font-medium transition-colors disabled:opacity-50 ${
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
              disabled={laeuft}
              value={piSsh}
              onChange={(e) => {
                terminalBrueckeClient.piSsh = e.target.value;
              }}
              placeholder="matrixel@192.168.0.145"
              className="rounded-lg border border-black/15 dark:border-white/15 bg-white dark:bg-[#161718] px-2 py-0.5 font-mono text-[11px] w-40 text-[#1F1F1F] dark:text-[#E3E3E3]"
            />
          )}
          <MxSelect
            value={String(timeoutSek)}
            onChange={(val) => {
              terminalBrueckeClient.timeoutSekunden = Number(val);
            }}
            options={TERMINAL_TIMEOUT_OPTIONS}
            leadingIcon={<Clock className="w-3 h-3" />}
            compact
            disabled={laeuft}
            triggerTooltip="Maximale Laufzeit für Terminal-Befehle (max. 30 Min, jederzeit per Stopp abbrechbar)"
          />
          <MxSelect
            value={String(terminalBrueckeClient.maxToolRunden)}
            onChange={(val) => {
              terminalBrueckeClient.maxToolRunden = Number(val);
            }}
            options={TOOL_ROUNDS_OPTIONS}
            compact
            disabled={laeuft}
            triggerTooltip="Maximale KI-Werkzeug-Runden pro Anfrage (danach automatische deutsche Zusammenfassung)"
          />
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={laeuft}
            onClick={() => {
              if (chatDauerOffen && terminalBrueckeClient.aktiverChatId) {
                terminalBrueckeClient.sperreAlleFreigaben(terminalBrueckeClient.aktiverChatId);
              } else {
                terminalBrueckeClient.schalteEinmalFreigabe(blockKey);
              }
            }}
            title={
              chatDauerOffen
                ? 'KI-Systemzugriff ist für diesen Chat dauerhaft offen – Klick sperrt sofort!'
                : 'Nur für 1 Ausführung freigeben – schnappt danach sofort wieder zu'
            }
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-medium border transition-colors disabled:opacity-50 ${
              schlossOffen
                ? 'border-amber-500/50 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                : 'border-black/15 dark:border-white/15 bg-black/5 dark:bg-white/8 text-[#444746] dark:text-[#C4C7C5]'
            }`}
          >
            {schlossOffen ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
            <span>{chatDauerOffen ? 'Chat frei' : einmalOffen ? '1× frei' : 'Nur 1×'}</span>
          </button>

          {laeuft && (
            <button
              type="button"
              onClick={() => void terminalBrueckeClient.brichJobAb(blockKey)}
              title="Laufenden Befehl sofort sauber stoppen"
              className="inline-flex items-center gap-1 rounded-lg bg-rose-600 hover:bg-rose-700 px-2.5 py-1 font-semibold text-white shadow-xs transition-colors"
            >
              <Square className="w-3 h-3 fill-current" />
              <span>Stopp</span>
            </button>
          )}

          <button
            type="button"
            disabled={laeuft || kiSchreibt}
            onClick={klickAusfuehren}
            title={
              kiSchreibt
                ? 'Wartet, bis die KI ihre Antwort fertiggeschrieben hat'
                : laeuft
                  ? 'Befehl arbeitet gerade – Live-Ausgabe unten!'
                  : 'Befehl jetzt ausführen'
            }
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 disabled:cursor-not-allowed px-2.5 py-1 font-semibold text-white shadow-xs transition-colors"
          >
            {laeuft ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
            <span>{kiSchreibt ? '⏳ KI schreibt…' : laeuft ? `Live (${laufSekunden}s)…` : 'Ausführen'}</span>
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

      {laeuft && (
        <div className="rounded-xl border border-amber-500/50 bg-[#111315] text-[#E3E3E3] p-2.5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-1.5">
            <div className="flex items-center gap-2 font-mono text-[11px] text-amber-300">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-400 shrink-0" />
              <span>
                📺 LIVE auf {ziel === 'pi-ssh' ? `🍓 ${piSsh}` : '💻 PC'} (Limit: {timeoutKurz}) ·{' '}
                <strong className="text-white">{laufSekunden} s</strong>
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                const hinweis = [
                  `[⏳ Terminal läuft seit ${laufSekunden}s auf ${ziel === 'pi-ssh' ? `🍓 ${piSsh}` : '💻 PC'}]`,
                  '```text',
                  liveText.slice(-3000) || '(wartet auf erste Ausgabezeile…)',
                  '```',
                ].join('\n');
                const ok = terminalBrueckeClient.haengeAnChatAn(hinweis, false);
                if (ok) {
                  setAngehaengtHinweis(true);
                  window.setTimeout(() => setAngehaengtHinweis(false), 1600);
                }
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-amber-500/45 bg-amber-500/15 hover:bg-amber-500/25 px-2 py-0.5 text-[11px] font-semibold text-amber-200 transition-colors"
            >
              <AlertTriangle className="w-3 h-3" />
              <span>{angehaengtHinweis ? '✅ Im Chat-Feld!' : 'Live-Stand ins Chat-Feld'}</span>
            </button>
          </div>
          <pre
            ref={livePreRef}
            className="max-h-56 overflow-y-auto whitespace-pre-wrap font-mono text-[11px] leading-relaxed text-emerald-200/95"
          >
            {liveText || '⏳ Befehl gestartet – warte auf erste Ausgabezeile…'}
          </pre>
        </div>
      )}

      {fehler && !laeuft && (
        <div className="rounded-xl border border-red-500/35 bg-red-500/10 px-3 py-2 text-red-600 dark:text-red-300">
          ⚠️ {fehler}
        </div>
      )}

      {!laeuft && ergebnis && (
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
