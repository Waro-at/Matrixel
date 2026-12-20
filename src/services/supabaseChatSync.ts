import { getSupabaseClient } from '../supabase';
import { defaultHeimSyncEchtzeitClient } from './heimSync/HeimSyncEchtzeitClient';
import { defaultHeimSyncDeltaCache } from '../core/sync/HeimSyncDeltaCache';
import { subscribeE2EEConfigChange } from './cryptoService';

subscribeE2EEConfigChange(() => defaultHeimSyncDeltaCache.resetAll());
import type {
  Attachment,
  ChatMessage,
  Conversation,
  ConversationMemory,
  MessageMetrics,
  ThinkingMode,
} from '../types/chat';
import {
  clearConversationSyncWatermark,
  getConversationSyncWatermark,
  INITIAL_MESSAGE_PAGE_SIZE,
  isLoadLimit30Enabled,
  isValidThinkingMode,
  makeLastMessagePreview,
  MAX_MESSAGE_CONTENT_LEN,
  MAX_TITLE_LEN,
  measureUtf8Bytes,
  parseMemory,
  parseRecalledRange,
  prepareAttachmentsForSync,
  sanitizeCategory,
  sanitizeMemory,
  sanitizeMetrics,
  sanitizeRecalledRange,
  toSafeFirestoreId,
  truncateUtf8,
  updateConversationSyncWatermark,
  type CloudConversationMeta,
  type ConversationMessagesDelta,
  type SyncAttachmentPayload,
} from './chatSyncUtils';
import {
  decryptAttachmentsWithStatusAsync,
  decryptMemoryWithStatusAsync,
  decryptTextWithStatusAsync,
  E2EE_PREFIX,
  encryptJsonIfActive,
  encryptTextIfActive,
  hasEncryptedOrLockedPrefix,
  isE2EEActive,
  isE2EEEncryptedValue,
  isE2EELockedPlaceholder,
} from './cryptoService';

interface SupabaseConversationRow {
  id: string;
  owner_id: string;
  title?: string | null;
  model?: string | null;
  updated_at?: number | string | null;
  memory_state?: unknown;
  data?: Record<string, unknown> | null;
}

interface SupabaseMessageRow {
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
}

// Cache of conversation `data` JSONB objects so partial updates preserve sibling fields without extra reads
const knownConvDataCache = new Map<string, Record<string, unknown>>();

function convCacheKey(uid: string, safeConvId: string): string {
  return `${uid}:${safeConvId}`;
}

function toNumberMs(val: unknown, fallback = Date.now()): number {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim()) {
    const n = Number(val);
    if (Number.isFinite(n)) return n;
  }
  return fallback;
}

async function mapSupabaseConversationRowAsync(
  row: SupabaseConversationRow
): Promise<CloudConversationMeta> {
  const data = row.data && typeof row.data === 'object' ? row.data : {};
  knownConvDataCache.set(convCacheKey(row.owner_id, row.id), data);

  const rawCategory =
    typeof data.category === 'string' ? data.category.trim().slice(0, 48) : '';
  const modelField = typeof row.model === 'string' ? row.model : undefined;
  const modelOverride =
    typeof data.modelOverride === 'string'
      ? data.modelOverride
      : modelField && modelField !== data.profileId
      ? modelField
      : undefined;

  const titleRes =
    typeof row.title === 'string' && row.title
      ? await decryptTextWithStatusAsync(row.title)
      : { text: 'Chat', locked: false };
  const memRes =
    row.memory_state !== undefined && row.memory_state !== null
      ? await decryptMemoryWithStatusAsync(row.memory_state)
      : { memory: undefined, locked: false };
  const previewRes: { text?: string; locked: boolean; rawEncrypted?: string } =
    typeof data.lastMessagePreview === 'string' && data.lastMessagePreview
      ? await decryptTextWithStatusAsync(data.lastMessagePreview)
      : { text: undefined, locked: false };

  return {
    id: row.id,
    title: titleRes.text || 'Chat',
    updatedAt: toNumberMs(row.updated_at, Date.now()),
    profileId: typeof data.profileId === 'string' ? data.profileId : 'gemini-cloud',
    modelOverride,
    temperatureOverride:
      typeof data.temperatureOverride === 'number' ? data.temperatureOverride : undefined,
    numCtxOverride:
      typeof data.numCtxOverride === 'number' && Number.isFinite(data.numCtxOverride)
        ? Math.max(0, Math.min(2097152, Math.floor(data.numCtxOverride)))
        : undefined,
    thinkingMode: isValidThinkingMode(data.thinkingMode) ? data.thinkingMode : undefined,
    workbenchLinked: typeof data.workbenchLinked === 'boolean' ? data.workbenchLinked : undefined,
    workbenchId: typeof data.workbenchId === 'string' ? data.workbenchId : undefined,
    workbenchBlockCount: typeof data.workbenchBlockCount === 'number' ? data.workbenchBlockCount : undefined,
    workbenchSettings: data.workbenchSettings && typeof data.workbenchSettings === 'object' ? data.workbenchSettings as import('../types/chat').ConversationWorkbenchSettings | undefined : undefined,
    memory: memRes.memory,
    lastMessagePreview: previewRes.text,
    messageCount: typeof data.messageCount === 'number' ? data.messageCount : 0,
    pinned: typeof data.pinned === 'boolean' ? data.pinned : false,
    category: rawCategory || undefined,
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
    ...(memRes.locked && memRes.rawEncrypted !== undefined
      ? { _rawEncryptedMemory: memRes.rawEncrypted }
      : {}),
  };
}

async function mapSupabaseMessageRowAsync(row: SupabaseMessageRow): Promise<
  ChatMessage & {
    _sortOrder: number;
    _tsMs: number;
  }
> {
  const data = row.data && typeof row.data === 'object' ? row.data : {};
  const attRes =
    data.attachments !== undefined && data.attachments !== null
      ? await decryptAttachmentsWithStatusAsync(data.attachments)
      : { attachments: undefined, locked: false };

  const contentRes =
    typeof row.content === 'string' && row.content
      ? await decryptTextWithStatusAsync(row.content)
      : { text: '', locked: false };

  const tsMs = toNumberMs(row.timestamp, Date.now());
  const sortOrder = typeof data.sortOrder === 'number' ? data.sortOrder : tsMs;

  const mapped: ChatMessage & {
    _sortOrder: number;
    _tsMs: number;
    thinking?: string;
  } = {
    id: row.id,
    role: row.role === 'assistant' ? 'assistant' : 'user',
    type: data.type === 'system_notice' ? 'system_notice' : 'chat',
    msgIndex: typeof data.msgIndex === 'number' ? data.msgIndex : undefined,
    content: contentRes.text,
    modelLabel: typeof data.modelLabel === 'string' ? data.modelLabel : undefined,
    senderName: typeof row.sender_name === 'string' ? row.sender_name : undefined,
    senderAvatar: typeof row.sender_avatar === 'string' ? row.sender_avatar : undefined,
    modelProvider: typeof data.modelProvider === 'string' ? data.modelProvider : undefined,
    modelName: typeof row.model_name === 'string' ? row.model_name : undefined,
    isError: typeof data.isError === 'boolean' ? data.isError : undefined,
    createdAt: tsMs,
    metrics: data.metrics as MessageMetrics | undefined,
    recalledRange: parseRecalledRange(data.recalledRange),
    attachments: Array.isArray(attRes.attachments) ? attRes.attachments : undefined,
    _sortOrder: sortOrder,
    _tsMs: tsMs,
    ...(contentRes.locked && contentRes.rawEncrypted
      ? { _rawEncryptedContent: contentRes.rawEncrypted }
      : {}),
    ...(attRes.locked && attRes.rawEncrypted !== undefined
      ? { _rawEncryptedAttachments: attRes.rawEncrypted }
      : {}),
  };

  if (typeof data.thinking === 'string' && data.thinking) {
    const thinkingRes = await decryptTextWithStatusAsync(data.thinking);
    mapped.thinking = thinkingRes.text;
    if (thinkingRes.locked && thinkingRes.rawEncrypted) {
      mapped._rawEncryptedThinking = thinkingRes.rawEncrypted;
    }
  }

  return mapped;
}

function compareMappedMessagesAsc(
  a: ChatMessage & { _sortOrder: number },
  b: ChatMessage & { _sortOrder: number }
): number {
  const orderDiff = a._sortOrder - b._sortOrder;
  if (orderDiff !== 0) return orderDiff;
  const aIdx = typeof a.msgIndex === 'number' ? a.msgIndex : Number.MAX_SAFE_INTEGER;
  const bIdx = typeof b.msgIndex === 'number' ? b.msgIndex : Number.MAX_SAFE_INTEGER;
  if (aIdx !== bIdx) return aIdx - bIdx;
  if (a.role !== b.role) return a.role === 'user' ? -1 : 1;
  return a.id.localeCompare(b.id);
}

function stripSupabaseInternalFields(
  items: Array<ChatMessage & { _sortOrder: number; _tsMs: number }>
): ChatMessage[] {
  return items.map(({ _sortOrder: _so, _tsMs: _ts, ...msg }) => msg);
}

function requireSupabase() {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Supabase URL und Anon Key sind nicht konfiguriert.');
  }
  return client;
}

