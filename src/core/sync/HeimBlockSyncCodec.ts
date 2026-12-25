import { MxAiMessage, MxKompBlock, MxUserMessage, type MxUserInputMode } from '../chatDb/MxMessage';
import { MxMessageBlock } from '../chatDb/MxMessageBlock';
import { MxStatusReport, type MxStatusPlacement, type MxStatusReportKind } from '../chatDb/MxStatusReport';
import { SYNC_E2EE_PREFIX, type SyncKeyRing } from './SyncKeyRing';
import type { SyncRoomScope } from './SyncTypes';

export interface BlockSyncChatPlainPayload {
  title: string;
  folderName: string;
  modelId: string;
  topicDescription: string;
  isTrashChat: boolean;
  pinned: boolean;
  sortRank: number;
  lastPreview: string;
  metaJson: string;
  createdAtMs: number;
  archivedAtMs: number | null;
}

export interface BlockSyncMessageBlockPlainPayload {
  topicTag: string | null;
  userMessage: {
    id: string;
    authorId: string;
    authorLabel: string;
    inputMode: MxUserInputMode;
    content: string;
    attachmentsJson: string | null;
    metaJson: string | null;
    createdAtMs: number;
    updatedAtMs: number;
    deletedAtMs: number | null;
  } | null;
  aiMessages: Array<{
    id: string;
    seqInBlock: number;
    modelId: string;
    provider: string;
    content: string;
    reasoning: string | null;
    durationMs: number;
    promptTokens: number;
    completionTokens: number;
    toolCallsJson: string | null;
    attachmentsJson: string | null;
    metaJson: string | null;
    createdAtMs: number;
    updatedAtMs: number;
    deletedAtMs: number | null;
  }>;
  statusReports: Array<{
    id: string;
    refMessageId: string | null;
    seqInBlock: number;
    reportKind: MxStatusReportKind;
    placement: MxStatusPlacement;
    content: string;
    metaJson: string | null;
    createdAtMs: number;
    updatedAtMs: number;
    deletedAtMs: number | null;
  }>;
}

export interface BlockSyncKompPlainPayload {
  summaryText: string;
  createdAtMs: number;
}

export interface BlockSyncChatWire {
  id: string;
  ownerId: string;
  updatedAtMs: number;
  deletedAtMs: number | null;
  payload: string;
  serverSeq?: number;
}

export interface BlockSyncMessageBlockWire {
  id: string;
  ownerId: string;
  chatId: string;
  kompBlockId: string | null;
  blockTimestampMs: number;
  blockSeq: number;
  updatedAtMs: number;
  deletedAtMs: number | null;
  payload: string;
  serverSeq?: number;
}

export interface BlockSyncKompWire {
  id: string;
  ownerId: string;
  chatId: string;
  level: number;
  spanStartMs: number;
  spanEndMs: number;
  needsRefresh: boolean;
  updatedAtMs: number;
  deletedAtMs: number | null;
  payload: string;
  serverSeq?: number;
}

export class HeimBlockSyncCodec {
  public constructor(private readonly keyRing: SyncKeyRing) {}

  private async packJson(plainObj: unknown, scope: SyncRoomScope): Promise<string> {
    const rawJson = JSON.stringify(plainObj);
    return this.keyRing.encryptTextForScope(rawJson, scope);
  }

  private async unpackJson<T>(
    wirePayload: string,
    scope: SyncRoomScope
  ): Promise<{ value: T | null; locked: boolean }> {
    if (!wirePayload) return { value: null, locked: false };
    if (wirePayload.startsWith(SYNC_E2EE_PREFIX)) {
      const dec = await this.keyRing.decryptTextForScope(wirePayload, scope);
      if (dec.locked) return { value: null, locked: true };
      return { value: JSON.parse(dec.text) as T, locked: false };
    }
    return { value: JSON.parse(wirePayload) as T, locked: false };
  }

