import { ueberGedaechtnisDatenbank } from './UeberGedaechtnisDatenbank.ts';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface WerkzeugDateiEintrag {
  path: string;
  lines: number;
  isOop: boolean;
  overLimit: boolean;
  classes: string[];
  exports: string[];
  routes: string[];
}

export interface WerkzeugAkte {
  id: string;
  titel: string;
  beschreibung: string;
  gesamtDateien: number;
  oopDateien: number;
  monolithen: number;
  kiWartungsNotizen: string[];
  dateien: WerkzeugDateiEintrag[];
}

const WERKZEUG_REGELN: Array<{
  id: string;
  titel: string;
  beschreibung: string;
  match: (p: string) => boolean;
}> = [
  {
    id: 'skizzenatelier',
    titel: '🎨 Skizzenatelier & Gedanken-Buch',
    beschreibung: '4 Zeichen-Modi (Kritzeln, Philosoph, Technik, Kind), Mappen-Album & Roller-Chat-Brücke.',
    match: (p) => p.includes('skizzenatelier') || p.includes('Whiteboard'),
  },
  {
    id: 'dateimanager',
    titel: '📁 Datei-Manager & Matrixel-Heimat',
    beschreibung: 'Linux-Heimatordner, Tablet-IndexedDB-Heimat & 🔒 KI-Zugriffsschloss.',
    match: (p) => p.includes('fileManager') || p.includes('workspaceFolder') || p.includes('fileExport'),
  },
  {
    id: 'atelier-easel',
    titel: '🖼️ Bild-Atelier & Leuchttisch',
    beschreibung: 'Bild-Generierung, Figuren-Speicher, Leuchttisch-Raster & Prompt-Rezeptbuch.',
    match: (p) => p.includes('easel') || p.includes('Easel'),
  },
  {
    id: 'werkbank',
    titel: '🔧 Code-Werkbank & Trockendock',
    beschreibung: 'wbOrchestrator, wbRepoGraph, wbPatchEngine & Code-Inspektion.',
    match: (p) => p.includes('workbench') || p.includes('Workbench') || p.includes('ScreenCapture'),
  },
  {
    id: 'chat-navigation',
    titel: '📿 Chat-Navigation, Suche & Perlen',
    beschreibung: 'Nachrichtenliste, Perlen-Inhaltsverzeichnis, Sprung-Bus & Tresor-Volltextsuche.',
    match: (p) =>
      p.includes('chatNavigation') ||
      p.includes('ChatMessage') ||
      p.includes('ChatComposer') ||
      p.includes('Sidebar.tsx') ||
      p.includes('MarkdownRenderer'),
  },
  {
    id: 'desktop-terminal',
    titel: '🖥️ Matrixel-OS Schreibtisch & Terminal',
    beschreibung: 'Spalten-Desktop, Snap-Docks & Terminal-Schnittstelle (PC & Raspberry Pi).',
    match: (p) =>
      p.includes('modules/desktop') ||
      p.includes('DesktopKiosk') ||
      p.includes('osDock') ||
      p.includes('terminalRoutes'),
  },
  {
    id: 'sync-tresor',
    titel: '🍓 Heim-Sync, Cloud-Sync & Tresor v2',
    beschreibung: 'Raspberry-Pi Heim-Sync (/rest/v1), P2P, Cloud-Sync & lokaler Disk/IDB-Tresor.',
    match: (p) =>
      p.includes('server/sync') ||
      p.includes('heimSync') ||
      p.includes('Vault') ||
      p.includes('Sync') ||
      p.includes('Cloud'),
  },
  {
    id: 'gedaechtnis-board',
    titel: '🧠 Über-Gedächtnis & Notiz-/To-Do-Board',
    beschreibung: 'Wissens-Datenbank, 3-Ebenen-Gedächtnis & To-Do-/Pinwand-Listen.',
    match: (p) =>
      p.includes('ueberGedaechtnis') ||
      p.includes('server/memory') ||
      p.includes('memory') ||
      p.includes('Memory') ||
      p.includes('notesTodo') ||
      p.includes('NotesTodo'),
  },
  {
    id: 'ki-kern-modelle',
    titel: '🤖 KI-Modelle, Sprache & Konferenz',
    beschreibung: 'MxModelSelector, LLM-Clients, Spracheingabe & Konferenz-Modus.',
    match: (p) =>
      p.includes('core/models') ||
      p.includes('llm') ||
      p.includes('gemini') ||
      p.includes('conference') ||
      p.includes('SprachEingabe') ||
      p.includes('useRunGeneration'),
  },
  {
    id: 'design-sprache',
    titel: '🎭 Design-Pakete, Hebamme & i18n',
    beschreibung: 'Modulare Design-Packs, Übersetzungen, Header & System-Hebamme.',
    match: () => true,
  },
];

export class WerkzeugKatalogEngine {
  private readonly tresorDir: string;

  constructor() {
    this.tresorDir =
      process.env.MATRIXEL_TRESOR_DIR || path.join(os.homedir(), 'Matrixel-Tresor');
    fs.mkdirSync(this.tresorDir, { recursive: true });
  }

  public speichereWartungsNotiz(werkzeugId: string, notiz: string): string[] {
    return ueberGedaechtnisDatenbank.speichereWerkzeugNotiz(werkzeugId, notiz);
  }

  public holeAlleWerkzeugAkten(): WerkzeugAkte[] {
    const idxPfad = path.join(this.tresorDir, 'repo-architektur-index.json');
    let files: WerkzeugDateiEintrag[] = [];
    if (fs.existsSync(idxPfad)) {
      try {
        const raw = JSON.parse(fs.readFileSync(idxPfad, 'utf8')) as {
          files?: WerkzeugDateiEintrag[];
        };
        if (Array.isArray(raw.files)) files = raw.files;
      } catch {}
    }
    const notizen = ueberGedaechtnisDatenbank.ladeWerkzeugNotizen();
    const eimer = new Map<string, WerkzeugDateiEintrag[]>();
    for (const r of WERKZEUG_REGELN) eimer.set(r.id, []);

    for (const f of files) {
      const ziel = WERKZEUG_REGELN.find((r) => r.match(f.path)) || WERKZEUG_REGELN[WERKZEUG_REGELN.length - 1];
      eimer.get(ziel.id)!.push(f);
    }

    return WERKZEUG_REGELN.map((r) => {
      const list = (eimer.get(r.id) || []).sort((a, b) => b.lines - a.lines);
      return {
        id: r.id,
        titel: r.titel,
        beschreibung: r.beschreibung,
        gesamtDateien: list.length,
        oopDateien: list.filter((d) => d.isOop).length,
        monolithen: list.filter((d) => d.overLimit).length,
        kiWartungsNotizen: notizen[r.id] || [],
        dateien: list,
      };
    });
  }
}

export const werkzeugKatalogEngine = new WerkzeugKatalogEngine();
