import type { ChatMessage, Conversation } from '../../types/chat';
import { SyncOutboxQueue } from './SyncOutboxQueue';
import { defaultSyncReconciler, ensureSyncMessageIndices, SyncReconciler } from './SyncReconciler';
import { defaultSyncRoomPolicy, SyncRoomPolicy } from './SyncRoomPolicy';
import type {
  ConvBodyRecord,
  ConvHeader,
  DecodedSyncDelta,
  ILocalVaultPort,
  SyncRoomScope,
  SyncTombstoneRecord,
} from './SyncTypes';

/**
 * Single Source of Truth für alle Konversationen im Client.
 * Trennt Header und Message-Body strikt voneinander und garantiert 100 % Lokal-Vorrang.
 */
export class ChatRepository {
  private readonly headers = new Map<string, ConvHeader>();
  private readonly bodies = new Map<string, ConvBodyRecord>();
  private readonly inFlightLoads = new Map<string, Promise<ChatMessage[]>>();
  private readonly listeners = new Set<() => void>();
  private readonly cursorsByOwner = new Map<string, number>();
  private readonly tombstones = new Map<string, SyncTombstoneRecord>();
  public readonly outbox = new SyncOutboxQueue();

  private activeConversationId: string | null = null;
  private warmChatIds: string[] = [];
  private snapshotCache: Conversation[] = [];
  private snapshotDirty = true;
  private readonly maxWarmChats: number;

  constructor(
    private readonly vault: ILocalVaultPort,
    private readonly roomPolicy: SyncRoomPolicy = defaultSyncRoomPolicy,
    private readonly reconciler: SyncReconciler = defaultSyncReconciler,
    opts?: { maxWarmChats?: number }
  ) {
    this.maxWarmChats = Math.max(2, opts?.maxWarmChats ?? 4);
  }

  private tombKey(ownerId: string, table: 'conversations' | 'messages', id: string): string {
    return `${ownerId}::${table}::${id}`;
  }

