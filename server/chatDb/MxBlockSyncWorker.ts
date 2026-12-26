import { MxAiMessage, MxKompBlock, MxUserMessage, type MxUserInputMode } from '../../src/core/chatDb/MxMessage';
import { MxMessageBlock } from '../../src/core/chatDb/MxMessageBlock';
import { MxStatusReport, type MxStatusPlacement, type MxStatusReportKind } from '../../src/core/chatDb/MxStatusReport';
import { HeimBlockSyncCodec } from '../../src/core/sync/HeimBlockSyncCodec';
import type { SyncKeyRing } from '../../src/core/sync/SyncKeyRing';
import type { SyncRoomScope } from '../../src/core/sync/SyncTypes';
import type {
  BlockHubDeltaResponse,
  BlockHubPushPacket,
  BlockHubPushResult,
} from '../sync/HeimSyncBlockHubEngine';
import type { MxChatSqliteStore } from './MxChatSqliteStore';

export interface IBlockSyncRemotePort {
  pushPacket(packet: BlockHubPushPacket): Promise<Omit<BlockHubPushResult, 'sseEvents'>>;
  pullDelta(
    ownerId: string,
    sinceSeq: number,
    limit?: number,
    options?: { chatId?: string }
  ): Promise<BlockHubDeltaResponse>;
}

export class HttpBlockSyncRemotePort implements IBlockSyncRemotePort {
  private preferredBase = '';
  private preferredUntil = 0;

  public constructor(
    private readonly config: {
      primaryUrl: string;
      fallbackUrl?: string;
      apiKey?: string;
      timeoutMs?: number;
    }
  ) {}

  private endpoints(): string[] {
    const p = (this.config.primaryUrl || '').trim().replace(/\/+$/, '');
    const f = (this.config.fallbackUrl || '').trim().replace(/\/+$/, '');
    if (this.preferredBase && Date.now() < this.preferredUntil) {
      return [this.preferredBase, this.preferredBase === p ? f : p].filter(Boolean);
    }
    return [p, f].filter(Boolean);
  }

  private async request<T>(pathAndQuery: string, init: RequestInit): Promise<T> {
    const eps = this.endpoints();
    if (eps.length === 0) throw new Error('Keine Heim-Sync-URL konfiguriert.');
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (this.config.apiKey?.trim()) {
      headers.apikey = this.config.apiKey.trim();
      headers.Authorization = `Bearer ${this.config.apiKey.trim()}`;
    }
    let lastErr: unknown = null;
    for (const base of eps) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), this.config.timeoutMs ?? 6000);
      try {
        const res = await fetch(`${base}${pathAndQuery}`, { ...init, headers, signal: ctrl.signal });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        this.preferredBase = base;
        this.preferredUntil = Date.now() + 30_000;
        return (await res.json()) as T;
      } catch (e) {
        lastErr = e;
      } finally {
        clearTimeout(timer);
      }
    }
    throw lastErr instanceof Error ? lastErr : new Error('Block-Sync nicht erreichbar');
  }

  public pushPacket(packet: BlockHubPushPacket): Promise<Omit<BlockHubPushResult, 'sseEvents'>> {
    return this.request('/api/home-sync/v2/push', {
      method: 'POST',
      body: JSON.stringify(packet),
    });
  }

  public pullDelta(
    ownerId: string,
    sinceSeq: number,
    limit = 800,
    options?: { chatId?: string }
  ): Promise<BlockHubDeltaResponse> {
    const q = new URLSearchParams({
      owner_id: ownerId,
      since_seq: String(Math.max(0, sinceSeq)),
      limit: String(limit),
    });
    if (options?.chatId) q.set('chat_id', options.chatId);
    return this.request(`/api/home-sync/v2/delta?${q.toString()}`, { method: 'GET' });
  }
}

export class MxBlockSyncWorker {
  private readonly codec: HeimBlockSyncCodec;

  public constructor(
    private readonly store: MxChatSqliteStore,
    private readonly remote: IBlockSyncRemotePort,
    keyRing: SyncKeyRing,
    private readonly ownerId: string,
    private readonly scope: SyncRoomScope
  ) {
    this.codec = new HeimBlockSyncCodec(keyRing);
  }

  private cursorKey(): string {
    return `block_sync_cursor:${this.ownerId}`;
  }

