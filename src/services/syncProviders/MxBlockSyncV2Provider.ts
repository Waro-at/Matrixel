import type {
  BlockSyncChatWire,
  BlockSyncMessageBlockWire,
} from '../../core/sync/HeimBlockSyncCodec';
import type { Attachment, ChatMessage, Conversation, ConversationMemory } from '../../types/chat';
import type { CloudConversationMeta, ConversationMessagesDelta } from '../chatSync';
import { subscribeE2EEConfigChange } from '../cryptoService';
import { defaultHeimSyncEchtzeitClient } from '../heimSync/HeimSyncEchtzeitClient';
import type {
  ConversationSettingsPatch,
  FetchVaultAttachmentParams,
  IChatSyncProvider,
  SaveTurnMessageParams,
  SyncConnectionTestResult,
  SyncUnsubscribe,
} from './IChatSyncProvider';
import { MxBlockSyncV2Mapper } from './MxBlockSyncV2Mapper';
import { MxBlockSyncV2MirrorStore, type OwnerRamMirror } from './MxBlockSyncV2MirrorStore';
import { MxBlockSyncV2PullEngine } from './MxBlockSyncV2PullEngine';
import { MxBlockSyncV2Transport } from './MxBlockSyncV2Transport';

const BOARD_SPECIAL_CHAT_ID = '__mx_notes_todo_board_v2__';
const DEVICE_ID_STORAGE_KEY = 'matrixel.sync.deviceId.v2';

type IndexCallback = (
  items: CloudConversationMeta[],
  meta: { fromCache: boolean; hasPendingWrites: boolean }
) => void;
type MsgDeltaCallback = (delta: ConversationMessagesDelta) => void;

export class MxBlockSyncV2Provider implements IChatSyncProvider {
  public readonly kind = 'block-sync-v2' as const;

  private readonly mapper = new MxBlockSyncV2Mapper();
  private readonly transport = new MxBlockSyncV2Transport();
  private readonly mirrorStore = new MxBlockSyncV2MirrorStore();
  private readonly pullEngine = new MxBlockSyncV2PullEngine(this.transport, this.mirrorStore);
  private readonly indexListeners = new Map<string, Set<IndexCallback>>();
  private readonly msgListeners = new Map<string, Set<MsgDeltaCallback>>();
  private cachedBoardUpdatedAt = 0;

  public constructor() {
    subscribeE2EEConfigChange(() => {
      for (const uid of this.mirrorStore.keys()) {
        void this.emitIndexUpdate(uid);
        this.emitAllConversationUpdatesForOwner(uid);
      }
    });
  }

  private getDeviceId(): string {
    if (typeof window === 'undefined') return 'node-client';
    try {
      let id = window.localStorage.getItem(DEVICE_ID_STORAGE_KEY);
      if (!id) {
        id = `web_${Math.random().toString(36).slice(2, 10)}`;
        window.localStorage.setItem(DEVICE_ID_STORAGE_KEY, id);
      }
      return id;
    } catch {
      return 'web-ephemeral';
    }
  }

  private getMirror(uid: string): OwnerRamMirror {
    return this.mirrorStore.get(uid);
  }

  public isActiveForOwner(uid: string): boolean {
    return Boolean(this.mirrorStore.peek(uid)?.initialized);
  }

  public wasConversationDeletedOnServer(
    uid: string,
    safeConvId: string,
    localUpdatedAt: number
  ): boolean {
    return this.mirrorStore.wasChatDeletedOnServer(uid, safeConvId, localUpdatedAt);
  }

  public invalidateBoardCache(): void {
    this.cachedBoardUpdatedAt = 0;
  }

  public async testConnection(): Promise<SyncConnectionTestResult> {
    return this.transport.testConnection();
  }

  private pullIncremental(uid: string): Promise<Set<string>> {
    return this.pullEngine.pullIncremental(uid);
  }

  private ensureChatHydrated(uid: string, conversationId: string): Promise<void> {
    return this.pullEngine.ensureChatHydrated(uid, conversationId);
  }

  private resolveWriteOwner(primaryUid: string, conversationId: string): string {
    return this.pullEngine.resolveWriteOwner(primaryUid, conversationId);
  }

