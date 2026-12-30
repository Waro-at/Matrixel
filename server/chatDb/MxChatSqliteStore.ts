import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadMxCoreAddon } from '../sync/MxCoreAddonLoader';
import type {
  ChatBlockWindowQuery,
  ChatBlockWindowResult,
  ChatCatalogEntryDto,
  ChatSearchHitDto,
  IMxChatDbAdapter,
} from '../../src/core/chatDb/IMxChatDbAdapter';
import { MxAiMessage, MxKompBlock, MxMessage, MxUserMessage } from '../../src/core/chatDb/MxMessage';
import { MxStatusReport, type MxStatusPlacement, type MxStatusReportKind } from '../../src/core/chatDb/MxStatusReport';
import { MxMessageBlock } from '../../src/core/chatDb/MxMessageBlock';
import { initializeChatSqliteSchema, resolveCanonicalChatDbPath } from './MxChatSqliteSchema';
import { MxSqliteChatUpserter } from './MxSqliteChatUpserter';
import { MxSqliteMemoryHydrator } from './MxSqliteMemoryHydrator';
import { openNativeSqlite, type SqliteDatabaseLike } from './nodeSqliteTypes';

function resolveNormalizedModelMeta(rawModelId: unknown, meta: Record<string, unknown>): Record<string, unknown> {
  const raw = typeof rawModelId === 'string' ? rawModelId.trim().replace(/::/g, ':') : '';
  const out: Record<string, unknown> = {};
  const curProf = typeof meta.profileId === 'string' ? meta.profileId.trim().replace(/::/g, ':') : '';
  const curOvr = typeof meta.modelOverride === 'string' ? meta.modelOverride.trim().replace(/::/g, ':') : '';
  const candidate = curOvr || raw || curProf;
  if (!candidate) return out;
  const colonIdx = candidate.indexOf(':');
  if (colonIdx > 0) {
    const prov = candidate.slice(0, colonIdx).toLowerCase();
    if (['openrouter', 'openai', 'anthropic', 'mistral'].includes(prov)) return { profileId: 'gemini-cloud', modelOverride: candidate };
    if (prov === 'gemini') return { profileId: 'gemini-cloud', modelOverride: candidate.slice(colonIdx + 1) };
    if (prov === 'ollama') return { profileId: 'local-ollama', modelOverride: candidate.slice(colonIdx + 1) };
  }
  if (!curProf && raw) {
    if (raw.startsWith('gemini-') || raw.startsWith('~google/') || raw.includes('/')) {
      out.profileId = 'gemini-cloud';
      out.modelOverride = raw;
    } else {
      out.profileId = raw;
    }
  }
  return out;
}

export class MxChatSqliteStore implements IMxChatDbAdapter {
  public readonly dbPath: string;
  public readonly db: SqliteDatabaseLike;

