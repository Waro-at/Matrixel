import { MxTrueTimeEngine, type UncalibratedBlockRow } from '../../src/core/chatDb/MxTrueTimeEngine';
import type { MxChatSqliteStore } from './MxChatSqliteStore';

export class MxChatTimeHealer {
  public readonly clock = new MxTrueTimeEngine();

  public constructor(private readonly store: MxChatSqliteStore) {
    try {
      this.ensureTimeColumns();
      if (this.clock.isCalibrated()) {
        this.healPendingOfflineBlocks();
      }
    } catch (err) {
      console.error('[MxChatTimeHealer] Start-Heilung uebersprungen (DB wird geschuetzt):', err);
    }
  }

  private ensureTimeColumns(): void {
    const cols = new Set(
      this.store.db.prepare('PRAGMA table_info(message_blocks)').all().map((r) => String(r.name))
    );
    if (!cols.has('time_state')) {
      this.store.db.exec('ALTER TABLE message_blocks ADD COLUMN time_state INTEGER NOT NULL DEFAULT 2');
    }
    if (!cols.has('mono_ms')) {
      this.store.db.exec('ALTER TABLE message_blocks ADD COLUMN mono_ms INTEGER');
    }
    if (!cols.has('boot_id')) {
      this.store.db.exec('ALTER TABLE message_blocks ADD COLUMN boot_id TEXT');
    }
  }

  public getLastCalibratedFloorMs(): number {
    const row = this.store.db
      .prepare('SELECT COALESCE(MAX(block_timestamp_ms), 0) AS m FROM message_blocks WHERE time_state >= 1 AND deleted_at_ms IS NULL AND block_timestamp_ms <= 4102444800000')
      .get();
    return Number(row?.m || 0);
  }

  public onTrueTimeReceived(trueRealTimeMs: number, rttMs = 0): number {
    this.clock.calibrateWithTrueTime(trueRealTimeMs, rttMs);
    return this.healPendingOfflineBlocks();
  }

  /**
   * Heilt ausschließlich echte Offline-Notfall-Blöcke (time_state = 0) PRO CHAT getrennt.
   * Blöcke mit plausibler historischer Uhrzeit ohne Offline-Boot-ID behalten ihre Originalzeit!
   */
  public healPendingOfflineBlocks(): number {
    if (!this.clock.isCalibrated()) return 0;

    const pendingRows = this.store.db
      .prepare(
        `SELECT rowid, block_id, chat_id, block_timestamp_ms, mono_ms, boot_id, block_seq
           FROM message_blocks
          WHERE (time_state = 0 OR block_timestamp_ms > 4102444800000) AND deleted_at_ms IS NULL
          ORDER BY chat_id ASC, block_seq ASC, rowid ASC`
      )
      .all();
    if (pendingRows.length === 0) return 0;

    const trueNowMs = this.clock.now(this.getLastCalibratedFloorMs()).timestampMs;
    const MIN_PLAUSIBLE_MS = 1_700_000_000_000; // Nov 2023
    const MAX_PLAUSIBLE_MS = trueNowMs + 60_000;

    const keepAsValidIds: string[] = [];
    const byChat = new Map<string, Array<Record<string, unknown>>>();

    for (const r of pendingRows) {
      const rawTs = Number(r.block_timestamp_ms || 0);
      const hasBoot = typeof r.boot_id === 'string' && r.boot_id.length > 0;
      if (!hasBoot && rawTs >= MIN_PLAUSIBLE_MS && rawTs <= MAX_PLAUSIBLE_MS) {
        keepAsValidIds.push(String(r.block_id));
        continue;
      }
      const cid = String(r.chat_id || '');
      const list = byChat.get(cid) || [];
      list.push(r);
      byChat.set(cid, list);
    }

    const healedAll: Array<{ blockId: string; healedTimestampMs: number; newState: 0 | 1 | 2 }> = [];
    for (const [chatId, chatRows] of byChat.entries()) {
      const firstSeq = Number(chatRows[0].block_seq || 0);
      const lastSeq = Number(chatRows[chatRows.length - 1].block_seq || firstSeq);
      const floorRow = this.store.db
        .prepare(
          `SELECT COALESCE(MAX(block_timestamp_ms), 1700000000000) AS m
             FROM message_blocks
            WHERE chat_id = ? AND time_state >= 1 AND deleted_at_ms IS NULL AND block_timestamp_ms <= 4102444800000 AND block_seq < ?`
        )
        .get(chatId, firstSeq);
      const ceilRow = this.store.db
        .prepare(
          `SELECT MIN(block_timestamp_ms) AS m
             FROM message_blocks
            WHERE chat_id = ? AND deleted_at_ms IS NULL AND block_timestamp_ms <= 4102444800000 AND block_seq > ?`
        )
        .get(chatId, lastSeq);
      const floorMs = Number(floorRow?.m || MIN_PLAUSIBLE_MS);
      const ceilMs = ceilRow?.m ? Math.max(floorMs + 2, Number(ceilRow.m)) : trueNowMs;
      const input: UncalibratedBlockRow[] = chatRows.map((r) => ({
        blockId: String(r.block_id),
        rawTimestampMs: Number(r.block_timestamp_ms),
        monotonicMs: r.mono_ms !== null && r.mono_ms !== undefined ? Number(r.mono_ms) : null,
        bootId: typeof r.boot_id === 'string' ? r.boot_id : null,
        blockSeq: Number(r.block_seq),
      }));
      healedAll.push(...this.clock.computeRebasedTimestamps(input, floorMs, ceilMs));
    }

    this.store.db.exec('BEGIN IMMEDIATE');
    try {
      const markValid = this.store.db.prepare(
        'UPDATE message_blocks SET time_state = 1 WHERE block_id = ?'
      );
      for (const bid of keepAsValidIds) {
        markValid.run(bid);
      }

      const updBlk = this.store.db.prepare(
        'UPDATE message_blocks SET block_timestamp_ms = ?, time_state = ?, updated_at_ms = ? WHERE block_id = ?'
      );
      const updUsr = this.store.db.prepare(
        'UPDATE user_messages SET created_at_ms = ?, updated_at_ms = ? WHERE block_id = ?'
      );
      const updAi = this.store.db.prepare(
        'UPDATE ai_messages SET created_at_ms = ? + seq_in_block, updated_at_ms = ? WHERE block_id = ?'
      );
      for (const h of healedAll) {
        updBlk.run(h.healedTimestampMs, h.newState, trueNowMs, h.blockId);
        updUsr.run(h.healedTimestampMs, trueNowMs, h.blockId);
        updAi.run(h.healedTimestampMs, trueNowMs, h.blockId);
      }
      if (healedAll.length > 0) {
        this.store.logAudit('true_time', 'blocks.time_healed', '', '', {
          healedCount: healedAll.length,
          trueNowMs,
        });
        this.store.bumpRevision('time_healed');
      }
      this.store.db.exec('COMMIT');
      return healedAll.length;
    } catch (err) {
      this.store.db.exec('ROLLBACK');
      throw err;
    }
  }
}
