import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type QueryDocumentSnapshot,
  type Unsubscribe,
  setDoc,
} from 'firebase/firestore';
import {
  db,
  handleFirestoreError,
  isFirestoreIndexError,
  isFirestoreQuotaError,
  OperationType,
} from '../firebase';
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
  CLOUD_SYNC_ENABLED_STORAGE_KEY,
  FIRESTORE_QUOTA_MUTE_MS,
  getConversationSyncWatermark,
  getSyncProvider,
  INITIAL_MESSAGE_PAGE_SIZE,
  isCloudSyncEnabled,
  isLoadLimit30Enabled,
  isValidThinkingMode,
  LOAD_LIMIT_30_STORAGE_KEY,
  makeLastMessagePreview,
  MAX_IMAGE_BASE64_LEN,
  MAX_MESSAGE_CONTENT_LEN,
  MAX_TITLE_LEN,
  maxPreciseCursor,
  measureUtf8Bytes,
  minPreciseCursor,
  parseRecalledRange,
  prepareAttachmentsForSync,
  QUOTA_GUARD_ENABLED_STORAGE_KEY,
  sanitizeCategory,
  sanitizeMemory,
  sanitizeMetrics,
  sanitizeRecalledRange,
  setCloudSyncEnabled as setCloudSyncEnabledRaw,
  setLoadLimit30Enabled,
  setSyncProvider as setSyncProviderRaw,
  subscribeSyncConfigChange,
  SYNC_PROVIDER_STORAGE_KEY,
  toSafeFirestoreId,
  truncateUtf8,
  updateConversationSyncWatermark,
  type CloudConversationMeta,
  type ConversationMessagesDelta,
  type ConversationSyncWatermark,
  type PreciseTimestampCursor,
} from './chatSyncUtils';
import {
  decryptAttachmentsWithStatusAsync,
  decryptMemoryWithStatusAsync,
  decryptTextIfNeeded,
  decryptTextWithStatusAsync,
  E2EE_LOCKED_PLACEHOLDER,
  E2EE_PREFIX,
  encryptAttachmentFieldsIfActive,
  encryptMemoryFieldsIfActive,
  encryptTextIfActive,
  hasEncryptedOrLockedPrefix,
  isE2EEActive,
  isE2EEEncryptedValue,
  isE2EELockedPlaceholder,
} from './cryptoService';
import {
  batchSetConversationsCategoryInCloudSupabase,
  deleteConversationInCloudSupabase,
  deleteMessagesInCloudSupabase,
  fetchAllRemainingOlderMessagesSupabase,
  fetchConversationMessagesDeltaOnceSupabase,
  fetchConversationMessagesOnceSupabase,
  fetchConversationsOnceSupabase,
  fetchOlderConversationMessagesSupabase,
  renameConversationInCloudSupabase,
  saveConversationMemoryToCloudSupabase,
  saveConversationSettingsToCloudSupabase,
  saveTurnMessageToCloudSupabase,
  setConversationCategoryInCloudSupabase,
  subscribeConversationMessagesSupabase,
  subscribeConversationsSupabase,
  toggleArchiveConversationInCloudSupabase,
  togglePinConversationInCloudSupabase,
  uploadCompleteConversationToSupabase,
  saveNotesTodoBoardToSupabase,
  fetchNotesTodoBoardFromSupabase,
} from './supabaseChatSync';

export {
  clearConversationSyncWatermark,
  CLOUD_SYNC_ENABLED_STORAGE_KEY,
  FIRESTORE_QUOTA_MUTE_MS,
  getConversationSyncWatermark,
  getSyncProvider,
  INITIAL_MESSAGE_PAGE_SIZE,
  isCloudSyncEnabled,
  isLoadLimit30Enabled,
  LOAD_LIMIT_30_STORAGE_KEY,
  QUOTA_GUARD_ENABLED_STORAGE_KEY,
  setLoadLimit30Enabled,
  subscribeSyncConfigChange,
  SYNC_PROVIDER_STORAGE_KEY,
  toSafeFirestoreId,
  updateConversationSyncWatermark,
  type CloudConversationMeta,
  type ConversationMessagesDelta,
  type ConversationSyncWatermark,
  type PreciseTimestampCursor,
};

const QUOTA_MUTE_STORAGE_KEY = 'matrixel.firestore.quotaMutedUntil.v1';
const OFFLINE_MIRROR_STORAGE_KEY = 'matrixel.offlineBackupMirror.v1';

export function setSyncProvider(provider: 'firebase' | 'supabase' | 'p2p' | 'none'): void {
  cancelAllDebouncedCloudTasks();
  setSyncProviderRaw(provider);
}

export function setCloudSyncEnabled(enabled: boolean): void {
  if (!enabled) {
    cancelAllDebouncedCloudTasks();
  }
  setCloudSyncEnabledRaw(enabled);
}

function isSyncBlockedByCircuitBreaker(): boolean {
  const provider = getSyncProvider();
  if (provider === 'none' || provider === 'p2p') return true;
  if (!isCloudSyncEnabled()) return true;
  if (provider === 'firebase' && isFirestoreQuotaMuted()) return true;
  return false;
}

// ============================================================================
// E2EE-Schutzschicht (Idempotenz-Sperre, 3-Stufen-Selbstheilung, Überschreib-Schutz & P2P-E2EE)
// ============================================================================

export async function encryptText(text: string): Promise<string> {
  // ALLERERSTE PRÜFUNG: Niemals einen bereits verschlüsselten Text ('e2ee:v1:') doppelt verschlüsseln!
  if (typeof text === 'string' && text.startsWith('e2ee:v1:')) {
    return text;
  }
  return encryptTextIfActive(text);
}

export async function decryptText(text: string, depth = 0): Promise<string> {
  if (typeof text !== 'string' || !text.startsWith('e2ee:v1:') || depth >= 3) {
    return text;
  }
  const step = await decryptTextIfNeeded(text);
  if (
    typeof step === 'string' &&
    step.startsWith('e2ee:v1:') &&
    step !== text &&
    depth + 1 < 3
  ) {
    return decryptText(step, depth + 1);
  }
  return step;
}

export function isE2EEAvailableForCurrentProvider(): boolean {
  // E2EE ist in Cloud-Modi (Firebase / Supabase) sowie im P2P-Modus uneingeschränkt aktiv nutzbar
  const provider = getSyncProvider();
  return provider === 'firebase' || provider === 'supabase' || provider === 'p2p' || isE2EEActive();
}

export function messageHasEncryptedOrLockedContent(message: ChatMessage): boolean {
  if (hasEncryptedOrLockedPrefix(message.content)) return true;
  if (hasEncryptedOrLockedPrefix(message.thinking)) return true;
  if (Array.isArray(message.attachments)) {
    for (const att of message.attachments) {
      if (
        hasEncryptedOrLockedPrefix(att.name) ||
        hasEncryptedOrLockedPrefix(att.textContent) ||
        hasEncryptedOrLockedPrefix(att.dataBase64)
      ) {
        return true;
      }
    }
  }
  return false;
}

export function shouldBlockUnkeyedE2EEOverwrite(value: unknown): boolean {
  return !isE2EEActive() && hasEncryptedOrLockedPrefix(value);
}

async function encryptTruncatedField(value: string, maxBytes: number): Promise<string> {
  if (typeof value === 'string' && value.startsWith(E2EE_PREFIX)) {
    return value;
  }
  return encryptText(truncateUtf8(value, maxBytes));
}

export { E2EE_LOCKED_PLACEHOLDER, hasEncryptedOrLockedPrefix };

function requireDb() {
  if (!db) {
    throw new Error('Firebase Firestore ist in dieser Installation nicht konfiguriert.');
  }
  return db;
}

// ============================================================================
// 1. Optionaler Software-Limit-Wächter (Standard: AUS für Firebase Blaze)
//    + Offline-Backup-Spiegel + Debounce
// ============================================================================

let inMemoryQuotaMutedUntil: number | null = null;
const quotaMuteListeners = new Set<(mutedUntil: number | null) => void>();

export function isQuotaGuardEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(QUOTA_GUARD_ENABLED_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setQuotaGuardEnabled(enabled: boolean): void {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(QUOTA_GUARD_ENABLED_STORAGE_KEY, enabled ? 'true' : 'false');
    } catch {
      // Ignore storage errors
    }
  }
  if (!enabled) {
    clearFirestoreQuotaMute();
  }
}

export function clearStaleQuotaLocksOnStartup(): void {
  if (isQuotaGuardEnabled()) return;
  inMemoryQuotaMutedUntil = null;
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(QUOTA_MUTE_STORAGE_KEY);
    window.localStorage.removeItem('matrixel.firestore.quotaLock.v1');
    window.localStorage.removeItem('matrixel_quota_locked_until');
  } catch {
    // Ignore storage errors
  }
}

clearStaleQuotaLocksOnStartup();

function readStoredQuotaMutedUntil(): number | null {
  if (!isQuotaGuardEnabled()) return null;
  if (typeof window === 'undefined') return inMemoryQuotaMutedUntil;
  try {
    const raw = window.localStorage.getItem(QUOTA_MUTE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed <= Date.now()) {
      window.localStorage.removeItem(QUOTA_MUTE_STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return inMemoryQuotaMutedUntil;
  }
}

export function getFirestoreQuotaMutedUntil(): number | null {
  if (!isQuotaGuardEnabled()) {
    if (inMemoryQuotaMutedUntil !== null) {
      inMemoryQuotaMutedUntil = null;
    }
    return null;
  }
  const now = Date.now();
  if (inMemoryQuotaMutedUntil !== null) {
    if (inMemoryQuotaMutedUntil > now) return inMemoryQuotaMutedUntil;
    inMemoryQuotaMutedUntil = null;
  }
  const stored = readStoredQuotaMutedUntil();
  if (stored !== null && stored > now) {
    inMemoryQuotaMutedUntil = stored;
    return stored;
  }
  return null;
}

export function isFirestoreQuotaMuted(): boolean {
  if (!isQuotaGuardEnabled()) return false;
  return getFirestoreQuotaMutedUntil() !== null;
}

export function getQuotaMuteRemainingMinutes(): number {
  if (!isQuotaGuardEnabled()) return 0;
  const until = getFirestoreQuotaMutedUntil();
  if (!until) return 0;
  return Math.max(1, Math.ceil((until - Date.now()) / 60_000));
}

function notifyQuotaListeners(value: number | null) {
  for (const listener of quotaMuteListeners) {
    try {
      listener(value);
    } catch {
      // Ignore listener errors
    }
  }
}

export function activateFirestoreQuotaMute(
  durationMs = FIRESTORE_QUOTA_MUTE_MS
): number | null {
  if (!isQuotaGuardEnabled()) {
    return null;
  }
  const until = Date.now() + Math.max(60_000, durationMs);
  inMemoryQuotaMutedUntil = until;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(QUOTA_MUTE_STORAGE_KEY, String(until));
    } catch {
      // Ignore storage errors
    }
  }
  cancelAllDebouncedCloudTasks();
  notifyQuotaListeners(until);
  return until;
}