function formatSupabaseError(error: { message?: string; code?: string; details?: string }): Error {
  const code = error.code || '';
  const msg = error.message || 'Supabase-Fehler';
  if (code === '42P01' || code === 'PGRST205') {
    return new Error(
      'Supabase-Tabellen „conversations“ / „messages“ fehlen noch. Bitte das SQL-Setup aus den Einstellungen ausführen.'
    );
  }
  if (code === '42501') {
    return new Error(
      'Supabase-Zugriff verweigert (RLS-Policy). Bitte anmelden oder SQL-Policies prüfen.'
    );
  }
  return new Error(code ? `${msg} (${code})` : msg);
}

async function readOrGetCachedConvData(
  uid: string,
  safeConvId: string
): Promise<Record<string, unknown>> {
  const key = convCacheKey(uid, safeConvId);
  const cached = knownConvDataCache.get(key);
  if (cached) return { ...cached };
  const client = requireSupabase();
  const { data } = await client
    .from('conversations')
    .select('data')
    .eq('id', safeConvId)
    .eq('owner_id', uid)
    .maybeSingle();
  const existingData =
    data?.data && typeof data.data === 'object' ? (data.data as Record<string, unknown>) : {};
  knownConvDataCache.set(key, existingData);
  return { ...existingData };
}

export async function fetchConversationsOnceSupabase(
  uid: string
): Promise<CloudConversationMeta[]> {
  const client = getSupabaseClient();
  if (!client) return [];

  const heimDeltaRows = await defaultHeimSyncDeltaCache
    .pullConversationsIncremental(uid)
    .catch(() => null);
  if (heimDeltaRows !== null) {
    return Promise.all(
      (heimDeltaRows as SupabaseConversationRow[])
        .filter(
          (row) =>
            !String(row.id || '').startsWith('__wb_vault__') &&
            !String(row.id || '').startsWith('__img_vault__') &&
            row.id !== 'matrixel_notes_todo_board_v2' &&
            row.id !== '__matrixel_notes_todo_board_v1__'
        )
        .map((row) => mapSupabaseConversationRowAsync(row))
    );
  }

  const { data, error } = await client
    .from('conversations')
    .select('*')
    .eq('owner_id', uid)
    .neq('id', 'matrixel_notes_todo_board_v2')
    .neq('id', '__matrixel_notes_todo_board_v1__')
    .not('id', 'like', '__wb_vault__%')
    .not('id', 'like', '__img_vault__%')
    .order('updated_at', { ascending: false });

  if (error) {
    throw formatSupabaseError(error);
  }

  return Promise.all(
    ((data ?? []) as SupabaseConversationRow[])
      .filter((row) => !String(row.id || "").startsWith("__wb_vault__") && !String(row.id || "").startsWith("__img_vault__") && row.id !== "matrixel_notes_todo_board_v2" && row.id !== "__matrixel_notes_todo_board_v1__")
      .map((row) => mapSupabaseConversationRowAsync(row))
  );
}

export function subscribeConversationsSupabase(
  uid: string,
  onUpdate: (items: CloudConversationMeta[], meta?: { fromCache: boolean }) => void,
  onError?: (err: unknown) => void
): () => void {
  const client = getSupabaseClient();
  if (!client) return () => {};

  let disposed = false;
  const itemsById = new Map<string, CloudConversationMeta>();
  let eventChain = Promise.resolve();

  const emitSorted = () => {
    if (disposed) return;
    const sorted = Array.from(itemsById.values()).sort((a, b) => b.updatedAt - a.updatedAt);
    onUpdate(sorted, { fromCache: false });
  };

  void fetchConversationsOnceSupabase(uid)
    .then((list) => {
      if (disposed) return;
      itemsById.clear();
      for (const item of list) {
        itemsById.set(item.id, item);
      }
      emitSorted();
    })
    .catch((err) => {
      if (!disposed) onError?.(err);
    });

  if (defaultHeimSyncEchtzeitClient.istLokalerHeimSyncEndpunkt()) {
    const ladeListeFrisch = () => {
      if (disposed) return;
      eventChain = eventChain
        .then(async () => {
          const list = await fetchConversationsOnceSupabase(uid);
          if (disposed) return;
          itemsById.clear();
          for (const item of list) {
            itemsById.set(item.id, item);
          }
          emitSorted();
        })
        .catch((err) => {
          if (!disposed) onError?.(err);
        });
    };

    const unsubHeim = defaultHeimSyncEchtzeitClient.abonniereImpulse(
      uid,
      (impuls) => {
        if (disposed || impuls.table !== 'conversations') return;
        if (impuls.id === 'matrixel_notes_todo_board_v2') {
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('matrixel:notes-todo-cloud-ping'));
          }
          return;
        }
        if (
          impuls.id === '__matrixel_notes_todo_board_v1__' ||
          impuls.id.startsWith('__wb_vault__') ||
          impuls.id.startsWith('__img_vault__')
        ) {
          return;
        }
        if (impuls.eventType === 'DELETE') {
          if (itemsById.delete(impuls.id)) {
            clearConversationSyncWatermark(uid, impuls.id, 'supabase');
            emitSorted();
          }
          return;
        }
        ladeListeFrisch();
      },
      ladeListeFrisch
    );

    return () => {
      disposed = true;
      unsubHeim();
    };
  }

  const channelName = `matrixel-sync-convs-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const channel = client
    .channel(channelName)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'conversations',
        filter: `owner_id=eq.${uid}`,
      },
      (payload) => {
        if (disposed) return;
        eventChain = eventChain
          .then(async () => {
            if (disposed) return;
            if (payload.eventType === 'DELETE') {
              const oldId = (payload.old as { id?: unknown } | null)?.id;
              if (typeof oldId === 'string' && itemsById.delete(oldId)) {
                clearConversationSyncWatermark(uid, oldId, 'supabase');
                emitSorted();
              }
              return;
            }
            const row = payload.new as SupabaseConversationRow | null;
            if (!row || !row.id || row.owner_id !== uid) return;
            if (row.id === 'matrixel_notes_todo_board_v2' || row.id === '__matrixel_notes_todo_board_v1__') {
              if (row.id === 'matrixel_notes_todo_board_v2' && typeof window !== 'undefined') {
                window.dispatchEvent(new CustomEvent('matrixel:notes-todo-cloud-ping'));
              }
              return;
            }
            if (String(row.id).startsWith("__wb_vault__") || String(row.id).startsWith("__img_vault__")) return;
            const mapped = await mapSupabaseConversationRowAsync(row);
            if (disposed) return;
            itemsById.set(mapped.id, mapped);
            emitSorted();
          })
          .catch((err) => {
            if (!disposed) onError?.(err);
          });
      }
    )
    .subscribe((status, err) => {
      if (disposed) return;
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        onError?.(err ?? new Error(`Supabase Realtime-Verbindung fehlgeschlagen (${status})`));
      }
    });

  return () => {
    disposed = true;
    void client.removeChannel(channel);
  };
}

export function subscribeConversationMessagesSupabase(
  uid: string,
  conversationId: string,
  options: {
    hasLocalMessages: boolean;
    pageSize?: number;
    loadAll?: boolean;
    forceInitialTail80?: boolean;
  },
  onDelta: (delta: ConversationMessagesDelta) => void,
  onError?: (err: unknown) => void
): () => void {
  const client = getSupabaseClient();
  if (!client) return () => {};

  let disposed = false;
  const safeConvId = toSafeFirestoreId(conversationId, 'chat');
  let eventChain = Promise.resolve();

  void (async () => {
    try {
      // Raketen-Start: Bei kaltem Chat zuerst nur die neuesten 80 Nachrichten holen -> sofort sichtbar in ~0,2s!
      const fastFirstOptions = !options.hasLocalMessages
        ? { ...options, loadAll: false, forceInitialTail80: true }
        : options;
      const firstDelta = await fetchConversationMessagesDeltaOnceSupabase(uid, safeConvId, fastFirstOptions);
      if (disposed) return;
      onDelta(firstDelta);

      // Danach bei loadAll alle älteren Nachrichten sanft in 150er-Cursor-Paketen im Hintergrund nachströmen
      if (options.loadAll && firstDelta.hasMoreOlder && !disposed) {
        let oldestCursor: number | undefined = firstDelta.upserted[0]?.createdAt;
        for (let page = 0; page < 80 && !disposed; page++) {
          const older = await fetchOlderConversationMessagesSupabase(uid, safeConvId, oldestCursor, 140);
          if (disposed || older.messages.length === 0) break;
          onDelta({
            mode: 'delta_append',
            upserted: older.messages,
            removedIds: [],
            hasMoreOlder: older.hasMoreOlder,
          });
          const nextOldest = older.messages[0]?.createdAt;
          if (typeof nextOldest === 'number' && nextOldest > 0) {
            oldestCursor = oldestCursor !== undefined ? Math.min(oldestCursor - 1, nextOldest) : nextOldest;
          }
          if (!older.hasMoreOlder) break;
          // Kurze Atempause (20ms), damit Tablet-UI & Entschlüsselung butterweich bleiben
          await new Promise((r) => setTimeout(r, 20));
        }
        if (!disposed) {
          updateConversationSyncWatermark(uid, safeConvId, { hasMoreOlder: false }, 'supabase');
          onDelta({ mode: 'delta_append', upserted: [], removedIds: [], hasMoreOlder: false });
        }
      }
    } catch (err) {
      if (!disposed) onError?.(err);
    }
  })();

  if (defaultHeimSyncEchtzeitClient.istLokalerHeimSyncEndpunkt()) {
    const ladeNachrichtenDelta = () => {
      if (disposed) return;
      eventChain = eventChain
        .then(async () => {
          const delta = await fetchConversationMessagesDeltaOnceSupabase(uid, safeConvId, {
            hasLocalMessages: true,
          });
          if (disposed) return;
          if (delta.upserted.length > 0 || delta.removedIds.length > 0) {
            onDelta(delta);
          }
        })
        .catch((err) => {
          if (!disposed) onError?.(err);
        });
    };

    const unsubHeim = defaultHeimSyncEchtzeitClient.abonniereImpulse(
      uid,
      (impuls) => {
        if (disposed || impuls.table !== 'messages') return;
        if (impuls.conversationId && impuls.conversationId !== safeConvId) return;
        if (impuls.eventType === 'DELETE') {
          onDelta({ mode: 'delta_append', upserted: [], removedIds: [impuls.id] });
          return;
        }
        ladeNachrichtenDelta();
      },
      ladeNachrichtenDelta
    );

    return () => {
      disposed = true;
      unsubHeim();
    };
  }

  const channelName = `matrixel-sync-msgs-${safeConvId}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const channel = client
    .channel(channelName)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'messages',
        filter: `conversation_id=eq.${safeConvId}`,
      },
      (payload) => {
        if (disposed) return;
        eventChain = eventChain
          .then(async () => {
            if (disposed) return;
            if (payload.eventType === 'DELETE') {
              const oldId = (payload.old as { id?: unknown } | null)?.id;
              if (typeof oldId === 'string') {
                onDelta({
                  mode: 'delta_append',
                  upserted: [],
                  removedIds: [oldId],
                });
              }
              return;
            }
            const row = payload.new as SupabaseMessageRow | null;
            if (!row || !row.id || row.owner_id !== uid || row.conversation_id !== safeConvId) {
              return;
            }
            const mapped = await mapSupabaseMessageRowAsync(row);
            if (disposed) return;
            updateConversationSyncWatermark(
              uid,
              safeConvId,
              { supabaseLastTsMs: mapped._tsMs },
              'supabase'
            );
            onDelta({
              mode: 'delta_append',
              upserted: stripSupabaseInternalFields([mapped]),
              removedIds: [],
            });
          })
          .catch((err) => {
            if (!disposed) onError?.(err);
          });
      }
    )
    .subscribe((status, err) => {
      if (disposed) return;
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        onError?.(err ?? new Error(`Supabase Realtime-Verbindung fehlgeschlagen (${status})`));
      }
    });

  return () => {
    disposed = true;
    void client.removeChannel(channel);
  };
}