  public getCursor(): number {
    return Number(this.store.getKv<number>(this.cursorKey()) ?? 0);
  }

  private readSingleBlockIncludingDeleted(blockId: string): MxMessageBlock | null {
    const r = this.store.db.prepare('SELECT * FROM message_blocks WHERE block_id = ?').get(blockId);
    if (!r) return null;
    const u = this.store.db
      .prepare('SELECT * FROM user_messages WHERE block_id = ? ORDER BY updated_at_ms DESC LIMIT 1')
      .get(blockId);
    const ais = this.store.db
      .prepare('SELECT * FROM ai_messages WHERE block_id = ? ORDER BY seq_in_block ASC, created_at_ms ASC')
      .all(blockId);
    const srs = this.store.db
      .prepare('SELECT * FROM status_reports WHERE block_id = ? ORDER BY seq_in_block ASC, created_at_ms ASC')
      .all(blockId);

    return new MxMessageBlock({
      blockId: String(r.block_id),
      chatId: String(r.chat_id),
      kompBlockId: typeof r.komp_block_id === 'string' ? r.komp_block_id : null,
      blockTimestampMs: Number(r.block_timestamp_ms),
      blockSeq: Number(r.block_seq),
      topicTag: typeof r.topic_tag === 'string' ? r.topic_tag : null,
      updatedAtMs: Number(r.updated_at_ms),
      deletedAtMs: r.deleted_at_ms !== null && r.deleted_at_ms !== undefined ? Number(r.deleted_at_ms) : null,
      userMessage: u
        ? new MxUserMessage({
            id: String(u.message_id),
            blockId,
            authorId: String(u.author_id ?? ''),
            authorLabel: String(u.author_label ?? ''),
            inputMode: (u.input_mode as MxUserInputMode) || 'text',
            content: String(u.content ?? ''),
            attachmentsJson: typeof u.attachments_json === 'string' ? u.attachments_json : null,
            metaJson: typeof u.meta_json === 'string' ? u.meta_json : null,
            createdAtMs: Number(u.created_at_ms),
            updatedAtMs: Number(u.updated_at_ms),
            deletedAtMs: u.deleted_at_ms !== null && u.deleted_at_ms !== undefined ? Number(u.deleted_at_ms) : null,
          })
        : null,
      aiMessages: ais.map(
        (a) =>
          new MxAiMessage({
            id: String(a.message_id),
            blockId,
            seqInBlock: Number(a.seq_in_block ?? 0),
            modelId: String(a.model_id ?? ''),
            provider: String(a.provider ?? ''),
            content: String(a.content ?? ''),
            reasoning: typeof a.reasoning === 'string' ? a.reasoning : null,
            durationMs: Number(a.duration_ms ?? 0),
            promptTokens: Number(a.prompt_tokens ?? 0),
            completionTokens: Number(a.completion_tokens ?? 0),
            toolCallsJson: typeof a.tool_calls_json === 'string' ? a.tool_calls_json : null,
            attachmentsJson: typeof a.attachments_json === 'string' ? a.attachments_json : null,
            metaJson: typeof a.meta_json === 'string' ? a.meta_json : null,
            createdAtMs: Number(a.created_at_ms),
            updatedAtMs: Number(a.updated_at_ms),
            deletedAtMs: a.deleted_at_ms !== null && a.deleted_at_ms !== undefined ? Number(a.deleted_at_ms) : null,
          })
      ),
      statusReports: srs.map(
        (s) =>
          new MxStatusReport({
            id: String(s.report_id),
            blockId,
            refMessageId: typeof s.ref_message_id === 'string' ? s.ref_message_id : null,
            seqInBlock: Number(s.seq_in_block ?? 0),
            reportKind: (s.report_kind as MxStatusReportKind) || 'notice',
            placement: (s.placement as MxStatusPlacement) || 'after',
            content: String(s.content ?? ''),
            metaJson: typeof s.meta_json === 'string' ? s.meta_json : null,
            createdAtMs: Number(s.created_at_ms),
            updatedAtMs: Number(s.updated_at_ms),
            deletedAtMs: s.deleted_at_ms !== null && s.deleted_at_ms !== undefined ? Number(s.deleted_at_ms) : null,
          })
      ),
    });
  }