export function clearFirestoreQuotaMute(): void {
  inMemoryQuotaMutedUntil = null;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(QUOTA_MUTE_STORAGE_KEY);
      window.localStorage.removeItem('matrixel.firestore.quotaLock.v1');
      window.localStorage.removeItem('matrixel_quota_locked_until');
    } catch {
      // Ignore storage errors
    }
  }
  notifyQuotaListeners(null);
}

export function subscribeQuotaMute(
  listener: (mutedUntil: number | null) => void
): () => void {
  quotaMuteListeners.add(listener);
  return () => {
    quotaMuteListeners.delete(listener);
  };
}

function createQuotaPausedError(): Error {
  const mins = getQuotaMuteRemainingMinutes() || 15;
  return new Error(
    `Software-Limit-Wächter aktiv: Hintergrund-Sync ist für ca. ${mins} Min. pausiert – Matrixel arbeitet im Local-First-Modus weiter.`
  );
}

export function saveOfflineConversationsMirror(
  uid: string | null,
  conversations: Conversation[]
): void {
  if (typeof window === 'undefined' || conversations.length === 0) return;
  const payload = {
    uid: uid || 'local',
    savedAt: Date.now(),
    conversations,
  };
  try {
    window.localStorage.setItem(OFFLINE_MIRROR_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    try {
      const compactConversations = (conversations ?? []).map((c) => ({
        ...c,
        messages: (c?.messages ?? []).map((m) => ({
          ...m,
          attachments: m?.attachments?.map((a) => ({
            ...a,
            dataBase64: (a?.dataBase64 ?? '').length > 60_000 ? '' : (a?.dataBase64 ?? ''),
            previewUrl: undefined,
          })),
        })),
      }));
      window.localStorage.setItem(
        OFFLINE_MIRROR_STORAGE_KEY,
        JSON.stringify({
          uid: uid || 'local',
          savedAt: Date.now(),
          conversations: compactConversations,
        })
      );
    } catch {
      // Ignore storage quota errors
    }
  }
}

export function loadOfflineConversationsMirror(uid?: string | null): Conversation[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(OFFLINE_MIRROR_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as { uid?: string; conversations?: unknown };
    if (!parsed || !Array.isArray(parsed.conversations)) return [];
    if (uid && parsed.uid && parsed.uid !== 'local' && parsed.uid !== uid) {
      return [];
    }
    return parsed.conversations as Conversation[];
  } catch {
    return [];
  }
}

interface PendingDebouncedTask {
  timerId: number;
  task: () => Promise<void>;
  onSuccess?: () => void;
  onError?: (err: unknown) => void;
}
const debouncedCloudTasks = new Map<string, PendingDebouncedTask>();

export function scheduleDebouncedCloudTask(
  key: string,
  delayMs: number,
  task: () => Promise<void>,
  onSuccess?: () => void,
  onError?: (err: unknown) => void
): void {
  if (isSyncBlockedByCircuitBreaker()) return;
  const existing = debouncedCloudTasks.get(key);
  if (existing && typeof window !== 'undefined') {
    window.clearTimeout(existing.timerId);
  }
  if (typeof window === 'undefined') {
    void task().then(() => onSuccess?.(), (err) => onError?.(err));
    return;
  }
  const timerId = window.setTimeout(() => {
    debouncedCloudTasks.delete(key);
    if (isSyncBlockedByCircuitBreaker()) return;
    void task()
      .then(() => {
        onSuccess?.();
      })
      .catch((err: unknown) => {
        onError?.(err);
      });
  }, Math.max(0, delayMs));
  debouncedCloudTasks.set(key, { timerId, task, onSuccess, onError });
}

export function cancelDebouncedCloudTask(key: string): void {
  const entry = debouncedCloudTasks.get(key);
  if (entry && typeof window !== 'undefined') {
    window.clearTimeout(entry.timerId);
  }
  debouncedCloudTasks.delete(key);
}

export function cancelAllDebouncedCloudTasks(): void {
  if (typeof window !== 'undefined') {
    for (const entry of debouncedCloudTasks.values()) {
      window.clearTimeout(entry.timerId);
    }
  }
  debouncedCloudTasks.clear();
}

// ============================================================================
// 2. Firebase Firestore Helpers & Known-Doc Tracking
// ============================================================================

function toFirestoreTimestamp(cursor: PreciseTimestampCursor): Timestamp {
  return new Timestamp(cursor.seconds, cursor.nanoseconds);
}

function extractConfirmedServerTimestamp(
  docSnap: QueryDocumentSnapshot<DocumentData>
): PreciseTimestampCursor | undefined {
  if (docSnap.metadata.hasPendingWrites) return undefined;
  const raw = docSnap.data();
  if (raw.createdAt instanceof Timestamp) {
    return {
      seconds: raw.createdAt.seconds,
      nanoseconds: raw.createdAt.nanoseconds,
    };
  }
  return undefined;
}

const knownCloudConvIds = new Set<string>();
const knownCloudMsgIds = new Set<string>();

function markKnownCloudConv(uid: string, safeConvId: string) {
  knownCloudConvIds.add(`${uid}:${safeConvId}`);
}

function markKnownCloudMsg(uid: string, safeConvId: string, safeMsgId: string) {
  knownCloudMsgIds.add(`${uid}:${safeConvId}:${safeMsgId}`);
}

function timestampToMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (
    val &&
    typeof val === 'object' &&
    'toMillis' in val &&
    typeof (val as { toMillis: () => number }).toMillis === 'function'
  ) {
    return (val as { toMillis: () => number }).toMillis();
  }
  return Date.now();
}

const FIREBASE_E2EE_MAX_TITLE_BYTES = 80;
const FIREBASE_E2EE_MAX_PREVIEW_BYTES = 130;
const FIREBASE_E2EE_MAX_CONTENT_BYTES = 140_000;
const FIREBASE_E2EE_MAX_IMAGE_BASE64_LEN = 185_000;

