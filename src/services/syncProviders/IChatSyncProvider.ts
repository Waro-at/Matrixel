import type {
  Attachment,
  ChatMessage,
  Conversation,
  ConversationMemory,
  ConversationWorkbenchSettings,
  ThinkingMode,
} from '../../types/chat';
import type { CloudConversationMeta, ConversationMessagesDelta } from '../chatSync';

export type SyncUnsubscribe = () => void;

export interface SyncConnectionTestResult {
  ok: boolean;
  message: string;
  tablesReady?: boolean;
}

export interface SaveTurnMessageConversationInput {
  id: string;
  title: string;
  profileId: string;
  modelOverride?: string;
  temperatureOverride?: number;
  numCtxOverride?: number;
  thinkingMode?: ThinkingMode;
  memory?: ConversationMemory;
  category?: string;
  messageCount: number;
  hasImages?: boolean;
  hasDocuments?: boolean;
  _rawEncryptedTitle?: string;
  _rawEncryptedPreview?: string;
  _rawEncryptedMemory?: unknown;
}

export interface SaveTurnMessageParams {
  uid: string;
  conversation: SaveTurnMessageConversationInput;
  isNewConversation: boolean;
  message: ChatMessage;
  isNewMessage: boolean;
}

export interface ConversationSettingsPatch {
  title?: string;
  profileId?: string;
  modelOverride?: string;
  temperatureOverride?: number;
  numCtxOverride?: number;
  thinkingMode?: ThinkingMode;
  workbenchLinked?: boolean;
  workbenchId?: string;
  workbenchBlockCount?: number;
  workbenchSettings?: ConversationWorkbenchSettings;
  memory?: ConversationMemory;
  category?: string;
  messageCount?: number;
  pinned?: boolean;
  archived?: boolean;
  archivedAt?: number;
  lastMessagePreview?: string;
  hasImages?: boolean;
  hasDocuments?: boolean;
}

export interface FetchVaultAttachmentParams {
  uid: string;
  conversationId: string;
  attachmentId: string;
  messageId?: string;
}

export interface IChatSyncProvider {
  readonly kind: 'block-sync-v2' | 'external-supabase';

  isActiveForOwner(uid: string): boolean;
  wasConversationDeletedOnServer(uid: string, safeConvId: string, localUpdatedAt: number): boolean;
  invalidateBoardCache(): void;

  fetchConversationsOnce(uid: string): Promise<CloudConversationMeta[]>;
  subscribeConversations(
    uid: string,
    onUpdate: (
      items: CloudConversationMeta[],
      meta: { fromCache: boolean; hasPendingWrites: boolean }
    ) => void,
    onError?: (err: unknown) => void
  ): SyncUnsubscribe;

  subscribeConversationMessages(
    uid: string,
    conversationId: string,
    options: {
      hasLocalMessages: boolean;
      initialPageSize?: number;
      pageSize?: number;
      loadAllOnInit?: boolean;
      loadAll?: boolean;
    },
    onDelta: (delta: ConversationMessagesDelta) => void,
    onError?: (err: unknown) => void
  ): SyncUnsubscribe;

  fetchConversationMessagesDeltaOnce(
    uid: string,
    conversationId: string,
    options: {
      hasLocalMessages: boolean;
      pageSize?: number;
      loadAll?: boolean;
      forceInitialTail80?: boolean;
    }
  ): Promise<ConversationMessagesDelta>;

  fetchOlderConversationMessages(
    uid: string,
    conversationId: string,
    fallbackBeforeMs?: number,
    pageSize?: number
  ): Promise<{ messages: ChatMessage[]; hasMoreOlder: boolean }>;

  fetchAllRemainingOlderMessages(
    uid: string,
    conversationId: string,
    fallbackBeforeMs?: number
  ): Promise<ChatMessage[]>;

  fetchConversationMessagesOnce(uid: string, conversationId: string): Promise<ChatMessage[]>;

  saveTurnMessage(params: SaveTurnMessageParams): Promise<void>;
  togglePinConversation(uid: string, conversationId: string, pinned: boolean): Promise<void>;
  setConversationCategory(uid: string, conversationId: string, category?: string): Promise<void>;
  batchSetConversationsCategory(
    uid: string,
    conversationIds: string[],
    category?: string
  ): Promise<void>;
  toggleArchiveConversation(
    uid: string,
    conversationId: string,
    archived: boolean,
    archivedAt: number
  ): Promise<void>;
  renameConversation(
    uid: string,
    conversationId: string,
    title: string,
    profileId?: string
  ): Promise<void>;
  deleteMessages(
    uid: string,
    conversationId: string,
    messageIds: string[],
    nextMessageCount?: number
  ): Promise<void>;
  deleteConversation(uid: string, conversationId: string): Promise<void>;
  saveConversationMemory(
    uid: string,
    conversationId: string,
    memory: ConversationMemory
  ): Promise<void>;
  saveConversationSettings(
    uid: string,
    conversationId: string,
    settings: ConversationSettingsPatch
  ): Promise<void>;
  uploadCompleteConversation(
    uid: string,
    conv: Conversation,
    messagesToUpload: ChatMessage[]
  ): Promise<void>;
  uploadOnDemandAttachments(params: {
    uid: string;
    conversationId: string;
    messageId: string;
    attachments: Attachment[];
  }): Promise<void>;
  fetchAttachmentFromVault(
    params: FetchVaultAttachmentParams
  ): Promise<{ mimeType: string; dataBase64: string; name?: string } | null>;
  saveNotesTodoBoard(uid: string, rawJsonPayload: string, updatedAt: number): Promise<void>;
  fetchNotesTodoBoard(
    uid: string
  ): Promise<{ payload: string | null; locked: boolean; updatedAt: number }>;
}
