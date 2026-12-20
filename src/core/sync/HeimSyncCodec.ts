import type {
  Attachment,
  ChatMessage,
  ConversationMemory,
  MessageMetrics,
  ThinkingMode,
  ConversationWorkbenchSettings,
} from '../../types/chat';
import { SyncKeyRing, SYNC_E2EE_PREFIX } from './SyncKeyRing';
import { isSyncLockedPlaceholder } from './SyncReconciler';
import { defaultSyncRoomPolicy, SyncRoomPolicy } from './SyncRoomPolicy';
import type { ConvHeader } from './SyncTypes';

export interface HeimSyncConversationRow {
  id: string;
  owner_id: string;
  title?: string | null;
  model?: string | null;
  updated_at?: number | string | null;
  memory_state?: unknown;
  data?: Record<string, unknown> | null;
  server_seq?: number;
}

export interface HeimSyncMessageRow {
  id: string;
  conversation_id: string;
  owner_id: string;
  role?: string | null;
  content?: string | null;
  timestamp?: number | string | null;
  sender_name?: string | null;
  sender_avatar?: string | null;
  model_name?: string | null;
  data?: Record<string, unknown> | null;
  server_seq?: number;
}

function toMs(val: unknown, fallback = Date.now()): number {
  const n = Number(val);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export function isReservedSystemRowId(id: string): boolean {
  return (
    !id ||
    id === 'matrixel_notes_todo_board_v2' ||
    id === '__matrixel_notes_todo_board_v1__' ||
    id.startsWith('__wb_vault__') ||
    id.startsWith('__img_vault__')
  );
}

/**
 * Übersetzt ConvHeader & ChatMessage verlustfrei in die Pi-/Supabase-Tabellenstruktur
 * und entschlüsselt mit dem jeweils passenden Raum-Schlüssel aus dem SyncKeyRing.
 */
export class HeimSyncCodec {
  constructor(
    private readonly keyRing: SyncKeyRing,
    private readonly roomPolicy: SyncRoomPolicy = defaultSyncRoomPolicy
  ) {}

  public async encodeHeader(
    header: ConvHeader,
    ownerId: string
  ): Promise<HeimSyncConversationRow | null> {
    if (isReservedSystemRowId(header.id)) return null;
    const scope = header.roomScope;

    const titleLocked = isSyncLockedPlaceholder(header.title);
    const encTitle =
      titleLocked && header._rawEncryptedTitle
        ? header._rawEncryptedTitle
        : titleLocked
        ? undefined
        : await this.keyRing.encryptTextForScope((header.title || 'Chat').slice(0, 300), scope);

    if (encTitle === undefined) return null;

    const previewLocked = isSyncLockedPlaceholder(header.lastMessagePreview);
    const encPreview =
      previewLocked && header._rawEncryptedPreview
        ? header._rawEncryptedPreview
        : !previewLocked && header.lastMessagePreview
        ? await this.keyRing.encryptTextForScope(header.lastMessagePreview.slice(0, 320), scope)
        : undefined;

    let encMemory: unknown = undefined;
    if (header.memory) {
      const memLocked =
        isSyncLockedPlaceholder(header.memory.styleAndFacts) ||
        header.memory.summaryBlocks?.some((b) => isSyncLockedPlaceholder(b.text));
      if (!memLocked) {
        encMemory = await this.keyRing.encryptJsonForScope(header.memory, scope);
      } else if (header._rawEncryptedMemory !== undefined) {
        encMemory = header._rawEncryptedMemory;
      }
    } else if (header._rawEncryptedMemory !== undefined) {
      encMemory = header._rawEncryptedMemory;
    }

    const profileId = header.profileId || 'gemini-cloud';
    const data: Record<string, unknown> = {
      profileId,
      messageCount: Math.max(0, Math.floor(header.messageCount || 0)),
      pinned: Boolean(header.pinned),
      archived: Boolean(header.archived),
      ...(header.modelOverride ? { modelOverride: header.modelOverride } : {}),
      ...(typeof header.temperatureOverride === 'number'
        ? { temperatureOverride: header.temperatureOverride }
        : {}),
      ...(typeof header.numCtxOverride === 'number'
        ? { numCtxOverride: header.numCtxOverride }
        : {}),
      ...(header.thinkingMode ? { thinkingMode: header.thinkingMode } : {}),
      ...(typeof header.workbenchLinked === 'boolean'
        ? { workbenchLinked: header.workbenchLinked }
        : {}),
      ...(header.workbenchId ? { workbenchId: header.workbenchId } : {}),
      ...(typeof header.workbenchBlockCount === 'number'
        ? { workbenchBlockCount: header.workbenchBlockCount }
        : {}),
      ...(header.workbenchSettings ? { workbenchSettings: header.workbenchSettings } : {}),
      ...(header.conferenceRoomCode ? { conferenceRoomCode: header.conferenceRoomCode } : {}),
      ...(header.category ? { category: header.category } : {}),
      ...(typeof header.archivedAt === 'number' ? { archivedAt: header.archivedAt } : {}),
      ...(typeof header.hasImages === 'boolean' ? { hasImages: header.hasImages } : {}),
      ...(typeof header.hasDocuments === 'boolean' ? { hasDocuments: header.hasDocuments } : {}),
      ...(encPreview ? { lastMessagePreview: encPreview } : {}),
    };

    return {
      id: header.id,
      owner_id: ownerId,
      title: encTitle,
      model: header.modelOverride || profileId,
      updated_at: header.updatedAt || Date.now(),
      ...(encMemory !== undefined ? { memory_state: encMemory } : {}),
      data,
    };
  }

  public async decodeHeader(row: HeimSyncConversationRow): Promise<ConvHeader | null> {
    const id = String(row.id || '');
    if (isReservedSystemRowId(id)) return null;
    const ownerId = String(row.owner_id || '');
    const roomScope = this.roomPolicy.leiteScopeAusOwnerUidAb(ownerId);
    const data = row.data && typeof row.data === 'object' ? row.data : {};

    const titleRes =
      typeof row.title === 'string' && row.title
        ? await this.keyRing.decryptTextForScope(row.title, roomScope)
        : { text: 'Chat', locked: false };

    const previewRes =
      typeof data.lastMessagePreview === 'string' && data.lastMessagePreview
        ? await this.keyRing.decryptTextForScope(data.lastMessagePreview, roomScope)
        : { text: '', locked: false };

    let memory: ConversationMemory | undefined = undefined;
    let rawEncMem: unknown = undefined;
    if (row.memory_state !== undefined && row.memory_state !== null) {
      const memRes = await this.keyRing.decryptJsonForScope<ConversationMemory | undefined>(
        row.memory_state,
        roomScope,
        undefined
      );
      if (memRes.locked) {
        rawEncMem = memRes.rawEncrypted;
      } else if (memRes.value && typeof memRes.value === 'object') {
        memory = memRes.value;
      }
    }

    const profileId = typeof data.profileId === 'string' ? data.profileId : 'gemini-cloud';
    const modelOverride =
      typeof data.modelOverride === 'string'
        ? data.modelOverride
        : typeof row.model === 'string' && row.model !== profileId
        ? row.model
        : undefined;

    return {
      id,
      title: titleRes.text || 'Chat',
      roomScope,
      syncOwnerUid: ownerId || undefined,
      updatedAt: toMs(row.updated_at),
      profileId,
      modelOverride,
      temperatureOverride:
        typeof data.temperatureOverride === 'number' ? data.temperatureOverride : undefined,
      numCtxOverride: typeof data.numCtxOverride === 'number' ? data.numCtxOverride : undefined,
      thinkingMode:
        typeof data.thinkingMode === 'string' ? (data.thinkingMode as ThinkingMode) : undefined,
      workbenchLinked:
        typeof data.workbenchLinked === 'boolean' ? data.workbenchLinked : undefined,
      workbenchId: typeof data.workbenchId === 'string' ? data.workbenchId : undefined,
      workbenchBlockCount:
        typeof data.workbenchBlockCount === 'number' ? data.workbenchBlockCount : undefined,
      workbenchSettings:
        data.workbenchSettings && typeof data.workbenchSettings === 'object'
          ? (data.workbenchSettings as ConversationWorkbenchSettings)
          : undefined,
      conferenceRoomCode:
        typeof data.conferenceRoomCode === 'string' ? data.conferenceRoomCode : undefined,
      memory,
      lastMessagePreview: previewRes.text || undefined,
      messageCount: typeof data.messageCount === 'number' ? data.messageCount : 0,
      pinned: typeof data.pinned === 'boolean' ? data.pinned : false,
      category: typeof data.category === 'string' && data.category ? data.category : undefined,
      archived: typeof data.archived === 'boolean' ? data.archived : false,
      archivedAt: typeof data.archivedAt === 'number' ? data.archivedAt : undefined,
      hasImages: typeof data.hasImages === 'boolean' ? data.hasImages : undefined,
      hasDocuments: typeof data.hasDocuments === 'boolean' ? data.hasDocuments : undefined,
      ...(titleRes.locked && titleRes.rawEncrypted
        ? { _rawEncryptedTitle: titleRes.rawEncrypted }
        : {}),
      ...(previewRes.locked && previewRes.rawEncrypted
        ? { _rawEncryptedPreview: previewRes.rawEncrypted }
        : {}),
      ...(rawEncMem !== undefined ? { _rawEncryptedMemory: rawEncMem } : {}),
    };
  }

  public async encodeMessage(
    msg: ChatMessage,
    convId: string,
    ownerId: string
  ): Promise<HeimSyncMessageRow | null> {
    const scope = this.roomPolicy.leiteScopeAusOwnerUidAb(ownerId);
    const rawContent = msg.content || '';
    const contentLocked = isSyncLockedPlaceholder(rawContent);
    if (contentLocked && !msg._rawEncryptedContent) {
      return null;
    }

    const encContent =
      contentLocked && msg._rawEncryptedContent
        ? msg._rawEncryptedContent
        : rawContent.startsWith(SYNC_E2EE_PREFIX)
        ? rawContent
        : await this.keyRing.encryptTextForScope(rawContent, scope);

    const encThinking =
      msg.thinking && !isSyncLockedPlaceholder(msg.thinking)
        ? await this.keyRing.encryptTextForScope(msg.thinking, scope)
        : msg._rawEncryptedThinking;

    let encAttachments: unknown = undefined;
    if (Array.isArray(msg.attachments) && msg.attachments.length > 0) {
      encAttachments = await this.keyRing.encryptJsonForScope(msg.attachments, scope);
    } else if (msg._rawEncryptedAttachments !== undefined) {
      encAttachments = msg._rawEncryptedAttachments;
    }

    const tsMs = msg.createdAt || Date.now();
    const data: Record<string, unknown> = {
      type: msg.type === 'system_notice' ? 'system_notice' : 'chat',
      sortOrder: tsMs,
      ...(typeof msg.msgIndex === 'number' ? { msgIndex: msg.msgIndex } : {}),
      ...(msg.modelLabel ? { modelLabel: msg.modelLabel } : {}),
      ...(msg.modelProvider ? { modelProvider: msg.modelProvider } : {}),
      ...(typeof msg.isError === 'boolean' ? { isError: msg.isError } : {}),
      ...(msg.metrics ? { metrics: msg.metrics } : {}),
      ...(msg.recalledRange ? { recalledRange: msg.recalledRange } : {}),
      ...(encThinking ? { thinking: encThinking } : {}),
      ...(encAttachments !== undefined ? { attachments: encAttachments } : {}),
    };

    return {
      id: msg.id,
      conversation_id: convId,
      owner_id: ownerId,
      role: msg.role,
      content: encContent,
      timestamp: tsMs,
      sender_name: msg.senderName ?? null,
      sender_avatar: msg.senderAvatar ?? null,
      model_name: msg.modelName ?? null,
      data,
    };
  }

  public async decodeMessage(row: HeimSyncMessageRow): Promise<ChatMessage> {
    const ownerId = String(row.owner_id || '');
    const scope = this.roomPolicy.leiteScopeAusOwnerUidAb(ownerId);
    const data = row.data && typeof row.data === 'object' ? row.data : {};

    const contentRes =
      typeof row.content === 'string' && row.content
        ? await this.keyRing.decryptTextForScope(row.content, scope)
        : { text: '', locked: false };

    let attachments: Attachment[] | undefined = undefined;
    let rawEncAtts: unknown = undefined;
    if (data.attachments !== undefined && data.attachments !== null) {
      const attRes = await this.keyRing.decryptJsonForScope<Attachment[] | undefined>(
        data.attachments,
        scope,
        undefined
      );
      if (attRes.locked) {
        rawEncAtts = attRes.rawEncrypted;
      } else if (Array.isArray(attRes.value)) {
        attachments = attRes.value;
      }
    }

    let thinking: string | undefined = undefined;
    let rawEncThinking: string | undefined = undefined;
    if (typeof data.thinking === 'string' && data.thinking) {
      const thRes = await this.keyRing.decryptTextForScope(data.thinking, scope);
      thinking = thRes.text;
      if (thRes.locked && thRes.rawEncrypted) rawEncThinking = thRes.rawEncrypted;
    }

    return {
      id: String(row.id || ''),
      role: row.role === 'assistant' ? 'assistant' : 'user',
      type: data.type === 'system_notice' ? 'system_notice' : 'chat',
      msgIndex: typeof data.msgIndex === 'number' ? data.msgIndex : undefined,
      content: contentRes.text,
      thinking,
      modelLabel: typeof data.modelLabel === 'string' ? data.modelLabel : undefined,
      senderName: typeof row.sender_name === 'string' ? row.sender_name : undefined,
      senderAvatar: typeof row.sender_avatar === 'string' ? row.sender_avatar : undefined,
      modelProvider: typeof data.modelProvider === 'string' ? data.modelProvider : undefined,
      modelName: typeof row.model_name === 'string' ? row.model_name : undefined,
      isError: typeof data.isError === 'boolean' ? data.isError : undefined,
      createdAt: toMs(row.timestamp),
      metrics: data.metrics as MessageMetrics | undefined,
      attachments,
      ...(contentRes.locked && contentRes.rawEncrypted
        ? { _rawEncryptedContent: contentRes.rawEncrypted }
        : {}),
      ...(rawEncThinking ? { _rawEncryptedThinking: rawEncThinking } : {}),
      ...(rawEncAtts !== undefined ? { _rawEncryptedAttachments: rawEncAtts } : {}),
    };
  }
}
