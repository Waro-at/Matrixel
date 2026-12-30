import type { ChatMessage } from '../../src/types/chat';
import { MxMessage } from '../../src/core/chatDb/MxMessage';
import { MxMessageBlock } from '../../src/core/chatDb/MxMessageBlock';
import type { SqliteDatabaseLike } from './nodeSqliteTypes';

export class MxSqliteChatUpserter {
  public static upsert(
    db: SqliteDatabaseLike,
    rawConv: Record<string, unknown>,
    existingBlocks: MxMessageBlock[],
    onBumpRevision: (chatId: string) => void
  ): string {
    const chatId = String(rawConv.id || '').trim();
    if (!chatId) throw new Error('chat_id fehlt');

    const now = Date.now();
    const hasMessagesArray = Array.isArray(rawConv.messages);
    const incomingMsgs = hasMessagesArray ? (rawConv.messages as ChatMessage[]) : [];
    const explicitDeletedIds = Array.isArray(rawConv.deletedMessageIds)
      ? (rawConv.deletedMessageIds as string[])
      : [];
    const allowTruncation = Boolean(rawConv._allowMessageTruncation);

    db.exec('BEGIN IMMEDIATE');
    try {
      if (explicitDeletedIds.length > 0) {
        const delU = db.prepare(
          'UPDATE user_messages SET deleted_at_ms = ?, updated_at_ms = ? WHERE message_id = ? AND deleted_at_ms IS NULL'
        );
        const delA = db.prepare(
          'UPDATE ai_messages SET deleted_at_ms = ?, updated_at_ms = ? WHERE message_id = ? AND deleted_at_ms IS NULL'
        );
        const delS = db.prepare(
          'UPDATE status_reports SET deleted_at_ms = ?, updated_at_ms = ? WHERE report_id = ? AND deleted_at_ms IS NULL'
        );
        for (const mid of explicitDeletedIds) {
          delU.run(now, now, mid);
          delA.run(now, now, mid);
          delS.run(now, now, mid);
        }
      }

      const deletedInDb = new Set<string>();
      for (const r of db
        .prepare(
          `SELECT um.message_id AS id FROM user_messages um JOIN message_blocks mb ON mb.block_id = um.block_id WHERE mb.chat_id = ? AND um.deleted_at_ms IS NOT NULL
           UNION ALL
           SELECT am.message_id AS id FROM ai_messages am JOIN message_blocks mb ON mb.block_id = am.block_id WHERE mb.chat_id = ? AND am.deleted_at_ms IS NOT NULL
           UNION ALL
           SELECT sr.report_id AS id FROM status_reports sr JOIN message_blocks mb ON mb.block_id = sr.block_id WHERE mb.chat_id = ? AND sr.deleted_at_ms IS NOT NULL`
        )
        .all(chatId, chatId, chatId)) {
        deletedInDb.add(String(r.id));
      }

      const existingBlockMeta = new Map<string, { seq: number; kompBlockId: string | null }>();
      for (const eb of existingBlocks) {
        existingBlockMeta.set(eb.blockId, { seq: eb.blockSeq, kompBlockId: eb.kompBlockId });
      }

      const existingFlat = MxMessageBlock.flattenToChatMessages(existingBlocks);
      const mergedById = new Map<string, ChatMessage>();

      if (!allowTruncation || !hasMessagesArray || (incomingMsgs.length === 0 && !rawConv._allowEmptyMessages)) {
        for (const em of existingFlat) {
          if (!deletedInDb.has(em.id)) mergedById.set(em.id, em);
        }
      } else {
        const keepIds = new Set(incomingMsgs.map((m) => m.id));
        const explicitDelSet = new Set(explicitDeletedIds);
        const maxIncomingTs = incomingMsgs.reduce((mx, m) => Math.max(mx, Number(m?.createdAt || 0)), 0);
        for (const em of existingFlat) {
          if (!keepIds.has(em.id)) {
            const emTs = Number(em.createdAt || 0);
            // Schutz gegen Überschreiben neuerer Parallel-Nachrichten (z. B. aus C++ oder Heim-Sync):
            if (!explicitDelSet.has(em.id) && maxIncomingTs > 0 && emTs > maxIncomingTs + 1000) {
              if (!deletedInDb.has(em.id)) mergedById.set(em.id, em);
              continue;
            }
            db.prepare('UPDATE user_messages SET deleted_at_ms = ?, updated_at_ms = ? WHERE message_id = ?').run(now, now, em.id);
            db.prepare('UPDATE ai_messages SET deleted_at_ms = ?, updated_at_ms = ? WHERE message_id = ?').run(now, now, em.id);
            db.prepare('UPDATE status_reports SET deleted_at_ms = ?, updated_at_ms = ? WHERE report_id = ?').run(now, now, em.id);
          }
        }
      }

      for (const im of incomingMsgs) {
        if (!im || !im.id || deletedInDb.has(im.id)) continue;
        const prev = mergedById.get(im.id);
        mergedById.set(im.id, prev ? { ...prev, ...im } : im);
      }

      const isSplit = Boolean(rawConv._dropModelSwitches || rawConv.splitFromChatId);
      const grouped = MxMessageBlock.groupFromFlatMessages(chatId, Array.from(mergedById.values()), undefined, { dropModelSwitches: isSplit });

      const existingChat = db
        .prepare('SELECT folder_name, model_id, next_block_seq, created_at_ms, updated_at_ms, last_preview, meta_json FROM chats WHERE chat_id = ?')
        .get(chatId);
      let nextSeq = Math.max(1, Number(existingChat?.next_block_seq ?? 1));

      const rawFolder =
        rawConv.category !== undefined
          ? String(rawConv.category || '').trim()
          : rawConv.folder !== undefined
          ? String(rawConv.folder || '').trim()
          : String(existingChat?.folder_name || '');

      if (rawFolder) {
        db.prepare('INSERT OR IGNORE INTO chat_folders(name, created_at) VALUES (?, ?)').run(rawFolder, now);
      }

      let lastPreview = String(existingChat?.last_preview || '');
      for (let i = grouped.length - 1; i >= 0; i--) {
        const b = grouped[i];
        const lastAi = b.aiMessages[b.aiMessages.length - 1];
        const candidate = (lastAi?.content || b.userMessage?.content || '').trim();
        if (candidate) {
          lastPreview = candidate.slice(0, 140);
          break;
        }
      }

      const {
        id: _id,
        messages: _m,
        _allowMessageTruncation: _t,
        _allowEmptyMessages: _e,
        _messagesLoaded: _l,
        deletedMessageIds: _d,
        title,
        folder: _f,
        category: _c,
        pinned,
        archived,
        createdAt,
        updatedAt,
        messageCount: _mc,
        lastMessagePreview: _lp,
        ...restMeta
      } = rawConv;

      const prevMeta = MxMessage.safeParseJsonRecord(
        typeof existingChat?.meta_json === 'string' ? existingChat.meta_json : null
      );
      const mergedMeta = MxSqliteChatUpserter.mergeMetaPreservingMemory(prevMeta, restMeta);

      let maxMsgTs = 0;
      let minMsgTs = 0;
      for (const b of grouped) {
        const bts = Number(b.blockTimestampMs || 0);
        if (bts > 0) {
          if (bts > maxMsgTs) maxMsgTs = bts;
          if (minMsgTs === 0 || bts < minMsgTs) minMsgTs = bts;
        }
      }
      const createdMs = Number(createdAt || existingChat?.created_at_ms || minMsgTs || now);
      const updatedMs = Number(updatedAt || maxMsgTs || existingChat?.updated_at_ms || createdMs || now);
      const modelId = String(rawConv.modelOverride || rawConv.profileId || existingChat?.model_id || '');

      db.prepare(
        `INSERT INTO chats(chat_id, folder_name, title, model_id, pinned, next_block_seq, last_preview, meta_json, created_at_ms, updated_at_ms, archived_at_ms, deleted_at_ms)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)
         ON CONFLICT(chat_id) DO UPDATE SET
           folder_name = excluded.folder_name,
           title = excluded.title,
           model_id = CASE WHEN excluded.model_id != '' THEN excluded.model_id ELSE chats.model_id END,
           pinned = excluded.pinned,
           last_preview = excluded.last_preview,
           meta_json = excluded.meta_json,
           updated_at_ms = excluded.updated_at_ms,
           archived_at_ms = excluded.archived_at_ms,
           deleted_at_ms = NULL`
      ).run(
        chatId,
        rawFolder,
        typeof title === 'string' && title.trim() ? title : 'Chat',
        modelId,
        pinned ? 1 : 0,
        nextSeq,
        lastPreview,
        JSON.stringify(mergedMeta),
        createdMs,
        updatedMs,
        archived ? Number(rawConv.archivedAt || now) : null
      );

      const upsertBlock = db.prepare(
        `INSERT INTO message_blocks(block_id, chat_id, komp_block_id, block_timestamp_ms, block_seq, updated_at_ms, deleted_at_ms)
         VALUES (?, ?, ?, ?, ?, ?, NULL)
         ON CONFLICT(block_id) DO UPDATE SET
           chat_id = excluded.chat_id,
           block_timestamp_ms = excluded.block_timestamp_ms,
           updated_at_ms = excluded.updated_at_ms,
           deleted_at_ms = NULL`
      );
      const upsertUser = db.prepare(
        `INSERT INTO user_messages(message_id, block_id, author_id, author_label, input_mode, content, attachments_json, meta_json, created_at_ms, updated_at_ms, deleted_at_ms)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)
         ON CONFLICT(message_id) DO UPDATE SET
           block_id = excluded.block_id,
           content = excluded.content,
           attachments_json = COALESCE(excluded.attachments_json, user_messages.attachments_json),
           meta_json = COALESCE(excluded.meta_json, user_messages.meta_json),
           updated_at_ms = excluded.updated_at_ms`
      );
      const upsertAi = db.prepare(
        `INSERT INTO ai_messages(message_id, block_id, seq_in_block, model_id, provider, content, reasoning, duration_ms, attachments_json, meta_json, created_at_ms, updated_at_ms, deleted_at_ms)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)
         ON CONFLICT(message_id) DO UPDATE SET
           block_id = excluded.block_id,
           seq_in_block = excluded.seq_in_block,
           model_id = CASE WHEN excluded.model_id != '' THEN excluded.model_id ELSE ai_messages.model_id END,
           provider = CASE WHEN excluded.provider != '' THEN excluded.provider ELSE ai_messages.provider END,
           content = excluded.content,
           reasoning = COALESCE(excluded.reasoning, ai_messages.reasoning),
           duration_ms = MAX(ai_messages.duration_ms, excluded.duration_ms),
           attachments_json = COALESCE(excluded.attachments_json, ai_messages.attachments_json),
           meta_json = COALESCE(excluded.meta_json, ai_messages.meta_json),
           updated_at_ms = excluded.updated_at_ms`
      );

      const upsertStatus = db.prepare(
        `INSERT INTO status_reports(report_id, block_id, ref_message_id, seq_in_block, report_kind, placement, content, meta_json, created_at_ms, updated_at_ms, deleted_at_ms)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)
         ON CONFLICT(report_id) DO UPDATE SET
           block_id = excluded.block_id,
           ref_message_id = excluded.ref_message_id,
           seq_in_block = excluded.seq_in_block,
           report_kind = excluded.report_kind,
           placement = excluded.placement,
           content = excluded.content,
           meta_json = COALESCE(excluded.meta_json, status_reports.meta_json),
           updated_at_ms = excluded.updated_at_ms,
           deleted_at_ms = NULL`
      );
      const clearOldSwitchOnRef = db.prepare(
        `UPDATE status_reports
            SET deleted_at_ms = ?, updated_at_ms = ?
          WHERE block_id = ? AND COALESCE(ref_message_id, '') = COALESCE(?, '')
            AND report_kind = 'model_switch' AND report_id != ? AND deleted_at_ms IS NULL`
      );

      const activeBlockIds = new Set(grouped.map((g) => g.blockId));
      const pendingBlkId = `blk-pending-switch-${chatId}`;
      if (!activeBlockIds.has(pendingBlkId)) {
        db.prepare('UPDATE status_reports SET deleted_at_ms = ?, updated_at_ms = ? WHERE block_id = ? AND deleted_at_ms IS NULL').run(now, now, pendingBlkId);
        db.prepare('UPDATE message_blocks SET deleted_at_ms = ?, updated_at_ms = ? WHERE block_id = ? AND deleted_at_ms IS NULL').run(now, now, pendingBlkId);
      }
      const survivingSwitchIds = new Set<string>();
      for (const blk of grouped) {
        for (const sr of blk.statusReports) {
          if (sr.reportKind === 'model_switch') survivingSwitchIds.add(sr.id);
        }
      }
      for (const r of db.prepare(`SELECT sr.report_id FROM status_reports sr JOIN message_blocks mb ON mb.block_id = sr.block_id WHERE mb.chat_id = ? AND sr.report_kind = 'model_switch' AND sr.deleted_at_ms IS NULL`).all(chatId)) {
        const rid = String(r.report_id);
        if (!survivingSwitchIds.has(rid)) {
          db.prepare('UPDATE status_reports SET deleted_at_ms = ?, updated_at_ms = ? WHERE report_id = ?').run(now, now, rid);
        }
      }

      for (const blk of grouped) {
        const known = existingBlockMeta.get(blk.blockId);
        const seq = known ? known.seq : nextSeq++;
        upsertBlock.run(blk.blockId, chatId, known?.kompBlockId ?? blk.kompBlockId, blk.blockTimestampMs, seq, now);
        if (blk.userMessage) {
          const u = blk.userMessage;
          upsertUser.run(u.id, blk.blockId, u.authorId, u.authorLabel, u.inputMode, u.content, u.attachmentsJson, u.metaJson, u.createdAtMs, now);
        }
        for (const a of blk.aiMessages) {
          upsertAi.run(a.id, blk.blockId, a.seqInBlock, a.modelId, a.provider, a.content, a.reasoning, a.durationMs, a.attachmentsJson, a.metaJson, a.createdAtMs, now);
        }
        for (const sr of blk.statusReports) {
          if (sr.reportKind === 'model_switch') {
            clearOldSwitchOnRef.run(now, now, blk.blockId, sr.refMessageId, sr.id);
          }
          upsertStatus.run(sr.id, blk.blockId, sr.refMessageId, sr.seqInBlock, sr.reportKind, sr.placement, sr.content, sr.metaJson, sr.createdAtMs, now);
        }
      }

      db.prepare('UPDATE chats SET next_block_seq = MAX(next_block_seq, ?) WHERE chat_id = ?').run(nextSeq, chatId);
      MxSqliteChatUpserter.syncSummaryBlocksToKompTable(db, chatId, mergedMeta, grouped, now);
      onBumpRevision(chatId);
      db.exec('COMMIT');
      return chatId;
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }

  private static mergeMetaPreservingMemory(
    prevMeta: Record<string, unknown>,
    incMeta: Record<string, unknown>
  ): Record<string, unknown> {
    const out = { ...prevMeta, ...incMeta };
    const prevMem = prevMeta.memory as { summaryBlocks?: unknown[] } | undefined;
    const incMem = incMeta.memory as { summaryBlocks?: unknown[] } | undefined;
    if (prevMem && Array.isArray(prevMem.summaryBlocks) && incMem) {
      const incBlocks = Array.isArray(incMem.summaryBlocks) ? incMem.summaryBlocks : [];
      if (prevMem.summaryBlocks.length > incBlocks.length) {
        out.memory = { ...prevMem, ...incMem, summaryBlocks: prevMem.summaryBlocks };
      }
    }
    return out;
  }

  private static syncSummaryBlocksToKompTable(
    db: SqliteDatabaseLike,
    chatId: string,
    meta: Record<string, unknown>,
    orderedBlocks: MxMessageBlock[],
    now: number
  ): void {
    const mem = meta.memory as
      | {
          summaryBlocks?: Array<{
            id?: string;
            text?: string;
            summary?: string;
            fromMsgIndex?: number;
            toMsgIndex?: number;
            updatedAt?: number;
            createdAt?: number;
          }>;
        }
      | undefined;
    if (!mem || !Array.isArray(mem.summaryBlocks) || mem.summaryBlocks.length === 0) return;

    const upsertKb = db.prepare(
      `INSERT INTO komp_blocks(komp_block_id, chat_id, level, summary_text, span_start_ms, span_end_ms, created_at_ms, updated_at_ms)
       VALUES (?, ?, 1, ?, ?, ?, ?, ?)
       ON CONFLICT(komp_block_id) DO UPDATE SET
         summary_text = excluded.summary_text,
         span_start_ms = excluded.span_start_ms,
         span_end_ms = excluded.span_end_ms,
         updated_at_ms = excluded.updated_at_ms`
    );
    const linkBlock = db.prepare(
      'UPDATE message_blocks SET komp_block_id = ? WHERE block_id = ? AND komp_block_id IS NULL'
    );

    let msgCursor = 0;
    const ranges = orderedBlocks.map((b) => {
      const cnt = (b.userMessage ? 1 : 0) + b.aiMessages.length;
      const start = msgCursor + 1;
      const end = msgCursor + cnt;
      msgCursor = end;
      return { blockId: b.blockId, start, end, ts: b.blockTimestampMs };
    });

    for (let i = 0; i < mem.summaryBlocks.length; i++) {
      const sb = mem.summaryBlocks[i];
      const summaryText = String(sb?.text ?? sb?.summary ?? '').trim();
      if (!summaryText) continue;
      const rawSbId = String(sb.id || '').trim();
      const kbId = rawSbId
        ? rawSbId.startsWith('kb-') || rawSbId.startsWith(`${chatId}::`)
          ? rawSbId
          : `${chatId}::${rawSbId}`
        : `kb-${chatId}-${i + 1}`;
      const ts = Number(sb.updatedAt || sb.createdAt || now);
      const covered =
        typeof sb.fromMsgIndex === 'number' && typeof sb.toMsgIndex === 'number'
          ? ranges.filter((r) => r.end >= sb.fromMsgIndex! && r.start <= sb.toMsgIndex!)
          : [];
      const spanStart = covered.length > 0 ? Math.min(...covered.map((c) => c.ts)) : ts;
      const spanEnd = covered.length > 0 ? Math.max(...covered.map((c) => c.ts)) : ts;
      upsertKb.run(kbId, chatId, summaryText, spanStart, spanEnd, ts, now);
      for (const r of covered) linkBlock.run(kbId, r.blockId);
    }
  }
}
