import fs from 'fs';
import os from 'os';
import path from 'path';
import { HeimSyncSequenzJournal, type HeimSyncTombstone } from './HeimSyncSequenzJournal.ts';

export type HeimSyncTabelle = 'conversations' | 'messages';

export interface HeimSyncAbfrageOptionen {
  filters: Array<{ field: string; op: 'eq' | 'neq' | 'gt' | 'gte' | 'lt' | 'lte' | 'in'; value: string }>;
  orders: Array<{ field: string; ascending: boolean }>;
  limit?: number;
  offset?: number;
}

export interface HeimSyncDeltaAntwort {
  ok: true;
  ownerId: string;
  sinceSeq: number;
  currentSeq: number;
  nextSeq: number;
  hasMore: boolean;
  fullResyncRequired: boolean;
  conversations: Record<string, unknown>[];
  messages: Record<string, unknown>[];
  tombstones: HeimSyncTombstone[];
}

export interface HeimSyncPushPaket {
  ownerId: string;
  upsertedConversations?: Record<string, unknown>[];
  upsertedMessages?: Record<string, unknown>[];
  deletions?: Array<{
    table: HeimSyncTabelle;
    id: string;
    conversation_id?: string;
    deleted_at?: number;
  }>;
}

export class HeimSyncTresorEngine {
  private readonly tresorOrdner: string;
  private readonly backupOrdner: string;
  private readonly journal: HeimSyncSequenzJournal;
  private cache: Record<HeimSyncTabelle, Map<string, Record<string, unknown>>> | null = null;
  private letzterBackupTag = '';

  constructor(basisOrdner?: string) {
    const base = basisOrdner || path.join(os.homedir(), 'Matrixel-Heimat', '.sync-vault');
    this.tresorOrdner = base;
    this.backupOrdner = path.join(base, 'backups');
    this.journal = new HeimSyncSequenzJournal(base);
  }

  private normOwner(ownerId: unknown): string {
    return typeof ownerId === 'string' && ownerId.trim() ? ownerId.trim() : '__global__';
  }

  private baueVerbundSchluessel(ownerId: unknown, id: string): string {
    return `${this.normOwner(ownerId)}::${id}`;
  }

  private ladeSpeicher(): Record<HeimSyncTabelle, Map<string, Record<string, unknown>>> {
    if (this.cache) return this.cache;
    fs.mkdirSync(this.tresorOrdner, { recursive: true });
    fs.mkdirSync(this.backupOrdner, { recursive: true });

    const ladeTabelle = (table: HeimSyncTabelle): Map<string, Record<string, unknown>> => {
      const file = path.join(this.tresorOrdner, `${table}.json`);
      const map = new Map<string, Record<string, unknown>>();
      if (!fs.existsSync(file)) return map;
      try {
        const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
        if (Array.isArray(parsed)) {
          for (const row of parsed) {
            if (row && typeof row === 'object' && typeof (row as { id?: unknown }).id === 'string') {
              const rec = row as Record<string, unknown> & { id: string };
              map.set(this.baueVerbundSchluessel(rec.owner_id, rec.id), rec);
            }
          }
        }
      } catch {}
      return map;
    };

    this.cache = {
      conversations: ladeTabelle('conversations'),
      messages: ladeTabelle('messages'),
    };

    const cSync = this.journal.synchronisiereBestandsZeilen(this.cache.conversations.values());
    const mSync = this.journal.synchronisiereBestandsZeilen(this.cache.messages.values());
    if (cSync.neuNummeriert > 0) this.schreibeRohTabelle('conversations');
    if (mSync.neuNummeriert > 0) this.schreibeRohTabelle('messages');
    if (cSync.journalGeaendert || mSync.journalGeaendert) {
      this.journal.speichere();
    }
    return this.cache;
  }

  public ladeSpeicherNeu(): void {
    this.cache = null;
    this.journal.ladeNeu();
    this.ladeSpeicher();
  }

