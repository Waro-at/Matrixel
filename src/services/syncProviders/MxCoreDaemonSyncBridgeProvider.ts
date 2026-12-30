import { getSupabaseConfigInfo } from '../../supabase';
import type { ChatMessage } from '../../types/chat';
import type { CloudConversationMeta, ConversationMessagesDelta } from '../chatSync';
import { defaultAndroidCoreVaultClient } from '../MxAndroidCoreVaultClient';
import type {
  FetchVaultAttachmentParams,
  IChatSyncProvider,
  SyncConnectionTestResult,
  SyncUnsubscribe,
} from './IChatSyncProvider';

/**
 * Schlanke Brücke für den lokalen/Heim-Modus:
 * Der gesamte E2EE-Sync läuft ausschließlich über das C++20-Modul libmx_core
 * (auf Linux via MxLocalBlockSyncDaemon, auf Android via JNI libmx_core_jni)
 * gegen /api/home-sync/v3/* auf dem 1-TB-Pi.
 */
export class MxCoreDaemonSyncBridgeProvider implements IChatSyncProvider {
  public readonly kind = 'block-sync-v2' as const;

  private triggerDaemonNudge(): void {
    if (defaultAndroidCoreVaultClient.istAktiv()) {
      void defaultAndroidCoreVaultClient.syncJetzt();
      return;
    }
    fetch('/api/home-sync/v3/client-sync-now', { method: 'POST' }).catch(() => {});
  }

  public async testConnection(): Promise<SyncConnectionTestResult> {
    if (defaultAndroidCoreVaultClient.istAktiv()) {
      const res = await defaultAndroidCoreVaultClient.syncJetzt(true);
      if (res.ok) {
        return {
          ok: true,
          tablesReady: true,
          message: `libmx_core JNI SQLite-Sync aktiv (${res.chatCount ?? 0} Chats · ${res.todoCount ?? 0} Aufgaben)`,
        };
      }
      if (res.error === 'missing_e2ee_passphrase') {
        return { ok: false, message: 'Bitte zuerst persönlichen E2EE-Schlüssel eintragen.' };
      }
    }

    const base = (getSupabaseConfigInfo().url ?? '').trim().replace(/\/+$/, '');
    if (!base) {
      return { ok: false, message: 'Keine Heim-Server-URL eingetragen.' };
    }
    try {
      const res = await fetch(`${base}/api/home-sync/v3/status`);
      if (!res.ok) {
        return { ok: false, message: `Heim-Sync antwortet mit HTTP ${res.status}` };
      }
      const data = (await res.json()) as {
        ok?: boolean;
        schemaVersion?: number;
        protocolVersion?: number;
        totalRecords?: number;
        headSeq?: number;
      };
      const ver = data.schemaVersion ?? data.protocolVersion ?? 3;
      const countInfo =
        typeof data.totalRecords === 'number'
          ? `${data.totalRecords} Einträge`
          : `Seq #${data.headSeq ?? 0}`;
      return {
        ok: Boolean(data.ok),
        tablesReady: true,
        message: `libmx_core SQLite-Sync aktiv (v${ver} · ${countInfo})`,
      };
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : 'Heim-Server nicht erreichbar',
      };
    }
  }

  public isActiveForOwner(_uid: string): boolean {
    return false;
  }

  public wasConversationDeletedOnServer(): boolean {
    return false;
  }

  public invalidateBoardCache(): void {}

  public async fetchConversationsOnce(): Promise<CloudConversationMeta[]> {
    return [];
  }

  public subscribeConversations(): SyncUnsubscribe {
    return () => {};
  }

  public subscribeConversationMessages(): SyncUnsubscribe {
    return () => {};
  }

  public async fetchConversationMessagesDeltaOnce(): Promise<ConversationMessagesDelta> {
    return {
      mode: 'initial_window',
      upserted: [],
      removedIds: [],
      hasMoreOlder: false,
    };
  }

  public async fetchOlderConversationMessages(): Promise<{ messages: ChatMessage[]; hasMoreOlder: boolean }> {
    return { messages: [], hasMoreOlder: false };
  }

  public async fetchAllRemainingOlderMessages(): Promise<ChatMessage[]> {
    return [];
  }

  public async fetchConversationMessagesOnce(): Promise<ChatMessage[]> {
    return [];
  }

  public async saveTurnMessage(): Promise<void> {
    this.triggerDaemonNudge();
  }

  public async togglePinConversation(): Promise<void> {
    this.triggerDaemonNudge();
  }

  public async setConversationCategory(): Promise<void> {
    this.triggerDaemonNudge();
  }

  public async batchSetConversationsCategory(): Promise<void> {
    this.triggerDaemonNudge();
  }

  public async toggleArchiveConversation(): Promise<void> {
    this.triggerDaemonNudge();
  }

  public async renameConversation(): Promise<void> {
    this.triggerDaemonNudge();
  }

  public async deleteMessages(): Promise<void> {
    this.triggerDaemonNudge();
  }

  public async deleteConversation(): Promise<void> {
    this.triggerDaemonNudge();
  }

  public async saveConversationMemory(): Promise<void> {
    this.triggerDaemonNudge();
  }

  public async saveConversationSettings(): Promise<void> {
    this.triggerDaemonNudge();
  }

  public async uploadCompleteConversation(): Promise<void> {
    this.triggerDaemonNudge();
  }

  public async uploadOnDemandAttachments(): Promise<void> {}

  public async fetchAttachmentFromVault(
    _params: FetchVaultAttachmentParams
  ): Promise<{ mimeType: string; dataBase64: string; name?: string } | null> {
    return null;
  }

  public async saveNotesTodoBoard(): Promise<void> {
    this.triggerDaemonNudge();
  }

  public async fetchNotesTodoBoard(): Promise<{ payload: string | null; locked: boolean; updatedAt: number }> {
    return { payload: null, locked: false, updatedAt: 0 };
  }
}
