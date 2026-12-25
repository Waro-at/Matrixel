import { MxSpeicherortPille } from '../fileManager/MxDateiDialog';
import React, { useState } from 'react';
import {
  ArrowUpRight,
  BookOpen,
  Check,
  Circle,
  Crop,
  Download,
  Eraser,
  FolderOpen,
  Grid,
  Hand,
  ImagePlus,
  ChevronUp,
  Minus,
  MessageSquarePlus,
  Pencil,
  Plus,
  Redo2,
  RotateCcw,
  Save,
  Sparkles,
  Square,
  StickyNote,
  Trash2,
  Type,
  Undo2,
} from 'lucide-react';
import {
  KINDER_FARBEN,
  PAPIER_STIMMUNGEN,
  SCHNELL_FARBEN,
  type PapierLineaturId,
  type PapierStimmungId,
  type SkizzenModusId,
  type SkizzenWerkzeug,
} from './SkizzenModelle';
import { skizzenModusKatalog } from './SkizzenModusProfile';

export interface SkizzenWerkzeugLeisteProps {
  activeFolderName: string;
  activePageTitle: string;
  modus: SkizzenModusId;
  onChangeModus: (m: SkizzenModusId) => void;
  tool: SkizzenWerkzeug;
  onChangeTool: (t: SkizzenWerkzeug) => void;
  color: string;
  onChangeColor: (c: string) => void;
  activeStamp: string;
  onSelectStamp: (s: string) => void;
  paperMood: PapierStimmungId;
  onChangePaperMood: (m: PapierStimmungId) => void;
  paperPattern: PapierLineaturId;
  onChangePaperPattern: (p: PapierLineaturId) => void;
  magnetSnap: boolean;
  onToggleMagnetSnap: () => void;
  selectedElId: string | null;
  onDeleteSelectedElement: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onClearPage: () => void;
  onOpenAlbum: () => void;
  onQuickNewPage: () => void;
  thoughtsOpen: boolean;
  onToggleThoughts: () => void;
  onTriggerImageUpload: () => void;
  savedBadge: boolean;
  onSaveExplicit: () => void;
  onDownloadPng: () => void;
  sentFeedback: boolean;
  onSendToCurrentChat: () => void;
  onStartRollerModeDialog: () => void;
  onEnterZenMode: () => void;
  isFullscreenTop?: boolean;
  containerRef: React.RefObject<HTMLDivElement | null>;
}

const WERKZEUG_METADATEN: Record<
  SkizzenWerkzeug,
  { label: string; tipp: string; icon: React.ReactNode }
