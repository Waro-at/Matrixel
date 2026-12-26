import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type {
  BlockSyncChatWire,
  BlockSyncKompWire,
  BlockSyncMessageBlockWire,
} from '../../src/core/sync/HeimBlockSyncCodec';
import { openNativeSqlite, type SqliteDatabaseLike } from '../chatDb/nodeSqliteTypes';

const TOMBSTONE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export interface BlockHubPushPacket {
  ownerId: string;
  chats?: BlockSyncChatWire[];
  messageBlocks?: BlockSyncMessageBlockWire[];
  kompBlocks?: BlockSyncKompWire[];
}

export interface BlockHubPushResult {
  ok: true;
  ownerId: string;
  currentSeq: number;
  writtenChats: number;
  writtenBlocks: number;
  writtenKompBlocks: number;
  sseEvents: Array<{
    table: 'conversations' | 'messages';
    eventType: 'UPSERT' | 'DELETE';
    row: Record<string, unknown>;
  }>;
}

export interface BlockHubDeltaResponse {
  ok: true;
  ownerId: string;
  sinceSeq: number;
  currentSeq: number;
  nextSeq: number;
  hasMore: boolean;
  fullResyncRequired: boolean;
  chats: BlockSyncChatWire[];
  messageBlocks: BlockSyncMessageBlockWire[];
  kompBlocks: BlockSyncKompWire[];
}

const HUB_DDL = `
CREATE TABLE IF NOT EXISTS sync_owner_seq (
  owner_id            TEXT PRIMARY KEY,
  current_seq         INTEGER NOT NULL DEFAULT 0,
  min_available_seq   INTEGER NOT NULL DEFAULT 0,
  updated_at_ms       INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS sync_chats (
  owner_id            TEXT NOT NULL,
  chat_id             TEXT NOT NULL,
  updated_at_ms       INTEGER NOT NULL,
  deleted_at_ms       INTEGER,
  payload_enc         TEXT NOT NULL DEFAULT '',
  server_seq          INTEGER NOT NULL,
  PRIMARY KEY (owner_id, chat_id)
);

CREATE INDEX IF NOT EXISTS idx_sync_chats_seq
  ON sync_chats(owner_id, server_seq ASC);

CREATE TABLE IF NOT EXISTS sync_message_blocks (
  owner_id            TEXT NOT NULL,
  block_id            TEXT NOT NULL,
  chat_id             TEXT NOT NULL,
  komp_block_id       TEXT,
  block_timestamp_ms  INTEGER NOT NULL,
  block_seq           INTEGER NOT NULL,
  updated_at_ms       INTEGER NOT NULL,
  deleted_at_ms       INTEGER,
  payload_enc         TEXT NOT NULL DEFAULT '',
  server_seq          INTEGER NOT NULL,
  PRIMARY KEY (owner_id, block_id)
);

CREATE INDEX IF NOT EXISTS idx_sync_blocks_seq
  ON sync_message_blocks(owner_id, server_seq ASC);

CREATE INDEX IF NOT EXISTS idx_sync_blocks_chat
  ON sync_message_blocks(owner_id, chat_id, deleted_at_ms, block_timestamp_ms ASC, block_seq ASC);

CREATE TABLE IF NOT EXISTS sync_komp_blocks (
  owner_id            TEXT NOT NULL,
  komp_block_id       TEXT NOT NULL,
  chat_id             TEXT NOT NULL,
  level               INTEGER NOT NULL DEFAULT 1,
  span_start_ms       INTEGER NOT NULL,
  span_end_ms         INTEGER NOT NULL,
  needs_refresh       INTEGER NOT NULL DEFAULT 0,
  updated_at_ms       INTEGER NOT NULL,
  deleted_at_ms       INTEGER,
  payload_enc         TEXT NOT NULL DEFAULT '',
  server_seq          INTEGER NOT NULL,
  PRIMARY KEY (owner_id, komp_block_id)
);

CREATE INDEX IF NOT EXISTS idx_sync_komp_seq
  ON sync_komp_blocks(owner_id, server_seq ASC);

CREATE TABLE IF NOT EXISTS sync_room_seals (
  owner_id            TEXT PRIMARY KEY,
  key_id              TEXT NOT NULL,
  canary_cipher       TEXT NOT NULL,
  updated_at_ms       INTEGER NOT NULL
);
`;

