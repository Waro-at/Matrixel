import { isFirebaseConfigured } from '../firebase';
import { isSupabaseConfigured } from '../supabase';
import type {
  Attachment,
  ChatMessage,
  ConversationMemory,
  MemorySummaryBlock,
  MessageMetrics,
  RecalledRangeMetadata,
  SyncProvider,
  ThinkingMode,
} from '../types/chat';

export const MAX_ATTACHMENTS = 12;
export const MAX_IMAGE_BASE64_LEN = 240_000;
export const MAX_TEXT_ATTACHMENT_LEN = 28_000;
export const MAX_MESSAGE_CONTENT_LEN = 195_000;
export const MAX_TITLE_LEN = 150;
export const MAX_PREVIEW_LEN = 220;

export const INITIAL_MESSAGE_PAGE_SIZE = 30;
export const FIRESTORE_QUOTA_MUTE_MS = 15 * 60 * 1000;

export const SYNC_PROVIDER_STORAGE_KEY = 'matrixel_sync_provider';
export const CLOUD_SYNC_ENABLED_STORAGE_KEY = 'matrixel_cloud_sync_enabled';
export const QUOTA_GUARD_ENABLED_STORAGE_KEY = 'matrixel_quota_guard_enabled';
export const LOAD_LIMIT_30_STORAGE_KEY = 'matrixel_sync_limit_enabled';
export const LEGACY_LOAD_LIMIT_30_STORAGE_KEY = 'matrixel_load_limit_30_enabled';
const SYNC_META_STORAGE_KEY = 'matrixel.cloudSyncMeta.v1';

export interface CloudConversationMeta {
  id: string;
  title: string;
  updatedAt: number;
  profileId: string;
  modelOverride?: string;
  temperatureOverride?: number;
  numCtxOverride?: number;
  thinkingMode?: ThinkingMode;
  workbenchLinked?: boolean;
  workbenchId?: string;
  workbenchBlockCount?: number;
  workbenchSettings?: import('../types/chat').ConversationWorkbenchSettings;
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

export interface ConversationMessagesDelta {
  mode: 'initial_window' | 'delta_append';
  upserted: ChatMessage[];
  removedIds: string[];
  hasMoreOlder?: boolean;
}

export interface PreciseTimestampCursor {
  seconds: number;
  nanoseconds: number;
}

export interface ConversationSyncWatermark {
  lastServerCreatedAt?: PreciseTimestampCursor;
  oldestLoadedCreatedAt?: PreciseTimestampCursor;
  supabaseLastTsMs?: number;
  supabaseOldestTsMs?: number;
  hasMoreOlder?: boolean;
}

const syncConfigListeners = new Set<() => void>();

export function notifySyncConfigChanged(): void {
  for (const listener of syncConfigListeners) {
    try {
      listener();
    } catch {
      // Ignore listener errors
    }
  }
}

export function subscribeSyncConfigChange(listener: () => void): () => void {
  syncConfigListeners.add(listener);
  return () => {
    syncConfigListeners.delete(listener);
  };
}

export function getSyncProvider(): SyncProvider {
  if (typeof window !== 'undefined') {
    try {
      const stored = window.localStorage.getItem(SYNC_PROVIDER_STORAGE_KEY);
      if (stored === 'p2p') {
        return 'none';
      }
      if (stored === 'firebase' || stored === 'supabase' || stored === 'none') {
        return stored;
      }
    } catch {
      // Ignore storage errors
    }
  }
  if (isFirebaseConfigured) return 'firebase';
  if (isSupabaseConfigured()) return 'supabase';
  return 'none';
}

export function setSyncProvider(provider: SyncProvider): void {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(SYNC_PROVIDER_STORAGE_KEY, provider);
    } catch {
      // Ignore storage errors
    }
  }
  notifySyncConfigChanged();
}

export function isCloudSyncEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return window.localStorage.getItem(CLOUD_SYNC_ENABLED_STORAGE_KEY) !== 'false';
  } catch {
    return true;
  }
}

export function setCloudSyncEnabled(enabled: boolean): void {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(CLOUD_SYNC_ENABLED_STORAGE_KEY, enabled ? 'true' : 'false');
    } catch {
      // Ignore storage errors
    }
  }
  notifySyncConfigChanged();
}

export function isLoadLimit30Enabled(): boolean {
  // Vault v2 isoliert schlafende Chats bereits auf Dateiebene – der alte 30-Nachrichten-Clipper
  // ist dauerhaft deaktiviert, damit aktive Chats & Gedächtnis-Blöcke immer vollständig bleiben.
  return false;
}

