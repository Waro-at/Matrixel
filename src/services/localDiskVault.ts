import type { Attachment, ChatMessage, Conversation } from '../types/chat';
import { defaultAndroidCoreVaultClient } from './MxAndroidCoreVaultClient';
function getLocalServerAuthHeaders(): Record<string, string> {
  const headers: Record<string, string> = { "X-Requested-With": "Matrixel" };
  try {
    const k = window.localStorage.getItem("matrixel.localAccessKey") || window.localStorage.getItem("lumina.localAccessKey");
    if (k && k.trim()) headers["X-Matrixel-Access-Key"] = k.trim();
  } catch {}
  return headers;
}

export interface LocalVaultState {
  savedAt: number;
  conversations: unknown[];
  activeConvId: string | null;
  globalMemory?: unknown;
  settings?: unknown;
}

const IDB_V2_NAME = 'matrixel_vault_v2';
const IDB_V2_VERSION = 1;
const LEGACY_IDB_NAME = 'matrixel_offline_vault_v1';
const LEGACY_IDB_STORE = 'vault_snapshots';
const LEGACY_IDB_KEY = 'offline_state';

let serverVaultV2Available: boolean | null = null;
const savedChatSignatures = new Map<string, string>();
const knownVaultChatIds = new Set<string>();
let lastMetaSignature = '';
const nativeMediaBlobUrlCache = new Map<string, string>();

function computeChatSig(c: Record<string, unknown>): string {
  const msgs = Array.isArray(c.messages) ? (c.messages as Array<Record<string, unknown>>) : [];
  const last = msgs[msgs.length - 1];
  const prev = msgs.length > 1 ? msgs[msgs.length - 2] : undefined;
  const mem = c.memory as {
    summaryBlocks?: unknown[];
    lastCompressedMsgIndex?: number;
    lastCompressedIndex?: number;
  } | undefined;
  return [
    msgs.length,
    c.updatedAt ?? 0,
    c.title ?? '',
    c.pinned ? 1 : 0,
    c.archived ? 1 : 0,
    c.category ?? '',
    c.chatUserName ?? '',
    c.chatUserAvatar ?? '',
    c.isTrashChat ? 1 : 0,
    last?.id ?? '',
    typeof last?.content === 'string' ? last.content.length : 0,
    prev?.id ?? '',
    typeof prev?.content === 'string' ? prev.content.length : 0,
    Boolean(last?.isError),
    Array.isArray(mem?.summaryBlocks) ? mem!.summaryBlocks.length : 0,
    mem?.lastCompressedMsgIndex ?? mem?.lastCompressedIndex ?? 0,
  ].join(':');
}

export function isChatPersistedInVault(conv: Conversation): boolean {
  if (!conv?.id) return true;
  if (conv._messagesLoaded === false) return true;
  const sig = computeChatSig(conv as unknown as Record<string, unknown>);
  return savedChatSignatures.get(conv.id) === sig;
}

function computeCatalogMetaSig(state: LocalVaultState): string {
  const cats = (state.conversations as Array<Record<string, unknown>>).map((c) =>
    [c.id, c.title, c.pinned ? 1 : 0, c.archived ? 1 : 0, c.category ?? '', c.workbenchProjectId ?? ''].join('|')
  );
  const gm = state.globalMemory as { updatedAt?: number } | undefined;
  return JSON.stringify({
    a: state.activeConvId,
    g: gm?.updatedAt ?? 0,
    s: state.settings,
    c: cats,
  });
}

export function countMessagesInVaultConversations(conversations: unknown): number {
  if (!Array.isArray(conversations)) return 0;
  let total = 0;
  for (const conv of conversations) {
    if (!conv || typeof conv !== 'object') continue;
    const c = conv as { messages?: unknown; messageCount?: unknown };
    const loadedLen = Array.isArray(c.messages) ? c.messages.length : 0;
    const metaCount = typeof c.messageCount === 'number' ? c.messageCount : 0;
    total += Math.max(loadedLen, metaCount);
  }
  return total;
}

// --- Relationale IndexedDB v2 für Android-Tablet / Browser-Fallback (4 getrennte Stores!) ---
function openIdbV2(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(IDB_V2_NAME, IDB_V2_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta');
      if (!db.objectStoreNames.contains('catalog')) db.createObjectStore('catalog', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('chats')) db.createObjectStore('chats', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('media')) db.createObjectStore('media', { keyPath: 'mediaId' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IDB v2 open failed'));
  });
}

async function sha256HexBrowser(bytes: Uint8Array): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', bytes as unknown as BufferSource);
    return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  let h = 2166136261;
  for (let i = 0; i < bytes.length; i++) {
    h ^= bytes[i];
    h = Math.imul(h, 16777619);
  }
  return `fnv_${(h >>> 0).toString(16)}_${bytes.length}`;
}