  public async encodeChatRow(
    row: Record<string, unknown>,
    ownerId: string,
    scope: SyncRoomScope
  ): Promise<BlockSyncChatWire> {
    const deletedAtMs =
      row.deleted_at_ms !== null && row.deleted_at_ms !== undefined ? Number(row.deleted_at_ms) : null;
    const plain: BlockSyncChatPlainPayload = {
      title: String(row.title ?? 'Chat'),
      folderName: String(row.folder_name ?? ''),
      modelId: String(row.model_id ?? ''),
      topicDescription: String(row.topic_description ?? ''),
      isTrashChat: Number(row.is_trash_chat ?? 0) !== 0,
      pinned: Number(row.pinned ?? 0) !== 0,
      sortRank: Number(row.sort_rank ?? 999999),
      lastPreview: String(row.last_preview ?? ''),
      metaJson: typeof row.meta_json === 'string' ? row.meta_json : '{}',
      createdAtMs: Number(row.created_at_ms ?? Date.now()),
      archivedAtMs:
        row.archived_at_ms !== null && row.archived_at_ms !== undefined
          ? Number(row.archived_at_ms)
          : null,
    };
    return {
      id: String(row.chat_id),
      ownerId,
      updatedAtMs: Number(row.updated_at_ms ?? Date.now()),
      deletedAtMs,
      payload: deletedAtMs !== null ? '' : await this.packJson(plain, scope),
    };
  }

  public async decodeChatRow(
    wire: BlockSyncChatWire,
    scope: SyncRoomScope
  ): Promise<{ plain: BlockSyncChatPlainPayload | null; locked: boolean }> {
    if (wire.deletedAtMs !== null) return { plain: null, locked: false };
    const res = await this.unpackJson<BlockSyncChatPlainPayload>(wire.payload, scope);
    return { plain: res.value, locked: res.locked };
  }

  public async encodeMessageBlock(
    block: MxMessageBlock,
    ownerId: string,
    scope: SyncRoomScope
  ): Promise<BlockSyncMessageBlockWire> {
    if (block.deletedAtMs !== null) {
      return {
        id: block.blockId,
        ownerId,
        chatId: block.chatId,
        kompBlockId: block.kompBlockId,
        blockTimestampMs: block.blockTimestampMs,
        blockSeq: block.blockSeq,
        updatedAtMs: block.updatedAtMs,
        deletedAtMs: block.deletedAtMs,
        payload: '',
      };
    }

    const u = block.userMessage;
    const plain: BlockSyncMessageBlockPlainPayload = {
      topicTag: block.topicTag,
      userMessage: u
        ? {
            id: u.id,
            authorId: u.authorId,
            authorLabel: u.authorLabel,
            inputMode: u.inputMode,
            content: u.content,
            attachmentsJson: u.attachmentsJson,
            metaJson: u.metaJson,
            createdAtMs: u.createdAtMs,
            updatedAtMs: u.updatedAtMs,
            deletedAtMs: u.deletedAtMs,
          }
        : null,
      aiMessages: block.aiMessages.map((a) => ({
        id: a.id,
        seqInBlock: a.seqInBlock,
        modelId: a.modelId,
        provider: a.provider,
        content: a.content,
        reasoning: a.reasoning,
        durationMs: a.durationMs,
        promptTokens: a.promptTokens,
        completionTokens: a.completionTokens,
        toolCallsJson: a.toolCallsJson,
        attachmentsJson: a.attachmentsJson,
        metaJson: a.metaJson,
        createdAtMs: a.createdAtMs,
        updatedAtMs: a.updatedAtMs,
        deletedAtMs: a.deletedAtMs,
      })),
      statusReports: block.statusReports.map((s) => ({
        id: s.id,
        refMessageId: s.refMessageId,
        seqInBlock: s.seqInBlock,
        reportKind: s.reportKind,
        placement: s.placement,
        content: s.content,
        metaJson: s.metaJson,
        createdAtMs: s.createdAtMs,
        updatedAtMs: s.updatedAtMs,
        deletedAtMs: s.deletedAtMs,
      })),
    };

    return {
      id: block.blockId,
      ownerId,
      chatId: block.chatId,
      kompBlockId: block.kompBlockId,
      blockTimestampMs: block.blockTimestampMs,
      blockSeq: block.blockSeq,
      updatedAtMs: block.updatedAtMs,
      deletedAtMs: null,
      payload: await this.packJson(plain, scope),
    };
  }