export function setLoadLimit30Enabled(_enabled: boolean): void {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(LOAD_LIMIT_30_STORAGE_KEY);
      window.localStorage.removeItem(LEGACY_LOAD_LIMIT_30_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }
}

export function toSafeFirestoreId(raw: string, prefix = 'id'): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  if (cleaned.length > 0) return cleaned;
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

const utf8Encoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;

export function truncateUtf8(value: string, maxBytes: number): string {
  if (!value || maxBytes <= 0) return '';
  if (!utf8Encoder || value.length * 4 <= maxBytes) return value.slice(0, maxBytes);
  if (utf8Encoder.encode(value).length <= maxBytes) return value;
  let out = '';
  let bytes = 0;
  for (const ch of value) {
    const chBytes = utf8Encoder.encode(ch).length;
    if (bytes + chBytes > maxBytes) break;
    out += ch;
    bytes += chBytes;
  }
  return out;
}

export function sanitizeCategory(raw?: string): string {
  return truncateUtf8((raw || '').trim(), 48);
}

export function isValidThinkingMode(val: unknown): val is ThinkingMode {
  return val === 'auto' || val === 'off_min' || val === 'medium' || val === 'high';
}

export function sanitizeMetrics(metrics?: MessageMetrics): MessageMetrics | undefined {
  if (!metrics) return undefined;
  const clean: MessageMetrics = {};
  if (typeof metrics.inputTokens === 'number' && Number.isFinite(metrics.inputTokens)) {
    clean.inputTokens = metrics.inputTokens;
  }
  if (typeof metrics.outputTokens === 'number' && Number.isFinite(metrics.outputTokens)) {
    clean.outputTokens = metrics.outputTokens;
  }
  if (typeof metrics.thinkingTokens === 'number' && Number.isFinite(metrics.thinkingTokens)) {
    clean.thinkingTokens = metrics.thinkingTokens;
  }
  if (typeof metrics.tokensPerSec === 'number' && Number.isFinite(metrics.tokensPerSec)) {
    clean.tokensPerSec = metrics.tokensPerSec;
  }
  if (typeof metrics.totalTokens === 'number' && Number.isFinite(metrics.totalTokens)) {
    clean.totalTokens = metrics.totalTokens;
  }
  if (typeof metrics.durationMs === 'number' && Number.isFinite(metrics.durationMs)) {
    clean.durationMs = metrics.durationMs;
  }
  if (typeof metrics.ttftMs === 'number' && Number.isFinite(metrics.ttftMs)) {
    clean.ttftMs = metrics.ttftMs;
  }
  if (
    metrics.thinkingMode === 'auto' ||
    metrics.thinkingMode === 'off_min' ||
    metrics.thinkingMode === 'medium' ||
    metrics.thinkingMode === 'high'
  ) {
    clean.thinkingMode = metrics.thinkingMode;
  }
  if (
    metrics.resolvedThinking === 'off_min' ||
    metrics.resolvedThinking === 'medium' ||
    metrics.resolvedThinking === 'high'
  ) {
    clean.resolvedThinking = metrics.resolvedThinking;
  }
  if (
    metrics.thinkingRoutedBy === 'auto' ||
    metrics.thinkingRoutedBy === 'manual' ||
    metrics.thinkingRoutedBy === 'escalated'
  ) {
    clean.thinkingRoutedBy = metrics.thinkingRoutedBy;
  }
  if (
    typeof metrics.memoryBlocksUsed === 'number' &&
    Number.isFinite(metrics.memoryBlocksUsed) &&
    metrics.memoryBlocksUsed >= 0
  ) {
    clean.memoryBlocksUsed = Math.floor(metrics.memoryBlocksUsed);
  }
  if (typeof metrics.webSearchEnabled === 'boolean') {
    clean.webSearchEnabled = metrics.webSearchEnabled;
  }
  if (typeof metrics.groundingUsed === 'boolean') {
    clean.groundingUsed = metrics.groundingUsed;
  }
  return Object.keys(clean).length > 0 ? clean : undefined;
}

