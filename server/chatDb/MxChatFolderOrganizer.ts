import type { MxChatSqliteStore } from './MxChatSqliteStore';

export interface FolderBlockAssignment {
  targetChatId: string; // echte chat_id, 'TRASH' oder 'NEW:<Titel>'
  blockIds: string[];
}

export interface FolderMoveResult {
  batchId: string;
  movedCount: number;
  affectedChatIds: string[];
  trashChatId?: string;
  createdChatIds: Record<string, string>;
}

export class MxChatFolderOrganizer {
  public constructor(private readonly store: MxChatSqliteStore) {}

  public listFolderOverview(folderName: string): {
    chats: Array<{ chatId: string; title: string; isTrashChat: boolean; blockCount: number }>;
    blockDigests: Array<{
      blockId: string;
      chatId: string;
      blockTimestampMs: number;
      userSnippet: string;
      aiSnippet: string;
    }>;
  } {
    const chats = this.store.db
      .prepare(
        `SELECT c.chat_id, c.title, c.is_trash_chat,
                (SELECT COUNT(*) FROM message_blocks mb WHERE mb.chat_id = c.chat_id AND mb.deleted_at_ms IS NULL) AS block_count
           FROM chats c
          WHERE c.folder_name = ? AND c.deleted_at_ms IS NULL
          ORDER BY c.is_trash_chat ASC, c.pinned DESC, c.updated_at_ms DESC`
      )
      .all(folderName)
      .map((r) => ({
        chatId: String(r.chat_id),
        title: String(r.title),
        isTrashChat: Number(r.is_trash_chat) !== 0,
        blockCount: Number(r.block_count || 0),
      }));

    const blockDigests = this.store.db
      .prepare(
        `SELECT
           mb.block_id,
           mb.chat_id,
           mb.block_timestamp_ms,
           COALESCE((SELECT SUBSTR(um.content, 1, 220) FROM user_messages um WHERE um.block_id = mb.block_id AND um.deleted_at_ms IS NULL LIMIT 1), '') AS user_snippet,
           COALESCE((SELECT SUBSTR(am.content, 1, 220) FROM ai_messages am WHERE am.block_id = mb.block_id AND am.deleted_at_ms IS NULL ORDER BY am.seq_in_block ASC LIMIT 1), '') AS ai_snippet
         FROM message_blocks mb
         JOIN chats c ON c.chat_id = mb.chat_id
        WHERE c.folder_name = ? AND c.deleted_at_ms IS NULL AND mb.deleted_at_ms IS NULL
        ORDER BY mb.block_timestamp_ms ASC, mb.block_seq ASC`
      )
      .all(folderName)
      .map((r) => ({
        blockId: String(r.block_id),
        chatId: String(r.chat_id),
        blockTimestampMs: Number(r.block_timestamp_ms),
        userSnippet: String(r.user_snippet || ''),
        aiSnippet: String(r.ai_snippet || ''),
      }));

    return { chats, blockDigests };
  }

  public ensureFolderTrashChat(folderName: string, now = Date.now()): string {
    const existing = this.store.db
      .prepare(
        'SELECT chat_id FROM chats WHERE folder_name = ? AND is_trash_chat = 1 AND deleted_at_ms IS NULL LIMIT 1'
      )
      .get(folderName);
    if (existing?.chat_id) return String(existing.chat_id);

    const trashId = `chat-trash-${now}-${Math.random().toString(36).slice(2, 7)}`;
    const label = folderName ? `🗑️ Trash (${folderName})` : '🗑️ Trash (Unsortiert)';
    this.store.db
      .prepare(
        `INSERT INTO chats(chat_id, folder_name, title, is_trash_chat, created_at_ms, updated_at_ms)
         VALUES (?, ?, ?, 1, ?, ?)`
      )
      .run(trashId, folderName, label, now, now);
    return trashId;
  }