function base64ToBytes(rawB64: string): Uint8Array | null {
  try {
    const clean = rawB64.includes(',') ? rawB64.slice(rawB64.indexOf(',') + 1) : rawB64;
    const bin = atob(clean.trim());
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export async function storeMediaInIdbV2(dataBase64: string, mimeType: string, fileName?: string): Promise<{ mediaId: string; byteSize: number } | null> {
  const bytes = base64ToBytes(dataBase64);
  if (!bytes || bytes.length === 0) return null;
  const hash = await sha256HexBrowser(bytes);
  const mediaId = `m_${hash}`;
  const blob = new Blob([bytes as unknown as BlobPart], { type: mimeType || 'application/octet-stream' });
  if (!nativeMediaBlobUrlCache.has(mediaId)) {
    nativeMediaBlobUrlCache.set(mediaId, URL.createObjectURL(blob));
  }
  const db = await openIdbV2();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('media', 'readwrite');
    tx.objectStore('media').put({ mediaId, blob, mimeType, fileName: fileName || mediaId, byteSize: bytes.length, createdAt: Date.now() });
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { db.close(); reject(tx.error); };
  });
  return { mediaId, byteSize: bytes.length };
}

export async function getMediaBase64FromVault(mediaId: string): Promise<{ dataBase64: string; mimeType: string } | null> {
  if (!mediaId) return null;
  // 1) PC Server Vault v2
  if (serverVaultV2Available !== false) {
    try {
      const res = await fetch(`/api/local-vault/v2/media/${encodeURIComponent(mediaId)}?format=base64`, {
        method: 'GET',
        headers: { ...getLocalServerAuthHeaders() },
      });
      if (res.ok) {
        const data = (await res.json()) as { ok?: boolean; dataBase64?: string; mimeType?: string };
        if (data?.ok && data.dataBase64) {
          return { dataBase64: data.dataBase64, mimeType: data.mimeType || 'application/octet-stream' };
        }
      }
    } catch {}
  }
  // 2) Tablet / Browser IndexedDB v2
  try {
    const db = await openIdbV2();
    const rec = await new Promise<{ blob?: Blob; mimeType?: string } | undefined>((resolve) => {
      const tx = db.transaction('media', 'readonly');
      const r = tx.objectStore('media').get(mediaId);
      r.onsuccess = () => { db.close(); resolve(r.result); };
      r.onerror = () => { db.close(); resolve(undefined); };
    });
    if (rec?.blob) {
      const buf = new Uint8Array(await rec.blob.arrayBuffer());
      return { dataBase64: bytesToBase64(buf), mimeType: rec.mimeType || rec.blob.type || 'application/octet-stream' };
    }
  } catch {}
  return null;
}

export function getVaultMediaSyncUrl(mediaId?: string): string | undefined {
  if (!mediaId) return undefined;
  const cachedBlobUrl = nativeMediaBlobUrlCache.get(mediaId);
  if (cachedBlobUrl) return cachedBlobUrl;
  if (serverVaultV2Available !== false) {
    return `/api/local-vault/v2/media/${encodeURIComponent(mediaId)}`;
  }
  // Trigger async warmup from IndexedDB on Android/Tablet
  void warmIdbMediaBlobUrl(mediaId);
  return undefined;
}

async function warmIdbMediaBlobUrl(mediaId: string): Promise<string | undefined> {
  if (nativeMediaBlobUrlCache.has(mediaId)) return nativeMediaBlobUrlCache.get(mediaId);
  try {
    const db = await openIdbV2();
    const rec = await new Promise<{ blob?: Blob } | undefined>((resolve) => {
      const tx = db.transaction('media', 'readonly');
      const r = tx.objectStore('media').get(mediaId);
      r.onsuccess = () => { db.close(); resolve(r.result); };
      r.onerror = () => { db.close(); resolve(undefined); };
    });
    if (rec?.blob) {
      const url = URL.createObjectURL(rec.blob);
      nativeMediaBlobUrlCache.set(mediaId, url);
      window.dispatchEvent(new CustomEvent('matrixel:vault-media-ready', { detail: mediaId }));
      return url;
    }
  } catch {}
  return undefined;
}

/**
 * Hydriert NUR für den kurzen Moment eines KI-API-Aufrufs die 1-4 Anhänge im aktiven Gedächtnisfenster!
 * Verändert NIEMALS den React-State -> 0 Byte Dauer-Base64 im RAM!
 */
