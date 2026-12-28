import type { ConversationMemory, MemorySummaryBlock } from '../../src/types/chat';
import type { SqliteDatabaseLike } from './nodeSqliteTypes';

interface BlockSpanInfo {
  blockId: string;
  kompBlockId: string | null;
  tsMs: number;
  startMsg: number;
  endMsg: number;
}

/**
 * Hydriert ConversationMemory (summaryBlocks + lastCompressedMsgIndex) live
 * aus der SQLite-Tabelle `komp_blocks` + `message_blocks.komp_block_id`,
 * damit Browser-Matrixel denselben schlanken Gedächtnisstand wie C++ nutzt.
 */
export class MxSqliteMemoryHydrator {
  public static hydrateConversationMemory(
    db: SqliteDatabaseLike,
    chatId: string,
    rawMetaMemory: unknown
  ): ConversationMemory | undefined {
    const metaMem =
      rawMetaMemory && typeof rawMetaMemory === 'object'
        ? (rawMetaMemory as Partial<ConversationMemory>)
        : undefined;

    let kompRows: Array<Record<string, unknown>> = [];
    try {
      kompRows = db
        .prepare(
          `SELECT komp_block_id, level, summary_text, span_start_ms, span_end_ms, created_at_ms, updated_at_ms
             FROM komp_blocks
            WHERE chat_id = ? AND deleted_at_ms IS NULL
            ORDER BY span_start_ms ASC, span_end_ms ASC, created_at_ms ASC`
        )
        .all(chatId);
    } catch {
      return metaMem as ConversationMemory | undefined;
    }

    if (kompRows.length === 0) {
      return metaMem as ConversationMemory | undefined;
    }

    const spans = MxSqliteMemoryHydrator.loadBlockSpans(db, chatId);
    const sqlBlocks = MxSqliteMemoryHydrator.mapKompRowsToSummaryBlocks(chatId, kompRows, spans);
    if (sqlBlocks.length === 0) {
      return metaMem as ConversationMemory | undefined;
    }

    const metaBlocks = Array.isArray(metaMem?.summaryBlocks) ? metaMem!.summaryBlocks : [];
    const mergedBlocks = MxSqliteMemoryHydrator.mergeBlocks(sqlBlocks, metaBlocks);
    const maxSqlCompressed = mergedBlocks.reduce((mx, b) => Math.max(mx, b.toMsgIndex || 0), 0);
    const prevLast = typeof metaMem?.lastCompressedMsgIndex === 'number' ? metaMem.lastCompressedMsgIndex : 0;

    return {
      enabled: typeof metaMem?.enabled === 'boolean' ? metaMem.enabled : true,
      windowSize: typeof metaMem?.windowSize === 'number' && metaMem.windowSize >= 4 ? metaMem.windowSize : 16,
      chunkSize: typeof metaMem?.chunkSize === 'number' && metaMem.chunkSize >= 4 ? metaMem.chunkSize : 10,
      styleAndFacts: typeof metaMem?.styleAndFacts === 'string' ? metaMem.styleAndFacts : '',
      ...(metaMem?.styleLocked !== undefined ? { styleLocked: Boolean(metaMem.styleLocked) } : {}),
      summaryBlocks: mergedBlocks,
      lastCompressedMsgIndex: Math.max(prevLast, maxSqlCompressed),
      updatedAt:
        mergedBlocks[mergedBlocks.length - 1]?.updatedAt ??
        (typeof metaMem?.updatedAt === 'number' ? metaMem.updatedAt : Date.now()),
    };
  }

  public static hydrateCatalogMemoryMap(
    db: SqliteDatabaseLike,
    rawMetaByChatId: Map<string, unknown>
  ): Map<string, ConversationMemory> {
    const out = new Map<string, ConversationMemory>();
    let chatIds: string[] = [];
    try {
      const rows = db
        .prepare('SELECT DISTINCT chat_id FROM komp_blocks WHERE deleted_at_ms IS NULL')
        .all();
      chatIds = rows.map((r) => String(r.chat_id || '')).filter(Boolean);
    } catch {
      return out;
    }
    for (const cid of chatIds) {
      const hydrated = MxSqliteMemoryHydrator.hydrateConversationMemory(db, cid, rawMetaByChatId.get(cid));
      if (hydrated) out.set(cid, hydrated);
    }
    return out;
  }