  public async pushPendingOutbox(batchLimit = 400): Promise<{ pushedEntries: number; serverSeq: number }> {
    const outboxRows = this.store.db
      .prepare(
        `SELECT MAX(local_seq) AS max_seq, entity_type, entity_id
           FROM sync_outbox
          GROUP BY entity_type, entity_id
          ORDER BY max_seq ASC
          LIMIT ?`
      )
      .all(batchLimit);

    if (outboxRows.length === 0) {
      return { pushedEntries: 0, serverSeq: this.getCursor() };
    }

    let maxBatchLocalSeq = 0;
    const packet: BlockHubPushPacket = {
      ownerId: this.ownerId,
      chats: [],
      messageBlocks: [],
      kompBlocks: [],
    };

    for (const row of outboxRows) {
      const seq = Number(row.max_seq);
      if (seq > maxBatchLocalSeq) maxBatchLocalSeq = seq;
      const type = String(row.entity_type);
      const id = String(row.entity_id);

      if (type === 'chat') {
        const cr = this.store.db.prepare('SELECT * FROM chats WHERE chat_id = ?').get(id);
        if (cr) packet.chats!.push(await this.codec.encodeChatRow(cr, this.ownerId, this.scope));
      } else if (type === 'message_block') {
        const blk = this.readSingleBlockIncludingDeleted(id);
        if (blk) packet.messageBlocks!.push(await this.codec.encodeMessageBlock(blk, this.ownerId, this.scope));
      } else if (type === 'komp_block') {
        const kr = this.store.db.prepare('SELECT * FROM komp_blocks WHERE komp_block_id = ?').get(id);
        if (kr) {
          const kb = new MxKompBlock({
            kompBlockId: String(kr.komp_block_id),
            chatId: String(kr.chat_id),
            level: Number(kr.level ?? 1),
            summaryText: String(kr.summary_text ?? ''),
            spanStartMs: Number(kr.span_start_ms),
            spanEndMs: Number(kr.span_end_ms),
            needsRefresh: Number(kr.needs_refresh ?? 0) !== 0,
            createdAtMs: Number(kr.created_at_ms),
            updatedAtMs: Number(kr.updated_at_ms),
            deletedAtMs: kr.deleted_at_ms !== null && kr.deleted_at_ms !== undefined ? Number(kr.deleted_at_ms) : null,
          });
          packet.kompBlocks!.push(await this.codec.encodeKompBlock(kb, this.ownerId, this.scope));
        }
      }
    }

    const res = await this.remote.pushPacket(packet);
    this.store.db.prepare('DELETE FROM sync_outbox WHERE local_seq <= ?').run(maxBatchLocalSeq);
    return { pushedEntries: outboxRows.length, serverSeq: res.currentSeq };
  }

