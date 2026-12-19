import fs from 'node:fs';
import path from 'node:path';
import { MatrixelFileGuard } from '../core/MatrixelFileGuard.ts';
import { osBenutzerEngine } from '../os/OsBenutzerEngine.ts';
import { osPfadArchitektur } from '../os/OsPfadArchitektur.ts';
import type { OsSpeicherDokument } from '../os/OsZustandsSpeicherEngine.ts';
import { getVaultV2Paths } from '../vaultV2Engine.ts';
import type {
  BibliothekarKapitelEintrag,
  BibliothekarQuellTyp,
  BibliothekarQuellenStatistik,
} from './BibliothekarTypen.ts';

interface RohBoardKategorie {
  id?: string;
  name?: string;
  icon?: string;
  aiVisible?: boolean;
  updatedAt?: number;
  todos?: Array<{
    id?: string;
    text?: string;
    description?: string;
    done?: boolean;
    important?: boolean;
    createdAt?: number;
    updatedAt?: number;
  }>;
  notes?: Array<{
    id?: string;
    title?: string;
    content?: string;
    pinned?: boolean;
    updatedAt?: number;
  }>;
}

interface RohSkizzenGedankenIndex {
  folders?: Array<{ id?: string; name?: string }>;
  pages?: Array<{
    id?: string;
    title?: string;
    folderId?: string;
    updatedAt?: number;
    modus?: string;
    myThoughts?: string;
    aiReflection?: string;
  }>;
}

const TEXT_ENDUNGEN = new Set([
  '.md', '.txt', '.json', '.csv', '.ts', '.tsx', '.js', '.sh', '.yaml', '.yml', '.html', '.log',
]);
const IGNORIERTE_ORDNER = new Set(['.os-state', 'node_modules', '.git', 'Papierkorb', '.trash']);

export class BibliothekarQuellenSammler {
  private readonly fileGuard = new MatrixelFileGuard();

  public berechneTrefferScore(woerter: string[], titel: string, pfad: string, inhalt: string): number {
    if (woerter.length === 0) return 1;
    const tLow = titel.toLowerCase();
    const pLow = pfad.toLowerCase();
    const iLow = inhalt.toLowerCase();
    let score = 0;
    for (const w of woerter) {
      if (tLow.includes(w)) score += 6;
      else if (pLow.includes(w)) score += 4;
      else if (iLow.includes(w)) score += 2;
    }
    return score;
  }

  public zaehleStatistik(
    stat: Record<BibliothekarQuellTyp, BibliothekarQuellenStatistik>,
    quelle: BibliothekarQuellTyp,
    kiSichtbar: boolean
  ): void {
    stat[quelle].gesamt += 1;
    if (kiSichtbar) stat[quelle].kiFrei += 1;
    else stat[quelle].gesperrt += 1;
  }