const SUPABASE_SAFE_PAGE_ROWS = 150;

async function fetchAllSupabaseRowsPaged<T>(
  buildQuery: () => any,
  maxPages = 250
): Promise<T[]> {
  const all: T[] = [];
  let offset = 0;
  let step = SUPABASE_SAFE_PAGE_ROWS;
  for (let p = 0; p < maxPages; p++) {
    const { data, error } = await buildQuery().range(offset, offset + step - 1);
    if (error) {
      // Selbstheilung: Falls viele große Anhänge in einem 150er-Block ein Timeout auslösen, auf 30er-Schritte herunterschalten!
      if (step > 30) {
        step = 30;
        continue;
      }
      if (all.length > 0) {
        console.warn('[SupabaseSync] Teil-Abruf vorzeitig beendet, behalte geladene Zeilen:', all.length, error);
        break;
      }
      throw formatSupabaseError(error);
    }
    const batch = (data ?? []) as T[];
    all.push(...batch);
    if (batch.length < step) break;
    offset += batch.length;
  }
  return all;
}

export async function fetchConversationMessagesDeltaOnceSupabase(
  uid: string,
  conversationId: string,
  options: {
    hasLocalMessages: boolean;
    pageSize?: number;
    loadAll?: boolean;
    forceInitialTail80?: boolean;
  }
): Promise<ConversationMessagesDelta> {
  const client = getSupabaseClient();
  if (!client) {
    return { mode: 'delta_append', upserted: [], removedIds: [] };
  }

  const safeConvId = toSafeFirestoreId(conversationId, 'chat');
  const heimMsgDelta = await defaultHeimSyncDeltaCache
    .pullConversationMessagesIncremental(uid, safeConvId, !options.hasLocalMessages || Boolean(options.loadAll))
    .catch(() => null);
  if (heimMsgDelta !== null) {
    const mappedHeim = await Promise.all(
      (heimMsgDelta.upsertedRows as SupabaseMessageRow[]).map((row) => mapSupabaseMessageRowAsync(row))
    );
    mappedHeim.sort(compareMappedMessagesAsc);
    return {
      mode: 'delta_append',
      upserted: stripSupabaseInternalFields(mappedHeim),
      removedIds: heimMsgDelta.removedIds,
      hasMoreOlder: false,
    };
  }
  const useLimit30 = options.forceInitialTail80 ? true : (options.loadAll ? false : isLoadLimit30Enabled());
  const pageSize = Math.max(5, Math.min(100, options.forceInitialTail80 ? 80 : (options.pageSize ?? INITIAL_MESSAGE_PAGE_SIZE)));
  const existingWatermark = getConversationSyncWatermark(uid, safeConvId, 'supabase');
  const canUseDeltaQuery =
    options.hasLocalMessages &&
    typeof existingWatermark?.supabaseLastTsMs === 'number' &&
    existingWatermark.supabaseLastTsMs > 0 &&
    (useLimit30 || existingWatermark?.hasMoreOlder === false);

  let rows: SupabaseMessageRow[];
  if (canUseDeltaQuery) {
    const safeDeltaSinceMs = Math.max(0, existingWatermark!.supabaseLastTsMs! - 60_000);
    rows = await fetchAllSupabaseRowsPaged<SupabaseMessageRow>(() =>
      client
        .from('messages')
        .select('*')
        .eq('owner_id', uid)
        .eq('conversation_id', safeConvId)
        .gte('timestamp', safeDeltaSinceMs)
        .order('timestamp', { ascending: true })
        .order('id', { ascending: true })
    );
  } else if (useLimit30) {
    const { data, error } = await client
      .from('messages')
      .select('*')
      .eq('owner_id', uid)
      .eq('conversation_id', safeConvId)
      .order('timestamp', { ascending: false })
      .order('id', { ascending: false })
      .limit(pageSize);
    if (error) {
      throw formatSupabaseError(error);
    }
    rows = (data ?? []) as SupabaseMessageRow[];
  } else {
    rows = await fetchAllSupabaseRowsPaged<SupabaseMessageRow>(() =>
      client
        .from('messages')
        .select('*')
        .eq('owner_id', uid)
        .eq('conversation_id', safeConvId)
        .order('timestamp', { ascending: true })
        .order('id', { ascending: true })
    );
  }
  const mapped = await Promise.all(rows.map((row) => mapSupabaseMessageRowAsync(row)));
  mapped.sort(compareMappedMessagesAsc);

  let minTsMs: number | undefined;
  let maxTsMs: number | undefined;
  for (const item of mapped) {
    minTsMs = minTsMs === undefined ? item._tsMs : Math.min(minTsMs, item._tsMs);
    maxTsMs = maxTsMs === undefined ? item._tsMs : Math.max(maxTsMs, item._tsMs);
  }

  if (!canUseDeltaQuery) {
    const hasMoreOlder = useLimit30 ? rows.length >= pageSize : false;
    updateConversationSyncWatermark(
      uid,
      safeConvId,
      {
        ...(maxTsMs !== undefined ? { supabaseLastTsMs: maxTsMs } : {}),
        ...(minTsMs !== undefined ? { supabaseOldestTsMs: minTsMs } : {}),
        hasMoreOlder,
      },
      'supabase'
    );
    return {
      mode: 'initial_window',
      upserted: stripSupabaseInternalFields(mapped),
      removedIds: [],
      hasMoreOlder,
    };
  }

  if (maxTsMs !== undefined) {
    updateConversationSyncWatermark(
      uid,
      safeConvId,
      { supabaseLastTsMs: maxTsMs },
      'supabase'
    );
  }

  return {
    mode: 'delta_append',
    upserted: stripSupabaseInternalFields(mapped),
    removedIds: [],
  };
}