export async function hydrateMessagesMediaForLlm(messages: ChatMessage[]): Promise<ChatMessage[]> {
  let needsHydration = false;
  for (const m of messages) {
    if (m.attachments?.some((a) => a.mediaId && !a.dataBase64)) {
      needsHydration = true;
      break;
    }
  }
  if (!needsHydration) return messages;

  const out: ChatMessage[] = [];
  for (const m of messages) {
    if (!m.attachments || !m.attachments.some((a) => a.mediaId && !a.dataBase64)) {
      out.push(m);
      continue;
    }
    const nextAtts: Attachment[] = [];
    for (const a of m.attachments) {
      if (a.mediaId && !a.dataBase64) {
        const fetched = await getMediaBase64FromVault(a.mediaId);
        if (fetched?.dataBase64) {
          nextAtts.push({ ...a, dataBase64: fetched.dataBase64, mimeType: a.mimeType || fetched.mimeType });
          continue;
        }
      }
      nextAtts.push(a);
    }
    out.push({ ...m, attachments: nextAtts });
  }
  return out;
}

/**
 * Lagert neue Base64-Anhänge (> 2 KB) sofort in den Media-Vault aus und gibt die verschlankte Konversation zurück.
 */
export async function offloadConversationMediaToVault(conv: Conversation): Promise<{ conv: Conversation; changed: boolean }> {
  let changed = false;
  const nextMsgs: ChatMessage[] = [];
  for (const m of conv.messages ?? []) {
    if (!m.attachments || m.attachments.length === 0) {
      nextMsgs.push(m);
      continue;
    }
    let msgChanged = false;
    const nextAtts: Attachment[] = [];
    for (const a of m.attachments) {
      if (a.dataBase64 && a.dataBase64.length >= 2048) {
        let mediaId = a.mediaId;
        let byteSize = a.byteSize;
        if (serverVaultV2Available !== false) {
          try {
            const res = await fetch('/api/local-vault/v2/media', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', ...getLocalServerAuthHeaders() },
              body: JSON.stringify({ dataBase64: a.dataBase64, mimeType: a.mimeType, fileName: a.name }),
            });
            if (res.ok) {
              const d = (await res.json()) as { ok?: boolean; mediaId?: string; byteSize?: number };
              if (d.ok && d.mediaId) {
                serverVaultV2Available = true;
                mediaId = d.mediaId;
                byteSize = d.byteSize;
              }
            }
          } catch {}
        }
        if (!mediaId) {
          const idbStored = await storeMediaInIdbV2(a.dataBase64, a.mimeType, a.name).catch(() => null);
          if (idbStored) {
            mediaId = idbStored.mediaId;
            byteSize = idbStored.byteSize;
          }
        }
        if (mediaId) {
          msgChanged = true;
          changed = true;
          nextAtts.push({
            ...a,
            mediaId,
            byteSize,
            dataBase64: '',
            previewUrl: undefined,
          });
          continue;
        }
      }
      nextAtts.push(a);
    }
    nextMsgs.push(msgChanged ? { ...m, attachments: nextAtts } : m);
  }
  return changed ? { conv: { ...conv, messages: nextMsgs }, changed: true } : { conv, changed: false };
}

async function migrateLegacyIdbIfNeeded(): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  try {
    const db2 = await openIdbV2();
    const existingMeta = await new Promise<unknown>((resolve) => {
      const tx = db2.transaction('meta', 'readonly');
      const r = tx.objectStore('meta').get('root');
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => resolve(undefined);
    });
    db2.close();
    if (existingMeta) return;

    const legacyState = await new Promise<LocalVaultState | null>((resolve) => {
      const req = indexedDB.open(LEGACY_IDB_NAME, 1);
      req.onsuccess = () => {
        const ldb = req.result;
        if (!ldb.objectStoreNames.contains(LEGACY_IDB_STORE)) { ldb.close(); resolve(null); return; }
        const tx = ldb.transaction(LEGACY_IDB_STORE, 'readonly');
        const g = tx.objectStore(LEGACY_IDB_STORE).get(LEGACY_IDB_KEY);
        g.onsuccess = () => { ldb.close(); resolve((g.result as LocalVaultState) || null); };
        g.onerror = () => { ldb.close(); resolve(null); };
      };
      req.onerror = () => resolve(null);
    });
    if (!legacyState || !Array.isArray(legacyState.conversations) || legacyState.conversations.length === 0) return;

    const catalogEntries: Array<Record<string, unknown>> = [];
    const cleanedChats: Conversation[] = [];
    for (const rawC of legacyState.conversations as Conversation[]) {
      if (!rawC?.id) continue;
      const { conv: cleanC } = await offloadConversationMediaToVault(rawC);
      cleanedChats.push(cleanC);
      const { messages: msgs, ...meta } = cleanC;
      catalogEntries.push({
        ...meta,
        messageCount: Math.max(msgs?.length ?? 0, cleanC.messageCount ?? 0),
      });
    }
    const writeDb = await openIdbV2();
    await new Promise<void>((resolve) => {
      const tx = writeDb.transaction(['meta', 'catalog', 'chats'], 'readwrite');
      tx.objectStore('meta').put({
        savedAt: legacyState.savedAt ?? Date.now(),
        activeConvId: legacyState.activeConvId ?? null,
        globalMemory: legacyState.globalMemory ?? null,
        settings: legacyState.settings ?? null,
      }, 'root');
      for (const ce of catalogEntries) tx.objectStore('catalog').put(ce);
      for (const ch of cleanedChats) tx.objectStore('chats').put(ch);
      tx.oncomplete = () => { writeDb.close(); resolve(); };
      tx.onerror = () => { writeDb.close(); resolve(); };
    });
  } catch {}
}