  public sammleHeimatDateien(
    uid: string,
    woerter: string[],
    istKiAnfrage: boolean,
    stat: Record<BibliothekarQuellTyp, BibliothekarQuellenStatistik>
  ): BibliothekarKapitelEintrag[] {
    const eintraege: BibliothekarKapitelEintrag[] = [];
    let homeRoot = '';
    try {
      homeRoot = this.fileGuard.getHomeRoot(uid);
    } catch {
      return eintraege;
    }
    if (!homeRoot || !fs.existsSync(homeRoot)) return eintraege;

    let besucht = 0;
    const laufeRekursiv = (absOrdner: string, tiefe: number) => {
      if (tiefe > 5 || besucht > 400) return;
      let kinder: fs.Dirent[] = [];
      try {
        kinder = fs.readdirSync(absOrdner, { withFileTypes: true });
      } catch {
        return;
      }
      for (const kind of kinder) {
        if (besucht > 400) break;
        if (kind.name.startsWith('.') || IGNORIERTE_ORDNER.has(kind.name)) continue;
        const vollPfad = path.join(absOrdner, kind.name);
        const relPath = path.relative(homeRoot, vollPfad).replace(/\\/g, '/');
        const kiSichtbar = this.fileGuard.getEffectiveAccess(relPath, uid).aiAccess !== 'locked';

        if (kind.isDirectory()) {
          if (istKiAnfrage && !kiSichtbar) continue;
          laufeRekursiv(vollPfad, tiefe + 1);
          continue;
        }
        if (!kind.isFile()) continue;
        besucht += 1;
        this.zaehleStatistik(stat, 'files', kiSichtbar);
        if (istKiAnfrage && !kiSichtbar) continue;

        let fStat: fs.Stats;
        try {
          fStat = fs.statSync(vollPfad);
        } catch {
          continue;
        }
        const ext = path.extname(kind.name).toLowerCase();
        let textAuszug = '';
        if (TEXT_ENDUNGEN.has(ext) && fStat.size <= 256 * 1024) {
          try {
            textAuszug = fs.readFileSync(vollPfad, 'utf8').slice(0, 3200).trim();
          } catch {}
        }
        const score = this.berechneTrefferScore(woerter, kind.name, relPath, textAuszug);
        if (score <= 0) continue;

        const groesseKb = Math.max(1, Math.round(fStat.size / 1024));
        const ordnerName = path.dirname(relPath) === '.' ? 'Wurzel' : path.dirname(relPath);
        eintraege.push({
          id: 'file:' + relPath,
          quelle: 'files',
          titel: kind.name,
          untertitel: relPath + ' · ' + groesseKb + ' KB',
          kapitelPfad: 'Heimat / ' + ordnerName,
          vorschau: textAuszug
            ? textAuszug.replace(/\s+/g, ' ').slice(0, 240)
            : 'Datei (' + (ext || 'binär') + ', ' + groesseKb + ' KB)',
          ...(textAuszug ? { volltext: textAuszug } : {}),
          aktualisiertAm: Math.round(fStat.mtimeMs),
          kiSichtbar,
          score,
          sprungZiel: { typ: 'file', relPath },
        });
      }
    };

    laufeRekursiv(homeRoot, 0);
    return eintraege;
  }

