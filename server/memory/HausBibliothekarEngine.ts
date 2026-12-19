import { osBenutzerEngine } from '../os/OsBenutzerEngine.ts';
import { osPfadArchitektur } from '../os/OsPfadArchitektur.ts';
import { BibliothekarQuellenSammler } from './BibliothekarQuellenSammler.ts';
import type {
  BibliothekarKapitelEintrag,
  BibliothekarQuellTyp,
  BibliothekarQuellenStatistik,
  BibliothekarUebersicht,
} from './BibliothekarTypen.ts';
import { ueberGedaechtnisDatenbank } from './UeberGedaechtnisDatenbank.ts';

export type {
  BibliothekarKapitelEintrag,
  BibliothekarQuellTyp,
  BibliothekarQuellenStatistik,
  BibliothekarSprungZiel,
  BibliothekarUebersicht,
} from './BibliothekarTypen.ts';

export class HausBibliothekarEngine {
  private readonly sammler = new BibliothekarQuellenSammler();

  private zerlegeSuchbegriff(suchbegriff?: string): string[] {
    return String(suchbegriff || '')
      .toLowerCase()
      .split(/\s+/)
      .map((w) => w.trim())
      .filter((w) => w.length >= 2 && w !== '*');
  }

  private erstelleLeereStatistik(): Record<BibliothekarQuellTyp, BibliothekarQuellenStatistik> {
    const basis = (): BibliothekarQuellenStatistik => ({ gesamt: 0, kiFrei: 0, gesperrt: 0 });
    return {
      chats: basis(),
      files: basis(),
      notes: basis(),
      todos: basis(),
      sketches: basis(),
      memory_db: basis(),
      readmes: basis(),
    };
  }

  public baueHausIndex(optionen?: {
    userId?: string;
    suchbegriff?: string;
    quelle?: BibliothekarQuellTyp | 'all';
    istKiAnfrage?: boolean;
    limit?: number;
  }): BibliothekarUebersicht {
    const uid = optionen?.userId?.trim()
      ? osPfadArchitektur.bereinigeKennung(optionen.userId, 'walter')
      : osBenutzerEngine.holeUebersicht().aktiverBenutzerId;
    const istKi = Boolean(optionen?.istKiAnfrage);
    const quelle = optionen?.quelle || 'all';
    const woerter = this.zerlegeSuchbegriff(optionen?.suchbegriff);
    const limit = Math.max(1, Math.min(200, optionen?.limit ?? 80));
    const statistik = this.erstelleLeereStatistik();
    const kapitel: BibliothekarKapitelEintrag[] = [];
    const darf = (q: BibliothekarQuellTyp) => quelle === 'all' || quelle === q;

    if (darf('memory_db') || darf('readmes')) {
      for (const _k of ueberGedaechtnisDatenbank.ladeKarten()) {
        this.sammler.zaehleStatistik(statistik, 'memory_db', true);
      }
      for (const _r of ueberGedaechtnisDatenbank.scanneModulReadmes()) {
        this.sammler.zaehleStatistik(statistik, 'readmes', true);
      }
      for (const t of ueberGedaechtnisDatenbank.sucheKartenUndReadmes(optionen?.suchbegriff || '', 40)) {
        if (!darf(t.quelle)) continue;
        kapitel.push({
          id: t.quelle + ':' + t.id,
          quelle: t.quelle,
          titel: t.titel,
          untertitel: t.kategorie + (t.gesperrt ? ' · 🔒 Schreibgeschützt' : ''),
          kapitelPfad: t.quelle === 'readmes' ? 'Modul-Doku / ' + t.id : 'Über-Gedächtnis / ' + t.kategorie,
          vorschau: t.kurzEssenz || t.inhalt.replace(/\s+/g, ' ').slice(0, 240),
          volltext: t.inhalt,
          aktualisiertAm: t.updatedAt,
          kiSichtbar: true,
          score: t.score,
          sprungZiel: { typ: 'memory', zielId: t.id },
        });
      }
    }

    if (darf('notes') || darf('todos')) {
      kapitel.push(
        ...this.sammler.sammleNotizenUndTodos(uid, woerter, istKi, darf('notes'), darf('todos'), statistik)
      );
    }
    if (darf('files')) {
      kapitel.push(...this.sammler.sammleHeimatDateien(uid, woerter, istKi, statistik));
    }
    if (darf('sketches')) {
      kapitel.push(...this.sammler.sammleSkizzenGedanken(uid, woerter, statistik));
    }
    if (darf('chats')) {
      kapitel.push(...this.sammler.sammleTresorChats(woerter, statistik));
    }

    kapitel.sort((a, b) => b.score - a.score || b.aktualisiertAm - a.aktualisiertAm);
    return {
      benutzerId: uid,
      erstelltAm: Date.now(),
      statistik,
      kapitel: kapitel.slice(0, limit),
    };
  }

  public beantworteKiWissensAbfrage(anfrage: {
    query?: string;
    scope?: string;
    limit?: number;
    userId?: string;
  }): { ok: boolean; trefferAnzahl: number; bericht: string } {
    const erlaubteQuellen = new Set<string>([
      'all', 'chats', 'files', 'notes', 'todos', 'sketches', 'memory_db', 'readmes',
    ]);
    const rohScope = String(anfrage.scope || 'all').trim().toLowerCase();
    const quelle = (erlaubteQuellen.has(rohScope) ? rohScope : 'all') as BibliothekarQuellTyp | 'all';
    const maxTreffer = Math.max(1, Math.min(25, Number(anfrage.limit) || 10));
    const suchbegriff = String(anfrage.query || '').trim();

    const uebersicht = this.baueHausIndex({
      userId: anfrage.userId,
      suchbegriff,
      quelle,
      istKiAnfrage: true,
      limit: maxTreffer,
    });

    if (uebersicht.kapitel.length === 0) {
      return {
        ok: true,
        trefferAnzahl: 0,
        bericht:
          'Keine freigegebenen Einträge im Haus-Bibliothekar für Bereich "' +
          quelle +
          '" gefunden. Gesperrte 🔒-Bereiche bleiben unsichtbar.',
      };
    }

    const bloecke = uebersicht.kapitel.map((k, idx) => {
      const detail = (k.volltext || k.vorschau || '').trim().slice(0, 2200);
      return '[' + (idx + 1) + '] (' + k.kapitelPfad + ') ' + k.titel + '\n' + detail;
    });

    return {
      ok: true,
      trefferAnzahl: uebersicht.kapitel.length,
      bericht: [
        '📚 Haus-Bibliothekar (' +
          uebersicht.kapitel.length +
          ' freigegebene Treffer für "' +
          (suchbegriff || '*') +
          '" · Bereich: ' +
          quelle +
          '):',
        ...bloecke,
      ].join('\n\n'),
    };
  }
}

export const hausBibliothekarEngine = new HausBibliothekarEngine();