/**
 * Lädt beim App-Start NUR den Katalog-Index + die Nachrichten des 1 aktiven Chats!
 */
export async function loadStateFromLocalVault(): Promise<LocalVaultState | null> {
  let preferredActive = '';
  try {
    preferredActive = window.localStorage.getItem('matrixel_last_active_chat_id_v1') || '';
  } catch {}

  // 0) Android C++20 libmx_core JNI SQLite-Tresor
  if (defaultAndroidCoreVaultClient.istAktiv()) {
    serverVaultV2Available = false;
    const androidCat = await defaultAndroidCoreVaultClient.leseKatalog();
    if (androidCat && androidCat.conversations.length > 0) {
      const targetId = preferredActive || androidCat.activeConvId || androidCat.conversations[0]?.id || null;
      const activeFull = targetId ? await defaultAndroidCoreVaultClient.leseEinzelnenChat(targetId, 80) : null;
      const conversations = androidCat.conversations.map((cat) => {
        knownVaultChatIds.add(cat.id);
        if (targetId && cat.id === targetId && activeFull) {
          const fullConv = { ...cat, ...activeFull, _messagesLoaded: true };
          savedChatSignatures.set(cat.id, computeChatSig(fullConv as unknown as Record<string, unknown>));
          return fullConv;
        }
        const stubConv = { ...cat, messages: [], _messagesLoaded: false };
        savedChatSignatures.set(cat.id, computeChatSig(stubConv as unknown as Record<string, unknown>));
        return stubConv;
      });
      return {
        savedAt: androidCat.savedAt,
        activeConvId: androidCat.activeConvId ?? targetId,
        conversations,
      };
    }
  }

  // 1) PC Server Vault v2 (nicht auf nativem Android aufrufen)
  if (serverVaultV2Available !== false) try {
    const q = preferredActive ? `?activeId=${encodeURIComponent(preferredActive)}` : '';
    const res = await fetch(`/api/local-vault/v2/index${q}`, {
      method: 'GET',
      headers: { ...getLocalServerAuthHeaders() },
    });
    if (res.ok) {
      serverVaultV2Available = true;
      const data = (await res.json()) as {
        exists?: boolean;
        savedAt?: number;
        activeConvId?: string | null;
        globalMemory?: unknown;
        settings?: unknown;
        catalog?: Array<Record<string, unknown>>;
        activeConversation?: Record<string, unknown> | null;
      };
      if (data.exists && Array.isArray(data.catalog) && data.catalog.length > 0) {
        const activeFull = data.activeConversation;
        const activeId = typeof activeFull?.id === 'string' ? activeFull.id : null;
        const conversations = data.catalog.map((cat) => {
          const cid = String(cat.id || '');
          knownVaultChatIds.add(cid);
          if (activeId && cid === activeId && activeFull) {
            const fullConv = { ...cat, ...activeFull, _messagesLoaded: true };
            savedChatSignatures.set(cid, computeChatSig(fullConv));
            return fullConv;
          }
          return {
            ...cat,
            messages: [],
            _messagesLoaded: false,
          };
        });
        return {
          savedAt: data.savedAt ?? Date.now(),
          activeConvId: data.activeConvId ?? activeId,
          globalMemory: data.globalMemory,
          settings: data.settings,
          conversations,
        };
      }
    }
  } catch {
    serverVaultV2Available = false;
  }

  // 2) Android-Tablet / Browser IndexedDB v2
  await migrateLegacyIdbIfNeeded();
  try {
    const db = await openIdbV2();
    const result = await new Promise<LocalVaultState | null>((resolve) => {
      const tx = db.transaction(['meta', 'catalog', 'chats'], 'readonly');
      const metaReq = tx.objectStore('meta').get('root');
      const catReq = tx.objectStore('catalog').getAll();
      metaReq.onsuccess = () => {
        catReq.onsuccess = () => {
          const meta = (metaReq.result || {}) as { savedAt?: number; activeConvId?: string | null; globalMemory?: unknown; settings?: unknown };
          const catalog = Array.isArray(catReq.result) ? (catReq.result as Array<Record<string, unknown>>) : [];
          if (catalog.length === 0) { db.close(); resolve(null); return; }
          const targetId = preferredActive && preferredActive !== '__new__'
            ? preferredActive
            : (meta.activeConvId || String(catalog[0]?.id || ''));
          const chatReq = targetId ? tx.objectStore('chats').get(targetId) : null;
          const finish = (activeChat: Record<string, unknown> | undefined) => {
            db.close();
            const convs = catalog.map((cat) => {
              const cid = String(cat.id || '');
              knownVaultChatIds.add(cid);
              if (activeChat && cid === String(activeChat.id)) {
                const full = { ...cat, ...activeChat, _messagesLoaded: true };
                savedChatSignatures.set(cid, computeChatSig(full));
                return full;
              }
              return { ...cat, messages: [], _messagesLoaded: false };
            });
            for (const m of ((activeChat?.messages as ChatMessage[] | undefined) ?? [])) {
              for (const a of m.attachments ?? []) {
                if (a.mediaId) void warmIdbMediaBlobUrl(a.mediaId);
              }
            }
            resolve({
              savedAt: meta.savedAt ?? Date.now(),
              activeConvId: meta.activeConvId ?? null,
              globalMemory: meta.globalMemory,
              settings: meta.settings,
              conversations: convs,
            });
          };
          if (chatReq) {
            chatReq.onsuccess = () => finish(chatReq.result as Record<string, unknown> | undefined);
            chatReq.onerror = () => finish(undefined);
          } else {
            finish(undefined);
          }
        };
      };
      tx.onerror = () => { db.close(); resolve(null); };
    });
    return result;
  } catch {
    return null;
  }
}

