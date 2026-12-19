import { getFirebaseAuthHeaders } from '../../firebase';
import { MappenVerwaltung } from '../../modules/skizzenatelier/MappenVerwaltung';
import { loadNotesTodoCategories } from '../../services/notesTodoStorage';

export type BibliothekarQuellTyp =
  | 'chats'
  | 'files'
  | 'notes'
  | 'todos'
  | 'sketches'
  | 'memory_db'
  | 'readmes';

export interface BibliothekarSprungZiel {
  typ: 'chat' | 'file' | 'notes' | 'sketch' | 'memory';
  zielId?: string;
  relPath?: string;
  messageIndex?: number;
}

export interface BibliothekarKapitelEintrag {
  id: string;
  quelle: BibliothekarQuellTyp;
  titel: string;
  untertitel: string;
  kapitelPfad: string;
  vorschau: string;
  volltext?: string;
  aktualisiertAm: number;
  kiSichtbar: boolean;
  score: number;
  sprungZiel: BibliothekarSprungZiel;
}

export interface BibliothekarQuellenStatistik {
  gesamt: number;
  kiFrei: number;
  gesperrt: number;
}

export interface BibliothekarUebersicht {
  benutzerId: string;
  erstelltAm: number;
  statistik: Record<BibliothekarQuellTyp, BibliothekarQuellenStatistik>;
  kapitel: BibliothekarKapitelEintrag[];
}

function leereStatistik(): Record<BibliothekarQuellTyp, BibliothekarQuellenStatistik> {
  const b = (): BibliothekarQuellenStatistik => ({ gesamt: 0, kiFrei: 0, gesperrt: 0 });
  return {
    chats: b(),
    files: b(),
    notes: b(),
    todos: b(),
    sketches: b(),
    memory_db: b(),
    readmes: b(),
  };
}

export class HausBibliothekarClient {
  public async ladeKapitelIndex(
    suchbegriff: string,
    quelle: BibliothekarQuellTyp | 'all' = 'all'
  ): Promise<BibliothekarUebersicht> {
    try {
      const authHeaders = await getFirebaseAuthHeaders().catch(() => ({}));
      const params = new URLSearchParams({
        q: suchbegriff.trim(),
        scope: quelle,
        limit: '100',
      });
      const res = await fetch('/api/memory-db/bibliothekar?' + params.toString(), {
        headers: { 'X-Requested-With': 'Matrixel', ...authHeaders },
      });
      const data = (await res.json().catch(() => null)) as
        | ({ ok?: boolean } & BibliothekarUebersicht)
        | null;
      if (res.ok && data?.ok && Array.isArray(data.kapitel)) {
        return data;
      }
    } catch {
      // Offline/Tablet-Fallback unten
    }
    return this.baueLokalenClientIndex(suchbegriff, quelle);
  }

  private baueLokalenClientIndex(
    suchbegriff: string,
    quelle: BibliothekarQuellTyp | 'all'
  ): BibliothekarUebersicht {
    const stat = leereStatistik();
    const kapitel: BibliothekarKapitelEintrag[] = [];
    const q = suchbegriff.trim().toLowerCase();
    const passt = (s: string) => !q || s.toLowerCase().includes(q);

    for (const kat of loadNotesTodoCategories()) {
      const kiSichtbar = Boolean(kat.aiVisible);
      for (const t of kat.todos) {
        stat.todos.gesamt += 1;
        if (kiSichtbar) stat.todos.kiFrei += 1;
        else stat.todos.gesperrt += 1;
        if (
          (quelle === 'all' || quelle === 'todos') &&
          passt(kat.name + ' ' + t.text + ' ' + (t.description || ''))
        ) {
          kapitel.push({
            id: 'todo:' + kat.id + ':' + t.id,
            quelle: 'todos',
            titel: (t.done ? '✅ ' : t.important ? '⭐ ' : '⬜ ') + t.text,
            untertitel: kat.icon + ' ' + kat.name,
            kapitelPfad: 'To-Do-Board / ' + kat.icon + ' ' + kat.name,
            vorschau: t.description || t.text,
            volltext: t.description ? t.text + '\n\n' + t.description : t.text,
            aktualisiertAm: t.updatedAt || t.createdAt || 0,
            kiSichtbar,
            score: 1,
            sprungZiel: { typ: 'notes', zielId: kat.id },
          });
        }
      }
      for (const n of kat.notes) {
        stat.notes.gesamt += 1;
        if (kiSichtbar) stat.notes.kiFrei += 1;
        else stat.notes.gesperrt += 1;
        if (
          (quelle === 'all' || quelle === 'notes') &&
          passt(kat.name + ' ' + n.title + ' ' + n.content)
        ) {
          kapitel.push({
            id: 'note:' + kat.id + ':' + n.id,
            quelle: 'notes',
            titel: (n.pinned ? '📌 ' : '') + n.title,
            untertitel: kat.icon + ' ' + kat.name,
            kapitelPfad: 'Pinwand / ' + kat.icon + ' ' + kat.name,
            vorschau: n.content.slice(0, 220),
            volltext: n.content,
            aktualisiertAm: n.updatedAt || 0,
            kiSichtbar,
            score: 1,
            sprungZiel: { typ: 'notes', zielId: kat.id },
          });
        }
      }
    }

    try {
      const mappen = new MappenVerwaltung().laden();
      for (const p of mappen.pages) {
        stat.sketches.gesamt += 1;
        stat.sketches.kiFrei += 1;
        const voll = [p.myThoughts, p.aiReflection].filter(Boolean).join('\n\n');
        if ((quelle === 'all' || quelle === 'sketches') && passt(p.title + ' ' + voll)) {
          kapitel.push({
            id: 'sketch:' + p.id,
            quelle: 'sketches',
            titel: '✒️ ' + p.title,
            untertitel: 'Modus: ' + p.modus,
            kapitelPfad: 'Skizzenatelier',
            vorschau: voll.slice(0, 220) || p.title,
            volltext: voll,
            aktualisiertAm: p.updatedAt || 0,
            kiSichtbar: true,
            score: 1,
            sprungZiel: { typ: 'sketch', zielId: p.id },
          });
        }
      }
    } catch {}

    return {
      benutzerId: 'lokal',
      erstelltAm: Date.now(),
      statistik: stat,
      kapitel: kapitel.sort((a, b) => b.aktualisiertAm - a.aktualisiertAm).slice(0, 100),
    };
  }
}

export const defaultHausBibliothekarClient = new HausBibliothekarClient();