export function sanitizeRecalledRange(
  range?: RecalledRangeMetadata
): RecalledRangeMetadata | undefined {
  if (!range || typeof range !== 'object') return undefined;
  const count =
    typeof range.count === 'number' && Number.isFinite(range.count)
      ? Math.max(1, Math.min(200, Math.floor(range.count)))
      : 0;
  const fromMsgIndex =
    typeof range.fromMsgIndex === 'number' && Number.isFinite(range.fromMsgIndex)
      ? Math.max(1, Math.floor(range.fromMsgIndex))
      : 0;
  const toMsgIndex =
    typeof range.toMsgIndex === 'number' && Number.isFinite(range.toMsgIndex)
      ? Math.max(fromMsgIndex, Math.floor(range.toMsgIndex))
      : fromMsgIndex;
  if (count < 1 || fromMsgIndex < 1) return undefined;
  const clean: RecalledRangeMetadata = {
    count,
    fromMsgIndex,
    toMsgIndex,
  };
  if (typeof range.reason === 'string' && range.reason.trim()) {
    const safeReason = truncateUtf8(range.reason.trim(), 190);
    if (safeReason) clean.reason = safeReason;
  }
  return clean;
}

export function parseRecalledRange(raw: unknown): RecalledRangeMetadata | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  if (
    typeof r.count !== 'number' ||
    typeof r.fromMsgIndex !== 'number' ||
    typeof r.toMsgIndex !== 'number'
  ) {
    return undefined;
  }
  return sanitizeRecalledRange({
    count: r.count,
    fromMsgIndex: r.fromMsgIndex,
    toMsgIndex: r.toMsgIndex,
    reason: typeof r.reason === 'string' ? r.reason : undefined,
  });
}

export function sanitizeMemory(memory?: ConversationMemory): ConversationMemory | undefined {
  if (!memory) return undefined;
  const windowSize = Math.max(4, Math.min(200, Math.floor(memory.windowSize || 20)));
  const chunkSize = Math.max(4, Math.min(100, Math.floor(memory.chunkSize || 10)));
  const blocks: MemorySummaryBlock[] = Array.isArray(memory.summaryBlocks)
    ? memory.summaryBlocks
        .slice(0, 200)
        .filter((b) => b && typeof b.fromMsgIndex === 'number' && typeof b.toMsgIndex === 'number')
        .map((b, idx) => {
          const from = Math.max(1, Math.floor(b.fromMsgIndex));
          const to = Math.max(from, Math.floor(b.toMsgIndex));
          return {
            id: toSafeFirestoreId(b.id || `blk-${idx + 1}`, 'blk'),
            fromMsgIndex: from,
            toMsgIndex: to,
            text: truncateUtf8(String(b.text || ''), 7900),
            updatedAt:
              typeof b.updatedAt === 'number' && b.updatedAt >= 0 ? b.updatedAt : Date.now(),
          };
        })
    : [];
  const clean: ConversationMemory = {
    enabled: Boolean(memory.enabled),
    windowSize,
    chunkSize,
    styleAndFacts: truncateUtf8(String(memory.styleAndFacts || ''), 3900),
    summaryBlocks: blocks,
    lastCompressedMsgIndex: Math.max(0, Math.floor(memory.lastCompressedMsgIndex || 0)),
  };
  if (typeof memory.updatedAt === 'number' && memory.updatedAt >= 0) {
    clean.updatedAt = memory.updatedAt;
  }
  return clean;
}

export function parseMemory(raw: unknown): ConversationMemory | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const m = raw as Record<string, unknown>;
  if (typeof m.enabled !== 'boolean') return undefined;
  const rawBlocks = Array.isArray(m.summaryBlocks) ? m.summaryBlocks : [];
  const summaryBlocks: MemorySummaryBlock[] = rawBlocks
    .filter((b): b is Record<string, unknown> => Boolean(b && typeof b === 'object'))
    .map((b, idx) => ({
      id: typeof b.id === 'string' ? b.id : `blk-${idx + 1}`,
      fromMsgIndex: typeof b.fromMsgIndex === 'number' ? b.fromMsgIndex : 1,
      toMsgIndex: typeof b.toMsgIndex === 'number' ? b.toMsgIndex : 1,
      text: typeof b.text === 'string' ? b.text : '',
      updatedAt: typeof b.updatedAt === 'number' ? b.updatedAt : Date.now(),
    }));
  return {
    enabled: m.enabled,
    windowSize: typeof m.windowSize === 'number' ? m.windowSize : 20,
    chunkSize: typeof m.chunkSize === 'number' ? m.chunkSize : 10,
    styleAndFacts: typeof m.styleAndFacts === 'string' ? m.styleAndFacts : '',
    summaryBlocks,
    lastCompressedMsgIndex:
      typeof m.lastCompressedMsgIndex === 'number' ? m.lastCompressedMsgIndex : 0,
    updatedAt: typeof m.updatedAt === 'number' ? m.updatedAt : undefined,
  };
}