export async function fetchOlderConversationMessagesSupabase(
  uid: string,
  conversationId: string,
  fallbackBeforeMs?: number,
  pageSize = INITIAL_MESSAGE_PAGE_SIZE
): Promise<{
  messages: ChatMessage[];
  hasMoreOlder: boolean;
}> {
  const client = getSupabaseClient();
  if (!client) return { messages: [], hasMoreOlder: false };

  const safeConvId = toSafeFirestoreId(conversationId, 'chat');
  const watermark = getConversationSyncWatermark(uid, safeConvId, 'supabase');
  const validFallbackMs =
    typeof fallbackBeforeMs === 'number' && Number.isFinite(fallbackBeforeMs) && fallbackBeforeMs > 0
      ? fallbackBeforeMs
      : undefined;
  const cursorMs = validFallbackMs ?? watermark?.supabaseOldestTsMs;

  if (!cursorMs) {
    return { messages: [], hasMoreOlder: false };
  }

  let clampedLimit = Math.max(5, Math.min(200, pageSize));
  let { data, error } = await client
    .from('messages')
    .select('*')
    .eq('owner_id', uid)
    .eq('conversation_id', safeConvId)
    .lt('timestamp', cursorMs)
    .order('timestamp', { ascending: false })
    .order('id', { ascending: false })
    .limit(clampedLimit);

  if (error && clampedLimit > 30) {
    clampedLimit = 30;
    const retry = await client
      .from('messages')
      .select('*')
      .eq('owner_id', uid)
      .eq('conversation_id', safeConvId)
      .lt('timestamp', cursorMs)
      .order('timestamp', { ascending: false })
      .order('id', { ascending: false })
      .limit(clampedLimit);
    data = retry.data;
    error = retry.error;
  }

  if (error) {
    throw formatSupabaseError(error);
  }

  const rows = (data ?? []) as SupabaseMessageRow[];
  const mapped = await Promise.all(rows.map((row) => mapSupabaseMessageRowAsync(row)));
  mapped.sort(compareMappedMessagesAsc);

  let minTsMs: number | undefined;
  for (const item of mapped) {
    minTsMs = minTsMs === undefined ? item._tsMs : Math.min(minTsMs, item._tsMs);
  }

  const hasMoreOlder = rows.length >= clampedLimit;
  updateConversationSyncWatermark(
    uid,
    safeConvId,
    {
      ...(minTsMs !== undefined ? { supabaseOldestTsMs: minTsMs } : {}),
      hasMoreOlder,
    },
    'supabase'
  );

  return {
    messages: stripSupabaseInternalFields(mapped),
    hasMoreOlder,
  };
}

export async function fetchAllRemainingOlderMessagesSupabase(
  uid: string,
  conversationId: string,
  fallbackBeforeMs?: number
): Promise<ChatMessage[]> {
  const accumulated: ChatMessage[] = [];
  let currentFallbackMs = fallbackBeforeMs;
  for (let page = 0; page < 50; page++) {
    const res = await fetchOlderConversationMessagesSupabase(
      uid,
      conversationId,
      currentFallbackMs,
      150
    );
    if (res.messages.length === 0) break;
    accumulated.push(...res.messages);
    const oldestCreatedAt = res.messages[0]?.createdAt;
    if (typeof oldestCreatedAt === 'number' && oldestCreatedAt > 0) {
      currentFallbackMs = Math.max(1, oldestCreatedAt - 1);
    }
    if (!res.hasMoreOlder) break;
  }
  const safeConvId = toSafeFirestoreId(conversationId, 'chat');
  updateConversationSyncWatermark(uid, safeConvId, { hasMoreOlder: false }, 'supabase');
  return accumulated;
}

export async function fetchConversationMessagesOnceSupabase(
  uid: string,
  conversationId: string
): Promise<ChatMessage[]> {
  const client = getSupabaseClient();
  if (!client) return [];

  const safeConvId = toSafeFirestoreId(conversationId, 'chat');
  const rows = await fetchAllSupabaseRowsPaged<SupabaseMessageRow>(() =>
    client
      .from('messages')
      .select('*')
      .eq('owner_id', uid)
      .eq('conversation_id', safeConvId)
      .order('timestamp', { ascending: true })
      .order('id', { ascending: true })
  );

  const mapped = await Promise.all(
    rows.map((row) => mapSupabaseMessageRowAsync(row))
  );
  mapped.sort(compareMappedMessagesAsc);

  let minTsMs: number | undefined;
  let maxTsMs: number | undefined;
  for (const item of mapped) {
    minTsMs = minTsMs === undefined ? item._tsMs : Math.min(minTsMs, item._tsMs);
    maxTsMs = maxTsMs === undefined ? item._tsMs : Math.max(maxTsMs, item._tsMs);
  }

  updateConversationSyncWatermark(
    uid,
    safeConvId,
    {
      ...(maxTsMs !== undefined ? { supabaseLastTsMs: maxTsMs } : {}),
      ...(minTsMs !== undefined ? { supabaseOldestTsMs: minTsMs } : {}),
      hasMoreOlder: false,
    },
    'supabase'
  );

  return stripSupabaseInternalFields(mapped);
}