async function mapConversationDocAsync(
  id: string,
  data: Record<string, unknown>
): Promise<CloudConversationMeta> {
  const rawCategory = typeof data.category === 'string' ? data.category.trim().slice(0, 48) : '';
  const titleRes =
    typeof data.title === 'string' && data.title
      ? await decryptTextWithStatusAsync(data.title)
      : { text: 'Chat', locked: false };
  const memRes =
    data.memory !== undefined && data.memory !== null
      ? await decryptMemoryWithStatusAsync(data.memory)
      : { memory: undefined, locked: false };
  const previewRes: { text?: string; locked: boolean; rawEncrypted?: string } =
    typeof data.lastMessagePreview === 'string' && data.lastMessagePreview
      ? await decryptTextWithStatusAsync(data.lastMessagePreview)
      : { text: undefined, locked: false };

  return {
    id,
    title: titleRes.text || 'Chat',
    updatedAt: timestampToMs(data.updatedAt),
    profileId: typeof data.profileId === 'string' ? data.profileId : 'gemini-cloud',
    modelOverride: typeof data.modelOverride === 'string' ? data.modelOverride : undefined,
    workbenchLinked: typeof data.workbenchLinked === 'boolean' ? data.workbenchLinked : undefined,
    workbenchId: typeof data.workbenchId === 'string' ? data.workbenchId : undefined,
    workbenchBlockCount: typeof data.workbenchBlockCount === 'number' ? data.workbenchBlockCount : undefined,
    workbenchSettings: data.workbenchSettings && typeof data.workbenchSettings === 'object' ? (data.workbenchSettings as any) : undefined,
    temperatureOverride:
      typeof data.temperatureOverride === 'number' ? data.temperatureOverride : undefined,
    numCtxOverride:
      typeof data.numCtxOverride === 'number' && Number.isFinite(data.numCtxOverride)
        ? Math.max(0, Math.min(2097152, Math.floor(data.numCtxOverride)))
        : undefined,
    thinkingMode: isValidThinkingMode(data.thinkingMode) ? data.thinkingMode : undefined,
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

async function mapMessageDocAsync(docSnap: QueryDocumentSnapshot<DocumentData>): Promise<
  ChatMessage & {
    _sortOrder: number;
    _serverCreatedAt?: PreciseTimestampCursor;
  }
> {
  const data = docSnap.data({ serverTimestamps: 'estimate' });
  const attRes =
    data.attachments !== undefined && data.attachments !== null
      ? await decryptAttachmentsWithStatusAsync(data.attachments)
      : { attachments: undefined, locked: false };

  const contentRes =
    typeof data.content === 'string' && data.content
      ? await decryptTextWithStatusAsync(data.content)
      : { text: '', locked: false };

  const sortOrder =
    typeof data.sortOrder === 'number' ? data.sortOrder : timestampToMs(data.createdAt);

  return {
    id: docSnap.id,
    role: data.role === 'assistant' ? 'assistant' : 'user',
    type: data.type === 'system_notice' ? 'system_notice' : 'chat',
    msgIndex: typeof data.msgIndex === 'number' ? data.msgIndex : undefined,
    content: contentRes.text,
    modelLabel: typeof data.modelLabel === 'string' ? data.modelLabel : undefined,
    senderName: typeof data.senderName === 'string' ? data.senderName : undefined,
    senderAvatar: typeof data.senderAvatar === 'string' ? data.senderAvatar : undefined,
    modelProvider: typeof data.modelProvider === 'string' ? data.modelProvider : undefined,
    modelName: typeof data.modelName === 'string' ? data.modelName : undefined,
    isError: typeof data.isError === 'boolean' ? data.isError : undefined,
    createdAt:
      typeof data.sortOrder === 'number'
        ? data.sortOrder
        : timestampToMs(data.createdAt) || sortOrder,
    metrics: data.metrics as MessageMetrics | undefined,
    recalledRange: parseRecalledRange(data.recalledRange),
    attachments: Array.isArray(attRes.attachments) ? attRes.attachments : undefined,
    _sortOrder: sortOrder,
    _serverCreatedAt: extractConfirmedServerTimestamp(docSnap),
    ...(contentRes.locked && contentRes.rawEncrypted
      ? { _rawEncryptedContent: contentRes.rawEncrypted }
      : {}),
    ...(attRes.locked && attRes.rawEncrypted !== undefined
      ? { _rawEncryptedAttachments: attRes.rawEncrypted }
      : {}),
  };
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

function stripInternalMessageFields(
  items: Array<ChatMessage & { _sortOrder: number; _serverCreatedAt?: PreciseTimestampCursor }>
): ChatMessage[] {
  return items.map(({ _sortOrder: _so, _serverCreatedAt: _sc, ...msg }) => msg);
}

// ============================================================================
// 3. Conversations Metadata Sync (Router: Firebase / Supabase / None)
// ============================================================================

export async function fetchConversationsOnce(uid: string): Promise<CloudConversationMeta[]> {
  if (!isCloudSyncEnabled()) return [];
  const provider = getSyncProvider();
  if (provider === 'none' || provider === 'p2p') return [];
  if (provider === 'supabase') {
    return fetchConversationsOnceSupabase(uid);
  }
  if (!db) return [];
  if (isFirestoreQuotaMuted()) {
    throw createQuotaPausedError();
  }
  const firestore = db;
  const path = `users/${uid}/conversations`;
  try {
    const q = query(collection(firestore, 'users', uid, 'conversations'), where('ownerId', '==', uid));
    const snap = await getDocs(q);
    const list = await Promise.all(
      snap.docs.filter((d) => d.id !== 'matrixel_notes_todo_board_v2' && d.id !== '__matrixel_notes_todo_board_v1__').map((d) => {
        markKnownCloudConv(uid, d.id);
        return mapConversationDocAsync(
          d.id,
          d.data({ serverTimestamps: 'estimate' }) as Record<string, unknown>
        );
      })
    );
    list.sort((a, b) => b.updatedAt - a.updatedAt);
    return list;
  } catch (error) {
    if (isFirestoreQuotaError(error)) {
      if (isQuotaGuardEnabled()) {
        console.warn('Software-Limit-Wächter ausgelöst (fetchConversationsOnce):', path);
        activateFirestoreQuotaMute();
      }
      throw error;
    }
    handleFirestoreError(error, OperationType.LIST, path);
    return [];
  }
}

export function subscribeConversations(
  uid: string,
  onUpdate: (items: CloudConversationMeta[], meta?: { fromCache: boolean }) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  if (!isCloudSyncEnabled()) return () => {};
  const provider = getSyncProvider();
  if (provider === 'none' || provider === 'p2p') return () => {};
  if (provider === 'supabase') {
    return subscribeConversationsSupabase(uid, onUpdate, onError);
  }
  if (!db) return () => {};
  if (isFirestoreQuotaMuted()) {
    return () => {};
  }
  const firestore = db;
  const path = `users/${uid}/conversations`;
  const q = query(collection(firestore, 'users', uid, 'conversations'), where('ownerId', '==', uid));
  const itemsById = new Map<string, CloudConversationMeta>();
  let hasInitialSnapshot = false;
  let disposed = false;
  let snapshotChain = Promise.resolve();

  const unsubSnapshot = onSnapshot(
    q,
    (snapshot) => {
      if (disposed) return;
      const changes = snapshot.docChanges();
      if (hasInitialSnapshot && changes.length === 0) {
        return;
      }
      hasInitialSnapshot = true;

      if (snapshot.empty && snapshot.metadata.fromCache && itemsById.size === 0) {
        return;
      }

      snapshotChain = snapshotChain
        .then(async () => {
          if (disposed) return;
          let touched = false;
          for (const change of changes) {
            if (disposed) return;
            if (change.doc.id === 'matrixel_notes_todo_board_v2' || change.doc.id === '__matrixel_notes_todo_board_v1__') {
              if (change.doc.id === 'matrixel_notes_todo_board_v2' && typeof window !== 'undefined') {
                window.dispatchEvent(new CustomEvent('matrixel:notes-todo-cloud-ping'));
              }
              continue;
            }
            if (change.type === 'removed') {
              if (itemsById.delete(change.doc.id)) {
                touched = true;
              }
              clearConversationSyncWatermark(uid, change.doc.id, 'firebase');
            } else {
              markKnownCloudConv(uid, change.doc.id);
              const mapped = await mapConversationDocAsync(
                change.doc.id,
                change.doc.data({ serverTimestamps: 'estimate' }) as Record<string, unknown>
              );
              if (disposed) return;
              itemsById.set(change.doc.id, mapped);
              touched = true;
            }
          }

          if (disposed || (!touched && itemsById.size > 0)) return;

          const sorted = Array.from(itemsById.values()).sort((a, b) => b.updatedAt - a.updatedAt);
          onUpdate(sorted, { fromCache: snapshot.metadata.fromCache });
        })
        .catch((err) => {
          if (!disposed && onError) onError(err);
        });
    },
    (error) => {
      if (disposed) return;
      if (isFirestoreQuotaError(error)) {
        if (isQuotaGuardEnabled()) {
          console.warn('Software-Limit-Wächter ausgelöst (subscribeConversations):', path);
          activateFirestoreQuotaMute();
        }
        if (onError) onError(error);
        return;
      }
      if (onError) onError(error);
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );

  return () => {
    disposed = true;
    unsubSnapshot();
  };
}

// ============================================================================
// 4. Delta-Sync & Lazy Pagination for Messages (Firebase & Supabase)
// ============================================================================

export function subscribeConversationMessages(
  uid: string,
  conversationId: string,
  options: {
    hasLocalMessages: boolean;
    pageSize?: number;
    loadAll?: boolean;
  },
  onDelta: (delta: ConversationMessagesDelta) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  if (!isCloudSyncEnabled()) return () => {};
  const provider = getSyncProvider();
  if (provider === 'none' || provider === 'p2p') return () => {};
  if (provider === 'supabase') {
    return subscribeConversationMessagesSupabase(uid, conversationId, options, onDelta, onError);
  }
  if (!db) return () => {};
  if (isFirestoreQuotaMuted()) {
    return () => {};
  }

  const firestore = db;
  const safeConvId = toSafeFirestoreId(conversationId, 'chat');
  const path = `users/${uid}/conversations/${safeConvId}/messages`;
  const useLimit30 = options.loadAll ? false : isLoadLimit30Enabled();
  const pageSize = Math.max(5, Math.min(100, options.pageSize ?? INITIAL_MESSAGE_PAGE_SIZE));
  const existingWatermark = getConversationSyncWatermark(uid, safeConvId, 'firebase');
  const canUseDeltaQuery =
    options.hasLocalMessages &&
    Boolean(existingWatermark?.lastServerCreatedAt) &&
    (useLimit30 || existingWatermark?.hasMoreOlder === false);

  const msgsCollection = collection(
    firestore,
    'users',
    uid,
    'conversations',
    safeConvId,
    'messages'
  );

  const q = canUseDeltaQuery
    ? query(
        msgsCollection,
        where('ownerId', '==', uid),
        where('conversationId', '==', safeConvId),
        where('createdAt', '>', toFirestoreTimestamp(existingWatermark!.lastServerCreatedAt!)),
        orderBy('createdAt', 'asc')
      )
    : useLimit30
    ? query(
        msgsCollection,
        where('ownerId', '==', uid),
        where('conversationId', '==', safeConvId),
        orderBy('createdAt', 'desc'),
        limit(pageSize)
      )
    : query(
        msgsCollection,
        where('ownerId', '==', uid),
        where('conversationId', '==', safeConvId),
        orderBy('createdAt', 'asc')
      );

  let isFirstSnapshot = true;
  let disposed = false;
  let snapshotChain = Promise.resolve();

  const unsubSnapshot = onSnapshot(
    q,
    (snapshot) => {
      if (disposed) return;
      const changes = snapshot.docChanges();
      if (!isFirstSnapshot && changes.length === 0) {
        return;
      }

      if (isFirstSnapshot && snapshot.empty && snapshot.metadata.fromCache && options.hasLocalMessages) {
        return;
      }

      const wasFirst = isFirstSnapshot;
      isFirstSnapshot = false;

      snapshotChain = snapshotChain
        .then(async () => {
          if (disposed) return;
          const upsertedMapped: Array<
            ChatMessage & { _sortOrder: number; _serverCreatedAt?: PreciseTimestampCursor }
          > = [];
          const removedIds: string[] = [];

          let batchMaxServerTs: PreciseTimestampCursor | undefined;
          let batchMinServerTs: PreciseTimestampCursor | undefined;

          for (const change of changes) {
            if (disposed) return;
            if (change.type === 'removed') {
              const canPropagateRemoval =
                !wasFirst &&
                !snapshot.metadata.fromCache &&
                !change.doc.metadata.hasPendingWrites &&
                (canUseDeltaQuery || !useLimit30);
              if (canPropagateRemoval) {
                removedIds.push(change.doc.id);
              }
              continue;
            }

            markKnownCloudMsg(uid, safeConvId, change.doc.id);
            const mapped = await mapMessageDocAsync(change.doc);
            if (disposed) return;
            upsertedMapped.push(mapped);
            if (mapped._serverCreatedAt) {
              batchMaxServerTs = maxPreciseCursor(batchMaxServerTs, mapped._serverCreatedAt);
              batchMinServerTs = minPreciseCursor(batchMinServerTs, mapped._serverCreatedAt);
            }
          }

          if (disposed) return;

          if (wasFirst && !canUseDeltaQuery) {
            if (upsertedMapped.length === 0 && snapshot.docs.length > 0) {
              for (const d of snapshot.docs) {
                if (disposed) return;
                markKnownCloudMsg(uid, safeConvId, d.id);
                const mapped = await mapMessageDocAsync(d);
                if (disposed) return;
                upsertedMapped.push(mapped);
                if (mapped._serverCreatedAt) {
                  batchMaxServerTs = maxPreciseCursor(batchMaxServerTs, mapped._serverCreatedAt);
                  batchMinServerTs = minPreciseCursor(batchMinServerTs, mapped._serverCreatedAt);
                }
              }
            }
            let snapshotMinTs = batchMinServerTs;
            let snapshotMaxTs = batchMaxServerTs;
            if (snapshot.docs.length > 0 && (!snapshotMinTs || !snapshotMaxTs)) {
              for (const d of snapshot.docs) {
                const ts = extractConfirmedServerTimestamp(d);
                if (ts) {
                  snapshotMinTs = minPreciseCursor(snapshotMinTs, ts);
                  snapshotMaxTs = maxPreciseCursor(snapshotMaxTs, ts);
                }
              }
            }
            const hasMoreOlder = useLimit30 ? snapshot.docs.length >= pageSize : false;
            updateConversationSyncWatermark(
              uid,
              safeConvId,
              {
                lastServerCreatedAt: snapshotMaxTs,
                oldestLoadedCreatedAt: snapshotMinTs,
                hasMoreOlder,
              },
              'firebase'
            );

            upsertedMapped.sort(compareMappedMessagesAsc);
            onDelta({
              mode: 'initial_window',
              upserted: stripInternalMessageFields(upsertedMapped),
              removedIds,
              hasMoreOlder,
            });
            return;
          }

          if (upsertedMapped.length === 0 && removedIds.length === 0) {
            return;
          }

          if (batchMaxServerTs) {
            updateConversationSyncWatermark(
              uid,
              safeConvId,
              { lastServerCreatedAt: batchMaxServerTs },
              'firebase'
            );
          }

          upsertedMapped.sort(compareMappedMessagesAsc);
          onDelta({
            mode: 'delta_append',
            upserted: stripInternalMessageFields(upsertedMapped),
            removedIds,
          });
        })
        .catch((err) => {
          if (!disposed && onError) onError(err);
        });
    },
    (error) => {
      if (disposed) return;
      if (isFirestoreQuotaError(error)) {
        if (isQuotaGuardEnabled()) {
          console.warn('Software-Limit-Wächter ausgelöst (subscribeConversationMessages):', path);
          activateFirestoreQuotaMute();
        }
        if (onError) onError(error);
        return;
      }
      if (isFirestoreIndexError(error)) {
        console.warn(
          'Firestore-Index für Delta-Sync erforderlich (subscribeConversationMessages):',
          error
        );
        if (onError) onError(error);
        return;
      }
      if (onError) onError(error);
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );

  return () => {
    disposed = true;
    unsubSnapshot();
  };
}

export async function fetchConversationMessagesDeltaOnce(
  uid: string,
  conversationId: string,
  options: {
    hasLocalMessages: boolean;
    pageSize?: number;
    loadAll?: boolean;
  }
): Promise<ConversationMessagesDelta> {
  if (!isCloudSyncEnabled()) {
    return { mode: 'delta_append', upserted: [], removedIds: [] };
  }
  const provider = getSyncProvider();
  if (provider === 'none' || provider === 'p2p') {
    return { mode: 'delta_append', upserted: [], removedIds: [] };
  }
  if (provider === 'supabase') {
    return fetchConversationMessagesDeltaOnceSupabase(uid, conversationId, options);
  }
  if (!db) {
    return { mode: 'delta_append', upserted: [], removedIds: [] };
  }
  if (isFirestoreQuotaMuted()) {
    throw createQuotaPausedError();
  }

  const firestore = db;
  const safeConvId = toSafeFirestoreId(conversationId, 'chat');
  const path = `users/${uid}/conversations/${safeConvId}/messages`;
  const useLimit30 = options.loadAll ? false : isLoadLimit30Enabled();
  const pageSize = Math.max(5, Math.min(100, options.pageSize ?? INITIAL_MESSAGE_PAGE_SIZE));
  const existingWatermark = getConversationSyncWatermark(uid, safeConvId, 'firebase');
  const canUseDeltaQuery =
    options.hasLocalMessages &&
    Boolean(existingWatermark?.lastServerCreatedAt) &&
    (useLimit30 || existingWatermark?.hasMoreOlder === false);

  const msgsCollection = collection(
    firestore,
    'users',
    uid,
    'conversations',
    safeConvId,
    'messages'
  );

  try {
    const q = canUseDeltaQuery
      ? query(
          msgsCollection,
          where('ownerId', '==', uid),
          where('conversationId', '==', safeConvId),
          where('createdAt', '>', toFirestoreTimestamp(existingWatermark!.lastServerCreatedAt!)),
          orderBy('createdAt', 'asc')
        )
      : useLimit30
      ? query(
          msgsCollection,
          where('ownerId', '==', uid),
          where('conversationId', '==', safeConvId),
          orderBy('createdAt', 'desc'),
          limit(pageSize)
        )
      : query(
          msgsCollection,
          where('ownerId', '==', uid),
          where('conversationId', '==', safeConvId),
          orderBy('createdAt', 'asc')
        );

    const snap = await getDocs(q);
    const mappedList = await Promise.all(
      snap.docs.map((d) => {
        markKnownCloudMsg(uid, safeConvId, d.id);
        return mapMessageDocAsync(d);
      })
    );
    mappedList.sort(compareMappedMessagesAsc);

    let maxTs: PreciseTimestampCursor | undefined;
    let minTs: PreciseTimestampCursor | undefined;
    for (const item of mappedList) {
      if (item._serverCreatedAt) {
        maxTs = maxPreciseCursor(maxTs, item._serverCreatedAt);
        minTs = minPreciseCursor(minTs, item._serverCreatedAt);
      }
    }

    if (!canUseDeltaQuery) {
      const hasMoreOlder = useLimit30 ? snap.docs.length >= pageSize : false;
      updateConversationSyncWatermark(
        uid,
        safeConvId,
        {
          lastServerCreatedAt: maxTs,
          oldestLoadedCreatedAt: minTs,
          hasMoreOlder,
        },
        'firebase'
      );
      return {
        mode: 'initial_window',
        upserted: stripInternalMessageFields(mappedList),
        removedIds: [],
        hasMoreOlder,
      };
    }

    if (maxTs) {
      updateConversationSyncWatermark(
        uid,
        safeConvId,
        { lastServerCreatedAt: maxTs },
        'firebase'
      );
    }
    return {
      mode: 'delta_append',
      upserted: stripInternalMessageFields(mappedList),
      removedIds: [],
    };
  } catch (error) {
    if (isFirestoreQuotaError(error)) {
      if (isQuotaGuardEnabled()) {
        console.warn('Software-Limit-Wächter ausgelöst (fetchConversationMessagesDeltaOnce):', path);
        activateFirestoreQuotaMute();
      }
      throw error;
    }
    if (isFirestoreIndexError(error)) {
      console.warn('Firestore-Index für Delta-Sync erforderlich:', error);
      throw error;
    }
    handleFirestoreError(error, OperationType.LIST, path);
    return { mode: 'delta_append', upserted: [], removedIds: [] };
  }
}

export async function fetchOlderConversationMessages(
  uid: string,
  conversationId: string,
  fallbackBeforeMs?: number,
  pageSize = INITIAL_MESSAGE_PAGE_SIZE
): Promise<{
  messages: ChatMessage[];
  hasMoreOlder: boolean;
}> {
  if (!isCloudSyncEnabled()) return { messages: [], hasMoreOlder: false };
  const provider = getSyncProvider();
  if (provider === 'none' || provider === 'p2p') return { messages: [], hasMoreOlder: false };
  if (provider === 'supabase') {
    return fetchOlderConversationMessagesSupabase(uid, conversationId, fallbackBeforeMs, pageSize);
  }
  if (!db) return { messages: [], hasMoreOlder: false };
  if (isFirestoreQuotaMuted()) {
    throw createQuotaPausedError();
  }

  const firestore = db;
  const safeConvId = toSafeFirestoreId(conversationId, 'chat');
  const path = `users/${uid}/conversations/${safeConvId}/messages`;
  const watermark = getConversationSyncWatermark(uid, safeConvId, 'firebase');

  let cursorTs: Timestamp | null = null;
  if (
    typeof fallbackBeforeMs === 'number' &&
    Number.isFinite(fallbackBeforeMs) &&
    fallbackBeforeMs > 0
  ) {
    cursorTs = Timestamp.fromMillis(fallbackBeforeMs);
  } else if (watermark?.oldestLoadedCreatedAt) {
    cursorTs = toFirestoreTimestamp(watermark.oldestLoadedCreatedAt);
  }

  if (!cursorTs) {
    return { messages: [], hasMoreOlder: false };
  }

  const clampedLimit = Math.max(5, Math.min(200, pageSize));

  try {
    const q = query(
      collection(firestore, 'users', uid, 'conversations', safeConvId, 'messages'),
      where('ownerId', '==', uid),
      where('conversationId', '==', safeConvId),
      where('createdAt', '<', cursorTs),
      orderBy('createdAt', 'desc'),
      limit(clampedLimit)
    );
    const snap = await getDocs(q);
    const mapped = await Promise.all(
      snap.docs.map((d) => {
        markKnownCloudMsg(uid, safeConvId, d.id);
        return mapMessageDocAsync(d);
      })
    );
    mapped.sort(compareMappedMessagesAsc);

    let minTs: PreciseTimestampCursor | undefined;
    for (const m of mapped) {
      if (m._serverCreatedAt) {
        minTs = minPreciseCursor(minTs, m._serverCreatedAt);
      }
    }

    const hasMoreOlder = snap.docs.length >= clampedLimit;
    updateConversationSyncWatermark(
      uid,
      safeConvId,
      {
        ...(minTs ? { oldestLoadedCreatedAt: minTs } : {}),
        hasMoreOlder,
      },
      'firebase'
    );

    return {
      messages: stripInternalMessageFields(mapped),
      hasMoreOlder,
    };
  } catch (error) {
    if (isFirestoreQuotaError(error)) {
      if (isQuotaGuardEnabled()) {
        console.warn('Software-Limit-Wächter ausgelöst (fetchOlderConversationMessages):', path);
        activateFirestoreQuotaMute();
      }
      throw error;
    }
    if (isFirestoreIndexError(error)) {
      console.warn('Firestore-Index für Lazy-Archive erforderlich:', error);
      throw error;
    }
    handleFirestoreError(error, OperationType.LIST, path);
    return { messages: [], hasMoreOlder: false };
  }
}

export async function fetchAllRemainingOlderMessages(
  uid: string,
  conversationId: string,
  fallbackBeforeMs?: number
): Promise<ChatMessage[]> {
  if (!isCloudSyncEnabled()) return [];
  const provider = getSyncProvider();
  if (provider === 'none' || provider === 'p2p') return [];
  if (provider === 'supabase') {
    return fetchAllRemainingOlderMessagesSupabase(uid, conversationId, fallbackBeforeMs);
  }
  const accumulated: ChatMessage[] = [];
  let currentFallbackMs = fallbackBeforeMs;
  for (let page = 0; page < 50; page++) {
    const res = await fetchOlderConversationMessages(uid, conversationId, currentFallbackMs, 150);
    if (res.messages.length === 0) break;
    accumulated.push(...res.messages);
    const oldestCreatedAt = res.messages[0]?.createdAt;
    if (typeof oldestCreatedAt === 'number' && oldestCreatedAt > 0) {
      currentFallbackMs = Math.max(1, oldestCreatedAt - 1);
    }
    if (!res.hasMoreOlder) break;
  }
  const safeConvId = toSafeFirestoreId(conversationId, 'chat');
  updateConversationSyncWatermark(uid, safeConvId, { hasMoreOlder: false }, 'firebase');
  return accumulated;
}

export async function fetchConversationMessagesOnce(
  uid: string,
  conversationId: string
): Promise<ChatMessage[]> {
  if (!isCloudSyncEnabled()) return [];
  const provider = getSyncProvider();
  if (provider === 'none' || provider === 'p2p') return [];
  if (provider === 'supabase') {
    return fetchConversationMessagesOnceSupabase(uid, conversationId);
  }
  if (!db) return [];
  if (isFirestoreQuotaMuted()) {
    throw createQuotaPausedError();
  }
  const firestore = db;
  const safeConvId = toSafeFirestoreId(conversationId, 'chat');
  const path = `users/${uid}/conversations/${safeConvId}/messages`;
  try {
    const q = query(
      collection(firestore, 'users', uid, 'conversations', safeConvId, 'messages'),
      where('ownerId', '==', uid),
      where('conversationId', '==', safeConvId)
    );
    const snap = await getDocs(q);
    const list = await Promise.all(
      snap.docs.map((d) => {
        markKnownCloudMsg(uid, safeConvId, d.id);
        return mapMessageDocAsync(d);
      })
    );
    list.sort(compareMappedMessagesAsc);

    let minTs: PreciseTimestampCursor | undefined;
    let maxTs: PreciseTimestampCursor | undefined;
    for (const item of list) {
      if (item._serverCreatedAt) {
        minTs = minPreciseCursor(minTs, item._serverCreatedAt);
        maxTs = maxPreciseCursor(maxTs, item._serverCreatedAt);
      }
    }
    updateConversationSyncWatermark(
      uid,
      safeConvId,
      {
        ...(maxTs ? { lastServerCreatedAt: maxTs } : {}),
        ...(minTs ? { oldestLoadedCreatedAt: minTs } : {}),
        hasMoreOlder: false,
      },
      'firebase'
    );

    return stripInternalMessageFields(list);
  } catch (error) {
    if (isFirestoreQuotaError(error)) {
      if (isQuotaGuardEnabled()) {
        console.warn('Software-Limit-Wächter ausgelöst (fetchConversationMessagesOnce):', path);
        activateFirestoreQuotaMute();
      }
      throw error;
    }
    handleFirestoreError(error, OperationType.LIST, path);
    return [];
  }
}

export async function fetchConversationMessagesFromProvider(
  sourceProvider: 'firebase' | 'supabase',
  uid: string,
  conversationId: string
): Promise<ChatMessage[]> {
  if (!uid || !conversationId) return [];
  if (sourceProvider === 'supabase') {
    return fetchConversationMessagesOnceSupabase(uid, conversationId);
  }
  if (!db || isFirestoreQuotaMuted()) return [];
  const firestore = db;
  const safeConvId = toSafeFirestoreId(conversationId, 'chat');
  const q = query(
    collection(firestore, 'users', uid, 'conversations', safeConvId, 'messages'),
    where('ownerId', '==', uid),
    where('conversationId', '==', safeConvId)
  );
  const snap = await getDocs(q);
  const list = await Promise.all(snap.docs.map((d) => mapMessageDocAsync(d)));
  list.sort(compareMappedMessagesAsc);
  return stripInternalMessageFields(list);
}

// ============================================================================
// 5. Write Operations (Firebase & Supabase Router + Circuit Breaker)
// ============================================================================

function isNotFoundFirestoreError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const code =
    'code' in error && typeof (error as { code?: unknown }).code === 'string'
      ? (error as { code: string }).code.toLowerCase()
      : '';
  return code === 'not-found' || code === 'firestore/not-found';
}

export async function saveTurnMessageToCloud(params: {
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
  if (isSyncBlockedByCircuitBreaker()) return;
  if (getSyncProvider() === 'supabase') {
    return saveTurnMessageToCloudSupabase(params);
  }

  const firestore = requireDb();
  const { uid, conversation, isNewConversation, message, isNewMessage } = params;
  const safeConvId = toSafeFirestoreId(conversation.id, 'chat');
  const safeMsgId = toSafeFirestoreId(message.id, 'msg');
  const convRef = doc(firestore, 'users', uid, 'conversations', safeConvId);
  const msgRef = doc(firestore, 'users', uid, 'conversations', safeConvId, 'messages', safeMsgId);
  const path = `users/${uid}/conversations/${safeConvId}/messages/${safeMsgId}`;

  const e2eeOn = isE2EEActive();

  // Überschreib-Schutz: Gerät ohne aktiven E2EE-Schlüssel darf verschlüsselte/gesperrte Nachrichten
  // ('e2ee:v1:' oder '🔒') NIEMALS in der Cloud überschreiben!
  if (!e2eeOn && messageHasEncryptedOrLockedContent(message)) {
    return;
  }

  const rawMsgContent = message.content || '';
  const contentIsLocked = isE2EELockedPlaceholder(rawMsgContent);
  const hasRawContent = isE2EEEncryptedValue(message._rawEncryptedContent);
  if (contentIsLocked && !hasRawContent) {
    return;
  }
  const safeContent =
    contentIsLocked && hasRawContent
      ? message._rawEncryptedContent!
      : await encryptTruncatedField(
          rawMsgContent,
          e2eeOn ? FIREBASE_E2EE_MAX_CONTENT_BYTES : MAX_MESSAGE_CONTENT_LEN
        );

  const preparedAttachmentsRaw = await prepareAttachmentsForSync(
    message.attachments,
    e2eeOn ? FIREBASE_E2EE_MAX_IMAGE_BASE64_LEN : MAX_IMAGE_BASE64_LEN
  );
  const preparedAttachments = preparedAttachmentsRaw
    ? await encryptAttachmentFieldsIfActive(preparedAttachmentsRaw, {
        maxNameBytes: 145,
        maxTextBytes: 21_000,
      })
    : undefined;
  const cleanMetrics = sanitizeMetrics(message.metrics);
  const cleanRecalledRange = sanitizeRecalledRange(message.recalledRange);
  const cleanMemoryRaw = sanitizeMemory(conversation.memory);
  const hasLockedOrUnkeyedEncryptedMemory = Boolean(
    cleanMemoryRaw &&
      (isE2EELockedPlaceholder(cleanMemoryRaw.styleAndFacts) ||
        cleanMemoryRaw.summaryBlocks.some((b) => isE2EELockedPlaceholder(b.text)) ||
        (!e2eeOn &&
          (hasEncryptedOrLockedPrefix(cleanMemoryRaw.styleAndFacts) ||
            cleanMemoryRaw.summaryBlocks.some((b) => hasEncryptedOrLockedPrefix(b.text)))))
  );
  let cleanMemory: unknown;
  if (cleanMemoryRaw && !hasLockedOrUnkeyedEncryptedMemory) {
    cleanMemory = await encryptMemoryFieldsIfActive(cleanMemoryRaw);
  } else if (
    conversation._rawEncryptedMemory !== undefined &&
    typeof conversation._rawEncryptedMemory === 'object' &&
    !('__e2ee' in (conversation._rawEncryptedMemory as Record<string, unknown>))
  ) {
    cleanMemory = conversation._rawEncryptedMemory;
  }

  const safeCategory = sanitizeCategory(conversation.category);
  const plainPreview = message.type === 'system_notice' ? '' : makeLastMessagePreview(message);
  let storedPreview = '';
  if (
    plainPreview &&
    !isE2EELockedPlaceholder(plainPreview) &&
    !(!e2eeOn && hasEncryptedOrLockedPrefix(plainPreview))
  ) {
    storedPreview = await encryptTruncatedField(
      plainPreview,
      e2eeOn ? FIREBASE_E2EE_MAX_PREVIEW_BYTES : 220
    );
  } else if (isE2EEEncryptedValue(conversation._rawEncryptedPreview)) {
    storedPreview = conversation._rawEncryptedPreview;
  }

  const rawConvTitle = (conversation.title || 'Neuer Chat').trim();
  const titleIsLocked = isE2EELockedPlaceholder(rawConvTitle);
  const titleBlockedByUnkeyedGuard = !e2eeOn && hasEncryptedOrLockedPrefix(rawConvTitle);
  let storedTitle: string | undefined;
  if (!titleIsLocked && !titleBlockedByUnkeyedGuard) {
    storedTitle = rawConvTitle.startsWith(E2EE_PREFIX)
      ? rawConvTitle
      : await encryptText(
          truncateUtf8(
            rawConvTitle,
            e2eeOn ? FIREBASE_E2EE_MAX_TITLE_BYTES : MAX_TITLE_LEN
          ) || 'Neuer Chat'
        );
  } else if (isE2EEEncryptedValue(conversation._rawEncryptedTitle)) {
    storedTitle = conversation._rawEncryptedTitle;
  }

  const msgHasImage = Boolean(
    (message?.attachments ?? []).some((a) => Boolean(a?.mimeType?.startsWith('image/')))
  );
  const msgHasDoc = Boolean(
    (message?.attachments ?? []).some((a) => Boolean(a && !a?.mimeType?.startsWith('image/')))
  );

  const commitTurnBatch = async (shouldCreateConv: boolean, shouldCreateMsg: boolean) => {
    const batch = writeBatch(firestore);

    if (shouldCreateConv) {
      const convData: Record<string, unknown> = {
        ownerId: uid,
        title: storedTitle ?? 'Neuer Chat',
        profileId: truncateUtf8(conversation.profileId || 'gemini-cloud', 64) || 'gemini-cloud',
        messageCount: Math.max(0, Math.floor(conversation.messageCount)),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (conversation.modelOverride) {
        convData.modelOverride = truncateUtf8(conversation.modelOverride, 128);
      }
      const wbInit = conversation as { workbenchLinked?: boolean; workbenchId?: string; workbenchBlockCount?: number; workbenchSettings?: unknown };
      if (typeof wbInit.workbenchLinked === 'boolean') convData.workbenchLinked = wbInit.workbenchLinked;
      if (wbInit.workbenchId) convData.workbenchId = truncateUtf8(wbInit.workbenchId, 128);
      if (typeof wbInit.workbenchBlockCount === 'number') convData.workbenchBlockCount = wbInit.workbenchBlockCount;
      if (wbInit.workbenchSettings) convData.workbenchSettings = wbInit.workbenchSettings;
      if (
        typeof conversation.temperatureOverride === 'number' &&
        Number.isFinite(conversation.temperatureOverride)
      ) {
        convData.temperatureOverride = Math.max(0, Math.min(2, conversation.temperatureOverride));
      }
      if (
        typeof conversation.numCtxOverride === 'number' &&
        Number.isFinite(conversation.numCtxOverride)
      ) {
        convData.numCtxOverride = Math.max(
          0,
          Math.min(2097152, Math.floor(conversation.numCtxOverride))
        );
      }
      if (isValidThinkingMode(conversation.thinkingMode)) {
        convData.thinkingMode = conversation.thinkingMode;
      }
      if (safeCategory) {
        convData.category = safeCategory;
      }
      if (cleanMemory) {
        convData.memory = cleanMemory;
      }
      if (storedPreview) {
        convData.lastMessagePreview = storedPreview;
      }
      if (conversation.hasImages || msgHasImage) {
        convData.hasImages = true;
      }
      if (conversation.hasDocuments || msgHasDoc) {
        convData.hasDocuments = true;
      }
      batch.set(convRef, convData);
    } else {
      const convUpdate: Record<string, unknown> = {
        profileId: truncateUtf8(conversation.profileId || 'gemini-cloud', 64) || 'gemini-cloud',
        messageCount: Math.max(0, Math.floor(conversation.messageCount)),
        updatedAt: serverTimestamp(),
      };
      if (storedTitle !== undefined) {
        convUpdate.title = storedTitle;
      }
      if (conversation.modelOverride) {
        convUpdate.modelOverride = truncateUtf8(conversation.modelOverride, 128);
      }
      const wbConv = conversation as { workbenchLinked?: boolean; workbenchId?: string; workbenchBlockCount?: number; workbenchSettings?: unknown };
      if (typeof wbConv.workbenchLinked === 'boolean') convUpdate.workbenchLinked = wbConv.workbenchLinked;
      if (wbConv.workbenchId) convUpdate.workbenchId = truncateUtf8(wbConv.workbenchId, 128);
      if (typeof wbConv.workbenchBlockCount === 'number') convUpdate.workbenchBlockCount = wbConv.workbenchBlockCount;
      if (wbConv.workbenchSettings) convUpdate.workbenchSettings = wbConv.workbenchSettings;
      if (
        typeof conversation.temperatureOverride === 'number' &&
        Number.isFinite(conversation.temperatureOverride)
      ) {
        convUpdate.temperatureOverride = Math.max(
          0,
          Math.min(2, conversation.temperatureOverride)
        );
      }
      if (
        typeof conversation.numCtxOverride === 'number' &&
        Number.isFinite(conversation.numCtxOverride)
      ) {
        convUpdate.numCtxOverride = Math.max(
          0,
          Math.min(2097152, Math.floor(conversation.numCtxOverride))
        );
      }
      if (isValidThinkingMode(conversation.thinkingMode)) {
        convUpdate.thinkingMode = conversation.thinkingMode;
      }
      if (storedPreview) {
        convUpdate.lastMessagePreview = storedPreview;
      }
      if (conversation.hasImages || msgHasImage) {
        convUpdate.hasImages = true;
      }
      if (conversation.hasDocuments || msgHasDoc) {
        convUpdate.hasDocuments = true;
      }
      batch.update(convRef, convUpdate);
    }

    if (shouldCreateMsg) {
      const msgData: Record<string, unknown> = {
        ownerId: uid,
        conversationId: safeConvId,
        role: message.role,
        type: message.type === 'system_notice' ? 'system_notice' : 'chat',
        content: safeContent,
        sortOrder: message.createdAt || Date.now(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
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
      if (message.senderName) {
        const cleanSenderName = truncateUtf8(message.senderName.trim(), 96);
        if (cleanSenderName) msgData.senderName = cleanSenderName;
      }
      if (message.senderAvatar && measureUtf8Bytes(message.senderAvatar) <= 44000) {
        msgData.senderAvatar = message.senderAvatar;
      }
      if (message.modelProvider) {
        const cleanProvider = truncateUtf8(message.modelProvider.trim(), 64);
        if (cleanProvider) msgData.modelProvider = cleanProvider;
      }
      if (message.modelName) {
        const cleanModelName = truncateUtf8(message.modelName.trim(), 128);
        if (cleanModelName) msgData.modelName = cleanModelName;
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
      if (preparedAttachments && preparedAttachments.length > 0) {
        msgData.attachments = preparedAttachments;
      } else if (Array.isArray(message._rawEncryptedAttachments)) {
        msgData.attachments = message._rawEncryptedAttachments;
      }
      batch.set(msgRef, msgData);
    } else {
      const msgUpdate: Record<string, unknown> = {
        content: safeContent,
        updatedAt: serverTimestamp(),
      };
      if (
        message.type !== 'system_notice' &&
        typeof message.msgIndex === 'number' &&
        Number.isFinite(message.msgIndex) &&
        message.msgIndex >= 1
      ) {
        msgUpdate.msgIndex = Math.floor(message.msgIndex);
      }
      if (message.modelLabel) {
        msgUpdate.modelLabel = truncateUtf8(message.modelLabel, 128);
      }
      if (message.senderName) {
        const cleanSenderName = truncateUtf8(message.senderName.trim(), 96);
        if (cleanSenderName) msgUpdate.senderName = cleanSenderName;
      }
      if (message.senderAvatar && measureUtf8Bytes(message.senderAvatar) <= 44000) {
        msgUpdate.senderAvatar = message.senderAvatar;
      }
      if (message.modelProvider) {
        const cleanProvider = truncateUtf8(message.modelProvider.trim(), 64);
        if (cleanProvider) msgUpdate.modelProvider = cleanProvider;
      }
      if (message.modelName) {
        const cleanModelName = truncateUtf8(message.modelName.trim(), 128);
        if (cleanModelName) msgUpdate.modelName = cleanModelName;
      }
      if (typeof message.isError === 'boolean') {
        msgUpdate.isError = message.isError;
      }
      if (cleanMetrics) {
        msgUpdate.metrics = cleanMetrics;
      }
      if (cleanRecalledRange) {
        msgUpdate.recalledRange = cleanRecalledRange;
      }
      if (preparedAttachments && preparedAttachments.length > 0) {
        msgUpdate.attachments = preparedAttachments;
      } else if (Array.isArray(message._rawEncryptedAttachments)) {
        msgUpdate.attachments = message._rawEncryptedAttachments;
      }
      batch.update(msgRef, msgUpdate);
    }

    await batch.commit();
    markKnownCloudConv(uid, safeConvId);
    markKnownCloudMsg(uid, safeConvId, safeMsgId);
  };

  try {
    await commitTurnBatch(isNewConversation, isNewConversation ? true : isNewMessage);
  } catch (error) {
    if (isNotFoundFirestoreError(error)) {
      try {
        const convSnap = await getDoc(convRef);
        const shouldCreateConv = !convSnap.exists();
        const shouldCreateMsg = shouldCreateConv
          ? true
          : !(await getDoc(msgRef)).exists();
        await commitTurnBatch(shouldCreateConv, shouldCreateMsg);
        return;
      } catch (retryError) {
        if (isFirestoreQuotaError(retryError)) {
          if (isQuotaGuardEnabled()) {
            console.warn('Software-Limit-Wächter ausgelöst (saveTurnMessageToCloud):', path);
            activateFirestoreQuotaMute();
          }
          throw retryError;
        }
        handleFirestoreError(retryError, OperationType.WRITE, path);
      }
    }

    if (isFirestoreQuotaError(error)) {
      if (isQuotaGuardEnabled()) {
        console.warn('Software-Limit-Wächter ausgelöst (saveTurnMessageToCloud):', path);
        activateFirestoreQuotaMute();
      }
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function togglePinConversationInCloud(
  uid: string,
  conversationId: string,
  pinned: boolean
): Promise<void> {
  if (isSyncBlockedByCircuitBreaker()) return;
  if (getSyncProvider() === 'supabase') {
    return togglePinConversationInCloudSupabase(uid, conversationId, pinned);
  }
  const firestore = requireDb();
  const safeConvId = toSafeFirestoreId(conversationId, 'chat');
  const path = `users/${uid}/conversations/${safeConvId}`;
  try {
    await updateDoc(doc(firestore, 'users', uid, 'conversations', safeConvId), {
      pinned,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    if (isFirestoreQuotaError(error)) {
      activateFirestoreQuotaMute();
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function setConversationCategoryInCloud(
  uid: string,
  conversationId: string,
  category?: string
): Promise<void> {
  if (isSyncBlockedByCircuitBreaker()) return;
  if (getSyncProvider() === 'supabase') {
    return setConversationCategoryInCloudSupabase(uid, conversationId, category);
  }
  const firestore = requireDb();
  const safeConvId = toSafeFirestoreId(conversationId, 'chat');
  const path = `users/${uid}/conversations/${safeConvId}`;
  try {
    await updateDoc(doc(firestore, 'users', uid, 'conversations', safeConvId), {
      category: sanitizeCategory(category),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    if (isFirestoreQuotaError(error)) {
      activateFirestoreQuotaMute();
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function batchSetConversationsCategoryInCloud(
  uid: string,
  conversationIds: string[],
  category?: string
): Promise<void> {
  if (isSyncBlockedByCircuitBreaker()) return;
  if (getSyncProvider() === 'supabase') {
    return batchSetConversationsCategoryInCloudSupabase(uid, conversationIds, category);
  }
  const firestore = requireDb();
  const uniqueIds = Array.from(new Set(conversationIds)).filter(Boolean);
  if (uniqueIds.length === 0) return;
  const safeCategory = sanitizeCategory(category);
  const path = `users/${uid}/conversations`;
  try {
    for (let i = 0; i < uniqueIds.length; i += 400) {
      const slice = uniqueIds.slice(i, i + 400);
      const batch = writeBatch(firestore);
      for (const id of slice) {
        const safeConvId = toSafeFirestoreId(id, 'chat');
        batch.update(doc(firestore, 'users', uid, 'conversations', safeConvId), {
          category: safeCategory,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  } catch (error) {
    if (isFirestoreQuotaError(error)) {
      activateFirestoreQuotaMute();
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function toggleArchiveConversationInCloud(
  uid: string,
  conversationId: string,
  archived: boolean,
  archivedAt: number
): Promise<void> {
  if (isSyncBlockedByCircuitBreaker()) return;
  if (getSyncProvider() === 'supabase') {
    return toggleArchiveConversationInCloudSupabase(uid, conversationId, archived, archivedAt);
  }
  const firestore = requireDb();
  const safeConvId = toSafeFirestoreId(conversationId, 'chat');
  const path = `users/${uid}/conversations/${safeConvId}`;
  try {
    await updateDoc(doc(firestore, 'users', uid, 'conversations', safeConvId), {
      archived,
      archivedAt: archived ? archivedAt : 0,
      pinned: false,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    if (isFirestoreQuotaError(error)) {
      activateFirestoreQuotaMute();
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function renameConversationInCloud(
  uid: string,
  conversationId: string,
  title: string,
  profileId = 'gemini-cloud'
): Promise<void> {
  if (isSyncBlockedByCircuitBreaker()) return;
  if (getSyncProvider() === 'supabase') {
    return renameConversationInCloudSupabase(uid, conversationId, title, profileId);
  }
  const firestore = requireDb();
  const safeConvId = toSafeFirestoreId(conversationId, 'chat');
  const path = `users/${uid}/conversations/${safeConvId}`;
  const e2eeOn = isE2EEActive();
  const rawTitle = title.trim();
  if (!e2eeOn && hasEncryptedOrLockedPrefix(rawTitle)) return;
  if (isE2EELockedPlaceholder(rawTitle)) return;
  const storedTitle = rawTitle.startsWith(E2EE_PREFIX)
    ? rawTitle
    : await encryptText(
        truncateUtf8(rawTitle, e2eeOn ? FIREBASE_E2EE_MAX_TITLE_BYTES : MAX_TITLE_LEN) ||
          'Neuer Chat'
      );
  try {
    await updateDoc(doc(firestore, 'users', uid, 'conversations', safeConvId), {
      title: storedTitle,
      profileId: profileId.slice(0, 64),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    if (isFirestoreQuotaError(error)) {
      activateFirestoreQuotaMute();
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteMessagesInCloud(
  uid: string,
  conversationId: string,
  messageIds: string[],
  nextMessageCount?: number
): Promise<void> {
  if (isSyncBlockedByCircuitBreaker()) return;
  if (getSyncProvider() === 'supabase') {
    return deleteMessagesInCloudSupabase(uid, conversationId, messageIds, nextMessageCount);
  }
  const firestore = requireDb();
  const uniqueIds = Array.from(new Set(messageIds)).filter((id) => Boolean(id));
  if (uniqueIds.length === 0) return;

  const safeConvId = toSafeFirestoreId(conversationId, 'chat');
  const path = `users/${uid}/conversations/${safeConvId}/messages`;
  try {
    for (let i = 0; i < uniqueIds.length; i += 400) {
      const slice = uniqueIds.slice(i, i + 400);
      const isFinalChunk = i + 400 >= uniqueIds.length;
      const batch = writeBatch(firestore);
      for (const messageId of slice) {
        const safeMsgId = toSafeFirestoreId(messageId, 'msg');
        batch.delete(
          doc(firestore, 'users', uid, 'conversations', safeConvId, 'messages', safeMsgId)
        );
      }
      if (isFinalChunk && typeof nextMessageCount === 'number') {
        batch.update(doc(firestore, 'users', uid, 'conversations', safeConvId), {
          messageCount: Math.max(0, Math.floor(nextMessageCount)),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  } catch (error) {
    if (isFirestoreQuotaError(error)) {
      activateFirestoreQuotaMute();
      throw error;
    }
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteMessageInCloud(
  uid: string,
  conversationId: string,
  messageId: string,
  nextMessageCount?: number
): Promise<void> {
  return deleteMessagesInCloud(uid, conversationId, [messageId], nextMessageCount);
}

export async function deleteConversationInCloud(
  uid: string,
  conversationId: string
): Promise<void> {
  if (isSyncBlockedByCircuitBreaker()) return;
  if (getSyncProvider() === 'supabase') {
    return deleteConversationInCloudSupabase(uid, conversationId);
  }
  const firestore = requireDb();
  const safeConvId = toSafeFirestoreId(conversationId, 'chat');
  const msgsPath = `users/${uid}/conversations/${safeConvId}/messages`;
  try {
    while (true) {
      const q = query(
        collection(firestore, 'users', uid, 'conversations', safeConvId, 'messages'),
        where('ownerId', '==', uid),
        where('conversationId', '==', safeConvId),
        limit(400)
      );
      const snap = await getDocs(q);
      if (snap.empty) break;
      const batch = writeBatch(firestore);
      for (const d of snap.docs) {
        batch.delete(d.ref);
      }
      await batch.commit();
      if (snap.docs.length < 400) break;
    }

    const batch = writeBatch(firestore);
    batch.delete(doc(firestore, 'users', uid, 'conversations', safeConvId));
    await batch.commit();
    clearConversationSyncWatermark(uid, safeConvId, 'firebase');
  } catch (error) {
    if (isFirestoreQuotaError(error)) {
      activateFirestoreQuotaMute();
      throw error;
    }
    handleFirestoreError(error, OperationType.DELETE, msgsPath);
  }
}

export async function saveConversationMemoryToCloud(
  uid: string,
  conversationId: string,
  memory: ConversationMemory
): Promise<void> {
  if (isSyncBlockedByCircuitBreaker()) return;
  if (getSyncProvider() === 'supabase') {
    return saveConversationMemoryToCloudSupabase(uid, conversationId, memory);
  }
  const firestore = requireDb();
  const safeConvId = toSafeFirestoreId(conversationId, 'chat');
  const path = `users/${uid}/conversations/${safeConvId}`;
  const cleanMemoryRaw = sanitizeMemory(memory);
  if (!cleanMemoryRaw) return;
  const e2eeOn = isE2EEActive();
  if (
    isE2EELockedPlaceholder(cleanMemoryRaw.styleAndFacts) ||
    cleanMemoryRaw.summaryBlocks.some((b) => isE2EELockedPlaceholder(b.text)) ||
    (!e2eeOn &&
      (hasEncryptedOrLockedPrefix(cleanMemoryRaw.styleAndFacts) ||
        cleanMemoryRaw.summaryBlocks.some((b) => hasEncryptedOrLockedPrefix(b.text))))
  ) {
    return;
  }
  const cleanMemory = await encryptMemoryFieldsIfActive(cleanMemoryRaw);
  try {
    await updateDoc(doc(firestore, 'users', uid, 'conversations', safeConvId), {
      memory: cleanMemory,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    if (isFirestoreQuotaError(error)) {
      activateFirestoreQuotaMute();
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveConversationSettingsToCloud(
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
  if (isSyncBlockedByCircuitBreaker()) return;
  if (getSyncProvider() === 'supabase') {
    return saveConversationSettingsToCloudSupabase(uid, conversationId, convSettings);
  }
  const firestore = requireDb();
  const safeConvId = toSafeFirestoreId(conversationId, 'chat');
  const path = `users/${uid}/conversations/${safeConvId}`;
  const normalizedProfileId = (convSettings.profileId || 'gemini-cloud').trim().slice(0, 64) || 'gemini-cloud';
  const normalizedModelOverride =
    normalizedProfileId === 'none'
      ? 'none'
      : convSettings.modelOverride?.trim().slice(0, 128);
  const payload: Record<string, unknown> = {
    profileId: normalizedProfileId,
    updatedAt: serverTimestamp(),
  };
  if (normalizedModelOverride) {
    payload.modelOverride = normalizedModelOverride;
  }
  if (
    typeof convSettings.temperatureOverride === 'number' &&
    Number.isFinite(convSettings.temperatureOverride)
  ) {
    payload.temperatureOverride = Math.max(0, Math.min(2, convSettings.temperatureOverride));
  }
  if (
    typeof convSettings.numCtxOverride === 'number' &&
    Number.isFinite(convSettings.numCtxOverride)
  ) {
    payload.numCtxOverride = Math.max(0, Math.min(2097152, Math.floor(convSettings.numCtxOverride)));
  }
  if (isValidThinkingMode(convSettings.thinkingMode)) {
    payload.thinkingMode = convSettings.thinkingMode;
  }
  try {
    await updateDoc(doc(firestore, 'users', uid, 'conversations', safeConvId), payload);
  } catch (error) {
    if (isFirestoreQuotaError(error)) {
      activateFirestoreQuotaMute();
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

async function uploadCompleteConversationToFirebase(
  uid: string,
  conv: Conversation,
  messagesOverride?: ChatMessage[]
): Promise<void> {
  const firestore = requireDb();
  const safeConvId = toSafeFirestoreId(conv.id, 'chat');
  const sourceMessages = messagesOverride ?? conv.messages ?? [];
  const e2eeOn = isE2EEActive();

  // Überschreib-Schutz: Wenn E2EE auf diesem Gerät aus ist, aber der Chat verschlüsselte
  // oder gesperrte Inhalte ('e2ee:v1:' oder '🔒') enthält, niemals in der Cloud überschreiben!
  if (
    !e2eeOn &&
    (hasEncryptedOrLockedPrefix(conv.title) ||
      hasEncryptedOrLockedPrefix(conv.lastMessagePreview) ||
      sourceMessages.some((m) => messageHasEncryptedOrLockedContent(m)))
  ) {
    return;
  }

  const validMessages = sourceMessages.filter((m) => {
    if (!e2eeOn && messageHasEncryptedOrLockedContent(m)) {
      return false;
    }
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

  const rawConvTitle = (conv.title || 'Neuer Chat').trim();
  const titleIsLocked = isE2EELockedPlaceholder(rawConvTitle);
  let storedTitle: string | undefined;
  if (!titleIsLocked && !(!e2eeOn && hasEncryptedOrLockedPrefix(rawConvTitle))) {
    storedTitle = rawConvTitle.startsWith(E2EE_PREFIX)
      ? rawConvTitle
      : await encryptText(
          truncateUtf8(rawConvTitle, e2eeOn ? FIREBASE_E2EE_MAX_TITLE_BYTES : MAX_TITLE_LEN) ||
            'Neuer Chat'
        );
  } else if (isE2EEEncryptedValue(conv._rawEncryptedTitle)) {
    storedTitle = conv._rawEncryptedTitle;
  }
  if (storedTitle === undefined && validMessages.length === 0) {
    return;
  }
  const safeProfileId = truncateUtf8(conv.profileId || 'gemini-cloud', 64) || 'gemini-cloud';
  const safeCategory = sanitizeCategory(conv.category);
  const cleanMemoryRaw = sanitizeMemory(conv.memory);
  const hasLockedMemory = Boolean(
    cleanMemoryRaw &&
      (isE2EELockedPlaceholder(cleanMemoryRaw.styleAndFacts) ||
        cleanMemoryRaw.summaryBlocks.some((b) => isE2EELockedPlaceholder(b.text)) ||
        (!e2eeOn &&
          (hasEncryptedOrLockedPrefix(cleanMemoryRaw.styleAndFacts) ||
            cleanMemoryRaw.summaryBlocks.some((b) => hasEncryptedOrLockedPrefix(b.text)))))
  );
  let cleanMemory: unknown;
  if (cleanMemoryRaw && !hasLockedMemory) {
    cleanMemory = await encryptMemoryFieldsIfActive(cleanMemoryRaw);
  } else if (
    conv._rawEncryptedMemory !== undefined &&
    typeof conv._rawEncryptedMemory === 'object' &&
    !('__e2ee' in (conv._rawEncryptedMemory as Record<string, unknown>))
  ) {
    cleanMemory = conv._rawEncryptedMemory;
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
  let storedPreview = '';
  if (
    preview &&
    !isE2EELockedPlaceholder(preview) &&
    !(!e2eeOn && hasEncryptedOrLockedPrefix(preview))
  ) {
    storedPreview = await encryptTruncatedField(
      preview,
      e2eeOn ? FIREBASE_E2EE_MAX_PREVIEW_BYTES : 220
    );
  } else if (isE2EEEncryptedValue(conv._rawEncryptedPreview)) {
    storedPreview = conv._rawEncryptedPreview;
  }

  const hasImages =
    Boolean(conv.hasImages) ||
    validMessages.some((m) =>
      Boolean((m?.attachments ?? []).some((a) => Boolean(a?.mimeType?.startsWith('image/'))))
    );
  const hasDocuments =
    Boolean(conv.hasDocuments) ||
    validMessages.some((m) =>
      Boolean((m?.attachments ?? []).some((a) => Boolean(a && !a?.mimeType?.startsWith('image/'))))
    );

  const convRef = doc(firestore, 'users', uid, 'conversations', safeConvId);
  const convPayload: Record<string, unknown> = {
    ownerId: uid,
    profileId: safeProfileId,
    messageCount: Math.max(validMessages.length, conv.messageCount ?? 0),
    updatedAt: conv.updatedAt && conv.updatedAt > 0 ? Timestamp.fromMillis(conv.updatedAt) : serverTimestamp(),
    category: safeCategory,
    pinned: Boolean(conv.pinned),
    archived: Boolean(conv.archived),
    archivedAt: conv.archived && conv.archivedAt ? conv.archivedAt : 0,
  };
  if (storedTitle !== undefined) {
    convPayload.title = storedTitle;
  }
  if (conv.modelOverride) {
    convPayload.modelOverride = truncateUtf8(conv.modelOverride, 128);
  }
  if (typeof conv.workbenchLinked === 'boolean') convPayload.workbenchLinked = conv.workbenchLinked;
  if (conv.workbenchId) convPayload.workbenchId = truncateUtf8(conv.workbenchId, 128);
  if (typeof conv.workbenchBlockCount === 'number') convPayload.workbenchBlockCount = conv.workbenchBlockCount;
  if (conv.workbenchSettings) convPayload.workbenchSettings = conv.workbenchSettings;
  if (typeof conv.temperatureOverride === 'number' && Number.isFinite(conv.temperatureOverride)) {
    convPayload.temperatureOverride = Math.max(0, Math.min(2, conv.temperatureOverride));
  }
  if (typeof conv.numCtxOverride === 'number' && Number.isFinite(conv.numCtxOverride)) {
    convPayload.numCtxOverride = Math.max(0, Math.min(2097152, Math.floor(conv.numCtxOverride)));
  }
  if (isValidThinkingMode(conv.thinkingMode)) {
    convPayload.thinkingMode = conv.thinkingMode;
  }
  if (cleanMemory) {
    convPayload.memory = cleanMemory;
  }
  if (storedPreview) {
    convPayload.lastMessagePreview = storedPreview;
  }
  if (hasImages) convPayload.hasImages = true;
  if (hasDocuments) convPayload.hasDocuments = true;

  const preparedRows: Array<{ safeMsgId: string; payload: Record<string, unknown> }> = [];
  for (let i = 0; i < validMessages.length; i++) {
    const message = validMessages[i];
    const safeMsgId = toSafeFirestoreId(message.id, 'msg');
    const preparedAttachmentsRaw = await prepareAttachmentsForSync(
      message.attachments,
      e2eeOn ? FIREBASE_E2EE_MAX_IMAGE_BASE64_LEN : MAX_IMAGE_BASE64_LEN
    );
    const preparedAttachments = preparedAttachmentsRaw
      ? await encryptAttachmentFieldsIfActive(preparedAttachmentsRaw, {
          maxNameBytes: 145,
          maxTextBytes: 21_000,
        })
      : undefined;
    const cleanMetrics = sanitizeMetrics(message.metrics);
    const cleanRecalledRange = sanitizeRecalledRange(message.recalledRange);
    const encryptedContent =
      isE2EELockedPlaceholder(message.content) && isE2EEEncryptedValue(message._rawEncryptedContent)
        ? message._rawEncryptedContent
        : await encryptTruncatedField(
            message.content || '',
            e2eeOn ? FIREBASE_E2EE_MAX_CONTENT_BYTES : MAX_MESSAGE_CONTENT_LEN
          );

    const msgPayload: Record<string, unknown> = {
      ownerId: uid,
      conversationId: safeConvId,
      role: message.role,
      content: encryptedContent,
      type: message.type === 'system_notice' ? 'system_notice' : 'chat',
      sortOrder: message.createdAt || Date.now() + i,
      createdAt:
        message.createdAt && message.createdAt > 0
          ? Timestamp.fromMillis(message.createdAt)
          : serverTimestamp(),
    };
    if (
      message.type !== 'system_notice' &&
      typeof message.msgIndex === 'number' &&
      Number.isFinite(message.msgIndex) &&
      message.msgIndex >= 1
    ) {
      msgPayload.msgIndex = Math.floor(message.msgIndex);
    }
    if (message.senderName) {
      const cleanName = truncateUtf8(message.senderName.trim(), 96);
      if (cleanName) msgPayload.senderName = cleanName;
    }
    if (message.senderAvatar && measureUtf8Bytes(message.senderAvatar) <= 44000) {
      msgPayload.senderAvatar = message.senderAvatar;
    }
    if (message.modelName) {
      const cleanModelName = truncateUtf8(message.modelName.trim(), 128);
      if (cleanModelName) msgPayload.modelName = cleanModelName;
    }
    if (message.modelLabel) {
      msgPayload.modelLabel = truncateUtf8(message.modelLabel, 128);
    }
    if (message.modelProvider) {
      const cleanProvider = truncateUtf8(message.modelProvider.trim(), 64);
      if (cleanProvider) msgPayload.modelProvider = cleanProvider;
    }
    if (typeof message.isError === 'boolean') {
      msgPayload.isError = message.isError;
    }
    if (cleanMetrics) {
      msgPayload.metrics = cleanMetrics;
    }
    if (cleanRecalledRange) {
      msgPayload.recalledRange = cleanRecalledRange;
    }
    if (preparedAttachments && preparedAttachments.length > 0) {
      msgPayload.attachments = preparedAttachments;
    } else if (Array.isArray(message._rawEncryptedAttachments)) {
      msgPayload.attachments = message._rawEncryptedAttachments;
    }
    preparedRows.push({ safeMsgId, payload: msgPayload });
  }

  const firstBatch = writeBatch(firestore);
  firstBatch.set(convRef, convPayload, { merge: true });
  const initialSlice = preparedRows.slice(0, 350);
  for (const row of initialSlice) {
    firstBatch.set(
      doc(firestore, 'users', uid, 'conversations', safeConvId, 'messages', row.safeMsgId),
      row.payload,
      { merge: true }
    );
  }
  await firstBatch.commit();
  markKnownCloudConv(uid, safeConvId);
  for (const row of initialSlice) {
    markKnownCloudMsg(uid, safeConvId, row.safeMsgId);
  }

  for (let i = 350; i < preparedRows.length; i += 350) {
    const slice = preparedRows.slice(i, i + 350);
    const batch = writeBatch(firestore);
    for (const row of slice) {
      batch.set(
        doc(firestore, 'users', uid, 'conversations', safeConvId, 'messages', row.safeMsgId),
        row.payload,
        { merge: true }
      );
    }
    await batch.commit();
    for (const row of slice) {
      markKnownCloudMsg(uid, safeConvId, row.safeMsgId);
    }
  }
}

export async function transferAllConversationsToCloud(
  uid: string,
  conversationsToTransfer: Conversation[],
  options?: {
    skipExistingIds?: Set<string>;
    hydrateMessages?: (conv: Conversation) => Promise<ChatMessage[]>;
    onProgress?: (current: number, total: number, title: string) => void;
  }
): Promise<{ transferredCount: number; totalMessages: number }> {
  if (isSyncBlockedByCircuitBreaker()) {
    return { transferredCount: 0, totalMessages: 0 };
  }
  const provider = getSyncProvider();
  if (provider === 'none' || provider === 'p2p') {
    return { transferredCount: 0, totalMessages: 0 };
  }

  const targets = conversationsToTransfer.filter((conv) => {
    const safeConvId = toSafeFirestoreId(conv.id, 'chat');
    if (options?.skipExistingIds?.has(safeConvId)) return false;
    return (
      (conv?.messages ?? []).length > 0 ||
      (conv?.messageCount ?? 0) > 0 ||
      Boolean(conv?.memory?.summaryBlocks?.length) ||
      Boolean(conv?.memory?.styleAndFacts?.trim())
    );
  });

  let transferredCount = 0;
  let totalMessages = 0;

  for (let i = 0; i < targets.length; i++) {
    if (isSyncBlockedByCircuitBreaker()) break;
    const conv = targets[i];
    options?.onProgress?.(i + 1, targets.length, conv.title || 'Neuer Chat');

    const messagesToUpload = options?.hydrateMessages
      ? await options.hydrateMessages(conv)
      : conv.messages;

    if (provider === 'supabase') {
      await uploadCompleteConversationToSupabase(uid, conv, messagesToUpload);
    } else {
      await uploadCompleteConversationToFirebase(uid, conv, messagesToUpload);
    }
    transferredCount += 1;
    totalMessages += messagesToUpload.length;
  }

  return { transferredCount, totalMessages };
}

export async function uploadLocalConversationsToCloud(
  uid: string,
  localConversations: Conversation[],
  existingCloudIds: Set<string>,
  hydrateMessages?: (conv: Conversation) => Promise<ChatMessage[]>
): Promise<void> {
  await transferAllConversationsToCloud(uid, localConversations, {
    skipExistingIds: existingCloudIds,
    hydrateMessages,
  });
}


// ============================================================================
// Dedizierter Cloud-Sync für das Notiz- & To-Do-Board (Supabase & Firebase)
// ============================================================================
const CLOUD_BOARD_DOC_ID = 'matrixel_notes_todo_board_v2';

export async function saveNotesTodoBoardToCloud(
  uid: string,
  rawJsonPayload: string,
  updatedAt: number
): Promise<void> {
  if (!isCloudSyncEnabled()) return;
  if (isSyncBlockedByCircuitBreaker()) return;
  const provider = getSyncProvider();
  if (provider === 'none' || provider === 'p2p') return;
  if (provider === 'supabase') {
    return saveNotesTodoBoardToSupabase(uid, rawJsonPayload, updatedAt);
  }
  const firestore = requireDb();
  if (!rawJsonPayload || isE2EELockedPlaceholder(rawJsonPayload)) return;
  const e2eeOn = isE2EEActive();
  if (!e2eeOn && hasEncryptedOrLockedPrefix(rawJsonPayload)) return;

  const encryptedPayload = await encryptTextIfActive(rawJsonPayload);
  const nowMs = updatedAt || Date.now();
  const path = `users/${uid}/conversations/${CLOUD_BOARD_DOC_ID}`;
  try {
    await setDoc(
      doc(firestore, 'users', uid, 'conversations', CLOUD_BOARD_DOC_ID),
      {
        ownerId: uid,
        internalBoardVault: true,
        boardVersion: 2,
        title: 'Matrixel Notes & To-Do Board',
        boardPayload: encryptedPayload,
        boardUpdatedAt: nowMs,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (error) {
    if (isFirestoreQuotaError(error)) {
      activateFirestoreQuotaMute();
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchNotesTodoBoardFromCloud(
  uid: string
): Promise<{ payload: string | null; locked: boolean; updatedAt: number }> {
  if (!isCloudSyncEnabled()) return { payload: null, locked: false, updatedAt: 0 };
  const provider = getSyncProvider();
  if (provider === 'none' || provider === 'p2p') {
    return { payload: null, locked: false, updatedAt: 0 };
  }
  if (provider === 'supabase') {
    return fetchNotesTodoBoardFromSupabase(uid);
  }
  if (!db) return { payload: null, locked: false, updatedAt: 0 };
  if (isFirestoreQuotaMuted()) {
    throw createQuotaPausedError();
  }
  const path = `users/${uid}/conversations/${CLOUD_BOARD_DOC_ID}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'conversations', CLOUD_BOARD_DOC_ID));
    if (!snap.exists()) {
      return { payload: null, locked: false, updatedAt: 0 };
    }
    const dataObj = snap.data() as Record<string, unknown>;
    const rawPayload = dataObj?.boardPayload;
    if (typeof rawPayload !== 'string' || !rawPayload) {
      return { payload: null, locked: false, updatedAt: 0 };
    }
    const dec = await decryptTextWithStatusAsync(rawPayload);
    const ts = typeof dataObj.boardUpdatedAt === 'number' ? dataObj.boardUpdatedAt : Date.now();
    if (dec.locked || isE2EELockedPlaceholder(dec.text)) {
      return { payload: null, locked: true, updatedAt: ts };
    }
    return { payload: dec.text || null, locked: false, updatedAt: ts };
  } catch (error) {
    if (isFirestoreQuotaError(error)) {
      activateFirestoreQuotaMute();
      throw error;
    }
    handleFirestoreError(error, OperationType.GET, path);
    return { payload: null, locked: false, updatedAt: 0 };
  }
}
