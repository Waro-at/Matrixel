import type {
  ConversationSettingsPatch,
  FetchVaultAttachmentParams,
  IChatSyncProvider,
  SaveTurnMessageParams,
  SyncUnsubscribe,
} from './IChatSyncProvider';
import type { Attachment, ChatMessage, Conversation, ConversationMemory } from '../../types/chat';
import type { CloudConversationMeta, ConversationMessagesDelta } from '../chatSync';
import {
  batchSetConversationsCategoryInCloudSupabase,
  deleteConversationInCloudSupabase,
  deleteMessagesInCloudSupabase,
  fetchAllRemainingOlderMessagesSupabase,
  fetchAttachmentFromCloudVaultSupabase,
  fetchConversationMessagesDeltaOnceSupabase,
  fetchConversationMessagesOnceSupabase,
  fetchConversationsOnceSupabase,
  fetchNotesTodoBoardFromSupabase,
  fetchOlderConversationMessagesSupabase,
  invalidateSupabaseBoardSyncCache,
  renameConversationInCloudSupabase,
  saveConversationMemoryToCloudSupabase,
  saveConversationSettingsToCloudSupabase,
  saveNotesTodoBoardToSupabase,
  saveTurnMessageToCloudSupabase,
  setConversationCategoryInCloudSupabase,
  subscribeConversationMessagesSupabase,
  subscribeConversationsSupabase,
  toggleArchiveConversationInCloudSupabase,
  togglePinConversationInCloudSupabase,
  uploadCompleteConversationToSupabase,
  uploadOnDemandAttachmentsSupabase,
} from '../supabaseChatSync';

export class SupabaseExternalSyncProvider implements IChatSyncProvider {
  public readonly kind = 'external-supabase' as const;

  public isActiveForOwner(_uid: string): boolean {
    return false;
  }

  public wasConversationDeletedOnServer(
    _uid: string,
    _safeConvId: string,
    _localUpdatedAt: number
  ): boolean {
    return false;
  }

  public invalidateBoardCache(): void {
    invalidateSupabaseBoardSyncCache();
  }

  public fetchConversationsOnce(uid: string): Promise<CloudConversationMeta[]> {
    return fetchConversationsOnceSupabase(uid);
  }

  public subscribeConversations(
    uid: string,
    onUpdate: (
      items: CloudConversationMeta[],
      meta: { fromCache: boolean; hasPendingWrites: boolean }
    ) => void,
    onError?: (err: unknown) => void
  ): SyncUnsubscribe {
    return subscribeConversationsSupabase(
      uid,
      (items, meta) =>
        onUpdate(items, {
          fromCache: Boolean(meta?.fromCache),
          hasPendingWrites: false,
        }),
      onError
    );
  }

  public subscribeConversationMessages(
    uid: string,
    conversationId: string,
    options: { hasLocalMessages: boolean; initialPageSize?: number; loadAllOnInit?: boolean },
    onDelta: (delta: ConversationMessagesDelta) => void,
    onError?: (err: unknown) => void
  ): SyncUnsubscribe {
    return subscribeConversationMessagesSupabase(uid, conversationId, options, onDelta, onError);
  }

  public fetchConversationMessagesDeltaOnce(
    uid: string,
    conversationId: string,
    options: {
      hasLocalMessages: boolean;
      pageSize?: number;
      loadAll?: boolean;
      forceInitialTail80?: boolean;
    }
  ): Promise<ConversationMessagesDelta> {
    return fetchConversationMessagesDeltaOnceSupabase(uid, conversationId, options);
  }

  public fetchOlderConversationMessages(
    uid: string,
    conversationId: string,
    fallbackBeforeMs?: number,
    pageSize?: number
  ): Promise<{ messages: ChatMessage[]; hasMoreOlder: boolean }> {
    return fetchOlderConversationMessagesSupabase(uid, conversationId, fallbackBeforeMs, pageSize);
  }

  public fetchAllRemainingOlderMessages(
    uid: string,
    conversationId: string,
    fallbackBeforeMs?: number
  ): Promise<ChatMessage[]> {
    return fetchAllRemainingOlderMessagesSupabase(uid, conversationId, fallbackBeforeMs);
  }

  public fetchConversationMessagesOnce(
    uid: string,
    conversationId: string
  ): Promise<ChatMessage[]> {
    return fetchConversationMessagesOnceSupabase(uid, conversationId);
  }

  public saveTurnMessage(params: SaveTurnMessageParams): Promise<void> {
    return saveTurnMessageToCloudSupabase(params);
  }

  public togglePinConversation(uid: string, conversationId: string, pinned: boolean): Promise<void> {
    return togglePinConversationInCloudSupabase(uid, conversationId, pinned);
  }

  public setConversationCategory(
    uid: string,
    conversationId: string,
    category?: string
  ): Promise<void> {
    return setConversationCategoryInCloudSupabase(uid, conversationId, category);
  }

  public batchSetConversationsCategory(
    uid: string,
    conversationIds: string[],
    category?: string
  ): Promise<void> {
    return batchSetConversationsCategoryInCloudSupabase(uid, conversationIds, category);
  }

  public toggleArchiveConversation(
    uid: string,
    conversationId: string,
    archived: boolean,
    archivedAt: number
  ): Promise<void> {
    return toggleArchiveConversationInCloudSupabase(uid, conversationId, archived, archivedAt);
  }

  public renameConversation(
    uid: string,
    conversationId: string,
    title: string,
    profileId?: string
  ): Promise<void> {
    return renameConversationInCloudSupabase(uid, conversationId, title, profileId);
  }

  public deleteMessages(
    uid: string,
    conversationId: string,
    messageIds: string[],
    nextMessageCount?: number
  ): Promise<void> {
    return deleteMessagesInCloudSupabase(uid, conversationId, messageIds, nextMessageCount);
  }

  public deleteConversation(uid: string, conversationId: string): Promise<void> {
    return deleteConversationInCloudSupabase(uid, conversationId);
  }

  public saveConversationMemory(
    uid: string,
    conversationId: string,
    memory: ConversationMemory
  ): Promise<void> {
    return saveConversationMemoryToCloudSupabase(uid, conversationId, memory);
  }

  public saveConversationSettings(
    uid: string,
    conversationId: string,
    settings: ConversationSettingsPatch
  ): Promise<void> {
    return saveConversationSettingsToCloudSupabase(uid, conversationId, {
      ...settings,
      profileId: settings.profileId || 'default',
    });
  }

  public uploadCompleteConversation(
    uid: string,
    conv: Conversation,
    messagesToUpload: ChatMessage[]
  ): Promise<void> {
    return uploadCompleteConversationToSupabase(uid, conv, messagesToUpload);
  }

  public uploadOnDemandAttachments(params: {
    uid: string;
    conversationId: string;
    messageId: string;
    attachments: Attachment[];
  }): Promise<void> {
    return uploadOnDemandAttachmentsSupabase(params.uid, params.conversationId, params.attachments);
  }

  public fetchAttachmentFromVault(
    params: FetchVaultAttachmentParams
  ): Promise<{ mimeType: string; dataBase64: string; name?: string } | null> {
    return fetchAttachmentFromCloudVaultSupabase(params);
  }

  public saveNotesTodoBoard(
    uid: string,
    rawJsonPayload: string,
    updatedAt: number
  ): Promise<void> {
    return saveNotesTodoBoardToSupabase(uid, rawJsonPayload, updatedAt);
  }

  public fetchNotesTodoBoard(
    uid: string
  ): Promise<{ payload: string | null; locked: boolean; updatedAt: number }> {
    return fetchNotesTodoBoardFromSupabase(uid);
  }
}