  public executeAssignments(params: {
    folderName: string;
    operationMode: 'extract_new' | 'dissolve_chat' | 'clean_chat';
    description: string;
    assignments: FolderBlockAssignment[];
    dissolveSourceChatId?: string;
  }): FolderMoveResult {
    const now = Date.now();
    const batchId = `reorg-${now}-${Math.random().toString(36).slice(2, 7)}`;
    const affected = new Set<string>();
    const createdChatIds: Record<string, string> = {};
    let trashChatId: string | undefined;
    let movedCount = 0;

    this.store.db.exec('BEGIN IMMEDIATE');
    try {
      this.store.db
        .prepare(
          `INSERT INTO block_move_batches(batch_id, folder_name, operation_mode, description, created_at_ms)
           VALUES (?, ?, ?, ?, ?)`
        )
        .run(batchId, params.folderName, params.operationMode, params.description, now);

      const readBlockStmt = this.store.db.prepare(
        'SELECT chat_id, komp_block_id FROM message_blocks WHERE block_id = ? AND deleted_at_ms IS NULL'
      );
      const logItemStmt = this.store.db.prepare(
        `INSERT OR REPLACE INTO block_move_items(batch_id, block_id, from_chat_id, to_chat_id, prev_komp_block_id)
         VALUES (?, ?, ?, ?, ?)`
      );
      const moveBlockStmt = this.store.db.prepare(
        `UPDATE message_blocks
            SET chat_id = ?,
                komp_block_id = NULL,
                updated_at_ms = ?
          WHERE block_id = ?`
      );
      const readChatTitleStmt = this.store.db.prepare('SELECT title FROM chats WHERE chat_id = ?');
      const dropSwitchesStmt = this.store.db.prepare(
        `UPDATE status_reports SET deleted_at_ms = ?, updated_at_ms = ? WHERE block_id = ? AND report_kind = 'model_switch' AND deleted_at_ms IS NULL`
      );
      const firstMsgInBlockStmt = this.store.db.prepare(
        `SELECT COALESCE(
           (SELECT message_id FROM user_messages WHERE block_id = ? AND deleted_at_ms IS NULL LIMIT 1),
           (SELECT message_id FROM ai_messages WHERE block_id = ? AND deleted_at_ms IS NULL ORDER BY seq_in_block ASC LIMIT 1)
         ) AS ref_id`
      );
      const insertMovedReportStmt = this.store.db.prepare(
        `INSERT OR REPLACE INTO status_reports(report_id, block_id, ref_message_id, seq_in_block, report_kind, placement, content, meta_json, created_at_ms, updated_at_ms, deleted_at_ms)
         VALUES (?, ?, ?, -10, 'moved_in', 'before', ?, ?, ?, ?, NULL)`
      );
      const markKompStaleStmt = this.store.db.prepare(
        'UPDATE komp_blocks SET needs_refresh = 1, updated_at_ms = ? WHERE komp_block_id = ?'
      );

      for (const group of params.assignments) {
        if (!group.blockIds || group.blockIds.length === 0) continue;
        let resolvedTarget = group.targetChatId;

        if (resolvedTarget === 'TRASH') {
          trashChatId = trashChatId || this.ensureFolderTrashChat(params.folderName, now);
          resolvedTarget = trashChatId;
        } else if (resolvedTarget.startsWith('NEW:')) {
          const newTitle = resolvedTarget.slice(4).trim() || 'Neues Thema';
          if (!createdChatIds[newTitle]) {
            const newId = `chat-${now}-${Math.random().toString(36).slice(2, 7)}`;
            this.store.db
              .prepare(
                `INSERT INTO chats(chat_id, folder_name, title, created_at_ms, updated_at_ms)
                 VALUES (?, ?, ?, ?, ?)`
              )
              .run(newId, params.folderName, newTitle, now, now);
            createdChatIds[newTitle] = newId;
          }
          resolvedTarget = createdChatIds[newTitle];
        }

        for (const blockId of group.blockIds) {
          const cur = readBlockStmt.get(blockId);
          if (!cur) continue;
          const fromChatId = String(cur.chat_id);
          if (fromChatId === resolvedTarget) continue;

          const prevKb = typeof cur.komp_block_id === 'string' ? cur.komp_block_id : null;
          logItemStmt.run(batchId, blockId, fromChatId, resolvedTarget, prevKb);
          moveBlockStmt.run(resolvedTarget, now, blockId);
          dropSwitchesStmt.run(now, now, blockId);
          if (resolvedTarget !== trashChatId) {
            const srcTitle = String(readChatTitleStmt.get(fromChatId)?.title || fromChatId);
            const refId = firstMsgInBlockStmt.get(blockId, blockId)?.ref_id ?? null;
            insertMovedReportStmt.run(
              `mv-${batchId}-${blockId}`,
              blockId,
              refId ? String(refId) : null,
              `📥 Eingefügt aus „${srcTitle}“`,
              JSON.stringify({ batchId, fromChatId, fromChatTitle: srcTitle, movedAtMs: now }),
              now,
              now
            );
          }
          if (prevKb) markKompStaleStmt.run(now, prevKb);

          affected.add(fromChatId);
          affected.add(resolvedTarget);
          movedCount += 1;
        }
      }

      if (params.dissolveSourceChatId) {
        const rem = this.store.db
          .prepare('SELECT COUNT(*) AS c FROM message_blocks WHERE chat_id = ? AND deleted_at_ms IS NULL')
          .get(params.dissolveSourceChatId);
        if (Number(rem?.c ?? 0) === 0) {
          this.store.db
            .prepare('UPDATE chats SET archived_at_ms = ?, updated_at_ms = ? WHERE chat_id = ?')
            .run(now, now, params.dissolveSourceChatId);
          affected.add(params.dissolveSourceChatId);
        }
      }

      const touchChat = this.store.db.prepare('UPDATE chats SET updated_at_ms = ? WHERE chat_id = ?');
      for (const cid of affected) touchChat.run(now, cid);

      this.store.logAudit('organizer', 'block.move_batch', Array.from(affected)[0] || '', batchId, { folder: params.folderName, mode: params.operationMode, movedCount });
      this.store.bumpRevision(Array.from(affected)[0] || '');
      this.store.db.exec('COMMIT');
      return { batchId, movedCount, affectedChatIds: Array.from(affected), trashChatId, createdChatIds };
    } catch (err) {
      this.store.db.exec('ROLLBACK');
      throw err;
    }
  }