export async function saveTurnMessageToCloudSupabase(params: {
  uid: string;
  conversation: {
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
  };
  isNewConversation: boolean;
  message: ChatMessage;
  isNewMessage: boolean;
}): Promise<void> {
  const client = requireSupabase();
  const { uid, conversation, isNewConversation, message } = params;
  const safeConvId = toSafeFirestoreId(conversation.id, 'chat');
  const safeMsgId = toSafeFirestoreId(message.id, 'msg');

  const e2eeOn = isE2EEActive();
  const msgHasEncryptedOrLocked =
    hasEncryptedOrLockedPrefix(message.content) ||
    hasEncryptedOrLockedPrefix(message.thinking) ||
    Boolean(
      message.attachments?.some(
        (a) =>
          hasEncryptedOrLockedPrefix(a.name) ||
          hasEncryptedOrLockedPrefix(a.textContent) ||
          hasEncryptedOrLockedPrefix(a.dataBase64)
      )
    );

  // Überschreib-Schutz: Wenn E2EE aus ist, niemals verschlüsselte/gesperrte Nachrichten überschreiben
  if (!e2eeOn && msgHasEncryptedOrLocked) {
    return;
  }

  const rawMsgContent = message.content || '';
  const contentIsLocked = isE2EELockedPlaceholder(rawMsgContent);
  const hasRawContent = isE2EEEncryptedValue(message._rawEncryptedContent);
  if (contentIsLocked && !hasRawContent) {
    return;
  }

  const encryptedContent =
    contentIsLocked && hasRawContent
      ? message._rawEncryptedContent!
      : rawMsgContent.startsWith(E2EE_PREFIX)
      ? rawMsgContent
      : await encryptTextIfActive(truncateUtf8(rawMsgContent, MAX_MESSAGE_CONTENT_LEN));

  const preparedAttachments = await prepareAttachmentsForSync(message.attachments);
  const encryptedAttachments = preparedAttachments
    ? await encryptJsonIfActive(preparedAttachments)
    : undefined;
  const cleanMetrics = sanitizeMetrics(message.metrics);
  const cleanRecalledRange = sanitizeRecalledRange(message.recalledRange);

  const cleanMemory = sanitizeMemory(conversation.memory);
  const hasLockedMemory = Boolean(
    cleanMemory &&
      (isE2EELockedPlaceholder(cleanMemory.styleAndFacts) ||
        cleanMemory.summaryBlocks.some((b) => isE2EELockedPlaceholder(b.text)) ||
        (!e2eeOn &&
          (hasEncryptedOrLockedPrefix(cleanMemory.styleAndFacts) ||
            cleanMemory.summaryBlocks.some((b) => hasEncryptedOrLockedPrefix(b.text)))))
  );
  let encryptedMemory: unknown;
  if (cleanMemory && !hasLockedMemory) {
    encryptedMemory = await encryptJsonIfActive(cleanMemory);
  } else if (conversation._rawEncryptedMemory !== undefined) {
    encryptedMemory = isE2EEEncryptedValue(conversation._rawEncryptedMemory)
      ? { __e2ee: conversation._rawEncryptedMemory }
      : conversation._rawEncryptedMemory;
  }

  const safeCategory = sanitizeCategory(conversation.category);
  const preview = message.type === 'system_notice' ? '' : makeLastMessagePreview(message);
  let encryptedPreview: string | undefined;
  if (
    preview &&
    !isE2EELockedPlaceholder(preview) &&
    !(!e2eeOn && hasEncryptedOrLockedPrefix(preview))
  ) {
    encryptedPreview = preview.startsWith(E2EE_PREFIX)
      ? preview
      : await encryptTextIfActive(preview);
  } else if (isE2EEEncryptedValue(conversation._rawEncryptedPreview)) {
    encryptedPreview = conversation._rawEncryptedPreview;
  }

  const rawTitle = (conversation.title || 'Neuer Chat').trim();
  const titleIsLocked = isE2EELockedPlaceholder(rawTitle);
  let encryptedTitle: string | undefined;
  if (!titleIsLocked && !(!e2eeOn && hasEncryptedOrLockedPrefix(rawTitle))) {
    encryptedTitle = rawTitle.startsWith(E2EE_PREFIX)
      ? rawTitle
      : await encryptTextIfActive(truncateUtf8(rawTitle, MAX_TITLE_LEN) || 'Neuer Chat');
  } else if (isE2EEEncryptedValue(conversation._rawEncryptedTitle)) {
    encryptedTitle = conversation._rawEncryptedTitle;
  }

  const msgHasImage = Boolean(message.attachments?.some((a) => a.mimeType.startsWith('image/')));
  const msgHasDoc = Boolean(
    message.attachments?.some((a) => !a.mimeType.startsWith('image/'))
  );
  const nowMs = Date.now();
  const safeProfileId =
    truncateUtf8(conversation.profileId || 'gemini-cloud', 64) || 'gemini-cloud';
  const safeModelCol = truncateUtf8(
    conversation.modelOverride || safeProfileId,
    128
  );

  const existingData = isNewConversation
    ? {}
    : await readOrGetCachedConvData(uid, safeConvId);

  const mergedData: Record<string, unknown> = {
    ...existingData,
    profileId: safeProfileId,
    messageCount: Math.max(0, Math.floor(conversation.messageCount)),
  };
  if (conversation.modelOverride) {
    mergedData.modelOverride = truncateUtf8(conversation.modelOverride, 128);
  }
  const wbMeta = conversation as { workbenchLinked?: boolean; workbenchId?: string; workbenchBlockCount?: number; workbenchSettings?: unknown };
  if (typeof wbMeta.workbenchLinked === 'boolean') mergedData.workbenchLinked = wbMeta.workbenchLinked;
  if (wbMeta.workbenchId) mergedData.workbenchId = truncateUtf8(wbMeta.workbenchId, 128);
  if (typeof wbMeta.workbenchBlockCount === 'number') mergedData.workbenchBlockCount = wbMeta.workbenchBlockCount;
  if (wbMeta.workbenchSettings) mergedData.workbenchSettings = wbMeta.workbenchSettings;
  if (
    typeof conversation.temperatureOverride === 'number' &&
    Number.isFinite(conversation.temperatureOverride)
  ) {
    mergedData.temperatureOverride = Math.max(0, Math.min(2, conversation.temperatureOverride));
  }
  if (
    typeof conversation.numCtxOverride === 'number' &&
    Number.isFinite(conversation.numCtxOverride)
  ) {
    mergedData.numCtxOverride = Math.max(
      0,
      Math.min(2097152, Math.floor(conversation.numCtxOverride))
    );
  }
  if (isValidThinkingMode(conversation.thinkingMode)) {
    mergedData.thinkingMode = conversation.thinkingMode;
  }
  if (safeCategory) {
    mergedData.category = safeCategory;
  }
  if (encryptedPreview) {
    mergedData.lastMessagePreview = encryptedPreview;
  }
  if (conversation.hasImages || msgHasImage) {
    mergedData.hasImages = true;
  }
  if (conversation.hasDocuments || msgHasDoc) {
    mergedData.hasDocuments = true;
  }

  knownConvDataCache.set(convCacheKey(uid, safeConvId), mergedData);

  const convRow: Record<string, unknown> = {
    id: safeConvId,
    owner_id: uid,
    model: safeModelCol,
    updated_at: nowMs,
    data: mergedData,
  };
  if (encryptedTitle !== undefined) {
    convRow.title = encryptedTitle;
  }
  if (encryptedMemory !== undefined) {
    convRow.memory_state = encryptedMemory;
  }

  const { error: convErr } = await client
    .from('conversations')
    .upsert(convRow, { onConflict: 'id' });
  if (convErr) {
    throw formatSupabaseError(convErr);
  }

  const msgData: Record<string, unknown> = {
    type: message.type === 'system_notice' ? 'system_notice' : 'chat',
    sortOrder: message.createdAt || nowMs,
  };
  if (
    message.type !== 'system_notice' &&
    typeof message.msgIndex === 'number' &&
    Number.isFinite(message.msgIndex) &&
    message.msgIndex >= 1
  ) {
    msgData.msgIndex = Math.floor(message.msgIndex);
  }
  if (message.modelLabel) {
    msgData.modelLabel = truncateUtf8(message.modelLabel, 128);
  }
  if (message.modelProvider) {
    const cleanProvider = truncateUtf8(message.modelProvider.trim(), 64);
    if (cleanProvider) msgData.modelProvider = cleanProvider;
  }
  if (typeof message.isError === 'boolean') {
    msgData.isError = message.isError;
  }
  if (cleanMetrics) {
    msgData.metrics = cleanMetrics;
  }
  if (cleanRecalledRange) {
    msgData.recalledRange = cleanRecalledRange;
  }
  const rawThinking = (message as { thinking?: unknown }).thinking;
  if (typeof rawThinking === 'string' && rawThinking) {
    if (isE2EELockedPlaceholder(rawThinking)) {
      if (isE2EEEncryptedValue(message._rawEncryptedThinking)) {
        msgData.thinking = message._rawEncryptedThinking;
      }
    } else {
      msgData.thinking = await encryptTextIfActive(rawThinking);
    }
  } else if (isE2EEEncryptedValue(message._rawEncryptedThinking)) {
    msgData.thinking = message._rawEncryptedThinking;
  }

  if (preparedAttachments && preparedAttachments.length > 0 && encryptedAttachments) {
    msgData.attachments = encryptedAttachments;
  } else if (message._rawEncryptedAttachments !== undefined) {
    msgData.attachments = isE2EEEncryptedValue(message._rawEncryptedAttachments)
      ? { __e2ee: message._rawEncryptedAttachments }
      : message._rawEncryptedAttachments;
  }

  const safeSenderName = message.senderName
    ? truncateUtf8(message.senderName.trim(), 96) || null
    : null;
  const safeSenderAvatar =
    message.senderAvatar && measureUtf8Bytes(message.senderAvatar) <= 44000
      ? message.senderAvatar
      : null;
  const safeModelName = message.modelName
    ? truncateUtf8(message.modelName.trim(), 128) || null
    : null;
  const msgTs = message.createdAt || nowMs;

  const { error: msgErr } = await client.from('messages').upsert(
    {
      id: safeMsgId,
      conversation_id: safeConvId,
      owner_id: uid,
      role: message.role,
      content: encryptedContent,
      timestamp: msgTs,
      sender_name: safeSenderName,
      sender_avatar: safeSenderAvatar,
      model_name: safeModelName,
      data: msgData,
    },
    { onConflict: 'id' }
  );
  if (msgErr) {
    throw formatSupabaseError(msgErr);
  }

  updateConversationSyncWatermark(uid, safeConvId, { supabaseLastTsMs: msgTs }, 'supabase');
  if (message.attachments && message.attachments.some((a) => a.mimeType?.startsWith('image/') && a.dataBase64)) {
    void uploadOnDemandAttachmentsSupabase(uid, safeConvId, message.attachments).catch(() => {});
  }
}

export async function togglePinConversationInCloudSupabase(
  uid: string,
  conversationId: string,
  pinned: boolean
): Promise<void> {
  const client = requireSupabase();
  const safeConvId = toSafeFirestoreId(conversationId, 'chat');
  const existing = await readOrGetCachedConvData(uid, safeConvId);
  const nextData = { ...existing, pinned };
  knownConvDataCache.set(convCacheKey(uid, safeConvId), nextData);
  const { error } = await client
    .from('conversations')
    .update({ data: nextData, updated_at: Date.now() })
    .eq('id', safeConvId)
    .eq('owner_id', uid);
  if (error) throw formatSupabaseError(error);
}

export async function setConversationCategoryInCloudSupabase(
  uid: string,
  conversationId: string,
  category?: string
): Promise<void> {
  const client = requireSupabase();
  const safeConvId = toSafeFirestoreId(conversationId, 'chat');
  const existing = await readOrGetCachedConvData(uid, safeConvId);
  const nextData = { ...existing, category: sanitizeCategory(category) };
  knownConvDataCache.set(convCacheKey(uid, safeConvId), nextData);
  const { error } = await client
    .from('conversations')
    .update({ data: nextData, updated_at: Date.now() })
    .eq('id', safeConvId)
    .eq('owner_id', uid);
  if (error) throw formatSupabaseError(error);
}

export async function batchSetConversationsCategoryInCloudSupabase(
  uid: string,
  conversationIds: string[],
  category?: string
): Promise<void> {
  const uniqueIds = Array.from(new Set(conversationIds)).filter(Boolean);
  for (const id of uniqueIds) {
    await setConversationCategoryInCloudSupabase(uid, id, category);
  }
}

export async function toggleArchiveConversationInCloudSupabase(
  uid: string,
  conversationId: string,
  archived: boolean,
  archivedAt: number
): Promise<void> {
  const client = requireSupabase();
  const safeConvId = toSafeFirestoreId(conversationId, 'chat');
  const existing = await readOrGetCachedConvData(uid, safeConvId);
  const nextData = {
    ...existing,
    archived,
    archivedAt: archived ? archivedAt : 0,
    pinned: false,
  };
  knownConvDataCache.set(convCacheKey(uid, safeConvId), nextData);
  const { error } = await client
    .from('conversations')
    .update({ data: nextData, updated_at: Date.now() })
    .eq('id', safeConvId)
    .eq('owner_id', uid);
  if (error) throw formatSupabaseError(error);
}

export async function renameConversationInCloudSupabase(
  uid: string,
  conversationId: string,
  title: string,
  profileId = 'gemini-cloud'
): Promise<void> {
  const client = requireSupabase();
  const safeConvId = toSafeFirestoreId(conversationId, 'chat');
  const existing = await readOrGetCachedConvData(uid, safeConvId);
  const safeProfile = profileId.slice(0, 64);
  const nextData = { ...existing, profileId: safeProfile };
  knownConvDataCache.set(convCacheKey(uid, safeConvId), nextData);
  const e2eeOn = isE2EEActive();
  const rawTitle = title.trim();
  if (!e2eeOn && hasEncryptedOrLockedPrefix(rawTitle)) return;
  if (isE2EELockedPlaceholder(rawTitle)) return;
  const storedTitle = rawTitle.startsWith(E2EE_PREFIX)
    ? rawTitle
    : await encryptTextIfActive(rawTitle.slice(0, MAX_TITLE_LEN) || 'Neuer Chat');
  const { error } = await client
    .from('conversations')
    .update({
      title: storedTitle,
      data: nextData,
      updated_at: Date.now(),
    })
    .eq('id', safeConvId)
    .eq('owner_id', uid);
  if (error) throw formatSupabaseError(error);
}