  private async buildConversationList(uid: string): Promise<CloudConversationMeta[]> {
    const mirror = this.getMirror(uid);
    const items: CloudConversationMeta[] = [];
    for (const wire of mirror.chatWires.values()) {
      if (wire.id === BOARD_SPECIAL_CHAT_ID) continue;
      const meta = await this.mapper.decodeWireToChatMeta(wire);
      if (meta) items.push(meta);
    }
    items.sort((a, b) => b.updatedAt - a.updatedAt);
    return items;
  }

  private async buildMessagesAndTombstones(
    uid: string,
    conversationId: string
  ): Promise<{ messages: ChatMessage[]; removedIds: string[] }> {
    const mirror = this.getMirror(uid);
    const bucket = mirror.blocksByChat.get(conversationId);
    if (!bucket || bucket.size === 0) return { messages: [], removedIds: [] };
    const sortedWires = Array.from(bucket.values()).sort((a, b) => {
      if (a.blockTimestampMs !== b.blockTimestampMs) {
        return a.blockTimestampMs - b.blockTimestampMs;
      }
      return a.blockSeq - b.blockSeq;
    });
    const messages: ChatMessage[] = [];
    const removedIds: string[] = [];
    for (const w of sortedWires) {
      if (w.deletedAtMs !== null && w.deletedAtMs !== undefined) {
        removedIds.push(w.id.replace(/^blk_/, ''));
        continue;
      }
      const msgs = await this.mapper.decodeBlockWireToMessages(w);
      messages.push(...msgs);
    }
    messages.sort((a, b) => a.createdAt - b.createdAt);
    return { messages, removedIds };
  }

  private async emitIndexUpdate(uid: string): Promise<void> {
    const listeners = this.indexListeners.get(uid);
    if (!listeners || listeners.size === 0) return;
    const list = await this.buildConversationList(uid);
    for (const cb of listeners) cb(list, { fromCache: false, hasPendingWrites: false });
  }

  private async emitChatMessagesUpdate(
    uid: string,
    conversationId: string,
    mode: 'initial_window' | 'delta_append' = 'delta_append'
  ): Promise<void> {
    const key = `${uid}::${conversationId}`;
    const listeners = this.msgListeners.get(key);
    if (!listeners || listeners.size === 0) return;
    const { messages, removedIds } = await this.buildMessagesAndTombstones(uid, conversationId);
    const delta: ConversationMessagesDelta = {
      mode,
      upserted: messages,
      removedIds,
      hasMoreOlder: false,
    };
    for (const cb of listeners) cb(delta);
  }

  private emitAllConversationUpdatesForOwner(uid: string): void {
    const prefix = `${uid}::`;
    for (const key of this.msgListeners.keys()) {
      if (key.startsWith(prefix)) {
        const convId = key.slice(prefix.length);
        void this.emitChatMessagesUpdate(uid, convId, 'initial_window');
      }
    }
  }

  public async fetchConversationsOnce(uid: string): Promise<CloudConversationMeta[]> {
    await this.pullIncremental(uid);
    return this.buildConversationList(uid);
  }

  public subscribeConversations(
    uid: string,
    onUpdate: IndexCallback,
    onError?: (err: unknown) => void
  ): SyncUnsubscribe {
    let set = this.indexListeners.get(uid);
    if (!set) {
      set = new Set();
      this.indexListeners.set(uid, set);
    }
    set.add(onUpdate);

    const refresh = () => {
      this.pullIncremental(uid)
        .then(() => this.emitIndexUpdate(uid))
        .catch((err) => onError?.(err));
    };
    refresh();

    const unsubSse = defaultHeimSyncEchtzeitClient.abonniereImpulse(uid, () => refresh(), () => refresh());
    return () => {
      unsubSse();
      set?.delete(onUpdate);
    };
  }