  public sammleNotizenUndTodos(
    uid: string,
    woerter: string[],
    istKiAnfrage: boolean,
    erlaubeNotes: boolean,
    erlaubeTodos: boolean,
    stat: Record<BibliothekarQuellTyp, BibliothekarQuellenStatistik>
  ): BibliothekarKapitelEintrag[] {
    const eintraege: BibliothekarKapitelEintrag[] = [];
    const stateDatei = path.join(osBenutzerEngine.holeBenutzerStateOrdner(uid), 'notes-todo-board.json');
    const dok = osPfadArchitektur.leseJsonSicher<OsSpeicherDokument<{ categories?: RohBoardKategorie[] }>>(stateDatei);
    const kategorien = Array.isArray(dok?.data?.categories) ? dok.data.categories : [];

    for (const kat of kategorien) {
      const katName = String(kat.name || 'Liste').trim();
      const katIcon = String(kat.icon || '📋').trim();
      const kiSichtbar = Boolean(kat.aiVisible);

      if (erlaubeTodos && Array.isArray(kat.todos)) {
        for (const t of kat.todos) {
          if (!t?.text) continue;
          this.zaehleStatistik(stat, 'todos', kiSichtbar);
          if (istKiAnfrage && !kiSichtbar) continue;
          const voll = '[' + (t.done ? 'x' : ' ') + '] ' + (t.important ? '⭐ ' : '') + t.text + (t.description ? ' — ' + t.description : '');
          const score = this.berechneTrefferScore(woerter, t.text, katName, voll);
          if (score <= 0) continue;
          eintraege.push({
            id: 'todo:' + (kat.id || katName) + ':' + (t.id || t.text.slice(0, 24)),
            quelle: 'todos',
            titel: (t.done ? '✅ ' : t.important ? '⭐ ' : '⬜ ') + t.text,
            untertitel: katIcon + ' ' + katName + (t.done ? ' · Erledigt' : ' · Offen'),
            kapitelPfad: 'To-Do-Board / ' + katIcon + ' ' + katName,
            vorschau: t.description ? t.description.slice(0, 240) : voll.slice(0, 240),
            volltext: voll,
            aktualisiertAm: Number(t.updatedAt || t.createdAt || kat.updatedAt || 0),
            kiSichtbar,
            score: score + (!t.done && t.important ? 1 : 0),
            sprungZiel: { typ: 'notes', zielId: kat.id },
          });
        }
      }

      if (erlaubeNotes && Array.isArray(kat.notes)) {
        for (const n of kat.notes) {
          if (!n?.title && !n?.content) continue;
          this.zaehleStatistik(stat, 'notes', kiSichtbar);
          if (istKiAnfrage && !kiSichtbar) continue;
          const titel = String(n.title || 'Pinwand-Notiz').trim();
          const inhalt = String(n.content || '').trim();
          const score = this.berechneTrefferScore(woerter, titel, katName, inhalt);
          if (score <= 0) continue;
          eintraege.push({
            id: 'note:' + (kat.id || katName) + ':' + (n.id || titel.slice(0, 24)),
            quelle: 'notes',
            titel: (n.pinned ? '📌 ' : '') + titel,
            untertitel: katIcon + ' ' + katName,
            kapitelPfad: 'Pinwand / ' + katIcon + ' ' + katName,
            vorschau: inhalt.replace(/\s+/g, ' ').slice(0, 240),
            volltext: inhalt.slice(0, 3500),
            aktualisiertAm: Number(n.updatedAt || kat.updatedAt || 0),
            kiSichtbar,
            score,
            sprungZiel: { typ: 'notes', zielId: kat.id },
          });
        }
      }
    }
    return eintraege;
  }

  public sammleSkizzenGedanken(
    uid: string,
    woerter: string[],
    stat: Record<BibliothekarQuellTyp, BibliothekarQuellenStatistik>
  ): BibliothekarKapitelEintrag[] {
    const eintraege: BibliothekarKapitelEintrag[] = [];
    const stateDatei = path.join(osBenutzerEngine.holeBenutzerStateOrdner(uid), 'skizzen-gedanken-index.json');
    const dok = osPfadArchitektur.leseJsonSicher<OsSpeicherDokument<RohSkizzenGedankenIndex>>(stateDatei);
    const pages = Array.isArray(dok?.data?.pages) ? dok.data.pages : [];
    const mappenMap = new Map<string, string>();
    for (const f of dok?.data?.folders || []) {
      if (f?.id && f?.name) mappenMap.set(f.id, f.name);
    }

    for (const p of pages) {
      if (!p?.id) continue;
      this.zaehleStatistik(stat, 'sketches', true);
      const mappe = mappenMap.get(p.folderId || '') || 'Skizzenatelier';
      const titel = String(p.title || 'Skizzenblatt').trim();
      const gedanken = String(p.myThoughts || '').trim();
      const spiegelung = String(p.aiReflection || '').trim();
      const voll = [
        gedanken ? 'Eigene Gedanken:\n' + gedanken : '',
        spiegelung ? 'KI-Spiegelung:\n' + spiegelung : '',
      ].filter(Boolean).join('\n\n');
      const score = this.berechneTrefferScore(woerter, titel, mappe, voll);
      if (score <= 0) continue;
      eintraege.push({
        id: 'sketch:' + p.id,
        quelle: 'sketches',
        titel: '✒️ ' + titel,
        untertitel: mappe + ' · Modus: ' + (p.modus || 'philosoph'),
        kapitelPfad: 'Skizzenatelier / ' + mappe,
        vorschau: voll ? voll.replace(/\s+/g, ' ').slice(0, 240) : 'Skizzenblatt ohne Textnotiz',
        ...(voll ? { volltext: voll.slice(0, 3200) } : {}),
        aktualisiertAm: Number(p.updatedAt || 0),
        kiSichtbar: true,
        score,
        sprungZiel: { typ: 'sketch', zielId: p.id },
      });
    }
    return eintraege;
  }