  public async pullAndApplyDelta(limit = 800): Promise<{
    appliedChats: number;
    appliedBlocks: number;
    lockedSkipped: number;
    nextSeq: number;
  }> {
    let cursor = this.getCursor();
    let appliedChats = 0;
    let appliedBlocks = 0;
    let lockedSkipped = 0;

    for (let page = 0; page < 10; page++) {
      const delta = await this.remote.pullDelta(this.ownerId, cursor, limit);
      if (delta.fullResyncRequired && cursor > 0) {
        cursor = 0;
        await this. pushPendingOutbox();
      }

      const decodedChats = await Promise.all(
        delta.chats.map(async (w) => ({ wire: w, ...(await this.codec.decodeChatRow(w, this.scope)) }))
      );
      const decodedBlocks = await Promise.all(
        delta.messageBlocks.map(async (w) => ({ wire: w, ...(await this.codec.decodeMessageBlock(w, this.scope)) }))
      );
      const decodedKomps = await Promise.all(
        delta.kompBlocks.map(async (w) => ({ wire: w, ...(await this.codec.decodeKompBlock(w, this.scope)) }))
      );

      this.store.db.exec('BEGIN IMMEDIATE');
      try {
        // Echo-Schutz: Wir merken uns den höchsten local_seq VOR dem Einspielen der Remote-Daten
        const preRow = this.store.db.prepare('SELECT COALESCE(MAX(local_seq), 0) AS m FROM sync_outbox').get();
        const preMaxSeq = Number(preRow?.m ?? 0);

        for (const dc of decodedChats) {
          if (dc.locked) {
            lockedSkipped++;
            continue;
          }
          if (dc.wire.deletedAtMs !== null) {
            this.store.db
              .prepare('UPDATE chats SET deleted_at_ms = ?, updated_at_ms = ? WHERE chat_id = ?')
              .run(dc.wire.deletedAtMs, dc.wire.updatedAtMs, dc.wire.id);
            appliedChats++;
            continue;
          }
          if (!dc.plain) continue;
          const p = dc.plain;
          if (p.folderName) {
            this.store.db
              .prepare('INSERT OR IGNORE INTO chat_folders(name, created_at) VALUES (?, ?)')
              .run(p.folderName, p.createdAtMs);
          }
          this.store.db
            .prepare(
              `INSERT INTO chats(chat_id, folder_name, title, model_id, topic_description, is_trash_chat, pinned, sort_rank, last_preview, meta_json, created_at_ms, updated_at_ms, archived_at_ms, deleted_at_ms)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)
               ON CONFLICT(chat_id) DO UPDATE SET
                 folder_name = excluded.folder_name,
                 title = excluded.title,
                 model_id = excluded.model_id,
                 topic_description = excluded.topic_description,
                 is_trash_chat = excluded.is_trash_chat,
                 pinned = excluded.pinned,
                 sort_rank = excluded.sort_rank,
                 last_preview = excluded.last_preview,
                 meta_json = excluded.meta_json,
                 updated_at_ms = MAX(chats.updated_at_ms, excluded.updated_at_ms),
                 archived_at_ms = excluded.archived_at_ms,
                 deleted_at_ms = NULL`
            )
            .run(
              dc.wire.id,
              p.folderName ?? "",
              p.title ?? "Chat",
              p.modelId ?? "",
              p.topicDescription ?? "",
              p.isTrashChat ? 1 : 0,
              p.pinned ? 1 : 0,
              p.sortRank ?? 999999,
              p.lastPreview ?? "",
              p.metaJson ?? "{}",
              p.createdAtMs ?? dc.wire.updatedAtMs,
              dc.wire.updatedAtMs,
              p.archivedAtMs ?? null
            );
          appliedChats++;
        }

        for (const dk of decodedKomps) {
          if (dk.locked || !dk.komp) {
            if (dk.locked) lockedSkipped++;
            continue;
          }
          const k = dk.komp;
          this.store.db
            .prepare(
              'INSERT OR IGNORE INTO chats(chat_id, title, created_at_ms, updated_at_ms) VALUES (?, ?, ?, ?)'
            )
            .run(k.chatId, 'Chat', k.createdAtMs ?? dk.wire.updatedAtMs, k.updatedAtMs ?? dk.wire.updatedAtMs);
          this.store.db
            .prepare(
              `INSERT INTO komp_blocks(komp_block_id, chat_id, level, summary_text, span_start_ms, span_end_ms, needs_refresh, created_at_ms, updated_at_ms, deleted_at_ms)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
               ON CONFLICT(komp_block_id) DO UPDATE SET
                 summary_text = CASE WHEN excluded.deleted_at_ms IS NOT NULL THEN komp_blocks.summary_text ELSE excluded.summary_text END,
                 span_start_ms = excluded.span_start_ms,
                 span_end_ms = excluded.span_end_ms,
                 needs_refresh = excluded.needs_refresh,
                 updated_at_ms = excluded.updated_at_ms,
                 deleted_at_ms = excluded.deleted_at_ms`
            )
            .run(
              k.kompBlockId,
              k.chatId,
              k.level ?? 1,
              k.summaryText ?? "",
              k.spanStartMs ?? 0,
              k.spanEndMs ?? 0,
              k.needsRefresh ? 1 : 0,
              k.createdAtMs ?? dk.wire.updatedAtMs,
              k.updatedAtMs ?? dk.wire.updatedAtMs,
              k.deletedAtMs ?? null
            );
        }

        for (const dbk of decodedBlocks) {
          if (dbk.locked || !dbk.block) {
            if (dbk.locked) lockedSkipped++;
            continue;
          }
          const blk = dbk.block;
          if (typeof blk.deletedAtMs === "number" && blk.deletedAtMs > 0) {
            this.store.db
              .prepare('UPDATE message_blocks SET deleted_at_ms = ?, updated_at_ms = ? WHERE block_id = ?')
              .run(blk.deletedAtMs, blk.updatedAtMs, blk.blockId);
            this.store.db
              .prepare('UPDATE user_messages SET deleted_at_ms = ?, updated_at_ms = ? WHERE block_id = ? AND deleted_at_ms IS NULL')
              .run(blk.deletedAtMs, blk.updatedAtMs, blk.blockId);
            this.store.db
              .prepare('UPDATE ai_messages SET deleted_at_ms = ?, updated_at_ms = ? WHERE block_id = ? AND deleted_at_ms IS NULL')
              .run(blk.deletedAtMs, blk.updatedAtMs, blk.blockId);
            this.store.db
              .prepare('UPDATE status_reports SET deleted_at_ms = ?, updated_at_ms = ? WHERE block_id = ? AND deleted_at_ms IS NULL')
              .run(blk.deletedAtMs, blk.updatedAtMs, blk.blockId);
            appliedBlocks++;
            continue;
          }

          this.store.db
            .prepare(
              'INSERT OR IGNORE INTO chats(chat_id, title, created_at_ms, updated_at_ms) VALUES (?, ?, ?, ?)'
            )
            .run(blk.chatId, 'Chat', blk.blockTimestampMs ?? dbk.wire.updatedAtMs, blk.updatedAtMs ?? dbk.wire.updatedAtMs);

          const safeKompId =
            typeof blk.kompBlockId === 'string' && blk.kompBlockId.trim().length > 0
              ? blk.kompBlockId.trim()
              : null;
          if (safeKompId) {
            const fallbackTs = blk.updatedAtMs ?? blk.blockTimestampMs ?? dbk.wire.updatedAtMs;
            this.store.db
              .prepare(
                `INSERT OR IGNORE INTO komp_blocks(komp_block_id, chat_id, level, summary_text, span_start_ms, span_end_ms, needs_refresh, created_at_ms, updated_at_ms, deleted_at_ms)
                 VALUES (?, ?, 1, '', 0, 0, 1, ?, ?, NULL)`
              )
              .run(safeKompId, blk.chatId, fallbackTs, fallbackTs);
          }

          this.store.db
            .prepare(
              `INSERT INTO message_blocks(block_id, chat_id, komp_block_id, block_timestamp_ms, block_seq, topic_tag, updated_at_ms, deleted_at_ms)
               VALUES (?, ?, ?, ?, ?, ?, ?, NULL)
               ON CONFLICT(block_id) DO UPDATE SET
                 chat_id = excluded.chat_id,
                 komp_block_id = COALESCE(excluded.komp_block_id, message_blocks.komp_block_id),
                 block_timestamp_ms = excluded.block_timestamp_ms,
                 block_seq = excluded.block_seq,
                 topic_tag = excluded.topic_tag,
                 updated_at_ms = excluded.updated_at_ms,
                 deleted_at_ms = NULL`
            )
            .run(
              blk.blockId,
              blk.chatId,
              safeKompId,
              blk.blockTimestampMs ?? dbk.wire.updatedAtMs,
              blk.blockSeq ?? 0,
              blk.topicTag ?? null,
              blk.updatedAtMs ?? dbk.wire.updatedAtMs
            );

          if (blk.userMessage) {
            const u = blk.userMessage;
            if (!u.deletedAtMs) {
              const uTs = u.updatedAtMs ?? blk.updatedAtMs ?? dbk.wire.updatedAtMs;
              this.store.db
                .prepare(
                  'UPDATE user_messages SET deleted_at_ms = ?, updated_at_ms = ? WHERE block_id = ? AND message_id != ? AND deleted_at_ms IS NULL'
                )
                .run(uTs, uTs, blk.blockId, u.id);
            }
            this.store.db
              .prepare(
                `INSERT INTO user_messages(message_id, block_id, author_id, author_label, input_mode, content, attachments_json, meta_json, created_at_ms, updated_at_ms, deleted_at_ms)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                 ON CONFLICT(message_id) DO UPDATE SET
                   block_id = excluded.block_id,
                   content = excluded.content,
                   attachments_json = excluded.attachments_json,
                   meta_json = excluded.meta_json,
                   updated_at_ms = excluded.updated_at_ms,
                   deleted_at_ms = excluded.deleted_at_ms`
              )
              .run(u.id, blk.blockId, u.authorId ?? "", u.authorLabel ?? "", u.inputMode ?? "text", u.content ?? "", u.attachmentsJson ?? "[]", u.metaJson ?? "{}", u.createdAtMs ?? blk.blockTimestampMs ?? dbk.wire.updatedAtMs, u.updatedAtMs ?? blk.updatedAtMs ?? dbk.wire.updatedAtMs, u.deletedAtMs ?? null);
          }

          for (const a of (blk.aiMessages ?? [])) {
            this.store.db
              .prepare(
                `INSERT INTO ai_messages(message_id, block_id, seq_in_block, model_id, provider, content, reasoning, duration_ms, prompt_tokens, completion_tokens, tool_calls_json, attachments_json, meta_json, created_at_ms, updated_at_ms, deleted_at_ms)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                 ON CONFLICT(message_id) DO UPDATE SET
                   block_id = excluded.block_id,
                   seq_in_block = excluded.seq_in_block,
                   model_id = excluded.model_id,
                   provider = excluded.provider,
                   content = excluded.content,
                   reasoning = excluded.reasoning,
                   duration_ms = excluded.duration_ms,
                   attachments_json = excluded.attachments_json,
                   meta_json = excluded.meta_json,
                   updated_at_ms = excluded.updated_at_ms,
                   deleted_at_ms = excluded.deleted_at_ms`
              )
              .run(a.id, blk.blockId, a.seqInBlock ?? 0, a.modelId ?? "", a.provider ?? "", a.content ?? "", a.reasoning ?? null, a.durationMs ?? 0, a.promptTokens ?? 0, a.completionTokens ?? 0, a.toolCallsJson ?? "[]", a.attachmentsJson ?? "[]", a.metaJson ?? "{}", a.createdAtMs ?? blk.blockTimestampMs ?? dbk.wire.updatedAtMs, a.updatedAtMs ?? blk.updatedAtMs ?? dbk.wire.updatedAtMs, a.deletedAtMs ?? null);
          }

          for (const s of (blk.statusReports ?? [])) {
            if (s.reportKind === 'model_switch' && !s.deletedAtMs) {
              this.store.db
                .prepare(
                  `UPDATE status_reports SET deleted_at_ms = ?, updated_at_ms = ?
                    WHERE block_id = ? AND COALESCE(ref_message_id, '') = COALESCE(?, '')
                      AND report_kind = 'model_switch' AND report_id != ? AND deleted_at_ms IS NULL`
                )
                .run(blk.updatedAtMs, blk.updatedAtMs, blk.blockId, s.refMessageId ?? null, s.id);
            }
            this.store.db
              .prepare(
                `INSERT INTO status_reports(report_id, block_id, ref_message_id, seq_in_block, report_kind, placement, content, meta_json, created_at_ms, updated_at_ms, deleted_at_ms)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                 ON CONFLICT(report_id) DO UPDATE SET
                   block_id = excluded.block_id,
                   ref_message_id = excluded.ref_message_id,
                   seq_in_block = excluded.seq_in_block,
                   report_kind = excluded.report_kind,
                   placement = excluded.placement,
                   content = excluded.content,
                   meta_json = excluded.meta_json,
                   updated_at_ms = excluded.updated_at_ms,
                   deleted_at_ms = excluded.deleted_at_ms`
              )
              .run(s.id, blk.blockId, s.refMessageId ?? null, s.seqInBlock ?? 0, s.reportKind ?? "notice", s.placement ?? "after", s.content ?? "", s.metaJson ?? "{}", s.createdAtMs ?? blk.blockTimestampMs ?? dbk.wire.updatedAtMs, s.updatedAtMs ?? blk.updatedAtMs ?? dbk.wire.updatedAtMs, s.deletedAtMs ?? null);
          }
          appliedBlocks++;
        }

        // Echo-Freiheit: Alle Trigger-Einträge aus diesem Remote-Import sofort entfernen!
        this.store.db.prepare('DELETE FROM sync_outbox WHERE local_seq > ?').run(preMaxSeq);

        if (lockedSkipped === 0) {
          cursor = delta.nextSeq;
          this.store.setKv(this.cursorKey(), cursor);
        }
        if (appliedChats > 0 || appliedBlocks > 0) {
          this.store.bumpRevision('remote-block-sync');
        }
        this.store.db.exec('COMMIT');
      } catch (err) {
        this.store.db.exec('ROLLBACK');
        throw err;
      }

      if (!delta.hasMore || lockedSkipped > 0) break;
    }

    return { appliedChats, appliedBlocks, lockedSkipped, nextSeq: cursor };
  }
}