> = {
  pen: {
    label: 'Stift',
    tipp: 'Freihand zeichnen · Tipp: Am Strichende 0,4 Sek. ruhig halten glättet Kreise, Rahmen & Linien!',
    icon: <Pencil className="w-4 h-4" />,
  },
  line: {
    label: 'Linie',
    tipp: 'Exakt gerade Linie ziehen · Tipp: Shift gedrückt halten rastet auf 0° / 45° / 90° ein!',
    icon: <Minus className="w-4 h-4 -rotate-45" />,
  },
  arrow: {
    label: 'Pfeil',
    tipp: 'Verbindungspfeil zwischen zwei Gedanken oder Bauteilen ziehen',
    icon: <ArrowUpRight className="w-4 h-4" />,
  },
  rect: {
    label: 'Rahmen',
    tipp: 'Rechteck oder Kasten aufziehen (im Technik-Modus mit Live-Maßband in Pixeln!)',
    icon: <Square className="w-4 h-4" />,
  },
  circle: {
    label: 'Kreis',
    tipp: 'Kreis oder Ellipse für Zentren, Zyklen und Mengen aufziehen',
    icon: <Circle className="w-4 h-4" />,
  },
  text: {
    label: 'Text',
    tipp: 'Mehrzeiligen Text schreiben (Enter = neue Zeile) · Danach jederzeit greif- & verschiebbar!',
    icon: <Type className="w-4 h-4" />,
  },
  card: {
    label: 'Kärtchen',
    tipp: 'Gerahmtes Gedanken-Kärtchen aufs Blatt heften (frei verschiebbar & per Klick änderbar)',
    icon: <StickyNote className="w-4 h-4" />,
  },
  stamp: {
    label: 'Stempel',
    tipp: 'Nummerierungen, Symbole oder Kinder-Zauberstempel mit 1 Klick aufs Blatt setzen',
    icon: <Sparkles className="w-4 h-4" />,
  },
  crop: {
    label: 'Ausschnitt',
    tipp: 'Rechteck aufziehen zum Kopieren (Strg+C) oder Ausschneiden (Strg+X) als frei verschieb- & skalierbares Bild!',
    icon: <Crop className="w-4 h-4" />,
  },
  select: {
    label: 'Auswählen',
    tipp: 'Striche, Texte & Bilder anklicken zum Verschieben oder an den 8 Ecken/Kanten größer/kleiner ziehen!',
    icon: <Hand className="w-4 h-4" />,
  },
  eraser: {
    label: 'Radierer',
    tipp: 'Über Stellen wischen zum Wegradieren (ganze Striche löschst du noch schneller mit „Auswählen“!)',
    icon: <Eraser className="w-4 h-4" />,
  },
};

