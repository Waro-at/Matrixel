import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export type WissensKategorie = 'sicherung' | 'architektur' | 'build' | 'raspberry' | 'bauteile' | 'notiz';

export interface WissensKarte {
  id: string;
  titel: string;
  kategorie: WissensKategorie;
  kurzEssenz: string;
  inhalt: string;
  gesperrt: boolean;
  immerImPrompt: boolean;
  updatedAt: number;
}

export interface ModulReadmeInfo {
  modulPfad: string;
  titel: string;
  zusammenfassung: string;
  updatedAt: number;
}

interface DatenbankDatei {
  version: 1;
  updatedAt: number;
  cards: WissensKarte[];
  toolNotes?: Record<string, string[]>;
}

const STANDARD_KARTEN: WissensKarte[] = [
  {
    id: 'tresor-sicherung',
    titel: '🛡️ Tresor & Notfall-Sicherungsstrategie',
    kategorie: 'sicherung',
    kurzEssenz: 'Tresor: ~/Matrixel-Tresor/ | Vor-Reset-Backup: Sicherheitskopien/vor-notfall-reset-* | Nach jedem TSC_EXIT=0 sofort GRUEN-Snapshot sichern!',
    inhalt: [
      '1. Notfall-Reset (🛟) legt vor dem Git-Reset automatisch eine 1:1-Kopie von src/ unter ~/Matrixel-Tresor/Sicherheitskopien/vor-notfall-reset-<timestamp>/src an.',
      '2. Pflicht nach jedem grünen `npx tsc --noEmit`: Sofort Snapshot unter ~/Matrixel-Tresor/Sicherheitskopien/v<version>-<thema>-GRUEN-<YYYYMMDD-HHMMSS>/ sichern.',
      '3. Externe 4TB-Platte wird über backup_projekte.sh (ohne node_modules/venv/.git) gesichert.',
    ].join('\n'),
    gesperrt: true,
    immerImPrompt: true,
    updatedAt: 1797428000000,
  },
  {
    id: 'uhrmacher-architektur',
    titel: '🏛️ Uhrmacher-Gesetze & Studio-Insel-Schutz',
    kategorie: 'architektur',
    kurzEssenz: 'Dateien < 600 Zeilen, deutsche OOP-Module, Spalten/Snap-Docks statt Windows-Fenster, helle Studio-Elemente immer mit data-mx-tint="studio" schützen.',
    inhalt: [
      '1. Strikte Modularität (< 600 Zeilen), keine hartcodierten Modellnamen oder starren Pixel-Weichen.',
      '2. Handy (< 768px) kompakt; Tablet (≥ 768px), PC & Raspberry Pi nutzen das Spalten-Matrixel-OS.',
      '3. Helle Studio-Leisten/Schienen (wie Skizzenatelier) brauchen data-mx-tint="studio", damit designBridge.css sie in Dark-Themes nicht überschreibt.',
    ].join('\n'),
    gesperrt: true,
    immerImPrompt: true,
    updatedAt: 1797428000000,
  },
  {
    id: 'build-release-v220',
    titel: '📦 Build, APK & Versionierung (v2.20.0)',
    kategorie: 'build',
    kurzEssenz: 'Version synchron in src/version.ts, package.json & android/app/build.gradle (v2.20.0 / code 30). Prüfkette: npx tsc --noEmit -> npm run build.',
    inhalt: [
      '1. Vor jedem APK-/AppImage-Bau: `npx tsc --noEmit` und `npm run build` (führt compile-manual.cjs & check-i18n.mjs aus).',
      '2. Android Hardware-Screenshot nutzt MatrixelMediaPlugin.captureWebView (@PluginMethod).',
    ].join('\n'),
    gesperrt: true,
    immerImPrompt: true,
    updatedAt: 1797428000000,
  },
  {
    id: 'raspberry-heim-sync',
    titel: '🍓 Raspberry Pi 4 Server & E2EE Heim-Sync',
    kategorie: 'raspberry',
    kurzEssenz: 'Raspberry Pi 4 (8GB, Sabrent 256GB SSD, 192.168.0.145) bietet lokalen E2EE-Sync unter /rest/v1/conversations & /rest/v1/messages + /api/memory-db/sync.',
    inhalt: [
      '1. Heim-Sync-Tresor im Matrixel-Server ersetzt Supabase lokal oder per Tailscale inkl. 14-Tage-Snapshots.',
      '2. Über-Gedächtnis-DB lässt sich zwischen PC, Raspberry Pi und Tablet über POST /api/memory-db/sync abgleichen.',
    ].join('\n'),
    gesperrt: true,
    immerImPrompt: true,
    updatedAt: 1797428000000,
  },
  {
    id: 'zentrale-bauteile',
    titel: '🧩 Wiederverwendbare Einmal-Bauteile',
    kategorie: 'bauteile',
    kurzEssenz: 'KI-Wahl nur über <MxModelSelector />, Mikrofon über <SprachEingabeKnopf /> (mx-cmp-icon), Dateien über defaultFileManagerClient.',
    inhalt: [
      '1. MxModelSelector (src/core/models/MxModelSelector.tsx) für alle KI-Auswahlfelder.',
      '2. SprachEingabeKnopf (src/components/shared/SprachEingabeKnopf.tsx) für Spracheingabe.',
      '3. Datei-Heimat: Linux-SSD am PC/Pi, IndexedDB (tabletHomeVaultAdapter.ts) am Android-Tablet.',
    ].join('\n'),
    gesperrt: true,
    immerImPrompt: true,
    updatedAt: 1797428000000,
  },
];

