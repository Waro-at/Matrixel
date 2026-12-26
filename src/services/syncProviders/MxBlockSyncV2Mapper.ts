import type {
  BlockSyncChatPlainPayload,
  BlockSyncChatWire,
  BlockSyncMessageBlockPlainPayload,
  BlockSyncMessageBlockWire,
} from '../../core/sync/HeimBlockSyncCodec';
import { SYNC_E2EE_PREFIX, SyncKeyRing } from '../../core/sync/SyncKeyRing';
import type { SyncRoomScope } from '../../core/sync/SyncTypes';
import type {
  Attachment,
  ChatMessage,
  ConversationMemory,
  ConversationWorkbenchSettings,
  MessageMetrics,
  RecalledRangeMetadata,
  ThinkingMode,
} from '../../types/chat';
import type { CloudConversationMeta } from '../chatSync';
import { getE2EEPassphrase, isE2EEActive } from '../cryptoService';
import type {
  ConversationSettingsPatch,
  SaveTurnMessageConversationInput,
} from './IChatSyncProvider';

interface ExtraChatMetaJson {
  profileId?: string;
  temperatureOverride?: number;
  numCtxOverride?: number;
  thinkingMode?: ThinkingMode;
  workbenchLinked?: boolean;
  workbenchId?: string;
  workbenchBlockCount?: number;
  workbenchSettings?: ConversationWorkbenchSettings;
  memory?: ConversationMemory;
  messageCount?: number;
  hasImages?: boolean;
  hasDocuments?: boolean;
}

interface ExtraMsgMetaJson {
  msgIndex?: number;
  type?: 'chat' | 'system_notice';
  statusText?: string;
  startedAt?: number;
  modelLabel?: string;
  senderName?: string;
  senderAvatar?: string;
  senderDeviceId?: string;
  metrics?: MessageMetrics;
  recalledRange?: RecalledRangeMetadata;
  isError?: boolean;
  isPrivateWhisper?: boolean;
  hiddenWorkbenchHandoff?: boolean;
  aiRoleBadge?: string;
}

const SHARED_KEY_STORAGE = 'matrixel.os.sharedE2eeKey.v1';
const PERSONAL_KEY_STORAGE_PREFIX = 'matrixel.os.personalE2eeKey.v1.';
const ACTIVE_USER_STORAGE = 'matrixel.os.activeUserId.v1';

export class MxBlockSyncV2Mapper {
  private readonly keyRing = new SyncKeyRing();

  public resolveScopeForOwner(ownerId: string): SyncRoomScope {
    const clean = (ownerId || '').trim().toLowerCase();
    if (clean.includes('privat') || clean.startsWith('personal:')) {
      const uid = clean.replace(/^room:/, '').replace(/^personal:/, '') || 'default';
      return `personal:${uid}`;
    }
    return 'shared';
  }

  public syncKeyRingFromBrowserState(): void {
    let sharedPass = '';
    let personalPass = '';
    let activeUser = 'admin';
    const legacyPass = getE2EEPassphrase().trim();
    if (typeof window !== 'undefined') {
      try {
        sharedPass = (window.localStorage.getItem(SHARED_KEY_STORAGE) || '').trim();
        activeUser = (window.localStorage.getItem(ACTIVE_USER_STORAGE) || 'admin').trim();
        personalPass = (
          window.localStorage.getItem(`${PERSONAL_KEY_STORAGE_PREFIX}${activeUser}`) || ''
        ).trim();
      } catch {
        // ignore storage errors
      }
    }
    const effectiveShared = sharedPass || legacyPass;
    const effectivePersonal = personalPass || legacyPass || effectiveShared;
    const enabled = isE2EEActive() || Boolean(effectiveShared || effectivePersonal);
    const personalMap: Record<string, string> = {};
    if (effectivePersonal) {
      if (activeUser) personalMap[activeUser] = effectivePersonal;
      personalMap['matrixel-privat'] = effectivePersonal;
    }
    this.keyRing.configure({
      enabled,
      housePassphrase: effectiveShared,
      legacyFallbackPassphrase: effectivePersonal || legacyPass,
      personalByUser: personalMap,
    });
  }

  public async encryptPayload(plain: unknown, ownerId: string): Promise<string> {
    this.syncKeyRingFromBrowserState();
    const scope = this.resolveScopeForOwner(ownerId);
    const json = JSON.stringify(plain);
    return this.keyRing.encryptTextForScope(json, scope);
  }

  public async decryptPayload<T>(
    wirePayload: string,
    ownerId: string
  ): Promise<{ value: T | null; locked: boolean }> {
    if (!wirePayload) return { value: null, locked: false };
    this.syncKeyRingFromBrowserState();
    const scope = this.resolveScopeForOwner(ownerId);
    try {
      if (wirePayload.startsWith(SYNC_E2EE_PREFIX)) {
        const res = await this.keyRing.decryptTextForScope(wirePayload, scope);
        if (res.locked) return { value: null, locked: true };
        return { value: JSON.parse(res.text) as T, locked: false };
      }
      return { value: JSON.parse(wirePayload) as T, locked: false };
    } catch {
      return { value: null, locked: wirePayload.startsWith(SYNC_E2EE_PREFIX) };
    }
  }

