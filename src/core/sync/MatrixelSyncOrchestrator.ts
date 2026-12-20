import type { ChatMessage } from '../../types/chat';
import { ChatRepository } from './ChatRepository';
import {
  HeimSyncCodec,
  type HeimSyncConversationRow,
  type HeimSyncMessageRow,
} from './HeimSyncCodec';
import { HeimSyncDeltaTransport } from './HeimSyncDeltaTransport';
import { SyncKeyRing } from './SyncKeyRing';
import { defaultSyncRoomPolicy, SyncRoomPolicy } from './SyncRoomPolicy';
import type { ConvHeader, DecodedSyncDelta } from './SyncTypes';

export interface OrchestratorStatus {
  state: 'idle' | 'syncing' | 'synced' | 'offline' | 'error';
  activeEndpoint?: string;
  lastSyncedAt?: number;
  errorMessage?: string;
}

/**
 * Verbindet das lokale ChatRepository mit dem 1-TB-Raspberry-Pi (WLAN + Tailscale).
 * - Single-Flight-Garantie: Niemals überlappende Sync-Läufe.
 * - Synchronisiert Haus-Raum ("room:<basis>") UND eigenen Privat-Raum ("room:<basis>--<user>")
 *   sauber getrennt mit ihren jeweiligen Schlüsseln aus dem SyncKeyRing.
 */
export class MatrixelSyncOrchestrator {
  private readonly codec: HeimSyncCodec;
  private inFlightPromise: Promise<void> | null = null;
  private queuedResync = false;
  private status: OrchestratorStatus = { state: 'idle' };
  private readonly statusListeners = new Set<(s: OrchestratorStatus) => void>();

  constructor(
    public readonly repository: ChatRepository,
    public readonly keyRing: SyncKeyRing,
    public readonly transport: HeimSyncDeltaTransport,
    private readonly roomPolicy: SyncRoomPolicy = defaultSyncRoomPolicy
  ) {
    this.codec = new HeimSyncCodec(keyRing, roomPolicy);
  }

  public getStatus(): OrchestratorStatus {
    return this.status;
  }

  public subscribeStatus(fn: (s: OrchestratorStatus) => void): () => void {
    this.statusListeners.add(fn);
    return () => this.statusListeners.delete(fn);
  }

  private setStatus(next: OrchestratorStatus): void {
    this.status = next;
    for (const fn of this.statusListeners) {
      try {
        fn(next);
      } catch {}
    }
  }

  public berechneBerechtigteOwnerUids(basisRaum: string, benutzerId?: string): string[] {
    const sharedUid = this.roomPolicy.berechneOwnerUid('shared', basisRaum);
    const out: string[] = [];
    if (sharedUid) out.push(sharedUid);
    const cleanUser = (benutzerId || '').trim().toLowerCase();
    if (cleanUser) {
      const personalUid = this.roomPolicy.berechneOwnerUid(`personal:${cleanUser}`, basisRaum);
      if (personalUid && !out.includes(personalUid)) out.push(personalUid);
    }
    return out;
  }

