import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ListTree, X, ArrowUp, ArrowDown, Search } from 'lucide-react';
import type { ChatMessage } from '../../types/chat';
import { chatSprungBus } from './ChatSprungBus';
import { useTranslation } from '../../i18n/LanguageContext';

export interface ChatPerlenZeitleisteProps {
  conversationId: string;
  messages: ChatMessage[];
  hasMoreOlderMessages: boolean;
  onLoadAllOlderMessages: (convId: string) => Promise<ChatMessage[]>;
}

interface KapitelKnoten {
  id: string;
  nummer: number;
  rolle: 'user' | 'model';
  kurzTitel: string;
  vollText: string;
  vollTextLower: string;
  zeitText: string;
}

interface CachedKnotenEntry {
  len: number;
  nummer: number;
  knoten: KapitelKnoten | null;
}

export const ChatPerlenZeitleiste: React.FC<ChatPerlenZeitleisteProps> = ({
  conversationId,
  messages,
  hasMoreOlderMessages,
  onLoadAllOlderMessages,
}) => {
  const { t } = useTranslation();
  const [offen, setOffen] = useState(false);
  const [suchText, setSuchText] = useState('');
  const [aktuelleStationId, setAktuelleStationId] = useState<string | null>(null);
  const listeRef = useRef<HTMLDivElement | null>(null);
  const knotenCacheRef = useRef<Map<string, CachedKnotenEntry>>(new Map());
  const lastConvRef = useRef<string>(conversationId);

  if (lastConvRef.current !== conversationId) {
    knotenCacheRef.current.clear();
    lastConvRef.current = conversationId;
  }

  const alleEintraege = useMemo<KapitelKnoten[]>(() => {
    const cache = knotenCacheRef.current;
    const knoten: KapitelKnoten[] = [];
    let realNr = 0;
    for (let idx = 0; idx < messages.length; idx++) {
      const m = messages[idx];
      if (m.type === 'system_notice') continue;
      realNr += 1;
      const rawContent = m.content || '';
      const len = rawContent.length;
      const nummer = realNr;
      const hit = cache.get(m.id);
      if (hit && hit.len === len) {
        if (hit.knoten) {
          if (hit.knoten.nummer !== nummer) {
            hit.knoten = { ...hit.knoten, nummer };
          }
          knoten.push(hit.knoten);
        }
        continue;
      }
      const roh = rawContent.replace(/\s+/g, ' ').trim();
      if (!roh) {
        cache.set(m.id, { len, nummer, knoten: null });
        continue;
      }
      const ts =
        (m as { createdAt?: number; timestamp?: number }).createdAt ??
        (m as { timestamp?: number }).timestamp;
      const neu: KapitelKnoten = {
        id: m.id,
        nummer,
        rolle: m.role === 'user' ? 'user' : 'model',
        kurzTitel: roh.length > 62 ? roh.slice(0, 62) + '…' : roh,
        vollText: roh,
        vollTextLower: roh.toLowerCase(),
        zeitText: ts
          ? new Date(ts).toLocaleTimeString('de-AT', { hour: '2-digit', minute: '2-digit' })
          : '',
      };
      cache.set(m.id, { len, nummer, knoten: neu });
      knoten.push(neu);
    }
    if (cache.size > messages.length + 64) {
      const validIds = new Set(messages.map((m) => m.id));
      for (const k of cache.keys()) {
        if (!validIds.has(k)) cache.delete(k);
      }
    }
    return knoten;
  }, [messages]);

  const kapitel = useMemo(
    () => alleEintraege.filter((k) => k.rolle === 'user'),
    [alleEintraege]
  );

  const gefilterteEintraege = useMemo(() => {
    const q = suchText.trim().toLowerCase();
    if (!q) return kapitel;
    const res: KapitelKnoten[] = [];
    for (const e of alleEintraege) {
      const pos = e.vollTextLower.indexOf(q);
      if (pos === -1) continue;
      const start = Math.max(0, pos - 24);
      const ausschnitt =
        (start > 0 ? '…' : '') +
        e.vollText.slice(start, start + 76) +
        (start + 76 < e.vollText.length ? '…' : '');
      res.push({ ...e, kurzTitel: ausschnitt });
    }
    return res;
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
      const oberkanteY = Math.max(96, window.innerHeight * 0.22);
      let besteId = kapitel[kapitel.length - 1].id;
      let besterAbstand = Infinity;
      for (const k of kapitel) {
        const esc = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(k.id) : k.id;
        const dom = document.querySelector(`[data-mx-msg-id="${esc}"]`);
        if (!dom) continue;
        const r = dom.getBoundingClientRect();
        if (r.height <= 0) continue;
        const dist = Math.abs(r.top - oberkanteY);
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
        style={{
          background: 'var(--mx-card-bg, rgba(15, 23, 42, 0.45))',
          color: 'var(--mx-card-fg, inherit)',
          borderColor: 'var(--mx-card-border, rgba(148, 163, 184, 0.25))',
          boxShadow: 'var(--mx-card-shadow)',
        }}
        className="hidden sm:flex absolute right-3.5 bottom-3 top-auto h-[78%] min-h-[150px] max-h-[calc(100%-24px)] z-30 flex-col items-center justify-between gap-1.5 py-2.5 px-1.5 rounded-full backdrop-blur-md border overflow-hidden opacity-90 hover:opacity-100 transition-opacity"
      >
        <button
          type="button"
          onClick={() => setOffen((v) => !v)}
          title={t('chat.tocTitle', { defaultValue: 'Inhaltsverzeichnis & Gesprächs-Suche' })}
          className="w-6 h-6 shrink-0 rounded-full flex items-center justify-center text-[var(--lumina-accent-text,var(--lumina-accent))] hover:bg-[var(--lumina-accent-soft)] transition cursor-pointer"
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
              className="group relative flex items-center justify-center w-4 min-h-[7px] flex-1 cursor-pointer"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-current opacity-45 group-hover:opacity-100 group-hover:scale-150 group-hover:bg-[var(--lumina-accent)] transition-all" />
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => void springeZuNachrichtEins()}
          title="Ganz nach oben zu Nachricht #1"
          className="w-5 h-5 shrink-0 rounded-full flex items-center justify-center opacity-70 hover:opacity-100 hover:bg-[var(--lumina-accent-soft)] text-[10px] cursor-pointer"
        >
          <ArrowUp className="w-3 h-3" />
        </button>
        <button
          type="button"
          onClick={springeAnsEnde}
          title="Ganz nach unten zur neuesten Nachricht"
          className="w-5 h-5 shrink-0 rounded-full flex items-center justify-center opacity-70 hover:opacity-100 hover:bg-[var(--lumina-accent-soft)] text-[10px] cursor-pointer"
        >
          <ArrowDown className="w-3 h-3" />
        </button>
      </div>

      {offen && (
        <div
          data-mx-tint="toc"
          style={{
            background: 'var(--mx-menu-bg, var(--mx-modal-bg, var(--lumina-surface-elevated)))',
            color: 'var(--mx-card-fg, inherit)',
            border: 'var(--mx-menu-border, 1px solid var(--mx-card-border))',
            borderRadius: 'var(--mx-menu-radius, var(--mx-radius-modal, 16px))',
            boxShadow: 'var(--mx-menu-shadow, var(--mx-modal-shadow))',
          }}
          className="absolute right-12 top-2 bottom-2 my-auto h-fit max-h-[calc(100%-16px)] z-40 w-84 flex flex-col overflow-hidden backdrop-blur-xl"
        >
          <div
            style={{ borderColor: 'var(--mx-divider-color, rgba(148,163,184,0.2))' }}
            className="px-3.5 py-2.5 border-b flex items-center justify-between gap-2"
          >
            <div>
              <div className="text-xs font-bold">📿 Gesprächs-Stationen</div>
              <div className="text-[10px] opacity-70">
                {suchText.trim()
                  ? `${gefilterteEintraege.length} Treffer im Gespräch`
                  : `${kapitel.length} Fragen · ${messages.length} Nachrichten geladen`}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOffen(false)}
              className="p-1 rounded-[var(--mx-radius-icon,8px)] hover:bg-black/8 dark:hover:bg-white/10 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div
            style={{ borderColor: 'var(--mx-divider-color, rgba(148,163,184,0.2))' }}
            className="px-3 pt-2 pb-1.5 border-b space-y-1.5"
          >
            <div className="relative flex items-center">
              <Search className="w-3.5 h-3.5 opacity-60 absolute left-2.5 pointer-events-none" />
              <input
                type="text"
                autoComplete="off"
                value={suchText}
                onChange={(e) => setSuchText(e.target.value)}
                placeholder="Im Gespräch suchen (Fragen & KI)…"
                style={{
                  backgroundColor: 'var(--mx-input-bg, var(--mx-card-bg))',
                  color: 'var(--mx-input-fg, var(--mx-card-fg))',
                  borderColor: 'var(--mx-input-border, var(--mx-card-border))',
                  borderRadius: 'var(--mx-radius-input, 10px)',
                }}
                className="w-full border pl-8 pr-7 py-1.5 text-xs focus:outline-none focus:border-[var(--lumina-accent)]"
              />
              {suchText && (
                <button
                  type="button"
                  onClick={() => setSuchText('')}
                  className="absolute right-2 p-0.5 rounded-md opacity-65 hover:opacity-100 cursor-pointer"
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
                style={{ borderRadius: 'var(--mx-radius-btn, 8px)' }}
                className="w-full bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-soft-fg,var(--lumina-accent-text))] px-2 py-1 text-[10px] font-semibold cursor-pointer"
              >
                📚 Ältere Nachrichten dieses Gesprächs mitdurchsuchen
              </button>
            )}
          </div>

          <div
            style={{ borderColor: 'var(--mx-divider-color, rgba(148,163,184,0.2))' }}
            className="px-3 py-1.5 border-b flex items-center justify-between gap-1.5 text-[11px]"
          >
            <button
              type="button"
              onClick={() => {
                void springeZuNachrichtEins();
                setOffen(false);
              }}
              style={{ borderRadius: 'var(--mx-radius-btn, 8px)' }}
              className="flex-1 bg-black/6 dark:bg-white/10 hover:bg-[var(--lumina-accent-soft)] px-2 py-1 font-semibold inline-flex items-center justify-center gap-1 cursor-pointer transition-colors"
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
              style={{ borderRadius: 'var(--mx-radius-btn, 8px)' }}
              className="bg-black/6 dark:bg-white/10 hover:bg-[var(--lumina-accent-soft)] px-2.5 py-1 font-semibold inline-flex items-center justify-center gap-1 cursor-pointer transition-colors"
            >
              <ArrowDown className="w-3 h-3" />
              <span>Ende</span>
            </button>
          </div>

          <div ref={listeRef} className="flex-1 overflow-y-auto p-2 space-y-1">
            {gefilterteEintraege.length === 0 ? (
              <div className="py-6 text-center text-xs opacity-65">
                Keine Treffer für „{suchText}“
              </div>
            ) : (
              gefilterteEintraege.map((k) => {
                const istAktuell = k.id === aktuelleStationId && !suchText.trim();
                return (
                  <div
                    key={k.id}
                    data-toc-id={k.id}
                    style={{ borderRadius: 'var(--mx-menuitem-radius, var(--mx-radius-btn, 10px))' }}
                    className={`group w-full px-2 py-1.5 transition flex items-start gap-1.5 ${
                      istAktuell
                        ? 'bg-[var(--lumina-accent-soft)] text-[var(--lumina-accent-soft-fg,inherit)] ring-1 ring-[var(--lumina-accent)]/60'
                        : 'hover:bg-black/6 dark:hover:bg-white/10'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setAktuelleStationId(k.id);
                        springeZu(k.id, k.nummer - 1);
                        setOffen(false);
                      }}
                      className="flex-1 min-w-0 text-left flex items-start gap-2 cursor-pointer"
                    >
                      <span className="shrink-0 font-mono text-[10px] font-bold text-[var(--lumina-accent-text,var(--lumina-accent))] mt-0.5">
                        #{k.nummer} {suchText.trim() ? (k.rolle === 'user' ? '👤' : '🤖') : ''}
                      </span>
                      <span className="flex-1 text-[11px] leading-snug line-clamp-2">
                        {k.kurzTitel}
                      </span>
                      {k.zeitText && (
                        <span className="shrink-0 text-[9px] opacity-60 mt-0.5">{k.zeitText}</span>
                      )}
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </>
  );
};