export async function deleteMessagesInCloudSupabase(
  uid: string,
  conversationId: string,
  messageIds: string[],
  nextMessageCount?: number
): Promise<void> {
  const client = requireSupabase();
  const uniqueIds = Array.from(new Set(messageIds)).filter(Boolean);
  if (uniqueIds.length === 0) return;

  const safeConvId = toSafeFirestoreId(conversationId, 'chat');
  const safeMsgIds = uniqueIds.map((id) => toSafeFirestoreId(id, 'msg'));

  const { error } = await client
    .from('messages')
    .delete()
    .eq('owner_id', uid)
    .eq('conversation_id', safeConvId)
    .in('id', safeMsgIds);
  if (error) throw formatSupabaseError(error);

  if (typeof nextMessageCount === 'number') {
    const existing = await readOrGetCachedConvData(uid, safeConvId);
    const nextData = {
      ...existing,
      messageCount: Math.max(0, Math.floor(nextMessageCount)),
    };
    knownConvDataCache.set(convCacheKey(uid, safeConvId), nextData);
    const { error: convErr } = await client
      .from('conversations')
      .update({ data: nextData, updated_at: Date.now() })
      .eq('id', safeConvId)
      .eq('owner_id', uid);
    if (convErr) throw formatSupabaseError(convErr);
  }
}

export async function deleteConversationInCloudSupabase(
  uid: string,
  conversationId: string
): Promise<void> {
  const client = requireSupabase();
  const safeConvId = toSafeFirestoreId(conversationId, 'chat');

  const { error: msgErr } = await client
    .from('messages')
    .delete()
    .eq('owner_id', uid)
    .eq('conversation_id', safeConvId);
  if (msgErr) throw formatSupabaseError(msgErr);

  const { error: convErr } = await client
    .from('conversations')
    .delete()
    .eq('owner_id', uid)
    .eq('id', safeConvId);
  if (convErr) throw formatSupabaseError(convErr);

  knownConvDataCache.delete(convCacheKey(uid, safeConvId));
  clearConversationSyncWatermark(uid, safeConvId, 'supabase');
}

export async function saveConversationMemoryToCloudSupabase(
  uid: string,
  conversationId: string,
  memory: ConversationMemory
): Promise<void> {
  const client = requireSupabase();
  const safeConvId = toSafeFirestoreId(conversationId, 'chat');
  const cleanMemory = sanitizeMemory(memory);
  if (!cleanMemory) return;
  const e2eeOn = isE2EEActive();
  if (
    isE2EELockedPlaceholder(cleanMemory.styleAndFacts) ||
    cleanMemory.summaryBlocks.some((b) => isE2EELockedPlaceholder(b.text)) ||
    (!e2eeOn &&
      (hasEncryptedOrLockedPrefix(cleanMemory.styleAndFacts) ||
        cleanMemory.summaryBlocks.some((b) => hasEncryptedOrLockedPrefix(b.text))))
  ) {
    return;
  }

  const storedMemory = await encryptJsonIfActive(cleanMemory);
  const isBoardCarrier = safeConvId === '__matrixel_notes_todo_board_v1__';
  if (isBoardCarrier) {
    const { error } = await client
      .from('conversations')
      .upsert(
        {
          id: safeConvId,
          owner_id: uid,
          title: 'Matrixel Notes & To-Do Board',
          memory_state: storedMemory,
          updated_at: Date.now(),
          data: { internalBoardVault: true },
        },
        { onConflict: 'id' }
      );
    if (error) throw formatSupabaseError(error);
    return;
  }
  const { data: updatedRows, error } = await client
    .from('conversations')
    .update({
      memory_state: storedMemory,
      updated_at: Date.now(),
    })
    .eq('id', safeConvId)
    .eq('owner_id', uid)
    .select('id');
  if (error) throw formatSupabaseError(error);
  if (!updatedRows || updatedRows.length === 0) {
    const { error: upErr } = await client
      .from('conversations')
      .upsert(
        {
          id: safeConvId,
          owner_id: uid,
          title: 'Chat',
          memory_state: storedMemory,
          updated_at: Date.now(),
        },
        { onConflict: 'id' }
      );
    if (upErr) throw formatSupabaseError(upErr);
  }
}

export async function saveConversationSettingsToCloudSupabase(
  uid: string,
  conversationId: string,
  convSettings: {
    profileId: string;
    modelOverride?: string;
    temperatureOverride?: number;
    numCtxOverride?: number;
    thinkingMode?: ThinkingMode;
  }
): Promise<void> {
  const client = requireSupabase();
  const safeConvId = toSafeFirestoreId(conversationId, 'chat');
  const existing = await readOrGetCachedConvData(uid, safeConvId);

  const nextData: Record<string, unknown> = {
    ...existing,
    profileId: (convSettings.profileId || 'gemini-cloud').slice(0, 64),
  };
  if (convSettings.modelOverride) {
    nextData.modelOverride = convSettings.modelOverride.slice(0, 128);
  }
  if (
    typeof convSettings.temperatureOverride === 'number' &&
    Number.isFinite(convSettings.temperatureOverride)
  ) {
    nextData.temperatureOverride = Math.max(0, Math.min(2, convSettings.temperatureOverride));
  }
  if (
    typeof convSettings.numCtxOverride === 'number' &&
    Number.isFinite(convSettings.numCtxOverride)
  ) {
    nextData.numCtxOverride = Math.max(
      0,
      Math.min(2097152, Math.floor(convSettings.numCtxOverride))
    );
  }
  if (isValidThinkingMode(convSettings.thinkingMode)) {
    nextData.thinkingMode = convSettings.thinkingMode;
  }

  knownConvDataCache.set(convCacheKey(uid, safeConvId), nextData);
  const { error } = await client
    .from('conversations')
    .update({
      model: (convSettings.modelOverride || convSettings.profileId || 'gemini-cloud').slice(0, 128),
      data: nextData,
      updated_at: Date.now(),
    })
    .eq('id', safeConvId)
    .eq('owner_id', uid);
  if (error) throw formatSupabaseError(error);
}