  private static loadBlockSpans(db: SqliteDatabaseLike, chatId: string): BlockSpanInfo[] {
    try {
      const rows = db
        .prepare(
          `SELECT mb.block_id, mb.komp_block_id, mb.block_timestamp_ms,
                  (SELECT COUNT(*) FROM user_messages um WHERE um.block_id = mb.block_id AND um.deleted_at_ms IS NULL) +
                  (SELECT COUNT(*) FROM ai_messages am WHERE am.block_id = mb.block_id AND am.deleted_at_ms IS NULL) AS msg_cnt
             FROM message_blocks mb
            WHERE mb.chat_id = ? AND mb.deleted_at_ms IS NULL
            ORDER BY mb.block_timestamp_ms ASC, mb.block_seq ASC`
        )
        .all(chatId);
      let cursor = 0;
      return rows.map((r) => {
        const cnt = Math.max(0, Number(r.msg_cnt || 0));
        const startMsg = cnt > 0 ? cursor + 1 : cursor;
        const endMsg = cursor + cnt;
        cursor = endMsg;
        return {
          blockId: String(r.block_id || ''),
          kompBlockId: r.komp_block_id ? String(r.komp_block_id) : null,
          tsMs: Number(r.block_timestamp_ms || 0),
          startMsg,
          endMsg,
        };
      });
    } catch {
      return [];
    }
  }

  private static mapKompRowsToSummaryBlocks(
    chatId: string,
    kompRows: Array<Record<string, unknown>>,
    spans: BlockSpanInfo[]
  ): MemorySummaryBlock[] {
    const out: MemorySummaryBlock[] = [];
    let fallbackCursor = 0;
    const prefix = `${chatId}::`;

    for (const row of kompRows) {
      const rawId = String(row.komp_block_id || '').trim();
      const text = String(row.summary_text || '').trim();
      if (!rawId || !text) continue;

      const spanStart = Number(row.span_start_ms || 0);
      const spanEnd = Number(row.span_end_ms || 0);
      let fromIdx = 0;
      let toIdx = 0;

      for (const sp of spans) {
        if (sp.endMsg <= 0 || sp.startMsg <= 0) continue;
        if (sp.kompBlockId === rawId) {
          if (fromIdx === 0 || sp.startMsg < fromIdx) fromIdx = sp.startMsg;
          if (sp.endMsg > toIdx) toIdx = sp.endMsg;
        }
      }
      if (fromIdx === 0 && spanEnd > 0) {
        for (const sp of spans) {
          if (sp.endMsg <= 0 || sp.startMsg <= 0) continue;
          if (sp.tsMs >= spanStart && sp.tsMs <= spanEnd) {
            if (fromIdx === 0 || sp.startMsg < fromIdx) fromIdx = sp.startMsg;
            if (sp.endMsg > toIdx) toIdx = sp.endMsg;
          }
        }
      }
      if (fromIdx === 0) {
        fromIdx = fallbackCursor + 1;
        toIdx = fallbackCursor + 10;
      }
      fallbackCursor = Math.max(fallbackCursor, toIdx);

      out.push({
        id: rawId.startsWith(prefix) ? rawId.slice(prefix.length) : rawId,
        fromMsgIndex: fromIdx,
        toMsgIndex: Math.max(fromIdx, toIdx),
        text,
        createdAt: Number(row.created_at_ms || Date.now()),
        updatedAt: Number(row.updated_at_ms || row.created_at_ms || Date.now()),
      });
    }
    return out;
  }

  private static mergeBlocks(
    sqlBlocks: MemorySummaryBlock[],
    metaBlocks: MemorySummaryBlock[]
  ): MemorySummaryBlock[] {
    if (metaBlocks.length === 0) return sqlBlocks;
    const merged = [...sqlBlocks];
    for (const mb of metaBlocks) {
      if (!mb || typeof mb.text !== 'string' || !mb.text.trim()) continue;
      const duplicate = merged.some(
        (sb) =>
          sb.id === mb.id ||
          (sb.fromMsgIndex === mb.fromMsgIndex && sb.toMsgIndex === mb.toMsgIndex)
      );
      if (!duplicate) merged.push(mb);
    }
    return merged.sort((a, b) => a.fromMsgIndex - b.fromMsgIndex);
  }
}