  public async decodeMessageBlock(
    wire: BlockSyncMessageBlockWire,
    scope: SyncRoomScope
  ): Promise<{ block: MxMessageBlock | null; locked: boolean }> {
    if (wire.deletedAtMs !== null) {
      return {
        block: new MxMessageBlock({
          blockId: wire.id,
          chatId: wire.chatId,
          kompBlockId: wire.kompBlockId,
          blockTimestampMs: wire.blockTimestampMs,
          blockSeq: wire.blockSeq,
          updatedAtMs: wire.updatedAtMs,
          deletedAtMs: wire.deletedAtMs,
        }),
        locked: false,
      };
    }

    const res = await this.unpackJson<BlockSyncMessageBlockPlainPayload>(wire.payload, scope);
    if (res.locked || !res.value) return { block: null, locked: res.locked };

    const p = res.value;
    const userMessage = p.userMessage
      ? new MxUserMessage({
          id: p.userMessage.id,
          blockId: wire.id,
          authorId: p.userMessage.authorId,
          authorLabel: p.userMessage.authorLabel,
          inputMode: p.userMessage.inputMode,
          content: p.userMessage.content,
          attachmentsJson: p.userMessage.attachmentsJson,
          metaJson: p.userMessage.metaJson,
          createdAtMs: p.userMessage.createdAtMs,
          updatedAtMs: p.userMessage.updatedAtMs,
          deletedAtMs: p.userMessage.deletedAtMs,
        })
      : null;

    const aiMessages = (p.aiMessages ?? []).map(
      (a) =>
        new MxAiMessage({
          id: a.id,
          blockId: wire.id,
          seqInBlock: a.seqInBlock,
          modelId: a.modelId,
          provider: a.provider,
          content: a.content,
          reasoning: a.reasoning,
          durationMs: a.durationMs,
          promptTokens: a.promptTokens,
          completionTokens: a.completionTokens,
          toolCallsJson: a.toolCallsJson,
          attachmentsJson: a.attachmentsJson,
          metaJson: a.metaJson,
          createdAtMs: a.createdAtMs,
          updatedAtMs: a.updatedAtMs,
          deletedAtMs: a.deletedAtMs,
        })
    );

    const statusReports = (p.statusReports ?? []).map(
      (s) =>
        new MxStatusReport({
          id: s.id,
          blockId: wire.id,
          refMessageId: s.refMessageId,
          seqInBlock: s.seqInBlock,
          reportKind: s.reportKind,
          placement: s.placement,
          content: s.content,
          metaJson: s.metaJson,
          createdAtMs: s.createdAtMs,
          updatedAtMs: s.updatedAtMs,
          deletedAtMs: s.deletedAtMs,
        })
    );

    return {
      block: new MxMessageBlock({
        blockId: wire.id,
        chatId: wire.chatId,
        kompBlockId: wire.kompBlockId,
        blockTimestampMs: wire.blockTimestampMs,
        blockSeq: wire.blockSeq,
        topicTag: p.topicTag,
        userMessage,
        aiMessages,
        statusReports,
        updatedAtMs: wire.updatedAtMs,
        deletedAtMs: null,
      }),
      locked: false,
    };
  }

  public async encodeKompBlock(
    kb: MxKompBlock,
    ownerId: string,
    scope: SyncRoomScope
  ): Promise<BlockSyncKompWire> {
    return {
      id: kb.kompBlockId,
      ownerId,
      chatId: kb.chatId,
      level: kb.level,
      spanStartMs: kb.spanStartMs,
      spanEndMs: kb.spanEndMs,
      needsRefresh: kb.needsRefresh,
      updatedAtMs: kb.updatedAtMs,
      deletedAtMs: kb.deletedAtMs,
      payload:
        kb.deletedAtMs !== null
          ? ''
          : await this.packJson(
              { summaryText: kb.summaryText, createdAtMs: kb.createdAtMs } satisfies BlockSyncKompPlainPayload,
              scope
            ),
    };
  }

  public async decodeKompBlock(
    wire: BlockSyncKompWire,
    scope: SyncRoomScope
  ): Promise<{ komp: MxKompBlock | null; locked: boolean }> {
    if (wire.deletedAtMs !== null) {
      return {
        komp: new MxKompBlock({
          kompBlockId: wire.id,
          chatId: wire.chatId,
          level: wire.level,
          summaryText: '',
          spanStartMs: wire.spanStartMs,
          spanEndMs: wire.spanEndMs,
          needsRefresh: wire.needsRefresh,
          createdAtMs: wire.updatedAtMs,
          updatedAtMs: wire.updatedAtMs,
          deletedAtMs: wire.deletedAtMs,
        }),
        locked: false,
      };
    }
    const res = await this.unpackJson<BlockSyncKompPlainPayload>(wire.payload, scope);
    if (res.locked || !res.value) return { komp: null, locked: res.locked };
    return {
      komp: new MxKompBlock({
        kompBlockId: wire.id,
        chatId: wire.chatId,
        level: wire.level,
        summaryText: res.value.summaryText,
        spanStartMs: wire.spanStartMs,
        spanEndMs: wire.spanEndMs,
        needsRefresh: wire.needsRefresh,
        createdAtMs: res.value.createdAtMs,
        updatedAtMs: wire.updatedAtMs,
        deletedAtMs: null,
      }),
      locked: false,
    };
  }
}