  private schreibeRohTabelle(table: HeimSyncTabelle): void {
    if (!this.cache) return;
    const rows = Array.from(this.cache[table].values());
    const target = path.join(this.tresorOrdner, `${table}.json`);
    const tmp = `${target}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(rows), 'utf8');
    fs.renameSync(tmp, target);
  }

  private schreibeTabelle(table: HeimSyncTabelle): void {
    this.ladeSpeicher();
    this.schreibeRohTabelle(table);
    this.journal.speichere();
    this.pruefeTaeglichesBackup();
  }

  private pruefeTaeglichesBackup(): void {
    const heute = new Date().toISOString().slice(0, 10);
    if (this.letzterBackupTag === heute) return;
    const tagesOrdner = path.join(this.backupOrdner, heute);
    if (!fs.existsSync(tagesOrdner)) {
      fs.mkdirSync(tagesOrdner, { recursive: true });
      for (const fileName of ['conversations.json', 'messages.json', 'seq_journal.json'] as const) {
        const src = path.join(this.tresorOrdner, fileName);
        if (fs.existsSync(src)) {
          fs.copyFileSync(src, path.join(tagesOrdner, fileName));
        }
      }
      this.bereinigeAlteBackups(14);
      this.journal.bereinigeAbgelaufeneTombstones();
    }
    this.letzterBackupTag = heute;
  }

  private bereinigeAlteBackups(behalteTage: number): void {
    try {
      const dirs = fs
        .readdirSync(this.backupOrdner)
        .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
        .sort();
      while (dirs.length > behalteTage) {
        const aeltester = dirs.shift();
        if (aeltester) {
          fs.rmSync(path.join(this.backupOrdner, aeltester), { recursive: true, force: true });
        }
      }
    } catch {}
  }

  private passtZuFiltern(
    row: Record<string, unknown>,
    filters: HeimSyncAbfrageOptionen['filters']
  ): boolean {
    for (const f of filters) {
      const rawVal = row[f.field];
      const strVal = rawVal === null || rawVal === undefined ? '' : String(rawVal);
      const numRow = Number(rawVal);
      const numCmp = Number(f.value);
      const bothNum = Number.isFinite(numRow) && Number.isFinite(numCmp) && f.value !== '';

      switch (f.op) {
        case 'eq':
          if (bothNum ? numRow !== numCmp : strVal !== f.value) return false;
          break;
        case 'neq':
          if (bothNum ? numRow === numCmp : strVal === f.value) return false;
          break;
        case 'gt':
          if (bothNum ? !(numRow > numCmp) : !(strVal > f.value)) return false;
          break;
        case 'gte':
          if (bothNum ? !(numRow >= numCmp) : !(strVal >= f.value)) return false;
          break;
        case 'lt':
          if (bothNum ? !(numRow < numCmp) : !(strVal < f.value)) return false;
          break;
        case 'lte':
          if (bothNum ? !(numRow <= numCmp) : !(strVal <= f.value)) return false;
          break;
        case 'in': {
          const allowed = f.value
            .split(',')
            .map((s) => s.trim().replace(/^"(.*)"$/, '$1'))
            .filter(Boolean);
          if (!allowed.includes(strVal)) return false;
          break;
        }
      }
    }
    return true;
  }

  public abfragen(table: HeimSyncTabelle, opts: HeimSyncAbfrageOptionen): Record<string, unknown>[] {
    const db = this.ladeSpeicher();
    let rows = Array.from(db[table].values()).filter((r) => this.passtZuFiltern(r, opts.filters));

    if (opts.orders.length > 0) {
      rows.sort((a, b) => {
        for (const ord of opts.orders) {
          const va = a[ord.field];
          const vb = b[ord.field];
          if (va === vb) continue;
          const na = Number(va);
          const nb = Number(vb);
          const cmp =
            Number.isFinite(na) && Number.isFinite(nb)
              ? na - nb
              : String(va ?? '').localeCompare(String(vb ?? ''));
          if (cmp !== 0) return ord.ascending ? cmp : -cmp;
        }
        return 0;
      });
    }

    const start = Math.max(0, opts.offset ?? 0);
    const end = opts.limit && opts.limit > 0 ? start + opts.limit : undefined;
    return rows.slice(start, end);
  }

  public speichernOderAktualisieren(
    table: HeimSyncTabelle,
    payload: unknown
  ): Record<string, unknown>[] {
    const db = this.ladeSpeicher();
    const list = Array.isArray(payload) ? payload : payload && typeof payload === 'object' ? [payload] : [];
    const written: Record<string, unknown>[] = [];

    for (const rawItem of list) {
      if (!rawItem || typeof rawItem !== 'object') continue;
      const item = rawItem as Record<string, unknown>;
      const id =
        typeof item.id === 'string' && item.id.trim()
          ? item.id.trim()
          : `${table.slice(0, 4)}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const compKey = this.baueVerbundSchluessel(item.owner_id, id);
      const prev = db[table].get(compKey) || {};
      const merged: Record<string, unknown> = { ...prev, ...item, id };
      merged.server_seq = this.journal.naechsteSequenz(merged.owner_id);
      this.journal.entferneTombstoneBeiWiederbelebung(merged.owner_id, table, id);
      const finalKey = this.baueVerbundSchluessel(merged.owner_id, id);
      if (finalKey !== compKey) {
        db[table].delete(compKey);
      }
      db[table].set(finalKey, merged);
      written.push(merged);
    }
    if (written.length > 0) this.schreibeTabelle(table);
    return written;
  }

  public aendern(
    table: HeimSyncTabelle,
    patch: Record<string, unknown>,
    filters: HeimSyncAbfrageOptionen['filters']
  ): Record<string, unknown>[] {
    const db = this.ladeSpeicher();
    const updated: Record<string, unknown>[] = [];
    for (const [compKey, row] of Array.from(db[table].entries())) {
      if (this.passtZuFiltern(row, filters)) {
        const rowId = String(row.id || '');
        const next: Record<string, unknown> = { ...row, ...patch, id: rowId };
        next.server_seq = this.journal.naechsteSequenz(next.owner_id);
        const nextKey = this.baueVerbundSchluessel(next.owner_id, rowId);
        if (nextKey !== compKey) {
          db[table].delete(compKey);
        }
        db[table].set(nextKey, next);
        updated.push(next);
      }
    }
    if (updated.length > 0) this.schreibeTabelle(table);
    return updated;
  }

  public loeschen(
    table: HeimSyncTabelle,
    filters: HeimSyncAbfrageOptionen['filters']
  ): Record<string, unknown>[] {
    const db = this.ladeSpeicher();
    const deleted: Record<string, unknown>[] = [];
    for (const [compKey, row] of Array.from(db[table].entries())) {
      if (this.passtZuFiltern(row, filters)) {
        db[table].delete(compKey);
        const tomb = this.journal.registriereLoeschung(table, row);
        deleted.push({ ...row, server_seq: tomb.server_seq });
      }
    }
    if (deleted.length > 0) this.schreibeTabelle(table);
    return deleted;
  }

  public holeDeltaSeit(
    ownerIdRaw: string,
    sinceSeqRaw = 0,
    limitRaw = 2000,
    filterOpts?: { tables?: 'all' | 'conversations' | 'messages'; conversationId?: string }
  ): HeimSyncDeltaAntwort {
    const db = this.ladeSpeicher();
    const ownerId = this.normOwner(ownerIdRaw);
    const sinceSeq = Math.max(0, Math.floor(Number(sinceSeqRaw) || 0));
    const limit = Math.max(50, Math.min(5000, Math.floor(Number(limitRaw) || 2000)));

    const currentSeq = this.journal.aktuelleSequenz(ownerId);
    const minAvail = this.journal.minVerfuegbareSequenz(ownerId);
    const fullResyncRequired = sinceSeq > 0 && minAvail > 0 && sinceSeq < minAvail;
    const effectiveSince = fullResyncRequired ? 0 : sinceSeq;

    type TaggedEntry =
      | { kind: 'conv'; seq: number; item: Record<string, unknown> }
      | { kind: 'msg'; seq: number; item: Record<string, unknown> }
      | { kind: 'tomb'; seq: number; item: HeimSyncTombstone };

    const events: TaggedEntry[] = [];

    const tablesMode = filterOpts?.tables || 'all';
    const filterConvId = filterOpts?.conversationId?.trim() || '';

    if (tablesMode !== 'messages') {
      for (const row of db.conversations.values()) {
        if (
          this.normOwner(row.owner_id) === ownerId &&
          (!filterConvId || String(row.id || '') === filterConvId) &&
          Number(row.server_seq || 0) > effectiveSince
        ) {
          events.push({ kind: 'conv', seq: Number(row.server_seq), item: row });
        }
      }
    }
    if (tablesMode !== 'conversations') {
      for (const row of db.messages.values()) {
        if (
          this.normOwner(row.owner_id) === ownerId &&
          (!filterConvId || String(row.conversation_id || '') === filterConvId) &&
          Number(row.server_seq || 0) > effectiveSince
        ) {
          events.push({ kind: 'msg', seq: Number(row.server_seq), item: row });
        }
      }
    }
    for (const tomb of this.journal.holeTombstonesSeit(ownerId, effectiveSince)) {
      if (tablesMode === 'conversations' && tomb.table !== 'conversations') continue;
      if (tablesMode === 'messages' && tomb.table !== 'messages') continue;
      if (filterConvId) {
        const matchesConv =
          (tomb.table === 'conversations' && tomb.id === filterConvId) ||
          (tomb.table === 'messages' && tomb.conversation_id === filterConvId);
        if (!matchesConv) continue;
      }
      events.push({ kind: 'tomb', seq: tomb.server_seq, item: tomb });
    }

    events.sort((a, b) => a.seq - b.seq);
    const hasMore = events.length > limit;
    const slice = hasMore ? events.slice(0, limit) : events;
    const nextSeq = slice.length > 0 ? slice[slice.length - 1].seq : currentSeq;

    const conversations: Record<string, unknown>[] = [];
    const messages: Record<string, unknown>[] = [];
    const tombstones: HeimSyncTombstone[] = [];

    for (const ev of slice) {
      if (ev.kind === 'conv') conversations.push(ev.item);
      else if (ev.kind === 'msg') messages.push(ev.item);
      else tombstones.push(ev.item);
    }

    return {
      ok: true,
      ownerId,
      sinceSeq,
      currentSeq,
      nextSeq,
      hasMore,
      fullResyncRequired,
      conversations,
      messages,
      tombstones,
    };
  }

  public verarbeitePushPaket(paket: HeimSyncPushPaket): {
    writtenConversations: Record<string, unknown>[];
    writtenMessages: Record<string, unknown>[];
    deletedRows: Array<{ table: HeimSyncTabelle; row: Record<string, unknown> }>;
    currentSeq: number;
  } {
    const db = this.ladeSpeicher();
    const ownerId = this.normOwner(paket.ownerId);
    const writtenConversations = Array.isArray(paket.upsertedConversations) && paket.upsertedConversations.length > 0
      ? this.speichernOderAktualisieren(
          'conversations',
          paket.upsertedConversations.map((c) => ({ ...c, owner_id: ownerId }))
        )
      : [];

    const writtenMessages = Array.isArray(paket.upsertedMessages) && paket.upsertedMessages.length > 0
      ? this.speichernOderAktualisieren(
          'messages',
          paket.upsertedMessages.map((m) => ({ ...m, owner_id: ownerId }))
        )
      : [];

    const deletedRows: Array<{ table: HeimSyncTabelle; row: Record<string, unknown> }> = [];
    let convTouchedByDelete = false;
    let msgTouchedByDelete = false;

    if (Array.isArray(paket.deletions)) {
      for (const del of paket.deletions) {
        if (!del || (del.table !== 'conversations' && del.table !== 'messages') || !del.id) continue;
        const compKey = this.baueVerbundSchluessel(ownerId, del.id);
        const existing = db[del.table].get(compKey) ?? {
          id: del.id,
          owner_id: ownerId,
          ...(del.conversation_id ? { conversation_id: del.conversation_id } : {}),
        };
        if (db[del.table].delete(compKey)) {
          if (del.table === 'conversations') convTouchedByDelete = true;
          else msgTouchedByDelete = true;
        }
        const tomb = this.journal.registriereLoeschung(del.table, existing, del.deleted_at || Date.now());
        deletedRows.push({ table: del.table, row: { ...existing, server_seq: tomb.server_seq } });
      }
      if (convTouchedByDelete) this.schreibeRohTabelle('conversations');
      if (msgTouchedByDelete) this.schreibeRohTabelle('messages');
      if (deletedRows.length > 0) {
        this.journal.speichere();
        this.pruefeTaeglichesBackup();
      }
    }

    return {
      writtenConversations,
      writtenMessages,
      deletedRows,
      currentSeq: this.journal.aktuelleSequenz(ownerId),
    };
  }

  public bereinigeTombstonesFuerTest(nowMs: number, ttlMs: number): number {
    this.ladeSpeicher();
    return this.journal.bereinigeAbgelaufeneTombstones(nowMs, ttlMs);
  }

  public holeStatus() {
    const db = this.ladeSpeicher();
    let backupCount = 0;
    try {
      backupCount = fs.readdirSync(this.backupOrdner).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).length;
    } catch {}
    return {
      ok: true,
      protocolVersion: 2,
      vaultDir: this.tresorOrdner,
      conversations: db.conversations.size,
      messages: db.messages.size,
      tombstones: this.journal.anzahlTombstones(),
      dailyBackups: backupCount,
    };
  }
}

export const heimSyncTresorEngine = new HeimSyncTresorEngine();
