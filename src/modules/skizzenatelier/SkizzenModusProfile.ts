import type {
  PapierLineaturId,
  PapierStimmungId,
  SkizzenModusId,
  SkizzenWerkzeug,
  StrichStaerke,
  ZeichenElement,
} from './SkizzenModelle';

export interface SkizzenModusDefinition {
  id: SkizzenModusId;
  kurzName: string;
  emoji: string;
  beschreibung: string;
  standardPapier: PapierStimmungId;
  standardLineatur: PapierLineaturId;
  standardStaerke: StrichStaerke;
  standardFarbe: string;
  sichtbareWerkzeuge: SkizzenWerkzeug[];
  stempel: string[];
  rollerKnopfText: string;
  baueRollerPrompt: (blattTitel: string, mappeName: string, eigeneGedanken: string) => string;
}

export class SkizzenModusKatalog {
  private readonly profile: Record<SkizzenModusId, SkizzenModusDefinition> = {
    kritzeln: {
      id: 'kritzeln',
      kurzName: 'Kritzeln',
      emoji: '✏️',
      beschreibung: 'Schnelles, freies Ideen- & Alltags-Blatt ohne Schnörkel',
      standardPapier: 'white',
      standardLineatur: 'dots',
      standardStaerke: 6,
      standardFarbe: '#0F172A',
      sichtbareWerkzeuge: ['pen', 'line', 'arrow', 'rect', 'circle', 'text', 'card', 'crop', 'select', 'eraser'],
      stempel: ['①', '②', '③', '?', '!', '⚡', '★', '✅'],
      rollerKnopfText: '💡 Ideen im Roller zusammenfassen',
      baueRollerPrompt: (titel, mappe, gedanken) =>
        [
          `Hier ist meine Handskizze „${titel}“ (Mappe: ${mappe}).`,
          gedanken.trim() ? `Meine Stichworte dazu:\n"${gedanken.trim()}"` : '',
          'Bitte fasse die sichtbaren Ideen, Zusammenhänge und nächsten Schritte klar, übersichtlich und auf den Punkt zusammen.',
        ]
          .filter(Boolean)
          .join('\n\n'),
    },

    philosoph: {
      id: 'philosoph',
      kurzName: 'Philosoph',
      emoji: '🌿',
      beschreibung: 'Elfenbein-Blatt mit Denk-Vorlagen, Farbsymbolik & Geistesverwandten (Steiner, Goethe…)',
      standardPapier: 'ivory',
      standardLineatur: 'dots',
      standardStaerke: 6,
      standardFarbe: '#1E293B',
      sichtbareWerkzeuge: ['pen', 'line', 'arrow', 'rect', 'circle', 'text', 'card', 'crop', 'select', 'eraser'],
      stempel: ['☯', '★', '∞', '①', '②', '③', '?', '!'],
      rollerKnopfText: '✨ Im Roller philosophieren & spiegeln',
      baueRollerPrompt: (titel, mappe, gedanken) =>
        [
          `Ich habe das philosophische Gedankenblatt „${titel}“ (Mappe: ${mappe}) gezeichnet.`,
          gedanken.trim()
            ? `Meine eigenen Gedanken dazu:\n"${gedanken.trim()}"`
            : '(Lies den Gedanken direkt aus der Geometrie, den Begriffen, Pfeilen und der Farbwahl der Skizze.)',
          'Bitte spiegle und dokumentiere diese Skizze warmherzig und FÜR JEDEN MENSCHEN VERSTÄNDLICH in 3 Abschnitten:',
          '1. **Was die Skizze zeigt** (Räumliche Ordnung, Fluss, Polaritäten & Farbsymbolik)',
          '2. **Der Kerngedanke – einfach & lebendig erklärt** (so anschaulich, dass man es jedem Freund vorlesen kann)',
          '3. **Geistesverwandte** (2–3 Denker wie Rudolf Steiner, Goethe, Platon, Heraklit oder C.G. Jung, die ähnlich gedacht haben – und worin die Parallele liegt).',
        ].join('\n\n'),
    },

    technik: {
      id: 'technik',
      kurzName: 'Technik',
      emoji: '🛠️',
      beschreibung: 'Präzise Blaupause / Karo-Raster mit Live-Maßband (px) & Magnet-Raster',
      standardPapier: 'blueprint',
      standardLineatur: 'grid',
      standardStaerke: 3,
      standardFarbe: '#38BDF8',
      sichtbareWerkzeuge: ['pen', 'line', 'arrow', 'rect', 'circle', 'text', 'card', 'crop', 'select', 'eraser'],
      stempel: ['⚙️', '⚡', '🗄️', '🔒', '①', '②', '③', '✅'],
      rollerKnopfText: '🛠️ Im Roller technisch analysieren',
      baueRollerPrompt: (titel, mappe, gedanken) =>
        [
          `Hier ist meine technische Architektur- / Konstruktions-Skizze „${titel}“ (Mappe: ${mappe}).`,
          gedanken.trim() ? `Technische Notizen:\n"${gedanken.trim()}"` : '',
          'Analysiere den Entwurf als erfahrener System-Architekt & Uhrmacher:',
          '1. **Erkannte Bauteile & Daten-/Kraftfluss**',
          '2. **Mögliche Engpässe, Kantenfälle oder Vereinfachungen**',
          '3. **Sauberer, modularer Umsetzungsplan Schritt für Schritt**.',
        ]
          .filter(Boolean)
          .join('\n\n'),
    },

    kind: {
      id: 'kind',
      kurzName: 'Kind',
      emoji: '🖍️',
      beschreibung: 'Große bunte Stifte, Zauber-Stempel & Vorlese-Geschichten ohne Technik-Ballast!',
      standardPapier: 'white',
      standardLineatur: 'blank',
      standardStaerke: 12,
      standardFarbe: '#EF4444',
      sichtbareWerkzeuge: ['pen', 'line', 'circle', 'select', 'eraser'],
      stempel: ['🌟', '🦋', '🚀', '🐱', '🌈', '❤️', '👑', '🦖'],
      rollerKnopfText: '🧚 Geschichte zu meinem Bild erzählen!',
      baueRollerPrompt: (titel, _mappe, gedanken) =>
        [
          `Schau mal, dieses Bild („${titel}“) wurde im Kinder-Atelier gemalt!`,
          gedanken.trim() ? `Dazu wurde erzählt:\n"${gedanken.trim()}"` : '',
          'Bestaune zuerst liebevoll die Farben und Figuren auf dem Bild und erzähle dann eine warme, fantasievolle, kindgerechte Vorlese-Geschichte (ca. 150–250 Wörter), in der genau das Gemalte lebendig wird!',
        ]
          .filter(Boolean)
          .join('\n\n'),
    },
  };