export async function uploadCompleteConversationToSupabase(
  uid: string,
  conv: Conversation,
  messagesOverride?: ChatMessage[]
): Promise<void> {
  const client = requireSupabase();
  const safeConvId = toSafeFirestoreId(conv.id, 'chat');
  const sourceMessages = messagesOverride ?? conv.messages ?? [];
  const e2eeOn = isE2EEActive();
  if (
    !e2eeOn &&
    (hasEncryptedOrLockedPrefix(conv.title) ||
      hasEncryptedOrLockedPrefix(conv.lastMessagePreview) ||
      sourceMessages.some(
        (m) =>
          hasEncryptedOrLockedPrefix(m.content) ||
          hasEncryptedOrLockedPrefix(m.thinking) ||
          Boolean(
            m.attachments?.some(
              (a) =>
                hasEncryptedOrLockedPrefix(a.name) ||
                hasEncryptedOrLockedPrefix(a.textContent) ||
                hasEncryptedOrLockedPrefix(a.dataBase64)
            )
          )
      ))
  ) {
    return;
  }

  const validMessages = sourceMessages.filter((m) => {
    const locked = isE2EELockedPlaceholder(m.content);
    if (locked && !isE2EEEncryptedValue(m._rawEncryptedContent)) {
      return false;
    }
    return (
      Boolean(m.content) ||
      Boolean(m._rawEncryptedContent) ||
      Boolean(m.attachments?.length) ||
      m._rawEncryptedAttachments !== undefined ||
      m.type === 'system_notice'
    );
  });

  const nowMs = Date.now();
  const safeProfileId = truncateUtf8(conv.profileId || 'gemini-cloud', 64) || 'gemini-cloud';
  const safeModelCol = truncateUtf8(conv.modelOverride || safeProfileId, 128);
  const rawTitle = (conv.title || 'Neuer Chat').trim();
  const titleIsLocked = isE2EELockedPlaceholder(rawTitle);
  let encryptedTitle: string | undefined;
  if (!titleIsLocked && !(!e2eeOn && hasEncryptedOrLockedPrefix(rawTitle))) {
    encryptedTitle = rawTitle.startsWith(E2EE_PREFIX)
      ? rawTitle
      : await encryptTextIfActive(truncateUtf8(rawTitle, MAX_TITLE_LEN) || 'Neuer Chat');
  } else if (isE2EEEncryptedValue(conv._rawEncryptedTitle)) {
    encryptedTitle = conv._rawEncryptedTitle;
  }

  if (encryptedTitle === undefined && validMessages.length === 0) {
    return;
  }

  const safeCategory = sanitizeCategory(conv.category);
  const cleanMemory = sanitizeMemory(conv.memory);
  const hasLockedMemory = Boolean(
    cleanMemory &&
      (isE2EELockedPlaceholder(cleanMemory.styleAndFacts) ||
        cleanMemory.summaryBlocks.some((b) => isE2EELockedPlaceholder(b.text)) ||
        (!e2eeOn &&
          (hasEncryptedOrLockedPrefix(cleanMemory.styleAndFacts) ||
            cleanMemory.summaryBlocks.some((b) => hasEncryptedOrLockedPrefix(b.text)))))
  );
  let encryptedMemory: unknown;
  if (cleanMemory && !hasLockedMemory) {
    encryptedMemory = await encryptJsonIfActive(cleanMemory);
  } else if (conv._rawEncryptedMemory !== undefined) {
    encryptedMemory = isE2EEEncryptedValue(conv._rawEncryptedMemory)
      ? { __e2ee: conv._rawEncryptedMemory }
      : conv._rawEncryptedMemory;
  }

  let preview = conv.lastMessagePreview || '';
  for (let i = validMessages.length - 1; i >= 0; i--) {
    const candidate = validMessages[i];
    if (
      candidate.type !== 'system_notice' &&
      !isE2EELockedPlaceholder(candidate.content) &&
      !(!e2eeOn && hasEncryptedOrLockedPrefix(candidate.content))
    ) {
      preview = makeLastMessagePreview(candidate) || preview;
      break;
    }
  }
  let encryptedPreview: string | undefined;
  if (
    preview &&
    !isE2EELockedPlaceholder(preview) &&
    !(!e2eeOn && hasEncryptedOrLockedPrefix(preview))
  ) {
    encryptedPreview = preview.startsWith(E2EE_PREFIX)
      ? preview
      : await encryptTextIfActive(preview);
  } else if (isE2EEEncryptedValue(conv._rawEncryptedPreview)) {
    encryptedPreview = conv._rawEncryptedPreview;
  }

  const hasImages =
    Boolean(conv.hasImages) ||
    validMessages.some((m) => Boolean(m.attachments?.some((a) => a.mimeType.startsWith('image/'))));
  const hasDocuments =
    Boolean(conv.hasDocuments) ||
    validMessages.some((m) => Boolean(m.attachments?.some((a) => !a.mimeType.startsWith('image/'))));

  const existingData = await readOrGetCachedConvData(uid, safeConvId);
  const mergedData: Record<string, unknown> = {
    ...existingData,
    profileId: safeProfileId,
    messageCount: Math.max(validMessages.length, conv.messageCount ?? 0),
  };
  if (conv.modelOverride) {
    mergedData.modelOverride = truncateUtf8(conv.modelOverride, 128);
  }
  if (typeof conv.workbenchLinked === 'boolean') mergedData.workbenchLinked = conv.workbenchLinked;
  if (conv.workbenchId) mergedData.workbenchId = truncateUtf8(conv.workbenchId, 128);
  if (typeof conv.workbenchBlockCount === 'number') mergedData.workbenchBlockCount = conv.workbenchBlockCount;
  if (conv.workbenchSettings) mergedData.workbenchSettings = conv.workbenchSettings;
  if (typeof conv.temperatureOverride === 'number' && Number.isFinite(conv.temperatureOverride)) {
    mergedData.temperatureOverride = Math.max(0, Math.min(2, conv.temperatureOverride));
  }
  if (typeof conv.numCtxOverride === 'number' && Number.isFinite(conv.numCtxOverride)) {
    mergedData.numCtxOverride = Math.max(0, Math.min(2097152, Math.floor(conv.numCtxOverride)));
  }
  if (isValidThinkingMode(conv.thinkingMode)) {
    mergedData.thinkingMode = conv.thinkingMode;
  }
  if (safeCategory) {
    mergedData.category = safeCategory;
  }
  if (encryptedPreview) {
    mergedData.lastMessagePreview = encryptedPreview;
  }
  if (typeof conv.pinned === 'boolean') {
    mergedData.pinned = conv.pinned;
  }
  if (typeof conv.archived === 'boolean') {
    mergedData.archived = conv.archived;
  }
  if (typeof conv.archivedAt === 'number' && conv.archivedAt > 0) {
    mergedData.archivedAt = conv.archivedAt;
  }
  if (hasImages) mergedData.hasImages = true;
  if (hasDocuments) mergedData.hasDocuments = true;

  knownConvDataCache.set(convCacheKey(uid, safeConvId), mergedData);

  const convRow: Record<string, unknown> = {
    id: safeConvId,
    owner_id: uid,
    model: safeModelCol,
    updated_at: conv.updatedAt && conv.updatedAt > 0 ? conv.updatedAt : nowMs,
    data: mergedData,
  };
  if (encryptedTitle !== undefined) {
    convRow.title = encryptedTitle;
  }
  if (encryptedMemory !== undefined) {
    convRow.memory_state = encryptedMemory;
  }

  const { error: convErr } = await client
    .from('conversations')
    .upsert(convRow, { onConflict: 'id' });
  if (convErr) {
    throw formatSupabaseError(convErr);
  }

  let maxMsgTs = 0;
  const rowsToUpsert: Array<Record<string, unknown>> = [];
  for (let i = 0; i < validMessages.length; i++) {
    const message = validMessages[i];
    const safeMsgId = toSafeFirestoreId(message.id, 'msg');
    const preparedAttachments = await prepareAttachmentsForSync(message.attachments);
    const encryptedAttachments = preparedAttachments
      ? await encryptJsonIfActive(preparedAttachments)
      : undefined;
    const cleanMetrics = sanitizeMetrics(message.metrics);
    const cleanRecalledRange = sanitizeRecalledRange(message.recalledRange);
    const msgTs = message.createdAt && message.createdAt > 0 ? message.createdAt : nowMs + i;
    if (msgTs > maxMsgTs) maxMsgTs = msgTs;

    const msgData: Record<string, unknown> = {
      type: message.type === 'system_notice' ? 'system_notice' : 'chat',
      sortOrder: msgTs,
    };
    if (
      message.type !== 'system_notice' &&
      typeof message.msgIndex === 'number' &&
      Number.isFinite(message.msgIndex) &&
      message.msgIndex >= 1
    ) {
      msgData.msgIndex = Math.floor(message.msgIndex);
    }
    if (message.modelLabel) {
      msgData.modelLabel = truncateUtf8(message.modelLabel, 128);
    }
    if (message.modelProvider) {
      const cleanProvider = truncateUtf8(message.modelProvider.trim(), 64);
      if (cleanProvider) msgData.modelProvider = cleanProvider;
    }
    if (typeof message.isError === 'boolean') {
      msgData.isError = message.isError;
    }
    if (cleanMetrics) {
      msgData.metrics = cleanMetrics;
    }
    if (cleanRecalledRange) {
      msgData.recalledRange = cleanRecalledRange;
    }
    const rawThinking = (message as { thinking?: unknown }).thinking;
    if (typeof rawThinking === 'string' && rawThinking) {
      if (isE2EELockedPlaceholder(rawThinking)) {
        if (isE2EEEncryptedValue(message._rawEncryptedThinking)) {
          msgData.thinking = message._rawEncryptedThinking;
        }
      } else {
        msgData.thinking = await encryptTextIfActive(rawThinking);
      }
    } else if (isE2EEEncryptedValue(message._rawEncryptedThinking)) {
      msgData.thinking = message._rawEncryptedThinking;
    }
    if (preparedAttachments && preparedAttachments.length > 0 && encryptedAttachments) {
      msgData.attachments = encryptedAttachments;
    } else if (message._rawEncryptedAttachments !== undefined) {
      msgData.attachments = isE2EEEncryptedValue(message._rawEncryptedAttachments)
        ? { __e2ee: message._rawEncryptedAttachments }
        : message._rawEncryptedAttachments;
    }

    const rawContent = message.content || '';
    const encryptedContent =
      isE2EELockedPlaceholder(rawContent) && isE2EEEncryptedValue(message._rawEncryptedContent)
        ? message._rawEncryptedContent
        : rawContent.startsWith(E2EE_PREFIX)
        ? rawContent
        : await encryptTextIfActive(truncateUtf8(rawContent, MAX_MESSAGE_CONTENT_LEN));

    rowsToUpsert.push({
      id: safeMsgId,
      conversation_id: safeConvId,
      owner_id: uid,
      role: message.role,
      content: encryptedContent,
      timestamp: msgTs,
      sender_name: message.senderName ? truncateUtf8(message.senderName.trim(), 96) || null : null,
      sender_avatar:
        message.senderAvatar && measureUtf8Bytes(message.senderAvatar) <= 44000
          ? message.senderAvatar
          : null,
      model_name: message.modelName ? truncateUtf8(message.modelName.trim(), 128) || null : null,
      data: msgData,
    });
  }

  for (let i = 0; i < rowsToUpsert.length; i += 50) {
    const chunk = rowsToUpsert.slice(i, i + 50);
    const { error: msgErr } = await client.from('messages').upsert(chunk, { onConflict: 'id' });
    if (msgErr) {
      throw formatSupabaseError(msgErr);
    }
  }

  if (maxMsgTs > 0) {
    updateConversationSyncWatermark(uid, safeConvId, { supabaseLastTsMs: maxMsgTs }, 'supabase');
  }
}

const IMG_VAULT_CONV_ID = '__img_vault__';
const MAX_ONDEMAND_IMAGE_B64 = 1_450_000;
let imgVaultHeaderEnsuredForUid: string | null = null;