  private markDirtyAndNotify(): void {
    this.snapshotDirty = true;
    for (const fn of this.listeners) {
      try {
        fn();
      } catch {}
    }
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private extrahiereHeader(conv: Conversation, fallbackBasisRaum = 'waro-heimat'): ConvHeader {
    const roomScope: SyncRoomScope = this.roomPolicy.leiteScopeAusOwnerUidAb(conv.syncOwnerUid);
    const syncOwnerUid =
      conv.syncOwnerUid || this.roomPolicy.berechneOwnerUid(roomScope, fallbackBasisRaum);
    const loadedCount = Array.isArray(conv.messages) ? conv.messages.length : 0;

    return {
      id: conv.id,
      title: conv.title || 'Chat',
      roomScope,
      syncOwnerUid,
      updatedAt: conv.updatedAt || Date.now(),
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
      messageCount: Math.max(conv.messageCount ?? 0, loadedCount),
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
  }

  private baueConversationAusTeilen(header: ConvHeader, body?: ConvBodyRecord): Conversation {
    const isReady = body?.state === 'ready';
    const msgs = isReady ? body!.messages : [];
    return {
      id: header.id,
      title: header.title,
      syncOwnerUid: header.syncOwnerUid,
      updatedAt: header.updatedAt,
      profileId: header.profileId,
      modelOverride: header.modelOverride,
      temperatureOverride: header.temperatureOverride,
      numCtxOverride: header.numCtxOverride,
      thinkingMode: header.thinkingMode,
      workbenchLinked: header.workbenchLinked,
      workbenchId: header.workbenchId,
      workbenchBlockCount: header.workbenchBlockCount,
      workbenchSettings: header.workbenchSettings,
      conferenceRoomCode: header.conferenceRoomCode,
      memory: header.memory,
      lastMessagePreview: header.lastMessagePreview,
      messageCount: Math.max(header.messageCount, msgs.length),
      pinned: header.pinned,
      category: header.category,
      archived: header.archived,
      archivedAt: header.archivedAt,
      hasImages: header.hasImages,
      hasDocuments: header.hasDocuments,
      _messagesLoaded: isReady,
      messages: msgs,
      ...(header._rawEncryptedTitle ? { _rawEncryptedTitle: header._rawEncryptedTitle } : {}),
      ...(header._rawEncryptedPreview ? { _rawEncryptedPreview: header._rawEncryptedPreview } : {}),
      ...(header._rawEncryptedMemory !== undefined
        ? { _rawEncryptedMemory: header._rawEncryptedMemory }
        : {}),
    };
  }

  public getConversationsSnapshot(): Conversation[] {
    if (!this.snapshotDirty) return this.snapshotCache;
    const list: Conversation[] = [];
    for (const h of this.headers.values()) {
      list.push(this.baueConversationAusTeilen(h, this.bodies.get(h.id)));
    }
    list.sort((a, b) => b.updatedAt - a.updatedAt);
    this.snapshotCache = list;
    this.snapshotDirty = false;
    return list;
  }

  public getActiveConversationId(): string | null {
    return this.activeConversationId;
  }

  public getCursor(ownerId: string): number {
    return this.cursorsByOwner.get(ownerId) ?? 0;
  }

  public async persistAll(): Promise<void> {
    await this.vault.saveConversationsSnapshot(
      this.getConversationsSnapshot(),
      this.activeConversationId
    );
    await this.persistJournal();
  }

  public async persistJournal(): Promise<void> {
    await this.vault.saveSyncJournal({
      cursorsByOwner: Object.fromEntries(this.cursorsByOwner.entries()),
      outbox: this.outbox.gibAlle(),
      tombstones: Array.from(this.tombstones.values()),
    });
  }

  /**
   * Deterministischer Boot: Lädt den lokalen Tresor-Katalog UND garantiert im selben Zug
   * den Nachrichten-Body des aktiven Chats – unabhängig von jedem Sync-Raum!
   */
  public async boot(preferredActiveId?: string | null, basisRaum = 'waro-heimat'): Promise<void> {
    const journal = await this.vault.loadSyncJournal();
    this.cursorsByOwner.clear();
    for (const [k, v] of Object.entries(journal.cursorsByOwner || {})) {
      if (Number.isFinite(v) && v >= 0) this.cursorsByOwner.set(k, v);
    }
    this.outbox.lade(journal.outbox || []);
    this.tombstones.clear();
    for (const t of journal.tombstones || []) {
      this.tombstones.set(this.tombKey(t.ownerId, t.table, t.id), t);
    }

    const bootData = await this.vault.loadBootstrap(preferredActiveId);
    this.headers.clear();
    this.bodies.clear();

    for (const conv of bootData?.conversations ?? []) {
      if (!conv?.id || conv.id === '__matrixel_notes_todo_board_v1__') continue;
      const header = this.extrahiereHeader(conv, basisRaum);
      this.headers.set(conv.id, header);

      const rawMsgs = Array.isArray(conv.messages) ? conv.messages : [];
      const isAlreadyLoaded =
        conv._messagesLoaded === true && (rawMsgs.length > 0 || header.messageCount === 0);
      if (isAlreadyLoaded) {
        const clean = ensureSyncMessageIndices(rawMsgs, {
          preserveBaseOffset: header.messageCount > rawMsgs.length,
        });
        this.bodies.set(conv.id, {
          convId: conv.id,
          state: 'ready',
          messages: clean,
          loadedAt: Date.now(),
        });
      } else {
        this.bodies.set(conv.id, { convId: conv.id, state: 'unloaded', messages: [], loadedAt: 0 });
      }
    }

    const candidateId =
      preferredActiveId && this.headers.has(preferredActiveId)
        ? preferredActiveId
        : bootData?.activeConvId && this.headers.has(bootData.activeConvId)
        ? bootData.activeConvId
        : Array.from(this.headers.values()).find((h) => !h.archived)?.id ?? null;

    if (candidateId) {
      await this.activateConversation(candidateId);
    } else {
      this.activeConversationId = null;
      this.markDirtyAndNotify();
    }
  }

  public async ensureBodyLoaded(convId: string): Promise<ChatMessage[]> {
    const existingBody = this.bodies.get(convId);
    if (existingBody?.state === 'ready') {
      return existingBody.messages;
    }
    const running = this.inFlightLoads.get(convId);
    if (running) return running;

    const header = this.headers.get(convId);
    if (!header) return [];

    this.bodies.set(convId, {
      convId,
      state: 'loading',
      messages: existingBody?.messages ?? [],
      loadedAt: 0,
    });

    const loadPromise = (async () => {
      try {
        const loaded = await this.vault.loadChatMessages(convId);
        const rawMsgs = Array.isArray(loaded?.messages) ? loaded!.messages : [];
        const clean = ensureSyncMessageIndices(rawMsgs, {
          preserveBaseOffset: (header.messageCount ?? 0) > rawMsgs.length,
        });
        this.bodies.set(convId, {
          convId,
          state: 'ready',
          messages: clean,
          loadedAt: Date.now(),
        });
        header.messageCount = Math.max(header.messageCount, clean.length);
        this.markDirtyAndNotify();
        return clean;
      } finally {
        this.inFlightLoads.delete(convId);
      }
    })();

    this.inFlightLoads.set(convId, loadPromise);
    return loadPromise;
  }

  public async activateConversation(convId: string | null): Promise<void> {
    this.activeConversationId = convId;
    if (!convId) {
      this.markDirtyAndNotify();
      return;
    }
    this.warmChatIds = [convId, ...this.warmChatIds.filter((id) => id !== convId)].slice(
      0,
      this.maxWarmChats
    );
    await this.ensureBodyLoaded(convId);
    await this.friereKalteChatsSanftEin();
    this.markDirtyAndNotify();
  }

  private async friereKalteChatsSanftEin(): Promise<void> {
    const warmSet = new Set(this.warmChatIds);
    let anyFolded = false;
    for (const [cid, body] of this.bodies.entries()) {
      if (body.state === 'ready' && !warmSet.has(cid) && body.messages.length > 0) {
        // Vor dem Einfalten sicherstellen, dass der volle Stand im lokalen Vault liegt
        await this.vault.saveConversationsSnapshot(
          this.getConversationsSnapshot(),
          this.activeConversationId
        );
        const h = this.headers.get(cid);
        if (h) h.messageCount = Math.max(h.messageCount, body.messages.length);
        this.bodies.set(cid, { convId: cid, state: 'unloaded', messages: [], loadedAt: 0 });
        anyFolded = true;
      }
    }
    if (anyFolded) this.snapshotDirty = true;
  }

  public async upsertLocalConversation(
    conv: Conversation,
    changedMessageIds?: string[],
    basisRaum = 'waro-heimat'
  ): Promise<void> {
    const header = this.extrahiereHeader(conv, basisRaum);
    this.headers.set(conv.id, header);

    if (conv._messagesLoaded !== false) {
      const clean = ensureSyncMessageIndices(conv.messages ?? [], {
        preserveBaseOffset: header.messageCount > (conv.messages?.length ?? 0),
      });
      this.bodies.set(conv.id, {
        convId: conv.id,
        state: 'ready',
        messages: clean,
        loadedAt: Date.now(),
      });
      header.messageCount = Math.max(header.messageCount, clean.length);
    }

    if (header.syncOwnerUid && header.roomScope !== 'local-only') {
      this.outbox.reiheHeaderEin(header.syncOwnerUid, conv.id, header.updatedAt);
      const idsToQueue =
        changedMessageIds ?? (conv._messagesLoaded !== false ? conv.messages.map((m) => m.id) : []);
      if (idsToQueue.length > 0) {
        this.outbox.reiheNachrichtenEin(header.syncOwnerUid, conv.id, idsToQueue, header.updatedAt);
      }
    }

    this.markDirtyAndNotify();
    await this.persistAll();
  }

  public async deleteLocalMessage(convId: string, msgId: string, deletedAt = Date.now()): Promise<void> {
    await this.ensureBodyLoaded(convId);
    const header = this.headers.get(convId);
    const body = this.bodies.get(convId);
    if (!header || !body) return;

    const filtered = ensureSyncMessageIndices(body.messages.filter((m) => m.id !== msgId));
    this.bodies.set(convId, { ...body, state: 'ready', messages: filtered, loadedAt: deletedAt });
    header.messageCount = filtered.length;
    header.updatedAt = Math.max(header.updatedAt, deletedAt);

    if (header.syncOwnerUid && header.roomScope !== 'local-only') {
      const tomb: SyncTombstoneRecord = {
        id: msgId,
        ownerId: header.syncOwnerUid,
        table: 'messages',
        conversationId: convId,
        deletedAt,
      };
      this.tombstones.set(this.tombKey(header.syncOwnerUid, 'messages', msgId), tomb);
      this.outbox.reiheLoeschungEin(header.syncOwnerUid, 'messages', msgId, convId, deletedAt);
      this.outbox.reiheHeaderEin(header.syncOwnerUid, convId, deletedAt);
    }

    this.markDirtyAndNotify();
    await this.persistAll();
  }

  public async deleteLocalConversation(convId: string, deletedAt = Date.now()): Promise<void> {
    const header = this.headers.get(convId);
    this.headers.delete(convId);
    this.bodies.delete(convId);
    await this.vault.deleteConversationFromVault(convId);

    if (header?.syncOwnerUid && header.roomScope !== 'local-only') {
      const tomb: SyncTombstoneRecord = {
        id: convId,
        ownerId: header.syncOwnerUid,
        table: 'conversations',
        deletedAt,
      };
      this.tombstones.set(this.tombKey(header.syncOwnerUid, 'conversations', convId), tomb);
      this.outbox.reiheLoeschungEin(header.syncOwnerUid, 'conversations', convId, undefined, deletedAt);
    }

    if (this.activeConversationId === convId) {
      this.activeConversationId = Array.from(this.headers.values()).find((h) => !h.archived)?.id ?? null;
    }
    this.markDirtyAndNotify();
    await this.persistAll();
  }

  /**
   * Wendet ein Server-Delta verlustfrei auf das lokale Repository an:
   * - Ein leerer anderer Raum löscht NIEMALS lokale Chats oder Nachrichten!
   * - Header-Updates tasten geladene oder schlafende Nachrichten-Bodies NIEMALS zerstörerisch an!
   */
  public async applyRemoteDelta(delta: DecodedSyncDelta): Promise<void> {
    if (delta.fullResyncRequired) {
      this.cursorsByOwner.set(delta.ownerId, 0);
    }

    const msgTombsByConv = new Map<string, Map<string, SyncTombstoneRecord>>();
    for (const tomb of delta.tombstones) {
      this.tombstones.set(this.tombKey(tomb.ownerId, tomb.table, tomb.id), tomb);
      if (tomb.table === 'conversations') {
        const localH = this.headers.get(tomb.id);
        if (localH && this.reconciler.istDurchTombstoneGeloescht(localH.updatedAt, tomb)) {
          this.headers.delete(tomb.id);
          this.bodies.delete(tomb.id);
          await this.vault.deleteConversationFromVault(tomb.id);
        }
      } else if (tomb.conversationId) {
        let m = msgTombsByConv.get(tomb.conversationId);
        if (!m) {
          m = new Map();
          msgTombsByConv.set(tomb.conversationId, m);
        }
        m.set(tomb.id, tomb);
      }
    }

    for (const remoteHeader of delta.headers) {
      const convTomb = this.tombstones.get(
        this.tombKey(delta.ownerId, 'conversations', remoteHeader.id)
      );
      if (this.reconciler.istDurchTombstoneGeloescht(remoteHeader.updatedAt, convTomb)) {
        continue;
      }
      const localHeader = this.headers.get(remoteHeader.id);
      const hasPending = this.outbox.hatOffenesHeaderUpdate(delta.ownerId, remoteHeader.id);
      const mergedHeader = this.reconciler.mergeHeader(localHeader, remoteHeader, hasPending);
      this.headers.set(remoteHeader.id, mergedHeader);
      if (!this.bodies.has(remoteHeader.id)) {
        this.bodies.set(remoteHeader.id, {
          convId: remoteHeader.id,
          state: 'unloaded',
          messages: [],
          loadedAt: 0,
        });
      }
    }

    const affectedConvIds = new Set<string>([
      ...delta.messagesByConv.keys(),
      ...msgTombsByConv.keys(),
    ]);

    for (const convId of affectedConvIds) {
      const header = this.headers.get(convId);
      if (!header) continue;
      const incoming = delta.messagesByConv.get(convId) ?? [];
      const tombs = msgTombsByConv.get(convId) ?? new Map<string, SyncTombstoneRecord>();

      // IMMER zuerst den lokalen Vault-Bestand laden, bevor gemergt wird!
      const localMsgs = await this.ensureBodyLoaded(convId);
      const mergedMsgs = this.reconciler.mergeMessages(localMsgs, incoming, tombs, false);
      this.bodies.set(convId, {
        convId,
        state: 'ready',
        messages: mergedMsgs,
        loadedAt: Date.now(),
      });
      header.messageCount = mergedMsgs.length;
    }

    this.cursorsByOwner.set(delta.ownerId, delta.nextSeq);
    await this.friereKalteChatsSanftEin();
    this.markDirtyAndNotify();
    await this.persistAll();
  }
}