  public subscribeConversationMessages(
    uid: string,
    conversationId: string,
    options: { hasLocalMessages: boolean; loadAllOnInit?: boolean; loadAll?: boolean },
    onDelta: MsgDeltaCallback,
    onError?: (err: unknown) => void
  ): SyncUnsubscribe {
    const key = `${uid}::${conversationId}`;
    let set = this.msgListeners.get(key);
    if (!set) {
      set = new Set();
      this.msgListeners.set(key, set);
    }
    set.add(onDelta);

    let first = true;
    const refresh = () => {
      const mode =
        first && (!options.hasLocalMessages || options.loadAllOnInit || options.loadAll)
          ? 'initial_window'
          : 'delta_append';
      first = false;
      this.pullIncremental(uid)
        .then(() => this.ensureChatHydrated(uid, conversationId))
        .then(() => this.emitChatMessagesUpdate(uid, conversationId, mode))
        .catch((err) => onError?.(err));
    };
    refresh();

    const unsubSse = defaultHeimSyncEchtzeitClient.abonniereImpulse(
      uid,
      (impuls) => {
        if (!impuls.conversationId || impuls.conversationId === conversationId) refresh();
      },
      () => refresh()
    );

    return () => {
      unsubSse();
      set?.delete(onDelta);
    };
  }

  public async fetchConversationMessagesDeltaOnce(
    uid: string,
    conversationId: string,
    options: { hasLocalMessages: boolean; loadAll?: boolean; forceInitialTail80?: boolean }
  ): Promise<ConversationMessagesDelta> {
    await this.pullIncremental(uid);
    await this.ensureChatHydrated(uid, conversationId);
    const { messages, removedIds } = await this.buildMessagesAndTombstones(uid, conversationId);
    return {
      mode:
        !options.hasLocalMessages || options.loadAll || options.forceInitialTail80
          ? 'initial_window'
          : 'delta_append',
      upserted: messages,
      removedIds,
      hasMoreOlder: false,
    };
  }

  public async fetchOlderConversationMessages(): Promise<{
    messages: ChatMessage[];
    hasMoreOlder: boolean;
  }> {
    return { messages: [], hasMoreOlder: false };
  }

  public async fetchAllRemainingOlderMessages(
    uid: string,
    conversationId: string
  ): Promise<ChatMessage[]> {
    return this.fetchConversationMessagesOnce(uid, conversationId);
  }

  public async fetchConversationMessagesOnce(
    uid: string,
    conversationId: string
  ): Promise<ChatMessage[]> {
    await this.pullIncremental(uid);
    await this.ensureChatHydrated(uid, conversationId);
    const { messages } = await this.buildMessagesAndTombstones(uid, conversationId);
    return messages;
  }

  private async patchChatMeta(
    uid: string,
    conversationId: string,
    mutator: (current: CloudConversationMeta) => ConversationSettingsPatch,
    deletedAtMs: number | null = null
  ): Promise<void> {
    await this.pullIncremental(uid);
    const mirror = this.getMirror(uid);
    const existingWire = mirror.chatWires.get(conversationId);
    const decoded = existingWire ? await this.mapper.decodeWireToChatMeta(existingWire) : null;
    const base: CloudConversationMeta = decoded ?? {
      id: conversationId,
      title: 'Chat',
      updatedAt: Date.now(),
      profileId: 'default',
      messageCount: 0,
    };
    const nextPatch = mutator(base);
    const merged: ConversationSettingsPatch = {
      title: base.title,
      profileId: base.profileId,
      modelOverride: base.modelOverride,
      temperatureOverride: base.temperatureOverride,
      numCtxOverride: base.numCtxOverride,
      thinkingMode: base.thinkingMode,
      workbenchLinked: base.workbenchLinked,
      workbenchId: base.workbenchId,
      workbenchBlockCount: base.workbenchBlockCount,
      workbenchSettings: base.workbenchSettings,
      memory: base.memory,
      category: base.category,
      messageCount: base.messageCount,
      pinned: base.pinned,
      archived: base.archived,
      archivedAt: base.archivedAt,
      lastMessagePreview: base.lastMessagePreview,
      hasImages: base.hasImages,
      hasDocuments: base.hasDocuments,
      ...nextPatch,
    };
    const now = Date.now();
    const wire = await this.mapper.encodeChatMetaToWire(uid, conversationId, merged, now, deletedAtMs);
    await this.transport.pushBatch({
      ownerId: uid,
      deviceId: this.getDeviceId(),
      chats: [wire],
    });
    mirror.chatWires.set(conversationId, wire);
    await this.emitIndexUpdate(uid);
  }