export const SkizzenWerkzeugLeiste: React.FC<SkizzenWerkzeugLeisteProps> = (props) => {
  const {
    activeFolderName,
    activePageTitle,
    modus,
    onChangeModus,
    tool,
    onChangeTool,
    color,
    onChangeColor,
    activeStamp,
    onSelectStamp,
    paperMood,
    onChangePaperMood,
    paperPattern,
    onChangePaperPattern,
    magnetSnap,
    onToggleMagnetSnap,
    selectedElId,
    onDeleteSelectedElement,
    canUndo,
    canRedo,
    onUndo,
    onRedo,
    onClearPage,
    onOpenAlbum,
    onQuickNewPage,
    thoughtsOpen,
    onToggleThoughts,
    onTriggerImageUpload,
    savedBadge,
    onSaveExplicit,
    onDownloadPng,
    sentFeedback,
    onSendToCurrentChat,
    onStartRollerModeDialog,
    onEnterZenMode,
    isFullscreenTop = false,
    containerRef,
  } = props;

  const [stampMenuOpen, setStampMenuOpen] = useState(false);
  const [paperMenuOpen, setPaperMenuOpen] = useState(false);
  const [paperMenuAlign, setPaperMenuAlign] = useState<'left' | 'right'>('right');
  const [hoverInfo, setHoverInfo] = useState<{ titel: string; text: string } | null>(null);

  const modusDef = skizzenModusKatalog.holeModus(modus);
  const activeMoodSpec = PAPIER_STIMMUNGEN[paperMood] || PAPIER_STIMMUNGEN.ivory;
  const farbenListe = modus === 'kind' ? KINDER_FARBEN : SCHNELL_FARBEN;
  const istKind = modus === 'kind';

  return (
    <div
      style={{
        top: isFullscreenTop
          ? 'max(2.85rem, calc(env(safe-area-inset-top, 0px) + 1.65rem))'
          : '0.625rem',
      }}
      className="pointer-events-none absolute left-2.5 right-2.5 z-20 flex flex-col gap-1.5 transition-[top] duration-150"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        {/* LINKS: Mappen-Album, 4 Erlebnis-Modi, Werkzeuge & echte Farbtoepfe */}
        <div
          data-mx-tint="studio"
          data-insel-flaeche="leiste"
          className="pointer-events-auto flex flex-wrap items-center gap-1.5 rounded-2xl border shadow-lg px-2.5 py-1.5 backdrop-blur-md"
        >
          {/* Mappe & Blatt */}
          <button
            type="button"
            data-insel-btn="werkzeug"
            onMouseEnter={() =>
              setHoverInfo({
                titel: '🗂️ Mappen-Album öffnen',
                text: 'Alle Skizzen mit Vorschaubildern ansehen, durchsuchen, duplizieren oder in andere Mappen verschieben.',
              })
            }
            onMouseLeave={() => setHoverInfo(null)}
            onClick={onOpenAlbum}
            className="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-bold transition"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            <span className="max-w-[125px] truncate">{activeFolderName}</span>
            <span className="opacity-45">·</span>
            <span className="max-w-[95px] truncate">{activePageTitle}</span>
          </button>

          <button
            type="button"
            data-insel-btn="werkzeug"
            onMouseEnter={() =>
              setHoverInfo({
                titel: '➕ Neues Blatt',
                text: 'Sofort ein frisches leeres Blatt in der aktuellen Mappe aufschlagen.',
              })
            }
            onMouseLeave={() => setHoverInfo(null)}
            onClick={onQuickNewPage}
            className="p-1.5 rounded-xl transition"
          >
            <Plus className="w-4 h-4" />
          </button>

          <div className="h-5 w-px bg-slate-300 mx-0.5" />

          {/* 4 ERLEBNIS-MODI UMSCHALTER */}
          <div data-mx-tint="studio" data-insel-flaeche="modus-schiene" className="flex items-center gap-1 rounded-xl p-1 border">
            {skizzenModusKatalog.alleModi().map((m) => {
              const aktiv = m.id === modus;
              return (
                <button
                  key={m.id}
                  type="button"
                  data-insel-btn={aktiv ? 'modus-aktiv' : 'modus'}
                  onMouseEnter={() =>
                    setHoverInfo({
                      titel: `${m.emoji} ${m.kurzName}-Modus`,
                      text: m.beschreibung,
                    })
                  }
                  onMouseLeave={() => setHoverInfo(null)}
                  onClick={() => onChangeModus(m.id)}
                  className="rounded-lg px-2 py-1 text-[11px] font-bold transition inline-flex items-center gap-1"
                >
                  <span>{m.emoji}</span>
                  <span className="hidden md:inline">{m.kurzName}</span>
                </button>
              );
            })}
          </div>

          <div className="h-5 w-px bg-slate-300 mx-0.5" />

          {/* WERKZEUGE (passen sich dem Modus an – glasklarer Kontrast!) */}
          {modusDef.sichtbareWerkzeuge.map((wId) => {
            const meta = WERKZEUG_METADATEN[wId];
            const active = tool === wId;
            return (
              <button
                key={wId}
                type="button"
                data-insel-btn={active ? 'werkzeug-aktiv' : 'werkzeug'}
                onMouseEnter={() => setHoverInfo({ titel: meta.label, text: meta.tipp })}
                onMouseLeave={() => setHoverInfo(null)}
                onClick={() => onChangeTool(wId)}
                className={`inline-flex items-center gap-1 rounded-xl font-bold transition ${
                  istKind ? 'px-3 py-2 text-sm' : 'px-2 py-1.5 text-xs'
                }`}
              >
                {meta.icon}
                <span className={istKind ? 'inline' : 'hidden 2xl:inline'}>{meta.label}</span>
              </button>
            );
          })}

          {/* STEMPEL (im Kinder-Modus direkt als grosse Zauberleiste, sonst Aufklapp-Knopf) */}
          {istKind ? (
            <div className="flex items-center gap-1 px-1">
              {modusDef.stempel.map((st) => {
                const istStempelAktiv = tool === 'stamp' && activeStamp === st;
                return (
                  <button
                    key={st}
                    type="button"
                    data-insel-btn={istStempelAktiv ? 'werkzeug-aktiv' : 'werkzeug'}
                    onMouseEnter={() =>
                      setHoverInfo({
                        titel: `Zauber-Stempel ${st}`,
                        text: 'Antippen und danach überall aufs Blatt stempeln!',
                      })
                    }
                    onMouseLeave={() => setHoverInfo(null)}
                    onClick={() => {
                      onSelectStamp(st);
                      onChangeTool('stamp');
                    }}
                    className="w-8 h-8 rounded-xl text-base flex items-center justify-center transition hover:scale-110"
                  >
                    {st}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="relative">
              <button
                type="button"
                data-insel-btn={tool === 'stamp' ? 'werkzeug-aktiv' : 'werkzeug'}
                onMouseEnter={() =>
                  setHoverInfo({
                    titel: 'Stempel & Symbole',
                    text: WERKZEUG_METADATEN.stamp.tipp,
                  })
                }
                onMouseLeave={() => setHoverInfo(null)}
                onClick={() => {
                  onChangeTool('stamp');
                  setStampMenuOpen((v) => !v);
                }}
                className="rounded-xl px-2.5 py-1.5 text-xs font-bold transition"
              >
                {activeStamp}
              </button>
              {stampMenuOpen && (
                <div
                  data-mx-tint="studio"
                  data-insel-flaeche="karte"
                  className="absolute left-0 top-10 z-30 rounded-2xl border shadow-xl p-1.5 flex items-center gap-1"
                >
                  {modusDef.stempel.map((st) => (
                    <button
                      key={st}
                      type="button"
                      data-insel-btn={activeStamp === st ? 'werkzeug-aktiv' : 'werkzeug'}
                      onClick={() => {
                        onSelectStamp(st);
                        onChangeTool('stamp');
                        setStampMenuOpen(false);
                      }}
                      className="w-8 h-8 rounded-xl text-sm font-bold hover:scale-110 transition"
                    >
                      {st}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TECHNIK-EXTRA: Magnet-Raster 24px */}
          {modus === 'technik' && (
            <button
              type="button"
              data-insel-btn={magnetSnap ? 'werkzeug-aktiv' : 'werkzeug'}
              onMouseEnter={() =>
                setHoverInfo({
                  titel: '🧲 Magnet-Raster (24 px)',
                  text: 'Lässt Linien, Rahmen, Pfeile und Kärtchen exakt auf den Kreuzungspunkten des Technik-Rasters einrasten!',
                })
              }
              onMouseLeave={() => setHoverInfo(null)}
              onClick={onToggleMagnetSnap}
              className="inline-flex items-center gap-1 rounded-xl px-2 py-1.5 text-xs font-bold transition"
            >
              <Grid className="w-3.5 h-3.5" />
              <span>🧲 Raster</span>
            </button>
          )}

          <div className="h-5 w-px bg-slate-300 mx-0.5" />

          {/* ECHTE FARBTÖPFE */}
          <div
            className="flex items-center gap-1.5 px-1"
            onMouseEnter={() =>
              setHoverInfo({
                titel: '🎨 Stiftfarbe wählen',
                text: 'Tipp: Mit Rechtsklick (oder 0,45 Sek. Stift-Halten) öffnest du überall auf dem Blatt das große 360°-Farbrad!',
              })
            }
            onMouseLeave={() => setHoverInfo(null)}
          >
            {farbenListe.map((c) => {
              const selected = color.toLowerCase() === c.toLowerCase() && tool !== 'eraser';
              return (
                <button
                  key={c}
                  type="button"
                  onClick={() => {
                    onChangeColor(c);
                    if (tool === 'eraser' || tool === 'select') onChangeTool('pen');
                  }}
                  style={{
                    backgroundColor: c,
                    borderColor: c.toLowerCase() === '#ffffff' ? '#64748B' : 'rgba(15,23,42,0.28)',
                    boxShadow: selected ? '0 0 0 2px #FFFDF9, 0 0 0 4px #0F172A' : 'none',
                  }}
                  className={`${istKind ? 'w-7 h-7' : 'w-5 h-5'} rounded-full border transition-transform ${
                    selected ? 'scale-115' : 'hover:scale-110'
                  }`}
                />
              );
            })}
          </div>

          <div className="h-5 w-px bg-slate-300 mx-0.5" />

          {/* GANZEN STRICH LÖSCHEN KNOPF (sobald ein Strich/Objekt angeklickt wurde!) */}
          {selectedElId && (
            <button
              type="button"
              onClick={onDeleteSelectedElement}
              style={{ backgroundColor: '#DC2626', color: '#FFFFFF' }}
              className="inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-bold shadow-sm hover:opacity-90 transition animate-in fade-in"
              title="Markierten Strich komplett löschen (oder Entf-Taste drücken)"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Strich löschen</span>
            </button>
          )}

          <button
            type="button"
            data-insel-btn="werkzeug"
            onClick={onUndo}
            disabled={!canUndo}
            title="Letzten Strich rückgängig machen"
            className="p-1.5 rounded-xl disabled:opacity-35"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            data-insel-btn="werkzeug"
            onClick={onRedo}
            disabled={!canRedo}
            title="Wiederherstellen"
            className="p-1.5 rounded-xl disabled:opacity-35"
          >
            <Redo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            data-insel-btn="werkzeug"
            onClick={onClearPage}
            title="Ganzes Blatt leeren"
            className="p-1.5 rounded-xl"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>

        {/* RECHTS: Papier, Gedanken/Kindergeschichte, Speichern, In Chat & Freies Blatt */}
        <div
          data-mx-tint="studio"
          data-insel-flaeche="leiste"
          className="pointer-events-auto flex flex-wrap items-center gap-1.5 rounded-2xl border shadow-lg px-2 py-1.5 backdrop-blur-md"
        >
          {!istKind && (
            <div className="relative">
              <button
                type="button"
                data-insel-btn="werkzeug"
                onClick={(e) => {
                  const box = containerRef.current?.getBoundingClientRect();
                  const btn = e.currentTarget.getBoundingClientRect();
                  if (box) setPaperMenuAlign(btn.left - box.left < 230 ? 'left' : 'right');
                  setPaperMenuOpen((v) => !v);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-bold"
                title="Papierfarbe & Lineatur wechseln"
              >
                <span
                  style={{ backgroundColor: activeMoodSpec.bgHex }}
                  className="w-3.5 h-3.5 rounded-full border border-slate-400 inline-block"
                />
                <span className="hidden xl:inline">{activeMoodSpec.label}</span>
              </button>

              {paperMenuOpen && (
                <div
                  data-mx-tint="studio"
                  data-insel-flaeche="karte"
                  className={`absolute ${
                    paperMenuAlign === 'left' ? 'left-0' : 'right-0'
                  } top-11 z-30 w-56 rounded-2xl border shadow-2xl p-2.5 space-y-2`}
                >
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    Papierfarbe
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(Object.keys(PAPIER_STIMMUNGEN) as PapierStimmungId[]).map((mId) => {
                      const sp = PAPIER_STIMMUNGEN[mId];
                      return (
                        <button
                          key={mId}
                          type="button"
                          onClick={() => {
                            onChangePaperMood(mId);
                            setPaperMenuOpen(false);
                          }}
                          style={{
                            backgroundColor: sp.bgHex,
                            color: sp.defaultInk,
                            borderColor: paperMood === mId ? '#D97706' : '#CBD5E1',
                          }}
                          className="rounded-xl border-2 px-2 py-1.5 text-[11px] font-bold text-left"
                        >
                          {sp.label}
                        </button>
                      );
                    })}
                  </div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 pt-1">
                    Lineatur
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {([
                      ['dots', '⠿ Punkte'],
                      ['grid', '▦ Karo'],
                      ['blank', '⬜ Blanko'],
                    ] as const).map(([pat, lbl]) => (
                      <button
                        key={pat}
                        type="button"
                        data-insel-btn={paperPattern === pat ? 'werkzeug-aktiv' : 'werkzeug'}
                        onClick={() => {
                          onChangePaperPattern(pat);
                          setPaperMenuOpen(false);
                        }}
                        className="rounded-lg py-1 text-[10px] font-bold"
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {istKind ? (
            <button
              type="button"
              onClick={onStartRollerModeDialog}
              style={{ backgroundColor: '#7C3AED', color: '#FFFFFF' }}
              className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold shadow hover:opacity-95 transition"
            >
              <Sparkles className="w-4 h-4" />
              <span>🧚 Geschichte erzählen!</span>
            </button>
          ) : (
            <button
              type="button"
              data-insel-btn={thoughtsOpen ? 'werkzeug-aktiv' : 'modus-aktiv'}
              onMouseEnter={() =>
                setHoverInfo({
                  titel: '📖 Gedanken-Buch & KI-Auswahl',
                  text: 'Eigene Gedanken sprechen/schreiben, Wunsch-KI wählen und im Roller (🌿 Skizzen-Gespräche) besprechen!',
                })
              }
              onMouseLeave={() => setHoverInfo(null)}
              onClick={onToggleThoughts}
              className="inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition"
            >
              <BookOpen className="w-4 h-4" />
              <span>Gedanken</span>
            </button>
          )}

          {!istKind && (
            <button
              type="button"
              data-insel-btn="werkzeug"
              onClick={onTriggerImageUpload}
              title="Bild aufs Blatt legen (oder Strg+V)"
              className="inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-bold"
            >
              <ImagePlus className="w-4 h-4" />
            </button>
          )}

          <button
            type="button"
            data-insel-btn="werkzeug"
            onClick={onSaveExplicit}
            title="Blatt sichern (speichert auch automatisch mit)"
            className="inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-bold"
          >
            {savedBadge ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}
          </button>

          <button
            type="button"
            data-insel-btn="werkzeug"
            onClick={onDownloadPng}
            title="Als PNG in Matrixel-Heimat/Atelier speichern"
            className="inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-bold"
          >
            <Download className="w-4 h-4" />
            <span>PNG</span>
          </button>
          <MxSpeicherortPille typ="atelier" compact />

          <button
            type="button"
            onClick={onSendToCurrentChat}
            style={{ backgroundColor: '#D97706', color: '#FFFFFF' }}
            onMouseEnter={() =>
              setHoverInfo({
                titel: '💬 In aktuellen Chat legen',
                text: 'Hängt das gezeichnete Blatt als Bild unten an deinen gerade offenen Haupt-Chat an.',
              })
            }
            onMouseLeave={() => setHoverInfo(null)}
            className="inline-flex items-center gap-1.5 rounded-xl shadow px-3 py-1.5 text-xs font-bold hover:brightness-110 transition"
          >
            <MessageSquarePlus className="w-4 h-4" />
            <span>{sentFeedback ? '✅ Im Chat!' : 'In Chat'}</span>
          </button>

          <button
            type="button"
            data-insel-btn="werkzeug"
            onClick={onEnterZenMode}
            title="Menüleiste ausblenden (Tab-Taste)"
            aria-label="Menüleiste ausblenden"
            className="inline-flex items-center justify-center rounded-xl px-2 py-1.5 text-xs font-bold"
          >
            <ChevronUp className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* SOFORT SICHTBARE, INFORMATIVE WERKZEUG-ERKLÄRUNG */}
      {hoverInfo && (
        <div
          data-mx-tint="studio"
          data-insel-flaeche="tooltip"
          className="pointer-events-none self-start rounded-xl px-3 py-1.5 text-[11px] shadow-xl flex items-center gap-2 animate-in fade-in duration-100"
        >
          <span className="font-bold text-amber-300">{hoverInfo.titel}:</span>
          <span>{hoverInfo.text}</span>
        </div>
      )}
    </div>
  );
};
