import type {
  ChatMessage,
  Conversation,
  ConversationMemory,
  ThinkingMode,
  ConversationWorkbenchSettings,
} from '../../types/chat';

export type SyncRoomScope = 'shared' | `personal:${string}` | 'local-only';

export type BodyLoadState = 'unloaded' | 'loading' | 'ready';

/**
 * Physisch von messages[] getrennte Kopfdaten eines Chats.
 * Ein Header-Update kann technisch niemals Nachrichten überschreiben oder leeren.
 */
export interface ConvHeader {
  id: string;
  title: string;
  roomScope: SyncRoomScope;
  syncOwnerUid?: string;
  updatedAt: number;
  profileId: string;
  modelOverride?: string;
  temperatureOverride?: number;
  numCtxOverride?: number;
  thinkingMode?: ThinkingMode;
  workbenchLinked?: boolean;
  workbenchId?: string;
  workbenchBlockCount?: number;
  workbenchSettings?: ConversationWorkbenchSettings;
  conferenceRoomCode?: string;
  memory?: ConversationMemory;
  lastMessagePreview?: string;
  messageCount: number;
  pinned?: boolean;
  category?: string;
  archived?: boolean;
  archivedAt?: number;
  hasImages?: boolean;
  hasDocuments?: boolean;
  _rawEncryptedTitle?: string;
  _rawEncryptedPreview?: string;
  _rawEncryptedMemory?: unknown;
}

export interface ConvBodyRecord {
  convId: string;
  state: BodyLoadState;
  messages: ChatMessage[];
  loadedAt: number;
}

export interface SyncTombstoneRecord {
  id: string;
  ownerId: string;
  table: 'conversations' | 'messages';
  conversationId?: string;
  deletedAt: number;
  serverSeq?: number;
}

export type SyncOutboxEntry =
  | {
      opId: string;
      kind: 'UPSERT_HEADER';
      ownerId: string;
      convId: string;
      queuedAt: number;
      attempts: number;
    }
  | {
      opId: string;
      kind: 'UPSERT_MESSAGES';
      ownerId: string;
      convId: string;
      messageIds: string[];
      queuedAt: number;
      attempts: number;
    }
  | {
      opId: string;
      kind: 'DELETE_TOMBSTONE';
      ownerId: string;
      table: 'conversations' | 'messages';
      targetId: string;
      conversationId?: string;
      deletedAt: number;
      queuedAt: number;
      attempts: number;
    };

export interface DecodedSyncDelta {
  ownerId: string;
  sinceSeq: number;
  nextSeq: number;
  currentSeq: number;
  hasMore: boolean;
  fullResyncRequired: boolean;
  headers: ConvHeader[];
  messagesByConv: Map<string, ChatMessage[]>;
  tombstones: SyncTombstoneRecord[];
}

export interface SyncJournalState {
  cursorsByOwner: Record<string, number>;
  outbox: SyncOutboxEntry[];
  tombstones: SyncTombstoneRecord[];
}

export interface LocalVaultBootstrapResult {
  conversations: Conversation[];
  activeConvId: string | null;
}

/**
 * Einheitlicher Port für PC-SSD (/api/local-vault/v2), Android-APK (IndexedDB v2) und Tests.
 */
export interface ILocalVaultPort {
  loadBootstrap(preferredActiveId?: string | null): Promise<LocalVaultBootstrapResult | null>;
  loadChatMessages(convId: string): Promise<Conversation | null>;
  saveConversationsSnapshot(conversations: Conversation[], activeConvId: string | null): Promise<void>;
  deleteConversationFromVault(convId: string): Promise<void>;
  loadSyncJournal(): Promise<SyncJournalState>;
  saveSyncJournal(state: SyncJournalState): Promise<void>;
}