export class UeberGedaechtnisDatenbank {
  private readonly dbPfad: string;
  private readonly projektWurzel: string;

  constructor() {
    const tresorBasis =
      process.env.MATRIXEL_TRESOR_DIR || path.join(os.homedir(), 'Matrixel-Tresor');
    fs.mkdirSync(tresorBasis, { recursive: true });
    this.dbPfad = path.join(tresorBasis, 'ueber-gedaechtnis-db.json');
    this.projektWurzel = process.cwd();
  }

  public ladeKarten(): WissensKarte[] {
    try {
      if (!fs.existsSync(this.dbPfad)) {
        this.speichereKarten(STANDARD_KARTEN);
        return [...STANDARD_KARTEN];
      }
      const raw = JSON.parse(fs.readFileSync(this.dbPfad, 'utf8')) as DatenbankDatei;
      const karten = Array.isArray(raw.cards) ? raw.cards : [];
      const vorhandeneIds = new Set(karten.map((k) => k.id));
      let geaendert = false;
      for (const std of STANDARD_KARTEN) {
        if (!vorhandeneIds.has(std.id)) {
          karten.push(std);
          geaendert = true;
        }
      }
      if (geaendert) this.speichereKarten(karten);
      return karten;
    } catch {
      return [...STANDARD_KARTEN];
    }
  }

  private leseRohDatei(): DatenbankDatei {
    try {
      if (fs.existsSync(this.dbPfad)) {
        const raw = JSON.parse(fs.readFileSync(this.dbPfad, 'utf8')) as DatenbankDatei;
        return {
          version: 1,
          updatedAt: raw.updatedAt || Date.now(),
          cards: Array.isArray(raw.cards) ? raw.cards : [],
          toolNotes: raw.toolNotes && typeof raw.toolNotes === 'object' ? raw.toolNotes : {},
        };
      }
    } catch {}
    return { version: 1, updatedAt: Date.now(), cards: [...STANDARD_KARTEN], toolNotes: {} };
  }

  private speichereKarten(cards: WissensKarte[], toolNotesOverride?: Record<string, string[]>): void {
    const alt = fs.existsSync(this.dbPfad) ? this.leseRohDatei() : { toolNotes: {} };
    const payload: DatenbankDatei = {
      version: 1,
      updatedAt: Date.now(),
      cards,
      toolNotes: toolNotesOverride ?? alt.toolNotes ?? {},
    };
    fs.writeFileSync(this.dbPfad, JSON.stringify(payload, null, 2), 'utf8');
  }

  public ladeWerkzeugNotizen(): Record<string, string[]> {
    return this.leseRohDatei().toolNotes || {};
  }

  public speichereWerkzeugNotiz(werkzeugId: string, notiz: string): string[] {
    const daten = this.leseRohDatei();
    const alle = daten.toolNotes || {};
    const liste = Array.isArray(alle[werkzeugId]) ? alle[werkzeugId] : [];
    const eintrag = `[${new Date().toLocaleDateString('de-AT')}] ${notiz.trim()}`;
    if (!liste.includes(eintrag)) liste.unshift(eintrag);
    alle[werkzeugId] = liste.slice(0, 20);
    this.speichereKarten(this.ladeKarten(), alle);
    return alle[werkzeugId];
  }

