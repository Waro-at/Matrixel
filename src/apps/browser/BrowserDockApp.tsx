import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  ExternalLink,
  Globe,
  Lock,
  MessageSquarePlus,
  RefreshCw,
  Search,
  Unlock,
} from 'lucide-react';
import { defaultOsBenutzerDomain } from '../../core/os/OsBenutzerDomain';
import { useTranslation } from '../../i18n/LanguageContext';
import { MatrixelDockApp, defaultOsDockAppRegistry } from '../../modules/osDock/OsDockAppRegistry';
import type { OsDockPanelRenderProps } from '../../modules/osDock/osDockTypes';

interface BrowserBlock {
  typ: 'h1' | 'h2' | 'p' | 'li';
  text: string;
}

interface BrowserLink {
  titel: string;
  url: string;
}

interface BrowserData {
  ok: boolean;
  url: string;
  titel: string;
  domain: string;
  autoKiSchloss: boolean;
  schlossGrund?: string;
  bloecke: BrowserBlock[];
  links: BrowserLink[];
  reinText: string;
  fehler?: string;
}

interface Lesezeichen {
  titel: string;
  url: string;
}

const STANDARD_LESEZEICHEN: Lesezeichen[] = [
  { titel: '📚 Wikipedia', url: 'https://de.wikipedia.org/wiki/Wikipedia:Hauptseite' },
  { titel: '🏔️ ORF Tirol', url: 'https://tirol.orf.at' },
  { titel: '🐧 Heise Open', url: 'https://www.heise.de/thema/Linux-und-Open-Source' },
  { titel: '🦆 DuckDuckGo', url: 'https://html.duckduckgo.com/html/' },
];

const LESEZEICHEN_KEY = 'mx.os.browser.bookmarks.v1';