  public async encodeChatMetaToWire(
    ownerId: string,
    chatId: string,
    conv: ConversationSettingsPatch | SaveTurnMessageConversationInput,
    updatedAtMs: number,
    deletedAtMs: number | null = null
  ): Promise<BlockSyncChatWire> {
    const extra: ExtraChatMetaJson = {
      profileId: conv.profileId || 'default',
      temperatureOverride: conv.temperatureOverride,
      numCtxOverride: conv.numCtxOverride,
      thinkingMode: conv.thinkingMode,
      workbenchLinked: (conv as ConversationSettingsPatch).workbenchLinked,
      workbenchId: (conv as ConversationSettingsPatch).workbenchId,
      workbenchBlockCount: (conv as ConversationSettingsPatch).workbenchBlockCount,
      workbenchSettings: (conv as ConversationSettingsPatch).workbenchSettings,
      memory: conv.memory,
      messageCount: conv.messageCount,
      hasImages: conv.hasImages,
      hasDocuments: conv.hasDocuments,
    };
    const plain: BlockSyncChatPlainPayload = {
      title: conv.title || 'Neuer Chat',
      folderName: conv.category || '',
      modelId: conv.modelOverride || '',
      topicDescription: '',
      isTrashChat: false,
      pinned: Boolean((conv as ConversationSettingsPatch).pinned),
      sortRank: 0,
      lastPreview: (conv as ConversationSettingsPatch).lastMessagePreview || '',
      metaJson: JSON.stringify(extra),
      createdAtMs: updatedAtMs,
      archivedAtMs: (conv as ConversationSettingsPatch).archived ? (conv as ConversationSettingsPatch).archivedAt ?? updatedAtMs : null,
    };
    const payload = await this.encryptPayload(plain, ownerId);
    return {
      id: chatId,
      ownerId,
      updatedAtMs,
      deletedAtMs,
      payload,
    };
  }

  public async decodeWireToChatMeta(
    wire: BlockSyncChatWire
  ): Promise<CloudConversationMeta | null> {
    if (wire.deletedAtMs !== null && wire.deletedAtMs !== undefined) return null;
    const { value, locked } = await this.decryptPayload<BlockSyncChatPlainPayload>(
      wire.payload,
      wire.ownerId
    );
    if (locked || !value) {
      return {
        id: wire.id,
        title: '🔒 Verschlüsselter Chat',
        updatedAt: wire.updatedAtMs,
        profileId: 'default',
        messageCount: 0,
        _rawEncryptedTitle: wire.payload,
      };
    }
    let extra: ExtraChatMetaJson = {};
    if (value.metaJson) {
      try {
        extra = JSON.parse(value.metaJson) as ExtraChatMetaJson;
      } catch {
        extra = {};
      }
    }
    return {
      id: wire.id,
      title: value.title || 'Chat',
      updatedAt: wire.updatedAtMs,
      profileId: extra.profileId || 'default',
      modelOverride: value.modelId || undefined,
      temperatureOverride: extra.temperatureOverride,
      numCtxOverride: extra.numCtxOverride,
      thinkingMode: extra.thinkingMode,
      workbenchLinked: extra.workbenchLinked,
      workbenchId: extra.workbenchId,
      workbenchBlockCount: extra.workbenchBlockCount,
      workbenchSettings: extra.workbenchSettings,
      memory: extra.memory,
      lastMessagePreview: value.lastPreview || undefined,
      messageCount: typeof extra.messageCount === 'number' ? extra.messageCount : 0,
      pinned: Boolean(value.pinned),
      category: value.folderName || undefined,
      archived: value.archivedAtMs !== null && value.archivedAtMs !== undefined,
      archivedAt: value.archivedAtMs ?? undefined,
      hasImages: extra.hasImages,
      hasDocuments: extra.hasDocuments,
    };
  }