  public constructor(customDbPath?: string) {
    this.dbPath = customDbPath || resolveCanonicalChatDbPath();
    if (this.dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(this.dbPath), { recursive: true, mode: 0o700 });
    }
    this.db = openNativeSqlite(this.dbPath);
    initializeChatSqliteSchema(this.db);
    if (this.dbPath !== ':memory:') {
      const sysDir = path.join(os.homedir(), '.local', 'share', 'matrixel', 'system');
      try { loadMxCoreAddon()?.clientMigrate(this.dbPath, sysDir, ''); } catch {}
    }
    if (this.dbPath !== ':memory:' && fs.existsSync(this.dbPath)) {
      try { fs.chmodSync(this.dbPath, 0o600); } catch {}
    }
  }

  public logAudit(actor: string, action: string, chatId: string, targetId = '', detail: unknown = {}): void {
    this.db.prepare('INSERT INTO chat_audit_log(created_at_ms, actor, action, chat_id, target_id, detail_json) VALUES (?, ?, ?, ?, ?, ?)')
      .run(Date.now(), actor, action, chatId, targetId, JSON.stringify(detail ?? {}));
  }

  public bumpRevision(lastChatId: string): number {
    const now = Date.now();
    const cur = this.getKv<{ rev?: number }>('db_revision');
    const nextRev = (cur?.rev ?? 0) + 1;
    this.setKv('db_revision', { rev: nextRev, lastChatId, ts: now });
    return nextRev;
  }

  public getRevision(): { rev: number; lastChatId: string; ts: number } {
    const cur = this.getKv<{ rev?: number; lastChatId?: string; ts?: number }>('db_revision');
    return { rev: cur?.rev ?? 0, lastChatId: cur?.lastChatId ?? '', ts: cur?.ts ?? 0 };
  }

  public getKv<T = unknown>(key: string): T | null {
    const row = this.db.prepare('SELECT value_json FROM vault_kv WHERE key = ?').get(key);
    if (!row || typeof row.value_json !== 'string') return null;
    try { return JSON.parse(row.value_json) as T; } catch { return null; }
  }

  public setKv(key: string, value: unknown): void {
    this.db
      .prepare(
        `INSERT INTO vault_kv(key, value_json, updated_at_ms) VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at_ms = excluded.updated_at_ms`
      )
      .run(key, JSON.stringify(value ?? null), Date.now());
  }

  public listCatalog(): ChatCatalogEntryDto[] {
    const rows = this.db
      .prepare(
        `SELECT
           c.chat_id, c.folder_name, c.title, c.model_id, c.is_trash_chat, c.pinned, c.sort_rank,
           c.last_preview, c.meta_json, c.created_at_ms, c.updated_at_ms, c.archived_at_ms,
           (
             (SELECT COUNT(*) FROM user_messages um
               JOIN message_blocks mb ON mb.block_id = um.block_id
              WHERE mb.chat_id = c.chat_id AND mb.deleted_at_ms IS NULL AND um.deleted_at_ms IS NULL)
             +
             (SELECT COUNT(*) FROM ai_messages am
               JOIN message_blocks mb ON mb.block_id = am.block_id
              WHERE mb.chat_id = c.chat_id AND mb.deleted_at_ms IS NULL AND am.deleted_at_ms IS NULL)
           ) AS msg_count
         FROM chats c
        WHERE c.deleted_at_ms IS NULL AND c.chat_id NOT IN ('__mx_notes_todo_board_v2__', 'matrixel_notes_todo_board_v2')
        ORDER BY c.pinned DESC, c.sort_rank ASC, c.updated_at_ms DESC`
      )
      .all();

    const parsedMetas = rows.map((r) => {
      try {
        return typeof r.meta_json === 'string' ? (JSON.parse(r.meta_json) as Record<string, unknown>) : {};
      } catch {
        return {} as Record<string, unknown>;
      }
    });
    const rawMemMap = new Map<string, unknown>();
    rows.forEach((r, idx) => rawMemMap.set(String(r.chat_id), parsedMetas[idx]?.memory));
    const hydratedMemMap = MxSqliteMemoryHydrator.hydrateCatalogMemoryMap(this.db, rawMemMap);

    return rows.map((r, idx) => {
      const baseMeta = parsedMetas[idx];
      const sqlMem = hydratedMemMap.get(String(r.chat_id));
      const meta = sqlMem ? { ...baseMeta, memory: sqlMem } : baseMeta;
      const folder = String(r.folder_name || '');
      const archived = r.archived_at_ms !== null && r.archived_at_ms !== undefined;
      return {
        ...meta,
        id: String(r.chat_id),
        title: String(r.title || 'Chat'),
        ...resolveNormalizedModelMeta(r.model_id, meta),
        
        ...(folder ? { category: folder, folder } : { category: undefined, folder: undefined }),
        pinned: Number(r.pinned) !== 0,
        archived,
        ...(archived ? { archivedAt: Number(r.archived_at_ms) } : {}),
        isTrashChat: Number(r.is_trash_chat) !== 0,
        createdAt: Number(r.created_at_ms),
        updatedAt: Number(r.updated_at_ms),
        messageCount: Number(r.msg_count || 0),
        lastMessagePreview: String(r.last_preview || ''),
      };
    });
  }

  public loadBlocks(chatId: string): MxMessageBlock[] {
    const blockRows = this.db
      .prepare(
        `SELECT block_id, chat_id, komp_block_id, block_timestamp_ms, block_seq, topic_tag, updated_at_ms
           FROM message_blocks
          WHERE chat_id = ? AND deleted_at_ms IS NULL
          ORDER BY block_timestamp_ms ASC, block_seq ASC`
      )
      .all(chatId);
    return this.hydrateBlockRows(blockRows);
  }

  public loadBlockWindow(chatId: string, query: ChatBlockWindowQuery): ChatBlockWindowResult {
    const totals = this.db
      .prepare(
        `SELECT
           (SELECT COUNT(*) FROM message_blocks WHERE chat_id = ? AND deleted_at_ms IS NULL) AS blk_cnt,
           (
             (SELECT COUNT(*) FROM user_messages um JOIN message_blocks mb ON mb.block_id = um.block_id WHERE mb.chat_id = ? AND mb.deleted_at_ms IS NULL AND um.deleted_at_ms IS NULL) +
             (SELECT COUNT(*) FROM ai_messages am JOIN message_blocks mb ON mb.block_id = am.block_id WHERE mb.chat_id = ? AND mb.deleted_at_ms IS NULL AND am.deleted_at_ms IS NULL)
           ) AS msg_cnt`
      )
      .get(chatId, chatId, chatId);

    const totalBlocks = Number(totals?.blk_cnt || 0);
    const totalMessages = Number(totals?.msg_cnt || 0);
    if (totalBlocks === 0) {
      return { blocks: [], messages: [], totalBlocks: 0, totalMessages: 0, hasOlderBlocks: false, startMessageNumber: 1, oldestCursor: null };
    }

    let blockRows: Array<Record<string, unknown>>;
    if (query.kompBlockId) {
      blockRows = this.db
        .prepare(
          `SELECT block_id, chat_id, komp_block_id, block_timestamp_ms, block_seq, topic_tag, updated_at_ms
             FROM message_blocks
            WHERE chat_id = ? AND komp_block_id = ? AND deleted_at_ms IS NULL
            ORDER BY block_timestamp_ms ASC, block_seq ASC`
        )
        .all(chatId, query.kompBlockId);
    } else if (query.beforeTimestampMs !== undefined) {
      const limit = Math.max(1, Math.min(500, query.limitBlocks ?? 60));
      const beforeSeq = query.beforeSeq ?? Number.MAX_SAFE_INTEGER;
      blockRows = this.db
        .prepare(
          `SELECT * FROM (
             SELECT block_id, chat_id, komp_block_id, block_timestamp_ms, block_seq, topic_tag, updated_at_ms
               FROM message_blocks
              WHERE chat_id = ? AND deleted_at_ms IS NULL
                AND (block_timestamp_ms < ? OR (block_timestamp_ms = ? AND block_seq < ?))
              ORDER BY block_timestamp_ms DESC, block_seq DESC
              LIMIT ?
           ) ORDER BY block_timestamp_ms ASC, block_seq ASC`
        )
        .all(chatId, query.beforeTimestampMs, query.beforeTimestampMs, beforeSeq, limit);
    } else if (query.tailBlocks && query.tailBlocks > 0) {
      const limit = Math.max(1, Math.min(1000, query.tailBlocks));
      blockRows = this.db
        .prepare(
          `SELECT * FROM (
             SELECT block_id, chat_id, komp_block_id, block_timestamp_ms, block_seq, topic_tag, updated_at_ms
               FROM message_blocks
              WHERE chat_id = ? AND deleted_at_ms IS NULL
              ORDER BY block_timestamp_ms DESC, block_seq DESC
              LIMIT ?
           ) ORDER BY block_timestamp_ms ASC, block_seq ASC`
        )
        .all(chatId, limit);
    } else {
      blockRows = this.db
        .prepare(
          `SELECT block_id, chat_id, komp_block_id, block_timestamp_ms, block_seq, topic_tag, updated_at_ms
             FROM message_blocks
            WHERE chat_id = ? AND deleted_at_ms IS NULL
            ORDER BY block_timestamp_ms ASC, block_seq ASC`
        )
        .all(chatId);
    }

    const blocks = this.hydrateBlockRows(blockRows);
    let olderMsgCount = 0;
    let hasOlderBlocks = false;
    if (blocks.length > 0) {
      const first = blocks[0];
      const older = this.db
        .prepare(
          `SELECT
             (SELECT COUNT(*) FROM message_blocks WHERE chat_id = ? AND deleted_at_ms IS NULL AND (block_timestamp_ms < ? OR (block_timestamp_ms = ? AND block_seq < ?))) AS older_blks,
             (
               (SELECT COUNT(*) FROM user_messages um JOIN message_blocks mb ON mb.block_id = um.block_id WHERE mb.chat_id = ? AND mb.deleted_at_ms IS NULL AND um.deleted_at_ms IS NULL AND (mb.block_timestamp_ms < ? OR (mb.block_timestamp_ms = ? AND mb.block_seq < ?))) +
               (SELECT COUNT(*) FROM ai_messages am JOIN message_blocks mb ON mb.block_id = am.block_id WHERE mb.chat_id = ? AND mb.deleted_at_ms IS NULL AND am.deleted_at_ms IS NULL AND (mb.block_timestamp_ms < ? OR (mb.block_timestamp_ms = ? AND mb.block_seq < ?)))
             ) AS older_msgs`
        )
        .get(
          chatId, first.blockTimestampMs, first.blockTimestampMs, first.blockSeq,
          chatId, first.blockTimestampMs, first.blockTimestampMs, first.blockSeq,
          chatId, first.blockTimestampMs, first.blockTimestampMs, first.blockSeq
        );
      hasOlderBlocks = Number(older?.older_blks || 0) > 0;
      olderMsgCount = Number(older?.older_msgs || 0);
    }

    const flat = MxMessageBlock.flattenToChatMessages(blocks);
    const numbered = flat.map((m, i) => ({ ...m, msgIndex: olderMsgCount + i + 1 }));
    const oldestCursor = blocks.length > 0
      ? { blockTimestampMs: blocks[0].blockTimestampMs, blockSeq: blocks[0].blockSeq }
      : null;

    return {
      blocks,
      messages: numbered,
      totalBlocks,
      totalMessages,
      hasOlderBlocks,
      startMessageNumber: olderMsgCount + 1,
      oldestCursor,
    };
  }

  public loadConversation(chatId: string, windowQuery?: ChatBlockWindowQuery): Record<string, unknown> | null {
    const chatRow = this.db
      .prepare('SELECT * FROM chats WHERE chat_id = ? AND deleted_at_ms IS NULL')
      .get(chatId);
    if (!chatRow) return null;

    const rawMeta = MxMessage.safeParseJsonRecord(typeof chatRow.meta_json === 'string' ? chatRow.meta_json : null);
    const hydratedMemory = MxSqliteMemoryHydrator.hydrateConversationMemory(this.db, chatId, rawMeta.memory);
    const meta = hydratedMemory ? { ...rawMeta, memory: hydratedMemory } : rawMeta;
    const folder = String(chatRow.folder_name || '');
    const archived = chatRow.archived_at_ms !== null && chatRow.archived_at_ms !== undefined;
    const win = this.loadBlockWindow(chatId, windowQuery ?? {});

    return {
      ...meta,
      id: String(chatRow.chat_id),
      title: String(chatRow.title || 'Chat'),
      ...resolveNormalizedModelMeta(chatRow.model_id, meta),
      
      ...(folder ? { category: folder, folder } : {}),
      pinned: Number(chatRow.pinned) !== 0,
      archived,
      ...(archived ? { archivedAt: Number(chatRow.archived_at_ms) } : {}),
      createdAt: Number(chatRow.created_at_ms),
      updatedAt: Number(chatRow.updated_at_ms),
      messageCount: win.totalMessages,
      hasOlderBlocks: win.hasOlderBlocks,
      oldestCursor: win.oldestCursor,
      messages: win.messages,
    };
  }

  public upsertConversation(rawConv: Record<string, unknown>): Record<string, unknown> {
    const chatId = String(rawConv.id || '').trim();
    const existing = this.loadBlocks(chatId);
    MxSqliteChatUpserter.upsert(this.db, rawConv, existing, (cid) => this.bumpRevision(cid));
    return this.loadConversation(chatId)!;
  }

  public patchCatalogMeta(patches: Array<Record<string, unknown>>, catalogOrder?: string[]): void {
    const now = Date.now();
    this.db.exec('BEGIN IMMEDIATE');
    try {
      for (const patch of patches) {
        const cid = String(patch.id || '').trim();
        if (!cid) continue;
        const row = this.db.prepare('SELECT * FROM chats WHERE chat_id = ?').get(cid);
        if (!row) continue;
        const folder =
          patch.category !== undefined ? String(patch.category || '').trim()
          : patch.folder !== undefined ? String(patch.folder || '').trim()
          : String(row.folder_name || '');
        if (folder) {
          this.db.prepare('INSERT OR IGNORE INTO chat_folders(name, created_at) VALUES (?, ?)').run(folder, now);
        }
        const title = typeof patch.title === 'string' && patch.title.trim() ? patch.title : String(row.title);
        const pinned = patch.pinned !== undefined ? (patch.pinned ? 1 : 0) : Number(row.pinned);
        const archivedAt =
          patch.archived !== undefined
            ? (patch.archived ? Number(patch.archivedAt || now) : null)
            : (row.archived_at_ms as number | null);
        const prevMeta = MxMessage.safeParseJsonRecord(typeof row.meta_json === 'string' ? row.meta_json : null);
        const { id: _i, title: _t, category: _c, folder: _f, pinned: _p, archived: _a, messages: _m, updatedAt: patchUpdatedAt, ...rest } = patch;
        const nextMetaJson = JSON.stringify({ ...prevMeta, ...rest });
        const prevFolder = String(row.folder_name || '');
        const prevTitle = String(row.title || '');
        const prevPinned = Number(row.pinned || 0);
        const prevArchived = row.archived_at_ms === null || row.archived_at_ms === undefined ? null : Number(row.archived_at_ms);
        const prevMetaJson = typeof row.meta_json === 'string' ? row.meta_json : '{}';
        const hasRealChange =
          folder !== prevFolder ||
          title !== prevTitle ||
          pinned !== prevPinned ||
          archivedAt !== prevArchived ||
          nextMetaJson !== prevMetaJson;
        if (hasRealChange) {
          const preservedTs =
            typeof patchUpdatedAt === 'number' && Number.isFinite(patchUpdatedAt) && patchUpdatedAt > 0
              ? Math.trunc(patchUpdatedAt)
              : Number(row.updated_at_ms || now);
          this.db
            .prepare(
              'UPDATE chats SET folder_name = ?, title = ?, pinned = ?, archived_at_ms = ?, meta_json = ?, updated_at_ms = ? WHERE chat_id = ?'
            )
            .run(folder, title, pinned, archivedAt, nextMetaJson, preservedTs, cid);
        }
      }
      if (Array.isArray(catalogOrder) && catalogOrder.length > 0) {
        const setRank = this.db.prepare('UPDATE chats SET sort_rank = ? WHERE chat_id = ?');
        catalogOrder.forEach((cid, idx) => setRank.run(idx, cid));
      }
      this.bumpRevision('meta');
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  public createOrSuperCompressKompBlock(params: {
    kompBlockId: string;
    chatId: string;
    summaryText: string;
    blockIds?: string[];
    childKompBlockIds?: string[];
  }): MxKompBlock {
    const now = Date.now();
    this.db.exec('BEGIN IMMEDIATE');
    try {
      let level = 1;
      let spanStart = now;
      let spanEnd = now;
      if (params.blockIds && params.blockIds.length > 0) {
        const ph = params.blockIds.map(() => '?').join(',');
        const sp = this.db
          .prepare(`SELECT MIN(block_timestamp_ms) AS s, MAX(block_timestamp_ms) AS e FROM message_blocks WHERE block_id IN (${ph})`)
          .get(...params.blockIds);
        if (sp?.s) spanStart = Number(sp.s);
        if (sp?.e) spanEnd = Number(sp.e);
      }
      if (params.childKompBlockIds && params.childKompBlockIds.length > 0) {
        const ph = params.childKompBlockIds.map(() => '?').join(',');
        const row = this.db
          .prepare(`SELECT COALESCE(MAX(level), 1) AS m, MIN(span_start_ms) AS s, MAX(span_end_ms) AS e FROM komp_blocks WHERE komp_block_id IN (${ph})`)
          .get(...params.childKompBlockIds);
        level = Number(row?.m ?? 1) + 1;
        if (row?.s) spanStart = Math.min(spanStart, Number(row.s));
        if (row?.e) spanEnd = Math.max(spanEnd, Number(row.e));
      }
      this.db
        .prepare(
          `INSERT INTO komp_blocks(komp_block_id, chat_id, level, summary_text, span_start_ms, span_end_ms, created_at_ms, updated_at_ms, deleted_at_ms)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL)
           ON CONFLICT(komp_block_id) DO UPDATE SET
             summary_text = excluded.summary_text,
             span_start_ms = excluded.span_start_ms,
             span_end_ms = excluded.span_end_ms,
             updated_at_ms = excluded.updated_at_ms,
             deleted_at_ms = NULL`
        )
        .run(params.kompBlockId, params.chatId, level, params.summaryText, spanStart, spanEnd, now, now);

      for (const bId of params.blockIds ?? []) {
        this.db.prepare('UPDATE message_blocks SET komp_block_id = ?, updated_at_ms = ? WHERE block_id = ? AND chat_id = ?').run(params.kompBlockId, now, bId, params.chatId);
      }
      for (const oldKb of params.childKompBlockIds ?? []) {
        this.db.prepare('UPDATE message_blocks SET komp_block_id = ?, updated_at_ms = ? WHERE komp_block_id = ? AND chat_id = ?').run(params.kompBlockId, now, oldKb, params.chatId);
        this.db.prepare('UPDATE komp_blocks SET deleted_at_ms = ?, updated_at_ms = ? WHERE komp_block_id = ?').run(now, now, oldKb);
      }
      this.logAudit('memory', params.childKompBlockIds?.length ? 'komp.merge' : 'komp.create', params.chatId, params.kompBlockId, {
        level,
        spanStart,
        spanEnd,
        blockCount: params.blockIds?.length ?? 0,
        mergedKompIds: params.childKompBlockIds ?? [],
      });
      this.bumpRevision(params.chatId);
      this.db.exec('COMMIT');
      return new MxKompBlock({
        kompBlockId: params.kompBlockId,
        chatId: params.chatId,
        level,
        summaryText: params.summaryText,
        spanStartMs: spanStart,
        spanEndMs: spanEnd,
        createdAtMs: now,
      });
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  public deleteChat(chatId: string): void {
    const now = Date.now();
    this.db.prepare('UPDATE chats SET deleted_at_ms = ?, updated_at_ms = ? WHERE chat_id = ?').run(now, now, chatId);
    this.bumpRevision(chatId);
  }

  public searchAllChats(query: string): { matchingIds: string[]; hitsByChat: Record<string, ChatSearchHitDto[]> } {
    const q = query.trim().toLowerCase();
    if (!q) return { matchingIds: [], hitsByChat: {} };
    const likePat = `%${q}%`;
    const matchingSet = new Set<string>();
    const hitsByChat: Record<string, ChatSearchHitDto[]> = {};

    for (const r of this.db.prepare('SELECT chat_id FROM chats WHERE deleted_at_ms IS NULL AND LOWER(title) LIKE ?').all(likePat)) {
      matchingSet.add(String(r.chat_id));
    }

    const msgRows = this.db
      .prepare(
        `SELECT mb.chat_id, mb.block_timestamp_ms, mb.block_seq, 'user' AS role, um.message_id, um.content, 0 AS sub_seq
           FROM user_messages um JOIN message_blocks mb ON mb.block_id = um.block_id JOIN chats c ON c.chat_id = mb.chat_id
          WHERE c.deleted_at_ms IS NULL AND c.chat_id NOT IN ('__mx_notes_todo_board_v2__', 'matrixel_notes_todo_board_v2') AND mb.deleted_at_ms IS NULL AND um.deleted_at_ms IS NULL AND LOWER(um.content) LIKE ?
         UNION ALL
         SELECT mb.chat_id, mb.block_timestamp_ms, mb.block_seq, 'assistant' AS role, am.message_id, am.content, (am.seq_in_block + 1) AS sub_seq
           FROM ai_messages am JOIN message_blocks mb ON mb.block_id = am.block_id JOIN chats c ON c.chat_id = mb.chat_id
          WHERE c.deleted_at_ms IS NULL AND c.chat_id NOT IN ('__mx_notes_todo_board_v2__', 'matrixel_notes_todo_board_v2') AND mb.deleted_at_ms IS NULL AND am.deleted_at_ms IS NULL AND LOWER(am.content) LIKE ?
          ORDER BY block_timestamp_ms ASC, block_seq ASC, sub_seq ASC`
      )
      .all(likePat, likePat);

    for (const r of msgRows) {
      const cid = String(r.chat_id);
      matchingSet.add(cid);
      const list = hitsByChat[cid] ?? [];
      if (list.length >= 10) continue;
      const text = String(r.content || '');
      const pos = text.toLowerCase().indexOf(q);
      const s = Math.max(0, pos - 24);
      const e = Math.min(text.length, pos + q.length + 48);
      const slice = text.slice(s, e).replace(/\s+/g, ' ').trim();
      list.push({
        msgId: String(r.message_id),
        msgIndex: list.length,
        role: r.role === 'user' ? 'user' : 'assistant',
        snippet: (s > 0 ? '…' : '') + slice + (e < text.length ? '…' : ''),
      });
      hitsByChat[cid] = list;
    }

    return { matchingIds: Array.from(matchingSet), hitsByChat };
  }

  private hydrateBlockRows(blockRows: Array<Record<string, unknown>>): MxMessageBlock[] {
    if (blockRows.length === 0) return [];
    const blockIds = blockRows.map((r) => String(r.block_id));
    const ph = blockIds.map(() => '?').join(',');

    let userRows: Array<Record<string, unknown>> = [];
    try {
      userRows = this.db
        .prepare(`SELECT * FROM user_messages WHERE block_id IN (${ph}) AND deleted_at_ms IS NULL`)
        .all(...blockIds) as Array<Record<string, unknown>>;
    } catch {
      const single = this.db.prepare(`SELECT * FROM user_messages WHERE block_id = ? AND deleted_at_ms IS NULL`);
      for (const bId of blockIds) {
        try { userRows.push(...(single.all(bId) as Array<Record<string, unknown>>)); } catch { /* skip corrupt B-Tree row */ }
      }
    }
    const aiRows = this.db
      .prepare(`SELECT * FROM ai_messages WHERE block_id IN (${ph}) AND deleted_at_ms IS NULL ORDER BY seq_in_block ASC, created_at_ms ASC`)
      .all(...blockIds);
    const statusRows = this.db
      .prepare(`SELECT * FROM status_reports WHERE block_id IN (${ph}) AND deleted_at_ms IS NULL ORDER BY seq_in_block ASC, created_at_ms ASC`)
      .all(...blockIds);

    const userByBlock = new Map<string, MxUserMessage>();
    for (const u of userRows) {
      const bId = String(u.block_id);
      userByBlock.set(bId, new MxUserMessage({
        id: String(u.message_id), blockId: bId,
        authorId: String(u.author_id || ''), authorLabel: String(u.author_label || ''),
        inputMode: (u.input_mode as 'text' | 'voice' | 'terminal') || 'text',
        content: String(u.content || ''),
        attachmentsJson: typeof u.attachments_json === 'string' ? u.attachments_json : null,
        metaJson: typeof u.meta_json === 'string' ? u.meta_json : null,
        createdAtMs: Number(u.created_at_ms), updatedAtMs: Number(u.updated_at_ms),
      }));
    }

    const aiByBlock = new Map<string, MxAiMessage[]>();
    for (const a of aiRows) {
      const bId = String(a.block_id);
      const list = aiByBlock.get(bId) ?? [];
      list.push(new MxAiMessage({
        id: String(a.message_id), blockId: bId, seqInBlock: Number(a.seq_in_block || 0),
        modelId: String(a.model_id || ''), provider: String(a.provider || ''),
        content: String(a.content || ''),
        reasoning: typeof a.reasoning === 'string' ? a.reasoning : null,
        durationMs: Number(a.duration_ms || 0),
        promptTokens: Number(a.prompt_tokens || 0), completionTokens: Number(a.completion_tokens || 0),
        toolCallsJson: typeof a.tool_calls_json === 'string' ? a.tool_calls_json : null,
        attachmentsJson: typeof a.attachments_json === 'string' ? a.attachments_json : null,
        metaJson: typeof a.meta_json === 'string' ? a.meta_json : null,
        createdAtMs: Number(a.created_at_ms), updatedAtMs: Number(a.updated_at_ms),
      }));
      aiByBlock.set(bId, list);
    }

    const statusByBlock = new Map<string, MxStatusReport[]>();
    for (const sr of statusRows) {
      const bId = String(sr.block_id);
      const list = statusByBlock.get(bId) ?? [];
      list.push(new MxStatusReport({
        id: String(sr.report_id),
        blockId: bId,
        refMessageId: typeof sr.ref_message_id === 'string' ? sr.ref_message_id : null,
        seqInBlock: Number(sr.seq_in_block || 0),
        reportKind: (sr.report_kind as MxStatusReportKind) || 'notice',
        placement: (sr.placement as MxStatusPlacement) || 'after',
        content: String(sr.content || ''),
        metaJson: typeof sr.meta_json === 'string' ? sr.meta_json : null,
        createdAtMs: Number(sr.created_at_ms),
        updatedAtMs: Number(sr.updated_at_ms),
      }));
      statusByBlock.set(bId, list);
    }

    return blockRows.map((r) => {
      const bId = String(r.block_id);
      return new MxMessageBlock({
        blockId: bId, chatId: String(r.chat_id),
        kompBlockId: typeof r.komp_block_id === 'string' ? r.komp_block_id : null,
                blockTimestampMs: Number(r.block_timestamp_ms), blockSeq: Number(r.block_seq),
        topicTag: typeof r.topic_tag === 'string' ? r.topic_tag : null,
        userMessage: userByBlock.get(bId) ?? null,
        aiMessages: aiByBlock.get(bId) ?? [],
        statusReports: statusByBlock.get(bId) ?? [],
        updatedAtMs: Number(r.updated_at_ms),
      });
    });
  }
}
