import fs from 'fs';
import path from 'path';
import type { HeimSyncTabelle } from './HeimSyncTresorEngine.ts';

export interface HeimSyncTombstone {
  id: string;
  owner_id: string;
  table: HeimSyncTabelle;
  conversation_id?: string;
  deleted_at: number;
  server_seq: number;
}

interface PersistentesJournalDaten {
  version: 1;
  seqByOwner: Record<string, number>;
  minAvailableSeqByOwner: Record<string, number>;
  tombstones: HeimSyncTombstone[];
}

const TOMBSTONE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * Verwaltet pro Sync-Raum (owner_id) eine streng monoton steigende server_seq
 * sowie 30-Tage-Tombstones. Vollständig unabhängig von Client-Systemuhren.
 */
export class HeimSyncSequenzJournal {
  private readonly journalPfad: string;
  private daten: PersistentesJournalDaten | null = null;

  constructor(tresorOrdner: string) {
    this.journalPfad = path.join(tresorOrdner, 'seq_journal.json');
  }

  private normOwner(ownerId: unknown): string {
    return typeof ownerId === 'string' && ownerId.trim() ? ownerId.trim() : '__global__';
  }

  private lade(): PersistentesJournalDaten {
    if (this.daten) return this.daten;
    if (fs.existsSync(this.journalPfad)) {
      try {
        const raw = JSON.parse(fs.readFileSync(this.journalPfad, 'utf8')) as Partial<PersistentesJournalDaten>;
        this.daten = {
          version: 1,
          seqByOwner: raw.seqByOwner && typeof raw.seqByOwner === 'object' ? { ...raw.seqByOwner } : {},
          minAvailableSeqByOwner:
            raw.minAvailableSeqByOwner && typeof raw.minAvailableSeqByOwner === 'object'
              ? { ...raw.minAvailableSeqByOwner }
              : {},
          tombstones: Array.isArray(raw.tombstones) ? raw.tombstones : [],
        };
        return this.daten;
      } catch {}
    }
    this.daten = {
      version: 1,
      seqByOwner: {},
      minAvailableSeqByOwner: {},
      tombstones: [],
    };
    return this.daten;
  }

  public ladeNeu(): void {
    this.daten = null;
    this.lade();
  }

  public speichere(): void {
    const d = this.lade();
    fs.mkdirSync(path.dirname(this.journalPfad), { recursive: true });
    const tmp = `${this.journalPfad}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(d), 'utf8');
    fs.renameSync(tmp, this.journalPfad);
  }

  public aktuelleSequenz(ownerId: unknown): number {
    const d = this.lade();
    return d.seqByOwner[this.normOwner(ownerId)] ?? 0;
  }

  public minVerfuegbareSequenz(ownerId: unknown): number {
    const d = this.lade();
    return d.minAvailableSeqByOwner[this.normOwner(ownerId)] ?? 0;
  }

  public naechsteSequenz(ownerId: unknown): number {
    const d = this.lade();
    const owner = this.normOwner(ownerId);
    const next = (d.seqByOwner[owner] ?? 0) + 1;
    d.seqByOwner[owner] = next;
    return next;
  }

  public synchronisiereBestandsZeilen(
    rows: Iterable<Record<string, unknown>>
  ): { neuNummeriert: number; journalGeaendert: boolean } {
    const d = this.lade();
    let neuNummeriert = 0;
    let journalGeaendert = false;

    for (const row of rows) {
      const owner = this.normOwner(row.owner_id);
      const existingSeq = Number(row.server_seq);
      if (Number.isFinite(existingSeq) && existingSeq > 0) {
        if (existingSeq > (d.seqByOwner[owner] ?? 0)) {
          d.seqByOwner[owner] = existingSeq;
          journalGeaendert = true;
        }
      } else {
        const assigned = (d.seqByOwner[owner] ?? 0) + 1;
        d.seqByOwner[owner] = assigned;
        row.server_seq = assigned;
        neuNummeriert++;
        journalGeaendert = true;
      }
    }
    return { neuNummeriert, journalGeaendert };
  }

  public entferneTombstoneBeiWiederbelebung(ownerId: unknown, table: HeimSyncTabelle, id: string): void {
    const d = this.lade();
    const owner = this.normOwner(ownerId);
    const prevLen = d.tombstones.length;
    if (prevLen === 0) return;
    d.tombstones = d.tombstones.filter(
      (t) => !(t.owner_id === owner && t.table === table && t.id === id)
    );
  }

  public registriereLoeschung(
    table: HeimSyncTabelle,
    row: Record<string, unknown>,
    deletedAtMs = Date.now()
  ): HeimSyncTombstone {
    const d = this.lade();
    const owner = this.normOwner(row.owner_id);
    const id = String(row.id || '');
    const seq = this.naechsteSequenz(owner);
    d.tombstones = d.tombstones.filter(
      (t) => !(t.owner_id === owner && t.table === table && t.id === id)
    );
    const tomb: HeimSyncTombstone = {
      id,
      owner_id: owner,
      table,
      ...(typeof row.conversation_id === 'string' && row.conversation_id
        ? { conversation_id: row.conversation_id }
        : {}),
      deleted_at: deletedAtMs,
      server_seq: seq,
    };
    d.tombstones.push(tomb);
    return tomb;
  }

  public holeTombstonesSeit(ownerId: unknown, sinceSeq: number): HeimSyncTombstone[] {
    const d = this.lade();
    const owner = this.normOwner(ownerId);
    return d.tombstones
      .filter((t) => t.owner_id === owner && t.server_seq > sinceSeq)
      .sort((a, b) => a.server_seq - b.server_seq);
  }

  public bereinigeAbgelaufeneTombstones(nowMs = Date.now(), ttlMs = TOMBSTONE_TTL_MS): number {
    const d = this.lade();
    const grenze = nowMs - ttlMs;
    const behalten: HeimSyncTombstone[] = [];
    let entfernt = 0;

    for (const t of d.tombstones) {
      if (t.deleted_at < grenze) {
        const curMin = d.minAvailableSeqByOwner[t.owner_id] ?? 0;
        if (t.server_seq > curMin) {
          d.minAvailableSeqByOwner[t.owner_id] = t.server_seq;
        }
        entfernt++;
      } else {
        behalten.push(t);
      }
    }
    if (entfernt > 0) {
      d.tombstones = behalten;
      this.speichere();
    }
    return entfernt;
  }

  public anzahlTombstones(): number {
    return this.lade().tombstones.length;
  }
}