  public async encodeMessageToBlockWire(
    ownerId: string,
    chatId: string,
    msg: ChatMessage,
    blockSeq: number,
    deletedAtMs: number | null = null
  ): Promise<BlockSyncMessageBlockWire> {
    const now = Date.now();
    const createdAtMs = typeof msg.createdAt === 'number' && msg.createdAt > 0 ? msg.createdAt : now;
    const extra: ExtraMsgMetaJson = {
      msgIndex: msg.msgIndex,
      type: msg.type,
      statusText: msg.statusText,
      startedAt: msg.startedAt,
      modelLabel: msg.modelLabel,
      senderName: msg.senderName,
      senderAvatar: msg.senderAvatar,
      senderDeviceId: msg.senderDeviceId,
      metrics: msg.metrics,
      recalledRange: msg.recalledRange,
      isError: msg.isError,
      isPrivateWhisper: msg.isPrivateWhisper,
      hiddenWorkbenchHandoff: msg.hiddenWorkbenchHandoff,
      aiRoleBadge: msg.aiRoleBadge,
    };
    const attachmentsJson =
      msg.attachments && msg.attachments.length > 0 ? JSON.stringify(msg.attachments) : null;
    const metaJson = JSON.stringify(extra);

    const plain: BlockSyncMessageBlockPlainPayload =
      msg.role === 'user'
        ? {
            topicTag: null,
            userMessage: {
              id: msg.id,
              authorId: ownerId,
              authorLabel: msg.senderName || 'User',
              inputMode: 'text',
              content: msg.content || '',
              attachmentsJson,
              metaJson,
              createdAtMs,
              updatedAtMs: now,
              deletedAtMs,
            },
            aiMessages: [],
            statusReports: [],
          }
        : {
            topicTag: null,
            userMessage: null,
            aiMessages: [
              {
                id: msg.id,
                seqInBlock: 0,
                modelId: msg.modelName || '',
                provider: msg.modelProvider || '',
                content: msg.content || '',
                reasoning: msg.thinking ?? null,
                durationMs: msg.metrics?.durationMs ?? 0,
                promptTokens: msg.metrics?.inputTokens ?? 0,
                completionTokens: msg.metrics?.outputTokens ?? 0,
                toolCallsJson: null,
                attachmentsJson,
                metaJson,
                createdAtMs,
                updatedAtMs: now,
                deletedAtMs,
              },
            ],
            statusReports: [],
          };

    const payload = await this.encryptPayload(plain, ownerId);
    return {
      id: `blk_${msg.id}`,
      ownerId,
      chatId,
      kompBlockId: null,
      blockTimestampMs: createdAtMs,
      blockSeq,
      updatedAtMs: now,
      deletedAtMs,
      payload,
    };
  }

  public async decodeBlockWireToMessages(
    wire: BlockSyncMessageBlockWire
  ): Promise<ChatMessage[]> {
    if (wire.deletedAtMs !== null && wire.deletedAtMs !== undefined) return [];
    const { value, locked } = await this.decryptPayload<BlockSyncMessageBlockPlainPayload>(
      wire.payload,
      wire.ownerId
    );
    if (locked || !value) {
      return [
        {
          id: wire.id.replace(/^blk_/, ''),
          role: 'assistant',
          content: '🔒 Verschlüsselter Block (Schlüssel prüfen)',
          createdAt: wire.blockTimestampMs || wire.updatedAtMs,
          _rawEncryptedContent: wire.payload,
        },
      ];
    }

    const out: ChatMessage[] = [];
    const parseAtt = (raw: string | null): Attachment[] | undefined => {
      if (!raw) return undefined;
      try {
        const arr = JSON.parse(raw) as Attachment[];
        return Array.isArray(arr) && arr.length > 0 ? arr : undefined;
      } catch {
        return undefined;
      }
    };
    const parseMeta = (raw: string | null): ExtraMsgMetaJson => {
      if (!raw) return {};
      try {
        return JSON.parse(raw) as ExtraMsgMetaJson;
      } catch {
        return {};
      }
    };

    if (value.userMessage && !value.userMessage.deletedAtMs) {
      const u = value.userMessage;
      const meta = parseMeta(u.metaJson);
      out.push({
        id: u.id,
        role: 'user',
        content: u.content,
        createdAt: u.createdAtMs || wire.blockTimestampMs,
        attachments: parseAtt(u.attachmentsJson),
        ...meta,
      });
    }

    for (const ai of value.aiMessages || []) {
      if (ai.deletedAtMs) continue;
      const meta = parseMeta(ai.attachmentsJson ? ai.metaJson : ai.metaJson);
      out.push({
        id: ai.id,
        role: 'assistant',
        content: ai.content,
        thinking: ai.reasoning ?? undefined,
        modelName: ai.modelId || undefined,
        modelProvider: ai.provider || undefined,
        createdAt: ai.createdAtMs || wire.blockTimestampMs,
        attachments: parseAtt(ai.attachmentsJson),
        ...meta,
      });
    }

    return out;
  }

  public async encodeBoardWire(
    uid: string,
    boardChatId: string,
    rawJsonPayload: string,
    updatedAt: number
  ): Promise<BlockSyncChatWire> {
    const payload = await this.encryptPayload({ boardRaw: rawJsonPayload }, uid);
    return {
      id: boardChatId,
      ownerId: uid,
      updatedAtMs: updatedAt || Date.now(),
      deletedAtMs: null,
      payload,
    };
  }

  public async decodeBoardWire(
    uid: string,
    wire: BlockSyncChatWire | undefined,
    fallbackUpdatedAt: number
  ): Promise<{ payload: string | null; locked: boolean; updatedAt: number }> {
    if (!wire || wire.deletedAtMs) {
      return { payload: null, locked: false, updatedAt: fallbackUpdatedAt };
    }
    const { value, locked } = await this.decryptPayload<{ boardRaw?: string }>(wire.payload, uid);
    if (locked) return { payload: null, locked: true, updatedAt: wire.updatedAtMs };
    return { payload: value?.boardRaw ?? null, locked: false, updatedAt: wire.updatedAtMs };
  }
}