/**
 * Lädt einen geschlossenen Chat beim Anklicken in ~5-15 ms nach!
 */
export async function loadSingleChatFromVault(convId: string): Promise<Conversation | null> {
  if (!convId || convId === '__new__') return null;
  if (defaultAndroidCoreVaultClient.istAktiv()) {
    const conv = await defaultAndroidCoreVaultClient.leseEinzelnenChat(convId, 120);
    if (conv) {
      const full = { ...conv, _messagesLoaded: true };
      savedChatSignatures.set(convId, computeChatSig(full as unknown as Record<string, unknown>));
      knownVaultChatIds.add(convId);
      return full;
    }
  }
  if (serverVaultV2Available !== false) {
    try {
      const res = await fetch(`/api/local-vault/v2/chat/${encodeURIComponent(convId)}`, {
        method: 'GET',
        headers: { ...getLocalServerAuthHeaders() },
      });
      if (res.ok) {
        const d = (await res.json()) as { exists?: boolean; conversation?: Conversation };
        if (d.exists && d.conversation) {
          const full = { ...d.conversation, _messagesLoaded: true };
          savedChatSignatures.set(convId, computeChatSig(full as unknown as Record<string, unknown>));
          knownVaultChatIds.add(convId);
          return full;
        }
      }
    } catch {}
  }
  try {
    const db = await openIdbV2();
    const conv = await new Promise<Conversation | null>((resolve) => {
      const tx = db.transaction('chats', 'readonly');
      const r = tx.objectStore('chats').get(convId);
      r.onsuccess = () => { db.close(); resolve((r.result as Conversation) || null); };
      r.onerror = () => { db.close(); resolve(null); };
    });
    if (conv) {
      for (const m of conv.messages ?? []) {
        for (const a of m.attachments ?? []) {
          if (a.mediaId) void warmIdbMediaBlobUrl(a.mediaId);
        }
      }
      const full = { ...conv, _messagesLoaded: true };
      savedChatSignatures.set(convId, computeChatSig(full as unknown as Record<string, unknown>));
      return full;
    }
  } catch {}
  return null;
}

/**
 * Volltextsuche auch über geschlossene/schlafende Chats!
 */
export async function searchVaultOfflineChats(query: string): Promise<string[]> {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];
  if (defaultAndroidCoreVaultClient.istAktiv()) {
    const r = await defaultAndroidCoreVaultClient.sucheChats(q);
    return r.matchingIds;
  }
  if (serverVaultV2Available !== false) {
    try {
      const res = await fetch(`/api/local-vault/v2/search?q=${encodeURIComponent(q)}`, {
        method: 'GET',
        headers: { ...getLocalServerAuthHeaders() },
      });
      if (res.ok) {
        const d = (await res.json()) as { matchingIds?: string[] };
        return Array.isArray(d.matchingIds) ? d.matchingIds : [];
      }
    } catch {}
  }
  try {
    const db = await openIdbV2();
    return await new Promise<string[]>((resolve) => {
      const hits: string[] = [];
      const tx = db.transaction('chats', 'readonly');
      const req = tx.objectStore('chats').openCursor();
      req.onsuccess = () => {
        const cur = req.result;
        if (!cur) { db.close(); resolve(hits); return; }
        const c = cur.value as Conversation;
        if (
          (c.title || '').toLowerCase().includes(q) ||
          (c.messages || []).some((m) => (m.content || '').toLowerCase().includes(q))
        ) {
          hits.push(c.id);
        }
        cur.continue();
      };
      req.onerror = () => { db.close(); resolve(hits); };
    });
  } catch {
    return [];
  }
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;
let pendingSnapshot: LocalVaultState | null = null;
let activeFlushPromise: Promise<void> = Promise.resolve();