  public karteSpeichern(
    eingabe: Partial<WissensKarte> & { id: string; titel: string },
    erlaubeGesperrteAenderung = false
  ): { ok: boolean; error?: string; card?: WissensKarte } {
    const karten = this.ladeKarten();
    const idx = karten.findIndex((k) => k.id === eingabe.id);
    if (idx !== -1 && karten[idx].gesperrt && !erlaubeGesperrteAenderung) {
      return { ok: false, error: 'Karte ist schreibgeschützt (🔒).' };
    }
    const neu: WissensKarte = {
      id: eingabe.id.trim(),
      titel: eingabe.titel.trim(),
      kategorie: eingabe.kategorie || karten[idx]?.kategorie || 'notiz',
      kurzEssenz: (eingabe.kurzEssenz ?? karten[idx]?.kurzEssenz ?? '').trim(),
      inhalt: (eingabe.inhalt ?? karten[idx]?.inhalt ?? '').trim(),
      gesperrt: eingabe.gesperrt ?? karten[idx]?.gesperrt ?? false,
      immerImPrompt: eingabe.immerImPrompt ?? karten[idx]?.immerImPrompt ?? true,
      updatedAt: Date.now(),
    };
    if (idx === -1) karten.push(neu);
    else karten[idx] = neu;
    this.speichereKarten(karten);
    return { ok: true, card: neu };
  }

  public karteLoeschen(id: string, erlaubeGesperrt = false): { ok: boolean; error?: string } {
    const karten = this.ladeKarten();
    const ziel = karten.find((k) => k.id === id);
    if (!ziel) return { ok: true };
    if (ziel.gesperrt && !erlaubeGesperrt) {
      return { ok: false, error: 'Schreibgeschützte Karte (🔒) kann nicht gelöscht werden.' };
    }
    this.speichereKarten(karten.filter((k) => k.id !== id));
    return { ok: true };
  }

  public mischeSyncKarten(fremdKarten: WissensKarte[]): WissensKarte[] {
    const lokal = new Map(this.ladeKarten().map((k) => [k.id, k]));
    for (const fk of fremdKarten) {
      if (!fk?.id || !fk?.titel) continue;
      const alt = lokal.get(fk.id);
      if (!alt) {
        lokal.set(fk.id, fk);
      } else if (!alt.gesperrt && (fk.updatedAt || 0) > (alt.updatedAt || 0)) {
        lokal.set(fk.id, fk);
      }
    }
    const ergebnis = Array.from(lokal.values());
    this.speichereKarten(ergebnis);
    return ergebnis;
  }

  public scanneModulReadmes(): ModulReadmeInfo[] {
    const suchOrdner = [
      path.join(this.projektWurzel, 'src', 'modules'),
      path.join(this.projektWurzel, 'server'),
    ];
    const funde: ModulReadmeInfo[] = [];
    for (const basis of suchOrdner) {
      if (!fs.existsSync(basis)) continue;
      for (const eintrag of fs.readdirSync(basis, { withFileTypes: true })) {
        if (!eintrag.isDirectory()) continue;
        const mdPfad = path.join(basis, eintrag.name, 'README.md');
        if (!fs.existsSync(mdPfad)) continue;
        try {
          const stat = fs.statSync(mdPfad);
          const text = fs.readFileSync(mdPfad, 'utf8').trim();
          const zeilen = text.split(/\r?\n/).map((z) => z.trim()).filter(Boolean);
          const titel = (zeilen[0] || eintrag.name).replace(/^#+\s*/, '');
          const zusammenfassung = zeilen.slice(1, 3).join(' ').slice(0, 220);
          funde.push({
            modulPfad: path.relative(this.projektWurzel, mdPfad),
            titel,
            zusammenfassung,
            updatedAt: Math.round(stat.mtimeMs),
          });
        } catch {}
      }
    }
    return funde;
  }

  public baueKompaktenPromptIndex(): string {
    const karten = this.ladeKarten().filter((k) => k.immerImPrompt);
    const readmes = this.scanneModulReadmes();
    const zeilen: string[] = [
      '[🗄️ Über-Gedächtnis Wissens-Datenbank (Server-Tresor, Token-Spar-Index)]',
    ];
    for (const k of karten) {
      zeilen.push(`• ${k.titel}${k.gesperrt ? ' [🔒]' : ''}: ${k.kurzEssenz}`);
    }
    if (readmes.length > 0) {
      zeilen.push(
        `• Modul-READMEs (${readmes.length}): ` +
          readmes.map((r) => `${r.modulPfad} (${r.titel})`).join(' | ')
      );
    }
    return zeilen.join('\n');
  }
}

export const ueberGedaechtnisDatenbank = new UeberGedaechtnisDatenbank();