  public holeModus(id?: SkizzenModusId): SkizzenModusDefinition {
    return (id && this.profile[id]) || this.profile.philosoph;
  }

  public alleModi(): SkizzenModusDefinition[] {
    return [this.profile.kritzeln, this.profile.philosoph, this.profile.technik, this.profile.kind];
  }

  /**
   * 3 verblüffende 1-Klick-Denkbühnen fuer leere Philosophie-Blaetter
   */
  public erstellePhilosophieVorlage(
    art: 'polaritaet' | 'dreiheit' | 'verwandlung',
    breite: number,
    hoehe: number
  ): ZeichenElement[] {
    const cx = Math.max(360, Math.round(breite / 2));
    const cy = Math.max(250, Math.round(hoehe / 2));
    const ts = Date.now();

    if (art === 'polaritaet') {
      return [
        { id: `tpl-${ts}-1`, tool: 'card', color: '#2563EB', width: 6, fontSize: 20, points: [{ x: cx - 280, y: cy }], text: 'Pol A\n(Ruhe / Form)' },
        { id: `tpl-${ts}-2`, tool: 'card', color: '#EF4444', width: 6, fontSize: 20, points: [{ x: cx + 170, y: cy }], text: 'Pol B\n(Bewegung / Kraft)' },
        { id: `tpl-${ts}-3`, tool: 'circle', color: '#D97706', width: 6, points: [{ x: cx - 75, y: cy - 75 }, { x: cx + 75, y: cy + 75 }] },
        { id: `tpl-${ts}-4`, tool: 'text', color: '#B45309', width: 6, fontSize: 20, points: [{ x: cx - 48, y: cy + 6 }], text: 'Synthese' },
        { id: `tpl-${ts}-5`, tool: 'arrow', color: '#2563EB', width: 3, points: [{ x: cx - 145, y: cy }, { x: cx - 82, y: cy }] },
        { id: `tpl-${ts}-6`, tool: 'arrow', color: '#EF4444', width: 3, points: [{ x: cx + 150, y: cy }, { x: cx + 82, y: cy }] },
      ];
    }

    if (art === 'dreiheit') {
      return [
        { id: `tpl-${ts}-1`, tool: 'card', color: '#9333EA', width: 6, fontSize: 20, points: [{ x: cx - 55, y: cy - 135 }], text: '✦ Geist / Idee' },
        { id: `tpl-${ts}-2`, tool: 'card', color: '#D97706', width: 6, fontSize: 20, points: [{ x: cx - 245, y: cy + 105 }], text: '♡ Seele / Erleben' },
        { id: `tpl-${ts}-3`, tool: 'card', color: '#16A34A', width: 6, fontSize: 20, points: [{ x: cx + 105, y: cy + 105 }], text: '❖ Leib / Tat' },
        { id: `tpl-${ts}-4`, tool: 'arrow', color: '#64748B', width: 3, points: [{ x: cx - 35, y: cy - 95 }, { x: cx - 155, y: cy + 65 }] },
        { id: `tpl-${ts}-5`, tool: 'arrow', color: '#64748B', width: 3, points: [{ x: cx + 35, y: cy - 95 }, { x: cx + 155, y: cy + 65 }] },
        { id: `tpl-${ts}-6`, tool: 'arrow', color: '#64748B', width: 3, points: [{ x: cx - 85, y: cy + 105 }, { x: cx + 85, y: cy + 105 }] },
      ];
    }

    return [
      { id: `tpl-${ts}-1`, tool: 'card', color: '#1E293B', width: 6, fontSize: 20, points: [{ x: cx - 300, y: cy }], text: '① Ursprung\n(Samen)' },
      { id: `tpl-${ts}-2`, tool: 'arrow', color: '#D97706', width: 6, points: [{ x: cx - 155, y: cy }, { x: cx - 75, y: cy }] },
      { id: `tpl-${ts}-3`, tool: 'card', color: '#D97706', width: 6, fontSize: 20, points: [{ x: cx - 60, y: cy }], text: '② Verwandlung\n(Prozess)' },
      { id: `tpl-${ts}-4`, tool: 'arrow', color: '#16A34A', width: 6, points: [{ x: cx + 95, y: cy }, { x: cx + 175, y: cy }] },
      { id: `tpl-${ts}-5`, tool: 'card', color: '#16A34A', width: 6, fontSize: 20, points: [{ x: cx + 190, y: cy }], text: '③ Frucht\n(Erkenntnis)' },
    ];
  }
}

export const skizzenModusKatalog = new SkizzenModusKatalog();
