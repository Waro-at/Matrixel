import type { Conversation } from '../../types/chat';
import {
  loadSingleChatFromVault,
  loadStateFromLocalVault,
  saveStateToLocalVault,
} from '../../services/localDiskVault';
import type {
  ILocalVaultPort,
  LocalVaultBootstrapResult,
  SyncJournalState,
} from './SyncTypes';

const JOURNAL_DB_NAME = 'matrixel-sync-journal-v2';
const JOURNAL_STORE = 'journal';
const JOURNAL_KEY = 'state';

function emptyJournal(): SyncJournalState {
  return { cursorsByOwner: {}, outbox: [], tombstones: [] };
}

/**
 * Produktiver Vault-Adapter für PC (SSD /api/local-vault/v2) und Handy/Tablet (APK IndexedDB v2).
 * Speichert das Sync-Journal (Outbox + Sequenz-Cursors + Tombstones) zusätzlich crashsicher in IndexedDB.
 */
export class LocalVaultAdapter implements ILocalVaultPort {
  private memoryJournalFallback: SyncJournalState = emptyJournal();

  public async loadBootstrap(
    preferredActiveId?: string | null
  ): Promise<LocalVaultBootstrapResult | null> {
    if (preferredActiveId && typeof window !== 'undefined') {
      try {
        window.localStorage.setItem('matrixel_last_active_chat_id_v1', preferredActiveId);
      } catch {}
    }
    const state = await loadStateFromLocalVault();
    if (!state) return null;
    return {
      conversations: Array.isArray(state.conversations)
        ? (state.conversations as Conversation[])
        : [],
      activeConvId: state.activeConvId ?? null,
    };
  }

  public async loadChatMessages(convId: string): Promise<Conversation | null> {
    const loaded = await loadSingleChatFromVault(convId);
    return (loaded as Conversation | null) ?? null;
  }

  public async saveConversationsSnapshot(
    conversations: Conversation[],
    activeConvId: string | null
  ): Promise<void> {
    if (activeConvId && typeof window !== 'undefined') {
      try {
        window.localStorage.setItem('matrixel_last_active_chat_id_v1', activeConvId);
      } catch {}
    }
    await saveStateToLocalVault({
      activeConvId,
      conversations,
    });
  }

  public async deleteConversationFromVault(convId: string): Promise<void> {
    if (typeof window !== 'undefined') {
      await fetch(`/api/local-vault/v2/chat/${encodeURIComponent(convId)}`, { method: 'DELETE' }).catch(() => {});
    }
  }

  private openJournalIdb(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('IndexedDB nicht verfügbar'));
        return;
      }
      const req = indexedDB.open(JOURNAL_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(JOURNAL_STORE)) {
          db.createObjectStore(JOURNAL_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  public async loadSyncJournal(): Promise<SyncJournalState> {
    try {
      const db = await this.openJournalIdb();
      return await new Promise<SyncJournalState>((resolve) => {
        const tx = db.transaction(JOURNAL_STORE, 'readonly');
        const req = tx.objectStore(JOURNAL_STORE).get(JOURNAL_KEY);
        req.onsuccess = () => {
          const val = req.result as Partial<SyncJournalState> | undefined;
          resolve({
            cursorsByOwner: val?.cursorsByOwner ?? {},
            outbox: Array.isArray(val?.outbox) ? val!.outbox : [],
            tombstones: Array.isArray(val?.tombstones) ? val!.tombstones : [],
          });
        };
        req.onerror = () => resolve(this.memoryJournalFallback);
      });
    } catch {
      return structuredClone(this.memoryJournalFallback);
    }
  }

  public async saveSyncJournal(state: SyncJournalState): Promise<void> {
    this.memoryJournalFallback = structuredClone(state);
    try {
      const db = await this.openJournalIdb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(JOURNAL_STORE, 'readwrite');
        tx.objectStore(JOURNAL_STORE).put(state, JOURNAL_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      // Fallback im Speicher aktiv
    }
  }
}
