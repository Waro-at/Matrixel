import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ListTree, Search, X } from 'lucide-react';
import type { ChatMessage } from '../../types/chat';
import { chatSprungBus } from './ChatSprungBus';

export interface ChatPerlenZeitleisteProps {
  conversationId: string;
  messages: ChatMessage[];
  hasMoreOlderMessages: boolean;
  onLoadAllOlderMessages: (targetConvId?: string) => Promise<ChatMessage[]>;
}

interface KapitelKnoten {
  id: string;
  nummer: number;
  rolle: 'user' | 'model';
  kurzTitel: string;
  vollText: string;
  zeitText: string;
}

export const ChatPerlenZeitleiste: React.FC<ChatPerlenZeitleisteProps> = ({
  conversationId,
  messages,
  hasMoreOlderMessages,
  onLoadAllOlderMessages,
}) => {
  const [offen, setOffen] = useState(false);
  const [suchText, setSuchText] = useState('');
  const [aktuelleStationId, setAktuelleStationId] = useState<string | null>(null);
  const listeRef = useRef<HTMLDivElement | null>(null);

  const alleEintraege = useMemo<KapitelKnoten[]>(() => {
    const knoten: KapitelKnoten[] = [];
    messages.forEach((m, idx) => {
      const roh = (m.content || '').replace(/\s+/g, ' ').trim();
      if (!roh) return;
      const ts =
        (m as { createdAt?: number; timestamp?: number }).createdAt ??
        (m as { timestamp?: number }).timestamp;
      knoten.push({
        id: m.id,
        nummer: idx + 1,
        rolle: m.role === 'user' ? 'user' : 'model',
        kurzTitel: roh.length > 62 ? roh.slice(0, 62) + '…' : roh,
        vollText: roh,
        zeitText: ts
          ? new Date(ts).toLocaleTimeString('de-AT', { hour: '2-digit', minute: '2-digit' })
          : '',
      });
    });
    return knoten;
  }, [messages]);

  const kapitel = useMemo(
    () => alleEintraege.filter((k) => k.rolle === 'user'),
    [alleEintraege]
  );

  const gefilterteEintraege = useMemo(() => {
    const q = suchText.trim().toLowerCase();
    if (!q) return kapitel;
    return alleEintraege
      .filter((e) => e.vollText.toLowerCase().includes(q))
      .map((e) => {
        const pos = e.vollText.toLowerCase().indexOf(q);
        const start = Math.max(0, pos - 24);
        const ausschnitt =
          (start > 0 ? '…' : '') +
          e.vollText.slice(start, start + 76) +
          (start + 76 < e.vollText.length ? '…' : '');
        return { ...e, kurzTitel: ausschnitt };
      });
  }, [alleEintraege, kapitel, suchText]);

  const springeZu = (messageId: string, messageIndex?: number) => {
    chatSprungBus.springeZuNachricht({
      conversationId,
      messageId,
      messageIndex,
      suchBegriff: suchText.trim() || undefined,
    });
  };

  const springeZuNachrichtEins = async () => {
    if (hasMoreOlderMessages) {
      const alle = await onLoadAllOlderMessages(conversationId);
      const erste = alle[0] || messages[0];
      if (erste) {
        window.setTimeout(() => springeZu(erste.id, 0), 80);
      }
      return;
    }
    if (messages[0]) springeZu(messages[0].id, 0);
  };

  const springeAnsEnde = () => {
    const letzte = messages[messages.length - 1];
    if (letzte) springeZu(letzte.id, messages.length - 1);
  };

  useEffect(() => {
    if (!offen || kapitel.length === 0 || suchText.trim()) return;
    const ermittleSichtbareStation = (): string => {
      const mitteY = window.innerHeight * 0.5;
      let besteId = kapitel[kapitel.length - 1].id;
      let besterAbstand = Infinity;
      for (const k of kapitel) {
        const esc = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(k.id) : k.id;
        const dom = document.querySelector(`[data-mx-msg-id="${esc}"]`);
        if (!dom) continue;
        const r = dom.getBoundingClientRect();
        if (r.height <= 0) continue;
        const dist = Math.abs((r.top + r.bottom) / 2 - mitteY);
        if (dist < besterAbstand) {
          besterAbstand = dist;
          besteId = k.id;
        }
      }
      return besteId;
    };

    const zielId = ermittleSichtbareStation();
    setAktuelleStationId(zielId);
    const tmr = window.setTimeout(() => {
      const esc = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(zielId) : zielId;
      const eintrag = listeRef.current?.querySelector(`[data-toc-id="${esc}"]`);
      if (eintrag && 'scrollIntoView' in eintrag) {
        (eintrag as HTMLElement).scrollIntoView({ block: 'center' });
      } else if (listeRef.current) {
        listeRef.current.scrollTop = listeRef.current.scrollHeight;
      }
    }, 35);
    return () => window.clearTimeout(tmr);
  }, [offen, kapitel, suchText]);

  const perlenStichprobe = useMemo(() => {
    if (kapitel.length <= 16) return kapitel;
    const schritt = (kapitel.length - 1) / 15;
    const auswahl: KapitelKnoten[] = [];
    for (let i = 0; i < 16; i++) {
      auswahl.push(kapitel[Math.round(i * schritt)]);
    }
    return auswahl;
  }, [kapitel]);

  if (kapitel.length < 2) return null;

  return (
    <>
      <div
        data-mx-tint="toc-rail"
        className="hidden sm:flex absolute right-4 bottom-3 top-auto h-[78%] min-h-[150px] max-h-[calc(100%-24px)] z-30 flex-col items-center justify-between gap-1.5 py-2.5 px-1.5 rounded-full bg-black/20 dark:bg-black/45 backdrop-blur-md border border-white/15 shadow-lg overflow-hidden"
      >
        <button
          type="button"
          onClick={() => setOffen((v) => !v)}
          title="Inhaltsverzeichnis & Gesprächs-Suche"
          className="w-6 h-6 shrink-0 rounded-full flex items-center justify-center text-[var(--lumina-accent-text)] hover:bg-white/15 transition"
        >
          <ListTree className="w-3.5 h-3.5" />
        </button>

        <div className="flex flex-1 min-h-0 flex-col items-center justify-evenly gap-0.5 py-0.5 overflow-hidden">
          {perlenStichprobe.map((k) => (
            <button
              key={k.id}
              type="button"
              onClick={() => springeZu(k.id, k.nummer - 1)}
              title={`#${k.nummer}: ${k.kurzTitel}`}
              className="group relative flex items-center justify-center w-4 min-h-[7px] flex-1"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-current opacity-45 group-hover:opacity-100 group-hover:scale-150 group-hover:bg-[var(--lumina-accent)] transition-all" />
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => void springeZuNachrichtEins()}
          title="Ganz nach oben zu Nachricht #1"
          className="w-5 h-5 shrink-0 rounded-full flex items-center justify-center opacity-70 hover:opacity-100 hover:bg-white/15 text-[10px]"
        >
          <ArrowUp className="w-3 h-3" />
        </button>
        <button
          type="button"
          onClick={springeAnsEnde}
          title="Ganz nach unten zur neuesten Nachricht"
          className="w-5 h-5 shrink-0 rounded-full flex items-center justify-center opacity-70 hover:opacity-100 hover:bg-white/15 text-[10px]"
        >
          <ArrowDown className="w-3 h-3" />
        </button>
      </div>

      {offen && (
        <div
          data-mx-tint="toc"
          className="absolute right-12 top-2 bottom-2 my-auto h-fit max-h-[calc(100%-16px)] z-40 w-84 rounded-2xl border border-white/20 bg-slate-950/95 text-slate-100 shadow-2xl flex flex-col overflow-hidden backdrop-blur-xl"
        >
          <div className="px-3.5 py-2.5 border-b border-white/10 flex items-center justify-between gap-2">
            <div>
              <div className="text-xs font-bold">📿 Gesprächs-Stationen</div>
              <div className="text-[10px] text-slate-400">
                {suchText.trim()
                  ? `${gefilterteEintraege.length} Treffer im Gespräch`
                  : `${kapitel.length} Fragen · ${messages.length} Nachrichten geladen`}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOffen(false)}
              className="p-1 rounded-lg hover:bg-white/10"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Live-Suchfeld direkt in der Inhalts-Leiste */}
          <div className="px-3 pt-2 pb-1.5 border-b border-white/10 space-y-1.5">
            <div className="relative flex items-center">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 pointer-events-none" />
              <input
                type="text"
                autoComplete="off"
                value={suchText}
                onChange={(e) => setSuchText(e.target.value)}
                placeholder="Im Gespräch suchen (Fragen & KI)…"
                className="w-full rounded-xl bg-white/10 border border-white/15 pl-8 pr-7 py-1.5 text-xs text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-amber-400/70"
              />
              {suchText && (
                <button
                  type="button"
                  onClick={() => setSuchText('')}
                  className="absolute right-2 p-0.5 rounded-md text-slate-400 hover:text-white"
                  title="Suche leeren"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
            {suchText.trim() && hasMoreOlderMessages && (
              <button
                type="button"
                onClick={() => void onLoadAllOlderMessages(conversationId)}
                className="w-full rounded-lg bg-amber-400/15 hover:bg-amber-400/25 text-amber-200 px-2 py-1 text-[10px] font-semibold"
              >
                📚 Ältere Nachrichten dieses Gesprächs mitdurchsuchen
              </button>
            )}
          </div>

          <div className="px-3 py-1.5 border-b border-white/10 flex items-center justify-between gap-1.5 text-[11px]">
            <button
              type="button"
              onClick={() => {
                void springeZuNachrichtEins();
                setOffen(false);
              }}
              className="flex-1 rounded-lg bg-white/10 hover:bg-white/20 px-2 py-1 font-semibold inline-flex items-center justify-center gap-1"
            >
              <ArrowUp className="w-3 h-3" />
              <span>{hasMoreOlderMessages ? 'Alle laden & zu #1' : 'Zu Nachricht #1'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                springeAnsEnde();
                setOffen(false);
              }}
              className="rounded-lg bg-white/10 hover:bg-white/20 px-2.5 py-1 font-semibold inline-flex items-center justify-center gap-1"
            >
              <ArrowDown className="w-3 h-3" />
              <span>Ende</span>
            </button>
          </div>

          <div ref={listeRef} className="flex-1 overflow-y-auto p-2 space-y-1">
            {gefilterteEintraege.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-400">
                Keine Treffer für „{suchText}“
              </div>
            ) : (
              gefilterteEintraege.map((k) => {
                const istAktuell = k.id === aktuelleStationId && !suchText.trim();
                return (
                  <button
                    key={k.id}
                    data-toc-id={k.id}
                    type="button"
                    onClick={() => {
                      setAktuelleStationId(k.id);
                      springeZu(k.id, k.nummer - 1);
                      setOffen(false);
                    }}
                    className={`w-full text-left rounded-xl px-2.5 py-1.5 transition flex items-start gap-2 ${
                      istAktuell
                        ? 'bg-amber-400/20 ring-1 ring-amber-400/60'
                        : 'hover:bg-white/10'
                    }`}
                  >
                    <span className="shrink-0 font-mono text-[10px] text-amber-300 mt-0.5">
                      #{k.nummer} {suchText.trim() ? (k.rolle === 'user' ? '👤' : '🤖') : ''}
                    </span>
                    <span className="flex-1 text-[11px] leading-snug line-clamp-2">
                      {k.kurzTitel}
                    </span>
                    {k.zeitText && (
                      <span className="shrink-0 text-[9px] text-slate-400 mt-0.5">{k.zeitText}</span>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </>
  );
};