export interface RoomSealInfo {
  ownerId: string;
  state: 'empty' | 'sealed' | 'legacy_encrypted';
  keyId: string;
  sampleCipher: string;
  updatedAtMs: number;
}

export class HeimSyncBlockHubEngine {
  public readonly dbPath: string;
  public readonly db: SqliteDatabaseLike;
  private lastPurgeDay = '';

  public constructor(customDbPath?: string) {
    this.dbPath =
      customDbPath ||
      path.join(os.homedir(), 'Matrixel-Heimat', '.sync-vault', 'heim-sync-blocks.sqlite');
    if (this.dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(this.dbPath), { recursive: true, mode: 0o700 });
    }
    this.db = openNativeSqlite(this.dbPath);
    this.db.exec(HUB_DDL);
    if (this.dbPath !== ':memory:' && fs.existsSync(this.dbPath)) {
      try {
        fs.chmodSync(this.dbPath, 0o600);
      } catch {}
    }
  }

  private normOwner(ownerId: string): string {
    const clean = (ownerId || '').trim();
    if (!clean) throw new Error('owner_id fehlt.');
    return clean;
  }

  private allocateNextSeq(owner: string, now: number): number {
    this.db
      .prepare(
        `INSERT INTO sync_owner_seq(owner_id, current_seq, min_available_seq, updated_at_ms)
         VALUES (?, 1, 0, ?)
         ON CONFLICT(owner_id) DO UPDATE SET
           current_seq = sync_owner_seq.current_seq + 1,
           updated_at_ms = excluded.updated_at_ms`
      )
      .run(owner, now);
    const row = this.db
      .prepare('SELECT current_seq FROM sync_owner_seq WHERE owner_id = ?')
      .get(owner);
    return Number(row?.current_seq ?? 1);
  }

  public getOwnerSeqState(ownerId: string): { currentSeq: number; minAvailableSeq: number } {
    const row = this.db
      .prepare('SELECT current_seq, min_available_seq FROM sync_owner_seq WHERE owner_id = ?')
      .get(this.normOwner(ownerId));
    return {
      currentSeq: Number(row?.current_seq ?? 0),
      minAvailableSeq: Number(row?.min_available_seq ?? 0),
    };
  }

  public pushPacket(packet: BlockHubPushPacket): BlockHubPushResult {
    const owner = this.normOwner(packet.ownerId);
    const now = Date.now();
    const sseEvents: BlockHubPushResult['sseEvents'] = [];
    let writtenChats = 0;
    let writtenBlocks = 0;
    let writtenKompBlocks = 0;

    this.db.exec('BEGIN IMMEDIATE');
    try {
      const readChatTs = this.db.prepare(
        'SELECT updated_at_ms, deleted_at_ms FROM sync_chats WHERE owner_id = ? AND chat_id = ?'
      );
      const upsertChat = this.db.prepare(
        `INSERT INTO sync_chats(owner_id, chat_id, updated_at_ms, deleted_at_ms, payload_enc, server_seq)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(owner_id, chat_id) DO UPDATE SET
           updated_at_ms = excluded.updated_at_ms,
           deleted_at_ms = excluded.deleted_at_ms,
           payload_enc = CASE WHEN excluded.deleted_at_ms IS NOT NULL THEN '' ELSE excluded.payload_enc END,
           server_seq = excluded.server_seq`
      );

      for (const c of packet.chats ?? []) {
        if (!c?.id) continue;
        const prev = readChatTs.get(owner, c.id);
        const incUpdated = Number(c.updatedAtMs || now);
        const incDeleted = c.deletedAtMs !== null && c.deletedAtMs !== undefined ? Number(c.deletedAtMs) : null;
        if (prev && incDeleted === null && prev.deleted_at_ms === null && Number(prev.updated_at_ms) > incUpdated) {
          continue;
        }
        const seq = this.allocateNextSeq(owner, now);
        upsertChat.run(owner, c.id, incUpdated, incDeleted, incDeleted !== null ? '' : String(c.payload ?? ''), seq);
        writtenChats++;
        sseEvents.push({
          table: 'conversations',
          eventType: incDeleted !== null ? 'DELETE' : 'UPSERT',
          row: { id: c.id, owner_id: owner, server_seq: seq },
        });
      }

      const readBlockTs = this.db.prepare(
        'SELECT updated_at_ms, deleted_at_ms FROM sync_message_blocks WHERE owner_id = ? AND block_id = ?'
      );
      const upsertBlock = this.db.prepare(
        `INSERT INTO sync_message_blocks(owner_id, block_id, chat_id, komp_block_id, block_timestamp_ms, block_seq, updated_at_ms, deleted_at_ms, payload_enc, server_seq)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(owner_id, block_id) DO UPDATE SET
           chat_id = excluded.chat_id,
           komp_block_id = excluded.komp_block_id,
           block_timestamp_ms = excluded.block_timestamp_ms,
           block_seq = excluded.block_seq,
           updated_at_ms = excluded.updated_at_ms,
           deleted_at_ms = excluded.deleted_at_ms,
           payload_enc = CASE WHEN excluded.deleted_at_ms IS NOT NULL THEN '' ELSE excluded.payload_enc END,
           server_seq = excluded.server_seq`
      );

      for (const b of packet.messageBlocks ?? []) {
        if (!b?.id || !b?.chatId) continue;
        const prev = readBlockTs.get(owner, b.id);
        const incUpdated = Number(b.updatedAtMs || now);
        const incDeleted = b.deletedAtMs !== null && b.deletedAtMs !== undefined ? Number(b.deletedAtMs) : null;
        if (prev && incDeleted === null && prev.deleted_at_ms === null && Number(prev.updated_at_ms) > incUpdated) {
          continue;
        }
        const seq = this.allocateNextSeq(owner, now);
        upsertBlock.run(
          owner,
          b.id,
          b.chatId,
          b.kompBlockId ?? null,
          Number(b.blockTimestampMs || incUpdated),
          Number(b.blockSeq || 1),
          incUpdated,
          incDeleted,
          incDeleted !== null ? '' : String(b.payload ?? ''),
          seq
        );
        writtenBlocks++;
        sseEvents.push({
          table: 'messages',
          eventType: incDeleted !== null ? 'DELETE' : 'UPSERT',
          row: { id: b.id, owner_id: owner, conversation_id: b.chatId, server_seq: seq },
        });
      }

      const upsertKomp = this.db.prepare(
        `INSERT INTO sync_komp_blocks(owner_id, komp_block_id, chat_id, level, span_start_ms, span_end_ms, needs_refresh, updated_at_ms, deleted_at_ms, payload_enc, server_seq)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(owner_id, komp_block_id) DO UPDATE SET
           chat_id = excluded.chat_id,
           level = excluded.level,
           span_start_ms = excluded.span_start_ms,
           span_end_ms = excluded.span_end_ms,
           needs_refresh = excluded.needs_refresh,
           updated_at_ms = excluded.updated_at_ms,
           deleted_at_ms = excluded.deleted_at_ms,
           payload_enc = CASE WHEN excluded.deleted_at_ms IS NOT NULL THEN '' ELSE excluded.payload_enc END,
           server_seq = excluded.server_seq`
      );

      for (const k of packet.kompBlocks ?? []) {
        if (!k?.id || !k?.chatId) continue;
        const incUpdated = Number(k.updatedAtMs || now);
        const incDeleted = k.deletedAtMs !== null && k.deletedAtMs !== undefined ? Number(k.deletedAtMs) : null;
        const seq = this.allocateNextSeq(owner, now);
        upsertKomp.run(
          owner,
          k.id,
          k.chatId,
          Number(k.level || 1),
          Number(k.spanStartMs || incUpdated),
          Number(k.spanEndMs || incUpdated),
          k.needsRefresh ? 1 : 0,
          incUpdated,
          incDeleted,
          incDeleted !== null ? '' : String(k.payload ?? ''),
          seq
        );
        writtenKompBlocks++;
      }

      this.maybePurgeExpiredTombstones(now);
      const { currentSeq } = this.getOwnerSeqState(owner);
      this.db.exec('COMMIT');
      return {
        ok: true,
        ownerId: owner,
        currentSeq,
        writtenChats,
        writtenBlocks,
        writtenKompBlocks,
        sseEvents,
      };
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  public pullDelta(
    ownerId: string,
    sinceSeqRaw: number,
    limitRaw = 800,
    options?: { chatId?: string; types?: ReadonlySet<'chats' | 'komp' | 'blocks'> }
  ): BlockHubDeltaResponse {
    const owner = this.normOwner(ownerId);
    const sinceSeq = Math.max(0, Math.floor(Number(sinceSeqRaw) || 0));
    const limit = Math.max(10, Math.min(3000, Math.floor(Number(limitRaw) || 800)));
    const { currentSeq, minAvailableSeq } = this.getOwnerSeqState(owner);
    const fullResyncRequired = sinceSeq > 0 && sinceSeq < minAvailableSeq;

    const effectiveSince = fullResyncRequired ? 0 : sinceSeq;
    const chatFilter = options?.chatId?.trim() || '';
    const wantChats = !options?.types || options.types.has('chats');
    const wantBlocks = !options?.types || options.types.has('blocks');
    const wantKomp = !options?.types || options.types.has('komp');

    const chatRows = !wantChats
      ? []
      : chatFilter
        ? this.db
            .prepare(
              'SELECT * FROM sync_chats WHERE owner_id = ? AND chat_id = ? AND server_seq > ? ORDER BY server_seq ASC LIMIT ?'
            )
            .all(owner, chatFilter, effectiveSince, limit)
        : this.db
            .prepare(
              'SELECT * FROM sync_chats WHERE owner_id = ? AND server_seq > ? ORDER BY server_seq ASC LIMIT ?'
            )
            .all(owner, effectiveSince, limit);

    const blockRows = !wantBlocks
      ? []
      : chatFilter
        ? this.db
            .prepare(
              'SELECT * FROM sync_message_blocks WHERE owner_id = ? AND chat_id = ? AND server_seq > ? ORDER BY server_seq ASC LIMIT ?'
            )
            .all(owner, chatFilter, effectiveSince, limit)
        : this.db
            .prepare(
              'SELECT * FROM sync_message_blocks WHERE owner_id = ? AND server_seq > ? ORDER BY server_seq ASC LIMIT ?'
            )
            .all(owner, effectiveSince, limit);

    const kompRows = !wantKomp
      ? []
      : chatFilter
        ? this.db
            .prepare(
              'SELECT * FROM sync_komp_blocks WHERE owner_id = ? AND chat_id = ? AND server_seq > ? ORDER BY server_seq ASC LIMIT ?'
            )
            .all(owner, chatFilter, effectiveSince, limit)
        : this.db
            .prepare(
              'SELECT * FROM sync_komp_blocks WHERE owner_id = ? AND server_seq > ? ORDER BY server_seq ASC LIMIT ?'
            )
            .all(owner, effectiveSince, limit);

    const allSeqs: number[] = [];
    const chats: BlockSyncChatWire[] = chatRows.map((r) => {
      const s = Number(r.server_seq);
      allSeqs.push(s);
      return {
        id: String(r.chat_id),
        ownerId: owner,
        updatedAtMs: Number(r.updated_at_ms),
        deletedAtMs: r.deleted_at_ms !== null && r.deleted_at_ms !== undefined ? Number(r.deleted_at_ms) : null,
        payload: String(r.payload_enc ?? ''),
        serverSeq: s,
      };
    });

    const messageBlocks: BlockSyncMessageBlockWire[] = blockRows.map((r) => {
      const s = Number(r.server_seq);
      allSeqs.push(s);
      return {
        id: String(r.block_id),
        ownerId: owner,
        chatId: String(r.chat_id),
        kompBlockId: typeof r.komp_block_id === 'string' ? r.komp_block_id : null,
        blockTimestampMs: Number(r.block_timestamp_ms),
        blockSeq: Number(r.block_seq),
        updatedAtMs: Number(r.updated_at_ms),
        deletedAtMs: r.deleted_at_ms !== null && r.deleted_at_ms !== undefined ? Number(r.deleted_at_ms) : null,
        payload: String(r.payload_enc ?? ''),
        serverSeq: s,
      };
    });

    const kompBlocks: BlockSyncKompWire[] = kompRows.map((r) => {
      const s = Number(r.server_seq);
      allSeqs.push(s);
      return {
        id: String(r.komp_block_id),
        ownerId: owner,
        chatId: String(r.chat_id),
        level: Number(r.level),
        spanStartMs: Number(r.span_start_ms),
        spanEndMs: Number(r.span_end_ms),
        needsRefresh: Number(r.needs_refresh) !== 0,
        updatedAtMs: Number(r.updated_at_ms),
        deletedAtMs: r.deleted_at_ms !== null && r.deleted_at_ms !== undefined ? Number(r.deleted_at_ms) : null,
        payload: String(r.payload_enc ?? ''),
        serverSeq: s,
      };
    });

    const hasMore =
      chats.length >= limit || messageBlocks.length >= limit || kompBlocks.length >= limit;
    const maxDelivered = allSeqs.length > 0 ? Math.max(...allSeqs) : effectiveSince;
    const nextSeq = hasMore ? Math.min(...[
      chats.length >= limit ? chats[chats.length - 1].serverSeq! : Number.MAX_SAFE_INTEGER,
      messageBlocks.length >= limit ? messageBlocks[messageBlocks.length - 1].serverSeq! : Number.MAX_SAFE_INTEGER,
      kompBlocks.length >= limit ? kompBlocks[kompBlocks.length - 1].serverSeq! : Number.MAX_SAFE_INTEGER,
    ]) : Math.max(currentSeq, maxDelivered);

    return {
      ok: true,
      ownerId: owner,
      sinceSeq,
      currentSeq,
      nextSeq,
      hasMore,
      fullResyncRequired,
      chats,
      messageBlocks,
      kompBlocks,
    };
  }

  public getRoomSeal(
    ownerId: string,
    legacySampleFinder?: (owner: string) => string
  ): RoomSealInfo {
    const cleanOwner = (ownerId || '').trim();
    if (!cleanOwner) {
      return { ownerId: '', state: 'empty', keyId: '', sampleCipher: '', updatedAtMs: 0 };
    }
    const sealRow = this.db
      .prepare('SELECT key_id, canary_cipher, updated_at_ms FROM sync_room_seals WHERE owner_id = ?')
      .get(cleanOwner) as { key_id?: string; canary_cipher?: string; updated_at_ms?: number } | undefined;

    if (sealRow && sealRow.key_id && sealRow.canary_cipher) {
      return {
        ownerId: cleanOwner,
        state: 'sealed',
        keyId: String(sealRow.key_id),
        sampleCipher: String(sealRow.canary_cipher),
        updatedAtMs: Number(sealRow.updated_at_ms ?? 0),
      };
    }

    const blockSample = this.db
      .prepare(
        `SELECT payload_enc AS enc FROM sync_chats
           WHERE owner_id = ? AND deleted_at_ms IS NULL AND payload_enc LIKE 'e2ee:v1:%' LIMIT 1`
      )
      .get(cleanOwner) as { enc?: string } | undefined;
    const msgSample =
      blockSample ||
      (this.db
        .prepare(
          `SELECT payload_enc AS enc FROM sync_message_blocks
             WHERE owner_id = ? AND deleted_at_ms IS NULL AND payload_enc LIKE 'e2ee:v1:%' LIMIT 1`
        )
        .get(cleanOwner) as { enc?: string } | undefined);

    const sample = String(msgSample?.enc || (legacySampleFinder ? legacySampleFinder(cleanOwner) : '') || '');
    if (sample.startsWith('e2ee:v1:')) {
      return {
        ownerId: cleanOwner,
        state: 'legacy_encrypted',
        keyId: '',
        sampleCipher: sample,
        updatedAtMs: 0,
      };
    }

    return { ownerId: cleanOwner, state: 'empty', keyId: '', sampleCipher: '', updatedAtMs: 0 };
  }

  public upsertRoomSeal(params: {
    ownerId: string;
    keyId: string;
    canaryCipher: string;
    forceOverwrite?: boolean;
  }): { ok: boolean; conflict: boolean; existingKeyId: string; keyId: string } {
    const ownerId = (params.ownerId || '').trim();
    const keyId = (params.keyId || '').trim().toUpperCase();
    const canaryCipher = (params.canaryCipher || '').trim();
    if (!ownerId || !keyId.startsWith('#') || !canaryCipher.startsWith('e2ee:v1:')) {
      return { ok: false, conflict: false, existingKeyId: '', keyId: '' };
    }

    const existing = this.db
      .prepare('SELECT key_id FROM sync_room_seals WHERE owner_id = ?')
      .get(ownerId) as { key_id?: string } | undefined;
    const existingKeyId = String(existing?.key_id || '').trim().toUpperCase();
    if (existingKeyId && existingKeyId !== keyId && !params.forceOverwrite) {
      return { ok: false, conflict: true, existingKeyId, keyId };
    }

    const now = Date.now();
    this.db
      .prepare(
        `INSERT INTO sync_room_seals (owner_id, key_id, canary_cipher, updated_at_ms)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(owner_id) DO UPDATE SET
           key_id = excluded.key_id,
           canary_cipher = excluded.canary_cipher,
           updated_at_ms = excluded.updated_at_ms`
      )
      .run(ownerId, keyId, canaryCipher, now);

    return { ok: true, conflict: false, existingKeyId: keyId, keyId };
  }

  public getHubStatus(): {
    ok: true;
    engine: 'sqlite-block-v2';
    dbPath: string;
    activeChats: number;
    activeMessageBlocks: number;
    activeKompBlocks: number;
  } {
    const c = this.db.prepare('SELECT COUNT(*) AS n FROM sync_chats WHERE deleted_at_ms IS NULL').get();
    const b = this.db.prepare('SELECT COUNT(*) AS n FROM sync_message_blocks WHERE deleted_at_ms IS NULL').get();
    const k = this.db.prepare('SELECT COUNT(*) AS n FROM sync_komp_blocks WHERE deleted_at_ms IS NULL').get();
    return {
      ok: true,
      engine: 'sqlite-block-v2',
      dbPath: this.dbPath,
      activeChats: Number(c?.n ?? 0),
      activeMessageBlocks: Number(b?.n ?? 0),
      activeKompBlocks: Number(k?.n ?? 0),
    };
  }

  private maybePurgeExpiredTombstones(now: number): void {
    const day = new Date(now).toISOString().slice(0, 10);
    if (this.lastPurgeDay === day) return;
    this.lastPurgeDay = day;
    const cutoff = now - TOMBSTONE_TTL_MS;

    const owners = this.db.prepare('SELECT owner_id FROM sync_owner_seq').all();
    for (const o of owners) {
      const owner = String(o.owner_id);
      const maxOld = this.db
        .prepare(
          `SELECT MAX(s) AS m FROM (
             SELECT MAX(server_seq) AS s FROM sync_chats WHERE owner_id = ? AND deleted_at_ms IS NOT NULL AND deleted_at_ms < ?
             UNION ALL
             SELECT MAX(server_seq) AS s FROM sync_message_blocks WHERE owner_id = ? AND deleted_at_ms IS NOT NULL AND deleted_at_ms < ?
             UNION ALL
             SELECT MAX(server_seq) AS s FROM sync_komp_blocks WHERE owner_id = ? AND deleted_at_ms IS NOT NULL AND deleted_at_ms < ?
           )`
        )
        .get(owner, cutoff, owner, cutoff, owner, cutoff);
      const purgedSeq = Number(maxOld?.m ?? 0);
      if (purgedSeq > 0) {
        this.db.prepare('DELETE FROM sync_chats WHERE owner_id = ? AND deleted_at_ms IS NOT NULL AND deleted_at_ms < ?').run(owner, cutoff);
        this.db.prepare('DELETE FROM sync_message_blocks WHERE owner_id = ? AND deleted_at_ms IS NOT NULL AND deleted_at_ms < ?').run(owner, cutoff);
        this.db.prepare('DELETE FROM sync_komp_blocks WHERE owner_id = ? AND deleted_at_ms IS NOT NULL AND deleted_at_ms < ?').run(owner, cutoff);
        this.db
          .prepare('UPDATE sync_owner_seq SET min_available_seq = MAX(min_available_seq, ?) WHERE owner_id = ?')
          .run(purgedSeq, owner);
      }
    }
  }
}

export const heimSyncBlockHubEngine = new HeimSyncBlockHubEngine();