export function createDefaultMemoryState(): ConversationMemory {
  return {
    enabled: false,
    windowSize: 20,
    chunkSize: 10,
    styleAndFacts: '',
    summaryBlocks: [],
    lastCompressedMsgIndex: 0,
  };
}

async function compressImageBase64ForSync(
  dataBase64: string,
  mimeType: string,
  maxBase64Len = MAX_IMAGE_BASE64_LEN
): Promise<{ dataBase64: string; mimeType: string }> {
  if (!dataBase64 || dataBase64.length <= maxBase64Len) {
    return { dataBase64, mimeType };
  }
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return { dataBase64: '', mimeType };
  }

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Bildkomprimierung fehlgeschlagen'));
      el.src = `data:${mimeType};base64,${dataBase64}`;
    });

    const attempts: Array<{ maxDim: number; quality: number }> = [
      { maxDim: 1024, quality: 0.78 },
      { maxDim: 768, quality: 0.65 },
      { maxDim: 512, quality: 0.55 },
      { maxDim: 384, quality: 0.5 },
      { maxDim: 256, quality: 0.42 },
    ];

    for (const attempt of attempts) {
      const scale = Math.min(1, attempt.maxDim / Math.max(img.width, img.height, 1));
      const width = Math.max(1, Math.round(img.width * scale));
      const height = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) break;
      ctx.drawImage(img, 0, 0, width, height);
      const dataUrl = canvas.toDataURL('image/jpeg', attempt.quality);
      const base64 = dataUrl.split(',')[1] || '';
      if (base64.length > 0 && base64.length <= maxBase64Len) {
        return { dataBase64: base64, mimeType: 'image/jpeg' };
      }
    }
  } catch {
    // Fallback below if canvas fails
  }
  return { dataBase64: '', mimeType };
}

export interface SyncAttachmentPayload {
  id: string;
  name: string;
  mimeType: string;
  dataBase64?: string;
  textContent?: string;
  hasCloudFullImage?: boolean;
}

export async function prepareAttachmentsForSync(
  attachments?: Attachment[],
  maxImageBase64Len = MAX_IMAGE_BASE64_LEN
): Promise<SyncAttachmentPayload[] | undefined> {
  if (!attachments || attachments.length === 0) return undefined;

  const limited = attachments.slice(0, MAX_ATTACHMENTS);
  const prepared: SyncAttachmentPayload[] = [];

  for (const att of limited) {
    const item: SyncAttachmentPayload = {
      id: toSafeFirestoreId(att.id, 'att'),
      name: truncateUtf8(att.name || 'Anhang', 240) || 'Anhang',
      mimeType:
        truncateUtf8(att.mimeType || 'application/octet-stream', 120) ||
        'application/octet-stream',
    };

    let rawImgB64 = att.dataBase64;
    const mediaRef = (att as { mediaRef?: string }).mediaRef;
    if (att.mimeType.startsWith('image/') && !rawImgB64 && mediaRef && typeof window !== 'undefined') {
      try {
        const mr = await fetch(`/api/local-vault/v2/media/${encodeURIComponent(mediaRef)}`, {
          headers: { 'X-Requested-With': 'Matrixel' },
        });
        if (mr.ok) {
          const buf = new Uint8Array(await mr.arrayBuffer());
          let bin = '';
          for (let i = 0; i < buf.length; i += 8192) {
            bin += String.fromCharCode(...buf.subarray(i, i + 8192));
          }
          rawImgB64 = btoa(bin);
        }
      } catch {
        // ignore offline/standalone
      }
    }
    if (att.mimeType.startsWith('image/') && rawImgB64) {
      const compressed = await compressImageBase64ForSync(
        rawImgB64,
        att.mimeType,
        maxImageBase64Len
      );
      if (compressed.dataBase64) {
        item.mimeType = compressed.mimeType;
        item.dataBase64 = compressed.dataBase64;
      }
      item.hasCloudFullImage = true;
    }

    if (att.textContent) {
      item.textContent = truncateUtf8(att.textContent, MAX_TEXT_ATTACHMENT_LEN);
    }

    prepared.push(item);
  }

  return prepared;
}