  public sammleTresorChats(
    woerter: string[],
    stat: Record<BibliothekarQuellTyp, BibliothekarQuellenStatistik>
  ): BibliothekarKapitelEintrag[] {
    const eintraege: BibliothekarKapitelEintrag[] = [];
    let chatsDir = '';
    try {
      chatsDir = getVaultV2Paths().chatsDir;
    } catch {
      return eintraege;
    }
    if (!chatsDir || !fs.existsSync(chatsDir)) return eintraege;

    let dateien: string[] = [];
    try {
      dateien = fs.readdirSync(chatsDir).filter((f) => f.endsWith('.json')).slice(0, 120);
    } catch {
      return eintraege;
    }

    for (const datei of dateien) {
      const vollPfad = path.join(chatsDir, datei);
      try {
        const fStat = fs.statSync(vollPfad);
        if (fStat.size > 12 * 1024 * 1024) continue;
        const parsed = JSON.parse(fs.readFileSync(vollPfad, 'utf8')) as {
          id?: string;
          title?: string;
          updatedAt?: number;
          messages?: Array<{ msgIndex?: number; role?: string; content?: string }>;
        };
        const convId = String(parsed.id || path.basename(datei, '.json'));
        const titel = String(parsed.title || convId).trim();
        const msgs = Array.isArray(parsed.messages) ? parsed.messages : [];
        this.zaehleStatistik(stat, 'chats', true);

        let trefferMsgIdx: number | undefined;
        let trefferAuszug = '';
        let score = woerter.length === 0 ? 1 : 0;

        if (woerter.length > 0) {
          if (woerter.some((w) => titel.toLowerCase().includes(w))) score += 6;
          for (let i = msgs.length - 1; i >= 0; i--) {
            const m = msgs[i];
            const txt = String(m?.content || '');
            const low = txt.toLowerCase();
            let msgHits = 0;
            for (const w of woerter) {
              if (low.includes(w)) msgHits += 1;
            }
            if (msgHits > 0) {
              score += msgHits * 2;
              if (trefferMsgIdx === undefined) {
                trefferMsgIdx = typeof m.msgIndex === 'number' ? m.msgIndex : i + 1;
                trefferAuszug = '[Msg #' + trefferMsgIdx + '] ' + txt.replace(/\s+/g, ' ').slice(0, 320);
              }
              if (score >= 16) break;
            }
          }
        } else if (msgs.length > 0) {
          const letzte = msgs[msgs.length - 1];
          trefferMsgIdx = typeof letzte?.msgIndex === 'number' ? letzte.msgIndex : msgs.length;
          trefferAuszug = String(letzte?.content || '').replace(/\s+/g, ' ').slice(0, 220);
        }

        if (score <= 0) continue;
        eintraege.push({
          id: 'chat:' + convId,
          quelle: 'chats',
          titel: '💬 ' + titel,
          untertitel: msgs.length + ' Nachrichten' + (trefferMsgIdx ? ' · Fundstelle Msg #' + trefferMsgIdx : ''),
          kapitelPfad: 'Gespräche / Tresor-Archiv',
          vorschau: trefferAuszug || 'Gespräch ohne Textvorschau',
          ...(trefferAuszug ? { volltext: trefferAuszug } : {}),
          aktualisiertAm: Number(parsed.updatedAt || Math.round(fStat.mtimeMs)),
          kiSichtbar: true,
          score,
          sprungZiel: { typ: 'chat', zielId: convId, messageIndex: trefferMsgIdx },
        });
      } catch {}
    }
    return eintraege;
  }
}