async function compressImageForVault(dataBase64: string, mimeType: string): Promise<{ dataBase64: string; mimeType: string }> {
  if (!dataBase64) return { dataBase64: '', mimeType };
  if (dataBase64.length <= MAX_ONDEMAND_IMAGE_B64) return { dataBase64, mimeType };
  if (typeof document === 'undefined' || typeof Image === 'undefined') return { dataBase64: '', mimeType };
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('img decode failed'));
      el.src = 'data:' + mimeType + ';base64,' + dataBase64;
    });
    const steps = [{ maxDim: 1920, q: 0.86 }, { maxDim: 1440, q: 0.80 }, { maxDim: 1080, q: 0.74 }, { maxDim: 800, q: 0.68 }];
    for (const s of steps) {
      const scale = Math.min(1, s.maxDim / Math.max(img.width, img.height, 1));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w; canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) break;
      ctx.drawImage(img, 0, 0, w, h);
      const b64 = (canvas.toDataURL('image/jpeg', s.q).split(',')[1]) || '';
      if (b64 && b64.length <= MAX_ONDEMAND_IMAGE_B64) return { dataBase64: b64, mimeType: 'image/jpeg' };
    }
  } catch { /* ignore */ }
  return { dataBase64: '', mimeType };
}

export async function uploadOnDemandAttachmentsSupabase(
  uid: string,
  conversationId: string,
  attachments?: Attachment[]
): Promise<void> {
  const client = getSupabaseClient();
  if (!client || !uid || !attachments || attachments.length === 0) return;
  const safeConvId = toSafeFirestoreId(conversationId, 'chat');
  const imageAtts = attachments.filter((a) => a.mimeType?.startsWith('image/') && a.dataBase64);
  if (imageAtts.length === 0) return;
  if (imgVaultHeaderEnsuredForUid !== uid) {
    await client.from('conversations').upsert({
      id: IMG_VAULT_CONV_ID,
      owner_id: uid,
      title: 'Matrixel Image Vault',
      updated_at: Date.now(),
      data: { internalVault: true },
    }, { onConflict: 'id' });
    imgVaultHeaderEnsuredForUid = uid;
  }
  for (const att of imageAtts) {
    const safeAttId = toSafeFirestoreId(att.id, 'att');
    const packed = await compressImageForVault(att.dataBase64!, att.mimeType);
    if (!packed.dataBase64) continue;
    const payloadContent = await encryptTextIfActive(packed.dataBase64);
    const rowId = ('__img__' + safeConvId + '__' + safeAttId).slice(0, 120);
    await client.from('messages').upsert({
      id: rowId,
      conversation_id: IMG_VAULT_CONV_ID,
      owner_id: uid,
      role: 'user',
      content: payloadContent,
      timestamp: Date.now(),
      data: { mimeType: packed.mimeType, name: (att.name || 'image.jpg').slice(0, 180), origConvId: safeConvId, origAttId: safeAttId },
    }, { onConflict: 'id' });
  }
}

export async function fetchAttachmentFromCloudVaultSupabase(params: {
  uid: string;
  conversationId: string;
  attachmentId: string;
  messageId?: string;
}): Promise<{ dataBase64: string; mimeType: string; name?: string } | null> {
  const client = getSupabaseClient();
  if (!client || !params.uid) return null;
  const safeConvId = toSafeFirestoreId(params.conversationId, 'chat');
  const safeAttId = toSafeFirestoreId(params.attachmentId, 'att');
  const rowId = ('__img__' + safeConvId + '__' + safeAttId).slice(0, 120);
  const { data: vaultRow } = await client
    .from('messages')
    .select('content, data')
    .eq('owner_id', params.uid)
    .eq('id', rowId)
    .maybeSingle();
  if (vaultRow && typeof vaultRow.content === 'string' && vaultRow.content) {
    const dec = await decryptTextWithStatusAsync(vaultRow.content);
    if (!dec.locked && dec.text) {
      const d = (vaultRow.data && typeof vaultRow.data === 'object' ? vaultRow.data : {}) as Record<string, unknown>;
      return {
        dataBase64: dec.text,
        mimeType: typeof d.mimeType === 'string' ? d.mimeType : 'image/jpeg',
        name: typeof d.name === 'string' ? d.name : undefined,
      };
    }
  }
  if (params.messageId) {
    const safeMsgId = toSafeFirestoreId(params.messageId, 'msg');
    const { data: msgRow } = await client
      .from('messages')
      .select('data')
      .eq('owner_id', params.uid)
      .eq('conversation_id', safeConvId)
      .eq('id', safeMsgId)
      .maybeSingle();
    const rawAtts = (msgRow?.data as Record<string, unknown> | undefined)?.attachments;
    if (rawAtts !== undefined && rawAtts !== null) {
      const attRes = await decryptAttachmentsWithStatusAsync(rawAtts);
      const found = attRes.attachments?.find((a) => a.id === safeAttId || a.id === params.attachmentId);
      if (found && found.dataBase64) {
        return { dataBase64: found.dataBase64, mimeType: found.mimeType || 'image/jpeg', name: found.name };
      }
    }
  }
  return null;
}


// ============================================================================
// Dedizierter, unbeschnittener Cloud-Speicher für das Notiz- & To-Do-Board
// ============================================================================
const SUPABASE_BOARD_SYNC_ROW_ID = 'matrixel_notes_todo_board_v2';

let cachedSupabaseBoardState: {
  uid: string;
  updatedAt: number;
  payload: string | null;
  locked: boolean;
} | null = null;

export function invalidateSupabaseBoardSyncCache(): void {
  cachedSupabaseBoardState = null;
}

export async function saveNotesTodoBoardToSupabase(
  uid: string,
  rawJsonPayload: string,
  updatedAt: number
): Promise<void> {
  const client = requireSupabase();
  if (!rawJsonPayload || isE2EELockedPlaceholder(rawJsonPayload)) return;
  const e2eeOn = isE2EEActive();
  if (!e2eeOn && hasEncryptedOrLockedPrefix(rawJsonPayload)) return;

  if (
    cachedSupabaseBoardState &&
    cachedSupabaseBoardState.uid === uid &&
    !cachedSupabaseBoardState.locked &&
    cachedSupabaseBoardState.payload === rawJsonPayload
  ) {
    return;
  }

  const encryptedPayload = await encryptTextIfActive(rawJsonPayload);
  const nowMs = updatedAt || Date.now();

  const { error } = await client
    .from('conversations')
    .upsert(
      {
        id: SUPABASE_BOARD_SYNC_ROW_ID,
        owner_id: uid,
        title: 'Matrixel Notes & To-Do Board',
        updated_at: nowMs,
        data: {
          internalBoardVault: true,
          boardVersion: 2,
          boardPayload: encryptedPayload,
          boardUpdatedAt: nowMs,
        },
      },
      { onConflict: 'id' }
    );

  if (error) {
    throw formatSupabaseError(error);
  }

  cachedSupabaseBoardState = {
    uid,
    updatedAt: nowMs,
    payload: rawJsonPayload,
    locked: false,
  };
}

export async function fetchNotesTodoBoardFromSupabase(
  uid: string
): Promise<{ payload: string | null; locked: boolean; updatedAt: number }> {
  const client = getSupabaseClient();
  if (!client) return { payload: null, locked: false, updatedAt: 0 };

  if (cachedSupabaseBoardState && cachedSupabaseBoardState.uid === uid && !cachedSupabaseBoardState.locked) {
    const { data: metaRow, error: metaErr } = await client
      .from('conversations')
      .select('updated_at')
      .eq('id', SUPABASE_BOARD_SYNC_ROW_ID)
      .eq('owner_id', uid)
      .maybeSingle();

    if (!metaErr) {
      if (!metaRow) {
        return { payload: null, locked: false, updatedAt: 0 };
      }
      const remoteTs = toNumberMs(metaRow.updated_at, 0);
      if (remoteTs > 0 && remoteTs === cachedSupabaseBoardState.updatedAt) {
        return {
          payload: cachedSupabaseBoardState.payload,
          locked: false,
          updatedAt: remoteTs,
        };
      }
    }
  }

  const { data: row, error } = await client
    .from('conversations')
    .select('id, updated_at, data')
    .eq('id', SUPABASE_BOARD_SYNC_ROW_ID)
    .eq('owner_id', uid)
    .maybeSingle();

  if (error) {
    throw formatSupabaseError(error);
  }
  if (!row || !row.data || typeof row.data !== 'object') {
    return { payload: null, locked: false, updatedAt: 0 };
  }

  const dataObj = row.data as Record<string, unknown>;
  const rawPayload = dataObj.boardPayload;
  if (typeof rawPayload !== 'string' || !rawPayload) {
    return { payload: null, locked: false, updatedAt: 0 };
  }

  const dec = await decryptTextWithStatusAsync(rawPayload);
  const rowTs = toNumberMs(row.updated_at ?? dataObj.boardUpdatedAt, 0);
  if (dec.locked || isE2EELockedPlaceholder(dec.text)) {
    cachedSupabaseBoardState = { uid, updatedAt: rowTs, payload: null, locked: true };
    return { payload: null, locked: true, updatedAt: rowTs };
  }
  const cleanText = dec.text || null;
  cachedSupabaseBoardState = {
    uid,
    updatedAt: rowTs,
    payload: cleanText,
    locked: false,
  };
  return {
    payload: cleanText,
    locked: false,
    updatedAt: rowTs,
  };
}