export function makeLastMessagePreview(msg: ChatMessage): string {
  const clean = msg.content.replace(/<think>[\s\S]*?<\/think>/g, '').replace(/\s+/g, ' ').trim();
  if (clean) return truncateUtf8(clean, MAX_PREVIEW_LEN);
  if (msg.attachments && msg.attachments.length > 0) {
    return truncateUtf8(`[Anhang: ${msg.attachments[0].name}]`, MAX_PREVIEW_LEN);
  }
  return '';
}

export function measureUtf8Bytes(value: string): number {
  return utf8Encoder ? utf8Encoder.encode(value).length : value.length;
}

function comparePreciseCursors(
  a: PreciseTimestampCursor,
  b: PreciseTimestampCursor
): number {
  if (a.seconds !== b.seconds) return a.seconds - b.seconds;
  return a.nanoseconds - b.nanoseconds;
}

export function maxPreciseCursor(
  a: PreciseTimestampCursor | undefined,
  b: PreciseTimestampCursor | undefined
): PreciseTimestampCursor | undefined {
  if (!a) return b;
  if (!b) return a;
  return comparePreciseCursors(a, b) >= 0 ? a : b;
}

export function minPreciseCursor(
  a: PreciseTimestampCursor | undefined,
  b: PreciseTimestampCursor | undefined
): PreciseTimestampCursor | undefined {
  if (!a) return b;
  if (!b) return a;
  return comparePreciseCursors(a, b) <= 0 ? a : b;
}

function watermarkKey(uid: string, conversationId: string, provider?: SyncProvider): string {
  const activeProv = provider ?? getSyncProvider();
  const safeId = toSafeFirestoreId(conversationId, 'chat');
  // Keep firebase key backwards-compatible while isolating supabase keys cleanly
  if (activeProv === 'supabase') {
    return `supabase:${uid}:${safeId}`;
  }
  return `${uid}:${safeId}`;
}

function loadAllWatermarks(): Record<string, ConversationSyncWatermark> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(SYNC_META_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveAllWatermarks(map: Record<string, ConversationSyncWatermark>): void {
  if (typeof window === 'undefined') return;
  try {
    const entries = Object.entries(map);
    const trimmed =
      entries.length > 300 ? Object.fromEntries(entries.slice(-300)) : map;
    window.localStorage.setItem(SYNC_META_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore quota errors
  }
}

export function getConversationSyncWatermark(
  uid: string,
  conversationId: string,
  provider?: SyncProvider
): ConversationSyncWatermark | null {
  const map = loadAllWatermarks();
  return map[watermarkKey(uid, conversationId, provider)] ?? null;
}

export function updateConversationSyncWatermark(
  uid: string,
  conversationId: string,
  patch: Partial<ConversationSyncWatermark>,
  provider?: SyncProvider
): ConversationSyncWatermark {
  const key = watermarkKey(uid, conversationId, provider);
  const map = loadAllWatermarks();
  const prev = map[key] ?? {};
  const next: ConversationSyncWatermark = {
    ...prev,
    ...patch,
  };
  if (patch.lastServerCreatedAt) {
    next.lastServerCreatedAt = maxPreciseCursor(
      prev.lastServerCreatedAt,
      patch.lastServerCreatedAt
    );
  }
  if (patch.oldestLoadedCreatedAt) {
    next.oldestLoadedCreatedAt = minPreciseCursor(
      prev.oldestLoadedCreatedAt,
      patch.oldestLoadedCreatedAt
    );
  }
  if (typeof patch.supabaseLastTsMs === 'number') {
    next.supabaseLastTsMs =
      typeof prev.supabaseLastTsMs === 'number'
        ? Math.max(prev.supabaseLastTsMs, patch.supabaseLastTsMs)
        : patch.supabaseLastTsMs;
  }
  if (typeof patch.supabaseOldestTsMs === 'number') {
    next.supabaseOldestTsMs =
      typeof prev.supabaseOldestTsMs === 'number'
        ? Math.min(prev.supabaseOldestTsMs, patch.supabaseOldestTsMs)
        : patch.supabaseOldestTsMs;
  }
  map[key] = next;
  saveAllWatermarks(map);
  return next;
}

export function clearConversationSyncWatermark(
  uid: string,
  conversationId: string,
  provider?: SyncProvider
): void {
  const key = watermarkKey(uid, conversationId, provider);
  const map = loadAllWatermarks();
  if (key in map) {
    delete map[key];
    saveAllWatermarks(map);
  }
}