  public async syncNow(ownerUids: string[]): Promise<void> {
    const cleanOwners = Array.from(new Set(ownerUids.map((o) => o.trim()).filter(Boolean)));
    if (cleanOwners.length === 0) return;

    if (this.inFlightPromise) {
      this.queuedResync = true;
      return this.inFlightPromise;
    }

    this.inFlightPromise = (async () => {
      this.setStatus({ state: 'syncing', activeEndpoint: this.transport.getActiveEndpoint() });
      try {
        do {
          this.queuedResync = false;
          for (const ownerId of cleanOwners) {
            await this.flushOutboxForOwner(ownerId);
            await this.pullAllDeltasForOwner(ownerId);
          }
        } while (this.queuedResync);

        this.setStatus({
          state: 'synced',
          activeEndpoint: this.transport.getActiveEndpoint(),
          lastSyncedAt: Date.now(),
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        this.setStatus({
          state: 'error',
          activeEndpoint: this.transport.getActiveEndpoint(),
          errorMessage: msg,
        });
        throw err;
      } finally {
        this.inFlightPromise = null;
      }
    })();

    return this.inFlightPromise;
  }

  private async flushOutboxForOwner(ownerId: string): Promise<void> {
    const entries = this.repository.outbox.gibFuerOwner(ownerId);
    if (entries.length === 0) return;

    const snapshotById = new Map(
      this.repository.getConversationsSnapshot().map((c) => [c.id, c])
    );

    const upsertedConversations: HeimSyncConversationRow[] = [];
    const upsertedMessages: HeimSyncMessageRow[] = [];
    const deletions: Array<{
      table: 'conversations' | 'messages';
      id: string;
      conversation_id?: string;
      deleted_at: number;
    }> = [];
    const processedOpIds: string[] = [];

    for (const entry of entries) {
      if (entry.kind === 'UPSERT_HEADER') {
        const conv = snapshotById.get(entry.convId);
        if (!conv) {
          processedOpIds.push(entry.opId);
          continue;
        }
        const header: ConvHeader = {
          id: conv.id,
          title: conv.title,
          roomScope: this.roomPolicy.leiteScopeAusOwnerUidAb(ownerId),
          syncOwnerUid: ownerId,
          updatedAt: conv.updatedAt,
          profileId: conv.profileId || 'gemini-cloud',
          modelOverride: conv.modelOverride,
          temperatureOverride: conv.temperatureOverride,
          numCtxOverride: conv.numCtxOverride,
          thinkingMode: conv.thinkingMode,
          workbenchLinked: conv.workbenchLinked,
          workbenchId: conv.workbenchId,
          workbenchBlockCount: conv.workbenchBlockCount,
          workbenchSettings: conv.workbenchSettings,
          conferenceRoomCode: conv.conferenceRoomCode,
          memory: conv.memory,
          lastMessagePreview: conv.lastMessagePreview,
          messageCount: conv.messageCount ?? conv.messages.length,
          pinned: conv.pinned,
          category: conv.category,
          archived: conv.archived,
          archivedAt: conv.archivedAt,
          hasImages: conv.hasImages,
          hasDocuments: conv.hasDocuments,
          _rawEncryptedTitle: conv._rawEncryptedTitle,
          _rawEncryptedPreview: conv._rawEncryptedPreview,
          _rawEncryptedMemory: conv._rawEncryptedMemory,
        };
        const row = await this.codec.encodeHeader(header, ownerId);
        if (row) upsertedConversations.push(row);
        processedOpIds.push(entry.opId);
      } else if (entry.kind === 'UPSERT_MESSAGES') {
        const msgs = await this.repository.ensureBodyLoaded(entry.convId);
        const byId = new Map(msgs.map((m) => [m.id, m]));
        for (const mid of entry.messageIds) {
          const m = byId.get(mid);
          if (!m) continue;
          const row = await this.codec.encodeMessage(m, entry.convId, ownerId);
          if (row) upsertedMessages.push(row);
        }
        processedOpIds.push(entry.opId);
      } else if (entry.kind === 'DELETE_TOMBSTONE') {
        deletions.push({
          table: entry.table,
          id: entry.targetId,
          ...(entry.conversationId ? { conversation_id: entry.conversationId } : {}),
          deleted_at: entry.deletedAt,
        });
        processedOpIds.push(entry.opId);
      }
    }

    if (
      upsertedConversations.length > 0 ||
      upsertedMessages.length > 0 ||
      deletions.length > 0
    ) {
      await this.transport.pushBatch({
        ownerId,
        upsertedConversations,
        upsertedMessages,
        deletions,
      });
    }

    this.repository.outbox.quittiereErledigte(processedOpIds);
    await this.repository.persistJournal();
  }

  private async pullAllDeltasForOwner(ownerId: string): Promise<void> {
    let safetyPages = 0;
    while (safetyPages < 25) {
      safetyPages++;
      const sinceSeq = this.repository.getCursor(ownerId);
      const rawDelta = await this.transport.pullDelta(ownerId, sinceSeq, 1500);

      const headers: ConvHeader[] = [];
      for (const crow of rawDelta.conversations) {
        const decoded = await this.codec.decodeHeader(crow);
        if (decoded) headers.push(decoded);
      }

      const messagesByConv = new Map<string, ChatMessage[]>();
      for (const mrow of rawDelta.messages) {
        const convId = String(mrow.conversation_id || '');
        if (!convId) continue;
        const decodedMsg = await this.codec.decodeMessage(mrow);
        let list = messagesByConv.get(convId);
        if (!list) {
          list = [];
          messagesByConv.set(convId, list);
        }
        list.push(decodedMsg);
      }

      const decodedDelta: DecodedSyncDelta = {
        ownerId,
        sinceSeq: rawDelta.sinceSeq,
        nextSeq: rawDelta.nextSeq,
        currentSeq: rawDelta.currentSeq,
        hasMore: rawDelta.hasMore,
        fullResyncRequired: rawDelta.fullResyncRequired,
        headers,
        messagesByConv,
        tombstones: rawDelta.tombstones,
      };

      await this.repository.applyRemoteDelta(decodedDelta);
      if (!rawDelta.hasMore || rawDelta.nextSeq <= sinceSeq) break;
    }
  }
}