  public async saveTurnMessage(params: SaveTurnMessageParams): Promise<void> {
    const { uid, conversation, message } = params;
    const now = Date.now();
    const mirror = this.getMirror(uid);
    const targetOwner = this.resolveWriteOwner(uid, conversation.id);
    const chatWire = await this.mapper.encodeChatMetaToWire(targetOwner, conversation.id, conversation, now, null);
    const seq = typeof message.msgIndex === 'number' ? message.msgIndex : conversation.messageCount || 0;
    const blockWire = await this.mapper.encodeMessageToBlockWire(targetOwner, conversation.id, message, seq, null);
    await this.transport.pushBatch({
      ownerId: targetOwner,
      deviceId: this.getDeviceId(),
      chats: [chatWire],
      messageBlocks: [blockWire],
    });
    mirror.chatWires.set(conversation.id, chatWire);
    let bucket = mirror.blocksByChat.get(conversation.id);
    if (!bucket) {
      bucket = new Map();
      mirror.blocksByChat.set(conversation.id, bucket);
    }
    bucket.set(blockWire.id, blockWire);
  }

  public async togglePinConversation(uid: string, conversationId: string, pinned: boolean): Promise<void> {
    await this.patchChatMeta(uid, conversationId, () => ({ pinned }));
  }

  public async setConversationCategory(uid: string, conversationId: string, category?: string): Promise<void> {
    await this.patchChatMeta(uid, conversationId, () => ({ category: category || '' }));
  }

  public async batchSetConversationsCategory(
    uid: string,
    conversationIds: string[],
    category?: string
  ): Promise<void> {
    for (const id of conversationIds) {
      await this.setConversationCategory(uid, id, category);
    }
  }

  public async toggleArchiveConversation(
    uid: string,
    conversationId: string,
    archived: boolean,
    archivedAt: number
  ): Promise<void> {
    await this.patchChatMeta(uid, conversationId, () => ({ archived, archivedAt }));
  }

  public async renameConversation(
    uid: string,
    conversationId: string,
    title: string,
    profileId?: string
  ): Promise<void> {
    await this.patchChatMeta(uid, conversationId, (cur) => ({
      title,
      profileId: profileId ?? cur.profileId,
    }));
  }

  public async deleteMessages(
    uid: string,
    conversationId: string,
    messageIds: string[],
    nextMessageCount?: number
  ): Promise<void> {
    const now = Date.now();
    const mirror = this.getMirror(uid);
    let bucket = mirror.blocksByChat.get(conversationId);
    if (!bucket) {
      bucket = new Map();
      mirror.blocksByChat.set(conversationId, bucket);
    }
    const tombstones: BlockSyncMessageBlockWire[] = [];
    for (const msgId of messageIds) {
      const dummy: ChatMessage = { id: msgId, role: 'user', content: '', createdAt: now };
      const wire = await this.mapper.encodeMessageToBlockWire(uid, conversationId, dummy, 0, now);
      tombstones.push(wire);
      bucket.set(wire.id, wire);
    }
    if (tombstones.length > 0) {
      await this.transport.pushBatch({
        ownerId: uid,
        deviceId: this.getDeviceId(),
        messageBlocks: tombstones,
      });
    }
    if (typeof nextMessageCount === 'number') {
      await this.patchChatMeta(uid, conversationId, () => ({ messageCount: nextMessageCount }));
    }
  }

  public async deleteConversation(uid: string, conversationId: string): Promise<void> {
    const now = Date.now();
    await this.patchChatMeta(uid, conversationId, () => ({}), now);
  }

  public async saveConversationMemory(
    uid: string,
    conversationId: string,
    memory: ConversationMemory
  ): Promise<void> {
    await this.patchChatMeta(uid, conversationId, () => ({ memory }));
  }

  public async saveConversationSettings(
    uid: string,
    conversationId: string,
    settings: ConversationSettingsPatch
  ): Promise<void> {
    await this.patchChatMeta(uid, conversationId, () => settings);
  }