  public undoBatch(batchId: string): number {
    const now = Date.now();
    this.store.db.exec('BEGIN IMMEDIATE');
    try {
      const items = this.store.db
        .prepare('SELECT block_id, from_chat_id, to_chat_id, prev_komp_block_id FROM block_move_items WHERE batch_id = ?')
        .all(batchId);
      const restoreStmt = this.store.db.prepare(
        'UPDATE message_blocks SET chat_id = ?, komp_block_id = ?, updated_at_ms = ? WHERE block_id = ?'
      );
      for (const it of items) {
        restoreStmt.run(
          String(it.from_chat_id),
          typeof it.prev_komp_block_id === 'string' ? it.prev_komp_block_id : null,
          now,
          String(it.block_id)
        );
        this.store.db
          .prepare('UPDATE chats SET archived_at_ms = NULL, deleted_at_ms = NULL, updated_at_ms = ? WHERE chat_id = ?')
          .run(now, String(it.from_chat_id));
      }
      this.store.db
        .prepare('UPDATE status_reports SET deleted_at_ms = ?, updated_at_ms = ? WHERE report_id LIKE ? AND deleted_at_ms IS NULL')
        .run(now, now, `mv-${batchId}-%`);
      this.store.db
        .prepare('UPDATE block_move_batches SET undone_at_ms = ? WHERE batch_id = ?')
        .run(now, batchId);
      this.store.logAudit('organizer', 'block.undo_batch', '', batchId, { restored: items.length });
      this.store.bumpRevision(batchId);
      this.store.db.exec('COMMIT');
      return items.length;
    } catch (err) {
      this.store.db.exec('ROLLBACK');
      throw err;
    }
  }
}