function enqueueVaultFlush(snap: LocalVaultState): Promise<void> {
  activeFlushPromise = activeFlushPromise
    .catch(() => {})
    .then(() => flushDiffToVault(snap))
    .catch(() => {});
  return activeFlushPromise;
}

async function flushDiffToVault(state: LocalVaultState): Promise<void> {
  const convs = Array.isArray(state.conversations) ? (state.conversations as Conversation[]) : [];
  const currentIds = new Set(convs.map((c) => c.id));
  if (defaultAndroidCoreVaultClient.istAktiv()) {
    const deletedIds: string[] = [];
    for (const oldId of Array.from(knownVaultChatIds)) {
      if (!currentIds.has(oldId) && convs.length > 0) {
        knownVaultChatIds.delete(oldId);
        savedChatSignatures.delete(oldId);
        deletedIds.push(oldId);
      }
    }
    const dirtyConvs: Conversation[] = [];
    for (const rawConv of convs) {
      if (!rawConv?.id) continue;
      const candidate =
        rawConv._messagesLoaded === false
          ? ({ ...rawConv, messages: [], _messagesLoaded: false } as Conversation)
          : rawConv;
      const sig = computeChatSig(candidate as unknown as Record<string, unknown>);
      if (savedChatSignatures.get(candidate.id) !== sig) {
        savedChatSignatures.set(candidate.id, sig);
        knownVaultChatIds.add(candidate.id);
        dirtyConvs.push(candidate);
      }
    }
    if (deletedIds.length > 0 || dirtyConvs.length > 0) {
      await defaultAndroidCoreVaultClient.schreibeDiff({
        conversations: dirtyConvs,
        deletedIds,
        activeConvId: state.activeConvId,
      });
    }
    return;
  }

  // 1) Gelöschte Chats entfernen
  for (const oldId of Array.from(knownVaultChatIds)) {
    if (!currentIds.has(oldId) && convs.length > 0) {
      knownVaultChatIds.delete(oldId);
      savedChatSignatures.delete(oldId);
      if (serverVaultV2Available !== false) {
        await fetch(`/api/local-vault/v2/chat/${encodeURIComponent(oldId)}`, {
          method: 'DELETE',
          headers: { ...getLocalServerAuthHeaders() },
        }).catch(() => {});
      } else {
        try {
          const db = await openIdbV2();
          const tx = db.transaction(['catalog', 'chats'], 'readwrite');
          tx.objectStore('catalog').delete(oldId);
          tx.objectStore('chats').delete(oldId);
          tx.oncomplete = () => db.close();
        } catch {}
      }
    }
  }

  // 2) NUR geänderte geladene Chats speichern (statt alle 44!)
  for (const rawConv of convs) {
    if (!rawConv?.id) continue;
    if (rawConv._messagesLoaded === false) continue; // Schlafender Chat -> 0 Arbeit!
    const sig = computeChatSig(rawConv as unknown as Record<string, unknown>);
    if (savedChatSignatures.get(rawConv.id) === sig) continue;

    const { conv: cleanConv } = await offloadConversationMediaToVault(rawConv);
    savedChatSignatures.set(cleanConv.id, computeChatSig(cleanConv as unknown as Record<string, unknown>));
    knownVaultChatIds.add(cleanConv.id);

    if (serverVaultV2Available !== false) {
      try {
        const res = await fetch(`/api/local-vault/v2/chat/${encodeURIComponent(cleanConv.id)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...getLocalServerAuthHeaders() },
          body: JSON.stringify({ conversation: cleanConv, activeConvId: state.activeConvId }),
        });
        if (res.ok) {
          serverVaultV2Available = true;
          continue;
        }
      } catch {
        serverVaultV2Available = false;
      }
    }

    // IndexedDB v2 Fallback (Tablet / Mobile)
    try {
      const db = await openIdbV2();
      const { messages: msgs, _messagesLoaded: _ml, ...catMeta } = cleanConv;
      await new Promise<void>((resolve) => {
        const tx = db.transaction(['catalog', 'chats'], 'readwrite');
        tx.objectStore('catalog').put({
          ...catMeta,
          messageCount: Math.max(msgs?.length ?? 0, cleanConv.messageCount ?? 0),
        });
        tx.objectStore('chats').put(cleanConv);
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = () => { db.close(); resolve(); };
      });
    } catch {}
  }

  // 3) Leichte Metadaten (Reihenfolge, Ordner, Pin, Settings, GlobalMemory) aktualisieren
  const metaSig = computeCatalogMetaSig(state);
  if (metaSig !== lastMetaSignature) {
    lastMetaSignature = metaSig;
    const catalogPatches = convs.map((c) => {
      const { messages: _m, _messagesLoaded: _ml, ...meta } = c;
      return {
        ...meta,
        messageCount: Math.max(Array.isArray(c.messages) ? c.messages.length : 0, c.messageCount ?? 0),
      };
    });
    const catalogOrder = convs.map((c) => c.id);

    if (serverVaultV2Available !== false) {
      try {
        await fetch('/api/local-vault/v2/meta', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...getLocalServerAuthHeaders() },
          body: JSON.stringify({
            activeConvId: state.activeConvId,
            globalMemory: state.globalMemory,
            settings: state.settings,
            catalogPatches,
            catalogOrder,
          }),
        });
      } catch {}
    } else {
      try {
        const db = await openIdbV2();
        const tx = db.transaction(['meta', 'catalog'], 'readwrite');
        tx.objectStore('meta').put({
          savedAt: Date.now(),
          activeConvId: state.activeConvId,
          globalMemory: state.globalMemory,
          settings: state.settings,
        }, 'root');
        for (const p of catalogPatches) tx.objectStore('catalog').put(p);
        tx.oncomplete = () => db.close();
      } catch {}
    }
  }
}

export function saveStateToLocalVault(
  state: Omit<LocalVaultState, 'savedAt'>,
  options?: { immediate?: boolean }
): void {
  const totalMsgs = countMessagesInVaultConversations(state.conversations);
  if (state.conversations.length === 0 || (state.conversations.length === 1 && totalMsgs === 0)) return;

  pendingSnapshot = {
    savedAt: Date.now(),
    conversations: state.conversations,
    activeConvId: state.activeConvId,
    ...(state.globalMemory !== undefined ? { globalMemory: state.globalMemory } : {}),
    ...(state.settings !== undefined ? { settings: state.settings } : {}),
  };

  if (options?.immediate) {
    if (saveTimer !== null) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    const snap = pendingSnapshot;
    pendingSnapshot = null;
    if (snap) void enqueueVaultFlush(snap);
    return;
  }

  if (saveTimer !== null) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    const snap = pendingSnapshot;
    pendingSnapshot = null;
    if (!snap) return;
    void enqueueVaultFlush(snap);
  }, 350);
}

export function flushPendingLocalVaultNow(): Promise<void> {
  if (saveTimer !== null) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  const snap = pendingSnapshot;
  pendingSnapshot = null;
  if (snap) {
    return enqueueVaultFlush(snap);
  }
  return activeFlushPromise;
}

if (typeof window !== 'undefined') {
  const flushOnHide = () => {
    void flushPendingLocalVaultNow();
  };
  window.addEventListener('pagehide', flushOnHide);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushOnHide();
  });
}


/**
 * Weckt für ein Komplett-Backup alle schlafenden Chats (und optional deren ausgelagerte Bilder)
 * der Reihe nach aus Vault v2 auf, OHNE den Live-React-State aufzublähen!
 */
export async function hydrateAllConversationsFromVaultForBackup(
  conversations: Conversation[],
  options?: { includeMediaBase64?: boolean }
): Promise<Conversation[]> {
  const includeMedia = options?.includeMediaBase64 !== false;
  const result: Conversation[] = [];
  for (const c of conversations) {
    let fullConv = c;
    if (c._messagesLoaded === false || ((c.messages?.length ?? 0) === 0 && (c.messageCount ?? 0) > 0)) {
      const loaded = await loadSingleChatFromVault(c.id);
      if (loaded && Array.isArray(loaded.messages)) {
        fullConv = { ...c, ...loaded };
      }
    }
    const { _messagesLoaded: _ml, ...cleanConv } = fullConv;
    if (includeMedia && Array.isArray(cleanConv.messages) && cleanConv.messages.length > 0) {
      const hydratedMsgs = await hydrateMessagesMediaForLlm(cleanConv.messages);
      result.push({ ...cleanConv, messages: hydratedMsgs });
    } else {
      result.push(cleanConv);
    }
  }
  return result;
}

/**
 * Speichert frisch importierte Backup-Chats direkt einzeln in Vault v2 (inkl. Media-Auslagerung)
 * und gibt eine RAM-schonende Liste zurück, in der nur der aktive Chat wach im Speicher bleibt.
 */
export async function persistImportedConversationsToVault(
  imported: Conversation[],
  activeConvId: string | null,
  globalMemory?: unknown,
  settings?: unknown
): Promise<Conversation[]> {
  const slimmedAll: Conversation[] = [];
  for (const raw of imported) {
    if (!raw?.id) continue;
    const { conv: clean } = await offloadConversationMediaToVault({ ...raw, _messagesLoaded: true });
    slimmedAll.push({
      ...clean,
      _messagesLoaded: true,
      messageCount: Math.max(clean.messages?.length ?? 0, clean.messageCount ?? 0),
    });
  }
  await flushDiffToVault({
    savedAt: Date.now(),
    conversations: slimmedAll,
    activeConvId,
    globalMemory,
    settings,
  });
  return slimmedAll.map((c) => {
    if (activeConvId && c.id === activeConvId) {
      return { ...c, _messagesLoaded: true };
    }
    return {
      ...c,
      messageCount: Math.max(c.messages?.length ?? 0, c.messageCount ?? 0),
      messages: [],
      _messagesLoaded: false,
    };
  });
}


/**
 * Schreibt wiederhergestellte App-Einstellungen & Ebene-3-Über-Gedächtnis direkt in Vault v2
 * (Server /api/local-vault/v2/meta UND IndexedDB 'meta'), damit ein anschließender Reload
 * auch im 100 % lokalen Offline-Modus garantiert die frisch importierten Einstellungen übernimmt!
 */
export async function syncRestoredSettingsToVaultV2(options: {
  settings?: unknown;
  globalMemory?: unknown;
}): Promise<void> {
  const payload: Record<string, unknown> = {};
  if (options.settings !== undefined) payload.settings = options.settings;
  if (options.globalMemory !== undefined) payload.globalMemory = options.globalMemory;
  if (Object.keys(payload).length === 0) return;

  const isNative =
    typeof window !== 'undefined' &&
    Boolean((window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.());

  // 1. Lokaler Node/Express-Server (Desktop / Heimserver)
  if (!isNative) {
    try {
      await fetch('/api/local-vault/v2/meta', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getLocalServerAuthHeaders(),
        },
        body: JSON.stringify(payload),
      });
    } catch {
      // Ignorieren falls reiner Offline-PWA-Betrieb ohne lokalen Server
    }
  }

  // 2. IndexedDB Vault v2 ('meta' -> 'root') für Android / Tablet / Offline-PWA
  try {
    const db = await openIdbV2();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(['meta'], 'readwrite');
      const store = tx.objectStore('meta');
      const getReq = store.get('root');
      getReq.onsuccess = () => {
        const existing =
          getReq.result && typeof getReq.result === 'object'
            ? getReq.result
            : { savedAt: Date.now() };
        store.put(
          {
            ...existing,
            savedAt: Date.now(),
            ...(options.settings !== undefined ? { settings: options.settings } : {}),
            ...(options.globalMemory !== undefined ? { globalMemory: options.globalMemory } : {}),
          },
          'root'
        );
      };
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    });
  } catch {
    // IDB evtl. im Private-Mode nicht verfügbar
  }
}

export async function searchVaultOfflineDetailed(
  query: string
): Promise<Record<string, Array<{ msgId: string; msgIndex: number; role: string; snippet: string }>>> {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return {};
  if (defaultAndroidCoreVaultClient.istAktiv()) {
    const r = await defaultAndroidCoreVaultClient.sucheChats(q);
    return r.hitsByChat;
  }
  let candidateIds: string[] = [];
  if (serverVaultV2Available !== false) {
    try {
      const res = await fetch('/api/local-vault/v2/search?q=' + encodeURIComponent(q), {
        method: 'GET',
        headers: { ...getLocalServerAuthHeaders() },
      });
      if (res.ok) {
        const d = (await res.json()) as {
          ids?: string[];
          hitsByChat?: Record<string, Array<{ msgId: string; msgIndex: number; role: string; snippet: string }>>;
        };
        if (d.hitsByChat && typeof d.hitsByChat === 'object' && Object.keys(d.hitsByChat).length > 0) {
          return d.hitsByChat;
        }
        if (Array.isArray(d.ids)) candidateIds = d.ids;
      }
    } catch {}
  }
  if (candidateIds.length === 0) {
    candidateIds = await searchVaultOfflineChats(q);
  }
  const fallbackHits: Record<string, Array<{ msgId: string; msgIndex: number; role: string; snippet: string }>> = {};
  for (const cid of candidateIds.slice(0, 24)) {
    try {
      const conv = await loadSingleChatFromVault(cid);
      if (!conv || !Array.isArray(conv.messages)) continue;
      const list: Array<{ msgId: string; msgIndex: number; role: string; snippet: string }> = [];
      conv.messages.forEach((m, idx) => {
        const text = typeof m.content === 'string' ? m.content : '';
        const pos = text.toLowerCase().indexOf(q);
        if (pos === -1) return;
        const start = Math.max(0, pos - 42);
        const end = Math.min(text.length, pos + q.length + 68);
        const raw = text.slice(start, end).replace(/\s+/g, ' ').trim();
        list.push({
          msgId: m.id || `idx-${idx}`,
          msgIndex: idx,
          role: m.role || 'user',
          snippet: (start > 0 ? '…' : '') + raw + (end < text.length ? '…' : ''),
        });
      });
      if (list.length > 0) fallbackHits[cid] = list.slice(0, 25);
    } catch {}
  }
  return fallbackHits;
}