const BrowserSurface: React.FC<{ startUrl?: string; onUpdateTitle?: (t: string) => void }> = ({
  startUrl = 'https://de.wikipedia.org/wiki/Tirol_(Bundesland)',
  onUpdateTitle,
}) => {
  const { language } = useTranslation();
  const en = (language || 'de').toLowerCase().startsWith('en');

  const [eingabe, setEingabe] = useState(startUrl);
  const [verlauf, setVerlauf] = useState<string[]>([startUrl]);
  const [idx, setIdx] = useState(0);
  const [modus, setModus] = useState<'reader' | 'live'>('reader');
  const [laedt, setLaedt] = useState(false);
  const [daten, setDaten] = useState<BrowserData | null>(null);
  const [kiSchloss, setKiSchloss] = useState(false);
  const [notiz, setNotiz] = useState<string | null>(null);
  const [lesezeichen, setLesezeichen] = useState<Lesezeichen[]>(() => {
    try {
      const raw = localStorage.getItem(LESEZEICHEN_KEY);
      return raw ? (JSON.parse(raw) as Lesezeichen[]) : STANDARD_LESEZEICHEN;
    } catch {
      return STANDARD_LESEZEICHEN;
    }
  });

  const ladeAdresse = useCallback(
    async (ziel: string, neuerVerlaufEintrag = true) => {
      const sauber = ziel.trim();
      if (!sauber) return;
      setLaedt(true);
      setEingabe(sauber);
      try {
        const res = await fetch('/api/os/browser/read', {
          method: 'POST',
          headers: {
            ...defaultOsBenutzerDomain.gibAuthHeaders(true),
            'X-Requested-With': 'Matrixel',
          },
          body: JSON.stringify({ q: sauber }),
        });
        const erg = (await res.json()) as BrowserData;
        setDaten(erg);
        if (erg.url) setEingabe(erg.url);
        if (erg.autoKiSchloss) setKiSchloss(true);
        if (erg.titel) onUpdateTitle?.(`🌐 ${erg.titel.slice(0, 28)}`);
        if (neuerVerlaufEintrag && erg.url) {
          setVerlauf((alt) => {
            const teil = alt.slice(0, idx + 1);
            if (teil[teil.length - 1] === erg.url) return teil;
            const neu = [...teil, erg.url];
            setIdx(neu.length - 1);
            return neu;
          });
        }
      } catch {
        setDaten({
          ok: false,
          url: sauber,
          titel: 'Verbindungsfehler',
          domain: '',
          autoKiSchloss: false,
          bloecke: [],
          links: [],
          reinText: '',
          fehler: en ? 'Offline or server restarting.' : 'Keine Verbindung oder Server lädt gerade neu.',
        });
      } finally {
        setLaedt(false);
      }
    },
    [en, idx, onUpdateTitle]
  );

  useEffect(() => {
    void ladeAdresse(startUrl, false);
  }, []);

  const zeigeMeldung = (m: string) => {
    setNotiz(m);
    window.setTimeout(() => setNotiz(null), 3200);
  };

  const speichereLesezeichen = () => {
    if (!daten?.url) return;
    const existiert = lesezeichen.some((b) => b.url === daten.url);
    const neu = existiert
      ? lesezeichen.filter((b) => b.url !== daten.url)
      : [...lesezeichen, { titel: `⭐ ${(daten.titel || daten.domain).slice(0, 22)}`, url: daten.url }];
    setLesezeichen(neu);
    try { localStorage.setItem(LESEZEICHEN_KEY, JSON.stringify(neu)); } catch {}
    zeigeMeldung(existiert ? 'Lesezeichen entfernt.' : '⭐ Lesezeichen gespeichert!');
  };

  const sendeAnKiChat = async () => {
    if (kiSchloss) {
      zeigeMeldung('🔒 KI-Schloss ist verriegelt – Seite wird nicht an die KI gesendet.');
      return;
    }
    if (!daten?.reinText) return;
    const auszug = `🌐 **Web-Quelle:** ${daten.titel} (${daten.url})\n\n${daten.reinText.slice(0, 4500)}`;
    try { await navigator.clipboard.writeText(auszug); } catch {}
    window.dispatchEvent(new CustomEvent('matrixel:insert-chat-prompt', { detail: { text: auszug } }));
    zeigeMeldung('💬 Seiteninhalt in die Zwischenablage & für den Chat bereitgestellt (Strg+V)!');
  };

  return (
    <div className="mx-ui-shell h-full flex flex-col overflow-hidden text-xs select-text">
      {/* Navigations- & Adressleiste */}
      <div className="p-2 border-b border-[var(--mx-divider-color)] space-y-1.5 select-none">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={idx <= 0}
            onClick={() => {
              const neuIdx = Math.max(0, idx - 1);
              setIdx(neuIdx);
              void ladeAdresse(verlauf[neuIdx], false);
            }}
            className="mx-ui-btn p-1.5 disabled:opacity-40 cursor-pointer"
            title="Zurück"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={idx >= verlauf.length - 1}
            onClick={() => {
              const neuIdx = Math.min(verlauf.length - 1, idx + 1);
              setIdx(neuIdx);
              void ladeAdresse(verlauf[neuIdx], false);
            }}
            className="mx-ui-btn p-1.5 disabled:opacity-40 cursor-pointer"
            title="Vorwärts"
          >
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => void ladeAdresse(eingabe, false)}
            className="mx-ui-btn p-1.5 cursor-pointer"
            title="Neu laden"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${laedt ? 'animate-spin' : ''}`} />
          </button>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void ladeAdresse(eingabe, true);
            }}
            className="flex-1 flex items-center gap-1 min-w-0"
          >
            <div className="relative flex-1 min-w-0">
              <Search className="w-3.5 h-3.5 mx-ui-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={eingabe}
                onChange={(e) => setEingabe(e.target.value)}
                placeholder={en ? 'Enter URL or search words…' : 'Web-Adresse oder Suchbegriff eingeben…'}
                className="mx-ui-input w-full pl-8 pr-2.5 py-1.5 text-xs font-semibold"
              />
            </div>
            <button type="submit" className="mx-ui-btn-primary px-2.5 py-1.5 font-extrabold cursor-pointer shrink-0">
              Los
            </button>
          </form>

          {/* 🔒 KI-Schloss */}
          <button
            type="button"
            onClick={() => setKiSchloss((v) => !v)}
            className={`${kiSchloss ? 'mx-ui-danger-box' : 'mx-ui-btn'} px-2 py-1.5 font-extrabold inline-flex items-center gap-1 cursor-pointer shrink-0`}
            title={kiSchloss ? 'KI-Schloss aktiv (Klick zum Entsperren)' : 'Für KI offen (Klick zum Sperren)'}
          >
            {kiSchloss ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{kiSchloss ? 'KI gesperrt' : 'KI offen'}</span>
          </button>
        </div>

        {/* Lesezeichen + Modus-Umschalter */}
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1 overflow-x-auto max-w-full py-0.5">
            <button
              type="button"
              onClick={speichereLesezeichen}
              className="mx-ui-btn px-2 py-1 text-[11px] font-bold cursor-pointer shrink-0"
              title="Aktuelle Seite merken"
            >
              <Bookmark className="w-3 h-3 inline mr-1" />+
            </button>
            {lesezeichen.map((b) => (
              <button
                key={b.url}
                type="button"
                onClick={() => void ladeAdresse(b.url, true)}
                className="mx-ui-btn px-2 py-1 text-[11px] font-semibold cursor-pointer truncate max-w-[140px] shrink-0"
              >
                {b.titel}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setModus('reader')}
              className={`${modus === 'reader' ? 'mx-ui-btn-primary' : 'mx-ui-btn'} px-2 py-1 text-[11px] font-extrabold cursor-pointer`}
            >
              📖 Klar-Leser
            </button>
            <button
              type="button"
              onClick={() => setModus('live')}
              className={`${modus === 'live' ? 'mx-ui-btn-primary' : 'mx-ui-btn'} px-2 py-1 text-[11px] font-extrabold cursor-pointer`}
            >
              🖼️ Live-Web
            </button>
            {!kiSchloss && daten?.ok && (
              <button
                type="button"
                onClick={() => void sendeAnKiChat()}
                className="mx-ui-btn px-2 py-1 text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer"
                title="Sauberen Artikeltext für den KI-Chat kopieren"
              >
                <MessageSquarePlus className="w-3 h-3 text-[var(--lumina-accent)]" />
                <span>In Chat</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {daten?.schlossGrund && kiSchloss && (
        <div className="mx-ui-danger-box mx-3 mt-2 px-3 py-1.5 text-[11px] font-bold flex items-center gap-1.5 select-none">
          <Lock className="w-3.5 h-3.5 shrink-0" />
          <span>{daten.schlossGrund}</span>
        </div>
      )}

      {notiz && (
        <div className="mx-ui-chip mx-3 mt-2 px-3 py-1.5 text-[11px] font-bold select-none">
          {notiz}
        </div>
      )}

      {/* Hauptbühne */}
      <div className="flex-1 min-h-0 overflow-y-auto">
        {modus === 'live' && daten?.url ? (
          <div className="w-full h-full flex flex-col">
            <div className="px-3 py-1 text-[10px] mx-ui-muted flex items-center justify-between border-b border-[var(--mx-divider-color)] select-none">
              <span>Hinweis: Manche Webseiten blockieren eingebettete Live-Ansichten – nutze dann einfach „📖 Klar-Leser“.</span>
              <a
                href={daten.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-bold text-[var(--lumina-accent-text)]"
              >
                <ExternalLink className="w-3 h-3" /> Extern
              </a>
            </div>
            <iframe
              src={daten.url}
              title={daten.titel || 'Web'}
              sandbox="allow-scripts allow-same-origin allow-forms"
              referrerPolicy="no-referrer"
              className="w-full flex-1 border-0 bg-white"
            />
          </div>
        ) : (
          <div className="p-4 max-w-3xl mx-auto space-y-3">
            {laedt ? (
              <div className="py-12 text-center mx-ui-muted font-bold">
                🌐 {en ? 'Loading clean page…' : 'Lade werbefreie Ansicht…'}
              </div>
            ) : !daten ? null : !daten.ok ? (
              <div className="mx-ui-card p-4 space-y-2">
                <div className="font-extrabold text-sm">⚠️ {daten.titel}</div>
                <div className="mx-ui-muted">{daten.fehler}</div>
              </div>
            ) : (
              <>
                <div className="mx-ui-card p-4 space-y-1.5">
                  <div className="text-[11px] font-bold text-[var(--lumina-accent-text)] flex items-center gap-1.5">
                    <Globe className="w-3.5 h-3.5" />
                    <span>{daten.domain}</span>
                  </div>
                  <h1 className="text-base sm:text-lg font-extrabold leading-snug">{daten.titel}</h1>
                </div>

                <div className="mx-ui-card p-4 space-y-2.5 leading-relaxed text-[13px]">
                  {daten.bloecke.map((b, i) =>
                    b.typ === 'h1' || b.typ === 'h2' ? (
                      <h2 key={i} className="text-sm font-extrabold pt-2 text-[var(--lumina-accent-text)]">
                        {b.text}
                      </h2>
                    ) : b.typ === 'li' ? (
                      <div key={i} className="pl-3 border-l-2 border-[var(--lumina-accent)]">
                        • {b.text}
                      </div>
                    ) : (
                      <p key={i}>{b.text}</p>
                    )
                  )}
                </div>

                {daten.links.length > 0 && (
                  <div className="mx-ui-card p-3.5 space-y-2 select-none">
                    <div className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--lumina-accent-text)]">
                      🔗 Weiterführende Links auf dieser Seite
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {daten.links.map((l) => (
                        <button
                          key={l.url}
                          type="button"
                          onClick={() => void ladeAdresse(l.url, true)}
                          className="mx-ui-btn px-2.5 py-1.5 text-left text-xs font-semibold truncate cursor-pointer"
                          title={l.url}
                        >
                          → {l.titel}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export class BrowserDockApp extends MatrixelDockApp {
  public override erzeugeNeueInstanz(neueId: string): MatrixelDockApp {
    return new BrowserDockApp(neueId, this.startUrl);
  }
  private readonly startUrl?: string;

  public constructor(id = 'browser', startUrl?: string) {
    super({
      id,
      title: 'Matrixel Browser',
      icon: '🌐',
      defaultZone: 'center-bottom',
      minWidthPx: 420,
      minHeightPx: 280,
    });
    this.startUrl = startUrl;
  }

  public override renderContent({ onUpdateMeta }: OsDockPanelRenderProps): React.ReactNode {
    return (
      <BrowserSurface
        startUrl={this.startUrl}
        onUpdateTitle={(title) => onUpdateMeta({ title })}
      />
    );
  }
}

export function dispatchOpenOsBrowser(url?: string): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('matrixel:open-backdrop-stage', { detail: { stage: 'desktop', forceOpen: true } })
    );
  }
  if (url) {
    const id = `browser-${Date.now().toString(36)}`;
    defaultOsDockAppRegistry.register(new BrowserDockApp(id, url));
    defaultOsDockAppRegistry.openApp(id);
    return;
  }
  if (!defaultOsDockAppRegistry.get('browser')) {
    defaultOsDockAppRegistry.register(new BrowserDockApp());
  }
  defaultOsDockAppRegistry.openApp('browser');
}