  public async uploadCompleteConversation(
    uid: string,
    conv: Conversation,
    messagesToUpload: ChatMessage[]
  ): Promise<void> {
    const now = Date.now();
    const mirror = this.getMirror(uid);
    const chatWire = await this.mapper.encodeChatMetaToWire(
      uid,
      conv.id,
      {
        title: conv.title,
        profileId: conv.profileId,
        modelOverride: conv.modelOverride,
        temperatureOverride: conv.temperatureOverride,
        numCtxOverride: conv.numCtxOverride,
        thinkingMode: conv.thinkingMode,
        workbenchLinked: conv.workbenchLinked,
        workbenchId: conv.workbenchId,
        workbenchBlockCount: conv.workbenchBlockCount,
        workbenchSettings: conv.workbenchSettings,
        memory: conv.memory,
        category: conv.category,
        messageCount: messagesToUpload.length,
        pinned: conv.pinned,
        archived: conv.archived,
        archivedAt: conv.archivedAt,
        lastMessagePreview: conv.lastMessagePreview,
      },
      now,
      null
    );

    const blocks: BlockSyncMessageBlockWire[] = [];
    for (let i = 0; i < messagesToUpload.length; i += 1) {
      blocks.push(
        await this.mapper.encodeMessageToBlockWire(uid, conv.id, messagesToUpload[i], i, null)
      );
    }

    await this.transport.pushBatch({
      ownerId: uid,
      deviceId: this.getDeviceId(),
      chats: [chatWire],
      messageBlocks: blocks.slice(0, 200),
    });
    for (let offset = 200; offset < blocks.length; offset += 200) {
      await this.transport.pushBatch({
        ownerId: uid,
        deviceId: this.getDeviceId(),
        messageBlocks: blocks.slice(offset, offset + 200),
      });
    }

    mirror.chatWires.set(conv.id, chatWire);
    let bucket = mirror.blocksByChat.get(conv.id);
    if (!bucket) {
      bucket = new Map();
      mirror.blocksByChat.set(conv.id, bucket);
    }
    for (const bw of blocks) bucket.set(bw.id, bw);
  }

  public async uploadOnDemandAttachments(params: {
    uid: string;
    conversationId: string;
    messageId: string;
    attachments: Attachment[];
  }): Promise<void> {
    const msgs = await this.fetchConversationMessagesOnce(params.uid, params.conversationId);
    const hit = msgs.find((m) => m.id === params.messageId);
    if (!hit) return;
    const updated: ChatMessage = { ...hit, attachments: params.attachments };
    const wire = await this.mapper.encodeMessageToBlockWire(
      params.uid,
      params.conversationId,
      updated,
      typeof hit.msgIndex === 'number' ? hit.msgIndex : 0,
      null
    );
    await this.transport.pushBatch({
      ownerId: params.uid,
      deviceId: this.getDeviceId(),
      messageBlocks: [wire],
    });
  }

  public async fetchAttachmentFromVault(
    params: FetchVaultAttachmentParams
  ): Promise<{ mimeType: string; dataBase64: string; name?: string } | null> {
    const msgs = await this.fetchConversationMessagesOnce(params.uid, params.conversationId);
    const candidates = params.messageId ? msgs.filter((m) => m.id === params.messageId) : msgs;
    for (const msg of candidates) {
      const att = msg.attachments?.find((a) => a.id === params.attachmentId);
      if (att && att.dataBase64) {
        return {
          mimeType: att.mimeType || 'application/octet-stream',
          dataBase64: att.dataBase64,
          name: att.name,
        };
      }
    }
    return null;
  }

  public async saveNotesTodoBoard(uid: string, rawJsonPayload: string, updatedAt: number): Promise<void> {
    const wire = await this.mapper.encodeBoardWire(uid, BOARD_SPECIAL_CHAT_ID, rawJsonPayload, updatedAt);
    await this.transport.pushBatch({ ownerId: uid, deviceId: this.getDeviceId(), chats: [wire] });
    this.getMirror(uid).chatWires.set(BOARD_SPECIAL_CHAT_ID, wire);
    this.cachedBoardUpdatedAt = wire.updatedAtMs;
  }

  public async fetchNotesTodoBoard(
    uid: string
  ): Promise<{ payload: string | null; locked: boolean; updatedAt: number }> {
    await this.pullIncremental(uid);
    const wire = this.getMirror(uid).chatWires.get(BOARD_SPECIAL_CHAT_ID);
    return this.mapper.decodeBoardWire(uid, wire, this.cachedBoardUpdatedAt);
  }
}
