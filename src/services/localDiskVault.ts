import { getFirebaseAuthHeaders } from '../firebase';
import { isNativeApp } from './secureKeyStore';

const IDB_DB_NAME = 'matrixel_offline_vault_v1';
const IDB_STORE_NAME = 'vault';
const IDB_STATE_KEY = 'offline_state';
const SAVE_DEBOUNCE_MS = 1500;

export interface LocalVaultState {
  conversations?: unknown[];
  activeConvId?: string | null;
  globalMemory?: unknown;
  settings?: unknown;
  savedAt?: number;
}

export function countMessagesInVaultConversations(conversations: unknown): number {
  if (!Array.isArray(conversations)) return 0;
  let total = 0;
  for (const conv of conversations) {
    if (!conv || typeof conv !== 'object') continue;
    const msgs = (conv as { messages?: unknown }).messages;
    if (Array.isArray(msgs)) {
      total += msgs.length;
    }
  }
  return total;
}

function hasSubstantiveState(state: LocalVaultState | null | undefined): boolean {
  if (!state || !Array.isArray(state.conversations)) return false;
  if (state.conversations.length === 0) return false;
  const totalMsgs = countMessagesInVaultConversations(state.conversations);
  // Never overwrite a full vault with an empty starter state (0 or 1 message in a single chat)
  if (state.conversations.length <= 1 && totalMsgs <= 1) {
    return false;
  }
  return totalMsgs > 1 || state.conversations.length > 1;
}

function openVaultDatabase(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      resolve(null);
      return;
    }
    try {
      const request = window.indexedDB.open(IDB_DB_NAME, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(IDB_STORE_NAME)) {
          db.createObjectStore(IDB_STORE_NAME);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function writeStateToIndexedDb(payload: LocalVaultState): Promise<boolean> {
  const db = await openVaultDatabase();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
      const store = tx.objectStore(IDB_STORE_NAME);
      store.put(payload, IDB_STATE_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
      tx.onabort = () => {
        db.close();
        resolve(false);
      };
    } catch {
      try {
        db.close();
      } catch {
        // ignore
      }
      resolve(false);
    }
  });
}

async function readStateFromIndexedDb(): Promise<LocalVaultState | null> {
  const db = await openVaultDatabase();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE_NAME, 'readonly');
      const store = tx.objectStore(IDB_STORE_NAME);
      const req = store.get(IDB_STATE_KEY);
      req.onsuccess = () => {
        db.close();
        const val = req.result;
        if (val && typeof val === 'object' && !Array.isArray(val)) {
          resolve(val as LocalVaultState);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      try {
        db.close();
      } catch {
        // ignore
      }
      resolve(null);
    }
  });
}

async function writeStateToDiskEndpoint(payload: LocalVaultState): Promise<boolean> {
  if (typeof window === 'undefined' || isNativeApp()) return false;
  try {
    const authHeaders = await getFirebaseAuthHeaders();
    const res = await fetch('/api/local-vault/save', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders,
        'X-Requested-With': 'Matrixel',
      },
      body: JSON.stringify(payload),
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function readStateFromDiskEndpoint(): Promise<LocalVaultState | null> {
  if (typeof window === 'undefined' || isNativeApp()) return null;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 4500);
  try {
    const authHeaders = await getFirebaseAuthHeaders();
    const res = await fetch('/api/local-vault/load', {
      method: 'GET',
      headers: {
        ...authHeaders,
        'X-Requested-With': 'Matrixel',
      },
      cache: 'no-store',
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = (await res.json().catch(() => null)) as
      | (LocalVaultState & { exists?: boolean })
      | null;
    if (!data || data.exists === false) return null;
    return {
      conversations: Array.isArray(data.conversations) ? data.conversations : undefined,
      activeConvId:
        typeof data.activeConvId === 'string' || data.activeConvId === null
          ? data.activeConvId
          : undefined,
      globalMemory: data.globalMemory,
      settings: data.settings,
      savedAt: typeof data.savedAt === 'number' ? data.savedAt : undefined,
    };
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

let pendingDebounceTimer: number | null = null;
let latestPendingPayload: LocalVaultState | null = null;

/**
 * Debounced (1.5s) dual-persistence into IndexedDB (unlimited on Browser/Android)
 * AND local hard disk (/api/local-vault/save on Linux/Windows/Desktop server).
 * Refuses to overwrite a full vault with an empty starter state.
 */
export function saveStateToLocalVault(state: {
  conversations: unknown[];
  activeConvId?: string | null;
  globalMemory?: unknown;
  settings?: unknown;
}): void {
  if (typeof window === 'undefined') return;
  if (!hasSubstantiveState(state)) return;

  latestPendingPayload = {
    conversations: state.conversations,
    activeConvId: state.activeConvId ?? null,
    globalMemory: state.globalMemory,
    settings: state.settings,
    savedAt: Date.now(),
  };

  if (pendingDebounceTimer !== null) {
    window.clearTimeout(pendingDebounceTimer);
  }

  pendingDebounceTimer = window.setTimeout(() => {
    pendingDebounceTimer = null;
    const snapshot = latestPendingPayload;
    latestPendingPayload = null;
    if (!snapshot || !hasSubstantiveState(snapshot)) return;

    void Promise.allSettled([
      writeStateToIndexedDb(snapshot),
      writeStateToDiskEndpoint(snapshot),
    ]);
  }, SAVE_DEBOUNCE_MS);
}

/**
 * Loads the richest available offline vault snapshot:
 * 1. Tries local hard disk (/api/local-vault/load) first
 * 2. Falls back to IndexedDB (matrixel_offline_vault_v1) — or prefers whichever holds more messages
 */
export async function loadStateFromLocalVault(): Promise<LocalVaultState | null> {
  const [diskState, idbState] = await Promise.all([
    readStateFromDiskEndpoint(),
    readStateFromIndexedDb(),
  ]);

  const diskMsgs = countMessagesInVaultConversations(diskState?.conversations);
  const idbMsgs = countMessagesInVaultConversations(idbState?.conversations);

  if (diskState && diskMsgs > 0 && diskMsgs >= idbMsgs) {
    return diskState;
  }
  if (idbState && idbMsgs > 0) {
    return idbState;
  }
  return diskState ?? idbState ?? null;
}
